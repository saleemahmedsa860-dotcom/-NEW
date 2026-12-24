import { getHijriParts, toArabicDigits } from '../lib/prayerEngine';

export interface NotificationVerse {
  surahNumber: number;
  ayahNumber: number;
  surahName: string;
  text: string;
}

export const SALAWAT_ISTIGHFAR_PHRASES: string[] = [
  'اللَّهُمَّ صَلِّ وَسَلِّمْ وَبَارِكْ عَلَى نَبِيِّنَا مُحَمَّدٍ وَعَلَى آلِهِ وَصَحْبِهِ أَجْمَعِينَ',
  'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ وَأَتُوبُ إِلَيْهِ',
  'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَآلِ مُحَمَّدٍ كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَآلِ إِبْرَاهِيمَ',
  'رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ يَوْمَ يَقُومُ الْحِسَابُ',
  'سَيِّدُ الاسْتِغْفَارِ: اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ',
  'يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ، أَصْلِحْ لِي شَأْنِي كُلَّهُ',
];

export const CURATED_QURAN_VERSES: NotificationVerse[] = [
  {
    surahNumber: 13,
    ayahNumber: 28,
    surahName: 'سورة الرعد',
    text: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
  },
  {
    surahNumber: 94,
    ayahNumber: 6,
    surahName: 'سورة الشرح',
    text: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا',
  },
  {
    surahNumber: 2,
    ayahNumber: 286,
    surahName: 'سورة البقرة',
    text: 'لَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا',
  },
  {
    surahNumber: 39,
    ayahNumber: 53,
    surahName: 'سورة الزمر',
    text: 'لَا تَقْنَطُوا مِن رَّحْمَةِ اللَّهِ إِنَّ اللَّهَ يَغْفِرُ الذُّنُوبَ جَمِيعًا',
  },
  {
    surahNumber: 65,
    ayahNumber: 3,
    surahName: 'سورة الطلاق',
    text: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ',
  },
  {
    surahNumber: 2,
    ayahNumber: 152,
    surahName: 'سورة البقرة',
    text: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ',
  },
  {
    surahNumber: 3,
    ayahNumber: 139,
    surahName: 'سورة آل عمران',
    text: 'وَلَا تَهِنُوا وَلَا تَحْزَنُوا وَأَنتُمُ الْأَعْلَوْنَ إِن كُنتُم مُّؤْمِنِينَ',
  },
  {
    surahNumber: 14,
    ayahNumber: 7,
    surahName: 'سورة إبراهيم',
    text: 'لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ',
  },
  {
    surahNumber: 20,
    ayahNumber: 46,
    surahName: 'سورة طه',
    text: 'لَا تَخَافَا إِنَّنِي مَعَكُمَا أَسْمَعُ وَأَرَىٰ',
  },
  {
    surahNumber: 40,
    ayahNumber: 60,
    surahName: 'سورة غافر',
    text: 'ادْعُونِي أَسْتَجِبْ لَكُمْ',
  },
];

export interface HijriOccasion {
  month: number;
  day: number;
  title: string;
  body: string;
}

