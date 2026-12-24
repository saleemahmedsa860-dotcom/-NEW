import { ADHAN_TRACKS } from '../data/recitersAndAdhans';
import {
  CURATED_QURAN_VERSES,
  getHijriOccasionsForDate,
  NOTIFICATION_CHANNEL_IDS,
  SALAWAT_ISTIGHFAR_PHRASES,
} from '../data/notificationContent';
import type { AdhanTrack, NotifyMode, PrayerKey, QuranSurah, UserProfile } from '../types/islamic';
import type {
  NotificationCategoryId,
  NotificationPreferences,
  NotificationSoundMode,
  ScheduledNotificationItem,
} from '../types/notifications';
import { computeDailyPrayerTimes, formatTimeArabic, getLocalDateKey, PRAYER_LABELS } from './prayerEngine';
import {
  createManagedAudio,
  destroyAudioElement,
  downloadAudioWithProgress,
  playSoftReminderChime,
  resolvePlayableAudioUrl,
  stopAllAudioExcept,
  triggerHapticFeedback,
  unlockAudioEngine,
} from './audioManager';
import { getOfflineAudioBlob } from './offlineDb';
import {
  getCurrentTimezone,
  hashAlertIdToRequestCode,
  isTimeInQuietHours,
  loadNotificationPreferences,
  markAlertFiredIfNew,
  saveNotificationPreferences,
} from './notificationPreferences';
import {
  cacheAdhanAudioNatively,
  isAndroidNativeApp,
  syncAlertsToServiceWorker,
  syncNativeAndroidAlarms,
  syncNativeNotificationScheduleV2,
  triggerNativeTestNotification,
  type SakinaPrayerNativeConfig,
  type SwScheduledAlertPayload,
} from './nativeBridge';

export interface ActiveAdhanSession {
  prayerKey: PrayerKey;
  prayerLabel: string;
  adhanName: string;
  city: string;
  audio: HTMLAudioElement;
  blockedByAutoplay?: boolean;
  resumeAudio?: () => Promise<boolean>;
}

export interface ActiveReminderBanner {
  id: string;
  kind: 'adhkar' | 'tasbih' | 'pre_prayer' | 'salawat' | 'quran' | 'wird' | 'friday' | 'occasion' | 'custom';
  title: string;
  body: string;
  section: 'adhkar' | 'tasbih' | 'prayer' | 'quran' | 'home' | 'notifications';
  triggeredAt: number;
}

export interface ScheduledAlertItem {
  id: string;
  kind: 'pre_prayer' | 'prayer';
  prayerKey: PrayerKey;
  prayerLabel: string;
  triggerTime: Date;
  adhanName?: string;
  mode: NotifyMode;
  minutesBefore?: number;
}

export interface SchedulerCallbacks {
  onAdhanStarted?: (session: ActiveAdhanSession) => void;
  onAdhanEnded?: () => void;
  onReminderTriggered?: (banner: ActiveReminderBanner) => void;
}

export const TASBIH_REMINDER_PHRASES = [
  'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
  'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ حَمْداً كَثِيراً طَيِّباً مُبَارَكاً فِيهِ',
  'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ',
  'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ',
  'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَلِيمِ',
];

function parseHHMM(hhmm: string | undefined, fallbackH: number, fallbackM: number): { h: number; m: number } {
  if (!hhmm || typeof hhmm !== 'string') return { h: fallbackH, m: fallbackM };
  const [hh, mm] = hhmm.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return { h: fallbackH, m: fallbackM };
  return {
    h: Math.max(0, Math.min(23, Math.floor(hh))),
    m: Math.max(0, Math.min(59, Math.floor(mm))),
  };
}

export function computeDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getAllowedAdhansForMadhhab(madhhab: UserProfile['madhhab']): AdhanTrack[] {
  if (madhhab === 'jafari') {
    return ADHAN_TRACKS.filter((t) => t.tradition === 'jafari' || t.tradition === 'general');
  }
  return ADHAN_TRACKS.filter((t) => t.tradition === 'sunni' || t.tradition === 'general');
}

export function getSelectedAdhanTrack(prayerKey: PrayerKey, profile: UserProfile): AdhanTrack {
  const allowed = getAllowedAdhansForMadhhab(profile.madhhab);
  const chosenId = profile.prayerAdhans?.[prayerKey];
  if (chosenId) {
    const match = allowed.find((t) => t.id === chosenId);
    if (match) return match;
  }
  if (profile.madhhab === 'jafari') {
    return allowed.find((t) => t.id === 'karbala') ?? allowed[0];
  }
  if (prayerKey === 'fajr') {
    return allowed.find((t) => t.id === 'fajr_soft') ?? allowed[0];
  }
  return allowed.find((t) => t.id === 'makkah') ?? allowed[0];
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!('Notification' in window)) return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export async function showPrayerNotification(
  title: string,
  body: string,
  tag: string,
  options?: {
    url?: string;
    kind?: string;
    prayerKey?: string;
    adhanId?: string;
    requireInteraction?: boolean;
    vibrate?: number[];
  }
) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && 'showNotification' in reg) {
        const notifOptions: NotificationOptions & { vibrate?: number[] } = {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag,
          dir: 'rtl',
          lang: 'ar',
          requireInteraction: options?.requireInteraction ?? false,
          vibrate: options?.vibrate ?? [200, 100, 200],
          data: {
            kind: options?.kind ?? 'prayer',
            prayerKey: options?.prayerKey ?? '',
            adhanId: options?.adhanId ?? '',
            url: options?.url ?? '/',
          },
        };
        await reg.showNotification(title, notifOptions);
        return;
      }
    }
    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag,
      dir: 'rtl',
      lang: 'ar',
    });
  } catch (err) {
    console.warn('Notification error:', err);
  }
}

