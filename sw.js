// ILAI Voz: guarda la app, sus audios y la voz en el teléfono para que funcione sin internet.
const CACHE = 'ilaivoz-v6';
const BIG = 'ilaivoz-voz-v1'; // modelo de voz y motor (pesados, no cambian)
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'audio/index.json', 'audio-v3/index.json', 'voz.js', 'vendor/piper_phonemize.mjs', 'vendor/ort.wasm.min.js'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(FILES);
    for (const u of ['audio/index.json', 'audio-v3/index.json']) {
      try {
        const idx = await (await fetch(u)).json();
        await c.addAll([...new Set(Object.values(idx))]);
      } catch (err) { /* sin audios: la app usa otra voz */ }
    }
  })());
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== BIG).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Archivos pesados y audios: primero la copia guardada (no se vuelven a descargar).
  if (/\/(models|vendor|audio|audio-v3)\/[^/]+\.(onnx|json|wasm|data|mp3)$/.test(url.pathname) && !url.pathname.endsWith('index.json')) {
    const store = /\/(models|vendor)\//.test(url.pathname) ? BIG : CACHE;
    e.respondWith(caches.open(store).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    }));
    return;
  }
  // Lo demás: primero internet (para recibir mejoras); sin internet, la copia guardada.
  e.respondWith(
    fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(k => k.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
