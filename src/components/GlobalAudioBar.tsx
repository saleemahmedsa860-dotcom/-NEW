import React, { useState } from 'react';
import { ChevronDown, ChevronUp, MoonStar, Pause, Play, Timer, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toArabicDigits } from '../lib/prayerEngine';

interface GlobalAudioBarProps {
  immersive?: boolean;
}

export const GlobalAudioBar: React.FC<GlobalAudioBarProps> = ({ immersive = false }) => {
  const { player, sleepTimer, setSleepTimer, togglePlayPause, seekAudio, stopAudio } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);

  if (!player.isPlaying && player.currentTime === 0) return null;

  const formatSec = (s: number) => {
    const mins = Math.floor(s / 60);
    const secs = Math.floor(s % 60);
    return `${toArabicDigits(String(mins).padStart(2, '0'))}:${toArabicDigits(
      String(secs).padStart(2, '0')
    )}`;
  };

  const sleepLabel =
    sleepTimer.mode === 'minutes'
      ? `${toArabicDigits(Math.ceil(sleepTimer.remainingSeconds / 60))} د`
      : sleepTimer.mode === 'end_of_surah'
        ? 'نهاية السورة'
        : '';

  if (collapsed) {
    return (
      <div
        className={`fixed ${
          immersive
            ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
            : 'bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-4'
        } left-3 z-30 rounded-full border border-emerald-700/50 dark:border-amber-400/35 bg-emerald-950/95 text-white backdrop-blur-md p-1.5 pl-3 shadow-2xl flex items-center gap-2 max-w-[260px]`}
      >
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={player.isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          className="w-9 h-9 rounded-full bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {player.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="min-w-0 text-right cursor-pointer"
          aria-label="توسيع مشغل التلاوة"
        >
          <p className="text-xs font-bold truncate">{player.surahName}</p>
          {sleepLabel && (
            <p className="text-[10px] text-amber-300 truncate tabular-nums">مؤقت: {sleepLabel}</p>
          )}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-label="توسيع"
          className="w-7 h-7 rounded-full flex items-center justify-center text-emerald-200 hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      className={`fixed ${
        immersive
          ? 'bottom-[max(0.75rem,env(safe-area-inset-bottom))]'
          : 'bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-4'
      } left-3 right-3 z-30 max-w-2xl mx-auto rounded-2xl border border-emerald-700/40 dark:border-amber-400/30 bg-emerald-950/95 text-white backdrop-blur-md px-3.5 py-2.5 shadow-2xl space-y-2`}
    >
      {showSleepMenu && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 pb-2 border-b border-white/10">
          <span className="text-[11px] font-semibold text-amber-200 flex items-center gap-1">
            <MoonStar className="w-3.5 h-3.5" />
            <span>مؤقت النوم</span>
          </span>
          <div className="flex items-center gap-1 flex-wrap">
            {(
              [
                { label: '١٥ د', value: 15 },
                { label: '٣٠ د', value: 30 },
                { label: '٦٠ د', value: 60 },
                { label: 'نهاية السورة', value: 'end_of_surah' },
              ] as const
            ).map((opt) => {
              const isSelected =
                (opt.value === 'end_of_surah' && sleepTimer.mode === 'end_of_surah') ||
                (typeof opt.value === 'number' &&
                  sleepTimer.mode === 'minutes' &&
                  Math.ceil(sleepTimer.remainingSeconds / 60) === opt.value);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    setSleepTimer(opt.value);
                    setShowSleepMenu(false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    isSelected
                      ? 'bg-amber-400 text-emerald-950'
                      : 'bg-white/10 text-emerald-100 hover:bg-white/20'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            {sleepTimer.mode !== 'off' && (
              <button
                type="button"
                onClick={() => {
                  setSleepTimer('off');
                  setShowSleepMenu(false);
                }}
                className="px-2 py-1 rounded-lg text-[11px] text-rose-200 hover:bg-white/10 cursor-pointer"
              >
                إلغاء
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={togglePlayPause}
          aria-label={player.isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
          className="w-11 h-11 rounded-xl bg-amber-400 text-emerald-950 flex items-center justify-center shrink-0 cursor-pointer"
        >
          {player.isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="font-bold truncate">
              {player.surahName} — {player.reciter.name}
              {player.isOfflineSource && (
                <span className="mr-1.5 text-[10px] font-semibold text-emerald-300">
                  · بدون إنترنت ✓
                </span>
              )}
            </p>
            <span className="tabular-nums text-amber-300 shrink-0 text-[11px]">
              {formatSec(player.currentTime)} / {formatSec(player.duration || 0)}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={player.duration || 100}
            value={player.currentTime}
            onChange={(e) => seekAudio(Number(e.target.value))}
            className="w-full h-2 mt-1.5 accent-amber-400 cursor-pointer"
          />
        </div>

        <button
          type="button"
          onClick={() => setShowSleepMenu((v) => !v)}
          title="مؤقت النوم"
          aria-label="مؤقت النوم"
          className={`h-10 px-2 rounded-xl flex items-center justify-center gap-1 shrink-0 cursor-pointer text-[11px] font-bold ${
            sleepTimer.mode !== 'off'
              ? 'bg-amber-400/20 text-amber-300 border border-amber-400/40'
              : 'text-emerald-200 hover:text-white hover:bg-white/10'
          }`}
        >
          <Timer className="w-4 h-4" />
          {sleepLabel && <span className="tabular-nums">{sleepLabel}</span>}
        </button>

        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="تصغير المشغل"
          aria-label="تصغير المشغل"
          className="w-9 h-10 rounded-xl flex items-center justify-center text-emerald-200 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <ChevronDown className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={stopAudio}
          className="w-9 h-10 rounded-xl flex items-center justify-center text-emerald-200 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
          title="إغلاق المشغل"
          aria-label="إغلاق المشغل"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
