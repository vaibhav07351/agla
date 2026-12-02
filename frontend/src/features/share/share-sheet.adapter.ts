import { Share } from 'react-native';

import { logger } from '@/shared/logging/logger';

/** Result of offering the link: whether the system share sheet could open at all. */
export type ShareSheetResult = 'shown' | 'unavailable';

/**
 * Opens the system share sheet (WhatsApp, SMS...) with a ready-to-send message. On the web
 * build, browsers without the Web Share API cannot open it; the link stays visible in the
 * app either way.
 */
export async function openShareSheet(message: string): Promise<ShareSheetResult> {
  try {
    await Share.share({ message });
    return 'shown';
  } catch (error) {
    logger.warn('share.sheet', 'System share sheet unavailable', {
      shape: error instanceof Error ? error.name : 'unknown',
    });
    return 'unavailable';
  }
}
