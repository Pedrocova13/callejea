import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheKey, validateInput, buildPrompt, checkLimits, bumpLimits, sourceText, isQuotaError, markExhausted } from '../functions/_lib/guia-core.js';
import { isAllowedTilePath, isForeignPage } from '../functions/_lib/tile-core.js';

// El proxy de teselas es para los guardados de Callejea, no una fuente de mapas para otras webs.
test('isForeignPage rechaza peticiones de otras webs y deja pasar las propias o sin cabecera', () => {
  const req = (v) => new Request('https://callejea.pages.dev/api/tile/planet', { headers: v ? { 'Sec-Fetch-Site': v } : {} });
  assert.equal(isForeignPage(req('cross-site')), true);
  assert.equal(isForeignPage(req('same-site')), true);
  assert.equal(isForeignPage(req('same-origin')), false);
  assert.equal(isForeignPage(req(null)), false); // navegadores viejos no la envían
});

test('cacheKey exacto', () => {
  assert.equal(cacheKey({ wikiLang: 'es', pageId: 123, revId: 456, mode: 'guia', outLang: 'es' }), 'es:123:456:guia:es');
});

test('validateInput acepta solo idiomas, modos y pageId válidos y no lee texto del cliente', () => {
  const ok = { wikiLang: 'es', pageId: 123, mode: 'guia', outLang: 'en', turnstileToken: 't' };
  assert.equal(validateInput(ok).ok, true);
  assert.equal(validateInput({ ...ok, wikiLang: 'fr' }).ok, false);
  assert.equal(validateInput({ ...ok, pageId: -1 }).ok, false);
  assert.equal(validateInput({ ...ok, pageId: '12' }).ok, false);
  assert.equal(validateInput({ ...ok, mode: 'poema' }).ok, false);
  assert.equal(validateInput({ ...ok, outLang: 'de' }).ok, false);
  assert.equal(validateInput(null).ok, false);
  assert.equal('text' in validateInput({ ...ok, text: 'inyección' }).value, false);
});

test('buildPrompt prohíbe inventar, fija el modo y delimita la fuente', () => {
  const g = buildPrompt({ title: 'Plaza', text: 'La plaza fue fundada en 1541.', mode: 'guia', outLang: 'es' });
  assert.match(g.system, /fechas, cifras, horarios/);
  assert.match(g.system, /solo/i);
  assert.match(g.user, /<fuente>\nLa plaza fue fundada en 1541\.\n<\/fuente>/);
  assert.match(buildPrompt({ title: 'P', text: 'x', mode: 'ninos', outLang: 'es' }).system, /8 a 10 años/);
  assert.match(buildPrompt({ title: 'P', text: 'x', mode: 'corto', outLang: 'es' }).system, /80 palabras/);
  assert.match(buildPrompt({ title: 'P', text: 'x', mode: 'guia', outLang: 'en' }).system, /inglés/);
});

// Fallos vistos en la prueba real con Workers AI: vistas y opiniones inventadas, "Bienvenido", cifras mal leídas.
test('buildPrompt prohíbe adornos inventados, saludos con género y reinterpretar cifras', () => {
  const s = buildPrompt({ title: 'P', text: 'x', mode: 'guia', outLang: 'es' }).system;
  assert.match(s, /vistas, sensaciones/);
  assert.match(s, /Bienvenido/);
  assert.match(s, /cifra.*mismo sentido/);
});

test('sourceText corta la fuente sin partir frases', () => {
  const long = 'Frase uno. '.repeat(1000);
  const s = sourceText(long, 6000);
  assert.ok(s.length <= 6000);
  assert.ok(s.endsWith('.'));
});

function fakeKv() {
  const m = new Map();
  return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, String(v)); } };
}

test('checkLimits: 15 por IP al día, 130 en total, y se reinicia al día siguiente', async () => {
  const kv = fakeKv();
  for (let i = 0; i < 15; i++) await bumpLimits(kv, '1.1.1.1', '2026-12-04');
  assert.deepEqual(await checkLimits(kv, '1.1.1.1', '2026-12-04'), { ok: false, reason: 'ip' });
  assert.deepEqual(await checkLimits(kv, '2.2.2.2', '2026-12-04'), { ok: true });
  for (let i = 0; i < 115; i++) await bumpLimits(kv, `ip-${i}`, '2026-12-04');
  assert.deepEqual(await checkLimits(kv, '3.3.3.3', '2026-12-04'), { ok: false, reason: 'global' });
  assert.deepEqual(await checkLimits(kv, '1.1.1.1', '2026-12-05'), { ok: true });
});

test('markExhausted: tras agotar la cuota gratis de Workers AI, el resto del día responde límite global', async () => {
  const kv = fakeKv();
  assert.equal(isQuotaError(new Error('AiError: 4006: you have used up your daily free allocation of 10,000 neurons')), true);
  assert.equal(isQuotaError(new Error('AiError: 5007: timeout')), false);
  await markExhausted(kv, '2026-12-04');
  assert.deepEqual(await checkLimits(kv, '9.9.9.9', '2026-12-04'), { ok: false, reason: 'global' });
  assert.deepEqual(await checkLimits(kv, '9.9.9.9', '2026-12-05'), { ok: true });
});

test('isAllowedTilePath solo deja teselas, estilo, glifos y sprites de OpenFreeMap', () => {
  assert.equal(isAllowedTilePath('planet/20261201/14/1/2.pbf'), true);
  assert.equal(isAllowedTilePath('planet'), true); // el TileJSON: sin él el mapa guardado sale sin calles
  assert.equal(isAllowedTilePath('planetx'), false);
  assert.equal(isAllowedTilePath('styles/positron'), true);
  assert.equal(isAllowedTilePath('fonts/Noto%20Sans%20Regular/0-255.pbf'), true);
  assert.equal(isAllowedTilePath('sprites/ofm_f384/ofm@2x.png'), true);
  assert.equal(isAllowedTilePath('../etc'), false);
  assert.equal(isAllowedTilePath('planet/../../x'), false);
  assert.equal(isAllowedTilePath('https://evil'), false);
  assert.equal(isAllowedTilePath('//evil.example/x'), false);
  assert.equal(isAllowedTilePath(''), false);
});
