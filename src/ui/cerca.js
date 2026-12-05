// Cerca de mí: permiso de ubicación explicado, mapa en banda y lista de cupones por distancia.
import { fetchNearby } from '../places.js';
import { sortByDistance } from '../geo.js';
import { walkingMinutes } from '../route.js';
import { createMap } from '../map.js';
import { formatDistance, CATEGORY_LABEL } from '../format.js';
import { seenDate, stampLabel } from '../seen.js';
import { h, icon, announce } from './dom.js';

const RADIUS = 1500;
const RADIUS_WIDE = 5000;
let lastResult = null; // { center, radius, places, classified } de esta sesión

const isDark = () => document.documentElement.dataset.theme === 'dark'
  || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

export function couponList(places, app, { from } = {}) {
  return h('ol', { class: 'coupons' }, places.map((p) => {
    const d = from && p.lat != null ? (p.dist ?? null) : null;
    const [fig, unit] = d != null ? formatDistance(d).split(' ') : [null, null];
    const seen = seenDate(p.id);
    return h('li', { class: 'coupon' },
      h('a', { href: app.placeHref(p) },
        fig && h('span', { class: 'stub' }, h('span', { class: 'fig', text: fig }), h('span', { class: 'unit', text: unit })),
        h('span', { class: 'coupon-body' },
          h('span', { class: 'coupon-name', text: p.name }),
          h('span', { class: 'coupon-meta' },
            h('span', { class: 'tab-cat', text: CATEGORY_LABEL[p.category] || 'Lugar' }),
            d != null && h('span', { text: `${Math.max(1, walkingMinutes(d))} min a pie` }))),
        seen && h('span', { class: 'stamp', text: stampLabel(seen) })));
  }));
}

export function placesMap(el, app) {
  const map = createMap(el, { dark: isDark() });
  return map;
}

export function renderCerca(root, app) {
  app.setCity(lastResult ? 'Cerca de ti' : '');
  const mapEl = h('div', { class: 'map-band', role: 'region', 'aria-label': 'Mapa de lugares cercanos' });
  const body = h('div', { class: 'cerca-body' });
  root.append(h('h1', { class: 'sr-only', text: 'Cerca de ti' }), mapEl, body);
  let map = null;
  let alive = true;

  const showMap = (places, center) => {
    map ||= placesMap(mapEl, app);
    map.setPlaces(places, (id) => { const p = app.places.get(id); if (p) location.hash = app.placeHref(p); });
    map.setUser(center);
    map.fit([center, ...places.slice(0, 12)]);
  };

  const panel = (...kids) => body.replaceChildren(h('div', { class: 'panel' }, ...kids));

  function intro() {
    mapEl.hidden = true;
    panel(
      h('h2', { class: 'panel-title', text: 'Qué hay cerca de ti' }),
      h('p', { text: 'Callejea usa tu ubicación para buscar lugares con historia a tu alrededor. Se queda en este teléfono: no la guardamos ni la enviamos a un servidor nuestro. A Wikipedia solo llega redondeada a unos 100 metros.' }),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: locate }, icon('locate'), 'Cerca de mí'),
      h('p', { class: 'muted' }, '¿Prefieres no compartirla? ', h('a', { href: '#/buscar', text: 'Busca una ciudad' }), '.'),
    );
  }

  function locate() {
    if (!navigator.geolocation) return denied('Este navegador no permite usar la ubicación.');
    panel(h('p', { class: 'loading', text: 'Buscando dónde estás…' }));
    announce('Buscando dónde estás');
    navigator.geolocation.getCurrentPosition(
      (pos) => { app.pos = { lat: pos.coords.latitude, lon: pos.coords.longitude }; load(app.pos, RADIUS); },
      (err) => denied(err.code === 1
        ? 'No diste permiso para usar tu ubicación. Puedes activarlo en los ajustes del navegador o buscar una ciudad.'
        : 'No pudimos saber dónde estás (el GPS tardó demasiado). Prueba otra vez o busca una ciudad.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  }

  function denied(msg) {
    mapEl.hidden = true;
    panel(
      h('h2', { class: 'panel-title', text: 'Sin ubicación' }),
      h('p', { text: msg }),
      h('div', { class: 'row' },
        h('a', { class: 'btn btn-primary', href: '#/buscar', text: 'Buscar una ciudad' }),
        h('button', { class: 'btn', type: 'button', onclick: locate, text: 'Reintentar' })),
    );
    announce(msg);
  }

  async function load(center, radius) {
    if (!navigator.onLine) {
      panel(h('h2', { class: 'panel-title', text: 'Sin conexión' }),
        h('p', { text: 'Para buscar lugares nuevos hace falta internet. Lo que guardaste para usar sin conexión está en Mi viaje.' }),
        h('a', { class: 'btn', href: '#/viaje', text: 'Ir a Mi viaje' }));
      return;
    }
    panel(h('p', { class: 'loading', text: 'Buscando lugares cerca…' }));
    announce('Buscando lugares cerca');
    try {
      const res = await fetchNearby(center, radius);
      if (!alive) return;
      lastResult = { center, radius, ...res };
      show();
    } catch {
      if (!alive) return;
      panel(h('h2', { class: 'panel-title', text: 'No cargó' }),
        h('p', { text: 'Wikipedia no respondió. Revisa tu conexión y vuelve a intentar.' }),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => load(center, radius), text: 'Reintentar' }));
    }
  }

  function show() {
    const { center, radius, places, classified } = lastResult;
    app.setCity('Cerca de ti');
    if (!places.length) {
      mapEl.hidden = true;
      panel(h('h2', { class: 'panel-title', text: 'Nada a la vista' }),
        h('p', { text: `No encontramos lugares con artículo en Wikipedia a menos de ${formatDistance(radius)}.` }),
        radius < RADIUS_WIDE
          ? h('button', { class: 'btn btn-primary', type: 'button', onclick: () => load(center, RADIUS_WIDE), text: `Ampliar a ${formatDistance(RADIUS_WIDE)}` })
          : h('a', { class: 'btn', href: '#/buscar', text: 'Buscar una ciudad' }));
      announce('No hay lugares cerca');
      return;
    }
    const sorted = sortByDistance(places, app.pos || center);
    app.remember(sorted);
    mapEl.hidden = false;
    showMap(sorted, app.pos || center);
    body.replaceChildren(...[
      h('div', { class: 'list-head' },
        h('h2', { text: `${sorted.length} lugares a menos de ${formatDistance(radius)}` }),
        h('button', { class: 'btn btn-small', type: 'button', onclick: locate, 'aria-label': 'Actualizar mi ubicación' }, icon('locate'), 'Actualizar')),
      !classified && h('p', { class: 'note', text: 'Wikidata no respondió: la lista sale sin categorías y puede incluir algo que no es un lugar.' }),
      couponList(sorted, app, { from: center }),
      radius < RADIUS_WIDE && h('button', { class: 'btn btn-wide', type: 'button', onclick: () => load(center, RADIUS_WIDE), text: `Ampliar a ${formatDistance(RADIUS_WIDE)}` }),
    ].filter(Boolean));
    announce(`${sorted.length} lugares cerca`);
  }

  if (lastResult) show(); else intro();
  return () => { alive = false; };
}
