import React, { useEffect, useState } from 'react';
import { Download, HardDrive, Mic, Trash2, CheckCircle2, WifiOff, XCircle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { RECITERS } from '../../data/recitersAndAdhans';
import { fetchTafsirSurah } from '../../lib/islamicApi';
import { toArabicDigits } from '../../lib/prayerEngine';
import {
  clearAllOfflineDownloads,
  deleteOfflineAudioBlob,
  getStorageBreakdown,
  listOfflineAudioMeta,
  saveCachedTafsirBatch,
} from '../../lib/offlineDb';

interface AudioMetaItem {
  key: string;
  category: 'reciter' | 'adhan';
  title: string;
  sizeBytes: number;
  downloadedAt: number;
}

export const OfflineManagerView: React.FC = () => {
  const {
    quranSurahs,
    quranOfflineBytes,
    quranDownloadProgress,
    quranError,
    downloadFullQuran,
    selectedReciter,
    bulkAudioDownload,
    offlineAudioVersion,
    startBulkReciterDownload,
    cancelBulkReciterDownload,
    notifyOfflineAudioChanged,
  } = useApp();
  const [packReciterId, setPackReciterId] = useState(selectedReciter.id);
  const [breakdown, setBreakdown] = useState({
    quranBytes: 0,
    tafsirCount: 0,
    audioBytes: 0,
    audioCount: 0,
  });
  const [audioItems, setAudioItems] = useState<AudioMetaItem[]>([]);
  const [tafsirPackProgress, setTafsirPackProgress] = useState<number | null>(null);
  const [tafsirPackMessage, setTafsirPackMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const refreshStats = async () => {
    const [b, list] = await Promise.all([getStorageBreakdown(), listOfflineAudioMeta()]);
    setBreakdown(b);
    setAudioItems(list);
  };

  useEffect(() => {
    void refreshStats();
  }, [quranSurahs.length, quranOfflineBytes, offlineAudioVersion]);

  const downloadBasicTafsirPack = async () => {
    setTafsirPackProgress(0);
    setTafsirPackMessage(null);
    // Download Tafsir Al-Muyassar (id: 16) for Juz Amma (Surahs 78-114) + Al-Fatiha (1)
    const surahIds = [1, ...Array.from({ length: 37 }, (_, i) => 78 + i)];
    let okCount = 0;
    for (let i = 0; i < surahIds.length; i++) {
      const sNum = surahIds[i];
      try {
        const verses = await fetchTafsirSurah('16', sNum);
        const batch = Object.entries(verses).map(([ayahKey, text]) => ({
          key: `16:${ayahKey}`,
          resourceId: '16',
          ayahKey,
          text,
          sourceName: 'التفسير الميسر — مجمع الملك فهد',
          cachedAt: Date.now(),
        }));
        if (batch.length > 0) {
          await saveCachedTafsirBatch(batch);
          okCount++;
        }
      } catch {
        // continue remaining surahs
      }
      setTafsirPackProgress(Math.round(((i + 1) / surahIds.length) * 100));
    }
    setTafsirPackProgress(null);
    await refreshStats();
    if (okCount === 0) {
      setTafsirPackMessage({ type: 'err', text: 'تعذر تنزيل حزمة التفسير. تحقق من اتصالك بالإنترنت.' });
    } else if (okCount < surahIds.length) {
      setTafsirPackMessage({ type: 'ok', text: `تم تنزيل ${okCount} من ${surahIds.length} سورة بنجاح.` });
    } else {
      setTafsirPackMessage({ type: 'ok', text: 'تم تنزيل حزمة التفسير الميسر كاملة بنجاح.' });
    }
  };

  const handleDeleteAudio = async (key: string) => {
    await deleteOfflineAudioBlob(key);
    notifyOfflineAudioChanged();
    await refreshStats();
  };

  const handleClearAll = async () => {
    await clearAllOfflineDownloads();
    notifyOfflineAudioChanged();
    await refreshStats();
  };

  const formatMb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(2);

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200 flex items-center gap-2">
              <HardDrive className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>مركز التحميل والعمل دون إنترنت</span>
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1">
              إدارة حزم البيانات الأساسية والملفات الصوتية المحفوظة محلياً على جهازك.
            </p>
          </div>
          <span className="text-xs sm:text-sm font-semibold text-emerald-800 dark:text-amber-300 tabular-nums">
            إجمالي التخزين المستخدم: {formatMb(breakdown.quranBytes + breakdown.audioBytes)} م.ب
          </span>
        </div>

        {/* Core Offline Packages */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          {/* 1. Quran */}
          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-bold text-stone-900 dark:text-stone-100">
                  المصحف الشريف (114 سورة)
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
                  الحجم: {formatMb(breakdown.quranBytes)} م.ب
                </p>
              </div>
              {quranSurahs.length === 114 && (
                <span className="text-xs text-emerald-700 dark:text-amber-300 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>مكتمل</span>
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={async () => {
                await downloadFullQuran();
                await refreshStats();
              }}
              className="btn-primary w-full py-2.5 text-xs tabular-nums"
            >
              {quranDownloadProgress > 0 && quranDownloadProgress < 100
                ? `جاري التنزيل ${quranDownloadProgress}%`
                : 'تحديث / تنزيل المصحف الشريف'}
            </button>
            {quranError && (
              <p className="text-xs text-rose-600 dark:text-rose-400">{quranError}</p>
            )}
          </div>

          {/* 2. Basic Tafsir Pack */}
          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-bold text-stone-900 dark:text-stone-100">
                  حزمة التفسير الأساسية (جزء عمّ والفاتحة)
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
                  آيات التفسير المخزنة محلياً: {breakdown.tafsirCount}
                </p>
              </div>
              <WifiOff className="w-4 h-4 text-stone-400" />
            </div>
            <button
              type="button"
              disabled={tafsirPackProgress !== null}
              onClick={downloadBasicTafsirPack}
              className="btn-primary w-full py-2.5 text-xs tabular-nums"
            >
              <Download className="w-3.5 h-3.5" />
              <span>
                {tafsirPackProgress !== null
                  ? `جاري تنزيل الحزمة ${tafsirPackProgress}%`
                  : 'تنزيل التفسير الميسر دون إنترنت'}
              </span>
            </button>
            {tafsirPackMessage && (
              <p
                className={`text-xs ${
                  tafsirPackMessage.type === 'ok'
                    ? 'text-emerald-700 dark:text-amber-300'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {tafsirPackMessage.text}
              </p>
            )}
          </div>

          {/* 3. Full Reciter Audio Offline Pack */}
          {(() => {
            const targetReciter = RECITERS.find((r) => r.id === packReciterId) ?? RECITERS[0];
            const surahTotal = targetReciter.availableSurahs?.length || 114;
            const isBulkActive =
              bulkAudioDownload &&
              !bulkAudioDownload.finished &&
              !bulkAudioDownload.cancelled;
            const isThisBulk = isBulkActive && bulkAudioDownload?.reciterId === targetReciter.id;
            const bulkPct =
              bulkAudioDownload && bulkAudioDownload.total > 0
                ? Math.round((bulkAudioDownload.completed / bulkAudioDownload.total) * 100)
                : 0;

            return (
              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 space-y-3 md:col-span-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                      <Mic className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                      <span>تلاوات القراء كاملة بدون إنترنت</span>
                    </h2>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5 tabular-nums">
                      حمّل جميع سور أي قارئ بنقرة واحدة (≈ {toArabicDigits(targetReciter.approxTotalMb)} م.ب لـ {toArabicDigits(surahTotal)} سورة)
                    </p>
                  </div>
                  <select
                    aria-label="اختيار القارئ للتحميل"
                    value={targetReciter.id}
                    onChange={(e) => setPackReciterId(e.target.value)}
                    disabled={Boolean(isBulkActive)}
                    className="min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-3 py-1.5 text-xs font-semibold text-stone-900 dark:text-stone-100"
                  >
                    {RECITERS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({toArabicDigits(r.availableSurahs?.length || 114)} سورة)
                      </option>
                    ))}
                  </select>
                </div>

                {isThisBulk && bulkAudioDownload ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-emerald-900 dark:text-amber-200 truncate">
                        جاري تنزيل {bulkAudioDownload.currentSurahName || '...'}
                      </span>
                      <span className="font-bold text-emerald-800 dark:text-amber-300 tabular-nums">
                        {toArabicDigits(bulkAudioDownload.completed)} / {toArabicDigits(bulkAudioDownload.total)} ({toArabicDigits(bulkPct)}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-emerald-950 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-l from-[#09644C] to-[#054131] dark:from-[#EBD082] dark:to-[#C89E3B]"
                        style={{ width: `${bulkPct}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={cancelBulkReciterDownload}
                      className="btn-secondary w-full min-h-[40px] py-2 text-xs text-rose-600"
                    >
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>إيقاف التحميل</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(isBulkActive)}
                      onClick={() => void startBulkReciterDownload(targetReciter, 'all')}
                      className="btn-gold flex-1 min-h-[42px] py-2 px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>تنزيل كل السور بنقرة واحدة</span>
                    </button>
                    {!targetReciter.availableSurahs?.length && (
                      <button
                        type="button"
                        disabled={Boolean(isBulkActive)}
                        onClick={() => void startBulkReciterDownload(targetReciter, 'juz30')}
                        className="btn-secondary min-h-[42px] py-2 px-3 text-xs"
                      >
                        <span>جزء عمّ فقط</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* 4. Adhkar & Prayer Engine */}
          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-stone-900 dark:text-stone-100">
                مكتبة الأذكار والمذاهب الخمسة
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                مدمجة بالكامل في التطبيق للعمل دون اتصال.
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-amber-300 shrink-0" />
          </div>

          <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between">
            <div>
              <h2 className="font-bold text-stone-900 dark:text-stone-100">
                محرك مواقيت الصلاة والقبلة
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                حساب فلكي محلي فوري لجميع المدن دون إنترنت.
              </p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-amber-300 shrink-0" />
          </div>
        </div>
      </div>

      {/* Downloaded Audio Files List */}
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200 tabular-nums">
            الصوتيات المحفوظة على الجهاز ({audioItems.length})
          </h2>
          {audioItems.length > 0 && (
            <button
              type="button"
              onClick={handleClearAll}
              className="text-xs text-rose-600 hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>مسح جميع التنزيلات</span>
            </button>
          )}
        </div>

        {audioItems.length === 0 ? (
          <p className="text-sm text-stone-500 dark:text-stone-400">
            لم تقم بتنزيل تلاوات أو أذانات بعد. يمكنك تنزيل السور من قسم «القراء» أو الأذان من قسم «مكتبة الأذان».
          </p>
        ) : (
          <div className="divide-y divide-stone-100 dark:divide-emerald-900/40">
            {audioItems.map((item) => (
              <div key={item.key} className="py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {item.title}
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
                    {item.category === 'adhan' ? 'أذان' : 'تلاوة'} · {formatMb(item.sizeBytes)} م.ب
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAudio(item.key)}
                  aria-label={`حذف ${item.title}`}
                  className="btn-secondary w-10 h-10 p-0 rounded-xl text-rose-600 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
