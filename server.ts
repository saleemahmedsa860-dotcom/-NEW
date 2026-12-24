import express from 'express';
import type { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import * as webpush from 'web-push';
import {
  CalculationMethod,
  Coordinates,
  Madhab,
  PrayerTimes,
} from 'adhan';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  ALLOWED_HMOMEN_HOSTS,
  isAllowedAudioHost,
  isPrivateOrLocalHost,
  safeFetchHttps,
} from './server-lib/security.ts';
import { AKHI_SYSTEM_INSTRUCTION, parseAkhiMessages } from './server-lib/akhi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_PROJECT_ID = (() => {
  try {
    const raw = fs.readFileSync(path.join(__dirname, 'firebase-applet-config.json'), 'utf-8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || '';
  } catch {
    return '';
  }
})();

const MAX_HMOMEN_CACHE = 300;
const MAX_PUSH_SUBSCRIBERS = 5000;
const MAX_PUSH_SUBS_PER_USER = 10;

let cachedFullQuranBuffer: Buffer | null = null;

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'al-sakina-api' });
  });

  // Full 114-surah Uthmani Quran JSON with server-side cache & Content-Length for offline download progress
  app.get('/api/quran/full', async (_req: Request, res: Response) => {
    try {
      if (cachedFullQuranBuffer) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', cachedFullQuranBuffer.length);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(cachedFullQuranBuffer);
        return;
      }

      const upstream = await fetch('https://api.alquran.cloud/v1/quran/quran-uthmani');
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر جلب المصحف الشريف من المصدر الرسمي' });
        return;
      }
      const text = await upstream.text();
      cachedFullQuranBuffer = Buffer.from(text, 'utf-8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Length', cachedFullQuranBuffer.length);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(cachedFullQuranBuffer);
    } catch (error) {
      console.error('Quran full fetch error:', error);
      res.status(502).json({ error: 'فشل الاتصال بخادم المصحف الشريف' });
    }
  });

  // Surah with Tajweed color/rule tags
  app.get('/api/quran/tajweed/:surah', async (req: Request, res: Response) => {
    const surah = Number(req.params.surah);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
      res.status(400).json({ error: 'رقم السورة غير صالح' });
      return;
    }
    try {
      const upstream = await fetch(`https://api.alquran.cloud/v1/surah/${surah}/quran-tajweed`);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر جلب نص التجويد' });
        return;
      }
      const data = await upstream.json();
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json(data);
    } catch (error) {
      console.error('Tajweed fetch error:', error);
      res.status(502).json({ error: 'فشل جلب بيانات التجويد' });
    }
  });

  // Tafsir per Ayah (supports quran.com IDs: 14 Ibn Kathir, 15 Tabari, 90 Qurtubi, 91 Sa'di, 16 Muyassar, 94 Baghawi, 93 Wasit, plus ar.jalalayn)
  app.get('/api/tafsir/:resourceId/:ayahKey', async (req: Request, res: Response) => {
    const resourceId = String(req.params.resourceId);
    const ayahKey = String(req.params.ayahKey);
    if (!/^[a-zA-Z0-9._-]+$/.test(resourceId) || !/^\d{1,3}:\d{1,3}$/.test(ayahKey)) {
      res.status(400).json({ error: 'معرف التفسير أو الآية غير صالح' });
      return;
    }

    try {
      if (resourceId === 'ar.jalalayn') {
        const upstream = await fetch(`https://api.alquran.cloud/v1/ayah/${ayahKey}/ar.jalalayn`);
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'تعذر جلب تفسير الجلالين' });
          return;
        }
        const json = (await upstream.json()) as { data?: { text?: string } };
        res.json({
          resourceId,
          ayahKey,
          text: json.data?.text ?? '',
          sourceName: 'تفسير الجلالين — جلال الدين المحلي وجلال الدين السيوطي',
        });
        return;
      }

      const upstream = await fetch(`https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(resourceId)}/by_ayah/${encodeURIComponent(ayahKey)}`);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر جلب التفسير المطلوب' });
        return;
      }
      const json = (await upstream.json()) as { tafsir?: { text?: string; resource_name?: string } };
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({
        resourceId,
        ayahKey,
        text: json.tafsir?.text ?? '',
        sourceName: json.tafsir?.resource_name ?? '',
      });
    } catch (error) {
      console.error('Tafsir fetch error:', error);
      res.status(502).json({ error: 'فشل الاتصال بمصدر التفسير' });
    }
  });

  // Whole-Surah Tafsir for offline download
  app.get('/api/tafsir-surah/:resourceId/:surahNumber', async (req: Request, res: Response) => {
    const resourceId = String(req.params.resourceId);
    const surahNumber = Number(req.params.surahNumber);
    if (!/^[a-zA-Z0-9._-]+$/.test(resourceId) || !Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
      res.status(400).json({ error: 'بيانات غير صالحة' });
      return;
    }

    try {
      if (resourceId === 'ar.jalalayn') {
        const upstream = await fetch(`https://api.alquran.cloud/v1/surah/${surahNumber}/ar.jalalayn`);
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'تعذر تحميل تفسير السورة' });
          return;
        }
        const json = (await upstream.json()) as { data?: { ayahs?: Array<{ numberInSurah: number; text: string }> } };
        const map: Record<string, string> = {};
        for (const a of json.data?.ayahs ?? []) {
          map[`${surahNumber}:${a.numberInSurah}`] = a.text;
        }
        res.json({ resourceId, surahNumber, verses: map });
        return;
      }

      const upstream = await fetch(`https://api.quran.com/api/v4/tafsirs/${encodeURIComponent(resourceId)}/by_chapter/${surahNumber}?per_page=300`);
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر تحميل تفسير السورة' });
        return;
      }
      const json = (await upstream.json()) as { tafsirs?: Array<{ verse_key: string; text: string }> };
      const map: Record<string, string> = {};
      for (const item of json.tafsirs ?? []) {
        map[item.verse_key] = item.text;
      }
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.json({ resourceId, surahNumber, verses: map });
    } catch (error) {
      console.error('Tafsir surah fetch error:', error);
      res.status(502).json({ error: 'فشل تحميل التفسير' });
    }
  });

  // SSRF-safe allowlisted Audio Proxy for offline MP3 downloads & reliable playback
  app.get('/api/audio-proxy', async (req: Request, res: Response) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'الرابط مفقود' });
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'رابط غير صالح' });
      return;
    }

    if (parsed.protocol !== 'https:' || isPrivateOrLocalHost(parsed.hostname) || !isAllowedAudioHost(parsed.hostname)) {
      res.status(403).json({ error: 'المصدر الصوتي غير مدرج ضمن القائمة الموثوقة' });
      return;
    }

    try {
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers['Range'] = String(req.headers.range);
      }

      const upstream = await safeFetchHttps(parsed.toString(), isAllowedAudioHost, { headers }, 30_000);
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'تعذر تحميل الملف الصوتي' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      if (contentType.toLowerCase().includes('text/html')) {
        res.status(502).json({ error: 'المصدر لم يُرجع ملفاً صوتياً صالحاً' });
        return;
      }

      res.status(upstream.status);
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      const acceptRanges = upstream.headers.get('accept-ranges');

      res.setHeader('Content-Type', contentType);
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      res.setHeader('Cache-Control', 'public, max-age=604800');

      if (!upstream.body) {
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
        reader.cancel().catch(() => {});
      });

      while (!clientClosed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      if (!res.writableEnded) res.end();
    } catch (error) {
      const msg = error instanceof Error ? error.message : '';
      if (msg.startsWith('SSRF_')) {
        if (!res.headersSent) {
          res.status(403).json({ error: 'تم حظر إعادة التوجيه إلى مصدر غير موثوق' });
        }
        return;
      }
      console.error('Audio proxy error:', error);
      if (!res.headersSent) {
        res.status(502).json({ error: 'تعذر بث أو تنزيل الملف الصوتي' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // Global Geocoding endpoint for finding any city coordinates accurately
  app.get('/api/geocode', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q || q.length > 100) {
      res.status(400).json({ error: 'استعلام غير صالح' });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&accept-language=ar&limit=8&q=${encodeURIComponent(q)}`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'AlSakinaIslamicApp/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر البحث الجغرافي' });
        return;
      }
      const data = await upstream.json();
      res.json(data);
    } catch (error) {
      console.error('Geocode error:', error);
      res.status(502).json({ error: 'فشل خدمة تحديد المدن' });
    }
  });

  // Reverse geocoding endpoint to resolve city & country from GPS coordinates
  app.get('/api/reverse-geocode', async (req: Request, res: Response) => {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: 'إحداثيات غير صالحة' });
      return;
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ar&lat=${lat}&lon=${lon}`;
      const upstream = await fetch(url, {
        headers: { 'User-Agent': 'AlSakinaIslamicApp/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ error: 'تعذر تحديد اسم المدينة' });
        return;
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
      res.json({ city, country });
    } catch (error) {
      console.error('Reverse geocode error:', error);
      res.status(502).json({ error: 'تعذر تحديد الموقع الجغرافي' });
    }
  });

  // Ja'fari-exclusive Haqibat Al-Mumin (hmomen.com) verified content proxy with server-side cache
  const HMOMEN_ALLOWED_CATEGORIES = new Set([
    'dua',
    'zyarat',
    'taqeebat',
    'days',
    'days_zyarat',
    'monajat',
  ]);
  const hmomenCache = new Map<string, { payload: unknown; cachedAt: number }>();

  app.get('/api/jafari/hmomen/content/:category/:id', async (req: Request, res: Response) => {
    const category = String(req.params.category);
    const id = Number(req.params.id);

    if (!HMOMEN_ALLOWED_CATEGORIES.has(category) || !Number.isInteger(id) || id < 1 || id > 1000) {
      res.status(400).json({ error: 'معرف المحتوى أو التصنيف غير صالح' });
      return;
    }

    const cacheKey = `${category}:${id}`;
    const existing = hmomenCache.get(cacheKey);
    if (existing && Date.now() - existing.cachedAt < 86_400_000) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(existing.payload);
      return;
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
        res.status(upstream.status).json({ error: 'تعذر جلب المحتوى من حقيبة المؤمن' });
        return;
      }

      const html = await upstream.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (!match) {
        res.status(502).json({ error: 'تعذر تحليل بيانات الصفحة من المصدر' });
        return;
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
        res.status(404).json({ error: 'المحتوى المطلوب غير متاح' });
        return;
      }

      const safeAudioPath =
        typeof rawItem.audio === 'string' &&
        /^(dua|zyarat|taqeebat|days|days_zyarat|monajat)\/[a-zA-Z0-9_-]+\.mp3$/.test(rawItem.audio)
          ? rawItem.audio
          : null;

      const payload = {
        id: Number(rawItem.id ?? id),
        category: String(rawItem.type || category),
        title: rawItem.title.trim(),
        text: rawItem.content.trim(),
        audioPath: safeAudioPath,
        sourceUrl: targetUrl,
        sourceAttribution: 'منصة حقيبة المؤمن (hmomen.com) — العتبة العباسية المقدسة',
      };

      const nowMs = Date.now();
      for (const [k, entry] of hmomenCache.entries()) {
        if (nowMs - entry.cachedAt >= 86_400_000) {
          hmomenCache.delete(k);
        }
      }
      while (hmomenCache.size >= MAX_HMOMEN_CACHE) {
        const oldestKey = hmomenCache.keys().next().value;
        if (!oldestKey) break;
        hmomenCache.delete(oldestKey);
      }
      hmomenCache.set(cacheKey, { payload, cachedAt: nowMs });
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.json(payload);
    } catch (error) {
      console.error('Hmomen content fetch error:', error);
      res.status(502).json({ error: 'فشل الاتصال بمنصة حقيبة المؤمن' });
    }
  });

  // Strict allowlisted audio proxy for Haqibat Al-Mumin (hmomen.com/static/app-res/*)
  app.get('/api/jafari/hmomen/audio', async (req: Request, res: Response) => {
    const rawPath = typeof req.query.path === 'string' ? req.query.path.trim() : '';
    if (!/^(dua|zyarat|taqeebat|days|days_zyarat|monajat)\/[a-zA-Z0-9_-]+\.mp3$/.test(rawPath)) {
      res.status(400).json({ error: 'مسار الملف الصوتي غير صالح' });
      return;
    }

    try {
      const upstreamUrl = `https://hmomen.com/static/app-res/${rawPath}`;
      const headers: Record<string, string> = {};
      if (req.headers.range) {
        headers['Range'] = String(req.headers.range);
      }
      const upstream = await safeFetchHttps(upstreamUrl, ALLOWED_HMOMEN_HOSTS, { headers }, 30_000);
      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).json({ error: 'تعذر تحميل التلاوة الصوتية' });
        return;
      }

      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      if (contentType.toLowerCase().includes('text/html')) {
        res.status(502).json({ error: 'المصدر لم يُرجع ملفاً صوتياً صالحاً' });
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', contentType);
      const len = upstream.headers.get('content-length');
      const range = upstream.headers.get('content-range');
      const acceptRanges = upstream.headers.get('accept-ranges');
      if (len) res.setHeader('Content-Length', len);
      if (range) res.setHeader('Content-Range', range);
      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      res.setHeader('Cache-Control', 'public, max-age=604800');

      if (!upstream.body) {
        res.end();
        return;
      }
      const reader = upstream.body.getReader();
      let clientClosed = false;
      req.on('close', () => {
        clientClosed = true;
        reader.cancel().catch(() => {});
      });
      while (!clientClosed) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) res.write(Buffer.from(value));
      }
      if (!res.writableEnded) res.end();
    } catch (error) {
      console.error('Hmomen audio proxy error:', error);
      if (!res.headersSent) {
        res.status(502).json({ error: 'تعذر تشغيل الملف الصوتي' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post('/api/akhi/chat', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'خدمة «أخي» غير مهيأة حالياً لعدم توفر مفتاح الخدمة على الخادم.',
      });
      return;
    }

    const parsed = parseAkhiMessages((req.body as { messages?: unknown })?.messages);
    if (!parsed.contents) {
      res.status(400).json({ error: parsed.error || 'بيانات الرسالة غير صالحة.' });
      return;
    }
    const contents = parsed.contents;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const openStreamWithRetry = async () => {
        const delays = [600, 1400];
        let lastErr: unknown;
        for (let attempt = 0; attempt <= delays.length; attempt++) {
          try {
            return await ai.models.generateContentStream({
              model: 'gemini-4-hydrogen',
              contents,
              config: {
                systemInstruction: AKHI_SYSTEM_INSTRUCTION,
                thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              },
            });
          } catch (err) {
            lastErr = err;
            const msg = err instanceof Error ? err.message : String(err);
            const isTransient = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
            if (!isTransient || attempt === delays.length) {
              throw err;
            }
            await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
          }
        }
        throw lastErr;
      };

      const stream = await openStreamWithRetry();

      let clientClosed = false;
      res.on('close', () => {
        clientClosed = true;
      });

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');

      for await (const chunk of stream) {
        if (clientClosed || res.writableEnded) break;
        const text = chunk.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (error) {
      console.error('Akhi Gemini chat error:', error);
      const rawMsg = error instanceof Error ? error.message : String(error);
      const isBusy = rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('429');
      if (!res.headersSent) {
        res.status(isBusy ? 503 : 502).json({
          error: isBusy
            ? 'الخدمة تشهد ضغطاً مؤقتاً حالياً، يرجى المحاولة بعد لحظات.'
            : 'تعذر الحصول على رد من «أخي» حالياً. حاول مجدداً.',
        });
      } else if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify({ error: 'انقطع الاتصال أثناء توليد الرد. يرجى المحاولة مجدداً.' })}\n\n`);
        res.end();
      }
    }
  });

  // ============================================================================
  // Background Web Push Scheduler for Closed-App Prayer & Adhkar Notifications
  // ============================================================================
  const stripQuotes = (v: string) => v.trim().replace(/^["']|["']$/g, '');
  const rawPub = stripQuotes(process.env.VAPID_PUBLIC_KEY || '');
  const rawPriv = stripQuotes(process.env.VAPID_PRIVATE_KEY || '');
  const rawSubj = stripQuotes(process.env.VAPID_SUBJECT || '');

  const safeSubject =
    rawSubj.startsWith('mailto:') || rawSubj.startsWith('https://')
      ? rawSubj
      : 'mailto:notifications@sakina.app';

  const PUSH_STORE_CANDIDATES = [
    path.join(__dirname, '.sakina-data', 'push-store.json'),
    '/tmp/sakina-push-store.json',
  ];

  interface PersistedPushRecord {
    id: string;
    uid: string;
    subscription: webpush.PushSubscription;
    config: PushScheduleConfig;
    updatedAt: number;
    sentKeys: string[];
  }

  interface PersistedPushStore {
    vapidKeys?: { publicKey: string; privateKey: string };
    subscribers?: PersistedPushRecord[];
  }

  let activePushStorePath: string | null = null;
  let initialPushStore: PersistedPushStore = {};

  for (const candidatePath of PUSH_STORE_CANDIDATES) {
    try {
      fs.mkdirSync(path.dirname(candidatePath), { recursive: true });
      if (fs.existsSync(candidatePath)) {
        const rawStore = fs.readFileSync(candidatePath, 'utf-8');
        const parsed = JSON.parse(rawStore) as PersistedPushStore;
        if (parsed && typeof parsed === 'object') {
          initialPushStore = parsed;
        }
      }
      activePushStorePath = candidatePath;
      break;
    } catch {
      // Try next writable location
    }
  }

  const isValidVapidPair = (pub: string, priv: string): boolean => {
    if (!pub || !priv) return false;
    try {
      return (
        Buffer.from(pub, 'base64url').length === 65 &&
        Buffer.from(priv, 'base64url').length === 32
      );
    } catch {
      return false;
    }
  };

  const storedVapidPub = initialPushStore.vapidKeys?.publicKey || '';
  const storedVapidPriv = initialPushStore.vapidKeys?.privateKey || '';
  const hasValidEnvKeys = isValidVapidPair(rawPub, rawPriv);
  const hasValidStoredKeys = isValidVapidPair(storedVapidPub, storedVapidPriv);

  let vapidKeys = hasValidEnvKeys
    ? { publicKey: rawPub, privateKey: rawPriv }
    : hasValidStoredKeys
      ? { publicKey: storedVapidPub, privateKey: storedVapidPriv }
      : webpush.generateVAPIDKeys();

  try {
    webpush.setVapidDetails(safeSubject, vapidKeys.publicKey, vapidKeys.privateKey);
  } catch (vapidErr) {
    console.warn('Invalid VAPID env configuration, falling back to persisted/generated VAPID keys:', vapidErr);
    vapidKeys = hasValidStoredKeys
      ? { publicKey: storedVapidPub, privateKey: storedVapidPriv }
      : webpush.generateVAPIDKeys();
    webpush.setVapidDetails('mailto:notifications@sakina.app', vapidKeys.publicKey, vapidKeys.privateKey);
  }

  type ServerPrayerKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
  type ServerNotifyMode = 'adhan' | 'notify' | 'vibrate' | 'silent';

  interface PushScheduleConfig {
    city: string;
    latitude: number;
    longitude: number;
    madhhab: 'hanafi' | 'maliki' | 'shafii' | 'hanbali' | 'jafari';
    calcMethod: string;
    prayerOffsets: Partial<Record<ServerPrayerKey, number>>;
    prayerAdhans: Partial<Record<ServerPrayerKey, string>>;
    prayerNotifyModes: Partial<Record<ServerPrayerKey, ServerNotifyMode>>;
    smartPrayerRemindersEnabled: boolean;
    prePrayerReminderMinutes: number;
    morningAdhkarEnabled: boolean;
    eveningAdhkarEnabled: boolean;
    morningAdhkarTime: string;
    eveningAdhkarTime: string;
    tasbihReminderEnabled: boolean;
    tasbihReminderIntervalHours: number;
    ianaTimeZone: string;
  }

  interface StoredPushSubscriber {
    id: string;
    uid: string;
    subscription: webpush.PushSubscription;
    config: PushScheduleConfig;
    updatedAt: number;
    sentKeys: Set<string>;
  }

  const pushSubscribers = new Map<string, StoredPushSubscriber>();
  let persistTimer: ReturnType<typeof setTimeout> | null = null;

  const persistPushStoreNow = () => {
    if (!activePushStorePath) return;
    try {
      const payload: PersistedPushStore = {
        vapidKeys,
        subscribers: Array.from(pushSubscribers.values()).map((rec) => ({
          id: rec.id,
          uid: rec.uid,
          subscription: rec.subscription,
          config: rec.config,
          updatedAt: rec.updatedAt,
          sentKeys: Array.from(rec.sentKeys).slice(-120),
        })),
      };
      fs.writeFileSync(activePushStorePath, JSON.stringify(payload), {
        encoding: 'utf-8',
        mode: 0o600,
      });
    } catch (err) {
      console.warn('Could not persist push store:', err);
    }
  };

  const schedulePersistPushStore = () => {
    if (!activePushStorePath) return;
    if (persistTimer) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      persistPushStoreNow();
    }, 400);
  };

  if (Array.isArray(initialPushStore.subscribers)) {
    for (const item of initialPushStore.subscribers) {
      if (
        item &&
        typeof item.id === 'string' &&
        typeof item.uid === 'string' &&
        item.subscription?.endpoint &&
        item.config
      ) {
        pushSubscribers.set(item.id, {
          id: item.id,
          uid: item.uid,
          subscription: item.subscription,
          config: {
            ...item.config,
            tasbihReminderEnabled: item.config.tasbihReminderEnabled !== false,
            tasbihReminderIntervalHours:
              typeof item.config.tasbihReminderIntervalHours === 'number' &&
              Number.isFinite(item.config.tasbihReminderIntervalHours)
                ? Math.max(1, Math.min(24, Math.round(item.config.tasbihReminderIntervalHours)))
                : 3,
          },
          updatedAt: Number(item.updatedAt) || Date.now(),
          sentKeys: new Set(Array.isArray(item.sentKeys) ? item.sentKeys.slice(-120) : []),
        });
      }
    }
  }
  if (!hasValidStoredKeys) {
    persistPushStoreNow();
  }

  let cachedCerts: Record<string, string> = {};
  let certsExpiresAt = 0;

  async function getFirebasePublicCerts(): Promise<Record<string, string>> {
    if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
      return cachedCerts;
    }
    const res = await fetch(
      'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
      { signal: AbortSignal.timeout(10_000) }
    );
    if (!res.ok) {
      throw new Error('Failed to fetch Firebase public certificates');
    }
    const cacheControl = res.headers.get('cache-control') || '';
    const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
    const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
    cachedCerts = (await res.json()) as Record<string, string>;
    certsExpiresAt = Date.now() + Math.max(60, maxAgeSec) * 1000;
    return cachedCerts;
  }

  async function verifyFirebaseBearerToken(req: Request): Promise<string | null> {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3 || !FIREBASE_PROJECT_ID) return null;

    try {
      const headerJson = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
        alg?: string;
        kid?: string;
      };
      const payloadJson = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
        aud?: string;
        iss?: string;
        sub?: string;
        exp?: number;
        iat?: number;
        email_verified?: boolean;
      };

      if (headerJson.alg !== 'RS256' || !headerJson.kid) return null;
      const nowSec = Math.floor(Date.now() / 1000);
      if (
        payloadJson.aud !== FIREBASE_PROJECT_ID ||
        payloadJson.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
        typeof payloadJson.sub !== 'string' ||
        payloadJson.sub.length === 0 ||
        payloadJson.email_verified !== true ||
        typeof payloadJson.exp !== 'number' ||
        payloadJson.exp <= nowSec ||
        (typeof payloadJson.iat === 'number' && payloadJson.iat > nowSec + 300)
      ) {
        return null;
      }

      const certs = await getFirebasePublicCerts();
      const certPem = certs[headerJson.kid];
      if (!certPem) return null;

      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const signature = Buffer.from(parts[2], 'base64url');
      if (!verifier.verify(certPem, signature)) return null;

      return payloadJson.sub;
    } catch {
      return null;
    }
  }

  function isSafePushEndpoint(rawUrl: string): boolean {
    if (!rawUrl || rawUrl.length > 2048) return false;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      return false;
    }
    if (parsed.protocol !== 'https:') return false;
    return !isPrivateOrLocalHost(parsed.hostname);
  }

  function sanitizePushConfig(raw: unknown): PushScheduleConfig | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const lat = Number(obj.latitude);
    const lon = Number(obj.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      return null;
    }
    const validMadhhabs = new Set(['hanafi', 'maliki', 'shafii', 'hanbali', 'jafari']);
    const madhhab = validMadhhabs.has(String(obj.madhhab))
      ? (String(obj.madhhab) as PushScheduleConfig['madhhab'])
      : 'shafii';
    const validKeys: ServerPrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
    const validModes = new Set<ServerNotifyMode>(['adhan', 'notify', 'vibrate', 'silent']);

    const cleanOffsets: Partial<Record<ServerPrayerKey, number>> = {};
    const rawOffsets = (obj.prayerOffsets && typeof obj.prayerOffsets === 'object'
      ? obj.prayerOffsets
      : {}) as Record<string, unknown>;
    for (const k of validKeys) {
      const v = Number(rawOffsets[k]);
      if (Number.isFinite(v)) {
        cleanOffsets[k] = Math.max(-60, Math.min(60, Math.round(v)));
      }
    }

    const cleanAdhans: Partial<Record<ServerPrayerKey, string>> = {};
    const rawAdhans = (obj.prayerAdhans && typeof obj.prayerAdhans === 'object'
      ? obj.prayerAdhans
      : {}) as Record<string, unknown>;
    for (const k of validKeys) {
      if (typeof rawAdhans[k] === 'string' && rawAdhans[k].trim()) {
        cleanAdhans[k] = rawAdhans[k].trim().slice(0, 64);
      }
    }

    const cleanModes: Partial<Record<ServerPrayerKey, ServerNotifyMode>> = {};
    const rawModes = (obj.prayerNotifyModes && typeof obj.prayerNotifyModes === 'object'
      ? obj.prayerNotifyModes
      : {}) as Record<string, unknown>;
    for (const k of validKeys) {
      const m = String(rawModes[k]) as ServerNotifyMode;
      if (validModes.has(m)) {
        cleanModes[k] = m;
      }
    }

    const cleanTime = (v: unknown, fb: string) =>
      typeof v === 'string' && /^[0-2][0-9]:[0-5][0-9]$/.test(v) ? v : fb;

    const tzCandidate = typeof obj.ianaTimeZone === 'string' ? obj.ianaTimeZone.trim().slice(0, 80) : 'UTC';
    let safeTz = 'UTC';
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tzCandidate }).format(new Date());
      safeTz = tzCandidate;
    } catch {
      safeTz = 'UTC';
    }

    const preMin = Number(obj.prePrayerReminderMinutes);
    const tasbihHours = Number(obj.tasbihReminderIntervalHours);

    return {
      city: typeof obj.city === 'string' && obj.city.trim() ? obj.city.trim().slice(0, 100) : 'مكة المكرمة',
      latitude: lat,
      longitude: lon,
      madhhab,
      calcMethod: typeof obj.calcMethod === 'string' ? obj.calcMethod.slice(0, 40) : 'UmmAlQura',
      prayerOffsets: cleanOffsets,
      prayerAdhans: cleanAdhans,
      prayerNotifyModes: cleanModes,
      smartPrayerRemindersEnabled: obj.smartPrayerRemindersEnabled !== false,
      prePrayerReminderMinutes: Number.isFinite(preMin) ? Math.max(0, Math.min(60, Math.round(preMin))) : 10,
      morningAdhkarEnabled: Boolean(obj.morningAdhkarEnabled),
      eveningAdhkarEnabled: Boolean(obj.eveningAdhkarEnabled),
      morningAdhkarTime: cleanTime(obj.morningAdhkarTime, '06:30'),
      eveningAdhkarTime: cleanTime(obj.eveningAdhkarTime, '17:00'),
      tasbihReminderEnabled: obj.tasbihReminderEnabled !== false,
      tasbihReminderIntervalHours: Number.isFinite(tasbihHours)
        ? Math.max(1, Math.min(24, Math.round(tasbihHours)))
        : 3,
      ianaTimeZone: safeTz,
    };
  }

  function buildServerCalculationParams(methodId: string, madhhab: PushScheduleConfig['madhhab']) {
    let params;
    switch (methodId) {
      case 'UmmAlQura':
        params = CalculationMethod.UmmAlQura();
        break;
      case 'Egyptian':
        params = CalculationMethod.Egyptian();
        break;
      case 'Karachi':
        params = CalculationMethod.Karachi();
        break;
      case 'NorthAmerica':
        params = CalculationMethod.NorthAmerica();
        break;
      case 'Tehran':
        params = CalculationMethod.Tehran();
        break;
      case 'Jafari':
        params = CalculationMethod.Tehran();
        params.fajrAngle = 16;
        params.ishaAngle = 14;
        params.maghribAngle = 4;
        break;
      case 'Kuwait':
        params = CalculationMethod.Kuwait();
        break;
      case 'Qatar':
        params = CalculationMethod.Qatar();
        break;
      case 'Dubai':
        params = CalculationMethod.Dubai();
        break;
      case 'MuslimWorldLeague':
      default:
        params = CalculationMethod.MuslimWorldLeague();
        break;
    }
    params.madhab = madhhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
    if (madhhab === 'jafari' && methodId !== 'Jafari' && methodId !== 'Tehran') {
      params.maghribAngle = 4;
    }
    return params;
  }

  const SERVER_PRAYER_LABELS: Record<ServerPrayerKey, string> = {
    fajr: 'الفجر',
    sunrise: 'الشروق',
    dhuhr: 'الظهر',
    asr: 'العصر',
    maghrib: 'المغرب',
    isha: 'العشاء',
  };

  function getLocalDateParts(date: Date, timeZone: string): { dayKey: string; hhmm: string } {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(date);
      const map: Record<string, string> = {};
      for (const p of parts) map[p.type] = p.value;
      const hour = map.hour === '24' ? '00' : map.hour;
      return {
        dayKey: `${map.year}-${map.month}-${map.day}`,
        hhmm: `${hour}:${map.minute}`,
      };
    } catch {
      return {
        dayKey: date.toISOString().slice(0, 10),
        hhmm: date.toISOString().slice(11, 16),
      };
    }
  }

  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ publicKey: vapidKeys.publicKey });
  });

  app.post('/api/push/subscribe', async (req: Request, res: Response) => {
    const uid = await verifyFirebaseBearerToken(req);
    if (!uid) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول لتفعيل إشعارات الخلفية.' });
      return;
    }

    const body = req.body as {
      subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
      config?: unknown;
    };

    const sub = body?.subscription;
    if (
      !sub ||
      typeof sub.endpoint !== 'string' ||
      !isSafePushEndpoint(sub.endpoint) ||
      !sub.keys ||
      typeof sub.keys.p256dh !== 'string' ||
      typeof sub.keys.auth !== 'string' ||
      sub.keys.p256dh.length < 16 ||
      sub.keys.p256dh.length > 512 ||
      sub.keys.auth.length < 8 ||
      sub.keys.auth.length > 256
    ) {
      res.status(400).json({ error: 'بيانات اشتراك الإشعارات غير صالحة.' });
      return;
    }

    const cleanConfig = sanitizePushConfig(body?.config);
    if (!cleanConfig) {
      res.status(400).json({ error: 'إعدادات المواقيت أو الموقع غير صالحة.' });
      return;
    }

    const endpointHash = crypto.createHash('sha256').update(sub.endpoint).digest('hex').slice(0, 24);
    const recordId = `${uid}::${endpointHash}`;
    const existing = pushSubscribers.get(recordId);

    if (!existing) {
      const userSubs = Array.from(pushSubscribers.values())
        .filter((s) => s.uid === uid)
        .sort((a, b) => a.updatedAt - b.updatedAt);

      if (userSubs.length >= MAX_PUSH_SUBS_PER_USER) {
        const toEvict = userSubs.slice(0, userSubs.length - MAX_PUSH_SUBS_PER_USER + 1);
        for (const item of toEvict) {
          pushSubscribers.delete(item.id);
        }
      }

      if (pushSubscribers.size >= MAX_PUSH_SUBSCRIBERS) {
        res.status(503).json({ error: 'بلغت خدمة الإشعارات السعة القصوى حالياً.' });
        return;
      }
    }

    pushSubscribers.set(recordId, {
      id: recordId,
      uid,
      subscription: {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
        },
      },
      config: cleanConfig,
      updatedAt: Date.now(),
      sentKeys: existing?.sentKeys ?? new Set<string>(),
    });
    schedulePersistPushStore();

    res.json({
      ok: true,
      activeDevicesForUser: Array.from(pushSubscribers.values()).filter((s) => s.uid === uid).length,
    });
  });

  app.delete('/api/push/subscribe', async (req: Request, res: Response) => {
    const uid = await verifyFirebaseBearerToken(req);
    if (!uid) {
      res.status(401).json({ error: 'غير مصرح.' });
      return;
    }

    const endpoint = typeof (req.body as { endpoint?: unknown })?.endpoint === 'string'
      ? (req.body as { endpoint: string }).endpoint
      : '';

    let removed = 0;
    for (const [key, rec] of pushSubscribers.entries()) {
      if (rec.uid !== uid) continue;
      if (!endpoint || rec.subscription.endpoint === endpoint) {
        pushSubscribers.delete(key);
        removed++;
      }
    }
    if (removed > 0) {
      schedulePersistPushStore();
    }
    res.json({ ok: true, removed });
  });

  app.post('/api/push/test', async (req: Request, res: Response) => {
    const uid = await verifyFirebaseBearerToken(req);
    if (!uid) {
      res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً.' });
      return;
    }

    const userSubs = Array.from(pushSubscribers.values()).filter((s) => s.uid === uid);
    if (userSubs.length === 0) {
      res.status(404).json({ error: 'لم يتم تفعيل اشتراك الإشعارات على هذا الجهاز بعد.' });
      return;
    }

    const requestedKind = (req.body as { kind?: unknown } | undefined)?.kind;
    const testKind =
      requestedKind === 'adhkar' || requestedKind === 'tasbih' ? requestedKind : 'prayer';

    let delivered = 0;
    let storeChanged = false;
    for (const rec of userSubs) {
      const payload =
        testKind === 'adhkar'
          ? {
              title: 'تذكير أذكار الصباح والمساء',
              body: `حافظ على وردك اليومي من الأذكار في ${rec.config.city} — اضغط لفتح قسم الأذكار.`,
              tag: `sakina-test-adhkar-${Date.now()}`,
              kind: 'adhkar',
              url: '/?section=adhkar',
            }
          : testKind === 'tasbih'
            ? {
                title: 'إشعار التسبيح والذكر',
                body: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ — اضغط لفتح المسبحة.',
                tag: `sakina-test-tasbih-${Date.now()}`,
                kind: 'tasbih',
                url: '/?section=tasbih',
              }
            : {
                title: 'تطبيق السكينة — إشعار الأذان مفعّل',
                body: `سيصلك تنبيه الأذان ومواقيت الصلاة في ${rec.config.city} حتى عند إغلاق التطبيق.`,
                tag: `sakina-test-${Date.now()}`,
                kind: 'prayer',
                prayerKey: 'dhuhr',
                adhanId: rec.config.prayerAdhans.dhuhr || 'makkah',
                url: '/?playPrayer=dhuhr&autoPlay=1',
              };

      try {
        await webpush.sendNotification(rec.subscription, JSON.stringify(payload));
        delivered++;
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          pushSubscribers.delete(rec.id);
          storeChanged = true;
        }
      }
    }
    if (storeChanged) {
      schedulePersistPushStore();
    }

    if (delivered === 0) {
      res.status(502).json({ error: 'تعذر إرسال الإشعار التجريبي؛ أعد تفعيل الإشعارات على الجهاز.' });
      return;
    }
    res.json({ ok: true, delivered });
  });

  const SERVER_TASBIH_PHRASES = [
    'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
    'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ حَمْداً كَثِيراً طَيِّباً مُبَارَكاً فِيهِ',
    'لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ',
    'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ',
    'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَظِيمِ',
  ];

  // Server-side 30s prayer, adhkar & tasbih push dispatcher
  setInterval(async () => {
    if (pushSubscribers.size === 0) return;
    const now = new Date();
    const nowMs = now.getTime();
    const keys: ServerPrayerKey[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
    let storeMutated = false;

    for (const rec of pushSubscribers.values()) {
      try {
        const cfg = rec.config;
        const { dayKey, hhmm } = getLocalDateParts(now, cfg.ianaTimeZone);
        const [hourNum, minNum] = hhmm.split(':').map(Number);
        const coords = new Coordinates(cfg.latitude, cfg.longitude);
        const params = buildServerCalculationParams(cfg.calcMethod, cfg.madhhab);
        const pt = new PrayerTimes(coords, now, params);

        const rawTimes: Record<ServerPrayerKey, Date> = {
          fajr: new Date(pt.fajr.getTime() + (cfg.prayerOffsets.fajr ?? 0) * 60_000),
          sunrise: new Date(pt.sunrise.getTime() + (cfg.prayerOffsets.sunrise ?? 0) * 60_000),
          dhuhr: new Date(pt.dhuhr.getTime() + (cfg.prayerOffsets.dhuhr ?? 0) * 60_000),
          asr: new Date(pt.asr.getTime() + (cfg.prayerOffsets.asr ?? 0) * 60_000),
          maghrib: new Date(pt.maghrib.getTime() + (cfg.prayerOffsets.maghrib ?? 0) * 60_000),
          isha: new Date(pt.isha.getTime() + (cfg.prayerOffsets.isha ?? 0) * 60_000),
        };

        const dispatch = async (dedupeKey: string, payload: Record<string, unknown>) => {
          if (rec.sentKeys.has(dedupeKey)) return;
          rec.sentKeys.add(dedupeKey);
          storeMutated = true;
          if (rec.sentKeys.size > 120) {
            const oldest = rec.sentKeys.values().next().value;
            if (oldest) rec.sentKeys.delete(oldest);
          }
          try {
            await webpush.sendNotification(rec.subscription, JSON.stringify(payload));
          } catch (err) {
            const statusCode = (err as { statusCode?: number })?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              pushSubscribers.delete(rec.id);
              storeMutated = true;
            }
          }
        };

        if (cfg.smartPrayerRemindersEnabled) {
          for (const key of keys) {
            const mode = cfg.prayerNotifyModes[key] ?? (key === 'sunrise' ? 'notify' : 'adhan');
            if (mode === 'silent') continue;
            const label = SERVER_PRAYER_LABELS[key];
            const prayerMs = rawTimes[key].getTime();

            if (cfg.prePrayerReminderMinutes > 0 && key !== 'sunrise') {
              const preMs = prayerMs - cfg.prePrayerReminderMinutes * 60_000;
              const deltaPre = nowMs - preMs;
              if (deltaPre >= 0 && deltaPre <= 65_000) {
                await dispatch(`${dayKey}:pre:${key}`, {
                  title: `تذكير ذكي: اقترب وقت صلاة ${label}`,
                  body: `متبقي ${cfg.prePrayerReminderMinutes} دقائق على أذان ${label} في ${cfg.city}`,
                  tag: `pre-prayer-${key}`,
                  kind: 'pre_prayer',
                  prayerKey: key,
                  url: '/?section=prayer',
                });
              }
            }

            const deltaAt = nowMs - prayerMs;
            if (deltaAt >= 0 && deltaAt <= 65_000) {
              const adhanId = cfg.prayerAdhans[key] || (cfg.madhhab === 'jafari' ? 'karbala' : 'makkah');
              await dispatch(`${dayKey}:at:${key}`, {
                title: key === 'sunrise' ? 'حان وقت الشروق' : `حان الآن وقت صلاة ${label}`,
                body:
                  key === 'sunrise'
                    ? `${cfg.city} — تطبيق السكينة`
                    : `${cfg.city} — اضغط لسماع الأذان`,
                tag: `prayer-${key}`,
                kind: 'prayer',
                prayerKey: key,
                adhanId,
                url: key !== 'sunrise' && mode === 'adhan' ? `/?playPrayer=${key}&autoPlay=1` : '/?section=prayer',
              });
            }
          }
        }

        if (cfg.morningAdhkarEnabled && hhmm === cfg.morningAdhkarTime) {
          await dispatch(`${dayKey}:adhkar:morning`, {
            title: 'تذكير أذكار الصباح',
            body: `حافظ على وردك من أذكار الصباح في ${cfg.city}`,
            tag: 'adhkar-morning',
            kind: 'adhkar',
            url: '/?section=adhkar',
          });
        }
        if (cfg.eveningAdhkarEnabled && hhmm === cfg.eveningAdhkarTime) {
          await dispatch(`${dayKey}:adhkar:evening`, {
            title: 'تذكير أذكار المساء',
            body: 'حان موعد أذكار المساء — بارك الله في يومك',
            tag: 'adhkar-evening',
            kind: 'adhkar',
            url: '/?section=adhkar',
          });
        }
        if (
          cfg.tasbihReminderEnabled &&
          Number.isFinite(hourNum) &&
          Number.isFinite(minNum) &&
          minNum === 0 &&
          hourNum >= 7 &&
          hourNum <= 23 &&
          (hourNum - 7) % Math.max(1, cfg.tasbihReminderIntervalHours) === 0
        ) {
          const phrase = SERVER_TASBIH_PHRASES[hourNum % SERVER_TASBIH_PHRASES.length];
          await dispatch(`${dayKey}:tasbih:${hourNum}`, {
            title: 'تذكير التسبيح والذكر',
            body: phrase,
            tag: 'tasbih-reminder',
            kind: 'tasbih',
            url: '/?section=tasbih',
          });
        }
      } catch {
        // Keep loop resilient across individual subscriber calculation issues
      }
    }

    if (storeMutated) {
      schedulePersistPushStore();
    }
  }, 30_000);

  const httpServer = http.createServer(app);

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: Request, res: Response) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Sakina server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
