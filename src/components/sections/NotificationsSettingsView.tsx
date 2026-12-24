import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BatteryCharging,
  Bell,
  BellOff,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  HeartHandshake,
  Moon,
  MoonStar,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { NOTIFICATION_CHANNEL_IDS } from '../../data/notificationContent';
import {
  getNativeNotificationStatus,
  openNativeBatterySettings,
  openNativeChannelSettings,
  openNativeExactAlarmSettings,
  requestNativeNotificationPermissions,
} from '../../lib/nativeBridge';
import {
  clearFiredAlertsLedger,
  createDefaultNotificationPreferences,
  loadNotificationPreferences,
  saveNotificationPreferences,
} from '../../lib/notificationPreferences';
import {
  buildAllScheduledNotifications,
  precacheMadhhabAdhans,
  syncAllSchedulesNow,
  triggerCategoryTestNotification,
} from '../../lib/notificationScheduler';
import { formatTimeArabic, toArabicDigits } from '../../lib/prayerEngine';
import type {
  CustomReminderItem,
  NativePermissionStatus,
  NotificationCategoryId,
  NotificationCategoryPreference,
  NotificationPreferences,
  NotificationSoundMode,
  SchedulingEngine,
} from '../../types/notifications';
import { BottomSheet } from '../BottomSheet';

type CoreCategoryId = Exclude<NotificationCategoryId, 'custom'>;

interface CategoryMeta {
  id: CoreCategoryId;
  label: string;
  description: string;
  icon: React.ReactNode;
  channelId: string;
}

const CATEGORY_META_LIST: CategoryMeta[] = [
  {
    id: 'prayer_adhan',
    label: 'الأذان لجميع الصلوات',
    description: 'تشغيل ملف الأذان كاملاً في الخلفية عبر خدمة وسائط أصلية',
    icon: <Volume2 className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.prayer_adhan,
  },
  {
    id: 'prayer_entry',
    label: 'دخول أوقات الصلاة وقبل الأذان',
    description: 'إشعار اقتراب الصلاة ودخول الوقت والشروق',
    icon: <Clock className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.prayer_entry,
  },
  {
    id: 'adhkar_morning',
    label: 'أذكار الصباح',
    description: 'تذكير يومي بوقت مخصص لقراءة أذكار الصباح',
    icon: <Sun className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.adhkar_morning,
  },
  {
    id: 'adhkar_evening',
    label: 'أذكار المساء',
    description: 'تذكير يومي بوقت مخصص لقراءة أذكار المساء',
    icon: <Moon className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.adhkar_evening,
  },
  {
    id: 'salawat_istighfar',
    label: 'الصلاة على النبي والاستغفار',
    description: 'تذكيرات متكررة كل عدة ساعات خلال الفترة التي تحددها',
    icon: <HeartHandshake className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.salawat_istighfar,
  },
  {
    id: 'quran_ayah',
    label: 'آيات القرآن الكريم',
    description: 'آية قرآنية يومية للتدبر والسكينة',
    icon: <BookOpen className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.quran_ayah,
  },
  {
    id: 'daily_wird',
    label: 'الورد اليومي وقراءة القرآن',
    description: 'تذكير يومي لإتمام صفحات وردك القرآني',
    icon: <BookOpen className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.daily_wird,
  },
  {
    id: 'tasbih',
    label: 'تذكيرات التسبيح',
    description: 'تذكير دوري بالتسبيح والتحميد والتهليل',
    icon: <Sparkles className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.tasbih,
  },
  {
    id: 'friday',
    label: 'تذكيرات يوم الجمعة',
    description: 'سورة الكهف وساعة الاستجابة والصلاة على النبي يوم الجمعة',
    icon: <MoonStar className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.friday,
  },
  {
    id: 'islamic_occasions',
    label: 'المناسبات والأيام الإسلامية',
    description: 'رمضان والأعياد وعرفة وعاشوراء وصيام الأيام البيض',
    icon: <Calendar className="w-4 h-4" />,
    channelId: NOTIFICATION_CHANNEL_IDS.islamic_occasions,
  },
];

const SOUND_OPTIONS: Array<{ value: NotificationSoundMode; label: string }> = [
  { value: 'adhan', label: 'صوت الأذان الكامل' },
  { value: 'adhan_soft', label: 'أذان هادئ' },
  { value: 'chime', label: 'نغمة تذكير لطيفة' },
  { value: 'bell', label: 'جرس خفيف' },
  { value: 'silent', label: 'صامت' },
];

const WEEKDAYS = [
  { day: 6, short: 'سبت' },
  { day: 0, short: 'أحد' },
  { day: 1, short: 'إثنين' },
  { day: 2, short: 'ثلاثاء' },
  { day: 3, short: 'أربعاء' },
  { day: 4, short: 'خميس' },
  { day: 5, short: 'جمعة' },
];

