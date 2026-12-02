/**
 * Validate built CityPack data for connectivity, duplicate ids, bidirectional interchanges,
 * bilingual coverage, and valid segment timings.
 */
export function validatePack(pack) {
  const errors = [];

  if (!pack || typeof pack !== 'object') {
    return ['Pack must be an object'];
  }
  if (typeof pack.version !== 'string' || pack.version.trim().length === 0) {
    errors.push('Missing pack.version');
  }
  if (!Array.isArray(pack.lines) || pack.lines.length === 0) {
    errors.push('pack.lines must be a non-empty array');
    return errors;
  }
  if (!pack.stations || typeof pack.stations !== 'object') {
    errors.push('pack.stations must be an object');
    return errors;
  }
  if (!Array.isArray(pack.interchanges)) {
    errors.push('pack.interchanges must be an array');
    return errors;
  }

  // Hindi names must be real Devanagari (not a copy of the English) and use Western digits,
  // as on DMRC signage ("सेक्टर 18"), so search and display stay consistent.
  const checkHindi = (owner, hi) => {
    if (hi && !/[ऀ-ॣ॰-ॿ]/.test(hi)) {
      errors.push(`${owner} Hindi name has no Devanagari letters: ${hi}`);
    }
    if (hi && /[०-९]/.test(hi)) {
      errors.push(`${owner} Hindi name uses Devanagari digits, use 0-9: ${hi}`);
    }
  };

  const stationIds = new Set(Object.keys(pack.stations));
  const referencedStations = new Set();
  const seenLineIds = new Set();

  for (const [id, station] of Object.entries(pack.stations)) {
    if (!station.name?.en?.trim() || !station.name?.hi?.trim()) {
      errors.push(`Station ${id} is missing English or Hindi name`);
    }
    checkHindi(`Station ${id}`, station.name?.hi);
    if (!Number.isFinite(station.lat) || !Number.isFinite(station.lon)) {
      errors.push(`Station ${id} has invalid lat/lon`);
    }
    if (!Number.isFinite(station.map?.x) || !Number.isFinite(station.map?.y)) {
      errors.push(`Station ${id} has invalid map coordinates`);
    }
  }

  for (const line of pack.lines) {
    if (seenLineIds.has(line.id)) {
      errors.push(`Duplicate line id: ${line.id}`);
    }
    seenLineIds.add(line.id);

    if (!line.name?.en?.trim() || !line.name?.hi?.trim()) {
      errors.push(`Line ${line.id} is missing English or Hindi name`);
    }
    checkHindi(`Line ${line.id}`, line.name?.hi);
    if (!/^#[0-9a-fA-F]{6}$/.test(line.color ?? '')) {
      errors.push(`Line ${line.id} has invalid hex color: ${line.color}`);
    }
    if (!Array.isArray(line.stations) || line.stations.length < 2) {
      errors.push(`Line ${line.id} must have at least 2 stations`);
      continue;
    }
    if (
      !Array.isArray(line.segmentSeconds) ||
      line.segmentSeconds.length !== line.stations.length - 1
    ) {
      errors.push(
        `Line ${line.id} segmentSeconds length (${line.segmentSeconds?.length}) must equal stations.length - 1 (${line.stations.length - 1})`,
      );
    }
    for (let i = 0; i < (line.segmentSeconds?.length ?? 0); i += 1) {
      const sec = line.segmentSeconds.at(i);
      if (!Number.isInteger(sec) || sec <= 0) {
        errors.push(`Line ${line.id} segmentSeconds[${i}] must be a positive integer, got ${sec}`);
      }
    }

    const lastIdx = line.stations.length - 1;
    const isClosedLoop =
      line.stations.length >= 3 && line.stations.at(0) === line.stations.at(lastIdx);
    const seenOnLine = new Set();

    for (let i = 0; i < line.stations.length; i += 1) {
      const stId = line.stations.at(i);
      if (!stationIds.has(stId)) {
        errors.push(`Line ${line.id} references unknown station ${stId}`);
      }
      referencedStations.add(stId);
      const isClosingStop = isClosedLoop && i === lastIdx;
      if (!isClosingStop && seenOnLine.has(stId)) {
        errors.push(`Line ${line.id} contains duplicate station ${stId}`);
      }
      seenOnLine.add(stId);
    }
  }

  for (const id of stationIds) {
    if (!referencedStations.has(id)) {
      errors.push(`Orphan station ${id} is not present on any line`);
    }
  }

  const edgeMap = new Map();
  for (const edge of pack.interchanges) {
    if (edge.a === edge.b) {
      errors.push(`Interchange ${edge.a} -> ${edge.b} is a self-loop`);
      continue;
    }
    if (!stationIds.has(edge.a) || !stationIds.has(edge.b)) {
      errors.push(`Interchange ${edge.a} -> ${edge.b} references unknown station`);
      continue;
    }
    if (!Number.isInteger(edge.walkSeconds) || edge.walkSeconds <= 0) {
      errors.push(`Interchange ${edge.a} -> ${edge.b} has invalid walkSeconds`);
    }
    const key = `${edge.a}->${edge.b}`;
    if (edgeMap.has(key)) {
      errors.push(`Duplicate interchange ${key}`);
      continue;
    }
    edgeMap.set(key, edge);
  }

  for (const edge of pack.interchanges) {
    const rev = edgeMap.get(`${edge.b}->${edge.a}`);
    if (!rev) {
      errors.push(`Interchange ${edge.a} -> ${edge.b} is missing reverse direction`);
      continue;
    }
    if (rev.walkSeconds !== edge.walkSeconds || rev.sameTicket !== edge.sameTicket) {
      errors.push(`Interchange ${edge.a} <-> ${edge.b} reverse metadata mismatch`);
    }
  }

  const adj = new Map();
  for (const id of stationIds) {
    adj.set(id, []);
  }
  for (const line of pack.lines) {
    for (let i = 0; i < line.stations.length - 1; i += 1) {
      const u = line.stations.at(i);
      const v = line.stations.at(i + 1);
      adj.get(u)?.push(v);
      adj.get(v)?.push(u);
    }
  }
  for (const edge of pack.interchanges) {
    adj.get(edge.a)?.push(edge.b);
  }

  const start = pack.lines.at(0).stations.at(0);
  const visited = new Set([start]);
  const queue = [start];
  while (queue.length > 0) {
    const curr = queue.shift();
    for (const next of adj.get(curr) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }

  if (visited.size !== stationIds.size) {
    const unreachable = [...stationIds].filter((id) => !visited.has(id));
    errors.push(
      `Network graph is disconnected: ${unreachable.length} unreachable stations (first: ${unreachable.at(0)})`,
    );
  }

  return errors;
}
