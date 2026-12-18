/*
 * TwoTickets web (ariyoo.app/kando): the offline helper that makes the Home Screen app open at once.
 *
 * It keeps a copy of the app's own files: the page, the code, the fonts and icons. Nothing personal is
 * stored here: the TwoTickets API, Google and photos are on other sites and never pass through it, and
 * nothing the app shows (films, people, chats) is kept.
 *
 * - Every address inside the app (/kando/, /kando/settings, /kando/chat/…) opens the saved page, so the app
 *   starts without waiting for the network, and links with an id work without help from the host.
 * - Code, fonts and pictures: the saved copy first; their names change with their content.
 * - A new version (scripts/build-web.mjs fills in VERSION and PRECACHE for each build) downloads in the
 *   background and takes over at once; open pages keep running until the next start or reload.
 *   The version before stays stored, for a page still open on it.
 */
const VERSION = '20261218T1103-f5a19d46c1';
const PRECACHE = ["/kando/_expo/static/js/web/entry-0cdccb64592a9358b2ff3deb3b4814c1.js","/kando/assets/assets/ariyoo-logo.fdb45d11060de59d3625db72173b1d49.png","/kando/assets/assets/brand-mark.ccfb18c1334bd1682282675182845dbe.png","/kando/assets/assets/squiggle.c682af7072c647c38d8dd0407497c22b.png","/kando/assets/pkg/@expo-google-fonts/fredoka/600SemiBold/Fredoka_600SemiBold.0d35a6ea0e41ec45c4081c268a279c88.woff2","/kando/assets/pkg/@expo-google-fonts/fredoka/700Bold/Fredoka_700Bold.36744798d5f72d12c3a142b83a6438a3.woff2","/kando/assets/pkg/@expo-google-fonts/inter/400Regular/Inter_400Regular.2a7b72fea41208b8466692ba0b360f58.woff2","/kando/assets/pkg/@expo-google-fonts/inter/500Medium/Inter_500Medium.8e5bafbb15315226c5a26fa9d1ecc3a9.woff2","/kando/assets/pkg/@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.2e90987c2512eefbbae41c764dc08efa.woff2","/kando/assets/pkg/@expo-google-fonts/inter/700Bold/Inter_700Bold.bdd05163ea389b4006aa1b2103b68253.woff2","/kando/assets/pkg/@expo-google-fonts/space-grotesk/500Medium/SpaceGrotesk_500Medium.1d92100da654c5219df1bd3d92c5267f.woff2","/kando/assets/pkg/@expo-google-fonts/space-grotesk/600SemiBold/SpaceGrotesk_600SemiBold.f831341db776c17bbe7df28e76762874.woff2","/kando/assets/pkg/@expo-google-fonts/space-grotesk/700Bold/SpaceGrotesk_700Bold.55c1a883a021fef8d89a26bca205b602.woff2","/kando/assets/pkg/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.31e06ec0e4ad5a3008534e9a2a4bf8c7.woff2","/kando/assets/pkg/expo-router/assets/react-navigation/elements/back-icon-mask.0a328cd9c1afd0afe8e3b1ec5165b1b4.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/back-icon.35ba0eaec5a4f5ed12ca16fabeae451d.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@2x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@3x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/clear-icon.c94f6478e7ae0cdd9f15de1fcb9e5e55@4x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@2x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@3x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/close-icon.808e1b1b9b53114ec2838071a7e6daa7@4x.png","/kando/assets/pkg/expo-router/assets/react-navigation/elements/search-icon.286d67d3f74808a60a78d3ebf1a5fb57.png","/kando/favicon.ico","/kando/google-callback.html","/kando/google-callback.js","/kando/icons/apple-touch-icon.png","/kando/icons/favicon-32.png","/kando/icons/icon-192.png","/kando/icons/splash.png","/kando/manifest.json","/kando/register-sw.js"];
const PREFIX = 'twotickets-app-';
const CACHE = PREFIX + VERSION;
const SCOPE = new URL(self.registration.scope).pathname; // "/kando/"
const SHELL = SCOPE + 'index.html';
// Names with a content hash (entry-<md5>.js, Inter_400Regular.<md5>.woff2) never change content.
const hashed = path => /[.-][0-9a-f]{20,}\.[a-z0-9]+$/.test(path);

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
      event.respondWith(fetch(req).catch(() => caches.match(url.pathname).then(hit => hit || Response.error())));
      return;
    }
    // Any other address is a screen of the app.
    event.respondWith(caches.match(SHELL).then(hit => hit || fetch(req)));
    return;
  }

  // This helper and its loader are always checked with the server by the browser itself.
  if (url.pathname === SCOPE + 'sw.js') return;

  event.respondWith(
    caches.match(req).then(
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
