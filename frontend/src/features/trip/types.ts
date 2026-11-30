import type { PlannedRoute } from '@/features/cities/types';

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
    }
  | {
      readonly status: 'alarming';
      readonly plan: ActiveTripPlan;
      readonly currentStopIndex: number;
    }
  | { readonly status: 'arrived'; readonly plan: ActiveTripPlan }
  | { readonly status: 'cancelled' };

export type TripEvent =
  | { readonly type: 'plan'; readonly route: PlannedRoute; readonly alarmStopIndex: number }
  | { readonly type: 'start'; readonly startedAtMs: number }
  | { readonly type: 'estimate'; readonly stopIndex: number }
  | { readonly type: 'alarm' }
  | { readonly type: 'ack' }
  | { readonly type: 'arrive' }
  | { readonly type: 'cancel' };
