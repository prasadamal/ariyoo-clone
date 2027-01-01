/*
 * Wayfare web (ariyoo.app/wayfare/app): the offline helper.
 *
 * - Wayfare's own files (the page, the code, the icons): a copy is kept, so it opens at once and without signal.
 *   A new version (scripts/build-web.mjs fills in VERSION and PRECACHE for each build) downloads in the background.
 * - Photos, voice notes and clips of the journal: they are kept in this browser only (src/web/fileSystem.ts) and have
 *   addresses under _files/, which this helper answers. They never go to the network from here.
 * - The map: the pieces that were looked at are kept, so a map opened before still shows without signal.
 * - Photos of the journal that are only in the account (added on another phone): each is downloaded once and kept, so it
 *   shows at once the next time, also without signal. They go with the journals (src/lib/seenPictures.web.ts).
 *
 * Everything else from Wayfare's server, and Google, weather and rates, are other sites and never pass through here.
 */
const VERSION = '20270101T0105-4e43e17611';
const PRECACHE = ["/wayfare/app/_expo/static/js/web/html2canvas-pro-f70c27c5730f88e7020420da04585fd5.js","/wayfare/app/_expo/static/js/web/index-863fa8cc4254641b4061bc8358e53a79.js","/wayfare/app/_expo/static/js/web/journalWorker-1ef08efd383ea26fc3097635d988abc0.js","/wayfare/app/_expo/static/js/web/redraw-9444b24641004452f0a89d5fb27c3539.js","/wayfare/app/assets/assets/ariyoo-logo.fdb45d11060de59d3625db72173b1d49.png","/wayfare/app/assets/assets/covers/beach-cafe.fc6d417d50e103d58cc9fa9285cab8b9.jpg","/wayfare/app/assets/assets/covers/beach.db0f646170886aef3f07a6ed50e685ba.jpg","/wayfare/app/assets/assets/covers/heritage.d079f9f2607e120813af2bf809545a3a.jpg","/wayfare/app/assets/assets/covers/islands.a4c2bd23ef6319283711a81cdeaac6e0.jpg","/wayfare/app/assets/assets/covers/market.3bb107e5d7a52bc6d210b6f5ba497125.jpg","/wayfare/app/assets/assets/covers/mountains.d3dd445d84f280e3f53ac7827ee369c1.jpg","/wayfare/app/assets/assets/covers/road.83db4dba6de8a0e1071c05a27195f60e.jpg","/wayfare/app/assets/assets/covers/sunset-road.588f8ebcc7fd5b9c6204bb18de1fd9c8.jpg","/wayfare/app/assets/assets/covers/trek.9c6f69189cc46eb3a77776d2ec74b8e2.jpg","/wayfare/app/assets/assets/covers/world.5115ae3601eb62a0867460baa189231d.jpg","/wayfare/app/assets/assets/logo-mark.e0ad6edae7c4b109307001ac026f140b.png","/wayfare/app/assets/pkg/@expo-google-fonts/kalam/300Light/Kalam_300Light.ab02ba9649496d704bf08f0070e7ba8e.woff2","/wayfare/app/assets/pkg/@expo-google-fonts/kalam/400Regular/Kalam_400Regular.fa8d3dafa4291c7098c8615b7b02331d.woff2","/wayfare/app/assets/pkg/@expo-google-fonts/kalam/700Bold/Kalam_700Bold.824d008352ef3cbbd3ea5bcc3b395b95.woff2","/wayfare/app/assets/pkg/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/MaterialCommunityIcons.9320a02fea80700417ee099e17e9ccdb.woff2","/wayfare/app/assets/pkg/expo-router/assets/arrow_down.017bc6ba3fc25503e5eb5e53826d48a8.png","/wayfare/app/assets/pkg/expo-router/assets/error.d1ea1496f9057eb392d5bbf3732a61b7.png","/wayfare/app/assets/pkg/expo-router/assets/file.19eeb73b9593a38f8e9f418337fc7d10.png","/wayfare/app/assets/pkg/expo-router/assets/forward.d8b800c443b8972542883e0b9de2bdc6.png","/wayfare/app/assets/pkg/expo-router/assets/pkg.ab19f4cbc543357183a20571f68380a3.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/wayfare/app/assets/pkg/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/wayfare/app/assets/pkg/expo-router/assets/sitemap.412dd9275b6b48ad28f5e3d81bb1f626.png","/wayfare/app/assets/pkg/expo-router/assets/unmatched.20e71bdf79e3a97bf55fd9e164041578.png","/wayfare/app/assets/pkg/expo-sqlite/web/wa-sqlite/wa-sqlite.7ca566fbbc2ec2a172c5aefa63a20f4b.wasm","/wayfare/app/data/towns.json","/wayfare/app/icons/apple-touch-icon.png","/wayfare/app/icons/favicon-48.png","/wayfare/app/icons/icon-192.png","/wayfare/app/icons/splash.png","/wayfare/app/manifest.json","/wayfare/app/open-link.js","/wayfare/app/photo-worker.js","/wayfare/app/register-sw.js"];
const PREFIX = 'wayfare-app-';
const CACHE = PREFIX + VERSION;
const FILES = 'wayfare-files'; // the same name in src/web/fileSystem.ts
const MAP = 'wayfare-map';
const MAP_HOST = 'https://tiles.openfreemap.org';
const MAP_PIECES = 1500;
const SEEN = 'wayfare-seen-photos'; // the same name in src/lib/seenPictures.web.ts
const SEEN_PHOTOS = 300; // about 100 MB
// A private address carries a pass (?token=…) that is new every time; the part before it is the photo's own.
const CLOUD_PHOTO = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/sign\/entry-media\//;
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
            await atMost(cache, MAP_PIECES);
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

