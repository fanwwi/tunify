const CACHE_VERSION = 'tunify-shell-v4';
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(STATIC_ASSETS)).catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

function shouldNeverCache(request, url) {
  if (request.method !== 'GET') return true;
  if (request.headers.has('range')) return true;
  if (request.destination === 'audio' || request.destination === 'video') return true;

  // Never cache audio streams, auth endpoints, API calls, or external media hosts
  const path = url.pathname.toLowerCase();
  if (path.startsWith('/api/')) return true;
  if (path.startsWith('/socket.io')) return true;
  if (/\.(mp3|m4a|wav|ogg|flac|aac|webm)$/i.test(path)) return true;
  if (url.origin !== self.location.origin) return true;

  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (shouldNeverCache(request, url)) {
    return;
  }

  // Static Next.js build assets & icons: Stale-While-Revalidate
  if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        const fetchPromise = fetch(request)
          .then((response) => {
            if (response && response.status === 200) {
              cache.put(request, response.clone());
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      }),
    );
    return;
  }

  // Navigation requests: Network-first with cache fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((res) => res || caches.match('/home'))),
    );
  }
});
