import {
  isCapacitorAndroid,
  queryNativeVibratorSupport,
  triggerNativeCapacitorVibration,
} from './nativeBridge';
import { getOfflineAudioBlob, saveOfflineAudioBlob } from './offlineDb';

export async function downloadAudioWithProgress(
  key: string,
  url: string,
  meta: {
    category: 'reciter' | 'adhan';
    title: string;
    reciterId?: string;
    surahNumber?: number;
  },
  onProgress: (percent: number, loadedBytes: number, totalBytes: number) => void,
  signal?: AbortSignal
): Promise<void> {
  const proxyUrl = `/api/audio-proxy?url=${encodeURIComponent(url)}`;
  let response = await fetch(proxyUrl, { signal });
  const proxyCt = response.headers.get('content-type') || '';
  if (!response.ok || proxyCt.includes('text/html')) {
    // Fallback to direct CORS upstream on static deployments (e.g. Vercel)
    response = await fetch(url, { signal });
  }
  const finalCt = response.headers.get('content-type') || '';
  if (!response.ok || finalCt.includes('text/html')) {
    throw new Error(`فشل تنزيل الصوت (${response.status})`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;

  if (!response.body) {
    const blob = await response.blob();
    await saveOfflineAudioBlob({
      key,
      ...meta,
      sizeBytes: blob.size,
      downloadedAt: Date.now(),
      blob,
    });
    onProgress(100, blob.size, blob.size);
    return;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      const pct = totalBytes > 0 ? Math.min(99, Math.round((loadedBytes / totalBytes) * 100)) : 50;
      onProgress(pct, loadedBytes, totalBytes);
    }
  }

  const blob = new Blob(chunks as BlobPart[], { type: finalCt || 'audio/mpeg' });
  await saveOfflineAudioBlob({
    key,
    ...meta,
    sizeBytes: blob.size,
    downloadedAt: Date.now(),
    blob,
  });
  onProgress(100, blob.size, blob.size);
}

export async function resolvePlayableAudioUrl(
  offlineKey: string,
  remoteUrl: string
): Promise<{ src: string; fallbackSrc?: string; isOffline: boolean; revoke?: () => void }> {
  const cached = await getOfflineAudioBlob(offlineKey);
  if (cached?.blob) {
    const objectUrl = URL.createObjectURL(cached.blob);
    return {
      src: objectUrl,
      isOffline: true,
      revoke: () => URL.revokeObjectURL(objectUrl),
    };
  }
  return {
    src: `/api/audio-proxy?url=${encodeURIComponent(remoteUrl)}`,
    fallbackSrc: remoteUrl,
    isOffline: false,
  };
}

export function updateMediaSession(
  title: string,
  artist: string,
  album: string,
  handlers: {
    onPlay?: () => void;
    onPause?: () => void;
    onNext?: () => void;
    onPrev?: () => void;
  }
) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      album,
      artwork: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      ],
    });
    navigator.mediaSession.setActionHandler('play', handlers.onPlay ?? null);
    navigator.mediaSession.setActionHandler('pause', handlers.onPause ?? null);
    navigator.mediaSession.setActionHandler('nexttrack', handlers.onNext ?? null);
    navigator.mediaSession.setActionHandler('previoustrack', handlers.onPrev ?? null);
  } catch {
    // Some browsers throw on unsupported actions
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

export function unlockAudioEngine(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
  } catch {
    // Ignore unlock failures on restricted browsers
  }
}

let iosTapticLabelEl: HTMLLabelElement | null = null;
let iosTapticInputEl: HTMLInputElement | null = null;

function isAppleMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isIosTapticCapable(): boolean {
  if (typeof navigator === 'undefined' || !isAppleMobileDevice()) return false;
  const ua = navigator.userAgent || '';
  const match = ua.match(/OS (\d+)[_.](\d+)/);
  if (!match) return true;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return major > 17 || (major === 17 && minor >= 4);
}

