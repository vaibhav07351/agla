import type {
  CityPack,
  Interchange,
  Line,
  PlannedRoute,
  RouteOptions,
  RouteStop,
  RouteTransfer,
} from '@/features/cities/types';
import { AppError } from '@/shared/errors/app-error';

export type { PlannedRoute, RouteOptions, RouteStop, RouteTransfer };

export const DEFAULT_SAME_TICKET_PENALTY_SECONDS = 180;
export const DEFAULT_SEPARATE_TICKET_PENALTY_SECONDS = 480;

interface GraphEdge {
  readonly to: string;
  readonly lineId: string;
  readonly actualSeconds: number;
  readonly weight: number;
  readonly interchange?: Interchange;
}

/** Average platform wait after changing lines: half the line's typical gap between trains. */
export function averageWaitSeconds(line: Line): number {
  return Math.round(line.engine.typicalGapSeconds / 2);
}

function buildGraph(
  pack: CityPack,
  sameTicketPenaltySeconds: number,
  separateTicketPenaltySeconds: number,
): {
  adj: Map<string, GraphEdge[]>;
  lineByStation: Map<string, Line>;
} {
  const adj = new Map<string, GraphEdge[]>();
  const lineByStation = new Map<string, Line>();

  for (const id of Object.keys(pack.stations)) {
    adj.set(id, []);
  }

  for (const line of pack.lines) {
    for (let i = 0; i < line.stations.length; i += 1) {
      const id = line.stations[i]!;
      if (!lineByStation.has(id)) {
        lineByStation.set(id, line);
      }
      if (i < line.stations.length - 1) {
        const next = line.stations[i + 1]!;
        const sec = line.segmentSeconds[i]!;
        adj.get(id)?.push({ to: next, lineId: line.id, actualSeconds: sec, weight: sec });
        adj.get(next)?.push({ to: id, lineId: line.id, actualSeconds: sec, weight: sec });
      }
    }
  }

  for (const edge of pack.interchanges) {
    const toLine = lineByStation.get(edge.b);
    if (!toLine) {
      continue;
    }
    const penalty = edge.sameTicket ? sameTicketPenaltySeconds : separateTicketPenaltySeconds;
    adj.get(edge.a)?.push({
      to: edge.b,
      lineId: toLine.id,
      // Timetable time: walk to the other platform, then on average wait half the next line's
      // headway. Routing still uses walk + penalty, so the chosen route is unchanged.
      actualSeconds: edge.walkSeconds + averageWaitSeconds(toLine),
      weight: edge.walkSeconds + penalty,
      interchange: edge,
    });
  }

  return { adj, lineByStation };
}

interface QueueNode {
  readonly id: string;
  readonly cost: number;
  readonly actualSeconds: number;
}

function popSmallest(queue: QueueNode[]): QueueNode | undefined {
  if (queue.length === 0) {
    return undefined;
  }
  let bestIdx = 0;
  for (let i = 1; i < queue.length; i += 1) {
    if (queue[i]!.cost < queue[bestIdx]!.cost) {
      bestIdx = i;
    }
  }
  const [picked] = queue.splice(bestIdx, 1);
  return picked;
}

