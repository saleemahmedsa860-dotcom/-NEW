import React, { useMemo, useState } from 'react';
import { BookOpen, Check, Moon, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { ADHKAR_ITEMS } from '../data/adhkarData';
import { playSoftTasbihTone, triggerHapticFeedback, unlockAudioEngine } from '../lib/audioManager';
import { toArabicDigits } from '../lib/prayerEngine';
import { BottomSheet } from './BottomSheet';

interface SleepModeSheetProps {
  open: boolean;
  onClose: () => void;
}

export const SleepModeSheet: React.FC<SleepModeSheetProps> = ({ open, onClose }) => {
  const {
    profile,
    selectedReciter,
    player,
    sleepTimer,
    setSleepTimer,
    playSurahAudio,
    togglePlayPause,
    openQuranAt,
  } = useApp();

  const [counts, setCounts] = useState<Record<string, number>>({});

  const sleepAdhkar = useMemo(
    () => ADHKAR_ITEMS.filter((item) => item.category === 'sleep'),
    []
  );

  const isMulkPlaying = player.isPlaying && player.surahNumber === 67;
  const isMulkLoaded = player.surahNumber === 67 && player.duration > 0;

  const handlePlayMulkWithTimer = async (minutes: 'end_of_surah' | 15 | 30) => {
    setSleepTimer(minutes);
    if (isMulkLoaded && player.reciter.id === selectedReciter.id) {
      if (!player.isPlaying) {
        togglePlayPause();
      }
      return;
    }
    await playSurahAudio(selectedReciter, 67, 'سُورَةُ ٱلْمُلْكِ');
  };

  const handleTapDhikr = (id: string, target: number) => {
    const current = counts[id] ?? 0;
    if (current >= target) return;
    const next = current + 1;
    const completed = next === target;
    triggerHapticFeedback(completed ? [100, 50, 150] : 38, profile.vibrateEnabled !== false);
    unlockAudioEngine();
    if (profile.soundEnabled !== false) {
      playSoftTasbihTone(completed);
    }
    setCounts((prev) => ({ ...prev, [id]: next }));
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="أذكار النوم والتركيز الليلي"
      subtitle="سورة المُلك ومؤقت النوم وأذكار ما قبل النوم"
      backLayerId="sleep-mode-sheet"
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Surah Al-Mulk + Auto Sleep Timer Card */}
        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-gradient-to-br from-[#063A2B] to-[#021C15] text-white p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-amber-300 font-semibold flex items-center gap-1.5">
                <Moon className="w-3.5 h-3.5 shrink-0" />
                <span>تلاوة سورة المُلك قبل النوم</span>
              </p>
              <h3 className="text-base font-bold mt-0.5">{selectedReciter.name}</h3>
              {sleepTimer.mode !== 'off' && (
                <p className="text-[11px] text-amber-200 mt-0.5 flex items-center gap-1 tabular-nums">
                  <Timer className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {sleepTimer.mode === 'end_of_surah'
                      ? 'يتوقف تلقائياً بنهاية السورة'
                      : `مؤقت النوم: ${toArabicDigits(Math.ceil(sleepTimer.remainingSeconds / 60))} د`}
                  </span>
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                isMulkPlaying ? togglePlayPause() : void handlePlayMulkWithTimer(30)
              }
              className="btn-gold min-h-[44px] px-4 py-2 text-xs shrink-0"
            >
              {isMulkPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>إيقاف</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>تشغيل ({toArabicDigits(30)} د)</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { value: 15, label: '١٥ د' },
                  { value: 30, label: '٣٠ د' },
                  { value: 'end_of_surah', label: 'نهاية السورة' },
                ] as const
              ).map((preset) => (
                <button
                  key={String(preset.value)}
                  type="button"
                  onClick={() => void handlePlayMulkWithTimer(preset.value)}
                  className="min-h-[36px] px-2.5 py-1 rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-amber-100 cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                openQuranAt(67, 1);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-200 hover:underline cursor-pointer min-h-[36px]"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>قراءة السورة بالمصحف</span>
            </button>
          </div>
        </div>

        {/* Sleep Adhkar Interactive Cards */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200">
              أذكار النوم المأثورة
            </h3>
            {Object.values(counts).some((c) => c > 0) && (
              <button
                type="button"
                onClick={() => setCounts({})}
                className="text-xs text-stone-500 hover:text-emerald-800 dark:text-stone-400 dark:hover:text-amber-300 flex items-center gap-1 cursor-pointer min-h-[36px]"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>تصفير</span>
              </button>
            )}
          </div>

          {sleepAdhkar.map((item) => {
            const done = counts[item.id] ?? 0;
            const isComplete = done >= item.count;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleTapDhikr(item.id, item.count)}
                className={`w-full text-right rounded-2xl border p-4 space-y-2 transition-all cursor-pointer active:scale-[0.99] ${
                  isComplete
                    ? 'border-emerald-600/60 bg-emerald-50/70 dark:bg-emerald-950/45 dark:border-amber-400/50'
                    : 'border-stone-200/90 dark:border-emerald-900/50 bg-white dark:bg-[#07110E]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-900 dark:text-amber-300">
                    {item.title}
                  </span>
                  <span
                    className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-xs font-bold flex items-center gap-1 tabular-nums ${
                      isComplete
                        ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                        : 'bg-stone-100 dark:bg-emerald-950 text-stone-700 dark:text-stone-200'
                    }`}
                  >
                    {isComplete ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>تم</span>
                      </>
                    ) : (
                      <span>
                        {toArabicDigits(done)} / {toArabicDigits(item.count)}
                      </span>
                    )}
                  </span>
                </div>

                <p className="font-quran text-base sm:text-lg leading-loose text-stone-900 dark:text-stone-100">
                  {item.text}
                </p>

                {item.fadl && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                    {item.fadl}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
};
