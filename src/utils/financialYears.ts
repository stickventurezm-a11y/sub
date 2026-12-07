import {
  Due,
  DueType,
  Member,
  MemberYearSubscription,
  MonthCellStatus,
  PaymentAllocation,
  PaymentRecord,
  YearCalendarType,
  YearConfig,
  YearStatus,
} from '../types';
import {
  ARABIC_MONTHS,
  addCurrency,
  fromHalalas,
  isEffectivePayment,
  isEligibleForFund,
  roundCurrency,
  subtractCurrency,
  toHalalas,
} from './formatters';

export const MIN_SUPPORTED_YEAR = 1300;
export const MAX_SUPPORTED_YEAR = 2200;

export function inferCalendarType(year: number): YearCalendarType {
  return year < 1700 ? 'هجري' : 'ميلادي';
}

export function inferDefaultYearStatus(
  year: number,
  existingConfigs: YearConfig[] = []
): YearStatus {
  const currentCfg = existingConfigs.find((y) => y.isCurrent) ??
    existingConfigs.find((y) => y.status === 'نشطة');

  if (!currentCfg) {
    return 'نشطة';
  }

  // Only compare numeric ordering within the same calendar family (Hijri vs Gregorian)
  const calType = inferCalendarType(year);
  const currentCalType = currentCfg.calendarType ?? inferCalendarType(currentCfg.year);
  if (calType === currentCalType) {
    if (year > currentCfg.year) return 'قادمة';
    if (year < currentCfg.year) return 'مغلقة';
    return 'نشطة';
  }

  return 'نشطة';
}

export function resolveYearStatus(
  cfg: YearConfig | undefined,
  existingConfigs: YearConfig[] = []
): YearStatus {
  if (!cfg) return 'نشطة';
  if (cfg.isCurrent) return 'نشطة';
  if (cfg.status === 'نشطة' || cfg.status === 'مغلقة' || cfg.status === 'قادمة') {
    return cfg.status;
  }
  const currentCfg = existingConfigs.find((y) => y.isCurrent) ??
    existingConfigs.find((y) => y.status === 'نشطة');
  if (currentCfg) {
    const calA = cfg.calendarType ?? inferCalendarType(cfg.year);
    const calB = currentCfg.calendarType ?? inferCalendarType(currentCfg.year);
    if (calA === calB) {
      if (cfg.year > currentCfg.year) return 'قادمة';
      if (cfg.year < currentCfg.year) return 'مغلقة';
    }
  }
  return 'نشطة';
}

export function getEffectiveCurrentYear(yearConfigs: YearConfig[]): number | undefined {
  if (yearConfigs.length === 0) return undefined;
  const explicitlyCurrent = yearConfigs.find((y) => y.isCurrent === true);
  if (explicitlyCurrent) return explicitlyCurrent.year;

  const activeYears = yearConfigs
    .filter((y) => y.status === 'نشطة')
    .sort((a, b) => b.year - a.year);
  if (activeYears.length > 0) return activeYears[0].year;

  const nonFuture = yearConfigs
    .filter((y) => y.status !== 'قادمة')
    .sort((a, b) => b.year - a.year);
  if (nonFuture.length > 0) return nonFuture[0].year;

  return [...yearConfigs].sort((a, b) => a.year - b.year)[0].year;
}

export function isYearScheduledFuture(
  year: number,
  yearConfigs: YearConfig[] = []
): boolean {
  const cfg = yearConfigs.find((y) => y.year === year);
  if (cfg) {
    return resolveYearStatus(cfg, yearConfigs) === 'قادمة';
  }
  const currentYear = getEffectiveCurrentYear(yearConfigs);
  if (currentYear === undefined) return false;
  if (inferCalendarType(year) !== inferCalendarType(currentYear)) return false;
  return year > currentYear;
}

export function validateYearConfigInput(
  input: Partial<YearConfig>,
  existingConfigs: YearConfig[] = [],
  options?: { isEdit?: boolean }
): { ok: true; normalized: YearConfig } | { ok: false; error: string } {
  const year = Number(input.year);
  if (!Number.isInteger(year) || year < MIN_SUPPORTED_YEAR || year > MAX_SUPPORTED_YEAR) {
    return {
      ok: false,
      error: `يرجى إدخال سنة مالية صحيحة بين ${MIN_SUPPORTED_YEAR} و ${MAX_SUPPORTED_YEAR} (هجري مثل 1447 أو ميلادي مثل 2026).`,
    };
  }

  if (!options?.isEdit && existingConfigs.some((y) => y.year === year)) {
    return { ok: false, error: `السنة المالية ${year} مسجلة بالفعل ولا يمكن تكرارها.` };
  }

  const foundingFee = Number(input.foundingFee);
  if (!Number.isFinite(foundingFee) || foundingFee < 0) {
    return { ok: false, error: 'رسوم التأسيس يجب أن تكون رقماً صالحاً لا يقل عن صفر.' };
  }

  const monthlyFee = Number(input.monthlyFee);
  if (!Number.isFinite(monthlyFee) || monthlyFee < 0) {
    return { ok: false, error: 'الاشتراك الشهري يجب أن يكون رقماً صالحاً لا يقل عن صفر.' };
  }

  const monthsCount = input.monthsCount !== undefined ? Number(input.monthsCount) : 12;
  if (!Number.isInteger(monthsCount) || monthsCount < 1 || monthsCount > 12) {
    return { ok: false, error: 'عدد الأشهر يجب أن يكون رقماً صحيحاً بين 1 و 12.' };
  }

  const calendarType: YearCalendarType =
    input.calendarType === 'هجري' || input.calendarType === 'ميلادي'
      ? input.calendarType
      : inferCalendarType(year);

  const status: YearStatus =
    input.isCurrent
      ? 'نشطة'
      : input.status === 'نشطة' || input.status === 'مغلقة' || input.status === 'قادمة'
        ? input.status
        : inferDefaultYearStatus(year, existingConfigs);

  const normalized: YearConfig = {
    year,
    foundingFee: roundCurrency(foundingFee),
    monthlyFee: roundCurrency(monthlyFee),
    monthsCount,
    status,
    isCurrent: Boolean(input.isCurrent),
    calendarType,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };

  return { ok: true, normalized };
}

