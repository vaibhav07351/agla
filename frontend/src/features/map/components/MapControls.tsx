import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { haptic } from '@/shared/feedback/haptics';
import { useT } from '@/shared/i18n/LanguageProvider';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface MapControlsProps {
  readonly locating: boolean;
  /** Omitted while a trip is running: the origin cannot change mid-trip. */
  readonly onLocatePress?: () => void;
  readonly onZoomIn: () => void;
  readonly onZoomOut: () => void;
  readonly onReset: () => void;
}

/** Floating map buttons (locate, zoom, reset) and the From / To / Alarm legend. */
export function MapControls({
  locating,
  onLocatePress,
  onZoomIn,
  onZoomOut,
  onReset,
}: MapControlsProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();

  return (
    <>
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
          onPress={onZoomIn}
          style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
        >
          <Ionicons name="add" size={20} color={palette.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('map.zoomOut')}
          onPress={onZoomOut}
          style={({ pressed }) => [styles.controlBtn, pressed && styles.pressed]}
        >
          <Ionicons name="remove" size={20} color={palette.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('map.reset')}
          onPress={onReset}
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
    </>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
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
