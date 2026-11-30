import AsyncStorage from '@react-native-async-storage/async-storage';

import { logger } from '@/shared/logging/logger';

/**
 * Small per-device preferences (theme, language, dismissed tips). Never secrets: tokens go
 * through SecureStore (shared/api/tokens.ts). Errors are logged, never thrown, so a failed
 * read falls back to defaults instead of breaking start-up.
 */
const PREFIX = 'agla.pref.';

export async function readPreference(key: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PREFIX + key);
  } catch (error) {
    logger.warn('preferences', 'Read failed', { key, shape: errorShape(error) });
    return null;
  }
}

export async function writePreference(key: string, value: string | null): Promise<void> {
  try {
    if (value === null) {
      await AsyncStorage.removeItem(PREFIX + key);
    } else {
      await AsyncStorage.setItem(PREFIX + key, value);
    }
  } catch (error) {
    logger.warn('preferences', 'Write failed', { key, shape: errorShape(error) });
  }
}

function errorShape(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown';
}
