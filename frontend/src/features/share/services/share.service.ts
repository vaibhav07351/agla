import {
  createSharedTrip,
  endSharedTrip,
  putStatus,
} from '@/features/share/repositories/share.repository';
import { openShareSheet, type ShareSheetResult } from '@/features/share/share-sheet.adapter';
import {
  createStatusPublisher,
  type StatusPublisher,
} from '@/features/share/services/status-publisher';
import type { SharedTrip, StatusUpdate } from '@/features/share/types';
import type { ActiveTripPlan, TripState } from '@/features/trip/types';
import { ApiError, apiErrorMeta, isTransientError } from '@/shared/api/client';
import { deleteTripToken, saveTripToken } from '@/shared/api/tokens';
import type { StringKey } from '@/shared/i18n/strings.en';
import { logger } from '@/shared/logging/logger';
import { getInstallId } from '@/shared/storage/install-id';
import { readPreference, writePreference } from '@/shared/storage/preferences';
import {
  startConnectivity,
  stopConnectivity,
  subscribeConnectivity,
} from '@/shared/sync/connectivity';

/** Confidence sent with each source (docs/architecture.md section 6, share LLD). */
const CONFIDENCE_GPS = 90;
const CONFIDENCE_TIMETABLE = 50;
const NOTICE_KEY = 'share.noticeSeen';
const END_RETRY_DELAYS_MS = [2_000, 5_000, 15_000] as const;

export { openShareSheet, type ShareSheetResult };

/** A live shared trip. Holds the write token privately; callers never see it. */
export interface ShareSession {
  readonly trip: SharedTrip;
  publish(update: StatusUpdate): void;
  /** Send the final update ("arrived"), then stop. The link stays readable 15 more minutes. */
  finish(): void;
  /** End sharing now (rider cancelled): the link stops working at once. */
  end(): Promise<void>;
  /** Stop sending without ending the link (the screen went away). */
  dispose(): void;
}

export class ShareStartError extends Error {
  readonly key: StringKey;

  constructor(key: StringKey, cause: string) {
    super(cause);
    this.name = 'ShareStartError';
    this.key = key;
  }
}

/** The position update the person waiting should see for this trip state, if any. */
export function statusFromTrip(state: TripState, nowMs: number): StatusUpdate | null {
  switch (state.status) {
    case 'active':
    case 'alarming':
      return {
        stationIndex: state.currentStopIndex,
        state: state.status === 'alarming' ? 'alarm' : 'riding',
        confidence: state.estimateSource === 'gps' ? CONFIDENCE_GPS : CONFIDENCE_TIMETABLE,
        atMs: nowMs,
      };
    case 'arrived':
      return {
        stationIndex: state.plan.route.stops.length - 1,
        state: 'arrived',
        confidence: CONFIDENCE_GPS,
        atMs: nowMs,
      };
    default:
      return null;
  }
}

/** What a live share should do after the trip state changed. */
export type ShareStep =
  | { readonly type: 'none' }
  /** The trip is over or was replaced: end the link. */
  | { readonly type: 'end' }
  /** Send this update; `finish` stops sharing after it (arrival). */
  | {
      readonly type: 'publish';
      readonly update: StatusUpdate;
      readonly key: string;
      readonly finish: boolean;
    };

/**
 * Decides the next step for a live share. `lastKey` identifies the update sent last, so an
 * unchanged position (the trip state updates every second) sends nothing.
 */
export function nextShareStep(state: TripState, lastKey: string | null, nowMs: number): ShareStep {
  if (state.status === 'idle' || state.status === 'planned' || state.status === 'cancelled') {
    return { type: 'end' };
  }
  const update = statusFromTrip(state, nowMs);
  if (!update) {
    return { type: 'none' };
  }
  const key = `${update.state}:${update.stationIndex}`;
  if (key === lastKey) {
    return { type: 'none' };
  }
  return { type: 'publish', update, key, finish: update.state === 'arrived' };
}

/** Whether the rider has already seen the one-time privacy notice. */
export async function hasSeenShareNotice(): Promise<boolean> {
  return (await readPreference(NOTICE_KEY)) === '1';
}

export async function markShareNoticeSeen(): Promise<void> {
  await writePreference(NOTICE_KEY, '1');
}

/**
 * Creates the shared trip on the server and returns a session that publishes updates.
 * Throws ShareStartError with an i18n key the screen can show.
 */
export async function startSharing(
  plan: ActiveTripPlan,
  packVersion: string,
  onGone: () => void,
): Promise<ShareSession> {
  let created;
  try {
    created = await createSharedTrip(
      {
        packVersion,
        route: plan.route.stops.map((s) => s.stationId),
        alarmAt: plan.alarmStopIndex,
      },
      await getInstallId(),
    );
  } catch (error) {
    logger.warn('share.service', 'Could not start sharing', apiErrorMeta(error));
    throw new ShareStartError(startErrorKey(error), 'create failed');
  }

  const { writeToken, ...trip } = created;
  try {
    await saveTripToken(trip.tripId, writeToken);
  } catch (error) {
    // The token still works from memory for this trip; only a restart would lose it.
    logger.warn('share.service', 'Could not store the trip token', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
  }

  startConnectivity();
  const publisher: StatusPublisher = createStatusPublisher({
    send: (status) => putStatus(trip.tripId, writeToken, status),
    onGone: () => {
      void forgetToken(trip.tripId);
      stopConnectivity();
      onGone();
    },
    subscribeOnline: subscribeConnectivity,
  });

  let closed = false;
  const close = (): void => {
    if (!closed) {
      closed = true;
      publisher.stop();
      stopConnectivity();
    }
  };

  return {
    trip,
    publish: (update) => publisher.publish(update),
    finish: () => {
      publisher.finish();
      // The server already holds the token's hash until it purges the trip; the phone no
      // longer needs its copy once the last update is queued.
      void forgetToken(trip.tripId);
    },
    end: async () => {
      close();
      await endWithRetry(trip.tripId, writeToken);
      await forgetToken(trip.tripId);
    },
    dispose: close,
  };
}

function startErrorKey(error: unknown): StringKey {
  if (error instanceof ApiError && error.code === 'pack_outdated') {
    return 'share.errorOutdated';
  }
  if (error instanceof ApiError && error.status === 429) {
    return 'share.errorBusy';
  }
  return isTransientError(error) ? 'share.errorOffline' : 'share.errorGeneric';
}

/**
 * DELETE with a few retries. If it never gets through, the link still expires on its own
 * (trip duration + 30 min, at most 3 h), so a failure is logged, not shown.
 */
async function endWithRetry(tripId: string, writeToken: string): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await endSharedTrip(tripId, writeToken);
      return;
    } catch (error) {
      const gone = error instanceof ApiError && error.status === 404;
      const delay = END_RETRY_DELAYS_MS[attempt];
      if (gone || !isTransientError(error) || delay === undefined) {
        if (!gone) {
          logger.warn('share.service', 'Could not end sharing; the link will expire', {
            ...apiErrorMeta(error),
          });
        }
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

async function forgetToken(tripId: string): Promise<void> {
  try {
    await deleteTripToken(tripId);
  } catch (error) {
    logger.warn('share.service', 'Could not delete the trip token', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
  }
}
