const CACHE_NAME = 'gbaemu-v6';
const APP_SHELL = [
  '/gbaemu.html',
  '/gbaemu-control.html',
  '/gbaemu.webmanifest',
  '/gbaemu-icon-192.png',
  '/gbaemu-icon-512.png',
  '/packages/gba/pkg/gba_core.js',
  '/packages/gba/pkg/gba_core_bg.wasm'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        APP_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' }))
        )
      )
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('gbaemu-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Handle HTML page navigations separately (gbaemu.html vs gbaemu-control.html)
  if (request.mode === 'navigate') {
    const pagePath = url.pathname === '/gbaemu-control.html'
      ? '/gbaemu-control.html'
      : '/gbaemu.html';

    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(pagePath, copy));
          }
          return response;
        })
        .catch(() => caches.match(pagePath))
    );
    return;
  }

  // Skip caching large ROM binaries
  if (/\.(?:gb|gbc|gba)$/i.test(url.pathname)) return;

  // Cache-first for static assets, JS modules, and .wasm binaries
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
