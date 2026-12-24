import { getLocalDateKey } from './prayerEngine';
import type { PrayerKey } from '../types/islamic';

const ACTIVITY_DATES_KEY = 'sakina_activity_dates_v1';
const DAILY_PRAYERS_KEY = 'sakina_daily_prayers_v1';
const QADA_PRAYERS_KEY = 'sakina_qada_prayers_v1';

export type ObligatoryPrayerKey = Exclude<PrayerKey, 'sunrise'>;

export const OBLIGATORY_PRAYER_KEYS: ObligatoryPrayerKey[] = [
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
];

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordTodayActivity(date: Date = new Date()): string[] {
  const todayKey = getLocalDateKey(date);
  const existing = readJson<string[]>(ACTIVITY_DATES_KEY, []);
  if (existing.includes(todayKey)) return existing;
  const next = [...existing, todayKey].sort().slice(-120);
  writeJson(ACTIVITY_DATES_KEY, next);
  return next;
}

export function computeCurrentStreak(now: Date = new Date()): number {
  const dates = new Set(readJson<string[]>(ACTIVITY_DATES_KEY, []));
  if (dates.size === 0) return 0;

  let streak = 0;
  const cursor = new Date(now);
  const todayKey = getLocalDateKey(cursor);

  // If user hasn't logged today yet, check starting from yesterday so streak doesn't vanish mid-day
  if (!dates.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
  }

  for (let i = 0; i < 120; i++) {
    const key = getLocalDateKey(cursor);
    if (!dates.has(key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  return streak;
}

export function getDailyPrayersStatus(dateKey: string = getLocalDateKey()): Record<ObligatoryPrayerKey, boolean> {
  const all = readJson<Record<string, Partial<Record<ObligatoryPrayerKey, boolean>>>>(
    DAILY_PRAYERS_KEY,
    {}
  );
  const day = all[dateKey] ?? {};
  return {
    fajr: Boolean(day.fajr),
    dhuhr: Boolean(day.dhuhr),
    asr: Boolean(day.asr),
    maghrib: Boolean(day.maghrib),
    isha: Boolean(day.isha),
  };
}

export function toggleDailyPrayerStatus(
  prayerKey: ObligatoryPrayerKey,
  dateKey: string = getLocalDateKey()
): Record<ObligatoryPrayerKey, boolean> {
  const all = readJson<Record<string, Partial<Record<ObligatoryPrayerKey, boolean>>>>(
    DAILY_PRAYERS_KEY,
    {}
  );
  const currentDay = getDailyPrayersStatus(dateKey);
  const nextVal = !currentDay[prayerKey];
  const updatedDay: Record<ObligatoryPrayerKey, boolean> = {
    ...currentDay,
    [prayerKey]: nextVal,
  };
  all[dateKey] = updatedDay;

  // Keep only last 35 days to stay lightweight
  const sortedKeys = Object.keys(all).sort();
  if (sortedKeys.length > 35) {
    for (const oldKey of sortedKeys.slice(0, sortedKeys.length - 35)) {
      delete all[oldKey];
    }
  }
  writeJson(DAILY_PRAYERS_KEY, all);
  if (nextVal) {
    recordTodayActivity();
  }
  return updatedDay;
}

export function getQadaCounts(): Record<ObligatoryPrayerKey, number> {
  const stored = readJson<Partial<Record<ObligatoryPrayerKey, number>>>(QADA_PRAYERS_KEY, {});
  return {
    fajr: Math.max(0, Math.floor(Number(stored.fajr) || 0)),
    dhuhr: Math.max(0, Math.floor(Number(stored.dhuhr) || 0)),
    asr: Math.max(0, Math.floor(Number(stored.asr) || 0)),
    maghrib: Math.max(0, Math.floor(Number(stored.maghrib) || 0)),
    isha: Math.max(0, Math.floor(Number(stored.isha) || 0)),
  };
}

export function adjustQadaCount(
  prayerKey: ObligatoryPrayerKey,
  delta: number
): Record<ObligatoryPrayerKey, number> {
  const current = getQadaCounts();
  const next: Record<ObligatoryPrayerKey, number> = {
    ...current,
    [prayerKey]: Math.max(0, Math.min(99999, current[prayerKey] + delta)),
  };
  writeJson(QADA_PRAYERS_KEY, next);
  return next;
}
