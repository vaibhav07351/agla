import { describe, expect, it, jest } from '@jest/globals';

import {
  loadAlarmSettings,
  saveAlarmSettings,
} from '@/features/alarm/services/alarm-settings.service';
import { DEFAULT_ALARM_SETTINGS } from '@/features/alarm/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('alarm-settings.service', () => {
  it('returns defaults before anything is saved', async () => {
    await expect(loadAlarmSettings()).resolves.toEqual(DEFAULT_ALARM_SETTINGS);
  });

  it('persists and reloads updated alarm settings', async () => {
    const custom = { leadStops: 2 as const, vibrate: false, sound: true };
    await saveAlarmSettings(custom);
    await expect(loadAlarmSettings()).resolves.toEqual(custom);
  });
});
