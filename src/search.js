// Buscar ciudades con Nominatim respetando su política: solo al enviar, máximo 1 petición por segundo, resultados en caché.
const cache = new Map();

export function createThrottle(minMs, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  let last = -Infinity;
  return async () => {
    // Se reserva el turno antes de esperar: dos llamadas a la vez no pueden leer el mismo `last`.
    const at = Math.max(now(), last + minMs);
    last = at;
    if (at > now()) await sleep(at - now());
  };
}

const defaultThrottle = createThrottle(1000);

export async function searchCity(q, { fetch = globalThis.fetch, throttle = defaultThrottle } = {}) {
  const query = q.trim();
  if (!query) return [];
  const key = query.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  // Se guarda la promesa: la misma búsqueda en curso no sale dos veces. Si falla se olvida, para poder reintentar.
  const p = (async () => {
    await throttle();
    const params = new URLSearchParams({ q: query, format: 'jsonv2', 'accept-language': 'es', limit: '5', featureType: 'settlement' });
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json())
      .sort((a, b) => b.importance - a.importance)
      .map((r) => {
        const [s, n, w, e] = r.boundingbox.map(Number);
        return { name: r.name || r.display_name.split(',')[0], label: r.display_name, lat: Number(r.lat), lon: Number(r.lon), bbox: [w, s, e, n] };
      });
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key));
  return p;
}
