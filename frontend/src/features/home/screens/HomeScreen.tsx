import { Ionicons } from '@expo/vector-icons';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { useCityPack } from '@/features/cities/hooks/use-city-pack';
import type { CityIndex, StationSearchHit } from '@/features/cities/types';
import { useJourneySelection } from '@/features/home/hooks/use-journey-selection';
import { useLocateOrigin } from '@/features/home/hooks/use-locate-origin';
import { LocationPermissionSheet } from '@/features/location/components/LocationPermissionSheet';
import { useCurrentLocation } from '@/features/location/hooks/use-current-location';
import { LineMap } from '@/features/map/components/LineMap';
import { ShareControls } from '@/features/share/components/ShareControls';
import { useShare } from '@/features/share/hooks/use-share';
import { StationSearchSheet, type PickRole } from '@/features/map/components/StationSearchSheet';
import { TourTarget } from '@/features/tour/components/TourTarget';
import { useFirstRunTour } from '@/features/tour/hooks/use-tour';
import { AlarmOverlay } from '@/features/trip/components/AlarmOverlay';
import { TripSheet } from '@/features/trip/components/TripSheet';
import { useTrip } from '@/features/trip/hooks/use-trip';
import { haptic } from '@/shared/feedback/haptics';
import { useKeepScreenOn } from '@/shared/hooks/use-keep-screen-on';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { ErrorState } from '@/shared/ui/ErrorState';
import { LanguagePill } from '@/shared/ui/LanguagePill';
import { LoadingState } from '@/shared/ui/LoadingState';
import { Screen } from '@/shared/ui/Screen';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

function HomeMapView({ index }: { readonly index: CityIndex }): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();
  const trip = useTrip();
  const share = useShare(trip.state, index.pack.version);
  const location = useCurrentLocation();
  const journey = useJourneySelection(index, trip);
  const { originIds, destinationIds } = journey;
  const { view } = trip;
  const isTripLocked = view.locked;
  const locator = useLocateOrigin(index, location, journey, isTripLocked);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchRole, setSearchRole] = useState<PickRole>('origin');

  useFirstRunTour(true, false);
  // The step 1 alarm is an in-app timer: keep the screen on during a trip so it can ring.
  useKeepScreenOn(isTripLocked, 'trip');

  const labelFor = (ids: readonly string[]): string | null => {
    const firstId = ids[0];
    return firstId ? (index.pack.stations[firstId]?.name[lang] ?? null) : null;
  };

  const openSearch = useCallback((role: PickRole): void => {
    haptic('tap');
    setSearchRole(role);
    setSearchOpen(true);
  }, []);

  const handleMapSelect = useCallback(
    (hubStationIds: readonly string[]): void => {
      if (!isTripLocked) {
        journey.selectFromMap(hubStationIds);
      }
    },
    [isTripLocked, journey],
  );

  const handleSearchPick = useCallback(
    (role: PickRole, hit: StationSearchHit): void => {
      setSearchOpen(false);
      if (role === 'origin') {
        journey.setOrigin(hit.hubStationIds);
      } else {
        journey.setDestination(hit.hubStationIds);
      }
    },
    [journey],
  );

  const originLabel = labelFor(originIds);
  const destLabel = labelFor(destinationIds);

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
          plannedRoute={view.route}
          alarmStationId={view.alarmStationId}
          currentStationId={view.currentStationId}
          locating={location.status === 'locating'}
          onLocatePress={isTripLocked ? undefined : locator.locate}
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
          onClear={journey.clear}
          onSwapStations={journey.swap}
          tripSlot={<ShareControls share={share} />}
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
        onContinue={locator.confirmPermission}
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
