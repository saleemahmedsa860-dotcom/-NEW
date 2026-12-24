import React from 'react';
import { HeartHandshake, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PRAYER_LABELS } from '../lib/prayerEngine';
import { BottomSheet } from './BottomSheet';

export const PostAdhanDuaSheet: React.FC = () => {
  const { postAdhanDuaPrayer, dismissPostAdhanDua, profile, setActiveSection } = useApp();

  const prayerLabel = postAdhanDuaPrayer ? PRAYER_LABELS[postAdhanDuaPrayer] : '';

  return (
    <BottomSheet
      open={Boolean(postAdhanDuaPrayer)}
      onClose={dismissPostAdhanDua}
      title="دعاء ما بعد الأذان"
      subtitle={prayerLabel ? `عقب أذان صلاة ${prayerLabel} · ${profile.city}` : undefined}
      maxWidthClass="sm:max-w-lg"
      backLayerId="post-adhan-dua"
    >
      <div className="p-4 sm:p-5 space-y-4">
        <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/45 p-4 space-y-3">
          <p className="font-quran text-xl sm:text-2xl leading-[2.1] text-emerald-950 dark:text-amber-100">
            «اللَّهُمَّ رَبَّ هَذِهِ الدَّعْوَةِ التَّامَّةِ، وَالصَّلَاةِ الْقَائِمَةِ، آتِ مُحَمَّدًا
            الْوَسِيلَةَ وَالْفَضِيلَةَ، وَابْعَثْهُ مَقَامًا مَحْمُودًا الَّذِي وَعَدْتَهُ»
          </p>
          <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
            يُستحب الدعاء بين الأذان والإقامة؛ فالدعاء حينها مستجاب بإذن الله.
          </p>
        </div>

        {profile.madhhab === 'jafari' && (
          <div className="rounded-2xl border border-amber-300/50 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-900/15 p-3.5 space-y-1">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
              ذكر مستحب بعد الأذان (المذهب الجعفري)
            </p>
            <p className="font-quran text-base sm:text-lg leading-relaxed text-stone-800 dark:text-amber-100">
              «اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ، وَاجْعَلْ قَلْبِي بَارًّا، وَعَيْشِي
              قَارًّا، وَرِزْقِي دَارًّا، وَاجْعَلْ لِي عِنْدَ قَبْرِ نَبِيِّكَ مُسْتَقَرًّا وَقَرَارًا»
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              dismissPostAdhanDua();
              setActiveSection('adhkar');
            }}
            className="btn-primary min-h-[44px] py-2.5 text-xs sm:text-sm"
          >
            <HeartHandshake className="w-4 h-4 shrink-0" />
            <span>أذكار الصلاة</span>
          </button>
          <button
            type="button"
            onClick={() => {
              dismissPostAdhanDua();
              setActiveSection('tasbih');
            }}
            className="btn-gold min-h-[44px] py-2.5 text-xs sm:text-sm"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>فتح المسبحة</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
};
