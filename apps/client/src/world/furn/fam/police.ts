import { CELL_GATE } from "@yutopia/shared/fam/police";
import { ball, box, cyl, type Look, type Model, rod } from "../kit";
import { P, shade } from "../palette";

// Plan 152 phases 4 and 7 (docs/plan/152-police-quality.md): the police station's own pieces, in the kit's frame (x
// across the footprint, z down it toward the room — the front at z = h — y up, metres). The holding cell's bars (a
// plain run, and one with the gate's gap — the gate's the view's, tp/cell3d.ts, swung as prisoners come and go), its
// steel bunk and its toilet-and-sink; the booking corner's mugshot backdrop and station; the evidence cage, the gun
// rack, the flags, the dispatcher's console and the wanted board. Their catalog entries, shapes and measures in the
// shared fam/police.ts.

export const LOOKS: Record<string, readonly string[]> = {
  cell_bars: ["Painted steel"],
  cell_gate_bars: ["Painted steel"],
  cell_bunk: ["Steel, blue mattress"],
  cell_toilet: ["Stainless steel"],
  mugshot_board: ["Height chart"],
  booking_station: ["Camera and fingerprint glass"],
  evidence_cage: ["Wire mesh, padlocked"],
  gun_rack: ["Steel, glass front"],
  flag_pair: ["Town and police"],
  dispatch_console: ["Radios and screens"],
  wanted_board: ["Cork, wanted posters"],
  agency_cage: ["Wire cage, the night's gear"],
  map_table: ["The town under glass"],
};

const C = {
  bars: 0x3a3e42,
  barsDark: 0x2a2d30,
  mattress: 0x2e4f7a,
  steelSatin: 0xa7abae,
  chart: 0xe6e2d6,
  chartLine: 0x2b2a26,
  navy: 0x1f2d4a,
  gold: 0xc9a24a,
  townBlue: 0x2f6db0,
  cork: 0xa77a4c,
  red: 0xb3262c,
  screen: 0x8fc0de,
  screenDim: 0x4f7f9c,
  mesh: 0x4d5357,
};

/** A run of bars across the footprint's middle (x from a to b), 2.4 m, a frame along their top and a rail low down. */
function barsRun(m: Model, a: number, b: number) {
  const z = 0.5;
  const n = Math.round((b - a) / 0.15);
  for (let i = 0; i <= n; i++) m.add(cyl(0.016, 0.016, 2.34, 8), C.bars, { at: [a + ((b - a) * i) / n, 0, z] });
  m.add(box([b - a + 0.04, 0.06, 0.08]), C.barsDark, { at: [(a + b) / 2, 2.37, z] });
  m.add(box([b - a + 0.02, 0.05, 0.06]), C.barsDark, { at: [(a + b) / 2, 0.125, z] });
  m.add(box([b - a + 0.02, 0.04, 0.06]), C.barsDark, { at: [(a + b) / 2, 1.2, z] });
}

function cellBars(m: Model) {
  barsRun(m, 0.3, 3.7);
}

/** The gated run: bars either side of the gate's gap, a post each side of it (the hinge's, the lock's), the frame
 *  over it; the gate's the view's (tp/cell3d.ts) */
function cellGateBars(m: Model) {
  barsRun(m, 0.3, CELL_GATE.u0 - 0.03);
  barsRun(m, CELL_GATE.u1 + 0.03, 3.7);
  for (const x of [CELL_GATE.u0 - 0.01, CELL_GATE.u1 + 0.01])
    m.add(box([0.05, 2.4, 0.07]), C.barsDark, { at: [x, 1.2, 0.5] });
  m.add(box([CELL_GATE.u1 - CELL_GATE.u0, 0.1, 0.08]), C.barsDark, { at: [2, 2.35, 0.5] });
  // (the lock's box on the far post)
  m.add(box([0.1, 0.16, 0.1]), C.steelSatin, { at: [CELL_GATE.u1 + 0.01, 1.05, 0.5] });
}

