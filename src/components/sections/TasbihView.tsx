import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Check,
  Clock,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { RECITERS } from '../../data/recitersAndAdhans';
import {
  HAPTIC_INTENSITY_OPTIONS,
  getHapticSupportStatus,
  loadHapticIntensity,
  playSoftTasbihTone,
  resolveHapticSupportStatus,
  saveHapticIntensity,
  triggerHapticFeedback,
  unlockAudioEngine,
  type HapticIntensity,
  type HapticSupportStatus,
} from '../../lib/audioManager';
import { useHardwareBackLayer } from '../../lib/backNavigation';
import { getUpcomingTasbihSlots } from '../../lib/notificationScheduler';
import { formatTimeArabic, getLocalDateKey, toArabicDigits } from '../../lib/prayerEngine';
import { BottomSheet } from '../BottomSheet';

const TASBIH_DRAFT_KEY = 'sakina_tasbih_draft_count';
const TASBIH_COUNTS_MAP_KEY = 'sakina_tasbih_counts_v1';
const DIAL_TICK_COUNT = 33;

function loadTasbihCountsMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TASBIH_COUNTS_MAP_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        const clean: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0) clean[k] = Math.floor(n);
        }
        return clean;
      }
    }
    // Migrate legacy single counter into the first preset once
    const legacy = Number(localStorage.getItem(TASBIH_DRAFT_KEY) || '0');
    if (Number.isFinite(legacy) && legacy > 0) {
      return { subhanallah: Math.floor(legacy) };
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

const DHIKR_PRESETS = [
  { key: 'subhanallah', text: 'سُبْحَانَ اللَّهِ' },
  { key: 'alhamdulillah', text: 'الْحَمْدُ لِلَّهِ' },
  { key: 'allahuakbar', text: 'اللَّهُ أَكْبَرُ' },
  { key: 'lailahaillallah', text: 'لَا إِلَهَ إِلَّا اللَّهُ' },
  { key: 'istighfar', text: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ' },
  { key: 'salawat', text: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ' },
  { key: 'hawqala', text: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ' },
];

const SEQUENCE_STEPS = [
  { label: 'سُبْحَانَ اللَّهِ', target: 33 },
  { label: 'الْحَمْدُ لِلَّهِ', target: 33 },
  { label: 'اللَّهُ أَكْبَرُ', target: 34 },
] as const;

const QUICK_TARGETS = [33, 100, 1000, 0] as const;

export const TasbihView: React.FC = () => {
  const {
    profile,
    updateProfile,
    tasbihLogs,
    addTasbihLog,
    selectedReciter,
    setSelectedReciterById,
    quranSurahs,
    player,
    playSurahAudio,
    togglePlayPause,
    testTasbihReminder,
    favorites,
    toggleFavorite,
    setActiveSection,
  } = useApp();

  const shouldReduceMotion = useReducedMotion();
  const rawUid = useId();
  const svgGradId = `tasbih-gold-${rawUid.replace(/[:]/g, '')}`;

  const [selectedPreset, setSelectedPreset] = useState(DHIKR_PRESETS[0]);
  const [customDhikr, setCustomDhikr] = useState('');
  const [selectedCustomKey, setSelectedCustomKey] = useState<string | null>(null);
  const [target, setTarget] = useState<number>(33);
  const [sequenceMode, setSequenceMode] = useState<boolean>(false);
  const [tasbihSurahNumber, setTasbihSurahNumber] = useState<number>(1);
  const [countsByKey, setCountsByKey] = useState<Record<string, number>>(() => loadTasbihCountsMap());
  const [hapticIntensity, setHapticIntensity] = useState<HapticIntensity>(() =>
    loadHapticIntensity(profile.vibrateEnabled !== false)
  );
  const [hapticSupport, setHapticSupport] = useState<HapticSupportStatus>(() =>
    getHapticSupportStatus()
  );
  const [fullscreen, setFullscreen] = useState<boolean>(false);
  const [showSettingsSheet, setShowSettingsSheet] = useState<boolean>(false);
  const [showAddCustomSheet, setShowAddCustomSheet] = useState<boolean>(false);
  const [newCustomText, setNewCustomText] = useState<string>('');
  const [newCustomTarget, setNewCustomTarget] = useState<number>(33);
  const [savingCustomDhikr, setSavingCustomDhikr] = useState<boolean>(false);
  const [secondaryTab, setSecondaryTab] = useState<'stats' | 'reminders'>('stats');
  const [statRange, setStatRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [savedNotice, setSavedNotice] = useState(false);
  const [milestoneNotice, setMilestoneNotice] = useState('');
  const [milestoneGlow, setMilestoneGlow] = useState(false);
  const [reminderFeedback, setReminderFeedback] = useState('');
  const [hapticNotice, setHapticNotice] = useState('');
  const [tapSeq, setTapSeq] = useState(0);

  const milestoneTimerRef = useRef<number | null>(null);
  const glowTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void resolveHapticSupportStatus().then((status) => {
      if (active) setHapticSupport(status);
    });
    return () => {
      active = false;
    };
  }, []);

  const customSavedDhikrs = useMemo(
    () => favorites.filter((f) => f.itemType === 'dhikr' && f.refId.startsWith('tasbih_custom_')),
    [favorites]
  );

  const activeKey = sequenceMode
    ? 'after_prayer_sequence'
    : customDhikr.trim()
      ? selectedCustomKey || `custom:${customDhikr.trim().slice(0, 64)}`
      : selectedPreset.key;

  const count = countsByKey[activeKey] ?? 0;

  const setActiveCount = (updater: number | ((prev: number) => number)) => {
    setCountsByKey((prevMap) => {
      const prevVal = prevMap[activeKey] ?? 0;
      const nextVal = Math.max(
        0,
        Math.floor(typeof updater === 'function' ? updater(prevVal) : updater)
      );
      if (nextVal === prevVal) return prevMap;
      return { ...prevMap, [activeKey]: nextVal };
    });
  };

  const handleSelectHapticIntensity = (level: HapticIntensity) => {
    if (!hapticSupport.supported && level !== 'off') {
      setHapticNotice(hapticSupport.message);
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
      setHapticNotice(ok ? '' : getHapticSupportStatus().message);
    } else {
      setHapticNotice('');
    }
  };

  const handleSaveNewCustomDhikr = async (textToSave: string, targetToSave: number) => {
    const trimmed = textToSave.trim().slice(0, 200);
    if (!trimmed || savingCustomDhikr) return;
    const safeTarget =
      Number.isFinite(targetToSave) && targetToSave >= 0 ? Math.floor(targetToSave) : 33;
    const newRefId = `tasbih_custom_${Date.now()}`;
    setSavingCustomDhikr(true);
    try {
      await toggleFavorite({
        itemType: 'dhikr',
        refId: newRefId,
        title: trimmed,
        subtitle: String(safeTarget),
      });
      setSequenceMode(false);
      setCustomDhikr(trimmed);
      setSelectedCustomKey(newRefId);
      setTarget(safeTarget);
      setNewCustomText('');
      setNewCustomTarget(33);
      setShowAddCustomSheet(false);
    } finally {
      setSavingCustomDhikr(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(TASBIH_COUNTS_MAP_KEY, JSON.stringify(countsByKey));
    } catch {
      // ignore storage quota errors
    }
  }, [countsByKey]);

  useEffect(() => {
    return () => {
      if (milestoneTimerRef.current !== null) window.clearTimeout(milestoneTimerRef.current);
      if (glowTimerRef.current !== null) window.clearTimeout(glowTimerRef.current);
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useHardwareBackLayer(fullscreen, () => setFullscreen(false), 'tasbih-fullscreen');

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const tasbihSurahOptions = useMemo(() => {
    if (selectedReciter.availableSurahs?.length) {
      const allowed = new Set(selectedReciter.availableSurahs);
      return quranSurahs.filter((s) => allowed.has(s.number));
    }
    return quranSurahs;
  }, [quranSurahs, selectedReciter]);

  const effectiveTasbihSurahNumber = useMemo(() => {
    if (tasbihSurahOptions.length === 0) {
      return selectedReciter.availableSurahs?.[0] ?? 1;
    }
    if (tasbihSurahOptions.some((s) => s.number === tasbihSurahNumber)) {
      return tasbihSurahNumber;
    }
    return tasbihSurahOptions[0].number;
  }, [tasbihSurahOptions, tasbihSurahNumber, selectedReciter]);

  const effectiveTasbihSurahName = useMemo(() => {
    const found = quranSurahs.find((s) => s.number === effectiveTasbihSurahNumber);
    return found?.name ?? `سورة ${effectiveTasbihSurahNumber}`;
  }, [quranSurahs, effectiveTasbihSurahNumber]);

  const isTasbihRecitationPlaying =
    player.isPlaying &&
    player.reciter.id === selectedReciter.id &&
    player.surahNumber === effectiveTasbihSurahNumber;

  const sequenceStatus = useMemo(() => {
    const cycleCount = count % 100;
    if (cycleCount < 33) {
      return { stepIdx: 0, text: SEQUENCE_STEPS[0].label, stepCount: cycleCount, stepTarget: 33 };
    }
    if (cycleCount < 66) {
      return { stepIdx: 1, text: SEQUENCE_STEPS[1].label, stepCount: cycleCount - 33, stepTarget: 33 };
    }
    return { stepIdx: 2, text: SEQUENCE_STEPS[2].label, stepCount: cycleCount - 66, stepTarget: 34 };
  }, [count]);

  const activeText = sequenceMode
    ? sequenceStatus.text
    : customDhikr.trim() || selectedPreset.text;

  const displayCount = sequenceMode ? sequenceStatus.stepCount : count;
  const effectiveTarget = sequenceMode ? sequenceStatus.stepTarget : target;

  const completedCycles = useMemo(() => {
    if (sequenceMode) return Math.floor(count / 100);
    if (target > 0) return Math.floor(count / target);
    return 0;
  }, [sequenceMode, count, target]);

  const nextTasbihSlot = useMemo(() => getUpcomingTasbihSlots(profile)[0] ?? null, [profile]);

  const handleTap = () => {
    const next = count + 1;
    let isMilestone = false;
    let notice = '';

    if (sequenceMode) {
      const mod = next % 100;
      if (mod === 33) {
        isMilestone = true;
        notice = 'أتممت سبحان الله (٣٣) · التالي: الحمد لله';
      } else if (mod === 66) {
        isMilestone = true;
        notice = 'أتممت الحمد لله (٣٣) · التالي: الله أكبر';
      } else if (mod === 0) {
        isMilestone = true;
        notice = 'ما شاء الله! أتممت تسبيح المائة (٣٣ + ٣٣ + ٣٤)';
      }
    } else if (target > 0 && next % target === 0) {
      isMilestone = true;
      notice = `تقبّل الله! أتممت ${toArabicDigits(next)} تسبيحة`;
    }

    const isHapticsOn =
      hapticSupport.supported && profile.vibrateEnabled !== false && hapticIntensity !== 'off';
    triggerHapticFeedback(
      isMilestone ? [100, 55, 150] : 42,
      isHapticsOn,
      hapticIntensity
    );
    unlockAudioEngine();
    setActiveCount(next);
    setTapSeq((s) => s + 1);

    if (profile.soundEnabled !== false) {
      playSoftTasbihTone(isMilestone);
    }

    if (isMilestone) {
      setMilestoneGlow(true);
      if (glowTimerRef.current !== null) window.clearTimeout(glowTimerRef.current);
      glowTimerRef.current = window.setTimeout(() => setMilestoneGlow(false), 750);
    }

    if (notice) {
      setMilestoneNotice(notice);
      if (milestoneTimerRef.current !== null) window.clearTimeout(milestoneTimerRef.current);
      milestoneTimerRef.current = window.setTimeout(() => setMilestoneNotice(''), 2600);
    }
  };

  const handleDecrement = () => {
    if (count <= 0) return;
    const isHapticsOn =
      hapticSupport.supported && profile.vibrateEnabled !== false && hapticIntensity !== 'off';
    triggerHapticFeedback(22, isHapticsOn, hapticIntensity);
    setActiveCount((prev) => Math.max(0, prev - 1));
  };

  const handleReset = () => {
    if (count <= 0) return;
    const isHapticsOn =
      hapticSupport.supported && profile.vibrateEnabled !== false && hapticIntensity !== 'off';
    triggerHapticFeedback(30, isHapticsOn, hapticIntensity);
    setActiveCount(0);
    setMilestoneNotice('');
    setMilestoneGlow(false);
  };

  const handleSaveSession = async () => {
    if (count === 0) return;
    await addTasbihLog(
      activeKey,
      sequenceMode ? 'تسبيح بعد الصلاة (٣٣+٣٣+٣٤)' : activeText,
      count,
      sequenceMode ? 100 : target || count
    );
    setActiveCount(0);
    setSavedNotice(true);
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedNotice(false), 2200);
  };

  const statsSummary = useMemo(() => {
    const now = new Date();
    const todayStr = getLocalDateKey(now);
    const daysLimit = statRange === 'daily' ? 1 : statRange === 'weekly' ? 7 : 30;
    const cutoff = getLocalDateKey(new Date(now.getTime() - (daysLimit - 1) * 86_400_000));

    const filtered = tasbihLogs.filter((l) =>
      statRange === 'daily' ? l.dateKey === todayStr : l.dateKey >= cutoff
    );
    const total = filtered.reduce((acc, item) => acc + item.count, 0);

    const byDhikr: Record<string, number> = {};
    for (const item of filtered) {
      byDhikr[item.dhikrText] = (byDhikr[item.dhikrText] ?? 0) + item.count;
    }

    return { total, sessions: filtered.length, byDhikr: Object.entries(byDhikr) };
  }, [tasbihLogs, statRange]);

  // Progress calculation for golden SVG ring (including smooth 33-bead modular sweep in open mode)
  const progress = useMemo(() => {
    if (count === 0) return 0;
    if (sequenceMode) {
      return Math.min(1, sequenceStatus.stepCount / sequenceStatus.stepTarget);
    }
    if (effectiveTarget > 0) {
      const remainder = count % effectiveTarget;
      return remainder === 0 ? 1 : remainder / effectiveTarget;
    }
    const openCycle = count % 33;
    return (openCycle === 0 ? 33 : openCycle) / 33;
  }, [count, sequenceMode, sequenceStatus, effectiveTarget]);

  const svgSize = 284;
  const center = svgSize / 2;
  const radius = 122;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);
  const tipAngle = progress * Math.PI * 2;
  const tipX = center + radius * Math.cos(tipAngle);
  const tipY = center + radius * Math.sin(tipAngle);
  const litTicks = Math.round(progress * DIAL_TICK_COUNT);

  const cycleDisplayCount =
    sequenceMode
      ? sequenceStatus.stepCount
      : effectiveTarget > 0 && count > 0 && count % effectiveTarget === 0
        ? effectiveTarget
        : effectiveTarget > 0
          ? count % effectiveTarget
          : count;

  const dialTicks = useMemo(
    () =>
      Array.from({ length: DIAL_TICK_COUNT }, (_, idx) => {
        const angle = (idx / DIAL_TICK_COUNT) * Math.PI * 2;
        const innerR = 133;
        const outerR = idx % 11 === 0 ? 140 : 137;
        return {
          idx,
          x1: center + innerR * Math.cos(angle),
          y1: center + innerR * Math.sin(angle),
          x2: center + outerR * Math.cos(angle),
          y2: center + outerR * Math.sin(angle),
          isMajor: idx % 11 === 0,
        };
      }),
    [center]
  );

  return (
    <div
      className={
        fullscreen
          ? 'fixed inset-0 z-50 min-h-[100dvh] bg-gradient-to-b from-[#041A13] via-[#051F16] to-[#03120D] text-white flex flex-col justify-between gap-3 p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto'
          : 'space-y-4 sm:space-y-5'
      }
    >
      {/* Top Header + Quick Preset Strip */}
      <div className={fullscreen ? 'w-full max-w-2xl mx-auto space-y-3' : 'space-y-3'}>
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="min-w-0">
            <h1
              className={`text-xl sm:text-2xl font-bold truncate ${
                fullscreen ? 'text-[#F3D98B]' : 'text-emerald-950 dark:text-amber-200'
              }`}
            >
              المسبحة الإلكترونية
            </h1>
            {isTasbihRecitationPlaying && (
              <p
                className={`text-xs truncate ${
                  fullscreen ? 'text-emerald-200/80' : 'text-emerald-700 dark:text-amber-300'
                }`}
              >
                تلاوة مرافقة: {effectiveTasbihSurahName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!hapticSupport.supported) {
                  setHapticNotice(hapticSupport.message);
                  return;
                }
                const nextLevel: HapticIntensity = hapticIntensity === 'off' ? 'medium' : 'off';
                handleSelectHapticIntensity(nextLevel);
              }}
              aria-label={
                !hapticSupport.supported
                  ? 'الاهتزاز غير مدعوم على هذا الجهاز'
                  : hapticIntensity === 'off'
                    ? 'تفعيل الاهتزاز'
                    : 'إيقاف الاهتزاز'
              }
              title={
                !hapticSupport.supported
                  ? hapticSupport.message
                  : hapticIntensity === 'off'
                    ? 'الاهتزاز متوقف'
                    : 'الاهتزاز مفعّل'
              }
              className={`w-11 h-11 p-0 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                !hapticSupport.supported
                  ? 'bg-stone-200/70 dark:bg-emerald-950/70 text-stone-400 dark:text-stone-500 border border-stone-300/60 dark:border-emerald-900/60'
                  : hapticIntensity !== 'off' && profile.vibrateEnabled !== false
                    ? 'btn-primary'
                    : fullscreen
                      ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                      : 'btn-secondary'
              }`}
            >
              <Smartphone className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => updateProfile({ soundEnabled: !(profile.soundEnabled !== false) })}
              aria-label="الصوت"
              title="الصوت"
              className={`w-11 h-11 p-0 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                profile.soundEnabled !== false
                  ? 'btn-primary'
                  : fullscreen
                    ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                    : 'btn-secondary'
              }`}
            >
              {profile.soundEnabled !== false ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowSettingsSheet(true)}
              aria-label="تخصيص الذكر والتلاوة"
              title="تخصيص الذكر والهدف والتلاوة"
              className={`w-11 h-11 p-0 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                fullscreen
                  ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                  : 'btn-secondary'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setFullscreen((f) => !f)}
              aria-label={fullscreen ? 'إنهاء ملء الشاشة' : 'وضع ملء الشاشة'}
              title={fullscreen ? 'إنهاء ملء الشاشة' : 'وضع ملء الشاشة'}
              className={`w-11 h-11 p-0 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                fullscreen
                  ? 'bg-[#D4AF37]/20 text-[#F3D98B] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/30'
                  : 'btn-secondary'
              }`}
            >
              {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {hapticNotice && (
          <p className="text-xs text-amber-700 dark:text-amber-300 px-1 leading-relaxed">
            {hapticNotice}
          </p>
        )}

        {/* Quick Horizontal Dhikr Chips */}
        <div className="flex items-center gap-2 overflow-x-auto snap-x no-scrollbar pb-0.5 px-0.5">
          <button
            type="button"
            onClick={() => setShowAddCustomSheet(true)}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 snap-start flex items-center gap-1.5 transition-colors cursor-pointer ${
              fullscreen
                ? 'bg-[#D4AF37]/20 text-[#F3D98B] border border-[#D4AF37]/40 hover:bg-[#D4AF37]/30'
                : 'border border-dashed border-emerald-700/60 dark:border-amber-400/50 bg-emerald-50/70 dark:bg-emerald-950/50 text-emerald-900 dark:text-amber-200 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50'
            }`}
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>ذكر خاص بك</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSequenceMode(true);
              setCustomDhikr('');
              setSelectedCustomKey(null);
            }}
            className={`min-h-[44px] px-3.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 snap-start flex items-center gap-1.5 transition-colors cursor-pointer ${
              sequenceMode
                ? 'bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] shadow-xs'
                : fullscreen
                  ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                  : 'surface-card text-emerald-900 dark:text-amber-200 hover:border-emerald-700/50'
            }`}
          >
            <span>تسبيح ٣٣+٣٣+٣٤</span>
            {(countsByKey['after_prayer_sequence'] ?? 0) > 0 && (
              <span className="text-[11px] font-bold tabular-nums opacity-80">
                · {toArabicDigits(countsByKey['after_prayer_sequence'])}
              </span>
            )}
          </button>

          {customSavedDhikrs.map((fav) => {
            const parsedTarget = Number(fav.subtitle);
            const hasTarget = Number.isFinite(parsedTarget) && parsedTarget >= 0;
            const favCount = countsByKey[fav.refId] ?? 0;
            const active =
              !sequenceMode && (selectedCustomKey === fav.refId || customDhikr.trim() === fav.title);
            return (
              <div
                key={fav.refId}
                className={`min-h-[44px] rounded-xl flex items-center whitespace-nowrap shrink-0 snap-start transition-colors overflow-hidden ${
                  active
                    ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] shadow-xs'
                    : fullscreen
                      ? 'bg-white/10 text-emerald-100 border border-white/15'
                      : 'surface-card text-emerald-950 dark:text-amber-200 hover:border-emerald-700/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSequenceMode(false);
                    setCustomDhikr(fav.title);
                    setSelectedCustomKey(fav.refId);
                    if (hasTarget) {
                      setTarget(parsedTarget);
                    }
                  }}
                  className="min-h-[44px] pr-3.5 pl-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="max-w-[160px] truncate">{fav.title}</span>
                  {favCount > 0 ? (
                    <span className="text-[11px] font-bold tabular-nums opacity-90">
                      · {toArabicDigits(favCount)}
                    </span>
                  ) : hasTarget && parsedTarget > 0 ? (
                    <span
                      className={`text-[11px] tabular-nums opacity-80 ${
                        active ? '' : 'text-emerald-700 dark:text-amber-300'
                      }`}
                    >
                      ({toArabicDigits(parsedTarget)})
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void toggleFavorite({
                      itemType: 'dhikr',
                      refId: fav.refId,
                      title: fav.title,
                      subtitle: fav.subtitle,
                    })
                  }
                  aria-label={`حذف ${fav.title}`}
                  title="حذف الذكر الخاص"
                  className={`min-h-[44px] min-w-[36px] px-2 flex items-center justify-center transition-colors cursor-pointer ${
                    active
                      ? 'hover:bg-black/15 text-current'
                      : 'hover:bg-rose-500/15 text-stone-400 hover:text-rose-500'
                  }`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          {DHIKR_PRESETS.map((preset) => {
            const active =
              !sequenceMode && !customDhikr.trim() && selectedPreset.key === preset.key;
            const presetCount = countsByKey[preset.key] ?? 0;
            return (
              <button
                key={preset.key}
                type="button"
                onClick={() => {
                  setSequenceMode(false);
                  setSelectedPreset(preset);
                  setCustomDhikr('');
                  setSelectedCustomKey(null);
                }}
                className={`min-h-[44px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 snap-start flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] shadow-xs'
                    : fullscreen
                      ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                      : 'surface-card text-stone-700 dark:text-stone-200 hover:border-emerald-700/50'
                }`}
              >
                <span>{preset.text}</span>
                {presetCount > 0 && (
                  <span
                    className={`text-[11px] font-bold tabular-nums ${
                      active ? 'opacity-90' : 'text-emerald-700 dark:text-amber-300'
                    }`}
                  >
                    · {toArabicDigits(presetCount)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content Grid: Mobile Single-Column / Desktop Split */}
      <div
        className={
          fullscreen
            ? 'w-full max-w-2xl mx-auto flex-1 flex flex-col'
            : 'grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start'
        }
      >
        {/* Main Tactile Counter Stage */}
        <div
          onClick={(e) => {
            const el = e.target as HTMLElement;
            if (el.closest('button, a, select, input')) return;
            handleTap();
          }}
          className={`rounded-2xl sm:rounded-3xl border px-4 py-5 sm:p-7 flex flex-col items-center justify-between gap-4 sm:gap-5 select-none cursor-pointer transition-colors ${
            fullscreen
              ? 'border-emerald-800/45 bg-emerald-950/40 flex-1'
              : 'surface-card lg:col-span-7'
          }`}
        >
          {/* Top Stage Info: Sequence Steps or Quick Target Selector */}
          <div className="w-full flex flex-col items-center gap-2.5">
            {sequenceMode ? (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
                {SEQUENCE_STEPS.map((st, idx) => {
                  const isCurr = sequenceStatus.stepIdx === idx;
                  const isDone = sequenceStatus.stepIdx > idx;
                  return (
                    <React.Fragment key={st.label}>
                      {idx > 0 && (
                        <span
                          aria-hidden="true"
                          className={fullscreen ? 'text-emerald-700' : 'text-stone-300 dark:text-emerald-800'}
                        >
                          ·
                        </span>
                      )}
                      <span
                        className={`tabular-nums py-0.5 transition-colors ${
                          isCurr
                            ? fullscreen
                              ? 'font-bold text-[#F3D98B] border-b-2 border-[#D4AF37]'
                              : 'font-bold text-emerald-900 dark:text-[#F3D98B] border-b-2 border-[#D4AF37]'
                            : isDone
                              ? fullscreen
                                ? 'text-emerald-300 font-medium'
                                : 'text-emerald-700 dark:text-amber-300/80 font-medium'
                              : fullscreen
                                ? 'text-emerald-200/50'
                                : 'text-stone-400 dark:text-stone-500'
                        }`}
                      >
                        {isDone ? '✓ ' : ''}
                        {toArabicDigits(st.target)} {st.label}
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>
            ) : (
              <div
                className={`inline-flex items-center gap-1 p-1 rounded-xl ${
                  fullscreen
                    ? 'bg-black/25 border border-white/10'
                    : 'bg-stone-100/90 dark:bg-[#07110E]'
                }`}
              >
                {QUICK_TARGETS.map((t) => {
                  const isTargetActive = target === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setTarget(t);
                      }}
                      className={`min-h-[44px] min-w-[48px] px-3 rounded-lg text-xs font-bold tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                        isTargetActive
                          ? fullscreen
                            ? 'bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] shadow-xs'
                            : 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                          : fullscreen
                            ? 'text-emerald-100/75 hover:text-white'
                            : 'text-stone-600 dark:text-stone-300 hover:text-emerald-900 dark:hover:text-amber-200'
                      }`}
                    >
                      {t === 0 ? 'مفتوح' : toArabicDigits(t)}
                    </button>
                  );
                })}
              </div>
            )}

            <p
              className={`font-quran text-2xl sm:text-3xl text-center leading-relaxed max-w-lg px-2 ${
                fullscreen ? 'text-[#F5DF96]' : 'text-emerald-950 dark:text-amber-200'
              }`}
            >
              {activeText}
            </p>
          </div>

          {/* Focal Centered Circular Bead Counter with Integrated Golden Progress Ring */}
          <div className="relative flex flex-col items-center justify-center my-1">
            {/* Subtle Golden Ambient Aura */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute w-56 h-56 sm:w-64 sm:h-64 rounded-full blur-2xl transition-opacity duration-300 ${
                milestoneGlow
                  ? 'bg-[#D4AF37]/30 opacity-100'
                  : progress > 0
                    ? 'bg-[#D4AF37]/15 dark:bg-[#D4AF37]/20 opacity-85'
                    : 'bg-emerald-600/10 opacity-40'
              }`}
            />

            <motion.button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleTap();
              }}
              whileTap={shouldReduceMotion ? undefined : { scale: 0.945 }}
              transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
              aria-label={`تسبيح ${activeText}: ${displayCount}`}
              className="relative w-[262px] h-[262px] sm:w-[296px] sm:h-[296px] rounded-full flex items-center justify-center select-none focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#D4AF37]/70 cursor-pointer"
            >
              {/* Outward Golden Ripple on Tap */}
              {tapSeq > 0 && !shouldReduceMotion && (
                <motion.span
                  key={`ripple-${tapSeq}`}
                  initial={{ scale: 0.92, opacity: milestoneGlow ? 0.72 : 0.45 }}
                  animate={{ scale: milestoneGlow ? 1.24 : 1.16, opacity: 0 }}
                  transition={{ duration: milestoneGlow ? 0.45 : 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute inset-2 rounded-full border-2 border-[#D4AF37]"
                />
              )}

              {/* Integrated SVG Golden Dial + Progress Ring */}
              <svg
                className="w-full h-full -rotate-90 overflow-visible"
                viewBox={`0 0 ${svgSize} ${svgSize}`}
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id={svgGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F8E39A" />
                    <stop offset="50%" stopColor="#D4AF37" />
                    <stop offset="100%" stopColor="#B48520" />
                  </linearGradient>
                </defs>

                {/* Architectural 33-Bead Radial Dial Ticks */}
                {dialTicks.map((tick) => {
                  const isLit = count > 0 && tick.idx < litTicks;
                  return (
                    <line
                      key={tick.idx}
                      x1={tick.x1}
                      y1={tick.y1}
                      x2={tick.x2}
                      y2={tick.y2}
                      stroke={isLit ? '#D4AF37' : 'currentColor'}
                      strokeWidth={tick.isMajor ? 2 : 1.25}
                      strokeLinecap="round"
                      strokeOpacity={isLit ? 0.85 : fullscreen ? 0.16 : 0.14}
                      className={
                        isLit
                          ? 'transition-opacity duration-150'
                          : fullscreen
                            ? 'text-emerald-200'
                            : 'text-stone-500 dark:text-emerald-200'
                      }
                    />
                  );
                })}

                {/* Background Track */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className={
                    fullscreen
                      ? 'text-emerald-950/95'
                      : 'text-stone-200/85 dark:text-emerald-950/90'
                  }
                />

                {/* Golden Progress Arc */}
                <circle
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={`url(#${svgGradId})`}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className={`transition-[stroke-dashoffset] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    progress > 0 ? '[filter:drop-shadow(0_0_6px_rgba(212,175,55,0.42))]' : ''
                  }`}
                />

                {/* Gliding Golden Bead Tip */}
                {progress > 0 && progress < 1 && (
                  <circle
                    cx={tipX}
                    cy={tipY}
                    r={5.5}
                    fill="#F9E7A8"
                    stroke="#A67A19"
                    strokeWidth="1.5"
                    className="transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  />
                )}
              </svg>

              {/* Inner Tactile Emerald Bead Medallion */}
              <div
                className={`absolute inset-[20px] rounded-full flex flex-col items-center justify-center overflow-hidden transition-all duration-200 ${
                  milestoneGlow
                    ? 'bg-gradient-to-b from-[#0E7A5D] via-[#074F3C] to-[#042E22] ring-2 ring-[#F3D98B] shadow-[0_14px_34px_-8px_rgba(212,175,55,0.5),inset_0_2px_6px_rgba(255,255,255,0.28)]'
                    : 'bg-gradient-to-b from-[#0B6D53] via-[#064937] to-[#03291F] ring-1 ring-[#D4AF37]/35 shadow-[0_14px_30px_-10px_rgba(5,65,49,0.52),inset_0_2px_6px_rgba(255,255,255,0.22),inset_0_-10px_18px_rgba(0,0,0,0.35)]'
                }`}
              >
                {/* Soft Specular Sheen */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.16),transparent_58%)]"
                />

                {/* Subtle Floating +1 Micro-Feedback */}
                {tapSeq > 0 && !shouldReduceMotion && (
                  <motion.span
                    key={`plus-${tapSeq}`}
                    initial={{ y: 6, opacity: 0.9 }}
                    animate={{ y: -10, opacity: 0 }}
                    transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-5 text-xs font-bold text-[#F5DF96] tabular-nums"
                  >
                    +١
                  </motion.span>
                )}

                <motion.span
                  key={shouldReduceMotion ? 'static' : `count-${tapSeq}`}
                  initial={shouldReduceMotion || tapSeq === 0 ? false : { scale: 1.08 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 text-6xl sm:text-7xl font-bold text-white tabular-nums tracking-tight leading-none"
                >
                  {toArabicDigits(displayCount)}
                </motion.span>

                <span className="relative z-10 mt-2.5 text-xs sm:text-sm font-semibold text-[#F3D98B] tabular-nums px-4 text-center">
                  {sequenceMode
                    ? `${toArabicDigits(sequenceStatus.stepCount)} من ${toArabicDigits(sequenceStatus.stepTarget)} · المرحلة ${toArabicDigits(sequenceStatus.stepIdx + 1)}/٣`
                    : effectiveTarget > 0
                      ? `${toArabicDigits(cycleDisplayCount)} من ${toArabicDigits(effectiveTarget)}`
                      : count > 0
                        ? 'عدّ مفتوح مستمر'
                        : 'المس للتسبيح'}
                </span>
              </div>
            </motion.button>
          </div>

          {/* Stable Non-Shifting Status & Metadata Row */}
          <div className="w-full min-h-[30px] flex items-center justify-center px-2">
            <AnimatePresence mode="wait">
              {milestoneNotice ? (
                <motion.div
                  key="milestone"
                  initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.18 }}
                  className={`inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold ${
                    fullscreen
                      ? 'text-[#F5DF96]'
                      : 'text-emerald-800 dark:text-[#F3D98B]'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0 text-[#D4AF37]" />
                  <span>{milestoneNotice}</span>
                </motion.div>
              ) : (
                <motion.div
                  key="meta"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className={`flex items-center gap-2 text-xs tabular-nums ${
                    fullscreen
                      ? 'text-emerald-200/75'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  <span>المجموع {toArabicDigits(count)}</span>
                  {(sequenceMode || effectiveTarget > 0) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {completedCycles > 0
                          ? `الدورات المكتملة ${toArabicDigits(completedCycles)}`
                          : `الهدف ${toArabicDigits(sequenceMode ? 100 : effectiveTarget)}`}
                      </span>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Bottom Natural Thumb Reach Action Dock */}
          <div className="flex items-center gap-2 w-full max-w-sm">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleDecrement();
              }}
              disabled={count === 0}
              aria-label="إنقاص خطوة واحدة"
              title="تراجع خطوة (-١)"
              className={`min-w-[48px] h-12 px-3 rounded-2xl inline-flex items-center justify-center gap-1 text-xs font-bold shrink-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                fullscreen
                  ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                  : 'btn-secondary'
              }`}
            >
              <Undo2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleSaveSession();
              }}
              disabled={count === 0}
              className="btn-gold flex-1 min-h-[48px] px-4 py-2.5 text-xs sm:text-sm rounded-2xl whitespace-nowrap"
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>{savedNotice ? 'تم الحفظ في السجل ✓' : 'حفظ التسبيحات'}</span>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleReset();
              }}
              disabled={count === 0}
              aria-label="تصفير العداد"
              title="تصفير العداد"
              className={`min-w-[48px] h-12 px-3 rounded-2xl inline-flex items-center justify-center shrink-0 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                fullscreen
                  ? 'bg-white/10 text-emerald-100 border border-white/15 hover:bg-white/15'
                  : 'btn-secondary'
              }`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          {/* Real Haptic Intensity Selector & Honest Support Status */}
          {!fullscreen && (
            <div className="w-full max-w-sm pt-2 border-t border-stone-200/70 dark:border-emerald-900/50 space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-950 dark:text-amber-200">
                  <Smartphone className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300 shrink-0" />
                  <span>شدة الاهتزاز</span>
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
                    : 'غير مدعوم على هذا الجهاز'}
                </span>
              </div>

              {hapticSupport.supported ? (
                <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-stone-100 dark:bg-[#07110E]">
                  {HAPTIC_INTENSITY_OPTIONS.map((opt) => {
                    const selected = hapticIntensity === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectHapticIntensity(opt.id);
                        }}
                        className={`min-h-[40px] rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                          selected
                            ? opt.id === 'off'
                              ? 'bg-stone-700 text-white dark:bg-stone-600'
                              : 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950 shadow-xs'
                            : 'text-stone-600 dark:text-stone-300 hover:text-emerald-950 dark:hover:text-amber-200'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-amber-800 dark:text-amber-200/90 bg-amber-50/90 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/40 rounded-xl px-3 py-2 text-center">
                  {hapticSupport.message}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Unified Secondary Panel: Stats & Reminders Tabs */}
        {!fullscreen && (
          <div className="surface-card p-4 sm:p-5 space-y-4 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#07110E] rounded-xl">
                <button
                  type="button"
                  onClick={() => setSecondaryTab('stats')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    secondaryTab === 'stats'
                      ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                  <span>السجل والإحصائيات</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSecondaryTab('reminders')}
                  className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                    secondaryTab === 'reminders'
                      ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                      : 'text-stone-600 dark:text-stone-300'
                  }`}
                >
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span>التنبيه الدوري</span>
                </button>
              </div>

              {secondaryTab === 'stats' && (
                <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#07110E] rounded-xl">
                  {(
                    [
                      { id: 'daily', label: 'اليوم' },
                      { id: 'weekly', label: 'أسبوع' },
                      { id: 'monthly', label: 'شهر' },
                    ] as const
                  ).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setStatRange(r.id)}
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                        statRange === r.id
                          ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                          : 'text-stone-600 dark:text-stone-300'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {secondaryTab === 'stats' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-stone-50 dark:bg-[#07110E] p-3.5">
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">مجموع التسبيحات</p>
                    <p className="text-2xl font-bold text-emerald-800 dark:text-amber-300 tabular-nums mt-0.5">
                      {toArabicDigits(statsSummary.total)}
                    </p>
                  </div>
                  <div className="rounded-2xl bg-stone-50 dark:bg-[#07110E] p-3.5">
                    <p className="text-[11px] text-stone-500 dark:text-stone-400">الجلسات المحفوظة</p>
                    <p className="text-2xl font-bold text-emerald-800 dark:text-amber-300 tabular-nums mt-0.5">
                      {toArabicDigits(statsSummary.sessions)}
                    </p>
                  </div>
                </div>

                {statsSummary.byDhikr.length > 0 ? (
                  <div className="divide-y divide-stone-100 dark:divide-emerald-900/40 pt-1">
                    {statsSummary.byDhikr.map(([dhikrText, total]) => (
                      <div
                        key={dhikrText}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm"
                      >
                        <span className="text-stone-800 dark:text-stone-200 truncate">
                          {dhikrText}
                        </span>
                        <span className="font-bold text-emerald-800 dark:text-amber-300 tabular-nums shrink-0">
                          {toArabicDigits(total)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-stone-500 dark:text-stone-400 text-center py-4">
                    لم تُحفظ جلسات تسبيح في هذه الفترة بعد. اضغط على «حفظ التسبيحات» بعد إتمام وردك.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-stone-600 dark:text-stone-300">
                    إشعارات دورية بالذكر والاهتزاز خلال النهار
                  </span>
                  {nextTasbihSlot && profile.tasbihReminderEnabled !== false ? (
                    <span className="flex items-center gap-1 font-semibold text-emerald-800 dark:text-amber-300 tabular-nums">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span>القادم: {formatTimeArabic(nextTasbihSlot)}</span>
                    </span>
                  ) : (
                    <span className="text-stone-400">متوقف</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                  <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/70 dark:bg-[#07110E] p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100">
                        تفعيل إشعار التسبيح
                      </p>
                      <p className="text-[11px] text-stone-500 dark:text-stone-400">
                        {profile.tasbihReminderEnabled !== false ? 'يعمل يومياً (7 ص - 11 م)' : 'متوقف'}
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      aria-label="تفعيل إشعار التسبيح الدوري"
                      checked={profile.tasbihReminderEnabled !== false}
                      onChange={(e) => updateProfile({ tasbihReminderEnabled: e.target.checked })}
                      className="w-5 h-5 accent-emerald-700 cursor-pointer"
                    />
                  </div>

                  <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/70 dark:bg-[#07110E] p-3.5 flex flex-col justify-center">
                    <label
                      htmlFor="tasbih-interval-select"
                      className="text-[11px] text-stone-500 dark:text-stone-400 mb-1"
                    >
                      تكرار التذكير
                    </label>
                    <select
                      id="tasbih-interval-select"
                      value={profile.tasbihReminderIntervalHours ?? 3}
                      onChange={(e) =>
                        updateProfile({ tasbihReminderIntervalHours: Number(e.target.value) })
                      }
                      className="bg-transparent text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 focus:outline-none cursor-pointer"
                    >
                      {[1, 2, 3, 4, 6, 12].map((hrs) => (
                        <option key={hrs} value={hrs} className="bg-white dark:bg-[#0B1914]">
                          {hrs === 1 ? 'كل ساعة' : hrs === 2 ? 'كل ساعتين' : `كل ${hrs} ساعات`}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setReminderFeedback('');
                      await testTasbihReminder();
                      setReminderFeedback('تم إطلاق إشعار التسبيح مع الصوت والاهتزاز الآن.');
                    }}
                    className="btn-primary min-h-[44px] px-4 text-xs"
                  >
                    <BellRing className="w-4 h-4 shrink-0" />
                    <span>تجربة الإشعار</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('settings')}
                    className="btn-secondary min-h-[44px] px-4 text-xs"
                  >
                    <span>إعدادات إشعارات الخلفية</span>
                  </button>
                </div>

                {reminderFeedback && (
                  <p className="text-xs font-medium text-emerald-800 dark:text-amber-300">
                    {reminderFeedback}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Settings & Recitation Bottom Sheet */}
      <BottomSheet
        open={showSettingsSheet}
        onClose={() => setShowSettingsSheet(false)}
        title="تخصيص المسبحة والتلاوة"
        subtitle="اختر الذكر المخصص أو الهدف أو السورة المرافقة"
        backLayerId="tasbih-settings"
      >
        <div className="p-4 sm:p-5 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
                ذكر مخصص
              </label>
              {customDhikr.trim() &&
                !customSavedDhikrs.some((d) => d.title === customDhikr.trim()) && (
                  <button
                    type="button"
                    disabled={savingCustomDhikr}
                    onClick={() => void handleSaveNewCustomDhikr(customDhikr, target)}
                    className="text-[11px] font-bold text-emerald-800 dark:text-amber-300 hover:underline cursor-pointer"
                  >
                    + حفظ في أذكاري الخاصة
                  </button>
                )}
            </div>
            <input
              type="text"
              value={customDhikr}
              onChange={(e) => {
                setSequenceMode(false);
                setSelectedCustomKey(null);
                setCustomDhikr(e.target.value);
              }}
              placeholder="اكتب أي ذكر أو استغفار تريده..."
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] text-stone-900 dark:text-stone-100 px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
              الهدف لكل دورة
            </label>
            <div className="grid grid-cols-4 gap-2">
              {QUICK_TARGETS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setSequenceMode(false);
                    setTarget(t);
                  }}
                  className={`min-h-[44px] rounded-xl text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    !sequenceMode && target === t
                      ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                      : 'bg-stone-100 dark:bg-[#07110E] text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {t === 0 ? 'مفتوح' : toArabicDigits(t)}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setSequenceMode(true);
                setCustomDhikr('');
                setSelectedCustomKey(null);
                setShowSettingsSheet(false);
              }}
              className={`w-full min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                sequenceMode ? 'btn-gold' : 'btn-secondary'
              }`}
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>تفعيل تسبيح ما بعد الصلاة (٣٣ + ٣٣ + ٣٤)</span>
            </button>
          </div>

          <div className="space-y-2 pt-3 border-t border-stone-200/80 dark:border-emerald-900/50">
            <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-950 dark:text-amber-200">
              <Mic className="w-4 h-4" />
              <span>تلاوة قرآنية مرافقة أثناء التسبيح</span>
            </label>

            <select
              aria-label="القارئ الافتراضي للتلاوة أثناء التسبيح"
              value={selectedReciter.id}
              onChange={(e) => setSelectedReciterById(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] text-stone-900 dark:text-stone-100 px-3 py-2 text-xs sm:text-sm"
            >
              {RECITERS.map((r) => (
                <option key={r.id} value={r.id}>
                  القارئ: {r.name}
                </option>
              ))}
            </select>

            {tasbihSurahOptions.length > 0 && (
              <select
                aria-label="السورة المرافقة للتسبيح"
                value={effectiveTasbihSurahNumber}
                onChange={(e) => setTasbihSurahNumber(Number(e.target.value))}
                className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] text-stone-900 dark:text-stone-100 px-3 py-2 text-xs sm:text-sm"
              >
                {tasbihSurahOptions.map((s) => (
                  <option key={s.number} value={s.number}>
                    {toArabicDigits(s.number)}. {s.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                if (isTasbihRecitationPlaying) {
                  togglePlayPause();
                } else {
                  void playSurahAudio(
                    selectedReciter,
                    effectiveTasbihSurahNumber,
                    effectiveTasbihSurahName
                  );
                }
              }}
              className={`${
                isTasbihRecitationPlaying ? 'btn-gold' : 'btn-primary'
              } w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm`}
            >
              {isTasbihRecitationPlaying ? (
                <Pause className="w-4 h-4 shrink-0" />
              ) : (
                <Play className="w-4 h-4 shrink-0" />
              )}
              <span>{isTasbihRecitationPlaying ? 'إيقاف التلاوة' : 'تشغيل التلاوة'}</span>
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Add Personal Custom Dhikr Bottom Sheet */}
      <BottomSheet
        open={showAddCustomSheet}
        onClose={() => setShowAddCustomSheet(false)}
        title="إضافة ذكر خاص بك"
        subtitle="احفظ أذكارك المفضلة مع هدفها لتجدها دائماً في المسبحة"
        backLayerId="tasbih-add-custom"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="custom-dhikr-text"
              className="block text-xs font-bold text-emerald-950 dark:text-amber-200"
            >
              نص الذكر أو الدعاء
            </label>
            <input
              id="custom-dhikr-text"
              type="text"
              maxLength={180}
              value={newCustomText}
              onChange={(e) => setNewCustomText(e.target.value)}
              placeholder="مثال: رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ"
              className="w-full min-h-[46px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] text-stone-900 dark:text-stone-100 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
              الهدف المفضل لهذا الذكر
            </label>
            <div className="grid grid-cols-5 gap-1.5">
              {[33, 99, 100, 1000, 0].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setNewCustomTarget(t)}
                  className={`min-h-[44px] rounded-xl text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    newCustomTarget === t
                      ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                      : 'bg-stone-100 dark:bg-[#07110E] text-stone-700 dark:text-stone-300'
                  }`}
                >
                  {t === 0 ? 'مفتوح' : toArabicDigits(t)}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 pt-1">
              <label
                htmlFor="custom-dhikr-target-input"
                className="text-xs text-stone-600 dark:text-stone-300 shrink-0"
              >
                أو عدد مخصص:
              </label>
              <input
                id="custom-dhikr-target-input"
                type="number"
                min={0}
                max={100000}
                value={newCustomTarget}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setNewCustomTarget(Number.isFinite(val) && val >= 0 ? Math.floor(val) : 0);
                }}
                className="w-28 min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] text-stone-900 dark:text-stone-100 px-3 py-1.5 text-xs font-bold tabular-nums text-center"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!newCustomText.trim() || savingCustomDhikr}
            onClick={() => void handleSaveNewCustomDhikr(newCustomText, newCustomTarget)}
            className="btn-gold w-full min-h-[46px] px-4 py-2.5 text-sm rounded-2xl"
          >
            <Save className="w-4 h-4 shrink-0" />
            <span>{savingCustomDhikr ? 'جاري الحفظ...' : 'حفظ والبدء بالتسبيح'}</span>
          </button>

          {customSavedDhikrs.length > 0 && (
            <div className="pt-3 border-t border-stone-200/80 dark:border-emerald-900/50 space-y-2">
              <p className="text-xs font-bold text-stone-700 dark:text-stone-300">
                أذكارك المحفوظة ({toArabicDigits(customSavedDhikrs.length)})
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {customSavedDhikrs.map((fav) => {
                  const parsedTarget = Number(fav.subtitle);
                  const hasTarget = Number.isFinite(parsedTarget) && parsedTarget >= 0;
                  return (
                    <div
                      key={fav.refId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/80 dark:bg-[#07110E] px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSequenceMode(false);
                          setCustomDhikr(fav.title);
                          setSelectedCustomKey(fav.refId);
                          if (hasTarget) setTarget(parsedTarget);
                          setShowAddCustomSheet(false);
                        }}
                        className="flex-1 min-h-[40px] text-right cursor-pointer"
                      >
                        <p className="text-xs sm:text-sm font-semibold text-emerald-950 dark:text-amber-200 truncate">
                          {fav.title}
                        </p>
                        <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                          {hasTarget && parsedTarget > 0
                            ? `الهدف: ${toArabicDigits(parsedTarget)}`
                            : 'عدّ مفتوح'}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void toggleFavorite({
                            itemType: 'dhikr',
                            refId: fav.refId,
                            title: fav.title,
                            subtitle: fav.subtitle,
                          })
                        }
                        aria-label={`حذف ${fav.title}`}
                        className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
