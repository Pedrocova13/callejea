// Lugares cercanos: Wikipedia (dónde hay algo con artículo) + Wikidata (qué es y cuán conocido).
// Overpass solo se usa al abrir un lugar, para horario y precio (la instancia pública suele estar saturada).
import { roundCoord, sortByDistance } from './geo.js';

const SKIP_COORD_TYPES = /^(city|adm\w*|country|state|railwaystation|airport|event)$/;
const WIKIDATA_SPARQL = 'https://query.wikidata.org/sparql';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

export function geosearchUrl(lang, { lat, lon }, radiusM) {
  const q = new URLSearchParams({
    action: 'query', generator: 'geosearch', ggscoord: `${roundCoord(lat)}|${roundCoord(lon)}`,
    ggsradius: String(radiusM), ggslimit: '50', prop: 'coordinates|pageprops|pageimages',
    ppprop: 'wikibase_item', piprop: 'thumbnail', pithumbsize: '320', coprop: 'type', colimit: 'max', pilimit: 'max',
    format: 'json', formatversion: '2', origin: '*',
  });
  return `https://${lang}.wikipedia.org/w/api.php?${q}`;
}

export function normalizeGeosearch(json, lang) {
  return (json?.query?.pages || []).flatMap((p) => {
    const c = p.coordinates?.[0];
    if (!c || SKIP_COORD_TYPES.test(c.type || '')) return [];
    const wikidata = p.pageprops?.wikibase_item || null;
    return [{
      id: wikidata ? `wd:${wikidata}` : `${lang}:${p.pageid}`,
      name: p.title, lat: c.lat, lon: c.lon, category: 'historico', pageId: p.pageid,
      wiki: { lang, title: p.title }, wikidata,
      thumb: p.thumbnail?.source?.split('?')[0] || null,
      notability: 0, image: null, website: null, hours: null, fee: null,
    }];
  });
}

export function mergeByWikidata(primary, secondary) {
  const seen = new Set(primary.map((p) => p.id));
  return [...primary, ...secondary.filter((p) => !seen.has(p.id))];
}

export const sparqlQuery = (qids) =>
  `SELECT ?item ?type ?typeLabel ?links ?img ?web WHERE { VALUES ?item { ${qids.map((q) => `wd:${q}`).join(' ')} } ` +
  'OPTIONAL{?item wdt:P31 ?type} OPTIONAL{?item wikibase:sitelinks ?links} OPTIONAL{?item wdt:P18 ?img} ' +
  'OPTIONAL{?item wdt:P856 ?web} SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". } }';

// Orden: categorías fuertes, luego exclusiones, luego calle/histórico (genéricas, no deben salvar a una comuna o una academia).
const STRONG = [
  ['museo', /museo|museum|galer[ií]a de arte|art gallery/],
  ['iglesia', /iglesia|church|catedral|cathedral|bas[ií]lica|capilla|chapel|parroquia|templo|temple|mezquita|mosque|sinagoga|synagogue|monasterio|monastery|convento|convent|abad[ií]a|abbey|santuario|shrine/],
  ['mirador', /mirador|viewpoint|observation deck/],
  ['plaza', /plaza|square|piazza/],
  ['parque', /parque|park|jard[ií]n|garden/],
  ['naturaleza', /cerro|colina|hill|monta[ñn]a|mountain|volc[aá]n|volcano|playa|beach|cascada|waterfall|lago|lake|isla|island|bosque|forest|cueva|cave|glaciar|glacier/],
  ['monumento', /\bmonumento\b(?! (hist|nacional))|\bmonument\b(?! (hist|national))|estatua|statue|escultura|sculpture|memorial|obelisco|obelisk|fuente|fountain/],
  ['arte', /mural|arte urbano|street art|obra de arte|artwork/],
];
const WEAK = [
  ['calle', /calle|street|avenida|avenue|paseo|bulevar|boulevard|pasaje|barrio|neighbo/],
  ['historico', /palacio|palace|castillo|castle|fort|edificio|building|casa|house|teatro|theat|cine|biblioteca|library|mercado|market|puente|bridge|faro|lighthouse|ruina|ruin|bien cultural|cultural property|patrimonio|heritage|cementerio|cemetery|torre|tower|muralla|hotel/],
];
const EXCLUDE = /ser humano|human|evento|event|protesta|protest|manifestaci|batalla|battle|guerra|\bwar\b|per[ií]odo|period|gobierno|government|ciudad|city|comuna|commune|regi[oó]n|region|pa[ií]s|country|estado soberano|municipio|municipality|provincia|province|estaci[oó]n|station|empresa|company|business|organizaci|organization|partido|universidad|university|club|academ|instituto|institute|escuela|school|colegio|college|seminario|seminary|tribunal|court/;

