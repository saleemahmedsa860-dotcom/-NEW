import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  Repeat,
  Search,
  Trash2,
  CheckCircle2,
  XCircle,
  Heart,
  Volume2,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { toArabicDigits } from '../../lib/prayerEngine';
import {
  getAyahRecitationUrls,
  getReciterSurahAudioUrl,
  RECITERS,
} from '../../data/recitersAndAdhans';
import {
  createManagedAudio,
  destroyAudioElement,
  downloadAudioWithProgress,
  registerAudioChannel,
  stopAllAudioExcept,
} from '../../lib/audioManager';
import { deleteOfflineAudioBlob, listOfflineAudioMeta } from '../../lib/offlineDb';
import type { ReciterInfo } from '../../types/islamic';

export const RecitersView: React.FC = () => {
  const {
    quranSurahs,
    selectedReciter,
    setSelectedReciterById,
    player,
    playSurahAudio,
    togglePlayPause,
    setPlaybackRate,
    setRepeatSurah,
    favorites,
    toggleFavorite,
    bulkAudioDownload,
    offlineAudioVersion,
    startBulkReciterDownload,
    cancelBulkReciterDownload,
    clearReciterOfflineAudio,
    notifyOfflineAudioChanged,
  } = useApp();

  const [downloadedKeys, setDownloadedKeys] = useState<Set<string>>(new Set());
  const [downloadProgress, setDownloadProgress] = useState<Record<string, { pct: number; mb: string }>>({});
  const [downloadError, setDownloadError] = useState('');
  const abortControllers = useRef<Record<string, AbortController>>({});
  const [reciterQuery, setReciterQuery] = useState('');
  const [reciterFilter, setReciterFilter] = useState<'all' | 'fav' | 'heritage'>('all');
  const [surahQuery, setSurahQuery] = useState('');
  const [onlyDownloadedFilter, setOnlyDownloadedFilter] = useState(false);

  // Ayah-by-Ayah Recitation Player state
  const [ayahModeSurah, setAyahModeSurah] = useState<number>(1);
  const [ayahRepeatCount, setAyahRepeatCount] = useState<number>(1); // 1, 3, 5, 0 (infinite)
  const [currentAyahIdx, setCurrentAyahIdx] = useState<number>(0);
  const [ayahPlaying, setAyahPlaying] = useState<boolean>(false);
  const ayahAudioRef = useRef<HTMLAudioElement | null>(null);
  const repeatCounterRef = useRef<number>(0);

  const stopAyahLoop = () => {
    destroyAudioElement(ayahAudioRef.current);
    ayahAudioRef.current = null;
    setAyahPlaying(false);
  };

  const stopAyahLoopRef = useRef(stopAyahLoop);
  stopAyahLoopRef.current = stopAyahLoop;

  const refreshDownloaded = async () => {
    const list = await listOfflineAudioMeta();
    const keys = new Set(list.filter((i) => i.category === 'reciter').map((i) => i.key));
    setDownloadedKeys(keys);
  };

  useEffect(() => {
    void refreshDownloaded();
  }, [offlineAudioVersion]);

  useEffect(() => {
    const controllers = abortControllers.current;
    const unregister = registerAudioChannel('reciters-ayah', () => {
      stopAyahLoopRef.current();
    });
    return () => {
      unregister();
      stopAyahLoopRef.current();
      Object.values(controllers).forEach((ctrl) => ctrl.abort());
    };
  }, []);

  useEffect(() => {
    stopAyahLoopRef.current();
    if (
      selectedReciter.availableSurahs?.length &&
      !selectedReciter.availableSurahs.includes(ayahModeSurah)
    ) {
      setAyahModeSurah(selectedReciter.availableSurahs[0]);
      setCurrentAyahIdx(0);
    }
  }, [selectedReciter.id, selectedReciter.availableSurahs, ayahModeSurah]);

  const currentSurahObj = useMemo(
    () => quranSurahs.find((s) => s.number === ayahModeSurah),
    [quranSurahs, ayahModeSurah]
  );

  const totalAvailableForSelected = selectedReciter.availableSurahs?.length || 114;

  const downloadedCountForSelected = useMemo(() => {
    const prefix = `reciter:${selectedReciter.id}:`;
    let count = 0;
    downloadedKeys.forEach((k) => {
      if (k.startsWith(prefix)) count++;
    });
    return count;
  }, [downloadedKeys, selectedReciter.id]);

  const displayedSurahs = useMemo(() => {
    let base = !selectedReciter.availableSurahs?.length
      ? quranSurahs
      : quranSurahs.filter((s) => new Set(selectedReciter.availableSurahs).has(s.number));
    if (onlyDownloadedFilter) {
      base = base.filter((s) => downloadedKeys.has(`reciter:${selectedReciter.id}:${s.number}`));
    }
    const q = surahQuery.trim();
    if (!q) return base;
    return base.filter(
      (s) => s.name.includes(q) || String(s.number) === q || toArabicDigits(s.number).includes(q)
    );
  }, [quranSurahs, selectedReciter, surahQuery, onlyDownloadedFilter, downloadedKeys]);

  const displayedReciters = useMemo(() => {
    const favSet = new Set(
      favorites.filter((f) => f.itemType === 'reciter').map((f) => f.refId)
    );
    const q = reciterQuery.trim();
    return RECITERS.filter((r) => {
      if (reciterFilter === 'fav' && !favSet.has(r.id)) return false;
      if (reciterFilter === 'heritage' && !r.availableSurahs?.length) return false;
      if (q && !r.name.includes(q) && !r.style.includes(q) && !r.country.includes(q)) return false;
      return true;
    }).sort((a, b) => {
      const aFav = favSet.has(a.id) ? 1 : 0;
      const bFav = favSet.has(b.id) ? 1 : 0;
      return bFav - aFav;
    });
  }, [favorites, reciterFilter, reciterQuery]);

  const playAyahAtIndex = (idx: number, surahNum = ayahModeSurah, repLimit = ayahRepeatCount) => {
    if (selectedReciter.hasDedicatedAyahEdition === false) {
      stopAyahLoop();
      return;
    }
    const surah = quranSurahs.find((s) => s.number === surahNum);
    if (!surah || !surah.ayahs[idx]) {
      stopAyahLoop();
      return;
    }
    stopAllAudioExcept('reciters-ayah');
    destroyAudioElement(ayahAudioRef.current);
    ayahAudioRef.current = null;

    const ayah = surah.ayahs[idx];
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
      setAyahPlaying(false);
      return;
    }

    let candidateIdx = 0;
    const audio = createManagedAudio('reciters-ayah', candidates[0]);
    audio.playbackRate = player.playbackRate;
    ayahAudioRef.current = audio;
    setCurrentAyahIdx(idx);
    setAyahPlaying(true);

    const tryNextSource = () => {
      if (ayahAudioRef.current !== audio) return;
      candidateIdx += 1;
      if (candidateIdx < candidates.length) {
        audio.src = candidates[candidateIdx];
        audio.playbackRate = player.playbackRate;
        audio.play().catch(tryNextSource);
      } else {
        destroyAudioElement(audio);
        ayahAudioRef.current = null;
        setAyahPlaying(false);
      }
    };

    audio.onended = () => {
      if (ayahAudioRef.current !== audio) return;
      repeatCounterRef.current += 1;
      if (repLimit === 0 || repeatCounterRef.current < repLimit) {
        playAyahAtIndex(idx, surahNum, repLimit);
      } else {
        repeatCounterRef.current = 0;
        if (idx + 1 < surah.ayahs.length) {
          playAyahAtIndex(idx + 1, surahNum, repLimit);
        } else {
          destroyAudioElement(audio);
          ayahAudioRef.current = null;
          setAyahPlaying(false);
        }
      }
    };
    audio.onerror = tryNextSource;
    audio.play().catch(tryNextSource);
  };

  const toggleAyahByAyah = () => {
    if (ayahPlaying && ayahAudioRef.current) {
      stopAyahLoop();
    } else {
      repeatCounterRef.current = 0;
      playAyahAtIndex(currentAyahIdx);
    }
  };

  const handleDownloadSurah = async (reciter: ReciterInfo, surahNumber: number, surahName: string) => {
    const key = `reciter:${reciter.id}:${surahNumber}`;
    const controller = new AbortController();
    abortControllers.current[key] = controller;
    setDownloadError('');
    setDownloadProgress((p) => ({ ...p, [key]: { pct: 1, mb: '0.0' } }));

    try {
      const url = getReciterSurahAudioUrl(reciter, surahNumber);
      await downloadAudioWithProgress(
        key,
        url,
        {
          category: 'reciter',
          title: `${reciter.name} — ${surahName}`,
          reciterId: reciter.id,
          surahNumber,
        },
        (pct, loaded) => {
          setDownloadProgress((p) => ({
            ...p,
            [key]: { pct, mb: (loaded / (1024 * 1024)).toFixed(1) },
          }));
        },
        controller.signal
      );
      await refreshDownloaded();
      notifyOfflineAudioChanged();
    } catch (err) {
      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (!isAbort) {
        setDownloadError(`تعذر تنزيل ${surahName} بصوت ${reciter.name}. تحقق من الاتصال وحاول مجدداً.`);
      }
    } finally {
      delete abortControllers.current[key];
      setDownloadProgress((p) => {
        const next = { ...p };
        delete next[key];
        return next;
      });
    }
  };

  const cancelDownload = (key: string) => {
    abortControllers.current[key]?.abort();
  };

  const removeOfflineSurah = async (key: string) => {
    await deleteOfflineAudioBlob(key);
    await refreshDownloaded();
    notifyOfflineAudioChanged();
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Reciter Selection */}
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
              القراء والتلاوات القرآنية
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1">
              اختر القارئ للاستماع المباشر أو تحميل السور للعمل دون إنترنت.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-stone-100 dark:bg-[#07110E] rounded-xl self-start sm:self-auto">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'fav', label: 'المفضلة' },
                { id: 'heritage', label: 'تراثية' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setReciterFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  reciterFilter === tab.id
                    ? 'bg-white dark:bg-emerald-900 text-emerald-950 dark:text-amber-200 shadow-xs'
                    : 'text-stone-600 dark:text-stone-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={reciterQuery}
            onChange={(e) => setReciterQuery(e.target.value)}
            placeholder="ابحث عن قارئ أو بلد أو رواية..."
            className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] pr-10 pl-3 py-2 text-xs sm:text-sm text-stone-900 dark:text-stone-100"
          />
        </div>

        {downloadError && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-2">
            {downloadError}
          </p>
        )}

        {displayedReciters.length === 0 ? (
          <p className="text-xs sm:text-sm text-stone-500 text-center py-6">
            لا يوجد قراء مطابقون لهذا التصفية.
          </p>
        ) : (
          <div className="flex overflow-x-auto snap-x gap-2.5 pb-1 no-scrollbar sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-3 sm:overflow-visible">
            {displayedReciters.map((r) => {
              const active = selectedReciter.id === r.id;
              const isFav = favorites.some((f) => f.itemType === 'reciter' && f.refId === r.id);
              return (
                <div
                  key={r.id}
                  onClick={() => setSelectedReciterById(r.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setSelectedReciterById(r.id)}
                  className={`min-w-[235px] shrink-0 snap-start sm:min-w-0 cursor-pointer rounded-2xl border p-3.5 sm:p-4 flex items-start justify-between gap-2 transition-colors ${
                    active
                      ? 'border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/60 dark:border-amber-400/70'
                      : 'border-stone-200 dark:border-emerald-900/50 hover:bg-stone-50 dark:hover:bg-emerald-950/30'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="font-bold text-sm sm:text-base text-stone-900 dark:text-stone-100 truncate">
                        {r.name}
                      </p>
                      {active && (
                        <span className="text-[11px] font-semibold text-emerald-800 dark:text-amber-300">
                          · المختار
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 truncate">
                      {r.style} · {r.country}
                    </p>
                    <p className="text-[11px] text-emerald-800 dark:text-amber-300 mt-1 tabular-nums">
                      {r.availableSurahs?.length
                        ? `مختارة (${toArabicDigits(r.availableSurahs.length)} سور) ≈ ${toArabicDigits(r.approxTotalMb)} م.ب`
                        : `المصحف الكامل ≈ ${toArabicDigits(r.approxTotalMb)} م.ب`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite({
                        itemType: 'reciter',
                        refId: r.id,
                        title: r.name,
                        subtitle: r.style,
                      });
                    }}
                    aria-label="تفضيل القارئ"
                    className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-stone-200/50 dark:hover:bg-emerald-900/50 shrink-0 cursor-pointer"
                  >
                    <Heart
                      className={`w-4 h-4 ${
                        isFav ? 'fill-rose-500 text-rose-500' : 'text-stone-400'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Ayah-by-Ayah Memorization & Repeat Mode */}
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-2">
              <Volume2 className="w-4 h-4 shrink-0" />
              <span>التلاوة آية بآية وتكرار الحفظ — {selectedReciter.name}</span>
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              يدعم الاستماع بالخلفية والتحكم من شاشة القفل عبر Media Session API.
            </p>
            {selectedReciter.hasDedicatedAyahEdition === false ? (
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                تسجيلات الشيخ {selectedReciter.name} متوفرة كتلاوات سور كاملة بصوته في القائمة أدناه (لا يتوفر تقطيع آية بآية لهذا الصوت التراثي).
              </p>
            ) : null}
          </div>

          {selectedReciter.hasDedicatedAyahEdition === false ? (
            <div className="flex flex-wrap items-center gap-2">
              {displayedSurahs[0] && (() => {
                const firstSurah = displayedSurahs[0];
                const isFirstPlaying =
                  player.isPlaying &&
                  player.reciter.id === selectedReciter.id &&
                  player.surahNumber === firstSurah.number;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (isFirstPlaying) {
                        togglePlayPause();
                      } else {
                        void playSurahAudio(selectedReciter, firstSurah.number, firstSurah.name);
                      }
                    }}
                    className={isFirstPlaying ? 'btn-gold py-2 px-4 text-xs sm:text-sm' : 'btn-primary py-2 px-4 text-xs sm:text-sm'}
                  >
                    {isFirstPlaying ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
                    <span>
                      {isFirstPlaying
                        ? `إيقاف ${firstSurah.name}`
                        : `تشغيل ${firstSurah.name} بصوت ${selectedReciter.name}`}
                    </span>
                  </button>
                );
              })()}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
              <select
                value={ayahModeSurah}
                onChange={(e) => {
                  setAyahModeSurah(Number(e.target.value));
                  setCurrentAyahIdx(0);
                  stopAyahLoop();
                }}
                className="w-full sm:w-auto min-w-0 min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-3 py-2 text-xs sm:text-sm"
              >
                {quranSurahs.map((s) => (
                  <option key={s.number} value={s.number}>
                    {s.number}. {s.name}
                  </option>
                ))}
              </select>

              <select
                value={ayahRepeatCount}
                onChange={(e) => setAyahRepeatCount(Number(e.target.value))}
                className="w-full sm:w-auto min-w-0 min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-3 py-2 text-xs sm:text-sm"
              >
                <option value={1}>بدون تكرار</option>
                <option value={3}>تكرار الآية 3 مرات</option>
                <option value={5}>تكرار الآية 5 مرات</option>
                <option value={0}>تكرار مستمر للآية</option>
              </select>

              <button
                type="button"
                onClick={toggleAyahByAyah}
                className="btn-primary w-full sm:w-auto py-2 px-4 text-xs sm:text-sm"
              >
                {ayahPlaying ? <Pause className="w-4 h-4 shrink-0" /> : <Play className="w-4 h-4 shrink-0" />}
                <span>{ayahPlaying ? 'إيقاف الآية' : 'تشغيل آية بآية'}</span>
              </button>
            </div>
          )}
        </div>

        {selectedReciter.hasDedicatedAyahEdition !== false &&
          currentSurahObj &&
          currentSurahObj.ayahs[currentAyahIdx] && (
            <div className="rounded-2xl bg-[#FFFDF7] dark:bg-[#050E0B] border border-amber-200/70 dark:border-emerald-900/50 p-4 text-center space-y-1">
              <p className="font-quran text-xl sm:text-2xl text-stone-900 dark:text-stone-100 leading-loose">
                ﴿{currentSurahObj.ayahs[currentAyahIdx].text}﴾
              </p>
              <p className="text-xs text-emerald-800 dark:text-amber-300 tabular-nums">
                {currentSurahObj.name} — الآية {currentSurahObj.ayahs[currentAyahIdx].numberInSurah} من {currentSurahObj.ayahs.length}
              </p>
            </div>
          )}
      </div>

      {/* Global Surah Playback Speed & Repeat Strip */}
      <div className="surface-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs sm:text-sm">
          <span className="font-bold text-emerald-900 dark:text-amber-200">سرعة التلاوة والتكرار:</span>
          <span className="mr-2 text-stone-500">
            {player.surahName} ({player.reciter.name})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
            <button
              key={rate}
              type="button"
              onClick={() => setPlaybackRate(rate)}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-medium tabular-nums cursor-pointer ${
                player.playbackRate === rate
                  ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                  : 'bg-stone-100 dark:bg-[#07110E] text-stone-700 dark:text-stone-300'
              }`}
              dir="ltr"
            >
              {rate}x
            </button>
          ))}
          <button
            type="button"
            onClick={() => setRepeatSurah(!player.repeatSurah)}
            className={`min-h-[34px] flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer ${
              player.repeatSurah
                ? 'bg-amber-100 text-amber-950 dark:bg-amber-400/20 dark:text-amber-200'
                : 'bg-stone-100 dark:bg-[#07110E] text-stone-600 dark:text-stone-300'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            <span>تكرار السورة</span>
          </button>
        </div>
      </div>

      {/* One-Tap Bulk Offline Download Panel for Selected Reciter */}
      {(() => {
        const isBulkActive =
          bulkAudioDownload &&
          !bulkAudioDownload.finished &&
          !bulkAudioDownload.cancelled;
        const isThisReciterBulkActive =
          isBulkActive && bulkAudioDownload?.reciterId === selectedReciter.id;
        const bulkPct =
          bulkAudioDownload && bulkAudioDownload.total > 0
            ? Math.round((bulkAudioDownload.completed / bulkAudioDownload.total) * 100)
            : 0;
        const allSurahsOffline = downloadedCountForSelected >= totalAvailableForSelected;

        return (
          <div className="surface-card p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-0.5">
                <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-2">
                  <WifiOff className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                  <span>الاستماع بدون إنترنت — {selectedReciter.name}</span>
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                  {allSurahsOffline
                    ? `جميع السور (${toArabicDigits(totalAvailableForSelected)}) محفوظة على جهازك وتعمل بدون إنترنت ✓`
                    : `المحفوظة حالياً: ${toArabicDigits(downloadedCountForSelected)} من ${toArabicDigits(totalAvailableForSelected)} سورة · الحجم الكامل ≈ ${toArabicDigits(selectedReciter.approxTotalMb)} م.ب`}
                </p>
              </div>
              {downloadedCountForSelected > 0 && !isThisReciterBulkActive && (
                <button
                  type="button"
                  onClick={() => void clearReciterOfflineAudio(selectedReciter.id)}
                  className="btn-secondary self-start sm:self-auto min-h-[38px] px-3 py-1.5 text-xs text-rose-600"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>حذف المحفوظة</span>
                </button>
              )}
            </div>

            {isThisReciterBulkActive && bulkAudioDownload ? (
              <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-emerald-950 dark:text-amber-200 truncate">
                    جاري تنزيل: {bulkAudioDownload.currentSurahName || '...'}
                  </span>
                  <span className="font-bold text-emerald-800 dark:text-amber-300 tabular-nums shrink-0">
                    {toArabicDigits(bulkAudioDownload.completed)} / {toArabicDigits(bulkAudioDownload.total)} ({toArabicDigits(bulkPct)}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-emerald-950 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B] transition-all duration-300"
                    style={{ width: `${bulkPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-500 dark:text-stone-400">
                    يمكنك التصفح بحرية أثناء استمرار التحميل بالخلفية
                  </span>
                  <button
                    type="button"
                    onClick={cancelBulkReciterDownload}
                    className="btn-secondary min-h-[36px] px-3 py-1 text-xs text-rose-600"
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>إيقاف</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                {!allSurahsOffline && (
                  <button
                    type="button"
                    disabled={Boolean(isBulkActive)}
                    onClick={() => void startBulkReciterDownload(selectedReciter, 'all')}
                    className="btn-gold flex-1 sm:flex-initial min-h-[44px] px-4 py-2 text-xs sm:text-sm"
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>
                      تنزيل كل السور بنقرة واحدة ({toArabicDigits(totalAvailableForSelected)})
                    </span>
                  </button>
                )}

                {!selectedReciter.availableSurahs?.length && !allSurahsOffline && (
                  <button
                    type="button"
                    disabled={Boolean(isBulkActive)}
                    onClick={() => void startBulkReciterDownload(selectedReciter, 'juz30')}
                    className="btn-secondary min-h-[44px] px-3.5 py-2 text-xs"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>جزء عمّ فقط (٣٧ سورة)</span>
                  </button>
                )}
              </div>
            )}

            {isBulkActive && !isThisReciterBulkActive && bulkAudioDownload && (
              <p className="text-xs text-emerald-800 dark:text-amber-300">
                يجري حالياً تحميل تلاوات {bulkAudioDownload.reciterName} ({toArabicDigits(bulkAudioDownload.completed)}/{toArabicDigits(bulkAudioDownload.total)}).
              </p>
            )}

            {bulkAudioDownload?.finished && bulkAudioDownload.reciterId === selectedReciter.id && (
              <p className="text-xs font-medium text-emerald-800 dark:text-amber-300">
                اكتمل حفظ {toArabicDigits(bulkAudioDownload.completed)} من {toArabicDigits(bulkAudioDownload.total)} سورة للعمل بدون إنترنت ✓
                {bulkAudioDownload.failed > 0 &&
                  ` (تعذر ${toArabicDigits(bulkAudioDownload.failed)} — يمكنك الضغط مجدداً لإكمالها)`}
              </p>
            )}
          </div>
        );
      })()}

      {/* Available Surahs List for Selected Reciter */}
      <div className="surface-card divide-y divide-stone-100 dark:divide-emerald-900/40 overflow-hidden">
        <div className="p-3.5 sm:p-4 bg-stone-50/60 dark:bg-[#07110E]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <div className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-amber-200">
              {selectedReciter.availableSurahs?.length
                ? `التسجيلات التراثية (${toArabicDigits(displayedSurahs.length)} سور)`
                : `سور المصحف المرتل (${toArabicDigits(displayedSurahs.length)})`}
            </div>
            {downloadedCountForSelected > 0 && (
              <button
                type="button"
                onClick={() => setOnlyDownloadedFilter((v) => !v)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                  onlyDownloadedFilter
                    ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                    : 'bg-white dark:bg-[#0B1914] border border-stone-200 dark:border-emerald-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                المحفوظة فقط ({toArabicDigits(downloadedCountForSelected)})
              </button>
            )}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={surahQuery}
              onChange={(e) => setSurahQuery(e.target.value)}
              placeholder="ابحث باسم السورة أو رقمها..."
              className="w-full min-h-[38px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-white dark:bg-[#0B1914] pr-9 pl-3 py-1.5 text-xs text-stone-900 dark:text-stone-100"
            />
          </div>
        </div>
        {displayedSurahs.map((surah) => {
          const dlKey = `reciter:${selectedReciter.id}:${surah.number}`;
          const isDownloaded = downloadedKeys.has(dlKey);
          const dlState = downloadProgress[dlKey];
          const surahLabel = selectedReciter.surahLabels?.[surah.number];
          const isThisPlaying =
            player.isPlaying &&
            player.reciter.id === selectedReciter.id &&
            player.surahNumber === surah.number;

          return (
            <div
              key={surah.number}
              className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 hover:bg-stone-50/70 dark:hover:bg-emerald-950/30"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-900/40 text-emerald-900 dark:text-amber-300 font-bold text-xs flex items-center justify-center tabular-nums shrink-0">
                  {surah.number}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold text-sm sm:text-base text-stone-900 dark:text-stone-100 truncate">
                    {surah.name}
                  </p>
                  {surahLabel && (
                    <p className="text-xs text-emerald-800 dark:text-amber-300 truncate mt-0.5">
                      {surahLabel}
                    </p>
                  )}
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    {surah.ayahs.length} آية · {surah.revelationType === 'Meccan' ? 'مكية' : 'مدنية'}
                    {isDownloaded && ' · محفوظة على الجهاز'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    if (isThisPlaying) togglePlayPause();
                    else playSurahAudio(selectedReciter, surah.number, surah.name);
                  }}
                  className={isThisPlaying ? 'btn-gold w-full sm:w-auto px-3.5 py-2 text-xs' : 'btn-primary w-full sm:w-auto px-3.5 py-2 text-xs'}
                >
                  {isThisPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0" />}
                  <span>{isThisPlaying ? 'إيقاف' : 'تشغيل'}</span>
                </button>

                {dlState ? (
                  <div className="flex items-center justify-center gap-2 text-xs text-emerald-800 dark:text-amber-300 tabular-nums">
                    <span>{dlState.pct}% ({dlState.mb} م.ب)</span>
                    <button
                      type="button"
                      onClick={() => cancelDownload(dlKey)}
                      className="text-rose-600 p-1 cursor-pointer"
                      title="إلغاء التنزيل"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                ) : isDownloaded ? (
                  <div className="flex items-center justify-center sm:justify-end gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                    <button
                      type="button"
                      onClick={() => removeOfflineSurah(dlKey)}
                      className="btn-secondary flex-1 sm:flex-initial py-2 px-3 text-xs text-rose-600"
                      title="حذف من التخزين"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span className="sm:hidden">حذف</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDownloadSurah(selectedReciter, surah.number, surah.name)}
                    className="btn-secondary w-full sm:w-auto px-3 py-2 text-xs"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>تنزيل</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
