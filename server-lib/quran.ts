const QURAN_SOURCE_URL = 'https://api.alquran.cloud/v1/quran/quran-uthmani';

export async function getFullQuranResponse(): Promise<Response> {
  try {
    const upstream = await fetch(QURAN_SOURCE_URL, {
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      return Response.json(
        { error: 'تعذر جلب المصحف الشريف من المصدر الرسمي' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const body = await upstream.arrayBuffer();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
        'Content-Length': String(body.byteLength),
        'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });
  } catch (error) {
    console.error('Quran full fetch error:', error);
    return Response.json(
      { error: 'فشل الاتصال بخادم المصحف الشريف' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
