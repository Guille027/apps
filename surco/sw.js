// La app se abre sin internet: todo lo suyo queda guardado en el móvil.
const V = 'surco-app-30', IMG = 'surco-portadas-2';
const ARCHIVOS = ['./', 'index.html', 'style.css', 'pc.css', 'pc.js', 'mezcla.js', 'surco.js', 'lyrics.js', 'chords-worker.js', 'arte.js', 'disco.js', 'base.js', 'app.js', 'ahora.js', 'vistas.js', 'amigos.js', 'juntos.js', 'dj.js', 'anillo.js', 'oreja.js', 'genero.js', 'huella.js', 'postal.js', 'spotify.js', 'arranque.js', 'letra.woff2', 'letra-ext.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())));
// este dominio lo comparten otras apps: solo se tocan las cachés de Surco
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('surco-') && k !== V && k !== IMG).map(k => caches.delete(k)))).then(() => self.clients.claim())));
let n = 0;
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    if (u.pathname.endsWith('/servidor.json')) {
      e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put('servidor.json', c))); } return r; }).catch(() => caches.match('servidor.json').then(r => r || Response.error())));
      return;
    }
    e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
    return;
  }
  if (e.request.destination === 'image' && /(dzcdn\.net|ytimg\.com|deezer\.com)$/.test(u.hostname)) {
    e.respondWith(caches.open(IMG).then(async c => {
      const r = await c.match(e.request); if (r) return r;
      // con CORS, para poder sacar también el color de la portada
      const x = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' }).catch(() => fetch(e.request));
      if (x.ok || x.type === 'opaque') { e.waitUntil(c.put(e.request, x.clone()).then(async () => { if (++n % 40 === 0) { const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - 500))) await c.delete(k); } }).catch(() => {})); }
      return x;
    }));
  }
});
