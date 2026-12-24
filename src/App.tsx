import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  BookOpen,
  BookMarked,
  Clock,
  Compass,
  HardDrive,
  Heart,
  HeartHandshake,
  Home,
  LayoutGrid,
  Maximize2,
  MessageCircle,
  Mic,
  Minimize2,
  Moon,
  MoonStar,
  Play,
  RefreshCw,
  Scale,
  Search,
  Settings,
  Sparkles,
  Square,
  Sun,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AppProvider, useApp } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthGate } from './components/AuthGate';
import { OnboardingModal } from './components/OnboardingModal';
import { GlobalAudioBar } from './components/GlobalAudioBar';
import { BottomSheet } from './components/BottomSheet';
import { FavoritesSheet } from './components/FavoritesSheet';
import { PostAdhanDuaSheet } from './components/PostAdhanDuaSheet';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { useAppUpdate } from './lib/appUpdater';
import { useHardwareBackLayer } from './lib/backNavigation';
import { getMadhhabGuide } from './data/madhahibData';
import { HomeDashboard } from './components/sections/HomeDashboard';
import { RamadanHubView } from './components/sections/RamadanHubView';
import { RamadanGarland } from './components/RamadanGarland';
import { QuranMushafView } from './components/sections/QuranMushafView';
import { TafsirView } from './components/sections/TafsirView';
import { PrayerTimesView } from './components/sections/PrayerTimesView';
import { AdhanLibraryView } from './components/sections/AdhanLibraryView';
import { RecitersView } from './components/sections/RecitersView';
import { AdhkarView } from './components/sections/AdhkarView';
import { TasbihView } from './components/sections/TasbihView';
import { QiblaView } from './components/sections/QiblaView';
import { MadhahibView } from './components/sections/MadhahibView';
import { HaqibatAlMuminView } from './components/sections/HaqibatAlMuminView';
import { AkhiChatView } from './components/sections/AkhiChatView';
import { OfflineManagerView } from './components/sections/OfflineManagerView';
import { NotificationsSettingsView } from './components/sections/NotificationsSettingsView';
import { SettingsView } from './components/sections/SettingsView';
import type { AppSection } from './types/islamic';

