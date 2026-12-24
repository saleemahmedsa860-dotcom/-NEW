import type { AdhanTrack, ReciterInfo } from '../types/islamic';

export const RECITERS: ReciterInfo[] = [
  {
    id: 'alafasy',
    name: 'مشاري راشد العفاسي',
    style: 'حفص عن عاصم — مرتل',
    country: 'الكويت',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/mishary-alafasy/r1/',
    alquranCloudAyahEdition: 'ar.alafasy',
    everyAyahFolder: 'Alafasy_128kbps',
    approxTotalMb: 980,
  },
  {
    id: 'sudais',
    name: 'عبد الرحمن السديس',
    style: 'حفص عن عاصم — الحرم المكي',
    country: 'السعودية',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/abdulrahman-sudais/r1/',
    alquranCloudAyahEdition: 'ar.abdurrahmaansudais',
    everyAyahFolder: 'Abdurrahmaan_As-Sudais_192kbps',
    approxTotalMb: 920,
  },
  {
    id: 'shuraim',
    name: 'سعود الشريم',
    style: 'حفص عن عاصم — الحرم المكي',
    country: 'السعودية',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/saud-shuraim/r1/',
    alquranCloudAyahEdition: 'ar.saoodshuraym',
    everyAyahFolder: 'Saood_ash-Shuraym_128kbps',
    approxTotalMb: 860,
  },
  {
    id: 'muaiqly',
    name: 'ماهر المعيقلي',
    style: 'حفص عن عاصم — الحرم المكي',
    country: 'السعودية',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/maher-muaiqly/r3/',
    alquranCloudAyahEdition: 'ar.mahermuaiqly',
    everyAyahFolder: 'MaherAlMuaiqly128kbps',
    approxTotalMb: 940,
  },
  {
    id: 'abdulbasit',
    name: 'عبد الباسط عبد الصمد',
    style: 'حفص عن عاصم — مرتل',
    country: 'مصر',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/abdulbasit-abdulsamad/r3/',
    alquranCloudAyahEdition: 'ar.abdulbasitmurattal',
    everyAyahFolder: 'Abdul_Basit_Murattal_192kbps',
    approxTotalMb: 1050,
  },
  {
    id: 'husary',
    name: 'محمود خليل الحصري',
    style: 'حفص عن عاصم — المعلم / المرتل',
    country: 'مصر',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/mahmoud-husary/r5/',
    alquranCloudAyahEdition: 'ar.husary',
    everyAyahFolder: 'Husary_128kbps',
    approxTotalMb: 1120,
  },
  {
    id: 'minshawi',
    name: 'محمد صديق المنشاوي',
    style: 'حفص عن عاصم — المرتل الخاشع',
    country: 'مصر',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/muhammad-minshawi/r4/',
    alquranCloudAyahEdition: 'ar.minshawi',
    everyAyahFolder: 'Minshawy_Murattal_128kbps',
    approxTotalMb: 990,
  },
  {
    id: 'mustafa_ismail',
    name: 'مصطفى إسماعيل',
    style: 'حفص عن عاصم — تلاوة خاشعة',
    country: 'مصر',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/mustafa-ismail/r2/',
    alquranCloudAyahEdition: '',
    everyAyahFolder: 'Mustafa_Ismail_48kbps',
    approxTotalMb: 1080,
  },
  {
    id: 'hudhaify',
    name: 'علي بن عبد الرحمن الحذيفي',
    style: 'حفص عن عاصم — المسجد النبوي',
    country: 'السعودية',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/ali-hudhaifi/r3/',
    alquranCloudAyahEdition: 'ar.hudhaify',
    everyAyahFolder: 'Hudhaify_128kbps',
    approxTotalMb: 970,
  },
  {
    id: 'shatri',
    name: 'أبو بكر الشاطري',
    style: 'حفص عن عاصم — مرتل',
    country: 'السعودية',
    mp3QuranServer: 'https://server11.mp3quran.net/shatri/',
    alquranCloudAyahEdition: 'ar.shaatree',
    everyAyahFolder: 'Abu_Bakr_Ash-Shaatree_128kbps',
    approxTotalMb: 960,
  },
  {
    id: 'khalil_ismail',
    name: 'الحافظ خليل إسماعيل',
    style: 'حفص عن عاصم — الطور العراقي البغدادي',
    country: 'العراق',
    mp3QuranServer: 'https://archive.org/download/hafiz-khalil/',
    alquranCloudAyahEdition: '',
    hasDedicatedAyahEdition: false,
    approxTotalMb: 434,
  },
  {
    id: 'amer_alkazemi',
    name: 'عامر الكاظمي',
    style: 'حفص عن عاصم — الطور العراقي',
    country: 'العراق',
    mp3QuranServer: 'https://archive.org/download/AmerAl-Kazemi/',
    alquranCloudAyahEdition: '',
    hasDedicatedAyahEdition: false,
    approxTotalMb: 551,
  },
  {
    id: 'mustafa_alazzawi',
    name: 'مصطفى رعد العزاوي',
    style: 'حفص عن عاصم — مرتل',
    country: 'العراق',
    mp3QuranServer: 'https://cdn.mp3quran.net/audio/mustafa-azzawi/r1/',
    alquranCloudAyahEdition: '',
    hasDedicatedAyahEdition: false,
    approxTotalMb: 750,
  },
  {
    id: 'mahdi_alazzawi',
    name: 'الحافظ مهدي العزاوي',
    style: 'نوادر التلاوة العراقية — إذاعة بغداد',
    country: 'العراق',
    mp3QuranServer: 'https://quraniq.net/wp-content/uploads/2023/09/',
    alquranCloudAyahEdition: '',
    hasDedicatedAyahEdition: false,
    approxTotalMb: 242,
    availableSurahs: [2, 4, 12, 13, 17, 19, 51, 55, 75],
    surahLabels: {
      2: 'ما تيسر من سورة البقرة (الآيات ٢٥٤–٢٧٦)',
      4: 'ما تيسر من سورة النساء (الآيات ٩٤–١١٢)',
      12: 'ما تيسر من سورة يوسف (الآيات ٥٨–٩٠)',
      13: 'ما تيسر من سورة الرعد (الآية ١٩ للنهاية)',
      17: 'ما تيسر من سورة الإسراء (الآيات ٩–٤١)',
      19: 'ما تيسر من سورة مريم',
      51: 'ما تيسر من سورتي الذاريات والطور',
      55: 'تلاوة خاشعة من سورة الرحمن',
      75: 'ما تيسر من سور القيامة والإنسان والطارق',
    },
    customSurahUrls: {
      2: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D8%B3%D9%88%D8%B1%D8%A9_%D8%A7%D9%84%D8%A8%D9%82%D8%B1%D8%A9_%D8%A7%D9%84%D8%A2%D9%8A%D8%A9_254_276.m4a',
      4: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D8%B3%D9%88%D8%B1%D8%A9_%D8%A7%D9%84%D9%86%D8%B3%D8%A7%D8%A1_%D8%A7%D9%84%D8%A2%D9%8A%D8%A9_94_112.m4a',
      12: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D8%B3%D9%88%D8%B1%D8%A9_%D9%8A%D9%88%D8%B3%D9%81_%D8%A7%D9%84%D8%A2%D9%8A%D8%A9_58_90.m4a',
      13: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D8%B3%D9%88%D8%B1%D8%A9_%D8%A7%D9%84%D8%B1%D8%B9%D8%AF_%D8%A7%D9%84%D8%A2%D9%8A%D8%A9_19_%D9%84%D9%84%D9%86%D9%87%D8%A7%D9%8A%D8%A9.m4a',
      17: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D8%B3%D9%88%D8%B1%D8%A9_%D8%A7%D9%84%D8%A5%D8%B3%D8%B1%D8%A7%D8%A1_%D8%A7%D9%84%D8%A2%D9%8A%D8%A9_9_41.m4a',
      19: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D9%85%D8%A7_%D8%AA%D9%8A%D8%B3%D8%B1_%D9%84%D9%87_%D9%85%D9%86_%D8%B3%D9%88%D8%B1%D8%A9_%D9%85%D8%B1%D9%8A%D9%85.m4a',
      51: 'https://quraniq.net/wp-content/uploads/2023/09/%D9%86%D9%88%D8%A7%D8%AF%D8%B1_%D8%A7%D9%84%D8%AA%D9%84%D8%A7%D9%88%D8%A7%D8%AA_%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D9%85%D8%A7_%D8%AA%D9%8A%D8%B3%D8%B1_%D9%85%D9%86_%D8%B3%D9%88%D8%B1%D8%AA%D9%8A_%D8%A7%D9%84%D8%B0%D8%A7%D8%B1%D9%8A%D8%A7%D8%AA.m4a',
      55: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8-%D9%85%D9%87%D8%AF%D9%8A-%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A-%D8%B3%D9%88%D8%B1%D8%A9-%D8%A7%D9%84%D8%B1%D8%AD%D9%85%D9%86.m4a',
      75: 'https://quraniq.net/wp-content/uploads/2023/09/%D8%A7%D9%84%D8%AD%D8%A7%D9%81%D8%B8_%D9%85%D9%87%D8%AF%D9%8A_%D8%A7%D9%84%D8%B9%D8%B2%D8%A7%D9%88%D9%8A_%D9%85%D8%A7%D8%AA%D9%8A%D8%B3%D8%B1_%D9%85%D9%86_%D8%B3%D9%88%D8%B1_%D8%A7%D9%84%D9%82%D9%8A%D8%A7%D9%85%D8%A9_%D8%A7%D9%84%D8%AF%D9%87%D8%B1_%D8%A7%D9%84%D8%B7%D8%A7%D8%B1%D9%82.m4a',
    },
  },
];

