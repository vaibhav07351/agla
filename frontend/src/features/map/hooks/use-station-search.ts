import { useMemo } from 'react';

import { searchStations } from '@/features/cities/services/city.service';
import type { CityIndex, StationSearchHit } from '@/features/cities/types';
import type { Lang } from '@/shared/i18n/translate';

/** Filter city pack stations in English and Hindi for the search sheet. */
export function useStationSearch(
  index: CityIndex,
  query: string,
  lang: Lang,
): readonly StationSearchHit[] {
  return useMemo(() => searchStations(index, query, lang, 50), [index, query, lang]);
}
