import React, { useState } from 'react';
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Archive,
  RotateCcw,
  ArrowRight,
  Users,
  CreditCard,
  Calendar,
  Layers,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  Sparkles,
  X,
  Trash2,
} from 'lucide-react';
import {
  Due,
  Group,
  MarriageAid,
  Member,
  MemberStatus,
  MemberYearSubscription,
  PaymentRecord,
  Qitta,
  SubscriptionStatus,
  SystemUser,
  YearConfig,
} from '../types';
import {
  ConfirmModal,
  EmptyState,
  Modal,
  PageHeader,
  StatCard,
  StatusIndicator,
} from '../components/ui/SharedUI';
import {
  addCurrency,
  computeMemberYearTotals,
  formatCurrency,
  getTodayIsoDate,
  isEffectivePayment,
  isFutureScheduledYear,
  isSubscriptionRowOverdue,
  normalizeArabicSearch,
  sumEffectivePayments,
  toHalalas,
} from '../utils/formatters';
import {
  computeQittaParticipantStatus,
  normalizeQittaStatus,
} from '../utils/qittat';
import {
  computeDueStatus,
  computeMemberYearDuesSummary,
  getDueArabicStatusLabel,
  getDueDisplayLabel,
  sortYearDuesChronologically,
  summarizeCrossYearOverdue,
} from '../utils/financialYears';
import { ARABIC_MONTHS } from '../data/mockData';

function getStatusTone(status: SubscriptionStatus) {
  if (status === 'مسدد') return 'success';
  if (status === 'متأخر') return 'danger';
  return 'warning';
}

