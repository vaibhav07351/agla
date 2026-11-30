import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { haptic } from '@/shared/feedback/haptics';
import { useT } from '@/shared/i18n/LanguageProvider';
import { BottomSheet } from '@/shared/ui/BottomSheet';
import { Button } from '@/shared/ui/Button';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface LocationPermissionSheetProps {
  readonly visible: boolean;
  readonly onContinue: () => void;
  readonly onCancel: () => void;
}

/**
 * In-app permission explanation shown before requesting OS/browser location access
 * (docs/security.md section 3.6).
 */
export function LocationPermissionSheet({
  visible,
  onContinue,
  onCancel,
}: LocationPermissionSheetProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();

  return (
    <BottomSheet visible={visible} title={t('location.explainerTitle')} onClose={onCancel}>
      <View style={styles.iconRow}>
        <View style={styles.iconBadge}>
          <Ionicons name="navigate" size={24} color={palette.onPrimary} />
        </View>
        <Text style={styles.body}>{t('location.explainerBody')}</Text>
      </View>
      <Text style={styles.privacy}>{t('location.explainerPrivacy')}</Text>
      <View style={styles.actions}>
        <Button
          label={t('location.allowCta')}
          icon="locate"
          style={styles.flexOne}
          onPress={() => {
            haptic('light');
            onContinue();
          }}
        />
        <Button
          label={t('common.cancel')}
          variant="secondary"
          onPress={() => {
            haptic('tap');
            onCancel();
          }}
        />
      </View>
    </BottomSheet>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    iconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
    },
    iconBadge: {
      width: 48,
      height: 48,
      borderRadius: radii.pill,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    body: {
      flex: 1,
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.bodyLarge,
      lineHeight: 22,
      color: c.text,
    },
    privacy: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      lineHeight: 19,
      color: c.textMuted,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    flexOne: {
      flex: 1,
    },
  });
