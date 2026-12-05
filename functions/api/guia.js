// /api/guia: versión guía con Workers AI hecha SOLO a partir del texto de Wikipedia que baja el propio servidor.
import { cacheKey, validateInput, buildPrompt, checkLimits, bumpLimits, sourceText, isQuotaError, markExhausted } from '../_lib/guia-core.js';

const UA = 'Callejea/1.0 (+https://callejea.pages.dev)';
const KEY_RE = /^(es|en):\d{1,12}:\d{1,12}:(guia|ninos|corto):(es|en)$/;
const NINETY_DAYS = 7776000;
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
const log = (event, data = {}) => console.log(JSON.stringify({ event, ...data }));

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  if (url.searchParams.has('config')) {
    return json({ enabled: env.AI_ENABLED === 'true', sitekey: env.TURNSTILE_SITEKEY || null }, 200, { 'Cache-Control': 'public, max-age=300' });
  }
  const k = url.searchParams.get('k') || '';
  if (!KEY_RE.test(k)) return json({ error: 'clave inválida' }, 400);
  const hit = await env.GUIA_CACHE.get(`g:${k}`, 'json');
  return hit ? json(hit, 200, { 'Cache-Control': 'public, max-age=86400' }) : json({ error: 'no existe' }, 404);
}

async function verifyTurnstile(env, token, ip) {
  const body = new FormData();
  body.append('secret', env.TURNSTILE_SECRET || '');
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const j = await r.json().catch(() => ({}));
  return j.success === true;
}

async function wikiSource(wikiLang, pageId) {
  const q = new URLSearchParams({
    action: 'query', prop: 'extracts|revisions', explaintext: '1', exsectionformat: 'plain', rvprop: 'ids',
    pageids: String(pageId), format: 'json', formatversion: '2',
  });
  const r = await fetch(`https://${wikiLang}.wikipedia.org/w/api.php?${q}`, { headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`wikipedia ${r.status}`);
  const page = (await r.json())?.query?.pages?.[0];
  if (!page || page.missing || !page.extract) return null;
  return { title: page.title, revId: page.revisions?.[0]?.revid || 0, text: sourceText(page.extract, 6000) };
}

export async function onRequestPost({ request, env, waitUntil }) {
  if (env.AI_ENABLED !== 'true') return json({ error: 'ia apagada' }, 503);
  if (Number(request.headers.get('Content-Length') || 0) > 8192) return json({ error: 'cuerpo grande' }, 400);
  const input = validateInput(await request.json().catch(() => null));
  if (!input.ok) return json({ error: input.error }, 400);
  const { wikiLang, pageId, mode, outLang, turnstileToken } = input.value;
  const ip = request.headers.get('CF-Connecting-IP') || 'local';

  if (!(await verifyTurnstile(env, turnstileToken, ip))) return json({ error: 'turnstile' }, 403);

  let src;
  try { src = await wikiSource(wikiLang, pageId); } catch (e) { log('wiki_error', { message: String(e) }); return json({ error: 'wikipedia' }, 502); }
  if (!src) return json({ error: 'sin artículo' }, 404);

  const key = cacheKey({ wikiLang, pageId, revId: src.revId, mode, outLang });
  const cached = await env.GUIA_CACHE.get(`g:${key}`, 'json');
  if (cached) return json({ ...cached, key });

  const today = new Date().toISOString().slice(0, 10);
  const limit = await checkLimits(env.GUIA_CACHE, ip, today);
  if (!limit.ok) return json({ error: 'límite', reason: limit.reason }, 429);

  const { system, user } = buildPrompt({ title: src.title, text: src.text, mode, outLang });
  let text;
  try {
    const out = await env.AI.run(env.AI_MODEL || '@cf/mistralai/mistral-small-3.1-24b-instruct', {
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: 700, temperature: 0.2,
    });
    text = (out?.response || '').trim();
    if (!text) throw new Error('respuesta vacía');
  } catch (e) {
    log('ai_error', { message: String(e) }); // en el plan Free, pasarse de la cuota hace fallar la llamada
    if (isQuotaError(e)) {
      waitUntil(markExhausted(env.GUIA_CACHE, today));
      return json({ error: 'límite', reason: 'global' }, 429);
    }
    return json({ error: 'ia', reason: 'global' }, 503);
  }
  const result = {
    text,
    source: { title: src.title, lang: wikiLang, revId: src.revId, url: `https://${wikiLang}.wikipedia.org/wiki/${encodeURIComponent(src.title.replace(/ /g, '_'))}` },
  };
  waitUntil(Promise.all([
    env.GUIA_CACHE.put(`g:${key}`, JSON.stringify(result), { expirationTtl: NINETY_DAYS }),
    bumpLimits(env.GUIA_CACHE, ip, today),
  ]));
  log('guia_ok', { key });
  return json({ ...result, key });
}
