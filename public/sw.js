// Enkel service worker: appens skall caches, API går alltid mot nett.
const CACHE = 'toppe-drift-v15';
const SHELL = ['/', '/index.html', '/style.css?v=14', '/app.js?v=14', '/i18n.js?v=14', '/icon.svg', '/manifest.webmanifest', '/fonts/lexend-latin-400-normal.woff2', '/fonts/lexend-latin-600-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Nett først, cache som reserve når det er dårlig dekning i tunnelen.
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request).then((r) => r || caches.match('/index.html')))
  );
});
