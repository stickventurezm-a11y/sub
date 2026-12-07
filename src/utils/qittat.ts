import {
  Qitta,
  QittaParticipant,
  QittaParticipantStatus,
  QittaPayment,
  QittaStatus,
} from '../types';
import {
  distributeAmountExactly,
  fromHalalas,
  getTodayIsoDate,
  toHalalas,
} from './formatters';

export type CanonicalQittaStatus = 'قيد التحصيل' | 'مكتملة السداد' | 'ملغاة';
export type CanonicalParticipantStatus = 'غير مسدد' | 'مدفوع جزئياً' | 'مسدد بالكامل';

export interface QittaMemberCandidate {
  id: string;
  name: string;
  groupId: string;
  groupName?: string;
  memberStatus: 'نشط' | 'موقوف';
}

export function normalizeQittaStatus(status?: string): CanonicalQittaStatus {
  if (status === 'ملغاة') return 'ملغاة';
  if (status === 'مكتملة السداد' || status === 'مكتملة') return 'مكتملة السداد';
  return 'قيد التحصيل';
}

export function computeQittaParticipantStatus(
  paidAmount: number,
  shareAmount: number
): CanonicalParticipantStatus {
  const paidH = toHalalas(paidAmount);
  const shareH = toHalalas(shareAmount);
  if (shareH > 0 && paidH >= shareH) return 'مسدد بالكامل';
  if (paidH > 0) return 'مدفوع جزئياً';
  return 'غير مسدد';
}

export function normalizeParticipantStatus(
  status?: string,
  paidAmount?: number,
  shareAmount?: number
): CanonicalParticipantStatus {
  if (paidAmount !== undefined && shareAmount !== undefined) {
    return computeQittaParticipantStatus(paidAmount, shareAmount);
  }
  if (status === 'مسدد بالكامل' || status === 'سدد كامل المبلغ') return 'مسدد بالكامل';
  if (status === 'مدفوع جزئياً' || status === 'دفع جزئياً') return 'مدفوع جزئياً';
  return 'غير مسدد';
}

export function computeQittaStatus(
  participants: Pick<QittaParticipant, 'paidAmount' | 'shareAmount'>[],
  currentStatus?: QittaStatus | string
): CanonicalQittaStatus {
  if (currentStatus === 'ملغاة') return 'ملغاة';
  if (participants.length === 0) return 'قيد التحصيل';
  const allPaid = participants.every(
    (p) => toHalalas(p.shareAmount) > 0 && toHalalas(p.paidAmount) >= toHalalas(p.shareAmount)
  );
  return allPaid ? 'مكتملة السداد' : 'قيد التحصيل';
}

export function computeQittaFinancialSummary(qitta: Qitta) {
  const totalHalalas = toHalalas(qitta.totalAmount);
  const collectedHalalas = qitta.participants.reduce(
    (sum, p) => sum + toHalalas(p.paidAmount),
    0
  );
  const remainingHalalas = Math.max(0, totalHalalas - collectedHalalas);
  const pct =
    totalHalalas > 0
      ? Math.min(100, Math.round((collectedHalalas / totalHalalas) * 100))
      : 0;

  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const p of qitta.participants) {
    const st = computeQittaParticipantStatus(p.paidAmount, p.shareAmount);
    if (st === 'مسدد بالكامل') paidCount++;
    else if (st === 'مدفوع جزئياً') partialCount++;
    else unpaidCount++;
  }

  return {
    totalHalalas,
    totalAmount: fromHalalas(totalHalalas),
    collectedHalalas,
    collectedAmount: fromHalalas(collectedHalalas),
    remainingHalalas,
    remainingAmount: fromHalalas(remainingHalalas),
    pct,
    paidCount,
    partialCount,
    unpaidCount,
    totalParticipants: qitta.participants.length,
    normalizedStatus: normalizeQittaStatus(qitta.status),
  };
}

