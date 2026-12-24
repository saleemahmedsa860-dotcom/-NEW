export async function GET(request: Request): Promise<Response> {
  const segments = new URL(request.url).pathname.split('/').filter(Boolean);
  const ayahKey = decodeURIComponent(segments[segments.length - 1] || '');
  const resourceId = decodeURIComponent(segments[segments.length - 2] || '');

  if (!/^[a-zA-Z0-9._-]+$/.test(resourceId) || !/^\d{1,3}:\d{1,3}$/.test(ayahKey)) {
    return Response.json({ error: 'معرف التفسير أو الآية غير صالح' }, { status: 400 });
  }

  try {
    if (resourceId === 'ar.jalalayn') {
      const upstream = await fetch(`https://api.alquran.cloud/v1/ayah/${ayahKey}/ar.jalalayn`, {
        signal: AbortSignal.timeout(15_000),
      });
      if (!upstream.ok) {
        return Response.json({ error: 'تعذر جلب تفسير الجلالين' }, { status: upstream.status });
      }
      const json = (await upstream.json()) as { data?: { text?: string } };
      return Response.json(
        {
          resourceId,
          ayahKey,
          text: json.data?.text ?? '',
          sourceName: 'تفسير الجلالين — جلال الدين المحلي وجلال الدين السيوطي',
        },
        { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
      );
    }

    const upstream = await fetch(
      `https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(resourceId)}/by_ayah/${encodeURIComponent(ayahKey)}`,
      { signal: AbortSignal.timeout(15_000) }
    );
    if (!upstream.ok) {
      return Response.json({ error: 'تعذر جلب التفسير المطلوب' }, { status: upstream.status });
    }
    const json = (await upstream.json()) as { tafsir?: { text?: string; resource_name?: string } };
    return Response.json(
      {
        resourceId,
        ayahKey,
        text: json.tafsir?.text ?? '',
        sourceName: json.tafsir?.resource_name ?? '',
      },
      { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } }
    );
  } catch (error) {
    console.error('Tafsir fetch error:', error);
    return Response.json({ error: 'فشل الاتصال بمصدر التفسير' }, { status: 502 });
  }
}
