import { guardIncomingPath } from '@/shared/navigation/link-guard';

/** Expo Router hook: every incoming link is checked before the router sees it. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return guardIncomingPath(path);
}
