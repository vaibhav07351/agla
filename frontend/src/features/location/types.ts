export type LocationPermissionState = 'unknown' | 'prompt' | 'granted' | 'denied' | 'unavailable';

export interface GpsFix {
  readonly lat: number;
  readonly lon: number;
  readonly accuracyMeters: number;
  readonly timestampMs: number;
}

export interface LocationSubscription {
  readonly stop: () => void;
}
