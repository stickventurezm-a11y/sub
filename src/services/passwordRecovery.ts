import { doc, updateDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { db } from '../config/firebase';
import { getAuth, updatePassword, signInWithEmailAndPassword } from 'firebase/auth';
import { hashPassword } from './firestore';

// Generate cryptographically secure temporary password
export function generateTemporaryPassword(length = 12): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, v => charset[v % charset.length]).join('');
}

// Generate secure recovery token
export function generateRecoveryToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

// Hash recovery token for storage
export async function hashRecoveryToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token + 'recovery-salt-2024');
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function assertCallerIsFundManager(adminId?: string): Promise<{ ok: true; uid: string } | { ok: false; error: string }> {
  const auth = getAuth();
  const effectiveUid = adminId || auth.currentUser?.uid;
  if (!effectiveUid) {
    return { ok: false, error: 'غير مصرح: يجب تسجيل الدخول كمدير الصندوق' };
  }
  const callerSnap = await getDoc(doc(db, 'system_users', effectiveUid));
  if (!callerSnap.exists()) {
    return { ok: false, error: 'غير مصرح: ملف المستخدم غير موجود' };
  }
  const caller = callerSnap.data();
  if (caller.status !== 'نشط' || caller.role !== 'مدير الصندوق') {
    return { ok: false, error: 'غير مصرح: هذه العملية متاحة لمدير الصندوق فقط' };
  }
  return { ok: true, uid: effectiveUid };
}

// Admin: Reset user password with temporary password
export async function adminResetPassword(
  adminId: string,
  targetUserId: string,
  options?: { temporaryPassword?: string }
): Promise<{ ok: boolean; temporaryPassword?: string; error?: string }> {
  try {
    const authCheck = await assertCallerIsFundManager(adminId);
    if (!authCheck.ok) {
      return { ok: false, error: authCheck.error };
    }

    const userRef = doc(db, 'system_users', targetUserId);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      return { ok: false, error: 'المستخدم غير موجود' };
    }
    
    const userData = userSnap.data();
    
    if (userData.status === 'معطل') {
      return { ok: false, error: 'لا يمكن إعادة تعيين كلمة مرور لحساب معطل' };
    }
    
    const temporaryPassword = options?.temporaryPassword || generateTemporaryPassword(12);
    const passwordHash = await hashPassword(temporaryPassword);
    const mustChangePassword = true;
    const now = serverTimestamp();
    
    // Update password hash, set force change flag, AND mark sessions as revoked
    await updateDoc(userRef, {
      password_hash: passwordHash,
      must_change_password: mustChangePassword,
      updated_at: now,
      sessions_revoked_at: now,
    });

    await logPasswordRecoveryAudit(authCheck.uid, targetUserId, 'admin_reset', true);
    
    return { ok: true, temporaryPassword };
  } catch (error) {
    console.error('Admin reset password error:', error);
    return { ok: false, error: 'فشل إعادة تعيين كلمة المرور' };
  }
}

// Admin: Set specific password for user (admin chooses the password)
export async function adminSetPassword(
  adminId: string,
  targetUserId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const authCheck = await assertCallerIsFundManager(adminId);
    if (!authCheck.ok) {
      return { ok: false, error: authCheck.error };
    }

    const userRef = doc(db, 'system_users', targetUserId);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      return { ok: false, error: 'المستخدم غير موجود' };
    }
    
    const userData = userSnap.data();
    
    if (userData.status === 'معطل') {
      return { ok: false, error: 'لا يمكن تغيير كلمة مرور لحساب معطل' };
    }
    
    // Validate new password strength
    if (newPassword.length < 8) {
      return { ok: false, error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' };
    }
    
    const passwordHash = await hashPassword(newPassword);
    const now = serverTimestamp();
    
    // Update password hash, clear force change flag, AND mark sessions as revoked
    await updateDoc(userRef, {
      password_hash: passwordHash,
      must_change_password: false,
      updated_at: now,
      sessions_revoked_at: now,
    });

    await logPasswordRecoveryAudit(authCheck.uid, targetUserId, 'admin_reset', true);
    
    return { ok: true };
  } catch (error) {
    console.error('Admin set password error:', error);
    return { ok: false, error: 'فشل تعيين كلمة المرور' };
  }
}

