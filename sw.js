const CACHE_PREFIX = 'stpu-cache-';
const CACHE_NAME = CACHE_PREFIX + 'v15';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.js',
  './telur.js',
  './telur.css',
  './tema.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
];
const SHELL_URLS = new Set(ASSETS_TO_CACHE.map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', function(event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS_TO_CACHE.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', function(event) {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  url.search = '';
  if (!SHELL_URLS.has(url.href)) return;

  // Rangkaian dahulu supaya index.html dan app.js sentiasa sepadan; cache hanya untuk luar talian.
  event.respondWith(fetch(event.request).catch(() => caches.open(CACHE_NAME).then(cache => cache.match(url.href)).then(res => res || Response.error())));
});
