import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  BellRing,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Heart,
  HeartHandshake,
  Image as ImageIcon,
  ListFilter,
  MapPin,
  Moon,
  MoonStar,
  Pause,
  RotateCcw,
  Scale,
  Search,
  Share2,
  Smartphone,
  Sparkles,
  Sun,
  Sunrise,
  Undo2,
  Volume2,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import {
  HAPTIC_INTENSITY_OPTIONS,
  createManagedAudio,
  destroyAudioElement,
  getHapticSupportStatus,
  loadHapticIntensity,
  playSoftTasbihTone,
  registerAudioChannel,
  resolveHapticSupportStatus,
  saveHapticIntensity,
  stopAllAudioExcept,
  triggerHapticFeedback,
  unlockAudioEngine,
  type HapticIntensity,
  type HapticSupportStatus,
} from '../../lib/audioManager';
import { useHardwareBackLayer } from '../../lib/backNavigation';
import { toArabicDigits } from '../../lib/prayerEngine';
import { ADHKAR_CATEGORIES, ADHKAR_ITEMS } from '../../data/adhkarData';
import { getMadhhabGuide } from '../../data/madhahibData';
import type { DhikrItem } from '../../types/islamic';
import { BottomSheet } from '../BottomSheet';
import { ShareCardModal, type ShareCardPayload } from '../ShareCardModal';

const ENCOURAGEMENT_BY_CATEGORY: Record<DhikrItem['category'], string> = {
  morning:
    'هنيئاً لك إتمام أذكار الصباح! بارك الله لك في يومك، وحفظك بحفظه، وأنزل السكينة والطمأنينة على قلبك.',
  evening:
    'ما شاء الله! أتممت أذكار المساء كاملة. أدام الله عليك ستره وعافيته، وجعل ليلتك هانئة مطمئنة بذكره.',
  after_prayer:
    'تقبّل الله صلاتك وذكرك! دمتم على صلةٍ دائمةٍ بالله، وكتب لك بهذه التسبيحات أجراً عظيماً.',
  sleep:
    'أتممت أذكار النوم بحمد الله. نامَت عيناك في حفظ الله وأمانه، وجعل الله لك فيها راحةً وعافية.',
  wakeup:
    'بارك الله في صباحك ويقظتك! استهللت يومك بحمد الله وذكره، فجعل الله يومك كله خيراً وبركة.',
  travel:
    'يسّر الله أمرك وسفرك، وصحبك في الحلّ والترحال، وردّك سالماً غانماً بحفظه وكرمه.',
  quran_sunnah:
    'هنيئاً لك هذا الذكر الطيب من جوامع القرآن والسنة! رزقك الله القبول والإجابة والطمأنينة.',
  friday:
    'بارك الله جمعتك وتقبّل صلاتك على النبي ﷺ، ورفع بها درجاتك وغفر ذنوبك.',
  ramadan:
    'تقبّل الله منك صالح الأعمال والدعاء في هذا الشهر المبارك، وكتبك من الفائزين برحمته.',
  hajj: 'لبّيت وذكرت فأحسنت! كتب الله لك القبول واليسر، وتقبّل طاعتك بأحسن قبول.',
  occasions:
    'بارك الله لك في كل حين، وجعل لسانك رطباً بذكره وشكره في السراء والضراء.',
  madhhab_specific:
    'هنيئاً لك إتمام هذه الأوراد المأثورة! ثبتك الله على الطاعة، وبارك لك في علمك وعملك.',
};

const CATEGORY_VISUALS: Record<
  DhikrItem['category'],
  { icon: React.ReactNode; accentClass: string; subtitle: string }
> = {
  morning: {
    icon: <Sunrise className="w-5 h-5" />,
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
    subtitle: 'حصن المسلم في أول النهار',
  },
  evening: {
    icon: <Moon className="w-5 h-5" />,
    accentClass: 'bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    subtitle: 'سكينة المساء وحفظ الليل',
  },
  after_prayer: {
    icon: <Sparkles className="w-5 h-5" />,
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
    subtitle: 'التسبيح والتحميد والتكبير',
  },
  sleep: {
    icon: <BedDouble className="w-5 h-5" />,
    accentClass: 'bg-slate-100 dark:bg-emerald-900/40 text-slate-700 dark:text-amber-200',
    subtitle: 'أذكار السكون قبل المنام',
  },
  wakeup: {
    icon: <Sun className="w-5 h-5" />,
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
    subtitle: 'الحمد والشكر عند الاستيقاظ',
  },
  travel: {
    icon: <Compass className="w-5 h-5" />,
    accentClass: 'bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300',
    subtitle: 'أدعية الركوب والحفظ في السفر',
  },
  quran_sunnah: {
    icon: <BookOpen className="w-5 h-5" />,
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-amber-300',
    subtitle: 'جوامع الدعاء من الوحيين',
  },
  friday: {
    icon: <Calendar className="w-5 h-5" />,
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-amber-300',
    subtitle: 'أوراد يوم الجمعة المبارك',
  },
  ramadan: {
    icon: <MoonStar className="w-5 h-5" />,
    accentClass: 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300',
    subtitle: 'أدعية الصيام والقيام والقدر',
  },
  hajj: {
    icon: <MapPin className="w-5 h-5" />,
    accentClass: 'bg-stone-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-amber-300',
    subtitle: 'التلبية ومناسك البيت الحرام',
  },
  occasions: {
    icon: <HeartHandshake className="w-5 h-5" />,
    accentClass: 'bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300',
    subtitle: 'أدعية الأحوال والمناسبات',
  },
  madhhab_specific: {
    icon: <Scale className="w-5 h-5" />,
    accentClass: 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-amber-300',
    subtitle: 'أوراد وتعقيبات مخصصة للمذهب',
  },
};

const DIAL_SVG_SIZE = 156;
const DIAL_CENTER = DIAL_SVG_SIZE / 2;
const DIAL_RADIUS = 64;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;
const DIAL_TICK_COUNT = 33;
const ADHKAR_DIAL_TICKS = Array.from({ length: DIAL_TICK_COUNT }, (_, tickIdx) => {
  const angle = (tickIdx / DIAL_TICK_COUNT) * Math.PI * 2;
  const innerR = 71;
  const outerR = tickIdx % 11 === 0 ? 76 : 74;
  return {
    tickIdx,
    x1: DIAL_CENTER + innerR * Math.cos(angle),
    y1: DIAL_CENTER + innerR * Math.sin(angle),
    x2: DIAL_CENTER + outerR * Math.cos(angle),
    y2: DIAL_CENTER + outerR * Math.sin(angle),
    isMajor: tickIdx % 11 === 0,
  };
});

function normalizeArabicSearch(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .toLowerCase()
    .trim();
}

const ADHKAR_COUNTS_KEY = 'sakina_adhkar_counts_v1';
const ADHKAR_AUTO_ADVANCE_KEY = 'sakina_adhkar_auto_advance_v1';

function loadAdhkarCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(ADHKAR_COUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) clean[k] = Math.floor(n);
    }
    return clean;
  } catch {
    return {};
  }
}

