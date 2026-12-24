import { isAllowedAudioHost, isPrivateOrLocalHost, safeFetchHttps } from './security';

export async function getAudioProxyResponse(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const rawUrl = reqUrl.searchParams.get('url') || '';
  if (!rawUrl) {
    return Response.json({ error: 'الرابط مفقود' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return Response.json({ error: 'رابط غير صالح' }, { status: 400 });
  }

  if (
    parsed.protocol !== 'https:' ||
    isPrivateOrLocalHost(parsed.hostname) ||
    !isAllowedAudioHost(parsed.hostname)
  ) {
    return Response.json(
      { error: 'المصدر الصوتي غير مدرج ضمن القائمة الموثوقة' },
      { status: 403 }
    );
  }

  try {
    const headers: Record<string, string> = {};
    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      headers['Range'] = rangeHeader;
    }

    const upstream = await safeFetchHttps(
      parsed.toString(),
      isAllowedAudioHost,
      { headers },
      30_000
    );
    if (!upstream.ok && upstream.status !== 206) {
      return Response.json({ error: 'تعذر تحميل الملف الصوتي' }, { status: upstream.status });
    }

    const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
    if (contentType.toLowerCase().includes('text/html')) {
      return Response.json(
        { error: 'المصدر لم يُرجع ملفاً صوتياً صالحاً' },
        { status: 502 }
      );
    }

    const outHeaders = new Headers({
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=604800',
    });
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    if (contentLength) outHeaders.set('Content-Length', contentLength);
    if (contentRange) outHeaders.set('Content-Range', contentRange);
    if (acceptRanges) outHeaders.set('Accept-Ranges', acceptRanges);

    return new Response(upstream.body, {
      status: upstream.status,
      headers: outHeaders,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.startsWith('SSRF_')) {
      return Response.json(
        { error: 'تم حظر إعادة التوجيه إلى مصدر غير موثوق' },
        { status: 403 }
      );
    }
    console.error('Audio proxy error:', error);
    return Response.json({ error: 'تعذر بث أو تنزيل الملف الصوتي' }, { status: 502 });
  }
}
