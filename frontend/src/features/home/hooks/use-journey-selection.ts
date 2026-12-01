import { useCallback, useRef, useState } from 'react';

import type { CityIndex } from '@/features/cities/types';
import type { TripController } from '@/features/trip/hooks/use-trip';

export interface JourneySelection {
  /** Station ids of the chosen boarding hub (several when an interchange spans lines). */
  readonly originIds: readonly string[];
  readonly destinationIds: readonly string[];
  readonly setOrigin: (hubStationIds: readonly string[]) => void;
  /** Fill the origin only if the rider has not picked one yet (used by silent auto-locate). */
  readonly setOriginIfEmpty: (hubStationIds: readonly string[]) => boolean;
  readonly setDestination: (hubStationIds: readonly string[]) => void;
  /** A map tap fills the origin first, then the destination. */
  readonly selectFromMap: (hubStationIds: readonly string[]) => void;
  readonly swap: () => void;
  readonly clear: () => void;
}

/**
 * The rider's origin and destination picks. One rule for every way of picking (search, map
 * tap, GPS, swap): as soon as both ends are known, the route is planned. Picks are read
 * through refs so callbacks that resolve later (GPS) never act on stale values.
 */
export function useJourneySelection(index: CityIndex, trip: TripController): JourneySelection {
  const [originIds, setOriginIds] = useState<readonly string[]>([]);
  const [destinationIds, setDestinationIds] = useState<readonly string[]>([]);
  const originRef = useRef(originIds);
  const destinationRef = useRef(destinationIds);
  const tripRef = useRef(trip);
  tripRef.current = trip;

  const apply = useCallback(
    (nextOrigin: readonly string[], nextDestination: readonly string[]): void => {
      originRef.current = nextOrigin;
      destinationRef.current = nextDestination;
      setOriginIds(nextOrigin);
      setDestinationIds(nextDestination);
      if (nextOrigin.length > 0 && nextDestination.length > 0) {
        tripRef.current.plan(index.pack, nextOrigin, nextDestination);
      }
    },
    [index.pack],
  );

  const setOrigin = useCallback(
    (ids: readonly string[]): void => apply(ids, destinationRef.current),
    [apply],
  );

  const setOriginIfEmpty = useCallback(
    (ids: readonly string[]): boolean => {
      if (originRef.current.length > 0) {
        return false;
      }
      apply(ids, destinationRef.current);
      return true;
    },
    [apply],
  );

  const setDestination = useCallback(
    (ids: readonly string[]): void => apply(originRef.current, ids),
    [apply],
  );

  const selectFromMap = useCallback(
    (ids: readonly string[]): void => {
      if (originRef.current.length === 0) {
        apply(ids, destinationRef.current);
      } else {
        apply(originRef.current, ids);
      }
    },
    [apply],
  );

  const swap = useCallback((): void => {
    if (originRef.current.length === 0 || destinationRef.current.length === 0) {
      return;
    }
    apply(destinationRef.current, originRef.current);
  }, [apply]);

  const clear = useCallback((): void => {
    originRef.current = [];
    destinationRef.current = [];
    setOriginIds([]);
    setDestinationIds([]);
    tripRef.current.clear();
  }, []);

  return {
    originIds,
    destinationIds,
    setOrigin,
    setOriginIfEmpty,
    setDestination,
    selectFromMap,
    swap,
    clear,
  };
}
