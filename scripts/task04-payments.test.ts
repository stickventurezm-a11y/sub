import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDueStatus,
  computeMemberTotalFinancialOverview,
  computeMemberYearDuesSummary,
  getDueArabicStatusLabel,
  sortYearDuesChronologically,
  summarizeCrossYearOverdue,
  validateAndBuildPaymentPlan,
} from '../src/utils/financialYears';
import {
  addCurrency,
  fromHalalas,
  isEffectivePayment,
  recalculateExpensesRunningBalance,
  subtractCurrency,
  sumEffectivePayments,
  toHalalas,
} from '../src/utils/formatters';
import {
  ALL_PAGE_IDS,
  assertAuthorized,
  canAccessPage,
  canPerformAction,
  getDefaultLandingPage,
  sanitizePermissionsForRole,
} from '../src/services/rbac';
import type {
  AuditLog,
  CashTransaction,
  Due,
  Expense,
  Member,
  PaymentMethod,
  PaymentRecord,
  SystemUser,
  YearConfig,
} from '../src/types';

interface LedgerState {
  members: Member[];
  yearConfigs: YearConfig[];
  dues: Due[];
  payments: PaymentRecord[];
  cashTransactions: CashTransaction[];
  expenses: Expense[];
  auditLogs: AuditLog[];
  idempotencyKeys: Set<string>;
  receiptCounter: number;
  reversalCounter: number;
}

function makeYearDues(member: Member, cfg: YearConfig): Due[] {
  const dues: Due[] = [];
  const fHalalas = toHalalas(cfg.foundingFee);
  dues.push({
    id: `${member.id}_${cfg.year}_founding`,
    memberId: member.id,
    year: cfg.year,
    type: 'founding',
    amountDue: cfg.foundingFee,
    amountPaid: 0,
    amountRemaining: cfg.foundingFee,
    amountDueHalalas: fHalalas,
    amountPaidHalalas: 0,
    amountRemainingHalalas: fHalalas,
    status: cfg.status === 'قادمة' ? 'upcoming' : 'overdue',
  });

  const mHalalas = toHalalas(cfg.monthlyFee);
  for (let m = 0; m < cfg.monthsCount; m++) {
    dues.push({
      id: `${member.id}_${cfg.year}_m${m}`,
      memberId: member.id,
      year: cfg.year,
      type: 'monthly',
      monthKey: m,
      amountDue: cfg.monthlyFee,
      amountPaid: 0,
      amountRemaining: cfg.monthlyFee,
      amountDueHalalas: mHalalas,
      amountPaidHalalas: 0,
      amountRemainingHalalas: mHalalas,
      status: cfg.status === 'قادمة' ? 'upcoming' : 'overdue',
    });
  }
  return dues;
}

function buildInitialState(): LedgerState {
  const yearConfigs: YearConfig[] = [
    {
      year: 1446,
      calendarType: 'هجري',
      status: 'مغلقة',
      isCurrent: false,
      foundingFee: 100,
      monthlyFee: 20,
      monthsCount: 12,
      annualSubscription: 340,
      totalAnnualDue: 340,
    },
    {
      year: 1447,
      calendarType: 'هجري',
      status: 'نشطة',
      isCurrent: true,
      foundingFee: 100,
      monthlyFee: 20,
      monthsCount: 12,
      annualSubscription: 340,
      totalAnnualDue: 340,
    },
    {
      year: 1448,
      calendarType: 'هجري',
      status: 'قادمة',
      isCurrent: false,
      foundingFee: 100,
      monthlyFee: 25,
      monthsCount: 12,
      annualSubscription: 400,
      totalAnnualDue: 400,
    },
  ];

  const members: Member[] = [
    {
      id: 'm1',
      serial: 1,
      name: 'أحمد بن محمد المحسن',
      nationalId: '1010101010',
      birthDate: '1995-03-15',
      groupId: 'g1',
      groupName: 'مجموعة ذوي محسن الأولى',
      subscriptionStatus: 'متأخر',
      memberStatus: 'نشط',
      joinDate: '2024-01-01',
    },
    {
      id: 'm2',
      serial: 2,
      name: 'سعد بن علي المحسن',
      nationalId: '2020202020',
      birthDate: '1992-07-20',
      groupId: 'g2',
      groupName: 'مجموعة ذوي محسن الثانية',
      subscriptionStatus: 'متأخر',
      memberStatus: 'نشط',
      joinDate: '2024-01-01',
    },
  ];

  const dues: Due[] = [
    ...makeYearDues(members[0], yearConfigs[0]),
    ...makeYearDues(members[0], yearConfigs[1]),
    ...makeYearDues(members[0], yearConfigs[2]),
    ...makeYearDues(members[1], yearConfigs[1]),
  ];

  return {
    members,
    yearConfigs,
    dues,
    payments: [],
    cashTransactions: [],
    expenses: [],
    auditLogs: [],
    idempotencyKeys: new Set<string>(),
    receiptCounter: 0,
    reversalCounter: 0,
  };
}

