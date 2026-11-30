import {
  readAlarmSettings,
  writeAlarmSettings,
} from '@/features/alarm/repositories/alarm-settings.repository';
import type { AlarmSettings } from '@/features/alarm/types';

export async function loadAlarmSettings(): Promise<AlarmSettings> {
  return readAlarmSettings();
}

export async function saveAlarmSettings(settings: AlarmSettings): Promise<void> {
  await writeAlarmSettings(settings);
}
