// Ficha del lugar: hoja que sube desde abajo (dialog nativo: foco atrapado y Esc para cerrar).
import { fetchPlaceDetail, placeFromPage } from '../wiki.js';
import { fetchOsmDetails } from '../places.js';
import { haversine } from '../geo.js';
import { googleMapsUrl, appleMapsUrl, walkingMinutes } from '../route.js';
import { formatDistance, CATEGORY_LABEL } from '../format.js';
import { markSeen, seenDate, stampLabel } from '../seen.js';
import { listOffline, getOfflineDetail } from '../offline.js';
import { offlineDeps } from '../idb.js';
import { h, icon, announce } from './dom.js';

let token = 0;
let opener = null;

function sheetEl(app) {
  const sheet = document.getElementById('sheet');
  if (!sheet.dataset.wired) {
    sheet.dataset.wired = '1';
    sheet.addEventListener('close', () => {
      app.player?.stop();
      if (location.hash.startsWith('#/lugar/')) {
        if (app.fichaFromApp) history.back(); else location.hash = app.base;
      }
      opener?.focus?.();
    });
    sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });
  }
  return sheet;
}

async function resolvePlace(app, lang, pageId) {
  for (const p of app.places.values()) if (p.pageId === pageId && p.wiki?.lang === lang) return p;
  for (const p of app.trip.list()) if (p.pageId === pageId && p.wiki?.lang === lang) return p;
  const p = await placeFromPage(lang, pageId);
  if (p) app.places.set(p.id, p);
  return p;
}

// Sin red: buscar el lugar y su texto en lo guardado para usar sin conexión.
async function fromOffline(app, lang, pageId) {
  const deps = offlineDeps();
  const saves = await listOffline(deps).catch(() => []);
  const place = saves.flatMap((s) => s.places).find((p) => p.pageId === pageId && p.wiki?.lang === lang);
  if (!place) return null;
  const other = app.lang === 'es' ? 'en' : 'es';
  const detail = (await getOfflineDetail(place.id, app.lang, deps)) || (await getOfflineDetail(place.id, other, deps));
  return detail && { place, detail: { ...detail, offline: true } };
}

const paragraphs = (text) => text.split(/\n+/).filter((t) => t.trim()).map((t) => h('p', { text: t }));

function listenButton(app, getText, lang) {
  if (!app.player) return h('p', { class: 'note', text: 'Este navegador no tiene audioguía (no permite leer en voz alta).' });
  if (!app.player.hasVoice(lang)) {
    return h('p', { class: 'note', text: lang === 'es'
      ? 'Este teléfono no tiene una voz en español instalada, así que no puede leer el texto en voz alta.'
      : 'Este teléfono no tiene una voz en inglés instalada.' });
  }
  const play = h('button', { class: 'btn btn-primary', type: 'button' });
  const stop = h('button', { class: 'btn', type: 'button', hidden: true }, icon('stop'), 'Parar');
  const paint = (s) => {
    play.replaceChildren(icon(s === 'playing' ? 'pause' : 'play'), s === 'playing' ? 'Pausa' : s === 'paused' ? 'Seguir' : 'Escuchar');
    stop.hidden = s === 'idle';
  };
  play.addEventListener('click', () => {
    const s = app.player.state;
    if (s === 'playing') app.player.pause();
    else if (s === 'paused') app.player.resume();
    else app.player.play(getText(), lang);
  });
  stop.addEventListener('click', () => app.player.stop());
  app.player.onstate((s) => {
    if (!play.isConnected) return;
    paint(s);
    announce(s === 'playing' ? 'Leyendo' : s === 'paused' ? 'En pausa' : 'Lectura terminada');
  });
  paint(app.player.state);
  return h('div', { class: 'row' }, play, stop);
}

function tripButton(app, place) {
  const b = h('button', { class: 'btn', type: 'button' });
  const paint = () => {
    const on = app.trip.has(place.id);
    b.replaceChildren(icon(on ? 'check' : 'plus'), on ? 'En Mi viaje' : 'Guardar en Mi viaje');
    b.setAttribute('aria-pressed', String(on));
  };
  b.addEventListener('click', () => {
    if (app.trip.has(place.id)) { app.trip.remove(place.id); announce('Quitado de Mi viaje'); } else {
      app.trip.add({ ...place, city: place.city || document.getElementById('bar-city').textContent || null });
      announce('Guardado en Mi viaje');
    }
    paint();
  });
  paint();
  return b;
}

