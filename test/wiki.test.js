import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pickArticle, thumbUrl, commonsFileName, fetchPlaceDetail, fetchCityGuide, cutSections, placeFromPage } from '../src/wiki.js';

const fx = (n) => JSON.parse(readFileSync(new URL(`./fixtures/${n}.json`, import.meta.url)));
const catedral = {
  id: 'wd:Q15042373', name: 'Catedral Metropolitana de Santiago', lat: -33.43766, lon: -70.65181,
  wikidata: 'Q15042373', wiki: { lang: 'es', title: 'Catedral Metropolitana de Santiago' }, website: 'https://wd.example', image: null,
};

test('pickArticle prefiere el idioma pedido y marca cuando cae al otro', () => {
  assert.deepEqual(pickArticle({ eswiki: { title: 'A' }, enwiki: { title: 'B' } }, 'es'), { lang: 'es', title: 'A', fallback: false });
  assert.deepEqual(pickArticle({ enwiki: { title: 'X' } }, 'es'), { lang: 'en', title: 'X', fallback: true });
  assert.equal(pickArticle({}, 'es'), null);
});

test('thumbUrl pide 500 px (tamaño estándar de Wikimedia) y quita parámetros de seguimiento', () => {
  const u = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/F.tif/lossy-page1-330px-F.tif.jpg?utm_source=x';
  assert.equal(thumbUrl(u), 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/F.tif/lossy-page1-500px-F.tif.jpg');
  assert.equal(thumbUrl('https://upload.wikimedia.org/a/b/F.jpg'), 'https://upload.wikimedia.org/a/b/F.jpg');
});

test('commonsFileName saca el archivo de una miniatura o de Special:FilePath', () => {
  assert.equal(commonsFileName('https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/Catedral_de_Santiago.tif/lossy-page1-330px-x.jpg'), 'Catedral_de_Santiago.tif');
  assert.equal(commonsFileName('https://commons.wikimedia.org/wiki/Special:FilePath/Catedral%20de%20Santiago.tif?width=500'), 'Catedral de Santiago.tif');
  assert.equal(commonsFileName('https://upload.wikimedia.org/wikipedia/es/1/1a/Local.jpg'), null);
});

const fakeFetch = (routes) => async (url) => {
  const u = decodeURIComponent(String(url));
  const hit = routes.find(([m]) => u.includes(m));
  if (!hit) throw new Error(`sin ruta para ${u}`);
  return { ok: true, status: 200, json: async () => hit[1] };
};
const routes = [
  ['wbgetentities', fx('sitelinks-catedral')],
  ['rest_v1/page/summary', fx('summary-catedral')],
  ['exintro', fx('intro-catedral')],
  ['commons.wikimedia.org/w/api.php', fx('commons-catedral')],
];

test('fetchPlaceDetail arma la ficha con texto, revisión, foto con autor y licencia', async () => {
  const d = await fetchPlaceDetail(catedral, 'es', { fetch: fakeFetch(routes) });
  assert.equal(d.title, 'Catedral Metropolitana de Santiago');
  assert.equal(d.wikiLang, 'es');
  assert.equal(d.fallback, false);
  assert.equal(d.pageId, 369417);
  assert.equal(d.revId, 175993896);
  assert.ok(d.extract.length > 500);
  assert.equal(d.url, 'https://es.wikipedia.org/wiki/Catedral_Metropolitana_de_Santiago');
  assert.equal(d.photo.author, 'Cadres.g');
  assert.equal(d.photo.license, 'CC BY-SA 3.0');
  assert.ok(d.photo.src.includes('500px-'));
  assert.equal(d.photo.pageUrl, 'https://commons.wikimedia.org/wiki/File:Catedral_de_Santiago.tif');
  assert.equal(d.website, 'https://wd.example');
  assert.deepEqual(d.coords, { lat: -33.43765833, lon: -70.65180556 });
});

test('placeFromPage arma un lugar desde un enlace compartido (idioma + pageId)', async () => {
  const page = { query: { pages: [{ pageid: 369417, title: 'Catedral Metropolitana de Santiago', coordinates: [{ lat: -33.4377, lon: -70.6518 }], pageprops: { wikibase_item: 'Q15042373' } }] } };
  const p = await placeFromPage('es', 369417, { fetch: fakeFetch([['pageids=369417', page]]) });
  assert.equal(p.id, 'wd:Q15042373');
  assert.equal(p.pageId, 369417);
  assert.deepEqual(p.wiki, { lang: 'es', title: 'Catedral Metropolitana de Santiago' });
  assert.equal(p.lat, -33.4377);
  assert.equal(await placeFromPage('es', 1, { fetch: fakeFetch([['pageids=1', { query: { pages: [{ pageid: 1, missing: true }] } }]]) }), null);
});

test('fetchPlaceDetail en inglés usa el artículo en inglés de los sitelinks', async () => {
  const seen = [];
  const f = async (url) => { seen.push(decodeURIComponent(String(url))); return fakeFetch(routes)(url); };
  const d = await fetchPlaceDetail(catedral, 'en', { fetch: f });
  assert.equal(d.wikiLang, 'en');
  assert.ok(seen.some((u) => u.includes('en.wikipedia.org/api/rest_v1/page/summary/Santiago_Metropolitan_Cathedral')));
});

// Wikimedia no amplía: pedir 500px de un original más chico da error y la foto sale rota.
test('fetchPlaceDetail con una foto original de menos de 500 px usa la miniatura que da Commons', async () => {
  const c = structuredClone(fx('commons-catedral'));
  const small = 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/8a/Catedral_de_Santiago.tif/lossy-page1-400px-Catedral_de_Santiago.tif.jpg';
  Object.assign(c.query.pages[0].imageinfo[0], { width: 400, height: 300, thumburl: `${small}?utm_source=x` });
  const r = routes.map(([m, v]) => [m, m.includes('commons.wikimedia.org') ? c : v]);
  const d = await fetchPlaceDetail(catedral, 'es', { fetch: fakeFetch(r) });
  assert.equal(d.photo.src, small);
});

test('fetchPlaceDetail sin foto deja photo en null', async () => {
  const summary = { ...fx('summary-catedral') };
  delete summary.thumbnail;
  delete summary.originalimage;
  const r = routes.map(([m, v]) => [m, m.includes('summary') ? summary : v]);
  const d = await fetchPlaceDetail({ ...catedral, image: null }, 'es', { fetch: fakeFetch(r) });
  assert.equal(d.photo, null);
});

test('fetchPlaceDetail sin artículo en ningún idioma devuelve null', async () => {
  const r = [['wbgetentities', { entities: { Q1: { sitelinks: {} } } }]];
  const d = await fetchPlaceDetail({ ...catedral, wikidata: 'Q1', wiki: null }, 'es', { fetch: fakeFetch(r) });
  assert.equal(d, null);
});

test('cutSections toma Comprender y Ver, recortados', () => {
  const text = '\n== Comprender ==\nUno dos.\n=== Historia ===\nTres.\n== Llegar ==\nNo.\n== Ver ==\nCerros.\n== Hacer ==\nNo.';
  assert.deepEqual(cutSections(text, ['Comprender', 'Ver'], 1500), { Comprender: 'Uno dos.\n\nHistoria\nTres.', Ver: 'Cerros.' });
});

test('fetchCityGuide lee Wikivoyage de Valparaíso', async () => {
  const g = await fetchCityGuide('Valparaíso', 'es', { fetch: fakeFetch([['wikivoyage', fx('voyage-valparaiso')]]) });
  assert.ok(g.understand.length > 100 && g.understand.length <= 1500);
  assert.ok(g.see.length > 50);
  assert.equal(g.url, 'https://es.wikivoyage.org/wiki/Valpara%C3%ADso');
});

test('fetchPlaceDetail: si Commons no responde, muestra la foto con enlace a su página de créditos', async () => {
  const f = async (url) => {
    if (String(url).includes('commons.wikimedia.org/w/api.php')) return { ok: false, status: 429, json: async () => ({}) };
    return fakeFetch(routes)(url);
  };
  const d = await fetchPlaceDetail(catedral, 'es', { fetch: f });
  assert.ok(d.photo.src.includes('500px-'));
  assert.equal(d.photo.author, null);
  assert.equal(d.photo.pageUrl, 'https://commons.wikimedia.org/wiki/File:Catedral_de_Santiago.tif');
});
