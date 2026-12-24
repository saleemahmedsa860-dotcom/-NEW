import { useEffect, useState } from 'react';
import { registerPlugin } from '@capacitor/core';
import { registerSW } from 'virtual:pwa-register';
import { isCapacitorAndroid } from './nativeBridge';

interface SakinaUpdaterCheckResult {
  status: 'update-available' | 'up-to-date' | 'private-or-missing' | 'error';
  hasUpdate?: boolean;
  currentBuild?: number;
  remoteBuild?: number;
  remoteVersion?: string;
  bundleUrl?: string;
  notes?: string;
  code?: number;
  message?: string;
}

interface SakinaUpdaterApplyResult {
  applied: boolean;
  version?: string;
  buildNumber?: number;
  error?: string;
}

interface SakinaUpdaterVersionResult {
  version: string;
  buildNumber: number;
  isUsingOtaBundle: boolean;
  manifestUrl: string;
}

interface SakinaUpdaterCapacitorPlugin {
  getCurrentVersion(): Promise<SakinaUpdaterVersionResult>;
  confirmBootSuccess(): Promise<{ confirmed: boolean }>;
  checkForUpdate(options?: { manifestUrl?: string }): Promise<SakinaUpdaterCheckResult>;
  downloadAndApplyUpdate(options: {
    bundleUrl: string;
    version: string;
    buildNumber: number;
  }): Promise<SakinaUpdaterApplyResult>;
  resetToBundled(): Promise<{ reset: boolean }>;
}

const SakinaUpdater = registerPlugin<SakinaUpdaterCapacitorPlugin>('SakinaUpdater');

export interface PendingOtaUpdate {
  version: string;
  buildNumber: number;
  bundleUrl: string;
  notes?: string;
}

type UpdateListener = () => void;

const listeners = new Set<UpdateListener>();
let initialized = false;
let needRefreshState = false;
let isApplyingState = false;
let updateErrorState: string | null = null;
let pendingOtaUpdate: PendingOtaUpdate | null = null;
let swRegistration: ServiceWorkerRegistration | undefined;
let triggerUpdateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
let lastUpdateCheckAt = 0;

const SILENT_NATIVE_CHECK_COOLDOWN_MS = 5 * 60 * 1000;

function emitUpdate() {
  listeners.forEach((cb) => cb());
}

function notifyListeners(next: boolean) {
  needRefreshState = next;
  if (!next) {
    updateErrorState = null;
  }
  emitUpdate();
}

async function runNativeSilentCheck(force = false): Promise<void> {
  if (!isCapacitorAndroid()) return;
  const now = Date.now();
  if (!force && now - lastUpdateCheckAt < SILENT_NATIVE_CHECK_COOLDOWN_MS) return;
  lastUpdateCheckAt = now;

  try {
    const res = await SakinaUpdater.checkForUpdate();
    if (
      res.status === 'update-available' &&
      res.hasUpdate &&
      res.bundleUrl &&
      typeof res.remoteBuild === 'number' &&
      res.remoteBuild > 0
    ) {
      pendingOtaUpdate = {
        version: res.remoteVersion || `1.0.${res.remoteBuild}`,
        buildNumber: res.remoteBuild,
        bundleUrl: res.bundleUrl,
        notes: res.notes,
      };
      updateErrorState = null;
      notifyListeners(true);
    }
  } catch {
    // Offline or transient network error — keep silent
  }
}

export function initAppUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if (isCapacitorAndroid()) {
    // Tell native crash-safe rollback guard that the active bundle booted cleanly
    SakinaUpdater.confirmBootSuccess().catch(() => {
      // ignore
    });

    // Check shortly after launch, periodically, and when returning online / foreground
    window.setTimeout(() => void runNativeSilentCheck(true), 2500);
    window.setInterval(() => void runNativeSilentCheck(true), 30 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void runNativeSilentCheck(false);
      }
    });
    window.addEventListener('online', () => {
      void runNativeSilentCheck(true);
    });
    return;
  }

  let refreshing = false;
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing || !needRefreshState) return;
      refreshing = true;
      window.location.reload();
    });
  }

  triggerUpdateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      notifyListeners(true);
    },
    onRegisteredSW(_swUrl, registration) {
      swRegistration = registration;
      if (!registration) return;

      const safeUpdateCheck = (force = false) => {
        const now = Date.now();
        if (!force && now - lastUpdateCheckAt < 45_000) return;
        lastUpdateCheckAt = now;
        registration.update().catch(() => {
          // Offline or transient network error
        });
      };

      // Check shortly after launch, periodically, and whenever the user reopens the mobile PWA
      safeUpdateCheck(true);
      window.setInterval(() => safeUpdateCheck(true), 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          safeUpdateCheck(false);
        }
      });
      window.addEventListener('online', () => safeUpdateCheck(true));
    },
  });
}

