import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

type UpdateListener = (needRefresh: boolean) => void;

const listeners = new Set<UpdateListener>();
let initialized = false;
let needRefreshState = false;
let swRegistration: ServiceWorkerRegistration | undefined;
let triggerUpdateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;
let lastUpdateCheckAt = 0;

function notifyListeners(next: boolean) {
  needRefreshState = next;
  listeners.forEach((cb) => cb(next));
}

export function initAppUpdater(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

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
  if (typeof window === 'undefined') return;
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
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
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
  const [needRefresh, setNeedRefresh] = useState<boolean>(needRefreshState);

  useEffect(() => {
    listeners.add(setNeedRefresh);
    return () => {
      listeners.delete(setNeedRefresh);
    };
  }, []);

  return {
    needRefresh,
    applyUpdate: applyAppUpdate,
    checkForUpdate: checkForAppUpdate,
    dismissNotice: dismissAppUpdateNotice,
  };
}