export function buildDueDocId(
  year: number,
  memberId: string,
  type: DueType,
  monthKey?: number | null
): string {
  const safeMemberId = String(memberId).replace(/[^a-zA-Z0-9_\-:.]/g, '_');
  if (type === 'founding') {
    return `${year}_${safeMemberId}_founding`;
  }
  const monthIdx = Number(monthKey ?? 0);
  return `${year}_${safeMemberId}_monthly_${monthIdx}`;
}

export function isMemberEligibleForDues(member: Member): boolean {
  return member.memberStatus === 'نشط' && isEligibleForFund(member.birthDate);
}

export interface DuesGenerationPreview {
  year: number;
  yearStatus: YearStatus;
  eligibleMembersCount: number;
  ineligibleMembersCount: number;
  alreadyEnrolledMembersCount: number;
  missingEnrollmentMembersCount: number;
  targetMembers: Member[];
  foundingDuesToCreate: number;
  monthlyDuesToCreate: number;
  totalDuesToCreate: number;
  expectedFoundingTotal: number;
  expectedMonthlyTotal: number;
  expectedGrandTotal: number;
  perMemberAnnualTotal: number;
}

export function previewDuesGeneration(params: {
  year: number;
  yearConfig: YearConfig;
  yearConfigs?: YearConfig[];
  members: Member[];
  existingDues: Due[];
  mode?: 'all_eligible' | 'missing_only';
}): DuesGenerationPreview {
  const { year, yearConfig, yearConfigs = [yearConfig], members, existingDues, mode = 'all_eligible' } = params;

  const yearDues = existingDues.filter((d) => d.year === year);
  const existingKeys = new Set(
    yearDues.map((d) => `${d.year}_${d.memberId}_${d.type}_${d.type === 'founding' ? 'founding' : d.monthKey ?? 0}`)
  );
  const enrolledMemberIds = new Set(yearDues.map((d) => d.memberId));

  const eligibleMembers = members.filter(isMemberEligibleForDues);
  const ineligibleMembersCount = members.length - eligibleMembers.length;

  const alreadyEnrolledMembers = eligibleMembers.filter((m) => enrolledMemberIds.has(m.id));
  const missingMembers = eligibleMembers.filter((m) => !enrolledMemberIds.has(m.id));

  const candidateMembers = mode === 'missing_only' ? missingMembers : eligibleMembers;

  let foundingDuesToCreate = 0;
  let monthlyDuesToCreate = 0;
  const targetMembersSet = new Set<string>();

  for (const member of candidateMembers) {
    let memberHasPending = false;
    const foundingKey = `${year}_${member.id}_founding_founding`;
    if (toHalalas(yearConfig.foundingFee) > 0 && !existingKeys.has(foundingKey)) {
      foundingDuesToCreate++;
      memberHasPending = true;
    }

    for (let monthIdx = 0; monthIdx < yearConfig.monthsCount; monthIdx++) {
      const monthlyKey = `${year}_${member.id}_monthly_${monthIdx}`;
      if (toHalalas(yearConfig.monthlyFee) > 0 && !existingKeys.has(monthlyKey)) {
        monthlyDuesToCreate++;
        memberHasPending = true;
      }
    }

    if (memberHasPending) {
      targetMembersSet.add(member.id);
    }
  }

  const targetMembers = candidateMembers.filter((m) => targetMembersSet.has(m.id));
  const totalDuesToCreate = foundingDuesToCreate + monthlyDuesToCreate;

  const expectedFoundingTotal = fromHalalas(foundingDuesToCreate * toHalalas(yearConfig.foundingFee));
  const expectedMonthlyTotal = fromHalalas(monthlyDuesToCreate * toHalalas(yearConfig.monthlyFee));
  const expectedGrandTotal = addCurrency(expectedFoundingTotal, expectedMonthlyTotal);
  const perMemberAnnualTotal = fromHalalas(
    toHalalas(yearConfig.foundingFee) + toHalalas(yearConfig.monthlyFee) * yearConfig.monthsCount
  );

  return {
    year,
    yearStatus: resolveYearStatus(yearConfig, yearConfigs),
    eligibleMembersCount: eligibleMembers.length,
    ineligibleMembersCount,
    alreadyEnrolledMembersCount: alreadyEnrolledMembers.length,
    missingEnrollmentMembersCount: missingMembers.length,
    targetMembers,
    foundingDuesToCreate,
    monthlyDuesToCreate,
    totalDuesToCreate,
    expectedFoundingTotal,
    expectedMonthlyTotal,
    expectedGrandTotal,
    perMemberAnnualTotal,
  };
}

