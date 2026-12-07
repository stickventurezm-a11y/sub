/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth, AuthProvider } from './contexts/AuthContext';
import { GlobalLoadingProvider, useGlobalLoading } from './contexts/GlobalLoadingContext';
import { firestoreService } from './services/firestore';
import { canAccessPage, getDefaultLandingPage, isFundManager as checkIsFundManager, sanitizePermissionsForRole } from './services/rbac';
import { LoginPage } from './components/auth/LoginPage';
import { ForcedPasswordChangePage } from './components/auth/ForcedPasswordChangePage';
import { ProtectedRoute, PublicRoute } from './components/auth/ProtectedRoute';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { ToastBanner } from './components/ui/SharedUI';
import { NetworkErrorOverlay } from './components/ui/SharedUI';
import { GlobalLoadingOverlay } from './components/GlobalLoadingOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { MembersPage } from './pages/MembersPage';
import { GroupsPage } from './pages/GroupsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { OverduePage } from './pages/OverduePage';
import { QittatPage } from './pages/QittatPage';
import { MarriageAidPage } from './pages/MarriageAidPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { SettingsPage } from './pages/SettingsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { CashTransactionsPage } from './pages/CashTransactionsPage';
import { useHandlers, lastManualYearConfigSave } from './handlers';
import {
  Due,
  CashTransaction,
  Expense,
  FundSettings,
  Group,
  MarriageAid,
  Member,
  MemberDirectoryEntry,
  MemberYearSubscription,
  MonthCellStatus,
  PageId,
  PaymentRecord,
  Qitta,
  QittaParticipantStatus,
  QittaPayment,
  SystemUser,
  YearConfig,
  AuditLog,
} from './types';

