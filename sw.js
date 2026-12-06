// Callejea sin conexión: el cascarón se guarda al instalar; el mapa y las fotos de un guardado salen de su caché.
const SHELL_CACHE = 'callejea-shell-v2';
const OFFLINE_CACHE = 'callejea-offline'; // lo llena src/offline.js; nunca se borra desde aquí
// Sin 'index.html': Pages lo redirige (308) a './' y Chrome no acepta una respuesta redirigida para una navegación.
const SHELL = [
  './', 'styles.css', 'manifest.webmanifest', 'assets/icon.svg',
  'assets/vendor/maplibre-gl.js', 'assets/vendor/maplibre-gl.css',
  'assets/fonts/atkinson-hyperlegible-next-400-latin.woff2', 'assets/fonts/atkinson-hyperlegible-next-400-latin-ext.woff2',
  'assets/fonts/barlow-condensed-500-latin.woff2', 'assets/fonts/barlow-condensed-500-latin-ext.woff2',
  'assets/fonts/barlow-condensed-600-latin.woff2', 'assets/fonts/barlow-condensed-600-latin-ext.woff2',
  'assets/fonts/barlow-condensed-700-latin.woff2', 'assets/fonts/barlow-condensed-700-latin-ext.woff2',
  'src/app.js', 'src/format.js', 'src/geo.js', 'src/idb.js', 'src/map.js', 'src/offline.js', 'src/places.js',
  'src/route.js', 'src/search.js', 'src/seen.js', 'src/speech.js', 'src/tiles.js', 'src/trip.js', 'src/walk.js', 'src/wiki.js', 'src/guia.js',
  'src/ui/buscar.js', 'src/ui/cerca.js', 'src/ui/creditos.js', 'src/ui/dom.js', 'src/ui/ficha.js', 'src/ui/guardado.js', 'src/ui/viaje.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('callejea-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Teselas guardadas sin versión (misma regla que tileKey en src/offline.js): sirven aunque OpenFreeMap haya cambiado de versión.
const tileKey = (url) => url.replace(/^(https:\/\/tiles\.openfreemap\.org\/planet\/)[^/]+\//, '$1_/');
const fromSaved = (req) => caches.open(OFFLINE_CACHE).then((c) => c.match(tileKey(req.url)));

// Primero la red, pero con señal débil (en línea y sin respuesta) a los 4 s sale la copia guardada si existe.
const NET_WAIT = 4000;
function networkFirst(req) {
  const fallback = () => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match('./')).then((r) => r || Response.error());
  const net = fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(SHELL_CACHE).then((c) => c.put(req, copy)); }
    return res;
  });
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; resolve(r); } };
    const timer = setTimeout(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit && finish(hit)), NET_WAIT);
    net.then((res) => { clearTimeout(timer); finish(res); }, () => { clearTimeout(timer); fallback().then(finish); });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Archivos de la app: primero la red (recibe cambios); sin red, la copia guardada. /api/ nunca se guarda aquí.
  if (url.origin === location.origin) {
    if (url.pathname.startsWith('/api/')) return;
    e.respondWith(networkFirst(req));
    return;
  }

  // Teselas (versionadas, no cambian) y fotos de Commons: primero lo guardado, si no, la red.
  if ((url.hostname === 'tiles.openfreemap.org' && url.pathname.startsWith('/planet/')) || url.hostname.endsWith('.wikimedia.org') && /\.(jpe?g|png|webp|gif|tiff?)$/i.test(url.pathname)) {
    e.respondWith(fromSaved(req).then((hit) => hit || fetch(req)));
    return;
  }

  // Estilo, TileJSON, sprites y glifos: primero la red (pueden cambiar de versión), sin red lo guardado.
  if (url.hostname === 'tiles.openfreemap.org') {
    e.respondWith(fetch(req).catch(() => fromSaved(req).then((hit) => hit || Response.error())));
  }
});
