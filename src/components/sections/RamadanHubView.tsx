import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calculator,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  HeartHandshake,
  MoonStar,
  RotateCcw,
  Scale,
  Share2,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  computeRamadanCountdown,
  computeRamadanImsakiyah,
  formatTimeArabic,
  getLocalDateKey,
  toArabicDigits,
} from '../../lib/prayerEngine';
import { getMadhhabGuide } from '../../data/madhahibData';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import { playSoftTasbihTone, triggerHapticFeedback, unlockAudioEngine } from '../../lib/audioManager';
import type { MadhhabId } from '../../types/islamic';

export type RamadanHubTab = 'khatma' | 'imsakiyah' | 'worship' | 'zakat';

const KHATMA_STORAGE_KEY = 'sakina_khatma_plan_v1';
const WORSHIP_STORAGE_KEY = 'sakina_worship_tracker_v1';

const KHATMA_PRAYERS = [
  { id: 'fajr', label: 'بعد صلاة الفجر' },
  { id: 'dhuhr', label: 'بعد صلاة الظهر' },
  { id: 'asr', label: 'بعد صلاة العصر' },
  { id: 'maghrib', label: 'بعد صلاة المغرب' },
  { id: 'isha', label: 'بعد صلاة العشاء' },
] as const;

const WORSHIP_GROUPS = [
  {
    title: 'السنن وقيام رمضان',
    items: [
      { id: 'n_rawatib', label: 'السنن الرواتب / النوافل' },
      { id: 'n_duha', label: 'صلاة الضحى' },
      { id: 'n_tarawih', label: 'التراويح / قيام الليل' },
      { id: 'n_witr', label: 'صلاة الوتر' },
    ],
  },
  {
    title: 'الطاعات اليومية',
    items: [
      { id: 'd_adhkar', label: 'أذكار الصباح والمساء' },
      { id: 'd_sadaqah', label: 'صدقة أو إطعام اليوم' },
      { id: 'd_tasbih', label: 'الاستغفار والتسبيح' },
    ],
  },
] as const;

const FASTING_RULINGS_BY_MADHHAB: Record<
  MadhhabId,
  {
    title: string;
    points: Array<{ heading: string; detail: string }>;
  }
