/* Offline-first service worker for TapRight.
 * Same-origin GET requests only; never touches third-party hosts or caches analytics/feedback endpoints.
 */
const CACHE = '__TR_CACHE__';
const PRECACHE = __TR_PRECACHE__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache analytics, feedback, stats, or sign-in endpoints.
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/rotating') return;
  if (url.pathname.startsWith('/signin')) return;
  // Store files are refreshed monthly and fetched by map square: leave them to the browser's own HTTP cache.
  if (url.pathname.startsWith('/stores/')) return;

  // Quarterly rotating categories: serve cached copy immediately offline, refresh in background when online.
  if (url.pathname === '/api/rotating') {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cache.match(req)),
      ),
    );
    return;
  }

  // HTML navigation: try network first for fresh deploys, fall back to cached app shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && url.pathname === '/') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match('/'))),
    );
    return;
  }

  // Hashed build assets and static files: cache-first with network fallback.
  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