function triggerIosTapticSwitch(): boolean {
  if (typeof document === 'undefined' || !document.body || !isIosTapticCapable()) {
    return false;
  }
  try {
    if (!iosTapticLabelEl || !iosTapticInputEl || !document.body.contains(iosTapticLabelEl)) {
      const id = 'sakina-ios-taptic-switch';
      const label = document.createElement('label');
      label.setAttribute('for', id);
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText =
        'position:fixed;top:0;left:-9999px;width:1px;height:1px;opacity:0.001;pointer-events:none;overflow:hidden;margin:0;padding:0;';

      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.tabIndex = -1;
      input.setAttribute('aria-hidden', 'true');
      input.setAttribute('switch', '');

      label.appendChild(input);
      document.body.appendChild(label);
      iosTapticLabelEl = label;
      iosTapticInputEl = input;
    }
    iosTapticLabelEl.click();
    return true;
  } catch {
    return false;
  }
}

export type HapticIntensity = 'off' | 'light' | 'medium' | 'strong';

export const HAPTIC_INTENSITY_KEY = 'sakina_haptic_intensity_v1';

export const HAPTIC_INTENSITY_OPTIONS: ReadonlyArray<{
  id: HapticIntensity;
  label: string;
  multiplier: number;
  amplitude: number;
}> = [
  { id: 'off', label: 'إيقاف', multiplier: 0, amplitude: 0 },
  { id: 'light', label: 'خفيف', multiplier: 0.52, amplitude: 95 },
  { id: 'medium', label: 'متوسط', multiplier: 1, amplitude: 175 },
  { id: 'strong', label: 'قوي', multiplier: 1.65, amplitude: 255 },
];

export interface HapticSupportStatus {
  supported: boolean;
  source: 'android' | 'browser' | 'ios' | 'none';
  isIframeBlocked: boolean;
  message: string;
}

let cachedNativeHasVibrator: boolean | null = null;

function isInsideCrossOriginFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function loadHapticIntensity(legacyEnabled = true): HapticIntensity {
  if (typeof window === 'undefined') return legacyEnabled ? 'medium' : 'off';
  try {
    const raw = localStorage.getItem(HAPTIC_INTENSITY_KEY);
    if (raw === 'off' || raw === 'light' || raw === 'medium' || raw === 'strong') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return legacyEnabled ? 'medium' : 'off';
}

export function saveHapticIntensity(intensity: HapticIntensity): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HAPTIC_INTENSITY_KEY, intensity);
  } catch {
    // ignore storage errors
  }
}

function getIntensityConfig(intensity: HapticIntensity) {
  return (
    HAPTIC_INTENSITY_OPTIONS.find((opt) => opt.id === intensity) ?? HAPTIC_INTENSITY_OPTIONS[2]
  );
}

