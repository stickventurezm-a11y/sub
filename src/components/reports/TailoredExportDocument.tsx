import React from 'react';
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
} from '../../types';
import { LogoMark } from '../ui/SharedUI';
import {
  ARABIC_MONTHS,
  addCurrency,
  computeMemberYearTotals,
  formatCurrency,
  getTodayArabicDate,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  subtractCurrency,
  sumEffectivePayments,
  toHalalas,
} from '../../utils/formatters';
import {
  computeQittaFinancialSummary,
  computeQittaParticipantStatus,
  normalizeQittaStatus,
} from '../../utils/qittat';
import { ExcelSummaryRow, ReportExcelSheet } from '../../utils/exportReports';

export interface MemberSubReportRow {
  member: Member;
  year: number;
  config: YearConfig;
  sub: MemberYearSubscription | undefined;
  totals: ReturnType<typeof computeMemberYearTotals>;
}

export interface ReportExportDataset {
  reportType: ReportType;
  activeReportLabel: string;
  selectedYear: number | 'all';
  fromDate: string;
  toDate: string;
  groupLabel: string;
  memberLabel: string;
  statusFilter: string;
  isGroupLeader: boolean;
  settings: FundSettings;
  currentUser: SystemUser;
  selectedFieldIds: string[];
  activeConfig?: YearConfig;
  yearConfigs?: YearConfig[];
  scopedGroups: Group[];
  scopedMembers: Member[];
  allMembers: Member[];
  subscriptions: MemberYearSubscription[];
  memberSubRows: MemberSubReportRow[];
  overdueSubRows: MemberSubReportRow[];
  filteredPayments: PaymentRecord[];
  filteredExpenses: Expense[];
  filteredQittat: Qitta[];
  filteredMarriageAids: MarriageAid[];
  totalCollectedPayments: number;
  totalExpensesVal: number;
  totalOverdueRemaining: number;
  totalQittatCollected: number;
  totalMarriageDisbursed: number;
  netFundBalance: number;
  statementMember: Member | null;
  statementData: {
    memSubs: {
      cfg: YearConfig;
      sub: MemberYearSubscription;
      totals: ReturnType<typeof computeMemberYearTotals>;
    }[];
    memPayments: PaymentRecord[];
    memQittat: { qitta: Qitta; participant: Qitta['participants'][number] }[];
    memMarriageAids: MarriageAid[];
    totalDue: number;
    totalPaid: number;
    totalRemaining: number;
  } | null;
}

const has = (ids: string[], id: string) => ids.includes(id);

function getSubStatusText(r: MemberSubReportRow, yearConfigs?: YearConfig[]): string {
  const isFutureUntouched =
    isFutureScheduledYear(r.year, yearConfigs) &&
    toHalalas(r.totals.totalPaid) === 0 &&
    !isSubscriptionRowOverdue(r.sub, r.totals, r.year, yearConfigs);
  if (toHalalas(r.totals.remaining) === 0) return 'مسدد';
  if (isFutureUntouched) return 'قادم';
  return toHalalas(r.totals.totalPaid) > 0 ? 'مسدد جزئياً' : 'متأخر';
}

