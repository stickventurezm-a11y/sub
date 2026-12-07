import React, { useState, useMemo } from 'react';
import {
  AlertOctagon,
  Users,
  TrendingUp,
  Layers,
  Search,
  CheckCircle2,
  ShieldAlert,
  CalendarDays,
  CreditCard,
  X,
} from 'lucide-react';
import {
  Group,
  Member,
  PageId,
  SystemUser,
  YearConfig,
  Due,
} from '../types';
import { EmptyState, PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import {
  addCurrency,
  formatCurrency,
  isEligibleForFund,
} from '../utils/formatters';
import {
  getEffectiveCurrentYear,
  summarizeCrossYearOverdue,
} from '../utils/financialYears';

export function OverduePage({
  members,
  groups,
  dues,
  yearConfigs,
  currentUser,
  onSelectMember,
  onNavigate,
  onPayMemberYear,
}: {
  members: Member[];
  groups: Group[];
  dues: Due[];
  yearConfigs: YearConfig[];
  currentUser: SystemUser;
  onSelectMember: (memberId: string) => void;
  onNavigate: (page: PageId) => void;
  onPayMemberYear?: (memberId: string, year?: number) => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const canRecordPayment = currentUser.role === 'مدير الصندوق' && Boolean(onPayMemberYear);
  const scopedMembers = isGroupLeader
    ? currentUser.groupId
      ? members.filter((m) => m.groupId === currentUser.groupId)
      : []
    : members;

  // Eligible members for fund (15+ years old)
  const eligibleMembers = scopedMembers.filter((m) => isEligibleForFund(m.birthDate));

  const [yearFilter, setYearFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [memberSearch, setMemberSearch] = useState<string>('');

  // Get overdue dues for eligible members only
  const eligibleMemberIds = useMemo(
    () => new Set(eligibleMembers.map((m) => m.id)),
    [eligibleMembers]
  );
  const eligibleScopedDues = useMemo(
    () => dues.filter((d) => eligibleMemberIds.has(d.memberId)),
    [dues, eligibleMemberIds]
  );
  const overdueDues = useMemo(
    () =>
      eligibleScopedDues.filter(
        (d) =>
          d.amountRemaining > 0 &&
          d.status !== 'paid' &&
          d.status !== 'upcoming'
      ),
    [eligibleScopedDues]
  );

  const effectiveCurrentYear = useMemo(
    () => getEffectiveCurrentYear(yearConfigs),
    [yearConfigs]
  );

  const crossYearSummary = useMemo(
    () =>
      summarizeCrossYearOverdue({
        dues: eligibleScopedDues,
        yearConfigs,
        referenceYear: effectiveCurrentYear,
      }),
    [eligibleScopedDues, yearConfigs, effectiveCurrentYear]
  );

  // Group by member + year
  const overdueGroups = useMemo(() => {
    const groupsMap = new Map<string, {
      member: Member;
      year: number;
      dues: Due[];
      totalRemaining: number;
      totalDue: number;
      totalPaid: number;
      foundingRemaining: number;
      overdueMonths: string[];
      foundingStatus: string;
    }>();

    for (const due of overdueDues) {
      const member = eligibleMembers.find((m) => m.id === due.memberId);
      if (!member) continue;

      const key = `${due.memberId}_${due.year}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          member,
          year: due.year,
          dues: [],
          totalRemaining: 0,
          totalDue: 0,
          totalPaid: 0,
          foundingRemaining: 0,
          overdueMonths: [],
          foundingStatus: 'paid',
        });
      }

      const group = groupsMap.get(key)!;
      group.dues.push(due);
      group.totalRemaining = addCurrency(group.totalRemaining, due.amountRemaining);
      group.totalDue = addCurrency(group.totalDue, due.amountDue);
      group.totalPaid = addCurrency(group.totalPaid, due.amountPaid);

      if (due.type === 'founding') {
        group.foundingRemaining = addCurrency(group.foundingRemaining, due.amountRemaining);
        group.foundingStatus = due.status;
      } else if (due.type === 'monthly' && due.status !== 'paid') {
        const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
        group.overdueMonths.push(monthNames[due.monthKey ?? 0] ?? `شهر ${(due.monthKey ?? 0) + 1}`);
      }
    }

    return Array.from(groupsMap.values());
  }, [overdueDues, eligibleMembers]);

  const filteredGroups = overdueGroups
    .filter((group) => {
      const q = memberSearch.trim();
      const matchesSearch =
        !q ||
        group.member.name.includes(q) ||
        group.member.nationalId.includes(q) ||
        group.member.groupName.includes(q);
      const matchesYear = yearFilter === 'all' || String(group.year) === yearFilter;
      const matchesGroup = groupFilter === 'all' || group.member.groupId === groupFilter;
      const statusLabel = group.totalPaid > 0 ? 'مسدد جزئياً' : 'متأخر';
      const matchesStatus = statusFilter === 'all' || statusLabel === statusFilter;
      return matchesSearch && matchesYear && matchesGroup && matchesStatus;
    })
    .sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.totalRemaining - a.totalRemaining;
    });

  const totalOverdueSum = addCurrency(...filteredGroups.map((g) => g.totalRemaining));
  const uniqueOverdueMembers = new Set(filteredGroups.map((g) => g.member.id)).size;
  const highestOverdue = filteredGroups.reduce(
    (max, g) => Math.max(max, g.totalRemaining),
    0
  );

  const groupCounts: Record<string, number> = {};
  filteredGroups.forEach((g) => {
    groupCounts[g.member.groupName] = addCurrency(
      groupCounts[g.member.groupName] || 0,
      g.totalRemaining
    );
  });
  const topOverdueGroup =
    Object.entries(groupCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'لا يوجد';

  const hasFilters = yearFilter !== 'all' || groupFilter !== 'all' || statusFilter !== 'all' || memberSearch.trim();

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="المتأخرات"
        description="متابعة المتأخرات لكل عضو وسنة مالية بشكل مستقل (رسوم التأسيس والأشهر غير المسددة)."
        action={
          <>
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setYearFilter('all');
                  setGroupFilter('all');
                  setStatusFilter('all');
                  setMemberSearch('');
                }}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#DC5555] text-[#B83838] text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <X className="w-4 h-4" />
                <span>مسح الفلاتر</span>
              </button>
            )}
            {currentUser.permissions.includes('payments') && (
              <button
                type="button"
                onClick={() => onNavigate('payments')}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center"
              >
                الانتقال لتسجيل سداد
              </button>
            )}
          </>
        }
      />

      {isGroupLeader && (
        <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#123B70]">
          <ShieldAlert className="w-4 h-4 text-[#2878C8] shrink-0" />
          <span>
            تظهر هنا متأخرات أعضاء <strong>{currentUser.groupName}</strong> فقط للمتابعة.
          </span>
        </div>
      )}

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          title="إجمالي المتأخرات"
          value={formatCurrency(totalOverdueSum)}
          subtitle={yearFilter === 'all' ? 'لجميع السنوات المالية' : `للسنة المالية ${yearFilter}`}
          icon={AlertOctagon}
          accent="red"
        />
        <StatCard
          title="عدد الأعضاء المتأخرين"
          value={`${uniqueOverdueMembers} عضو`}
          subtitle={`${filteredGroups.length} سجل سنة مالية غير مكتمل`}
          icon={Users}
          accent="amber"
        />
        <StatCard
          title="أعلى مبلغ متأخر"
          value={formatCurrency(highestOverdue)}
          subtitle="أعلى رصيد مستحق في سجل واحد"
          icon={TrendingUp}
          accent="royal"
        />
        <StatCard
          title="أكثر مجموعة متأخرة"
          value={topOverdueGroup.replace('مجموعة ', '')}
          subtitle="الأعلى في إجمالي المبالغ المتبقية"
          icon={Layers}
          accent="blue"
        />
      </div>

      {/* Independent Current Year vs Prior Years Overdue Breakdown */}
      {(crossYearSummary.currentYearRemaining > 0 || crossYearSummary.priorYearsOverdue > 0) && (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#123B70] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-bold text-[#172B45]">
                فصل التزامات السنة الحالية عن متأخرات السنوات السابقة
              </div>
              <div className="text-[11px] text-[#5A687A] mt-0.5">
                تبقى كل سنة مستقلة تماماً دون ترحيل مكرر للمبالغ؛ اضغط على أي سنة للتصفية.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {effectiveCurrentYear !== undefined && (
              <button
                type="button"
                onClick={() => setYearFilter(String(effectiveCurrentYear))}
                className={`px-3 py-2 rounded-xl border font-bold tabular-nums transition-colors cursor-pointer ${
                  yearFilter === String(effectiveCurrentYear)
                    ? 'bg-[#123B70] text-white border-[#123B70]'
                    : 'bg-[#F8FAFC] hover:bg-[#EAF3FC] text-[#123B70] border-slate-200'
                }`}
              >
                السنة الحالية ({effectiveCurrentYear}): {formatCurrency(crossYearSummary.currentYearRemaining)}
              </button>
            )}
            <span className="px-3 py-2 rounded-xl bg-[#FDF2F2] border border-[#DC5555]/25 text-[#B83838] font-bold tabular-nums">
              متأخرات السنوات السابقة: {formatCurrency(crossYearSummary.priorYearsOverdue)}
            </span>
            {crossYearSummary.priorYearsBreakdown.map((py) => (
              <button
                key={py.year}
                type="button"
                onClick={() => setYearFilter(String(py.year))}
                className={`px-2.5 py-2 rounded-xl border font-semibold tabular-nums transition-colors cursor-pointer ${
                  yearFilter === String(py.year)
                    ? 'bg-[#B83838] text-white border-[#B83838]'
                    : 'bg-white hover:bg-[#FDF2F2] text-[#B83838] border-[#DC5555]/30'
                }`}
              >
                سنة {py.year}: {formatCurrency(py.remaining)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div
        className={`bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] grid grid-cols-1 sm:grid-cols-2 ${
          isGroupLeader ? 'lg:grid-cols-3' : 'lg:grid-cols-4'
        } gap-3`}
      >
        <div className={`relative ${isGroupLeader ? 'sm:col-span-2 lg:col-span-1' : ''}`}>
          <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={memberSearch}
            onChange={(e) => setMemberSearch(e.target.value)}
            placeholder="ابحث باسم العضو أو الهوية..."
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

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
        >
          <option value="all">جميع السنوات المالية</option>
          {yearConfigs.map((y) => (
            <option key={y.year} value={String(y.year)}>
              السنة المالية {y.year}
            </option>
          ))}
        </select>

        {!isGroupLeader && (
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
          >
            <option value="all">جميع المجموعات</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
        >
          <option value="all">جميع الحالات</option>
          <option value="متأخر">متأخر (لم يسدد)</option>
          <option value="مسدد جزئياً">مسدد جزئياً</option>
        </select>
      </div>

      {filteredGroups.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="لا توجد متأخرات مطابقة"
          description="جميع الأعضاء ضمن هذا النطاق مسددون لالتزاماتهم بالكامل."
        />
      ) : (
        <>
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                    <th className="py-3.5 px-4">اسم العضو</th>
                    <th className="py-3.5 px-4">المجموعة</th>
                    <th className="py-3.5 px-4">السنة</th>
                    <th className="py-3.5 px-4">متبقي التأسيس</th>
                    <th className="py-3.5 px-4 text-center">الأشهر المتبقية</th>
                    <th className="py-3.5 px-4">تفصيل الأشهر</th>
                    <th className="py-3.5 px-4">المستحق</th>
                    <th className="py-3.5 px-4">المسدد</th>
                    <th className="py-3.5 px-4">المتبقي</th>
                    <th className="py-3.5 px-4">الحالة</th>
                    {canRecordPayment && <th className="py-3.5 px-4 text-center">سداد</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredGroups.map((group) => {
                    const statusLabel = group.totalPaid > 0 ? 'مسدد جزئياً' : 'متأخر';
                    return (
                      <tr key={`${group.member.id}-${group.year}`} className="hover:bg-[#F8FAFC]">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onSelectMember(group.member.id)}
                            className="font-bold text-[#123B70] hover:text-[#2878C8] hover:underline cursor-pointer"
                          >
                            {group.member.name}
                          </button>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#172B45] whitespace-nowrap">
                          {group.member.groupName}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-bold text-[#123B70] tabular-nums whitespace-nowrap">
                          <span>{group.year}</span>
                          {effectiveCurrentYear !== undefined && group.year !== effectiveCurrentYear && (
                            <span className="mr-1.5 inline-block px-1.5 py-0.5 rounded bg-[#FDF2F2] text-[#B83838] text-[10px] font-semibold">
                              سنة سابقة
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold tabular-nums whitespace-nowrap">
                          {group.foundingRemaining > 0 ? (
                            <span className="text-[#B83838]">
                              {formatCurrency(group.foundingRemaining)}
                            </span>
                          ) : (
                            <span className="text-[#127C51]">مسددة</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center font-bold text-[#B83838] tabular-nums whitespace-nowrap">
                          {group.overdueMonths.length} شهر
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#5A687A] max-w-[200px]">
                          {group.overdueMonths.length > 0 ? group.overdueMonths.join('، ') : '—'}
                        </td>
                        <td className="py-3.5 px-4 font-semibold tabular-nums whitespace-nowrap">
                          {formatCurrency(group.totalDue)}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#127C51] tabular-nums whitespace-nowrap">
                          {formatCurrency(group.totalPaid)}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#B83838] tabular-nums whitespace-nowrap">
                          {formatCurrency(group.totalRemaining)}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusIndicator
                            label={statusLabel}
                            tone={statusLabel === 'متأخر' ? 'danger' : 'warning'}
                          />
                        </td>
                        {canRecordPayment && (
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onPayMemberYear?.(group.member.id, group.year)}
                              className="min-h-[36px] px-3 rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                              <span>تسجيل سداد</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredGroups.map((group) => {
              const statusLabel = group.totalPaid > 0 ? 'مسدد جزئياً' : 'متأخر';
              return (
                <div
                  key={`${group.member.id}-${group.year}`}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectMember(group.member.id)}
                        className="text-sm font-bold text-[#123B70] text-right truncate block cursor-pointer"
                      >
                        {group.member.name}
                      </button>
                      <div className="text-xs text-[#5A687A] truncate mt-0.5">
                        {group.member.groupName} · <strong className="text-[#123B70] tabular-nums">سنة {group.year}</strong>
                      </div>
                    </div>
                    <StatusIndicator
                      label={statusLabel}
                      tone={statusLabel === 'متأخر' ? 'danger' : 'warning'}
                    />
                  </div>
                  <div className="text-xs text-[#5A687A] leading-relaxed">
                    التأسيس المتبقي:{' '}
                    <strong className="text-[#172B45] tabular-nums">
                      {formatCurrency(group.foundingRemaining)}
                    </strong>{' '}
                    · الأشهر المتبقية:{' '}
                    <strong className="text-[#B83838] tabular-nums">
                      {group.overdueMonths.length}
                    </strong>
                    {group.overdueMonths.length > 0 && (
                      <div className="mt-1 text-[11px] text-[#5A687A]">
                        الأشهر: {group.overdueMonths.join('، ')}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAFC] text-center text-xs tabular-nums">
                    <div className="flex min-[360px]:block items-center justify-between">
                      <div className="text-[#5A687A] text-[11px]">المستحق</div>
                      <div className="font-bold text-[#172B45]">{formatCurrency(group.totalDue)}</div>
                    </div>
                    <div className="flex min-[360px]:block items-center justify-between">
                      <div className="text-[#5A687A] text-[11px]">المسدد</div>
                      <div className="font-bold text-[#127C51]">{formatCurrency(group.totalPaid)}</div>
                    </div>
                    <div className="flex min-[360px]:block items-center justify-between">
                      <div className="text-[#5A687A] text-[11px]">المتبقي</div>
                      <div className="font-bold text-[#B83838]">{formatCurrency(group.totalRemaining)}</div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectMember(group.member.id)}
                      className="flex-1 min-h-[44px] rounded-xl bg-[#EAF3FC] text-[#123B70] text-xs font-bold inline-flex items-center justify-center cursor-pointer active:scale-[0.98]"
                    >
                      عرض سجل العضو
                    </button>
                    {canRecordPayment && (
                      <button
                        type="button"
                        onClick={() => onPayMemberYear?.(group.member.id, group.year)}
                        className="flex-1 min-h-[44px] rounded-xl bg-[#2878C8] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>تسجيل سداد</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}