import type { TourId, TourScript } from '@/features/tour/types/tour.types';

/** All tours in one place (copy lives in the i18n tables). Steps whose target is off screen are skipped. */
export const TOUR_SCRIPTS: Record<TourId, TourScript> = {
  'whats-new': {
    id: 'whats-new',
    next: 'home',
    skipLabel: 'tour.notNow',
    steps: [
      {
        targetId: null,
        icon: 'sparkles',
        title: 'tour.whatsNew.title',
        body: 'tour.whatsNew.body',
        primaryLabel: 'tour.whatsNew.cta',
      },
    ],
  },
  home: {
    id: 'home',
    steps: [
      {
        targetId: 'home.map',
        icon: 'train-outline',
        title: 'tour.home.map.title',
        body: 'tour.home.map.body',
      },
      {
        targetId: 'home.search',
        icon: 'search-outline',
        title: 'tour.home.search.title',
        body: 'tour.home.search.body',
      },
      {
        targetId: 'home.lang',
        icon: 'language-outline',
        title: 'tour.home.lang.title',
        body: 'tour.home.lang.body',
        primaryLabel: 'tour.home.cta',
      },
    ],
  },
  trip: {
    id: 'trip',
    steps: [
      {
        targetId: 'trip.status',
        icon: 'location-outline',
        title: 'tour.trip.status.title',
        body: 'tour.trip.status.body',
      },
      {
        targetId: 'trip.alarm',
        icon: 'alarm-outline',
        title: 'tour.trip.alarm.title',
        body: 'tour.trip.alarm.body',
      },
      {
        targetId: 'trip.share',
        icon: 'share-social-outline',
        title: 'tour.trip.share.title',
        body: 'tour.trip.share.body',
        primaryLabel: 'common.done',
      },
    ],
  },
};

/** The tour and every tour chained after it, in play order. */
export function tourChain(id: TourId): TourId[] {
  const chain: TourId[] = [];
  let current: TourId | undefined = id;
  while (current && !chain.includes(current)) {
    chain.push(current);
    current = TOUR_SCRIPTS[current].next;
  }
  return chain;
}
