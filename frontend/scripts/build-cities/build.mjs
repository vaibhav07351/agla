/**
 * Build the Delhi NCR city pack JSON from verified source data, precompute schematic
 * coordinates and segment durations, and validate graph invariants.
 * Usage: node scripts/build-cities/build.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { computeSchematicCoords } from './layout.mjs';
import { estimateSegmentSeconds } from './segments.mjs';
import { validatePack } from './validate.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE_PATH = join(HERE, 'data', 'delhi-ncr.source.json');
const OUTPUT_PATH = join(
  HERE,
  '..',
  '..',
  'src',
  'features',
  'cities',
  'data',
  'delhi-ncr.pack.json',
);
// The Go API embeds its own byte-identical copy to validate shared trips (Go can only embed
// files inside its module). backend/internal/citypack tests fail if the two ever differ.
const SERVER_COPY_PATH = join(
  HERE,
  '..',
  '..',
  '..',
  'backend',
  'internal',
  'citypack',
  'data',
  'delhi-ncr.pack.json',
);

export function buildCityPack(source) {
  const stationMap = new Map();
  const lines = [];

  for (const rawLine of source.lines) {
    const stationIds = [];
    for (const stop of rawLine.stops) {
      const stationId = `${rawLine.id}:${stop.slug}`;
      stationIds.push(stationId);
      if (!stationMap.has(stationId)) {
        stationMap.set(stationId, {
          name: stop.name,
          lat: stop.lat,
          lon: stop.lon,
          map: { x: 0, y: 0 },
          underground: Boolean(stop.underground),
        });
      }
    }

    const segmentSeconds = [];
    for (let i = 0; i < rawLine.stops.length - 1; i += 1) {
      segmentSeconds.push(
        estimateSegmentSeconds(rawLine.stops.at(i), rawLine.stops.at(i + 1), rawLine.engine),
      );
    }

    lines.push({
      id: rawLine.id,
      operator: rawLine.operator,
      name: rawLine.name,
      color: rawLine.color,
      stations: stationIds,
      segmentSeconds,
      engine: rawLine.engine,
    });
  }

  const interchanges = [];
  for (const pair of source.interchanges) {
    interchanges.push({
      a: pair.a,
      b: pair.b,
      walkSeconds: pair.walkSeconds,
      sameTicket: pair.sameTicket,
    });
    interchanges.push({
      a: pair.b,
      b: pair.a,
      walkSeconds: pair.walkSeconds,
      sameTicket: pair.sameTicket,
    });
  }

  const coords = computeSchematicCoords(stationMap, interchanges, lines);
  for (const [id, point] of coords.entries()) {
    const station = stationMap.get(id);
    if (station) {
      station.map = point;
    }
  }

  return {
    version: source.version,
    lines,
    stations: Object.fromEntries(stationMap),
    interchanges,
  };
}

// Fails loudly if prettier is missing: an unformatted pack would only surface later as a
// confusing format:check failure in CI.
async function formatJson(raw) {
  const prettier = await import('prettier');
  const config = await prettier.resolveConfig(OUTPUT_PATH);
  return prettier.format(raw, { ...config, filepath: OUTPUT_PATH });
}

async function main() {
  const source = JSON.parse(readFileSync(SOURCE_PATH, 'utf8'));
  const pack = buildCityPack(source);
  const errors = validatePack(pack);

  if (errors.length > 0) {
    for (const err of errors) {
      console.error(`VALIDATION ERROR: ${err}`);
    }
    process.exitCode = 1;
    return;
  }

  const formatted = await formatJson(`${JSON.stringify(pack, null, 2)}\n`);
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
  writeFileSync(OUTPUT_PATH, formatted, 'utf8');
  mkdirSync(dirname(SERVER_COPY_PATH), { recursive: true });
  writeFileSync(SERVER_COPY_PATH, formatted, 'utf8');
  console.log(
    `Built ${pack.version}: ${pack.lines.length} lines, ${Object.keys(pack.stations).length} stations, ${pack.interchanges.length} directed interchanges.`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
