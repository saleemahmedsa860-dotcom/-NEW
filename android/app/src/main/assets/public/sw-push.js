// Al-Sakina Service Worker Extension: Background Web Push, Offline Notification Triggers & Adhan Tap-to-Play

const SAKINA_SW_DB = 'sakina_sw_alerts_db';
const SAKINA_SW_STORE = 'alerts';

function openSwAlertsDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SAKINA_SW_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SAKINA_SW_STORE)) {
        db.createObjectStore(SAKINA_SW_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveSwAlerts(alerts) {
  try {
    const db = await openSwAlertsDb();
    const tx = db.transaction(SAKINA_SW_STORE, 'readwrite');
    const store = tx.objectStore(SAKINA_SW_STORE);
    store.clear();
    for (const alert of alerts) {
      store.put(alert);
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.warn('SW save alerts failed:', err);
  }
}

async function readSwAlerts() {
  try {
    const db = await openSwAlertsDb();
    const tx = db.transaction(SAKINA_SW_STORE, 'readonly');
    const store = tx.objectStore(SAKINA_SW_STORE);
    return await new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

function resolveAlertUrl(alert) {
  if (typeof alert.url === 'string' && alert.url.startsWith('/')) {
    return alert.url;
  }
  const isAdhan =
    alert.kind === 'prayer' && alert.prayerKey && alert.prayerKey !== 'sunrise' && alert.mode === 'adhan';
  if (isAdhan) {
    return `/?playPrayer=${encodeURIComponent(alert.prayerKey)}&autoPlay=1`;
  }
  if (alert.kind === 'adhkar') return '/?section=adhkar';
  if (alert.kind === 'tasbih') return '/?section=tasbih';
  return '/?section=prayer';
}

async function scheduleTimestampTriggers(alerts) {
  if (typeof self.Notification === 'undefined' || !('showTrigger' in self.Notification.prototype)) {
    return;
  }
  if (typeof self.TimestampTrigger !== 'function') {
    return;
  }
  try {
    const existing = await self.registration.getNotifications({ includeTriggered: true });
    for (const notif of existing) {
      if (notif.tag && notif.tag.startsWith('sakina-trigger-')) {
        notif.close();
      }
    }
    const now = Date.now();
    for (const alert of alerts.slice(0, 18)) {
      if (typeof alert.triggerMs !== 'number' || alert.triggerMs <= now + 5000) continue;
      const isAdhan = alert.kind === 'prayer' && alert.prayerKey !== 'sunrise' && alert.mode === 'adhan';
      const targetUrl = resolveAlertUrl(alert);
      await self.registration.showNotification(alert.title, {
        body: alert.body,
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: `sakina-trigger-${alert.id}`,
        dir: 'rtl',
        lang: 'ar',
        vibrate: isAdhan ? [300, 120, 300, 120, 300] : [200, 100, 200],
        requireInteraction: isAdhan,
        showTrigger: new self.TimestampTrigger(alert.triggerMs),
        actions: isAdhan
          ? [
              { action: 'play_adhan', title: 'تشغيل الأذان الآن' },
              { action: 'dismiss', title: 'إغلاق' },
            ]
          : [{ action: 'open', title: 'فتح السكينة' }],
        data: {
          kind: alert.kind,
          prayerKey: alert.prayerKey,
          adhanId: alert.adhanId,
          url: targetUrl,
        },
      });
    }
  } catch (err) {
    console.warn('Notification Trigger scheduling skipped:', err);
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'SYNC_LOCAL_ALERTS' && Array.isArray(data.alerts)) {
    event.waitUntil(
      Promise.all([
        saveSwAlerts(data.alerts),
        scheduleTimestampTriggers(data.alerts),
      ])
    );
  } else if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('push', (event) => {
  let payload = {
    title: 'تطبيق السكينة',
    body: 'تنبيه مواقيت الصلاة والأذكار',
    tag: 'sakina-push',
    kind: 'prayer',
    prayerKey: '',
    adhanId: '',
    url: '/',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = { ...payload, ...parsed };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text;
    }
  }

  const hasAdhan = Boolean(payload.prayerKey && payload.prayerKey !== 'sunrise' && payload.kind === 'prayer');

  const options = {
    body: payload.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: payload.tag || 'sakina-push',
    dir: 'rtl',
    lang: 'ar',
    vibrate: hasAdhan ? [300, 120, 300, 120, 300] : [200, 100, 200],
    requireInteraction: hasAdhan,
    renotify: true,
    actions: hasAdhan
      ? [
          { action: 'play_adhan', title: 'تشغيل الأذان الآن' },
          { action: 'dismiss', title: 'إغلاق' },
        ]
      : [{ action: 'open', title: 'فتح السكينة' }],
    data: {
      kind: payload.kind,
      prayerKey: payload.prayerKey,
      adhanId: payload.adhanId,
      url:
        typeof payload.url === 'string' && payload.url.startsWith('/')
          ? payload.url
          : hasAdhan
            ? `/?playPrayer=${encodeURIComponent(payload.prayerKey)}&autoPlay=1`
            : payload.kind === 'adhkar'
              ? '/?section=adhkar'
              : payload.kind === 'tasbih'
                ? '/?section=tasbih'
                : '/',
    },
  };

  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title, options);
      // If any app window is alive in memory, also trigger in-app audio/banner immediately
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        client.postMessage({
          type: 'SAKINA_PUSH_ARRIVED',
          payload,
        });
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const data = event.notification.data || {};
  const targetUrl =
    typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/';

  let sectionFromUrl = '';
  try {
    const parsedUrl = new URL(targetUrl, self.location.origin);
    sectionFromUrl = parsedUrl.searchParams.get('section') || '';
  } catch {
    sectionFromUrl = '';
  }

  event.waitUntil(
    (async () => {
      const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of allClients) {
        if ('focus' in client) {
          await client.focus();
          if (data.prayerKey && data.kind === 'prayer') {
            client.postMessage({
              type: 'PLAY_PRAYER_ADHAN',
              prayerKey: data.prayerKey,
              adhanId: data.adhanId || '',
            });
          } else if (sectionFromUrl || data.kind === 'adhkar' || data.kind === 'tasbih') {
            client.postMessage({
              type: 'OPEN_SECTION',
              section: sectionFromUrl || (data.kind === 'tasbih' ? 'tasbih' : 'adhkar'),
              kind: data.kind || '',
            });
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'sakina-prayer-sync') return;
  event.waitUntil(
    (async () => {
      const alerts = await readSwAlerts();
      const now = Date.now();
      for (const alert of alerts) {
        if (typeof alert.triggerMs !== 'number') continue;
        const delta = now - alert.triggerMs;
        if (delta >= 0 && delta <= 5 * 60 * 1000) {
          const isAdhan = alert.kind === 'prayer' && alert.prayerKey !== 'sunrise' && alert.mode === 'adhan';
          const targetUrl = resolveAlertUrl(alert);
          await self.registration.showNotification(alert.title, {
            body: alert.body,
            icon: '/pwa-192x192.png',
            badge: '/pwa-192x192.png',
            tag: `sakina-periodic-${alert.id}`,
            dir: 'rtl',
            lang: 'ar',
            vibrate: isAdhan ? [300, 120, 300, 120, 300] : [200, 100, 200],
            requireInteraction: isAdhan,
            data: {
              kind: alert.kind,
              prayerKey: alert.prayerKey,
              adhanId: alert.adhanId,
              url: targetUrl,
            },
          });
        }
      }
    })()
  );
});
