// Cerca de mí: permiso de ubicación explicado, mapa en banda y lista de cupones por distancia.
import { fetchNearby } from '../places.js';
import { fetchPlaceDetail } from '../wiki.js';
import { shouldAlert, needsRefetch } from '../walk.js';
import { sortByDistance, haversine } from '../geo.js';
import { walkingMinutes } from '../route.js';
import { createMap } from '../map.js';
import { formatDistance, CATEGORY_LABEL } from '../format.js';
import { seenDate, stampLabel } from '../seen.js';
import { h, icon, announce } from './dom.js';

const RADIUS = 1500;
const RADIUS_WIDE = 5000;
let lastResult = null; // { center, radius, places, classified } de esta sesión
const walk = { on: false, watchId: null, alerted: new Set(), lastCenter: null, wake: null, autoread: false, keepAwake: false, alert: null };

const isDark = () => document.documentElement.dataset.theme === 'dark'
  || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);

export function couponList(places, app, { from } = {}) {
  return h('ol', { class: 'coupons' }, places.map((p) => {
    const d = from && p.lat != null ? (p.dist ?? null) : null;
    const [fig, unit] = d != null ? formatDistance(d).split(' ') : [null, null];
    const seen = seenDate(p.id);
    return h('li', { class: 'coupon', 'data-id': p.id },
      h('a', { href: app.placeHref(p) },
        fig && h('span', { class: 'stub' }, h('span', { class: 'fig', text: fig }), h('span', { class: 'unit', text: unit })),
        h('span', { class: 'coupon-body' },
          h('span', { class: 'coupon-name', text: p.name }),
          h('span', { class: 'coupon-meta' },
            h('span', { class: 'tab-cat', text: CATEGORY_LABEL[p.category] || 'Lugar' }),
            d != null && h('span', { class: 'walk-min', text: `${Math.max(1, walkingMinutes(d))} min a pie` }))),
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
  let lastSorted = [];

  const showMap = (places, center) => {
    map ||= placesMap(mapEl, app);
    map.setPlaces(places, (id) => { const p = app.places.get(id); if (p) location.hash = app.placeHref(p); });
    map.setUser(center);
    if (!walk.on) map.fit([center, ...places.slice(0, 12)]);
  };

  const panel = (...kids) => body.replaceChildren(h('div', { class: 'panel' }, ...kids));

  // Al rehacer la lista el foco vuelve al mismo enlace o al mismo control de caminata (WCAG 2.4.3).
  function keepFocus(paint) {
    const a = document.activeElement;
    const inWalk = a?.closest?.('.walk');
    const idx = inWalk ? [...inWalk.querySelectorAll('button, input, a')].indexOf(a) : -1;
    const href = !inWalk && body.contains(a) ? a.getAttribute('href') : null;
    paint();
    const target = idx >= 0 ? body.querySelectorAll('.walk button, .walk input, .walk a')[idx]
      : href ? body.querySelector(`a[href="${CSS.escape(href)}"]`) : null;
    target?.focus({ preventScroll: true });
  }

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

  function show(quiet = false) {
    const { center, radius, places, classified } = lastResult;
    app.setCity('Cerca de ti');
    if (!places.length) {
      mapEl.hidden = true;
      panel(...[h('h2', { class: 'panel-title', text: 'Nada a la vista' }),
        h('p', { text: `No encontramos lugares con artículo en Wikipedia a menos de ${formatDistance(radius)}.` }),
        h('div', { class: 'row' }, ...[
          radius < RADIUS_WIDE && h('button', { class: 'btn btn-primary', type: 'button', onclick: () => load(center, RADIUS_WIDE), text: `Ampliar a ${formatDistance(RADIUS_WIDE)}` }),
          h('a', { class: 'btn', href: '#/buscar', text: 'Buscar una ciudad' })].filter(Boolean)),
        walk.on && walkPanel(), // con la caminata encendida, el botón para apagarla no puede desaparecer
      ].filter(Boolean));
      if (!quiet) announce('No hay lugares cerca');
      return;
    }
    const sorted = sortByDistance(places, app.pos || center);
    lastSorted = sorted;
    app.remember(sorted);
    mapEl.hidden = false;
    showMap(sorted, app.pos || center);
    body.replaceChildren(...[
      h('div', { class: 'list-head' },
        h('h2', { text: `${sorted.length} lugares a menos de ${formatDistance(radius)}` }),
        h('button', { class: 'btn btn-small', type: 'button', onclick: locate, 'aria-label': 'Actualizar mi ubicación' }, icon('locate'), 'Actualizar')),
      !classified && h('p', { class: 'note', text: 'Wikidata no respondió: la lista sale sin categorías y puede incluir algo que no es un lugar.' }),
      walkPanel(),
      couponList(sorted, app, { from: center }),
      radius < RADIUS_WIDE && h('button', { class: 'btn btn-wide', type: 'button', onclick: () => load(center, RADIUS_WIDE), text: `Ampliar a ${formatDistance(RADIUS_WIDE)}` }),
    ].filter(Boolean));
    if (!quiet) announce(`${sorted.length} lugares cerca`);
  }

  function walkPanel() {
    const box = h('section', { class: 'walk', 'aria-labelledby': 'walk-t' });
    const toggle = h('button', { class: 'btn', type: 'button', 'aria-pressed': String(walk.on), onclick: () => (walk.on ? stopWalk() : startWalk()) },
      icon('walk'), walk.on ? 'Modo caminata: activo' : 'Modo caminata');
    const opt = (key, text) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: walk[key], onchange: (e) => { walk[key] = e.target.checked; if (key === 'keepAwake') syncWake(); } }), text);
    box.append(...[
      h('h2', { id: 'walk-t', class: 'sr-only', text: 'Modo caminata' }),
      toggle,
      walk.on && h('p', { class: 'muted', text: 'El teléfono vibra cuando pasas a menos de 60 m de un lugar. Usa el GPS todo el tiempo y gasta más batería; se apaga si sales de esta pantalla.' }),
      walk.on && h('div', { class: 'checks' }, opt('autoread', 'Leer en voz alta al llegar'), 'wakeLock' in navigator && opt('keepAwake', 'Mantener la pantalla encendida (gasta batería)')),
      walk.alert && h('div', { class: 'walk-alert', role: 'status' },
        h('p', {}, 'Estás junto a ', h('strong', { text: walk.alert.name })),
        h('a', { class: 'btn btn-primary', href: app.placeHref(walk.alert), text: 'Abrir ficha' })),
    ].filter(Boolean));
    return box;
  }

  async function syncWake() {
    try {
      if (walk.on && walk.keepAwake && !walk.wake) walk.wake = await navigator.wakeLock.request('screen');
      else if ((!walk.on || !walk.keepAwake) && walk.wake) { await walk.wake.release(); walk.wake = null; }
    } catch { walk.wake = null; }
  }

  function startWalk() {
    if (!navigator.geolocation) return;
    walk.on = true;
    walk.lastCenter = lastResult?.center || null;
    walk.watchId = navigator.geolocation.watchPosition(onWalkPos, () => {}, { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
    syncWake();
    announce('Modo caminata activado');
    show(true);
    body.querySelector('.walk .btn')?.focus();
  }

  // Entre lecturas del GPS solo cambian las cifras de distancia: la lista no se reordena bajo el dedo.
  function refreshDistances() {
    for (const li of body.querySelectorAll('.coupon[data-id]')) {
      const p = lastSorted.find((x) => x.id === li.dataset.id);
      if (!p) continue;
      const d = haversine(app.pos, p);
      const [fig, unit] = formatDistance(d).split(' ');
      li.querySelector('.fig').textContent = fig;
      li.querySelector('.unit').textContent = unit;
      const min = li.querySelector('.walk-min');
      if (min) min.textContent = `${Math.max(1, walkingMinutes(d))} min a pie`;
    }
  }

  async function onWalkPos(pos) {
    if (!alive) return;
    app.pos = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    map?.setUser(app.pos);
    let refetched = false;
    if (navigator.onLine && needsRefetch(app.pos, walk.lastCenter)) {
      walk.lastCenter = app.pos;
      try { lastResult = { center: app.pos, radius: RADIUS, ...(await fetchNearby(app.pos, RADIUS)) }; refetched = true; } catch { /* seguimos con la lista anterior */ }
      if (!alive) return;
    }
    const hit = lastResult && shouldAlert(app.pos, lastResult.places, walk.alerted);
    if (hit) {
      walk.alerted.add(hit.id);
      walk.alert = hit;
      navigator.vibrate?.(200);
      announce(`Estás junto a ${hit.name}`);
      if (walk.autoread && app.player) {
        fetchPlaceDetail(hit, app.lang).then((d) => { if (d && walk.on) app.player.play(`${d.title}. ${d.extract}`, d.wikiLang); }).catch(() => {});
      }
    }
    if (refetched) { keepFocus(() => show(true)); return; }
    refreshDistances();
    if (hit) keepFocus(() => body.querySelector('.walk')?.replaceWith(walkPanel()));
  }

  function stopWalk(quiet) {
    if (walk.watchId != null) navigator.geolocation.clearWatch(walk.watchId);
    Object.assign(walk, { on: false, watchId: null, alert: null });
    syncWake();
    if (!quiet) { announce('Modo caminata apagado'); show(true); body.querySelector('.walk .btn')?.focus(); }
  }

  const onHide = () => { if (document.hidden && walk.on) stopWalk(true); };
  document.addEventListener('visibilitychange', onHide);

  if (lastResult) show(); else intro();
  return () => { alive = false; if (walk.on) stopWalk(true); document.removeEventListener('visibilitychange', onHide); map?.destroy(); };
}
