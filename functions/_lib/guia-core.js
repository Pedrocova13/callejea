// Lógica pura de /api/guia: validación, clave de caché, prompt y límites diarios.
const LANGS = new Set(['es', 'en']);
const MODES = new Set(['guia', 'ninos', 'corto']);

export const cacheKey = ({ wikiLang, pageId, revId, mode, outLang }) => `${wikiLang}:${pageId}:${revId}:${mode}:${outLang}`;

// Solo se aceptan estos campos: el texto lo baja el servidor de Wikipedia, nunca viene del cliente.
export function validateInput(body) {
  if (!body || typeof body !== 'object') return { ok: false, error: 'cuerpo inválido' };
  const { wikiLang, pageId, mode, outLang, turnstileToken } = body;
  if (!LANGS.has(wikiLang)) return { ok: false, error: 'wikiLang' };
  if (!Number.isInteger(pageId) || pageId <= 0) return { ok: false, error: 'pageId' };
  if (!MODES.has(mode)) return { ok: false, error: 'mode' };
  if (!LANGS.has(outLang)) return { ok: false, error: 'outLang' };
  if (typeof turnstileToken !== 'string' || !turnstileToken || turnstileToken.length > 4096) return { ok: false, error: 'turnstileToken' };
  return { ok: true, value: { wikiLang, pageId, mode, outLang, turnstileToken } };
}

export function sourceText(text, max = 6000) {
  const t = text.trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = cut.lastIndexOf('.');
  return end > max / 2 ? cut.slice(0, end + 1) : cut;
}

const MODE_RULES = {
  guia: 'Escribe como un guía turístico que habla a un visitante frente al lugar: cercano, claro, en párrafos cortos. Largo: entre 150 y 220 palabras, nunca más; elige lo más interesante y deja el resto.',
  ninos: 'Escribe para niños de 8 a 10 años: frases cortas, palabras sencillas, tono amable. Largo: entre 100 y 160 palabras, nunca más.',
  corto: 'Escribe un resumen de 80 palabras como máximo, en un solo párrafo.',
};

export function buildPrompt({ title, text, mode, outLang }) {
  const lang = outLang === 'en' ? 'inglés' : 'español neutro, tuteando';
  const system = [
    'Reescribes textos de Wikipedia para una audioguía.',
    'Usa solo la información del texto fuente. No añadas fechas, cifras, horarios, precios, nombres ni datos que no estén en la fuente.',
    'Si la fuente no trae un dato curioso, no lo inventes. Si algo es dudoso en la fuente, déjalo fuera.',
    'No describas vistas, sensaciones, ambiente ni opiniones (como "vista impresionante" o "te encantará") si la fuente no lo dice.',
    'Cada cifra va con el mismo sentido que en la fuente: si dice que algo mide 69 metros de largo, no digas que se suben 69 metros.',
    'No empieces con "Bienvenido" ni uses saludos con género; habla de tú y entra directo al lugar.',
    MODE_RULES[mode],
    `Responde en ${lang}. Solo el texto final: sin títulos, sin listas, sin markdown y sin comentarios sobre la tarea.`,
  ].join(' ');
  const user = `Lugar: ${title}\n\n<fuente>\n${text}\n</fuente>`;
  return { system, user };
}

const keys = (ip, today) => ({ ip: `n:${today}:ip:${ip}`, all: `n:${today}:all` });
const TWO_DAYS = 172800;

// shortcut: contadores KV eventualmente consistentes (pueden pasarse por pocas llamadas); en el plan Free pasarse no cuesta.
export async function checkLimits(kv, ip, today, { perIp = 15, global = 130 } = {}) {
  const k = keys(ip, today);
  const [mine, all] = await Promise.all([kv.get(k.ip), kv.get(k.all)]);
  if (Number(all || 0) >= global) return { ok: false, reason: 'global' };
  if (Number(mine || 0) >= perIp) return { ok: false, reason: 'ip' };
  return { ok: true };
}

// La cuota gratis diaria de Workers AI es de toda la cuenta (la comparten otros proyectos): agotada, no vale la pena seguir llamando hoy.
export const isQuotaError = (e) => /\b4006\b/.test(String(e?.message ?? e));

export async function markExhausted(kv, today) {
  await kv.put(keys('', today).all, '999999', { expirationTtl: TWO_DAYS });
}

export async function bumpLimits(kv, ip, today) {
  const k = keys(ip, today);
  const [mine, all] = await Promise.all([kv.get(k.ip), kv.get(k.all)]);
  await Promise.all([
    kv.put(k.ip, String(Number(mine || 0) + 1), { expirationTtl: TWO_DAYS }),
    kv.put(k.all, String(Number(all || 0) + 1), { expirationTtl: TWO_DAYS }),
  ]);
}
