import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div dir="rtl" className="min-h-[100dvh] flex items-center justify-center bg-[#FAF9F6] dark:bg-[#07110E] p-4 sm:p-6">
          <div className="max-w-md w-full rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-white dark:bg-[#0D1B16] p-6 text-center space-y-4">
            <h2 className="text-xl font-bold text-emerald-900 dark:text-amber-300">
              حدث خطأ غير متوقع
            </h2>
            <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              نعتذر عن هذا الخلل. يرجى تحديث الصفحة أو إعادة تسجيل الدخول إذا استمرت المشكلة.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-xl bg-emerald-800 text-white text-sm font-medium hover:bg-emerald-900 transition-colors"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
