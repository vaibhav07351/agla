import {
  planHubRoute,
  planRoute,
  type PlannedRoute,
} from '@/features/cities/services/route.service';
import type { CityPack } from '@/features/cities/types';
import type { ActiveTripPlan, TripState } from '@/features/trip/types';
import { AppError } from '@/shared/errors/app-error';
import type { StringKey } from '@/shared/i18n/strings.en';

/** What the map and selectors need to know about the trip, whatever state it is in. */
export interface TripMapView {
  readonly route: PlannedRoute | null;
  readonly alarmStationId: string | null;
  readonly currentStationId: string | null;
  /** A trip is running: origin and destination cannot change until it ends or is cancelled. */
  readonly locked: boolean;
}

/** Derive the map's view of a trip (route, alarm and current station, lock) from its state. */
export function tripMapView(state: TripState): TripMapView {
  switch (state.status) {
    case 'planned':
      return {
        route: state.route,
        alarmStationId: state.route.stops[state.alarmStopIndex]?.stationId ?? null,
        currentStationId: null,
        locked: false,
      };
    case 'active':
    case 'alarming':
      return {
        route: state.plan.route,
        alarmStationId: state.plan.alarmStationId,
        currentStationId: state.plan.route.stops[state.currentStopIndex]?.stationId ?? null,
        locked: true,
      };
    case 'arrived':
      return {
        route: state.plan.route,
        alarmStationId: null,
        currentStationId: null,
        locked: false,
      };
    case 'idle':
    case 'cancelled':
      return { route: null, alarmStationId: null, currentStationId: null, locked: false };
  }
}

/** True when a GPS match has reached the alarm stop and the rider has not been woken yet. */
export function shouldRingFromGps(state: TripState, matchedStopIndex: number): boolean {
  return (
    state.status === 'active' && !state.alarmFired && matchedStopIndex >= state.plan.alarmStopIndex
  );
}

/** Map a route planning failure to the i18n key the screen shows (never raw English text). */
export function routeErrorKey(error: unknown): StringKey {
  if (error instanceof AppError) {
    if (error.code === 'ROUTE_NOT_FOUND') return 'trip.error.noRoute';
    if (error.code === 'SAME_STATION') return 'trip.error.sameStation';
    if (error.code === 'STATION_NOT_FOUND') return 'trip.error.invalidStation';
  }
  return 'common.error';
}

/** A stop reached by walking an interchange (not by train) changes line from the previous stop. */
function isWalkArrival(route: PlannedRoute, index: number): boolean {
  return index > 0 && route.stops[index]!.lineId !== route.stops[index - 1]!.lineId;
}

/**
 * Compute the stop index where the wake-up alarm should ring (never below index 0).
 * `route.stops` includes both sides of every interchange, so counting stops naively puts the
 * alarm on the alighting platform when a route ends with a walk (e.g. Yellow New Delhi ->
 * Airport New Delhi). We count back `leadStops` train rides from the last train arrival.
 */
export function computeAlarmStopIndex(route: PlannedRoute, leadStops: number): number {
  let index = route.stops.length - 1;
  while (index > 0 && isWalkArrival(route, index)) {
    index -= 1;
  }
  let ridesBack = 0;
  const wanted = Math.max(1, leadStops);
  while (index > 0 && ridesBack < wanted) {
    if (!isWalkArrival(route, index)) {
      ridesBack += 1;
    }
    index -= 1;
  }
  return Math.max(0, index);
}

/** Plan a route and resolve its alarm stop index for the rider's lead-stop preference. */
export function buildPlannedTrip(
  pack: CityPack,
  originIds: readonly string[],
  destinationIds: readonly string[],
  leadStops = 1,
): { readonly route: PlannedRoute; readonly alarmStopIndex: number } {
  const route =
    originIds.length === 1 && destinationIds.length === 1
      ? planRoute(pack, originIds[0]!, destinationIds[0]!)
      : planHubRoute(pack, originIds, destinationIds);
  return {
    route,
    alarmStopIndex: computeAlarmStopIndex(route, leadStops),
  };
}

/** Estimate the current stop index purely from scheduled timetable offsets (Step 1b backup). */
export function estimateStopIndexByTime(plan: ActiveTripPlan, nowMs: number): number {
  const elapsedSeconds = Math.max(0, (nowMs - plan.startedAtMs) / 1000);
  let index = 0;
  for (let i = 0; i < plan.route.stops.length; i += 1) {
    if (plan.route.stops[i]!.elapsedSeconds <= elapsedSeconds) {
      index = i;
    } else {
      break;
    }
  }
  return index;
}
