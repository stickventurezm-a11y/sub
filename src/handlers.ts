import React, { useState, useRef, useEffect, useCallback } from 'react';
import { firestoreService, MemberDirectoryEntry, ImportResult } from './services/firestore';
import { 
  createGroup as apiCreateGroup, 
  updateGroup as apiUpdateGroup, 
  archiveGroup as apiArchiveGroup, 
  restoreGroup as apiRestoreGroup, 
  deleteGroup as apiDeleteGroup, 
  changeGroupLeader as apiChangeGroupLeader,
  assignMemberToGroup as apiAssignMemberToGroup,
  removeMemberFromGroup as apiRemoveMemberFromGroup,
  batchMoveMembers as apiBatchMoveMembers,
} from './services/api';
import {
  CashTransaction,
  CashTransactionCategory,
  CashTransactionDirection,
  Due,
  DueType,
  Expense,
  FundSettings,
  Group,
  MarriageAid,
  MarriageAidStatus,
  Member,
  MemberYearSubscription,
  MemberStatus,
  MonthCellStatus,
  PageId,
  PaymentRecord,
  Qitta,
  QittaParticipantStatus,
  QittaPayment,
  SystemUser,
  YearConfig,
  YearStatus,
  AuditLog,
  Notification,
  NotificationType,
} from './types';
import { 
  addCurrency,
  applyPaymentToSubscription,
  computeMemberYearTotals,
  createDefaultSubscription,
  deriveMemberOverallStatus,
  deriveSubscriptionCellStatuses,
  formatCurrency,
  fromHalalas,
  getTodayIsoDate,
  isEffectivePayment,
  recalculateExpensesRunningBalance,
  reversePaymentFromSubscription,
  roundCurrency,
  sumEffectivePayments,
  toHalalas,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  ARABIC_MONTHS,
  getMonthPaidAmounts,
  formatNumber,
  distributeAmountExactly,
  subtractCurrency,
} from './utils/formatters';
import {
  deriveSubscriptionFromDues,
  isMemberEligibleForDues,
  validateAndBuildPaymentPlan,
  validateYearConfigInput,
} from './utils/financialYears';
import {
  QittaEditDraft,
  QittaMemberCandidate,
} from './utils/qittat';
import { AppAction, assertAuthorized, isFundManager } from './services/rbac';

// Module-level variable to track last manual year config save
// Used by App.tsx to prevent network recovery from overwriting recent saves
export let lastManualYearConfigSave = 0;

export function setLastManualYearConfigSave() {
  lastManualYearConfigSave = Date.now();
}

export interface AppHandlers {
  members: Member[];
  setMembers: React.Dispatch<React.SetStateAction<Member[]>>;
  groups: Group[];
  setGroups: React.Dispatch<React.SetStateAction<Group[]>>;
  yearConfigs: YearConfig[];
  setYearConfigs: React.Dispatch<React.SetStateAction<YearConfig[]>>;
  subscriptions: MemberYearSubscription[];
  setSubscriptions: React.Dispatch<React.SetStateAction<MemberYearSubscription[]>>;
  dues: Due[];
  setDues: React.Dispatch<React.SetStateAction<Due[]>>;
  payments: PaymentRecord[];
  setPayments: React.Dispatch<React.SetStateAction<PaymentRecord[]>>;
  qittat: Qitta[];
  setQittat: React.Dispatch<React.SetStateAction<Qitta[]>>;
  qittaPayments: QittaPayment[];
  setQittaPayments: React.Dispatch<React.SetStateAction<QittaPayment[]>>;
  marriageAids: MarriageAid[];
  setMarriageAids: React.Dispatch<React.SetStateAction<MarriageAid[]>>;
  expenses: Expense[];
  setExpenses: React.Dispatch<React.SetStateAction<Expense[]>>;
  cashTransactions: CashTransaction[];
  setCashTransactions: React.Dispatch<React.SetStateAction<CashTransaction[]>>;
  settings: FundSettings;
  setSettings: React.Dispatch<React.SetStateAction<FundSettings>>;
  auditLogs: AuditLog[];
  setAuditLogs: React.Dispatch<React.SetStateAction<AuditLog[]>>;
  usersList: SystemUser[];
  setUsersList: React.Dispatch<React.SetStateAction<SystemUser[]>>;
  notify: (message: string, type?: 'success' | 'info' | 'warning') => void;
  user: SystemUser | null;
  refreshUser: () => Promise<void>;
}