function recordPaymentAtomicSim(
  state: LedgerState,
  actor: SystemUser,
  input: {
    memberId: string;
    year: number;
    allocationsInput: { dueId: string; amount: number }[];
    paymentAmount: number;
    paymentMethod: PaymentMethod;
    date: string;
    notes?: string;
    submissionKey: string;
  }
): { ok: true; payment: PaymentRecord; cashTx: CashTransaction } | { ok: false; error: string } {
  const auth = assertAuthorized(actor, 'payment:write');
  if (!auth.ok) return { ok: false, error: auth.error };

  const member = state.members.find((m) => m.id === input.memberId);
  if (state.idempotencyKeys.has(input.submissionKey)) {
    return { ok: false, error: 'تم تسجيل هذه العملية مسبقاً (منع التكرار).' };
  }

  const planRes = validateAndBuildPaymentPlan({
    member,
    year: input.year,
    yearConfigs: state.yearConfigs,
    dues: state.dues,
    allocationsInput: input.allocationsInput,
    paymentAmount: input.paymentAmount,
    date: input.date,
  });
  if (!planRes.ok) {
    return { ok: false, error: planRes.error };
  }

  const { plan } = planRes;
  const cfg = state.yearConfigs.find((y) => y.year === input.year);
  const isFutureYear = cfg?.status === 'قادمة';

  state.receiptCounter += 1;
  const receiptNumber = `REC-${input.year}-${String(state.receiptCounter).padStart(5, '0')}`;
  const paymentId = `pay_${state.receiptCounter}`;
  const cashTxId = `cash_${state.cashTransactions.length + 1}`;

  // Apply updates atomically to cloned dues
  const allocMap = new Map(plan.duesToUpdate.map((u) => [u.dueId, u.allocatedHalalas]));
  state.dues = state.dues.map((d) => {
    const allocH = allocMap.get(d.id);
    if (!allocH) return d;
    const dueH = d.amountDueHalalas ?? toHalalas(d.amountDue);
    const nextPaidH = (d.amountPaidHalalas ?? toHalalas(d.amountPaid)) + allocH;
    const nextRemH = Math.max(0, dueH - nextPaidH);
    const nextStatus = computeDueStatus(dueH, nextPaidH, isFutureYear);
    return {
      ...d,
      amountPaidHalalas: nextPaidH,
      amountRemainingHalalas: nextRemH,
      amountPaid: fromHalalas(nextPaidH),
      amountRemaining: fromHalalas(nextRemH),
      status: nextStatus,
      lastPaymentDate: input.date,
      lastPaymentId: paymentId,
    };
  });

  const payment: PaymentRecord = {
    id: paymentId,
    receiptNumber,
    entryType: 'payment',
    isReversed: false,
    memberId: plan.member.id,
    memberName: plan.member.name,
    nationalId: plan.member.nationalId,
    groupId: plan.member.groupId,
    groupName: plan.member.groupName,
    year: plan.year,
    amount: plan.totalAmount,
    dueAmount: plan.totalUnpaidBeforeYear,
    remainingAmount: plan.totalUnpaidAfterYear,
    monthsPaid: plan.allocatedMonthIndices,
    monthsLabel: plan.monthsLabel,
    allocations: plan.allocations,
    paymentMethod: input.paymentMethod,
    date: input.date,
    status: plan.status,
    notes: input.notes,
    recordedByUid: actor.id,
    recordedByName: actor.name,
    cashTransactionId: cashTxId,
    idempotencyKey: input.submissionKey,
  };

  const currentCashBalance = state.cashTransactions.reduce(
    (sum, t) => sum + (t.direction === 'income' ? toHalalas(t.amount) : -toHalalas(t.amount)),
    0
  );
  const cashTx: CashTransaction = {
    id: cashTxId,
    date: input.date,
    direction: 'income',
    category: 'subscription',
    amount: plan.totalAmount,
    amountHalalas: plan.totalAmountHalalas,
    runningBalance: fromHalalas(currentCashBalance + plan.totalAmountHalalas),
    runningBalanceHalalas: currentCashBalance + plan.totalAmountHalalas,
    sourceId: paymentId,
    sourceCollection: 'payments',
    memberId: plan.member.id,
    memberName: plan.member.name,
    year: plan.year,
    description: `سداد اشتراكات ${plan.member.name} - سنة ${plan.year} (${receiptNumber})`,
    recordedBy: actor.id,
    idempotencyKey: `cash_${input.submissionKey}`,
  };

  state.payments.push(payment);
  state.cashTransactions.push(cashTx);
  state.idempotencyKeys.add(input.submissionKey);
  state.auditLogs.push({
    id: `aud_${state.auditLogs.length + 1}`,
    actionType: 'payment_recorded',
    entityType: 'payment',
    entityId: paymentId,
    description: `تسجيل دفعة ${receiptNumber} بمبلغ ${plan.totalAmount} ر.س للعضو ${plan.member.name}`,
    performedByUid: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    createdAt: input.date,
  });

  return { ok: true, payment, cashTx };
}

