import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  getKV,
  getOfflineQuran,
  listOfflineAudioMeta,
  saveOfflineQuran,
  setKV,
} from '../lib/offlineDb';
import {
  deleteAllSurahsForReciter,
  runBulkReciterDownload,
  type BulkDownloadScope,
  type BulkDownloadState,
} from '../lib/bulkAudioDownloader';
import {
  computeDistanceKm,
  ensureSelectedAdhansCached,
  schedulePrayerAndAdhkarTimers,
  triggerAdhanAlert,
  triggerAdhkarReminderAlert,
  triggerTasbihReminderAlert,
  type ActiveAdhanSession,
  type ActiveReminderBanner,
} from '../lib/notificationScheduler';
import { enableBackgroundWebPush, isCapacitorAndroid, syncPushScheduleWithServer } from '../lib/nativeBridge';
import { initBackNavigation, pushSectionHistory } from '../lib/backNavigation';
import { getReciterSurahAudioUrl, RECITERS } from '../data/recitersAndAdhans';
import {
  createManagedAudio,
  destroyAudioElement,
  registerAudioChannel,
  resolvePlayableAudioUrl,
  stopAllAudioExcept,
  unlockAudioEngine,
  updateMediaSession,
} from '../lib/audioManager';
import { isJsonResponse, reverseGeocodeCoords } from '../lib/islamicApi';
import { computeDailyPrayerTimes, getLocalDateKey } from '../lib/prayerEngine';
import { recordTodayActivity } from '../lib/dailyProgress';
import type {
  AppSection,
  CalcMethodId,
  MadhhabId,
  PrayerKey,
  QuranBookmark,
  QuranSurah,
  ReciterInfo,
  TasbihLog,
  UserFavorite,
  UserProfile,
} from '../types/islamic';

const DEFAULT_PROFILE: UserProfile = {
  uid: 'guest',
  displayName: 'زائر السكينة',
  email: '',
  country: 'المملكة العربية السعودية',
  city: 'مكة المكرمة',
  latitude: 21.4225,
  longitude: 39.8262,
  madhhab: 'shafii',
  calcMethod: 'UmmAlQura',
  theme: 'light',
  quranFontSize: 28,
  selectedTafsir: '14',
  selectedReciter: RECITERS[0].id,
  vibrateEnabled: true,
  soundEnabled: true,
  morningAdhkarEnabled: true,
  eveningAdhkarEnabled: true,
  morningAdhkarTime: '06:30',
  eveningAdhkarTime: '17:00',
  smartPrayerRemindersEnabled: true,
  autoLocationSync: true,
  prePrayerReminderMinutes: 10,
  tasbihReminderEnabled: true,
  tasbihReminderIntervalHours: 3,
  prayerOffsets: { fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0 },
  prayerAdhans: {
    fajr: 'fajr_soft',
    dhuhr: 'makkah',
    asr: 'makkah',
    maghrib: 'madinah',
    isha: 'makkah',
  },
  prayerNotifyModes: {
    fajr: 'adhan',
    sunrise: 'notify',
    dhuhr: 'adhan',
    asr: 'adhan',
    maghrib: 'adhan',
    isha: 'adhan',
  },
  lastReadSurah: 1,
  lastReadAyah: 1,
  lastReadPage: 1,
  lastReadJuz: 1,
  wirdTargetPages: 4,
  wirdCompletedPagesToday: 0,
  wirdDateKey: getLocalDateKey(),
};

interface CachedUserState {
  onboardingCompleted: boolean;
  profile: UserProfile;
  savedAt: number;
}

const LOCAL_USER_CACHE_PREFIX = 'sakina_user_profile_v1_';
const LAST_ONBOARDED_BACKUP_KEY = 'sakina_last_onboarded_profile_v1';
const PENDING_SYNC_PREFIX = 'sakina_pending_sync_v1_';
const GPS_DENIED_STORAGE_KEY = 'sakina_gps_perm_denied';
const AUTO_NIGHT_THEME_KEY = 'sakina_auto_night_theme_v1';
const GUEST_MODE_KEY = 'sakina_guest_mode_v1';
const GUEST_ONBOARDED_KEY = 'sakina_guest_onboarding_done_v1';

