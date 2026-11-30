import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { logger } from '@/shared/logging/logger';

/**
 * Write tokens for shared trips (whoever holds one can update that trip's status).
 *
 * Phones keep them in the Android Keystore via SecureStore. The web build (development only)
 * keeps them in memory and never in browser storage, where any script could read them.
 * See docs/security.md 3.1 and 3.6.
 */
const KEY_PREFIX = 'agla.trip-token.';
/** SecureStore keys allow only [A-Za-z0-9._-]; trip ids are UUIDs, checked anyway. */
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;

const memory = new Map<string, string>();

function keyFor(tripId: string): string {
  if (!SAFE_ID.test(tripId)) {
    throw new Error('Invalid trip id');
  }
  return `${KEY_PREFIX}${tripId}`;
}

export async function saveTripToken(tripId: string, token: string): Promise<void> {
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    memory.set(key, token);
    return;
  }
  await SecureStore.setItemAsync(key, token, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function getTripToken(tripId: string): Promise<string | null> {
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    return memory.get(key) ?? null;
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch (error) {
    logger.error('api.tokens', 'Could not read a trip token', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return null;
  }
}

export async function deleteTripToken(tripId: string): Promise<void> {
  const key = keyFor(tripId);
  if (Platform.OS === 'web') {
    memory.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key);
}
