export type MadhhabId = 'hanafi' | 'maliki' | 'shafii' | 'hanbali' | 'jafari';

export type CalcMethodId =
  | 'UmmAlQura'
  | 'MuslimWorldLeague'
  | 'Egyptian'
  | 'Karachi'
  | 'NorthAmerica'
  | 'Tehran'
  | 'Jafari'
  | 'Kuwait'
  | 'Qatar'
  | 'Dubai';

export type PrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export type NotifyMode = 'adhan' | 'notify' | 'vibrate' | 'silent';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  country: string;
  city: string;
  latitude: number;
  longitude: number;
  madhhab: MadhhabId;
  calcMethod: CalcMethodId;
  theme: 'light' | 'dark';
  quranFontSize?: number;
  selectedTafsir?: string;
  selectedReciter?: string;
  vibrateEnabled?: boolean;
  soundEnabled?: boolean;
  morningAdhkarEnabled?: boolean;
  eveningAdhkarEnabled?: boolean;
  morningAdhkarTime?: string;
  eveningAdhkarTime?: string;
  smartPrayerRemindersEnabled?: boolean;
  autoLocationSync?: boolean;
  prePrayerReminderMinutes?: number;
  tasbihReminderEnabled?: boolean;
  tasbihReminderIntervalHours?: number;
  prayerOffsets?: Partial<Record<PrayerKey, number>>;
  prayerAdhans?: Partial<Record<PrayerKey, string>>;
  prayerNotifyModes?: Partial<Record<PrayerKey, NotifyMode>>;
  lastReadSurah?: number;
  lastReadAyah?: number;
  lastReadPage?: number;
  lastReadJuz?: number;
  wirdTargetPages?: number;
  wirdCompletedPagesToday?: number;
  wirdDateKey?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuranBookmark {
  id: string;
  userId: string;
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  ayahText: string;
  note?: string;
  createdAt?: unknown;
}

export interface UserFavorite {
  id: string;
  userId: string;
  itemType: 'ayah' | 'dhikr' | 'dua' | 'reciter';
  refId: string;
  title: string;
  subtitle?: string;
  createdAt?: unknown;
}

export interface TasbihLog {
  id: string;
  userId: string;
  dhikrKey: string;
  dhikrText: string;
  count: number;
  target: number;
  dateKey: string;
  createdAt?: unknown;
}

export interface QuranAyah {
  number: number; // global ayah number 1..6236
  text: string;
  numberInSurah: number;
  juz: number;
  manzil: number;
  page: number;
  ruku: number;
  hizbQuarter: number;
  sajda: boolean | { id: number; recommended: boolean; obligatory: boolean };
}

export interface QuranSurah {
  number: number;
  name: string;
  englishName: string;
  englishNameTranslation: string;
  revelationType: 'Meccan' | 'Medinan';
  ayahs: QuranAyah[];
}

export interface ReciterInfo {
  id: string;
  name: string;
  style: string;
  country: string;
  mp3QuranServer: string; // e.g. https://cdn.mp3quran.net/audio/mishary-alafasy/r2/
  alquranCloudAyahEdition: string; // e.g. ar.alafasy (empty if no per-ayah edition exists)
  everyAyahFolder?: string; // e.g. Abdul_Basit_Murattal_192kbps
  approxTotalMb: number;
  availableSurahs?: number[];
  customSurahUrls?: Record<number, string>;
  surahLabels?: Record<number, string>;
  hasDedicatedAyahEdition?: boolean;
}

export interface AdhanTrack {
  id: string;
  name: string;
  muezzin: string;
  origin: string;
  tradition: 'sunni' | 'jafari' | 'general';
  url: string;
  approxSizeKb: number;
  wordingNote: string;
}

export interface DhikrItem {
  id: string;
  category:
    | 'morning'
    | 'evening'
    | 'sleep'
    | 'wakeup'
    | 'after_prayer'
    | 'travel'
    | 'quran_sunnah'
    | 'occasions'
    | 'friday'
    | 'ramadan'
    | 'hajj'
    | 'madhhab_specific';
  madhhabScope?: MadhhabId | 'sunni_all' | 'all';
  title: string;
  text: string;
  count: number;
  source: string;
  fadl?: string;
  audioUrl?: string;
}

export interface MadhhabRulingSection {
  title: string;
  summary: string;
  points: Array<{
    heading: string;
    detail: string;
    reference: string;
  }>;
}

export interface MadhhabGuide {
  id: MadhhabId;
  name: string;
  founder: string;
  era: string;
  defaultCalcMethod: CalcMethodId;
  prayerTimeRuleNote: string;
  adhanFormula: {
    title: string;
    lines: string[];
    fajrAddition?: string;
    jurisprudentialNote: string;
  };
  sections: {
    prayerAndTimes: MadhhabRulingSection;
    wuduAndPurity: MadhhabRulingSection;
    fastingZakatHajj: MadhhabRulingSection;
    taqibatAndAdhkar: MadhhabRulingSection;
    booksAndSources: MadhhabRulingSection;
  };
}

export type AppSection =
  | 'home'
  | 'ramadan'
  | 'quran'
  | 'tafsir'
  | 'reciters'
  | 'prayer'
  | 'adhan'
  | 'adhkar'
  | 'tasbih'
  | 'qibla'
  | 'madhahib'
  | 'haqiba'
  | 'akhi'
  | 'offline'
  | 'notifications'
  | 'settings';
