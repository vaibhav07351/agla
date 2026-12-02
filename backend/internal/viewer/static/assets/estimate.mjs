// Pure trip maths for the viewer page: where the rider probably is now, when they arrive,
// and when the person waiting should leave. No DOM, no network: tested with `node --test`
// (backend/internal/viewer/estimate.test.mjs).

/** An update older than this is shown as "estimated", however confident it was. */
export const LIVE_FOR_MS = 90_000;
/** Below this confidence an update counts as an estimate (timetable, not GPS or sensors). */
export const LIVE_CONFIDENCE = 80;

/**
 * @typedef {{ seq: number, stationIndex: number, state: 'riding' | 'alarm' | 'arrived',
 *             confidence: number, at: string }} Status
 * @typedef {{ route: string[], elapsedSeconds: number[] | null, alarmAt: number,
 *             status: Status | null, startedAt: string, expiresAt: string }} TripView
 * @typedef {{ kind: 'waiting' | 'live' | 'estimated' | 'arrived', stopIndex: number,
 *             confirmedIndex: number | null, confirmedAtMs: number | null,
 *             arriveAtMs: number | null, late: boolean }} Estimate
 */

/**
 * Where the rider is now. Starts from the last confirmed stop (or the first stop at the trip's
 * start) and moves forward along the timetable. Never moves backwards, never claims the last
 * stop: only the rider's phone can say "arrived".
 * @param {TripView} view
 * @param {number} nowMs
 * @returns {Estimate}
 */
export function estimatePosition(view, nowMs) {
  const last = view.route.length - 1;
  const status = view.status;
  if (status && status.state === 'arrived') {
    const atMs = Date.parse(status.at);
    return {
      kind: 'arrived',
      stopIndex: last,
      confirmedIndex: last,
      confirmedAtMs: atMs,
      arriveAtMs: atMs,
      late: false,
    };
  }

  const baseIndex = status ? clamp(status.stationIndex, 0, last) : 0;
  const baseMs = Date.parse(status ? status.at : view.startedAt);
  const elapsed = view.elapsedSeconds;
  let stopIndex = baseIndex;
  let arriveAtMs = null;
  let late = false;

  if (elapsed && elapsed.length === view.route.length && Number.isFinite(baseMs)) {
    const sinceBaseS = Math.max(0, (nowMs - baseMs) / 1000);
    const timetableNow = elapsed[baseIndex] + sinceBaseS;
    while (stopIndex < last - 1 && elapsed[stopIndex + 1] <= timetableNow) {
      stopIndex += 1;
    }
    arriveAtMs = baseMs + (elapsed[last] - elapsed[baseIndex]) * 1000;
    late = nowMs > arriveAtMs;
  }

  let kind = 'waiting';
  if (status) {
    const fresh = nowMs - baseMs < LIVE_FOR_MS && status.confidence >= LIVE_CONFIDENCE;
    kind = fresh && stopIndex === baseIndex ? 'live' : 'estimated';
  }
  return {
    kind,
    stopIndex,
    confirmedIndex: status ? baseIndex : null,
    confirmedAtMs: status ? baseMs : null,
    arriveAtMs,
    late,
  };
}

/**
 * When to leave home so the person waiting reaches the station as the rider arrives.
 * @param {number | null} arriveAtMs
 * @param {number} minutesToStation whole minutes, 0 to 180
 * @param {number} nowMs
 * @returns {{ leaveAtMs: number, now: boolean } | null} now: the time has already passed
 */
export function leaveHomeAt(arriveAtMs, minutesToStation, nowMs) {
  if (arriveAtMs === null || !Number.isFinite(minutesToStation)) {
    return null;
  }
  const minutes = clamp(Math.round(minutesToStation), 0, 180);
  const leaveAtMs = arriveAtMs - minutes * 60_000;
  return { leaveAtMs, now: leaveAtMs <= nowMs };
}

/**
 * Whole minutes from now until atMs, never negative.
 * @param {number} atMs
 * @param {number} nowMs
 */
export function minutesUntil(atMs, nowMs) {
  return Math.max(0, Math.round((atMs - nowMs) / 60_000));
}

/**
 * Checks a /v1/view answer has the shape the page relies on. The API is ours, but the page
 * must never render from an unexpected shape.
 * @param {unknown} data
 * @returns {data is TripView}
 */
export function isTripView(data) {
  if (!data || typeof data !== 'object') return false;
  const v = /** @type {Record<string, unknown>} */ (data);
  const route = v.route;
  if (!Array.isArray(route) || route.length < 2 || !route.every((s) => typeof s === 'string')) {
    return false;
  }
  const elapsed = v.elapsedSeconds;
  if (
    elapsed !== null &&
    !(
      Array.isArray(elapsed) &&
      elapsed.length === route.length &&
      elapsed.every((n) => Number.isFinite(n))
    )
  ) {
    return false;
  }
  if (!isIndex(v.alarmAt, route.length)) return false;
  if (typeof v.startedAt !== 'string' || typeof v.expiresAt !== 'string') return false;
  const s = v.status;
  if (s === null) return true;
  if (!s || typeof s !== 'object') return false;
  const st = /** @type {Record<string, unknown>} */ (s);
  return (
    isIndex(st.stationIndex, route.length) &&
    (st.state === 'riding' || st.state === 'alarm' || st.state === 'arrived') &&
    typeof st.confidence === 'number' &&
    typeof st.at === 'string' &&
    typeof st.seq === 'number'
  );
}

function isIndex(n, length) {
  return Number.isInteger(n) && n >= 0 && n < length;
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}