// User: Change password with current password verification (for forced change)
export async function changePasswordWithCurrent(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Verify current password against stored hash
    const userRef = doc(db, 'system_users', userId);
    const userSnap = await getDoc(userRef);
    
    if (!userSnap.exists()) {
      return { ok: false, error: 'المستخدم غير موجود' };
    }
    
    const userData = userSnap.data();
    const currentHash = await hashPassword(currentPassword);
    
    if (userData.password_hash !== currentHash) {
      return { ok: false, error: 'كلمة المرور الحالية غير صحيحة' };
    }
    
    // Validate new password strength
    if (newPassword.length < 8) {
      return { ok: false, error: 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' };
    }
    
    const newHash = await hashPassword(newPassword);
    
    // Update password and clear force change flag
    await updateDoc(userRef, {
      password_hash: newHash,
      must_change_password: false,
      updated_at: serverTimestamp(),
    });
    
    // Also update Firebase Auth password if user is current user
    const auth = getAuth();
    if (auth.currentUser?.uid === userId) {
      try {
        // Re-authenticate first
        const email = `${userData.username}@supervision-fund.local`;
        await signInWithEmailAndPassword(auth, email, currentPassword);
        await updatePassword(auth.currentUser, newPassword);
      } catch (authError) {
        console.warn('Firebase Auth password update failed:', authError);
        // Don't fail the whole operation if Firebase Auth update fails
      }
    }
    
    // Invalidate all sessions except current (optional - could be enhanced)
    await logPasswordRecoveryAudit(userId, userId, 'change_password', true);
    
    return { ok: true };
  } catch (error) {
    console.error('Change password error:', error);
    await logPasswordRecoveryAudit(userId, userId, 'change_password', false, error instanceof Error ? error.message : 'Unknown error');
    return { ok: false, error: 'فشل تغيير كلمة المرور' };
  }
}

// User: Request password reset (self-service - shows admin contact info since no email/SMS)
export async function requestPasswordReset(username: string): Promise<{ ok: boolean; message: string }> {
  // We don't reveal if user exists - always return same message
  // In a real system with email, this would send a reset link
  // Here we inform user to contact admin
  return { 
    ok: true, 
    message: 'إذا كان الحساب موجوداً، يرجى التواصل مع مدير الصندوق لإعادة تعيين كلمة المرور. لا يمكن استعادة كلمة المرور ذاتياً في النظام الحالي.' 
  };
}

// Audit logging for password recovery actions
async function logPasswordRecoveryAudit(
  performedById: string,
  targetUserId: string,
  action: 'admin_reset' | 'change_password' | 'self_request',
  success: boolean,
  error?: string
): Promise<void> {
  try {
    const { collection, addDoc, getDoc, doc } = await import('firebase/firestore');
    
    // Get performer info
    let performedByName = 'غير معروف';
    let performedByRole = 'غير معروف';
    
    if (performedById) {
      const userRef = doc(db, 'system_users', performedById);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        performedByName = userSnap.data().name || 'غير معروف';
        performedByRole = userSnap.data().role || 'غير معروف';
      }
    }
    
    // Get target user info
    let targetUserName = 'غير معروف';
    if (targetUserId) {
      const userRef = doc(db, 'system_users', targetUserId);
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        targetUserName = userSnap.data().name || 'غير معروف';
      }
    }
    
    await addDoc(collection(db, 'audit_logs'), {
      action: `password_${action}`,
      performedByUid: performedById,
      performedByName,
      performedByRole,
      targetUserId,
      targetUserName,
      targetEntityType: 'system_user',
      details: {
        success,
        error: error || null,
      },
      timestamp: serverTimestamp(),
    });
  } catch (auditError) {
    console.error('Failed to log password recovery audit:', auditError);
  }
}

// Check if user must change password
export async function checkMustChangePassword(userId: string): Promise<boolean> {
  try {
    const { doc, getDoc } = await import('firebase/firestore');
    const userRef = doc(db, 'system_users', userId);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) return false;
    return userSnap.data().must_change_password === true;
  } catch {
    return false;
  }
}