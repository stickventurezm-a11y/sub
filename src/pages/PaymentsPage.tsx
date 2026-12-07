import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  Plus,
  ReceiptText,
  Wallet,
  Clock,
  CalendarCheck,
  Search,
  Eye,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  ChevronLeft,
  ChevronRight,
  X,
  ShieldAlert,
  UserCheck,
  CalendarDays,
  Layers,
  Sparkles,
  Printer,
  CheckSquare,
  Square,
} from 'lucide-react';
import {
  Group,
  Member,
  MemberYearSubscription,
  PaymentMethod,
  PaymentRecord,
  YearConfig,
  Due,
  SystemUser,
} from '../types';
import { EmptyState, Modal, PageHeader, StatCard, StatusIndicator, Skeleton } from '../components/ui/SharedUI';
import {
  addCurrency,
  computeMemberYearTotals,
  createDefaultSubscription,
  formatCurrency,
  fromHalalas,
  getDefaultActiveYear,
  getTodayIsoDate,
  isEffectivePayment,
  isEligibleForFund,
  normalizeArabicSearch,
  roundCurrency,
  subtractCurrency,
  sumEffectivePayments,
  toHalalas,
} from '../utils/formatters';
import {
  computeMemberTotalFinancialOverview,
  getDueArabicStatusLabel,
  getDueDisplayLabel,
  getEffectiveCurrentYear,
  isMemberEligibleForDues,
  resolveYearStatus,
  sortYearDuesChronologically,
  validateAndBuildPaymentPlan,
} from '../utils/financialYears';

const PAGE_SIZE = 25;

type WizardStep = 1 | 2 | 3 | 4 | 5;

