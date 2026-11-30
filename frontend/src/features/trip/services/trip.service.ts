import {
  planHubRoute,
  planRoute,
  type PlannedRoute,
} from '@/features/cities/services/route.service';
import type { CityPack } from '@/features/cities/types';
import type { ActiveTripPlan } from '@/features/trip/types';

/** Compute the stop index where the wake-up alarm should ring (never below index 0). */
export function computeAlarmStopIndex(route: PlannedRoute, leadStops: number): number {
  const destinationIndex = route.stops.length - 1;
  return Math.max(0, destinationIndex - Math.max(1, leadStops));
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