function reversePaymentAtomicSim(
  state: LedgerState,
  actor: SystemUser,
  paymentId: string,
  reason: string,
  date: string
): { ok: true; reversalPayment: PaymentRecord } | { ok: false; error: string } {
  const auth = assertAuthorized(actor, 'payment:write');
  if (!auth.ok) return { ok: false, error: auth.error };

  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    return { ok: false, error: 'يجب إدخال سبب واضح وموثق لعكس الدفعة.' };
  }

  const original = state.payments.find((p) => p.id === paymentId);
  if (!original) return { ok: false, error: 'سجل الدفعة غير موجود.' };
  if (original.entryType === 'reversal') {
    return { ok: false, error: 'لا يمكن عكس قيد عكس مالي.' };
  }
  if (original.isReversed || original.status === 'معكوس') {
    return { ok: false, error: 'هذه الدفعة معكوسة مسبقاً ولا يمكن عكسها مرتين.' };
  }

  const cfg = state.yearConfigs.find((y) => y.year === original.year);
  const isFutureYear = cfg?.status === 'قادمة';

  const allocs = original.allocations ?? [];
  if (allocs.length === 0) {
    return { ok: false, error: 'لا توجد توزيعات مرتبطة بهذه الدفعة للعكس التلقائي.' };
  }

  const allocMap = new Map(allocs.map((a) => [a.dueId, a.allocatedHalalas]));
  state.dues = state.dues.map((d) => {
    const revH = allocMap.get(d.id);
    if (!revH) return d;
    const dueH = d.amountDueHalalas ?? toHalalas(d.amountDue);
    const paidH = d.amountPaidHalalas ?? toHalalas(d.amountPaid);
    const nextPaidH = Math.max(0, paidH - revH);
    const nextRemH = Math.max(0, dueH - nextPaidH);
    const nextStatus = computeDueStatus(dueH, nextPaidH, isFutureYear);
    return {
      ...d,
      amountPaidHalalas: nextPaidH,
      amountRemainingHalalas: nextRemH,
      amountPaid: fromHalalas(nextPaidH),
      amountRemaining: fromHalalas(nextRemH),
      status: nextStatus,
    };
  });

  state.reversalCounter += 1;
  const reversalReceipt = `REV-${original.year}-${String(state.reversalCounter).padStart(5, '0')}`;
  const reversalId = `rev_${state.reversalCounter}`;
  const cashTxId = `cash_${state.cashTransactions.length + 1}`;
  const originalH = toHalalas(original.amount);

  const memberYearRemAfter = state.dues
    .filter((d) => d.memberId === original.memberId && d.year === original.year)
    .reduce((sum, d) => sum + (d.amountRemainingHalalas ?? toHalalas(d.amountRemaining)), 0);

  // Mark original reversed (preserved in DB)
  state.payments = state.payments.map((p) =>
    p.id === original.id
      ? {
          ...p,
          isReversed: true,
          status: 'معكوس',
          reversedAt: date,
          reversedByUid: actor.id,
          reversedByName: actor.name,
          reversalReason: cleanReason,
          reversalPaymentId: reversalId,
        }
      : p
  );

  const reversalPayment: PaymentRecord = {
    id: reversalId,
    receiptNumber: reversalReceipt,
    entryType: 'reversal',
    isReversed: true,
    reversedPaymentId: original.id,
    reversedAt: date,
    reversedByUid: actor.id,
    reversedByName: actor.name,
    reversalReason: cleanReason,
    memberId: original.memberId,
    memberName: original.memberName,
    nationalId: original.nationalId,
    groupId: original.groupId,
    groupName: original.groupName,
    year: original.year,
    amount: original.amount,
    dueAmount: original.dueAmount,
    remainingAmount: fromHalalas(memberYearRemAfter),
    monthsPaid: original.monthsPaid,
    monthsLabel: `عكس سند ${original.receiptNumber ?? original.id}: ${cleanReason}`,
    allocations: original.allocations,
    paymentMethod: original.paymentMethod,
    date,
    status: 'معكوس',
    recordedByUid: actor.id,
    recordedByName: actor.name,
    cashTransactionId: cashTxId,
  };

  const currentCashBalance = state.cashTransactions.reduce(
    (sum, t) => sum + (t.direction === 'income' ? toHalalas(t.amount) : -toHalalas(t.amount)),
    0
  );
  const reversingCash: CashTransaction = {
    id: cashTxId,
    date,
    direction: 'expense',
    category: 'subscription',
    amount: original.amount,
    amountHalalas: originalH,
    runningBalance: fromHalalas(currentCashBalance - originalH),
    runningBalanceHalalas: currentCashBalance - originalH,
    sourceId: reversalId,
    sourceCollection: 'payments',
    memberId: original.memberId,
    memberName: original.memberName,
    year: original.year,
    description: `عكس سداد ${original.memberName} (${original.receiptNumber ?? original.id}) - ${cleanReason}`,
    recordedBy: actor.id,
  };

  state.payments.push(reversalPayment);
  state.cashTransactions.push(reversingCash);
  state.auditLogs.push({
    id: `aud_${state.auditLogs.length + 1}`,
    actionType: 'payment_reversed',
    entityType: 'payment',
    entityId: original.id,
    description: `عكس الدفعة ${original.receiptNumber ?? original.id} بمبلغ ${original.amount} ر.س (${cleanReason})`,
    performedByUid: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    createdAt: date,
  });

  return { ok: true, reversalPayment };
}

