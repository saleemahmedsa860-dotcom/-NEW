import React, { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  Compass,
  Copy,
  Download,
  ExternalLink,
  HardDrive,
  LogIn,
  LogOut,
  MapPin,
  Moon,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { OFFICIAL_APP_URL } from '../../lib/appConfig';
import { useAppUpdate } from '../../lib/appUpdater';
import { geocodeCity, type GeocodeResultItem } from '../../lib/islamicApi';
import { getLocalDateKey, toArabicDigits } from '../../lib/prayerEngine';
import { CITIES_PRESETS } from '../../data/cities';
import { getMadhhabGuide, MADHAHIB_LIST } from '../../data/madhahibData';
import { RECITERS } from '../../data/recitersAndAdhans';
import { PWAInstallButton } from '../PWAInstallButton';
import { BottomSheet } from '../BottomSheet';
import { getExistingPushSubscription, sendBackgroundTestPush } from '../../lib/nativeBridge';
import { getHapticDiagnosticHint, triggerHapticFeedback } from '../../lib/audioManager';
import type { CalcMethodId, MadhhabId } from '../../types/islamic';

type SettingsGroupId = 'appearance' | 'madhhab' | 'notifications' | 'backup';

export const SettingsView: React.FC = () => {
  const {
    firebaseUser,
    profile,
    updateProfile,
    toggleTheme,
    isDarkTheme,
    autoNightTheme,
    setAutoNightTheme,
    signInWithGoogle,
    signOutUser,
    deleteAccount,
    setActiveSection,
    bookmarks,
    favorites,
    tasbihLogs,
    activateRealPushNotifications,
  } = useApp();

  const [openGroup, setOpenGroup] = useState<SettingsGroupId | null>('appearance');
  const [cityQuery, setCityQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeocodeResultItem[]>([]);
  const [geoSearched, setGeoSearched] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const [pushActive, setPushActive] = useState(false);
  const [notifMsg, setNotifMsg] = useState('');
  const { needRefresh, isApplying, updateError, applyUpdate, checkForUpdate } = useAppUpdate();
  const [urlCopied, setUrlCopied] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateMsg, setUpdateMsg] = useState('');
  const [hapticStatusMsg, setHapticStatusMsg] = useState('');

  useEffect(() => {
    void getExistingPushSubscription().then((sub) => setPushActive(Boolean(sub)));
  }, []);

  const toggleGroup = (id: SettingsGroupId) => {
    setOpenGroup((prev) => (prev === id ? null : id));
  };

  const handleGoogleLogin = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('unauthorized-domain')) {
        setAuthError(
          'هذا النطاق غير مصرح به في Firebase لتسجيل دخول Google. بياناتك محفوظة وتعمل بالكامل محلياً على هاتفك بدون الحاجة لتسجيل الدخول.'
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google');
      }
    }
  };

  const searchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cityQuery.trim()) return;
    setSearchingGeo(true);
    setGeoError('');
    setGeoSearched(false);
    try {
      const data = await geocodeCity(cityQuery.trim());
      setGeoResults(data);
      setGeoSearched(true);
    } catch {
      setGeoResults([]);
      setGeoError('تعذر الاتصال بخدمة البحث الجغرافي حالياً. تحقق من الإنترنت وأعد المحاولة.');
    } finally {
      setSearchingGeo(false);
    }
  };

  const handleExportBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      profile,
      bookmarks,
      favorites,
      tasbihLogs,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakina-backup-${getLocalDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmDeleteAccount = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
      setConfirmDelete(false);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'يرجى إعادة تسجيل الدخول حديثاً قبل حذف الحساب لأسباب أمنية.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const madhhabGuide = getMadhhabGuide(profile.madhhab);
  const selectedReciterObj = RECITERS.find((r) => r.id === profile.selectedReciter) ?? RECITERS[0];

  const themeSummary = autoNightTheme
    ? isDarkTheme
      ? 'تلقائي ليلي (المغرب – الفجر)'
      : 'تلقائي نهاري (الفجر – المغرب)'
    : isDarkTheme
      ? 'الوضع الليلي'
      : 'الوضع النهاري';

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Account & Cloud Sync */}
      <div className="surface-card p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-emerald-950 dark:text-amber-200">
              الإعدادات والحساب الشخصي
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              إعدادات مرتبة وسريعة الوصول لتخصيص تجربتك في السكينة
            </p>
          </div>
          <PWAInstallButton />
        </div>

        {firebaseUser ? (
          <div className="rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {firebaseUser.photoURL ? (
                <img
                  src={firebaseUser.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-amber-400 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-emerald-800 text-white flex items-center justify-center font-bold shrink-0">
                  {profile.displayName.slice(0, 1)}
                </div>
              )}
              <div className="min-w-0">
                <p className="font-bold text-stone-900 dark:text-stone-100 truncate">
                  {profile.displayName}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-300 truncate" dir="ltr">
                  {firebaseUser.email}
                </p>
                <p className="text-xs text-emerald-800 dark:text-amber-300 flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>بياناتك معزولة ومؤمّنة في السحابة</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                onClick={signOutUser}
                className="btn-secondary w-full sm:w-auto text-xs sm:text-sm"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>تسجيل الخروج</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-xl border border-rose-300 text-rose-700 dark:text-rose-400 text-xs sm:text-sm font-medium hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>حذف الحساب</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-stone-50 dark:bg-[#07110E] border border-stone-200 dark:border-emerald-900/50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
            <div className="space-y-1">
              <p className="font-bold text-stone-900 dark:text-stone-100">
                تسجيل الدخول عبر Google لمزامنة بياناتك
              </p>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                احفظ علاماتك المرجعية وإعداداتك وسجل التسبيح وزامنها بين أجهزتك بأمان تام.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGoogleLogin}
              className="btn-primary w-full sm:w-auto px-5 py-2.5 text-sm shrink-0"
            >
              <LogIn className="w-4 h-4 shrink-0" />
              <span>تسجيل الدخول بـ Google</span>
            </button>
          </div>
        )}

        {authError && (
          <p className="text-xs text-rose-600 dark:text-rose-400">{authError}</p>
        )}
      </div>

      {/* Group 1: Appearance, Auto Night Theme, Sound & Reciter */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggleGroup('appearance')}
          className="w-full min-h-[64px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50/70 dark:hover:bg-[#0F211B]/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Palette className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                المظهر والتلاوة والاهتزاز
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {themeSummary} · {selectedReciterObj.name}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-stone-500 shrink-0 transition-transform duration-200 ${
              openGroup === 'appearance' ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
            }`}
          />
        </button>

        {openGroup === 'appearance' && (
          <div className="px-4 sm:px-6 pb-5 pt-2 border-t border-stone-200/70 dark:border-emerald-900/40 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Auto Night Theme (Maghrib <-> Fajr) */}
              <label className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50/60 dark:bg-[#07110E] p-4 flex items-center justify-between gap-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
                    <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                      الوضع الليلي التلقائي
                    </p>
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    يتحوّل لليلي تلقائياً من أذان المغرب حتى الفجر
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={autoNightTheme}
                  onChange={(e) => setAutoNightTheme(e.target.checked)}
                  className="w-5 h-5 accent-emerald-700 shrink-0"
                />
              </label>

              {/* Manual Theme Toggle */}
              <button
                type="button"
                onClick={toggleTheme}
                className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50 dark:hover:bg-[#0F211B] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    مظهر التطبيق
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                    {themeSummary} (اضغط للتبديل اليدوي)
                  </p>
                </div>
                {isDarkTheme ? (
                  <Sun className="w-5 h-5 text-amber-300 shrink-0" />
                ) : (
                  <Moon className="w-5 h-5 text-emerald-800 shrink-0" />
                )}
              </button>

              {/* Haptics */}
              <button
                type="button"
                onClick={() => {
                  const next = !(profile.vibrateEnabled !== false);
                  updateProfile({ vibrateEnabled: next });
                  if (next) {
                    const ok = triggerHapticFeedback([90, 50, 130], true);
                    setHapticStatusMsg(
                      ok ? 'تم تفعيل الاهتزاز وتجربته بنجاح ✓' : getHapticDiagnosticHint()
                    );
                  } else {
                    setHapticStatusMsg('');
                  }
                }}
                className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50 dark:hover:bg-[#0F211B] transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    الاهتزاز التفاعلي
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 leading-relaxed">
                    {hapticStatusMsg || (profile.vibrateEnabled !== false ? 'مفعّل' : 'متوقف')}
                  </p>
                </div>
                <Smartphone className="w-5 h-5 text-emerald-700 dark:text-amber-300 shrink-0" />
              </button>

              {/* Default Reciter */}
              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex flex-col justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    القارئ الافتراضي
                  </p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    يُستخدم في المصحف والمسبحة وقائمة القراء
                  </p>
                </div>
                <select
                  aria-label="القارئ الافتراضي للمصحف والمسبحة"
                  value={profile.selectedReciter ?? RECITERS[0].id}
                  onChange={(e) => updateProfile({ selectedReciter: e.target.value })}
                  className="w-full min-h-[42px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 py-1.5 text-xs sm:text-sm font-medium text-stone-900 dark:text-stone-100"
                >
                  {RECITERS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Group 2: Madhhab & City / Location */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggleGroup('madhhab')}
          className="w-full min-h-[64px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50/70 dark:hover:bg-[#0F211B]/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                المذهب الفقهي والموقع الجغرافي
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {madhhabGuide.name} · {profile.city} ({profile.country})
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-stone-500 shrink-0 transition-transform duration-200 ${
              openGroup === 'madhhab' ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
            }`}
          />
        </button>

        {openGroup === 'madhhab' && (
          <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-stone-200/70 dark:border-emerald-900/40 grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="space-y-2.5">
              <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                المذهب الفقهي المعتمد
              </h3>
              <div className="space-y-2">
                {MADHAHIB_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() =>
                      updateProfile({
                        madhhab: m.id as MadhhabId,
                        calcMethod: m.defaultCalcMethod as CalcMethodId,
                      })
                    }
                    className={`w-full min-h-[44px] text-right px-4 py-2.5 rounded-xl border text-sm transition-all cursor-pointer ${
                      profile.madhhab === m.id
                        ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/50 dark:border-amber-400 font-bold text-emerald-950 dark:text-amber-200 shadow-sm'
                        : 'border-stone-200 dark:border-emerald-900/50 text-stone-700 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-[#0F211B]'
                    }`}
                  >
                    {m.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-emerald-950 dark:text-amber-200">
                  المدينة والموقع الجغرافي
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums mt-0.5">
                  الموقع الحالي: {profile.city} ({profile.country}) · {profile.latitude.toFixed(3)},{' '}
                  {profile.longitude.toFixed(3)}
                </p>
              </div>

              <select
                value={`${profile.country}|${profile.city}`}
                onChange={(e) => {
                  const [country, city] = e.target.value.split('|');
                  const found = CITIES_PRESETS.find((c) => c.country === country && c.city === city);
                  if (found) {
                    updateProfile({
                      country: found.country,
                      city: found.city,
                      latitude: found.latitude,
                      longitude: found.longitude,
                      calcMethod: profile.madhhab === 'jafari' ? 'Jafari' : found.recommendedMethod,
                    });
                  }
                }}
                className="w-full min-w-0 min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              >
                {CITIES_PRESETS.map((c) => (
                  <option key={`${c.country}-${c.city}`} value={`${c.country}|${c.city}`}>
                    {c.country} — {c.city}
                  </option>
                ))}
              </select>

              <form onSubmit={searchCity} className="flex items-center gap-2">
                <input
                  type="text"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="ابحث عن أي مدينة في العالم..."
                  className="min-w-0 flex-1 min-h-[44px] rounded-xl border border-stone-300 dark:border-emerald-800 bg-stone-50 dark:bg-[#07110E] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={searchingGeo}
                  className="btn-primary min-h-[44px] py-2 px-4 text-sm shrink-0"
                >
                  <Search className="w-4 h-4" />
                  <span>بحث</span>
                </button>
              </form>

              {geoError && <p className="text-xs text-rose-600 dark:text-rose-400">{geoError}</p>}

              {geoSearched && geoResults.length === 0 && !geoError && (
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  لم يتم العثور على مدن مطابقة لبحثك. جرّب كتابة الاسم باللغة العربية أو الإنجليزية.
                </p>
              )}

              {geoResults.length > 0 && (
                <div className="max-h-40 overflow-y-auto divide-y divide-stone-100 dark:divide-emerald-900/40 border border-stone-200 dark:border-emerald-900/50 rounded-xl">
                  {geoResults.map((g, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        const parts = g.display_name
                          .split(/[,،]/)
                          .map((x: string) => x.trim())
                          .filter(Boolean);
                        updateProfile({
                          city: parts[0] || g.display_name.slice(0, 60),
                          country: parts[parts.length - 1] || profile.country,
                          latitude: Number(g.lat),
                          longitude: Number(g.lon),
                        });
                        setGeoResults([]);
                        setGeoSearched(false);
                      }}
                      className="w-full text-right px-3 py-2.5 text-xs hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                      <span className="truncate">{g.display_name}</span>
                    </button>
                  ))}
                </div>
              )}

              <label className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-3.5 flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    تتبع الموقع التلقائي للمواقيت
                  </p>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {profile.autoLocationSync !== false
                      ? 'تحديث تلقائي عند تغيّر المدينة'
                      : 'تحديث يدوي للموقع'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={profile.autoLocationSync !== false}
                  onChange={(e) => updateProfile({ autoLocationSync: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700 shrink-0"
                />
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Group 3: Notifications, Adhkar & Tasbih Reminders */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggleGroup('notifications')}
          className="w-full min-h-[64px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50/70 dark:hover:bg-[#0F211B]/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                التنبيهات والأذكار والتسبيح
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {notifPerm === 'granted' && pushActive
                  ? 'إشعارات الخلفية مفعّلة ✓'
                  : 'تخصيص تذكيرات الصلاة والأذكار والتسبيح'}
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-stone-500 shrink-0 transition-transform duration-200 ${
              openGroup === 'notifications' ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
            }`}
          />
        </button>

        {openGroup === 'notifications' && (
          <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-stone-200/70 dark:border-emerald-900/40 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    أذكار الصباح
                  </p>
                  <input
                    type="time"
                    value={profile.morningAdhkarTime ?? '06:30'}
                    onChange={(e) => updateProfile({ morningAdhkarTime: e.target.value })}
                    className="mt-1 text-xs bg-stone-100 dark:bg-[#07110E] rounded-lg px-2 py-1"
                  />
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(profile.morningAdhkarEnabled)}
                  onChange={(e) => updateProfile({ morningAdhkarEnabled: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700"
                />
              </div>

              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    أذكار المساء
                  </p>
                  <input
                    type="time"
                    value={profile.eveningAdhkarTime ?? '17:00'}
                    onChange={(e) => updateProfile({ eveningAdhkarTime: e.target.value })}
                    className="mt-1 text-xs bg-stone-100 dark:bg-[#07110E] rounded-lg px-2 py-1"
                  />
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(profile.eveningAdhkarEnabled)}
                  onChange={(e) => updateProfile({ eveningAdhkarEnabled: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700"
                />
              </div>

              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    التذكير الذكي لأوقات الصلاة
                  </p>
                  <select
                    value={profile.prePrayerReminderMinutes ?? 10}
                    onChange={(e) =>
                      updateProfile({ prePrayerReminderMinutes: Number(e.target.value) })
                    }
                    className="mt-1 text-xs bg-stone-100 dark:bg-[#07110E] rounded-lg px-2 py-1"
                  >
                    <option value={0}>عند الأذان فقط</option>
                    <option value={5}>قبل الأذان بـ {toArabicDigits(5)} دقائق</option>
                    <option value={10}>قبل الأذان بـ {toArabicDigits(10)} دقائق</option>
                    <option value={15}>قبل الأذان بـ {toArabicDigits(15)} دقيقة</option>
                    <option value={20}>قبل الأذان بـ {toArabicDigits(20)} دقيقة</option>
                    <option value={30}>قبل الأذان بـ {toArabicDigits(30)} دقيقة</option>
                  </select>
                </div>
                <input
                  type="checkbox"
                  checked={profile.smartPrayerRemindersEnabled !== false}
                  onChange={(e) => updateProfile({ smartPrayerRemindersEnabled: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700"
                />
              </div>

              <div className="rounded-2xl border border-stone-200 dark:border-emerald-900/50 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-sm text-stone-900 dark:text-stone-100">
                    إشعار التسبيح الدوري
                  </p>
                  <select
                    aria-label="تكرار إشعار التسبيح الدوري"
                    value={profile.tasbihReminderIntervalHours ?? 3}
                    onChange={(e) =>
                      updateProfile({ tasbihReminderIntervalHours: Number(e.target.value) })
                    }
                    className="mt-1 text-xs bg-stone-100 dark:bg-[#07110E] rounded-lg px-2 py-1"
                  >
                    {[1, 2, 3, 4, 6, 12].map((hrs) => (
                      <option key={hrs} value={hrs}>
                        {hrs === 1
                          ? 'كل ساعة'
                          : hrs === 2
                            ? 'كل ساعتين'
                            : `كل ${toArabicDigits(hrs)} ساعات`}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="checkbox"
                  aria-label="تفعيل إشعار التسبيح الدوري"
                  checked={profile.tasbihReminderEnabled !== false}
                  onChange={(e) => updateProfile({ tasbihReminderEnabled: e.target.checked })}
                  className="w-5 h-5 accent-emerald-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  setNotifMsg('');
                  const res = await activateRealPushNotifications();
                  if (typeof window !== 'undefined' && 'Notification' in window) {
                    setNotifPerm(Notification.permission);
                  }
                  const sub = await getExistingPushSubscription();
                  setPushActive(Boolean(sub) || res.subscribed);
                  setNotifMsg(res.message);
                }}
                className="btn-primary w-full text-xs sm:text-sm"
              >
                <Bell className="w-4 h-4 shrink-0" />
                <span>
                  {notifPerm === 'granted' && pushActive
                    ? 'إشعارات الخلفية مفعّلة ✓'
                    : notifPerm === 'denied'
                      ? 'تم حظر الإشعارات من المتصفح'
                      : 'تفعيل إشعارات الخلفية'}
                </span>
              </button>

              {notifPerm === 'granted' && pushActive && (
                <button
                  type="button"
                  onClick={async () => {
                    const res = await sendBackgroundTestPush('prayer');
                    setNotifMsg(res.message);
                  }}
                  className="btn-secondary w-full text-xs sm:text-sm"
                >
                  <span>تجربة إشعار الخلفية</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveSection('prayer')}
                className="btn-secondary w-full text-xs sm:text-sm"
              >
                <span>تخصيص الأذان لكل صلاة</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveSection('notifications')}
              className="btn-gold w-full min-h-[44px] text-xs sm:text-sm"
            >
              <Bell className="w-4 h-4 shrink-0" />
              <span>مركز الإشعارات الشامل (الأذان، الأذكار، الجمعة، المناسبات، والمخصص)</span>
            </button>

            {notifMsg && (
              <p className="text-xs font-medium text-emerald-800 dark:text-amber-300">{notifMsg}</p>
            )}
          </div>
        )}
      </div>

      {/* Group 4: Backup, Offline Storage, App Updates & Official URL */}
      <div className="surface-card overflow-hidden">
        <button
          type="button"
          onClick={() => toggleGroup('backup')}
          className="w-full min-h-[64px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-right hover:bg-stone-50/70 dark:hover:bg-[#0F211B]/60 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-emerald-950 dark:text-amber-200">
                البيانات والنسخ الاحتياطي والتحديثات
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                {toArabicDigits(bookmarks.length)} علامة محفوظة · {toArabicDigits(favorites.length)} مفضلة
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-stone-500 shrink-0 transition-transform duration-200 ${
              openGroup === 'backup' ? 'rotate-180 text-emerald-800 dark:text-amber-300' : ''
            }`}
          />
        </button>

        {openGroup === 'backup' && (
          <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-stone-200/70 dark:border-emerald-900/40 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setActiveSection('offline')}
                className="btn-secondary w-full text-xs sm:text-sm"
              >
                <HardDrive className="w-4 h-4 shrink-0" />
                <span>التحميلات دون إنترنت</span>
              </button>

              <button
                type="button"
                onClick={handleExportBackup}
                className="btn-secondary w-full text-xs sm:text-sm"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>نسخة احتياطية (JSON)</span>
              </button>

              <button
                type="button"
                disabled={checkingUpdate || isApplying}
                onClick={async () => {
                  if (needRefresh) {
                    setUpdateMsg('');
                    await applyUpdate();
                    return;
                  }
                  setCheckingUpdate(true);
                  setUpdateMsg('');
                  const res = await checkForUpdate();
                  setUpdateMsg(res.message);
                  setCheckingUpdate(false);
                }}
                className={
                  needRefresh
                    ? 'btn-gold w-full text-xs sm:text-sm disabled:opacity-60'
                    : 'btn-secondary w-full text-xs sm:text-sm disabled:opacity-60'
                }
              >
                <RefreshCw
                  className={`w-4 h-4 shrink-0 ${checkingUpdate || isApplying ? 'animate-spin' : ''}`}
                />
                <span>
                  {isApplying
                    ? 'جاري تحميل التحديث...'
                    : needRefresh
                      ? 'تحديث التطبيق الآن'
                      : checkingUpdate
                        ? 'جاري فحص التحديثات...'
                        : 'فحص تحديثات التطبيق'}
                </span>
              </button>
            </div>

            {(updateError || updateMsg) && (
              <p
                className={`text-xs font-medium ${
                  updateError
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-emerald-800 dark:text-amber-300'
                }`}
              >
                {updateError || updateMsg}
              </p>
            )}

            <div className="rounded-2xl bg-stone-50 dark:bg-[#07110E] border border-stone-200 dark:border-emerald-900/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <p className="text-xs font-bold text-emerald-950 dark:text-amber-200">
                  الرابط الرسمي لتطبيق السكينة
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-300 font-mono break-all" dir="ltr">
                  {OFFICIAL_APP_URL}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard?.writeText(OFFICIAL_APP_URL);
                      setUrlCopied(true);
                      setTimeout(() => setUrlCopied(false), 2000);
                    } catch {
                      // Clipboard blocked on restricted mobile context
                    }
                  }}
                  className="btn-secondary w-full sm:w-auto py-2 px-3 text-xs"
                >
                  {urlCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{urlCopied ? 'تم النسخ' : 'نسخ الرابط'}</span>
                </button>
                <a
                  href={OFFICIAL_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary w-full sm:w-auto py-2 px-3 text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>فتح</span>
                </a>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Delete Account Confirmation BottomSheet */}
      <BottomSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="تأكيد حذف الحساب نهائياً"
        maxWidthClass="sm:max-w-md"
        backLayerId="settings-delete-confirm"
      >
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            سيتم حذف حسابك وإعداداتك وعلاماتك المرجعية وسجلات التسبيح من السحابة نهائياً. لا يمكن
            التراجع عن هذه الخطوة.
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="btn-secondary w-full min-h-[44px] py-2.5 px-4 text-sm"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDeleteAccount}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
            >
              {deleting ? 'جاري الحذف...' : 'نعم، احذف الحساب'}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