const ShellContent: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    isGuestMode,
    needsOnboarding,
    activeSection,
    setActiveSection,
    profile,
    toggleTheme,
    isDarkTheme,
    autoNightTheme,
    bookmarks,
    favorites,
    activeAdhanSession,
    stopActiveAdhan,
    activeReminderBanner,
    dismissReminderBanner,
  } = useApp();
  const isOnline = useOnlineStatus();
  const { needRefresh, isApplying, updateError, pendingVersion, applyUpdate, dismissNotice } =
    useAppUpdate();
  const [moreOpen, setMoreOpen] = useState(false);
  const [sectionQuery, setSectionQuery] = useState('');
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Ensure non-Ja'fari users can never remain on the Ja'fari-exclusive 'haqiba' section
  useEffect(() => {
    if (activeSection === 'haqiba' && profile.madhhab !== 'jafari') {
      setActiveSection('home');
    }
  }, [activeSection, profile.madhhab, setActiveSection]);

  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const exitFullscreen = useCallback(async () => {
    setIsFullscreen(false);
    try {
      if (document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore exit errors
    }
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
        }
      } catch {
        // Fallback to in-app immersive fullscreen when browser blocks native Fullscreen API
      }
    } else {
      await exitFullscreen();
    }
  }, [isFullscreen, exitFullscreen]);

  useHardwareBackLayer(isFullscreen, () => void exitFullscreen(), 'app-fullscreen');

  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-50 flex flex-col items-center justify-center p-6 text-center text-white"
        style={{
          background:
            'radial-gradient(circle at 50% 24%, #0B6A50 0%, #053225 52%, #02140F 100%)',
        }}
      >
        <div className="w-[88px] h-[88px] rounded-[24px] p-[3px] bg-gradient-to-br from-amber-200 via-[#C89E3B] to-emerald-800 shadow-2xl mb-5">
          <img
            src="/pwa-192x192.png"
            alt="السكينة"
            className="w-full h-full rounded-[21px] object-cover block bg-[#042A1F]"
          />
        </div>
        <p className="text-[28px] font-display font-bold text-amber-200 mb-2">السكينة</p>
        <p className="font-quran text-base text-emerald-50/90 leading-relaxed max-w-[300px] mb-5">
          ﴿أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ﴾
        </p>
        <div className="w-36 h-[3px] rounded-full bg-white/15 overflow-hidden">
          <div className="w-1/2 h-full rounded-full bg-gradient-to-r from-transparent via-amber-300 to-transparent animate-pulse" />
        </div>
      </div>
    );
  }

  // First-entry Google Sign-In Gate (bypassed automatically on Android APK or local guest mode)
  if (!firebaseUser && !isGuestMode) {
    return <AuthGate />;
  }

  // Mandatory Madhhab + City onboarding before entering app
  if (needsOnboarding) {
    return <OnboardingModal />;
  }

  const madhhabGuide = getMadhhabGuide(profile.madhhab);

  const topNavLinks: Array<{ id: AppSection; label: string }> = [
    { id: 'home', label: 'الرئيسية' },
    { id: 'ramadan', label: 'زاد رمضان' },
    { id: 'quran', label: 'المصحف' },
    { id: 'prayer', label: 'المواقيت' },
    { id: 'adhkar', label: 'الأذكار' },
    { id: 'tasbih', label: 'المسبحة' },
  ];

  const mobileBottomTabs: Array<{ id: AppSection; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: 'الرئيسية', icon: <Home className="w-5 h-5" /> },
    { id: 'quran', label: 'المصحف', icon: <BookOpen className="w-5 h-5" /> },
    { id: 'prayer', label: 'المواقيت', icon: <Clock className="w-5 h-5" /> },
    { id: 'adhkar', label: 'الأذكار', icon: <HeartHandshake className="w-5 h-5" /> },
  ];

  const primaryIds = new Set<AppSection>(['home', 'quran', 'prayer', 'adhkar']);
  const isMoreSectionActive = !primaryIds.has(activeSection);

  const moreSections: Array<{ id: AppSection; label: string; icon: React.ReactNode }> = [
    { id: 'ramadan', label: 'زاد رمضان', icon: <MoonStar className="w-5 h-5" /> },
    { id: 'tasbih', label: 'المسبحة', icon: <Sparkles className="w-5 h-5" /> },
    { id: 'qibla', label: 'القبلة', icon: <Compass className="w-5 h-5" /> },
    { id: 'reciters', label: 'القراء', icon: <Mic className="w-5 h-5" /> },
    { id: 'tafsir', label: 'التفسير', icon: <BookMarked className="w-5 h-5" /> },
    { id: 'adhan', label: 'الأذان', icon: <Volume2 className="w-5 h-5" /> },
    { id: 'madhahib', label: 'فقه مذهبي', icon: <Scale className="w-5 h-5" /> },
    ...(profile.madhhab === 'jafari'
      ? [{ id: 'haqiba' as AppSection, label: 'حقيبة المؤمن', icon: <Sparkles className="w-5 h-5" /> }]
      : []),
    { id: 'akhi', label: 'اسأل أخي', icon: <MessageCircle className="w-5 h-5" /> },
    { id: 'notifications', label: 'الإشعارات', icon: <BellRing className="w-5 h-5" /> },
    { id: 'offline', label: 'دون إنترنت', icon: <HardDrive className="w-5 h-5" /> },
  ];

  const savedTotalCount = bookmarks.length + favorites.length;
  const trimmedSectionQuery = sectionQuery.trim();
  const filteredMoreSections = trimmedSectionQuery
    ? moreSections.filter((item) => item.label.includes(trimmedSectionQuery))
    : moreSections;

  const navigateTo = (section: AppSection) => {
    setMoreOpen(false);
    setSectionQuery('');
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="w-full min-h-[100dvh] flex flex-col bg-[#F6F4EE] text-stone-900 dark:bg-[#050E0B] dark:text-stone-100">
      {/* Compact Safe-Area Top App Bar (Hidden in Fullscreen Mode) */}
      {!isFullscreen && (
        <header className="sticky top-0 z-30 border-b border-stone-200/80 dark:border-emerald-900/50 bg-white/95 dark:bg-[#0B1914]/95 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
          <div className="w-full max-w-[1440px] mx-auto h-12 lg:h-14 px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Clean Single-Line Brand Wordmark */}
            <button
              type="button"
              onClick={() => navigateTo('home')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <img
                src="/pwa-192x192.png"
                alt=""
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl border border-amber-400/50 object-cover shrink-0"
              />
              <span className="text-base sm:text-lg font-display font-bold tracking-tight text-emerald-950 dark:text-amber-300 whitespace-nowrap shrink-0">
                السكينة
              </span>
            </button>

            {/* Zone 2: Desktop Single-Line Navigation Links */}
            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-stone-600 dark:text-stone-300">
              {topNavLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigateTo(link.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                    activeSection === link.id
                      ? 'text-emerald-900 dark:text-amber-300 font-bold underline underline-offset-8 decoration-2 decoration-amber-500'
                      : 'hover:text-emerald-900 dark:hover:text-amber-200'
                  }`}
                >
                  {link.label}
                </button>
              ))}
            </nav>

            {/* Zone 3: Calm Quick App Actions + Contextual Adhkar Actions */}
            <div className="shrink-0 flex items-center gap-1 sm:gap-2">
              <div id="adhkar-top-actions" className="contents" />

              <button
                type="button"
                onClick={() => setFavoritesOpen(true)}
                aria-label="مفضلاتي وعلاماتي"
                title="مفضلاتي وعلاماتي"
                className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-stone-200/80 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#0F211B] inline-flex items-center justify-center text-stone-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-[#142B23] transition-colors cursor-pointer shrink-0"
              >
                <Heart className={`w-4 h-4 ${savedTotalCount > 0 ? 'fill-amber-500/20' : ''}`} />
                {savedTotalCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                aria-label="ملء الشاشة"
                title="ملء الشاشة"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-stone-200/80 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#0F211B] inline-flex items-center justify-center text-stone-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-[#142B23] transition-colors cursor-pointer shrink-0"
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="تبديل المظهر"
                title={autoNightTheme ? 'تبديل المظهر (الوضع الليلي التلقائي مفعّل)' : 'تبديل المظهر'}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-stone-200/80 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#0F211B] inline-flex items-center justify-center text-stone-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-[#142B23] transition-colors cursor-pointer shrink-0"
              >
                {isDarkTheme ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                )}
              </button>

              <button
                type="button"
                onClick={() => navigateTo('settings')}
                aria-label="الإعدادات"
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl h-9 w-9 sm:h-10 sm:w-auto sm:px-3.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  activeSection === 'settings'
                    ? 'bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] font-bold shadow-xs'
                    : 'bg-gradient-to-b from-[#09644C] to-[#054131] text-white shadow-xs'
                }`}
              >
                <Settings className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">الإعدادات</span>
              </button>
            </div>
          </div>
        </header>
      )}

      {/* Subtle Ramadan Hanging Lantern Garland (Home & Ramadan hubs only to keep readers spacious) */}
      {!isFullscreen && (activeSection === 'home' || activeSection === 'ramadan') && (
        <RamadanGarland />
      )}

      {/* Floating Exit-Fullscreen Control when Fullscreen Mode is active */}
      {isFullscreen && (
        <button
          type="button"
          onClick={() => void toggleFullscreen()}
          aria-label="إلغاء ملء الشاشة"
          title="إلغاء ملء الشاشة"
          className="fixed top-[max(0.75rem,env(safe-area-inset-top))] left-3 z-40 w-11 h-11 rounded-2xl border border-stone-200/80 dark:border-emerald-800/70 bg-white/90 dark:bg-[#0B1914]/90 backdrop-blur-md text-emerald-950 dark:text-amber-300 shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
        >
          <Minimize2 className="w-4 h-4" />
        </button>
      )}

      {/* Main Full-Width Mobile-Ergonomic Content Container */}
      <main
        data-fullscreen={isFullscreen ? 'true' : 'false'}
        className={`flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 ${
          isFullscreen
            ? `${
                activeSection === 'quran'
                  ? 'pt-[max(0.75rem,env(safe-area-inset-top))]'
                  : 'pt-[calc(3.35rem+env(safe-area-inset-top))] sm:pt-[max(0.75rem,env(safe-area-inset-top))]'
              } pb-[max(1.25rem,env(safe-area-inset-bottom))]`
            : 'pt-1 sm:pt-1.5 pb-[calc(3.75rem+env(safe-area-inset-bottom))] lg:pb-6'
        }`}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeSection === 'home' && <HomeDashboard />}
            {activeSection === 'ramadan' && <RamadanHubView />}
            {activeSection === 'quran' && <QuranMushafView />}
            {activeSection === 'tafsir' && <TafsirView />}
            {activeSection === 'prayer' && <PrayerTimesView />}
            {activeSection === 'adhan' && <AdhanLibraryView />}
            {activeSection === 'reciters' && <RecitersView />}
            {activeSection === 'adhkar' && <AdhkarView />}
            {activeSection === 'tasbih' && <TasbihView />}
            {activeSection === 'qibla' && <QiblaView />}
            {activeSection === 'madhahib' && <MadhahibView />}
            {activeSection === 'haqiba' && profile.madhhab === 'jafari' && <HaqibatAlMuminView />}
            {activeSection === 'akhi' && <AkhiChatView />}
            {activeSection === 'offline' && <OfflineManagerView />}
            {activeSection === 'notifications' && <NotificationsSettingsView />}
            {activeSection === 'settings' && <SettingsView />}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Active Adhan Alert Banner (with instant tap-to-play recovery on cold launch) */}
      <AnimatePresence>
        {activeAdhanSession && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] left-3 right-3 z-40 max-w-xl mx-auto rounded-2xl border border-amber-400/50 bg-[#05291E]/95 text-white backdrop-blur-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-b from-[#EBD082] to-[#C89E3B] text-[#05291E] flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm truncate text-amber-200">
                  حان وقت صلاة {activeAdhanSession.prayerLabel} · {activeAdhanSession.city}
                </p>
                <p className="text-xs text-emerald-100/85 truncate">
                  {activeAdhanSession.blockedByAutoplay
                    ? `اضغط «تشغيل الأذان» لسماع ${activeAdhanSession.adhanName}`
                    : activeAdhanSession.adhanName}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeAdhanSession.blockedByAutoplay && activeAdhanSession.resumeAudio && (
                <button
                  type="button"
                  onClick={() => void activeAdhanSession.resumeAudio?.()}
                  className="btn-gold py-2 px-3 text-xs shrink-0 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>تشغيل الأذان</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => stopActiveAdhan()}
                className={`${activeAdhanSession.blockedByAutoplay ? 'btn-secondary' : 'btn-gold'} py-2 px-3 text-xs shrink-0 whitespace-nowrap`}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>إيقاف</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Adhkar / Tasbih / Pre-Prayer Reminder Banner */}
      <AnimatePresence>
        {activeReminderBanner && !activeAdhanSession && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-[calc(3.5rem+env(safe-area-inset-top))] left-3 right-3 z-40 max-w-xl mx-auto rounded-2xl border border-emerald-500/50 bg-[#064E3B]/95 text-white backdrop-blur-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-amber-300/20 text-amber-300 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm truncate text-amber-200">
                  {activeReminderBanner.title}
                </p>
                <p className="text-xs text-emerald-100/90 line-clamp-2">
                  {activeReminderBanner.body}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const targetSec = activeReminderBanner.section;
                  dismissReminderBanner();
                  navigateTo(targetSec);
                }}
                className="btn-gold py-2 px-3 text-xs shrink-0 whitespace-nowrap"
              >
                <span>
                  {activeReminderBanner.kind === 'tasbih' || activeReminderBanner.kind === 'salawat'
                    ? 'فتح المسبحة'
                    : activeReminderBanner.kind === 'adhkar'
                      ? 'فتح الأذكار'
                      : activeReminderBanner.kind === 'quran' || activeReminderBanner.kind === 'wird' || activeReminderBanner.kind === 'friday'
                        ? 'فتح المصحف'
                        : activeReminderBanner.kind === 'custom'
                          ? 'الإشعارات'
                          : 'المواقيت'}
                </span>
              </button>
              <button
                type="button"
                onClick={dismissReminderBanner}
                aria-label="إغلاق التذكير"
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Global Audio Bar */}
      <GlobalAudioBar immersive={isFullscreen} />

      {/* App Update Ready Banner */}
      <AnimatePresence>
        {needRefresh && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 z-40 max-w-md rounded-2xl border border-amber-400/70 bg-[#05291E]/95 text-white backdrop-blur-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <RefreshCw
                className={`w-4 h-4 text-amber-300 shrink-0 ${isApplying ? 'animate-spin' : ''}`}
              />
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-bold text-amber-200 truncate">
                  {pendingVersion
                    ? `يتوفر تحديث جديد (${pendingVersion})`
                    : 'يتوفر تحديث جديد لتطبيق السكينة'}
                </p>
                <p className="text-[11px] text-emerald-100/85 truncate">
                  {updateError
                    ? updateError
                    : isApplying
                      ? 'جاري تحميل وتثبيت التحديث داخل التطبيق...'
                      : 'اضغط «تحديث الآن» لتطبيق أحدث التحسينات'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={isApplying}
                onClick={() => void applyUpdate()}
                className="btn-gold py-1.5 px-3 text-xs whitespace-nowrap disabled:opacity-60"
              >
                {isApplying ? 'جاري التحديث...' : 'تحديث الآن'}
              </button>
              <button
                type="button"
                disabled={isApplying}
                onClick={dismissNotice}
                aria-label="إغلاق إشعار التحديث"
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Offline Status Toast */}
      {!isOnline && (
        <div className="fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] lg:bottom-4 right-3 left-3 sm:left-auto z-40 flex items-center justify-center sm:justify-start gap-2 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-emerald-950 shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span className="truncate">وضع عدم الاتصال — يتم التشغيل من البيانات المخزنة محلياً</span>
        </div>
      )}

      {/* Unified Favorites & Bookmarks Sheet */}
      <FavoritesSheet open={favoritesOpen} onClose={() => setFavoritesOpen(false)} />

      {/* Post-Adhan Dua Sheet */}
      <PostAdhanDuaSheet />

      {/* Mobile "All Sections" Swipeable Bottom Sheet Drawer */}
      <BottomSheet
        open={moreOpen}
        onClose={() => {
          setMoreOpen(false);
          setSectionQuery('');
        }}
        title="أقسام السكينة"
        subtitle={`${madhhabGuide.name} · ${profile.city}`}
        backLayerId="app-more-drawer"
        headerExtra={
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={sectionQuery}
              onChange={(e) => setSectionQuery(e.target.value)}
              placeholder="ابحث عن قسم (القبلة، التفسير، القراء...)"
              className="w-full min-h-[42px] rounded-xl border border-stone-200 dark:border-emerald-800/70 bg-stone-50 dark:bg-[#07110E] pr-9 pl-3 py-2 text-xs text-stone-900 dark:text-stone-100"
            />
          </div>
        }
      >
        <div className="p-4 pt-3">
          {filteredMoreSections.length === 0 ? (
            <p className="py-8 text-center text-xs text-stone-500 dark:text-stone-400">
              لا توجد أقسام مطابقة لبحثك
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2.5">
              {filteredMoreSections.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`rounded-2xl border p-3 min-h-[84px] flex flex-col items-center justify-center gap-2 text-center transition-all cursor-pointer active:scale-[0.97] ${
                      active
                        ? 'border-emerald-700 bg-emerald-50 dark:bg-emerald-900/50 dark:border-amber-400 text-emerald-950 dark:text-amber-200 font-bold shadow-xs'
                        : 'border-stone-200/90 dark:border-emerald-900/50 bg-stone-50/70 dark:bg-[#07110E] text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    <span
                      className={
                        active
                          ? 'text-emerald-800 dark:text-amber-300'
                          : 'text-emerald-700 dark:text-amber-300'
                      }
                    >
                      {item.icon}
                    </span>
                    <span className="text-xs font-semibold leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Compact Mobile Bottom Navigation Bar (Hidden in Fullscreen Mode) */}
      {!isFullscreen && (
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0B1914]/95 backdrop-blur-xl border-t border-stone-200/80 dark:border-emerald-900/50 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-5 h-13 items-center">
            {mobileBottomTabs.map((tab) => {
              const active = activeSection === tab.id && !moreOpen;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTo(tab.id)}
                  className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                    active
                      ? 'text-emerald-800 dark:text-amber-300 font-bold'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {active && (
                    <span className="absolute top-0 w-8 h-0.5 rounded-full bg-emerald-800 dark:bg-amber-400" />
                  )}
                  {tab.icon}
                  <span className="text-[11px] leading-none whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              className={`relative h-full min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                moreOpen || isMoreSectionActive
                  ? 'text-emerald-800 dark:text-amber-300 font-bold'
                  : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              {(moreOpen || isMoreSectionActive) && (
                <span className="absolute top-0 w-8 h-0.5 rounded-full bg-emerald-800 dark:bg-amber-400" />
              )}
              <LayoutGrid className="w-5 h-5" />
              <span className="text-[11px] leading-none whitespace-nowrap">الأقسام</span>
            </button>
          </div>
        </nav>
      )}
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <ShellContent />
      </AppProvider>
    </ErrorBoundary>
  );
}
