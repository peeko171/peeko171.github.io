const CACHE_NAME = 'gbaemu-v12';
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

async function cacheAllAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const results = await Promise.allSettled(
    APP_SHELL.map(async (url) => {
      const isCrossOrigin = url.startsWith('http');
      const req = new Request(url, {
        mode: isCrossOrigin ? 'cors' : 'same-origin',
        cache: 'reload'
      });
      const res = await fetch(req);
      if (!res.ok) throw new Error(`${url} (${res.status})`);
      await cache.put(url, res);
      return url;
    })
  );
  const cachedCount = results.filter((r) => r.status === 'fulfilled').length;
  return { cachedCount, total: APP_SHELL.length };
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheAllAppShell());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key.startsWith('gbaemu-') &&
                key !== CACHE_NAME &&
                key !== ROM_CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data?.type === 'CACHE_NOW') {
    event.waitUntil(
      cacheAllAppShell().then(async (summary) => {
        const clients = await self.clients.matchAll({ type: 'window' });
        for (const client of clients) {
          client.postMessage({ type: 'CACHE_DONE', ...summary });
        }
      })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isAllowedOrigin =
    url.origin === self.location.origin ||
    url.origin === 'https://cdn.jsdelivr.net';
  if (!isAllowedOrigin) return;

  // Cache-first for HTML page navigations
  if (request.mode === 'navigate') {
    const pagePath =
      url.pathname === '/gbaemu-control.html'
        ? '/gbaemu-control.html'
        : '/gbaemu.html';

    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(pagePath);
        if (cached) {
          fetch(request)
            .then((res) => {
              if (res.ok) cache.put(pagePath, res);
            })
            .catch(() => {});
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) cache.put(pagePath, response.clone());
        return response;
      })
    );
    return;
  }

  // Serve cached ROMs from gbaemu-roms-v1 if present, otherwise fetch from network
  if (/\.(?:gb|gbc|gba)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(ROM_CACHE_NAME).then(async (romCache) => {
        const cachedRom = await romCache.match(url.href, { ignoreSearch: true });
        if (cachedRom) return cachedRom;
        return fetch(request);
      })
    );
    return;
  }

  // Cache-first for static assets, JS modules, CDN ESM bundles, and .wasm binaries
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(request, {
        ignoreSearch: url.origin === self.location.origin,
        ignoreVary: true
      });
      if (cached) return cached;

      const response = await fetch(request);
      if (response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
  );
});