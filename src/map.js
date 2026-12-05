// Mapa con MapLibre y OpenFreeMap. En línea va directo a tiles.openfreemap.org;
// sin conexión, el service worker responde esas mismas URL desde la caché del guardado.
const STYLE = { light: 'https://tiles.openfreemap.org/styles/positron', dark: 'https://tiles.openfreemap.org/styles/dark' };
const PALETTE = {
  light: { dot: '#0d1b3d', ring: '#ffffff', active: '#d7262d', route: '#26358b', user: '#26358b' },
  dark: { dot: '#f2f2f0', ring: '#0a1430', active: '#ff8a80', route: '#a9b8ff', user: '#a9b8ff' },
};
const empty = { type: 'FeatureCollection', features: [] };
const point = (p, props = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: props });

// Tamaño del punto según notoriedad (idiomas de Wikipedia), escala fija de 3 pasos.
const size = (n) => (n >= 40 ? 3 : n >= 12 ? 2 : 1);

export function createMap(el, { dark = false } = {}) {
  const gl = globalThis.maplibregl;
  let map;
  try {
    if (!gl) throw new Error('sin MapLibre');
    map = new gl.Map({
      container: el, style: dark ? STYLE.dark : STYLE.light, center: [-70.6504, -33.4378], zoom: 14,
      attributionControl: { compact: true }, pitchWithRotate: false, dragRotate: false, fadeDuration: 0,
    });
    map.touchZoomRotate.disableRotation();
  } catch {
    el.classList.add('map-off');
    el.textContent = 'El mapa no está disponible en este navegador. La lista funciona igual.';
    const noop = () => {};
    return { setPlaces: noop, setRoute: noop, flyTo: noop, setUser: noop, fit: noop, select: noop, info: () => null, ready: Promise.resolve(false) };
  }
  const pal = dark ? PALETTE.dark : PALETTE.light;
  let onSelect = () => {};
  const pending = { places: empty, route: empty, user: empty };
  const ready = new Promise((resolve) => map.once('load', () => {
    map.addSource('route', { type: 'geojson', data: pending.route });
    map.addSource('places', { type: 'geojson', data: pending.places });
    map.addSource('user', { type: 'geojson', data: pending.user });
    map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': pal.route, 'line-width': 3, 'line-dasharray': [2, 1.5] } });
    map.addLayer({
      id: 'places', type: 'circle', source: 'places',
      paint: {
        'circle-radius': ['match', ['get', 'size'], 3, 9, 2, 7, 5],
        'circle-color': ['case', ['get', 'active'], pal.active, pal.dot],
        'circle-stroke-color': pal.ring, 'circle-stroke-width': 2,
      },
    });
    map.addLayer({ id: 'user-halo', type: 'circle', source: 'user', paint: { 'circle-radius': 14, 'circle-color': pal.user, 'circle-opacity': 0.18 } });
    map.addLayer({ id: 'user', type: 'circle', source: 'user', paint: { 'circle-radius': 6, 'circle-color': pal.user, 'circle-stroke-color': pal.ring, 'circle-stroke-width': 2 } });
    map.on('click', 'places', (e) => onSelect(e.features[0].properties.id));
    map.on('mouseenter', 'places', () => { map.getCanvas().style.cursor = 'pointer'; });
    map.on('mouseleave', 'places', () => { map.getCanvas().style.cursor = ''; });
    resolve(true);
  }));
  const set = (name, data) => {
    pending[name] = data;
    map.getSource(name)?.setData(data);
  };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    ready,
    setPlaces(places, cb, activeId = null) {
      if (cb) onSelect = cb;
      set('places', { type: 'FeatureCollection', features: places.map((p) => point(p, { id: p.id, size: size(p.notability || 0), active: p.id === activeId })) });
    },
    setRoute(points) {
      set('route', points.length > 1
        ? { type: 'Feature', geometry: { type: 'LineString', coordinates: points.map((p) => [p.lon, p.lat]) }, properties: {} }
        : empty);
    },
    setUser(pos) { set('user', pos ? point(pos) : empty); },
    flyTo({ lat, lon }, zoom = 15) { map.jumpTo({ center: [lon, lat], zoom }); },
    fit(points) {
      if (!points.length) return;
      const b = new gl.LngLatBounds();
      points.forEach((p) => b.extend([p.lon, p.lat]));
      map.fitBounds(b, { padding: 32, maxZoom: 16, duration: reduce ? 0 : 300 });
    },
    // Lo que el guardado offline necesita descargar del mapa en uso.
    info() {
      const style = map.getStyle();
      const src = map.getSource('openmaptiles');
      const fonts = new Set();
      for (const l of style.layers) {
        const f = l.layout?.['text-font'];
        if (Array.isArray(f) && f.every((x) => typeof x === 'string')) fonts.add(f.join(','));
      }
      return {
        tiles: src?.tiles?.[0], style: dark ? STYLE.dark : STYLE.light, tilejson: 'https://tiles.openfreemap.org/planet',
        sprite: typeof style.sprite === 'string' ? style.sprite : style.sprite?.[0]?.url, glyphs: style.glyphs, fonts: [...fonts],
      };
    },
    resize() { map.resize(); },
  };
}
