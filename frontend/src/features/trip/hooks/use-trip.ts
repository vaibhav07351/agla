import { useCallback, useEffect, useRef, useState } from 'react';

import { loadAlarmSettings } from '@/features/alarm/services/alarm-settings.service';
import {
  scheduleTimetableAlarm,
  type ScheduledAlarm,
} from '@/features/alarm/services/timetable-alarm.service';
import { DEFAULT_ALARM_SETTINGS, type AlarmSettings } from '@/features/alarm/types';
import { matchRouteStopByGps } from '@/features/cities/services/location-match.service';
import type { CityPack } from '@/features/cities/types';
import {
  getLocationPermission,
  subscribeGpsFixes,
} from '@/features/location/services/location.service';
import { buildPlannedTrip, estimateStopIndexByTime } from '@/features/trip/services/trip.service';
import { transitionTrip } from '@/features/trip/trip.machine';
import type { TripState } from '@/features/trip/types';
import { AppError, toUserMessage } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';

const PROGRESS_TICK_MS = 1_000;
const GPS_STALE_MS = 45_000;

export interface TripController {
  readonly state: TripState;
  readonly alarmSettings: AlarmSettings;
  readonly routeError: string | null;
  readonly nowMs: number;
  readonly plan: (
    pack: CityPack,
    originIds: readonly string[],
    destinationIds: readonly string[],
  ) => void;
  readonly start: () => void;
  readonly acknowledgeAlarm: () => void;
  readonly cancel: () => void;
  readonly clear: () => void;
}

/**
 * Orchestrates the rider's trip lifecycle: route planning, live GPS station tracking when
 * above ground, timetable fallback underground, and one-stop-early alarm scheduling.
 */
