import * as ExpoLocation from 'expo-location';
import { Platform } from 'react-native';

import type {
  GpsFix,
  LocationPermissionState,
  LocationSubscription,
} from '@/features/location/types';
import { AppError } from '@/shared/errors/app-error';
import { logger } from '@/shared/logging/logger';

interface WebGeoPosition {
  readonly coords: {
    readonly latitude: number;
    readonly longitude: number;
    readonly accuracy: number | null;
  };
  readonly timestamp: number;
}

interface WebGeolocation {
  getCurrentPosition: (
    success: (pos: WebGeoPosition) => void,
    error?: (err: { code?: number; message?: string }) => void,
    options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
  ) => void;
  watchPosition: (
    success: (pos: WebGeoPosition) => void,
    error?: (err: { code?: number; message?: string }) => void,
    options?: { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number },
  ) => number;
  clearWatch: (id: number) => void;
}

function getWebGeolocation(): WebGeolocation | null {
  const nav = (
    globalThis as { navigator?: { geolocation?: WebGeolocation; permissions?: unknown } }
  ).navigator;
  return nav?.geolocation ?? null;
}

function mapExpoStatus(
  status: ExpoLocation.PermissionStatus,
  canAskAgain: boolean,
): LocationPermissionState {
  if (status === ExpoLocation.PermissionStatus.GRANTED) {
    return 'granted';
  }
  if (status === ExpoLocation.PermissionStatus.DENIED) {
    return canAskAgain ? 'prompt' : 'denied';
  }
  return 'prompt';
}

/** Query current OS/browser location permission without triggering an OS prompt. */
export async function getLocationPermission(): Promise<LocationPermissionState> {
  if (Platform.OS === 'web') {
    const geo = getWebGeolocation();
    if (!geo) {
      return 'unavailable';
    }
    const nav = (
      globalThis as {
        navigator?: {
          permissions?: { query: (d: { name: string }) => Promise<{ state: string }> };
        };
      }
    ).navigator;
    if (!nav?.permissions) {
      return 'prompt';
    }
    try {
      const result = await nav.permissions.query({ name: 'geolocation' });
      if (result.state === 'granted') return 'granted';
      if (result.state === 'denied') return 'denied';
      return 'prompt';
    } catch (error: unknown) {
      // Some browsers reject the Permissions API query; asking in-app is the safe fallback.
      logger.warn('location.adapter', 'Permission query failed; treating as prompt', {
        shape: error instanceof Error ? error.name : 'unknown',
      });
      return 'prompt';
    }
  }

  const perm = await ExpoLocation.getForegroundPermissionsAsync();
  return mapExpoStatus(perm.status, perm.canAskAgain);
}

/** Request foreground location permission from the OS (call only after explaining why in-app). */
export async function requestLocationPermission(): Promise<LocationPermissionState> {
  if (Platform.OS === 'web') {
    const geo = getWebGeolocation();
    if (!geo) {
      return 'unavailable';
    }
    // Web browsers prompt on the first geolocation read; `getCurrentFix` triggers it cleanly.
    const current = await getLocationPermission();
    return current === 'denied' ? 'denied' : 'prompt';
  }

  const perm = await ExpoLocation.requestForegroundPermissionsAsync();
  return mapExpoStatus(perm.status, perm.canAskAgain);
}

/** Fetch one current GPS fix (offline satellite fix; no coordinates are ever logged). */
export async function getCurrentFix(timeoutMs = 10_000): Promise<GpsFix> {
  if (Platform.OS === 'web') {
    const geo = getWebGeolocation();
    if (!geo) {
      throw new AppError('LOCATION_UNAVAILABLE', 'Location is unavailable on this browser');
    }
    return new Promise<GpsFix>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new AppError('LOCATION_UNAVAILABLE', 'Location request timed out'));
      }, timeoutMs);

      geo.getCurrentPosition(
        (pos) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            accuracyMeters: pos.coords.accuracy ?? 100,
            timestampMs: pos.timestamp || Date.now(),
          });
        },
        (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const code = err.code === 1 ? 'LOCATION_DENIED' : 'LOCATION_UNAVAILABLE';
          reject(new AppError(code, 'Could not read current GPS position'));
        },
        { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 15_000 },
      );
    });
  }

  // expo-location has no timeout of its own: underground or indoors the read can hang forever,
  // leaving the UI stuck on "locating". Race it against a timer; a late result is ignored.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new AppError('LOCATION_UNAVAILABLE', 'GPS position timed out')),
      timeoutMs,
    );
  });
  const pos = await Promise.race([
    ExpoLocation.getCurrentPositionAsync({ accuracy: ExpoLocation.Accuracy.Balanced }),
    timeout,
  ]).finally(() => clearTimeout(timer));
  return {
    lat: pos.coords.latitude,
    lon: pos.coords.longitude,
    accuracyMeters: pos.coords.accuracy ?? 100,
    timestampMs: pos.timestamp || Date.now(),
  };
}

/** Subscribe to continuous GPS updates while a trip is active. */
export async function watchLocationFixes(
  onFix: (fix: GpsFix) => void,
  onError: (error: AppError) => void,
): Promise<LocationSubscription> {
  if (Platform.OS === 'web') {
    const geo = getWebGeolocation();
    if (!geo) {
      return { stop: () => undefined };
    }
    const watchId = geo.watchPosition(
      (pos) => {
        onFix({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: pos.coords.accuracy ?? 100,
          timestampMs: pos.timestamp || Date.now(),
        });
      },
      (err) => {
        const code = err.code === 1 ? 'LOCATION_DENIED' : 'LOCATION_UNAVAILABLE';
        onError(new AppError(code, 'GPS signal lost'));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 5_000 },
    );
    return {
      stop: () => geo.clearWatch(watchId),
    };
  }

  const sub = await ExpoLocation.watchPositionAsync(
    {
      accuracy: ExpoLocation.Accuracy.Balanced,
      timeInterval: 5_000,
      distanceInterval: 80,
    },
    (pos) => {
      onFix({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracyMeters: pos.coords.accuracy ?? 100,
        timestampMs: pos.timestamp || Date.now(),
      });
    },
  );
  return {
    stop: () => sub.remove(),
  };
}
