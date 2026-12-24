import { Capacitor, registerPlugin } from '@capacitor/core';
import { auth } from './firebase';
import type { UserProfile } from '../types/islamic';
import type {
  NativePermissionStatus,
  NotificationCategoryId,
  NotificationPreferences,
  NotificationSoundMode,
  ScheduledNotificationItem,
} from '../types/notifications';
import { getCurrentTimezone } from './notificationPreferences';

export interface SwScheduledAlertPayload {
  id: string;
  kind: 'pre_prayer' | 'prayer' | 'adhkar' | 'tasbih' | string;
  category?: NotificationCategoryId;
  channelId?: string;
  requestCode?: number;
  engine?: 'alarm_manager' | 'work_manager';
  sound?: NotificationSoundMode;
  volume?: number;
  vibrate?: boolean;
  prayerKey?: string;
  adhanId?: string;
  adhanUrl?: string;
  mode: string;
  title: string;
  body: string;
  url?: string;
  triggerMs: number;
}

export interface SakinaPrayerNativeConfig {
  city: string;
  latitude: number;
  longitude: number;
  madhhab: string;
  calcMethod: string;
  prayerOffsets: Partial<Record<string, number>>;
  prayerAdhans: Partial<Record<string, string>>;
  prayerNotifyModes: Partial<Record<string, string>>;
  timezone: string;
}

interface SakinaNotificationsCapacitorPlugin {
  getStatus(): Promise<Partial<NativePermissionStatus>>;
  requestPermissions(): Promise<{ notificationsGranted: boolean; exactAlarmsGranted: boolean }>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  openNotificationChannelSettings(options: { channelId: string }): Promise<void>;
  saveSettingsAndSchedule(options: {
    settingsJson: string;
    alertsJson: string;
    prayerConfigJson: string;
  }): Promise<{ scheduledCount: number }>;
  cacheAdhanAudio(options: { adhanId: string; url: string }): Promise<{ cached: boolean; path?: string }>;
  cancelAll(): Promise<void>;
  stopAdhan(): Promise<void>;
  testNotification(options: {
    category: string;
    channelId: string;
    title: string;
    body: string;
    adhanUrl?: string;
    sound: string;
    volume?: number;
    vibrate: boolean;
  }): Promise<{ ok: boolean }>;
  hasVibrator(): Promise<{ supported: boolean }>;
  vibratePattern(options: { durations: number[]; amplitude?: number }): Promise<{ ok: boolean }>;
}

const NativePlugin = registerPlugin<SakinaNotificationsCapacitorPlugin>('SakinaNotifications');

interface SakinaAndroidBridge {
  schedulePrayersJson?: (jsonPayload: string) => void;
  scheduleNotificationsV2?: (settingsJson: string, alertsJson: string, prayerConfigJson: string) => void;
  cancelAllAlarms?: () => void;
  stopAdhanService?: () => void;
  isBatteryOptimizationIgnored?: () => boolean;
  canScheduleExactAlarms?: () => boolean;
  areNotificationsEnabled?: () => boolean;
  openBatteryOptimizationSettings?: () => void;
  openExactAlarmSettings?: () => void;
  openNotificationSettings?: (channelId?: string) => void;
  requestNotificationPermission?: () => void;
  getAndroidSdkInt?: () => number;
  getScheduledAlarmCount?: () => number;
  cacheAdhanAudio?: (adhanId: string, url: string) => void;
  triggerTestNotification?: (payloadJson: string) => void;
  hasVibrator?: () => boolean;
  vibratePattern?: (durationsJson: string) => void;
  vibrateWithIntensity?: (durationsJson: string, amplitude: number) => boolean;
}

