import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManifest, estimateBytes, saveOffline, removeOffline, listOffline,
  isSavedForOffline, getOfflineDetail, upstreamUrl, MAX_BYTES,
} from '../src/offline.js';

const MAP = {
  tiles: 'https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf',
  style: 'https://tiles.openfreemap.org/styles/liberty',
  tilejson: 'https://tiles.openfreemap.org/planet',
  sprite: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  fonts: ['Noto Sans Regular', 'Noto Sans Bold'],
  maxzoom: 14,
};
const PHOTO = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/X.jpg/500px-X.jpg';
const place = (id, lat, lon, thumb = null) => ({ id, name: id, lat, lon, category: 'historico', thumb });
const detail = (title, photo = PHOTO) => ({ title, extract: 'Texto.', photo: photo && { src: photo, author: 'A', license: 'CC BY-SA 4.0' } });

function fakeCaches() {
  const store = new Map();
  return {
    store,
    async open() {
      return {
        put: async (key, res) => { store.set(String(key), res); },
        delete: async (key) => store.delete(String(key)),
        match: async (key) => store.get(String(key)),
      };
    },
  };
}
function fakeIdb() {
  const db = { saves: new Map(), details: new Map() };
  return {
    db,
    get: async (s, k) => db[s].get(k),
    put: async (s, k, v) => { db[s].set(k, structuredClone(v)); },
    del: async (s, k) => { db[s].delete(k); },
    all: async (s) => [...db[s].values()],
  };
}
const okFetch = async () => new Response('x');
const deps = () => ({ caches: fakeCaches(), idb: fakeIdb(), fetch: okFetch });

const santiago = [place('wd:Q1', -33.4378, -70.6504, PHOTO), place('wd:Q2', -33.44, -70.648), place('wd:Q3', -33.436, -70.653)];
const manifestFor = (id, places) => buildManifest({ id, name: id, places, details: places.map((p) => ({ lang: 'es', detail: detail(p.name) })), map: MAP });

test('buildManifest: fotos sin repetir y todo el mapa por /api/tile/', () => {
  const m = manifestFor('stgo', santiago);
  assert.deepEqual(m.photoUrls, [PHOTO]);
  assert.ok(m.tileUrls.length > 0 && m.tileUrls.every((u) => u.startsWith('/api/tile/planet/20261122_124456_pt/')));
  assert.ok(m.assetUrls.every((u) => u.startsWith('/api/tile/')));
  assert.ok(m.assetUrls.includes('/api/tile/fonts/Noto%20Sans%20Bold/256-511.pbf'));
  assert.ok(m.assetUrls.includes('/api/tile/sprites/ofm_f384/ofm@2x.png'));
  assert.deepEqual(m.placeIds, ['wd:Q1', 'wd:Q2', 'wd:Q3']);
  assert.equal(upstreamUrl('/api/tile/styles/liberty'), 'https://tiles.openfreemap.org/styles/liberty');
});

test('no pide zooms que OpenFreeMap no sirve (por encima de su maxzoom, MapLibre amplía z14)', () => {
  const m = manifestFor('stgo', santiago);
  assert.equal(m.maxZoom, 14);
  assert.ok(m.tileUrls.every((u) => Number(u.split('/')[5]) <= 14));
});

test('una zona grande se recorta para no pasar de 50 MB estimados', () => {
  const m = manifestFor('rm', [place('a', -33.3, -70.9), place('b', -33.65, -70.45)]);
  assert.ok(m.tileUrls.length <= 3000);
  assert.ok(estimateBytes(m) <= MAX_BYTES);
  assert.ok(m.maxZoom < 16);
});

test('saveOffline nunca tiene más de 4 descargas en curso', async () => {
  const d = deps();
  let live = 0; let peak = 0;
  d.fetch = async () => { live++; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 1)); live--; return new Response('x'); };
  const m = manifestFor('stgo', santiago);
  const seen = [];
  await saveOffline(m, santiago.map((p) => ({ lang: 'es', detail: detail(p.name) })), { ...d, onProgress: (p) => seen.push(p) });
  assert.ok(peak <= 4 && peak > 1, `pico ${peak}`);
  assert.equal(seen.at(-1).done, seen.at(-1).total);
  assert.ok(d.caches.store.has('https://tiles.openfreemap.org/styles/liberty'));
  assert.ok(d.caches.store.has(PHOTO));
  assert.equal((await listOffline(d)).length, 1);
});

test('cancelar a mitad no deja un guardado a medias', async () => {
  const d = deps();
  const ctrl = new AbortController();
  let n = 0;
  d.fetch = async () => { if (++n === 10) ctrl.abort(); return new Response('x'); };
  const m = manifestFor('stgo', santiago);
  await assert.rejects(saveOffline(m, [], { ...d, signal: ctrl.signal }), { name: 'AbortError' });
  assert.deepEqual(await listOffline(d), []);
  assert.equal(d.caches.store.size, 0);
});

test('sin red el guardado falla y no se registra', async () => {
  const d = deps();
  d.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(saveOffline(manifestFor('stgo', santiago), [], d));
  assert.deepEqual(await listOffline(d), []);
});

// Visto en la prueba real: /api/tile/planet devolvía 400 y el guardado "salía bien" con un mapa sin calles.
test('si falla el estilo o el TileJSON el guardado falla aunque sea un solo archivo', async () => {
  for (const bad of ['/api/tile/planet', '/api/tile/styles/liberty']) {
    const d = deps();
    d.fetch = async (u) => (u === bad ? new Response('', { status: 400 }) : new Response('x'));
    await assert.rejects(saveOffline(manifestFor('stgo', santiago), [], d), bad);
    assert.deepEqual(await listOffline(d), []);
  }
});

test('borrar un guardado no rompe otro que comparte lugares', async () => {
  const d = deps();
  const a = manifestFor('a', santiago);
  const b = manifestFor('b', santiago.slice(0, 1));
  await saveOffline(a, santiago.map((p) => ({ lang: 'es', detail: detail(p.name) })), d);
  await saveOffline(b, [{ lang: 'es', detail: detail('wd:Q1') }], d);
  await removeOffline('a', d);
  assert.equal(await isSavedForOffline('wd:Q1', d), true);
  assert.equal(await isSavedForOffline('wd:Q2', d), false);
  assert.ok(await getOfflineDetail('wd:Q1', 'es', d));
  assert.equal(await getOfflineDetail('wd:Q2', 'es', d), null);
  assert.ok(d.caches.store.has(PHOTO));
  await removeOffline('b', d);
  assert.equal(d.caches.store.size, 0);
  assert.equal(d.idb.db.details.size, 0);
});

test('el detalle guardado incluye la versión de la guía IA', async () => {
  const d = deps();
  const guia = { guia: { text: 'Versión guía.', source: 'Wikipedia' } };
  await saveOffline(manifestFor('stgo', santiago.slice(0, 1)), [{ lang: 'es', detail: detail('wd:Q1'), guia }], d);
  assert.deepEqual((await getOfflineDetail('wd:Q1', 'es', d)).guia, guia);
  assert.equal(await getOfflineDetail('wd:Q1', 'en', d), null);
});
