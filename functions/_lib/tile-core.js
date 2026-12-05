// Rutas que el proxy de descargas offline acepta: solo recursos de tiles.openfreemap.org.
export function isAllowedTilePath(path) {
  if (typeof path !== 'string' || !path || path.length > 300) return false;
  if (path.includes('..') || path.includes('//') || path.includes('\\') || /^[a-z]+:/i.test(path)) return false;
  return path === 'planet' || /^(planet|styles|fonts|sprites)\/[\w%@.,/ -]+$/.test(path); // 'planet' es el TileJSON
}