export function useTrip(): TripController {
  const [state, setState] = useState<TripState>({ status: 'idle' });
  const [alarmSettings, setAlarmSettings] = useState<AlarmSettings>(DEFAULT_ALARM_SETTINGS);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const scheduledRef = useRef<ScheduledAlarm | null>(null);
  const packRef = useRef<CityPack | null>(null);

  useEffect(() => {
    let active = true;
    loadAlarmSettings()
      .then((loaded) => {
        if (active) {
          setAlarmSettings(loaded);
        }
      })
      .catch((error: unknown) => {
        logger.warn('trip.hook', 'Could not load alarm settings', {
          shape: error instanceof Error ? error.name : 'unknown',
        });
      });
    return () => {
      active = false;
    };
  }, []);

  const clearScheduledAlarm = useCallback((): void => {
    if (scheduledRef.current) {
      scheduledRef.current.cancel();
      scheduledRef.current = null;
    }
  }, []);

  useEffect(() => clearScheduledAlarm, [clearScheduledAlarm]);

  // Live GPS tracking while trip is active (when permission is already granted).
  useEffect(() => {
    if (state.status !== 'active') {
      return;
    }
    const pack = packRef.current;
    if (!pack) {
      return;
    }

    let cancelled = false;
    let stopWatch: (() => void) | null = null;

    void (async () => {
      const perm = await getLocationPermission();
      if (cancelled || perm !== 'granted') {
        return;
      }
      const sub = await subscribeGpsFixes(
        (fix) => {
          if (cancelled) return;
          setNowMs(Date.now());
          setState((prev) => {
            if (prev.status !== 'active') return prev;
            const matched = matchRouteStopByGps(pack, prev.plan.route, prev.currentStopIndex, fix);
            if (!matched) return prev;
            const updated = transitionTrip(prev, {
              type: 'estimate',
              stopIndex: matched.stopIndex,
              source: 'gps',
              atMs: fix.timestampMs,
            });
            if (updated.status === 'active' && matched.stopIndex >= updated.plan.alarmStopIndex) {
              clearScheduledAlarm();
              return transitionTrip(updated, { type: 'alarm' });
            }
            return updated;
          });
        },
        (err) => {
          logger.warn('trip.hook', 'GPS watch interrupted; timetable backup active', {
            code: err.code,
          });
        },
      );
      if (cancelled) {
        sub.stop();
      } else {
        stopWatch = sub.stop;
      }
    })();

    return () => {
      cancelled = true;
      stopWatch?.();
    };
  }, [clearScheduledAlarm, state.status]);

  // Timetable tick: updates countdown and takes over if GPS drops underground (>45s).
  useEffect(() => {
    if (state.status !== 'active') {
      return;
    }
    const timer = setTimeout(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      const gpsRecent = state.lastGpsAtMs !== null && currentNow - state.lastGpsAtMs < GPS_STALE_MS;
      if (gpsRecent) {
        return;
      }
      const nextStopIndex = estimateStopIndexByTime(state.plan, currentNow);
      if (nextStopIndex > state.currentStopIndex || state.estimateSource !== 'timetable') {
        setState((prev) =>
          prev.status === 'active'
            ? transitionTrip(prev, {
                type: 'estimate',
                stopIndex: nextStopIndex,
                source: 'timetable',
                atMs: currentNow,
              })
            : prev,
        );
      }
    }, PROGRESS_TICK_MS);
    return () => clearTimeout(timer);
  }, [state, nowMs]);

  useEffect(() => {
    if (state.status !== 'planned') {
      return;
    }
    const timer = setTimeout(() => setNowMs(Date.now()), 30_000);
    return () => clearTimeout(timer);
  }, [state.status, nowMs]);

  const plan = useCallback(
    (pack: CityPack, originIds: readonly string[], destinationIds: readonly string[]): void => {
      clearScheduledAlarm();
      packRef.current = pack;
      setNowMs(Date.now());
      try {
        const planned = buildPlannedTrip(pack, originIds, destinationIds, alarmSettings.leadStops);
        setRouteError(null);
        setState((prev) => {
          const base: TripState =
            prev.status === 'active' || prev.status === 'alarming' ? { status: 'idle' } : prev;
          return transitionTrip(base, {
            type: 'plan',
            route: planned.route,
            alarmStopIndex: planned.alarmStopIndex,
          });
        });
      } catch (error) {
        const message = error instanceof AppError ? error.message : toUserMessage(error);
        setRouteError(message);
        setState({ status: 'idle' });
      }
    },
    [alarmSettings.leadStops, clearScheduledAlarm],
  );

  const start = useCallback((): void => {
    const startedAtMs = Date.now();
    setNowMs(startedAtMs);
    setState((prev) => {
      if (prev.status !== 'planned') {
        return prev;
      }
      const next = transitionTrip(prev, { type: 'start', startedAtMs });
      if (next.status === 'active') {
        clearScheduledAlarm();
        scheduledRef.current = scheduleTimetableAlarm(next.plan.alarmAtMs, () => {
          setState((current) =>
            current.status === 'active' ? transitionTrip(current, { type: 'alarm' }) : current,
          );
        });
      }
      return next;
    });
  }, [clearScheduledAlarm]);

  const acknowledgeAlarm = useCallback((): void => {
    clearScheduledAlarm();
    setState((prev) => (prev.status === 'alarming' ? transitionTrip(prev, { type: 'ack' }) : prev));
  }, [clearScheduledAlarm]);

  const cancel = useCallback((): void => {
    clearScheduledAlarm();
    setRouteError(null);
    setState((prev) => (prev.status === 'idle' ? prev : transitionTrip(prev, { type: 'cancel' })));
  }, [clearScheduledAlarm]);

  const clear = useCallback((): void => {
    clearScheduledAlarm();
    setRouteError(null);
    setState({ status: 'idle' });
  }, [clearScheduledAlarm]);

  return {
    state,
    alarmSettings,
    routeError,
    nowMs,
    plan,
    start,
    acknowledgeAlarm,
    cancel,
    clear,
  };
}