const FUND_MANAGER: SystemUser = {
  id: 'u_admin',
  name: 'فهد المحسن',
  email: 'admin@fund.local',
  role: 'مدير الصندوق',
  status: 'نشط',
  permissions: ALL_PAGE_IDS,
};

const GROUP1_LEADER: SystemUser = {
  id: 'u_leader1',
  name: 'خالد المحسن',
  email: 'leader1@fund.local',
  role: 'رئيس المجموعة',
  groupId: 'g1',
  groupName: 'مجموعة ذوي محسن الأولى',
  status: 'نشط',
  permissions: ['dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue', 'reports'],
};

const QITTA_MANAGER: SystemUser = {
  id: 'u_qitta',
  name: 'ناصر المحسن',
  email: 'qitta@fund.local',
  role: 'مسؤول القطات',
  status: 'نشط',
  permissions: ['qittat'],
};

test('Scenario 01: Full annual payment (founding 100 + 12 months * 20 = 340 SAR)', () => {
  const state = buildInitialState();
  const y1447Dues = sortYearDuesChronologically(
    state.dues.filter((d) => d.memberId === 'm1' && d.year === 1447)
  );
  const allocInput = y1447Dues.map((d) => ({ dueId: d.id, amount: d.amountRemaining }));

  const res = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: allocInput,
    paymentAmount: 340,
    paymentMethod: 'تحويل بنكي',
    date: '2026-04-01',
    submissionKey: 'sub_s01_full',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.payment.status, 'مكتمل');
  assert.equal(res.payment.remainingAmount, 0);
  assert.equal(res.payment.allocations?.length, 13);

  const summary = computeMemberYearDuesSummary({
    memberId: 'm1',
    year: 1447,
    dues: state.dues,
    yearConfigs: state.yearConfigs,
  });
  assert.equal(summary.totalDue, 340);
  assert.equal(summary.totalPaid, 340);
  assert.equal(summary.remaining, 0);
  assert.equal(sumEffectivePayments(state.payments), 340);
});

