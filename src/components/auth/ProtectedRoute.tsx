import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { canAccessPage, getDefaultLandingPage } from '../../services/rbac';
import { PageId } from '../../types';

interface ProtectedRouteProps {
  requiredPermission?: PageId | string;
}

export function ProtectedRoute({ requiredPermission }: ProtectedRouteProps) {
  const { user, loading, logout } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#F5F7FA] px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="flex flex-col items-center gap-3.5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/90 shadow-sm flex items-center justify-center">
            <Loader2 className="w-6 h-6 text-[#2878C8] animate-spin" />
          </div>
          <p className="text-sm font-semibold text-[#5A687A]">جاري التحقق من الصلاحيات...</p>
        </div>
      </div>
    );
  }

  if (!user || user.status !== 'نشط') {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role === 'رئيس المجموعة' && !user.groupId) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-6 sm:p-8 max-w-lg mx-auto my-8 text-center space-y-4 shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
        <div className="w-12 h-12 rounded-2xl bg-[#E99A35]/15 text-[#A6630C] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-[#172B45]">حساب رئيس المجموعة غير مرتبط بمجموعة حالياً</h2>
        <p className="text-sm text-[#5A687A] leading-relaxed">
          تم إلغاء تعيين هذا الحساب عن مجموعته أو لم يتم ربطه بمجموعة بعد. يرجى التواصل مع مدير الصندوق لتعيين مجموعة لك.
        </p>
        <button
          type="button"
          onClick={() => void logout()}
          className="min-h-[44px] px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    );
  }

  if (requiredPermission && !canAccessPage(user, requiredPermission as PageId)) {
    const fallbackPath = `/${getDefaultLandingPage(user)}`;
    return <Navigate to={fallbackPath} replace />;
  }

  return <Outlet />;
}

export function PublicRoute() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#F5F7FA] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200/90 shadow-sm flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-[#2878C8] animate-spin" />
        </div>
      </div>
    );
  }

  if (user && user.status === 'نشط') {
    return <Navigate to={`/${getDefaultLandingPage(user)}`} replace />;
  }

  return <Outlet />;
}