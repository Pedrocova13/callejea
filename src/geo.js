// Cálculos de distancia sobre la Tierra. Sin DOM, para usarse en la app y en los tests.
const R = 6371008.8; // radio medio terrestre en metros
const rad = (d) => (d * Math.PI) / 180;

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const sortByDistance = (places, from) =>
  places.map((p) => ({ ...p, dist: haversine(from, p) })).sort((x, y) => x.dist - y.dist);

export function roundCoord(n, d = 3) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
