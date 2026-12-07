import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  FileSpreadsheet,
  Printer,
  Filter,
  UserCheck,
  FileBarChart2,
} from 'lucide-react';
import {
  Expense,
  FundSettings,
  Group,
  MarriageAid,
  Member,
  MemberYearSubscription,
  PaymentRecord,
  Qitta,
  ReportType,
  SystemUser,
  YearConfig,
} from '../types';
import { EmptyState, LogoMark, PageHeader } from '../components/ui/SharedUI';
import {
  ARABIC_MONTHS,
  addCurrency,
  computeMemberYearTotals,
  formatCurrency,
  fromHalalas,
  getDefaultActiveYear,
  getTodayArabicDate,
  getTodayIsoDate,
  isEffectivePayment,
  isEligibleForFund,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  subtractCurrency,
  sumEffectivePayments,
  toHalalas,
} from '../utils/formatters';
import {
  computeQittaFinancialSummary,
  computeQittaParticipantStatus,
  normalizeQittaStatus,
} from '../utils/qittat';
import {
  GeneratedExportFile,
  downloadReportExcel,
  downloadReportPdfFromElement,
  triggerBlobDownload,
} from '../utils/exportReports';
import {
  ExportFormat,
  ExportProcessState,
  ExportWizardModal,
  PdfOrientation,
  getDefaultFieldIds,
} from '../components/reports/ExportWizardModal';
import {
  ReportExportDataset,
  TailoredPdfDocument,
  buildDynamicExcelPayload,
} from '../components/reports/TailoredExportDocument';

const REPORT_OPTIONS: { id: ReportType; label: string }[] = [
  { id: 'comprehensive', label: 'التقرير المالي الشامل للصندوق' },
  { id: 'members', label: 'تقرير الأعضاء' },
  { id: 'member-statement', label: 'كشف حساب عضو محدد' },
  { id: 'groups', label: 'تقرير المجموعات' },
  { id: 'annual-subs', label: 'تقرير الاشتراكات السنوية' },
  { id: 'monthly-subs', label: 'تقرير الاشتراكات الشهرية' },
  { id: 'payments', label: 'تقرير المدفوعات' },
  { id: 'overdue', label: 'تقرير المتأخرات' },
  { id: 'expenses', label: 'تقرير المصروفات' },
  { id: 'qittat', label: 'تقرير القطات' },
  { id: 'marriage-aid', label: 'تقرير مساعدات الزواج' },
];