/** The bunk: a steel slab on two brackets off the wall, its lip turned down, a thin blue vinyl mattress */
function cellBunk(m: Model) {
  const y = 0.42;
  m.add(box([1.9, 0.03, 0.72]), P.steelLight, { at: [1, y, 0.44] });
  m.add(box([1.9, 0.08, 0.02]), P.steelLight, { at: [1, y - 0.03, 0.8] });
  for (const x of [0.25, 1.75]) {
    m.add(box([0.05, 0.3, 0.05]), P.steel, { at: [x, y - 0.16, 0.12] });
    m.add(box([0.05, 0.04, 0.6]), P.steel, { at: [x, y - 0.04, 0.4], rot: [0.35, 0, 0] });
  }
  // (on legs at its front too: a bunk takes a body's weight)
  for (const x of [0.12, 1.88]) m.add(box([0.04, y, 0.04]), P.steel, { at: [x, y / 2, 0.76] });
  m.add(box([1.84, 0.06, 0.66], 0.02), C.mattress, { at: [1, y + 0.045, 0.44] });
}

/** The combination unit: a stainless block against the wall, its bowl out front, the basin on its top and the push
 *  buttons */
function cellToilet(m: Model) {
  m.add(box([0.58, 0.95, 0.24], 0.01), C.steelSatin, { at: [0.5, 0.475, 0.2] });
  // the basin let into its top, the spout and the buttons
  m.add(box([0.4, 0.02, 0.16]), shade(C.steelSatin, 0.7), { at: [0.5, 0.955, 0.2] });
  m.add(box([0.03, 0.06, 0.05]), P.chrome, { at: [0.5, 0.99, 0.12] });
  for (const x of [0.38, 0.62])
    m.add(cyl(0.018, 0.018, 0.012, 10), P.chrome, { at: [x, 0.8, 0.325], rot: [Math.PI / 2, 0, 0] });
  // the bowl: its pedestal and its rim (no seat)
  m.add(cyl(0.17, 0.19, 0.36, 14), C.steelSatin, { at: [0.5, 0, 0.42] });
  m.add(cyl(0.2, 0.2, 0.04, 16), shade(C.steelSatin, 1.05), { at: [0.5, 0.36, 0.42] });
  m.add(cyl(0.15, 0.15, 0.005, 14), shade(C.steelSatin, 0.55), { at: [0.5, 0.4, 0.42] });
}

/** The backdrop a suspect stands against: a white board on two feet, the height lines (every 10 cm, the half metres
 *  bold) and their numbers' marks, the station's badge at its top */
function mugshotBoard(m: Model) {
  m.add(box([0.88, 2.0, 0.03]), C.chart, { at: [0.5, 1.1, 0.2] });
  for (let h = 1.2; h <= 2.05; h += 0.1) {
    const bold = Math.abs(h * 10 - Math.round(h * 2) * 5) < 0.01;
    m.add(box([bold ? 0.84 : 0.6, bold ? 0.012 : 0.006, 0.004]), C.chartLine, {
      at: [0.5, h, 0.218],
    });
    m.add(box([0.06, 0.03, 0.004]), C.chartLine, { at: [0.1, h + 0.025, 0.218] });
  }
  m.add(cyl(0.06, 0.06, 0.006, 16), C.gold, { at: [0.5, 2.03, 0.218], rot: [Math.PI / 2, 0, 0] });
  // the frame round it, the two feet
  m.add(box([0.9, 0.03, 0.04]), P.alumDark, { at: [0.5, 2.115, 0.2] });
  for (const x of [0.06, 0.94]) {
    m.add(box([0.03, 2.1, 0.04]), P.alumDark, { at: [x, 1.07, 0.2] });
    m.add(box([0.05, 0.03, 0.34]), P.alumDark, { at: [x, 0.015, 0.27] });
  }
}

/** The booking station: a grey pedestal, the fingerprint glass and its screen on its top, the camera on its arm
 *  above, looking out the front */
