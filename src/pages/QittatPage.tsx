import React, { useMemo, useState } from 'react';
import {
  Plus,
  Coins,
  Wallet,
  Clock,
  ArrowRight,
  ShieldCheck,
  Users,
  Search,
  CheckCircle2,
  AlertCircle,
  X,
  Pencil,
  Ban,
  ReceiptText,
  FileBarChart2,
  Lock,
  Calendar,
  Eye,
  Check,
  Loader2,
  Info,
} from 'lucide-react';
import {
  Member,
  MemberDirectoryEntry,
  Qitta,
  QittaParticipant,
  QittaPayment,
  SystemUser,
} from '../types';
import { EmptyState, Modal, PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import {
  distributeAmountExactly,
  formatCurrency,
  fromHalalas,
  getTodayIsoDate,
  toHalalas,
} from '../utils/formatters';
import {
  buildIndependentQittaReport,
  CanonicalQittaStatus,
  computeQittaFinancialSummary,
  computeQittaParticipantStatus,
  normalizeQittaStatus,
  QittaEditDraft,
  QittaEditPlan,
  QittaMemberCandidate,
  validateAndBuildQittaEditPlan,
  validateQittaCancellation,
  validateQittaCreationDraft,
  validateQittaPaymentInput,
} from '../utils/qittat';

type QittatTab = 'list' | 'ledger' | 'report';

function getQittaStatusTone(status: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  const norm = normalizeQittaStatus(status);
  if (norm === 'مكتملة السداد') return 'success';
  if (norm === 'ملغاة') return 'danger';
  return 'info';
}

function getParticipantStatusTone(
  paidAmount: number,
  shareAmount: number
): 'success' | 'warning' | 'danger' {
  const st = computeQittaParticipantStatus(paidAmount, shareAmount);
  if (st === 'مسدد بالكامل') return 'success';
  if (st === 'مدفوع جزئياً') return 'warning';
  return 'danger';
}

export function QittatPage({
  qittat,
  qittaPayments = [],
  members,
  memberDirectory,
  users,
  currentUser,
  onCreateQitta,
  onUpdateQitta,
  onCancelQitta,
  onRecordParticipantPayment,
}: {
  qittat: Qitta[];
  qittaPayments?: QittaPayment[];
  members: Member[];
  memberDirectory?: MemberDirectoryEntry[];
  users: SystemUser[];
  currentUser: SystemUser;
  onCreateQitta: (
    qitta: Omit<Qitta, 'id'>,
    options?: { idempotencyKey?: string }
  ) => Promise<{ ok: boolean; error?: string; qitta?: Qitta }> | void;
  onUpdateQitta?: (
    qittaId: string,
    draft: QittaEditDraft,
    membersMap: Map<string, QittaMemberCandidate>,
    editReason?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onCancelQitta?: (qittaId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  onRecordParticipantPayment: (
    qittaId: string,
    memberId: string,
    amountPaidNow: number,
    options?: { paymentDate?: string; notes?: string; idempotencyKey?: string }
  ) => Promise<{ ok: boolean; error?: string; payment?: QittaPayment }>;
}) {
  const [activeTab, setActiveTab] = useState<QittatTab>('list');
  const [selectedQittaId, setSelectedQittaId] = useState<string | null>(null);

  // List filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CanonicalQittaStatus>('all');

  // Create Wizard state
  const [createOpen, setCreateOpen] = useState(false);
  const [createStep, setCreateStep] = useState<1 | 2 | 3>(1);
  const [createName, setCreateName] = useState('');
  const [createReason, setCreateReason] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createBillDate, setCreateBillDate] = useState(getTodayIsoDate());
  const [createNotes, setCreateNotes] = useState('');
  const [createTotalAmount, setCreateTotalAmount] = useState<string>('700');
  const [createDistMode, setCreateDistMode] = useState<'equal' | 'custom'>('equal');
  const [createParticipantIds, setCreateParticipantIds] = useState<string[]>([]);
  const [createCustomShares, setCreateCustomShares] = useState<Record<string, string>>({});
  const [memberPickerSearch, setMemberPickerSearch] = useState('');
  const [createError, setCreateError] = useState('');
  const [createSubmitting, setCreateSubmitting] = useState(false);
  const [createIdempotencyKey, setCreateIdempotencyKey] = useState('');

  // Payment Modal state
  const [payModalParticipant, setPayModalParticipant] = useState<QittaParticipant | null>(null);
  const [payInputAmount, setPayInputAmount] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(getTodayIsoDate());
  const [payNotes, setPayNotes] = useState<string>('');
  const [payError, setPayError] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payIdempotencyKey, setPayIdempotencyKey] = useState('');

  // Payment Details Modal state
  const [selectedPaymentDetail, setSelectedPaymentDetail] = useState<QittaPayment | null>(null);

  // Edit Qitta Modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editStep, setEditStep] = useState<'form' | 'preview'>('form');
  const [editName, setEditName] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editBillDate, setEditBillDate] = useState(getTodayIsoDate());
  const [editNotes, setEditNotes] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('0');
  const [editDistMode, setEditDistMode] = useState<'equal' | 'custom'>('equal');
  const [editParticipantIds, setEditParticipantIds] = useState<string[]>([]);
  const [editCustomShares, setEditCustomShares] = useState<Record<string, string>>({});
  const [editPickerSearch, setEditPickerSearch] = useState('');
  const [editChangeNote, setEditChangeNote] = useState('');
  const [editError, setEditError] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editPreviewPlan, setEditPreviewPlan] = useState<QittaEditPlan | null>(null);

  // Cancellation Modal state
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  // Ledger & Report filters
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerQittaFilter, setLedgerQittaFilter] = useState<string>('all');
  const [reportQittaFilter, setReportQittaFilter] = useState<string>('all');
  const [reportMemberFilter, setReportMemberFilter] = useState<string>('all');
  const [reportStatusFilter, setReportStatusFilter] = useState<'all' | CanonicalQittaStatus>('all');
  const [reportFromDate, setReportFromDate] = useState<string>('');
  const [reportToDate, setReportToDate] = useState<string>('');

  const designatedManager = useMemo(() => {
    return (
      users.find((u) => u.status === 'نشط' && u.role === 'مسؤول القطات') ??
      (currentUser.role === 'مسؤول القطات' ? currentUser : null)
    );
  }, [users, currentUser]);

  // Member data source: Qitta Manager reads restricted member_directory; Fund Manager uses members (with fallback to memberDirectory)
  const isQittaMgr = currentUser.role === 'مسؤول القطات';
  const candidateMembers = useMemo<QittaMemberCandidate[]>(() => {
    const source =
      isQittaMgr || members.length === 0
        ? (memberDirectory ?? []).map((m) => ({
            id: m.id,
            name: m.name,
            groupId: m.groupId,
            groupName: m.groupName,
            memberStatus: m.memberStatus,
          }))
        : members.map((m) => ({
            id: m.id,
            name: m.name,
            groupId: m.groupId,
            groupName: m.groupName,
            memberStatus: m.memberStatus,
          }));
    return source;
  }, [isQittaMgr, members, memberDirectory]);

  const membersMap = useMemo(
    () => new Map(candidateMembers.map((m) => [m.id, m])),
    [candidateMembers]
  );

  const activeMembers = useMemo(
    () => candidateMembers.filter((m) => m.memberStatus === 'نشط'),
    [candidateMembers]
  );

  // ==================== CREATE WIZARD COMPUTATIONS ====================

  const parsedCreateTotal = Number(createTotalAmount) || 0;

  const createEqualSharesMap = useMemo(() => {
    const shares = distributeAmountExactly(parsedCreateTotal, createParticipantIds.length);
    const map: Record<string, number> = {};
    createParticipantIds.forEach((id, idx) => {
      map[id] = shares[idx] ?? 0;
    });
    return map;
  }, [parsedCreateTotal, createParticipantIds]);

  const createCustomSumHalalas = useMemo(() => {
    return createParticipantIds.reduce((sum, id) => {
      const val = Number(createCustomShares[id] ?? createEqualSharesMap[id] ?? 0);
      return sum + (Number.isFinite(val) ? toHalalas(val) : 0);
    }, 0);
  }, [createParticipantIds, createCustomShares, createEqualSharesMap]);

  const createTotalHalalas = toHalalas(parsedCreateTotal);
  const createDiffHalalas = createTotalHalalas - createCustomSumHalalas;

  const filteredCreateMembers = useMemo(() => {
    const q = memberPickerSearch.trim().toLowerCase();
    if (!q) return activeMembers;
    return activeMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.groupName || '').toLowerCase().includes(q) ||
        m.id.toLowerCase().includes(q)
    );
  }, [activeMembers, memberPickerSearch]);

  const openCreateModal = () => {
    setCreateStep(1);
    setCreateName('');
    setCreateReason('');
    setCreateDescription('');
    setCreateBillDate(getTodayIsoDate());
    setCreateNotes('');
    setCreateTotalAmount('700');
    setCreateDistMode('equal');
    setCreateParticipantIds([]);
    setCreateCustomShares({});
    setMemberPickerSearch('');
    setCreateError('');
    setCreateSubmitting(false);
    setCreateIdempotencyKey(crypto.randomUUID());
    setCreateOpen(true);
  };

  const toggleCreateParticipant = (id: string) => {
    setCreateError('');
    setCreateParticipantIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (createDistMode === 'custom') {
        const nextEqual = distributeAmountExactly(parsedCreateTotal, next.length);
        const nextCustom: Record<string, string> = {};
        next.forEach((pid, idx) => {
          nextCustom[pid] =
            createCustomShares[pid] !== undefined
              ? createCustomShares[pid]
              : String(nextEqual[idx] ?? 0);
        });
        setCreateCustomShares(nextCustom);
      }
      return next;
    });
  };

  const handleCreateModeChange = (mode: 'equal' | 'custom') => {
    setCreateDistMode(mode);
    setCreateError('');
    if (mode === 'custom') {
      const nextMap: Record<string, string> = {};
      createParticipantIds.forEach((pid) => {
        nextMap[pid] = String(createEqualSharesMap[pid] ?? 0);
      });
      setCreateCustomShares(nextMap);
    }
  };

  const goToCreateStep2 = () => {
    setCreateError('');
    if (!createName.trim()) {
      setCreateError('يرجى إدخال اسم القطة.');
      return;
    }
    if (!createReason.trim()) {
      setCreateError('يرجى إدخال سبب القطة.');
      return;
    }
    if (createTotalHalalas <= 0) {
      setCreateError('يجب أن يكون المبلغ الإجمالي أكبر من صفر.');
      return;
    }
    if (!createBillDate) {
      setCreateError('يرجى تحديد تاريخ الفاتورة / الإنشاء.');
      return;
    }
    setCreateStep(2);
  };

  const validatedCreation = useMemo(() => {
    if (createParticipantIds.length === 0) return null;
    return validateQittaCreationDraft(
      {
        name: createName,
        reason: createReason,
        description: createDescription,
        billDate: createBillDate,
        notes: createNotes,
        totalAmount: parsedCreateTotal,
        distributionMode: createDistMode,
        participants: createParticipantIds.map((pid) => ({
          memberId: pid,
          shareAmount:
            createDistMode === 'equal'
              ? createEqualSharesMap[pid] ?? 0
              : Number(createCustomShares[pid] ?? 0),
        })),
      },
      membersMap
    );
  }, [
    createName,
    createReason,
    createDescription,
    createBillDate,
    createNotes,
    parsedCreateTotal,
    createDistMode,
    createParticipantIds,
    createEqualSharesMap,
    createCustomShares,
    membersMap,
  ]);

  const goToCreateStep3 = () => {
    setCreateError('');
    if (createParticipantIds.length === 0) {
      setCreateError('يرجى اختيار مشارك واحد على الأقل.');
      return;
    }
    if (!validatedCreation || !validatedCreation.ok) {
      setCreateError(
        validatedCreation && !validatedCreation.ok
          ? validatedCreation.error
          : 'يرجى التحقق من أنصبة المشاركين.'
      );
      return;
    }
    setCreateStep(3);
  };

  const handleConfirmCreate = async () => {
    if (createSubmitting) return;
    if (!validatedCreation || !validatedCreation.ok) {
      setCreateError(
        validatedCreation && !validatedCreation.ok
          ? validatedCreation.error
          : 'بيانات القطة غير مكتملة.'
      );
      return;
    }

    setCreateSubmitting(true);
    setCreateError('');
    try {
      const res = await onCreateQitta(validatedCreation.qittaInput, {
        idempotencyKey: createIdempotencyKey,
      });
      if (res && !res.ok) {
        setCreateError(res.error || 'فشل إنشاء القطة.');
        return;
      }
      setCreateOpen(false);
    } finally {
      setCreateSubmitting(false);
    }
  };

  // ==================== LIST & KPI COMPUTATIONS ====================

  const filteredQittat = useMemo(() => {
    const qLower = search.trim().toLowerCase();
    return qittat.filter((q) => {
      const normStatus = normalizeQittaStatus(q.status);
      const matchSearch =
        !qLower ||
        q.name.toLowerCase().includes(qLower) ||
        q.reason.toLowerCase().includes(qLower) ||
        q.participants.some((p) => p.memberName.toLowerCase().includes(qLower));
      const matchStatus = statusFilter === 'all' || normStatus === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [qittat, search, statusFilter]);

  const globalSummary = useMemo(
    () => buildIndependentQittaReport(filteredQittat, qittaPayments),
    [filteredQittat, qittaPayments]
  );

  // ==================== SELECTED QITTA & EDIT/CANCEL HANDLERS ====================

  const selectedQitta = selectedQittaId
    ? qittat.find((q) => q.id === selectedQittaId) ?? null
    : null;

  const selectedQittaPayments = useMemo(() => {
    if (!selectedQitta) return [];
    return qittaPayments
      .filter((p) => p.qittaId === selectedQitta.id)
      .sort((a, b) => (b.paymentDate + b.createdAt).localeCompare(a.paymentDate + a.createdAt));
  }, [selectedQitta, qittaPayments]);

  const openPayModal = (participant: QittaParticipant) => {
    const rem = fromHalalas(
      Math.max(0, toHalalas(participant.shareAmount) - toHalalas(participant.paidAmount))
    );
    setPayModalParticipant(participant);
    setPayInputAmount(String(rem));
    setPayDate(getTodayIsoDate());
    setPayNotes('');
    setPayError('');
    setPaySubmitting(false);
    setPayIdempotencyKey(crypto.randomUUID());
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQitta || !payModalParticipant || paySubmitting) return;
    setPayError('');

    const val = Number(payInputAmount);
    const check = validateQittaPaymentInput(
      selectedQitta,
      payModalParticipant.memberId,
      val,
      payDate
    );
    if (!check.ok) {
      setPayError(check.error);
      return;
    }

    setPaySubmitting(true);
    try {
      const res = await onRecordParticipantPayment(
        selectedQitta.id,
        payModalParticipant.memberId,
        fromHalalas(check.plan.amountHalalas),
        {
          paymentDate: payDate,
          notes: payNotes,
          idempotencyKey: payIdempotencyKey,
        }
      );
      if (!res.ok) {
        setPayError(res.error || 'تعذر تسجيل الدفعة.');
        return;
      }
      setPayModalParticipant(null);
    } finally {
      setPaySubmitting(false);
    }
  };

  const openEditModal = (q: Qitta) => {
    setEditStep('form');
    setEditName(q.name);
    setEditReason(q.reason);
    setEditDescription(q.description);
    setEditBillDate(q.billDate || q.createdAt || getTodayIsoDate());
    setEditNotes(q.notes || '');
    setEditTotalAmount(String(q.totalAmount));
    setEditDistMode(q.distributionMode ?? 'equal');
    setEditParticipantIds(q.participants.map((p) => p.memberId));
    const sharesMap: Record<string, string> = {};
    q.participants.forEach((p) => {
      sharesMap[p.memberId] = String(p.shareAmount);
    });
    setEditCustomShares(sharesMap);
    setEditPickerSearch('');
    setEditChangeNote('');
    setEditError('');
    setEditPreviewPlan(null);
    setEditSubmitting(false);
    setEditModalOpen(true);
  };

  const parsedEditTotal = Number(editTotalAmount) || 0;
  const editEqualSharesMap = useMemo(() => {
    const shares = distributeAmountExactly(parsedEditTotal, editParticipantIds.length);
    const map: Record<string, number> = {};
    editParticipantIds.forEach((id, idx) => {
      map[id] = shares[idx] ?? 0;
    });
    return map;
  }, [parsedEditTotal, editParticipantIds]);

  const editCustomSumHalalas = useMemo(() => {
    return editParticipantIds.reduce((sum, id) => {
      const val = Number(editCustomShares[id] ?? editEqualSharesMap[id] ?? 0);
      return sum + (Number.isFinite(val) ? toHalalas(val) : 0);
    }, 0);
  }, [editParticipantIds, editCustomShares, editEqualSharesMap]);

  const editDiffHalalas = toHalalas(parsedEditTotal) - editCustomSumHalalas;

  const toggleEditParticipant = (id: string) => {
    if (!selectedQitta) return;
    const existingP = selectedQitta.participants.find((p) => p.memberId === id);
    if (existingP && toHalalas(existingP.paidAmount) > 0 && editParticipantIds.includes(id)) {
      setEditError(
        `لا يمكن إزالة "${existingP.memberName}" لأن له مبالغ مدفوعة مسجلة (${formatCurrency(existingP.paidAmount)}).`
      );
      return;
    }
    setEditError('');
    setEditParticipantIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (editDistMode === 'custom') {
        const nextEqual = distributeAmountExactly(parsedEditTotal, next.length);
        const nextCustom: Record<string, string> = {};
        next.forEach((pid, idx) => {
          nextCustom[pid] =
            editCustomShares[pid] !== undefined
              ? editCustomShares[pid]
              : String(nextEqual[idx] ?? 0);
        });
        setEditCustomShares(nextCustom);
      }
      return next;
    });
  };

  const handleEditPreview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQitta) return;
    setEditError('');

    const draft: QittaEditDraft = {
      name: editName,
      reason: editReason,
      description: editDescription,
      billDate: editBillDate,
      notes: editNotes,
      totalAmount: parsedEditTotal,
      distributionMode: editDistMode,
      participants: editParticipantIds.map((pid) => ({
        memberId: pid,
        shareAmount:
          editDistMode === 'equal'
            ? editEqualSharesMap[pid] ?? 0
            : Number(editCustomShares[pid] ?? 0),
      })),
    };

    const res = validateAndBuildQittaEditPlan(selectedQitta, draft, membersMap);
    if (!res.ok) {
      setEditError(res.error);
      return;
    }
    setEditPreviewPlan(res.plan);
    setEditStep('preview');
  };

  const handleConfirmEdit = async () => {
    if (!selectedQitta || !onUpdateQitta || !editPreviewPlan || editSubmitting) return;
    setEditSubmitting(true);
    setEditError('');
    try {
      const draft: QittaEditDraft = {
        name: editName,
        reason: editReason,
        description: editDescription,
        billDate: editBillDate,
        notes: editNotes,
        totalAmount: parsedEditTotal,
        distributionMode: editDistMode,
        participants: editParticipantIds.map((pid) => ({
          memberId: pid,
          shareAmount:
            editDistMode === 'equal'
              ? editEqualSharesMap[pid] ?? 0
              : Number(editCustomShares[pid] ?? 0),
        })),
      };
      const res = await onUpdateQitta(selectedQitta.id, draft, membersMap, editChangeNote);
      if (!res.ok) {
        setEditError(res.error || 'تعذر حفظ التعديلات.');
        return;
      }
      setEditModalOpen(false);
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmCancelQitta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedQitta || !onCancelQitta || cancelSubmitting) return;
    setCancelError('');

    const check = validateQittaCancellation(selectedQitta, cancelReason);
    if (!check.ok) {
      setCancelError(check.error);
      return;
    }

    setCancelSubmitting(true);
    try {
      const res = await onCancelQitta(selectedQitta.id, check.reason);
      if (!res.ok) {
        setCancelError(res.error || 'تعذر إلغاء القطة.');
        return;
      }
      setCancelModalOpen(false);
      setCancelReason('');
    } finally {
      setCancelSubmitting(false);
    }
  };

  // ==================== LEDGER & INDEPENDENT REPORT COMPUTATIONS ====================

  const filteredLedgerPayments = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return qittaPayments
      .filter((p) => {
        if (ledgerQittaFilter !== 'all' && p.qittaId !== ledgerQittaFilter) return false;
        if (!q) return true;
        return (
          p.receiptNumber.toLowerCase().includes(q) ||
          p.qittaNameSnapshot.toLowerCase().includes(q) ||
          p.memberNameSnapshot.toLowerCase().includes(q) ||
          p.recordedByName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.paymentDate + b.createdAt).localeCompare(a.paymentDate + a.createdAt));
  }, [qittaPayments, ledgerQittaFilter, ledgerSearch]);

  const independentReport = useMemo(
    () =>
      buildIndependentQittaReport(qittat, qittaPayments, {
        qittaId: reportQittaFilter,
        memberId: reportMemberFilter,
        statusFilter: reportStatusFilter,
        fromDate: reportFromDate,
        toDate: reportToDate,
      }),
    [
      qittat,
      qittaPayments,
      reportQittaFilter,
      reportMemberFilter,
      reportStatusFilter,
      reportFromDate,
      reportToDate,
    ]
  );

  // ==================== DETAILS VIEW ====================

  if (selectedQitta) {
    const summary = computeQittaFinancialSummary(selectedQitta);
    const isCancelled = summary.normalizedStatus === 'ملغاة';

    return (
      <div className="space-y-5 sm:space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setSelectedQittaId(null)}
            className="w-full sm:w-auto inline-flex items-center justify-center sm:justify-start gap-2 min-h-[44px] px-4 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-sm font-semibold text-[#172B45] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
            <span>العودة إلى قائمة القطات</span>
          </button>

          {!isCancelled && (
            <div className="flex flex-wrap items-center gap-2">
              {onUpdateQitta && (
                <button
                  type="button"
                  onClick={() => openEditModal(selectedQitta)}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  <span>تعديل القطة</span>
                </button>
              )}
              {onCancelQitta && (
                <button
                  type="button"
                  onClick={() => {
                    setCancelReason('');
                    setCancelError('');
                    setCancelModalOpen(true);
                  }}
                  className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl bg-[#FDF2F2] hover:bg-[#DC5555]/15 text-[#B83838] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Ban className="w-4 h-4" />
                  <span>إلغاء وتوثيق القطة</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cancellation Notice */}
        {isCancelled && (
          <div className="p-4 rounded-2xl bg-[#FDF2F2] border border-[#DC5555]/30 text-[#B83838] text-xs sm:text-sm space-y-1">
            <div className="font-bold flex items-center gap-2">
              <Ban className="w-4 h-4 shrink-0" />
              <span>هذه القطة ملغاة ومؤرشفة مع الاحتفاظ بكامل سجل دفعاتها</span>
            </div>
            {selectedQitta.cancellationReason && (
              <div>سبب الإلغاء: <strong>{selectedQitta.cancellationReason}</strong></div>
            )}
            <div className="text-[11px] text-[#7A2727] tabular-nums">
              {selectedQitta.cancelledByName && `بواسطة: ${selectedQitta.cancelledByName}`}
              {selectedQitta.cancelledAt && ` · بتاريخ: ${selectedQitta.cancelledAt.split('T')[0]}`}
            </div>
          </div>
        )}

        {/* Details Header + Progress */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-lg sm:text-xl font-bold text-[#172B45]">
                  {selectedQitta.name}
                </h1>
                <StatusIndicator
                  label={summary.normalizedStatus}
                  tone={getQittaStatusTone(selectedQitta.status)}
                />
              </div>
              <p className="mt-1.5 text-sm text-[#5A687A] max-w-2xl leading-relaxed">
                {selectedQitta.description}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[#5A687A]">
                <span>
                  السبب: <strong className="text-[#172B45]">{selectedQitta.reason}</strong>
                </span>
                <span>
                  التوزيع:{' '}
                  <strong className="text-[#172B45]">
                    {selectedQitta.distributionMode === 'custom' ? 'مخصص' : 'متساوي'}
                  </strong>
                </span>
                <span>
                  التاريخ:{' '}
                  <strong className="tabular-nums text-[#172B45]">
                    {selectedQitta.billDate || selectedQitta.createdAt}
                  </strong>
                </span>
                {selectedQitta.createdByName && (
                  <span>
                    أنشئت بواسطة: <strong className="text-[#172B45]">{selectedQitta.createdByName}</strong>
                  </span>
                )}
              </div>
              {selectedQitta.notes && (
                <div className="mt-2 text-xs text-[#5A687A] bg-[#F8FAFC] border border-slate-200/70 rounded-xl px-3 py-2">
                  ملاحظات: {selectedQitta.notes}
                </div>
              )}
            </div>

            <div className="px-4 py-3 rounded-xl bg-[#EAF3FC] text-right shrink-0">
              <div className="text-xs text-[#5A687A]">المبلغ الإجمالي للفاتورة</div>
              <div className="text-xl font-extrabold text-[#123B70] tabular-nums">
                {formatCurrency(summary.totalAmount)}
              </div>
            </div>
          </div>

          {/* Summary KPI Strip inside Qitta Details */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs tabular-nums">
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[#5A687A]">المبلغ المحصل</div>
              <div className="text-sm font-extrabold text-[#127C51] mt-1">
                {formatCurrency(summary.collectedAmount)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[#5A687A]">المبلغ المتبقي</div>
              <div className={`text-sm font-extrabold mt-1 ${summary.remainingAmount > 0 ? 'text-[#B83838]' : 'text-[#5A687A]'}`}>
                {formatCurrency(summary.remainingAmount)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[#5A687A]">مسددون بالكامل</div>
              <div className="text-sm font-extrabold text-[#123B70] mt-1">
                {summary.paidCount} من {summary.totalParticipants}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70">
              <div className="text-[#5A687A]">جزئي / غير مسدد</div>
              <div className="text-sm font-extrabold text-[#A6630C] mt-1">
                {summary.partialCount} جزئي · {summary.unpaidCount} لم يسدد
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/70 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#172B45]">نسبة تحصيل القطة ({summary.pct}%)</span>
              <span className="text-[11px] text-[#5A687A]">
                حسابات القطة مستقلة تماماً عن رصيد الصندوق العام
              </span>
            </div>
            <div className="h-3.5 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isCancelled
                    ? 'bg-slate-400'
                    : 'bg-gradient-to-l from-[#16A36A] to-[#2878C8]'
                }`}
                style={{ width: `${summary.pct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Desktop Participants Table */}
        <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-[#172B45]">
              المشاركون وتوزيع الأنصبة ({selectedQitta.participants.length} مشاركين)
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                  <th className="py-3.5 px-4">اسم المشارك</th>
                  <th className="py-3.5 px-4">الحصة المطلوبة</th>
                  <th className="py-3.5 px-4">المبلغ المسدد</th>
                  <th className="py-3.5 px-4">المبلغ المتبقي</th>
                  <th className="py-3.5 px-4">حالة السداد</th>
                  <th className="py-3.5 px-4 text-center">تسجيل السداد</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {selectedQitta.participants.map((p) => {
                  const rem = fromHalalas(
                    Math.max(0, toHalalas(p.shareAmount) - toHalalas(p.paidAmount))
                  );
                  const pStatus = computeQittaParticipantStatus(p.paidAmount, p.shareAmount);
                  return (
                    <tr key={p.memberId} className="hover:bg-[#F8FAFC]">
                      <td className="py-3.5 px-4 font-bold text-[#172B45] whitespace-nowrap">
                        <div>{p.memberName}</div>
                        {p.groupName && (
                          <div className="text-[11px] font-normal text-[#5A687A]">{p.groupName}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-semibold tabular-nums whitespace-nowrap">
                        {formatCurrency(p.shareAmount)}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#127C51] tabular-nums whitespace-nowrap">
                        {formatCurrency(p.paidAmount)}
                      </td>
                      <td
                        className={
                          'py-3.5 px-4 font-bold tabular-nums whitespace-nowrap ' +
                          (rem > 0 ? 'text-[#B83838]' : 'text-[#5A687A]')
                        }
                      >
                        {formatCurrency(rem)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusIndicator
                          label={pStatus}
                          tone={getParticipantStatusTone(p.paidAmount, p.shareAmount)}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        {isCancelled ? (
                          <span className="text-xs text-[#5A687A]">ملغاة</span>
                        ) : rem > 0 ? (
                          <button
                            type="button"
                            onClick={() => openPayModal(p)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center justify-center"
                          >
                            تسجيل دفعة
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-[#127C51] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            مسدد بالكامل
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Mobile Participants Cards */}
        <div className="md:hidden space-y-3">
          <div className="text-sm font-bold text-[#123B70] px-1">
            المشاركون وتوزيع الأنصبة ({selectedQitta.participants.length})
          </div>
          {selectedQitta.participants.map((p) => {
            const rem = fromHalalas(
              Math.max(0, toHalalas(p.shareAmount) - toHalalas(p.paidAmount))
            );
            const pStatus = computeQittaParticipantStatus(p.paidAmount, p.shareAmount);
            return (
              <div
                key={p.memberId}
                className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#172B45] truncate">{p.memberName}</div>
                    {p.groupName && (
                      <div className="text-[11px] text-[#5A687A] truncate">{p.groupName}</div>
                    )}
                  </div>
                  <StatusIndicator
                    label={pStatus}
                    tone={getParticipantStatusTone(p.paidAmount, p.shareAmount)}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[#F8FAFC] text-center text-xs tabular-nums">
                  <div>
                    <div className="text-[#5A687A] text-[11px]">النصيب</div>
                    <div className="font-bold text-[#172B45] mt-0.5">
                      {formatCurrency(p.shareAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5A687A] text-[11px]">المسدد</div>
                    <div className="font-bold text-[#127C51] mt-0.5">
                      {formatCurrency(p.paidAmount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#5A687A] text-[11px]">المتبقي</div>
                    <div
                      className={'font-bold mt-0.5 ' + (rem > 0 ? 'text-[#B83838]' : 'text-[#5A687A]')}
                    >
                      {formatCurrency(rem)}
                    </div>
                  </div>
                </div>
                {isCancelled ? (
                  <div className="w-full min-h-[40px] rounded-xl bg-slate-100 text-[#5A687A] text-xs font-semibold flex items-center justify-center">
                    القطة ملغاة — لا تقبل دفعات
                  </div>
                ) : rem > 0 ? (
                  <button
                    type="button"
                    onClick={() => openPayModal(p)}
                    className="w-full min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center transition-colors active:scale-[0.98]"
                  >
                    تسجيل دفعة
                  </button>
                ) : (
                  <div className="w-full min-h-[44px] rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/25 text-[#127C51] text-xs font-bold flex items-center justify-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>مسدد بالكامل</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Independent Chronological Payment Log for This Qitta */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[#172B45]">
                سجل دفعات القطة المستقل ({selectedQittaPayments.length} دفعة)
              </h3>
              <p className="text-xs text-[#5A687A] mt-0.5">
                جميع الدفعات الفردية والجزئية موثقة زمنياً ولا تُدمج مع إيرادات الصندوق العام.
              </p>
            </div>
          </div>

          {selectedQittaPayments.length === 0 ? (
            <div className="p-6 text-center text-sm text-[#5A687A]">
              لم تُسجل أي دفعات على هذه القطة حتى الآن.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                      <th className="py-3 px-4">رقم السند</th>
                      <th className="py-3 px-4">المشارك</th>
                      <th className="py-3 px-4">المبلغ المدفوع</th>
                      <th className="py-3 px-4">المتبقي بعد الدفعة</th>
                      <th className="py-3 px-4">تاريخ الدفع</th>
                      <th className="py-3 px-4">المسجل</th>
                      <th className="py-3 px-4 text-center">التفاصيل</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {selectedQittaPayments.map((pay) => (
                      <tr key={pay.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-mono text-xs font-bold text-[#123B70] tabular-nums">
                          {pay.receiptNumber}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#172B45]">
                          {pay.memberNameSnapshot}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#127C51] tabular-nums">
                          {formatCurrency(pay.amount)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#5A687A] tabular-nums">
                          {formatCurrency(pay.remainingAfterSnapshot)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5A687A] tabular-nums">
                          {pay.paymentDate}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#172B45]">
                          {pay.recordedByName}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentDetail(pay)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>عرض</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {selectedQittaPayments.map((pay) => (
                  <button
                    key={pay.id}
                    type="button"
                    onClick={() => setSelectedPaymentDetail(pay)}
                    className="w-full text-right p-4 flex items-center justify-between gap-3 hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-[#123B70]">
                        {pay.receiptNumber}
                      </div>
                      <div className="text-sm font-bold text-[#172B45] truncate mt-0.5">
                        {pay.memberNameSnapshot}
                      </div>
                      <div className="text-[11px] text-[#5A687A] tabular-nums mt-0.5">
                        {pay.paymentDate} · المتبقي بعد: {formatCurrency(pay.remainingAfterSnapshot)}
                      </div>
                    </div>
                    <div className="text-left shrink-0">
                      <div className="text-sm font-extrabold text-[#127C51] tabular-nums">
                        {formatCurrency(pay.amount)}
                      </div>
                      <div className="text-[11px] text-[#2878C8] font-semibold mt-0.5">عرض السند</div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Guided Participant Payment Modal */}
        <Modal
          isOpen={Boolean(payModalParticipant)}
          onClose={() => {
            if (!paySubmitting) setPayModalParticipant(null);
          }}
          title="تسجيل سداد حصة قطة"
          subtitle={payModalParticipant ? `${selectedQitta.name} — ${payModalParticipant.memberName}` : ''}
          size="md"
        >
          {payModalParticipant && (() => {
            const rem = fromHalalas(
              Math.max(
                0,
                toHalalas(payModalParticipant.shareAmount) - toHalalas(payModalParticipant.paidAmount)
              )
            );
            const enteredNum = Number(payInputAmount) || 0;
            const enteredHalalas = toHalalas(enteredNum);
            const remHalalas = toHalalas(rem);
            const isValidAmount = enteredHalalas > 0 && enteredHalalas <= remHalalas;
            const projectedRemaining = fromHalalas(Math.max(0, remHalalas - Math.max(0, enteredHalalas)));
            const projectedPaid = fromHalalas(
              toHalalas(payModalParticipant.paidAmount) + Math.max(0, enteredHalalas)
            );
            const projectedStatus = computeQittaParticipantStatus(
              projectedPaid,
              payModalParticipant.shareAmount
            );

            return (
              <form onSubmit={handleConfirmPayment} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs space-y-2 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">النصيب الأصلي للمشارك:</span>
                    <strong className="text-[#172B45]">{formatCurrency(payModalParticipant.shareAmount)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">المدفوع مسبقاً:</span>
                    <strong className="text-[#127C51]">
                      {formatCurrency(payModalParticipant.paidAmount)}
                    </strong>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-200/80">
                    <span className="text-[#5A687A] font-semibold">المتبقي حالياً قبل الدفعة:</span>
                    <strong className="text-[#B83838] text-sm">{formatCurrency(rem)}</strong>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-[#172B45]">
                      المبلغ المدفوع الآن (ر.س)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setPayInputAmount(String(rem));
                        setPayError('');
                      }}
                      className="text-xs font-bold text-[#2878C8] hover:text-[#123B70] cursor-pointer"
                    >
                      سداد المتبقي بالكامل ({formatCurrency(rem)})
                    </button>
                  </div>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min={0.01}
                    max={rem}
                    value={payInputAmount}
                    onChange={(e) => {
                      setPayInputAmount(e.target.value);
                      setPayError('');
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                      تاريخ الدفع
                    </label>
                    <input
                      type="date"
                      required
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                      ملاحظات (اختياري)
                    </label>
                    <input
                      type="text"
                      value={payNotes}
                      onChange={(e) => setPayNotes(e.target.value)}
                      placeholder="تحويل، نقداً، مرجع..."
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                    />
                  </div>
                </div>

                {/* Live Post-Payment Preview */}
                <div className="p-3.5 rounded-xl bg-[#EAF3FC]/80 border border-[#4A90D9]/35 text-xs space-y-1.5 tabular-nums">
                  <div className="font-bold text-[#123B70]">معاينة أثر الدفعة قبل الاعتماد:</div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">المتبقي بعد الدفعة:</span>
                    <strong className={isValidAmount ? 'text-[#123B70]' : 'text-[#B83838]'}>
                      {enteredHalalas > remHalalas
                        ? 'يتجاوز المبلغ المتبقي'
                        : formatCurrency(projectedRemaining)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">حالة المشارك بعد الدفعة:</span>
                    <strong className="text-[#127C51]">
                      {enteredHalalas > 0 && enteredHalalas <= remHalalas ? projectedStatus : '—'}
                    </strong>
                  </div>
                </div>

                {payError && (
                  <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{payError}</span>
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={paySubmitting}
                    onClick={() => setPayModalParticipant(null)}
                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer inline-flex items-center justify-center disabled:opacity-50"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit"
                    disabled={paySubmitting || !isValidAmount}
                    className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-60 disabled:cursor-not-allowed text-sm font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    {paySubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري اعتماد الدفعة...</span>
                      </>
                    ) : (
                      <span>تأكيد واعتماد الدفعة</span>
                    )}
                  </button>
                </div>
              </form>
            );
          })()}
        </Modal>

        {/* Payment Receipt Detail Modal */}
        <Modal
          isOpen={Boolean(selectedPaymentDetail)}
          onClose={() => setSelectedPaymentDetail(null)}
          title="تفاصيل سند دفعة قطة"
          subtitle={selectedPaymentDetail?.receiptNumber}
          size="md"
        >
          {selectedPaymentDetail && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#5A687A]">المبلغ المدفوع</div>
                  <div className="text-xl font-extrabold text-[#123B70] tabular-nums">
                    {formatCurrency(selectedPaymentDetail.amount)}
                  </div>
                </div>
                <div className="text-left">
                  <div className="text-[11px] text-[#5A687A]">رقم السند</div>
                  <div className="font-mono text-sm font-bold text-[#123B70]">
                    {selectedPaymentDetail.receiptNumber}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs space-y-2.5 tabular-nums">
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">القطة:</span>
                  <strong className="text-[#172B45]">{selectedPaymentDetail.qittaNameSnapshot}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">المشارك:</span>
                  <strong className="text-[#172B45]">{selectedPaymentDetail.memberNameSnapshot}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">نصيب المشارك وقت الدفع:</span>
                  <strong className="text-[#172B45]">
                    {formatCurrency(selectedPaymentDetail.shareAmountSnapshot)}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">المدفوع قبل هذه الدفعة:</span>
                  <strong className="text-[#172B45]">
                    {formatCurrency(selectedPaymentDetail.paidBeforeSnapshot)}
                  </strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">المتبقي بعد هذه الدفعة:</span>
                  <strong className="text-[#B83838]">
                    {formatCurrency(selectedPaymentDetail.remainingAfterSnapshot)}
                  </strong>
                </div>
                <div className="flex justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <span className="text-[#5A687A]">تاريخ الدفع:</span>
                  <strong className="text-[#172B45]">{selectedPaymentDetail.paymentDate}</strong>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#5A687A]">سُجّلت بواسطة:</span>
                  <strong className="text-[#172B45]">{selectedPaymentDetail.recordedByName}</strong>
                </div>
                {selectedPaymentDetail.notes && (
                  <div className="pt-2 border-t border-slate-200/70">
                    <span className="text-[#5A687A] block mb-1">الملاحظات:</span>
                    <div className="text-[#172B45]">{selectedPaymentDetail.notes}</div>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setSelectedPaymentDetail(null)}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          )}
        </Modal>

        {/* Protected Edit Qitta Modal */}
        <Modal
          isOpen={editModalOpen}
          onClose={() => {
            if (!editSubmitting) setEditModalOpen(false);
          }}
          title={editStep === 'form' ? 'تعديل القطة المحمي' : 'معاينة الأثر المالي للتعديل'}
          subtitle={selectedQitta.name}
          size="lg"
        >
          {editStep === 'form' ? (
            <form onSubmit={handleEditPreview} className="space-y-4">
              <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-xs text-[#123B70] flex items-start gap-2">
                <Lock className="w-4 h-4 text-[#2878C8] shrink-0 mt-0.5" />
                <span>
                  حماية الدفعات: لا يمكن إزالة أي مشارك سدد جزءاً من نصيبه، ولا يمكن تخفيض نصيبه أقل مما دفعه فعلياً.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">اسم القطة</label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                    إجمالي مبلغ القطة (ر.س)
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    min={0.01}
                    value={editTotalAmount}
                    onChange={(e) => setEditTotalAmount(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">السبب</label>
                  <input
                    type="text"
                    required
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">تاريخ القطة</label>
                  <input
                    type="date"
                    required
                    value={editBillDate}
                    onChange={(e) => setEditBillDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">طريقة التوزيع</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditDistMode('equal');
                      setEditError('');
                    }}
                    className={
                      'h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ' +
                      (editDistMode === 'equal'
                        ? 'bg-[#2878C8] text-white border-[#2878C8]'
                        : 'bg-white text-[#172B45] border-slate-200')
                    }
                  >
                    توزيع متساوي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditDistMode('custom');
                      const nextMap: Record<string, string> = {};
                      editParticipantIds.forEach((pid) => {
                        nextMap[pid] =
                          editCustomShares[pid] ?? String(editEqualSharesMap[pid] ?? 0);
                      });
                      setEditCustomShares(nextMap);
                      setEditError('');
                    }}
                    className={
                      'h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ' +
                      (editDistMode === 'custom'
                        ? 'bg-[#2878C8] text-white border-[#2878C8]'
                        : 'bg-white text-[#172B45] border-slate-200')
                    }
                  >
                    توزيع مخصص
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#172B45]">
                    المشاركون ({editParticipantIds.length} مختار)
                  </label>
                  {editDistMode === 'custom' && (
                    <span
                      className={
                        'text-xs font-bold tabular-nums ' +
                        (editDiffHalalas === 0 ? 'text-[#127C51]' : 'text-[#B83838]')
                      }
                    >
                      {editDiffHalalas === 0
                        ? 'المجموع متطابق ✓'
                        : `الفرق: ${formatCurrency(fromHalalas(editDiffHalalas))}`}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 text-[#5A687A] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={editPickerSearch}
                    onChange={(e) => setEditPickerSearch(e.target.value)}
                    placeholder="بحث عن عضو لإضافته أو مراجعته..."
                    className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs focus:bg-white focus:outline-none focus:border-[#2878C8]"
                  />
                </div>

                <div className="max-h-40 overflow-y-auto grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC]">
                  {activeMembers
                    .filter((m) => {
                      const q = editPickerSearch.trim().toLowerCase();
                      return (
                        !q ||
                        m.name.toLowerCase().includes(q) ||
                        (m.groupName || '').toLowerCase().includes(q)
                      );
                    })
                    .map((m) => {
                      const checked = editParticipantIds.includes(m.id);
                      const existingP = selectedQitta.participants.find((p) => p.memberId === m.id);
                      const hasPaid = Boolean(existingP && toHalalas(existingP.paidAmount) > 0);
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => toggleEditParticipant(m.id)}
                          className={
                            'min-h-[44px] px-3 rounded-xl text-xs font-semibold text-right border transition-colors cursor-pointer flex items-center justify-between gap-1.5 ' +
                            (checked
                              ? 'bg-[#2878C8] text-white border-[#2878C8]'
                              : 'bg-white text-[#172B45] border-slate-200')
                          }
                        >
                          <span className="truncate">{m.name}</span>
                          {hasPaid && <Lock className="w-3.5 h-3.5 shrink-0 opacity-90" />}
                        </button>
                      );
                    })}
                </div>

                {editDistMode === 'custom' && (
                  <div className="max-h-44 overflow-y-auto space-y-2 p-3 rounded-xl border border-slate-200 bg-white">
                    {editParticipantIds.map((pid) => {
                      const existingP = selectedQitta.participants.find((p) => p.memberId === pid);
                      const mem = membersMap.get(pid);
                      const paidVal = existingP?.paidAmount ?? 0;
                      const val = editCustomShares[pid] ?? String(editEqualSharesMap[pid] ?? 0);
                      return (
                        <div key={pid} className="flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#172B45] truncate">
                              {existingP?.memberName || mem?.name}
                            </div>
                            {paidVal > 0 && (
                              <div className="text-[11px] text-[#127C51] tabular-nums">
                                مدفوع: {formatCurrency(paidVal)} (الحد الأدنى)
                              </div>
                            )}
                          </div>
                          <input
                            type="number"
                            step="0.01"
                            min={paidVal > 0 ? paidVal : 0.01}
                            value={val}
                            onChange={(e) =>
                              setEditCustomShares((prev) => ({
                                ...prev,
                                [pid]: e.target.value,
                              }))
                            }
                            className="w-28 h-10 px-2.5 rounded-lg border border-slate-200 font-bold tabular-nums text-left focus:outline-none focus:border-[#2878C8]"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  سبب أو ملاحظة التعديل (اختياري للتوثيق)
                </label>
                <input
                  type="text"
                  value={editChangeNote}
                  onChange={(e) => setEditChangeNote(e.target.value)}
                  placeholder="مثال: إضافة تكلفة الضيافة أو تعديل مشارك لم يدفع"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              {editError && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white cursor-pointer"
                >
                  معاينة التعديلات قبل الحفظ
                </button>
              </div>
            </form>
          ) : (
            editPreviewPlan && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-xs text-[#123B70] space-y-2 tabular-nums">
                  <div className="font-bold text-sm">ملخص الأثر المالي للتعديل</div>
                  <div className="flex justify-between">
                    <span>الإجمالي السابق:</span>
                    <strong>{formatCurrency(editPreviewPlan.oldTotalAmount)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>الإجمالي الجديد:</span>
                    <strong>{formatCurrency(editPreviewPlan.newTotalAmount)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>عدد المشاركين بعد التعديل:</span>
                    <strong>{editPreviewPlan.updatedQitta.participants.length} مشاركين</strong>
                  </div>
                </div>

                {editPreviewPlan.addedMemberNames.length > 0 && (
                  <div className="text-xs text-[#127C51] bg-[#16A36A]/10 rounded-xl p-3">
                    مشاركون مضافون: <strong>{editPreviewPlan.addedMemberNames.join('، ')}</strong>
                  </div>
                )}
                {editPreviewPlan.removedMemberNames.length > 0 && (
                  <div className="text-xs text-[#A6630C] bg-[#E99A35]/10 rounded-xl p-3">
                    مشاركون مستبعدون (لم يدفعوا):{' '}
                    <strong>{editPreviewPlan.removedMemberNames.join('، ')}</strong>
                  </div>
                )}
                {editPreviewPlan.adjustedParticipants.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs space-y-1.5 tabular-nums">
                    <div className="font-bold text-[#172B45]">الأنصبة المعدّلة:</div>
                    {editPreviewPlan.adjustedParticipants.map((adj) => (
                      <div key={adj.memberId} className="flex justify-between">
                        <span>{adj.memberName}</span>
                        <span>
                          {formatCurrency(adj.oldShare)} ← <strong>{formatCurrency(adj.newShare)}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {editError && (
                  <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{editError}</span>
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={editSubmitting}
                    onClick={() => setEditStep('form')}
                    className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                  >
                    رجوع للتعديل
                  </button>
                  <button
                    type="button"
                    disabled={editSubmitting}
                    onClick={handleConfirmEdit}
                    className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#16A36A] hover:bg-[#127C51] text-sm font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {editSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري حفظ التعديلات...</span>
                      </>
                    ) : (
                      <span>تأكيد وحفظ التعديلات</span>
                    )}
                  </button>
                </div>
              </div>
            )
          )}
        </Modal>

        {/* Documented Cancellation Modal */}
        <Modal
          isOpen={cancelModalOpen}
          onClose={() => {
            if (!cancelSubmitting) setCancelModalOpen(false);
          }}
          title="إلغاء وتوثيق القطة"
          subtitle={selectedQitta.name}
          size="sm"
        >
          <form onSubmit={handleConfirmCancelQitta} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#DC5555]/30 text-xs text-[#B83838] leading-relaxed">
              لا يتم حذف القطات نهائياً حفاظاً على السلامة المالية والتدقيق. سيتم تحويل حالة القطة إلى{' '}
              <strong>ملغاة</strong> ومنع أي دفعات جديدة عليها مع بقاء جميع الدفعات السابقة محفوظة.
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                سبب الإلغاء الموثق (إلزامي)
              </label>
              <textarea
                rows={3}
                required
                value={cancelReason}
                onChange={(e) => {
                  setCancelReason(e.target.value);
                  setCancelError('');
                }}
                placeholder="اكتب السبب الواضح لإلغاء القطة..."
                className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#DC5555]"
              />
            </div>

            {cancelError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{cancelError}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelModalOpen(false)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
              >
                تراجع
              </button>
              <button
                type="submit"
                disabled={cancelSubmitting}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#DC5555] hover:bg-[#B83838] text-sm font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {cancelSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التوثيق...</span>
                  </>
                ) : (
                  <span>تأكيد إلغاء القطة</span>
                )}
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // ==================== MAIN LIST / LEDGER / REPORT PAGE ====================

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="إدارة القطات"
        description="تنظيم الفواتير المشتركة وتوزيع الأنصبة ومتابعة التحصيل الفردي والجزئي بشكل مستقل عن الصندوق العام."
        action={
          <button
            type="button"
            onClick={openCreateModal}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء قطة جديدة</span>
          </button>
        }
      />

      {/* Financial Isolation & Designated Manager Strip */}
      <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2 text-xs">
        <div className="flex items-start sm:items-center gap-2.5 text-[#123B70]">
          <ShieldCheck className="w-4 h-4 text-[#2878C8] shrink-0 mt-0.5 sm:mt-0" />
          <span className="leading-relaxed">
            <strong>استقلالية مالية تامة:</strong>{' '}
            دفعات ومبالغ القطات التزامات تشاركية مستقلة ولا تدخل في إيرادات أو مصروفات أو رصيد الصندوق العام.
          </span>
        </div>
        <div className="text-[#123B70] font-semibold shrink-0">
          {designatedManager
            ? `مسؤول القطات النشط: ${designatedManager.name}`
            : 'إدارة: مدير الصندوق'}
        </div>
      </div>

      {/* Sub-Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
        <button
          type="button"
          onClick={() => setActiveTab('list')}
          className={
            'flex-1 sm:flex-none min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ' +
            (activeTab === 'list'
              ? 'bg-[#123B70] text-white'
              : 'text-[#5A687A] hover:bg-slate-100')
          }
        >
          <Coins className="w-4 h-4" />
          <span>القطات ({qittat.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={
            'flex-1 sm:flex-none min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ' +
            (activeTab === 'ledger'
              ? 'bg-[#123B70] text-white'
              : 'text-[#5A687A] hover:bg-slate-100')
          }
        >
          <ReceiptText className="w-4 h-4" />
          <span>سجل دفعات القطات ({qittaPayments.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          className={
            'flex-1 sm:flex-none min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ' +
            (activeTab === 'report'
              ? 'bg-[#123B70] text-white'
              : 'text-[#5A687A] hover:bg-slate-100')
          }
        >
          <FileBarChart2 className="w-4 h-4" />
          <span>التقرير المستقل للقطات</span>
        </button>
      </div>

      {activeTab === 'list' && (
        <>
          {/* Top KPI Cards (Active Qittat Only — Cancelled excluded) */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
            <StatCard
              title="القطات الفعالة"
              value={`${globalSummary.activeQittatCount} قطات`}
              subtitle={`${globalSummary.inProgressCount} قيد التحصيل · ${globalSummary.completedCount} مكتملة`}
              icon={Coins}
              accent="royal"
            />
            <StatCard
              title="إجمالي المطلوب للقطات"
              value={formatCurrency(globalSummary.totalRequired)}
              subtitle="دون احتساب القطات الملغاة"
              icon={Users}
              accent="blue"
            />
            <StatCard
              title="إجمالي المحصل من المشاركين"
              value={formatCurrency(globalSummary.totalCollected)}
              subtitle={`${qittaPayments.length} عملية سداد موثقة`}
              icon={Wallet}
              accent="green"
            />
            <StatCard
              title="إجمالي المتبقي للتحصيل"
              value={formatCurrency(globalSummary.totalRemaining)}
              subtitle="مستحقات تشاركية قيد التحصيل"
              icon={Clock}
              accent={globalSummary.totalRemaining > 0 ? 'amber' : 'green'}
            />
          </div>

          {/* Search & Filter Toolbar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="بحث باسم القطة أو السبب أو اسم أحد المشاركين..."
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
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | CanonicalQittaStatus)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع الحالات</option>
              <option value="قيد التحصيل">قيد التحصيل</option>
              <option value="مكتملة السداد">مكتملة السداد</option>
              <option value="ملغاة">ملغاة</option>
            </select>
          </div>

          {/* Qittat Cards Grid */}
          {filteredQittat.length === 0 ? (
            <EmptyState
              icon={Coins}
              title="لا توجد قطات مطابقة"
              description="جرّب تغيير معايير البحث أو أنشئ قطة جديدة للمشاركين."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
              {filteredQittat.map((q) => {
                const summary = computeQittaFinancialSummary(q);
                return (
                  <div
                    key={q.id}
                    className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] flex flex-col justify-between h-full"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="text-xs text-[#5A687A] tabular-nums inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>{q.billDate || q.createdAt}</span>
                        </div>
                        <StatusIndicator
                          label={summary.normalizedStatus}
                          tone={getQittaStatusTone(q.status)}
                        />
                      </div>

                      <h3 className="mt-3 text-base sm:text-lg font-bold text-[#172B45] line-clamp-1">
                        {q.name}
                      </h3>
                      <p className="mt-1 text-xs text-[#5A687A] leading-relaxed line-clamp-2 min-h-[32px]">
                        {q.reason}
                      </p>

                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A687A]">المبلغ الإجمالي</span>
                          <span className="font-bold text-[#172B45] tabular-nums">
                            {formatCurrency(summary.totalAmount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A687A]">المشاركون</span>
                          <span className="font-bold text-[#172B45] tabular-nums">
                            {summary.totalParticipants} مشاركين ({summary.paidCount} مسدد)
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A687A]">المبلغ المحصل</span>
                          <span className="font-bold text-[#127C51] tabular-nums">
                            {formatCurrency(summary.collectedAmount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-[#5A687A]">المبلغ المتبقي</span>
                          <span
                            className={
                              'font-bold tabular-nums ' +
                              (summary.remainingAmount > 0 ? 'text-[#B83838]' : 'text-[#5A687A]')
                            }
                          >
                            {formatCurrency(summary.remainingAmount)}
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 space-y-1.5">
                        <div className="flex justify-between text-xs font-semibold">
                          <span className="text-[#5A687A]">نسبة التحصيل</span>
                          <span className="text-[#123B70] tabular-nums">{summary.pct}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              summary.normalizedStatus === 'ملغاة'
                                ? 'bg-slate-400'
                                : 'bg-[#2878C8]'
                            }`}
                            style={{ width: `${summary.pct}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSelectedQittaId(q.id)}
                      className="mt-5 w-full min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-sm font-bold transition-colors cursor-pointer inline-flex items-center justify-center active:scale-[0.98]"
                    >
                      عرض تفاصيل القطة
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'ledger' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative sm:col-span-2">
              <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={ledgerSearch}
                onChange={(e) => setLedgerSearch(e.target.value)}
                placeholder="بحث برقم السند أو اسم القطة أو المشارك..."
                className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm focus:bg-white focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <select
              value={ledgerQittaFilter}
              onChange={(e) => setLedgerQittaFilter(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع القطات</option>
              {qittat.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name}
                </option>
              ))}
            </select>
          </div>

          {filteredLedgerPayments.length === 0 ? (
            <EmptyState
              icon={ReceiptText}
              title="لا توجد دفعات قطات مسجلة"
              description="تظهر هنا جميع الدفعات الفردية والجزئية للقطات بشكل منفصل عن مدفوعات الصندوق."
            />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                      <th className="py-3.5 px-4">السند</th>
                      <th className="py-3.5 px-4">القطة</th>
                      <th className="py-3.5 px-4">المشارك</th>
                      <th className="py-3.5 px-4">المبلغ</th>
                      <th className="py-3.5 px-4">المتبقي بعد</th>
                      <th className="py-3.5 px-4">التاريخ</th>
                      <th className="py-3.5 px-4">المسجل</th>
                      <th className="py-3.5 px-4 text-center">عرض</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {filteredLedgerPayments.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3.5 px-4 font-mono text-xs font-bold text-[#123B70]">
                          {p.receiptNumber}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#172B45]">
                          {p.qittaNameSnapshot}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#172B45]">
                          {p.memberNameSnapshot}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-[#127C51] tabular-nums">
                          {formatCurrency(p.amount)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#5A687A] tabular-nums">
                          {formatCurrency(p.remainingAfterSnapshot)}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#5A687A] tabular-nums">
                          {p.paymentDate}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#172B45]">
                          {p.recordedByName}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => setSelectedPaymentDetail(p)}
                            className="min-h-[34px] px-3 rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-semibold cursor-pointer"
                          >
                            التفاصيل
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-slate-100">
                {filteredLedgerPayments.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPaymentDetail(p)}
                    className="w-full text-right p-4 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#F8FAFC]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono font-bold text-[#123B70]">{p.receiptNumber}</div>
                      <div className="text-sm font-bold text-[#172B45] truncate mt-0.5">
                        {p.memberNameSnapshot} — {p.qittaNameSnapshot}
                      </div>
                      <div className="text-[11px] text-[#5A687A] tabular-nums mt-0.5">
                        {p.paymentDate} · متبقي بعد: {formatCurrency(p.remainingAfterSnapshot)}
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-[#127C51] tabular-nums shrink-0">
                      {formatCurrency(p.amount)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Reuse Payment Detail Modal */}
          <Modal
            isOpen={Boolean(selectedPaymentDetail)}
            onClose={() => setSelectedPaymentDetail(null)}
            title="تفاصيل سند دفعة قطة"
            subtitle={selectedPaymentDetail?.receiptNumber}
            size="md"
          >
            {selectedPaymentDetail && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-[#5A687A]">المبلغ المدفوع</div>
                    <div className="text-xl font-extrabold text-[#123B70] tabular-nums">
                      {formatCurrency(selectedPaymentDetail.amount)}
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#123B70]">
                    {selectedPaymentDetail.receiptNumber}
                  </div>
                </div>
                <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs space-y-2 tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">القطة:</span>
                    <strong>{selectedPaymentDetail.qittaNameSnapshot}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">المشارك:</span>
                    <strong>{selectedPaymentDetail.memberNameSnapshot}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">النصيب الأصلي:</span>
                    <strong>{formatCurrency(selectedPaymentDetail.shareAmountSnapshot)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">المدفوع قبل الدفعة:</span>
                    <strong>{formatCurrency(selectedPaymentDetail.paidBeforeSnapshot)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">المتبقي بعد الدفعة:</span>
                    <strong className="text-[#B83838]">
                      {formatCurrency(selectedPaymentDetail.remainingAfterSnapshot)}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">التاريخ:</span>
                    <strong>{selectedPaymentDetail.paymentDate}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#5A687A]">سُجلت بواسطة:</span>
                    <strong>{selectedPaymentDetail.recordedByName}</strong>
                  </div>
                  {selectedPaymentDetail.notes && (
                    <div className="pt-2 border-t border-slate-200/70">
                      <span className="text-[#5A687A] block">الملاحظات:</span>
                      <strong className="text-[#172B45]">{selectedPaymentDetail.notes}</strong>
                    </div>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentDetail(null)}
                    className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-slate-100 text-sm font-semibold text-[#172B45] cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            )}
          </Modal>
        </div>
      )}

      {activeTab === 'report' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
            <div className="text-sm font-bold text-[#123B70]">
              التقرير المالي المستقل للقطات (معزول عن رصيد الصندوق العام)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select
                value={reportQittaFilter}
                onChange={(e) => setReportQittaFilter(e.target.value)}
                className="h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold"
              >
                <option value="all">كل القطات</option>
                {qittat.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.name}
                  </option>
                ))}
              </select>
              <select
                value={reportMemberFilter}
                onChange={(e) => setReportMemberFilter(e.target.value)}
                className="h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold"
              >
                <option value="all">كل المشاركين</option>
                {candidateMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
              <select
                value={reportStatusFilter}
                onChange={(e) => setReportStatusFilter(e.target.value as 'all' | CanonicalQittaStatus)}
                className="h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs font-semibold"
              >
                <option value="all">جميع الحالات</option>
                <option value="قيد التحصيل">قيد التحصيل</option>
                <option value="مكتملة السداد">مكتملة السداد</option>
                <option value="ملغاة">ملغاة</option>
              </select>
              <input
                type="date"
                value={reportFromDate}
                onChange={(e) => setReportFromDate(e.target.value)}
                aria-label="من تاريخ"
                className="h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs tabular-nums"
              />
              <input
                type="date"
                value={reportToDate}
                onChange={(e) => setReportToDate(e.target.value)}
                aria-label="إلى تاريخ"
                className="h-11 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <StatCard
              title="القطات الفعالة بالتقرير"
              value={`${independentReport.activeQittatCount} قطات`}
              subtitle={`ملغاة: ${independentReport.cancelledCount}`}
              icon={Coins}
              accent="royal"
            />
            <StatCard
              title="إجمالي المطلوب (المطابق)"
              value={formatCurrency(independentReport.totalRequired)}
              subtitle="التزامات المشاركين المستقلة"
              icon={Users}
              accent="blue"
            />
            <StatCard
              title="إجمالي المحصل (المطابق)"
              value={formatCurrency(independentReport.totalCollected)}
              subtitle={`${independentReport.paymentsCount} دفعة في النطاق`}
              icon={Wallet}
              accent="green"
            />
            <StatCard
              title="إجمالي المتبقي (المطابق)"
              value={formatCurrency(independentReport.totalRemaining)}
              subtitle="خارج حسابات الصندوق العام"
              icon={Clock}
              accent={independentReport.totalRemaining > 0 ? 'amber' : 'green'}
            />
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="bg-[#123B70] text-white text-xs font-bold">
                    <th className="py-3 px-4">القطة</th>
                    <th className="py-3 px-4">التاريخ</th>
                    <th className="py-3 px-4">المشاركون</th>
                    <th className="py-3 px-4">المطلوب</th>
                    <th className="py-3 px-4">المحصل</th>
                    <th className="py-3 px-4">المتبقي</th>
                    <th className="py-3 px-4">الحالة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {independentReport.filteredQittat.map((q) => {
                    const s = computeQittaFinancialSummary(q);
                    return (
                      <tr key={q.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3 px-4 font-bold text-[#172B45]">{q.name}</td>
                        <td className="py-3 px-4 text-xs text-[#5A687A] tabular-nums">
                          {q.billDate || q.createdAt}
                        </td>
                        <td className="py-3 px-4 text-xs tabular-nums">
                          {s.paidCount}/{s.totalParticipants} مسدد
                        </td>
                        <td className="py-3 px-4 font-semibold tabular-nums">
                          {formatCurrency(s.totalAmount)}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#127C51] tabular-nums">
                          {formatCurrency(s.collectedAmount)}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#B83838] tabular-nums">
                          {formatCurrency(s.remainingAmount)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusIndicator
                            label={s.normalizedStatus}
                            tone={getQittaStatusTone(q.status)}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="md:hidden divide-y divide-slate-100">
              {independentReport.filteredQittat.map((q) => {
                const s = computeQittaFinancialSummary(q);
                return (
                  <div key={q.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-[#172B45]">{q.name}</div>
                      <StatusIndicator
                        label={s.normalizedStatus}
                        tone={getQittaStatusTone(q.status)}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-[11px] tabular-nums bg-[#F8FAFC] p-2.5 rounded-xl">
                      <div>
                        <div className="text-[#5A687A]">المطلوب</div>
                        <div className="font-bold text-[#172B45] mt-0.5">
                          {formatCurrency(s.totalAmount)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5A687A]">المحصل</div>
                        <div className="font-bold text-[#127C51] mt-0.5">
                          {formatCurrency(s.collectedAmount)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#5A687A]">المتبقي</div>
                        <div className="font-bold text-[#B83838] mt-0.5">
                          {formatCurrency(s.remainingAmount)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================== CREATE QITTA 3-STEP GUIDED WIZARD ==================== */}
      <Modal
        isOpen={createOpen}
        onClose={() => {
          if (!createSubmitting) setCreateOpen(false);
        }}
        title="إنشاء قطة جديدة"
        subtitle={
          createStep === 1
            ? 'الخطوة 1 من 3: بيانات الفاتورة والغرض'
            : createStep === 2
              ? 'الخطوة 2 من 3: اختيار المشاركين وتحديد الأنصبة'
              : 'الخطوة 3 من 3: المعاينة النهائية وتأكيد الإنشاء'
        }
        size="lg"
      >
        <div className="space-y-4">
          {/* Step Indicator */}
          <div className="grid grid-cols-3 gap-2 text-center text-[11px] sm:text-xs font-bold">
            {[
              { step: 1, label: '1. بيانات القطة' },
              { step: 2, label: '2. المشاركون والأنصبة' },
              { step: 3, label: '3. المعاينة والتأكيد' },
            ].map((item) => (
              <div
                key={item.step}
                className={
                  'py-2 px-2 rounded-xl border ' +
                  (createStep === item.step
                    ? 'bg-[#123B70] text-white border-[#123B70]'
                    : createStep > item.step
                      ? 'bg-[#16A36A]/10 text-[#127C51] border-[#16A36A]/30'
                      : 'bg-[#F8FAFC] text-[#5A687A] border-slate-200')
                }
              >
                {item.label}
              </div>
            ))}
          </div>

          {createStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                    عنوان / اسم القطة *
                  </label>
                  <input
                    type="text"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="مثال: فندق رحلة العائلة (7 أشخاص)"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                    إجمالي مبلغ الفاتورة (ر.س) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={createTotalAmount}
                    onChange={(e) => setCreateTotalAmount(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                    سبب / غرض القطة *
                  </label>
                  <input
                    type="text"
                    value={createReason}
                    onChange={(e) => setCreateReason(e.target.value)}
                    placeholder="مثال: حجز فندقي مشترك"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                    تاريخ القطة / الفاتورة *
                  </label>
                  <input
                    type="date"
                    value={createBillDate}
                    onChange={(e) => setCreateBillDate(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  طريقة تقسيم المبلغ
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCreateModeChange('equal')}
                    className={
                      'h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ' +
                      (createDistMode === 'equal'
                        ? 'bg-[#2878C8] text-white border-[#2878C8]'
                        : 'bg-white text-[#172B45] border-slate-200')
                    }
                  >
                    توزيع متساوي
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCreateModeChange('custom')}
                    className={
                      'h-11 rounded-xl text-xs font-bold border transition-colors cursor-pointer ' +
                      (createDistMode === 'custom'
                        ? 'bg-[#2878C8] text-white border-[#2878C8]'
                        : 'bg-white text-[#172B45] border-slate-200')
                    }
                  >
                    توزيع مخصص (يدوي)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">وصف القطة</label>
                <textarea
                  rows={2}
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="تفاصيل التكاليف أو المناسبة..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  ملاحظات (اختياري)
                </label>
                <input
                  type="text"
                  value={createNotes}
                  onChange={(e) => setCreateNotes(e.target.value)}
                  placeholder="أي ملاحظات إضافية للمتابعة..."
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              {createError && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={goToCreateStep2}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white cursor-pointer"
                >
                  التالي: اختيار المشاركين
                </button>
              </div>
            </div>
          )}

          {createStep === 2 && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[#172B45]">
                  اختر المشاركين من أعضاء الصندوق ({createParticipantIds.length} مختار)
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setCreateParticipantIds(activeMembers.map((m) => m.id))}
                    className="px-2.5 py-1.5 rounded-lg bg-[#EAF3FC] text-[#123B70] font-semibold cursor-pointer"
                  >
                    تحديد الكل
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateParticipantIds([])}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-[#5A687A] font-semibold cursor-pointer"
                  >
                    مسح التحديد
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-[#5A687A] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={memberPickerSearch}
                  onChange={(e) => setMemberPickerSearch(e.target.value)}
                  placeholder="بحث باسم العضو أو المجموعة..."
                  className="w-full h-11 pr-10 pl-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm focus:bg-white focus:outline-none focus:border-[#2878C8]"
                />
              </div>

              <div className="max-h-48 overflow-y-auto grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-2 p-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC]">
                {filteredCreateMembers.length === 0 ? (
                  <div className="col-span-full text-center py-4 text-xs text-[#5A687A]">
                    لا يوجد أعضاء نشطون مطابقون للبحث.
                  </div>
                ) : (
                  filteredCreateMembers.map((m) => {
                    const checked = createParticipantIds.includes(m.id);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleCreateParticipant(m.id)}
                        className={
                          'min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-semibold text-right border transition-colors cursor-pointer flex items-center justify-between gap-2 ' +
                          (checked
                            ? 'bg-[#2878C8] text-white border-[#2878C8]'
                            : 'bg-white text-[#172B45] border-slate-200')
                        }
                      >
                        <div className="min-w-0">
                          <div className="truncate">{m.name}</div>
                          {m.groupName && (
                            <div
                              className={
                                'text-[10px] truncate ' +
                                (checked ? 'text-white/80' : 'text-[#5A687A]')
                              }
                            >
                              {m.groupName}
                            </div>
                          )}
                        </div>
                        {checked && <Check className="w-4 h-4 shrink-0" />}
                      </button>
                    );
                  })
                )}
              </div>

              {createParticipantIds.length > 0 && createDistMode === 'equal' && (
                <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-xs text-[#123B70] space-y-1 tabular-nums">
                  <div className="flex justify-between">
                    <span>إجمالي القطة:</span>
                    <strong>{formatCurrency(parsedCreateTotal)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>حصة الفرد الأساسية ({createParticipantIds.length} مشاركين):</span>
                    <strong>
                      {formatCurrency(
                        fromHalalas(
                          Math.floor(createTotalHalalas / Math.max(1, createParticipantIds.length))
                        )
                      )}
                    </strong>
                  </div>
                  <div className="text-[11px] text-[#2878C8]">
                    يتم توزيع أي كسور هللات متبقية بعدالة ودقة بحيث يطابق مجموع الأنصبة المبلغ الإجمالي 100%.
                  </div>
                </div>
              )}

              {createParticipantIds.length > 0 && createDistMode === 'custom' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={
                        'font-bold tabular-nums ' +
                        (createDiffHalalas === 0 ? 'text-[#127C51]' : 'text-[#B83838]')
                      }
                    >
                      {createDiffHalalas === 0
                        ? 'مجموع الأنصبة يطابق الإجمالي ✓'
                        : `الفرق عن الإجمالي: ${formatCurrency(fromHalalas(createDiffHalalas))}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const eq: Record<string, string> = {};
                        createParticipantIds.forEach((pid) => {
                          eq[pid] = String(createEqualSharesMap[pid] ?? 0);
                        });
                        setCreateCustomShares(eq);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#EAF3FC] text-[#123B70] font-semibold cursor-pointer"
                    >
                      توزيع متساوي سريع
                    </button>
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-2 p-3 rounded-xl border border-slate-200 bg-white">
                    {createParticipantIds.map((pid) => {
                      const mem = membersMap.get(pid);
                      const val =
                        createCustomShares[pid] ?? String(createEqualSharesMap[pid] ?? 0);
                      return (
                        <div key={pid} className="flex items-center justify-between gap-3">
                          <span className="text-xs font-semibold text-[#172B45] truncate">
                            {mem?.name}
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min={0.01}
                            value={val}
                            onChange={(e) =>
                              setCreateCustomShares((prev) => ({
                                ...prev,
                                [pid]: e.target.value,
                              }))
                            }
                            className="w-28 h-10 px-2.5 rounded-lg border border-slate-200 text-xs font-bold tabular-nums text-left focus:outline-none focus:border-[#2878C8]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {createError && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateStep(1)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                >
                  السابق
                </button>
                <button
                  type="button"
                  onClick={goToCreateStep3}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white cursor-pointer"
                >
                  معاينة قبل الإنشاء
                </button>
              </div>
            </div>
          )}

          {createStep === 3 && validatedCreation && validatedCreation.ok && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/35 text-xs text-[#123B70] space-y-2 tabular-nums">
                <div className="font-bold text-sm">{validatedCreation.qittaInput.name}</div>
                <div className="flex justify-between">
                  <span>السبب:</span>
                  <strong>{validatedCreation.qittaInput.reason}</strong>
                </div>
                <div className="flex justify-between">
                  <span>تاريخ الفاتورة:</span>
                  <strong>{validatedCreation.qittaInput.billDate}</strong>
                </div>
                <div className="flex justify-between">
                  <span>إجمالي القطة:</span>
                  <strong className="text-sm">
                    {formatCurrency(validatedCreation.qittaInput.totalAmount)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>طريقة التوزيع:</span>
                  <strong>
                    {validatedCreation.qittaInput.distributionMode === 'equal'
                      ? 'متساوي'
                      : 'مخصص'}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span>الحالة المبدئية:</span>
                  <strong className="text-[#2878C8]">قيد التحصيل</strong>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/25 text-[#127C51] text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  تحقق التطابق: مجموع أنصبة ({validatedCreation.qittaInput.participants.length}) مشاركين ={' '}
                  {formatCurrency(validatedCreation.qittaInput.totalAmount)}
                </span>
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100 text-xs">
                {validatedCreation.qittaInput.participants.map((p) => (
                  <div
                    key={p.memberId}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="font-semibold text-[#172B45] truncate">{p.memberName}</div>
                    <div className="font-bold text-[#123B70] tabular-nums shrink-0">
                      {formatCurrency(p.shareAmount)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-[11px] text-[#5A687A] flex items-start gap-2">
                <Info className="w-4 h-4 text-[#2878C8] shrink-0 mt-0.5" />
                <span>
                  تأكيد: هذه القطة مستقلة مالياً ولن تؤثر على إيرادات أو رصيد الصندوق العام.
                </span>
              </div>

              {createError && (
                <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
                <button
                  type="button"
                  disabled={createSubmitting}
                  onClick={() => setCreateStep(2)}
                  className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer"
                >
                  السابق
                </button>
                <button
                  type="button"
                  disabled={createSubmitting}
                  onClick={handleConfirmCreate}
                  className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#16A36A] hover:bg-[#127C51] disabled:opacity-60 text-sm font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2"
                >
                  {createSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري إنشاء القطة...</span>
                    </>
                  ) : (
                    <span>تأكيد وإنشاء القطة</span>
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
