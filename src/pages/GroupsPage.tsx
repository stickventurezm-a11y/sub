import React, { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Users,
  Crown,
  AlertCircle,
  ArrowRight,
  UserPlus,
  RefreshCw,
  Layers,
  Pencil,
  ArrowLeftRight,
  ShieldAlert,
  Archive,
  RotateCcw,
  Trash2,
  UserMinus,
} from 'lucide-react';
import {
  Group,
  Member,
  MemberYearSubscription,
  SystemUser,
  YearConfig,
} from '../types';
import { ConfirmModal, EmptyState, Modal, PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import {
  addCurrency,
  computeMemberYearTotals,
  createDefaultSubscription,
  formatCurrency,
  getDefaultActiveYear,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  normalizeArabicSearch,
  toHalalas,
} from '../utils/formatters';

export function GroupsPage({
  groups,
  members,
  users,
  subscriptions,
  yearConfigs,
  currentUser,
  onCreateGroup,
  onUpdateGroup,
  onChangeGroupLeader,
  onAssignMemberToGroup,
  onRemoveMemberFromGroup,
  onBatchMoveMembers,
  onArchiveGroup,
  onRestoreGroup,
  onDeleteGroup,
  onSelectMember,
  loadError,
  onRetryLoad,
}: {
  groups: Group[];
  members: Member[];
  users: SystemUser[];
  subscriptions: MemberYearSubscription[];
  yearConfigs: YearConfig[];
  currentUser: SystemUser;
  onCreateGroup: (data: {
    name: string;
    leaderId?: string;
    leaderUserId?: string;
    description: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateGroup: (group: Group) => Promise<{ ok: boolean; error?: string }>;
  onChangeGroupLeader: (
    groupId: string,
    newLeaderId: string,
    newLeaderUserId?: string | null
  ) => Promise<{ ok: boolean; error?: string }>;
  onAssignMemberToGroup: (memberId: string, groupId: string) => Promise<{ ok: boolean; error?: string }>;
  onRemoveMemberFromGroup: (memberId: string) => Promise<{ ok: boolean; error?: string }>;
  onBatchMoveMembers: (memberIds: string[], groupId: string) => Promise<{ ok: boolean; error?: string }>;
  onArchiveGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>;
  onRestoreGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteGroup: (groupId: string) => Promise<{ ok: boolean; error?: string }>;
  onSelectMember: (memberId: string) => void;
  loadError?: string;
  onRetryLoad?: () => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const canManageGroups = currentUser.role === 'مدير الصندوق';

  const visibleGroups = isGroupLeader
    ? currentUser.groupId
      ? groups.filter((g) => g.id === currentUser.groupId)
      : []
    : groups;

  const leaderAccounts = users.filter((u) => u.role === 'رئيس المجموعة' && u.status === 'نشط');

  const [selectedYear, setSelectedYear] = useState<number>(() =>
    getDefaultActiveYear(yearConfigs)
  );
  const hasPickedYearRef = useRef(false);
  useEffect(() => {
    if (!hasPickedYearRef.current && yearConfigs.length > 0) {
      setSelectedYear(getDefaultActiveYear(yearConfigs));
    }
  }, [yearConfigs]);

  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(
    isGroupLeader ? currentUser.groupId || null : null
  );

  useEffect(() => {
    if (isGroupLeader) {
      setSelectedGroupId(currentUser.groupId || null);
    }
  }, [isGroupLeader, currentUser.groupId]);

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [leaderModalOpen, setLeaderModalOpen] = useState(false);
  const [addMemberModalOpen, setAddMemberModalOpen] = useState(false);
  const [moveMemberTarget, setMoveMemberTarget] = useState<Member | null>(null);
  const [moveDestinationGroupId, setMoveDestinationGroupId] = useState('');

  const [archiveTarget, setArchiveTarget] = useState<Group | null>(null);
  const [restoreTarget, setRestoreTarget] = useState<Group | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Group | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    groupName?: string;
    leader?: string;
    member?: string;
    moveGroup?: string;
  }>({});

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupLeaderId, setNewGroupLeaderId] = useState('');
  const [newGroupLeaderUserId, setNewGroupLeaderUserId] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  const [editGroupName, setEditGroupName] = useState('');
  const [editGroupDesc, setEditGroupDesc] = useState('');

  const [chosenLeaderId, setChosenLeaderId] = useState('');
  const [chosenLeaderUserId, setChosenLeaderUserId] = useState('');
  const [chosenMemberId, setChosenMemberId] = useState('');

  const activeConfig = yearConfigs.find((y) => y.year === selectedYear) ?? yearConfigs[0];

  const getGroupMetrics = (group: Group) => {
    const groupMembers = members.filter((m) => m.groupId === group.id);
    let totalDue = 0;
    let totalRemaining = 0;
    let overdueCount = 0;

    groupMembers.forEach((m) => {
      const sub =
        subscriptions.find((s) => s.memberId === m.id && s.year === selectedYear) ??
        (activeConfig ? createDefaultSubscription(m.id, activeConfig.year, yearConfigs) : undefined);
      const totals = computeMemberYearTotals(sub, activeConfig);
      totalDue = addCurrency(totalDue, totals.totalDue);
      totalRemaining = addCurrency(totalRemaining, totals.remaining);
      if (isSubscriptionRowOverdue(sub, totals, selectedYear, yearConfigs)) {
        overdueCount += 1;
      }
    });

    return {
      groupMembers,
      displayMemberCount: groupMembers.length,
      overdueCount,
      totalDue,
      totalRemaining,
    };
  };

  const selectedGroup = selectedGroupId
    ? visibleGroups.find((g) => g.id === selectedGroupId) ?? null
    : null;

  if (selectedGroup) {
    const metrics = getGroupMetrics(selectedGroup);
    const otherMembers = members.filter((m) => m.groupId !== selectedGroup.id);
    const otherGroups = groups.filter((g) => g.id !== selectedGroup.id && g.status !== 'مؤرشفة');
    const linkedLeaderUser = users.find((u) => u.id === selectedGroup.leaderUserId);
    const isArchivedGroup = selectedGroup.status === 'مؤرشفة';

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {!isGroupLeader ? (
            <button
              type="button"
              onClick={() => setSelectedGroupId(null)}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-xs sm:text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>العودة للمجموعات</span>
            </button>
          ) : (
            <div className="text-sm font-bold text-[#123B70]">لوحة مجموعتي</div>
          )}

          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => {
                hasPickedYearRef.current = true;
                setSelectedYear(Number(e.target.value));
              }}
              aria-label="السنة المالية للمجموعة"
              className="flex-1 sm:flex-none min-w-[110px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-[#123B70] focus:outline-none focus:border-[#2878C8]"
            >
              {yearConfigs.map((y) => (
                <option key={y.year} value={y.year}>
                  سنة {y.year}
                </option>
              ))}
            </select>

            {canManageGroups && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditGroupName(selectedGroup.name);
                    setEditGroupDesc(selectedGroup.description);
                    setModalError('');
                    setFieldErrors({});
                    setEditModalOpen(true);
                  }}
                  className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-xs sm:text-sm font-semibold text-[#172B45] whitespace-nowrap cursor-pointer"
                >
                  <Pencil className="w-4 h-4 text-[#2878C8]" />
                  <span>تعديل المجموعة</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChosenLeaderId(selectedGroup.leaderId ?? '');
                    setChosenLeaderUserId(selectedGroup.leaderUserId ?? '');
                    setModalError('');
                    setFieldErrors({});
                    setLeaderModalOpen(true);
                  }}
                  className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-xs sm:text-sm font-semibold text-[#172B45] whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-[#2878C8]" />
                  <span>تعيين / تغيير الرئيس</span>
                </button>
                {!isArchivedGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setChosenMemberId(otherMembers[0]?.id ?? '');
                      setModalError('');
                      setFieldErrors({});
                      setAddMemberModalOpen(true);
                    }}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-xs sm:text-sm font-semibold text-white whitespace-nowrap cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>إضافة عضو</span>
                  </button>
                )}
                {isArchivedGroup ? (
                  <button
                    type="button"
                    onClick={() => setRestoreTarget(selectedGroup)}
                    className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-[#16A36A]/10 hover:bg-[#16A36A]/20 text-xs sm:text-sm font-semibold text-[#127C51] whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>استعادة</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(selectedGroup)}
                    className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-[#E99A35]/14 hover:bg-[#E99A35]/20 text-xs sm:text-sm font-semibold text-[#A6630C] whitespace-nowrap cursor-pointer"
                  >
                    <Archive className="w-4 h-4" />
                    <span>أرشفة</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedGroup)}
                  title="حذف المجموعة (مسموح فقط إذا كانت فارغة تماماً)"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-[#DC5555]/10 hover:bg-[#DC5555]/18 text-[#B83838] cursor-pointer"
                  aria-label="حذف المجموعة"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        {isGroupLeader && (
          <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#123B70]">
            <ShieldAlert className="w-4 h-4 text-[#2878C8] shrink-0" />
            <span>
              صلاحية <strong>رئيس المجموعة</strong>: يمكنك الاطلاع على أعضاء مجموعتك وبياناتهم
              واشتراكاتهم فقط دون إمكانية تعديل البيانات أو إدارة مجموعات أخرى.
            </span>
          </div>
        )}

        {isArchivedGroup && (
          <div className="bg-[#E99A35]/12 border border-[#E99A35]/35 rounded-xl px-4 py-3 flex items-center justify-between gap-2.5 text-xs text-[#A6630C]">
            <span>هذه المجموعة مؤرشفة حالياً ولا يمكن إضافة أعضاء جدد إليها مع الحفاظ الكامل على السجل المالي لأعضائها.</span>
          </div>
        )}

        {/* Group Info Header */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-[#172B45]">{selectedGroup.name}</h1>
                {isArchivedGroup && <StatusIndicator label="مؤرشفة" tone="neutral" />}
              </div>
              <p className="mt-1 text-xs sm:text-sm text-[#5A687A]">{selectedGroup.description}</p>
            </div>
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-[#EAF3FC] text-[#123B70] shrink-0">
              <Crown className="w-5 h-5 text-[#2878C8] shrink-0" />
              <div>
                <div className="text-[11px] text-[#5A687A]">رئيس المجموعة</div>
                <div className="text-sm font-bold">{selectedGroup.leaderName || 'بدون رئيس معيّن'}</div>
                {linkedLeaderUser && (
                  <div className="text-[10px] text-[#2878C8] font-mono" dir="ltr">
                    @{linkedLeaderUser.username}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Group KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <StatCard
            title="أعضاء المجموعة الفعليون"
            value={`${metrics.displayMemberCount} عضو`}
            subtitle={`تضم جميع الأعضاء المسجلين بالمجموعة`}
            icon={Users}
            accent="royal"
          />
          <StatCard
            title={`إجمالي المستحق (${selectedYear})`}
            value={formatCurrency(metrics.totalDue)}
            subtitle={`للسنة المالية ${selectedYear}`}
            icon={Layers}
            accent="blue"
          />
          <StatCard
            title={
              isFutureScheduledYear(selectedYear, yearConfigs)
                ? `المتبقي المجدول (${selectedYear})`
                : `المتأخرات في المجموعة (${selectedYear})`
            }
            value={formatCurrency(metrics.totalRemaining)}
            subtitle={
              isFutureScheduledYear(selectedYear, yearConfigs) && metrics.overdueCount === 0
                ? 'سنة مستقبلية مجدولة بدون متأخرات'
                : `${metrics.overdueCount} عضو لديهم متبقي`
            }
            icon={AlertCircle}
            accent={
              isFutureScheduledYear(selectedYear, yearConfigs) && metrics.overdueCount === 0
                ? 'blue'
                : metrics.totalRemaining > 0
                  ? 'red'
                  : 'green'
            }
          />
        </div>

        {/* Members inside Group: Desktop Table */}
        <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="text-base font-bold text-[#172B45]">أعضاء المجموعة وحالة السداد ({selectedYear})</h3>
          </div>
          {metrics.groupMembers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="لا يوجد أعضاء مسجلون في هذه المجموعة"
              description="يمكنك إضافة أعضاء للمجموعة باستخدام زر إضافة عضو في الأعلى."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                    <th className="py-3.5 px-4">اسم العضو</th>
                    <th className="py-3.5 px-4">رقم الهوية</th>
                    <th className="py-3.5 px-4">المستحق ({selectedYear})</th>
                    <th className="py-3.5 px-4">المسدد</th>
                    <th className="py-3.5 px-4">المتبقي</th>
                    <th className="py-3.5 px-4">حالة الاشتراك</th>
                    {canManageGroups && <th className="py-3.5 px-4 text-center">نقل</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {metrics.groupMembers.map((m) => {
                    const sub =
                      subscriptions.find(
                        (s) => s.memberId === m.id && s.year === selectedYear
                      ) ?? createDefaultSubscription(m.id, selectedYear, yearConfigs);
                    const totals = computeMemberYearTotals(sub, activeConfig);
                    const isFutureUntouched =
                      isFutureScheduledYear(selectedYear, yearConfigs) &&
                      toHalalas(totals.totalPaid) === 0 &&
                      !sub.months.some((c) => c === 'overdue' || c === 'partial');
                    const statusLabel =
                      toHalalas(totals.remaining) === 0 && toHalalas(totals.totalDue) > 0
                        ? 'مسدد'
                        : toHalalas(totals.totalPaid) > 0
                          ? 'مسدد جزئياً'
                          : isFutureUntouched
                            ? 'قادم'
                            : 'متأخر';
                    return (
                      <tr key={m.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectMember(m.id)}
                            className="font-bold text-[#123B70] hover:text-[#2878C8] hover:underline cursor-pointer"
                          >
                            {m.name}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums">{m.nationalId}</td>
                        <td className="py-3.5 px-4 font-semibold tabular-nums">
                          {formatCurrency(totals.totalDue)}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#16A36A] tabular-nums">
                          {formatCurrency(totals.totalPaid)}
                        </td>
                        <td
                          className={`py-3.5 px-4 font-bold tabular-nums ${
                            totals.remaining > 0
                              ? isFutureUntouched
                                ? 'text-[#5A687A]'
                                : 'text-[#DC5555]'
                              : 'text-[#5A687A]'
                          }`}
                        >
                          {formatCurrency(totals.remaining)}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusIndicator
                            label={statusLabel}
                            tone={
                              statusLabel === 'مسدد'
                                ? 'success'
                                : statusLabel === 'متأخر'
                                  ? 'danger'
                                  : statusLabel === 'قادم'
                                    ? 'neutral'
                                    : 'warning'
                            }
                          />
                        </td>
                        {canManageGroups && (
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setMoveMemberTarget(m);
                                setMoveDestinationGroupId(otherGroups[0]?.id ?? '');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-[#EAF3FC] text-xs font-semibold text-[#172B45] hover:text-[#123B70] transition-colors cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5" />
                              <span>نقل</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Members inside Group: Mobile Cards */}
        <div className="md:hidden space-y-3">
          {metrics.groupMembers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="لا يوجد أعضاء مسجلون في هذه المجموعة"
              description="يمكنك إضافة أعضاء للمجموعة باستخدام زر إضافة عضو في الأعلى."
            />
          ) : (
            metrics.groupMembers.map((m) => {
              const sub =
                subscriptions.find(
                  (s) => s.memberId === m.id && s.year === selectedYear
                ) ?? createDefaultSubscription(m.id, selectedYear, yearConfigs);
              const totals = computeMemberYearTotals(sub, activeConfig);
              const isFutureUntouched =
                isFutureScheduledYear(selectedYear, yearConfigs) &&
                toHalalas(totals.totalPaid) === 0 &&
                !sub.months.some((c) => c === 'overdue' || c === 'partial');
              const statusLabel =
                toHalalas(totals.remaining) === 0 && toHalalas(totals.totalDue) > 0
                  ? 'مسدد'
                  : toHalalas(totals.totalPaid) > 0
                    ? 'مسدد جزئياً'
                    : isFutureUntouched
                      ? 'قادم'
                      : 'متأخر';
              return (
                <div key={m.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-[0_1px_2px_rgba(18,59,112,0.03)]">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectMember(m.id)}
                        className="text-sm font-bold text-[#123B70] hover:underline text-right cursor-pointer"
                      >
                        {m.name}
                      </button>
                      <div className="text-xs text-[#5A687A] tabular-nums mt-0.5">{m.nationalId}</div>
                    </div>
                    <StatusIndicator
                      label={statusLabel}
                      tone={
                        statusLabel === 'مسدد'
                          ? 'success'
                          : statusLabel === 'متأخر'
                            ? 'danger'
                            : statusLabel === 'قادم'
                              ? 'neutral'
                              : 'warning'
                      }
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-[#F8FAFC] text-center text-xs tabular-nums">
                    <div>
                      <div className="text-[11px] text-[#5A687A]">المستحق</div>
                      <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(totals.totalDue)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5A687A]">المسدد</div>
                      <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(totals.totalPaid)}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#5A687A]">المتبقي</div>
                      <div
                        className={`font-bold mt-0.5 ${
                          totals.remaining > 0
                            ? isFutureUntouched
                              ? 'text-[#5A687A]'
                              : 'text-[#B83838]'
                            : 'text-[#5A687A]'
                        }`}
                      >
                        {formatCurrency(totals.remaining)}
                      </div>
                    </div>
                  </div>
                  {canManageGroups && otherGroups.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalError('');
                        setFieldErrors({});
                        setMoveMemberTarget(m);
                        setMoveDestinationGroupId(otherGroups[0]?.id ?? '');
                      }}
                      className="w-full min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#172B45] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <ArrowLeftRight className="w-4 h-4" />
                      <span>نقل لمجموعة أخرى</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Edit Group Modal */}
        <Modal
          isOpen={editModalOpen}
          onClose={() => !isSubmitting && setEditModalOpen(false)}
          title="تعديل بيانات المجموعة"
          size="sm"
        >
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (isSubmitting) return;
              const cleanName = editGroupName.trim();
              if (!cleanName) {
                setFieldErrors({ groupName: 'يرجى إدخال اسم المجموعة.' });
                setModalError('يرجى إدخال اسم المجموعة.');
                return;
              }
              if (cleanName.length > 120) {
                setFieldErrors({ groupName: 'اسم المجموعة يجب ألا يتجاوز 120 حرفاً.' });
                setModalError('اسم المجموعة يجب ألا يتجاوز 120 حرفاً.');
                return;
              }
              const duplicate = groups.find(
                (g) =>
                  g.id !== selectedGroup.id &&
                  normalizeArabicSearch(g.name) === normalizeArabicSearch(cleanName)
              );
              if (duplicate) {
                setFieldErrors({ groupName: 'يوجد مجموعة أخرى بنفس الاسم بالفعل.' });
                setModalError('يوجد مجموعة أخرى بنفس الاسم بالفعل.');
                return;
              }
              setFieldErrors({});
              setModalError('');
              setIsSubmitting(true);
              try {
                const res = await onUpdateGroup({
                  ...selectedGroup,
                  name: cleanName,
                  description: editGroupDesc.trim(),
                });
                if (!res.ok) {
                  setModalError(res.error ?? 'تعذر حفظ التعديلات.');
                  return;
                }
                setEditModalOpen(false);
              } finally {
                setIsSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            {modalError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
                {modalError}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">اسم المجموعة</label>
              <input
                type="text"
                value={editGroupName}
                onChange={(e) => {
                  setEditGroupName(e.target.value);
                  if (fieldErrors.groupName) setFieldErrors((prev) => ({ ...prev, groupName: undefined }));
                }}
                className={`w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none ${
                  fieldErrors.groupName ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              />
              {fieldErrors.groupName && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.groupName}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">وصف المجموعة</label>
              <textarea
                rows={3}
                value={editGroupDesc}
                onChange={(e) => setEditGroupDesc(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setEditModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'جاري الحفظ...' : 'حفظ التعديلات'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Change Leader Modal */}
        <Modal
          isOpen={leaderModalOpen}
          onClose={() => !isSubmitting && setLeaderModalOpen(false)}
          title="تعيين / تغيير رئيس المجموعة"
          subtitle={selectedGroup.name}
          size="sm"
        >
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (isSubmitting) return;
              if (!chosenLeaderId && !chosenLeaderUserId) {
                const msg = 'اختر حساب رئيس المجموعة أو عضو المجموعة، أو استخدم زر إلغاء التعيين.';
                setFieldErrors({ leader: msg });
                setModalError(msg);
                return;
              }
              setFieldErrors({});
              setModalError('');
              setIsSubmitting(true);
              try {
                const res = await onChangeGroupLeader(
                  selectedGroup.id,
                  chosenLeaderId,
                  chosenLeaderUserId || null
                );
                if (!res.ok) {
                  setModalError(res.error ?? 'تعذر تحديث رئيس المجموعة.');
                  return;
                }
                setLeaderModalOpen(false);
              } finally {
                setIsSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            {modalError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
                {modalError}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                حساب رئيس المجموعة (للدخول والصلاحيات)
              </label>
              <select
                value={chosenLeaderUserId}
                onChange={(e) => {
                  setChosenLeaderUserId(e.target.value);
                  if (fieldErrors.leader) setFieldErrors((prev) => ({ ...prev, leader: undefined }));
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm focus:outline-none ${
                  fieldErrors.leader ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              >
                <option value="">بدون حساب دخول مرتبط</option>
                {leaderAccounts.map((u) => {
                  const otherGroup = groups.find(
                    (g) => g.id !== selectedGroup.id && g.leaderUserId === u.id
                  );
                  return (
                    <option key={u.id} value={u.id}>
                      {u.name} (@{u.username}){otherGroup ? ` — معيّن على: ${otherGroup.name}` : ''}
                    </option>
                  );
                })}
              </select>
              {fieldErrors.leader && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.leader}</p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                ربط بملف عضو (اختياري)
              </label>
              <select
                value={chosenLeaderId}
                onChange={(e) => setChosenLeaderId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              >
                <option value="">بدون ربط بملف عضو</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.groupName})
                  </option>
                ))}
              </select>
            </div>
            {(selectedGroup.leaderUserId || selectedGroup.leaderId) && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={async () => {
                  if (isSubmitting) return;
                  setModalError('');
                  setIsSubmitting(true);
                  try {
                    const res = await onChangeGroupLeader(selectedGroup.id, '', null);
                    if (!res.ok) {
                      setModalError(res.error ?? 'تعذر إلغاء تعيين رئيس المجموعة.');
                      return;
                    }
                    setLeaderModalOpen(false);
                  } finally {
                    setIsSubmitting(false);
                  }
                }}
                className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#DC5555]/10 hover:bg-[#DC5555]/15 text-[#B83838] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <UserMinus className="w-4 h-4" />
                <span>إلغاء تعيين رئيس المجموعة الحالي</span>
              </button>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setLeaderModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'جاري الاعتماد...' : 'اعتماد الرئيس'}
              </button>
            </div>
          </form>
        </Modal>

        {/* Add Member to Group Modal */}
        <Modal
          isOpen={addMemberModalOpen}
          onClose={() => !isSubmitting && setAddMemberModalOpen(false)}
          title="إضافة عضو إلى المجموعة"
          subtitle={selectedGroup.name}
          size="sm"
        >
          {otherMembers.length === 0 ? (
            <p className="text-sm text-[#5A687A]">جميع الأعضاء مضافون بالفعل إلى هذه المجموعة.</p>
          ) : (
            <form
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                if (isSubmitting) return;
                if (!chosenMemberId) {
                  const msg = 'يرجى اختيار العضو المراد نقله إلى هذه المجموعة.';
                  setFieldErrors({ member: msg });
                  setModalError(msg);
                  return;
                }
                setFieldErrors({});
                setModalError('');
                setIsSubmitting(true);
                try {
                  const res = await onAssignMemberToGroup(chosenMemberId, selectedGroup.id);
                  if (!res.ok) {
                    setModalError(res.error ?? 'تعذر إضافة العضو للمجموعة.');
                    return;
                  }
                  setAddMemberModalOpen(false);
                } finally {
                  setIsSubmitting(false);
                }
              }}
              className="space-y-4"
            >
              {modalError && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
                  {modalError}
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  اختر العضو المراد نقله أو إضافته
                </label>
                <select
                  value={chosenMemberId}
                  onChange={(e) => {
                    setChosenMemberId(e.target.value);
                    if (fieldErrors.member) setFieldErrors((prev) => ({ ...prev, member: undefined }));
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm focus:outline-none ${
                    fieldErrors.member ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                  }`}
                >
                  {otherMembers.length === 0 ? (
                    <option value="" disabled>لا يوجد أعضاء متاحين للنقل</option>
                  ) : (
                    <>
                      <option value="" disabled>اختر العضو...</option>
                      {otherMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} — حالياً: {m.groupName}
                        </option>
                      ))}
                    </>
                  )}
                </select>
                {fieldErrors.member && (
                  <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.member}</p>
                )}
              </div>
              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setAddMemberModalOpen(false)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? 'جاري الإضافة...' : 'إضافة للمجموعة'}
                </button>
              </div>
            </form>
          )}
        </Modal>

        {/* Move Member to Another Group Modal */}
        <Modal
          isOpen={Boolean(moveMemberTarget)}
          onClose={() => !isSubmitting && setMoveMemberTarget(null)}
          title="نقل عضو إلى مجموعة أخرى"
          subtitle={moveMemberTarget?.name}
          size="sm"
        >
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (isSubmitting || !moveMemberTarget) return;
              if (!moveDestinationGroupId) {
                const msg = 'يرجى اختيار المجموعة الجديدة.';
                setFieldErrors({ moveGroup: msg });
                setModalError(msg);
                return;
              }
              setFieldErrors({});
              setModalError('');
              setIsSubmitting(true);
              try {
                const res = await onAssignMemberToGroup(moveMemberTarget.id, moveDestinationGroupId);
                if (!res.ok) {
                  setModalError(res.error ?? 'تعذر نقل العضو.');
                  return;
                }
                setMoveMemberTarget(null);
              } finally {
                setIsSubmitting(false);
              }
            }}
            className="space-y-4"
          >
            {modalError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
                {modalError}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                المجموعة الجديدة
              </label>
              <select
                value={moveDestinationGroupId}
                onChange={(e) => {
                  setMoveDestinationGroupId(e.target.value);
                  if (fieldErrors.moveGroup) setFieldErrors((prev) => ({ ...prev, moveGroup: undefined }));
                }}
                className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm focus:outline-none ${
                  fieldErrors.moveGroup ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              >
                {otherGroups.length === 0 ? (
                  <option value="" disabled>لا يوجد مجموعات أخرى نشطة متاحة</option>
                ) : (
                  <>
                    <option value="" disabled>اختر المجموعة...</option>
                    {otherGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
              {fieldErrors.moveGroup && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.moveGroup}</p>
              )}
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setMoveMemberTarget(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSubmitting || otherGroups.length === 0}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
              >
                {isSubmitting ? 'جاري النقل...' : 'تأكيد النقل'}
              </button>
            </div>
          </form>
        </Modal>

        <ConfirmModal
          isOpen={Boolean(archiveTarget)}
          onClose={() => setArchiveTarget(null)}
          onConfirm={() => archiveTarget && void onArchiveGroup(archiveTarget.id)}
          variant="warning"
          confirmLabel="تأكيد الأرشفة"
          title="تأكيد أرشفة المجموعة"
          message={`سيتم أرشفة مجموعة "${archiveTarget?.name ?? ''}" مع الحفاظ الكامل على جميع أعضائها وسجلاتهم المالية والتاريخية.`}
        />
        <ConfirmModal
          isOpen={Boolean(restoreTarget)}
          onClose={() => setRestoreTarget(null)}
          onConfirm={() => restoreTarget && void onRestoreGroup(restoreTarget.id)}
          variant="primary"
          confirmLabel="تأكيد الاستعادة"
          title="استعادة المجموعة"
          message={`هل تريد إعادة تفعيل مجموعة "${restoreTarget?.name ?? ''}"؟`}
        />
        <ConfirmModal
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => {
            if (deleteTarget) {
              void onDeleteGroup(deleteTarget.id).then((res) => {
                if (res.ok) setSelectedGroupId(null);
              });
            }
          }}
          variant="danger"
          confirmLabel="حذف المجموعة نهائياً"
          title="تأكيد حذف المجموعة"
          message={`هل تريد حذف مجموعة "${deleteTarget?.name ?? ''}"؟ يُسمح بالحذف فقط إذا كانت المجموعة خالية تماماً من الأعضاء والسجلات المالية والمستخدمين المرتبطين.`}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="إدارة المجموعات"
        description="تنظيم المجموعات العائلية ورؤسائها ومتابعة مستحقات كل مجموعة من البيانات الفعلية."
        action={
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => {
                hasPickedYearRef.current = true;
                setSelectedYear(Number(e.target.value));
              }}
              aria-label="السنة المالية للمجموعات"
              className="flex-1 sm:flex-none min-w-[140px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-[#123B70] focus:outline-none focus:border-[#2878C8]"
            >
              {yearConfigs.map((y) => (
                <option key={y.year} value={y.year}>
                  السنة المالية {y.year}
                </option>
              ))}
            </select>
            {canManageGroups && (
              <button
                type="button"
                onClick={() => {
                  setNewGroupName('');
                  setNewGroupLeaderId('');
                  setNewGroupLeaderUserId('');
                  setNewGroupDesc('');
                  setModalError('');
                  setFieldErrors({});
                  setCreateModalOpen(true);
                }}
                className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء مجموعة جديدة</span>
              </button>
            )}
          </div>
        }
      />

      {loadError && (
        <div
          className="bg-[#DC5555]/10 border border-[#DC5555]/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#B83838]"
          role="alert"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="min-h-[40px] px-4 rounded-xl bg-white border border-[#DC5555]/30 hover:bg-[#DC5555]/5 text-xs font-bold text-[#B83838] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>
      )}

      {visibleGroups.length === 0 && loadError ? null : visibleGroups.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={
            isGroupLeader && !currentUser.groupId
              ? 'لا توجد مجموعة مرتبطة بالحساب'
              : 'لا توجد مجموعات مسجلة'
          }
          description={
            isGroupLeader && !currentUser.groupId
              ? 'حسابك بصلاحية رئيس المجموعة غير مرتبط بمجموعة حالياً. يرجى التواصل مع مدير الصندوق.'
              : 'يمكنك إنشاء المجموعة الأولى لتنظيم الأعضاء ورؤساء المجموعات ومتابعة السداد.'
          }
          action={
            canManageGroups ? (
              <button
                type="button"
                onClick={() => {
                  setNewGroupName('');
                  setNewGroupLeaderId('');
                  setNewGroupLeaderUserId('');
                  setNewGroupDesc('');
                  setModalError('');
                  setFieldErrors({});
                  setCreateModalOpen(true);
                }}
                className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>إنشاء مجموعة جديدة</span>
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
          {visibleGroups.map((group) => {
            const metrics = getGroupMetrics(group);
            const isArchived = group.status === 'مؤرشفة';
            return (
              <div
                key={group.id}
                className={`h-full bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] hover:border-[#4A90D9]/60 transition-colors flex flex-col justify-between ${
                  isArchived ? 'opacity-80 bg-slate-50/70' : ''
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#EAF3FC] text-[#123B70] flex items-center justify-center shrink-0">
                      <Layers className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {isArchived && <StatusIndicator label="مؤرشفة" tone="neutral" />}
                      <StatusIndicator
                        label={
                          metrics.overdueCount > 0
                            ? `${metrics.overdueCount} متأخر`
                            : isFutureScheduledYear(selectedYear, yearConfigs)
                              ? 'سنة قادمة'
                              : 'منتظمة السداد'
                        }
                        tone={
                          metrics.overdueCount > 0
                            ? 'warning'
                            : isFutureScheduledYear(selectedYear, yearConfigs)
                              ? 'neutral'
                              : 'success'
                        }
                      />
                    </div>
                  </div>

                  <h3 className="mt-4 text-base sm:text-lg font-bold text-[#172B45]">{group.name}</h3>
                  <p className="mt-1 text-xs text-[#5A687A] leading-relaxed">{group.description}</p>

                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5A687A]">رئيس المجموعة</span>
                      <span className="font-bold text-[#123B70] truncate">
                        {group.leaderName || 'بدون رئيس معيّن'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5A687A]">عدد الأعضاء الفعلي</span>
                      <span className="font-bold text-[#172B45] tabular-nums">
                        {metrics.displayMemberCount} عضواً
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5A687A]">المستحق ({selectedYear})</span>
                      <span className="font-bold text-[#2878C8] tabular-nums">
                        {formatCurrency(metrics.totalDue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#5A687A]">المتبقي ({selectedYear})</span>
                      <span
                        className={`font-bold tabular-nums ${
                          metrics.totalRemaining > 0
                            ? isFutureScheduledYear(selectedYear, yearConfigs) && metrics.overdueCount === 0
                              ? 'text-[#5A687A]'
                              : 'text-[#B83838]'
                            : 'text-[#127C51]'
                        }`}
                      >
                        {formatCurrency(metrics.totalRemaining)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedGroupId(group.id)}
                  className="mt-5 w-full min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-sm font-bold transition-colors inline-flex items-center justify-center cursor-pointer"
                >
                  عرض المجموعة
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Group Modal */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => !isSubmitting && setCreateModalOpen(false)}
        title="إنشاء مجموعة جديدة"
        subtitle="أضف مجموعة عائلية جديدة وحدد رئيسها"
      >
        <form
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            if (isSubmitting) return;
            const cleanName = newGroupName.trim();
            if (!cleanName) {
              setFieldErrors({ groupName: 'يرجى إدخال اسم المجموعة.' });
              setModalError('يرجى إدخال اسم المجموعة.');
              return;
            }
            if (cleanName.length > 120) {
              setFieldErrors({ groupName: 'اسم المجموعة يجب ألا يتجاوز 120 حرفاً.' });
              setModalError('اسم المجموعة يجب ألا يتجاوز 120 حرفاً.');
              return;
            }
            const duplicate = groups.find(
              (g) => normalizeArabicSearch(g.name) === normalizeArabicSearch(cleanName)
            );
            if (duplicate) {
              setFieldErrors({ groupName: 'يوجد مجموعة أخرى بنفس الاسم بالفعل.' });
              setModalError('يوجد مجموعة أخرى بنفس الاسم بالفعل.');
              return;
            }
            setFieldErrors({});
            setModalError('');
            setIsSubmitting(true);
            try {
              const res = await onCreateGroup({
                name: cleanName,
                leaderId: newGroupLeaderId || undefined,
                leaderUserId: newGroupLeaderUserId || undefined,
                description: newGroupDesc.trim() || 'مجموعة عائلية ضمن صندوق الإشراف.',
              });
              if (!res.ok) {
                setModalError(res.error ?? 'تعذر إنشاء المجموعة.');
                return;
              }
              setNewGroupName('');
              setNewGroupDesc('');
              setNewGroupLeaderId('');
              setNewGroupLeaderUserId('');
              setCreateModalOpen(false);
            } finally {
              setIsSubmitting(false);
            }
          }}
          className="space-y-4"
        >
          {modalError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
              {modalError}
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">اسم المجموعة</label>
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => {
                setNewGroupName(e.target.value);
                if (fieldErrors.groupName) setFieldErrors((prev) => ({ ...prev, groupName: undefined }));
              }}
              placeholder="مثال: مجموعة ذوي حسن"
              className={`w-full min-h-[44px] px-3.5 rounded-xl border text-sm focus:outline-none ${
                fieldErrors.groupName ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
              }`}
            />
            {fieldErrors.groupName && (
              <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.groupName}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">
              حساب رئيس المجموعة (اختياري)
            </label>
            <select
              value={newGroupLeaderUserId}
              onChange={(e) => setNewGroupLeaderUserId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
            >
              <option value="">بدون تعيين حساب رئيس حالياً</option>
              {leaderAccounts.map((u) => {
                const assignedGroup = groups.find((g) => g.leaderUserId === u.id);
                return (
                  <option key={u.id} value={u.id}>
                    {u.name} (@{u.username}){assignedGroup ? ` — معيّن على: ${assignedGroup.name}` : ''}
                  </option>
                );
              })}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">
              ربط رئيس المجموعة بملف عضو (اختياري)
            </label>
            <select
              value={newGroupLeaderId}
              onChange={(e) => setNewGroupLeaderId(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
            >
              <option value="">بدون تحديد عضو حالياً</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.groupName})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">وصف المجموعة</label>
            <textarea
              rows={3}
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              placeholder="نبذة مختصرة عن أفراد المجموعة ومهامها..."
              className="w-full p-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
            />
          </div>
          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setCreateModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'جاري الإنشاء...' : 'إنشاء المجموعة'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
