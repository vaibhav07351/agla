import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import Svg, { Circle, G, Line as SvgLine, Polyline, Text as SvgText } from 'react-native-svg';

import type { CityIndex, PlannedRoute } from '@/features/cities/types';
import { useMapViewport, type MapTapPoint } from '@/features/map/hooks/use-map-viewport';
import {
  boxesOverlap,
  buildHubNodes,
  computeRouteLegs,
  estimateLabelBox,
  type HubNode,
  type LabelBox,
  type LabelCandidate,
} from '@/features/map/utils/map-geometry';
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
  readonly locating?: boolean;
  readonly onLocatePress?: () => void;
  readonly onSelectHub: (hubStationIds: readonly string[]) => void;
}

export function LineMap({
  index,
  originIds,
  destinationIds,
  plannedRoute,
  alarmStationId,
  currentStationId,
  locating = false,
  onLocatePress,
  onSelectHub,
}: LineMapProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();
  const { pack } = index;

  const originSet = useMemo(() => new Set(originIds), [originIds]);
  const destSet = useMemo(() => new Set(destinationIds), [destinationIds]);

  const routeStationSet = useMemo(
    () => new Set(plannedRoute?.stops.map((s) => s.stationId) ?? []),
    [plannedRoute],
  );

  const hubNodes = useMemo(
    () => buildHubNodes(index, lang, palette.primary),
    [index, lang, palette.primary],
  );

  const { legs: routeLegs, bounds: routeBounds } = useMemo(
    () => computeRouteLegs(index, plannedRoute, palette.primary),
    [index, palette.primary, plannedRoute],
  );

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
  const { fitBounds, reset } = viewport;
  const lastRouteKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const routeKey = plannedRoute
      ? `${plannedRoute.originStationId}->${plannedRoute.destinationStationId}`
      : null;
    if (routeKey && routeKey !== lastRouteKeyRef.current && routeBounds) {
      lastRouteKeyRef.current = routeKey;
      fitBounds(routeBounds);
    } else if (!routeKey && lastRouteKeyRef.current !== null) {
      lastRouteKeyRef.current = null;
      reset();
    }
  }, [fitBounds, plannedRoute, reset, routeBounds]);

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
  const mutedLineColor = palette.isDark ? palette.borderStrong : '#9CA3AF';
  const showAllLabels = hasRoute ? viewport.zoomFactor >= 2.2 : viewport.zoomFactor >= 1.35;
  const zoomTextScale = 1 / Math.pow(Math.max(1, viewport.zoomFactor), 0.55);

  const { sortedNodes, labelPlacementByKey, fontSizeByKey } = useMemo(() => {
    const priorityOf = (hub: HubNode): number => {
      const isPin =
        hub.stationIds.some((id) => originSet.has(id) || destSet.has(id)) ||
        (alarmStationId !== null && hub.stationIds.includes(alarmStationId)) ||
        (currentStationId !== null && hub.stationIds.includes(currentStationId));
      if (isPin) return 4;
      if (hub.stationIds.some((id) => routeStationSet.has(id))) return 3;
      if (hub.isInterchange) return 2;
      return 1;
    };

    // Draw background nodes first, active route nodes last so active route stays on top.
    const sorted = [...hubNodes].sort((a, b) => priorityOf(a) - priorityOf(b));
    // Place labels in descending priority so important stations never lose to background clutter.
    const labelOrder = [...hubNodes].sort((a, b) => priorityOf(b) - priorityOf(a));
    const placedBoxes: LabelBox[] = [];
    const placements = new Map<string, LabelCandidate>();
    const fontSizes = new Map<string, number>();

    for (const hub of labelOrder) {
      const p = priorityOf(hub);
      const wantLabel = p >= 3 || showAllLabels;
      if (!wantLabel) {
        continue;
      }
      const baseSize = p === 4 ? 13 : p === 3 ? 10 : 7.8;
      const fontSize = Math.max(4.5, Math.round(baseSize * zoomTextScale * 10) / 10);
      let picked: LabelCandidate | null = null;

      for (const cand of hub.placements) {
        const box = estimateLabelBox(hub.x, hub.y, hub.label, fontSize, cand);
        if (!placedBoxes.some((existing) => boxesOverlap(existing, box))) {
          picked = cand;
          placedBoxes.push(box);
          break;
        }
      }
      if (!picked && p === 4) {
        picked = hub.placements[0]!;
        placedBoxes.push(estimateLabelBox(hub.x, hub.y, hub.label, fontSize, picked));
      }
      if (picked) {
        placements.set(hub.key, picked);
        fontSizes.set(hub.key, fontSize);
      }
    }

    return { sortedNodes: sorted, labelPlacementByKey: placements, fontSizeByKey: fontSizes };
  }, [
    alarmStationId,
    currentStationId,
    destSet,
    hubNodes,
    originSet,
    routeStationSet,
    showAllLabels,
    zoomTextScale,
  ]);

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
                stroke={hasRoute ? mutedLineColor : line.color}
                strokeWidth={hasRoute ? 3 : 4.2}
                strokeOpacity={hasRoute ? 0.65 : 0.9}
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
                  strokeWidth={3.5}
                  strokeDasharray="6 4"
                />
              );
            })}

            {routeLegs.map((leg, i) => (
              <G key={`leg-${i}`}>
                <Polyline
                  points={leg.points}
                  fill="none"
                  stroke={palette.bg}
                  strokeWidth={11}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Polyline
                  points={leg.points}
                  fill="none"
                  stroke={leg.color}
                  strokeWidth={6.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </G>
            ))}

            {sortedNodes.map((hub) => {
              const isOrigin = hub.stationIds.some((id) => originSet.has(id));
              const isDest = hub.stationIds.some((id) => destSet.has(id));
              const isAlarm = alarmStationId !== null && hub.stationIds.includes(alarmStationId);
              const isCurrent =
                currentStationId !== null && hub.stationIds.includes(currentStationId);
              const onRoute = hub.stationIds.some((id) => routeStationSet.has(id));

              const radius =
                isOrigin || isDest || isCurrent
                  ? 7.5
                  : onRoute
                    ? 4.6
                    : hub.isInterchange
                      ? 4.4
                      : 2.8;
              const fill = isCurrent
                ? palette.text
                : isDest
                  ? palette.primary
                  : isOrigin
                    ? palette.success
                    : palette.bgElevated;
              const stroke = isAlarm
                ? palette.danger
                : isOrigin || isDest || isCurrent
                  ? palette.text
                  : hasRoute && !onRoute
                    ? mutedLineColor
                    : hub.isInterchange
                      ? palette.text
                      : hub.color;
              const strokeWidth = isAlarm
                ? 3
                : isOrigin || isDest || isCurrent
                  ? 2.2
                  : onRoute
                    ? 2
                    : 1.4;

              const labelPos = labelPlacementByKey.get(hub.key);
              const fontSize = fontSizeByKey.get(hub.key) ?? 9;

              return (
                <G key={hub.key}>
                  <Circle
                    cx={hub.x}
                    cy={hub.y}
                    r={radius}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={strokeWidth}
                  />
                  {hub.isInterchange && !isOrigin && !isDest && !isCurrent ? (
                    <Circle
                      cx={hub.x}
                      cy={hub.y}
                      r={1.8}
                      fill={hasRoute && !onRoute ? mutedLineColor : palette.text}
                    />
                  ) : null}
                  {labelPos ? (
                    <G>
                      <SvgText
                        x={hub.x + labelPos.dx}
                        y={hub.y + labelPos.dy}
                        fontSize={fontSize}
                        fontWeight={isOrigin || isDest || isCurrent ? 'bold' : 'normal'}
                        textAnchor={labelPos.anchor}
                        fill={palette.bg}
                        stroke={palette.bg}
                        strokeWidth={3.5}
                      >
                        {hub.label}
                      </SvgText>
                      <SvgText
                        x={hub.x + labelPos.dx}
                        y={hub.y + labelPos.dy}
                        fontSize={fontSize}
                        fontWeight={isOrigin || isDest || isCurrent ? 'bold' : 'normal'}
                        textAnchor={labelPos.anchor}
                        fill={hasRoute && !onRoute ? palette.textMuted : palette.text}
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
        {onLocatePress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('map.locate')}
            disabled={locating}
            onPress={() => {
              haptic('tap');
              onLocatePress();
            }}
            style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
          >
            {locating ? (
              <ActivityIndicator size="small" color={palette.primary} />
            ) : (
              <Ionicons name="locate" size={20} color={palette.primaryText} />
            )}
          </Pressable>
        ) : null}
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
