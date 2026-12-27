// Bump a name to invalidate that cache: the activate handler deletes every
// older gbaemu-* cache, so stale app files, ROMs, and cloud saves are discarded
// on update. The save cache is versioned separately so it survives app refreshes.
const CACHE_NAME = 'gbaemu-v33-visual-map';
const ROM_CACHE_NAME = 'gbaemu-roms-v9';
const SAVE_CACHE_NAME = 'gbaemu-saves-v9';

// Offline save queue + background upload
const SAVE_WORKER_URL = 'https://gba-login.peeko171.workers.dev';
const QUEUE_DB_NAME = 'gbaemu-offline-save-queue';
const QUEUE_STORE_NAME = 'pending_saves';
const CRED_DB_NAME = 'gbaemu-offline-save-creds';
const CRED_STORE_NAME = 'credentials';
const CRED_KEY_STORE_NAME = 'keys';
const QUEUE_SYNC_TAG = 'gbaemu-save-queue';

const APP_SHELL = [
  '/gbaemu.html',
  '/gbaemu-control.html',
  '/gbaemu.webmanifest',
  '/gbaemu-icon-192.png',
  '/gbaemu-icon-512.png',
  '/gba-ai/map-atlas.css',
  '/gba-ai/map-atlas.js',
  '/gba-ai/data/unbound-map.json',
  '/gba-ai/data/unbound-encounters.json',
  '/gba-ai/data/unbound-field-guide.json',
  '/gba-ai/data/unbound-items.json',
  '/gba-ai/data/unbound-trainers.json',
  '/gba-ai/data/unbound-raids-index.json',
  '/gba-ai/data/unbound-raids-01.json',
  '/gba-ai/data/unbound-raids-02.json',
  '/gba-ai/data/unbound-raids-03.json',
  '/gba-ai/data/unbound-raids-04.json',
  '/gba-ai/data/unbound-missions.json',
  '/gba-ai/data/unbound-poi.json',
  '/gba-ai/data/unbound-progression.json',
  '/gba-ai/data/unbound-map-geometry.json',
  '/gba-ai/data/unbound-warps.json',
  '/gba-ai/data/unbound-world-index.json',
  '/gba-ai/data/unbound-npcs.json',
  '/gba-ai/data/unbound-puzzles.json',
  '/packages/gba/pkg/gba_core.js',
  '/packages/gba/pkg/gba_core_bg.wasm',
  'https://cdn.jsdelivr.net/npm/nostalgist/+esm'
];

// The cache names and asset lists live only here. gbaemu.html never opens a
// named cache itself; it asks the worker to cache/query over postMessage so the
// two files can never drift apart.
function broadcast(message) {
  // Include first-load tabs that have not been claimed by this worker yet.
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    for (const client of clients) client.postMessage(message);
  });
}

async function cacheAllAppShell(onProgress) {
  const cache = await caches.open(CACHE_NAME);
  let finished = 0;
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
      onProgress?.(++finished, APP_SHELL.length, url);
      return url;
    })
  );
  const cachedCount = results.filter((r) => r.status === 'fulfilled').length;
  return { cachedCount, total: APP_SHELL.length };
}

function normalizeRomUrl(url) {
  const parsed = new URL(url, self.location.origin);
  parsed.search = '';
  return parsed.href;
}