function bookingStation(m: Model) {
  m.add(box([0.46, 0.92, 0.4], 0.01), P.putty, { at: [0.5, 0.46, 0.5] });
  m.add(box([0.48, 0.03, 0.42]), P.graphite, { at: [0.5, 0.935, 0.5] });
  // the glass (lit green under) and the little screen tilted back
  m.add(box([0.14, 0.01, 0.12]), P.ledGreen, { at: [0.43, 0.955, 0.6], glow: true });
  m.add(box([0.2, 0.13, 0.015]), P.plastic, { at: [0.58, 1.03, 0.4], rot: [-0.4, 0, 0] });
  m.add(box([0.18, 0.11, 0.004]), C.screen, { at: [0.58, 1.03, 0.41], rot: [-0.4, 0, 0], glow: true });
  // the camera's pole and arm, the camera and its lens
  m.add(cyl(0.018, 0.018, 0.62, 8), P.steel, { at: [0.5, 0.95, 0.32] });
  m.add(box([0.04, 0.04, 0.22]), P.steel, { at: [0.5, 1.56, 0.42] });
  m.add(box([0.12, 0.09, 0.14], 0.01), P.plastic, { at: [0.5, 1.56, 0.56] });
  m.add(rod(0.03, 0.03, 0.06, "z", 12), P.vinyl, { at: [0.5, 1.56, 0.66] });
  m.add(cyl(0.022, 0.022, 0.003, 12), P.glass, { at: [0.5, 1.56, 0.692], rot: [Math.PI / 2, 0, 0] });
}

/** The evidence lockers: a steel frame, three columns of four wire-mesh doors, a padlock and a number on each */
function evidenceCage(m: Model) {
  m.add(box([1.9, 2.0, 0.04]), P.steel, { at: [1, 1.0, 0.12] });
  for (const x of [0.06, 0.68, 1.32, 1.94]) m.add(box([0.04, 2.0, 0.55]), P.steel, { at: [x, 1.0, 0.38] });
  for (const y of [0.02, 0.5, 1.0, 1.5, 1.98]) m.add(box([1.9, 0.04, 0.55]), P.steel, { at: [1, y, 0.38] });
  for (let c = 0; c < 3; c++)
    for (let r = 0; r < 4; r++) {
      const x = 0.37 + c * 0.63;
      const y = 0.26 + r * 0.49;
      m.add(box([0.56, 0.44, 0.01]), C.mesh, { at: [x, y, 0.64], glass: 0.55 });
      m.add(box([0.58, 0.02, 0.02]), P.steel, { at: [x, y + 0.22, 0.645] });
      m.add(box([0.58, 0.02, 0.02]), P.steel, { at: [x, y - 0.22, 0.645] });
      m.add(box([0.05, 0.06, 0.02]), P.brass, { at: [x + 0.22, y, 0.66] });
      m.add(box([0.08, 0.04, 0.003]), P.paperWhite, { at: [x - 0.2, y + 0.16, 0.652] });
      // (what's inside: a box or a bag behind the mesh)
      if ((c + r) % 2 === 0) m.add(box([0.3, 0.2, 0.3]), P.cream, { at: [x, y - 0.11, 0.38] });
    }
}

/** The gun rack: a steel cabinet, its glass door showing three long guns upright, the locking bar across it */
function gunRack(m: Model) {
  m.add(box([0.84, 1.9, 0.4], 0.01), P.steel, { at: [0.5, 0.95, 0.3] });
  m.add(box([0.74, 1.7, 0.01]), P.glass, { at: [0.5, 1.0, 0.505], glass: 0.35 });
  for (const x of [0.28, 0.5, 0.72]) {
    m.add(box([0.05, 0.2, 0.08]), P.walnutDark, { at: [x, 0.3, 0.35] });
    m.add(box([0.03, 0.9, 0.04]), P.plastic, { at: [x, 0.85, 0.35] });
    m.add(rod(0.008, 0.008, 0.05, "z", 6), P.plastic, { at: [x, 1.33, 0.35] });
  }
  m.add(box([0.86, 0.05, 0.04]), P.steelLight, { at: [0.5, 1.0, 0.53] });
  m.add(box([0.06, 0.08, 0.04]), P.brass, { at: [0.84, 1.0, 0.56] });
}

