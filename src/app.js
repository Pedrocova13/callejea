// Callejea: cascarón, estado y rutas con hash (#/cerca, #/buscar, #/viaje, #/creditos, #/lugar/<idioma>/<pageId>).
import { createTrip } from './trip.js';
import { createPlayer } from './speech.js';
import { renderCerca } from './ui/cerca.js';
import { openFicha } from './ui/ficha.js';

function readPref(k, fallback) {
  try { return localStorage.getItem(k) || fallback; } catch { return fallback; }
}

export const app = {
  lang: readPref('callejea.lang', 'es'),
  pos: null,
  places: new Map(), // id -> lugar conocido en esta sesión
  guias: new Map(), // 'idioma:pageId' -> versión guía hecha en esta sesión (se guarda con el offline)
  trip: createTrip(),
  player: globalThis.speechSynthesis ? createPlayer() : null,
  base: '#/cerca',
  setLang(l) {
    this.lang = l;
    try { localStorage.setItem('callejea.lang', l); } catch { /* preferencia solo en memoria */ }
  },
  remember(list) { for (const p of list) this.places.set(p.id, p); },
  placeHref: (p) => `#/lugar/${p.wiki?.lang || 'es'}/${p.pageId}`,
  setCity(text) { document.getElementById('bar-city').textContent = text || ''; },
};

// Cada vista: carga su módulo y devuelve la función que la pinta (y que devuelve su limpieza).
const VIEWS = {
  cerca: async () => renderCerca,
  buscar: async () => (await import('./ui/buscar.js')).renderBuscar,
  viaje: async () => (await import('./ui/viaje.js')).renderViaje,
  creditos: async () => (await import('./ui/creditos.js')).renderCreditos,
};

let cleanup = null;
let current = null;
let viewSeq = 0;

async function showView(name) {
  if (current === name) return;
  cleanup?.();
  cleanup = null;
  current = name;
  const my = ++viewSeq;
  const root = document.getElementById('view');
  root.replaceChildren();
  root.dataset.view = name;
  document.querySelectorAll('.tabs a').forEach((a) => {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const render = await VIEWS[name]();
  if (my !== viewSeq) return; // con red lenta el módulo llegó cuando ya se había cambiado a otra vista
  cleanup = render(root, app) || null;
}

async function route() {
  const initial = firstRoute;
  firstRoute = false;
  const hash = location.hash || '#/cerca';
  const lugar = hash.match(/^#\/lugar\/(es|en)\/(\d+)$/);
  if (lugar) {
    app.fichaFromApp = Boolean(current);
    if (!current) await showView('cerca');
    openFicha(app, lugar[1], Number(lugar[2]));
    return;
  }
  const sheet = document.getElementById('sheet');
  if (sheet.open) sheet.close();
  const name = hash.slice(2);
  if (!VIEWS[name]) { location.replace('#/cerca'); return; }
  app.base = hash;
  await showView(name);
  // Al cambiar de vista el foco va al contenido; en la carga inicial no, para que el primer Tab sea "Saltar al contenido".
  if (!initial && (document.activeElement === document.body || !document.activeElement)) document.getElementById('view').focus({ preventScroll: true });
}
let firstRoute = true;

// El salto no puede usar #view: el router lo leería como una ruta desconocida y mandaría a Cerca.
document.querySelector('.skip')?.addEventListener('click', (e) => {
  e.preventDefault();
  document.getElementById('view').focus();
});

function watchNetwork() {
  const net = document.getElementById('net');
  const sync = () => {
    net.hidden = navigator.onLine;
    document.documentElement.classList.toggle('offline', !navigator.onLine);
  };
  addEventListener('online', sync);
  addEventListener('offline', sync);
  sync();
}

addEventListener('hashchange', route);
watchNetwork();
route();

if ('serviceWorker' in navigator && !location.search.includes('nosw')) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
