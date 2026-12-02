import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import {
  buildPlannedTrip,
  computeAlarmStopIndex,
  estimateStopIndexByTime,
} from '@/features/trip/services/trip.service';
import { transitionTrip } from '@/features/trip/trip.machine';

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
