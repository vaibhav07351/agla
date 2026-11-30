import Constants from 'expo-constants';
import { z } from 'zod';

import { apiErrorMeta, apiRequest } from '@/shared/api/client';
import { isSharingEnabled } from '@/shared/config/env';
import { logger } from '@/shared/logging/logger';

/** GET /v1/config. Extra fields are ignored; a wrong type is rejected by the client. */
const AppConfigSchema = z.object({
  minVersion: z.string().max(32).optional(),
  criticalUpdate: z.boolean().optional(),
});

/** Parse "1.2.3" (extra parts and suffixes ignored); null when it is not a version. */
export function parseVersion(raw: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(raw.trim());
  if (!match) {
    return null;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** True when `current` is older than `minimum`. Unparseable versions never block anyone. */
export function isBelow(current: string, minimum: string): boolean {
  const a = parseVersion(current);
  const b = parseVersion(minimum);
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < 3; i += 1) {
    if (a[i]! !== b[i]!) {
      return a[i]! < b[i]!;
    }
  }
  return false;
}

export function currentAppVersion(): string {
  return Constants.expoConfig?.version ?? '0.0.0';
}

/**
 * Ask the server for the oldest app version it still supports. Offline or unreachable means
 * "no answer", never "blocked": a rider underground with no signal must keep their alarm.
 */
export async function isUpdateRequired(): Promise<boolean> {
  if (!isSharingEnabled()) {
    return false;
  }
  try {
    const config = await apiRequest('/v1/config', AppConfigSchema, { timeoutMs: 8_000 });
    return typeof config.minVersion === 'string' && isBelow(currentAppVersion(), config.minVersion);
  } catch (error) {
    logger.warn('version.service', 'Could not check the minimum version', apiErrorMeta(error));
    return false;
  }
}
