import React, { useEffect, useState } from 'react';
import { WifiOff, Wifi } from 'lucide-react';

export function OfflineBanner() {
  const [isOnline, setIsOnline] = useState(true);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setShowBanner(false);
    };

    const handleOffline = () => {
      setIsOnline(false);
      setShowBanner(true);
    };

    setIsOnline(navigator.onLine);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    const interval = setInterval(async () => {
      try {
        const response = await fetch('/favicon.svg', { method: 'HEAD', cache: 'no-cache' });
        if (!response.ok) {
          if (isOnline) handleOffline();
        } else {
          if (!isOnline) handleOnline();
        }
      } catch {
        if (isOnline) handleOffline();
      }
    }, 5000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, [isOnline]);

  if (!showBanner) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[100] flex items-center justify-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] bg-[#123B70]/95 backdrop-blur-sm border-b border-[#2878C8]/50 animate-slide-down"
      role="alert"
      aria-live="assertive"
    >
      <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-4xl">
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-white/15 shrink-0">
          <WifiOff className="w-4 h-4 text-white" aria-hidden="true" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-semibold text-xs sm:text-sm truncate">لا يوجد اتصال بالإنترنت</p>
          <p className="text-white/85 text-[11px] sm:text-xs truncate">
            جاري محاولة إعادة الاتصال... ستتم المزامنة تلقائياً عند عودة الاتصال
          </p>
        </div>
        <div className="flex items-center justify-center w-8 h-8 rounded-full bg-white/15 shrink-0 animate-pulse">
          <Wifi className="w-4 h-4 text-white/85" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}