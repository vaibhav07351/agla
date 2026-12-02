import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import { layoutLabels, type LabelPriority } from '@/features/map/utils/label-layout';
import {
  boxesOverlap,
  buildHubNodes,
  estimateLabelBox,
  type HubNode,
  type LabelBox,
  type LabelCandidate,
} from '@/features/map/utils/map-geometry';

/** The original all-pairs placement, kept as the reference the grid version must match. */
function bruteForceLayout(
  hubs: readonly HubNode[],
  priorityOf: (hub: HubNode) => LabelPriority,
  showAllLabels: boolean,
  zoomTextScale: number,
): Map<string, LabelCandidate> {
  const order = [...hubs].sort((a, b) => priorityOf(b) - priorityOf(a));
  const placed: LabelBox[] = [];
  const result = new Map<string, LabelCandidate>();
  for (const hub of order) {
    const p = priorityOf(hub);
    if (p < 3 && !showAllLabels) continue;
    const base = p === 4 ? 13 : p === 3 ? 10 : 7.8;
    const fontSize = Math.max(4.5, Math.round(base * zoomTextScale * 10) / 10);
    let picked: LabelCandidate | null = null;
    for (const cand of hub.placements) {
      const box = estimateLabelBox(hub.x, hub.y, hub.label, fontSize, cand);
      if (!placed.some((existing) => boxesOverlap(existing, box))) {
        picked = cand;
        placed.push(box);
        break;
      }
    }
    if (!picked && p === 4) {
      picked = hub.placements[0]!;
      placed.push(estimateLabelBox(hub.x, hub.y, hub.label, fontSize, picked));
    }
    if (picked) result.set(hub.key, picked);
  }
  return result;
}

describe('layoutLabels', () => {
  const index = getDelhiNcrIndex();
  const hubs = buildHubNodes(index, 'en', '#FFB000');
  const pinned = new Set(
    hubs.filter((h) => h.label === 'Kashmere Gate' || h.label === 'Hauz Khas').map((h) => h.key),
  );
  const priorityOf = (hub: HubNode): LabelPriority =>
    pinned.has(hub.key) ? 4 : hub.isInterchange ? 2 : 1;

  it.each([
    [true, 1],
    [true, 0.6],
    [false, 1],
  ])(
    'places exactly the same labels as the all-pairs version (showAll=%s, scale=%s)',
    (showAllLabels, zoomTextScale) => {
      const grid = layoutLabels(hubs, priorityOf, { showAllLabels, zoomTextScale });
      const reference = bruteForceLayout(hubs, priorityOf, showAllLabels, zoomTextScale);

      expect(grid.placementByKey.size).toBe(reference.size);
      for (const [key, cand] of reference) {
        expect(grid.placementByKey.get(key)).toEqual(cand);
      }
    },
  );

  it('always labels pinned stations and only them when zoomed out', () => {
    const layout = layoutLabels(hubs, priorityOf, { showAllLabels: false, zoomTextScale: 1 });

    expect(pinned.size).toBeGreaterThanOrEqual(2);
    expect([...layout.placementByKey.keys()].sort()).toEqual([...pinned].sort());
    for (const key of pinned) {
      expect(layout.fontSizeByKey.get(key)).toBe(13);
    }
  });

  it('never shrinks labels below the readable minimum', () => {
    const layout = layoutLabels(hubs, priorityOf, { showAllLabels: true, zoomTextScale: 0.1 });
    for (const size of layout.fontSizeByKey.values()) {
      expect(size).toBeGreaterThanOrEqual(4.5);
    }
  });
});
