// Offline režim: aplikácia sa načíta aj bez signálu.
const CACHE = 'racing-v225';
const FILES = ['./', 'index.html', 'manifest.json','mc.js','mcui.js','cloud.js','vys.js','harm.js','qr.js','tablet.html','tablet.webmanifest','fb.js', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'ohvale.png', 'logo-tim.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE && !n.startsWith('ocr-')).map(n => caches.delete(n))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return; // mapa a písma idú cez internet
  // čítačka fotiek (veľké súbory, nemenia sa): z pamäte telefónu, inak raz stiahnuť
  if (u.pathname.includes('/ocr/')) { e.respondWith(caches.open('ocr-v1').then(c => c.match(e.request).then(r => r || fetch(e.request).then(n => { if (n.ok) c.put(e.request, n.clone()); return n; })))); return; }
  // najprv sieť (vždy najnovšia verzia), bez signálu z pamäte telefónu
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
