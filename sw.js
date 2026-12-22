// Keeps Drillbook working with no connection. The page is fetched fresh when online; files with a version in their name never change.
const CACHE = 'drillbook-1ef92bedba', FILES = ["./", "index.html", "app.e9428b4da3.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "assets/coach.bin?v=1e6d70a865", "assets/clips.bin?v=1e6d70a865", "assets/thumbs.webp?v=1e6d70a865", "assets/skin.webp?v=1e6d70a865", "assets/hair.webp?v=1e6d70a865", "assets/brows.webp?v=1e6d70a865", "assets/lashes.webp?v=1e6d70a865", "assets/eyes.webp?v=1e6d70a865", "assets/shoes.webp?v=1e6d70a865", "assets/cloth_n.webp?v=1e6d70a865", "vendor/pdf.min.js", "vendor/pdf.worker.min.js", "vendor/mammoth.browser.min.js"], LAZY = 'drillbook-readers-1';
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('drillbook') && k !== CACHE && k !== LAZY).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request; if (q.method !== 'GET') return; const u = new URL(q.url), here = u.origin === location.origin;
  if (here && q.mode === 'navigate') { // new version when online, saved copy after 4 seconds or with no connection
    e.respondWith((async () => { const saved = () => caches.match('index.html'); try { const r = await Promise.race([fetch(q), new Promise((_, no) => setTimeout(() => no(new Error('slow')), 4000))]); if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(k => k.put('index.html', c))); return r; } return (await saved()) || r; } catch (x) { return (await saved()) || fetch(q); } })()); return;
  }
  if (!here && !/^https:\/\/fonts\.(googleapis|gstatic)\.com$/.test(u.origin)) return;
  e.respondWith(caches.match(q).then(hit => hit || fetch(q).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(LAZY).then(k => k.put(q, c))); } return r; })));
});
