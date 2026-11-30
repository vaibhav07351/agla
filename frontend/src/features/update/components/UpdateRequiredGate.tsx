import { useEffect, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { isUpdateRequired } from '@/features/update/services/version.service';
import { toUserMessage } from '@/shared/errors/app-error';
import { useT } from '@/shared/i18n/LanguageProvider';
import { Button } from '@/shared/ui/Button';
import { notify } from '@/shared/ui/notify';
import { openStoreListing } from '@/shared/utils/store-listing';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing, type Palette } from '@/theme/tokens';

/**
 * Shows "Update required" instead of the app when the server no longer supports this build
 * (GET /v1/config minVersion). Checked at start and whenever the app comes back to the front.
 * Offline or any error never blocks (see version.service).
 */
export function UpdateRequiredGate({ children }: { children: ReactNode }): ReactNode {
  const [blocked, setBlocked] = useState(false);
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const t = useT();

  useEffect(() => {
    let alive = true;
    const check = (): void => {
      void isUpdateRequired().then((required) => {
        if (alive) {
          setBlocked(required);
        }
      });
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        check();
      }
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  if (!blocked) {
    return children;
  }
  return (
    <View style={styles.root} accessibilityViewIsModal>
      <BrandLogo size={96} />
      <Text style={typography.title} accessibilityRole="header">
        {t('update.title')}
      </Text>
      <Text style={[typography.subtitle, styles.body]}>{t('update.body')}</Text>
      <Button
        label={t('update.cta')}
        icon="download-outline"
        onPress={() => {
          openStoreListing().catch((error: unknown) => {
            notify.error(t('update.openFailed'), toUserMessage(error));
          });
        }}
      />
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md,
      padding: spacing.xl,
      backgroundColor: c.bg,
    },
    body: {
      textAlign: 'center',
    },
  });