export function MembersPage({
  members,
  groups,
  subscriptions,
  dues = [],
  yearConfigs,
  payments,
  qittat,
  marriageAids,
  currentUser,
  selectedMemberId,
  onSelectMember,
  onAddMember,
  onUpdateMember,
  onToggleArchiveMember,
  onDeleteMember,
  onPayMemberYear,
  loadError,
  onRetryLoad,
}: {
  members: Member[];
  groups: Group[];
  subscriptions: MemberYearSubscription[];
  dues?: Due[];
  yearConfigs: YearConfig[];
  payments: PaymentRecord[];
  qittat: Qitta[];
  marriageAids: MarriageAid[];
  currentUser: SystemUser;
  selectedMemberId: string | null;
  onSelectMember: (id: string | null) => void;
  onAddMember: (data: {
    name: string;
    nationalId: string;
    birthDate: string;
    groupId: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateMember: (member: Member) => Promise<{ ok: boolean; error?: string }>;
  onToggleArchiveMember: (id: string) => Promise<void> | void;
  onDeleteMember?: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onPayMemberYear?: (memberId: string, year?: number) => void;
  loadError?: string;
  onRetryLoad?: () => void;
}) {
  const isGroupLeader = currentUser.role === 'رئيس المجموعة';
  const canEdit = currentUser.role === 'مدير الصندوق';

  const scopedMembers = isGroupLeader
    ? currentUser.groupId
      ? members.filter((m) => m.groupId === currentUser.groupId)
      : []
    : members;

  const activeGroups = groups.filter((g) => g.status !== 'مؤرشفة');

  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortMode, setSortMode] = useState<'serial' | 'recent'>('recent');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Member | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formName, setFormName] = useState('');
  const [formNationalId, setFormNationalId] = useState('');
  const [formBirthDate, setFormBirthDate] = useState('');
  const [formGroupId, setFormGroupId] = useState(activeGroups[0]?.id ?? groups[0]?.id ?? '');
  const [formMemberStatus, setFormMemberStatus] = useState<MemberStatus>('نشط');
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    nationalId?: string;
    birthDate?: string;
    groupId?: string;
  }>({});

  const openAddModal = () => {
    setEditingMember(null);
    setFormName('');
    setFormNationalId('');
    setFormBirthDate('');
    setFormGroupId(activeGroups[0]?.id ?? '');
    setFormMemberStatus('نشط');
    setFormError('');
    setFieldErrors({});
    setModalOpen(true);
  };

  const openEditModal = (m: Member) => {
    setEditingMember(m);
    setFormName(m.name);
    setFormNationalId(String(m.nationalId ?? ''));
    setFormBirthDate(m.birthDate);
    setFormGroupId(m.groupId);
    setFormMemberStatus(m.memberStatus);
    setFormError('');
    setFieldErrors({});
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cleanName = formName.trim();
    const cleanNationalId = String(formNationalId ?? '').trim();
    const nextErrors: {
      name?: string;
      nationalId?: string;
      birthDate?: string;
      groupId?: string;
    } = {};

    if (!cleanName) {
      nextErrors.name = 'يرجى إدخال الاسم الكامل للعضو.';
    } else if (cleanName.length > 120) {
      nextErrors.name = 'يجب ألا يتجاوز الاسم 120 حرفاً.';
    }

    if (!cleanNationalId) {
      nextErrors.nationalId = 'يرجى إدخال رقم الهوية.';
    } else if (cleanNationalId.length > 32) {
      nextErrors.nationalId = 'رقم الهوية يجب ألا يتجاوز 32 خانة.';
    } else if (
      members.some(
        (m) => m.id !== editingMember?.id && String(m.nationalId).trim() === cleanNationalId
      )
    ) {
      nextErrors.nationalId = 'رقم الهوية مسجل مسبقاً لعضو آخر في الصندوق.';
    }

    if (!formBirthDate) {
      nextErrors.birthDate = 'يرجى تحديد تاريخ الميلاد.';
    } else if (formBirthDate > getTodayIsoDate()) {
      nextErrors.birthDate = 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.';
    }

    const grp = groups.find((g) => g.id === formGroupId);
    if (!formGroupId || !grp) {
      nextErrors.groupId = 'يرجى اختيار المجموعة.';
    } else if ((!editingMember || formGroupId !== editingMember.groupId) && grp.status === 'مؤرشفة') {
      nextErrors.groupId = 'لا يمكن إضافة أو نقل عضو إلى مجموعة مؤرشفة.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setFormError(Object.values(nextErrors)[0] ?? 'يرجى مراجعة الحقول المطلوبة.');
      return;
    }

    setFieldErrors({});
    setFormError('');
    setIsSubmitting(true);
    try {
      if (editingMember) {
        const res = await onUpdateMember({
          ...editingMember,
          name: cleanName,
          nationalId: cleanNationalId,
          birthDate: formBirthDate,
          groupId: formGroupId,
          groupName: grp?.name ?? editingMember.groupName,
          memberStatus: formMemberStatus,
        });
        if (!res.ok) {
          setFormError(res.error ?? 'تعذر حفظ التعديلات.');
          return;
        }
      } else {
        const res = await onAddMember({
          name: cleanName,
          nationalId: cleanNationalId,
          birthDate: formBirthDate,
          groupId: formGroupId,
        });
        if (!res.ok) {
          setFormError(res.error ?? 'تعذر إضافة العضو.');
          return;
        }
      }
      setModalOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedMember = selectedMemberId
    ? scopedMembers.find((m) => m.id === selectedMemberId) ?? null
    : null;

  const normalizedQuery = normalizeArabicSearch(search);

  const filtered = scopedMembers
    .filter((m) => {
      const matchesSearch =
        !normalizedQuery ||
        normalizeArabicSearch(m.name).includes(normalizedQuery) ||
        normalizeArabicSearch(m.nationalId).includes(normalizedQuery) ||
        normalizeArabicSearch(m.groupName).includes(normalizedQuery);
      const matchesGroup = groupFilter === 'all' || m.groupId === groupFilter;
      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'موقوف'
            ? m.memberStatus === 'موقوف'
            : statusFilter === 'نشط'
              ? m.memberStatus === 'نشط'
              : m.subscriptionStatus === statusFilter;
      return matchesSearch && matchesGroup && matchesStatus;
    })
    .sort((a, b) => {
      if (sortMode === 'recent') {
        const timeA = a.createdAt || (a.joinDate ? `${a.joinDate}T00:00:00.000Z` : '');
        const timeB = b.createdAt || (b.joinDate ? `${b.joinDate}T00:00:00.000Z` : '');
        const cmp = timeB.localeCompare(timeA);
        return cmp !== 0 ? cmp : b.serial - a.serial;
      }
      return a.serial - b.serial;
    });

  const recentIds = new Set(
    scopedMembers
      .filter((m) => m.memberStatus === 'نشط')
      .sort((a, b) => {
        const timeA = a.createdAt || (a.joinDate ? `${a.joinDate}T00:00:00.000Z` : '');
        const timeB = b.createdAt || (b.joinDate ? `${b.joinDate}T00:00:00.000Z` : '');
        const cmp = timeB.localeCompare(timeA);
        return cmp !== 0 ? cmp : b.serial - a.serial;
      })
      .slice(0, 3)
      .map((m) => m.id)
  );

  return (
    <>
      {selectedMember ? (
        <MemberDetailsView
          member={selectedMember}
          subscriptions={subscriptions}
          dues={dues}
          yearConfigs={yearConfigs}
          payments={payments}
          qittat={qittat}
          marriageAids={marriageAids}
          canEdit={canEdit}
          isGroupLeader={isGroupLeader}
          onBack={() => onSelectMember(null)}
          onEdit={() => openEditModal(selectedMember)}
          onPayMemberYear={onPayMemberYear}
        />
      ) : (
        <div className="space-y-5">
      <PageHeader
        title="إدارة الأعضاء"
        description={
          isGroupLeader
            ? `عرض أعضاء ${currentUser.groupName} وحساباتهم واشتراكاتهم (صلاحية عرض فقط).`
            : 'عرض ومتابعة بيانات أعضاء صندوق الإشراف وحالات اشتراكاتهم حسب المجموعات.'
        }
        action={
          canEdit ? (
            <div className="flex items-center justify-center w-full sm:w-auto">
              <button
                type="button"
                onClick={openAddModal}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
                data-testid="add-member-btn"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة عضو جديد</span>
              </button>
            </div>
          ) : undefined
        }
      />

      {isGroupLeader && (
        <div className="bg-[#EAF3FC] border border-[#4A90D9]/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-[#123B70]">
          <ShieldAlert className="w-4 h-4 text-[#2878C8] shrink-0" />
          <span className="leading-relaxed">
            {currentUser.groupId ? (
              <>
                أنت تتصفح بصلاحية <strong>رئيس المجموعة ({currentUser.groupName})</strong>: يمكنك
                استعراض بيانات واشتراكات أعضاء مجموعتك فقط دون صلاحية التعديل أو تسجيل المدفوعات.
              </>
            ) : (
              <>حسابك بصلاحية رئيس المجموعة غير مرتبط بمجموعة حالياً. يرجى التواصل مع مدير الصندوق.</>
            )}
          </span>
        </div>
      )}

      {loadError && (
        <div
          className="bg-[#DC5555]/10 border border-[#DC5555]/25 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs sm:text-sm text-[#B83838]"
          role="alert"
        >
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          {onRetryLoad && (
            <button
              type="button"
              onClick={onRetryLoad}
              className="min-h-[40px] px-4 rounded-xl bg-white border border-[#DC5555]/30 hover:bg-[#DC5555]/5 text-xs font-bold text-[#B83838] inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>إعادة المحاولة</span>
            </button>
          )}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className={`${isGroupLeader ? 'lg:col-span-6' : 'lg:col-span-4'} relative`}>
            <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث بالاسم، رقم الهوية، أو المجموعة..."
              className={`w-full min-h-[44px] pr-10 ${search ? 'pl-10' : 'pl-4'} rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8]`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="مسح البحث"
                className="absolute left-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg inline-flex items-center justify-center text-[#5A687A] hover:text-[#172B45] hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isGroupLeader && (
            <div className="lg:col-span-3">
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                aria-label="تصفية حسب المجموعة"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8]"
              >
                <option value="all">جميع المجموعات</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={isGroupLeader ? 'lg:col-span-3' : 'lg:col-span-3'}>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="تصفية حسب الحالة"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8]"
            >
              <option value="all">جميع الحالات</option>
              <option value="مسدد">مسدد</option>
              <option value="مسدد جزئياً">مسدد جزئياً</option>
              <option value="متأخر">متأخر</option>
              <option value="نشط">الأعضاء النشطون</option>
              <option value="موقوف">الأعضاء المؤرشفون/الموقوفون</option>
            </select>
          </div>

          <div className={isGroupLeader ? 'lg:col-span-3' : 'lg:col-span-2'}>
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as 'serial' | 'recent')}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8]"
              aria-label="ترتيب الأعضاء"
            >
              <option value="recent">الأحدث إضافة</option>
              <option value="serial">الترتيب التسلسلي</option>
            </select>
          </div>
        </div>
      </div>

      {filtered.length === 0 && loadError ? null : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={
            scopedMembers.length === 0 && !search && groupFilter === 'all' && statusFilter === 'all'
              ? isGroupLeader && !currentUser.groupId
                ? 'لا توجد مجموعة مرتبطة بالحساب'
                : 'لا يوجد أعضاء مسجلون بعد'
              : 'لا يوجد أعضاء مطابقون للبحث'
          }
          description={
            scopedMembers.length === 0 && !search && groupFilter === 'all' && statusFilter === 'all'
              ? isGroupLeader && !currentUser.groupId
                ? 'لم يتم تعيينك على مجموعة حتى الآن.'
                : 'لم يتم إضافة أعضاء في هذا النطاق بعد.'
              : 'جرّب تغيير كلمات البحث أو إعادة تعيين فلاتر المجموعة والحالة.'
          }
          action={
            search || groupFilter !== 'all' || statusFilter !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setGroupFilter('all');
                  setStatusFilter('all');
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[#EAF3FC] text-[#2878C8] text-sm font-semibold hover:bg-[#d8ebfc] transition-colors inline-flex items-center justify-center cursor-pointer"
              >
                إعادة تعيين الفلاتر
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse" data-testid="members-table">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-xs font-bold text-[#5A687A]">
                    <th className="py-3.5 px-4">الرقم</th>
                    <th className="py-3.5 px-4">اسم العضو</th>
                    <th className="py-3.5 px-4">رقم الهوية</th>
                    <th className="py-3.5 px-4">تاريخ الميلاد</th>
                    <th className="py-3.5 px-4">المجموعة</th>
                    <th className="py-3.5 px-4">تاريخ الإضافة</th>
                    <th className="py-3.5 px-4">حالة الاشتراك</th>
                    <th className="py-3.5 px-4 text-center">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filtered.map((member) => (
                    <tr
                      key={member.id}
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        member.memberStatus === 'موقوف' ? 'bg-slate-50/70 opacity-80' : ''
                      }`}
                    >
                      <td className="py-3.5 px-4 text-xs font-semibold text-[#5A687A] tabular-nums">
                        #{member.serial}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectMember(member.id)}
                            className="font-bold text-[#123B70] hover:text-[#2878C8] hover:underline cursor-pointer"
                          >
                            {member.name}
                          </button>
                          {recentIds.has(member.id) && sortMode === 'recent' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#EAF3FC] text-[#2878C8] text-[10px] font-bold">
                              <Sparkles className="w-2.5 h-2.5" />
                              حديث
                            </span>
                          )}
                          {member.memberStatus === 'موقوف' && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200 text-[#5A687A] text-[10px] font-bold">
                              موقوف
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#172B45] tabular-nums whitespace-nowrap">
                        {member.nationalId}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5A687A] tabular-nums whitespace-nowrap">
                        {member.birthDate}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium text-[#172B45] whitespace-nowrap">
                        {member.groupName}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#5A687A] tabular-nums whitespace-nowrap">
                        {member.joinDate || (member.createdAt ? member.createdAt.slice(0, 10) : '—')}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusIndicator
                          label={member.subscriptionStatus}
                          tone={getStatusTone(member.subscriptionStatus)}
                        />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectMember(member.id)}
                            title="عرض ملف العضو"
                            aria-label={`عرض ملف ${member.name}`}
                            className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-[#2878C8] hover:bg-[#EAF3FC] transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(member)}
                                title="تعديل البيانات"
                                aria-label={`تعديل بيانات ${member.name}`}
                                className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-[#172B45] hover:bg-slate-100 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setArchiveTarget(member)}
                                title={
                                  member.memberStatus === 'نشط'
                                    ? 'أرشفة / إيقاف العضو مع حفظ السجل المالي'
                                    : 'إعادة تفعيل العضو'
                                }
                                aria-label={
                                  member.memberStatus === 'نشط'
                                    ? `أرشفة ${member.name}`
                                    : `إعادة تفعيل ${member.name}`
                                }
                                className={`min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
                                  member.memberStatus === 'نشط'
                                    ? 'text-[#A6630C] hover:bg-[#E99A35]/15'
                                    : 'text-[#127C51] hover:bg-[#16A36A]/10'
                                }`}
                              >
                                {member.memberStatus === 'نشط' ? (
                                  <Archive className="w-4 h-4" />
                                ) : (
                                  <RotateCcw className="w-4 h-4" />
                                )}
                              </button>
                              {onDeleteMember && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(member)}
                                  title="حذف العضو (مسموح فقط لمن ليس له سجلات مالية)"
                                  aria-label={`حذف ${member.name}`}
                                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-lg text-[#DC5555] hover:bg-[#DC5555]/10 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Responsive Cards */}
          <div className="md:hidden space-y-3" data-testid="members-mobile-cards">
            {filtered.map((member) => (
              <div
                key={member.id}
                className={`bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3 shadow-[0_1px_2px_rgba(18,59,112,0.03)] ${
                  member.memberStatus === 'موقوف' ? 'bg-slate-50 opacity-85' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] font-bold text-[#5A687A] tabular-nums">
                        #{member.serial}
                      </span>
                      <button
                        type="button"
                        onClick={() => onSelectMember(member.id)}
                        className="text-sm font-bold text-[#123B70] text-right truncate cursor-pointer"
                      >
                        {member.name}
                      </button>
                      {member.memberStatus === 'موقوف' && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-200 text-[#5A687A] text-[10px] font-bold">
                          موقوف
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#5A687A] mt-0.5 truncate">
                      {member.groupName}
                    </div>
                  </div>
                  <StatusIndicator
                    label={member.subscriptionStatus}
                    tone={getStatusTone(member.subscriptionStatus)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[#F8FAFC] text-xs text-[#5A687A]">
                  <div className="truncate">
                    الهوية: <span className="text-[#172B45] font-semibold tabular-nums">{member.nationalId}</span>
                  </div>
                  <div className="truncate">
                    الميلاد: <span className="text-[#172B45] font-semibold tabular-nums">{member.birthDate}</span>
                  </div>
                  <div className="col-span-2 truncate">
                    تاريخ الإضافة: <span className="text-[#172B45] font-semibold tabular-nums">{member.joinDate || (member.createdAt ? member.createdAt.slice(0, 10) : '—')}</span>
                  </div>
                </div>

                <div className={`pt-2.5 border-t border-slate-100 grid gap-2 ${canEdit && onDeleteMember ? 'grid-cols-4' : 'grid-cols-3'}`}>
                  <button
                    type="button"
                    onClick={() => onSelectMember(member.id)}
                    className={`min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#dbeafa] text-[#123B70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      canEdit ? 'col-span-1' : 'col-span-3'
                    }`}
                  >
                    <Eye className="w-4 h-4 text-[#2878C8]" />
                    <span>الملف</span>
                  </button>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(member)}
                        className="min-h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-[#172B45] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(member)}
                        className={`min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          member.memberStatus === 'نشط'
                            ? 'bg-[#E99A35]/14 hover:bg-[#E99A35]/20 text-[#A6630C]'
                            : 'bg-[#16A36A]/10 hover:bg-[#16A36A]/20 text-[#127C51]'
                        }`}
                      >
                        {member.memberStatus === 'نشط' ? (
                          <>
                            <Archive className="w-3.5 h-3.5" />
                            <span>أرشفة</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>تفعيل</span>
                          </>
                        )}
                      </button>
                      {onDeleteMember && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(member)}
                          className="min-h-[44px] rounded-xl bg-[#DC5555]/10 hover:bg-[#DC5555]/18 text-[#B83838] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
        </div>
      )}

      {/* Add / Edit Member Modal (Strictly Approved Fields Only) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMember ? 'تعديل بيانات العضو' : 'إضافة عضو جديد'}
        subtitle="البيانات المعتمدة: الاسم، رقم الهوية، تاريخ الميلاد، والمجموعة التابعة له"
      >
        <form onSubmit={handleSave} noValidate className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#DC5555] text-xs font-semibold">
              {formError}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">الاسم الكامل</label>
            <input
              type="text"
              value={formName}
              onChange={(e) => {
                setFormName(e.target.value);
                if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="مثال: عبدالعزيز محمد محسن"
              className={`w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none ${
                fieldErrors.name ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
              }`}
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.name}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">رقم الهوية</label>
              <input
                type="text"
                inputMode="numeric"
                value={formNationalId}
                onChange={(e) => {
                  setFormNationalId(e.target.value);
                  if (fieldErrors.nationalId) {
                    setFieldErrors((prev) => ({ ...prev, nationalId: undefined }));
                  }
                }}
                placeholder="أدخل رقم الهوية"
                className={`w-full h-11 px-3.5 rounded-xl border text-sm tabular-nums focus:outline-none ${
                  fieldErrors.nationalId ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              />
              {fieldErrors.nationalId && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.nationalId}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">تاريخ الميلاد</label>
              <input
                type="date"
                max={getTodayIsoDate()}
                value={formBirthDate}
                onChange={(e) => {
                  setFormBirthDate(e.target.value);
                  if (fieldErrors.birthDate) {
                    setFieldErrors((prev) => ({ ...prev, birthDate: undefined }));
                  }
                }}
                className={`w-full h-11 px-3.5 rounded-xl border text-sm tabular-nums focus:outline-none ${
                  fieldErrors.birthDate ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              />
              {fieldErrors.birthDate && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.birthDate}</p>
              )}
            </div>
          </div>

          <div className={editingMember ? 'grid grid-cols-1 sm:grid-cols-2 gap-3.5' : ''}>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                المجموعة التابعة له
              </label>
              <select
                value={formGroupId}
                onChange={(e) => {
                  setFormGroupId(e.target.value);
                  if (fieldErrors.groupId) setFieldErrors((prev) => ({ ...prev, groupId: undefined }));
                }}
                className={`w-full h-11 px-3.5 rounded-xl border text-sm focus:outline-none ${
                  fieldErrors.groupId ? 'border-[#DC5555] focus:border-[#DC5555]' : 'border-slate-200 focus:border-[#2878C8]'
                }`}
              >
                {(editingMember ? groups : activeGroups).length === 0 ? (
                  <option value="" disabled>لا يوجد مجموعات نشطة معرفة</option>
                ) : (
                  <>
                    <option value="" disabled>اختر المجموعة...</option>
                    {groups
                      .filter((g) => g.status !== 'مؤرشفة' || g.id === editingMember?.groupId)
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}{g.status === 'مؤرشفة' ? ' (مؤرشفة)' : ''}
                        </option>
                      ))}
                  </>
                )}
              </select>
              {fieldErrors.groupId && (
                <p className="mt-1 text-[11px] font-semibold text-[#DC5555]">{fieldErrors.groupId}</p>
              )}
            </div>

            {editingMember && (
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">حالة العضوية</label>
                <select
                  value={formMemberStatus}
                  onChange={(e) => setFormMemberStatus(e.target.value as MemberStatus)}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                >
                  <option value="نشط">نشط</option>
                  <option value="موقوف">موقوف / مؤرشف</option>
                </select>
              </div>
            )}
          </div>

          {!editingMember && (
            <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-xs text-[#5A687A]">
              يتم تسجيل العضو الجديد برصيد سداد مبدئي (0 ر.س) ويُحسب له اشتراك السنة المالية الحالية
              حتى يتم تسجيل مدفوعاته في سجل السداد.
            </div>
          )}

          <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ البيانات'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(archiveTarget)}
        onClose={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            void onToggleArchiveMember(archiveTarget.id);
          }
        }}
        variant={archiveTarget?.memberStatus === 'نشط' ? 'warning' : 'primary'}
        confirmLabel={archiveTarget?.memberStatus === 'نشط' ? 'تأكيد الأرشفة' : 'تأكيد التفعيل'}
        title={archiveTarget?.memberStatus === 'نشط' ? 'تأكيد إيقاف / أرشفة العضو' : 'إعادة تفعيل العضو'}
        message={
          archiveTarget?.memberStatus === 'نشط'
            ? `سيتم تحويل حالة العضو "${archiveTarget?.name ?? ''}" إلى موقوف مع الحفاظ الكامل على تاريخه المالي وسجلات السداد والقطات دون حذف.`
            : `هل تريد إعادة تفعيل العضو "${archiveTarget?.name ?? ''}" إلى الحالة النشطة؟`
        }
      />

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget && onDeleteMember) {
            void onDeleteMember(deleteTarget.id);
          }
        }}
        variant="danger"
        confirmLabel="حذف العضو نهائياً"
        title="تأكيد حذف العضو"
        message={`هل تريد حذف العضو "${deleteTarget?.name ?? ''}" نهائياً؟ يُسمح بالحذف فقط إذا لم يكن للعضو أي سجلات مالية أو اشتراكات مسددة أو قطات أو معونات زواج. إذا كان له أي سجل تاريخي فاستخدم خيار الأرشفة بدلاً من الحذف.`}
      />
    </>
  );
}

function MemberDetailsView({
  member,
  subscriptions,
  dues = [],
  yearConfigs,
  payments,
  qittat,
  marriageAids,
  canEdit,
  isGroupLeader,
  onBack,
  onEdit,
  onPayMemberYear,
}: {
  member: Member;
  subscriptions: MemberYearSubscription[];
  dues?: Due[];
  yearConfigs: YearConfig[];
  payments: PaymentRecord[];
  qittat: Qitta[];
  marriageAids: MarriageAid[];
  canEdit: boolean;
  isGroupLeader: boolean;
  onBack: () => void;
  onEdit: () => void;
  onPayMemberYear?: (memberId: string, year?: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<'subscriptions' | 'payments' | 'qittat' | 'marriage'>(
    'subscriptions'
  );

  const memberSubs = subscriptions.filter((s) => s.memberId === member.id);
  const memberDues = dues.filter((d) => d.memberId === member.id);

  const relevantYears = Array.from(
    new Set<number>([
      ...memberDues.map((d) => d.year),
      ...memberSubs.map((s) => s.year),
    ])
  ).sort((a, b) => a - b);

  let totalDueAll = 0;
  let totalPaidAll = 0;
  let totalRemainingAll = 0;

  const yearRows = relevantYears.map((yr) => {
    const sub = memberSubs.find((s) => s.year === yr);
    const cfg = yearConfigs.find((y) => y.year === yr);
    const summary = computeMemberYearDuesSummary({
      memberId: member.id,
      year: yr,
      dues,
      config: cfg,
      yearConfigs,
      fallbackSubscription: sub,
    });

    const isFutureUntouched =
      summary.isFutureYear &&
      toHalalas(summary.totalPaid) === 0 &&
      !summary.monthStatuses.some((st) => st === 'overdue' || st === 'partial') &&
      summary.foundingStatus !== 'overdue' &&
      summary.foundingStatus !== 'partial';

    totalPaidAll = addCurrency(totalPaidAll, summary.totalPaid);
    if (!isFutureUntouched) {
      totalDueAll = addCurrency(totalDueAll, summary.totalDue);
      totalRemainingAll = addCurrency(totalRemainingAll, summary.remaining);
    }
    return { year: yr, sub, cfg, summary, isFutureUntouched };
  });

  const crossYearOverdue = summarizeCrossYearOverdue({
    dues,
    yearConfigs,
    memberId: member.id,
  });

  const memberPayments = payments.filter((p) => p.memberId === member.id);
  const memberQittat = !isGroupLeader
    ? (qittat
        .map((q) => {
          const p = q.participants.find((part) => part.memberId === member.id);
          return p ? { qitta: q, participant: p } : null;
        })
        .filter(Boolean) as { qitta: Qitta; participant: Qitta['participants'][0] }[])
    : [];

  const memberAids = !isGroupLeader
    ? marriageAids.filter((a) => a.memberId === member.id)
    : [];

  const tabs = [
    { id: 'subscriptions' as const, label: 'سجل الاشتراكات حسب السنوات' },
    { id: 'payments' as const, label: 'سجل المدفوعات' },
    ...(!isGroupLeader
      ? [
          { id: 'qittat' as const, label: 'القطات المشاركة' },
          { id: 'marriage' as const, label: 'معونة الزواج' },
        ]
      : []),
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-xs sm:text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" />
          <span>العودة لقائمة الأعضاء</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && onPayMemberYear && (
            <button
              type="button"
              onClick={() => onPayMemberYear(member.id)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#127C51] hover:bg-[#0e6040] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>تسجيل سداد</span>
            </button>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              <span>تعديل بيانات العضو</span>
            </button>
          )}
        </div>
      </div>

      {/* Member Profile Header Card */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-[#123B70] to-[#2878C8] text-white text-lg sm:text-xl font-bold flex items-center justify-center shrink-0">
              {member.name.slice(0, 1)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-bold text-[#172B45]">{member.name}</h1>
                <StatusIndicator
                  label={member.subscriptionStatus}
                  tone={getStatusTone(member.subscriptionStatus)}
                />
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-[#5A687A]">
                <span>الحالة: {member.memberStatus}</span>
                <span>·</span>
                <span className="tabular-nums">الرقم التسلسلي: #{member.serial}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-4 h-4 text-[#2878C8] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[#5A687A]">رقم الهوية</div>
              <div className="font-semibold text-[#172B45] tabular-nums">{member.nationalId}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-[#2878C8] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[#5A687A]">تاريخ الميلاد</div>
              <div className="font-semibold text-[#172B45] tabular-nums">{member.birthDate}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-[#2878C8] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[#5A687A]">المجموعة</div>
              <div className="font-semibold text-[#172B45] truncate">{member.groupName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-[#2878C8] shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] text-[#5A687A]">تاريخ الإضافة</div>
              <div className="font-semibold text-[#172B45] tabular-nums">
                {member.joinDate || (member.createdAt ? member.createdAt.slice(0, 10) : '—')}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Financial Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard
          title="إجمالي الاشتراكات المستحقة"
          value={formatCurrency(totalDueAll)}
          subtitle="للسنوات المستحقة والنشطة"
          icon={CreditCard}
          accent="blue"
        />
        <StatCard
          title="إجمالي المبالغ المسددة"
          value={formatCurrency(totalPaidAll)}
          subtitle="شاملة رسوم التأسيس والاشتراكات"
          icon={CheckCircle2}
          accent="green"
        />
        <StatCard
          title="إجمالي المبالغ المتأخرة"
          value={formatCurrency(totalRemainingAll)}
          subtitle={totalRemainingAll === 0 ? 'لا توجد متأخرات على العضو' : 'متبقي قيد السداد'}
          icon={AlertCircle}
          accent={totalRemainingAll > 0 ? 'red' : 'royal'}
        />
      </div>

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
        <div className="flex items-center gap-1.5 p-2 bg-[#F8FAFC] border-b border-slate-200/80 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#2878C8] text-white shadow-sm'
                  : 'text-[#5A687A] hover:text-[#172B45] hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-5">
          {activeTab === 'subscriptions' && (
            <div className="space-y-4">
              {crossYearOverdue.priorYearsOverdue > 0 && (
                <div className="rounded-xl border border-[#DC5555]/30 bg-[#DC5555]/5 p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#B83838]">
                      متأخرات سنوات سابقة (منفصلة عن السنة الحالية {crossYearOverdue.currentYear ?? ''})
                    </div>
                    <div className="text-[#5A687A]">
                      {crossYearOverdue.priorYearsBreakdown
                        .map((b) => `سنة ${b.year}: ${formatCurrency(b.remaining)}`)
                        .join(' · ')}
                    </div>
                  </div>
                  <div className="font-bold text-sm text-[#B83838] tabular-nums">
                    {formatCurrency(crossYearOverdue.priorYearsOverdue)}
                  </div>
                </div>
              )}

              {yearRows.length === 0 ? (
                <p className="text-sm text-[#5A687A]">لا توجد اشتراكات أو مستحقات مسجلة لهذا العضو بعد.</p>
              ) : (
                yearRows.map(({ year, cfg, summary, isFutureUntouched }) => {
                  const yearDues = sortYearDuesChronologically(
                    memberDues.filter((d) => d.year === year)
                  );
                  return (
                    <div key={year} className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#123B70]">السنة المالية {year}</span>
                          {summary.isCurrentYear && (
                            <StatusIndicator label="السنة الحالية" tone="info" />
                          )}
                          {summary.isPriorYear && summary.remaining > 0 && (
                            <StatusIndicator label="متأخرات سنوات سابقة" tone="danger" />
                          )}
                          {summary.yearStatus === 'مغلقة' && summary.remaining === 0 && (
                            <StatusIndicator label="سنة مغلقة" tone="neutral" />
                          )}
                          {isFutureUntouched && (
                            <StatusIndicator label="سنة قادمة مجدولة" tone="neutral" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs tabular-nums">
                          <span className="text-[#172B45]">المستحق: {formatCurrency(summary.totalDue)}</span>
                          <span className="text-[#127C51] font-semibold">
                            المسدد: {formatCurrency(summary.totalPaid)}
                          </span>
                          <span
                            className={
                              summary.remaining > 0
                                ? isFutureUntouched
                                  ? 'text-[#5A687A]'
                                  : 'text-[#B83838] font-bold'
                                : 'text-[#5A687A]'
                            }
                          >
                            المتبقي: {formatCurrency(summary.remaining)}
                          </span>
                          {canEdit && onPayMemberYear && summary.remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => onPayMemberYear(member.id, year)}
                              className="px-3 py-1.5 rounded-lg bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white font-bold transition-colors cursor-pointer"
                            >
                              سداد هذه السنة
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="text-xs flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F8FAFC] border border-slate-200/70">
                        <span className="text-[#5A687A]">رسوم التأسيس السنوية:</span>
                        <span className="font-bold tabular-nums text-[#172B45]">
                          {formatCurrency(summary.foundingPaid)} من {formatCurrency(summary.foundingDue)}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-2">
                        {summary.monthStatuses.map((st, idx) => {
                          const paidAmt = summary.monthPaidAmounts[idx] ?? 0;
                          const dueAmt = summary.monthDueAmounts[idx] ?? cfg?.monthlyFee ?? 0;
                          const cls =
                            st === 'paid'
                              ? 'bg-[#16A36A]/10 text-[#127C51] border-[#16A36A]/25'
                              : st === 'overdue'
                                ? 'bg-[#DC5555]/10 text-[#B83838] border-[#DC5555]/25'
                                : st === 'partial'
                                  ? 'bg-[#E99A35]/12 text-[#A6630C] border-[#E99A35]/30'
                                  : 'bg-slate-100 text-[#5A687A] border-slate-200';
                          const label =
                            st === 'paid'
                              ? 'مسدد'
                              : st === 'overdue'
                                ? 'متأخر'
                                : st === 'partial'
                                  ? `${paidAmt}/${dueAmt}`
                                  : 'قادم';
                          return (
                            <div
                              key={ARABIC_MONTHS[idx]}
                              className={`rounded-lg border p-2 text-center ${cls}`}
                            >
                              <div className="text-[11px] font-bold">{ARABIC_MONTHS[idx]}</div>
                              <div className="text-[10px] mt-0.5 font-medium tabular-nums">{label}</div>
                            </div>
                          );
                        })}
                      </div>

                      {yearDues.length > 0 && (
                        <details className="rounded-lg border border-slate-200/80 bg-[#F8FAFC] p-2.5 text-xs">
                          <summary className="font-bold text-[#123B70] cursor-pointer select-none">
                            تفصيل بنود المستحقات ({yearDues.length} بنداً)
                          </summary>
                          <div className="mt-2.5 overflow-x-auto">
                            <table className="w-full text-right border-collapse">
                              <thead>
                                <tr className="border-b border-slate-200 text-[11px] text-[#5A687A]">
                                  <th className="py-1.5 px-2">البند</th>
                                  <th className="py-1.5 px-2">المستحق</th>
                                  <th className="py-1.5 px-2">المسدد</th>
                                  <th className="py-1.5 px-2">المتبقي</th>
                                  <th className="py-1.5 px-2">الحالة</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200/60 tabular-nums">
                                {yearDues.map((d) => {
                                  const dH = d.amountDueHalalas ?? toHalalas(d.amountDue);
                                  const pH = d.amountPaidHalalas ?? toHalalas(d.amountPaid);
                                  const rem = Math.max(0, d.amountDue - d.amountPaid);
                                  const st = computeDueStatus(dH, pH, isFutureUntouched);
                                  return (
                                    <tr key={d.id}>
                                      <td className="py-1.5 px-2 font-semibold text-[#172B45]">
                                        {getDueDisplayLabel(d)}
                                      </td>
                                      <td className="py-1.5 px-2">{formatCurrency(d.amountDue)}</td>
                                      <td className="py-1.5 px-2 font-semibold text-[#127C51]">
                                        {formatCurrency(d.amountPaid)}
                                      </td>
                                      <td className="py-1.5 px-2 font-bold text-[#B83838]">
                                        {formatCurrency(rem)}
                                      </td>
                                      <td className="py-1.5 px-2">
                                        <StatusIndicator
                                          label={getDueArabicStatusLabel(d)}
                                          tone={
                                            st === 'paid'
                                              ? 'success'
                                              : st === 'partial'
                                                ? 'warning'
                                                : 'danger'
                                          }
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </details>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-3">
              {memberPayments.length === 0 ? (
                <p className="text-sm text-[#5A687A]">لا توجد عمليات سداد مسجلة لهذا العضو.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-xs">
                    <span className="font-semibold text-[#5A687A]">
                      إجمالي المدفوعات الفعلية المعتمدة ({memberPayments.filter(isEffectivePayment).length} عملية):
                    </span>
                    <span className="font-extrabold text-sm text-[#127C51] tabular-nums">
                      {formatCurrency(sumEffectivePayments(memberPayments))}
                    </span>
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-right border-collapse min-w-[600px]">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                          <th className="py-3 px-4">السند</th>
                          <th className="py-3 px-4">السنة</th>
                          <th className="py-3 px-4">الأشهر / البيان</th>
                          <th className="py-3 px-4">المطلوب قبل</th>
                          <th className="py-3 px-4">المدفوع</th>
                          <th className="py-3 px-4">المتبقي بعد</th>
                          <th className="py-3 px-4">التاريخ</th>
                          <th className="py-3 px-4">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {[...memberPayments]
                          .sort((a, b) => b.date.localeCompare(a.date))
                          .map((p) => {
                            const isReversalOrReversed = p.isReversed || p.entryType === 'reversal' || p.status === 'معكوس';
                            return (
                              <tr key={p.id} className={isReversalOrReversed ? 'bg-slate-50/70 opacity-80' : ''}>
                                <td className="py-3 px-4 text-xs font-mono text-[#123B70] tabular-nums">
                                  {p.receiptNumber || '—'}
                                </td>
                                <td className="py-3 px-4 font-bold tabular-nums">{p.year}</td>
                                <td className="py-3 px-4 text-xs text-[#172B45]">
                                  <div>{p.monthsLabel}</div>
                                  {p.reversalReason && (
                                    <div className="text-[11px] text-[#B83838] mt-0.5">
                                      سبب العكس: {p.reversalReason}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-4 text-xs tabular-nums">{formatCurrency(p.dueAmount)}</td>
                                <td className={`py-3 px-4 font-bold tabular-nums ${isReversalOrReversed ? 'line-through text-[#5A687A]' : 'text-[#127C51]'}`}>
                                  {p.entryType === 'reversal' ? `-${formatCurrency(p.amount)}` : formatCurrency(p.amount)}
                                </td>
                                <td className="py-3 px-4 font-bold text-[#B83838] tabular-nums">
                                  {formatCurrency(p.remainingAmount)}
                                </td>
                                <td className="py-3 px-4 text-xs text-[#5A687A] tabular-nums">{p.date}</td>
                                <td className="py-3 px-4">
                                  <StatusIndicator
                                    label={p.entryType === 'reversal' ? 'قيد عكس' : p.status}
                                    tone={
                                      isReversalOrReversed
                                        ? 'danger'
                                        : p.status === 'مكتمل'
                                          ? 'success'
                                          : 'warning'
                                    }
                                  />
                                </td>
                              </tr>
                            );
                          })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {[...memberPayments]
                      .sort((a, b) => b.date.localeCompare(a.date))
                      .map((p) => {
                        const isReversalOrReversed = p.isReversed || p.entryType === 'reversal' || p.status === 'معكوس';
                        return (
                          <div key={p.id} className="rounded-xl border border-slate-200/80 p-3.5 space-y-2.5 bg-[#F8FAFC]/50">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-[#123B70] tabular-nums">
                                  {p.receiptNumber ? `${p.receiptNumber} · ` : ''}سنة {p.year} · {p.date}
                                </div>
                                <div className="text-xs text-[#172B45] font-semibold mt-0.5 leading-relaxed">
                                  {p.monthsLabel}
                                </div>
                              </div>
                              <StatusIndicator
                                label={p.entryType === 'reversal' ? 'قيد عكس' : p.status}
                                tone={
                                  isReversalOrReversed
                                    ? 'danger'
                                    : p.status === 'مكتمل'
                                      ? 'success'
                                      : 'warning'
                                }
                              />
                            </div>
                            <div className="grid grid-cols-3 gap-2 p-2.5 rounded-lg bg-white border border-slate-200/60 text-center text-[11px] tabular-nums">
                              <div>
                                <div className="text-[#5A687A]">المطلوب</div>
                                <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(p.dueAmount)}</div>
                              </div>
                              <div>
                                <div className="text-[#5A687A]">المدفوع</div>
                                <div className={`font-bold mt-0.5 ${isReversalOrReversed ? 'line-through text-[#5A687A]' : 'text-[#127C51]'}`}>
                                  {p.entryType === 'reversal' ? `-${formatCurrency(p.amount)}` : formatCurrency(p.amount)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[#5A687A]">المتبقي</div>
                                <div className="font-bold text-[#B83838] mt-0.5">{formatCurrency(p.remainingAmount)}</div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'qittat' && (
            <div>
              {memberQittat.length === 0 ? (
                <p className="text-sm text-[#5A687A]">لم يشارك هذا العضو في قطات مسجلة حالياً.</p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-right border-collapse min-w-[520px]">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                          <th className="py-3 px-4">اسم القطة</th>
                          <th className="py-3 px-4">التاريخ</th>
                          <th className="py-3 px-4">حصة العضو</th>
                          <th className="py-3 px-4">المسدد</th>
                          <th className="py-3 px-4">الحالة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {memberQittat.map(({ qitta, participant }) => {
                          const pStatus = computeQittaParticipantStatus(
                            participant.paidAmount,
                            participant.shareAmount
                          );
                          const qStatus = normalizeQittaStatus(qitta.status);
                          return (
                            <tr key={qitta.id}>
                              <td className="py-3 px-4 font-bold text-[#172B45]">
                                <div>{qitta.name}</div>
                                {qStatus === 'ملغاة' && (
                                  <span className="inline-block mt-0.5 text-[11px] font-semibold text-[#B83838]">
                                    قطة ملغاة
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-xs text-[#5A687A] tabular-nums">
                                {qitta.billDate || qitta.createdAt}
                              </td>
                              <td className="py-3 px-4 font-semibold tabular-nums">
                                {formatCurrency(participant.shareAmount)}
                              </td>
                              <td className="py-3 px-4 font-bold text-[#127C51] tabular-nums">
                                {formatCurrency(participant.paidAmount)}
                              </td>
                              <td className="py-3 px-4">
                                <StatusIndicator
                                  label={pStatus}
                                  tone={
                                    pStatus === 'مسدد بالكامل'
                                      ? 'success'
                                      : pStatus === 'مدفوع جزئياً'
                                        ? 'warning'
                                        : 'danger'
                                  }
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {memberQittat.map(({ qitta, participant }) => {
                      const pStatus = computeQittaParticipantStatus(
                        participant.paidAmount,
                        participant.shareAmount
                      );
                      const qStatus = normalizeQittaStatus(qitta.status);
                      return (
                        <div key={qitta.id} className="rounded-xl border border-slate-200/80 p-3.5 space-y-2.5 bg-[#F8FAFC]/50">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-[#172B45] truncate">
                                {qitta.name} {qStatus === 'ملغاة' ? '(ملغاة)' : ''}
                              </div>
                              <div className="text-[11px] text-[#5A687A] tabular-nums mt-0.5">
                                {qitta.billDate || qitta.createdAt}
                              </div>
                            </div>
                            <StatusIndicator
                              label={pStatus}
                              tone={
                                pStatus === 'مسدد بالكامل'
                                  ? 'success'
                                  : pStatus === 'مدفوع جزئياً'
                                    ? 'warning'
                                    : 'danger'
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg bg-white border border-slate-200/60 text-center text-xs tabular-nums">
                            <div>
                              <div className="text-[11px] text-[#5A687A]">حصة العضو</div>
                              <div className="font-bold text-[#172B45] mt-0.5">{formatCurrency(participant.shareAmount)}</div>
                            </div>
                            <div>
                              <div className="text-[11px] text-[#5A687A]">المسدد</div>
                              <div className="font-bold text-[#127C51] mt-0.5">{formatCurrency(participant.paidAmount)}</div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'marriage' && (
            <div>
              {memberAids.length === 0 ? (
                <p className="text-sm text-[#5A687A]">لا توجد سجلات معونة زواج لهذا العضو.</p>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-right border-collapse min-w-[520px]">
                      <thead>
                        <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                          <th className="py-3 px-4">قيمة المعونة</th>
                          <th className="py-3 px-4">تاريخ الاستحقاق</th>
                          <th className="py-3 px-4">تاريخ الصرف</th>
                          <th className="py-3 px-4">الحالة</th>
                          <th className="py-3 px-4">ملاحظات</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {memberAids.map((a) => (
                          <tr key={a.id}>
                            <td className="py-3 px-4 font-bold text-[#123B70] tabular-nums">
                              {formatCurrency(a.amount)}
                            </td>
                            <td className="py-3 px-4 text-xs tabular-nums">{a.dueDate}</td>
                            <td className="py-3 px-4 text-xs tabular-nums">{a.disbursementDate}</td>
                            <td className="py-3 px-4">
                              <StatusIndicator
                                label={a.status}
                                tone={
                                  a.status === 'تم الصرف'
                                    ? 'success'
                                    : a.status === 'مستحقة'
                                      ? 'info'
                                      : 'warning'
                                }
                              />
                            </td>
                            <td className="py-3 px-4 text-xs text-[#5A687A]">{a.notes}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {memberAids.map((a) => (
                      <div key={a.id} className="rounded-xl border border-slate-200/80 p-3.5 space-y-2.5 bg-[#F8FAFC]/50">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold text-[#123B70] tabular-nums">
                              {formatCurrency(a.amount)}
                            </div>
                            <div className="text-[11px] text-[#5A687A] mt-0.5">
                              الاستحقاق: <span className="tabular-nums">{a.dueDate}</span> · الصرف: <span className="tabular-nums">{a.disbursementDate}</span>
                            </div>
                          </div>
                          <StatusIndicator
                            label={a.status}
                            tone={
                              a.status === 'تم الصرف'
                                ? 'success'
                                : a.status === 'مستحقة'
                                  ? 'info'
                                  : 'warning'
                            }
                          />
                        </div>
                        {a.notes && (
                          <p className="text-xs text-[#5A687A] bg-white p-2.5 rounded-lg border border-slate-200/60">
                            {a.notes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
