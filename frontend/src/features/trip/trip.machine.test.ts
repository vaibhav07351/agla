import { describe, expect, it } from '@jest/globals';

import { getDelhiNcrIndex } from '@/features/cities/services/city.service';
import { planRoute } from '@/features/cities/services/route.service';
import { transitionTrip } from '@/features/trip/trip.machine';
import type { TripState } from '@/features/trip/types';
import { AppError } from '@/shared/errors/app-error';

describe('trip.machine', () => {
  const { pack } = getDelhiNcrIndex();
  const route = planRoute(pack, 'dmrc-yellow:kashmere-gate', 'dmrc-yellow:hauz-khas');
  const alarmStopIndex = route.stops.length - 2; // Green Park (1 stop early)

  it('walks through the happy path idle -> planned -> active -> alarming -> active -> arrived', () => {
    const t0 = 1_700_000_000_000;
    let state: TripState = { status: 'idle' };

    state = transitionTrip(state, { type: 'plan', route, alarmStopIndex });
    expect(state.status).toBe('planned');

    state = transitionTrip(state, { type: 'start', startedAtMs: t0 });
    expect(state.status).toBe('active');
    if (state.status === 'active') {
      expect(state.plan.alarmStationId).toBe('dmrc-yellow:green-park');
      expect(state.plan.arriveAtMs).toBe(t0 + route.totalSeconds * 1000);
      expect(state.estimateSource).toBe('timetable');
    }

    state = transitionTrip(state, {
      type: 'estimate',
      stopIndex: 5,
      source: 'gps',
      atMs: t0 + 300_000,
    });
    expect(state.status).toBe('active');
    if (state.status === 'active') {
      expect(state.currentStopIndex).toBe(5);
      expect(state.estimateSource).toBe('gps');
      expect(state.lastGpsAtMs).toBe(t0 + 300_000);
    }

    state = transitionTrip(state, { type: 'alarm' });
    expect(state.status).toBe('alarming');

    // "I'm awake" at Green Park: the rider is not at Hauz Khas yet, so tracking continues.
    state = transitionTrip(state, { type: 'ack' });
    expect(state.status).toBe('active');
    if (state.status === 'active') {
      expect(state.alarmFired).toBe(true);
    }

    state = transitionTrip(state, {
      type: 'estimate',
      stopIndex: route.stops.length - 1,
      source: 'timetable',
      atMs: t0 + route.totalSeconds * 1000,
    });
    expect(state.status).toBe('arrived');
  });

  it('never rings a second time after the rider acknowledged the alarm', () => {
    let state: TripState = { status: 'planned', route, alarmStopIndex };
    state = transitionTrip(state, { type: 'start', startedAtMs: 0 });
    state = transitionTrip(state, { type: 'alarm' });
    state = transitionTrip(state, { type: 'ack' });
    const afterAck = state;
    state = transitionTrip(state, { type: 'alarm' });
    expect(state).toBe(afterAck);
    expect(state.status).toBe('active');
  });

  it('stays active at the final stop until the alarm has fired', () => {
    let state: TripState = { status: 'planned', route, alarmStopIndex };
    state = transitionTrip(state, { type: 'start', startedAtMs: 0 });
    state = transitionTrip(state, {
      type: 'estimate',
      stopIndex: route.stops.length - 1,
      source: 'timetable',
      atMs: 1,
    });
    expect(state.status).toBe('active');
    state = transitionTrip(state, { type: 'alarm' });
    expect(state.status).toBe('alarming');
  });

  it('allows cancelling a planned or active trip', () => {
    let state: TripState = { status: 'idle' };
    state = transitionTrip(state, { type: 'plan', route, alarmStopIndex });
    state = transitionTrip(state, { type: 'cancel' });
    expect(state.status).toBe('cancelled');
  });

  it('throws a typed AppError on illegal transitions', () => {
    const idle: TripState = { status: 'idle' };
    expect(() => transitionTrip(idle, { type: 'start', startedAtMs: 0 })).toThrow(AppError);
    expect(() => transitionTrip(idle, { type: 'alarm' })).toThrow(AppError);
    expect(() => transitionTrip(idle, { type: 'ack' })).toThrow(AppError);
  });
});
