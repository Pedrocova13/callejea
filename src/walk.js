// Modo caminata: avisar al pasar junto a un lugar y saber cuándo pedir lugares nuevos.
import { haversine } from './geo.js';

export function shouldAlert(pos, places, alertedIds, radiusM = 60) {
  let best = null;
  let bestD = Infinity;
  for (const p of places) {
    if (alertedIds.has(p.id)) continue;
    const d = haversine(pos, p);
    if (d <= radiusM && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

export const needsRefetch = (pos, lastCenter, thresholdM = 600) =>
  !lastCenter || haversine(pos, lastCenter) > thresholdM;
