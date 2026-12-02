import type { CityIndex, PlannedRoute } from '@/features/cities/types';
import type { Lang } from '@/shared/i18n/translate';

export interface LabelCandidate {
  readonly dx: number;
  readonly dy: number;
  readonly anchor: 'start' | 'end' | 'middle';
}

export interface HubNode {
  readonly key: string;
  readonly stationIds: readonly string[];
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly label: string;
  readonly isInterchange: boolean;
  readonly placements: readonly LabelCandidate[];
}

export interface RouteLeg {
  readonly color: string;
  readonly points: string;
}

export interface RouteBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
}

export interface LabelBox {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/**
 * Return ordered label placement candidates perpendicular to the local track segment
 * so collision avoidance can pick the non-overlapping side cleanly.
 */
function computePlacements(stationId: string, index: CityIndex): LabelCandidate[] {
  const line = index.lineByStation.get(stationId);
  const st = index.pack.stations[stationId];
  if (!line || !st) {
    return [
      { dx: 9, dy: 3, anchor: 'start' },
      { dx: -9, dy: 3, anchor: 'end' },
    ];
  }

  const pos = line.stations.indexOf(stationId);
  const prevId = pos > 0 ? line.stations[pos - 1] : undefined;
  const nextId = pos >= 0 && pos < line.stations.length - 1 ? line.stations[pos + 1] : undefined;
  const prev = prevId ? index.pack.stations[prevId] : undefined;
  const next = nextId ? index.pack.stations[nextId] : undefined;

  const vx = (next?.map.x ?? st.map.x) - (prev?.map.x ?? st.map.x);
  const vy = (next?.map.y ?? st.map.y) - (prev?.map.y ?? st.map.y);

  // Mostly horizontal track: prefer alternating above/below, then fallback to left/right.
  if (Math.abs(vx) > Math.abs(vy) * 1.4) {
    const primaryDy = pos % 2 === 0 ? -9 : 13;
    const altDy = pos % 2 === 0 ? 13 : -9;
    return [
      { dx: 0, dy: primaryDy, anchor: 'middle' },
      { dx: 0, dy: altDy, anchor: 'middle' },
      { dx: 9, dy: 3, anchor: 'start' },
      { dx: -9, dy: 3, anchor: 'end' },
    ];
  }

  // Southern Yellow tail & far-right lines look cleaner with left-side primary labels.
  const preferLeft = st.map.x > 870 || (line.id === 'dmrc-yellow' && st.map.y > 845);
  if (preferLeft) {
    return [
      { dx: -9, dy: 3, anchor: 'end' },
      { dx: 9, dy: 3, anchor: 'start' },
      { dx: 0, dy: -9, anchor: 'middle' },
      { dx: 0, dy: 13, anchor: 'middle' },
    ];
  }

  return [
    { dx: 9, dy: 3, anchor: 'start' },
    { dx: -9, dy: 3, anchor: 'end' },
    { dx: 0, dy: -9, anchor: 'middle' },
    { dx: 0, dy: 13, anchor: 'middle' },
  ];
}

export function estimateLabelBox(
  x: number,
  y: number,
  label: string,
  fontSize: number,
  candidate: LabelCandidate,
): LabelBox {
  const width = Math.max(20, label.length * fontSize * 0.65 + 6);
  const height = fontSize * 1.3;
  const tx = x + candidate.dx;
  const ty = y + candidate.dy;

  let x1 = tx;
  if (candidate.anchor === 'end') {
    x1 = tx - width;
  } else if (candidate.anchor === 'middle') {
    x1 = tx - width / 2;
  }
  const y1 = ty - fontSize * 0.95;
  return { x1, y1, x2: x1 + width, y2: y1 + height };
}

export function boxesOverlap(a: LabelBox, b: LabelBox, pad = 4): boolean {
  return !(a.x2 + pad < b.x1 || a.x1 - pad > b.x2 || a.y2 + pad < b.y1 || a.y1 - pad > b.y2);
}

export function buildHubNodes(index: CityIndex, lang: Lang, fallbackColor: string): HubNode[] {
  const { pack, hubByStation, lineByStation } = index;
  const seen = new Set<string>();
  const nodes: HubNode[] = [];

  for (const [stationId, station] of Object.entries(pack.stations)) {
    const hubIds = hubByStation.get(stationId) ?? [stationId];
    const hubKey = [...hubIds].sort().join('|');
    if (seen.has(hubKey)) {
      continue;
    }
    seen.add(hubKey);
    const line = lineByStation.get(stationId);
    nodes.push({
      key: hubKey,
      stationIds: hubIds,
      x: station.map.x,
      y: station.map.y,
      color: line?.color ?? fallbackColor,
      label: station.name[lang],
      isInterchange: hubIds.length > 1,
      placements: computePlacements(stationId, index),
    });
  }
  return nodes;
}

export function computeRouteLegs(
  index: CityIndex,
  route: PlannedRoute | null,
  fallbackColor: string,
): { readonly legs: readonly RouteLeg[]; readonly bounds: RouteBounds | null } {
  if (!route || route.stops.length < 2) {
    return { legs: [], bounds: null };
  }

  const { pack } = index;
  const legs: RouteLeg[] = [];
  let currentLineId = route.stops[0]!.lineId;
  let pts: string[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const stop of route.stops) {
    const st = pack.stations[stop.stationId];
    if (!st) continue;
    if (st.map.x < minX) minX = st.map.x;
    if (st.map.x > maxX) maxX = st.map.x;
    if (st.map.y < minY) minY = st.map.y;
    if (st.map.y > maxY) maxY = st.map.y;

    if (stop.lineId !== currentLineId) {
      if (pts.length >= 2) {
        const lineColor = pack.lines.find((l) => l.id === currentLineId)?.color ?? fallbackColor;
        legs.push({ color: lineColor, points: pts.join(' ') });
      }
      currentLineId = stop.lineId;
      pts = [`${st.map.x},${st.map.y}`];
    } else {
      pts.push(`${st.map.x},${st.map.y}`);
    }
  }

  if (pts.length >= 2) {
    const lineColor = pack.lines.find((l) => l.id === currentLineId)?.color ?? fallbackColor;
    legs.push({ color: lineColor, points: pts.join(' ') });
  }

  const bounds = Number.isFinite(minX) && Number.isFinite(maxX) ? { minX, maxX, minY, maxY } : null;
  return { legs, bounds };
}
