export async function GET(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const lat = Number(reqUrl.searchParams.get('lat'));
  const lon = Number(reqUrl.searchParams.get('lon'));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return Response.json({ error: 'إحداثيات غير صالحة' }, { status: 400 });
  }
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&lat=${lat}&lon=${lon}`;
    const upstream = await fetch(url, {
      headers: { 'User-Agent': 'AlSakinaIslamicApp/1.0' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      return Response.json({ error: 'تعذر تحديد اسم المدينة' }, { status: upstream.status });
    }
    const data = (await upstream.json()) as {
      address?: {
        city?: string;
        town?: string;
        village?: string;
        state?: string;
        country?: string;
      };
    };
    const addr = data.address ?? {};
    const city = addr.city || addr.town || addr.village || addr.state || 'موقعي الحالي';
    const country = addr.country || '';
    return Response.json(
      { city, country },
      { headers: { 'Cache-Control': 'public, s-maxage=3600' } }
    );
  } catch (error) {
    console.error('Reverse geocode error:', error);
    return Response.json({ error: 'تعذر تحديد الموقع الجغرافي' }, { status: 502 });
  }
}
