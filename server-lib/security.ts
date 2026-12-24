import net from 'node:net';

export const ALLOWED_AUDIO_HOSTS = new Set([
  'cdn.mp3quran.net',
  'server8.mp3quran.net',
  'server11.mp3quran.net',
  'server12.mp3quran.net',
  'cdn.islamic.network',
  'cdn.aladhan.com',
  'www.islamcan.com',
  'everyayah.com',
  'alazkar.today',
  'archive.org',
  'quraniq.net',
]);

export function isAllowedAudioHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ALLOWED_AUDIO_HOSTS.has(lower)) return true;
  // Verified Internet Archive CDN mirror storage nodes redirected from https://archive.org/download/*
  return /^(ia|dn)\d+\.(us|ca)\.archive\.org$/.test(lower);
}

export const ALLOWED_HMOMEN_HOSTS = new Set(['hmomen.com', 'www.hmomen.com']);

export function isPrivateOrLocalHost(rawHost: string): boolean {
  const host = rawHost.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return true;
  }
  const normalizedIp = host.startsWith('::ffff:') ? host.slice(7) : host;
  const ipVersion = net.isIP(normalizedIp);
  if (ipVersion === 4) {
    const octets = normalizedIp.split('.').map(Number);
    if (
      octets[0] === 127 ||
      octets[0] === 10 ||
      octets[0] === 0 ||
      (octets[0] === 169 && octets[1] === 254) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    ) {
      return true;
    }
  } else if (ipVersion === 6 || net.isIP(host) === 6) {
    const lower = host.toLowerCase();
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80')
    ) {
      return true;
    }
  }
  return false;
}

export async function safeFetchHttps(
  initialUrl: string,
  allowedHosts: Set<string> | ((host: string) => boolean),
  init: RequestInit = {},
  timeoutMs = 15_000
): Promise<Response> {
  let currentUrl = new URL(initialUrl);
  const maxRedirects = 3;
  const hostAllowed = (host: string) =>
    typeof allowedHosts === 'function' ? allowedHosts(host) : allowedHosts.has(host);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    if (
      currentUrl.protocol !== 'https:' ||
      isPrivateOrLocalHost(currentUrl.hostname) ||
      !hostAllowed(currentUrl.hostname)
    ) {
      throw new Error('SSRF_BLOCKED');
    }

    const res = await fetch(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get('location');
      if (!location || hop === maxRedirects) {
        throw new Error('SSRF_REDIRECT_LIMIT');
      }
      currentUrl = new URL(location, currentUrl);
      continue;
    }

    return res;
  }

  throw new Error('SSRF_REDIRECT_LIMIT');
}
