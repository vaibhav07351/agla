import * as locationAdapter from '@/features/location/adapters/location.adapter';
import type {
  GpsFix,
  LocationPermissionState,
  LocationSubscription,
} from '@/features/location/types';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';

export interface LocationBackend {
  getPermission: () => Promise<LocationPermissionState>;
  requestPermission: () => Promise<LocationPermissionState>;
  getCurrentFix: (timeoutMs?: number) => Promise<GpsFix>;
  watchFixes: (
    onFix: (fix: GpsFix) => void,
    onError: (error: AppError) => void,
  ) => Promise<LocationSubscription>;
}

const defaultBackend: LocationBackend = {
  getPermission: locationAdapter.getLocationPermission,
  requestPermission: locationAdapter.requestLocationPermission,
  getCurrentFix: locationAdapter.getCurrentFix,
  watchFixes: locationAdapter.watchLocationFixes,
};

export async function getLocationPermission(
  backend: LocationBackend = defaultBackend,
): Promise<LocationPermissionState> {
  try {
    return await backend.getPermission();
  } catch (error) {
    logger.warn('location.service', 'Permission check failed', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return 'unavailable';
  }
}

export async function requestLocationPermission(
  backend: LocationBackend = defaultBackend,
): Promise<LocationPermissionState> {
  try {
    return await backend.requestPermission();
  } catch (error) {
    logger.warn('location.service', 'Permission request failed', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return 'denied';
  }
}

export async function readCurrentGpsFix(
  backend: LocationBackend = defaultBackend,
  timeoutMs = 10_000,
): Promise<GpsFix> {
  try {
    return await backend.getCurrentFix(timeoutMs);
  } catch (error) {
    logger.warn('location.service', 'GPS read failed', {
      code: error instanceof AppError ? error.code : 'unknown',
    });
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError('LOCATION_UNAVAILABLE', 'Could not determine your GPS position');
  }
}

export async function subscribeGpsFixes(
  onFix: (fix: GpsFix) => void,
  onError: (error: AppError) => void,
  backend: LocationBackend = defaultBackend,
): Promise<LocationSubscription> {
  return backend.watchFixes(onFix, onError);
}