export function getHapticSupportStatus(): HapticSupportStatus {
  if (typeof window === 'undefined') {
    return {
      supported: false,
      source: 'none',
      isIframeBlocked: false,
      message: 'الاهتزاز غير مدعوم في هذه البيئة.',
    };
  }

  const win = window as unknown as {
    SakinaAndroid?: {
      hasVibrator?: () => boolean;
      vibratePattern?: (durationsJson: string) => void;
      vibrateWithIntensity?: (durationsJson: string, amplitude: number) => boolean;
    };
    Capacitor?: {
      Plugins?: {
        Haptics?: {
          vibrate?: (opts?: { duration?: number }) => Promise<void> | void;
          impact?: (opts?: { style?: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void> | void;
        };
      };
    };
  };

  if (typeof win.SakinaAndroid?.hasVibrator === 'function') {
    try {
      const hasHw = Boolean(win.SakinaAndroid.hasVibrator());
      cachedNativeHasVibrator = hasHw;
      if (!hasHw) {
        return {
          supported: false,
          source: 'none',
          isIframeBlocked: false,
          message: 'هذا الجهاز لا يحتوي على محرك اهتزاز.',
        };
      }
      return {
        supported: true,
        source: 'android',
        isIframeBlocked: false,
        message: 'اهتزاز Android الأصلي جاهز',
      };
    } catch {
      // fall through
    }
  }

  if (isCapacitorAndroid()) {
    if (cachedNativeHasVibrator === false) {
      return {
        supported: false,
        source: 'none',
        isIframeBlocked: false,
        message: 'هذا الجهاز لا يحتوي على محرك اهتزاز.',
      };
    }
    return {
      supported: true,
      source: 'android',
      isIframeBlocked: false,
      message: 'اهتزاز Android الأصلي جاهز',
    };
  }

  if (
    typeof win.SakinaAndroid?.vibrateWithIntensity === 'function' ||
    typeof win.SakinaAndroid?.vibratePattern === 'function'
  ) {
    return {
      supported: true,
      source: 'android',
      isIframeBlocked: false,
      message: 'اهتزاز Android الأصلي جاهز',
    };
  }

  const inFrame = isInsideCrossOriginFrame();
  if (inFrame) {
    return {
      supported: false,
      source: 'none',
      isIframeBlocked: true,
      message: 'المتصفح يمنع الاهتزاز داخل نافذة المعاينة؛ افتح التطبيق مباشرة أو ثبّته على هاتفك.',
    };
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    return {
      supported: true,
      source: 'browser',
      isIframeBlocked: false,
      message: 'اهتزاز المتصفح مدعوم على هذا الجهاز',
    };
  }

  if (isIosTapticCapable()) {
    return {
      supported: true,
      source: 'ios',
      isIframeBlocked: false,
      message: 'اهتزاز لمسي (iOS) — يتطلب تفعيل "لمس النظام" في الإعدادات.',
    };
  }

  return {
    supported: false,
    source: 'none',
    isIframeBlocked: false,
    message: 'هذا الجهاز أو المتصفح لا يدعم الاهتزاز.',
  };
}

export async function resolveHapticSupportStatus(): Promise<HapticSupportStatus> {
  const nativeSupported = await queryNativeVibratorSupport();
  if (typeof nativeSupported === 'boolean') {
    cachedNativeHasVibrator = nativeSupported;
  }
  return getHapticSupportStatus();
}

function normalizeHapticPattern(
  pattern: number | number[],
  intensity: HapticIntensity
): number | number[] {
  const cfg = getIntensityConfig(intensity);
  const scalePulse = (ms: number) => Math.max(15, Math.min(900, Math.round(ms * cfg.multiplier)));
  const scalePause = (ms: number) => Math.max(25, Math.min(900, Math.round(ms)));

  if (typeof pattern === 'number') {
    return scalePulse(pattern);
  }
  if (!Array.isArray(pattern) || pattern.length === 0) {
    return scalePulse(42);
  }
  return pattern.map((ms, index) => {
    const clean = Math.round(Number(ms) || 0);
    return index % 2 === 0 ? scalePulse(clean || 42) : scalePause(clean || 45);
  });
}

export function triggerHapticFeedback(
  pattern: number | number[],
  enabled = true,
  intensityOverride?: HapticIntensity
): boolean {
  if (!enabled || typeof window === 'undefined') return false;

  const intensity = intensityOverride ?? loadHapticIntensity(enabled);
  if (intensity === 'off') return false;

  const support = getHapticSupportStatus();
  if (!support.supported) return false;

  const cfg = getIntensityConfig(intensity);
  const normalized = normalizeHapticPattern(pattern, intensity);
  const arr = Array.isArray(normalized) ? normalized : [normalized];
  let triggered = false;

  try {
    const win = window as unknown as {
      SakinaAndroid?: {
        hasVibrator?: () => boolean;
        vibratePattern?: (durationsJson: string) => void;
        vibrateWithIntensity?: (durationsJson: string, amplitude: number) => boolean;
      };
      Capacitor?: {
        Plugins?: {
          Haptics?: {
            vibrate?: (opts?: { duration?: number }) => Promise<void> | void;
            impact?: (opts?: { style?: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void> | void;
          };
        };
      };
    };

    if (typeof win.SakinaAndroid?.vibrateWithIntensity === 'function') {
      triggered = Boolean(
        win.SakinaAndroid.vibrateWithIntensity(JSON.stringify(arr), cfg.amplitude)
      );
      if (triggered) return true;
    } else if (typeof win.SakinaAndroid?.vibratePattern === 'function') {
      win.SakinaAndroid.vibratePattern(JSON.stringify(arr));
      return true;
    }

    if (isCapacitorAndroid()) {
      if (triggerNativeCapacitorVibration(arr, cfg.amplitude)) {
        return true;
      }
    }

    const capHaptics = win.Capacitor?.Plugins?.Haptics;
    if (capHaptics) {
      if (arr.length > 1 && capHaptics.vibrate) {
        void capHaptics.vibrate({ duration: Math.min(300, arr[0] ?? 70) });
        triggered = true;
      } else if (capHaptics.impact) {
        const style =
          intensity === 'strong' ? 'HEAVY' : intensity === 'light' ? 'LIGHT' : 'MEDIUM';
        void capHaptics.impact({ style });
        triggered = true;
      } else if (capHaptics.vibrate) {
        void capHaptics.vibrate({ duration: arr[0] ?? 40 });
        triggered = true;
      }
    }
  } catch {
    // Ignore native bridge error
  }

  if (!triggered && support.source === 'browser') {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        triggered = Boolean(navigator.vibrate(normalized));
      }
    } catch {
      // Ignore browser vibrate error
    }
  }

  if (!triggered && support.source === 'ios') {
    triggered = triggerIosTapticSwitch();
  }

  return triggered;
}

export function getHapticDiagnosticHint(): string {
  const support = getHapticSupportStatus();
  if (!support.supported) return support.message;
  if (support.source === 'ios') {
    return 'تأكد من تفعيل "لمس النظام (System Haptics)" في إعدادات الآيفون ← الأصوات والحس اللمسي.';
  }
  if (support.source === 'android') {
    return 'تأكد من تفعيل الاهتزاز باللمس في إعدادات الهاتف وإيقاف وضع توفير الطاقة.';
  }
  return 'تأكد من تفعيل الاهتزاز باللمس في إعدادات الهاتف وإيقاف وضع توفير الطاقة.';
}

export function playSoftTasbihTone(isMilestone = false) {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isMilestone ? 659.25 : 520, now);
    osc.frequency.exponentialRampToValueAtTime(isMilestone ? 880 : 380, now + (isMilestone ? 0.16 : 0.05));
    gain.gain.setValueAtTime(isMilestone ? 0.11 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isMilestone ? 0.2 : 0.06));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isMilestone ? 0.21 : 0.07));
  } catch {
    // Ignore audio context errors when autoplay blocked
  }
}

