// Mi viaje: lugares guardados en este dispositivo (localStorage), nunca en un servidor.
import { groupByZone } from './route.js';

export const TRIP_KEY = 'callejea.trip';
const reduce = ({ id, name, lat, lon, category, wiki, wikidata, thumb, city, pageId }) =>
  ({ id, name, lat, lon, category, wiki, wikidata: wikidata || null, thumb: thumb || null, city: city || null, pageId: pageId || null });

function read(storage) {
  try {
    const v = JSON.parse(storage.getItem(TRIP_KEY) || '[]');
    return Array.isArray(v) ? v.filter((p) => p && p.id) : [];
  } catch {
    return [];
  }
}

export function createTrip(storage = globalThis.localStorage) {
  let items = read(storage);
  const save = () => {
    try { storage.setItem(TRIP_KEY, JSON.stringify(items)); } catch { /* sin espacio o modo privado: queda en memoria */ }
  };
  return {
    list: () => items.slice(),
    has: (id) => items.some((p) => p.id === id),
    add(place) {
      if (items.some((p) => p.id === place.id)) return;
      items = [...items, reduce(place)];
      save();
    },
    remove(id) {
      items = items.filter((p) => p.id !== id);
      save();
    },
    move(id, delta) {
      const i = items.findIndex((p) => p.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= items.length) return;
      const next = items.slice();
      [next[i], next[j]] = [next[j], next[i]];
      items = next;
      save();
    },
    setOrder(ids) {
      const rank = new Map(ids.map((id, i) => [id, i]));
      items = items.slice().sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
      save();
    },
    groups: () => groupByZone(items),
  };
}
