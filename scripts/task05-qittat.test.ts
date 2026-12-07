import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyQittaPaymentState,
  buildEqualQittaShares,
  buildIndependentQittaReport,
  computeQittaFinancialSummary,
  computeQittaParticipantStatus,
  computeQittaStatus,
  generateQittaReceiptNumber,
  normalizeParticipantStatus,
  normalizeQittaStatus,
  validateAndBuildQittaEditPlan,
  validateManualQittaShares,
  validateQittaCancellation,
  validateQittaCreationDraft,
  validateQittaPaymentInput,
  type QittaMemberCandidate,
} from '../src/utils/qittat';
import {
  addCurrency,
  fromHalalas,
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
  CashTransaction,
  Expense,
  PaymentRecord,
  Qitta,
  QittaPayment,
  SystemUser,
} from '../src/types';

interface QittaLedgerHarness {
  qittat: Qitta[];
  qittaPayments: QittaPayment[];
  idempotencyLocks: Set<string>;
  payments: PaymentRecord[];
  expenses: Expense[];
  cashTransactions: CashTransaction[];
}

function makeMembers(count: number): QittaMemberCandidate[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `mem-${idx + 1}`,
    name: `العضو رقم ${idx + 1}`,
    groupId: idx < 4 ? 'grp-1' : 'grp-2',
    groupName: idx < 4 ? 'مجموعة أ' : 'مجموعة ب',
    memberStatus: 'نشط' as const,
  }));
}

function makeHarness(): QittaLedgerHarness {
  return {
    qittat: [],
    qittaPayments: [],
    idempotencyLocks: new Set<string>(),
    payments: [
      {
        id: 'pay-sub-1',
        receiptNumber: 'REC-2026-0001',
        memberId: 'mem-1',
        memberName: 'العضو رقم 1',
        groupId: 'grp-1',
        year: 2026,
        months: [0],
        monthsLabel: 'يناير',
        coversFounding: true,
        dueAmount: 300,
        amount: 300,
        remainingAmount: 0,
        paymentMethod: 'تحويل بنكي',
        status: 'مسدد',
        date: '2026-01-15',
      },
    ],
    expenses: [
      {
        id: 'exp-1',
        operationNumber: 'EXP-2026-0001',
        title: 'مصروف إداري',
        category: 'تشغيلي',
        amount: 100,
        year: 2026,
        date: '2026-02-01',
        balanceBefore: 300,
        balanceAfter: 200,
      },
    ],
    cashTransactions: [
      {
        id: 'tx-sub-1',
        type: 'سداد',
        referenceId: 'pay-sub-1',
        memberId: 'mem-1',
        amount: 300,
        date: '2026-01-15',
        description: 'اشتراك تأسيس ويناير',
        balanceAfter: 300,
      },
      {
        id: 'tx-exp-1',
        type: 'مصروف',
        referenceId: 'exp-1',
        amount: 100,
        date: '2026-02-01',
        description: 'مصروف إداري',
        balanceAfter: 200,
      },
    ],
  };
}

function fundBalanceSnapshot(h: QittaLedgerHarness) {
  const totalSubs = sumEffectivePayments(h.payments);
  const totalExps = addCurrency(...h.expenses.map((e) => e.amount));
  return {
    totalSubs,
    totalExps,
    netBalance: subtractCurrency(totalSubs, totalExps),
    cashTxCount: h.cashTransactions.length,
    paymentsCount: h.payments.length,
    expensesCount: h.expenses.length,
  };
}

function createQittaInHarness(
  h: QittaLedgerHarness,
  draft: Parameters<typeof validateQittaCreationDraft>[0],
  membersMap: Map<string, QittaMemberCandidate>,
  idempotencyKey: string
): Qitta {
  if (h.idempotencyLocks.has(`create_${idempotencyKey}`)) {
    const existing = h.qittat.find((q) => q.idempotencyKey === idempotencyKey);
    assert.ok(existing);
    return existing;
  }
  const res = validateQittaCreationDraft(draft, membersMap);
  assert.equal(res.ok, true, res.ok ? undefined : res.error);
  if (!res.ok) throw new Error(res.error);

  const created: Qitta = {
    ...res.qittaInput,
    id: `qit-${h.qittat.length + 1}`,
    idempotencyKey,
  };
  h.idempotencyLocks.add(`create_${idempotencyKey}`);
  h.qittat.push(created);
  return created;
}

