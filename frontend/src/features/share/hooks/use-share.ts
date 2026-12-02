import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ShareStartError,
  hasSeenShareNotice,
  markShareNoticeSeen,
  nextShareStep,
  openShareSheet,
  startSharing,
  type ShareSession,
} from '@/features/share/services/share.service';
import type { ShareState } from '@/features/share/types';
import type { TripState } from '@/features/trip/types';
import { isSharingEnabled } from '@/shared/config/env';
import { useT } from '@/shared/i18n/LanguageProvider';
import { logger } from '@/shared/logging/logger';
import { confirmAction } from '@/shared/utils/confirm';

export interface ShareController {
  readonly state: ShareState;
  /** Sharing is possible right now: an API is configured and a trip is under way. */
  readonly available: boolean;
  readonly start: () => void;
  readonly stop: () => void;
  /** Open the share sheet again with the same link. */
  readonly resend: () => void;
}

const OFF: ShareState = { status: 'off' };

/**
 * Shares the rider's trip: creates the link on request, publishes each new station or state,
 * finishes on arrival and ends the link when the trip is cancelled. Called by HomeScreen,
 * which outlives the trip sheet (docs/architecture.md section 6, share LLD).
 */
export function useShare(trip: TripState, packVersion: string): ShareController {
  const t = useT();
  const [state, setState] = useState<ShareState>(OFF);
  const sessionRef = useRef<ShareSession | null>(null);
  const lastKeyRef = useRef<string | null>(null);
  const tripRef = useRef(trip);
  tripRef.current = trip;

  const underWay = trip.status === 'active' || trip.status === 'alarming';
  const available = isSharingEnabled() && underWay;

  const offerLink = useCallback(
    (viewUrl: string): void => {
      void openShareSheet(t('share.message', { url: viewUrl }));
    },
    [t],
  );

  // Follow the trip: publish new positions, finish on arrival, end on cancel.
  useEffect(() => {
    const step = nextShareStep(trip, lastKeyRef.current, Date.now());
    const session = sessionRef.current;
    if (step.type === 'end') {
      if (session) {
        sessionRef.current = null;
        void session.end();
      }
      lastKeyRef.current = null;
      setState(OFF);
      return;
    }
    if (step.type === 'none' || !session) {
      return;
    }
    lastKeyRef.current = step.key;
    session.publish(step.update);
    if (step.finish) {
      session.finish();
      sessionRef.current = null;
      setState({ status: 'ended', reason: 'arrived' });
    }
  }, [trip]);

  // Leaving the screen stops sending; the link then expires on its own.
  useEffect(
    () => () => {
      sessionRef.current?.dispose();
      sessionRef.current = null;
    },
    [],
  );

  const start = useCallback((): void => {
    const current = tripRef.current;
    if (current.status !== 'active' && current.status !== 'alarming') {
      return;
    }
    if (sessionRef.current || state.status === 'starting') {
      return;
    }
    const plan = current.plan;
    const run = async (): Promise<void> => {
      if (!(await hasSeenShareNotice())) {
        const ok = await confirmAction(
          t('share.noticeTitle'),
          t('share.noticeBody'),
          t('share.noticeConfirm'),
          { tone: 'primary' },
        );
        if (!ok) {
          return;
        }
        await markShareNoticeSeen();
      }
      setState({ status: 'starting' });
      const session = await startSharing(plan, packVersion, () => {
        sessionRef.current = null;
        setState({ status: 'ended', reason: 'expired' });
      });
      // The trip may have ended while the link was being made.
      const now = tripRef.current;
      if ((now.status !== 'active' && now.status !== 'alarming') || now.plan !== plan) {
        await session.end();
        return;
      }
      sessionRef.current = session;
      const step = nextShareStep(now, null, Date.now());
      if (step.type === 'publish') {
        lastKeyRef.current = step.key;
        session.publish(step.update);
      }
      setState({ status: 'on', viewUrl: session.trip.viewUrl });
      offerLink(session.trip.viewUrl);
    };
    run().catch((error: unknown) => {
      if (error instanceof ShareStartError) {
        setState({ status: 'failed', errorKey: error.key });
        return;
      }
      logger.error('share.hook', 'Unexpected error starting to share', {
        shape: error instanceof Error ? error.name : 'unknown',
      });
      setState({ status: 'failed', errorKey: 'share.errorGeneric' });
    });
  }, [offerLink, packVersion, state.status, t]);

  const stop = useCallback((): void => {
    const session = sessionRef.current;
    if (!session) {
      return;
    }
    sessionRef.current = null;
    lastKeyRef.current = null;
    setState({ status: 'ended', reason: 'stopped' });
    void session.end();
  }, []);

  const resend = useCallback((): void => {
    if (state.status === 'on') {
      offerLink(state.viewUrl);
    }
  }, [offerLink, state]);

  return { state, available, start, stop, resend };
}
