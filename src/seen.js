// Lugares ya abiertos o escuchados: el sello "VISTO" del cupón. Solo en este dispositivo.
const KEY = 'callejea.seen';

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; }
}

export const seenDate = (id) => read()[id] || null;

export function markSeen(id) {
  const all = read();
  if (all[id]) return all[id];
  const d = new Date();
  all[id] = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; // fecha local, no UTC
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* sin espacio: el sello no se guarda */ }
  return all[id];
}

export const stampLabel = (iso) =>
  `Visto ${new Date(`${iso}T12:00:00`).toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }).replace('.', '')}`;
