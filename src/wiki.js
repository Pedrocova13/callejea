// Texto, foto y créditos de un lugar desde Wikipedia, Wikidata y Wikimedia Commons; consejos de ciudad desde Wikivoyage.
const PHOTO_WIDTH = 500; // tamaño estándar de Wikimedia (640 ya no se sirve)

export function pickArticle(sitelinks, lang) {
  const other = lang === 'es' ? 'en' : 'es';
  if (sitelinks?.[`${lang}wiki`]) return { lang, title: sitelinks[`${lang}wiki`].title, fallback: false };
  if (sitelinks?.[`${other}wiki`]) return { lang: other, title: sitelinks[`${other}wiki`].title, fallback: true };
  return null;
}

export const thumbUrl = (url) => url.split('?')[0].replace(/\/(lossy-page1-)?\d+px-/, `/$1${PHOTO_WIDTH}px-`);

export function commonsFileName(url) {
  const thumb = url.match(/\/commons\/thumb\/[0-9a-f]\/[0-9a-f]{2}\/([^/]+)\//);
  if (thumb) return decodeURIComponent(thumb[1]);
  const fp = url.match(/Special:FilePath\/([^?]+)/);
  return fp ? decodeURIComponent(fp[1]) : null;
}

async function getJson(fetchFn, url) {
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const api = (host, params) => `https://${host}/w/api.php?${new URLSearchParams({ ...params, format: 'json', formatversion: '2', origin: '*' })}`;
const stripHtml = (s) => (s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();

async function commonsPhoto(fetchFn, src) {
  const file = commonsFileName(src);
  if (!file) return null;
  const pageUrl = `https://commons.wikimedia.org/wiki/File:${encodeURI(file.replace(/ /g, '_'))}`;
  let j;
  try {
    j = await getJson(fetchFn, api('commons.wikimedia.org', {
      action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'extmetadata|url|size',
      iiurlwidth: String(PHOTO_WIDTH), iiextmetadatafilter: 'Artist|LicenseShortName|LicenseUrl',
    }));
  } catch {
    // Commons no respondió: la foto se muestra con enlace a su página, donde están autor y licencia.
    const fallbackSrc = src.includes('/thumb/') ? thumbUrl(src) : `${src.split('?')[0]}?width=${PHOTO_WIDTH}`;
    return { src: fallbackSrc, author: null, license: null, licenseUrl: null, pageUrl };
  }
  const ii = j?.query?.pages?.[0]?.imageinfo?.[0];
  const m = ii?.extmetadata;
  if (!ii || !m?.LicenseShortName) return null; // sin licencia conocida no se muestra
  return {
    // Wikimedia no amplía: si el original mide menos de 500 px, la miniatura de 500 px da error.
    src: src.includes('/thumb/') && !(ii.width < PHOTO_WIDTH) ? thumbUrl(src) : ii.thumburl.split('?')[0],
    author: stripHtml(m.Artist?.value) || 'Autor desconocido',
    license: m.LicenseShortName.value,
    licenseUrl: m.LicenseUrl?.value || null,
    pageUrl: ii.descriptionurl,
  };
}

export async function fetchPlaceDetail(place, lang, { fetch = globalThis.fetch } = {}) {
  let art = place.wiki ? { ...place.wiki, fallback: place.wiki.lang !== lang } : null;
  if (place.wikidata) {
    try {
      const j = await getJson(fetch, api('www.wikidata.org', { action: 'wbgetentities', ids: place.wikidata, props: 'sitelinks', sitefilter: 'eswiki|enwiki' }));
      art = pickArticle(j.entities?.[place.wikidata]?.sitelinks, lang);
    } catch { /* sin Wikidata seguimos con el artículo que ya conocíamos */ }
  }
  if (!art) return null;
  const host = `${art.lang}.wikipedia.org`;
  const summary = await getJson(fetch, `https://${host}/api/rest_v1/page/summary/${encodeURIComponent(art.title.replace(/ /g, '_'))}`);
  let extract = summary.extract || '';
  try {
    const j = await getJson(fetch, api(host, { action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', pageids: String(summary.pageid) }));
    extract = j.query.pages[0].extract?.trim() || extract;
  } catch { /* queda el resumen corto */ }
  let photo = null;
  const src = summary.thumbnail?.source || place.image;
  if (src) {
    photo = await commonsPhoto(fetch, src);
  }
  return {
    title: summary.title, description: summary.description || '', extract,
    pageId: summary.pageid, revId: Number(summary.revision), wikiLang: art.lang, fallback: art.fallback,
    url: summary.content_urls?.desktop?.page || `https://${host}/wiki/${encodeURIComponent(art.title)}`,
    photo, website: place.website || null,
    coords: summary.coordinates ? { lat: summary.coordinates.lat, lon: summary.coordinates.lon } : null,
  };
}

// Un enlace compartido (#/lugar/es/12345) trae solo idioma y pageId: se recupera título, coordenadas y Wikidata.
export async function placeFromPage(lang, pageId, { fetch = globalThis.fetch } = {}) {
  const j = await getJson(fetch, api(`${lang}.wikipedia.org`, { action: 'query', pageids: String(pageId), prop: 'coordinates|pageprops', ppprop: 'wikibase_item' }));
  const p = j?.query?.pages?.[0];
  if (!p || p.missing || p.invalid) return null;
  const c = p.coordinates?.[0];
  const wikidata = p.pageprops?.wikibase_item || null;
  return {
    id: wikidata ? `wd:${wikidata}` : `${lang}:${p.pageid}`, pageId: p.pageid, name: p.title,
    lat: c?.lat ?? null, lon: c?.lon ?? null, category: null, wiki: { lang, title: p.title }, wikidata,
    thumb: null, notability: 0, image: null, website: null,
  };
}

export function cutSections(text, names, max) {
  const out = {};
  let current = null;
  for (const line of text.split('\n')) {
    const top = line.match(/^== (.+?) ==$/);
    const sub = line.match(/^={3,} (.+?) ={3,}$/);
    if (top) current = names.includes(top[1]) ? top[1] : null;
    else if (current && sub) out[current] = `${out[current] || ''}\n\n${sub[1]}\n`;
    else if (current && line.trim()) out[current] = `${out[current] || ''}${out[current]?.endsWith('\n') || !out[current] ? '' : '\n'}${line.trim()}`;
  }
  for (const k of Object.keys(out)) {
    let s = out[k].trim();
    if (s.length > max) s = s.slice(0, s.lastIndexOf('.', max) + 1 || max);
    out[k] = s;
  }
  return out;
}

const VOYAGE_SECTIONS = { es: ['Comprender', 'Ver'], en: ['Understand', 'See'] };

export async function fetchCityGuide(city, lang, { fetch = globalThis.fetch } = {}) {
  const host = `${lang}.wikivoyage.org`;
  const j = await getJson(fetch, api(host, { action: 'query', prop: 'extracts', explaintext: '1', exsectionformat: 'wiki', titles: city, redirects: '1' }));
  const page = j?.query?.pages?.[0];
  if (!page || page.missing || !page.extract) return null;
  const [u, s] = VOYAGE_SECTIONS[lang];
  const parts = cutSections(page.extract, [u, s], 1500);
  return { title: page.title, understand: parts[u] || '', see: parts[s] || '', url: `https://${host}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}` };
}