export function isValidIsoDateString(dateStr?: string): boolean {
  if (!dateStr || typeof dateStr !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(dateStr);
}

export function generateQittaReceiptNumber(
  paymentDate: string,
  uniqueSeed?: string
): string {
  const yearMatch = /^(\d{4})/.exec(paymentDate || getTodayIsoDate());
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const rawSuffix =
    uniqueSeed ||
    `${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const cleanSuffix = rawSuffix.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(-6).padStart(6, '0');
  return `QIT-${year}-${cleanSuffix}`;
}

export function buildEqualQittaShares(
  totalAmount: number,
  participants: QittaMemberCandidate[]
): { ok: true; participants: QittaParticipant[]; totalHalalas: number } | { ok: false; error: string } {
  const totalHalalas = toHalalas(totalAmount);
  if (!Number.isFinite(totalAmount) || totalHalalas <= 0) {
    return { ok: false, error: 'يجب أن يكون إجمالي مبلغ القطة أكبر من صفر.' };
  }
  if (!participants || participants.length === 0) {
    return { ok: false, error: 'يجب اختيار مشارك واحد على الأقل من أعضاء الصندوق.' };
  }

  const seenIds = new Set<string>();
  for (const m of participants) {
    if (!m.id) return { ok: false, error: 'بيانات أحد المشاركين غير صالحة.' };
    if (seenIds.has(m.id)) {
      return { ok: false, error: `لا يمكن تكرار العضو "${m.name}" في نفس القطة.` };
    }
    seenIds.add(m.id);
    if (m.memberStatus !== 'نشط') {
      return { ok: false, error: `العضو "${m.name}" غير نشط حالياً ولا يمكن إضافته لقطة جديدة.` };
    }
  }

  if (totalHalalas < participants.length) {
    return { ok: false, error: 'المبلغ الإجمالي أصغر من أن يوزع على عدد المشاركين المختارين.' };
  }

  const shares = distributeAmountExactly(fromHalalas(totalHalalas), participants.length);
  const built: QittaParticipant[] = participants.map((m, idx) => ({
    memberId: m.id,
    memberName: m.name,
    groupId: m.groupId ?? '',
    groupName: m.groupName,
    shareAmount: shares[idx] ?? 0,
    paidAmount: 0,
    status: 'غير مسدد',
  }));

  return { ok: true, participants: built, totalHalalas };
}

export function validateManualQittaShares(
  totalAmount: number,
  entries: Array<{ member: QittaMemberCandidate; shareAmount: number }>
): { ok: true; participants: QittaParticipant[]; totalHalalas: number } | { ok: false; error: string } {
  const totalHalalas = toHalalas(totalAmount);
  if (!Number.isFinite(totalAmount) || totalHalalas <= 0) {
    return { ok: false, error: 'يجب أن يكون إجمالي مبلغ القطة أكبر من صفر.' };
  }
  if (!entries || entries.length === 0) {
    return { ok: false, error: 'يجب اختيار مشارك واحد على الأقل.' };
  }

  const seenIds = new Set<string>();
  let sharesSumHalalas = 0;
  const built: QittaParticipant[] = [];

  for (const entry of entries) {
    const { member, shareAmount } = entry;
    if (!member || !member.id) {
      return { ok: false, error: 'أحد المشاركين المختارين غير موجود.' };
    }
    if (seenIds.has(member.id)) {
      return { ok: false, error: `لا يمكن تكرار العضو "${member.name}" داخل القطة.` };
    }
    seenIds.add(member.id);
    if (member.memberStatus !== 'نشط') {
      return { ok: false, error: `العضو "${member.name}" غير نشط ولا يمكن تضمينه في قطة جديدة.` };
    }

    const shareH = toHalalas(shareAmount);
    if (!Number.isFinite(shareAmount) || shareH <= 0) {
      return { ok: false, error: `يجب أن يكون نصيب المشارك "${member.name}" أكبر من صفر.` };
    }
    sharesSumHalalas += shareH;
    built.push({
      memberId: member.id,
      memberName: member.name,
      groupId: member.groupId ?? '',
      groupName: member.groupName,
      shareAmount: fromHalalas(shareH),
      paidAmount: 0,
      status: 'غير مسدد',
    });
  }

  if (sharesSumHalalas !== totalHalalas) {
    const diff = fromHalalas(totalHalalas - sharesSumHalalas);
    return {
      ok: false,
      error: `مجموع أنصبة المشاركين (${fromHalalas(sharesSumHalalas).toFixed(2)}) لا يساوي إجمالي القطة (${fromHalalas(totalHalalas).toFixed(2)})؛ الفرق: ${diff.toFixed(2)}.`,
    };
  }

  return { ok: true, participants: built, totalHalalas };
}

export interface QittaCreationDraft {
  name: string;
  reason: string;
  description?: string;
  billDate: string;
  notes?: string;
  totalAmount: number;
  distributionMode: 'equal' | 'custom';
  participants: Array<{ memberId: string; shareAmount?: number }>;
}

export function validateQittaCreationDraft(
  draft: QittaCreationDraft,
  membersMap: Map<string, QittaMemberCandidate>
):
  | {
      ok: true;
      qittaInput: Omit<Qitta, 'id'>;
    }
  | { ok: false; error: string } {
  const cleanName = String(draft.name ?? '').trim();
  const cleanReason = String(draft.reason ?? '').trim();
  const cleanDescription = String(draft.description ?? '').trim();
  const cleanNotes = String(draft.notes ?? '').trim();

  if (!cleanName || cleanName.length > 160) {
    return { ok: false, error: 'يرجى إدخال اسم القطة (بحد أقصى 160 حرفاً).' };
  }
  if (!cleanReason || cleanReason.length > 300) {
    return { ok: false, error: 'يرجى إدخال سبب أو غرض القطة.' };
  }
  if (!isValidIsoDateString(draft.billDate)) {
    return { ok: false, error: 'يرجى إدخال تاريخ إنشاء/فاتورة صحيح.' };
  }

  const resolvedMembers: Array<{ member: QittaMemberCandidate; shareAmount: number }> = [];
  for (const p of draft.participants) {
    const mem = membersMap.get(p.memberId);
    if (!mem) {
      return { ok: false, error: 'أحد المشاركين المختارين غير مسجل في قاعدة بيانات الأعضاء.' };
    }
    resolvedMembers.push({
      member: mem,
      shareAmount: p.shareAmount ?? 0,
    });
  }

  const sharesRes =
    draft.distributionMode === 'equal'
      ? buildEqualQittaShares(
          draft.totalAmount,
          resolvedMembers.map((r) => r.member)
        )
      : validateManualQittaShares(draft.totalAmount, resolvedMembers);

  if (!sharesRes.ok) {
    return { ok: false, error: sharesRes.error };
  }

  return {
    ok: true,
    qittaInput: {
      name: cleanName,
      reason: cleanReason,
      description: cleanDescription || cleanReason,
      billDate: draft.billDate,
      createdAt: draft.billDate,
      notes: cleanNotes,
      totalAmount: fromHalalas(sharesRes.totalHalalas),
      collectedAmount: 0,
      remainingAmount: fromHalalas(sharesRes.totalHalalas),
      distributionMode: draft.distributionMode,
      status: 'قيد التحصيل',
      participants: sharesRes.participants,
    },
  };
}

export interface ValidatedQittaPaymentPlan {
  qitta: Qitta;
  participant: QittaParticipant;
  shareHalalas: number;
  paidBeforeHalalas: number;
  remainingBeforeHalalas: number;
  amountHalalas: number;
  paidAfterHalalas: number;
  remainingAfterHalalas: number;
  nextParticipantStatus: CanonicalParticipantStatus;
  nextQittaStatus: CanonicalQittaStatus;
  paymentDate: string;
}

export function validateQittaPaymentInput(
  qitta: Qitta,
  memberId: string,
  amount: number,
  paymentDate: string = getTodayIsoDate()
): { ok: true; plan: ValidatedQittaPaymentPlan } | { ok: false; error: string } {
  if (normalizeQittaStatus(qitta.status) === 'ملغاة') {
    return { ok: false, error: 'لا يمكن تسجيل أي دفعة على قطة ملغاة.' };
  }

  const participant = qitta.participants.find((p) => p.memberId === memberId);
  if (!participant) {
    return { ok: false, error: 'المشارك المحدد غير موجود ضمن هذه القطة.' };
  }

  if (!isValidIsoDateString(paymentDate)) {
    return { ok: false, error: 'يرجى تحديد تاريخ دفع صحيح.' };
  }

  const shareHalalas = toHalalas(participant.shareAmount);
  const paidBeforeHalalas = toHalalas(participant.paidAmount);
  const remainingBeforeHalalas = Math.max(0, shareHalalas - paidBeforeHalalas);

  if (remainingBeforeHalalas === 0) {
    return { ok: false, error: `المشارك "${participant.memberName}" مسدد بالكامل بالفعل.` };
  }

  const amountHalalas = toHalalas(amount);
  if (!Number.isFinite(amount) || amountHalalas <= 0) {
    return { ok: false, error: 'يجب أن يكون مبلغ الدفعة أكبر من صفر.' };
  }

  if (amountHalalas > remainingBeforeHalalas) {
    return {
      ok: false,
      error: `المبلغ المدفوع (${fromHalalas(amountHalalas).toFixed(2)}) يتجاوز المتبقي على المشارك (${fromHalalas(remainingBeforeHalalas).toFixed(2)}).`,
    };
  }

  const paidAfterHalalas = paidBeforeHalalas + amountHalalas;
  const remainingAfterHalalas = Math.max(0, shareHalalas - paidAfterHalalas);
  const nextParticipantStatus = computeQittaParticipantStatus(
    fromHalalas(paidAfterHalalas),
    participant.shareAmount
  );

  const projectedParticipants = qitta.participants.map((p) =>
    p.memberId === memberId
      ? {
          ...p,
          paidAmount: fromHalalas(paidAfterHalalas),
          status: nextParticipantStatus,
        }
      : p
  );
  const nextQittaStatus = computeQittaStatus(projectedParticipants, qitta.status);

  return {
    ok: true,
    plan: {
      qitta,
      participant,
      shareHalalas,
      paidBeforeHalalas,
      remainingBeforeHalalas,
      amountHalalas,
      paidAfterHalalas,
      remainingAfterHalalas,
      nextParticipantStatus,
      nextQittaStatus,
      paymentDate,
    },
  };
}

export function applyQittaPaymentState(
  qitta: Qitta,
  memberId: string,
  amount: number,
  paymentDate: string = getTodayIsoDate()
): Qitta {
  const res = validateQittaPaymentInput(qitta, memberId, amount, paymentDate);
  if (!res.ok) {
    throw new Error(res.error);
  }
  const { plan } = res;
  const nextParticipants: QittaParticipant[] = qitta.participants.map((p) =>
    p.memberId === memberId
      ? {
          ...p,
          paidAmount: fromHalalas(plan.paidAfterHalalas),
          status: plan.nextParticipantStatus as QittaParticipantStatus,
        }
      : p
  );
  const collectedHalalas = nextParticipants.reduce(
    (s, p) => s + toHalalas(p.paidAmount),
    0
  );
  const totalHalalas = toHalalas(qitta.totalAmount);
  return {
    ...qitta,
    participants: nextParticipants,
    collectedAmount: fromHalalas(collectedHalalas),
    remainingAmount: fromHalalas(Math.max(0, totalHalalas - collectedHalalas)),
    status: plan.nextQittaStatus,
  };
}

export interface QittaEditDraft {
  name: string;
  reason: string;
  description: string;
  billDate: string;
  notes?: string;
  totalAmount: number;
  distributionMode: 'equal' | 'custom';
  participants: Array<{ memberId: string; shareAmount: number }>;
}

export interface QittaEditPlan {
  updatedQitta: Qitta;
  hasFinancialChanges: boolean;
  oldTotalAmount: number;
  newTotalAmount: number;
  addedMemberNames: string[];
  removedMemberNames: string[];
  adjustedParticipants: Array<{
    memberId: string;
    memberName: string;
    oldShare: number;
    newShare: number;
    paidAmount: number;
  }>;
}

export function validateAndBuildQittaEditPlan(
  existingQitta: Qitta,
  draft: QittaEditDraft,
  membersMap: Map<string, QittaMemberCandidate>
): { ok: true; plan: QittaEditPlan } | { ok: false; error: string } {
  if (normalizeQittaStatus(existingQitta.status) === 'ملغاة') {
    return { ok: false, error: 'لا يمكن تعديل قطة ملغاة.' };
  }

  const cleanName = String(draft.name ?? '').trim();
  const cleanReason = String(draft.reason ?? '').trim();
  const cleanDescription = String(draft.description ?? '').trim();
  const cleanNotes = String(draft.notes ?? '').trim();

  if (!cleanName || cleanName.length > 160) {
    return { ok: false, error: 'يرجى إدخال اسم القطة (بحد أقصى 160 حرفاً).' };
  }
  if (!cleanReason || cleanReason.length > 300) {
    return { ok: false, error: 'يرجى إدخال سبب القطة.' };
  }
  if (!isValidIsoDateString(draft.billDate)) {
    return { ok: false, error: 'يرجى تحديد تاريخ صحيح للقطة.' };
  }

  const newTotalHalalas = toHalalas(draft.totalAmount);
  if (!Number.isFinite(draft.totalAmount) || newTotalHalalas <= 0) {
    return { ok: false, error: 'يجب أن يكون إجمالي مبلغ القطة أكبر من صفر.' };
  }
  if (draft.participants.length === 0) {
    return { ok: false, error: 'يجب أن تحتوي القطة على مشارك واحد على الأقل.' };
  }

  const existingByMember = new Map(existingQitta.participants.map((p) => [p.memberId, p]));
  const nextIds = new Set<string>();
  for (const entry of draft.participants) {
    if (nextIds.has(entry.memberId)) {
      return { ok: false, error: 'لا يمكن تكرار نفس المشارك داخل القطة.' };
    }
    nextIds.add(entry.memberId);
  }

  // Protection 1: Block removing any participant who already paid > 0
  const removedMemberNames: string[] = [];
  for (const oldP of existingQitta.participants) {
    if (!nextIds.has(oldP.memberId)) {
      if (toHalalas(oldP.paidAmount) > 0) {
        return {
          ok: false,
          error: `لا يمكن إزالة المشارك "${oldP.memberName}" لأن له دفعات مسجلة (${fromHalalas(toHalalas(oldP.paidAmount)).toFixed(2)} ر.س).`,
        };
      }
      removedMemberNames.push(oldP.memberName);
    }
  }

  const totalCollectedHalalas = existingQitta.participants.reduce(
    (sum, p) => sum + toHalalas(p.paidAmount),
    0
  );
  if (newTotalHalalas < totalCollectedHalalas) {
    return {
      ok: false,
      error: `لا يمكن تخفيض إجمالي القطة (${fromHalalas(newTotalHalalas).toFixed(2)}) أقل من إجمالي المبالغ المحصلة فعلياً (${fromHalalas(totalCollectedHalalas).toFixed(2)}).`,
    };
  }

  let computedSharesHalalas: number[] = [];
  if (draft.distributionMode === 'equal') {
    computedSharesHalalas = distributeAmountExactly(
      fromHalalas(newTotalHalalas),
      draft.participants.length
    ).map((v) => toHalalas(v));
  } else {
    computedSharesHalalas = draft.participants.map((p) => toHalalas(p.shareAmount));
  }

  let sharesSumHalalas = 0;
  const nextParticipants: QittaParticipant[] = [];
  const addedMemberNames: string[] = [];
  const adjustedParticipants: QittaEditPlan['adjustedParticipants'] = [];

  for (let i = 0; i < draft.participants.length; i++) {
    const entry = draft.participants[i];
    const oldP = existingByMember.get(entry.memberId);
    const dirMember = membersMap.get(entry.memberId);

    if (!oldP && !dirMember) {
      return { ok: false, error: 'أحد المشاركين الجدد غير موجود في قاعدة الأعضاء.' };
    }
    if (!oldP && dirMember && dirMember.memberStatus !== 'نشط') {
      return { ok: false, error: `العضو "${dirMember.name}" غير نشط ولا يمكن إضافته للقطة.` };
    }

    const memberName = oldP?.memberName ?? dirMember!.name;
    const groupId = oldP?.groupId || dirMember?.groupId || '';
    const groupName = oldP?.groupName ?? dirMember?.groupName;
    const paidHalalas = oldP ? toHalalas(oldP.paidAmount) : 0;
    const newShareHalalas = computedSharesHalalas[i] ?? 0;

    if (newShareHalalas <= 0) {
      return { ok: false, error: `يجب أن يكون نصيب "${memberName}" أكبر من صفر.` };
    }

    // Protection 2: Cannot lower share below already paid amount
    if (newShareHalalas < paidHalalas) {
      return {
        ok: false,
        error: `لا يمكن تخفيض نصيب "${memberName}" (${fromHalalas(newShareHalalas).toFixed(2)}) أقل من المبلغ المسدد له مسبقاً (${fromHalalas(paidHalalas).toFixed(2)}).`,
      };
    }

    sharesSumHalalas += newShareHalalas;

    if (!oldP) {
      addedMemberNames.push(memberName);
    } else if (toHalalas(oldP.shareAmount) !== newShareHalalas) {
      adjustedParticipants.push({
        memberId: entry.memberId,
        memberName,
        oldShare: oldP.shareAmount,
        newShare: fromHalalas(newShareHalalas),
        paidAmount: oldP.paidAmount,
      });
    }

    const paidAmount = fromHalalas(paidHalalas);
    const shareAmount = fromHalalas(newShareHalalas);
    nextParticipants.push({
      memberId: entry.memberId,
      memberName,
      groupId,
      groupName,
      shareAmount,
      paidAmount,
      status: computeQittaParticipantStatus(paidAmount, shareAmount),
    });
  }

  if (sharesSumHalalas !== newTotalHalalas) {
    const diff = fromHalalas(newTotalHalalas - sharesSumHalalas);
    return {
      ok: false,
      error: `مجموع أنصبة المشاركين (${fromHalalas(sharesSumHalalas).toFixed(2)}) يجب أن يساوي إجمالي القطة (${fromHalalas(newTotalHalalas).toFixed(2)})؛ الفرق: ${diff.toFixed(2)}.`,
    };
  }

  const nextStatus = computeQittaStatus(nextParticipants, existingQitta.status);
  const remainingHalalas = Math.max(0, newTotalHalalas - totalCollectedHalalas);

  const hasFinancialChanges =
    toHalalas(existingQitta.totalAmount) !== newTotalHalalas ||
    addedMemberNames.length > 0 ||
    removedMemberNames.length > 0 ||
    adjustedParticipants.length > 0 ||
    existingQitta.distributionMode !== draft.distributionMode;

  const updatedQitta: Qitta = {
    ...existingQitta,
    name: cleanName,
    reason: cleanReason,
    description: cleanDescription || cleanReason,
    billDate: draft.billDate,
    notes: cleanNotes,
    totalAmount: fromHalalas(newTotalHalalas),
    collectedAmount: fromHalalas(totalCollectedHalalas),
    remainingAmount: fromHalalas(remainingHalalas),
    distributionMode: draft.distributionMode,
    status: nextStatus,
    participants: nextParticipants,
  };

  return {
    ok: true,
    plan: {
      updatedQitta,
      hasFinancialChanges,
      oldTotalAmount: existingQitta.totalAmount,
      newTotalAmount: fromHalalas(newTotalHalalas),
      addedMemberNames,
      removedMemberNames,
      adjustedParticipants,
    },
  };
}

export function validateQittaCancellation(
  qitta: Qitta,
  reason: string
): { ok: true; reason: string } | { ok: false; error: string } {
  if (normalizeQittaStatus(qitta.status) === 'ملغاة') {
    return { ok: false, error: 'هذه القطة ملغاة مسبقاً.' };
  }
  const cleanReason = String(reason ?? '').trim();
  if (cleanReason.length < 3 || cleanReason.length > 400) {
    return { ok: false, error: 'يرجى كتابة سبب موثق لإلغاء القطة (3 أحرف على الأقل).' };
  }
  return { ok: true, reason: cleanReason };
}

export interface IndependentQittaReportFilters {
  statusFilter?: 'all' | CanonicalQittaStatus;
  memberId?: string;
  fromDate?: string;
  toDate?: string;
  qittaId?: string;
}

export interface IndependentQittaReport {
  activeQittatCount: number;
  completedCount: number;
  inProgressCount: number;
  cancelledCount: number;
  totalRequired: number;
  totalCollected: number;
  totalRemaining: number;
  cancelledPreservedCollected: number;
  paymentsCount: number;
  filteredQittat: Qitta[];
  filteredPayments: QittaPayment[];
}

export function buildIndependentQittaReport(
  qittat: Qitta[],
  payments: QittaPayment[],
  filters: IndependentQittaReportFilters = {}
): IndependentQittaReport {
  const {
    statusFilter = 'all',
    memberId = 'all',
    fromDate = '',
    toDate = '',
    qittaId = 'all',
  } = filters;

  const filteredQittat = qittat.filter((q) => {
    const norm = normalizeQittaStatus(q.status);
    if (statusFilter !== 'all' && norm !== statusFilter) return false;
    if (qittaId !== 'all' && q.id !== qittaId) return false;
    if (memberId !== 'all' && !q.participants.some((p) => p.memberId === memberId)) return false;
    const d = q.billDate || q.createdAt || '';
    if (fromDate && d && d < fromDate) return false;
    if (toDate && d && d > toDate) return false;
    return true;
  });

  const matchedQittaIds = new Set(filteredQittat.map((q) => q.id));

  const filteredPayments = payments.filter((p) => {
    if (p.entryType === 'reversal') return false;
    if (qittaId !== 'all' && p.qittaId !== qittaId) return false;
    if (!matchedQittaIds.has(p.qittaId) && (statusFilter !== 'all' || memberId !== 'all')) {
      return false;
    }
    if (memberId !== 'all' && p.memberId !== memberId) return false;
    if (fromDate && p.paymentDate < fromDate) return false;
    if (toDate && p.paymentDate > toDate) return false;
    return true;
  });

  let completedCount = 0;
  let inProgressCount = 0;
  let cancelledCount = 0;
  let totalRequiredHalalas = 0;
  let totalCollectedHalalas = 0;
  let totalRemainingHalalas = 0;
  let cancelledCollectedHalalas = 0;

  for (const q of filteredQittat) {
    const summary = computeQittaFinancialSummary(q);
    if (summary.normalizedStatus === 'ملغاة') {
      cancelledCount++;
      cancelledCollectedHalalas += summary.collectedHalalas;
      continue;
    }
    if (summary.normalizedStatus === 'مكتملة السداد') {
      completedCount++;
    } else {
      inProgressCount++;
    }
    totalRequiredHalalas += summary.totalHalalas;
    totalCollectedHalalas += summary.collectedHalalas;
    totalRemainingHalalas += summary.remainingHalalas;
  }

  return {
    activeQittatCount: completedCount + inProgressCount,
    completedCount,
    inProgressCount,
    cancelledCount,
    totalRequired: fromHalalas(totalRequiredHalalas),
    totalCollected: fromHalalas(totalCollectedHalalas),
    totalRemaining: fromHalalas(totalRemainingHalalas),
    cancelledPreservedCollected: fromHalalas(cancelledCollectedHalalas),
    paymentsCount: filteredPayments.length,
    filteredQittat,
    filteredPayments,
  };
}
