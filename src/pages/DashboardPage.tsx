import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users,
  Wallet,
  AlertCircle,
  Landmark,
  Layers,
  CheckCircle2,
  Clock,
  ArrowUpLeft,
  ReceiptText,
  Coins,
  HeartHandshake,
  FileBarChart2,
  CalendarCheck,
  AlertOctagon,
  UserPlus,
  ClipboardList,
} from 'lucide-react';
import {
  Expense,
  Group,
  Member,
  MemberYearSubscription,
  PageId,
  PaymentRecord,
  SystemUser,
  YearConfig,
} from '../types';
import { PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import {
  RevenueExpenseChart,
  SubscriptionDonutChart,
  ExpenseCategoryChart,
  CollectionPerformanceChart,
} from '../components/charts/DashboardCharts';
import {
  addCurrency,
  buildMonthlyFinancialSeries,
  buildCollectionPerformanceSeries,
  computeMemberYearTotals,
  createDefaultSubscription,
  formatCurrency,
  getDefaultActiveYear,
  isEffectivePayment,
  isEligibleForFund,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  subtractCurrency,
  toHalalas,
} from '../utils/formatters';

export function DashboardPage({
  members,
  groups,
  yearConfigs,
  subscriptions,
  payments,
  expenses,
  currentUser,
  onNavigate,
  onSelectMember,
}: {
  members: Member[];
  groups: Group[];
  yearConfigs: YearConfig[];
  subscriptions: MemberYearSubscription[];
  payments: PaymentRecord[];
  expenses: Expense[];
  currentUser: SystemUser;
  onNavigate: (page: PageId) => void;
  onSelectMember: (memberId: string) => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    getDefaultActiveYear(yearConfigs)
  );
  const hasPickedYearRef = useRef(false);
  useEffect(() => {
    if (!hasPickedYearRef.current && yearConfigs.length > 0) {
      setSelectedYear(getDefaultActiveYear(yearConfigs));
    }
  }, [yearConfigs]);

  const activeConfig = yearConfigs.find((y) => y.year === selectedYear) ?? yearConfigs[0];
  const isSelectedFutureYear = isFutureScheduledYear(selectedYear, yearConfigs);

  const scopedMembers = isGroupLeader
    ? currentUser.groupId
      ? members.filter((m) => m.groupId === currentUser.groupId)
      : []
    : members;

  // Eligible members for fund (15+ years old)
  const eligibleMembers = scopedMembers.filter((m) => isEligibleForFund(m.birthDate));

  const eligibleMemberIds = useMemo(
    () => new Set(eligibleMembers.map((m) => m.id)),
    [eligibleMembers]
  );

  const scopedPayments = useMemo(() => {
    const base = isGroupLeader
      ? payments.filter((p) => eligibleMemberIds.has(p.memberId))
      : payments;
    return base.filter(isEffectivePayment);
  }, [isGroupLeader, payments, eligibleMemberIds]);

  // Dynamic subscription calculations for selectedYear
  const memberYearRows = useMemo(() => {
    return eligibleMembers.map((m) => {
      const sub =
        subscriptions.find((s) => s.memberId === m.id && s.year === selectedYear) ??
        (activeConfig ? createDefaultSubscription(m.id, activeConfig.year, yearConfigs) : undefined);
      const totals = computeMemberYearTotals(sub, activeConfig);
      return { member: m, sub, totals };
    });
  }, [eligibleMembers, subscriptions, selectedYear, activeConfig, yearConfigs]);

  const totalDueYear = useMemo(
    () => addCurrency(...memberYearRows.map((r) => r.totals.totalDue)),
    [memberYearRows]
  );
  const totalCollectedSubsYear = useMemo(
    () => addCurrency(...memberYearRows.map((r) => r.totals.totalPaid)),
    [memberYearRows]
  );
  const totalOverdueYear = useMemo(
    () =>
      addCurrency(
        ...memberYearRows
          .filter((r) => isSubscriptionRowOverdue(r.sub, r.totals, selectedYear, yearConfigs))
          .map((r) => r.totals.remaining)
      ),
    [memberYearRows, selectedYear, yearConfigs]
  );

  const paidMembersCount = useMemo(
    () =>
      memberYearRows.filter(
        (r) =>
          r.sub &&
          toHalalas(r.totals.remaining) === 0 &&
          toHalalas(r.totals.totalDue) > 0
      ).length,
    [memberYearRows]
  );
  const partialCount = useMemo(
    () =>
      memberYearRows.filter(
        (r) =>
          r.sub &&
          toHalalas(r.totals.totalPaid) > 0 &&
          toHalalas(r.totals.remaining) > 0
      ).length,
    [memberYearRows]
  );
  const overdueMembersCount = useMemo(
    () =>
      memberYearRows.filter(
        (r) => isSubscriptionRowOverdue(r.sub, r.totals, selectedYear, yearConfigs)
      ).length,
    [memberYearRows, selectedYear, yearConfigs]
  );

  // Fund-wide balance for selected year only (admin only)
  const yearScopedPayments = useMemo(
    () => scopedPayments.filter((p) => p.year === selectedYear),
    [scopedPayments, selectedYear]
  );
  const yearScopedExpenses = useMemo(
    () => expenses.filter((e) => e.year === selectedYear),
    [expenses, selectedYear]
  );
  const totalYearRevenue = useMemo(
    () => addCurrency(...yearScopedPayments.map((p) => p.amount)),
    [yearScopedPayments]
  );
  const totalYearExpenses = useMemo(
    () => addCurrency(...yearScopedExpenses.map((e) => e.amount)),
    [yearScopedExpenses]
  );
  const currentFundBalance = useMemo(
    () => subtractCurrency(totalYearRevenue, totalYearExpenses),
    [totalYearRevenue, totalYearExpenses]
  );

  const yearPaymentsSum = useMemo(
    () => addCurrency(...yearScopedPayments.map((p) => p.amount)),
    [yearScopedPayments]
  );
  const displayCollectedYear =
    yearPaymentsSum > 0 ? yearPaymentsSum : totalCollectedSubsYear;

  const unpaidTotalCount = partialCount + overdueMembersCount;

  const recentPayments = useMemo(
    () =>
      [...scopedPayments]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5),
    [scopedPayments]
  );
  const recentExpenses = useMemo(
    () =>
      [...expenses]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5),
    [expenses]
  );
  const overdueAlerts = useMemo(
    () =>
      memberYearRows
        .filter((r) => isSubscriptionRowOverdue(r.sub, r.totals, selectedYear, yearConfigs))
        .sort((a, b) => b.totals.remaining - a.totals.remaining)
        .slice(0, 5),
    [memberYearRows, selectedYear, yearConfigs]
  );
  const recentlyAddedMembers = useMemo(
    () =>
      scopedMembers
        .filter((m) => m.memberStatus === 'نشط')
        .sort((a, b) => {
          const timeA = a.createdAt || (a.joinDate ? `${a.joinDate}T00:00:00.000Z` : '');
          const timeB = b.createdAt || (b.joinDate ? `${b.joinDate}T00:00:00.000Z` : '');
          const dateCmp = timeB.localeCompare(timeA);
          return dateCmp !== 0 ? dateCmp : b.serial - a.serial;
        })
        .slice(0, 5),
    [scopedMembers]
  );

  const monthlySeries = useMemo(
    () => buildMonthlyFinancialSeries(scopedPayments, isGroupLeader ? [] : expenses, selectedYear),
    [scopedPayments, expenses, selectedYear, isGroupLeader]
  );

  // Collection performance data
  const collectionSeries = useMemo(
    () => buildCollectionPerformanceSeries(eligibleMembers, scopedPayments, subscriptions, yearConfigs, selectedYear),
    [eligibleMembers, scopedPayments, subscriptions, yearConfigs, selectedYear]
  );

  // Expense categories data
  const expenseCategories = useMemo(
    () => {
      const scopedExp = isGroupLeader ? [] : yearScopedExpenses;
      const categoryMap = new Map<string, number>();
      scopedExp.forEach((e) => {
        categoryMap.set(e.category, (categoryMap.get(e.category) || 0) + e.amount);
      });
      return Array.from(categoryMap.entries())
        .map(([category, amount]) => ({ category, amount }))
        .sort((a, b) => b.amount - a.amount);
    },
    [yearScopedExpenses, isGroupLeader]
  );

  const allShortcuts: {
    id: PageId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'members', label: 'الأعضاء', icon: Users },
    { id: 'subscriptions', label: 'الاشتراكات', icon: CalendarCheck },
    { id: 'payments', label: 'سجل السداد', icon: ReceiptText },
    { id: 'overdue', label: 'المتأخرات', icon: AlertOctagon },
    { id: 'qittat', label: 'القطات', icon: Coins },
    { id: 'marriage-aid', label: 'معونة الزواج', icon: HeartHandshake },
    { id: 'expenses', label: 'المصروفات', icon: Wallet },
    { id: 'reports', label: 'التقارير', icon: FileBarChart2 },
  ];
  const shortcuts = allShortcuts.filter((s) => currentUser.permissions.includes(s.id));

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="لوحة التحكم الرئيسية"
        description={
          isGroupLeader
            ? `مرحباً ${currentUser.name} — عرض إحصائيات ${currentUser.groupName} فقط حسب صلاحيات رئيس المجموعة.`
            : 'نظرة عامة على أداء الصندوق وحركة الاشتراكات والمصروفات والمتأخرات من البيانات الفعلية.'
        }
        action={
          <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
            <select
              value={selectedYear}
              onChange={(e) => {
                hasPickedYearRef.current = true;
                setSelectedYear(Number(e.target.value));
              }}
              className="flex-1 sm:flex-none min-w-[140px] min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-[#123B70] focus:outline-none focus:border-[#2878C8]"
              aria-label="السنة المالية في لوحة التحكم"
            >
              {yearConfigs.map((y) => (
                <option key={y.year} value={y.year}>
                  السنة المالية {y.year}
                </option>
              ))}
            </select>
            {!isGroupLeader && (
              <>
                <button
                  type="button"
                  onClick={() => onNavigate('payments')}
                  className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                >
                  تسجيل سداد جديد
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('reports')}
                  className="flex-1 sm:flex-none min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs sm:text-sm font-semibold transition-colors inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                >
                  التقارير المالية
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Row 1: Primary 4 Financial & Member Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          title={isGroupLeader ? 'أعضاء المجموعة' : 'إجمالي عدد الأعضاء'}
          value={`${scopedMembers.length} عضواً`}
          subtitle={isGroupLeader ? currentUser.groupName : `موزعون على ${groups.length} مجموعات`}
          icon={Users}
          accent="royal"
          onClick={() => onNavigate('members')}
        />
        <StatCard
          title={`الاشتراكات المطلوبة (${selectedYear})`}
          value={formatCurrency(totalDueYear)}
          subtitle={`بمعدل ${formatCurrency(
            activeConfig ? activeConfig.foundingFee + activeConfig.monthlyFee * activeConfig.monthsCount : 0
          )} للعضو`}
          icon={ClipboardList}
          accent="blue"
          onClick={() => onNavigate('subscriptions')}
        />
        <StatCard
          title={`المبالغ المحصلة (${selectedYear})`}
          value={formatCurrency(displayCollectedYear)}
          subtitle="الاشتراكات ورسوم التأسيس المحصلة"
          icon={Wallet}
          accent="green"
          onClick={() => onNavigate('payments')}
        />
        <StatCard
          title={
            isSelectedFutureYear
              ? `المتأخرات المستحقة (${selectedYear})`
              : `إجمالي المتأخرات (${selectedYear})`
          }
          value={formatCurrency(totalOverdueYear)}
          subtitle={
            isSelectedFutureYear && unpaidTotalCount === 0
              ? 'سنة مستقبلية مجدولة بدون متأخرات'
              : `على ${unpaidTotalCount} عضو لديهم مستحقات`
          }
          icon={AlertCircle}
          accent="red"
          onClick={() => onNavigate('overdue')}
        />
      </div>

      {/* Row 2: Operational KPIs */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {!isGroupLeader ? (
          <>
            <StatCard
              title={`الرصيد الحالي للصندوق (${selectedYear})`}
              value={formatCurrency(currentFundBalance)}
              subtitle={`الإيرادات: ${formatCurrency(totalYearRevenue)} · المصروفات: ${formatCurrency(totalYearExpenses)}`}
              icon={Landmark}
              accent={currentFundBalance >= 0 ? 'royal' : 'red'}
              onClick={() => onNavigate('reports')}
            />

            <StatCard
              title={`إجمالي المصروفات (${selectedYear})`}
              value={formatCurrency(totalYearExpenses)}
              subtitle={`عدد السندات: ${yearScopedExpenses.length}`}
              icon={Wallet}
              accent="red"
              onClick={() => onNavigate('expenses')}
            />
          </>
        ) : (
          <>
            <StatCard
              title="المجموعة"
              value={currentUser.groupName}
              subtitle="عرض بيانات المجموعة فقط"
              icon={Layers}
              accent="royal"
            />

            <StatCard
              title={`نسبة التحصيل (${selectedYear})`}
              value={
                totalDueYear > 0
                  ? `${Math.round((totalCollectedSubsYear / totalDueYear) * 100)}%`
                  : '0%'
              }
              subtitle={`المستحق: ${formatCurrency(totalDueYear)} · المحصل: ${formatCurrency(totalCollectedSubsYear)}`}
              icon={Wallet}
              accent="blue"
            />
          </>
        )}

        <StatCard
          title="الأعضاء المسددون"
          value={`${paidMembersCount} عضواً`}
          subtitle="اشتراك السنة مكتمل"
          icon={CheckCircle2}
          accent="green"
          onClick={() => onNavigate('subscriptions')}
        />

        <StatCard
          title="غير المسددين"
          value={`${unpaidTotalCount} عضواً`}
          subtitle={`جزئي: ${partialCount} · متأخر: ${overdueMembersCount}`}
          icon={Clock}
          accent="amber"
          onClick={() => onNavigate('overdue')}
        />
      </div>

      {/* Quick Shortcuts Strip */}
      {shortcuts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
          <div className="text-xs font-bold text-[#4A5568] mb-3">اختصارات الأقسام المهمة</div>
          <div className="grid grid-cols-2 min-[420px]:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {shortcuts.map((sc) => {
              const Icon = sc.icon;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => onNavigate(sc.id)}
                  className="h-full min-h-[72px] flex flex-col items-center justify-center gap-1.5 py-3 px-2 rounded-xl border border-slate-200/80 bg-[#F8FAFC] hover:bg-[#EAF3FC] hover:border-[#2878C8]/50 text-[#172B45] hover:text-[#123B70] transition-colors cursor-pointer"
                >
                  <Icon className="w-5 h-5 text-[#2878C8]" />
                  <span className="text-xs font-semibold whitespace-nowrap">{sc.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Charts Section (Balanced across breakpoints, zero orphan space) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className={isGroupLeader ? 'lg:col-span-12 xl:col-span-6' : 'lg:col-span-7'}>
          <RevenueExpenseChart data={monthlySeries} year={selectedYear} />
        </div>
        <div className={isGroupLeader ? 'lg:col-span-6 xl:col-span-3' : 'lg:col-span-5'}>
          <CollectionPerformanceChart data={collectionSeries} year={selectedYear} />
        </div>
        {!isGroupLeader && (
          <div className="lg:col-span-6">
            <ExpenseCategoryChart items={expenseCategories} />
          </div>
        )}
        <div className={isGroupLeader ? 'lg:col-span-6 xl:col-span-3' : 'lg:col-span-6'}>
          <SubscriptionDonutChart
            paidCount={paidMembersCount}
            partialCount={partialCount}
            overdueCount={overdueMembersCount}
            year={selectedYear}
          />
        </div>
      </div>

      {/* Bottom Operational Panels */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
        {/* Latest Payments (Scoped) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#172B45] truncate">آخر عمليات السداد</h3>
              <p className="text-[11px] text-[#5A687A] truncate">أحدث المدفوعات المسجلة</p>
            </div>
            {currentUser.permissions.includes('payments') && (
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[#2878C8] hover:text-[#123B70] hover:bg-[#EAF3FC] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <span>السجل</span>
                <ArrowUpLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {recentPayments.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5A687A]">
                لا توجد عمليات سداد مسجلة حالياً.
              </div>
            ) : (
              recentPayments.map((pay) => (
                <div key={pay.id} className="px-4 py-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMember(pay.memberId)}
                      className="text-xs sm:text-sm font-bold text-[#123B70] hover:underline truncate block text-right cursor-pointer"
                    >
                      {pay.memberName}
                    </button>
                    <div className="text-[11px] text-[#5A687A] truncate">
                      {pay.year} · <span className="tabular-nums">{pay.date}</span>
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs sm:text-sm font-bold text-[#127C51] tabular-nums">
                      {formatCurrency(pay.amount)}
                    </div>
                    <div className="text-[11px] font-semibold text-[#5A687A]">{pay.status}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Latest Expenses (Admin) */}
        {!isGroupLeader && (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden flex flex-col">
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#172B45] truncate">آخر المصروفات</h3>
                <p className="text-[11px] text-[#5A687A] truncate">أحدث بنود الصرف المعتمدة</p>
              </div>
              {currentUser.permissions.includes('expenses') && (
                <button
                  type="button"
                  onClick={() => onNavigate('expenses')}
                  className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[#2878C8] hover:text-[#123B70] hover:bg-[#EAF3FC] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
                >
                  <span>المصروفات</span>
                  <ArrowUpLeft className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-100 flex-1">
              {recentExpenses.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#5A687A]">لا توجد مصروفات مسجلة.</div>
              ) : (
                recentExpenses.map((exp) => (
                  <div key={exp.id} className="px-4 py-3 flex items-center justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-[#172B45] truncate">
                        {exp.title}
                      </div>
                      <div className="text-[11px] text-[#5A687A] truncate">
                        {exp.category} · <span className="tabular-nums">{exp.date}</span>
                      </div>
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-[#B83838] tabular-nums shrink-0">
                      -{formatCurrency(exp.amount)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Overdue Alerts */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#172B45] truncate">تنبيهات المتأخرات ({selectedYear})</h3>
              <p className="text-[11px] text-[#5A687A] truncate">أعضاء لديهم مبالغ غير مسددة</p>
            </div>
            {currentUser.permissions.includes('overdue') && (
              <button
                type="button"
                onClick={() => onNavigate('overdue')}
                className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[#B83838] hover:bg-[#DC5555]/10 inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <span>المتابعة</span>
                <ArrowUpLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {overdueAlerts.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#127C51] font-semibold">
                {isSelectedFutureYear
                  ? `لا توجد متأخرات مستحقة لسنة ${selectedYear} (سنة مستقبلية مجدولة).`
                  : `جميع الأعضاء مسددون لسنة ${selectedYear}.`}
              </div>
            ) : (
              overdueAlerts.map(({ member, totals }) => (
                <div key={member.id} className="px-4 py-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMember(member.id)}
                      className="text-xs sm:text-sm font-bold text-[#123B70] hover:underline truncate block text-right cursor-pointer"
                    >
                      {member.name}
                    </button>
                    <div className="text-[11px] text-[#5A687A] truncate">{member.groupName}</div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs font-bold text-[#B83838] tabular-nums">
                      {formatCurrency(totals.remaining)}
                    </div>
                    <div className="text-[11px] text-[#5A687A]">متبقي</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recently Added Members */}
        <div
          className={`bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden flex flex-col ${
            isGroupLeader ? 'md:col-span-2 xl:col-span-2' : ''
          }`}
        >
          <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <UserPlus className="w-4 h-4 text-[#2878C8] shrink-0" />
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#172B45] truncate">
                  آخر الأعضاء المضافين حديثاً
                </h3>
                <p className="text-[11px] text-[#5A687A] truncate">الأحدث انضماماً حسب التاريخ</p>
              </div>
            </div>
            {currentUser.permissions.includes('members') && (
              <button
                type="button"
                onClick={() => onNavigate('members')}
                className="min-h-[44px] px-2.5 rounded-lg text-xs font-semibold text-[#2878C8] hover:text-[#123B70] hover:bg-[#EAF3FC] inline-flex items-center gap-1 cursor-pointer shrink-0 transition-colors"
              >
                <span>الأعضاء</span>
                <ArrowUpLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {recentlyAddedMembers.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#5A687A]">
                لا يوجد أعضاء مضافون حالياً.
              </div>
            ) : (
              recentlyAddedMembers.map((mem) => (
                <div key={mem.id} className="px-4 py-3 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onSelectMember(mem.id)}
                      className="text-xs sm:text-sm font-bold text-[#123B70] hover:underline truncate block text-right cursor-pointer"
                    >
                      {mem.name}
                    </button>
                    <div className="text-[11px] text-[#5A687A] truncate">
                      {mem.groupName} · <span className="tabular-nums">{mem.nationalId}</span>
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <StatusIndicator label={mem.joinDate || mem.createdAt?.slice(0, 10) || '—'} tone="info" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
