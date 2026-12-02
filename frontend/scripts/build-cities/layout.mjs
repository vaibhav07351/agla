import { haversineKm } from './segments.mjs';

const CO_LOCATED_KM = 0.35;

/**
 * Octilinear (0 / 45 / 90 degree) schematic anchor coordinates on a 1000x1000 transit canvas.
 * Keys are line IDs; inner maps map station index -> { x, y }. Intermediate stops between
 * consecutive anchors are spaced evenly along straight octilinear segments.
 */
const LINE_ANCHORS = new Map([
  [
    'dmrc-yellow',
    new Map([
      [0, { x: 420, y: 60 }], // Samaypur Badli
      [2, { x: 460, y: 100 }], // Haiderpur Badli Mor (45 deg)
      [5, { x: 460, y: 175 }], // Azadpur
      [11, { x: 460, y: 315 }], // Kashmere Gate
      [14, { x: 460, y: 385 }], // New Delhi
      [15, { x: 460, y: 415 }], // Rajiv Chowk
      [17, { x: 460, y: 480 }], // Central Secretariat
      [21, { x: 460, y: 565 }], // Dilli Haat - INA
      [24, { x: 460, y: 635 }], // Hauz Khas
      [27, { x: 460, y: 705 }], // Qutab Minar
      [33, { x: 460, y: 845 }], // Sikanderpur
      [36, { x: 460, y: 925 }], // Millennium City Centre
    ]),
  ],
  [
    'dmrc-red',
    new Map([
      [0, { x: 175, y: 130 }], // Rithala
      [3, { x: 235, y: 190 }], // Madhuban Chowk (45 deg)
      [5, { x: 280, y: 235 }], // Netaji Subhash Place (45 deg)
      [8, { x: 330, y: 285 }], // Inderlok (45 deg)
      [10, { x: 360, y: 315 }], // Pratap Nagar (45 deg)
      [13, { x: 460, y: 315 }], // Kashmere Gate (horizontal)
      [15, { x: 525, y: 250 }], // Seelampur (45 deg)
      [16, { x: 625, y: 250 }], // Welcome (horizontal)
      [28, { x: 845, y: 250 }], // Shaheed Sthal (horizontal)
    ]),
  ],
  [
    'dmrc-blue',
    new Map([
      [0, { x: 90, y: 650 }], // Dwarka Sector 21
      [8, { x: 90, y: 520 }], // Dwarka (vertical)
      [13, { x: 140, y: 470 }], // Janakpuri West (45 deg)
      [18, { x: 195, y: 415 }], // Rajouri Garden (45 deg)
      [21, { x: 245, y: 415 }], // Kirti Nagar (horizontal)
      [28, { x: 460, y: 415 }], // Rajiv Chowk (horizontal)
      [30, { x: 525, y: 415 }], // Mandi House (horizontal)
      [33, { x: 605, y: 415 }], // Yamuna Bank (horizontal)
      [35, { x: 645, y: 455 }], // Mayur Vihar - I (45 deg)
      [37, { x: 685, y: 495 }], // New Ashok Nagar (45 deg)
      [41, { x: 745, y: 555 }], // Botanical Garden (45 deg)
      [45, { x: 815, y: 555 }], // Noida Sector 52 (horizontal)
      [49, { x: 895, y: 555 }], // Noida Electronic City (horizontal)
    ]),
  ],
  [
    'dmrc-blue-branch',
    new Map([
      [0, { x: 605, y: 415 }], // Yamuna Bank
      [4, { x: 685, y: 335 }], // Karkarduma (45 deg)
      [5, { x: 715, y: 335 }], // Anand Vihar (horizontal)
      [7, { x: 775, y: 275 }], // Vaishali (45 deg)
    ]),
  ],
  [
    'dmrc-green',
    new Map([
      [0, { x: 330, y: 285 }], // Inderlok
      [1, { x: 305, y: 310 }], // Ashok Park Main (45 deg)
      [3, { x: 245, y: 310 }], // Punjabi Bagh West (horizontal)
      [21, { x: 40, y: 310 }], // Brigadier Hoshiyar Singh (horizontal)
    ]),
  ],
  [
    'dmrc-green-branch',
    new Map([
      [0, { x: 305, y: 310 }], // Ashok Park Main
      [1, { x: 245, y: 370 }], // Satguru Ramsingh Marg (45 deg)
      [2, { x: 245, y: 415 }], // Kirti Nagar (vertical)
    ]),
  ],
  [
    'dmrc-violet',
    new Map([
      [0, { x: 460, y: 315 }], // Kashmere Gate
      [4, { x: 525, y: 380 }], // ITO (45 deg)
      [5, { x: 525, y: 415 }], // Mandi House (vertical)
      [7, { x: 460, y: 480 }], // Central Secretariat (45 deg)
      [11, { x: 615, y: 635 }], // Lajpat Nagar (45 deg)
      [15, { x: 615, y: 705 }], // Kalkaji Mandir (vertical)
      [33, { x: 615, y: 950 }], // Raja Nahar Singh (vertical)
    ]),
  ],
  [
    'dmrc-pink-ring',
    new Map([
      [0, { x: 625, y: 175 }], // Maujpur-Babarpur
      [2, { x: 625, y: 250 }], // Welcome (vertical)
      [6, { x: 685, y: 335 }], // Karkarduma
      [7, { x: 715, y: 335 }], // Anand Vihar (horizontal)
      [10, { x: 715, y: 385 }], // East Vinod Nagar (vertical)
      [13, { x: 645, y: 455 }], // Mayur Vihar - I (45 deg)
      [14, { x: 615, y: 525 }], // Sarai Kale Khan - Nizamuddin
      [17, { x: 615, y: 635 }], // Lajpat Nagar (45 deg)
      [18, { x: 545, y: 565 }], // South Extension (45 deg)
      [19, { x: 460, y: 565 }], // Dilli Haat - INA (horizontal)
      [23, { x: 295, y: 565 }], // Durgabai Deshmukh South Campus (horizontal)
      [27, { x: 195, y: 415 }], // Rajouri Garden
      [29, { x: 245, y: 310 }], // Punjabi Bagh West
      [31, { x: 280, y: 235 }], // Netaji Subhash Place
      [33, { x: 460, y: 175 }], // Azadpur
      [34, { x: 495, y: 140 }], // Majlis Park (45 deg)
      [38, { x: 590, y: 140 }], // Soorghat (horizontal)
      [43, { x: 625, y: 175 }], // Maujpur-Babarpur (45 deg)
    ]),
  ],
  [
    'dmrc-pink-shiv-vihar',
    new Map([
      [0, { x: 625, y: 175 }], // Maujpur-Babarpur
      [3, { x: 625, y: 95 }], // Shiv Vihar (vertical)
    ]),
  ],
  [
    'dmrc-magenta',
    new Map([
      [0, { x: 745, y: 555 }], // Botanical Garden
      [2, { x: 670, y: 630 }], // Kalindi Kunj (45 deg)
      [8, { x: 615, y: 705 }], // Kalkaji Mandir
      [13, { x: 460, y: 635 }], // Hauz Khas
      [19, { x: 260, y: 635 }], // Terminal 1 IGI Airport (horizontal)
      [24, { x: 140, y: 470 }], // Janakpuri West
      [25, { x: 115, y: 445 }], // Krishna Park Extension (45 deg)
    ]),
  ],
  [
    'dmrc-magenta-north',
    new Map([
      [0, { x: 495, y: 140 }], // Majlis Park
      [2, { x: 460, y: 100 }], // Haiderpur Badli Mor
      [5, { x: 235, y: 190 }], // Madhuban Chowk
      [6, { x: 195, y: 190 }], // Deepali Chowk (horizontal)
    ]),
  ],
  [
    'dmrc-airport',
    new Map([
      [0, { x: 460, y: 385 }], // New Delhi
      [1, { x: 400, y: 445 }], // Shivaji Stadium (45 deg)
      [2, { x: 295, y: 535 }], // Dhaula Kuan
      [5, { x: 90, y: 650 }], // Dwarka Sector 21
      [6, { x: 55, y: 685 }], // Yashobhoomi Dwarka Sector 25 (45 deg)
    ]),
  ],
  [
    'dmrc-grey',
    new Map([
      [0, { x: 90, y: 520 }], // Dwarka
      [3, { x: 35, y: 520 }], // Dhansa Bus Stand (horizontal)
    ]),
  ],
  [
    'rapid-main',
    new Map([
      [0, { x: 515, y: 960 }], // Sector 55-56
      [4, { x: 515, y: 900 }], // DLF Phase 1 (vertical)
      [5, { x: 460, y: 845 }], // Sikanderpur (45 deg)
      [6, { x: 390, y: 845 }], // DLF Phase 2 (horizontal)
    ]),
  ],
  [
    'rapid-loop',
    new Map([
      [0, { x: 390, y: 845 }], // DLF Phase 2
      [1, { x: 290, y: 845 }], // DLF Phase 3 (horizontal)
      [2, { x: 290, y: 775 }], // Moulsari Avenue (vertical)
      [3, { x: 340, y: 775 }], // Cyber City (horizontal)
      [4, { x: 390, y: 775 }], // Belvedere Towers (horizontal)
      [5, { x: 390, y: 845 }], // DLF Phase 2 (vertical)
    ]),
  ],
  [
    'nmrc-aqua',
    new Map([
      [0, { x: 815, y: 580 }], // Noida Sector 51
      [16, { x: 815, y: 820 }], // Pari Chowk (vertical)
      [20, { x: 885, y: 890 }], // Depot (45 deg)
    ]),
  ],
  [
    'ncrtc-namo-bharat',
    new Map([
      [0, { x: 635, y: 525 }], // Sarai Kale Khan
      [1, { x: 705, y: 495 }], // New Ashok Nagar
      [2, { x: 735, y: 335 }], // Anand Vihar
      [4, { x: 845, y: 225 }], // Ghaziabad (45 deg)
      [6, { x: 875, y: 195 }], // Duhai (45 deg)
      [10, { x: 915, y: 155 }], // Meerut South (45 deg)
      [13, { x: 915, y: 60 }], // Modipuram (vertical)
    ]),
  ],
  [
    'ncrtc-namo-bharat-duhai-depot',
    new Map([
      [0, { x: 875, y: 195 }], // Duhai
      [1, { x: 925, y: 195 }], // Duhai Depot (horizontal)
    ]),
  ],
  [
    'meerut-line-1',
    new Map([
      [0, { x: 935, y: 155 }], // Meerut South
      [11, { x: 935, y: 60 }], // Modipuram (vertical)
    ]),
  ],
]);

