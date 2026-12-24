import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Volume2,
  Mic,
  HeartHandshake,
  Sparkles,
  Scale,
  BookMarked,
  Check,
  Clock,
  Share2,
  Plus,
  Minus,
  Moon,
  RotateCcw,
  X,
  MoonStar,
  Image as ImageIcon,
  Flame,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ShareCardModal, type ShareCardPayload } from '../ShareCardModal';
import { SleepModeSheet } from '../SleepModeSheet';
import { RamadanHeroCountdown } from '../RamadanWelcomeSection';
import { RamadanDailyDuaCard } from '../RamadanDailyDuaCard';
import ramadanHeroImg from '../../assets/images/ramadan_hero_lanterns_1796977282877.jpg';
import {
  playSoftTasbihTone,
  triggerHapticFeedback,
  unlockAudioEngine,
} from '../../lib/audioManager';
import {
  computeDailyPrayerTimes,
  formatTimeArabic,
  getLocalDateKey,
  PRAYER_LABELS,
  toArabicDigits,
} from '../../lib/prayerEngine';
import { computeCurrentStreak } from '../../lib/dailyProgress';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import { ADHKAR_ITEMS } from '../../data/adhkarData';
import { getMadhhabGuide } from '../../data/madhahibData';
import type { AppSection, PrayerKey } from '../../types/islamic';

