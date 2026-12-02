import { DEFAULT_ALARM_SETTINGS, type AlarmSettings } from '@/features/alarm/types';
import { logger } from '@/shared/logging/logger';
import { readPreference, writePreference } from '@/shared/storage/preferences';

const SETTINGS_KEY = 'alarm.settings';

function parseLeadStops(value: unknown): 1 | 2 {
  return value === 2 ? 2 : 1;
}

/** Read alarm preferences from AsyncStorage; falls back to defaults on invalid/missing data. */
export async function readAlarmSettings(): Promise<AlarmSettings> {
  const raw = await readPreference(SETTINGS_KEY);
  if (!raw) {
    return DEFAULT_ALARM_SETTINGS;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') {
      return DEFAULT_ALARM_SETTINGS;
    }
    const obj = parsed as Record<string, unknown>;
    return {
      leadStops: parseLeadStops(obj.leadStops),
      vibrate: typeof obj.vibrate === 'boolean' ? obj.vibrate : DEFAULT_ALARM_SETTINGS.vibrate,
      sound: typeof obj.sound === 'boolean' ? obj.sound : DEFAULT_ALARM_SETTINGS.sound,
    };
  } catch (error: unknown) {
    logger.warn('alarm.repository', 'Stored alarm settings are corrupt; using defaults', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return DEFAULT_ALARM_SETTINGS;
  }
}

/** Persist alarm preferences to AsyncStorage (no secrets or PII). */
export async function writeAlarmSettings(settings: AlarmSettings): Promise<void> {
  await writePreference(SETTINGS_KEY, JSON.stringify(settings));
}
