import React, { useEffect, useState } from 'react';
import { Check, MapPin, Scale } from 'lucide-react';
import { motion } from 'motion/react';
import { CITIES_PRESETS } from '../data/cities';
import { MADHAHIB_LIST } from '../data/madhahibData';
import { useApp } from '../context/AppContext';
import { reverseGeocodeCoords } from '../lib/islamicApi';
import type { CalcMethodId, MadhhabId } from '../types/islamic';

export const OnboardingModal: React.FC = () => {
  const { needsOnboarding, firebaseUser, completeOnboarding, skipOnboarding } = useApp();
  const [selectedCityIdx, setSelectedCityIdx] = useState(0);
  const [customLocation, setCustomLocation] = useState<{
    country: string;
    city: string;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [madhhab, setMadhhab] = useState<MadhhabId>('shafii');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!needsOnboarding || !navigator.geolocation) return;
    let cancelled = false;

    const tryAutoFillGPS = () => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (cancelled) return;
          const latitude = Number(pos.coords.latitude.toFixed(4));
          const longitude = Number(pos.coords.longitude.toFixed(4));
          let city = 'موقعي الحالي (GPS)';
          let country = CITIES_PRESETS[0]?.country ?? 'المملكة العربية السعودية';
          try {
            const geo = await reverseGeocodeCoords(latitude, longitude);
            if (geo.city) city = geo.city;
            if (geo.country) country = geo.country;
          } catch {
            // Keep coordinates even if offline
          }
          if (!cancelled) {
            setCustomLocation({ country, city, latitude, longitude });
          }
        },
        () => {
          // Silent fallback to city dropdown if denied or unavailable
        },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 180_000 }
      );
    };

    if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (status.state !== 'denied') {
            tryAutoFillGPS();
          }
        })
        .catch(() => {
          tryAutoFillGPS();
        });
    } else {
      tryAutoFillGPS();
    }

    return () => {
      cancelled = true;
    };
  }, [needsOnboarding]);

  if (!needsOnboarding) return null;

  const displayName = firebaseUser?.displayName?.trim() || 'ضيف السكينة';
  const avatarLetter = displayName.slice(0, 1) || 'س';

  const preset = CITIES_PRESETS[selectedCityIdx] ?? CITIES_PRESETS[0];

  const handleDetectGPS = () => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('المتصفح لا يدعم تحديد الموقع التلقائي، يمكنك اختيار مدينتك من القائمة.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const latitude = Number(pos.coords.latitude.toFixed(4));
        const longitude = Number(pos.coords.longitude.toFixed(4));
        let city = 'موقعي الحالي (GPS)';
        let country = preset.country;
        try {
          const geo = await reverseGeocodeCoords(latitude, longitude);
          if (geo.city) city = geo.city;
          if (geo.country) country = geo.country;
        } catch {
          // Offline fallback preserves GPS coordinates
        }
        setCustomLocation({
          country,
          city,
          latitude,
          longitude,
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        setGpsError('تعذر الوصول إلى GPS. تأكد من منح صلاحية الموقع أو اختر مدينتك من القائمة.');
      },
      { enableHighAccuracy: true, timeout: 9000 }
    );
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const calcMethod: CalcMethodId =
        madhhab === 'jafari'
          ? 'Jafari'
          : madhhab === 'hanafi' && preset.recommendedMethod === 'MuslimWorldLeague'
          ? 'Karachi'
          : preset.recommendedMethod;

      const loc = customLocation ?? {
        country: preset.country,
        city: preset.city,
        latitude: preset.latitude,
        longitude: preset.longitude,
      };

      await completeOnboarding({
        ...loc,
        madhhab,
        calcMethod,
      });
    } catch {
      setSaveError('تعذر حفظ الإعدادات في قاعدة البيانات حالياً. يرجى المحاولة مرة أخرى.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#F5F0E6] dark:bg-[#040C09] flex items-start sm:items-center justify-center p-3 sm:p-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      {/* Subtle Architectural Rub el Hizb Backdrop */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 w-full h-full text-emerald-950/[0.04] dark:text-amber-300/[0.05]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern id="sakina-onboarding-grid" width="72" height="72" patternUnits="userSpaceOnUse">
            <g fill="none" stroke="currentColor" strokeWidth="0.8">
              <rect x="18" y="18" width="36" height="36" rx="1" />
              <rect x="18" y="18" width="36" height="36" rx="1" transform="rotate(45 36 36)" />
              <circle cx="36" cy="36" r="8" />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#sakina-onboarding-grid)" />
      </svg>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 my-auto w-full max-w-2xl rounded-2xl sm:rounded-[28px] overflow-hidden bg-[#FCFBF7] dark:bg-[#0A1813] border border-stone-300/80 dark:border-amber-400/20 shadow-[0_24px_60px_-16px_rgba(4,47,35,0.22)] dark:shadow-[0_28px_70px_-15px_rgba(0,0,0,0.75)]"
      >
        {/* Top Islamic Architectural Emerald & Gold Banner */}
        <div className="relative bg-gradient-to-br from-[#064E3B] via-[#043629] to-[#021D15] text-white px-5 py-5 sm:px-8 sm:py-6 overflow-hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-4 top-2 bottom-2 rounded-t-[48px] rounded-b-xl border border-amber-300/20"
          />
          <div className="relative z-10 space-y-3">
            <p className="font-quran text-base sm:text-lg text-amber-200/95">
              بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
            </p>
            <div className="flex items-center gap-3.5 sm:gap-4">
              {firebaseUser?.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-amber-300/80 shadow-md shrink-0"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-emerald-800 border-2 border-amber-300/70 text-amber-200 flex items-center justify-center text-lg sm:text-xl font-bold shrink-0">
                  {avatarLetter}
                </div>
              )}
              <div className="min-w-0">
                <h2 className="text-lg sm:text-2xl font-bold text-white truncate">
                  أهلاً بك، {displayName}
                </h2>
                <p className="text-xs sm:text-sm text-emerald-100/85 mt-0.5 leading-relaxed">
                  تخصيص المذهب الفقهي والموقع الجغرافي لبدء رحلتك في السكينة
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Form Body */}
        <div className="p-4 sm:p-8 space-y-5 sm:space-y-6">
          {/* Madhhab Selector */}
          <div className="space-y-2.5 sm:space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-amber-200">
              <Scale className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>1. اختر المذهب الفقهي المعتمد</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MADHAHIB_LIST.map((m) => {
                const active = madhhab === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMadhhab(m.id)}
                    className={`text-right min-h-[60px] p-3 sm:p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'border-emerald-700 bg-emerald-50/90 dark:bg-emerald-900/45 dark:border-amber-400 shadow-sm'
                        : 'border-stone-200/90 dark:border-emerald-900/55 bg-white dark:bg-[#0D1E18] hover:bg-stone-50 dark:hover:bg-[#12261F]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-bold ${
                          active
                            ? 'text-emerald-950 dark:text-amber-200'
                            : 'text-stone-900 dark:text-stone-100'
                        }`}
                      >
                        {m.name}
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5 line-clamp-1">
                        {m.founder}
                      </p>
                    </div>
                    {active && (
                      <span className="w-6 h-6 rounded-full bg-emerald-800 dark:bg-amber-400 text-white dark:text-emerald-950 flex items-center justify-center shrink-0">
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Location Selector */}
          <div className="space-y-2.5 sm:space-y-3 pt-4 border-t border-stone-200/80 dark:border-emerald-900/50">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <label className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                2. اختر الدولة والمدينة لحساب المواقيت والقبلة
              </label>
              <button
                type="button"
                onClick={handleDetectGPS}
                disabled={gpsLoading}
                className="btn-secondary w-full sm:w-auto min-h-[44px] py-2 px-3.5 text-xs whitespace-nowrap shrink-0"
              >
                <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0" />
                <span>{gpsLoading ? 'جاري التحديد...' : 'تحديد تلقائي عبر GPS'}</span>
              </button>
            </div>

            {customLocation ? (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs sm:text-sm">
                <span className="font-medium text-emerald-900 dark:text-amber-200 leading-relaxed tabular-nums">
                  تم تحديد موقعك: {customLocation.city} ({customLocation.country}) ·{' '}
                  {customLocation.latitude}، {customLocation.longitude}
                </span>
                <button
                  type="button"
                  onClick={() => setCustomLocation(null)}
                  className="btn-secondary w-full sm:w-auto min-h-[40px] py-1.5 px-3 text-xs shrink-0 whitespace-nowrap"
                >
                  اختيار مدينة من القائمة
                </button>
              </div>
            ) : (
              <select
                value={selectedCityIdx}
                onChange={(e) => setSelectedCityIdx(Number(e.target.value))}
                className="w-full min-w-0 min-h-[46px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#050E0B] px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100"
              >
                {CITIES_PRESETS.map((c, idx) => (
                  <option key={`${c.country}-${c.city}`} value={idx}>
                    {c.country} — {c.city}
                  </option>
                ))}
              </select>
            )}
            {gpsError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{gpsError}</p>
            )}
          </div>

          {saveError && (
            <p className="text-xs sm:text-sm text-rose-600 dark:text-rose-400 text-center">
              {saveError}
            </p>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="w-full min-h-[52px] py-3.5 px-5 rounded-2xl bg-gradient-to-b from-[#09644C] via-[#064E3B] to-[#043629] hover:from-[#0B7458] hover:to-[#054131] border border-amber-400/35 text-white font-semibold text-sm sm:text-base shadow-[0_10px_26px_-8px_rgba(4,54,41,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] active:scale-[0.985] transition-all cursor-pointer disabled:opacity-60"
            >
              {saving ? 'جاري تجهيز موسوعتك...' : 'اعتماد المذهب والدخول إلى السكينة'}
            </button>

            <button
              type="button"
              disabled={saving}
              onClick={skipOnboarding}
              className="w-full min-h-[44px] py-2 px-4 rounded-xl text-xs sm:text-sm font-semibold text-emerald-900 dark:text-amber-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer disabled:opacity-50"
            >
              تخطي الآن والدخول مباشرة (يمكن التعديل لاحقاً من الإعدادات)
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