export function buildDynamicExcelPayload(data: ReportExportDataset): {
  filename: string;
  sheetName: string;
  title: string;
  metaLines: string[];
  summaryRows: ExcelSummaryRow[];
  headers: string[];
  rows: (string | number)[][];
  totalsRow?: (string | number)[];
  extraSheets?: ReportExcelSheet[];
} {
  const ids = data.selectedFieldIds;
  const yearLabel = data.selectedYear === 'all' ? 'جميع السنوات' : String(data.selectedYear);
  const cur = data.settings.currency;
  const metaLines = [
    `الجهة: ${data.settings.fundName} – ${data.settings.subName}`,
    `نوع التقرير: ${data.activeReportLabel}`,
    `السنة المالية: ${yearLabel} | الفترة: من ${data.fromDate} إلى ${data.toDate}`,
    `النطاق: ${data.groupLabel} · ${data.memberLabel}${data.statusFilter !== 'all' ? ` · الحالة: ${data.statusFilter}` : ''}`,
    `تاريخ الإصدار: ${getTodayArabicDate()} | المُصدر: ${data.currentUser.name}`,
  ];

  const includeKpis =
    data.reportType !== 'comprehensive' || has(ids, 'fin_kpis');

  const summaryRows: ExcelSummaryRow[] = includeKpis
    ? data.isGroupLeader
      ? [
          { label: 'عدد الأعضاء المشمولين', value: data.scopedMembers.length },
          { label: `إجمالي التحصيل (${cur})`, value: data.totalCollectedPayments },
          { label: `إجمالي المتأخرات (${cur})`, value: data.totalOverdueRemaining },
        ]
      : [
          { label: 'عدد الأعضاء المشمولين', value: data.scopedMembers.length },
          { label: `إجمالي التحصيل (${cur})`, value: data.totalCollectedPayments },
          { label: `إجمالي المصروفات (${cur})`, value: data.totalExpensesVal },
          { label: `صافي الرصيد (${cur})`, value: data.netFundBalance },
        ]
    : [];

  let headers: string[] = [];
  let rows: (string | number)[][] = [];
  let totalsRow: (string | number)[] | undefined;
  const extraSheets: ReportExcelSheet[] = [];

  if (data.reportType === 'comprehensive') {
    headers = ['البند المالي', 'الوصف التفصيلي', `القيمة (${cur})`, 'التصنيف'];
    if (has(ids, 'fin_revenue')) {
      rows.push([
        'إيرادات الاشتراكات والتأسيس',
        `مجموع المدفوعات المسجلة (${data.filteredPayments.length} عملية)`,
        data.totalCollectedPayments,
        'إيراد',
      ]);
    }
    if (has(ids, 'fin_overdue')) {
      rows.push([
        'الاشتراكات المتأخرة قيد التحصيل',
        `رصيد المستحقات المتبقية (${data.overdueSubRows.length} سجل سنة)`,
        data.totalOverdueRemaining,
        'مستحق',
      ]);
    }
    if (!data.isGroupLeader && has(ids, 'qittat_summary')) {
      const nonCancelledCount = data.filteredQittat.filter(
        (q) => normalizeQittaStatus(q.status) !== 'ملغاة'
      ).length;
      rows.push([
        'متحصلات القطات المشتركة (حساب مستقل)',
        `إجمالي المحصل في ${nonCancelledCount} قطات نشطة/مكتملة (لا تدخل في رصيد الصندوق)`,
        data.totalQittatCollected,
        'تشاركي مستقل',
      ]);
    }
    if (!data.isGroupLeader && has(ids, 'fin_expenses')) {
      rows.push([
        'المصروفات التشغيلية والإدارية',
        `إجمالي ${data.filteredExpenses.length} سندات صرف`,
        data.totalExpensesVal,
        'مصروف',
      ]);
    }
    if (!data.isGroupLeader && has(ids, 'marriage_summary')) {
      rows.push([
        'معونات الزواج المصروفة',
        'إجمالي المعونات المسلمة للمستحقين',
        data.totalMarriageDisbursed,
        'منصرف',
      ]);
    }
    if (!data.isGroupLeader && has(ids, 'fin_cash_summary')) {
      rows.push([
        'صافي رصيد الصندوق',
        'إجمالي التحصيل مطروحاً منه المصروفات',
        data.netFundBalance,
        'رصيد',
      ]);
    }
    if (rows.length === 0) {
      rows.push(['ملخص التقرير', 'تم تصدير المؤشرات الرئيسية فقط', data.netFundBalance, 'عام']);
    }

    if (!data.isGroupLeader && has(ids, 'fin_expense_details') && data.filteredExpenses.length > 0) {
      extraSheets.push({
        sheetName: 'تفاصيل المصروفات',
        title: `${data.settings.fundName} | تفاصيل عمليات الصرف`,
        headers: ['رقم العملية', 'العنوان', 'التصنيف', 'السنة', `المبلغ (${cur})`, 'التاريخ'],
        rows: data.filteredExpenses.map((e) => [
          e.operationNumber,
          e.title,
          e.category,
          e.year,
          e.amount,
          e.date,
        ]),
        totalsRow: ['الإجمالي', `${data.filteredExpenses.length} سند`, '', '', data.totalExpensesVal, ''],
      });
    }

    if (has(ids, 'subs_monthly_overview') && data.activeConfig) {
      extraSheets.push({
        sheetName: 'الالتزام الشهري',
        title: `${data.settings.fundName} | ملخص الأشهر الاثني عشر (${data.activeConfig.year})`,
        headers: ['الشهر', `الاشتراك الشهري (${cur})`, 'المسددون', 'غير المسددين', 'نسبة الالتزام'],
        rows: ARABIC_MONTHS.slice(0, data.activeConfig.monthsCount).map((m, idx) => {
          const paidCnt = data.scopedMembers.filter((mem) => {
            const sub = data.subscriptions.find(
              (s) => s.memberId === mem.id && s.year === data.activeConfig!.year
            );
            return sub?.months[idx] === 'paid';
          }).length;
          const total = data.scopedMembers.length;
          const pct = total > 0 ? Math.round((paidCnt / total) * 100) : 0;
          return [m, data.activeConfig!.monthlyFee, paidCnt, total - paidCnt, `${pct}%`];
        }),
      });
    }

    if (has(ids, 'members_roster')) {
      extraSheets.push({
        sheetName: 'كشف الأعضاء',
        title: `${data.settings.fundName} | كشف الأعضاء المشمولين`,
        headers: ['الاسم', 'رقم الهوية', 'المجموعة', 'تاريخ الميلاد', 'تاريخ الانضمام', 'الحالة'],
        rows: data.scopedMembers.map((m) => [
          m.name,
          m.nationalId,
          m.groupName,
          m.birthDate,
          m.joinDate,
          m.subscriptionStatus,
        ]),
      });
    }

    if (has(ids, 'groups_summary')) {
      extraSheets.push({
        sheetName: 'المجموعات',
        title: `${data.settings.fundName} | ملخص المجموعات`,
        headers: ['اسم المجموعة', 'رئيس المجموعة', 'عدد الأعضاء', 'تاريخ الإنشاء'],
        rows: data.scopedGroups.map((g) => [
          g.name,
          g.leaderName,
          data.allMembers.filter((m) => m.groupId === g.id).length,
          g.createdAt,
        ]),
      });
    }
  } else if (
    data.reportType === 'members' ||
    data.reportType === 'annual-subs' ||
    data.reportType === 'overdue'
  ) {
    const target = data.reportType === 'overdue' ? data.overdueSubRows : data.memberSubRows;
    const monthsCount = data.activeConfig?.monthsCount ?? 12;
    const cols: { header: string; getVal: (r: MemberSubReportRow) => string | number; sumKey?: 'founding' | 'monthly' | 'due' | 'paid' | 'rem' }[] = [];

    if (has(ids, 'mem_name')) cols.push({ header: 'اسم العضو', getVal: (r) => r.member.name });
    if (has(ids, 'mem_national_id')) cols.push({ header: 'رقم الهوية', getVal: (r) => r.member.nationalId });
    if (has(ids, 'mem_birth_date')) cols.push({ header: 'تاريخ الميلاد', getVal: (r) => r.member.birthDate });
    if (has(ids, 'mem_group')) cols.push({ header: 'المجموعة', getVal: (r) => r.member.groupName });
    if (has(ids, 'mem_join_date')) cols.push({ header: 'تاريخ الانضمام', getVal: (r) => r.member.joinDate });
    if (has(ids, 'sub_year')) cols.push({ header: 'السنة', getVal: (r) => r.year });
    if (has(ids, 'sub_founding')) {
      cols.push({
        header: `التأسيس (${cur})`,
        getVal: (r) => r.totals.foundingPaid,
        sumKey: 'founding',
      });
    }
    if (has(ids, 'sub_monthly')) {
      cols.push({
        header: `الشهري المحصل (${cur})`,
        getVal: (r) => subtractCurrency(r.totals.totalPaid, r.totals.foundingPaid),
        sumKey: 'monthly',
      });
    }
    if (has(ids, 'sub_months_12')) {
      ARABIC_MONTHS.slice(0, monthsCount).forEach((monthName, idx) => {
        cols.push({
          header: monthName,
          getVal: (r) => r.totals.monthPaidAmounts[idx] ?? 0,
        });
      });
    }
    if (has(ids, 'sub_due')) cols.push({ header: `المطلوب (${cur})`, getVal: (r) => r.totals.totalDue, sumKey: 'due' });
    if (has(ids, 'sub_paid')) cols.push({ header: `المدفوع (${cur})`, getVal: (r) => r.totals.totalPaid, sumKey: 'paid' });
    if (has(ids, 'sub_remaining')) cols.push({ header: `المتبقي (${cur})`, getVal: (r) => r.totals.remaining, sumKey: 'rem' });
    if (has(ids, 'sub_status')) cols.push({ header: 'الحالة', getVal: (r) => getSubStatusText(r, data.yearConfigs) });

    if (cols.length === 0) {
      cols.push({ header: 'اسم العضو', getVal: (r) => r.member.name });
    }

    headers = cols.map((c) => c.header);
    rows = target.map((r) => cols.map((c) => c.getVal(r)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي';
      if (c.sumKey === 'founding') return addCurrency(...target.map((r) => r.totals.foundingPaid));
      if (c.sumKey === 'monthly') return addCurrency(...target.map((r) => subtractCurrency(r.totals.totalPaid, r.totals.foundingPaid)));
      if (c.sumKey === 'due') return addCurrency(...target.map((r) => r.totals.totalDue));
      if (c.sumKey === 'paid') return addCurrency(...target.map((r) => r.totals.totalPaid));
      if (c.sumKey === 'rem') return addCurrency(...target.map((r) => r.totals.remaining));
      return '';
    });
  } else if (data.reportType === 'groups') {
    const cols: { header: string; getVal: (g: Group) => string | number; sum?: 'members' | 'due' | 'paid' | 'rem' | 'overdue' }[] = [];
    const getGroupMetrics = (g: Group) => {
      const gMembers = data.allMembers.filter((m) => m.groupId === g.id);
      const gSubs = data.memberSubRows.filter((r) => r.member.groupId === g.id);
      const due = addCurrency(...gSubs.map((r) => r.totals.totalDue));
      const paid = addCurrency(...gSubs.map((r) => r.totals.totalPaid));
      const rem = addCurrency(...gSubs.map((r) => r.totals.remaining));
      const overdueCnt = new Set(
        gSubs
          .filter((r) => isSubscriptionRowOverdue(r.sub, r.totals, r.year, data.yearConfigs))
          .map((r) => r.member.id)
      ).size;
      return { gMembers, due, paid, rem, overdueCnt };
    };

    if (has(ids, 'grp_name')) cols.push({ header: 'اسم المجموعة', getVal: (g) => g.name });
    if (has(ids, 'grp_leader')) cols.push({ header: 'رئيس المجموعة', getVal: (g) => g.leaderName });
    if (has(ids, 'grp_members_count')) {
      cols.push({ header: 'عدد الأعضاء', getVal: (g) => getGroupMetrics(g).gMembers.length, sum: 'members' });
    }
    if (has(ids, 'grp_due')) {
      cols.push({ header: `المطلوب (${cur})`, getVal: (g) => getGroupMetrics(g).due, sum: 'due' });
    }
    if (has(ids, 'grp_paid')) {
      cols.push({ header: `المدفوع (${cur})`, getVal: (g) => getGroupMetrics(g).paid, sum: 'paid' });
    }
    if (has(ids, 'grp_remaining')) {
      cols.push({ header: `المتبقي (${cur})`, getVal: (g) => getGroupMetrics(g).rem, sum: 'rem' });
    }
    if (has(ids, 'grp_overdue_count')) {
      cols.push({ header: 'عدد المتأخرين', getVal: (g) => getGroupMetrics(g).overdueCnt, sum: 'overdue' });
    }
    if (cols.length === 0) {
      cols.push({ header: 'اسم المجموعة', getVal: (g) => g.name });
    }

    headers = cols.map((c) => c.header);
    rows = data.scopedGroups.map((g) => cols.map((c) => c.getVal(g)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي';
      if (c.sum === 'members') return data.scopedGroups.reduce((s, g) => s + getGroupMetrics(g).gMembers.length, 0);
      if (c.sum === 'due') return addCurrency(...data.scopedGroups.map((g) => getGroupMetrics(g).due));
      if (c.sum === 'paid') return addCurrency(...data.scopedGroups.map((g) => getGroupMetrics(g).paid));
      if (c.sum === 'rem') return addCurrency(...data.scopedGroups.map((g) => getGroupMetrics(g).rem));
      if (c.sum === 'overdue') return data.scopedGroups.reduce((s, g) => s + getGroupMetrics(g).overdueCnt, 0);
      return '';
    });

    if (has(ids, 'grp_members_list')) {
      extraSheets.push({
        sheetName: 'أعضاء المجموعات',
        title: `${data.settings.fundName} | قائمة الأعضاء التابعين للمجموعات`,
        headers: ['المجموعة', 'رئيس المجموعة', 'اسم العضو', 'رقم الهوية', 'حالة العضوية', 'حالة الاشتراك'],
        rows: data.scopedGroups.flatMap((g) =>
          data.allMembers
            .filter((m) => m.groupId === g.id)
            .map((m) => [g.name, g.leaderName, m.name, m.nationalId, m.memberStatus, m.subscriptionStatus])
        ),
      });
    }
  } else if (data.reportType === 'monthly-subs' && data.activeConfig) {
    const cfg = data.activeConfig;
    const cols: { header: string; getVal: (month: string, idx: number) => string | number }[] = [];
    const getMonthRow = (idx: number) => {
      const paidCnt = data.scopedMembers.filter((m) => {
        const sub = data.subscriptions.find((s) => s.memberId === m.id && s.year === cfg.year);
        return sub?.months[idx] === 'paid';
      }).length;
      const totalCnt = data.scopedMembers.length;
      const pct = totalCnt > 0 ? Math.round((paidCnt / totalCnt) * 100) : 0;
      return { paidCnt, unpaidCnt: totalCnt - paidCnt, pct };
    };

    if (has(ids, 'mon_name')) cols.push({ header: 'الشهر', getVal: (m) => m });
    if (has(ids, 'mon_fee')) cols.push({ header: `قيمة الاشتراك (${cur})`, getVal: () => cfg.monthlyFee });
    if (has(ids, 'mon_paid_cnt')) cols.push({ header: 'المسددون', getVal: (_, i) => getMonthRow(i).paidCnt });
    if (has(ids, 'mon_unpaid_cnt')) cols.push({ header: 'جزئي / متأخر', getVal: (_, i) => getMonthRow(i).unpaidCnt });
    if (has(ids, 'mon_rate')) cols.push({ header: 'نسبة الالتزام %', getVal: (_, i) => `${getMonthRow(i).pct}%` });
    if (cols.length === 0) cols.push({ header: 'الشهر', getVal: (m) => m });

    headers = cols.map((c) => c.header);
    rows = ARABIC_MONTHS.slice(0, cfg.monthsCount).map((m, i) => cols.map((c) => c.getVal(m, i)));

    if (has(ids, 'mon_members_breakdown')) {
      extraSheets.push({
        sheetName: 'تفصيل الأشهر للأعضاء',
        title: `${data.settings.fundName} | تفصيل الأشهر الاثني عشر (${cfg.year})`,
        headers: ['العضو', 'المجموعة', ...ARABIC_MONTHS.slice(0, cfg.monthsCount)],
        rows: data.scopedMembers.map((mem) => {
          const sub = data.subscriptions.find((s) => s.memberId === mem.id && s.year === cfg.year);
          const totals = computeMemberYearTotals(sub, cfg);
          return [
            mem.name,
            mem.groupName,
            ...ARABIC_MONTHS.slice(0, cfg.monthsCount).map((_, i) => totals.monthPaidAmounts[i] ?? 0),
          ];
        }),
      });
    }
  } else if (data.reportType === 'payments') {
    const cols: { header: string; getVal: (p: PaymentRecord) => string | number; sumKey?: 'due' | 'amount' | 'rem' }[] = [];
    if (has(ids, 'pay_member')) cols.push({ header: 'العضو', getVal: (p) => p.memberName });
    if (has(ids, 'pay_national_id')) cols.push({ header: 'رقم الهوية', getVal: (p) => p.nationalId });
    if (has(ids, 'pay_group')) cols.push({ header: 'المجموعة', getVal: (p) => p.groupName });
    if (has(ids, 'pay_year')) cols.push({ header: 'السنة', getVal: (p) => p.year });
    if (has(ids, 'pay_due')) cols.push({ header: `المطلوب (${cur})`, getVal: (p) => p.dueAmount, sumKey: 'due' });
    if (has(ids, 'pay_amount')) cols.push({ header: `المدفوع (${cur})`, getVal: (p) => p.amount, sumKey: 'amount' });
    if (has(ids, 'pay_remaining')) cols.push({ header: `المتبقي (${cur})`, getVal: (p) => p.remainingAmount, sumKey: 'rem' });
    if (has(ids, 'pay_details')) {
      cols.push({ header: 'البيان', getVal: (p) => p.monthsLabel });
      cols.push({ header: 'طريقة الدفع', getVal: (p) => p.paymentMethod });
      cols.push({ header: 'التاريخ', getVal: (p) => p.date });
      cols.push({ header: 'الحالة', getVal: (p) => p.status });
    }
    if (cols.length === 0) cols.push({ header: 'العضو', getVal: (p) => p.memberName });

    headers = cols.map((c) => c.header);
    rows = data.filteredPayments.map((p) => cols.map((c) => c.getVal(p)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي';
      if (c.sumKey === 'due') return addCurrency(...data.filteredPayments.map((p) => p.dueAmount));
      if (c.sumKey === 'amount') return sumEffectivePayments(data.filteredPayments);
      if (c.sumKey === 'rem') return addCurrency(...data.filteredPayments.map((p) => p.remainingAmount));
      return '';
    });
  } else if (data.reportType === 'expenses') {
    const cols: { header: string; getVal: (e: Expense) => string | number; sumAmt?: boolean }[] = [];
    if (has(ids, 'exp_op')) cols.push({ header: 'رقم العملية', getVal: (e) => e.operationNumber });
    if (has(ids, 'exp_title_cat')) {
      cols.push({ header: 'عنوان المصروف', getVal: (e) => e.title });
      cols.push({ header: 'التصنيف', getVal: (e) => e.category });
    }
    if (has(ids, 'exp_year')) cols.push({ header: 'السنة', getVal: (e) => e.year });
    if (has(ids, 'exp_amount')) cols.push({ header: `المبلغ (${cur})`, getVal: (e) => e.amount, sumAmt: true });
    if (has(ids, 'exp_balances')) {
      cols.push({ header: `الرصيد قبل (${cur})`, getVal: (e) => e.balanceBefore });
      cols.push({ header: `الرصيد بعد (${cur})`, getVal: (e) => e.balanceAfter });
    }
    if (has(ids, 'exp_date_notes')) {
      cols.push({ header: 'التاريخ', getVal: (e) => e.date });
      cols.push({ header: 'الملاحظات', getVal: (e) => e.notes || '—' });
    }
    if (cols.length === 0) cols.push({ header: 'عنوان المصروف', getVal: (e) => e.title });

    headers = cols.map((c) => c.header);
    rows = data.filteredExpenses.map((e) => cols.map((c) => c.getVal(e)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي';
      if (c.sumAmt) return data.totalExpensesVal;
      return '';
    });
  } else if (data.reportType === 'qittat') {
    const activeNonCancelled = data.filteredQittat.filter(
      (q) => normalizeQittaStatus(q.status) !== 'ملغاة'
    );
    const cols: { header: string; getVal: (q: Qitta) => string | number; sumKey?: 'total' | 'paid' | 'rem' }[] = [];
    if (has(ids, 'qit_name')) {
      cols.push({ header: 'اسم القطة', getVal: (q) => q.name });
      cols.push({ header: 'السبب', getVal: (q) => q.reason });
    }
    if (has(ids, 'qit_date')) cols.push({ header: 'التاريخ', getVal: (q) => q.billDate || q.createdAt });
    if (has(ids, 'qit_total')) cols.push({ header: `المبلغ الإجمالي (${cur})`, getVal: (q) => q.totalAmount, sumKey: 'total' });
    if (has(ids, 'qit_paid_rem')) {
      cols.push({
        header: `المحصل (${cur})`,
        getVal: (q) => computeQittaFinancialSummary(q).collectedAmount,
        sumKey: 'paid',
      });
      cols.push({
        header: `المتبقي (${cur})`,
        getVal: (q) => computeQittaFinancialSummary(q).remainingAmount,
        sumKey: 'rem',
      });
      cols.push({ header: 'الحالة', getVal: (q) => normalizeQittaStatus(q.status) });
    }
    if (cols.length === 0) cols.push({ header: 'اسم القطة', getVal: (q) => q.name });

    headers = cols.map((c) => c.header);
    rows = data.filteredQittat.map((q) => cols.map((c) => c.getVal(q)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي (دون الملغاة)';
      if (c.sumKey === 'total') return addCurrency(...activeNonCancelled.map((q) => q.totalAmount));
      if (c.sumKey === 'paid') return data.totalQittatCollected;
      if (c.sumKey === 'rem') {
        return addCurrency(
          ...activeNonCancelled.map((q) => computeQittaFinancialSummary(q).remainingAmount)
        );
      }
      return '';
    });

    if (has(ids, 'qit_participants')) {
      extraSheets.push({
        sheetName: 'تفاصيل المشاركين',
        title: `${data.settings.fundName} | تفاصيل المشاركين في القطات`,
        headers: ['اسم القطة', 'اسم المشارك', `نصيب المشارك (${cur})`, `المدفوع (${cur})`, `المتبقي (${cur})`, 'الحالة'],
        rows: data.filteredQittat.flatMap((q) =>
          q.participants.map((p) => [
            normalizeQittaStatus(q.status) === 'ملغاة' ? `${q.name} (ملغاة)` : q.name,
            p.memberName,
            p.shareAmount,
            p.paidAmount,
            Math.max(0, subtractCurrency(p.shareAmount, p.paidAmount)),
            computeQittaParticipantStatus(p.paidAmount, p.shareAmount),
          ])
        ),
      });
    }
  } else if (data.reportType === 'marriage-aid') {
    const cols: { header: string; getVal: (a: MarriageAid) => string | number; sumAmt?: boolean }[] = [];
    if (has(ids, 'ma_beneficiary')) cols.push({ header: 'اسم المستفيد', getVal: (a) => a.memberName });
    if (has(ids, 'ma_national_id')) cols.push({ header: 'رقم الهوية', getVal: (a) => a.nationalId });
    if (has(ids, 'ma_amount')) cols.push({ header: `المبلغ (${cur})`, getVal: (a) => a.amount, sumAmt: true });
    if (has(ids, 'ma_dates')) {
      cols.push({ header: 'تاريخ الاستحقاق', getVal: (a) => a.dueDate });
      cols.push({ header: 'تاريخ الصرف', getVal: (a) => a.disbursementDate || '—' });
    }
    if (has(ids, 'ma_status')) {
      cols.push({ header: 'حالة الصرف', getVal: (a) => a.status });
      cols.push({ header: 'ملاحظات', getVal: (a) => a.notes || '—' });
    }
    if (cols.length === 0) cols.push({ header: 'اسم المستفيد', getVal: (a) => a.memberName });

    headers = cols.map((c) => c.header);
    rows = data.filteredMarriageAids.map((a) => cols.map((c) => c.getVal(a)));
    totalsRow = cols.map((c, idx) => {
      if (idx === 0) return 'الإجمالي';
      if (c.sumAmt) return addCurrency(...data.filteredMarriageAids.map((a) => a.amount));
      return '';
    });
  } else if (data.reportType === 'member-statement' && data.statementMember && data.statementData) {
    const stmt = data.statementData;
    const mem = data.statementMember;
    const memMeta: string[] = [...metaLines];
    if (has(ids, 'stmt_member_info')) {
      memMeta.push(`العضو: ${mem.name} | الهوية: ${mem.nationalId} | الميلاد: ${mem.birthDate} | الانضمام: ${mem.joinDate}`);
    }
    if (has(ids, 'stmt_group')) {
      memMeta.push(`المجموعة: ${mem.groupName}`);
    }
    metaLines.splice(0, metaLines.length, ...memMeta);

    headers = ['النوع', 'البيان / السنة', 'التاريخ', `المطلوب (${cur})`, `المدفوع (${cur})`, `المتبقي (${cur})`, 'الحالة'];
    if (has(ids, 'stmt_subs_annual') || has(ids, 'stmt_previous_years')) {
      stmt.memSubs.forEach((s) => {
        rows.push([
          'اشتراك سنوي',
          `سنة ${s.cfg.year} (تأسيس + ${s.cfg.monthsCount} شهراً)`,
          '—',
          s.totals.totalDue,
          s.totals.totalPaid,
          s.totals.remaining,
          s.totals.remaining === 0 ? 'مسدد' : 'متبقي',
        ]);
      });
    }
    if (has(ids, 'stmt_payments')) {
      stmt.memPayments.forEach((p) => {
        rows.push([
          'سند سداد',
          `${p.monthsLabel} (${p.paymentMethod} - ${p.year})`,
          p.date,
          p.dueAmount,
          p.amount,
          p.remainingAmount,
          p.status,
        ]);
      });
    }
    if (!data.isGroupLeader && has(ids, 'stmt_qittat')) {
      stmt.memQittat.forEach(({ qitta, participant }) => {
        rows.push([
          'قطة تشاركية (مستقلة)',
          normalizeQittaStatus(qitta.status) === 'ملغاة' ? `${qitta.name} (ملغاة)` : qitta.name,
          qitta.billDate || qitta.createdAt,
          participant.shareAmount,
          participant.paidAmount,
          Math.max(0, subtractCurrency(participant.shareAmount, participant.paidAmount)),
          computeQittaParticipantStatus(participant.paidAmount, participant.shareAmount),
        ]);
      });
    }
    if (!data.isGroupLeader && has(ids, 'stmt_marriage')) {
      stmt.memMarriageAids.forEach((a) => {
        rows.push([
          'معونة زواج',
          a.notes || 'مستحقة للزواج',
          a.disbursementDate || a.dueDate,
          a.amount,
          a.status === 'تم الصرف' ? a.amount : 0,
          a.status === 'تم الصرف' ? 0 : a.amount,
          a.status,
        ]);
      });
    }

    totalsRow = [
      'الملخص الإجمالي للاشتراكات',
      '',
      '',
      stmt.totalDue,
      stmt.totalPaid,
      stmt.totalRemaining,
      '',
    ];

    if (has(ids, 'stmt_months_12') && stmt.memSubs.length > 0) {
      extraSheets.push({
        sheetName: 'تفصيل الأشهر الاثني عشر',
        title: `${data.settings.fundName} | تفصيل الأشهر للعضو ${mem.name}`,
        headers: ['السنة', 'التأسيس المدفوع', ...ARABIC_MONTHS],
        rows: stmt.memSubs.map((s) => [
          s.cfg.year,
          s.totals.foundingPaid,
          ...ARABIC_MONTHS.map((_, i) => s.totals.monthPaidAmounts[i] ?? 0),
        ]),
      });
    }
  }

  return {
    filename: `تقرير-${data.reportType}-${yearLabel}`,
    sheetName: data.activeReportLabel,
    title: `${data.settings.fundName} – ${data.settings.subName} | ${data.activeReportLabel}`,
    metaLines,
    summaryRows,
    headers,
    rows,
    totalsRow,
    extraSheets: extraSheets.length > 0 ? extraSheets : undefined,
  };
}

