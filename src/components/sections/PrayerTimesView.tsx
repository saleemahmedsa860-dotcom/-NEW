import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Search,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { CITIES_PRESETS, type CityPreset } from '../../data/cities';
import { geocodeCity, type GeocodeResultItem } from '../../lib/islamicApi';
import {
  loadNotificationPreferences,
  saveNotificationPreferences,
} from '../../lib/notificationPreferences';
import {
  computeDailyPrayerTimes,
  computeMonthlyPrayerTimes,
  formatTimeArabic,
  getLocalDateKey,
  PRAYER_LABELS,
  toArabicDigits,
} from '../../lib/prayerEngine';
import { getMadhhabGuide } from '../../data/madhahibData';
import {
  getAllowedAdhansForMadhhab,
  getSelectedAdhanTrack,
  syncAllSchedulesNow,
} from '../../lib/notificationScheduler';
import {
  adjustQadaCount,
  getDailyPrayersStatus,
  getQadaCounts,
  OBLIGATORY_PRAYER_KEYS,
  toggleDailyPrayerStatus,
  type ObligatoryPrayerKey,
} from '../../lib/dailyProgress';
import { BottomSheet } from '../BottomSheet';
import type { CalcMethodId, NotifyMode, PrayerKey } from '../../types/islamic';

const ALL_CALC_METHODS: Array<{ id: CalcMethodId; label: string; scope: 'sunni' | 'jafari' | 'general' }> = [
  { id: 'UmmAlQura', label: 'أم القرى — مكة المكرمة', scope: 'sunni' },
  { id: 'MuslimWorldLeague', label: 'رابطة العالم الإسلامي', scope: 'general' },
  { id: 'Egyptian', label: 'الهيئة المصرية العامة للمساحة', scope: 'sunni' },
  { id: 'Jafari', label: 'المذهب الجعفري (معهد ليفا / ذهاب الحمرة)', scope: 'jafari' },
  { id: 'Tehran', label: 'جامعة طهران (مراعاة الحمرة المشرقية)', scope: 'jafari' },
  { id: 'Karachi', label: 'جامعة العلوم الإسلامية — كراتشي', scope: 'sunni' },
  { id: 'Kuwait', label: 'وزارة الأوقاف — الكويت', scope: 'sunni' },
  { id: 'Qatar', label: 'تقويم قطر', scope: 'sunni' },
  { id: 'Dubai', label: 'دائرة الشؤون الإسلامية — دبي', scope: 'sunni' },
  { id: 'NorthAmerica', label: 'الجمعية الإسلامية لأمريكا الشمالية (ISNA)', scope: 'sunni' },
];

const NOTIFY_MODES: Array<{ id: NotifyMode; label: string }> = [
  { id: 'adhan', label: 'أذان كامل' },
  { id: 'notify', label: 'إشعار فقط' },
  { id: 'vibrate', label: 'اهتزاز' },
  { id: 'silent', label: 'صامت' },
];