test('Scenario 02: Partial single-due payment (40 SAR out of 100 SAR founding fee)', () => {
  const state = buildInitialState();
  const foundingDueId = 'm1_1447_founding';

  const res = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: foundingDueId, amount: 40 }],
    paymentAmount: 40,
    paymentMethod: 'نقدي',
    date: '2026-04-02',
    submissionKey: 'sub_s02_partial',
  });

  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.payment.status, 'مدفوع جزئياً');
  assert.equal(res.payment.remainingAmount, 300);

  const foundingDue = state.dues.find((d) => d.id === foundingDueId)!;
  assert.equal(foundingDue.amountPaid, 40);
  assert.equal(foundingDue.amountRemaining, 60);
  assert.equal(foundingDue.status, 'partial');
  assert.equal(getDueArabicStatusLabel(foundingDue), 'مدفوع جزئياً');
  assert.equal(sumEffectivePayments(state.payments), 40);
});

test('Scenario 03: Completing remaining partial balance (60 SAR on 60 SAR remaining founding fee)', () => {
  const state = buildInitialState();
  const foundingDueId = 'm1_1447_founding';

  recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: foundingDueId, amount: 40 }],
    paymentAmount: 40,
    paymentMethod: 'نقدي',
    date: '2026-04-02',
    submissionKey: 'sub_s03_part1',
  });

  const res2 = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: foundingDueId, amount: 60 }],
    paymentAmount: 60,
    paymentMethod: 'تحويل بنكي',
    date: '2026-04-03',
    submissionKey: 'sub_s03_part2',
  });

  assert.equal(res2.ok, true);
  const foundingDue = state.dues.find((d) => d.id === foundingDueId)!;
  assert.equal(foundingDue.amountPaid, 100);
  assert.equal(foundingDue.amountRemaining, 0);
  assert.equal(foundingDue.status, 'paid');
  assert.equal(getDueArabicStatusLabel(foundingDue), 'مسدد بالكامل');
  assert.equal(sumEffectivePayments(state.payments), 100);
});

test('Scenario 04: Multi-due partial payment (Month 1=20, Month 2=20, Month 3=10 => total 50 SAR)', () => {
  const state = buildInitialState();
  const res = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [
      { dueId: 'm1_1447_m0', amount: 20 },
      { dueId: 'm1_1447_m1', amount: 20 },
      { dueId: 'm1_1447_m2', amount: 10 },
    ],
    paymentAmount: 50,
    paymentMethod: 'نقدي',
    date: '2026-04-04',
    submissionKey: 'sub_s04_multi',
  });

  assert.equal(res.ok, true);
  const m0 = state.dues.find((d) => d.id === 'm1_1447_m0')!;
  const m1 = state.dues.find((d) => d.id === 'm1_1447_m1')!;
  const m2 = state.dues.find((d) => d.id === 'm1_1447_m2')!;

  assert.equal(m0.status, 'paid');
  assert.equal(m1.status, 'paid');
  assert.equal(m2.status, 'partial');
  assert.equal(m2.amountPaid, 10);
  assert.equal(m2.amountRemaining, 10);
  assert.equal(sumEffectivePayments(state.payments), 50);
});

test('Scenario 05: Completing Month 3 remaining 10 SAR transitions it to fully paid', () => {
  const state = buildInitialState();
  recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [
      { dueId: 'm1_1447_m0', amount: 20 },
      { dueId: 'm1_1447_m1', amount: 20 },
      { dueId: 'm1_1447_m2', amount: 10 },
    ],
    paymentAmount: 50,
    paymentMethod: 'نقدي',
    date: '2026-04-04',
    submissionKey: 'sub_s05_step1',
  });

  const res2 = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m2', amount: 10 }],
    paymentAmount: 10,
    paymentMethod: 'نقدي',
    date: '2026-04-05',
    submissionKey: 'sub_s05_step2',
  });

  assert.equal(res2.ok, true);
  const m2 = state.dues.find((d) => d.id === 'm1_1447_m2')!;
  assert.equal(m2.amountPaid, 20);
  assert.equal(m2.amountRemaining, 0);
  assert.equal(m2.status, 'paid');
  assert.equal(sumEffectivePayments(state.payments), 60);
});

