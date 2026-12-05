import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRoute, nearestNeighbor, routeDistance, walkingMinutes,
  googleMapsLegs, googleMapsUrl, appleMapsUrl, groupByZone,
} from '../src/route.js';

const p = (id, lat, lon, extra = {}) => ({ id, name: id, lat, lon, ...extra });

test('buildRoute ordena puntos en línea aunque lleguen desordenados', () => {
  const pts = [p('c', 0, 0.003), p('a', 0, 0.001), p('d', 0, 0.004), p('b', 0, 0.002)];
  assert.deepEqual(buildRoute(pts, { lat: 0, lon: 0 }).map((x) => x.id), ['a', 'b', 'c', 'd']);
});

test('la optimización mejora al vecino más cercano cuando este deja un tramo largo al final', () => {
  const start = { lat: 0, lon: 0 };
  const pts = [p('a', 0.001, 0), p('b', 0.002, 0), p('c', -0.0015, 0)];
  const nn = nearestNeighbor(pts, start);
  const best = buildRoute(pts, start);
  assert.ok(routeDistance(best, start) < routeDistance(nn, start));
  assert.deepEqual(best.map((x) => x.id), ['c', 'a', 'b']);
});

test('buildRoute sin start parte del primer lugar', () => {
  const pts = [p('x', 0, 0), p('z', 0, 0.002), p('y', 0, 0.001)];
  assert.deepEqual(buildRoute(pts).map((x) => x.id), ['x', 'y', 'z']);
});

test('buildRoute con 0 o 1 lugares', () => {
  assert.deepEqual(buildRoute([]), []);
  assert.deepEqual(buildRoute([p('solo', 1, 1)]).map((x) => x.id), ['solo']);
});

test('walkingMinutes a 4,5 km/h', () => {
  assert.equal(walkingMinutes(4500), 60);
  assert.equal(walkingMinutes(0), 0);
});

test('googleMapsLegs parte 12 paradas en 2 tramos encadenados de máximo 9 intermedias', () => {
  const pts = Array.from({ length: 12 }, (_, i) => p(`p${i}`, -33.4 - i * 0.001, -70.6));
  const urls = googleMapsLegs(pts);
  assert.equal(urls.length, 2);
  const u1 = new URL(urls[0]);
  const u2 = new URL(urls[1]);
  assert.equal(u1.searchParams.get('travelmode'), 'walking');
  assert.equal(u1.searchParams.get('waypoints').split('|').length, 9);
  assert.equal(u1.searchParams.get('destination'), u2.searchParams.get('origin'));
  assert.equal(u1.searchParams.get('origin'), '-33.40000,-70.60000');
});

// Privacidad: la posición del usuario no va en el enlace; Google Maps parte de "Tu ubicación".
test('googleMapsLegs desde donde estoy no pone coordenadas de origen en el primer tramo', () => {
  const urls = googleMapsLegs([p('a', 1, 2), p('b', 1.001, 2)], { fromHere: true });
  const u = new URL(urls[0]);
  assert.equal(u.searchParams.get('origin'), null);
  assert.equal(u.searchParams.get('waypoints'), '1.00000,2.00000');
  assert.equal(u.searchParams.get('destination'), '1.00100,2.00000');
});

test('googleMapsLegs desde donde estoy con 12 paradas: el 2.º tramo sale de la última del 1.º', () => {
  const pts = Array.from({ length: 12 }, (_, i) => p(`p${i}`, -33.4 - i * 0.001, -70.6));
  const [u1, u2] = googleMapsLegs(pts, { fromHere: true }).map((u) => new URL(u));
  assert.equal(u1.searchParams.get('origin'), null);
  assert.equal(u1.searchParams.get('waypoints').split('|').length, 9);
  assert.equal(u2.searchParams.get('origin'), u1.searchParams.get('destination'));
  assert.equal(u2.searchParams.get('destination'), '-33.41100,-70.60000');
});

test('enlaces a un lugar en Google Maps y Apple Maps a pie', () => {
  const place = p('Catedral', -33.43772, -70.65111);
  assert.match(googleMapsUrl(place), /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-33\.43772,-70\.65111&travelmode=walking$/);
  assert.equal(appleMapsUrl(place), 'https://maps.apple.com/?daddr=-33.43772,-70.65111&dirflg=w');
});

test('groupByZone separa Roma y Florencia', () => {
  const places = [
    p('Coliseo', 41.8902, 12.4922, { city: 'Roma' }),
    p('Duomo', 43.7731, 11.256, { city: 'Florencia' }),
    p('Panteón', 41.8986, 12.4769, { city: 'Roma' }),
    p('Trevi', 41.9009, 12.4833, { city: 'Roma' }),
  ];
  const groups = groupByZone(places);
  assert.equal(groups.length, 2);
  const roma = groups.find((g) => g.name === 'Roma');
  assert.deepEqual(roma.places.map((x) => x.id), ['Coliseo', 'Panteón', 'Trevi']);
  assert.equal(groups.find((g) => g.name === 'Florencia').places.length, 1);
  assert.ok(groups.every((g) => typeof g.id === 'string' && g.id));
});

test('buildRoute devuelve cada lugar exactamente una vez (15 puntos dispersos)', () => {
  const pts = Array.from({ length: 15 }, (_, i) => p(`p${i}`, -33.44 + ((i * 7) % 11) * 0.0007, -70.65 + ((i * 5) % 13) * 0.0006));
  const out = buildRoute(pts, { lat: -33.44, lon: -70.65 });
  assert.deepEqual(out.map((x) => x.id).sort(), pts.map((x) => x.id).sort());
});