function AppContent() {
  const { user, loading, isLoggingIn, logout, refreshUser, authInitialized } = useAuth();
  const { startLoading, completeStage, resetSessionLoading } = useGlobalLoading();
  const navigate = useNavigate();
  const location = useLocation();

  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [yearConfigs, setYearConfigs] = useState<YearConfig[]>([]);
  const [subscriptions, setSubscriptions] = useState<MemberYearSubscription[]>([]);
  const [dues, setDues] = useState<Due[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [qittat, setQittat] = useState<Qitta[]>([]);
  const [qittaPayments, setQittaPayments] = useState<QittaPayment[]>([]);
  const [marriageAids, setMarriageAids] = useState<MarriageAid[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [cashTransactions, setCashTransactions] = useState<CashTransaction[]>([]);
  const [settings, setSettings] = useState<FundSettings>({
    fundName: 'صندوق الإشراف',
    subName: 'ذوي محسن',
    currency: 'ر.س',
    city: 'الرياض',
    notifyOnPayment: true,
    notifyOnOverdue: true,
    notifyOnMarriageAid: true,
    monthlyReminderDay: 25,
    compactTables: false,
  });
  const [usersList, setUsersList] = useState<SystemUser[]>([]);
  const [memberDirectory, setMemberDirectory] = useState<MemberDirectoryEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [paymentPrefill, setPaymentPrefill] = useState<{ memberId: string; year?: number } | null>(null);

  const [toast, setToast] = useState<{
    id: number;
    message: string;
    type: 'success' | 'info' | 'warning';
  } | null>(null);

  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadErrors, setLoadErrors] = useState<{ members?: string; groups?: string }>({});
  const [connectivityChecked, setConnectivityChecked] = useState(false);
  const [networkError, setNetworkError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [justAttemptedLogin, setJustAttemptedLogin] = useState(false);

  const notify = useCallback((message: string, type: 'success' | 'info' | 'warning' = 'success') => {
    const id = Date.now();
    setToast({ id, message, type });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  }, []);

  // Periodic connectivity check functions - defined first to avoid temporal dead zone
  const loadAllData = useCallback(async (showLoading = true): Promise<void> => {
    if (!user) return;
    
    if (showLoading) {
      startLoading('initial_load');
    }

    const nextLoadErrors: { members?: string; groups?: string } = {};
    
    const loadWithFallback = async <T,>(
      promise: Promise<T>,
      fallback: T,
      label: string,
      onError?: () => void
    ): Promise<T> => {
      try {
        return await promise;
      } catch (error) {
        console.warn(`Failed to load ${label}:`, error);
        onError?.();
        return fallback;
      }
    };
    
    // Determine strict data scope for each role based on RBAC & Firestore rules
    const isFundManager = user.role === 'مدير الصندوق';
    const isGroupLeader = user.role === 'رئيس المجموعة';
    const isQittaManager = user.role === 'مسؤول القطات';

    const groupIdForLeader = isGroupLeader ? user.groupId : undefined;

    const canLoadMembers = isFundManager || (isGroupLeader && Boolean(groupIdForLeader));
    const canLoadYearConfigs = isFundManager || isGroupLeader;
    const canLoadSubscriptions = isFundManager || (isGroupLeader && Boolean(groupIdForLeader));
    const canLoadDues = isFundManager || (isGroupLeader && Boolean(groupIdForLeader));
    const canLoadPayments = isFundManager || (isGroupLeader && Boolean(groupIdForLeader));
    const canLoadExpenses = isFundManager;
    const canLoadQittat = isFundManager || isQittaManager;
    const canLoadUsers = isFundManager;
    const canLoadAuditLogs = isFundManager;
    const canLoadCashTransactions = isFundManager;
    const canLoadMarriageAids = isFundManager; // Group Leader does NOT access Marriage Aid
    const canLoadMemberDirectory = isFundManager || isQittaManager || (isGroupLeader && Boolean(groupIdForLeader));

    try {
      completeStage('auth');
      completeStage('settings');

      const [m, g, yc, subs, d, p] = await Promise.all([
        canLoadMembers
          ? loadWithFallback(
              firestoreService.listMembers(groupIdForLeader ? { groupId: groupIdForLeader } : {}),
              [],
              'members',
              () => {
                nextLoadErrors.members = 'تعذر تحميل قائمة الأعضاء من قاعدة البيانات. يرجى المحاولة مرة أخرى.';
              }
            )
          : Promise.resolve([] as Member[]),
        isFundManager
          ? loadWithFallback(
              firestoreService.listGroups(),
              [],
              'groups',
              () => {
                nextLoadErrors.groups = 'تعذر تحميل بيانات المجموعات من قاعدة البيانات. يرجى المحاولة مرة أخرى.';
              }
            )
          : isGroupLeader && groupIdForLeader
            ? loadWithFallback(
                firestoreService.getGroupById(groupIdForLeader).then((grp) => (grp ? [grp] : [])),
                [] as Group[],
                'ownGroup',
                () => {
                  nextLoadErrors.groups = 'تعذر تحميل بيانات مجموعتك من قاعدة البيانات. يرجى المحاولة مرة أخرى.';
                }
              )
            : Promise.resolve([] as Group[]),
        canLoadYearConfigs
          ? loadWithFallback(firestoreService.listYearConfigs(), [], 'yearConfigs')
          : Promise.resolve([] as YearConfig[]),
        canLoadSubscriptions
          ? loadWithFallback(firestoreService.listSubscriptions(groupIdForLeader ? { groupId: groupIdForLeader } : {}), [], 'subscriptions')
          : Promise.resolve([] as MemberYearSubscription[]),
        canLoadDues
          ? loadWithFallback(firestoreService.listDues(groupIdForLeader ? { groupId: groupIdForLeader } : {}), [], 'dues')
          : Promise.resolve([] as Due[]),
        canLoadPayments
          ? loadWithFallback(firestoreService.listPayments(groupIdForLeader ? { groupId: groupIdForLeader } : {}), [], 'payments')
          : Promise.resolve([] as PaymentRecord[]),
      ]);

      completeStage('members');
      completeStage('groups');
      completeStage('subscriptions');

      // Role-specific data
      const [e, q, qp, ma, ct, s, u, md, al] = await Promise.all([
        canLoadExpenses
          ? loadWithFallback(firestoreService.listExpenses({}), [], 'expenses')
          : Promise.resolve([] as Expense[]),
        canLoadQittat
          ? loadWithFallback(firestoreService.listQittat({}), [], 'qittat')
          : Promise.resolve([] as Qitta[]),
        canLoadQittat
          ? loadWithFallback(firestoreService.listQittaPayments(), [], 'qittaPayments')
          : Promise.resolve([] as QittaPayment[]),
        canLoadMarriageAids
          ? loadWithFallback(firestoreService.listMarriageAids({}), [], 'marriageAids')
          : Promise.resolve([] as MarriageAid[]),
        canLoadCashTransactions
          ? loadWithFallback(firestoreService.listCashTransactions(), [], 'cashTransactions')
          : Promise.resolve([] as CashTransaction[]),
        loadWithFallback(firestoreService.getSettings(), {
          fundName: 'صندوق الإشراف',
          subName: 'ذوي محسن',
          currency: 'ر.س',
          city: 'الرياض',
          notifyOnPayment: true,
          notifyOnOverdue: true,
          notifyOnMarriageAid: true,
          monthlyReminderDay: 25,
          compactTables: false,
        }, 'settings'),
        canLoadUsers
          ? loadWithFallback(firestoreService.listUsers(), [], 'users')
          : Promise.resolve([] as SystemUser[]),
        canLoadMemberDirectory
          ? loadWithFallback(
              isGroupLeader && groupIdForLeader
                ? firestoreService.listMemberDirectoryByGroup(groupIdForLeader)
                : firestoreService.listMemberDirectory(),
              [],
              'memberDirectory'
            )
          : Promise.resolve([] as MemberDirectoryEntry[]),
        canLoadAuditLogs
          ? loadWithFallback(firestoreService.listAuditLogs({ limit: 1000 }), [], 'auditLogs')
          : Promise.resolve([] as AuditLog[]),
      ]);

      completeStage('payments');
      completeStage('qittat');
      completeStage('marriageAids');
      completeStage('expenses');
      completeStage('cashTransactions');
      completeStage('users');
      completeStage('memberDirectory');
      completeStage('auditLogs');

      setMembers(m);
      setGroups(g);
      setYearConfigs(yc);
      setSubscriptions(subs);
      setDues(d);
      setPayments(p);
      setExpenses(e);
      setCashTransactions(ct);
      setQittat(q);
      setQittaPayments(qp);
      setMarriageAids(ma);
      setSettings(s);
      setUsersList(u);
      setMemberDirectory(md);
      setAuditLogs(al);
      setLoadErrors(nextLoadErrors);
      setDataLoaded(true);
    } catch (error) {
      console.error('Error loading data:', error);
      notify('فشل تحميل بعض البيانات', 'warning');
    }
   }, [user, user?.permissions, notify, completeStage]);

  // Load data when user logs in or when group assignment changes
  useEffect(() => {
    if (user) {
      startLoading('login_load', { showOverlay: true, minDuration: 5000 });
      loadAllData(true);
    }
  }, [user, user?.groupId, loadAllData, startLoading]);

  // Track when a login attempt just finished (isLoggingIn transitioned from true to false)
  // to prevent showing "checking session" screen and dismissing LoginPage error
  useEffect(() => {
    if (!isLoggingIn && loading && !user) {
      setJustAttemptedLogin(true);
      // Reset after loading completes or a short timeout
      const timer = setTimeout(() => setJustAttemptedLogin(false), 2000);
      return () => clearTimeout(timer);
    }
  }, [isLoggingIn, loading, user]);

  const handleNetworkError = useCallback(() => {
    setNetworkError(true);
    notify('انقطع الاتصال بالخادم', 'warning');
  }, [notify]);

  const handleNetworkRecovery = useCallback(async (showLoading = false) => {
    if (networkError) {
      // Prevent overwriting recent manual saves (within 30 seconds)
      const timeSinceLastSave = Date.now() - lastManualYearConfigSave;
      if (timeSinceLastSave < 30000) {
        console.log('[App] Skipping background refresh - recent manual save detected');
        setNetworkError(false);
        notify('تم استعادة الاتصال', 'success');
        return;
      }
      
      setNetworkError(false);
      notify('تم استعادة الاتصال', 'success');
      // تحديث صامت في الخلفية بدون أوفرلاي (افتراضي)
      // أو مع أوفرلاي إذا كان استدعاء يدوي من المستخدم
      await loadAllData(showLoading);
    }
  }, [networkError, loadAllData, notify]);

  const handleRetryConnection = useCallback(async () => {
    setIsRetrying(true);
    try {
      // Test Firestore connectivity
      const { db } = await import('./config/firebase');
      const { doc, getDoc } = await import('firebase/firestore');
      const testDoc = doc(db, 'counters', 'members_serial');
      await getDoc(testDoc);
      await handleNetworkRecovery(); // await ensures completion
    } catch (error: any) {
      // Distinguish between network errors and permission/not-found errors
      const isNetworkError = error?.code === 'unavailable' || 
                              error?.code === 'deadline-exceeded' ||
                              error?.message?.includes('network') ||
                              error?.message?.includes('offline') ||
                              !navigator.onLine;
      
      const isNonNetworkError = error?.code === 'permission-denied' ||
                                error?.code === 'not-found' ||
                                error?.code === 'unauthenticated' ||
                                error?.code === 'cancelled';
      
      if (isNetworkError && !isNonNetworkError) {
        notify('الاتصال لا يزال مقطوعاً', 'warning');
      } else {
        // Permission/not-found error means connection works
        await handleNetworkRecovery(true); // إعادة محاولة يدوية مع أوفرلاي
      }
    } finally {
      setIsRetrying(false);
    }
  }, [handleNetworkRecovery, notify]);

  // Connectivity polling - runs every 10 seconds
  useEffect(() => {
    const checkConnection = async () => {
      try {
        const { db } = await import('./config/firebase');
        const { doc, getDoc } = await import('firebase/firestore');
        const testDoc = doc(db, 'test', 'connection');
        await getDoc(testDoc);
        // Connected - just clear error, don't auto-refresh (user can manual retry)
        if (networkError) {
          setNetworkError(false);
          notify('تم استعادة الاتصال', 'success');
        }
      } catch (error: any) {
        // Distinguish network errors from permission/not-found
        const isNetworkError = error?.code === 'unavailable' || 
                               error?.code === 'deadline-exceeded' ||
                               error?.message?.includes('network') ||
                               error?.message?.includes('offline') ||
                               !navigator.onLine;
        
        const isNonNetworkError = error?.code === 'permission-denied' ||
                                  error?.code === 'not-found' ||
                                  error?.code === 'unauthenticated' ||
                                  error?.code === 'cancelled';
        
        if (isNetworkError && !isNonNetworkError && !networkError) {
          handleNetworkError();
        }
      }
    };

    // Run immediately
    checkConnection();
    // Poll every 10 seconds
    const interval = setInterval(checkConnection, 10000);
    return () => clearInterval(interval);
  }, [networkError, notify, handleNetworkError]);

  const handlers = useHandlers({
    members,
    setMembers,
    groups,
    setGroups,
    yearConfigs,
    setYearConfigs,
    subscriptions,
    setSubscriptions,
    dues,
    setDues,
    payments,
    setPayments,
    qittat,
    setQittat,
    qittaPayments,
    setQittaPayments,
    marriageAids,
    setMarriageAids,
    expenses,
    setExpenses,
    cashTransactions,
    setCashTransactions,
    settings,
    setSettings,
    auditLogs,
    setAuditLogs,
    usersList,
    setUsersList,
    notify,
    user,
    refreshUser,
  });

  const handleNavigate = (page: PageId) => {
    if (!user || !canAccessPage(user, page)) {
      notify('ليس لديك صلاحية للوصول إلى هذا القسم.', 'warning');
      return;
    }
    setActivePage(page);
    if (page !== 'members') {
      setSelectedMemberId(null);
    }
    if (location.pathname !== `/${page}`) {
      navigate(`/${page}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectMemberFromAnywhere = (memberId: string) => {
    if (!user || !canAccessPage(user, 'members')) return;
    if (user.role === 'رئيس المجموعة') {
      const target = members.find((m) => m.id === memberId);
      if (!target || !user.groupId || target.groupId !== user.groupId) {
        notify('غير مصرح بعرض ملف عضو خارج مجموعتك.', 'warning');
        return;
      }
    }
    setSelectedMemberId(memberId);
    setActivePage('members');
    if (location.pathname !== '/members') {
      navigate('/members');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    setMobileMenuOpen(false);
    setSelectedMemberId(null);
    await logout();
    resetSessionLoading();
    setMembers([]);
    setGroups([]);
    setYearConfigs([]);
    setSubscriptions([]);
    setDues([]);
    setPayments([]);
    setQittat([]);
    setQittaPayments([]);
    setMarriageAids([]);
    setExpenses([]);
    setCashTransactions([]);
    setUsersList([]);
    setMemberDirectory([]);
    setAuditLogs([]);
    setDataLoaded(false);
    navigate('/login', { replace: true });
  };

  // Sync activePage with browser URL and enforce default landing page for each role
  useEffect(() => {
    if (!user || user.mustChangePassword) return;
    if (user.role === 'رئيس المجموعة' && !user.groupId) return;

    const rawSegment = location.pathname.replace(/^\//, '').split('/')[0] as PageId;
    const defaultPage = getDefaultLandingPage(user);

    if (!rawSegment || rawSegment === ('login' as PageId)) {
      setActivePage(defaultPage);
      navigate(`/${defaultPage}`, { replace: true });
      return;
    }

    const validPages: PageId[] = [
      'dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue',
      'qittat', 'marriage-aid', 'expenses', 'reports', 'users', 'settings',
      'audit-logs', 'cash-transactions',
    ];

    if (!validPages.includes(rawSegment)) {
      setActivePage(defaultPage);
      navigate(`/${defaultPage}`, { replace: true });
      return;
    }

    if (!canAccessPage(user, rawSegment)) {
      notify('ليس لديك صلاحية للوصول إلى هذا القسم.', 'warning');
      setActivePage(defaultPage);
      navigate(`/${defaultPage}`, { replace: true });
      return;
    }

    if (activePage !== rawSegment) {
      setActivePage(rawSegment);
    }
  }, [user, location.pathname]);

  // Run connectivity check on mount - wait for auth, check once, then 2-sec polling handles the rest
  useEffect(() => {
    let cancelled = false;

    const runConnectivityCheck = async () => {
      // Wait for auth to be fully initialized before checking connectivity
      let waitCount = 0;
      while (!authInitialized && waitCount < 20 && !cancelled) {
        await new Promise(resolve => setTimeout(resolve, 100));
        waitCount++;
      }

      if (cancelled) return;

      try {
        const { db } = await import('./config/firebase');
        const { doc, getDoc } = await import('firebase/firestore');
        const testDoc = doc(db, 'test', 'connection');
        await getDoc(testDoc);
      } catch {
        // Ignore errors here - polling will detect and show overlay if truly offline
      }

      if (!cancelled) setConnectivityChecked(true);
    };

    runConnectivityCheck();
    return () => { cancelled = true; };
  }, [authInitialized]);

  // Show GlobalLoadingOverlay while connectivity check is running
  if (!connectivityChecked) {
    return (
      <>
        <GlobalLoadingOverlay />
        <NetworkErrorOverlay
          isVisible={networkError}
          onRetry={handleRetryConnection}
        />
      </>
    );
  }

  // Show loading screen only during initial auth check (not during login or after login attempt)
  if (loading && !user && !isLoggingIn && !justAttemptedLogin) {
    return (
      <>
        <GlobalLoadingOverlay />
        <NetworkErrorOverlay
          isVisible={networkError}
          onRetry={handleRetryConnection}
        />
      </>
    );
  }

  if (!user) {
    return (
      <>
        <GlobalLoadingOverlay />
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
        <NetworkErrorOverlay
          isVisible={networkError}
          onRetry={handleRetryConnection}
        />
      </>
    );
  }

  // Force password change if required
  if (user.mustChangePassword) {
    return (
      <>
        <ForcedPasswordChangePage />
        <NetworkErrorOverlay
          isVisible={networkError}
          onRetry={handleRetryConnection}
        />
      </>
    );
  }

  const effectivePermissions = sanitizePermissionsForRole(user.role, user.permissions);
  const defaultLandingPage = getDefaultLandingPage(user);

  const scopedOverdueCount =
    user.role === 'رئيس المجموعة'
      ? user.groupId
        ? members.filter(
            (m) =>
              m.groupId === user.groupId &&
              m.memberStatus === 'نشط' &&
              m.subscriptionStatus !== 'مسدد'
          ).length
        : 0
      : user.role === 'مسؤول القطات'
        ? 0
        : members.filter((m) => m.memberStatus === 'نشط' && m.subscriptionStatus !== 'مسدد').length;

  const selectedMemberName =
    activePage === 'members' && selectedMemberId
      ? members.find((m) => m.id === selectedMemberId)?.name
      : undefined;

  return (
    <>
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      <NetworkErrorOverlay
        isVisible={networkError}
        onRetry={handleRetryConnection}
      />
      <GlobalLoadingOverlay />
      <div className="min-h-[100dvh] bg-[#F5F7FA] text-[#172B45]">
      <Sidebar
        activePage={activePage}
        allowedPages={effectivePermissions}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        userName={user.name}
        userRole={user.role}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        overdueCount={scopedOverdueCount}
      />

      <div className="lg:pr-64 min-h-[100dvh] flex flex-col">
        <Topbar
          activePage={activePage}
          subBreadcrumb={selectedMemberName}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNavigate={handleNavigate}
          onSelectMember={handleSelectMemberFromAnywhere}
          onLogout={handleLogout}
          members={members}
          payments={payments}
          marriageAids={marriageAids}
          currentUser={user}
        />

        <main className="flex-1 shell-main-pad landscape-compact-main max-w-[1440px] w-full mx-auto">
          <Routes>
            <Route path="/" element={<Navigate to={`/${defaultLandingPage}`} replace />} />

            <Route element={<ProtectedRoute requiredPermission="dashboard" />}>
              <Route
                path="/dashboard"
                element={
                  <DashboardPage
                    members={members}
                    groups={groups}
                    yearConfigs={yearConfigs}
                    subscriptions={subscriptions}
                    payments={payments}
                    expenses={expenses}
                    currentUser={user}
                    onNavigate={handleNavigate}
                    onSelectMember={handleSelectMemberFromAnywhere}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="members" />}>
              <Route
                path="/members"
                element={
                  <MembersPage
                    members={members}
                    groups={groups}
                    subscriptions={subscriptions}
                    dues={dues}
                    yearConfigs={yearConfigs}
                    payments={payments}
                    qittat={qittat}
                    marriageAids={marriageAids}
                    currentUser={user}
                    selectedMemberId={selectedMemberId}
                    onSelectMember={setSelectedMemberId}
                    onAddMember={handlers.handleAddMember}
                    onUpdateMember={handlers.handleUpdateMember}
                    onToggleArchiveMember={handlers.handleToggleArchiveMember}
                    onDeleteMember={handlers.handleDeleteMember}
                    onPayMemberYear={(memberId, year) => {
                      setPaymentPrefill({ memberId, year });
                      handleNavigate('payments');
                    }}
                    loadError={loadErrors.members}
                    onRetryLoad={() => void loadAllData(false)}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="groups" />}>
              <Route
                path="/groups"
                element={
                  <GroupsPage
                    groups={groups}
                    members={members}
                    users={usersList}
                    subscriptions={subscriptions}
                    yearConfigs={yearConfigs}
                    currentUser={user}
                    onCreateGroup={handlers.handleCreateGroup}
                    onUpdateGroup={handlers.handleUpdateGroup}
                    onChangeGroupLeader={handlers.handleChangeGroupLeader}
                    onAssignMemberToGroup={handlers.handleAssignMemberToGroup}
                    onRemoveMemberFromGroup={handlers.handleRemoveMemberFromGroup}
                    onBatchMoveMembers={handlers.handleBatchMoveMembers}
                    onArchiveGroup={handlers.handleArchiveGroup}
                    onRestoreGroup={handlers.handleRestoreGroup}
                    onDeleteGroup={handlers.handleDeleteGroup}
                    onSelectMember={handleSelectMemberFromAnywhere}
                    loadError={loadErrors.groups}
                    onRetryLoad={() => void loadAllData(false)}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="subscriptions" />}>
              <Route
                path="/subscriptions"
                element={
                  <SubscriptionsPage
                    members={members}
                    yearConfigs={yearConfigs}
                    subscriptions={subscriptions}
                    dues={dues}
                    currentUser={user}
                    onAddYearConfig={handlers.handleAddYearConfig}
                    onUpdateYearConfig={handlers.handleUpdateYearConfig}
                    onUpdateYearConfigSafe={handlers.handleUpdateYearConfigSafe}
                    onSetCurrentYear={handlers.handleSetCurrentYear}
                    onUpdateYearStatus={handlers.handleUpdateYearStatus}
                    onToggleMonthStatus={handlers.handleToggleMonthStatus}
                    onUpdateSubscriptionDetails={handlers.handleUpdateSubscriptionDetails}
                    onCreateDuesForYear={handlers.handleCreateDuesForYear}
                    onRefreshDues={handlers.handleRefreshDues}
                    onSelectMember={handleSelectMemberFromAnywhere}
                    onNavigate={handleNavigate}
                    notify={notify}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="payments" />}>
              <Route
                path="/payments"
                element={
                  <PaymentsPage
                    payments={payments}
                    members={members}
                    groups={groups}
                    yearConfigs={yearConfigs}
                    subscriptions={subscriptions}
                    dues={dues}
                    currentUser={user}
                    onAddPayment={handlers.handleRecordPaymentAtomic}
                    onReversePayment={handlers.handleReversePaymentAtomic}
                    onEnsureMemberDues={handlers.handleEnsureMemberDuesForYear}
                    onRefreshPayments={handlers.handleRefreshPayments}
                    onSelectMember={handleSelectMemberFromAnywhere}
                    paymentPrefill={paymentPrefill}
                    onClearPaymentPrefill={() => setPaymentPrefill(null)}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="overdue" />}>
              <Route
                path="/overdue"
                element={
                  <OverduePage
                    members={members}
                    groups={groups}
                    dues={dues}
                    yearConfigs={yearConfigs}
                    currentUser={user}
                    onSelectMember={handleSelectMemberFromAnywhere}
                    onNavigate={handleNavigate}
                    onPayMemberYear={(memberId, year) => {
                      setPaymentPrefill({ memberId, year });
                      handleNavigate('payments');
                    }}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="qittat" />}>
              <Route
                path="/qittat"
                element={
                  <QittatPage
                    qittat={qittat}
                    qittaPayments={qittaPayments}
                    members={members}
                    memberDirectory={memberDirectory}
                    users={usersList}
                    currentUser={user}
                    onCreateQitta={handlers.handleCreateQitta}
                    onUpdateQitta={handlers.handleUpdateQitta}
                    onCancelQitta={handlers.handleCancelQitta}
                    onRecordParticipantPayment={handlers.handleRecordParticipantPayment}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="marriage-aid" />}>
              <Route
                path="/marriage-aid"
                element={
                  <MarriageAidPage
                    marriageAids={marriageAids}
                    members={members}
                    currentUser={user}
                    onAddMarriageAid={handlers.handleAddMarriageAid}
                    onDisburseAid={handlers.handleDisburseAid}
                    onSelectMember={handleSelectMemberFromAnywhere}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="expenses" />}>
              <Route
                path="/expenses"
                element={
                  <ExpensesPage
                    expenses={expenses}
                    payments={payments}
                    cashTransactions={cashTransactions}
                    yearConfigs={yearConfigs}
                    currentUser={user}
                    onAddExpense={handlers.handleAddExpense}
                    onUpdateExpense={handlers.handleUpdateExpense}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="reports" />}>
              <Route
                path="/reports"
                element={
                  <ReportsPage
                    members={members}
                    groups={groups}
                    yearConfigs={yearConfigs}
                    subscriptions={subscriptions}
                    payments={payments}
                    expenses={expenses}
                    qittat={qittat}
                    marriageAids={marriageAids}
                    settings={settings ?? {
                      fundName: 'صندوق الإشراف',
                      subName: 'ذوي محسن',
                      currency: 'ر.س',
                      city: 'الرياض',
                      notifyOnPayment: true,
                      notifyOnOverdue: true,
                      notifyOnMarriageAid: true,
                      monthlyReminderDay: 25,
                      compactTables: false,
                    }}
                    currentUser={user}
                    onNotify={(msg) => notify(msg, 'info')}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="users" />}>
              <Route
                path="/users"
                element={
                  <UsersPage
                    users={usersList}
                    groups={groups}
                    members={members}
                    currentUser={user}
                    onAddUser={handlers.handleAddUser}
                    onUpdateUser={handlers.handleUpdateUser}
                    onToggleUserStatus={handlers.handleToggleUserStatus}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="settings" />}>
              <Route
                path="/settings"
                element={
                  <SettingsPage
                    settings={settings ?? {
                      fundName: 'صندوق الإشراف',
                      subName: 'ذوي محسن',
                      currency: 'ر.س',
                      city: 'الرياض',
                      notifyOnPayment: true,
                      notifyOnOverdue: true,
                      notifyOnMarriageAid: true,
                      monthlyReminderDay: 25,
                      compactTables: false,
                    }}
                    yearConfigs={yearConfigs}
                    dues={dues}
                    groups={groups}
                    users={usersList}
                    currentUser={user}
                    onSaveSettings={async (next) => {
                      if (!checkIsFundManager(user)) {
                        notify('تعديل الإعدادات محصور بمدير الصندوق فقط.', 'warning');
                        return;
                      }
                      try {
                        await firestoreService.updateFundSettings(next);
                        setSettings(next);
                        notify('تم حفظ إعدادات الصندوق بنجاح.');
                      } catch (error) {
                        notify('فشل الحفظ: ' + (error instanceof Error ? error.message : 'خطأ غير معروف'), 'warning');
                      }
                    }}
                    onUpdateYearConfig={handlers.handleUpdateYearConfig}
                    onUpdateYearConfigSafe={handlers.handleUpdateYearConfigSafe}
                    onNavigate={handleNavigate}
                    onNotify={(msg, type = 'info') => notify(msg, type)}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="audit-logs" />}>
              <Route
                path="/audit-logs"
                element={
                  <AuditLogsPage
                    auditLogs={auditLogs}
                    currentUser={user}
                    onNavigate={handleNavigate}
                  />
                }
              />
            </Route>

            <Route element={<ProtectedRoute requiredPermission="cash-transactions" />}>
              <Route
                path="/cash-transactions"
                element={
                  <CashTransactionsPage
                    currentUser={user}
                    onNavigate={handleNavigate}
                  />
                }
              />
            </Route>

            <Route path="*" element={<Navigate to={`/${defaultLandingPage}`} replace />} />
          </Routes>
        </main>
      </div>

      <MobileBottomNav
        activePage={activePage}
        allowedPages={effectivePermissions}
        onNavigate={handleNavigate}
        onOpenMenu={() => setMobileMenuOpen(true)}
      />
    </div>
  </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <GlobalLoadingProvider>
        <AppContent />
      </GlobalLoadingProvider>
    </AuthProvider>
  );
}