import React, { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck, Loader2, ArrowLeft, AlertCircle, CheckCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { StatusIndicator } from '../ui/SharedUI';

export function ForcedPasswordChangePage() {
  const { user, changePasswordForced, logout } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [strength, setStrength] = useState<'weak' | 'medium' | 'strong'>('weak');

  const strengthLabels: Record<'weak' | 'medium' | 'strong', string> = {
    weak: 'ضعيفة',
    medium: 'متوسطة',
    strong: 'قوية'
  };

  const strengthColors: Record<'weak' | 'medium' | 'strong', string> = {
    weak: '#DC5555',
    medium: '#D97706',
    strong: '#16A36A'
  };

  const calculateStrength = (pwd: string) => {
    if (pwd.length < 8) return 'weak';
    const hasUpper = /[A-Z]/.test(pwd);
    const hasLower = /[a-z]/.test(pwd);
    const hasNumber = /\d/.test(pwd);
    const hasSymbol = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pwd);
    const score = [hasUpper, hasLower, hasNumber, hasSymbol].filter(Boolean).length;
    if (score <= 1) return 'weak';
    if (score <= 3) return 'medium';
    return 'strong';
  };

  const handleNewPasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setNewPassword(val);
    setStrength(calculateStrength(val));
  };

  const validateForm = () => {
    if (!currentPassword) {
      setError('يرجى إدخال كلمة المرور الحالية');
      return false;
    }
    if (!newPassword) {
      setError('يرجى إدخال كلمة المرور الجديدة');
      return false;
    }
    if (newPassword.length < 8) {
      setError('كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل');
      return false;
    }
    if (strength === 'weak') {
      setError('كلمة المرور ضعيفة، أضف أحرف كبيرة وصغيرة وأرقام ورموز');
      return false;
    }
    if (newPassword !== confirmPassword) {
      setError('كلمة المرور الجديدة وتأكيدها غير متطابقين');
      return false;
    }
    if (currentPassword === newPassword) {
      setError('كلمة المرور الجديدة يجب أن تختلف عن الحالية');
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!validateForm()) return;

    setIsLoading(true);
    try {
      const result = await changePasswordForced(newPassword);
      if (result.success) {
        setSuccess(true);
        setError('');
        setTimeout(() => {
          navigate('/dashboard', { replace: true });
        }, 1500);
      } else {
        setError(result.message);
      }
    } catch {
      setError('حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F5F7FA] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex-1 flex items-center justify-center px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-8 shadow-[0_8px_30px_rgba(18,59,112,0.06)]">
          {/* Header */}
          <div className="flex flex-col items-center text-center mb-6 sm:mb-8">
            <div className="w-16 h-16 rounded-2xl bg-[#EAF3FC] flex items-center justify-center mb-4">
              <ShieldCheck className="w-8 h-8 text-[#2878C8]" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#172B45]">
              تغيير كلمة المرور مطلوب
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-[#5A687A] leading-relaxed">
              يجب تغيير كلمة المرور الحالية قبل المتابعة. هذا إجراء أمني لحماية حسابك.
            </p>
          </div>

          {/* User Info */}
          <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200/80 mb-6">
            <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
              <div className="w-10 h-10 rounded-xl bg-[#EAF3FC] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#2878C8]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-[#172B45] truncate">{user?.name}</p>
                <p className="text-xs text-[#5A687A] truncate" dir="ltr">@{user?.username}</p>
              </div>
              <StatusIndicator
                label={user?.role || 'غير معروف'}
                tone={user?.role === 'مدير الصندوق' ? 'info' : user?.role === 'رئيس المجموعة' ? 'warning' : 'success'}
              />
            </div>
          </div>

          {/* Success State */}
          {success && (
            <div className="mb-6 p-4 rounded-xl bg-[#16A36A]/10 border border-[#16A36A]/25 text-[#127C51] text-center">
              <div className="flex items-center justify-center gap-2 mb-2">
                <CheckCircle className="w-5 h-5" />
                <span className="font-semibold">تم تغيير كلمة المرور بنجاح</span>
              </div>
              <p className="text-sm">جاري التوجيه إلى لوحة التحكم...</p>
            </div>
          )}

          {/* Form */}
          {!success && (
            <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-5">
              {error && (
                <div className="error-message p-3.5 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-start gap-2.5" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC5555]" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {/* Current Password */}
              <div>
                <label htmlFor="current-password" className="block text-sm font-semibold text-[#172B45] mb-1.5">
                  كلمة المرور الحالية
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="current-password"
                    type={showCurrent ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="أدخل كلمة المرور الحالية"
                    disabled={isLoading}
                    className="w-full min-h-[46px] pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    autoComplete="current-password"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((v) => !v)}
                    disabled={isLoading}
                    className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={showCurrent ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showCurrent}
                  >
                    {showCurrent ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              {/* New Password */}
              <div>
                <label htmlFor="new-password" className="block text-sm font-semibold text-[#172B45] mb-1.5">
                  كلمة المرور الجديدة
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="new-password"
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={handleNewPasswordChange}
                    placeholder="أدخل كلمة المرور الجديدة (8 أحرف على الأقل)"
                    disabled={isLoading}
                    className="w-full min-h-[46px] pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    disabled={isLoading}
                    className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={showNew ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showNew}
                  >
                    {showNew ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>

                {/* Strength Meter */}
                {newPassword && (
                  <div className="mt-2.5 space-y-1.5">
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className="h-full transition-all duration-300 ease-out"
                        style={{
                          width: strength === 'weak' ? '33%' : strength === 'medium' ? '66%' : '100%',
                          backgroundColor: strengthColors[strength],
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#5A687A]">قوة كلمة المرور</span>
                      <span className="font-semibold" style={{ color: strengthColors[strength] }}>
                        {strengthLabels[strength]}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#5A687A]">
                      {strength === 'weak' && 'أضف: أحرف كبيرة، أرقام، رموز'}
                      {strength === 'medium' && 'جيد، أضف رموز لتصبح قوية'}
                      {strength === 'strong' && 'ممتاز، كلمة مرور قوية'}
                    </p>
                  </div>
                )}
              </div>

              {/* Confirm Password */}
              <div>
                <label htmlFor="confirm-password" className="block text-sm font-semibold text-[#172B45] mb-1.5">
                  تأكيد كلمة المرور الجديدة
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="confirm-password"
                    type={showConfirm ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="أعد إدخال كلمة المرور الجديدة"
                    disabled={isLoading}
                    className="w-full min-h-[46px] pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    disabled={isLoading}
                    className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={showConfirm ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showConfirm}
                  >
                    {showConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
                {confirmPassword && newPassword !== confirmPassword && (
                  <p className="mt-1.5 text-[11px] text-[#B83838] font-medium flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    كلمتا المرور غير متطابقتين
                  </p>
                )}
              </div>

              {/* Security Note */}
              <div className="p-3 rounded-xl bg-[#EAF3FC] border border-[#4A90D9]/30 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#123B70] shrink-0 mt-0.5" />
                <div className="text-xs text-[#123B70] leading-relaxed">
                  <span className="font-semibold">نصيحة أمنية:</span> استخدم كلمة مرور فريدة لا تستخدمها في حسابات أخرى. اجعلها 12 حرفاً على الأقل مع خلط الأحرف والأرقام والرموز.
                </div>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[48px] rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الحفظ...</span>
                  </>
                ) : (
                  <>
                    <span>حفظ وتغيير كلمة المرور</span>
                    <ArrowLeft className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Footer */}
          <div className="mt-6 pt-4 border-t border-slate-200/80 text-center">
            <button
              type="button"
              onClick={logout}
              className="min-h-[44px] px-4 rounded-xl text-xs font-semibold text-[#5A687A] hover:text-[#B83838] hover:bg-[#DC5555]/5 transition-colors inline-flex items-center justify-center cursor-pointer"
            >
              تسجيل الخروج
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}