function hasPendingProfileSync(uid: string): boolean {
  try {
    return window.localStorage.getItem(`${PENDING_SYNC_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

function setPendingProfileSync(uid: string, pending: boolean): void {
  try {
    if (pending) {
      window.localStorage.setItem(`${PENDING_SYNC_PREFIX}${uid}`, '1');
    } else {
      window.localStorage.removeItem(`${PENDING_SYNC_PREFIX}${uid}`);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function parseCachedPayload(
  raw: unknown,
  uid: string,
  email?: string | null
): CachedUserState | null {
  try {
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<CachedUserState> | null;
    if (!parsed || parsed.onboardingCompleted !== true || !parsed.profile) return null;
    const prof = parsed.profile;
    const sameUid = prof.uid === uid;
    const normalizedUserEmail = (email || '').trim().toLowerCase();
    const normalizedCachedEmail = (prof.email || '').trim().toLowerCase();
    const sameEmail = Boolean(
      normalizedUserEmail &&
        normalizedUserEmail !== 'user@sakina.app' &&
        normalizedCachedEmail === normalizedUserEmail
    );
    if (!sameUid && !sameEmail) return null;
    return {
      onboardingCompleted: true,
      profile: {
        ...DEFAULT_PROFILE,
        ...prof,
        uid,
        email: (email || prof.email || '').trim().slice(0, 200),
      },
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function readCachedUserSync(uid: string, email?: string | null): CachedUserState | null {
  try {
    const directRaw = window.localStorage.getItem(`${LOCAL_USER_CACHE_PREFIX}${uid}`);
    const direct = parseCachedPayload(directRaw, uid, email);
    if (direct) return direct;

    const backupRaw = window.localStorage.getItem(LAST_ONBOARDED_BACKUP_KEY);
    return parseCachedPayload(backupRaw, uid, email);
  } catch {
    return null;
  }
}

async function readCachedUserState(uid: string, email?: string | null): Promise<CachedUserState | null> {
  const syncCached = readCachedUserSync(uid, email);
  if (syncCached) return syncCached;
  try {
    const idbDirect = await getKV<CachedUserState>(`user_profile_${uid}`);
    const parsedDirect = parseCachedPayload(idbDirect, uid, email);
    if (parsedDirect) return parsedDirect;

    const idbBackup = await getKV<CachedUserState>('last_onboarded_profile');
    const parsedBackup = parseCachedPayload(idbBackup, uid, email);
    if (parsedBackup) return parsedBackup;
  } catch {
    // Ignore IndexedDB unavailability
  }
  return null;
}

async function writeCachedUserState(uid: string, userProfile: UserProfile): Promise<void> {
  const payload: CachedUserState = {
    onboardingCompleted: true,
    profile: { ...DEFAULT_PROFILE, ...userProfile, uid },
    savedAt: Date.now(),
  };
  try {
    const serialized = JSON.stringify(payload);
    window.localStorage.setItem(`${LOCAL_USER_CACHE_PREFIX}${uid}`, serialized);
    window.localStorage.setItem(LAST_ONBOARDED_BACKUP_KEY, serialized);
  } catch {
    // Ignore storage quota errors
  }
  try {
    await Promise.all([
      setKV(`user_profile_${uid}`, payload),
      setKV('last_onboarded_profile', payload),
      setKV('guest_profile', payload.profile),
    ]);
  } catch {
    // Ignore IndexedDB unavailability
  }
}

async function clearCachedUserState(uid: string): Promise<void> {
  setPendingProfileSync(uid, false);
  try {
    window.localStorage.removeItem(`${LOCAL_USER_CACHE_PREFIX}${uid}`);
    const backup = parseCachedPayload(
      window.localStorage.getItem(LAST_ONBOARDED_BACKUP_KEY),
      uid,
      null
    );
    if (backup) {
      window.localStorage.removeItem(LAST_ONBOARDED_BACKUP_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    await setKV(`user_profile_${uid}`, null);
    await setKV('last_onboarded_profile', null);
  } catch {
    // Ignore
  }
}

function isOfflineOrNetworkError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  if (
    code === 'unavailable' ||
    code === 'failed-precondition' ||
    code === 'deadline-exceeded' ||
    code === 'aborted'
  ) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('client is offline') ||
    msg.includes('Failed to get document because the client is offline') ||
    msg.includes('unavailable') ||
    msg.includes('network')
  );
}

interface AudioPlayerState {
  isPlaying: boolean;
  reciter: ReciterInfo;
  surahNumber: number;
  surahName: string;
  playbackRate: number;
  repeatSurah: boolean;
  currentTime: number;
  duration: number;
  isOfflineSource: boolean;
}

export interface SleepTimerState {
  mode: 'off' | 'minutes' | 'end_of_surah';
  remainingSeconds: number;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isGuestMode: boolean;
  profile: UserProfile;
  needsOnboarding: boolean;
  bookmarks: QuranBookmark[];
  favorites: UserFavorite[];
  tasbihLogs: TasbihLog[];
  activeSection: AppSection;
  setActiveSection: (section: AppSection) => void;
  jumpTarget: { surah: number; ayah: number; ts: number } | null;
  openQuranAt: (surah: number, ayah?: number) => void;
  openTafsirAt: (surah: number, ayah: number) => void;
  tafsirTarget: { surah: number; ayah: number };
  setTafsirTarget: (t: { surah: number; ayah: number }) => void;
  quranSurahs: QuranSurah[];
  quranLoading: boolean;
  quranError: string;
  quranDownloadProgress: number;
  quranOfflineBytes: number;
  downloadFullQuran: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  continueAsGuest: () => void;
  signOutUser: () => Promise<void>;
  completeOnboarding: (data: {
    country: string;
    city: string;
    latitude: number;
    longitude: number;
    madhhab: MadhhabId;
    calcMethod: CalcMethodId;
  }) => Promise<void>;
  skipOnboarding: () => void;
  updateProfile: (partial: Partial<UserProfile>) => Promise<void>;
  toggleTheme: () => void;
  isDarkTheme: boolean;
  autoNightTheme: boolean;
  setAutoNightTheme: (enabled: boolean) => void;
  addBookmark: (surahNumber: number, surahName: string, ayahNumber: number, ayahText: string, note?: string) => Promise<void>;
  removeBookmark: (bookmarkId: string) => Promise<void>;
  toggleFavorite: (item: Omit<UserFavorite, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  addTasbihLog: (dhikrKey: string, dhikrText: string, count: number, target: number) => Promise<void>;
  deleteAccount: () => Promise<void>;
  // Global Audio Player & Shared Selected Reciter
  selectedReciter: ReciterInfo;
  setSelectedReciterById: (reciterId: string) => void;
  player: AudioPlayerState;
  sleepTimer: SleepTimerState;
  setSleepTimer: (choice: 'off' | 'end_of_surah' | number) => void;
  playSurahAudio: (reciter: ReciterInfo, surahNumber: number, surahName: string) => Promise<void>;
  togglePlayPause: () => void;
  seekAudio: (time: number) => void;
  setPlaybackRate: (rate: number) => void;
  setRepeatSurah: (repeat: boolean) => void;
  stopAudio: () => void;
  bulkAudioDownload: BulkDownloadState | null;
  offlineAudioVersion: number;
  startBulkReciterDownload: (reciter: ReciterInfo, scope: BulkDownloadScope) => Promise<void>;
  cancelBulkReciterDownload: () => void;
  clearReciterOfflineAudio: (reciterId: string) => Promise<void>;
  notifyOfflineAudioChanged: () => void;
  // Smart Prayer, Adhkar & Tasbih Reminders + Active Adhan Controls
  activeAdhanSession: ActiveAdhanSession | null;
  stopActiveAdhan: (showPostDua?: boolean) => void;
  postAdhanDuaPrayer: PrayerKey | null;
  dismissPostAdhanDua: () => void;
  testPrayerAdhan: (prayerKey: PrayerKey) => Promise<void>;
  activeReminderBanner: ActiveReminderBanner | null;
  dismissReminderBanner: () => void;
  testAdhkarReminder: (period?: 'morning' | 'evening') => Promise<void>;
  testTasbihReminder: () => Promise<void>;
  activateRealPushNotifications: () => Promise<{ subscribed: boolean; message: string }>;
  locationSyncing: boolean;
  syncLocationNow: (options?: { silentOnlyIfMoved?: boolean }) => Promise<{
    updated: boolean;
    city: string;
    distanceKm?: number;
    error?: string;
  }>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isGuestMode, setIsGuestMode] = useState<boolean>(() => {
    try {
      return isCapacitorAndroid() || window.localStorage.getItem(GUEST_MODE_KEY) === '1';
    } catch {
      return isCapacitorAndroid();
    }
  });
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [bookmarks, setBookmarks] = useState<QuranBookmark[]>([]);
  const [favorites, setFavorites] = useState<UserFavorite[]>([]);
  const [tasbihLogs, setTasbihLogs] = useState<TasbihLog[]>([]);

  const [activeSection, setActiveSectionState] = useState<AppSection>('home');
  const setActiveSection = useCallback((section: AppSection) => {
    pushSectionHistory(section);
    setActiveSectionState(section);
  }, []);
  const [jumpTarget, setJumpTarget] = useState<{ surah: number; ayah: number; ts: number } | null>(null);
  const [tafsirTarget, setTafsirTarget] = useState<{ surah: number; ayah: number }>({ surah: 1, ayah: 1 });

  const [quranSurahs, setQuranSurahs] = useState<QuranSurah[]>([]);
  const [quranLoading, setQuranLoading] = useState(false);
  const [quranError, setQuranError] = useState('');
  const [quranDownloadProgress, setQuranDownloadProgress] = useState(0);
  const [quranOfflineBytes, setQuranOfflineBytes] = useState(0);

  const [bulkAudioDownload, setBulkAudioDownload] = useState<BulkDownloadState | null>(null);
  const [offlineAudioVersion, setOfflineAudioVersion] = useState(0);
  const bulkDownloadAbortRef = useRef<AbortController | null>(null);

  const notifyOfflineAudioChanged = useCallback(() => {
    setOfflineAudioVersion((v) => v + 1);
  }, []);

  const cancelBulkReciterDownload = useCallback(() => {
    bulkDownloadAbortRef.current?.abort();
  }, []);

  const clearReciterOfflineAudio = useCallback(
    async (reciterId: string) => {
      await deleteAllSurahsForReciter(reciterId);
      notifyOfflineAudioChanged();
    },
    [notifyOfflineAudioChanged]
  );

  const startBulkReciterDownload = useCallback(
    async (reciter: ReciterInfo, scope: BulkDownloadScope) => {
      bulkDownloadAbortRef.current?.abort();
      const controller = new AbortController();
      bulkDownloadAbortRef.current = controller;
      await runBulkReciterDownload({
        reciter,
        scope,
        quranSurahs,
        signal: controller.signal,
        onUpdate: (st) => setBulkAudioDownload(st),
        onSurahSaved: notifyOfflineAudioChanged,
      });
      if (bulkDownloadAbortRef.current === controller) {
        bulkDownloadAbortRef.current = null;
      }
    },
    [quranSurahs, notifyOfflineAudioChanged]
  );

  const selectedReciter = useMemo(
    () => RECITERS.find((r) => r.id === profile.selectedReciter) ?? RECITERS[0],
    [profile.selectedReciter]
  );

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const revokeRef = useRef<(() => void) | null>(null);
  const playRequestIdRef = useRef(0);
  const [player, setPlayer] = useState<AudioPlayerState>({
    isPlaying: false,
    reciter: RECITERS[0],
    surahNumber: 1,
    surahName: 'سُورَةُ ٱلْفَاتِحَةِ',
    playbackRate: 1,
    repeatSurah: false,
    currentTime: 0,
    duration: 0,
    isOfflineSource: false,
  });
  const [sleepTimer, setSleepTimerState] = useState<SleepTimerState>({
    mode: 'off',
    remainingSeconds: 0,
  });
  const sleepTimerRef = useRef(sleepTimer);
  sleepTimerRef.current = sleepTimer;

  const [autoNightTheme, setAutoNightThemeState] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AUTO_NIGHT_THEME_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [nightClockTick, setNightClockTick] = useState(0);

  const setAutoNightTheme = useCallback((enabled: boolean) => {
    setAutoNightThemeState(enabled);
    try {
      window.localStorage.setItem(AUTO_NIGHT_THEME_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const isDarkTheme = useMemo(() => {
    if (!autoNightTheme) return profile.theme === 'dark';
    const now = new Date();
    const info = computeDailyPrayerTimes(
      now,
      profile.latitude,
      profile.longitude,
      profile.calcMethod,
      profile.madhhab,
      profile.prayerOffsets ?? {}
    );
    return now < info.times.fajr || now >= info.times.maghrib;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    autoNightTheme,
    nightClockTick,
    profile.theme,
    profile.latitude,
    profile.longitude,
    profile.calcMethod,
    profile.madhhab,
    profile.prayerOffsets,
  ]);

  useEffect(() => {
    setPlayer((p) =>
      p.isPlaying || p.reciter.id === selectedReciter.id
        ? p
        : { ...p, reciter: selectedReciter }
    );
  }, [selectedReciter]);

  // Active Adhan session & location sync state
  const adhanAudioRef = useRef<HTMLAudioElement | null>(null);
  const profileDocExistsRef = useRef<boolean>(false);
  const profileRef = useRef<UserProfile>(DEFAULT_PROFILE);
  profileRef.current = profile;
  const firebaseUserRef = useRef<User | null>(null);
  firebaseUserRef.current = firebaseUser;
  const needsOnboardingRef = useRef<boolean>(false);
  needsOnboardingRef.current = needsOnboarding;
  const profileWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const enqueueProfileWrite = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const run = profileWriteQueueRef.current.then(fn, fn);
    profileWriteQueueRef.current = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }, []);
  const [activeAdhanSession, setActiveAdhanSession] = useState<ActiveAdhanSession | null>(null);
  const [postAdhanDuaPrayer, setPostAdhanDuaPrayer] = useState<PrayerKey | null>(null);
  const [activeReminderBanner, setActiveReminderBanner] = useState<ActiveReminderBanner | null>(null);
  const [locationSyncing, setLocationSyncing] = useState(false);

  const activeAdhanSessionRef = useRef<ActiveAdhanSession | null>(null);
  activeAdhanSessionRef.current = activeAdhanSession;

  const stopActiveAdhan = useCallback((showPostDua = true) => {
    const prevPrayer = activeAdhanSessionRef.current?.prayerKey;
    destroyAudioElement(adhanAudioRef.current);
    adhanAudioRef.current = null;
    setActiveAdhanSession(null);
    if (showPostDua && prevPrayer && prevPrayer !== 'sunrise') {
      setPostAdhanDuaPrayer(prevPrayer);
    }
  }, []);

  const handleAdhanStarted = useCallback((session: ActiveAdhanSession) => {
    stopAllAudioExcept('adhan-alert');
    if (adhanAudioRef.current && adhanAudioRef.current !== session.audio) {
      destroyAudioElement(adhanAudioRef.current);
    }
    adhanAudioRef.current = session.audio;
    setActiveAdhanSession(session);
  }, []);

  const handleAdhanEnded = useCallback(() => {
    const prevPrayer = activeAdhanSessionRef.current?.prayerKey;
    adhanAudioRef.current = null;
    setActiveAdhanSession(null);
    if (prevPrayer && prevPrayer !== 'sunrise') {
      setPostAdhanDuaPrayer(prevPrayer);
    }
  }, []);

  const dismissPostAdhanDua = useCallback(() => {
    setPostAdhanDuaPrayer(null);
  }, []);

  const dismissReminderBanner = useCallback(() => {
    setActiveReminderBanner(null);
  }, []);

  const handleReminderTriggered = useCallback((banner: ActiveReminderBanner) => {
    setActiveReminderBanner(banner);
  }, []);

  // Unlock Web Audio & auto-resume cold-launch Adhan on first user gesture
  useEffect(() => {
    const onFirstGesture = () => {
      unlockAudioEngine();
      const pending = activeAdhanSessionRef.current;
      if (pending?.blockedByAutoplay && pending.resumeAudio) {
        void pending.resumeAudio();
      }
    };
    window.addEventListener('pointerdown', onFirstGesture, { passive: true });
    window.addEventListener('keydown', onFirstGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    };
  }, []);

  // Sync dark mode class on <html> and refresh Auto Night Mode every minute
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkTheme);
  }, [isDarkTheme]);

  useEffect(() => {
    if (!autoNightTheme) return;
    const id = window.setInterval(() => setNightClockTick((t) => t + 1), 60_000);
    return () => window.clearInterval(id);
  }, [autoNightTheme]);

  // Load local guest profile & offline Quran on startup
  const downloadFullQuran = useCallback(async () => {
    setQuranLoading(true);
    setQuranError('');
    setQuranDownloadProgress(10);
    try {
      let res = await fetch('/api/quran/full');
      if (!res.ok || !isJsonResponse(res)) {
        res = await fetch('https://api.alquran.cloud/v1/quran/quran-uthmani');
      }
      if (!res.ok || !isJsonResponse(res)) {
        throw new Error('تعذر تنزيل المصحف الشريف حالياً. يرجى التحقق من اتصال الإنترنت.');
      }

      const total = Number(res.headers.get('content-length') || 1_450_000);
      if (!res.body) {
        const json = await res.json();
        const surahs = json.data?.surahs ?? [];
        if (surahs.length !== 114) {
          throw new Error('بيانات المصحف المستلمة غير مكتملة.');
        }
        const bytes = JSON.stringify(surahs).length;
        await saveOfflineQuran(surahs, bytes);
        setQuranSurahs(surahs);
        setQuranOfflineBytes(bytes);
        setQuranDownloadProgress(100);
        return;
      }

      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          setQuranDownloadProgress(Math.min(95, Math.round((received / total) * 100)));
        }
      }
      const decoder = new TextDecoder('utf-8');
      const rawText = decoder.decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
      const parsed = JSON.parse(rawText);
      const surahs: QuranSurah[] = parsed.data?.surahs ?? [];
      if (surahs.length !== 114) {
        throw new Error('بيانات المصحف المستلمة غير مكتملة.');
      }
      await saveOfflineQuran(surahs, received);
      setQuranSurahs(surahs);
      setQuranOfflineBytes(received);
      setQuranDownloadProgress(100);
    } catch (err) {
      console.error('Quran download error:', err);
      setQuranDownloadProgress(0);
      setQuranError(
        err instanceof Error ? err.message : 'تعذر تحميل المصحف الشريف؛ تأكد من اتصال الإنترنت وأعد المحاولة.'
      );
    } finally {
      setQuranLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const localProf = await getKV<UserProfile>('guest_profile');
      if (localProf) setProfile({ ...DEFAULT_PROFILE, ...localProf });
      const localBm = await getKV<QuranBookmark[]>('guest_bookmarks');
      if (localBm) setBookmarks(localBm);
      const localFav = await getKV<UserFavorite[]>('guest_favorites');
      if (localFav) setFavorites(localFav);
      const localLogs = await getKV<TasbihLog[]>('guest_tasbih_logs');
      if (localLogs) setTasbihLogs(localLogs);

      const cachedQuran = await getOfflineQuran();
      if (cachedQuran && cachedQuran.surahs.length === 114) {
        setQuranSurahs(cachedQuran.surahs);
        setQuranOfflineBytes(cachedQuran.sizeBytes);
        setQuranDownloadProgress(100);
      } else {
        downloadFullQuran();
      }
    })();
  }, [downloadFullQuran]);

  // Smart location-aware Prayer, Adhkar & Tasbih notification timers + background Web Push sync
  useEffect(() => {
    const cleanup = schedulePrayerAndAdhkarTimers(
      profile,
      {
        onAdhanStarted: handleAdhanStarted,
        onAdhanEnded: handleAdhanEnded,
        onReminderTriggered: handleReminderTriggered,
      },
      quranSurahs
    );
    if (authReady && firebaseUser && !needsOnboarding) {
      void syncPushScheduleWithServer(profile);
      void ensureSelectedAdhansCached(profile);
    } else if (authReady && isGuestMode && !needsOnboarding) {
      void ensureSelectedAdhansCached(profile);
    }
    return cleanup;
  }, [
    authReady,
    firebaseUser,
    isGuestMode,
    needsOnboarding,
    quranSurahs,
    profile.latitude,
    profile.longitude,
    profile.city,
    profile.calcMethod,
    profile.madhhab,
    profile.prayerOffsets,
    profile.prayerAdhans,
    profile.prayerNotifyModes,
    profile.smartPrayerRemindersEnabled,
    profile.prePrayerReminderMinutes,
    profile.vibrateEnabled,
    profile.soundEnabled,
    profile.morningAdhkarEnabled,
    profile.eveningAdhkarEnabled,
    profile.morningAdhkarTime,
    profile.eveningAdhkarTime,
    profile.tasbihReminderEnabled,
    profile.tasbihReminderIntervalHours,
    handleAdhanStarted,
    handleAdhanEnded,
    handleReminderTriggered,
  ]);

  // Auth State & Firestore Sync
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubBookmarks: (() => void) | null = null;
    let unsubFavorites: (() => void) | null = null;
    let unsubTasbih: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      unsubProfile?.();
      unsubBookmarks?.();
      unsubFavorites?.();
      unsubTasbih?.();

      profileDocExistsRef.current = false;
      setFirebaseUser(user);

      if (!user) {
        let localGuestActive = false;
        let localGuestOnboarded = false;
        try {
          localGuestActive =
            isCapacitorAndroid() || window.localStorage.getItem(GUEST_MODE_KEY) === '1';
          localGuestOnboarded = window.localStorage.getItem(GUEST_ONBOARDED_KEY) === '1';
        } catch {
          localGuestActive = isCapacitorAndroid();
        }
        setIsGuestMode(localGuestActive);
        setNeedsOnboarding(localGuestActive && !localGuestOnboarded);
        setAuthReady(true);
        return;
      }

      const userRef = doc(db, 'users', user.uid);
      let bootSafetyTimer: ReturnType<typeof setTimeout> | null = null;
      const syncCached = readCachedUserSync(user.uid, user.email);
      let cachedLocal: CachedUserState | null = syncCached;

      if (syncCached) {
        profileRef.current = syncCached.profile;
        setProfile(syncCached.profile);
        setNeedsOnboarding(false);
        setAuthReady(true);
      } else {
        setAuthReady(false);
        cachedLocal = await readCachedUserState(user.uid, user.email);
        if (cachedLocal) {
          profileRef.current = cachedLocal.profile;
          setProfile(cachedLocal.profile);
          setNeedsOnboarding(false);
          setAuthReady(true);
        } else {
          // Ensure cold launch never waits longer than ~2s on slow/offline networks
          bootSafetyTimer = setTimeout(() => {
            setAuthReady(true);
          }, 2000);
        }
      }

      try {
        let snap = await getDoc(userRef);
        let serverConfirmedMissing = false;

        if ((!snap.exists() || snap.metadata.fromCache) && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          try {
            const serverSnap = await Promise.race([
              getDocFromServer(userRef),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
            ]);
            if (serverSnap) {
              snap = serverSnap;
              if (!serverSnap.exists()) {
                serverConfirmedMissing = true;
              }
            }
          } catch (serverErr) {
            if (isPermissionDeniedError(serverErr)) {
              throw serverErr;
            }
            // Network/offline: do NOT claim server confirmed missing
          }
        }

        if (!snap.exists()) {
          if (cachedLocal) {
            // User already completed onboarding on this device; keep app open and restore Firestore doc silently
            profileDocExistsRef.current = false;
            const restored = mergeLoadedProfile(
              cachedLocal.profile as unknown as Record<string, unknown>,
              user
            );
            profileRef.current = restored;
            setProfile(restored);
            setNeedsOnboarding(false);
            setPendingProfileSync(user.uid, true);

            void enqueueProfileWrite(async () => {
              const sanitizedRestore = sanitizeProfilePayload({
                ...restored,
                uid: user.uid,
                email: (user.email || restored.email || 'user@sakina.app').trim().slice(0, 200),
              });
              const liveSnap = await getDocFromServer(userRef).catch(() => null);
              if (liveSnap?.exists()) {
                profileDocExistsRef.current = true;
                const rawExisting = liveSnap.data() as Record<string, unknown>;
                await updateDoc(
                  userRef,
                  buildFullUpdatePayload(sanitizedRestore, 'photoURL' in rawExisting && !sanitizedRestore.photoURL)
                );
              } else {
                await setDoc(userRef, {
                  ...sanitizedRestore,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                profileDocExistsRef.current = true;
              }
              setPendingProfileSync(user.uid, false);
            }).catch(() => {
              // Will retry automatically when online or on next updateProfile
            });
          } else if (serverConfirmedMissing) {
            const safePhotoUrl =
              user.photoURL && /^https:\/\/.+$/.test(user.photoURL.trim())
                ? user.photoURL.trim().slice(0, 500)
                : undefined;
            profileDocExistsRef.current = false;
            setNeedsOnboarding(true);
            setProfile((prev) => ({
              ...prev,
              uid: user.uid,
              displayName: (user.displayName || 'مستخدم السكينة').trim().slice(0, 120) || 'مستخدم السكينة',
              email: (user.email || '').trim().slice(0, 200),
              photoURL: safePhotoUrl,
            }));
          } else {
            // Offline/slow cold start with no local cache yet: wait for server snapshot instead of forcing onboarding
            const safePhotoUrl =
              user.photoURL && /^https:\/\/.+$/.test(user.photoURL.trim())
                ? user.photoURL.trim().slice(0, 500)
                : undefined;
            profileDocExistsRef.current = false;
            setNeedsOnboarding(false);
            setProfile((prev) => ({
              ...prev,
              uid: user.uid,
              displayName: (user.displayName || 'مستخدم السكينة').trim().slice(0, 120) || 'مستخدم السكينة',
              email: (user.email || '').trim().slice(0, 200),
              photoURL: safePhotoUrl,
            }));
          }
        } else {
          profileDocExistsRef.current = !snap.metadata.fromCache;
          const rawData = snap.data() as Record<string, unknown>;
          if (cachedLocal && hasPendingProfileSync(user.uid)) {
            // Local profile has unsynced offline changes; push local state up rather than reverting to older server state
            const localToPush = mergeLoadedProfile(
              cachedLocal.profile as unknown as Record<string, unknown>,
              user
            );
            profileRef.current = localToPush;
            setProfile(localToPush);
            setNeedsOnboarding(false);
            void enqueueProfileWrite(async () => {
              const sanitizedLocal = sanitizeProfilePayload(localToPush);
              if (!profileDocExistsRef.current) {
                const liveSnap = await getDocFromServer(userRef).catch(() => null);
                if (!liveSnap?.exists()) {
                  await setDoc(userRef, {
                    ...sanitizedLocal,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  profileDocExistsRef.current = true;
                  setPendingProfileSync(user.uid, false);
                  return;
                }
                profileDocExistsRef.current = true;
              }
              await updateDoc(
                userRef,
                buildFullUpdatePayload(sanitizedLocal, 'photoURL' in rawData && !sanitizedLocal.photoURL)
              );
              setPendingProfileSync(user.uid, false);
            }).catch(() => {
              // Retry on next update/online event
            });
          } else {
            const normalized = mergeLoadedProfile(rawData, user);
            profileRef.current = normalized;
            setProfile(normalized);
            setNeedsOnboarding(false);
            void writeCachedUserState(user.uid, normalized);

            if (!snap.metadata.fromCache && hasLegacyUserDocIssues(rawData, user)) {
              await enqueueProfileWrite(() =>
                healExistingUserDoc(userRef, normalized, user, rawData)
              );
            }
          }
        }
      } catch (err) {
        if (cachedLocal || isOfflineOrNetworkError(err)) {
          setNeedsOnboarding(false);
        } else {
          setAuthReady(true);
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      }

      unsubProfile = onSnapshot(
        userRef,
        { includeMetadataChanges: true },
        (docSnap) => {
          if (docSnap.exists()) {
            if (!docSnap.metadata.fromCache) {
              profileDocExistsRef.current = true;
            }
            if (hasPendingProfileSync(user.uid) && readCachedUserSync(user.uid, user.email)) {
              return;
            }
            const rawData = docSnap.data() as Record<string, unknown>;
            const normalized = mergeLoadedProfile(rawData, user);
            profileRef.current = normalized;
            setProfile(normalized);
            setNeedsOnboarding(false);
            void writeCachedUserState(user.uid, normalized);
          } else if (
            !docSnap.metadata.fromCache &&
            !readCachedUserSync(user.uid, user.email)
          ) {
            profileDocExistsRef.current = false;
            setNeedsOnboarding(true);
          }
        },
        (err) => {
          if (isOfflineOrNetworkError(err)) return;
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      );

      const sortByCreatedAtDesc = <T extends { createdAt?: unknown }>(items: T[]): T[] => {
        const toMs = (v: unknown) => {
          if (v && typeof v === 'object' && typeof (v as { toMillis?: unknown }).toMillis === 'function') {
            return (v as { toMillis: () => number }).toMillis();
          }
          if (typeof v === 'string') {
            const t = Date.parse(v);
            return Number.isFinite(t) ? t : 0;
          }
          return 0;
        };
        return [...items].sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt));
      };

      const bmQuery = query(
        collection(db, `users/${user.uid}/bookmarks`),
        where('userId', '==', user.uid),
        limit(200)
      );
      unsubBookmarks = onSnapshot(
        bmQuery,
        (snap) => {
          setBookmarks(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as QuranBookmark)));
        },
        (err) => {
          if (isOfflineOrNetworkError(err)) return;
          handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/bookmarks`);
        }
      );

      const favQuery = query(
        collection(db, `users/${user.uid}/favorites`),
        where('userId', '==', user.uid),
        limit(200)
      );
      unsubFavorites = onSnapshot(
        favQuery,
        (snap) => {
          setFavorites(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as UserFavorite)));
        },
        (err) => {
          if (isOfflineOrNetworkError(err)) return;
          handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/favorites`);
        }
      );

      const tasbihQuery = query(
        collection(db, `users/${user.uid}/tasbihLogs`),
        where('userId', '==', user.uid),
        limit(200)
      );
      unsubTasbih = onSnapshot(
        tasbihQuery,
        (snap) => {
          setTasbihLogs(sortByCreatedAtDesc(snap.docs.map((d) => d.data() as TasbihLog)));
        },
        (err) => {
          if (isOfflineOrNetworkError(err)) return;
          handleFirestoreError(err, OperationType.LIST, `users/${user.uid}/tasbihLogs`);
        }
      );

      if (bootSafetyTimer) {
        clearTimeout(bootSafetyTimer);
      }
      setAuthReady(true);
    });

    return () => {
      unsubAuth();
      unsubProfile?.();
      unsubBookmarks?.();
      unsubFavorites?.();
      unsubTasbih?.();
    };
  }, []);

  const signInWithGoogle = async () => {
    await signInWithPopup(auth, googleProvider);
    setIsGuestMode(false);
    try {
      window.localStorage.removeItem(GUEST_MODE_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  const continueAsGuest = useCallback(() => {
    let onboarded = false;
    try {
      window.localStorage.setItem(GUEST_MODE_KEY, '1');
      onboarded = window.localStorage.getItem(GUEST_ONBOARDED_KEY) === '1';
    } catch {
      // Ignore storage errors
    }
    setIsGuestMode(true);
    setNeedsOnboarding(!onboarded);
  }, []);

  const skipOnboarding = useCallback(() => {
    try {
      window.localStorage.setItem(GUEST_ONBOARDED_KEY, '1');
    } catch {
      // Ignore storage errors
    }
    setNeedsOnboarding(false);
  }, []);

  const signOutUser = async () => {
    await signOut(auth);
    const localProf = await getKV<UserProfile>('guest_profile');
    setProfile(localProf ? { ...DEFAULT_PROFILE, ...localProf } : DEFAULT_PROFILE);
  };

  const sanitizeProfilePayload = (p: UserProfile) => {
    const validPrayerKeys: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
    const validMadhhabs: MadhhabId[] = ['hanafi', 'maliki', 'shafii', 'hanbali', 'jafari'];
    const validMethods: CalcMethodId[] = [
      'UmmAlQura',
      'MuslimWorldLeague',
      'Egyptian',
      'Karachi',
      'NorthAmerica',
      'Tehran',
      'Jafari',
      'Kuwait',
      'Qatar',
      'Dubai',
    ];
    const validNotifyModes = ['adhan', 'notify', 'vibrate', 'silent'] as const;

    const cleanOffsets: Partial<Record<PrayerKey, number>> = {};
    for (const k of validPrayerKeys) {
      const rawVal = p.prayerOffsets?.[k];
      if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
        cleanOffsets[k] = Math.max(-60, Math.min(60, Math.round(rawVal))) || 0;
      }
    }

    const cleanAdhans: Partial<Record<PrayerKey, string>> = {};
    for (const k of validPrayerKeys) {
      const rawVal = p.prayerAdhans?.[k];
      if (typeof rawVal === 'string') {
        const trimmed = rawVal.trim().slice(0, 64);
        if (/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
          cleanAdhans[k] = trimmed;
        }
      }
    }

    const cleanNotifyModes: Partial<Record<PrayerKey, 'adhan' | 'notify' | 'vibrate' | 'silent'>> = {};
    for (const k of validPrayerKeys) {
      const rawVal = p.prayerNotifyModes?.[k];
      if (rawVal && (validNotifyModes as readonly string[]).includes(rawVal)) {
        cleanNotifyModes[k] = rawVal;
      }
    }

    const numInRange = (val: unknown, fallback: number, min: number, max: number) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };

    const intInRange = (val: unknown, fallback: number, min: number, max: number) =>
      Math.round(numInRange(val, fallback, min, max)) || 0;

    const cleanTime = (val: unknown, fallback: string) =>
      typeof val === 'string' && /^[0-2][0-9]:[0-5][0-9]$/.test(val) ? val : fallback;

    const cleanDateKey = (val: unknown) =>
      typeof val === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(val)
        ? val
        : getLocalDateKey();

    const rawEmail = (p.email || '').trim().slice(0, 200);
    const cleanEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : 'user@sakina.app';
    const rawPhoto = typeof p.photoURL === 'string' ? p.photoURL.trim().slice(0, 500) : '';
    const cleanPhoto = /^https:\/\/.+$/.test(rawPhoto) ? rawPhoto : '';

    const rawTafsir = typeof p.selectedTafsir === 'string' ? p.selectedTafsir.trim().slice(0, 64) : '';
    const cleanTafsir = /^[a-zA-Z0-9._-]+$/.test(rawTafsir) ? rawTafsir : '14';

    const cleanReciterRaw = typeof p.selectedReciter === 'string' ? p.selectedReciter.trim().slice(0, 64) : '';
    const cleanReciter =
      /^[a-zA-Z0-9_\-]+$/.test(cleanReciterRaw) && RECITERS.some((r) => r.id === cleanReciterRaw)
        ? cleanReciterRaw
        : RECITERS[0].id;

    return {
      uid: p.uid,
      displayName: (p.displayName || '').trim().slice(0, 120) || 'مستخدم السكينة',
      email: cleanEmail,
      ...(cleanPhoto ? { photoURL: cleanPhoto } : {}),
      country: (p.country || '').trim().slice(0, 100) || 'المملكة العربية السعودية',
      city: (p.city || '').trim().slice(0, 100) || 'مكة المكرمة',
      latitude: numInRange(p.latitude, 21.4225, -90, 90),
      longitude: numInRange(p.longitude, 39.8262, -180, 180),
      madhhab: validMadhhabs.includes(p.madhhab) ? p.madhhab : 'shafii',
      calcMethod: validMethods.includes(p.calcMethod) ? p.calcMethod : 'UmmAlQura',
      theme: (p.theme === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
      quranFontSize: intInRange(p.quranFontSize ?? 28, 28, 18, 48),
      selectedTafsir: cleanTafsir,
      selectedReciter: cleanReciter,
      vibrateEnabled: Boolean(p.vibrateEnabled ?? true),
      soundEnabled: Boolean(p.soundEnabled ?? true),
      morningAdhkarEnabled: Boolean(p.morningAdhkarEnabled ?? true),
      eveningAdhkarEnabled: Boolean(p.eveningAdhkarEnabled ?? true),
      morningAdhkarTime: cleanTime(p.morningAdhkarTime, '06:30'),
      eveningAdhkarTime: cleanTime(p.eveningAdhkarTime, '17:00'),
      smartPrayerRemindersEnabled: Boolean(p.smartPrayerRemindersEnabled ?? true),
      autoLocationSync: Boolean(p.autoLocationSync ?? true),
      prePrayerReminderMinutes: intInRange(p.prePrayerReminderMinutes ?? 10, 10, 0, 60),
      tasbihReminderEnabled: Boolean(p.tasbihReminderEnabled ?? true),
      tasbihReminderIntervalHours: intInRange(p.tasbihReminderIntervalHours ?? 3, 3, 1, 24),
      prayerOffsets: cleanOffsets,
      prayerAdhans: cleanAdhans,
      prayerNotifyModes: cleanNotifyModes,
      lastReadSurah: intInRange(p.lastReadSurah ?? 1, 1, 1, 114),
      lastReadAyah: intInRange(p.lastReadAyah ?? 1, 1, 1, 286),
      lastReadPage: intInRange(p.lastReadPage ?? 1, 1, 1, 604),
      lastReadJuz: intInRange(p.lastReadJuz ?? 1, 1, 1, 30),
      wirdTargetPages: intInRange(p.wirdTargetPages ?? 4, 4, 1, 604),
      wirdCompletedPagesToday: intInRange(p.wirdCompletedPagesToday ?? 0, 0, 0, 604),
      wirdDateKey: cleanDateKey(p.wirdDateKey),
    };
  };

  const ALLOWED_PROFILE_DOC_KEYS = new Set([
    'uid', 'displayName', 'email', 'photoURL',
    'country', 'city', 'latitude', 'longitude',
    'madhhab', 'calcMethod', 'theme',
    'quranFontSize', 'selectedTafsir', 'selectedReciter',
    'vibrateEnabled', 'soundEnabled',
    'morningAdhkarEnabled', 'eveningAdhkarEnabled',
    'morningAdhkarTime', 'eveningAdhkarTime',
    'smartPrayerRemindersEnabled', 'autoLocationSync', 'prePrayerReminderMinutes',
    'tasbihReminderEnabled', 'tasbihReminderIntervalHours',
    'prayerOffsets', 'prayerAdhans', 'prayerNotifyModes',
    'lastReadSurah', 'lastReadAyah', 'lastReadPage', 'lastReadJuz',
    'wirdTargetPages', 'wirdCompletedPagesToday', 'wirdDateKey',
    'createdAt', 'updatedAt',
  ]);

  const ALLOWED_UPDATE_KEYS = [
    'displayName', 'photoURL', 'country', 'city', 'latitude', 'longitude',
    'madhhab', 'calcMethod', 'theme', 'quranFontSize', 'selectedTafsir', 'selectedReciter',
    'vibrateEnabled', 'soundEnabled', 'morningAdhkarEnabled', 'eveningAdhkarEnabled',
    'morningAdhkarTime', 'eveningAdhkarTime',
    'smartPrayerRemindersEnabled', 'autoLocationSync', 'prePrayerReminderMinutes',
    'tasbihReminderEnabled', 'tasbihReminderIntervalHours',
    'prayerOffsets', 'prayerAdhans',
    'prayerNotifyModes', 'lastReadSurah', 'lastReadAyah', 'lastReadPage',
    'lastReadJuz', 'wirdTargetPages', 'wirdCompletedPagesToday', 'wirdDateKey',
  ] as const;

  const isFirestoreTimestamp = (v: unknown): boolean =>
    Boolean(v && typeof v === 'object' && typeof (v as { toMillis?: unknown }).toMillis === 'function');

  const isPermissionDeniedError = (err: unknown): boolean => {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === 'permission-denied') return true;
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes('Missing or insufficient permissions') || msg.includes('PERMISSION_DENIED');
  };

  const isNotFoundError = (err: unknown): boolean => {
    const code = (err as { code?: unknown } | null)?.code;
    if (code === 'not-found') return true;
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes('No document to update');
  };

  const mergeLoadedProfile = (rawData: Record<string, unknown>, user: User): UserProfile => {
    const cleanedEntries = Object.entries(rawData).filter(
      ([k, v]) => v !== null && v !== undefined && k !== 'createdAt' && k !== 'updatedAt'
    );
    const partialFromDoc = Object.fromEntries(cleanedEntries) as Partial<UserProfile>;
    const merged: UserProfile = {
      ...DEFAULT_PROFILE,
      ...partialFromDoc,
      uid: user.uid,
      email:
        typeof rawData.email === 'string' && rawData.email.trim().length >= 3
          ? rawData.email.trim().slice(0, 200)
          : (user.email || 'user@sakina.app').trim().slice(0, 200),
      displayName:
        typeof rawData.displayName === 'string' && rawData.displayName.trim().length >= 1
          ? rawData.displayName.trim().slice(0, 120)
          : (user.displayName || 'مستخدم السكينة').trim().slice(0, 120) || 'مستخدم السكينة',
    };
    const sanitized = sanitizeProfilePayload(merged);
    return {
      ...DEFAULT_PROFILE,
      ...sanitized,
    };
  };

  const hasLegacyUserDocIssues = (rawData: Record<string, unknown>, user: User): boolean => {
    const keys = Object.keys(rawData);
    if (keys.some((k) => !ALLOWED_PROFILE_DOC_KEYS.has(k))) return true;
    const required = [
      'uid', 'displayName', 'email', 'country', 'city',
      'latitude', 'longitude', 'madhhab', 'calcMethod',
      'theme', 'createdAt', 'updatedAt',
    ];
    if (required.some((k) => !(k in rawData))) return true;
    if (rawData.uid !== user.uid) return true;
    if (typeof rawData.email !== 'string' || rawData.email.length < 3 || rawData.email.length > 200) return true;
    if (
      'photoURL' in rawData &&
      (typeof rawData.photoURL !== 'string' ||
        rawData.photoURL.length > 500 ||
        !/^https:\/\/.+$/.test(rawData.photoURL))
    ) {
      return true;
    }
    if (!isFirestoreTimestamp(rawData.createdAt) || !isFirestoreTimestamp(rawData.updatedAt)) return true;
    if (typeof rawData.lastReadSurah === 'number' && (rawData.lastReadSurah < 1 || rawData.lastReadSurah > 114)) return true;
    if (typeof rawData.lastReadAyah === 'number' && (rawData.lastReadAyah < 1 || rawData.lastReadAyah > 286)) return true;
    if (typeof rawData.lastReadPage === 'number' && (rawData.lastReadPage < 1 || rawData.lastReadPage > 604)) return true;
    if (typeof rawData.lastReadJuz === 'number' && (rawData.lastReadJuz < 1 || rawData.lastReadJuz > 30)) return true;
    return false;
  };

  const buildFullUpdatePayload = (
    sanitized: ReturnType<typeof sanitizeProfilePayload>,
    shouldDeleteMissingPhoto = false
  ) => {
    const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    for (const k of ALLOWED_UPDATE_KEYS) {
      if (k === 'photoURL') {
        if (sanitized.photoURL) {
          updatePayload.photoURL = sanitized.photoURL;
        } else if (shouldDeleteMissingPhoto) {
          updatePayload.photoURL = deleteField();
        }
      } else if (k in sanitized) {
        updatePayload[k] = (sanitized as Record<string, unknown>)[k];
      }
    }
    return updatePayload;
  };

  const buildPartialUpdatePayload = (
    sanitized: ReturnType<typeof sanitizeProfilePayload>,
    partial: Partial<UserProfile>
  ) => {
    const updatePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const allowedSet = new Set<string>(ALLOWED_UPDATE_KEYS);
    for (const k of Object.keys(partial)) {
      if (!allowedSet.has(k)) continue;
      if (k === 'photoURL') {
        updatePayload.photoURL = sanitized.photoURL ? sanitized.photoURL : deleteField();
      } else if (k in sanitized) {
        updatePayload[k] = (sanitized as Record<string, unknown>)[k];
      }
    }
    return updatePayload;
  };

  const canUpdateUserDocInPlace = (rawData: Record<string, unknown>, user: User): boolean =>
    rawData.uid === user.uid &&
    typeof rawData.email === 'string' &&
    rawData.email.length >= 3 &&
    rawData.email.length <= 200 &&
    isFirestoreTimestamp(rawData.createdAt) &&
    Object.keys(rawData).every((k) => ALLOWED_PROFILE_DOC_KEYS.has(k));

  const recreateUserDoc = async (
    userRef: DocumentReference,
    targetProfile: UserProfile,
    user: User
  ) => {
    const sanitized = sanitizeProfilePayload({
      ...targetProfile,
      uid: user.uid,
      email: (user.email || targetProfile.email || 'user@sakina.app').trim().slice(0, 200),
    });
    const path = `users/${user.uid}`;
    try {
      await deleteDoc(userRef);
      profileDocExistsRef.current = false;
    } catch (delErr) {
      if (!isNotFoundError(delErr)) {
        if (isOfflineOrNetworkError(delErr)) throw delErr;
        handleFirestoreError(delErr, OperationType.DELETE, path);
      }
      profileDocExistsRef.current = false;
    }
    try {
      await setDoc(userRef, {
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      profileDocExistsRef.current = true;
    } catch (createErr) {
      if (isOfflineOrNetworkError(createErr)) throw createErr;
      handleFirestoreError(createErr, OperationType.CREATE, path);
    }
  };

  const healExistingUserDoc = async (
    userRef: DocumentReference,
    normalized: UserProfile,
    user: User,
    rawData: Record<string, unknown>
  ) => {
    try {
      if (canUpdateUserDocInPlace(rawData, user) && typeof rawData.email === 'string') {
        const sanitized = sanitizeProfilePayload({ ...normalized, email: rawData.email });
        await updateDoc(
          userRef,
          buildFullUpdatePayload(sanitized, 'photoURL' in rawData && !sanitized.photoURL)
        );
      }
      // Never deleteDoc automatically during startup reads; repair only happens explicitly on write.
    } catch {
      // If proactive heal fails silently on startup, write paths handle & report any hard failures.
    }
  };

  const getMadhhabDefaults = (madhhab: MadhhabId) => {
    if (madhhab === 'jafari') {
      return {
        selectedTafsir: 'jafari_almizan',
        prayerAdhans: {
          fajr: 'karbala',
          dhuhr: 'karbala',
          asr: 'karbala',
          maghrib: 'iraqi',
          isha: 'karbala',
        },
      };
    }
    return {
      selectedTafsir: '14',
      prayerAdhans: {
        fajr: 'fajr_soft',
        dhuhr: 'makkah',
        asr: 'makkah',
        maghrib: 'madinah',
        isha: 'makkah',
      },
    };
  };

  const persistUserDocSafe = async (
    user: User,
    targetProfile: UserProfile,
    partial?: Partial<UserProfile>
  ) => {
    if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
      return;
    }
    const userRef = doc(db, 'users', user.uid);
    const path = `users/${user.uid}`;
    const sanitized = sanitizeProfilePayload({
      ...targetProfile,
      uid: user.uid,
      email: (user.email || targetProfile.email || 'user@sakina.app').trim().slice(0, 200),
    });

    if (!profileDocExistsRef.current) {
      let serverSnap = null;
      try {
        serverSnap = await getDocFromServer(userRef);
      } catch (serverErr) {
        if (isOfflineOrNetworkError(serverErr)) {
          throw serverErr;
        }
        if (isPermissionDeniedError(serverErr)) {
          handleFirestoreError(serverErr, OperationType.GET, path);
        }
        throw serverErr;
      }

      if (serverSnap.exists()) {
        profileDocExistsRef.current = true;
      } else {
        try {
          await setDoc(userRef, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          profileDocExistsRef.current = true;
          return;
        } catch (createErr) {
          if (isOfflineOrNetworkError(createErr)) throw createErr;
          if (!isPermissionDeniedError(createErr)) {
            handleFirestoreError(createErr, OperationType.CREATE, path);
          }
          const checkSnap = await getDocFromServer(userRef).catch(() => null);
          if (!checkSnap || !checkSnap.exists()) {
            handleFirestoreError(createErr, OperationType.CREATE, path);
          }
          profileDocExistsRef.current = true;
        }
      }
    }

    const updatePayload = partial
      ? buildPartialUpdatePayload(sanitized, partial)
      : buildFullUpdatePayload(sanitized, !sanitized.photoURL);

    try {
      await updateDoc(userRef, updatePayload);
    } catch (err) {
      if (isOfflineOrNetworkError(err)) throw err;

      if (isNotFoundError(err)) {
        profileDocExistsRef.current = false;
        try {
          await setDoc(userRef, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          profileDocExistsRef.current = true;
          return;
        } catch (createErr) {
          if (isOfflineOrNetworkError(createErr)) throw createErr;
          handleFirestoreError(createErr, OperationType.CREATE, path);
        }
      }

      if (isPermissionDeniedError(err)) {
        const liveSnap = await getDocFromServer(userRef).catch(() => null);
        if (liveSnap && !liveSnap.exists()) {
          profileDocExistsRef.current = false;
          try {
            await setDoc(userRef, {
              ...sanitized,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            profileDocExistsRef.current = true;
            return;
          } catch (createErr) {
            if (isOfflineOrNetworkError(createErr)) throw createErr;
            handleFirestoreError(createErr, OperationType.CREATE, path);
          }
        }

        if (liveSnap?.exists()) {
          const rawExisting = liveSnap.data() as Record<string, unknown>;
          if (canUpdateUserDocInPlace(rawExisting, user) && partial) {
            try {
              await updateDoc(
                userRef,
                buildFullUpdatePayload(sanitized, 'photoURL' in rawExisting && !sanitized.photoURL)
              );
              profileDocExistsRef.current = true;
              return;
            } catch (fullErr) {
              if (isOfflineOrNetworkError(fullErr)) throw fullErr;
              if (!isPermissionDeniedError(fullErr) && !isNotFoundError(fullErr)) {
                handleFirestoreError(fullErr, OperationType.UPDATE, path);
              }
            }
          }
        }

        await recreateUserDoc(userRef, targetProfile, user);
        return;
      }

      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const completeOnboarding = async (data: {
    country: string;
    city: string;
    latitude: number;
    longitude: number;
    madhhab: MadhhabId;
    calcMethod: CalcMethodId;
  }) => {
    if (!firebaseUser) {
      const madhhabDefaults = getMadhhabDefaults(data.madhhab);
      const guestNext: UserProfile = {
        ...DEFAULT_PROFILE,
        ...profileRef.current,
        uid: 'guest',
        displayName: profileRef.current.displayName || 'زائر السكينة',
        email: '',
        ...data,
        ...madhhabDefaults,
      };
      const sanitizedGuest = sanitizeProfilePayload(guestNext);
      const finalizedGuest: UserProfile = { ...DEFAULT_PROFILE, ...sanitizedGuest };
      await setKV('guest_profile', finalizedGuest);
      try {
        window.localStorage.setItem(GUEST_MODE_KEY, '1');
        window.localStorage.setItem(GUEST_ONBOARDED_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      profileRef.current = finalizedGuest;
      setProfile(finalizedGuest);
      setIsGuestMode(true);
      setNeedsOnboarding(false);
      return;
    }
    const madhhabDefaults = getMadhhabDefaults(data.madhhab);
    const next: UserProfile = {
      ...DEFAULT_PROFILE,
      ...profileRef.current,
      uid: firebaseUser.uid,
      displayName: (firebaseUser.displayName || 'مستخدم السكينة').trim().slice(0, 120) || 'مستخدم السكينة',
      email: (firebaseUser.email || '').trim().slice(0, 200),
      photoURL: firebaseUser.photoURL || undefined,
      ...data,
      ...madhhabDefaults,
    };
    const sanitized = sanitizeProfilePayload(next);
    const finalizedProfile: UserProfile = { ...DEFAULT_PROFILE, ...sanitized };

    try {
      await enqueueProfileWrite(() =>
        persistUserDocSafe(firebaseUser, finalizedProfile)
      );
      profileDocExistsRef.current = true;
      setPendingProfileSync(firebaseUser.uid, false);
      await writeCachedUserState(firebaseUser.uid, finalizedProfile);
      profileRef.current = finalizedProfile;
      setProfile(finalizedProfile);
      setNeedsOnboarding(false);
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        // Offline fallback: cache locally with pendingSync = true and flush when online
        setPendingProfileSync(firebaseUser.uid, true);
        await writeCachedUserState(firebaseUser.uid, finalizedProfile);
        profileRef.current = finalizedProfile;
        setProfile(finalizedProfile);
        setNeedsOnboarding(false);
        return;
      }
      throw err;
    }
  };

  const updateProfile = useCallback(async (partial: Partial<UserProfile>) => {
    const base = profileRef.current;
    let enrichedPartial = { ...partial };
    if (partial.madhhab && partial.madhhab !== base.madhhab) {
      const defaults = getMadhhabDefaults(partial.madhhab);
      enrichedPartial = {
        ...defaults,
        ...enrichedPartial,
      };
    }

    const hasActualChange = Object.entries(enrichedPartial).some(([k, v]) => {
      const prevVal = (base as unknown as Record<string, unknown>)[k];
      if (v && typeof v === 'object') {
        return JSON.stringify(prevVal) !== JSON.stringify(v);
      }
      return prevVal !== v;
    });
    if (!hasActualChange) return;

    const merged: UserProfile = { ...base, ...enrichedPartial };
    profileRef.current = merged;
    setProfile(merged);

    if (
      typeof partial.wirdCompletedPagesToday === 'number' &&
      partial.wirdCompletedPagesToday > 0
    ) {
      recordTodayActivity();
    }

    const activeUser = firebaseUserRef.current;
    if (
      !activeUser ||
      !auth.currentUser ||
      auth.currentUser.uid !== activeUser.uid ||
      needsOnboardingRef.current
    ) {
      await setKV('guest_profile', merged);
      return;
    }

    await writeCachedUserState(activeUser.uid, merged);

    try {
      await enqueueProfileWrite(() =>
        persistUserDocSafe(activeUser, profileRef.current, enrichedPartial)
      );
      setPendingProfileSync(activeUser.uid, false);
    } catch (err) {
      if (isOfflineOrNetworkError(err)) {
        setPendingProfileSync(activeUser.uid, true);
        return;
      }
      throw err;
    }
  }, [enqueueProfileWrite]);

  const updateProfileRef = useRef(updateProfile);
  updateProfileRef.current = updateProfile;

  const syncLocationNow = useCallback(
    async (options?: { silentOnlyIfMoved?: boolean }): Promise<{
      updated: boolean;
      city: string;
      distanceKm?: number;
      error?: string;
    }> => {
      const cur = profileRef.current;
      const isSilent = Boolean(options?.silentOnlyIfMoved);
      if (!navigator.geolocation) {
        return { updated: false, city: cur.city, error: 'متصفحك لا يدعم خدمة تحديد الموقع (GPS).' };
      }
      setLocationSyncing(true);
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: !isSilent,
            timeout: isSilent ? 8500 : 10000,
            maximumAge: isSilent ? 180_000 : 60_000,
          });
        });

        try {
          window.localStorage.removeItem(GPS_DENIED_STORAGE_KEY);
        } catch {
          // ignore
        }

        const lat = Number(pos.coords.latitude.toFixed(4));
        const lon = Number(pos.coords.longitude.toFixed(4));
        const latest = profileRef.current;
        const movedKm = computeDistanceKm(latest.latitude, latest.longitude, lat, lon);
        const needsCityResolution = latest.city === 'موقعي الحالي (GPS)' || !latest.city;

        if (isSilent && movedKm < 2 && !needsCityResolution) {
          return { updated: false, city: latest.city, distanceKm: movedKm };
        }

        let resolvedCity = 'موقعي الحالي (GPS)';
        let resolvedCountry = latest.country;
        try {
          const geo = await reverseGeocodeCoords(lat, lon);
          if (geo.city) resolvedCity = geo.city;
          if (geo.country) resolvedCountry = geo.country;
        } catch {
          // Offline fallback preserves GPS coordinates
        }

        if (isSilent && movedKm < 2 && resolvedCity === 'موقعي الحالي (GPS)') {
          return { updated: false, city: latest.city, distanceKm: movedKm };
        }

        await updateProfileRef.current({
          latitude: lat,
          longitude: lon,
          city: resolvedCity,
          country: resolvedCountry,
        });

        return { updated: true, city: resolvedCity, distanceKm: movedKm };
      } catch (err) {
        const geoErr = err as { code?: number } | null;
        if (geoErr?.code === 1) {
          try {
            window.localStorage.setItem(GPS_DENIED_STORAGE_KEY, '1');
          } catch {
            // ignore
          }
        }
        return {
          updated: false,
          city: profileRef.current.city,
          error: 'تعذر الوصول إلى الموقع عبر GPS. تأكد من منح الإذن في المتصفح.',
        };
      } finally {
        setLocationSyncing(false);
      }
    },
    []
  );

  // Automatic location tracking on startup, app resume (visibility/focus), and network reconnect
  const lastAutoLocationCheckRef = useRef<number>(0);
  useEffect(() => {
    if (!authReady || !firebaseUser || needsOnboarding || profile.autoLocationSync === false) {
      return;
    }

    const runAutoLocationSync = (forceCheck = false) => {
      const now = Date.now();
      if (!forceCheck && now - lastAutoLocationCheckRef.current < 10 * 60 * 1000) {
        return;
      }

      const gpsPreviouslyDenied = (() => {
        try {
          return window.localStorage.getItem(GPS_DENIED_STORAGE_KEY) === '1';
        } catch {
          return false;
        }
      })();

      if ('permissions' in navigator && typeof navigator.permissions.query === 'function') {
        navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .then((status) => {
            if (status.state === 'granted') {
              try {
                window.localStorage.removeItem(GPS_DENIED_STORAGE_KEY);
              } catch {
                // ignore
              }
              lastAutoLocationCheckRef.current = Date.now();
              void syncLocationNow({ silentOnlyIfMoved: true });
            } else if (status.state === 'prompt' && !gpsPreviouslyDenied) {
              lastAutoLocationCheckRef.current = Date.now();
              void syncLocationNow({ silentOnlyIfMoved: true });
            }
          })
          .catch(() => {
            if (!gpsPreviouslyDenied) {
              lastAutoLocationCheckRef.current = Date.now();
              void syncLocationNow({ silentOnlyIfMoved: true });
            }
          });
      } else if (!gpsPreviouslyDenied) {
        lastAutoLocationCheckRef.current = Date.now();
        void syncLocationNow({ silentOnlyIfMoved: true });
      }
    };

    runAutoLocationSync(false);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        runAutoLocationSync(false);
      }
    };

    const onOnline = () => {
      if (firebaseUser && hasPendingProfileSync(firebaseUser.uid)) {
        const activeUser = firebaseUser;
        void enqueueProfileWrite(() =>
          persistUserDocSafe(activeUser, profileRef.current)
        )
          .then(() => {
            profileDocExistsRef.current = true;
            setPendingProfileSync(activeUser.uid, false);
          })
          .catch(() => {});
      }
      runAutoLocationSync(profileRef.current.city === 'موقعي الحالي (GPS)');
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('online', onOnline);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [authReady, firebaseUser, needsOnboarding, profile.autoLocationSync, syncLocationNow]);

  const testPrayerAdhan = useCallback(
    async (prayerKey: PrayerKey) => {
      await triggerAdhanAlert(prayerKey, profileRef.current, {
        onAdhanStarted: handleAdhanStarted,
        onAdhanEnded: handleAdhanEnded,
        onReminderTriggered: handleReminderTriggered,
      });
    },
    [handleAdhanStarted, handleAdhanEnded, handleReminderTriggered]
  );

  const testAdhkarReminder = useCallback(
    async (period: 'morning' | 'evening' = 'morning') => {
      await triggerAdhkarReminderAlert(period, profileRef.current, {
        onReminderTriggered: handleReminderTriggered,
      });
    },
    [handleReminderTriggered]
  );

  const testTasbihReminder = useCallback(async () => {
    await triggerTasbihReminderAlert(profileRef.current, {
      onReminderTriggered: handleReminderTriggered,
    });
  }, [handleReminderTriggered]);

  const activateRealPushNotifications = useCallback(async () => {
    unlockAudioEngine();
    const res = await enableBackgroundWebPush(profileRef.current);
    if (res.subscribed) {
      void ensureSelectedAdhansCached(profileRef.current);
    }
    return res;
  }, []);

  // Handle Service Worker notification actions, deep links, & hardware back history stack
  const launchParamsHandledRef = useRef(false);
  useEffect(() => {
    if (!authReady || !firebaseUser || needsOnboarding || launchParamsHandledRef.current) return;
    launchParamsHandledRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const sectionParam = params.get('section') as AppSection | null;
    const playPrayerParam = params.get('playPrayer') as PrayerKey | null;
    const validSections: AppSection[] = [
      'home', 'quran', 'tafsir', 'reciters', 'prayer', 'adhan',
      'adhkar', 'tasbih', 'qibla', 'madhahib', 'haqiba', 'akhi', 'offline', 'settings',
    ];
    const validPrayers: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

    let initialSec: AppSection = 'home';
    if (playPrayerParam && validPrayers.includes(playPrayerParam)) {
      initialSec = 'prayer';
    } else if (sectionParam && validSections.includes(sectionParam)) {
      initialSec = sectionParam;
    }

    initBackNavigation((nextSec) => {
      setActiveSectionState(nextSec);
    }, initialSec);

    if (initialSec !== 'home') {
      setActiveSectionState(initialSec);
    }

    if (playPrayerParam && validPrayers.includes(playPrayerParam)) {
      void triggerAdhanAlert(playPrayerParam, profileRef.current, {
        onAdhanStarted: handleAdhanStarted,
        onAdhanEnded: handleAdhanEnded,
        onReminderTriggered: handleReminderTriggered,
      });
    }
  }, [authReady, firebaseUser, needsOnboarding, handleAdhanStarted, handleAdhanEnded, handleReminderTriggered]);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        prayerKey?: string;
        section?: string;
        kind?: string;
        payload?: { kind?: string; prayerKey?: string; title?: string; body?: string };
      } | null;
      if (!data) return;
      const validPrayers = new Set<PrayerKey>(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);
      const validSections = new Set<AppSection>([
        'home', 'quran', 'tafsir', 'reciters', 'prayer', 'adhan',
        'adhkar', 'tasbih', 'qibla', 'madhahib', 'haqiba', 'akhi', 'offline', 'settings',
      ]);

      if (data.type === 'PLAY_PRAYER_ADHAN' && data.prayerKey && validPrayers.has(data.prayerKey as PrayerKey)) {
        setActiveSection('prayer');
        void triggerAdhanAlert(data.prayerKey as PrayerKey, profileRef.current, {
          onAdhanStarted: handleAdhanStarted,
          onAdhanEnded: handleAdhanEnded,
          onReminderTriggered: handleReminderTriggered,
        });
      } else if (data.type === 'OPEN_SECTION' && data.section && validSections.has(data.section as AppSection)) {
        setActiveSection(data.section as AppSection);
      } else if (data.type === 'SAKINA_PUSH_ARRIVED') {
        const pushKind = data.payload?.kind;
        if (
          pushKind === 'prayer' &&
          data.payload?.prayerKey &&
          validPrayers.has(data.payload.prayerKey as PrayerKey)
        ) {
          void triggerAdhanAlert(data.payload.prayerKey as PrayerKey, profileRef.current, {
            onAdhanStarted: handleAdhanStarted,
            onAdhanEnded: handleAdhanEnded,
            onReminderTriggered: handleReminderTriggered,
          });
        } else if (pushKind === 'adhkar') {
          void triggerAdhkarReminderAlert('morning', profileRef.current, {
            onReminderTriggered: handleReminderTriggered,
          });
        } else if (pushKind === 'tasbih') {
          void triggerTasbihReminderAlert(profileRef.current, {
            onReminderTriggered: handleReminderTriggered,
          });
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, [handleAdhanStarted, handleAdhanEnded, handleReminderTriggered]);

  const toggleTheme = () => {
    if (autoNightTheme) {
      setAutoNightTheme(false);
    }
    updateProfile({ theme: isDarkTheme ? 'light' : 'dark' });
  };

  const addBookmark = async (
    surahNumber: number,
    surahName: string,
    ayahNumber: number,
    ayahText: string,
    note = ''
  ) => {
    const id = `bm_${surahNumber}_${ayahNumber}`;
    if (!firebaseUser) {
      const next: QuranBookmark = {
        id,
        userId: 'guest',
        surahNumber,
        surahName: surahName.slice(0, 100),
        ayahNumber,
        ayahText: ayahText.slice(0, 2000),
        note: note.slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      const updated = [next, ...bookmarks.filter((b) => b.id !== id)];
      setBookmarks(updated);
      await setKV('guest_bookmarks', updated);
      return;
    }

    const safeSurah = Math.max(1, Math.min(114, Math.round(surahNumber)));
    const safeAyah = Math.max(1, Math.min(286, Math.round(ayahNumber)));
    const safeId = `bm_${safeSurah}_${safeAyah}`;
    const path = `users/${firebaseUser.uid}/bookmarks/${safeId}`;
    const docData = {
      id: safeId,
      userId: firebaseUser.uid,
      surahNumber: safeSurah,
      surahName: surahName.trim().slice(0, 100) || 'سورة',
      ayahNumber: safeAyah,
      ayahText: ayahText.trim().slice(0, 2000) || 'آية',
      note: note.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    };
    try {
      if (bookmarks.some((b) => b.id === id)) {
        await deleteDoc(doc(db, path)).catch(() => {});
      }
      try {
        await setDoc(doc(db, path), docData);
      } catch (setErr) {
        if (isPermissionDeniedError(setErr)) {
          await deleteDoc(doc(db, path)).catch(() => {});
          await setDoc(doc(db, path), docData);
        } else {
          throw setErr;
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const removeBookmark = async (bookmarkId: string) => {
    if (!firebaseUser) {
      const updated = bookmarks.filter((b) => b.id !== bookmarkId);
      setBookmarks(updated);
      await setKV('guest_bookmarks', updated);
      return;
    }
    const path = `users/${firebaseUser.uid}/bookmarks/${bookmarkId}`;
    try {
      await deleteDoc(doc(db, path));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const toggleFavorite = async (item: Omit<UserFavorite, 'id' | 'userId' | 'createdAt'>) => {
    const safeRef = item.refId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
    const id = `fav_${item.itemType}_${safeRef}`;
    const existingFav = favorites.find((f) => f.id === id);

    if (!firebaseUser) {
      const updated = existingFav
        ? favorites.filter((f) => f.id !== id)
        : [
            {
              id,
              userId: 'guest',
              ...item,
              createdAt: new Date().toISOString(),
            },
            ...favorites,
          ];
      setFavorites(updated);
      await setKV('guest_favorites', updated);
      return;
    }

    const path = `users/${firebaseUser.uid}/favorites/${id}`;
    try {
      if (existingFav) {
        await deleteDoc(doc(db, path));
      } else {
        const safeRefId =
          item.refId.trim().replace(/[^a-zA-Z0-9_.:-]/g, '_').slice(0, 128) || id;
        const favPayload = {
          id,
          userId: firebaseUser.uid,
          itemType: item.itemType,
          refId: safeRefId,
          title: item.title.trim().slice(0, 200) || 'مفضلة',
          subtitle: (item.subtitle || '').trim().slice(0, 400),
          createdAt: serverTimestamp(),
        };
        try {
          await setDoc(doc(db, path), favPayload);
        } catch (setErr) {
          if (isPermissionDeniedError(setErr)) {
            await deleteDoc(doc(db, path)).catch(() => {});
            await setDoc(doc(db, path), favPayload);
          } else {
            throw setErr;
          }
        }
      }
    } catch (err) {
      handleFirestoreError(err, existingFav ? OperationType.DELETE : OperationType.CREATE, path);
    }
  };

  const addTasbihLog = async (dhikrKey: string, dhikrText: string, count: number, target: number) => {
    if (count < 1) return;
    recordTodayActivity();
    const id = `tsb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const dateKey = getLocalDateKey();

    if (!firebaseUser) {
      const next: TasbihLog = {
        id,
        userId: 'guest',
        dhikrKey: dhikrKey.slice(0, 100),
        dhikrText: dhikrText.slice(0, 300),
        count,
        target,
        dateKey,
        createdAt: new Date().toISOString(),
      };
      const updated = [next, ...tasbihLogs];
      setTasbihLogs(updated);
      await setKV('guest_tasbih_logs', updated);
      return;
    }

    const path = `users/${firebaseUser.uid}/tasbihLogs/${id}`;
    try {
      await setDoc(doc(db, path), {
        id,
        userId: firebaseUser.uid,
        dhikrKey: dhikrKey.trim().slice(0, 100) || 'subhanallah',
        dhikrText: dhikrText.trim().slice(0, 300) || 'سُبْحَانَ اللَّهِ',
        count: Math.min(100000, Math.max(1, Math.round(count))),
        target: Math.min(100000, Math.max(1, Math.round(target))),
        dateKey,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const deleteAccount = async () => {
    if (!firebaseUser) return;
    const uid = firebaseUser.uid;
    try {
      for (const sub of ['bookmarks', 'favorites', 'tasbihLogs']) {
        while (true) {
          const snap = await getDocs(
            query(collection(db, `users/${uid}/${sub}`), where('userId', '==', uid), limit(400))
          );
          if (snap.empty) break;
          const batch = writeBatch(db);
          snap.docs.forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
      await deleteDoc(doc(db, 'users', uid));
      await clearCachedUserState(uid);
      await deleteUser(firebaseUser);
      setProfile(DEFAULT_PROFILE);
      setBookmarks([]);
      setFavorites([]);
      setTasbihLogs([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
  };

  const openQuranAt = (surah: number, ayah = 1) => {
    setJumpTarget({ surah, ayah, ts: Date.now() });
    setActiveSection('quran');
  };

  const openTafsirAt = (surah: number, ayah: number) => {
    setTafsirTarget({ surah, ayah });
    setActiveSection('tafsir');
  };

  // Global Audio Player Methods
  const playerRef = useRef(player);
  playerRef.current = player;

  const setSelectedReciterById = useCallback((reciterId: string) => {
    const found = RECITERS.find((r) => r.id === reciterId);
    if (!found) return;
    setPlayer((p) => (p.isPlaying ? p : { ...p, reciter: found }));
    if (profileRef.current.selectedReciter !== found.id) {
      void updateProfileRef.current({ selectedReciter: found.id });
    }
  }, []);

  const stopAudio = useCallback(() => {
    playRequestIdRef.current++;
    destroyAudioElement(audioRef.current);
    audioRef.current = null;
    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = null;
    }
    setPlayer((p) => ({ ...p, isPlaying: false, currentTime: 0, duration: 0 }));
    setSleepTimerState({ mode: 'off', remainingSeconds: 0 });
  }, []);

  const setSleepTimer = useCallback((choice: 'off' | 'end_of_surah' | number) => {
    if (choice === 'off') {
      setSleepTimerState({ mode: 'off', remainingSeconds: 0 });
    } else if (choice === 'end_of_surah') {
      setSleepTimerState({ mode: 'end_of_surah', remainingSeconds: 0 });
    } else {
      setSleepTimerState({ mode: 'minutes', remainingSeconds: Math.max(60, choice * 60) });
    }
  }, []);

  useEffect(() => {
    if (sleepTimer.mode !== 'minutes' || !player.isPlaying) return;
    const id = window.setInterval(() => {
      setSleepTimerState((prev) => {
        if (prev.mode !== 'minutes') return prev;
        if (prev.remainingSeconds <= 1) {
          if (audioRef.current) {
            audioRef.current.pause();
          }
          setPlayer((p) => ({ ...p, isPlaying: false }));
          return { mode: 'off', remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimer.mode, player.isPlaying]);

  const stopAudioRef = useRef(stopAudio);
  stopAudioRef.current = stopAudio;
  const stopActiveAdhanRef = useRef(stopActiveAdhan);
  stopActiveAdhanRef.current = stopActiveAdhan;

  useEffect(() => {
    const unregSurah = registerAudioChannel('global-surah', () => {
      stopAudioRef.current();
    });
    const unregAdhan = registerAudioChannel('adhan-alert', () => {
      stopActiveAdhanRef.current(false);
    });
    return () => {
      unregSurah();
      unregAdhan();
      stopAudioRef.current();
      stopActiveAdhanRef.current(false);
    };
  }, []);

  const playSurahAudio = useCallback(
    async (reciter: ReciterInfo, surahNumber: number, surahName: string) => {
      if (profileRef.current.selectedReciter !== reciter.id) {
        void updateProfileRef.current({ selectedReciter: reciter.id });
      }
      const reqId = ++playRequestIdRef.current;

      stopAllAudioExcept('global-surah');
      destroyAudioElement(audioRef.current);
      audioRef.current = null;
      if (revokeRef.current) {
        revokeRef.current();
        revokeRef.current = null;
      }

      // Immediately flip UI state so rapid repeated taps see isPlaying=true instead of spawning parallel requests
      setPlayer((p) => ({
        ...p,
        isPlaying: true,
        reciter,
        surahNumber,
        surahName,
        currentTime: 0,
        duration: 0,
        isOfflineSource: false,
      }));

      const offlineKey = `reciter:${reciter.id}:${surahNumber}`;
      const remoteUrl = getReciterSurahAudioUrl(reciter, surahNumber);
      const { src, fallbackSrc, isOffline, revoke } = await resolvePlayableAudioUrl(offlineKey, remoteUrl);

      const getAdjacentSurahNumber = (direction: 1 | -1): number | null => {
        if (reciter.availableSurahs?.length) {
          const sorted = [...reciter.availableSurahs].sort((a, b) => a - b);
          const idx = sorted.indexOf(surahNumber);
          if (idx === -1) return sorted[0] ?? null;
          return sorted[idx + direction] ?? null;
        }
        const target = surahNumber + direction;
        return target >= 1 && target <= 114 ? target : null;
      };

      if (reqId !== playRequestIdRef.current) {
        revoke?.();
        return;
      }
      if (revoke) revokeRef.current = revoke;

      const audio = createManagedAudio('global-surah', src);
      let usedFallback = false;
      audio.playbackRate = playerRef.current.playbackRate;
      audio.loop = playerRef.current.repeatSurah;
      audioRef.current = audio;

      audio.ontimeupdate = () => {
        if (audioRef.current === audio) {
          setPlayer((p) => ({ ...p, currentTime: audio.currentTime, duration: audio.duration || 0 }));
        }
      };
      const cleanupFailedSurahAudio = () => {
        if (audioRef.current !== audio) return;
        destroyAudioElement(audio);
        audioRef.current = null;
        setPlayer((p) => ({ ...p, isPlaying: false }));
      };

      audio.onerror = () => {
        if (audioRef.current !== audio) return;
        if (!usedFallback && fallbackSrc) {
          usedFallback = true;
          audio.src = fallbackSrc;
          audio.play().catch((fallbackErr) => {
            if (fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError') return;
            cleanupFailedSurahAudio();
          });
          return;
        }
        cleanupFailedSurahAudio();
      };
      audio.onended = () => {
        if (audioRef.current !== audio) return;
        if (sleepTimerRef.current.mode === 'end_of_surah') {
          setPlayer((p) => ({ ...p, isPlaying: false }));
          setSleepTimerState({ mode: 'off', remainingSeconds: 0 });
          return;
        }
        if (audio.loop) {
          setPlayer((p) => ({ ...p, isPlaying: false }));
          return;
        }

        const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (isOfflineNow) {
          void (async () => {
            const metas = await listOfflineAudioMeta();
            const cachedSet = new Set(
              metas
                .filter((m) => m.category === 'reciter' && m.reciterId === reciter.id)
                .map((m) => m.surahNumber)
                .filter((n): n is number => typeof n === 'number')
            );
            const candidates = reciter.availableSurahs?.length
              ? [...reciter.availableSurahs].sort((a, b) => a - b)
              : Array.from({ length: 114 }, (_, idx) => idx + 1);
            const nextOffline = candidates.find((n) => n > surahNumber && cachedSet.has(n)) ?? null;
            if (nextOffline !== null && audioRef.current === audio) {
              const nextSurah = quranSurahs.find((s) => s.number === nextOffline);
              void playSurahAudio(reciter, nextOffline, nextSurah?.name ?? `سورة ${nextOffline}`);
            } else if (audioRef.current === audio) {
              setPlayer((p) => ({ ...p, isPlaying: false }));
            }
          })();
          return;
        }

        const nextNum = getAdjacentSurahNumber(1);
        if (nextNum !== null) {
          const nextSurah = quranSurahs.find((s) => s.number === nextNum);
          void playSurahAudio(reciter, nextNum, nextSurah?.name ?? `سورة ${nextNum}`);
        } else {
          setPlayer((p) => ({ ...p, isPlaying: false }));
        }
      };

      setPlayer((p) => ({
        ...p,
        isPlaying: true,
        reciter,
        surahNumber,
        surahName,
        currentTime: 0,
        duration: 0,
        isOfflineSource: isOffline,
      }));

      try {
        await audio.play();
      } catch (playErr) {
        if (audioRef.current === audio) {
          const isAbortFromFallbackSwap =
            usedFallback && playErr instanceof DOMException && playErr.name === 'AbortError';
          if (!isAbortFromFallbackSwap) {
            if (!usedFallback && fallbackSrc) {
              usedFallback = true;
              audio.src = fallbackSrc;
              try {
                await audio.play();
              } catch (fallbackErr) {
                if (!(fallbackErr instanceof DOMException && fallbackErr.name === 'AbortError')) {
                  cleanupFailedSurahAudio();
                }
              }
            } else {
              cleanupFailedSurahAudio();
            }
          }
        }
      }

      if (audioRef.current !== audio) return;

      updateMediaSession(surahName, reciter.name, 'السكينة – المصحف المرتل', {
        onPlay: () => {
          if (audioRef.current !== audio) return;
          stopAllAudioExcept('global-surah');
          audio.play().catch(() => {});
          setPlayer((p) => ({ ...p, isPlaying: true }));
        },
        onPause: () => {
          if (audioRef.current !== audio) return;
          audio.pause();
          setPlayer((p) => ({ ...p, isPlaying: false }));
        },
        onNext: () => {
          const nextNum = getAdjacentSurahNumber(1);
          if (nextNum !== null) {
            const nextS = quranSurahs.find((s) => s.number === nextNum);
            void playSurahAudio(reciter, nextNum, nextS?.name ?? `سورة ${nextNum}`);
          }
        },
        onPrev: () => {
          const prevNum = getAdjacentSurahNumber(-1);
          if (prevNum !== null) {
            const prevS = quranSurahs.find((s) => s.number === prevNum);
            void playSurahAudio(reciter, prevNum, prevS?.name ?? `سورة ${prevNum}`);
          }
        },
      });
    },
    [quranSurahs]
  );

  const togglePlayPause = () => {
    const audio = audioRef.current;
    if (!audio) {
      if (playerRef.current.isPlaying) {
        stopAudio();
      }
      return;
    }
    if (audio.paused) {
      stopAllAudioExcept('global-surah');
      audio.play().catch(() => setPlayer((p) => ({ ...p, isPlaying: false })));
      setPlayer((p) => ({ ...p, isPlaying: true }));
    } else {
      audio.pause();
      setPlayer((p) => ({ ...p, isPlaying: false }));
    }
  };

  const seekAudio = (time: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  const setPlaybackRate = (rate: number) => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
    setPlayer((p) => ({ ...p, playbackRate: rate }));
  };

  const setRepeatSurah = (repeat: boolean) => {
    if (audioRef.current) audioRef.current.loop = repeat;
    setPlayer((p) => ({ ...p, repeatSurah: repeat }));
  };

  return (
    <AppContext.Provider
      value={{
        authReady,
        firebaseUser,
        isGuestMode,
        profile,
        needsOnboarding,
        bookmarks,
        favorites,
        tasbihLogs,
        activeSection,
        setActiveSection,
        jumpTarget,
        openQuranAt,
        openTafsirAt,
        tafsirTarget,
        setTafsirTarget,
        quranSurahs,
        quranLoading,
        quranError,
        quranDownloadProgress,
        quranOfflineBytes,
        downloadFullQuran,
        signInWithGoogle,
        continueAsGuest,
        signOutUser,
        completeOnboarding,
        skipOnboarding,
        updateProfile,
        toggleTheme,
        isDarkTheme,
        autoNightTheme,
        setAutoNightTheme,
        addBookmark,
        removeBookmark,
        toggleFavorite,
        addTasbihLog,
        deleteAccount,
        selectedReciter,
        setSelectedReciterById,
        player,
        sleepTimer,
        setSleepTimer,
        playSurahAudio,
        togglePlayPause,
        seekAudio,
        setPlaybackRate,
        setRepeatSurah,
        stopAudio,
        bulkAudioDownload,
        offlineAudioVersion,
        startBulkReciterDownload,
        cancelBulkReciterDownload,
        clearReciterOfflineAudio,
        notifyOfflineAudioChanged,
        activeAdhanSession,
        stopActiveAdhan,
        postAdhanDuaPrayer,
        dismissPostAdhanDua,
        testPrayerAdhan,
        activeReminderBanner,
        dismissReminderBanner,
        testAdhkarReminder,
        testTasbihReminder,
        activateRealPushNotifications,
        locationSyncing,
        syncLocationNow,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
