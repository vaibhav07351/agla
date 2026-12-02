import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { CityPack } from '@/features/cities/types';
import { TourTarget } from '@/features/tour/components/TourTarget';
import type { TripState } from '@/features/trip/types';
import { haptic } from '@/shared/feedback/haptics';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { Button } from '@/shared/ui/Button';
import { Card } from '@/shared/ui/Card';
import { Chip } from '@/shared/ui/Chip';
import { KeyValueRow } from '@/shared/ui/KeyValueRow';
import { formatClockTime, minutesLeft } from '@/shared/utils/datetime';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface TripSheetProps {
  readonly pack: CityPack;
  readonly tripState: TripState;
  readonly nowMs: number;
  readonly onStart: () => void;
  readonly onCancel: () => void;
  readonly onClear: () => void;
  readonly onSwapStations?: () => void;
  /** Extra controls for a trip under way or just finished (the share controls). */
  readonly tripSlot?: ReactNode;
}

/**
 * Compact bottom panel showing the planned route or live timetable progress and backup alarm.
 */
export function TripSheet({
  pack,
  tripState,
  nowMs,
  onStart,
  onCancel,
  onClear,
  onSwapStations,
  tripSlot,
}: TripSheetProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();

  const stationName = (id: string): string => pack.stations[id]?.name[lang] ?? id;

  if (tripState.status === 'planned') {
    const { route, alarmStopIndex } = tripState;
    const alarmStop = route.stops[alarmStopIndex]!;
    const arriveClock = formatClockTime(new Date(nowMs + route.totalSeconds * 1000).toISOString());
    const alarmClock = formatClockTime(
      new Date(nowMs + alarmStop.elapsedSeconds * 1000).toISOString(),
    );
    const totalMins = minutesLeft(route.totalSeconds);

    return (
      <Card style={styles.sheet} tone="raised">
        <View style={styles.topRow}>
          <View style={styles.titleBlock}>
            <Text style={styles.heading} numberOfLines={1}>
              {t('trip.toStation', { station: stationName(route.destinationStationId) })}
            </Text>
            <Text style={styles.meta} numberOfLines={1}>
              {t('trip.fromStation', { station: stationName(route.originStationId) })}
            </Text>
          </View>
          {onSwapStations ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('trip.swapA11y')}
              onPress={() => {
                haptic('tap');
                onSwapStations();
              }}
              style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}
            >
              <Ionicons name="swap-vertical" size={18} color={palette.text} />
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.summary}>
          {t('trip.summaryLine', { time: arriveClock, mins: totalMins, stops: route.stopCount })}
        </Text>

        <View style={styles.badges}>
          <Chip
            label={t('trip.alarmEarlyChip', {
              station: stationName(alarmStop.stationId),
              time: alarmClock,
            })}
            selected
          />
          {route.transfers.length > 0 ? (
            <Chip
              label={
                route.hasSeparateTicketTransfer
                  ? t('trip.separateTicketCount', { n: route.transfers.length })
                  : t('trip.sameTicketCount', { n: route.transfers.length })
              }
            />
          ) : null}
        </View>

        <View style={styles.actions}>
          <Button
            label={t('trip.start')}
            icon="alarm-outline"
            style={styles.flexOne}
            onPress={() => {
              haptic('light');
              onStart();
            }}
          />
          <Button
            label={t('common.cancel')}
            variant="secondary"
            size="md"
            onPress={() => {
              haptic('tap');
              onClear();
            }}
          />
        </View>
      </Card>
    );
  }

  if (tripState.status === 'active' || tripState.status === 'alarming') {
    const { plan, currentStopIndex, estimateSource } = tripState;
    const currentStop = plan.route.stops[currentStopIndex]!;
    const nextStop = plan.route.stops[currentStopIndex + 1];
    const remainingSeconds = Math.max(0, Math.round((plan.arriveAtMs - nowMs) / 1000));
    const arriveClock = formatClockTime(new Date(plan.arriveAtMs).toISOString());
    const alarmClock = formatClockTime(new Date(plan.alarmAtMs).toISOString());
    const isGpsLive = estimateSource === 'gps';

    return (
      <Card style={styles.sheet} tone="highlight">
        <TourTarget id="trip.status">
          <View style={styles.topRow}>
            <View style={styles.titleBlock}>
              <View style={styles.statusRow}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: isGpsLive ? palette.live : palette.estimated },
                  ]}
                />
                <Text style={[styles.kicker, isGpsLive ? styles.kickerLive : null]}>
                  {isGpsLive ? t('trip.liveGpsStatus') : t('trip.estimatedStatus')}
                </Text>
              </View>
              <Text style={styles.heading} numberOfLines={1}>
                {stationName(currentStop.stationId)}
              </Text>
              {nextStop ? (
                <Text style={styles.meta} numberOfLines={1}>
                  {t('trip.nextStop', { station: stationName(nextStop.stationId) })}
                </Text>
              ) : null}
            </View>
          </View>
        </TourTarget>

        <KeyValueRow
          label={t('trip.arriveLabel', { time: arriveClock })}
          value={t('trip.minLeft', { mins: minutesLeft(remainingSeconds) })}
        />

        <TourTarget id="trip.alarm">
          <KeyValueRow
            label={t('trip.alarmLabel')}
            value={`${stationName(plan.alarmStationId)} (${alarmClock})`}
          />
        </TourTarget>

        {/* Step 1 alarm is an in-app timer; the background alarm arrives with the station engine. */}
        <Text style={styles.meta}>{t('trip.keepOpen')}</Text>

        {tripSlot}

        <Button
          label={t('trip.end')}
          variant="danger"
          size="sm"
          onPress={() => {
            haptic('firm');
            onCancel();
          }}
        />
      </Card>
    );
  }

  if (tripState.status === 'arrived') {
    const destName = stationName(tripState.plan.route.destinationStationId);
    return (
      <Card style={styles.sheet} tone="highlight">
        <Text style={styles.heading}>{t('trip.arrivedTitle', { station: destName })}</Text>
        {tripSlot}
        <Button
          label={t('trip.newTrip')}
          onPress={() => {
            haptic('tap');
            onClear();
          }}
        />
      </Card>
    );
  }

  return null;
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    sheet: {
      gap: spacing.sm,
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    titleBlock: {
      flex: 1,
      gap: 2,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: radii.pill,
    },
    kicker: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.label,
      letterSpacing: 1,
      textTransform: 'uppercase',
      color: c.primaryText,
    },
    kickerLive: {
      color: c.live,
    },
    heading: {
      fontFamily: fonts.display,
      fontSize: typeScale.title2,
      color: c.text,
    },
    meta: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    summary: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.bodyLarge,
      color: c.text,
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    flexOne: {
      flex: 1,
    },
    iconBtn: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.75,
    },
  });
