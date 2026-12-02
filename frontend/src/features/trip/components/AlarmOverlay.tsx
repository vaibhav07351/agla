import { Ionicons } from '@expo/vector-icons';
import { useEffect, type ReactNode } from 'react';
import { Modal, Platform, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { CityPack } from '@/features/cities/types';
import type { ActiveTripPlan } from '@/features/trip/types';
import { haptic } from '@/shared/feedback/haptics';
import { WEB_SHELL_MAX_WIDTH } from '@/shared/hooks/use-layout';
import { useLanguage, useT } from '@/shared/i18n/LanguageProvider';
import { Button } from '@/shared/ui/Button';
import { usePalette, useStyles } from '@/theme/ThemeProvider';
import { fonts, radii, spacing, typeScale, type Palette } from '@/theme/tokens';

interface AlarmOverlayProps {
  readonly visible: boolean;
  readonly plan: ActiveTripPlan | null;
  readonly pack: CityPack;
  readonly vibrate: boolean;
  readonly onAcknowledge: () => void;
}

/**
 * Full-screen wake-up alarm view shown when the timetable backup alarm fires one stop early.
 */
export function AlarmOverlay({
  visible,
  plan,
  pack,
  vibrate,
  onAcknowledge,
}: AlarmOverlayProps): ReactNode {
  const styles = useStyles(makeStyles);
  const palette = usePalette();
  const t = useT();
  const { lang } = useLanguage();

  useEffect(() => {
    if (!visible || !vibrate || Platform.OS === 'web') {
      return;
    }
    Vibration.vibrate([0, 600, 350, 600], true);
    return () => {
      Vibration.cancel();
    };
  }, [visible, vibrate]);

  if (!visible || !plan) {
    return null;
  }

  const destName = pack.stations[plan.route.destinationStationId]?.name[lang] ?? '';
  const alarmName = pack.stations[plan.alarmStationId]?.name[lang] ?? '';

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.cardWrap}>
          <View style={styles.card}>
            <View style={styles.iconCircle}>
              <Ionicons name="alarm" size={44} color={palette.onPrimary} />
            </View>
            <Text style={styles.title}>{t('alarm.wakeUp')}</Text>
            <Text style={styles.destination}>{t('alarm.nextIs', { station: destName })}</Text>
            <Text style={styles.sub}>{t('alarm.nowAt', { station: alarmName })}</Text>
            <Button
              label={t('alarm.ack')}
              icon="checkmark-circle-outline"
              style={styles.ackButton}
              onPress={() => {
                haptic('success');
                onAcknowledge();
              }}
            />
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: c.overlay,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.md,
    },
    cardWrap: {
      width: '100%',
      maxWidth: WEB_SHELL_MAX_WIDTH,
    },
    card: {
      backgroundColor: c.bgElevated,
      borderRadius: radii.lg,
      borderWidth: 2,
      borderColor: c.primary,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.md,
    },
    iconCircle: {
      width: 84,
      height: 84,
      borderRadius: radii.pill,
      backgroundColor: c.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontFamily: fonts.display,
      fontSize: typeScale.displayLarge,
      color: c.text,
      textAlign: 'center',
    },
    destination: {
      fontFamily: fonts.bodyBold,
      fontSize: typeScale.title2,
      color: c.text,
      textAlign: 'center',
    },
    sub: {
      fontFamily: fonts.body,
      fontSize: typeScale.bodyLarge,
      color: c.textMuted,
      textAlign: 'center',
    },
    ackButton: {
      alignSelf: 'stretch',
      marginTop: spacing.sm,
    },
  });
