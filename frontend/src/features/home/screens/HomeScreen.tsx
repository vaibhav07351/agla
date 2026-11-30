import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { BrandLogo } from '@/features/brand/components/BrandLogo';
import { TourTarget } from '@/features/tour/components/TourTarget';
import { useFirstRunTour } from '@/features/tour/hooks/use-tour';
import { useT } from '@/shared/i18n/LanguageProvider';
import { LanguagePill } from '@/shared/ui/LanguagePill';
import { Screen } from '@/shared/ui/Screen';
import { useStyles } from '@/theme/ThemeProvider';
import { makeTypography, spacing, type Palette } from '@/theme/tokens';

/**
 * Home. Build step 0 shell: brand, language switch and the first-run welcome story.
 * The tappable line map replaces the body in build step 1 (docs/roadmap.md).
 */
export function HomeScreen(): ReactNode {
  const styles = useStyles(makeStyles);
  const typography = useStyles(makeTypography);
  const t = useT();
  useFirstRunTour(true, false);

  return (
    <Screen>
      <View style={styles.header}>
        <BrandLogo size={44} />
        <TourTarget id="home.lang">
          <LanguagePill />
        </TourTarget>
      </View>
      <View style={styles.body}>
        <Text style={typography.brand} accessibilityRole="header">
          {t('app.name')}
        </Text>
        <Text style={[typography.subtitle, styles.center]}>{t('app.tagline')}</Text>
      </View>
    </Screen>
  );
}

const makeStyles = (_c: Palette) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
    },
    center: {
      textAlign: 'center',
    },
  });
