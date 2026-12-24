export type HmomenCategoryId =
  | 'taqeebat'
  | 'dua'
  | 'zyarat'
  | 'monajat'
  | 'days'
  | 'days_zyarat';

export interface HmomenCatalogItem {
  id: number;
  category: HmomenCategoryId;
  title: string;
  subtitle: string;
  audioPath: string | null;
  weekday?: number; // 0=Sunday .. 6=Saturday
}

export interface HmomenContentPayload {
  id: number;
  category: string;
  title: string;
  text: string;
  audioPath: string | null;
  sourceUrl: string;
  sourceAttribution: string;
}

export interface HolyShrineInfo {
  id: string;
  name: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
}

export const HMOMEN_CATEGORIES: Array<{ id: HmomenCategoryId | 'all' | 'today'; label: string }> = [
  { id: 'today', label: 'أعمال اليوم' },
  { id: 'taqeebat', label: 'التعقيبات' },
  { id: 'dua', label: 'الأدعية' },
  { id: 'zyarat', label: 'الزيارات' },
  { id: 'monajat', label: 'المناجاة' },
  { id: 'days', label: 'أدعية الأيام' },
  { id: 'days_zyarat', label: 'زيارات الأيام' },
  { id: 'all', label: 'الكل' },
];

export const HMOMEN_CATALOG: HmomenCatalogItem[] = [
  // تعقيبات الصلوات الخمس
  { id: 55, category: 'taqeebat', title: 'تعقيب صلاة الصبح', subtitle: 'التعقيبات المشتركة والمختصة بصلاة الفجر', audioPath: 'taqeebat/1.mp3' },
  { id: 56, category: 'taqeebat', title: 'تعقيب صلاة الظهر', subtitle: 'ما يُقرأ بعد فريضة الظهر', audioPath: 'taqeebat/2.mp3' },
  { id: 57, category: 'taqeebat', title: 'تعقيب صلاة العصر', subtitle: 'ما يُقرأ بعد فريضة العصر', audioPath: 'taqeebat/3.mp3' },
  { id: 58, category: 'taqeebat', title: 'تعقيب صلاة المغرب', subtitle: 'ما يُقرأ بعد فريضة المغرب', audioPath: 'taqeebat/4.mp3' },
  { id: 59, category: 'taqeebat', title: 'تعقيب صلاة العشاء', subtitle: 'ما يُقرأ بعد فريضة العشاء', audioPath: 'taqeebat/5.mp3' },

  // الأدعية المأثورة
  { id: 8, category: 'dua', title: 'دعاء كميل بن زياد', subtitle: 'مأثور عن أمير المؤمنين (ع) لليلة الجمعة والنصف من شعبان', audioPath: 'dua/kumail.mp3', weekday: 4 },
  { id: 21, category: 'dua', title: 'دعاء الصباح', subtitle: 'دعاء أمير المؤمنين (ع) عند الصباح', audioPath: 'dua/du3a_seba7.mp3' },
  { id: 23, category: 'dua', title: 'دعاء العهد', subtitle: 'يُقرأ أربعين صباحاً لتجديد البيعة للإمام الحجة (عج)', audioPath: 'dua/du3a_3ehd.mp3' },
  { id: 18, category: 'dua', title: 'دعاء التوسل', subtitle: 'التوسل بالأئمة المعصومين عليهم السلام', audioPath: 'dua/du3a_eltewesul.mp3' },
  { id: 19, category: 'dua', title: 'دعاء الندبة', subtitle: 'يُستحب قراءته يوم الجمعة والأعياد الأربعة', audioPath: 'dua/du3a_nudbe.mp3', weekday: 5 },
  { id: 10, category: 'dua', title: 'دعاء السمات', subtitle: 'يُستحب قراءته في آخر ساعة من نهار الجمعة', audioPath: 'dua/du3a_elsmat.mp3', weekday: 5 },
  { id: 15, category: 'dua', title: 'دعاء الجوشن الكبير', subtitle: 'مئة فصل بأسماء الله الحسنى المباركة', audioPath: 'dua/du3a_jawshan.mp3' },
  { id: 16, category: 'dua', title: 'دعاء الجوشن الصغير', subtitle: 'دعاء عظيم لدفع الشدائد والمكاره', audioPath: 'dua/du3a_jawshan_kaber.mp3' },
  { id: 11, category: 'dua', title: 'دعاء المشلول', subtitle: 'المعروف بدعاء الشاب المأخوذ بذنبه', audioPath: 'dua/du3a_mashlool.mp3' },
  { id: 12, category: 'dua', title: 'دعاء يستشير', subtitle: 'علمه النبي ﷺ لأمير المؤمنين (ع)', audioPath: 'dua/du3a_ysteshir.mp3' },
  { id: 13, category: 'dua', title: 'دعاء المجير', subtitle: 'يُقرأ في الأيام البيض من شهر رمضان', audioPath: 'dua/du3a_mujir.mp3' },
  { id: 9, category: 'dua', title: 'دعاء العشرات', subtitle: 'يُقرأ صباحاً ومساءً خصوصاً عصر الجمعة', audioPath: 'dua/du3a_3eshrat.mp3' },
  { id: 14, category: 'dua', title: 'دعاء العديلة', subtitle: 'دعاء الاعتقاد والثبات عند الاحتضار', audioPath: 'dua/du3a_el3edile.mp3' },
  { id: 17, category: 'dua', title: 'دعاء القاموس', subtitle: 'المسمى بدعاء السيفي الصغير', audioPath: 'dua/alqamus.mp3' },
  { id: 20, category: 'dua', title: 'دعاء أهل الثغور', subtitle: 'من أدعية الصحيفة السجادية المباركة', audioPath: 'dua/du3a_ehl_elthkur.mp3' },
  { id: 22, category: 'dua', title: 'دعاء أبي حمزة الثمالي', subtitle: 'من الأدعية السحرية المشهورة في شهر رمضان', audioPath: 'dua/du3a_abo_7amzeh.mp3' },
  { id: 24, category: 'dua', title: 'دعاء الافتتاح', subtitle: 'مأثور في ليالي شهر رمضان المبارك', audioPath: 'dua/aftitah.mp3' },
  { id: 25, category: 'dua', title: 'دعاء البهاء', subtitle: 'دعاء السحر المروي عن الإمام الباقر (ع)', audioPath: 'dua/albahha.mp3' },

  // الزيارات الشريفة
  { id: 71, category: 'zyarat', title: 'زيارة عاشوراء', subtitle: 'الزيارة المعروفة للإمام الحسين (عليه السلام)', audioPath: 'zyarat/ashoraa.mp3' },
  { id: 70, category: 'zyarat', title: 'زيارة آل ياسين', subtitle: 'زيارة الإمام المهدي المنتظر (عجل الله فرجه)', audioPath: 'zyarat/alyasin.mp3' },
  { id: 60, category: 'zyarat', title: 'زيارة النبي الأكرم (صلى الله عليه وآله)', subtitle: 'زيارة رسول الله ﷺ من قرب أو بُعد', audioPath: 'zyarat/alnabi.mp3' },
  { id: 72, category: 'zyarat', title: 'زيارة السيدة فاطمة الزهراء (عليها السلام)', subtitle: 'السلام على الصديقة الطاهرة الزهراء (ع)', audioPath: 'zyarat/alzahra.mp3' },
  { id: 61, category: 'zyarat', title: 'زيارة أمير المؤمنين (عليه السلام)', subtitle: 'زيارة الإمام علي بن أبي طالب (ع)', audioPath: 'zyarat/imam_ali.mp3' },
  { id: 62, category: 'zyarat', title: 'زيارة أئمة البقيع (عليهم السلام)', subtitle: 'الحسن المجتبى وزين العابدين والباقر والصادق (ع)', audioPath: 'zyarat/albaqee.mp3' },
  { id: 63, category: 'zyarat', title: 'زيارة الإمام الحسين (عليه السلام)', subtitle: 'زيارة سيد الشهداء أبي عبد الله الحسين (ع)', audioPath: 'zyarat/imam_hussain.mp3' },
  { id: 64, category: 'zyarat', title: 'زيارة أبي الفضل العباس (عليه السلام)', subtitle: 'زيارة قمر بني هاشم العباس بن علي (ع)', audioPath: 'zyarat/alabaas.mp3' },
  { id: 65, category: 'zyarat', title: 'زيارة الإمام موسى الكاظم (عليه السلام)', subtitle: 'زيارة باب الحوائج الإمام الكاظم (ع)', audioPath: 'zyarat/imam_kadhim.mp3' },
  { id: 66, category: 'zyarat', title: 'زيارة الإمام محمد الجواد (عليه السلام)', subtitle: 'زيارة الإمام التقي الجواد (ع)', audioPath: 'zyarat/imam_jauad.mp3' },
  { id: 67, category: 'zyarat', title: 'زيارة الإمام علي الرضا (عليه السلام)', subtitle: 'زيارة ثامن الحجج شمس الشموس (ع)', audioPath: 'zyarat/alrida.mp3' },
  { id: 68, category: 'zyarat', title: 'زيارة الإمام علي الهادي (عليه السلام)', subtitle: 'زيارة الإمام النقي الهادي في سامراء (ع)', audioPath: 'zyarat/imam_alhadi.mp3' },
  { id: 69, category: 'zyarat', title: 'زيارة الإمام الحسن العسكري (عليه السلام)', subtitle: 'زيارة الإمام الزكي العسكري في سامراء (ع)', audioPath: 'zyarat/imam_askri.mp3' },

  // المناجاة الخمس عشرة للإمام زين العابدين (ع)
  { id: 79, category: 'monajat', title: 'مناجاة التائبين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/altaaben.mp3' },
  { id: 80, category: 'monajat', title: 'مناجاة الشاكين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alshakin.mp3' },
  { id: 81, category: 'monajat', title: 'مناجاة الخائفين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alkhaafen.mp3' },
  { id: 82, category: 'monajat', title: 'مناجاة الراجين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alrajen.mp3' },
  { id: 83, category: 'monajat', title: 'مناجاة الراغبين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alragbeen.mp3' },
  { id: 84, category: 'monajat', title: 'مناجاة الشاكرين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alshakrin.mp3' },
  { id: 85, category: 'monajat', title: 'مناجاة المطيعين لله', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almotiain.mp3' },
  { id: 86, category: 'monajat', title: 'مناجاة المريدين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almoridin.mp3' },
  { id: 87, category: 'monajat', title: 'مناجاة المحبين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almohbin.mp3' },
  { id: 88, category: 'monajat', title: 'مناجاة المتوسلين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almtoaslin.mp3' },
  { id: 89, category: 'monajat', title: 'مناجاة المفتقرين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almftqrin.mp3' },
  { id: 90, category: 'monajat', title: 'مناجاة العارفين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alarifin.mp3' },
  { id: 91, category: 'monajat', title: 'مناجاة الذاكرين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/althakrin.mp3' },
  { id: 92, category: 'monajat', title: 'مناجاة المعتصمين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/almoqtasmin.mp3' },
  { id: 93, category: 'monajat', title: 'مناجاة الزاهدين', subtitle: 'من المناجاة الخمس عشرة للإمام السجاد (ع)', audioPath: 'monajat/alzahdin.mp3' },
  { id: 94, category: 'monajat', title: 'المناجاة المنظومة', subtitle: 'مناجاة أمير المؤمنين (ع) المنظومة', audioPath: 'monajat/manzoma.mp3' },

  // أدعية الأيام السبعة (JS Date.getDay(): 0=الأحد .. 6=السبت)
  { id: 1, category: 'days', title: 'دعاء يوم السبت', subtitle: 'دعاء الصباح ليوم السبت', audioPath: 'days/1.mp3', weekday: 6 },
  { id: 2, category: 'days', title: 'دعاء يوم الأحد', subtitle: 'دعاء الصباح ليوم الأحد', audioPath: 'days/2.mp3', weekday: 0 },
  { id: 3, category: 'days', title: 'دعاء يوم الإثنين', subtitle: 'دعاء الصباح ليوم الإثنين', audioPath: 'days/3.mp3', weekday: 1 },
  { id: 4, category: 'days', title: 'دعاء يوم الثلاثاء', subtitle: 'دعاء الصباح ليوم الثلاثاء', audioPath: 'days/4.mp3', weekday: 2 },
  { id: 5, category: 'days', title: 'دعاء يوم الأربعاء', subtitle: 'دعاء الصباح ليوم الأربعاء', audioPath: 'days/5.mp3', weekday: 3 },
  { id: 6, category: 'days', title: 'دعاء يوم الخميس', subtitle: 'دعاء الصباح ليوم الخميس', audioPath: 'days/6.mp3', weekday: 4 },
  { id: 7, category: 'days', title: 'دعاء يوم الجمعة', subtitle: 'دعاء الصباح ليوم الجمعة', audioPath: 'days/7.mp3', weekday: 5 },

  // زيارات الأيام السبعة
  { id: 35, category: 'days_zyarat', title: 'زيارة يوم السبت (النبي الأكرم ﷺ)', subtitle: 'الزيارة المختصة بيوم السبت', audioPath: 'days_zyarat/1.mp3', weekday: 6 },
  { id: 36, category: 'days_zyarat', title: 'زيارة يوم الأحد (أمير المؤمنين والزهراء ع)', subtitle: 'الزيارة المختصة بيوم الأحد', audioPath: 'days_zyarat/2.mp3', weekday: 0 },
  { id: 37, category: 'days_zyarat', title: 'زيارة يوم الإثنين (الحسن والحسين ع)', subtitle: 'الزيارة المختصة بيوم الإثنين', audioPath: 'days_zyarat/3.mp3', weekday: 1 },
  { id: 38, category: 'days_zyarat', title: 'زيارة يوم الثلاثاء (السجاد والباقر والصادق ع)', subtitle: 'الزيارة المختصة بيوم الثلاثاء', audioPath: 'days_zyarat/4.mp3', weekday: 2 },
  { id: 39, category: 'days_zyarat', title: 'زيارة يوم الأربعاء (الكاظم والرضا والجواد والهادي ع)', subtitle: 'الزيارة المختصة بيوم الأربعاء', audioPath: 'days_zyarat/5.mp3', weekday: 3 },
  { id: 40, category: 'days_zyarat', title: 'زيارة يوم الخميس (الإمام الحسن العسكري ع)', subtitle: 'الزيارة المختصة بيوم الخميس', audioPath: 'days_zyarat/6.mp3', weekday: 4 },
  { id: 41, category: 'days_zyarat', title: 'زيارة يوم الجمعة (صاحب الزمان عج)', subtitle: 'الزيارة المختصة بيوم الجمعة', audioPath: 'days_zyarat/7.mp3', weekday: 5 },
];

export const HOLY_SHRINES: HolyShrineInfo[] = [
  {
    id: 'najaf',
    name: 'مرقد أمير المؤمنين (عليه السلام)',
    city: 'النجف الأشرف',
    country: 'العراق',
    lat: 31.9958,
    lng: 44.3144,
  },
  {
    id: 'karbala',
    name: 'العتبتان الحسينية والعباسية المقدستان',
    city: 'كربلاء المقدسة',
    country: 'العراق',
    lat: 32.616,
    lng: 44.0325,
  },
  {
    id: 'kadhimiya',
    name: 'مرقد الإمامين الكاظمين (عليهما السلام)',
    city: 'الكاظمية المقدسة',
    country: 'العراق',
    lat: 33.3799,
    lng: 44.3378,
  },
  {
    id: 'samarra',
    name: 'مرقد الإمامين العسكريين (عليهما السلام)',
    city: 'سامراء المقدسة',
    country: 'العراق',
    lat: 34.1986,
    lng: 43.8736,
  },
  {
    id: 'mashhad',
    name: 'مرقد الإمام علي بن موسى الرضا (عليه السلام)',
    city: 'مشهد المقدسة',
    country: 'إيران',
    lat: 36.288,
    lng: 59.6157,
  },
  {
    id: 'baqi',
    name: 'البقيع الغرقد (أئمة البقيع عليهم السلام)',
    city: 'المدينة المنورة',
    country: 'المملكة العربية السعودية',
    lat: 24.4672,
    lng: 39.6164,
  },
];

export const SHAK_RULINGS: Array<{ title: string; rule: string; source: string }> = [
  {
    title: 'الشك في عدد الركعات أثناء الثنائية أو الثلاثية أو أول ركعتين من الرباعية',
    rule: 'تبطل الصلاة عند الشك في عدد ركعات صلاة الفجر، أو المغرب، أو الركعتين الأوليين من الظهر والعصر والعشاء قبل إتمام السجدتين (على المشهور مع عدم رجوعه إلى الظن المعتبر).',
    source: 'الرسالة العملية (منهاج الصالحين) — باب الشك في الركعات',
  },
  {
    title: 'الشك بين الاثنتين والثلاث بعد إكمال السجدتين (في الرباعية)',
    rule: 'يبني على الثلاث ويأتي بركعة رابعة، ثم يحتاط بعد التسليم بركعة من قيام أو ركعتين من جلوس.',
    source: 'الرسالة العملية — الشكوك الصحيحة التسعة (الصورة الأولى)',
  },
  {
    title: 'الشك بين الثلاث والأربع (في أي موضع من الرباعية)',
    rule: 'يبني على الأربع ويتم صلاته، ثم يأتي بصلاة الاحتياط: ركعة من قيام أو ركعتين من جلوس.',
    source: 'الرسالة العملية — الشكوك الصحيحة التسعة (الصورة الثانية)',
  },
  {
    title: 'الشك بين الاثنتين والأربع بعد إكمال السجدتين (في الرباعية)',
    rule: 'يبني على الأربع ويتم صلاته، ثم يأتي بصلاة الاحتياط ركعتين من قيام.',
    source: 'الرسالة العملية — الشكوك الصحيحة التسعة (الصورة الثالثة)',
  },
  {
    title: 'شك كثير الشك أو الشك بعد التسليم أو بعد تجاوز المحل',
    rule: 'لا يُعتنى بالشك بعد الفراغ من الصلاة، ولا بشك كثير الشك، كما يمضي من شك في جزء بعد الدخول في الجزء المترتب عليه (قاعدة التجاوز).',
    source: 'الرسالة العملية — الشكوك التي لا يُعتنى بها',
  },
];

export function computeInitialBearing(
  fromLat: number,
  fromLng: number,
  toLat: number,
  toLng: number
): number {
  const phi1 = (fromLat * Math.PI) / 180;
  const phi2 = (toLat * Math.PI) / 180;
  const dLambda = ((toLng - fromLng) * Math.PI) / 180;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const theta = (Math.atan2(y, x) * 180) / Math.PI;
  return (theta + 360) % 360;
}

export function getArabicCardinalLabel(deg: number): string {
  const dirs = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return dirs[idx];
}
