// Keeps Drillbook working with no connection. The page is fetched fresh when online; files with a version in their name never change.
const CACHE = 'drillbook-2f1cef1c35', FILES = ["./", "index.html", "app.b2d7ea5903.js", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "assets/coach.bin?v=7082389e1e", "assets/clips.bin?v=7082389e1e", "assets/thumbs.webp?v=7082389e1e", "assets/skin.webp?v=7082389e1e", "assets/hair.webp?v=7082389e1e", "assets/brows.webp?v=7082389e1e", "assets/lashes.webp?v=7082389e1e", "assets/eyes.webp?v=7082389e1e", "assets/shoes.webp?v=7082389e1e", "assets/cloth_n.webp?v=7082389e1e", "vendor/pdf.min.js", "vendor/pdf.worker.min.js", "vendor/mammoth.browser.min.js"], LAZY = 'drillbook-readers-1';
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