export function PaymentsPage({
  payments,
  members,
  groups,
  yearConfigs,
  subscriptions,
  dues,
  currentUser,
  onAddPayment,
  onReversePayment,
  onEnsureMemberDues,
  onRefreshPayments,
  onSelectMember,
  paymentPrefill,
  onClearPaymentPrefill,
}: {
  payments: PaymentRecord[];
  members: Member[];
  groups: Group[];
  yearConfigs: YearConfig[];
  subscriptions: MemberYearSubscription[];
  dues: Due[];
  currentUser: SystemUser;
  onAddPayment: (data: {
    memberId: string;
    memberName: string;
    nationalId: string;
    groupId: string;
    groupName: string;
    year: number;
    amount: number;
    paymentMethod: PaymentMethod;
    date: string;
    notes: string;
    allocatedToFounding?: number;
    allocatedMonthIndices?: number[];
    duesToPay: { dueId: string; amount: number }[];
    submissionIdempotencyKey?: string;
  }) => Promise<{ ok: boolean; error?: string; receiptNumber?: string }>;
  onReversePayment: (params: {
    paymentId: string;
    reason: string;
  }) => Promise<{ ok: boolean; error?: string; reversalReceiptNumber?: string }>;
  onEnsureMemberDues: (memberId: string, year: number) => Promise<{ ok: boolean; error?: string; created?: number }>;
  onRefreshPayments: () => Promise<void>;
  onSelectMember: (memberId: string) => void;
  paymentPrefill?: { memberId: string; year?: number } | null;
  onClearPaymentPrefill?: () => void;
}) {
  // Ledger Filters & Pagination
  const [search, setSearch] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  // Modals
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>(1);
  const [detailPayment, setDetailPayment] = useState<PaymentRecord | null>(null);
  const [reversalTarget, setReversalTarget] = useState<PaymentRecord | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [reversalError, setReversalError] = useState('');
  const [isReversing, setIsReversing] = useState(false);

  // 6-Step Payment Form State
  const [memberSearch, setMemberSearch] = useState('');
  const [memberId, setMemberId] = useState<string>('');
  const [year, setYear] = useState<number | ''>('');
  const [selectedDues, setSelectedDues] = useState<Record<string, number>>({});
  const [paidAmountInput, setPaidAmountInput] = useState<string>('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('نقدي');
  const [date, setDate] = useState(getTodayIsoDate());
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isInitializingDues, setIsInitializingDues] = useState(false);
  const [submissionKey, setSubmissionKey] = useState<string>(() => crypto.randomUUID());

  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const groupLeaderGroupId = isGroupLeader ? currentUser.groupId : undefined;
  const canEdit = currentUser.role === 'مدير الصندوق';

  // Scoped payments strictly enforce Group Leader isolation
  const scopedPayments = useMemo(
    () =>
      isGroupLeader
        ? groupLeaderGroupId
          ? payments.filter((p) => p.groupId === groupLeaderGroupId)
          : []
        : payments,
    [payments, isGroupLeader, groupLeaderGroupId]
  );

  // Eligible members or members who already have historical unpaid dues
  const selectableMembers = useMemo(() => {
    const baseMembers = isGroupLeader
      ? groupLeaderGroupId
        ? members.filter((m) => m.groupId === groupLeaderGroupId)
        : []
      : members;
    const membersWithDuesIds = new Set(dues.map((d) => d.memberId));
    return baseMembers
      .filter((m) => isEligibleForFund(m.birthDate) || membersWithDuesIds.has(m.id))
      .sort((a, b) => a.serial - b.serial);
  }, [members, dues, isGroupLeader, groupLeaderGroupId]);

  const filteredMemberCandidates = useMemo(() => {
    const q = normalizeArabicSearch(memberSearch);
    if (!q) return selectableMembers;
    return selectableMembers.filter((m) => {
      const nameMatch = normalizeArabicSearch(m.name).includes(q);
      const nidMatch = m.nationalId.includes(q);
      const serialMatch = String(m.serial).includes(q);
      const groupMatch = normalizeArabicSearch(m.groupName).includes(q);
      return nameMatch || nidMatch || serialMatch || groupMatch;
    });
  }, [selectableMembers, memberSearch]);

  const selectedMember = useMemo(
    () => selectableMembers.find((m) => m.id === memberId),
    [selectableMembers, memberId]
  );

  const selectedMemberOverview = useMemo(() => {
    if (!selectedMember) return null;
    return computeMemberTotalFinancialOverview({
      memberId: selectedMember.id,
      dues,
      yearConfigs,
      payments,
    });
  }, [selectedMember, dues, yearConfigs, payments]);

  // All dues (paid + partial + unpaid) for selected member + year, sorted Founding then Months 1..12
  const memberYearAllDues = useMemo(() => {
    if (!memberId || !year) return [];
    return sortYearDuesChronologically(
      dues.filter((d) => d.memberId === memberId && d.year === Number(year))
    );
  }, [dues, memberId, year]);

  const memberYearUnpaidDues = useMemo(
    () =>
      memberYearAllDues.filter(
        (d) => (d.amountRemainingHalalas ?? toHalalas(d.amountRemaining)) > 0 && d.status !== 'paid'
      ),
    [memberYearAllDues]
  );

  const memberYearTotals = useMemo(() => {
    let totalDueH = 0;
    let totalPaidH = 0;
    let totalRemH = 0;
    for (const d of memberYearAllDues) {
      totalDueH += d.amountDueHalalas ?? toHalalas(d.amountDue);
      totalPaidH += d.amountPaidHalalas ?? toHalalas(d.amountPaid);
      totalRemH += d.amountRemainingHalalas ?? toHalalas(d.amountRemaining);
    }
    return {
      totalDue: fromHalalas(totalDueH),
      totalPaid: fromHalalas(totalPaidH),
      totalRemaining: fromHalalas(totalRemH),
    };
  }, [memberYearAllDues]);

  const allocationsList = useMemo(
    () =>
      Object.entries(selectedDues)
        .filter(([, amt]) => toHalalas(amt) > 0)
        .map(([dueId, amount]) => ({ dueId, amount: roundCurrency(amount) })),
    [selectedDues]
  );

  const totalAllocatedHalalas = useMemo(
    () => allocationsList.reduce((sum, item) => sum + toHalalas(item.amount), 0),
    [allocationsList]
  );
  const totalAllocatedAmount = fromHalalas(totalAllocatedHalalas);
  const enteredPaymentAmount = roundCurrency(Number(paidAmountInput) || 0);
  const enteredPaymentHalalas = toHalalas(enteredPaymentAmount);

  const activeCurrentYear = getEffectiveCurrentYear(yearConfigs) ?? getDefaultActiveYear(yearConfigs);
  const activeCfg = yearConfigs.find((y) => y.year === Number(year));

  // Build validated Plan for Step 6 Preview
  const paymentPlanResult = useMemo(() => {
    if (!selectedMember || !year) return null;
    return validateAndBuildPaymentPlan({
      member: selectedMember,
      year: Number(year),
      yearConfigs,
      dues,
      allocationsInput: allocationsList,
      paymentAmount: enteredPaymentAmount,
      date,
    });
  }, [selectedMember, year, yearConfigs, dues, allocationsList, enteredPaymentAmount, date]);

  // Handle deep-link prefill (e.g. from OverduePage or MemberDetailsView)
  useEffect(() => {
    if (!paymentPrefill || !canEdit) return;
    const targetMember = selectableMembers.find((m) => m.id === paymentPrefill.memberId);
    if (targetMember) {
      const targetYear = paymentPrefill.year ?? activeCurrentYear;
      setMemberId(targetMember.id);
      setMemberSearch('');
      setYear(targetYear);
      setSelectedDues({});
      setPaidAmountInput('0');
      setDate(getTodayIsoDate());
      setNotes('');
      setFormError('');
      setSubmissionKey(crypto.randomUUID());
      setWizardStep(paymentPrefill.year ? 3 : 2);
      setWizardOpen(true);
    }
    onClearPaymentPrefill?.();
  }, [paymentPrefill, canEdit, selectableMembers, activeCurrentYear, onClearPaymentPrefill]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [search, yearFilter, groupFilter, statusFilter, dateFrom, dateTo]);

  // Filtered & sorted ledger
  const filtered = useMemo(() => {
    const q = normalizeArabicSearch(search);
    return scopedPayments.filter((p) => {
      const matchesSearch =
        !q ||
        normalizeArabicSearch(p.memberName).includes(q) ||
        p.nationalId.includes(q) ||
        normalizeArabicSearch(p.groupName).includes(q) ||
        normalizeArabicSearch(p.monthsLabel).includes(q) ||
        (p.receiptNumber ?? '').toLowerCase().includes(q);
      const matchesYear = yearFilter === 'all' || String(p.year) === yearFilter;
      const grp = groups.find((g) => g.id === groupFilter);
      const matchesGroup =
        isGroupLeader || groupFilter === 'all' || p.groupId === groupFilter || p.groupName === grp?.name;
      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'active_only'
            ? isEffectivePayment(p)
            : statusFilter === 'معكوس'
              ? Boolean(p.isReversed) || p.entryType === 'reversal'
              : p.status === statusFilter && isEffectivePayment(p);
      const matchesFrom = !dateFrom || p.date >= dateFrom;
      const matchesTo = !dateTo || p.date <= dateTo;
      return matchesSearch && matchesYear && matchesGroup && matchesStatus && matchesFrom && matchesTo;
    });
  }, [scopedPayments, search, yearFilter, groupFilter, statusFilter, dateFrom, dateTo, groups, isGroupLeader]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginatedPayments = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, currentPage]);

  // KPIs using effective payments (excludes reversed originals & reversal entries)
  const effectivePayments = useMemo(() => scopedPayments.filter(isEffectivePayment), [scopedPayments]);
  const totalPaidAll = useMemo(() => sumEffectivePayments(scopedPayments), [scopedPayments]);
  const reversedCount = useMemo(
    () => scopedPayments.filter((p) => p.isReversed && p.entryType !== 'reversal').length,
    [scopedPayments]
  );
  const currentMonthPrefix = getTodayIsoDate().slice(0, 7);
  const thisMonthCount = effectivePayments.filter((p) => p.date.startsWith(currentMonthPrefix)).length;

  const totalOutstandingSubscriptions = useMemo(() => {
    const eligibleIdSet = new Set(selectableMembers.map((m) => m.id));
    const latestDues = dues.filter((d) => d.year === activeCurrentYear && eligibleIdSet.has(d.memberId));
    if (latestDues.length > 0) {
      return addCurrency(
        ...latestDues.filter((d) => d.status !== 'paid').map((d) => d.amountRemaining)
      );
    }
    const latestCfg = yearConfigs.find((y) => y.year === activeCurrentYear);
    return addCurrency(
      ...selectableMembers.map((m) => {
        const sub =
          subscriptions.find((s) => s.memberId === m.id && s.year === activeCurrentYear) ??
          createDefaultSubscription(m.id, activeCurrentYear, yearConfigs);
        return computeMemberYearTotals(sub, latestCfg).remaining;
      })
    );
  }, [dues, activeCurrentYear, selectableMembers, subscriptions, yearConfigs]);

  const openWizardModal = useCallback(
    (prefillMemberId?: string, prefillYear?: number) => {
      if (!canEdit) return;
      setMemberSearch('');
      setMemberId(prefillMemberId ?? '');
      setYear(prefillYear ?? '');
      setSelectedDues({});
      setPaidAmountInput('0');
      setPaymentMethod('نقدي');
      setDate(getTodayIsoDate());
      setNotes('');
      setFormError('');
      setSubmissionKey(crypto.randomUUID());
      setWizardStep(prefillMemberId ? (prefillYear ? 3 : 2) : 1);
      setWizardOpen(true);
    },
    [canEdit]
  );

  const handleSelectMemberInStep1 = (nextMemberId: string) => {
    setMemberId(nextMemberId);
    setSelectedDues({});
    setPaidAmountInput('0');
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
  };

  const handleSelectYearInStep2 = (nextYear: number) => {
    setYear(nextYear);
    setSelectedDues({});
    setPaidAmountInput('0');
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
    setWizardStep(3);
  };

  const handleInitializeMissingDues = async () => {
    if (!selectedMember || !year || isInitializingDues) return;
    setIsInitializingDues(true);
    setFormError('');
    try {
      const res = await onEnsureMemberDues(selectedMember.id, Number(year));
      if (!res.ok) {
        setFormError(res.error ?? 'تعذر تهيئة المستحقات لهذا العضو.');
      }
    } finally {
      setIsInitializingDues(false);
    }
  };

  const toggleDueRow = (due: Due) => {
    const rem = due.amountRemaining;
    if (rem <= 0 || due.status === 'paid') return;
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
    setSelectedDues((prev) => {
      const next = { ...prev };
      if (next[due.id] !== undefined) {
        delete next[due.id];
      } else {
        next[due.id] = rem;
      }
      const nextSum = fromHalalas(
        Object.values(next).reduce((acc, v) => acc + toHalalas(v), 0)
      );
      setPaidAmountInput(String(nextSum));
      return next;
    });
  };

  const updateDueAllocation = (due: Due, rawVal: string) => {
    const num = Number(rawVal);
    const clamped = Number.isFinite(num)
      ? Math.max(0, Math.min(roundCurrency(num), due.amountRemaining))
      : 0;
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
    setSelectedDues((prev) => {
      const next = { ...prev, [due.id]: clamped };
      const nextSum = fromHalalas(
        Object.values(next).reduce((acc, v) => acc + toHalalas(v), 0)
      );
      setPaidAmountInput(String(nextSum));
      return next;
    });
  };

  const selectAllRemainingDues = () => {
    const next: Record<string, number> = {};
    for (const d of memberYearUnpaidDues) {
      next[d.id] = d.amountRemaining;
    }
    const nextSum = fromHalalas(
      Object.values(next).reduce((acc, v) => acc + toHalalas(v), 0)
    );
    setSelectedDues(next);
    setPaidAmountInput(String(nextSum));
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
  };

  const clearSelectedDues = () => {
    setSelectedDues({});
    setPaidAmountInput('0');
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
  };

  const autoDistributeAmount = () => {
    const targetH = toHalalas(Number(paidAmountInput) || 0);
    if (targetH <= 0) {
      setFormError('أدخل المبلغ الإجمالي المدفوع أولاً لتوزيعه بالترتيب على المستحقات.');
      return;
    }
    const maxTotalH = memberYearUnpaidDues.reduce(
      (sum, d) => sum + (d.amountRemainingHalalas ?? toHalalas(d.amountRemaining)),
      0
    );
    if (targetH > maxTotalH) {
      setFormError(
        `المبلغ المدفوع (${formatCurrency(fromHalalas(targetH))}) يتجاوز المتبقي على العضو في هذه السنة (${formatCurrency(fromHalalas(maxTotalH))}).`
      );
      return;
    }
    let remToDistributeH = targetH;
    const next: Record<string, number> = {};
    for (const due of memberYearUnpaidDues) {
      if (remToDistributeH <= 0) break;
      const dueRemH = due.amountRemainingHalalas ?? toHalalas(due.amountRemaining);
      const takeH = Math.min(remToDistributeH, dueRemH);
      if (takeH > 0) {
        next[due.id] = fromHalalas(takeH);
        remToDistributeH -= takeH;
      }
    }
    setSelectedDues(next);
    setFormError('');
    setSubmissionKey(crypto.randomUUID());
  };

  const handleConfirmSavePayment = async () => {
    if (!canEdit || isSubmitting) return;
    if (!paymentPlanResult || !paymentPlanResult.ok) {
      setFormError(paymentPlanResult?.error ?? 'يرجى التحقق من صحة بيانات الدفعة والتخصيص.');
      return;
    }

    const { plan } = paymentPlanResult;
    setIsSubmitting(true);
    setFormError('');
    try {
      const defaultNote =
        plan.status === 'مدفوع جزئياً'
          ? `سداد جزئي موثق لسنة ${plan.year} بمبلغ ${formatCurrency(plan.totalAmount)}.`
          : `سداد مكتمل لسنة ${plan.year} بمبلغ ${formatCurrency(plan.totalAmount)}.`;

      const res = await onAddPayment({
        memberId: plan.member.id,
        memberName: plan.member.name,
        nationalId: plan.member.nationalId,
        groupId: plan.member.groupId,
        groupName: plan.member.groupName,
        year: plan.year,
        amount: plan.totalAmount,
        paymentMethod,
        date,
        notes: notes.trim() || defaultNote,
        allocatedToFounding: plan.allocatedToFounding,
        allocatedMonthIndices: plan.allocatedMonthIndices,
        duesToPay: allocationsList,
        submissionIdempotencyKey: submissionKey,
      });

      if (!res.ok) {
        setFormError(res.error ?? 'تعذر حفظ عملية السداد.');
        return;
      }

      setWizardOpen(false);
      setSelectedDues({});
      setNotes('');
      await onRefreshPayments();
    } catch (error: any) {
      setFormError(error?.message || 'حدث خطأ أثناء حفظ الدفعة.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExecuteReversal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !reversalTarget || isReversing) return;
    const clean = reversalReason.trim();
    if (clean.length < 3) {
      setReversalError('يرجى كتابة سبب واضح لعكس القيد المالي (3 أحرف على الأقل).');
      return;
    }
    setIsReversing(true);
    setReversalError('');
    try {
      const res = await onReversePayment({
        paymentId: reversalTarget.id,
        reason: clean,
      });
      if (!res.ok) {
        setReversalError(res.error ?? 'تعذر عكس القيد.');
        return;
      }
      setReversalTarget(null);
      setReversalReason('');
      await onRefreshPayments();
    } catch (error: any) {
      setReversalError(error?.message || 'فشل تنفيذ عكس القيد.');
    } finally {
      setIsReversing(false);
    }
  };

  const handleRefresh = useCallback(async () => {
    setIsLoading(true);
    try {
      await onRefreshPayments();
    } finally {
      setIsLoading(false);
    }
  }, [onRefreshPayments]);

  const hasFilters =
    Boolean(search.trim()) ||
    yearFilter !== 'all' ||
    groupFilter !== 'all' ||
    statusFilter !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  const wizardSteps: { step: WizardStep; title: string }[] = [
    { step: 1, title: 'اختيار العضو' },
    { step: 2, title: 'اختيار السنة' },
    { step: 3, title: 'المستحقات' },
    { step: 4, title: 'التوزيع والمبلغ' },
    { step: 5, title: 'التأكيد والحفظ' },
  ];

  const availableYearsList = useMemo(() => {
    const memberDuesYears = selectedMember
      ? dues.filter((d) => d.memberId === selectedMember.id).map((d) => d.year)
      : [];
    const allYears = Array.from(
      new Set([...yearConfigs.map((y) => y.year), ...memberDuesYears])
    ).sort((a, b) => b - a);
    return allYears;
  }, [yearConfigs, selectedMember, dues]);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="سجل السداد والمدفوعات"
        description={
          canEdit
            ? 'تسجيل السداد اليدوي المستلم خارج النظام (نقداً أو تحويلاً أو شيكاً) وتوزيعه بدقة على مستحقات العضو.'
            : 'عرض سجل مدفوعات أعضاء المجموعة والاطلاع على تفاصيل التوزيع والمتبقي.'
        }
        action={
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={isLoading}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs font-semibold transition-colors cursor-pointer"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4 text-[#2878C8]" />}
              <span>تحديث السجل</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => openWizardModal()}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>تسجيل سداد جديد</span>
              </button>
            )}
          </div>
        }
      />

      {isGroupLeader && (
        <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex items-start sm:items-center gap-2.5 text-xs text-[#123B70]">
          <ShieldAlert className="w-4 h-4 text-[#2878C8] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            <strong>صلاحية رئيس المجموعة (عرض فقط):</strong> يعرض هذا السجل مدفوعات أعضاء{' '}
            <strong>{currentUser.groupName}</strong> فقط دون صلاحية تسجيل أو عكس أي دفعة.
          </span>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          title="صافي المبالغ المحصلة"
          value={formatCurrency(totalPaidAll)}
          subtitle="المبالغ الفعالة بعد استبعاد القيود المعكوسة"
          icon={Wallet}
          accent="green"
        />
        <StatCard
          title="عمليات السداد الفعالة"
          value={`${effectivePayments.length} عملية`}
          subtitle={reversedCount > 0 ? `${reversedCount} عملية معكوسة موثقة` : 'كافة السندات الفعالة المسجلة'}
          icon={ReceiptText}
          accent="royal"
        />
        <StatCard
          title={`المتبقي للتحصيل (${activeCurrentYear})`}
          value={formatCurrency(totalOutstandingSubscriptions)}
          subtitle="إجمالي المتبقي على الأعضاء في السنة الحالية"
          icon={Clock}
          accent="amber"
        />
        <StatCard
          title="عمليات هذا الشهر"
          value={`${thisMonthCount} عملية`}
          subtitle={`الشهر الحالي (${currentMonthPrefix})`}
          icon={CalendarCheck}
          accent="blue"
        />
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="sm:col-span-2 lg:col-span-4 relative">
            <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم، الهوية، رقم السند، أو البيان..."
              className="w-full h-11 pr-10 pl-10 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm focus:bg-white focus:outline-none focus:border-[#2878C8]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="مسح البحث"
                className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#5A687A] hover:bg-slate-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="lg:col-span-2">
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع السنوات</option>
              {yearConfigs.map((y) => (
                <option key={y.year} value={String(y.year)}>
                  سنة {y.year}
                </option>
              ))}
            </select>
          </div>
          {!isGroupLeader && (
            <div className="lg:col-span-2">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
              >
                <option value="all">جميع المجموعات</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className={isGroupLeader ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع الحالات</option>
              <option value="active_only">الفعالة فقط</option>
              <option value="مكتمل">مكتمل</option>
              <option value="مدفوع جزئياً">مدفوع جزئياً</option>
              <option value="معكوس">معكوس / قيود عكس</option>
            </select>
          </div>
          <div className={isGroupLeader ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="من تاريخ"
                title="من تاريخ"
                className="w-1/2 h-11 px-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#2878C8]"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="إلى تاريخ"
                title="إلى تاريخ"
                className="w-1/2 h-11 px-2 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>
        </div>
        {hasFilters && (
          <div className="flex items-center justify-between text-xs text-[#5A687A] pt-1 border-t border-slate-100">
            <span>النتائج المطابقة: {filtered.length} عملية</span>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setYearFilter('all');
                setGroupFilter('all');
                setStatusFilter('all');
                setDateFrom('');
                setDateTo('');
              }}
              className="text-[#B83838] font-bold hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" />
              <span>مسح جميع الفلاتر</span>
            </button>
          </div>
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
        {isLoading && (
          <div className="p-8 space-y-3">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse" data-testid="payments-table">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                <th className="py-3.5 px-4">رقم السند</th>
                <th className="py-3.5 px-4">اسم العضو</th>
                <th className="py-3.5 px-4">المجموعة</th>
                <th className="py-3.5 px-4">السنة</th>
                <th className="py-3.5 px-4">تفصيل التوزيع</th>
                <th className="py-3.5 px-4">المبلغ</th>
                <th className="py-3.5 px-4">المتبقي بعد</th>
                <th className="py-3.5 px-4">التاريخ والطريقة</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4 text-center">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {paginatedPayments.map((pay) => {
                const isReversal = pay.entryType === 'reversal';
                const isRev = Boolean(pay.isReversed) || isReversal;
                const statusTone = isRev
                  ? 'danger'
                  : pay.status === 'مكتمل'
                    ? 'success'
                    : 'warning';
                return (
                  <tr
                    key={pay.id}
                    className={`hover:bg-[#F8FAFC] ${isRev ? 'bg-[#FDF2F2]/40 opacity-85' : ''}`}
                  >
                    <td className="py-3.5 px-4 text-xs font-mono text-[#123B70] whitespace-nowrap">
                      {pay.receiptNumber ?? pay.id.slice(0, 8)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onSelectMember(pay.memberId)}
                        className="font-bold text-[#123B70] hover:text-[#2878C8] hover:underline cursor-pointer"
                      >
                        {pay.memberName}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A] whitespace-nowrap">
                      {pay.groupName}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold tabular-nums">{pay.year}</td>
                    <td className="py-3.5 px-4 text-xs text-[#172B45] max-w-[230px]">
                      <div className="line-clamp-2">{pay.monthsLabel}</div>
                      {pay.allocations && pay.allocations.length > 0 && (
                        <span className="text-[11px] text-[#5A687A]">
                          ({pay.allocations.length} مستحق)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-bold tabular-nums whitespace-nowrap">
                      <span className={isRev ? 'text-[#B83838] line-through' : 'text-[#127C51]'}>
                        {isReversal ? '-' : ''}
                        {formatCurrency(pay.amount)}
                      </span>
                    </td>
                    <td
                      className={`py-3.5 px-4 font-bold tabular-nums whitespace-nowrap ${
                        pay.remainingAmount > 0 && !isRev ? 'text-[#B83838]' : 'text-[#5A687A]'
                      }`}
                    >
                      {isRev ? '—' : formatCurrency(pay.remainingAmount)}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#172B45] whitespace-nowrap">
                      <div className="tabular-nums font-medium">{pay.date}</div>
                      <div className="text-[11px] text-[#5A687A]">{pay.paymentMethod}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusIndicator
                        label={isReversal ? 'قيد عكس' : pay.isReversed ? 'معكوس' : pay.status}
                        tone={statusTone}
                      />
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailPayment(pay)}
                          title="عرض سند وتفاصيل التوزيع"
                          aria-label="عرض تفاصيل السداد"
                          className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#2878C8] hover:bg-[#EAF3FC] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && !isRev && (
                          <button
                            type="button"
                            onClick={() => {
                              setReversalTarget(pay);
                              setReversalReason('');
                              setReversalError('');
                            }}
                            title="عكس القيد المالي (تصحيح موثق)"
                            aria-label="عكس القيد المالي"
                            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#B83838] hover:bg-[#FDF2F2] cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {paginatedPayments.length === 0 && (
                <tr>
                  <td colSpan={10} className="p-6">
                    <EmptyState
                      icon={ReceiptText}
                      title="لا توجد عمليات سداد مطابقة"
                      description="جرّب تغيير معايير البحث أو الفلتر، أو قم بتسجيل عملية سداد جديدة."
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 px-4 py-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              aria-label="الصفحة السابقة"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 inline-flex items-center justify-center text-sm font-medium text-[#172B45] hover:bg-[#F5F7FA] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-[#172B45] tabular-nums">
              صفحة {currentPage} من {totalPages} ({filtered.length} عملية)
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              aria-label="الصفحة التالية"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 inline-flex items-center justify-center text-sm font-medium text-[#172B45] hover:bg-[#F5F7FA] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-32 w-full rounded-2xl" />
            ))}
          </div>
        ) : paginatedPayments.length === 0 ? (
          <EmptyState
            icon={ReceiptText}
            title="لا توجد عمليات سداد مطابقة"
            description="جرّب تغيير معايير البحث أو الفلتر، أو قم بتسجيل عملية سداد جديدة."
          />
        ) : (
          paginatedPayments.map((pay) => {
            const isReversal = pay.entryType === 'reversal';
            const isRev = Boolean(pay.isReversed) || isReversal;
            const statusTone = isRev
              ? 'danger'
              : pay.status === 'مكتمل'
                ? 'success'
                : 'warning';
            return (
              <div
                key={pay.id}
                className={`bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3 ${
                  isRev ? 'bg-[#FDF2F2]/40' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMember(pay.memberId)}
                      className="text-sm font-bold text-[#123B70] text-right truncate block cursor-pointer"
                    >
                      {pay.memberName}
                    </button>
                    <div className="text-xs text-[#5A687A] truncate mt-0.5">
                      {pay.groupName} · <span className="font-mono">{pay.receiptNumber ?? pay.id.slice(0, 8)}</span>
                    </div>
                  </div>
                  <StatusIndicator
                    label={isReversal ? 'قيد عكس' : pay.isReversed ? 'معكوس' : pay.status}
                    tone={statusTone}
                  />
                </div>

                <div className="text-xs text-[#172B45] leading-relaxed">
                  <span className="font-bold tabular-nums">{pay.year}</span> · {pay.monthsLabel}
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAFC] text-center text-xs tabular-nums">
                  <div className="flex min-[360px]:block items-center justify-between">
                    <div className="text-[#5A687A] text-[11px]">المستحق قبل</div>
                    <div className="font-bold text-[#172B45]">{formatCurrency(pay.dueAmount)}</div>
                  </div>
                  <div className="flex min-[360px]:block items-center justify-between">
                    <div className="text-[#5A687A] text-[11px]">المدفوع</div>
                    <div className={`font-bold ${isRev ? 'text-[#B83838] line-through' : 'text-[#127C51]'}`}>
                      {formatCurrency(pay.amount)}
                    </div>
                  </div>
                  <div className="flex min-[360px]:block items-center justify-between">
                    <div className="text-[#5A687A] text-[11px]">المتبقي بعد</div>
                    <div
                      className={`font-bold ${
                        pay.remainingAmount > 0 && !isRev ? 'text-[#B83838]' : 'text-[#5A687A]'
                      }`}
                    >
                      {isRev ? '—' : formatCurrency(pay.remainingAmount)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-[#5A687A] tabular-nums">
                  <span>{pay.date}</span>
                  <span>{pay.paymentMethod}</span>
                </div>

                <div
                  className={`pt-2 border-t border-slate-100 grid gap-2 ${
                    canEdit && !isRev ? 'grid-cols-1 min-[340px]:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setDetailPayment(pay)}
                    className="min-h-[44px] rounded-xl bg-[#EAF3FC] text-[#123B70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                  >
                    <Eye className="w-4 h-4" />
                    <span>تفاصيل السند</span>
                  </button>
                  {canEdit && !isRev && (
                    <button
                      type="button"
                      onClick={() => {
                        setReversalTarget(pay);
                        setReversalReason('');
                        setReversalError('');
                      }}
                      className="min-h-[44px] rounded-xl bg-[#FDF2F2] text-[#B83838] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>عكس القيد</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 py-2">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              aria-label="الصفحة السابقة"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 bg-white inline-flex items-center justify-center text-sm font-medium text-[#172B45] hover:bg-[#F5F7FA] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-[#172B45] tabular-nums">
              صفحة {currentPage} من {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              aria-label="الصفحة التالية"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-slate-200 bg-white inline-flex items-center justify-center text-sm font-medium text-[#172B45] hover:bg-[#F5F7FA] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* View Payment Receipt & Allocations Modal */}
      <Modal
        isOpen={Boolean(detailPayment)}
        onClose={() => setDetailPayment(null)}
        title="سند وتفاصيل عملية السداد"
        subtitle={detailPayment?.receiptNumber ?? detailPayment?.memberName}
        size="md"
      >
        {detailPayment && (
          <div className="space-y-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">رقم السند المرجعي:</span>
                <strong className="font-mono text-[#123B70]">
                  {detailPayment.receiptNumber ?? detailPayment.id}
                </strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">العضو:</span>
                <strong className="text-[#123B70]">{detailPayment.memberName}</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">المجموعة:</span>
                <strong>{detailPayment.groupName}</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">السنة المالية:</span>
                <strong className="tabular-nums">{detailPayment.year}</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">غير المسدد للسنة قبل الدفعة:</span>
                <strong className="tabular-nums">{formatCurrency(detailPayment.dueAmount)}</strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">المبلغ المسجل:</span>
                <strong
                  className={`tabular-nums ${
                    detailPayment.isReversed || detailPayment.entryType === 'reversal'
                      ? 'text-[#B83838]'
                      : 'text-[#127C51]'
                  }`}
                >
                  {formatCurrency(detailPayment.amount)}
                </strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">المتبقي للسنة بعد الدفعة:</span>
                <strong className="text-[#B83838] tabular-nums">
                  {formatCurrency(detailPayment.remainingAmount)}
                </strong>
              </div>
              <div className="flex flex-wrap justify-between gap-2">
                <span className="text-[#5A687A]">طريقة الدفع والتاريخ:</span>
                <strong className="tabular-nums">
                  {detailPayment.paymentMethod} — {detailPayment.date}
                </strong>
              </div>
              {detailPayment.recordedByName && (
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-[#5A687A]">مسجل العملية:</span>
                  <strong>{detailPayment.recordedByName}</strong>
                </div>
              )}
            </div>

            {detailPayment.allocations && detailPayment.allocations.length > 0 && (
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-b border-slate-200 font-bold text-[#123B70]">
                  تفصيل توزيع الدفعة على المستحقات ({detailPayment.allocations.length})
                </div>
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-white border-b border-slate-100 text-[#5A687A]">
                      <th className="py-2 px-3">البند</th>
                      <th className="py-2 px-3">المتبقي قبل</th>
                      <th className="py-2 px-3">المخصّص</th>
                      <th className="py-2 px-3">المتبقي بعد</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {detailPayment.allocations.map((al) => (
                      <tr key={al.dueId}>
                        <td className="py-2 px-3 font-semibold text-[#172B45]">{al.label}</td>
                        <td className="py-2 px-3 text-[#5A687A]">
                          {formatCurrency(al.amountRemainingBefore)}
                        </td>
                        <td className="py-2 px-3 font-bold text-[#127C51]">
                          {formatCurrency(al.allocatedAmount)}
                        </td>
                        <td className="py-2 px-3 font-bold text-[#B83838]">
                          {formatCurrency(al.amountRemainingAfter)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {(detailPayment.isReversed || detailPayment.entryType === 'reversal') && (
              <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#DC5555]/30 text-[#B83838] space-y-1">
                <div className="font-bold">
                  {detailPayment.entryType === 'reversal' ? 'تفاصيل قيد العكس:' : 'تم عكس هذه العملية:'}
                </div>
                {detailPayment.reversalReason && <div>السبب: {detailPayment.reversalReason}</div>}
                {detailPayment.reversedByName && (
                  <div>بواسطة: {detailPayment.reversedByName}</div>
                )}
              </div>
            )}

            {detailPayment.notes && (
              <div className="p-3 rounded-xl border border-slate-200 text-[#5A687A]">
                <div className="font-bold text-[#172B45] mb-1">ملاحظات:</div>
                {detailPayment.notes}
              </div>
            )}

            <div className="flex flex-wrap justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4 text-[#2878C8]" />
                <span>طباعة السند</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailPayment(null)}
                className="min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white font-bold cursor-pointer inline-flex items-center justify-center"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Documented Payment Reversal Modal (Fund Manager Only) */}
      <Modal
        isOpen={Boolean(reversalTarget)}
        onClose={() => !isReversing && setReversalTarget(null)}
        title="عكس قيد سداد موثق (تصحيح مالي آمن)"
        subtitle={reversalTarget ? `${reversalTarget.memberName} — ${reversalTarget.receiptNumber ?? reversalTarget.year}` : undefined}
        size="md"
      >
        {reversalTarget && (
          <form onSubmit={handleExecuteReversal} className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-[#FEF7EC] border border-[#E99A35]/40 text-[#8F530A] leading-relaxed">
              <strong>تنبيه مالي مهم:</strong> لا يتم حذف السجل الأصلي نهائياً؛ بل سيتم وسم السند الأصلي بحالة{' '}
              <strong>(معكوس)</strong> وإنشاء قيد عكسي وحركة نقدية عكسية، مع إعادة احتساب المتبقي في مستحقات العضو تلقائياً.
            </div>

            {reversalError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{reversalError}</span>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#5A687A]">العضو:</span>
                <strong className="text-[#123B70]">{reversalTarget.memberName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A687A]">السنة والبيان:</span>
                <strong>{reversalTarget.year} — {reversalTarget.monthsLabel}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5A687A]">المبلغ المراد عكسه:</span>
                <strong className="text-[#B83838] tabular-nums">{formatCurrency(reversalTarget.amount)}</strong>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                سبب عكس العملية (إلزامي للتوثيق في سجل التدقيق)
              </label>
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={400}
                value={reversalReason}
                onChange={(e) => setReversalReason(e.target.value)}
                placeholder="مثال: تسجيل مبلغ بالخطأ (تم تسجيل 200 بدلاً من 120) وسيتم إعادة تسجيل السند الصحيح..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isReversing}
                onClick={() => setReversalTarget(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-[#172B45] font-semibold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isReversing || reversalReason.trim().length < 3}
                className="min-h-[44px] px-5 rounded-xl bg-[#DC5555] hover:bg-[#B83838] disabled:opacity-50 text-white font-bold cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {isReversing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري عكس القيد...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>تأكيد عكس القيد المالي</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* 6-Step Guided Payment Recording Wizard (Fund Manager Only) */}
      <Modal
        isOpen={wizardOpen}
        onClose={() => !isSubmitting && setWizardOpen(false)}
        title="تسجيل دفعة مالية جديدة (توزيع دقيق على المستحقات)"
        subtitle="النظام لا يستقبل أموالاً إلكترونياً؛ هذه العملية توثيق لمبلغ استلمه مدير الصندوق فعلياً."
        size="lg"
      >
        <div className="space-y-4 sm:space-y-5">
          {/* Mobile Compact Progress & Scrollable Step Pills */}
          <div className="sm:hidden space-y-2.5 p-3 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#123B70]">
                {wizardSteps.find((s) => s.step === wizardStep)?.title}
              </span>
              <span className="font-bold text-[#2878C8] tabular-nums shrink-0">
                خطوة {wizardStep} من {wizardSteps.length}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
              {wizardSteps.map((s) => (
                <div
                  key={s.step}
                  className={`h-1.5 rounded-full transition-colors ${
                    wizardStep === s.step
                      ? 'bg-[#2878C8]'
                      : wizardStep > s.step
                        ? 'bg-[#16A36A]'
                        : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {wizardSteps.map((s) => {
                const isActive = wizardStep === s.step;
                const isCompleted = wizardStep > s.step;
                const canJump =
                  s.step === 1 ||
                  (s.step === 2 && Boolean(selectedMember)) ||
                  (s.step >= 3 && Boolean(selectedMember) && Boolean(year));
                return (
                  <button
                    key={s.step}
                    type="button"
                    disabled={!canJump || isSubmitting}
                    onClick={() => canJump && setWizardStep(s.step)}
                    className={`min-h-[36px] px-3 rounded-xl text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors ${
                      isActive
                        ? 'bg-[#2878C8] text-white shadow-sm'
                        : isCompleted
                          ? 'bg-[#16A36A]/15 text-[#127C51] cursor-pointer'
                          : canJump
                            ? 'bg-white border border-slate-200 text-[#172B45] cursor-pointer'
                            : 'bg-white/60 text-slate-400 border border-slate-100 cursor-not-allowed'
                    }`}
                  >
                    <span className="tabular-nums">{s.step}.</span> {s.title}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Desktop 5-Column Stepper Indicator */}
          <div className="hidden sm:grid sm:grid-cols-5 gap-2 p-2 rounded-2xl bg-[#F8FAFC] border border-slate-200/80">
            {wizardSteps.map((s) => {
              const isActive = wizardStep === s.step;
              const isCompleted = wizardStep > s.step;
              const canJump =
                s.step === 1 ||
                (s.step === 2 && Boolean(selectedMember)) ||
                (s.step >= 3 && Boolean(selectedMember) && Boolean(year));
              return (
                <button
                  key={s.step}
                  type="button"
                  disabled={!canJump || isSubmitting}
                  onClick={() => canJump && setWizardStep(s.step)}
                  className={`py-2 px-1.5 rounded-xl text-center transition-colors ${
                    isActive
                      ? 'bg-[#2878C8] text-white shadow-sm'
                      : isCompleted
                        ? 'bg-[#16A36A]/15 text-[#127C51] cursor-pointer'
                        : canJump
                          ? 'bg-white text-[#172B45] hover:bg-[#EAF3FC] cursor-pointer'
                          : 'bg-transparent text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <div className="text-[10px] font-bold tabular-nums">خطوة {s.step}</div>
                  <div className="text-[11px] font-semibold truncate mt-0.5">{s.title}</div>
                </button>
              );
            })}
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* STEP 1: Member Search & Financial Overview */}
          {wizardStep === 1 && (
            <div className="space-y-3.5 sm:space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5 leading-relaxed">
                  الخطوة 1: البحث عن العضو وتحديده (بالاسم أو رقم الهوية أو الرقم التسلسلي)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="اكتب اسم العضو أو رقم الهوية..."
                    className="w-full h-11 pr-10 pl-10 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  />
                  {memberSearch && (
                    <button
                      type="button"
                      onClick={() => setMemberSearch('')}
                      aria-label="مسح البحث"
                      className="absolute left-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-[#5A687A] hover:bg-slate-200/70 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="max-h-[34dvh] sm:max-h-60 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                {filteredMemberCandidates.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#5A687A]">
                    لا يوجد أعضاء مطابقون لبحثك.
                  </div>
                ) : (
                  filteredMemberCandidates.map((m) => {
                    const isPicked = m.id === memberId;
                    const ov = computeMemberTotalFinancialOverview({
                      memberId: m.id,
                      dues,
                      yearConfigs,
                    });
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleSelectMemberInStep1(m.id)}
                        className={`w-full text-right p-3 flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                          isPicked ? 'bg-[#EAF3FC]' : 'bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span
                            className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                              isPicked
                                ? 'bg-[#2878C8] text-white'
                                : 'bg-slate-100 text-[#123B70]'
                            }`}
                          >
                            #{m.serial}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] sm:text-sm font-bold text-[#123B70] truncate">
                              {m.name}
                            </div>
                            <div className="text-[11px] text-[#5A687A] tabular-nums truncate mt-0.5">
                              {m.nationalId} · {m.groupName}
                            </div>
                          </div>
                        </div>
                        <div className="text-left text-xs tabular-nums shrink-0">
                          <div className={ov.totalRemaining > 0 ? 'font-bold text-[#B83838]' : 'font-semibold text-[#127C51]'}>
                            {formatCurrency(ov.totalRemaining)}
                          </div>
                          <div className="text-[10px] text-[#5A687A]">
                            {ov.priorYearsOverdue > 0
                              ? `منها سابقة: ${formatCurrency(ov.priorYearsOverdue)}`
                              : 'إجمالي المتبقي'}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {selectedMember && selectedMemberOverview && (
                <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F8FAFC] border border-[#2878C8]/30 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <UserCheck className="w-4 h-4 text-[#2878C8] shrink-0" />
                      <span className="font-bold text-sm text-[#123B70] truncate">{selectedMember.name}</span>
                    </div>
                    <div className="text-[11px] text-[#5A687A] tabular-nums pr-6 sm:pr-0">
                      {selectedMember.groupName} · الهوية: {selectedMember.nationalId}
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 text-center text-xs tabular-nums">
                    <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[#5A687A] text-[10px] sm:text-[11px] leading-tight">
                        المستحقات
                      </div>
                      <div className="font-bold text-xs sm:text-sm text-[#172B45] mt-1">
                        {formatCurrency(selectedMemberOverview.totalDue)}
                      </div>
                    </div>
                    <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[#5A687A] text-[10px] sm:text-[11px] leading-tight">
                        المسدد
                      </div>
                      <div className="font-bold text-xs sm:text-sm text-[#127C51] mt-1">
                        {formatCurrency(selectedMemberOverview.totalPaid)}
                      </div>
                    </div>
                    <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200/70">
                      <div className="text-[#5A687A] text-[10px] sm:text-[11px] leading-tight">
                        المتبقي
                      </div>
                      <div className="font-bold text-xs sm:text-sm text-[#B83838] mt-1">
                        {formatCurrency(selectedMemberOverview.totalRemaining)}
                      </div>
                    </div>
                  </div>
                  {selectedMemberOverview.priorYearsOverdue > 0 && (
                    <div className="p-2.5 rounded-xl bg-[#FDF2F2] border border-[#DC5555]/30 text-[#B83838] text-[11px] sm:text-xs font-semibold leading-relaxed">
                      تنبيه: على العضو متأخرات سنوات سابقة بمبلغ{' '}
                      <strong className="tabular-nums">{formatCurrency(selectedMemberOverview.priorYearsOverdue)}</strong> محفوظة بسجلات سنواتها الأصلية.
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={!selectedMember}
                  onClick={() => setWizardStep(2)}
                  className="w-full sm:w-auto min-h-[46px] sm:min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 text-white text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>التالي: اختيار السنة المالية</span>
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Financial Year Selection */}
          {wizardStep === 2 && selectedMember && (
            <div className="space-y-3.5 sm:space-y-4">
              <div>
                <h4 className="text-sm font-bold text-[#123B70] leading-snug">
                  الخطوة 2: اختيار السنة المالية للعضو {selectedMember.name}
                </h4>
                <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
                  كل سنة تحتفظ بمستحقاتها ومتأخراتها بشكل مستقل دون ترحيل مكرر.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
                {availableYearsList.map((yr) => {
                  const cfg = yearConfigs.find((y) => y.year === yr);
                  const yrStatus = resolveYearStatus(cfg, yearConfigs);
                  const yrOverview = selectedMemberOverview?.yearsBreakdown.find((b) => b.year === yr);
                  const isPicked = Number(year) === yr;
                  const isPrior = yrOverview?.isPriorYear ?? (yr < activeCurrentYear);
                  const hasDebt = (yrOverview?.totalRemaining ?? 0) > 0;

                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => handleSelectYearInStep2(yr)}
                      className={`text-right p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer ${
                        isPicked
                          ? 'bg-[#EAF3FC] border-[#2878C8] ring-2 ring-[#2878C8]/20'
                          : 'bg-white border-slate-200 hover:border-[#2878C8]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <CalendarDays className="w-4 h-4 text-[#2878C8] shrink-0" />
                          <span className="font-bold text-base text-[#123B70] tabular-nums">
                            سنة {yr}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {yr === activeCurrentYear && (
                            <StatusIndicator label="الحالية" tone="info" />
                          )}
                          {isPrior && hasDebt && (
                            <StatusIndicator label="متأخرات سنة سابقة" tone="danger" />
                          )}
                          {yrStatus === 'قادمة' && (
                            <StatusIndicator label="قادمة" tone="neutral" />
                          )}
                          {yrOverview?.isSettled && (
                            <StatusIndicator label="مسددة بالكامل" tone="success" />
                          )}
                        </div>
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-1.5 sm:gap-2 text-[11px] tabular-nums bg-[#F8FAFC] p-2 sm:p-2.5 rounded-xl text-center sm:text-right">
                        <div>
                          <div className="text-[#5A687A] text-[10px] sm:text-[11px]">المستحق</div>
                          <div className="font-bold text-[#172B45] mt-0.5">
                            {yrOverview ? formatCurrency(yrOverview.totalDue) : 'غير مهيأة'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5A687A] text-[10px] sm:text-[11px]">المسدد</div>
                          <div className="font-bold text-[#127C51] mt-0.5">
                            {yrOverview ? formatCurrency(yrOverview.totalPaid) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#5A687A] text-[10px] sm:text-[11px]">المتبقي</div>
                          <div className={`font-bold mt-0.5 ${hasDebt ? 'text-[#B83838]' : 'text-[#5A687A]'}`}>
                            {yrOverview ? formatCurrency(yrOverview.totalRemaining) : '—'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="min-h-[46px] sm:min-h-[44px] px-4 rounded-xl border border-slate-200 text-[#172B45] text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={!year}
                  onClick={() => setWizardStep(3)}
                  className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span>التالي: عرض المستحقات</span>
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Display ALL Dues (Founding + 12 Months) */}
          {wizardStep === 3 && selectedMember && year && (
            <div className="space-y-3.5 sm:space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <h4 className="text-sm font-bold text-[#123B70] leading-snug">
                    الخطوة 3: كشف مستحقات {selectedMember.name} — السنة المالية {year}
                  </h4>
                  <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
                    عرض تفصيلي لرسوم التأسيس وجميع المستحقات الشهرية (المطلوب، المسدد، المتبقي، الحالة).
                  </p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-2 text-xs tabular-nums px-3 py-2 sm:py-1.5 rounded-xl bg-[#F8FAFC] border border-slate-200 font-semibold shrink-0">
                  <span className="text-[#5A687A]">إجمالي المتبقي:</span>
                  <strong className="text-[#B83838] text-sm sm:text-xs">{formatCurrency(memberYearTotals.totalRemaining)}</strong>
                </div>
              </div>

              {memberYearAllDues.length === 0 ? (
                <div className="p-5 sm:p-6 rounded-2xl border border-slate-200 bg-[#F8FAFC] text-center space-y-3">
                  <Layers className="w-8 h-8 text-[#2878C8] mx-auto" />
                  <div className="text-sm font-bold text-[#172B45]">
                    لا توجد مستحقات منشأة لهذا العضو في السنة {year} بعد
                  </div>
                  <p className="text-xs text-[#5A687A] max-w-md mx-auto leading-relaxed">
                    {isMemberEligibleForDues(selectedMember) && activeCfg
                      ? 'يمكنك تهيئة مستحقات هذا العضو لهذه السنة مباشرة وفق إعدادات الرسوم المعتمدة دون التأثير على بقية الأعضاء.'
                      : 'تحقق من أهلية العضو (نشط، العمر 15+ سنة) ووجود إعدادات للسنة المالية.'}
                  </p>
                  {isMemberEligibleForDues(selectedMember) && activeCfg && (
                    <button
                      type="button"
                      disabled={isInitializingDues}
                      onClick={handleInitializeMissingDues}
                      className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-2"
                    >
                      {isInitializingDues ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Sparkles className="w-4 h-4" />
                      )}
                      <span>تهيئة مستحقات {selectedMember.name} لسنة {year}</span>
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Mobile Card List (No cramped 5-col table on narrow phones) */}
                  <div className="sm:hidden rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
                    {memberYearAllDues.map((due) => {
                      const arStatus = getDueArabicStatusLabel(due);
                      const tone =
                        arStatus === 'مسدد بالكامل'
                          ? 'success'
                          : arStatus === 'مدفوع جزئياً'
                            ? 'warning'
                            : 'danger';
                      return (
                        <div
                          key={due.id}
                          className={`p-3 space-y-2 ${arStatus === 'مسدد بالكامل' ? 'bg-emerald-50/30' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#172B45]">
                              {getDueDisplayLabel(due)}
                            </span>
                            <StatusIndicator label={arStatus} tone={tone} />
                          </div>
                          <div className="grid grid-cols-3 gap-1.5 p-2 rounded-lg bg-[#F8FAFC] text-center text-[11px] tabular-nums">
                            <div>
                              <div className="text-[10px] text-[#5A687A]">المطلوب</div>
                              <div className="font-semibold text-[#172B45] mt-0.5">
                                {formatCurrency(due.amountDue)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#5A687A]">المسدد مسبقاً</div>
                              <div className="font-semibold text-[#127C51] mt-0.5">
                                {formatCurrency(due.amountPaid)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[#5A687A]">المتبقي</div>
                              <div
                                className={`font-bold mt-0.5 ${
                                  due.amountRemaining > 0 ? 'text-[#B83838]' : 'text-[#5A687A]'
                                }`}
                              >
                                {formatCurrency(due.amountRemaining)}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden sm:block rounded-xl border border-slate-200 overflow-hidden max-h-[340px] overflow-y-auto">
                    <table className="w-full text-right border-collapse text-xs">
                      <thead className="sticky top-0 bg-[#F8FAFC] border-b border-slate-200 text-[#5A687A] font-bold">
                        <tr>
                          <th className="py-2.5 px-3">البند</th>
                          <th className="py-2.5 px-3">المبلغ المطلوب</th>
                          <th className="py-2.5 px-3">المسدد مسبقاً</th>
                          <th className="py-2.5 px-3">المتبقي</th>
                          <th className="py-2.5 px-3">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {memberYearAllDues.map((due) => {
                          const arStatus = getDueArabicStatusLabel(due);
                          const tone =
                            arStatus === 'مسدد بالكامل'
                              ? 'success'
                              : arStatus === 'مدفوع جزئياً'
                                ? 'warning'
                                : 'danger';
                          return (
                            <tr key={due.id} className={arStatus === 'مسدد بالكامل' ? 'bg-emerald-50/30' : ''}>
                              <td className="py-2.5 px-3 font-bold text-[#172B45]">
                                {getDueDisplayLabel(due)}
                              </td>
                              <td className="py-2.5 px-3">{formatCurrency(due.amountDue)}</td>
                              <td className="py-2.5 px-3 font-semibold text-[#127C51]">
                                {formatCurrency(due.amountPaid)}
                              </td>
                              <td
                                className={`py-2.5 px-3 font-bold ${
                                  due.amountRemaining > 0 ? 'text-[#B83838]' : 'text-[#5A687A]'
                                }`}
                              >
                                {formatCurrency(due.amountRemaining)}
                              </td>
                              <td className="py-2.5 px-3">
                                <StatusIndicator label={arStatus} tone={tone} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setWizardStep(2)}
                  className="min-h-[46px] sm:min-h-[44px] px-4 rounded-xl border border-slate-200 text-[#172B45] text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={memberYearUnpaidDues.length === 0}
                  onClick={() => setWizardStep(4)}
                  className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="truncate">
                    {memberYearUnpaidDues.length === 0
                      ? 'لا توجد مستحقات متبقية لهذه السنة'
                      : 'التالي: اختيار المستحقات وتوزيع المبلغ'}
                  </span>
                  {memberYearUnpaidDues.length > 0 && <ArrowLeft className="w-4 h-4 shrink-0" />}
                </button>
              </div>
            </div>
          )}

          {/* STEP 4 & 5: Select Dues & Allocate Exact Partial/Full Amounts */}
          {wizardStep === 4 && selectedMember && year && (
            <div className="space-y-3.5 sm:space-y-4">
              <div className="space-y-2.5">
                <div>
                  <h4 className="text-sm font-bold text-[#123B70] leading-snug">
                    الخطوة 4 و 5: تحديد المستحقات وتوزيع المبلغ المستلم
                  </h4>
                  <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
                    يمكنك سداد كامل المتبقي، أو اختيار بنود محددة وتخصيص مبلغ جزئي أو كامل لكل بند بدقة.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllRemainingDues}
                    className="flex-1 sm:flex-none min-h-[42px] sm:min-h-[38px] px-3.5 rounded-xl sm:rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    سداد كافة المتبقي ({formatCurrency(memberYearTotals.totalRemaining)})
                  </button>
                  {allocationsList.length > 0 && (
                    <button
                      type="button"
                      onClick={clearSelectedDues}
                      className="min-h-[42px] sm:min-h-[38px] px-3.5 rounded-xl sm:rounded-lg bg-slate-100 hover:bg-slate-200 text-[#172B45] text-xs font-semibold cursor-pointer"
                    >
                      مسح التحديد
                    </button>
                  )}
                </div>
              </div>

              {/* Payment Amount, Method, Date */}
              <div className="p-3 sm:p-3.5 rounded-2xl bg-[#F8FAFC] border border-slate-200 space-y-2.5 sm:space-y-0 sm:grid sm:grid-cols-3 sm:gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#172B45] mb-1">
                    المبلغ المستلم (ر.س)
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min="0.01"
                      max={memberYearTotals.totalRemaining}
                      step="0.01"
                      value={paidAmountInput}
                      onChange={(e) => {
                        setPaidAmountInput(e.target.value);
                        setFormError('');
                        setSubmissionKey(crypto.randomUUID());
                      }}
                      className="w-full h-11 sm:h-10 px-3 rounded-xl sm:rounded-lg border border-slate-200 bg-white text-sm font-bold tabular-nums text-left focus:outline-none focus:border-[#2878C8]"
                    />
                    <button
                      type="button"
                      onClick={autoDistributeAmount}
                      title="توزيع المبلغ المدخل تلقائياً على المستحقات غير المسددة بالترتيب"
                      className="h-11 sm:h-10 px-3 sm:px-2.5 rounded-xl sm:rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs sm:text-[11px] font-bold shrink-0 cursor-pointer transition-colors"
                    >
                      توزيع آلي
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:contents">
                  <div>
                    <label className="block text-[11px] font-bold text-[#172B45] mb-1">
                      طريقة الاستلام الفعلي
                    </label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full h-11 sm:h-10 px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-slate-200 bg-white text-xs font-semibold focus:outline-none focus:border-[#2878C8]"
                    >
                      <option value="نقدي">نقدي (كاش)</option>
                      <option value="تحويل بنكي">تحويل بنكي (خارج النظام)</option>
                      <option value="شيك">شيك</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#172B45] mb-1">
                      تاريخ السداد الفعلي
                    </label>
                    <input
                      type="date"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full h-11 sm:h-10 px-2.5 sm:px-3 rounded-xl sm:rounded-lg border border-slate-200 bg-white text-xs font-semibold tabular-nums focus:outline-none focus:border-[#2878C8]"
                    />
                  </div>
                </div>
              </div>

              {/* Allocation Rows */}
              <div className="space-y-2 sm:max-h-[280px] sm:overflow-y-auto sm:pr-0.5">
                {memberYearUnpaidDues.map((due) => {
                  const isChecked = selectedDues[due.id] !== undefined;
                  const allocVal = selectedDues[due.id] ?? 0;
                  const remAfter = Math.max(0, subtractCurrency(due.amountRemaining, allocVal));
                  const arStatus = getDueArabicStatusLabel(due);
                  return (
                    <div
                      key={due.id}
                      className={`p-3 rounded-xl border transition-colors ${
                        isChecked
                          ? 'bg-[#EAF3FC]/70 border-[#2878C8]'
                          : 'bg-white border-slate-200 hover:border-[#2878C8]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleDueRow(due)}
                        className="w-full flex items-start justify-between gap-2.5 text-right cursor-pointer"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {isChecked ? (
                            <CheckSquare className="w-5 h-5 sm:w-4 sm:h-4 text-[#2878C8] shrink-0 mt-0.5" />
                          ) : (
                            <Square className="w-5 h-5 sm:w-4 sm:h-4 text-slate-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[13px] sm:text-xs font-bold text-[#172B45]">
                              {getDueDisplayLabel(due)}
                            </div>
                            <div className="text-[11px] text-[#5A687A] tabular-nums mt-0.5 leading-relaxed">
                              المطلوب: {formatCurrency(due.amountDue)} · المسدد مسبقاً: {formatCurrency(due.amountPaid)} · {arStatus}
                            </div>
                          </div>
                        </div>
                        <div className="text-left shrink-0 tabular-nums">
                          <div className="text-[10px] text-[#5A687A]">المتبقي</div>
                          <div className="text-xs font-bold text-[#B83838]">
                            {formatCurrency(due.amountRemaining)}
                          </div>
                        </div>
                      </button>

                      {isChecked && (
                        <div className="mt-2.5 pt-2.5 border-t border-[#2878C8]/20 space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-bold text-[#123B70] shrink-0">
                              المبلغ المخصص:
                            </span>
                            <input
                              type="number"
                              min="0"
                              max={due.amountRemaining}
                              step="0.01"
                              value={allocVal}
                              onChange={(e) => updateDueAllocation(due, e.target.value)}
                              aria-label={`المبلغ المخصص لـ ${getDueDisplayLabel(due)}`}
                              className="flex-1 min-w-0 h-10 sm:h-9 px-2.5 rounded-lg border border-[#2878C8] bg-white text-sm sm:text-xs font-bold text-left tabular-nums focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => updateDueAllocation(due, String(due.amountRemaining))}
                              className="h-10 sm:h-9 px-3 sm:px-2.5 rounded-lg bg-white border border-slate-200 hover:border-[#2878C8] text-xs sm:text-[10px] font-bold text-[#123B70] shrink-0 cursor-pointer"
                            >
                              كامل
                            </button>
                          </div>
                          <div className="text-[11px] text-[#123B70] tabular-nums">
                            المتبقي من هذا البند بعد الدفعة:{' '}
                            <strong className={remAfter > 0 ? 'text-[#A6630C]' : 'text-[#127C51]'}>
                              {remAfter > 0 ? `${formatCurrency(remAfter)} (جزئي)` : '0 ر.س (مسدد بالكامل)'}
                            </strong>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Matching Summary Bar */}
              <div
                className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 tabular-nums ${
                  totalAllocatedHalalas === enteredPaymentHalalas && enteredPaymentHalalas > 0
                    ? 'bg-[#16A36A]/10 border-[#16A36A]/30 text-[#127C51]'
                    : 'bg-[#FEF7EC] border-[#E99A35]/40 text-[#8F530A]'
                }`}
              >
                <div>
                  مجموع المبالغ المخصصة: <strong>{formatCurrency(totalAllocatedAmount)}</strong> من أصل{' '}
                  <strong>{formatCurrency(enteredPaymentAmount)}</strong>
                </div>
                {totalAllocatedHalalas !== enteredPaymentHalalas && (
                  <div className="font-bold">
                    الفرق غير المتطابق: {formatCurrency(fromHalalas(enteredPaymentHalalas - totalAllocatedHalalas))}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#172B45] mb-1">
                  ملاحظات السداد (اختياري)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="أدخل أي رقم مرجعي أو ملاحظة عن السند..."
                  className="w-full h-11 sm:h-10 px-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              <div className="flex items-center justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setWizardStep(3)}
                  className="min-h-[46px] sm:min-h-[44px] px-4 rounded-xl border border-slate-200 text-[#172B45] text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>السابق</span>
                </button>
                <button
                  type="button"
                  disabled={!paymentPlanResult || !paymentPlanResult.ok}
                  onClick={() => {
                    if (paymentPlanResult?.ok) {
                      setFormError('');
                      setWizardStep(5);
                    } else {
                      setFormError(paymentPlanResult?.error ?? 'يرجى مطابقة المبالغ المخصصة مع المبلغ المدفوع.');
                    }
                  }}
                  className="flex-1 sm:flex-none min-h-[46px] sm:min-h-[44px] px-4 sm:px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 text-white text-xs sm:text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <span className="truncate">التالي: مراجعة الملخص قبل الحفظ</span>
                  <ArrowLeft className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 6 (Step 5 in stepper): Final Confirmation Summary */}
          {wizardStep === 5 && paymentPlanResult?.ok && (
            <div className="space-y-3.5 sm:space-y-4 text-xs">
              <div className="p-3.5 sm:p-4 rounded-2xl bg-[#F8FAFC] border border-[#2878C8]/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#123B70]">
                      ملخص التأكيد النهائي قبل الحفظ
                    </div>
                    <div className="text-[11px] text-[#5A687A] mt-0.5 leading-relaxed">
                      العضو: <strong>{paymentPlanResult.plan.member.name}</strong> ({paymentPlanResult.plan.member.groupName}) · السنة المالية{' '}
                      <strong className="tabular-nums">{paymentPlanResult.plan.year}</strong>
                    </div>
                  </div>
                  <StatusIndicator
                    label={paymentPlanResult.plan.status}
                    tone={paymentPlanResult.plan.status === 'مكتمل' ? 'success' : 'warning'}
                  />
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 text-center tabular-nums">
                  <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200">
                    <div className="text-[#5A687A] text-[10px] sm:text-[11px] leading-tight">
                      غير المسدد قبل
                    </div>
                    <div className="font-bold text-xs sm:text-sm text-[#172B45] mt-1">
                      {formatCurrency(paymentPlanResult.plan.totalUnpaidBeforeYear)}
                    </div>
                  </div>
                  <div className="p-2 sm:p-2.5 rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/30">
                    <div className="text-[#127C51] text-[10px] sm:text-[11px] font-bold leading-tight">
                      الدفعة الحالية
                    </div>
                    <div className="font-extrabold text-xs sm:text-sm text-[#127C51] mt-1">
                      {formatCurrency(paymentPlanResult.plan.totalAmount)}
                    </div>
                  </div>
                  <div className="p-2 sm:p-2.5 rounded-xl bg-white border border-slate-200">
                    <div className="text-[#5A687A] text-[10px] sm:text-[11px] leading-tight">
                      المتبقي بعد
                    </div>
                    <div
                      className={`font-bold text-xs sm:text-sm mt-1 ${
                        paymentPlanResult.plan.totalUnpaidAfterYear > 0
                          ? 'text-[#B83838]'
                          : 'text-[#127C51]'
                      }`}
                    >
                      {formatCurrency(paymentPlanResult.plan.totalUnpaidAfterYear)}
                    </div>
                  </div>
                </div>

                {/* Mobile Allocations Summary Cards */}
                <div className="sm:hidden rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white overflow-hidden">
                  {paymentPlanResult.plan.allocations.map((al) => (
                    <div key={al.dueId} className="p-2.5 space-y-1 tabular-nums">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#172B45]">{al.label}</span>
                        <span className="font-bold text-[#127C51]">
                          +{formatCurrency(al.allocatedAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#5A687A]">
                        <span>المتبقي قبل: {formatCurrency(al.amountRemainingBefore)}</span>
                        <span className={al.amountRemainingAfter > 0 ? 'font-bold text-[#B83838]' : 'font-semibold text-[#127C51]'}>
                          بعد: {formatCurrency(al.amountRemainingAfter)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Allocations Table */}
                <div className="hidden sm:block rounded-xl border border-slate-200 overflow-hidden bg-white">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="bg-[#F8FAFC] border-b border-slate-200 text-[#5A687A]">
                        <th className="py-2 px-3">البند المشمول بالسداد</th>
                        <th className="py-2 px-3">المتبقي قبل</th>
                        <th className="py-2 px-3">المبلغ المخصص</th>
                        <th className="py-2 px-3">المتبقي بعد</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 tabular-nums">
                      {paymentPlanResult.plan.allocations.map((al) => (
                        <tr key={al.dueId}>
                          <td className="py-2 px-3 font-bold text-[#172B45]">{al.label}</td>
                          <td className="py-2 px-3">{formatCurrency(al.amountRemainingBefore)}</td>
                          <td className="py-2 px-3 font-bold text-[#127C51]">
                            {formatCurrency(al.allocatedAmount)}
                          </td>
                          <td className="py-2 px-3 font-bold text-[#B83838]">
                            {formatCurrency(al.amountRemainingAfter)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-xl bg-white border border-slate-200/80 text-[11px] text-[#5A687A]">
                  <div>
                    طريقة الدفع: <strong className="text-[#172B45]">{paymentMethod}</strong>
                  </div>
                  <div>
                    تاريخ الاستلام: <strong className="text-[#172B45] tabular-nums">{date}</strong>
                  </div>
                  <div className="col-span-2 sm:col-span-1 truncate">
                    المسؤول: <strong className="text-[#172B45]">{currentUser.name}</strong>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-[#123B70] leading-relaxed">
                بتأكيد الحفظ، سيتم تحديث المستحقات وإنشاء سند قبض مرجعي وقيد نقدي موحد في قاعدة البيانات في عملية ذرية واحدة لا تقبل التكرار.
              </div>

              <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => setWizardStep(4)}
                  className="w-full sm:w-auto min-h-[46px] sm:min-h-[44px] px-4 rounded-xl border border-slate-200 text-[#172B45] font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>تعديل التوزيع</span>
                </button>
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={handleConfirmSavePayment}
                  className="w-full sm:w-auto min-h-[46px] sm:min-h-[44px] px-6 rounded-xl bg-[#16A36A] hover:bg-[#127C51] disabled:opacity-60 text-white text-sm font-bold cursor-pointer inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري الحفظ الذري...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>اعتماد وحفظ الدفعة</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}