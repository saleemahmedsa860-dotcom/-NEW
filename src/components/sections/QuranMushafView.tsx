import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Info,
  Mic,
  Moon,
  Pause,
  Play,
  Search,
  Share2,
  SlidersHorizontal,
  Sun,
  Trash2,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type PanInfo,
  type Variants,
} from 'motion/react';
import { useApp } from '../../context/AppContext';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import { useHardwareBackLayer } from '../../lib/backNavigation';
import { BottomSheet } from '../BottomSheet';
import { ShareCardModal, type ShareCardPayload } from '../ShareCardModal';
import { fetchTafsirAyah } from '../../lib/islamicApi';
import { getAyahRecitationUrls, RECITERS } from '../../data/recitersAndAdhans';
import { JAFARI_VERIFIED_TAFSIR_EXCERPTS, TAFSIR_EDITIONS } from '../../data/tafsirSources';
import { getCachedTafsir, saveCachedTafsirBatch } from '../../lib/offlineDb';
import {
  createManagedAudio,
  destroyAudioElement,
  registerAudioChannel,
  stopAllAudioExcept,
} from '../../lib/audioManager';
import type { QuranAyah, QuranSurah } from '../../types/islamic';

function stripArabicDiacritics(str: string, expandDaggerAlef = false): string {
  const withAlef = expandDaggerAlef
    ? str.replace(/و\u0670/g, 'ا').replace(/\u0670/g, 'ا')
    : str.replace(/\u0670/g, '');
  const normalized = withAlef
    .replace(/[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u0640\uFEFF]/g, '')
    .replace(/[أإآٱٲٳ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي');
  return (expandDaggerAlef ? normalized.replace(/ءا/g, 'ا') : normalized)
    .replace(/[^\u0621-\u064A0-9a-zA-Z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Removes the leading Basmala prefix from Ayah 1 of surahs 2..114 (except 9)
 * regardless of Unicode harakat combining order (e.g. Shadda before/after Fatha).
 */
const LEADING_BASMALA_RE =
  /^\uFEFF?\s*ب[\u064B-\u065F\u0670\u06D6-\u06ED]*س[\u064B-\u065F\u0670\u06D6-\u06ED]*م[\u064B-\u065F\u0670\u06D6-\u06ED]*\s+[اٱ][\u064B-\u065F\u0670\u06D6-\u06ED]*ل[\u064B-\u065F\u0670\u06D6-\u06ED]*ل[\u064B-\u065F\u0670\u06D6-\u06ED]*ه[\u064B-\u065F\u0670\u06D6-\u06ED]*\s+[اٱ][\u064B-\u065F\u0670\u06D6-\u06ED]*ل[\u064B-\u065F\u0670\u06D6-\u06ED]*ر[\u064B-\u065F\u0670\u06D6-\u06ED]*ح[\u064B-\u065F\u0670\u06D6-\u06ED]*م[\u064B-\u065F\u0670\u06D6-\u06ED]*ن[\u064B-\u065F\u0670\u06D6-\u06ED]*\s+[اٱ][\u064B-\u065F\u0670\u06D6-\u06ED]*ل[\u064B-\u065F\u0670\u06D6-\u06ED]*ر[\u064B-\u065F\u0670\u06D6-\u06ED]*ح[\u064B-\u065F\u0670\u06D6-\u06ED]*ي[\u064B-\u065F\u0670\u06D6-\u06ED]*م[\u064B-\u065F\u0670\u06D6-\u06ED]*\s*/u;

function formatAyahDisplayText(surahNumber: number, ayahNumberInSurah: number, rawText: string): string {
  if (surahNumber !== 1 && surahNumber !== 9 && ayahNumberInSurah === 1) {
    const stripped = rawText.replace(LEADING_BASMALA_RE, '').trim();
    if (stripped.length > 0) {
      return stripped;
    }
  }
  return rawText;
}

function toArabicIndic(num: number): string {
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

function normalizeArabicPageDigits(raw: string): string {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  const digits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return ascii.replace(/\d/g, (d) => digits[Number(d)] ?? d);
}

function parseArabicPageNumber(raw: string): number {
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');
  return ascii ? Number(ascii) : NaN;
}

const ARABIC_JUZ_ORDINALS = [
  '',
  'الأول',
  'الثاني',
  'الثالث',
  'الرابع',
  'الخامس',
  'السادس',
  'السابع',
  'الثامن',
  'التاسع',
  'العاشر',
  'الحادي عشر',
  'الثاني عشر',
  'الثالث عشر',
  'الرابع عشر',
  'الخامس عشر',
  'السادس عشر',
  'السابع عشر',
  'الثامن عشر',
  'التاسع عشر',
  'العشرون',
  'الحادي والعشرون',
  'الثاني والعشرون',
  'الثالث والعشرون',
  'الرابع والعشرون',
  'الخامس والعشرون',
  'السادس والعشرون',
  'السابع والعشرون',
  'الثامن والعشرون',
  'التاسع والعشرون',
  'الثلاثون',
];

const WAQF_MARKS = [
  { sign: 'مـ', meaning: 'وقف لازم (يلزم الوقف عندها)' },
  { sign: 'قلى', meaning: 'الوقف أولى من الوصل' },
  { sign: 'صلى', meaning: 'الوصل أولى مع جواز الوقف' },
  { sign: 'ج', meaning: 'وقف جائز مستوي الطرفين' },
  { sign: 'لا', meaning: 'النهي عن الوقف (لا تقف)' },
  { sign: 'ۛ ۛ', meaning: 'وقف المعانقة (يقف على أحد الموضعين)' },
];

interface MushafPageSegment {
  surah: QuranSurah;
  startsSurah: boolean;
  ayahs: QuranAyah[];
}

interface MushafPageData {
  pageNumber: number;
  juz: number;
  hizb: number;
  surahNames: string[];
  primarySurah: QuranSurah;
  segments: MushafPageSegment[];
}

type ReadingMode = 'page' | 'scroll';
type FihrisTab = 'surahs' | 'juz' | 'bookmarks';
type MushafPaperTheme = 'warm' | 'sepia' | 'emerald' | 'oled';

const MUSHAF_PAPER_THEME_KEY = 'sakina_mushaf_paper_theme_v1';
const MUSHAF_READING_MODE_KEY = 'sakina_mushaf_reading_mode_v1';

export const QuranMushafView: React.FC = () => {
  const {
    quranSurahs,
    quranLoading,
    quranDownloadProgress,
    quranOfflineBytes,
    quranError,
    downloadFullQuran,
    profile,
    updateProfile,
    bookmarks,
    addBookmark,
    removeBookmark,
    jumpTarget,
    openTafsirAt,
    selectedReciter,
    setSelectedReciterById,
    player,
    playSurahAudio,
    togglePlayPause,
  } = useApp();

  const initialPage = Math.max(1, Math.min(604, profile.lastReadPage ?? 1));
  const [pageState, setPageState] = useState<{ page: number; direction: 1 | -1 }>({
    page: initialPage,
    direction: 1,
  });
  const currentPage = pageState.page;
  const pageDirection = pageState.direction;
  const [scrollStartPage, setScrollStartPage] = useState<number>(initialPage);
  const [scrollVisiblePages, setScrollVisiblePages] = useState<number>(4);
  const [readingMode, setReadingMode] = useState<ReadingMode>(() => {
    try {
      const saved = window.localStorage.getItem(MUSHAF_READING_MODE_KEY);
      if (saved === 'page' || saved === 'scroll') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'scroll';
  });
  const [pageInput, setPageInput] = useState<string>(() => toArabicIndic(initialPage));

  const changeReadingMode = useCallback((next: ReadingMode) => {
    setReadingMode(next);
    try {
      window.localStorage.setItem(MUSHAF_READING_MODE_KEY, next);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const [selectedAyah, setSelectedAyah] = useState<{
    surah: QuranSurah;
    ayah: QuranAyah;
  } | null>(null);
  const [highlightedAyahKey, setHighlightedAyahKey] = useState<string | null>(null);

  const [paperTheme, setPaperTheme] = useState<MushafPaperTheme>(() => {
    try {
      const saved = window.localStorage.getItem(MUSHAF_PAPER_THEME_KEY);
      if (saved === 'warm' || saved === 'sepia' || saved === 'emerald' || saved === 'oled') return saved;
    } catch {
      // Ignore storage access errors
    }
    return profile.theme === 'dark' ? 'emerald' : 'warm';
  });

  const selectPaperTheme = useCallback((next: MushafPaperTheme) => {
    setPaperTheme(next);
    try {
      window.localStorage.setItem(MUSHAF_PAPER_THEME_KEY, next);
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const isDarkPaper = paperTheme === 'emerald' || paperTheme === 'oled';
  const [immersiveMode, setImmersiveMode] = useState(false);

  // Clean Modal/Sheet triggers instead of stacked top-bar drawers
  const [showFihris, setShowFihris] = useState(false);
  const [fihrisTab, setFihrisTab] = useState<FihrisTab>('surahs');
  const [surahFilter, setSurahFilter] = useState('');
  const [showSearchModal, setShowSearchModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showWaqfLegend, setShowWaqfLegend] = useState(false);
  const [shareCardPayload, setShareCardPayload] = useState<ShareCardPayload | null>(null);

  useHardwareBackLayer(immersiveMode, () => setImmersiveMode(false), 'quran-immersive');
  useHardwareBackLayer(
    selectedAyah !== null,
    () => {
      setSelectedAyah(null);
      setInlineTafsir(null);
      setAyahAudioNote(null);
    },
    'quran-ayah'
  );

  const [inlineTafsir, setInlineTafsir] = useState<{
    ayahKey: string;
    loading: boolean;
    text: string;
    source: string;
  } | null>(null);

  const allowedTafsirEditions = useMemo(() => {
    if (profile.madhhab === 'jafari') {
      return TAFSIR_EDITIONS.filter((e) => e.tradition === 'jafari' || e.tradition === 'general');
    }
    return TAFSIR_EDITIONS.filter((e) => e.tradition === 'sunni' || e.tradition === 'general');
  }, [profile.madhhab]);

  const [tafsirEditionId, setTafsirEditionId] = useState<string>(() => {
    const allowed =
      profile.madhhab === 'jafari'
        ? TAFSIR_EDITIONS.filter((e) => e.tradition === 'jafari' || e.tradition === 'general')
        : TAFSIR_EDITIONS.filter((e) => e.tradition === 'sunni' || e.tradition === 'general');
    const match = allowed.find((e) => e.id === profile.selectedTafsir);
    return match ? match.id : allowed[0].id;
  });

  useEffect(() => {
    if (!allowedTafsirEditions.some((e) => e.id === tafsirEditionId)) {
      setTafsirEditionId(allowedTafsirEditions[0].id);
      setInlineTafsir(null);
    }
  }, [allowedTafsirEditions, tafsirEditionId]);

  const [playingAyahKey, setPlayingAyahKey] = useState<string | null>(null);
  const [ayahAudioNote, setAyahAudioNote] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const ayahAudioRef = useRef<HTMLAudioElement | null>(null);
  const tafsirSeqRef = useRef<number>(0);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const bottomSentinelRef = useRef<HTMLDivElement | null>(null);
  const isPrependingRef = useRef<boolean>(false);
  const highlightTimerRef = useRef<number | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const dragX = useMotionValue(0);
  const dragRotateY = useTransform(dragX, [-80, 80], [2.5, -2.5]);

  const stopAyahAudio = useCallback(() => {
    destroyAudioElement(ayahAudioRef.current);
    ayahAudioRef.current = null;
    setPlayingAyahKey(null);
  }, []);

  useEffect(() => {
    const unregister = registerAudioChannel('quran-ayah', stopAyahAudio);
    return () => {
      unregister();
      stopAyahAudio();
    };
  }, [stopAyahAudio]);

  useEffect(() => {
    stopAyahAudio();
    setAyahAudioNote(null);
  }, [selectedReciter.id, stopAyahAudio]);

  const fontSize = profile.quranFontSize ?? 28;

  // Build authentic 604-page Mushaf index from the 114 surahs
  const { mushafPages, surahFirstPageMap, juzFirstPageMap } = useMemo(() => {
    const pageMap = new Map<number, MushafPageData>();
    const surahPage = new Map<number, number>();
    const juzPage = new Map<number, number>();

    for (const surah of quranSurahs) {
      for (const ayah of surah.ayahs) {
        const pNum = Math.max(1, Math.min(604, ayah.page || 1));
        if (!surahPage.has(surah.number)) {
          surahPage.set(surah.number, pNum);
        }
        if (!juzPage.has(ayah.juz)) {
          juzPage.set(ayah.juz, pNum);
        }

        let pageEntry = pageMap.get(pNum);
        if (!pageEntry) {
          pageEntry = {
            pageNumber: pNum,
            juz: ayah.juz,
            hizb: Math.ceil((ayah.hizbQuarter || 1) / 4),
            surahNames: [surah.name],
            primarySurah: surah,
            segments: [],
          };
          pageMap.set(pNum, pageEntry);
        } else if (!pageEntry.surahNames.includes(surah.name)) {
          pageEntry.surahNames.push(surah.name);
        }

        const lastSeg = pageEntry.segments[pageEntry.segments.length - 1];
        if (lastSeg && lastSeg.surah.number === surah.number) {
          lastSeg.ayahs.push(ayah);
        } else {
          pageEntry.segments.push({
            surah,
            startsSurah: ayah.numberInSurah === 1,
            ayahs: [ayah],
          });
        }
      }
    }

    const sortedPages = Array.from(pageMap.values()).sort((a, b) => a.pageNumber - b.pageNumber);
    return {
      mushafPages: sortedPages,
      surahFirstPageMap: surahPage,
      juzFirstPageMap: juzPage,
    };
  }, [quranSurahs]);

  const totalPages = mushafPages.length || 604;

  const pendingLastReadRef = useRef<{
    lastReadPage: number;
    lastReadSurah: number;
    lastReadAyah: number;
    lastReadJuz: number;
  } | null>(null);
  const lastReadTimerRef = useRef<number | null>(null);

  const flushPendingLastRead = useCallback(() => {
    if (lastReadTimerRef.current !== null) {
      window.clearTimeout(lastReadTimerRef.current);
      lastReadTimerRef.current = null;
    }
    const pending = pendingLastReadRef.current;
    if (pending) {
      pendingLastReadRef.current = null;
      void updateProfile(pending).catch(() => {
        // Error surfaced via handleFirestoreError in AppContext when permission fails
      });
    }
  }, [updateProfile]);

  useEffect(() => {
    return () => {
      flushPendingLastRead();
    };
  }, [flushPendingLastRead]);

  const goToPage = useCallback(
    (pageNum: number, options?: { keepScroll?: boolean }) => {
      const clamped = Math.max(1, Math.min(totalPages, Math.round(pageNum)));
      setPageState((prev) => ({
        page: clamped,
        direction: clamped >= prev.page ? 1 : -1,
      }));
      setPageInput(toArabicIndic(clamped));
      if (!options?.keepScroll) {
        setScrollStartPage(clamped);
        setScrollVisiblePages(3);
      }

      const targetPage = mushafPages[clamped - 1];
      if (targetPage) {
        const firstSeg = targetPage.segments[0];
        const firstAyah = firstSeg?.ayahs[0];
        if (firstSeg && firstAyah) {
          pendingLastReadRef.current = {
            lastReadPage: clamped,
            lastReadSurah: firstSeg.surah.number,
            lastReadAyah: firstAyah.numberInSurah,
            lastReadJuz: targetPage.juz,
          };
          if (lastReadTimerRef.current !== null) {
            window.clearTimeout(lastReadTimerRef.current);
          }
          lastReadTimerRef.current = window.setTimeout(() => {
            flushPendingLastRead();
          }, 1200);
        }
      }
      if (window.scrollY > 80) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [mushafPages, totalPages, flushPendingLastRead]
  );

  // Sync page input box with active page
  useEffect(() => {
    setPageInput(toArabicIndic(currentPage));
  }, [currentPage]);

  // Handle jump target from Home / Bookmarks / Search / Tafsir
  useEffect(() => {
    if (!jumpTarget || quranSurahs.length === 0) return;
    const surah = quranSurahs.find((s) => s.number === jumpTarget.surah);
    const ayah = surah?.ayahs.find((a) => a.numberInSurah === jumpTarget.ayah);
    if (!surah || !ayah) return;

    const pNum = Math.max(1, Math.min(totalPages, ayah.page || 1));
    setPageState((prev) => ({
      page: pNum,
      direction: pNum >= prev.page ? 1 : -1,
    }));
    setScrollStartPage(pNum);
    setScrollVisiblePages(4);
    setSelectedAyah({ surah, ayah });
    const key = `${surah.number}:${ayah.numberInSurah}`;
    setHighlightedAyahKey(key);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedAyahKey(null), 3200);

    window.setTimeout(() => {
      const el = document.getElementById(`ayah-${jumpTarget.surah}-${jumpTarget.ayah}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 280);
  }, [jumpTarget, quranSurahs, totalPages]);

  const scheduleLastReadSave = useCallback(
    (pageNum: number) => {
      const targetPage = mushafPages[pageNum - 1];
      if (!targetPage) return;
      const firstSeg = targetPage.segments[0];
      const firstAyah = firstSeg?.ayahs[0];
      if (!firstSeg || !firstAyah) return;
      pendingLastReadRef.current = {
        lastReadPage: pageNum,
        lastReadSurah: firstSeg.surah.number,
        lastReadAyah: firstAyah.numberInSurah,
        lastReadJuz: targetPage.juz,
      };
      if (lastReadTimerRef.current !== null) {
        window.clearTimeout(lastReadTimerRef.current);
      }
      lastReadTimerRef.current = window.setTimeout(() => {
        flushPendingLastRead();
      }, 900);
    },
    [mushafPages, flushPendingLastRead]
  );

  // Bidirectional continuous progressive scroll (downward to 604 + upward to 1)
  useEffect(() => {
    if (readingMode !== 'scroll') return;
    const bottomEl = bottomSentinelRef.current;
    if (!bottomEl) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setScrollVisiblePages((prev) => Math.min(totalPages - scrollStartPage + 1, prev + 3));
        }
      },
      { rootMargin: '700px' }
    );
    observer.observe(bottomEl);
    return () => observer.disconnect();
  }, [readingMode, scrollStartPage, totalPages]);

  const prependPreviousPages = useCallback(() => {
    if (isPrependingRef.current || scrollStartPage <= 1) return;
    isPrependingRef.current = true;
    const prevHeight = document.documentElement.scrollHeight;
    const step = 3;
    const nextStart = Math.max(1, scrollStartPage - step);
    const added = scrollStartPage - nextStart;
    setScrollVisiblePages((v) => v + added);
    setScrollStartPage(nextStart);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        const delta = document.documentElement.scrollHeight - prevHeight;
        if (delta > 0) {
          window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
        }
        isPrependingRef.current = false;
      });
    });
  }, [scrollStartPage]);

  useEffect(() => {
    if (readingMode !== 'scroll' || scrollStartPage <= 1) return;
    const topEl = topSentinelRef.current;
    if (!topEl) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          prependPreviousPages();
        }
      },
      { rootMargin: '300px' }
    );
    observer.observe(topEl);
    return () => observer.disconnect();
  }, [readingMode, scrollStartPage, prependPreviousPages]);

  const renderedPages = useMemo(() => {
    if (mushafPages.length === 0) return [];
    if (readingMode === 'page') {
      const target = mushafPages[currentPage - 1];
      return target ? [target] : [];
    }
    const startIdx = Math.max(0, scrollStartPage - 1);
    return mushafPages.slice(startIdx, startIdx + scrollVisiblePages);
  }, [mushafPages, readingMode, currentPage, scrollStartPage, scrollVisiblePages]);

  const trackedPageRef = useRef<number>(currentPage);
  useEffect(() => {
    trackedPageRef.current = currentPage;
  }, [currentPage]);

  // Track visible page while in scroll mode AND auto-save last reading position
  useEffect(() => {
    if (readingMode !== 'scroll') return;

    let rafId = 0;

    const measureActivePage = () => {
      rafId = 0;
      if (isPrependingRef.current) return;
      const elements = document.querySelectorAll<HTMLElement>('[data-mushaf-page]');
      if (elements.length === 0) return;

      const anchorY = Math.min(Math.max(window.innerHeight * 0.32, 160), 260);
      let chosenPage: number | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;

      elements.forEach((el) => {
        const p = Number(el.dataset.mushafPage);
        if (!p) return;
        const rect = el.getBoundingClientRect();
        if (rect.top <= anchorY && rect.bottom >= anchorY) {
          chosenPage = p;
          bestDistance = 0;
          return;
        }
        const distance =
          rect.bottom < anchorY ? anchorY - rect.bottom : rect.top - anchorY;
        if (distance < bestDistance) {
          bestDistance = distance;
          chosenPage = p;
        }
      });

      if (chosenPage !== null && chosenPage !== trackedPageRef.current) {
        const nextPage = chosenPage;
        trackedPageRef.current = nextPage;
        setPageState((prev) =>
          prev.page === nextPage
            ? prev
            : { page: nextPage, direction: nextPage >= prev.page ? 1 : -1 }
        );
        scheduleLastReadSave(nextPage);
      }
    };

    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(measureActivePage);
    };

    scheduleMeasure();
    window.addEventListener('scroll', scheduleMeasure, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleMeasure);
      window.removeEventListener('resize', scheduleMeasure);
    };
  }, [readingMode, renderedPages, scheduleLastReadSave]);

  // Keyboard arrow navigation for page turning on desktop
  useEffect(() => {
    if (readingMode !== 'page' || showFihris || showSearchModal || showSettingsSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft' && currentPage < totalPages) {
        goToPage(currentPage + 1);
      } else if (e.key === 'ArrowRight' && currentPage > 1) {
        goToPage(currentPage - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readingMode, showFihris, showSearchModal, showSettingsSheet, currentPage, totalPages, goToPage]);

  const activePageData = mushafPages[currentPage - 1];
  const activeSurahNumber = activePageData?.primarySurah.number ?? profile.lastReadSurah ?? 1;
  const activeSurahName = activePageData?.surahNames[0] ?? 'سُورَةُ ٱلْفَاتِحَةِ';
  const activeHeaderSurahLabel = activePageData?.surahNames.length
    ? activePageData.surahNames.join(' · ')
    : activeSurahName;
  const activeJuz = activePageData?.juz ?? profile.lastReadJuz ?? 1;
  const activeHizb = activePageData?.hizb ?? 1;

  const canPlayActiveSurah =
    !selectedReciter.availableSurahs?.length ||
    selectedReciter.availableSurahs.includes(activeSurahNumber);
  const isActiveSurahPlaying =
    player.isPlaying &&
    player.reciter.id === selectedReciter.id &&
    player.surahNumber === activeSurahNumber;

  const filteredSurahs = useMemo(() => {
    const q = stripArabicDiacritics(surahFilter);
    if (!q) return quranSurahs;
    return quranSurahs.filter(
      (s) =>
        stripArabicDiacritics(s.name).includes(q) ||
        String(s.number).includes(q) ||
        toArabicIndic(s.number).includes(q)
    );
  }, [quranSurahs, surahFilter]);

  // Pre-indexed normalized Quran search records (handles Uthmani dagger alef e.g. ٱلصَّٰبِرِينَ -> الصابرين)
  const normalizedAyahIndex = useMemo(() => {
    const index: Array<{
      surah: QuranSurah;
      ayah: QuranAyah;
      stripped: string;
      expanded: string;
    }> = [];
    for (const s of quranSurahs) {
      for (const a of s.ayahs) {
        const cleaned = formatAyahDisplayText(s.number, a.numberInSurah, a.text);
        index.push({
          surah: s,
          ayah: a,
          stripped: stripArabicDiacritics(cleaned, false),
          expanded: stripArabicDiacritics(cleaned, true),
        });
      }
    }
    return index;
  }, [quranSurahs]);

  // Direct page number jump match (e.g. "50", "٥٠", "ص 50", "صفحة 50")
  const pageSearchTarget = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw) return null;
    const cleanedDigits = raw
      .replace(/^(ص|صفحة|صفحه|page|p)\s*/i, '')
      .trim();
    if (!/^[0-9٠-٩۰-۹]+$/.test(cleanedDigits)) return null;
    const num = parseArabicPageNumber(cleanedDigits);
    if (!Number.isFinite(num) || num < 1 || num > totalPages) return null;
    return num;
  }, [searchQuery, totalPages]);

  // Direct surah + ayah jump match (e.g. "2:153", "٢:١٥٣", "البقرة 153")
  const directAyahJump = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw || quranSurahs.length === 0) return null;
    const latin = raw
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

    // Pattern 1: "2:153" or "2/153"
    const colonMatch = /^(\d{1,3})\s*[:/]\s*(\d{1,3})$/.exec(latin);
    if (colonMatch) {
      const sNum = Number(colonMatch[1]);
      const aNum = Number(colonMatch[2]);
      const surah = quranSurahs.find((s) => s.number === sNum);
      const ayah = surah?.ayahs.find((a) => a.numberInSurah === aNum);
      if (surah && ayah) return { surah, ayah };
    }

    // Pattern 2: "البقرة 153" or "سورة البقرة 153"
    const nameNumMatch = /^([^\d]+?)\s+(\d{1,3})$/.exec(latin);
    if (nameNumMatch) {
      const qName = stripArabicDiacritics(nameNumMatch[1].replace(/^سورة\s+/i, ''), true);
      const aNum = Number(nameNumMatch[2]);
      if (qName.length >= 2) {
        const surah = quranSurahs.find(
          (s) =>
            stripArabicDiacritics(s.name, true).includes(qName) ||
            stripArabicDiacritics(s.name, false).includes(qName)
        );
        const ayah = surah?.ayahs.find((a) => a.numberInSurah === aNum);
        if (surah && ayah) return { surah, ayah };
      }
    }
    return null;
  }, [searchQuery, quranSurahs]);

  // Unified Search: Surah name, Surah number (Arabic/English digits), Page number, AND Ayah text across all 6236 ayahs
  const surahSearchMatches = useMemo(() => {
    const raw = searchQuery.trim();
    if (!raw || quranSurahs.length === 0) return [];
    const q = stripArabicDiacritics(raw, true).replace(/^سوره\s+/, '');
    const qShort = stripArabicDiacritics(raw, false).replace(/^سوره\s+/, '');
    const parsedNum = parseArabicPageNumber(raw);
    const isPureNum = /^[0-9٠-٩۰-۹]+$/.test(raw);
    return quranSurahs
      .filter(
        (s) =>
          (isPureNum && Number.isFinite(parsedNum) && s.number === parsedNum) ||
          (q.length >= 1 &&
            (stripArabicDiacritics(s.name, true).includes(q) ||
              stripArabicDiacritics(s.name, false).includes(qShort))) ||
          (q.length >= 1 && s.englishName.toLowerCase().includes(raw.toLowerCase()))
      )
      .slice(0, 12);
  }, [searchQuery, quranSurahs]);

  const searchResults = useMemo(() => {
    const qExpanded = stripArabicDiacritics(searchQuery, true);
    const qStripped = stripArabicDiacritics(searchQuery, false);
    if (qExpanded.length < 2 || normalizedAyahIndex.length === 0) return [];

    const exactMatches: Array<{ surah: QuranSurah; ayah: QuranAyah }> = [];
    const tokens = qExpanded.split(' ').filter((t) => t.length >= 2);
    const fallbackMatches: Array<{ surah: QuranSurah; ayah: QuranAyah }> = [];

    for (const item of normalizedAyahIndex) {
      if (
        item.expanded.includes(qExpanded) ||
        item.stripped.includes(qExpanded) ||
        (qStripped !== qExpanded &&
          (item.stripped.includes(qStripped) || item.expanded.includes(qStripped)))
      ) {
        exactMatches.push({ surah: item.surah, ayah: item.ayah });
        if (exactMatches.length >= 60) return exactMatches;
      } else if (
        tokens.length >= 2 &&
        fallbackMatches.length < 25 &&
        tokens.every((tok) => item.expanded.includes(tok) || item.stripped.includes(tok))
      ) {
        fallbackMatches.push({ surah: item.surah, ayah: item.ayah });
      }
    }
    return exactMatches.length > 0 ? exactMatches : fallbackMatches;
  }, [searchQuery, normalizedAyahIndex]);

  const jumpToAyah = useCallback(
    (surah: QuranSurah, ayah: QuranAyah) => {
      goToPage(ayah.page);
      const key = `${surah.number}:${ayah.numberInSurah}`;
      setHighlightedAyahKey(key);
      if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
      highlightTimerRef.current = window.setTimeout(() => setHighlightedAyahKey(null), 3200);
      window.setTimeout(() => {
        document
          .getElementById(`ayah-${surah.number}-${ayah.numberInSurah}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        handleSelectAyah(surah, ayah);
      }, 280);
    },
    [goToPage]
  );

  const handleSelectAyah = (surah: QuranSurah, ayah: QuranAyah) => {
    setSelectedAyah({ surah, ayah });
    void updateProfile({
      lastReadSurah: surah.number,
      lastReadAyah: ayah.numberInSurah,
      lastReadPage: ayah.page,
      lastReadJuz: ayah.juz,
    }).catch(() => {});
  };

  const loadInlineTafsir = async (surah: QuranSurah, ayah: QuranAyah, editionId = tafsirEditionId) => {
    const seq = ++tafsirSeqRef.current;
    const ayahKey = `${surah.number}:${ayah.numberInSurah}`;
    setInlineTafsir({ ayahKey, loading: true, text: '', source: '' });

    if (editionId === 'jafari_almizan') {
      const excerpt = JAFARI_VERIFIED_TAFSIR_EXCERPTS[ayahKey];
      setInlineTafsir({
        ayahKey,
        loading: false,
        text: excerpt
          ? excerpt.text
          : 'هذا الموضع غير مدرج في المختارات المخزنة محلياً من تفسير الميزان ومجمع البيان. يمكنك اختيار «التفسير الميسر» للاطلاع على المعنى الإجمالي للآية أو فتح قسم التفسير والعلوم القرآنية.',
        source: excerpt
          ? excerpt.source
          : 'الميزان في تفسير القرآن (الطباطبائي) / مجمع البيان (الطبرسي)',
      });
      return;
    }

    const cached = await getCachedTafsir(editionId, ayahKey);
    if (seq !== tafsirSeqRef.current) return;
    if (cached) {
      setInlineTafsir({ ayahKey, loading: false, text: cached.text, source: cached.sourceName });
      return;
    }

    try {
      const ed = TAFSIR_EDITIONS.find((e) => e.id === editionId);
      const fallbackSource = ed ? `${ed.name} — ${ed.bookTitle}` : '';
      const result = await fetchTafsirAyah(editionId, ayahKey);
      if (seq !== tafsirSeqRef.current) return;
      const sourceLabel = fallbackSource || result.sourceName;

      await saveCachedTafsirBatch([
        {
          key: `${editionId}:${ayahKey}`,
          resourceId: editionId,
          ayahKey,
          text: result.text,
          sourceName: sourceLabel,
          cachedAt: Date.now(),
        },
      ]);
      setInlineTafsir({ ayahKey, loading: false, text: result.text, source: sourceLabel });
    } catch {
      if (seq !== tafsirSeqRef.current) return;
      setInlineTafsir({
        ayahKey,
        loading: false,
        text: 'تعذر جلب التفسير حالياً. تأكد من اتصالك بالإنترنت أو حمّل تفسير السورة مسبقاً للعمل دون اتصال.',
        source: 'وضع عدم الاتصال',
      });
    }
  };

  const playSingleAyah = async (surah: QuranSurah, ayah: QuranAyah) => {
    const key = `${surah.number}:${ayah.numberInSurah}`;
    const wasPlaying = playingAyahKey === key;
    setAyahAudioNote(null);
    stopAyahAudio();
    if (wasPlaying) {
      return;
    }

    if (selectedReciter.hasDedicatedAyahEdition === false) {
      const hasSurah =
        !selectedReciter.availableSurahs?.length ||
        selectedReciter.availableSurahs.includes(surah.number);
      if (hasSurah) {
        setAyahAudioNote(`يتوفر للقارئ ${selectedReciter.name} تلاوة السورة كاملةً؛ تم تشغيل ${surah.name} بصوته.`);
        await playSurahAudio(selectedReciter, surah.number, surah.name);
      } else {
        setAyahAudioNote(
          `تلاوات الشيخ ${selectedReciter.name} المتاحة هي تسجيلات تراثية لـ ${selectedReciter.availableSurahs?.length ?? 0} سور محددة، وليست مقطّعة آية بآية لهذه السورة.`
        );
      }
      return;
    }

    const remoteUrls = getAyahRecitationUrls(
      selectedReciter,
      surah.number,
      ayah.numberInSurah,
      ayah.number
    );
    const candidates = remoteUrls.flatMap((u) => [
      `/api/audio-proxy?url=${encodeURIComponent(u)}`,
      u,
    ]);
    if (candidates.length === 0) {
      setAyahAudioNote(`تعذر العثور على مصدر صوتي للآية بصوت ${selectedReciter.name}.`);
      return;
    }

    stopAllAudioExcept('quran-ayah');
    let idx = 0;
    const audio = createManagedAudio('quran-ayah', candidates[0]);
    ayahAudioRef.current = audio;
    setPlayingAyahKey(key);

    const tryNext = () => {
      if (ayahAudioRef.current !== audio) return;
      idx += 1;
      if (idx < candidates.length) {
        audio.src = candidates[idx];
        audio.play().catch(tryNext);
      } else {
        destroyAudioElement(audio);
        ayahAudioRef.current = null;
        setPlayingAyahKey(null);
        setAyahAudioNote(`تعذر تشغيل هذه الآية بصوت ${selectedReciter.name} حالياً.`);
      }
    };

    audio.onended = () => {
      if (ayahAudioRef.current === audio) {
        destroyAudioElement(audio);
        ayahAudioRef.current = null;
        setPlayingAyahKey(null);
      }
    };
    audio.onerror = tryNext;
    audio.play().catch(tryNext);
  };

  const handleShareAyah = async (surah: QuranSurah, ayah: QuranAyah) => {
    const key = `${surah.number}:${ayah.numberInSurah}`;
    const cleanText = formatAyahDisplayText(surah.number, ayah.numberInSurah, ayah.text);
    const text = `﴿${cleanText}﴾\n[${surah.name} — الآية ${toArabicIndic(ayah.numberInSurah)} · صفحة ${toArabicIndic(ayah.page)}]\n— تطبيق السكينة\n${OFFICIAL_APP_URL}`;
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // fallback
      }
    }
    await navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Horizontal swipe gesture in single-page Mushaf mode (RTL page flip) with live tactile follow
  const handleTouchStart = (e: React.TouchEvent) => {
    if (readingMode !== 'page' || e.touches.length !== 1) return;
    dragX.stop();
    swipeStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      locked: null,
    };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (readingMode !== 'page' || !swipeStartRef.current || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - swipeStartRef.current.x;
    const dy = e.touches[0].clientY - swipeStartRef.current.y;

    if (swipeStartRef.current.locked === null) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        swipeStartRef.current.locked = 'v';
        return;
      }
      if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.25) {
        swipeStartRef.current.locked = 'h';
      } else {
        return;
      }
    }

    if (swipeStartRef.current.locked !== 'h' || shouldReduceMotion) return;

    const atBoundary =
      (dx > 0 && currentPage >= totalPages) || (dx < 0 && currentPage <= 1);
    const damped = atBoundary
      ? Math.max(-18, Math.min(18, dx * 0.14))
      : Math.max(-72, Math.min(72, dx * 0.42));
    dragX.set(damped);
  };

  const resetSwipeDrag = () => {
    animate(dragX, 0, {
      duration: shouldReduceMotion ? 0.05 : 0.24,
      ease: [0.16, 1, 0.3, 1],
    });
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (readingMode !== 'page' || !swipeStartRef.current || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartRef.current.x;
    const dy = e.changedTouches[0].clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;
    resetSwipeDrag();

    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
    if (dx > 0 && currentPage < totalPages) {
      goToPage(currentPage + 1);
    } else if (dx < 0 && currentPage > 1) {
      goToPage(currentPage - 1);
    }
  };

  const handleTouchCancel = () => {
    swipeStartRef.current = null;
    resetSwipeDrag();
  };

  const pageTurnVariants: Variants = useMemo(
    () =>
      shouldReduceMotion
        ? {
            enter: { opacity: 0 },
            center: { opacity: 1, transition: { duration: 0.14 } },
            exit: { opacity: 0, transition: { duration: 0.1 } },
          }
        : {
            enter: (dir: number) => ({
              opacity: 0,
              x: dir > 0 ? -42 : 42,
              scale: 0.988,
              rotateY: dir > 0 ? 4.5 : -4.5,
            }),
            center: {
              opacity: 1,
              x: 0,
              scale: 1,
              rotateY: 0,
              transition: {
                duration: 0.28,
                ease: [0.16, 1, 0.3, 1],
              },
            },
            exit: (dir: number) => ({
              opacity: 0,
              x: dir > 0 ? 42 : -42,
              scale: 0.985,
              rotateY: dir > 0 ? -4.5 : 4.5,
              transition: {
                duration: 0.2,
                ease: [0.22, 1, 0.36, 1],
              },
            }),
          },
    [shouldReduceMotion]
  );

  const pageSheenVariants: Variants = useMemo(
    () =>
      shouldReduceMotion
        ? {
            enter: { opacity: 0 },
            center: { opacity: 0 },
            exit: { opacity: 0 },
          }
        : {
            enter: { opacity: 0.65 },
            center: { opacity: 0, transition: { duration: 0.28, ease: 'easeOut' } },
            exit: { opacity: 0.55, transition: { duration: 0.18, ease: 'easeIn' } },
          },
    [shouldReduceMotion]
  );

  const outerFrameClass =
    paperTheme === 'oled'
      ? 'bg-[#000000] border-amber-400/25 text-[#F4EFE4]'
      : paperTheme === 'emerald'
        ? 'bg-[#06130F] border-[#D4AF37]/30 text-[#F2EDE0]'
        : paperTheme === 'sepia'
          ? 'bg-[#E5D4B3] border-[#B69156]/60 text-[#2E2213]'
          : 'bg-[#F4ECD7] border-[#C9A858]/65 text-[#1B1914]';

  const innerPageClass =
    paperTheme === 'oled'
      ? 'bg-[#050505] border-stone-800/80'
      : paperTheme === 'emerald'
        ? 'bg-[#081712] border-emerald-800/65'
        : paperTheme === 'sepia'
          ? 'bg-[#F4EAD2] border-[#C7A976]/75'
          : 'bg-[#FFFDF5] border-[#D8BE7A]/80';

  const surahHeaderClass =
    paperTheme === 'oled'
      ? 'border-amber-400/30 bg-[#0B0B0B]'
      : paperTheme === 'emerald'
        ? 'border-amber-400/35 bg-gradient-to-b from-[#0F2720] to-[#0A1D17]'
        : paperTheme === 'sepia'
          ? 'border-[#B69156]/70 bg-gradient-to-b from-[#EADBBA] via-[#EFE3C8] to-[#E2CEAA]'
          : 'border-[#C9A652]/70 bg-gradient-to-b from-[#FAF0D7] via-[#FDF7E8] to-[#F3E2BD]';

  const handlePageWhitespaceTap = (e: React.MouseEvent) => {
    const selection = window.getSelection?.()?.toString();
    if (selection && selection.trim().length > 0) return;
    if ((e.target as HTMLElement)?.closest('button, a, input, select')) return;
    setImmersiveMode((v) => !v);
  };

  const renderMushafPageInner = (page: MushafPageData) => {
    const isEvenPage = page.pageNumber % 2 === 0;
    return (
      <div
        onClick={handlePageWhitespaceTap}
        className={`rounded-xl sm:rounded-[22px] border px-3.5 py-4 sm:px-9 sm:py-7 flex flex-col justify-between min-h-[68dvh] sm:min-h-[76dvh] ${innerPageClass}`}
      >
        {/* Mushaf Running Page Header (Juz, Hizb & Surah Name) */}
        <div
          className={`flex items-center justify-between gap-3 pb-2.5 mb-4 border-b text-[11px] sm:text-xs font-semibold ${
            isDarkPaper
              ? 'border-amber-400/20 text-amber-200/85'
              : 'border-[#D8BE7A]/50 text-[#6B5423]'
          }`}
        >
          <span className={`tabular-nums ${isEvenPage ? 'order-2' : 'order-1'}`}>
            الجزء {ARABIC_JUZ_ORDINALS[page.juz] || toArabicIndic(page.juz)} · الحزب{' '}
            {toArabicIndic(page.hizb)}
          </span>
          <span
            className={`font-quran text-sm sm:text-base truncate leading-[1.6] ${
              isEvenPage ? 'order-1' : 'order-2'
            }`}
          >
            {page.surahNames.join(' · ')}
          </span>
        </div>

        {/* Page Segments (Surah Titles + Single Basmala + Flowing Verses) */}
        <div className="flex-1 space-y-5">
          {page.segments.map((seg) => (
            <div key={`${page.pageNumber}-${seg.surah.number}`} className="space-y-4">
              {seg.startsSurah && (
                <header
                  className={`relative rounded-xl border py-2.5 px-4 sm:py-3 sm:px-6 text-center space-y-0.5 ${surahHeaderClass}`}
                >
                  <span
                    aria-hidden="true"
                    className={`hidden sm:block absolute top-1.5 right-3 w-2 h-2 rotate-45 ${
                      isDarkPaper ? 'bg-amber-400/45' : 'bg-[#B88D32]/55'
                    }`}
                  />
                  <span
                    aria-hidden="true"
                    className={`hidden sm:block absolute top-1.5 left-3 w-2 h-2 rotate-45 ${
                      isDarkPaper ? 'bg-amber-400/45' : 'bg-[#B88D32]/55'
                    }`}
                  />
                  <h2
                    className={`font-quran text-2xl sm:text-3xl font-bold leading-snug ${
                      isDarkPaper ? 'text-amber-300' : 'text-[#064E3B]'
                    }`}
                  >
                    {seg.surah.name}
                  </h2>
                  <p
                    className={`text-[11px] sm:text-xs tabular-nums ${
                      isDarkPaper ? 'text-emerald-200/75' : 'text-[#6B5423]'
                    }`}
                  >
                    {seg.surah.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} ·{' '}
                    {toArabicIndic(seg.surah.ayahs.length)} آية
                  </p>
                </header>
              )}

              {seg.startsSurah && seg.surah.number !== 9 && seg.surah.number !== 1 && (
                <p
                  className={`font-quran text-center text-xl sm:text-2xl leading-relaxed ${
                    isDarkPaper ? 'text-amber-200' : 'text-[#064E3B]'
                  }`}
                >
                  بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ
                </p>
              )}

              <div
                className="font-quran text-right sm:text-justify leading-[2.3] sm:leading-[2.5]"
                style={{
                  fontSize: `clamp(20px, ${Math.max(20, fontSize - 2)}px, ${fontSize}px)`,
                }}
              >
                {seg.ayahs.map((ayah) => {
                  const isSelected =
                    selectedAyah?.surah.number === seg.surah.number &&
                    selectedAyah?.ayah.numberInSurah === ayah.numberInSurah;
                  const isHighlighted =
                    highlightedAyahKey === `${seg.surah.number}:${ayah.numberInSurah}`;
                  const isBookmarked = bookmarks.some(
                    (b) =>
                      b.surahNumber === seg.surah.number &&
                      b.ayahNumber === ayah.numberInSurah
                  );
                  const isLastRead =
                    profile.lastReadSurah === seg.surah.number &&
                    profile.lastReadAyah === ayah.numberInSurah;

                  const displayText = formatAyahDisplayText(
                    seg.surah.number,
                    ayah.numberInSurah,
                    ayah.text
                  );

                  return (
                    <React.Fragment key={ayah.number}>
                      <span
                        id={`ayah-${seg.surah.number}-${ayah.numberInSurah}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectAyah(seg.surah, ayah);
                        }}
                        className={`scroll-mt-36 cursor-pointer rounded-lg px-0.5 transition-colors ${
                          isHighlighted
                            ? isDarkPaper
                              ? 'bg-amber-400/30 text-amber-100 ring-1 ring-amber-300/60'
                              : 'bg-amber-200/85 text-emerald-950 ring-1 ring-amber-500/60'
                            : isSelected
                              ? isDarkPaper
                                ? 'bg-emerald-800/65 text-amber-100'
                                : 'bg-emerald-100/95 text-emerald-950'
                              : isLastRead
                                ? isDarkPaper
                                  ? 'bg-amber-400/15'
                                  : 'bg-amber-100/75'
                                : 'hover:bg-emerald-500/10'
                        }`}
                      >
                        {displayText}{' '}
                        {Boolean(ayah.sajda) && (
                          <span
                            title="موضع سجدة"
                            className={`inline-block mx-0.5 text-[0.75em] ${
                              isDarkPaper ? 'text-amber-300' : 'text-[#9A6B16]'
                            }`}
                          >
                            ۩
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center justify-center text-[0.72em] mx-1 tabular-nums ${
                            isBookmarked
                              ? 'text-amber-500 font-bold'
                              : isDarkPaper
                                ? 'text-amber-300/90'
                                : 'text-[#065F46]'
                          }`}
                        >
                          ﴿{toArabicIndic(ayah.numberInSurah)}﴾
                        </span>
                      </span>{' '}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Authentic Mushaf Bottom Page Number Footer */}
        <footer
          className={`mt-6 pt-3 border-t flex items-center justify-center gap-3 ${
            isDarkPaper ? 'border-amber-400/20' : 'border-[#D8BE7A]/50'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-px flex-1 max-w-[72px] ${
              isDarkPaper ? 'bg-amber-400/30' : 'bg-[#C9A652]/60'
            }`}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFihrisTab('juz');
              setShowFihris(true);
            }}
            title="الانتقال إلى صفحة أخرى"
            className={`inline-flex items-center gap-2 px-4 py-1 rounded-xl border text-xs sm:text-sm font-bold tabular-nums cursor-pointer transition-transform active:scale-95 ${
              isDarkPaper
                ? 'border-amber-400/40 bg-[#0D211B] text-amber-300'
                : 'border-[#C9A652]/70 bg-[#FAF2DF] text-[#064E3B]'
            }`}
          >
            <span className="text-[11px] opacity-75 font-sans">
              صفحة
            </span>
            <span className="font-quran text-base sm:text-lg leading-none">
              {toArabicIndic(page.pageNumber)}
            </span>
          </button>
          <span
            aria-hidden="true"
            className={`h-px flex-1 max-w-[72px] ${
              isDarkPaper ? 'bg-amber-400/30' : 'bg-[#C9A652]/60'
            }`}
          />
        </footer>
      </div>
    );
  };

  if (quranSurahs.length === 0) {
    return (
      <div className="surface-card p-8 text-center space-y-4 max-w-xl mx-auto">
        <BookOpen className="w-12 h-12 mx-auto text-emerald-700 dark:text-amber-300" />
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          جاري تهيئة المصحف الشريف بالرسم العثماني (١١٤ سورة)
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 tabular-nums">
          يتم حفظ المصحف كاملاً على جهازك للعمل دون إنترنت. التقدم: {toArabicIndic(quranDownloadProgress)}%
        </p>
        {quranError && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-2.5 max-w-md mx-auto">
            {quranError}
          </p>
        )}
        <div className="max-w-md mx-auto h-2.5 rounded-full bg-stone-100 dark:bg-emerald-950 overflow-hidden">
          <div
            className="h-full bg-emerald-700 dark:bg-amber-400 transition-all"
            style={{ width: `${quranDownloadProgress}%` }}
          />
        </div>
        {!quranLoading && (
          <button
            type="button"
            onClick={downloadFullQuran}
            className="btn-primary px-6 py-2.5"
          >
            {quranError ? 'إعادة المحاولة الآن' : 'تنزيل المصحف الآن'}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      {/* Sticky Top Mushaf Command Strip + Progress Bar (Always visible while scrolling) */}
      {!immersiveMode && (
        <div className="sticky top-[calc(3rem+env(safe-area-inset-top))] lg:top-[calc(3.5rem+env(safe-area-inset-top))] [[data-fullscreen=true]_&]:top-0 [[data-fullscreen=true]_&]:pt-[max(0.5rem,env(safe-area-inset-top))] [[data-fullscreen=true]_&]:pl-16 z-20 -mx-3 sm:-mx-6 lg:-mx-8 px-3 sm:px-6 lg:px-8 pt-1.5 pb-1.5 bg-[#F6F4EE]/95 dark:bg-[#050E0B]/95 backdrop-blur-md border-b border-stone-200/75 dark:border-emerald-900/45 shadow-[0_6px_18px_-14px_rgba(6,78,59,0.28)]">
          <div className="max-w-3xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 px-0.5 sm:px-1">
              {/* Surah & Page Index Trigger -> Opens Fihris Bottom Sheet */}
              <button
                type="button"
                onClick={() => {
                  setFihrisTab('surahs');
                  setShowFihris(true);
                }}
                aria-label="فهرس السور والأجزاء والصفحات"
                className="group min-w-0 flex-1 flex items-center gap-2 rounded-2xl bg-white/95 dark:bg-[#0B1914]/95 border border-stone-200/90 dark:border-emerald-900/60 px-3 py-1.5 min-h-[42px] shadow-[0_2px_10px_-4px_rgba(6,78,59,0.1)] hover:border-emerald-700/45 dark:hover:border-amber-400/45 active:scale-[0.985] transition-all cursor-pointer"
              >
                <div className="min-w-0 text-right">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="font-quran text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200 truncate leading-[1.45]">
                      {activeHeaderSurahLabel}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0 transition-transform group-hover:translate-y-0.5" />
                  </div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums truncate leading-tight">
                    ج {toArabicIndic(activeJuz)} · ص {toArabicIndic(currentPage)} / {toArabicIndic(totalPages)}
                  </p>
                </div>
              </button>

              {/* Clear Mobile-Friendly Actions */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSearchModal(true)}
                  aria-label="البحث في القرآن الكريم"
                  title="البحث في القرآن الكريم"
                  className="h-10 px-2.5 rounded-2xl border border-emerald-700/25 dark:border-amber-400/35 bg-emerald-50/90 dark:bg-emerald-950/60 text-emerald-900 dark:text-amber-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/60 flex items-center gap-1 transition-colors cursor-pointer shrink-0 text-xs font-bold"
                >
                  <Search className="w-4 h-4 shrink-0" />
                  <span>بحث</span>
                </button>

                <button
                  type="button"
                  disabled={!canPlayActiveSurah}
                  onClick={() => {
                    if (isActiveSurahPlaying) {
                      togglePlayPause();
                    } else {
                      void playSurahAudio(selectedReciter, activeSurahNumber, activeSurahName);
                    }
                  }}
                  aria-label={isActiveSurahPlaying ? 'إيقاف تلاوة السورة' : `تشغيل ${activeSurahName}`}
                  title={
                    canPlayActiveSurah
                      ? `${isActiveSurahPlaying ? 'إيقاف' : 'استماع'} بصوت ${selectedReciter.name}`
                      : `السورة غير متوفرة بصوت ${selectedReciter.name}`
                  }
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center transition-all cursor-pointer shrink-0 disabled:opacity-45 ${
                    isActiveSurahPlaying
                      ? 'border-amber-400/80 bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] shadow-sm'
                      : 'border-stone-200/90 dark:border-emerald-900/60 bg-white/95 dark:bg-[#0B1914]/95 text-emerald-800 dark:text-amber-300 hover:bg-stone-50 dark:hover:bg-[#10241D]'
                  }`}
                >
                  {isActiveSurahPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFihrisTab('bookmarks');
                    setShowFihris(true);
                  }}
                  aria-label="العلامات المرجعية"
                  title="العلامات المرجعية"
                  className="relative w-10 h-10 rounded-2xl border border-stone-200/90 dark:border-emerald-900/60 bg-white/95 dark:bg-[#0B1914]/95 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-[#10241D] hidden sm:flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Bookmark className="w-4 h-4" />
                  {bookmarks.length > 0 && (
                    <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-700 dark:bg-amber-400 text-white dark:text-emerald-950 text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {toArabicIndic(bookmarks.length)}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setImmersiveMode(true)}
                  aria-label="إخفاء الأشرطة لتوسيع مساحة القراءة"
                  title="إخفاء الأشرطة للقراءة الغامرة"
                  className="w-10 h-10 rounded-2xl border border-stone-200/90 dark:border-emerald-900/60 bg-white/95 dark:bg-[#0B1914]/95 text-stone-700 dark:text-stone-200 hover:bg-stone-50 dark:hover:bg-[#10241D] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <Eye className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowSettingsSheet(true)}
                  aria-label="إعدادات القراءة والمظهر"
                  title="إعدادات القراءة والمظهر"
                  className="w-10 h-10 rounded-2xl border border-stone-200/90 dark:border-emerald-900/60 bg-white/95 dark:bg-[#0B1914]/95 text-stone-700 dark:text-amber-300 hover:bg-stone-50 dark:hover:bg-[#10241D] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Subtle Reading Progress Bar (shows completion across 604 pages) */}
            <div className="px-0.5">
              <div className="h-1 w-full rounded-full bg-stone-200/80 dark:bg-emerald-950 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-l from-[#09644C] to-[#C89E3B] dark:from-[#EBD082] dark:to-[#09644C] transition-all duration-300"
                  style={{ width: `${Math.min(100, Math.round((currentPage / totalPages) * 100))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Floating Subtle Restore Controls Pill when in Immersive Mode */}
      {immersiveMode && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-5 left-1/2 -translate-x-1/2 z-30">
          <button
            type="button"
            onClick={() => setImmersiveMode(false)}
            className="inline-flex items-center gap-2 rounded-full border border-amber-400/50 bg-[#05291E]/90 text-amber-200 backdrop-blur-md px-4 py-2 text-xs font-semibold shadow-xl cursor-pointer active:scale-95 transition-transform whitespace-nowrap max-w-[92vw]"
          >
            <EyeOff className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {activeSurahName} · ص {toArabicIndic(currentPage)} · إظهار الأدوات
            </span>
          </button>
        </div>
      )}

      {/* Automatic Upward Progressive Scroll Sentinel */}
      {readingMode === 'scroll' && scrollStartPage > 1 && (
        <div ref={topSentinelRef} className="flex justify-center py-1">
          <button
            type="button"
            onClick={prependPreviousPages}
            className="btn-secondary min-h-[38px] px-4 py-1.5 text-xs"
          >
            تحميل الصفحات السابقة تلقائياً
          </button>
        </div>
      )}

      {/* Authentic Framed Mushaf Pages */}
      {readingMode === 'page' ? (
        <div
          className="relative max-w-3xl mx-auto overflow-x-clip py-1 [perspective:1400px] touch-pan-y"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
        >
          <motion.div
            style={shouldReduceMotion ? undefined : { x: dragX, rotateY: dragRotateY }}
            className="relative"
          >
            <AnimatePresence mode="popLayout" initial={false} custom={pageDirection}>
              {renderedPages[0] && (
                <motion.section
                  key={renderedPages[0].pageNumber}
                  custom={pageDirection}
                  variants={pageTurnVariants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  data-mushaf-page={renderedPages[0].pageNumber}
                  aria-label={`صفحة ${toArabicIndic(renderedPages[0].pageNumber)} من المصحف الشريف`}
                  className={`relative w-full origin-center rounded-2xl sm:rounded-[28px] p-1 sm:p-2 transition-colors shadow-[0_12px_40px_-16px_rgba(6,78,59,0.18)] ${outerFrameClass}`}
                >
                  {/* Subtle page-turn spine light sheen */}
                  <motion.div
                    aria-hidden="true"
                    variants={pageSheenVariants}
                    className={`pointer-events-none absolute inset-0 z-10 rounded-2xl sm:rounded-[28px] ${
                      isDarkPaper
                        ? 'bg-gradient-to-l from-amber-300/12 via-transparent to-emerald-300/8'
                        : 'bg-gradient-to-l from-amber-900/10 via-transparent to-amber-700/6'
                    }`}
                  />
                  {renderMushafPageInner(renderedPages[0])}
                </motion.section>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-7 max-w-3xl mx-auto touch-pan-y">
          {renderedPages.map((page) => (
            <section
              key={page.pageNumber}
              data-mushaf-page={page.pageNumber}
              aria-label={`صفحة ${toArabicIndic(page.pageNumber)} من المصحف الشريف`}
              className={`relative rounded-2xl sm:rounded-[28px] p-1 sm:p-2 transition-colors shadow-[0_12px_40px_-16px_rgba(6,78,59,0.18)] ${outerFrameClass}`}
            >
              {renderMushafPageInner(page)}
            </section>
          ))}
        </div>
      )}

      {/* Bottom Flexible Page Scrubber & Turn Controls (Hidden in Immersive Mode) */}
      {!immersiveMode &&
        (readingMode === 'page' ? (
          <div className="max-w-3xl mx-auto space-y-2.5 pt-1">
            {/* Tactile RTL Page Scrubber (1 - 604) */}
            <div className="rounded-2xl border border-stone-200/80 dark:border-emerald-900/50 bg-white/90 dark:bg-[#0B1914]/90 px-3.5 py-2.5 flex items-center gap-3">
              <span className="text-xs font-bold text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                ١
              </span>
              <input
                type="range"
                min={1}
                max={totalPages}
                dir="rtl"
                value={currentPage}
                aria-label="التمرير السريع لصفحات المصحف"
                onChange={(e) => goToPage(Number(e.target.value))}
                className="flex-1 accent-emerald-700 dark:accent-amber-400 cursor-pointer h-2"
              />
              <span className="text-xs font-bold text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                {toArabicIndic(totalPages)}
              </span>
              <span className="text-xs font-bold text-emerald-900 dark:text-amber-300 tabular-nums shrink-0 border-r border-stone-200 dark:border-emerald-800/70 pr-2.5">
                ص {toArabicIndic(currentPage)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => goToPage(currentPage - 1)}
                className="btn-secondary min-h-[48px] py-2.5 px-4 text-xs sm:text-sm justify-center whitespace-nowrap"
              >
                <ChevronRight className="w-4 h-4 shrink-0" />
                <span>الصفحة السابقة</span>
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => goToPage(currentPage + 1)}
                className="btn-primary min-h-[48px] py-2.5 px-4 text-xs sm:text-sm justify-center whitespace-nowrap"
              >
                <span>الصفحة التالية</span>
                <ChevronLeft className="w-4 h-4 shrink-0" />
              </button>
            </div>
            <p className="text-center text-[11px] text-stone-500 dark:text-stone-400 sm:hidden">
              اسحب يميناً ويساراً للتنقل · المس أي مساحة فارغة للتركيز · المس آية للتفسير
            </p>
          </div>
        ) : (
          <div
            ref={bottomSentinelRef}
            className="py-5 text-center text-xs text-stone-500 dark:text-stone-400"
          >
            {scrollStartPage + scrollVisiblePages - 1 < totalPages
              ? 'استمر بالتمرير للأسفل لتحميل الصفحات التالية تلقائياً...'
              : 'ختام المصحف الشريف — صدق الله العظيم'}
          </div>
        ))}

      {/* =================================================================
          MODAL 1: FIHRIS BOTTOM SHEET (Swipeable on Mobile)
         ================================================================= */}
      <BottomSheet
        open={showFihris}
        onClose={() => setShowFihris(false)}
        title="فهرس المصحف الشريف"
        backLayerId="quran-fihris"
        headerExtra={
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-[#07110E]">
            <button
              type="button"
              onClick={() => setFihrisTab('surahs')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                fihrisTab === 'surahs'
                  ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              السور (١١٤)
            </button>
            <button
              type="button"
              onClick={() => setFihrisTab('juz')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                fihrisTab === 'juz'
                  ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              الأجزاء والصفحة
            </button>
            <button
              type="button"
              onClick={() => setFihrisTab('bookmarks')}
              className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                fihrisTab === 'bookmarks'
                  ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              العلامات ({toArabicIndic(bookmarks.length)})
            </button>
          </div>
        }
      >
        <div className="p-4 sm:p-5 space-y-3">
          {fihrisTab === 'surahs' && (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={surahFilter}
                  onChange={(e) => setSurahFilter(e.target.value)}
                  placeholder="تصفية باسم السورة أو رقمها..."
                  className="w-full min-h-[44px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-white dark:bg-[#07110E] pr-10 pl-3 text-sm text-stone-900 dark:text-stone-100"
                />
              </div>

              <div className="divide-y divide-stone-100 dark:divide-emerald-900/40">
                {filteredSurahs.map((s) => {
                  const firstPage = surahFirstPageMap.get(s.number) ?? 1;
                  const isActive = s.number === activeSurahNumber;
                  return (
                    <button
                      key={s.number}
                      type="button"
                      onClick={() => {
                        goToPage(firstPage);
                        setShowFihris(false);
                      }}
                      className={`w-full min-h-[56px] px-3 py-2.5 flex items-center justify-between gap-3 text-right transition-colors cursor-pointer rounded-xl ${
                        isActive
                          ? 'bg-emerald-50/90 dark:bg-emerald-900/40'
                          : 'hover:bg-stone-50 dark:hover:bg-[#10231C]'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center text-xs font-bold tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-emerald-800 dark:bg-amber-400 text-white dark:text-emerald-950'
                              : 'bg-stone-100 dark:bg-emerald-950/70 text-emerald-900 dark:text-amber-300'
                          }`}
                        >
                          {toArabicIndic(s.number)}
                        </span>
                        <div className="min-w-0">
                          <p className="font-quran text-lg font-bold text-emerald-950 dark:text-amber-200 truncate leading-snug">
                            {s.name}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                            {s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} ·{' '}
                            {toArabicIndic(s.ayahs.length)} آية
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-emerald-800 dark:text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                        ص {toArabicIndic(firstPage)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {fihrisTab === 'juz' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = parseArabicPageNumber(pageInput);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    goToPage(parsed);
                    setShowFihris(false);
                  }
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  inputMode="numeric"
                  dir="rtl"
                  value={pageInput}
                  onChange={(e) => setPageInput(normalizeArabicPageDigits(e.target.value))}
                  aria-label="رقم الصفحة"
                  placeholder={`رقم الصفحة (١ - ${toArabicIndic(totalPages)})`}
                  className="flex-1 min-h-[46px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-white dark:bg-[#07110E] px-3.5 text-sm tabular-nums text-center text-stone-900 dark:text-stone-100"
                />
                <button
                  type="submit"
                  className="btn-primary min-h-[46px] px-5 text-xs sm:text-sm whitespace-nowrap shrink-0"
                >
                  انتقال للصفحة
                </button>
              </form>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => {
                  const pNum = juzFirstPageMap.get(j) ?? 1;
                  const isActive = j === activeJuz;
                  return (
                    <button
                      key={j}
                      type="button"
                      onClick={() => {
                        goToPage(pNum);
                        setShowFihris(false);
                      }}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-right transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isActive
                          ? 'border-emerald-700 bg-emerald-50/90 dark:bg-emerald-900/45 dark:border-amber-400'
                          : 'border-stone-200 dark:border-emerald-900/50 bg-white dark:bg-[#07110E] hover:bg-stone-50 dark:hover:bg-[#10231C]'
                      }`}
                    >
                      <span className="text-xs font-bold text-emerald-950 dark:text-amber-200 truncate">
                        الجزء {ARABIC_JUZ_ORDINALS[j] || toArabicIndic(j)}
                      </span>
                      <span className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                        ص {toArabicIndic(pNum)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {fihrisTab === 'bookmarks' && (
            <div className="space-y-2">
              {bookmarks.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-stone-500 dark:text-stone-400">
                  <Bookmark className="w-8 h-8 mx-auto opacity-45" />
                  <p className="text-sm font-medium">لا توجد علامات مرجعية محفوظة</p>
                  <p className="text-xs">اضغط على أي آية داخل المصحف لحفظ موضعك والعودة إليه سريعاً.</p>
                </div>
              ) : (
                bookmarks.map((bm) => (
                  <div
                    key={bm.id}
                    className="flex items-center justify-between gap-2 p-3 rounded-xl border border-stone-200/80 dark:border-emerald-900/50 bg-white dark:bg-[#07110E]"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        const s = quranSurahs.find((x) => x.number === bm.surahNumber);
                        const a = s?.ayahs.find((x) => x.numberInSurah === bm.ayahNumber);
                        if (a) goToPage(a.page);
                        setShowFihris(false);
                        window.setTimeout(() => {
                          document
                            .getElementById(`ayah-${bm.surahNumber}-${bm.ayahNumber}`)
                            ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }, 280);
                      }}
                      className="text-right flex-1 min-w-0 cursor-pointer"
                    >
                      <p className="text-xs font-bold text-emerald-800 dark:text-amber-300">
                        {bm.surahName} · آية {toArabicIndic(bm.ayahNumber)}
                      </p>
                      <p className="font-quran text-base text-stone-700 dark:text-stone-200 truncate">
                        {formatAyahDisplayText(bm.surahNumber, bm.ayahNumber, bm.ayahText)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeBookmark(bm.id)}
                      aria-label="حذف العلامة"
                      className="w-10 h-10 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* =================================================================
          MODAL 2: DEDICATED QURAN SEARCH BOTTOM SHEET
         ================================================================= */}
      <BottomSheet
        open={showSearchModal}
        onClose={() => setShowSearchModal(false)}
        title="البحث في القرآن الكريم"
        subtitle="ابحث باسم السورة، رقم الصفحة، مثال: 2:153، أو بكلمات الآية بدون تشكيل"
        backLayerId="quran-search"
        headerExtra={
          <div className="relative">
            <Search className="w-4 h-4 text-emerald-700 dark:text-amber-300 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="مثال: إن الله مع الصابرين، البقرة 153، ص 50"
              className="w-full min-h-[46px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#07110E] pr-10 pl-10 text-sm text-stone-900 dark:text-stone-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-400 hover:text-stone-700 absolute left-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        }
      >
        <div className="p-4 sm:p-5 space-y-4">
          {searchQuery.trim().length < 1 ? (
            <p className="text-xs sm:text-sm text-center text-stone-500 dark:text-stone-400 py-8 leading-relaxed">
              اكتب كلمات من أي آية بدون تشكيل (مثل: إن الله مع الصابرين)، أو اسم السورة، أو رقم الصفحة (١ إلى ٦٠٤)، أو السورة والآية (مثل: البقرة 153 أو 2:153).
            </p>
          ) : !pageSearchTarget &&
            !directAyahJump &&
            surahSearchMatches.length === 0 &&
            searchResults.length === 0 ? (
            <p className="text-xs sm:text-sm text-center text-stone-500 dark:text-stone-400 py-8">
              لا توجد نتائج مطابقة لعبارة «{searchQuery}».
            </p>
          ) : (
            <>
              {(pageSearchTarget || directAyahJump) && (
                <div className="space-y-2">
                  {pageSearchTarget && (
                    <button
                      type="button"
                      onClick={() => {
                        goToPage(pageSearchTarget);
                        setShowSearchModal(false);
                      }}
                      className="w-full min-h-[52px] px-4 py-3 rounded-2xl border border-emerald-700/30 dark:border-amber-400/35 bg-emerald-50/80 dark:bg-emerald-950/50 flex items-center justify-between gap-3 text-right hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                    >
                      <div>
                        <p className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                          الانتقال إلى الصفحة {toArabicIndic(pageSearchTarget)}
                        </p>
                        <p className="text-[11px] text-stone-600 dark:text-stone-400">
                          فتح الصفحة مباشرة داخل المصحف
                        </p>
                      </div>
                      <span className="text-xs font-bold text-emerald-800 dark:text-amber-300 tabular-nums shrink-0">
                        ص {toArabicIndic(pageSearchTarget)}
                      </span>
                    </button>
                  )}

                  {directAyahJump && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSearchModal(false);
                        jumpToAyah(directAyahJump.surah, directAyahJump.ayah);
                      }}
                      className="w-full text-right px-4 py-3 rounded-2xl border border-amber-400/50 bg-amber-50/60 dark:bg-amber-950/30 hover:bg-amber-100/60 dark:hover:bg-amber-900/35 transition-colors cursor-pointer space-y-1"
                    >
                      <p className="text-xs font-bold text-emerald-900 dark:text-amber-200 tabular-nums">
                        انتقال مباشر: {directAyahJump.surah.name} · الآية{' '}
                        {toArabicIndic(directAyahJump.ayah.numberInSurah)} · صفحة{' '}
                        {toArabicIndic(directAyahJump.ayah.page)}
                      </p>
                      <p className="font-quran text-lg text-stone-900 dark:text-stone-100 leading-relaxed line-clamp-2">
                        {formatAyahDisplayText(
                          directAyahJump.surah.number,
                          directAyahJump.ayah.numberInSurah,
                          directAyahJump.ayah.text
                        )}
                      </p>
                    </button>
                  )}
                </div>
              )}
              {surahSearchMatches.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-stone-500 dark:text-stone-400">
                    السور المطابقة ({toArabicIndic(surahSearchMatches.length)})
                  </p>
                  <div className="divide-y divide-stone-100 dark:divide-emerald-900/40 rounded-2xl border border-stone-200/70 dark:border-emerald-900/50 bg-stone-50/50 dark:bg-[#07110E] overflow-hidden">
                    {surahSearchMatches.map((s) => {
                      const firstPage = surahFirstPageMap.get(s.number) ?? 1;
                      return (
                        <button
                          key={s.number}
                          type="button"
                          onClick={() => {
                            goToPage(firstPage);
                            setShowSearchModal(false);
                          }}
                          className="w-full min-h-[52px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-emerald-50/70 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-8 h-8 rounded-lg bg-emerald-800 dark:bg-amber-400 text-white dark:text-emerald-950 text-xs font-bold flex items-center justify-center tabular-nums shrink-0">
                              {toArabicIndic(s.number)}
                            </span>
                            <div className="min-w-0">
                              <p className="font-quran text-lg font-bold text-emerald-950 dark:text-amber-200 truncate leading-snug">
                                {s.name}
                              </p>
                              <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                                {s.revelationType === 'Meccan' ? 'مكية' : 'مدنية'} ·{' '}
                                {toArabicIndic(s.ayahs.length)} آية
                              </p>
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-emerald-800 dark:text-amber-300 tabular-nums whitespace-nowrap shrink-0">
                            ص {toArabicIndic(firstPage)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {searchResults.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-bold text-stone-500 dark:text-stone-400 tabular-nums">
                    الآيات المطابقة ({toArabicIndic(searchResults.length)}
                    {searchResults.length === 60 ? '+' : ''})
                  </p>
                  <div className="divide-y divide-stone-100 dark:divide-emerald-900/40">
                    {searchResults.map(({ surah, ayah }) => (
                      <button
                        key={`${surah.number}:${ayah.numberInSurah}`}
                        type="button"
                        onClick={() => {
                          setShowSearchModal(false);
                          jumpToAyah(surah, ayah);
                        }}
                        className="w-full text-right py-3 px-2 rounded-xl hover:bg-emerald-50/70 dark:hover:bg-emerald-950/50 transition-colors cursor-pointer space-y-1"
                      >
                        <p className="text-xs font-semibold text-emerald-800 dark:text-amber-300 tabular-nums">
                          {surah.name} · الآية {toArabicIndic(ayah.numberInSurah)} · صفحة{' '}
                          {toArabicIndic(ayah.page)}
                        </p>
                        <p className="font-quran text-lg text-stone-900 dark:text-stone-100 leading-relaxed">
                          {formatAyahDisplayText(surah.number, ayah.numberInSurah, ayah.text)}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </BottomSheet>

      {/* =================================================================
          MODAL 3: CLEAN READING, 3 PAPER THEMES & RECITER SETTINGS SHEET
         ================================================================= */}
      <BottomSheet
        open={showSettingsSheet}
        onClose={() => setShowSettingsSheet(false)}
        title="إعدادات المصحف والتلاوة"
        maxWidthClass="sm:max-w-lg"
        backLayerId="quran-settings"
      >
        <div className="p-4 sm:p-6 space-y-5">
          {/* Reading Mode */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-700 dark:text-stone-300">
              نظام التصفح
            </p>
            <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-stone-100 dark:bg-[#07110E]">
              <button
                type="button"
                onClick={() => {
                  setScrollStartPage(currentPage);
                  setScrollVisiblePages(4);
                  changeReadingMode('scroll');
                }}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  readingMode === 'scroll'
                    ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                تمرير عمودي مستمر
              </button>
              <button
                type="button"
                onClick={() => changeReadingMode('page')}
                className={`min-h-[42px] rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  readingMode === 'page'
                    ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                صفحة بصفحة (بالسحب)
              </button>
            </div>
          </div>

          {/* 4 Paper Surface Themes (Medina Warm / Sepia / Night Emerald / Pure OLED) */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-stone-700 dark:text-stone-300">
              ألوان القراءة وورق المصحف
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => selectPaperTheme('warm')}
                className={`min-h-[54px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                  paperTheme === 'warm'
                    ? 'border-amber-500 bg-[#FAF2DF] text-[#064E3B] shadow-xs'
                    : 'border-stone-200 dark:border-emerald-900 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Sun className="w-4 h-4 shrink-0" />
                <span>ورق المدينة</span>
              </button>
              <button
                type="button"
                onClick={() => selectPaperTheme('sepia')}
                className={`min-h-[54px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                  paperTheme === 'sepia'
                    ? 'border-[#9F7A3F] bg-[#EFE3C8] text-[#2E2213] shadow-xs'
                    : 'border-stone-200 dark:border-emerald-900 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Sun className="w-4 h-4 shrink-0 opacity-75" />
                <span>سببيا دافئ</span>
              </button>
              <button
                type="button"
                onClick={() => selectPaperTheme('emerald')}
                className={`min-h-[54px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                  paperTheme === 'emerald'
                    ? 'border-amber-400 bg-[#081712] text-amber-200 shadow-xs'
                    : 'border-stone-200 dark:border-emerald-900 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0" />
                <span>زمردي ليلي</span>
              </button>
              <button
                type="button"
                onClick={() => selectPaperTheme('oled')}
                className={`min-h-[54px] px-2 py-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                  paperTheme === 'oled'
                    ? 'border-amber-400 bg-black text-amber-200 shadow-xs'
                    : 'border-stone-200 dark:border-emerald-900 text-stone-600 dark:text-stone-300'
                }`}
              >
                <Moon className="w-4 h-4 shrink-0 fill-current" />
                <span>أسود OLED</span>
              </button>
            </div>
          </div>

          {/* Offline Readiness Status */}
          <div className="rounded-xl border border-emerald-700/20 dark:border-emerald-800/50 bg-emerald-50/60 dark:bg-emerald-950/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <span className="text-emerald-950 dark:text-emerald-100 font-medium">
              {quranOfflineBytes > 0
                ? `المصحف محفوظ للقراءة دون إنترنت (${toArabicIndic(114)} سورة · ${(quranOfflineBytes / (1024 * 1024)).toFixed(1)} MB)`
                : 'المصحف متاح للتخزين المحلي على الجهاز'}
            </span>
            {quranOfflineBytes === 0 && !quranLoading && (
              <button
                type="button"
                onClick={() => void downloadFullQuran()}
                className="text-emerald-800 dark:text-amber-300 font-bold underline cursor-pointer shrink-0"
              >
                حفظ الآن
              </button>
            )}
          </div>

          {/* Font Size Control */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-stone-300">
              <span>حجم الخط العثماني</span>
              <span className="tabular-nums text-emerald-800 dark:text-amber-300">
                {toArabicIndic(fontSize)} px
              </span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => updateProfile({ quranFontSize: Math.max(18, fontSize - 2) })}
                aria-label="تصغير الخط"
                className="btn-secondary w-11 h-11 p-0 shrink-0"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={18}
                max={48}
                step={2}
                value={fontSize}
                aria-label="تغيير حجم الخط"
                onChange={(e) => updateProfile({ quranFontSize: Number(e.target.value) })}
                className="flex-1 accent-emerald-700 dark:accent-amber-400 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => updateProfile({ quranFontSize: Math.min(48, fontSize + 2) })}
                aria-label="تكبير الخط"
                className="btn-secondary w-11 h-11 p-0 shrink-0"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Preferred Reciter Selector */}
          <div className="space-y-2 pt-3 border-t border-stone-200/80 dark:border-emerald-900/50">
            <label className="flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-stone-300">
              <Mic className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
              <span>القارئ المفضل للمصحف</span>
            </label>
            <div className="flex items-center gap-2">
              <select
                aria-label="اختيار القارئ"
                value={selectedReciter.id}
                onChange={(e) => setSelectedReciterById(e.target.value)}
                className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-white dark:bg-[#07110E] px-3 text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100"
              >
                {RECITERS.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!canPlayActiveSurah}
                onClick={() => {
                  if (isActiveSurahPlaying) {
                    togglePlayPause();
                  } else {
                    void playSurahAudio(selectedReciter, activeSurahNumber, activeSurahName);
                  }
                }}
                className={`${
                  isActiveSurahPlaying ? 'btn-gold' : 'btn-primary'
                } min-h-[44px] px-4 text-xs whitespace-nowrap shrink-0`}
              >
                {isActiveSurahPlaying ? 'إيقاف' : 'تشغيل السورة'}
              </button>
            </div>
          </div>

          {/* Waqf Marks Legend */}
          <div className="pt-3 border-t border-stone-200/80 dark:border-emerald-900/50 space-y-2">
            <button
              type="button"
              onClick={() => setShowWaqfLegend((w) => !w)}
              className="w-full min-h-[40px] flex items-center justify-between text-xs font-bold text-emerald-900 dark:text-amber-200 cursor-pointer"
            >
              <span className="flex items-center gap-1.5">
                <Info className="w-4 h-4 shrink-0" />
                <span>دليل علامات الوقف في المصحف</span>
              </span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showWaqfLegend ? 'rotate-180' : ''}`}
              />
            </button>
            {showWaqfLegend && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
                {WAQF_MARKS.map((w) => (
                  <div
                    key={w.sign}
                    className="flex items-center gap-2.5 text-stone-700 dark:text-stone-300"
                  >
                    <span className="font-quran text-base font-bold text-emerald-800 dark:text-amber-300 w-7 text-center shrink-0">
                      {w.sign}
                    </span>
                    <span>{w.meaning}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* Selected Ayah Swipeable Bottom Sheet Bar & Inline Tafsir */}
      {selectedAyah && (
        <motion.div
          initial={shouldReduceMotion ? { opacity: 0 } : { y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          drag={shouldReduceMotion ? false : 'y'}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.04, bottom: 0.45 }}
          onDragEnd={(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
            if (info.offset.y > 70 || info.velocity.y > 380) {
              setSelectedAyah(null);
              setInlineTafsir(null);
              setAyahAudioNote(null);
            }
          }}
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 left-3 right-3 sm:left-4 sm:right-4 z-30 max-w-3xl mx-auto rounded-2xl sm:rounded-3xl border border-emerald-800/30 dark:border-amber-400/30 bg-white/95 dark:bg-[#0B1914]/95 backdrop-blur-md p-3.5 sm:p-4 shadow-2xl space-y-2.5 sm:space-y-3"
        >
          <div className="sm:hidden flex justify-center -mt-1">
            <span className="w-10 h-1 rounded-full bg-stone-300 dark:bg-emerald-800" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs sm:text-sm font-semibold text-emerald-900 dark:text-amber-300 truncate tabular-nums">
              {selectedAyah.surah.name} · الآية {toArabicIndic(selectedAyah.ayah.numberInSurah)} · صفحة{' '}
              {toArabicIndic(selectedAyah.ayah.page)}
            </div>
            <button
              type="button"
              onClick={() => {
                setSelectedAyah(null);
                setInlineTafsir(null);
                setAyahAudioNote(null);
              }}
              aria-label="إغلاق شريط الآية"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-900/40 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Mic className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0" />
            <select
              aria-label="قارئ الآية"
              value={selectedReciter.id}
              onChange={(e) => setSelectedReciterById(e.target.value)}
              className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-2.5 py-1 text-xs font-medium text-stone-800 dark:text-stone-100"
            >
              {RECITERS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.hasDedicatedAyahEdition === false ? ' (تلاوة سورة كاملة)' : ''}
                </option>
              ))}
            </select>
          </div>

          {ayahAudioNote && (
            <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/40 rounded-xl px-3 py-1.5">
              {ayahAudioNote}
            </p>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <button
                type="button"
                onClick={() => playSingleAyah(selectedAyah.surah, selectedAyah.ayah)}
                className="btn-primary flex-1 min-h-[44px] px-3 py-2 text-xs whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {playingAyahKey ===
                  `${selectedAyah.surah.number}:${selectedAyah.ayah.numberInSurah}`
                    ? 'إيقاف'
                    : selectedReciter.hasDedicatedAyahEdition === false
                      ? 'تلاوة السورة'
                      : 'استماع'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => loadInlineTafsir(selectedAyah.surah, selectedAyah.ayah)}
                className="btn-gold flex-1 min-h-[44px] px-3 py-2 text-xs whitespace-nowrap"
              >
                تفسير الآية
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(() => {
                const existingBm = bookmarks.find(
                  (b) =>
                    b.surahNumber === selectedAyah.surah.number &&
                    b.ayahNumber === selectedAyah.ayah.numberInSurah
                );
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (existingBm) {
                        removeBookmark(existingBm.id);
                      } else {
                        addBookmark(
                          selectedAyah.surah.number,
                          selectedAyah.surah.name,
                          selectedAyah.ayah.numberInSurah,
                          formatAyahDisplayText(
                            selectedAyah.surah.number,
                            selectedAyah.ayah.numberInSurah,
                            selectedAyah.ayah.text
                          )
                        );
                      }
                    }}
                    aria-label={existingBm ? 'إزالة العلامة' : 'حفظ علامة'}
                    title={existingBm ? 'محفوظة' : 'حفظ علامة'}
                    className="btn-secondary w-11 h-11 p-0 rounded-xl"
                  >
                    <Bookmark
                      className={`w-4 h-4 ${
                        existingBm ? 'fill-amber-500 text-amber-500' : ''
                      }`}
                    />
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => handleShareAyah(selectedAyah.surah, selectedAyah.ayah)}
                aria-label="نسخ أو مشاركة الآية"
                title={
                  copiedKey ===
                  `${selectedAyah.surah.number}:${selectedAyah.ayah.numberInSurah}`
                    ? 'تم النسخ'
                    : 'مشاركة الآية'
                }
                className={`btn-secondary w-11 h-11 p-0 rounded-xl ${
                  copiedKey ===
                  `${selectedAyah.surah.number}:${selectedAyah.ayah.numberInSurah}`
                    ? 'border-emerald-500/60 text-emerald-700 dark:text-amber-300'
                    : ''
                }`}
              >
                <Share2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setShareCardPayload({
                    kind: 'ayah',
                    badge: 'آية من القرآن الكريم',
                    mainText: formatAyahDisplayText(
                      selectedAyah.surah.number,
                      selectedAyah.ayah.numberInSurah,
                      selectedAyah.ayah.text
                    ),
                    sourceLabel: `${selectedAyah.surah.name} · آية ${toArabicIndic(
                      selectedAyah.ayah.numberInSurah
                    )}`,
                    subtitle: `الجزء ${toArabicIndic(selectedAyah.ayah.juz)} · صفحة ${toArabicIndic(
                      selectedAyah.ayah.page
                    )}`,
                  })
                }
                aria-label="تصميم بطاقة صورة"
                title="تصميم بطاقة صورة"
                className="btn-gold w-11 h-11 p-0 rounded-xl"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            </div>
          </div>

          {inlineTafsir &&
            inlineTafsir.ayahKey ===
              `${selectedAyah.surah.number}:${selectedAyah.ayah.numberInSurah}` && (
              <div className="pt-2 border-t border-stone-200 dark:border-emerald-900/50 space-y-2 max-h-48 overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    value={tafsirEditionId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setTafsirEditionId(nextId);
                      loadInlineTafsir(selectedAyah.surah, selectedAyah.ayah, nextId);
                    }}
                    className="rounded-lg border border-stone-200 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-2 py-1 text-xs"
                  >
                    {allowedTafsirEditions.map((ed) => (
                      <option key={ed.id} value={ed.id}>
                        {ed.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      openTafsirAt(selectedAyah.surah.number, selectedAyah.ayah.numberInSurah)
                    }
                    className="text-xs text-emerald-800 dark:text-amber-300 underline cursor-pointer"
                  >
                    فتح في صفحة التفسير الكاملة
                  </button>
                </div>

                {inlineTafsir.loading ? (
                  <p className="text-xs text-stone-500">جاري تحميل التفسير الموثوق...</p>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-emerald-800 dark:text-amber-300">
                      المصدر: {inlineTafsir.source}
                    </p>
                    <p className="text-sm leading-relaxed text-stone-700 dark:text-stone-200">
                      {inlineTafsir.text}
                    </p>
                  </>
                )}
              </div>
            )}
        </motion.div>
      )}

      <ShareCardModal payload={shareCardPayload} onClose={() => setShareCardPayload(null)} />
    </div>
  );
};
