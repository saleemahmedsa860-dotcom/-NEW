import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  ListFilter,
  Search,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { JAFARI_VERIFIED_TAFSIR_EXCERPTS, TAFSIR_EDITIONS } from '../../data/tafsirSources';
import { fetchTafsirAyah, fetchTafsirSurah } from '../../lib/islamicApi';
import { toArabicDigits } from '../../lib/prayerEngine';
import {
  countCachedTafsirByResource,
  getCachedTafsir,
  saveCachedTafsirBatch,
} from '../../lib/offlineDb';
import { BottomSheet } from '../BottomSheet';

export const TafsirView: React.FC = () => {
  const { quranSurahs, tafsirTarget, setTafsirTarget, profile, updateProfile } = useApp();

  const allowedEditions = useMemo(() => {
    if (profile.madhhab === 'jafari') {
      return TAFSIR_EDITIONS.filter((e) => e.tradition === 'jafari' || e.tradition === 'general');
    }
    return TAFSIR_EDITIONS.filter((e) => e.tradition === 'sunni' || e.tradition === 'general');
  }, [profile.madhhab]);

  const initialEdition = useMemo(() => {
    const found = allowedEditions.find((e) => e.id === profile.selectedTafsir);
    return found ? found.id : allowedEditions[0].id;
  }, [allowedEditions, profile.selectedTafsir]);

  const [editionId, setEditionId] = useState<string>(initialEdition);
  const [loading, setLoading] = useState(false);
  const [tafsirText, setTafsirText] = useState('');
  const [sourceNote, setSourceNote] = useState('');
  const [downloadingSurah, setDownloadingSurah] = useState(false);
  const [downloadMessage, setDownloadMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [cachedCount, setCachedCount] = useState(0);
  const [showPickerSheet, setShowPickerSheet] = useState(false);
  const [surahQuery, setSurahQuery] = useState('');

  useEffect(() => {
    if (!allowedEditions.some((e) => e.id === editionId)) {
      setEditionId(allowedEditions[0].id);
    }
  }, [allowedEditions, editionId]);

  const selectedEdition = useMemo(
    () => allowedEditions.find((e) => e.id === editionId) ?? allowedEditions[0],
    [allowedEditions, editionId]
  );

  const currentSurah = useMemo(
    () => quranSurahs.find((s) => s.number === tafsirTarget.surah),
    [quranSurahs, tafsirTarget.surah]
  );

  const currentAyah = useMemo(
    () => currentSurah?.ayahs.find((a) => a.numberInSurah === tafsirTarget.ayah),
    [currentSurah, tafsirTarget.ayah]
  );

  const filteredSurahs = useMemo(() => {
    const q = surahQuery.trim();
    if (!q) return quranSurahs;
    return quranSurahs.filter(
      (s) => s.name.includes(q) || String(s.number) === q || toArabicDigits(s.number).includes(q)
    );
  }, [quranSurahs, surahQuery]);

  useEffect(() => {
    countCachedTafsirByResource(editionId).then(setCachedCount);
  }, [editionId]);

  useEffect(() => {
    let cancelled = false;
    const ayahKey = `${tafsirTarget.surah}:${tafsirTarget.ayah}`;

    (async () => {
      setLoading(true);
      if (editionId === 'jafari_almizan') {
        const found = JAFARI_VERIFIED_TAFSIR_EXCERPTS[ayahKey];
        if (!cancelled) {
          setTafsirText(
            found
              ? found.text
              : 'هذه الآية ليست ضمن المختارات النصية المحفوظة محلياً من «الميزان في تفسير القرآن» و«مجمع البيان». نلتزم بعدم اختلاق أي تفسير؛ يمكنك اختيار «التفسير الميسر» للاطلاع على المعنى اللغوي العام لأي آية، أو استعراض آيات الأحكام والعقيدة الموثقة في الميزان ومجمع البيان.'
          );
          setSourceNote(
            found
              ? found.source
              : `${selectedEdition.author} — ${selectedEdition.bookTitle}`
          );
          setLoading(false);
        }
        return;
      }

      const cached = await getCachedTafsir(editionId, ayahKey);
      if (cached) {
        if (!cancelled) {
          setTafsirText(cached.text);
          setSourceNote(`${selectedEdition.author} — ${selectedEdition.bookTitle}`);
          setLoading(false);
        }
        return;
      }

      try {
        const src = `${selectedEdition.author} — ${selectedEdition.bookTitle}`;
        const result = await fetchTafsirAyah(editionId, ayahKey);
        const resolvedSource = src || result.sourceName;
        if (!cancelled) {
          setTafsirText(result.text);
          setSourceNote(resolvedSource);
        }
        await saveCachedTafsirBatch([
          {
            key: `${editionId}:${ayahKey}`,
            resourceId: editionId,
            ayahKey,
            text: result.text,
            sourceName: resolvedSource,
            cachedAt: Date.now(),
          },
        ]);
      } catch {
        if (!cancelled) {
          setTafsirText('تعذر تحميل التفسير حالياً. تأكد من اتصالك بالإنترنت أو قم بتنزيل تفسير السورة للعمل دون اتصال.');
          setSourceNote('وضع عدم الاتصال');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [editionId, tafsirTarget.surah, tafsirTarget.ayah, selectedEdition]);

  const handleDownloadSurahTafsir = async () => {
    if (!selectedEdition.isLiveApi) return;
    setDownloadingSurah(true);
    setDownloadMessage(null);
    try {
      const verses = await fetchTafsirSurah(editionId, tafsirTarget.surah);
      const src = `${selectedEdition.author} — ${selectedEdition.bookTitle}`;
      const batch = Object.entries(verses).map(([ayahKey, text]) => ({
        key: `${editionId}:${ayahKey}`,
        resourceId: editionId,
        ayahKey,
        text,
        sourceName: src,
        cachedAt: Date.now(),
      }));
      if (batch.length === 0) {
        throw new Error('لم تُرجع البيانات آيات لهذه السورة');
      }
      await saveCachedTafsirBatch(batch);
      setCachedCount(await countCachedTafsirByResource(editionId));
      setDownloadMessage({ type: 'ok', text: `تم حفظ تفسير السورة (${toArabicDigits(batch.length)} آية) للعمل دون إنترنت.` });
    } catch {
      setDownloadMessage({ type: 'err', text: 'تعذر تنزيل تفسير السورة. تحقق من اتصال الإنترنت وأعد المحاولة.' });
    } finally {
      setDownloadingSurah(false);
    }
  };

  const maxAyahs = currentSurah?.ayahs.length ?? 1;
  const stepAyah = (delta: -1 | 1) => {
    const next = Math.max(1, Math.min(maxAyahs, tafsirTarget.ayah + delta));
    setTafsirTarget({ ...tafsirTarget, ayah: next });
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Compact Thumb-Friendly Navigation Strip */}
      <div className="surface-card p-3.5 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold text-emerald-950 dark:text-amber-200 truncate">
              التفسير الموثق
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate mt-0.5">
              {selectedEdition.name} · {selectedEdition.author}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowPickerSheet(true)}
            className="btn-primary h-11 px-3.5 text-xs sm:text-sm shrink-0 whitespace-nowrap"
          >
            <ListFilter className="w-4 h-4 shrink-0" />
            <span>تغيير السورة والكتاب</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-emerald-900/40">
          <button
            type="button"
            onClick={() => stepAyah(-1)}
            disabled={tafsirTarget.ayah <= 1}
            className="btn-secondary h-11 px-3 text-xs disabled:opacity-45"
          >
            <ChevronRight className="w-4 h-4 shrink-0" />
            <span>السابقة</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPickerSheet(true)}
            className="min-w-0 flex-1 text-center cursor-pointer py-1"
          >
            <p className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-amber-200 truncate tabular-nums">
              {currentSurah?.name ?? `سورة ${toArabicDigits(tafsirTarget.surah)}`} · آية{' '}
              {toArabicDigits(tafsirTarget.ayah)} / {toArabicDigits(maxAyahs)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => stepAyah(1)}
            disabled={tafsirTarget.ayah >= maxAyahs}
            className="btn-secondary h-11 px-3 text-xs disabled:opacity-45"
          >
            <span>التالية</span>
            <ChevronLeft className="w-4 h-4 shrink-0" />
          </button>
        </div>

        {selectedEdition.isLiveApi && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-emerald-900/40 text-xs">
            <span className="text-stone-500 dark:text-stone-400 tabular-nums flex items-center gap-1.5">
              <BookMarked className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
              <span>محفوظ محلياً: {toArabicDigits(cachedCount)} آية</span>
            </span>
            <button
              type="button"
              disabled={downloadingSurah}
              onClick={handleDownloadSurahTafsir}
              className="btn-secondary min-h-[38px] px-3 text-xs"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{downloadingSurah ? 'جاري التنزيل...' : 'حفظ السورة دون إنترنت'}</span>
            </button>
          </div>
        )}

        {downloadMessage && (
          <p
            className={`text-xs rounded-xl px-3 py-2 ${
              downloadMessage.type === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-amber-300'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            {downloadMessage.text}
          </p>
        )}
      </div>

      {/* Main Ayah + Tafsir Reading Card */}
      <div className="surface-card p-4 sm:p-8 space-y-5">
        {currentAyah && (
          <div className="rounded-2xl bg-[#FFFDF7] dark:bg-[#050E0B] border border-amber-200/70 dark:border-emerald-900/60 p-4 sm:p-5 text-center space-y-2">
            <p className="font-quran text-2xl sm:text-3xl leading-loose text-stone-900 dark:text-stone-100">
              ﴿{currentAyah.text}﴾
            </p>
            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              {currentSurah?.name} — الآية {toArabicDigits(currentAyah.numberInSurah)} · الجزء{' '}
              {toArabicDigits(currentAyah.juz)} · صفحة {toArabicDigits(currentAyah.page)}
            </p>
          </div>
        )}

        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-emerald-900/40 pb-3">
            <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
              {selectedEdition.name}
            </h2>
            <span className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
              <span>نص موثق</span>
            </span>
          </div>

          {loading ? (
            <p className="text-sm text-stone-500 py-8 text-center">جاري تحميل نص التفسير...</p>
          ) : (
            <>
              <p className="text-base sm:text-lg leading-[2.0] text-stone-800 dark:text-stone-200 whitespace-pre-line">
                {tafsirText}
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
                المرجع والمفسر: {sourceNote}
              </p>
            </>
          )}
        </div>
      </div>

      {/* Swipeable Surah, Ayah & Tafsir Book Bottom Sheet */}
      <BottomSheet
        open={showPickerSheet}
        onClose={() => setShowPickerSheet(false)}
        title="اختيار السورة والآية والتفسير"
        backLayerId="tafsir-picker"
      >
        <div className="p-4 sm:p-5 space-y-5">
          {/* Book / Edition Selection */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
              كتاب التفسير
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {allowedEditions.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => {
                    setEditionId(ed.id);
                    updateProfile({ selectedTafsir: ed.id });
                  }}
                  className={`text-right px-3.5 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                    editionId === ed.id
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/50 dark:border-amber-400 text-emerald-950 dark:text-amber-200'
                      : 'border-stone-200 dark:border-emerald-900/50 bg-stone-50 dark:bg-[#07130F] text-stone-700 dark:text-stone-300'
                  }`}
                >
                  <p>{ed.name}</p>
                  <p className="text-[11px] opacity-75 mt-0.5">{ed.author}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Ayah Quick Jump */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
              رقم الآية في {currentSurah?.name ?? 'السورة الحالية'} (١ – {toArabicDigits(maxAyahs)})
            </label>
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {(currentSurah?.ayahs ?? []).map((a) => (
                <button
                  key={a.numberInSurah}
                  type="button"
                  onClick={() => {
                    setTafsirTarget({ ...tafsirTarget, ayah: a.numberInSurah });
                    setShowPickerSheet(false);
                  }}
                  className={`min-w-[44px] h-10 px-2 rounded-xl text-xs font-bold tabular-nums cursor-pointer ${
                    tafsirTarget.ayah === a.numberInSurah
                      ? 'bg-emerald-800 text-white dark:bg-amber-400 dark:text-emerald-950'
                      : 'bg-stone-100 dark:bg-[#07130F] text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {toArabicDigits(a.numberInSurah)}
                </button>
              ))}
            </div>
          </div>

          {/* Surah Search + List */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-emerald-950 dark:text-amber-200">
              السورة
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={surahQuery}
                onChange={(e) => setSurahQuery(e.target.value)}
                placeholder="ابحث عن سورة..."
                className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-emerald-800 bg-stone-50 dark:bg-[#07130F] pr-9 pl-3 py-2 text-xs text-stone-900 dark:text-stone-100"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto pt-1">
              {filteredSurahs.map((s) => (
                <button
                  key={s.number}
                  type="button"
                  onClick={() => {
                    setTafsirTarget({ surah: s.number, ayah: 1 });
                    setShowPickerSheet(false);
                  }}
                  className={`text-right px-3 py-2.5 rounded-xl border text-xs font-semibold truncate cursor-pointer ${
                    tafsirTarget.surah === s.number
                      ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/50 dark:border-amber-400 text-emerald-950 dark:text-amber-200'
                      : 'border-stone-200 dark:border-emerald-900/50 bg-white dark:bg-[#07130F] text-stone-700 dark:text-stone-200'
                  }`}
                >
                  {toArabicDigits(s.number)}. {s.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
