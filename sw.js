const CACHE = 'hub-v9-8';
const FILES = ['./', './index.html', './command-center.css', './hub-design.css', './command-center.js', './hub-owner-links.js', './hub-organization.js', './github-live.css', './github-live.js', './subscriptions.js', './subscriptions-ui.js', './manifest.json', './icon-192.png', './icon-512.png'];
// CacheStorage is shared by all applications on this origin (including GitHub Pages).
const ownsCache = name => /^hub-v\d+(?:-\d+|-subscriptions(?:-payment-history|-isolated-cache)?)?$/.test(name);
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE && ownsCache(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (e.request.mode === 'navigate') {
      try {
        const response = await fetch(e.request);
        if (response.ok) {
          try { await cache.put('./index.html', response.clone()); } catch (_) {}
        }
        return response;
      } catch (_) {
        return cache.match('./index.html');
      }
    }
    const cached = await cache.match(e.request);
    if (cached) return cached;
    const response = await fetch(e.request);
    if (response.ok) {
      try { await cache.put(e.request, response.clone()); } catch (_) {}
    }
    return response;
  })());
});
