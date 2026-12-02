export interface AlarmSettings {
  /** How many stops before the destination the alarm fires. Default: 1. */
  readonly leadStops: 1 | 2;
  readonly vibrate: boolean;
  readonly sound: boolean;
}

export const DEFAULT_ALARM_SETTINGS: AlarmSettings = {
  leadStops: 1,
  vibrate: true,
  sound: true,
};