/** Two flags on their poles in one weighted base: the town's blue and white, the police's navy with its gold star */
function flagPair(m: Model) {
  m.add(cyl(0.2, 0.22, 0.06, 18), P.walnutDark, { at: [0.5, 0, 0.5] });
  for (const [dx, cloth, field] of [
    [-0.07, C.townBlue, P.white],
    [0.07, C.navy, C.gold],
  ] as const) {
    const x = 0.5 + dx;
    m.add(cyl(0.013, 0.013, 2.2, 8), C.gold, { at: [x, 0.06, 0.5] });
    m.add(ball(0.03, 8), C.gold, { at: [x, 2.29, 0.5] });
    // (hanging in folds from near the top: a few panels, each a little turned)
    for (let i = 0; i < 4; i++)
      m.add(box([0.1, 0.9, 0.006]), cloth, {
        at: [x + Math.sign(dx) * (0.06 + i * 0.075), 1.72, 0.5 + (i % 2 ? 0.02 : -0.02)],
        rot: [0, (i % 2 ? 0.25 : -0.25) * Math.sign(dx), 0],
      });
    m.add(box([0.14, 0.14, 0.008]), field, { at: [x + Math.sign(dx) * 0.16, 1.88, 0.52] });
  }
}

/** The dispatcher's console: a long desk, a rack of radios at its end with their lit faces, three screens on arms,
 *  a gooseneck microphone, the keyboard and the town's map laid on it */
function dispatchConsole(m: Model) {
  const top = 0.76;
  m.add(box([1.9, 0.04, 0.76], 0.008), P.graphite, { at: [1, top - 0.02, 0.48] });
  for (const x of [0.08, 1.92]) m.add(box([0.06, top - 0.04, 0.7]), P.steel, { at: [x, (top - 0.04) / 2, 0.46] });
  m.add(box([1.78, 0.5, 0.03]), P.steel, { at: [1, 0.42, 0.14] });
  // the radio rack and its radios
  m.add(box([0.42, 0.5, 0.36]), P.plastic, { at: [1.68, top + 0.25, 0.3] });
  for (let i = 0; i < 4; i++) {
    m.add(box([0.38, 0.09, 0.01]), P.vinyl, { at: [1.68, top + 0.06 + i * 0.115, 0.485] });
    m.add(box([0.12, 0.035, 0.004]), i % 2 ? P.ledGreen : P.led, {
      at: [1.6, top + 0.07 + i * 0.115, 0.492],
      glow: true,
    });
  }
  // the three screens on their arm
  m.add(box([0.06, 0.32, 0.06]), P.steel, { at: [0.75, top + 0.16, 0.2] });
  for (const [x, a] of [
    [0.36, 0.3],
    [0.75, 0],
    [1.14, -0.3],
  ] as const) {
    m.add(box([0.42, 0.27, 0.03]), P.plastic, { at: [x, top + 0.42, 0.24], rot: [0, a, 0] });
    m.add(box([0.39, 0.24, 0.004]), a ? C.screenDim : C.screen, {
      at: [x, top + 0.42, 0.257],
      rot: [0, a, 0],
      glow: true,
    });
  }
  // the keyboard, the mic on its gooseneck, the map
  m.add(box([0.44, 0.02, 0.14]), P.plastic, { at: [0.75, top + 0.01, 0.62] });
  m.add(box([0.08, 0.03, 0.08]), P.plastic, { at: [1.3, top + 0.015, 0.6] });
  m.add(cyl(0.006, 0.006, 0.3, 6), P.chrome, { at: [1.3, top + 0.03, 0.6], rot: [0.35, 0, 0] });
  m.add(cyl(0.015, 0.02, 0.06, 8), P.vinyl, { at: [1.3, top + 0.3, 0.7], rot: [1.2, 0, 0] });
  m.add(box([0.5, 0.004, 0.34]), P.paper, { at: [0.32, top + 0.002, 0.6], rot: [0, 0.08, 0] });
}

/** The wanted board: cork in a frame on two legs, WANTED across its top in red, posters pinned (a face's shapes on
 *  each, the bar of a name under), the cards of the day's calls */
