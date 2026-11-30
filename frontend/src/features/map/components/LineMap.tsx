import { Ionicons } from '@expo/vector-icons';
import { useCallback, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import Svg, { Circle, G, Line as SvgLine, Polyline, Text as SvgText } from 'react-native-svg';

import type { CityIndex, PlannedRoute } from '@/features/cities/types';
import { useMapViewport, type MapTapPoint } from '@/features/map/hooks/use-map-viewport';
import { haptic } from '@/shared/feedback/haptics';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface LineMapProps {
  readonly index: CityIndex;
  readonly originIds: readonly string[];
  readonly destinationIds: readonly string[];
  readonly plannedRoute: PlannedRoute | null;
  readonly alarmStationId: string | null;
  readonly currentStationId: string | null;
  readonly onSelectHub: (hubStationIds: readonly string[]) => void;
}

interface HubNode {
  readonly key: string;
  readonly stationIds: readonly string[];
  readonly x: number;
  readonly y: number;
  readonly color: string;
  readonly label: string;
  readonly isInterchange: boolean;
}

export function LineMap({
  index,
  originIds,
  destinationIds,
  plannedRoute,
  alarmStationId,
  currentStationId,
  onSelectHub,
}: LineMapProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();
  const { pack, hubByStation, lineByStation } = index;

  const originSet = useMemo(() => new Set(originIds), [originIds]);
  const destSet = useMemo(() => new Set(destinationIds), [destinationIds]);

  const routeStationSet = useMemo(
    () => new Set(plannedRoute?.stops.map((s) => s.stationId) ?? []),
    [plannedRoute],
  );

  const hubNodes = useMemo((): HubNode[] => {
    const seen = new Set<string>();
    const nodes: HubNode[] = [];
    for (const [stationId, station] of Object.entries(pack.stations)) {
      const hubIds = hubByStation.get(stationId) ?? [stationId];
      const hubKey = [...hubIds].sort().join('|');
      if (seen.has(hubKey)) {
        continue;
      }
      seen.add(hubKey);
      const line = lineByStation.get(stationId);
      nodes.push({
        key: hubKey,
        stationIds: hubIds,
        x: station.map.x,
        y: station.map.y,
        color: line?.color ?? palette.primary,
        label: station.name[lang],
        isInterchange: hubIds.length > 1,
      });
    }
    return nodes;
  }, [hubByStation, lang, lineByStation, pack.stations, palette.primary]);

  const handleMapTap = useCallback(
    (point: MapTapPoint): void => {
      const maxDist = 28 / Math.max(1, point.scale);
      const maxDistSq = maxDist * maxDist;
      let nearest: HubNode | null = null;
      let bestSq = maxDistSq;

      for (const hub of hubNodes) {
        const dx = hub.x - point.x;
        const dy = hub.y - point.y;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestSq) {
          bestSq = distSq;
          nearest = hub;
        }
      }
      if (nearest) {
        haptic('tap');
        onSelectHub(nearest.stationIds);
      }
    },
    [hubNodes, onSelectHub],
  );

  const viewport = useMapViewport(handleMapTap);

  const routeLegs = useMemo(() => {
    if (!plannedRoute || plannedRoute.stops.length < 2) {
      return [];
    }
    const legs: Array<{ color: string; points: string }> = [];
    let currentLineId = plannedRoute.stops[0]!.lineId;
    let pts: string[] = [];

    for (const stop of plannedRoute.stops) {
      const st = pack.stations[stop.stationId];
      if (!st) continue;
      if (stop.lineId !== currentLineId) {
        if (pts.length >= 2) {
          const lineColor =
            pack.lines.find((l) => l.id === currentLineId)?.color ?? palette.primary;
          legs.push({ color: lineColor, points: pts.join(' ') });
        }
        currentLineId = stop.lineId;
        pts = [`${st.map.x},${st.map.y}`];
      } else {
        pts.push(`${st.map.x},${st.map.y}`);
      }
    }
    if (pts.length >= 2) {
      const lineColor = pack.lines.find((l) => l.id === currentLineId)?.color ?? palette.primary;
      legs.push({ color: lineColor, points: pts.join(' ') });
    }
    return legs;
  }, [pack.lines, pack.stations, palette.primary, plannedRoute]);

  const linePolylines = useMemo(
    () =>
      pack.lines.map((line) => ({
        id: line.id,
        color: line.color,
        points: line.stations
          .map((id) => pack.stations[id])
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
          .map((s) => `${s.map.x},${s.map.y}`)
          .join(' '),
      })),
    [pack.lines, pack.stations],
  );

  const hasRoute = plannedRoute !== null;
  const showAllHubLabels = viewport.zoomFactor >= 2.1;

  return (
    <View style={styles.container} onLayout={viewport.onLayout}>
      <GestureDetector gesture={viewport.gesture}>
        <Animated.View style={[styles.canvas, viewport.animatedStyle]}>
          <Svg viewBox="0 0 1000 1000" style={styles.svg}>
            {linePolylines.map((line) => (
              <Polyline
                key={line.id}
                points={line.points}
                fill="none"
                stroke={line.color}
                strokeWidth={hasRoute ? 4 : 5.5}
                strokeOpacity={hasRoute ? 0.25 : 0.9}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {plannedRoute?.transfers.map((tr) => {
              const a = pack.stations[tr.fromStationId];
              const b = pack.stations[tr.toStationId];
              if (!a || !b || (a.map.x === b.map.x && a.map.y === b.map.y)) {
                return null;
              }
              return (
                <SvgLine
                  key={`${tr.fromStationId}-${tr.toStationId}`}
                  x1={a.map.x}
                  y1={a.map.y}
                  x2={b.map.x}
                  y2={b.map.y}
                  stroke={palette.text}
                  strokeWidth={4}
                  strokeDasharray="6 5"
                />
              );
            })}

            {routeLegs.map((leg, i) => (
              <G key={`leg-${i}`}>
                <Polyline
                  points={leg.points}
                  fill="none"
                  stroke={palette.bg}
                  strokeWidth={13}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Polyline
                  points={leg.points}
                  fill="none"
                  stroke={leg.color}
                  strokeWidth={8.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </G>
            ))}

            {hubNodes.map((hub) => {
              const isOrigin = hub.stationIds.some((id) => originSet.has(id));
              const isDest = hub.stationIds.some((id) => destSet.has(id));
              const isAlarm = alarmStationId !== null && hub.stationIds.includes(alarmStationId);
              const isCurrent =
                currentStationId !== null && hub.stationIds.includes(currentStationId);
              const onRoute = hub.stationIds.some((id) => routeStationSet.has(id));
              const dimNode = hasRoute && !onRoute && !isOrigin && !isDest;

              const radius = isOrigin || isDest || isCurrent ? 10 : hub.isInterchange ? 6.5 : 4;
              const fill = isCurrent
                ? palette.text
                : isDest
                  ? palette.primary
                  : isOrigin
                    ? palette.success
                    : hub.isInterchange
                      ? palette.bgElevated
                      : hub.color;
              const stroke = isAlarm
                ? palette.danger
                : isOrigin || isDest
                  ? palette.text
                  : hub.isInterchange
                    ? palette.text
                    : palette.bgElevated;

              const showLabel =
                isOrigin ||
                isDest ||
                isAlarm ||
                isCurrent ||
                (showAllHubLabels && hub.isInterchange);

              return (
                <G key={hub.key} opacity={dimNode ? 0.3 : 1}>
                  <Circle
                    cx={hub.x}
                    cy={hub.y}
                    r={radius}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={
                      isAlarm ? 3.5 : hub.isInterchange || isOrigin || isDest ? 2.5 : 1.2
                    }
                  />
                  {showLabel ? (
                    <G>
                      <SvgText
                        x={hub.x + 12}
                        y={hub.y + 4}
                        fontSize={isOrigin || isDest || isCurrent ? 20 : 15}
                        fontWeight="bold"
                        fill={palette.bg}
                        stroke={palette.bg}
                        strokeWidth={4}
                      >
                        {hub.label}
                      </SvgText>
                      <SvgText
                        x={hub.x + 12}
                        y={hub.y + 4}
                        fontSize={isOrigin || isDest || isCurrent ? 20 : 15}
                        fontWeight="bold"
                        fill={palette.text}
                      >
                        {hub.label}
                      </SvgText>
                    </G>
                  ) : null}
                </G>
              );
            })}
          </Svg>
        </Animated.View>
      </GestureDetector>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('map.zoomIn')}
          onPress={viewport.zoomIn}
          style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={20} color={palette.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('map.zoomOut')}
          onPress={viewport.zoomOut}
          style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
        >
          <Ionicons name="remove" size={20} color={palette.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('map.reset')}
          onPress={viewport.reset}
          style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
        >
          <Ionicons name="scan-outline" size={18} color={palette.text} />
        </Pressable>
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.success }]} />
          <Text style={styles.legendText}>{t('map.from')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: palette.primary }]} />
          <Text style={styles.legendText}>{t('map.to')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, styles.alarmRing]} />
          <Text style={styles.legendText}>{t('map.alarmDot')}</Text>
        </View>
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      minHeight: 240,
      backgroundColor: c.card,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: c.border,
      overflow: 'hidden',
    },
    canvas: {
      flex: 1,
    },
    svg: {
      width: '100%',
      height: '100%',
    },
    controls: {
      position: 'absolute',
      right: spacing.sm,
      bottom: spacing.sm,
      gap: spacing.xs,
    },
    controlBtn: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      borderRadius: radii.sm,
      backgroundColor: c.bgElevated,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.75,
    },
    legend: {
      position: 'absolute',
      left: spacing.sm,
      bottom: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: c.bgElevated,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: c.border,
      paddingHorizontal: spacing.sm,
      paddingVertical: 5,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    legendDot: {
      width: 9,
      height: 9,
      borderRadius: radii.pill,
    },
    alarmRing: {
      borderWidth: 2,
      borderColor: c.danger,
      backgroundColor: c.bgElevated,
    },
    legendText: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.caption,
      color: c.textMuted,
    },
  });
