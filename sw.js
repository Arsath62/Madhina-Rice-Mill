/*
 * Service worker: makes the app open with no internet, and - just as
 * important - actually picks up new versions when they are published.
 *
 * An earlier version was cache-first for everything. The result was that a
 * deploy could land and the phone would keep running the old copy for days,
 * which looks exactly like "the update did not go through". The strategy is
 * therefore split:
 *
 *   * the page shell (HTML) is NETWORK-FIRST, so a new index.html is picked
 *     up the moment there is signal, with the cached copy as the offline
 *     fallback;
 *   * static assets are cache-first but keyed by CACHE_NAME, which is bumped
 *     on every release, so a new release means new URLs and a fresh cache;
 *   * a "skip-waiting" message lets the page activate an update at once
 *     instead of waiting for every tab to close.
 */
var CACHE_NAME = 'madhina-rice-mill-v12';

var SHELL = [
  './',
  './index.html',
  './styles.css?v=12',
  './calc.js?v=12',
  './pdf.js?v=12',
  './app.js?v=12',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      // addAll rejects the whole install if one file 404s; add individually so
      // a missing optional asset cannot break offline mode.
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {
          return null;
        });
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('message', function (event) {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

function isShellRequest(request, url) {
  if (request.mode === 'navigate') return true;
  return /\/index\.html$/.test(url.pathname) || url.pathname.slice(-1) === '/';
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;

  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // never touch other hosts

  // ---- the page itself: network first, cache as the offline fallback ----
  if (isShellRequest(req, url)) {
    event.respondWith(
      fetch(req).then(function (response) {
        if (response && response.status === 200) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return response;
      }).catch(function () {
        return caches.match(req).then(function (cached) {
          return cached || caches.match('./index.html');
        });
      })
    );
    return;
  }

  // ---- assets: cache first (they are versioned by URL) ----
  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) return cached;

      return fetch(req).then(function (response) {
        if (response && response.status === 200 && response.type === 'basic') {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(req, copy); });
        }
        return response;
      }).catch(function () {
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    })
  );
});
