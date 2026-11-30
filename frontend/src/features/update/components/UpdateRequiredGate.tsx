import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { useUpdateRequired } from '@/features/update/hooks/use-update-required';
import { toUserMessage } from '@/shared/errors/app-error';
import { useT } from '@/shared/i18n/LanguageProvider';
import { Button } from '@/shared/ui/Button';
import { notify } from '@/shared/ui/notify';
import { openStoreListing } from '@/shared/utils/store-listing';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing, type Palette } from '@/theme/tokens';

/** Shows only "Update required" (with a store button) when this build is no longer supported. */
export function UpdateRequiredGate({ children }: { children: ReactNode }): ReactNode {
  const blocked = useUpdateRequired();
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const t = useT();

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
