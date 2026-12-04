import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitSentences, pickVoice, createPlayer } from '../src/speech.js';

test('splitSentences corta por frases', () => {
  assert.deepEqual(splitSentences('Hola. ¿Qué tal? Bien.'), ['Hola.', '¿Qué tal?', 'Bien.']);
});

test('splitSentences parte frases largas por comas sin pasar el máximo', () => {
  const long = Array.from({ length: 40 }, (_, i) => `parte número ${i}`).join(', ') + '.';
  const out = splitSentences(long, 220);
  assert.ok(out.length > 1);
  assert.ok(out.every((s) => s.length <= 220), out.map((s) => s.length).join(','));
  assert.equal(out.join(' ').replace(/\s+/g, ' '), long);
});

test('splitSentences no rompe abreviaturas comunes ni números', () => {
  assert.deepEqual(splitSentences('Mide 3.5 m. Fue en el s. XVIII.'), ['Mide 3.5 m.', 'Fue en el s. XVIII.']);
});

test('pickVoice prefiere español de Chile y luego latino', () => {
  const v = [{ lang: 'en-US' }, { lang: 'es-ES' }, { lang: 'es-CL' }];
  assert.equal(pickVoice(v, 'es').lang, 'es-CL');
  assert.equal(pickVoice([{ lang: 'es-ES' }, { lang: 'es-US' }], 'es').lang, 'es-US');
  assert.equal(pickVoice([{ lang: 'es_MX' }], 'es').lang, 'es_MX');
  assert.equal(pickVoice([{ lang: 'en-US' }], 'es'), null);
  assert.equal(pickVoice([{ lang: 'en-GB' }, { lang: 'en-US' }], 'en').lang, 'en-US');
});

function fakeSynth() {
  const s = {
    queue: [], speaking: false, paused: false, voices: [{ lang: 'es-CL', name: 'Chile' }],
    getVoices() { return this.voices; },
    speak(u) { this.queue.push(u); this.speaking = true; },
    pause() { this.paused = true; },
    resume() { this.paused = false; },
    cancel() { this.queue = []; this.speaking = false; },
    finishAll() { for (const u of [...this.queue]) u.onend?.(); },
  };
  return s;
}
class FakeUtterance { constructor(text) { this.text = text; } }

test('createPlayer encola frases y pasa por reproduciendo, pausado, reproduciendo y libre', () => {
  const synth = fakeSynth();
  const states = [];
  const player = createPlayer(synth, FakeUtterance);
  player.onstate((s) => states.push(s));
  player.play('Uno. Dos. Tres.', 'es');
  assert.equal(synth.queue.length, 3);
  assert.equal(synth.queue[0].voice.lang, 'es-CL');
  assert.equal(synth.queue[0].lang, 'es-CL');
  player.pause();
  player.resume();
  synth.finishAll();
  assert.deepEqual(states, ['playing', 'paused', 'playing', 'idle']);
});

test('createPlayer.stop cancela y vuelve a libre', () => {
  const synth = fakeSynth();
  const states = [];
  const player = createPlayer(synth, FakeUtterance);
  player.onstate((s) => states.push(s));
  player.play('Uno.', 'es');
  player.stop();
  assert.equal(synth.queue.length, 0);
  assert.deepEqual(states, ['playing', 'idle']);
});
