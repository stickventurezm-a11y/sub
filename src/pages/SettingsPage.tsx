import React, { useEffect, useState, useRef } from 'react';
import {
  Building2,
  CalendarCog,
  Lock,
  Bell,
  Save,
  Layers,
  ShieldCheck,
  AlertCircle,
  Info,
  Loader2,
  Database,
  Download,
  Upload,
  Key,
  Eye,
  EyeOff,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trash2,
  Plus,
  Edit2,
  Shield,
  KeySquare,
} from 'lucide-react';
import { Due, FundSettings, Group, PageId, SystemUser, YearConfig, UserRole, CustomPermission } from '../types';
import { PageHeader, Modal, ConfirmModal } from '../components/ui/SharedUI';
import { formatCurrency, getDefaultActiveYear, toHalalas } from '../utils/formatters';
import { previewYearConfigImpact, YearConfigImpactPreview } from '../utils/financialYears';
import { useAuth } from '../contexts/AuthContext';
import { firestoreService } from '../services/firestore';
import { 
  createEncryptedBackupFile, 
  verifyAndDecryptBackup, 
  generateRestorePreview, 
  restoreBackup,
  RestoreOptions,
  RestorePreview,
  RestoreResult,
  BACKUP_COLLECTIONS,
  BackupCollection 
} from '../services/backup';
import { customPermissionsService, SYSTEM_PERMISSIONS } from '../services/customPermissions';

