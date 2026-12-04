import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, sortByDistance, roundCoord } from '../src/geo.js';

const santiago = { lat: -33.4378, lon: -70.6504 };
const valparaiso = { lat: -33.0472, lon: -71.6127 };

test('haversine: un grado de latitud mide ~111195 m', () => {
  assert.ok(Math.abs(haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 111195) <= 1);
});

test('haversine: mismo punto da 0', () => {
  assert.equal(haversine(santiago, santiago), 0);
});

test('haversine: Santiago a Valparaíso en línea recta está entre 95 y 105 km', () => {
  const d = haversine(santiago, valparaiso);
  assert.ok(d > 95000 && d < 105000, `dio ${d}`);
});

test('sortByDistance ordena de cerca a lejos, añade dist y no muta la entrada', () => {
  const places = [
    { id: 'lejos', lat: -33.45, lon: -70.65 },
    { id: 'cerca', lat: -33.4379, lon: -70.6505 },
    { id: 'medio', lat: -33.44, lon: -70.65 },
  ];
  const copy = structuredClone(places);
  const out = sortByDistance(places, santiago);
  assert.deepEqual(out.map((p) => p.id), ['cerca', 'medio', 'lejos']);
  assert.ok(out.every((p) => typeof p.dist === 'number'));
  assert.ok(out[0].dist < out[1].dist && out[1].dist < out[2].dist);
  assert.deepEqual(places, copy);
});

test('roundCoord redondea a 3 decimales por defecto', () => {
  assert.equal(roundCoord(-33.437812), -33.438);
  assert.equal(roundCoord(-70.65041, 2), -70.65);
});
