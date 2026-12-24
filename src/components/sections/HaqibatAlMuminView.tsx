import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  Heart,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Volume2,
  CheckCircle2,
  ArrowLeft,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import { useHardwareBackLayer } from '../../lib/backNavigation';
import { isJsonResponse } from '../../lib/islamicApi';
import { getKV, setKV } from '../../lib/offlineDb';
import { computeDistanceKm } from '../../lib/notificationScheduler';
import {
  createManagedAudio,
  destroyAudioElement,
  registerAudioChannel,
  stopAllAudioExcept,
  triggerHapticFeedback,
} from '../../lib/audioManager';
import {
  computeInitialBearing,
  getArabicCardinalLabel,
  HMOMEN_CATALOG,
  HMOMEN_CATEGORIES,
  HOLY_SHRINES,
  SHAK_RULINGS,
  type HmomenCatalogItem,
  type HmomenCategoryId,
  type HmomenContentPayload,
} from '../../data/hmomenData';

type HaqibaTab = 'library' | 'rakah' | 'shrines';

type RakahPrayerType = 2 | 3 | 4;

export const HaqibatAlMuminView: React.FC = () => {
  const {
    profile,
    favorites,
    toggleFavorite,
    syncLocationNow,
    locationSyncing,
  } = useApp();

  const [activeTab, setActiveTab] = useState<HaqibaTab>('library');
  const [selectedCategory, setSelectedCategory] = useState<HmomenCategoryId | 'all' | 'today'>('today');
  const [searchQuery, setSearchQuery] = useState('');

  // Reader state
  const [selectedItem, setSelectedItem] = useState<HmomenCatalogItem | null>(null);
  const [loadedContent, setLoadedContent] = useState<HmomenContentPayload | null>(null);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentError, setContentError] = useState('');
  const [fontSize, setFontSize] = useState(21);
  const [shareCopied, setShareCopied] = useState(false);

  // Embedded Audio player state for selected dua/ziyara
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const openSeqRef = useRef(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioCurrent, setAudioCurrent] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);

  // Rak'ah & Sajdah tracker state
  const [prayerRakats, setPrayerRakats] = useState<RakahPrayerType>(4);
  // steps per rakah: 0 = قيام/ركوع, 1 = السجدة الأولى, 2 = السجدة الثانية
  const [stepIndex, setStepIndex] = useState(0);

  const todayWeekday = useMemo(() => new Date().getDay(), []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return HMOMEN_CATALOG.filter((item) => {
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
        );
      }
      if (selectedCategory === 'today') {
        return item.weekday === todayWeekday || item.category === 'taqeebat';
      }
      if (selectedCategory === 'all') return true;
      return item.category === selectedCategory;
    });
  }, [selectedCategory, searchQuery, todayWeekday]);

  const stopReaderAudio = () => {
    destroyAudioElement(audioRef.current);
    audioRef.current = null;
    setIsAudioPlaying(false);
    setAudioCurrent(0);
    setAudioDuration(0);
  };

  const stopReaderAudioRef = useRef(stopReaderAudio);
  stopReaderAudioRef.current = stopReaderAudio;

  useEffect(() => {
    const unregister = registerAudioChannel('haqiba-audio', () => {
      stopReaderAudioRef.current();
    });
    return () => {
      unregister();
      stopReaderAudioRef.current();
    };
  }, []);

  useHardwareBackLayer(
    selectedItem !== null,
    () => {
      stopReaderAudio();
      setSelectedItem(null);
    },
    'haqiba-reader'
  );
  useHardwareBackLayer(
    !selectedItem && activeTab !== 'library',
    () => setActiveTab('library'),
    'haqiba-tab'
  );

  const openCatalogItem = async (item: HmomenCatalogItem) => {
    const seq = ++openSeqRef.current;
    stopReaderAudio();
    setSelectedItem(item);
    setContentError('');
    setLoadedContent(null);
    setContentLoading(true);

    const cacheKey = `hmomen_item_${item.category}_${item.id}`;
    try {
      const cached = await getKV<HmomenContentPayload>(cacheKey);
      if (seq !== openSeqRef.current) return;
      if (cached && cached.text) {
        setLoadedContent(cached);
        setContentLoading(false);
        return;
      }

      const res = await fetch(`/api/jafari/hmomen/content/${item.category}/${item.id}`);
      if (!res.ok || !isJsonResponse(res)) {
        throw new Error('تعذر جلب النص من حقيبة المؤمن حالياً');
      }
      const data = (await res.json()) as HmomenContentPayload;
      if (seq !== openSeqRef.current) return;
      setLoadedContent(data);
      await setKV(cacheKey, data);
    } catch (err) {
      if (seq !== openSeqRef.current) return;
      setContentError(err instanceof Error ? err.message : 'حدث خطأ أثناء التحميل');
    } finally {
      if (seq === openSeqRef.current) {
        setContentLoading(false);
      }
    }
  };

  const toggleItemAudio = async () => {
    const path = loadedContent?.audioPath || selectedItem?.audioPath;
    if (!path) return;

    if (audioRef.current && isAudioPlaying) {
      audioRef.current.pause();
      setIsAudioPlaying(false);
      return;
    }

    stopAllAudioExcept('haqiba-audio');

    if (!audioRef.current) {
      const audio = createManagedAudio(
        'haqiba-audio',
        `/api/jafari/hmomen/audio?path=${encodeURIComponent(path)}`
      );
      audio.onloadedmetadata = () => {
        if (audioRef.current === audio) setAudioDuration(audio.duration || 0);
      };
      audio.ontimeupdate = () => {
        if (audioRef.current === audio) setAudioCurrent(audio.currentTime || 0);
      };
      audio.onended = () => {
        if (audioRef.current === audio) setIsAudioPlaying(false);
      };
      audio.onerror = () => {
        if (audioRef.current !== audio) return;
        destroyAudioElement(audio);
        audioRef.current = null;
        setIsAudioPlaying(false);
        setContentError('تعذر تشغيل التلاوة الصوتية حالياً');
      };
      audioRef.current = audio;
    }

    const activeAudio = audioRef.current;
    try {
      await activeAudio.play();
      if (audioRef.current === activeAudio) {
        setIsAudioPlaying(true);
      }
    } catch {
      if (audioRef.current === activeAudio) {
        setIsAudioPlaying(false);
      }
    }
  };

  const handleShareText = async () => {
    if (!loadedContent) return;
    const text = `${loadedContent.title}\n\n${loadedContent.text}\n\nالمصدر: ${loadedContent.sourceAttribution}\n— تطبيق السكينة\n${OFFICIAL_APP_URL}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: loadedContent.title, text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard?.writeText(text);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      // Clipboard blocked on restricted mobile context
    }
  };

  // Rak'ah tracker computed values (3 steps per rakah: 0: قيام وركوع, 1: سجدة 1, 2: سجدة 2)
  const totalSteps = prayerRakats * 3;
  const isFinished = stepIndex >= totalSteps;
  const currentRakah = isFinished ? prayerRakats : Math.floor(stepIndex / 3) + 1;
  const currentSubStep = stepIndex % 3;

  const advanceRakahStep = () => {
    if (isFinished) {
      setStepIndex(0);
      return;
    }
    triggerHapticFeedback(
      currentSubStep === 2 ? [75, 45, 95] : 40,
      profile.vibrateEnabled !== false
    );
    setStepIndex((s) => Math.min(totalSteps, s + 1));
  };

  const stepLabel = useMemo(() => {
    if (isFinished) return 'أتممت الركعات — اقرأ التشهد والتسليم';
    if (currentSubStep === 0) {
      return currentRakah === 2
        ? 'القيام والقراءة والقنوت ثم الركوع'
        : 'القيام والقراءة ثم الركوع';
    }
    if (currentSubStep === 1) return 'السجدة الأولى (سبحان ربي الأعلى وبحمده)';
    return currentRakah === 2 && prayerRakats > 2
      ? 'السجدة الثانية ثم التشهد الأوسط'
      : 'السجدة الثانية';
  }, [isFinished, currentSubStep, currentRakah, prayerRakats]);

  const formatDuration = (sec: number) => {
    if (!Number.isFinite(sec) || sec <= 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // Strict Madhhab isolation guard (placed after all hooks)
  if (profile.madhhab !== 'jafari') {
    return null;
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header Card */}
      <div className="surface-card p-4 sm:p-8 space-y-4 sm:space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-100 dark:border-emerald-900/50 pb-4 sm:pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-amber-300">
              <Sparkles className="w-4 h-4 shrink-0" />
              <span>قسم خاص بالمذهب الجعفري</span>
            </div>
            <h1 className="text-xl sm:text-3xl font-bold text-emerald-950 dark:text-amber-200">
              حقيبة المؤمن — الأدعية والزيارات وأدوات الصلاة
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
              أوراد وأعمال الأيام، التعقيبات، الأدعية، الزيارات الشريفة، عداد الركعات، واتجاهات المراقد الشريفة — مصدر النصوص والتلاوات: منصة حقيبة المؤمن (hmomen.com) بإشراف العتبة العباسية المقدسة.
            </p>
          </div>
        </div>

        {/* Main Sub-Tabs */}
        <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-stone-100/90 dark:bg-[#050E0B] border border-stone-200/70 dark:border-emerald-900/50 w-full sm:w-fit">
          {[
            { id: 'library' as HaqibaTab, label: 'الأدعية والزيارات والتعقيبات', icon: <BookOpen className="w-4 h-4 shrink-0" /> },
            { id: 'rakah' as HaqibaTab, label: 'عداد الركعات والسجدات', icon: <CheckCircle2 className="w-4 h-4 shrink-0" /> },
            { id: 'shrines' as HaqibaTab, label: 'اتجاهات المراقد الشريفة', icon: <Compass className="w-4 h-4 shrink-0" /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`w-full sm:w-auto justify-center sm:justify-start px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-all flex items-center gap-2 cursor-pointer whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white shadow-sm dark:from-[#EBD082] dark:to-[#C89E3B] dark:text-[#05291E] font-bold'
                  : 'text-stone-700 dark:text-stone-300 hover:bg-white/70 dark:hover:bg-emerald-950/40'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: Library */}
      {activeTab === 'library' && (
        <div className="space-y-6">
          {selectedItem ? (
            /* Reader View */
            <div className="surface-card p-4 sm:p-8 space-y-4 sm:space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-emerald-900/40 pb-4">
                <button
                  type="button"
                  onClick={() => {
                    stopReaderAudio();
                    setSelectedItem(null);
                  }}
                  className="btn-secondary py-2 px-3.5 text-xs sm:text-sm"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>العودة إلى القائمة</span>
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.max(16, s - 2))}
                    className="btn-secondary w-9 h-9 p-0"
                    aria-label="تصغير الخط"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="text-xs text-stone-500 dark:text-stone-400 tabular-nums px-1">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.min(34, s + 2))}
                    className="btn-secondary w-9 h-9 p-0"
                    aria-label="تكبير الخط"
                  >
                    <Plus className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      toggleFavorite({
                        itemType: 'dua',
                        refId: `hmomen_${selectedItem.category}_${selectedItem.id}`,
                        title: selectedItem.title,
                        subtitle: 'حقيبة المؤمن (المذهب الجعفري)',
                      })
                    }
                    className="btn-secondary p-2 rounded-xl"
                    aria-label="إضافة إلى المفضلة"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        favorites.some(
                          (f) =>
                            f.itemType === 'dua' &&
                            f.refId === `hmomen_${selectedItem.category}_${selectedItem.id}`
                        )
                          ? 'fill-rose-500 text-rose-500'
                          : 'text-stone-400'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={handleShareText}
                    className="btn-secondary py-2 px-3 text-xs"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{shareCopied ? 'تم النسخ' : 'مشاركة'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
                  {selectedItem.title}
                </h2>
                <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400">
                  {selectedItem.subtitle}
                </p>
              </div>

              {/* Audio Player Bar */}
              {(loadedContent?.audioPath || selectedItem.audioPath) && (
                <div className="rounded-2xl border border-emerald-900/15 dark:border-amber-400/25 bg-emerald-50/60 dark:bg-[#050E0B] p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={toggleItemAudio}
                      className="btn-gold w-11 h-11 p-0 rounded-xl shrink-0"
                      aria-label={isAudioPlaying ? 'إيقاف مؤقت' : 'تشغيل الصوت'}
                    >
                      {isAudioPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                    <div>
                      <p className="text-sm font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-1.5">
                        <Volume2 className="w-4 h-4" />
                        <span>التلاوة الصوتية — حقيبة المؤمن</span>
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums" dir="ltr">
                        {formatDuration(audioCurrent)} / {formatDuration(audioDuration)}
                      </p>
                    </div>
                  </div>

                  {audioDuration > 0 && (
                    <input
                      type="range"
                      min={0}
                      max={Math.floor(audioDuration)}
                      value={Math.floor(audioCurrent)}
                      onChange={(e) => {
                        const t = Number(e.target.value);
                        if (audioRef.current) audioRef.current.currentTime = t;
                        setAudioCurrent(t);
                      }}
                      className="w-full sm:w-56 accent-emerald-700 dark:accent-amber-400"
                    />
                  )}
                </div>
              )}

              {/* Content Text */}
              {contentLoading ? (
                <div className="py-12 text-center text-sm text-stone-500 dark:text-stone-400">
                  جاري تحميل النص الكامل من حقيبة المؤمن...
                </div>
              ) : contentError ? (
                <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-5 text-sm text-rose-800 dark:text-rose-200 space-y-3">
                  <p>{contentError}</p>
                  <button
                    type="button"
                    onClick={() => openCatalogItem(selectedItem)}
                    className="btn-secondary text-xs"
                  >
                    إعادة المحاولة
                  </button>
                </div>
              ) : (
                loadedContent && (
                  <div className="space-y-4">
                    <div
                      className="max-w-3xl font-quran leading-[2.2] text-stone-900 dark:text-stone-100 whitespace-pre-line py-2"
                      style={{ fontSize: `${fontSize}px` }}
                    >
                      {loadedContent.text}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 pt-4 border-t border-stone-100 dark:border-emerald-900/40">
                      المصدر الموثق: {loadedContent.sourceAttribution}
                    </p>
                  </div>
                )
              )}
            </div>
          ) : (
            /* Catalog List View */
            <>
              <div className="surface-card p-4 sm:p-5 space-y-3.5 sm:space-y-4">
                <div className="relative">
                  <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث عن دعاء أو زيارة أو مناجاة (مثل: كميل، عاشوراء، الندبة، الصبح)..."
                    className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-stone-200 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#050E0B] text-sm outline-none focus:border-emerald-700"
                  />
                </div>

                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-1">
                  {HMOMEN_CATEGORIES.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory(cat.id);
                      }}
                      className={`shrink-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                        selectedCategory === cat.id && !searchQuery.trim()
                          ? 'btn-primary py-2 px-3.5'
                          : 'btn-secondary py-2 px-3.5'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map((item) => {
                  const isFav = favorites.some(
                    (f) => f.itemType === 'dua' && f.refId === `hmomen_${item.category}_${item.id}`
                  );
                  return (
                    <div
                      key={`${item.category}_${item.id}`}
                      className="surface-card p-5 flex flex-col justify-between gap-4 hover:border-emerald-700/50 dark:hover:border-amber-400/50 transition-all"
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-emerald-950 dark:text-amber-200">
                            {item.title}
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              toggleFavorite({
                                itemType: 'dua',
                                refId: `hmomen_${item.category}_${item.id}`,
                                title: item.title,
                                subtitle: 'حقيبة المؤمن (المذهب الجعفري)',
                              })
                            }
                            className="p-1.5 rounded-lg hover:bg-stone-100 dark:hover:bg-emerald-950/60 cursor-pointer shrink-0"
                            aria-label="حفظ في المفضلة"
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                isFav ? 'fill-rose-500 text-rose-500' : 'text-stone-400'
                              }`}
                            />
                          </button>
                        </div>
                        <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                          {item.subtitle}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
                        <span className="text-xs text-stone-500 dark:text-stone-400">
                          {item.audioPath ? 'نص + صوت' : 'نص مقروء'}
                        </span>
                        <button
                          type="button"
                          onClick={() => openCatalogItem(item)}
                          className="btn-primary py-2 px-4 text-xs"
                        >
                          قراءة واستماع
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Rak'ah & Sajdah Counter */}
      {activeTab === 'rakah' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
          <div className="surface-card p-4 sm:p-8 flex flex-col justify-between gap-5 sm:gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                  عداد الركعات والسجدات (مضاد للسهو)
                </h2>
                <button
                  type="button"
                  onClick={() => setStepIndex(0)}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>تصفير</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-stone-100 dark:bg-[#050E0B]">
                {[
                  { count: 2 as RakahPrayerType, label: 'ثنائية (الفجر)' },
                  { count: 3 as RakahPrayerType, label: 'ثلاثية (المغرب)' },
                  { count: 4 as RakahPrayerType, label: 'رباعية (4)' },
                ].map((p) => (
                  <button
                    key={p.count}
                    type="button"
                    onClick={() => {
                      setPrayerRakats(p.count);
                      setStepIndex(0);
                    }}
                    className={`min-h-[38px] py-2 px-1.5 rounded-lg text-[11px] sm:text-xs font-medium transition-all cursor-pointer text-center ${
                      prayerRakats === p.count
                        ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950 font-bold'
                        : 'text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Counter Circle */}
            <div className="flex flex-col items-center justify-center py-3 sm:py-4 gap-4 text-center">
              <button
                type="button"
                onClick={advanceRakahStep}
                className={`w-48 h-48 sm:w-56 sm:h-56 rounded-full border-4 flex flex-col items-center justify-center gap-2 transition-all active:scale-[0.97] cursor-pointer shadow-xl ${
                  isFinished
                    ? 'bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] border-amber-300'
                    : 'bg-gradient-to-b from-[#09644C] to-[#042D22] text-white border-amber-400/60'
                }`}
              >
                <span className="text-xs opacity-85">
                  {isFinished ? 'اكتملت الصلاة' : 'اضغط عند إتمام المرحلة'}
                </span>
                <span className="text-3xl sm:text-4xl font-bold tabular-nums">
                  {currentRakah} / {prayerRakats}
                </span>
                <span className="text-xs font-semibold px-4">
                  {isFinished ? 'اضغط للبدء من جديد' : `الركعة ${currentRakah}`}
                </span>
              </button>

              <p className="text-sm sm:text-base font-bold text-emerald-900 dark:text-amber-200">
                {stepLabel}
              </p>

              {/* Progress Blocks */}
              <div className="grid grid-cols-4 gap-2 w-full max-w-sm">
                {Array.from({ length: prayerRakats }, (_, idx) => {
                  const rNum = idx + 1;
                  const rStart = idx * 3;
                  const s1Done = stepIndex >= rStart + 2;
                  const s2Done = stepIndex >= rStart + 3;
                  return (
                    <div
                      key={rNum}
                      className={`rounded-xl border p-2.5 text-center space-y-1 ${
                        s2Done
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-600/50 text-emerald-900 dark:text-amber-200'
                          : currentRakah === rNum && !isFinished
                          ? 'border-amber-500/70 bg-amber-50/40 dark:bg-amber-950/20'
                          : 'border-stone-200 dark:border-emerald-900/40 text-stone-500'
                      }`}
                    >
                      <p className="text-xs font-bold tabular-nums">ر {rNum}</p>
                      <p className="text-[11px] tabular-nums">
                        {s2Done ? 'سجدتان ✓' : s1Done ? 'سجدة ١ ✓' : '—'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center justify-between gap-2.5 sm:gap-3 pt-2 border-t border-stone-100 dark:border-emerald-900/40">
              <button
                type="button"
                onClick={() => setStepIndex((s) => Math.max(0, s - 1))}
                disabled={stepIndex === 0}
                className="btn-secondary w-full sm:w-auto py-2.5 px-4 text-xs disabled:opacity-40"
              >
                تراجع خطوة
              </button>
              <button
                type="button"
                onClick={advanceRakahStep}
                className="btn-primary w-full sm:w-auto py-2.5 px-5 text-xs sm:text-sm"
              >
                {isFinished ? 'إعادة الصلاة' : 'انتقال للخطوة التالية'}
              </button>
            </div>
          </div>

          {/* Authentic Ja'fari Shak Rulings */}
          <div className="surface-card p-6 sm:p-8 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-emerald-950 dark:text-amber-200">
                أحكام الشك في عدد الركعات — الفقه الجعفري
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-1">
                مرجع مختصر لعلاج شكوك الصلاة اليومية وفق المشهور عند فقهاء الإمامية.
              </p>
            </div>

            <div className="divide-y divide-stone-100 dark:divide-emerald-900/40">
              {SHAK_RULINGS.map((item, idx) => (
                <div key={idx} className="py-4 space-y-1.5">
                  <h3 className="text-sm font-bold text-emerald-900 dark:text-amber-300">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm leading-relaxed text-stone-700 dark:text-stone-200">
                    {item.rule}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">
                    المصدر: {item.source}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Holy Shrines Bearings */}
      {activeTab === 'shrines' && (
        <div className="space-y-5">
          <div className="surface-card p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                بوصلة واتجاهات المراقد الشريفة من موقعك
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1">
                الحساب الفلكي والجيوديسي المباشر من {profile.city} ({profile.latitude.toFixed(2)}°، {profile.longitude.toFixed(2)}°)
              </p>
            </div>

            <button
              type="button"
              onClick={() => syncLocationNow()}
              disabled={locationSyncing}
              className="btn-primary w-full sm:w-auto text-xs sm:text-sm shrink-0"
            >
              <MapPin className="w-4 h-4 shrink-0" />
              <span>{locationSyncing ? 'جاري التحديد...' : 'تحديث موقعي عبر GPS'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {HOLY_SHRINES.map((shrine) => {
              const bearing = Math.round(
                computeInitialBearing(profile.latitude, profile.longitude, shrine.lat, shrine.lng)
              );
              const dist = Math.round(
                computeDistanceKm(profile.latitude, profile.longitude, shrine.lat, shrine.lng)
              );
              const cardinal = getArabicCardinalLabel(bearing);

              return (
                <div key={shrine.id} className="surface-card p-5 flex items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <h3 className="font-bold text-sm sm:text-base text-emerald-950 dark:text-amber-200 leading-snug">
                      {shrine.name}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {shrine.city}، {shrine.country}
                    </p>
                    <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 tabular-nums pt-1">
                      الاتجاه: {bearing}° ({cardinal}) · المسافة: {dist.toLocaleString('ar-EG')} كم
                    </p>
                  </div>

                  {/* Mini Directional Dial */}
                  <div className="w-16 h-16 rounded-full border-2 border-amber-500/50 bg-[#05291E] flex items-center justify-center shrink-0">
                    <svg viewBox="0 0 64 64" className="w-full h-full">
                      <g transform={`rotate(${bearing} 32 32)`}>
                        <polygon points="32,8 38,34 32,29 26,34" fill="#F5D782" />
                        <circle cx="32" cy="32" r="3" fill="#FFFFFF" />
                      </g>
                    </svg>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
