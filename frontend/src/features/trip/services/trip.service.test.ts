import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import {
  buildPlannedTrip,
  computeAlarmStopIndex,
  estimateStopIndexByTime,
  routeErrorKey,
  shouldRingFromGps,
  tripMapView,
} from '@/features/trip/services/trip.service';
import { transitionTrip } from '@/features/trip/trip.machine';
import { AppError } from '@/shared/errors/app-error';

describe('trip.service', () => {
  const { pack } = getDelhiNcrIndex();

  it('picks Green Park as the one-stop-early alarm for Kashmere Gate -> Hauz Khas', () => {
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:kashmere-gate'],
      ['dmrc-yellow:hauz-khas'],
      1,
    );

    expect(planned.route.stopCount).toBe(13);
    expect(planned.route.stops[planned.alarmStopIndex]?.stationId).toBe('dmrc-yellow:green-park');
  });

  it.each([
    // Route ends with a walking interchange; the alarm must ring before the alighting station.
    ['dmrc-yellow:rajiv-chowk', 'dmrc-airport:new-delhi', 'dmrc-yellow:new-delhi'],
    ['dmrc-yellow:hauz-khas', 'rapid-main:sikanderpur', 'dmrc-yellow:sikanderpur'],
    ['dmrc-blue:mandi-house', 'nmrc-aqua:noida-sector-51', 'dmrc-blue:noida-sector-52'],
  ])(
    'rings one train stop before %s -> %s alighting at %s, not on the platform',
    (origin, destination, alightAt) => {
      const planned = buildPlannedTrip(pack, [origin], [destination], 1);
      const stops = planned.route.stops;
      const alightIndex = stops.findIndex((stop) => stop.stationId === alightAt);

      expect(alightIndex).toBeGreaterThan(0);
      expect(stops[stops.length - 1]?.stationId).toBe(destination);
      expect(planned.alarmStopIndex).toBe(alightIndex - 1);
      expect(stops[planned.alarmStopIndex]?.lineId).toBe(stops[alightIndex]?.lineId);
    },
  );

  it('counts only train rides when lead stops span an interchange', () => {
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:rajiv-chowk'],
      ['dmrc-blue:mandi-house'],
      1,
    );
    const stops = planned.route.stops;
    // Yellow -> (walk) Blue -> Mandi House: the alarm stop is on the final line, one ride back.
    expect(stops[planned.alarmStopIndex]?.lineId).toBe(stops[stops.length - 1]?.lineId);
    expect(computeAlarmStopIndex(planned.route, 2)).toBeLessThan(planned.alarmStopIndex);
  });

  it('derives the map view for every trip state', () => {
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:kashmere-gate'],
      ['dmrc-yellow:hauz-khas'],
      1,
    );
    const plannedState = {
      status: 'planned' as const,
      route: planned.route,
      alarmStopIndex: planned.alarmStopIndex,
    };
    expect(tripMapView({ status: 'idle' })).toEqual({
      route: null,
      alarmStationId: null,
      currentStationId: null,
      locked: false,
    });
    expect(tripMapView(plannedState)).toMatchObject({
      alarmStationId: 'dmrc-yellow:green-park',
      currentStationId: null,
      locked: false,
    });

    const active = transitionTrip(plannedState, { type: 'start', startedAtMs: 0 });
    expect(tripMapView(active)).toMatchObject({
      currentStationId: 'dmrc-yellow:kashmere-gate',
      locked: true,
    });
    expect(tripMapView(transitionTrip(active, { type: 'alarm' })).locked).toBe(true);
    if (active.status !== 'active') {
      throw new Error('Expected active trip');
    }
    expect(tripMapView({ status: 'arrived', plan: active.plan })).toMatchObject({
      route: planned.route,
      locked: false,
    });
  });

  it('maps planning failures to i18n keys, never raw English', () => {
    expect(routeErrorKey(new AppError('ROUTE_NOT_FOUND', 'x'))).toBe('trip.error.noRoute');
    expect(routeErrorKey(new AppError('SAME_STATION', 'x'))).toBe('trip.error.sameStation');
    expect(routeErrorKey(new AppError('STATION_NOT_FOUND', 'x'))).toBe('trip.error.invalidStation');
    expect(routeErrorKey(new Error('boom'))).toBe('common.error');
  });

  it('rings from GPS only at or past the alarm stop and only before the rider was woken', () => {
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:kashmere-gate'],
      ['dmrc-yellow:hauz-khas'],
      1,
    );
    let state = transitionTrip(
      { status: 'planned', route: planned.route, alarmStopIndex: planned.alarmStopIndex },
      { type: 'start', startedAtMs: 0 },
    );
    expect(shouldRingFromGps(state, planned.alarmStopIndex - 1)).toBe(false);
    expect(shouldRingFromGps(state, planned.alarmStopIndex)).toBe(true);

    state = transitionTrip(transitionTrip(state, { type: 'alarm' }), { type: 'ack' });
    expect(shouldRingFromGps(state, planned.alarmStopIndex + 1)).toBe(false);
  });

  it('clamps alarm stop index to 0 on a 1-stop trip', () => {
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:kashmere-gate'],
      ['dmrc-yellow:chandni-chowk'],
      1,
    );
    expect(computeAlarmStopIndex(planned.route, 2)).toBe(0);
  });

  it('advances estimated stop index along scheduled segment times', () => {
    const t0 = 1_700_000_000_000;
    const planned = buildPlannedTrip(
      pack,
      ['dmrc-yellow:kashmere-gate'],
      ['dmrc-yellow:hauz-khas'],
      1,
    );
    const active = transitionTrip(
      { status: 'planned', route: planned.route, alarmStopIndex: planned.alarmStopIndex },
      { type: 'start', startedAtMs: t0 },
    );
    if (active.status !== 'active') {
      throw new Error('Expected active trip');
    }

    expect(estimateStopIndexByTime(active.plan, t0)).toBe(0);
    expect(estimateStopIndexByTime(active.plan, active.plan.alarmAtMs)).toBeGreaterThanOrEqual(
      active.plan.alarmStopIndex,
    );
    expect(estimateStopIndexByTime(active.plan, active.plan.arriveAtMs)).toBe(
      active.plan.route.stops.length - 1,
    );
  });
});
