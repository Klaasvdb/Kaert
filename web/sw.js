/* Service worker van Kaert: de app zelf staat in de cache, zodat hij in de winkel ook zonder internet opent.
   De kaarten zelf staan in localStorage (app.js). Alles onder api/ gaat altijd naar het netwerk.
   Alle paden zijn relatief, zodat de app ook in een submap werkt (bv. GitHub Pages). */
const VERSIE = 'kaert-v4';
const BASIS = self.registration.scope;
const SCHIL = ['./', 'app.js', 'app.css', 'config.js', 'manifest.webmanifest', 'icoon-192.png', 'icoon-512.png', 'icoon-180.png',
  'lib/bwip-js-min.js', 'lib/zxing.min.js'].map((p) => new URL(p, BASIS).href);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIE).then((c) => c.addAll(SCHIL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== VERSIE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Alleen echte antwoorden van onze eigen server bewaren, nooit een doorverwijzing naar een loginpagina.
function goed(r) { return r && r.ok && r.type === 'basic' && !r.redirected; }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || !url.href.startsWith(BASIS) || url.pathname.includes('/api/')) return;
  const sleutel = req.mode === 'navigate' ? BASIS : url.origin + url.pathname;
  e.respondWith(caches.open(VERSIE).then(async (c) => {
    const bewaard = await c.match(sleutel);
    const netwerk = fetch(req).then((r) => {
      if (goed(r)) c.put(sleutel, r.clone());
      return r;
    }).catch(() => null);
    if (bewaard) { e.waitUntil(netwerk); return bewaard; }   // snel: eerst uit de cache, op de achtergrond bijwerken
    const r = await netwerk;
    return r || new Response('Offline en nog niet bewaard. Open de app één keer met internet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});
