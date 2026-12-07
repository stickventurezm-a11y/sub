import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-[100dvh] bg-[#F5F7FA] flex items-center justify-center p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 text-center shadow-[0_1px_3px_rgba(18,59,112,0.04)]">
            <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#DC5555]/10 flex items-center justify-center">
              <AlertCircle className="w-8 h-8 text-[#DC5555]" />
            </div>
            <h2 className="text-lg font-bold text-[#172B45] mb-2">حدث خطأ غير متوقع</h2>
            <p className="text-sm text-[#4A5568] mb-5 leading-relaxed">
              {this.state.error?.message ?? 'حدث خطأ في عرض هذا المكون'}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-[#2878C8] hover:bg-[#123B70] text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
            {process.env.NODE_ENV === 'development' && this.state.error && (
              <details className="mt-6 text-left text-xs text-[#5A687A]">
                <summary className="cursor-pointer mb-2">تفاصيل الخطأ (التطوير)</summary>
                <pre className="bg-slate-100 p-3 rounded-lg overflow-auto max-h-64 whitespace-pre-wrap">
                  {this.state.error.stack}
                </pre>
              </details>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}