async function cacheRoms(urls, onProgress) {
  const cache = await caches.open(ROM_CACHE_NAME);
  const unique = [...new Set(urls.map(normalizeRomUrl))];
  let cachedCount = 0;

  for (let index = 0; index < unique.length; index++) {
    const href = unique[index];
    try {
      const cached = await cache.match(href, { ignoreSearch: true });
      if (!cached) {
        const res = await fetch(href, { cache: 'reload' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await cache.put(href, res);
      }
      cachedCount++;
    } catch (err) {
      console.warn(`Could not cache ROM ${href}:`, err);
    }
    onProgress?.(index + 1, unique.length, href);
  }

  return { cachedCount, total: unique.length };
}

async function storeRom(url, blob, contentType) {
  const cache = await caches.open(ROM_CACHE_NAME);
  const href = normalizeRomUrl(url);
  await cache.put(
    href,
    new Response(blob, {
      status: 200,
      headers: { 'Content-Type': contentType || 'application/octet-stream' }
    })
  );
  return href;
}

async function cacheStatus(urls = []) {
  const appCache = await caches.open(CACHE_NAME);
  const appKeys = await appCache.keys();
  const romCache = await caches.open(ROM_CACHE_NAME);
  const saveCache = await caches.open(SAVE_CACHE_NAME);
  const saveKeys = await saveCache.keys();
  const roms = {};

  for (const href of [...new Set(urls.map(normalizeRomUrl))]) {
    roms[href] = Boolean(await romCache.match(href, { ignoreSearch: true }));
  }

  return {
    appCached: appKeys.length > 0,
    appEntries: appKeys.length,
    roms,
    cachedRoms: Object.values(roms).filter(Boolean).length,
    totalRoms: Object.keys(roms).length,
    saveCached: saveKeys.length > 0,
    saveEntries: saveKeys.length
  };
}

// ---- Offline cloud saves ----

function saveIndexUrl(gameKey) {
  return `${SAVE_WORKER_URL}/saves?game=${encodeURIComponent(gameKey)}`;
}

function normalizeSaveUrl(input, account) {
  const url = new URL(input, self.location.origin);
  const game = url.pathname === '/saves' ? url.searchParams.get('game') : null;
  url.search = game ? `?game=${encodeURIComponent(game)}` : '';
  if (account === 'peeko' || account === 'peeki') {
    url.searchParams.set('__account', account);
  }
  return url.href;
}

function collectSaveUrls(record) {
  const urls = new Set();
  const add = (entry) => {
    const url = typeof entry === 'string' ? entry : entry?.url;
    if (url) urls.add(url);
  };
  for (const [key, value] of Object.entries(record || {})) {
    if (key.endsWith('_history')) {
      if (Array.isArray(value)) value.forEach(add);
    } else {
      add(value);
    }
  }
  return [...urls];
}

async function cacheSaves(gameKeys, authToken, account, onProgress) {
  const cache = await caches.open(SAVE_CACHE_NAME);
  const games = [...new Set((Array.isArray(gameKeys) ? gameKeys : []).filter(Boolean))];
  if (!authToken || !['peeko', 'peeki'].includes(account)) {
    throw new Error('Sign in before caching cloud saves.');
  }
  const authHeaders = { Authorization: `Bearer ${authToken}` };
  const fileUrls = new Set();

  for (let index = 0; index < games.length; index++) {
    const gameKey = games[index];
    const url = saveIndexUrl(gameKey);
    try {
      const res = await fetch(new Request(url, { cache: 'reload', mode: 'cors', headers: authHeaders }));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const record = await res.json();
      for (const fileUrl of collectSaveUrls(record)) fileUrls.add(fileUrl);
      await cache.put(
        normalizeSaveUrl(url, account),
        new Response(JSON.stringify(record), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        })
      );
    } catch (err) {
      console.warn(`Could not cache save index for ${gameKey}:`, err);
      throw err;
    }
    onProgress?.('index', index + 1, games.length, gameKey);
  }

  const urls = [...fileUrls];
  let cachedCount = 0;
  for (let index = 0; index < urls.length; index++) {
    const fileUrl = urls[index];
    try {
      const bustUrl = new URL(fileUrl, self.location.origin);
      bustUrl.searchParams.set('t', String(Date.now()));
      const res = await fetch(new Request(bustUrl.href, { cache: 'reload', mode: 'cors', headers: authHeaders }));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await cache.put(normalizeSaveUrl(fileUrl, account), res);
      cachedCount++;
    } catch (err) {
      console.warn(`Could not cache save file ${fileUrl}:`, err);
    }
    onProgress?.('files', index + 1, urls.length, fileUrl);
  }

  return { cachedCount, total: urls.length, games: games.length };
}

// ---- Offline save queue (background sync) ----

function openDb(name, version, upgrade) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = () => upgrade?.(req.result);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error(`Could not open ${name}`));
  });
}

