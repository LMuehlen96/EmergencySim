// Offline-Cache für den Hub (Cache-first, neue Version = neuer Cache-Name)
const CACHE = 'em-hub-0.8.10';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'core.js', 'review.js', 'qr.js', 'qr-ui.js', 'qr-lib/index.js', 'qr-lib/decode.js', 'trust.js', 'em-bridge.js', 'manifest.webmanifest', 'icon.svg', 'icon-512.png', 'apple-touch-icon.png', 'favicon.ico', 'corwerk-weiss.svg', 'corwerk-navy.svg', 'schrift/barlow-condensed.woff2'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});
