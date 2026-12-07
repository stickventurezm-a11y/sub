import { PageId, SystemUser, UserRole } from '../types';

export const ALL_PAGE_IDS: PageId[] = [
  'dashboard',
  'members',
  'groups',
  'subscriptions',
  'payments',
  'overdue',
  'qittat',
  'marriage-aid',
  'expenses',
  'cash-transactions',
  'reports',
  'users',
  'audit-logs',
  'settings',
];

export const GROUP_LEADER_ALLOWED_PAGES: PageId[] = [
  'dashboard',
  'members',
  'groups',
  'subscriptions',
  'payments',
  'overdue',
  'reports',
];

export const QITTA_MANAGER_ALLOWED_PAGES: PageId[] = ['qittat'];

export const ROLE_DEFAULT_PERMISSIONS: Record<UserRole, PageId[]> = {
  'مدير الصندوق': ALL_PAGE_IDS,
  'رئيس المجموعة': ['dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue', 'reports'],
  'مسؤول القطات': ['qittat'],
};

export type AppAction =
  | 'member:read'
  | 'member:write'
  | 'group:read'
  | 'group:write'
  | 'subscription:read'
  | 'subscription:write'
  | 'payment:read'
  | 'payment:write'
  | 'overdue:read'
  | 'qitta:read'
  | 'qitta:write'
  | 'marriage_aid:read'
  | 'marriage_aid:write'
  | 'expense:read'
  | 'expense:write'
  | 'cash_transaction:read'
  | 'report:read'
  | 'user:manage'
  | 'settings:manage'
  | 'audit_log:read';

const ACTION_PAGE_MAP: Record<AppAction, PageId> = {
  'member:read': 'members',
  'member:write': 'members',
  'group:read': 'groups',
  'group:write': 'groups',
  'subscription:read': 'subscriptions',
  'subscription:write': 'subscriptions',
  'payment:read': 'payments',
  'payment:write': 'payments',
  'overdue:read': 'overdue',
  'qitta:read': 'qittat',
  'qitta:write': 'qittat',
  'marriage_aid:read': 'marriage-aid',
  'marriage_aid:write': 'marriage-aid',
  'expense:read': 'expenses',
  'expense:write': 'expenses',
  'cash_transaction:read': 'cash-transactions',
  'report:read': 'reports',
  'user:manage': 'users',
  'settings:manage': 'settings',
  'audit_log:read': 'audit-logs',
};

export function isActiveAccount(user: SystemUser | null | undefined): boolean {
  return Boolean(user && user.status === 'نشط');
}

export function isFundManager(user: SystemUser | null | undefined): boolean {
  return isActiveAccount(user) && user!.role === 'مدير الصندوق';
}

export function isGroupLeader(user: SystemUser | null | undefined): boolean {
  return isActiveAccount(user) && user!.role === 'رئيس المجموعة';
}

export function isQittaManager(user: SystemUser | null | undefined): boolean {
  return isActiveAccount(user) && user!.role === 'مسؤول القطات';
}

/**
 * Normalizes page permissions strictly within what the role is allowed to access.
 * Prevents privilege escalation even if stored permissions array had stale or extra entries.
 */
export function sanitizePermissionsForRole(role: UserRole, permissions: PageId[]): PageId[] {
  if (role === 'مدير الصندوق') {
    return [...ALL_PAGE_IDS];
  }
  if (role === 'مسؤول القطات') {
    return ['qittat'];
  }
  if (role === 'رئيس المجموعة') {
    const allowedSet = new Set<PageId>(GROUP_LEADER_ALLOWED_PAGES);
    const filtered = permissions.filter((p) => allowedSet.has(p));
    return filtered.length > 0 ? Array.from(new Set(filtered)) : [...ROLE_DEFAULT_PERMISSIONS['رئيس المجموعة']];
  }
  return [];
}

export function canAccessPage(user: SystemUser | null | undefined, page: PageId): boolean {
  if (!isActiveAccount(user)) return false;
  const actor = user!;
  if (actor.role === 'مدير الصندوق') return true;

  if (actor.role === 'مسؤول القطات') {
    return page === 'qittat';
  }

  if (actor.role === 'رئيس المجموعة') {
    if (!actor.groupId) return false;
    if (!GROUP_LEADER_ALLOWED_PAGES.includes(page)) return false;
    return actor.permissions.includes(page);
  }

  return false;
}

export function getDefaultLandingPage(user: SystemUser | null | undefined): PageId {
  if (!user) return 'dashboard';
  if (user.role === 'مسؤول القطات') return 'qittat';
  if (user.role === 'مدير الصندوق') return 'dashboard';
  const effective = sanitizePermissionsForRole(user.role, user.permissions);
  return effective[0] ?? 'dashboard';
}

export function canPerformAction(
  user: SystemUser | null | undefined,
  action: AppAction,
  targetGroupId?: string | null
): boolean {
  if (!isActiveAccount(user)) return false;
  const actor = user!;

  if (actor.role === 'مدير الصندوق') {
    return true;
  }

  if (actor.role === 'مسؤول القطات') {
    return action === 'qitta:read' || action === 'qitta:write';
  }

  if (actor.role === 'رئيس المجموعة') {
    // Group Leader is strictly READ-ONLY
    if (!action.endsWith(':read')) return false;
    // Group Leader cannot read fund-wide expenses, qittat, marriage_aid, users, settings, audit_logs, cash_transactions
    const allowedReadActions: AppAction[] = [
      'member:read',
      'group:read',
      'subscription:read',
      'payment:read',
      'overdue:read',
      'report:read',
    ];
    if (!allowedReadActions.includes(action)) return false;

    const requiredPage = ACTION_PAGE_MAP[action];
    if (!canAccessPage(actor, requiredPage)) return false;

    // Enforce group scoping if targetGroupId is specified
    if (targetGroupId !== undefined && targetGroupId !== null && targetGroupId !== '') {
      return actor.groupId === targetGroupId;
    }
    return Boolean(actor.groupId);
  }

  return false;
}

export function canAccessGroup(user: SystemUser | null | undefined, groupId: string | null | undefined): boolean {
  if (!isActiveAccount(user)) return false;
  if (user!.role === 'مدير الصندوق') return true;
  if (user!.role === 'رئيس المجموعة') {
    return Boolean(groupId && user!.groupId && user!.groupId === groupId);
  }
  return false;
}

export function assertAuthorized(
  user: SystemUser | null | undefined,
  action: AppAction,
  targetGroupId?: string | null
): { ok: true } | { ok: false; error: string } {
  if (!isActiveAccount(user)) {
    return { ok: false, error: 'الحساب غير نشط أو انتهت الجلسة. يرجى تسجيل الدخول.' };
  }
  if (!canPerformAction(user, action, targetGroupId)) {
    if (user!.role === 'رئيس المجموعة' && !action.endsWith(':read')) {
      return { ok: false, error: 'صلاحية رئيس المجموعة للعرض والاطلاع فقط ولا يُسمح بالتعديل أو الحفظ.' };
    }
    if (user!.role === 'رئيس المجموعة' && targetGroupId && user!.groupId !== targetGroupId) {
      return { ok: false, error: 'غير مصرح بالوصول إلى بيانات مجموعة أخرى.' };
    }
    return { ok: false, error: 'ليس لديك صلاحية لتنفيذ هذا الإجراء.' };
  }
  return { ok: true };
}
