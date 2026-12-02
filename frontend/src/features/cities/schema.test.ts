import { describe, expect, it } from '@jest/globals';

import { parseCityPack } from '@/features/cities/schema';
import type { CityPack } from '@/features/cities/types';
import { AppError } from '@/shared/errors/app-error';

function makeValidPack(): CityPack {
  return {
    version: 'delhi-ncr-2026-03',
    lines: [
      {
        id: 'dmrc-yellow',
        operator: 'dmrc',
        name: { en: 'Yellow Line', hi: 'येलो लाइन' },
        color: '#FFCD00',
        stations: ['dmrc-yellow:kashmere-gate', 'dmrc-yellow:chandni-chowk'],
        segmentSeconds: [120],
        engine: {
          dwellSeconds: 25,
          maxSpeedKmh: 80,
          typicalGapSeconds: 135,
          underground: true,
        },
      },
      {
        id: 'dmrc-red',
        operator: 'dmrc',
        name: { en: 'Red Line', hi: 'रेड लाइन' },
        color: '#D92B2B',
        stations: ['dmrc-red:kashmere-gate', 'dmrc-red:tis-hazari'],
        segmentSeconds: [110],
        engine: {
          dwellSeconds: 25,
          maxSpeedKmh: 80,
          typicalGapSeconds: 130,
          underground: false,
        },
      },
    ],
    stations: {
      'dmrc-yellow:kashmere-gate': {
        name: { en: 'Kashmere Gate', hi: 'कश्मीरी गेट' },
        lat: 28.6675,
        lon: 77.2282,
        map: { x: 500, y: 300 },
        underground: true,
      },
      'dmrc-yellow:chandni-chowk': {
        name: { en: 'Chandni Chowk', hi: 'चांदनी चौक' },
        lat: 28.6579,
        lon: 77.2301,
        map: { x: 500, y: 340 },
        underground: true,
      },
      'dmrc-red:kashmere-gate': {
        name: { en: 'Kashmere Gate', hi: 'कश्मीरी गेट' },
        lat: 28.6675,
        lon: 77.2282,
        map: { x: 500, y: 300 },
        underground: false,
      },
      'dmrc-red:tis-hazari': {
        name: { en: 'Tis Hazari', hi: 'तीस हजारी' },
        lat: 28.6672,
        lon: 77.2165,
        map: { x: 450, y: 300 },
        underground: false,
      },
    },
    interchanges: [
      {
        a: 'dmrc-yellow:kashmere-gate',
        b: 'dmrc-red:kashmere-gate',
        walkSeconds: 180,
        sameTicket: true,
      },
      {
        a: 'dmrc-red:kashmere-gate',
        b: 'dmrc-yellow:kashmere-gate',
        walkSeconds: 180,
        sameTicket: true,
      },
    ],
  };
}

describe('parseCityPack', () => {
  it('accepts a valid pack', () => {
    const pack = makeValidPack();
    expect(parseCityPack(pack)).toEqual(pack);
  });

  it('rejects a missing Hindi station name', () => {
    const raw = makeValidPack();
    const broken = {
      ...raw,
      stations: {
        ...raw.stations,
        'dmrc-yellow:kashmere-gate': {
          ...raw.stations['dmrc-yellow:kashmere-gate']!,
          name: { en: 'Kashmere Gate', hi: '   ' },
        },
      },
    };
    expect(() => parseCityPack(broken)).toThrow(AppError);
  });

  it('rejects mismatched segmentSeconds length', () => {
    const raw = makeValidPack();
    const broken = {
      ...raw,
      lines: [
        {
          ...raw.lines[0]!,
          segmentSeconds: [120, 90],
        },
        raw.lines[1]!,
      ],
    };
    expect(() => parseCityPack(broken)).toThrow('segmentSeconds');
  });

  it('rejects unknown station references on a line', () => {
    const raw = makeValidPack();
    const broken = {
      ...raw,
      lines: [
        {
          ...raw.lines[0]!,
          stations: ['dmrc-yellow:kashmere-gate', 'dmrc-yellow:missing'],
        },
        raw.lines[1]!,
      ],
    };
    expect(() => parseCityPack(broken)).toThrow('unknown station');
  });

  it('rejects duplicate line ids', () => {
    const raw = makeValidPack();
    const broken = {
      ...raw,
      lines: [raw.lines[0]!, { ...raw.lines[1]!, id: 'dmrc-yellow' }],
    };
    expect(() => parseCityPack(broken)).toThrow('Duplicate line id');
  });

  it('rejects one-way interchanges', () => {
    const raw = makeValidPack();
    const broken = {
      ...raw,
      interchanges: [raw.interchanges[0]!],
    };
    expect(() => parseCityPack(broken)).toThrow('missing reverse');
  });

  it('allows a closed loop line where start equals end station', () => {
    const raw = makeValidPack();
    const loopPack: CityPack = {
      ...raw,
      lines: [
        {
          ...raw.lines[0]!,
          stations: [
            'dmrc-yellow:kashmere-gate',
            'dmrc-yellow:chandni-chowk',
            'dmrc-yellow:kashmere-gate',
          ],
          segmentSeconds: [120, 120],
        },
        raw.lines[1]!,
      ],
    };
    expect(parseCityPack(loopPack).lines[0]?.stations.length).toBe(3);
  });
});
