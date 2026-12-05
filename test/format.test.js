import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDistance, formatBytes, CATEGORY_LABEL, httpUrl } from '../src/format.js';

// La web de un lugar viene de OSM o Wikidata, que cualquiera edita: solo se enlaza http(s).
test('httpUrl deja pasar http(s) y descarta javascript:, data: y basura', () => {
  assert.equal(httpUrl('https://museo.cl/'), 'https://museo.cl/');
  assert.equal(httpUrl('http://x.org'), 'http://x.org');
  assert.equal(httpUrl('javascript:alert(1)'), null);
  assert.equal(httpUrl(' JavaScript:alert(1)'), null);
  assert.equal(httpUrl('data:text/html,hola'), null);
  assert.equal(httpUrl('museo.cl'), null);
  assert.equal(httpUrl(null), null);
});

test('formatDistance en metros redondeados o km con coma', () => {
  assert.equal(formatDistance(42), '40 m');
  assert.equal(formatDistance(987), '990 m');
  assert.equal(formatDistance(1234), '1,2 km');
  assert.equal(formatDistance(12500), '13 km');
});

test('formatBytes en MB con coma', () => {
  assert.equal(formatBytes(48 * 1024 * 1024), '48 MB');
  assert.equal(formatBytes(1.5 * 1024 * 1024), '1,5 MB');
  assert.equal(formatBytes(300 * 1024), '0,3 MB');
});

test('cada categoría tiene etiqueta en español', () => {
  for (const c of ['museo', 'iglesia', 'mirador', 'plaza', 'parque', 'naturaleza', 'monumento', 'arte', 'calle', 'historico']) {
    assert.ok(CATEGORY_LABEL[c], c);
  }
});
