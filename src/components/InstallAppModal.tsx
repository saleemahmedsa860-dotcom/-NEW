import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useHardwareBackLayer } from '../lib/backNavigation';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, isNativeAndroid, install } = usePWAInstall();
  const [installFeedback, setInstallFeedback] = useState('');

  useHardwareBackLayer(open, onClose, 'install-modal');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleInstallNow = async () => {
    setInstallFeedback('');
    const result = await install();
    if (result === 'accepted') {
      setInstallFeedback('تم بدء تثبيت «السكينة» على شاشة هاتفك الرئيسية!');
    } else if (result === 'unavailable') {
      setInstallFeedback('استخدم قائمة المتصفح (أو زر المشاركة في Safari) لإتمام التثبيت.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="تثبيت التطبيق على الهاتف"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1914] border-t sm:border border-stone-200 dark:border-emerald-800/70 shadow-2xl overflow-hidden sm:my-auto flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="bg-gradient-to-l from-[#064E3B] to-[#042E22] text-white px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/pwa-192x192.png"
              alt="السكينة"
              referrerPolicy="no-referrer"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl border border-amber-300/60 shadow-md shrink-0"
            />
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-amber-200 truncate">
                تثبيت «السكينة» على الهاتف
              </h2>
              <p className="text-[11px] sm:text-xs text-emerald-100/85 truncate">
                تشغيل كتطبيق مستقل بسرعة فائقة وعمل دون إنترنت
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 overflow-y-auto pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <section className="rounded-2xl border border-stone-200 dark:border-emerald-900/60 bg-stone-50/70 dark:bg-[#07110E] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-emerald-800 dark:text-amber-300 shrink-0" />
                <h3 className="font-bold text-sm sm:text-base text-emerald-950 dark:text-amber-200">
                  التثبيت على الشاشة الرئيسية
                </h3>
              </div>
              {isInstalled && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>مثبّت</span>
                </span>
              )}
            </div>

            {isInstalled ? (
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                التطبيق يعمل الآن بوضع التطبيق المستقل على جهازك مع دعم العمل دون إنترنت.
              </p>
            ) : isInstallable ? (
              <div className="space-y-2.5">
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  اضغط الزر التالي لتثبيت «السكينة» مباشرة على هاتفك بأيقونة مستقلة وفتح سريع:
                </p>
                <button
                  type="button"
                  onClick={handleInstallNow}
                  className="btn-gold w-full py-2.5 text-sm"
                >
                  <Download className="w-4 h-4" />
                  <span>تثبيت التطبيق الآن بضغطة واحدة</span>
                </button>
              </div>
            ) : isIOS ? (
              <div className="space-y-2 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                <p className="font-semibold text-stone-800 dark:text-stone-100">
                  للتثبيت على أجهزة iPhone و iPad (عبر Safari):
                </p>
                <ol className="space-y-1.5">
                  <li className="flex items-center gap-1.5 flex-wrap">
                    <span>1. اضغط على أيقونة</span>
                    <Share className="w-4 h-4 inline text-emerald-700 dark:text-amber-300" />
                    <strong>المشاركة (Share)</strong>
                    <span>في أسفل متصفح Safari.</span>
                  </li>
                  <li>
                    2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong> ثم اضغط <strong>إضافة</strong>.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                <p className="font-semibold text-stone-800 dark:text-stone-100">
                  للتثبيت على هواتف Android (عبر Chrome أو Edge):
                </p>
                <ol className="space-y-1.5">
                  <li>1. افتح التطبيق في متصفح <strong>Chrome</strong> بشكل مباشر.</li>
                  <li>2. اضغط على قائمة النقاط الثلاث <strong>(⋮)</strong> أعلى المتصفح.</li>
                  <li>3. اختر <strong>تثبيت التطبيق (Install app)</strong> أو <strong>الإضافة إلى الشاشة الرئيسية</strong>.</li>
                </ol>
              </div>
            )}

            {installFeedback && (
              <p className="text-xs font-medium text-emerald-800 dark:text-amber-300">{installFeedback}</p>
            )}
          </section>

          <p className="text-[11px] sm:text-xs text-stone-500 dark:text-stone-400 leading-relaxed px-1">
            {isNativeAndroid
              ? 'وضع أندرويد الأصلي نشط: منبّه النظام والأذان يعملان تلقائياً حتى عند إغلاق التطبيق.'
              : 'ملاحظة: يمكنك ضبط إشعارات الخلفية وتنزيل السور والأذان دون إنترنت من مجموعتي التنبيهات والتحميلات في الإعدادات.'}
          </p>
        </div>
      </div>
    </div>
  );
};