export async function triggerPrePrayerAlert(
  prayerKey: PrayerKey,
  minutesBefore: number,
  profile: UserProfile,
  callbacks?: SchedulerCallbacks
) {
  const mode: NotifyMode = profile.prayerNotifyModes?.[prayerKey] ?? (prayerKey === 'sunrise' ? 'notify' : 'adhan');
  if (mode === 'silent') return;

  const label = PRAYER_LABELS[prayerKey];
  const title = `تذكير ذكي: اقترب وقت صلاة ${label}`;
  const body = `متبقي ${minutesBefore} دقائق على أذان ${label} في ${profile.city}`;

  triggerHapticFeedback([160, 80, 160], profile.vibrateEnabled !== false);
  if (profile.soundEnabled !== false) {
    playSoftReminderChime();
  }
  callbacks?.onReminderTriggered?.({
    id: `pre-${prayerKey}-${Date.now()}`,
    kind: 'pre_prayer',
    title,
    body,
    section: 'prayer',
    triggeredAt: Date.now(),
  });
  await showPrayerNotification(title, body, `pre-prayer-${prayerKey}`, {
    kind: 'pre_prayer',
    prayerKey,
    url: '/?section=prayer',
    vibrate: [160, 80, 160],
  });
}

export async function triggerAdhkarReminderAlert(
  period: 'morning' | 'evening',
  profile: UserProfile,
  callbacks?: SchedulerCallbacks
) {
  const title = period === 'morning' ? 'تذكير أذكار الصباح' : 'تذكير أذكار المساء';
  const body =
    period === 'morning'
      ? `حافظ على وردك من أذكار الصباح في ${profile.city}`
      : 'حان موعد أذكار المساء — بارك الله في يومك';

  triggerHapticFeedback([200, 90, 200], profile.vibrateEnabled !== false);
  if (profile.soundEnabled !== false) {
    playSoftReminderChime();
  }
  callbacks?.onReminderTriggered?.({
    id: `adhkar-${period}-${Date.now()}`,
    kind: 'adhkar',
    title,
    body,
    section: 'adhkar',
    triggeredAt: Date.now(),
  });
  await showPrayerNotification(title, body, `adhkar-${period}`, {
    kind: 'adhkar',
    url: '/?section=adhkar',
    vibrate: [200, 90, 200],
  });
}

export async function triggerTasbihReminderAlert(
  profile: UserProfile,
  callbacks?: SchedulerCallbacks,
  phraseIndex = new Date().getHours()
) {
  const phrase = TASBIH_REMINDER_PHRASES[Math.abs(phraseIndex) % TASBIH_REMINDER_PHRASES.length];
  const title = 'تذكير التسبيح والذكر';

  triggerHapticFeedback([150, 75, 150], profile.vibrateEnabled !== false);
  if (profile.soundEnabled !== false) {
    playSoftReminderChime();
  }
  callbacks?.onReminderTriggered?.({
    id: `tasbih-${Date.now()}`,
    kind: 'tasbih',
    title,
    body: phrase,
    section: 'tasbih',
    triggeredAt: Date.now(),
  });
  await showPrayerNotification(title, phrase, 'tasbih-reminder', {
    kind: 'tasbih',
    url: '/?section=tasbih',
    vibrate: [150, 75, 150],
  });
}

export async function triggerAdhanAlert(
  prayerKey: PrayerKey,
  profile: UserProfile,
  callbacks?: SchedulerCallbacks
) {
  const mode: NotifyMode = profile.prayerNotifyModes?.[prayerKey] ?? (prayerKey === 'sunrise' ? 'notify' : 'adhan');
  if (mode === 'silent') return;

  const label = PRAYER_LABELS[prayerKey];
  const track = getSelectedAdhanTrack(prayerKey, profile);

  if (mode === 'vibrate') {
    triggerHapticFeedback([300, 150, 300], profile.vibrateEnabled !== false);
    await showPrayerNotification(
      `دخل وقت ${label}`,
      `${profile.city} — حسب توقيت ${profile.city}`,
      `prayer-${prayerKey}`,
      {
        kind: 'prayer',
        prayerKey,
        url: '/?section=prayer',
        vibrate: [300, 150, 300],
      }
    );
    return;
  }

  triggerHapticFeedback([260, 120, 260], profile.vibrateEnabled !== false);

  const isAdhanPlayback = mode === 'adhan' && prayerKey !== 'sunrise';
  await showPrayerNotification(
    prayerKey === 'sunrise' ? 'حان وقت الشروق' : `حان الآن وقت صلاة ${label}`,
    prayerKey === 'sunrise'
      ? `${profile.city} — تطبيق السكينة`
      : `${profile.city} · ${track.name}`,
    `prayer-${prayerKey}`,
    {
      kind: 'prayer',
      prayerKey,
      adhanId: track.id,
      url: isAdhanPlayback ? `/?playPrayer=${prayerKey}&autoPlay=1` : '/?section=prayer',
      requireInteraction: isAdhanPlayback,
      vibrate: [300, 120, 300, 120, 300],
    }
  );

  if (isAdhanPlayback) {
    try {
      unlockAudioEngine();
      stopAllAudioExcept('adhan-alert');
      const { src, fallbackSrc, revoke } = await resolvePlayableAudioUrl(`adhan:${track.id}`, track.url);
      const audio = createManagedAudio('adhan-alert', src);
      const savedPrefs = loadNotificationPreferences(profile);
      audio.volume = Math.max(0.1, Math.min(1, Number(savedPrefs.adhanVolume ?? 1)));
      audio.preload = 'auto';
      let usedFallback = false;

      const baseSession: ActiveAdhanSession = {
        prayerKey,
        prayerLabel: label,
        adhanName: track.name,
        city: profile.city,
        audio,
        blockedByAutoplay: false,
      };

      const resumeAudio = async (): Promise<boolean> => {
        try {
          unlockAudioEngine();
          stopAllAudioExcept('adhan-alert');
          await audio.play();
          callbacks?.onAdhanStarted?.({
            ...baseSession,
            blockedByAutoplay: false,
            resumeAudio,
          });
          return true;
        } catch {
          if (!usedFallback && fallbackSrc && audio.src !== fallbackSrc) {
            usedFallback = true;
            audio.src = fallbackSrc;
            try {
              await audio.play();
              callbacks?.onAdhanStarted?.({
                ...baseSession,
                blockedByAutoplay: false,
                resumeAudio,
              });
              return true;
            } catch {
              return false;
            }
          }
          return false;
        }
      };

      baseSession.resumeAudio = resumeAudio;

      audio.onended = () => {
        destroyAudioElement(audio);
        if (revoke) revoke();
        callbacks?.onAdhanEnded?.();
      };
      audio.onerror = () => {
        if (!usedFallback && fallbackSrc) {
          usedFallback = true;
          audio.src = fallbackSrc;
          audio.play().catch(() => {
            callbacks?.onAdhanStarted?.({
              ...baseSession,
              blockedByAutoplay: true,
              resumeAudio,
            });
          });
          return;
        }
        destroyAudioElement(audio);
        if (revoke) revoke();
        callbacks?.onAdhanEnded?.();
      };

      callbacks?.onAdhanStarted?.(baseSession);
      try {
        await audio.play();
      } catch (err) {
        console.warn('Adhan playback awaiting user tap:', err);
        callbacks?.onAdhanStarted?.({
          ...baseSession,
          blockedByAutoplay: true,
          resumeAudio,
        });
      }
    } catch (err) {
      console.warn('Adhan preparation failed:', err);
      callbacks?.onAdhanEnded?.();
    }
  }
}

