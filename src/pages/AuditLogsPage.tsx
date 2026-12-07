import React, { useMemo, useState } from 'react';
import {
  Search,
  Filter,
  Clock,
  User,
  Shield,
  Trash2,
  Edit,
  Plus,
  Eye,
  ArrowUpDown,
  Loader2,
  X,
} from 'lucide-react';
import { AuditLog, PageId, SystemUser } from '../types';
import { EmptyState, Modal, PageHeader, StatCard, StatusIndicator } from '../components/ui/SharedUI';
import { formatCurrency, getTodayIsoDate } from '../utils/formatters';

const ACTION_LABELS: Record<string, string> = {
  login: 'تسجيل دخول',
  login_failed: 'فشل تسجيل دخول',
  logout: 'تسجيل خروج',
  user_created: 'إنشاء مستخدم',
  user_updated: 'تحديث مستخدم',
  user_disabled: 'تعطيل مستخدم',
  user_enabled: 'تفعيل مستخدم',
  password_changed: 'تغيير كلمة مرور',
  group_created: 'إنشاء مجموعة',
  group_updated: 'تحديث مجموعة',
  group_archived: 'أرشفة مجموعة',
  group_restored: 'استعادة مجموعة',
  group_deleted: 'حذف مجموعة',
  group_leader_changed: 'تغيير رئيس المجموعة',
  member_created: 'إضافة عضو',
  member_updated: 'تحديث عضو',
  member_archived: 'أرشفة عضو',
  member_restored: 'تفعيل عضو',
  member_moved: 'نقل عضو',
  member_batch_moved: 'نقل جماعي للأعضاء',
  member_imported: 'استيراد أعضاء رسميين',
  year_config_added: 'إضافة سنة مالية',
  year_config_updated: 'تحديث سنة مالية',
  subscription_updated: 'تحديث اشتراك',
  payment_created: 'تسجيل سداد',
  payment_updated: 'تحديث سداد',
  payment_recorded_atomic: 'تسجيل سداد موحد',
  dues_created: 'إنشاء مستحقات',
  expense_created: 'إضافة مصروف',
  expense_updated: 'تحديث مصروف',
  qitta_created: 'إنشاء قطة',
  qitta_payment_recorded: 'تسجيل دفعة قطة',
  marriage_aid_created: 'تسجيل معونة زواج',
  marriage_aid_disburse: 'اعتماد صرف معونة',
  settings_updated: 'تحديث إعدادات الصندوق',
  custom_claims_synced: 'مزامنة الصلاحيات المخصصة',
  first_admin_bootstrap: 'تهيئة مدير أول',
};

