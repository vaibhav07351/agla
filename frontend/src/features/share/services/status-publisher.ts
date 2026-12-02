import type { NumberedStatus, StatusUpdate } from '@/features/share/types';
import { ApiError, apiErrorMeta, isTransientError } from '@/shared/api/client';
import { logger } from '@/shared/logging/logger';

/**
 * Sends a shared trip's position updates (docs/architecture.md section 6, share LLD).
 *
 * - Numbers updates (seq 1, 2, 3...) so the server can refuse old ones after a tunnel.
 * - Keeps only the NEWEST unsent update: the person waiting needs where the rider is now,
 *   not every station they passed underground.
 * - Sends at most one update per MIN_INTERVAL_MS (the server allows one per 3 s per trip).
 * - Retries transient failures with backoff, and at once when the network comes back.
 * - 409 stale_seq: a newer update already arrived, drop this one.
 * - 404: the link expired or was ended: stop for good and report it.
 */

export const MIN_INTERVAL_MS = 3_100;
export const RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 40_000, 60_000] as const;

export interface PublisherDeps {
  readonly send: (status: NumberedStatus) => Promise<void>;
  /** Called once when the server says the trip no longer exists (expired or ended). */
  readonly onGone: () => void;
  readonly now?: () => number;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
  /** Subscribes to "back online"; returns an unsubscribe function. */
  readonly subscribeOnline?: (listener: (online: boolean) => void) => () => void;
}

export interface StatusPublisher {
  /** Queue an update; it replaces any update not yet sent. */
  publish(update: StatusUpdate): void;
  /** Send what is pending, then stop (used after "arrived"). */
  finish(): void;
  /** Stop now; anything unsent is dropped. */
  stop(): void;
}

export function createStatusPublisher(deps: PublisherDeps): StatusPublisher {
  const now = deps.now ?? Date.now;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer =
    deps.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let seq = 0;
  let pending: NumberedStatus | null = null;
  let inFlight = false;
  let lastSentAtMs = Number.NEGATIVE_INFINITY;
  let failures = 0;
  let timer: unknown = null;
  let retryWaitUntilMs = 0;
  let stopped = false;
  let finishing = false;

  const unsubscribe = deps.subscribeOnline?.((online) => {
    if (online && pending && !inFlight) {
      retryWaitUntilMs = 0;
      reschedule(0);
    }
  });

  function reschedule(delayMs: number): void {
    if (timer !== null) {
      clearTimer(timer);
    }
    timer = setTimer(() => {
      timer = null;
      pump();
    }, delayMs);
  }

  function shutdown(): void {
    stopped = true;
    pending = null;
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    unsubscribe?.();
  }

  function pump(): void {
    if (stopped || inFlight) {
      return;
    }
    if (!pending) {
      if (finishing) {
        shutdown();
      }
      return;
    }
    const waitMs = Math.max(lastSentAtMs + MIN_INTERVAL_MS, retryWaitUntilMs) - now();
    if (waitMs > 0) {
      if (timer === null) {
        reschedule(waitMs);
      }
      return;
    }
    void sendPending(pending);
  }

  async function sendPending(item: NumberedStatus): Promise<void> {
    pending = null;
    inFlight = true;
    lastSentAtMs = now();
    try {
      await deps.send(item);
      failures = 0;
      retryWaitUntilMs = 0;
    } catch (error) {
      handleFailure(item, error);
    } finally {
      inFlight = false;
    }
    pump();
  }

  function handleFailure(item: NumberedStatus, error: unknown): void {
    if (error instanceof ApiError && error.status === 404) {
      logger.info('share.publisher', 'Shared trip is gone; stopping updates', apiErrorMeta(error));
      shutdown();
      deps.onGone();
      return;
    }
    if (error instanceof ApiError && error.status === 409) {
      return; // a newer update is already on the server
    }
    if (isTransientError(error)) {
      // Keep this update unless a newer one was queued while it was in flight.
      pending = pending ?? item;
      const delay = RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)]!;
      failures += 1;
      retryWaitUntilMs = now() + delay;
      logger.warn('share.publisher', 'Status update failed; will retry', {
        ...apiErrorMeta(error),
        retryInMs: delay,
      });
      return;
    }
    // A 400 means this update itself is wrong (for example a phone clock far off); retrying
    // the same body cannot help. Log it and let the next station try again.
    logger.error('share.publisher', 'Status update rejected', apiErrorMeta(error));
  }

  return {
    publish(update: StatusUpdate): void {
      if (stopped || finishing) {
        return;
      }
      seq += 1;
      pending = { ...update, seq };
      pump();
    },
    finish(): void {
      finishing = true;
      pump();
    },
    stop(): void {
      shutdown();
    },
  };
}
