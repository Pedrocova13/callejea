import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  geosearchUrl, normalizeGeosearch, mergeByWikidata, sparqlQuery, applyClassification,
  categoryFromLabels, fetchNearby, overpassDetailQuery, parseOsmDetails, fetchOsmDetails,
} from '../src/places.js';

const geo = JSON.parse(readFileSync(new URL('./fixtures/geo-es-santiago.json', import.meta.url)));
const sparql = JSON.parse(readFileSync(new URL('./fixtures/sparql-santiago.json', import.meta.url)));
const center = { lat: -33.437812, lon: -70.650412 };
const byName = (list, name) => list.find((p) => p.name === name);

test('geosearchUrl redondea la posición y permite CORS', () => {
  const u = new URL(geosearchUrl('es', center, 1500));
  assert.equal(u.hostname, 'es.wikipedia.org');
  assert.equal(u.searchParams.get('ggscoord'), '-33.438|-70.65');
  assert.equal(u.searchParams.get('ggsradius'), '1500');
  assert.equal(u.searchParams.get('origin'), '*');
});

test('normalizeGeosearch descarta ciudades y estaciones y arma lugares', () => {
  const places = normalizeGeosearch(geo, 'es');
  assert.equal(byName(places, 'Santiago de Chile'), undefined);
  assert.equal(byName(places, 'Plaza de Armas (estación del Metro de Santiago)'), undefined);
  const cat = byName(places, 'Catedral Metropolitana de Santiago');
  assert.equal(cat.wikidata, 'Q15042373');
  assert.deepEqual(cat.wiki, { lang: 'es', title: 'Catedral Metropolitana de Santiago' });
  assert.equal(cat.id, 'wd:Q15042373');
  assert.equal(cat.pageId, 369417);
  assert.ok(cat.thumb.startsWith('https://'));
  assert.ok(!cat.thumb.includes('utm_'));
});

test('mergeByWikidata deja uno por id y prefiere el primero', () => {
  const es = [{ id: 'wd:Q1', wikidata: 'Q1', name: 'Catedral', wiki: { lang: 'es', title: 'Catedral' } }];
  const en = [
    { id: 'wd:Q1', wikidata: 'Q1', name: 'Cathedral', wiki: { lang: 'en', title: 'Cathedral' } },
    { id: 'wd:Q2', wikidata: 'Q2', name: 'Museum', wiki: { lang: 'en', title: 'Museum' } },
  ];
  const out = mergeByWikidata(es, en);
  assert.deepEqual(out.map((p) => p.name), ['Catedral', 'Museum']);
});

test('sparqlQuery pide tipo, etiqueta, idiomas, foto y web de los ids', () => {
  const q = sparqlQuery(['Q1', 'Q2']);
  assert.match(q, /VALUES \?item \{ wd:Q1 wd:Q2 \}/);
  for (const k of ['wdt:P31', 'wikibase:sitelinks', 'wdt:P18', 'wdt:P856', 'wikibase:label']) assert.ok(q.includes(k), k);
});

test('categoryFromLabels clasifica por la etiqueta del tipo', () => {
  assert.equal(categoryFromLabels(['ser humano']), null);
  assert.equal(categoryFromLabels(['evento', 'protesta LGBT+']), null);
  assert.equal(categoryFromLabels(['museo de bomberos']), 'museo');
  assert.equal(categoryFromLabels(['catedral católica']), 'iglesia');
  assert.equal(categoryFromLabels(['bien cultural']), 'historico');
  assert.equal(categoryFromLabels(['bulevar']), 'calle');
  assert.equal(categoryFromLabels(['mirador']), 'mirador');
  assert.equal(categoryFromLabels([]), 'historico');
});

test('applyClassification filtra y enriquece con el fixture real', () => {
  const places = applyClassification(normalizeGeosearch(geo, 'es'), sparql);
  assert.equal(byName(places, 'Protesta LGBT en Santiago de 1973'), undefined);
  assert.equal(byName(places, 'Patria Vieja'), undefined);
  assert.equal(byName(places, 'Museo Chileno de Arte Precolombino').category, 'museo');
  assert.equal(byName(places, 'Catedral Metropolitana de Santiago').category, 'iglesia');
  assert.equal(byName(places, 'Catedral Metropolitana de Santiago').notability, 17);
  assert.equal(byName(places, 'Plaza de Armas de Santiago').category, 'plaza');
  assert.equal(byName(places, 'Paseo Phillips').category, 'calle');
});