function loadAdhkarAutoAdvance(): boolean {
  try {
    return localStorage.getItem(ADHKAR_AUTO_ADVANCE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const AdhkarView: React.FC = () => {
  const {
    profile,
    updateProfile,
    favorites,
    toggleFavorite,
    setActiveSection,
    testAdhkarReminder,
  } = useApp();

  const shouldReduceMotion = useReducedMotion();
  const rawUid = useId();
  const svgGradId = `adhkar-tasbih-gold-${rawUid.replace(/[:]/g, '')}`;

  const [hubTab, setHubTab] = useState<'categories' | 'favorites'>('categories');
  const [hubQuery, setHubQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<DhikrItem['category'] | null>(null);
  const [focusedIndex, setFocusedIndex] = useState<number>(0);
  const [counts, setCounts] = useState<Record<string, number>>(() => loadAdhkarCounts());
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => loadAdhkarAutoAdvance());
  const [hapticIntensity, setHapticIntensity] = useState<HapticIntensity>(() =>
    loadHapticIntensity(profile.vibrateEnabled !== false)
  );
  const [hapticSupport, setHapticSupport] = useState<HapticSupportStatus>(() =>
    getHapticSupportStatus()
  );
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioSeqRef = useRef(0);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [tapPulse, setTapPulse] = useState<{ id: string; seq: number } | null>(null);
  const [showReminders, setShowReminders] = useState(false);
  const [showIndexSheet, setShowIndexSheet] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState('');
  const [expandedFadlIds, setExpandedFadlIds] = useState<Record<string, boolean>>({});
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null);

  const deckRef = useRef<HTMLDivElement | null>(null);
  const completionRef = useRef<HTMLDivElement | null>(null);
  const advanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ADHKAR_COUNTS_KEY, JSON.stringify(counts));
    } catch {
      // ignore storage quota errors
    }
  }, [counts]);

  useEffect(() => {
    try {
      localStorage.setItem(ADHKAR_AUTO_ADVANCE_KEY, String(autoAdvance));
    } catch {
      // ignore storage errors
    }
  }, [autoAdvance]);

  useEffect(() => {
    let active = true;
    void resolveHapticSupportStatus().then((status) => {
      if (active) setHapticSupport(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleSelectHapticIntensity = (level: HapticIntensity) => {
    if (!hapticSupport.supported && level !== 'off') {
      setReminderFeedback(hapticSupport.message);
      return;
    }
    setHapticIntensity(level);
    saveHapticIntensity(level);
    const enabled = level !== 'off';
    updateProfile({ vibrateEnabled: enabled });
    if (enabled) {
      const ok = triggerHapticFeedback(
        level === 'strong' ? [65, 45, 90] : 42,
        true,
        level
      );
      setReminderFeedback(ok ? 'تم تحديث شدة الاهتزاز ✓' : getHapticSupportStatus().message);
    } else {
      setReminderFeedback('تم إيقاف الاهتزاز.');
    }
  };

  const clearAdvanceTimer = () => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  };

  const scrollToDeckSlide = (index: number, instant = false) => {
    const deck = deckRef.current;
    if (!deck) return;
    const slide = deck.children.item(index) as HTMLElement | null;
    if (!slide) return;
    slide.scrollIntoView({
      behavior: instant ? 'auto' : 'smooth',
      inline: 'center',
      block: 'nearest',
    });
  };

  const stopAudio = () => {
    audioSeqRef.current += 1;
    destroyAudioElement(audioRef.current);
    audioRef.current = null;
    setPlayingId(null);
  };

  const stopAudioRef = useRef(stopAudio);
  stopAudioRef.current = stopAudio;

  useEffect(() => {
    const unregister = registerAudioChannel('adhkar', () => {
      stopAudioRef.current();
    });
    return () => {
      unregister();
      clearAdvanceTimer();
      stopAudioRef.current();
    };
  }, []);

  const madhhabGuide = getMadhhabGuide(profile.madhhab);

  const itemsByCategory = useMemo(() => {
    const map = new Map<DhikrItem['category'], DhikrItem[]>();
    for (const cat of ADHKAR_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const item of ADHKAR_ITEMS) {
      const matchesMadhhab =
        item.madhhabScope === 'all' ||
        (item.madhhabScope === 'sunni_all' && profile.madhhab !== 'jafari') ||
        item.madhhabScope === profile.madhhab;
      if (matchesMadhhab) {
        map.get(item.category)?.push(item);
      }
    }
    return map;
  }, [profile.madhhab]);

  const visibleCategories = useMemo(
    () => ADHKAR_CATEGORIES.filter((cat) => (itemsByCategory.get(cat.id)?.length ?? 0) > 0),
    [itemsByCategory]
  );

  const eligibleItemsList = useMemo(
    () => visibleCategories.flatMap((c) => itemsByCategory.get(c.id) ?? []),
    [visibleCategories, itemsByCategory]
  );

  const favoriteAdhkarItems = useMemo(() => {
    const favIds = new Set(
      favorites
        .filter((f) => f.itemType === 'dhikr' && !f.refId.startsWith('tasbih_custom_'))
        .map((f) => f.refId)
    );
    return eligibleItemsList.filter((it) => favIds.has(it.id));
  }, [favorites, eligibleItemsList]);

  const normalizedHubQuery = useMemo(() => normalizeArabicSearch(hubQuery), [hubQuery]);

  const matchingCategories = useMemo(() => {
    if (!normalizedHubQuery) return visibleCategories;
    return visibleCategories.filter((cat) =>
      normalizeArabicSearch(cat.label).includes(normalizedHubQuery)
    );
  }, [visibleCategories, normalizedHubQuery]);

  const matchingIndividualItems = useMemo(() => {
    if (!normalizedHubQuery) return [];
    return eligibleItemsList
      .filter(
        (it) =>
          normalizeArabicSearch(it.title).includes(normalizedHubQuery) ||
          normalizeArabicSearch(it.text).includes(normalizedHubQuery)
      )
      .slice(0, 24);
  }, [eligibleItemsList, normalizedHubQuery]);

  // Suggest the category most relevant to the user's current time of day
  const recommendedCategory = useMemo(() => {
    const now = new Date();
    const hour = now.getHours();
    let targetId: DhikrItem['category'] = 'morning';
    let timeGreeting = 'ذكر الصباح المبارك';

    if (hour >= 4 && hour < 12) {
      targetId = 'morning';
      timeGreeting = 'ورد الصباح · ابدأ يومك بذكر الله';
    } else if (hour >= 12 && hour < 15) {
      targetId = 'after_prayer';
      timeGreeting = 'أذكار وتسابيح ما بعد الصلاة';
    } else if (hour >= 15 && hour < 21) {
      targetId = 'evening';
      timeGreeting = 'ورد المساء · سكينة وحفظ من الله';
    } else {
      targetId = 'sleep';
      timeGreeting = 'أذكار النوم · راحة وطمأنينة';
    }

    const chosen = visibleCategories.find((c) => c.id === targetId) ?? visibleCategories[0] ?? null;
    return chosen
      ? {
          cat: chosen,
          greeting: timeGreeting,
        }
      : null;
  }, [visibleCategories]);

  const items = useMemo(
    () => (selectedCategory ? itemsByCategory.get(selectedCategory) ?? [] : []),
    [selectedCategory, itemsByCategory]
  );

  const completedInCategory = useMemo(
    () => items.filter((it) => (counts[it.id] ?? 0) >= it.count).length,
    [items, counts]
  );

  const allCategoryCompleted = items.length > 0 && completedInCategory === items.length;

  useEffect(() => {
    if (!selectedCategory || allCategoryCompleted) return;
    const deck = deckRef.current;
    if (!deck) return;

    const rafId = window.requestAnimationFrame(() => {
      scrollToDeckSlide(focusedIndex, true);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            const idxAttr = (entry.target as HTMLElement).dataset.slideIndex;
            const parsed = idxAttr ? Number(idxAttr) : NaN;
            if (!Number.isNaN(parsed)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = parsed;
            }
          }
        }
        if (bestIdx >= 0) {
          setFocusedIndex((prev) => (prev === bestIdx ? prev : bestIdx));
        }
      },
      { root: deck, threshold: [0.55, 0.75] }
    );

    Array.from(deck.children).forEach((child) => observer.observe(child));

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, allCategoryCompleted, items.length]);

  const enterCategory = (catId: DhikrItem['category'], targetDhikrId?: string) => {
    clearAdvanceTimer();
    stopAudio();
    const catItems = itemsByCategory.get(catId) ?? [];
    let initialIdx = 0;
    if (targetDhikrId) {
      const explicitIdx = catItems.findIndex((it) => it.id === targetDhikrId);
      initialIdx = explicitIdx >= 0 ? explicitIdx : 0;
    } else {
      const firstIncompleteIdx = catItems.findIndex((it) => (counts[it.id] ?? 0) < it.count);
      initialIdx = firstIncompleteIdx >= 0 ? firstIncompleteIdx : 0;
    }
    setFocusedIndex(initialIdx);
    setSelectedCategory(catId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitToGrid = () => {
    clearAdvanceTimer();
    stopAudio();
    setShowIndexSheet(false);
    setSelectedCategory(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useHardwareBackLayer(selectedCategory !== null, exitToGrid, 'adhkar-category');

  const toggleDhikrAudio = async (item: DhikrItem) => {
    if (!item.audioUrl) return;
    if (playingId === item.id && audioRef.current) {
      stopAudio();
      return;
    }

    stopAllAudioExcept('adhkar');
    stopAudio();
    const seq = ++audioSeqRef.current;

    const directUrl = item.audioUrl;
    const proxiedUrl = `/api/audio-proxy?url=${encodeURIComponent(directUrl)}`;
    const audio = createManagedAudio('adhkar', proxiedUrl);
    let triedDirect = false;
    audioRef.current = audio;
    setPlayingId(item.id);

    const handleFailure = (fromCatch = false, err?: unknown) => {
      if (audioRef.current !== audio || seq !== audioSeqRef.current) return;
      if (fromCatch && triedDirect && err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (!triedDirect) {
        triedDirect = true;
        audio.src = directUrl;
        audio.play().catch((fallbackErr) => {
          if (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError') return;
          if (audioRef.current !== audio || seq !== audioSeqRef.current) return;
          destroyAudioElement(audio);
          audioRef.current = null;
          setPlayingId(null);
        });
      } else {
        destroyAudioElement(audio);
        audioRef.current = null;
        setPlayingId(null);
      }
    };

    audio.onended = () => {
      if (audioRef.current !== audio || seq !== audioSeqRef.current) return;
      destroyAudioElement(audio);
      audioRef.current = null;
      setPlayingId(null);
    };
    audio.onerror = () => handleFailure(false);

    try {
      await audio.play();
    } catch (err) {
      handleFailure(true, err);
    }
  };

  const activeCategoryMeta = visibleCategories.find((c) => c.id === selectedCategory);
  const nextCategoryMeta = useMemo(() => {
    if (!selectedCategory || visibleCategories.length === 0) return visibleCategories[0];
    const idx = visibleCategories.findIndex((c) => c.id === selectedCategory);
    if (idx === -1) return visibleCategories[0];
    return visibleCategories[(idx + 1) % visibleCategories.length];
  }, [selectedCategory, visibleCategories]);

  const jumpToSlide = (targetIdx: number) => {
    if (items.length === 0) return;
    const clamped = Math.max(0, Math.min(items.length - 1, targetIdx));
    setFocusedIndex(clamped);
    scrollToDeckSlide(clamped);
  };

  const handleTap = (item: DhikrItem, index: number) => {
    const current = counts[item.id] ?? 0;
    if (current >= item.count) return;

    const nextCount = current + 1;
    const isJustCompleted = nextCount === item.count;
    const updatedCounts = { ...counts, [item.id]: nextCount };
    const nextCompletedCount = items.filter((it) => (updatedCounts[it.id] ?? 0) >= it.count).length;
    const isLastInCategory =
      isJustCompleted && items.length > 0 && nextCompletedCount === items.length;

    const isHapticsOn =
      hapticSupport.supported && profile.vibrateEnabled !== false && hapticIntensity !== 'off';
    triggerHapticFeedback(
      isLastInCategory ? [110, 55, 110, 55, 175] : isJustCompleted ? [95, 50, 145] : 42,
      isHapticsOn,
      hapticIntensity
    );
    unlockAudioEngine();
    if (profile.soundEnabled !== false) {
      playSoftTasbihTone(isJustCompleted);
    }

    setCounts(updatedCounts);
    setTapPulse((prev) => ({ id: item.id, seq: (prev?.seq ?? 0) + 1 }));

    if (isJustCompleted && autoAdvance) {
      clearAdvanceTimer();
      const nextAfterIdx = items.findIndex(
        (candidate, cIdx) => cIdx > index && (updatedCounts[candidate.id] ?? 0) < candidate.count
      );
      const nextWrapIdx =
        nextAfterIdx >= 0
          ? nextAfterIdx
          : items.findIndex(
              (candidate, cIdx) => cIdx < index && (updatedCounts[candidate.id] ?? 0) < candidate.count
            );

      advanceTimerRef.current = window.setTimeout(() => {
        if (nextWrapIdx >= 0) {
          setFocusedIndex(nextWrapIdx);
          scrollToDeckSlide(nextWrapIdx);
        }
      }, 520);
    }
  };

  const handleDecrementItem = (item: DhikrItem) => {
    const current = counts[item.id] ?? 0;
    if (current <= 0) return;
    clearAdvanceTimer();
    const isHapticsOn =
      hapticSupport.supported && profile.vibrateEnabled !== false && hapticIntensity !== 'off';
    triggerHapticFeedback(22, isHapticsOn, hapticIntensity);
    setCounts((prev) => ({ ...prev, [item.id]: Math.max(0, (prev[item.id] ?? 0) - 1) }));
  };

  const handleResetCategory = () => {
    clearAdvanceTimer();
    setCounts((prev) => {
      const next = { ...prev };
      for (const it of items) {
        delete next[it.id];
      }
      return next;
    });
    setFocusedIndex(0);
    window.setTimeout(() => {
      scrollToDeckSlide(0, true);
    }, 80);
  };

  const handleShare = async (item: DhikrItem) => {
    const text = `${item.title}\n\n${item.text}\n\n— تطبيق السكينة\n${OFFICIAL_APP_URL}`;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // fallback
      }
    }
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard blocked on restricted mobile context
    }
  };

  const fontSizeClass = 'text-xl sm:text-2xl leading-[2.25]';

  const remindersSheet = (
    <BottomSheet
      open={showReminders}
      onClose={() => setShowReminders(false)}
      title="تذكير الأذكار والاهتزاز"
      subtitle="يعمل التذكير داخل التطبيق وفي الخلفية حسب التوقيت المحدد"
      backLayerId="adhkar-reminders"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/80 dark:bg-[#07110E] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950 dark:text-amber-200">
              <Smartphone className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>شدة الاهتزاز عند كل ذكر</span>
            </span>
            <span
              className={`text-[11px] font-medium ${
                hapticSupport.supported
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {hapticSupport.supported
                ? hapticSupport.source === 'android'
                  ? 'اهتزاز Android'
                  : hapticSupport.source === 'ios'
                    ? 'حس لمسي iOS'
                    : 'مدعوم بالمتصفح'
                : 'غير مدعوم'}
            </span>
          </div>

          {hapticSupport.supported ? (
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-200/70 dark:bg-[#0B1914]">
              {HAPTIC_INTENSITY_OPTIONS.map((opt) => {
                const selected = hapticIntensity === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectHapticIntensity(opt.id)}
                    className={`min-h-[42px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      selected
                        ? opt.id === 'off'
                          ? 'bg-stone-700 text-white dark:bg-stone-600'
                          : 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950 shadow-xs'
                        : 'text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/40 rounded-xl px-3 py-2">
              {hapticSupport.message}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/80 dark:bg-[#07110E] p-3.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
              الانتقال التلقائي للذكر التالي
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
              عند إتمام عدّ الذكر الحالي ينتقل تلقائياً للذي يليه
            </p>
          </div>
          <input
            type="checkbox"
            aria-label="الانتقال التلقائي للذكر التالي"
            checked={autoAdvance}
            onChange={(e) => setAutoAdvance(e.target.checked)}
            className="w-5 h-5 accent-emerald-700 cursor-pointer shrink-0"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/80 dark:bg-[#07110E] p-3.5 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
                أذكار الصباح
              </p>
              <input
                type="time"
                aria-label="وقت تذكير أذكار الصباح"
                value={profile.morningAdhkarTime ?? '06:30'}
                onChange={(e) => updateProfile({ morningAdhkarTime: e.target.value })}
                className="min-h-[38px] text-xs bg-white dark:bg-[#0B1914] border border-stone-200 dark:border-emerald-800 rounded-lg px-2.5 py-1"
              />
            </div>
            <input
              type="checkbox"
              aria-label="تفعيل تذكير أذكار الصباح"
              checked={Boolean(profile.morningAdhkarEnabled)}
              onChange={(e) => updateProfile({ morningAdhkarEnabled: e.target.checked })}
              className="w-5 h-5 accent-emerald-700 cursor-pointer"
            />
          </div>

          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/80 dark:bg-[#07110E] p-3.5 flex items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
                أذكار المساء
              </p>
              <input
                type="time"
                aria-label="وقت تذكير أذكار المساء"
                value={profile.eveningAdhkarTime ?? '17:00'}
                onChange={(e) => updateProfile({ eveningAdhkarTime: e.target.value })}
                className="min-h-[38px] text-xs bg-white dark:bg-[#0B1914] border border-stone-200 dark:border-emerald-800 rounded-lg px-2.5 py-1"
              />
            </div>
            <input
              type="checkbox"
              aria-label="تفعيل تذكير أذكار المساء"
              checked={Boolean(profile.eveningAdhkarEnabled)}
              onChange={(e) => updateProfile({ eveningAdhkarEnabled: e.target.checked })}
              className="w-5 h-5 accent-emerald-700 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={async () => {
              setReminderFeedback('');
              await testAdhkarReminder('morning');
              setReminderFeedback('تم إرسال تذكير أذكار الصباح الآن مع الصوت والاهتزاز.');
            }}
            className="btn-primary min-h-[44px] px-4 text-xs"
          >
            <BellRing className="w-4 h-4 shrink-0" />
            <span>تجربة التذكير</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowReminders(false);
              setActiveSection('settings');
            }}
            className="btn-secondary min-h-[44px] px-4 text-xs"
          >
            <span>إعدادات إشعارات الخلفية</span>
          </button>
        </div>

        {reminderFeedback && (
          <p className="text-xs font-medium text-emerald-800 dark:text-amber-300 leading-relaxed">
            {reminderFeedback}
          </p>
        )}
      </div>
    </BottomSheet>
  );

  // =====================================================================
  // STEP 1: Clean Categories Hub with Smart Card, Search & Favorites Tab
  // =====================================================================
  if (!selectedCategory) {
    const recCat = recommendedCategory?.cat;
    const recItems = recCat ? itemsByCategory.get(recCat.id) ?? [] : [];
    const recDone = recItems.filter((it) => (counts[it.id] ?? 0) >= it.count).length;
    const recVisual = recCat ? CATEGORY_VISUALS[recCat.id] : null;
    const isSearching = normalizedHubQuery.length > 0;

    return (
      <div className="space-y-4 sm:space-y-5">
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200 truncate">
              الأذكار والأدعية
            </h1>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5 truncate">
              مخصص لمذهب {madhhabGuide.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowReminders(true)}
            className={`${
              profile.morningAdhkarEnabled || profile.eveningAdhkarEnabled
                ? 'btn-primary'
                : 'btn-secondary'
            } min-h-[44px] px-3.5 text-xs sm:text-sm shrink-0 whitespace-nowrap`}
          >
            <BellRing className="w-4 h-4 shrink-0" />
            <span>التنبيهات</span>
          </button>
        </div>

        {/* Recommended Time-of-Day Card */}
        {recCat && recVisual && !isSearching && (
          <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#064E3B] via-[#043629] to-[#021C15] text-white p-4 sm:p-5 border border-amber-400/35 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-amber-300/15 border border-amber-300/35 text-amber-300 flex items-center justify-center shrink-0">
                  {recVisual.icon}
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-amber-300 truncate">
                    {recommendedCategory?.greeting}
                  </p>
                  <h2 className="text-base sm:text-lg font-bold text-white truncate mt-0.5">
                    {recCat.label}
                  </h2>
                  <p className="text-xs text-emerald-100/80 tabular-nums mt-0.5">
                    {recDone > 0
                      ? `أُنجز ${toArabicDigits(recDone)} من ${toArabicDigits(recItems.length)}`
                      : `${toArabicDigits(recItems.length)} ذكراً مأثوراً`}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => enterCategory(recCat.id)}
                className="btn-gold min-h-[44px] px-4 text-xs sm:text-sm shrink-0 whitespace-nowrap"
              >
                <span>{recDone > 0 && recDone < recItems.length ? 'متابعة' : 'ابدأ الآن'}</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>
            </div>
          </div>
        )}

        {/* Quick Search + Categories/Favorites Toggle */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={hubQuery}
              onChange={(e) => setHubQuery(e.target.value)}
              placeholder="ابحث عن ذكر، دعاء، أو قسم..."
              aria-label="ابحث في الأذكار والأدعية"
              className="w-full min-h-[44px] rounded-2xl border border-stone-200/90 dark:border-emerald-900/60 bg-white dark:bg-[#0B1914] pr-10 pl-10 py-2 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:border-emerald-700 dark:focus:border-amber-400"
            />
            {hubQuery && (
              <button
                type="button"
                onClick={() => setHubQuery('')}
                aria-label="مسح البحث"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isSearching && (
            <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 rounded-2xl bg-stone-200/70 dark:bg-[#0B1914] border border-stone-200/80 dark:border-emerald-900/50 shrink-0">
              <button
                type="button"
                onClick={() => setHubTab('categories')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  hubTab === 'categories'
                    ? 'bg-white dark:bg-emerald-900/80 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                الأقسام ({toArabicDigits(visibleCategories.length)})
              </button>
              <button
                type="button"
                onClick={() => setHubTab('favorites')}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                  hubTab === 'favorites'
                    ? 'bg-white dark:bg-emerald-900/80 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                <Heart
                  className={`w-3.5 h-3.5 ${
                    favoriteAdhkarItems.length > 0 ? 'fill-rose-500 text-rose-500' : ''
                  }`}
                />
                <span>المفضلة ({toArabicDigits(favoriteAdhkarItems.length)})</span>
              </button>
            </div>
          )}
        </div>

        {/* Search Results View */}
        {isSearching ? (
          <div className="space-y-4">
            {matchingCategories.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-stone-500 dark:text-stone-400 px-1">
                  أقسام مطابقة
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {matchingCategories.map((cat) => {
                    const visual = CATEGORY_VISUALS[cat.id];
                    const catItems = itemsByCategory.get(cat.id) ?? [];
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => enterCategory(cat.id)}
                        className="surface-card p-3.5 flex items-center gap-3 text-right hover:border-emerald-700/55 dark:hover:border-amber-400/55 cursor-pointer"
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${visual.accentClass}`}>
                          {visual.icon}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-stone-100 truncate">
                            {cat.label}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                            {toArabicDigits(catItems.length)} ذكراً
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold text-stone-500 dark:text-stone-400 px-1">
                أذكار وأدعية مطابقة ({toArabicDigits(matchingIndividualItems.length)})
              </p>
              {matchingIndividualItems.length === 0 ? (
                <div className="surface-card p-8 text-center text-xs sm:text-sm text-stone-500 dark:text-stone-400">
                  لا توجد أذكار مطابقة لعبارة البحث. جرّب كلمة أخرى مثل «الكرسي» أو «استغفر».
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {matchingIndividualItems.map((it) => {
                    const catLabel =
                      ADHKAR_CATEGORIES.find((c) => c.id === it.category)?.label ?? '';
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => enterCategory(it.category, it.id)}
                        className="surface-card p-4 text-right space-y-2 hover:border-emerald-700/55 dark:hover:border-amber-400/55 cursor-pointer transition-all active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-amber-200 truncate">
                            {it.title}
                          </span>
                          <span className="text-[11px] font-medium text-emerald-800 dark:text-amber-300 shrink-0">
                            {catLabel}
                          </span>
                        </div>
                        <p className="font-quran text-base text-stone-700 dark:text-stone-200 line-clamp-2 leading-relaxed">
                          {it.text}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : hubTab === 'favorites' ? (
          /* Favorites Tab View */
          favoriteAdhkarItems.length === 0 ? (
            <div className="surface-card p-8 text-center space-y-2">
              <Heart className="w-8 h-8 mx-auto text-stone-300 dark:text-emerald-800" />
              <p className="text-sm font-bold text-stone-700 dark:text-stone-200">
                لا توجد أذكار في المفضلة بعد
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                اضغط على أيقونة القلب داخل أي بطاقة ذكر لحفظه هنا والوصول إليه بضغطة واحدة.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {favoriteAdhkarItems.map((it) => {
                const catLabel = ADHKAR_CATEGORIES.find((c) => c.id === it.category)?.label ?? '';
                return (
                  <div
                    key={it.id}
                    className="surface-card p-4 flex flex-col justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => enterCategory(it.category, it.id)}
                      className="text-right space-y-1.5 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-emerald-950 dark:text-amber-200 truncate">
                          {it.title}
                        </span>
                        <span className="text-[11px] text-emerald-700 dark:text-amber-300 shrink-0">
                          {catLabel} · {toArabicDigits(it.count)}×
                        </span>
                      </div>
                      <p className="font-quran text-base text-stone-700 dark:text-stone-200 line-clamp-2 leading-relaxed">
                        {it.text}
                      </p>
                    </button>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-emerald-900/40">
                      <button
                        type="button"
                        onClick={() => enterCategory(it.category, it.id)}
                        className="text-xs font-bold text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer min-h-[36px] flex items-center gap-1"
                      >
                        <span>قراءة وتسبيح</span>
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleFavorite({
                            itemType: 'dhikr',
                            refId: it.id,
                            title: it.title,
                            subtitle: catLabel,
                          })
                        }
                        aria-label={`إزالة ${it.title} من المفضلة`}
                        className="min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Heart className="w-4 h-4 fill-rose-500" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          /* Calm Symmetrical Category Grid */
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-3.5">
            {visibleCategories.map((cat) => {
              const catItems = itemsByCategory.get(cat.id) ?? [];
              const catDone = catItems.filter((it) => (counts[it.id] ?? 0) >= it.count).length;
              const catPct = catItems.length > 0 ? Math.round((catDone / catItems.length) * 100) : 0;
              const isFinished = catItems.length > 0 && catDone === catItems.length;
              const visual = CATEGORY_VISUALS[cat.id];

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => enterCategory(cat.id)}
                  className={`group relative overflow-hidden surface-card p-3.5 sm:p-4 min-h-[128px] sm:min-h-[146px] flex flex-col justify-between text-right transition-all duration-150 active:scale-[0.97] hover:border-emerald-700/55 dark:hover:border-amber-400/55 cursor-pointer ${
                    isFinished
                      ? 'border-emerald-600/60 dark:border-amber-400/60 bg-emerald-50/40 dark:bg-emerald-950/35'
                      : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 w-full">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-transform duration-150 group-hover:scale-105 ${visual.accentClass}`}
                    >
                      {visual.icon}
                    </div>
                    {isFinished ? (
                      <span className="w-7 h-7 rounded-full bg-emerald-700 dark:bg-amber-400 text-white dark:text-emerald-950 flex items-center justify-center shrink-0">
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      </span>
                    ) : (
                      <ChevronLeft className="w-4 h-4 text-stone-400 dark:text-stone-500 mt-1 shrink-0 transition-transform group-hover:-translate-x-0.5" />
                    )}
                  </div>

                  <div className="space-y-1 pt-2.5">
                    <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-stone-100 leading-snug">
                      {cat.label}
                    </h2>
                    <p className="text-[11px] sm:text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                      {catDone > 0
                        ? `${toArabicDigits(catDone)} / ${toArabicDigits(catItems.length)}`
                        : `${toArabicDigits(catItems.length)} ذكراً`}
                    </p>
                  </div>

                  {catDone > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-stone-100 dark:bg-emerald-950">
                      <div
                        className="h-full bg-gradient-to-l from-[#D4AF37] to-[#064E3B] transition-all duration-300"
                        style={{ width: `${catPct}%` }}
                      />
                    </div>
                  )}
                </button>
              );
            })}

            {profile.madhhab === 'jafari' && (
              <button
                type="button"
                onClick={() => setActiveSection('haqiba')}
                className="group relative overflow-hidden surface-card p-3.5 sm:p-4 min-h-[128px] sm:min-h-[146px] flex flex-col justify-between text-right transition-all duration-150 active:scale-[0.97] border-amber-400/50 dark:border-amber-400/35 cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <ChevronLeft className="w-4 h-4 text-stone-400 dark:text-stone-500 mt-1 shrink-0" />
                </div>

                <div className="space-y-1 pt-2.5">
                  <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 leading-snug">
                    حقيبة المؤمن
                  </h2>
                  <p className="text-[11px] sm:text-xs font-medium text-emerald-800 dark:text-amber-300">
                    الأدعية والزيارات والتعقيبات
                  </p>
                </div>
              </button>
            )}
          </div>
        )}

        {/* Swipeable Reminders & Haptics Bottom Sheet */}
        {remindersSheet}
      </div>
    );
  }

  // =====================================================================
  // STEP 2: Centered, Modern Focused & Compact List Adhkar Reader
  // =====================================================================
  const safeFocusedIndex = Math.min(focusedIndex, Math.max(0, items.length - 1));
  const focusedItem = items[safeFocusedIndex];

  const renderFocusedDhikrCard = (item: DhikrItem) => {
    const doneCount = counts[item.id] ?? 0;
    const isComplete = doneCount >= item.count;
    const isFav = favorites.some((f) => f.itemType === 'dhikr' && f.refId === item.id);
    const progress = item.count > 0 ? Math.min(1, doneCount / item.count) : 1;
    const progressPct = Math.round(progress * 100);
    const isFadlOpen = Boolean(expandedFadlIds[item.id]);
    const hasMetaDetails = Boolean(item.fadl || item.source);

    return (
      <div
        key={item.id}
        className={`relative h-full overflow-hidden surface-card flex flex-col transition-colors duration-200 ${
          isComplete
            ? 'border-emerald-600/60 bg-emerald-50/35 dark:bg-emerald-950/35 dark:border-amber-400/50'
            : ''
        }`}
      >
        {/* Subtle Top Progress Hairline per Dhikr */}
        <div className="h-1 w-full bg-stone-100 dark:bg-emerald-950/70 shrink-0">
          <div
            className="h-full bg-gradient-to-l from-[#D4AF37] to-[#064E3B] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Fixed Compact Card Title Header (Only Title + Listen & Favorite) */}
        <div className="shrink-0 px-3.5 sm:px-6 py-2 sm:py-2.5 border-b border-stone-100 dark:border-emerald-900/40 flex items-center justify-between gap-2.5">
          <h2 className="min-w-0 text-sm sm:text-lg font-bold text-emerald-950 dark:text-amber-200 leading-snug truncate">
            {item.title}
          </h2>

          <div className="flex items-center gap-1.5 shrink-0">
            {item.audioUrl && (
              <button
                type="button"
                onClick={() => toggleDhikrAudio(item)}
                className={`w-10 h-10 sm:w-11 sm:h-11 p-0 rounded-xl transition-colors cursor-pointer ${
                  playingId === item.id
                    ? 'btn-gold'
                    : 'btn-secondary text-emerald-700 dark:text-amber-300'
                }`}
                title={playingId === item.id ? 'إيقاف الصوت' : 'استماع للذكر'}
                aria-label={playingId === item.id ? 'إيقاف الصوت' : 'استماع للذكر'}
              >
                {playingId === item.id ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Volume2 className="w-4 h-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                toggleFavorite({
                  itemType: 'dhikr',
                  refId: item.id,
                  title: item.title,
                  subtitle: activeCategoryMeta?.label ?? 'الأذكار',
                })
              }
              className="btn-secondary w-10 h-10 sm:w-11 sm:h-11 p-0 rounded-xl"
              aria-label="حفظ في المفضلة"
              title="حفظ في المفضلة"
            >
              <Heart
                className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : 'text-stone-400'}`}
              />
            </button>
          </div>
        </div>

        {/* Normal Freely Scrollable Reading Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y select-text px-4 sm:px-7 py-3 sm:py-5 space-y-3.5">
          {isComplete && (
            <div className="rounded-2xl border border-amber-400/50 bg-emerald-800/95 dark:bg-emerald-950/90 text-white px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#F5DF96]">
                <Check className="w-4 h-4 stroke-[2.75] shrink-0" />
                <span>اكتمل هذا الذكر ({toArabicDigits(item.count)}/{toArabicDigits(item.count)})</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    clearAdvanceTimer();
                    setCounts((p) => ({ ...p, [item.id]: 0 }));
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  إعادة العد
                </button>
                {(() => {
                  const nextIdx = items.findIndex(
                    (cand, cIdx) =>
                      cIdx > safeFocusedIndex && (counts[cand.id] ?? 0) < cand.count
                  );
                  const fallbackIdx =
                    nextIdx >= 0
                      ? nextIdx
                      : safeFocusedIndex < items.length - 1
                        ? safeFocusedIndex + 1
                        : -1;
                  if (fallbackIdx < 0) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => jumpToSlide(fallbackIdx)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#D4AF37] hover:bg-[#E2C258] text-xs font-bold text-[#05291E] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>الذكر التالي</span>
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
                    </button>
                  );
                })()}
              </div>
            </div>
          )}

          <p className={`font-quran text-stone-900 dark:text-stone-100 ${fontSizeClass}`}>
            {item.text}
          </p>

          {/* Quiet Footer Info Row Inside Scroll Area */}
          <div className="space-y-2.5 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
            <div className="flex items-center justify-between gap-2">
              {hasMetaDetails ? (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedFadlIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer min-h-[44px]"
                >
                  <span>الفضل والمصدر</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      isFadlOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              ) : (
                <span className="text-[11px] text-stone-400 dark:text-stone-500">
                  اقرأ بهدوء واستعمل العداد الثابت بالأسفل
                </span>
              )}

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setCardPayload({
                      kind: 'dhikr',
                      badge: activeCategoryMeta?.label ?? 'أذكار السكينة',
                      mainText: item.text,
                      sourceLabel: item.title,
                      subtitle: item.fadl ? item.fadl.slice(0, 72) : undefined,
                    })
                  }
                  aria-label="تصميم بطاقة صورة"
                  title="تصميم بطاقة صورة"
                  className="min-w-[44px] min-h-[44px] rounded-xl text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-emerald-900/40 hover:text-emerald-800 dark:hover:text-amber-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleShare(item)}
                  aria-label={copiedId === item.id ? 'تم النسخ' : 'مشاركة الذكر'}
                  title={copiedId === item.id ? 'تم النسخ' : 'مشاركة الذكر'}
                  className="min-w-[44px] min-h-[44px] rounded-xl text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-emerald-900/40 hover:text-emerald-800 dark:hover:text-amber-300 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  {copiedId === item.id ? (
                    <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300" />
                  ) : (
                    <Share2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {isFadlOpen && hasMetaDetails && (
              <div className="rounded-xl bg-stone-50/90 dark:bg-[#07130F] px-3.5 py-2.5 text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed space-y-1">
                {item.fadl && <p>{item.fadl}</p>}
                {item.source && (
                  <p className="text-[11px] font-medium text-emerald-800 dark:text-amber-300/90">
                    المصدر: {item.source}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  const hasAnyProgressInCategory = items.some((it) => (counts[it.id] ?? 0) > 0);
  const isFocusReaderViewport = Boolean(focusedItem) && !allCategoryCompleted;

  // Stationary Tasbih-style dial math for the currently focused dhikr
  const focusedDoneCount = focusedItem ? counts[focusedItem.id] ?? 0 : 0;
  const focusedIsComplete = focusedItem ? focusedDoneCount >= focusedItem.count : false;
  const focusedProgress =
    focusedItem && focusedItem.count > 0 ? Math.min(1, focusedDoneCount / focusedItem.count) : 1;
  const focusedIsPulsing = Boolean(focusedItem && tapPulse?.id === focusedItem.id);

  const dialSvgSize = DIAL_SVG_SIZE;
  const dialCenter = DIAL_CENTER;
  const dialRadius = DIAL_RADIUS;
  const dialCircumference = DIAL_CIRCUMFERENCE;
  const dialDashOffset = dialCircumference * (1 - focusedProgress);
  const dialTipAngle = focusedProgress * Math.PI * 2;
  const dialTipX = dialCenter + dialRadius * Math.cos(dialTipAngle);
  const dialTipY = dialCenter + dialRadius * Math.sin(dialTipAngle);
  const dialLitTicks = Math.round(focusedProgress * DIAL_TICK_COUNT);
  const dialTicks = ADHKAR_DIAL_TICKS;

  const topActionSlot =
    typeof document !== 'undefined' ? document.getElementById('adhkar-top-actions') : null;

  const contextualTopActions = (
    <button
      type="button"
      onClick={handleResetCategory}
      disabled={!hasAnyProgressInCategory}
      aria-label="إعادة عدّ القسم"
      title="إعادة عدّ القسم"
      className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-stone-200/80 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#0F211B] inline-flex items-center justify-center text-stone-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-[#142B23] transition-colors cursor-pointer disabled:opacity-40 shrink-0"
    >
      <RotateCcw className="w-4 h-4" />
    </button>
  );

  return (
    <div
      className={
        isFocusReaderViewport
          ? 'max-w-3xl mx-auto h-[calc(100dvh-7.15rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-5.5rem)] [[data-fullscreen=true]_&]:h-[calc(100dvh-4.65rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] [[data-fullscreen=true]_&]:sm:h-[calc(100dvh-2.1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[340px] flex flex-col gap-2'
          : 'max-w-3xl mx-auto space-y-3.5 sm:space-y-4'
      }
    >
      {/* Portal Reset Control into Top Header Bar (or floating right bar in fullscreen) */}
      {topActionSlot ? (
        createPortal(contextualTopActions, topActionSlot)
      ) : (
        <div className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-3 z-40 flex items-center gap-1">
          {contextualTopActions}
        </div>
      )}

      {/* Ultra-Slim Unboxed Header Line (Zero Count Clutter, Maximizes Reading Space) */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-0.5 py-0.5">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={exitToGrid}
            className="btn-secondary min-h-[42px] px-3 text-xs shrink-0 whitespace-nowrap rounded-xl"
          >
            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            <span>الأقسام</span>
          </button>
          <h1 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 truncate leading-tight">
            {activeCategoryMeta?.label}
          </h1>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowReminders(true)}
            aria-label="إعدادات الاهتزاز والانتقال التلقائي"
            title="الاهتزاز والانتقال"
            className="btn-secondary min-h-[42px] min-w-[42px] px-2.5 rounded-xl text-emerald-800 dark:text-amber-300 inline-flex items-center justify-center shrink-0"
          >
            <Smartphone className="w-4 h-4 shrink-0" />
          </button>

          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setShowIndexSheet(true)}
              aria-label="فهرس الأذكار"
              className="btn-secondary min-h-[42px] px-3 rounded-xl text-xs font-bold text-emerald-900 dark:text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ListFilter className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>الفهرس</span>
              <ChevronDown className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            </button>
          )}
        </div>
      </div>

      {/* Card-Only Adhkar Reader */}
      {items.length === 0 ? (
        <div className="surface-card p-8 text-center text-sm text-stone-500">
          لا توجد أذكار في هذا القسم حالياً.
        </div>
      ) : allCategoryCompleted ? (
        <div
          ref={completionRef}
          className="rounded-2xl sm:rounded-3xl border border-amber-400/70 bg-gradient-to-br from-[#064E3B] via-[#043629] to-[#021C15] text-white p-6 sm:p-8 text-center space-y-5 shadow-xl"
        >
          <div className="w-14 h-14 mx-auto rounded-full bg-amber-300/15 border border-amber-300/50 flex items-center justify-center text-amber-300">
            <Sparkles className="w-7 h-7" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto">
            <h2 className="text-xl sm:text-2xl font-bold text-amber-300">
              ما شاء الله! أتممت {activeCategoryMeta?.label}
            </h2>
            <p className="text-sm sm:text-base text-emerald-50 leading-relaxed">
              {ENCOURAGEMENT_BY_CATEGORY[selectedCategory]}
            </p>
            <p className="font-quran text-lg sm:text-xl text-amber-200 pt-1">
              ﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={exitToGrid}
              className="btn-secondary w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>العودة للأقسام</span>
            </button>
            <button
              type="button"
              onClick={handleResetCategory}
              className="btn-secondary w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>إعادة القراءة</span>
            </button>
            {nextCategoryMeta && nextCategoryMeta.id !== selectedCategory && (
              <button
                type="button"
                onClick={() => enterCategory(nextCategoryMeta.id)}
                className="btn-gold w-full sm:w-auto px-5 py-2.5 text-xs sm:text-sm"
              >
                <span>التالي: {nextCategoryMeta.label}</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
        </div>
      ) : focusedItem ? (
        <>
          {/* Touch-Swipeable RTL Horizontal Scrollable Reading Deck */}
          <div
            ref={deckRef}
            className="flex-1 min-h-0 flex items-stretch gap-3 overflow-x-auto snap-x snap-mandatory no-scrollbar"
          >
            {items.map((item, idx) => (
              <div
                key={item.id}
                data-slide-index={idx}
                className="w-full h-full shrink-0 snap-center snap-always"
              >
                {renderFocusedDhikrCard(item)}
              </div>
            ))}
          </div>

          {/* Fixed Stationary Tasbih-Style Counter Dock */}
          <div className="shrink-0 surface-card px-2.5 py-1.5 sm:px-5 sm:py-2.5">
            <div className="flex items-center justify-between gap-1.5 sm:gap-3">
              {/* Right Side: Previous + Reset (Fixed width symmetry) */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => jumpToSlide(safeFocusedIndex - 1)}
                  disabled={safeFocusedIndex <= 0}
                  aria-label="الذكر السابق"
                  className="btn-secondary min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 text-xs rounded-2xl disabled:opacity-35"
                >
                  <ChevronRight className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">السابق</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    clearAdvanceTimer();
                    setCounts((p) => ({ ...p, [focusedItem.id]: 0 }));
                  }}
                  disabled={focusedDoneCount === 0}
                  className="btn-secondary w-11 h-11 p-0 rounded-2xl text-stone-500 shrink-0 disabled:opacity-30"
                  title="إعادة العد"
                  aria-label="إعادة العد لهذا الذكر"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              {/* Center Large Interactive Tasbih Bead Counter */}
              <div className="relative flex items-center justify-center shrink-0">
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 rounded-full blur-xl transition-opacity duration-300 ${
                    focusedIsComplete
                      ? 'bg-[#D4AF37]/30 opacity-100'
                      : focusedProgress > 0
                        ? 'bg-[#D4AF37]/15 dark:bg-[#D4AF37]/20 opacity-85'
                        : 'bg-emerald-600/10 opacity-40'
                  }`}
                />

                <motion.button
                  type="button"
                  onClick={() => handleTap(focusedItem, safeFocusedIndex)}
                  disabled={focusedIsComplete}
                  whileTap={
                    focusedIsComplete || shouldReduceMotion ? undefined : { scale: 0.94 }
                  }
                  transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                  aria-label={
                    focusedIsComplete
                      ? `تم إتمام الذكر (${focusedItem.count} من ${focusedItem.count})`
                      : `عدّ الذكر (${focusedDoneCount} من ${focusedItem.count})`
                  }
                  className={`relative w-[104px] h-[104px] sm:w-[116px] sm:h-[116px] md:w-[132px] md:h-[132px] rounded-full flex items-center justify-center select-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#D4AF37]/70 ${
                    focusedIsComplete ? 'cursor-default' : 'cursor-pointer'
                  }`}
                >
                  {focusedIsPulsing && !shouldReduceMotion && (
                    <motion.span
                      key={`ring-${focusedItem.id}-${tapPulse?.seq}`}
                      initial={{ scale: 0.92, opacity: focusedIsComplete ? 0.72 : 0.48 }}
                      animate={{ scale: focusedIsComplete ? 1.24 : 1.16, opacity: 0 }}
                      transition={{
                        duration: focusedIsComplete ? 0.42 : 0.26,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      className="pointer-events-none absolute inset-1.5 rounded-full border-2 border-[#D4AF37]"
                    />
                  )}

                  <svg
                    className="w-full h-full -rotate-90 overflow-visible"
                    viewBox={`0 0 ${dialSvgSize} ${dialSvgSize}`}
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id={svgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#F8E39A" />
                        <stop offset="50%" stopColor="#D4AF37" />
                        <stop offset="100%" stopColor="#B48520" />
                      </linearGradient>
                    </defs>

                    {dialTicks.map((tick) => {
                      const isLit = focusedDoneCount > 0 && tick.tickIdx < dialLitTicks;
                      return (
                        <line
                          key={tick.tickIdx}
                          x1={tick.x1}
                          y1={tick.y1}
                          x2={tick.x2}
                          y2={tick.y2}
                          stroke={isLit ? '#D4AF37' : 'currentColor'}
                          strokeWidth={tick.isMajor ? 1.75 : 1.1}
                          strokeLinecap="round"
                          strokeOpacity={isLit ? 0.88 : 0.16}
                          className={
                            isLit
                              ? 'transition-opacity duration-150'
                              : 'text-stone-400 dark:text-emerald-200'
                          }
                        />
                      );
                    })}

                    <circle
                      cx={dialCenter}
                      cy={dialCenter}
                      r={dialRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7.5"
                      className="text-stone-200/85 dark:text-emerald-950/90"
                    />
                    <circle
                      cx={dialCenter}
                      cy={dialCenter}
                      r={dialRadius}
                      fill="none"
                      stroke={`url(#${svgGradId})`}
                      strokeWidth="7.5"
                      strokeLinecap="round"
                      strokeDasharray={dialCircumference}
                      strokeDashoffset={dialDashOffset}
                      className={`transition-[stroke-dashoffset] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                        focusedProgress > 0
                          ? '[filter:drop-shadow(0_0_5px_rgba(212,175,55,0.42))]'
                          : ''
                      }`}
                    />

                    {focusedProgress > 0 && focusedProgress < 1 && (
                      <circle
                        cx={dialTipX}
                        cy={dialTipY}
                        r={4.2}
                        fill="#F9E7A8"
                        stroke="#A67A19"
                        strokeWidth="1.25"
                        className="transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
                      />
                    )}
                  </svg>

                  {/* Inner Tactile Medallion */}
                  <div
                    className={`absolute inset-[11px] sm:inset-[13px] rounded-full flex flex-col items-center justify-center overflow-hidden transition-all duration-200 ${
                      focusedIsComplete
                        ? 'bg-gradient-to-b from-[#F0D78C] via-[#DDB856] to-[#C4962E] ring-2 ring-[#F5DF96] text-[#05291E] shadow-[0_10px_24px_-6px_rgba(212,175,55,0.45),inset_0_2px_4px_rgba(255,255,255,0.5)]'
                        : 'bg-gradient-to-b from-[#0B6D53] via-[#064937] to-[#03291F] ring-1 ring-[#D4AF37]/35 text-white shadow-[0_10px_24px_-8px_rgba(5,65,49,0.52),inset_0_2px_5px_rgba(255,255,255,0.22),inset_0_-8px_14px_rgba(0,0,0,0.35)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.18),transparent_58%)]"
                    />

                    {focusedIsPulsing && !focusedIsComplete && !shouldReduceMotion && (
                      <motion.span
                        key={`plus-${focusedItem.id}-${tapPulse?.seq}`}
                        initial={{ y: 4, opacity: 0.9 }}
                        animate={{ y: -9, opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden="true"
                        className="pointer-events-none absolute top-2 text-[10px] sm:text-[11px] font-bold text-[#F5DF96] tabular-nums"
                      >
                        +١
                      </motion.span>
                    )}

                    {focusedIsComplete ? (
                      <>
                        <Check className="relative z-10 w-6 h-6 sm:w-7 sm:h-7 stroke-[2.75]" />
                        <span className="relative z-10 text-[11px] sm:text-xs font-bold leading-none mt-1 tabular-nums">
                          تم · {toArabicDigits(focusedItem.count)}
                        </span>
                      </>
                    ) : (
                      <>
                        <motion.span
                          key={
                            shouldReduceMotion
                              ? 'static'
                              : `cnt-${focusedItem.id}-${tapPulse?.seq ?? 0}`
                          }
                          initial={
                            shouldReduceMotion || !focusedIsPulsing ? false : { scale: 1.09 }
                          }
                          animate={{ scale: 1 }}
                          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                          className="relative z-10 text-2xl sm:text-3xl md:text-4xl font-bold tabular-nums leading-none tracking-tight"
                        >
                          {toArabicDigits(focusedDoneCount)}
                        </motion.span>
                        <span className="relative z-10 text-[10px] sm:text-[11px] font-medium text-[#F3D98B] tabular-nums mt-1 leading-none">
                          من {toArabicDigits(focusedItem.count)}
                        </span>
                      </>
                    )}
                  </div>
                </motion.button>
              </div>

              {/* Left Side: Undo (-1) + Next */}
              <div className="flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => handleDecrementItem(focusedItem)}
                  disabled={focusedDoneCount === 0}
                  aria-label="إنقاص خطوة واحدة"
                  title="تراجع خطوة (-١)"
                  className="btn-secondary w-11 h-11 p-0 rounded-2xl text-stone-500 shrink-0 disabled:opacity-30"
                >
                  <Undo2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => jumpToSlide(safeFocusedIndex + 1)}
                  disabled={safeFocusedIndex >= items.length - 1}
                  aria-label="الذكر التالي"
                  className="btn-secondary min-h-[44px] min-w-[44px] px-2.5 sm:px-3.5 text-xs rounded-2xl disabled:opacity-35"
                >
                  <span className="hidden sm:inline">التالي</span>
                  <ChevronLeft className="w-4 h-4 shrink-0" />
                </button>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {/* Interactive Category Adhkar Index BottomSheet */}
      <BottomSheet
        open={showIndexSheet}
        onClose={() => setShowIndexSheet(false)}
        title={`فهرس ${activeCategoryMeta?.label ?? 'الأذكار'}`}
        subtitle={`اضغط على أي ذكر للانتقال إليه مباشرة (${toArabicDigits(completedInCategory)} / ${toArabicDigits(items.length)} مكتمل)`}
        backLayerId="adhkar-index-sheet"
      >
        <div className="p-3 sm:p-4 space-y-2 max-h-[70dvh] overflow-y-auto">
          {items.map((item, idx) => {
            const doneCount = counts[item.id] ?? 0;
            const isItemDone = doneCount >= item.count;
            const isCurrent = idx === safeFocusedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  jumpToSlide(idx);
                  setShowIndexSheet(false);
                }}
                className={`w-full min-h-[56px] px-3.5 py-2.5 rounded-2xl border text-right flex items-center justify-between gap-3 transition-all cursor-pointer ${
                  isCurrent
                    ? 'border-emerald-700 bg-emerald-50/90 dark:bg-emerald-900/45 dark:border-amber-400'
                    : isItemDone
                      ? 'border-emerald-200/80 dark:border-emerald-800/60 bg-stone-50/70 dark:bg-[#07110E]'
                      : 'border-stone-200/80 dark:border-emerald-900/50 bg-white dark:bg-[#0B1914] hover:border-emerald-600/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-xl text-xs font-bold tabular-nums flex items-center justify-center shrink-0 ${
                      isItemDone
                        ? 'bg-emerald-700 dark:bg-amber-400 text-white dark:text-emerald-950'
                        : isCurrent
                          ? 'bg-emerald-950 text-amber-200 dark:bg-emerald-800 dark:text-amber-200'
                          : 'bg-stone-100 dark:bg-[#07110E] text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {isItemDone ? <Check className="w-4 h-4 stroke-[2.5]" /> : toArabicDigits(idx + 1)}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-stone-100 truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {item.text}
                    </p>
                  </div>
                </div>

                <span
                  className={`text-xs font-bold tabular-nums shrink-0 ${
                    isItemDone
                      ? 'text-emerald-700 dark:text-amber-300'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {toArabicDigits(doneCount)} / {toArabicDigits(item.count)}
                </span>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {remindersSheet}
      <ShareCardModal payload={cardPayload} onClose={() => setCardPayload(null)} />
    </div>
  );
};