export interface YearConfigImpactPreview {
  year: number;
  hasExistingDues: boolean;
  totalDuesCount: number;
  paidDuesCount: number;
  partialDuesCount: number;
  unpaidDuesCount: number;
  protectedMembersCount: number;
  unpaidAffectedMembersCount: number;
  currentPaidAmountTotal: number;
  currentUnpaidTotal: number;
  projectedUnpaidTotal: number;
  deltaUnpaidAmount: number;
  foundingChanged: boolean;
  monthlyChanged: boolean;
  monthsCountChanged: boolean;
  isFeeDecreaseBelowPaidRisk: boolean;
}

export function previewYearConfigImpact(params: {
  currentConfig: YearConfig;
  nextConfig: YearConfig;
  yearDues: Due[];
}): YearConfigImpactPreview {
  const { currentConfig, nextConfig, yearDues } = params;
  const scopedDues = yearDues.filter((d) => d.year === currentConfig.year);

  let paidDuesCount = 0;
  let partialDuesCount = 0;
  let unpaidDuesCount = 0;
  let currentPaidH = 0;
  let currentUnpaidH = 0;
  let projectedUnpaidH = 0;

  const protectedMemberIds = new Set<string>();
  const unpaidAffectedMemberIds = new Set<string>();

  const nextFoundingH = toHalalas(nextConfig.foundingFee);
  const nextMonthlyH = toHalalas(nextConfig.monthlyFee);

  for (const due of scopedDues) {
    const paidH = due.amountPaidHalalas ?? toHalalas(due.amountPaid);
    const dueH = due.amountDueHalalas ?? toHalalas(due.amountDue);
    const remH = due.amountRemainingHalalas ?? toHalalas(due.amountRemaining);

    currentPaidH += paidH;

    if (due.status === 'paid' || (dueH > 0 && remH === 0)) {
      paidDuesCount++;
      protectedMemberIds.add(due.memberId);
    } else if (due.status === 'partial' || paidH > 0) {
      partialDuesCount++;
      protectedMemberIds.add(due.memberId);
    } else {
      unpaidDuesCount++;
      unpaidAffectedMemberIds.add(due.memberId);
      currentUnpaidH += dueH;
      projectedUnpaidH += due.type === 'founding' ? nextFoundingH : nextMonthlyH;
    }
  }

  return {
    year: currentConfig.year,
    hasExistingDues: scopedDues.length > 0,
    totalDuesCount: scopedDues.length,
    paidDuesCount,
    partialDuesCount,
    unpaidDuesCount,
    protectedMembersCount: protectedMemberIds.size,
    unpaidAffectedMembersCount: unpaidAffectedMemberIds.size,
    currentPaidAmountTotal: fromHalalas(currentPaidH),
    currentUnpaidTotal: fromHalalas(currentUnpaidH),
    projectedUnpaidTotal: fromHalalas(projectedUnpaidH),
    deltaUnpaidAmount: fromHalalas(projectedUnpaidH - currentUnpaidH),
    foundingChanged: toHalalas(currentConfig.foundingFee) !== nextFoundingH,
    monthlyChanged: toHalalas(currentConfig.monthlyFee) !== nextMonthlyH,
    monthsCountChanged: (currentConfig.monthsCount ?? 12) !== (nextConfig.monthsCount ?? 12),
    isFeeDecreaseBelowPaidRisk: false,
  };
}

/**
 * Derives an accurate MemberYearSubscription snapshot strictly from real `dues`
 * so legacy subscription-grid consumers stay 100% synced with the authoritative `dues` ledger.
 */
export function deriveSubscriptionFromDues(
  memberId: string,
  year: number,
  memberYearDues: Due[],
  config: YearConfig,
  yearConfigs: YearConfig[] = [config]
): MemberYearSubscription {
  const isFuture = isYearScheduledFuture(year, yearConfigs);
  const monthsCount = Math.min(12, Math.max(1, config.monthsCount ?? 12));

  const foundingDue = memberYearDues.find((d) => d.type === 'founding');
  const foundingFeeH = toHalalas(config.foundingFee);
  let foundingStatus: MemberYearSubscription['foundingStatus'] = isFuture ? 'upcoming' : 'overdue';
  let foundingPaidAmount = 0;

  if (foundingDue) {
    foundingPaidAmount = roundCurrency(foundingDue.amountPaid);
    foundingStatus = foundingDue.status;
  } else if (foundingFeeH === 0) {
    foundingStatus = 'paid';
  }

  const months: MonthCellStatus[] = Array(12).fill(isFuture ? 'upcoming' : 'overdue');
  const monthPaidAmounts: number[] = Array(12).fill(0);

  for (let idx = 0; idx < monthsCount; idx++) {
    const monthlyDue = memberYearDues.find((d) => d.type === 'monthly' && d.monthKey === idx);
    if (monthlyDue) {
      months[idx] = monthlyDue.status;
      monthPaidAmounts[idx] = roundCurrency(monthlyDue.amountPaid);
    } else if (toHalalas(config.monthlyFee) === 0) {
      months[idx] = 'paid';
      monthPaidAmounts[idx] = 0;
    }
  }

  return {
    memberId,
    year,
    foundingStatus,
    foundingPaidAmount,
    months,
    monthPaidAmounts,
  };
}

