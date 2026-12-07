import React, { useState, useMemo } from 'react';
import { formatCurrency } from '../../utils/formatters';

export function RevenueExpenseChart({
  data,
  year,
}: {
  data: { month: string; revenue: number; expenses: number }[];
  year: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const rawMax = Math.max(...data.map((d) => Math.max(d.revenue, d.expenses)), 0);
  const stepUnit = rawMax <= 900 ? 300 : rawMax <= 3000 ? 1000 : Math.ceil(rawMax / 3 / 500) * 500;
  const maxVal = Math.max(stepUnit * 3, 900);
  const ySteps = [0, stepUnit, stepUnit * 2, stepUnit * 3];

  const activeItem = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] h-full flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-[#172B45] font-display">مخطط الإيرادات والمصروفات</h3>
          <p className="text-xs text-[#4A5568] mt-0.5 tabular-nums">
            حركة التحصيل والمصروفات خلال أشهر سنة {year}
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs font-medium text-[#172B45]">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#2878C8]" />
            <span>الإيرادات</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#E99A35]" />
            <span>المصروفات</span>
          </div>
        </div>
      </div>

      {/* Selected month summary bar on touch/mobile */}
      {activeItem && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-[#EAF3FC] border border-[#2878C8]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#123B70]">
            {activeItem.month} {year}
          </span>
          <div className="flex items-center gap-4 tabular-nums">
            <span className="font-bold text-[#2878C8]">
              الإيرادات: {formatCurrency(activeItem.revenue)}
            </span>
            <span className="font-bold text-[#9E5F11]">
              المصروفات: {formatCurrency(activeItem.expenses)}
            </span>
          </div>
        </div>
      )}

      <p className="sm:hidden text-[11px] text-[#5A687A] mb-2">
        اضغط على أي شهر لعرض التفاصيل أو مرّر أفقياً
      </p>
      <div className="relative overflow-x-auto pb-1">
        <div className="min-w-[440px] sm:min-w-[520px]">
          <div className="relative h-56 sm:h-60 flex items-end gap-1.5 sm:gap-2 pt-6 pr-12 sm:pr-14 pl-2">
            {/* Y-axis grid lines */}
            <div className="absolute inset-0 right-12 sm:right-14 left-2 top-6 bottom-7 pointer-events-none flex flex-col justify-between">
              {[...ySteps].reverse().map((step) => (
                <div
                  key={step}
                  className="relative flex items-center w-full border-t border-dashed border-slate-200"
                >
                  <span className="absolute -right-12 sm:-right-14 text-[11px] text-[#4A5568] tabular-nums w-11 sm:w-12 text-left">
                    {step.toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </div>

            {/* Bars */}
            {data.map((item, idx) => {
              const revH = Math.round((item.revenue / maxVal) * 100);
              const expH = Math.round((item.expenses / maxVal) * 100);
              const isHovered = hoveredIdx === idx;

              return (
                <button
                  key={item.month}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx((prev) => (prev === idx ? null : idx))}
                  className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                  aria-label={`${item.month}: الإيرادات ${formatCurrency(item.revenue)}، المصروفات ${formatCurrency(item.expenses)}`}
                >
                  {isHovered && (
                    <div className="hidden sm:block absolute -top-2 z-20 bg-[#123B70] text-white rounded-lg px-2.5 py-1.5 text-[11px] shadow-lg whitespace-nowrap pointer-events-none text-right">
                      <div className="font-bold mb-0.5">
                        {item.month} {year}
                      </div>
                      <div className="tabular-nums text-[#93C5FD]">
                        الإيرادات: {formatCurrency(item.revenue)}
                      </div>
                      <div className="tabular-nums text-[#FCD34D]">
                        المصروفات: {formatCurrency(item.expenses)}
                      </div>
                    </div>
                  )}

                  <div
                    className={`w-full h-[calc(100%-28px)] flex items-end justify-center gap-1 px-0.5 rounded-t-md transition-colors ${
                      isHovered ? 'bg-[#EAF3FC]/70' : ''
                    }`}
                  >
                    <div
                      className="w-3 sm:w-3.5 rounded-t-md bg-[#2878C8] group-hover:bg-[#123B70] transition-all duration-150"
                      style={{ height: `${item.revenue > 0 ? Math.max(revH, 4) : 0}%` }}
                    />
                    <div
                      className="w-2.5 sm:w-3 rounded-t-md bg-[#E99A35] group-hover:bg-[#d18626] transition-all duration-150"
                      style={{ height: `${item.expenses > 0 ? Math.max(expH, 4) : 0}%` }}
                    />
                  </div>

                  <span
                    className={`mt-2 h-5 text-[11px] font-medium whitespace-nowrap ${
                      isHovered ? 'text-[#123B70] font-bold' : 'text-[#4A5568]'
                    }`}
                  >
                    {item.month}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

export function SubscriptionDonutChart({
  paidCount,
  partialCount,
  overdueCount,
  year,
}: {
  paidCount: number;
  partialCount: number;
  overdueCount: number;
  year: number;
}) {
  const sum = paidCount + partialCount + overdueCount;
  const paidPct = sum === 0 ? 0 : Math.round((paidCount / sum) * 100);
  const partialPct = sum === 0 ? 0 : Math.round((partialCount / sum) * 100);
  const overduePct = sum === 0 ? 0 : Math.max(0, 100 - paidPct - partialPct);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  const paidDash = (paidPct / 100) * circumference;
  const partialDash = (partialPct / 100) * circumference;
  const overdueDash = (overduePct / 100) * circumference;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] h-full flex flex-col justify-between">
      <div>
        <h3 className="text-base font-bold text-[#172B45] font-display">حالة الاشتراكات</h3>
        <p className="text-xs text-[#4A5568] mt-0.5 tabular-nums">
          توزيع التزام الأعضاء للسنة المالية {year}
        </p>
      </div>

      <div className="my-5 flex items-center justify-center">
        <div className="relative w-40 h-40 sm:w-44 sm:h-44 flex items-center justify-center">
          <svg className="w-full h-full -rotate-90" viewBox="0 0 150 150" aria-hidden="true">
            <circle
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth="18"
            />
            {sum > 0 && (
              <>
                <circle
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke="#16A36A"
                  strokeWidth="18"
                  strokeDasharray={`${paidDash} ${circumference}`}
                  strokeDashoffset={0}
                  strokeLinecap="butt"
                />
                <circle
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke="#E99A35"
                  strokeWidth="18"
                  strokeDasharray={`${partialDash} ${circumference}`}
                  strokeDashoffset={-paidDash}
                  strokeLinecap="butt"
                />
                <circle
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke="#DC5555"
                  strokeWidth="18"
                  strokeDasharray={`${overdueDash} ${circumference}`}
                  strokeDashoffset={-(paidDash + partialDash)}
                  strokeLinecap="butt"
                />
              </>
            )}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-2xl font-bold text-[#172B45] tabular-nums">{paidPct}%</span>
            <span className="text-[11px] font-medium text-[#4A5568]">نسبة الالتزام</span>
          </div>
        </div>
      </div>

      <div className="space-y-2.5 pt-3 border-t border-slate-100 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#172B45] font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#16A36A] shrink-0" />
            <span>مسددون بالكامل</span>
          </div>
          <span className="font-bold text-[#172B45] tabular-nums">
            {paidCount} عضو ({paidPct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#172B45] font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#E99A35] shrink-0" />
            <span>سداد جزئي</span>
          </div>
          <span className="font-bold text-[#172B45] tabular-nums">
            {partialCount} عضو ({partialPct}%)
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#172B45] font-medium">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#DC5555] shrink-0" />
            <span>متأخرون عن السداد</span>
          </div>
          <span className="font-bold text-[#B83838] tabular-nums">
            {overdueCount} عضو ({overduePct}%)
          </span>
        </div>
      </div>
    </div>
  );
}

export function ExpenseCategoryChart({
  items,
}: {
  items: { category: string; amount: number }[];
}) {
  const sum = useMemo(() => items.reduce((acc, item) => acc + item.amount, 0), [items]);
  const colors = ['#123B70', '#2878C8', '#4A90D9', '#E99A35', '#16A36A'];

  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] h-full">
      <div className="mb-4">
        <h3 className="text-base font-bold text-[#172B45] font-display">توزيع المصروفات حسب التصنيف</h3>
        <p className="text-xs text-[#4A5568] mt-0.5">نسبة كل بند من إجمالي مصروفات الصندوق</p>
      </div>

      {items.length === 0 || sum === 0 ? (
        <div className="py-10 text-center text-xs text-[#4A5568]">
          لا توجد مصروفات مطابقة للتصفية الحالية.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, idx) => {
            const pct = sum > 0 ? Math.round((item.amount / sum) * 100) : 0;
            return (
              <div key={item.category}>
                <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                  <span className="font-semibold text-[#172B45] truncate">{item.category}</span>
                  <span className="text-[#4A5568] tabular-nums shrink-0">
                    <strong className="text-[#172B45]">{formatCurrency(item.amount)}</strong> ({pct}%)
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(pct, 3)}%`,
                      backgroundColor: colors[idx % colors.length],
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function CollectionPerformanceChart({
  data,
  year,
}: {
  data: { month: string; due: number; collected: number; rate: number }[];
  year: number;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const ySteps = [0, 25, 50, 75, 100];
  const maxMoney = Math.max(...data.map((d) => Math.max(d.due, d.collected)), 1);
  const activeItem = hoveredIdx !== null ? data[hoveredIdx] : null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] h-full flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <h3 className="text-base font-bold text-[#172B45] font-display">أداء التحصيل الشهري</h3>
          <p className="text-xs text-[#4A5568] mt-0.5 tabular-nums">
            نسبة التحصيل والمستحق مقابل المحصل خلال سنة {year}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs font-medium text-[#172B45]">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#16A36A]" />
            <span>نسبة التحصيل</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#2878C8]/60" />
            <span>المستحق</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#127C51]" />
            <span>المحصل</span>
          </div>
        </div>
      </div>

      {activeItem && (
        <div className="mb-3 px-3 py-2 rounded-xl bg-[#EAF3FC] border border-[#2878C8]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-[#123B70]">
            {activeItem.month} {year} — {activeItem.rate}%
          </span>
          <div className="flex flex-wrap items-center gap-3 tabular-nums">
            <span className="font-bold text-[#2878C8]">
              المستحق: {formatCurrency(activeItem.due)}
            </span>
            <span className="font-bold text-[#127C51]">
              المحصل: {formatCurrency(activeItem.collected)}
            </span>
          </div>
        </div>
      )}

      <p className="sm:hidden text-[11px] text-[#5A687A] mb-2">
        اضغط على أي شهر لعرض نسبة التحصيل أو مرّر أفقياً
      </p>
      <div className="relative overflow-x-auto pb-1">
        <div className="min-w-[440px] sm:min-w-[520px]">
          <div className="relative h-56 sm:h-60 flex items-end gap-1.5 sm:gap-2 pt-6 pr-11 sm:pr-12 pl-2">
            {/* Y-axis grid lines */}
            <div className="absolute inset-0 right-12 left-2 top-6 bottom-7 pointer-events-none flex flex-col justify-between">
              {[...ySteps].reverse().map((step) => (
                <div
                  key={step}
                  className="relative flex items-center w-full border-t border-dashed border-slate-200"
                >
                  <span className="absolute -right-12 text-[11px] text-[#4A5568] tabular-nums w-10 text-left">
                    {step}%
                  </span>
                </div>
              ))}
            </div>

            {/* Overlay SVG rate polyline aligned to plot area */}
            <div className="absolute right-12 left-2 top-6 bottom-7 pointer-events-none z-10">
              <svg className="w-full h-full overflow-visible" viewBox="0 0 540 200" preserveAspectRatio="none">
                <polyline
                  fill="none"
                  stroke="#16A36A"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={data
                    .map((item, idx) => {
                      const stepW = 540 / Math.max(data.length, 1);
                      const x = stepW * idx + stepW / 2;
                      const y = (1 - Math.min(100, Math.max(0, item.rate)) / 100) * 190 + 5;
                      return `${x},${y}`;
                    })
                    .join(' ')}
                />
                {data.map((item, idx) => {
                  const stepW = 540 / Math.max(data.length, 1);
                  const x = stepW * idx + stepW / 2;
                  const y = (1 - Math.min(100, Math.max(0, item.rate)) / 100) * 190 + 5;
                  return (
                    <circle
                      key={item.month}
                      cx={x}
                      cy={y}
                      r={hoveredIdx === idx ? 5 : 3.5}
                      fill="#16A36A"
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                  );
                })}
              </svg>
            </div>

            {/* Monthly Columns */}
            {data.map((item, idx) => {
              const dueH = Math.round((item.due / maxMoney) * 100);
              const collectedH = Math.round((item.collected / maxMoney) * 100);
              const isHovered = hoveredIdx === idx;

              return (
                <button
                  key={item.month}
                  type="button"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setHoveredIdx((prev) => (prev === idx ? null : idx))}
                  className="relative flex-1 h-full flex flex-col justify-end items-center group cursor-pointer focus:outline-none"
                  aria-label={`${item.month}: نسبة التحصيل ${item.rate}%`}
                >
                  {isHovered && (
                    <div className="hidden sm:block absolute -top-2 z-20 bg-[#123B70] text-white rounded-lg px-2.5 py-1.5 text-[11px] shadow-lg whitespace-nowrap pointer-events-none text-right">
                      <div className="font-bold mb-0.5">
                        {item.month} {year} ({item.rate}%)
                      </div>
                      <div className="tabular-nums text-[#93C5FD]">
                        المستحق: {formatCurrency(item.due)}
                      </div>
                      <div className="tabular-nums text-[#6EE7B7]">
                        المحصل: {formatCurrency(item.collected)}
                      </div>
                    </div>
                  )}

                  <div
                    className={`w-full h-[calc(100%-28px)] flex items-end justify-center gap-1 px-0.5 rounded-t-md transition-colors ${
                      isHovered ? 'bg-[#EAF3FC]/70' : ''
                    }`}
                  >
                    <div
                      className="w-3 sm:w-3.5 rounded-t-md bg-[#2878C8]/45 transition-all duration-150"
                      style={{ height: `${item.due > 0 ? Math.max(dueH, 4) : 0}%` }}
                    />
                    <div
                      className="w-2.5 sm:w-3 rounded-t-md bg-[#127C51] transition-all duration-150"
                      style={{ height: `${item.collected > 0 ? Math.max(collectedH, 4) : 0}%` }}
                    />
                  </div>
                  <span
                    className={`mt-2 h-5 text-[11px] font-medium whitespace-nowrap ${
                      isHovered ? 'text-[#123B70] font-bold' : 'text-[#4A5568]'
                    }`}
                  >
                    {item.month}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
