import React, { useState } from 'react';
import { BookOpen, Scale, Settings } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getMadhhabGuide } from '../../data/madhahibData';

type MadhhabTab =
  | 'prayerAndTimes'
  | 'wuduAndPurity'
  | 'fastingZakatHajj'
  | 'taqibatAndAdhkar'
  | 'booksAndSources';

const SECTION_TABS: Array<{ id: MadhhabTab; label: string }> = [
  { id: 'prayerAndTimes', label: 'الصلاة والمواقيت' },
  { id: 'wuduAndPurity', label: 'الوضوء والطهارة' },
  { id: 'fastingZakatHajj', label: 'الصيام والزكاة والحج' },
  { id: 'taqibatAndAdhkar', label: 'الأذكار والتعقيبات' },
  { id: 'booksAndSources', label: 'الكتب والمصادر' },
];

export const MadhahibView: React.FC = () => {
  const { profile, setActiveSection } = useApp();
  const [activeTab, setActiveTab] = useState<MadhhabTab>('prayerAndTimes');

  const guide = getMadhhabGuide(profile.madhhab);
  const activeSectionData = guide.sections[activeTab];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* User's Chosen Madhhab Header */}
      <div className="surface-card p-4 sm:p-8 space-y-4 sm:space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-stone-100 dark:border-emerald-900/50 pb-4 sm:pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-amber-300">
              <Scale className="w-4 h-4 shrink-0" />
              <span>الموسوعة الفقهية المخصصة لمذهبك</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold text-emerald-950 dark:text-amber-200">
              {guide.name}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
              {guide.founder} · {guide.era}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 w-full lg:w-auto">
            {profile.madhhab === 'jafari' && (
              <button
                type="button"
                onClick={() => setActiveSection('haqiba')}
                className="btn-gold w-full sm:w-auto text-xs sm:text-sm"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>حقيبة المؤمن (الأدعية والزيارات)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveSection('settings')}
              className="btn-secondary w-full sm:w-auto text-xs sm:text-sm"
            >
              <Settings className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>تغيير المذهب من الإعدادات</span>
            </button>
          </div>
        </div>

        {/* Prayer Calculation & Adhan Formula specific to user's Madhhab */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 sm:gap-4">
          <div className="rounded-2xl bg-stone-50 dark:bg-[#050E0B] border border-stone-200/80 dark:border-emerald-900/50 p-4 sm:p-5 space-y-2">
            <h2 className="text-sm font-bold text-emerald-900 dark:text-amber-300">
              منهجية مواقيت الصلاة المعتمدة
            </h2>
            <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
              {guide.prayerTimeRuleNote}
            </p>
          </div>

          <div className="rounded-2xl bg-stone-50 dark:bg-[#050E0B] border border-stone-200/80 dark:border-emerald-900/50 p-4 sm:p-5 space-y-2">
            <h2 className="text-sm font-bold text-emerald-900 dark:text-amber-300">
              {guide.adhanFormula.title}
            </h2>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              {guide.adhanFormula.jurisprudentialNote}
            </p>
          </div>
        </div>

        {/* Sub-section Segmented Tabs */}
        <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-stone-100/90 dark:bg-[#050E0B] border border-stone-200/70 dark:border-emerald-900/50 w-full sm:w-fit overflow-x-auto no-scrollbar">
          {SECTION_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white shadow-sm dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold'
                  : 'text-stone-700 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-emerald-950/40'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rulings & Sources Content */}
      <div className="surface-card p-4 sm:p-8 space-y-4">
        <div>
          <h3 className="text-xl font-bold text-stone-900 dark:text-stone-100">
            {activeSectionData.title}
          </h3>
          <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
            {activeSectionData.summary}
          </p>
        </div>

        <div className="divide-y divide-stone-100 dark:divide-emerald-900/40">
          {activeSectionData.points.map((pt, idx) => (
            <div key={idx} className="py-5 space-y-2">
              <h4 className="text-base font-bold text-emerald-900 dark:text-amber-300">
                {pt.heading}
              </h4>
              <p className="text-sm sm:text-base leading-relaxed text-stone-800 dark:text-stone-200">
                {pt.detail}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5 pt-1">
                <BookOpen className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
                <span>المرجع: {pt.reference}</span>
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
