// Service worker: repeat visits open instantly and card art is served from disk.
//  - card art / card json (assets.everdraw.io): cache-first
//  - app files (js/css/views/assets): stale-while-revalidate
//  - index.html + boot.js: network-first (so deploys show up)
const V = 'ed-v3';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (!k.startsWith(V)) await caches.delete(k);
  await self.clients.claim();
})()));
const put = async (cache, req, res) => { try { if (res && (res.ok || res.type === 'opaque')) await (await caches.open(cache)).put(req, res.clone()); } catch (e) {} return res; };
const cacheFirst = async (req, cache) => (await caches.match(req)) || put(cache, req, await fetch(req));
const swr = async (req, cache) => {
  const hit = await caches.match(req);
  const net = fetch(req).then(r => put(cache, req, r)).catch(() => hit);
  return hit || net;
};
const netFirst = async (req, cache) => { try { return await put(cache, req, await fetch(req)); } catch (e) { const hit = await caches.match(req); if (hit) return hit; throw e; } };
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname === 'assets.everdraw.io') {
    // <img> loads are cached as OPAQUE responses; handing one of those to a script's fetch() (the Download images tool) is a
    // network error, so scripted image reads skip the cache and go straight to the network (JSON stays cache-first).
    if (req.mode === 'cors' && /\.(png|jpe?g|webp|gif|svg)$/i.test(u.pathname)) return;
    return e.respondWith(cacheFirst(req, V + '-img'));
  }
  if (u.origin !== location.origin) return;
  if (req.mode === 'navigate' || u.pathname.endsWith('/js/boot.js') || u.pathname.endsWith('/sw.js')) return e.respondWith(netFirst(req, V + '-app'));
  e.respondWith(swr(req, V + '-app'));
});