function getVerseForDay(dayIndex: number, quranSurahs?: QuranSurah[]) {
  if (quranSurahs && quranSurahs.length > 0) {
    const eligible = quranSurahs.filter((s) => s.ayahs.length >= 3 && s.number >= 2);
    if (eligible.length > 0) {
      const surah = eligible[Math.abs(dayIndex) % eligible.length];
      const ayah = surah.ayahs[Math.abs(dayIndex * 7) % surah.ayahs.length];
      if (ayah && ayah.text.length <= 240) {
        return {
          title: `آية قرآنية · ${surah.name} (${ayah.numberInSurah})`,
          body: `﴿${ayah.text}﴾`,
          url: `/?section=quran&surah=${surah.number}&ayah=${ayah.numberInSurah}`,
        };
      }
    }
  }
  const fallback = CURATED_QURAN_VERSES[Math.abs(dayIndex) % CURATED_QURAN_VERSES.length];
  return {
    title: `آية قرآنية · ${fallback.surahName} (${fallback.ayahNumber})`,
    body: `﴿${fallback.text}﴾`,
    url: `/?section=quran&surah=${fallback.surahNumber}&ayah=${fallback.ayahNumber}`,
  };
}

function mapCategoryToBannerKind(
  category: NotificationCategoryId
): { kind: ActiveReminderBanner['kind']; section: ActiveReminderBanner['section'] } {
  switch (category) {
    case 'prayer_entry':
    case 'prayer_adhan':
      return { kind: 'pre_prayer', section: 'prayer' };
    case 'adhkar_morning':
    case 'adhkar_evening':
      return { kind: 'adhkar', section: 'adhkar' };
    case 'salawat_istighfar':
      return { kind: 'salawat', section: 'tasbih' };
    case 'quran_ayah':
    case 'daily_wird':
      return { kind: 'quran', section: 'quran' };
    case 'tasbih':
      return { kind: 'tasbih', section: 'tasbih' };
    case 'friday':
      return { kind: 'friday', section: 'quran' };
    case 'islamic_occasions':
      return { kind: 'occasion', section: 'home' };
    default:
      return { kind: 'custom', section: 'notifications' };
  }
}

export function getUpcomingSmartAlerts(profile: UserProfile, now = new Date()): ScheduledAlertItem[] {
  if (profile.smartPrayerRemindersEnabled === false) return [];

  const leadMin = Math.max(0, Math.min(60, Number(profile.prePrayerReminderMinutes ?? 10)));
  const today = new Date(now);
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const horizonMs = now.getTime() + 24 * 60 * 60 * 1000;

  const days = [
    computeDailyPrayerTimes(
      today,
      profile.latitude,
      profile.longitude,
      profile.calcMethod,
      profile.madhhab,
      profile.prayerOffsets ?? {}
    ),
    computeDailyPrayerTimes(
      tomorrow,
      profile.latitude,
      profile.longitude,
      profile.calcMethod,
      profile.madhhab,
      profile.prayerOffsets ?? {}
    ),
  ];

  const keys: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const items: ScheduledAlertItem[] = [];

  for (const dayInfo of days) {
    const dayTag = getLocalDateKey(dayInfo.date);
    for (const key of keys) {
      const mode: NotifyMode = profile.prayerNotifyModes?.[key] ?? (key === 'sunrise' ? 'notify' : 'adhan');
      if (mode === 'silent') continue;

      const prayerTime = dayInfo.times[key];
      const track = key !== 'sunrise' ? getSelectedAdhanTrack(key, profile) : undefined;
      const label = PRAYER_LABELS[key];

      if (leadMin > 0 && key !== 'sunrise') {
        const preTime = new Date(prayerTime.getTime() - leadMin * 60_000);
        if (preTime.getTime() > now.getTime() + 1000 && preTime.getTime() <= horizonMs) {
          items.push({
            id: `${dayTag}:pre:${key}`,
            kind: 'pre_prayer',
            prayerKey: key,
            prayerLabel: label,
            triggerTime: preTime,
            adhanName: track?.name,
            mode,
            minutesBefore: leadMin,
          });
        }
      }

      if (prayerTime.getTime() > now.getTime() + 1000 && prayerTime.getTime() <= horizonMs) {
        items.push({
          id: `${dayTag}:at:${key}`,
          kind: 'prayer',
          prayerKey: key,
          prayerLabel: label,
          triggerTime: prayerTime,
          adhanName: mode === 'adhan' ? track?.name : undefined,
          mode,
        });
      }
    }
  }

  return items.sort((a, b) => a.triggerTime.getTime() - b.triggerTime.getTime());
}

export function getUpcomingTasbihSlots(profile: UserProfile, now = new Date()): Date[] {
  if (profile.tasbihReminderEnabled === false) return [];
  const interval = Math.max(1, Math.min(24, Math.round(Number(profile.tasbihReminderIntervalHours ?? 3))));
  const slots: Date[] = [];
  const nowMs = now.getTime();
  const horizonMs = nowMs + 24 * 60 * 60 * 1000;

  for (let dayOffset = 0; dayOffset <= 1; dayOffset++) {
    for (let hour = 7; hour <= 23; hour++) {
      if ((hour - 7) % interval !== 0) continue;
      const dt = new Date(now);
      dt.setDate(now.getDate() + dayOffset);
      dt.setHours(hour, 0, 0, 0);
      const ms = dt.getTime();
      if (ms > nowMs + 1000 && ms <= horizonMs) {
        slots.push(dt);
      }
    }
  }
  return slots;
}