export const ADHAN_TRACKS: AdhanTrack[] = [
  {
    id: 'makkah',
    name: 'أذان الحرم المكي الشريف',
    muezzin: 'الشيخ علي أحمد ملا (أداء الحرم)',
    origin: 'مكة المكرمة',
    tradition: 'sunni',
    url: 'https://cdn.aladhan.com/audio/adhans/a1.mp3',
    approxSizeKb: 3418,
    wordingNote: 'الصيغة السنية المأثورة — يُزاد في الفجر: «الصلاة خير من النوم».',
  },
  {
    id: 'madinah',
    name: 'أذان المسجد النبوي الشريف',
    muezzin: 'مؤذنو المسجد النبوي',
    origin: 'المدينة المنورة',
    tradition: 'sunni',
    url: 'https://cdn.aladhan.com/audio/adhans/a2.mp3',
    approxSizeKb: 2240,
    wordingNote: 'الأذان المدني السني المعتمد في المسجد النبوي.',
  },
  {
    id: 'aqsa',
    name: 'أذان المسجد الأقصى المبارك',
    muezzin: 'مؤذنو المسجد الأقصى',
    origin: 'القدس الشريف',
    tradition: 'sunni',
    url: 'https://cdn.aladhan.com/audio/adhans/a3.mp3',
    approxSizeKb: 2150,
    wordingNote: 'مقام الحجاز الشامي التراثي للمسجد الأقصى.',
  },
  {
    id: 'iraqi',
    name: 'الأذان العراقي الأصيل (مقام الصبا والحجاز)',
    muezzin: 'المقام العراقي البغدادي',
    origin: 'بغداد — العراق',
    tradition: 'general',
    url: 'https://www.islamcan.com/audio/adhan/azan3.mp3',
    approxSizeKb: 1620,
    wordingNote: 'أداء عراقي رخيم بالمقامات التراثية البغدادية.',
  },
  {
    id: 'karbala',
    name: 'أذان العتبة الحسينية (كربلاء المقدسة)',
    muezzin: 'أذان المذهب الجعفري',
    origin: 'كربلاء المقدسة — العراق',
    tradition: 'jafari',
    url: 'https://www.islamcan.com/audio/adhan/azan5.mp3',
    approxSizeKb: 1850,
    wordingNote: 'تنبيه فقهي: الصيغة الجعفرية تتضمن «حي على خير العمل»، وذكر «أشهد أن علياً ولي الله» استحباباً لا جزءاً من الأذان، دون «الصلاة خير من النوم».',
  },
  {
    id: 'egypt_classic',
    name: 'الأذان المصري التراثي',
    muezzin: 'الشيخ عبد الباسط / المدرسة المصرية',
    origin: 'القاهرة — مصر',
    tradition: 'sunni',
    url: 'https://cdn.aladhan.com/audio/adhans/a4.mp3',
    approxSizeKb: 2480,
    wordingNote: 'أذان مصري تقليدي هادئ بالصيغة السنية.',
  },
  {
    id: 'fajr_soft',
    name: 'أذان الفجر الخاشع (التثويب)',
    muezzin: 'أداء فجري هادئ',
    origin: 'الحجاز',
    tradition: 'sunni',
    url: 'https://www.islamcan.com/audio/adhan/azan1.mp3',
    approxSizeKb: 1490,
    wordingNote: 'مخصص لصلاة الفجر يتضمن «الصلاة خير من النوم» وفق المذاهب الأربعة.',
  },
];

