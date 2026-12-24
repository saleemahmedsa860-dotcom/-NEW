import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  Madhab,
  PrayerTimes,
  Qibla,
} from 'adhan';
import type { CalcMethodId, MadhhabId, PrayerKey } from '../types/islamic';

export interface ComputedPrayerTimes {
  date: Date;
  hijriDate: string;
  gregorianDate: string;
  times: Record<PrayerKey, Date>;
  nextPrayer: PrayerKey;
  nextPrayerTime: Date;
}

export const PRAYER_LABELS: Record<PrayerKey, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

export const KAABA_COORDS = {
  lat: 21.422487,
  lng: 39.826206,
};

export function getCalculationParams(methodId: CalcMethodId, madhhab: MadhhabId): CalculationParameters {
  let params: CalculationParameters;

  switch (methodId) {
    case 'UmmAlQura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'Egyptian':
      params = CalculationMethod.Egyptian();
      break;
    case 'Karachi':
      params = CalculationMethod.Karachi();
      break;
    case 'NorthAmerica':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'Tehran':
      params = CalculationMethod.Tehran();
      break;
    case 'Jafari':
      // Ja'fari (Leva Institute Qum / Eastern redness disappearance ~4 deg after sunset)
      params = CalculationMethod.Tehran();
      params.fajrAngle = 16;
      params.ishaAngle = 14;
      params.maghribAngle = 4;
      break;
    case 'Kuwait':
      params = CalculationMethod.Kuwait();
      break;
    case 'Qatar':
      params = CalculationMethod.Qatar();
      break;
    case 'Dubai':
      params = CalculationMethod.Dubai();
      break;
    case 'MuslimWorldLeague':
    default:
      params = CalculationMethod.MuslimWorldLeague();
      break;
  }

  // Madhhab-specific Asr shadow factor & Maghrib safety
  if (madhhab === 'hanafi') {
    params.madhab = Madhab.Hanafi;
  } else {
    params.madhab = Madhab.Shafi;
  }

  // If user selected Ja'fari madhhab with a non-Ja'fari method, respect Maghrib redness rule if method doesn't already have maghribAngle
  if (madhhab === 'jafari' && methodId !== 'Jafari' && methodId !== 'Tehran') {
    params.maghribAngle = 4;
  }

  return params;
}

export function formatHijriDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('ar-EG-u-ca-islamic', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }
}

