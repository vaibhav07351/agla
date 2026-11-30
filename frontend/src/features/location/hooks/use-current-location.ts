import { useCallback, useState } from 'react';

import {
  findNearestStation,
  type NearestStationMatch,
} from '@/features/cities/services/location-match.service';
import type { CityIndex } from '@/features/cities/types';
import {
  getLocationPermission,
  readCurrentGpsFix,
  requestLocationPermission,
} from '@/features/location/services/location.service';
import type { LocationPermissionState } from '@/features/location/types';
import { AppError, toUserMessage } from '@/shared/errors/app-error';

export type LocateStatus = 'idle' | 'locating' | 'matched' | 'not-found' | 'denied' | 'error';

export interface CurrentLocationController {
  readonly status: LocateStatus;
  readonly permission: LocationPermissionState;
  readonly explainerVisible: boolean;
  readonly match: NearestStationMatch | null;
  readonly errorMessage: string | null;
  readonly locateStation: (index: CityIndex) => Promise<NearestStationMatch | null>;
  readonly tryAutoLocate: (index: CityIndex) => Promise<NearestStationMatch | null>;
  readonly confirmPermissionAndLocate: (index: CityIndex) => Promise<NearestStationMatch | null>;
  readonly dismissExplainer: () => void;
}

/**
 * Manages pre-prompt location permission explanation and one-shot nearest-station lookup.
 */
export function useCurrentLocation(): CurrentLocationController {
  const [status, setStatus] = useState<LocateStatus>('idle');
  const [permission, setPermission] = useState<LocationPermissionState>('unknown');
  const [explainerVisible, setExplainerVisible] = useState(false);
  const [match, setMatch] = useState<NearestStationMatch | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const performLookup = useCallback(
    async (index: CityIndex, timeoutMs = 10_000): Promise<NearestStationMatch | null> => {
      setStatus('locating');
      setErrorMessage(null);
      try {
        const fix = await readCurrentGpsFix(undefined, timeoutMs);
        setPermission('granted');
        const found = findNearestStation(index, fix);
        setMatch(found);
        setStatus(found ? 'matched' : 'not-found');
        return found;
      } catch (error) {
        if (error instanceof AppError && error.code === 'LOCATION_DENIED') {
          setPermission('denied');
          setStatus('denied');
        } else {
          setStatus('error');
          setErrorMessage(toUserMessage(error));
        }
        return null;
      }
    },
    [],
  );

  const locateStation = useCallback(
    async (index: CityIndex): Promise<NearestStationMatch | null> => {
      const perm = await getLocationPermission();
      setPermission(perm);
      if (perm === 'denied') {
        setStatus('denied');
        return null;
      }
      if (perm === 'unavailable') {
        setStatus('error');
        return null;
      }
      if (perm === 'prompt' || perm === 'unknown') {
        setExplainerVisible(true);
        return null;
      }
      return performLookup(index);
    },
    [performLookup],
  );

  const tryAutoLocate = useCallback(
    async (index: CityIndex): Promise<NearestStationMatch | null> => {
      const perm = await getLocationPermission();
      setPermission(perm);
      if (perm !== 'granted') {
        return null;
      }
      return performLookup(index, 3_500);
    },
    [performLookup],
  );

  const confirmPermissionAndLocate = useCallback(
    async (index: CityIndex): Promise<NearestStationMatch | null> => {
      setExplainerVisible(false);
      const perm = await requestLocationPermission();
      setPermission(perm);
      if (perm === 'denied') {
        setStatus('denied');
        return null;
      }
      if (perm === 'unavailable') {
        setStatus('error');
        return null;
      }
      return performLookup(index);
    },
    [performLookup],
  );

  const dismissExplainer = useCallback((): void => {
    setExplainerVisible(false);
  }, []);

  return {
    status,
    permission,
    explainerVisible,
    match,
    errorMessage,
    locateStation,
    tryAutoLocate,
    confirmPermissionAndLocate,
    dismissExplainer,
  };
}
