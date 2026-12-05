import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTrip, TRIP_KEY } from '../src/trip.js';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
}
const p = (id, lat = -33.44, lon = -70.65, city = 'Santiago') =>
  ({ id, name: `Lugar ${id}`, lat, lon, category: 'museo', wiki: { lang: 'es', title: id }, wikidata: 'Q1', thumb: null, city, dist: 120, extra: 'no se guarda' });

test('añadir el mismo lugar dos veces deja uno, con el objeto reducido', () => {
  const s = memStorage();
  const t = createTrip(s);
  t.add(p('a')); t.add(p('a'));
  assert.equal(t.list().length, 1);
  assert.equal(t.has('a'), true);
  assert.equal(t.list()[0].extra, undefined);
  assert.equal(t.list()[0].dist, undefined);
  assert.equal(t.list()[0].city, 'Santiago');
});

test('move cambia el orden y persiste', () => {
  const s = memStorage();
  const t = createTrip(s);
  ['a', 'b', 'c'].forEach((id) => t.add(p(id)));
  t.move('c', -1);
  assert.deepEqual(createTrip(s).list().map((x) => x.id), ['a', 'c', 'b']);
  t.move('a', -1); // ya está primero: no cambia
  assert.deepEqual(t.list().map((x) => x.id), ['a', 'c', 'b']);
  t.remove('c');
  assert.deepEqual(createTrip(s).list().map((x) => x.id), ['a', 'b']);
});

test('JSON corrupto en storage da lista vacía sin lanzar', () => {
  const t = createTrip(memStorage({ [TRIP_KEY]: '{roto' }));
  assert.deepEqual(t.list(), []);
  t.add(p('a'));
  assert.equal(t.list().length, 1);
});

test('storage que falla al escribir (modo privado, lleno) no rompe la app', () => {
  const s = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } };
  const t = createTrip(s);
  assert.doesNotThrow(() => t.add(p('a')));
  assert.equal(t.list().length, 1);
});

test('groups separa por ciudad lejana', () => {
  const t = createTrip(memStorage());
  t.add(p('a')); t.add(p('b', -33.045, -71.62, 'Valparaíso'));
  assert.deepEqual(t.groups().map((g) => g.name), ['Santiago', 'Valparaíso']);
});

test('setOrder aplica el orden de la ruta y conserva los que falten', () => {
  const s = memStorage();
  const t = createTrip(s);
  ['a', 'b', 'c'].forEach((id) => t.add(p(id)));
  t.setOrder(['c', 'a']);
  assert.deepEqual(createTrip(s).list().map((x) => x.id), ['c', 'a', 'b']);
});
