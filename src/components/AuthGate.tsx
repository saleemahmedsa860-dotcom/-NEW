import React, { useState } from 'react';
import { BookOpen, Clock, Compass, Moon, Scale, ShieldCheck, Sun } from 'lucide-react';
import { motion } from 'motion/react';
import { useApp } from '../context/AppContext';

const IslamicRubElHizbPattern: React.FC<{ id?: string; className?: string }> = ({
  id = 'sakina-islamic-grid',
  className = '',
}) => (
  <svg
    aria-hidden="true"
    className={`pointer-events-none select-none ${className}`}
    xmlns="http://www.w3.org/2000/svg"
  >
    <defs>
      <pattern id={id} width="72" height="72" patternUnits="userSpaceOnUse">
        <g fill="none" stroke="currentColor" strokeWidth="0.85">
          {/* Outer Rub el Hizb rotated squares */}
          <rect x="18" y="18" width="36" height="36" rx="1" />
          <rect
            x="18"
            y="18"
            width="36"
            height="36"
            rx="1"
            transform="rotate(45 36 36)"
          />
          {/* Inner 8-point rosette */}
          <circle cx="36" cy="36" r="9" />
          <circle cx="36" cy="36" r="2.2" />
          {/* Corner cross lattice connectors */}
          <path d="M0 36 H10 M62 36 H72 M36 0 V10 M36 62 V72" />
        </g>
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${id})`} />
  </svg>
);

const GoldRubElHizbOrnament: React.FC = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 48 48"
    className="w-7 h-7 text-[#C89E3B] dark:text-amber-300 shrink-0"
    fill="none"
  >
    <rect
      x="11"
      y="11"
      width="26"
      height="26"
      rx="2"
      stroke="currentColor"
      strokeWidth="1.75"
    />
    <rect
      x="11"
      y="11"
      width="26"
      height="26"
      rx="2"
      stroke="currentColor"
      strokeWidth="1.75"
      transform="rotate(45 24 24)"
    />
    <circle cx="24" cy="24" r="5.5" stroke="currentColor" strokeWidth="1.5" />
    <circle cx="24" cy="24" r="2" fill="currentColor" />
  </svg>
);

export const AuthGate: React.FC = () => {
  const { signInWithGoogle, continueAsGuest, profile, toggleTheme } = useApp();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSignIn = async () => {
    setError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('unauthorized-domain')) {
        setError(
          'هذا النطاق غير مضاف بعد في قائمة النطاقات المصرح بها في Firebase؛ يمكنك الدخول مباشرة بدون حساب بالزر أدناه مع حفظ جميع بياناتك محلياً على جهازك.'
        );
      } else if (msg.includes('popup-blocked')) {
        setError(
          'تم حظر نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة أو ادخل مباشرة بدون حساب أدناه.'
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setError('تم إغلاق نافذة تسجيل الدخول قبل إتمامها. يمكنك المحاولة مجدداً أو المتابعة بدون حساب.');
      } else {
        setError(
          'تعذر إتمام تسجيل الدخول عبر Google حالياً. يمكنك المتابعة مباشرة بدون حساب مع حفظ بياناتك محلياً على جهازك.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-[100dvh] bg-[#F5F0E6] dark:bg-[#040C09] text-stone-900 dark:text-stone-100 flex items-start sm:items-center justify-center p-3 sm:p-8 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] overflow-y-auto">
      {/* Architectural Background Arabesque Lattice */}
      <IslamicRubElHizbPattern
        id="sakina-backdrop-lattice"
        className="absolute inset-0 w-full h-full text-emerald-950/[0.045] dark:text-amber-300/[0.055]"
      />

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto w-full max-w-5xl rounded-2xl sm:rounded-[30px] overflow-hidden border border-stone-300/80 dark:border-amber-400/20 bg-[#FCFBF7] dark:bg-[#0A1813] shadow-[0_24px_65px_-16px_rgba(4,47,35,0.22)] dark:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.75)] grid grid-cols-1 lg:grid-cols-12 items-stretch"
      >
        {/* Architectural Emerald Sanctuary Panel */}
        <div className="lg:col-span-6 relative min-h-[240px] sm:min-h-[340px] lg:min-h-[600px] bg-[#042A1F] text-white p-5 sm:p-8 lg:p-9 flex flex-col justify-between overflow-hidden">
          <img
            src="/images/sakina_mosque_hero_1795742913489.jpg"
            alt="السكينة – الموسوعة الإسلامية"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-40"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#021912] via-[#042D21]/80 to-[#064E3B]/65" />

          {/* Subtle Sacred Geometry Overlay */}
          <IslamicRubElHizbPattern
            id="sakina-sanctuary-lattice"
            className="absolute inset-0 w-full h-full text-amber-200/[0.08]"
          />

          {/* Pointed Mihrab Architectural Arch Hairline Frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-3 sm:inset-4 rounded-t-[130px] sm:rounded-t-[180px] rounded-b-2xl border border-amber-300/25"
          />

          {/* Top Bar: Brand Seal & Theme Toggle */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-0.5 rounded-2xl bg-gradient-to-br from-amber-300/80 via-amber-400/40 to-emerald-700/60 shadow-lg shrink-0">
                <img
                  src="/images/sakina_app_emblem_1795742913629.jpg"
                  alt="شعار السكينة"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] object-cover block"
                />
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-base sm:text-lg text-white truncate">
                  السكينة
                </p>
                <p className="text-[11px] sm:text-xs text-amber-200/90 truncate">
                  الموسوعة الإسلامية الشاملة
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={profile.theme === 'dark' ? 'التبديل إلى الوضع النهاري' : 'التبديل إلى الوضع الليلي'}
              className="w-11 h-11 rounded-xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-amber-200/25 flex items-center justify-center text-amber-200 transition-colors cursor-pointer shrink-0"
            >
              {profile.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Centerpiece Quranic Verse & Architectural Headline */}
          <div className="relative z-10 space-y-4 sm:space-y-5 pt-6 sm:pt-10 px-1">
            <div className="space-y-2">
              <p className="font-quran text-lg sm:text-2xl text-amber-200/95 leading-relaxed">
                ﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾
              </p>
              <div className="w-24 h-px bg-gradient-to-l from-transparent via-amber-300/70 to-amber-300/15" />
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-[34px] font-bold leading-snug text-white text-balance">
              مرجعك الإسلامي المتكامل وفق مذهبك الفقهي
            </h1>

            <p className="text-xs sm:text-sm text-emerald-100/85 leading-relaxed max-w-md">
              المصحف الشريف بالرسم العثماني، التفاسير الموثوقة، مواقيت الصلاة والأذان، والأذكار والمسبحة والقبلة في رحاب تصميمٍ هادئٍ مخصصٍ لمذهبك.
            </p>

            {/* Unboxed Architectural Index Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-y-2.5 gap-x-3 pt-4 border-t border-amber-200/20 text-[11px] sm:text-xs text-emerald-50/95">
              <div className="flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">المصحف العثماني</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Scale className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">المذاهب الخمسة</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">المواقيت والأذان</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="truncate">القبلة والأذكار</span>
              </div>
            </div>
          </div>
        </div>

        {/* Parchment Editorial Sign-In Panel */}
        <div className="lg:col-span-6 relative p-6 sm:p-10 lg:p-12 flex flex-col justify-between gap-6 bg-[#FCFBF7] dark:bg-[#0A1813]">
          {/* Basmala & Ornamental Divider Header */}
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <GoldRubElHizbOrnament />
              <div className="flex-1 h-px bg-gradient-to-l from-transparent via-amber-600/35 to-emerald-800/25 dark:via-amber-300/35 dark:to-emerald-600/20" />
              <p className="font-quran text-lg sm:text-xl text-emerald-900 dark:text-amber-200 shrink-0">
                بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
              </p>
            </div>

            <div className="space-y-2.5 pt-2">
              <h2 className="text-2xl sm:text-3xl font-bold text-emerald-950 dark:text-stone-100 leading-snug">
                أهلاً بك في السكينة
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                سجّل دخولك بحساب Google لتختار مذهبك الفقهي ومدينتك لمرة واحدة، فيُخصَّص لك التطبيق بالكامل مع حفظ علامات المصحف وأذكارك ومسبحتك بأمان تام.
              </p>
            </div>
          </div>

          {/* Primary Sign-In Action */}
          <div className="space-y-4">
            <button
              type="button"
              disabled={loading}
              onClick={handleSignIn}
              className="group relative w-full min-h-[54px] py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#09644C] via-[#064E3B] to-[#043629] hover:from-[#0B7458] hover:to-[#054131] border border-amber-400/35 text-white font-semibold text-sm sm:text-base shadow-[0_10px_26px_-8px_rgba(4,54,41,0.5),inset_0_1px_0_rgba(255,255,255,0.2)] active:scale-[0.985] transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#FCD34D"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#A7F3D0"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#FDE68A"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span>{loading ? 'جاري تسجيل الدخول...' : 'الدخول والمتابعة بحساب Google'}</span>
            </button>

            <button
              type="button"
              onClick={continueAsGuest}
              className="w-full min-h-[48px] py-3 px-5 rounded-2xl border border-emerald-700/30 dark:border-amber-400/30 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 text-emerald-950 dark:text-amber-200 font-semibold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              الدخول والمتابعة بدون حساب (حفظ محلي على الهاتف)
            </button>

            {error && (
              <p
                role="alert"
                className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl p-3 leading-relaxed"
              >
                {error}
              </p>
            )}
          </div>

          {/* Architectural Privacy & Personalization Guarantee */}
          <div className="pt-4 border-t border-stone-200/80 dark:border-emerald-900/50 space-y-2.5 text-xs text-stone-600 dark:text-stone-400">
            <div className="flex items-center gap-2 text-emerald-900 dark:text-amber-300 font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>خصوصية تامة وعزل كامل لبيانات كل مستخدم</span>
            </div>
            <p className="leading-relaxed">
              تُحفظ تلاوتك وأذكارك ومذهبك ومدينتك في حسابك الخاص، ويمكنك تعديلها في أي وقت من الإعدادات.
            </p>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
