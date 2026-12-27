'use strict';
/* DMP PWA service worker: cache-first app shell. CSV sync traffic is never
   cached, except the phonebook tab CSV: network-first with a runtime-cache
   fallback so the Sheet phonebook also opens offline (app reads/writes the
   same entry; bundled phonebook.json.gz remains the first-run fallback). */
const CACHE_NAME = 'pomeast-v76';
const PRECACHE = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.json',
  'fallback-data.json',
  'phonebook.json.gz',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/login-logo.png',
  'icons/bp-loading.jpg',
  'icons/icon-maskable-512.png',
  'images/gallery_dc_luna.jpg',
  'images/gallery_saidul_9547.jpg',
  'images/gallery_demra_campus.jpg',
  'images/dev_anowar.jpg',
  'images/img_welcome_example.jpg',
  'images/profile-bg.png',
  'images/profile-bg-dark.png',
  'fonts/noto_sans_bengali.ttf',
  'fonts/noto_serif_bengali_regular.ttf',
  'fonts/noto_serif_bengali_bold.ttf',
  'fonts/plus_jakarta_sans.ttf',
  'fonts/space_grotesk.ttf'
];
const PHONEBOOK_CSV_GID = '1612131966';
function isPhonebookCsv(url) {
  return url.search.includes('gid=' + PHONEBOOK_CSV_GID);
}
function phonebookCacheKey(url) {
  return url.origin + url.pathname + '?format=csv&gid=' + PHONEBOOK_CSV_GID;
}
function isCsvRequest(url) {
  return url.hostname.endsWith('google.com') ||
    url.hostname.endsWith('googleusercontent.com') ||
    url.pathname.endsWith('.csv') ||
    url.search.includes('output=csv') ||
    url.search.includes('format=csv');
}
self.addEventListener('install', (event) => {
  /* No auto skipWaiting: updates wait until the page shows the
     "নতুন সংস্করণ এসেছে" banner and the user taps Refresh. */
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE))
  );
});
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (isCsvRequest(url)) {
    if (isPhonebookCsv(url)) {
      const key = phonebookCacheKey(url);
      event.respondWith(
        fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(key, copy)).catch(() => {});
          }
          return res;
        }).catch(() => caches.match(key).then((cached) => {
          if (cached) return cached;
          throw new Error('phonebook csv offline, no cache');
        }))
      );
      return;
    }
    event.respondWith(fetch(req));
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('index.html').then((cached) => cached || fetch(req))
    );
    return;
  }
  if (url.origin === self.location.origin) {
    /* Stage 14 (data/battery): images/fonts/icons are
       cache-first — they only change with a release, which
       bumps CACHE_NAME. Before, stale-while-revalidate
       re-downloaded every cached asset (app shell, fonts,
       gallery photos) on every open. Code/data (html/js/css/
       json) keeps stale-while-revalidate so updates and the
       update banner behave exactly as before. */
    if (/\.(?:jpg|jpeg|png|webp|svg|ico|ttf|woff2?)$/i.test(url.pathname)) {
      event.respondWith(
        caches.match(req).then((cached) => cached || fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        }))
      );
      return;
    }
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
  }
});