/** Off-screen / dedicated RTL formal document captured by html2canvas-pro when generating customized PDF */
export function TailoredPdfDocument({ data }: { data: ReportExportDataset }) {
  const excelSpec = buildDynamicExcelPayload(data);
  const yearLabel = data.selectedYear === 'all' ? 'جميع السنوات' : String(data.selectedYear);

  return (
    <div
      dir="rtl"
      className="bg-white text-[#172B45] p-8 space-y-6 w-[920px]"
      style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
    >
      {/* Identity Header */}
      <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#123B70]/20">
        <div className="flex items-center gap-3.5">
          <LogoMark size={52} />
          <div>
            <div className="text-xl font-extrabold text-[#123B70]">
              {data.settings.fundName} – {data.settings.subName}
            </div>
            <div className="text-base font-bold text-[#2878C8] mt-0.5">
              {data.activeReportLabel}
            </div>
          </div>
        </div>
        <div className="text-xs text-[#4A5568] text-left space-y-1 tabular-nums">
          <div>
            السنة المالية: <strong className="text-[#172B45]">{yearLabel}</strong>
          </div>
          <div>
            الفترة: <strong className="text-[#172B45]">{data.fromDate} إلى {data.toDate}</strong>
          </div>
          <div>
            النطاق: <strong className="text-[#172B45]">{data.groupLabel}</strong>
          </div>
          <div>تاريخ الإنشاء: {getTodayArabicDate()}</div>
        </div>
      </div>

      {/* Statistical Summary */}
      {excelSpec.summaryRows.length > 0 && (
        <div className="grid grid-cols-4 gap-3">
          {excelSpec.summaryRows.map((kpi) => (
            <div
              key={kpi.label}
              className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200"
            >
              <div className="text-[11px] font-semibold text-[#5A687A]">{kpi.label}</div>
              <div className="text-base font-bold text-[#123B70] mt-1 tabular-nums">
                {typeof kpi.value === 'number' && !kpi.label.includes('عدد')
                  ? formatCurrency(kpi.value, data.settings.currency)
                  : kpi.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Dynamic Table */}
      <div className="space-y-2">
        <table className="w-full text-right border-collapse text-xs">
          <thead>
            <tr className="bg-[#123B70] text-white font-bold">
              {excelSpec.headers.map((h, i) => (
                <th key={i} className="py-2.5 px-3 border border-[#123B70]">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {excelSpec.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={Math.max(1, excelSpec.headers.length)}
                  className="py-6 text-center text-[#5A687A]"
                >
                  لا توجد سجلات مطابقة لمعايير التصفية المختارة.
                </td>
              </tr>
            ) : (
              excelSpec.rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="py-2.5 px-3 border-b border-slate-200 tabular-nums"
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
          {excelSpec.totalsRow && excelSpec.rows.length > 0 && (
            <tfoot>
              <tr className="bg-[#EAF3FC] font-extrabold text-[#123B70]">
                {excelSpec.totalsRow.map((cell, i) => (
                  <td key={i} className="py-2.5 px-3 border-t-2 border-[#123B70] tabular-nums">
                    {cell}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Selected Extra Sub-Tables */}
      {excelSpec.extraSheets?.map((sheet) => (
        <div key={sheet.sheetName} className="space-y-2 pt-3 border-t border-slate-200">
          <h4 className="text-sm font-bold text-[#123B70]">{sheet.sheetName}</h4>
          <table className="w-full text-right border-collapse text-xs">
            <thead>
              <tr className="bg-[#2878C8] text-white font-bold">
                {sheet.headers.map((h, i) => (
                  <th key={i} className="py-2 px-2.5 border border-[#2878C8]">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {sheet.rows.map((row, rIdx) => (
                <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="py-2 px-2.5 border-b border-slate-200 tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {sheet.totalsRow && sheet.rows.length > 0 && (
              <tfoot>
                <tr className="bg-[#EAF3FC] font-extrabold text-[#123B70]">
                  {sheet.totalsRow.map((cell, i) => (
                    <td key={i} className="py-2 px-2.5 border-t-2 border-[#2878C8] tabular-nums">
                      {cell}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ))}

      {/* Footer Signature */}
      <div className="pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-[#5A687A]">
        <div>
          وثيقة صادرة إلكترونياً من نظام {data.settings.fundName} – {data.settings.subName}
        </div>
        <div className="flex items-center gap-6 font-bold text-[#172B45]">
          <span>المُصدر: {data.currentUser.name}</span>
          <span>الختم والاعتماد: إدارة الصندوق</span>
        </div>
      </div>
    </div>
  );
}