export interface MemberYearDuesSummary {
  year: number;
  config?: YearConfig;
  yearStatus: YearStatus;
  hasGeneratedDues: boolean;
  foundingDue: number;
  foundingPaid: number;
  foundingRemaining: number;
  foundingStatus: MonthCellStatus;
  monthsDue: number;
  monthsPaid: number;
  monthsRemaining: number;
  monthStatuses: MonthCellStatus[];
  monthPaidAmounts: number[];
  monthDueAmounts: number[];
  totalDue: number;
  totalPaid: number;
  remaining: number;
  overdueMonthsIndices: number[];
  isCurrentYear: boolean;
  isFutureYear: boolean;
  isPriorYear: boolean;
}

export function computeMemberYearDuesSummary(params: {
  memberId: string;
  year: number;
  dues: Due[];
  config?: YearConfig;
  yearConfigs?: YearConfig[];
  fallbackSubscription?: MemberYearSubscription;
}): MemberYearDuesSummary {
  const { memberId, year, dues, config, yearConfigs = [], fallbackSubscription } = params;
  const resolvedCfg = config ?? yearConfigs.find((y) => y.year === year);
  const yearStatus = resolveYearStatus(resolvedCfg, yearConfigs);
  const currentYear = getEffectiveCurrentYear(yearConfigs);
  const isCurrentYear = currentYear !== undefined ? year === currentYear : yearStatus === 'نشطة';
  const isFutureYear = yearStatus === 'قادمة';
  const isPriorYear = !isCurrentYear && !isFutureYear;

  const memberYearDues = dues.filter((d) => d.memberId === memberId && d.year === year);
  const monthsCount = Math.min(12, Math.max(1, resolvedCfg?.monthsCount ?? 12));

  if (memberYearDues.length > 0) {
    const founding = memberYearDues.find((d) => d.type === 'founding');
    const foundingDue = founding ? founding.amountDue : 0;
    const foundingPaid = founding ? founding.amountPaid : 0;
    const foundingRemaining = founding ? founding.amountRemaining : 0;
    const foundingStatus: MonthCellStatus = founding
      ? founding.status
      : toHalalas(resolvedCfg?.foundingFee ?? 0) === 0
        ? 'paid'
        : isFutureYear
          ? 'upcoming'
          : 'overdue';

    let monthsDueH = 0;
    let monthsPaidH = 0;
    let monthsRemH = 0;
    const monthStatuses: MonthCellStatus[] = [];
    const monthPaidAmounts: number[] = [];
    const monthDueAmounts: number[] = [];
    const overdueMonthsIndices: number[] = [];

    for (let idx = 0; idx < monthsCount; idx++) {
      const mDue = memberYearDues.find((d) => d.type === 'monthly' && d.monthKey === idx);
      if (mDue) {
        const dH = mDue.amountDueHalalas ?? toHalalas(mDue.amountDue);
        const pH = mDue.amountPaidHalalas ?? toHalalas(mDue.amountPaid);
        const rH = mDue.amountRemainingHalalas ?? toHalalas(mDue.amountRemaining);
        monthsDueH += dH;
        monthsPaidH += pH;
        monthsRemH += rH;
        monthStatuses.push(mDue.status);
        monthPaidAmounts.push(fromHalalas(pH));
        monthDueAmounts.push(fromHalalas(dH));
        if (mDue.status !== 'paid' && mDue.status !== 'upcoming' && rH > 0) {
          overdueMonthsIndices.push(idx);
        }
      } else {
        const defaultFee = resolvedCfg?.monthlyFee ?? 0;
        monthStatuses.push(toHalalas(defaultFee) === 0 ? 'paid' : isFutureYear ? 'upcoming' : 'overdue');
        monthPaidAmounts.push(0);
        monthDueAmounts.push(0);
      }
    }

    const totalDue = addCurrency(foundingDue, fromHalalas(monthsDueH));
    const totalPaid = addCurrency(foundingPaid, fromHalalas(monthsPaidH));
    const remaining = addCurrency(foundingRemaining, fromHalalas(monthsRemH));

    return {
      year,
      config: resolvedCfg,
      yearStatus,
      hasGeneratedDues: true,
      foundingDue,
      foundingPaid,
      foundingRemaining,
      foundingStatus,
      monthsDue: fromHalalas(monthsDueH),
      monthsPaid: fromHalalas(monthsPaidH),
      monthsRemaining: fromHalalas(monthsRemH),
      monthStatuses,
      monthPaidAmounts,
      monthDueAmounts,
      totalDue,
      totalPaid,
      remaining,
      overdueMonthsIndices,
      isCurrentYear,
      isFutureYear,
      isPriorYear,
    };
  }

  // Fallback when no `dues` exist for this (member, year) yet
  const fFee = roundCurrency(resolvedCfg?.foundingFee ?? 0);
  const mFee = roundCurrency(resolvedCfg?.monthlyFee ?? 0);
  const fPaid = fallbackSubscription ? Math.min(fFee, Math.max(0, roundCurrency(fallbackSubscription.foundingPaidAmount ?? 0))) : 0;
  const fRem = Math.max(0, subtractCurrency(fFee, fPaid));
  const fStatus: MonthCellStatus =
    toHalalas(fFee) === 0 || toHalalas(fRem) === 0
      ? 'paid'
      : toHalalas(fPaid) > 0
        ? 'partial'
        : isFutureYear
          ? 'upcoming'
          : 'upcoming';

  const monthStatuses: MonthCellStatus[] = [];
  const monthPaidAmounts: number[] = [];
  const monthDueAmounts: number[] = [];
  let monthsPaidH = 0;

  for (let idx = 0; idx < monthsCount; idx++) {
    const mPaid = fallbackSubscription?.monthPaidAmounts?.[idx] ?? 0;
    const clampedPaid = Math.min(mFee, Math.max(0, roundCurrency(mPaid)));
    monthsPaidH += toHalalas(clampedPaid);
    monthPaidAmounts.push(clampedPaid);
    monthDueAmounts.push(mFee);
    const rawStatus = fallbackSubscription?.months?.[idx];
    if (toHalalas(mFee) === 0 || (toHalalas(clampedPaid) >= toHalalas(mFee) && mFee > 0)) {
      monthStatuses.push('paid');
    } else if (toHalalas(clampedPaid) > 0) {
      monthStatuses.push('partial');
    } else {
      monthStatuses.push(rawStatus === 'overdue' ? 'overdue' : 'upcoming');
    }
  }

  const monthsDue = roundCurrency(mFee * monthsCount);
  const monthsPaid = fromHalalas(monthsPaidH);
  const monthsRemaining = Math.max(0, subtractCurrency(monthsDue, monthsPaid));
  const totalDue = addCurrency(fFee, monthsDue);
  const totalPaid = addCurrency(fPaid, monthsPaid);
  const remaining = Math.max(0, subtractCurrency(totalDue, totalPaid));

  return {
    year,
    config: resolvedCfg,
    yearStatus,
    hasGeneratedDues: false,
    foundingDue: fFee,
    foundingPaid: fPaid,
    foundingRemaining: fRem,
    foundingStatus: fStatus,
    monthsDue,
    monthsPaid,
    monthsRemaining,
    monthStatuses,
    monthPaidAmounts,
    monthDueAmounts,
    totalDue,
    totalPaid,
    remaining,
    overdueMonthsIndices: [],
    isCurrentYear,
    isFutureYear,
    isPriorYear,
  };
}