export function categoryFromLabels(labels) {
  const all = labels.map((l) => l.toLowerCase());
  const match = (list) => list.find(([, re]) => all.some((l) => re.test(l)))?.[0];
  return match(STRONG) || (all.some((l) => EXCLUDE.test(l)) ? null : match(WEAK) || 'historico');
}

const commonsFile = (url) => url.replace(/^http:/, 'https:') + '?width=500';

export function applyClassification(places, sparqlJson) {
  const info = new Map();
  for (const b of sparqlJson?.results?.bindings || []) {
    const id = b.item.value.split('/').pop();
    const e = info.get(id) || { labels: [], links: 0, img: null, web: null };
    if (b.typeLabel?.value) e.labels.push(b.typeLabel.value);
    if (b.links) e.links = Number(b.links.value);
    e.img ||= b.img?.value || null;
    e.web ||= b.web?.value || null;
    info.set(id, e);
  }
  return places.flatMap((p) => {
    const e = p.wikidata && info.get(p.wikidata);
    if (!e) return [p];
    const category = categoryFromLabels(e.labels);
    if (!category) return [];
    return [{ ...p, category, notability: e.links, image: e.img && commonsFile(e.img), website: e.web }];
  });
}

async function getJson(fetchFn, url, opts) {
  const res = await fetchFn(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchNearby(center, radiusM, { fetch = globalThis.fetch, limit = 60, rank = 'distance' } = {}) {
  const [es, en] = await Promise.allSettled(['es', 'en'].map((l) => getJson(fetch, geosearchUrl(l, center, radiusM))));
  let places = mergeByWikidata(
    es.status === 'fulfilled' ? normalizeGeosearch(es.value, 'es') : [],
    en.status === 'fulfilled' ? normalizeGeosearch(en.value, 'en') : [],
  );
  if (es.status === 'rejected' && en.status === 'rejected') throw es.reason;
  const qids = places.map((p) => p.wikidata).filter(Boolean);
  let classified = false;
  if (qids.length) {
    try {
      const url = `${WIKIDATA_SPARQL}?format=json&query=${encodeURIComponent(sparqlQuery(qids))}`;
      places = applyClassification(places, await getJson(fetch, url));
      classified = true;
    } catch {
      // Sin Wikidata la lista sale igual, sin categorías ni filtro fino.
    }
  }
  const sorted = sortByDistance(places, center);
  // En una ciudad buscada se guardan los más conocidos (más idiomas en Wikipedia), pero se muestran por distancia.
  const kept = rank === 'notability' ? sorted.slice().sort((a, b) => b.notability - a.notability).slice(0, limit) : sorted.slice(0, limit);
  return { places: rank === 'notability' ? kept.sort((a, b) => a.dist - b.dist) : kept, classified };
}

export const overpassDetailQuery = (p) =>
  `[out:json][timeout:5];nwr(around:150,${roundCoord(p.lat)},${roundCoord(p.lon)})["wikidata"="${p.wikidata}"];out tags 1;`;

export function parseOsmDetails(json) {
  const t = json?.elements?.[0]?.tags;
  if (!t) return null;
  const fee = t.charge || (t.fee === 'no' ? 'Gratis' : t.fee === 'yes' ? 'De pago' : null);
  const out = { hours: t.opening_hours || null, fee, website: t.website || t['contact:website'] || null };
  return out.hours || out.fee || out.website ? out : null;
}

export async function fetchOsmDetails(place, { fetch = globalThis.fetch, timeoutMs = 6000 } = {}) {
  if (!place.wikidata) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const body = new URLSearchParams({ data: overpassDetailQuery(place) });
    return parseOsmDetails(await getJson(fetch, OVERPASS, { method: 'POST', body, signal: ctrl.signal }));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