function recordPaymentInHarness(
  h: QittaLedgerHarness,
  qittaId: string,
  memberId: string,
  amount: number,
  paymentDate: string,
  idempotencyKey: string,
  notes = ''
): { qitta: Qitta; payment: QittaPayment } {
  if (h.idempotencyLocks.has(`pay_${idempotencyKey}`)) {
    const existingPayment = h.qittaPayments.find((p) => p.idempotencyKey === idempotencyKey)!;
    const existingQitta = h.qittat.find((q) => q.id === qittaId)!;
    return { qitta: existingQitta, payment: existingPayment };
  }

  const idx = h.qittat.findIndex((q) => q.id === qittaId);
  assert.ok(idx >= 0, 'Qitta not found');
  const currentQitta = h.qittat[idx];

  const validation = validateQittaPaymentInput(currentQitta, memberId, amount, paymentDate);
  if (!validation.ok) {
    throw new Error(validation.error);
  }
  const { plan } = validation;
  const updatedQitta = applyQittaPaymentState(currentQitta, memberId, amount, paymentDate);

  const payment: QittaPayment = {
    id: `qpay-${h.qittaPayments.length + 1}`,
    receiptNumber: generateQittaReceiptNumber(paymentDate, `SEQ${h.qittaPayments.length + 1}`),
    qittaId,
    qittaNameSnapshot: currentQitta.name,
    memberId,
    memberNameSnapshot: plan.participant.memberName,
    groupId: plan.participant.groupId,
    amount: fromHalalas(plan.amountHalalas),
    amountHalalas: plan.amountHalalas,
    shareAmountSnapshot: plan.participant.shareAmount,
    paidBeforeSnapshot: fromHalalas(plan.paidBeforeHalalas),
    remainingAfterSnapshot: fromHalalas(plan.remainingAfterHalalas),
    paymentDate,
    notes,
    recordedByUid: 'usr-qitta',
    recordedByName: 'مسؤول القطات',
    createdAt: paymentDate,
    idempotencyKey,
    entryType: 'payment',
  };

  h.qittat[idx] = updatedQitta;
  h.qittaPayments.push(payment);
  h.idempotencyLocks.add(`pay_${idempotencyKey}`);
  return { qitta: updatedQitta, payment };
}

test('Scenario 1: Equal split 700 SAR across 7 active participants equals 100 SAR each', () => {
  const harness = makeHarness();
  const members = makeMembers(7);
  const map = new Map(members.map((m) => [m.id, m]));

  const qitta = createQittaInHarness(
    harness,
    {
      name: 'حجز فندق العائلة',
      reason: 'استئجار فندق لمناسبة عائلية',
      billDate: '2026-04-10',
      totalAmount: 700,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'key-hotel-700'
  );

  assert.equal(normalizeQittaStatus(qitta.status), 'قيد التحصيل');
  assert.equal(qitta.totalAmount, 700);
  assert.equal(qitta.collectedAmount, 0);
  assert.equal(qitta.remainingAmount, 700);
  assert.equal(qitta.participants.length, 7);
  for (const p of qitta.participants) {
    assert.equal(p.shareAmount, 100);
    assert.equal(p.paidAmount, 0);
    assert.equal(p.status, 'غير مسدد');
  }
});

test('Scenario 2: Uneven equal split preserves exact halalas (100 / 3 = 33.34 + 33.33 + 33.33)', () => {
  const members = makeMembers(3);
  const res = buildEqualQittaShares(100, members);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.totalHalalas, 10000);
  assert.deepEqual(
    res.participants.map((p) => p.shareAmount),
    [33.34, 33.33, 33.33]
  );
  const sumHalalas = res.participants.reduce((s, p) => s + toHalalas(p.shareAmount), 0);
  assert.equal(sumHalalas, 10000);
});

test('Scenario 3: Manual custom shares require exact total match and reject duplicates or inactive members', () => {
  const members = makeMembers(4);
  members[3] = { ...members[3], memberStatus: 'موقوف' };

  const validManual = validateManualQittaShares(500, [
    { member: members[0], shareAmount: 200 },
    { member: members[1], shareAmount: 150.5 },
    { member: members[2], shareAmount: 149.5 },
  ]);
  assert.equal(validManual.ok, true);

  const mismatchedManual = validateManualQittaShares(500, [
    { member: members[0], shareAmount: 200 },
    { member: members[1], shareAmount: 150 },
    { member: members[2], shareAmount: 140 },
  ]);
  assert.equal(mismatchedManual.ok, false);
  if (!mismatchedManual.ok) {
    assert.match(mismatchedManual.error, /لا يساوي إجمالي القطة/);
  }

  const duplicateMember = validateManualQittaShares(400, [
    { member: members[0], shareAmount: 200 },
    { member: members[0], shareAmount: 200 },
  ]);
  assert.equal(duplicateMember.ok, false);

  const inactiveMember = validateManualQittaShares(400, [
    { member: members[0], shareAmount: 200 },
    { member: members[3], shareAmount: 200 },
  ]);
  assert.equal(inactiveMember.ok, false);

  const zeroShare = validateManualQittaShares(200, [
    { member: members[0], shareAmount: 200 },
    { member: members[1], shareAmount: 0 },
  ]);
  assert.equal(zeroShare.ok, false);
});

