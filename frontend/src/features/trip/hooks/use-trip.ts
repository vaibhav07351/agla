import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { loadAlarmSettings } from '@/features/alarm/services/alarm-settings.service';
import { scheduleTimetableAlarm } from '@/features/alarm/services/timetable-alarm.service';
import { DEFAULT_ALARM_SETTINGS, type AlarmSettings } from '@/features/alarm/types';
import { matchRouteStopByGps } from '@/features/cities/services/location-match.service';
import type { CityPack } from '@/features/cities/types';
import {
  getLocationPermission,
  subscribeGpsFixes,
} from '@/features/location/services/location.service';
import {
  buildPlannedTrip,
  estimateStopIndexByTime,
  routeErrorKey,
  shouldRingFromGps,
  tripMapView,
  type TripMapView,
} from '@/features/trip/services/trip.service';
import { transitionTrip } from '@/features/trip/trip.machine';
import type { TripState } from '@/features/trip/types';
import { AppError } from '@/shared/errors/app-error';
import type { StringKey } from '@/shared/i18n/strings.en';
import { logger } from '@/shared/logging/logger';

const PROGRESS_TICK_MS = 1_000;
const GPS_STALE_MS = 45_000;

export interface TripController {
  readonly state: TripState;
  /** Route, alarm and current station for the map, and whether picks are locked. */
  readonly view: TripMapView;
  readonly alarmSettings: AlarmSettings;
  /** i18n key of the last planning failure, shown translated by the screen. */
  readonly routeError: StringKey | null;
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
  const [routeError, setRouteError] = useState<StringKey | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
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

  // Timetable backup alarm: armed while the trip is active and the rider has not been woken.
  // The plan object keeps its identity across estimates, so this re-arms only for a new trip;
  // the cleanup cancels it when the alarm rings, is acknowledged, or the trip ends.
  const armedPlan = state.status === 'active' && !state.alarmFired ? state.plan : null;
  useEffect(() => {
    if (!armedPlan) {
      return;
    }
    const scheduled = scheduleTimetableAlarm(armedPlan.alarmAtMs, () => {
      setState((current) =>
        current.status === 'active' ? transitionTrip(current, { type: 'alarm' }) : current,
      );
    });
    return () => scheduled.cancel();
  }, [armedPlan]);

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

    const startWatch = async (): Promise<void> => {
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
            if (shouldRingFromGps(updated, matched.stopIndex)) {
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
    };

    startWatch().catch((error: unknown) => {
      // Location services off or the watch failed to start: the timetable keeps the trip going.
      logger.warn('trip.hook', 'GPS watch could not start; timetable backup active', {
        shape: error instanceof Error ? error.name : 'unknown',
      });
    });

    return () => {
      cancelled = true;
      stopWatch?.();
    };
  }, [state.status]);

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
        logger.warn('trip.hook', 'Route planning failed', {
          code: error instanceof AppError ? error.code : 'unknown',
        });
        setRouteError(routeErrorKey(error));
        setState({ status: 'idle' });
      }
    },
    [alarmSettings.leadStops],
  );

  const start = useCallback((): void => {
    const startedAtMs = Date.now();
    setNowMs(startedAtMs);
    setState((prev) =>
      prev.status === 'planned' ? transitionTrip(prev, { type: 'start', startedAtMs }) : prev,
    );
  }, []);

  const acknowledgeAlarm = useCallback((): void => {
    setState((prev) => (prev.status === 'alarming' ? transitionTrip(prev, { type: 'ack' }) : prev));
  }, []);

  const cancel = useCallback((): void => {
    setRouteError(null);
    setState((prev) => (prev.status === 'idle' ? prev : transitionTrip(prev, { type: 'cancel' })));
  }, []);

  const clear = useCallback((): void => {
    setRouteError(null);
    setState({ status: 'idle' });
  }, []);

  const view = useMemo(() => tripMapView(state), [state]);

  return {
    state,
    view,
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
