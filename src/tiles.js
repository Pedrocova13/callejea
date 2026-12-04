// Teselas del mapa para guardar una zona sin conexión, dentro del límite de OpenFreeMap (≤ 3000 por descarga).
export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z;
  const r = (lat * Math.PI) / 180;
  return {
    x: Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)),
    y: Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n)),
  };
}

export function bboxOf(points, padM = 300) {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const dLat = padM / 111195;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const dLon = padM / (111195 * Math.cos((midLat * Math.PI) / 180));
  return [Math.min(...lons) - dLon, Math.min(...lats) - dLat, Math.max(...lons) + dLon, Math.max(...lats) + dLat];
}

export function tilesForBbox([w, s, e, n], zMin = 12, zMax = 16, cap = 3000) {
  const tiles = [];
  let maxZoom = zMin - 1;
  for (let z = zMin; z <= zMax; z++) {
    const a = lonLatToTile(w, n, z);
    const b = lonLatToTile(e, s, z);
    if (tiles.length + (b.x - a.x + 1) * (b.y - a.y + 1) > cap) break;
    for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) tiles.push({ z, x, y });
    maxZoom = z;
  }
  return { tiles, maxZoom };
}
