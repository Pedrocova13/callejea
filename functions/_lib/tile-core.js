// Rutas que el proxy de descargas offline acepta: solo recursos de tiles.openfreemap.org.
export function isAllowedTilePath(path) {
  if (typeof path !== 'string' || !path || path.length > 300) return false;
  if (path.includes('..') || path.includes('//') || path.includes('\\') || /^[a-z]+:/i.test(path)) return false;
  return path === 'planet' || /^(planet|styles|fonts|sprites)\/[\w%@.,/ -]+$/.test(path); // 'planet' es el TileJSON
}

// shortcut: frena a otras webs que usen el proxy como fuente de mapas, no a scripts (no mandan Sec-Fetch-Site); si hay abuso, limitar por IP.
export const isForeignPage = (request) => {
  const site = request.headers.get('Sec-Fetch-Site');
  return site != null && site !== 'same-origin';
};