export async function openFicha(app, lang, pageId) {
  const my = ++token;
  const sheet = sheetEl(app);
  if (!sheet.open) { opener = document.activeElement; sheet.showModal(); }
  const close = h('button', { class: 'icon-btn sheet-close', type: 'button', 'aria-label': 'Cerrar ficha', onclick: () => sheet.close() }, icon('close'));
  const content = h('div', { class: 'sheet-body' }, h('p', { class: 'loading', text: 'Cargando la ficha…' }));
  sheet.replaceChildren(h('div', { class: 'sheet-grip', 'aria-hidden': 'true' }), h('div', { class: 'sheet-top' }, close), content);
  const fail = (title, msg, retry) => {
    content.replaceChildren(...[h('h2', { id: 'sheet-title', class: 'sheet-title', text: title }), h('p', { text: msg }),
      retry && h('button', { class: 'btn btn-primary', type: 'button', onclick: retry, text: 'Reintentar' })].filter(Boolean));
    announce(msg);
  };

  let place;
  let detail;
  try {
    if (!navigator.onLine) throw new Error('sin red');
    place = await resolvePlace(app, lang, pageId);
    if (!place) return fail('No encontrado', 'Este enlace no lleva a un artículo de Wikipedia que exista.');
    detail = await fetchPlaceDetail(place, app.lang);
  } catch {
    const off = await fromOffline(app, lang, pageId);
    if (my !== token) return;
    if (off) ({ place, detail } = off);
    else return fail('No cargó', navigator.onLine
      ? 'Wikipedia no respondió. Vuelve a intentar en un momento.'
      : 'Sin conexión, y este lugar no está guardado para usar sin internet.', () => openFicha(app, lang, pageId));
  }
  if (my !== token) return;
  if (!detail) return fail(place.name, 'Este lugar no tiene artículo en Wikipedia en español ni en inglés.');

  const firstVisit = !seenDate(place.id);
  const seen = markSeen(place.id);
  const coords = place.lat != null ? place : detail.coords;
  const dist = app.pos && coords ? haversine(app.pos, coords) : null;
  const textLang = detail.wikiLang;

  const info = h('div', { class: 'facts', hidden: true });
  const photo = detail.photo && h('figure', { class: 'photo' },
    h('img', { src: detail.photo.src, alt: '', loading: 'lazy', decoding: 'async', width: 500, height: 333 }),
    h('figcaption', {},
      'Foto: ', detail.photo.author ? `${detail.photo.author}, ${detail.photo.license}` : 'créditos en Wikimedia Commons', ' · ',
      h('a', { href: detail.photo.pageUrl, target: '_blank', rel: 'noopener', text: 'ver en Commons' })));

  const langSwitch = h('div', { class: 'seg', role: 'group', 'aria-label': 'Idioma del texto' },
    ['es', 'en'].map((l) => h('button', {
      type: 'button', 'aria-pressed': String(app.lang === l), text: l === 'es' ? 'Español' : 'English',
      onclick: () => { if (app.lang !== l) { app.setLang(l); openFicha(app, lang, pageId); } },
    })));

  content.replaceChildren(...[
    h('div', { class: 'sheet-head' },
      place.category && h('span', { class: 'tab-cat', text: CATEGORY_LABEL[place.category] }),
      dist != null && h('span', { class: 'sheet-dist' }, h('b', { text: formatDistance(dist) }), ` · ${Math.max(1, walkingMinutes(dist))} min a pie`),
      h('span', { class: `stamp stamp-big${firstVisit ? ' stamp-new' : ''}`, text: stampLabel(seen) })),
    photo,
    h('h2', { id: 'sheet-title', class: 'sheet-title', text: detail.title }),
    detail.description && h('p', { class: 'sheet-desc', text: detail.description }),
    langSwitch,
    detail.offline && h('p', { class: 'note', text: 'Sin conexión: estás viendo la versión guardada en este teléfono.' }),
    detail.fallback && h('p', { class: 'note', text: app.lang === 'en'
      ? 'Este lugar no tiene artículo en inglés: se muestra el de Wikipedia en español.'
      : 'Este lugar no tiene artículo en español: se muestra el de Wikipedia en inglés.' }),
    h('div', { class: 'row actions' }, listenButton(app, () => `${detail.title}. ${detail.extract}`, textLang), tripButton(app, place)),
    h('div', { class: 'reading', lang: textLang }, paragraphs(detail.extract)),
    info,
    coords && h('section', { class: 'directions', 'aria-labelledby': 'dir-t' },
      h('h3', { id: 'dir-t', text: 'Cómo llegar a pie' }),
      h('div', { class: 'row' },
        h('a', { class: 'btn', href: googleMapsUrl(coords), target: '_blank', rel: 'noopener' }, icon('walk'), 'Google Maps'),
        h('a', { class: 'btn', href: appleMapsUrl(coords), target: '_blank', rel: 'noopener' }, icon('walk'), 'Apple Maps'))),
    h('p', { class: 'source' }, 'Texto: ', h('a', { href: detail.url, target: '_blank', rel: 'noopener', text: `«${detail.title}» en Wikipedia` }), ', licencia CC BY-SA 4.0.'),
  ].filter(Boolean));
  document.title = `${detail.title} · Callejea`;
  announce(`Ficha de ${detail.title}`);

  const website = detail.website;
  const osm = place.wikidata && navigator.onLine ? await fetchOsmDetails(place) : null;
  if (my !== token) return;
  const rows = [
    osm?.hours && ['Horario', osm.hours],
    osm?.fee && ['Entrada', osm.fee],
    (osm?.website || website) && ['Web', osm?.website || website],
  ].filter(Boolean);
  if (rows.length) {
    info.replaceChildren(h('dl', {}, ...rows.flatMap(([k, v]) => [h('dt', { text: k }),
      h('dd', {}, k === 'Web' ? h('a', { href: v, target: '_blank', rel: 'noopener', text: v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }) : v)])),
    ...(osm?.hours || osm?.fee ? [h('p', { class: 'note', text: 'Horario y precio según OpenStreetMap: pueden haber cambiado.' })] : []));
    info.hidden = false;
  }
}

addEventListener('hashchange', () => { if (!location.hash.startsWith('#/lugar/')) document.title = 'Callejea: guía de bolsillo para recorrer una ciudad'; });
