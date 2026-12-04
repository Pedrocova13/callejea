import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lonLatToTile, bboxOf, tilesForBbox } from '../src/tiles.js';
import { haversine } from '../src/geo.js';

test('lonLatToTile con la fórmula de mapas en teselas', () => {
  assert.deepEqual(lonLatToTile(0, 0, 1), { x: 1, y: 1 });
  assert.deepEqual(lonLatToTile(-70.6504, -33.4378, 14), { x: 4976, y: 9808 });
});

test('bboxOf envuelve los puntos con margen', () => {
  const [w, s, e, n] = bboxOf([{ lat: -33.44, lon: -70.65 }, { lat: -33.43, lon: -70.64 }], 300);
  assert.ok(w < -70.65 && e > -70.64 && s < -33.44 && n > -33.43);
  assert.ok(Math.abs(haversine({ lat: -33.44, lon: -70.65 }, { lat: s, lon: -70.65 }) - 300) < 5);
});

test('un barrio de 2 km entra completo hasta zoom 16', () => {
  const bbox = bboxOf([{ lat: -33.447, lon: -70.66 }, { lat: -33.43, lon: -70.64 }], 300);
  const { tiles, maxZoom } = tilesForBbox(bbox);
  assert.equal(maxZoom, 16);
  assert.ok(tiles.length <= 3000);
  assert.ok(tiles.some((t) => t.z === 12) && tiles.some((t) => t.z === 16));
});

test('una zona de 40 km baja el zoom máximo para no pasar 3000 teselas', () => {
  const { tiles, maxZoom } = tilesForBbox([-70.9, -33.65, -70.45, -33.3]);
  assert.ok(maxZoom < 16);
  assert.ok(tiles.length <= 3000);
});

test('sin teselas repetidas', () => {
  const { tiles } = tilesForBbox([-70.66, -33.45, -70.64, -33.43]);
  assert.equal(new Set(tiles.map((t) => `${t.z}/${t.x}/${t.y}`)).size, tiles.length);
});