export const NotificationsSettingsView: React.FC = () => {
  const { profile, updateProfile, quranSurahs, setActiveSection } = useApp();

  const [prefs, setPrefs] = useState<NotificationPreferences>(() =>
    loadNotificationPreferences(profile)
  );
  const [expandedId, setExpandedId] = useState<CoreCategoryId | null>('prayer_adhan');
  const [nativeStatus, setNativeStatus] = useState<NativePermissionStatus | null>(null);
  const [feedback, setFeedback] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [cachingAdhans, setCachingAdhans] = useState(false);
  const [cacheProgressText, setCacheProgressText] = useState('');
  const [batterySheetOpen, setBatterySheetOpen] = useState(false);

  // Custom Reminder Modal State
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [customTime, setCustomTime] = useState('12:00');
  const [customDays, setCustomDays] = useState<number[]>([]);
  const [customSound, setCustomSound] = useState<NotificationSoundMode>('chime');
  const [customVibrate, setCustomVibrate] = useState(true);
  const [customEngine, setCustomEngine] = useState<SchedulingEngine>('alarm_manager');

  const upcomingPreview = useMemo(
    () => buildAllScheduledNotifications(profile, prefs, new Date(), quranSurahs).slice(0, 14),
    [profile, prefs, quranSurahs]
  );

  const refreshStatus = useCallback(
    async (countOverride?: number) => {
      const st = await getNativeNotificationStatus(countOverride ?? upcomingPreview.length);
      setNativeStatus(st);
    },
    [upcomingPreview.length]
  );

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const applyAndSyncPrefs = useCallback(
    (next: NotificationPreferences, syncLegacyProfile?: Partial<typeof profile>) => {
      setPrefs(next);
      saveNotificationPreferences(next);
      const scheduled = syncAllSchedulesNow(profile, next, quranSurahs);
      void refreshStatus(scheduled.length);
      if (syncLegacyProfile) {
        void updateProfile(syncLegacyProfile);
      }
    },
    [profile, quranSurahs, updateProfile, refreshStatus]
  );

  const updateCategory = (
    id: CoreCategoryId,
    patch: Partial<NotificationCategoryPreference>
  ) => {
    const nextCat: NotificationCategoryPreference = {
      ...prefs.categories[id],
      ...patch,
      id,
    };
    const next: NotificationPreferences = {
      ...prefs,
      categories: {
        ...prefs.categories,
        [id]: nextCat,
      },
    };

    const legacyPatch: Partial<typeof profile> = {};
    if (id === 'adhkar_morning') {
      if (patch.enabled !== undefined) legacyPatch.morningAdhkarEnabled = patch.enabled;
      if (patch.time !== undefined) legacyPatch.morningAdhkarTime = patch.time;
    } else if (id === 'adhkar_evening') {
      if (patch.enabled !== undefined) legacyPatch.eveningAdhkarEnabled = patch.enabled;
      if (patch.time !== undefined) legacyPatch.eveningAdhkarTime = patch.time;
    } else if (id === 'prayer_entry') {
      if (patch.enabled !== undefined) legacyPatch.smartPrayerRemindersEnabled = patch.enabled;
      if (patch.leadMinutes !== undefined) legacyPatch.prePrayerReminderMinutes = patch.leadMinutes;
    } else if (id === 'tasbih') {
      if (patch.enabled !== undefined) legacyPatch.tasbihReminderEnabled = patch.enabled;
      if (patch.intervalHours !== undefined) {
        legacyPatch.tasbihReminderIntervalHours = patch.intervalHours;
      }
    }

    applyAndSyncPrefs(next, Object.keys(legacyPatch).length > 0 ? legacyPatch : undefined);
  };

  const handleTestCategory = async (
    category: NotificationCategoryId,
    customOverride?: { title: string; body: string; sound?: NotificationSoundMode; vibrate?: boolean }
  ) => {
    setTestingId(category);
    setFeedback('');
    try {
      const res = await triggerCategoryTestNotification(
        category,
        profile,
        prefs,
        undefined,
        customOverride
      );
      setFeedback(res.message);
    } finally {
      setTestingId(null);
    }
  };

  const handleRequestPerms = async () => {
    const res = await requestNativeNotificationPermissions();
    await refreshStatus();
    if (res.notificationsGranted) {
      const scheduled = syncAllSchedulesNow(profile, prefs, quranSurahs);
      setFeedback(
        `تم تفعيل صلاحية الإشعارات وجدولة ${toArabicDigits(scheduled.length)} تنبيهاً قادماً.`
      );
    } else {
      setFeedback('لم تُمنح صلاحية الإشعارات؛ يرجى السماح بها من إعدادات الهاتف.');
    }
  };

  const handleRescheduleAll = () => {
    clearFiredAlertsLedger();
    const scheduled = syncAllSchedulesNow(profile, prefs, quranSurahs);
    void refreshStatus(scheduled.length);
    setFeedback(
      `تمت إعادة الجدولة بنجاح دون تكرار (${toArabicDigits(scheduled.length)} تنبيهاً قادماً).`
    );
  };

  const handleCacheAdhans = async () => {
    setCachingAdhans(true);
    setCacheProgressText('جاري تجهيز ملفات الأذان...');
    try {
      const res = await precacheMadhhabAdhans(profile.madhhab, (done, total, name) => {
        setCacheProgressText(`${name} (${toArabicDigits(done)} / ${toArabicDigits(total)})`);
      });
      setFeedback(
        `تم حفظ ${toArabicDigits(res.cachedCount)} من ${toArabicDigits(res.total)} ملف أذان للتشغيل دون إنترنت.`
      );
    } finally {
      setCachingAdhans(false);
      setCacheProgressText('');
    }
  };

  const openNewCustomReminder = () => {
    setEditingCustomId(null);
    setCustomTitle('');
    setCustomBody('');
    setCustomTime('12:00');
    setCustomDays([]);
    setCustomSound('chime');
    setCustomVibrate(true);
    setCustomEngine('alarm_manager');
    setCustomSheetOpen(true);
  };

  const openEditCustomReminder = (item: CustomReminderItem) => {
    setEditingCustomId(item.id);
    setCustomTitle(item.title);
    setCustomBody(item.body);
    setCustomTime(item.time);
    setCustomDays(item.daysOfWeek);
    setCustomSound(item.sound);
    setCustomVibrate(item.vibrate);
    setCustomEngine(item.engine);
    setCustomSheetOpen(true);
  };

  const saveCustomReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const title = customTitle.trim();
    if (!title) return;
    const nextItem: CustomReminderItem = {
      id: editingCustomId ?? `rem_${Date.now()}`,
      title,
      body: customBody.trim() || 'حان موعد التذكير الذي خصصته في السكينة',
      enabled: true,
      time: customTime,
      daysOfWeek: customDays,
      sound: customSound,
      vibrate: customVibrate,
      engine: customEngine,
    };
    const nextList = editingCustomId
      ? prefs.customReminders.map((it) => (it.id === editingCustomId ? nextItem : it))
      : [...prefs.customReminders, nextItem];
    applyAndSyncPrefs({ ...prefs, customReminders: nextList });
    setCustomSheetOpen(false);
    setFeedback(`تم حفظ التذكير «${title}» وإعادة جدولة المنبهات.`);
  };

  const deleteCustomReminder = (id: string) => {
    applyAndSyncPrefs({
      ...prefs,
      customReminders: prefs.customReminders.filter((it) => it.id !== id),
    });
  };

  const toggleCustomDay = (day: number) => {
    setCustomDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const isNative = Boolean(nativeStatus?.isNativeAndroid);
  const enabledCount = CATEGORY_META_LIST.filter((m) => prefs.categories[m.id].enabled).length;

  return (
    <div className="max-w-3xl mx-auto space-y-4 sm:space-y-5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3 px-0.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setActiveSection('settings')}
            aria-label="العودة للإعدادات"
            className="btn-secondary min-h-[42px] min-w-[42px] p-0 rounded-xl shrink-0"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold text-emerald-950 dark:text-amber-200 truncate">
              مركز الإشعارات والجدولة
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 truncate tabular-nums">
              {toArabicDigits(enabledCount)} من {toArabicDigits(CATEGORY_META_LIST.length)} أقسام مفعّلة ·{' '}
              {nativeStatus?.timezone || 'UTC'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleRescheduleAll}
          className="btn-secondary min-h-[42px] px-3 text-xs whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">إعادة الجدولة</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div className="rounded-2xl border border-emerald-600/35 bg-emerald-50/80 dark:bg-emerald-950/50 px-4 py-3 text-xs sm:text-sm font-medium text-emerald-900 dark:text-amber-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* System Status & Permissions Card */}
      <div className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
              {isNative
                ? 'وضع Android الأصلي (Capacitor + AlarmManager + WorkManager)'
                : 'وضع المتصفح — جاهز للربط مع Android الأصلي'}
            </h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
              {isNative
                ? 'تعمل التنبيهات والأذان عبر نظام Android مباشرة حتى عند إغلاق التطبيق أو إطفاء الشاشة.'
                : 'المتصفح لا يشغّل الأذان الكامل بعد السحب من التطبيقات المفتوحة؛ تم تجهيز جميع ملفات Android Native وCapacitor داخل المشروع للبناء والتشغيل على الهاتف.'}
            </p>
          </div>
          <label className="inline-flex items-center gap-2 shrink-0 cursor-pointer pt-0.5">
            <input
              type="checkbox"
              checked={prefs.masterEnabled}
              onChange={(e) => applyAndSyncPrefs({ ...prefs, masterEnabled: e.target.checked })}
              className="w-5 h-5 accent-emerald-700"
              aria-label="تفعيل جميع الإشعارات"
            />
          </label>
        </div>

        {/* Permissions Grid */}
        <div className="divide-y divide-stone-200/70 dark:divide-emerald-900/40 border-t border-stone-200/70 dark:border-emerald-900/40">
          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100">
                  صلاحية الإشعارات (Android 13–16)
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {nativeStatus?.notificationsGranted ? 'مفعّلة' : 'غير مفعّلة بعد'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleRequestPerms()}
              className={
                nativeStatus?.notificationsGranted
                  ? 'btn-secondary min-h-[38px] px-3 text-xs shrink-0'
                  : 'btn-primary min-h-[38px] px-3 text-xs shrink-0'
              }
            >
              {nativeStatus?.notificationsGranted ? 'تحديث' : 'تفعيل'}
            </button>
          </div>

          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Clock className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100">
                  المنبهات الدقيقة (AlarmManager)
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {isNative
                    ? nativeStatus?.exactAlarmsGranted
                      ? 'مسموح بها لضبط الأذان بدقة'
                      : 'مطلوبة لضمان دقة وقت الأذان'
                    : 'متاحة تلقائياً في نسخة Android Native'}
                </p>
              </div>
            </div>
            {isNative && (
              <button
                type="button"
                onClick={() => void openNativeExactAlarmSettings()}
                className="btn-secondary min-h-[38px] px-3 text-xs shrink-0"
              >
                الإعدادات
              </button>
            )}
          </div>

          <div className="py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BatteryCharging className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100">
                  استثناء توفير البطارية
                </p>
                <p className="text-[11px] text-stone-500 dark:text-stone-400">
                  {isNative
                    ? nativeStatus?.batteryOptimizationIgnored
                      ? 'مستثنى من إغلاق الخلفية'
                      : 'موصى به لمنع إيقاف الأذان عند إطفاء الشاشة'
                    : 'إرشادات Samsung / Xiaomi / Huawei / Oppo'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                isNative ? void openNativeBatterySettings() : setBatterySheetOpen(true)
              }
              className="btn-secondary min-h-[38px] px-3 text-xs shrink-0"
            >
              {isNative ? 'فتح الضبط' : 'الدليل'}
            </button>
          </div>
        </div>

        {/* Offline Adhan Audio Cache Action */}
        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            disabled={cachingAdhans}
            onClick={() => void handleCacheAdhans()}
            className="btn-secondary flex-1 min-h-[42px] text-xs"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>
              {cachingAdhans
                ? cacheProgressText || 'جاري التحميل...'
                : 'تحميل ملفات الأذان للتشغيل دون إنترنت'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setBatterySheetOpen(true)}
            className="btn-secondary min-h-[42px] px-4 text-xs shrink-0"
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>إعدادات الهواتف</span>
          </button>
        </div>

        {/* Honest Android Force-Stop Limitation Notice */}
        <p className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/40 px-3.5 py-2.5 text-[11px] sm:text-xs text-amber-950 dark:text-amber-200/90 leading-relaxed">
          حدود نظام Android: السحب من التطبيقات المفتوحة لا يوقف الأذان عند تفعيل استثناء البطارية والمنبهات الدقيقة، أما <strong>الإيقاف القسري (Force Stop)</strong> من إعدادات الهاتف فيلغي جميع المنبهات حتى تفتح التطبيق مرة أخرى.
        </p>
      </div>

      {/* Master Disabled Notice */}
      {!prefs.masterEnabled && (
        <div className="surface-card p-4 flex items-center gap-3 text-sm text-stone-600 dark:text-stone-300">
          <BellOff className="w-5 h-5 text-amber-600 shrink-0" />
          <span>جميع التنبيهات متوقفة حالياً. فعّل المفتاح الرئيسي بالأعلى لإعادة الجدولة.</span>
        </div>
      )}

      {/* Quiet Hours */}
      <div className="surface-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
              ساعات الهدوء
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              إيقاف التذكيرات الدورية أثناء النوم مع إبقاء الأذان يعمل إن رغبت
            </p>
          </div>
          <input
            type="checkbox"
            checked={prefs.quietHours.enabled}
            onChange={(e) =>
              applyAndSyncPrefs({
                ...prefs,
                quietHours: { ...prefs.quietHours, enabled: e.target.checked },
              })
            }
            className="w-5 h-5 accent-emerald-700 shrink-0"
            aria-label="تفعيل ساعات الهدوء"
          />
        </div>

        {prefs.quietHours.enabled && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-200/70 dark:border-emerald-900/40">
            <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
              <span>من الساعة</span>
              <input
                type="time"
                value={prefs.quietHours.startTime}
                onChange={(e) =>
                  applyAndSyncPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, startTime: e.target.value },
                  })
                }
                className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-2.5 text-xs"
              />
            </label>
            <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
              <span>إلى الساعة</span>
              <input
                type="time"
                value={prefs.quietHours.endTime}
                onChange={(e) =>
                  applyAndSyncPrefs({
                    ...prefs,
                    quietHours: { ...prefs.quietHours, endTime: e.target.value },
                  })
                }
                className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-2.5 text-xs"
              />
            </label>
            <label className="col-span-2 sm:col-span-1 flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer pt-4">
              <input
                type="checkbox"
                checked={prefs.quietHours.allowAdhanDuringQuiet}
                onChange={(e) =>
                  applyAndSyncPrefs({
                    ...prefs,
                    quietHours: {
                      ...prefs.quietHours,
                      allowAdhanDuringQuiet: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 accent-emerald-700"
              />
              <span>استثناء الأذان (الفجر)</span>
            </label>
          </div>
        )}
      </div>

      {/* All 10 Independent Notification Categories */}
      <div className="surface-card divide-y divide-stone-200/70 dark:divide-emerald-900/40 overflow-hidden">
        {CATEGORY_META_LIST.map((meta) => {
          const cat = prefs.categories[meta.id];
          const isOpen = expandedId === meta.id;
          const engineLabel = cat.engine === 'alarm_manager' ? 'دقيق · AlarmManager' : 'دوري · WorkManager';

          return (
            <div key={meta.id} className="transition-colors">
              <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : meta.id)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-right cursor-pointer"
                >
                  <span className="w-9 h-9 rounded-xl bg-stone-100 dark:bg-[#0F211B] text-emerald-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                    {meta.icon}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                      {meta.label}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate tabular-nums">
                      {cat.enabled ? 'مفعّل' : 'متوقف'} · {engineLabel}
                    </p>
                  </div>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <input
                    type="checkbox"
                    aria-label={`تفعيل ${meta.label}`}
                    checked={cat.enabled}
                    onChange={(e) => updateCategory(meta.id, { enabled: e.target.checked })}
                    className="w-5 h-5 accent-emerald-700 cursor-pointer"
                  />
                  <button
                    type="button"
                    aria-label={`توسيع إعدادات ${meta.label}`}
                    onClick={() => setExpandedId(isOpen ? null : meta.id)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-500 hover:bg-stone-100 dark:hover:bg-[#0F211B] cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {isOpen && (
                <div className="px-4 sm:px-5 pb-4 pt-1 space-y-3 bg-stone-50/50 dark:bg-[#07110E]/50">
                  <p className="text-xs text-stone-600 dark:text-stone-400">{meta.description}</p>

                  {/* Category-Specific Timing Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {meta.id === 'prayer_adhan' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveSection('prayer')}
                          className="btn-secondary min-h-[42px] text-xs justify-between sm:col-span-2"
                        >
                          <span>اختيار صوت المؤذن ووضع التنبيه لكل صلاة</span>
                          <ArrowRight className="w-4 h-4 rotate-180" />
                        </button>
                        <div className="sm:col-span-2 rounded-xl border border-stone-200/80 dark:border-emerald-900/50 bg-white dark:bg-[#0B1914] px-3.5 py-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-stone-800 dark:text-stone-200 flex items-center gap-1.5">
                              <Volume2 className="w-3.5 h-3.5 text-emerald-700 dark:text-amber-300" />
                              <span>مستوى صوت الأذان</span>
                            </span>
                            <span className="font-bold text-emerald-800 dark:text-amber-300 tabular-nums">
                              {toArabicDigits(Math.round((prefs.adhanVolume ?? 1) * 100))}٪
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1}
                            step={0.05}
                            value={prefs.adhanVolume ?? 1}
                            onChange={(e) =>
                              applyAndSyncPrefs({
                                ...prefs,
                                adhanVolume: Math.min(1, Math.max(0.1, Number(e.target.value))),
                              })
                            }
                            aria-label="مستوى صوت الأذان"
                            className="w-full accent-emerald-700 dark:accent-amber-400 cursor-pointer"
                          />
                        </div>
                      </>
                    )}

                    {meta.id === 'prayer_entry' && (
                      <>
                        <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                          <span>التذكير قبل الأذان</span>
                          <select
                            value={cat.leadMinutes ?? 10}
                            onChange={(e) =>
                              updateCategory(meta.id, { leadMinutes: Number(e.target.value) })
                            }
                            className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                          >
                            <option value={0}>عند دخول الوقت فقط</option>
                            {[5, 10, 15, 20, 30, 45].map((m) => (
                              <option key={m} value={m}>
                                قبل الأذان بـ {toArabicDigits(m)} دقيقة
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer pt-4">
                          <input
                            type="checkbox"
                            checked={cat.includeSunrise !== false}
                            onChange={(e) =>
                              updateCategory(meta.id, { includeSunrise: e.target.checked })
                            }
                            className="w-4 h-4 accent-emerald-700"
                          />
                          <span>تضمين تنبيه وقت الشروق</span>
                        </label>
                      </>
                    )}

                    {(meta.id === 'adhkar_morning' ||
                      meta.id === 'adhkar_evening' ||
                      meta.id === 'quran_ayah' ||
                      meta.id === 'daily_wird' ||
                      meta.id === 'islamic_occasions') && (
                      <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                        <span>وقت التذكير اليومي</span>
                        <input
                          type="time"
                          value={cat.time}
                          onChange={(e) => updateCategory(meta.id, { time: e.target.value })}
                          className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                        />
                      </label>
                    )}

                    {meta.id === 'islamic_occasions' && (
                      <label className="flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer pt-4">
                        <input
                          type="checkbox"
                          checked={cat.includeWhiteDays !== false}
                          onChange={(e) =>
                            updateCategory(meta.id, { includeWhiteDays: e.target.checked })
                          }
                          className="w-4 h-4 accent-emerald-700"
                        />
                        <span>تذكير بصيام الأيام البيض (١٣، ١٤، ١٥)</span>
                      </label>
                    )}

                    {(meta.id === 'salawat_istighfar' || meta.id === 'tasbih') && (
                      <>
                        <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                          <span>التكرار كل</span>
                          <select
                            value={cat.intervalHours ?? (meta.id === 'tasbih' ? 3 : 2)}
                            onChange={(e) =>
                              updateCategory(meta.id, { intervalHours: Number(e.target.value) })
                            }
                            className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                          >
                            {[1, 2, 3, 4, 6, 8, 12].map((hrs) => (
                              <option key={hrs} value={hrs}>
                                {hrs === 1
                                  ? 'كل ساعة'
                                  : hrs === 2
                                    ? 'كل ساعتين'
                                    : `كل ${toArabicDigits(hrs)} ساعات`}
                              </option>
                            ))}
                          </select>
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                            <span>يبدأ</span>
                            <input
                              type="time"
                              value={cat.time}
                              onChange={(e) => updateCategory(meta.id, { time: e.target.value })}
                              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2 text-xs"
                            />
                          </label>
                          <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                            <span>ينتهي</span>
                            <input
                              type="time"
                              value={cat.endTime ?? '22:00'}
                              onChange={(e) => updateCategory(meta.id, { endTime: e.target.value })}
                              className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2 text-xs"
                            />
                          </label>
                        </div>
                      </>
                    )}

                    {meta.id === 'friday' && (
                      <>
                        <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                          <span>تذكير سورة الكهف</span>
                          <input
                            type="time"
                            value={cat.fridayKahfTime ?? '09:30'}
                            onChange={(e) =>
                              updateCategory(meta.id, { fridayKahfTime: e.target.value })
                            }
                            className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                          />
                        </label>
                        <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                          <span>تذكير ساعة الاستجابة والصلاة على النبي</span>
                          <input
                            type="time"
                            value={cat.fridaySalawatTime ?? '16:00'}
                            onChange={(e) =>
                              updateCategory(meta.id, { fridaySalawatTime: e.target.value })
                            }
                            className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                          />
                        </label>
                      </>
                    )}

                    {/* Sound Selector */}
                    <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                      <span>الصوت</span>
                      <select
                        value={cat.sound}
                        onChange={(e) =>
                          updateCategory(meta.id, {
                            sound: e.target.value as NotificationSoundMode,
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                      >
                        {SOUND_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>

                    {/* Engine Selector (except full Adhan which is always AlarmManager) */}
                    {meta.id !== 'prayer_adhan' && (
                      <label className="space-y-1 text-xs text-stone-600 dark:text-stone-300">
                        <span>آلية الجدولة</span>
                        <select
                          value={cat.engine}
                          onChange={(e) =>
                            updateCategory(meta.id, {
                              engine: e.target.value as SchedulingEngine,
                            })
                          }
                          className="w-full min-h-[40px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-white dark:bg-[#0B1914] px-2.5 text-xs"
                        >
                          <option value="alarm_manager">توقيت دقيق (AlarmManager)</option>
                          <option value="work_manager">موفر للبطارية (WorkManager)</option>
                        </select>
                      </label>
                    )}
                  </div>

                  {/* Vibration + Actions Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200/60 dark:border-emerald-900/40">
                    <label className="inline-flex items-center gap-2 text-xs text-stone-700 dark:text-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cat.vibrate}
                        onChange={(e) => updateCategory(meta.id, { vibrate: e.target.checked })}
                        className="w-4 h-4 accent-emerald-700"
                      />
                      <Smartphone className="w-3.5 h-3.5 text-stone-500" />
                      <span>الاهتزاز</span>
                    </label>

                    <div className="flex items-center gap-2">
                      {isNative && (
                        <button
                          type="button"
                          onClick={() => void openNativeChannelSettings(meta.channelId)}
                          className="btn-secondary min-h-[36px] px-3 text-xs"
                        >
                          قناة النظام
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={testingId === meta.id}
                        onClick={() => void handleTestCategory(meta.id)}
                        className="btn-primary min-h-[36px] px-3 text-xs"
                      >
                        <Play className="w-3.5 h-3.5 shrink-0" />
                        <span>{testingId === meta.id ? 'جاري...' : 'تجربة الآن'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Custom User Reminders */}
      <div className="surface-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
              التذكيرات المخصصة
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              أضف أي تذكير شخصي (صيام الإثنين والخميس، دعاء، صدقة، مراجعة...)
            </p>
          </div>
          <button
            type="button"
            onClick={openNewCustomReminder}
            className="btn-primary min-h-[40px] px-3 text-xs shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>إضافة</span>
          </button>
        </div>

        {prefs.customReminders.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400 py-3 text-center">
            لا توجد تذكيرات مخصصة بعد.
          </p>
        ) : (
          <div className="divide-y divide-stone-200/70 dark:divide-emerald-900/40 border-t border-stone-200/70 dark:border-emerald-900/40">
            {prefs.customReminders.map((rem) => (
              <div key={rem.id} className="py-3 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => openEditCustomReminder(rem)}
                  className="min-w-0 text-right flex-1 cursor-pointer"
                >
                  <p className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {rem.title}
                  </p>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums truncate">
                    {rem.time} ·{' '}
                    {rem.daysOfWeek.length === 0
                      ? 'يومياً'
                      : rem.daysOfWeek
                          .map((d) => WEEKDAYS.find((w) => w.day === d)?.short)
                          .filter(Boolean)
                          .join('، ')}
                    {' · '}
                    {rem.sound === 'silent' ? 'صامت' : 'مع صوت'}
                  </p>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void handleTestCategory('custom', {
                        title: rem.title,
                        body: rem.body,
                        sound: rem.sound,
                        vibrate: rem.vibrate,
                      })
                    }
                    aria-label="تجربة التذكير"
                    className="w-9 h-9 rounded-xl border border-stone-200 dark:border-emerald-800 flex items-center justify-center text-emerald-800 dark:text-amber-300 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteCustomReminder(rem.id)}
                    aria-label="حذف التذكير"
                    className="w-9 h-9 rounded-xl border border-stone-200 dark:border-emerald-800 flex items-center justify-center text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="checkbox"
                    checked={rem.enabled}
                    onChange={(e) =>
                      applyAndSyncPrefs({
                        ...prefs,
                        customReminders: prefs.customReminders.map((it) =>
                          it.id === rem.id ? { ...it, enabled: e.target.checked } : it
                        ),
                      })
                    }
                    aria-label={`تفعيل ${rem.title}`}
                    className="w-5 h-5 accent-emerald-700"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Upcoming Schedule Preview (Shows Real Deduped Triggers) */}
      <div className="surface-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-bold text-emerald-950 dark:text-amber-200">
              الجدول القادم للتنبيهات
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums">
              أقرب {toArabicDigits(upcomingPreview.length)} تنبيه مجدول دون تكرار
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const reset = createDefaultNotificationPreferences(profile);
              applyAndSyncPrefs(reset);
              setFeedback('تمت استعادة الإعدادات الافتراضية للإشعارات.');
            }}
            className="btn-secondary min-h-[36px] px-3 text-xs shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>افتراضي</span>
          </button>
        </div>

        {upcomingPreview.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-stone-400 py-4 text-center">
            لا توجد تنبيهات قادمة مجدولة حالياً.
          </p>
        ) : (
          <div className="divide-y divide-stone-200/70 dark:divide-emerald-900/40 max-h-80 overflow-y-auto">
            {upcomingPreview.map((item) => {
              const dt = new Date(item.triggerMs);
              const dateLabel = new Intl.DateTimeFormat('ar-EG', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              }).format(dt);
              return (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                      {item.engine === 'alarm_manager' ? 'دقيق' : 'دوري'} ·{' '}
                      {item.sound === 'silent' ? (
                        <span className="inline-flex items-center gap-0.5">
                          <VolumeX className="w-3 h-3 inline" /> صامت
                        </span>
                      ) : (
                        'مع صوت'
                      )}
                    </p>
                  </div>
                  <div className="text-left shrink-0 tabular-nums">
                    <p className="text-xs font-bold text-emerald-900 dark:text-amber-300">
                      {formatTimeArabic(dt)}
                    </p>
                    <p className="text-[10px] text-stone-500 dark:text-stone-400">{dateLabel}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Custom Reminder BottomSheet */}
      <BottomSheet
        open={customSheetOpen}
        onClose={() => setCustomSheetOpen(false)}
        title={editingCustomId ? 'تعديل تذكير مخصص' : 'إضافة تذكير مخصص'}
        backLayerId="custom-reminder-editor"
      >
        <form onSubmit={saveCustomReminder} className="p-4 sm:p-5 space-y-4">
          <label className="block space-y-1 text-xs font-medium text-stone-700 dark:text-stone-300">
            <span>عنوان التذكير</span>
            <input
              type="text"
              required
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              placeholder="مثال: صيام يوم الإثنين، أو قراءة سورة الملك"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 text-sm"
            />
          </label>

          <label className="block space-y-1 text-xs font-medium text-stone-700 dark:text-stone-300">
            <span>نص الإشعار (اختياري)</span>
            <input
              type="text"
              value={customBody}
              onChange={(e) => setCustomBody(e.target.value)}
              placeholder="تذكير لطيف يظهر في الإشعار"
              className="w-full min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 text-sm"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium text-stone-700 dark:text-stone-300">
              <span>الوقت</span>
              <input
                type="time"
                value={customTime}
                onChange={(e) => setCustomTime(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 text-sm"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-stone-700 dark:text-stone-300">
              <span>الصوت</span>
              <select
                value={customSound}
                onChange={(e) => setCustomSound(e.target.value as NotificationSoundMode)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-2.5 text-xs"
              >
                {SOUND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-medium text-stone-700 dark:text-stone-300">
              أيام التكرار (اتركها فارغة للتكرار اليومي)
            </p>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
              {WEEKDAYS.map((w) => {
                const active = customDays.includes(w.day);
                return (
                  <button
                    key={w.day}
                    type="button"
                    onClick={() => toggleCustomDay(w.day)}
                    className={`min-h-[38px] rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-800 border-emerald-800 text-white dark:bg-amber-400 dark:border-amber-400 dark:text-emerald-950'
                        : 'border-stone-200 dark:border-emerald-800 text-stone-600 dark:text-stone-300'
                    }`}
                  >
                    {w.short}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-xs font-medium text-stone-700 dark:text-stone-300">
              <span>آلية الجدولة</span>
              <select
                value={customEngine}
                onChange={(e) => setCustomEngine(e.target.value as SchedulingEngine)}
                className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-2.5 text-xs"
              >
                <option value="alarm_manager">دقيق (AlarmManager)</option>
                <option value="work_manager">موفر للبطارية (WorkManager)</option>
              </select>
            </label>

            <label className="flex items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300 cursor-pointer pt-5">
              <input
                type="checkbox"
                checked={customVibrate}
                onChange={(e) => setCustomVibrate(e.target.checked)}
                className="w-4 h-4 accent-emerald-700"
              />
              <span>تفعيل الاهتزاز</span>
            </label>
          </div>

          <button type="submit" className="btn-primary w-full min-h-[46px] text-sm">
            حفظ التذكير وجدولته
          </button>
        </form>
      </BottomSheet>

      {/* Battery Optimization Guide BottomSheet */}
      <BottomSheet
        open={batterySheetOpen}
        onClose={() => setBatterySheetOpen(false)}
        title="ضمان عمل الأذان في الخلفية"
        subtitle="إعدادات توفير البطارية حسب نوع هاتف Android"
        backLayerId="battery-guide-sheet"
      >
        <div className="p-4 sm:p-5 space-y-3 text-xs sm:text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
          <div>
            <p className="font-bold text-emerald-950 dark:text-amber-200">Samsung (One UI)</p>
            <p>البطارية ← حدود الاستخدام في الخلفية ← التطبيقات غير الخاضعة للنوم ← أضف «السكينة».</p>
          </div>
          <div className="pt-2 border-t border-stone-200/70 dark:border-emerald-900/40">
            <p className="font-bold text-emerald-950 dark:text-amber-200">Xiaomi / MIUI / HyperOS</p>
            <p>معلومات التطبيق ← موفر البطارية ← لا توجد قيود، وفعّل خيار «البدء التلقائي».</p>
          </div>
          <div className="pt-2 border-t border-stone-200/70 dark:border-emerald-900/40">
            <p className="font-bold text-emerald-950 dark:text-amber-200">Huawei / Honor</p>
            <p>البطارية ← بدء تشغيل التطبيقات ← إدارة يدوياً ← فعّل التشغيل التلقائي وفي الخلفية.</p>
          </div>
          <div className="pt-2 border-t border-stone-200/70 dark:border-emerald-900/40">
            <p className="font-bold text-emerald-950 dark:text-amber-200">Oppo / Realme / OnePlus</p>
            <p>معلومات التطبيق ← استخدام البطارية ← السماح بالنشاط في الخلفية والبدء التلقائي.</p>
          </div>
          <div className="pt-2 border-t border-stone-200/70 dark:border-emerald-900/40 rounded-xl bg-amber-50/70 dark:bg-amber-950/25 p-3 text-amber-950 dark:text-amber-200/90 space-y-1">
            <p className="font-bold">تنبيه حول الإيقاف القسري (Force Stop)</p>
            <p>
              يفرض نظام Android إيقاف جميع منبهات AlarmManager ومهام WorkManager تلقائياً إذا ضغط المستخدم على «إيقاف إجباري» من إعدادات الهاتف؛ وتعود الجدولة تلقائياً فور فتح التطبيق مجدداً. أما إغلاق التطبيق بالسحب من التطبيقات المفتوحة فيبقى الأذان يعمل معه بشكل طبيعي بعد تفعيل الصلاحيات.
            </p>
          </div>
          {isNative && (
            <button
              type="button"
              onClick={() => void openNativeBatterySettings()}
              className="btn-primary w-full min-h-[44px] mt-2 text-xs sm:text-sm"
            >
              فتح إعدادات البطارية الآن
            </button>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
