import { 
  collection, 
  doc, 
  getDocs, 
  setDoc, 
  deleteDoc, 
  query, 
  orderBy,
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '../config/firebase';
import { CustomPermission, UserRole } from '../types';

const CUSTOM_PERMISSIONS_COLLECTION = 'custom_permissions';

export const customPermissionsService = {
  async list(): Promise<CustomPermission[]> {
    const permsRef = collection(db, CUSTOM_PERMISSIONS_COLLECTION);
    const q = query(permsRef, orderBy('createdAt', 'desc'));
    const snap = await getDocs(q);
    return snap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as CustomPermission[];
  },

  async create(data: Omit<CustomPermission, 'id' | 'createdAt'>): Promise<CustomPermission> {
    const id = crypto.randomUUID();
    const permission: CustomPermission = {
      ...data,
      id,
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, CUSTOM_PERMISSIONS_COLLECTION, id), {
      ...permission,
      created_at: serverTimestamp(),
    });
    return permission;
  },

  async update(id: string, data: Partial<CustomPermission>): Promise<void> {
    await setDoc(doc(db, CUSTOM_PERMISSIONS_COLLECTION, id), data, { merge: true });
  },

  async delete(id: string): Promise<void> {
    await deleteDoc(doc(db, CUSTOM_PERMISSIONS_COLLECTION, id));
  },

  // Get all permissions (built-in + custom) for a specific role
  async getPermissionsForRole(role: UserRole): Promise<{ builtIn: string[]; custom: CustomPermission[] }> {
    const builtInPermissions = await this.getBuiltInPermissionsForRole(role);
    const customPerms = await this.list();
    const roleCustomPerms = customPerms.filter(p => p.availableForRoles.includes(role) && !p.isSystem);
    
    return {
      builtIn: builtInPermissions,
      custom: roleCustomPerms,
    };
  },

  async getBuiltInPermissionsForRole(role: UserRole): Promise<string[]> {
    const { ROLE_DEFAULT_PERMISSIONS } = await import('./rbac');
    return ROLE_DEFAULT_PERMISSIONS[role] || [];
  },

  // Validate if a user has a specific permission (built-in or custom)
  async userHasPermission(userPermissions: string[], customPermissions: CustomPermission[], permissionKey: string): Promise<boolean> {
    // Check built-in permissions
    if (userPermissions.includes(permissionKey)) return true;
    
    // Check custom permissions
    const customPerm = customPermissions.find(p => p.key === permissionKey);
    return !!customPerm;
  },
};

// Default system permissions that cannot be deleted
export const SYSTEM_PERMISSIONS: Omit<CustomPermission, 'id' | 'createdAt'>[] = [
  {
    key: 'dashboard' as any,
    name: 'لوحة التحكم',
    description: 'عرض لوحة التحكم الرئيسية والإحصائيات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق', 'رئيس المجموعة', 'مسؤول القطات'],
  },
  {
    key: 'members' as any,
    name: 'إدارة الأعضاء',
    description: 'إضافة، تعديل، أرشفة، استيراد الأعضاء',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'groups' as any,
    name: 'إدارة المجموعات',
    description: 'إنشاء، تعديل، نقل أعضاء بين المجموعات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'subscriptions' as any,
    name: 'الاشتراكات والرسوم',
    description: 'إدارة السنوات المالية، الرسوم، إنشاء المستحقات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'payments' as any,
    name: 'سجل السداد',
    description: 'تسجيل وتعديل المدفوعات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'overdue' as any,
    name: 'المتأخرات',
    description: 'متابعة المستحقات المتأخرة',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق', 'رئيس المجموعة'],
  },
  {
    key: 'qittat' as any,
    name: 'القطات',
    description: 'إدارة القطات والمساهمات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق', 'مسؤول القطات'],
  },
  {
    key: 'marriage-aid' as any,
    name: 'معونة الزواج',
    description: 'تسجيل واعتماد معونات الزواج',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'expenses' as any,
    name: 'مصروفات الصندوق',
    description: 'تسجيل، تعديل، عكس المصروفات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'reports' as any,
    name: 'التقارير والكشوفات',
    description: 'عرض وتصدير التقارير المالية',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق', 'رئيس المجموعة'],
  },
  {
    key: 'users' as any,
    name: 'المستخدمون والصلاحيات',
    description: 'إدارة حسابات المستخدمين والصلاحيات',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'settings' as any,
    name: 'إعدادات النظام',
    description: 'تعديل إعدادات الصندوق، النسخ الاحتياطي',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'audit-logs' as any,
    name: 'سجل التدقيق',
    description: 'عرض سجل العمليات الحساسة',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
  {
    key: 'cash-transactions' as any,
    name: 'دفتر الحركات النقدية',
    description: 'عرض السجل الموحد للأموال الداخلة والخارجة',
    createdBy: 'system',
    isSystem: true,
    availableForRoles: ['مدير الصندوق'],
  },
];