export interface CrossYearOverdueSummary {
  currentYear: number | undefined;
  currentYearRemaining: number;
  priorYearsOverdue: number;
  priorYearsBreakdown: { year: number; remaining: number; duesCount: number }[];
  totalPayableOverdue: number;
}

/**
 * Separates current/selected year obligations from prior years' overdue arrears
 * strictly from stored `dues` without duplicating or carrying over due records.
 */
export function summarizeCrossYearOverdue(params: {
  dues: Due[];
  yearConfigs: YearConfig[];
  referenceYear?: number;
  memberId?: string;
}): CrossYearOverdueSummary {
  const { dues, yearConfigs, referenceYear, memberId } = params;
  const activeRefYear = referenceYear ?? getEffectiveCurrentYear(yearConfigs);

  let currentYearRemainingH = 0;
  let priorYearsOverdueH = 0;
  const priorMap = new Map<number, { remainingH: number; count: number }>();

  for (const due of dues) {
    if (memberId && due.memberId !== memberId) continue;
    const remH = due.amountRemainingHalalas ?? toHalalas(due.amountRemaining);
    if (remH <= 0 || due.status === 'paid') continue;

    if (activeRefYear !== undefined && due.year === activeRefYear) {
      if (due.status !== 'upcoming') {
        currentYearRemainingH += remH;
      }
      continue;
    }

    const cfg = yearConfigs.find((y) => y.year === due.year);
    const status = resolveYearStatus(cfg, yearConfigs);
    if (status === 'قادمة' || due.status === 'upcoming') continue;

    priorYearsOverdueH += remH;
    const existing = priorMap.get(due.year) ?? { remainingH: 0, count: 0 };
    existing.remainingH += remH;
    existing.count += 1;
    priorMap.set(due.year, existing);
  }

  const priorYearsBreakdown = Array.from(priorMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, val]) => ({
      year,
      remaining: fromHalalas(val.remainingH),
      duesCount: val.count,
    }));

  return {
    currentYear: activeRefYear,
    currentYearRemaining: fromHalalas(currentYearRemainingH),
    priorYearsOverdue: fromHalalas(priorYearsOverdueH),
    priorYearsBreakdown,
    totalPayableOverdue: fromHalalas(currentYearRemainingH + priorYearsOverdueH),
  };
}

