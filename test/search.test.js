import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createThrottle, searchCity } from '../src/search.js';

test('createThrottle espera hasta completar 1 s entre llamadas', async () => {
  let t = 0;
  const waits = [];
  const sleep = async (ms) => { waits.push(ms); t += ms; };
  const throttle = createThrottle(1000, () => t, sleep);
  await throttle();
  t += 300;
  await throttle();
  assert.deepEqual(waits, [700]);
});

const nominatim = [
  { name: 'Valparaíso', display_name: 'Valparaíso, Región de Valparaíso, Chile', lat: '-33.0458', lon: '-71.6197', importance: 0.71, boundingbox: ['-33.1', '-33.0', '-71.7', '-71.5'] },
  { name: 'Valparaiso', display_name: 'Valparaiso, Porter County, Indiana, Estados Unidos', lat: '41.4672', lon: '-87.0604', importance: 0.53, boundingbox: ['41.4', '41.5', '-87.1', '-87.0'] },
];

test('searchCity ordena por importancia, pide español y cachea', async () => {
  const calls = [];
  const fetch = async (url) => { calls.push(String(url)); return { ok: true, json: async () => [...nominatim].reverse() }; };
  const throttle = async () => {};
  const r = await searchCity('  Valparaíso ', { fetch, throttle });
  assert.equal(r[0].label, 'Valparaíso, Región de Valparaíso, Chile');
  assert.equal(r[0].lat, -33.0458);
  assert.deepEqual(r[0].bbox, [-71.7, -33.1, -71.5, -33.0]);
  const u = new URL(calls[0]);
  assert.equal(u.hostname, 'nominatim.openstreetmap.org');
  assert.equal(u.searchParams.get('accept-language'), 'es');
  assert.equal(u.searchParams.get('q'), 'Valparaíso');
  await searchCity('valparaíso', { fetch, throttle });
  assert.equal(calls.length, 1);
});

test('searchCity con texto vacío no llama a la red', async () => {
  let called = false;
  const r = await searchCity('   ', { fetch: async () => { called = true; }, throttle: async () => {} });
  assert.deepEqual(r, []);
  assert.equal(called, false);
});