test('Scenario 06: Reject overpayment, mismatch allocation, duplicate dueId, and unknown member', () => {
  const state = buildInitialState();

  const overpay = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m0', amount: 25 }],
    paymentAmount: 25,
    paymentMethod: 'نقدي',
    date: '2026-04-06',
    submissionKey: 'sub_s06_overpay',
  });
  assert.equal(overpay.ok, false);

  const mismatch = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m0', amount: 20 }],
    paymentAmount: 30,
    paymentMethod: 'نقدي',
    date: '2026-04-06',
    submissionKey: 'sub_s06_mismatch',
  });
  assert.equal(mismatch.ok, false);

  const duplicateDue = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [
      { dueId: 'm1_1447_m0', amount: 10 },
      { dueId: 'm1_1447_m0', amount: 10 },
    ],
    paymentAmount: 20,
    paymentMethod: 'نقدي',
    date: '2026-04-06',
    submissionKey: 'sub_s06_dup_due',
  });
  assert.equal(duplicateDue.ok, false);

  const wrongOwnerDue = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm2_1447_m0', amount: 20 }],
    paymentAmount: 20,
    paymentMethod: 'نقدي',
    date: '2026-04-06',
    submissionKey: 'sub_s06_wrong_owner',
  });
  assert.equal(wrongOwnerDue.ok, false);

  const unknownMember = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'non_existent',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m0', amount: 20 }],
    paymentAmount: 20,
    paymentMethod: 'نقدي',
    date: '2026-04-06',
    submissionKey: 'sub_s06_unknown',
  });
  assert.equal(unknownMember.ok, false);

  assert.equal(state.payments.length, 0);
  assert.equal(state.cashTransactions.length, 0);
});

test('Scenario 07: Double-click / retry idempotency prevents duplicate writes', () => {
  const state = buildInitialState();
  const payload = {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m0', amount: 20 }],
    paymentAmount: 20,
    paymentMethod: 'تحويل بنكي' as PaymentMethod,
    date: '2026-04-07',
    submissionKey: 'sub_s07_idemp_key',
  };

  const first = recordPaymentAtomicSim(state, FUND_MANAGER, payload);
  const second = recordPaymentAtomicSim(state, FUND_MANAGER, payload);

  assert.equal(first.ok, true);
  assert.equal(second.ok, false);
  assert.equal(state.payments.length, 1);
  assert.equal(state.cashTransactions.length, 1);
  assert.equal(state.dues.find((d) => d.id === 'm1_1447_m0')?.amountPaid, 20);
});

test('Scenario 08: Cross-year arrears payment does not mutate or duplicate current/future years', () => {
  const state = buildInitialState();

  const beforeOverview = computeMemberTotalFinancialOverview({
    memberId: 'm1',
    dues: state.dues,
    yearConfigs: state.yearConfigs,
    payments: state.payments,
  });
  // Year 1446 (340) + Year 1447 (340) = 680; untouched future year 1448 excluded from overdue/totalDue!
  assert.equal(beforeOverview.priorYearsOverdue, 340);
  assert.equal(beforeOverview.currentYearRemaining, 340);
  assert.equal(beforeOverview.totalDue, 680);

  const crossSummaryBefore = summarizeCrossYearOverdue({
    dues: state.dues,
    yearConfigs: state.yearConfigs,
    memberId: 'm1',
  });
  assert.equal(crossSummaryBefore.priorYearsOverdue, 340);
  assert.equal(crossSummaryBefore.currentYearRemaining, 340);

  // Pay 100 SAR toward prior year 1446 founding fee
  const pay1446 = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1446,
    allocationsInput: [{ dueId: 'm1_1446_founding', amount: 100 }],
    paymentAmount: 100,
    paymentMethod: 'شيك',
    date: '2026-04-08',
    submissionKey: 'sub_s08_1446_founding',
  });
  assert.equal(pay1446.ok, true);

  const afterOverview = computeMemberTotalFinancialOverview({
    memberId: 'm1',
    dues: state.dues,
    yearConfigs: state.yearConfigs,
    payments: state.payments,
  });
  assert.equal(afterOverview.priorYearsOverdue, 240);
  assert.equal(afterOverview.currentYearRemaining, 340); // 1447 completely untouched
  assert.equal(afterOverview.totalPaid, 100);
});

