import { Baloo2_700Bold, Baloo2_800ExtraBold } from '@expo-google-fonts/baloo-2';
import { Hind_400Regular, Hind_500Medium, Hind_700Bold } from '@expo-google-fonts/hind';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { TourProvider } from '@/features/tour/components/TourProvider';
import { UpdateRequiredGate } from '@/features/update/components/UpdateRequiredGate';
import { WEB_SHELL_MAX_WIDTH } from '@/shared/hooks/use-layout';
import { LanguageProvider, useLanguage } from '@/shared/i18n/LanguageProvider';
import { logger } from '@/shared/logging/logger';
import { initMonitoring } from '@/shared/monitoring/sentry';
import { ConfirmHost } from '@/shared/ui/ConfirmHost';
import { HeaderBack } from '@/shared/ui/HeaderBack';
import { ToastHost } from '@/shared/ui/ToastHost';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { fonts, typeScale } from '@/theme/tokens';

initMonitoring();
SplashScreen.preventAutoHideAsync().catch((error: unknown) => {
  logger.warn('app.layout', 'Could not hold the splash screen', {
    shape: error instanceof Error ? error.name : 'unknown',
  });
});

export default function RootLayout(): ReactNode {
  const [fontsLoaded] = useFonts({
    Baloo2_700Bold,
    Baloo2_800ExtraBold,
    Hind_400Regular,
    Hind_500Medium,
    Hind_700Bold,
  });

  return (
    <ThemeProvider>
      <LanguageProvider>
        <AppShell fontsLoaded={fontsLoaded} />
      </LanguageProvider>
    </ThemeProvider>
  );
}

function AppShell({ fontsLoaded }: { fontsLoaded: boolean }): ReactNode {
  const { palette, ready: themeReady } = useTheme();
  const { ready: langReady } = useLanguage();
  const ready = fontsLoaded && themeReady && langReady;

  // The splash stays up until fonts, theme and language are in, so nothing repaints after it.
  useEffect(() => {
    if (ready) {
      void SplashScreen.hideAsync();
    }
  }, [ready]);

  if (!ready) {
    return (
      <View style={[styles.loading, { backgroundColor: palette.bg }]}>
        <ActivityIndicator color={palette.primary} size="large" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.root, { backgroundColor: palette.bg }]}>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <UpdateRequiredGate>
        <TourProvider>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: palette.bgElevated },
              headerTintColor: palette.text,
              headerTitleStyle: { fontFamily: fonts.bodyBold, fontSize: typeScale.headline },
              headerBackTitleStyle: { fontFamily: fonts.body },
              contentStyle: { backgroundColor: palette.bg },
              headerShadowVisible: false,
              headerBackVisible: false,
              headerLeft: () => <HeaderBack />,
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
          </Stack>
        </TourProvider>
      </UpdateRequiredGate>
      <ConfirmHost />
      <ToastHost />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
  },
  root: {
    flex: 1,
    ...(Platform.OS === 'web'
      ? {
          // Phone-width shell on desktop web; native unchanged.
          width: '100%' as const,
          maxWidth: WEB_SHELL_MAX_WIDTH,
          alignSelf: 'center' as const,
          overflow: 'hidden' as const,
        }
      : {}),
  },
});
