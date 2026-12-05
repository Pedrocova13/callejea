// Créditos, licencias, privacidad y apariencia.
import { h, announce } from './dom.js';

const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener', text });

function themeControl() {
  const current = () => document.documentElement.dataset.theme || 'auto';
  const set = (v) => {
    if (v === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = v;
    try { if (v === 'auto') localStorage.removeItem('callejea.theme'); else localStorage.setItem('callejea.theme', v); } catch { /* solo esta sesión */ }
    group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.value === v)));
    announce(`Apariencia: ${labels[v]}`);
  };
  const labels = { auto: 'Como el teléfono', light: 'Clara', dark: 'Oscura' };
  const group = h('div', { class: 'seg', role: 'group', 'aria-label': 'Apariencia' },
    Object.entries(labels).map(([v, t]) => h('button', { type: 'button', value: v, 'aria-pressed': String(current() === v), text: t, onclick: () => set(v) })));
  return group;
}

export function renderCreditos(root, app) {
  app.setCity('');
  root.append(h('article', { class: 'prose' },
    h('h1', { text: 'Créditos y privacidad' }),

    h('h2', { text: 'Apariencia' }),
    h('p', { text: 'La versión clara se lee mejor a pleno sol. La oscura gasta menos batería en pantallas OLED. El mapa cambia al recargar.' }),
    themeControl(),

    h('h2', { text: 'Tu privacidad' }),
    h('ul', {},
      h('li', { text: 'Tu ubicación se usa solo en este teléfono. No la guardamos ni la enviamos a un servidor nuestro.' }),
      h('li', { text: 'Para buscar lugares, tus coordenadas van a Wikipedia redondeadas a unos 100 metros. El mapa pide a OpenFreeMap las teselas de la zona que ves, como cualquier mapa web.' }),
      h('li', { text: 'Los enlaces a Google Maps o Apple Maps no llevan tu posición: esas apps usan la suya si les das permiso.' }),
      h('li', { text: 'Mi viaje, los lugares vistos y lo que guardas sin conexión quedan en el almacenamiento de este navegador. Si borras los datos del sitio, se borran.' }),
      h('li', { text: 'No hay cuentas, publicidad ni seguimiento.' }),
      h('li', { text: 'La versión guía con IA envía al servidor de Callejea solo el idioma y el número del artículo de Wikipedia, nunca tu ubicación. Cloudflare Turnstile comprueba que no eres un robot.' })),

    h('h2', { text: 'De dónde salen los datos' }),
    h('ul', {},
      h('li', {}, 'Textos: ', link('https://es.wikipedia.org', 'Wikipedia'), ' y ', link('https://es.wikivoyage.org', 'Wikivoyage'), ', con licencia ', link('https://creativecommons.org/licenses/by-sa/4.0/deed.es', 'CC BY-SA 4.0'), '. Cada ficha enlaza su artículo.'),
      h('li', {}, 'Tipo de lugar y notoriedad: ', link('https://www.wikidata.org', 'Wikidata'), ' (CC0).'),
      h('li', {}, 'Fotos: ', link('https://commons.wikimedia.org', 'Wikimedia Commons'), '. Cada foto muestra su autor y su licencia.'),
      h('li', {}, 'Horarios y precios: ', link('https://www.openstreetmap.org/copyright', '© colaboradores de OpenStreetMap'), ' (ODbL). Pueden estar desactualizados.'),
      h('li', {}, 'Mapa: ', link('https://openfreemap.org', 'OpenFreeMap'), ', ', link('https://www.openmaptiles.org', '© OpenMapTiles'), ' y ', link('https://www.openstreetmap.org/copyright', '© OpenStreetMap'), '. Dibujado con ', link('https://maplibre.org', 'MapLibre GL JS'), ' (licencia BSD-3).'),
      h('li', {}, 'Búsqueda de ciudades: ', link('https://nominatim.org', 'Nominatim'), ', de OpenStreetMap.'),
      h('li', { text: 'Voz: la del sistema de tu teléfono (Web Speech API).' }),
      h('li', {}, 'Tipografías: Barlow Condensed (Jeremy Tribby) y Atkinson Hyperlegible Next (Braille Institute), ambas con licencia ', link('https://openfontlicense.org', 'SIL Open Font License'), '.')),

    h('h2', { text: 'Límites' }),
    h('p', { text: 'Callejea solo muestra lugares que tienen artículo en Wikipedia. Las distancias son en línea recta y los tiempos a pie, estimados. Revisa horarios en la fuente oficial antes de ir.' }),
  ));
}
