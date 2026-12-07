import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import {
  signOut,
  onAuthStateChanged,
  User,
  updatePassword,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  collection,
  query,
  where,
  getDocs,
  limit,
  updateDoc,
  onSnapshot,
} from 'firebase/firestore';
import { auth, db } from '../config/firebase';
import { PageId, SessionUser } from '../types';
import { hashPassword, firestoreService, setCurrentActor } from '../services/firestore';
import { canAccessPage, sanitizePermissionsForRole } from '../services/rbac';

interface AuthContextType {
  user: SessionUser | null;
  loading: boolean;
  authInitialized: boolean;
  isLoggingIn: boolean;
  isLoggingOut: boolean;
  globalLoading: boolean;
  setGlobalLoading: (loading: boolean) => void;
  login: (username: string, password: string) => Promise<{ ok: boolean; error?: string; mustChangePassword?: boolean }>;
  logout: () => Promise<void>;
  changePasswordForced: (newPassword: string) => Promise<{ success: boolean; message: string }>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  hasPermission: (page: PageId) => boolean;
  refreshUser: () => Promise<void>;
}

function toTimestampMillis(val: any): number | null {
  if (!val) return null;
  if (typeof val.toMillis === 'function') return val.toMillis();
  if (typeof val.toDate === 'function') return val.toDate().getTime();
  if (val instanceof Date) return val.getTime();
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : null;
}

async function isSessionRevoked(firebaseUser: User, userData: Record<string, any>): Promise<boolean> {
  const revokedMs = toTimestampMillis(userData.sessions_revoked_at);
  if (!revokedMs) return false;
  try {
    const tokenResult = await firebaseUser.getIdTokenResult();
    const authTimeMs = Date.parse(tokenResult.authTime);
    if (!Number.isFinite(authTimeMs)) return true;
    // Allow 5s tolerance for clock/serverTimestamp skew on fresh sign-in
    return revokedMs > authTimeMs + 5000;
  } catch {
    return true;
  }
}

async function buildSessionUserFromDoc(
  docId: string,
  userData: Record<string, any>
): Promise<SessionUser> {
  let groupId = userData.group_id || undefined;
  let groupName = userData.group_name || '';

  if (userData.role === 'رئيس المجموعة' && (!groupId || groupId === '')) {
    try {
      const groupsRef = collection(db, 'groups');
      const q = query(groupsRef, where('leader_user_id', '==', docId), limit(1));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const groupData = snap.docs[0].data();
        groupId = snap.docs[0].id;
        groupName = groupData.name || '';
      }
    } catch (healError) {
      console.error('[AuthContext] Self-healing failed:', healError);
    }
  }

  const createdAt = userData.created_at?.toDate?.()?.toISOString().split('T')[0] ?? '';

  return {
    id: docId,
    uid: docId,
    name: userData.name,
    username: userData.username,
    role: userData.role,
    groupId,
    groupName,
    linkedMemberId: userData.linked_member_id || undefined,
    linkedMemberName: userData.linked_member_name || undefined,
    permissions: sanitizePermissionsForRole(userData.role, (userData.permissions ?? []) as PageId[]),
    status: userData.status,
    createdAt,
    mustChangePassword: userData.must_change_password === true,
  };
}

