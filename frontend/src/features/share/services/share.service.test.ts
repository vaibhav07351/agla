import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { PlannedRoute } from '@/features/cities/types';
import * as repo from '@/features/share/repositories/share.repository';
import {
  ShareStartError,
  hasSeenShareNotice,
  markShareNoticeSeen,
  nextShareStep,
  startSharing,
  statusFromTrip,
} from '@/features/share/services/share.service';
import type { ActiveTripPlan, TripState } from '@/features/trip/types';
import { ApiError, NetworkError } from '@/shared/api/client';
import * as tokens from '@/shared/api/tokens';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@/shared/config/env', () => ({ getApiBaseUrl: () => 'https://api.test' }));
jest.mock('@/shared/sync/connectivity', () => ({
  startConnectivity: jest.fn(),
  stopConnectivity: jest.fn(),
  subscribeConnectivity: jest.fn(() => () => undefined),
}));
jest.mock('@/shared/api/tokens', () => ({
  saveTripToken: jest.fn(async () => undefined),
  deleteTripToken: jest.fn(async () => undefined),
}));
jest.mock('@/features/share/share-sheet.adapter', () => ({
  openShareSheet: jest.fn(async () => 'shown'),
}));
jest.mock('@/features/share/repositories/share.repository', () => ({
  createSharedTrip: jest.fn(),
  putStatus: jest.fn(async () => undefined),
  endSharedTrip: jest.fn(async () => undefined),
}));

const createSharedTrip = repo.createSharedTrip as jest.MockedFunction<typeof repo.createSharedTrip>;
const putStatus = repo.putStatus as jest.MockedFunction<typeof repo.putStatus>;
const endSharedTrip = repo.endSharedTrip as jest.MockedFunction<typeof repo.endSharedTrip>;

// Riya: Kashmere Gate to Hauz Khas, 14 stops, alarm at Green Park (12).
const stationIds = Array.from({ length: 14 }, (_, i) => `dmrc-yellow:s${i}`);
const route: PlannedRoute = {
  originStationId: stationIds[0]!,
  destinationStationId: stationIds[13]!,
  stops: stationIds.map((stationId, i) => ({
    stationId,
    lineId: 'dmrc-yellow',
    elapsedSeconds: i * 120,
  })),
  stopCount: 13,
  totalSeconds: 13 * 120,
  transfers: [],
  hasSeparateTicketTransfer: false,
};
const plan: ActiveTripPlan = {
  route,
  alarmStopIndex: 12,
  alarmStationId: stationIds[12]!,
  startedAtMs: 0,
  alarmAtMs: 24 * 60_000,
  arriveAtMs: 26 * 60_000,
};
const NOW = 1_800_000_000_000;

function riding(stopIndex: number, source: 'gps' | 'timetable' = 'gps'): TripState {
  return {
    status: 'active',
    plan,
    currentStopIndex: stopIndex,
    estimateSource: source,
    lastGpsAtMs: null,
    alarmFired: false,
  };
}

