export async function GET(request: Request): Promise<Response> {
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  const surahNumber = Number(segments[segments.length - 1]);
  const resourceId = decodeURIComponent(segments[segments.length - 2] || '');

  if (
    !/^[a-zA-Z0-9._-]+$/.test(resourceId) ||
    !Number.isInteger(surahNumber) ||
    surahNumber < 1 ||
    surahNumber > 114
  ) {
    return Response.json({ error: 'بيانات غير صالحة' }, { status: 400 });
  }

  try {
    if (resourceId === 'ar.jalalayn') {
      const upstream = await fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/ar.jalalayn`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!upstream.ok) {
        return Response.json({ error: 'تعذر تحميل تفسير السورة' }, { status: upstream.status });
      }
      const json = (await upstream.json()) as {
        data?: { ayahs?: Array<{ numberInSurah: number; text: string }> };
      };
      const map: Record<string, string> = {};
      for (const a of json.data?.ayahs ?? []) {
        map[`${surahNumber}:${a.numberInSurah}`] = a.text;
      }
      return Response.json(
        { resourceId, surahNumber, verses: map },
        { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
      );
    }

    const upstream = await fetch(
      `https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(resourceId)}/by_chapter/${surahNumber}?per_page=300`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (!upstream.ok) {
      return Response.json({ error: 'تعذر تحميل تفسير السورة' }, { status: upstream.status });
    }
    const json = (await upstream.json()) as { tafsirs?: Array<{ verse_key: string; text: string }> };
    const map: Record<string, string> = {};
    for (const item of json.tafsirs ?? []) {
      map[item.verse_key] = item.text;
    }
    return Response.json(
      { resourceId, surahNumber, verses: map },
      { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
    );
  } catch (error) {
    console.error('Tafsir surah fetch error:', error);
    return Response.json({ error: 'فشل تحميل التفسير' }, { status: 502 });
  }
}
