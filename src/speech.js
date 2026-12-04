// Audioguía con la voz del sistema (Web Speech API). Se lee por frases: Chrome corta los textos largos.
const ABBR = new Set(['s', 'ss', 'sr', 'sra', 'srta', 'dr', 'dra', 'st', 'av', 'avda', 'aprox', 'p', 'pp', 'núm', 'no', 'vol', 'mr', 'mrs', 'ca', 'c']);

function chunk(sentence, max) {
  if (sentence.length <= max) return [sentence];
  const out = [];
  let cur = '';
  for (const piece of sentence.split(/(?<=[,;:])\s+/)) {
    const words = piece.length > max ? piece.split(' ') : [piece];
    for (const w of words) {
      if (cur && cur.length + 1 + w.length > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function splitSentences(text, max = 220) {
  const sentences = [];
  let cur = '';
  for (const tok of text.trim().split(/\s+/)) {
    cur = cur ? `${cur} ${tok}` : tok;
    const m = tok.match(/^[¿¡(«"]*([\p{L}\d]+)[.!?…]+[»")]*$/u);
    if (m && !(tok.endsWith('.') && ABBR.has(m[1].toLowerCase()))) { sentences.push(cur); cur = ''; }
  }
  if (cur) sentences.push(cur);
  return sentences.flatMap((s) => chunk(s, max));
}

const PREFS = { es: ['es-CL', 'es-419', 'es-US', 'es-MX', 'es-ES'], en: ['en-US', 'en-GB'] };

export function pickVoice(voices, lang) {
  const norm = (v) => v.lang.replace('_', '-');
  for (const pref of PREFS[lang] || []) {
    const v = voices.find((x) => norm(x).toLowerCase() === pref.toLowerCase());
    if (v) return v;
  }
  return voices.find((x) => norm(x).toLowerCase().startsWith(`${lang}-`) || norm(x).toLowerCase() === lang) || null;
}

export function createPlayer(synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance) {
  let state = 'idle';
  const listeners = [];
  const set = (s) => { if (s !== state) { state = s; listeners.forEach((cb) => cb(s)); } };
  return {
    get state() { return state; },
    onstate(cb) { listeners.push(cb); },
    hasVoice: (lang) => Boolean(synth && pickVoice(synth.getVoices(), lang)),
    play(text, lang) {
      synth.cancel();
      const voice = pickVoice(synth.getVoices(), lang);
      const parts = splitSentences(text);
      parts.forEach((t, i) => {
        const u = new Utterance(t);
        u.voice = voice;
        u.lang = voice ? voice.lang.replace('_', '-') : lang === 'es' ? 'es-ES' : 'en-US';
        if (i === parts.length - 1) { u.onend = () => set('idle'); u.onerror = () => set('idle'); }
        synth.speak(u);
      });
      set(parts.length ? 'playing' : 'idle');
    },
    pause() { if (state === 'playing') { synth.pause(); set('paused'); } },
    resume() { if (state === 'paused') { synth.resume(); set('playing'); } },
    stop() { synth.cancel(); set('idle'); },
  };
}