export function formatGregorianDate(date: Date): string {
  return new Intl.DateTimeFormat('ar-EG', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatTimeArabic(date: Date): string {
  return new Intl.DateTimeFormat('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function addMinutes(date: Date, mins: number): Date {
  return new Date(date.getTime() + mins * 60_000);
}

export function computeDailyPrayerTimes(
  date: Date,
  latitude: number,
  longitude: number,
  calcMethod: CalcMethodId,
  madhhab: MadhhabId,
  offsets: Partial<Record<PrayerKey, number>> = {}
): ComputedPrayerTimes {
  const coords = new Coordinates(latitude, longitude);
  const params = getCalculationParams(calcMethod, madhhab);
  const pt = new PrayerTimes(coords, date, params);

  const times: Record<PrayerKey, Date> = {
    fajr: addMinutes(pt.fajr, offsets.fajr ?? 0),
    sunrise: addMinutes(pt.sunrise, offsets.sunrise ?? 0),
    dhuhr: addMinutes(pt.dhuhr, offsets.dhuhr ?? 0),
    asr: addMinutes(pt.asr, offsets.asr ?? 0),
    maghrib: addMinutes(pt.maghrib, offsets.maghrib ?? 0),
    isha: addMinutes(pt.isha, offsets.isha ?? 0),
  };

  const now = new Date();
  const order: PrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  let nextPrayer: PrayerKey = 'fajr';
  let nextPrayerTime: Date = times.fajr;

  let found = false;
  for (const key of order) {
    if (times[key].getTime() > now.getTime()) {
      nextPrayer = key;
      nextPrayerTime = times[key];
      found = true;
      break;
    }
  }

  if (!found) {
    const tomorrow = new Date(date);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowPt = new PrayerTimes(coords, tomorrow, params);
    nextPrayer = 'fajr';
    nextPrayerTime = addMinutes(tomorrowPt.fajr, offsets.fajr ?? 0);
  }

  return {
    date,
    hijriDate: formatHijriDate(date),
    gregorianDate: formatGregorianDate(date),
    times,
    nextPrayer,
    nextPrayerTime,
  };
}

export function computeMonthlyPrayerTimes(
  year: number,
  monthZeroBased: number,
  latitude: number,
  longitude: number,
  calcMethod: CalcMethodId,
  madhhab: MadhhabId,
  offsets: Partial<Record<PrayerKey, number>> = {}
): ComputedPrayerTimes[] {
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const list: ComputedPrayerTimes[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, monthZeroBased, day, 12, 0, 0);
    list.push(computeDailyPrayerTimes(d, latitude, longitude, calcMethod, madhhab, offsets));
  }
  return list;
}

export function computeQiblaBearing(latitude: number, longitude: number): number {
  return Qibla(new Coordinates(latitude, longitude));
}

export function computeDistanceToKaabaKm(latitude: number, longitude: number): number {
  const R = 6371;
  const dLat = ((KAABA_COORDS.lat - latitude) * Math.PI) / 180;
  const dLon = ((KAABA_COORDS.lng - longitude) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((latitude * Math.PI) / 180) *
      Math.cos((KAABA_COORDS.lat * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const ARABIC_DIGITS_MAP = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function toArabicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => ARABIC_DIGITS_MAP[Number(d)] ?? d);
}

export interface HijriDateParts {
  day: number;
  month: number;
  year: number;
}

export function getHijriParts(date: Date): HijriDateParts {
  const extract = (locale: string): HijriDateParts | null => {
    try {
      const parts = new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
      }).formatToParts(date);
      const day = Number(parts.find((p) => p.type === 'day')?.value);
      const month = Number(parts.find((p) => p.type === 'month')?.value);
      const year = Number(parts.find((p) => p.type === 'year')?.value);
      if (Number.isFinite(day) && Number.isFinite(month) && Number.isFinite(year) && year > 1400) {
        return { day, month, year };
      }
    } catch {
      // Fallback handled below
    }
    return null;
  };

  return (
    extract('en-u-ca-islamic-umalqura') ??
    extract('en-u-ca-islamic') ?? { day: 1, month: 1, year: 1448 }
  );
}

export interface RamadanCountdownInfo {
  isRamadan: boolean;
  hijriYear: number;
  ramadanDay: number | null;
  ramadanTotalDays: number;
  daysLeft: number;
  hoursLeft: number;
  minutesLeft: number;
  secondsLeft: number;
  calendarDaysUntil: number;
  targetDate: Date;
  targetHijriLabel: string;
  targetGregorianLabel: string;
}

export function computeRamadanCountdown(now: Date = new Date()): RamadanCountdownInfo {
  const currentHijri = getHijriParts(now);
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  if (currentHijri.month === 9) {
    // Currently in Ramadan: count down to Eid al-Fitr (1 Shawwal) & track Ramadan progress
    let eidDate = new Date(todayMidnight);
    let ramadanTotalDays = currentHijri.day;
    for (let i = 1; i <= 35; i++) {
      const probe = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), todayMidnight.getDate() + i, 12, 0, 0);
      const hp = getHijriParts(probe);
      if (hp.month === 9) {
        ramadanTotalDays = Math.max(ramadanTotalDays, hp.day);
      } else {
        eidDate = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), todayMidnight.getDate() + i, 0, 0, 0, 0);
        break;
      }
    }

    const diffMs = Math.max(0, eidDate.getTime() - now.getTime());
    const totalSecs = Math.floor(diffMs / 1000);
    const daysLeft = Math.floor(totalSecs / 86_400);
    const hoursLeft = Math.floor((totalSecs % 86_400) / 3_600);
    const minutesLeft = Math.floor((totalSecs % 3_600) / 60);
    const secondsLeft = totalSecs % 60;
    const calendarDaysUntil = Math.max(
      1,
      Math.round((eidDate.getTime() - todayMidnight.getTime()) / 86_400_000)
    );

    return {
      isRamadan: true,
      hijriYear: currentHijri.year,
      ramadanDay: currentHijri.day,
      ramadanTotalDays: Math.max(29, ramadanTotalDays),
      daysLeft,
      hoursLeft,
      minutesLeft,
      secondsLeft,
      calendarDaysUntil,
      targetDate: eidDate,
      targetHijriLabel: `١ شوال ${toArabicDigits(currentHijri.year)} هـ`,
      targetGregorianLabel: formatGregorianDate(eidDate),
    };
  }

  // Before/After Ramadan: find exact 1 Ramadan upcoming date
  let targetMidnight = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), todayMidnight.getDate() + 1, 0, 0, 0, 0);
  let targetYear = currentHijri.month > 9 ? currentHijri.year + 1 : currentHijri.year;

  for (let i = 1; i <= 380; i++) {
    const probe = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), todayMidnight.getDate() + i, 12, 0, 0);
    const hp = getHijriParts(probe);
    if (hp.month === 9 && hp.day === 1) {
      targetMidnight = new Date(todayMidnight.getFullYear(), todayMidnight.getMonth(), todayMidnight.getDate() + i, 0, 0, 0, 0);
      targetYear = hp.year;
      break;
    }
  }

  const diffMs = Math.max(0, targetMidnight.getTime() - now.getTime());
  const totalSecs = Math.floor(diffMs / 1000);
  const daysLeft = Math.floor(totalSecs / 86_400);
  const hoursLeft = Math.floor((totalSecs % 86_400) / 3_600);
  const minutesLeft = Math.floor((totalSecs % 3_600) / 60);
  const secondsLeft = totalSecs % 60;
  const calendarDaysUntil = Math.max(
    0,
    Math.round((targetMidnight.getTime() - todayMidnight.getTime()) / 86_400_000)
  );

  return {
    isRamadan: false,
    hijriYear: targetYear,
    ramadanDay: null,
    ramadanTotalDays: 30,
    daysLeft,
    hoursLeft,
    minutesLeft,
    secondsLeft,
    calendarDaysUntil,
    targetDate: targetMidnight,
    targetHijriLabel: `١ رمضان ${toArabicDigits(targetYear)} هـ`,
    targetGregorianLabel: formatGregorianDate(targetMidnight),
  };
}