async function loadUserDataFromFirestore(firebaseUser: User): Promise<SessionUser | null> {
  try {
    let userDoc = await getDoc(doc(db, 'system_users', firebaseUser.uid));

    if (!userDoc.exists() && firebaseUser.email?.includes('@')) {
      const username = firebaseUser.email.split('@')[0].split('+')[0].toLowerCase();
      const byUsername = await firestoreService.getUserByUsername(username);
      if (byUsername) {
        userDoc = await getDoc(doc(db, 'system_users', byUsername.id));
      }
    }

    if (!userDoc?.exists()) return null;

    const userData = userDoc.data();
    if (userData.status === 'معطل') {
      await signOut(auth).catch(() => {});
      return null;
    }

    if (await isSessionRevoked(firebaseUser, userData)) {
      console.log('[AuthContext] Sessions revoked for user, forcing logout:', firebaseUser.uid);
      await signOut(auth).catch(() => {});
      return null;
    }

    return await buildSessionUserFromDoc(userDoc.id, userData);
  } catch (error) {
    console.error('Error loading user data:', error);
    return null;
  }
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [globalLoading, setGlobalLoading] = useState(false);
  const loginInProgressRef = useRef(false);

  // Sync active actor into firestoreService whenever user changes
  useEffect(() => {
    setCurrentActor(user);
  }, [user]);

  const loadUserDataFromFirebase = useCallback(async (firebaseUser: User | null) => {
    if (firebaseUser) {
      const userData = await loadUserDataFromFirestore(firebaseUser);
      setCurrentActor(userData);
      setUser(userData);
    } else {
      setCurrentActor(null);
      setUser(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    let authListenerFired = false;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!mounted) return;
      authListenerFired = true;
      if (loginInProgressRef.current) {
        return;
      }

      await loadUserDataFromFirebase(firebaseUser);
      if (mounted) {
        setAuthInitialized(true);
      }
    });

    const fallbackTimer = setTimeout(() => {
      if (mounted && !authListenerFired) {
        console.log('[AuthContext] onAuthStateChanged fallback triggered');
        setCurrentActor(null);
        setUser(null);
        setLoading(false);
        setAuthInitialized(true);
      }
    }, 5000);

    return () => {
      mounted = false;
      clearTimeout(fallbackTimer);
      unsubscribe();
    };
  }, [loadUserDataFromFirebase]);

  // Live security watcher: force logout immediately if account is disabled or sessions revoked
  useEffect(() => {
    if (!user?.id || isLoggingIn) return;
    const userRef = doc(db, 'system_users', user.id);
    const unsub = onSnapshot(
      userRef,
      async (snap) => {
        if (loginInProgressRef.current) return;
        if (!snap.exists()) {
          await signOut(auth).catch(() => {});
          setCurrentActor(null);
          setUser(null);
          return;
        }
        const data = snap.data();
        if (data.status === 'معطل') {
          await signOut(auth).catch(() => {});
          setCurrentActor(null);
          setUser(null);
          return;
        }
        const fbUser = auth.currentUser;
        if (fbUser && (await isSessionRevoked(fbUser, data))) {
          await signOut(auth).catch(() => {});
          setCurrentActor(null);
          setUser(null);
          return;
        }
        const updatedSession = await buildSessionUserFromDoc(snap.id, data);
        setCurrentActor(updatedSession);
        setUser((prev) => {
          if (!prev) return prev;
          const samePerms =
            prev.role === updatedSession.role &&
            prev.groupId === updatedSession.groupId &&
            prev.linkedMemberId === updatedSession.linkedMemberId &&
            prev.status === updatedSession.status &&
            prev.mustChangePassword === updatedSession.mustChangePassword &&
            JSON.stringify(prev.permissions) === JSON.stringify(updatedSession.permissions);
          return samePerms ? prev : updatedSession;
        });
      },
      () => {
        // Ignore transient snapshot errors
      }
    );
    return () => unsub();
  }, [user?.id, isLoggingIn]);

  const login = async (
    username: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; mustChangePassword?: boolean }> => {
    loginInProgressRef.current = true;
    try {
      setIsLoggingIn(true);
      setGlobalLoading(true);

      const cleanUsername = username.trim().toLowerCase();
      if (!cleanUsername || !password) {
        setIsLoggingIn(false);
        setGlobalLoading(false);
        return { ok: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور' };
      }

      const baseEmail = `${cleanUsername}@supervision-fund.local`;
      let firebaseUid: string | null = null;
      let matchedUserDocData: Record<string, any> | null = null;
      let matchedDocId: string | null = null;

      // 1. Try Firebase Auth directly first (no pre-auth Firestore query needed for standard accounts)
      try {
        const cred = await signInWithEmailAndPassword(auth, baseEmail, password);
        firebaseUid = cred.user.uid;
        const directSnap = await getDoc(doc(db, 'system_users', firebaseUid));
        if (directSnap.exists()) {
          matchedDocId = directSnap.id;
          matchedUserDocData = directSnap.data();
        }
      } catch (authError: any) {
        const isCredentialError =
          authError?.code === 'auth/user-not-found' ||
          authError?.code === 'auth/wrong-password' ||
          authError?.code === 'auth/invalid-credential';

        if (!isCredentialError) {
          throw authError;
        }
      }

      // 2. If direct Firebase Auth didn't resolve a profile, inspect legacy/migrated profile
      if (!matchedUserDocData) {
        const userData = await firestoreService.getUserByUsername(cleanUsername);
        if (!userData) {
          if (firebaseUid) await signOut(auth).catch(() => {});
          setIsLoggingIn(false);
          setGlobalLoading(false);
          return { ok: false, error: 'بيانات الدخول غير صحيحة' };
        }

        if (userData.status === 'معطل') {
          if (firebaseUid) await signOut(auth).catch(() => {});
          setIsLoggingIn(false);
          setGlobalLoading(false);
          return { ok: false, error: 'هذا الحساب معطل حالياً. يرجى التواصل مع مدير الصندوق.' };
        }

        const userDoc = await getDoc(doc(db, 'system_users', userData.id));
        if (!userDoc.exists()) {
          if (firebaseUid) await signOut(auth).catch(() => {});
          setIsLoggingIn(false);
          setGlobalLoading(false);
          return { ok: false, error: 'بيانات المستخدم غير موجودة' };
        }

        const userDocData = userDoc.data();
        matchedDocId = userDoc.id;
        matchedUserDocData = userDocData;

        // If Firebase Auth hadn't succeeded with baseEmail yet, verify stored hash before migration/migrated sign-in
        if (!firebaseUid) {
          const passwordHash = await hashPassword(password);
          const storedHash = userDocData.password_hash;
          if (!storedHash || storedHash !== passwordHash) {
            setIsLoggingIn(false);
            setGlobalLoading(false);
            return { ok: false, error: 'بيانات الدخول غير صحيحة' };
          }

          let migrationEmail: string | null = userDocData.firebase_auth_email || null;
          if (migrationEmail) {
            try {
              const cred = await signInWithEmailAndPassword(auth, migrationEmail, password);
              firebaseUid = cred.user.uid;
            } catch (storedEmailError: any) {
              console.warn('[AuthContext] Stored migration email failed:', storedEmailError?.code);
              migrationEmail = null;
            }
          }

          if (!firebaseUid) {
            try {
              migrationEmail = `${cleanUsername}+migrated@supervision-fund.local`;
              try {
                const cred = await createUserWithEmailAndPassword(auth, migrationEmail, password);
                firebaseUid = cred.user.uid;
              } catch (createError: any) {
                if (createError.code === 'auth/email-already-in-use') {
                  try {
                    const cred = await signInWithEmailAndPassword(auth, migrationEmail, password);
                    firebaseUid = cred.user.uid;
                  } catch {
                    migrationEmail = `${cleanUsername}+migrated${Date.now()}@supervision-fund.local`;
                    const cred = await createUserWithEmailAndPassword(auth, migrationEmail, password);
                    firebaseUid = cred.user.uid;
                  }
                } else {
                  throw createError;
                }
              }
            } catch (createError) {
              console.error('Failed to sync Firebase Auth account:', createError);
              throw new Error('تعذر التحقق من حساب المصادقة. تواصل مع مدير الصندوق.');
            }
          }

          if (firebaseUid && matchedDocId !== firebaseUid) {
            try {
              const newDocRef = doc(db, 'system_users', firebaseUid);
              const newDocSnap = await getDoc(newDocRef);
              if (!newDocSnap.exists()) {
                await setDoc(newDocRef, {
                  ...userDocData,
                  password_hash: userDocData.password_hash,
                  updated_at: serverTimestamp(),
                  last_login_at: serverTimestamp(),
                  sessions_revoked_at: null,
                  firebase_auth_email: migrationEmail,
                  role: userDocData.role || 'رئيس المجموعة',
                  status: userDocData.status || 'نشط',
                  group_id: userDocData.group_id || userDocData.groupId || null,
                  group_name: userDocData.group_name || userDocData.groupName || '',
                  linked_member_id: userDocData.linked_member_id || null,
                  linked_member_name: userDocData.linked_member_name || null,
                  permissions: userDocData.permissions || [],
                  username: userDocData.username,
                  name: userDocData.name,
                });

                await deleteDoc(doc(db, 'system_users', matchedDocId));

                try {
                  const groupsRef = collection(db, 'groups');
                  const groupQuery = query(groupsRef, where('leader_user_id', '==', matchedDocId), limit(1));
                  const groupSnap = await getDocs(groupQuery);
                  if (!groupSnap.empty) {
                    await updateDoc(doc(db, 'groups', groupSnap.docs[0].id), {
                      leader_user_id: firebaseUid,
                      updated_at: serverTimestamp(),
                    });
                  }
                } catch (groupUpdateError) {
                  console.error('[AuthContext] Failed to update group leader_user_id:', groupUpdateError);
                }

                matchedDocId = firebaseUid;
              }
            } catch (migrationError) {
              console.error('[AuthContext] Migration failed:', migrationError);
            }
          }
        }
      }

      if (!matchedUserDocData || !matchedDocId) {
        await signOut(auth).catch(() => {});
        setIsLoggingIn(false);
        setGlobalLoading(false);
        return { ok: false, error: 'بيانات الدخول غير صحيحة' };
      }

      if (matchedUserDocData.status === 'معطل') {
        await signOut(auth).catch(() => {});
        setIsLoggingIn(false);
        setGlobalLoading(false);
        return { ok: false, error: 'هذا الحساب معطل حالياً. يرجى التواصل مع مدير الصندوق.' };
      }

      // Record verified login timestamp (do NOT let client clear sessions_revoked_at; fresh authTime handles validity)
      try {
        await updateDoc(doc(db, 'system_users', matchedDocId), {
          last_login_at: serverTimestamp(),
        });
      } catch {
        // Non-fatal if rules restrict optional field update
      }

      const sessionUser = await buildSessionUserFromDoc(matchedDocId, matchedUserDocData);
      setCurrentActor(sessionUser);
      setUser(sessionUser);
      setIsLoggingIn(false);
      setGlobalLoading(false);
      loginInProgressRef.current = false;

      // Audit login asynchronously
      firestoreService.logAuditAction({
        action: 'login',
        performedByUid: sessionUser.uid,
        performedByName: sessionUser.name,
        performedByRole: sessionUser.role,
        targetUserId: sessionUser.uid,
        targetEntityType: 'system_user',
        targetEntityId: sessionUser.uid,
        details: { username: sessionUser.username },
      }).catch(() => {});

      return { ok: true, mustChangePassword: sessionUser.mustChangePassword };
    } catch (error: any) {
      console.error('Login error:', error);
      loginInProgressRef.current = false;
      setIsLoggingIn(false);
      setGlobalLoading(false);
      setLoading(false);

      let errorMessage = 'حدث خطأ أثناء تسجيل الدخول';

      if (
        error?.code === 'unavailable' ||
        error?.code === 'deadline-exceeded' ||
        error?.message?.includes('network') ||
        error?.message?.includes('offline') ||
        !navigator.onLine
      ) {
        errorMessage = 'تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت.';
      } else if (error?.code === 'auth/operation-not-allowed' || error?.code === 'auth/configuration-not-found') {
        errorMessage = 'مزود تسجيل الدخول بالبريد وكلمة المرور (Email/Password) غير مفعّل في Firebase Console لمشروعك الحالي.';
      } else if (error?.code === 'auth/too-many-requests') {
        errorMessage = 'تم تجاوز عدد محاولات الدخول المسموح بها. يرجى الانتظار والمحاولة لاحقاً.';
      } else if (error?.code === 'permission-denied') {
        errorMessage = 'لا يوجد صلاحية للوصول. تواصل مع مدير الصندوق.';
      } else if (error?.code === 'failed-precondition') {
        errorMessage = 'يتطلب النظام فهرساً في قاعدة البيانات. تواصل مع مدير النظام.';
      } else if (error?.message) {
        errorMessage = error.message;
      }

      return { ok: false, error: errorMessage };
    }
  };

  const logout = async (): Promise<void> => {
    setIsLoggingOut(true);
    const minTransition = new Promise((resolve) => setTimeout(resolve, 650));
    const actor = user;
    try {
      if (actor) {
        await firestoreService.logAuditAction({
          action: 'logout',
          performedByUid: actor.uid,
          performedByName: actor.name,
          performedByRole: actor.role,
          targetUserId: actor.uid,
          targetEntityType: 'system_user',
          targetEntityId: actor.uid,
          details: { username: actor.username },
        }).catch(() => {});
      }
      setCurrentActor(null);
      await signOut(auth).catch((authError) => {
        console.warn('Failed to sign out of Firebase Auth:', authError);
      });
      await minTransition;
    } finally {
      setCurrentActor(null);
      setUser(null);
      setIsLoggingOut(false);
    }
  };

  const changePasswordForced = async (newPassword: string): Promise<{ success: boolean; message: string }> => {
    const currentUser = auth.currentUser;
    if (!currentUser) return { success: false, message: 'لا يوجد مستخدم مسجل دخول.' };
    if (newPassword.length < 8) {
      return { success: false, message: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.' };
    }

    try {
      await updatePassword(currentUser, newPassword);
      const newHash = await hashPassword(newPassword);
      await updateDoc(doc(db, 'system_users', currentUser.uid), {
        password_hash: newHash,
        must_change_password: false,
        updated_at: serverTimestamp(),
      });

      setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : null));
      return { success: true, message: 'تم تغيير كلمة المرور بنجاح.' };
    } catch (error: any) {
      let message = 'فشل تغيير كلمة المرور';
      if (error.code === 'auth/weak-password') message = 'كلمة المرور الجديدة ضعيفة جداً';
      else if (error.code === 'auth/requires-recent-login') message = 'يرجى تسجيل الدخول مرة أخرى ثم المحاولة';
      return { success: false, message };
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
    const currentUser = user;
    if (!currentUser) return { success: false, message: 'لا يوجد مستخدم مسجل دخول.' };
    if (newPassword.length < 8) {
      return { success: false, message: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل.' };
    }

    try {
      const userDoc = await getDoc(doc(db, 'system_users', currentUser.uid));
      if (!userDoc.exists()) {
        return { success: false, message: 'المستخدم غير موجود في قاعدة البيانات.' };
      }

      const userData = userDoc.data();
      const currentHash = await hashPassword(currentPassword);
      if (userData.password_hash !== currentHash) {
        return { success: false, message: 'كلمة المرور الحالية غير صحيحة' };
      }

      const migrationEmail =
        userData.firebase_auth_email || `${currentUser.username.toLowerCase()}@supervision-fund.local`;
      try {
        await signInWithEmailAndPassword(auth, migrationEmail, currentPassword);
      } catch (reauthError: any) {
        if (
          reauthError.code === 'auth/user-not-found' ||
          reauthError.code === 'auth/wrong-password' ||
          reauthError.code === 'auth/invalid-credential'
        ) {
          try {
            const baseEmail = `${currentUser.username.toLowerCase()}@supervision-fund.local`;
            await signInWithEmailAndPassword(auth, baseEmail, currentPassword);
          } catch (baseError) {
            console.error('[AuthContext] Re-authentication failed:', baseError);
            return { success: false, message: 'فشل التحقق من كلمة المرور الحالية. يرجى تسجيل الدخول مرة أخرى.' };
          }
        } else {
          throw reauthError;
        }
      }

      try {
        await updatePassword(auth.currentUser!, newPassword);
      } catch (authError: any) {
        return { success: false, message: 'فشل تحديث كلمة المرور في نظام المصادقة: ' + (authError?.message || 'خطأ غير معروف') };
      }

      const newHash = await hashPassword(newPassword);
      await updateDoc(doc(db, 'system_users', currentUser.uid), {
        password_hash: newHash,
        updated_at: serverTimestamp(),
      });

      await logout();
      return { success: true, message: 'تم تغيير كلمة المرور بنجاح. يرجى تسجيل الدخول مجدداً.' };
    } catch (error: any) {
      console.error('Change password error:', error);
      let message = 'فشل تغيير كلمة المرور';
      if (error?.code === 'permission-denied') message = 'لا يوجد صلاحية لتحديث كلمة المرور';
      else if (error?.code === 'unavailable' || error?.code === 'deadline-exceeded') {
        message = 'تعذر الاتصال بالخادم، تحقق من اتصالك';
      } else if (error?.message) {
        message = error.message;
      }
      return { success: false, message };
    }
  };

  const hasPermission = (page: PageId): boolean => {
    return canAccessPage(user, page);
  };

  const refreshUser = async (): Promise<void> => {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const userData = await loadUserDataFromFirestore(currentUser);
      setUser(userData);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authInitialized,
        isLoggingIn,
        isLoggingOut,
        globalLoading,
        setGlobalLoading,
        login,
        logout,
        changePasswordForced,
        changePassword,
        hasPermission,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}