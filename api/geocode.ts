export async function GET(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const q = (reqUrl.searchParams.get('q') || '').trim();
  if (!q || q.length > 100) {
    return Response.json({ error: 'استعلام غير صالح' }, { status: 400 });
  }
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&accept-language=ar&limit=8&q=${encodeURIComponent(q)}`;
    const upstream = await fetch(url, {
      headers: { 'User-Agent': 'AlSakinaIslamicApp/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      return Response.json({ error: 'تعذر البحث الجغرافي' }, { status: upstream.status });
    }
    const data = await upstream.json();
    return Response.json(data, {
      headers: { 'Cache-Control': 'public, s-maxage=3600' },
    });
  } catch (error) {
    console.error('Geocode error:', error);
    return Response.json({ error: 'فشل خدمة تحديد المدن' }, { status: 502 });
  }
}
