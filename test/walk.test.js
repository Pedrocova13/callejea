import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldAlert, needsRefetch } from '../src/walk.js';

const at = { lat: -33.4378, lon: -70.6504 };
const north = (m) => ({ lat: at.lat + m / 111195, lon: at.lon });

test('shouldAlert avisa el más cercano dentro de 60 m', () => {
  const places = [{ id: 'lejos', ...north(59) }, { id: 'cerca', ...north(20) }];
  assert.equal(shouldAlert(at, places, new Set())?.id, 'cerca');
});

test('shouldAlert ignora los ya avisados y los que están a 61 m', () => {
  const places = [{ id: 'a', ...north(20) }, { id: 'b', ...north(61) }];
  assert.equal(shouldAlert(at, places, new Set(['a'])), null);
});

test('needsRefetch solo al alejarse más de 600 m', () => {
  assert.equal(needsRefetch(north(601), at), true);
  assert.equal(needsRefetch(north(599), at), false);
  assert.equal(needsRefetch(at, null), true);
});
