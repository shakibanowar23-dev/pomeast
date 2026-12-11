'use strict';
/* POM-EAST PWA service worker: cache-first app shell; CSV sync traffic is never cached. */
const CACHE_NAME = 'pomeast-v34';
const PRECACHE = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'manifest.json',
  'fallback-data.json',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/login-logo.png',
  'icons/icon-maskable-512.png',
  'images/gallery_dc_luna.jpg',
  'images/gallery_saidul_9547.jpg',
  'images/gallery_demra_campus.jpg',
  'images/dev_anowar.jpg',
  'images/img_welcome_example.jpg',
  'fonts/noto_sans_bengali.ttf',
  'fonts/plus_jakarta_sans.ttf',
  'fonts/space_grotesk.ttf'
];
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
