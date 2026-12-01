import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { useCityPack } from '@/features/cities/hooks/use-city-pack';
import type { CityIndex, StationSearchHit } from '@/features/cities/types';
import { LocationPermissionSheet } from '@/features/location/components/LocationPermissionSheet';
import {
  useCurrentLocation,
  type LocateStatus,
} from '@/features/location/hooks/use-current-location';
import { LineMap } from '@/features/map/components/LineMap';
import { StationSearchSheet, type PickRole } from '@/features/map/components/StationSearchSheet';
import { TourTarget } from '@/features/tour/components/TourTarget';
import { useFirstRunTour } from '@/features/tour/hooks/use-tour';
import { AlarmOverlay } from '@/features/trip/components/AlarmOverlay';
import { TripSheet } from '@/features/trip/components/TripSheet';
import { useTrip } from '@/features/trip/hooks/use-trip';
import { haptic } from '@/shared/feedback/haptics';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LanguagePill } from '@/shared/ui/LanguagePill';
import { LoadingState } from '@/shared/ui/LoadingState';
import { notify } from '@/shared/ui/notify';
import { Screen } from '@/shared/ui/Screen';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

function HomeMapView({ index }: { readonly index: CityIndex }): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();
  const trip = useTrip();
  const location = useCurrentLocation();

  const [originIds, setOriginIds] = useState<readonly string[]>([]);
  const [destinationIds, setDestinationIds] = useState<readonly string[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchRole, setSearchRole] = useState<PickRole>('origin');
  const autoLocatedRef = useRef(false);
  const explicitLocateRef = useRef(false);

  useFirstRunTour(true, false);

  const labelFor = useCallback(
    (ids: readonly string[]): string | null => {
      const firstId = ids[0];
      if (!firstId) return null;
      return index.pack.stations[firstId]?.name[lang] ?? null;
    },
    [index.pack.stations, lang],
  );

  // Latest picks for async callbacks that resolve after the rider may have chosen a destination.
  const originIdsRef = useRef(originIds);
  originIdsRef.current = originIds;
  const destinationIdsRef = useRef(destinationIds);
  destinationIdsRef.current = destinationIds;

  // If location permission was already granted previously, fill From silently on open.
  useEffect(() => {
    if (autoLocatedRef.current) {
      return;
    }
    autoLocatedRef.current = true;
    void location.tryAutoLocate(index).then((found) => {
      if (!found || originIdsRef.current.length > 0) {
        return;
      }
      setOriginIds(found.hubStationIds);
      if (destinationIdsRef.current.length > 0) {
        trip.plan(index.pack, found.hubStationIds, destinationIdsRef.current);
      }
    });
  }, [index, location, trip]);

  const applyLocatedOrigin = useCallback(
    (hubStationIds: readonly string[], matchedId: string): void => {
      setOriginIds(hubStationIds);
      const name = index.pack.stations[matchedId]?.name[lang] ?? matchedId;
      notify.success(t('location.matchedToast', { station: name }));
      if (destinationIds.length > 0) {
        trip.plan(index.pack, hubStationIds, destinationIds);
      }
    },
    [destinationIds, index.pack, lang, t, trip],
  );

  const reportLocateOutcome = useCallback(
    (status: LocateStatus, foundStationId: string | null): void => {
      if (foundStationId) return;
      if (status === 'not-found') {
        notify.info(t('location.notFoundToast'));
      } else if (status === 'denied') {
        notify.info(t('location.deniedToast'));
      } else if (status === 'error') {
        notify.error(t('location.errorToast'));
      }
    },
    [t],
  );

  const handleLocatePress = useCallback((): void => {
    if (trip.state.status === 'active' || trip.state.status === 'alarming') {
      return;
    }
    explicitLocateRef.current = true;
    void location.locateStation(index).then((found) => {
      if (found) {
        applyLocatedOrigin(found.hubStationIds, found.stationId);
      }
    });
  }, [applyLocatedOrigin, index, location, trip.state.status]);

  const handleConfirmLocation = useCallback((): void => {
    explicitLocateRef.current = true;
    void location.confirmPermissionAndLocate(index).then((found) => {
      if (found) {
        applyLocatedOrigin(found.hubStationIds, found.stationId);
      }
    });
  }, [applyLocatedOrigin, index, location]);

  const prevStatusRef = useRef(location.status);
  useEffect(() => {
    if (prevStatusRef.current === 'locating' && location.status !== 'locating') {
      if (explicitLocateRef.current) {
        explicitLocateRef.current = false;
        reportLocateOutcome(location.status, location.match?.stationId ?? null);
      }
    }
    prevStatusRef.current = location.status;
  }, [location.match?.stationId, location.status, reportLocateOutcome]);

  const openSearch = useCallback((role: PickRole): void => {
    haptic('tap');
    setSearchRole(role);
    setSearchOpen(true);
  }, []);

  const handleMapSelect = useCallback(
    (hubStationIds: readonly string[]): void => {
      if (trip.state.status === 'active' || trip.state.status === 'alarming') {
        return;
      }
      if (originIds.length === 0) {
        setOriginIds(hubStationIds);
        // Destination may already be chosen from search; plan as soon as both ends are known.
        if (destinationIds.length > 0) {
          trip.plan(index.pack, hubStationIds, destinationIds);
        }
        return;
      }
      setDestinationIds(hubStationIds);
      trip.plan(index.pack, originIds, hubStationIds);
    },
    [destinationIds, index.pack, originIds, trip],
  );

  const handleSearchPick = useCallback(
    (role: PickRole, hit: StationSearchHit): void => {
      setSearchOpen(false);
      if (role === 'origin') {
        setOriginIds(hit.hubStationIds);
        if (destinationIds.length > 0) {
          trip.plan(index.pack, hit.hubStationIds, destinationIds);
        }
        return;
      }
      setDestinationIds(hit.hubStationIds);
      if (originIds.length > 0) {
        trip.plan(index.pack, originIds, hit.hubStationIds);
      }
    },
    [destinationIds, index.pack, originIds, trip],
  );

  const handleSwap = useCallback((): void => {
    if (originIds.length === 0 || destinationIds.length === 0) {
      return;
    }
    const nextOrigin = destinationIds;
    const nextDest = originIds;
    setOriginIds(nextOrigin);
    setDestinationIds(nextDest);
    trip.plan(index.pack, nextOrigin, nextDest);
  }, [destinationIds, index.pack, originIds, trip]);

  const handleClear = useCallback((): void => {
    setOriginIds([]);
    setDestinationIds([]);
    trip.clear();
  }, [trip]);

  const activeRoute =
    trip.state.status === 'planned'
      ? trip.state.route
      : trip.state.status === 'active' ||
          trip.state.status === 'alarming' ||
          trip.state.status === 'arrived'
        ? trip.state.plan.route
        : null;

  const alarmStationId =
    trip.state.status === 'planned'
      ? (trip.state.route.stops[trip.state.alarmStopIndex]?.stationId ?? null)
      : trip.state.status === 'active' || trip.state.status === 'alarming'
        ? trip.state.plan.alarmStationId
        : null;

  const currentStationId =
    trip.state.status === 'active' || trip.state.status === 'alarming'
      ? (trip.state.plan.route.stops[trip.state.currentStopIndex]?.stationId ?? null)
      : null;

  const originLabel = labelFor(originIds);
  const destLabel = labelFor(destinationIds);
  const isTripLocked = trip.state.status === 'active' || trip.state.status === 'alarming';

  return (
    <Screen scroll={false} contentStyle={styles.screenBody}>
      <View style={styles.header}>
        <BrandLogo size={40} />
        <TourTarget id="home.search" style={styles.searchTarget}>
          <Pressable
            accessibilityRole="button"
            disabled={isTripLocked}
            onPress={() => openSearch(originIds.length === 0 ? 'origin' : 'destination')}
            style={({ pressed }) => [styles.searchBtn, pressed && styles.pressed]}
          >
            <Ionicons name="search-outline" size={18} color={palette.textMuted} />
            <Text style={styles.searchText} numberOfLines={1}>
              {t('home.searchPrompt')}
            </Text>
          </Pressable>
        </TourTarget>
        <TourTarget id="home.lang">
          <LanguagePill />
        </TourTarget>
      </View>

      <View style={styles.selectorRow}>
        <Pressable
          accessibilityRole="button"
          disabled={isTripLocked}
          onPress={() => openSearch('origin')}
          style={({ pressed }) => [
            styles.selectorPill,
            originIds.length === 0 && styles.selectorActive,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.selectorLabel} numberOfLines={1}>
            {originLabel ? `${t('home.fromPrefix')}: ${originLabel}` : t('home.pickOrigin')}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={isTripLocked}
          onPress={() => openSearch('destination')}
          style={({ pressed }) => [
            styles.selectorPill,
            originIds.length > 0 && destinationIds.length === 0 && styles.selectorActive,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.selectorLabel} numberOfLines={1}>
            {destLabel ? `${t('home.toPrefix')}: ${destLabel}` : t('home.pickDestination')}
          </Text>
        </Pressable>
      </View>

      <TourTarget id="home.map" style={styles.mapWrap}>
        <LineMap
          index={index}
          originIds={originIds}
          destinationIds={destinationIds}
          plannedRoute={activeRoute}
          alarmStationId={alarmStationId}
          currentStationId={currentStationId}
          locating={location.status === 'locating'}
          onLocatePress={isTripLocked ? undefined : handleLocatePress}
          onSelectHub={handleMapSelect}
        />
      </TourTarget>

      {trip.routeError ? <Text style={styles.errorText}>{t(trip.routeError)}</Text> : null}

      {trip.state.status === 'idle' || trip.state.status === 'cancelled' ? (
        <Text style={styles.hint}>{t('home.tapPrompt')}</Text>
      ) : (
        <TripSheet
          pack={index.pack}
          tripState={trip.state}
          nowMs={trip.nowMs}
          onStart={trip.start}
          onCancel={trip.cancel}
          onClear={handleClear}
          onSwapStations={handleSwap}
        />
      )}

      <StationSearchSheet
        visible={searchOpen}
        role={searchRole}
        index={index}
        onChangeRole={setSearchRole}
        onPick={handleSearchPick}
        onClose={() => setSearchOpen(false)}
      />

      <LocationPermissionSheet
        visible={location.explainerVisible}
        onContinue={handleConfirmLocation}
        onCancel={location.dismissExplainer}
      />

      <AlarmOverlay
        visible={trip.state.status === 'alarming'}
        plan={trip.state.status === 'alarming' ? trip.state.plan : null}
        pack={index.pack}
        vibrate={trip.alarmSettings.vibrate}
        onAcknowledge={trip.acknowledgeAlarm}
      />
    </Screen>
  );
}

/**
 * Map-first Home screen. Validates the bundled Delhi NCR rail pack on start-up and fails
 * safely to an error recovery state if invalid.
 */
export function HomeScreen(): ReactNode {
  const { state, retry } = useCityPack();
  const t = useT();

  if (state.status === 'loading') {
    return (
      <Screen>
        <LoadingState label={t('common.loading')} />
      </Screen>
    );
  }

  if (state.status === 'error') {
    return (
      <Screen>
        <ErrorState title={t('pack.errorTitle')} message={t('pack.errorBody')} onRetry={retry} />
      </Screen>
    );
  }

  return <HomeMapView index={state.index} />;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    screenBody: {
      gap: spacing.sm,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    searchTarget: {
      flex: 1,
      minWidth: 0,
    },
    searchBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      minHeight: TOUCH_TARGET,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card,
    },
    searchText: {
      flex: 1,
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    selectorRow: {
      flexDirection: 'row',
      gap: spacing.xs,
    },
    selectorPill: {
      flex: 1,
      minHeight: 38,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card,
      justifyContent: 'center',
    },
    selectorActive: {
      borderColor: c.primary,
      backgroundColor: c.cardHighlight,
    },
    selectorLabel: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.caption,
      color: c.text,
    },
    mapWrap: {
      flex: 1,
      minHeight: 240,
    },
    hint: {
      fontFamily: fonts.body,
      fontSize: typeScale.caption,
      color: c.textMuted,
      textAlign: 'center',
    },
    errorText: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.small,
      color: c.danger,
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.78,
    },
  });