export const PrayerTimesView: React.FC = () => {
  const {
    profile,
    updateProfile,
    quranSurahs,
    activeAdhanSession,
    stopActiveAdhan,
    testPrayerAdhan,
    locationSyncing,
    syncLocationNow,
    setActiveSection,
  } = useApp();

  const [tab, setTab] = useState<'daily' | 'monthly' | 'adjust'>('daily');
  const [locationMsg, setLocationMsg] = useState<string>('');
  const [showQada, setShowQada] = useState<boolean>(false);
  const [expandedPrayer, setExpandedPrayer] = useState<PrayerKey | null>(null);

  // Live clock for countdown without forcing monthly table to recompute every second
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const minuteBucket = Math.floor(nowMs / 60_000);
  const now = useMemo(() => new Date(minuteBucket * 60_000), [minuteBucket]);
  const todayKey = getLocalDateKey(now);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  // Manual city picker state
  const [citySheetOpen, setCitySheetOpen] = useState<boolean>(false);
  const [cityQuery, setCityQuery] = useState<string>('');
  const [geoResults, setGeoResults] = useState<GeocodeResultItem[]>([]);
  const [geoLoading, setGeoLoading] = useState<boolean>(false);
  const [geoError, setGeoError] = useState<string>('');

  // Adhan volume synced with notification preferences
  const [adhanVolume, setAdhanVolume] = useState<number>(() => {
    const prefs = loadNotificationPreferences(profile);
    return typeof prefs.adhanVolume === 'number' ? prefs.adhanVolume : 1;
  });

  const [dailyPrayers, setDailyPrayers] = useState<Record<ObligatoryPrayerKey, boolean>>(() =>
    getDailyPrayersStatus(todayKey)
  );
  const [qadaCounts, setQadaCounts] = useState<Record<ObligatoryPrayerKey, number>>(() =>
    getQadaCounts()
  );

  useEffect(() => {
    setDailyPrayers(getDailyPrayersStatus(todayKey));
  }, [todayKey]);

  const allowedMethods = useMemo(() => {
    if (profile.madhhab === 'jafari') {
      return ALL_CALC_METHODS.filter((m) => m.scope === 'jafari' || m.scope === 'general');
    }
    return ALL_CALC_METHODS.filter((m) => m.scope === 'sunni' || m.scope === 'general');
  }, [profile.madhhab]);

  const allowedAdhans = useMemo(
    () => getAllowedAdhansForMadhhab(profile.madhhab),
    [profile.madhhab]
  );

  const daily = useMemo(
    () =>
      computeDailyPrayerTimes(
        now,
        profile.latitude,
        profile.longitude,
        profile.calcMethod,
        profile.madhhab,
        profile.prayerOffsets ?? {}
      ),
    [now, profile.latitude, profile.longitude, profile.calcMethod, profile.madhhab, profile.prayerOffsets]
  );

  const monthly = useMemo(
    () =>
      computeMonthlyPrayerTimes(
        currentYear,
        currentMonth,
        profile.latitude,
        profile.longitude,
        profile.calcMethod,
        profile.madhhab,
        profile.prayerOffsets ?? {}
      ),
    [currentYear, currentMonth, profile.latitude, profile.longitude, profile.calcMethod, profile.madhhab, profile.prayerOffsets]
  );

  const countdownText = useMemo(() => {
    const diffSec = Math.max(0, Math.floor((daily.nextPrayerTime.getTime() - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
  }, [daily.nextPrayerTime, nowMs]);

  const filteredPresets = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return CITIES_PRESETS;
    return CITIES_PRESETS.filter(
      (c) => c.city.toLowerCase().includes(q) || c.country.toLowerCase().includes(q)
    );
  }, [cityQuery]);

  const handleSelectPresetCity = (preset: CityPreset) => {
    const methodAllowed = allowedMethods.some((m) => m.id === preset.recommendedMethod);
    updateProfile({
      city: preset.city,
      country: preset.country,
      latitude: preset.latitude,
      longitude: preset.longitude,
      ...(methodAllowed ? { calcMethod: preset.recommendedMethod } : {}),
    });
    setLocationMsg(`تم تحديد المدينة: ${preset.city} (${preset.country}) وإعادة جدولة الأذان.`);
    setCitySheetOpen(false);
    setCityQuery('');
    setGeoResults([]);
    setGeoError('');
  };

  const handleSearchWorldCity = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = cityQuery.trim();
    if (!q) return;
    setGeoLoading(true);
    setGeoError('');
    try {
      const results = await geocodeCity(q);
      setGeoResults(results);
      if (results.length === 0) {
        setGeoError('لم يُعثر على نتائج مطابقة. جرّب كتابة اسم المدينة والدولة.');
      }
    } catch {
      setGeoError('تعذر البحث عن المدينة الآن. تأكد من الاتصال بالإنترنت أو اختر من القائمة.');
    } finally {
      setGeoLoading(false);
    }
  };

  const handleSelectGeoCity = (item: GeocodeResultItem) => {
    const parts = item.display_name.split(',').map((s) => s.trim()).filter(Boolean);
    const cityName = parts[0] || item.display_name;
    const countryName = parts[parts.length - 1] || '';
    const lat = Number(item.lat);
    const lon = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    updateProfile({
      city: cityName,
      country: countryName,
      latitude: lat,
      longitude: lon,
    });
    setLocationMsg(`تم تحديد المدينة: ${cityName}${countryName ? ` (${countryName})` : ''} وإعادة جدولة الأذان.`);
    setCitySheetOpen(false);
    setCityQuery('');
    setGeoResults([]);
    setGeoError('');
  };

  const handleAdhanVolumeChange = (nextVal: number) => {
    const clamped = Math.min(1, Math.max(0.1, Number(nextVal.toFixed(2))));
    setAdhanVolume(clamped);
    const currentPrefs = loadNotificationPreferences(profile);
    const nextPrefs = { ...currentPrefs, adhanVolume: clamped };
    saveNotificationPreferences(nextPrefs);
    syncAllSchedulesNow(profile, nextPrefs, quranSurahs);
  };

  const madhhabGuide = useMemo(() => getMadhhabGuide(profile.madhhab), [profile.madhhab]);
  const prayerKeys: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

  const completedPrayersCount = OBLIGATORY_PRAYER_KEYS.filter((k) => dailyPrayers[k]).length;
  const totalQadaCount = OBLIGATORY_PRAYER_KEYS.reduce((sum, k) => sum + qadaCounts[k], 0);

  const handleUseGPS = async () => {
    setLocationMsg('');
    const result = await syncLocationNow();
    if (result.updated) {
      setLocationMsg(`تم تحديث الموقع والمواقيت حسب: ${result.city}`);
    } else if (result.error) {
      setLocationMsg(result.error);
    } else {
      setLocationMsg(`موقعك محدّث بالفعل: ${result.city}`);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
              مواقيت الصلاة — {madhhabGuide.name}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1">
              {profile.city} ({profile.country}) · {daily.hijriDate} · {daily.gregorianDate}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setCitySheetOpen(true)}
              className="btn-primary w-full sm:w-auto min-h-[44px] py-2 px-4 text-xs sm:text-sm"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>اختيار المدينة</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('notifications')}
              className="btn-secondary w-full sm:w-auto min-h-[44px] py-2 px-4 text-xs sm:text-sm"
            >
              <Bell className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>الأذونات والتنبيهات</span>
            </button>
          </div>
        </div>

        {/* Live Next Prayer Countdown Banner */}
        <div className="rounded-2xl bg-gradient-to-l from-[#07503D] via-[#063F30] to-[#042D22] dark:from-[#0C2F24] dark:via-[#08221A] dark:to-[#051611] border border-emerald-700/40 dark:border-amber-400/25 px-4 sm:px-5 py-4 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs text-emerald-100/90 dark:text-amber-200/80">الصلاة القادمة</p>
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <span className="text-2xl sm:text-3xl font-bold text-amber-200">
                {PRAYER_LABELS[daily.nextPrayer]}
              </span>
              <span className="text-sm sm:text-base font-semibold text-white/90 tabular-nums">
                {formatTimeArabic(daily.nextPrayerTime)}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-emerald-100/80 dark:text-stone-300">
              {daily.hijriDate} · {daily.gregorianDate}
            </p>
          </div>

          <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 pt-2 sm:pt-0 border-t border-white/15 sm:border-t-0">
            <span className="text-[11px] sm:text-xs text-emerald-100/85 dark:text-amber-200/80">
              المتبقي على الأذان
            </span>
            <span
              dir="ltr"
              className="text-2xl sm:text-3xl font-bold tracking-wider text-white dark:text-amber-200 tabular-nums"
            >
              {countdownText}
            </span>
          </div>
        </div>

        {locationMsg && (
          <p className="rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs sm:text-sm text-emerald-900 dark:text-amber-200">
            {locationMsg}
          </p>
        )}

        <p className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-200/70 dark:border-emerald-800/60 px-4 py-3 text-xs sm:text-sm text-emerald-950 dark:text-emerald-100 leading-relaxed">
          <span className="font-bold">{madhhabGuide.name}: </span>
          {madhhabGuide.prayerTimeRuleNote}
        </p>

        <div className="flex items-center gap-1.5 p-1.5 bg-stone-100 dark:bg-[#050E0B] border border-stone-200/70 dark:border-emerald-900/50 rounded-2xl w-full sm:w-fit overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setTab('daily')}
            className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              tab === 'daily'
                ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold shadow-sm'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            الصلوات وتخصيص الأذان
          </button>
          <button
            type="button"
            onClick={() => setTab('monthly')}
            className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              tab === 'monthly'
                ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold shadow-sm'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span>الجدول الشهري</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('adjust')}
            className={`min-h-[40px] px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              tab === 'adjust'
                ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold shadow-sm'
                : 'text-stone-600 dark:text-stone-300'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>الحساب والفروقات</span>
          </button>
        </div>
      </div>

      {tab === 'daily' && (
        <div className="space-y-4">
          {/* Compact Daily 5 Prayers Checklist Summary */}
          <div className="surface-card p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
                  متابعة صلوات اليوم الخمس
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  اضغط على «تمت» عند كل صلاة لتوثيق مواظبتك اليومية
                </p>
              </div>
              <span className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-amber-300 tabular-nums shrink-0">
                {toArabicDigits(completedPrayersCount)} / {toArabicDigits(5)}
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-stone-100 dark:bg-emerald-950 overflow-hidden">
              <div
                className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
                style={{ width: `${Math.round((completedPrayersCount / 5) * 100)}%` }}
              />
            </div>

            {/* Adhan Volume Slider */}
            <div className="pt-2.5 border-t border-stone-100 dark:border-emerald-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-stone-800 dark:text-stone-200 shrink-0">
                {adhanVolume <= 0.15 ? (
                  <VolumeX className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                )}
                <span>مستوى صوت الأذان</span>
              </div>
              <div className="flex items-center gap-3 flex-1 sm:max-w-xs">
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={adhanVolume}
                  onChange={(e) => handleAdhanVolumeChange(Number(e.target.value))}
                  aria-label="مستوى صوت الأذان"
                  className="w-full accent-emerald-700 dark:accent-amber-400 cursor-pointer"
                />
                <span className="w-11 text-left text-xs font-bold text-emerald-800 dark:text-amber-300 tabular-nums shrink-0">
                  {toArabicDigits(Math.round(adhanVolume * 100))}٪
                </span>
              </div>
            </div>
          </div>

          {/* Daily Prayer List + Per-Prayer Check & Adhan */}
          <div className="surface-card divide-y divide-stone-100 dark:divide-emerald-900/40 overflow-hidden">
            {prayerKeys.map((key) => {
              const isNext = daily.nextPrayer === key;
              const isObligatory = key !== 'sunrise';
              const isDoneToday = isObligatory ? dailyPrayers[key as ObligatoryPrayerKey] : false;
              const currentMode =
                profile.prayerNotifyModes?.[key] ?? (key === 'sunrise' ? 'notify' : 'adhan');
              const selectedTrack = getSelectedAdhanTrack(key, profile);
              const isThisAdhanRinging = activeAdhanSession?.prayerKey === key;
              const isExpanded = expandedPrayer === key || isThisAdhanRinging;
              const modeLabel = NOTIFY_MODES.find((m) => m.id === currentMode)?.label ?? 'أذان كامل';

              return (
                <div
                  key={key}
                  className={`p-3.5 sm:p-4 transition-colors ${
                    isNext ? 'bg-emerald-50/70 dark:bg-emerald-950/40' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <button
                      type="button"
                      onClick={() => setExpandedPrayer((prev) => (prev === key ? null : key))}
                      aria-expanded={isExpanded}
                      className="flex-1 min-w-0 flex items-center gap-3 text-right cursor-pointer"
                    >
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center font-bold text-sm shrink-0 ${
                          isNext
                            ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E]'
                            : 'bg-stone-100 dark:bg-emerald-900/40 text-stone-700 dark:text-stone-200'
                        }`}
                      >
                        {PRAYER_LABELS[key].slice(0, 2)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-base text-stone-900 dark:text-stone-100">
                            {PRAYER_LABELS[key]}
                          </p>
                          {isNext && (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-amber-300">
                              · القادمة
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5 tabular-nums">
                          <span className="font-bold text-sm text-emerald-800 dark:text-amber-300">
                            {formatTimeArabic(daily.times[key])}
                          </span>
                          {' · '}
                          <span>{modeLabel}</span>
                          {key !== 'sunrise' && currentMode === 'adhan' && (
                            <span className="hidden sm:inline"> · {selectedTrack.name}</span>
                          )}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isObligatory && (
                        <button
                          type="button"
                          onClick={() =>
                            setDailyPrayers(
                              toggleDailyPrayerStatus(key as ObligatoryPrayerKey, todayKey)
                            )
                          }
                          className={`min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                            isDoneToday
                              ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950 shadow-xs'
                              : 'border border-stone-300 dark:border-emerald-800 text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-emerald-950/60'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{isDoneToday ? 'أُدّيت' : 'تمت'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setExpandedPrayer((prev) => (prev === key ? null : key))}
                        aria-label={`إعدادات أذان صلاة ${PRAYER_LABELS[key]}`}
                        aria-expanded={isExpanded}
                        className="w-10 h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-stone-50 dark:bg-[#050E0B] flex items-center justify-center text-stone-600 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-emerald-950/60 cursor-pointer shrink-0"
                      >
                        <ChevronDown
                          className={`w-4 h-4 transition-transform duration-200 ${
                            isExpanded ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
                          }`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Collapsible Per-Prayer Notification & Adhan Settings */}
                  {isExpanded && (
                    <div className="mt-3 pt-3 border-t border-stone-100 dark:border-emerald-900/40 space-y-3">
                      <div className="grid grid-cols-4 sm:flex items-center gap-1.5 w-full sm:w-auto">
                        {NOTIFY_MODES.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() =>
                              updateProfile({
                                prayerNotifyModes: {
                                  ...(profile.prayerNotifyModes ?? {}),
                                  [key]: m.id,
                                },
                              })
                            }
                            className={`min-h-[42px] px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-medium transition-all cursor-pointer text-center ${
                              currentMode === m.id
                                ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold shadow-xs'
                                : 'bg-stone-100 dark:bg-[#050E0B] text-stone-600 dark:text-stone-300 hover:bg-stone-200/70'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {key !== 'sunrise' && currentMode !== 'silent' && (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          {currentMode === 'adhan' ? (
                            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 flex-1 min-w-0">
                              <span className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1 shrink-0">
                                <Volume2 className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
                                <span>صوت الأذان:</span>
                              </span>
                              <select
                                aria-label={`اختيار صوت الأذان لصلاة ${PRAYER_LABELS[key]}`}
                                value={selectedTrack.id}
                                onChange={(e) =>
                                  updateProfile({
                                    prayerAdhans: {
                                      ...(profile.prayerAdhans ?? {}),
                                      [key]: e.target.value,
                                    },
                                  })
                                }
                                className="w-full sm:max-w-xs min-w-0 min-h-[42px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-3 py-2 text-xs font-medium text-stone-900 dark:text-stone-100"
                              >
                                {allowedAdhans.map((track) => (
                                  <option key={track.id} value={track.id}>
                                    {track.name} ({track.origin})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <span className="text-xs text-stone-500 dark:text-stone-400">
                              نوع التنبيه المحدد: {modeLabel}
                            </span>
                          )}

                          {isThisAdhanRinging ? (
                            <button
                              type="button"
                              onClick={() => stopActiveAdhan()}
                              className="btn-gold w-full sm:w-auto min-h-[42px] py-2 px-3 text-xs"
                            >
                              <Square className="w-3 h-3 fill-current" />
                              <span>إيقاف الأذان</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => testPrayerAdhan(key)}
                              className="btn-secondary w-full sm:w-auto min-h-[42px] py-2 px-3 text-xs"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>تجربة التنبيه</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Collapsible Qada (Missed Prayers) Counter */}
          <div className="surface-card overflow-hidden">
            <button
              type="button"
              onClick={() => setShowQada((v) => !v)}
              className="w-full min-h-[56px] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-right cursor-pointer hover:bg-stone-50/70 dark:hover:bg-[#0F211B]/60 transition-colors"
            >
              <div>
                <h3 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
                  سجل قضاء الفوائت
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {totalQadaCount > 0
                    ? `المتبقي للقضاء: ${toArabicDigits(totalQadaCount)} صلاة`
                    : 'سجل صلوات القضاء والمتبقي منها بشكل مرتب'}
                </p>
              </div>
              <ChevronDown
                className={`w-5 h-5 text-stone-500 shrink-0 transition-transform duration-200 ${
                  showQada ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
                }`}
              />
            </button>

            {showQada && (
              <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-stone-100 dark:border-emerald-900/40 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {OBLIGATORY_PRAYER_KEYS.map((key) => (
                  <div
                    key={key}
                    className="rounded-2xl border border-stone-200/90 dark:border-emerald-900/50 bg-stone-50/70 dark:bg-[#050E0B] p-3 flex items-center justify-between sm:flex-col sm:gap-2"
                  >
                    <span className="text-xs font-bold text-stone-800 dark:text-stone-200">
                      {PRAYER_LABELS[key]}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setQadaCounts(adjustQadaCount(key, -1))}
                        aria-label={`إنقاص قضاء ${PRAYER_LABELS[key]}`}
                        className="btn-secondary w-9 h-9 p-0 rounded-xl"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-9 text-center text-sm font-bold tabular-nums text-emerald-950 dark:text-amber-200">
                        {toArabicDigits(qadaCounts[key])}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQadaCounts(adjustQadaCount(key, 1))}
                        aria-label={`إضافة قضاء ${PRAYER_LABELS[key]}`}
                        className="btn-primary w-9 h-9 p-0 rounded-xl"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'monthly' && (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-right text-xs sm:text-sm">
            <thead className="bg-stone-50 dark:bg-[#050E0B] text-stone-600 dark:text-stone-300 border-b border-stone-200 dark:border-emerald-900/50">
              <tr>
                <th className="py-3.5 px-4 font-semibold">التاريخ</th>
                <th className="py-3.5 px-3 font-semibold">الفجر</th>
                <th className="py-3.5 px-3 font-semibold">الشروق</th>
                <th className="py-3.5 px-3 font-semibold">الظهر</th>
                <th className="py-3.5 px-3 font-semibold">العصر</th>
                <th className="py-3.5 px-3 font-semibold">المغرب</th>
                <th className="py-3.5 px-3 font-semibold">العشاء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100 dark:divide-emerald-900/30 tabular-nums">
              {monthly.map((row, idx) => {
                const isToday = row.date.getDate() === now.getDate();
                return (
                  <tr
                    key={idx}
                    className={
                      isToday ? 'bg-emerald-50/80 dark:bg-emerald-900/30 font-semibold' : ''
                    }
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {toArabicDigits(row.date.getDate())} / {toArabicDigits(row.date.getMonth() + 1)} ·{' '}
                      {row.hijriDate.split(' ').slice(0, 2).join(' ')}
                    </td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.fajr)}</td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.sunrise)}</td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.dhuhr)}</td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.asr)}</td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.maghrib)}</td>
                    <td className="py-2.5 px-3">{formatTimeArabic(row.times.isha)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'adjust' && (
        <div className="surface-card p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <label className="block text-sm font-bold text-stone-800 dark:text-stone-100">
              طريقة الحساب الفلكي المناسبة لمذهبك
            </label>
            <select
              value={profile.calcMethod}
              onChange={(e) => updateProfile({ calcMethod: e.target.value as CalcMethodId })}
              className="w-full rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-4 py-3 text-sm text-stone-900 dark:text-stone-100"
            >
              {allowedMethods.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-stone-800 dark:text-stone-100">
              تعديل فروقات الدقائق يدوياً (من -٣٠ إلى +٣٠ دقيقة)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {prayerKeys.map((key) => {
                const offset = profile.prayerOffsets?.[key] ?? 0;
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-stone-200 dark:border-emerald-900/50 p-3.5 flex items-center justify-between"
                  >
                    <span className="text-sm font-medium text-stone-800 dark:text-stone-200">
                      {PRAYER_LABELS[key]}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          updateProfile({
                            prayerOffsets: {
                              ...(profile.prayerOffsets ?? {}),
                              [key]: Math.max(-30, offset - 1),
                            },
                          })
                        }
                        className="btn-secondary w-9 h-9 p-0 font-bold"
                      >
                        -
                      </button>
                      <span className="w-10 text-center text-sm font-bold tabular-nums" dir="ltr">
                        {offset > 0 ? `+${offset}` : offset}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateProfile({
                            prayerOffsets: {
                              ...(profile.prayerOffsets ?? {}),
                              [key]: Math.min(30, offset + 1),
                            },
                          })
                        }
                        className="btn-secondary w-9 h-9 p-0 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300" />
            <span>تُحفظ التعديلات وتُحدّث منبهات الصلاة تلقائياً.</span>
          </p>
        </div>
      )}

      {/* Honest Android Background / Force-Stop Guidance Link */}
      <button
        type="button"
        onClick={() => setActiveSection('notifications')}
        className="w-full text-right rounded-2xl border border-stone-200/80 dark:border-emerald-900/40 bg-stone-50/70 dark:bg-[#07110E]/60 px-4 py-3 text-xs text-stone-600 dark:text-stone-300 leading-relaxed flex items-center justify-between gap-3 cursor-pointer hover:bg-emerald-50/60 dark:hover:bg-emerald-950/40 transition-colors"
      >
        <span>
          يعمل الأذان في الخلفية عند استثناء التطبيق من توفير البطارية وتفعيل المنبهات الدقيقة. تنبيه: الإيقاف القسري (Force Stop) يوقف المنبهات حتى تفتح التطبيق مجدداً.
        </span>
        <span className="font-bold text-emerald-800 dark:text-amber-300 whitespace-nowrap shrink-0">
          ضبط الأذونات
        </span>
      </button>

      {/* Manual City Picker BottomSheet */}
      <BottomSheet
        open={citySheetOpen}
        onClose={() => setCitySheetOpen(false)}
        title="اختيار المدينة أو الموقع"
        subtitle={`المدينة الحالية: ${profile.city} (${profile.country})`}
        backLayerId="prayer-city-picker"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <button
            type="button"
            disabled={locationSyncing}
            onClick={async () => {
              await handleUseGPS();
              setCitySheetOpen(false);
            }}
            className="btn-primary w-full min-h-[44px] text-xs sm:text-sm"
          >
            {locationSyncing ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <MapPin className="w-4 h-4 shrink-0" />
            )}
            <span>{locationSyncing ? 'جاري تحديد موقعك...' : 'استخدام الموقع الجغرافي التلقائي (GPS)'}</span>
          </button>

          <form onSubmit={handleSearchWorldCity} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                placeholder="ابحث باسم المدينة أو الدولة..."
                className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] pr-9 pl-3 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>
            <button
              type="submit"
              disabled={geoLoading || !cityQuery.trim()}
              className="btn-secondary min-h-[44px] px-4 text-xs sm:text-sm shrink-0"
            >
              {geoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'بحث عالمي'}
            </button>
          </form>

          {geoError && (
            <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 rounded-xl px-3 py-2">
              {geoError}
            </p>
          )}

          {geoResults.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-bold text-emerald-950 dark:text-amber-200">
                نتائج البحث العالمي
              </p>
              <div className="divide-y divide-stone-200/70 dark:divide-emerald-900/40 rounded-2xl border border-stone-200/80 dark:border-emerald-900/50 overflow-hidden max-h-52 overflow-y-auto">
                {geoResults.map((item, idx) => (
                  <button
                    key={`${item.lat}-${item.lon}-${idx}`}
                    type="button"
                    onClick={() => handleSelectGeoCity(item)}
                    className="w-full text-right px-3.5 py-2.5 text-xs sm:text-sm text-stone-800 dark:text-stone-100 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/50 cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span className="truncate">{item.display_name}</span>
                    <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <p className="text-xs font-bold text-emerald-950 dark:text-amber-200">
              المدن العربية والإسلامية الشائعة ({toArabicDigits(filteredPresets.length)})
            </p>
            <div className="divide-y divide-stone-200/70 dark:divide-emerald-900/40 rounded-2xl border border-stone-200/80 dark:border-emerald-900/50 overflow-hidden max-h-72 overflow-y-auto">
              {filteredPresets.map((preset) => {
                const isSelected = profile.city === preset.city;
                return (
                  <button
                    key={`${preset.city}-${preset.country}`}
                    type="button"
                    onClick={() => handleSelectPresetCity(preset)}
                    className={`w-full text-right px-3.5 py-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-amber-200 font-bold'
                        : 'text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-[#0F211B]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm truncate">{preset.city}</p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                        {preset.country}
                      </p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
