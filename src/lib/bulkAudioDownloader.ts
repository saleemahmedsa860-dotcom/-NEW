import { getReciterSurahAudioUrl } from '../data/recitersAndAdhans';
import type { QuranSurah, ReciterInfo } from '../types/islamic';
import { downloadAudioWithProgress } from './audioManager';
import { deleteOfflineAudioBlob, listOfflineAudioMeta } from './offlineDb';

export type BulkDownloadScope = 'all' | 'juz30';

export interface BulkDownloadState {
  reciterId: string;
  reciterName: string;
  scope: BulkDownloadScope;
  total: number;
  completed: number;
  skipped: number;
  failed: number;
  currentSurahName: string;
  currentSurahNumber: number;
  finished: boolean;
  cancelled: boolean;
}

export async function requestPersistentBrowserStorage(): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      const persisted = await navigator.storage.persisted?.();
      if (!persisted) {
        await navigator.storage.persist();
      }
    }
  } catch {
    // Ignore storage persistence errors on restricted browsers
  }
}

export function getTargetSurahNumbersForScope(
  reciter: ReciterInfo,
  scope: BulkDownloadScope
): number[] {
  if (reciter.availableSurahs?.length) {
    return [...reciter.availableSurahs].sort((a, b) => a - b);
  }
  if (scope === 'juz30') {
    return Array.from({ length: 37 }, (_, idx) => 78 + idx);
  }
  return Array.from({ length: 114 }, (_, idx) => idx + 1);
}

export async function runBulkReciterDownload(params: {
  reciter: ReciterInfo;
  scope: BulkDownloadScope;
  quranSurahs: QuranSurah[];
  signal: AbortSignal;
  onUpdate: (state: BulkDownloadState) => void;
  onSurahSaved: () => void;
}): Promise<BulkDownloadState> {
  const { reciter, scope, quranSurahs, signal, onUpdate, onSurahSaved } = params;
  await requestPersistentBrowserStorage();

  const targetSurahs = getTargetSurahNumbersForScope(reciter, scope);
  const existingMeta = await listOfflineAudioMeta();
  const existingSet = new Set(
    existingMeta
      .filter((m) => m.category === 'reciter' && m.reciterId === reciter.id)
      .map((m) => m.key)
  );

  const surahNameMap = new Map<number, string>(quranSurahs.map((s) => [s.number, s.name]));
  const getSurahName = (num: number) => surahNameMap.get(num) ?? `سورة ${num}`;

  const toDownload: number[] = [];
  let skipped = 0;
  for (const num of targetSurahs) {
    const key = `reciter:${reciter.id}:${num}`;
    if (existingSet.has(key)) {
      skipped++;
    } else {
      toDownload.push(num);
    }
  }

  let completed = skipped;
  let failed = 0;
  const total = targetSurahs.length;

  const emit = (currentSurahNumber: number, finished = false, cancelled = false) => {
    onUpdate({
      reciterId: reciter.id,
      reciterName: reciter.name,
      scope,
      total,
      completed,
      skipped,
      failed,
      currentSurahNumber,
      currentSurahName: currentSurahNumber > 0 ? getSurahName(currentSurahNumber) : '',
      finished,
      cancelled,
    });
  };

  if (toDownload.length === 0) {
    emit(0, true, false);
    return {
      reciterId: reciter.id,
      reciterName: reciter.name,
      scope,
      total,
      completed,
      skipped,
      failed,
      currentSurahName: '',
      currentSurahNumber: 0,
      finished: true,
      cancelled: false,
    };
  }

  emit(toDownload[0], false, false);

  let cursor = 0;
  const concurrency = Math.min(2, toDownload.length);

  const downloadSingleWithRetry = async (surahNumber: number): Promise<boolean> => {
    const key = `reciter:${reciter.id}:${surahNumber}`;
    const url = getReciterSurahAudioUrl(reciter, surahNumber);
    const title = `${reciter.name} — ${getSurahName(surahNumber)}`;

    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal.aborted) return false;
      try {
        await downloadAudioWithProgress(
          key,
          url,
          {
            category: 'reciter',
            title,
            reciterId: reciter.id,
            surahNumber,
          },
          () => {
            // Individual byte progress intentionally omitted for smooth batch UI
          },
          signal
        );
        return true;
      } catch (err) {
        if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return false;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
    }
    return false;
  };

  const worker = async () => {
    while (!signal.aborted) {
      const idx = cursor++;
      if (idx >= toDownload.length) return;
      const surahNumber = toDownload[idx];
      emit(surahNumber, false, false);

      const ok = await downloadSingleWithRetry(surahNumber);
      if (signal.aborted) return;

      if (ok) {
        completed++;
        onSurahSaved();
      } else {
        failed++;
      }
      emit(surahNumber, false, false);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const finalState: BulkDownloadState = {
    reciterId: reciter.id,
    reciterName: reciter.name,
    scope,
    total,
    completed,
    skipped,
    failed,
    currentSurahName: '',
    currentSurahNumber: 0,
    finished: !signal.aborted,
    cancelled: signal.aborted,
  };
  onUpdate(finalState);
  return finalState;
}

export async function deleteAllSurahsForReciter(reciterId: string): Promise<number> {
  const metas = await listOfflineAudioMeta();
  const targets = metas.filter((m) => m.category === 'reciter' && m.reciterId === reciterId);
  await Promise.all(targets.map((m) => deleteOfflineAudioBlob(m.key)));
  return targets.length;
}