export const HIJRI_ISLAMIC_OCCASIONS: HijriOccasion[] = [
  {
    month: 1,
    day: 1,
    title: 'رأس السنة الهجرية المباركة',
    body: 'كل عام وأنتم بخير — اللهم أهله علينا بالأمن والإيمان والسلامة والإسلام.',
  },
  {
    month: 1,
    day: 9,
    title: 'يوم تاسوعاء',
    body: 'تذكير بفضل صيام يوم تاسوعاء وكثرة الذكر والاستغفار.',
  },
  {
    month: 1,
    day: 10,
    title: 'يوم عاشوراء',
    body: 'يوم عظيم في التاريخ الإسلامي — لا تنسَ الصيام والدعاء والذكر.',
  },
  {
    month: 3,
    day: 12,
    title: 'ذكرى المولد النبوي الشريف',
    body: 'أكثروا من الصلاة والسلام على سيد الخلق ﷺ في هذه المناسبة المباركة.',
  },
  {
    month: 7,
    day: 1,
    title: 'بداية شهر رجب الأصب',
    body: 'اللهم بارك لنا في رجب وشعبان وبلغنا رمضان.',
  },
  {
    month: 7,
    day: 27,
    title: 'ذكرى الإسراء والمعراج',
    body: 'تذكير بفضل الصلاة عماد الدين والإكثار من الذكر في هذه الليلة المباركة.',
  },
  {
    month: 8,
    day: 15,
    title: 'ليلة النصف من شعبان',
    body: 'ليلة مباركة للدعاء والاستغفار وإصلاح ذات البين.',
  },
  {
    month: 9,
    day: 1,
    title: 'أول أيام شهر رمضان المبارك',
    body: 'رمضان كريم! اللهم أعنا على صيامه وقيامه وتلاوة القرآن فيه.',
  },
  {
    month: 9,
    day: 21,
    title: 'العشر الأواخر من رمضان',
    body: 'اجتهد في القيام والدعاء وتحري ليلة القدر المباركة.',
  },
  {
    month: 9,
    day: 27,
    title: 'ليلة السابع والعشرين من رمضان',
    body: 'اللهم إنك عفو تحب العفو فاعف عنا.',
  },
  {
    month: 10,
    day: 1,
    title: 'عيد الفطر المبارك',
    body: 'تقبل الله طاعتكم! كل عام وأنتم إلى الله أقرب.',
  },
  {
    month: 12,
    day: 1,
    title: 'بداية عشر ذي الحجة المباركة',
    body: 'ما من أيام العمل الصالح فيها أحب إلى الله من هذه الأيام العشر.',
  },
  {
    month: 12,
    day: 9,
    title: 'يوم عرفة المبارك',
    body: 'خير الدعاء دعاء يوم عرفة — لا تنسَ الصيام وكثرة التكبير والتهليل.',
  },
  {
    month: 12,
    day: 10,
    title: 'عيد الأضحى المبارك',
    body: 'عيد أضحى مبارك! تقبل الله منا ومنكم صالح الأعمال.',
  },
];

export const WHITE_DAYS_SET = new Set([13, 14, 15]);

export function getHijriOccasionsForDate(
  date: Date,
  includeWhiteDays = true
): Array<{ key: string; title: string; body: string }> {
  const hp = getHijriParts(date);
  const results: Array<{ key: string; title: string; body: string }> = [];

  for (const occ of HIJRI_ISLAMIC_OCCASIONS) {
    if (occ.month === hp.month && occ.day === hp.day) {
      results.push({
        key: `occ-${hp.year}-${hp.month}-${hp.day}`,
        title: occ.title,
        body: occ.body,
      });
    }
  }

  if (includeWhiteDays && WHITE_DAYS_SET.has(hp.day)) {
    const label =
      hp.day === 13 ? 'الثالث عشر' : hp.day === 14 ? 'الرابع عشر' : 'الخامس عشر';
    results.push({
      key: `whiteday-${hp.year}-${hp.month}-${hp.day}`,
      title: `صيام الأيام البيض (${toArabicDigits(hp.day)} من الشهر الهجري)`,
      body: `تذكير بسنة صيام اليوم ${label} من الشهر الهجري — بارك الله في طاعتك.`,
    });
  }

  return results;
}

export const NOTIFICATION_CHANNEL_IDS = {
  prayer_adhan: 'sakina_adhan_channel',
  prayer_entry: 'sakina_prayer_entry_channel',
  adhkar_morning: 'sakina_adhkar_channel',
  adhkar_evening: 'sakina_adhkar_channel',
  salawat_istighfar: 'sakina_salawat_channel',
  quran_ayah: 'sakina_quran_channel',
  daily_wird: 'sakina_wird_channel',
  tasbih: 'sakina_tasbih_channel',
  friday: 'sakina_friday_channel',
  islamic_occasions: 'sakina_occasions_channel',
  custom: 'sakina_custom_channel',
} as const;
