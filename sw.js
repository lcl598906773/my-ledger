'use strict';

const CACHE_NAME = 'ledger-web-v13';
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css?v=13',
  './manifest.webmanifest',
  './js/core.js?v=13',
  './js/store.js?v=13',
  './js/sync.js?v=13',
  './js/app.js?v=13',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL_ASSETS.map((assetUrl) =>
            fetch(new Request(assetUrl, { cache: 'reload' })).then((res) => {
              if (!res || !res.ok) {
                throw new Error(`Failed to precache ${assetUrl}`);
              }
              return cache.put(assetUrl, res);
            })
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Never intercept or cache GitHub API / Gist raw requests or cross-origin traffic
  if (
    url.origin !== self.location.origin ||
    url.hostname === 'api.github.com' ||
    url.hostname === 'gist.githubusercontent.com'
  ) {
    return;
  }

  const isNavigate = req.mode === 'navigate';
  const fetchReq = isNavigate
    ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : req;

  // Network-first with cache fallback so updates apply promptly while still working offline
  event.respondWith(
    fetch(fetchReq)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          const cacheKey = isNavigate ? './index.html' : req;
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((cached) => cached || caches.match('./index.html')))
  );
});