declare global {
  interface Window {
    SakinaAndroid?: SakinaAndroidBridge;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export async function queryNativeVibratorSupport(): Promise<boolean | null> {
  if (typeof window === 'undefined') return null;
  if (typeof window.SakinaAndroid?.hasVibrator === 'function') {
    try {
      return Boolean(window.SakinaAndroid.hasVibrator());
    } catch {
      return null;
    }
  }
  if (isCapacitorAndroid()) {
    try {
      const res = await NativePlugin.hasVibrator();
      if (typeof res?.supported === 'boolean') {
        return res.supported;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function triggerNativeCapacitorVibration(durations: number[], amplitude = -1): boolean {
  if (!isCapacitorAndroid()) return false;
  try {
    void NativePlugin.vibratePattern({ durations, amplitude }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

export function isCapacitorAndroid(): boolean {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
      return true;
    }
    return typeof window !== 'undefined' && Boolean(window.SakinaAndroid);
  } catch {
    return typeof window !== 'undefined' && Boolean(window.SakinaAndroid);
  }
}

export function isAndroidNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    isCapacitorAndroid() ||
      window.SakinaAndroid?.scheduleNotificationsV2 ||
      window.SakinaAndroid?.schedulePrayersJson
  );
}

export async function getNativeNotificationStatus(
  fallbackScheduledCount = 0
): Promise<NativePermissionStatus> {
  const timezone = getCurrentTimezone();

  if (isCapacitorAndroid()) {
    try {
      const status = await NativePlugin.getStatus();
      return {
        platform: 'android-capacitor',
        isNativeAndroid: true,
        sdkInt: status.sdkInt ?? 34,
        notificationsGranted: Boolean(status.notificationsGranted),
        exactAlarmsGranted: Boolean(status.exactAlarmsGranted),
        batteryOptimizationIgnored: Boolean(status.batteryOptimizationIgnored),
        channelsReady: status.channelsReady !== false,
        scheduledCount: status.scheduledCount ?? fallbackScheduledCount,
        lastSyncAt: status.lastSyncAt ?? Date.now(),
        timezone: status.timezone || timezone,
      };
    } catch {
      // Fallback to WebView bridge below
    }
  }

  if (typeof window !== 'undefined' && window.SakinaAndroid) {
    const b = window.SakinaAndroid;
    return {
      platform: 'android-webview',
      isNativeAndroid: true,
      sdkInt: b.getAndroidSdkInt?.() ?? 34,
      notificationsGranted: b.areNotificationsEnabled?.() ?? true,
      exactAlarmsGranted: b.canScheduleExactAlarms?.() ?? true,
      batteryOptimizationIgnored: b.isBatteryOptimizationIgnored?.() ?? false,
      channelsReady: true,
      scheduledCount: b.getScheduledAlarmCount?.() ?? fallbackScheduledCount,
      lastSyncAt: Date.now(),
      timezone,
    };
  }

  const webGranted =
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission === 'granted'
      : false;

  return {
    platform: 'web',
    isNativeAndroid: false,
    sdkInt: 0,
    notificationsGranted: webGranted,
    exactAlarmsGranted: false,
    batteryOptimizationIgnored: false,
    channelsReady: false,
    scheduledCount: fallbackScheduledCount,
    lastSyncAt: Date.now(),
    timezone,
  };
}

export async function requestNativeNotificationPermissions(): Promise<{
  notificationsGranted: boolean;
  exactAlarmsGranted: boolean;
}> {
  if (isCapacitorAndroid()) {
    try {
      return await NativePlugin.requestPermissions();
    } catch {
      // Fallback below
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.requestNotificationPermission) {
    window.SakinaAndroid.requestNotificationPermission();
    return {
      notificationsGranted: window.SakinaAndroid.areNotificationsEnabled?.() ?? true,
      exactAlarmsGranted: window.SakinaAndroid.canScheduleExactAlarms?.() ?? false,
    };
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    return { notificationsGranted: perm === 'granted', exactAlarmsGranted: false };
  }
  return { notificationsGranted: false, exactAlarmsGranted: false };
}

export async function openNativeExactAlarmSettings(): Promise<boolean> {
  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.openExactAlarmSettings();
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.openExactAlarmSettings) {
    window.SakinaAndroid.openExactAlarmSettings();
    return true;
  }
  return false;
}

export async function openNativeBatterySettings(): Promise<boolean> {
  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.openBatteryOptimizationSettings();
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.openBatteryOptimizationSettings) {
    window.SakinaAndroid.openBatteryOptimizationSettings();
    return true;
  }
  return false;
}

export async function openNativeChannelSettings(channelId: string): Promise<boolean> {
  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.openNotificationChannelSettings({ channelId });
      return true;
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.openNotificationSettings) {
    window.SakinaAndroid.openNotificationSettings(channelId);
    return true;
  }
  return false;
}

export async function stopNativeAdhanPlayback(): Promise<void> {
  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.stopAdhan();
      return;
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.stopAdhanService) {
    window.SakinaAndroid.stopAdhanService();
  }
}

export async function cacheAdhanAudioNatively(
  adhanId: string,
  url: string
): Promise<boolean> {
  if (isCapacitorAndroid()) {
    try {
      const res = await NativePlugin.cacheAdhanAudio({ adhanId, url });
      return Boolean(res.cached);
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.cacheAdhanAudio) {
    window.SakinaAndroid.cacheAdhanAudio(adhanId, url);
    return true;
  }
  return false;
}

export function syncNativeAndroidAlarms(alerts: SwScheduledAlertPayload[]): boolean {
  if (typeof window === 'undefined' || !window.SakinaAndroid?.schedulePrayersJson) {
    return false;
  }
  try {
    window.SakinaAndroid.schedulePrayersJson(JSON.stringify(alerts));
    return true;
  } catch (err) {
    console.warn('Android native alarm sync failed:', err);
    return false;
  }
}

export async function syncNativeNotificationScheduleV2(
  prefs: NotificationPreferences,
  alerts: ScheduledNotificationItem[],
  prayerConfig: SakinaPrayerNativeConfig
): Promise<boolean> {
  const settingsJson = JSON.stringify(prefs);
  const alertsJson = JSON.stringify(alerts);
  const prayerConfigJson = JSON.stringify(prayerConfig);

  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.saveSettingsAndSchedule({
        settingsJson,
        alertsJson,
        prayerConfigJson,
      });
      return true;
    } catch (err) {
      console.warn('Capacitor SakinaNotifications schedule failed:', err);
    }
  }

  if (typeof window !== 'undefined' && window.SakinaAndroid?.scheduleNotificationsV2) {
    try {
      window.SakinaAndroid.scheduleNotificationsV2(settingsJson, alertsJson, prayerConfigJson);
      return true;
    } catch (err) {
      console.warn('Android V2 bridge schedule failed:', err);
    }
  }

  return false;
}

export async function cancelAllNativeNotifications(): Promise<void> {
  if (isCapacitorAndroid()) {
    try {
      await NativePlugin.cancelAll();
      return;
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.cancelAllAlarms) {
    window.SakinaAndroid.cancelAllAlarms();
  }
}

export async function triggerNativeTestNotification(payload: {
  category: string;
  channelId: string;
  title: string;
  body: string;
  adhanUrl?: string;
  sound: NotificationSoundMode;
  volume?: number;
  vibrate: boolean;
}): Promise<boolean> {
  if (isCapacitorAndroid()) {
    try {
      const res = await NativePlugin.testNotification(payload);
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }
  if (typeof window !== 'undefined' && window.SakinaAndroid?.triggerTestNotification) {
    try {
      window.SakinaAndroid.triggerTestNotification(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function uint8ArrayToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function fetchVapidPublicKey(): Promise<string> {
  const res = await fetch('/api/push/vapid-public-key', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('تعذر جلب مفتاح الإشعارات من الخادم');
  }
  const data = (await res.json()) as { publicKey?: string };
  if (!data.publicKey) {
    throw new Error('مفتاح الإشعارات غير متوفر حالياً');
  }
  return data.publicKey;
}

function buildPushScheduleConfig(profile: UserProfile) {
  let ianaTimeZone = 'UTC';
  try {
    ianaTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    ianaTimeZone = 'UTC';
  }

  return {
    city: profile.city,
    latitude: profile.latitude,
    longitude: profile.longitude,
    madhhab: profile.madhhab,
    calcMethod: profile.calcMethod,
    prayerOffsets: profile.prayerOffsets ?? {},
    prayerAdhans: profile.prayerAdhans ?? {},
    prayerNotifyModes: profile.prayerNotifyModes ?? {},
    smartPrayerRemindersEnabled: profile.smartPrayerRemindersEnabled !== false,
    prePrayerReminderMinutes: profile.prePrayerReminderMinutes ?? 10,
    morningAdhkarEnabled: Boolean(profile.morningAdhkarEnabled),
    eveningAdhkarEnabled: Boolean(profile.eveningAdhkarEnabled),
    morningAdhkarTime: profile.morningAdhkarTime ?? '06:30',
    eveningAdhkarTime: profile.eveningAdhkarTime ?? '17:00',
    tasbihReminderEnabled: profile.tasbihReminderEnabled !== false,
    tasbihReminderIntervalHours: Math.max(
      1,
      Math.min(24, Math.round(Number(profile.tasbihReminderIntervalHours ?? 3)))
    ),
    ianaTimeZone,
  };
}

export async function getExistingPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function registerPeriodicPrayerSync(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const reg = (await navigator.serviceWorker.ready) as ServiceWorkerRegistration & {
      periodicSync?: {
        register: (tag: string, options: { minInterval: number }) => Promise<void>;
      };
    };
    if (reg.periodicSync && typeof reg.periodicSync.register === 'function') {
      await reg.periodicSync.register('sakina-prayer-sync', {
        minInterval: 15 * 60 * 1000,
      });
      return true;
    }
  } catch {
    // Periodic Background Sync requires installed PWA + browser support
  }
  return false;
}

export async function enableBackgroundWebPush(
  profile: UserProfile
): Promise<{ subscribed: boolean; message: string }> {
  if (isAndroidNativeApp()) {
    const perm = await requestNativeNotificationPermissions();
    return {
      subscribed: perm.notificationsGranted,
      message: perm.notificationsGranted
        ? 'تم تفعيل الإشعارات الأصلية على Android (AlarmManager + WorkManager).'
        : 'يرجى السماح بصلاحية الإشعارات من إعدادات الهاتف.',
    };
  }

  if (!isWebPushSupported()) {
    return {
      subscribed: false,
      message: 'متصفحك الحالي لا يدعم إشعارات الخلفية (Web Push).',
    };
  }

  const user = auth.currentUser;
  if (!user) {
    return {
      subscribed: false,
      message: 'يرجى تسجيل الدخول أولاً لتفعيل إشعارات الخلفية.',
    };
  }

  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission !== 'granted') {
    return {
      subscribed: false,
      message: 'تم رفض صلاحية الإشعارات؛ يرجى تفعيلها من إعدادات المتصفح أو الهاتف.',
    };
  }

  const reg = await navigator.serviceWorker.ready;
  const vapidPublicKey = await fetchVapidPublicKey();
  const appServerKey = urlBase64ToUint8Array(vapidPublicKey);

  let subscription = await reg.pushManager.getSubscription();
  if (subscription) {
    const currentKey = uint8ArrayToBase64Url(subscription.options?.applicationServerKey ?? null);
    if (currentKey && currentKey !== vapidPublicKey) {
      await subscription.unsubscribe().catch(() => {});
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

  const idToken = await user.getIdToken();
  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      subscription: subscription.toJSON(),
      config: buildPushScheduleConfig(profile),
    }),
  });

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      subscribed: false,
      message: errJson.error || 'تعذر حفظ اشتراك الإشعارات على الخادم.',
    };
  }

  await registerPeriodicPrayerSync();

  return {
    subscribed: true,
    message: 'تم تفعيل إشعارات الصلاة والأذكار في الخلفية بنجاح حتى عند إغلاق التطبيق.',
  };
}

export async function syncPushScheduleWithServer(profile: UserProfile): Promise<boolean> {
  if (isAndroidNativeApp()) return false;
  if (!isWebPushSupported() || Notification.permission !== 'granted') return false;
  const user = auth.currentUser;
  if (!user) return false;

  try {
    const reg = await navigator.serviceWorker.ready;
    const vapidPublicKey = await fetchVapidPublicKey();
    let subscription = await reg.pushManager.getSubscription();
    if (subscription) {
      const currentKey = uint8ArrayToBase64Url(subscription.options?.applicationServerKey ?? null);
      if (currentKey && currentKey !== vapidPublicKey) {
        await subscription.unsubscribe().catch(() => {});
        subscription = null;
      }
    }

    if (!subscription) {
      subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
      });
      await registerPeriodicPrayerSync();
    }

    const idToken = await user.getIdToken();
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        config: buildPushScheduleConfig(profile),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function disableBackgroundWebPush(): Promise<void> {
  const user = auth.currentUser;
  const sub = await getExistingPushSubscription();
  const endpoint = sub?.endpoint || '';

  if (sub) {
    await sub.unsubscribe().catch(() => {});
  }

  if (user) {
    try {
      const idToken = await user.getIdToken();
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ endpoint }),
      });
    } catch {
      // Ignore network error on unsubscribe cleanup
    }
  }
}

export async function sendBackgroundTestPush(
  kind: 'prayer' | 'adhkar' | 'tasbih' = 'prayer'
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { ok: false, message: 'يرجى تسجيل الدخول أولاً.' };
  }
  const idToken = await user.getIdToken();
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ kind }),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    return { ok: false, message: data.error || 'تعذر إرسال الإشعار التجريبي.' };
  }
  return { ok: true, message: 'تم إرسال إشعار الخلفية التجريبي إلى جهازك!' };
}

export async function syncAlertsToServiceWorker(alerts: SwScheduledAlertPayload[]): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const worker = reg.active || navigator.serviceWorker.controller;
    if (worker) {
      worker.postMessage({
        type: 'SYNC_LOCAL_ALERTS',
        alerts,
      });
    }
  } catch {
    // Service worker not active yet
  }
}
