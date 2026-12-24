import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { QuranSurah } from '../types/islamic';

interface AudioRecord {
  key: string;
  category: 'reciter' | 'adhan';
  title: string;
  reciterId?: string;
  surahNumber?: number;
  sizeBytes: number;
  downloadedAt: number;
  blob: Blob;
}

interface TafsirRecord {
  key: string; // `${resourceId}:${ayahKey}`
  resourceId: string;
  ayahKey: string;
  text: string;
  sourceName: string;
  cachedAt: number;
}

interface SakinaDB extends DBSchema {
  quran: {
    key: string;
    value: {
      key: string;
      surahs: QuranSurah[];
      sizeBytes: number;
      downloadedAt: number;
    };
  };
  tafsir: {
    key: string;
    value: TafsirRecord;
    indexes: { 'by-resource': string };
  };
  audio: {
    key: string;
    value: AudioRecord;
    indexes: { 'by-category': string };
  };
  kv: {
    key: string;
    value: unknown;
  };
}

let dbPromise: Promise<IDBPDatabase<SakinaDB>> | null = null;

function getDb(): Promise<IDBPDatabase<SakinaDB>> {
  if (!dbPromise) {
    dbPromise = openDB<SakinaDB>('sakina-offline-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('quran')) {
          db.createObjectStore('quran', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('tafsir')) {
          const store = db.createObjectStore('tafsir', { keyPath: 'key' });
          store.createIndex('by-resource', 'resourceId');
        }
        if (!db.objectStoreNames.contains('audio')) {
          const store = db.createObjectStore('audio', { keyPath: 'key' });
          store.createIndex('by-category', 'category');
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv');
        }
      },
    });
  }
  return dbPromise;
}

export async function getOfflineQuran(): Promise<{ surahs: QuranSurah[]; sizeBytes: number; downloadedAt: number } | null> {
  const db = await getDb();
  const row = await db.get('quran', 'uthmani_full');
  return row ? { surahs: row.surahs, sizeBytes: row.sizeBytes, downloadedAt: row.downloadedAt } : null;
}

export async function saveOfflineQuran(surahs: QuranSurah[], sizeBytes: number): Promise<void> {
  const db = await getDb();
  await db.put('quran', {
    key: 'uthmani_full',
    surahs,
    sizeBytes,
    downloadedAt: Date.now(),
  });
}

export async function getCachedTafsir(resourceId: string, ayahKey: string): Promise<TafsirRecord | undefined> {
  const db = await getDb();
  return db.get('tafsir', `${resourceId}:${ayahKey}`);
}

export async function saveCachedTafsirBatch(records: TafsirRecord[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('tafsir', 'readwrite');
  await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
}

export async function countCachedTafsirByResource(resourceId: string): Promise<number> {
  const db = await getDb();
  return db.countFromIndex('tafsir', 'by-resource', resourceId);
}

export async function getOfflineAudioBlob(key: string): Promise<AudioRecord | undefined> {
  const db = await getDb();
  return db.get('audio', key);
}

export async function saveOfflineAudioBlob(record: AudioRecord): Promise<void> {
  const db = await getDb();
  await db.put('audio', record);
}

export async function deleteOfflineAudioBlob(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('audio', key);
}

export async function listOfflineAudioMeta(): Promise<Array<Omit<AudioRecord, 'blob'>>> {
  const db = await getDb();
  const all = await db.getAll('audio');
  return all.map(({ blob: _b, ...rest }) => rest);
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  const db = await getDb();
  return db.get('kv', key) as Promise<T | undefined>;
}

export async function setKV<T>(key: string, value: T): Promise<void> {
  const db = await getDb();
  await db.put('kv', value, key);
}

export async function clearAllOfflineDownloads(): Promise<void> {
  const db = await getDb();
  await Promise.all([db.clear('quran'), db.clear('tafsir'), db.clear('audio')]);
}

export async function getStorageBreakdown(): Promise<{
  quranBytes: number;
  tafsirCount: number;
  audioBytes: number;
  audioCount: number;
}> {
  const db = await getDb();
  const quranRow = await db.get('quran', 'uthmani_full');
  const tafsirCount = await db.count('tafsir');
  const audioAll = await db.getAll('audio');
  const audioBytes = audioAll.reduce((acc, item) => acc + item.sizeBytes, 0);
  return {
    quranBytes: quranRow?.sizeBytes ?? 0,
    tafsirCount,
    audioBytes,
    audioCount: audioAll.length,
  };
}
