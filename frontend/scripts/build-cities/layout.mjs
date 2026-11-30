import { haversineKm } from './segments.mjs';

const VIEWBOX_SIZE = 1000;
const PADDING = 60;
const CO_LOCATED_KM = 0.35;

/**
 * Group physically co-located stations linked by interchanges so multi-line hubs
 * snap to one shared schematic coordinate while separate-station walks keep their offset.
 */
function buildHubGroups(stationMap, interchanges) {
  const parent = new Map();
  for (const id of stationMap.keys()) {
    parent.set(id, id);
  }

  function find(x) {
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr);
      parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  }

  for (const edge of interchanges) {
    const sa = stationMap.get(edge.a);
    const sb = stationMap.get(edge.b);
    if (!sa || !sb) continue;
    if (haversineKm(sa, sb) <= CO_LOCATED_KM) {
      union(edge.a, edge.b);
    }
  }

  const groups = new Map();
  for (const id of stationMap.keys()) {
    const root = find(id);
    const list = groups.get(root);
    if (list) list.push(id);
    else groups.set(root, [id]);
  }
  return groups;
}

/**
 * Project station coordinates into a 1000x1000 schematic viewport with compressed outer tails
 * (Namo Bharat / Meerut) so dense central Delhi remains readable on a phone screen.
 */
export function computeSchematicCoords(stationMap, interchanges) {
  if (stationMap.size === 0) {
    return new Map();
  }

  const CORE_LAT = 28.63;
  const CORE_LON = 77.22;
  const cosLat = Math.cos((CORE_LAT * Math.PI) / 180);

  function compress(val, center, softRadius) {
    const delta = val - center;
    const abs = Math.abs(delta);
    if (abs <= softRadius) return delta;
    return Math.sign(delta) * (softRadius + (abs - softRadius) * 0.42);
  }

  const rawPoints = new Map();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const [id, s] of stationMap.entries()) {
    const x = compress((s.lon - CORE_LON) * cosLat, 0, 0.22);
    const y = -compress(s.lat - CORE_LAT, 0, 0.16);
    rawPoints.set(id, { x, y });
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const usable = VIEWBOX_SIZE - PADDING * 2;
  const scale = usable / Math.max(spanX, spanY);
  const offsetX = PADDING + (usable - spanX * scale) / 2;
  const offsetY = PADDING + (usable - spanY * scale) / 2;

  const projected = new Map();
  for (const [id, p] of rawPoints.entries()) {
    projected.set(id, {
      x: Math.round((offsetX + (p.x - minX) * scale) * 10) / 10,
      y: Math.round((offsetY + (p.y - minY) * scale) * 10) / 10,
    });
  }

  const hubs = buildHubGroups(stationMap, interchanges);
  for (const memberIds of hubs.values()) {
    if (memberIds.length <= 1) continue;
    let sumX = 0;
    let sumY = 0;
    for (const id of memberIds) {
      const point = projected.get(id);
      sumX += point.x;
      sumY += point.y;
    }
    const meanX = Math.round((sumX / memberIds.length) * 10) / 10;
    const meanY = Math.round((sumY / memberIds.length) * 10) / 10;
    for (const id of memberIds) {
      projected.set(id, { x: meanX, y: meanY });
    }
  }

  return projected;
}