> = {
  hanafi: {
    title: 'ملخص أحكام الصيام والزكاة — المذهب الحنفي',
    points: [
      {
        heading: 'وقت نية صوم رمضان',
        detail: 'تصح نية صوم رمضان من الليل وتمتد إلى ما قبل نصف النهار الشرعي (الضحوة الكبرى) إن لم يتناول مفطراً.',
      },
      {
        heading: 'زكاة الفطرة',
        detail: 'تجب على المسلم المالك للنصاب الفائض عن حاجته الأصلية، وتُقدّر بنصف صاع من بُرّ أو صاع من تمر/شعير ويجوز إخراج قيمتها نقداً.',
      },
      {
        heading: 'الأكل والشرب نسياناً',
        detail: 'من أكل أو شرب ناسياً وهو صائم فصومه صحيح ولا قضاء عليه ولا كفارة.',
      },
      {
        heading: 'القطرات والحقن',
        detail: 'الحقن العضلية والوريدية غير المغذية لا تفطر عند الحنفية، ويفسد الصوم بتعمد الأكل أو الشرب أو الجماع.',
      },
    ],
  },
  maliki: {
    title: 'ملخص أحكام الصيام والزكاة — المذهب المالكي',
    points: [
      {
        heading: 'نية الشهر',
        detail: 'تكفي نية واحدة مبيّتة في أول ليلة لصوم الشهر كله ما لم ينقطع التتابع بسفر أو مرض.',
      },
      {
        heading: 'زكاة الفطرة',
        detail: 'صاع من غالب قوت أهل البلد عن المسلم ومن تلزمه نفقتهم، ووقت وجوبها بغروب آخر يوم من رمضان أو طلوع فجر العيد.',
      },
      {
        heading: 'دخول الماء للحلق',
        detail: 'يُراعى عدم المبالغة في المضمضة والاستنشاق؛ وإذا وصل الماء إلى الحلق عمداً أو في نفل/فرض عند المبالغة وجب القضاء.',
      },
      {
        heading: 'القيء',
        detail: 'من ذرعه القيء غلبةً فلا شيء عليه، ومن استقاء عمداً فعليه القضاء.',
      },
    ],
  },
  shafii: {
    title: 'ملخص أحكام الصيام والزكاة — المذهب الشافعي',
    points: [
      {
        heading: 'تبييت النية يومياً',
        detail: 'يجب تبييت نية صوم رمضان كل ليلة قبل طلوع الفجر لأن كل يوم عبادة مستقلة.',
      },
      {
        heading: 'زكاة الفطرة',
        detail: 'صاع من غالب قوت البلد (قرابة ٢.٥–٣ كغم) عن كل فرد، ويُسن إخراجها يوم العيد قبل الصلاة ويجوز تعجيلها من أول رمضان.',
      },
      {
        heading: 'النسيان والمفطرات',
        detail: 'الأكل أو الشرب ناسياً لا يبطل الصوم، ويبطل بتعمد إيصال عين إلى الجوف من منفذ مفتوح.',
      },
      {
        heading: 'الفدية للمعذور',
        detail: 'الشيخ الكبير والمريض الذي لا يُرجى برؤه يفطر ويطعم عن كل يوم مداً من الطعام.',
      },
    ],
  },
  hanbali: {
    title: 'ملخص أحكام الصيام والزكاة — المذهب الحنبلي',
    points: [
      {
        heading: 'النية والتسحر',
        detail: 'تُشترط النية لكل يوم من رمضان قبل الفجر، والسحور سنة مباركة يُستحب تأخيرها إلى قبيل الفجر.',
      },
      {
        heading: 'زكاة الفطرة',
        detail: 'صاع من الطعام (نحو ٣ كغم تقريباً) عن كل مسلم صغير أو كبير، والأفضل إخراجها قبل صلاة العيد ويجوز قبل العيد بيوم أو يومين.',
      },
      {
        heading: 'تعجيل الفطر',
        detail: 'يُسن تعجيل الفطر فور تحقق غروب الشمس على رطب أو تمر فإن لم يجد فعلى ماء.',
      },
      {
        heading: 'الكفارة الكبرى',
        detail: 'تجب الكفارة المغلظة مع القضاء على من أفسد صوم رمضان عمداً بالجماع في نهار رمضان.',
      },
    ],
  },
  jafari: {
    title: 'ملخص أحكام الصيام والزكاة والخمس — المذهب الجعفري',
    points: [
      {
        heading: 'الإمساك والإفطار',
        detail: 'يمسك الصائم من الفجر الصادق حتى ذهاب الحمرة المشرقية عن قمة الرأس (بعد سقوط القرص بنحو ١٢–١٥ دقيقة تقريباً).',
      },
      {
        heading: 'المفطرات المعتبرة',
        detail: 'الأكل والشرب عمداً، تعمد البقاء على الجنابة حتى الفجر، رمس تمام الرأس في الماء على المشهور، والكذب على الله ورسوله والأئمة عمداً على الأحوط.',
      },
      {
        heading: 'زكاة الفطرة',
        detail: 'تجب على المكلف العاقل غير الفقير عن نفسه ومن يعولهم ليلة العيد بمقدار صاع (قرابة ٣ كغم) من قوت البلد أو قيمته نقداً.',
      },
      {
        heading: 'الخمس السنوي',
        detail: 'يجب الخمس (٢٠٪) في الفاضل عن مؤونة السنة من الأرباح والمكاسب، ويُقسّم بين سهم الإمام وسهم السادة وفق ضوابط المرجع.',
      },
    ],
  },
};

interface KhatmaState {
  khatmasCount: number; // 1, 2, or 3
  checkedSlots: Record<string, boolean>; // key: `${hijriYear}-d${day}-${prayerId}`
}

interface RamadanHubViewProps {
  initialTab?: RamadanHubTab;
}

