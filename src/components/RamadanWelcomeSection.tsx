import React, { useMemo, useState } from 'react';
import { BookOpen, MoonStar, Share2 } from 'lucide-react';
import {
  computeRamadanCountdown,
  formatTimeArabic,
  toArabicDigits,
} from '../lib/prayerEngine';
import { OFFICIAL_APP_URL } from '../lib/appConfig';

interface RamadanHeroCountdownProps {
  now: Date;
  fajrTime: Date;
  maghribTime: Date;
  city: string;
  onOpenQuran: () => void;
}

export const RamadanHeroCountdown: React.FC<RamadanHeroCountdownProps> = ({
  now,
  fajrTime,
  maghribTime,
  city,
  onOpenQuran,
}) => {
  const [shareCopied, setShareCopied] = useState(false);

  const info = useMemo(() => computeRamadanCountdown(now), [now]);

  const handleShareRamadan = async () => {
    const shareText = info.isRamadan
      ? `رمضان كريم ومبارك عليكم الشهر الفضيل! نحن اليوم في ${toArabicDigits(info.ramadanDay ?? 1)} رمضان ${toArabicDigits(info.hijriYear)} هـ.\nتقبّل الله منا ومنكم الصيام والقيام وصالح الأعمال — تطبيق السكينة\n${OFFICIAL_APP_URL}`
      : `أهلاً بشهر الخير 🌙 تبقّى على شهر رمضان المبارك (${info.targetHijriLabel}) ${toArabicDigits(info.daysLeft)} يوماً و${toArabicDigits(info.hoursLeft)} ساعة.\nاللهم بارك لنا في رجب وشعبان وبلّغنا رمضان لا فاقدين ولا مفقودين — تطبيق السكينة\n${OFFICIAL_APP_URL}`;

    if (navigator.share) {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(shareText);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const ramadanProgressPct =
    info.isRamadan && info.ramadanDay
      ? Math.min(100, Math.round((info.ramadanDay / info.ramadanTotalDays) * 100))
      : 0;

  if (!info.isRamadan) {
    return (
      <div className="rounded-xl border border-amber-300/20 bg-black/20 backdrop-blur-md px-3 py-2 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 min-w-0 text-amber-200/95 font-semibold">
          <MoonStar className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            رمضان المبارك بعد {toArabicDigits(info.daysLeft)} يوماً
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenQuran}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-50 hover:text-amber-200 whitespace-nowrap shrink-0 cursor-pointer py-1 px-2 rounded-lg bg-white/10 hover:bg-white/15 transition-colors"
        >
          <span>زاد رمضان</span>
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-300/25 bg-black/25 backdrop-blur-md p-3 sm:p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-amber-300">
            <MoonStar className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {`أهلاً رمضان — اليوم ${toArabicDigits(info.ramadanDay ?? 1)} (${toArabicDigits(info.hijriYear)} هـ)`}
            </span>
          </div>
          <p className="text-[11px] text-emerald-100/80 mt-0.5 truncate">
            {`الإمساك ${formatTimeArabic(fajrTime)} · الإفطار ${formatTimeArabic(maghribTime)} (${city})`}
          </p>
        </div>

        {/* Compact Live Countdown Strip */}
        <div className="grid grid-cols-4 gap-1.5 shrink-0">
          {[
            { label: 'يوم', value: toArabicDigits(info.daysLeft) },
            { label: 'ساعة', value: toArabicDigits(String(info.hoursLeft).padStart(2, '0')) },
            { label: 'دقيقة', value: toArabicDigits(String(info.minutesLeft).padStart(2, '0')) },
            { label: 'ثانية', value: toArabicDigits(String(info.secondsLeft).padStart(2, '0')) },
          ].map((unit, idx) => (
            <div
              key={unit.label}
              className={`rounded-xl border px-2 py-1.5 text-center min-w-[48px] sm:min-w-[54px] ${
                idx === 0
                  ? 'border-amber-300/60 bg-amber-300/15'
                  : 'border-white/15 bg-white/5'
              }`}
            >
              <p className="text-sm sm:text-base font-bold text-amber-200 tabular-nums leading-none">
                {unit.value}
              </p>
              <p className="text-[10px] text-emerald-100/80 mt-0.5">{unit.label}</p>
            </div>
          ))}
        </div>
      </div>

      {info.ramadanDay && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] text-amber-200/85 tabular-nums">
            <span>تقدم الشهر المبارك</span>
            <span>
              {toArabicDigits(info.ramadanDay)} / {toArabicDigits(info.ramadanTotalDays)} ({toArabicDigits(ramadanProgressPct)}٪)
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-gradient-to-l from-[#F5DE95] to-[#C99B3B] transition-all duration-300"
              style={{ width: `${ramadanProgressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Quiet Integrated Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-xs">
        <button
          type="button"
          onClick={onOpenQuran}
          className="inline-flex items-center gap-1.5 font-semibold text-amber-200 hover:text-amber-100 cursor-pointer py-1"
        >
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>فتح زاد رمضان والختمة والإمساكية</span>
        </button>

        <button
          type="button"
          onClick={() => void handleShareRamadan()}
          className="inline-flex items-center gap-1.5 text-emerald-100/90 hover:text-amber-200 cursor-pointer py-1 whitespace-nowrap"
        >
          <Share2 className="w-3.5 h-3.5 shrink-0" />
          <span>{shareCopied ? 'تم نسخ التهنئة ✓' : 'مشاركة التهنئة'}</span>
        </button>
      </div>
    </div>
  );
};
