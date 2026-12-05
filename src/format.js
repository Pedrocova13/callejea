// Textos cortos de la interfaz: distancias, tamaños y nombres de categoría.
const num = (n, d = 0) => n.toLocaleString('es-CL', { maximumFractionDigits: d, minimumFractionDigits: 0 });

export function formatDistance(m) {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return m < 10000 ? `${num(m / 1000, 1)} km` : `${num(Math.round(m / 1000))} km`;
}

export const formatBytes = (b) => `${num(b / 1024 / 1024, b < 10 * 1024 * 1024 ? 1 : 0)} MB`;

// Solo enlaces web: OSM y Wikidata los edita cualquiera y un "javascript:" correría con el origen de Callejea.
export function httpUrl(u) {
  try { return /^https?:$/.test(new URL(String(u).trim()).protocol) ? u : null; } catch { return null; }
}

export const CATEGORY_LABEL = {
  museo: 'Museo', iglesia: 'Templo', mirador: 'Mirador', plaza: 'Plaza', parque: 'Parque',
  naturaleza: 'Naturaleza', monumento: 'Monumento', arte: 'Arte', calle: 'Calle', historico: 'Histórico',
};
