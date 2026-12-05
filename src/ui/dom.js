// Crear nodos sin innerHTML (los textos vienen de Wikipedia: nunca se interpretan como HTML).
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

const SVG = 'http://www.w3.org/2000/svg';
const PATHS = {
  locate: ['M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'C12 12 7'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  play: ['M8 5v14l11-7z'],
  pause: ['M8 5v14', 'M16 5v14'],
  stop: ['M6 6h12v12H6z'],
  plus: ['M12 5v14', 'M5 12h14'],
  check: ['m5 12 5 5 9-10'],
  walk: ['C13 4 2', 'm9 21 2-6 3 3v5', 'M8 11l3-3 3 1 2 3', 'M11 8l-1 6'],
  up: ['m6 14 6-6 6 6'],
  down: ['m6 10 6 6 6-6'],
  trash: ['M5 7h14', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13'],
  download: ['M12 4v11', 'm7 10 5 5 5-5', 'M5 20h14'],
  link: ['M14 4h6v6', 'M20 4 11 13', 'M18 14v6H4V6h6'],
};

export function icon(name) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('ico');
  for (const d of PATHS[name] || []) {
    const c = d.match(/^C(\d+) (\d+) (\d+)$/);
    const node = document.createElementNS(SVG, c ? 'circle' : 'path');
    if (c) { node.setAttribute('cx', c[1]); node.setAttribute('cy', c[2]); node.setAttribute('r', c[3]); } else node.setAttribute('d', d);
    svg.append(node);
  }
  return svg;
}

let liveTimer;
export function announce(text) {
  const live = document.getElementById('live');
  live.textContent = '';
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => { live.textContent = text; }, 50);
}
