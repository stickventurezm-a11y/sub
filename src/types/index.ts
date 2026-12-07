export type PageId =
  | 'dashboard'
  | 'members'
  | 'groups'
  | 'subscriptions'
  | 'payments'
  | 'overdue'
  | 'qittat'
  | 'marriage-aid'
  | 'expenses'
  | 'reports'
  | 'users'
  | 'settings'
  | 'audit-logs'
  | 'cash-transactions';

export type CustomPermissionId = string & { readonly __brand: unique symbol };

export interface CustomPermission {
  id: string;
  key: CustomPermissionId;
  name: string;
  description: string;
  createdAt: string;
  createdBy: string;
  isSystem: boolean; // false for custom, true for built-in
  // Which roles can be granted this permission
  availableForRoles: UserRole[];
}

export type SubscriptionStatus = 'مسدد' | 'متأخر' | 'مسدد جزئياً';
export type MonthCellStatus = 'paid' | 'overdue' | 'partial' | 'upcoming';
export type MemberStatus = 'نشط' | 'موقوف';

export interface Member {
  id: string;
  serial: number;
  name: string;
  nationalId: string;
  birthDate: string;
  groupId: string;
  groupName: string;
  joinDate: string;
  createdAt?: string;
  memberStatus: MemberStatus;
  subscriptionStatus: SubscriptionStatus;
  phone?: string;
}

export interface MemberDirectoryEntry {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  memberStatus: 'نشط' | 'موقوف';
  isEligible?: boolean;
}

export interface Group {
  id: string;
  name: string;
  leaderId: string;
  leaderUserId?: string;
  leaderName: string;
  description: string;
  createdAt: string;
  status?: 'نشط' | 'مؤرشفة';
  baseMemberCount?: number;
}

export type YearStatus = 'نشطة' | 'مغلقة' | 'قادمة';
export type YearCalendarType = 'هجري' | 'ميلادي';

export interface YearConfig {
  year: number;
  foundingFee: number;
  monthlyFee: number;
  monthsCount: number;
  status?: YearStatus;
  isCurrent?: boolean;
  calendarType?: YearCalendarType;
  createdAt?: string;
  updatedAt?: string;
}

export interface MemberYearSubscription {
  memberId: string;
  year: number;
  foundingStatus: 'paid' | 'overdue' | 'partial' | 'upcoming';
  foundingPaidAmount: number;
  months: MonthCellStatus[];
  monthPaidAmounts?: number[];
}

export type PaymentMethod = 'تحويل بنكي' | 'نقدي' | 'شيك';
export type PaymentStatus = 'مكتمل' | 'مدفوع جزئياً' | 'معكوس';
export type PaymentEntryType = 'payment' | 'reversal';

export interface PaymentAllocation {
  dueId: string;
  type: DueType;
  monthKey?: number;
  label: string;
  year: number;
  amountDueBefore: number;
  amountPaidBefore: number;
  amountRemainingBefore: number;
  allocatedAmount: number;
  amountRemainingAfter: number;
  amountDueBeforeHalalas: number;
  amountPaidBeforeHalalas: number;
  amountRemainingBeforeHalalas: number;
  allocatedHalalas: number;
  amountRemainingAfterHalalas: number;
}

export interface PaymentRecord {
  id: string;
  receiptNumber?: string;
  entryType?: PaymentEntryType;
  isReversed?: boolean;
  reversedAt?: string;
  reversedByUid?: string;
  reversedByName?: string;
  reversalReason?: string;
  reversalPaymentId?: string;
  reversedPaymentId?: string;
  memberId: string;
  memberName: string;
  nationalId: string;
  groupId?: string;
  groupName: string;
  year: number;
  monthsLabel: string;
  allocatedToFounding?: number;
  allocatedMonthIndices?: number[];
  allocations?: PaymentAllocation[];
  dueAmount: number;
  amount: number;
  remainingAmount: number;
  paymentMethod: PaymentMethod;
  date: string;
  status: PaymentStatus;
  notes: string;
  recordedByUid?: string;
  recordedByName?: string;
  cashTransactionId?: string;
  idempotencyKey?: string;
  createdAt?: string;
}

export type QittaParticipantStatus =
  | 'غير مسدد'
  | 'مدفوع جزئياً'
  | 'مسدد بالكامل'
  | 'سدد كامل المبلغ'
  | 'دفع جزئياً'
  | 'لم يدفع';

export interface QittaParticipant {
  memberId: string;
  memberName: string;
  shareAmount: number;
  paidAmount: number;
  status: QittaParticipantStatus;
  groupId: string;
  groupName?: string;
}

export type QittaStatus =
  | 'قيد التحصيل'
  | 'مكتملة السداد'
  | 'ملغاة'
  | 'مكتملة'
  | 'جديدة';

export interface Qitta {
  id: string;
  name: string;
  reason: string;
  description: string;
  billDate?: string;
  createdAt: string;
  notes?: string;
  totalAmount: number;
  collectedAmount?: number;
  remainingAmount?: number;
  distributionMode?: 'equal' | 'custom';
  status: QittaStatus;
  participants: QittaParticipant[];
  createdByUid?: string;
  createdByName?: string;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByName?: string;
  cancelledAt?: string;
  cancelledByUid?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  idempotencyKey?: string;
}

