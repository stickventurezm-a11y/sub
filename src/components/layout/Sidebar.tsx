import React from 'react';
import {
  LayoutDashboard,
  Users,
  Layers,
  CalendarCheck,
  ReceiptText,
  AlertOctagon,
  Coins,
  HeartHandshake,
  Wallet,
  FileBarChart2,
  Settings,
  LogOut,
  X,
  Shield,
  BookOpen,
  UserCheck,
} from 'lucide-react';
import { PageId } from '../../types';
import { LogoMark } from '../ui/SharedUI';

export interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'members', label: 'الأعضاء', icon: Users },
  { id: 'groups', label: 'المجموعات', icon: Layers },
  { id: 'subscriptions', label: 'الاشتراكات', icon: CalendarCheck },
  { id: 'payments', label: 'سجل السداد', icon: ReceiptText },
  { id: 'overdue', label: 'المتأخرات', icon: AlertOctagon },
  { id: 'qittat', label: 'القطات', icon: Coins },
  { id: 'marriage-aid', label: 'معونة الزواج', icon: HeartHandshake },
  { id: 'expenses', label: 'مصروفات الصندوق', icon: Wallet },
  { id: 'cash-transactions', label: 'دفتر الحركات النقدية', icon: BookOpen },
  { id: 'reports', label: 'التقارير والكشوفات', icon: FileBarChart2 },
  { id: 'users', label: 'المستخدمون والصلاحيات', icon: UserCheck },
  { id: 'audit-logs', label: 'سجل التدقيق', icon: Shield },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
];

export function Sidebar({
  activePage,
  allowedPages,
  onNavigate,
  onLogout,
  userName,
  userRole,
  mobileOpen,
  onCloseMobile,
  overdueCount,
}: {
  activePage: PageId;
  allowedPages: PageId[];
  onNavigate: (page: PageId) => void;
  onLogout: () => void;
  userName: string;
  userRole: string;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  overdueCount: number;
}) {
  const handleSelect = (id: PageId) => {
    onNavigate(id);
    onCloseMobile();
  };

  const visibleItems = NAV_ITEMS.filter((item) => allowedPages.includes(item.id));

  const sidebarContent = (
    <div className="h-full flex flex-col bg-[#123B70] text-white select-none lg:pt-[env(safe-area-inset-top)] lg:pb-[env(safe-area-inset-bottom)]">
      {/* Brand Header */}
      <div className="px-4 py-4 sm:px-5 sm:py-5 flex items-center justify-between gap-2 border-b border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <LogoMark size={40} light />
          <div className="min-w-0">
            <div className="text-base font-bold leading-tight truncate font-display">صندوق الإشراف</div>
            <div className="text-xs text-[#B8D2F0] mt-0.5 truncate">ذوي محسن</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-white/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="إغلاق القائمة"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto sidebar-scroll px-3 py-3.5 space-y-1" aria-label="القائمة الرئيسية">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[44px] flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 cursor-pointer text-right ${
                isActive
                  ? 'bg-[#2878C8] text-white shadow-sm'
                  : 'text-[#DCE9F8] hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    isActive ? 'text-white' : 'text-[#9EC4EE]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </div>
              {item.id === 'overdue' && overdueCount > 0 && (
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-md tabular-nums shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-[#DC5555] text-white'
                  }`}
                >
                  {overdueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom User & Logout */}
      <div className="p-3.5 border-t border-white/10 bg-[#0E2F5A]/80">
        <div className="flex items-center gap-3 px-2 py-1.5">
          <div className="w-9 h-9 rounded-xl bg-[#2878C8] text-white font-bold text-sm flex items-center justify-center shrink-0">
            {userName.slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-white truncate">{userName}</div>
            <div className="text-[11px] text-[#B8D2F0] truncate">{userRole}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="mt-2.5 w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-[#E8F1FC] bg-white/10 hover:bg-[#DC5555] hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        data-testid="desktop-sidebar"
        className="hidden lg:block fixed top-0 right-0 bottom-0 w-64 z-30 border-l border-[#123B70] no-print"
      >
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex no-print animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="قائمة التنقل"
        >
          <div
            className="fixed inset-0 bg-[#123B70]/55 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <div className="relative w-[300px] max-w-[88vw] h-full p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] z-10">
            <div className="h-full rounded-2xl overflow-hidden shadow-2xl border border-white/15">
              {sidebarContent}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