export function playSoftReminderChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const notes = [523.25, 659.25, 783.99];
    const start = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t0 = start + idx * 0.11;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.25);
    });
  } catch {
    // Ignore audio context errors when autoplay blocked
  }
}

type AudioStopHandler = () => void;

const audioChannelHandlers = new Map<string, AudioStopHandler>();
const activeAudioElements = new Set<HTMLAudioElement>();

export function destroyAudioElement(audio: HTMLAudioElement | null | undefined): void {
  if (!audio) return;
  activeAudioElements.delete(audio);
  // Detach listeners BEFORE resetting src so clearing src never triggers fallback onerror playback
  audio.onended = null;
  audio.onerror = null;
  audio.ontimeupdate = null;
  audio.onloadedmetadata = null;
  audio.oncanplay = null;
  try {
    audio.pause();
  } catch {
    // Ignore pause errors
  }
  try {
    audio.removeAttribute('src');
    audio.load();
  } catch {
    // Ignore unload errors
  }
}

export function stopAllAudioExcept(keepChannel?: string): void {
  for (const [channel, stopFn] of Array.from(audioChannelHandlers.entries())) {
    if (keepChannel && channel === keepChannel) continue;
    try {
      stopFn();
    } catch {
      // Ignore channel stop errors
    }
  }
  for (const audio of Array.from(activeAudioElements)) {
    const channel = audio.dataset?.sakinaChannel;
    if (keepChannel && channel === keepChannel) continue;
    destroyAudioElement(audio);
  }
}

export function registerAudioChannel(channel: string, stopFn: AudioStopHandler): () => void {
  audioChannelHandlers.set(channel, stopFn);
  return () => {
    if (audioChannelHandlers.get(channel) === stopFn) {
      audioChannelHandlers.delete(channel);
    }
  };
}

export function createManagedAudio(channel: string, src?: string): HTMLAudioElement {
  stopAllAudioExcept(channel);
  const audio = src ? new Audio(src) : new Audio();
  audio.dataset.sakinaChannel = channel;
  activeAudioElements.add(audio);
  return audio;
}

