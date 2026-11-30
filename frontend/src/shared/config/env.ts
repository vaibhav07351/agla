import Constants from 'expo-constants';

function env(key: string): string {
  const extra = Constants.expoConfig?.extra as Record<string, string | undefined> | undefined;
  return (process.env[key] ?? extra?.[key] ?? '').trim();
}

/**
 * Base URL of the Agla share API, without a trailing slash ('' when not configured).
 * Only https is accepted, so a misconfigured build can never send data in cleartext.
 */
export function getApiBaseUrl(): string {
  const url = env('EXPO_PUBLIC_API_URL').replace(/\/+$/, '');
  return url.startsWith('https://') ? url : '';
}

/** True when sharing can work (an API is configured). Everything else works without it. */
export function isSharingEnabled(): boolean {
  return getApiBaseUrl().length > 0;
}

/** Sentry project DSN for crash and error reports ('' turns reporting off). */
export function getSentryDsn(): string {
  return env('EXPO_PUBLIC_SENTRY_DSN');
}
