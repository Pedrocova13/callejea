// Ficha del lugar: hoja que sube desde abajo (dialog nativo: foco atrapado y Esc para cerrar).
import { fetchPlaceDetail, placeFromPage } from '../wiki.js';
import { fetchOsmDetails } from '../places.js';
import { haversine } from '../geo.js';
import { googleMapsUrl, appleMapsUrl, walkingMinutes } from '../route.js';
import { formatDistance, CATEGORY_LABEL, httpUrl } from '../format.js';
import { markSeen, seenDate, stampLabel } from '../seen.js';
import { listOffline, getOfflineDetail } from '../offline.js';
import { guiaConfig, getGuia } from '../guia.js';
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

function listenButton(app, getText, getLang, lang) {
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
    else app.player.play(getText(), getLang());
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

const MODES = [['guia', 'Guía'], ['ninos', 'Para niños'], ['corto', 'Corta']];
const GUIA_ERR = {
  limite: 'Hoy se alcanzó el tope diario de versiones guía (son gratis y tienen límite). El texto de Wikipedia sigue aquí.',
  robot: 'No pudimos comprobar que no eres un robot. Prueba otra vez.',
  ia: 'La versión guía no está disponible ahora. El texto de Wikipedia sigue aquí.',
  red: 'Sin conexión con Callejea. El texto de Wikipedia sigue aquí.',
};

// Versión guía con IA: reescribe solo lo que dice Wikipedia. Se oculta si el servidor la tiene apagada.
async function guiaSection(app, detail, slot, showText, original) {
  // guardada sin conexión, o hecha antes en esta sesión
  const saved = detail.guia?.guia ? detail.guia : app.guias.get(`${detail.wikiLang}:${detail.pageId}`) || null;
  const cfg = navigator.onLine ? await guiaConfig() : { enabled: false };
  if (!cfg.enabled && !saved) return;
  let mode = saved?.mode || 'guia';
  const status = h('p', { class: 'guia-status', role: 'status' });
  const ts = h('div', { class: 'ts' });
  const toggle = h('button', { class: 'btn btn-small', type: 'button', hidden: true });
  let current = null;
  const paintToggle = (onGuia) => {
    toggle.hidden = !current;
    toggle.textContent = onGuia ? 'Ver texto original' : 'Ver versión guía';
    toggle.onclick = () => { showText(onGuia ? original : current); paintToggle(!onGuia); };
  };
  const use = (g) => {
    current = { text: g.text, lang: g.outLang || app.lang, source: g.source };
    app.guias.set(`${detail.wikiLang}:${detail.pageId}`, { guia: g, mode, outLang: current.lang });
    showText(current);
    paintToggle(true);
  };
  const make = h('button', { class: 'btn', type: 'button', disabled: !cfg.enabled, text: 'Crear versión guía' });
  make.addEventListener('click', async () => {
    make.disabled = true;
    status.textContent = 'Escribiendo la versión guía…';
    const g = await getGuia(detail, mode, app.lang, ts);
    make.disabled = false;
    if (g.error) { status.textContent = GUIA_ERR[g.error]; return; }
    status.textContent = 'Lista. Puedes escucharla con el botón Escuchar.';
    use({ ...g, outLang: app.lang });
  });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Estilo de la versión guía' },
    MODES.map(([m, t]) => h('button', { type: 'button', 'aria-pressed': String(m === mode), text: t,
      onclick: (e) => { mode = m; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); } })));
  slot.replaceChildren(h('section', { class: 'guia', 'aria-labelledby': 'guia-t' },
    h('h3', { id: 'guia-t', text: 'Versión guía' }),
    h('p', { class: 'muted', text: 'Un texto más fácil de escuchar, escrito con IA usando solo lo que dice Wikipedia.' }),
    seg, h('div', { class: 'row' }, make, toggle), ts, status));
  if (saved) use({ ...saved.guia, outLang: saved.outLang });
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
      ? 'Wikipedia no respondió. Vuelve a intentarlo en un momento.'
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
    // Si la foto no carga (sin red y fuera del guardado, o Wikimedia falla) se quita entera: nada de hueco con ícono roto.
    h('img', { src: detail.photo.src, alt: '', loading: 'lazy', decoding: 'async', width: 500, height: 333, onerror: (e) => e.currentTarget.closest('figure')?.remove() }),
    h('figcaption', {},
      'Foto: ', detail.photo.author ? `${detail.photo.author}, ${detail.photo.license}` : 'créditos en Wikimedia Commons', ' · ',
      h('a', { href: detail.photo.pageUrl, target: '_blank', rel: 'noopener', text: 'ver en Commons' })));

  // Texto que se ve y se escucha: el de Wikipedia o la versión guía.
  const original = { text: `${detail.title}. ${detail.extract}`, lang: textLang };
  let shown = original;
  const reading = h('div', { class: 'reading', lang: textLang }, paragraphs(detail.extract));
  const showText = (t) => {
    app.player?.stop();
    shown = t;
    reading.lang = t.lang;
    reading.replaceChildren(...paragraphs(t === original ? detail.extract : t.text),
      ...(t === original ? [] : [h('p', { class: 'source' }, 'Versión guía hecha con IA a partir de Wikipedia: ',
        h('a', { href: t.source.url, target: '_blank', rel: 'noopener', text: `«${t.source.title}»` }), ' (CC BY-SA 4.0).')]));
  };
  const guiaSlot = h('div', { class: 'guia-slot' });
  guiaSection(app, detail, guiaSlot, showText, original);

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
    h('div', { class: 'row actions' }, listenButton(app, () => shown.text, () => shown.lang, textLang), tripButton(app, place)),
    guiaSlot,
    reading,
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

  const website = httpUrl(detail.website);
  const osm = place.wikidata && navigator.onLine ? await fetchOsmDetails(place) : null;
  if (my !== token) return;
  const rows = [
    osm?.hours && ['Horario', osm.hours],
    osm?.fee && ['Entrada', osm.fee],
    (httpUrl(osm?.website) || website) && ['Web', httpUrl(osm?.website) || website],
  ].filter(Boolean);
  if (rows.length) {
    info.replaceChildren(h('dl', {}, ...rows.flatMap(([k, v]) => [h('dt', { text: k }),
      h('dd', {}, k === 'Web' ? h('a', { href: v, target: '_blank', rel: 'noopener', text: v.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') }) : v)])),
    ...(osm?.hours || osm?.fee ? [h('p', { class: 'note', text: 'Horario y precio según OpenStreetMap: pueden haber cambiado.' })] : []));
    info.hidden = false;
  }
}

addEventListener('hashchange', () => { if (!location.hash.startsWith('#/lugar/')) document.title = 'Callejea: guía de bolsillo para recorrer una ciudad'; });
