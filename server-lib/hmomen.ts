import { ALLOWED_HMOMEN_HOSTS, safeFetchHttps } from './security';

export const HMOMEN_ALLOWED_CATEGORIES = new Set([
  'dua',
  'zyarat',
  'taqeebat',
  'days',
  'days_zyarat',
  'monajat',
]);

export const HMOMEN_AUDIO_PATH_REGEX =
  /^(dua|zyarat|taqeebat|days|days_zyarat|monajat)\/[a-zA-Z0-9_-]+\.mp3$/;

export async function getHmomenContentResponse(category: string, idParam: string): Promise<Response> {
  const id = Number(idParam);
  if (!HMOMEN_ALLOWED_CATEGORIES.has(category) || !Number.isInteger(id) || id < 1 || id > 1000) {
    return Response.json({ error: 'معرف المحتوى أو التصنيف غير صالح' }, { status: 400 });
  }

  try {
    const targetUrl = `https://hmomen.com/content/${encodeURIComponent(category)}/${id}`;
    const upstream = await safeFetchHttps(
      targetUrl,
      ALLOWED_HMOMEN_HOSTS,
      { headers: { 'User-Agent': 'AlSakinaIslamicApp/1.0' } },
      15_000
    );

    if (!upstream.ok) {
      return Response.json(
        { error: 'تعذر جلب المحتوى من حقيبة المؤمن' },
        { status: upstream.status }
      );
    }

    const html = await upstream.text();
    const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
    if (!match) {
      return Response.json({ error: 'تعذر تحليل بيانات الصفحة من المصدر' }, { status: 502 });
    }

    const nextData = JSON.parse(match[1]) as {
      props?: {
        pageProps?: {
          dua?: {
            content?: {
              id?: number;
              title?: string;
              content?: string;
              type?: string;
              audio?: string | null;
            };
          };
        };
      };
    };

    const rawItem = nextData.props?.pageProps?.dua?.content;
    if (!rawItem || typeof rawItem.title !== 'string' || typeof rawItem.content !== 'string') {
      return Response.json({ error: 'المحتوى المطلوب غير متاح' }, { status: 404 });
    }

    const safeAudioPath =
      typeof rawItem.audio === 'string' && HMOMEN_AUDIO_PATH_REGEX.test(rawItem.audio)
        ? rawItem.audio
        : null;

    return Response.json(
      {
        id: Number(rawItem.id ?? id),
        category: String(rawItem.type || category),
        title: rawItem.title.trim(),
        text: rawItem.content.trim(),
        audioPath: safeAudioPath,
        sourceUrl: targetUrl,
        sourceAttribution: 'منصة حقيبة المؤمن (hmomen.com) — العتبة العباسية المقدسة',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
        },
      }
    );
  } catch (error) {
    console.error('Hmomen content fetch error:', error);
    return Response.json({ error: 'فشل الاتصال بمنصة حقيبة المؤمن' }, { status: 502 });
  }
}

export async function getHmomenAudioResponse(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const rawPath = (reqUrl.searchParams.get('path') || '').trim();
  if (!HMOMEN_AUDIO_PATH_REGEX.test(rawPath)) {
    return Response.json({ error: 'مسار الملف الصوتي غير صالح' }, { status: 400 });
  }

  try {
    const upstreamUrl = `https://hmomen.com/static/app-res/${rawPath}`;
    const headers: Record<string, string> = {};
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      headers['Range'] = rangeHeader;
    }

    const upstream = await safeFetchHttps(upstreamUrl, ALLOWED_HMOMEN_HOSTS, { headers }, 30_000);
    if (!upstream.ok && upstream.status !== 206) {
      return Response.json({ error: 'تعذر تحميل التلاوة الصوتية' }, { status: upstream.status });
    }

    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    if (contentType.toLowerCase().includes('text/html')) {
      return Response.json({ error: 'المصدر لم يُرجع ملفاً صوتياً صالحاً' }, { status: 502 });
    }

    const outHeaders = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=604800',
    });
    const len = upstream.headers.get('content-length');
    const range = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (len) outHeaders.set('Content-Length', len);
    if (range) outHeaders.set('Content-Range', range);
    if (acceptRanges) outHeaders.set('Accept-Ranges', acceptRanges);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (error) {
    console.error('Hmomen audio proxy error:', error);
    return Response.json({ error: 'تعذر تشغيل الملف الصوتي' }, { status: 502 });
  }
}
