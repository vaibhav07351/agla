import {
  boxesOverlap,
  estimateLabelBox,
  type HubNode,
  type LabelBox,
  type LabelCandidate,
} from '@/features/map/utils/map-geometry';

/** 4 = pinned (origin, destination, alarm, current), 3 = on route, 2 = interchange, 1 = other. */
export type LabelPriority = 1 | 2 | 3 | 4;

export interface LabelLayoutOptions {
  /** Label every station (zoomed in), not only the route and pinned ones. */
  readonly showAllLabels: boolean;
  /** Shrinks labels as the map zooms in, so they keep a steady on-screen size. */
  readonly zoomTextScale: number;
}

export interface LabelLayout {
  readonly placementByKey: ReadonlyMap<string, LabelCandidate>;
  readonly fontSizeByKey: ReadonlyMap<string, number>;
}

const BASE_FONT_SIZE: Record<LabelPriority, number> = { 4: 13, 3: 10, 2: 7.8, 1: 7.8 };
const MIN_FONT_SIZE = 4.5;
/** Grid cell in map units; labels are at most ~150 wide, so a box spans only a few cells. */
const CELL = 40;
/** Matches the default padding of boxesOverlap, so neighbours one cell away are still checked. */
const PAD = 4;

/**
 * Spatial hash of placed label boxes. Each box is stored in every cell it touches, so a
 * collision check only looks at boxes in the same cells instead of every placed label
 * (O(n) overall instead of O(n^2) over ~335 stations on every zoom step).
 */
class LabelGrid {
  private readonly cells = new Map<string, LabelBox[]>();

  collides(box: LabelBox): boolean {
    for (const key of cellKeys(box)) {
      const bucket = this.cells.get(key);
      if (bucket?.some((existing) => boxesOverlap(existing, box, PAD))) {
        return true;
      }
    }
    return false;
  }

  add(box: LabelBox): void {
    for (const key of cellKeys(box)) {
      const bucket = this.cells.get(key);
      if (bucket) {
        bucket.push(box);
      } else {
        this.cells.set(key, [box]);
      }
    }
  }
}

function cellKeys(box: LabelBox): string[] {
  const keys: string[] = [];
  const x1 = Math.floor((box.x1 - PAD) / CELL);
  const x2 = Math.floor((box.x2 + PAD) / CELL);
  const y1 = Math.floor((box.y1 - PAD) / CELL);
  const y2 = Math.floor((box.y2 + PAD) / CELL);
  for (let cx = x1; cx <= x2; cx += 1) {
    for (let cy = y1; cy <= y2; cy += 1) {
      keys.push(`${cx}:${cy}`);
    }
  }
  return keys;
}

/**
 * Choose where each station label goes, highest priority first, so important stations never
 * lose their label to background clutter. Pinned stations always get a label, even if it
 * overlaps; others are dropped when every candidate position collides.
 */
export function layoutLabels(
  hubs: readonly HubNode[],
  priorityOf: (hub: HubNode) => LabelPriority,
  options: LabelLayoutOptions,
): LabelLayout {
  const order = [...hubs].sort((a, b) => priorityOf(b) - priorityOf(a));
  const grid = new LabelGrid();
  const placementByKey = new Map<string, LabelCandidate>();
  const fontSizeByKey = new Map<string, number>();

  for (const hub of order) {
    const priority = priorityOf(hub);
    if (priority < 3 && !options.showAllLabels) {
      continue;
    }
    const scaled = Math.round(BASE_FONT_SIZE[priority] * options.zoomTextScale * 10) / 10;
    const fontSize = Math.max(MIN_FONT_SIZE, scaled);

    let picked: LabelCandidate | null = null;
    for (const candidate of hub.placements) {
      const box = estimateLabelBox(hub.x, hub.y, hub.label, fontSize, candidate);
      if (!grid.collides(box)) {
        picked = candidate;
        grid.add(box);
        break;
      }
    }
    if (!picked && priority === 4 && hub.placements[0]) {
      picked = hub.placements[0];
      grid.add(estimateLabelBox(hub.x, hub.y, hub.label, fontSize, picked));
    }
    if (picked) {
      placementByKey.set(hub.key, picked);
      fontSizeByKey.set(hub.key, fontSize);
    }
  }

  return { placementByKey, fontSizeByKey };
}
