// Lugares ya abiertos o escuchados: el sello "VISTO" del cupón. Solo en este dispositivo.
const KEY = 'callejea.seen';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

export const seenDate = (id) => read()[id] || null;

export function markSeen(id) {
  const all = read();
  if (all[id]) return all[id];
  all[id] = new Date().toISOString().slice(0, 10);
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sin espacio: el sello no se guarda */ }
  return all[id];
}

export const stampLabel = (iso) =>
  `Visto ${new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')}`;