function round1(value) {
  return Math.round(value * 10) / 10;
}

function interpolateLine(line, anchors) {
  const sortedIndices = [...anchors.keys()].sort((a, b) => a - b);
  const points = [];

  for (let s = 0; s < sortedIndices.length - 1; s += 1) {
    const startIdx = sortedIndices.at(s);
    const endIdx = sortedIndices.at(s + 1);
    const startPt = anchors.get(startIdx);
    const endPt = anchors.get(endIdx);
    const span = endIdx - startIdx;
    const fromOffset = s === 0 ? 0 : 1;

    for (let i = startIdx + fromOffset; i <= endIdx; i += 1) {
      const t = span === 0 ? 0 : (i - startIdx) / span;
      points.push({
        x: round1(startPt.x + (endPt.x - startPt.x) * t),
        y: round1(startPt.y + (endPt.y - startPt.y) * t),
      });
    }
  }

  return points;
}

/**
 * Group physically co-located same-ticket stations so multi-line hubs share one exact coordinate.
 */
function buildHubGroups(stationMap, interchanges) {
  const parent = new Map();
  for (const id of stationMap.keys()) {
    parent.set(id, id);
  }

  function find(x) {
    let root = x;
    while (parent.get(root) !== root) {
      root = parent.get(root);
    }
    let curr = x;
    while (curr !== root) {
      const next = parent.get(curr);
      parent.set(curr, root);
      curr = next;
    }
    return root;
  }

  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  }

  for (const edge of interchanges) {
    if (!edge.sameTicket) continue;
    const sa = stationMap.get(edge.a);
    const sb = stationMap.get(edge.b);
    if (!sa || !sb) continue;
    if (haversineKm(sa, sb) <= CO_LOCATED_KM) {
      union(edge.a, edge.b);
    }
  }

  const groups = new Map();
  for (const id of stationMap.keys()) {
    const root = find(id);
    const list = groups.get(root);
    if (list) list.push(id);
    else groups.set(root, [id]);
  }
  return groups;
}

