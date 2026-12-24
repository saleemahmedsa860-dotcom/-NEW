import type { UserProfile } from '../types/islamic';
import type {
  CustomReminderItem,
  NotificationCategoryId,
  NotificationPreferences,
  NotificationSoundMode,
  QuietHoursSettings,
} from '../types/notifications';

export const NOTIFICATION_PREFS_KEY = 'sakina_notification_prefs_v2';
export const FIRED_ALERTS_LEDGER_KEY = 'sakina_fired_alerts_ledger_v1';
const LEDGER_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getCurrentTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function createDefaultNotificationPreferences(
  profile?: Partial<UserProfile>
): NotificationPreferences {
  const defaultVibrate = profile?.vibrateEnabled !== false;
  const defaultSound: NotificationSoundMode =
    profile?.soundEnabled === false ? 'silent' : 'chime';

  return {
    version: 2,
    masterEnabled: true,
    adhanVolume: 1,
    lastTimezone: getCurrentTimezone(),
    lastScheduledAt: 0,
    quietHours: {
      enabled: false,
      startTime: '23:00',
      endTime: '04:30',
      allowAdhanDuringQuiet: true,
    },
    categories: {
      prayer_adhan: {
        id: 'prayer_adhan',
        enabled: true,
        time: '00:00',
        repeat: 'prayer_times',
        sound: 'adhan',
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      prayer_entry: {
        id: 'prayer_entry',
        enabled: profile?.smartPrayerRemindersEnabled !== false,
        time: '00:00',
        repeat: 'prayer_times',
        leadMinutes: profile?.prePrayerReminderMinutes ?? 10,
        includeSunrise: true,
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      adhkar_morning: {
        id: 'adhkar_morning',
        enabled: profile?.morningAdhkarEnabled !== false,
        time: profile?.morningAdhkarTime ?? '06:30',
        repeat: 'daily',
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      adhkar_evening: {
        id: 'adhkar_evening',
        enabled: profile?.eveningAdhkarEnabled !== false,
        time: profile?.eveningAdhkarTime ?? '17:00',
        repeat: 'daily',
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      salawat_istighfar: {
        id: 'salawat_istighfar',
        enabled: true,
        time: '09:00',
        endTime: '22:00',
        repeat: 'every_n_hours',
        intervalHours: 2,
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'work_manager',
      },
      quran_ayah: {
        id: 'quran_ayah',
        enabled: true,
        time: '10:00',
        repeat: 'daily',
        intervalHours: 12,
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'work_manager',
      },
      daily_wird: {
        id: 'daily_wird',
        enabled: true,
        time: '20:30',
        repeat: 'daily',
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      tasbih: {
        id: 'tasbih',
        enabled: profile?.tasbihReminderEnabled !== false,
        time: '07:00',
        endTime: '23:00',
        repeat: 'every_n_hours',
        intervalHours: Math.max(
          1,
          Math.min(24, Math.round(Number(profile?.tasbihReminderIntervalHours ?? 3)))
        ),
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'work_manager',
      },
      friday: {
        id: 'friday',
        enabled: true,
        time: '09:30',
        repeat: 'weekly',
        daysOfWeek: [5],
        fridayKahfTime: '09:30',
        fridaySalawatTime: '16:00',
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'alarm_manager',
      },
      islamic_occasions: {
        id: 'islamic_occasions',
        enabled: true,
        time: '08:00',
        repeat: 'hijri_events',
        includeWhiteDays: true,
        sound: defaultSound,
        vibrate: defaultVibrate,
        engine: 'work_manager',
      },
    },
    customReminders: [],
  };
}

export function loadNotificationPreferences(profile?: Partial<UserProfile>): NotificationPreferences {
  const defaults = createDefaultNotificationPreferences(profile);
  if (typeof window === 'undefined') return defaults;

  try {
    const raw = window.localStorage.getItem(NOTIFICATION_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const mergedCategories = { ...defaults.categories };
    if (parsed.categories && typeof parsed.categories === 'object') {
      for (const key of Object.keys(defaults.categories) as Array<
        Exclude<NotificationCategoryId, 'custom'>
      >) {
        if (parsed.categories[key]) {
          mergedCategories[key] = {
            ...defaults.categories[key],
            ...parsed.categories[key],
            id: key,
          };
        }
      }
    }

    const customList: CustomReminderItem[] = Array.isArray(parsed.customReminders)
      ? parsed.customReminders
          .filter((item): item is CustomReminderItem =>
            Boolean(item && typeof item.id === 'string' && typeof item.title === 'string')
          )
          .slice(0, 30)
      : [];

    const quietHours: QuietHoursSettings = {
      ...defaults.quietHours,
      ...(parsed.quietHours ?? {}),
    };

    return {
      version: 2,
      masterEnabled: parsed.masterEnabled !== false,
      adhanVolume:
        typeof parsed.adhanVolume === 'number' && Number.isFinite(parsed.adhanVolume)
          ? Math.max(0.1, Math.min(1, parsed.adhanVolume))
          : 1,
      lastTimezone:
        typeof parsed.lastTimezone === 'string' && parsed.lastTimezone
          ? parsed.lastTimezone
          : defaults.lastTimezone,
      lastScheduledAt:
        typeof parsed.lastScheduledAt === 'number' ? parsed.lastScheduledAt : 0,
      quietHours,
      categories: mergedCategories,
      customReminders: customList,
    };
  } catch {
    return defaults;
  }
}

export function saveNotificationPreferences(prefs: NotificationPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIFICATION_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function isTimeInQuietHours(date: Date, quietHours: QuietHoursSettings): boolean {
  if (!quietHours.enabled) return false;
  const parseMinutes = (hhmm: string): number | null => {
    const [h, m] = hhmm.split(':').map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    return h * 60 + m;
  };
  const start = parseMinutes(quietHours.startTime);
  const end = parseMinutes(quietHours.endTime);
  if (start === null || end === null || start === end) return false;

  const current = date.getHours() * 60 + date.getMinutes();
  if (start < end) {
    return current >= start && current < end;
  }
  // Overnight quiet window (e.g. 23:00 -> 04:30)
  return current >= start || current < end;
}

export function hashAlertIdToRequestCode(alertId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < alertId.length; i++) {
    hash ^= alertId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) & 0x7fffffff;
}

function readFiredLedger(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_ALERTS_LEDGER_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - LEDGER_TTL_MS;
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && ts >= cutoff) {
        pruned[k] = ts;
      }
    }
    return pruned;
  } catch {
    return {};
  }
}

export function hasAlertFired(alertId: string): boolean {
  const ledger = readFiredLedger();
  return Boolean(ledger[alertId]);
}

export function markAlertFiredIfNew(alertId: string): boolean {
  if (typeof window === 'undefined') return true;
  const ledger = readFiredLedger();
  if (ledger[alertId]) return false;
  ledger[alertId] = Date.now();
  try {
    window.localStorage.setItem(FIRED_ALERTS_LEDGER_KEY, JSON.stringify(ledger));
  } catch {
    // Ignore storage quota errors
  }
  return true;
}

export function clearFiredAlertsLedger(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(FIRED_ALERTS_LEDGER_KEY);
  } catch {
    // Ignore
  }
}
