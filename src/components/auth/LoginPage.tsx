import React, { useState } from 'react';
import { Eye, EyeOff, Lock, User, ArrowLeft, AlertCircle, Loader2 } from 'lucide-react';
import { LogoMark } from '../ui/SharedUI';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';

export function LoginPage() {
  const { login, loading: authLoading, globalLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');

  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim()) {
      setError('يرجى إدخال اسم المستخدم');
      return;
    }
    if (!password) {
      setError('يرجى إدخال كلمة المرور');
      return;
    }

    const result = await login(username.trim(), password);
    if (!result.ok) {
      setError(result.error || 'حدث خطأ في تسجيل الدخول');
      return;
    }

    navigate(from, { replace: true });
  };

  const isLoading = globalLoading || authLoading;

  return (
    <div className="min-h-[100dvh] bg-[#F5F7FA] flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:px-6 sm:py-8 lg:px-10">
        <div className="w-full max-w-5xl flex flex-col lg:flex-row items-center justify-center gap-6 sm:gap-8 lg:gap-12">
          {/* Login Form Section */}
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200/90 p-5 sm:p-8 shadow-[0_8px_30px_rgba(18,59,112,0.06)]">
            <div className="flex flex-col items-center text-center mb-6">
              <LogoMark size={54} />
              <h1 className="mt-4 text-xl sm:text-2xl font-bold text-[#172B45]">
                مرحباً بك في صندوق الإشراف
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-[#5A687A]">
                نظام إدارة الصندوق العائلي – ذوي محسن
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  className="error-message p-3.5 rounded-xl bg-[#DC5555]/10 border border-[#DC5555]/25 text-[#B83838] text-xs font-semibold flex items-start gap-2.5"
                  role="alert"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC5555]" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              <div>
                <label
                  htmlFor="login-username"
                  className="block text-sm font-semibold text-[#172B45] mb-1.5"
                >
                  اسم المستخدم
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="أدخل اسم المستخدم"
                    disabled={isLoading || authLoading}
                    className="w-full min-h-[46px] pr-10 pl-4 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-sm font-semibold text-[#172B45] mb-1.5"
                >
                  كلمة المرور
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5A687A] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="أدخل كلمة المرور"
                    disabled={isLoading || authLoading}
                    className="w-full min-h-[46px] pr-10 pl-12 rounded-xl border border-slate-200 bg-[#F8FAFC] text-sm text-[#172B45] focus:bg-white focus:outline-none focus:border-[#2878C8] focus:ring-2 focus:ring-[#2878C8]/15 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    disabled={isLoading || authLoading}
                    className="absolute left-1 top-1/2 -translate-y-1/2 text-[#5A687A] hover:text-[#172B45] disabled:opacity-50 disabled:cursor-not-allowed min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center cursor-pointer"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoading || authLoading}
                className="w-full min-h-[48px] rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoading || authLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>جاري الدخول...</span>
                  </>
                ) : (
                  <>
                    <span>تسجيل الدخول</span>
                    <ArrowLeft className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Section Divider */}
          <div
            className="w-full max-w-md h-px bg-slate-200/90 lg:w-px lg:h-auto lg:self-stretch lg:my-6"
            aria-hidden="true"
          />

          {/* Executive Info Section */}
          <div className="w-full max-w-md lg:max-w-sm flex flex-col gap-4 text-center lg:text-right text-[#172B45] px-1">
            <div>
              <h2 className="text-lg sm:text-2xl font-bold leading-snug text-[#123B70]">
                إدارة مالية عائلية منظمة وشفافية
              </h2>
              <p className="mt-2 text-xs sm:text-sm text-[#5A687A] leading-relaxed">
                منصة إدارية متكاملة لمتابعة اشتراكات الأعضاء السنوية والشهرية، تنظيم المجموعات،
                إدارة القطات ومعونة الزواج، وإصدار التقارير المالية الدقيقة.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Page Footer */}
      <footer className="border-t border-slate-200/80 bg-white/80 py-3.5 px-4 text-center text-xs text-[#5A687A]">
        جميع الحقوق محفوظة لصندوق الإشراف – ذوي محسن © 2026
      </footer>
    </div>
  );
}