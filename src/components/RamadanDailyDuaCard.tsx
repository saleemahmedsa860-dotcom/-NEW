import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Image as ImageIcon,
  Share2,
} from 'lucide-react';
import { RAMADAN_DAILY_DUAS } from '../data/ramadanDailyDuas';
import { computeRamadanCountdown, toArabicDigits } from '../lib/prayerEngine';
import { OFFICIAL_APP_URL } from '../lib/appConfig';
import { playSoftTasbihTone, triggerHapticFeedback, unlockAudioEngine } from '../lib/audioManager';
import { ShareCardModal, type ShareCardPayload } from './ShareCardModal';
import { BottomSheet } from './BottomSheet';

const RAMADAN_DUAS_READ_KEY = 'sakina_ramadan_duas_read_v1';

interface RamadanDailyDuaCardProps {
  now: Date;
  soundEnabled?: boolean;
  vibrateEnabled?: boolean;
}

export const RamadanDailyDuaCard: React.FC<RamadanDailyDuaCardProps> = ({
  now,
  soundEnabled = true,
  vibrateEnabled = true,
}) => {
  const countdown = useMemo(() => computeRamadanCountdown(now), [now]);
  const autoDay = useMemo(() => {
    if (countdown.isRamadan && countdown.ramadanDay) {
      return Math.min(30, Math.max(1, countdown.ramadanDay));
    }
    return 1;
  }, [countdown.isRamadan, countdown.ramadanDay]);

  const [selectedDay, setSelectedDay] = useState<number>(autoDay);
  const [hasManualSelection, setHasManualSelection] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [shareState, setShareState] = useState<'idle' | 'shared' | 'copied'>('idle');
  const [copyFeedback, setCopyFeedback] = useState(false);
  const [cardPayload, setCardPayload] = useState<ShareCardPayload | null>(null);

  const [readDays, setReadDays] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(RAMADAN_DUAS_READ_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (!hasManualSelection) {
      setSelectedDay(autoDay);
    }
  }, [autoDay, hasManualSelection]);

  const currentDua = useMemo(
    () => RAMADAN_DAILY_DUAS.find((d) => d.day === selectedDay) ?? RAMADAN_DAILY_DUAS[0],
    [selectedDay]
  );

  const readKey = `${countdown.hijriYear}-${currentDua.day}`;
  const isRead = Boolean(readDays[readKey]);

  const selectDay = (day: number) => {
    const clamped = ((day - 1 + 30) % 30) + 1;
    setSelectedDay(clamped);
    setHasManualSelection(clamped !== autoDay);
    setShareState('idle');
    setCopyFeedback(false);
  };

  const toggleMarkRead = () => {
    const nextVal = !isRead;
    unlockAudioEngine();
    triggerHapticFeedback(nextVal ? [70, 45, 110] : 30, vibrateEnabled);
    if (nextVal && soundEnabled) {
      playSoftTasbihTone(true);
    }
    setReadDays((prev) => {
      const next = { ...prev, [readKey]: nextVal };
      try {
        window.localStorage.setItem(RAMADAN_DUAS_READ_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const buildSharePayload = () => {
    return [
      `🌙 دعاء ${currentDua.dayLabel} من شهر رمضان المبارك`,
      `✨ ${currentDua.theme}`,
      '',
      `«${currentDua.text}»`,
      '',
      `— تطبيق السكينة`,
      OFFICIAL_APP_URL,
    ].join('\n');
  };

  const handleCopyDua = async () => {
    try {
      await navigator.clipboard?.writeText(buildSharePayload());
      setCopyFeedback(true);
      window.setTimeout(() => setCopyFeedback(false), 2200);
    } catch {
      // Clipboard blocked
    }
  };

  const handleShareDua = async () => {
    const text = buildSharePayload();
    if (navigator.share) {
      try {
        await navigator.share({
          title: `دعاء ${currentDua.dayLabel} من شهر رمضان`,
          text,
        });
        setShareState('shared');
        window.setTimeout(() => setShareState('idle'), 2200);
        return;
      } catch {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard?.writeText(text);
      setShareState('copied');
      window.setTimeout(() => setShareState('idle'), 2200);
    } catch {
      // Clipboard blocked
    }
  };

  const completedCount = useMemo(
    () =>
      RAMADAN_DAILY_DUAS.reduce(
        (acc, item) => acc + (readDays[`${countdown.hijriYear}-${item.day}`] ? 1 : 0),
        0
      ),
    [readDays, countdown.hijriYear]
  );

  return (
    <div className="surface-card p-4 sm:p-5 flex flex-col justify-between gap-4">
      <div className="space-y-2.5">
        {/* Card Header matching Ayah/Dhikr/Wird cards */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 truncate">
              دعاء اليوم الرمضاني
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums truncate">
              {currentDua.dayLabel} ({toArabicDigits(currentDua.day)} / {toArabicDigits(30)}) · {currentDua.theme}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => selectDay(selectedDay - 1)}
              aria-label="دعاء اليوم السابق"
              className="btn-secondary w-11 h-11 p-0 rounded-xl"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAllDays(true)}
              aria-label="اختيار يوم من ٣٠"
              title="عرض كل الأيام (١–٣٠)"
              className="btn-secondary h-11 px-2.5 text-xs rounded-xl"
            >
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums">{toArabicDigits(selectedDay)}</span>
            </button>
            <button
              type="button"
              onClick={() => selectDay(selectedDay + 1)}
              aria-label="دعاء اليوم التالي"
              className="btn-secondary w-11 h-11 p-0 rounded-xl"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Authentic Vocalized Dua Text */}
        <p className="font-quran text-lg sm:text-xl text-stone-900 dark:text-stone-100 leading-loose py-0.5 select-text">
          «{currentDua.text}»
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
          <span>{currentDua.reflection}</span>
          {hasManualSelection && (
            <button
              type="button"
              onClick={() => selectDay(autoDay)}
              className="text-emerald-800 dark:text-amber-300 font-semibold hover:underline cursor-pointer shrink-0 min-h-[36px] px-1"
            >
              دعاء اليوم ({toArabicDigits(autoDay)})
            </button>
          )}
        </div>
      </div>

      {/* Clean Single-Row Action Bar */}
      <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
        <button
          type="button"
          onClick={toggleMarkRead}
          className={`${isRead ? 'btn-gold' : 'btn-primary'} flex-1 min-h-[44px] py-2 px-3.5 text-xs whitespace-nowrap`}
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{isRead ? 'تمت القراءة اليوم' : 'قراءة الدعاء'}</span>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyDua()}
            aria-label="نسخ الدعاء"
            title={copyFeedback ? 'تم النسخ' : 'نسخ الدعاء'}
            className="btn-secondary w-11 h-11 p-0 rounded-xl"
          >
            {copyFeedback ? (
              <Check className="w-4 h-4 text-emerald-700 dark:text-amber-300" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() =>
              setCardPayload({
                kind: 'dua',
                badge: `دعاء ${currentDua.dayLabel} من رمضان`,
                mainText: currentDua.text,
                sourceLabel: currentDua.theme,
                subtitle: `اليوم ${toArabicDigits(currentDua.day)} من ٣٠ · شهر رمضان المبارك`,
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
            onClick={() => void handleShareDua()}
            aria-label="مشاركة الدعاء"
            title={
              shareState === 'shared'
                ? 'تمت المشاركة'
                : shareState === 'copied'
                  ? 'تم النسخ'
                  : 'مشاركة الدعاء'
            }
            className="btn-gold w-11 h-11 p-0 rounded-xl"
          >
            {shareState !== 'idle' ? (
              <Check className="w-4 h-4" />
            ) : (
              <Share2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Swipeable 30-day Picker Bottom Sheet */}
      <BottomSheet
        open={showAllDays}
        onClose={() => setShowAllDays(false)}
        title="أدعية أيام شهر رمضان (١ – ٣٠)"
        subtitle={`المقروء: ${toArabicDigits(completedCount)} من ${toArabicDigits(30)} يوماً`}
        backLayerId="ramadan-dua-days"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
            {RAMADAN_DAILY_DUAS.map((item) => {
              const active = item.day === selectedDay;
              const done = Boolean(readDays[`${countdown.hijriYear}-${item.day}`]);
              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => {
                    selectDay(item.day);
                    setShowAllDays(false);
                  }}
                  className={`min-h-[44px] rounded-xl text-sm font-bold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] shadow-sm'
                      : done
                        ? 'border border-emerald-500/45 bg-emerald-50 dark:bg-emerald-900/30 text-emerald-900 dark:text-amber-200'
                        : 'border border-stone-200/80 dark:border-emerald-900/60 bg-stone-50 dark:bg-[#07130F] text-stone-700 dark:text-stone-200 hover:border-emerald-600/50'
                  }`}
                >
                  {toArabicDigits(item.day)}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400 text-center">
            {currentDua.dayLabel} · {currentDua.theme}
          </p>
        </div>
      </BottomSheet>

      <ShareCardModal payload={cardPayload} onClose={() => setCardPayload(null)} />
    </div>
  );
};