/** The most recently kept `most` of a store; the oldest go. */
async function atMost(cache, most) {
  const keys = await cache.keys(); // oldest first
  await Promise.all(keys.slice(0, Math.max(0, keys.length - most)).map(k => cache.delete(k)));
}

// Photos being downloaded now. The same one is often wanted twice at once: on the cover and in its moment.
const onTheWay = new Map();
/** A photo from the account: the kept one, or fetched and kept. Its content never changes. */
async function seenPhoto(event) {
  const address = event.request.url;
  const own = address.split('?')[0];
  const cache = await caches.open(SEEN).catch(() => null);
  const kept = async () => cache?.match(own);
  const hit = await kept();
  if (hit) return hit;
  if (onTheWay.has(own)) {
    await onTheWay.get(own);
    const now = await kept();
    if (now) return now;
  }
  // Asked for in the open way: of what a picture asks for by itself, nobody could tell here whether it is one.
  const coming = fetch(address, { mode: 'cors', credentials: 'omit' });
  const stored = coming
    .then(async res => {
      if (!cache || !res.ok || !/^image\//.test(res.headers.get('content-type') || '')) return;
      await cache.put(own, res.clone());
      await atMost(cache, SEEN_PHOTOS);
    })
    .catch(() => undefined) // no room: it still shows, it just isn't kept
    .finally(() => onTheWay.get(own) === stored && onTheWay.delete(own));
  onTheWay.set(own, stored);
  event.waitUntil(stored);
  return coming;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.destination === 'image' && CLOUD_PHOTO.test(req.url)) {
    event.respondWith(seenPhoto(event));
    return;
  }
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

/** News from Wayfare. Every push must show something: Safari takes the permission away from an app that stays silent. */
self.addEventListener('push', event => {
  let news = {};
  try {
    news = event.data.json();
  } catch {
    // Unreadable: it still says that something is new.
  }
  event.waitUntil(
    self.registration.showNotification(news.title || 'Wayfare', {
      body: news.body || 'Something is new in Wayfare.',
      icon: SCOPE + 'icons/icon-192.png',
      badge: SCOPE + 'icons/favicon-48.png',
      tag: 'wayfare-news', // a newer one takes the place of the last
      renotify: true,
    }),
  );
});

/** A reminder that was tapped: Wayfare comes to the front on the page it is about. */
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { url } = event.notification.data || {};
  const page = typeof url === 'string' && /^\/(?!\/)/.test(url) ? url : null; // news is about none: it only opens Wayfare
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async windows => {
      const open = windows.find(w => new URL(w.url).pathname.startsWith(SCOPE));
      if (!open) return self.clients.openWindow(SCOPE.slice(0, -1) + (page || '/'));
      await open.focus();
      if (page) open.postMessage({ wayfare: 'notification', id: event.notification.tag, url: page });
    }),
  );
});