function wantedBoard(m: Model, o: Look) {
  m.add(box([1.76, 1.1, 0.03]), C.cork, { at: [1, 1.35, 0.3] });
  m.add(box([1.8, 0.04, 0.05]), P.walnutDark, { at: [1, 1.92, 0.3] });
  m.add(box([1.8, 0.04, 0.05]), P.walnutDark, { at: [1, 0.78, 0.3] });
  for (const x of [0.12, 1.88]) {
    m.add(box([0.05, 1.9, 0.05]), P.walnutDark, { at: [x, 0.95, 0.3] });
    m.add(box([0.06, 0.04, 0.38]), P.walnutDark, { at: [x, 0.02, 0.3] });
  }
  m.add(box([1.2, 0.1, 0.006]), C.red, { at: [1, 1.82, 0.318] });
  // the posters: three of them, a face (head and shoulders) on each, its name's bar
  for (let i = 0; i < 3; i++) {
    const x = 0.45 + i * 0.55;
    const y = 1.4 + ((o.seed + i) % 2) * 0.04;
    m.add(box([0.36, 0.48, 0.003]), P.paperWhite, { at: [x, y, 0.318], rot: [0, 0, ((i % 3) - 1) * 0.03] });
    m.add(box([0.22, 0.14, 0.002]), P.ink, { at: [x, y - 0.02, 0.321] });
    m.add(cyl(0.06, 0.06, 0.002, 12), shade(P.putty, 0.8), { at: [x, y + 0.11, 0.321], rot: [Math.PI / 2, 0, 0] });
    m.add(box([0.26, 0.03, 0.002]), C.red, { at: [x, y + 0.2, 0.321] });
    m.add(box([0.22, 0.02, 0.002]), P.ink, { at: [x, y - 0.17, 0.321] });
    m.add(ball(0.012, 6), C.red, { at: [x, y + 0.22, 0.325] });
  }
  // the day's cards along the bottom
  for (let i = 0; i < 5; i++)
    m.add(box([0.18, 0.12, 0.003]), i % 2 ? P.cream : P.paper, {
      at: [0.3 + i * 0.35, 0.95, 0.318],
      rot: [0, 0, (i - 2) * 0.04],
    });
}

/** (plan 172) The agency's cage: a wire cage to the ceiling's height, its gate ajar on a chain — inside, a shelf of
 *  flares, a floodlamp, the torches charging, a coil of rope; a brass plate on the gate */