export function SettingsPage({
  settings,
  yearConfigs,
  dues = [],
  groups,
  users,
  currentUser,
  onSaveSettings,
  onUpdateYearConfig,
  onUpdateYearConfigSafe,
  onNavigate,
  onNotify,
}: {
  settings: FundSettings;
  yearConfigs: YearConfig[];
  dues?: Due[];
  groups: Group[];
  users: SystemUser[];
  currentUser: SystemUser;
  onSaveSettings: (next: FundSettings) => void;
  onUpdateYearConfig: (cfg: YearConfig) => void;
  onUpdateYearConfigSafe?: (
    cfg: YearConfig,
    options?: { applyToUnpaidDues?: boolean; reason?: string }
  ) => Promise<{ ok: boolean; error?: string; updatedUnpaidDues?: number; protectedDues?: number }>;
  onNavigate: (page: PageId) => void;
  onNotify: (msg: string, type?: 'success' | 'info' | 'warning') => void;
}) {
  const { changePassword, user: authUser } = useAuth();
  const [form, setForm] = useState<FundSettings>(settings);
  const [selectedYear, setSelectedYear] = useState<number>(() =>
    getDefaultActiveYear(yearConfigs)
  );
  const hasPickedYearRef = useRef(false);

  useEffect(() => {
    if (yearConfigs.length === 0) return;
    if (!hasPickedYearRef.current || !yearConfigs.some((y) => y.year === selectedYear)) {
      setSelectedYear(getDefaultActiveYear(yearConfigs));
    }
  }, [yearConfigs, selectedYear]);

  const activeYearCfg =
    yearConfigs.find((y) => y.year === selectedYear) ?? yearConfigs[0];
  const [foundingFee, setFoundingFee] = useState(activeYearCfg?.foundingFee ?? 0);
  const [monthlyFee, setMonthlyFee] = useState(activeYearCfg?.monthlyFee ?? 0);
  const [monthsCount, setMonthsCount] = useState(activeYearCfg?.monthsCount ?? 12);

  // Track if user is actively editing fees to prevent prop-sync conflicts
  const isEditingFeesRef = useRef(false);
  const [feeImpactConfirm, setFeeImpactConfirm] = useState<{
    nextConfig: YearConfig;
    impact: YearConfigImpactPreview;
  } | null>(null);
  const [applyToUnpaidDues, setApplyToUnpaidDues] = useState(false);
  const [feeChangeReason, setFeeChangeReason] = useState('');
  const [feeChangeError, setFeeChangeError] = useState('');

  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passError, setPassError] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Backup/Restore state
  const [backupPassword, setBackupPassword] = useState('');
  const [backupConfirmPassword, setBackupConfirmPassword] = useState('');

  // Custom Permissions state
  const [customPermissions, setCustomPermissions] = useState<CustomPermission[]>([]);
  const [customPermsLoading, setCustomPermsLoading] = useState(false);
  const [showCustomPermModal, setShowCustomPermModal] = useState(false);
  const [editingCustomPerm, setEditingCustomPerm] = useState<CustomPermission | null>(null);
  const [customPermName, setCustomPermName] = useState('');
  const [customPermKey, setCustomPermKey] = useState('');
  const [customPermDesc, setCustomPermDesc] = useState('');
  const [customPermRoles, setCustomPermRoles] = useState<UserRole[]>([]);
  const [customPermError, setCustomPermError] = useState('');

  // Load custom permissions on mount
  useEffect(() => {
    loadCustomPermissions();
  }, []);

  const loadCustomPermissions = async () => {
    try {
      setCustomPermsLoading(true);
      const perms = await customPermissionsService.list();
      setCustomPermissions(perms);
    } catch (error) {
      console.error('Failed to load custom permissions:', error);
      onNotify('فشل تحميل الصلاحيات المخصصة', 'warning');
    } finally {
      setCustomPermsLoading(false);
    }
  };
  const [backupPasswordVisible, setBackupPasswordVisible] = useState(false);
  const [isCreatingBackup, setIsCreatingBackup] = useState(false);
  const [backupError, setBackupError] = useState('');
  const [lastBackupInfo, setLastBackupInfo] = useState<{ date: string; size: string; docs: number } | null>(null);

  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [restorePasswordVisible, setRestorePasswordVisible] = useState(false);
  const [isVerifyingRestore, setIsVerifyingRestore] = useState(false);
  const [restorePreview, setRestorePreview] = useState<RestorePreview | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreOptions['mode']>('missing-only');
  const [isRestoring, setIsRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState<RestoreResult | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [showRestoreConfirm, setShowRestoreConfirm] = useState(false);
  const [selectedCollections, setSelectedCollections] = useState<BackupCollection[]>([]);

  const prevSettingsRef = useRef<string>(JSON.stringify(settings));
  const prevYearConfigsRef = useRef<string>(JSON.stringify(yearConfigs));
  const [isSavingFees, setIsSavingFees] = useState(false);

  // Sync local fee state when selectedYear or newly loaded yearConfigs settle
  useEffect(() => {
    if (isEditingFeesRef.current) return;
    const found = yearConfigs.find((y) => y.year === selectedYear) ?? yearConfigs[0];
    if (found) {
      setFoundingFee(found.foundingFee);
      setMonthlyFee(found.monthlyFee);
      setMonthsCount(found.monthsCount ?? 12);
    }
  }, [selectedYear, yearConfigs]);

  useEffect(() => {
    const current = JSON.stringify(settings);
    if (current !== prevSettingsRef.current) {
      prevSettingsRef.current = current;
      setForm(settings);
    }
  }, [settings]);

  const handleYearSelect = (yr: number) => {
    hasPickedYearRef.current = true;
    isEditingFeesRef.current = false;
    setSelectedYear(yr);
  };

  const handleGeneralSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.fundName.trim() || !form.subName.trim()) {
      onNotify('يرجى تعبئة اسم الصندوق والاسم الفرعي.', 'warning');
      return;
    }
    await onSaveSettings({
      ...form,
      fundName: form.fundName.trim(),
      subName: form.subName.trim(),
      currency: 'ر.س',
      city: form.city.trim(),
    });
  };

  const handleFeesSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !Number.isFinite(foundingFee) ||
      !Number.isFinite(monthlyFee) ||
      foundingFee < 0 ||
      monthlyFee < 0
    ) {
      onNotify('يرجى إدخال قيم صحيحة للرسوم (صفر فأكثر).', 'warning');
      return;
    }
    if (toHalalas(foundingFee) === 0 && toHalalas(monthlyFee) === 0) {
      onNotify('يجب أن تكون رسوم التأسيس أو الاشتراك الشهري أكبر من صفر.', 'warning');
      return;
    }
    if (!Number.isInteger(monthsCount) || monthsCount < 1 || monthsCount > 12) {
      onNotify('عدد الأشهر غير صحيح (يجب أن يكون بين 1 و 12).', 'warning');
      return;
    }
    const existingCfg = yearConfigs.find((y) => y.year === selectedYear);
    if (!existingCfg) {
      onNotify('السنة المالية المحددة غير موجودة.', 'warning');
      return;
    }

    const nextCfg: YearConfig = {
      ...existingCfg,
      year: selectedYear,
      foundingFee,
      monthlyFee,
      monthsCount,
    };

    const yearDues = dues.filter((d) => d.year === selectedYear);
    if (yearDues.length > 0 && onUpdateYearConfigSafe) {
      const impact = previewYearConfigImpact({
        currentConfig: existingCfg,
        nextConfig: nextCfg,
        yearDues,
      });
      setApplyToUnpaidDues(false);
      setFeeChangeReason('');
      setFeeChangeError('');
      setFeeImpactConfirm({ nextConfig: nextCfg, impact });
      return;
    }

    setIsSavingFees(true);
    try {
      if (onUpdateYearConfigSafe) {
        await onUpdateYearConfigSafe(nextCfg, { applyToUnpaidDues: false });
      } else {
        await onUpdateYearConfig(nextCfg);
      }
    } finally {
      setIsSavingFees(false);
    }
  };

  const handleConfirmSafeFeeUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feeImpactConfirm || !onUpdateYearConfigSafe || isSavingFees) return;
    if (applyToUnpaidDues && feeImpactConfirm.impact.unpaidDuesCount > 0 && !feeChangeReason.trim()) {
      setFeeChangeError('يرجى كتابة سبب تعديل الرسوم عند تطبيقه على المستحقات غير المسددة.');
      return;
    }

    setIsSavingFees(true);
    setFeeChangeError('');
    try {
      const res = await onUpdateYearConfigSafe(feeImpactConfirm.nextConfig, {
        applyToUnpaidDues,
        reason: feeChangeReason.trim(),
      });
      if (!res.ok) {
        setFeeChangeError(res.error ?? 'فشل حفظ تعديلات الرسوم.');
        return;
      }
      setFeeImpactConfirm(null);
    } finally {
      setIsSavingFees(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    if (!currentPass.trim()) {
      setPassError('يرجى إدخال كلمة المرور الحالية.');
      return;
    }
    if (newPass.trim().length < 8) {
      setPassError('يجب أن تكون كلمة المرور الجديدة 8 خانات على الأقل.');
      return;
    }
    if (newPass !== confirmPass) {
      setPassError('كلمة المرور الجديدة وتأكيدها غير متطابقين.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const result = await changePassword(currentPass, newPass);
      if (result.success) {
        setCurrentPass('');
        setNewPass('');
        setConfirmPass('');
        onNotify(result.message, 'success');
      } else {
        setPassError(result.message);
      }
    } catch {
      setPassError('حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  // Backup/Restore handlers
  const formatBytes = (bytes: number) => {
    if (bytes === 0) return '0 بايت';
    const k = 1024;
    const sizes = ['بايت', 'كـب', 'مـب', 'جـب'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setBackupError('');
    if (!backupPassword.trim()) {
      setBackupError('يرجى إدخال كلمة مرور للنسخة الاحتياطية.');
      return;
    }
    if (backupPassword !== backupConfirmPassword) {
      setBackupError('كلمة المرور وتأكيدها غير متطابقين.');
      return;
    }
    if (backupPassword.length < 8) {
      setBackupError('كلمة المرور يجب أن تكون 8 خانات على الأقل للأمان.');
      return;
    }

    setIsCreatingBackup(true);
    try {
      const { blob, filename, manifest } = await createEncryptedBackupFile(
        settings.fundName,
        'supervision-fund',
        backupPassword
      );

      // Trigger download
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setLastBackupInfo({
        date: new Date().toLocaleString('ar-SA'),
        size: formatBytes(blob.size),
        docs: manifest.totalDocuments,
      });

      setBackupPassword('');
      setBackupConfirmPassword('');
      onNotify(`تم إنشاء النسخة الاحتياطية بنجاح (${manifest.totalDocuments} مستند، ${formatBytes(blob.size)})`, 'success');
    } catch (error) {
      setBackupError(`فشل إنشاء النسخة: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`);
    } finally {
      setIsCreatingBackup(false);
    }
  };

  const handleRestoreFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setRestoreFile(file);
      setRestoreError('');
      setRestorePreview(null);
      setRestoreResult(null);
      setShowRestoreConfirm(false);
    }
  };

  const handleVerifyRestore = async () => {
    if (!restoreFile) {
      setRestoreError('يرجى اختيار ملف النسخة الاحتياطية.');
      return;
    }
    if (!restorePassword.trim()) {
      setRestoreError('يرجى إدخال كلمة مرور فك التشفير.');
      return;
    }

    setIsVerifyingRestore(true);
    setRestoreError('');
    try {
      const backup = await verifyAndDecryptBackup(restoreFile, restorePassword);
      
      // Get current data for preview
      const currentData: Record<string, any[]> = {};
      for (const col of BACKUP_COLLECTIONS) {
        try {
          switch (col) {
            case 'fund_settings':
              currentData[col] = [{ id: 'default', ...await firestoreService.getSettings() }];
              break;
            case 'groups':
              currentData[col] = await firestoreService.listGroups();
              break;
            case 'year_configs':
              currentData[col] = await firestoreService.listYearConfigs();
              break;
            case 'members':
              currentData[col] = await firestoreService.listMembers();
              break;
            case 'member_directory':
              currentData[col] = await firestoreService.listMemberDirectory();
              break;
            case 'system_users':
              currentData[col] = await firestoreService.listUsers();
              break;
            case 'member_subscriptions':
              currentData[col] = await firestoreService.listSubscriptions();
              break;
            case 'dues':
              currentData[col] = await firestoreService.listDues();
              break;
            case 'payments':
              currentData[col] = await firestoreService.listPayments();
              break;
            case 'cash_transactions':
              currentData[col] = await firestoreService.listCashTransactions();
              break;
            case 'financial_transactions':
              currentData[col] = await firestoreService.listFinancialTransactions();
              break;
            case 'qittat':
              currentData[col] = await firestoreService.listQittat();
              break;
            case 'marriage_aids':
              currentData[col] = await firestoreService.listMarriageAids();
              break;
            case 'expenses':
              currentData[col] = await firestoreService.listExpenses();
              break;
            case 'audit_logs':
              currentData[col] = await firestoreService.listAuditLogs({ limit: 10000 });
              break;
            case 'counters':
              const { doc, getDoc } = await import('firebase/firestore');
              const { db } = await import('../config/firebase');
              const counterSnap = await getDoc(doc(db, 'counters', 'members_serial'));
              if (counterSnap.exists()) {
                currentData[col] = [{ id: 'members_serial', ...counterSnap.data() }];
              }
              break;
          }
        } catch (e) {
          currentData[col] = [];
        }
      }

      const preview = generateRestorePreview(backup, currentData, {
        mode: restoreMode,
        collections: selectedCollections.length > 0 ? selectedCollections : undefined,
      });
      setRestorePreview(preview);
      onNotify('تم التحقق من الملف بنجاح. راجع المعاينة أدناه.', 'success');
    } catch (error) {
      setRestoreError(`فشل التحقق: ${error instanceof Error ? error.message : 'كلمة مرور خاطئة أو ملف تالف'}`);
    } finally {
      setIsVerifyingRestore(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreFile || !restorePreview) return;
    if (restoreMode === 'full-snapshot' && !restorePreview.warnings.some(w => w.includes('كاملة'))) {
      setRestoreError('الاستعادة الكاملة تتطلب تأكيداً صريحاً.');
      return;
    }

    setIsRestoring(true);
    setRestoreError('');
    try {
      const backup = await verifyAndDecryptBackup(restoreFile, restorePassword);
      const result = await restoreBackup(backup, {
        mode: restoreMode,
        collections: selectedCollections.length > 0 ? selectedCollections : undefined,
        confirmFullSnapshot: restoreMode === 'full-snapshot',
      });
      setRestoreResult(result);
      if (result.success) {
        onNotify(`تمت الاستعادة بنجاح: ${result.restored} مضاف، ${result.updated} محدث، ${result.deleted} محذوف`, 'success');
        // Refresh data by navigating away and back (or we could emit an event)
      } else {
        onNotify(`فشلت الاستعادة: ${result.errors.join('، ')}`, 'warning');
      }
    } catch (error) {
      setRestoreError(`فشلت الاستعادة: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`);
    } finally {
      setIsRestoring(false);
      setShowRestoreConfirm(false);
    }
  };

  const toggleCollection = (col: BackupCollection) => {
    setSelectedCollections(prev => 
      prev.includes(col) ? prev.filter(c => c !== col) : [...prev, col]
    );
  };

  const toggleAllCollections = () => {
    if (selectedCollections.length === BACKUP_COLLECTIONS.length) {
      setSelectedCollections([]);
    } else {
      setSelectedCollections([...BACKUP_COLLECTIONS]);
    }
  };

  // Custom Permissions handlers
  const openCreateCustomPermModal = () => {
    setEditingCustomPerm(null);
    setCustomPermName('');
    setCustomPermKey('');
    setCustomPermDesc('');
    setCustomPermRoles([]);
    setCustomPermError('');
    setShowCustomPermModal(true);
  };

  const openEditCustomPermModal = (perm: CustomPermission) => {
    setEditingCustomPerm(perm);
    setCustomPermName(perm.name);
    setCustomPermKey(perm.key);
    setCustomPermDesc(perm.description);
    setCustomPermRoles(perm.availableForRoles);
    setCustomPermError('');
    setShowCustomPermModal(true);
  };

  const handleCustomPermSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomPermError('');
    
    if (!customPermName.trim()) {
      setCustomPermError('يرجى إدخال اسم الصلاحية.');
      return;
    }
    if (!customPermKey.trim()) {
      setCustomPermError('يرجى إدخال مفتاح الصلاحية (معرف فريد).');
      return;
    }
    if (!/^[a-z][a-z0-9_-]*$/.test(customPermKey)) {
      setCustomPermError('مفتاح الصلاحية يجب أن يحتوي على حروف صغيرة وأرقام وشرطات فقط، ويبدأ بحرف.');
      return;
    }
    if (customPermRoles.length === 0) {
      setCustomPermError('يرجى اختيار دور واحد على الأقل.');
      return;
    }
    if (!customPermDesc.trim()) {
      setCustomPermError('يرجى إدخال وصف للصلاحية.');
      return;
    }

    // Check for duplicate key
    const existingPerm = customPermissions.find(p => 
      p.key === customPermKey && p.id !== editingCustomPerm?.id
    );
    if (existingPerm) {
      setCustomPermError('مفتاح الصلاحية مستخدم بالفعل.');
      return;
    }

    // Check against system permissions
    const systemKeys = SYSTEM_PERMISSIONS.map(p => p.key);
    if (systemKeys.includes(customPermKey as any)) {
      setCustomPermError('هذا المفتاح محجوز للصلاحيات النظامية.');
      return;
    }

    try {
      if (editingCustomPerm) {
        await customPermissionsService.update(editingCustomPerm.id, {
          name: customPermName.trim(),
          key: customPermKey.trim() as any,
          description: customPermDesc.trim(),
          availableForRoles: customPermRoles,
        });
        onNotify('تم تحديث الصلاحية المخصصة بنجاح', 'success');
      } else {
        await customPermissionsService.create({
          name: customPermName.trim(),
          key: customPermKey.trim() as any,
          description: customPermDesc.trim(),
          availableForRoles: customPermRoles,
          createdBy: authUser?.name ?? 'مدير النظام',
          isSystem: false,
        });
        onNotify('تم إنشاء الصلاحية المخصصة بنجاح', 'success');
      }
      setShowCustomPermModal(false);
      await loadCustomPermissions();
    } catch (error) {
      setCustomPermError('فشل حفظ الصلاحية: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'));
    }
  };

  const handleDeleteCustomPerm = async (permId: string) => {
    if (!window.confirm('هل أنت متأكد من حذف هذه الصلاحية المخصصة؟')) return;
    try {
      await customPermissionsService.delete(permId);
      onNotify('تم حذف الصلاحية المخصصة', 'success');
      await loadCustomPermissions();
    } catch (error) {
      onNotify('فشل حذف الصلاحية: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'), 'warning');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="إعدادات النظام"
        description="تخصيص معلومات صندوق الإشراف والسنوات المالية والرسوم وإدارة المستخدمين والواجهة."
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Fund Info */}
        <form
          onSubmit={handleGeneralSubmit}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#172B45]">بيانات الصندوق الأساسية</h3>
              <p className="text-xs text-[#5A687A]">البيانات التعريفية الظاهرة في التقارير والنظام</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">اسم الصندوق</label>
              <input
                type="text"
                required
                value={form.fundName}
                onChange={(e) => setForm({ ...form, fundName: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">الاسم الفرعي</label>
              <input
                type="text"
                required
                value={form.subName}
                onChange={(e) => setForm({ ...form, subName: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">العملة المعتمدة</label>
              <input
                type="text"
                value="ر.س"
                readOnly
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm bg-slate-50 text-slate-500 cursor-not-allowed"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">المدينة / المقر</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>حفظ معلومات الصندوق</span>
            </button>
          </div>
        </form>

        {/* 2. Financial Year & Fees Settings */}
        <form
          onSubmit={handleFeesSubmit}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
              <CalendarCog className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#172B45]">
                إعدادات السنة المالية والرسوم
              </h3>
              <p className="text-xs text-[#5A687A]">تعديل رسوم سنة محددة دون التأثير على غيرها</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#172B45] mb-1.5">السنة المالية</label>
            <select
              value={selectedYear}
              onChange={(e) => handleYearSelect(Number(e.target.value))}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:border-[#2878C8]"
            >
              {yearConfigs.map((y) => (
                <option key={y.year} value={String(y.year)}>
                  السنة المالية {y.year}
                </option>
              ))}
            </select>
          </div>

           <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                رسوم التأسيس السنوية (ر.س)
              </label>
              <input
                type="number"
                min={0}
                value={foundingFee}
                onChange={(e) => {
                  isEditingFeesRef.current = true;
                  setFoundingFee(Number(e.target.value) || 0);
                }}
                onBlur={() => { isEditingFeesRef.current = false; }}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                الاشتراك الشهري (ر.س)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={monthlyFee}
                onChange={(e) => {
                  isEditingFeesRef.current = true;
                  setMonthlyFee(Number(e.target.value) || 0);
                }}
                onBlur={() => { isEditingFeesRef.current = false; }}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                عدد الأشهر
              </label>
              <input
                type="number"
                min={1}
                max={12}
                value={monthsCount}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= 1 && val <= 12) {
                    isEditingFeesRef.current = true;
                    setMonthsCount(val);
                  }
                }}
                onBlur={() => { isEditingFeesRef.current = false; }}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#5A687A]">
              إجمالي الاشتراك السنوي للعضو في {selectedYear} ({monthsCount} شهراً):
            </span>
            <strong className="text-[#123B70] tabular-nums">
              {formatCurrency(
                (Number.isFinite(foundingFee) ? foundingFee : 0) +
                  (Number.isFinite(monthlyFee) ? monthlyFee : 0) *
                    monthsCount
              )}
            </strong>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isSavingFees}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSavingFees ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري الحفظ...</span>
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>تحديث رسوم السنة</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* 3. Account & Password Settings */}
        <form
          onSubmit={handlePasswordSubmit}
          className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4"
        >
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#172B45]">
                الحساب الشخصي وكلمة المرور
              </h3>
              <p className="text-xs text-[#5A687A]">
                الحساب الحالي: {currentUser.name} ({currentUser.role})
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                كلمة المرور الحالية
              </label>
              <input
                type="password"
                value={currentPass}
                onChange={(e) => {
                  setCurrentPass(e.target.value);
                  setPassError('');
                }}
                placeholder="••••••••"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  كلمة المرور الجديدة
                </label>
                <input
                  type="password"
                  value={newPass}
                  onChange={(e) => {
                    setNewPass(e.target.value);
                    setPassError('');
                  }}
                  placeholder="6 خانات فأكثر"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  تأكيد كلمة المرور
                </label>
                <input
                  type="password"
                  value={confirmPass}
                  onChange={(e) => {
                    setConfirmPass(e.target.value);
                    setPassError('');
                  }}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>
            </div>
          </div>

          {passError && (
            <div className="p-2.5 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{passError}</span>
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={isChangingPassword}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-[#123B70] hover:bg-[#0e2e58] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              {isChangingPassword ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>جاري التحديث...</span>
                </>
              ) : (
                <span>تغيير كلمة المرور</span>
              )}
            </button>
          </div>
        </form>

        {/* 4. Notifications, General UI & Management Links */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[#172B45]">
                  إعدادات الإشعارات والواجهة العامة
                </h3>
                <p className="text-xs text-[#5A687A]">تخصيص التنبيهات وتفضيلات العرض</p>
              </div>
            </div>

            <div className="space-y-2.5 text-sm">
              {[
                {
                  key: 'notifyOnPayment' as const,
                  label: 'إشعار عند تسجيل عملية سداد جديدة',
                },
                {
                  key: 'notifyOnOverdue' as const,
                  label: 'تنبيه شهري بالاشتراكات المتأخرة',
                },
                {
                  key: 'notifyOnMarriageAid' as const,
                  label: 'تنبيه عند استحقاق معونة زواج جديدة',
                },
                {
                  key: 'compactTables' as const,
                  label: 'عرض الجداول والمؤشرات بالوضع المضغوط',
                },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/70 cursor-pointer"
                >
                  <span className="text-xs sm:text-sm font-semibold text-[#172B45]">
                    {item.label}
                  </span>
                  <input
                    type="checkbox"
                    checked={form[item.key]}
                    onChange={(e) => {
                      const next = { ...form, [item.key]: e.target.checked };
                      setForm(next);
                      onSaveSettings(next);
                    }}
                    className="w-4 h-4 accent-[#2878C8]"
                  />
                </label>
              ))}
            </div>

            <div className="pt-2">
              <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                يوم التذكير الشهري (1-28)
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={form.monthlyReminderDay ?? 25}
                onChange={(e) => {
                  const next = { ...form, monthlyReminderDay: Number(e.target.value) || 25 };
                  setForm(next);
                  onSaveSettings(next);
                }}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-bold tabular-nums focus:outline-none focus:border-[#2878C8]"
              />
              <p className="text-xs text-[#5A687A] mt-1">
                يتم إرسال تذكيرات الاشتراكات والمتأخرات في هذا اليوم من كل شهر
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between gap-3 h-full">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FC] text-[#123B70] flex items-center justify-center shrink-0">
                  <Layers className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[#172B45] truncate">
                    المجموعات ({groups.length})
                  </div>
                  <div className="text-[11px] text-[#5A687A] truncate">تنظيم المجموعات</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('groups')}
                className="min-h-[44px] px-4 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold transition-colors shrink-0 cursor-pointer inline-flex items-center justify-center"
              >
                فتح
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center justify-between gap-3 h-full">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3FC] text-[#123B70] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-[#172B45] truncate">
                    المستخدمون ({users.length})
                  </div>
                  <div className="text-xs text-[#5A687A] truncate">إدارة الصلاحيات</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('users')}
                className="min-h-[44px] px-4 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold transition-colors shrink-0 cursor-pointer inline-flex items-center justify-center"
              >
                فتح
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Backup & Restore */}
      <div className="space-y-6">
        <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] text-[#B83838] flex items-center justify-center shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#172B45]">النسخ الاحتياطي واستعادة البيانات</h3>
            <p className="text-xs text-[#5A687A]">إنشاء نسخ احتياطية مشفرة واستعادتها بأمان</p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Create Backup */}
          <form onSubmit={handleCreateBackup} className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
                <Download className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#172B45]">إنشاء نسخة احتياطية جديدة</h4>
                <p className="text-xs text-[#5A687A]">تصدير جميع بيانات الصندوق كملف مشفر</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  كلمة مرور التشفير
                </label>
                <div className="relative">
                  <input
                    type={backupPasswordVisible ? 'text' : 'password'}
                    value={backupPassword}
                    onChange={(e) => setBackupPassword(e.target.value)}
                    onBlur={() => setBackupError('')}
                    placeholder="8 خانات على الأقل"
                    className="w-full h-11 pr-3.5 pl-12 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                  <button
                    type="button"
                    onClick={() => setBackupPasswordVisible(!backupPasswordVisible)}
                    aria-label={backupPasswordVisible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[#5A687A] hover:text-[#172B45] cursor-pointer"
                  >
                    {backupPasswordVisible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  تأكيد كلمة المرور
                </label>
                <input
                  type={backupPasswordVisible ? 'text' : 'password'}
                  value={backupConfirmPassword}
                  onChange={(e) => setBackupConfirmPassword(e.target.value)}
                  onBlur={() => setBackupError('')}
                  placeholder="أعد إدخال كلمة المرور"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                />
              </div>
              {backupError && (
                <div className="p-2.5 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{backupError}</span>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={isCreatingBackup}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                {isCreatingBackup ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الإنشاء...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>إنشاء وتنزيل النسخة الاحتياطية</span>
                  </>
                )}
              </button>
            </div>

            {lastBackupInfo && (
              <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#16A36A]/25 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#127C51] shrink-0" />
                  <span className="text-xs font-semibold text-[#127C51]">آخر نسخة احتياطية</span>
                </div>
                <div className="text-xs text-[#065F46] tabular-nums">
                  {lastBackupInfo.date} · {lastBackupInfo.size} · {lastBackupInfo.docs} مستند
                </div>
              </div>
            )}

            <p className="text-[11px] text-[#5A687A] text-center">
              <strong>تنبيه:</strong> احفظ كلمة المرور في مكان آمن. فقدانها يجعل استعادة النسخة مستحيلة.<br/>
              لا يتم تخزين كلمة المرور في الملف أو في النظام.
            </p>
          </form>

          {/* Restore Backup */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
              <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] text-[#DC5555] flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-[#172B45]">استعادة من نسخة احتياطية</h4>
                <p className="text-xs text-[#5A687A]">اختر ملفاً مشفراً واستعد البيانات</p>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  ملف النسخة الاحتياطية (.sfb)
                </label>
                <div className="relative">
                  <input
                    type="file"
                    accept=".sfb"
                    onChange={handleRestoreFileSelect}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  <div className="p-4 rounded-xl border-2 border-dashed border-slate-200 text-center hover:border-[#2878C8] transition-colors">
                    <Upload className="w-8 h-8 text-[#5A687A] mx-auto mb-2" />
                    <p className="text-sm text-[#5A687A]">انقر أو اسحب الملف هنا</p>
                    <p className="text-xs text-[#5A687A]">{restoreFile ? restoreFile.name : 'ملفات .sfb فقط'}</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  كلمة مرور فك التشفير
                </label>
                <div className="relative">
                  <input
                    type={restorePasswordVisible ? 'text' : 'password'}
                    value={restorePassword}
                    onChange={(e) => setRestorePassword(e.target.value)}
                    onBlur={() => setRestoreError('')}
                    placeholder="كلمة مرور النسخة الاحتياطية"
                    className="w-full h-11 pr-3.5 pl-12 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#2878C8]"
                  />
                  <button
                    type="button"
                    onClick={() => setRestorePasswordVisible(!restorePasswordVisible)}
                    aria-label={restorePasswordVisible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    className="absolute left-1 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-[#5A687A] hover:text-[#172B45] cursor-pointer"
                  >
                    {restorePasswordVisible ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  وضع الاستعادة
                </label>
                <select
                  value={restoreMode}
                  onChange={(e) => setRestoreMode(e.target.value as RestoreOptions['mode'])}
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:border-[#2878C8]"
                >
                  <option value="missing-only">إضافة الناقصة فقط (آمن، افتراضي)</option>
                  <option value="update-existing">تحديث الموجودة وإضافة الناقصة</option>
                  <option value="full-snapshot">استعادة كاملة (تمسح البيانات الحالية)</option>
                </select>
                <p className="text-xs text-[#5A687A] mt-1 leading-relaxed">
                  {restoreMode === 'missing-only' && 'لا يتم تعديل أو حذف أي بيانات حالية. يتم إضافة المستندات المفقودة فقط.'}
                  {restoreMode === 'update-existing' && 'يتم تحديث المستندات الموجودة وفق النسخة، وإضافة الناقصة. البيانات الجديدة تبقى.'}
                  {restoreMode === 'full-snapshot' && 'خطير: يعيد البيانات تماماً كما في النسخة. يحذف المستندات الجديدة غير الموجودة في النسخة.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1.5">
                  المجموعات المستهدفة (اختياري)
                </label>
                <div className="max-h-40 overflow-y-auto p-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] space-y-1.5">
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedCollections.length === BACKUP_COLLECTIONS.length}
                      onChange={toggleAllCollections}
                      className="w-4 h-4 accent-[#2878C8]"
                    />
                    <span className="font-semibold text-[#172B45]">تحديد/إلغاء الكل ({BACKUP_COLLECTIONS.length})</span>
                  </label>
                  {BACKUP_COLLECTIONS.map(col => (
                    <label key={col} className="flex items-center gap-2 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedCollections.includes(col)}
                        onChange={() => toggleCollection(col)}
                        className="w-4 h-4 accent-[#2878C8]"
                      />
                      <span>{col}</span>
                    </label>
                  ))}
                </div>
                <p className="text-xs text-[#5A687A] mt-1">
                  {selectedCollections.length === 0 ? 'جميع المجموعات' : `${selectedCollections.length} مجموعة محددة`}
                </p>
              </div>

              {restoreError && (
                <div className="p-2.5 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{restoreError}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => { setRestoreFile(null); setRestorePreview(null); setRestoreResult(null); setRestoreError(''); setRestorePassword(''); }}
                disabled={isVerifyingRestore || isRestoring}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>مسح</span>
              </button>
              <button
                type="button"
                onClick={handleVerifyRestore}
                disabled={!restoreFile || isVerifyingRestore || isRestoring}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {isVerifyingRestore ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري التحقق...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>تحقق ومعاينة</span>
                  </>
                )}
              </button>
            </div>

            {/* Restore Preview */}
            {restorePreview && (
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-[#172B45]">معاينة الاستعادة</span>
                    <span className="text-xs text-[#5A687A] tabular-nums">{restorePreview.collections.filter(c => c.backupCount > 0).length} مجموعات</span>
                  </div>
                  <div className="grid grid-cols-1 min-[340px]:grid-cols-3 gap-2 text-center text-xs tabular-nums">
                    <div className="p-2 rounded-lg bg-[#16A36A]/10 border border-[#16A36A]/25">
                      <div className="font-bold text-[#127C51]">{restorePreview.totalToAdd}</div>
                      <div className="text-[#127C51]">لإضافة</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#E99A35]/14 border border-[#E99A35]/30">
                      <div className="font-bold text-[#A6630C]">{restorePreview.totalToUpdate}</div>
                      <div className="text-[#A6630C]">لتحديث</div>
                    </div>
                    <div className="p-2 rounded-lg bg-[#DC5555]/10 border border-[#DC5555]/25">
                      <div className="font-bold text-[#B83838]">{restorePreview.totalToDelete}</div>
                      <div className="text-[#B83838]">للحذف</div>
                    </div>
                  </div>
                  {restorePreview.warnings.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-[#B83838]">
                      {restorePreview.warnings.map((w, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          {w}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="max-h-60 overflow-y-auto p-3 rounded-xl border border-slate-200/80 space-y-2">
                  {restorePreview.collections.filter(c => c.backupCount > 0).map(col => (
                    <div key={col.name} className="p-2.5 rounded-lg bg-white border border-slate-100">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#172B45]">{col.name}</span>
                        <span className="text-[#5A687A] tabular-nums">{col.backupCount} في النسخة · {col.currentCount} حالي</span>
                      </div>
                      <div className="flex gap-3 mt-1 text-xs tabular-nums">
                        <span className="text-[#127C51]">+{col.toAdd}</span>
                        <span className="text-[#A6630C]">~{col.toUpdate}</span>
                        <span className="text-[#B83838]">-{col.toDelete}</span>
                      </div>
                      {col.conflicts.length > 0 && (
                        <div className="mt-1 text-[11px] text-[#A6630C]">
                          {col.conflicts.length} تعارض في الحقول
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>إلغاء</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRestoreConfirm(true)}
                    disabled={isRestoring}
                    className={`w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 rounded-xl font-semibold text-sm transition-colors cursor-pointer ${
                      restoreMode === 'full-snapshot'
                        ? 'bg-[#DC5555] hover:bg-[#B83838] text-white'
                        : 'bg-[#2878C8] hover:bg-[#123B70] text-white'
                    } disabled:opacity-50`}
                  >
                    {isRestoring ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>جاري الاستعادة...</span>
                      </>
                    ) : restoreMode === 'full-snapshot' ? (
                      <>
                        <Trash2 className="w-4 h-4" />
                        <span>تأكيد الاستعادة الكاملة</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>تنفيذ الاستعادة</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Restore Result */}
            {restoreResult && (
              <div className="space-y-3 pt-3 border-t border-slate-100">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center tabular-nums">
                  <div className={`p-3 rounded-xl ${restoreResult.restored > 0 ? 'bg-[#16A36A]/10 border border-[#16A36A]/25' : 'bg-slate-100'}`}>
                    <div className="text-2xl font-bold text-[#127C51]">{restoreResult.restored}</div>
                    <div className="text-xs text-[#127C51]">مضاف</div>
                  </div>
                  <div className={`p-3 rounded-xl ${restoreResult.updated > 0 ? 'bg-[#E99A35]/14 border border-[#E99A35]/30' : 'bg-slate-100'}`}>
                    <div className="text-2xl font-bold text-[#A6630C]">{restoreResult.updated}</div>
                    <div className="text-xs text-[#A6630C]">محدث</div>
                  </div>
                  <div className={`p-3 rounded-xl ${restoreResult.deleted > 0 ? 'bg-[#DC5555]/10 border border-[#DC5555]/25' : 'bg-slate-100'}`}>
                    <div className="text-2xl font-bold text-[#B83838]">{restoreResult.deleted}</div>
                    <div className="text-xs text-[#B83838]">محذوف</div>
                  </div>
                  <div className={`p-3 rounded-xl ${restoreResult.skipped > 0 ? 'bg-[#E99A35]/14 border border-[#E99A35]/30' : 'bg-slate-100'}`}>
                    <div className="text-2xl font-bold text-[#A6630C]">{restoreResult.skipped}</div>
                    <div className="text-xs text-[#A6630C]">متخطى</div>
                  </div>
                </div>
                {restoreResult.errors.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs">
                    <div className="font-semibold mb-1">أخطاء:</div>
                    <ul className="space-y-1">
                      {restoreResult.errors.map((e, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          {e}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {restoreResult.details.length > 0 && (
                  <div className="max-h-40 overflow-y-auto p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
                    <div className="text-xs font-semibold text-[#172B45] mb-2">التفاصيل:</div>
                    <ul className="space-y-1 text-xs text-[#5A687A]">
                      {restoreResult.details.slice(0, 50).map((d, i) => (
                        <li key={i} className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${d.startsWith('restored') ? 'bg-[#16A36A]' : d.startsWith('updated') ? 'bg-[#E99A35]' : d.startsWith('deleted') ? 'bg-[#DC5555]' : 'bg-slate-400'}`}></span>
                          <span>{d}</span>
                        </li>
                      ))}
                      {restoreResult.details.length > 50 && (
                        <li className="text-[#5A687A]">و {restoreResult.details.length - 50} عملية أخرى...</li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
</div>
        </div>

      {/* Custom Permissions Management */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FDF2F2] text-[#B83838] flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#172B45]">إدارة الصلاحيات المخصصة</h3>
              <p className="text-xs text-[#5A687A]">إنشاء صلاحيات جديدة وتخصيصها للأدوار المختلفة</p>
            </div>
          </div>
          <button
            type="button"
            onClick={openCreateCustomPermModal}
            className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة صلاحية مخصصة</span>
          </button>
        </div>

        {customPermsLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-[#2878C8]" />
          </div>
        ) : customPermissions.length === 0 ? (
          <div className="text-center py-8 text-[#5A687A]">
            <Shield className="w-10 h-10 mx-auto mb-2 text-slate-300" />
            <p className="text-sm font-semibold text-[#172B45]">لا توجد صلاحيات مخصصة</p>
            <p className="text-xs text-[#5A687A] mt-1">أنشئ صلاحية جديدة لتخصيص وصول المستخدمين</p>
          </div>
        ) : (
          <div className="space-y-3">
            {customPermissions.map((perm) => (
              <div key={perm.id} className="p-4 rounded-xl border border-slate-100 bg-white hover:bg-[#F8FAFC] transition-colors">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className="font-semibold text-[#172B45]">{perm.name}</span>
                      <span className="text-[11px] px-2 py-0.5 rounded-lg bg-[#EAF3FC] text-[#123B70] font-medium">
                        {perm.key}
                      </span>
                      {perm.isSystem && (
                        <span className="text-[11px] px-2 py-0.5 rounded-lg bg-[#FEF3C7] text-[#A6630C] font-medium">
                          نظامية
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#5A687A] mb-2 line-clamp-2">{perm.description}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {perm.availableForRoles.map(role => (
                        <span key={role} className="text-[11px] px-2 py-0.5 rounded-lg bg-[#EAF3FC] text-[#123B70] font-medium">
                          {role}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                    {!perm.isSystem && (
                      <button
                        type="button"
                        onClick={() => openEditCustomPermModal(perm)}
                        className="flex-1 sm:flex-initial min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs sm:text-sm font-semibold text-[#172B45] transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    )}
                    {!perm.isSystem && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomPerm(perm.id)}
                        className="flex-1 sm:flex-initial min-h-[44px] px-3 rounded-xl bg-[#FDF2F2] hover:bg-[#DC5555]/10 text-[#B83838] text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
        <h4 className="text-sm font-bold text-[#172B45] mb-3 flex items-center gap-2">
          <KeySquare className="w-4 h-4 text-[#2878C8]" />
          الصلاحيات النظامية (لا يمكن تعديلها أو حذفها)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {SYSTEM_PERMISSIONS.map((perm) => (
            <div key={perm.key} className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-100">
              <div className="flex items-center gap-2 mb-1">
                <span className="font-semibold text-[#172B45] text-sm">{perm.name}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-lg bg-[#EAF3FC] text-[#123B70] font-medium">
                  {perm.key}
                </span>
              </div>
              <p className="text-[11px] text-[#5A687A] mb-2">{perm.description}</p>
              <div className="flex flex-wrap gap-1">
                {perm.availableForRoles.map(role => (
                  <span key={role} className="text-[10px] px-1.5 py-0.5 rounded bg-[#EAF3FC] text-[#2878C8] font-medium">
                    {role}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      </div>

      {/* Safe Year Fee Impact Confirmation Modal */}
      <Modal
        isOpen={Boolean(feeImpactConfirm)}
        onClose={() => !isSavingFees && setFeeImpactConfirm(null)}
        title={`تأكيد تعديل رسوم السنة المالية ${feeImpactConfirm?.nextConfig.year ?? ''}`}
        subtitle="توجد مستحقات منشأة مسبقاً لهذه السنة — حماية تلقائية للمستحقات المسددة والجزئية"
        size="md"
      >
        {feeImpactConfirm && (
          <form onSubmit={handleConfirmSafeFeeUpdate} className="space-y-4 text-xs">
            {feeChangeError && (
              <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] font-semibold">
                {feeChangeError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
              <div>
                المحمية (مسددة / جزئية):{' '}
                <strong className="text-[#127C51] tabular-nums">
                  {feeImpactConfirm.impact.paidDuesCount + feeImpactConfirm.impact.partialDuesCount}
                </strong>
              </div>
              <div>
                غير مسددة بالكامل:{' '}
                <strong className="text-[#B83838] tabular-nums">
                  {feeImpactConfirm.impact.unpaidDuesCount}
                </strong>
              </div>
            </div>

            <div className="space-y-2">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="settingsFeeApplyScope"
                  checked={!applyToUnpaidDues}
                  onChange={() => setApplyToUnpaidDues(false)}
                  className="mt-0.5 accent-[#2878C8]"
                />
                <span>الاحتفاظ بجميع المستحقات القائمة كما هي (تطبيق التعديل مستقبلاً فقط).</span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="settingsFeeApplyScope"
                  checked={applyToUnpaidDues}
                  onChange={() => setApplyToUnpaidDues(true)}
                  className="mt-0.5 accent-[#2878C8]"
                />
                <span>
                  تحديث المستحقات <strong>غير المسددة فقط</strong> ({feeImpactConfirm.impact.unpaidDuesCount}) مع حفظ القيمة الأصلية وتوثيق السبب.
                </span>
              </label>
            </div>

            {applyToUnpaidDues && feeImpactConfirm.impact.unpaidDuesCount > 0 && (
              <div>
                <label className="block text-xs font-bold text-[#172B45] mb-1">
                  سبب التعديل (مطلوب)
                </label>
                <input
                  type="text"
                  required
                  value={feeChangeReason}
                  onChange={(e) => setFeeChangeReason(e.target.value)}
                  placeholder="مثال: اعتماد تعديل رسوم السنة من مجلس الصندوق"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#2878C8]"
                />
              </div>
            )}

            <div className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
              <button
                type="button"
                disabled={isSavingFees}
                onClick={() => setFeeImpactConfirm(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] cursor-pointer disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSavingFees}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSavingFees && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>تأكيد الحفظ</span>
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