test('Scenario 09: Group Leader RBAC (read-only own group, denied mutations & other groups)', () => {
  assert.equal(canPerformAction(GROUP1_LEADER, 'payment:read', 'g1'), true);
  assert.equal(canPerformAction(GROUP1_LEADER, 'member:read', 'g1'), true);
  assert.equal(canPerformAction(GROUP1_LEADER, 'overdue:read', 'g1'), true);

  // Blocked from reading other groups
  assert.equal(canPerformAction(GROUP1_LEADER, 'payment:read', 'g2'), false);
  assert.equal(canPerformAction(GROUP1_LEADER, 'member:read', 'g2'), false);

  // Blocked from any financial mutation
  assert.equal(canPerformAction(GROUP1_LEADER, 'payment:write', 'g1'), false);
  const state = buildInitialState();
  const attempt = recordPaymentAtomicSim(state, GROUP1_LEADER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [{ dueId: 'm1_1447_m0', amount: 20 }],
    paymentAmount: 20,
    paymentMethod: 'نقدي',
    date: '2026-04-09',
    submissionKey: 'sub_s09_leader_try',
  });
  assert.equal(attempt.ok, false);
  assert.equal(state.payments.length, 0);
});

test('Scenario 10: Qitta Manager RBAC (restricted strictly to qittat page & actions)', () => {
  const sanitized = sanitizePermissionsForRole('مسؤول القطات', ALL_PAGE_IDS);
  assert.deepEqual(sanitized, ['qittat']);
  assert.equal(getDefaultLandingPage(QITTA_MANAGER), 'qittat');

  for (const page of ALL_PAGE_IDS) {
    assert.equal(canAccessPage(QITTA_MANAGER, page), page === 'qittat');
  }

  assert.equal(canPerformAction(QITTA_MANAGER, 'qitta:read'), true);
  assert.equal(canPerformAction(QITTA_MANAGER, 'qitta:write'), true);
  assert.equal(canPerformAction(QITTA_MANAGER, 'payment:read'), false);
  assert.equal(canPerformAction(QITTA_MANAGER, 'payment:write'), false);
  assert.equal(canPerformAction(QITTA_MANAGER, 'member:read'), false);
  assert.equal(canPerformAction(QITTA_MANAGER, 'overdue:read'), false);
  assert.equal(canPerformAction(QITTA_MANAGER, 'cash_transaction:read'), false);
});

