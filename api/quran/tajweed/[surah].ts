export async function GET(request: Request): Promise<Response> {
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  const surah = Number(segments[segments.length - 1]);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    return Response.json({ error: 'رقم السورة غير صالح' }, { status: 400 });
  }
  try {
    const upstream = await fetch(`https://api.alquran.cloud/v1/surah/${surah}/quran-tajweed`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok) {
      return Response.json({ error: 'تعذر جلب نص التجويد' }, { status: upstream.status });
    }
    const data = await upstream.json();
    return Response.json(data, {
      headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' },
    });
  } catch (error) {
    console.error('Tajweed fetch error:', error);
    return Response.json({ error: 'فشل جلب بيانات التجويد' }, { status: 502 });
  }
}
