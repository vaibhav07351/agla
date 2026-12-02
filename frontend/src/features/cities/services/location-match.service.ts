import type { CityIndex, CityPack, PlannedRoute } from '@/features/cities/types';

const EARTH_RADIUS_METERS = 6_371_000;
const MAX_BOARDING_ACCURACY_METERS = 300;
const MAX_ROUTE_ACCURACY_METERS = 200;
const ROUTE_SNAP_RADIUS_METERS = 400;

export interface GeoFix {
  readonly lat: number;
  readonly lon: number;
  readonly accuracyMeters: number;
}

export interface NearestStationMatch {
  readonly stationId: string;
  readonly hubStationIds: readonly string[];
  readonly distanceMeters: number;
}

export interface RouteGpsMatch {
  readonly stopIndex: number;
  readonly stationId: string;
  readonly distanceMeters: number;
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance in meters between two WGS84 coordinates. */
export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat + Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Find the closest rail station within `maxDistanceMeters` (default 1.5 km) for automatic
 * boarding ("From") selection. Ignores coarse/unusable fixes (`accuracyMeters > 300`).
 */
export function findNearestStation(
  index: CityIndex,
  fix: GeoFix,
  maxDistanceMeters = 1_500,
): NearestStationMatch | null {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) {
    return null;
  }
  if (!Number.isFinite(fix.accuracyMeters) || fix.accuracyMeters > MAX_BOARDING_ACCURACY_METERS) {
    return null;
  }

  let bestId: string | null = null;
  let bestDist = maxDistanceMeters;

  for (const [stationId, station] of Object.entries(index.pack.stations)) {
    const d = haversineMeters(fix.lat, fix.lon, station.lat, station.lon);
    if (d <= bestDist) {
      bestDist = d;
      bestId = stationId;
    }
  }

  if (!bestId) {
    return null;
  }

  return {
    stationId: bestId,
    hubStationIds: index.hubByStation.get(bestId) ?? [bestId],
    distanceMeters: Math.round(bestDist),
  };
}

/**
 * Match a GPS fix monotonically forward along `route.stops` (`index >= currentStopIndex`).
 * Rejects noisy fixes (`accuracyMeters > 200`) and fixes farther than 400 m from every
 * remaining stop on the planned route.
 */
export function matchRouteStopByGps(
  pack: CityPack,
  route: PlannedRoute,
  currentStopIndex: number,
  fix: GeoFix,
  snapRadiusMeters = ROUTE_SNAP_RADIUS_METERS,
): RouteGpsMatch | null {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) {
    return null;
  }
  if (!Number.isFinite(fix.accuracyMeters) || fix.accuracyMeters > MAX_ROUTE_ACCURACY_METERS) {
    return null;
  }

  const start = Math.max(0, Math.min(currentStopIndex, route.stops.length - 1));
  let bestIndex: number | null = null;
  let bestStationId: string | null = null;
  let bestDist = snapRadiusMeters;

  for (let i = start; i < route.stops.length; i += 1) {
    const stop = route.stops[i]!;
    const station = pack.stations[stop.stationId];
    if (!station) continue;
    const d = haversineMeters(fix.lat, fix.lon, station.lat, station.lon);
    // Strict `<` keeps the earlier matching stop in case of an identical-coordinate transfer hub.
    if (d < bestDist) {
      bestDist = d;
      bestIndex = i;
      bestStationId = stop.stationId;
    }
  }

  if (bestIndex === null || !bestStationId) {
    return null;
  }

  return {
    stopIndex: bestIndex,
    stationId: bestStationId,
    distanceMeters: Math.round(bestDist),
  };
}
