import React, { useEffect, useState, useCallback } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  MinusCircle,
  X,
  AlertTriangle,
  Upload,
  FileText,
  XCircle,
  Loader2,
  Trash2,
  Bell,
  BellOff,
  Check,
  Mail,
  Shield,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  parseImportFile,
  getSheetNames,
  generateTemplateFile,
} from '../../services/memberImport';
import { Group } from '../../types';

export function Skeleton({ className = '' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse bg-slate-200/60 rounded-xl ${className}`}
      aria-hidden="true"
    />
  );
}

export function LogoMark({ size = 40, light = false }: { size?: number; light?: boolean }) {
  return (
    <div
      className={`flex items-center justify-center rounded-xl shrink-0 ${
        light
          ? 'bg-white/15 border border-white/20 text-white'
          : 'bg-gradient-to-br from-[#123B70] to-[#2878C8] text-white shadow-sm'
      }`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size * 0.58}
        height={size * 0.58}
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <path
          d="M16 3L27 7.5V15.5C27 22.3 22.3 27.6 16 29.5C9.7 27.6 5 22.3 5 15.5V7.5L16 3Z"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
        />
        <path
          d="M16 9V22M16 9C13.5 11.2 11.5 11.8 10 12M16 9C18.5 11.2 20.5 11.8 22 12M11.5 16.5H20.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

export type StatusTone = 'success' | 'danger' | 'warning' | 'neutral' | 'info';

export function StatusIndicator({
  label,
  tone,
}: {
  label: string;
  tone: StatusTone;
}) {
  const styles: Record<StatusTone, string> = {
    success: 'text-[#127C51] bg-[#16A36A]/10 border-[#16A36A]/20',
    danger: 'text-[#B83838] bg-[#DC5555]/10 border-[#DC5555]/20',
    warning: 'text-[#9E5F11] bg-[#E99A35]/15 border-[#E99A35]/25',
    neutral: 'text-[#4A5568] bg-[#F1F5F9] border-slate-200/80',
    info: 'text-[#123B70] bg-[#EAF3FC] border-[#2878C8]/20',
  };

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'danger'
        ? AlertCircle
        : tone === 'warning'
          ? Clock
          : tone === 'info'
            ? Info
            : MinusCircle;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 ${styles[tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'blue',
  onClick,
}: {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: 'blue' | 'royal' | 'green' | 'red' | 'amber';
  onClick?: () => void;
}) {
  const accentMap = {
    blue: 'bg-[#EAF3FC] text-[#2878C8]',
    royal: 'bg-[#123B70]/10 text-[#123B70]',
    green: 'bg-[#16A36A]/12 text-[#127C51]',
    red: 'bg-[#DC5555]/12 text-[#B83838]',
    amber: 'bg-[#E99A35]/15 text-[#9E5F11]',
  };

  const valueColorMap = {
    blue: 'text-[#172B45]',
    royal: 'text-[#123B70]',
    green: 'text-[#127C51]',
    red: 'text-[#B83838]',
    amber: 'text-[#9E5F11]',
  };

  const Tag = onClick ? 'button' : 'div';
  const interactiveClass = onClick
    ? 'cursor-pointer hover:border-[#2878C8]/60 hover:bg-[#FAFBFD] active:scale-[0.99] transition-all duration-150'
    : 'hover:border-slate-300/90 transition-colors duration-150';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-right h-full bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-[0_1px_3px_rgba(18,59,112,0.04)] ${interactiveClass} flex flex-col justify-between`}
    >
      <div className="flex items-start justify-between gap-3 w-full">
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-sm font-semibold text-[#4A5568] truncate">{title}</p>
          <p
            className={`mt-2 text-lg sm:text-2xl font-bold tracking-tight tabular-nums break-words font-display ${valueColorMap[accent]}`}
          >
            {value}
          </p>
          {subtitle && (
            <p className="mt-1.5 text-xs text-[#5A687A] line-clamp-2 leading-relaxed">{subtitle}</p>
          )}
        </div>
        <div
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${accentMap[accent]}`}
        >
          <Icon className="w-5 h-5" aria-hidden="true" />
        </div>
      </div>
    </Tag>
  );
}

export interface NotificationCenterProps {
  currentUser: any;
  onNavigate: (page: string) => void;
  onClose: () => void;
  onSelectMember?: (memberId: string) => void;
}

export function NotificationCenter({
  currentUser,
  onNavigate,
  onClose,
}: NotificationCenterProps) {
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const PAGE_SIZE = 20;

  const loadNotifications = useCallback(
    async (pageNum = 1, append = false) => {
      try {
        setLoading(true);
        const { firestoreService } = await import('../../services/firestore');
        const result = await firestoreService.listNotifications({
          recipientUserId: currentUser.uid,
          limit: PAGE_SIZE,
          unreadOnly: filter === 'unread',
        });

        if (append) {
          setNotifications((prev) => [...prev, ...result]);
        } else {
          setNotifications(result);
        }
        setHasMore(result.length === PAGE_SIZE);
        setPage(pageNum);
      } catch (error) {
        console.error('Error loading notifications:', error);
      } finally {
        setLoading(false);
      }
    },
    [currentUser.uid, filter]
  );

  const loadUnreadCount = useCallback(async () => {
    try {
      const { firestoreService } = await import('../../services/firestore');
      const count = await firestoreService.getUnreadNotificationCount(currentUser.uid);
      setUnreadCount(count);
    } catch (error) {
      console.error('Error loading unread count:', error);
    }
  }, [currentUser.uid]);

  useEffect(() => {
    loadNotifications(1, false);
    loadUnreadCount();
  }, [filter, loadNotifications, loadUnreadCount]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const handleMarkAsRead = async (notificationId: string) => {
    try {
      const { firestoreService } = await import('../../services/firestore');
      await firestoreService.markNotificationAsRead(notificationId, currentUser.uid);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? { ...n, read: true, readAt: new Date() } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      const { firestoreService } = await import('../../services/firestore');
      await firestoreService.markAllNotificationsAsRead(currentUser.uid);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true, readAt: new Date() })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Error marking all as read:', error);
    }
  };

  const handleDelete = async (notificationId: string) => {
    try {
      const { firestoreService } = await import('../../services/firestore');
      await firestoreService.deleteNotification(notificationId, currentUser.uid);
      setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
    } catch (error) {
      console.error('Error deleting notification:', error);
    }
  };

  const handleNotificationClick = (notification: any) => {
    if (!notification.read) {
      handleMarkAsRead(notification.id);
    }
    if (notification.actionUrl) {
      const pageMap: Record<string, string> = {
        payments: 'payments',
        expenses: 'expenses',
        qittat: 'qittat',
        marriage_aids: 'marriage-aid',
        members: 'members',
        groups: 'groups',
        overdue: 'overdue',
        subscriptions: 'subscriptions',
      };
      const targetPage = pageMap[notification.entityType] || notification.actionUrl;
      if (targetPage) {
        onNavigate(targetPage);
      }
    }
    onClose();
  };

  const getNotificationIcon = (type: string) => {
    const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
      payment: CheckCircle2,
      expense: AlertTriangle,
      qitta_created: Shield,
      qitta_payment: Shield,
      qitta_completed: CheckCircle2,
      marriage_aid_created: Mail,
      marriage_aid_due: Clock,
      marriage_aid_disbursed: CheckCircle2,
      member_created: Shield,
      member_archived: AlertCircle,
      member_restored: CheckCircle2,
      member_group_changed: Shield,
      group_created: Shield,
      group_leader_changed: Shield,
      overdue_reminder: AlertCircle,
      subscription_reminder: Clock,
      settings_changed: Shield,
    };
    return iconMap[type] || Bell;
  };

  const getNotificationColor = (type: string) => {
    const colorMap: Record<string, string> = {
      payment: 'text-[#127C51] bg-[#16A36A]/10',
      expense: 'text-[#B83838] bg-[#DC5555]/10',
      qitta_created: 'text-[#2878C8] bg-[#EAF3FC]',
      qitta_payment: 'text-[#2878C8] bg-[#EAF3FC]',
      qitta_completed: 'text-[#127C51] bg-[#16A36A]/10',
      marriage_aid_created: 'text-[#9E5F11] bg-[#E99A35]/15',
      marriage_aid_due: 'text-[#2878C8] bg-[#EAF3FC]',
      marriage_aid_disbursed: 'text-[#127C51] bg-[#16A36A]/10',
      member_created: 'text-[#2878C8] bg-[#EAF3FC]',
      member_archived: 'text-[#9E5F11] bg-[#E99A35]/15',
      member_restored: 'text-[#127C51] bg-[#16A36A]/10',
      member_group_changed: 'text-[#2878C8] bg-[#EAF3FC]',
      group_created: 'text-[#2878C8] bg-[#EAF3FC]',
      group_leader_changed: 'text-[#2878C8] bg-[#EAF3FC]',
      overdue_reminder: 'text-[#B83838] bg-[#DC5555]/10',
      subscription_reminder: 'text-[#2878C8] bg-[#EAF3FC]',
      settings_changed: 'text-[#4A5568] bg-[#F1F5F9]',
    };
    return colorMap[type] || 'text-[#4A5568] bg-[#F1F5F9]';
  };

  const formatTime = (date: Date | { toDate: () => Date }) => {
    const d = date instanceof Date ? date : date.toDate();
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'الآن';
    if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
    if (diffHours < 24) return `منذ ${diffHours} ساعة`;
    if (diffDays < 7) return `منذ ${diffDays} يوم`;
    return d.toLocaleDateString('ar-SA', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };

  const loadMore = () => {
    if (!loading && hasMore) {
      loadNotifications(page + 1, true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[#123B70]/45 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="مركز الإشعارات"
    >
      <div
        className="flex flex-col bg-white max-w-md w-full h-full rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100 bg-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-[#172B45] truncate">مركز الإشعارات</h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAsRead}
                className="min-h-[40px] px-3 rounded-xl bg-[#EAF3FC] hover:bg-[#2878C8] text-[#123B70] hover:text-white text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                <span>الكل كمقروء</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#4A5568] hover:text-[#172B45] hover:bg-slate-100 transition-colors cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-slate-100 bg-[#F8FAFC] shrink-0">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              filter === 'all'
                ? 'bg-[#2878C8] text-white'
                : 'bg-white text-[#4A5568] border border-slate-200/80 hover:bg-[#F1F5F9]'
            }`}
          >
            <span>جميع الإشعارات</span>
            {notifications.length > 0 && (
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md text-[10px] font-bold tabular-nums ${
                  filter === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#172B45]'
                }`}
              >
                {notifications.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`flex-1 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
              filter === 'unread'
                ? 'bg-[#DC5555] text-white'
                : 'bg-white text-[#4A5568] border border-slate-200/80 hover:bg-[#F1F5F9]'
            }`}
          >
            <span>غير المقروءة</span>
            {unreadCount > 0 && (
              <span
                className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md text-[10px] font-bold tabular-nums ${
                  filter === 'unread' ? 'bg-white/20 text-white' : 'bg-[#DC5555]/10 text-[#DC5555]'
                }`}
              >
                {unreadCount}
              </span>
            )}
          </button>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto">
          {loading && notifications.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="w-7 h-7 text-[#2878C8] animate-spin" />
            </div>
          ) : notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-center px-6">
              <div className="w-16 h-16 rounded-2xl bg-[#F5F7FA] flex items-center justify-center mb-4">
                <BellOff className="w-8 h-8 text-[#5A687A]" />
              </div>
              <h3 className="text-base font-bold text-[#172B45] mb-1">
                {filter === 'unread' ? 'لا توجد إشعارات غير مقروءة' : 'لا توجد إشعارات'}
              </h3>
              <p className="text-xs text-[#5A687A] leading-relaxed">
                {filter === 'unread'
                  ? 'جميع الإشعارات مقروءة'
                  : 'ستظهر الإشعارات هنا عند حدوث أحداث جديدة في الصندوق'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {notifications.map((notification) => {
                const Icon = getNotificationIcon(notification.type);
                const colorClass = getNotificationColor(notification.type);

                return (
                  <div
                    key={notification.id}
                    onClick={() => handleNotificationClick(notification)}
                    className={`w-full p-4 flex items-start gap-3 text-right hover:bg-[#F8FAFC] transition-colors cursor-pointer ${
                      !notification.read ? 'bg-[#EAF3FC]/55' : ''
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${colorClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h4
                          className={`text-sm font-bold leading-snug ${
                            !notification.read ? 'text-[#172B45]' : 'text-[#172B45]/80'
                          }`}
                        >
                          {notification.title}
                        </h4>
                        {!notification.read && (
                          <span className="w-2 h-2 rounded-full bg-[#2878C8] shrink-0 mt-1.5" />
                        )}
                      </div>
                      <p className="text-xs text-[#4A5568] mt-1 line-clamp-2 leading-relaxed">
                        {notification.description}
                      </p>
                      <div className="flex items-center gap-2.5 mt-2 text-[11px] text-[#5A687A]">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {formatTime(notification.createdAt)}
                        </span>
                        {notification.entityType && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#F1F5F9] text-[#4A5568]">
                            {notification.entityType}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(notification.id);
                        }}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5A687A] hover:text-[#DC5555] hover:bg-[#DC5555]/10 transition-colors cursor-pointer"
                        aria-label="حذف الإشعار"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      {!notification.read && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMarkAsRead(notification.id);
                          }}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#2878C8] hover:bg-[#EAF3FC] transition-colors cursor-pointer"
                          aria-label="تمييز كمقروء"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {hasMore && (
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loading}
                  className="w-full min-h-[48px] text-sm font-semibold text-[#2878C8] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                >
                  {loading ? (
                    <span className="flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      جاري التحميل...
                    </span>
                  ) : (
                    'تحميل المزيد'
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
      <div className="min-w-0">
        <h1 className="text-lg sm:text-2xl font-bold text-[#172B45] leading-snug font-display">
          {title}
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-[#4A5568] leading-relaxed">{description}</p>
      </div>
      {action && (
        <div className="w-full sm:w-auto shrink-0 flex flex-wrap items-center gap-2 sm:gap-2.5">
          {action}
        </div>
      )}
    </div>
  );
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  size = 'md',
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxW = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-5 sm:pt-[max(0.875rem,env(safe-area-inset-top))] sm:pb-[max(0.875rem,env(safe-area-inset-bottom))] bg-[#123B70]/50 backdrop-blur-[2px] animate-fade-in"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxW} max-h-[92dvh] sm:max-h-[90dvh] flex flex-col bg-white rounded-t-[24px] sm:rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden animate-fade-in-scale`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2.5 pb-0.5 bg-[#F8FAFC] shrink-0" aria-hidden="true">
          <div className="w-10 h-1 rounded-full bg-slate-300/90" />
        </div>
        <div className="flex items-start justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-100 bg-[#F8FAFC] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[15px] sm:text-lg font-bold text-[#172B45] leading-snug font-display">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] sm:text-xs text-[#4A5568] mt-0.5 leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] -ml-1 flex items-center justify-center rounded-xl text-[#4A5568] hover:text-[#172B45] hover:bg-slate-200/60 transition-colors shrink-0 cursor-pointer"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 overflow-y-auto overscroll-contain">
          {children}
        </div>
      </div>
    </div>
  );
}

export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'تأكيد',
  variant = 'danger',
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
}) {
  const iconTone =
    variant === 'warning'
      ? 'bg-[#E99A35]/15 text-[#9E5F11]'
      : variant === 'primary'
        ? 'bg-[#EAF3FC] text-[#2878C8]'
        : 'bg-[#DC5555]/10 text-[#B83838]';

  const btnTone =
    variant === 'warning'
      ? 'bg-[#C67B1B] hover:bg-[#a86613]'
      : variant === 'primary'
        ? 'bg-[#2878C8] hover:bg-[#123B70]'
        : 'bg-[#DC5555] hover:bg-[#c54646]';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}>
          <AlertTriangle className="w-5 h-5" />
        </div>
        <p className="text-sm text-[#172B45] leading-relaxed">{message}</p>
      </div>
      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="w-full sm:w-auto min-h-[44px] px-4 text-sm font-semibold text-[#172B45] bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={() => {
            onConfirm();
            onClose();
          }}
          className={`w-full sm:w-auto min-h-[44px] px-5 text-sm font-semibold text-white rounded-xl transition-colors cursor-pointer ${btnTone}`}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function ImportMembersModal({
  isOpen,
  onClose,
  onImport,
  result,
  groups,
}: {
  isOpen: boolean;
  onClose: () => void;
  onImport: (files: File[]) => Promise<void>;
  result: { imported: number; skipped: number; errors: string[]; details: string[] } | null;
  groups: Group[];
}) {
  const [step, setStep] = useState<'upload' | 'preview' | 'confirm' | 'result'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [previewData, setPreviewData] = useState<any[]>([]);
  const [validationResult, setValidationResult] = useState<{
    validCount: number;
    errorCount: number;
    duplicateCount: number;
    errors: any[];
    duplicates: any[];
    previewRows: any[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      resetModal();
    }
  }, [isOpen]);

  const resetModal = () => {
    setStep('upload');
    setSelectedFile(null);
    setSheetNames([]);
    setSelectedSheet('');
    setPreviewData([]);
    setValidationResult(null);
    setLoading(false);
    setError(null);
    setDragActive(false);
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files.length > 0) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = async (file: File) => {
    const validTypes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'text/csv',
      'application/csv',
    ];
    const validExts = ['.xlsx', '.xls', '.csv'];
    const ext = file.name.toLowerCase().substring(file.name.lastIndexOf('.'));

    if (!validTypes.includes(file.type) && !validExts.includes(ext)) {
      setError('نوع الملف غير مدعوم. يرجى اختيار ملف Excel (.xlsx, .xls) أو CSV');
      return;
    }

    setError(null);
    setLoading(true);
    setSelectedFile(file);

    try {
      const sheets = await getSheetNames(file);
      setSheetNames(sheets);
      setSelectedSheet(sheets[0]);
      await loadPreview(file, sheets[0]);
      setStep('preview');
    } catch (err) {
      setError('فشل قراءة الملف: ' + (err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const loadPreview = async (file: File, sheet: string) => {
    try {
      const rows = await parseImportFile(file, sheet);
      setPreviewData(rows);
    } catch (err) {
      setError('فشل تحميل المعاينة: ' + (err as Error).message);
    }
  };

  const handleSheetChange = async (sheet: string) => {
    if (!selectedFile) return;
    setSelectedSheet(sheet);
    setLoading(true);
    await loadPreview(selectedFile, sheet);
    setLoading(false);
  };

  const handleValidate = () => {
    if (!previewData.length) return;
    setStep('confirm');
  };

  const handleConfirmImport = async () => {
    if (!selectedFile) return;
    setStep('result');
    await onImport([selectedFile]);
    resetModal();
  };

  const downloadTemplate = () => {
    if (!groups.length) return;
    const blob = generateTemplateFile(groups);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'قالب_استيراد_الأعضاء.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  const renderUploadStep = () => (
    <div className="space-y-4">
      <div
        className={`relative p-6 rounded-2xl border-2 border-dashed transition-colors cursor-pointer ${
          dragActive ? 'border-[#2878C8] bg-[#EAF3FC]' : 'border-slate-200 hover:border-[#2878C8]'
        }`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-center text-center pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center mb-3">
            <Upload className="w-6 h-6" />
          </div>
          <p className="font-bold text-sm text-[#172B45] mb-1">اسحب وأفلت ملف Excel أو CSV هنا</p>
          <p className="text-xs text-[#4A5568]">أو انقر لاختيار الملف من جهازك</p>
        </div>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          aria-label="اختيار ملف الاستيراد"
        />
      </div>

      <div className="flex items-center justify-center pt-1">
        <button
          type="button"
          onClick={downloadTemplate}
          disabled={!groups.length}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-[#2878C8] hover:bg-[#EAF3FC] transition-colors cursor-pointer disabled:opacity-50"
        >
          <FileText className="w-4 h-4" />
          <span>تحميل قالب الاستيراد</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <p className="text-xs text-[#5A687A] text-center leading-relaxed">
        الأعمدة المطلوبة: الاسم، رقم الهوية، تاريخ الميلاد (YYYY-MM-DD)، المجموعة
        <br />
        الأعمدة الاختيارية: اسم المجموعة، حالة العضوية، تاريخ الانضمام
      </p>
    </div>
  );

  const renderPreviewStep = () => (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-5 h-5 text-[#2878C8] shrink-0" />
          <span className="font-semibold text-sm text-[#172B45] truncate">
            {selectedFile?.name}
          </span>
        </div>
        <select
          value={selectedSheet}
          onChange={(e) => handleSheetChange(e.target.value)}
          className="w-full sm:w-auto h-10 px-3 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm"
        >
          {sheetNames.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-8 h-8 animate-spin text-[#2878C8]" />
        </div>
      )}

      <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
        <table className="w-full text-right border-collapse text-sm min-w-[540px]">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-slate-200 text-xs font-bold text-[#4A5568] sticky top-0">
              <th className="py-2.5 px-3">#</th>
              <th className="py-2.5 px-3">الاسم</th>
              <th className="py-2.5 px-3">رقم الهوية</th>
              <th className="py-2.5 px-3">تاريخ الميلاد</th>
              <th className="py-2.5 px-3">المجموعة</th>
              <th className="py-2.5 px-3">الحالة</th>
              <th className="py-2.5 px-3">تاريخ الانضمام</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {previewData.slice(1, 11).map((row, idx) => (
              <tr key={idx} className="hover:bg-[#F8FAFC]">
                <td className="py-2 px-3 text-xs text-[#5A687A] tabular-nums">{idx + 1}</td>
                <td className="py-2 px-3 text-xs text-[#172B45]">{String(row.name || '').trim()}</td>
                <td className="py-2 px-3 text-xs tabular-nums">
                  {String(row.nationalId || '').trim()}
                </td>
                <td className="py-2 px-3 text-xs tabular-nums">
                  {String(row.birthDate || '').trim()}
                </td>
                <td className="py-2 px-3 text-xs">
                  {String(row.groupName || row.groupId || '').trim()}
                </td>
                <td className="py-2 px-3 text-xs">{String(row.memberStatus || 'نشط').trim()}</td>
                <td className="py-2 px-3 text-xs tabular-nums">
                  {String(row.joinDate || '').trim()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {previewData.length > 11 && (
        <p className="text-xs text-[#5A687A] text-center tabular-nums">
          و {previewData.length - 11} صفوف أخرى...
        </p>
      )}

      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
        <button
          type="button"
          onClick={() => {
            setStep('upload');
            setSelectedFile(null);
          }}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
          <span>تغيير الملف</span>
        </button>
        <button
          type="button"
          onClick={handleValidate}
          disabled={loading}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>التحقق والمتابعة</span>
        </button>
      </div>
    </div>
  );

  const renderConfirmStep = () => {
    if (!validationResult) return null;

    return (
      <div className="space-y-4">
        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-sm text-[#4A5568]">
          <p className="font-semibold text-[#172B45] mb-3">ملخص التحقق:</p>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2.5 text-center mb-3">
            <div className="p-3 rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/25">
              <div className="text-xl sm:text-2xl font-bold text-[#127C51] tabular-nums">
                {validationResult.validCount}
              </div>
              <div className="text-xs text-[#127C51]">صفوف صحيحة</div>
            </div>
            <div className="p-3 rounded-xl bg-[#E99A35]/15 border border-[#E99A35]/30">
              <div className="text-xl sm:text-2xl font-bold text-[#9E5F11] tabular-nums">
                {validationResult.duplicateCount}
              </div>
              <div className="text-xs text-[#9E5F11]">مكررين</div>
            </div>
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25">
              <div className="text-xl sm:text-2xl font-bold text-[#B83838] tabular-nums">
                {validationResult.errorCount}
              </div>
              <div className="text-xs text-[#B83838]">أخطاء</div>
            </div>
          </div>

          {validationResult.errors.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-semibold text-[#B83838] mb-1">الأخطاء:</p>
              <ul className="space-y-1 text-[11px] text-[#4A5568] max-h-40 overflow-y-auto">
                {validationResult.errors.slice(0, 10).map((err, idx) => (
                  <li key={idx} className="flex items-center gap-1.5">
                    <XCircle className="w-3 h-3 text-[#DC5555] shrink-0" />
                    <span>
                      صف {err.rowNumber}: {err.field} - {err.message}
                    </span>
                  </li>
                ))}
                {validationResult.errors.length > 10 && (
                  <li className="text-[#5A687A]">
                    و {validationResult.errors.length - 10} أخطاء أخرى...
                  </li>
                )}
              </ul>
            </div>
          )}

          {validationResult.duplicates.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-[#9E5F11] mb-1">المكررين:</p>
              <ul className="space-y-1 text-[11px] text-[#4A5568] max-h-40 overflow-y-auto">
                {validationResult.duplicates.slice(0, 10).map((dup, idx) => (
                  <li key={idx} className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3 h-3 text-[#C67B1B] shrink-0" />
                    <span>
                      صف {dup.rowNumber}: {dup.memberName} (مكرر في{' '}
                      {dup.existingIn === 'database' ? 'قاعدة البيانات' : 'الملف'})
                    </span>
                  </li>
                ))}
                {validationResult.duplicates.length > 10 && (
                  <li className="text-[#5A687A]">
                    و {validationResult.duplicates.length - 10} مكررين آخرين...
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={() => setStep('preview')}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-semibold text-[#172B45] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>رجوع</span>
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={validationResult.validCount === 0 || loading}
            className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>تأكيد الاستيراد</span>
          </button>
        </div>
      </div>
    );
  };

  const renderResultStep = () => (
    <div className="space-y-4">
      {result && (
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2.5 text-center">
            <div className="p-3 rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/25">
              <div className="text-xl sm:text-2xl font-bold text-[#127C51] tabular-nums">
                {result.imported}
              </div>
              <div className="text-xs text-[#127C51]">تم الاستيراد</div>
            </div>
            <div className="p-3 rounded-xl bg-[#E99A35]/15 border border-[#E99A35]/30">
              <div className="text-xl sm:text-2xl font-bold text-[#9E5F11] tabular-nums">
                {result.skipped}
              </div>
              <div className="text-xs text-[#9E5F11]">مكررين</div>
            </div>
            <div className="p-3 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25">
              <div className="text-xl sm:text-2xl font-bold text-[#B83838] tabular-nums">
                {result.errors.length}
              </div>
              <div className="text-xs text-[#B83838]">أخطاء</div>
            </div>
          </div>

          {result.details.length > 0 && (
            <div className="max-h-60 overflow-y-auto p-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80">
              <p className="text-xs font-semibold text-[#172B45] mb-2">التفاصيل:</p>
              <ul className="space-y-1 text-[11px] text-[#4A5568]">
                {result.details.map((detail, idx) => (
                  <li key={idx} className="flex items-center gap-1.5">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        detail.startsWith('تم الاستيراد') ? 'bg-[#16A36A]' : 'bg-[#E99A35]'
                      }`}
                    />
                    <span>{detail}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onClose}
          className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>إغلاق</span>
        </button>
      </div>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="استيراد الأعضاء من ملف"
      subtitle="رفع ملف Excel أو CSV يحتوي على بيانات الأعضاء الرسمية"
      size="lg"
    >
      <div className="space-y-4">
        {step === 'upload' && renderUploadStep()}
        {step === 'preview' && renderPreviewStep()}
        {step === 'confirm' && renderConfirmStep()}
        {step === 'result' && renderResultStep()}
      </div>
    </Modal>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/85 py-10 px-5 text-center shadow-[0_1px_3px_rgba(18,59,112,0.03)]">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-[#EAF3FC] text-[#2878C8] flex items-center justify-center">
        <Icon className="w-7 h-7" aria-hidden="true" />
      </div>
      <h3 className="mt-4 text-base font-bold text-[#172B45]">{title}</h3>
      <p className="mt-1.5 text-sm text-[#4A5568] max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function ToastBanner({
  toast,
  onDismiss,
}: {
  toast: { id: number; message: string; type: 'success' | 'info' | 'warning' } | null;
  onDismiss: () => void;
}) {
  if (!toast) return null;

  const styleConfig =
    toast.type === 'warning'
      ? {
          container: 'bg-[#172B45] border-[#E99A35]/60',
          icon: AlertTriangle,
          iconColor: 'text-[#FBBF24]',
        }
      : toast.type === 'success'
        ? {
            container: 'bg-[#127C51] border-[#16A36A]',
            icon: CheckCircle2,
            iconColor: 'text-white',
          }
        : {
            container: 'bg-[#123B70] border-[#2878C8]',
            icon: Info,
            iconColor: 'text-[#93C5FD]',
          };

  const ToastIcon = styleConfig.icon;

  return (
    <div
      className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] lg:bottom-6 left-3 right-3 sm:left-6 sm:right-auto z-50 max-w-md no-print animate-slide-up"
      role="status"
      aria-live="polite"
    >
      <div
        className={`flex items-center justify-between gap-3 px-4 py-3 rounded-2xl text-white shadow-xl border ${styleConfig.container}`}
      >
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-medium min-w-0">
          <ToastIcon className={`w-4 h-4 shrink-0 ${styleConfig.iconColor}`} aria-hidden="true" />
          <span className="leading-snug">{toast.message}</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="text-white/80 hover:text-white min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
          aria-label="إغلاق الإشعار"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * NetworkErrorOverlay - Shows a full-screen overlay with blur background
 * when network connectivity is lost.
 */
export function NetworkErrorOverlay({
  isVisible,
  onRetry,
}: {
  isVisible: boolean;
  onRetry: () => void;
}) {
  if (!isVisible) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] bg-[#123B70]/55 backdrop-blur-sm animate-fade-in"
      role="alert"
      aria-live="assertive"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 p-6 text-center animate-fade-in-scale">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#DC5555]/10 flex items-center justify-center">
          <AlertCircle className="w-8 h-8 text-[#DC5555]" />
        </div>
        <h2 className="text-lg font-bold text-[#172B45] mb-2">انقطع الاتصال بالخادم</h2>
        <p className="text-sm text-[#4A5568] mb-6 leading-relaxed">
          يتعذر الوصول إلى الخادم حالياً. يرجى التحقق من اتصالك بالإنترنت والمحاولة مرة أخرى.
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="w-full min-h-[48px] rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm sm:text-base font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
        >
          <RefreshCw className="w-4 h-4" />
          <span>إعادة المحاولة</span>
        </button>
        <p className="mt-4 text-xs text-[#5A687A]">
          ستتم إعادة المحاولة تلقائياً عند استعادة الاتصال
        </p>
      </div>
    </div>
  );
}