const EARTH_RADIUS_KM = 6371;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/** Great-circle distance between two WGS84 points in kilometers. */
export function haversineKm(a, b) {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Estimate scheduled run + dwell seconds for one inter-station segment from distance and
 * line operating parameters (acceleration/braking overhead + cruise + station dwell).
 */
export function estimateSegmentSeconds(fromStop, toStop, engine) {
  const distanceKm = haversineKm(fromStop, toStop);
  // Real average cruise between closely spaced stops is ~58% of top line speed.
  const effectiveSpeedKmh = Math.max(25, engine.maxSpeedKmh * 0.58);
  const runSeconds = (distanceKm / effectiveSpeedKmh) * 3600;
  const accelBrakeOverheadSeconds = 22;
  const total = Math.round(runSeconds + accelBrakeOverheadSeconds + engine.dwellSeconds);
  return Math.max(60, Math.min(600, total));
}
