// Proxy de descargas offline de OpenFreeMap: sus términos piden un User-Agent propio, que el navegador no puede fijar.
// No se usa para ver el mapa en línea (eso va directo del navegador a tiles.openfreemap.org).
import { isAllowedTilePath, isForeignPage } from '../../_lib/tile-core.js';

const UA = 'Callejea/1.0 (+https://callejea.pages.dev)';

export async function onRequestGet({ request, waitUntil }) {
  const path = new URL(request.url).pathname.replace(/^\/api\/tile\//, '');
  if (!isAllowedTilePath(path)) return new Response('Ruta no permitida', { status: 400 });
  if (isForeignPage(request)) return new Response('Solo para Callejea', { status: 403 });
  const upstream = `https://tiles.openfreemap.org/${path}`;
  const cache = caches.default;
  const hit = await cache.match(upstream);
  if (hit) return hit;
  const r = await fetch(upstream, { headers: { 'User-Agent': UA } });
  if (!r.ok) return new Response(null, { status: r.status === 404 ? 404 : 502 });
  const immutable = path.startsWith('planet/') && /\.pbf$/.test(path);
  const res = new Response(r.body, {
    headers: {
      'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'public, max-age=86400',
    },
  });
  waitUntil(cache.put(upstream, res.clone())); // dos personas que guardan la misma ciudad no repiten la descarga
  return res;
}