function findPath(
  pack: CityPack,
  originIds: readonly string[],
  destinationIds: ReadonlySet<string>,
  options?: RouteOptions,
): { route: PlannedRoute; score: number } {
  const samePenalty = options?.sameTicketPenaltySeconds ?? DEFAULT_SAME_TICKET_PENALTY_SECONDS;
  const separatePenalty =
    options?.separateTicketPenaltySeconds ?? DEFAULT_SEPARATE_TICKET_PENALTY_SECONDS;

  const { adj, lineByStation } = buildGraph(pack, samePenalty, separatePenalty);

  const bestCost = new Map<string, number>();
  const bestSeconds = new Map<string, number>();
  const prev = new Map<string, { from: string; edge: GraphEdge }>();
  const queue: QueueNode[] = [];

  for (const originId of originIds) {
    if (!pack.stations[originId]) {
      throw new AppError('STATION_NOT_FOUND', `Unknown origin station: ${originId}`);
    }
    bestCost.set(originId, 0);
    bestSeconds.set(originId, 0);
    queue.push({ id: originId, cost: 0, actualSeconds: 0 });
  }

  let targetId: string | null = null;

  while (queue.length > 0) {
    const current = popSmallest(queue);
    if (!current) {
      break;
    }
    if (current.cost > (bestCost.get(current.id) ?? Infinity)) {
      continue;
    }
    if (destinationIds.has(current.id)) {
      targetId = current.id;
      break;
    }

    for (const edge of adj.get(current.id) ?? []) {
      const nextCost = current.cost + edge.weight;
      if (nextCost < (bestCost.get(edge.to) ?? Infinity)) {
        const nextSeconds = current.actualSeconds + edge.actualSeconds;
        bestCost.set(edge.to, nextCost);
        bestSeconds.set(edge.to, nextSeconds);
        prev.set(edge.to, { from: current.id, edge });
        queue.push({ id: edge.to, cost: nextCost, actualSeconds: nextSeconds });
      }
    }
  }

  if (!targetId) {
    throw new AppError('ROUTE_NOT_FOUND', 'No rail path connects the selected stations');
  }

  const chain: Array<{ stationId: string; edgeFromPrev?: GraphEdge }> = [];
  let cursor: string | undefined = targetId;
  while (cursor) {
    const link = prev.get(cursor);
    chain.push({ stationId: cursor, edgeFromPrev: link?.edge });
    cursor = link?.from;
  }
  chain.reverse();

  const stops: RouteStop[] = [];
  const transfers: RouteTransfer[] = [];
  let stopCount = 0;

  for (let i = 0; i < chain.length; i += 1) {
    const node = chain[i]!;
    const line = lineByStation.get(node.stationId);
    if (!line) {
      throw new AppError('STATION_NOT_FOUND', `Missing line for station: ${node.stationId}`);
    }
    const elapsedSeconds = bestSeconds.get(node.stationId) ?? 0;
    stops.push({ stationId: node.stationId, lineId: line.id, elapsedSeconds });

    const edge = node.edgeFromPrev;
    if (edge?.interchange) {
      const fromLine = lineByStation.get(edge.interchange.a);
      if (fromLine) {
        transfers.push({
          fromStationId: edge.interchange.a,
          toStationId: edge.interchange.b,
          fromLineId: fromLine.id,
          toLineId: line.id,
          walkSeconds: edge.interchange.walkSeconds,
          sameTicket: edge.interchange.sameTicket,
        });
      }
    } else if (i > 0) {
      stopCount += 1;
    }
  }

  const originStationId = chain[0]!.stationId;
  const totalSeconds = bestSeconds.get(targetId) ?? 0;

  return {
    score: bestCost.get(targetId) ?? totalSeconds,
    route: {
      originStationId,
      destinationStationId: targetId,
      stops,
      stopCount,
      totalSeconds,
      transfers,
      hasSeparateTicketTransfer: transfers.some((t) => !t.sameTicket),
    },
  };
}

/**
 * Plan the shortest weighted route between two specific line-stations using Dijkstra
 * (duration + transfer penalties, distinguishing same-ticket and separate-ticket transfers).
 */
export function planRoute(
  pack: CityPack,
  originStationId: string,
  destinationStationId: string,
  options?: RouteOptions,
): PlannedRoute {
  if (!pack.stations[originStationId] || !pack.stations[destinationStationId]) {
    throw new AppError('STATION_NOT_FOUND', 'Please pick valid origin and destination stations');
  }
  if (originStationId === destinationStationId) {
    throw new AppError('SAME_STATION', 'Origin and destination cannot be the same station');
  }
  return findPath(pack, [originStationId], new Set([destinationStationId]), options).route;
}

/**
 * Plan the best route between two physical station hubs (e.g. when a user taps a shared
 * multi-line hub dot on the map) without forcing an unnecessary platform transfer at either end.
 */
export function planHubRoute(
  pack: CityPack,
  originHubIds: readonly string[],
  destinationHubIds: readonly string[],
  options?: RouteOptions,
): PlannedRoute {
  if (originHubIds.length === 0 || destinationHubIds.length === 0) {
    throw new AppError('STATION_NOT_FOUND', 'Please pick valid origin and destination stations');
  }
  const destSet = new Set(destinationHubIds);
  if (originHubIds.some((id) => destSet.has(id))) {
    throw new AppError('SAME_STATION', 'Origin and destination cannot be the same station');
  }
  return findPath(pack, originHubIds, destSet, options).route;
}
