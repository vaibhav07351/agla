/**
 * Dynamic Expo config so EAS builds can inject EXPO_PUBLIC_* env.
 * Plain JS: EAS/Expo config loaders do not reliably parse app.config.ts.
 *
 * Security notes (see docs/security.md):
 * - allowBackup false: nothing of ours is restored onto another device.
 * - Cleartext traffic is blocked by the network security plugin.
 * - EAS Update code signing: updates without a valid signature are rejected.
 */
const fs = require('fs');
const path = require('path');

const APP_VARIANT = process.env.APP_VARIANT ?? 'production';
const IS_DEV = APP_VARIANT === 'development';

// Public certificate for EAS Update code signing (generated once with
// `npx expo-updates codesigning:generate`; the private key is kept OUTSIDE the repo).
// Release builds must have it: a production build without it fails here on purpose.
const CODE_SIGNING_CERT = './certs/certificate.pem';
const HAS_CODE_SIGNING = fs.existsSync(path.join(__dirname, CODE_SIGNING_CERT));
if (!HAS_CODE_SIGNING && process.env.EAS_BUILD_PROFILE === 'production') {
  throw new Error('EAS Update code signing certificate missing: see docs/security.md 3.6');
}

module.exports = ({ config }) => ({
  ...config,
  name: IS_DEV ? 'Agla (dev)' : 'Agla',
  slug: 'agla',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'agla',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  // Patch updates (EAS Update). The fingerprint policy gives each set of native code its own
  // runtime version, so an update only reaches builds whose native code it was made for.
  runtimeVersion: { policy: 'fingerprint' },
  updates: {
    url: process.env.EAS_UPDATE_URL,
    // Start with the copy already on the phone; new updates apply from the next launch.
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
    // Signed updates: the matching private key lives only on the publishing machine.
    ...(HAS_CODE_SIGNING
      ? {
          codeSigningCertificate: CODE_SIGNING_CERT,
          codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
        }
      : {}),
  },
  splash: {
    image: './assets/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#FFFFFF',
  },
  android: {
    package: IS_DEV ? 'app.agla.dev' : 'app.agla',
    adaptiveIcon: {
      backgroundColor: '#FFB000',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    allowBackup: false,
    predictiveBackGestureEnabled: false,
    softwareKeyboardLayoutMode: 'resize',
    // Only what the station engine needs; each is explained in-app before the system prompt.
    permissions: [
      'ACCESS_FINE_LOCATION',
      'ACCESS_COARSE_LOCATION',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_LOCATION',
      'POST_NOTIFICATIONS',
      'USE_FULL_SCREEN_INTENT',
      'USE_EXACT_ALARM',
      'VIBRATE',
      'WAKE_LOCK',
    ],
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.RECORD_AUDIO',
    ],
  },
  web: {
    bundler: 'metro',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-splash-screen',
    'expo-secure-store',
    '@sentry/react-native/expo',
    'expo-updates',
    // Portrait lock and Wi-Fi state imply required hardware; mark optional so Play does not
    // hide the app from some devices.
    './plugins/with-optional-hardware-features',
    // Blocks cleartext (http) traffic and user-installed CAs.
    './plugins/with-network-security',
  ],
  extra: {
    eas: { projectId: process.env.EAS_PROJECT_ID },
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
  },
});
