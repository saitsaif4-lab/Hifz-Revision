// Keeps the app opening without a connection. Recitations still need one.
// Each release is stored as one complete set, so old and new files never mix. Raise the number with every release.
const SHELL = 'hifz-shell-3', BIG = 'hifz-engine-1';
const FILES = ['./', 'index.html', 'main.js', 'tracker.js', 'finder.js', 'player.js', 'asr-core.js', 'listener.js', 'quran.json', 'quran-font.css', 'vocab.json', 'ort.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
// A neighbouring app on the same address may isolate the first page load; the listener must then carry the same headers.
const iso = r => { const h = new Headers(r.headers); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hifz-') && n !== SHELL && n !== BIG).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (u.pathname.endsWith('ort.wasm')) return e.respondWith(caches.open(BIG).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  e.respondWith(caches.open(SHELL).then(c => c.match(e.request, { ignoreSearch: true })).then(m => m || fetch(e.request)).then(r => u.pathname.endsWith('listener.js') ? iso(r) : r));
});
