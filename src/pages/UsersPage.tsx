import React, { useState } from 'react';
import {
  Plus,
  ShieldCheck,
  Crown,
  Coins,
  CheckSquare,
  Square,
  Pencil,
  AlertCircle,
  Info,
  Lock,
  RotateCcw,
  Loader2,
  Eye,
  EyeOff,
  CheckCircle,
} from 'lucide-react';
import { Group, Member, PageId, SystemUser, UserRole } from '../types';
import { NAV_ITEMS } from '../components/layout/Sidebar';
import { ConfirmModal, Modal, PageHeader, StatusIndicator } from '../components/ui/SharedUI';
import { adminSetPassword, generateTemporaryPassword } from '../services/passwordRecovery';
import {
  GROUP_LEADER_ALLOWED_PAGES,
  QITTA_MANAGER_ALLOWED_PAGES,
  ROLE_DEFAULT_PERMISSIONS,
  sanitizePermissionsForRole,
} from '../services/rbac';

export { ROLE_DEFAULT_PERMISSIONS };

export function UsersPage({
  users,
  groups,
  members,
  currentUser,
  onAddUser,
  onUpdateUser,
  onToggleUserStatus,
}: {
  users: SystemUser[];
  groups: Group[];
  members: Member[];
  currentUser: SystemUser;
  onAddUser: (user: Omit<SystemUser, 'id' | 'createdAt'>) => Promise<{ ok: boolean; error?: string }>;
  onUpdateUser: (user: SystemUser) => Promise<{ ok: boolean; error?: string }>;
  onToggleUserStatus: (userId: string) => void | Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [setPasswordModalOpen, setSetPasswordModalOpen] = useState(false);
  const [settingPasswordUser, setSettingPasswordUser] = useState<SystemUser | null>(null);
  const [setPasswordLoading, setSetPasswordLoading] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [setPasswordError, setSetPasswordError] = useState('');
  const [actionLoading, setActionLoading] = useState<{ userId: string; action: 'disable' | 'enable' } | null>(null);

  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('رئيس المجموعة');
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '');
  const [linkedMemberId, setLinkedMemberId] = useState('');
  const [permissions, setPermissions] = useState<PageId[]>(
    ROLE_DEFAULT_PERMISSIONS['رئيس المجموعة']
  );
  const [formError, setFormError] = useState('');
  const [confirmQittaTransfer, setConfirmQittaTransfer] = useState(false);
  const [qittaEnableConfirmUser, setQittaEnableConfirmUser] = useState<SystemUser | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const activeMembers = React.useMemo(
    () => members.filter((m) => m.memberStatus === 'نشط'),
    [members]
  );

  const activeQittaManager = users.find(
    (u) => u.status === 'نشط' && u.role === 'مسؤول القطات'
  );

  const existingQittaManager = users.find(
    (u) =>
      u.id !== editingUser?.id &&
      u.status === 'نشط' &&
      u.role === 'مسؤول القطات'
  );

  const wantsQittaExclusive = role === 'مسؤول القطات';

  const openCreateModal = () => {
    setEditingUser(null);
    setName('');
    setUsername('');
    setPassword('');
    setRole('رئيس المجموعة');
    setGroupId(groups[0]?.id ?? '');
    setLinkedMemberId('');
    setPermissions(ROLE_DEFAULT_PERMISSIONS['رئيس المجموعة']);
    setConfirmQittaTransfer(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (u: SystemUser) => {
    setEditingUser(u);
    setName(u.name);
    setUsername(u.username);
    setPassword('');
    setRole(u.role);
    setGroupId(u.groupId ?? groups[0]?.id ?? '');
    setLinkedMemberId(u.linkedMemberId ?? '');
    setPermissions(sanitizePermissionsForRole(u.role, u.permissions));
    setConfirmQittaTransfer(false);
    setFormError('');
    setModalOpen(true);
  };

  const openSetPasswordModal = (u: SystemUser) => {
    setSettingPasswordUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPassword(false);
    setShowConfirmPassword(false);
    setSetPasswordError('');
    setSetPasswordModalOpen(true);
  };

  const handleNewPasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewPassword(e.target.value);
  };

  const validatePasswordForm = () => {
    if (!newPassword) {
      setSetPasswordError('يرجى إدخال كلمة المرور الجديدة');
      return false;
    }
    if (newPassword.length < 8) {
      setSetPasswordError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
      return false;
    }
    if (newPassword !== confirmPassword) {
      setSetPasswordError('كلمة المرور الجديدة وتأكيدها غير متطابقين');
      return false;
    }
    return true;
  };

  const handleSetPassword = async () => {
    setSetPasswordError('');

    if (!validatePasswordForm()) return;
    if (!settingPasswordUser) return;

    setSetPasswordLoading(true);
    try {
      const result = await adminSetPassword(currentUser.id, settingPasswordUser.id, newPassword);
      if (result.ok) {
        setSetPasswordModalOpen(false);
        setSettingPasswordUser(null);
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setSetPasswordError(result.error || 'فشل تعيين كلمة المرور');
      }
    } catch (err) {
      setSetPasswordError('حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى');
    } finally {
      setSetPasswordLoading(false);
    }
  };

  const handleRoleChange = (nextRole: UserRole) => {
    // Prevent changing Fund Manager's role
    if (editingUser?.role === 'مدير الصندوق' && nextRole !== 'مدير الصندوق') {
      setFormError('لا يمكن تغيير دور مدير الصندوق.');
      return;
    }
    setRole(nextRole);
    setPermissions(ROLE_DEFAULT_PERMISSIONS[nextRole]);
    setConfirmQittaTransfer(false);
    if (nextRole === 'مسؤول القطات') {
      setGroupId('');
    } else if (nextRole === 'رئيس المجموعة') {
      setLinkedMemberId('');
      if (!groupId && groups[0]?.id) {
        setGroupId(groups[0].id);
      }
    } else {
      setLinkedMemberId('');
    }
    setFormError('');
  };

  const isPageAllowedForRole = (pageId: PageId, targetRole: UserRole): boolean => {
    if (targetRole === 'مدير الصندوق') return true;
    if (targetRole === 'مسؤول القطات') return QITTA_MANAGER_ALLOWED_PAGES.includes(pageId);
    return GROUP_LEADER_ALLOWED_PAGES.includes(pageId);
  };

  const togglePermission = (pageId: PageId) => {
    if (!isPageAllowedForRole(pageId, role)) return;
    if (role !== 'رئيس المجموعة') return;
    setPermissions((prev) =>
      prev.includes(pageId) ? prev.filter((p) => p !== pageId) : [...prev, pageId]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    setFormError('');

    if (!name.trim() || !username.trim()) {
      setFormError('يرجى إدخال الاسم واسم المستخدم.');
      return;
    }
    if (!editingUser && password.trim().length < 8) {
      setFormError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      return;
    }

    const sanitizedPerms = sanitizePermissionsForRole(role, permissions);
    if (sanitizedPerms.length === 0) {
      setFormError('يجب تحديد صلاحية صفحة واحدة على الأقل.');
      return;
    }

    if (role === 'رئيس المجموعة' && !groupId) {
      setFormError('يجب اختيار المجموعة التابعة لرئيس المجموعة.');
      return;
    }

    const linkedMember =
      role === 'مسؤول القطات' ? activeMembers.find((m) => m.id === linkedMemberId) : undefined;
    if (role === 'مسؤول القطات' && !linkedMember) {
      setFormError('يجب ربط حساب مسؤول القطات بعضو نشط من أعضاء الصندوق.');
      return;
    }
    if (wantsQittaExclusive && existingQittaManager && !confirmQittaTransfer) {
      setFormError('يرجى تأكيد نقل مسؤولية القطات وتعطيل المسؤول السابق قبل الحفظ.');
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    if (
      users.some(
        (ex) => ex.id !== editingUser?.id && ex.username?.toLowerCase() === cleanUsername
      )
    ) {
      setFormError(
        editingUser ? 'اسم المستخدم مستخدم من حساب آخر.' : 'اسم المستخدم مسجل مسبقاً.'
      );
      return;
    }

    const selectedGroup = groups.find((g) => g.id === groupId);

    setIsSaving(true);
    try {
      if (editingUser) {
        const res = await onUpdateUser({
          ...editingUser,
          name: name.trim(),
          username: cleanUsername,
          role,
          groupId: role === 'رئيس المجموعة' ? selectedGroup?.id : undefined,
          groupName:
            role === 'مدير الصندوق'
              ? 'جميع المجموعات'
              : role === 'مسؤول القطات'
                ? 'إدارة القطات'
                : selectedGroup?.name ?? editingUser.groupName,
          linkedMemberId: role === 'مسؤول القطات' ? linkedMember?.id : undefined,
          linkedMemberName: role === 'مسؤول القطات' ? linkedMember?.name : undefined,
          permissions: sanitizedPerms,
        });
        if (!res.ok) {
          const friendlyError = getFriendlyError(res.error);
          setFormError(friendlyError);
          return;
        }
      } else {
        const res = await onAddUser({
          name: name.trim(),
          username: cleanUsername,
          role,
          groupId: role === 'رئيس المجموعة' ? selectedGroup?.id : undefined,
          groupName:
            role === 'مدير الصندوق'
              ? 'جميع المجموعات'
              : role === 'مسؤول القطات'
                ? 'إدارة القطات'
                : selectedGroup?.name ?? '',
          linkedMemberId: role === 'مسؤول القطات' ? linkedMember?.id : undefined,
          linkedMemberName: role === 'مسؤول القطات' ? linkedMember?.name : undefined,
          permissions: sanitizedPerms,
          status: 'نشط',
          password: password.trim(),
        });
        if (!res.ok) {
          const friendlyError = getFriendlyError(res.error);
          setFormError(friendlyError);
          return;
        }
      }

      setModalOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  // Convert backend error codes to user-friendly Arabic messages
  const getFriendlyError = (error?: string): string => {
    if (!error) return 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.';
    switch (error) {
      case 'FUND_MANAGER_ROLE_IMMUTABLE':
        return 'لا يمكن تغيير دور مدير الصندوق. هذا الحساب محمي.';
      case 'FUND_MANAGER_CANNOT_DISABLE':
        return 'لا يمكن تعطيل حساب مدير الصندوق. هذا الحساب محمي.';
      case 'FUND_MANAGER_CRITICAL_PERMISSIONS_REQUIRED':
        return 'يجب الاحتفاظ بجميع الصلاحيات الأساسية لمدير الصندوق.';
      case 'DUPLICATE_USERNAME':
        return 'اسم المستخدم مسجل مسبقاً.';
      case 'DUPLICATE_NATIONAL_ID':
        return 'رقم الهوية مسجل لعضو آخر.';
      case 'GROUP_NOT_FOUND':
        return 'المجموعة المحددة غير موجودة.';
      case 'GROUP_REQUIRED_FOR_LEADER':
        return 'يجب ربط رئيس المجموعة بمجموعة محددة.';
      case 'LINKED_MEMBER_REQUIRED_FOR_QITTA_MANAGER':
        return 'يجب ربط مسؤول القطات بعضو نشط من أعضاء الصندوق.';
      case 'LINKED_MEMBER_NOT_ACTIVE':
        return 'العضو المختار غير نشط. يرجى اختيار عضو نشط.';
      default:
        return error;
    }
  };

  const handleToggleStatusWithLoading = async (userId: string, currentStatus: 'نشط' | 'معطل') => {
    if (userId === currentUser.id) return;
    const action = currentStatus === 'نشط' ? 'disable' : 'enable';
    setActionLoading({ userId, action });
    try {
      await onToggleUserStatus(userId);
    } finally {
      setActionLoading(null);
    }
  };

  const requestToggleStatus = (u: SystemUser) => {
    if (u.id === currentUser.id) return;
    if (
      u.status !== 'نشط' &&
      u.role === 'مسؤول القطات' &&
      activeQittaManager &&
      activeQittaManager.id !== u.id
    ) {
      setQittaEnableConfirmUser(u);
      return;
    }
    void handleToggleStatusWithLoading(u.id, u.status);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="المستخدمون والصلاحيات"
        description="إدارة حسابات مسؤولي النظام ورؤساء المجموعات ومسؤول القطات وصلاحيات الوصول."
        action={
          <button
            type="button"
            onClick={openCreateModal}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>إنشاء مستخدم جديد</span>
          </button>
        }
      />

      {/* Role Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] flex items-start gap-3 h-full">
          <div className="w-10 h-10 rounded-xl bg-[#123B70]/10 text-[#123B70] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#172B45]">مدير الصندوق</div>
            <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
              صلاحية كاملة على جميع الأقسام وتسجيل المدفوعات والمصروفات والإعدادات والمستخدمين.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] flex items-start gap-3 h-full">
          <div className="w-10 h-10 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-[#172B45]">رئيس المجموعة</div>
            <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
              مشاهدة أعضاء مجموعته فقط وبياناتهم وحساباتهم دون صلاحية التعديل أو تسجيل المدفوعات.
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] flex items-start gap-3 h-full">
          <div className="w-10 h-10 rounded-xl bg-[#E99A35]/14 text-[#A6630C] flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#172B45]">مسؤول القطات (حساب واحد نشط)</div>
            <p className="text-xs text-[#5A687A] mt-0.5 leading-relaxed">
              مستخدم واحد مستقل مخصص لقسم القطات فقط ومربوط بعضو نشط، ولا يحصل على صلاحيات الصندوق العام.
            </p>
            <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-slate-200 text-[11px] font-semibold text-[#123B70]">
              {activeQittaManager ? (
                <>
                  <CheckCircle className="w-3.5 h-3.5 text-[#127C51] shrink-0" />
                  <span className="truncate">
                    الحالي: {activeQittaManager.name}
                    {activeQittaManager.linkedMemberName ? ` (${activeQittaManager.linkedMemberName})` : ''}
                  </span>
                </>
              ) : (
                <span>غير معيّن حالياً</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                <th className="py-3.5 px-4">الاسم</th>
                <th className="py-3.5 px-4">اسم المستخدم</th>
                <th className="py-3.5 px-4">نوع الحساب</th>
                <th className="py-3.5 px-4">المجموعة التابعة له</th>
                <th className="py-3.5 px-4">الصلاحيات</th>
                <th className="py-3.5 px-4">الحالة</th>
                <th className="py-3.5 px-4">تاريخ الإنشاء</th>
                <th className="py-3.5 px-4 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => {
                const isActionLoading = actionLoading?.userId === u.id;
                return (
                  <tr key={u.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4 font-bold text-[#172B45] whitespace-nowrap">
                      {u.name}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A] font-mono" dir="ltr">
                      {u.username}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-bold text-[#123B70] whitespace-nowrap">
                      {u.role}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#172B45] whitespace-nowrap">
                      {u.role === 'مسؤول القطات'
                        ? (u.linkedMemberName ? `عضو: ${u.linkedMemberName}` : 'إدارة القطات')
                        : u.groupName}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A]">
                      {u.permissions.length === NAV_ITEMS.length
                        ? `كافة الصفحات (${NAV_ITEMS.length})`
                        : u.role === 'مسؤول القطات'
                          ? 'قسم القطات فقط'
                          : `${u.permissions.length} صفحات (للاطلاع فقط)`}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusIndicator
                        label={u.status}
                        tone={u.status === 'نشط' ? 'success' : 'neutral'}
                      />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A] tabular-nums whitespace-nowrap">
                      {u.createdAt}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          disabled={isActionLoading}
                          className="min-h-[38px] px-3 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                        {u.role !== 'مدير الصندوق' && u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => requestToggleStatus(u)}
                            disabled={isActionLoading}
                            className="min-h-[38px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-[#172B45] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {isActionLoading && actionLoading?.action === 'disable' ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>جاري التعطيل...</span>
                              </>
                            ) : isActionLoading && actionLoading?.action === 'enable' ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>جاري التفعيل...</span>
                              </>
                            ) : (
                              <span>{u.status === 'نشط' ? 'تعطيل' : 'تفعيل'}</span>
                            )}
                          </button>
                        )}
                        {u.role !== 'مدير الصندوق' && (
                          <button
                            type="button"
                            onClick={() => openSetPasswordModal(u)}
                            disabled={isActionLoading}
                            className="min-h-[38px] px-3 rounded-xl bg-[#FDF2F2] hover:bg-[#DC5555]/10 text-[#B83838] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                            title="تعيين كلمة مرور جديدة"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>كلمة المرور</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {users.map((u) => {
          const isActionLoading = actionLoading?.userId === u.id;
          return (
            <div key={u.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#172B45] truncate">{u.name}</div>
                  <div className="text-xs text-[#2878C8] font-semibold mt-0.5">{u.role}</div>
                </div>
                <StatusIndicator
                  label={u.status}
                  tone={u.status === 'نشط' ? 'success' : 'neutral'}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A687A]">
                <span>
                  {u.role === 'مسؤول القطات' ? 'العضو المرتبط:' : 'المجموعة:'}{' '}
                  <strong className="text-[#172B45]">
                    {u.role === 'مسؤول القطات'
                      ? (u.linkedMemberName ?? 'إدارة القطات')
                      : u.groupName}
                  </strong>
                </span>
                <span className="tabular-nums">{u.permissions.length} صلاحيات</span>
              </div>
              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(u)}
                  disabled={isActionLoading}
                  className="flex-1 min-w-[120px] min-h-[44px] px-3 rounded-xl bg-[#EAF3FC] text-[#123B70] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
                >
                  <Pencil className="w-3.5 h-3.5 shrink-0" />
                  <span>تعديل الصلاحيات</span>
                </button>
                {u.role !== 'مدير الصندوق' && u.id !== currentUser.id && (
                  <button
                    type="button"
                    onClick={() => requestToggleStatus(u)}
                    disabled={isActionLoading}
                    className="flex-1 min-w-[110px] min-h-[44px] px-3 rounded-xl bg-slate-100 text-[#172B45] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
                  >
                    {isActionLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>{actionLoading?.action === 'disable' ? 'جاري التعطيل...' : 'جاري التفعيل...'}</span>
                      </>
                    ) : (
                      <span>{u.status === 'نشط' ? 'تعطيل الحساب' : 'تفعيل الحساب'}</span>
                    )}
                  </button>
                )}
                {u.role !== 'مدير الصندوق' && (
                  <button
                    type="button"
                    onClick={() => openSetPasswordModal(u)}
                    disabled={isActionLoading}
                    className="flex-1 min-w-[110px] min-h-[44px] px-3 rounded-xl bg-[#FDF2F2] text-[#B83838] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>كلمة المرور</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Create / Edit User Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!isSaving) setModalOpen(false);
        }}
        title={editingUser ? 'تعديل بيانات وصلاحيات المستخدم' : 'إنشاء مستخدم جديد'}
        subtitle="حدد بيانات الحساب ونوع الدور والصفحات المسموح بالوصول إليها"
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">الاسم</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="الاسم الكامل للمستخدم"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">اسم المستخدم</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="مثال: a.mohsen"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {!editingUser && (
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">كلمة المرور (8 أحرف على الأقل)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">نوع الحساب</label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value as UserRole)}
                disabled={editingUser?.role === 'مدير الصندوق'}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8] disabled:bg-slate-100 disabled:cursor-not-allowed"
              >
                <option value="مدير الصندوق">مدير الصندوق</option>
                <option value="رئيس المجموعة">رئيس المجموعة</option>
                <option value="مسؤول القطات">مسؤول القطات</option>
              </select>
              {editingUser?.role === 'مدير الصندوق' && (
                <p className="mt-1.5 text-xs text-[#5A687A]">لا يمكن تغيير دور مدير الصندوق</p>
              )}
            </div>

            {role === 'مسؤول القطات' ? (
              <div className={editingUser ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  ربط بعضو نشط في الصندوق (إلزامي)
                </label>
                <select
                  value={linkedMemberId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLinkedMemberId(nextId);
                    const mem = activeMembers.find((m) => m.id === nextId);
                    if (mem && !name.trim()) {
                      setName(mem.name);
                    }
                  }}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                >
                  {activeMembers.length === 0 ? (
                    <option value="" disabled>لا يوجد أعضاء نشطون</option>
                  ) : (
                    <>
                      <option value="">اختر العضو النشط...</option>
                      {activeMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.groupName})
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>
            ) : (
              <div className={editingUser ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">المجموعة</label>
                <select
                  value={role === 'مدير الصندوق' ? 'all' : groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  disabled={role === 'مدير الصندوق'}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm disabled:bg-slate-100 focus:outline-none focus:border-[#2878C8]"
                >
                  {role === 'مدير الصندوق' ? (
                    <option value="all">جميع المجموعات</option>
                  ) : groups.length === 0 ? (
                    <option value="" disabled>لا يوجد مجموعات معرفة</option>
                  ) : (
                    <>
                      <option value="" disabled>اختر المجموعة...</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>
            )}
          </div>

          {wantsQittaExclusive && existingQittaManager && (
            <div className="p-3.5 rounded-xl bg-[#FEF7EC] border border-[#E99A35]/40 text-xs text-[#9E5F11] space-y-2.5">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-[#C67B1B] shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  يوجد حالياً مسؤول قطات نشط (<strong>{existingQittaManager.name}</strong>
                  {existingQittaManager.linkedMemberName ? ` — العضو: ${existingQittaManager.linkedMemberName}` : ''}).
                  النظام يسمح بوجود <strong>مسؤول قطات نشط واحد فقط</strong> في نفس الوقت، وعند الحفظ سيتم نقل المسؤولية وتعطيل الحساب السابق تلقائياً مع توثيق النقل في سجل التدقيق.
                </span>
              </div>
              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none font-bold text-[#172B45]">
                <input
                  type="checkbox"
                  checked={confirmQittaTransfer}
                  onChange={(e) => setConfirmQittaTransfer(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#2878C8] focus:ring-[#2878C8]"
                />
                <span>أؤكد نقل مسؤولية القطات إلى هذا الحساب وتعطيل مسؤول القطات السابق</span>
              </label>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-2">
              الصفحات المسموح الوصول إليها ({permissions.length} من {NAV_ITEMS.length})
              {role === 'مدير الصندوق' && (
                <span className="mr-2 text-xs text-[#127C51] font-medium">(مثبتة: وصول كامل دائماً)</span>
              )}
              {role === 'مسؤول القطات' && (
                <span className="mr-2 text-xs text-[#A6630C] font-medium">(مثبتة: قسم القطات فقط)</span>
              )}
              {role === 'رئيس المجموعة' && (
                <span className="mr-2 text-xs text-[#2878C8] font-medium">(للعرض والاطلاع فقط ضمن مجموعته)</span>
              )}
            </label>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-2 p-3 rounded-xl border border-slate-200 bg-[#F8FAFC]">
              {NAV_ITEMS.map((item) => {
                const checked = permissions.includes(item.id);
                const allowedForRole = isPageAllowedForRole(item.id, role);
                const locked = role !== 'رئيس المجموعة' || !allowedForRole;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={locked ? undefined : () => togglePermission(item.id)}
                    disabled={locked}
                    title={!allowedForRole ? 'غير متاح لهذا الدور' : undefined}
                    className={`flex items-center gap-2 min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                      !allowedForRole
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-60'
                        : locked
                          ? 'bg-[#EAF3FC] text-[#123B70] border-[#2878C8]/50 cursor-not-allowed opacity-75'
                          : checked
                            ? 'bg-[#EAF3FC] text-[#123B70] border-[#2878C8]/50 cursor-pointer'
                            : 'bg-white text-[#5A687A] border-slate-200 cursor-pointer'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-[#2878C8] shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-300 shrink-0" />
                    )}
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={isSaving}
              onClick={() => setModalOpen(false)}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-sm font-semibold text-[#172B45] cursor-pointer inline-flex items-center justify-center"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-60 disabled:cursor-not-allowed text-sm font-semibold text-white cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{editingUser ? 'جاري حفظ التعديلات...' : 'جاري إنشاء المستخدم...'}</span>
                </>
              ) : (
                <span>{editingUser ? 'حفظ التعديلات' : 'إنشاء المستخدم'}</span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Set New Password Modal */}
      <Modal
        isOpen={setPasswordModalOpen}
        onClose={() => { setSetPasswordModalOpen(false); setSettingPasswordUser(null); }}
        title="تعيين كلمة مرور جديدة"
        subtitle={settingPasswordUser ? `تعيين كلمة مرور للمستخدم: ${settingPasswordUser.name} (${settingPasswordUser.username})` : ''}
        size="md"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-sm text-[#5A687A]">
            <p className="font-semibold text-[#172B45] mb-2">سيتم تعيين كلمة المرور التالية:</p>
            <ul className="list-disc list-inside space-y-1 text-[13px]">
              <li>كلمة المرور التي تحددها أدناه</li>
              <li>لن يُطلب من المستخدم تغيير كلمة المرور عند الدخول التالي</li>
              <li>سيتم إبطال جميع جلسات المستخدم الحالية</li>
            </ul>
          </div>

          {/* New Password */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="new-password" className="block text-sm font-semibold text-[#172B45]">
                كلمة المرور الجديدة
              </label>
              <button
                type="button"
                onClick={() => {
                  const temp = generateTemporaryPassword();
                  setNewPassword(temp);
                  setConfirmPassword(temp);
                  setShowNewPassword(true);
                  setShowConfirmPassword(true);
                  setSetPasswordError('');
                }}
                className="text-xs font-semibold text-[#2878C8] hover:text-[#123B70] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>توليد كلمة مرور مؤقتة</span>
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="new-password"
                type={showNewPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={handleNewPasswordChange}
                placeholder="أدخل كلمة المرور الجديدة (8 أحرف على الأقل)"
                disabled={setPasswordLoading}
                className="w-full h-11 pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                disabled={setPasswordLoading}
                className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed w-11 h-11 flex items-center justify-center cursor-pointer"
                aria-label={showNewPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                aria-pressed={showNewPassword}
              >
                {showNewPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* Confirm Password */}
          <div>
            <label htmlFor="confirm-password" className="block text-sm font-semibold text-[#172B45] mb-1.5">
              تأكيد كلمة المرور الجديدة
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="أعد إدخال كلمة المرور الجديدة"
                disabled={setPasswordLoading}
                className="w-full h-11 pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                autoComplete="new-password"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((v) => !v)}
                disabled={setPasswordLoading}
                className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed w-11 h-11 flex items-center justify-center cursor-pointer"
                aria-label={showConfirmPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                aria-pressed={showConfirmPassword}
              >
                {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
            {confirmPassword && newPassword !== confirmPassword && (
              <p className="mt-1.5 text-xs text-[#B83838] flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" />
                كلمتا المرور غير متطابقتين
              </p>
            )}
          </div>

          {/* Security Note */}
          <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-[#123B70] shrink-0 mt-0.5" />
            <div className="text-xs text-[#123B70] leading-relaxed">
              <span className="font-semibold">نصيحة أمنية:</span> استخدم كلمة مرور فريدة لا تستخدمها في حسابات أخرى. اجعلها 12 حرفاً على الأقل مع خلط الأحرف والأرقام والرموز.
            </div>
          </div>

          {setPasswordError && (
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{setPasswordError}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={() => { setSetPasswordModalOpen(false); setSettingPasswordUser(null); }}
              disabled={setPasswordLoading}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] disabled:opacity-50 cursor-pointer inline-flex items-center justify-center"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={handleSetPassword}
              disabled={setPasswordLoading}
              className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {setPasswordLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التعيين...</span>
                </>
              ) : (
                <span>تعيين كلمة المرور</span>
              )}
            </button>
          </div>
        </div>
      </Modal>

      {/* Action Loading Overlay */}
      {(actionLoading || isSaving) && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-[8px]"
          role="alert"
          aria-live="assertive"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-slate-200 p-8 text-center">
            <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-[#EAF3FC] flex items-center justify-center">
              <Loader2 className="w-7 h-7 text-[#2878C8] animate-spin" />
            </div>
            <h2 className="text-lg font-bold text-[#172B45] mb-2">
              {isSaving
                ? editingUser
                  ? 'جاري حفظ التعديلات والصلاحيات...'
                  : 'جاري إنشاء حساب المستخدم...'
                : actionLoading?.action === 'disable'
                  ? 'جاري تعطيل الحساب...'
                  : 'جاري تفعيل الحساب...'}
            </h2>
            <p className="text-sm text-[#5A687A]">يرجى الانتظار، تتم العملية الآن</p>
          </div>
        </div>
      )}
      <ConfirmModal
        isOpen={Boolean(qittaEnableConfirmUser)}
        onClose={() => setQittaEnableConfirmUser(null)}
        onConfirm={() => {
          if (qittaEnableConfirmUser) {
            void handleToggleStatusWithLoading(qittaEnableConfirmUser.id, qittaEnableConfirmUser.status);
          }
        }}
        title="تأكيد نقل مسؤولية القطات"
        message={
          qittaEnableConfirmUser && activeQittaManager
            ? `سيؤدي تفعيل حساب (${qittaEnableConfirmUser.name}) كمسؤول قطات إلى تعطيل مسؤول القطات النشط حالياً (${activeQittaManager.name}) تلقائياً لضمان وجود مسؤول قطات نشط واحد فقط. هل ترغب بالمتابعة؟`
            : ''
        }
        confirmLabel="نعم، نقل وتفعيل الحساب"
        variant="warning"
      />
    </div>
  );
}