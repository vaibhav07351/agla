import { describe, expect, it } from '@jest/globals';

import { loadDelhiNcrPack } from '@/features/cities/repositories/city.repository';

describe('loadDelhiNcrPack', () => {
  it('loads and validates the bundled Delhi NCR pack across all 5 operators', () => {
    const pack = loadDelhiNcrPack();

    expect(pack.version).toBe('delhi-ncr-2026-03');
    const operators = new Set(pack.lines.map((line) => line.operator));
    expect(operators).toEqual(new Set(['dmrc', 'rapid', 'nmrc', 'ncrtc', 'meerut']));
  });

  it('includes the 2025-2026 DMRC extensions and closed Pink Line ring', () => {
    const pack = loadDelhiNcrPack();
    const magenta = pack.lines.find((line) => line.id === 'dmrc-magenta');
    const magentaNorth = pack.lines.find((line) => line.id === 'dmrc-magenta-north');
    const pinkRing = pack.lines.find((line) => line.id === 'dmrc-pink-ring');

    expect(magenta?.stations).toContain('dmrc-magenta:krishna-park-extension');
    expect(magentaNorth?.stations).toContain('dmrc-magenta-north:majlis-park');
    expect(magentaNorth?.stations).toContain('dmrc-magenta-north:deepali-chowk');
    expect(pinkRing?.stations[0]).toBe(pinkRing?.stations[pinkRing.stations.length - 1]);
    expect(pinkRing?.stations).toContain('dmrc-pink-ring:majlis-park');
    expect(pinkRing?.stations).toContain('dmrc-pink-ring:maujpur-babarpur');
  });

  it('keeps the entire Delhi NCR rail graph connected with bidirectional interchanges', () => {
    const pack = loadDelhiNcrPack();
    const stationIds = Object.keys(pack.stations);
    const adj = new Map<string, string[]>();

    for (const id of stationIds) {
      adj.set(id, []);
    }
    for (const line of pack.lines) {
      for (let i = 0; i < line.stations.length - 1; i += 1) {
        const a = line.stations[i]!;
        const b = line.stations[i + 1]!;
        adj.get(a)?.push(b);
        adj.get(b)?.push(a);
      }
    }
    for (const edge of pack.interchanges) {
      adj.get(edge.a)?.push(edge.b);
    }

    const start = pack.lines[0]!.stations[0]!;
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of adj.get(current) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }

    expect(visited.size).toBe(stationIds.length);
    expect(pack.interchanges.some((e) => e.sameTicket)).toBe(true);
    expect(pack.interchanges.some((e) => !e.sameTicket)).toBe(true);
  });

  it('gives Namo Bharat distinct operating parameters from DMRC', () => {
    const pack = loadDelhiNcrPack();
    const yellow = pack.lines.find((line) => line.id === 'dmrc-yellow');
    const namo = pack.lines.find((line) => line.id === 'ncrtc-namo-bharat');

    expect(yellow).toBeDefined();
    expect(namo).toBeDefined();
    expect(namo!.engine.maxSpeedKmh).toBeGreaterThan(yellow!.engine.maxSpeedKmh);
  });
});
