import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, Trash2, Volume2, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ADHAN_TRACKS } from '../../data/recitersAndAdhans';
import { getMadhhabGuide } from '../../data/madhahibData';
import { PRAYER_LABELS } from '../../lib/prayerEngine';
import {
  createManagedAudio,
  destroyAudioElement,
  downloadAudioWithProgress,
  registerAudioChannel,
  resolvePlayableAudioUrl,
  stopAllAudioExcept,
} from '../../lib/audioManager';
import { deleteOfflineAudioBlob, listOfflineAudioMeta } from '../../lib/offlineDb';
import type { PrayerKey } from '../../types/islamic';

export const AdhanLibraryView: React.FC = () => {
  const { profile, updateProfile } = useApp();
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set());
  const [progressMap, setProgressMap] = useState<Record<string, number>>({});
  const [selectedPrayerAssign, setSelectedPrayerAssign] = useState<PrayerKey>('fajr');
  const [dlError, setDlError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const revokeRef = useRef<(() => void) | null>(null);
  const previewSeqRef = useRef(0);

  const madhhabGuide = getMadhhabGuide(profile.madhhab);
  const assignablePrayers: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

  // Strictly show Adhans matching the user's selected Madhhab
  const filteredTracks = useMemo(() => {
    if (profile.madhhab === 'jafari') {
      return ADHAN_TRACKS.filter((t) => t.tradition === 'jafari' || t.tradition === 'general');
    }
    return ADHAN_TRACKS.filter((t) => t.tradition === 'sunni' || t.tradition === 'general');
  }, [profile.madhhab]);

  const refreshDownloaded = async () => {
    const metas = await listOfflineAudioMeta();
    const ids = new Set(
      metas.filter((m) => m.category === 'adhan').map((m) => m.key.replace('adhan:', ''))
    );
    setDownloadedIds(ids);
  };

  const cleanupAudio = () => {
    previewSeqRef.current += 1;
    destroyAudioElement(audioRef.current);
    audioRef.current = null;
    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = null;
    }
  };

  const cleanupAudioRef = useRef(cleanupAudio);
  cleanupAudioRef.current = cleanupAudio;

  useEffect(() => {
    refreshDownloaded();
    const unregister = registerAudioChannel('adhan-preview', () => {
      cleanupAudioRef.current();
      setPlayingId(null);
    });
    return () => {
      unregister();
      cleanupAudioRef.current();
    };
  }, []);

  const handleTogglePreview = async (trackId: string, url: string) => {
    const wasPlaying = playingId === trackId;
    cleanupAudio();
    setPlayingId(null);
    if (wasPlaying) {
      return;
    }

    stopAllAudioExcept('adhan-preview');
    const seq = ++previewSeqRef.current;
    setDlError('');
    const { src, fallbackSrc, revoke } = await resolvePlayableAudioUrl(`adhan:${trackId}`, url);
    if (seq !== previewSeqRef.current) {
      revoke?.();
      return;
    }
    revokeRef.current = revoke ?? null;
    const audio = createManagedAudio('adhan-preview', src);
    let triedFallback = false;
    audioRef.current = audio;
    setPlayingId(trackId);
    audio.onended = () => {
      if (audioRef.current !== audio || seq !== previewSeqRef.current) return;
      setPlayingId(null);
      cleanupAudio();
    };
    const handleFailure = (showErrorText: boolean, fromCatch = false, err?: unknown) => {
      if (audioRef.current !== audio || seq !== previewSeqRef.current) return;
      if (fromCatch && triedFallback && err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (!triedFallback && fallbackSrc && fallbackSrc !== src) {
        triedFallback = true;
        audio.src = fallbackSrc;
        audio.play().catch((fallbackErr) => {
          if (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError') return;
          if (audioRef.current !== audio || seq !== previewSeqRef.current) return;
          setPlayingId(null);
          cleanupAudio();
          if (showErrorText) {
            setDlError('تعذر تشغيل مقطع الأذان حالياً. يمكنك تنزيله للاستماع دون إنترنت.');
          }
        });
      } else {
        setPlayingId(null);
        cleanupAudio();
        if (showErrorText) {
          setDlError('تعذر تشغيل مقطع الأذان حالياً.');
        }
      }
    };
    audio.onerror = () => handleFailure(true, false);
    audio.play().catch((err) => handleFailure(false, true, err));
  };

  const handleDownload = async (trackId: string, url: string, name: string) => {
    setDlError('');
    setProgressMap((p) => ({ ...p, [trackId]: 1 }));
    try {
      await downloadAudioWithProgress(
        `adhan:${trackId}`,
        url,
        { category: 'adhan', title: name },
        (pct) => setProgressMap((p) => ({ ...p, [trackId]: pct }))
      );
      await refreshDownloaded();
    } catch {
      setDlError(`تعذر تنزيل «${name}». تأكد من اتصالك بالإنترنت وأعد المحاولة.`);
    } finally {
      setProgressMap((p) => {
        const next = { ...p };
        delete next[trackId];
        return next;
      });
    }
  };

  const handleDeleteOffline = async (trackId: string) => {
    await deleteOfflineAudioBlob(`adhan:${trackId}`);
    await refreshDownloaded();
  };

  const assignToPrayer = (trackId: string) => {
    updateProfile({
      prayerAdhans: {
        ...(profile.prayerAdhans ?? {}),
        [selectedPrayerAssign]: trackId,
      },
    });
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="surface-card p-4 sm:p-8 space-y-4 sm:space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
              مكتبة الأذان — {madhhabGuide.name}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 mt-1">
              أذانات معتمدة ومتوافقة مع مذهبك المختار، مع إمكانية التنزيل دون إنترنت وتعيين أذان مستقل لكل صلاة.
            </p>
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
            <span className="text-xs font-medium text-stone-600 dark:text-stone-300 shrink-0">تعيين لصلاة:</span>
            <select
              value={selectedPrayerAssign}
              onChange={(e) => setSelectedPrayerAssign(e.target.value as PrayerKey)}
              className="flex-1 sm:flex-initial min-w-[140px] min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#050E0B] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
            >
              {assignablePrayers.map((k) => (
                <option key={k} value={k}>
                  {PRAYER_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-2xl bg-stone-50 dark:bg-[#050E0B] border border-stone-200/80 dark:border-emerald-900/50 p-4 space-y-2">
          <h2 className="text-sm font-bold text-emerald-900 dark:text-amber-300">
            {madhhabGuide.adhanFormula.title}
          </h2>
          <ul className="text-xs sm:text-sm text-stone-700 dark:text-stone-200 space-y-1 list-disc list-inside">
            {madhhabGuide.adhanFormula.lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
            {madhhabGuide.adhanFormula.fajrAddition && (
              <li className="font-semibold text-emerald-800 dark:text-amber-300">
                في الفجر: {madhhabGuide.adhanFormula.fajrAddition}
              </li>
            )}
          </ul>
          <p className="text-xs text-stone-500 dark:text-stone-400 pt-1">
            {madhhabGuide.adhanFormula.jurisprudentialNote}
          </p>
        </div>

        {dlError && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl px-4 py-2.5">
            {dlError}
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filteredTracks.map((track) => {
          const isPlaying = playingId === track.id;
          const isDownloaded = downloadedIds.has(track.id);
          const dlProgress = progressMap[track.id];
          const isAssigned = profile.prayerAdhans?.[selectedPrayerAssign] === track.id;

          return (
            <div
              key={track.id}
              className={`surface-card p-5 flex flex-col justify-between gap-4 transition-all ${
                isAssigned ? 'ring-2 ring-emerald-700 dark:ring-amber-400' : ''
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      {track.name}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      {track.muezzin} · {track.origin} · {(track.approxSizeKb / 1024).toFixed(1)} م.ب
                    </p>
                  </div>
                  {isDownloaded && (
                    <span className="text-xs text-emerald-700 dark:text-amber-300 flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>محفوظ</span>
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed pt-1">
                  {track.wordingNote}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t border-stone-100 dark:border-emerald-900/40">
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => handleTogglePreview(track.id, track.url)}
                    className="btn-primary w-full sm:w-auto py-2 px-3.5 text-xs"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Play className="w-3.5 h-3.5 shrink-0" />}
                    <span>{isPlaying ? 'إيقاف' : 'استماع'}</span>
                  </button>

                  {dlProgress !== undefined ? (
                    <span className="text-xs font-semibold text-emerald-800 dark:text-amber-300 tabular-nums px-2 text-center self-center">
                      تنزيل {dlProgress}%
                    </span>
                  ) : isDownloaded ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteOffline(track.id)}
                      className="btn-secondary w-full sm:w-auto py-2 px-3 text-xs text-rose-600"
                      title="حذف الملف المحفوظ"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span className="sm:hidden">حذف</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDownload(track.id, track.url, track.name)}
                      className="btn-secondary w-full sm:w-auto py-2 px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" />
                      <span>تنزيل</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => assignToPrayer(track.id)}
                  className={isAssigned ? 'btn-gold w-full sm:w-auto py-2 px-3.5 text-xs' : 'btn-secondary w-full sm:w-auto py-2 px-3.5 text-xs'}
                >
                  <Volume2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {isAssigned
                      ? `معتمد لصلاة ${PRAYER_LABELS[selectedPrayerAssign]}`
                      : `اعتماد لصلاة ${PRAYER_LABELS[selectedPrayerAssign]}`}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
