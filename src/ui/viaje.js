// Mi viaje: talonario de cupones por zona, ruta del día, Google Maps por tramos y guardado sin conexión.
import { buildRoute, routeDistance, walkingMinutes, googleMapsLegs } from '../route.js';
import { haversine } from '../geo.js';
import { formatDistance, CATEGORY_LABEL } from '../format.js';
import { seenDate, stampLabel } from '../seen.js';
import { couponList, placesMap } from './cerca.js';
import { saveControl, savedList } from './guardado.js';
import { h, icon, announce } from './dom.js';

let activeZone = 0;

export function renderViaje(root, app) {
  app.setCity('Mi viaje');
  root.append(h('h1', { class: 'sr-only', text: 'Mi viaje' }));
  const body = h('div', { class: 'viaje' });
  const savedBox = h('div', { class: 'cerca-body' });
  root.append(body, savedBox);
  // Un solo mapa por zona: subir, bajar u ordenar paradas lo reutiliza en vez de crear otro.
  let map = null;
  let mapEl = null;
  let mapZone = null;
  const dropMap = () => { map?.destroy(); map = null; mapEl = null; mapZone = null; };

  function moveInGroup(group, id, delta) {
    const ids = group.places.map((p) => p.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    const inGroup = new Set(ids);
    let k = 0;
    app.trip.setOrder(app.trip.list().map((p) => (inGroup.has(p.id) ? ids[k++] : p.id)));
    paint();
    body.querySelector(`[data-move="${id}:${delta}"]`)?.focus();
    announce(`${group.places[i].name} movido ${delta < 0 ? 'arriba' : 'abajo'}`);
  }

  function optimize(group, start) {
    const route = buildRoute(group.places, start);
    const inGroup = new Set(route.map((p) => p.id));
    let k = 0;
    app.trip.setOrder(app.trip.list().map((p) => (inGroup.has(p.id) ? route[k++].id : p.id)));
    paint();
    announce('Ruta ordenada por cercanía');
  }

  function couponRow(group, p, i) {
    const seen = seenDate(p.id);
    const last = i === group.places.length - 1;
    return h('li', { class: 'trip-item' },
      h('div', { class: 'coupon trip-coupon' },
        h('a', { href: app.placeHref(p) },
          h('span', { class: 'stub' }, h('span', { class: 'fig', text: String(i + 1) }), h('span', { class: 'unit', text: 'parada' })),
          h('span', { class: 'coupon-body' },
            h('span', { class: 'coupon-name', text: p.name }),
            h('span', { class: 'coupon-meta' }, p.category && h('span', { class: 'tab-cat', text: CATEGORY_LABEL[p.category] }))),
          seen && h('span', { class: 'stamp', text: stampLabel(seen) })),
        h('div', { class: 'trip-tools' },
          h('button', { class: 'icon-btn', type: 'button', 'data-move': `${p.id}:-1`, disabled: i === 0, 'aria-label': `Subir ${p.name}`, onclick: () => moveInGroup(group, p.id, -1) }, icon('up')),
          h('button', { class: 'icon-btn', type: 'button', 'data-move': `${p.id}:1`, disabled: last, 'aria-label': `Bajar ${p.name}`, onclick: () => moveInGroup(group, p.id, 1) }, icon('down')),
          h('button', { class: 'icon-btn', type: 'button', 'aria-label': `Quitar ${p.name} de Mi viaje`, onclick: () => { app.trip.remove(p.id); paint(); announce(`${p.name} quitado`); } }, icon('trash')))),
      !last && (() => {
        const d = haversine(p, group.places[i + 1]);
        return h('p', { class: 'leg' }, h('span', { text: `${Math.max(1, walkingMinutes(d))} min a pie · ${formatDistance(d)}` }));
      })());
  }

  function paint() {
    const groups = app.trip.groups();
    if (!groups.length) {
      body.replaceChildren(h('div', { class: 'panel' },
        h('h2', { class: 'panel-title', text: 'Tu talonario está vacío' }),
        h('p', { text: 'Abre un lugar desde Cerca o Buscar y toca «Guardar en Mi viaje». Aquí los verás en orden, con la ruta del día.' }),
        h('div', { class: 'row' }, h('a', { class: 'btn btn-primary', href: '#/cerca', text: 'Ver qué hay cerca' }), h('a', { class: 'btn', href: '#/buscar', text: 'Buscar ciudad' }))));
      dropMap();
      return;
    }
    activeZone = Math.min(activeZone, groups.length - 1);
    const group = groups[activeZone];
    const start = app.pos && haversine(app.pos, group.places[0]) < 15000 ? app.pos : null;
    const total = routeDistance(group.places);
    const legs = group.places.length > 1 ? googleMapsLegs(group.places, { fromHere: Boolean(start) }) : [];
    const zoneKey = `${activeZone}:${group.name}`;
    const fresh = mapZone !== zoneKey;
    if (fresh) {
      dropMap();
      mapEl = h('div', { class: 'map-band', role: 'region', 'aria-label': `Mapa de la ruta en ${group.name}` });
      mapZone = zoneKey;
    }
    body.replaceChildren(...[
      groups.length > 1 && h('div', { class: 'seg zones pad', role: 'group', 'aria-label': 'Zona del viaje' },
        groups.map((g, i) => h('button', { type: 'button', 'aria-pressed': String(i === activeZone), text: g.name, onclick: () => { activeZone = i; paint(); } }))),
      mapEl,
      h('div', { class: 'cerca-body' }, ...[
        h('div', { class: 'list-head' },
          h('h2', { text: `${group.name} · ${group.places.length} ${group.places.length === 1 ? 'lugar' : 'lugares'}` })),
        group.places.length > 1 && h('p', { class: 'route-total' },
          h('b', { text: formatDistance(total) }), ' en línea recta · ', h('b', { text: `${walkingMinutes(total)} min` }), ' a pie (estimado a 4,5 km/h; por las calles será más).'),
        h('ol', { class: 'trip-list' }, group.places.map((p, i) => couponRow(group, p, i))),
        group.places.length > 2 && h('button', { class: 'btn btn-wide', type: 'button', onclick: () => optimize(group, start),
          text: start ? 'Ordenar ruta desde donde estoy' : 'Ordenar ruta por cercanía' }),
        legs.length && h('div', { class: 'row gmaps' }, legs.map((u, i) => h('a', { class: 'btn', href: u, target: '_blank', rel: 'noopener' },
          icon('walk'), legs.length === 1 ? 'Abrir ruta en Google Maps' : `Google Maps: tramo ${i + 1}`))),
        saveControl(app, { id: `viaje-${group.name}`, name: `Mi viaje: ${group.name}`, places: group.places }),
      ].filter(Boolean)),
    ].filter(Boolean));
    if (fresh) map = placesMap(mapEl, app);
    map.setPlaces(group.places, (id) => { const p = group.places.find((x) => x.id === id); if (p) location.hash = app.placeHref(p); });
    map.setRoute(start ? [start, ...group.places] : group.places);
    map.setUser(start);
    if (fresh) map.fit(start ? [start, ...group.places] : group.places);
  }

  const showSaved = (s) => {
    const panel = h('div', { class: 'saved-open' },
      h('h3', { class: 'section-title', text: s.name }),
      couponList(s.places, app));
    app.remember(s.places);
    savedBox.querySelector('.saved-open')?.remove();
    savedBox.append(panel);
    panel.querySelector('a')?.focus();
  };

  paint();
  savedBox.append(savedList(app, { onOpen: showSaved }), h('p', { class: 'foot-link' }, h('a', { href: '#/creditos', text: 'Créditos, privacidad y apariencia' })));
  return dropMap;
}
