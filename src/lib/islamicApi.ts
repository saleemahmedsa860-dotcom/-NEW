export interface TafsirAyahResponse {
  text: string;
  sourceName: string;
}

export interface GeocodeResultItem {
  display_name: string;
  lat: string;
  lon: string;
}

export function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get('content-type') || '';
  return ct.includes('application/json') || ct.includes('+json');
}

export async function fetchTafsirAyah(
  editionId: string,
  ayahKey: string
): Promise<TafsirAyahResponse> {
  // 1. Try local/Express backend first
  try {
    const res = await fetch(`/api/tafsir/${encodeURIComponent(editionId)}/${encodeURIComponent(ayahKey)}`);
    if (res.ok && isJsonResponse(res)) {
      const json = (await res.json()) as { text?: string; sourceName?: string; error?: string };
      const text = (json.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text) {
        return { text, sourceName: json.sourceName || '' };
      }
    }
  } catch {
    // Fall through to direct CORS upstream on static hosting
  }

  // 2. Direct CORS-enabled upstream fallback (e.g. static Vercel deployment)
  if (editionId === 'ar.jalalayn') {
    const direct = await fetch(
      `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ayahKey)}/ar.jalalayn`
    );
    if (!direct.ok) throw new Error('تعذر جلب تفسير الجلالين');
    const json = (await direct.json()) as { data?: { text?: string } };
    const text = (json.data?.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) throw new Error('لا يتوفر نص لهذا الموضع');
    return { text, sourceName: 'تفسير الجلالين — جلال الدين المحلي وجلال الدين السيوطي' };
  }

  const direct = await fetch(
    `https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(editionId)}/by_ayah/${encodeURIComponent(ayahKey)}`
  );
  if (!direct.ok) throw new Error('تعذر جلب التفسير المطلوب');
  const json = (await direct.json()) as { tafsir?: { text?: string; resource_name?: string } };
  const text = (json.tafsir?.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('لا يتوفر نص لهذا الموضع');
  return { text, sourceName: json.tafsir?.resource_name || '' };
}

export async function fetchTafsirSurah(
  editionId: string,
  surahNumber: number
): Promise<Record<string, string>> {
  // 1. Try local/Express backend first
  try {
    const res = await fetch(`/api/tafsir-surah/${encodeURIComponent(editionId)}/${surahNumber}`);
    if (res.ok && isJsonResponse(res)) {
      const json = (await res.json()) as { verses?: Record<string, string> };
      if (json.verses && Object.keys(json.verses).length > 0) {
        return json.verses;
      }
    }
  } catch {
    // Fall through to direct CORS upstream
  }

  // 2. Direct CORS-enabled upstream fallback
  if (editionId === 'ar.jalalayn') {
    const direct = await fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/ar.jalalayn`);
    if (!direct.ok) throw new Error('تعذر تحميل تفسير السورة');
    const json = (await direct.json()) as {
      data?: { ayahs?: Array<{ numberInSurah: number; text: string }> };
    };
    const map: Record<string, string> = {};
    for (const a of json.data?.ayahs ?? []) {
      map[`${surahNumber}:${a.numberInSurah}`] = a.text;
    }
    return map;
  }

  const direct = await fetch(
    `https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(editionId)}/by_chapter/${surahNumber}?per_page=300`
  );
  if (!direct.ok) throw new Error('تعذر تحميل تفسير السورة');
  const json = (await direct.json()) as { tafsirs?: Array<{ verse_key: string; text: string }> };
  const map: Record<string, string> = {};
  for (const item of json.tafsirs ?? []) {
    map[item.verse_key] = item.text;
  }
  return map;
}

export async function geocodeCity(queryText: string): Promise<GeocodeResultItem[]> {
  const q = queryText.trim();
  if (!q) return [];
  try {
    const res = await fetch(`/api/geocode?q=${encodeURIComponent(q)}`);
    if (res.ok && isJsonResponse(res)) {
      return (await res.json()) as GeocodeResultItem[];
    }
  } catch {
    // Fallback to direct Nominatim
  }

  const direct = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&accept-language=ar&limit=8&q=${encodeURIComponent(q)}`
  );
  if (!direct.ok) throw new Error('تعذر البحث الجغرافي');
  return (await direct.json()) as GeocodeResultItem[];
}

export async function reverseGeocodeCoords(
  lat: number,
  lon: number
): Promise<{ city: string; country: string }> {
  try {
    const res = await fetch(`/api/reverse-geocode?lat=${lat}&lon=${lon}`);
    if (res.ok && isJsonResponse(res)) {
      const json = (await res.json()) as { city?: string; country?: string };
      if (json.city) {
        return { city: json.city, country: json.country || '' };
      }
    }
  } catch {
    // Fallback to direct Nominatim
  }

  const direct = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&lat=${lat}&lon=${lon}`
  );
  if (!direct.ok) throw new Error('تعذر تحديد اسم المدينة');
  const data = (await direct.json()) as {
    address?: {
      city?: string;
      town?: string;
      village?: string;
      state?: string;
      country?: string;
    };
  };
  const addr = data.address ?? {};
  return {
    city: addr.city || addr.town || addr.village || addr.state || 'موقعي الحالي (GPS)',
    country: addr.country || '',
  };
}
