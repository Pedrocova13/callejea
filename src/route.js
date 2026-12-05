// Ruta del día: orden de visita, distancias a pie, enlaces a mapas y grupos por zona.
import { haversine } from './geo.js';

const WALK_KMH = 4.5;
const MAX_WAYPOINTS = 9; // Google Maps en móvil no acepta más paradas intermedias

export function nearestNeighbor(places, start) {
  const left = [...places];
  const out = [];
  let at = start;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (haversine(at, left[i]) < haversine(at, left[best])) best = i;
    at = left.splice(best, 1)[0];
    out.push(at);
  }
  return out;
}

// 2-opt sobre un camino abierto que sale de `start` (no vuelve al inicio).
function twoOpt(route, start) {
  const r = [...route];
  const d = haversine;
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < r.length - 1; i++) {
      for (let k = i + 1; k < r.length; k++) {
        const prev = i === 0 ? start : r[i - 1];
        const next = r[k + 1];
        const before = d(prev, r[i]) + (next ? d(r[k], next) : 0);
        const after = d(prev, r[k]) + (next ? d(r[i], next) : 0);
        if (after < before - 1e-6) {
          r.splice(i, k - i + 1, ...r.slice(i, k + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return r;
}

// Reubicación (or-opt de un punto): saca un lugar y lo prueba en cada otra posición.
// Arregla lo que 2-opt no puede: un lugar rezagado que el vecino más cercano dejó para el final.
function relocate(route, start) {
  let r = [...route];
  const better = () => {
    for (let i = 0; i < r.length; i++) {
      const without = r.filter((_, j) => j !== i);
      for (let k = 0; k <= without.length; k++) {
        const cand = [...without.slice(0, k), r[i], ...without.slice(k)];
        if (routeDistance(cand, start) < routeDistance(r, start) - 1e-6) return cand;
      }
    }
    return null;
  };
  for (let next = better(); next; next = better()) r = next;
  return r;
}

const optimize = (route, start) => relocate(twoOpt(route, start), start);

export function buildRoute(places, start) {
  if (places.length < 2) return [...places];
  if (start) return optimize(nearestNeighbor(places, start), start);
  const [first, ...rest] = places;
  return [first, ...optimize(nearestNeighbor(rest, first), first)];
}

export function routeDistance(points, start) {
  const all = start ? [start, ...points] : points;
  let total = 0;
  for (let i = 1; i < all.length; i++) total += haversine(all[i - 1], all[i]);
  return total;
}

export const walkingMinutes = (m) => Math.round((m / 1000 / WALK_KMH) * 60);

const ll = (p) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)}`;

// fromHere: el primer tramo sale de "Tu ubicación" de Google Maps, sin poner la posición del usuario en el enlace.
export function googleMapsLegs(route, { fromHere = false } = {}) {
  const stops = fromHere ? [null, ...route] : [...route];
  const urls = [];
  let i = 0;
  while (i < stops.length - 1) {
    const end = Math.min(i + MAX_WAYPOINTS + 1, stops.length - 1);
    const q = new URLSearchParams({ api: '1', destination: ll(stops[end]), travelmode: 'walking' });
    if (stops[i]) q.set('origin', ll(stops[i]));
    const mid = stops.slice(i + 1, end);
    if (mid.length) q.set('waypoints', mid.map(ll).join('|'));
    urls.push(`https://www.google.com/maps/dir/?${q.toString().replace(/%2C/g, ',').replace(/%7C/g, '|')}`);
    i = end;
  }
  return urls;
}

export const googleMapsUrl = (p) => `https://www.google.com/maps/dir/?api=1&destination=${ll(p)}&travelmode=walking`;
export const appleMapsUrl = (p) => `https://maps.apple.com/?daddr=${ll(p)}&dirflg=w`;

export function groupByZone(places, km = 15) {
  const groups = [];
  for (const place of places) {
    const g = groups.find((x) => x.places.some((q) => haversine(q, place) < km * 1000));
    if (g) g.places.push(place);
    else groups.push({ id: `zona-${groups.length + 1}`, name: place.city || place.name, places: [place] });
  }
  return groups;
}
