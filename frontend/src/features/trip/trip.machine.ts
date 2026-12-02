import type { ActiveTripPlan, TripEvent, TripState } from '@/features/trip/types';
import { AppError } from '@/shared/errors/app-error';

function buildActivePlan(
  route: Extract<TripState, { status: 'planned' }>['route'],
  alarmStopIndex: number,
  startedAtMs: number,
): ActiveTripPlan {
  const safeAlarmIndex = Math.max(0, Math.min(alarmStopIndex, route.stops.length - 1));
  const alarmStop = route.stops[safeAlarmIndex]!;
  const finalStop = route.stops[route.stops.length - 1]!;

  return {
    route,
    alarmStopIndex: safeAlarmIndex,
    alarmStationId: alarmStop.stationId,
    startedAtMs,
    alarmAtMs: startedAtMs + alarmStop.elapsedSeconds * 1000,
    arriveAtMs: startedAtMs + finalStop.elapsedSeconds * 1000,
  };
}

function invalidTransition(state: TripState, event: TripEvent): never {
  throw new AppError(
    'INVALID_TRIP_TRANSITION',
    `Cannot apply ${event.type} while trip is ${state.status}`,
  );
}

/**
 * Pure trip lifecycle state machine
 * (`idle -> planned -> active -> alarming -> active (acknowledged) -> arrived | cancelled`).
 * Every invalid transition throws a typed `AppError`.
 */
export function transitionTrip(state: TripState, event: TripEvent): TripState {
  switch (event.type) {
    case 'plan': {
      if (
        state.status === 'idle' ||
        state.status === 'planned' ||
        state.status === 'arrived' ||
        state.status === 'cancelled'
      ) {
        return {
          status: 'planned',
          route: event.route,
          alarmStopIndex: event.alarmStopIndex,
        };
      }
      return invalidTransition(state, event);
    }

    case 'start': {
      if (state.status !== 'planned') {
        return invalidTransition(state, event);
      }
      return {
        status: 'active',
        plan: buildActivePlan(state.route, state.alarmStopIndex, event.startedAtMs),
        currentStopIndex: 0,
        estimateSource: 'timetable',
        lastGpsAtMs: null,
        alarmFired: false,
      };
    }

    case 'estimate': {
      if (state.status !== 'active') {
        return invalidTransition(state, event);
      }
      const lastIndex = state.plan.route.stops.length - 1;
      const clamped = Math.max(0, Math.min(event.stopIndex, lastIndex));
      const currentStopIndex = Math.max(state.currentStopIndex, clamped);
      // Reaching the final stop after the rider was woken ends the trip. Before the alarm
      // has fired we stay active so the alarm still rings (late is better than never).
      if (state.alarmFired && currentStopIndex >= lastIndex) {
        return { status: 'arrived', plan: state.plan };
      }
      return {
        status: 'active',
        plan: state.plan,
        currentStopIndex,
        estimateSource: event.source,
        lastGpsAtMs: event.source === 'gps' ? event.atMs : state.lastGpsAtMs,
        alarmFired: state.alarmFired,
      };
    }

    case 'alarm': {
      if (state.status !== 'active') {
        return invalidTransition(state, event);
      }
      if (state.alarmFired) {
        // Already woken once (GPS and timetable can both trigger); never ring twice.
        return state;
      }
      return {
        status: 'alarming',
        plan: state.plan,
        currentStopIndex: Math.max(state.currentStopIndex, state.plan.alarmStopIndex),
        estimateSource: state.estimateSource,
        lastGpsAtMs: state.lastGpsAtMs,
      };
    }

    case 'ack': {
      if (state.status !== 'alarming') {
        return invalidTransition(state, event);
      }
      // The rider is awake but not there yet (the alarm rings one stop early): keep tracking
      // so the sheet shows progress and the trip ends on arrival, not at the alarm stop.
      return {
        status: 'active',
        plan: state.plan,
        currentStopIndex: state.currentStopIndex,
        estimateSource: state.estimateSource,
        lastGpsAtMs: state.lastGpsAtMs,
        alarmFired: true,
      };
    }

    case 'arrive': {
      if (state.status !== 'active' && state.status !== 'alarming') {
        return invalidTransition(state, event);
      }
      return {
        status: 'arrived',
        plan: state.plan,
      };
    }

    case 'cancel': {
      if (state.status === 'idle') {
        return invalidTransition(state, event);
      }
      return { status: 'cancelled' };
    }
  }
}
