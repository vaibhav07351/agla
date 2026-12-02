export type OperatorId = 'dmrc' | 'rapid' | 'nmrc' | 'ncrtc' | 'meerut';

export interface LocalizedName {
  readonly en: string;
  readonly hi: string;
}

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

export interface LineParams {
  readonly dwellSeconds: number;
  readonly maxSpeedKmh: number;
  readonly typicalGapSeconds: number;
  readonly underground: boolean;
}

export interface Line {
  readonly id: string;
  readonly operator: OperatorId;
  readonly name: LocalizedName;
  readonly color: string;
  readonly stations: readonly string[];
  readonly segmentSeconds: readonly number[];
  readonly engine: LineParams;
}

export interface Station {
  readonly name: LocalizedName;
  readonly lat: number;
  readonly lon: number;
  readonly map: MapPoint;
  readonly underground?: boolean;
}

export interface Interchange {
  readonly a: string;
  readonly b: string;
  readonly walkSeconds: number;
  readonly sameTicket: boolean;
}

export interface CityPack {
  readonly version: string;
  readonly lines: readonly Line[];
  readonly stations: Readonly<Record<string, Station>>;
  readonly interchanges: readonly Interchange[];
}

export interface StationSearchHit {
  readonly stationId: string;
  readonly station: Station;
  readonly line: Line;
  readonly hubStationIds: readonly string[];
}

export interface CityIndex {
  readonly pack: CityPack;
  readonly lineByStation: ReadonlyMap<string, Line>;
  readonly hubByStation: ReadonlyMap<string, readonly string[]>;
  readonly searchEntries: readonly StationSearchHit[];
}

export interface RouteOptions {
  readonly sameTicketPenaltySeconds?: number;
  readonly separateTicketPenaltySeconds?: number;
}

export interface RouteTransfer {
  readonly fromStationId: string;
  readonly toStationId: string;
  readonly fromLineId: string;
  readonly toLineId: string;
  readonly walkSeconds: number;
  readonly sameTicket: boolean;
}

export interface RouteStop {
  readonly stationId: string;
  readonly lineId: string;
  readonly elapsedSeconds: number;
}

export interface PlannedRoute {
  readonly originStationId: string;
  readonly destinationStationId: string;
  readonly stops: readonly RouteStop[];
  readonly stopCount: number;
  readonly totalSeconds: number;
  readonly transfers: readonly RouteTransfer[];
  readonly hasSeparateTicketTransfer: boolean;
}