test('Scenario 4 & 5: Full payment, partial installments, receipt generation & idempotency guard', () => {
  const harness = makeHarness();
  const members = makeMembers(7);
  const map = new Map(members.map((m) => [m.id, m]));
  const qitta = createQittaInHarness(
    harness,
    {
      name: 'فندق مكة',
      reason: 'إقامة ليلة',
      billDate: '2026-04-10',
      totalAmount: 700,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'key-makkah'
  );

  // Full payment by mem-1
  const full1 = recordPaymentInHarness(harness, qitta.id, 'mem-1', 100, '2026-04-11', 'pay-k-1', 'سداد كامل');
  assert.equal(full1.payment.receiptNumber.startsWith('QIT-2026-'), true);
  assert.equal(full1.payment.remainingAfterSnapshot, 0);
  const p1 = full1.qitta.participants.find((p) => p.memberId === 'mem-1')!;
  assert.equal(p1.paidAmount, 100);
  assert.equal(p1.status, 'مسدد بالكامل');

  // Idempotent retry must NOT duplicate payment
  const retry1 = recordPaymentInHarness(harness, qitta.id, 'mem-1', 100, '2026-04-11', 'pay-k-1');
  assert.equal(retry1.payment.id, full1.payment.id);
  assert.equal(harness.qittaPayments.length, 1);

  // Partial payment 40 SAR by mem-2
  const part1 = recordPaymentInHarness(harness, qitta.id, 'mem-2', 40, '2026-04-12', 'pay-k-2', 'دفعة أولى');
  const p2AfterPart1 = part1.qitta.participants.find((p) => p.memberId === 'mem-2')!;
  assert.equal(p2AfterPart1.paidAmount, 40);
  assert.equal(p2AfterPart1.status, 'مدفوع جزئياً');
  assert.equal(part1.payment.remainingAfterSnapshot, 60);
  assert.equal(part1.qitta.collectedAmount, 140);
  assert.equal(part1.qitta.remainingAmount, 560);

  // Second installment 60 SAR completes mem-2
  const part2 = recordPaymentInHarness(harness, qitta.id, 'mem-2', 60, '2026-04-13', 'pay-k-3', 'دفعة ثانية');
  const p2AfterPart2 = part2.qitta.participants.find((p) => p.memberId === 'mem-2')!;
  assert.equal(p2AfterPart2.paidAmount, 100);
  assert.equal(p2AfterPart2.status, 'مسدد بالكامل');
  assert.equal(part2.payment.paidBeforeSnapshot, 40);
  assert.equal(part2.payment.remainingAfterSnapshot, 0);
  assert.equal(harness.qittaPayments.length, 3);
});

test('Scenario 6: Overpayment, zero/negative payment, invalid date, and already-paid participant rejected', () => {
  const harness = makeHarness();
  const members = makeMembers(2);
  const map = new Map(members.map((m) => [m.id, m]));
  const qitta = createQittaInHarness(
    harness,
    {
      name: 'وجبة عشاء',
      reason: 'اجتماع',
      billDate: '2026-04-10',
      totalAmount: 200,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'key-dinner'
  );

  recordPaymentInHarness(harness, qitta.id, 'mem-1', 40, '2026-04-11', 'pay-d-1');

  const overpay = validateQittaPaymentInput(harness.qittat[0], 'mem-1', 60.01, '2026-04-12');
  assert.equal(overpay.ok, false);
  if (!overpay.ok) assert.match(overpay.error, /يتجاوز المتبقي/);

  const zeroPay = validateQittaPaymentInput(harness.qittat[0], 'mem-1', 0, '2026-04-12');
  assert.equal(zeroPay.ok, false);

  const negPay = validateQittaPaymentInput(harness.qittat[0], 'mem-1', -10, '2026-04-12');
  assert.equal(negPay.ok, false);

  const badDate = validateQittaPaymentInput(harness.qittat[0], 'mem-1', 10, '2026-02-30');
  assert.equal(badDate.ok, false);

  // Pay remaining 60 then try paying again
  recordPaymentInHarness(harness, qitta.id, 'mem-1', 60, '2026-04-12', 'pay-d-2');
  const alreadyPaid = validateQittaPaymentInput(harness.qittat[0], 'mem-1', 10, '2026-04-13');
  assert.equal(alreadyPaid.ok, false);
});

test('Scenario 7: Paying all 7 participants transitions Qitta automatically to مكتملة السداد', () => {
  const harness = makeHarness();
  const members = makeMembers(7);
  const map = new Map(members.map((m) => [m.id, m]));
  let qitta = createQittaInHarness(
    harness,
    {
      name: 'مخيم ربيعي',
      reason: 'رحلة سنوية',
      billDate: '2026-04-10',
      totalAmount: 700,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'key-camp'
  );

  for (let i = 0; i < 6; i++) {
    qitta = recordPaymentInHarness(harness, qitta.id, members[i].id, 100, '2026-04-12', `camp-pay-${i}`).qitta;
    assert.equal(qitta.status, 'قيد التحصيل');
  }

  // 7th participant completes the Qitta
  qitta = recordPaymentInHarness(harness, qitta.id, members[6].id, 100, '2026-04-12', 'camp-pay-6').qitta;
  assert.equal(qitta.status, 'مكتملة السداد');
  const summary = computeQittaFinancialSummary(qitta);
  assert.equal(summary.collectedAmount, 700);
  assert.equal(summary.remainingAmount, 0);
  assert.equal(summary.pct, 100);
  assert.equal(summary.paidCount, 7);
});

test('Scenario 8: Protected Qitta editing guards paid participants and recalculates safely', () => {
  const harness = makeHarness();
  const members = makeMembers(4);
  const map = new Map(members.map((m) => [m.id, m]));

  const qitta = createQittaInHarness(
    harness,
    {
      name: 'ضيافة العيد',
      reason: 'تجهيز الضيافة',
      billDate: '2026-04-10',
      totalAmount: 300,
      distributionMode: 'custom',
      participants: [
        { memberId: 'mem-1', shareAmount: 100 },
        { memberId: 'mem-2', shareAmount: 100 },
        { memberId: 'mem-3', shareAmount: 100 },
      ],
    },
    map,
    'key-eid'
  );

  const afterPay = recordPaymentInHarness(harness, qitta.id, 'mem-1', 80, '2026-04-11', 'eid-p1').qitta;

  // 1) Cannot remove mem-1 who paid 80 SAR
  const removePaidErr = validateAndBuildQittaEditPlan(
    afterPay,
    {
      name: afterPay.name,
      reason: afterPay.reason,
      description: afterPay.description,
      billDate: afterPay.billDate!,
      totalAmount: 200,
      distributionMode: 'custom',
      participants: [
        { memberId: 'mem-2', shareAmount: 100 },
        { memberId: 'mem-3', shareAmount: 100 },
      ],
    },
    map
  );
  assert.equal(removePaidErr.ok, false);
  if (!removePaidErr.ok) assert.match(removePaidErr.error, /له دفعات مسجلة/);

  // 2) Cannot lower mem-1 share below 80 SAR
  const lowerShareErr = validateAndBuildQittaEditPlan(
    afterPay,
    {
      name: afterPay.name,
      reason: afterPay.reason,
      description: afterPay.description,
      billDate: afterPay.billDate!,
      totalAmount: 300,
      distributionMode: 'custom',
      participants: [
        { memberId: 'mem-1', shareAmount: 70 },
        { memberId: 'mem-2', shareAmount: 115 },
        { memberId: 'mem-3', shareAmount: 115 },
      ],
    },
    map
  );
  assert.equal(lowerShareErr.ok, false);
  if (!lowerShareErr.ok) assert.match(lowerShareErr.error, /أقل من المبلغ المسدد/);

  // 3) Cannot lower total below collected (80)
  const lowerTotalErr = validateAndBuildQittaEditPlan(
    afterPay,
    {
      name: afterPay.name,
      reason: afterPay.reason,
      description: afterPay.description,
      billDate: afterPay.billDate!,
      totalAmount: 60,
      distributionMode: 'equal',
      participants: [
        { memberId: 'mem-1', shareAmount: 20 },
        { memberId: 'mem-2', shareAmount: 20 },
        { memberId: 'mem-3', shareAmount: 20 },
      ],
    },
    map
  );
  assert.equal(lowerTotalErr.ok, false);

  // 4) Valid edit: remove unpaid mem-3, add mem-4, adjust total to 400
  const validEdit = validateAndBuildQittaEditPlan(
    afterPay,
    {
      name: 'ضيافة العيد المحدّثة',
      reason: afterPay.reason,
      description: afterPay.description,
      billDate: afterPay.billDate!,
      totalAmount: 400,
      distributionMode: 'custom',
      participants: [
        { memberId: 'mem-1', shareAmount: 150 },
        { memberId: 'mem-2', shareAmount: 150 },
        { memberId: 'mem-4', shareAmount: 100 },
      ],
    },
    map
  );
  assert.equal(validEdit.ok, true);
  if (validEdit.ok) {
    assert.equal(validEdit.plan.hasFinancialChanges, true);
    assert.deepEqual(validEdit.plan.addedMemberNames, ['العضو رقم 4']);
    assert.deepEqual(validEdit.plan.removedMemberNames, ['العضو رقم 3']);
    assert.equal(validEdit.plan.updatedQitta.collectedAmount, 80);
    assert.equal(validEdit.plan.updatedQitta.remainingAmount, 320);
    const updatedMem1 = validEdit.plan.updatedQitta.participants.find((p) => p.memberId === 'mem-1')!;
    assert.equal(updatedMem1.status, 'مدفوع جزئياً');
  }
});

test('Scenario 9: Documented cancellation requires reason, preserves historical payments, and blocks new actions', () => {
  const harness = makeHarness();
  const members = makeMembers(2);
  const map = new Map(members.map((m) => [m.id, m]));

  const qitta = createQittaInHarness(
    harness,
    {
      name: 'رحلة بحرية',
      reason: 'حجز قارب',
      billDate: '2026-04-10',
      totalAmount: 200,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'key-boat'
  );

  const afterPay = recordPaymentInHarness(harness, qitta.id, 'mem-1', 50, '2026-04-11', 'boat-p1').qitta;

  const emptyReason = validateQittaCancellation(afterPay, '  ');
  assert.equal(emptyReason.ok, false);

  const validCancel = validateQittaCancellation(afterPay, 'تم إلغاء الحجز بسبب سوء الأحوال الجوية');
  assert.equal(validCancel.ok, true);

  const cancelledQitta: Qitta = {
    ...afterPay,
    status: 'ملغاة',
    cancellationReason: validCancel.ok ? validCancel.reason : '',
  };

  // Historical records stay intact
  assert.equal(cancelledQitta.participants[0].paidAmount, 50);
  assert.equal(harness.qittaPayments.length, 1);

  // Blocked from receiving payments or edits
  const blockedPay = validateQittaPaymentInput(cancelledQitta, 'mem-2', 50, '2026-04-12');
  assert.equal(blockedPay.ok, false);
  const blockedEdit = validateAndBuildQittaEditPlan(
    cancelledQitta,
    {
      name: cancelledQitta.name,
      reason: cancelledQitta.reason,
      description: cancelledQitta.description,
      billDate: cancelledQitta.billDate!,
      totalAmount: 200,
      distributionMode: 'equal',
      participants: cancelledQitta.participants.map((p) => ({ memberId: p.memberId, shareAmount: p.shareAmount })),
    },
    map
  );
  assert.equal(blockedEdit.ok, false);
});

test('Scenario 10: Complete financial isolation from general fund + RBAC & single active Qitta manager rules', () => {
  const harness = makeHarness();
  const beforeSnapshot = fundBalanceSnapshot(harness);

  const members = makeMembers(7);
  const map = new Map(members.map((m) => [m.id, m]));
  const q1 = createQittaInHarness(
    harness,
    {
      name: 'قطة 1',
      reason: 'غرض 1',
      billDate: '2026-04-10',
      totalAmount: 700,
      distributionMode: 'equal',
      participants: members.map((m) => ({ memberId: m.id })),
    },
    map,
    'iso-1'
  );
  recordPaymentInHarness(harness, q1.id, 'mem-1', 100, '2026-04-11', 'iso-p1');
  recordPaymentInHarness(harness, q1.id, 'mem-2', 50, '2026-04-12', 'iso-p2');

  const q2Cancelled: Qitta = {
    ...createQittaInHarness(
      harness,
      {
        name: 'قطة 2 ملغاة',
        reason: 'غرض 2',
        billDate: '2026-04-14',
        totalAmount: 200,
        distributionMode: 'equal',
        participants: members.slice(0, 2).map((m) => ({ memberId: m.id })),
      },
      map,
      'iso-2'
    ),
    status: 'ملغاة',
    cancellationReason: 'إلغاء موثق',
  };
  harness.qittat[1] = q2Cancelled;

  // Verify ZERO mutation of general fund revenues, expenses, cashTransactions, netBalance
  const afterSnapshot = fundBalanceSnapshot(harness);
  assert.deepEqual(afterSnapshot, beforeSnapshot);
  assert.equal(afterSnapshot.netBalance, 200);

  // Verify Independent Qittat Report excludes cancelled Qittat from active collected KPIs
  const report = buildIndependentQittaReport(harness.qittat, harness.qittaPayments);
  assert.equal(report.activeQittatCount, 1);
  assert.equal(report.cancelledCount, 1);
  assert.equal(report.totalRequired, 700);
  assert.equal(report.totalCollected, 150);
  assert.equal(report.totalRemaining, 550);
  assert.equal(report.paymentsCount, 2);

  // Verify RBAC isolation
  const qittaManager: SystemUser = {
    id: 'u-qitta',
    name: 'فهد القطات',
    username: 'fahad.qitta',
    role: 'مسؤول القطات',
    linkedMemberId: 'mem-1',
    linkedMemberName: 'العضو رقم 1',
    permissions: ['qittat', 'dashboard', 'users'], // Even if dirty permissions exist, RBAC blocks them
    status: 'نشط',
    createdAt: '2026-01-01',
  };
  assert.equal(getDefaultLandingPage(qittaManager), 'qittat');
  assert.deepEqual(sanitizePermissionsForRole('مسؤول القطات', ALL_PAGE_IDS), ['qittat']);
  assert.equal(canAccessPage(qittaManager, 'qittat'), true);
  for (const page of ALL_PAGE_IDS) {
    if (page !== 'qittat') {
      assert.equal(canAccessPage(qittaManager, page), false, `Qitta manager must NOT access ${page}`);
    }
  }
  assert.equal(canPerformAction(qittaManager, 'qitta:read'), true);
  assert.equal(canPerformAction(qittaManager, 'qitta:write'), true);
  assert.equal(canPerformAction(qittaManager, 'payment:write'), false);
  assert.equal(canPerformAction(qittaManager, 'expense:write'), false);
  assert.equal(canPerformAction(qittaManager, 'member:read'), false);
  assert.equal(canPerformAction(qittaManager, 'report:read'), false);
  assert.equal(canPerformAction(qittaManager, 'user:manage'), false);

  // Group leader CANNOT access Qittat at all
  const groupLeader: SystemUser = {
    id: 'u-leader',
    name: 'رئيس أ',
    username: 'leader.a',
    role: 'رئيس المجموعة',
    groupId: 'grp-1',
    groupName: 'مجموعة أ',
    permissions: ALL_PAGE_IDS,
    status: 'نشط',
    createdAt: '2026-01-01',
  };
  assert.equal(canAccessPage(groupLeader, 'qittat'), false);
  assert.equal(canPerformAction(groupLeader, 'qitta:read'), false);
  assert.equal(canPerformAction(groupLeader, 'qitta:write'), false);
  assert.equal(assertAuthorized(groupLeader, 'qitta:write').ok, false);

  // Fund manager has full Qittat access
  const admin: SystemUser = {
    id: 'u-admin',
    name: 'مدير الصندوق',
    username: 'admin',
    role: 'مدير الصندوق',
    permissions: ALL_PAGE_IDS,
    status: 'نشط',
    createdAt: '2026-01-01',
  };
  assert.equal(canAccessPage(admin, 'qittat'), true);
  assert.equal(canPerformAction(admin, 'qitta:read'), true);
  assert.equal(canPerformAction(admin, 'qitta:write'), true);

  // Legacy normalization compatibility
  assert.equal(normalizeQittaStatus('جديدة'), 'قيد التحصيل');
  assert.equal(normalizeQittaStatus('مكتملة'), 'مكتملة السداد');
  assert.equal(normalizeParticipantStatus('سدد كامل المبلغ'), 'مسدد بالكامل');
  assert.equal(normalizeParticipantStatus('دفع جزئياً'), 'مدفوع جزئياً');
  assert.equal(computeQittaStatus([{ paidAmount: 100, shareAmount: 100 }]), 'مكتملة السداد');
  assert.equal(computeQittaParticipantStatus(40, 100), 'مدفوع جزئياً');
});
