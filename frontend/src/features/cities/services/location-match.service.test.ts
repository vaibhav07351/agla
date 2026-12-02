import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import {
  findNearestStation,
  haversineMeters,
  matchRouteStopByGps,
} from '@/features/cities/services/location-match.service';
import { planRoute } from '@/features/cities/services/route.service';

describe('location-match.service', () => {
  const index = getDelhiNcrIndex();
  const { pack } = index;

  it('matches nearest station hub for coordinates near Kashmere Gate', () => {
    const kg = pack.stations['dmrc-yellow:kashmere-gate']!;
    const match = findNearestStation(index, {
      lat: kg.lat + 0.0005,
      lon: kg.lon - 0.0003,
      accuracyMeters: 20,
    });

    expect(match).not.toBeNull();
    expect(match!.hubStationIds).toContain('dmrc-yellow:kashmere-gate');
    expect(match!.distanceMeters).toBeLessThan(200);
  });

  it('returns null outside Delhi NCR or when accuracy is too coarse', () => {
    expect(findNearestStation(index, { lat: 19.076, lon: 72.8777, accuracyMeters: 15 })).toBeNull();

    const kg = pack.stations['dmrc-yellow:kashmere-gate']!;
    expect(findNearestStation(index, { lat: kg.lat, lon: kg.lon, accuracyMeters: 500 })).toBeNull();
  });

  it('snaps monotonically forward along a planned route and ignores backward fixes', () => {
    const route = planRoute(pack, 'dmrc-yellow:kashmere-gate', 'dmrc-yellow:hauz-khas');
    const greenPark = pack.stations['dmrc-yellow:green-park']!;
    const newDelhi = pack.stations['dmrc-yellow:new-delhi']!;

    const forward = matchRouteStopByGps(pack, route, 3, {
      lat: greenPark.lat,
      lon: greenPark.lon,
      accuracyMeters: 25,
    });
    expect(forward?.stationId).toBe('dmrc-yellow:green-park');
    expect(forward?.stopIndex).toBe(route.stops.length - 2);

    // Fix near New Delhi (index 3) should be ignored once rider is already at Green Park (index 12)
    const backward = matchRouteStopByGps(pack, route, route.stops.length - 2, {
      lat: newDelhi.lat,
      lon: newDelhi.lon,
      accuracyMeters: 15,
    });
    expect(backward).toBeNull();
  });

  it('rejects noisy fixes during route tracking', () => {
    const route = planRoute(pack, 'dmrc-yellow:kashmere-gate', 'dmrc-yellow:hauz-khas');
    const greenPark = pack.stations['dmrc-yellow:green-park']!;

    expect(
      matchRouteStopByGps(pack, route, 0, {
        lat: greenPark.lat,
        lon: greenPark.lon,
        accuracyMeters: 350,
      }),
    ).toBeNull();
    expect(haversineMeters(28.6, 77.2, 28.6, 77.2)).toBe(0);
  });
});
