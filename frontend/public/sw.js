/* Service worker: web push notifications and offline cache for the app shell and API reads. */
const SHELL_CACHE = 'kmz-shell-v2';
const API_CACHE = 'kmz-api-v2';
const SHELL_PREFIX = 'kmz-shell-';
const API_PREFIX = 'kmz-api-';

// Never cache these API paths: login, tokens and account recovery.
const AUTH_PATH_PREFIXES = [
  '/api/users/login',
  '/api/users/register',
  '/api/users/refresh',
  '/api/users/token',
  '/api/users/password',
  '/api/users/2fa',
  '/api/users/sso',
  '/api/users/oauth',
  '/api/token',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => Promise.allSettled([cache.add('/'), cache.add('/index.html')]))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                (key.startsWith(SHELL_PREFIX) && key !== SHELL_CACHE) ||
                (key.startsWith(API_PREFIX) && key !== API_CACHE)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const type = event.data && event.data.type;
  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (type === 'CLEAR_API_CACHE') {
    event.waitUntil(
      caches.keys().then((keys) =>
        Promise.all(
          keys.filter((key) => key.startsWith(API_PREFIX)).map((key) => caches.delete(key))
        )
      )
    );
  }
});

const isCacheableApi = (url) => {
  if (!url.pathname.startsWith('/api/')) return false;
  return !AUTH_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
};

const offlineJson = (message) =>
  new Response(JSON.stringify({ detail: message }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;

  // Page loads: fresh page when online, saved app shell when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.match('/index.html').then(
            (cached) =>
              cached ||
              new Response('<h1>Offline</h1><p>Open the app once while online to save it.</p>', {
                status: 503,
                headers: { 'Content-Type': 'text/html' },
              })
          )
        )
    );
    return;
  }

  // API reads: network first, saved copy when offline.
  if (isCacheableApi(url)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.status === 200) {
            const copy = response.clone();
            caches.open(API_CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() =>
          caches.open(API_CACHE).then((cache) =>
            cache.match(request).then((cached) => {
              if (!cached) {
                return offlineJson('You are offline and this data is not saved on this device.');
              }
              const headers = new Headers();
              cached.headers.forEach((value, key) => {
                if (key.toLowerCase() !== 'content-encoding' && key.toLowerCase() !== 'content-length') {
                  headers.set(key, value);
                }
              });
              headers.set('X-Served-From-Cache', 'offline');
              return cached.blob().then(
                (body) => new Response(body, { status: 200, headers })
              );
            })
          )
        )
    );
    return;
  }

  // Static assets: saved copy first, then network.
  if (
    url.pathname.startsWith('/assets/') ||
    /\.(js|css|png|jpg|jpeg|svg|ico|webp|woff2?)$/.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(request).then((cached) => {
          if (cached) return cached;
          return fetch(request).then((response) => {
            if (response && response.ok) cache.put(request, response.clone()).catch(() => {});
            return response;
          });
        })
      )
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { title: 'Kimz PMS', body: event.data.text() };
    }
  }
  const options = {
    body: payload.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { url: payload.url || '/notifications' },
  };
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Kimz PMS', options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(
    event.notification.data?.url || '/notifications',
    self.location.origin
  ).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          if (client.navigate) {
            client.navigate(target).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(target);
      }
      return undefined;
    })
  );
});
