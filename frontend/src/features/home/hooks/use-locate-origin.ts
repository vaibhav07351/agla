import { useCallback, useEffect, useRef } from 'react';

import type { NearestStationMatch } from '@/features/cities/services/location-match.service';
import type { CityIndex } from '@/features/cities/types';
import type { CurrentLocationController } from '@/features/location/hooks/use-current-location';
import type { JourneySelection } from '@/features/home/hooks/use-journey-selection';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { notify } from '@/shared/ui/notify';

export interface LocateOrigin {
  /** The locate button: find the nearest station and use it as the origin. */
  readonly locate: () => void;
  /** "Continue" on the permission explainer: ask the OS, then locate. */
  readonly confirmPermission: () => void;
}

/**
 * Fills the origin from GPS: silently on open when permission was granted before, or when the
 * rider taps locate. Only an explicit tap reports failures, so opening the app never nags.
 */
export function useLocateOrigin(
  index: CityIndex,
  location: CurrentLocationController,
  journey: JourneySelection,
  locked: boolean,
): LocateOrigin {
  const t = useT();
  const { lang } = useLanguage();
  const autoLocatedRef = useRef(false);
  const explicitRef = useRef(false);
  const { setOrigin, setOriginIfEmpty } = journey;

  useEffect(() => {
    if (autoLocatedRef.current) {
      return;
    }
    autoLocatedRef.current = true;
    void location.tryAutoLocate(index).then((found) => {
      if (found) {
        setOriginIfEmpty(found.hubStationIds);
      }
    });
  }, [index, location, setOriginIfEmpty]);

  const applyFound = useCallback(
    (found: NearestStationMatch | null): void => {
      if (!found) {
        return;
      }
      setOrigin(found.hubStationIds);
      const name = index.pack.stations[found.stationId]?.name[lang] ?? found.stationId;
      notify.success(t('location.matchedToast', { station: name }));
    },
    [index.pack.stations, lang, setOrigin, t],
  );

  const locate = useCallback((): void => {
    if (locked) {
      return;
    }
    explicitRef.current = true;
    void location.locateStation(index).then(applyFound);
  }, [index, location, locked, applyFound]);

  const confirmPermission = useCallback((): void => {
    explicitRef.current = true;
    void location.confirmPermissionAndLocate(index).then(applyFound);
  }, [index, location, applyFound]);

  // Report why an explicit locate failed, once it finishes.
  const prevStatusRef = useRef(location.status);
  useEffect(() => {
    const finished = prevStatusRef.current === 'locating' && location.status !== 'locating';
    prevStatusRef.current = location.status;
    if (!finished || !explicitRef.current) {
      return;
    }
    explicitRef.current = false;
    if (location.match) {
      return;
    }
    if (location.status === 'not-found') {
      notify.info(t('location.notFoundToast'));
    } else if (location.status === 'denied') {
      notify.info(t('location.deniedToast'));
    } else if (location.status === 'error') {
      notify.error(t('location.errorToast'));
    }
  }, [location.match, location.status, t]);

  return { locate, confirmPermission };
}
