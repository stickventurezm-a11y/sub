import React from 'react';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  ReceiptText,
  Coins,
  Menu,
  BookOpen,
  AlertOctagon,
  HeartHandshake,
  Wallet,
  FileBarChart2,
  Shield,
  Settings,
  Layers,
  UserCheck,
} from 'lucide-react';
import { PageId } from '../../types';

const ALL_NAV_ITEMS: { id: PageId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'الرئيسية', icon: LayoutDashboard },
  { id: 'members', label: 'الأعضاء', icon: Users },
  { id: 'groups', label: 'المجموعات', icon: Layers },
  { id: 'subscriptions', label: 'الاشتراكات', icon: CalendarCheck },
  { id: 'payments', label: 'السداد', icon: ReceiptText },
  { id: 'overdue', label: 'المتأخرات', icon: AlertOctagon },
  { id: 'qittat', label: 'القطات', icon: Coins },
  { id: 'marriage-aid', label: 'معونة الزواج', icon: HeartHandshake },
  { id: 'expenses', label: 'المصروفات', icon: Wallet },
  { id: 'reports', label: 'التقارير', icon: FileBarChart2 },
  { id: 'users', label: 'المستخدمون', icon: UserCheck },
  { id: 'audit-logs', label: 'التدقيق', icon: Shield },
  { id: 'settings', label: 'الإعدادات', icon: Settings },
  { id: 'cash-transactions', label: 'الحركات', icon: BookOpen },
];

export function MobileBottomNav({
  activePage,
  allowedPages,
  onNavigate,
  onOpenMenu,
}: {
  activePage: PageId;
  allowedPages: PageId[];
  onNavigate: (page: PageId) => void;
  onOpenMenu: () => void;
}) {
  const items = ALL_NAV_ITEMS.filter((c) => allowedPages.includes(c.id));

  const displayItems =
    items.length > 0
      ? items.slice(0, 4)
      : [{ id: 'dashboard' as PageId, label: 'الرئيسية', icon: LayoutDashboard }];

  return (
    <nav
      data-testid="mobile-bottom-nav"
      className="lg:hidden fixed bottom-[max(0.625rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] right-[max(0.75rem,env(safe-area-inset-right))] z-40 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200/90 shadow-[0_8px_28px_rgba(18,59,112,0.12)] landscape-compact-nav no-print"
      aria-label="التنقل السريع"
    >
      <div className="flex items-stretch justify-around px-1.5 py-1.5 gap-1" role="tablist">
        {displayItems.map((item) => {
          const Icon = item.icon;
          const active = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              aria-label={item.label}
              onClick={() => onNavigate(item.id)}
              className={`relative flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl transition-colors cursor-pointer ${
                active
                  ? 'text-[#123B70] bg-[#EAF3FC]'
                  : 'text-[#5A687A] hover:bg-[#F5F7FA] hover:text-[#172B45]'
              }`}
            >
              {active && (
                <span className="absolute top-0.5 inset-x-3 h-0.5 rounded-full bg-[#2878C8]" aria-hidden="true" />
              )}
              <Icon className={`w-[19px] h-[19px] shrink-0 ${active ? 'text-[#2878C8]' : ''}`} />
              <span className={`text-[10px] truncate max-w-full leading-tight ${active ? 'font-bold' : 'font-semibold'}`}>
                {item.label}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={false}
          aria-label="القائمة الكاملة"
          onClick={onOpenMenu}
          className="flex-1 min-w-0 min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 py-1 rounded-xl text-[#5A687A] hover:bg-[#F5F7FA] hover:text-[#172B45] transition-colors cursor-pointer"
        >
          <Menu className="w-[19px] h-[19px] shrink-0" />
          <span className="text-[10px] font-semibold leading-tight">القائمة</span>
        </button>
      </div>
    </nav>
  );
}