test('Scenario 11: Documented payment reversal restores dues, inserts reversal ledger & cash expense, preserves audit trail', () => {
  const state = buildInitialState();

  // Add an approved fund expense of 50 SAR first so we test running balance recalculation too
  state.expenses.push({
    id: 'exp_1',
    operationNumber: 'EXP-001',
    title: 'ضيافة اجتماع',
    amount: 50,
    date: '2026-04-05',
    year: 1447,
    category: 'ضيافة ومناسبات',
    reason: 'اجتماع سنوي',
    balanceBefore: 120,
    balanceAfter: 70,
    recordedBy: FUND_MANAGER.name,
  });

  const rec = recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [
      { dueId: 'm1_1447_founding', amount: 100 },
      { dueId: 'm1_1447_m0', amount: 20 },
    ],
    paymentAmount: 120,
    paymentMethod: 'تحويل بنكي',
    date: '2026-04-01',
    submissionKey: 'sub_s11_orig',
  });
  assert.equal(rec.ok, true);
  if (!rec.ok) return;

  // Empty reversal reason must fail
  const badRev = reversePaymentAtomicSim(state, FUND_MANAGER, rec.payment.id, '  ', '2026-04-10');
  assert.equal(badRev.ok, false);

  // Group leader reversal must fail
  const leaderRev = reversePaymentAtomicSim(state, GROUP1_LEADER, rec.payment.id, 'تصحيح خطأ', '2026-04-10');
  assert.equal(leaderRev.ok, false);

  // Fund manager documented reversal succeeds
  const goodRev = reversePaymentAtomicSim(
    state,
    FUND_MANAGER,
    rec.payment.id,
    'تسجيل باسم عضو خاطئ وإعادة التوجيه',
    '2026-04-10'
  );
  assert.equal(goodRev.ok, true);

  // Double reversal blocked
  const doubleRev = reversePaymentAtomicSim(state, FUND_MANAGER, rec.payment.id, 'تكرار العكس', '2026-04-10');
  assert.equal(doubleRev.ok, false);

  // Original payment preserved and marked معكوس, reversal entry added
  const origAfter = state.payments.find((p) => p.id === rec.payment.id)!;
  assert.equal(origAfter.isReversed, true);
  assert.equal(origAfter.status, 'معكوس');
  assert.equal(state.payments.length, 2);

  // Effective payments sum returns to 0
  assert.equal(sumEffectivePayments(state.payments), 0);
  assert.equal(state.payments.filter(isEffectivePayment).length, 0);

  // Cash ledger net balance returns to 0 (120 income - 120 reversing expense)
  const netCash = state.cashTransactions.reduce(
    (acc, c) => acc + (c.direction === 'income' ? c.amount : -c.amount),
    0
  );
  assert.equal(netCash, 0);

  // Dues restored cleanly back to unpaid
  const foundingDue = state.dues.find((d) => d.id === 'm1_1447_founding')!;
  const m0Due = state.dues.find((d) => d.id === 'm1_1447_m0')!;
  assert.equal(foundingDue.amountPaid, 0);
  assert.equal(foundingDue.amountRemaining, 100);
  assert.equal(foundingDue.status, 'overdue');
  assert.equal(m0Due.amountPaid, 0);
  assert.equal(m0Due.amountRemaining, 20);
  assert.equal(m0Due.status, 'overdue');

  // Expenses running balance recalculated against effective revenue
  const recalcExpenses = recalculateExpensesRunningBalance(
    state.expenses,
    sumEffectivePayments(state.payments)
  );
  assert.equal(recalcExpenses[0].balanceBefore, 0);
  assert.equal(recalcExpenses[0].balanceAfter, -50);

  // Audit log recorded both recording & reversal
  assert.equal(state.auditLogs.some((a) => a.actionType === 'payment_recorded'), true);
  assert.equal(state.auditLogs.some((a) => a.actionType === 'payment_reversed'), true);
});

test('Scenario 12: Reload / JSON serialization re-derivation produces identical balances and statuses', () => {
  const state = buildInitialState();

  // Pay 140 SAR in 1447 (100 founding + 2 months) and 20 SAR in 1446
  recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1447,
    allocationsInput: [
      { dueId: 'm1_1447_founding', amount: 100 },
      { dueId: 'm1_1447_m0', amount: 20 },
      { dueId: 'm1_1447_m1', amount: 20 },
    ],
    paymentAmount: 140,
    paymentMethod: 'تحويل بنكي',
    date: '2026-04-01',
    submissionKey: 'sub_s12_a',
  });
  recordPaymentAtomicSim(state, FUND_MANAGER, {
    memberId: 'm1',
    year: 1446,
    allocationsInput: [{ dueId: 'm1_1446_m0', amount: 20 }],
    paymentAmount: 20,
    paymentMethod: 'نقدي',
    date: '2026-04-02',
    submissionKey: 'sub_s12_b',
  });

  // Simulate full DB reload via JSON clone
  const reloaded: LedgerState = {
    ...JSON.parse(JSON.stringify({ ...state, idempotencyKeys: Array.from(state.idempotencyKeys) })),
    idempotencyKeys: new Set(state.idempotencyKeys),
  };

  const overview = computeMemberTotalFinancialOverview({
    memberId: 'm1',
    dues: reloaded.dues,
    yearConfigs: reloaded.yearConfigs,
    payments: reloaded.payments,
  });

  assert.equal(overview.effectivePaymentsCount, 2);
  assert.equal(overview.totalPaid, 160);
  assert.equal(overview.currentYearRemaining, 200);
  assert.equal(overview.priorYearsOverdue, 320);
  assert.equal(sumEffectivePayments(reloaded.payments), 160);

  const cashNet = reloaded.cashTransactions.reduce(
    (sum, t) => addCurrency(sum, t.direction === 'income' ? t.amount : -t.amount),
    0
  );
  assert.equal(subtractCurrency(cashNet, sumEffectivePayments(reloaded.payments)), 0);
});
