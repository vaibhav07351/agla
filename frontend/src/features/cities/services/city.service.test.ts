import { describe, expect, it } from '@jest/globals';

import {
  buildCityIndex,
  getDelhiNcrIndex,
  searchStations,
} from '@/features/cities/services/city.service';

describe('city.service', () => {
  it('builds an index for the Delhi NCR pack', () => {
    const index = getDelhiNcrIndex();
    expect(index.searchEntries.length).toBe(Object.keys(index.pack.stations).length);
    const kashmereHub = index.hubByStation.get('dmrc-yellow:kashmere-gate');
    expect(kashmereHub).toEqual(
      expect.arrayContaining([
        'dmrc-yellow:kashmere-gate',
        'dmrc-red:kashmere-gate',
        'dmrc-violet:kashmere-gate',
      ]),
    );
  });

  it('finds stations by English and Hindi queries', () => {
    const index = buildCityIndex(getDelhiNcrIndex().pack);
    const enHits = searchStations(index, 'hauz khas', 'en');
    const hiHits = searchStations(index, 'हौज़', 'hi');

    expect(enHits.some((h) => h.stationId === 'dmrc-yellow:hauz-khas')).toBe(true);
    expect(hiHits.some((h) => h.stationId === 'dmrc-yellow:hauz-khas')).toBe(true);
  });

  it('prioritizes prefix matches before substring matches', () => {
    const index = getDelhiNcrIndex();
    const hits = searchStations(index, 'noida', 'en', 50);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.station.name.en.toLowerCase().startsWith('noida')).toBe(true);
  });
});