const fakeFetch = (routes) => async (url) => {
  const u = String(url);
  for (const [match, res] of routes) {
    if (u.includes(match)) {
      if (res instanceof Error) throw res;
      return { ok: true, status: 200, json: async () => res };
    }
  }
  throw new Error(`sin ruta para ${u}`);
};

test('fetchNearby sin SPARQL devuelve lugares sin clasificar, ordenados por distancia', async () => {
  const fetch = fakeFetch([
    ['es.wikipedia.org', geo],
    ['en.wikipedia.org', { query: { pages: [] } }],
    ['query.wikidata.org', new Error('caído')],
  ]);
  const { places, classified } = await fetchNearby(center, 1500, { fetch });
  assert.equal(classified, false);
  assert.ok(places.length > 10);
  for (let i = 1; i < places.length; i++) assert.ok(places[i - 1].dist <= places[i].dist);
});

test('fetchNearby clasifica y corta al límite', async () => {
  const fetch = fakeFetch([
    ['es.wikipedia.org', geo],
    ['en.wikipedia.org', { batchcomplete: true }],
    ['query.wikidata.org', sparql],
  ]);
  const { places, classified } = await fetchNearby(center, 1500, { fetch, limit: 5 });
  assert.equal(classified, true);
  assert.equal(places.length, 5);
});

test('fetchNearby sin resultados devuelve lista vacía', async () => {
  const fetch = fakeFetch([['wikipedia.org', { batchcomplete: true }]]);
  const { places } = await fetchNearby({ lat: -40, lon: -90 }, 1500, { fetch });
  assert.deepEqual(places, []);
});

test('overpassDetailQuery busca el elemento por wikidata cerca del lugar', () => {
  const q = overpassDetailQuery({ wikidata: 'Q15042373', lat: -33.43766, lon: -70.65181 });
  assert.match(q, /\["wikidata"="Q15042373"\]/);
  assert.match(q, /around:150,-33\.438,-70\.652/);
});

test('parseOsmDetails lee horario, precio y web', () => {
  const json = { elements: [{ tags: { opening_hours: 'Mo-Su 09:00-19:00', fee: 'yes', charge: '5000 CLP', website: 'https://ejemplo.cl' } }] };
  assert.deepEqual(parseOsmDetails(json), { hours: 'Mo-Su 09:00-19:00', fee: '5000 CLP', website: 'https://ejemplo.cl' });
  assert.deepEqual(parseOsmDetails({ elements: [{ tags: { fee: 'no' } }] }), { hours: null, fee: 'Gratis', website: null });
  assert.equal(parseOsmDetails({ elements: [] }), null);
  assert.equal(parseOsmDetails({ elements: [{ tags: { name: 'x' } }] }), null);
});

test('fetchOsmDetails devuelve null si Overpass no responde a tiempo', async () => {
  const never = (url, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('abort'))));
  const res = await fetchOsmDetails({ wikidata: 'Q1', lat: 0, lon: 0 }, { fetch: never, timeoutMs: 20 });
  assert.equal(res, null);
});

test('categoryFromLabels: una exclusión gana a calle o histórico, y las declaraciones de monumento no son estatuas', () => {
  assert.equal(categoryFromLabels(['comuna de Chile', 'barrio']), null);
  assert.equal(categoryFromLabels(['monumento histórico de Chile']), 'historico');
  assert.equal(categoryFromLabels(['monumento nacional']), 'historico');
  assert.equal(categoryFromLabels(['monumento']), 'monumento');
  assert.equal(categoryFromLabels(['war memorial']), 'monumento');
  assert.equal(categoryFromLabels(['academia', 'edificio']), null);
  assert.equal(categoryFromLabels(['instituto de investigación']), null);
  assert.equal(categoryFromLabels(['museo', 'organización']), 'museo');
});

test('fetchNearby en una ciudad prioriza los más conocidos al cortar', async () => {
  const fetch = fakeFetch([
    ['es.wikipedia.org', geo],
    ['en.wikipedia.org', { batchcomplete: true }],
    ['query.wikidata.org', sparql],
  ]);
  const all = (await fetchNearby(center, 1500, { fetch, limit: 100 })).places;
  const top = (await fetchNearby(center, 1500, { fetch, limit: 5, rank: 'notability' })).places;
  const best = Math.max(...all.map((p) => p.notability));
  assert.equal(top.length, 5);
  assert.ok(top.some((p) => p.notability === best));
  assert.ok(top.every((p, i) => i === 0 || top[i - 1].dist <= p.dist), 'se muestran por distancia');
});
