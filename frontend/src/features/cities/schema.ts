import { z } from 'zod';

import type { CityPack } from '@/features/cities/types';
import { AppError } from '@/shared/errors/app-error';

const NonEmptyTextSchema = z.string().trim().min(1).max(160);

const LocalizedNameSchema = z.object({
  en: NonEmptyTextSchema,
  hi: NonEmptyTextSchema,
});

const OperatorIdSchema = z.enum(['dmrc', 'rapid', 'nmrc', 'ncrtc', 'meerut']);

const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected #RRGGBB hex color');

const LineParamsSchema = z.object({
  dwellSeconds: z.number().int().min(5).max(300),
  maxSpeedKmh: z.number().min(10).max(250),
  typicalGapSeconds: z.number().int().min(30).max(3600),
  underground: z.boolean(),
});

const StationIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(96)
  .regex(/^[a-z0-9:-]+$/, 'Station id must be lowercase alphanumeric, colon or hyphen');

const LineSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9-]+$/, 'Line id must be lowercase alphanumeric or hyphen'),
  operator: OperatorIdSchema,
  name: LocalizedNameSchema,
  color: HexColorSchema,
  stations: z.array(StationIdSchema).min(2),
  segmentSeconds: z.array(z.number().int().positive()).min(1),
  engine: LineParamsSchema,
});

const StationSchema = z.object({
  name: LocalizedNameSchema,
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  map: z.object({
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  underground: z.boolean().optional(),
});

const InterchangeSchema = z.object({
  a: StationIdSchema,
  b: StationIdSchema,
  walkSeconds: z.number().int().positive().max(3600),
  sameTicket: z.boolean(),
});

export const CityPackSchema = z.object({
  version: z.string().trim().min(1).max(64),
  lines: z.array(LineSchema).min(1),
  stations: z.record(StationIdSchema, StationSchema),
  interchanges: z.array(InterchangeSchema),
});

function validateLines(pack: CityPack): string[] {
  const errors: string[] = [];
  const seenLineIds = new Set<string>();

  for (const line of pack.lines) {
    if (seenLineIds.has(line.id)) {
      errors.push(`Duplicate line id: ${line.id}`);
    }
    seenLineIds.add(line.id);

    if (line.segmentSeconds.length !== line.stations.length - 1) {
      errors.push(
        `Line ${line.id}: expected ${line.stations.length - 1} segmentSeconds, got ${line.segmentSeconds.length}`,
      );
    }

    const seenOnLine = new Set<string>();
    const lastIndex = line.stations.length - 1;
    const isClosedLoop = line.stations.length >= 3 && line.stations[0] === line.stations[lastIndex];

    for (let i = 0; i < line.stations.length; i += 1) {
      const stationId = line.stations[i]!;
      if (!Object.prototype.hasOwnProperty.call(pack.stations, stationId)) {
        errors.push(`Line ${line.id}: unknown station ${stationId}`);
      }
      const isClosingLoopStop = isClosedLoop && i === lastIndex;
      if (!isClosingLoopStop && seenOnLine.has(stationId)) {
        errors.push(`Line ${line.id}: duplicate station ${stationId}`);
      }
      seenOnLine.add(stationId);
    }
  }

  return errors;
}

function validateInterchanges(pack: CityPack): string[] {
  const errors: string[] = [];
  const pairs = new Map<string, { walkSeconds: number; sameTicket: boolean }>();

  for (const edge of pack.interchanges) {
    if (edge.a === edge.b) {
      errors.push(`Interchange ${edge.a} -> ${edge.b} cannot point to itself`);
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(pack.stations, edge.a)) {
      errors.push(`Interchange references unknown station ${edge.a}`);
    }
    if (!Object.prototype.hasOwnProperty.call(pack.stations, edge.b)) {
      errors.push(`Interchange references unknown station ${edge.b}`);
    }

    const key = `${edge.a}->${edge.b}`;
    if (pairs.has(key)) {
      errors.push(`Duplicate interchange ${key}`);
      continue;
    }
    pairs.set(key, { walkSeconds: edge.walkSeconds, sameTicket: edge.sameTicket });
  }

  for (const edge of pack.interchanges) {
    const reverseKey = `${edge.b}->${edge.a}`;
    const reverse = pairs.get(reverseKey);
    if (!reverse) {
      errors.push(`Interchange ${edge.a}->${edge.b} is missing reverse ${reverseKey}`);
      continue;
    }
    if (reverse.walkSeconds !== edge.walkSeconds || reverse.sameTicket !== edge.sameTicket) {
      errors.push(`Interchange ${edge.a}<->${edge.b} has mismatched reverse metadata`);
    }
  }

  return errors;
}

/**
 * Parse and structurally validate a raw city pack JSON payload.
 * Throws `AppError('CITY_PACK_INVALID', ...)` if the shape or graph invariants fail.
 */
export function parseCityPack(raw: unknown): CityPack {
  const parsed = CityPackSchema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const where = firstIssue
      ? `${firstIssue.path.join('.')}: ${firstIssue.message}`
      : 'invalid shape';
    throw new AppError('CITY_PACK_INVALID', `City pack schema invalid (${where})`);
  }

  const pack: CityPack = parsed.data;
  const invariantErrors = [...validateLines(pack), ...validateInterchanges(pack)];
  if (invariantErrors.length > 0) {
    throw new AppError('CITY_PACK_INVALID', invariantErrors[0]!);
  }
  return pack;
}
