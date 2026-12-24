import type { CalcMethodId } from '../types/islamic';

export interface CityPreset {
  country: string;
  city: string;
  latitude: number;
  longitude: number;
  recommendedMethod: CalcMethodId;
}

export const CITIES_PRESETS: CityPreset[] = [
  { country: 'المملكة العربية السعودية', city: 'مكة المكرمة', latitude: 21.4225, longitude: 39.8262, recommendedMethod: 'UmmAlQura' },
  { country: 'المملكة العربية السعودية', city: 'المدينة المنورة', latitude: 24.4672, longitude: 39.6111, recommendedMethod: 'UmmAlQura' },
  { country: 'المملكة العربية السعودية', city: 'الرياض', latitude: 24.7136, longitude: 46.6753, recommendedMethod: 'UmmAlQura' },
  { country: 'المملكة العربية السعودية', city: 'جدة', latitude: 21.4858, longitude: 39.1925, recommendedMethod: 'UmmAlQura' },
  { country: 'العراق', city: 'بغداد', latitude: 33.3152, longitude: 44.3661, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'العراق', city: 'النجف الأشرف', latitude: 32.0000, longitude: 44.3360, recommendedMethod: 'Jafari' },
  { country: 'العراق', city: 'كربلاء المقدسة', latitude: 32.6160, longitude: 44.0249, recommendedMethod: 'Jafari' },
  { country: 'العراق', city: 'البصرة', latitude: 30.5085, longitude: 47.7804, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'مصر', city: 'القاهرة', latitude: 30.0444, longitude: 31.2357, recommendedMethod: 'Egyptian' },
  { country: 'مصر', city: 'الإسكندرية', latitude: 31.2001, longitude: 29.9187, recommendedMethod: 'Egyptian' },
  { country: 'فلسطين', city: 'القدس الشريف', latitude: 31.7683, longitude: 35.2137, recommendedMethod: 'Egyptian' },
  { country: 'الأردن', city: 'عمّان', latitude: 31.9454, longitude: 35.9284, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'سوريا', city: 'دمشق', latitude: 33.5138, longitude: 36.2765, recommendedMethod: 'Egyptian' },
  { country: 'لبنان', city: 'بيروت', latitude: 33.8938, longitude: 35.5018, recommendedMethod: 'Egyptian' },
  { country: 'الإمارات العربية المتحدة', city: 'دبي', latitude: 25.2048, longitude: 55.2708, recommendedMethod: 'Dubai' },
  { country: 'الإمارات العربية المتحدة', city: 'أبوظبي', latitude: 24.4539, longitude: 54.3773, recommendedMethod: 'Dubai' },
  { country: 'الكويت', city: 'مدينة الكويت', latitude: 29.3759, longitude: 47.9774, recommendedMethod: 'Kuwait' },
  { country: 'قطر', city: 'الدوحة', latitude: 25.2854, longitude: 51.5310, recommendedMethod: 'Qatar' },
  { country: 'البحرين', city: 'المنامة', latitude: 26.2285, longitude: 50.5860, recommendedMethod: 'UmmAlQura' },
  { country: 'عُمان', city: 'مسقط', latitude: 23.5880, longitude: 58.3829, recommendedMethod: 'UmmAlQura' },
  { country: 'اليمن', city: 'صنعاء', latitude: 15.3694, longitude: 44.1910, recommendedMethod: 'UmmAlQura' },
  { country: 'المغرب', city: 'الرباط', latitude: 34.0209, longitude: -6.8416, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'الجزائر', city: 'الجزائر', latitude: 36.7538, longitude: 3.0588, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'تونس', city: 'تونس', latitude: 36.8065, longitude: 10.1815, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'السودان', city: 'الخرطوم', latitude: 15.5007, longitude: 32.5599, recommendedMethod: 'Egyptian' },
  { country: 'تركيا', city: 'إسطنبول', latitude: 41.0082, longitude: 28.9784, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'ماليزيا', city: 'كوالالمبور', latitude: 3.1390, longitude: 101.6869, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'إندونيسيا', city: 'جاكرتا', latitude: -6.2088, longitude: 106.8456, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'المملكة المتحدة', city: 'لندن', latitude: 51.5074, longitude: -0.1278, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'فرنسا', city: 'باريس', latitude: 48.8566, longitude: 2.3522, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'ألمانيا', city: 'برلين', latitude: 52.5200, longitude: 13.4050, recommendedMethod: 'MuslimWorldLeague' },
  { country: 'الولايات المتحدة', city: 'نيويورك', latitude: 40.7128, longitude: -74.0060, recommendedMethod: 'NorthAmerica' },
  { country: 'كندا', city: 'تورونتو', latitude: 43.6532, longitude: -79.3832, recommendedMethod: 'NorthAmerica' },
];