const created = {
  tripId: '3f1c2a4e-9b7d-4c1e-8a2f-6d5e4c3b2a10',
  writeToken: 'W'.repeat(43),
  viewUrl: `https://agla.example/t/${'V'.repeat(43)}`,
  expiresAtMs: NOW + 3_600_000,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('statusFromTrip', () => {
  it('maps the trip to what the person waiting sees', () => {
    expect(statusFromTrip(riding(4), NOW)).toEqual({
      stationIndex: 4,
      state: 'riding',
      confidence: 90,
      atMs: NOW,
    });
    expect(statusFromTrip(riding(4, 'timetable'), NOW)?.confidence).toBe(50);
    const alarming: TripState = {
      status: 'alarming',
      plan,
      currentStopIndex: 12,
      estimateSource: 'gps',
      lastGpsAtMs: null,
    };
    expect(statusFromTrip(alarming, NOW)?.state).toBe('alarm');
    expect(statusFromTrip({ status: 'arrived', plan }, NOW)).toMatchObject({
      stationIndex: 13,
      state: 'arrived',
    });
    expect(statusFromTrip({ status: 'idle' }, NOW)).toBeNull();
  });
});

describe('nextShareStep', () => {
  it('publishes a new station once, then stays quiet until it changes', () => {
    const first = nextShareStep(riding(4), null, NOW);
    expect(first).toMatchObject({ type: 'publish', key: 'riding:4', finish: false });
    expect(nextShareStep(riding(4), 'riding:4', NOW + 1000)).toEqual({ type: 'none' });
    expect(nextShareStep(riding(5), 'riding:4', NOW)).toMatchObject({ key: 'riding:5' });
  });

  it('finishes on arrival and ends the link when the trip is cancelled or cleared', () => {
    expect(nextShareStep({ status: 'arrived', plan }, 'riding:12', NOW)).toMatchObject({
      type: 'publish',
      finish: true,
    });
    expect(nextShareStep({ status: 'cancelled' }, 'riding:4', NOW)).toEqual({ type: 'end' });
    expect(nextShareStep({ status: 'idle' }, null, NOW)).toEqual({ type: 'end' });
  });
});

describe('startSharing', () => {
  it('creates the trip with the route, stores the token and publishes with it', async () => {
    createSharedTrip.mockResolvedValue(created);
    const session = await startSharing(plan, 'delhi-ncr-1', jest.fn());

    expect(createSharedTrip).toHaveBeenCalledWith(
      { packVersion: 'delhi-ncr-1', route: stationIds, alarmAt: 12 },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(tokens.saveTripToken).toHaveBeenCalledWith(created.tripId, created.writeToken);
    expect(session.trip).toEqual({
      tripId: created.tripId,
      viewUrl: created.viewUrl,
      expiresAtMs: created.expiresAtMs,
    });
    expect(JSON.stringify(session.trip)).not.toContain(created.writeToken);

    session.publish({ stationIndex: 0, state: 'riding', confidence: 90, atMs: NOW });
    await Promise.resolve();
    expect(putStatus).toHaveBeenCalledWith(
      created.tripId,
      created.writeToken,
      expect.objectContaining({ seq: 1, stationIndex: 0 }),
    );
    session.dispose();
  });

  it('turns failures into messages the rider can act on', async () => {
    const cases: [unknown, string][] = [
      [new NetworkError('offline'), 'share.errorOffline'],
      [new ApiError(422, 'pack_outdated', 'x'), 'share.errorOutdated'],
      [new ApiError(429, 'rate_limited', 'x'), 'share.errorBusy'],
      [new ApiError(400, 'bad_request', 'x'), 'share.errorGeneric'],
    ];
    for (const [error, key] of cases) {
      createSharedTrip.mockRejectedValueOnce(error);
      const failure = startSharing(plan, 'delhi-ncr-1', jest.fn());
      await expect(failure).rejects.toBeInstanceOf(ShareStartError);
      await expect(failure).rejects.toMatchObject({ key });
    }
    expect(tokens.saveTripToken).not.toHaveBeenCalled();
  });

  it('ending deletes the link on the server and forgets the token', async () => {
    createSharedTrip.mockResolvedValue(created);
    const session = await startSharing(plan, 'delhi-ncr-1', jest.fn());
    await session.end();
    expect(endSharedTrip).toHaveBeenCalledWith(created.tripId, created.writeToken);
    expect(tokens.deleteTripToken).toHaveBeenCalledWith(created.tripId);
  });

  it('ending a link the server already dropped is quiet', async () => {
    createSharedTrip.mockResolvedValue(created);
    endSharedTrip.mockRejectedValueOnce(new ApiError(404, 'not_found', 'gone'));
    const session = await startSharing(plan, 'delhi-ncr-1', jest.fn());
    await expect(session.end()).resolves.toBeUndefined();
    expect(endSharedTrip).toHaveBeenCalledTimes(1);
  });
});

describe('privacy notice', () => {
  it('is remembered once seen', async () => {
    expect(await hasSeenShareNotice()).toBe(false);
    await markShareNoticeSeen();
    expect(await hasSeenShareNotice()).toBe(true);
  });
});