export function formatSurahAudioUrl(server: string, surahNumber: number): string {
  const padded = String(surahNumber).padStart(3, '0');
  const base = server.endsWith('/') ? server : `${server}/`;
  return `${base}${padded}.mp3`;
}

export function getReciterSurahAudioUrl(reciter: ReciterInfo, surahNumber: number): string {
  const custom = reciter.customSurahUrls?.[surahNumber];
  if (custom) return custom;
  return formatSurahAudioUrl(reciter.mp3QuranServer, surahNumber);
}

export function formatAyahAudioUrl(edition: string, globalAyahNumber: number): string {
  return `https://cdn.islamic.network/quran/audio/128/${edition}/${globalAyahNumber}.mp3`;
}

export function getAyahRecitationUrls(
  reciter: ReciterInfo,
  surahNumber: number,
  ayahNumberInSurah: number,
  globalAyahNumber: number
): string[] {
  if (reciter.hasDedicatedAyahEdition === false) return [];
  const urls: string[] = [];
  if (reciter.everyAyahFolder) {
    const sPad = String(surahNumber).padStart(3, '0');
    const aPad = String(ayahNumberInSurah).padStart(3, '0');
    urls.push(`https://everyayah.com/data/${reciter.everyAyahFolder}/${sPad}${aPad}.mp3`);
  }
  if (reciter.alquranCloudAyahEdition) {
    urls.push(formatAyahAudioUrl(reciter.alquranCloudAyahEdition, globalAyahNumber));
  }
  return urls;
}

