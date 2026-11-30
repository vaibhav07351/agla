import { describe, expect, it, jest } from '@jest/globals';

import {
  getLocationPermission,
  readCurrentGpsFix,
  requestLocationPermission,
  type LocationBackend,
} from '@/features/location/services/location.service';
import { AppError } from '@/shared/errors/app-error';

function makeStubBackend(overrides?: Partial<LocationBackend>): LocationBackend {
  return {
    getPermission: async () => 'granted',
    requestPermission: async () => 'granted',
    getCurrentFix: async () => ({
      lat: 28.6675,
      lon: 77.2282,
      accuracyMeters: 20,
      timestampMs: 1_000,
    }),
    watchFixes: async () => ({ stop: () => undefined }),
    ...overrides,
  };
}

describe('location.service', () => {
  it('returns permission status from backend and handles failures safely', async () => {
    await expect(getLocationPermission(makeStubBackend())).resolves.toBe('granted');
    await expect(
      getLocationPermission(
        makeStubBackend({
          getPermission: async () => {
            throw new Error('boom');
          },
        }),
      ),
    ).resolves.toBe('unavailable');
  });

  it('requests permission cleanly and wraps read errors as AppError', async () => {
    await expect(
      requestLocationPermission(makeStubBackend({ requestPermission: async () => 'denied' })),
    ).resolves.toBe('denied');

    const failBackend = makeStubBackend({
      getCurrentFix: jest.fn(async () => {
        throw new Error('timeout');
      }),
    });
    await expect(readCurrentGpsFix(failBackend)).rejects.toThrow(AppError);
  });
});