/**
 * Compute octilinear schematic coordinates for every station on a 1000x1000 transit canvas.
 */
export function computeSchematicCoords(stationMap, interchanges, lines = []) {
  const projected = new Map();

  for (const line of lines) {
    const anchors = LINE_ANCHORS.get(line.id);
    if (!anchors) {
      throw new Error(`Missing octilinear layout anchors for line ${line.id}`);
    }
    const pts = interpolateLine(line, anchors);
    for (let i = 0; i < line.stations.length; i += 1) {
      const stId = line.stations.at(i);
      const pt = pts.at(i);
      if (stId && pt && !projected.has(stId)) {
        projected.set(stId, pt);
      }
    }
  }

  for (const id of stationMap.keys()) {
    if (!projected.has(id)) {
      projected.set(id, { x: 500, y: 500 });
    }
  }

  const hubs = buildHubGroups(stationMap, interchanges);
  for (const memberIds of hubs.values()) {
    if (memberIds.length <= 1) continue;
    let sumX = 0;
    let sumY = 0;
    for (const id of memberIds) {
      const point = projected.get(id);
      sumX += point.x;
      sumY += point.y;
    }
    const meanX = round1(sumX / memberIds.length);
    const meanY = round1(sumY / memberIds.length);
    for (const id of memberIds) {
      projected.set(id, { x: meanX, y: meanY });
    }
  }

  return projected;
}