// ==================== TASK 04: PAYMENT ALLOCATION & VALIDATION ENGINE ====================

export function computeDueStatus(
  amountDueHalalas: number,
  amountPaidHalalas: number,
  isFutureYear: boolean
): Due['status'] {
  const dueH = Math.max(0, Math.round(amountDueHalalas));
  const paidH = Math.max(0, Math.round(amountPaidHalalas));
  const remH = Math.max(0, dueH - paidH);
  if (remH === 0 && dueH >= 0) return 'paid';
  if (paidH > 0) return 'partial';
  return isFutureYear ? 'upcoming' : 'overdue';
}

export type DueArabicStatus = 'مسدد بالكامل' | 'مدفوع جزئياً' | 'غير مسدد';

export function getDueArabicStatusLabel(
  due: Pick<
    Due,
    | 'amountDue'
    | 'amountPaid'
    | 'amountRemaining'
    | 'amountDueHalalas'
    | 'amountPaidHalalas'
    | 'amountRemainingHalalas'
    | 'status'
  >
): DueArabicStatus {
  const dueH = due.amountDueHalalas ?? toHalalas(due.amountDue);
  const paidH = due.amountPaidHalalas ?? toHalalas(due.amountPaid);
  const remH = due.amountRemainingHalalas ?? toHalalas(due.amountRemaining);
  if (remH <= 0 && (dueH > 0 || due.status === 'paid')) {
    return 'مسدد بالكامل';
  }
  if (paidH > 0 || due.status === 'partial') {
    return 'مدفوع جزئياً';
  }
  return 'غير مسدد';
}

export function getDueDisplayLabel(due: Pick<Due, 'type' | 'monthKey'>): string {
  if (due.type === 'founding') {
    return 'رسوم التأسيس';
  }
  const idx = Number(due.monthKey ?? 0);
  const monthName = ARABIC_MONTHS[idx];
  return monthName ? `شهر ${monthName}` : `شهر ${idx + 1}`;
}

export function sortYearDuesChronologically(duesList: Due[]): Due[] {
  return [...duesList].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.type === 'founding' && b.type !== 'founding') return -1;
    if (a.type !== 'founding' && b.type === 'founding') return 1;
    return (a.monthKey ?? 0) - (b.monthKey ?? 0);
  });
}

export interface MemberYearFinancialOverview {
  year: number;
  yearStatus: YearStatus;
  isCurrentYear: boolean;
  isPriorYear: boolean;
  isFutureYear: boolean;
  duesCount: number;
  unpaidDuesCount: number;
  totalDue: number;
  totalPaid: number;
  totalRemaining: number;
  isSettled: boolean;
}

export interface MemberTotalFinancialOverview {
  memberId: string;
  totalDue: number;
  totalPaid: number;
  totalRemaining: number;
  priorYearsOverdue: number;
  currentYearRemaining: number;
  effectivePaymentsCount: number;
  yearsBreakdown: MemberYearFinancialOverview[];
}

export function computeMemberTotalFinancialOverview(params: {
  memberId: string;
  dues: Due[];
  yearConfigs: YearConfig[];
  payments?: PaymentRecord[];
}): MemberTotalFinancialOverview {
  const { memberId, dues, yearConfigs, payments = [] } = params;
  const activeCurrentYear = getEffectiveCurrentYear(yearConfigs);
  const memberDues = dues.filter((d) => d.memberId === memberId);

  const yearsSet = new Set<number>([
    ...yearConfigs.map((y) => y.year),
    ...memberDues.map((d) => d.year),
  ]);

  const yearsBreakdown: MemberYearFinancialOverview[] = [];
  let totalDueH = 0;
  let totalPaidH = 0;
  let totalRemainingH = 0;
  let priorYearsOverdueH = 0;
  let currentYearRemainingH = 0;

  for (const year of Array.from(yearsSet).sort((a, b) => b - a)) {
    const yearDues = memberDues.filter((d) => d.year === year);
    if (yearDues.length === 0) continue;

    const cfg = yearConfigs.find((y) => y.year === year);
    const yearStatus = resolveYearStatus(cfg, yearConfigs);
    const isFutureYear = yearStatus === 'قادمة';
    const isCurrentYear = activeCurrentYear !== undefined ? year === activeCurrentYear : yearStatus === 'نشطة';
    const isPriorYear = !isCurrentYear && !isFutureYear;

    let yDueH = 0;
    let yPaidH = 0;
    let yRemH = 0;
    let unpaidCount = 0;

    for (const d of yearDues) {
      const dH = d.amountDueHalalas ?? toHalalas(d.amountDue);
      const pH = d.amountPaidHalalas ?? toHalalas(d.amountPaid);
      const rH = d.amountRemainingHalalas ?? toHalalas(d.amountRemaining);
      yDueH += dH;
      yPaidH += pH;
      yRemH += rH;
      if (rH > 0 && d.status !== 'paid') {
        unpaidCount += 1;
      }
    }

    const isUntouchedFuture = isFutureYear && yPaidH === 0 && yearDues.every((d) => d.status === 'upcoming');
    if (!isUntouchedFuture) {
      totalDueH += yDueH;
      totalPaidH += yPaidH;
      totalRemainingH += yRemH;
      if (isCurrentYear) {
        currentYearRemainingH += yRemH;
      } else if (isPriorYear && yRemH > 0) {
        priorYearsOverdueH += yRemH;
      }
    }

    yearsBreakdown.push({
      year,
      yearStatus,
      isCurrentYear,
      isPriorYear,
      isFutureYear,
      duesCount: yearDues.length,
      unpaidDuesCount: unpaidCount,
      totalDue: fromHalalas(yDueH),
      totalPaid: fromHalalas(yPaidH),
      totalRemaining: fromHalalas(yRemH),
      isSettled: yRemH === 0 && yearDues.length > 0,
    });
  }

  const effectivePaymentsCount = payments.filter(
    (p) => p.memberId === memberId && isEffectivePayment(p)
  ).length;

  return {
    memberId,
    totalDue: fromHalalas(totalDueH),
    totalPaid: fromHalalas(totalPaidH),
    totalRemaining: fromHalalas(totalRemainingH),
    priorYearsOverdue: fromHalalas(priorYearsOverdueH),
    currentYearRemaining: fromHalalas(currentYearRemainingH),
    effectivePaymentsCount,
    yearsBreakdown,
  };
}