export function useHandlers(ctx: AppHandlers) {
  const { members, setMembers, groups, setGroups, yearConfigs, setYearConfigs,
    subscriptions, setSubscriptions, dues, setDues, payments, setPayments, qittat, setQittat,
    qittaPayments, setQittaPayments, marriageAids, setMarriageAids, expenses, setExpenses,
    cashTransactions, setCashTransactions, settings, setSettings, auditLogs, setAuditLogs,
    usersList, setUsersList, notify, user, refreshUser } = ctx;

  const [isAuditLoading, setIsAuditLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const guardAction = (
    action: AppAction,
    targetGroupId?: string | null
  ): { ok: true } | { ok: false; error: string } => {
    const res = assertAuthorized(user, action, targetGroupId);
    if (!res.ok) {
      notify(res.error, 'warning');
    }
    return res;
  };

  const syncMembersStatus = (
    nextSubs: MemberYearSubscription[],
    nextConfigs: YearConfig[] = yearConfigs,
    nextDues: Due[] = dues
  ) => {
    setMembers((prev) =>
      prev.map((m) => ({
        ...m,
        subscriptionStatus: deriveMemberOverallStatus(m.id, nextSubs, nextConfigs, nextDues),
      }))
    );
  };

  // ==================== NOTIFICATION HELPERS ====================

  // Cache for recipient IDs to avoid repeated Firestore reads
  const recipientCache = useRef<{ 
    fundManagers: string[]; 
    groupLeaders: Map<string, string[]>;
    qittaManagers: string[];
    lastFetch: number;
  }>({
    fundManagers: [],
    groupLeaders: new Map(),
    qittaManagers: [],
    lastFetch: 0,
  });

  const CACHE_TTL = 5 * 60 * 1000; // 5 minutes (قرار رقم 5)

  const invalidateRecipientCache = () => {
    recipientCache.current.lastFetch = 0;
  };

  const fetchRecipientIds = async (force = false) => {
    const now = Date.now();
    if (
      !force &&
      recipientCache.current.lastFetch > 0 &&
      now - recipientCache.current.lastFetch < CACHE_TTL &&
      recipientCache.current.fundManagers.length > 0
    ) {
      return; // Use fresh cached data
    }

    try {
      const { firestoreService } = await import('./services/firestore');
      const allUsers = (await firestoreService.listSystemUsers?.()) ?? [];

      recipientCache.current.fundManagers = allUsers
        .filter((u) => u.role === 'مدير الصندوق' && u.status === 'نشط')
        .map((u) => u.id);

      recipientCache.current.qittaManagers = allUsers
        .filter((u) => u.role === 'مسؤول القطات' && u.status === 'نشط')
        .map((u) => u.id);

      const leadersMap = new Map<string, string[]>();
      allUsers
        .filter((u) => u.role === 'رئيس المجموعة' && u.status === 'نشط' && u.groupId)
        .forEach((u) => {
          const existing = leadersMap.get(u.groupId!) || [];
          if (!existing.includes(u.id)) existing.push(u.id);
          leadersMap.set(u.groupId!, existing);
        });
      recipientCache.current.groupLeaders = leadersMap;
      recipientCache.current.lastFetch = now;
    } catch (error) {
      console.error('Error fetching recipient IDs:', error);
      if (user?.role === 'مدير الصندوق' && !recipientCache.current.fundManagers.includes(user.id)) {
        recipientCache.current.fundManagers = [...recipientCache.current.fundManagers, user.id];
      }
      if (user?.role === 'مسؤول القطات' && !recipientCache.current.qittaManagers.includes(user.id)) {
        recipientCache.current.qittaManagers = [...recipientCache.current.qittaManagers, user.id];
      }
      if (user?.role === 'رئيس المجموعة' && user.groupId) {
        const existing = recipientCache.current.groupLeaders.get(user.groupId) || [];
        if (!existing.includes(user.id)) {
          recipientCache.current.groupLeaders.set(user.groupId, [...existing, user.id]);
        }
      }
    }
  };

  const getFundManagerIds = (): string[] => {
    const liveIds = usersList
      .filter((u) => u.role === 'مدير الصندوق' && u.status === 'نشط')
      .map((u) => u.id);
    const selfId = user?.role === 'مدير الصندوق' ? [user.id] : [];
    return [...new Set([...recipientCache.current.fundManagers, ...liveIds, ...selfId])];
  };

  const getGroupLeaderIds = (groupId: string, groupsSnapshot: Group[] = groups): string[] => {
    if (!groupId) return [];
    const cachedIds = recipientCache.current.groupLeaders.get(groupId) || [];
    const liveUserIds = usersList
      .filter((u) => u.role === 'رئيس المجموعة' && u.status === 'نشط' && u.groupId === groupId)
      .map((u) => u.id);
    const grp = groupsSnapshot.find((g) => g.id === groupId);
    const assignedLeaderUserId =
      grp?.leaderUserId &&
      !usersList.some((u) => u.id === grp.leaderUserId && u.status !== 'نشط')
        ? [grp.leaderUserId]
        : [];
    return [...new Set([...cachedIds, ...liveUserIds, ...assignedLeaderUserId])];
  };

  const getQittaManagerIds = (): string[] => {
    const liveIds = usersList
      .filter((u) => u.role === 'مسؤول القطات' && u.status === 'نشط')
      .map((u) => u.id);
    return [...new Set([...recipientCache.current.qittaManagers, ...liveIds])];
  };

  // Ensure cache is initialized and fresh before sending
  const ensureCacheInitialized = async () => {
    await fetchRecipientIds(false);
  };

  const createNotificationForUsers = async (
    userIds: string[],
    notification: Omit<Notification, 'id' | 'createdAt' | 'recipientUserId'>
  ) => {
    if (!userIds.length) return;
    try {
      await firestoreService.createNotificationsForUsers(userIds, notification);
    } catch (error) {
      console.error('Error creating notifications:', error);
    }
  };

  const createSystemNotification = async (
    notification: Omit<Notification, 'id' | 'createdAt' | 'recipientUserId'>
  ) => {
    await ensureCacheInitialized();
    const managerIds = getFundManagerIds();
    await createNotificationForUsers(managerIds, notification);
  };

  const createGroupNotification = async (
    groupId: string,
    notification: Omit<Notification, 'id' | 'createdAt' | 'recipientUserId'>,
    groupsSnapshot: Group[] = groups
  ) => {
    await ensureCacheInitialized();
    const leaderIds = getGroupLeaderIds(groupId, groupsSnapshot);
    const managerIds = getFundManagerIds();
    const allIds = [...new Set([...leaderIds, ...managerIds])];
    await createNotificationForUsers(allIds, notification);
  };

  // Payment notification
  const notifyPaymentRecorded = async (payment: PaymentRecord, isNew: boolean = true) => {
    if (!settings.notifyOnPayment) return;
    
    await createGroupNotification(payment.groupId || '', {
      type: 'payment',
      priority: 'normal',
      title: isNew ? 'عملية سداد جديدة' : 'تم تحديث عملية سداد',
      description: `تم تسجيل سداد ${payment.memberName} بمبلغ ${formatCurrency(payment.amount)} (${payment.receiptNumber ?? payment.year}).`,
      entityType: 'payments',
      entityId: payment.id,
      dedupeKey: `payment_${payment.id}`,
      actionUrl: 'payments',
      metadata: { memberId: payment.memberId, amount: payment.amount, groupId: payment.groupId, receiptNumber: payment.receiptNumber },
      read: false,
    });
  };

  const notifyPaymentReversed = async (payment: PaymentRecord, reason: string, reversalReceiptNumber: string) => {
    if (!settings.notifyOnPayment) return;

    await createGroupNotification(payment.groupId || '', {
      type: 'payment_reversed',
      priority: 'high',
      title: 'عكس عملية سداد',
      description: `تم عكس سداد ${payment.memberName} بمبلغ ${formatCurrency(payment.amount)} (${reversalReceiptNumber}) - السبب: ${reason}`,
      entityType: 'payments',
      entityId: payment.id,
      dedupeKey: `payment_reversed_${payment.id}`,
      actionUrl: 'payments',
      metadata: { memberId: payment.memberId, amount: payment.amount, groupId: payment.groupId, reason, reversalReceiptNumber },
      read: false,
    });
  };

  // Expense notification
  const notifyExpenseRecorded = async (expense: Expense) => {
    await createSystemNotification({
      type: 'expense',
      priority: 'normal',
      title: 'مصروف جديد',
      description: `تم تسجيل مصروف "${expense.title}" بمبلغ ${formatCurrency(expense.amount)}.`,
      entityType: 'expenses',
      entityId: expense.id,
      dedupeKey: `expense_${expense.id}`,
      actionUrl: 'expenses',
      metadata: { amount: expense.amount, category: expense.category, year: expense.year },
      read: false,
    });
  };

  // Qitta notifications
  const notifyQittaCreated = async (qitta: Qitta) => {
    const groupId = qitta.participants[0]?.groupId ?? '';
    await createGroupNotification(groupId, {
      type: 'qitta_created',
      priority: 'normal',
      title: 'قطة جديدة',
      description: `تم إنشاء قطة "${qitta.name}" بمبلغ ${formatCurrency(qitta.totalAmount)}.`,
      entityType: 'qittat',
      entityId: qitta.id,
      dedupeKey: `qitta_created_${qitta.id}`,
      actionUrl: 'qittat',
      metadata: { totalAmount: qitta.totalAmount, participantsCount: qitta.participants.length },
      read: false,
    });
  };

  const notifyQittaPayment = async (
    qitta: Qitta,
    participant: Qitta['participants'][0],
    paymentRecord?: QittaPayment
  ) => {
    await createGroupNotification(participant.groupId, {
      type: 'qitta_payment',
      priority: 'normal',
      title: 'دفعة قطة جديدة',
      description: `سدد ${participant.memberName} مبلغ ${formatCurrency(paymentRecord?.amount ?? participant.paidAmount)} في قطة "${qitta.name}" (${paymentRecord?.receiptNumber ?? ''}).`,
      entityType: 'qittat',
      entityId: qitta.id,
      dedupeKey: `qitta_payment_${paymentRecord?.id ?? `${qitta.id}_${participant.memberId}_${Date.now()}`}`,
      actionUrl: 'qittat',
      metadata: {
        participantId: participant.memberId,
        amount: paymentRecord?.amount ?? participant.paidAmount,
        receiptNumber: paymentRecord?.receiptNumber,
      },
      read: false,
    });
  };

  const notifyQittaCompleted = async (qitta: Qitta) => {
    const groupId = qitta.participants[0]?.groupId ?? '';
    await createGroupNotification(groupId, {
      type: 'qitta_completed',
      priority: 'high',
      title: 'اكتمل تحصيل القطة',
      description: `تم تحصيل كامل مبلغ القطة "${qitta.name}" (${formatCurrency(qitta.totalAmount)}).`,
      entityType: 'qittat',
      entityId: qitta.id,
      dedupeKey: `qitta_completed_${qitta.id}`,
      actionUrl: 'qittat',
      metadata: { totalAmount: qitta.totalAmount },
      read: false,
    });
  };

  // Marriage Aid notifications
  const notifyMarriageAidCreated = async (aid: MarriageAid) => {
    if (!settings.notifyOnMarriageAid) return;
    
    await createSystemNotification({
      type: 'marriage_aid_created',
      priority: 'normal',
      title: 'معونة زواج جديدة',
      description: `تم تسجيل معونة زواج للعضو ${aid.memberName} بمبلغ ${formatCurrency(aid.amount)}.`,
      entityType: 'marriage_aids',
      entityId: aid.id,
      dedupeKey: `marriage_aid_created_${aid.id}`,
      actionUrl: 'marriage-aid',
      metadata: { memberId: aid.memberId, amount: aid.amount, dueDate: aid.dueDate },
      read: false,
    });
  };

  const notifyMarriageAidDue = async (aid: MarriageAid) => {
    if (!settings.notifyOnMarriageAid) return;
    
    await createSystemNotification({
      type: 'marriage_aid_due',
      priority: 'high',
      title: 'معونة زواج مستحقة',
      description: `معونة الزواج للعضو ${aid.memberName} مستحقة للصرف بمبلغ ${formatCurrency(aid.amount)}.`,
      entityType: 'marriage_aids',
      entityId: aid.id,
      dedupeKey: `marriage_aid_due_${aid.id}`,
      actionUrl: 'marriage-aid',
      metadata: { memberId: aid.memberId, amount: aid.amount, dueDate: aid.dueDate },
      read: false,
    });
  };

  const notifyMarriageAidDisbursed = async (aid: MarriageAid) => {
    if (!settings.notifyOnMarriageAid) return;
    
    await createSystemNotification({
      type: 'marriage_aid_disbursed',
      priority: 'normal',
      title: 'تم صرف معونة الزواج',
      description: `تم صرف معونة الزواج للعضو ${aid.memberName} بمبلغ ${formatCurrency(aid.amount)}.`,
      entityType: 'marriage_aids',
      entityId: aid.id,
      dedupeKey: `marriage_aid_disbursed_${aid.id}`,
      actionUrl: 'marriage-aid',
      metadata: { memberId: aid.memberId, amount: aid.amount, disbursementDate: aid.disbursementDate },
      read: false,
    });
  };

  // Member notifications
  const notifyMemberCreated = async (member: Member) => {
    await createGroupNotification(member.groupId, {
      type: 'member_created',
      priority: 'low',
      title: 'عضو جديد',
      description: `تم إضافة عضو جديد "${member.name}" للمجموعة ${member.groupName}.`,
      entityType: 'members',
      entityId: member.id,
      dedupeKey: `member_created_${member.id}`,
      actionUrl: 'members',
      metadata: { groupId: member.groupId, nationalId: member.nationalId },
      read: false,
    });
  };

  const notifyMemberArchived = async (member: Member) => {
    await createGroupNotification(member.groupId, {
      type: 'member_archived',
      priority: 'normal',
      title: 'إيقاف عضو',
      description: `تم إيقاف/أرشفة العضو "${member.name}" مع الحفاظ على سجله المالي.`,
      entityType: 'members',
      entityId: member.id,
      dedupeKey: `member_archived_${member.id}`,
      actionUrl: 'members',
      metadata: { groupId: member.groupId },
      read: false,
    });
  };

  const notifyMemberRestored = async (member: Member) => {
    await createGroupNotification(member.groupId, {
      type: 'member_restored',
      priority: 'normal',
      title: 'إعادة تفعيل عضو',
      description: `تمت إعادة تفعيل العضو "${member.name}".`,
      entityType: 'members',
      entityId: member.id,
      dedupeKey: `member_restored_${member.id}`,
      actionUrl: 'members',
      metadata: { groupId: member.groupId },
      read: false,
    });
  };

  const notifyMemberGroupChanged = async (
    member: Member,
    oldGroupId: string,
    groupsSnapshot: Group[] = groups,
    transferNonce: string = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  ) => {
    const oldGroupName =
      groupsSnapshot.find((g) => g.id === oldGroupId)?.name || 'مجموعته السابقة';
    const newGroupName =
      member.groupName ||
      groupsSnapshot.find((g) => g.id === member.groupId)?.name ||
      'المجموعة الجديدة';

    await Promise.all([
      createGroupNotification(
        oldGroupId,
        {
          type: 'member_group_changed',
          priority: 'normal',
          title: 'نقل عضو من مجموعتك',
          description: `تم نقل العضو "${member.name}" من مجموعة "${oldGroupName}" إلى مجموعة "${newGroupName}".`,
          entityType: 'members',
          entityId: member.id,
          dedupeKey: `member_group_transfer_out_${member.id}_${oldGroupId}_${member.groupId}_${transferNonce}`,
          actionUrl: 'members',
          metadata: {
            direction: 'outgoing',
            oldGroupId,
            oldGroupName,
            newGroupId: member.groupId,
            newGroupName,
          },
          read: false,
        },
        groupsSnapshot
      ),
      createGroupNotification(
        member.groupId,
        {
          type: 'member_group_changed',
          priority: 'normal',
          title: 'عضو جديد في مجموعتك',
          description: `تم نقل العضو "${member.name}" وإضافته إلى مجموعة "${newGroupName}" قادماً من مجموعة "${oldGroupName}".`,
          entityType: 'members',
          entityId: member.id,
          dedupeKey: `member_group_transfer_in_${member.id}_${oldGroupId}_${member.groupId}_${transferNonce}`,
          actionUrl: 'members',
          metadata: {
            direction: 'incoming',
            oldGroupId,
            oldGroupName,
            newGroupId: member.groupId,
            newGroupName,
          },
          read: false,
        },
        groupsSnapshot
      ),
    ]);
  };

  // Group notifications
  const notifyGroupCreated = async (group: Group) => {
    await createSystemNotification({
      type: 'group_created',
      priority: 'low',
      title: 'مجموعة جديدة',
      description: `تم إنشاء مجموعة "${group.name}" برئاسة ${group.leaderName}.`,
      entityType: 'groups',
      entityId: group.id,
      dedupeKey: `group_created_${group.id}`,
      actionUrl: 'groups',
      metadata: { leaderId: group.leaderId, leaderName: group.leaderName },
      read: false,
    });
  };

  const notifyGroupLeaderChanged = async (group: Group, newLeaderName: string) => {
    await createSystemNotification({
      type: 'group_leader_changed',
      priority: 'normal',
      title: 'تغيير رئيس المجموعة',
      description: `تم تعيين ${newLeaderName} رئيساً لمجموعة "${group.name}".`,
      entityType: 'groups',
      entityId: group.id,
      dedupeKey: `group_leader_changed_${group.id}`,
      actionUrl: 'groups',
      metadata: { newLeaderName, groupName: group.name },
      read: false,
    });
    
    // Also notify the new leader if they have a user account
    if (group.leaderUserId) {
      await createNotificationForUsers([group.leaderUserId], {
        type: 'group_leader_changed',
        priority: 'high',
        title: 'تم تعيينك رئيساً للمجموعة',
        description: `تم تعيينك رئيساً لمجموعة "${group.name}".`,
        entityType: 'groups',
        entityId: group.id,
        dedupeKey: `group_leader_changed_${group.id}_leader`,
        actionUrl: 'groups',
        metadata: { groupName: group.name },
        read: false,
      });
    }
  };

  // Overdue reminder
  const notifyOverdueReminder = async (overdueCount: number, totalAmount: number, year: number) => {
    if (!settings.notifyOnOverdue) return;
    
    await createSystemNotification({
      type: 'overdue_reminder',
      priority: 'high',
      title: 'تذكير بالمستحقات المتأخرة',
      description: `يوجد ${overdueCount} عضو لديهم مستحقات متأخرة بإجمالي ${formatCurrency(totalAmount)} للسنة ${year}.`,
      entityType: 'overdue',
      entityId: `overdue_${year}_${new Date().toISOString().split('T')[0]}`,
      dedupeKey: `overdue_reminder_${year}_${new Date().toISOString().split('T')[0]}`,
      actionUrl: 'overdue',
      metadata: { overdueCount, totalAmount, year },
      read: false,
    });
  };

  // Subscription reminder
  const notifySubscriptionReminder = async (year: number, dueCount: number, totalDue: number) => {
    await createSystemNotification({
      type: 'subscription_reminder',
      priority: 'normal',
      title: 'تذكير الاشتراكات الشهرية',
      description: `موعد سداد الاشتراكات للسنة ${year} - ${dueCount} عضو عليهم مستحقات بإجمالي ${formatCurrency(totalDue)}.`,
      entityType: 'subscriptions',
      entityId: `subscription_reminder_${year}_${new Date().toISOString().split('T')[0]}`,
      dedupeKey: `subscription_reminder_${year}_${new Date().toISOString().split('T')[0]}`,
      actionUrl: 'subscriptions',
      metadata: { year, dueCount, totalDue },
      read: false,
    });
  };

  // Check and send monthly reminders (Fund Manager only)
  const checkMonthlyReminders = async () => {
    if (!isFundManager(user)) return;
    // Use fixed Asia/Riyadh timezone for reminders (قرار رقم 1)
    const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Riyadh' }));
    const reminderDay = settings.monthlyReminderDay ?? 25;
    
    // Only run on the reminder day
    if (today.getDate() !== reminderDay) return;
    
    // Check if we already sent reminder for this month
    const reminderKey = `monthly_reminder_${today.getFullYear()}_${today.getMonth() + 1}`;
    const existing = await firestoreService.checkNotificationDedupe(reminderKey);
    if (existing) return;
    
    // Get active year config
    const activeYear = yearConfigs.find(y => y.year === today.getFullYear()) ?? yearConfigs[0];
    if (!activeYear) return;
    
    // Calculate overdue stats
    const activeMembers = members.filter(m => m.memberStatus === 'نشط');
    let overdueCount = 0;
    let totalOverdueAmount = 0;
    let dueCount = 0;
    let totalDueAmount = 0;
    
    for (const member of activeMembers) {
      const sub = subscriptions.find(s => s.memberId === member.id && s.year === activeYear.year);
      const totals = computeMemberYearTotals(sub, activeYear);
      
      if (totals.remaining > 0) {
        overdueCount++;
        totalOverdueAmount += totals.remaining;
      }
      if (totals.totalDue > 0) {
        dueCount++;
        totalDueAmount += totals.totalDue;
      }
    }
    
    // Send notifications
    if (overdueCount > 0) {
      await notifyOverdueReminder(overdueCount, totalOverdueAmount, activeYear.year);
    }
    
    await notifySubscriptionReminder(activeYear.year, dueCount, totalDueAmount);
  };

  // Call checkMonthlyReminders on app load (Fund Manager only)
  useEffect(() => {
    if (isFundManager(user)) {
      checkMonthlyReminders();
    }
  }, [user]);

  const mapFirestoreErrorMessage = (error: any, fallback: string): string => {
    const code = error?.code || '';
    const msg = error?.message || '';
    if (msg === 'DUPLICATE_NATIONAL_ID') return 'رقم الهوية مسجل مسبقاً لعضو آخر في الصندوق.';
    if (msg === 'INVALID_MEMBER_NAME') return 'يرجى إدخال الاسم الكامل للعضو.';
    if (msg === 'INVALID_NATIONAL_ID') return 'يرجى إدخال رقم الهوية.';
    if (msg === 'INVALID_BIRTH_DATE') return 'تاريخ الميلاد غير صالح أو في المستقبل.';
    if (msg === 'GROUP_NOT_FOUND') return 'المجموعة المحددة غير موجودة.';
    if (msg === 'GROUP_ARCHIVED') return 'المجموعة المحددة مؤرشفة ولا يمكن إضافة أعضاء إليها.';
    if (msg === 'MEMBER_NOT_FOUND') return 'العضو المحدد غير موجود.';
    if (msg === 'MEMBER_HAS_RECORDS') {
      return 'لا يمكن حذف العضو لوجود سجلات مالية أو اشتراكات أو مشاركات مرتبطة به. استخدم خيار الأرشفة بدلاً من الحذف.';
    }
    if (msg === 'INVALID_GROUP_NAME') return 'يرجى إدخال اسم المجموعة.';
    if (msg === 'DUPLICATE_GROUP_NAME') return 'يوجد مجموعة أخرى بنفس الاسم بالفعل.';
    if (msg === 'INVALID_GROUP_LEADER_USER') return 'حساب رئيس المجموعة المختار غير صالح أو معطل.';
    if (msg === 'LEADER_ALREADY_ASSIGNED') {
      return 'حساب رئيس المجموعة المختار معيّن بالفعل على مجموعة أخرى. يرجى إلغاء تعيينه من مجموعته الحالية أولاً.';
    }
    if (msg === 'GROUP_ALREADY_HAS_LEADER') {
      return 'هذه المجموعة معيّن عليها رئيس مجموعة نشط بالفعل. يرجى تغيير أو إلغاء تعيين الرئيس الحالي أولاً.';
    }
    if (msg === 'MEMBER_MUST_BELONG_TO_GROUP') {
      return 'لا يمكن ترك العضو بدون مجموعة؛ يمكنك نقله إلى مجموعة أخرى بدلاً من إزالته.';
    }
    if (msg === 'DUPLICATE_USERNAME') return 'اسم المستخدم مسجل مسبقاً لحساب آخر.';
    if (msg === 'GROUP_HAS_LINKED_DATA') {
      return 'لا يمكن حذف المجموعة لوجود أعضاء أو سجلات مالية أو مستخدمين مرتبطين بها. استخدم خيار الأرشفة بدلاً من الحذف.';
    }
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      return 'غير مصرح بتنفيذ هذا الإجراء حسب صلاحيات الحساب.';
    }
    return msg || fallback;
  };

  const handleAddMember = async (data: {
    name: string;
    nationalId: string;
    birthDate: string;
    groupId: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write', data.groupId);
    if (!authCheck.ok) return authCheck;

    const cleanNationalId = String(data.nationalId ?? '').trim();
    const cleanName = String(data.name ?? '').trim();

    if (!cleanName || cleanName.length > 120) {
      return { ok: false, error: 'يرجى إدخال الاسم الكامل للعضو.' };
    }
    if (!cleanNationalId || cleanNationalId.length > 32) {
      return { ok: false, error: 'يرجى إدخال رقم الهوية.' };
    }
    if (members.some((m) => m.nationalId.trim() === cleanNationalId)) {
      return { ok: false, error: 'رقم الهوية مسجل مسبقاً لعضو آخر في الصندوق.' };
    }
    if (!data.birthDate) {
      return { ok: false, error: 'يرجى تحديد تاريخ الميلاد.' };
    }
    if (data.birthDate > getTodayIsoDate()) {
      return { ok: false, error: 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.' };
    }
    if (!data.groupId) {
      return { ok: false, error: 'يرجى اختيار المجموعة.' };
    }

    const grp = groups.find((g) => g.id === data.groupId);
    if (!grp) {
      return { ok: false, error: 'يرجى اختيار مجموعة صحيحة.' };
    }
    if (grp.status === 'مؤرشفة') {
      return { ok: false, error: 'لا يمكن إضافة عضو إلى مجموعة مؤرشفة.' };
    }

    const newMemberData = {
      name: cleanName,
      nationalId: cleanNationalId,
      birthDate: data.birthDate,
      groupId: grp.id,
      groupName: grp.name,
      joinDate: getTodayIsoDate(),
      memberStatus: 'نشط' as const,
      subscriptionStatus: 'متأخر' as const,
    };

    try {
      const newMember = await firestoreService.createMember(newMemberData);
      const initialSubs: MemberYearSubscription[] = yearConfigs.map((yc) =>
        createDefaultSubscription(newMember.id, yc.year)
      );

      setMembers((prev) => [newMember, ...prev]);
      setSubscriptions((prev) => [...prev, ...initialSubs]);
      notify(`تمت إضافة العضو "${newMember.name}" بنجاح.`);
      notifyMemberCreated(newMember).catch(() => {});
      return { ok: true };
    } catch (error: any) {
      console.error('Error adding member:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل إضافة العضو. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateMember = async (updated: Member): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write', updated.groupId);
    if (!authCheck.ok) return authCheck;

    const cleanNationalId = String(updated.nationalId ?? '').trim();
    const cleanName = String(updated.name ?? '').trim();

    if (!cleanName || cleanName.length > 120) {
      return { ok: false, error: 'يرجى إدخال الاسم الكامل للعضو.' };
    }
    if (!cleanNationalId || cleanNationalId.length > 32) {
      return { ok: false, error: 'يرجى إدخال رقم الهوية.' };
    }
    if (members.some((m) => m.id !== updated.id && m.nationalId.trim() === cleanNationalId)) {
      return { ok: false, error: 'رقم الهوية مسجل مسبقاً لعضو آخر في الصندوق.' };
    }
    if (!updated.birthDate) {
      return { ok: false, error: 'يرجى تحديد تاريخ الميلاد.' };
    }
    if (updated.birthDate > getTodayIsoDate()) {
      return { ok: false, error: 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.' };
    }
    if (!updated.groupId) {
      return { ok: false, error: 'يرجى اختيار المجموعة.' };
    }

    const grp = groups.find((g) => g.id === updated.groupId);
    const oldMember = members.find((m) => m.id === updated.id);
    const oldGroupId = oldMember?.groupId;

    if (!grp) {
      return { ok: false, error: 'يرجى اختيار مجموعة صحيحة.' };
    }
    if (grp.id !== oldGroupId && grp.status === 'مؤرشفة') {
      return { ok: false, error: 'المجموعة المحددة مؤرشفة ولا يمكن نقل العضو إليها.' };
    }

    const normalized: Member = {
      ...updated,
      name: cleanName,
      nationalId: cleanNationalId,
      groupName: grp.name,
    };

    try {
      await firestoreService.updateMember(normalized.id, normalized);
      setMembers((prev) => prev.map((m) => (m.id === normalized.id ? normalized : m)));
      setGroups((prev) =>
        prev.map((g) =>
          g.leaderId === normalized.id ? { ...g, leaderName: normalized.name } : g
        )
      );
      setDues((prev) =>
        prev.map((d) =>
          d.memberId === normalized.id
            ? {
                ...d,
                memberName: normalized.name,
                nationalId: normalized.nationalId,
                groupId: normalized.groupId,
                groupName: normalized.groupName,
              }
            : d
        )
      );
      setPayments((prev) =>
        prev.map((p) =>
          p.memberId === normalized.id
            ? {
                ...p,
                memberName: normalized.name,
                nationalId: normalized.nationalId,
                groupId: normalized.groupId,
                groupName: normalized.groupName,
              }
            : p
        )
      );
      setCashTransactions((prev) =>
        prev.map((tx) =>
          tx.memberId === normalized.id
            ? {
                ...tx,
                memberName: normalized.name,
                groupId: normalized.groupId,
                groupName: normalized.groupName,
              }
            : tx
        )
      );
      setUsersList((prev) =>
        prev.map((u) =>
          u.linkedMemberId === normalized.id ? { ...u, linkedMemberName: normalized.name } : u
        )
      );
      setQittat((prev) =>
        prev.map((q) => ({
          ...q,
          participants: q.participants.map((pt) =>
            pt.memberId === normalized.id
              ? { ...pt, memberName: normalized.name, groupId: normalized.groupId }
              : pt
          ),
        }))
      );
      setMarriageAids((prev) =>
        prev.map((a) =>
          a.memberId === normalized.id
            ? {
                ...a,
                memberName: normalized.name,
                nationalId: normalized.nationalId,
                birthDate: normalized.birthDate,
              }
            : a
        )
      );

      notify(`تم تحديث بيانات العضو "${normalized.name}".`);

      if (oldMember && oldGroupId && oldGroupId !== normalized.groupId) {
        notifyMemberGroupChanged(normalized, oldGroupId).catch(() => {});
      }
      return { ok: true };
    } catch (error: any) {
      console.error('Error updating member:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تحديث العضو. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleToggleArchiveMember = async (id: string): Promise<void> => {
    const authCheck = guardAction('member:write');
    if (!authCheck.ok) return;

    const target = members.find((m) => m.id === id);
    if (!target) return;
    try {
      const nextStatus = await firestoreService.toggleArchiveMember(id);
      setMembers((prev) =>
        prev.map((m) => (m.id === id ? { ...m, memberStatus: nextStatus } : m))
      );

      notify(
        nextStatus === 'موقوف'
          ? `تم إيقاف/أرشفة العضو "${target.name}" مع الحفاظ على كامل سجله المالي.`
          : `تمت إعادة تفعيل العضو "${target.name}".`,
        nextStatus === 'موقوف' ? 'warning' : 'success'
      );

      if (nextStatus === 'موقوف') {
        notifyMemberArchived(target).catch(() => {});
      } else {
        notifyMemberRestored(target).catch(() => {});
      }
    } catch (error: any) {
      console.error('Error toggling member status:', error);
      notify(mapFirestoreErrorMessage(error, 'فشل تحديث حالة العضو.'), 'warning');
    }
  };

  const handleDeleteMember = async (id: string): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write');
    if (!authCheck.ok) return authCheck;

    const target = members.find((m) => m.id === id);
    if (!target) return { ok: false, error: 'العضو غير موجود.' };

    try {
      await firestoreService.deleteMemberIfUnlinked(id);
      setMembers((prev) => prev.filter((m) => m.id !== id));
      setSubscriptions((prev) => prev.filter((s) => s.memberId !== id));
      notify(`تم حذف العضو "${target.name}" لعدم وجود سجلات مرتبطة به.`);
      return { ok: true };
    } catch (error: any) {
      console.error('Error deleting member:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'تعذر حذف العضو.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleCreateGroup = async (data: {
    name: string;
    leaderId?: string;
    leaderUserId?: string;
    description: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write');
    if (!authCheck.ok) return authCheck;
    try {
      if (!data.name.trim()) {
        return { ok: false, error: 'اسم المجموعة مطلوب.' };
      }

      await apiCreateGroup({
        name: data.name.trim(),
        leaderId: data.leaderId?.trim() || '',
        leaderUserId: data.leaderUserId?.trim() || undefined,
        description: data.description.trim(),
      });

      const [updatedGroups, updatedUsers] = await Promise.all([
        firestoreService.listGroups(),
        firestoreService.listUsers(),
      ]);
      setGroups(updatedGroups);
      setUsersList(updatedUsers);
      invalidateRecipientCache();
      notify(`تم إنشاء "${data.name.trim()}" بنجاح.`);

      const newGroup = updatedGroups.find((g) => g.name === data.name.trim());
      if (newGroup) {
        notifyGroupCreated(newGroup).catch(() => {});
      }
      return { ok: true };
    } catch (error: any) {
      console.error('Error creating group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل إنشاء المجموعة. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateGroup = async (updatedGroup: Group): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write', updatedGroup.id);
    if (!authCheck.ok) return authCheck;
    try {
      await apiUpdateGroup(updatedGroup.id, {
        name: updatedGroup.name,
        description: updatedGroup.description,
        leaderId: updatedGroup.leaderId,
      });

      const cleanName = updatedGroup.name.trim();
      const nextGroup = { ...updatedGroup, name: cleanName, description: updatedGroup.description.trim() };

      setGroups((prev) => prev.map((g) => (g.id === updatedGroup.id ? nextGroup : g)));
      setMembers((prev) =>
        prev.map((m) =>
          m.groupId === updatedGroup.id ? { ...m, groupName: cleanName } : m
        )
      );
      setUsersList((prev) =>
        prev.map((u) =>
          u.groupId === updatedGroup.id ? { ...u, groupName: cleanName } : u
        )
      );
      setDues((prev) =>
        prev.map((d) =>
          d.groupId === updatedGroup.id ? { ...d, groupName: cleanName } : d
        )
      );
      setPayments((prev) =>
        prev.map((p) =>
          p.groupId === updatedGroup.id ? { ...p, groupName: cleanName } : p
        )
      );
      setCashTransactions((prev) =>
        prev.map((tx) =>
          tx.groupId === updatedGroup.id ? { ...tx, groupName: cleanName } : tx
        )
      );
      notify(`تم تحديث بيانات "${cleanName}".`);
      return { ok: true };
    } catch (error: any) {
      console.error('Error updating group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تحديث المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleChangeGroupLeader = async (
    groupId: string,
    newLeaderId: string,
    newLeaderUserId?: string | null
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write', groupId);
    if (!authCheck.ok) return authCheck;
    try {
      const leader = newLeaderId ? members.find((m) => m.id === newLeaderId) : undefined;
      if (newLeaderId && !leader) {
        return { ok: false, error: 'العضو المحدد غير موجود.' };
      }

      const result = await apiChangeGroupLeader(groupId, newLeaderId, newLeaderUserId);
      const nextLeaderName = result?.leaderName ?? leader?.name ?? '';

      setGroups((prev) =>
        prev.map((g) =>
          g.id === groupId
            ? {
                ...g,
                leaderId: newLeaderId || '',
                leaderUserId: newLeaderUserId || undefined,
                leaderName: nextLeaderName,
              }
            : g
        )
      );

      const updatedUsers = await firestoreService.listUsers();
      setUsersList(updatedUsers);
      invalidateRecipientCache();

      if (!newLeaderId && !newLeaderUserId) {
        notify('تم إلغاء تعيين رئيس المجموعة بنجاح.');
      } else {
        notify(`تم تعيين "${nextLeaderName}" رئيساً للمجموعة.`);
      }

      const group = groups.find((g) => g.id === groupId);
      if (group && nextLeaderName) {
        notifyGroupLeaderChanged(
          {
            ...group,
            leaderId: newLeaderId || '',
            leaderName: nextLeaderName,
            leaderUserId: newLeaderUserId || undefined,
          },
          nextLeaderName
        ).catch(() => {});
      }
      return { ok: true };
    } catch (error: any) {
      console.error('Error changing group leader:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تغيير رئيس المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleAssignMemberToGroup = async (
    memberId: string,
    groupId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write', groupId);
    if (!authCheck.ok) return authCheck;
    try {
      const previousGroupId = members.find((m) => m.id === memberId)?.groupId ?? '';
      await apiAssignMemberToGroup(memberId, groupId);

      const [updatedMembers, updatedGroups] = await Promise.all([
        firestoreService.listMembers(),
        firestoreService.listGroups(),
      ]);
      setMembers(updatedMembers);
      setGroups(updatedGroups);

      const targetGroupName = updatedGroups.find((g) => g.id === groupId)?.name ?? '';
      setDues((prev) =>
        prev.map((d) =>
          d.memberId === memberId ? { ...d, groupId, groupName: targetGroupName } : d
        )
      );
      setPayments((prev) =>
        prev.map((p) =>
          p.memberId === memberId ? { ...p, groupId, groupName: targetGroupName } : p
        )
      );
      setCashTransactions((prev) =>
        prev.map((tx) =>
          tx.memberId === memberId ? { ...tx, groupId, groupName: targetGroupName } : tx
        )
      );

      notify('تم نقل/تعيين العضو للمجموعة بنجاح.');

      const member = updatedMembers.find((m) => m.id === memberId);
      if (member && previousGroupId && previousGroupId !== groupId) {
        notifyMemberGroupChanged(member, previousGroupId, updatedGroups).catch(() => {});
      }
      return { ok: true };
    } catch (error: any) {
      console.error('Error assigning member to group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تعيين العضو للمجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleRemoveMemberFromGroup = async (memberId: string): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write');
    if (!authCheck.ok) return authCheck;
    try {
      await apiRemoveMemberFromGroup(memberId);
      const updatedMembers = await firestoreService.listMembers();
      setMembers(updatedMembers);
      notify('تم إزالة العضو من المجموعة بنجاح.');
      return { ok: true };
    } catch (error: any) {
      console.error('Error removing member from group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل إزالة العضو من المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleBatchMoveMembers = async (
    memberIds: string[],
    targetGroupId: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write', targetGroupId);
    if (!authCheck.ok) return authCheck;
    try {
      const previousGroupByMember = new Map<string, string>(
        members
          .filter((m) => memberIds.includes(m.id))
          .map((m) => [m.id, m.groupId])
      );
      const result = await apiBatchMoveMembers(memberIds, targetGroupId);
      const [updatedMembers, updatedGroups] = await Promise.all([
        firestoreService.listMembers(),
        firestoreService.listGroups(),
      ]);
      setMembers(updatedMembers);
      setGroups(updatedGroups);

      const movedSet = new Set(memberIds);
      const targetGroupName = updatedGroups.find((g) => g.id === targetGroupId)?.name ?? '';
      setDues((prev) =>
        prev.map((d) =>
          movedSet.has(d.memberId) ? { ...d, groupId: targetGroupId, groupName: targetGroupName } : d
        )
      );
      setPayments((prev) =>
        prev.map((p) =>
          movedSet.has(p.memberId) ? { ...p, groupId: targetGroupId, groupName: targetGroupName } : p
        )
      );
      setCashTransactions((prev) =>
        prev.map((tx) =>
          tx.memberId && movedSet.has(tx.memberId)
            ? { ...tx, groupId: targetGroupId, groupName: targetGroupName }
            : tx
        )
      );

      const batchNonce = `${Date.now()}`;
      for (const id of memberIds) {
        const oldGroupId = previousGroupByMember.get(id) ?? '';
        const movedMember = updatedMembers.find((m) => m.id === id);
        if (movedMember && oldGroupId && oldGroupId !== movedMember.groupId) {
          notifyMemberGroupChanged(movedMember, oldGroupId, updatedGroups, batchNonce).catch(
            () => {}
          );
        }
      }

      notify(`تم نقل ${result.movedCount} عضو بنجاح.`);
      return { ok: true };
    } catch (error: any) {
      console.error('Error batch moving members:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل نقل الأعضاء.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleArchiveGroup = async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write', groupId);
    if (!authCheck.ok) return authCheck;
    try {
      await apiArchiveGroup(groupId);
      const updatedGroups = await firestoreService.listGroups();
      setGroups(updatedGroups);
      notify('تم أرشفة المجموعة بنجاح مع الحفاظ على جميع بياناتها.', 'warning');
      return { ok: true };
    } catch (error: any) {
      console.error('Error archiving group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل أرشفة المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleRestoreGroup = async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write', groupId);
    if (!authCheck.ok) return authCheck;
    try {
      await apiRestoreGroup(groupId);
      const updatedGroups = await firestoreService.listGroups();
      setGroups(updatedGroups);
      notify('تمت استعادة المجموعة بنجاح.');
      return { ok: true };
    } catch (error: any) {
      console.error('Error restoring group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل استعادة المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleDeleteGroup = async (groupId: string): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('group:write', groupId);
    if (!authCheck.ok) return authCheck;
    try {
      await apiDeleteGroup(groupId);
      const updatedGroups = await firestoreService.listGroups();
      setGroups(updatedGroups);
      notify('تم حذف المجموعة الفارغة بنجاح.');
      return { ok: true };
    } catch (error: any) {
      console.error('Error deleting group:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل حذف المجموعة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleAddYearConfig = async (cfg: YearConfig): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('subscription:write');
    if (!authCheck.ok) return authCheck;

    const validation = validateYearConfigInput(cfg, yearConfigs, { isEdit: false });
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }

    try {
      const savedCfg = await firestoreService.createYearConfig(validation.normalized);
      const baseConfigs = savedCfg.isCurrent
        ? yearConfigs.map((y) => ({ ...y, isCurrent: false }))
        : yearConfigs;
      const nextConfigs = [...baseConfigs, savedCfg].sort((a, b) => a.year - b.year);
      setYearConfigs(nextConfigs);
      notify(`تمت إضافة السنة المالية ${savedCfg.year} وإعداد رسومها بشكل مستقل.`);
      return { ok: true };
    } catch (error: any) {
      console.error('Error adding year config:', error);
      const errorMsg =
        error?.message === 'YEAR_ALREADY_EXISTS'
          ? `السنة المالية ${cfg.year} موجودة بالفعل ولا يمكن تكرارها.`
          : mapFirestoreErrorMessage(error, 'فشل إضافة السنة المالية. يرجى المحاولة مرة أخرى.');
      return { ok: false, error: errorMsg };
    }
  };

  const handleSetCurrentYear = async (year: number): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('subscription:write');
    if (!authCheck.ok) return authCheck;

    try {
      await firestoreService.setCurrentYear(year);
      const [updatedConfigs, updatedYearDues] = await Promise.all([
        firestoreService.listYearConfigs(),
        firestoreService.listDues({ year }),
      ]);

      const nextDues = [...dues.filter((d) => d.year !== year), ...updatedYearDues];
      setYearConfigs(updatedConfigs);
      setDues(nextDues);

      const activeYearCfg = updatedConfigs.find((y) => y.year === year);
      if (activeYearCfg && updatedYearDues.length > 0) {
        const enrolledIds = Array.from(new Set(updatedYearDues.map((d) => d.memberId)));
        const derivedSubs = enrolledIds.map((mId) =>
          deriveSubscriptionFromDues(
            mId,
            year,
            updatedYearDues.filter((d) => d.memberId === mId),
            activeYearCfg,
            updatedConfigs
          )
        );
        const nextSubs = [...subscriptions.filter((s) => s.year !== year), ...derivedSubs];
        setSubscriptions(nextSubs);
        syncMembersStatus(nextSubs, updatedConfigs, nextDues);
      }

      setLastManualYearConfigSave();
      notify(`تم اعتماد السنة المالية ${year} كسنة حالية نشطة.`, 'success');
      return { ok: true };
    } catch (error: any) {
      console.error('Error setting current year:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل اعتماد السنة الحالية.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateYearStatus = async (
    year: number,
    status: YearStatus
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('subscription:write');
    if (!authCheck.ok) return authCheck;

    try {
      await firestoreService.updateYearConfigStatus(year, status);
      const [updatedConfigs, updatedYearDues] = await Promise.all([
        firestoreService.listYearConfigs(),
        firestoreService.listDues({ year }),
      ]);
      const nextDues = [...dues.filter((d) => d.year !== year), ...updatedYearDues];
      setYearConfigs(updatedConfigs);
      setDues(nextDues);

      const yearCfg = updatedConfigs.find((y) => y.year === year);
      if (yearCfg && updatedYearDues.length > 0) {
        const enrolledIds = Array.from(new Set(updatedYearDues.map((d) => d.memberId)));
        const derivedSubs = enrolledIds.map((mId) =>
          deriveSubscriptionFromDues(
            mId,
            year,
            updatedYearDues.filter((d) => d.memberId === mId),
            yearCfg,
            updatedConfigs
          )
        );
        const nextSubs = [...subscriptions.filter((s) => s.year !== year), ...derivedSubs];
        setSubscriptions(nextSubs);
        syncMembersStatus(nextSubs, updatedConfigs, nextDues);
      }

      setLastManualYearConfigSave();
      notify(`تم تحديث حالة السنة المالية ${year} إلى "${status}".`, 'success');
      return { ok: true };
    } catch (error: any) {
      console.error('Error updating year status:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تحديث حالة السنة المالية.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateYearConfigSafe = async (
    cfg: YearConfig,
    options?: { applyToUnpaidDues?: boolean; reason?: string }
  ): Promise<{
    ok: boolean;
    error?: string;
    updatedUnpaidDues?: number;
    protectedDues?: number;
  }> => {
    const authCheck = guardAction('subscription:write');
    if (!authCheck.ok) return authCheck;

    const validation = validateYearConfigInput(cfg, yearConfigs, { isEdit: true });
    if (!validation.ok) {
      return { ok: false, error: validation.error };
    }
    const normalized = validation.normalized;

    try {
      const result = await firestoreService.updateYearConfigSafe(normalized, {
        applyToUnpaidDues: options?.applyToUnpaidDues,
        reason: options?.reason,
        yearConfigs,
      });

      const nextConfigs = yearConfigs.map((y) =>
        y.year === normalized.year ? { ...y, ...normalized } : y
      );
      setYearConfigs(nextConfigs);

      const updatedYearDues = await firestoreService.listDues({ year: normalized.year });
      const nextDues = [...dues.filter((d) => d.year !== normalized.year), ...updatedYearDues];
      setDues(nextDues);

      let nextSubs = subscriptions.map((sub) =>
        sub.year === normalized.year ? deriveSubscriptionCellStatuses(sub, normalized) : sub
      );
      if (updatedYearDues.length > 0) {
        const enrolledIds = Array.from(new Set(updatedYearDues.map((d) => d.memberId)));
        const derivedSubs = enrolledIds.map((mId) =>
          deriveSubscriptionFromDues(
            mId,
            normalized.year,
            updatedYearDues.filter((d) => d.memberId === mId),
            normalized,
            nextConfigs
          )
        );
        nextSubs = [...subscriptions.filter((s) => s.year !== normalized.year), ...derivedSubs];
      }
      setSubscriptions(nextSubs);
      syncMembersStatus(nextSubs, nextConfigs, nextDues);
      setLastManualYearConfigSave();

      if (options?.applyToUnpaidDues) {
        notify(
          `تم تحديث رسوم سنة ${normalized.year} (${result.updatedUnpaidDues} مستحق غير مسدد تم تحديثه، ${result.protectedDues} مستحق مسدد/جزئي محمي).`,
          'success'
        );
      } else {
        notify(`تم تحديث إعدادات رسوم السنة ${normalized.year} دون المساس بالمستحقات القائمة.`, 'success');
      }

      return {
        ok: true,
        updatedUnpaidDues: result.updatedUnpaidDues,
        protectedDues: result.protectedDues,
      };
    } catch (error: any) {
      console.error('Error updating year config:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تحديث السنة المالية.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateYearConfig = (cfg: YearConfig) => {
    void handleUpdateYearConfigSafe(cfg, { applyToUnpaidDues: false });
  };

  const handleToggleMonthStatus = (memberId: string, year: number, monthIndex: number) => {
    if (!guardAction('subscription:write').ok) return;
    if (dues.some((d) => d.memberId === memberId && d.year === year)) {
      notify('هذه السنة مرتبطة بمستحقات فعلية. استخدم شاشة سجل السداد لتسجيل المدفوعات أو عكسها بدقة مالية.', 'warning');
      return;
    }
    const cfg = yearConfigs.find((y) => y.year === year);
    if (!cfg) return;
    const order: MonthCellStatus[] = ['paid', 'partial', 'overdue', 'upcoming'];
    const hasExisting = subscriptions.some((s) => s.memberId === memberId && s.year === year);
    const baseSubs = hasExisting
      ? subscriptions
      : [...subscriptions, createDefaultSubscription(memberId, year)];

    const nextSubs = baseSubs.map((sub) => {
      if (sub.memberId !== memberId || sub.year !== year) return sub;
      const nextMonths = [...sub.months];
      const nextAmounts = [...(sub.monthPaidAmounts ?? Array(12).fill(0))];
      const curr = nextMonths[monthIndex] ?? 'upcoming';
      const next = order[(order.indexOf(curr) + 1) % order.length];
      nextMonths[monthIndex] = next;
      nextAmounts[monthIndex] =
        next === 'paid'
          ? cfg.monthlyFee
          : next === 'partial'
            ? roundCurrency(cfg.monthlyFee / 2)
            : 0;
      return deriveSubscriptionCellStatuses(
        { ...sub, months: nextMonths, monthPaidAmounts: nextAmounts },
        cfg
      );
    });
    setSubscriptions(nextSubs);
    syncMembersStatus(nextSubs);
    notify('تم تحديث حالة اشتراك الشهر.');
  };

  const handleUpdateSubscriptionDetails = (
    memberId: string,
    year: number,
    foundingPaidAmount: number,
    monthPaidAmounts: number[]
  ) => {
    if (!guardAction('subscription:write').ok) return;
    if (dues.some((d) => d.memberId === memberId && d.year === year)) {
      notify('هذه السنة مرتبطة بمستحقات فعلية. استخدم شاشة سجل السداد لتسجيل المدفوعات أو عكسها بدقة مالية.', 'warning');
      return;
    }
    const cfg = yearConfigs.find((y) => y.year === year);
    if (!cfg) return;
    const hasExisting = subscriptions.some((s) => s.memberId === memberId && s.year === year);
    const baseSubs = hasExisting
      ? subscriptions
      : [...subscriptions, createDefaultSubscription(memberId, year)];

    const nextSubs = baseSubs.map((sub) => {
      if (sub.memberId !== memberId || sub.year !== year) return sub;
      return deriveSubscriptionCellStatuses(
        {
          ...sub,
          foundingPaidAmount,
          monthPaidAmounts,
        },
        cfg
      );
    });
    setSubscriptions(nextSubs);
    syncMembersStatus(nextSubs);
    notify(`تم تحديث تفاصيل اشتراك سنة ${year}.`);
  };

  const handleAddPayment = (
    record: Omit<PaymentRecord, 'id'>
  ): { ok: boolean; error?: string } => {
    const authCheck = guardAction('payment:write', record.groupId);
    if (!authCheck.ok) return authCheck;

    const cfg = yearConfigs.find((y) => y.year === record.year);
    if (!cfg) return { ok: false, error: 'السنة المالية غير موجودة.' };

    const foundSub = subscriptions.find(
      (s) => s.memberId === record.memberId && s.year === record.year
    );
    const existingSub = foundSub ?? createDefaultSubscription(record.memberId, record.year);
    const baseSubs = foundSub ? subscriptions : [...subscriptions, existingSub];

    const currentTotals = computeMemberYearTotals(existingSub, cfg);
    if (toHalalas(record.amount) <= 0) {
      return { ok: false, error: 'يجب أن يكون المبلغ المدفوع أكبر من صفر.' };
    }
    if (toHalalas(record.amount) > toHalalas(currentTotals.remaining)) {
      return {
        ok: false,
        error: `المبلغ المدفوع (${formatCurrency(record.amount)}) يتجاوز المتبقي على العضو (${formatCurrency(currentTotals.remaining)}).`,
      };
    }

    const updatedSub = applyPaymentToSubscription(existingSub, cfg, record.amount, {
      allocatedToFounding: record.allocatedToFounding,
      allocatedMonthIndices: record.allocatedMonthIndices,
    });
    const afterTotals = computeMemberYearTotals(updatedSub, cfg);

    const newRec: PaymentRecord = {
      ...record,
      id: crypto.randomUUID(),
      dueAmount: currentTotals.remaining,
      remainingAmount: afterTotals.remaining,
      status: afterTotals.remaining > 0 ? 'مدفوع جزئياً' : 'مكتمل',
    };

    const nextPayments = [newRec, ...payments];
    const nextSubs = baseSubs.map((s) =>
      s.memberId === record.memberId && s.year === record.year ? updatedSub : s
    );

    const nextTotalRevenue = fromHalalas(
      nextPayments.reduce((acc, p) => acc + toHalalas(p.amount), 0)
    );

    firestoreService.createPayment(newRec).catch(error => {
      console.error('Error adding payment:', error);
      notify('فشل تسجيل السداد. يرجى المحاولة مرة أخرى.', 'warning');
    });
    setPayments(nextPayments);
    setSubscriptions(nextSubs);
    syncMembersStatus(nextSubs);
    setExpenses((prev) => recalculateExpensesRunningBalance(prev, nextTotalRevenue));

    // Notify payment recorded
    notifyPaymentRecorded(newRec, true);

    if (newRec.status === 'مدفوع جزئياً') {
      notify(
        `تم تسجيل دفعة جزئية بمبلغ ${formatCurrency(newRec.amount)} (المتبقي السنوي ${formatCurrency(newRec.remainingAmount)}).`,
        'warning'
      );
    } else {
      notify(`تم تسجيل سداد مكتمل بمبلغ ${formatCurrency(newRec.amount)} للعضو ${newRec.memberName}.`);
    }
    return { ok: true };
  };

  const handleUpdatePayment = (
    _updated: PaymentRecord
  ): { ok: boolean; error?: string } => {
    const msg = 'لا يُسمح بتعديل مبالغ السداد المسجلة مباشرة. استخدم خيار عكس القيد الموثق ثم سجّل دفعة جديدة.';
    notify(msg, 'warning');
    return { ok: false, error: msg };
  };

  const handleCreateQitta = async (
    qitta: Omit<Qitta, 'id'>,
    options?: { idempotencyKey?: string }
  ): Promise<{ ok: boolean; error?: string; qitta?: Qitta }> => {
    const authCheck = guardAction('qitta:write');
    if (!authCheck.ok) return authCheck;
    try {
      const created = await firestoreService.createQitta(qitta, options);
      setQittat((prev) => {
        if (prev.some((q) => q.id === created.id)) return prev;
        return [created, ...prev];
      });
      notify(`تم إنشاء القطة "${created.name}" بنجاح.`, 'success');
      notifyQittaCreated(created).catch(() => {});
      return { ok: true, qitta: created };
    } catch (error: any) {
      console.error('Error creating qitta:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل إنشاء القطة. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateQitta = async (
    qittaId: string,
    draft: QittaEditDraft,
    membersMap: Map<string, QittaMemberCandidate>,
    editReason?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('qitta:write');
    if (!authCheck.ok) return authCheck;
    try {
      const res = await firestoreService.updateQittaWithProtectionAtomic(
        qittaId,
        draft,
        membersMap,
        editReason
      );
      setQittat((prev) =>
        prev.map((q) => (q.id === qittaId ? res.updatedQitta : q))
      );
      notify(`تم حفظ تعديلات القطة "${res.updatedQitta.name}" بنجاح.`, 'success');
      return { ok: true };
    } catch (error: any) {
      console.error('Error updating qitta:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'تعذر تعديل القطة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleCancelQitta = async (
    qittaId: string,
    reason: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('qitta:write');
    if (!authCheck.ok) return authCheck;
    try {
      const cancelled = await firestoreService.cancelQittaDocumentedAtomic(qittaId, reason);
      setQittat((prev) => prev.map((q) => (q.id === qittaId ? cancelled : q)));
      notify(`تم إلغاء وأرشفة القطة "${cancelled.name}" مع الاحتفاظ بكامل سجل الدفعات.`, 'info');
      return { ok: true };
    } catch (error: any) {
      console.error('Error cancelling qitta:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل إلغاء القطة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleRecordParticipantPayment = async (
    qittaId: string,
    memberId: string,
    amountPaidNow: number,
    options?: {
      paymentDate?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ): Promise<{ ok: boolean; error?: string; payment?: QittaPayment }> => {
    const authCheck = guardAction('qitta:write');
    if (!authCheck.ok) return authCheck;
    if (toHalalas(amountPaidNow) <= 0) {
      return { ok: false, error: 'يجب أن يكون المبلغ المدفوع أكبر من صفر.' };
    }
    try {
      const res = await firestoreService.recordQittaPaymentAtomic({
        qittaId,
        memberId,
        amount: amountPaidNow,
        paymentDate: options?.paymentDate ?? getTodayIsoDate(),
        notes: options?.notes ?? '',
        idempotencyKey: options?.idempotencyKey,
      });

      setQittat((prev) => prev.map((q) => (q.id === qittaId ? res.qitta : q)));
      setQittaPayments((prev) => {
        if (prev.some((p) => p.id === res.payment.id)) return prev;
        return [res.payment, ...prev];
      });

      if (res.alreadyProcessed) {
        notify('تم اعتماد هذه الدفعة مسبقاً (منع التكرار).', 'info');
        return { ok: true, payment: res.payment };
      }

      notify(
        `تم تسجيل دفعة (${res.payment.receiptNumber}) بمبلغ ${formatCurrency(res.payment.amount)} بنجاح.`,
        'success'
      );

      const updatedParticipant = res.qitta.participants.find((p) => p.memberId === memberId);
      if (updatedParticipant) {
        notifyQittaPayment(res.qitta, updatedParticipant, res.payment).catch(() => {});
      }
      if (res.qitta.status === 'مكتملة السداد') {
        notifyQittaCompleted(res.qitta).catch(() => {});
      }

      return { ok: true, payment: res.payment };
    } catch (error: any) {
      console.error('Error recording qitta payment:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تسجيل الدفعة. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleAddMarriageAid = async (aid: Omit<MarriageAid, 'id'>) => {
    if (!guardAction('marriage_aid:write').ok) return;
    const cashTxData = aid.status === 'تم الصرف' ? {
      direction: 'expense' as const,
      category: 'marriage_aid' as const,
      amount: aid.amount,
      amountHalalas: Math.round(aid.amount * 100),
      date: aid.disbursementDate || aid.dueDate,
      year: Number((aid.disbursementDate || aid.dueDate).split('-')[0]),
      memberId: aid.memberId,
      memberName: aid.memberName,
      sourceType: 'marriage_aid' as const,
      description: `صرف معونة زواج: ${aid.memberName}`,
      recordedBy: user?.name ?? 'النظام',
      idempotencyKey: `marriage_aid_disbursed_${crypto.randomUUID()}`,
    } : undefined;

    try {
      const result = await firestoreService.createMarriageAidWithCashTransaction(aid, cashTxData);
      const newAid = result.marriageAid;
      setMarriageAids((prev) => [newAid, ...prev]);
      notify(`تم تسجيل معونة زواج للعضو "${aid.memberName}".`);
      // Notify marriage aid created
      notifyMarriageAidCreated(newAid);
      
      // If status is disbursed, also notify disbursed
      if (newAid.status === 'تم الصرف') {
        notifyMarriageAidDisbursed(newAid);
      }
    } catch (error) {
      console.error('Error creating marriage aid:', error);
      notify('فشل تسجيل معونة الزواج.', 'warning');
    }
  };

  const handleDisburseAid = async (aidId: string) => {
    if (!guardAction('marriage_aid:write').ok) return;
    const today = getTodayIsoDate();
    // Find the aid first before state update
    const aidToDisburse = marriageAids.find(a => a.id === aidId && a.status !== 'تم الصرف');
    if (!aidToDisburse) return;

    const cashTxData = {
      direction: 'expense' as const,
      category: 'marriage_aid' as const,
      amount: aidToDisburse.amount,
      amountHalalas: Math.round(aidToDisburse.amount * 100),
      date: today,
      year: Number(today.split('-')[0]),
      memberId: aidToDisburse.memberId,
      memberName: aidToDisburse.memberName,
      sourceType: 'marriage_aid' as const,
      description: `صرف معونة زواج: ${aidToDisburse.memberName}`,
      recordedBy: user?.name ?? 'النظام',
      idempotencyKey: `marriage_aid_disbursed_${aidToDisburse.id}`,
    };

    try {
      await firestoreService.disburseMarriageAidWithCashTransaction(aidId, today, cashTxData);
      const updatedAid = { ...aidToDisburse, status: 'تم الصرف' as MarriageAidStatus, disbursementDate: today };
      setMarriageAids((prev) =>
        prev.map((a) =>
          a.id === aidId && a.status !== 'تم الصرف' ? { ...a, status: 'تم الصرف' as MarriageAidStatus, disbursementDate: today, cashTransactionId: cashTxData.idempotencyKey.replace('marriage_aid_disbursed_', '') } : a
        )
      );
      notify('تم اعتماد صرف معونة الزواج وتحديث السجل.');
      // Notify marriage aid disbursed
      notifyMarriageAidDisbursed(updatedAid);
    } catch (error) {
      console.error('Error disbursing marriage aid:', error);
      notify('فشل اعتماد صرف معونة الزواج.', 'warning');
    }
  };

  const totalFundRevenue = sumEffectivePayments(payments);

  const handleAddExpense = async (exp: Omit<Expense, 'id' | 'operationNumber' | 'balanceBefore' | 'balanceAfter' | 'recordedBy'>) => {
    if (!guardAction('expense:write').ok) return;
    const nextSeq =
      expenses.reduce((max, e) => {
        const parts = e.operationNumber.split('-');
        const num = Number(parts[parts.length - 1]);
        return Number.isFinite(num) ? Math.max(max, num) : max;
      }, 41) + 1;

    const newExp: Expense = {
      ...exp,
      id: crypto.randomUUID(),
      operationNumber: `EXP-${exp.year}-${String(nextSeq).padStart(4, '0')}`,
      balanceBefore: 0,
      balanceAfter: 0,
      recordedBy: user?.name ?? 'النظام',
    };

    const cashTxData = {
      direction: 'expense' as const,
      category: 'general_expense' as const,
      amount: newExp.amount,
      amountHalalas: Math.round(newExp.amount * 100),
      date: newExp.date,
      year: newExp.year,
      sourceType: 'general_expense' as const,
      description: `مصروف: ${newExp.title} - ${newExp.reason}`,
      recordedBy: user?.name ?? 'النظام',
      idempotencyKey: `expense_${newExp.id}`,
    };

    try {
      const result = await firestoreService.createExpenseWithCashTransaction(
        {
          year: newExp.year,
          title: newExp.title,
          reason: newExp.reason,
          category: newExp.category,
          amount: newExp.amount,
          date: newExp.date,
          notes: newExp.notes,
          recordedBy: newExp.recordedBy,
        },
        cashTxData
      );
      const savedExpense = result.expense;
      const nextExpenses = recalculateExpensesRunningBalance(
        [savedExpense, ...expenses],
        totalFundRevenue
      );
      setExpenses(nextExpenses);
      notify(`تم تسجيل المصروف "${exp.title}" وتحديث رصيد الصندوق.`);
      // Notify expense recorded
      notifyExpenseRecorded(savedExpense);
    } catch (error) {
      console.error('Error creating expense:', error);
      notify('فشل تسجيل المصروف.', 'warning');
    }
  };

  const handleUpdateExpense = async (updated: Expense) => {
    if (!guardAction('expense:write').ok) return;
    const oldExp = expenses.find(e => e.id === updated.id);
    const nextExpenses = recalculateExpensesRunningBalance(
      expenses.map((e) => (e.id === updated.id ? updated : e)),
      totalFundRevenue
    );
    setExpenses(nextExpenses);
    notify(`تم تحديث بيانات المصروف "${updated.title}" وإعادة احتساب الأرصدة.`);
    
    // Notify expense updated if amount changed
    if (oldExp && oldExp.amount !== updated.amount) {
      notifyExpenseRecorded(updated);
    }

    // Update cash transaction if amount changed
    if (oldExp && oldExp.amount !== updated.amount) {
      const idempotencyKey = `expense_${updated.id}`;
      const amountHalalas = Math.round(updated.amount * 100);
      try {
        await firestoreService.createCashTransactionAtomic({
          direction: 'expense',
          category: 'general_expense',
          amount: updated.amount,
          amountHalalas,
          date: updated.date,
          year: updated.year,
          sourceType: 'general_expense',
          sourceId: updated.id,
          description: `مصروف: ${updated.title} - ${updated.reason}`,
          recordedBy: user?.name ?? 'النظام',
          idempotencyKey,
        });
      } catch (error) {
        console.error('Error updating cash transaction for expense:', error);
        notify('تم تحديث المصروف لكن فشل تحديث الحركة النقدية.', 'warning');
      }
    }
  };

  // User Management - Direct Firebase Client SDK (Fund Manager only)
  const handleAddUser = async (u: Omit<SystemUser, 'id' | 'createdAt'>): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('user:manage');
    if (!authCheck.ok) return authCheck;

    try {
      if (!u.name?.trim()) {
        return { ok: false, error: 'يرجى إدخال الاسم الكامل للمستخدم' };
      }
      if (!u.username?.trim()) {
        return { ok: false, error: 'يرجى إدخال اسم المستخدم' };
      }
      // Validate password (minimum 8 chars)
      if (!u.password || u.password.length < 8) {
        return { ok: false, error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' };
      }
      if (u.role === 'رئيس المجموعة' && !u.groupId) {
        return { ok: false, error: 'يجب ربط رئيس المجموعة بمجموعة محددة' };
      }
      if (u.role === 'مسؤول القطات' && !u.linkedMemberId) {
        return { ok: false, error: 'يجب اختيار عضو نشط وربطه بحساب مسؤول القطات' };
      }

      await firestoreService.createUser({
        name: u.name.trim(),
        username: u.username.toLowerCase().trim(),
        role: u.role,
        groupId: u.role === 'رئيس المجموعة' ? u.groupId || undefined : undefined,
        groupName: u.role === 'رئيس المجموعة' ? u.groupName || '' : '',
        linkedMemberId: u.role === 'مسؤول القطات' ? u.linkedMemberId : undefined,
        linkedMemberName: u.role === 'مسؤول القطات' ? u.linkedMemberName : undefined,
        permissions: u.permissions || [],
        status: u.status || 'نشط',
        password: u.password,
      });

      const [refreshedUsers, refreshedGroups] = await Promise.all([
        firestoreService.listUsers(),
        firestoreService.listGroups(),
      ]);
      setUsersList(refreshedUsers);
      setGroups(refreshedGroups);
      invalidateRecipientCache();

      notify(`تم إنشاء حساب المستخدم "${u.name}" بنجاح.`, 'success');
      return { ok: true };
    } catch (error: any) {
      console.error('Error creating user:', error);
      const errorMsg =
        error?.code === 'permission-denied'
          ? 'لا يوجد صلاحية لإنشاء مستخدمين'
          : mapFirestoreErrorMessage(error, 'فشل إنشاء المستخدم. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleUpdateUser = async (updated: SystemUser): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('user:manage');
    if (!authCheck.ok) return authCheck;

    try {
      await firestoreService.updateUser(updated.id, {
        name: updated.name,
        username: updated.username,
        role: updated.role,
        groupId: updated.role === 'رئيس المجموعة' ? updated.groupId : undefined,
        groupName: updated.role === 'رئيس المجموعة' ? updated.groupName : '',
        linkedMemberId: updated.role === 'مسؤول القطات' ? updated.linkedMemberId : undefined,
        linkedMemberName: updated.role === 'مسؤول القطات' ? updated.linkedMemberName : undefined,
        permissions: updated.permissions || [],
        status: updated.status || 'نشط',
      });

      const [refreshedUsers, refreshedGroups] = await Promise.all([
        firestoreService.listUsers(),
        firestoreService.listGroups(),
      ]);
      setUsersList(refreshedUsers);
      setGroups(refreshedGroups);
      invalidateRecipientCache();

      if (updated.id === user?.id) {
        await refreshUser();
      }

      notify(`تم تحديث حساب وصلاحيات "${updated.name}".`, 'success');
      return { ok: true };
    } catch (error: any) {
      console.error('Error updating user:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تحديث المستخدم. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleToggleUserStatus = async (userId: string): Promise<void> => {
    if (!guardAction('user:manage').ok) return;

    if (userId === user?.id) {
      notify('لا يمكنك تعطيل حسابك الشخصي أثناء تسجيل الدخول.', 'warning');
      return;
    }
    try {
      const targetUser = usersList.find((u) => u.id === userId) || (await firestoreService.getUserById(userId));
      if (!targetUser) {
        notify('المستخدم غير موجود.', 'warning');
        return;
      }

      if (targetUser.role === 'مدير الصندوق' && targetUser.status === 'نشط') {
        notify('لا يمكن تعطيل حساب مدير الصندوق.', 'warning');
        return;
      }

      const newStatus = targetUser.status === 'نشط' ? 'معطل' : 'نشط';

      await firestoreService.updateUser(userId, { status: newStatus });

      const [refreshedUsers, refreshedGroups] = await Promise.all([
        firestoreService.listUsers(),
        firestoreService.listGroups(),
      ]);
      setUsersList(refreshedUsers);
      setGroups(refreshedGroups);
      invalidateRecipientCache();

      notify(`تم ${newStatus === 'نشط' ? 'تفعيل' : 'تعطيل'} حساب المستخدم.`, 'success');
    } catch (error: any) {
      console.error('Error toggling user status:', error);
      notify(mapFirestoreErrorMessage(error, 'فشل تحديث حالة المستخدم.'), 'warning');
    }
  };

  const handleImportOfficialMembers = async (importData?: Omit<Member, 'id' | 'serial'>[]): Promise<{ ok: boolean; error?: string }> => {
    const authCheck = guardAction('member:write');
    if (!authCheck.ok) return authCheck;

    try {
      const membersData = importData || (await import('./data/mockData')).INITIAL_MEMBERS.map(({ id, ...rest }) => rest);
      const result = await firestoreService.importOfficialMembers(membersData);
      if (result.imported > 0) {
        notify(`تم استيراد ${result.imported} عضواً رسمياً بنجاح.`);
        // Refresh members list
        firestoreService.listMembers().then(setMembers);
      }
      if (result.skipped > 0) {
        notify(`تم تخطي ${result.skipped} أعضاء مكررين (موجودين مسبقاً).`, 'info');
      }
      if (result.errors.length > 0) {
        notify(`أخطاء: ${result.errors.join('، ')}`, 'warning');
      }
      return { ok: true };
    } catch (error) {
      console.error('Error importing official members:', error);
      notify('فشل استيراد الأعضاء الرسميين.', 'warning');
      return { ok: false, error: 'فشل الاستيراد' };
    }
  };

  // ==================== FINANCIAL ENGINE HANDLERS ====================

  const handleCreateDuesForYear = async (
    year: number,
    options?: { mode?: 'all_eligible' | 'missing_only' }
  ): Promise<{ ok: boolean; error?: string; created?: number; enrolledMembersCount?: number }> => {
    const authCheck = guardAction('subscription:write');
    if (!authCheck.ok) return authCheck;

    const cfg = yearConfigs.find((y) => y.year === year);
    if (!cfg) return { ok: false, error: 'إعدادات السنة المالية غير موجودة.' };

    const activeEligibleMembers = members.filter(isMemberEligibleForDues);
    if (activeEligibleMembers.length === 0) {
      return { ok: false, error: 'لا يوجد أعضاء نشطون ومؤهلون (15 سنة فأكثر) لإنشاء مستحقات لهم.' };
    }

    if (toHalalas(cfg.foundingFee) === 0 && toHalalas(cfg.monthlyFee) === 0) {
      return { ok: false, error: 'لا يمكن إنشاء مستحقات بقيمة إجمالية صفر لهذه السنة.' };
    }

    try {
      const result = await firestoreService.createDuesForYear(year, cfg, activeEligibleMembers, {
        mode: options?.mode ?? 'all_eligible',
        yearConfigs,
      });

      const yearDues = await firestoreService.listDues({ year });
      const nextDues = [...dues.filter((d) => d.year !== year), ...yearDues];
      setDues(nextDues);

      const enrolledIds = Array.from(new Set(yearDues.map((d) => d.memberId)));
      const derivedSubs = enrolledIds.map((mId) =>
        deriveSubscriptionFromDues(
          mId,
          year,
          yearDues.filter((d) => d.memberId === mId),
          cfg,
          yearConfigs
        )
      );
      const nextSubs = [...subscriptions.filter((s) => s.year !== year), ...derivedSubs];
      setSubscriptions(nextSubs);
      syncMembersStatus(nextSubs, yearConfigs, nextDues);

      if (result.created === 0) {
        notify(`جميع الأعضاء المؤهلين لديهم مستحقات منشأة مسبقاً للسنة ${year}.`, 'info');
      } else {
        notify(`تم إنشاء ${result.created} مستحق بنجاح للسنة ${year}.`, 'success');
      }
      return {
        ok: true,
        created: result.created,
        enrolledMembersCount: result.enrolledMembersCount,
      };
    } catch (error) {
      console.error('Error creating dues:', error);
      notify('فشل إنشاء المستحقات. يرجى المحاولة مرة أخرى.', 'warning');
      return { ok: false, error: 'فشل إنشاء المستحقات.' };
    }
  };

  const handleEnsureMemberDuesForYear = async (
    memberId: string,
    targetYear: number
  ): Promise<{ ok: boolean; error?: string; created?: number }> => {
    const authCheck = guardAction('payment:write');
    if (!authCheck.ok) return authCheck;
    if (!isFundManager(user)) {
      return { ok: false, error: 'تهيئة المستحقات متاحة لمدير الصندوق فقط.' };
    }
    const member = members.find((m) => m.id === memberId);
    if (!member) return { ok: false, error: 'العضو غير موجود.' };
    if (!isMemberEligibleForDues(member)) {
      return { ok: false, error: 'العضو غير مؤهل (يجب أن يكون نشطاً وعمره 15 سنة فأكثر).' };
    }
    const cfg = yearConfigs.find((y) => y.year === targetYear);
    if (!cfg) return { ok: false, error: 'إعدادات السنة المالية غير موجودة.' };

    try {
      const res = await firestoreService.ensureMemberDuesForYear(member, targetYear, cfg, yearConfigs);
      const yearDues = await firestoreService.listDues({ year: targetYear });
      const nextDues = [...dues.filter((d) => d.year !== targetYear), ...yearDues];
      setDues(nextDues);

      const enrolledIds = Array.from(new Set(yearDues.map((d) => d.memberId)));
      const derivedSubs = enrolledIds.map((mId) =>
        deriveSubscriptionFromDues(
          mId,
          targetYear,
          yearDues.filter((d) => d.memberId === mId),
          cfg,
          yearConfigs
        )
      );
      const nextSubs = [...subscriptions.filter((s) => s.year !== targetYear), ...derivedSubs];
      setSubscriptions(nextSubs);
      syncMembersStatus(nextSubs, yearConfigs, nextDues);

      if (res.created > 0) {
        notify(`تمت تهيئة ${res.created} مستحق للعضو "${member.name}" لسنة ${targetYear}.`, 'success');
      }
      return { ok: true, created: res.created };
    } catch (error: any) {
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تهيئة مستحقات العضو لهذه السنة.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleRecordPaymentAtomic = async (data: {
    memberId: string;
    memberName: string;
    nationalId: string;
    groupId: string;
    groupName: string;
    year: number;
    amount: number;
    paymentMethod: 'تحويل بنكي' | 'نقدي' | 'شيك';
    date: string;
    notes: string;
    allocatedToFounding?: number;
    allocatedMonthIndices?: number[];
    duesToPay: { dueId: string; amount: number }[];
    submissionIdempotencyKey?: string;
  }): Promise<{ ok: boolean; error?: string; receiptNumber?: string }> => {
    const authCheck = guardAction('payment:write', data.groupId);
    if (!authCheck.ok) return authCheck;
    if (!isFundManager(user)) {
      return { ok: false, error: 'تسجيل المدفوعات متاح لمدير الصندوق فقط.' };
    }

    const member = members.find((m) => m.id === data.memberId);
    const planResult = validateAndBuildPaymentPlan({
      member,
      year: data.year,
      yearConfigs,
      dues,
      allocationsInput: data.duesToPay,
      paymentAmount: data.amount,
      date: data.date,
    });
    if (!planResult.ok) {
      return { ok: false, error: planResult.error };
    }

    const { plan } = planResult;
    const cfg = yearConfigs.find((y) => y.year === data.year)!;
    const submissionIdempotencyKey = data.submissionIdempotencyKey || crypto.randomUUID();

    const duesToUpdate = plan.duesToUpdate.map((dp) => ({
      dueId: dp.dueId,
      paidAmount: dp.paidAmount,
      allocatedHalalas: dp.allocatedHalalas,
    }));

    const paymentRecord: Omit<PaymentRecord, 'id'> = {
      entryType: 'payment',
      isReversed: false,
      memberId: plan.member.id,
      memberName: plan.member.name,
      nationalId: plan.member.nationalId,
      groupId: plan.member.groupId,
      groupName: plan.member.groupName,
      year: plan.year,
      monthsLabel: plan.monthsLabel,
      allocatedToFounding: plan.allocatedToFounding,
      allocatedMonthIndices: plan.allocatedMonthIndices,
      allocations: plan.allocations,
      dueAmount: plan.totalUnpaidBeforeYear,
      amount: plan.totalAmount,
      remainingAmount: plan.totalUnpaidAfterYear,
      paymentMethod: data.paymentMethod,
      date: data.date,
      status: plan.status,
      notes: data.notes,
      recordedByUid: user?.id,
      recordedByName: user?.name ?? 'مدير الصندوق',
      idempotencyKey: submissionIdempotencyKey,
    };

    const cashTransaction = {
      direction: 'income' as const,
      category: 'subscription' as CashTransactionCategory,
      amount: plan.totalAmount,
      amountHalalas: plan.totalAmountHalalas,
      date: data.date,
      year: plan.year,
      memberId: plan.member.id,
      memberName: plan.member.name,
      groupId: plan.member.groupId,
      groupName: plan.member.groupName,
      sourceType: 'subscription' as CashTransactionCategory,
      sourceId: '',
      description: `سداد اشتراك: ${plan.member.name} - سنة ${plan.year}`,
      notes: data.notes,
      recordedBy: user?.name ?? 'مدير الصندوق',
      idempotencyKey: `cash_${submissionIdempotencyKey}`,
    };

    try {
      const txResult = await firestoreService.recordPaymentAtomic({
        payment: paymentRecord,
        duesToUpdate,
        cashTransaction,
        submissionIdempotencyKey,
      });

      const [updatedYearDues, updatedPayments, updatedCashTxs] = await Promise.all([
        firestoreService.listDues({ year: data.year }),
        firestoreService.listPayments(),
        firestoreService.listCashTransactions().catch(() => cashTransactions),
      ]);
      const nextDues = [...dues.filter((d) => d.year !== data.year), ...updatedYearDues];
      setDues(nextDues);
      setPayments(updatedPayments);
      setCashTransactions(updatedCashTxs);

      const enrolledIds = Array.from(new Set(updatedYearDues.map((d) => d.memberId)));
      const derivedSubs = enrolledIds.map((mId) =>
        deriveSubscriptionFromDues(
          mId,
          data.year,
          updatedYearDues.filter((d) => d.memberId === mId),
          cfg,
          yearConfigs
        )
      );
      const nextSubs = [...subscriptions.filter((s) => s.year !== data.year), ...derivedSubs];
      setSubscriptions(nextSubs);
      syncMembersStatus(nextSubs, yearConfigs, nextDues);

      const nextEffectiveRev = sumEffectivePayments(updatedPayments);
      setExpenses((prev) => recalculateExpensesRunningBalance(prev, nextEffectiveRev));

      const savedRecord = updatedPayments.find((p) => p.id === txResult.paymentId) ?? {
        ...paymentRecord,
        id: txResult.paymentId,
        receiptNumber: txResult.receiptNumber,
      };
      notifyPaymentRecorded(savedRecord, true).catch(() => {});

      notify(
        `تم تسجيل السداد (${txResult.receiptNumber}) بمبلغ ${formatCurrency(plan.totalAmount)} للعضو ${plan.member.name}.`,
        'success'
      );
      return { ok: true, receiptNumber: txResult.receiptNumber };
    } catch (error: any) {
      console.error('Error recording payment:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل تسجيل السداد. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleReversePaymentAtomic = async (params: {
    paymentId: string;
    reason: string;
  }): Promise<{ ok: boolean; error?: string; reversalReceiptNumber?: string }> => {
    const authCheck = guardAction('payment:write');
    if (!authCheck.ok) return authCheck;
    if (!isFundManager(user)) {
      return { ok: false, error: 'عكس القيود المالية متاح لمدير الصندوق فقط.' };
    }

    const targetPayment = payments.find((p) => p.id === params.paymentId);
    if (!targetPayment) {
      return { ok: false, error: 'عملية السداد غير موجودة.' };
    }
    if (targetPayment.isReversed || targetPayment.entryType === 'reversal') {
      return { ok: false, error: 'هذه الدفعة معكوسة مسبقاً.' };
    }

    try {
      const res = await firestoreService.reversePaymentAtomic({
        paymentId: params.paymentId,
        reason: params.reason,
        reversalDate: getTodayIsoDate(),
      });

      const cfg = yearConfigs.find((y) => y.year === targetPayment.year);
      const [updatedYearDues, updatedPayments, updatedCashTxs] = await Promise.all([
        firestoreService.listDues({ year: targetPayment.year }),
        firestoreService.listPayments(),
        firestoreService.listCashTransactions().catch(() => cashTransactions),
      ]);

      const nextDues = [...dues.filter((d) => d.year !== targetPayment.year), ...updatedYearDues];
      setDues(nextDues);
      setPayments(updatedPayments);
      setCashTransactions(updatedCashTxs);

      if (cfg) {
        const enrolledIds = Array.from(new Set(updatedYearDues.map((d) => d.memberId)));
        const derivedSubs = enrolledIds.map((mId) =>
          deriveSubscriptionFromDues(
            mId,
            targetPayment.year,
            updatedYearDues.filter((d) => d.memberId === mId),
            cfg,
            yearConfigs
          )
        );
        const nextSubs = [...subscriptions.filter((s) => s.year !== targetPayment.year), ...derivedSubs];
        setSubscriptions(nextSubs);
        syncMembersStatus(nextSubs, yearConfigs, nextDues);
      } else {
        syncMembersStatus(subscriptions, yearConfigs, nextDues);
      }

      const nextEffectiveRev = sumEffectivePayments(updatedPayments);
      setExpenses((prev) => recalculateExpensesRunningBalance(prev, nextEffectiveRev));

      notifyPaymentReversed(targetPayment, params.reason, res.reversalReceiptNumber).catch(() => {});
      notify(
        `تم عكس الدفعة (${targetPayment.receiptNumber ?? targetPayment.id.slice(0, 8)}) وتوثيق قيد العكس (${res.reversalReceiptNumber}).`,
        'success'
      );
      return { ok: true, reversalReceiptNumber: res.reversalReceiptNumber };
    } catch (error: any) {
      console.error('Error reversing payment:', error);
      const errorMsg = mapFirestoreErrorMessage(error, 'فشل عكس عملية السداد. يرجى المحاولة مرة أخرى.');
      notify(errorMsg, 'warning');
      return { ok: false, error: errorMsg };
    }
  };

  const handleRefreshDues = async (year?: number) => {
    if (!guardAction('subscription:read').ok) return;
    try {
      const filters: { year?: number; groupId?: string } = {};
      if (year) filters.year = year;
      if (user?.role === 'رئيس المجموعة' && user.groupId) {
        filters.groupId = user.groupId;
      }
      const fetchedDues = await firestoreService.listDues(Object.keys(filters).length ? filters : undefined);
      if (year) {
        setDues((prev) => [...prev.filter((d) => d.year !== year), ...fetchedDues]);
      } else {
        setDues(fetchedDues);
      }
      notify('تم تحديث المستحقات من قاعدة البيانات.', 'success');
    } catch (error) {
      console.error('Error refreshing dues:', error);
      notify('فشل تحديث المستحقات.', 'warning');
    }
  };

  const handleRefreshPayments = async () => {
    if (!guardAction('payment:read').ok) return;
    try {
      const allPayments = await firestoreService.listPayments(
        user?.role === 'رئيس المجموعة' && user.groupId ? { groupId: user.groupId } : undefined
      );
      setPayments(allPayments);
    } catch (error) {
      console.error('Error refreshing payments:', error);
    }
  };

  const handleLoadAuditLogs = async () => {
    if (!guardAction('audit_log:read').ok) return;
    try {
      setIsLoading(true);
      const logs = await firestoreService.listAuditLogs({ limit: 1000 });
      setAuditLogs(logs);
    } catch (error) {
      console.error('Error loading audit logs:', error);
      notify('فشل تحميل سجل التدقيق', 'warning');
    } finally {
      setIsLoading(false);
    }
  };

  const handleRefreshAuditLogs = async () => {
    if (!guardAction('audit_log:read').ok) return;
    try {
      const logs = await firestoreService.listAuditLogs({ limit: 1000 });
      setAuditLogs(logs);
      notify('تم تحديث سجل التدقيق', 'success');
    } catch (error) {
      console.error('Error refreshing audit logs:', error);
      notify('فشل تحديث سجل التدقيق', 'warning');
    }
  };

  return {
    handleAddMember,
    handleUpdateMember,
    handleToggleArchiveMember,
    handleDeleteMember,
    handleCreateGroup,
    handleUpdateGroup,
    handleChangeGroupLeader,
    handleAssignMemberToGroup,
    handleRemoveMemberFromGroup,
    handleBatchMoveMembers,
    handleArchiveGroup,
    handleRestoreGroup,
    handleDeleteGroup,
    handleAddYearConfig,
    handleSetCurrentYear,
    handleUpdateYearStatus,
    handleUpdateYearConfig,
    handleUpdateYearConfigSafe,
    handleToggleMonthStatus,
    handleUpdateSubscriptionDetails,
    handleAddPayment,
    handleUpdatePayment,
    handleCreateDuesForYear,
    handleEnsureMemberDuesForYear,
    handleRecordPaymentAtomic,
    handleReversePaymentAtomic,
    handleRefreshDues,
    handleRefreshPayments,
    handleCreateQitta,
    handleUpdateQitta,
    handleCancelQitta,
    handleRecordParticipantPayment,
    handleAddMarriageAid,
    handleDisburseAid,
    handleAddExpense,
    handleUpdateExpense,
    handleAddUser,
    handleUpdateUser,
    handleToggleUserStatus,
    handleImportOfficialMembers,
    handleLoadAuditLogs,
    handleRefreshAuditLogs,
    isAuditLoading,
  };
}