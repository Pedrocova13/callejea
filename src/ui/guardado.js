// "Guardar para usar sin conexión": tamaño estimado, progreso accesible, cancelar, y la lista de lo guardado.
import { buildManifest, estimateBytes, saveOffline, removeOffline, listOffline } from '../offline.js';
import { fetchPlaceDetail } from '../wiki.js';
import { offlineDeps } from '../idb.js';
import { formatBytes } from '../format.js';
import { bboxOf, tilesForBbox } from '../tiles.js';
import { h, icon, announce } from './dom.js';

const OFM = 'https://tiles.openfreemap.org/';
const STYLES = [`${OFM}styles/positron`, `${OFM}styles/dark`]; // los dos: el tema puede cambiar antes de usarlo sin conexión

// Lo que hay que bajar del mapa, leído de los estilos y del TileJSON en uso (la versión de las teselas cambia).
async function mapInfo() {
  const [tj, ...styles] = await Promise.all([`${OFM}planet`, ...STYLES].map((u) => fetch(u).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  })));
  const fonts = new Set();
  for (const l of styles.flatMap((s) => s.layers)) {
    const f = l.layout?.['text-font'];
    if (Array.isArray(f) && f.every((x) => typeof x === 'string')) fonts.add(f.join(','));
  }
  const sprites = [...new Set(styles.map((s) => (typeof s.sprite === 'string' ? s.sprite : s.sprite[0].url)))];
  return { tiles: tj.tiles[0], styles: STYLES, tilejson: `${OFM}planet`, sprite: sprites, glyphs: styles[0].glyphs, fonts: [...fonts], maxzoom: tj.maxzoom ?? 14 };
}

async function pool(items, n, fn, signal) {
  const out = new Array(items.length).fill(null);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length && !signal.aborted) {
      const k = i++;
      try { out[k] = await fn(items[k]); } catch { out[k] = null; }
    }
  }));
  signal.throwIfAborted();
  return out;
}

// Antes de saber cuántas fotos hay: una por lugar, más teselas y estilo (mismas cifras que offline.js).
const roughBytes = (places) => Math.min(50 * 1024 * 1024,
  places.length * 60 * 1024 + tilesForBbox(bboxOf(places), 12, 14, 300).tiles.length * 150 * 1024 + 16 * 80 * 1024);

