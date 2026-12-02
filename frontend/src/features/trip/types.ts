import type { PlannedRoute } from '@/features/cities/types';

export type EstimateSource = 'gps' | 'timetable';

export interface ActiveTripPlan {
  readonly route: PlannedRoute;
  readonly alarmStopIndex: number;
  readonly alarmStationId: string;
  readonly startedAtMs: number;
  readonly alarmAtMs: number;
  readonly arriveAtMs: number;
}

export type TripState =
  | { readonly status: 'idle' }
  | { readonly status: 'planned'; readonly route: PlannedRoute; readonly alarmStopIndex: number }
  | {
      readonly status: 'active';
      readonly plan: ActiveTripPlan;
      readonly currentStopIndex: number;
      readonly estimateSource: EstimateSource;
      readonly lastGpsAtMs: number | null;
      /** True once the rider acknowledged the wake-up alarm; it must not ring again. */
      readonly alarmFired: boolean;
    }
  | {
      readonly status: 'alarming';
      readonly plan: ActiveTripPlan;
      readonly currentStopIndex: number;
      readonly estimateSource: EstimateSource;
      readonly lastGpsAtMs: number | null;
    }
  | { readonly status: 'arrived'; readonly plan: ActiveTripPlan }
  | { readonly status: 'cancelled' };

export type TripEvent =
  | { readonly type: 'plan'; readonly route: PlannedRoute; readonly alarmStopIndex: number }
  | { readonly type: 'start'; readonly startedAtMs: number }
  | {
      readonly type: 'estimate';
      readonly stopIndex: number;
      readonly source: EstimateSource;
      readonly atMs: number;
    }
  | { readonly type: 'alarm' }
  | { readonly type: 'ack' }
  | { readonly type: 'arrive' }
  | { readonly type: 'cancel' };
