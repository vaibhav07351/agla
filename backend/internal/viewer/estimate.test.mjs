// Run with: node --test internal/viewer/ (from backend/). No dependencies.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  estimatePosition,
  isTripView,
  leaveHomeAt,
  minutesUntil,
} from './static/assets/estimate.mjs';

// Riya: 14 stops, Kashmere Gate 9:02 to Hauz Khas, 2 minutes a stop (26 minutes), alarm at 12.
const START = Date.parse('2026-12-01T03:32:00Z'); // 9:02 IST
const MIN = 60_000;
const route = Array.from({ length: 14 }, (_, i) => `dmrc-yellow:s${i}`);
const elapsedSeconds = route.map((_, i) => i * 120);
const base = {
  route,
  elapsedSeconds,
  alarmAt: 12,
  status: null,
  startedAt: new Date(START).toISOString(),
  expiresAt: new Date(START + 60 * MIN).toISOString(),
};
const at = (ms) => new Date(ms).toISOString();

test('before the first update: estimated from the start, arrival at 9:28', () => {
  const e = estimatePosition(base, START + 5 * MIN);
  assert.equal(e.kind, 'waiting');
  assert.equal(e.stopIndex, 2);
  assert.equal(e.confirmedIndex, null);
  assert.equal(e.arriveAtMs, START + 26 * MIN);
});

test('a fresh confident update is live and pins the stop', () => {
  const view = {
    ...base,
    status: { seq: 3, stationIndex: 4, state: 'riding', confidence: 90, at: at(START + 10 * MIN) },
  };
  const e = estimatePosition(view, START + 10 * MIN + 30_000);
  assert.equal(e.kind, 'live');
  assert.equal(e.stopIndex, 4);
  assert.equal(e.confirmedAtMs, START + 10 * MIN);
});

test('underground: moves on along the timetable from the last confirmed stop', () => {
  // Confirmed Rajiv Chowk (4) at 9:12; at 9:17 the timetable says 2.5 stops later.
  const view = {
    ...base,
    status: { seq: 3, stationIndex: 4, state: 'riding', confidence: 90, at: at(START + 10 * MIN) },
  };
  const e = estimatePosition(view, START + 15 * MIN);
  assert.equal(e.kind, 'estimated');
  assert.equal(e.stopIndex, 6);
  assert.equal(e.confirmedIndex, 4);
  // A late train shifts arrival: 9:12 + (26 - 8) minutes = 9:30.
  assert.equal(e.arriveAtMs, START + 28 * MIN);
});

test('a timetable-only update is never shown as live', () => {
  const view = {
    ...base,
    status: { seq: 2, stationIndex: 1, state: 'riding', confidence: 50, at: at(START + 2 * MIN) },
  };
  assert.equal(estimatePosition(view, START + 2 * MIN).kind, 'estimated');
});

test('never claims the last stop without the phone saying so, and flags lateness', () => {
  const e = estimatePosition(base, START + 90 * MIN);
  assert.equal(e.stopIndex, 12);
  assert.equal(e.late, true);
});

test('arrived comes only from the phone', () => {
  const view = {
    ...base,
    status: { seq: 9, stationIndex: 13, state: 'arrived', confidence: 90, at: at(START + 27 * MIN) },
  };
  const e = estimatePosition(view, START + 30 * MIN);
  assert.equal(e.kind, 'arrived');
  assert.equal(e.stopIndex, 13);
  assert.equal(e.arriveAtMs, START + 27 * MIN);
});

test('without timetable seconds (older pack) it shows the confirmed stop only', () => {
  const view = {
    ...base,
    elapsedSeconds: null,
    status: { seq: 2, stationIndex: 3, state: 'riding', confidence: 90, at: at(START + 6 * MIN) },
  };
  const e = estimatePosition(view, START + 20 * MIN);
  assert.equal(e.stopIndex, 3);
  assert.equal(e.arriveAtMs, null);
});

test('leave home: 10 minutes to the station for a 9:28 arrival is 9:18', () => {
  const arrive = START + 26 * MIN;
  assert.deepEqual(leaveHomeAt(arrive, 10, START), { leaveAtMs: START + 16 * MIN, now: false });
  assert.equal(leaveHomeAt(arrive, 10, START + 20 * MIN).now, true);
  assert.equal(leaveHomeAt(null, 10, START), null);
  assert.equal(leaveHomeAt(arrive, 999, START).leaveAtMs, arrive - 180 * MIN);
});

test('minutesUntil rounds and never goes negative', () => {
  assert.equal(minutesUntil(START + 14 * MIN + 20_000, START), 14);
  assert.equal(minutesUntil(START - MIN, START), 0);
});

test('isTripView accepts the API shape and rejects anything else', () => {
  const good = {
    ...base,
    packVersion: 'p',
    displayName: null,
    status: { seq: 1, stationIndex: 0, state: 'riding', confidence: 50, at: at(START) },
  };
  assert.equal(isTripView(good), true);
  assert.equal(isTripView({ ...good, status: null }), true);
  assert.equal(isTripView({ ...good, elapsedSeconds: null }), true);
  assert.equal(isTripView(null), false);
  assert.equal(isTripView({ ...good, route: ['only-one'] }), false);
  assert.equal(isTripView({ ...good, alarmAt: 99 }), false);
  assert.equal(isTripView({ ...good, elapsedSeconds: [1, 2] }), false);
  assert.equal(
    isTripView({ ...good, status: { ...good.status, state: '<img src=x onerror=alert(1)>' } }),
    false,
  );
  assert.equal(isTripView({ ...good, status: { ...good.status, stationIndex: 14 } }), false);
});
