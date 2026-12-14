const CACHE_NAME = 'gbaemu-v7';
const ROM_CACHE_NAME = 'gbaemu-roms-v1';
const APP_SHELL = [
  '/gbaemu.html',
  '/gbaemu-control.html',
  '/gbaemu.webmanifest',
  '/gbaemu-icon-192.png',
  '/gbaemu-icon-512.png',
  '/packages/gba/pkg/gba_core.js',
  '/packages/gba/pkg/gba_core_bg.wasm',
  'https://cdn.jsdelivr.net/npm/nostalgist/+esm'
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
          .filter((key) => key.startsWith('gbaemu-') && key !== CACHE_NAME && key !== ROM_CACHE_NAME)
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

// Cache-first helper that falls back to network and updates cache in background
async function cacheFirstWithBackgroundUpdate(request, cacheName = CACHE_NAME, ignoreSearch = true) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreSearch });

  const networkPromise = fetch(request)
    .then((response) => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) {
    // Revalidate in background when online without blocking offline/cached startup
    networkPromise.catch(() => {});
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;
  return new Response('Offline and not cached.', {
    status: 503,
    statusText: 'Service Unavailable'
  });
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept live API/Worker/Signaling requests
  if (
    url.hostname === 'gba.peeko171.workers.dev' ||
    url.hostname === 'rtc.peeko171.workers.dev' ||
    url.hostname === 'res.cloudinary.com'
  ) {
    return;
  }

  // Handle HTML page navigations cache-first (gbaemu.html vs gbaemu-control.html)
  if (request.mode === 'navigate') {
    const pagePath = url.pathname === '/gbaemu-control.html'
      ? '/gbaemu-control.html'
      : '/gbaemu.html';

    event.respondWith(
      cacheFirstWithBackgroundUpdate(new Request(pagePath), CACHE_NAME, true)
    );
    return;
  }

  // Cache-first for ROM binaries (.gb, .gbc, .gba) in dedicated ROM cache
  if (/\.(?:gb|gbc|gba)$/i.test(url.pathname)) {
    const cleanRomUrl = `${url.origin}${url.pathname}`;
    event.respondWith(
      cacheFirstWithBackgroundUpdate(new Request(cleanRomUrl), ROM_CACHE_NAME, true)
    );
    return;
  }

  // Cache-first for same-origin assets, JS modules, .wasm binaries, and CDN dependencies (Nostalgist / mGBA WASM)
  const isSameOrigin = url.origin === self.location.origin;
  const isTrustedCdn =
    url.hostname === 'cdn.jsdelivr.net' ||
    url.hostname === 'unpkg.com';

  if (isSameOrigin || isTrustedCdn) {
    event.respondWith(
      cacheFirstWithBackgroundUpdate(request, CACHE_NAME, true)
    );
  }
});