export function ReportsPage({
  members,
  groups,
  yearConfigs,
  subscriptions,
  payments,
  expenses,
  qittat,
  marriageAids,
  settings,
  currentUser,
  onNotify,
}: {
  members: Member[];
  groups: Group[];
  yearConfigs: YearConfig[];
  subscriptions: MemberYearSubscription[];
  payments: PaymentRecord[];
  expenses: Expense[];
  qittat: Qitta[];
  marriageAids: MarriageAid[];
  settings: FundSettings;
  currentUser: SystemUser;
  onNotify: (msg: string) => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';

  const visibleReportOptions = useMemo(() => {
    if (!isGroupLeader) return REPORT_OPTIONS;
    // Group leader sees member/group/subscription/payment/overdue reports only, no fund-wide expenses/qittat/marriage-aid
    return REPORT_OPTIONS.filter((o) =>
      [
        'comprehensive',
        'members',
        'member-statement',
        'groups',
        'annual-subs',
        'monthly-subs',
        'payments',
        'overdue',
      ].includes(o.id)
    );
  }, [isGroupLeader]);

  const [reportType, setReportType] = useState<ReportType>('comprehensive');
  const [selectedYear, setSelectedYear] = useState<number | 'all'>(() =>
    getDefaultActiveYear(yearConfigs)
  );
  const hasPickedYearRef = useRef(false);
  useEffect(() => {
    if (!hasPickedYearRef.current && yearConfigs.length > 0) {
      setSelectedYear(getDefaultActiveYear(yearConfigs));
    }
  }, [yearConfigs]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>(
    isGroupLeader && currentUser.groupId ? currentUser.groupId : 'all'
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [operationType, setOperationType] = useState<
    'all' | 'subscriptions' | 'expenses' | 'qittat' | 'marriage-aid'
  >('all');
  const [fromDate, setFromDate] = useState('2026-01-01');
  const [toDate, setToDate] = useState(getTodayIsoDate());

  // Guided Export Wizard State
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportStep, setExportStep] = useState<1 | 2 | 3 | 4>(1);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf');
  const [pdfOrientation, setPdfOrientation] = useState<PdfOrientation>('portrait');
  const [selectedFieldIds, setSelectedFieldIds] = useState<string[]>(() =>
    getDefaultFieldIds('comprehensive', isGroupLeader)
  );
  const [exportProcessState, setExportProcessState] = useState<ExportProcessState>('idle');
  const [exportErrorMsg, setExportErrorMsg] = useState('');
  const [generatedFile, setGeneratedFile] = useState<GeneratedExportFile | null>(null);

  const reportDocRef = useRef<HTMLDivElement>(null);
  const pdfExportRef = useRef<HTMLDivElement>(null);

  const handleSelectReportType = (nextType: ReportType) => {
    setReportType(nextType);
    setSelectedFieldIds(getDefaultFieldIds(nextType, isGroupLeader));
  };

  useEffect(() => {
    if (isGroupLeader) {
      setSelectedGroupId(currentUser.groupId || '__unassigned__');
      setSelectedMemberId('all');
    }
  }, [isGroupLeader, currentUser.groupId]);

  const effectiveGroupId = isGroupLeader
    ? currentUser.groupId || '__unassigned__'
    : selectedGroupId;

  const activeReportLabel =
    visibleReportOptions.find((r) => r.id === reportType)?.label ?? 'التقرير المالي';

  const activeConfig = useMemo(() => {
    if (selectedYear === 'all') return yearConfigs[0];
    return yearConfigs.find((y) => y.year === selectedYear) ?? yearConfigs[0];
  }, [selectedYear, yearConfigs]);

  const scopedGroups = useMemo(() => {
    if (effectiveGroupId === 'all') return groups;
    return groups.filter((g) => g.id === effectiveGroupId);
  }, [groups, effectiveGroupId]);

  const scopedMembers = useMemo(() => {
    return members.filter((m) => {
      const matchGrp = effectiveGroupId === 'all' || m.groupId === effectiveGroupId;
      const matchMem = selectedMemberId === 'all' || m.id === selectedMemberId;
      const matchStatus = statusFilter === 'all' || m.subscriptionStatus === statusFilter;
      const matchAge = isEligibleForFund(m.birthDate); // Only 15+ years for fund
      return matchGrp && matchMem && matchStatus && matchAge;
    });
  }, [members, effectiveGroupId, selectedMemberId, statusFilter]);

  const memberIdsInScope = useMemo(() => {
    return new Set(
      scopedMembers
        .map((m) => m.id)
    );
  }, [scopedMembers]);

  const inDateRange = (dateStr: string) => {
    if (!dateStr || dateStr === '—') return true;
    const afterFrom = !fromDate || dateStr >= fromDate;
    const beforeTo = !toDate || dateStr <= toDate;
    return afterFrom && beforeTo;
  };

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      const matchScope = memberIdsInScope.has(p.memberId);
      const matchYear = selectedYear === 'all' || p.year === selectedYear;
      const matchDate = inDateRange(p.date);
      if (statusFilter === 'معكوس') {
        return matchScope && matchYear && matchDate && (p.isReversed || p.entryType === 'reversal' || p.status === 'معكوس');
      }
      if (!isEffectivePayment(p)) return false;
      const matchStatus =
        statusFilter === 'all' ||
        p.status === statusFilter ||
        (statusFilter === 'مسدد' && p.status === 'مكتمل') ||
        (statusFilter === 'مسدد جزئياً' && p.status === 'مدفوع جزئياً');
      return matchScope && matchYear && matchDate && matchStatus;
    });
  }, [payments, memberIdsInScope, selectedYear, fromDate, toDate, statusFilter]);

  const filteredExpenses = useMemo(() => {
    if (isGroupLeader) return [];
    return expenses.filter((e) => {
      const matchYear = selectedYear === 'all' || e.year === selectedYear;
      const matchDate = inDateRange(e.date);
      return matchYear && matchDate;
    });
  }, [expenses, isGroupLeader, selectedYear, fromDate, toDate]);

  const filteredQittat = useMemo(() => {
    if (isGroupLeader) return [];
    return qittat.filter((q) => {
      const matchDate = inDateRange(q.billDate || q.createdAt);
      const matchMember =
        selectedMemberId === 'all' ||
        q.participants.some((pt) => pt.memberId === selectedMemberId);
      const normalized = normalizeQittaStatus(q.status);
      const matchStatus = statusFilter === 'all' || normalized === statusFilter || q.status === statusFilter;
      return matchDate && matchMember && matchStatus;
    });
  }, [qittat, isGroupLeader, fromDate, toDate, selectedMemberId, statusFilter]);

  const filteredMarriageAids = useMemo(() => {
    if (isGroupLeader) return [];
    return marriageAids.filter((a) => {
      const matchScope = memberIdsInScope.has(a.memberId);
      const matchDate = inDateRange(a.dueDate);
      const matchStatus = statusFilter === 'all' || a.status === statusFilter;
      return matchScope && matchDate && matchStatus;
    });
  }, [marriageAids, isGroupLeader, memberIdsInScope, fromDate, toDate, statusFilter]);

  // Member-year subscription breakdown rows (respecting 'all' or specific year + member/group filter)
  const memberSubRows = useMemo(() => {
    const targetConfigs =
      selectedYear === 'all'
        ? yearConfigs
        : yearConfigs.filter((y) => y.year === selectedYear);

    const rows: {
      member: Member;
      year: number;
      config: YearConfig;
      sub: MemberYearSubscription | undefined;
      totals: ReturnType<typeof computeMemberYearTotals>;
    }[] = [];

    scopedMembers.forEach((m) => {
      targetConfigs.forEach((cfg) => {
        const sub = subscriptions.find((s) => s.memberId === m.id && s.year === cfg.year);
        if (!sub && selectedYear === 'all') return;
        const totals = computeMemberYearTotals(sub, cfg);
        rows.push({ member: m, year: cfg.year, config: cfg, sub, totals });
      });
    });

    return rows;
  }, [scopedMembers, yearConfigs, selectedYear, subscriptions]);

  const overdueSubRows = useMemo(
    () => memberSubRows.filter((r) => isSubscriptionRowOverdue(r.sub, r.totals, r.year, yearConfigs)),
    [memberSubRows, yearConfigs]
  );

  // Real financial KPIs
  const totalCollectedPayments = useMemo(
    () => sumEffectivePayments(filteredPayments),
    [filteredPayments]
  );
  const totalExpensesVal = useMemo(
    () => addCurrency(...filteredExpenses.map((e) => e.amount)),
    [filteredExpenses]
  );
  const totalOverdueRemaining = useMemo(
    () => addCurrency(...overdueSubRows.map((r) => r.totals.remaining)),
    [overdueSubRows]
  );
  const totalQittatCollected = useMemo(
    () =>
      addCurrency(
        ...filteredQittat
          .filter((q) => normalizeQittaStatus(q.status) !== 'ملغاة')
          .map((q) => computeQittaFinancialSummary(q).collectedAmount)
      ),
    [filteredQittat]
  );
  const totalMarriageDisbursed = useMemo(
    () =>
      addCurrency(
        ...filteredMarriageAids
          .filter((a) => a.status === 'تم الصرف')
          .map((a) => a.amount)
      ),
    [filteredMarriageAids]
  );
  const netFundBalance = subtractCurrency(totalCollectedPayments, totalExpensesVal);

  // Individual member statement target (defaults to selectedMemberId or first scoped member)
  const statementMember = useMemo(() => {
    if (selectedMemberId !== 'all') {
      return members.find((m) => m.id === selectedMemberId) ?? null;
    }
    return scopedMembers[0] ?? null;
  }, [selectedMemberId, members, scopedMembers]);

  const statementData = useMemo(() => {
    if (!statementMember) return null;
    const memSubs = yearConfigs
      .filter((cfg) => selectedYear === 'all' || cfg.year === selectedYear)
      .map((cfg) => {
        const sub = subscriptions.find(
          (s) => s.memberId === statementMember.id && s.year === cfg.year
        );
        return sub ? { cfg, sub, totals: computeMemberYearTotals(sub, cfg) } : null;
      })
      .filter(Boolean) as {
      cfg: YearConfig;
      sub: MemberYearSubscription;
      totals: ReturnType<typeof computeMemberYearTotals>;
    }[];

    const memPayments = payments.filter(
      (p) =>
        p.memberId === statementMember.id &&
        (selectedYear === 'all' || p.year === selectedYear) &&
        inDateRange(p.date)
    );
    const memQittat = isGroupLeader
      ? []
      : qittat
          .map((q) => {
            const pt = q.participants.find((p) => p.memberId === statementMember.id);
            return pt ? { qitta: q, participant: pt } : null;
          })
          .filter(Boolean) as { qitta: Qitta; participant: Qitta['participants'][number] }[];

    const memMarriageAids = isGroupLeader
      ? []
      : marriageAids.filter((a) => a.memberId === statementMember.id);

    const activeStatementSubs = memSubs.filter(
      (s) =>
        selectedYear !== 'all' ||
        !isFutureScheduledYear(s.cfg.year, yearConfigs) ||
        toHalalas(s.totals.totalPaid) > 0 ||
        isSubscriptionRowOverdue(s.sub, s.totals, s.cfg.year, yearConfigs)
    );
    const totalDue = addCurrency(...activeStatementSubs.map((s) => s.totals.totalDue));
    const totalPaid = addCurrency(...memSubs.map((s) => s.totals.totalPaid));
    const totalRemaining = addCurrency(
      ...activeStatementSubs.map((s) => s.totals.remaining)
    );

    return {
      memSubs,
      memPayments,
      memQittat,
      memMarriageAids,
      totalDue,
      totalPaid,
      totalRemaining,
    };
  }, [
    statementMember,
    yearConfigs,
    selectedYear,
    subscriptions,
    payments,
    qittat,
    marriageAids,
    isGroupLeader,
    fromDate,
    toDate,
  ]);


  const activeGroupLabel =
    effectiveGroupId === 'all'
      ? 'جميع المجموعات'
      : groups.find((g) => g.id === effectiveGroupId)?.name ?? 'مجموعة محددة';

  const activeMemberLabel =
    selectedMemberId === 'all'
      ? 'جميع الأعضاء'
      : members.find((m) => m.id === selectedMemberId)?.name ?? 'عضو محدد';

  const scopedRecordsCount = useMemo(() => {
    if (reportType === 'comprehensive') {
      return isGroupLeader ? 2 : 6;
    }
    if (reportType === 'groups') return scopedGroups.length;
    if (reportType === 'members' || reportType === 'annual-subs') return memberSubRows.length;
    if (reportType === 'overdue') return overdueSubRows.length;
    if (reportType === 'monthly-subs') return activeConfig?.monthsCount ?? 12;
    if (reportType === 'payments') return filteredPayments.length;
    if (reportType === 'expenses') return filteredExpenses.length;
    if (reportType === 'qittat') return filteredQittat.length;
    if (reportType === 'marriage-aid') return filteredMarriageAids.length;
    if (reportType === 'member-statement' && statementData) {
      return (
        statementData.memSubs.length +
        statementData.memPayments.length +
        statementData.memQittat.length +
        statementData.memMarriageAids.length
      );
    }
    return 0;
  }, [
    reportType,
    isGroupLeader,
    scopedGroups.length,
    memberSubRows.length,
    overdueSubRows.length,
    activeConfig,
    filteredPayments.length,
    filteredExpenses.length,
    filteredQittat.length,
    filteredMarriageAids.length,
    statementData,
  ]);

  const exportDataset: ReportExportDataset = {
    reportType,
    activeReportLabel,
    selectedYear,
    fromDate,
    toDate,
    groupLabel: activeGroupLabel,
    memberLabel: activeMemberLabel,
    statusFilter,
    isGroupLeader,
    settings,
    currentUser,
    selectedFieldIds,
    activeConfig,
    yearConfigs,
    scopedGroups,
    scopedMembers,
    allMembers: members,
    subscriptions,
    memberSubRows,
    overdueSubRows,
    filteredPayments,
    filteredExpenses,
    filteredQittat,
    filteredMarriageAids,
    totalCollectedPayments,
    totalExpensesVal,
    totalOverdueRemaining,
    totalQittatCollected,
    totalMarriageDisbursed,
    netFundBalance,
    statementMember,
    statementData,
  };

  const openExportWizard = (initialFormat: ExportFormat) => {
    setExportFormat(initialFormat);
    setExportStep(1);
    setExportProcessState('idle');
    setExportErrorMsg('');
    setGeneratedFile(null);
    setExportModalOpen(true);
  };

  const handleConfirmWizardExport = async () => {
    if (exportProcessState === 'loading') return;
    if (selectedFieldIds.length === 0) {
      setExportProcessState('error');
      setExportErrorMsg('يرجى تحديد قسم أو حقل واحد على الأقل للتصدير.');
      return;
    }

    setExportProcessState('loading');
    setExportErrorMsg('');

    // Give UI a brief tick to render loading state smoothly on mobile WebViews
    await new Promise((resolve) => setTimeout(resolve, 120));

    try {
      if (exportFormat === 'excel') {
        const payload = buildDynamicExcelPayload(exportDataset);
        const file = downloadReportExcel(payload);
        setGeneratedFile(file);
        setExportProcessState('success');
        onNotify(`تم تجهيز ملف Excel لـ "${activeReportLabel}" بنجاح.`);
      } else {
        if (!pdfExportRef.current) {
          throw new Error('تعذر تهيئة قالب ملف PDF');
        }
        const yearLabel = selectedYear === 'all' ? 'جميع-السنوات' : String(selectedYear);
        const file = await downloadReportPdfFromElement(
          pdfExportRef.current,
          `تقرير-${reportType}-${yearLabel}`,
          {
            title: `${settings.fundName} – ${settings.subName}`,
            subtitle: activeReportLabel,
            dateLabel: getTodayArabicDate(),
            orientation: pdfOrientation,
          }
        );
        setGeneratedFile(file);
        setExportProcessState('success');
        onNotify(`تم تجهيز ملف PDF لـ "${activeReportLabel}" بنجاح.`);
      }
    } catch (err) {
      setExportProcessState('error');
      setExportErrorMsg(
        err instanceof Error && err.message
          ? `فشلت عملية إنشاء الملف: ${err.message}`
          : 'تعذر إنشاء الملف المطلوب، يرجى المحاولة مرة أخرى أو استخدام خيار الطباعة.'
      );
    }
  };

  const handleRedownloadFile = () => {
    if (!generatedFile) return;
    triggerBlobDownload(generatedFile.blob, generatedFile.filename);
    onNotify('تم إعادة تنزيل الملف.');
  };

  const handleShareGeneratedFile = async (): Promise<string | null> => {
    if (!generatedFile) return null;
    try {
      const fileObj = new File([generatedFile.blob], generatedFile.filename, {
        type: generatedFile.mimeType,
      });
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [fileObj] })
      ) {
        await navigator.share({
          title: activeReportLabel,
          text: `${settings.fundName} – ${settings.subName}`,
          files: [fileObj],
        });
        return null;
      }
      return 'المشاركة المباشرة للملفات غير مدعومة في هذا المتصفح، يمكنك استخدام زر «حفظ / تنزيل الملف» ومشاركته من جهازك.';
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null;
      return 'تعذرت المشاركة المباشرة، يمكنك حفظ الملف ومشاركته يدوياً.';
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="no-print">
        <PageHeader
          title="التقارير والكشوفات"
          description="إصدار ومعاينة وتصدير التقارير المالية والإدارية التفصيلية لصندوق الإشراف بصيغ Excel وPDF."
          action={
            <div className="grid grid-cols-1 min-[360px]:grid-cols-3 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => openExportWizard('pdf')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-[#123B70] hover:bg-[#0e2e58] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span className="truncate">تصدير PDF</span>
              </button>
              <button
                type="button"
                onClick={() => openExportWizard('excel')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-[#127C51] hover:bg-[#0f6441] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 shrink-0" />
                <span className="truncate">تصدير Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onNotify('جاري فتح نافذة الطباعة...');
                  window.print();
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 sm:px-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4 text-[#2878C8] shrink-0" />
                <span className="truncate">طباعة</span>
              </button>
            </div>
          }
        />
      </div>

      {/* Report Types & Filters Panel */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4 no-print">
        <div className="flex items-center gap-2 text-sm font-bold text-[#123B70]">
          <Filter className="w-4 h-4 text-[#2878C8]" />
          <span>إعدادات التقرير ومعايير التصفية</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {visibleReportOptions.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectReportType(opt.id)}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border ${
                reportType === opt.id
                  ? 'bg-[#2878C8] text-white border-[#2878C8]'
                  : 'bg-[#F8FAFC] text-[#172B45] border-slate-200 hover:border-[#2878C8]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">السنة المالية</label>
            <select
              value={selectedYear}
              onChange={(e) => {
                hasPickedYearRef.current = true;
                setSelectedYear(e.target.value === 'all' ? 'all' : Number(e.target.value));
              }}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع السنوات</option>
              {yearConfigs.map((y) => (
                <option key={y.year} value={y.year}>
                  {y.year}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">المجموعة</label>
            <select
              value={effectiveGroupId}
              disabled={isGroupLeader}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm font-medium disabled:opacity-70 focus:outline-none focus:border-[#2878C8]"
            >
              {!isGroupLeader && <option value="all">جميع المجموعات</option>}
              {groups
                .filter((g) => !isGroupLeader || g.id === currentUser.groupId)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">العضو</label>
            <select
              value={selectedMemberId}
              onChange={(e) => setSelectedMemberId(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع الأعضاء</option>
              {members
                .filter((m) => effectiveGroupId === 'all' || m.groupId === effectiveGroupId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">الحالة</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع الحالات</option>
              <option value="مسدد">مسدد / مكتمل</option>
              <option value="مسدد جزئياً">مسدد جزئياً</option>
              <option value="متأخر">متأخر</option>
              {!isGroupLeader && <option value="تم الصرف">تم الصرف (معونة)</option>}
              {!isGroupLeader && <option value="مستحقة">مستحقة (معونة)</option>}
            </select>
          </div>

          {!isGroupLeader && (
            <div>
              <label className="block text-[11px] font-bold text-[#5A687A] mb-1">نوع العملية</label>
              <select
                value={operationType}
                onChange={(e) =>
                  setOperationType(
                    e.target.value as
                      | 'all'
                      | 'subscriptions'
                      | 'expenses'
                      | 'qittat'
                      | 'marriage-aid'
                  )
                }
                className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm font-medium focus:outline-none focus:border-[#2878C8]"
              >
                <option value="all">كافة العمليات</option>
                <option value="subscriptions">الاشتراكات</option>
                <option value="expenses">المصروفات</option>
                <option value="qittat">القطات</option>
                <option value="marriage-aid">معونة الزواج</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">من تاريخ</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#5A687A] mb-1">إلى تاريخ</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
            />
          </div>
        </div>
      </div>

      {/* Formal Report Preview Document */}
      <div
        ref={reportDocRef}
        className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-8 shadow-[0_2px_10px_rgba(18,59,112,0.05)] print-only-area space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b-2 border-[#123B70]/15">
          <div className="flex items-center gap-3.5">
            <LogoMark size={48} />
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-extrabold text-[#123B70]">
                {settings.fundName} – {settings.subName}
              </div>
              <div className="text-sm font-bold text-[#2878C8] mt-0.5">{activeReportLabel}</div>
            </div>
          </div>

          <div className="text-xs text-[#5A687A] sm:text-left space-y-1">
            <div>
              السنة المالية:{' '}
              <strong className="text-[#172B45] tabular-nums">
                {selectedYear === 'all' ? 'جميع السنوات' : selectedYear}
              </strong>
            </div>
            <div>
              الفترة:{' '}
              <span className="tabular-nums text-[#172B45]">
                {fromDate} إلى {toDate}
              </span>
            </div>
            <div>تاريخ الإصدار: {getTodayArabicDate()}</div>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex flex-col justify-between">
            <div className="text-xs text-[#5A687A]">إجمالي الأعضاء المشمولين</div>
            <div className="text-base sm:text-lg font-bold text-[#123B70] mt-1 tabular-nums">
              {scopedMembers.length} عضو
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex flex-col justify-between">
            <div className="text-xs text-[#5A687A]">إجمالي التحصيل</div>
            <div className="text-base sm:text-lg font-bold text-[#127C51] mt-1 tabular-nums">
              {formatCurrency(totalCollectedPayments, settings.currency)}
            </div>
          </div>
          {isGroupLeader ? (
            <>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex flex-col justify-between">
                <div className="text-xs text-[#5A687A]">المبالغ المتبقية للمجموعة</div>
                <div className="text-base sm:text-lg font-bold text-[#B83838] mt-1 tabular-nums">
                  {formatCurrency(totalOverdueRemaining, settings.currency)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex flex-col justify-between">
                <div className="text-xs text-[#123B70]">الأعضاء المتأخرون</div>
                <div className="text-base sm:text-lg font-bold text-[#123B70] mt-1 tabular-nums">
                  {scopedMembers.filter((m) => m.subscriptionStatus !== 'مسدد').length} عضو
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex flex-col justify-between">
                <div className="text-xs text-[#5A687A]">إجمالي المصروفات</div>
                <div className="text-base sm:text-lg font-bold text-[#B83838] mt-1 tabular-nums">
                  {formatCurrency(totalExpensesVal, settings.currency)}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex flex-col justify-between">
                <div className="text-xs text-[#123B70]">صافي رصيد الصندوق</div>
                <div className="text-base sm:text-lg font-bold text-[#123B70] mt-1 tabular-nums">
                  {formatCurrency(netFundBalance, settings.currency)}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Mobile Cards Preview (Phone-friendly view without tiny horizontal tables) */}
        <div className="md:hidden no-print space-y-3">
          {reportType === 'comprehensive' && (
            <div className="space-y-2.5">
              {(operationType === 'all' || operationType === 'subscriptions') && (
                <>
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172B45]">إيرادات الاشتراكات والتأسيس</div>
                      <div className="text-[11px] text-[#5A687A]">{filteredPayments.length} عملية سداد</div>
                    </div>
                    <div className="text-sm font-bold text-[#127C51] tabular-nums shrink-0">
                      {formatCurrency(totalCollectedPayments, settings.currency)}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#172B45]">الاشتراكات المتأخرة قيد التحصيل</div>
                      <div className="text-[11px] text-[#5A687A]">{overdueSubRows.length} سجل سنة</div>
                    </div>
                    <div className="text-sm font-bold text-[#A6630C] tabular-nums shrink-0">
                      {formatCurrency(totalOverdueRemaining, settings.currency)}
                    </div>
                  </div>
                </>
              )}
              {!isGroupLeader && (operationType === 'all' || operationType === 'qittat') && (
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172B45]">متحصلات القطات المشتركة</div>
                    <div className="text-[11px] text-[#5A687A]">{filteredQittat.length} قطات</div>
                  </div>
                  <div className="text-sm font-bold text-[#2878C8] tabular-nums shrink-0">
                    {formatCurrency(totalQittatCollected, settings.currency)}
                  </div>
                </div>
              )}
              {!isGroupLeader && (operationType === 'all' || operationType === 'expenses') && (
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172B45]">المصروفات التشغيلية والإدارية</div>
                    <div className="text-[11px] text-[#5A687A]">{filteredExpenses.length} سندات صرف</div>
                  </div>
                  <div className="text-sm font-bold text-[#B83838] tabular-nums shrink-0">
                    {formatCurrency(totalExpensesVal, settings.currency)}
                  </div>
                </div>
              )}
              {!isGroupLeader && (operationType === 'all' || operationType === 'marriage-aid') && (
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#172B45]">معونات الزواج المصروفة</div>
                    <div className="text-[11px] text-[#5A687A]">بند مستقل</div>
                  </div>
                  <div className="text-sm font-bold text-[#123B70] tabular-nums shrink-0">
                    {formatCurrency(totalMarriageDisbursed, settings.currency)}
                  </div>
                </div>
              )}
            </div>
          )}

          {reportType === 'groups' && (
            scopedGroups.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد مجموعات" description="لم يتم العثور على مجموعات مطابقة للفلاتر." />
            ) : (
              scopedGroups.map((g) => {
                const gMembers = members.filter((m) => m.groupId === g.id);
                const gSubRows = memberSubRows.filter((r) => r.member.groupId === g.id);
                const due = addCurrency(...gSubRows.map((r) => r.totals.totalDue));
                const paid = addCurrency(...gSubRows.map((r) => r.totals.totalPaid));
                const rem = addCurrency(...gSubRows.map((r) => r.totals.remaining));
                return (
                  <div key={g.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold text-[#172B45] truncate">{g.name}</div>
                      <span className="text-xs font-semibold text-[#123B70] tabular-nums shrink-0">{gMembers.length} عضو</span>
                    </div>
                    <div className="text-xs text-[#5A687A]">رئيس المجموعة: {g.leaderName}</div>
                    <div className="grid grid-cols-3 gap-2 pt-1 text-center text-[11px] tabular-nums">
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المستحق</div>
                        <div className="font-bold text-[#2878C8] mt-0.5">{formatCurrency(due, settings.currency)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المسدد</div>
                        <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(paid, settings.currency)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المتبقي</div>
                        <div className="font-bold text-[#B83838] mt-0.5">{formatCurrency(rem, settings.currency)}</div>
                      </div>
                    </div>
                  </div>
                );
              })
            )
          )}

          {(reportType === 'members' || reportType === 'annual-subs' || reportType === 'overdue') && (
            (reportType === 'overdue' ? overdueSubRows : memberSubRows).length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد سجلات مطابقة" description="عدّل معايير التصفية لعرض السجلات." />
            ) : (
              (reportType === 'overdue' ? overdueSubRows : memberSubRows).map((r) => {
                const isFutureUntouched =
                  isFutureScheduledYear(r.year, yearConfigs) &&
                  toHalalas(r.totals.totalPaid) === 0 &&
                  !isSubscriptionRowOverdue(r.sub, r.totals, r.year, yearConfigs);
                const rowStatus =
                  toHalalas(r.totals.remaining) === 0
                    ? 'مسدد'
                    : isFutureUntouched
                      ? 'قادم'
                      : toHalalas(r.totals.totalPaid) > 0
                        ? 'مسدد جزئياً'
                        : 'متأخر';
                return (
                  <div key={`${r.member.id}-${r.year}`} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#172B45] truncate">{r.member.name}</div>
                        <div className="text-xs text-[#5A687A] truncate">{r.member.groupName} · <span className="tabular-nums">{r.year}</span></div>
                      </div>
                      <span className="text-xs font-bold px-2 py-1 rounded-lg bg-white border border-slate-200 text-[#123B70] shrink-0">{rowStatus}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums">
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المستحق</div>
                        <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(r.totals.totalDue, settings.currency)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المسدد</div>
                        <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(r.totals.totalPaid, settings.currency)}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-white border border-slate-200/60">
                        <div className="text-[#5A687A]">المتبقي</div>
                        <div className="font-bold text-[#B83838] mt-0.5">{formatCurrency(r.totals.remaining, settings.currency)}</div>
                      </div>
                    </div>
                  </div>
                );
              })
            )
          )}

          {reportType === 'monthly-subs' && activeConfig && (
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2.5">
              {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((month, idx) => {
                const paidCnt = scopedMembers.filter((m) => {
                  const sub = subscriptions.find((s) => s.memberId === m.id && s.year === activeConfig.year);
                  return sub?.months[idx] === 'paid';
                }).length;
                const totalCnt = scopedMembers.length;
                const pct = totalCnt > 0 ? Math.round((paidCnt / totalCnt) * 100) : 0;
                return (
                  <div key={month} className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5 tabular-nums">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#172B45]">{month}</span>
                      <span className="text-xs font-bold text-[#123B70]">{pct}%</span>
                    </div>
                    <div className="text-[11px] text-[#5A687A]">
                      مسدد: <strong className="text-[#127C51]">{paidCnt}</strong> · متبقي: <strong className="text-[#B83838]">{totalCnt - paidCnt}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {reportType === 'payments' && (
            filteredPayments.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد مدفوعات مطابقة" description="عدّل معايير التصفية لعرض المدفوعات." />
            ) : (
              filteredPayments.map((p) => (
                <div key={p.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#172B45] truncate">{p.memberName}</span>
                    <span className="text-xs font-bold text-[#127C51] tabular-nums shrink-0">{formatCurrency(p.amount, settings.currency)}</span>
                  </div>
                  <div className="text-xs text-[#5A687A] tabular-nums">
                    {p.paymentMethod} · سنة {p.year} · {p.date} · {p.status}
                  </div>
                </div>
              ))
            )
          )}

          {reportType === 'expenses' && !isGroupLeader && (
            filteredExpenses.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد مصروفات مطابقة" description="عدّل معايير التصفية لعرض المصروفات." />
            ) : (
              filteredExpenses.map((e) => (
                <div key={e.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#172B45] truncate">{e.title}</span>
                    <span className="text-xs font-bold text-[#B83838] tabular-nums shrink-0">{formatCurrency(e.amount, settings.currency)}</span>
                  </div>
                  <div className="text-xs text-[#5A687A] tabular-nums">
                    {e.operationNumber} · {e.category} · {e.date}
                  </div>
                </div>
              ))
            )
          )}

          {reportType === 'qittat' && !isGroupLeader && (
            filteredQittat.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد قطات مطابقة" description="عدّل معايير التصفية لعرض القطات." />
            ) : (
              filteredQittat.map((q) => {
                const summary = computeQittaFinancialSummary(q);
                const statusLabel = normalizeQittaStatus(q.status);
                return (
                  <div key={q.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[#172B45] truncate">{q.name}</span>
                      <span className="text-xs font-bold text-[#127C51] tabular-nums shrink-0">{formatCurrency(summary.collectedAmount, settings.currency)}</span>
                    </div>
                    <div className="text-xs text-[#5A687A] tabular-nums">
                      المطلوب: {formatCurrency(q.totalAmount, settings.currency)} · {statusLabel}
                    </div>
                  </div>
                );
              })
            )
          )}

          {reportType === 'marriage-aid' && !isGroupLeader && (
            filteredMarriageAids.length === 0 ? (
              <EmptyState icon={FileBarChart2} title="لا توجد معونات مطابقة" description="عدّل معايير التصفية لعرض سجلات معونة الزواج." />
            ) : (
              filteredMarriageAids.map((a) => (
                <div key={a.id} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#172B45] truncate">{a.memberName}</span>
                    <span className="text-xs font-bold text-[#123B70] tabular-nums shrink-0">{formatCurrency(a.amount, settings.currency)}</span>
                  </div>
                  <div className="text-xs text-[#5A687A] tabular-nums">
                    الاستحقاق: {a.dueDate} · {a.status}
                  </div>
                </div>
              ))
            )
          )}

          {reportType === 'member-statement' && statementMember && statementData && (
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-[#EAF3FC]/70 border border-[#4A90D9]/30 space-y-1.5">
                <div className="text-sm font-bold text-[#123B70]">كشف حساب: {statementMember.name}</div>
                <div className="text-xs text-[#5A687A]">الهوية: {statementMember.nationalId} · {statementMember.groupName}</div>
                <div className="flex flex-wrap gap-3 text-xs tabular-nums pt-1">
                  <span>المستحق: <strong>{formatCurrency(statementData.totalDue)}</strong></span>
                  <span className="text-[#127C51]">المسدد: <strong>{formatCurrency(statementData.totalPaid)}</strong></span>
                  <span className="text-[#B83838]">المتبقي: <strong>{formatCurrency(statementData.totalRemaining)}</strong></span>
                </div>
              </div>
              {statementData.memSubs.map((s) => (
                <div key={`m-sub-${s.cfg.year}`} className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs tabular-nums">
                  <div>
                    <div className="font-bold text-[#123B70]">اشتراك سنة {s.cfg.year}</div>
                    <div className="text-[#5A687A]">المطلوب: {formatCurrency(s.totals.totalDue, settings.currency)}</div>
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-[#127C51]">سدد: {formatCurrency(s.totals.totalPaid, settings.currency)}</div>
                    <div className="font-bold text-[#B83838]">متبقي: {formatCurrency(s.totals.remaining, settings.currency)}</div>
                  </div>
                </div>
              ))}
              {statementData.memPayments.map((p) => (
                <div key={`m-pay-${p.id}`} className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 flex items-center justify-between gap-2 text-xs tabular-nums">
                  <div>
                    <div className="font-bold text-[#172B45]">سند سداد — {p.paymentMethod}</div>
                    <div className="text-[#5A687A]">{p.date} · سنة {p.year}</div>
                  </div>
                  <div className="font-bold text-[#127C51]">{formatCurrency(p.amount, settings.currency)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="hidden md:block print:block overflow-x-auto">
          {reportType === 'comprehensive' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4 rounded-tr-lg">البند المالي</th>
                  <th className="py-3 px-4">الوصف</th>
                  <th className="py-3 px-4">القيمة</th>
                  <th className="py-3 px-4 rounded-tl-lg">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {(operationType === 'all' || operationType === 'subscriptions') && (
                  <>
                    <tr>
                      <td className="py-3 px-4 font-bold">إيرادات الاشتراكات والتأسيس</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">
                        مجموع تحصيل الرسوم السنوية والشهرية ({filteredPayments.length} عملية سداد)
                      </td>
                      <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                        {formatCurrency(totalCollectedPayments, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs">إيراد</td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 font-bold">الاشتراكات المتأخرة قيد التحصيل</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">
                        رصيد المستحقات المتبقية فعلياً ({overdueSubRows.length} سجل سنة)
                      </td>
                      <td className="py-3 px-4 font-bold text-[#C67B1B] tabular-nums">
                        {formatCurrency(totalOverdueRemaining, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs">مستحق</td>
                    </tr>
                  </>
                )}

                {!isGroupLeader && (operationType === 'all' || operationType === 'qittat') && (
                  <tr>
                    <td className="py-3 px-4 font-bold">متحصلات القطات المشتركة (حساب مستقل)</td>
                    <td className="py-3 px-4 text-xs text-[#5A687A]">
                      إجمالي المحصل في القطات النشطة/المكتملة ({filteredQittat.filter((q) => normalizeQittaStatus(q.status) !== 'ملغاة').length} قطات — لا تدخل في رصيد الصندوق)
                    </td>
                    <td className="py-3 px-4 font-bold text-[#2878C8] tabular-nums">
                      {formatCurrency(totalQittatCollected, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs">تشاركي مستقل</td>
                  </tr>
                )}

                {!isGroupLeader && (operationType === 'all' || operationType === 'expenses') && (
                  <tr>
                    <td className="py-3 px-4 font-bold">المصروفات التشغيلية والإدارية</td>
                    <td className="py-3 px-4 text-xs text-[#5A687A]">
                      إجمالي سندات الصرف المسجلة ({filteredExpenses.length} سندات)
                    </td>
                    <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                      {formatCurrency(totalExpensesVal, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs">مصروف</td>
                  </tr>
                )}

                {!isGroupLeader &&
                  (operationType === 'all' || operationType === 'marriage-aid') && (
                    <tr>
                      <td className="py-3 px-4 font-bold">معونات الزواج المصروفة</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">
                        إجمالي المعونات المسلمة للمتزوجين (بند مستقل)
                      </td>
                      <td className="py-3 px-4 font-bold text-[#123B70] tabular-nums">
                        {formatCurrency(totalMarriageDisbursed, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs">منصرف</td>
                    </tr>
                  )}
              </tbody>
            </table>
          )}

          {reportType === 'member-statement' && statementMember && statementData && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#EAF3FC]/70 border border-[#4A90D9]/30 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <UserCheck className="w-5 h-5 text-[#2878C8]" />
                  <div>
                    <div className="text-sm font-bold text-[#123B70]">
                      كشف حساب: {statementMember.name}
                    </div>
                    <div className="text-xs text-[#5A687A]">
                      الهوية: {statementMember.nationalId} · {statementMember.groupName}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs tabular-nums">
                  <span>
                    المستحق: <strong>{formatCurrency(statementData.totalDue)}</strong>
                  </span>
                  <span className="text-[#127C51]">
                    المسدد: <strong>{formatCurrency(statementData.totalPaid)}</strong>
                  </span>
                  <span className="text-[#B83838]">
                    المتبقي: <strong>{formatCurrency(statementData.totalRemaining)}</strong>
                  </span>
                </div>
              </div>

              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#123B70] text-white text-xs font-bold">
                    <th className="py-3 px-4">النوع</th>
                    <th className="py-3 px-4">البيان / السنة</th>
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4">المستحق / النصيب</th>
                    <th className="py-3 px-4">المدفوع</th>
                    <th className="py-3 px-4">المتبقي</th>
                    <th className="py-3 px-4">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {statementData.memSubs.map((s) => (
                    <tr key={`sub-${s.cfg.year}`}>
                      <td className="py-3 px-4 font-bold text-[#123B70]">اشتراك سنوي</td>
                      <td className="py-3 px-4">سنة {s.cfg.year}</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">—</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatCurrency(s.totals.totalDue, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                        {formatCurrency(s.totals.totalPaid, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                        {formatCurrency(s.totals.remaining, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">
                        {s.totals.remaining === 0
                          ? 'مسدد'
                          : isFutureScheduledYear(s.cfg.year, yearConfigs) &&
                              toHalalas(s.totals.totalPaid) === 0 &&
                              !isSubscriptionRowOverdue(s.sub, s.totals, s.cfg.year, yearConfigs)
                            ? 'قادم'
                            : 'متبقي'}
                      </td>
                    </tr>
                  ))}
                  {statementData.memPayments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-semibold">سند سداد</td>
                      <td className="py-3 px-4 text-xs">
                        {p.paymentMethod} — سنة {p.year}
                      </td>
                      <td className="py-3 px-4 text-xs tabular-nums">{p.date}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatCurrency(p.dueAmount, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                        {formatCurrency(p.amount, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                        {formatCurrency(p.remainingAmount, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">{p.status}</td>
                    </tr>
                  ))}
                  {statementData.memQittat.map(({ qitta, participant }) => {
                    const pStatus = computeQittaParticipantStatus(
                      participant.paidAmount,
                      participant.shareAmount
                    );
                    const qStatus = normalizeQittaStatus(qitta.status);
                    return (
                      <tr key={qitta.id}>
                        <td className="py-3 px-4 font-semibold">قطة تشاركية (مستقلة)</td>
                        <td className="py-3 px-4">
                          {qitta.name} {qStatus === 'ملغاة' ? '(ملغاة)' : ''}
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums">{qitta.billDate || qitta.createdAt}</td>
                        <td className="py-3 px-4 tabular-nums">
                          {formatCurrency(participant.shareAmount, settings.currency)}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                          {formatCurrency(participant.paidAmount, settings.currency)}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                          {formatCurrency(
                            Math.max(
                              0,
                              subtractCurrency(participant.shareAmount, participant.paidAmount)
                            ),
                            settings.currency
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold">{pStatus}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {reportType === 'groups' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">اسم المجموعة</th>
                  <th className="py-3 px-4">رئيس المجموعة</th>
                  <th className="py-3 px-4">عدد الأعضاء</th>
                  <th className="py-3 px-4">إجمالي المستحق</th>
                  <th className="py-3 px-4">إجمالي المسدد</th>
                  <th className="py-3 px-4">المتبقي</th>
                  <th className="py-3 px-4">عدد المتأخرين</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {scopedGroups.map((g) => {
                  const gMembers = members.filter((m) => m.groupId === g.id);
                  const gSubRows = memberSubRows.filter((r) => r.member.groupId === g.id);
                  const due = addCurrency(...gSubRows.map((r) => r.totals.totalDue));
                  const paid = addCurrency(...gSubRows.map((r) => r.totals.totalPaid));
                  const rem = addCurrency(...gSubRows.map((r) => r.totals.remaining));
                  const overdueCnt = new Set(
                    gSubRows
                      .filter((r) => isSubscriptionRowOverdue(r.sub, r.totals, r.year, yearConfigs))
                      .map((r) => r.member.id)
                  ).size;
                  return (
                    <tr key={g.id}>
                      <td className="py-3 px-4 font-bold text-[#172B45]">{g.name}</td>
                      <td className="py-3 px-4 text-xs font-semibold text-[#123B70]">
                        {g.leaderName}
                      </td>
                      <td className="py-3 px-4 tabular-nums">{gMembers.length} عضو</td>
                      <td className="py-3 px-4 font-bold text-[#2878C8] tabular-nums">
                        {formatCurrency(due, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                        {formatCurrency(paid, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                        {formatCurrency(rem, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                        {overdueCnt}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {(reportType === 'members' ||
            reportType === 'annual-subs' ||
            reportType === 'overdue') && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">العضو</th>
                  <th className="py-3 px-4">المجموعة</th>
                  <th className="py-3 px-4">السنة</th>
                  <th className="py-3 px-4">المستحق</th>
                  <th className="py-3 px-4">المسدد</th>
                  <th className="py-3 px-4">المتبقي</th>
                  <th className="py-3 px-4">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {(reportType === 'overdue' ? overdueSubRows : memberSubRows).map((r) => {
                  const isFutureUntouched =
                    isFutureScheduledYear(r.year, yearConfigs) &&
                    toHalalas(r.totals.totalPaid) === 0 &&
                    !isSubscriptionRowOverdue(r.sub, r.totals, r.year, yearConfigs);
                  const rowStatus =
                    toHalalas(r.totals.remaining) === 0
                      ? 'مسدد'
                      : isFutureUntouched
                        ? 'قادم'
                        : toHalalas(r.totals.totalPaid) > 0
                          ? 'مسدد جزئياً'
                          : 'متأخر';
                  return (
                    <tr key={`${r.member.id}-${r.year}`}>
                      <td className="py-3 px-4 font-bold text-[#172B45]">{r.member.name}</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">{r.member.groupName}</td>
                      <td className="py-3 px-4 text-xs font-semibold tabular-nums">{r.year}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatCurrency(r.totals.totalDue, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#16A36A] tabular-nums">
                        {formatCurrency(r.totals.totalPaid, settings.currency)}
                      </td>
                      <td
                        className={`py-3 px-4 font-bold tabular-nums ${
                          r.totals.remaining > 0
                            ? isFutureUntouched
                              ? 'text-[#5A687A]'
                              : 'text-[#DC5555]'
                            : 'text-[#5A687A]'
                        }`}
                      >
                        {formatCurrency(r.totals.remaining, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">{rowStatus}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {reportType === 'monthly-subs' && activeConfig && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">الشهر ({activeConfig.year})</th>
                  <th className="py-3 px-4">قيمة الاشتراك الشهري</th>
                  <th className="py-3 px-4">إجمالي المسددين</th>
                  <th className="py-3 px-4">المتأخرين / الجزئي</th>
                  <th className="py-3 px-4">نسبة الالتزام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {ARABIC_MONTHS.slice(0, activeConfig.monthsCount).map((month, idx) => {
                  const paidCnt = scopedMembers.filter((m) => {
                    const sub = subscriptions.find(
                      (s) => s.memberId === m.id && s.year === activeConfig.year
                    );
                    return sub?.months[idx] === 'paid';
                  }).length;
                  const totalCnt = scopedMembers.length;
                  const pct = totalCnt > 0 ? Math.round((paidCnt / totalCnt) * 100) : 0;
                  return (
                    <tr key={month}>
                      <td className="py-3 px-4 font-bold">{month}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatCurrency(activeConfig.monthlyFee, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-[#16A36A] font-semibold tabular-nums">
                        {paidCnt}
                      </td>
                      <td className="py-3 px-4 text-[#DC5555] font-semibold tabular-nums">
                        {totalCnt - paidCnt}
                      </td>
                      <td className="py-3 px-4 font-bold tabular-nums">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {reportType === 'payments' && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">العضو</th>
                  <th className="py-3 px-4">السنة</th>
                  <th className="py-3 px-4">المستحق</th>
                  <th className="py-3 px-4">المدفوع</th>
                  <th className="py-3 px-4">المتبقي</th>
                  <th className="py-3 px-4">طريقة الدفع</th>
                  <th className="py-3 px-4">التاريخ</th>
                  <th className="py-3 px-4">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-bold">{p.memberName}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{p.year}</td>
                    <td className="py-3 px-4 tabular-nums">
                      {formatCurrency(p.dueAmount, settings.currency)}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                      {formatCurrency(p.amount, settings.currency)}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                      {formatCurrency(p.remainingAmount, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs">{p.paymentMethod}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{p.date}</td>
                    <td className="py-3 px-4 text-xs font-semibold">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportType === 'expenses' && !isGroupLeader && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">رقم العملية</th>
                  <th className="py-3 px-4">عنوان المصروف</th>
                  <th className="py-3 px-4">التصنيف</th>
                  <th className="py-3 px-4">السنة</th>
                  <th className="py-3 px-4">المبلغ</th>
                  <th className="py-3 px-4">الرصيد بعد المصروف</th>
                  <th className="py-3 px-4">التاريخ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredExpenses.map((e) => (
                  <tr key={e.id}>
                    <td className="py-3 px-4 font-bold tabular-nums">{e.operationNumber}</td>
                    <td className="py-3 px-4 font-semibold">{e.title}</td>
                    <td className="py-3 px-4 text-xs">{e.category}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{e.year}</td>
                    <td className="py-3 px-4 font-bold text-[#DC5555] tabular-nums">
                      {formatCurrency(e.amount, settings.currency)}
                    </td>
                    <td className="py-3 px-4 font-bold text-[#123B70] tabular-nums">
                      {formatCurrency(e.balanceAfter, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums">{e.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {reportType === 'qittat' && !isGroupLeader && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">اسم القطة</th>
                  <th className="py-3 px-4">السبب</th>
                  <th className="py-3 px-4">المبلغ المطلوب</th>
                  <th className="py-3 px-4">المحصل</th>
                  <th className="py-3 px-4">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredQittat.map((q) => {
                  const summary = computeQittaFinancialSummary(q);
                  const statusLabel = normalizeQittaStatus(q.status);
                  return (
                    <tr key={q.id}>
                      <td className="py-3 px-4 font-bold">{q.name}</td>
                      <td className="py-3 px-4 text-xs text-[#5A687A]">{q.reason}</td>
                      <td className="py-3 px-4 tabular-nums">
                        {formatCurrency(q.totalAmount, settings.currency)}
                      </td>
                      <td className="py-3 px-4 font-bold text-[#16A36A] tabular-nums">
                        {formatCurrency(summary.collectedAmount, settings.currency)}
                      </td>
                      <td className="py-3 px-4 text-xs font-semibold">{statusLabel}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {reportType === 'marriage-aid' && !isGroupLeader && (
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#123B70] text-white text-xs font-bold">
                  <th className="py-3 px-4">اسم العضو</th>
                  <th className="py-3 px-4">رقم الهوية</th>
                  <th className="py-3 px-4">قيمة المعونة</th>
                  <th className="py-3 px-4">تاريخ الاستحقاق</th>
                  <th className="py-3 px-4">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredMarriageAids.map((a) => (
                  <tr key={a.id}>
                    <td className="py-3 px-4 font-bold">{a.memberName}</td>
                    <td className="py-3 px-4 text-xs tabular-nums">{a.nationalId}</td>
                    <td className="py-3 px-4 font-bold text-[#123B70] tabular-nums">
                      {formatCurrency(a.amount, settings.currency)}
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums">{a.dueDate}</td>
                    <td className="py-3 px-4 text-xs font-semibold">{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="pt-6 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#5A687A]">
          <div>
            تم إنشاء هذا الكشف آلياً من نظام {settings.fundName} – {settings.subName}
          </div>
          <div className="flex flex-wrap items-center gap-4 sm:gap-8 font-semibold text-[#172B45]">
            <span>المُصدر: {currentUser.name}</span>
            <span>الختم والاعتماد: إدارة الصندوق</span>
          </div>
        </div>
      </div>

      {/* Off-screen Dedicated Formal Document for Custom PDF Capture */}
      <div
        aria-hidden="true"
        className="fixed top-0 -left-[12000px] pointer-events-none opacity-0 no-print"
      >
        <div ref={pdfExportRef}>
          <TailoredPdfDocument data={exportDataset} />
        </div>
      </div>

      {/* 4-Step Guided PDF & Excel Export Wizard Modal */}
      <ExportWizardModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        step={exportStep}
        onStepChange={setExportStep}
        format={exportFormat}
        onFormatChange={setExportFormat}
        pdfOrientation={pdfOrientation}
        onPdfOrientationChange={setPdfOrientation}
        selectedFieldIds={selectedFieldIds}
        onSelectedFieldIdsChange={setSelectedFieldIds}
        reportOptions={visibleReportOptions}
        reportType={reportType}
        onReportTypeChange={handleSelectReportType}
        selectedYear={selectedYear}
        onYearChange={(yr) => {
          hasPickedYearRef.current = true;
          setSelectedYear(yr);
        }}
        yearConfigs={yearConfigs}
        effectiveGroupId={effectiveGroupId}
        onGroupChange={setSelectedGroupId}
        groups={groups.filter((g) => !isGroupLeader || g.id === currentUser.groupId)}
        isGroupLeader={isGroupLeader}
        selectedMemberId={selectedMemberId}
        onMemberChange={setSelectedMemberId}
        members={members}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        fromDate={fromDate}
        onFromDateChange={setFromDate}
        toDate={toDate}
        onToDateChange={setToDate}
        scopedMembersCount={scopedMembers.length}
        scopedRecordsCount={scopedRecordsCount}
        processState={exportProcessState}
        errorMessage={exportErrorMsg}
        generatedFile={generatedFile}
        onConfirmExport={handleConfirmWizardExport}
        onRedownload={handleRedownloadFile}
        onShareFile={handleShareGeneratedFile}
        onPrintFallback={() => {
          setExportModalOpen(false);
          window.print();
        }}
        onResetState={() => {
          setExportProcessState('idle');
          setExportErrorMsg('');
          setGeneratedFile(null);
          setExportStep(1);
        }}
      />
    </div>
  );
}