export interface RamadanImsakiyahDay {
  ramadanDay: number;
  hijriYear: number;
  hijriLabel: string;
  weekdayLabel: string;
  gregorianShort: string;
  dateKey: string;
  isToday: boolean;
  imsak: Date;
  times: Record<PrayerKey, Date>;
}

export function computeRamadanImsakiyah(
  now: Date,
  latitude: number,
  longitude: number,
  calcMethod: CalcMethodId,
  madhhab: MadhhabId,
  offsets: Partial<Record<PrayerKey, number>> = {}
): { hijriYear: number; days: RamadanImsakiyahDay[] } {
  const currentHijri = getHijriParts(now);
  const todayKey = getLocalDateKey(now);

  let firstRamadanNoon: Date;
  if (currentHijri.month === 9) {
    firstRamadanNoon = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - (currentHijri.day - 1),
      12,
      0,
      0
    );
    // Fine-tune in case Hijri day offset shifted by 1
    for (let shift = -2; shift <= 2; shift++) {
      const probe = new Date(
        firstRamadanNoon.getFullYear(),
        firstRamadanNoon.getMonth(),
        firstRamadanNoon.getDate() + shift,
        12,
        0,
        0
      );
      const hp = getHijriParts(probe);
      if (hp.month === 9 && hp.day === 1) {
        firstRamadanNoon = probe;
        break;
      }
    }
  } else {
    const cd = computeRamadanCountdown(now);
    firstRamadanNoon = new Date(
      cd.targetDate.getFullYear(),
      cd.targetDate.getMonth(),
      cd.targetDate.getDate(),
      12,
      0,
      0
    );
  }

  const hijriYear = getHijriParts(firstRamadanNoon).year;
  const days: RamadanImsakiyahDay[] = [];

  for (let i = 0; i < 30; i++) {
    const dayDate = new Date(
      firstRamadanNoon.getFullYear(),
      firstRamadanNoon.getMonth(),
      firstRamadanNoon.getDate() + i,
      12,
      0,
      0
    );
    const hp = getHijriParts(dayDate);
    if (i > 0 && hp.month !== 9) {
      break;
    }

    const computed = computeDailyPrayerTimes(
      dayDate,
      latitude,
      longitude,
      calcMethod,
      madhhab,
      offsets
    );

    const weekdayLabel = new Intl.DateTimeFormat('ar-EG', { weekday: 'short' }).format(dayDate);
    const gregorianShort = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'short',
    }).format(dayDate);

    days.push({
      ramadanDay: i + 1,
      hijriYear,
      hijriLabel: `${toArabicDigits(i + 1)} رمضان`,
      weekdayLabel,
      gregorianShort,
      dateKey: getLocalDateKey(dayDate),
      isToday: getLocalDateKey(dayDate) === todayKey,
      imsak: addMinutes(computed.times.fajr, -10),
      times: computed.times,
    });
  }

  return { hijriYear, days };
}