export function AuditLogsPage({
  auditLogs,
  currentUser,
  onNavigate,
}: {
  auditLogs: AuditLog[];
  currentUser: SystemUser;
  onNavigate: (page: PageId) => void;
}) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [performedByFilter, setPerformedByFilter] = useState<string>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState(getTodayIsoDate());
  const [detailLog, setDetailLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((log) => {
      const matchSearch =
        !q ||
        log.action.toLowerCase().includes(q) ||
        log.performedByName.toLowerCase().includes(q) ||
        (log.targetEntityId?.toLowerCase().includes(q) ?? false) ||
        JSON.stringify(log.details).toLowerCase().includes(q);
      const matchAction = actionFilter === 'all' || log.action === actionFilter;
      const matchPerformedBy =
        performedByFilter === 'all' || log.performedByUid === performedByFilter;
      const matchFromDate = !fromDate || (log.timestamp && new Date(log.timestamp) >= new Date(fromDate));
      const matchToDate = !toDate || (log.timestamp && new Date(log.timestamp) <= new Date(toDate));
      return matchSearch && matchAction && matchPerformedBy && matchFromDate && matchToDate;
    });
  }, [auditLogs, search, actionFilter, performedByFilter, fromDate, toDate]);

  const totalLogs = auditLogs.length;
  const uniqueActors = new Set(auditLogs.map((l) => l.performedByUid)).size;
  const uniqueActions = new Set(auditLogs.map((l) => l.action)).size;
  const todayLogs = auditLogs.filter((l) => {
    if (!l.timestamp) return false;
    const today = new Date();
    const logDate = new Date(l.timestamp);
    return (
      logDate.getFullYear() === today.getFullYear() &&
      logDate.getMonth() === today.getMonth() &&
      logDate.getDate() === today.getDate()
    );
  }).length;

  const allActions = useMemo(
    () => [...new Set(auditLogs.map((l) => l.action))].sort(),
    [auditLogs]
  );
  const allActors = useMemo(
    () =>
      [...new Set(auditLogs.map((l) => l.performedByUid))].map((uid) => {
        const log = auditLogs.find((l) => l.performedByUid === uid);
        return { uid, name: log?.performedByName ?? 'غير معروف', role: log?.performedByRole ?? 'غير معروف' };
      }),
    [auditLogs]
  );

  const formatTimestamp = (ts: any): string => {
    if (!ts) return '—';
    const date = ts.toDate ? ts.toDate() : new Date(ts);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleString('ar-SA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  };

  const getActionLabel = (action: string): string => {
    return ACTION_LABELS[action] ?? action;
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="سجل التدقيق والعمليات"
        description="متابعة جميع العمليات الحساسة والتغييرات الإدارية في النظام مع تفاصيل المنفذ والوقت والكيان المتأثر."
        action={
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white border border-slate-200 hover:border-[#2878C8] text-[#172B45] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <span>تصدير التقرير</span>
          </button>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          title="إجمالي العمليات المسجلة"
          value={`${totalLogs.toLocaleString()} عملية`}
          subtitle="منذ بداية التشغيل"
          icon={Shield}
          accent="royal"
        />
        <StatCard
          title="المنفذون الفريدون"
          value={`${uniqueActors} مستخدم`}
          subtitle="قاموا بعمليات في السجل"
          icon={User}
          accent="blue"
        />
        <StatCard
          title="أنواع العمليات"
          value={`${uniqueActions} نوع`}
          subtitle="مصنفة ومفهرسة"
          icon={Filter}
          accent="green"
        />
        <StatCard
          title="عمليات اليوم"
          value={`${todayLogs} عملية`}
          subtitle={`تاريخ ${getTodayIsoDate()}`}
          icon={Clock}
          accent="amber"
        />
      </div>

      {/* Search & Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 no-print">
        <div className="relative sm:col-span-2">
          <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث في نوع العملية، اسم المنفذ، المعرف، أو التفاصيل..."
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
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
        >
          <option value="all">جميع أنواع العمليات</option>
          {allActions.map((action) => (
            <option key={action} value={action}>
              {getActionLabel(action)}
            </option>
          ))}
        </select>
        <select
          value={performedByFilter}
          onChange={(e) => setPerformedByFilter(e.target.value)}
          className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2878C8]"
        >
          <option value="all">جميع المنفذين</option>
          {allActors.map((actor) => (
            <option key={actor.uid} value={actor.uid}>
              {actor.name} ({actor.role})
            </option>
          ))}
        </select>
      </div>

      {/* Date Range Filters */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] grid grid-cols-1 sm:grid-cols-2 gap-3 no-print">
        <div>
          <label className="block text-[11px] font-bold text-[#5A687A] mb-1">من تاريخ</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-[#5A687A] mb-1">إلى تاريخ</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-slate-200 bg-[#F8FAFC] text-xs sm:text-sm tabular-nums focus:outline-none focus:border-[#2878C8]"
          />
        </div>
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_3px_rgba(18,59,112,0.04)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#5A687A]">
                <th className="py-3.5 px-4">الوقت</th>
                <th className="py-3.5 px-4">نوع العملية</th>
                <th className="py-3.5 px-4">المنفذ</th>
                <th className="py-3.5 px-4">الدور</th>
                <th className="py-3.5 px-4">الكيان المتأثر</th>
                <th className="py-3.5 px-4">المعرف</th>
                <th className="py-3.5 px-4">التفاصيل المختصرة</th>
                <th className="py-3.5 px-4 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6">
                    <EmptyState
                      icon={Shield}
                      title="لا توجد سجلات مطابقة"
                      description="جرّب تغيير معايير البحث أو النطاق الزمني."
                    />
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs tabular-nums">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#EAF3FC] text-[#123B70]">
                        {getActionLabel(log.action)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-semibold text-[#123B70]">{log.performedByName}</span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                      <StatusIndicator
                        label={log.performedByRole}
                        tone={
                          log.performedByRole === 'مدير الصندوق'
                            ? 'info'
                            : log.performedByRole === 'رئيس المجموعة'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A]">{log.targetEntityType ?? '—'}</td>
                    <td className="py-3.5 px-4 text-xs tabular-nums font-mono">{log.targetEntityId ?? '—'}</td>
                    <td className="py-3.5 px-4 text-xs text-[#5A687A] max-w-xs truncate">
                      {JSON.stringify(log.details).slice(0, 80)}{JSON.stringify(log.details).length > 80 ? '...' : ''}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailLog(log)}
                          title="عرض التفاصيل الكاملة"
                          aria-label="عرض التفاصيل الكاملة"
                          className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#2878C8] hover:bg-[#EAF3FC] transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {filteredLogs.length === 0 ? (
          <EmptyState
            icon={Shield}
            title="لا توجد سجلات مطابقة"
            description="جرّب تغيير معايير البحث أو النطاق الزمني."
          />
        ) : (
          filteredLogs.map((log) => (
            <div key={log.id} className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)] space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-[#EAF3FC] text-[#123B70]">
                      {getActionLabel(log.action)}
                    </span>
                    <span className="text-sm font-bold text-[#123B70] truncate block max-w-[200px]">
                      {log.performedByName}
                    </span>
                  </div>
                  <div className="text-xs text-[#5A687A] tabular-nums mt-1">{formatTimestamp(log.timestamp)}</div>
                </div>
                <StatusIndicator
                  label={log.performedByRole}
                  tone={
                    log.performedByRole === 'مدير الصندوق'
                      ? 'info'
                      : log.performedByRole === 'رئيس المجموعة'
                        ? 'warning'
                        : 'success'
                  }
                />
              </div>
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 text-xs p-2.5 rounded-xl bg-[#F8FAFC]">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[#5A687A] shrink-0">الكيان:</span>
                  <span className="font-semibold text-[#172B45] truncate">{log.targetEntityType ?? '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[#5A687A] shrink-0">المعرف:</span>
                  <span className="font-mono tabular-nums truncate">{log.targetEntityId ?? '—'}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailLog(log)}
                className="w-full min-h-[44px] rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
              >
                <Eye className="w-4 h-4" />
                <span>عرض التفاصيل</span>
              </button>
            </div>
          ))
        )}
      </div>

      {/* View Audit Log Detail Modal */}
      <Modal
        isOpen={Boolean(detailLog)}
        onClose={() => setDetailLog(null)}
        title="تفاصيل عملية التدقيق"
        subtitle={detailLog ? getActionLabel(detailLog.action) : undefined}
        size="lg"
      >
        {detailLog && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-xs">
              <div>
                <div className="text-[11px] text-[#5A687A] mb-0.5">نوع العملية</div>
                <div className="font-semibold text-[#123B70]">{getActionLabel(detailLog.action)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#5A687A] mb-0.5">الوقت</div>
                <div className="font-semibold text-[#172B45] tabular-nums">{formatTimestamp(detailLog.timestamp)}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#5A687A] mb-0.5">المنفذ</div>
                <div className="font-semibold text-[#172B45]">{detailLog.performedByName}</div>
              </div>
              <div>
                <div className="text-[11px] text-[#5A687A] mb-1">الدور</div>
                <StatusIndicator
                  label={detailLog.performedByRole}
                  tone={
                    detailLog.performedByRole === 'مدير الصندوق'
                      ? 'info'
                      : detailLog.performedByRole === 'رئيس المجموعة'
                        ? 'warning'
                        : 'success'
                  }
                />
              </div>
            </div>

            {detailLog.targetEntityType && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-xs">
                <div>
                  <div className="text-[11px] text-[#5A687A] mb-0.5">نوع الكيان المتأثر</div>
                  <div className="font-semibold text-[#172B45]">{detailLog.targetEntityType}</div>
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] text-[#5A687A] mb-0.5">معرف الكيان</div>
                  <div className="font-mono text-[#172B45] tabular-nums break-all">{detailLog.targetEntityId}</div>
                </div>
              </div>
            )}

            <div>
              <div className="text-xs font-bold text-[#172B45] mb-2">التفاصيل الكاملة</div>
              <pre className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-[11px] overflow-x-auto max-h-64 text-left" dir="ltr">
                {JSON.stringify(detailLog.details, null, 2)}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-xs font-bold cursor-pointer inline-flex items-center justify-center"
              >
                إغلاق
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}