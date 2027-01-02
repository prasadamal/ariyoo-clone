/*
 * TwoTickets web (ariyoo.app/twotickets): the offline helper that makes the Home Screen app open at once.
 *
 * It keeps a copy of the app's own files: the page, the code, the fonts and icons. Nothing personal is
 * stored here: the TwoTickets API, Google and photos are on other sites and never pass through it, and
 * nothing the app shows (films, people, chats) is kept.
 *
 * It also shows notifications, for someone who switched them on (lib/webPush.web.ts), and opens what they are about.
 *
 * - Every address inside the app (/twotickets/, /twotickets/settings, /twotickets/chat/…) opens the saved page, so the app
 *   starts without waiting for the network, and links with an id work without help from the host.
 * - Code, fonts and pictures: the saved copy first; their names change with their content. A page of its own
 *   (google-callback.html) comes from the server, so its script needs an address that changes with its content too.
 * - A new version (scripts/build-web.mjs fills in VERSION and PRECACHE for each build) downloads in the
 *   background and takes over at once; open pages keep running until the next start or reload.
 *   The version before stays stored, for a page still open on it.
 */
const VERSION = '20270102T1227-7bf54e3271';
const PRECACHE = ["/twotickets/_expo/static/js/web/entry-b83e594bc796ab108ff18da94953148c.js","/twotickets/assets/assets/ariyoo-logo.fdb45d11060de59d3625db72173b1d49.png","/twotickets/assets/assets/brand-mark.ccfb18c1334bd1682282675182845dbe.png","/twotickets/assets/assets/squiggle.c682af7072c647c38d8dd0407497c22b.png","/twotickets/assets/assets/tmdb-logo.24e083d17104af7b4bcfb430f5db5b12.png","/twotickets/assets/pkg/@expo-google-fonts/fredoka/600SemiBold/Fredoka_600SemiBold.0d35a6ea0e41ec45c4081c268a279c88.woff2","/twotickets/assets/pkg/@expo-google-fonts/fredoka/700Bold/Fredoka_700Bold.36744798d5f72d12c3a142b83a6438a3.woff2","/twotickets/assets/pkg/@expo-google-fonts/inter/400Regular/Inter_400Regular.2a7b72fea41208b8466692ba0b360f58.woff2","/twotickets/assets/pkg/@expo-google-fonts/inter/500Medium/Inter_500Medium.8e5bafbb15315226c5a26fa9d1ecc3a9.woff2","/twotickets/assets/pkg/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.2e90987c2512eefbbae41c764dc08efa.woff2","/twotickets/assets/pkg/@expo-google-fonts/inter/700Bold/Inter_700Bold.bdd05163ea389b4006aa1b2103b68253.woff2","/twotickets/assets/pkg/@expo-google-fonts/space-grotesk/500Medium/SpaceGrotesk_500Medium.1d92100da654c5219df1bd3d92c5267f.woff2","/twotickets/assets/pkg/@expo-google-fonts/space-grotesk/600SemiBold/SpaceGrotesk_600SemiBold.f831341db776c17bbe7df28e76762874.woff2","/twotickets/assets/pkg/@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.55c1a883a021fef8d89a26bca205b602.woff2","/twotickets/assets/pkg/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.31e06ec0e4ad5a3008534e9a2a4bf8c7.woff2","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/twotickets/assets/pkg/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/twotickets/favicon.ico","/twotickets/google-callback.html","/twotickets/google-callback.js?v=cf57fc0659","/twotickets/icons/apple-touch-icon.png","/twotickets/icons/badge-96.png","/twotickets/icons/favicon-32.png","/twotickets/icons/icon-192.png","/twotickets/icons/splash.png","/twotickets/manifest.json","/twotickets/open-link.js","/twotickets/register-sw.js"];
const PREFIX = 'twotickets-app-';
const CACHE = PREFIX + VERSION;
const SCOPE = new URL(self.registration.scope).pathname; // "/twotickets/"
const SHELL = SCOPE + 'index.html';
// Names with a content hash (entry-<md5>.js, Inter_400Regular.<md5>.woff2) never change content.
const hashed = path => /[.-][0-9a-f]{20,}\.[a-z0-9]+$/.test(path);
// This version's copy, and only without one the version before's, for a page that is still open on it.
// (caches.match() by itself searches the oldest version first, so it kept opening the version before.)
const saved = request =>
  caches
    .open(CACHE)
    .then(cache => cache.match(request))
    .then(hit => hit || caches.match(request));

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
        // Keep the newest older version (names start with the build time); remove the rest.
        return Promise.all(older.slice(0, -1).map(k => caches.delete(k)));
      })
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;

  if (req.mode === 'navigate') {
    // Pages of their own (google-callback.html): the server's copy, the saved one offline.
    if (url.pathname.endsWith('.html') && url.pathname !== SHELL) {
      event.respondWith(fetch(req).catch(() => saved(url.pathname).then(hit => hit || Response.error())));
      return;
    }
    // Any other address is a screen of the app.
    event.respondWith(saved(SHELL).then(hit => hit || fetch(req)));
    return;
  }

  // This helper and its loader are always checked with the server by the browser itself.
  if (url.pathname === SCOPE + 'sw.js') return;

  event.respondWith(
    saved(req).then(
      hit =>
        hit ||
        fetch(req).then(res => {
          if (res.ok && res.type === 'basic' && hashed(url.pathname)) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

// Every push must show something: Safari takes the permission away from an app that stays silent.
self.addEventListener('push', event => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Unreadable: it still says that something is new.
  }
  const data = message.data || {};
  const show = self.registration.showNotification(message.title || 'TwoTickets', {
    body: message.body || 'Something new is waiting for you.',
    icon: SCOPE + 'icons/icon-192.png',
    badge: SCOPE + 'icons/badge-96.png',
    // A second message from the same person takes the place of the first, and makes itself heard again.
    tag: [data.event || 'news', data.fromUserId || data.peerId || ''].join(':'),
    renotify: true,
    data,
  });
  event.waitUntil(show.then(countOnIcon, countOnIcon));
});

// The number on the Home Screen icon. The app takes it away when someone looks (lib/webPush.web.ts).
async function countOnIcon() {
  if (!self.navigator.setAppBadge) return;
  const waiting = await self.registration.getNotifications();
  await self.navigator.setAppBadge(waiting.length || 1).catch(() => undefined);
}

// The screen it is about; the same list as lib/notificationTarget.ts.
function targetOf(data) {
  if (data.event === 'new_message' && typeof data.fromUserId === 'string') return 'chat/' + encodeURIComponent(data.fromUserId);
  if (data.event === 'new_match') return 'messages';
  if (data.event === 'challenge_answered' && data.kind === 'three') return 'friend-challenge';
  if (data.event === 'friend_request' || data.event === 'friend_accepted') return 'friends';
  if (data.event === 'list_film_out') return typeof data.code === 'string' ? 'list/?code=' + encodeURIComponent(data.code) : 'dating';
  if (data.event === 'daily_game') return 'home';
  return '';
}

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(openFrom(event.notification.data || {}));
});

async function openFrom(data) {
  const address = new URL(SCOPE + targetOf(data), self.location.origin).href;
  const pages = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(page => new URL(page.url).pathname.startsWith(SCOPE));
  const page = pages.find(p => p.focused) || pages.find(p => p.visibilityState === 'visible') || pages[0];
  if (!page) return self.clients.openWindow(address);
  await page.focus().catch(() => undefined);
  if (await told(page, data)) return;
  // The page didn't answer (still starting, or signed out): it opens at the address itself.
  return page.navigate(address).catch(() => self.clients.openWindow(address));
}

/** Asks the open app to go there, which keeps what is on screen. False without an answer. */
function told(page, data) {
  return new Promise(resolve => {
    const line = new MessageChannel();
    line.port1.onmessage = () => resolve(true);
    setTimeout(() => resolve(false), 1500);
    page.postMessage({ type: 'twotickets-open', data }, [line.port2]);
  });
}
