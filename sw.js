// Keeps the app opening without a connection. Recitations still need one.
const SHELL = 'hifz-shell-1', BIG = 'hifz-engine-1';
const FILES = ['./', 'index.html', 'app.js', 'check.js', 'asr-core.js', 'listener.js', 'quran.json', 'quran-font.css', 'vocab.json', 'ort.js', 'manifest.webmanifest', 'icon-192.png'];
// A neighbouring app on the same address may isolate the first page load; the listener must then carry the same headers.
const iso = r => { const h = new Headers(r.headers); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin'); return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h }); };
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('hifz-') && n !== SHELL && n !== BIG).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  if (u.pathname.endsWith('ort.wasm')) return e.respondWith(caches.open(BIG).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  // Newest version first, saved copy when offline or slow.
  const out = r => u.pathname.endsWith('listener.js') ? iso(r) : r;
  e.respondWith(caches.open(SHELL).then(async c => {
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }), old = await c.match(e.request, { ignoreSearch: true });
    if (!old) return net; return Promise.race([net.catch(() => old), new Promise(ok => setTimeout(() => ok(old), 3000))]);
  }).then(out));
});
