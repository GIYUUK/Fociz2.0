// meteo.exe — service worker
// - l'interface est mise en cache : l'app s'ouvre même sans réseau
// - la météo passe d'abord par le réseau ; sans réseau on sert la dernière réponse connue
const SHELL = 'meteo-shell-v1';
const DATA = 'meteo-data-v1';
const FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg',
               './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== DATA).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // prévisions : réseau d'abord, une seule entrée par lieu
  if (url.hostname === 'api.open-meteo.com'){
    const key = url.origin + url.pathname + '?lat=' + url.searchParams.get('latitude') + '&lon=' + url.searchParams.get('longitude');
    e.respondWith((async () => {
      const cache = await caches.open(DATA);
      try{
        const res = await fetch(req);
        if (res.ok) cache.put(key, res.clone());
        return res;
      }catch(err){
        const hit = await cache.match(key);
        if (!hit) throw err;
        const h = new Headers(hit.headers); h.set('x-meteo-cache', '1');
        return new Response(await hit.blob(), { status: 200, headers: h });
      }
    })());
    return;
  }

  // police : cache d'abord
  if (url.hostname === 'cdn.jsdelivr.net'){
    e.respondWith(caches.open(SHELL).then(async c => (await c.match(req)) ||
      fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }

  // fichiers de l'app : réseau d'abord (pour les mises à jour), cache sinon
  if (url.origin === location.origin){
    e.respondWith(fetch(req).then(r => {
      if (r.ok){ const copy = r.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
      return r;
    }).catch(() => caches.match(req).then(r => r || caches.match('./index.html'))));
  }
});
