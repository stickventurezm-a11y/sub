import React, { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react';

export type LoadingStage = 
  | 'idle'
  | 'auth'
  | 'settings'
  | 'members'
  | 'groups'
  | 'subscriptions'
  | 'payments'
  | 'qittat'
  | 'marriageAids'
  | 'expenses'
  | 'cashTransactions'
  | 'auditLogs'
  | 'users'
  | 'memberDirectory'
  | 'complete'
  | 'error';

export interface LoadingStageConfig {
  key: LoadingStage;
  label: string;
  weight: number;
}

export const LOADING_STAGES: LoadingStageConfig[] = [
  { key: 'auth', label: 'مصادقة الجلسة', weight: 5 },
  { key: 'settings', label: 'إعدادات الصندوق', weight: 5 },
  { key: 'members', label: 'الأعضاء', weight: 20 },
  { key: 'groups', label: 'المجموعات', weight: 10 },
  { key: 'subscriptions', label: 'الاشتراكات والرسوم', weight: 10 },
  { key: 'payments', label: 'سجل السداد', weight: 15 },
  { key: 'qittat', label: 'القطات', weight: 5 },
  { key: 'marriageAids', label: 'معونة الزواج', weight: 5 },
  { key: 'expenses', label: 'المصروفات', weight: 10 },
  { key: 'cashTransactions', label: 'الحركات النقدية', weight: 5 },
  { key: 'auditLogs', label: 'سجل التدقيق', weight: 5 },
  { key: 'users', label: 'المستخدمون', weight: 5 },
  { key: 'memberDirectory', label: 'دليل الأعضاء', weight: 5 },
];

const TOTAL_WEIGHT = LOADING_STAGES.reduce((sum, s) => sum + s.weight, 0);

interface GlobalLoadingContextType {
  isLoading: boolean;
  currentStage: LoadingStage;
  progress: number;
  error: string | null;
  startLoading: (operationKey?: string, options?: { showOverlay?: boolean; minDuration?: number }) => void;
  completeStage: (stage: LoadingStage) => void;
  setError: (error: string | null) => void;
  reset: () => void;
  resetSessionLoading: () => void;
  operationKey: string | null;
  hasCompletedInitialLoad: boolean;
}

const GlobalLoadingContext = createContext<GlobalLoadingContextType | undefined>(undefined);

const DEFAULT_CONTEXT: GlobalLoadingContextType = {
  isLoading: false,
  currentStage: 'idle',
  progress: 0,
  error: null,
  startLoading: () => {},
  completeStage: () => {},
  setError: () => {},
  reset: () => {},
  resetSessionLoading: () => {},
  operationKey: null,
  hasCompletedInitialLoad: true,
};

const STAGE_ORDER: LoadingStage[] = LOADING_STAGES.map(s => s.key);

export function GlobalLoadingProvider({ children }: { children: ReactNode }) {
  const [isLoading, setIsLoading] = useState(false);
  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setErrorState] = useState<string | null>(null);
  const [operationKey, setOperationKey] = useState<string | null>(null);
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState(false);
  
  const startTimeRef = useRef<number>(0);
  const minDurationRef = useRef(5000); // 5 seconds minimum display
  const completedWeightsRef = useRef<number>(0);
  const showOverlayRef = useRef(true);

  const currentStage = isLoading ? STAGE_ORDER[currentStageIndex] : 'idle';

  const reset = useCallback(() => {
    setIsLoading(false);
    setCurrentStageIndex(0);
    setProgress(0);
    setErrorState(null);
    setOperationKey(null);
    completedWeightsRef.current = 0;
  }, []);

  const resetSessionLoading = useCallback(() => {
    reset();
    setHasCompletedInitialLoad(false);
    showOverlayRef.current = true;
  }, [reset]);

  const startLoading = useCallback((opKey?: string, options?: { showOverlay?: boolean; minDuration?: number }) => {
    const shouldShowOverlay = options?.showOverlay ?? showOverlayRef.current;
    const minDuration = options?.minDuration ?? 5000;
    
    // إذا اكتمل التحميل الأولي، لا نظهر الأوفرلاي أبداً
    if (hasCompletedInitialLoad) {
      showOverlayRef.current = false;
      return;
    }
    
    showOverlayRef.current = shouldShowOverlay;
    minDurationRef.current = minDuration;
    
    setIsLoading(true);
    setCurrentStageIndex(0);
    setProgress(0);
    setErrorState(null);
    setOperationKey(opKey ?? `load_${Date.now()}`);
    startTimeRef.current = Date.now();
    completedWeightsRef.current = 0;
  }, [hasCompletedInitialLoad]);

  const completeStage = useCallback((stage: LoadingStage) => {
    const stageConfig = LOADING_STAGES.find(s => s.key === stage);
    if (!stageConfig) return;

    const stageIdx = STAGE_ORDER.indexOf(stage);
    if (stageIdx === -1) return;

    completedWeightsRef.current += stageConfig.weight;
    const newProgress = Math.min(100, Math.round((completedWeightsRef.current / TOTAL_WEIGHT) * 100));
    setProgress(newProgress);

    if (stageIdx + 1 < STAGE_ORDER.length) {
      setCurrentStageIndex(stageIdx + 1);
    } else {
      const elapsed = Date.now() - startTimeRef.current;
      const remaining = Math.max(0, minDurationRef.current - elapsed);
      
      setTimeout(() => {
        setProgress(100);
        setTimeout(() => {
          setIsLoading(false);
          if (!hasCompletedInitialLoad) {
            setHasCompletedInitialLoad(true);
          }
        }, 300);
      }, remaining);
    }
  }, [hasCompletedInitialLoad]);

  const setError = useCallback((err: string | null) => {
    setErrorState(err);
    if (err) {
      setIsLoading(false);
    }
  }, []);

  return (
    <GlobalLoadingContext.Provider value={{
      isLoading,
      currentStage,
      progress,
      error,
      startLoading,
      completeStage,
      setError,
      reset,
      resetSessionLoading,
      operationKey,
      hasCompletedInitialLoad,
    }}>
      {children}
    </GlobalLoadingContext.Provider>
  );
}

export function useGlobalLoading(): GlobalLoadingContextType {
  const context = useContext(GlobalLoadingContext);
  // Return default context if not in provider (for safety during early renders)
  return context ?? DEFAULT_CONTEXT;
}

export function useLoadingStage() {
  const { completeStage, currentStage, progress } = useGlobalLoading();
  return { completeStage, currentStage, progress };
}