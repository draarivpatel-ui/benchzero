// Offline cache for BenchZero. Every path is relative to this file, so the app works at any
// subpath (for example /benchzero/). Stale-while-revalidate: serve the cache, refresh it quietly.
// Runtime caching is limited to the shipped public asset list below, keyed canonically without
// query strings. Arbitrary same-origin responses are never stored.
const CACHE = 'benchzero-v7';
const FILES = [
  './',
  './index.html',
  './stats.html',
  './styles.css',
  './icon.svg',
  './manifest.webmanifest',
  './fonts/benchzero-segment.woff2',
  './src/app.js',
  './src/audio.js',
  './src/bridge.js',
  './src/compute.js',
  './src/faults.js',
  './src/fft.js',
  './src/mna.js',
  './src/presets.js',
  './src/schematic.js',
  './src/scope.js',
  './src/serialize.js',
  './src/sha256.js',
  './src/stats-app.js',
  './src/stats-io.js',
  './src/stats-lab.js',
  './src/theory.js',
  './src/units.js',
  './src/waves.js',
  './src/worker.js',
];

const BASE = self.registration ? self.registration.scope : new URL('./', self.location.href).href;
const assetKey = (file) => new URL(file, BASE).href;
const KNOWN_ASSETS = new Set(FILES.map(assetKey));
const INDEX_KEY = assetKey('./index.html');

function cacheKeyFor(req) {
  if (req.method !== 'GET') return null;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return null;
  url.hash = '';
  url.search = '';
  return KNOWN_ASSETS.has(url.href) ? url.href : null;
}

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('benchzero-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const key = cacheKeyFor(req);
  if (!key) return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(key);
      const net = fetch(req)
        .then(async (res) => {
          if (res && res.ok) await cache.put(key, res.clone());
          return res;
        })
        .catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      const res = await net;
      return res || (req.mode === 'navigate' ? cache.match(INDEX_KEY) : Response.error());
    }),
  );
});
