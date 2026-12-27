// Praca offline: kod najpierw z sieci (szybkie aktualizacje), duże pliki najpierw z pamięci.
const SHELL = 'shell-v1', BIG = 'big-v1';
const CORE = ['./', 'css/app.css', 'manifest.webmanifest', 'icons/icon-192.png', 'vendor/vision_bundle.mjs', 'vendor/mediabunny.min.mjs',
  ...['app', 'analyze', 'exercises', 'overlay', 'pose', 'report', 'store', 'video'].map(f => `js/${f}.js`),
  ...['barlow', 'barlow-condensed'].flatMap(f => (f === 'barlow' ? [400, 600] : [600, 700]).flatMap(w => ['latin', 'latin-ext'].map(s => `vendor/fonts/${f}-${s}-${w}-normal.woff2`)))];
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== SHELL && n !== BIG).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const big = /\/(models|vendor\/wasm)\//.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(big ? BIG : SHELL);
    if (big) { const hit = await c.match(e.request); if (hit) return hit; }
    try {
      const r = await fetch(e.request);
      if (r.status === 200) { const copy = r.clone(); e.waitUntil(c.put(e.request, copy).catch(() => {})); }
      return r;
    } catch (err) { const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit; throw err; }
  })());
});