export interface ValidatedPaymentPlan {
  member: Member;
  year: number;
  allocations: PaymentAllocation[];
  duesToUpdate: { dueId: string; paidAmount: number; allocatedHalalas: number }[];
  allocatedToFounding: number;
  allocatedMonthIndices: number[];
  monthsLabel: string;
  totalAmount: number;
  totalAmountHalalas: number;
  totalUnpaidBeforeYear: number;
  totalUnpaidAfterYear: number;
  yearTotalDue: number;
  yearTotalPaidBefore: number;
  yearTotalPaidAfter: number;
  status: 'مكتمل' | 'مدفوع جزئياً';
}

export function validateAndBuildPaymentPlan(params: {
  member: Member | undefined;
  year: number;
  yearConfigs: YearConfig[];
  dues: Due[];
  allocationsInput: { dueId: string; amount: number }[];
  paymentAmount: number;
  date: string;
}): { ok: true; plan: ValidatedPaymentPlan } | { ok: false; error: string } {
  const { member, year, yearConfigs, dues, allocationsInput, paymentAmount, date } = params;

  if (!member) {
    return { ok: false, error: 'يرجى اختيار عضو مسجل وموجود في النظام.' };
  }

  const memberYearDues = sortYearDuesChronologically(
    dues.filter((d) => d.memberId === member.id && d.year === year)
  );

  if (memberYearDues.length === 0) {
    return {
      ok: false,
      error: `لا توجد مستحقات منشأة للعضو (${member.name}) في السنة المالية ${year}. يرجى تهيئة مستحقات العضو أولاً.`,
    };
  }

  if (!isMemberEligibleForDues(member) && !memberYearDues.some((d) => (d.amountRemainingHalalas ?? toHalalas(d.amountRemaining)) > 0)) {
    return { ok: false, error: 'هذا العضو غير مؤهل أو موقوف وليس عليه مستحقات قائمة.' };
  }

  const cfg = yearConfigs.find((y) => y.year === year);
  if (!cfg) {
    return { ok: false, error: `إعدادات السنة المالية ${year} غير موجودة.` };
  }

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, error: 'يرجى إدخال تاريخ سداد صحيح.' };
  }

  const paymentH = toHalalas(paymentAmount);
  if (!Number.isFinite(paymentAmount) || paymentH <= 0) {
    return { ok: false, error: 'يجب إدخال مبلغ مدفوع أكبر من صفر.' };
  }

  const nonZeroAllocations = allocationsInput.filter((a) => toHalalas(a.amount) > 0);
  if (nonZeroAllocations.length === 0) {
    return { ok: false, error: 'يرجى تحديد مستحق واحد على الأقل وتوزيع المبلغ عليه.' };
  }

  const seenDueIds = new Set<string>();
  const allocations: PaymentAllocation[] = [];
  const duesToUpdate: { dueId: string; paidAmount: number; allocatedHalalas: number }[] = [];
  let sumAllocatedH = 0;
  let allocatedToFoundingH = 0;
  const allocatedMonthIndices: number[] = [];

  for (const item of nonZeroAllocations) {
    if (seenDueIds.has(item.dueId)) {
      return { ok: false, error: `تكرار المستحق ${item.dueId} في قائمة التوزيع غير مسموح.` };
    }
    seenDueIds.add(item.dueId);

    const due = memberYearDues.find((d) => d.id === item.dueId);
    if (!due) {
      return {
        ok: false,
        error: `المستحق ${item.dueId} لا يخص العضو (${member.name}) أو السنة (${year}).`,
      };
    }

    const dueBeforeH = due.amountDueHalalas ?? toHalalas(due.amountDue);
    const paidBeforeH = due.amountPaidHalalas ?? toHalalas(due.amountPaid);
    const remBeforeH = due.amountRemainingHalalas ?? toHalalas(due.amountRemaining);

    if (remBeforeH <= 0 || due.status === 'paid') {
      return {
        ok: false,
        error: `${getDueDisplayLabel(due)} مسدد بالكامل بالفعل ولا يمكن السداد عليه مرة أخرى.`,
      };
    }

    const allocH = toHalalas(item.amount);
    if (allocH <= 0) {
      return {
        ok: false,
        error: `المبلغ المخصص لـ ${getDueDisplayLabel(due)} يجب أن يكون أكبر من صفر.`,
      };
    }
    if (allocH > remBeforeH) {
      return {
        ok: false,
        error: `المبلغ المخصص لـ ${getDueDisplayLabel(due)} (${fromHalalas(allocH)} ر.س) يتجاوز المتبقي (${fromHalalas(remBeforeH)} ر.س).`,
      };
    }

    const remAfterH = remBeforeH - allocH;
    const label = getDueDisplayLabel(due);

    allocations.push({
      dueId: due.id,
      type: due.type,
      monthKey: due.type === 'monthly' ? (due.monthKey ?? 0) : undefined,
      label,
      year: due.year,
      amountDueBefore: fromHalalas(dueBeforeH),
      amountPaidBefore: fromHalalas(paidBeforeH),
      amountRemainingBefore: fromHalalas(remBeforeH),
      allocatedAmount: fromHalalas(allocH),
      amountRemainingAfter: fromHalalas(remAfterH),
      amountDueBeforeHalalas: dueBeforeH,
      amountPaidBeforeHalalas: paidBeforeH,
      amountRemainingBeforeHalalas: remBeforeH,
      allocatedHalalas: allocH,
      amountRemainingAfterHalalas: remAfterH,
    });

    duesToUpdate.push({
      dueId: due.id,
      paidAmount: fromHalalas(allocH),
      allocatedHalalas: allocH,
    });

    sumAllocatedH += allocH;
    if (due.type === 'founding') {
      allocatedToFoundingH += allocH;
    } else {
      allocatedMonthIndices.push(due.monthKey ?? 0);
    }
  }

  if (sumAllocatedH !== paymentH) {
    return {
      ok: false,
      error: `مجموع المبالغ المخصصة (${fromHalalas(sumAllocatedH)} ر.س) يجب أن يطابق المبلغ المدفوع بالكامل (${fromHalalas(paymentH)} ر.س) دون زيادة أو رصيد غير مخصص.`,
    };
  }

  let yearTotalDueH = 0;
  let yearTotalPaidBeforeH = 0;
  let totalUnpaidBeforeYearH = 0;
  for (const d of memberYearDues) {
    yearTotalDueH += d.amountDueHalalas ?? toHalalas(d.amountDue);
    yearTotalPaidBeforeH += d.amountPaidHalalas ?? toHalalas(d.amountPaid);
    totalUnpaidBeforeYearH += d.amountRemainingHalalas ?? toHalalas(d.amountRemaining);
  }

  if (paymentH > totalUnpaidBeforeYearH) {
    return {
      ok: false,
      error: `المبلغ المدفوع (${fromHalalas(paymentH)} ر.س) يتجاوز إجمالي المتبقي على العضو في هذه السنة (${fromHalalas(totalUnpaidBeforeYearH)} ر.س).`,
    };
  }

  const totalUnpaidAfterYearH = Math.max(0, totalUnpaidBeforeYearH - paymentH);
  const yearTotalPaidAfterH = yearTotalPaidBeforeH + paymentH;
  const monthsLabel = allocations
    .map((a) =>
      a.amountRemainingAfterHalalas > 0
        ? `${a.label} (جزئي: ${fromHalalas(a.allocatedHalalas)} ر.س)`
        : a.label
    )
    .join(' + ');

  return {
    ok: true,
    plan: {
      member,
      year,
      allocations,
      duesToUpdate,
      allocatedToFounding: fromHalalas(allocatedToFoundingH),
      allocatedMonthIndices: Array.from(new Set(allocatedMonthIndices)).sort((a, b) => a - b),
      monthsLabel,
      totalAmount: fromHalalas(paymentH),
      totalAmountHalalas: paymentH,
      totalUnpaidBeforeYear: fromHalalas(totalUnpaidBeforeYearH),
      totalUnpaidAfterYear: fromHalalas(totalUnpaidAfterYearH),
      yearTotalDue: fromHalalas(yearTotalDueH),
      yearTotalPaidBefore: fromHalalas(yearTotalPaidBeforeH),
      yearTotalPaidAfter: fromHalalas(yearTotalPaidAfterH),
      status: totalUnpaidAfterYearH > 0 ? 'مدفوع جزئياً' : 'مكتمل',
    },
  };
}
