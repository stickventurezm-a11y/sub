import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  CalendarPlus,
  Check,
  Clock,
  Minus,
  X as XIcon,
  Coins,
  CalendarDays,
  Calculator,
  Search,
  Pencil,
  ShieldAlert,
  SlidersHorizontal,
  RefreshCw,
  FileText,
  Loader2,
  X,
  CalendarCheck,
  UserPlus,
  AlertTriangle,
  Star,
} from 'lucide-react';
import {
  Member,
  MemberYearSubscription,
  MonthCellStatus,
  SystemUser,
  YearConfig,
  YearStatus,
  Due,
  PageId,
} from '../types';
import { ARABIC_MONTHS } from '../data/mockData';
import { EmptyState, Modal, PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import {
  createDefaultSubscription,
  formatCurrency,
  getDefaultActiveYear,
  roundCurrency,
  toHalalas,
} from '../utils/formatters';
import {
  computeMemberYearDuesSummary,
  getEffectiveCurrentYear,
  inferCalendarType,
  inferDefaultYearStatus,
  isMemberEligibleForDues,
  previewDuesGeneration,
  previewYearConfigImpact,
  resolveYearStatus,
  summarizeCrossYearOverdue,
  validateYearConfigInput,
} from '../utils/financialYears';

function MonthCellBadge({
  status,
  paidAmt,
  monthlyFee,
  disabled,
  onClick,
}: {
  status: MonthCellStatus;
  paidAmt: number;
  monthlyFee: number;
  disabled: boolean;
  onClick: () => void;
}) {
  const styles: Record<MonthCellStatus, string> = {
    paid: 'bg-[#16A36A]/12 text-[#16A36A] border-[#16A36A]/30 hover:bg-[#16A36A]/20',
    overdue: 'bg-[#DC5555]/12 text-[#DC5555] border-[#DC5555]/30 hover:bg-[#DC5555]/20',
    partial: 'bg-[#E99A35]/15 text-[#C67B1B] border-[#E99A35]/35 hover:bg-[#E99A35]/25',
    upcoming: 'bg-slate-100 text-[#5A687A] border-slate-200 hover:bg-slate-200/70',
  };

  const titleMap: Record<MonthCellStatus, string> = {
    paid: `مسدد (${paidAmt}/${monthlyFee})`,
    overdue: `متأخر (0/${monthlyFee})`,
    partial: `مسدد جزئياً (${paidAmt} من ${monthlyFee})`,
    upcoming: 'لم يُسدد بعد',
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      title={disabled ? titleMap[status] : `${titleMap[status]} — اضغط لتبديل الحالة`}
      className={`w-8 h-7 rounded-md border text-[11px] font-bold inline-flex items-center justify-center transition-colors ${
        disabled ? 'cursor-default opacity-90' : 'cursor-pointer'
      } ${styles[status]}`}
    >
      {status === 'paid' && <Check className="w-3.5 h-3.5" />}
      {status === 'overdue' && <XIcon className="w-3.5 h-3.5" />}
      {status === 'partial' && <Clock className="w-3.5 h-3.5" />}
      {status === 'upcoming' && <Minus className="w-3.5 h-3.5" />}
    </button>
  );
}

export function SubscriptionsPage({
  members,
  yearConfigs,
  subscriptions,
  dues,
  currentUser,
  onAddYearConfig,
  onUpdateYearConfig,
  onUpdateYearConfigSafe,
  onSetCurrentYear,
  onUpdateYearStatus,
  onToggleMonthStatus,
  onUpdateSubscriptionDetails,
  onCreateDuesForYear,
  onRefreshDues,
  onSelectMember,
  onNavigate,
  notify,
}: {
  members: Member[];
  yearConfigs: YearConfig[];
  subscriptions: MemberYearSubscription[];
  dues: Due[];
  currentUser: SystemUser;
  onAddYearConfig: (config: YearConfig) => Promise<{ ok: boolean; error?: string }>;
  onUpdateYearConfig: (config: YearConfig) => void;
  onUpdateYearConfigSafe?: (
    config: YearConfig,
    options?: { applyToUnpaidDues?: boolean; reason?: string }
  ) => Promise<{ ok: boolean; error?: string; updatedUnpaidDues?: number; protectedDues?: number }>;
  onSetCurrentYear?: (year: number) => Promise<{ ok: boolean; error?: string }>;
  onUpdateYearStatus?: (year: number, status: YearStatus) => Promise<{ ok: boolean; error?: string }>;
  onToggleMonthStatus: (memberId: string, year: number, monthIndex: number) => void;
  onUpdateSubscriptionDetails: (
    memberId: string,
    year: number,
    foundingPaidAmount: number,
    monthPaidAmounts: number[]
  ) => void;
  onCreateDuesForYear: (
    year: number,
    options?: { mode?: 'all_eligible' | 'missing_only' }
  ) => Promise<{ ok: boolean; error?: string; created?: number; enrolledMembersCount?: number }>;
  onRefreshDues: (year?: number) => Promise<void>;
  onSelectMember: (memberId: string) => void;
  onNavigate?: (page: PageId) => void;
  notify: (message: string, type?: 'success' | 'info' | 'warning') => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const canEdit = currentUser.role === 'مدير الصندوق';

  const scopedMembers = isGroupLeader
    ? currentUser.groupId
      ? members.filter((m) => m.groupId === currentUser.groupId)
      : []
    : members;

  const [selectedYear, setSelectedYear] = useState<number>(() =>
    getDefaultActiveYear(yearConfigs)
  );
  const hasUserPickedYearRef = useRef(false);

  useEffect(() => {
    if (yearConfigs.length === 0) return;
    if (!hasUserPickedYearRef.current || !yearConfigs.some((y) => y.year === selectedYear)) {
      setSelectedYear(getDefaultActiveYear(yearConfigs));
    }
  }, [yearConfigs, selectedYear]);

  const [search, setSearch] = useState('');
  const [addYearOpen, setAddYearOpen] = useState(false);
  const [editYearOpen, setEditYearOpen] = useState(false);
  const [duesPreviewMode, setDuesPreviewMode] = useState<'all_eligible' | 'missing_only' | null>(null);
  const [creatingDues, setCreatingDues] = useState(false);
  const [addingYear, setAddingYear] = useState(false);
  const [savingYearEdit, setSavingYearEdit] = useState(false);
  const [updatingYearMeta, setUpdatingYearMeta] = useState(false);

  const [newYear, setNewYear] = useState<number>(1447);
  const [newFoundingFee, setNewFoundingFee] = useState<number>(0);
  const [newMonthlyFee, setNewMonthlyFee] = useState<number>(0);
  const [newMonthsCount, setNewMonthsCount] = useState<number>(12);
  const [newYearStatus, setNewYearStatus] = useState<YearStatus>('نشطة');
  const [newYearIsCurrent, setNewYearIsCurrent] = useState<boolean>(false);
  const [yearError, setYearError] = useState('');

  const hasSavedYearConfig = yearConfigs.some((y) => y.year === selectedYear);
  const activeConfig: YearConfig =
    yearConfigs.find((y) => y.year === selectedYear) ??
    yearConfigs[0] ?? { year: selectedYear, foundingFee: 0, monthlyFee: 0, monthsCount: 12 };

  const selectedYearStatus = resolveYearStatus(activeConfig, yearConfigs);
  const effectiveCurrentYear = getEffectiveCurrentYear(yearConfigs);
  const isCurrentYearActive = effectiveCurrentYear === activeConfig.year;
  const activeCalendarType = activeConfig.calendarType ?? inferCalendarType(activeConfig.year);

  const [editFoundingFee, setEditFoundingFee] = useState(activeConfig.foundingFee);
  const [editMonthlyFee, setEditMonthlyFee] = useState(activeConfig.monthlyFee);
  const [editMonthsCount, setEditMonthsCount] = useState(activeConfig.monthsCount);
  const [applyFeeEditToUnpaid, setApplyFeeEditToUnpaid] = useState(false);
  const [feeEditReason, setFeeEditReason] = useState('');
  const [feeEditError, setFeeEditError] = useState('');

  // Detailed member-month partial edit modal
  const [detailEditMember, setDetailEditMember] = useState<Member | null>(null);
  const [detailFoundingPaid, setDetailFoundingPaid] = useState<number>(0);
  const [detailMonthAmounts, setDetailMonthAmounts] = useState<number[]>(Array(12).fill(0));

  const yearDues = dues.filter(
    (d) =>
      d.year === activeConfig.year &&
      (!isGroupLeader || (Boolean(currentUser.groupId) && d.groupId === currentUser.groupId))
  );
  const foundingDues = yearDues.filter((d) => d.type === 'founding');
  const monthlyDues = yearDues.filter((d) => d.type === 'monthly');
  const hasDues = foundingDues.length > 0 || monthlyDues.length > 0;

  // Eligible active members for fund (15+ years old and active)
  const activeEligibleMembers = scopedMembers.filter(isMemberEligibleForDues);
  // Display active eligible members plus any scoped member who already has dues for this year
  const displayEligibleMembers = scopedMembers.filter(
    (m) => isMemberEligibleForDues(m) || yearDues.some((d) => d.memberId === m.id)
  );

  const missingEnrollmentPreview = previewDuesGeneration({
    year: activeConfig.year,
    yearConfig: activeConfig,
    yearConfigs,
    members: scopedMembers,
    existingDues: dues,
    mode: 'missing_only',
  });

  const activeDuesPreview = duesPreviewMode
    ? previewDuesGeneration({
        year: activeConfig.year,
        yearConfig: activeConfig,
        yearConfigs,
        members: scopedMembers,
        existingDues: dues,
        mode: duesPreviewMode,
      })
    : null;

  const feeEditImpact = previewYearConfigImpact({
    currentConfig: activeConfig,
    nextConfig: {
      ...activeConfig,
      foundingFee: Math.max(0, editFoundingFee),
      monthlyFee: Math.max(0, editMonthlyFee),
      monthsCount: editMonthsCount,
    },
    yearDues,
  });

  const openDetailEdit = (member: Member) => {
    const sub =
      subscriptions.find((s) => s.memberId === member.id && s.year === activeConfig.year) ??
      createDefaultSubscription(member.id, activeConfig.year, yearConfigs);
    const summary = computeMemberYearDuesSummary({
      memberId: member.id,
      year: activeConfig.year,
      dues,
      config: activeConfig,
      yearConfigs,
      fallbackSubscription: sub,
    });
    setDetailEditMember(member);
    setDetailFoundingPaid(summary.foundingPaid);
    setDetailMonthAmounts(
      summary.monthPaidAmounts.length === 12
        ? [...summary.monthPaidAmounts]
        : [
            ...summary.monthPaidAmounts,
            ...Array(Math.max(0, 12 - summary.monthPaidAmounts.length)).fill(0),
          ]
    );
  };

  const expectedAnnualPerMember = roundCurrency(
    (activeConfig.foundingFee ?? 0) +
      (activeConfig.monthlyFee ?? 0) * (activeConfig.monthsCount ?? 12)
  );

  const expectedFoundingTotal = roundCurrency(
    (activeConfig.foundingFee ?? 0) * activeEligibleMembers.length
  );
  const expectedMonthlyTotal = roundCurrency(
    (activeConfig.monthlyFee ?? 0) * (activeConfig.monthsCount ?? 12) * activeEligibleMembers.length
  );
  const expectedTotalFromMembers = expectedFoundingTotal + expectedMonthlyTotal;

  const expectedTotalFund = hasDues
    ? roundCurrency(
        foundingDues.reduce((sum, d) => sum + d.amountDue, 0) +
          monthlyDues.reduce((sum, d) => sum + d.amountDue, 0)
      )
    : expectedTotalFromMembers;
  const totalCollectedFund = hasDues
    ? roundCurrency(
        foundingDues.reduce((sum, d) => sum + d.amountPaid, 0) +
          monthlyDues.reduce((sum, d) => sum + d.amountPaid, 0)
      )
    : 0;
  const totalRemainingFund = hasDues
    ? roundCurrency(
        foundingDues.reduce((sum, d) => sum + d.amountRemaining, 0) +
          monthlyDues.reduce((sum, d) => sum + d.amountRemaining, 0)
      )
    : expectedTotalFromMembers;

  const filteredMembers = displayEligibleMembers.filter((m) =>
    !search.trim()
      ? true
      : m.name.includes(search.trim()) ||
        m.groupName.includes(search.trim()) ||
        String(m.serial).includes(search.trim()) ||
        (m.nationalId ?? '').includes(search.trim())
  );

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addingYear) return;
    const validation = validateYearConfigInput(
      {
        year: newYear,
        foundingFee: newFoundingFee,
        monthlyFee: newMonthlyFee,
        monthsCount: newMonthsCount,
        status: newYearIsCurrent ? 'نشطة' : newYearStatus,
        isCurrent: newYearIsCurrent,
        calendarType: inferCalendarType(newYear),
      },
      yearConfigs,
      { isEdit: false }
    );
    if (!validation.ok) {
      setYearError(validation.error);
      return;
    }

    setAddingYear(true);
    try {
      const res = await onAddYearConfig(validation.normalized);
      if (!res.ok) {
        setYearError(res.error ?? 'تعذر إضافة السنة المالية.');
        return;
      }
      setYearError('');
      hasUserPickedYearRef.current = true;
      setSelectedYear(validation.normalized.year);
      setAddYearOpen(false);
    } finally {
      setAddingYear(false);
    }
  };

  const handleConfirmCreateDues = async () => {
    if (!hasSavedYearConfig || !duesPreviewMode || creatingDues) return;
    setCreatingDues(true);
    try {
      const result = await onCreateDuesForYear(activeConfig.year, { mode: duesPreviewMode });
      if (result.ok) {
        setDuesPreviewMode(null);
      } else {
        notify(result.error ?? 'فشل إنشاء المستحقات.', 'warning');
      }
    } catch (error) {
      console.error('Error creating dues:', error);
      notify('فشل إنشاء المستحقات. يرجى المحاولة مرة أخرى.', 'warning');
    } finally {
      setCreatingDues(false);
    }
  };

  const handleRefresh = async () => {
    await onRefreshDues(activeConfig.year);
  };

  const handleSaveYearFees = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingYearEdit) return;
    setFeeEditError('');

    if (!Number.isFinite(editFoundingFee) || editFoundingFee < 0) {
      setFeeEditError('رسوم التأسيس يجب أن تكون رقماً صالحاً لا يقل عن صفر.');
      return;
    }
    if (!Number.isFinite(editMonthlyFee) || editMonthlyFee < 0) {
      setFeeEditError('الاشتراك الشهري يجب أن يكون رقماً صالحاً لا يقل عن صفر.');
      return;
    }
    if (!Number.isInteger(editMonthsCount) || editMonthsCount < 1 || editMonthsCount > 12) {
      setFeeEditError('عدد الأشهر يجب أن يكون بين 1 و 12.');
      return;
    }
    if (toHalalas(editFoundingFee) === 0 && toHalalas(editMonthlyFee) === 0) {
      setFeeEditError('يجب أن تكون رسوم التأسيس أو الاشتراك الشهري أكبر من صفر.');
      return;
    }
    if (applyFeeEditToUnpaid && feeEditImpact.unpaidDuesCount > 0 && !feeEditReason.trim()) {
      setFeeEditError('يرجى كتابة سبب تعديل الرسوم عند تطبيقه على المستحقات غير المسددة.');
      return;
    }

    const nextCfg: YearConfig = {
      ...activeConfig,
      foundingFee: roundCurrency(editFoundingFee),
      monthlyFee: roundCurrency(editMonthlyFee),
      monthsCount: editMonthsCount,
    };

    setSavingYearEdit(true);
    try {
      if (onUpdateYearConfigSafe) {
        const res = await onUpdateYearConfigSafe(nextCfg, {
          applyToUnpaidDues: applyFeeEditToUnpaid,
          reason: feeEditReason.trim(),
        });
        if (!res.ok) {
          setFeeEditError(res.error ?? 'تعذر حفظ تعديلات الرسوم.');
          return;
        }
      } else {
        onUpdateYearConfig(nextCfg);
      }
      setEditYearOpen(false);
    } finally {
      setSavingYearEdit(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="الاشتراكات والرسوم"
        description="إدارة رسوم التأسيس السنوية والاشتراكات الشهرية للأعضاء ومتابعة جدول السداد السنوي (يدعم السنوات الهجرية والميلادية)."
        action={
          <div className="w-full sm:w-auto grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <select
              value={activeConfig.year}
              onChange={(e) => {
                hasUserPickedYearRef.current = true;
                setSelectedYear(Number(e.target.value));
              }}
              className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-[#123B70] focus:outline-none focus:border-[#2878C8]"
              aria-label="اختيار السنة المالية"
            >
              {yearConfigs.length === 0 ? (
                <option value={activeConfig.year}>لا توجد سنوات مالية مسجلة</option>
              ) : (
                yearConfigs.map((cfg) => {
                  const st = resolveYearStatus(cfg, yearConfigs);
                  return (
                    <option key={cfg.year} value={cfg.year}>
                      السنة المالية {cfg.year} ({cfg.isCurrent ? 'الحالية' : st})
                    </option>
                  );
                })
              )}
            </select>
            {canEdit && (
              <>
                {hasSavedYearConfig && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditFoundingFee(activeConfig.foundingFee);
                      setEditMonthlyFee(activeConfig.monthlyFee);
                      setEditMonthsCount(activeConfig.monthsCount ?? 12);
                      setApplyFeeEditToUnpaid(false);
                      setFeeEditReason('');
                      setFeeEditError('');
                      setEditYearOpen(true);
                    }}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Pencil className="w-4 h-4 text-[#2878C8]" />
                    <span>تعديل رسوم {activeConfig.year}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const maxY =
                      yearConfigs.length > 0
                        ? Math.max(...yearConfigs.map((y) => y.year))
                        : 1446;
                    const candidateYear = maxY + 1;
                    setNewYear(candidateYear);
                    setNewFoundingFee(0);
                    setNewMonthlyFee(0);
                    setNewMonthsCount(12);
                    setNewYearStatus(inferDefaultYearStatus(candidateYear, yearConfigs));
                    setNewYearIsCurrent(yearConfigs.length === 0);
                    setYearError('');
                    setAddYearOpen(true);
                  }}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <CalendarPlus className="w-4 h-4" />
                  <span>سنة مالية جديدة</span>
                </button>
                {hasSavedYearConfig && (
                  <button
                    type="button"
                    onClick={() =>
                      setDuesPreviewMode(
                        hasDues && missingEnrollmentPreview.missingEnrollmentMembersCount > 0
                          ? 'missing_only'
                          : 'all_eligible'
                      )
                    }
                    disabled={creatingDues}
                    className="col-span-full sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-[#16A36A] hover:bg-[#128a59] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                    title="معاينة وإنشاء مستحقات التأسيس والأشهر لجميع الأعضاء النشطين المؤهلين لهذه السنة"
                  >
                    {creatingDues ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        <span>جاري الإنشاء...</span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {hasDues && missingEnrollmentPreview.missingEnrollmentMembersCount > 0
                            ? `إلحاق الأعضاء الجدد (${missingEnrollmentPreview.missingEnrollmentMembersCount})`
                            : `إنشاء مستحقات (${activeEligibleMembers.length} عضو)`}
                        </span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRefresh}
                  className="col-span-full sm:col-span-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-[#2878C8]" />
                  <span>تحديث</span>
                </button>
              </>
            )}
          </div>
        }
      />
      {isGroupLeader && (
        <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#123B70]">
          <ShieldAlert className="w-4 h-4 text-[#2878C8] shrink-0" />
          <span>
            أنت تعرض جدول اشتراكات أعضاء <strong>{currentUser.groupName}</strong> فقط (للاطلاع دون
            صلاحية التعديل).
          </span>
        </div>
      )}

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          title="السنة المالية المختارة"
          value={`${activeConfig.year}`}
          subtitle={`${activeCalendarType} · ${isCurrentYearActive ? 'السنة الحالية المعتمدة' : selectedYearStatus}`}
          icon={CalendarDays}
          accent="royal"
        />
        <StatCard
          title="إجمالي رسوم التأسيس"
          value={formatCurrency(
            hasDues
              ? foundingDues.reduce((sum, d) => sum + d.amountDue, 0)
              : expectedFoundingTotal
          )}
          subtitle={`${formatCurrency(activeConfig.foundingFee)} × ${activeEligibleMembers.length} عضواً نشطاً`}
          icon={Coins}
          accent="blue"
        />
        <StatCard
          title="الاشتراك الشهري المعتمد"
          value={formatCurrency(activeConfig.monthlyFee)}
          subtitle={`الالتزام السنوي للفرد: ${formatCurrency(expectedAnnualPerMember)}`}
          icon={Calculator}
          accent="amber"
        />
        <StatCard
          title="إجمالي المستحق الفعلي"
          value={formatCurrency(expectedTotalFund)}
          subtitle={`المحصل: ${formatCurrency(totalCollectedFund)} · المتبقي: ${formatCurrency(totalRemainingFund)}`}
          icon={Check}
          accent={totalRemainingFund > 0 ? 'amber' : 'green'}
        />
      </div>

      {/* Year Fee Settings Summary Strip */}
      <div className="bg-white rounded-xl border border-slate-200/80 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-[#172B45]">
                إعدادات الرسوم للسنة المالية {activeConfig.year}
              </h3>
              <StatusIndicator label={activeCalendarType} tone="info" />
              <StatusIndicator
                label={selectedYearStatus}
                tone={
                  selectedYearStatus === 'نشطة'
                    ? 'success'
                    : selectedYearStatus === 'قادمة'
                      ? 'neutral'
                      : 'warning'
                }
              />
              {isCurrentYearActive && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#123B70] text-white text-[11px] font-bold">
                  <Star className="w-3 h-3" />
                  السنة الحالية المعتمدة
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A687A]">
              تتكرر رسوم التأسيس سنوياً، ولا يؤثر تعديل رسوم هذه السنة على حسابات السنوات السابقة.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-center">
            <div className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[11px] text-[#5A687A]">رسوم التأسيس</div>
              <div className="text-sm font-bold text-[#123B70] mt-0.5 tabular-nums">
                {formatCurrency(activeConfig.foundingFee)}
              </div>
            </div>
            <div className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[11px] text-[#5A687A]">الاشتراك الشهري</div>
              <div className="text-sm font-bold text-[#2878C8] mt-0.5 tabular-nums">
                {formatCurrency(activeConfig.monthlyFee)}
              </div>
            </div>
            <div className="px-3 py-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[11px] text-[#5A687A]">عدد الأشهر</div>
              <div className="text-sm font-bold text-[#172B45] mt-0.5 tabular-nums">
                {activeConfig.monthsCount} شهراً
              </div>
            </div>
            <div className="px-3 py-2.5 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30">
              <div className="text-[11px] text-[#123B70]">إجمالي الفرد السنوي</div>
              <div className="text-sm font-bold text-[#123B70] mt-0.5 tabular-nums">
                {formatCurrency(expectedAnnualPerMember)}
              </div>
            </div>
          </div>
        </div>

        {canEdit && hasSavedYearConfig && (onSetCurrentYear || onUpdateYearStatus) && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#5A687A] font-medium">إدارة حالة السنة المالية:</span>
            <div className="flex flex-wrap items-center gap-2">
              {onUpdateYearStatus &&
                (['نشطة', 'مغلقة', 'قادمة'] as YearStatus[]).map((statusOption) => (
                  <button
                    key={statusOption}
                    type="button"
                    disabled={updatingYearMeta || selectedYearStatus === statusOption}
                    onClick={async () => {
                      setUpdatingYearMeta(true);
                      try {
                        await onUpdateYearStatus(activeConfig.year, statusOption);
                      } finally {
                        setUpdatingYearMeta(false);
                      }
                    }}
                    className={`min-h-[36px] px-3 rounded-lg border font-bold transition-colors cursor-pointer disabled:cursor-default ${
                      selectedYearStatus === statusOption
                        ? 'bg-[#123B70] text-white border-[#123B70]'
                        : 'bg-[#F8FAFC] hover:bg-[#EAF3FC] text-[#172B45] border-slate-200'
                    }`}
                  >
                    {statusOption}
                  </button>
                ))}
              {onSetCurrentYear && !isCurrentYearActive && (
                <button
                  type="button"
                  disabled={updatingYearMeta}
                  onClick={async () => {
                    setUpdatingYearMeta(true);
                    try {
                      await onSetCurrentYear(activeConfig.year);
                    } finally {
                      setUpdatingYearMeta(false);
                    }
                  }}
                  className="min-h-[36px] px-3 rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Star className="w-3.5 h-3.5" />
                  <span>اعتماد كسنة حالية</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Dues Creation & Late Member Enrollment Status */}
      {hasSavedYearConfig && !hasDues && canEdit && (
        <div className="bg-[#FEF3C7] border border-[#FCD34D] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#92400E]">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              لم يتم إنشاء المستحقات لهذه السنة بعد. اضغط <strong>"إنشاء المستحقات"</strong> لمعاينة وتوليد مستحقات التأسيس والأشهر للأعضاء النشطين المؤهلين.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDuesPreviewMode('all_eligible')}
            className="min-h-[36px] px-3 rounded-lg bg-[#92400E] hover:bg-[#78350F] text-white font-bold cursor-pointer"
          >
            معاينة وإنشاء المستحقات
          </button>
        </div>
      )}

      {hasSavedYearConfig &&
        hasDues &&
        missingEnrollmentPreview.missingEnrollmentMembersCount > 0 &&
        canEdit && (
          <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#123B70]">
            <div className="flex items-center gap-2.5">
              <UserPlus className="w-4 h-4 text-[#2878C8] shrink-0" />
              <span>
                يوجد <strong>{missingEnrollmentPreview.missingEnrollmentMembersCount}</strong> عضو نشط مؤهل أُضيف بعد إنشاء المستحقات ولم تُنشأ له مستحقات سنة {activeConfig.year} بعد.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDuesPreviewMode('missing_only')}
              className="min-h-[36px] px-3 rounded-lg bg-[#2878C8] hover:bg-[#123B70] text-white font-bold cursor-pointer"
            >
              معاينة وإلحاق الأعضاء الجدد ({missingEnrollmentPreview.missingEnrollmentMembersCount})
            </button>
          </div>
        )}

      {/* Table Controls & Color Legend */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative w-full lg:w-80">
            <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالرقم التسلسلي أو الاسم أو المجموعة..."
              className={`w-full min-h-[44px] pr-10 ${search ? 'pl-11' : 'pl-3.5'} rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm focus:bg-white focus:outline-none focus:border-[#2878C8]`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="مسح البحث"
                className="absolute left-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center text-[#5A687A] hover:text-[#172B45] hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#127C51]">
              <span className="w-3 h-3 rounded bg-[#16A36A]/20 border border-[#16A36A]" />
              مسدد
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#B83838]">
              <span className="w-3 h-3 rounded bg-[#DC5555]/20 border border-[#DC5555]" />
              متأخر
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#A6630C]">
              <span className="w-3 h-3 rounded bg-[#E99A35]/20 border border-[#E99A35]" />
              مسدد جزئياً
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#5A687A]">
              <span className="w-3 h-3 rounded bg-slate-200 border border-slate-300" />
              قادم
            </span>
          </div>
        </div>

        {filteredMembers.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={CalendarCheck}
              title="لا توجد بيانات اشتراكات مطابقة"
              description="تحقق من كلمات البحث أو أضف أعضاء مؤهلين لعرض جدول الاشتراكات."
              action={
                search ? (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="min-h-[44px] px-4 rounded-xl bg-[#EAF3FC] text-[#2878C8] text-sm font-semibold hover:bg-[#d8ebfc] transition-colors inline-flex items-center justify-center cursor-pointer"
                  >
                    مسح البحث
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile Cards Matrix View */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredMembers.map((member) => {
                const sub =
                  subscriptions.find(
                    (s) => s.memberId === member.id && s.year === activeConfig.year
                  ) ?? createDefaultSubscription(member.id, activeConfig.year, yearConfigs);
                const summary = computeMemberYearDuesSummary({
                  memberId: member.id,
                  year: activeConfig.year,
                  dues,
                  config: activeConfig,
                  yearConfigs,
                  fallbackSubscription: sub,
                });
                const crossYear = summarizeCrossYearOverdue({
                  dues,
                  yearConfigs,
                  referenceYear: activeConfig.year,
                  memberId: member.id,
                });

                const isFutureUntouched =
                  summary.isFutureYear &&
                  toHalalas(summary.totalPaid) === 0 &&
                  !summary.monthStatuses.some((m) => m === 'overdue' || m === 'partial') &&
                  summary.foundingStatus !== 'overdue';

                const yearStatusLabel =
                  toHalalas(summary.remaining) === 0 && toHalalas(summary.totalDue) > 0
                    ? 'مسدد'
                    : toHalalas(summary.totalPaid) > 0
                      ? 'مسدد جزئياً'
                      : isFutureUntouched || !summary.hasGeneratedDues
                        ? 'قادم'
                        : 'متأخر';

                return (
                  <div key={member.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#5A687A] tabular-nums">
                            #{member.serial}
                          </span>
                          <button
                            type="button"
                            onClick={() => onSelectMember(member.id)}
                            className="text-sm font-bold text-[#123B70] hover:underline truncate text-right cursor-pointer"
                          >
                            {member.name}
                          </button>
                        </div>
                        <div className="text-xs text-[#5A687A] mt-0.5 truncate">{member.groupName}</div>
                        {crossYear.priorYearsOverdue > 0 && (
                          <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DC5555]/10 text-[#B83838] text-[10px] font-bold tabular-nums">
                            متأخرات سنوات سابقة: {formatCurrency(crossYear.priorYearsOverdue)}
                          </div>
                        )}
                      </div>
                      <StatusIndicator
                        label={yearStatusLabel}
                        tone={
                          yearStatusLabel === 'مسدد'
                            ? 'success'
                            : yearStatusLabel === 'مسدد جزئياً'
                              ? 'warning'
                              : yearStatusLabel === 'قادم'
                                ? 'neutral'
                                : 'danger'
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200/70 text-xs">
                      <span className="text-[#5A687A] font-medium">رسوم التأسيس:</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold tabular-nums ${
                          summary.foundingStatus === 'paid'
                            ? 'bg-[#16A36A]/10 text-[#127C51]'
                            : summary.foundingStatus === 'partial'
                              ? 'bg-[#E99A35]/15 text-[#A6630C]'
                              : summary.foundingStatus === 'upcoming'
                                ? 'bg-slate-200/70 text-[#5A687A]'
                                : 'bg-[#DC5555]/10 text-[#B83838]'
                        }`}
                      >
                        {formatCurrency(summary.foundingPaid, '')} / {formatCurrency(summary.foundingDue, '')} ر.س
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAFC] text-center text-xs tabular-nums">
                      <div>
                        <div className="text-[11px] text-[#5A687A]">المستحق</div>
                        <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(summary.totalDue)}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5A687A]">المدفوع</div>
                        <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(summary.totalPaid)}</div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#5A687A]">المتبقي</div>
                        <div
                          className={`font-bold mt-0.5 ${
                            summary.remaining > 0
                              ? isFutureUntouched
                                ? 'text-[#5A687A]'
                                : 'text-[#B83838]'
                              : 'text-[#5A687A]'
                          }`}
                        >
                          {formatCurrency(summary.remaining)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 min-[400px]:grid-cols-4 gap-1.5">
                      {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((month, monthIdx) => {
                        const status = summary.monthStatuses[monthIdx] ?? 'upcoming';
                        const paidAmt = summary.monthPaidAmounts[monthIdx] ?? 0;
                        const dueAmt = summary.monthDueAmounts[monthIdx] ?? activeConfig.monthlyFee;
                        const cellBg =
                          status === 'paid'
                            ? 'bg-[#16A36A]/10 text-[#127C51] border-[#16A36A]/25'
                            : status === 'partial'
                              ? 'bg-[#E99A35]/12 text-[#A6630C] border-[#E99A35]/30'
                              : status === 'overdue'
                                ? 'bg-[#DC5555]/10 text-[#B83838] border-[#DC5555]/25'
                                : 'bg-slate-50 text-[#5A687A] border-slate-200';
                        return (
                          <button
                            key={monthIdx}
                            type="button"
                            disabled={!canEdit}
                            onClick={() => onNavigate?.('payments')}
                            className={`rounded-xl border p-2 text-center transition-colors ${cellBg} ${
                              canEdit ? 'cursor-pointer active:scale-[0.98]' : 'cursor-default'
                            }`}
                          >
                            <div className="text-[11px] font-bold truncate">{month}</div>
                            <div className="text-[10px] font-semibold tabular-nums mt-0.5">
                              {paidAmt}/{dueAmt}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openDetailEdit(member)}
                        className="w-full min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#dbeafa] text-[#123B70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <SlidersHorizontal className="w-4 h-4 text-[#2878C8]" />
                        <span>{summary.hasGeneratedDues ? 'تفاصيل مستحقات العضو' : 'تعديل المبالغ الجزئية للأشهر'}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Horizontally Scrollable Matrix Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[1280px]">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">الرقم</th>
                    <th className="py-3.5 px-4 sticky right-0 bg-[#F8FAFC] z-10 border-l border-slate-200/70 min-w-[160px]">
                      اسم العضو
                    </th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">رسوم التأسيس</th>
                    {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((m) => (
                      <th key={m} className="py-3.5 px-2 text-center whitespace-nowrap">
                        {m}
                      </th>
                    ))}
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">المستحق</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">المدفوع</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">المتبقي</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">الحالة</th>
                    {canEdit && <th className="py-3.5 px-3 text-center whitespace-nowrap">تخصيص</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredMembers.map((member) => {
                    const sub =
                      subscriptions.find(
                        (s) => s.memberId === member.id && s.year === activeConfig.year
                      ) ?? createDefaultSubscription(member.id, activeConfig.year, yearConfigs);
                    const summary = computeMemberYearDuesSummary({
                      memberId: member.id,
                      year: activeConfig.year,
                      dues,
                      config: activeConfig,
                      yearConfigs,
                      fallbackSubscription: sub,
                    });
                    const crossYear = summarizeCrossYearOverdue({
                      dues,
                      yearConfigs,
                      referenceYear: activeConfig.year,
                      memberId: member.id,
                    });

                    const isFutureUntouched =
                      summary.isFutureYear &&
                      toHalalas(summary.totalPaid) === 0 &&
                      !summary.monthStatuses.some((m) => m === 'overdue' || m === 'partial') &&
                      summary.foundingStatus !== 'overdue';

                    const yearStatusLabel =
                      toHalalas(summary.remaining) === 0 && toHalalas(summary.totalDue) > 0
                        ? 'مسدد'
                        : toHalalas(summary.totalPaid) > 0
                          ? 'مسدد جزئياً'
                          : isFutureUntouched || !summary.hasGeneratedDues
                            ? 'قادم'
                            : 'متأخر';

                    return (
                      <tr key={member.id} className="hover:bg-[#F8FAFC]/80 group">
                        <td className="py-3 px-3 text-center font-bold text-[#5A687A] tabular-nums whitespace-nowrap">
                          #{member.serial}
                        </td>
                        <td className="py-3 px-4 sticky right-0 bg-white group-hover:bg-[#F8FAFC] z-10 border-l border-slate-200/70 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectMember(member.id)}
                            className="font-bold text-[#123B70] hover:text-[#2878C8] hover:underline cursor-pointer"
                          >
                            {member.name}
                          </button>
                          <div className="text-[10px] text-[#5A687A]">{member.groupName}</div>
                          {crossYear.priorYearsOverdue > 0 && (
                            <div className="text-[10px] font-bold text-[#B83838] tabular-nums">
                              متأخرات سابقة: {formatCurrency(crossYear.priorYearsOverdue)}
                            </div>
                          )}
                        </td>

                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md font-bold tabular-nums ${
                              summary.foundingStatus === 'paid'
                                ? 'bg-[#16A36A]/10 text-[#127C51]'
                                : summary.foundingStatus === 'partial'
                                  ? 'bg-[#E99A35]/15 text-[#A6630C]'
                                  : summary.foundingStatus === 'upcoming'
                                    ? 'bg-slate-100 text-[#5A687A]'
                                    : 'bg-[#DC5555]/10 text-[#B83838]'
                            }`}
                          >
                            {formatCurrency(summary.foundingPaid, '')}/{formatCurrency(summary.foundingDue, '')}
                          </span>
                        </td>

                        {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((month, monthIdx) => {
                          const status = summary.monthStatuses[monthIdx] ?? 'upcoming';
                          const paidAmt = summary.monthPaidAmounts[monthIdx] ?? 0;
                          const dueAmt = summary.monthDueAmounts[monthIdx] ?? activeConfig.monthlyFee;
                          return (
                            <td key={monthIdx} className="py-3 px-1.5 text-center">
                              <MonthCellBadge
                                status={status}
                                paidAmt={paidAmt}
                                monthlyFee={dueAmt}
                                disabled={!canEdit}
                                onClick={() => {
                                  onNavigate?.('payments');
                                }}
                              />
                            </td>
                          );
                        })}

                        <td className="py-3 px-3 text-center font-bold text-[#172B45] tabular-nums whitespace-nowrap">
                          {formatCurrency(summary.totalDue)}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-[#127C51] tabular-nums whitespace-nowrap">
                          {formatCurrency(summary.totalPaid)}
                        </td>
                        <td
                          className={`py-3 px-3 text-center font-bold tabular-nums whitespace-nowrap ${
                            summary.remaining > 0
                              ? isFutureUntouched
                                ? 'text-[#5A687A]'
                                : 'text-[#B83838]'
                              : 'text-[#5A687A]'
                          }`}
                        >
                          {formatCurrency(summary.remaining)}
                        </td>
                        <td className="py-3 px-3 text-center whitespace-nowrap">
                          <StatusIndicator
                            label={yearStatusLabel}
                            tone={
                              yearStatusLabel === 'مسدد'
                                ? 'success'
                                : yearStatusLabel === 'مسدد جزئياً'
                                  ? 'warning'
                                  : yearStatusLabel === 'قادم'
                                    ? 'neutral'
                                    : 'danger'
                            }
                          />
                        </td>
                        {canEdit && (
                          <td className="py-3 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openDetailEdit(member)}
                              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg text-[#2878C8] hover:bg-[#EAF3FC] transition-colors cursor-pointer"
                              title={summary.hasGeneratedDues ? 'تفاصيل مستحقات العضو' : 'تعديل المبالغ الجزئية للأشهر'}
                              aria-label={`تفاصيل اشتراك ${member.name}`}
                            >
                              <SlidersHorizontal className="w-4 h-4" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add Year Modal (Hijri & Gregorian support) */}
      <Modal
        isOpen={addYearOpen}
        onClose={() => !addingYear && setAddYearOpen(false)}
        title="إضافة سنة مالية جديدة"
        subtitle="تُقبل السنوات الهجرية (مثل 1447، 1448) أو الميلادية (مثل 2026) دون التأثير على السنوات السابقة"
        size="sm"
      >
        <form onSubmit={handleCreateYear} className="space-y-4">
          {yearError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
              {yearError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                السنة المالية (هـ أو م)
              </label>
              <input
                type="number"
                required
                min={1300}
                max={2200}
                value={newYear}
                onChange={(e) => {
                  const y = Number(e.target.value) || 0;
                  setNewYear(y);
                  if (!newYearIsCurrent && y >= 1300 && y <= 2200) {
                    setNewYearStatus(inferDefaultYearStatus(y, yearConfigs));
                  }
                  setYearError('');
                }}
                placeholder="مثال: 1447 أو 2026"
                inputMode="decimal"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
              <div className="text-[11px] text-[#5A687A] mt-1">
                التقويم المستنتج: <strong>{inferCalendarType(newYear)}</strong>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                عدد الأشهر
              </label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={newMonthsCount}
                onChange={(e) => setNewMonthsCount(Math.min(12, Math.max(1, Number(e.target.value) || 12)))}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                رسوم التأسيس السنوية (ر.س)
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={newFoundingFee}
                onChange={(e) => setNewFoundingFee(Number(e.target.value) || 0)}
                inputMode="decimal"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                الاشتراك الشهري (ر.س)
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={newMonthlyFee}
                onChange={(e) => setNewMonthlyFee(Number(e.target.value) || 0)}
                inputMode="decimal"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                حالة السنة
              </label>
              <select
                value={newYearIsCurrent ? 'نشطة' : newYearStatus}
                disabled={newYearIsCurrent}
                onChange={(e) => setNewYearStatus(e.target.value as YearStatus)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 text-sm font-medium disabled:bg-slate-100 focus:outline-none focus:border-[#2878C8]"
              >
                <option value="نشطة">نشطة</option>
                <option value="قادمة">قادمة</option>
                <option value="مغلقة">مغلقة</option>
              </select>
            </div>
            <label className="min-h-[44px] px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] flex items-center gap-2 text-xs font-bold text-[#172B45] cursor-pointer">
              <input
                type="checkbox"
                checked={newYearIsCurrent}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setNewYearIsCurrent(checked);
                  if (checked) setNewYearStatus('نشطة');
                }}
                className="w-4 h-4 accent-[#2878C8]"
              />
              <span>اعتمادها كالسنة الحالية النشطة</span>
            </label>
          </div>

          <div className="p-3 rounded-xl bg-[#EAF3FC] text-xs text-[#123B70] flex items-center justify-between">
            <span>إجمالي الالتزام السنوي المتوقع للعضو ({newMonthsCount} شهراً):</span>
            <strong className="tabular-nums">
              {formatCurrency(
                roundCurrency(
                  (Number.isFinite(newFoundingFee) ? newFoundingFee : 0) +
                    (Number.isFinite(newMonthlyFee) ? newMonthlyFee : 0) * newMonthsCount
                )
              )}
            </strong>
          </div>

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={addingYear}
              onClick={() => setAddYearOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={addingYear}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {addingYear && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{addingYear ? 'جاري الإضافة...' : 'إضافة السنة'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview & Confirm Dues Generation / Late Member Enrollment Modal */}
      <Modal
        isOpen={Boolean(duesPreviewMode && activeDuesPreview)}
        onClose={() => !creatingDues && setDuesPreviewMode(null)}
        title={
          duesPreviewMode === 'missing_only'
            ? `معاينة إلحاق الأعضاء الجدد لسنة ${activeConfig.year}`
            : `معاينة إنشاء مستحقات السنة المالية ${activeConfig.year}`
        }
        subtitle="مراجعة الأثر المالي وعدد المستحقات قبل الحفظ الفعلي في قاعدة البيانات"
        size="md"
      >
        {activeDuesPreview && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-center text-xs">
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-[#5A687A]">الأعضاء المستهدفون</div>
                <div className="text-base font-bold text-[#123B70] mt-1 tabular-nums">
                  {activeDuesPreview.targetMembers.length} عضو
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                <div className="text-[#5A687A]">المستبعدون (غير مؤهل/موقوف)</div>
                <div className="text-base font-bold text-[#5A687A] mt-1 tabular-nums">
                  {activeDuesPreview.ineligibleMembersCount} عضو
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30">
                <div className="text-[#123B70]">المستحقات التي ستُنشأ</div>
                <div className="text-base font-bold text-[#123B70] mt-1 tabular-nums">
                  {activeDuesPreview.totalDuesToCreate} مستحق
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#5A687A]">مستحقات رسوم التأسيس ({activeDuesPreview.foundingDuesToCreate}):</span>
                <strong className="tabular-nums text-[#172B45]">{formatCurrency(activeDuesPreview.expectedFoundingTotal)}</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#5A687A]">مستحقات الاشتراكات الشهرية ({activeDuesPreview.monthlyDuesToCreate}):</span>
                <strong className="tabular-nums text-[#172B45]">{formatCurrency(activeDuesPreview.expectedMonthlyTotal)}</strong>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between gap-2 text-sm">
                <span className="font-bold text-[#123B70]">إجمالي المبالغ المستحقة المولدة:</span>
                <strong className="tabular-nums text-[#123B70]">{formatCurrency(activeDuesPreview.expectedGrandTotal)}</strong>
              </div>
              <div className="flex justify-between gap-2 text-[11px] text-[#5A687A]">
                <span>الالتزام السنوي لكل عضو ({activeConfig.monthsCount} شهراً):</span>
                <span className="tabular-nums font-semibold">{formatCurrency(activeDuesPreview.perMemberAnnualTotal)}</span>
              </div>
            </div>

            {duesPreviewMode === 'missing_only' && (
              <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 text-xs text-[#123B70] leading-relaxed">
                سيتم إنشاء مستحقات الأعضاء النشطين الجدد فقط دون تكرار أو المساس بمستحقات الـ{' '}
                <strong>{activeDuesPreview.alreadyEnrolledMembersCount}</strong> عضواً المسجلين مسبقاً في سنة {activeConfig.year}، مع تطبيق جدول السنة المعتمد بالكامل بدون خصم أو تقسيط تلقائي.
              </div>
            )}

            {activeDuesPreview.totalDuesToCreate === 0 && (
              <div className="p-3 rounded-xl bg-[#FEF3C7] border border-[#FCD34D] text-xs text-[#92400E] font-semibold">
                {toHalalas(activeConfig.foundingFee) === 0 && toHalalas(activeConfig.monthlyFee) === 0
                  ? 'رسوم التأسيس والاشتراك الشهري كلاهما صفر؛ يرجى ضبط رسوم السنة أولاً.'
                  : 'جميع الأعضاء المؤهلين لديهم مستحقات منشأة مسبقاً لهذه السنة.'}
              </div>
            )}

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={creatingDues}
                onClick={() => setDuesPreviewMode(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={creatingDues || activeDuesPreview.totalDuesToCreate === 0}
                onClick={handleConfirmCreateDues}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#16A36A] hover:bg-[#128a59] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {creatingDues && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {creatingDues
                    ? 'جاري الإنشاء...'
                    : `تأكيد إنشاء ${activeDuesPreview.totalDuesToCreate} مستحق`}
                </span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Current Year Fees Modal (with Protected Paid/Partial Impact Preview) */}
      <Modal
        isOpen={editYearOpen}
        onClose={() => !savingYearEdit && setEditYearOpen(false)}
        title={`تعديل رسوم السنة المالية ${activeConfig.year}`}
        subtitle="التعديل يقتصر على هذه السنة فقط مع حماية كاملة للمستحقات المسددة والجزئية"
        size="md"
      >
        <form onSubmit={handleSaveYearFees} className="space-y-4">
          {feeEditError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold">
              {feeEditError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                رسوم التأسيس (ر.س)
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={editFoundingFee}
                onChange={(e) => setEditFoundingFee(Number(e.target.value) || 0)}
                inputMode="decimal"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                الاشتراك الشهري (ر.س)
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={editMonthlyFee}
                onChange={(e) => setEditMonthlyFee(Number(e.target.value) || 0)}
                inputMode="decimal"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                عدد الأشهر
              </label>
              <input
                type="number"
                required
                min={1}
                max={12}
                value={editMonthsCount}
                onChange={(e) => setEditMonthsCount(Math.min(12, Math.max(1, Number(e.target.value) || 12)))}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          {feeEditImpact.hasExistingDues && (
            <div className="p-3.5 rounded-xl bg-[#FEF3C7]/60 border border-[#FCD34D] space-y-3 text-xs">
              <div className="flex items-start gap-2 text-[#92400E] font-bold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>توجد مستحقات منشأة مسبقاً لهذه السنة ({feeEditImpact.totalDuesCount} مستحق)</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[#172B45] bg-white/80 rounded-lg p-2.5 border border-amber-200/70">
                <div>
                  محمية (مسددة/جزئية):{' '}
                  <strong className="text-[#127C51] tabular-nums">
                    {feeEditImpact.paidDuesCount + feeEditImpact.partialDuesCount}
                  </strong>
                </div>
                <div>
                  غير مسددة بالكامل:{' '}
                  <strong className="text-[#B83838] tabular-nums">
                    {feeEditImpact.unpaidDuesCount}
                  </strong>
                </div>
              </div>

              <div className="space-y-2">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="feeApplyScope"
                    checked={!applyFeeEditToUnpaid}
                    onChange={() => setApplyFeeEditToUnpaid(false)}
                    className="mt-0.5 accent-[#2878C8]"
                  />
                  <span>الاحتفاظ بجميع المستحقات القائمة كما هي (تطبيق الرسوم الجديدة مستقبلاً فقط).</span>
                </label>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="feeApplyScope"
                    checked={applyFeeEditToUnpaid}
                    onChange={() => setApplyFeeEditToUnpaid(true)}
                    className="mt-0.5 accent-[#2878C8]"
                  />
                  <span>
                    تحديث المستحقات <strong>غير المسددة فقط</strong> ({feeEditImpact.unpaidDuesCount} مستحق) مع حفظ القيمة الأصلية وتوثيق السجل، وحماية المسدد والجزئي دون مساس.
                  </span>
                </label>
              </div>

              {applyFeeEditToUnpaid && feeEditImpact.unpaidDuesCount > 0 && (
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1">
                    سبب تعديل المستحقات غير المسددة (مطلوب)
                  </label>
                  <input
                    type="text"
                    required
                    value={feeEditReason}
                    onChange={(e) => setFeeEditReason(e.target.value)}
                    placeholder="مثال: قرار لجنة الصندوق بتعديل الاشتراك الشهري"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              )}
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={savingYearEdit}
              onClick={() => setEditYearOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={savingYearEdit}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingYearEdit && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{savingYearEdit ? 'جاري الحفظ...' : 'حفظ الرسوم'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Detailed Partial Amounts Modal per Member-Year */}
      <Modal
        isOpen={Boolean(detailEditMember)}
        onClose={() => setDetailEditMember(null)}
        title={`تفاصيل اشتراك ${detailEditMember?.name ?? ''}`}
        subtitle={`السنة المالية ${activeConfig.year}`}
        size="lg"
      >
        {detailEditMember && (() => {
          const memberHasYearDues = yearDues.some((d) => d.memberId === detailEditMember.id);
          if (memberHasYearDues) {
            const memberSummary = computeMemberYearDuesSummary({
              memberId: detailEditMember.id,
              year: activeConfig.year,
              dues,
              config: activeConfig,
              yearConfigs,
            });
            return (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-[#123B70] leading-relaxed">
                  يخضع هذا العضو لمستحقات رسمية مولدة في سجل <strong>dues</strong>؛ للحفاظ على سلامة القيود المالية وحساب الصندوق، يتم تعديل المبالغ المدفوعة عبر شاشة <strong>سجل السداد</strong> لتوثيق السند والقيد النقدي تلقائياً.
                </div>
                <div className="grid grid-cols-3 gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-center tabular-nums">
                  <div>
                    <div className="text-[#5A687A]">المستحق</div>
                    <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(memberSummary.totalDue)}</div>
                  </div>
                  <div>
                    <div className="text-[#5A687A]">المدفوع</div>
                    <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(memberSummary.totalPaid)}</div>
                  </div>
                  <div>
                    <div className="text-[#5A687A]">المتبقي</div>
                    <div className="font-bold text-[#B83838] mt-0.5">{formatCurrency(memberSummary.remaining)}</div>
                  </div>
                </div>
                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDetailEditMember(null)}
                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                  >
                    إغلاق
                  </button>
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailEditMember(null);
                        onNavigate('payments');
                      }}
                      className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white cursor-pointer"
                    >
                      الانتقال لتسجيل سداد
                    </button>
                  )}
                </div>
              </div>
            );
          }

          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                onUpdateSubscriptionDetails(
                  detailEditMember.id,
                  activeConfig.year,
                  Math.min(activeConfig.foundingFee, Math.max(0, detailFoundingPaid)),
                  detailMonthAmounts.map((v) =>
                    Math.min(activeConfig.monthlyFee, Math.max(0, roundCurrency(v)))
                  )
                );
                setDetailEditMember(null);
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  المدفوع من رسوم التأسيس (الحد الأقصى {formatCurrency(activeConfig.foundingFee)})
                </label>
                <input
                  type="number"
                  min={0}
                  max={activeConfig.foundingFee}
                  step="0.01"
                  value={detailFoundingPaid}
                  onChange={(e) => setDetailFoundingPaid(Number(e.target.value) || 0)}
                  inputMode="decimal"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-2">
                  المبالغ المدفوعة للأشهر (الحد الأقصى للشهر: {formatCurrency(activeConfig.monthlyFee)})
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((m, idx) => (
                    <div key={m} className="p-2.5 rounded-xl bg-[#F8FAFC] border border-slate-200">
                      <div className="text-[11px] font-bold text-[#172B45] mb-1">{m}</div>
                      <input
                        type="number"
                        min={0}
                        max={activeConfig.monthlyFee}
                        step="0.01"
                        value={detailMonthAmounts[idx] ?? 0}
                        onChange={(e) => {
                          const next = [...detailMonthAmounts];
                          next[idx] = Number(e.target.value) || 0;
                          setDetailMonthAmounts(next);
                        }}
                        inputMode="decimal"
                        className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setDetailEditMember(null)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center cursor-pointer"
                >
                  اعتماد المبالغ
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
    </div>
  );
}