function openQueueDb() {
  return openDb(QUEUE_DB_NAME, 1, (db) => {
    if (!db.objectStoreNames.contains(QUEUE_STORE_NAME)) {
      db.createObjectStore(QUEUE_STORE_NAME, { keyPath: 'id', autoIncrement: true });
    }
  });
}

function openCredsDb() {
  return openDb(CRED_DB_NAME, 1, (db) => {
    if (!db.objectStoreNames.contains(CRED_STORE_NAME)) {
      db.createObjectStore(CRED_STORE_NAME);
    }
    if (!db.objectStoreNames.contains(CRED_KEY_STORE_NAME)) {
      db.createObjectStore(CRED_KEY_STORE_NAME);
    }
  });
}

async function readAllQueueItems() {
  try {
    const db = await openQueueDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(QUEUE_STORE_NAME, 'readonly');
        const req = tx.objectStore(QUEUE_STORE_NAME).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

async function deleteQueueItem(id) {
  const db = await openQueueDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(QUEUE_STORE_NAME, 'readwrite');
      tx.objectStore(QUEUE_STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// Credentials are AES-GCM encrypted before being written to IndexedDB. The raw
// key lives in the same origin's IndexedDB; this keeps plaintext passwords off
// disk but is obfuscation rather than protection from same-origin script.
async function getCredentialKey() {
  const db = await openCredsDb();
  try {
    const stored = await new Promise((resolve, reject) => {
      const tx = db.transaction(CRED_KEY_STORE_NAME, 'readonly');
      const req = tx.objectStore(CRED_KEY_STORE_NAME).get('aes-gcm');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (stored) {
      return await crypto.subtle.importKey('raw', stored, 'AES-GCM', false, ['encrypt', 'decrypt']);
    }
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt']
    );
    const raw = await crypto.subtle.exportKey('raw', key);
    await new Promise((resolve, reject) => {
      const tx = db.transaction(CRED_KEY_STORE_NAME, 'readwrite');
      tx.objectStore(CRED_KEY_STORE_NAME).put(raw, 'aes-gcm');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return key;
  } finally {
    db.close();
  }
}

async function saveStoredPassword(id, password) {
  if (!self.crypto?.subtle || typeof password !== 'string') return false;
  try {
    const key = await getCredentialKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      new TextEncoder().encode(password)
    );
    const db = await openCredsDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(CRED_STORE_NAME, 'readwrite');
        tx.objectStore(CRED_STORE_NAME).put({ iv, cipher }, id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
    return true;
  } catch (err) {
    console.warn('Could not store queued save credential:', err);
    return false;
  }
}

async function readStoredPassword(id) {
  if (!self.crypto?.subtle) return null;
  try {
    const db = await openCredsDb();
    let record;
    try {
      record = await new Promise((resolve, reject) => {
        const tx = db.transaction(CRED_STORE_NAME, 'readonly');
        const req = tx.objectStore(CRED_STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
    if (!record?.iv || !record?.cipher) return null;
    const key = await getCredentialKey();
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: record.iv },
      key,
      record.cipher
    );
    return new TextDecoder().decode(plain);
  } catch (err) {
    console.warn('Could not read queued save credential:', err);
    return null;
  }
}

async function deleteStoredPassword(id) {
  try {
    const db = await openCredsDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(CRED_STORE_NAME, 'readwrite');
        tx.objectStore(CRED_STORE_NAME).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {}
}

async function clearStoredPasswords() {
  try {
    const db = await openCredsDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(CRED_STORE_NAME, 'readwrite');
        tx.objectStore(CRED_STORE_NAME).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  } catch {}
}

async function listStoredPasswordIds() {
  try {
    const db = await openCredsDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(CRED_STORE_NAME, 'readonly');
        const req = tx.objectStore(CRED_STORE_NAME).getAllKeys();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  } catch {
    return [];
  }
}

let queueSyncPromise = null;
let credentialWriteChain = Promise.resolve();

function queueCredentialWrite(task) {
  credentialWriteChain = credentialWriteChain.then(task, task).catch(() => {});
  return credentialWriteChain;
}

function syncOfflineQueue() {
  if (!queueSyncPromise) {
    queueSyncPromise = runQueueSync().finally(() => {
      queueSyncPromise = null;
    });
  }
  return queueSyncPromise;
}

async function runQueueSync() {
  // Make sure a credential posted just before the sync trigger has landed.
  await credentialWriteChain;
  const items = await readAllQueueItems();
  if (!items.length) {
    broadcast({
      type: 'QUEUE_SYNC_DONE',
      summary: { total: 0, synced: 0, skipped: 0, removed: 0, results: [] }
    });
    return;
  }

  broadcast({ type: 'QUEUE_SYNC_PROGRESS', done: 0, total: items.length });
  let synced = 0;
  let skipped = 0;
  let removed = 0;
  const results = [];

  try {
    for (let index = 0; index < items.length; index++) {
      const item = items[index];
      const password = await readStoredPassword(item.id);
      if (!password) {
        skipped++;
        broadcast({ type: 'QUEUE_SYNC_PROGRESS', done: index + 1, total: items.length });
        continue;
      }

      const form = new FormData();
      form.append('slot', item.slot);
      if (item.auto) form.append('auto', 'true');
      form.append('password', password);
      form.append('gameKey', item.gameKey);
      form.append('note', item.note || '');
      form.append('file', item.blob, item.fileName);

      const res = await fetch(`${SAVE_WORKER_URL}/save`, {
        method: 'POST',
        body: form
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) {
          await deleteQueueItem(item.id);
          await deleteStoredPassword(item.id);
          removed++;
          results.push({
            id: item.id,
            gameKey: item.gameKey,
            displaySlot: item.displaySlot,
            auto: Boolean(item.auto),
            invalidPassword: true
          });
          broadcast({ type: 'QUEUE_SYNC_PROGRESS', done: index + 1, total: items.length });
          continue;
        }
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      await deleteQueueItem(item.id);
      await deleteStoredPassword(item.id);
      synced++;
      results.push({
        id: item.id,
        slot: item.slot,
        displaySlot: item.displaySlot,
        auto: Boolean(item.auto),
        gameKey: item.gameKey,
        entry: data.entry || null,
        gameRecord: data.gameRecord || null
      });
      broadcast({ type: 'QUEUE_SYNC_PROGRESS', done: index + 1, total: items.length });
    }

    broadcast({
      type: 'QUEUE_SYNC_DONE',
      summary: { total: items.length, synced, skipped, removed, results }
    });
    broadcast({ type: 'QUEUE_CREDENTIAL_IDS', ids: await listStoredPasswordIds() });
  } catch (err) {
    broadcast({
      type: 'QUEUE_SYNC_FAILED',
      error: err?.message || 'Sync failed',
      summary: { total: items.length, synced, skipped, removed, results }
    });
    throw err;
  }
}

// Background save uploads are disabled; they cannot use the memory-only login token.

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
                key !== ROM_CACHE_NAME &&
                key !== SAVE_CACHE_NAME
            )
            .map((key) => caches.delete(key))
        )
      )
      // Preserve the account-scoped offline save cache across worker updates.
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  const romUrls = Array.isArray(data.roms) ? data.roms : [];

  // Cache the app shell plus the ROMs the page asked for, reporting progress
  // and a final summary back to every open window.
  if (data.type === 'CACHE_NOW') {
    event.waitUntil(
      (async () => {
        const app = await cacheAllAppShell((done, total, url) =>
          broadcast({ type: 'CACHE_PROGRESS', phase: 'app', done, total, url })
        );
        const roms = await cacheRoms(romUrls, (done, total, url) =>
          broadcast({ type: 'CACHE_PROGRESS', phase: 'roms', done, total, url })
        );
        broadcast({
          type: 'CACHE_DONE',
          cachedCount: app.cachedCount + roms.cachedCount,
          total: app.total + roms.total,
          app,
          roms
        });
        broadcast({ type: 'CACHE_STATUS', status: await cacheStatus(romUrls) });
      })()
    );
    return;
  }

  // Keep save-cache access and cache naming entirely inside this worker.
  if (data.type === 'READ_SAVE_CACHE') {
    event.waitUntil((async () => {
      try {
        if (!['peeko', 'peeki'].includes(data.account) || typeof data.url !== 'string') {
          throw new Error('Invalid account or save-cache URL.');
        }
        const url = new URL(data.url, self.location.origin);
        const isSaveIndex = url.pathname === '/saves';
        const isSaveFile = /^\/file\/[^/]+$/.test(url.pathname);
        if (url.origin !== SAVE_WORKER_URL || (!isSaveIndex && !isSaveFile)) {
          throw new Error('Invalid save-cache URL.');
        }
        const cache = await caches.open(SAVE_CACHE_NAME);
        const key = normalizeSaveUrl(url.href, data.account);
        const cached = await cache.match(key, {
          ignoreSearch: isSaveFile,
          ignoreVary: true
        });
        if (!cached) {
          event.ports?.[0]?.postMessage({ found: false });
          return;
        }
        const body = await cached.arrayBuffer();
        const reply = event.ports?.[0];
        if (!reply) throw new Error('No response channel for cached save.');
        reply.postMessage({
          found: true,
          body,
          status: cached.status,
          contentType: cached.headers.get('Content-Type') || 'application/octet-stream'
        }, [body]);
      } catch (err) {
        event.ports?.[0]?.postMessage({ error: err?.message || 'Could not read cached save.' });
      }
    })());
    return;
  }

  if (data.type === 'CLEAR_SAVE_CACHE') {
    event.waitUntil((async () => {
      try {
        const cache = await caches.open(SAVE_CACHE_NAME);
        if (typeof data.gameKey === 'string' && data.gameKey) {
          const indexUrl = saveIndexUrl(data.gameKey);
          for (const account of ['peeko', 'peeki']) {
            await cache.delete(normalizeSaveUrl(indexUrl, account), { ignoreVary: true });
          }
        }
        if (typeof data.fileId === 'string' && data.fileId) {
          const fileUrl = `${SAVE_WORKER_URL}/file/${encodeURIComponent(data.fileId)}`;
          await cache.delete(fileUrl, { ignoreSearch: true, ignoreVary: true });
        }
        event.ports?.[0]?.postMessage({ ok: true });
      } catch (err) {
        event.ports?.[0]?.postMessage({ error: err?.message || 'Could not clear cached save.' });
      }
    })());
    return;
  }

  if (data.type === 'CACHE_STATUS') {
    // Reply directly to the requesting page; a first-load page may not yet
    // be controlled by this service worker and would miss a normal broadcast.
    event.waitUntil((async () => {
      try {
        const status = await cacheStatus(romUrls);
        const reply = { type: 'CACHE_STATUS', status };
        if (event.source) event.source.postMessage(reply);
        else await broadcast(reply);
      } catch (err) {
        const reply = {
          type: 'CACHE_STATUS_FAILED',
          error: err?.message || 'Could not read offline cache status.'
        };
        if (event.source) event.source.postMessage(reply);
        else await broadcast(reply);
      }
    })());
    return;
  }

  // Download every cloud save index and save file for the requested games,
  // so restores work with no network connection.
  if (data.type === 'CACHE_SAVES_NOW') {
    event.waitUntil(
      (async () => {
        const games = Array.isArray(data.games) ? data.games : [];
        try {
          const result = await cacheSaves(games, data.authToken, data.account, (phase, done, total, url) =>
            broadcast({ type: 'CACHE_SAVES_PROGRESS', phase, done, total, url })
          );
          broadcast({ type: 'CACHE_SAVES_DONE', ...result });
          broadcast({ type: 'CACHE_STATUS', status: await cacheStatus(romUrls) });
        } catch (err) {
          broadcast({ type: 'CACHE_SAVES_FAILED', error: err?.message || 'Save cache failed.' });
        }
      })()
    );
    return;
  }

  // Cache a ROM the page already has in memory (e.g. a local file pick).
  if (data.type === 'CACHE_ROM' && data.url && data.blob) {
    event.waitUntil(
      storeRom(data.url, data.blob, data.contentType).then((href) =>
        broadcast({ type: 'CACHE_ROM_DONE', url: href })
      )
    );
    return;
  }

  // Ignore legacy credential and background-upload commands; page-side queue sync is used.
  if (String(data.type || '').startsWith('QUEUE_')) return;
  const queueId = data.id == null ? null : Number(data.id);
  if (data.type === 'QUEUE_SET_PASSWORD' && Number.isFinite(queueId) && typeof data.password === 'string') {
    event.waitUntil(
      queueCredentialWrite(() =>
        saveStoredPassword(queueId, data.password).then(async (saved) => {
          if (saved) {
            broadcast({ type: 'QUEUE_CREDENTIAL_IDS', ids: await listStoredPasswordIds() });
          }
        })
      )
    );
    return;
  }

  if (data.type === 'QUEUE_CLEAR_PASSWORD' && Number.isFinite(queueId)) {
    event.waitUntil(queueCredentialWrite(() => deleteStoredPassword(queueId)));
    return;
  }

  if (data.type === 'QUEUE_CLEAR_PASSWORDS') {
    event.waitUntil(queueCredentialWrite(() => clearStoredPasswords()));
    return;
  }

  if (data.type === 'QUEUE_GET_CREDENTIAL_IDS') {
    event.waitUntil(
      listStoredPasswordIds().then((ids) => broadcast({ type: 'QUEUE_CREDENTIAL_IDS', ids }))
    );
    return;
  }

  if (data.type === 'QUEUE_SYNC_NOW') {
    event.waitUntil(syncOfflineQueue().catch(() => {}));
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSaveRequest = false; // Account-scoped save data must not enter a shared service-worker cache.
  const isAllowedOrigin =
    url.origin === self.location.origin ||
    url.origin === 'https://cdn.jsdelivr.net' ||
    isSaveRequest;
  if (!isAllowedOrigin) return;

  // Cloud save indexes and files: serve from the versioned save cache, then
  // quietly refresh from the network when one is available.
  if (isSaveRequest) {
    event.respondWith(
      caches.open(SAVE_CACHE_NAME).then(async (cache) => {
        const key = normalizeSaveUrl(url.href);
        const cached = url.pathname === '/saves'
          ? await cache.match(key, { ignoreVary: true })
          : await cache.match(key, { ignoreSearch: true, ignoreVary: true });
        if (cached) {
          fetch(request)
            .then((res) => {
              if (res.ok) cache.put(key, res);
            })
            .catch(() => {});
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) await cache.put(key, response.clone());
        return response;
      })
    );
    return;
  }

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

  // Serve cached ROMs from the ROM cache if present, otherwise fetch from
  // network and remember the response for offline play.
  if (/\.(?:gb|gbc|gba)$/i.test(url.pathname)) {
    event.respondWith(
      caches.open(ROM_CACHE_NAME).then(async (romCache) => {
        const cachedRom = await romCache.match(url.href, { ignoreSearch: true });
        if (cachedRom) return cachedRom;
        const response = await fetch(request);
        if (response.ok) await romCache.put(url.href, response.clone());
        return response;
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
