// Guardar una ciudad o un viaje para usarlo sin conexión: textos en IndexedDB, mapa y fotos en Cache Storage.
// El mapa se descarga por /api/tile (User-Agent propio, lo exige OpenFreeMap) pero se guarda con su URL original,
// así MapLibre lo encuentra igual cuando no hay red.
import { bboxOf, tilesForBbox } from './tiles.js';

export const CACHE_NAME = 'callejea-offline';
export const MAX_BYTES = 50 * 1024 * 1024;
const OFM = 'https://tiles.openfreemap.org/';
const PROXY = '/api/tile/';
const KB = 1024;
// Medido en Valparaíso el 2026-12-04: teselas z12–14 de 90 a 210 KB, fotos ~50 KB, estilo/glifos ~80 KB. La UI lo presenta como estimado.
const SIZE = { photo: 60 * KB, tile: 150 * KB, asset: 80 * KB };
const MAX_FAILED = 0.1;

const proxied = (url) => PROXY + url.slice(OFM.length);
export const upstreamUrl = (url) => (url.startsWith(PROXY) ? OFM + url.slice(PROXY.length) : url);
// Las teselas se guardan sin su versión: OpenFreeMap la cambia y el TileJSON guardado (uno solo) apunta a la última.
// sw.js usa la misma regla para encontrarlas.
export const tileKey = (url) => url.replace(/^(https:\/\/tiles\.openfreemap\.org\/planet\/)[^/]+\//, '$1_/');
const cacheKey = (url) => tileKey(upstreamUrl(url));

// Los dos estilos (claro y oscuro): el tema del teléfono puede cambiar entre el día que se guarda y el que se usa.
function assetUrls(map) {
  const urls = [...map.styles, map.tilejson];
  for (const sp of [].concat(map.sprite)) for (const s of ['', '@2x']) urls.push(`${sp}${s}.json`, `${sp}${s}.png`);
  for (const f of map.fonts) for (const r of ['0-255', '256-511', '8192-8447']) {
    urls.push(map.glyphs.replace('{fontstack}', encodeURIComponent(f)).replace('{range}', r));
  }
  return urls.map(proxied);
}

export function buildManifest({ id, name, places, details = [], map }) {
  const photoUrls = [...new Set(details.map((d) => d?.detail?.photo?.src).filter(Boolean))]; // las miniaturas de la lista no se ven en ninguna vista
  const assets = assetUrls(map);
  const budget = MAX_BYTES - photoUrls.length * SIZE.photo - assets.length * SIZE.asset;
  const cap = Math.max(0, Math.min(3000, Math.floor(budget / SIZE.tile)));
  const bbox = bboxOf(places);
  // OpenFreeMap sirve hasta z14 (maxzoom del TileJSON); más cerca, MapLibre amplía esas mismas teselas.
  const { tiles, maxZoom } = tilesForBbox(bbox, 12, Math.min(16, map.maxzoom ?? 14), cap);
  const tpl = proxied(map.tiles);
  return {
    id, name, savedAt: Date.now(), bbox, maxZoom,
    placeIds: places.map((p) => p.id),
    places: places.map(({ id: pid, name: n, lat, lon, category, thumb, wiki, wikidata, notability, pageId }) =>
      ({ id: pid, name: n, lat, lon, category, thumb, wiki, wikidata, notability, pageId })),
    photoUrls,
    tileUrls: tiles.map(({ z, x, y }) => tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y)),
    assetUrls: assets,
  };
}

export const estimateBytes = (m) =>
  m.photoUrls.length * SIZE.photo + m.tileUrls.length * SIZE.tile + m.assetUrls.length * SIZE.asset;

const urlsOf = (m) => [...m.assetUrls, ...m.tileUrls, ...m.photoUrls];
const detailKey = (placeId, lang) => `${placeId}|${lang}`;

// Borra de la caché lo que ningún guardado registrado usa (también protege al guardado anterior con el mismo id).
async function dropUnused(urls, { caches, idb }) {
  const used = new Set((await idb.all('saves')).flatMap(urlsOf).map(cacheKey));
  const cache = await caches.open(CACHE_NAME);
  await Promise.all([...new Set(urls.map(cacheKey))].filter((k) => !used.has(k)).map((k) => cache.delete(k)));
}

export async function saveOffline(manifest, details, { caches, idb, fetch = globalThis.fetch, onProgress, signal, concurrency = 4 }) {
  const urls = urlsOf(manifest);
  const cache = await caches.open(CACHE_NAME);
  let next = 0; let done = 0; let failed = 0; let criticalFailed = false;
  const critical = new Set(manifest.assetUrls.filter((u) => u === `${PROXY}planet` || u.startsWith(`${PROXY}styles/`))); // sin estilos y TileJSON el mapa guardado no dibuja nada
  const worker = async () => {
    while (next < urls.length && !signal?.aborted) {
      const url = urls[next++];
      try {
        const res = await fetch(url, { signal });
        if (signal?.aborted) break;
        if (res.ok) await cache.put(cacheKey(url), res);
        else { failed++; criticalFailed ||= critical.has(url); }
      } catch {
        failed++;
        criticalFailed ||= critical.has(url);
      }
      done++;
      onProgress?.({ done, total: urls.length });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));
  if (signal?.aborted || criticalFailed || failed > urls.length * MAX_FAILED) {
    await dropUnused(urls, { caches, idb });
    if (signal?.aborted) signal.throwIfAborted();
    throw new Error(`No se pudo descargar ${failed} de ${urls.length} archivos`);
  }
  let withText = 0;
  for (const [i, d] of details.entries()) {
    const placeId = manifest.placeIds[i];
    if (d?.detail && placeId) { withText++; await idb.put('details', detailKey(placeId, d.lang), { ...d.detail, guia: d.guia || null }); }
  }
  const old = await idb.get('saves', manifest.id);
  await idb.put('saves', manifest.id, { ...manifest, failed, bytes: estimateBytes(manifest) });
  if (old) await dropUnused(urlsOf(old), { caches, idb }); // lo del guardado anterior que el nuevo ya no usa
  return { missingText: manifest.placeIds.length - withText };
}

export async function removeOffline(id, { caches, idb }) {
  const save = await idb.get('saves', id);
  if (!save) return;
  await idb.del('saves', id);
  await dropUnused(urlsOf(save), { caches, idb });
  const kept = new Set((await idb.all('saves')).flatMap((s) => s.placeIds));
  for (const pid of save.placeIds.filter((p) => !kept.has(p))) {
    for (const lang of ['es', 'en']) await idb.del('details', detailKey(pid, lang));
  }
}

export const listOffline = async ({ idb }) =>
  (await idb.all('saves')).sort((a, b) => b.savedAt - a.savedAt);

export const isSavedForOffline = async (placeId, { idb }) =>
  (await idb.all('saves')).some((s) => s.placeIds.includes(placeId));

export const getOfflineDetail = async (placeId, lang, { idb }) =>
  (await idb.get('details', detailKey(placeId, lang))) || null;