function agencyCage(m: Model) {
  // the frame and the back
  m.add(box([1.9, 2.1, 0.03]), P.steel, { at: [1, 1.05, 0.1] });
  for (const x of [0.07, 1.93]) m.add(box([0.05, 2.1, 0.66]), P.steel, { at: [x, 1.05, 0.43] });
  for (const y of [0.03, 2.07]) m.add(box([1.9, 0.05, 0.66]), P.steel, { at: [1, y, 0.43] });
  m.add(box([0.05, 2.1, 0.05]), P.steel, { at: [1.0, 1.05, 0.74] });
  // the mesh: the fixed half, and the gate swung a little out
  m.add(box([0.9, 2.0, 0.008]), C.mesh, { at: [0.53, 1.05, 0.75], glass: 0.5 });
  m.add(box([0.86, 2.0, 0.008]), C.mesh, { at: [1.5, 1.05, 0.82], rot: [0, -0.18, 0], glass: 0.5 });
  for (const y of [0.08, 1.05, 2.02])
    m.add(box([0.88, 0.03, 0.03]), P.steel, { at: [1.5, y, 0.82], rot: [0, -0.18, 0] });
  m.add(box([0.12, 0.07, 0.01]), P.brass, { at: [1.3, 1.5, 0.8], rot: [0, -0.18, 0] });
  m.add(box([0.05, 0.07, 0.03]), P.brass, { at: [1.08, 1.05, 0.78] });
  // the shelves and what's on them
  for (const y of [0.7, 1.35]) m.add(box([1.8, 0.03, 0.5]), P.steelLight, { at: [1, y, 0.4] });
  for (let i = 0; i < 5; i++) m.add(cyl(0.018, 0.018, 0.26, 8), C.red, { at: [0.3 + i * 0.09, 0.72, 0.4] });
  m.add(box([0.3, 0.26, 0.2]), 0xd9b23a, { at: [1.4, 0.85, 0.4] });
  m.add(cyl(0.11, 0.11, 0.03, 14), C.screen, { at: [1.4, 0.87, 0.51], rot: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) m.add(cyl(0.022, 0.03, 0.2, 8), P.plastic, { at: [0.35 + i * 0.16, 1.37, 0.4] });
  m.add(cyl(0.16, 0.16, 0.1, 14), P.cream, { at: [1.45, 1.42, 0.4] });
  m.add(box([0.5, 0.3, 0.36]), P.walnutDark, { at: [0.5, 0.2, 0.4] });
  m.add(box([0.4, 0.4, 0.34]), P.cream, { at: [1.4, 0.24, 0.4] });
}

/** (plan 172) The map table: an oak table, the town's map under glass (the roads, the lake, the wood), pins and a
 *  red thread between them, a brass lamp on its arm, a ruler and a pencil */
function mapTable(m: Model) {
  for (const [x, z] of [
    [0.2, 0.2],
    [1.8, 0.2],
    [0.2, 0.8],
    [1.8, 0.8],
  ])
    m.add(box([0.07, 0.74, 0.07]), P.walnutDark, { at: [x, 0.37, z] });
  m.add(box([1.8, 0.05, 0.8], 0.01), P.walnut, { at: [1, 0.765, 0.5] });
  m.add(box([1.8, 0.06, 0.04]), P.walnutDark, { at: [1, 0.7, 0.14] });
  m.add(box([1.8, 0.06, 0.04]), P.walnutDark, { at: [1, 0.7, 0.86] });
  // the map: paper, the wood and the lake, the roads
  m.add(box([1.6, 0.004, 0.66]), P.paper, { at: [1, 0.793, 0.5] });
  m.add(box([0.5, 0.002, 0.3]), 0x6f8f5a, { at: [0.52, 0.796, 0.36] });
  m.add(box([0.3, 0.002, 0.2]), 0x7fa9c4, { at: [1.5, 0.796, 0.62], rot: [0, 0.3, 0] });
  m.add(box([1.5, 0.002, 0.02]), P.ink, { at: [1, 0.797, 0.52] });
  m.add(box([0.02, 0.002, 0.6]), P.ink, { at: [0.95, 0.797, 0.5] });
  m.add(box([0.6, 0.002, 0.015]), P.ink, { at: [1.3, 0.797, 0.34], rot: [0, 0.5, 0] });
  m.add(box([1.64, 0.006, 0.7]), P.glass, { at: [1, 0.802, 0.5], glass: 0.25 });
  // the pins, the thread
  const pins: [number, number][] = [
    [0.5, 0.35],
    [0.95, 0.52],
    [1.35, 0.4],
    [1.5, 0.62],
  ];
  for (const [x, z] of pins) {
    m.add(cyl(0.003, 0.003, 0.03, 5), P.steelLight, { at: [x, 0.805, z] });
    m.add(ball(0.012, 6), C.red, { at: [x, 0.838, z] });
  }
  for (let i = 0; i + 1 < pins.length; i++) {
    const [ax, az] = pins[i];
    const [bx, bz] = pins[i + 1];
    m.add(box([Math.hypot(bx - ax, bz - az), 0.003, 0.004]), C.red, {
      at: [(ax + bx) / 2, 0.832, (az + bz) / 2],
      rot: [0, -Math.atan2(bz - az, bx - ax), 0],
    });
  }
  // the lamp, the ruler, the pencil
  m.add(cyl(0.07, 0.08, 0.02, 12), P.brass, { at: [0.25, 0.8, 0.22] });
  m.add(cyl(0.008, 0.008, 0.36, 6), P.brass, { at: [0.25, 0.8, 0.22] });
  m.add(box([0.2, 0.012, 0.012]), P.brass, { at: [0.34, 1.16, 0.26], rot: [0, -0.4, 0] });
  m.add(cyl(0.02, 0.07, 0.07, 12), 0x2f5d48, { at: [0.44, 1.13, 0.3] });
  m.add(box([0.4, 0.004, 0.03]), P.oak, { at: [1.4, 0.808, 0.8], rot: [0, 0.15, 0] });
  m.add(rod(0.004, 0.004, 0.16, "x", 6), 0xd9b23a, { at: [0.7, 0.81, 0.78] });
}

export const DRAW: Record<string, (m: Model, o: Look) => void> = {
  agency_cage: agencyCage,
  map_table: mapTable,
  cell_bars: cellBars,
  cell_gate_bars: cellGateBars,
  cell_bunk: cellBunk,
  cell_toilet: cellToilet,
  mugshot_board: mugshotBoard,
  booking_station: bookingStation,
  evidence_cage: evidenceCage,
  gun_rack: gunRack,
  flag_pair: flagPair,
  dispatch_console: dispatchConsole,
  wanted_board: wantedBoard,
};
