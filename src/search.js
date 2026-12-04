// Buscar ciudades con Nominatim respetando su política: solo al enviar, máximo 1 petición por segundo, resultados en caché.
const cache = new Map();

export function createThrottle(minMs, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let last = -Infinity;
  return async () => {
    const wait = last + minMs - now();
    if (wait > 0) await sleep(wait);
    last = now();
  };
}

const defaultThrottle = createThrottle(1000);

export async function searchCity(q, { fetch = globalThis.fetch, throttle = defaultThrottle } = {}) {
  const query = q.trim();
  if (!query) return [];
  const key = query.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  await throttle();
  const params = new URLSearchParams({ q: query, format: 'jsonv2', 'accept-language': 'es', limit: '5', featureType: 'settlement' });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const out = (await res.json())
    .sort((a, b) => b.importance - a.importance)
    .map((r) => {
      const [s, n, w, e] = r.boundingbox.map(Number);
      return { name: r.name || r.display_name.split(',')[0], label: r.display_name, lat: Number(r.lat), lon: Number(r.lon), bbox: [w, s, e, n] };
    });
  cache.set(key, out);
  return out;
}