export const RamadanHubView: React.FC<RamadanHubViewProps> = ({ initialTab = 'khatma' }) => {
  const { profile, updateProfile, quranSurahs, openQuranAt, setActiveSection } = useApp();
  const [activeTab, setActiveTab] = useState<RamadanHubTab>(initialTab);
  const now = useMemo(() => new Date(), []);
  const countdown = useMemo(() => computeRamadanCountdown(now), [now]);
  const madhhabGuide = useMemo(() => getMadhhabGuide(profile.madhhab), [profile.madhhab]);

  // Update tab if user navigates here explicitly with a specific sub-intent
  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // ---------------- 1. Khatma Planner State ----------------
  const defaultDay = countdown.isRamadan && countdown.ramadanDay ? countdown.ramadanDay : 1;
  const [khatmaDay, setKhatmaDay] = useState<number>(defaultDay);
  const [khatma, setKhatma] = useState<KhatmaState>(() => {
    try {
      const raw = window.localStorage.getItem(KHATMA_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as KhatmaState;
        return {
          khatmasCount: [1, 2, 3].includes(parsed.khatmasCount) ? parsed.khatmasCount : 1,
          checkedSlots: parsed.checkedSlots ?? {},
        };
      }
    } catch {
      // Ignore storage errors
    }
    return { khatmasCount: 1, checkedSlots: {} };
  });

  const saveKhatma = (next: KhatmaState) => {
    setKhatma(next);
    try {
      window.localStorage.setItem(KHATMA_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  // Compute page ranges for the selected day & khatmasCount (604 pages per khatma across 30 days = 150 prayer slots)
  const totalSlotsPerKhatma = 30 * 5; // 150
  const pagesPerKhatma = 604;
  const khatmaDailySlots = useMemo(() => {
    const pagesPerSlotExact = (pagesPerKhatma * khatma.khatmasCount) / totalSlotsPerKhatma;
    return KHATMA_PRAYERS.map((prayer, idx) => {
      const globalIdx = (khatmaDay - 1) * 5 + idx;
      const rawStart = Math.floor(globalIdx * pagesPerSlotExact) + 1;
      const rawEnd = Math.floor((globalIdx + 1) * pagesPerSlotExact);
      const mushafStart = ((rawStart - 1) % 604) + 1;
      const mushafEnd = Math.max(mushafStart, ((Math.max(rawStart, rawEnd) - 1) % 604) + 1);
      const slotKey = `${countdown.hijriYear}-k${khatma.khatmasCount}-d${khatmaDay}-${prayer.id}`;
      return {
        ...prayer,
        startPage: mushafStart,
        endPage: mushafEnd,
        pagesCount: Math.max(1, rawEnd - rawStart + 1),
        slotKey,
        done: Boolean(khatma.checkedSlots[slotKey]),
      };
    });
  }, [khatmaDay, khatma.khatmasCount, khatma.checkedSlots, countdown.hijriYear]);

  const khatmaCompletedSlotsCount = useMemo(() => {
    let count = 0;
    for (let d = 1; d <= 30; d++) {
      for (const p of KHATMA_PRAYERS) {
        const key = `${countdown.hijriYear}-k${khatma.khatmasCount}-d${d}-${p.id}`;
        if (khatma.checkedSlots[key]) count++;
      }
    }
    return count;
  }, [khatma.checkedSlots, khatma.khatmasCount, countdown.hijriYear]);

  const khatmaPct = Math.round((khatmaCompletedSlotsCount / 150) * 100);

  const openMushafAtPage = (page: number) => {
    for (const surah of quranSurahs) {
      const ayah = surah.ayahs.find((a) => a.page >= page);
      if (ayah) {
        openQuranAt(surah.number, ayah.numberInSurah);
        return;
      }
    }
    openQuranAt(1, 1);
  };

  // ---------------- 2. Ramadan Imsakiyah ----------------
  const imsakiyah = useMemo(
    () =>
      computeRamadanImsakiyah(
        now,
        profile.latitude,
        profile.longitude,
        profile.calcMethod,
        profile.madhhab,
        profile.prayerOffsets ?? {}
      ),
    [now, profile.latitude, profile.longitude, profile.calcMethod, profile.madhhab, profile.prayerOffsets]
  );
  const [imsakiyahCopied, setImsakiyahCopied] = useState(false);

  const handleShareImsakiyah = async () => {
    const first = imsakiyah.days[0];
    const last = imsakiyah.days[imsakiyah.days.length - 1];
    const lines = [
      `🌙 إمساكية شهر رمضان المبارك ${toArabicDigits(imsakiyah.hijriYear)} هـ — ${profile.city}`,
      `المذهب: ${madhhabGuide.name}`,
      '',
      ...(first
        ? [
            `١ رمضان (${first.gregorianShort}): إمساك ${formatTimeArabic(first.imsak)} · فجر ${formatTimeArabic(first.times.fajr)} · إفطار ${formatTimeArabic(first.times.maghrib)}`,
          ]
        : []),
      ...(last
        ? [
            `${toArabicDigits(last.ramadanDay)} رمضان (${last.gregorianShort}): إمساك ${formatTimeArabic(last.imsak)} · فجر ${formatTimeArabic(last.times.fajr)} · إفطار ${formatTimeArabic(last.times.maghrib)}`,
          ]
        : []),
      '',
      `تطبيق السكينة — ${OFFICIAL_APP_URL}`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: `إمساكية رمضان — ${profile.city}`, text: lines });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(lines);
      setImsakiyahCopied(true);
      window.setTimeout(() => setImsakiyahCopied(false), 2200);
    } catch {
      // Ignore clipboard failure
    }
  };

  // ---------------- 3. Daily Worship Tracker ----------------
  const [worshipDateOffset, setWorshipDateOffset] = useState(0);
  const selectedWorshipDate = useMemo(() => {
    const d = new Date(now);
    d.setDate(d.getDate() + worshipDateOffset);
    return d;
  }, [now, worshipDateOffset]);
  const worshipDateKey = getLocalDateKey(selectedWorshipDate);

  const [worshipMap, setWorshipMap] = useState<Record<string, Record<string, boolean>>>(() => {
    try {
      const raw = window.localStorage.getItem(WORSHIP_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, Record<string, boolean>>) : {};
    } catch {
      return {};
    }
  });

  const dayWorship = worshipMap[worshipDateKey] ?? {};
  const totalWorshipItems = WORSHIP_GROUPS.reduce((sum, g) => sum + g.items.length, 0);
  const doneWorshipItems = WORSHIP_GROUPS.reduce(
    (sum, g) => sum + g.items.filter((it) => Boolean(dayWorship[it.id])).length,
    0
  );
  const worshipPct = Math.round((doneWorshipItems / totalWorshipItems) * 100);

  const toggleWorshipItem = (itemId: string) => {
    const nextVal = !dayWorship[itemId];
    unlockAudioEngine();
    triggerHapticFeedback(nextVal ? 45 : 25, profile.vibrateEnabled !== false);
    if (nextVal && profile.soundEnabled !== false) {
      playSoftTasbihTone(false);
    }
    setWorshipMap((prev) => {
      const updatedDay = { ...(prev[worshipDateKey] ?? {}), [itemId]: nextVal };
      const next = { ...prev, [worshipDateKey]: updatedDay };
      try {
        window.localStorage.setItem(WORSHIP_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // ---------------- 4. Zakat, Fitrana & Khums Calculator ----------------
  const [currency, setCurrency] = useState<'د.ع' | 'ر.س' | '$'>('د.ع');
  const [familyMembers, setFamilyMembers] = useState<number>(4);
  const [fitranaPerPerson, setFitranaPerPerson] = useState<number>(2000);
  const [cashAndSavings, setCashAndSavings] = useState<string>('0');
  const [goldGramPrice, setGoldGramPrice] = useState<string>('120000');
  const [debtsOwed, setDebtsOwed] = useState<string>('0');
  const [annualSurplus, setAnnualSurplus] = useState<string>('0');

  const handleCurrencyChange = (nextCurrency: 'د.ع' | 'ر.س' | '$') => {
    setCurrency(nextCurrency);
    if (nextCurrency === 'د.ع') {
      setFitranaPerPerson(2000);
      setGoldGramPrice('120000');
    } else if (nextCurrency === 'ر.س') {
      setFitranaPerPerson(25);
      setGoldGramPrice('320');
    } else {
      setFitranaPerPerson(10);
      setGoldGramPrice('85');
    }
  };

  const fitranaTotal = Math.max(0, familyMembers) * Math.max(0, fitranaPerPerson);
  const netWealth = Math.max(0, (Number(cashAndSavings) || 0) - (Number(debtsOwed) || 0));
  const nisabThreshold = Math.max(0, (Number(goldGramPrice) || 0) * 85);
  const reachesNisab = nisabThreshold > 0 && netWealth >= nisabThreshold;
  const zakatDue = reachesNisab ? Math.round(netWealth * 0.025) : 0;

  const surplusNum = Math.max(0, Number(annualSurplus) || 0);
  const khumsDue = Math.round(surplusNum * 0.2);
  const khumsShare = Math.round(khumsDue / 2);

  const fastingSummary = FASTING_RULINGS_BY_MADHHAB[profile.madhhab];

  const tabs: Array<{ id: RamadanHubTab; label: string; icon: React.ReactNode }> = [
    { id: 'khatma', label: 'ختمة القرآن', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
    { id: 'imsakiyah', label: 'إمساكية رمضان', icon: <Calendar className="w-4 h-4 shrink-0" /> },
    { id: 'worship', label: 'سجل العبادات', icon: <CheckCircle2 className="w-4 h-4 shrink-0" /> },
    { id: 'zakat', label: 'الزكاة والأحكام', icon: <Calculator className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Card */}
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-950 dark:text-amber-200">
              <MoonStar className="w-5 h-5 text-amber-600 dark:text-amber-300 shrink-0" />
              <h1 className="text-xl sm:text-2xl font-bold">زاد رمضان والعبادات</h1>
            </div>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
              {profile.city} · {madhhabGuide.name} ·{' '}
              {countdown.isRamadan
                ? `اليوم ${toArabicDigits(countdown.ramadanDay ?? 1)} رمضان`
                : `تبقّى ${toArabicDigits(countdown.daysLeft)} يوماً على رمضان`}
            </p>
          </div>
        </div>

        {/* Clean Tab Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`min-h-[44px] rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] shadow-xs'
                    : 'border border-stone-200 dark:border-emerald-900/60 bg-stone-50/80 dark:bg-[#07130F] text-stone-700 dark:text-stone-200 hover:border-amber-400/50'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: Khatma Planner */}
      {activeTab === 'khatma' && (
        <div className="space-y-4">
          <div className="surface-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                  مخطط ختمة القرآن على الصلوات الخمس
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  اختر عدد الختمات ليتقسّم المصحف تلقائياً بعد كل صلاة مكتوبة
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => saveKhatma({ ...khatma, khatmasCount: count })}
                    className={`min-h-[40px] px-3.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      khatma.khatmasCount === count
                        ? 'border-amber-500 bg-amber-400/20 text-emerald-950 dark:text-amber-200'
                        : 'border-stone-200 dark:border-emerald-900/60 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {count === 1 ? 'ختمة واحدة' : count === 2 ? 'ختمتان' : '٣ ختمات'}
                  </button>
                ))}
              </div>
            </div>

            {/* Overall Progress */}
            <div className="rounded-2xl bg-stone-50 dark:bg-[#07130F] border border-stone-200/70 dark:border-emerald-900/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-emerald-900 dark:text-amber-200">
                  تقدّم الخطة الكلي ({toArabicDigits(khatmaCompletedSlotsCount)} / ١٥٠ ورداً)
                </span>
                <span className="tabular-nums text-amber-700 dark:text-amber-300">
                  {toArabicDigits(khatmaPct)}٪
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-stone-200 dark:bg-emerald-950 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
                  style={{ width: `${khatmaPct}%` }}
                />
              </div>
            </div>

            {/* Day Switcher */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setKhatmaDay((d) => (d <= 1 ? 30 : d - 1))}
                aria-label="اليوم السابق"
                className="btn-secondary w-11 h-11 p-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="text-center">
                <p className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 tabular-nums">
                  ورد اليوم {toArabicDigits(khatmaDay)} من رمضان
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                  حصة اليوم: قرابة {toArabicDigits(Math.round((604 * khatma.khatmasCount) / 30))} صفحة
                </p>
              </div>

              <button
                type="button"
                onClick={() => setKhatmaDay((d) => (d >= 30 ? 1 : d + 1))}
                aria-label="اليوم التالي"
                className="btn-secondary w-11 h-11 p-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            {/* 5 Prayer Slots */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {khatmaDailySlots.map((slot) => (
                <div
                  key={slot.id}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all ${
                    slot.done
                      ? 'border-emerald-600/60 bg-emerald-50/70 dark:bg-emerald-900/30 dark:border-amber-400/60'
                      : 'border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914]'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold text-emerald-900 dark:text-amber-200">
                      {slot.label}
                    </p>
                    <p className="text-lg font-bold text-stone-900 dark:text-white mt-1 tabular-nums">
                      ص {toArabicDigits(slot.startPage)} – {toArabicDigits(slot.endPage)}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      ({toArabicDigits(slot.pagesCount)} صفحات)
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const markingDone = !slot.done;
                        unlockAudioEngine();
                        triggerHapticFeedback(slot.done ? 25 : 65, profile.vibrateEnabled !== false);
                        if (markingDone && profile.soundEnabled !== false) playSoftTasbihTone(true);
                        saveKhatma({
                          ...khatma,
                          checkedSlots: { ...khatma.checkedSlots, [slot.slotKey]: markingDone },
                        });
                        const todayKey = getLocalDateKey(now);
                        const baseCompleted =
                          profile.wirdDateKey === todayKey
                            ? profile.wirdCompletedPagesToday ?? 0
                            : 0;
                        const nextCompleted = markingDone
                          ? Math.min(604, baseCompleted + slot.pagesCount)
                          : Math.max(0, baseCompleted - slot.pagesCount);
                        void updateProfile({
                          wirdCompletedPagesToday: nextCompleted,
                          wirdDateKey: todayKey,
                        });
                      }}
                      className={`${
                        slot.done ? 'btn-gold' : 'btn-primary'
                      } flex-1 min-h-[40px] py-1.5 px-2 text-xs`}
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" />
                      <span>{slot.done ? 'أُنجز' : 'إتمام'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openMushafAtPage(slot.startPage)}
                      aria-label={`فتح المصحف صفحة ${slot.startPage}`}
                      title="فتح المصحف"
                      className="btn-secondary w-10 h-10 p-0"
                    >
                      <BookOpen className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Full 30-Day Ramadan Imsakiyah */}
      {activeTab === 'imsakiyah' && (
        <div className="surface-card p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                إمساكية شهر رمضان المبارك {toArabicDigits(imsakiyah.hijriYear)} هـ
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                {profile.city} · {madhhabGuide.name} · الإمساك قبل الفجر بـ ١٠ دقائق احتياطاً
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleShareImsakiyah()}
              className="btn-gold min-h-[42px] px-4 py-2 text-xs sm:text-sm"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>{imsakiyahCopied ? 'تم نسخ الإمساكية ✓' : 'مشاركة الإمساكية'}</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-stone-200/80 dark:border-emerald-900/60">
            <table className="w-full text-right text-xs sm:text-sm border-collapse min-w-[660px]">
              <thead>
                <tr className="bg-emerald-950 text-amber-200">
                  <th className="py-3 px-3 font-bold">رمضان</th>
                  <th className="py-3 px-3 font-bold">التاريخ</th>
                  <th className="py-3 px-3 font-bold text-amber-300">الإمساك</th>
                  <th className="py-3 px-3 font-bold">الفجر</th>
                  <th className="py-3 px-3 font-bold">الشروق</th>
                  <th className="py-3 px-3 font-bold">الظهر</th>
                  <th className="py-3 px-3 font-bold">العصر</th>
                  <th className="py-3 px-3 font-bold text-amber-300">الإفطار (المغرب)</th>
                  <th className="py-3 px-3 font-bold">العشاء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 dark:divide-emerald-900/40 tabular-nums">
                {imsakiyah.days.map((day) => (
                  <tr
                    key={day.ramadanDay}
                    className={
                      day.isToday
                        ? 'bg-amber-50 dark:bg-amber-500/15 font-bold'
                        : 'bg-white dark:bg-[#0B1914] hover:bg-stone-50 dark:hover:bg-[#0E2019]'
                    }
                  >
                    <td className="py-2.5 px-3 text-emerald-950 dark:text-amber-200 whitespace-nowrap">
                      {day.hijriLabel}
                    </td>
                    <td className="py-2.5 px-3 text-stone-600 dark:text-stone-300 whitespace-nowrap">
                      {day.weekdayLabel} · {day.gregorianShort}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      {formatTimeArabic(day.imsak)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{formatTimeArabic(day.times.fajr)}</td>
                    <td className="py-2.5 px-3 text-stone-500 dark:text-stone-400 whitespace-nowrap">
                      {formatTimeArabic(day.times.sunrise)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{formatTimeArabic(day.times.dhuhr)}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{formatTimeArabic(day.times.asr)}</td>
                    <td className="py-2.5 px-3 font-bold text-emerald-800 dark:text-amber-300 whitespace-nowrap">
                      {formatTimeArabic(day.times.maghrib)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">{formatTimeArabic(day.times.isha)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Daily Worship Tracker */}
      {activeTab === 'worship' && (
        <div className="space-y-4">
          <div className="surface-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                  سجل متابعة العبادات اليومية
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {new Intl.DateTimeFormat('ar-EG', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  }).format(selectedWorshipDate)}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWorshipDateOffset((v) => v - 1)}
                  aria-label="اليوم السابق"
                  className="btn-secondary w-10 h-10 p-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setWorshipDateOffset(0)}
                  className="btn-secondary min-h-[40px] px-3 text-xs"
                >
                  {worshipDateOffset === 0 ? 'اليوم' : 'العودة لليوم'}
                </button>
                <button
                  type="button"
                  onClick={() => setWorshipDateOffset((v) => Math.min(0, v + 1))}
                  disabled={worshipDateOffset >= 0}
                  aria-label="اليوم التالي"
                  className="btn-secondary w-10 h-10 p-0 disabled:opacity-40"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Daily Worship Progress */}
            <div className="rounded-2xl bg-stone-50 dark:bg-[#07130F] border border-stone-200/70 dark:border-emerald-900/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-emerald-900 dark:text-amber-200">
                  إنجاز اليوم: {toArabicDigits(doneWorshipItems)} من {toArabicDigits(totalWorshipItems)}
                </span>
                <span className="tabular-nums text-amber-700 dark:text-amber-300">
                  {toArabicDigits(worshipPct)}٪
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-stone-200 dark:bg-emerald-950 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
                  style={{ width: `${worshipPct}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
              <span>تُتابع الصلوات الخمس المفروضة وسجل القضاء من قسم المواقيت.</span>
              <button
                type="button"
                onClick={() => setActiveSection('prayer')}
                className="font-semibold text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer"
              >
                فتح متابعة الصلوات الخمس
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {WORSHIP_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="rounded-2xl border border-stone-200/80 dark:border-emerald-900/60 bg-stone-50/60 dark:bg-[#07130F] p-4 space-y-2.5"
                >
                  <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-1.5">
                    <HeartHandshake className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                    <span>{group.title}</span>
                  </h3>
                  <div className="space-y-2">
                    {group.items.map((item) => {
                      const checked = Boolean(dayWorship[item.id]);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => toggleWorshipItem(item.id)}
                          className={`w-full min-h-[44px] px-3 py-2 rounded-xl border text-right text-xs sm:text-sm flex items-center gap-2.5 transition-all cursor-pointer ${
                            checked
                              ? 'border-emerald-600/60 bg-emerald-50 dark:bg-emerald-900/35 dark:border-amber-400/60 text-emerald-950 dark:text-amber-100 font-semibold'
                              : 'border-stone-200 dark:border-emerald-900/50 bg-white dark:bg-[#0B1914] text-stone-700 dark:text-stone-200'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'border-emerald-700 bg-emerald-700 text-white dark:border-amber-300 dark:bg-amber-300 dark:text-[#05291E]'
                                : 'border-stone-300 dark:border-emerald-800'
                            }`}
                          >
                            {checked && <Check className="w-3.5 h-3.5 stroke-[2.5]" />}
                          </span>
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Zakat, Fitrana, Khums & Fasting Fiqh Summary */}
      {activeTab === 'zakat' && (
        <div className="space-y-4">
          <div className="surface-card p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                  حاسبة زكاة الفطرة والمال والخمس
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  احسب مقدار زكاة الفطرة عن أسرتك، أو زكاة المال (٢.٥٪)، أو الخمس السنوي (٢٠٪)
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(['د.ع', 'ر.س', '$'] as const).map((curr) => (
                  <button
                    key={curr}
                    type="button"
                    onClick={() => handleCurrencyChange(curr)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      currency === curr
                        ? 'border-amber-500 bg-emerald-900 text-amber-200 dark:bg-amber-400 dark:text-[#05291E]'
                        : 'border-stone-200 dark:border-emerald-900/60 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Zakat al-Fitr */}
              <div className="rounded-2xl border border-stone-200/80 dark:border-emerald-900/60 bg-stone-50/70 dark:bg-[#07130F] p-4 space-y-3">
                <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                  <span>زكاة الفطرة</span>
                </h3>
                <div className="space-y-2.5 text-xs">
                  <label className="block space-y-1">
                    <span className="text-stone-600 dark:text-stone-300">عدد أفراد الأسرة</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={familyMembers}
                      onChange={(e) => setFamilyMembers(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-3 text-sm font-bold tabular-nums"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-stone-600 dark:text-stone-300">
                      مقدار الفطرة للفرد ({currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={fitranaPerPerson}
                      onChange={(e) => setFitranaPerPerson(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-3 text-sm font-bold tabular-nums"
                    />
                  </label>
                </div>
                <div className="rounded-xl bg-emerald-900/10 dark:bg-amber-400/10 border border-emerald-700/20 dark:border-amber-400/30 p-3 text-center">
                  <p className="text-[11px] text-stone-600 dark:text-stone-300">المجموع الواجب إخراجه</p>
                  <p className="text-xl font-bold text-emerald-950 dark:text-amber-300 tabular-nums mt-0.5">
                    {fitranaTotal.toLocaleString('ar-EG')} {currency}
                  </p>
                </div>
              </div>

              {/* Zakat al-Mal */}
              <div className="rounded-2xl border border-stone-200/80 dark:border-emerald-900/60 bg-stone-50/70 dark:bg-[#07130F] p-4 space-y-3">
                <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-1.5">
                  <Scale className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                  <span>زكاة المال (٢.٥٪)</span>
                </h3>
                <div className="space-y-2 text-xs">
                  <label className="block space-y-1">
                    <span className="text-stone-600 dark:text-stone-300">
                      إجمالي المدخرات والذهب ({currency})
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={cashAndSavings}
                      onChange={(e) => setCashAndSavings(e.target.value)}
                      className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-3 text-sm font-bold tabular-nums"
                    />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block space-y-1">
                      <span className="text-stone-600 dark:text-stone-300">الديون المستحقة</span>
                      <input
                        type="number"
                        min={0}
                        value={debtsOwed}
                        onChange={(e) => setDebtsOwed(e.target.value)}
                        className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-2.5 text-sm font-bold tabular-nums"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-stone-600 dark:text-stone-300">سعر غرام الذهب</span>
                      <input
                        type="number"
                        min={0}
                        value={goldGramPrice}
                        onChange={(e) => setGoldGramPrice(e.target.value)}
                        className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-2.5 text-sm font-bold tabular-nums"
                      />
                    </label>
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-900/10 dark:bg-amber-400/10 border border-emerald-700/20 dark:border-amber-400/30 p-3 text-center">
                  <p className="text-[11px] text-stone-600 dark:text-stone-300 tabular-nums">
                    نصاب ٨٥ غرام ذهب: {nisabThreshold.toLocaleString('ar-EG')} {currency}
                  </p>
                  <p className="text-xl font-bold text-emerald-950 dark:text-amber-300 tabular-nums mt-0.5">
                    {reachesNisab
                      ? `${zakatDue.toLocaleString('ar-EG')} ${currency}`
                      : 'لم يبلغ النصاب'}
                  </p>
                </div>
              </div>

              {/* Khums Calculator */}
              <div
                className={`rounded-2xl border p-4 space-y-3 ${
                  profile.madhhab === 'jafari'
                    ? 'border-amber-400/60 bg-amber-50/40 dark:bg-amber-500/10'
                    : 'border-stone-200/80 dark:border-emerald-900/60 bg-stone-50/70 dark:bg-[#07130F]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                    <span>حاسبة الخمس (٢٠٪)</span>
                  </h3>
                  {profile.madhhab === 'jafari' && (
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      مذهبك
                    </span>
                  )}
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="text-stone-600 dark:text-stone-300">
                    الفائض السنوي عن مؤونة السنة ({currency})
                  </span>
                  <input
                    type="number"
                    min={0}
                    value={annualSurplus}
                    onChange={(e) => setAnnualSurplus(e.target.value)}
                    className="w-full h-10 rounded-xl border border-stone-200 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] px-3 text-sm font-bold tabular-nums"
                  />
                </label>
                <div className="rounded-xl bg-emerald-900/10 dark:bg-amber-400/10 border border-emerald-700/20 dark:border-amber-400/30 p-3 space-y-1 text-center">
                  <p className="text-[11px] text-stone-600 dark:text-stone-300">مقدار الخمس الواجب</p>
                  <p className="text-xl font-bold text-emerald-950 dark:text-amber-300 tabular-nums">
                    {khumsDue.toLocaleString('ar-EG')} {currency}
                  </p>
                  {khumsDue > 0 && (
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      سهم الإمام: {khumsShare.toLocaleString('ar-EG')} · سهم السادة: {khumsShare.toLocaleString('ar-EG')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCashAndSavings('0');
                    setDebtsOwed('0');
                    setAnnualSurplus('0');
                  }}
                  className="btn-secondary w-full h-9 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>تصفير الحقول</span>
                </button>
              </div>
            </div>
          </div>

          {/* Quick Fasting Fiqh Summary for User's Madhhab */}
          <div className="surface-card p-4 sm:p-6 space-y-3.5">
            <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
              {fastingSummary.title}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {fastingSummary.points.map((pt) => (
                <div
                  key={pt.heading}
                  className="rounded-2xl border border-stone-200/80 dark:border-emerald-900/60 bg-stone-50/70 dark:bg-[#07130F] p-3.5 space-y-1"
                >
                  <p className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-amber-300">
                    {pt.heading}
                  </p>
                  <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                    {pt.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