/**
 * Builds the complete, deduplicated rolling schedule across ALL 10+ notification categories
 * for AlarmManager (exact) and WorkManager (periodic/flexible) syncing.
 */
export function buildAllScheduledNotifications(
  profile: UserProfile,
  prefs: NotificationPreferences,
  now = new Date(),
  quranSurahs?: QuranSurah[]
): ScheduledNotificationItem[] {
  if (!prefs.masterEnabled) return [];

  const nowMs = now.getTime();
  const dedup = new Set<string>();
  const list: ScheduledNotificationItem[] = [];

  const pushUnique = (item: Omit<ScheduledNotificationItem, 'requestCode'>) => {
    if (item.triggerMs <= nowMs + 1000) return;
    if (dedup.has(item.id)) return;

    const triggerDate = new Date(item.triggerMs);
    const isAdhan = item.category === 'prayer_adhan';
    if (
      isTimeInQuietHours(triggerDate, prefs.quietHours) &&
      !(isAdhan && prefs.quietHours.allowAdhanDuringQuiet)
    ) {
      return;
    }

    dedup.add(item.id);
    list.push({
      ...item,
      requestCode: hashAlertIdToRequestCode(item.id),
    });
  };

  const c = prefs.categories;
  const prayerKeys: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const leadMin = Math.max(0, Math.min(60, Number(c.prayer_entry.leadMinutes ?? profile.prePrayerReminderMinutes ?? 10)));

  // 1 & 2. Prayer Adhan (3 days exact horizon) + Prayer Entry / Pre-Prayer Reminders
  for (let dayOffset = 0; dayOffset < 3; dayOffset++) {
    const dayDate = new Date(now);
    dayDate.setDate(now.getDate() + dayOffset);
    const dayInfo = computeDailyPrayerTimes(
      dayDate,
      profile.latitude,
      profile.longitude,
      profile.calcMethod,
      profile.madhhab,
      profile.prayerOffsets ?? {}
    );
    const dayTag = getLocalDateKey(dayInfo.date);

    for (const key of prayerKeys) {
      const prayerTime = dayInfo.times[key];
      const label = PRAYER_LABELS[key];
      const profileMode: NotifyMode =
        profile.prayerNotifyModes?.[key] ?? (key === 'sunrise' ? 'notify' : 'adhan');
      if (profileMode === 'silent') continue;

      // 1. Full Adhan (non-sunrise)
      if (key !== 'sunrise' && c.prayer_adhan.enabled && profileMode === 'adhan') {
        const track = getSelectedAdhanTrack(key, profile);
        const effSound: NotificationSoundMode =
          c.prayer_adhan.sound === 'silent' ? 'silent' : c.prayer_adhan.sound;
        pushUnique({
          id: `${dayTag}:prayer_adhan:${key}`,
          category: 'prayer_adhan',
          channelId: NOTIFICATION_CHANNEL_IDS.prayer_adhan,
          title: `حان الآن وقت صلاة ${label}`,
          body: `${profile.city} · ${track.name}`,
          triggerMs: prayerTime.getTime(),
          repeat: 'prayer_times',
          engine: 'alarm_manager',
          sound: effSound,
          volume: Math.max(0.1, Math.min(1, Number(prefs.adhanVolume ?? 1))),
          vibrate: c.prayer_adhan.vibrate,
          prayerKey: key,
          adhanId: track.id,
          adhanUrl: track.url,
          mode: effSound === 'silent' ? 'vibrate' : 'adhan',
          url: `/?playPrayer=${key}&autoPlay=1`,
          highPriority: true,
        });
      }

      // 2. Prayer Entry / Pre-Prayer Alert
      if (c.prayer_entry.enabled) {
        if (key === 'sunrise' && c.prayer_entry.includeSunrise !== false) {
          pushUnique({
            id: `${dayTag}:prayer_entry:sunrise`,
            category: 'prayer_entry',
            channelId: NOTIFICATION_CHANNEL_IDS.prayer_entry,
            title: 'حان وقت الشروق',
            body: `${profile.city} — بداية وقت الضحى بعد قليل`,
            triggerMs: prayerTime.getTime(),
            repeat: 'prayer_times',
            engine: c.prayer_entry.engine,
            sound: c.prayer_entry.sound,
            vibrate: c.prayer_entry.vibrate,
            prayerKey: 'sunrise',
            mode: 'notify',
            url: '/?section=prayer',
            highPriority: true,
          });
        } else if (key !== 'sunrise') {
          if (profileMode === 'notify' || profileMode === 'vibrate' || !c.prayer_adhan.enabled) {
            pushUnique({
              id: `${dayTag}:prayer_entry:at:${key}`,
              category: 'prayer_entry',
              channelId: NOTIFICATION_CHANNEL_IDS.prayer_entry,
              title: `دخل وقت صلاة ${label}`,
              body: `${profile.city} — تقبّل الله طاعتكم`,
              triggerMs: prayerTime.getTime(),
              repeat: 'prayer_times',
              engine: c.prayer_entry.engine,
              sound: profileMode === 'vibrate' ? 'silent' : c.prayer_entry.sound,
              vibrate: profileMode === 'vibrate' ? true : c.prayer_entry.vibrate,
              prayerKey: key,
              mode: profileMode === 'vibrate' ? 'vibrate' : 'notify',
              url: '/?section=prayer',
              highPriority: true,
            });
          }

          if (leadMin > 0) {
            pushUnique({
              id: `${dayTag}:prayer_entry:pre:${key}`,
              category: 'prayer_entry',
              channelId: NOTIFICATION_CHANNEL_IDS.prayer_entry,
              title: `اقترب وقت صلاة ${label}`,
              body: `متبقي ${leadMin} دقائق على أذان ${label} في ${profile.city}`,
              triggerMs: prayerTime.getTime() - leadMin * 60_000,
              repeat: 'prayer_times',
              engine: c.prayer_entry.engine,
              sound: c.prayer_entry.sound,
              vibrate: c.prayer_entry.vibrate,
              prayerKey: key,
              mode: 'notify',
              url: '/?section=prayer',
              highPriority: true,
            });
          }
        }
      }
    }
  }

  // 3. Morning Adhkar (next 7 days)
  if (c.adhkar_morning.enabled) {
    const { h, m } = parseHHMM(c.adhkar_morning.time, 6, 30);
    for (let d = 0; d < 7; d++) {
      const target = new Date(now);
      target.setDate(now.getDate() + d);
      target.setHours(h, m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(target)}:adhkar_morning`,
        category: 'adhkar_morning',
        channelId: NOTIFICATION_CHANNEL_IDS.adhkar_morning,
        title: 'تذكير أذكار الصباح',
        body: `حصن المسلم — حافظ على أذكار الصباح في ${profile.city}`,
        triggerMs: target.getTime(),
        repeat: 'daily',
        engine: c.adhkar_morning.engine,
        sound: c.adhkar_morning.sound,
        vibrate: c.adhkar_morning.vibrate,
        mode: 'notify',
        url: '/?section=adhkar',
        highPriority: true,
      });
    }
  }

  // 4. Evening Adhkar (next 7 days)
  if (c.adhkar_evening.enabled) {
    const { h, m } = parseHHMM(c.adhkar_evening.time, 17, 0);
    for (let d = 0; d < 7; d++) {
      const target = new Date(now);
      target.setDate(now.getDate() + d);
      target.setHours(h, m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(target)}:adhkar_evening`,
        category: 'adhkar_evening',
        channelId: NOTIFICATION_CHANNEL_IDS.adhkar_evening,
        title: 'تذكير أذكار المساء',
        body: 'حان موعد أذكار المساء — بارك الله في يومك وليلتك',
        triggerMs: target.getTime(),
        repeat: 'daily',
        engine: c.adhkar_evening.engine,
        sound: c.adhkar_evening.sound,
        vibrate: c.adhkar_evening.vibrate,
        mode: 'notify',
        url: '/?section=adhkar',
        highPriority: true,
      });
    }
  }

  // 5. Salawat & Istighfar (next 2 days within active window)
  if (c.salawat_istighfar.enabled) {
    const start = parseHHMM(c.salawat_istighfar.time, 9, 0);
    const end = parseHHMM(c.salawat_istighfar.endTime, 22, 0);
    const step = Math.max(1, Math.min(12, Math.round(c.salawat_istighfar.intervalHours ?? 2)));
    for (let d = 0; d < 2; d++) {
      for (let h = start.h; h <= end.h; h += step) {
        const target = new Date(now);
        target.setDate(now.getDate() + d);
        target.setHours(h, start.m, 0, 0);
        const phrase =
          SALAWAT_ISTIGHFAR_PHRASES[(target.getDate() + h) % SALAWAT_ISTIGHFAR_PHRASES.length];
        pushUnique({
          id: `${getLocalDateKey(target)}:salawat_istighfar:${h}`,
          category: 'salawat_istighfar',
          channelId: NOTIFICATION_CHANNEL_IDS.salawat_istighfar,
          title: 'الصلاة على النبي والاستغفار',
          body: phrase,
          triggerMs: target.getTime(),
          repeat: 'every_n_hours',
          engine: c.salawat_istighfar.engine,
          sound: c.salawat_istighfar.sound,
          vibrate: c.salawat_istighfar.vibrate,
          mode: 'notify',
          url: '/?section=tasbih',
        });
      }
    }
  }

  // 6. Daily Quran Ayah (next 7 days)
  if (c.quran_ayah.enabled) {
    const { h, m } = parseHHMM(c.quran_ayah.time, 10, 0);
    const dayOfYear = Math.floor(
      (now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000
    );
    for (let d = 0; d < 7; d++) {
      const target = new Date(now);
      target.setDate(now.getDate() + d);
      target.setHours(h, m, 0, 0);
      const verse = getVerseForDay(dayOfYear + d, quranSurahs);
      pushUnique({
        id: `${getLocalDateKey(target)}:quran_ayah`,
        category: 'quran_ayah',
        channelId: NOTIFICATION_CHANNEL_IDS.quran_ayah,
        title: verse.title,
        body: verse.body,
        triggerMs: target.getTime(),
        repeat: 'daily',
        engine: c.quran_ayah.engine,
        sound: c.quran_ayah.sound,
        vibrate: c.quran_ayah.vibrate,
        mode: 'notify',
        url: verse.url,
      });
    }
  }

  // 7. Daily Quran Wird Reminder (next 7 days)
  if (c.daily_wird.enabled) {
    const { h, m } = parseHHMM(c.daily_wird.time, 20, 30);
    const targetPages = profile.wirdTargetPages ?? 4;
    for (let d = 0; d < 7; d++) {
      const target = new Date(now);
      target.setDate(now.getDate() + d);
      target.setHours(h, m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(target)}:daily_wird`,
        category: 'daily_wird',
        channelId: NOTIFICATION_CHANNEL_IDS.daily_wird,
        title: 'تذكير الورد اليومي من القرآن',
        body: `لا تنسَ وردك اليومي (${targetPages} صفحات) — اللهم اجعل القرآن ربيع قلوبنا`,
        triggerMs: target.getTime(),
        repeat: 'daily',
        engine: c.daily_wird.engine,
        sound: c.daily_wird.sound,
        vibrate: c.daily_wird.vibrate,
        mode: 'notify',
        url: '/?section=quran',
        highPriority: true,
      });
    }
  }

  // 8. Tasbih Reminders (next 2 days within active window)
  if (c.tasbih.enabled) {
    const start = parseHHMM(c.tasbih.time, 7, 0);
    const end = parseHHMM(c.tasbih.endTime, 23, 0);
    const step = Math.max(1, Math.min(24, Math.round(c.tasbih.intervalHours ?? 3)));
    for (let d = 0; d < 2; d++) {
      for (let h = start.h; h <= end.h; h += step) {
        const target = new Date(now);
        target.setDate(now.getDate() + d);
        target.setHours(h, start.m, 0, 0);
        const phrase = TASBIH_REMINDER_PHRASES[h % TASBIH_REMINDER_PHRASES.length];
        pushUnique({
          id: `${getLocalDateKey(target)}:tasbih:${h}`,
          category: 'tasbih',
          channelId: NOTIFICATION_CHANNEL_IDS.tasbih,
          title: 'تذكير التسبيح والذكر',
          body: phrase,
          triggerMs: target.getTime(),
          repeat: 'every_n_hours',
          engine: c.tasbih.engine,
          sound: c.tasbih.sound,
          vibrate: c.tasbih.vibrate,
          mode: 'notify',
          url: '/?section=tasbih',
        });
      }
    }
  }

  // 9. Friday Reminders (Surah Al-Kahf + Hour of Response / Salawat) — next 2 Fridays
  if (c.friday.enabled) {
    const kahf = parseHHMM(c.friday.fridayKahfTime ?? c.friday.time, 9, 30);
    const salawatFri = parseHHMM(c.friday.fridaySalawatTime, 16, 0);
    for (let d = 0; d < 14; d++) {
      const probe = new Date(now);
      probe.setDate(now.getDate() + d);
      if (probe.getDay() !== 5) continue;

      const kahfTime = new Date(probe);
      kahfTime.setHours(kahf.h, kahf.m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(kahfTime)}:friday:kahf`,
        category: 'friday',
        channelId: NOTIFICATION_CHANNEL_IDS.friday,
        title: 'جمعة مباركة · سورة الكهف',
        body: 'لا تنسَ قراءة سورة الكهف والإكثار من الصلاة على النبي ﷺ يوم الجمعة',
        triggerMs: kahfTime.getTime(),
        repeat: 'weekly',
        engine: c.friday.engine,
        sound: c.friday.sound,
        vibrate: c.friday.vibrate,
        mode: 'notify',
        url: '/?section=quran&surah=18&ayah=1',
        highPriority: true,
      });

      const hourResp = new Date(probe);
      hourResp.setHours(salawatFri.h, salawatFri.m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(hourResp)}:friday:salawat`,
        category: 'friday',
        channelId: NOTIFICATION_CHANNEL_IDS.friday,
        title: 'ساعة الاستجابة يوم الجمعة',
        body: 'أكثر من الدعاء والصلاة على النبي ﷺ في آخر ساعة من يوم الجمعة',
        triggerMs: hourResp.getTime(),
        repeat: 'weekly',
        engine: c.friday.engine,
        sound: c.friday.sound,
        vibrate: c.friday.vibrate,
        mode: 'notify',
        url: '/?section=adhkar',
        highPriority: true,
      });
    }
  }

  // 10. Islamic Occasions & White Days (next 35 days Hijri scan)
  if (c.islamic_occasions.enabled) {
    const { h, m } = parseHHMM(c.islamic_occasions.time, 8, 0);
    for (let d = 0; d < 35; d++) {
      const probe = new Date(now);
      probe.setDate(now.getDate() + d);
      probe.setHours(h, m, 0, 0);
      const events = getHijriOccasionsForDate(probe, c.islamic_occasions.includeWhiteDays !== false);
      for (const ev of events) {
        pushUnique({
          id: `${getLocalDateKey(probe)}:occasion:${ev.key}`,
          category: 'islamic_occasions',
          channelId: NOTIFICATION_CHANNEL_IDS.islamic_occasions,
          title: ev.title,
          body: ev.body,
          triggerMs: probe.getTime(),
          repeat: 'hijri_events',
          engine: c.islamic_occasions.engine,
          sound: c.islamic_occasions.sound,
          vibrate: c.islamic_occasions.vibrate,
          mode: 'notify',
          url: '/?section=home',
        });
      }
    }
  }

  // 11. Custom User Reminders (next 7 days)
  for (const custom of prefs.customReminders) {
    if (!custom.enabled) continue;
    const { h, m } = parseHHMM(custom.time, 12, 0);
    for (let d = 0; d < 7; d++) {
      const target = new Date(now);
      target.setDate(now.getDate() + d);
      if (custom.daysOfWeek.length > 0 && !custom.daysOfWeek.includes(target.getDay())) {
        continue;
      }
      target.setHours(h, m, 0, 0);
      pushUnique({
        id: `${getLocalDateKey(target)}:custom:${custom.id}`,
        category: 'custom',
        channelId: NOTIFICATION_CHANNEL_IDS.custom,
        title: custom.title.trim() || 'تذكير من السكينة',
        body: custom.body.trim() || 'حان موعد التذكير المخصص',
        triggerMs: target.getTime(),
        repeat: custom.daysOfWeek.length > 0 ? 'weekly' : 'daily',
        engine: custom.engine,
        sound: custom.sound,
        vibrate: custom.vibrate,
        mode: 'notify',
        url: '/?section=notifications',
      });
    }
  }

  list.sort((a, b) => a.triggerMs - b.triggerMs);
  return list;
}

export async function triggerCategoryTestNotification(
  category: NotificationCategoryId,
  profile: UserProfile,
  prefs: NotificationPreferences,
  callbacks?: SchedulerCallbacks,
  customOverride?: { title: string; body: string; sound?: NotificationSoundMode; vibrate?: boolean }
): Promise<{ usedNative: boolean; ok: boolean; message: string }> {
  const catPref = category === 'custom' ? null : prefs.categories[category];
  const sound: NotificationSoundMode = customOverride?.sound ?? catPref?.sound ?? 'chime';
  const vibrate = customOverride?.vibrate ?? catPref?.vibrate ?? true;
  const channelId = NOTIFICATION_CHANNEL_IDS[category];

  let title = customOverride?.title || 'تجربة إشعار السكينة';
  let body = customOverride?.body || 'تم إرسال الإشعار التجريبي بنجاح';
  let adhanUrl: string | undefined;

  if (!customOverride) {
    switch (category) {
      case 'prayer_adhan': {
        const track = getSelectedAdhanTrack('dhuhr', profile);
        title = 'تجربة الأذان الكامل · صلاة الظهر';
        body = `${profile.city} · ${track.name}`;
        adhanUrl = track.url;
        break;
      }
      case 'prayer_entry':
        title = 'اقترب وقت صلاة العصر';
        body = `متبقي ${prefs.categories.prayer_entry.leadMinutes ?? 10} دقائق على الأذان في ${profile.city}`;
        break;
      case 'adhkar_morning':
        title = 'تذكير أذكار الصباح';
        body = `حافظ على وردك من أذكار الصباح في ${profile.city}`;
        break;
      case 'adhkar_evening':
        title = 'تذكير أذكار المساء';
        body = 'حان موعد أذكار المساء — بارك الله في يومك';
        break;
      case 'salawat_istighfar':
        title = 'الصلاة على النبي والاستغفار';
        body = SALAWAT_ISTIGHFAR_PHRASES[0];
        break;
      case 'quran_ayah':
        title = `آية قرآنية · ${CURATED_QURAN_VERSES[0].surahName}`;
        body = `﴿${CURATED_QURAN_VERSES[0].text}﴾`;
        break;
      case 'daily_wird':
        title = 'تذكير الورد اليومي من القرآن';
        body = `لا تنسَ وردك اليومي (${profile.wirdTargetPages ?? 4} صفحات)`;
        break;
      case 'tasbih':
        title = 'تذكير التسبيح والذكر';
        body = TASBIH_REMINDER_PHRASES[0];
        break;
      case 'friday':
        title = 'جمعة مباركة · سورة الكهف';
        body = 'لا تنسَ قراءة سورة الكهف والإكثار من الصلاة على النبي ﷺ';
        break;
      case 'islamic_occasions':
        title = 'مناسبة إسلامية مباركة';
        body = 'تذكير بفضل الأيام البيض والمناسبات الهجرية القادمة';
        break;
      default:
        break;
    }
  }

  // Prefer true Native Android notification / Adhan Foreground Service
  if (isAndroidNativeApp()) {
    const ok = await triggerNativeTestNotification({
      category,
      channelId,
      title,
      body,
      adhanUrl,
      sound,
      volume: Math.max(0.1, Math.min(1, Number(prefs.adhanVolume ?? 1))),
      vibrate,
    });
    return {
      usedNative: true,
      ok,
      message: ok
        ? 'تم إرسال الإشعار التجريبي عبر نظام Android الأصلي.'
        : 'تعذر إطلاق الإشعار التجريبي على Android — تأكد من منح صلاحية الإشعارات.',
    };
  }

  // Browser / PWA fallback preview
  if (category === 'prayer_adhan' && sound !== 'silent') {
    await triggerAdhanAlert('dhuhr', profile, callbacks);
    return {
      usedNative: false,
      ok: true,
      message: 'تم تشغيل تجربة الأذان داخل المتصفح (يعمل في الخلفية الكاملة عبر Android Native عند التثبيت).',
    };
  }

  if (vibrate) {
    triggerHapticFeedback([160, 80, 160], true);
  }
  if (sound !== 'silent') {
    playSoftReminderChime();
  }
  const meta = mapCategoryToBannerKind(category);
  callbacks?.onReminderTriggered?.({
    id: `test-${category}-${Date.now()}`,
    kind: meta.kind,
    title,
    body,
    section: meta.section,
    triggeredAt: Date.now(),
  });
  await showPrayerNotification(title, body, `test-${category}`, {
    kind: category,
    url: '/?section=notifications',
    vibrate: vibrate ? [160, 80, 160] : [],
  });
  return {
    usedNative: false,
    ok: true,
    message: 'تم إرسال تجربة الإشعار داخل المتصفح. للتشغيل الحقيقي بعد إغلاق التطبيق، ابنِ نسخة Android Native.',
  };
}

export function buildPrayerNativeConfig(profile: UserProfile): SakinaPrayerNativeConfig {
  return {
    city: profile.city,
    latitude: profile.latitude,
    longitude: profile.longitude,
    madhhab: profile.madhhab,
    calcMethod: profile.calcMethod,
    prayerOffsets: profile.prayerOffsets ?? {},
    prayerAdhans: profile.prayerAdhans ?? {},
    prayerNotifyModes: profile.prayerNotifyModes ?? {},
    timezone: getCurrentTimezone(),
  };
}

export function syncAllSchedulesNow(
  profile: UserProfile,
  prefsOverride?: NotificationPreferences,
  quranSurahs?: QuranSurah[]
): ScheduledNotificationItem[] {
  const prefs = prefsOverride ?? loadNotificationPreferences(profile);
  const currentTz = getCurrentTimezone();
  const updatedPrefs: NotificationPreferences = {
    ...prefs,
    lastTimezone: currentTz,
    lastScheduledAt: Date.now(),
  };
  saveNotificationPreferences(updatedPrefs);

  const scheduled = buildAllScheduledNotifications(profile, updatedPrefs, new Date(), quranSurahs);
  const prayerConfig = buildPrayerNativeConfig(profile);

  // Sync V2 rich schedule to Capacitor Android Plugin / WebView Bridge
  void syncNativeNotificationScheduleV2(updatedPrefs, scheduled, prayerConfig);

  // Also sync legacy format to keep older WebView wrappers working seamlessly
  const swPayloads: SwScheduledAlertPayload[] = scheduled.slice(0, 80).map((item) => ({
    id: item.id,
    kind:
      item.category === 'prayer_adhan'
        ? 'prayer'
        : item.category === 'prayer_entry'
          ? 'pre_prayer'
          : item.category === 'adhkar_morning' || item.category === 'adhkar_evening'
            ? 'adhkar'
            : item.category === 'tasbih'
              ? 'tasbih'
              : item.category,
    category: item.category,
    channelId: item.channelId,
    requestCode: item.requestCode,
    engine: item.engine,
    sound: item.sound,
    volume: item.volume,
    vibrate: item.vibrate,
    prayerKey: item.prayerKey,
    adhanId: item.adhanId,
    adhanUrl: item.adhanUrl,
    mode: item.mode,
    title: item.title,
    body: item.body,
    url: item.url,
    triggerMs: item.triggerMs,
  }));

  void syncAlertsToServiceWorker(swPayloads);
  syncNativeAndroidAlarms(swPayloads);

  return scheduled;
}

export function schedulePrayerAndAdhkarTimers(
  profile: UserProfile,
  callbacks?: SchedulerCallbacks,
  quranSurahs?: QuranSurah[]
): () => void {
  const timers: number[] = [];
  const now = new Date();
  const prefs = loadNotificationPreferences(profile);
  const scheduled = syncAllSchedulesNow(profile, prefs, quranSurahs);

  const next24hMs = now.getTime() + 24 * 60 * 60 * 1000;
  const nearItems = scheduled.filter((item) => item.triggerMs <= next24hMs);

  const dispatchItem = (item: ScheduledNotificationItem) => {
    // Persistent deduplication: guarantees zero duplicate alerts
    if (!markAlertFiredIfNew(item.id)) return;

    // On real Android Native app, AlarmManager/WorkManager handles background firing directly
    // Only dispatch foreground in-app banners/audio if NOT already handled natively in background
    if (isAndroidNativeApp() && document.visibilityState !== 'visible') {
      return;
    }

    if (item.category === 'prayer_adhan' && item.prayerKey) {
      void triggerAdhanAlert(item.prayerKey, profile, callbacks);
      return;
    }
    if (item.category === 'prayer_entry' && item.prayerKey && item.id.includes(':pre:')) {
      void triggerPrePrayerAlert(
        item.prayerKey,
        prefs.categories.prayer_entry.leadMinutes ?? 10,
        profile,
        callbacks
      );
      return;
    }
    if (item.category === 'adhkar_morning') {
      void triggerAdhkarReminderAlert('morning', profile, callbacks);
      return;
    }
    if (item.category === 'adhkar_evening') {
      void triggerAdhkarReminderAlert('evening', profile, callbacks);
      return;
    }
    if (item.category === 'tasbih') {
      void triggerTasbihReminderAlert(profile, callbacks, new Date(item.triggerMs).getHours());
      return;
    }

    if (item.vibrate) {
      triggerHapticFeedback([160, 80, 160], profile.vibrateEnabled !== false);
    }
    if (item.sound !== 'silent' && profile.soundEnabled !== false) {
      playSoftReminderChime();
    }
    const meta = mapCategoryToBannerKind(item.category);
    callbacks?.onReminderTriggered?.({
      id: item.id,
      kind: meta.kind,
      title: item.title,
      body: item.body,
      section: meta.section,
      triggeredAt: Date.now(),
    });
    void showPrayerNotification(item.title, item.body, item.id, {
      kind: item.category,
      prayerKey: item.prayerKey,
      adhanId: item.adhanId,
      url: item.url,
      vibrate: item.vibrate ? [160, 80, 160] : [],
    });
  };

  for (const item of nearItems) {
    const diffMs = item.triggerMs - now.getTime();
    if (diffMs > 1000 && diffMs <= 24 * 60 * 60 * 1000) {
      timers.push(window.setTimeout(() => dispatchItem(item), diffMs));
    }
  }

  // Heartbeat every 30s to catch tab sleep drift + timezone/date change auto-reschedule
  let knownTimezone = getCurrentTimezone();
  let knownDateKey = getLocalDateKey(now);

  const intervalId = window.setInterval(() => {
    const tickNow = new Date();
    const tickMs = tickNow.getTime();
    const tickTz = getCurrentTimezone();
    const tickDate = getLocalDateKey(tickNow);

    if (tickTz !== knownTimezone || tickDate !== knownDateKey) {
      knownTimezone = tickTz;
      knownDateKey = tickDate;
      syncAllSchedulesNow(profile, loadNotificationPreferences(profile), quranSurahs);
      return;
    }

    for (const item of nearItems) {
      const delta = tickMs - item.triggerMs;
      if (delta >= 0 && delta <= 90_000) {
        dispatchItem(item);
      }
    }
  }, 30_000);

  const handleVisibilityResync = () => {
    if (document.visibilityState === 'visible') {
      const currTz = getCurrentTimezone();
      const currDate = getLocalDateKey(new Date());
      if (currTz !== knownTimezone || currDate !== knownDateKey) {
        knownTimezone = currTz;
        knownDateKey = currDate;
        syncAllSchedulesNow(profile, loadNotificationPreferences(profile), quranSurahs);
      }
    }
  };
  document.addEventListener('visibilitychange', handleVisibilityResync);

  return () => {
    timers.forEach((id) => window.clearTimeout(id));
    window.clearInterval(intervalId);
    document.removeEventListener('visibilitychange', handleVisibilityResync);
  };
}

export async function precacheMadhhabAdhans(
  madhhab: UserProfile['madhhab'],
  onProgress?: (completed: number, total: number, trackName: string) => void
): Promise<{ cachedCount: number; total: number }> {
  const tracks = getAllowedAdhansForMadhhab(madhhab);
  let cachedCount = 0;

  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const key = `adhan:${track.id}`;
    onProgress?.(i, tracks.length, track.name);

    // Cache natively on Android internal storage for offline Foreground Service Adhan playback
    if (isAndroidNativeApp()) {
      void cacheAdhanAudioNatively(track.id, track.url);
    }

    const existing = await getOfflineAudioBlob(key);
    if (existing?.blob) {
      cachedCount++;
      continue;
    }
    try {
      await downloadAudioWithProgress(
        key,
        track.url,
        { category: 'adhan', title: track.name },
        () => {}
      );
      cachedCount++;
    } catch {
      // Skip failing remote track while caching remaining tracks
    }
  }
  onProgress?.(tracks.length, tracks.length, 'اكتمل');
  return { cachedCount, total: tracks.length };
}

export async function ensureSelectedAdhansCached(profile: UserProfile): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const prayerKeys: PrayerKey[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const uniqueTracks = new Map<string, AdhanTrack>();
  for (const key of prayerKeys) {
    const mode = profile.prayerNotifyModes?.[key] ?? 'adhan';
    if (mode !== 'adhan') continue;
    const track = getSelectedAdhanTrack(key, profile);
    uniqueTracks.set(track.id, track);
  }
  for (const track of uniqueTracks.values()) {
    if (isAndroidNativeApp()) {
      void cacheAdhanAudioNatively(track.id, track.url);
    }
    const offlineKey = `adhan:${track.id}`;
    const existing = await getOfflineAudioBlob(offlineKey).catch(() => null);
    if (existing?.blob) continue;
    try {
      await downloadAudioWithProgress(
        offlineKey,
        track.url,
        { category: 'adhan', title: track.name },
        () => {}
      );
    } catch {
      // Best-effort silent cache
    }
  }
}

export function formatAlertSummary(alert: ScheduledAlertItem): string {
  const timeText = formatTimeArabic(alert.triggerTime);
  if (alert.kind === 'pre_prayer') {
    return `تذكير قبل ${alert.prayerLabel} بـ ${alert.minutesBefore} د · ${timeText}`;
  }
  return alert.adhanName
    ? `أذان ${alert.prayerLabel} (${alert.adhanName}) · ${timeText}`
    : `تنبيه ${alert.prayerLabel} · ${timeText}`;
}
