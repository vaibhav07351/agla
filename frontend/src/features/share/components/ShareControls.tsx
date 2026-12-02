import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { ShareController } from '@/features/share/hooks/use-share';
import { haptic } from '@/shared/feedback/haptics';
import { useT } from '@/shared/i18n/LanguageProvider';
import { Button } from '@/shared/ui/Button';
import { useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface ShareControlsProps {
  readonly share: ShareController;
}

/**
 * Share controls inside the trip sheet: start sharing, see that it is on, send the link
 * again or stop. Renders nothing when sharing is not possible (no API configured).
 */
export function ShareControls({ share }: ShareControlsProps): ReactNode {
  const styles = useStyles(makeStyles);
  const t = useT();
  const { state, available } = share;

  const startButton = (label: string): ReactNode => (
    <Button
      label={label}
      icon="share-social-outline"
      variant="secondary"
      size="sm"
      accessibilityLabel={t('share.buttonA11y')}
      onPress={() => {
        haptic('tap');
        share.start();
      }}
    />
  );

  switch (state.status) {
    case 'off':
      return available ? startButton(t('share.button')) : null;
    case 'starting':
      return <Button label={t('share.starting')} variant="secondary" size="sm" loading />;
    case 'failed':
      return available ? (
        <View style={styles.block}>
          <Text style={styles.error} accessibilityRole="alert">
            {t(state.errorKey)}
          </Text>
          {startButton(t('common.retry'))}
        </View>
      ) : null;
    case 'on':
      return (
        <View style={[styles.block, styles.onPanel]}>
          <View style={styles.titleRow}>
            <View style={styles.dot} />
            <Text style={styles.title}>{t('share.on')}</Text>
          </View>
          <Text style={styles.meta}>{t('share.onBody')}</Text>
          <View style={styles.actions}>
            <Button
              label={t('share.resend')}
              icon="paper-plane-outline"
              variant="secondary"
              size="sm"
              style={styles.flexOne}
              onPress={() => {
                haptic('tap');
                share.resend();
              }}
            />
            <Button
              label={t('share.stop')}
              variant="ghost"
              size="sm"
              onPress={() => {
                haptic('firm');
                share.stop();
              }}
            />
          </View>
        </View>
      );
    case 'ended': {
      const message =
        state.reason === 'arrived'
          ? t('share.endedArrived')
          : state.reason === 'stopped'
            ? t('share.endedStopped')
            : t('share.endedExpired');
      return (
        <View style={styles.block}>
          <Text style={styles.meta}>{message}</Text>
          {available ? startButton(t('share.again')) : null}
        </View>
      );
    }
  }
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    block: {
      gap: spacing.xs,
    },
    onPanel: {
      padding: spacing.sm,
      borderRadius: radii.sm,
      backgroundColor: c.successSoft,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: radii.pill,
      backgroundColor: c.success,
    },
    title: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.body,
      color: c.text,
    },
    meta: {
      fontFamily: fonts.body,
      fontSize: typeScale.small,
      color: c.textMuted,
    },
    error: {
      fontFamily: fonts.bodyMedium,
      fontSize: typeScale.small,
      color: c.danger,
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
  });