export async function applyAppUpdate(): Promise<void> {
  if (typeof window === 'undefined' || isApplyingState) return;

  if (isCapacitorAndroid()) {
    isApplyingState = true;
    updateErrorState = null;
    emitUpdate();

    try {
      let target = pendingOtaUpdate;
      if (!target) {
        const check = await SakinaUpdater.checkForUpdate();
        if (
          check.status === 'update-available' &&
          check.hasUpdate &&
          check.bundleUrl &&
          typeof check.remoteBuild === 'number'
        ) {
          target = {
            version: check.remoteVersion || `1.0.${check.remoteBuild}`,
            buildNumber: check.remoteBuild,
            bundleUrl: check.bundleUrl,
            notes: check.notes,
          };
          pendingOtaUpdate = target;
        } else {
          isApplyingState = false;
          updateErrorState = 'لا يوجد تحديث جاهز للتطبيق حالياً.';
          emitUpdate();
          return;
        }
      }

      const result = await SakinaUpdater.downloadAndApplyUpdate({
        bundleUrl: target.bundleUrl,
        version: target.version,
        buildNumber: target.buildNumber,
      });

      if (!result.applied) {
        isApplyingState = false;
        updateErrorState = result.error || 'تعذر تحميل التحديث حالياً. حاول مرة أخرى.';
        emitUpdate();
        return;
      }

      // Native side swaps Bridge.setServerBasePath() and reloads the WebView automatically
      pendingOtaUpdate = null;
      needRefreshState = false;
      updateErrorState = null;
      emitUpdate();
    } catch {
      isApplyingState = false;
      updateErrorState = 'تعذر تطبيق التحديث. تأكد من اتصالك بالإنترنت.';
      emitUpdate();
    }
    return;
  }

  try {
    if (triggerUpdateSW) {
      await triggerUpdateSW(true);
    } else if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
  } catch {
    // Fallback to clean reload below
  }
  window.setTimeout(() => {
    window.location.reload();
  }, 500);
}

export async function checkForAppUpdate(): Promise<{
  status: 'update-ready' | 'up-to-date' | 'unsupported';
  message: string;
}> {
  if (typeof window === 'undefined') {
    return {
      status: 'unsupported',
      message: 'تعذر التحقق من التحديثات حالياً.',
    };
  }

  if (isCapacitorAndroid()) {
    try {
      const res = await SakinaUpdater.checkForUpdate();
      lastUpdateCheckAt = Date.now();

      if (
        res.status === 'update-available' &&
        res.hasUpdate &&
        res.bundleUrl &&
        typeof res.remoteBuild === 'number' &&
        res.remoteBuild > 0
      ) {
        const remoteVersion = res.remoteVersion || `1.0.${res.remoteBuild}`;
        pendingOtaUpdate = {
          version: remoteVersion,
          buildNumber: res.remoteBuild,
          bundleUrl: res.bundleUrl,
          notes: res.notes,
        };
        updateErrorState = null;
        notifyListeners(true);
        return {
          status: 'update-ready',
          message: `يتوفر تحديث جديد (${remoteVersion})! اضغط «تحديث التطبيق الآن» لتثبيته فوراً.`,
        };
      }

      if (res.status === 'private-or-missing') {
        return {
          status: 'unsupported',
          message:
            'لم يُنشر تحديث عام بعد. لتحميل التحديثات التلقائية داخل الهاتف مجاناً، اجعل مستودع GitHub عاماً (Public) أو فعّل Releases.',
        };
      }

      if (res.status === 'up-to-date') {
        const buildLabel = res.currentBuild ? ` (v1.0.${res.currentBuild})` : '';
        return {
          status: 'up-to-date',
          message: `التطبيق محدّث بالفعل إلى أحدث إصدار${buildLabel}.`,
        };
      }

      return {
        status: 'unsupported',
        message: res.message || 'تعذر التحقق من التحديثات حالياً. تأكد من اتصالك بالإنترنت.',
      };
    } catch {
      return {
        status: 'unsupported',
        message: 'تعذر التحقق من التحديثات حالياً. تأكد من اتصالك بالإنترنت.',
      };
    }
  }

  if (!('serviceWorker' in navigator)) {
    return {
      status: 'unsupported',
      message: 'حدّث الصفحة من المتصفح للحصول على أحدث نسخة.',
    };
  }

  try {
    const reg = swRegistration ?? (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      return {
        status: 'up-to-date',
        message: 'التطبيق يعمل بالنسخة المباشرة. أعد تحميل الصفحة إذا لزم الأمر.',
      };
    }

    swRegistration = reg;
    await reg.update();

    if (reg.waiting || reg.installing || needRefreshState) {
      notifyListeners(true);
      return {
        status: 'update-ready',
        message: 'يتوفر تحديث جديد! اضغط «تحديث التطبيق الآن» لتطبيق النسخة الجديدة.',
      };
    }

    return {
      status: 'up-to-date',
      message: 'التطبيق محدّث بالفعل إلى أحدث إصدار.',
    };
  } catch {
    return {
      status: 'unsupported',
      message: 'تعذر التحقق من التحديثات حالياً. تأكد من اتصالك بالإنترنت.',
    };
  }
}

export function dismissAppUpdateNotice(): void {
  notifyListeners(false);
}

export function useAppUpdate() {
  const [, setTick] = useState(0);

  useEffect(() => {
    const onChange = () => setTick((t) => t + 1);
    listeners.add(onChange);
    return () => {
      listeners.delete(onChange);
    };
  }, []);

  return {
    needRefresh: needRefreshState,
    isApplying: isApplyingState,
    updateError: updateErrorState,
    pendingVersion: pendingOtaUpdate?.version ?? null,
    applyUpdate: applyAppUpdate,
    checkForUpdate: checkForAppUpdate,
    dismissNotice: dismissAppUpdateNotice,
  };
}
