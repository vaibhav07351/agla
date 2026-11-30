import rawDelhiNcrPack from '@/features/cities/data/delhi-ncr.pack.json';
import { parseCityPack } from '@/features/cities/schema';
import type { CityPack } from '@/features/cities/types';

let cachedPack: CityPack | null = null;

/**
 * Load and Zod-validate the bundled Delhi NCR city pack once per session.
 * Throws `AppError('CITY_PACK_INVALID', ...)` if the bundled data is malformed.
 */
export function loadDelhiNcrPack(): CityPack {
  if (cachedPack) {
    return cachedPack;
  }
  const pack = parseCityPack(rawDelhiNcrPack);
  cachedPack = pack;
  return pack;
}
