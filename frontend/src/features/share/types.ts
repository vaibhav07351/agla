import type { StringKey } from '@/shared/i18n/strings.en';

/** Trip states the server understands (backend/internal/trips/model.go). */
export type SharedTripState = 'riding' | 'alarm' | 'arrived';

/** One position update before it is numbered. */
export interface StatusUpdate {
  readonly stationIndex: number;
  readonly state: SharedTripState;
  /** 0 to 100: 90 from GPS, 50 from the timetable. */
  readonly confidence: number;
  /** Phone time of the estimate, ms since epoch. */
  readonly atMs: number;
}

/** A numbered update, as sent to PUT /v1/trips/{id}/status. */
export interface NumberedStatus extends StatusUpdate {
  readonly seq: number;
}

/** What the app sends to start sharing (POST /v1/trips). */
export interface CreateSharedTripInput {
  readonly packVersion: string;
  /** Station ids in ride order, including both ids of a walking change. */
  readonly route: readonly string[];
  readonly alarmAt: number;
}

export interface SharedTrip {
  readonly tripId: string;
  readonly viewUrl: string;
  readonly expiresAtMs: number;
}

export type ShareEndReason = 'arrived' | 'stopped' | 'expired';

export type ShareState =
  | { readonly status: 'off' }
  | { readonly status: 'starting' }
  | { readonly status: 'on'; readonly viewUrl: string }
  | { readonly status: 'ended'; readonly reason: ShareEndReason }
  | { readonly status: 'failed'; readonly errorKey: StringKey };
