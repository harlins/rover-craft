/* Service worker. vite.config.ts fills in VERSION and FILES at build time. */
const VERSION = '__VERSION__';
const FILES = __FILES__;
// GitHub Pages shares one origin between all of a user's projects, so only touch our own caches.
const PREFIX = 'rover-craft-';
const CACHE = PREFIX + VERSION;

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  // Pages come from the network first, so a new release shows up on the next visit.
  if (request.mode === 'navigate') e.respondWith(fetch(request).catch(() => caches.open(CACHE).then((c) => c.match('./'))));
  // Everything else has a hashed name or belongs to this version.
  else e.respondWith(caches.open(CACHE).then((c) => c.match(request)).then((hit) => hit ?? fetch(request)));
});
