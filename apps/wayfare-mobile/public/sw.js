/*
 * Wayfare web (ariyoo.app/wayfare/app): the offline helper.
 *
 * - Wayfare's own files (the page, the code, the icons): a copy is kept, so it opens at once and without signal.
 *   A new version (scripts/build-web.mjs fills in VERSION and PRECACHE for each build) downloads in the background.
 * - Photos, voice notes and clips of the journal: they are kept in this browser only (src/web/fileSystem.ts) and have
 *   addresses under _files/, which this helper answers. They never go to the network from here.
 * - The map: the pieces that were looked at are kept, so a map opened before still shows without signal.
 *
 * Wayfare's server, Google, weather and rates are other sites and never pass through here.
 */
const VERSION = 'dev'; // filled in by the build
const PRECACHE = []; // filled in by the build
const PREFIX = 'wayfare-app-';
const CACHE = PREFIX + VERSION;
const FILES = 'wayfare-files'; // the same name in src/web/fileSystem.ts
const MAP = 'wayfare-map';
const MAP_HOST = 'https://tiles.openfreemap.org';
const MAP_PIECES = 1500;
const SCOPE = new URL(self.registration.scope).pathname; // "/wayfare/app/"
const SHELL = SCOPE + 'index.html';
// Names with a content hash (entry-<md5>.js) never change content.
const hashed = path => /[.-][0-9a-f]{20,}\.[a-z0-9]+$/.test(path);

// This version's copy, and only without one the version before's, for a page that is still open on it.
async function saved(request) {
  const hit = await (await caches.open(CACHE)).match(request);
  if (hit) return hit;
  for (const name of (await caches.keys()).filter(k => k.startsWith(PREFIX)).sort().reverse()) {
    const older = await (await caches.open(name)).match(request);
    if (older) return older;
  }
  return undefined;
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.addAll([SHELL, ...PRECACHE].map(url => new Request(url, { cache: hashed(url) ? 'default' : 'no-cache' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => {
        const older = keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).sort();
        // Keep the newest older version (names start with the build time); remove the rest. Never FILES or MAP.
        return Promise.all(older.slice(0, -1).map(k => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

/** A photo, voice note or clip. Safari plays sound and video only from a server that answers with a piece at a time. */
async function keptFile(req) {
  const hit = await (await caches.open(FILES)).match(req.url);
  if (!hit) return new Response('', { status: 404 });
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  const headers = { 'Content-Type': hit.headers.get('Content-Type') || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'" };
  const blob = await hit.blob();
  if (!range || (!range[1] && !range[2])) return new Response(blob, { headers: { ...headers, 'Content-Length': String(blob.size) } });
  const from = range[1] ? Number(range[1]) : Math.max(0, blob.size - Number(range[2]));
  const to = range[1] && range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
  if (from > to) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${blob.size}` } });
  return new Response(blob.slice(from, to + 1, headers['Content-Type']), {
    status: 206,
    headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${blob.size}`, 'Content-Length': String(to - from + 1) },
  });
}

let mapSaves = 0;
/** A piece of the map (its address names its version, so it never changes): the kept one, or fetched and kept. */
async function mapPiece(event) {
  const cache = await caches.open(MAP);
  const url = event.request.url;
  // The style and the list of pieces do change: the newest, or without signal the last one.
  const changes = !/\.(pbf|png)$|\/fonts\//.test(new URL(url).pathname);
  const hit = await cache.match(url);
  if (hit && !changes) return hit;
  try {
    const res = await fetch(event.request);
    if (res.ok) {
      const copy = res.clone();
      event.waitUntil(
        cache
          .put(url, copy)
          .then(async () => {
            if (++mapSaves % 100) return;
            const keys = await cache.keys(); // oldest first
            await Promise.all(keys.slice(0, Math.max(0, keys.length - MAP_PIECES)).map(k => cache.delete(k)));
          })
          .catch(() => undefined), // no room: the map still shows, it just isn't kept
      );
    }
    return res;
  } catch (error) {
    if (hit) return hit;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === MAP_HOST) {
    event.respondWith(mapPiece(event));
    return;
  }
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  if (url.pathname.startsWith(SCOPE + '_files/')) {
    event.respondWith(keptFile(req));
    return;
  }
  // Any address is a screen of Wayfare.
  if (req.mode === 'navigate') {
    event.respondWith(saved(SHELL).then(hit => hit || fetch(req)));
    return;
  }
  // This helper is always checked with the server by the browser itself.
  if (url.pathname === SCOPE + 'sw.js') return;
  event.respondWith(
    saved(req).then(
      hit =>
        hit ||
        fetch(req).then(res => {
          // The map's code and the list of towns too: used once, they work without signal.
          if (res.ok && res.type === 'basic' && res.status === 200) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => undefined));
          }
          return res;
        }),
    ),
  );
});

/** A reminder that was tapped: Wayfare comes to the front on the page it is about. */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { url } = event.notification.data || {};
  const path = typeof url === 'string' && /^\/(?!\/)/.test(url) ? url : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async windows => {
      const open = windows.find(w => new URL(w.url).pathname.startsWith(SCOPE));
      if (!open) return self.clients.openWindow(SCOPE.slice(0, -1) + path);
      await open.focus();
      open.postMessage({ wayfare: 'notification', id: event.notification.tag, url: path });
    }),
  );
});
