import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  Settings,
  UserCheck,
  Calendar,
  X,
} from 'lucide-react';
import { Member, PageId, PaymentRecord, SystemUser, MarriageAid } from '../../types';
import { NAV_ITEMS } from './Sidebar';
import { getTodayArabicDate } from '../../utils/formatters';
import { NotificationCenter } from '../ui/SharedUI';
import { firestoreService } from '../../services/firestore';
import { getDefaultLandingPage } from '../../services/rbac';

export function Topbar({
  activePage,
  subBreadcrumb,
  onOpenMobileMenu,
  onNavigate,
  onSelectMember,
  onLogout,
  members,
  payments: _payments,
  marriageAids: _marriageAids,
  currentUser,
}: {
  activePage: PageId;
  subBreadcrumb?: string;
  onOpenMobileMenu: () => void;
  onNavigate: (page: PageId) => void;
  onSelectMember: (memberId: string) => void;
  onLogout: () => void;
  members: Member[];
  payments: PaymentRecord[];
  marriageAids: MarriageAid[];
  currentUser: SystemUser;
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const notifRef = useRef<HTMLDivElement>(null);
  const userRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const mobileSearchRef = useRef<HTMLDivElement>(null);

  const loadUnreadCount = useCallback(async () => {
    try {
      const count = await firestoreService.getUnreadNotificationCount(currentUser.id);
      setUnreadCount(count);
    } catch (error) {
      console.error('Error loading unread count:', error);
    }
  }, [currentUser.id]);

  useEffect(() => {
    loadUnreadCount();
    const interval = setInterval(loadUnreadCount, 30000);
    return () => clearInterval(interval);
  }, [loadUnreadCount]);

  useEffect(() => {
    const handleClickOutside = (e: Event) => {
      const target = e.target as Node;
      if (userRef.current && !userRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(target)) {
        setSearchFocused(false);
      }
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(target)) {
        setMobileSearchOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setSearchFocused(false);
        setMobileSearchOpen(false);
        setNotifCenterOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, []);

  const currentNav = NAV_ITEMS.find((i) => i.id === activePage);
  const pageTitle = currentNav?.label ?? 'الرئيسية';

  const trimmed = searchQuery.trim();
  const visibleMembers =
    currentUser.role === 'رئيس المجموعة'
      ? currentUser.groupId
        ? members.filter((m) => m.groupId === currentUser.groupId)
        : []
      : currentUser.role === 'مسؤول القطات'
        ? []
        : members;

  const matchedMembers = trimmed
    ? visibleMembers
        .filter(
          (m) =>
            m.name.includes(trimmed) ||
            m.nationalId.includes(trimmed) ||
            m.groupName.includes(trimmed)
        )
        .slice(0, 5)
    : [];

  const matchedPages = trimmed
    ? NAV_ITEMS.filter(
        (n) => currentUser.permissions.includes(n.id) && n.label.includes(trimmed)
      ).slice(0, 3)
    : [];

  const renderSearchResults = (onDone: () => void) => (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xl p-2 z-40">
      {matchedMembers.length === 0 && matchedPages.length === 0 ? (
        <div className="py-4 text-center text-xs text-[#4A5568]">
          لا توجد نتائج مطابقة للبحث "{trimmed}"
        </div>
      ) : (
        <div className="space-y-1">
          {matchedMembers.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onSelectMember(m.id);
                setSearchQuery('');
                onDone();
              }}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-right hover:bg-[#EAF3FC] transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#172B45] truncate">{m.name}</div>
                <div className="text-[11px] text-[#4A5568] truncate">
                  {m.groupName} · <span className="tabular-nums">{m.nationalId}</span>
                </div>
              </div>
              <span className="text-[11px] font-semibold text-[#2878C8] shrink-0">ملف العضو</span>
            </button>
          ))}
          {matchedPages.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onNavigate(p.id);
                setSearchQuery('');
                onDone();
              }}
              className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-right hover:bg-[#EAF3FC] transition-colors cursor-pointer"
            >
              <span className="text-xs font-semibold text-[#172B45] truncate">{p.label}</span>
              <span className="text-[11px] text-[#4A5568] shrink-0">انتقال للصفحة</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <>
      {notifCenterOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <NotificationCenter
            currentUser={{ uid: currentUser.id, ...currentUser }}
            onNavigate={(page) => onNavigate(page as PageId)}
            onClose={() => {
              setNotifCenterOpen(false);
              loadUnreadCount();
            }}
            onSelectMember={onSelectMember}
          />,
          document.body
        )}

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200/80 pt-[env(safe-area-inset-top)] px-safe landscape-compact-header no-print">
        <div className="px-3.5 sm:px-6 h-[56px] lg:h-[68px] flex items-center justify-between gap-2 sm:gap-3">
          {/* Right zone: Mobile trigger + Page title & Breadcrumb */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#172B45] hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              aria-label="فتح القائمة الجانبية"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="text-sm sm:text-base font-bold text-[#172B45] truncate font-display">
                {subBreadcrumb ? subBreadcrumb : pageTitle}
              </div>
              <div className="hidden sm:flex items-center gap-1.5 text-xs text-[#5A687A]">
                <button
                  type="button"
                  onClick={() => onNavigate(getDefaultLandingPage(currentUser))}
                  className="hover:text-[#2878C8] transition-colors cursor-pointer"
                >
                  صندوق الإشراف
                </button>
                <span>/</span>
                <span className={subBreadcrumb ? '' : 'text-[#172B45] font-medium'}>
                  {pageTitle}
                </span>
                {subBreadcrumb && (
                  <>
                    <span>/</span>
                    <span className="text-[#172B45] font-medium truncate max-w-[180px]">
                      {subBreadcrumb}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Center zone: Global Search (Desktop/Tablet) - Hidden for Qitta Manager */}
          {currentUser.role !== 'مسؤول القطات' ? (
            <div ref={searchRef} className="hidden md:block relative flex-1 max-w-sm mx-4">
              <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="ابحث عن عضو، رقم هوية، أو صفحة..."
                className="w-full h-11 pr-10 pl-11 rounded-xl border border-slate-200 bg-[#F5F7FA] text-xs sm:text-sm text-[#172B45] placeholder:text-[#5A687A] focus:bg-white focus:outline-none focus:border-[#2878C8] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5A687A] hover:text-[#172B45] cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-4 h-4" />
                </button>
              )}

              {searchFocused && trimmed.length > 0 && (
                <div className="absolute top-12 right-0 left-0">
                  {renderSearchResults(() => setSearchFocused(false))}
                </div>
              )}
            </div>
          ) : (
            <div className="hidden md:block flex-1" />
          )}

          {/* Left zone: Mobile Search trigger, Date, Notifications, User dropdown */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden xl:flex items-center gap-2 px-3 py-2 rounded-xl bg-[#F5F7FA] text-xs font-medium text-[#4A5568]">
              <Calendar className="w-3.5 h-3.5 text-[#2878C8]" />
              <span>{getTodayArabicDate()}</span>
            </div>

            {/* Mobile Search Toggle - Hidden for Qitta Manager */}
            {currentUser.role !== 'مسؤول القطات' && (
              <button
                type="button"
                onClick={() => {
                  setMobileSearchOpen((v) => !v);
                  setUserMenuOpen(false);
                }}
                className={`md:hidden min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  mobileSearchOpen
                    ? 'border-[#2878C8] bg-[#EAF3FC] text-[#123B70]'
                    : 'border-slate-200/80 bg-white text-[#172B45] hover:bg-[#F5F7FA]'
                }`}
                aria-label="بحث سريع"
                aria-expanded={mobileSearchOpen}
              >
                {mobileSearchOpen ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
              </button>
            )}

            {/* Notifications Bell */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setNotifCenterOpen((v) => !v);
                  setUserMenuOpen(false);
                  setMobileSearchOpen(false);
                }}
                className="relative min-w-[44px] min-h-[44px] rounded-xl border border-slate-200/80 bg-white hover:bg-[#F5F7FA] flex items-center justify-center text-[#172B45] transition-colors cursor-pointer"
                aria-label="الإشعارات"
                aria-expanded={notifCenterOpen}
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-[20px] h-5 px-1 rounded-full bg-[#DC5555] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            </div>

            {/* User Menu */}
            <div ref={userRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setUserMenuOpen((v) => !v);
                  setNotifCenterOpen(false);
                }}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-2 px-1.5 sm:pl-2.5 sm:pr-1.5 rounded-xl border border-slate-200/80 bg-white hover:bg-[#F5F7FA] transition-colors cursor-pointer"
                aria-label="حساب المستخدم"
                aria-expanded={userMenuOpen}
              >
                <div className="w-8 h-8 rounded-lg bg-[#123B70] text-white text-xs font-bold flex items-center justify-center shrink-0">
                  {currentUser.name.slice(0, 1)}
                </div>
                <div className="hidden sm:block text-right">
                  <div className="text-xs font-bold text-[#172B45] leading-tight max-w-[120px] truncate">
                    {currentUser.name}
                  </div>
                  <div className="text-[11px] text-[#5A687A] leading-tight max-w-[120px] truncate">
                    {currentUser.role}
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[#5A687A] hidden sm:block" />
              </button>

              {userMenuOpen && (
                <div className="absolute left-0 top-[calc(100%+0.5rem)] w-64 max-w-[calc(100vw-1.75rem)] bg-white rounded-2xl border border-slate-200/90 shadow-xl py-1.5 z-40">
                  <div className="px-3.5 py-2.5 border-b border-slate-100">
                    <div className="text-xs font-bold text-[#172B45] truncate">{currentUser.name}</div>
                    <div className="text-[11px] text-[#5A687A] mt-0.5 truncate">
                      {currentUser.role} · {currentUser.groupName}
                    </div>
                  </div>

                  {currentUser.permissions.includes('users') && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('users');
                        setUserMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-[#172B45] hover:bg-[#F5F7FA] cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4 text-[#2878C8]" />
                      <span>المستخدمون والصلاحيات</span>
                    </button>
                  )}
                  {currentUser.permissions.includes('settings') && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate('settings');
                        setUserMenuOpen(false);
                      }}
                      className="w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-[#172B45] hover:bg-[#F5F7FA] cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[#2878C8]" />
                      <span>إعدادات الصندوق</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full min-h-[44px] flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-[#DC5555] hover:bg-[#DC5555]/8 cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Expandable Search Panel */}
        {mobileSearchOpen && (
          <div ref={mobileSearchRef} className="md:hidden px-3.5 pb-3.5 pt-2 border-t border-slate-100 bg-white relative">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث عن عضو، رقم هوية، أو صفحة..."
                className="w-full h-11 pr-10 pl-11 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] placeholder:text-[#5A687A] focus:bg-white focus:outline-none focus:border-[#2878C8]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-0 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-[#5A687A] hover:text-[#172B45] cursor-pointer"
                  aria-label="مسح البحث"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            {trimmed.length > 0 && (
              <div className="mt-2">
                {renderSearchResults(() => setMobileSearchOpen(false))}
              </div>
            )}
          </div>
        )}
      </header>
    </>
  );
}
