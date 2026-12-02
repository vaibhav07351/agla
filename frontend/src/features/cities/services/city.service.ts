import { loadDelhiNcrPack } from '@/features/cities/repositories/city.repository';
import type { CityIndex, CityPack, Line, StationSearchHit } from '@/features/cities/types';
import type { Lang } from '@/shared/i18n/translate';

export type { CityIndex, StationSearchHit };

let cachedIndex: CityIndex | null = null;

/** Load and validate the bundled Delhi NCR city pack. */
export function getCityPack(): CityPack {
  return loadDelhiNcrPack();
}

function buildHubGroups(pack: CityPack): Map<string, readonly string[]> {
  const parent = new Map<string, string>();
  for (const id of Object.keys(pack.stations)) {
    parent.set(id, id);
  }

  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root)!;
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr)!;
      parent.set(curr, root);
      curr = next;
    }
    return root;
  };

  for (const edge of pack.interchanges) {
    if (!edge.sameTicket) {
      continue;
    }
    const sa = pack.stations[edge.a];
    const sb = pack.stations[edge.b];
    if (!sa || !sb) {
      continue;
    }
    // Same-ticket co-located interchanges (< ~300 m) belong to one physical station complex.
    const dLat = sa.lat - sb.lat;
    const dLon = sa.lon - sb.lon;
    if (dLat * dLat + dLon * dLon <= 0.004 * 0.004) {
      const ra = find(edge.a);
      const rb = find(edge.b);
      if (ra !== rb) {
        parent.set(rb, ra);
      }
    }
  }

  const membersByRoot = new Map<string, string[]>();
  for (const id of Object.keys(pack.stations)) {
    const root = find(id);
    const group = membersByRoot.get(root);
    if (group) {
      group.push(id);
    } else {
      membersByRoot.set(root, [id]);
    }
  }

  const hubByStation = new Map<string, readonly string[]>();
  for (const group of membersByRoot.values()) {
    for (const id of group) {
      hubByStation.set(id, group);
    }
  }
  return hubByStation;
}

/** Build a fast lookup index over lines, stations, and same-complex interchange hubs. */
export function buildCityIndex(pack: CityPack): CityIndex {
  const lineByStation = new Map<string, Line>();
  for (const line of pack.lines) {
    for (const stationId of line.stations) {
      if (!lineByStation.has(stationId)) {
        lineByStation.set(stationId, line);
      }
    }
  }

  const hubByStation = buildHubGroups(pack);
  const searchEntries: StationSearchHit[] = [];

  for (const [stationId, station] of Object.entries(pack.stations)) {
    const line = lineByStation.get(stationId);
    if (!line) {
      continue;
    }
    searchEntries.push({
      stationId,
      station,
      line,
      hubStationIds: hubByStation.get(stationId) ?? [stationId],
    });
  }

  return { pack, lineByStation, hubByStation, searchEntries };
}

/** Return the cached Delhi NCR index (safe to call repeatedly from hooks/services). */
export function getDelhiNcrIndex(): CityIndex {
  if (!cachedIndex) {
    cachedIndex = buildCityIndex(getCityPack());
  }
  return cachedIndex;
}

/** Search stations across both English and Hindi names and line names. */
export function searchStations(
  index: CityIndex,
  query: string,
  lang: Lang,
  limit = 40,
): readonly StationSearchHit[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return [...index.searchEntries]
      .sort((a, b) => a.station.name[lang].localeCompare(b.station.name[lang]))
      .slice(0, limit);
  }

  const prefixMatches: StationSearchHit[] = [];
  const substringMatches: StationSearchHit[] = [];

  for (const entry of index.searchEntries) {
    const en = entry.station.name.en.toLowerCase();
    const hi = entry.station.name.hi.toLowerCase();
    const lineEn = entry.line.name.en.toLowerCase();
    const lineHi = entry.line.name.hi.toLowerCase();

    if (en.startsWith(normalized) || hi.startsWith(normalized)) {
      prefixMatches.push(entry);
    } else if (
      en.includes(normalized) ||
      hi.includes(normalized) ||
      lineEn.includes(normalized) ||
      lineHi.includes(normalized)
    ) {
      substringMatches.push(entry);
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, limit);
}