export function saveControl(app, { id, name, places }) {
  const box = h('div', { class: 'save-box' });
  const status = h('p', { class: 'save-status', role: 'status' });
  const start = h('button', { class: 'btn', type: 'button', onclick: run }, icon('download'), 'Guardar sin conexión');
  const offlineNote = h('p', { class: 'muted', text: 'Sin conexión no se puede descargar. Vuelve a intentarlo cuando tengas internet.' });

  async function paintIdle() {
    const saved = (await listOffline(offlineDeps()).catch(() => [])).find((s) => s.id === id);
    box.replaceChildren(...[
      h('p', { class: 'muted', text: saved
        ? `Guardado el ${new Date(saved.savedAt).toLocaleDateString('es-CL')} (${formatBytes(saved.bytes)} aprox.). Puedes volver a guardarlo para actualizarlo.`
        : `Descarga textos, fotos y mapa de estos ${places.length} lugares: alrededor de ${formatBytes(roughBytes(places))} (estimado).` }),
      start,
      !navigator.onLine && offlineNote,
    ].filter(Boolean));
    start.disabled = !navigator.onLine;
  }

  let busy = false;
  async function run() {
    busy = true;
    const ctrl = new AbortController();
    const bar = h('progress', { max: 1, value: 0, 'aria-label': 'Progreso del guardado' });
    const cancel = h('button', { class: 'btn', type: 'button', onclick: () => ctrl.abort() }, icon('close'), 'Cancelar');
    box.replaceChildren(bar, status, cancel);
    const deps = offlineDeps();
    try {
      navigator.storage?.persist?.().catch(() => {});
      status.textContent = 'Preparando textos y fotos…';
      let n = 0;
      const details = await pool(places, 4, async (p) => {
        const d = await fetchPlaceDetail(p, app.lang);
        bar.value = (++n / places.length) * 0.2;
        return d && { lang: app.lang, detail: d, guia: app.guias?.get(`${d.wikiLang}:${d.pageId}`) || null };
      }, ctrl.signal);
      const manifest = buildManifest({ id, name, places, details, map: await mapInfo() });
      status.textContent = `Descargando unos ${formatBytes(estimateBytes(manifest))}…`;
      let last = 0;
      const { missingText } = await saveOffline(manifest, details, {
        ...deps, signal: ctrl.signal,
        onProgress: ({ done, total }) => {
          bar.value = 0.2 + (done / total) * 0.8;
          const pct = Math.floor((done / total) * 100);
          if (pct >= last + 10) { last = pct; status.textContent = `Descargando: ${pct} %`; }
        },
      });
      busy = false;
      announce(`${name} guardado para usar sin conexión`);
      dispatchEvent(new Event('callejea:saved'));
      await paintIdle();
      box.prepend(h('p', { class: 'ok', role: 'status', text: missingText
        ? `Listo, pero ${missingText === 1 ? 'un lugar quedó' : `${missingText} lugares quedaron`} sin texto porque Wikipedia no respondió. Vuelve a guardar para completarlo.`
        : 'Listo: ya puedes usarlo sin conexión.' }));
    } catch (e) {
      busy = false;
      await paintIdle();
      const msg = e?.name === 'AbortError' ? 'Guardado cancelado. No quedó nada a medias; si ya estaba guardado, sigue como antes.' : 'No se pudo guardar: falló la descarga. Revisa la conexión y vuelve a intentar.';
      box.prepend(h('p', { class: 'note', role: 'status', text: msg }));
    }
  }

  // Se desengancha solo cuando el control ya no está en pantalla (cada vista lo vuelve a crear).
  const onNet = () => { if (box.isConnected) { if (!busy) paintIdle(); } else { removeEventListener('online', onNet); removeEventListener('offline', onNet); } };
  addEventListener('online', onNet);
  addEventListener('offline', onNet);
  paintIdle();
  return box;
}

export function savedList(app, { onOpen } = {}) {
  const wrap = h('section', { class: 'saved', 'aria-labelledby': 'saved-t' }, h('h2', { id: 'saved-t', class: 'section-title', text: 'Guardado sin conexión' }));
  const list = h('ul', { class: 'saved-list' });
  wrap.append(list);
  async function paint() {
    const saves = await listOffline(offlineDeps()).catch(() => []);
    if (!saves.length) {
      list.replaceChildren(h('li', { class: 'muted', text: 'Todavía no guardaste nada. En una ciudad o en Mi viaje, toca "Guardar sin conexión".' }));
      return;
    }
    list.replaceChildren(...saves.map((s) => h('li', { class: 'saved-item' },
      h('div', {},
        h('p', { class: 'saved-name', text: s.name }),
        h('p', { class: 'muted', text: `${s.placeIds.length} lugares · ${formatBytes(s.bytes)} aprox. · ${new Date(s.savedAt).toLocaleDateString('es-CL')}` })),
      h('div', { class: 'row' },
        onOpen && h('button', { class: 'btn btn-small', type: 'button', onclick: () => onOpen(s), text: 'Ver' }),
        h('button', {
          class: 'btn btn-small', type: 'button', 'aria-label': `Borrar ${s.name}`,
          onclick: async () => {
            if (!confirm(`¿Borrar «${s.name}» de este teléfono? Para usarlo sin conexión tendrás que descargarlo de nuevo.`)) return;
            await removeOffline(s.id, offlineDeps()); announce(`${s.name} borrado`); dispatchEvent(new Event('callejea:saved')); },
        }, icon('trash'), 'Borrar')))));
  }
  const onSaved = () => (wrap.isConnected ? paint() : removeEventListener('callejea:saved', onSaved));
  addEventListener('callejea:saved', onSaved);
  paint();
  return wrap;
}
