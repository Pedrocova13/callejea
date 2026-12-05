// Cliente de /api/guia: primero busca una versión ya hecha; si no hay, pasa Turnstile y la pide.
let configP;
export const guiaConfig = () => {
  configP ||= fetch('/api/guia?config=1').then((r) => (r.ok ? r.json() : { enabled: false })).catch(() => ({ enabled: false }));
  return configP;
};

let turnstileP;
function loadTurnstile() {
  turnstileP ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(globalThis.turnstile);
    s.onerror = () => { turnstileP = null; reject(new Error('turnstile')); };
    document.head.append(s);
  });
  return turnstileP;
}

async function turnstileToken(container, sitekey) {
  const ts = await loadTurnstile();
  return new Promise((resolve, reject) => {
    const id = ts.render(container, {
      sitekey, language: 'es', appearance: 'interaction-only',
      callback: (t) => { resolve(t); setTimeout(() => ts.remove(id), 0); },
      'error-callback': () => { reject(new Error('turnstile')); ts.remove(id); },
      // Si el reto caduca sin respuesta, la promesa termina igual y el botón vuelve a funcionar.
      'timeout-callback': () => { reject(new Error('turnstile')); ts.remove(id); },
      'expired-callback': () => { reject(new Error('turnstile')); ts.remove(id); },
    });
  });
}

const keyOf = (d, mode, outLang) => `${d.wikiLang}:${d.pageId}:${d.revId}:${mode}:${outLang}`;

export async function getGuia(detail, mode, outLang, container) {
  try {
    const hit = await fetch(`/api/guia?k=${encodeURIComponent(keyOf(detail, mode, outLang))}`);
    if (hit.ok) return await hit.json();
    const { sitekey } = await guiaConfig();
    const token = await turnstileToken(container, sitekey);
    const r = await fetch('/api/guia', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wikiLang: detail.wikiLang, pageId: detail.pageId, mode, outLang, turnstileToken: token }),
    });
    if (r.ok) return await r.json();
    const err = await r.json().catch(() => ({}));
    return { error: r.status === 429 ? 'limite' : r.status === 403 ? 'robot' : 'ia', reason: err.reason };
  } catch {
    return { error: 'red' };
  }
}
