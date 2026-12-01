import { useCallback, useMemo, useRef, useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { RouteBounds } from '@/features/map/utils/map-geometry';

const MIN_SCALE = 1;
const MAX_SCALE = 5;
const ZOOM_STEP = 1.45;
const ANIM_MS = 220;
const VIEWBOX_SIZE = 1000;

function clamp(value: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, value));
}

/** How far the map may be dragged at a zoom level: more room the further you zoom in. */
function panLimit(scale: number): number {
  'worklet';
  return (scale - 1) * 260 + 80;
}

export interface MapTapPoint {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

/**
 * Interactive pan/pinch, tap-projection, auto-fit, and button-zoom controller for the
 * schematic rail map. Uses Reanimated transforms and respects reduce-motion.
 */
export function useMapViewport(onMapTap?: (point: MapTapPoint) => void) {
  const reduceMotion = useReducedMotion();
  const [zoomFactor, setZoomFactor] = useState(1);
  const sizeRef = useRef({ width: 0, height: 0 });
  const tapHandlerRef = useRef(onMapTap);
  tapHandlerRef.current = onMapTap;

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);

  const onLayout = useCallback((event: LayoutChangeEvent): void => {
    const { width, height } = event.nativeEvent.layout;
    sizeRef.current = { width, height };
  }, []);

  const handleTapOnJs = useCallback(
    (tapX: number, tapY: number, currentScale: number, tx: number, ty: number): void => {
      const handler = tapHandlerRef.current;
      if (!handler) {
        return;
      }
      const { width, height } = sizeRef.current;
      if (width <= 0 || height <= 0) {
        return;
      }
      const localX = width / 2 + (tapX - width / 2 - tx) / currentScale;
      const localY = height / 2 + (tapY - height / 2 - ty) / currentScale;
      const svgScale = Math.min(width, height) / VIEWBOX_SIZE;
      const padX = (width - VIEWBOX_SIZE * svgScale) / 2;
      const padY = (height - VIEWBOX_SIZE * svgScale) / 2;
      handler({
        x: (localX - padX) / svgScale,
        y: (localY - padY) / svgScale,
        scale: currentScale,
      });
    },
    [],
  );

  const animateTo = useCallback(
    (nextScale: number, targetX: number, targetY: number): void => {
      let nextX = targetX;
      let nextY = targetY;
      const clamped = Math.max(MIN_SCALE, Math.min(MAX_SCALE, nextScale));
      // Keep the pan inside the limit of the new zoom, or zooming out leaves the map off-screen.
      const limit = panLimit(clamped);
      nextX = clamp(nextX, -limit, limit);
      nextY = clamp(nextY, -limit, limit);
      setZoomFactor(clamped);
      savedScale.value = clamped;
      savedX.value = nextX;
      savedY.value = nextY;
      if (reduceMotion) {
        scale.value = clamped;
        translateX.value = nextX;
        translateY.value = nextY;
      } else {
        scale.value = withTiming(clamped, { duration: ANIM_MS });
        translateX.value = withTiming(nextX, { duration: ANIM_MS });
        translateY.value = withTiming(nextY, { duration: ANIM_MS });
      }
    },
    [reduceMotion, savedScale, savedX, savedY, scale, translateX, translateY],
  );

  const fitBounds = useCallback(
    (bounds: RouteBounds): void => {
      const { width, height } = sizeRef.current;
      if (width <= 0 || height <= 0) {
        return;
      }
      const span = Math.max(
        180,
        Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 1.45,
      );
      const nextScale = Math.max(MIN_SCALE, Math.min(3.5, VIEWBOX_SIZE / span));
      const cx = (bounds.minX + bounds.maxX) / 2;
      const cy = (bounds.minY + bounds.maxY) / 2;
      const svgScale = Math.min(width, height) / VIEWBOX_SIZE;
      const screenX = (width - VIEWBOX_SIZE * svgScale) / 2 + cx * svgScale;
      const screenY = (height - VIEWBOX_SIZE * svgScale) / 2 + cy * svgScale;
      const limit = panLimit(nextScale);
      const nextX = Math.max(-limit, Math.min(limit, -(screenX - width / 2) * nextScale));
      const nextY = Math.max(-limit, Math.min(limit, -(screenY - height / 2) * nextScale));
      animateTo(nextScale, nextX, nextY);
    },
    [animateTo],
  );

  const zoomIn = useCallback((): void => {
    animateTo(savedScale.value * ZOOM_STEP, savedX.value, savedY.value);
  }, [animateTo, savedScale, savedX, savedY]);

  const zoomOut = useCallback((): void => {
    const next = Math.max(MIN_SCALE, savedScale.value / ZOOM_STEP);
    if (next <= MIN_SCALE + 0.05) {
      animateTo(1, 0, 0);
    } else {
      animateTo(next, savedX.value, savedY.value);
    }
  }, [animateTo, savedScale, savedX, savedY]);

  const reset = useCallback((): void => {
    animateTo(1, 0, 0);
  }, [animateTo]);

  const gesture = useMemo(() => {
    const tap = Gesture.Tap()
      .maxDistance(8)
      .onEnd((e, success) => {
        if (success) {
          scheduleOnRN(handleTapOnJs, e.x, e.y, scale.value, translateX.value, translateY.value);
        }
      });

    const pan = Gesture.Pan()
      .minDistance(6)
      .onStart(() => {
        savedX.value = translateX.value;
        savedY.value = translateY.value;
      })
      .onUpdate((e) => {
        const limit = panLimit(scale.value);
        translateX.value = clamp(savedX.value + e.translationX, -limit, limit);
        translateY.value = clamp(savedY.value + e.translationY, -limit, limit);
      })
      .onEnd(() => {
        savedX.value = translateX.value;
        savedY.value = translateY.value;
      });

    const pinch = Gesture.Pinch()
      .onStart(() => {
        savedScale.value = scale.value;
      })
      .onUpdate((e) => {
        scale.value = clamp(savedScale.value * e.scale, MIN_SCALE, MAX_SCALE);
      })
      .onEnd(() => {
        savedScale.value = scale.value;
        // Pinching out shrinks the pan limit: pull the map back inside it.
        const limit = panLimit(scale.value);
        const x = clamp(translateX.value, -limit, limit);
        const y = clamp(translateY.value, -limit, limit);
        if (x !== translateX.value || y !== translateY.value) {
          translateX.value = reduceMotion ? x : withTiming(x, { duration: ANIM_MS });
          translateY.value = reduceMotion ? y : withTiming(y, { duration: ANIM_MS });
        }
        savedX.value = x;
        savedY.value = y;
        scheduleOnRN(setZoomFactor, scale.value);
      });

    return Gesture.Race(tap, Gesture.Simultaneous(pan, pinch));
  }, [handleTapOnJs, reduceMotion, savedScale, savedX, savedY, scale, translateX, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
    ],
  }));

  return {
    gesture,
    onLayout,
    animatedStyle,
    zoomFactor,
    fitBounds,
    zoomIn,
    zoomOut,
    reset,
  };
}
