// Service Worker for Elite Edition Enterprise ERP
// High performance, offline-capable PWA with strict company data isolation
const CACHE_VERSION = 'v3.0.0-eac5d9f-1797056996713';
const STATIC_CACHE = `elite-erp-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `elite-erp-runtime-${CACHE_VERSION}`;

// Host protection: unregister and redirect if accessed on raw IP address
if (self.location.hostname === '3.7.174.180' || /^(\d{1,3}\.){3}\d{1,3}$/.test(self.location.hostname)) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', (event) => {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => {
        return self.registration.unregister();
      }).then(() => {
        return self.clients.matchAll({ type: 'window' }).then((clients) => {
          clients.forEach((client) => {
            const url = new URL(client.url);
            client.navigate('https://erp.eliteedition.in' + url.pathname + url.search + url.hash);
          });
        });
      })
    );
  });
}

// App shell assets to precache during install
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/manifest.webmanifest?v=3.0.0',
  '/Logo.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-192x192.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/fonts/inter-400.woff2',
  '/fonts/inter-500.woff2',
  '/fonts/inter-600.woff2'
];

self.addEventListener('install', (event) => {
  // Activate immediately so reopened mobile PWAs never stay stuck on stale cached CSS/JS layouts;
  // main.jsx guards controllerchange so active editing tabs are NOT force-reloaded mid-work.
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS);
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== STATIC_CACHE && key !== RUNTIME_CACHE)
            .map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Support manual reload update trigger from client
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Only handle GET requests
  if (request.method !== 'GET') {
    return;
  }

  // 1. STRICT NETWORK-ONLY: Never cache any authenticated API, dynamic backend data,
  // company invoices/transactions, socket connections, or version check endpoints
  const isApi = url.pathname.startsWith('/v1/') ||
                url.pathname.startsWith('/api/') ||
                url.pathname.includes('socket.io') ||
                url.pathname.includes('version.json') ||
                url.searchParams.has('company_id') ||
                url.searchParams.has('company') ||
                request.headers.has('Authorization');

  if (isApi) {
    event.respondWith(
      fetch(request).catch((err) => {
        // Only synthesize 503 if the browser navigator explicitly reports being offline (BUG-058)
        if (self.navigator && self.navigator.onLine === false) {
          return new Response(JSON.stringify({ 
            error: 'Network offline', 
            message: 'You are currently offline. Check your internet connection.' 
          }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        // Otherwise surface genuine network error
        return new Response(JSON.stringify({
          error: 'NETWORK_REQUEST_FAILED',
          message: err?.message || 'Network request failed. Please check server status.'
        }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // 2. NAVIGATION REQUESTS (HTML page loads)
  // Network-first to deliver latest app shell; fallback to cached shell; fallback to offline.html
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request) || await caches.match('/index.html') || await caches.match('/');
          if (cached) return cached;
          const offlinePage = await caches.match('/offline.html');
          if (offlinePage) return offlinePage;
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        })
    );
    return;
  }

  // 3. STATIC ASSETS (JS, CSS, Images, Fonts)
  // Stale-While-Revalidate: return fast cached asset, update cache in background
  if (
    url.origin === self.location.origin ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com') ||
    url.hostname.includes('cdn.jsdelivr.net')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        }).catch(() => {
          return cachedResponse || Response.error();
        });

        return cachedResponse || fetchPromise;
      })
    );
  }
});

// ==============================================================================
// 4. WEB PUSH NOTIFICATION ENGINE
// Delivers system-level desktop/mobile alerts when tabs are backgrounded or closed
// ==============================================================================

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload;
  try {
    payload = event.data.json();
  } catch (e) {
    payload = { title: 'Elite ERP', body: event.data.text() };
  }

  const payloadData = payload.data || {};
  const destinationUrl = payloadData.url || (payloadData.roomId ? `/communication?room=${payloadData.roomId}` : '/communication');
  const tag = payload.tag || payloadData.tag || 'erp-message';

  const title = payload.title || 'Elite ERP Notification';
  const notificationOptions = {
    body: payload.body || 'You received a new update.',
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-maskable-192x192.png',
    tag: tag, // Collapses multiple alerts gracefully per thread without tray spam
    renotify: payload.renotify !== undefined ? payload.renotify : true,
    data: {
      ...payloadData,
      url: destinationUrl,
    },
    vibrate: payload.priority === 'urgent' ? [200, 100, 200, 100, 400] : [100, 50, 100],
    actions: payload.actions || [
      { action: 'open', title: 'Open' },
      { action: 'dismiss', title: 'Dismiss' },
    ],
  };

  // Smart Focus Check:
  // Only suppress OS notification if a visible, focused window is actively viewing this exact room.
  // Never suppress when app is backgrounded/hidden so Android Doze & iOS APNs always show alerts reliably.
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const targetRoomId = payloadData.roomId;

      const isRoomFocused = clientList.some((client) => {
        return (
          client.visibilityState === 'visible' &&
          client.focused === true &&
          targetRoomId &&
          client.url.includes(`room=${targetRoomId}`)
        );
      });

      if (isRoomFocused) {
        clientList.forEach((c) => c.postMessage({ type: 'IN_APP_MESSAGE_ALERT', payload }));
        return;
      }

      return self.registration.showNotification(title, notificationOptions).catch(() => {
        // Cross-device fallback (iOS/macOS Safari or strict browsers that reject actions/vibrate)
        return self.registration.showNotification(title, {
          body: notificationOptions.body,
          icon: notificationOptions.icon,
          tag: notificationOptions.tag,
          data: notificationOptions.data,
        });
      });
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  // 1. Intercept and close notification immediately
  event.notification.close();

  if (event.action === 'dismiss') {
    return;
  }

  const notifData = event.notification.data || {};
  const roomQuery = notifData.roomId
    ? `/communication?room=${encodeURIComponent(String(notifData.roomId))}${notifData.messageId ? `&msg=${encodeURIComponent(String(notifData.messageId))}` : ''}`
    : null;
  const destinationUrl = notifData.url && notifData.url.includes('room=') ? notifData.url : (roomQuery || notifData.url || '/communication');
  const targetUrl = new URL(destinationUrl, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // 2. Query existing clients: focus existing PWA/tab and route in-place without full reload
      for (const client of clientList) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          client.postMessage({
            type: 'NAVIGATE_TO_ROUTE',
            url: destinationUrl,
            data: notifData,
          });
          return client.focus();
        }
      }

      // 3. Otherwise, launch the target URL in a new standalone/browser window
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