export interface QittaPayment {
  id: string;
  receiptNumber: string;
  qittaId: string;
  qittaNameSnapshot: string;
  memberId: string;
  memberNameSnapshot: string;
  groupId: string;
  amount: number;
  amountHalalas: number;
  shareAmountSnapshot: number;
  paidBeforeSnapshot: number;
  remainingAfterSnapshot: number;
  paymentDate: string;
  notes: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt: string;
  idempotencyKey: string;
  entryType: 'payment' | 'reversal';
}

export type MarriageAidStatus = 'مستحقة' | 'تم الصرف' | 'قيد الانتظار';

export interface MarriageAid {
  id: string;
  memberId: string;
  memberName: string;
  nationalId: string;
  birthDate: string;
  amount: number;
  dueDate: string;
  disbursementDate: string;
  status: MarriageAidStatus;
  notes: string;
  cashTransactionId?: string;
}

export type ExpenseCategory =
  | 'ضيافة ومناسبات'
  | 'مساعدات عاجلة'
  | 'تشغيل وإدارة'
  | 'صيانة ومرافق'
  | 'دعم أسري';

export interface Expense {
  id: string;
  operationNumber: string;
  year: number;
  title: string;
  reason: string;
  category: ExpenseCategory;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  date: string;
  recordedBy: string;
  notes: string;
  cashTransactionId?: string;
}

export type UserRole = 'مدير الصندوق' | 'رئيس المجموعة' | 'مسؤول القطات';

export interface SystemUser {
  id: string;
  name: string;
  username: string;
  role: UserRole;
  groupId?: string;
  groupName: string;
  linkedMemberId?: string;
  linkedMemberName?: string;
  permissions: PageId[];
  status: 'نشط' | 'معطل';
  createdAt: string;
  password?: string;
}

export interface SessionUser extends SystemUser {
  uid: string;
  mustChangePassword?: boolean;
}

export interface FundSettings {
  fundName: string;
  subName: string;
  currency: string;
  city: string;
  notifyOnPayment: boolean;
  notifyOnOverdue: boolean;
  notifyOnMarriageAid: boolean;
  monthlyReminderDay: number;
  compactTables: boolean;
}

export type ReportType =
  | 'comprehensive'
  | 'members'
  | 'member-statement'
  | 'groups'
  | 'annual-subs'
  | 'monthly-subs'
  | 'payments'
  | 'overdue'
  | 'expenses'
  | 'qittat'
  | 'marriage-aid';

export type CashTransactionDirection = 'income' | 'expense';
export type CashTransactionCategory = 'general_expense' | 'marriage_aid' | 'subscription' | 'qitta' | 'other';

export interface CashTransaction {
  id: string;
  direction: CashTransactionDirection;
  category: CashTransactionCategory;
  amount: number;
  amountHalalas: number;
  date: string;
  year: number;
  memberId?: string;
  memberName?: string;
  groupId?: string;
  groupName?: string;
  sourceType: CashTransactionCategory;
  sourceId: string;
  description?: string;
  notes?: string;
  recordedBy?: string;
  idempotencyKey: string;
  createdAt: any;
  runningBalanceHalalas?: number;
}

export interface AuditLog {
  id: string;
  action: string;
  performedByUid: string;
  performedByName: string;
  performedByRole: string;
  targetUserId?: string;
  targetEntityType?: string;
  targetEntityId?: string;
  details: Record<string, any>;
  timestamp: Date;
}

export type NotificationType =
  | 'payment'
  | 'payment_reversed'
  | 'expense'
  | 'qitta_created'
  | 'qitta_payment'
  | 'qitta_completed'
  | 'marriage_aid_created'
  | 'marriage_aid_due'
  | 'marriage_aid_disbursed'
  | 'member_created'
  | 'member_archived'
  | 'member_restored'
  | 'member_group_changed'
  | 'group_created'
  | 'group_leader_changed'
  | 'overdue_reminder'
  | 'subscription_reminder'
  | 'settings_changed';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface Notification {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  description: string;
  entityType: string;
  entityId: string;
  createdAt: Date;
  read: boolean;
  readAt?: Date;
  dedupeKey: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

export type DueType = 'founding' | 'monthly';

export interface Due {
  id: string;
  memberId: string;
  memberName: string;
  nationalId: string;
  groupId: string;
  groupName: string;
  year: number;
  type: DueType;
  monthKey?: number;
  amountDue: number;
  amountPaid: number;
  amountRemaining: number;
  amountDueHalalas: number;
  amountPaidHalalas: number;
  amountRemainingHalalas: number;
  originalAmountDue?: number;
  originalAmountDueHalalas?: number;
  feeAdjustedAt?: string;
  feeAdjustmentReason?: string;
  status: 'paid' | 'overdue' | 'partial' | 'upcoming';
  createdAt: string;
  updatedAt: string;
}

export interface ReportFilterDTO {
  reportType: ReportType;
  year: number | 'all';
  groupId: string | 'all';
  memberId: string | 'all';
  fromDate: string;
  toDate: string;
  statusFilter: string | 'all';
  operationType: 'all' | 'payments' | 'expenses' | 'qittat' | 'marriage-aid';
}