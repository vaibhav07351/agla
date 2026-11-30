import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { useLanguage } from '@/shared/i18n/LanguageProvider';
import { haptic } from '@/shared/feedback/haptics';
import { useStyles } from '@/theme/ThemeProvider';
import { TOUCH_TARGET, fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

/**
 * One-tap English / Hindi switch, shown on every screen. Its label is always the OTHER
 * language, written in that language, so someone who reads only one of them can find it.
 */
export function LanguagePill(): ReactNode {
  const { t, toggleLang } = useLanguage();
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('lang.switchA11y')}
      onPress={() => {
        haptic('tap');
        toggleLang();
      }}
      hitSlop={8}
      style={({ pressed }) => [styles.pill, pressed && styles.pressed]}
    >
      <Text style={styles.label}>{t('lang.switch')}</Text>
    </Pressable>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    pill: {
      minHeight: TOUCH_TARGET,
      paddingHorizontal: spacing.md,
      borderRadius: radii.pill,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.85,
    },
    label: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.lead,
      color: c.onPrimary,
    },
  });
