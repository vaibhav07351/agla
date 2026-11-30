import type { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { StringKey } from '@/shared/i18n/strings.en';
import type { WindowRect } from '@/shared/utils/measure';

export type TourIcon = ComponentProps<typeof Ionicons>['name'];

/** Every guided tour in the app. Each plays once per device until replayed from Settings. */
export const TOUR_IDS = ['whats-new', 'home', 'trip'] as const;

export type TourId = (typeof TOUR_IDS)[number];

/** Spotlight targets, registered by <TourTarget id=...> on the real UI. */
export type TourTargetId =
  'home.map' | 'home.search' | 'home.lang' | 'trip.status' | 'trip.alarm' | 'trip.share';

/** All copy is a string key, so every tour plays in the rider's language. */
export interface TourStep {
  /** Element to spotlight; null shows the card centred with no spotlight. */
  targetId: TourTargetId | null;
  icon: TourIcon;
  title: StringKey;
  body: StringKey;
  /** Overrides "Next" (or "Done" on the last step). */
  primaryLabel?: StringKey;
}

export interface TourScript {
  id: TourId;
  steps: readonly TourStep[];
  /** Tour that plays straight after this one finishes (not when skipped). */
  next?: TourId;
  /** Label for the dismiss action; defaults to "Skip". */
  skipLabel?: StringKey;
}

/** A measured rectangle in overlay coordinates. */
export type TourRect = WindowRect;
