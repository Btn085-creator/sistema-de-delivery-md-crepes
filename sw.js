// Service worker: guarda a interface para abrir rápido e funcionar como app.
// Dados (cardápio, pedidos) sempre vêm da rede; nunca são servidos do cache.
const CACHE = 'mdc-v2';
const ASSETS = ['./', 'index.html', 'css/style.css', 'js/store.js', 'js/db.js', 'js/db-demo.js', 'js/db-supabase.js', 'js/config.js', 'js/util.js', 'js/pricing.js', 'js/seed.js',
  'assets/img/logo.webp', 'assets/img/hero-crepe.jpg', 'assets/img/pastel.jpg', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.endsWith('admin.html')) return;
  // rede primeiro (alterações aparecem na hora); cache só se estiver offline
  e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
