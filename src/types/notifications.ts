import type { PrayerKey } from './islamic';

export type NotificationCategoryId =
  | 'prayer_adhan'
  | 'prayer_entry'
  | 'adhkar_morning'
  | 'adhkar_evening'
  | 'salawat_istighfar'
  | 'quran_ayah'
  | 'daily_wird'
  | 'tasbih'
  | 'friday'
  | 'islamic_occasions'
  | 'custom';

export type NotificationSoundMode = 'adhan' | 'adhan_soft' | 'chime' | 'bell' | 'silent';

export type NotificationRepeatMode =
  | 'prayer_times'
  | 'daily'
  | 'weekly'
  | 'every_n_hours'
  | 'hijri_events';

export type SchedulingEngine = 'alarm_manager' | 'work_manager';

export interface NotificationCategoryPreference {
  id: Exclude<NotificationCategoryId, 'custom'>;
  enabled: boolean;
  time: string; // HH:mm
  endTime?: string; // HH:mm for periodic windows
  repeat: NotificationRepeatMode;
  intervalHours?: number; // for every_n_hours
  daysOfWeek?: number[]; // 0 = Sun ... 5 = Fri ... 6 = Sat
  leadMinutes?: number; // for prayer_entry
  includeSunrise?: boolean; // for prayer_entry
  includeWhiteDays?: boolean; // for islamic_occasions (13, 14, 15 Hijri)
  fridayKahfTime?: string; // HH:mm
  fridaySalawatTime?: string; // HH:mm
  sound: NotificationSoundMode;
  vibrate: boolean;
  engine: SchedulingEngine;
}

export interface CustomReminderItem {
  id: string;
  title: string;
  body: string;
  enabled: boolean;
  time: string; // HH:mm
  daysOfWeek: number[]; // 0..6, empty = daily
  sound: NotificationSoundMode;
  vibrate: boolean;
  engine: SchedulingEngine;
}

export interface QuietHoursSettings {
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  allowAdhanDuringQuiet: boolean;
}

export interface NotificationPreferences {
  version: number;
  masterEnabled: boolean;
  adhanVolume?: number; // 0.1 to 1.0
  lastTimezone: string;
  lastScheduledAt: number;
  quietHours: QuietHoursSettings;
  categories: Record<Exclude<NotificationCategoryId, 'custom'>, NotificationCategoryPreference>;
  customReminders: CustomReminderItem[];
}

export interface ScheduledNotificationItem {
  id: string; // deterministic dedup key
  requestCode: number;
  category: NotificationCategoryId;
  channelId: string;
  title: string;
  body: string;
  triggerMs: number;
  repeat: NotificationRepeatMode;
  engine: SchedulingEngine;
  sound: NotificationSoundMode;
  volume?: number; // 0.1 to 1.0 for Adhan playback
  vibrate: boolean;
  prayerKey?: PrayerKey;
  adhanId?: string;
  adhanUrl?: string;
  mode: string;
  url: string;
  ongoing?: boolean;
  highPriority?: boolean;
}

export interface NativePermissionStatus {
  platform: 'android-capacitor' | 'android-webview' | 'web';
  isNativeAndroid: boolean;
  sdkInt: number;
  notificationsGranted: boolean;
  exactAlarmsGranted: boolean;
  batteryOptimizationIgnored: boolean;
  channelsReady: boolean;
  scheduledCount: number;
  lastSyncAt: number;
  timezone: string;
}
