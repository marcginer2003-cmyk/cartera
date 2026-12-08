// Guarda la app en el iPhone para que se abra al momento y también sin conexión.
// VERSION la pone la app del PC al publicar: si cambia el código, el iPhone lo renueva.
const VERSION = '71eceddacd49';
const CACHE_APP = `cartera-app-${VERSION}`;
const CACHE_DATOS = 'cartera-datos';
const APP = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css', 'css/movil.css', 'vendor/echarts.min.js',
  'js/movil.js', 'js/util.js', 'js/calc.js', 'js/graficos.js', 'js/componentes.js', 'js/exposicion.js', 'js/cripto.js', 'js/tactil.js', 'js/vivo.js', 'js/diario.js', 'js/reparto.js',
  'fonts/inter-latin-opsz-normal.woff2', 'fonts/inter-latin-ext-opsz-normal.woff2',
  'iconos/icono-180.png', 'iconos/icono-192.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE_APP)
    .then(c => c.addAll(APP.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('cartera-app-') && k !== CACHE_APP).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.includes('/datos/')) {
    // los datos, de internet si se puede; si no, los últimos que llegaron
    e.respondWith(fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(CACHE_DATOS).then(c => c.put(url.href, copia)); }
      return r;
    }).catch(() => caches.open(CACHE_DATOS).then(c => c.match(url.href)).then(r => r || Response.error())));
    return;
  }
  e.respondWith(caches.open(CACHE_APP)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(r => r || fetch(e.request)));
});