export const HomeDashboard: React.FC = () => {
  const { profile, updateProfile, quranSurahs, openQuranAt, openTafsirAt, setActiveSection } =
    useApp();

  const [now, setNow] = useState(() => new Date());
  const [dhikrTapCount, setDhikrTapCount] = useState(0);
  const [shareFeedback, setShareFeedback] = useState(false);
  const [showSleepSheet, setShowSleepSheet] = useState(false);
  const [shareCardPayload, setShareCardPayload] = useState<ShareCardPayload | null>(null);
  const [mobileDailyTab, setMobileDailyTab] = useState<'dua' | 'ayah' | 'dhikr'>('dua');

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const prayerInfo = useMemo(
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

  const countdownStr = useMemo(() => {
    const diff = Math.max(0, prayerInfo.nextPrayerTime.getTime() - now.getTime());
    const hrs = Math.floor(diff / 3_600_000);
    const mins = Math.floor((diff % 3_600_000) / 60_000);
    const secs = Math.floor((diff % 60_000) / 1000);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }, [prayerInfo.nextPrayerTime, now]);

  const madhhabGuide = useMemo(() => getMadhhabGuide(profile.madhhab), [profile.madhhab]);

  const ayahOfDay = useMemo(() => {
    const fallback = {
      surahNumber: 13,
      surahName: 'سُورَةُ الرَّعْدِ',
      ayahNumber: 28,
      text: 'الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
    };
    if (quranSurahs.length === 0) return fallback;
    const dayOfYear = Math.floor(
      (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000
    );
    const shortSurahs = quranSurahs.filter((s) => s.ayahs.length >= 3);
    const surah = shortSurahs[dayOfYear % shortSurahs.length];
    if (!surah) return fallback;
    const ayah = surah.ayahs[dayOfYear % surah.ayahs.length];
    return {
      surahNumber: surah.number,
      surahName: surah.name,
      ayahNumber: ayah.numberInSurah,
      text: ayah.text,
    };
  }, [quranSurahs, now]);

  const dhikrOfDay = useMemo(() => {
    const eligible = ADHKAR_ITEMS.filter((item) => {
      if (item.madhhabScope === 'all') return true;
      if (item.madhhabScope === 'sunni_all') return profile.madhhab !== 'jafari';
      return item.madhhabScope === profile.madhhab;
    });
    const dayIdx = now.getDate() % eligible.length;
    return eligible[dayIdx] ?? ADHKAR_ITEMS[0];
  }, [now, profile.madhhab]);

  const todayKey = getLocalDateKey(now);
  const completedToday =
    profile.wirdDateKey === todayKey ? profile.wirdCompletedPagesToday ?? 0 : 0;
  const targetPages = profile.wirdTargetPages ?? 4;
  const wirdPercent = Math.min(100, Math.round((completedToday / targetPages) * 100));
  const streakCount = useMemo(() => computeCurrentStreak(now), [now, completedToday]);

  const adjustWird = (delta: number) => {
    const nextVal = Math.max(0, Math.min(604, completedToday + delta));
    updateProfile({
      wirdCompletedPagesToday: nextVal,
      wirdDateKey: todayKey,
    });
  };

  const handleShareAyah = async () => {
    const content = `﴿${ayahOfDay.text}﴾\n[${ayahOfDay.surahName} - آية ${ayahOfDay.ayahNumber}]\n— تطبيق السكينة\n${OFFICIAL_APP_URL}`;
    if (navigator.share) {
      try {
        await navigator.share({ text: content });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(content);
      setShareFeedback(true);
      setTimeout(() => setShareFeedback(false), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const quickNavItems: Array<{
    id: string;
    label: string;
    icon: React.ReactNode;
    onClick: () => void;
  }> = [
    {
      id: 'quran',
      label: 'المصحف',
      icon: <BookOpen className="w-5 h-5" />,
      onClick: () => setActiveSection('quran'),
    },
    {
      id: 'ramadan',
      label: 'زاد رمضان',
      icon: <MoonStar className="w-5 h-5" />,
      onClick: () => setActiveSection('ramadan'),
    },
    {
      id: 'tasbih',
      label: 'المسبحة',
      icon: <Sparkles className="w-5 h-5" />,
      onClick: () => setActiveSection('tasbih'),
    },
    {
      id: 'qibla',
      label: 'القبلة',
      icon: <Compass className="w-5 h-5" />,
      onClick: () => setActiveSection('qibla'),
    },
    {
      id: 'sleep',
      label: 'أذكار النوم',
      icon: <Moon className="w-5 h-5" />,
      onClick: () => setShowSleepSheet(true),
    },
    {
      id: 'reciters',
      label: 'القراء',
      icon: <Mic className="w-5 h-5" />,
      onClick: () => setActiveSection('reciters'),
    },
    {
      id: 'tafsir',
      label: 'التفسير',
      icon: <BookMarked className="w-5 h-5" />,
      onClick: () => setActiveSection('tafsir'),
    },
    {
      id: 'adhkar',
      label: 'الأذكار',
      icon: <HeartHandshake className="w-5 h-5" />,
      onClick: () => setActiveSection('adhkar'),
    },
    ...(profile.madhhab === 'jafari'
      ? [
          {
            id: 'haqiba',
            label: 'حقيبة المؤمن',
            icon: <Scale className="w-5 h-5" />,
            onClick: () => setActiveSection('haqiba' as AppSection),
          },
        ]
      : []),
  ];

  const prayerKeys: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const lastSurahName =
    quranSurahs.find((s) => s.number === (profile.lastReadSurah ?? 1))?.name ?? 'سُورَةُ ٱلْفَاتِحَةِ';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Unified Focal Prayer & Ramadan Hero Card */}
      <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-amber-400/35 dark:border-amber-400/25 bg-emerald-950 text-white shadow-xl">
        <img
          src={ramadanHeroImg}
          alt="صحن المسجد الهادئ وأجواء رمضان في تطبيق السكينة"
          referrerPolicy="no-referrer"
          onError={(e) => {
            e.currentTarget.src = '/images/sakina_mosque_hero_1795742913489.jpg';
          }}
          className="absolute inset-0 w-full h-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#021C15]/96 via-[#042E22]/85 to-[#064E3B]/65" />

        <div className="relative z-10 p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-3">
            <div>
              <p className="text-xs sm:text-sm font-semibold text-amber-300">
                {prayerInfo.hijriDate}
              </p>
              <p className="text-[11px] sm:text-xs text-emerald-100/80 mt-0.5">
                {prayerInfo.gregorianDate}
              </p>
            </div>
            <div className="text-xs text-emerald-100/90 flex items-center gap-1.5">
              <span>{profile.city}</span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setActiveSection('madhahib')}
                className="underline decoration-amber-400/70 underline-offset-4 hover:text-amber-300 transition-colors cursor-pointer"
              >
                {madhhabGuide.name}
              </button>
            </div>
          </div>

          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-emerald-200/85">الصلاة القادمة</p>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white">
                  {PRAYER_LABELS[prayerInfo.nextPrayer]}
                </h1>
                <span className="text-base sm:text-xl font-medium text-amber-300 tabular-nums">
                  {formatTimeArabic(prayerInfo.nextPrayerTime)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2.5 bg-black/30 backdrop-blur-md border border-white/15 rounded-2xl px-3.5 py-2.5">
              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
              <div>
                <p className="text-[10px] text-emerald-200/80 leading-none">المتبقي</p>
                <p className="text-base sm:text-xl font-bold text-white tabular-nums mt-0.5" dir="ltr">
                  {countdownStr}
                </p>
              </div>
            </div>
          </div>

          <div className="flex overflow-x-auto snap-x gap-1.5 pb-0.5 no-scrollbar sm:grid sm:grid-cols-6 sm:gap-2 sm:overflow-visible">
            {prayerKeys.map((key) => {
              const isNext = prayerInfo.nextPrayer === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveSection('prayer')}
                  className={`min-w-[82px] shrink-0 snap-start sm:min-w-0 rounded-xl px-2.5 py-1.5 sm:p-2.5 text-right transition-all border cursor-pointer active:scale-[0.98] ${
                    isNext
                      ? 'bg-gradient-to-b from-amber-300/25 to-amber-500/15 border-amber-300/80 text-white'
                      : 'bg-white/10 border-white/10 text-emerald-50 hover:bg-white/15'
                  }`}
                >
                  <p className={`text-[11px] ${isNext ? 'text-amber-200 font-semibold' : 'text-emerald-200/80'}`}>
                    {PRAYER_LABELS[key]}
                  </p>
                  <p className="mt-0.5 text-xs sm:text-sm font-bold tabular-nums">
                    {formatTimeArabic(prayerInfo.times[key])}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Direct Prominent Continue Reading Quran Action */}
          <button
            type="button"
            onClick={() => openQuranAt(profile.lastReadSurah ?? 1, profile.lastReadAyah ?? 1)}
            className="w-full min-h-[48px] rounded-2xl bg-gradient-to-l from-[#EBD082] via-[#DFC06B] to-[#C89E3B] hover:brightness-105 text-[#04241B] px-4 py-2.5 flex items-center justify-between gap-3 shadow-md active:scale-[0.985] transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <BookOpen className="w-5 h-5 shrink-0" />
              <div className="min-w-0 text-right">
                <p className="text-sm font-bold leading-tight">متابعة قراءة القرآن</p>
                <p className="text-[11px] text-[#05291E]/85 truncate">
                  {lastSurahName} · آية {toArabicDigits(profile.lastReadAyah ?? 1)}
                </p>
              </div>
            </div>
            <span className="text-xs font-bold whitespace-nowrap shrink-0">افتح ←</span>
          </button>

          {/* Integrated Seasonal Ramadan Strip inside the Hero */}
          <RamadanHeroCountdown
            now={now}
            fajrTime={prayerInfo.times.fajr}
            maghribTime={prayerInfo.times.maghrib}
            city={profile.city}
            onOpenQuran={() => setActiveSection('ramadan')}
          />
        </div>
      </section>

      {/* Sleek Mobile Snap Strip / Desktop App Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-stone-100">
            أقسام السكينة
          </h2>
          <span className="sm:hidden text-[11px] text-stone-400 dark:text-stone-500">
            اسحب للتصفح
          </span>
        </div>

        <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 no-scrollbar sm:grid sm:grid-cols-4 lg:grid-cols-5 sm:gap-3.5 sm:overflow-visible">
          {quickNavItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="group surface-card min-w-[92px] shrink-0 snap-start p-3 sm:p-4 min-h-[96px] sm:min-w-0 sm:min-h-[112px] flex flex-col items-center justify-center gap-2.5 text-center hover:border-emerald-700/60 dark:hover:border-amber-400/60 active:scale-[0.97] transition-all cursor-pointer"
            >
              <div className="w-11 h-11 rounded-2xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-800 dark:text-amber-300 flex items-center justify-center group-hover:bg-gradient-to-b group-hover:from-[#09644C] group-hover:to-[#054131] group-hover:text-white dark:group-hover:from-[#EBD082] dark:group-hover:to-[#C89E3B] dark:group-hover:text-[#05291E] transition-all">
                {item.icon}
              </div>
              <span className="font-bold text-xs sm:text-sm text-stone-900 dark:text-stone-100 leading-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Mobile Focused Daily Experience: Compact Wird Strip + Tabbed Daily Card */}
      <section className="md:hidden space-y-3.5">
        {/* Compact Horizontal Wird Strip + Streak + Khatma Link */}
        <div className="surface-card p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                  وردي اليوم
                </h3>
                <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {toArabicDigits(completedToday)} / {toArabicDigits(targetPages)} ص
                </span>
                {streakCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    <Flame className="w-3.5 h-3.5" />
                    <span>{toArabicDigits(streakCount)} ي</span>
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {lastSurahName} · آية {toArabicDigits(profile.lastReadAyah ?? 1)} ·{' '}
                <button
                  type="button"
                  onClick={() => setActiveSection('ramadan')}
                  className="text-emerald-800 dark:text-amber-300 font-semibold hover:underline cursor-pointer"
                >
                  خطة الختمة
                </button>
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => adjustWird(-1)}
                aria-label="إنقاص صفحة"
                className="btn-secondary w-10 h-10 p-0 rounded-xl"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => adjustWird(1)}
                aria-label="إتمام صفحة"
                className="btn-primary w-10 h-10 p-0 rounded-xl"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openQuranAt(profile.lastReadSurah ?? 1, profile.lastReadAyah ?? 1)}
                className="btn-secondary h-10 px-3 text-xs text-emerald-900 dark:text-amber-200 rounded-xl"
              >
                متابعة
              </button>
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-stone-100 dark:bg-emerald-950 overflow-hidden">
            <div
              className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
              style={{ width: `${wirdPercent}%` }}
            />
          </div>
        </div>

        {/* Segmented Tabs for Daily Essentials */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-stone-200/60 dark:bg-[#0B1914] border border-stone-200/80 dark:border-emerald-900/50">
            {(
              [
                { id: 'dua', label: 'دعاء رمضان' },
                { id: 'ayah', label: 'آية اليوم' },
                { id: 'dhikr', label: 'ذكر اليوم' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileDailyTab(tab.id)}
                className={`min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  mobileDailyTab === tab.id
                    ? 'bg-white dark:bg-emerald-900/80 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mobileDailyTab === 'dua' ? (
            <RamadanDailyDuaCard
              now={now}
              soundEnabled={profile.soundEnabled !== false}
              vibrateEnabled={profile.vibrateEnabled !== false}
            />
          ) : mobileDailyTab === 'ayah' ? (
            <div className="surface-card p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                    آية اليوم
                  </span>
                  <span className="truncate">
                    {ayahOfDay.surahName} · آية {toArabicDigits(ayahOfDay.ayahNumber)}
                  </span>
                </div>
                <p className="font-quran text-lg text-stone-900 dark:text-stone-100 leading-loose py-0.5">
                  ﴿{ayahOfDay.text}﴾
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => openQuranAt(ayahOfDay.surahNumber, ayahOfDay.ayahNumber)}
                    className="btn-primary flex-1 min-h-[44px] py-2 px-3 text-xs whitespace-nowrap"
                  >
                    المصحف
                  </button>
                  <button
                    type="button"
                    onClick={() => openTafsirAt(ayahOfDay.surahNumber, ayahOfDay.ayahNumber)}
                    className="btn-gold flex-1 min-h-[44px] py-2 px-3 text-xs whitespace-nowrap"
                  >
                    التفسير
                  </button>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setShareCardPayload({
                        kind: 'ayah',
                        badge: 'آية اليوم',
                        mainText: ayahOfDay.text,
                        sourceLabel: `${ayahOfDay.surahName} · آية ${ayahOfDay.ayahNumber}`,
                        subtitle: prayerInfo.hijriDate,
                      })
                    }
                    aria-label="تصميم بطاقة صورة"
                    title="تصميم بطاقة صورة"
                    className="btn-secondary w-11 h-11 p-0 rounded-xl"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShareAyah}
                    aria-label="مشاركة الآية"
                    title={shareFeedback ? 'تم النسخ' : 'مشاركة الآية'}
                    className="btn-secondary w-11 h-11 p-0 rounded-xl"
                  >
                    {shareFeedback ? (
                      <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="surface-card p-4 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
                  <span className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                    ذكر اليوم
                  </span>
                  <span className="tabular-nums">التكرار: {toArabicDigits(dhikrOfDay.count)}</span>
                </div>
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  {dhikrOfDay.title}
                </p>
                <p className="font-quran text-lg text-stone-900 dark:text-stone-100 leading-loose">
                  {dhikrOfDay.text}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={dhikrTapCount >= dhikrOfDay.count}
                    onClick={() => {
                      const next = dhikrTapCount + 1;
                      const isJustCompleted = next === dhikrOfDay.count;
                      triggerHapticFeedback(
                        isJustCompleted ? [110, 60, 170] : 42,
                        profile.vibrateEnabled !== false
                      );
                      unlockAudioEngine();
                      if (profile.soundEnabled !== false) {
                        playSoftTasbihTone(isJustCompleted);
                      }
                      setDhikrTapCount(next);
                    }}
                    className={`${
                      dhikrTapCount >= dhikrOfDay.count ? 'btn-gold' : 'btn-primary'
                    } min-h-[44px] py-2 px-4 text-xs tabular-nums`}
                  >
                    {dhikrTapCount >= dhikrOfDay.count ? (
                      <>
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>تم إتمام الذكر</span>
                      </>
                    ) : (
                      <span>
                        تسبيح ({toArabicDigits(dhikrTapCount)} / {toArabicDigits(dhikrOfDay.count)})
                      </span>
                    )}
                  </button>

                  {dhikrTapCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setDhikrTapCount(0)}
                      aria-label="إعادة عد ذكر اليوم"
                      title="إعادة عد ذكر اليوم"
                      className="btn-secondary w-11 h-11 p-0 rounded-xl"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setActiveSection('adhkar')}
                  className="text-xs font-medium text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer min-h-[44px] px-1"
                >
                  كل الأذكار
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Desktop & Tablet Symmetrical 2x2 Grid */}
      <section className="hidden md:grid md:grid-cols-2 gap-4">
        <RamadanDailyDuaCard
          now={now}
          soundEnabled={profile.soundEnabled !== false}
          vibrateEnabled={profile.vibrateEnabled !== false}
        />

        <div className="surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-emerald-950 dark:text-amber-200">
                  وردي اليوم
                </h3>
                {streakCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    <Flame className="w-3.5 h-3.5" />
                    <span>سلسلة {toArabicDigits(streakCount)} أيام</span>
                  </span>
                )}
              </div>
              <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                {toArabicDigits(completedToday)} / {toArabicDigits(targetPages)} صفحات
              </span>
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-300">
              {lastSurahName} · آية {toArabicDigits(profile.lastReadAyah ?? 1)} ·{' '}
              <button
                type="button"
                onClick={() => setActiveSection('ramadan')}
                className="text-xs font-semibold text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                مربوط بخطة الختمة
              </button>
            </p>
            <div className="w-full h-2 rounded-full bg-stone-100 dark:bg-emerald-950 overflow-hidden">
              <div
                className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
                style={{ width: `${wirdPercent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => adjustWird(-1)}
                aria-label="إنقاص صفحة"
                className="btn-secondary w-11 h-11 p-0"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => adjustWird(1)}
                aria-label="إتمام صفحة"
                className="btn-primary w-11 h-11 p-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => openQuranAt(profile.lastReadSurah ?? 1, profile.lastReadAyah ?? 1)}
              className="btn-secondary py-2 px-3.5 text-xs text-emerald-900 dark:text-amber-200"
            >
              متابعة القراءة
            </button>
          </div>
        </div>

        <div className="surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
              <span className="text-base font-bold text-emerald-950 dark:text-amber-200">
                ذكر اليوم
              </span>
              <span className="tabular-nums">التكرار: {toArabicDigits(dhikrOfDay.count)}</span>
            </div>
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              {dhikrOfDay.title}
            </p>
            <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed line-clamp-3">
              {dhikrOfDay.text}
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={dhikrTapCount >= dhikrOfDay.count}
                onClick={() => {
                  const next = dhikrTapCount + 1;
                  const isJustCompleted = next === dhikrOfDay.count;
                  triggerHapticFeedback(
                    isJustCompleted ? [110, 60, 170] : 42,
                    profile.vibrateEnabled !== false
                  );
                  unlockAudioEngine();
                  if (profile.soundEnabled !== false) {
                    playSoftTasbihTone(isJustCompleted);
                  }
                  setDhikrTapCount(next);
                }}
                className={`${
                  dhikrTapCount >= dhikrOfDay.count ? 'btn-gold' : 'btn-primary'
                } py-2 px-4 text-xs tabular-nums`}
              >
                {dhikrTapCount >= dhikrOfDay.count ? (
                  <>
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span>تم إتمام الذكر</span>
                  </>
                ) : (
                  <span>
                    تسبيح ({toArabicDigits(dhikrTapCount)} / {toArabicDigits(dhikrOfDay.count)})
                  </span>
                )}
              </button>

              {dhikrTapCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDhikrTapCount(0)}
                  aria-label="إعادة عد ذكر اليوم"
                  title="إعادة عد ذكر اليوم"
                  className="btn-secondary w-10 h-10 p-0 rounded-xl"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('adhkar')}
              className="text-xs font-medium text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer min-h-[40px] px-1"
            >
              كل الأذكار
            </button>
          </div>
        </div>

        <div className="surface-card p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span className="text-base font-bold text-emerald-950 dark:text-amber-200">
                آية اليوم
              </span>
              <span className="truncate">
                {ayahOfDay.surahName} · آية {toArabicDigits(ayahOfDay.ayahNumber)}
              </span>
            </div>
            <p className="font-quran text-xl text-stone-900 dark:text-stone-100 leading-loose py-0.5">
              ﴿{ayahOfDay.text}﴾
            </p>
          </div>

          <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => openQuranAt(ayahOfDay.surahNumber, ayahOfDay.ayahNumber)}
                className="btn-primary flex-1 min-h-[44px] py-2 px-3 text-xs whitespace-nowrap"
              >
                المصحف
              </button>
              <button
                type="button"
                onClick={() => openTafsirAt(ayahOfDay.surahNumber, ayahOfDay.ayahNumber)}
                className="btn-gold flex-1 min-h-[44px] py-2 px-3 text-xs whitespace-nowrap"
              >
                التفسير
              </button>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setShareCardPayload({
                    kind: 'ayah',
                    badge: 'آية اليوم',
                    mainText: ayahOfDay.text,
                    sourceLabel: `${ayahOfDay.surahName} · آية ${ayahOfDay.ayahNumber}`,
                    subtitle: prayerInfo.hijriDate,
                  })
                }
                aria-label="تصميم بطاقة صورة"
                title="تصميم بطاقة صورة"
                className="btn-secondary w-11 h-11 p-0 rounded-xl"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleShareAyah}
                aria-label="مشاركة الآية"
                title={shareFeedback ? 'تم النسخ' : 'مشاركة الآية'}
                className="btn-secondary w-11 h-11 p-0 rounded-xl"
              >
                {shareFeedback ? (
                  <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      <ShareCardModal payload={shareCardPayload} onClose={() => setShareCardPayload(null)} />
      <SleepModeSheet open={showSleepSheet} onClose={() => setShowSleepSheet(false)} />
    </div>
  );
};
