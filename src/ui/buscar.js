// Buscar una ciudad (Nominatim: una petición por toque, sin autocompletar) y ver sus lugares.
import { searchCity } from '../search.js';
import { fetchNearby } from '../places.js';
import { fetchCityGuide } from '../wiki.js';
import { formatDistance } from '../format.js';
import { couponList, placesMap } from './cerca.js';
import { saveControl } from './guardado.js';
import { h, announce } from './dom.js';

const RADIUS = 3000;
const RADIUS_WIDE = 6000;
let state = { q: '', results: null, city: null }; // se conserva al cambiar de pestaña

export function renderBuscar(root, app) {
  let alive = true;
  const input = h('input', { id: 'q', type: 'search', name: 'q', autocomplete: 'off', enterkeyhint: 'search', required: true, value: state.q, placeholder: 'Ej.: Valparaíso, Roma' });
  const submit = h('button', { class: 'btn btn-primary', type: 'submit', text: 'Buscar' });
  const offline = h('p', { class: 'note', hidden: navigator.onLine, text: 'Sin conexión no se pueden buscar ciudades. Lo que guardaste está en Mi viaje.' });
  const form = h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); search(); } },
    h('label', { for: 'q', text: 'Ciudad o pueblo' }), h('div', { class: 'search-row' }, input, submit), offline);
  const out = h('div', { class: 'search-out' });
  root.append(h('h1', { class: 'sr-only', text: 'Buscar una ciudad' }), form, out);
  const syncNet = () => { offline.hidden = navigator.onLine; submit.disabled = !navigator.onLine; };
  addEventListener('online', syncNet);
  addEventListener('offline', syncNet);
  syncNet();

  async function search() {
    const q = input.value.trim();
    if (!q) return;
    state = { q, results: null, city: null };
    out.replaceChildren(h('p', { class: 'loading pad', text: 'Buscando…' }));
    try {
      const seen = new Set();
      state.results = (await searchCity(q)).filter((r) => !seen.has(r.label) && seen.add(r.label));
      if (alive) results();
    } catch {
      if (alive) out.replaceChildren(h('div', { class: 'panel' }, h('p', { text: 'El buscador de OpenStreetMap no respondió. Vuelve a intentarlo en unos segundos.' })));
    }
  }

  function results() {
    app.setCity('');
    const list = state.results;
    if (!list.length) {
      out.replaceChildren(h('div', { class: 'panel' }, h('p', { text: `No encontramos ninguna ciudad llamada «${state.q}». Revisa cómo se escribe o prueba con el nombre en su idioma.` })));
      announce('Sin resultados');
      return;
    }
    out.replaceChildren(h('h2', { class: 'section-title pad', text: 'Elige la ciudad' }),
      h('ul', { class: 'results' }, list.map((r) => h('li', {},
        h('button', { class: 'result', type: 'button', onclick: () => openCity(r) },
          h('span', { class: 'coupon-name', text: r.name }), h('span', { class: 'muted', text: r.label }))))));
    announce(`${list.length} resultados`);
    out.querySelector('.result')?.focus();
  }

  async function openCity(r, radius = RADIUS) {
    state.city = { ...r, radius, places: null, classified: true, guide: null };
    app.setCity(r.name);
    out.replaceChildren(h('p', { class: 'loading pad', text: `Buscando lugares en ${r.name}…` }));
    announce(`Buscando lugares en ${r.name}`);
    try {
      const [res, guide] = await Promise.all([
        fetchNearby(r, radius, { rank: 'notability', limit: 60 }),
        fetchCityGuide(r.name, app.lang).catch(() => null), // Wikivoyage puede no tener la ciudad o estar saturado
      ]);
      if (!alive) return;
      Object.assign(state.city, { places: res.places.filter((p) => p.name.toLowerCase() !== r.name.toLowerCase()).map((p) => ({ ...p, city: r.name })), classified: res.classified, guide });
      city();
    } catch {
      if (alive) out.replaceChildren(h('div', { class: 'panel' }, h('p', { text: 'Wikipedia no respondió. Revisa tu conexión y vuelve a intentar.' }),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openCity(r, radius), text: 'Reintentar' })));
    }
  }

  function city() {
    const c = state.city;
    app.setCity(c.name);
    app.remember(c.places);
    const has = c.places.length > 0;
    const mapEl = h('div', { class: 'map-band', role: 'region', 'aria-label': `Mapa de ${c.name}` });
    const guide = c.guide && (c.guide.understand || c.guide.see) && h('details', { class: 'guide' }, ...[
      h('summary', { text: 'Consejos de viaje (Wikivoyage)' }),
      c.guide.understand && h('p', { text: c.guide.understand }),
      c.guide.see && h('p', { text: c.guide.see }),
      h('p', { class: 'source' }, 'Texto: ', h('a', { href: c.guide.url, target: '_blank', rel: 'noopener', text: `«${c.guide.title}» en Wikivoyage` }), ', licencia CC BY-SA 4.0.'),
    ].filter(Boolean));
    out.replaceChildren(...[
      h('div', { class: 'city-head pad' },
        h('h2', { class: 'city-title', text: c.name }),
        h('button', { class: 'btn btn-small', type: 'button', onclick: results, text: 'Otra ciudad' })),
      has && mapEl,
      h('div', { class: 'cerca-body' }, ...[
        guide,
        !has && h('div', { class: 'panel' }, h('p', { text: `No encontramos lugares con artículo en Wikipedia a menos de ${formatDistance(c.radius)} del centro.` })),
        has && h('div', { class: 'list-head' }, h('h2', { text: `${c.places.length} lugares a menos de ${formatDistance(c.radius)} del centro` })),
        !c.classified && h('p', { class: 'note', text: 'Wikidata no respondió: la lista sale sin categorías y puede incluir algo que no es un lugar.' }),
        has && couponList(c.places, app, { from: c }),
        c.radius < RADIUS_WIDE && h('button', { class: 'btn btn-wide', type: 'button', onclick: () => openCity(c, RADIUS_WIDE), text: `Ampliar a ${formatDistance(RADIUS_WIDE)}` }),
        has && saveControl(app, { id: `ciudad-${c.lat.toFixed(3)},${c.lon.toFixed(3)}`, name: c.name, places: c.places }),
      ].filter(Boolean)),
    ].filter(Boolean));
    if (has) {
      const map = placesMap(mapEl, app);
      map.setPlaces(c.places, (id) => { const p = app.places.get(id); if (p) location.hash = app.placeHref(p); });
      map.fit(c.places);
    }
    announce(`${c.places.length} lugares en ${c.name}`);
  }

  if (state.city?.places) city(); else if (state.results) results(); else if (!state.q && matchMedia('(pointer: fine)').matches) input.focus(); // en el teléfono abriría el teclado sin pedirlo
  return () => { alive = false; removeEventListener('online', syncNet); removeEventListener('offline', syncNet); };
}
