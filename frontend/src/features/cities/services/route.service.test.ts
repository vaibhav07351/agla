import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import { planHubRoute, planRoute } from '@/features/cities/services/route.service';
import { AppError } from '@/shared/errors/app-error';

describe('route.service', () => {
  const index = getDelhiNcrIndex();
  const pack = index.pack;

  it('plans Riya Kashmere Gate to Hauz Khas example as 13 direct Yellow Line stops', () => {
    const route = planRoute(pack, 'dmrc-yellow:kashmere-gate', 'dmrc-yellow:hauz-khas');

    expect(route.stopCount).toBe(13);
    expect(route.stops).toHaveLength(14);
    expect(route.transfers).toHaveLength(0);
    expect(route.hasSeparateTicketTransfer).toBe(false);
    expect(route.stops[route.stops.length - 2]?.stationId).toBe('dmrc-yellow:green-park');
  });

  it('plans same-ticket interchange routes across DMRC lines', () => {
    const route = planRoute(pack, 'dmrc-red:netaji-subhash-place', 'dmrc-magenta:iit-delhi');

    expect(route.transfers.length).toBeGreaterThanOrEqual(1);
    expect(route.hasSeparateTicketTransfer).toBe(false);
    expect(route.totalSeconds).toBeGreaterThan(0);
  });

  it('plans cross-operator routes and flags separate-ticket interchanges', () => {
    const route = planRoute(pack, 'dmrc-blue:rajiv-chowk', 'nmrc-aqua:pari-chowk');

    expect(route.hasSeparateTicketTransfer).toBe(true);
    expect(
      route.transfers.some(
        (t) =>
          t.fromStationId === 'dmrc-blue:noida-sector-52' &&
          t.toStationId === 'nmrc-aqua:noida-sector-51' &&
          !t.sameTicket,
      ),
    ).toBe(true);
  });

  it('picks the direct line when planning across shared interchange hubs', () => {
    const kashmereHub = index.hubByStation.get('dmrc-red:kashmere-gate') ?? [];
    const hauzKhasHub = index.hubByStation.get('dmrc-magenta:hauz-khas') ?? [];

    const route = planHubRoute(pack, kashmereHub, hauzKhasHub);
    expect(route.originStationId).toBe('dmrc-yellow:kashmere-gate');
    expect(route.destinationStationId).toBe('dmrc-yellow:hauz-khas');
    expect(route.transfers).toHaveLength(0);
  });

  it('rejects identical origin and destination', () => {
    expect(() => planRoute(pack, 'dmrc-yellow:kashmere-gate', 'dmrc-yellow:kashmere-gate')).toThrow(
      AppError,
    );
  });
});
