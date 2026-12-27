// Independent cache version and asset URLs prevent a new HTML shell from
// running older JS under a service worker that has not activated yet.
const RELEASE = '10.0.0';
const CACHE = 'hub-v' + RELEASE.replaceAll('.', '-');
const VERSIONED = ['command-center.css','hub-design.css','command-center.js','hub-owner-links.js','hub-organization.js','github-live.css','github-live.js','subscriptions.js','subscriptions-ui.js','manifest.json'];
const FILES = ['./', './index.html', ...VERSIONED.map(f => './'+f+'?v='+RELEASE), './icon-192.png', './icon-512.png'];
// CacheStorage is shared by all applications on this origin (including GitHub Pages).
const ownsCache = name => /^hub-v\d+(?:(?:-\d+){1,2}|-subscriptions(?:-payment-history|-isolated-cache)?)?$/.test(name);
self.addEventListener('install', e => {
  // Do not populate the new offline cache from the browser's old HTTP cache.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f=>new Request(new URL(f,self.registration.scope),{cache:'reload'})))).then(() => self.skipWaiting()));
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
        const response = await fetch(e.request,{cache:"no-store"});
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
    const response = await fetch(e.request,{cache:"no-store"});
    if (response.ok) {
      try { await cache.put(e.request, response.clone()); } catch (_) {}
    }
    return response;
  })());
});
