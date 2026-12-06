import { isKit, KINDS, KIT_KINDS, layoutOf, PALETTES, setLandAt, styleOf } from "./building-styles.ts";
import { cellKey as packCell } from "./cellkey.ts";
import {
  GROW_BIOMES,
  GROW_BLEND,
  GROW_LIMITS,
  GROW_SNAP,
  grownAt,
  grownLakeR,
  grownLand,
  grownLevel,
  grownMicro,
  grownNow,
  grownSand,
  grownTrees,
  growRegion,
  lakeBowl,
  setGrown,
} from "./grow.ts";
import {
  KART_CARPARK,
  KART_CLEARING,
  KART_FENCE,
  KART_GATE,
  KART_GROUND,
  KART_PARK,
  KART_ROAD,
  KART_TURN,
  KART_VERGE,
  kartSignPosts,
} from "./kart/land.ts";
import { kartCarBlocked, kartDeckAt, kartFloods, kartSurfaceAt, kartWalkBlocked, setKartLayout } from "./kart/park.ts";
import {
  BASE_LAND,
  beyondLand,
  beyondOf,
  inLandDrawn,
  isLandChunk,
  KART_LAND,
  landBounds,
  type Region,
  reachRects,
  STRIKE_LAND,
  setLand,
} from "./land.ts";
import {
  ALT,
  BUS_STOPS,
  CREEK,
  creekNear,
  creekWater,
  LAKE,
  LONG_LAND,
  LONG_ROAD,
  LONG_SIGNS,
  lakeR,
  longBridged,
  longForest,
  longLand,
  longS,
  NAMES,
  outOfTown,
  PADS,
  padAt,
  SHORE,
  SPINE,
} from "./longroad.ts";
import {
  STRIKE_CARPARK,
  STRIKE_CLEARING,
  STRIKE_GATE,
  STRIKE_PARK,
  STRIKE_ROAD,
  STRIKE_TURN,
  STRIKE_VERGE,
  STRIKE_WALL,
  STRIKE_YARD,
  strikeSignPosts,
  strikeWalkBlocked,
} from "./strike/land.ts";

// the world's land: today's, and the long road's past it (docs/plan/69-the-long-road.md)
if (LONG_ROAD) setLand([...BASE_LAND, ...LONG_LAND]);

// (what the game's 3D scenery needs of the park: from here, so the Grounds' chunks don't take the karts' whole module)
export { KART_CARPARK, KART_FENCE, KART_GATE, KART_PARK, KART_SIGN, KART_TURN, kartSignWings } from "./kart/land.ts";
export {
  crowdDraw,
  KART_BOWL,
  KART_CROWD,
  KART_DESK,
  KART_FOLK,
  KART_PADDOCK,
  KART_RACK,
  KART_SHED,
  KART_SHOW,
  KART_STANDS,
  KART_THINGS,
  KART_TOWER,
  kartBridged,
  kartFloods,
  kartLayoutNow,
  kartPloughAt,
  kartPloughed,
  kartSeats,
  kartShowNow,
  kartTrack,
  kartTrackNow,
  STAND_AISLE,
  STAND_WALL,
  setKartShow,
  standAisles,
  standLights,
  standRoof,
  TRACK_W,
  trackAt,
} from "./kart/park.ts";

import {
  DEPOT_GATEWAY,
  DEPOT_PYLON,
  DEPOT_SPAN,
  DEPOT_YARD,
  type DepotKit,
  depotDefsFor,
  depotKit,
  depotPoint,
  isFace,
  TOWN_DEPOT,
} from "./depots.ts";
import type { Footing } from "./footing.ts";
import {
  BRIDGE_RAILS,
  BRIDGE_STYLES,
  type BridgeDef,
  type BridgeRails,
  type BridgeStyle,
  type BuildingDef,
  decodeBytes,
  decodeHeights,
  type GroundsEdits,
  type GrowDef,
  NO_EDITS,
  type Section,
  type ThingDef,
  TREE_MASK,
  type WayDef,
} from "./grounds-edits.ts";

export type { DepotKit } from "./depots.ts";

import { BASE_HOME_LOTS, type HomeLotDef, inLot, lotFault } from "./homes.ts";
import { type AreaDef, type MapDef, worldShift } from "./map.ts";
import type { GroundWhat } from "./shapes/grounds.ts";
import { inSkateYard, SKATE_HALL, SKATE_SHOP, SKATE_YARD } from "./skate/parks.ts";

export { inSkateYard, SKATE_HALL, SKATE_YARD } from "./skate/parks.ts";

// The Grounds (docs/plan/27-the-grounds.md): the land round the headquarters
// made real — the campus, the woods inside the company's fence, the road out
// past the gatehouse and the company town across the river. Built from code,
// the same everywhere (the server's grid, both views, the site plan): nothing
// of it is stored or sent, only GROUNDS_VERSION.
//
// Units are tiles in the building's coords (the studio's corner at 0, 0; x
// east, z = map y south), the ground at y = 0 round the headquarters. A tile
// is about a metre: the Grounds are a kilometre across.

export const GROUNDS_VERSION = 3; // (2: the farm, docs/plan/31-the-day.md; 3: the Kart Park, docs/plan/46-the-karts.md)
// Marks the chunk for `pnpm budget` (the client fetches it once the world starts).
export const GROUNDS_CHUNK = "yutopia-grounds";
export const CHUNK = 32;
// The land's extent is data (land.ts: its regions — docs/plan/69-the-long-road.md L1): the box round
// it is `landBounds()`, what GROUNDS was. (The Kart Park's ground, plan 46, is one of them: `KART_LAND`.)
export {
  inLandBounds,
  isLandChunk,
  KART_LAND,
  landBounds,
  landChunks,
  landRegions,
  overlapsLand,
} from "./land.ts";

export type P = [number, number];
export type Surface = "snow" | "deep" | "path" | "asphalt" | "walk" | "ice" | "floor" | "rock" | "sand";

// ── noise (deterministic, no dependencies) ───────────────────────────────────
function hash2(x: number, z: number, s: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, s: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(xi, zi, s);
  const b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s);
  const d = hash2(xi + 1, zi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Fractal noise, −1..1. */
export function fbm(x: number, z: number, oct: number, s: number): number {
  let sum = 0;
  let norm = 0;
  let a = 1;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    sum += a * (vnoise(x * f, z * f, s + i * 17) * 2 - 1);
    norm += a;
    a *= 0.5;
    f *= 2.03;
  }
  return sum / norm;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** A seeded random for things placed by the Grounds (the same each time). */
export function groundsRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── lines: a centripetal-ish Catmull-Rom through the points, a sample a tile ──
function dense(pts: P[], closed = false, step = 1): P[] {
  const n = pts.length;
  const at = (i: number): P => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out: P[] = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

// ── the site ─────────────────────────────────────────────────────────────────
export type WayKind = "driveway" | "road" | "street" | "trail" | "walk";
export interface Way {
  key: string;
  kind: WayKind;
  name: string;
  w: number;
  pts: P[];
  closed?: boolean;
  /** a sample a tile along it */
  line: P[];
  /** the height the way runs at, per sample (the land smoothed under it) */
  h: number[];
  /** per sample: on a bridge (the land under it isn't flattened) */
  bridged: boolean[];
  /** a street's pavements, each side (0: none) */
  pave: number;
  /** it opens out from `w0` wide (and no pavements) at its start to its width over `n` samples
   *  (Main Street from the county road: docs/plan/33-the-look.md) */
  flare?: { n: number; w0: number };
  /** lamps along it (god mode's ways: grounds-edits.ts WayDef) */
  lamps?: boolean;
}
/** A way's half-width and its pavements' at sample i (a flared start narrower). */
export function wayHalf(w: Way, i: number): number {
  if (!w.flare || i >= w.flare.n) return w.w / 2;
  return lerp(w.flare.w0 / 2, w.w / 2, smooth(0, w.flare.n, i));
}
export function wayPave(w: Way, i: number): number {
  if (!w.flare || i >= w.flare.n) return w.pave;
  return w.pave * smooth(w.flare.n * 0.3, w.flare.n, i);
}
export type BuildingKind =
  | "hq"
  | "block"
  | "gatehouse"
  | "boathouse"
  | "shed"
  | "shelter"
  | "shop"
  | "bar"
  | "diner"
  | "hotel"
  | "house"
  | "church"
  | "gas"
  | "barn"
  | "silo"
  | "farmhouse"
  // (a disused warehouse: the skate hall's — docs/plan/103-the-skate.md F7c)
  | "warehouse"
  // (plan 110's city: building-styles.ts KINDS)
  | "townhouses"
  | "apartments"
  | "cornershop"
  | "office"
  | "school"
  | "police"
  | "fire"
  | "clinic"
  | "library"
  | "garage";
export interface Building {
  key: string;
  kind: BuildingKind;
  name: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  floors: number;
  /** the side its door is on */
  face: "n" | "s" | "e" | "w";
  /** you can walk in (its ground floor is part of the Grounds) */
  enter?: boolean;
  /** what its sign says (town) */
  sign?: string;
  /** shut for good: boarded, dark */
  vacant?: boolean;
  /** its ground floor is the stored ground floor's (shared building.ts BLOCKS) */
  stored?: boolean;
  /** the part of its plot that's built (the rest open ground: the gas station's forecourt under
   *  its canopy, driven in and walked); none: all of it */
  built?: { x0: number; z0: number; x1: number; z1: number };
  /** its walls' colour (god mode's: one of WALL_TINTS); none: its kind's own */
  tint?: string;
  /** its style (building-styles.ts: one of its kind's; none: seeded from its plot) — plan 110 */
  style?: string;
  /** its colours, each from its style's palette (none: seeded) — plan 110 F6a */
  colours?: { walls?: string; trim?: string; roof?: string; door?: string };
}
export interface Lamp {
  /** which lamp, for ever (docs/plan/53-the-god-mode.md): its way's and its place along it, or a name */
  key: string;
  x: number;
  z: number;
  ry: number; // which way its arm reaches (radians about y; 0 = +x)
  kind: "cobra" | "town" | "lone" | "porch" | "flood"; // (flood: the Kart Park's masts, drawn by the park)
}

const H = 36; // the studio's depth (the campus's own numbers: tp/campus.ts)
const W = 48;
// the parking lot (lot.ts, docs/plan/42-the-lot.md): its rectangle, the driveway's mouth on its
// north edge, its pavement along the building from x −13. A copy of lot.ts's own (lot.test.ts
// checks they agree): this module is lazy on the client, and one it shared with the page would
// be copied into every chunk that uses either (+7 KB on the page, +90 KB of the Grounds')
export const LOT = { x0: -56, z0: -8, x1: -10, z1: 60 };
export const LOT_MOUTH = { x: -40.6, z: -8, w: 9 };
export const LOT_PAVE = -13;
/** Its parked rows (their x spans, the pair as one) and where they run (z), a bay every 2.8:
 *  the site plan's drawing of it. */
export const LOT_ROWS = {
  xs: [
    [-49.8, -44.2],
    [-37, -25.8],
    [-18.6, -13],
  ] as [number, number][],
  z0: -0.8,
  z1: 52.8,
  bay: 2.8,
};
// the stored ground floor's rectangle (shared building.ts groundLevel and
// upgradeGround: the lobby, the lot and the blocks, GROUND_OFFSET −60, −10,
// 160 × 94): flat, at 0
export const SITE = { x0: -60, z0: -10, x1: 100, z1: 84 };
export const POND = { cx: -240, cz: -60, rx: 48, rz: 34 };
export const TOWER = { x: -34, z: -96 };
export const STATUE = { x: 420, z: -384 };
export const BENCH = { x: 120, z: -250 };
export const GATE = { x: -40, z: -360 };
export const TOWN = { x0: 296, z0: -560, x1: 536, z1: -366 };
export const PLAZA = { x0: 400, z0: -396, x1: 440, z1: -368 };
/** The farm (docs/plan/31-the-day.md): across the river, south of Main Street, a
 *  lane down from the square — the barn (you walk in), the silo, the farmhouse,
 *  a cornfield of dry stalks in the snow, a tractor, scarecrows. */
export const FARM = { x0: 330, z0: -334, x1: 505, z1: -205 };
/** The cornfield: rows running north–south, `CORN.row` tiles apart (the stalks
 *  don't stop you: you walk between them, and so does what waits there). */
export const CORN = { x0: 344, z0: -318, x1: 414, z1: -216, row: 2 };
export const TRACTOR = { x: 476, z: -270, ry: 0.35 };
export const SCARECROWS: { x: number; z: number; ry: number }[] = [
  { x: 369.5, z: -281.5, ry: 0.4 },
  { x: 397.5, z: -239.5, ry: -0.8 },
];
/** (2026-12-03, the user: "vaga junto ao meio-fio") The loading bays in Main Street's parking lanes, in front of the
 *  docks' doors (transport.ts DOCKS: the gas station, the diner, the market, the hardware, Motors — the north side, s 1 —
 *  and the hotel, s −1): x of the door, 11 m long (client tp/transport3d.ts kerbBay). No car parked in them. */
export const KERB_BAYS: readonly { x: number; s: 1 | -1 }[] = [
  { x: 317, s: 1 },
  { x: 345, s: 1 },
  { x: 366, s: 1 },
  { x: 475, s: 1 },
  { x: 493, s: 1 },
  { x: 442, s: -1 },
];
/** a loading bay's half length (m) */
export const KERB_BAY_HALF = 5.5;
/** The cars parked along Main Street (z −405): kerbside both ways, none across
 *  the square's side, the crossing at x 420 or the gas station's way in. `colour` indexes building.ts
 *  CAR_COLOURS; `dir` 1 noses east, −1 west. Both views draw them, they block. */
export const TOWN_CARS: {
  x: number;
  z: number;
  dir: 1 | -1;
  wagon: boolean;
  colour: number;
  snowy: boolean;
  tilt: number;
  /** (2026-12-03) in a loading bay (KERB_BAYS): not parked there — kept in the list so the cars after it keep their
   *  ids (car/homes.ts town-car-i) and one already parked there is taken away (homesOf leaves it out) */
  bay?: true;
}[] = (() => {
  const r = groundsRng(4242);
  const out: (typeof TOWN_CARS)[number][] = [];
  for (let x = 318; x < 520; x += 6.5 + r() * 8) {
    for (const s of [1, -1] as const) {
      if (r() < 0.45) continue;
      if (x > PLAZA.x0 - 3 && x < PLAZA.x1 + 3 && s > 0) continue;
      if (Math.abs(x - 420) < 10.5) continue; // (the crossing and its crosswalks)
      const wagon = r() < 0.3;
      const colour = Math.floor(r() * 9); // (all nine CAR_COLOURS: the orange never came up)
      const snowy = r() < 0.7;
      const tilt = (r() - 0.5) * 0.03;
      // (none across the gas station's way in: x 306–328, its side of the street)
      if (s > 0 && x - 2.5 < 331) continue;
      // (in the parking lane: the kerb 7 out, the car's middle 1.3 in from it)
      const bay = KERB_BAYS.some((k) => k.s === s && Math.abs(k.x - x) < KERB_BAY_HALF + 2.4);
      out.push({ x, z: -405 + s * 5.7, dir: s, wagon, colour, snowy, tilt, ...(bay ? { bay: true as const } : {}) });
    }
  }
  return out;
})();
/** The company's fence (a closed line; the gate where the driveway goes through). */
export const FENCE: P[] = [
  [-400, -360],
  [220, -360],
  [220, 170],
  [-400, 170],
];
/** Its height (m): low enough to fly over, never to walk through (docs/plan/50-the-volume.md). */
export const FENCE_H = 1.2;
// where the lawn round the headquarters ends (no trees inside)
const LAWN = { cx: 10, cz: -14, rx: 140, rz: 125 };
const CLEARING = { x: BENCH.x, z: BENCH.z, r: 15 };
// flat ground where things are built: the campus and the town
const FLATS = [
  { x: 10, z: 10, r0: 150, r1: 240, h: 0 },
  { x: 418, z: -450, r0: 120, r1: 190, h: 1.5 },
  { x: 420, z: -268, r0: 95, r1: 135, h: 1.5 }, // the farm
];

function way(
  key: string,
  kind: WayKind,
  name: string,
  w: number,
  pts: P[],
  closed = false,
  pave = 0,
  flare?: Way["flare"],
): Way {
  return { key, kind, name, w, pts, closed, line: dense(pts, closed), h: [], bridged: [], pave, flare };
}

// (the generator's; WAYS is them as edited)
const BASE_WAYS: Way[] = [
  // from the lot's mouth up through the woods to the gatehouse
  // (widths, docs/plan/33-the-look.md: two cars pass; the driveway as wide as the road it runs
  // into, so their lanes and lines meet; Main Street parks both kerbs as well)
  // (it lands on the lot's aisle W, opening out into a bellmouth: lot.ts, docs/plan/42-the-lot.md)
  way(
    "driveway",
    "driveway",
    "Driveway",
    9,
    [
      [LOT_MOUTH.x, LOT_MOUTH.z],
      [-40, -50],
      [-14, -100],
      [-20, -150],
      [-60, -200],
      [-70, -250],
      [-50, -300],
      [-40, -340],
      [-40, -366],
    ],
    false,
    0,
    { n: 8, w0: 17 },
  ),
  // the public road: out of the gate, east, over the river to the town
  way("road", "road", "County road", 9, [
    [-40, -366],
    [-40, -392],
    [-26, -404],
    [40, -410],
    [140, -400],
    [230, -404],
    [300, -405],
  ]),
  way(
    "main",
    "street",
    "Main Street",
    14,
    [
      [300, -405],
      [420, -405],
      [536, -405],
    ],
    false,
    2.6,
    { n: 18, w0: 9 },
  ),
  way(
    "church-st",
    "street",
    "Church Street",
    8,
    [
      [420, -412],
      [420, -470],
      [420, -524],
    ],
    false,
    1.6,
  ),
  // the courtyard: from the headquarters' east doors to the east block's
  way("court", "walk", "Courtyard", 4, [
    [W, 18],
    [76, 18],
  ]),
  // trails through the woods (packed snow)
  way(
    "pond-loop",
    "trail",
    "Pond loop",
    2.4,
    [
      [-188, -34],
      [-190, -74],
      [-214, -108],
      [-256, -116],
      [-300, -94],
      [-308, -54],
      [-284, -14],
      [-238, -8],
      [-198, -20],
    ],
    true,
  ),
  way("to-pond", "trail", "Pond trail", 2.4, [
    [-57, 22],
    [-110, 14],
    [-160, -6],
    [-188, -34],
  ]),
  way("ravine", "trail", "Ravine trail", 2.4, [
    [-256, -116],
    [-262, -160],
    [-263, -200],
    [-262, -236],
    [-258, -266],
    [-230, -302],
    [-160, -320],
    [-100, -314],
    [-54, -300],
  ]),
  way("clearing", "trail", "Clearing trail", 2.4, [
    [-16, -152],
    [40, -182],
    [96, -228],
    [116, -244],
    [150, -238],
    [170, -206],
    [164, -130],
    [120, -70],
    [92, -40],
    [74, -32],
  ]),
  way("south-woods", "trail", "South woods", 2.4, [
    [24, 74],
    [-30, 104],
    [-100, 120],
    [-148, 124],
    [-210, 80],
    [-248, 30],
    [-282, -12],
  ]),
  // the farm's lane: down from the square, past the barn's doors, to the farmhouse
  way("farm-lane", "trail", "Farm lane", 4, [
    [420, -371],
    [422, -346],
    [432, -322],
    [435, -304],
    [440, -284],
    [447, -265],
  ]),
  // (plan 147) on from the farmhouse to the salvage yard past the pasture: the chop shop's
  way("salvage-track", "trail", "Salvage track", 4, [
    [447, -265],
    [470, -264],
    [492, -262],
    [506, -256],
    [516, -248],
    [522, -240],
  ]),
];
// the road in to the Kart Park, off the county road by the river (docs/plan/46-the-karts.md)
if (KART_LAND) BASE_WAYS.push(way("kart-road", "road", "Kart Park road", 9, KART_ROAD));
// the road in to the Strike Park, off the county road's bend by the gatehouse (docs/plan/114)
if (STRIKE_LAND) BASE_WAYS.push(way("strike-road", "road", "Strike Park road", 8, STRIKE_ROAD));
// (and on foot through its gate and along the lobby yard, between its two rows of buildings — the yard's own ground,
// a walk; the GPS's way to the canteen, the bar, the armory: from the road's end they were 125 m over the yard)
if (STRIKE_LAND)
  BASE_WAYS.push(
    way("strike-yard", "walk", "Strike Park yard", 3, [
      [STRIKE_GATE.x, STRIKE_WALL.z1 - 0.5],
      [STRIKE_GATE.x, STRIKE_YARD.z1 - 12],
      [STRIKE_WALL.x0 + 26, STRIKE_YARD.z1 - 12],
    ]),
  );
// the long road (docs/plan/69, L3): its line the designed spine's, a sample a metre — its heights its
// profile (layLevels), its bridges where the land's far under it
if (LONG_ROAD)
  BASE_WAYS.push({
    ...way("long-road", "road", NAMES.road, 9, [SPINE[0], SPINE[SPINE.length - 1]]),
    pts: SPINE.filter((_, i) => i % 50 === 0 || i === SPINE.length - 1).map(([x, z]): P => [x, z]),
    line: SPINE.map(([x, z]): P => [x, z]),
  });
// (and the path down to Silver Lake's shore: the cabins and the boathouse)
if (LONG_ROAD) BASE_WAYS.push(way("lake-path", "trail", `${NAMES.lake} path`, 3, SHORE.path));

// ── god mode's edits (docs/plan/53-the-god-mode.md): laid over all that's generated ──
let EDITS: GroundsEdits = NO_EDITS;
// its grids, decoded, by chunk (chunkKey): the land's lift in cm, the surfaces painted, the tree cells
const LIFT_N = CHUNK * 2 + 1;
const lifts = new Map<number, Int16Array>();
const paints = new Map<number, Uint8Array>();
const treeMasks = new Map<number, Uint8Array>();
const keep = <T extends { key: string }>(s: Section<T> | undefined) => ({
  gone: new Set(s?.remove ?? []),
  change: (s?.change ?? {}) as Record<string, Partial<T>>,
  add: s?.add ?? [],
});
// god mode's grown land (docs/plan/69, phase 10): the pieces laid as regions of the land
/** The land that's always there: today's and the long road's (anchored: never taken away). */
const FIXED_LAND: readonly Region[] = LONG_ROAD ? [...BASE_LAND, ...LONG_LAND] : BASE_LAND;
let GROWN_REGIONS: Region[] = [];
let grownSig = "[]";
/** The pieces of land these edits grow, as they'd be laid (added and changed, not taken away). */
export function growDefs(e: GroundsEdits): GrowDef[] {
  const s = keep<GrowDef>(e.land);
  return s.add.filter((d) => !s.gone.has(d.key)).map((d) => ({ ...d, ...s.change[d.key] }));
}
function layLand() {
  const defs = growDefs(EDITS);
  const sig = JSON.stringify(defs);
  if (sig === grownSig) return;
  grownSig = sig;
  // (each piece starts at the height of the land it meets, read with none of them there)
  GROWN_REGIONS = [];
  setGrown([], macro, () => false);
  const regs = defs.map(growRegion);
  setLand([...FIXED_LAND, ...regs]);
  setGrown(
    defs,
    macro,
    (x, z) => beyond(x, z) === 0,
    (x, z) => beyondOf(FIXED_LAND, x, z),
  );
  GROWN_REGIONS = regs;
}
const wayDef = (w: Way): WayDef => ({
  key: w.key,
  kind: w.kind,
  name: w.name,
  w: w.w,
  pts: w.pts,
  closed: w.closed,
  pave: w.pave,
});
const wayOf = (d: WayDef, flare?: Way["flare"]): Way => ({
  ...way(d.key, d.kind, d.name, d.w, d.pts, d.closed ?? false, d.pave ?? 0, flare),
  ...(d.lamps !== undefined ? { lamps: d.lamps } : {}),
});
/** The ways as they are: the generator's, edited. */
export const WAYS: Way[] = [];
/** The way a plot lies on (a sample of its line within it, or its carriageway over its edge),
 *  its name; or null. */
export function wayOver(r: { x0: number; z0: number; x1: number; z1: number }): string | null {
  for (const w of WAYS)
    for (const [x, z] of w.line)
      if (x > r.x0 - w.w / 2 && x < r.x1 + w.w / 2 && z > r.z0 - w.w / 2 && z < r.z1 + w.w / 2) return w.name;
  return null;
}
/** The way at (x, z) — within its width and `pad` m of its middle — the nearest; its line's
 *  sample there, and how far off its middle (god mode's roads tool picks with it). */
export function wayAt(x: number, z: number, pad = 2): { w: Way; i: number; d: number } | null {
  let best: { w: Way; i: number; d: number } | null = null;
  for (const [f, n] of nearLines(x, z)) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    if (n.d < w.w / 2 + pad && (!best || n.d < best.d)) best = { w, i: n.i, d: n.d };
  }
  return best;
}
/** A way's line through its points, smoothed as the generator's are (a sample a tile). */
export function smoothLine(pts: P[], closed = false): P[] {
  return dense(pts, closed);
}
function layWays() {
  const e = keep<WayDef>(EDITS.ways);
  WAYS.length = 0;
  for (const w of BASE_WAYS) {
    if (e.gone.has(w.key)) continue;
    const c = e.change[w.key];
    WAYS.push(c ? wayOf({ ...wayDef(w), ...c }, w.flare) : { ...w });
  }
  for (const d of e.add) if (!e.gone.has(d.key)) WAYS.push(wayOf({ ...d, ...e.change[d.key] }));
}
layWays();

export const RIVER = {
  w: 22,
  pts: [
    // (on north past where the land ended, under the Kart Park's ground: docs/plan/46-the-karts.md)
    ...(KART_LAND ? ([[258, -990]] as P[]) : []),
    [262, -624],
    [256, -540],
    [266, -460],
    [262, -400],
    [252, -320],
    [262, -220],
    [250, -100],
    [258, 40],
    [262, 208],
  ] as P[],
  line: [] as P[],
  h: [] as number[],
};
RIVER.line = dense(RIVER.pts);
export const RAVINE = {
  w: 18,
  depth: 9,
  pts: [
    [-410, -306],
    [-340, -264],
    [-262, -236],
    [-200, -206],
    [-150, -172],
    [-118, -150],
  ] as P[],
  line: [] as P[],
};
RAVINE.line = dense(RAVINE.pts);

// ── the buildings ────────────────────────────────────────────────────────────
const b = (
  key: string,
  kind: BuildingKind,
  name: string,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  floors: number,
  face: Building["face"],
  extra: Partial<Building> = {},
): Building => ({ key, kind, name, x0, z0, x1, z1, floors, face, ...extra });

/** (plan 145) The town's depot as the generator lays it, on the town's west edge north of Main Street: its shed, its
 *  yard (the depot's vehicles, nosed in to the shed), the dispatcher's window by its door. (plan 156) Depots are God
 *  mode's kits now (depots.ts): `DEPOTS` the ones laid — this one moved or turned, others put down. */
export const DEPOT: DepotKit = depotKit(TOWN_DEPOT);
/** (plan 156) The depots laid: the town's (as God mode moved it) and God mode's own. */
export const DEPOTS: DepotKit[] = [DEPOT];
/** The depots a set of God mode's edits would have. */
export const depotsFor = (edits: GroundsEdits): DepotKit[] => depotDefsFor(edits).map(depotKit);
function layDepots() {
  const next = depotsFor(EDITS);
  DEPOTS.length = 0;
  DEPOTS.push(...next);
  mouths = new WeakMap();
  pylons = new WeakMap();
}
type Rect4 = { x0: number; z0: number; x1: number; z1: number };
// (by the kit itself: laid afresh with every set of edits, so a moved or turned depot is a new key — and the ground's
// hot paths, the surface and the trees, ask without making a key)
let mouths = new WeakMap<DepotKit, { len: number; rect: Rect4 } | null>();
let pylons = new WeakMap<DepotKit, { x: number; z: number; a: number }>();
/** (plan 157 F2a/F6a) A depot's way in: paving from its yard's far side, the gateway's width, out to the street's
 *  pavement or carriageway when one's within 24 m that way — its length (m, the kit's frame: from z 22) and where it
 *  is in the world. Null: no street that way (a God mode depot out in the snow), its yard ends at its fence. */
export function depotMouth(k: DepotKit): { len: number; rect: Rect4 } | null {
  if (mouths.has(k)) return mouths.get(k) ?? null;
  let out: { len: number; rect: Rect4 } | null = null;
  const G = DEPOT_GATEWAY;
  const xs = [G.x0 + 2, (G.x0 + G.x1) / 2, G.x1 - 2];
  for (let t = 0; t <= 24 && !out; t += 0.5)
    for (const lx of xs) {
      const [x, z] = depotPoint(k, lx, DEPOT_YARD.z1 + t);
      let hit = false;
      for (const [f, n] of nearLines(x, z)) {
        if (f >= WAYS.length) continue;
        const w = WAYS[f];
        if (w.kind === "trail") continue;
        if (n.d < wayHalf(w, n.i) + wayPave(w, n.i)) hit = true;
      }
      if (!hit) continue;
      const len = Math.max(0.5, t);
      const a = depotPoint(k, G.x0, DEPOT_YARD.z1);
      const b = depotPoint(k, G.x1, DEPOT_YARD.z1 + len);
      out = {
        len,
        rect: {
          x0: Math.min(a[0], b[0]),
          z0: Math.min(a[1], b[1]),
          x1: Math.max(a[0], b[0]),
          z1: Math.max(a[1], b[1]),
        },
      };
      break;
    }
  // (the ways' index not laid yet: asked again later)
  if (cells.size) mouths.set(k, out);
  return out;
}
/** (plan 157 F6a) Where a depot's sign pylon stands, in its kit's frame: out by the way in, west of it — unless that's
 *  on a street's pavement or carriageway (a God mode depot right on a street: its mouth short), then out past its
 *  yard's west fence, back from the street. */
export function depotPylon(k: DepotKit): { x: number; z: number; a: number } {
  const had = pylons.get(k);
  if (had) return had;
  const P = DEPOT_PYLON;
  let clear = true;
  // (its cabinet 2 m along z, 0.44 across: its corners and middles, a little to spare)
  for (const dz of [-1.1, 0, 1.1])
    for (const dx of [-0.3, 0.3]) {
      const [x, z] = depotPoint(k, P.x + dx, P.z + dz);
      for (const [f, n] of nearLines(x, z)) {
        if (f >= WAYS.length) continue;
        const w = WAYS[f];
        if (w.kind !== "trail" && n.d < wayHalf(w, n.i) + wayPave(w, n.i) + 0.3) clear = false;
      }
    }
  const out = clear ? { x: P.x, z: P.z, a: P.a } : { x: P.outX, z: P.outZ, a: P.a };
  if (cells.size) pylons.set(k, out);
  return out;
}
/** (plan 157 F2a) A depot's paving at (x, z): its whole plot round the shed (the yard, the strips beside the shed) and
 *  its way in. */
function depotPavedAt(x: number, z: number): boolean {
  for (const k of DEPOTS) {
    const s = k.span;
    if (x >= s.x0 && x < s.x1 && z >= s.z0 && z < s.z1) return true;
    const m = depotMouth(k)?.rect;
    if (m && x >= m.x0 && x < m.x1 && z >= m.z0 && z < m.z1) return true;
  }
  return false;
}
/** (plan 156) The depot whose window is nearest (x, z), and how far. */
export function depotNear(x: number, z: number): { depot: DepotKit; d: number } | null {
  let best: { depot: DepotKit; d: number } | null = null;
  for (const k of DEPOTS) {
    const d = Math.hypot(k.window.x - x, k.window.z - z);
    if (!best || d < best.d) best = { depot: k, d };
  }
  return best;
}
/** (plan 156) A depot's shed, as a town building — moved with its depot, never by the buildings tool. */
export function depotBuilding(k: DepotKit): Building {
  return {
    key: k.key,
    kind: "warehouse",
    name: k.name ?? "Depot",
    x0: k.x0,
    z0: k.z0,
    x1: k.x1,
    z1: k.z1,
    floors: 1,
    face: k.face,
    enter: true,
    sign: "DEPOT",
    style: "steel-warehouse",
  };
}
/** (plan 146) The police station on Main Street's north side, east of the clinic, set back behind its lot (the
 *  patrol cars' bays, nosed in to it — car/homes.ts STATION_BAYS). `door`: its doorstep, out on the land (level 0).
 *  Inside is its ground storey — a town storey, its floor index the live structure's (levels.ts
 *  spaceGroundOf(STATION.key)), never a fixed number — where its fits stand (fitsOf, the police's: plan 110/112):
 *  `desk` before the front counter's east half (where an officer is hired: the lobby's side, in from the door),
 *  `booking` before its west half (who's brought in), `cell` the holding cell's floor in the back west corner (the
 *  police fit's; a space draws no bars for it yet — structure/spaces.ts AS), `locker` before the uniform lockers on
 *  the east wall. One storey: no stairs to take the counters. structure/spaces.test checks them against the fits. */
export const STATION = {
  key: "station",
  x0: 517,
  z0: -446,
  x1: 535,
  z1: -430,
  lot: { x0: 516, z0: -429, x1: 536, z1: -415 },
  door: { x: 526, z: -429.4, level: 0 },
  desk: { x: 530.7, z: -432.4, level: "inside" },
  booking: { x: 521.3, z: -432.4, level: "inside" },
  cell: { x0: 517.2, z0: -445.8, x1: 520.6, z1: -442.4, level: "inside" },
  locker: { x: 533.7, z: -443.8, level: "inside" },
  // (plan 169 phase 11: before the locked gun rack on the back wall — the layout's u 5.8, v 15.4)
  rack: { x: 529.2, z: -444.3, level: "inside" },
} as const;
/** (plan 147) The chop shop: a salvage yard's shed cut into the woods past the farm's pasture (not in it: the pen's
 *  fence), at the end of a track off the farm lane between the paddock and the pasture. Its door north onto `yard`,
 *  where a car stolen to order is delivered (stopped in it, its thief at the wheel); the fence stands by the door
 *  (shared crime.ts FENCE). A shut shed — nobody goes in. */
export const CHOP_SHOP = {
  key: "chopshop",
  x0: 514,
  z0: -232,
  x1: 530,
  z1: -220,
  door: { x: 522, z: -232.6 },
  yard: { x0: 510, z0: -246, x1: 534, z1: -233 },
} as const;
/** (plan 148 F7a) The builders' yard: at the west end of Main Street, between the river's bank and the gas station, the
 *  woods behind it. A site office by the street (the foreman hires at its door), a sawmill shed at the back (its saw
 *  out before its door: a log in, planks out), a log pile and a timber stack in the yard between. Shut sheds. */
export const BUILDERS_YARD = {
  key: "yard",
  x0: 286,
  z0: -398,
  x1: 304,
  z1: -367,
  office: { key: "siteoffice", x0: 292, z0: -394, x1: 299, z1: -388 },
  mill: { key: "sawmill", x0: 288, z0: -381, x1: 302, z1: -371 },
} as const;
const BASE_BUILDINGS: Building[] = [
  b("hq", "hq", "Headquarters", 0, 0, W, H, 5, "w", { enter: true }),
  // (their ground floors are the ground floor's own: shared building.ts BLOCKS)
  // (clear of a studio up to 64 × 48 across a 12-tile courtyard: building.ts BLOCKS)
  b("east", "block", "East block", 76, -10, 100, 48, 5, "w", { enter: true, stored: true }),
  b("south", "block", "South block", -4, 60, 50, 84, 5, "n", { enter: true, stored: true }),
  b("gatehouse", "gatehouse", "Gatehouse", -34, -367, -29, -361, 1, "w", { enter: true, style: "glass-gate" }),
  b("boathouse", "boathouse", "Boathouse", -262, -108, -248, -98, 1, "s", { style: "timber-boathouse" }),
  b("shed", "shed", "Grounds shed", -162, 110, -148, 120, 1, "n", { style: "metal-shed" }),
  b("shelter", "shelter", "Bus shelter", -16, -417, -10, -413, 1, "s", { style: "glass-shelter" }),
  // the town: Main Street, south side
  // (built: the kiosk at the back — the forecourt before it is open, its pumps under the canopy)
  b("gas", "gas", "Gas station", 306, -394, 328, -378, 1, "n", {
    sign: "GAS",
    style: "classic-gas",
    built: { x0: 308, z0: -384, x1: 318, z1: -378 },
  }),
  b("diner", "diner", "Diner", 336, -396, 354, -382, 1, "n", { enter: true, sign: "DINER", style: "streamline" }),
  b("market", "shop", "Market", 358, -396, 374, -380, 2, "n", {
    enter: true,
    sign: "MARKET",
    style: "brick",
    colours: { walls: "#8a3e2e", trim: "#efe8d8" },
  }),
  b("books", "shop", "Bookshop", 378, -396, 392, -382, 2, "n", {
    sign: "BOOKS",
    style: "false-front",
    colours: { walls: "#c7d2d4", trim: "#2d3a33" },
  }),
  b("bar", "bar", "Bar", 448, -396, 464, -380, 2, "n", { enter: true, sign: "BAR", style: "tavern" }),
  b("hardware", "shop", "Hardware", 468, -396, 482, -382, 2, "n", {
    sign: "HARDWARE",
    style: "brick",
    colours: { walls: "#b5634a", trim: "#3a3f3a" },
  }),
  // (the shut shop, opened again as the car dealer: docs/plan/43-the-spot.md; its forecourt is MOTORS)
  b("motors", "shop", "Motors", 486, -396, 500, -382, 2, "n", { sign: "MOTORS", style: "deco" }),
  // north side
  b("post", "shop", "Post office", 338, -430, 354, -414, 1, "s", { sign: "POST OFFICE", style: "civic" }),
  b("laundry", "shop", "Laundromat", 358, -428, 372, -414, 1, "s", {
    sign: "LAUNDRY",
    style: "false-front",
    colours: { walls: "#ddd0a8", trim: "#f4f1e8" },
  }),
  b("hall", "shop", "Town hall", 378, -434, 404, -414, 2, "s", { sign: "TOWN HALL", style: "civic" }),
  b("hotel", "hotel", "Hotel", 432, -436, 452, -414, 3, "s", { sign: "HOTEL", style: "brick-hotel" }),
  b("bakery", "shop", "Bakery", 458, -428, 472, -414, 2, "s", {
    sign: "BAKERY",
    style: "brick",
    colours: { walls: "#c4a27a", trim: "#5a3a2a" },
  }),
  // (plan 145: the depot — Transport hires at its dispatcher's window; its yard before it, the depot's vehicles)
  // (plan 156: where its depot is laid — buildingsFor's)
  depotBuilding(DEPOT),
  // (plan 146: the police station — its lot before it, the patrol cars; hired at its front desk, inside)
  b(STATION.key, "police", "Police station", STATION.x0, STATION.z0, STATION.x1, STATION.z1, 1, "s", {
    enter: true,
    sign: "POLICE",
    style: "brick-civic",
  }),
  // (plan 144 F8a: the clinic — where anyone downed and not revived wakes, at its door)
  b("clinic", "clinic", "Clinic", 478, -432, 498, -414, 2, "s", { enter: true, sign: "CLINIC", style: "brick-clinic" }),
  b("church", "church", "Church", 410, -556, 430, -534, 1, "s", {
    style: "meetinghouse",
    colours: { walls: "#efeadd", trim: "#f4f1e8" },
  }),
  // the farm (docs/plan/31-the-day.md)
  b("barn", "barn", "Barn", 440, -320, 464, -302, 2, "w", {
    enter: true,
    style: "gambrel",
    colours: { walls: "#9e2a22", trim: "#efeadd" },
  }),
  b("silo", "silo", "Silo", 468, -318, 476, -310, 4, "w", { style: "stave" }),
  b("farmhouse", "farmhouse", "Farmhouse", 440, -262, 454, -250, 2, "n", { enter: true, style: "classic" }),
  // (plan 147: the chop shop past the pasture — a salvage yard's shut shed; its yard before its door)
  b(CHOP_SHOP.key, "warehouse", "Salvage yard", CHOP_SHOP.x0, CHOP_SHOP.z0, CHOP_SHOP.x1, CHOP_SHOP.z1, 1, "n", {
    sign: "SALVAGE",
    style: "steel-warehouse",
  }),
  // (plan 148: the builders' yard — the site office by the street, the sawmill at the back)
  b(
    BUILDERS_YARD.office.key,
    "shed",
    "Site office",
    BUILDERS_YARD.office.x0,
    BUILDERS_YARD.office.z0,
    BUILDERS_YARD.office.x1,
    BUILDERS_YARD.office.z1,
    1,
    "n",
    {
      sign: "BUILDERS",
      style: "block-shed",
    },
  ),
  b(
    BUILDERS_YARD.mill.key,
    "shed",
    "Sawmill",
    BUILDERS_YARD.mill.x0,
    BUILDERS_YARD.mill.z0,
    BUILDERS_YARD.mill.x1,
    BUILDERS_YARD.mill.z1,
    1,
    "n",
    {
      sign: "SAWMILL",
      style: "timber-shed",
    },
  ),
  // the skate hall (docs/plan/103-the-skate.md F7c): a disused warehouse east of the townhouses, its door south to
  // the outdoor park (skate/parks.ts: its pieces)
  b(SKATE_HALL.key, "warehouse", "Skate hall", SKATE_HALL.x0, SKATE_HALL.z0, SKATE_HALL.x1, SKATE_HALL.z1, 2, "s", {
    enter: true,
    sign: "SKATE",
  }),
];
// two rows of the same townhouse up Church Street
// (plan 110: each its style, no two alike side by side or across the street)
const ROW_STYLES = [
  ["colonial", "cape"],
  ["victorian", "bungalow"],
  ["cape", "colonial"],
  ["bungalow", "victorian"],
  ["colonial", "cape"],
  ["victorian", "colonial"],
  ["cape", "bungalow"],
];
for (let k = 0; k < 7; k++) {
  const z1 = -440 - k * 10;
  BASE_BUILDINGS.push(
    b(`house-w${k}`, "house", "Townhouse", 402, z1 - 8, 412, z1, 2, "e", { style: ROW_STYLES[k][0] }),
  );
  BASE_BUILDINGS.push(
    b(`house-e${k}`, "house", "Townhouse", 428, z1 - 8, 438, z1, 2, "w", { style: ROW_STYLES[k][1] }),
  );
}
// the long road's (docs/plan/69, L7): the bus's shelters, the rest stop's hut, the lake's boathouse
// and cabins
if (LONG_ROAD) {
  const T = BUS_STOPS.town;
  BASE_BUILDINGS.push(
    b("bus-town", "shelter", "Bus stop · Silver Lake", T.x - 3, T.z - 11, T.x + 3, T.z - 7, 1, "s", {
      style: "glass-shelter",
    }),
  );
  const L = BUS_STOPS.lake;
  BASE_BUILDINGS.push(
    b("bus-lake", "shelter", "Bus stop · Town", L.x - 3, L.z + 7, L.x + 3, L.z + 11, 1, "n", {
      style: "timber-shelter",
    }),
  );
  const [rx, rz] = padAt(PADS[0]);
  BASE_BUILDINGS.push(
    b("rest-hut", "shed", "Rest area hut", rx + 14, rz + 8, rx + 18, rz + 11, 1, "w", { style: "timber-shed" }),
  );
  const B = SHORE.boathouse;
  BASE_BUILDINGS.push(
    b("lake-boathouse", "boathouse", `${NAMES.lake} boathouse`, B.x0, B.z0, B.x1, B.z1, 1, "n", {
      style: "stone-boathouse",
    }),
  );
  // (a house's porch is on its east or west face: the two face each other across the path)
  for (const [i, c] of SHORE.cabins.entries())
    BASE_BUILDINGS.push(
      b(c.key, "house", "Cabin", c.x0, c.z0, c.x1, c.z1, 1, i ? "w" : "e", { style: i ? "bungalow" : "cape" }),
    );
}
// the Strike Park's lobby (docs/plan/115-the-strike-park-again.md, arc F): a base along the yard between the gate and
// the arena — the canteen (the diner's twin: its booths and counter), the bar (the town bar's twin), the armory, the
// briefing hall, the trophy hall, the war room; their doors to the yard. The stairs to the gallery, the team doors
// and the gate kept clear.
if (STRIKE_LAND) {
  const zn = STRIKE_YARD.z0 + 1.3; // (the inner wall's yard face)
  const zs = STRIKE_YARD.z1 - 1.3; // (the outer wall's)
  BASE_BUILDINGS.push(
    b("strike-canteen", "diner", "Canteen", -344, zn, -326, zn + 14, 1, "s", {
      enter: true,
      sign: "CANTEEN",
      style: "streamline",
    }),
    b("strike-bar", "bar", "The Last Round", -372, zs - 16, -356, zs, 2, "n", {
      enter: true,
      sign: "THE LAST ROUND",
      style: "tavern",
    }),
    b("strike-armory", "warehouse", "Armory", -236, zn, -220, zn + 10, 1, "s", { enter: true, sign: "ARMORY" }),
    b("strike-hall", "school", "Briefing hall", -204, zn, -176, zn + 12, 1, "s", { enter: true, sign: "BRIEFING" }),
    b("strike-trophies", "library", "Trophy hall", -320, zs - 9, -300, zs, 1, "n", { enter: true, sign: "TROPHIES" }),
    b("strike-war", "office", "War room", -196, zs - 9, -172, zs, 2, "n", { enter: true, sign: "WAR ROOM" }),
    // (plan 115 phase 41) the gatehouse outside the gate, east of it by the road in
    b(
      "strike-gatehouse",
      "gatehouse",
      "Strike Park gate",
      STRIKE_GATE.x + 7,
      STRIKE_WALL.z1 + 1.5,
      STRIKE_GATE.x + 13,
      STRIKE_WALL.z1 + 6.5,
      1,
      "w",
      {},
    ),
  );
}
/** (plan 130) The home lots as they are: the generator's (Pine Meadow), God mode's edits laid over them. */
export const HOME_LOTS: HomeLotDef[] = [];
function layHomeLots() {
  const next = homeLotsFor(EDITS);
  HOME_LOTS.length = 0;
  HOME_LOTS.push(...next);
}
/** The lots a set of God mode's edits would have. */
export function homeLotsFor(edits: GroundsEdits): HomeLotDef[] {
  const e = keep<HomeLotDef>(edits.homeLots);
  const out: HomeLotDef[] = [];
  for (const d of [...BASE_HOME_LOTS, ...e.add]) {
    if (e.gone.has(d.key)) continue;
    const c = e.change[d.key];
    out.push(c ? { ...d, ...c } : d);
  }
  return out;
}
layHomeLots();
/** The home lot holding (x, z) (`pad` m round it too), or null. */
export function homeLotAt(x: number, z: number, pad = 0): HomeLotDef | null {
  for (const l of HOME_LOTS) if (inLot(l, x, z, pad)) return l;
  return null;
}

/** The buildings as they are: the generator's, edited. */
export const BUILDINGS: Building[] = [];
function layBuildings() {
  const next = buildingsFor(EDITS);
  BUILDINGS.length = 0;
  BUILDINGS.push(...next);
}
/** The buildings a set of God mode's edits would have, the town's and its own (nothing laid: what a publish or a
 *  rollback is checked against before it's laid — plan 113 review). */
export function buildingsFor(edits: GroundsEdits): Building[] {
  const e = keep<BuildingDef>(edits.buildings);
  const out: Building[] = [];
  // (plan 156: each depot's shed where its depot is — the town's in its place in the list, God mode's after the rest)
  const depots = depotsFor(edits);
  for (const bd of BASE_BUILDINGS) {
    if (bd.key === TOWN_DEPOT.key) {
      out.push(depotBuilding(depots[0]));
      continue;
    }
    if (e.gone.has(bd.key)) continue;
    const c = e.change[bd.key];
    out.push(c ? { ...bd, ...c } : bd);
  }
  for (const d of e.add) {
    if (e.gone.has(d.key)) continue;
    const bd: Building = { ...d, ...e.change[d.key] };
    // (a gas station put down: its kiosk built, its forecourt open — as the town's)
    out.push(bd.kind === "gas" && !bd.built ? { ...bd, built: kioskOf(bd) } : bd);
  }
  for (const k of depots.slice(1)) out.push(depotBuilding(k));
  return out;
}
layBuildings();

/** The car dealer's forecourt (docs/plan/43-the-spot.md): east of its showroom (Main Street's
 *  old shut shop) to where the street's closed. Its way in is at the east end, the one gap in
 *  the kerb's parked cars and lamps; the collection bay by it, where a new car waits; one of
 *  each vehicle on show, the cars nosed to the street, the big ones side-on along the back.
 *  `a`: the nose's heading, atan2(dz, dx), as the server's vehicles. */
export const MOTORS = {
  yard: { x0: 501.5, z0: -395.4, x1: 526, z1: -382 },
  way: { x0: 522, x1: 526 },
  collect: { x: 523.8, z: -389.6, a: -Math.PI / 2 },
  sign: { x: 520.6, z: -395 },
  /** the pole sign's two posts */
  signPosts: [
    [518.94, -395],
    [522.26, -395],
  ] as [number, number][],
  /** the flood lamps' poles: two in the back corners, one between, one on the east side */
  floods: [
    [502.1, -382.6],
    [512.75, -382.5],
    [525.5, -382.6],
    [525.5, -392],
  ] as [number, number][],
  /** the low white rail along the back and the east side: [x0, z0, x1, z1] */
  rails: [
    [501.8, -382.2, 525.8, -382.2],
    [525.8, -392.2, 525.8, -382.2],
  ] as [number, number, number, number][],
  /** the collection bay's sign */
  collectSign: { x: 525.75, z: -387.1 },
  show: [
    { model: "sedan", x: 505.2, z: -390.2, a: -Math.PI / 2 + 0.28 },
    { model: "offroad", x: 509.6, z: -390.6, a: -Math.PI / 2 + 0.28 },
    { model: "pickup", x: 514.0, z: -390.0, a: -Math.PI / 2 + 0.28 },
    { model: "snowmobile", x: 518.4, z: -391.4, a: -Math.PI / 2 + 0.5 },
    { model: "ploughtruck", x: 505.6, z: -384.2, a: 0 },
    { model: "snowcat", x: 513.0, z: -384.3, a: 0 },
    { model: "tractor", x: 518.6, z: -384.4, a: 0 },
    { model: "toboggan", x: 522.8, z: -384.2, a: 0 },
  ] as { model: string; x: number; z: number; a: number }[],
};

/** On the car dealer's forecourt (`pad` round it)? */
export const inMotors = (x: number, z: number, pad = 0) =>
  x >= MOTORS.yard.x0 - pad && x < MOTORS.yard.x1 + pad && z >= MOTORS.yard.z0 - pad && z < MOTORS.yard.z1 + pad;
/** The forecourt's posts (the sign's, the flood lamps', the collection sign's) and the tiles its
 *  rail runs along: what a body can't walk through. */
export function motorsTiles(): [number, number][] {
  const out: [number, number][] = [];
  const posts = [...MOTORS.signPosts, ...MOTORS.floods, [MOTORS.collectSign.x, MOTORS.collectSign.z]];
  for (const [x, z] of posts) out.push([Math.floor(x), Math.floor(z)]);
  for (const [x0, z0, x1, z1] of MOTORS.rails) {
    const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0));
    for (let i = 0; i <= n; i++) out.push([Math.floor(x0 + ((x1 - x0) * i) / n), Math.floor(z0 + ((z1 - z0) * i) / n)]);
  }
  return out;
}

/** The gas station's pump islands (as tp/grounds3d.ts builds them: two, a kerb each, along z under
 *  the canopy): their middles. A car stopped beside one, either side, is at the pump. */
export const PUMPS: { x: number; z: number }[] = (() => {
  const g = BUILDINGS.find((b) => b.key === "gas") as Building;
  return [g.x0 + 7, g.x1 - 7].map((x) => ({ x, z: g.z0 + 5 }));
})();
/** Is a car whose middle is at (x, z) at a pump: in any lane under the canopy — beside an island,
 *  either side, or in the middle one between them (the hose reaches) — not past either end? */
export const atPump = (x: number, z: number) =>
  PUMPS.some((p) => Math.abs(x - p.x) > 0.9 && Math.abs(x - p.x) < 4.4 && Math.abs(z - p.z) < 3.8);
/** The forecourt's solid bits (as tp/grounds3d.ts builds them): each island's kerb with its pumps,
 *  and the canopy's four posts. */
export const FORECOURT: {
  islands: { x: number; z: number; hx: number; hz: number }[];
  posts: { x: number; z: number }[];
} = (() => {
  const g = BUILDINGS.find((b) => b.key === "gas") as Building;
  return {
    islands: PUMPS.map((p) => ({ x: p.x, z: p.z, hx: 0.62, hz: 1.82 })),
    posts: [g.x0 + 3, g.x1 - 3].flatMap((x) => [g.z0 + 2, g.z0 + 8].map((z) => ({ x, z }))),
  };
})();
/** Is (x, z) in what's built of a building (its whole plot, but for one with open ground in it)? */
/** The church's steeple, south of its nave and past its plot (docs/plan/50-the-volume.md: the drawing's,
 *  its solid's, the tiles walking keeps you off). */
export function steepleOf(b: Building): { x0: number; z0: number; x1: number; z1: number } | null {
  // (plan 110: what of a building stands past its plot — the meetinghouse's tower — is its layout's)
  return layoutOf(b)?.outside[0] ?? null;
}

// ── a building turned (god mode's, docs/plan/53-the-god-mode.md phase 9): each kind's builder
// draws its door on some sides; on another, it's built on one of those and turned a quarter (or
// two, or three) about its plot's middle — drawn, solid and walked the same ──
type Face = Building["face"];
/** The sides each kind's builder puts its door on itself. */
export const NATIVE_FACES: Partial<Record<BuildingKind, Face[]>> = {
  house: ["e", "w"],
  shop: ["n", "s"],
  bar: ["n", "s"],
  diner: ["n", "s"],
  hotel: ["n", "s"],
  barn: ["w"],
  farmhouse: ["n"],
  church: ["s"],
  gas: ["n"],
  shed: ["n"],
  boathouse: ["s"],
  silo: ["n", "e", "s", "w"],
  warehouse: ["s"],
};
// a quarter turn (+90° about up, as three.js turns: x' = z, z' = −x) takes a door from n to w,
// w to s, s to e, e to n
const TURNED: Record<Face, Face> = { n: "w", w: "s", s: "e", e: "n" };
/** (x, z) turned `k` quarters about (cx, cz). */
export function quarter(x: number, z: number, cx: number, cz: number, k: number): [number, number] {
  let dx = x - cx;
  let dz = z - cz;
  for (let i = 0; i < ((k % 4) + 4) % 4; i++) [dx, dz] = [dz, -dx];
  return [cx + dx, cz + dz];
}
/** A rectangle turned `k` quarters about (cx, cz). */
export function quarterRect<R extends { x0: number; z0: number; x1: number; z1: number }>(
  r: R,
  cx: number,
  cz: number,
  k: number,
): R {
  const [ax, az] = quarter(r.x0, r.z0, cx, cz, k);
  const [bx, bz] = quarter(r.x1, r.z1, cx, cz, k);
  return { ...r, x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) };
}
/** How a building's drawn: `k` quarters turned from `b`, a building on a side its kind's builder
 *  draws (k 0: as it is). */
export function turnOf(b: Building): { k: number; b: Building } {
  const native = NATIVE_FACES[b.kind];
  if (!native || native.includes(b.face)) return { k: 0, b };
  for (let k = 1; k < 4; k++)
    for (const f of native) {
      let g = f;
      for (let i = 0; i < k; i++) g = TURNED[g];
      if (g !== b.face) continue;
      const cx = (b.x0 + b.x1) / 2;
      const cz = (b.z0 + b.z1) / 2;
      return { k, b: { ...quarterRect(b, cx, cz, 4 - k), face: f } };
    }
  return { k: 0, b };
}
/** A placed gas station's kiosk (its layout's: at the back, the canopy at the front — plan 110). */
function kioskOf(b: Building): { x0: number; z0: number; x1: number; z1: number } {
  return layoutOf(b)?.built ?? { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1 };
}
/** A gas station's forecourt's solid bits (any gas station's: as its layout lays them). */
export function forecourtOf(b: Building): {
  islands: { x: number; z: number; hx: number; hz: number }[];
  posts: { x: number; z: number }[];
} {
  return layoutOf(b)?.forecourt ?? { islands: [], posts: [] };
}
/** God mode's walls' colours (the mock 07-buildings): cream, sage, tan, oxblood, a pale grey. */
export const WALL_TINTS = ["#e8e1cf", "#9fb5a2", "#c9a27e", "#7a3b2e", "#d8dde0"] as const;

export const inBuilt = (bd: Building, x: number, z: number) => {
  const r = bd.built ?? bd;
  return x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1;
};
/** On a gas station's forecourt's islands or posts (a body a little round them)? */
function onForecourt(bd: Building, x: number, z: number, pad = 0): boolean {
  const f = bd.key === "gas" ? FORECOURT : forecourtOf(bd);
  for (const i of f.islands) if (Math.abs(x - i.x) < i.hx + pad && Math.abs(z - i.z) < i.hz + pad) return true;
  for (const p of f.posts) if (Math.hypot(x - p.x, z - p.z) < 0.3 + pad) return true;
  return false;
}

// ── the index: the lines' samples by cell, for "what's near here" ────────────
const CELL = 28;
interface Sample {
  x: number;
  z: number;
  f: number; // which line: 0..WAYS.length-1 the ways, then the river, the ravine
  i: number; // which sample
}
let RIVER_F = 0;
let RAVINE_F = 0;
const cells = new Map<number, Sample[]>();
const cellKey = packCell;
function indexLine(line: P[], f: number) {
  for (const [i, [x, z]] of line.entries()) {
    const k = cellKey(Math.floor(x / CELL), Math.floor(z / CELL));
    const l = cells.get(k) ?? [];
    cells.set(k, l);
    l.push({ x, z, f, i });
  }
}
const bCells = new Map<number, Building[]>();
// (the last asked, kept: the land's height, its surface and its trees each ask it of the same
// point in turn — read, never changed; dropped when the index is laid again)
const nearLast = { x: Number.NaN, z: 0, out: new Map<number, { d: number; i: number }>() };
let bridgedCells: Set<number> | null = null;
function layIndex() {
  nearLast.x = Number.NaN;
  bridgedCells = null;
  RIVER_F = WAYS.length;
  RAVINE_F = WAYS.length + 1;
  cells.clear();
  for (const [f, w] of WAYS.entries()) indexLine(w.line, f);
  indexLine(RIVER.line, RIVER_F);
  indexLine(RAVINE.line, RAVINE_F);
  bCells.clear();
  crownCells.clear();
  for (const [map, pad] of [
    [bCells, 8],
    [crownCells, CROWN_PAD],
  ] as const)
    for (const bd of BUILDINGS)
      for (let cx = Math.floor((bd.x0 - pad) / CELL); cx <= Math.floor((bd.x1 + pad) / CELL); cx++)
        for (let cz = Math.floor((bd.z0 - pad) / CELL); cz <= Math.floor((bd.z1 + pad) / CELL); cz++) {
          const k = cellKey(cx, cz);
          const l = map.get(k) ?? [];
          map.set(k, l);
          l.push(bd);
        }
}
/** The buildings a tree's crown could reach from (x, z): within the widest crown, the biggest tree's (plan 113
 *  review). */
const crownCells = new Map<number, Building[]>();
const CROWN_PAD = 13;
layIndex();

// (the index's cells with a way's bridged sample in them — made when next asked once the index or the bridges are laid
// again: groundAt asks nearLines only by one — every sample of nine cells measured for a deck there's nearly never
// was most of a road's snow banks being made again, ~40 ms: docs/plan/122)
function bridgedNear(x: number, z: number): boolean {
  if (!bridgedCells) {
    bridgedCells = new Set();
    for (const [k, l] of cells)
      for (const s of l)
        if (s.f < WAYS.length && WAYS[s.f].bridged[s.i]) {
          bridgedCells.add(k);
          break;
        }
  }
  if (!bridgedCells.size) return false;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) if (bridgedCells.has(cellKey(cx + dx, cz + dz))) return true;
  return false;
}
/** The nearest sample of every line within ~a cell of (x, z): distance and sample (not to be changed). */
function nearLines(x: number, z: number): ReadonlyMap<number, { d: number; i: number }> {
  if (x === nearLast.x && z === nearLast.z) return nearLast.out;
  const out = new Map<number, { d: number; i: number }>();
  nearLast.x = x;
  nearLast.z = z;
  nearLast.out = out;
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const l = cells.get(cellKey(cx + dx, cz + dz));
      if (!l) continue;
      for (const s of l) {
        const d = Math.hypot(s.x - x, s.z - z);
        const o = out.get(s.f);
        if (!o || d < o.d) out.set(s.f, { d, i: s.i });
      }
    }
  return out;
}
/** How far (x, z) is from the nearest way's edge (tiles; 0 on one), the town's pavements and the
 *  lot as ways too; past the index's reach (28+ tiles), Infinity. */
export function wayClearance(x: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const [f, n] of nearLines(x, z)) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    best = Math.min(best, n.d - wayHalf(w, n.i) - wayPave(w, n.i));
  }
  if (x >= LOT.x0 - 1 && x < LOT.x1 + 1 && z >= LOT.z0 - 1 && z < LOT.z1 + 1) best = 0;
  if (x >= PLAZA.x0 && x < PLAZA.x1 && z >= PLAZA.z0 && z < PLAZA.z1) best = 0;
  return Math.max(0, best);
}

// ── the streets' pavements (tp/roads3d.ts draws them: from the road's edge out max(0.28, its
// pavement), its kerb KERB over the ground — less as a flared start's pavement opens; none where
// another way crosses, nor on a bridge). One rule for the solids' slabs (shapes/grounds.ts) and
// for what stands on them (`pavedAt`: the street things, the lamps, drawn and solid) ──
/** A kerb's height over the road (and the pavement's over its ground). */
export const KERB = 0.18;
/** One stretch of a street's pavements, its samples i to i + 1, either side: from `hw` off its line
 *  out `wide`, `kerb` over the ground. */
export interface PaveSlab {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  hw: number;
  wide: number;
  kerb: number;
  /** the sides it's laid on (1: its line's left as it runs, the normal (−dz, dx); −1 the other) — a side street's
   *  mouth cuts only the side it opens from */
  sides: (1 | -1)[];
}
let cuts: { v: number; by: WeakMap<Way, [boolean[], boolean[]]> } | null = null;
/** Per sample of a street, each side ([0]: side 1, the normal (−dz, dx); [1]: side −1): is its pavement cut there —
 *  another way's carriageway on it, from its kerb out (a side street's mouth: Church Street's into Main's, which ran
 *  on across it). Not a way that carries it on, end to end, nor a trail or a walk. tp/roads3d.ts and the solids both. */
export function paveCut(w: Way): [boolean[], boolean[]] {
  if (cuts?.v !== editsVersion) cuts = { v: editsVersion, by: new WeakMap() };
  const had = cuts.by.get(w);
  if (had) return had;
  const L = w.line;
  const out: [boolean[], boolean[]] = [L.map(() => false), L.map(() => false)];
  if (w.kind === "street" && w.pave && L.length > 1) {
    const ends = (u: Way) => [u.line[0], u.line[u.line.length - 1]];
    const joined = (u: Way) => ends(u).some((p) => ends(w).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5));
    const box = (l: P[], pad: number) => {
      let x0 = Number.POSITIVE_INFINITY;
      let x1 = Number.NEGATIVE_INFINITY;
      let z0 = Number.POSITIVE_INFINITY;
      let z1 = Number.NEGATIVE_INFINITY;
      for (const [x, z] of l) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      return { x0: x0 - pad, x1: x1 + pad, z0: z0 - pad, z1: z1 + pad };
    };
    const reach = w.w / 2 + w.pave + 1;
    const wb = box(L, reach);
    const them = WAYS.filter((u) => {
      if (u === w || u.kind === "trail" || u.kind === "walk" || joined(u)) return false;
      const ub = box(u.line, u.w / 2);
      return ub.x0 < wb.x1 && ub.x1 > wb.x0 && ub.z0 < wb.z1 && ub.z1 > wb.z0;
    });
    // (how far (x, z) is from u's line, its segments)
    const off = (u: Way, x: number, z: number) => {
      let best = Number.POSITIVE_INFINITY;
      const U = u.line;
      for (let i = 0; i + 1 < U.length; i++) {
        const [ax, az] = U[i];
        const dx = U[i + 1][0] - ax;
        const dz = U[i + 1][1] - az;
        const l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
        best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
      }
      return best;
    };
    if (them.length)
      for (let i = 0; i < L.length; i++) {
        const [px, pz] = L[Math.max(0, i - 1)];
        const [qx, qz] = L[Math.min(L.length - 1, i + 1)];
        const l = Math.hypot(qx - px, qz - pz) || 1;
        const nx = -(qz - pz) / l;
        const nz = (qx - px) / l;
        const hw = wayHalf(w, i);
        const pv = Math.max(0.28, wayPave(w, i));
        for (const [k, sd] of [
          [0, 1],
          [1, -1],
        ] as const)
          for (const o of [hw + 0.05, hw + pv / 2, hw + pv]) {
            const x = L[i][0] + nx * sd * o;
            const z = L[i][1] + nz * sd * o;
            // (on its carriageway, a hand's width in: the pavement ends at the other's road edge)
            if (them.some((u) => off(u, x, z) < u.w / 2 + 0.1)) {
              out[k][i] = true;
              break;
            }
          }
      }
  }
  cuts.by.set(w, out);
  return out;
}
let paved: { v: number; by: WeakMap<Way, (PaveSlab | null)[]> } | null = null;
/** A street's pavement slabs, per sample (null: none from it to the next). */
export function paveSlabs(w: Way): (PaveSlab | null)[] {
  if (paved?.v !== editsVersion) paved = { v: editsVersion, by: new WeakMap() };
  const had = paved.by.get(w);
  if (had) return had;
  const L = w.line;
  const out: (PaveSlab | null)[] = L.map(() => null);
  if (w.kind === "street" && w.pave) {
    // (as the drawing's `crossedAll`: not a way carrying it on end to end, nor a trail or a walk;
    // near one by every other sample, as the drawing's nearLine)
    const ends = (u: Way) => [u.line[0], u.line[u.line.length - 1]];
    const joined = (u: Way) => ends(u).some((p) => ends(w).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5));
    const box = (l: P[]) => {
      const xs = l.map((p) => p[0]);
      const zs = l.map((p) => p[1]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    };
    const wb = box(L);
    const them = WAYS.filter((u) => {
      if (u === w || u.kind === "trail" || u.kind === "walk" || joined(u)) return false;
      const ub = box(u.line);
      return ub.x0 - 30 < wb.x1 && ub.x1 + 30 > wb.x0 && ub.z0 - 30 < wb.z1 && ub.z1 + 30 > wb.z0;
    });
    const near = (u: Way, x: number, z: number) => {
      let best = Number.POSITIVE_INFINITY;
      for (let i = 0; i < u.line.length; i += 2) best = Math.min(best, Math.hypot(u.line[i][0] - x, u.line[i][1] - z));
      return best;
    };
    const crossed = L.map(([x, z]) => them.some((u) => near(u, x, z) < u.w / 2 + u.pave + 0.5));
    const cut = paveCut(w);
    for (let i = 0; i + 1 < L.length; i++) {
      if (crossed[i] || crossed[i + 1] || w.bridged[i] || w.bridged[i + 1]) continue;
      const sides = ([1, -1] as const).filter((_, k) => !cut[k][i] && !cut[k][i + 1]);
      if (!sides.length) continue;
      const pv = (wayPave(w, i) + wayPave(w, i + 1)) / 2;
      const kerb = KERB * Math.min(1, pv / 0.8);
      if (kerb < 0.03 || Math.hypot(L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]) < 1e-6) continue;
      out[i] = {
        ax: L[i][0],
        az: L[i][1],
        bx: L[i + 1][0],
        bz: L[i + 1][1],
        hw: (wayHalf(w, i) + wayHalf(w, i + 1)) / 2,
        wide: Math.max(0.28, pv),
        kerb,
        sides,
      };
    }
  }
  paved.by.set(w, out);
  return out;
}
/** How far a street's pavement lifts what stands at (x, z) over the ground (`groundAt`): its kerb
 *  (KERB, less where a flared start's opens) on a pavement's slab, its edges in; 0 off one. */
export function pavedAt(x: number, z: number): number {
  let best = 0;
  for (const [f, n] of nearLines(x, z)) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    if (w.kind !== "street" || !w.pave) continue;
    const slabs = paveSlabs(w);
    for (let i = Math.max(0, n.i - 1); i <= n.i && i < slabs.length; i++) {
      const s = slabs[i];
      if (!s || s.kerb <= best) continue;
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      const tx = (s.bx - s.ax) / len;
      const tz = (s.bz - s.az) / len;
      const along = (x - s.ax) * tx + (z - s.az) * tz;
      const signed = -(x - s.ax) * tz + (z - s.az) * tx;
      const off = Math.abs(signed);
      if (!s.sides.includes(signed >= 0 ? 1 : -1)) continue;
      if (along >= -1e-6 && along <= len + 1e-6 && off >= s.hw - 1e-6 && off <= s.hw + s.wide + 1e-6) best = s.kerb;
    }
  }
  return best;
}
/** A home lot's height, all of it (its middle's, as the land would have it). */
const lotPadH = (l: HomeLotDef) => macro((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
function nearBuildings(x: number, z: number): Building[] {
  return bCells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
}
const rectDist = (r: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) =>
  Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));
/** The Kart Park's ground outside its gate, levelled as one: the car park, its footway, the
 *  turning circle, the gate's paving (docs/plan/46-the-karts.md). */
const KART_APRON = {
  x0: KART_CARPARK.x0,
  z0: KART_FENCE.z1,
  x1: KART_TURN.x + KART_TURN.r,
  z1: Math.max(KART_CARPARK.z1, KART_TURN.z + KART_TURN.r),
};
/** How far (x, z) is off the Kart Park's level ground: its fence's rectangle or its apron (the
 *  apron's reach mostly south, down the road in: across, twice as far — not out to the river). */
const kartPadDist = (x: number, z: number) => {
  const A = KART_APRON;
  const apron = Math.hypot(2 * Math.max(A.x0 - x, 0, x - A.x1), Math.max(A.z0 - z, 0, z - A.z1));
  return Math.min(rectDist(KART_FENCE, x, z), apron);
};
/** The Strike Park's ground outside its gate (the car park, the turning circle), levelled with
 *  the compound (docs/plan/114-the-strike-park.md). */
const STRIKE_APRON = {
  x0: STRIKE_CARPARK.x0,
  z0: STRIKE_WALL.z1,
  x1: STRIKE_TURN.x + STRIKE_TURN.r,
  z1: Math.max(STRIKE_CARPARK.z1, STRIKE_TURN.z + STRIKE_TURN.r),
};
/** How far (x, z) is off the Strike Park's level ground. */
const strikePadDist = (x: number, z: number) => Math.min(rectDist(STRIKE_WALL, x, z), rectDist(STRIKE_APRON, x, z));
/** What's underfoot at the Strike Park: the lobby yard's paving, the apron's asphalt (the arena's
 *  pad is the snow; the map's own pieces are its floors). */
function strikeGroundAt(x: number, z: number): Surface | null {
  if (rectDist(STRIKE_YARD, x, z) === 0) return "walk";
  if (rectDist(STRIKE_APRON, x, z) > 0) return null;
  const t = Math.hypot(x - STRIKE_TURN.x, z - STRIKE_TURN.z);
  if (t < STRIKE_TURN.r) return t < STRIKE_TURN.island ? null : "asphalt";
  if (rectDist(STRIKE_CARPARK, x, z) === 0) return "asphalt";
  if (Math.abs(x - STRIKE_GATE.x) < STRIKE_GATE.w / 2 + 1) return "walk";
  return null;
}
/** What's underfoot there: the circle's and the car park's asphalt, the footway's and the gate's
 *  paving (the circle's island: the snow it is). */
function kartApronAt(x: number, z: number): Surface | null {
  if (rectDist(KART_APRON, x, z) > 0) return null;
  const C = KART_CARPARK;
  const t = Math.hypot(x - KART_TURN.x, z - KART_TURN.z);
  if (t < KART_TURN.r) return t < KART_TURN.island ? null : "asphalt";
  if (rectDist(C, x, z) === 0) return "asphalt";
  if (z >= C.walk[0] && z < C.walk[1] && x < KART_TURN.x) return "walk";
  if (z < C.walk[1] && Math.abs(x - KART_GATE.x) < KART_GATE.w / 2 + 1) return "walk";
  return null;
}

// ── the land ─────────────────────────────────────────────────────────────────
/** Where anyone may be (docs/plan/50-the-volume.md): within 24 of the land's own rectangles — these,
 *  their union (walkable()'s `beyond`; the physics world's invisible wall round it). Its regions'
 *  (land.ts). */
export function worldRects(): { x0: number; z0: number; x1: number; z1: number }[] {
  return reachRects();
}
/** How far (x, z) is beyond the land you can reach: the ridges rise there (land.ts). */
const beyond = beyondLand;
function macro(x: number, z: number): number {
  // (past today's box: the long road's land — docs/plan/69, L4 — eased in over 160 m east of the
  // barricade's line, from 200 m out the other ways: what the town itself reads just past its box,
  // the river's north end, its last rows' samples, as it was)
  const own = LONG_ROAD ? longOwn(x, z) : 0;
  const m = own >= 1 ? longLand(x, z) : own > 0 ? lerp(townMacro(x, z), longLand(x, z), own) : townMacro(x, z);
  // (god mode's grown land: its own, eased in from the land it touches — docs/plan/69, phase 10)
  const g = GROWN_REGIONS.length ? grownAt(x, z) : null;
  return g ? lerp(m, grownLand(g.g, x, z), g.w) : m;
}
/** How much of (x, z)'s land is the long road's (0: today's; 1: all its). */
function longOwn(x: number, z: number): number {
  const out = outOfTown(x, z);
  if (out <= 0) return 0;
  return Math.max(smooth(0, 160, x - LONG_EAST), smooth(200, 400, out));
}
const LONG_EAST = 544; // (today's box's east side: the barricade's line, +16)
function townMacro(x: number, z: number): number {
  let m = 6 * fbm(x / 170, z / 170, 2, 11);
  for (const f of FLATS) m = f.h + (m - f.h) * smooth(f.r0, f.r1, Math.hypot(x - f.x, z - f.z));
  // the Kart Park's pad, levelled out to its fence — and its apron outside the gate (the car park,
  // the turning circle: the road in climbs to them, not into a step) — and eased into the woods
  if (KART_LAND) m = KART_PARK.h + (m - KART_PARK.h) * smooth(4, 44, kartPadDist(x, z));
  // the Strike Park's compound and apron, levelled the same way (docs/plan/114)
  if (STRIKE_LAND) m = STRIKE_PARK.h + (m - STRIKE_PARK.h) * smooth(4, 44, strikePadDist(x, z));
  // (the ridges round today's land from today's regions — west of x 470 as they were — the long
  // road's reach taken in from there to the barricade's line: docs/plan/69)
  let o = LONG_ROAD ? lerp(beyondOf(BASE_LAND, x, z), beyond(x, z), smooth(470, 528, x)) : beyond(x, z);
  // (and from god mode's grown land's: none past it)
  if (o > 0 && GROWN_REGIONS.length) o = Math.min(o, beyondOf(GROWN_REGIONS, x, z));
  if (o > 0) m += 40 * (1 - Math.exp(-((o / 60) ** 2))) * (0.7 + 0.6 * vnoise(x / 70, z / 70, 41));
  return m;
}
function inLawn(x: number, z: number): number {
  const wob = 1 + 0.12 * fbm(x / 40, z / 40, 2, 5);
  return ((x - LAWN.cx) / (LAWN.rx * wob)) ** 2 + ((z - LAWN.cz) / (LAWN.rz * wob)) ** 2;
}
function microWeight(x: number, z: number): number {
  const g = GROWN_REGIONS.length ? grownAt(x, z) : null;
  if (g) return lerp(baseMicroWeight(x, z), grownMicro(g.g), g.w);
  return baseMicroWeight(x, z);
}
function baseMicroWeight(x: number, z: number): number {
  // (the long road's land: its creek's bed and the lake's kept as carved — docs/plan/69, L4)
  if (LONG_ROAD && longOwn(x, z) > 0) {
    const c = creekNear(x, z, 16);
    const lake = smooth(0.9, 1.25, lakeR(x, z));
    return (c ? smooth(4, 14, c.d) : 1) * lake;
  }
  const lawn = 0.35 + 0.65 * smooth(0.7, 1.2, inLawn(x, z));
  const town = smooth(100, 170, Math.hypot(x - 418, z + 450));
  // (the Kart Park's pad: levelled flat for the circuit)
  const park = KART_LAND ? smooth(4, 44, kartPadDist(x, z)) : 1;
  const strike = STRIKE_LAND ? smooth(4, 44, strikePadDist(x, z)) : 1;
  return lawn * (0.15 + 0.85 * town) * park * strike;
}
function micro(x: number, z: number): number {
  return 1.5 * fbm(x / 38, z / 38, 3, 21) + 0.3 * fbm(x / 9, z / 9, 1, 31);
}
/** The land before anything is built on it. */
function base(x: number, z: number): number {
  return macro(x, z) + micro(x, z) * microWeight(x, z);
}

// the ways' heights: the land under them, smoothed along them — and on through a way that goes
// on from either end, so two that meet agree where they meet (the driveway's end and the road's
// start were 0.17 apart: a step across the road at the gatehouse)
// (each way's land under its line, `macro`'s: the generator's and the grown land's — never a brush's heights —, kept by
// its line and the grown land: an edit that moves neither — a held land brush laying a step every frame or two —
// samples nothing again. It was ~130 ms a step with the long road: plan 121's God mode specs.)
let wayRaws = new Map<string, number[]>();
// (and where each way's line crosses the river or the ravine — its lines' alone —, kept the same way; the river's
// heights by the grown land; the long road's bridged samples once)
let wayBridged = new Map<string, boolean[]>();
let riverH: { grown: string; h: number[] } | null = null;
let longBridgedOnce: boolean[] | null = null;
let endsMet: { key: string; met: Map<string, { u: number; j: number }> } | null = null;
function layLevels() {
  bridgedCells = null;
  const grown = GROWN_REGIONS.length ? JSON.stringify(GROWN_REGIONS) : "";
  const kept = new Map<string, number[]>();
  const lineKeys = WAYS.map((w) => {
    let h = 2166136261;
    for (const [x, z] of w.line) {
      h = Math.imul(h ^ Math.round(x * 1000), 16777619);
      h = Math.imul(h ^ Math.round(z * 1000), 16777619);
    }
    return `${w.key}|${w.line.length}|${h >>> 0}`;
  });
  const raws = WAYS.map((w, f) => {
    const k = `${grown}|${lineKeys[f]}`;
    const raw = wayRaws.get(k) ?? w.line.map(([x, z]) => macro(x, z));
    kept.set(k, raw);
    return raw;
  });
  wayRaws = kept;
  const at = (p: P, q: P) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.5;
  WAYS.forEach((w, f) => {
    const raw = raws[f];
    const n = raw.length;
    const first = w.line[0];
    const last = w.line[n - 1];
    let pre: number[] = [];
    let post: number[] = [];
    WAYS.forEach((u, g) => {
      if (g === f || u.closed || w.closed) return;
      const r = raws[g];
      const ul = u.line;
      if (at(ul[ul.length - 1], first)) pre = r.slice(-11, -1);
      else if (at(ul[0], first)) pre = r.slice(1, 11).reverse();
      if (at(ul[0], last)) post = r.slice(1, 11);
      else if (at(ul[ul.length - 1], last)) post = r.slice(-11, -1).reverse();
    });
    const ext = [...pre, ...raw, ...post];
    const o = pre.length;
    w.h = raw.map((_, i) => {
      let sum = 0;
      let c = 0;
      for (let j = Math.max(0, i + o - 10); j <= Math.min(ext.length - 1, i + o + 10); j++) {
        sum += ext[j];
        c++;
      }
      return sum / c;
    });
    w.bridged = w.line.map(() => false);
  });
  // a way that starts (or ends) on another's middle — Church Street off Main — eases from that
  // one's height over its first (last) tiles. (Which way and sample each end meets: its lines' alone, kept while no
  // way's line changes — searched every way's every sample for each end, it was most of a lay: plan 121's specs.)
  const linesKey = lineKeys.join("~");
  if (endsMet?.key !== linesKey) {
    const met = new Map<string, { u: number; j: number }>();
    WAYS.forEach((w, wi) => {
      if (w.closed) return;
      for (const end of [0, w.line.length - 1]) {
        const [x, z] = w.line[end];
        let best: { u: number; j: number; d: number } | null = null;
        WAYS.forEach((u, ui) => {
          if (u === w || u.kind === "trail" || u.kind === "walk") return;
          for (let j = 2; j < u.line.length - 2; j++) {
            const d = Math.hypot(u.line[j][0] - x, u.line[j][1] - z);
            if (d < u.w / 2 + 3 && (!best || d < best.d)) best = { u: ui, j, d };
          }
        });
        if (best) met.set(`${wi}:${end}`, { u: (best as { u: number }).u, j: (best as { j: number }).j });
      }
    });
    endsMet = { key: linesKey, met };
  }
  for (const [wi, w] of WAYS.entries()) {
    if (w.closed) continue;
    for (const end of [0, w.line.length - 1]) {
      const m = endsMet.met.get(`${wi}:${end}`);
      if (!m) continue;
      const best = { u: WAYS[m.u], j: m.j };
      const hj = best.u.h[best.j];
      for (let k = 0; k < Math.min(12, w.line.length); k++) {
        const i = end === 0 ? k : w.line.length - 1 - k;
        w.h[i] = lerp(hj, w.h[i], smooth(0, 12, k));
      }
    }
  }
  // (the long road: its profile, its bridges — docs/plan/69, L3)
  const long = WAYS.find((w) => w.key === "long-road");
  if (long && long.line.length === SPINE.length) {
    // (its first 80 m eased from Main Street's last height: no step where the two meet)
    const main = WAYS.find((w) => w.key === "main");
    const from = main ? main.h[main.h.length - 1] - ALT[0] : 0;
    long.h = ALT.map((a, i) => a + from * (1 - smooth(0, 80, longS(i))));
    longBridgedOnce ??= SPINE.map((_, i) => longBridged(i));
    long.bridged = longBridgedOnce.slice();
  }
  if (riverH?.grown !== grown) riverH = { grown, h: RIVER.line.map(([x, z]) => macro(x, z) - 2.6) };
  RIVER.h = riverH.h.slice();
  // bridges: where a way crosses the river or the ravine
  const keptB = new Map<string, boolean[]>();
  WAYS.forEach((w, f) => {
    let over = wayBridged.get(lineKeys[f]);
    if (!over) {
      over = w.line.map(([x, z]) => {
        const n = nearLines(x, z);
        const r = n.get(RIVER_F);
        const v = n.get(RAVINE_F);
        return !!((r && r.d < RIVER.w / 2 + 6) || (v && v.d < RAVINE.w / 2 + 1.5));
      });
    }
    keptB.set(lineKeys[f], over);
    for (let i = 0; i < over.length; i++) if (over[i]) w.bridged[i] = true;
  });
  wayBridged = keptB;
  layBridges();
  bridgedCells = null;
}

// ── the bridges (docs/plan/109-bridges.md): each a stretch of a way, keyed, with its style ──
/** A bridge as it's laid: its way's samples a–b (the deck's), its style and what it has. `made`: the generator's. */
export interface Bridge {
  key: string;
  w: Way;
  a: number;
  b: number;
  style: BridgeStyle;
  colour: number;
  rails: BridgeRails;
  piers: boolean;
  made: boolean;
}
/** Each style's colour, sides and piers when it's not given. */
export const BRIDGE_LOOK: Record<BridgeStyle, { colour: number; rails: BridgeRails; piers: boolean }> = {
  steel: { colour: 0x56606a, rails: "truss", piers: true },
  timber: { colour: 0x5a4636, rails: "railing", piers: false },
  concrete: { colour: 0x9aa0a6, rails: "parapet", piers: true },
  stone: { colour: 0x8a8174, rails: "parapet", piers: true },
};
/** A bridge's length bounds (m) and how many God mode may add. */
export const BRIDGE_LIMITS = { min: 4, max: 400, count: 60 };
export const BRIDGES: Bridge[] = [];
// (each way's samples' distance along it, from its first: kept by its line)
const alongs = new WeakMap<P[], number[]>();
/** How far along its way each sample is (m). */
export function wayAlong(w: Way): number[] {
  let s = alongs.get(w.line);
  if (!s) {
    s = [0];
    for (let i = 1; i < w.line.length; i++)
      s.push(s[i - 1] + Math.hypot(w.line[i][0] - w.line[i - 1][0], w.line[i][1] - w.line[i - 1][1]));
    alongs.set(w.line, s);
  }
  return s;
}
/** The sample nearest `m` metres along a way. */
export function sampleAlong(w: Way, m: number): number {
  const s = wayAlong(w);
  let lo = 0;
  let hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid] < m) lo = mid;
    else hi = mid;
  }
  return m - s[lo] <= s[hi] - m ? lo : hi;
}
// the generator's: its bridged samples in runs, a gap of a sample or two bridged over
function madeRuns(w: Way): [number, number][] {
  const runs: [number, number][] = [];
  for (let i = 0; i < w.line.length; i++) {
    if (!w.bridged[i]) continue;
    const last = runs[runs.length - 1];
    if (last && i - last[1] <= 2) last[1] = i;
    else runs.push([i, i]);
  }
  return runs;
}
// (as they've always been drawn: the trail's timber, the long road's creek timber and its high one concrete, the
// river's steel)
function madeStyle(w: Way, a: number, b: number): BridgeStyle {
  if (w.kind === "trail") return "timber";
  if (w.key === "long-road") return b - a >= 60 ? "concrete" : "timber";
  return "steel";
}
const oneOf = <T extends string>(list: readonly T[], v: unknown, or: T): T =>
  (list as readonly unknown[]).includes(v) ? (v as T) : or;
/** The bridges as the draft has them: the generator's (each way's runs, keyed "<way>~<n>") changed or taken away,
 *  the draft's own added; the ways' bridged samples set from them (a generated one untouched keeps its own). */
function layBridges() {
  BRIDGES.length = 0;
  const e = keep<BridgeDef>(EDITS.bridges);
  const look = (d: Partial<BridgeDef>, style: BridgeStyle) => {
    const st = oneOf(BRIDGE_STYLES, d.style, style);
    const L = BRIDGE_LOOK[st];
    return {
      style: st,
      colour: Number.isInteger(d.colour) && (d.colour as number) >= 0 ? (d.colour as number) & 0xffffff : L.colour,
      rails: oneOf(BRIDGE_RAILS, d.rails, L.rails),
      piers: typeof d.piers === "boolean" ? d.piers : L.piers,
    };
  };
  const span = (w: Way, d: Partial<BridgeDef>, a: number, b: number): [number, number] => {
    const n = w.line.length - 1;
    const i = Number.isFinite(d.s0) ? sampleAlong(w, d.s0 as number) : a;
    const j = Number.isFinite(d.s1) ? sampleAlong(w, d.s1 as number) : b;
    return [Math.max(0, Math.min(i, j, n)), Math.min(n, Math.max(i, j))];
  };
  for (const w of WAYS) {
    const runs = madeRuns(w);
    runs.forEach(([a, b], n) => {
      const key = `${w.key}~${n}`;
      const c = e.change[key];
      if (e.gone.has(key) || c) for (let i = a; i <= b; i++) w.bridged[i] = false;
      if (e.gone.has(key)) return;
      const [i, j] = c ? span(w, c, a, b) : [a, b];
      BRIDGES.push({ key, w, a: i, b: j, ...look(c ?? {}, madeStyle(w, a, b)), made: true });
    });
  }
  for (const d0 of e.add) {
    if (e.gone.has(d0.key)) continue;
    const d = { ...d0, ...e.change[d0.key] };
    const w = WAYS.find((u) => u.key === d.way);
    if (!w || w.line.length < 2) continue;
    const [a, b] = span(w, d, 0, 0);
    // (not over another of its way's: the first laid keeps it)
    if (b <= a || BRIDGES.some((o) => o.w === w && o.a <= b && a <= o.b)) continue;
    BRIDGES.push({ key: d.key, w, a, b, ...look(d, w.kind === "trail" ? "timber" : "steel"), made: false });
  }
  for (const br of BRIDGES)
    if (!br.made || EDITS.bridges?.change?.[br.key]) for (let i = br.a; i <= br.b; i++) br.w.bridged[i] = true;
}
/** Each style's span between piers (m), and a pier's half-sizes along its way and across it (by its way's half). */
const PIER: Record<BridgeStyle, { span: number; along: number; across: (half: number) => number }> = {
  steel: { span: 11, along: 1, across: (h) => h - 0.1 },
  timber: { span: 6, along: 0.25, across: (h) => h },
  concrete: { span: 30, along: 1.2, across: () => 1.2 },
  stone: { span: 14, along: 1.4, across: (h) => h + 0.5 },
};
/** A pier's half-sizes on this bridge: along its way, across it. */
export const pierSize = (br: Bridge): { along: number; across: number } => ({
  along: PIER[br.style].along,
  across: PIER[br.style].across(br.w.w / 2),
});
/** A bridge's piers: the samples they stand at (its spans even: ~11 m a steel one's — the river's two on the ice —,
 *  ~30 m a concrete one's, ~14 m a stone one's arches, ~6 m a timber trestle's). */
export function bridgePiers(br: Bridge): number[] {
  if (!br.piers) return [];
  const s = wayAlong(br.w);
  const len = s[br.b] - s[br.a];
  const n = Math.max(1, Math.round(len / PIER[br.style].span));
  const out: number[] = [];
  for (let k = 1; k < n; k++) out.push(sampleAlong(br.w, s[br.a] + (len * k) / n));
  return out;
}
layLevels();
/** The deck's height where a way is bridged (the river's: the banks either side). */
export const POND_LEVEL = macro(POND.cx, POND.cz) - 1.1;

/** The pond's dock: its planks from the land out over the water, their top (drawn: tp/grounds3d.ts;
 *  stood on: shapes/grounds.ts `dock`), the posts under its sides. */
export const DOCK = {
  x0: -253.5,
  x1: -250.5,
  z0: -98,
  z1: -84.4,
  top: POND_LEVEL + 0.67,
  posts: [-97, -92, -87, -84.4],
};

// ── the water (docs/plan/66-the-water.md, S1): the river runs downhill, north → south, and it and
// the pond have depth — a shelf waded from the shore, then the deep ──
/** How deep the shore's shelf goes (m): waded to there, swum past it. */
export const SHELF = 0.9;
/** The river's shelf: from its bank in (m). */
export const SHELF_W = 2.5;
const RIVER_DEEP = 2.8; // the river's middle on its slow reaches (m)
const POND_DEEP = 3.5; // the pond's middle (m)
/** The pond's shelf's edge, on its ellipse (its measure's root). */
export const POND_SHELF = 0.88;
const FALL = 0.001; // the slow reaches' fall a metre (never flat)
const FREEBOARD = 0.6; // the level at least this under the lower bank
/** The river's water along its line (a value a sample): its level (never rising southwards), how
 *  steep that is, the current's speed (m/s), how far along it is (m). */
export interface RiverWater {
  level: number[];
  slope: number[];
  speed: number[];
  along: number[];
}
let river: RiverWater | null = null;
let layingRiver = false;
/** The river's water (worked out once, on first asking: it reads the land beside it). */
export function riverWater(): RiverWater {
  river ??= layRiver();
  return river;
}
function layRiver(): RiverWater {
  // (the land beside it read without the river carved: `terrainAt` leaves it out meanwhile)
  layingRiver = true;
  try {
    const L = RIVER.line;
    const N = L.length;
    const along = [0];
    for (let i = 1; i < N; i++) along.push(along[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]));
    // the lower bank, 26 m off its middle (past where it's carved)
    const bank = L.map(([x, z], i) => {
      const n = L[Math.min(N - 1, i + 1)];
      const p = L[Math.max(0, i - 1)];
      const l = Math.hypot(n[0] - p[0], n[1] - p[1]) || 1;
      const nx = -(n[1] - p[1]) / l;
      const nz = (n[0] - p[0]) / l;
      return Math.min(terrainAt(x + nx * 26, z + nz * 26), terrainAt(x - nx * 26, z - nz * 26));
    });
    // the running minimum of today's bed southwards (held under the banks), a little fall on the
    // slow reaches; eased (a moving mean keeps it falling), then held under again
    const h = RIVER.h.map((v, i) => Math.min(v, bank[i] - FREEBOARD));
    const lv = [h[0]];
    for (let i = 1; i < N; i++) lv.push(Math.min(lv[i - 1] - FALL * (along[i] - along[i - 1]), h[i]));
    const W = 8;
    const level = lv.map((_, i) => {
      let s = 0;
      let n = 0;
      for (let j = Math.max(0, i - W); j <= Math.min(N - 1, i + W); j++) {
        s += lv[j];
        n++;
      }
      return s / n;
    });
    for (let i = 0; i < N; i++) level[i] = Math.min(level[i], h[i]);
    for (let i = 1; i < N; i++) level[i] = Math.min(level[i], level[i - 1]);
    const slope = level.map((_, i) => {
      const a = Math.max(0, i - 3);
      const b = Math.min(N - 1, i + 3);
      return (level[a] - level[b]) / Math.max(1e-3, along[b] - along[a]);
    });
    // (~0.4 m/s on the reaches, white water on the drops)
    const speed = slope.map((s) => 0.35 + Math.min(3.2, s * 25));
    return { level, slope, speed, along };
  } finally {
    layingRiver = false;
  }
}
/** How deep the river is `d` off its middle at sample `i` (m): the shelf from its bank, then the
 *  deep — shallow over the rocks where it falls fast. */
function riverDepth(d: number, i: number, w: RiverWater): number {
  const half = RIVER.w / 2;
  const fast = smooth(0.02, 0.08, w.slope[i]);
  const shelf =
    d >= half - SHELF_W
      ? (SHELF * (half - d)) / SHELF_W
      : SHELF + (RIVER_DEEP - SHELF) * smooth(half - SHELF_W, half - 6, d);
  return shelf * (1 - 0.65 * fast);
}
/** How deep the pond is at `r`, its ellipse measure's root (0 its middle, 1 its shore) (m). */
function pondDepth(r: number): number {
  if (r >= 1) return 0;
  return r > POND_SHELF
    ? (SHELF * (1 - r)) / (1 - POND_SHELF)
    : SHELF + (POND_DEEP - SHELF) * smooth(POND_SHELF, 0.35, r);
}
/** The water at (x, z): its level, its bed, how deep, the current (m/s) — or null on land. */
export interface Water {
  level: number;
  bed: number;
  depth: number;
  flow: [number, number];
  kind: "pond" | "river" | "lake" | "creek" | "sea";
}
export function waterAt(x: number, z: number): Water | null {
  const e = ((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2;
  if (e < 1) {
    const depth = pondDepth(Math.sqrt(e));
    return { level: POND_LEVEL, bed: POND_LEVEL - depth, depth, flow: [0, 0], kind: "pond" };
  }
  // (god mode's grown land: a lake's, the sea off a beach — docs/plan/69, phase 10)
  if (GROWN_REGIONS.length) {
    const g = grownAt(x, z);
    // (only on its own land, not where it's eased into what it meets: the land falls away from
    // a lifted lake there — its water was in the air; the lake's in its bowl)
    const lake = g?.g.def.biome === "lake";
    if (g && g.w > 0.98 && (lake ? grownLakeR(g.g, x, z) < 1.25 : g.g.def.biome === "beach")) {
      const level = grownLevel(g.g);
      const bed = terrainAt(x, z);
      if (bed < level)
        return { level, bed, depth: level - bed, flow: [0, 0], kind: g.g.def.biome === "lake" ? "lake" : "sea" };
    }
  }
  // (the long road's: Silver Lake, still; the creek, running down to the fields — docs/plan/69)
  if (LONG_ROAD && longOwn(x, z) > 0.5) {
    // (the lake's: in its shore, and any of its bowl out past its wobble that's under its level)
    if (lakeR(x, z) < 1.25) {
      const bed = terrainAt(x, z);
      const depth = LAKE.level - bed;
      if (depth > 0) return { level: LAKE.level, bed, depth, flow: [0, 0], kind: "lake" };
      if (lakeR(x, z) < 1) return null;
    }
    const c = creekNear(x, z, 4);
    if (!c || c.d >= 2.6) return null;
    const level = creekWater(c.i);
    const bed = Math.min(level - 0.05, terrainAt(x, z));
    const a = CREEK[Math.max(0, c.i - 1)];
    const b = CREEK[Math.min(CREEK.length - 1, c.i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return {
      level,
      bed,
      depth: level - bed,
      flow: [((b[0] - a[0]) / l) * 0.6, ((b[1] - a[1]) / l) * 0.6],
      kind: "creek",
    };
  }
  const r = nearLines(x, z).get(RIVER_F);
  if (!r || r.d >= RIVER.w / 2) return null;
  const w = riverWater();
  const L = RIVER.line;
  const a = L[Math.max(0, r.i - 1)];
  const b = L[Math.min(L.length - 1, r.i + 1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const depth = riverDepth(r.d, r.i, w);
  const v = w.speed[r.i];
  return {
    level: w.level[r.i],
    bed: w.level[r.i] - depth,
    depth,
    flow: [((b[0] - a[0]) / l) * v, ((b[1] - a[1]) / l) * v],
    kind: "river",
  };
}

/** The land's height at (x, z) (tiles up), with what's built on it carved and flattened. */
export function terrainAt(x: number, z: number): number {
  let h = base(x, z);
  // the pond: its bed under its level (plan 66), the banks down to it
  const e = ((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2;
  if (e < 1) h = POND_LEVEL - pondDepth(Math.sqrt(e));
  else if (e < 2) h = lerp(POND_LEVEL, h, smooth(1, 1.9, e));
  const near = nearLines(x, z);
  // the river: its bed under its level, banks either side down to it
  const r = near.get(RIVER_F);
  if (r && !layingRiver) {
    const w = riverWater();
    const lv = w.level[r.i];
    h = r.d < RIVER.w / 2 ? lv - riverDepth(r.d, r.i, w) : lerp(lv, h, smooth(RIVER.w / 2, RIVER.w / 2 + 14, r.d));
  }
  // the ravine: a cut with a flat icy floor
  const v = near.get(RAVINE_F);
  if (v && v.d < RAVINE.w / 2) {
    const t = v.d / (RAVINE.w / 2);
    h -= RAVINE.depth * Math.min(1, (1 - t * t) * 1.5);
  }
  // the ways: the land flattened to their height, eased in from their verges
  let best = 1;
  let target = h;
  for (const [f, n] of near) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    // (under a bridge the land's its own — but at its first and last samples flattened to it still, its abutments,
    // and cut where it stands over the deck: else half a sample each end was the bank under the road, a slot it fell
    // into, and the ravine's rim stood 0.85 m through the footbridge)
    if (w.bridged[n.i] && w.bridged[n.i - 1] !== false && w.bridged[n.i + 1] !== false && h <= w.h[n.i]) continue;
    const r0 = wayHalf(w, n.i) + 1.2;
    const k = smooth(r0, r0 + (w.kind === "trail" ? 3 : 8), n.d);
    if (k < best) {
      best = k;
      target = w.h[n.i];
    }
  }
  // the buildings' pads (and the lot's): flat to half a metre round, out on the long road's hillsides
  // to 3.5 (a porch's steps on the level — docs/plan/69)
  const pads: { x0: number; z0: number; x1: number; z1: number; h: number; m?: number }[] = nearBuildings(x, z).map(
    (bd) => ({
      ...bd,
      h: macro((bd.x0 + bd.x1) / 2, (bd.z0 + bd.z1) / 2),
      m: LONG_ROAD && bd.x0 > 600 ? 3.5 : 0.5,
    }),
  );
  if (x > SITE.x0 - 12 && x < SITE.x1 + 12 && z > SITE.z0 - 12 && z < SITE.z1 + 12) pads.push({ ...SITE, h: 0 });
  // (plan 130: a home lot, flat to a metre round it at its middle's height)
  for (const l of HOME_LOTS) if (inLot(l, x, z, 8)) pads.push({ ...l, h: lotPadH(l), m: 1 });
  if (x > PLAZA.x0 - 8 && x < PLAZA.x1 + 8 && z > PLAZA.z0 - 8 && z < PLAZA.z1 + 8)
    pads.push({ ...PLAZA, h: macro(STATUE.x, STATUE.z) });
  // (the outdoor skate park's concrete, levelled: docs/plan/103-the-skate.md F7c)
  if (inSkateYard(x, z, 8)) pads.push({ ...SKATE_YARD });
  // (the Kart Park's car park, its footway and the turning circle: one level pad)
  if (KART_LAND && rectDist(KART_APRON, x, z) < 8) pads.push({ ...KART_APRON, h: KART_PARK.h });
  // (the Strike Park's compound and its apron: one level pad — docs/plan/114)
  if (STRIKE_LAND && strikePadDist(x, z) < 8) {
    pads.push({ ...STRIKE_WALL, h: STRIKE_PARK.h });
    pads.push({ ...STRIKE_APRON, h: STRIKE_PARK.h });
  }
  for (const p of pads) {
    const m = p.m ?? 0.5;
    const k = smooth(m, m + 6.5, rectDist(p, x, z));
    if (k < best) {
      best = k;
      target = p.h;
    }
  }
  const land = lerp(target, h, best);
  return lifts.size ? land + liftAt(x, z) : land;
}
/** God mode's lift of the land at (x, z) (its grid's, between samples as the chunks are). */
function liftAt(x: number, z: number): number {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  const g = lifts.get(chunkKey(cx, cz));
  if (!g) return 0;
  const u = (x - cx * CHUNK) * 2;
  const v = (z - cz * CHUNK) * 2;
  const i = Math.min(LIFT_N - 2, Math.floor(u));
  const j = Math.min(LIFT_N - 2, Math.floor(v));
  const fu = u - i;
  const fv = v - j;
  const a = g[j * LIFT_N + i];
  const b = g[j * LIFT_N + i + 1];
  const d = g[(j + 1) * LIFT_N + i];
  const e = g[(j + 1) * LIFT_N + i + 1];
  return (a + (b - a) * fu + (d - a) * fv + (a - b - d + e) * fu * fv) / 100;
}

/** Where a body stands at (x, z): the land, or a bridge's deck over it. */
// (the kit's layouts lay a door's steps down to the land: plan 111)
setLandAt((x, z) => groundAt(x, z));
export function groundAt(x: number, z: number): number {
  if (!bridgedNear(x, z)) return terrainAt(x, z);
  for (const [f, n] of nearLines(x, z)) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    if (w.bridged[n.i] && n.d < w.w / 2) return w.h[n.i];
  }
  return terrainAt(x, z);
}

/** The building whose plot (x, z) is on, or null. */
export function builtAt(x: number, z: number): Building | null {
  for (const bd of nearBuildings(x, z)) if (x >= bd.x0 && x < bd.x1 && z >= bd.z0 && z < bd.z1) return bd;
  return null;
}

/** What the ground is at (x, z). `rough`: no rock (its slope needs the chunk underfoot: far off, don't).
 *  `under`: on the land itself, under any bridge (its way's deck isn't the ground there). */
export function groundSurfaceAt(x: number, z: number, rough = false, under = false): Surface {
  const bd = builtAt(x, z);
  if (bd) return inBuilt(bd, x, z) ? "floor" : "walk";
  if (paints.size) {
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    const cx = Math.floor(tx / CHUNK);
    const cz = Math.floor(tz / CHUNK);
    const p = paints.get(chunkKey(cx, cz))?.[(tz - cz * CHUNK) * CHUNK + (tx - cx * CHUNK)];
    if (p) return SURFACES[p - 1];
  }
  if (KART_LAND) {
    const ks = kartSurfaceAt(x, z) ?? kartApronAt(x, z);
    if (ks) return ks;
  }
  if (STRIKE_LAND) {
    const ss = strikeGroundAt(x, z);
    if (ss) return ss;
  }
  const near = nearLines(x, z);
  let on: Surface | null = null;
  for (const [f, n] of near) {
    if (f >= WAYS.length) continue;
    const w = WAYS[f];
    if (under && w.bridged[n.i]) continue;
    if (n.d < wayHalf(w, n.i)) {
      const s: Surface = w.kind === "trail" ? "path" : w.kind === "walk" ? "walk" : "asphalt";
      if (!on || s === "asphalt") on = s;
    } else if (n.d < wayHalf(w, n.i) + wayPave(w, n.i) && !on) on = "walk"; // the town's pavements
  }
  if (on) return on;
  if (x >= LOT.x0 && x < LOT.x1 && z >= LOT.z0 && z < LOT.z1) return x >= LOT_PAVE ? "walk" : "asphalt";
  if (depotPavedAt(x, z)) return "asphalt";
  if (x >= PLAZA.x0 && x < PLAZA.x1 && z >= PLAZA.z0 && z < PLAZA.z1) return "walk";
  // (the car dealer's forecourt: concrete, docs/plan/43-the-spot.md)
  if (inMotors(x, z)) return "walk";
  // (the outdoor skate park: poured concrete, the snow kept off it — docs/plan/103-the-skate.md F7c)
  if (inSkateYard(x, z)) return "walk";
  if (((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 1) return "ice";
  const r = near.get(RIVER_F);
  if (r && r.d < RIVER.w / 2) return "ice";
  // (the long road's water: Silver Lake, the creek — docs/plan/69)
  if (LONG_ROAD && longOwn(x, z) > 0.5 && waterAt(x, z)) return "ice";
  // (god mode's grown land: its water; the beach's and the desert's sand)
  const gr = GROWN_REGIONS.length ? grownAt(x, z) : null;
  if (gr && gr.w > 0.3) {
    if (waterAt(x, z)) return "ice";
    if (grownSand(gr.g) && gr.w > 0.5) return !rough && slopeAt(x, z) > 0.85 ? "rock" : "sand";
  }
  if (!rough && slopeAt(x, z) > 0.85) return "rock";
  return treeDensity(x, z) > 0.3 ? "deep" : "snow";
}

// ── what the feet are on (docs/plan/63-the-steps.md; the page's side: footing.ts) ──
/** The Grounds' surfaces as the feet have them (a building's floor: by the building). */
export const SURFACE_FOOTING: Record<Exclude<Surface, "floor">, Footing> = {
  snow: "snow",
  deep: "deep",
  path: "packed",
  asphalt: "asphalt",
  walk: "concrete",
  ice: "ice",
  rock: "rock",
  sand: "earth",
};

/** Inside a town's building, its floor (insideOf's colours: the bar's dark boards, the
 *  diner's lino, the barn's earth, the gatehouse's stone). */
const BUILT: Partial<Record<BuildingKind, Footing>> = {
  bar: "wood",
  house: "wood",
  farmhouse: "wood",
  church: "wood",
  hotel: "carpet",
  boathouse: "hollow",
  shed: "hollow",
  barn: "earth",
  gatehouse: "rock",
  shelter: "concrete",
  silo: "concrete",
  block: "concrete",
  warehouse: "concrete",
};
export const builtFooting = (kind: BuildingKind | undefined): Footing => (kind && BUILT[kind]) ?? "tile";

/** A Grounds' thing stood on (shapes/grounds.ts): the roofs under their snow, the porches' boards,
 *  the stands' planks, metal posts and kit. A bridge's deck: by its way (the trail's footbridge
 *  timber, the road's steel) — `way`, the land's footing there. */
export function whatFooting(what: GroundWhat, way: () => Footing): Footing {
  switch (what) {
    // (their tops: the snow on them when it lies — W5 — else the roof's sheet, the building's top)
    case "roof":
    case "motors":
    case "tower":
      return UNDER.snow >= 0.35 ? "snow" : "sheet";
    case "building":
      return UNDER.snow >= 0.35 ? "snow" : "concrete";
    case "porch":
    case "kart_stand":
      return "hollow";
    case "fence":
    case "porch_rail":
    case "bench":
    case "fit":
    case "scarecrow":
    case "kart_desk":
    case "tree_pine":
    case "tree_birch":
    case "tree_bare":
      return "wood";
    case "pavement":
    case "forecourt":
    case "building_wall":
    case "kart_island":
    case "kart_tower":
    case "pk_wall":
    case "skate_concrete":
    case "bridge_pier":
      return "concrete";
    // (the skate hall's ramps: plywood under masonite)
    case "skate_wood":
      return "wood";
    case "statue":
    case "edge":
      return "rock";
    case "kart_bowl":
    case "kart_bridge":
      return "asphalt";
    case "bridge_deck": {
      const w = way();
      return w === "packed" || w === "snow" ? "hollow" : w === "blackice" ? w : "sheet";
    }
    default:
      return "sheet";
  }
}

/** A road's patches (on asphalt): slush in places; black ice on the bridges and, colder,
 *  in the shaded hollows. The same everywhere — both views paint them from this, the cars drive on
 *  them (car/world.ts), the feet step on them. */
export function patchAt(x: number, z: number, cold = 0.5): "slush" | "blackice" | null {
  const n = fbm(x / 11, z / 11, 2, 77);
  // (a bridge freezes first: patches of black ice on its deck, not the whole of it)
  if (deckAt(x, z) !== null && cold > 0.35) return fbm(x / 6, z / 6, 1, 78) > 0.35 ? "blackice" : null;
  if (cold > 0.6 && fbm(x / 23, z / 23, 2, 79) > 0.55) return "blackice";
  if (n > 0.42) return "slush";
  return null;
}

/** The weather underfoot (docs/plan/65-the-weather.md, W5): the snow lying, how wet it is, whether
 *  it's freezing — set by whoever runs the Grounds (the client from the room's weather each frame).
 *  Nothing set: today's winter, all snow. */
export interface Underfoot {
  snow: number;
  wet: number;
  freezing: boolean;
  /** the water's ice (W6): walked on over ICE_WALK (physics/build.ts) — under it, open water */
  ice: number;
}
const UNDER: Underfoot = { snow: 1, wet: 0, freezing: true, ice: 1 };
export function setUnderfoot(u: Partial<Underfoot>): void {
  Object.assign(UNDER, u);
}
export function underfoot(): Readonly<Underfoot> {
  return UNDER;
}
/** A place's own share of the snow (±0.1, a broad noise ~20 m across: as the drawn snow's drifts —
 *  it comes in and goes there a little before or after the rest). */
export const placeShift = (x: number, z: number) => fbm(x / 18, z / 18, 2, 81) * 0.1;
/** What the land itself is under the weather (W5): the open ground grass till ~0.3 of snow lies
 *  (mud soaked), snow over it; the woods' floor earth till ~0.35, deep snow over it; a trail earth
 *  (mud soaked) till ~0.4, packed snow over it; a pavement bare till nearly all of it lies. */
export function weatheredFooting(s: Exclude<Surface, "floor" | "asphalt">, x: number, z: number): Footing {
  const lie = UNDER.snow - placeShift(x, z);
  const soaked = UNDER.wet > 0.6;
  switch (s) {
    case "snow":
      return lie >= 0.3 ? "snow" : soaked ? "mud" : "grass";
    case "deep":
      return lie >= 0.35 ? "deep" : soaked ? "mud" : "earth";
    case "path":
      return lie >= 0.4 ? "packed" : soaked ? "mud" : "earth";
    case "walk":
      return lie >= 0.85 ? "snow" : "concrete";
    default:
      return SURFACE_FOOTING[s];
  }
}

/** What the feet are on out here (docs/plan/63-the-steps.md): the ground's surface under the
 *  weather (W5, `underfoot`), a town building's floor, a road's slush and black ice while the snow's
 *  about, its snow in a storm (`cold`, `cover` as the cars have them), wet in the rain. `under`: on
 *  the land itself, under any bridge. */
export function footingAt(x: number, z: number, cold = 0.5, cover = 0, under = false): Footing {
  const s = groundSurfaceAt(x, z, false, under);
  if (s === "floor") return builtFooting(builtAt(x, z)?.kind);
  if (s === "asphalt") {
    if (cover > 0.35) return "snow";
    return roadFooting(x, z, cold) ?? (UNDER.wet > 0.4 ? "wet" : "asphalt");
  }
  return weatheredFooting(s, x, z);
}
/** A road's patches under the weather: its slush and black ice only while the snow's about (black
 *  ice only freezing); none on a green day. */
export function roadFooting(x: number, z: number, cold = 0.5): "slush" | "blackice" | null {
  if (UNDER.snow < 0.15) return null;
  const p = patchAt(x, z, cold);
  return p === "blackice" && !UNDER.freezing ? "slush" : p;
}

/** Inside the company's fence. */
export function insideFence(x: number, z: number): boolean {
  return x > -400 && x < 220 && z > -360 && z < 170;
}

/** How thick the woods are at (x, z), 0..1 (0: kept clear). */
/** Room for a tree at (x, z) whatever the woods would do there: off the ways, the buildings and
 *  the water (god mode's planted ones: docs/plan/53-the-god-mode.md, phase 8). */
export function treeRoom(x: number, z: number): boolean {
  for (const bd of nearBuildings(x, z)) if (rectDist(bd, x, z) < 2) return false;
  if (homeLotAt(x, z, 2)) return false;
  if (inSkateYard(x, z, 2)) return false;
  if (((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 1.15) return false;
  for (const [f, n] of nearLines(x, z)) {
    if (f === RAVINE_F) {
      if (n.d < RAVINE.w / 2) return false;
      continue;
    }
    if (f === RIVER_F) {
      if (n.d < RIVER.w / 2 + 1) return false;
      continue;
    }
    if (n.d < WAYS[f].w / 2 + 1.5) return false;
  }
  return true;
}
export function treeDensity(x: number, z: number): number {
  // (god mode's grown land: by its biome, cleared round what's been put on it)
  const g = GROWN_REGIONS.length ? grownAt(x, z) : null;
  if (g && g.w > 0.5) {
    for (const bd of nearBuildings(x, z)) if (rectDist(bd, x, z) < 5) return 0;
    for (const [f, n] of nearLines(x, z)) if (f < WAYS.length && n.d < WAYS[f].w / 2 + 1.5) return 0;
    const h = terrainAt(x, z);
    const slope = Math.hypot(terrainAt(x + 2, z) - h, terrainAt(x, z + 2) - h) / 2;
    return waterAt(x, z) ? 0 : grownTrees(g.g, x, z, h, slope);
  }
  // (past today's box: the long road's forest, by its height and slope — docs/plan/69, L5)
  if (LONG_ROAD && longOwn(x, z) > 0.5) {
    const h = terrainAt(x, z);
    const slope = Math.hypot(terrainAt(x + 2, z) - h, terrainAt(x, z + 2) - h) / 2;
    return longForest(x, z, h, slope);
  }
  if (!inLandDrawn(x, z)) return 0;
  if (homeLotAt(x, z, 3)) return 0;
  const lawn = inLawn(x, z);
  if (lawn < 1) return 0;
  if (Math.hypot(x - CLEARING.x, z - CLEARING.z) < CLEARING.r) return 0;
  for (const bd of nearBuildings(x, z)) if (rectDist(bd, x, z) < 5) return 0;
  if (((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 1.3) return 0;
  const near = nearLines(x, z);
  for (const [f, n] of near) {
    if (f === RAVINE_F) {
      if (n.d < RAVINE.w / 2 - 1) return 0.12;
      continue;
    }
    if (f === RIVER_F) {
      if (n.d < RIVER.w / 2 + 3) return 0;
      continue;
    }
    const w = WAYS[f];
    if (n.d < w.w / 2 + (w.kind === "trail" ? 3.2 : 4.5)) return 0;
  }
  // the car dealer's forecourt, and a little round it
  if (inMotors(x, z, 2.5)) return 0;
  // the outdoor skate park, and a little round it
  if (inSkateYard(x, z, 4)) return 0;
  // the Kart Park's clearing, its car park
  if (
    KART_LAND &&
    (rectDist(KART_FENCE, x, z) < KART_CLEARING || rectDist(KART_APRON, x, z) < 6 || rectDist(KART_VERGE, x, z) === 0)
  )
    return 0;
  // the Strike Park's clearing, its apron (docs/plan/114)
  if (
    STRIKE_LAND &&
    (rectDist(STRIKE_WALL, x, z) < STRIKE_CLEARING ||
      rectDist(STRIKE_APRON, x, z) < 6 ||
      rectDist(STRIKE_VERGE, x, z) === 0)
  )
    return 0;
  // the farm: cleared (the fields, the yard)
  if (x > FARM.x0 - 3 && x < FARM.x1 + 3 && z > FARM.z0 - 3 && z < FARM.z1 + 3) return 0;
  // (plan 145) the depot's plot and its yard (its vehicles' bays, the lorry's trailer swung round in it): cleared
  // (plan 156: every depot's)
  for (const k of DEPOTS) {
    if (x > k.span.x0 - 3 && x < k.span.x1 + 3 && z > k.span.z0 - 3 && z < k.span.z1 + 1) return 0;
    // (plan 157: its way in, and a little either side — the pylon's)
    const m = depotMouth(k)?.rect;
    if (m && x > m.x0 - 4 && x < m.x1 + 4 && z > m.z0 - 4 && z < m.z1 + 4) return 0;
    // (and round its pylon, out by the way in, street or none)
    const py = depotPylon(k);
    const [px, pz] = depotPoint(k, py.x, py.z);
    if (Math.abs(x - px) < 3.5 && Math.abs(z - pz) < 3.5) return 0;
  }
  // (plan 147) the chop shop's shed and its yard: cleared
  if (x > CHOP_SHOP.yard.x0 - 2 && x < CHOP_SHOP.yard.x1 + 2 && z > CHOP_SHOP.yard.z0 - 2 && z < CHOP_SHOP.z1 + 3)
    return 0;
  // (plan 148) the builders' yard: cleared
  if (x > BUILDERS_YARD.x0 - 2 && x < BUILDERS_YARD.x1 + 1 && z > BUILDERS_YARD.z0 - 1 && z < BUILDERS_YARD.z1 + 2)
    return 0;
  // (plan 146) the police station's plot and its lot (the patrol cars' bays): cleared
  if (x > STATION.lot.x0 - 2 && x < STATION.lot.x1 + 2 && z > STATION.z0 - 3 && z < STATION.lot.z1 + 1) return 0;
  // the town: a yard tree here and there, none on the streets or the plaza
  if (x > TOWN.x0 && x < TOWN.x1 && z > TOWN.z0 && z < TOWN.z1)
    return x > PLAZA.x0 - 4 && x < PLAZA.x1 + 4 && z > PLAZA.z0 - 4 && z < PLAZA.z1 + 4 ? 0 : 0.04;
  // along the fence: a cleared strip each side
  if (Math.abs(x + 400) < 3 || Math.abs(x - 220) < 3 || Math.abs(z + 360) < 3 || Math.abs(z - 170) < 3) {
    if (x >= -403 && x <= 223 && z >= -363 && z <= 173) return 0;
  }
  const edge = smooth(1, 1.5, lawn); // thinner at the lawn's edge
  const patch = 0.5 + 0.5 * fbm(x / 60, z / 60, 2, 61); // groves and glades
  const o = beyond(x, z);
  return Math.min(0.95, (0.25 + 0.7 * patch) * edge + (o > 0 ? 0.3 : 0));
}

export type TreeKind = "pine" | "birch" | "bare";
export interface Tree {
  x: number;
  z: number;
  y: number;
  kind: TreeKind;
  s: number; // scale
  ry: number;
}
export const TREE_CELL = 3.2;
/** Which spruce a pine is (docs/plan/50-the-volume.md: the drawing's, its trunk's — one choice, the
 *  same everywhere: an integer hash of where it stands): mostly the usual three (0–2), now and then
 *  a young one (3), a tall thin one (4), an old broad one (5). */
export function pineVariant(t: { x: number; z: number; ry: number }): number {
  const h = hash2(Math.floor(t.x * 64), Math.floor(t.z * 64), 0x9135);
  return h < 0.6 ? Math.floor(t.ry * 10) % 3 : h < 0.75 ? 3 : h < 0.88 ? 4 : 5;
}
/** Each spruce's height before its scale (tp/grounds3d.ts pineGeometry's H). */
export const PINE_H = [10.5, 10.5, 10.5, 6.5, 13.5, 11];
const PLANTED: TreeKind[] = ["pine", "birch", "bare"];
/** God mode's byte for tree cell (i, j) (TREE_MASK): its grid is the chunk the cell's tenth is. */
function treeMaskAt(i: number, j: number): number {
  const ci = Math.floor(i / 10);
  const cj = Math.floor(j / 10);
  return treeMasks.get(chunkKey(ci, cj))?.[(j - cj * 10) * 10 + (i - ci * 10)] ?? TREE_MASK.generated;
}
/** The tree generated in tree cell (i, j) (TREE_CELL m a side; god mode's TREE_MASK over it), as if it was never cut,
 *  or null. */
function cellTree(i: number, j: number): Tree | null {
  // (god mode's: cleared, or planted — where and how big as the generator's own would be)
  const m = treeMasks.size ? treeMaskAt(i, j) : TREE_MASK.generated;
  if (m === TREE_MASK.none) return null;
  const r = groundsRng(Math.imul(i, 92821) ^ Math.imul(j, 68917) ^ 0x51ed);
  const x = (i + 0.15 + r() * 0.7) * TREE_CELL;
  const z = (j + 0.15 + r() * 0.7) * TREE_CELL;
  const d = m ? 1 : treeDensity(x, z);
  if (r() >= d) return null;
  // (planted: not on a way, a building, the water)
  if (m && !treeRoom(x, z)) return null;
  // birches by the water, pines in the deep woods, a few dead ones
  const nearWater =
    ((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 4 ||
    Math.abs(x - 260) < 50 ||
    (LONG_ROAD && !!creekNear(x, z, 60));
  // (up high, spruce only — docs/plan/69, L5)
  const high = LONG_ROAD && x > 3000 && terrainAt(x, z) > 260;
  const q = high ? 0.5 : r();
  const kind: TreeKind = m
    ? PLANTED[m - TREE_MASK.pine]
    : q < (nearWater ? 0.45 : 0.2)
      ? "birch"
      : q > 0.9
        ? "bare"
        : "pine";
  const s0 = 0.72 + r() * 0.62;
  const ry = r() * Math.PI * 2;
  // (its crown kept outside the buildings by it: grown smaller where its boughs would reach through a wall — a
  // church's nave had a pine's in it, plan 113 review)
  let s = s0;
  for (const bd of crownCells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [])
    s = Math.min(s, (rectDist(bd, x, z) - 0.3) / CROWN_REACH[kind]);
  // (one of the woods' that won't fit even small: not grown there; one God mode planted, as small as a tree is)
  if (!m && s < TREE_SMALLEST) return null;
  return { x, z, y: terrainAt(x, z), kind, s: Math.max(TREE_SMALLEST, Math.min(s0, s)), ry };
}
/** The cells a chunk's trees stand in (cx, cz: chunk coords, CHUNK tiles each). */
function* treeCells(cx: number, cz: number): Generator<[number, number]> {
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  for (let i = Math.ceil(x0 / TREE_CELL); i * TREE_CELL < x0 + CHUNK; i++)
    for (let j = Math.ceil(z0 / TREE_CELL); j * TREE_CELL < z0 + CHUNK; j++) yield [i, j];
}
/** The trees in a chunk (cx, cz: chunk coords, CHUNK tiles each) — (plan 148) not the ones cut (a stump there:
 *  `stumpsIn`), a sapling's small. */
export function treesIn(cx: number, cz: number): Tree[] {
  const out: Tree[] = [];
  for (const [i, j] of treeCells(cx, cz)) {
    const cut = cutTrees.size ? cutTrees.get(`${i},${j}`) : undefined;
    if (cut && cutKind(cut) === "stump") continue;
    const t = cellTree(i, j);
    if (!t) continue;
    if (cut) t.s = Math.min(t.s, saplingS(cut));
    out.push(t);
  }
  return out;
}

// ── the trees cut (plan 148 F1a, F6a) ────────────────────────────────────────
/** What's left where a tree was felled: its stump, then (F6a) a sapling growing, then the tree again (gone from here).
 *  The world-server keeps the set (features/builder.ts), saved and sent with the land; laid here on every side alike. */
export type TreeCut = "stump" | "sapling" | `${"stump" | "sapling"}:${1 | 2 | 3}`;
/** A sapling's scale (a young tree, a man's height and a bit). */
export const SAPLING_S = 0.22;
/** (plan 154) A cut's kind and its step through its stage (0–3): a stump weathering from fresh-cut to grey over its
 *  days, a sapling growing through its day. */
export const cutKind = (c: string): "stump" | "sapling" => (c.startsWith("sapling") ? "sapling" : "stump");
export const cutStep = (c: string): number => {
  const n = Number(c.split(":")[1]);
  return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
};
const CUT_RE = /^(stump|sapling)(:[1-3])?$/;
/** A sapling's scale at its step (a slip of a thing at first, a young tree by the day's end). */
const saplingS = (c: string): number => SAPLING_S * (0.4 + 0.2 * cutStep(c));
const cutTrees = new Map<string, TreeCut>();
/** How many times the cut set changed here (a chunk made elsewhere before: not taken). */
export let cutsVersion = 0;
/** A tree's cell (`"i,j"`): the key the cut set's kept by. */
export const treeCellKey = (t: { x: number; z: number }): string =>
  `${Math.floor(t.x / TREE_CELL)},${Math.floor(t.z / TREE_CELL)}`;
/** The tree standing in cell "i,j" now (null: none, or cut to a stump). */
export function treeAtCell(key: string): Tree | null {
  const [i, j] = key.split(",").map(Number);
  const cut = cutTrees.get(key);
  if (!Number.isInteger(i) || !Number.isInteger(j) || (cut && cutKind(cut) === "stump")) return null;
  const t = cellTree(i, j);
  if (t && cut) t.s = Math.min(t.s, saplingS(cut));
  return t;
}
/** The stumps in a chunk: where each felled tree stood (its kind and size as it was), and (plan 154) how weathered
 *  its cut face is (`age`: 0 fresh-cut … 3 grey under the snow). */
export function stumpsIn(cx: number, cz: number): (Tree & { age: number })[] {
  const out: (Tree & { age: number })[] = [];
  if (!cutTrees.size) return out;
  for (const [i, j] of treeCells(cx, cz)) {
    const c = cutTrees.get(`${i},${j}`);
    if (!c || cutKind(c) !== "stump") continue;
    const t = cellTree(i, j);
    if (t) out.push({ ...t, age: cutStep(c) });
  }
  return out;
}
/** The cut set as laid now. */
export function cutTreesNow(): Record<string, TreeCut> {
  return Object.fromEntries(cutTrees);
}
/** Lay the cut set (in place of the one before): the chunks whose trees changed are dropped (made again when next
 *  asked) and those listening told ("cuts"). Gives back those chunks. */
export function setCutTrees(next: Record<string, TreeCut>): [number, number][] {
  const dirty = new Map<number, [number, number]>();
  const mark = (k: string) => {
    const [i, j] = k.split(",").map(Number);
    if (!Number.isInteger(i) || !Number.isInteger(j)) return;
    const cx = Math.floor((i * TREE_CELL) / CHUNK);
    const cz = Math.floor((j * TREE_CELL) / CHUNK);
    dirty.set(chunkKey(cx, cz), [cx, cz]);
  };
  for (const [k, v] of cutTrees) if (next[k] !== v) mark(k);
  for (const [k, v] of Object.entries(next)) if (cutTrees.get(k) !== v) mark(k);
  if (!dirty.size) return [];
  cutTrees.clear();
  for (const [k, v] of Object.entries(next)) if (typeof v === "string" && CUT_RE.test(v)) cutTrees.set(k, v as TreeCut);
  const list = [...dirty.values()];
  drop(list);
  layoutVersion++;
  cutsVersion++;
  for (const f of changed) f(list, "cuts");
  return list;
}
/** How far a tree's crown reaches from its trunk at scale 1 (m): its models' widest bough as they're drawn — the life
 *  look's (tp/land-block.ts: a pine 1.45×, a bare tree 1.7×, each a tenth wider or narrower and leant), measured over
 *  the town's trees 2026-11-21 (6.28, 7.62, 9.36), a little over; the old look's are smaller. */
/** The smallest a tree's grown (by a building: its crown kept off the wall — plan 113 review). */
export const TREE_SMALLEST = 0.45;
export const CROWN_REACH: Record<TreeKind, number> = { pine: 6.4, birch: 7.8, bare: 9.6 };

// ── lamps ────────────────────────────────────────────────────────────────────
export const LAMPS: Lamp[] = [];
// (the generated ways with their own lamps, below)
const LAMPED = new Set(["driveway", "main", "church-st"]);
function layLamps() {
  LAMPS.length = 0;
  const along = (w: Way | undefined, every: number, both: boolean, kind: Lamp["kind"], from = 0) => {
    if (!w || w.lamps === false) return;
    let side = 1;
    // (on another way's carriageway — a side street's mouth: Main's at Church Street's kerb —: not there)
    const onOther = (x: number, z: number) =>
      [...nearLines(x, z)].some(([f, n]) => {
        const u = WAYS[f];
        return !!u && u !== w && u.kind !== "trail" && u.kind !== "walk" && n.d < u.w / 2 + 0.8;
      });
    for (let i = from; i < w.line.length - 2; i += every) {
      for (const s of both ? [1, -1] : [side]) {
        const key = `lamp:${w.key}:${i}${both ? (s > 0 ? "l" : "r") : ""}`;
        // (its own key, a sample or a few along where it's clear)
        for (const j of [i, i - 1, i + 1, i - 2, i + 2, i - 3, i + 3]) {
          if (j < 0 || j > w.line.length - 2) continue;
          const [x, z] = w.line[j];
          const [x2, z2] = w.line[j + 1];
          const len = Math.hypot(x2 - x, z2 - z) || 1;
          const tx = (x2 - x) / len;
          const tz = (z2 - z) / len;
          // (the post on the verge; its arm reaches back over the road)
          const nx = -tz * s;
          const nz = tx * s;
          const off = w.w / 2 + (kind === "town" ? 1.6 : 1.4);
          const at = { x: x + nx * off, z: z + nz * off };
          if (onOther(at.x, at.z)) continue;
          LAMPS.push({ key, ...at, ry: Math.atan2(nz, -nx), kind });
          break;
        }
      }
      side = -side;
    }
  };
  const byKey = (k: string) => WAYS.find((w) => w.key === k);
  along(byKey("driveway"), 30, false, "cobra", 70);
  along(byKey("main"), 22, true, "town", 6);
  along(byKey("church-st"), 22, true, "town", 12);
  // (god mode's ways with lamps: a street's both sides every 22, a road's one side every 30)
  for (const w of WAYS)
    if (w.lamps && !LAMPED.has(w.key)) {
      const st = w.kind === "street";
      along(w, st ? 22 : 30, st, st ? "town" : "cobra", 4);
    }
  // (none in the gas station's way in, x 306–328: to its corner)
  for (const l of LAMPS) if (l.kind === "town" && l.x > 305 && l.x < 329 && l.z > -399 && l.z < -394) l.x = 329.5;
  LAMPS.push({ key: "lamp:clearing", x: BENCH.x + 2.2, z: BENCH.z - 1.4, ry: Math.PI, kind: "lone" });
  LAMPS.push({ key: "lamp:gate", x: -36, z: -370, ry: Math.PI, kind: "cobra" }); // the gate's
  LAMPS.push({ key: "lamp:boathouse", x: -255, z: -97.4, ry: 0, kind: "porch" }); // the boathouse's
  LAMPS.push({ key: "lamp:shelter", x: -13, z: -412, ry: 0, kind: "porch" }); // the bus shelter's
  // the long road's lit places: the rest stop, the pull-out, the lookout (its road dark between)
  if (LONG_ROAD) {
    for (const [n, p] of PADS.entries()) {
      const [px, pz] = padAt(p);
      const lamps =
        n === 1
          ? [[0, 0]]
          : [
              [-p.r * 0.5, -p.r * 0.4],
              [p.r * 0.45, p.r * 0.35],
            ];
      for (const [k, [dx, dz]] of lamps.entries())
        LAMPS.push({ key: `lamp:${p.name.replace(" ", "-")}-${k}`, x: px + dx, z: pz + dz, ry: 0, kind: "lone" });
    }
  }
  // the Kart Park's floodlights (docs/plan/46-the-karts.md): their light and pools as any lamp's
  if (KART_LAND)
    for (const [i, f] of kartFloods().entries())
      LAMPS.push({ key: `lamp:kart-flood:${i}`, x: f.x, z: f.z, ry: f.ry, kind: "flood" });
  // and its others: the road in's corner, the turning circle, the car park's row ends and footway,
  // the paddock's
  if (KART_LAND) {
    const C = KART_CARPARK;
    const g = KART_GATE.x;
    const z1 = KART_FENCE.z1;
    for (const [name, x, z, ry] of [
      ["corner", g + 5.8, -410.4, -2.36],
      ["turn", KART_TURN.x + KART_TURN.r + 2, KART_TURN.z, Math.PI],
      ["row-n", C.x0 + 1.5, (C.z0 + C.aisle[0]) / 2, 0],
      ["row-s", C.x0 + 1.5, (C.aisle[1] + C.z1) / 2, 0],
      ["footway", (C.x0 + C.x1) / 2, C.walk[0] + 0.4, -Math.PI / 2],
      ["car-park", (C.x0 + C.x1) / 2, C.z1 + 1.2, Math.PI / 2],
    ] as const)
      LAMPS.push({ key: `lamp:kart:${name}`, x, z, ry, kind: "cobra" });
    // the paddock's: down its east edge by the fence, out of the walk from the gate (the user's call)
    for (const dz of [52, 38, 24, 10])
      LAMPS.push({ key: `lamp:kart-paddock:${dz}`, x: g + 12.5, z: z1 - dz, ry: 0, kind: "lone" });
  }
}
layLamps();

/** The town's street furniture (docs/plan/33-the-look.md, phase 4): hydrants, bins, newspaper
 *  boxes along Main Street's kerbs, wooden poles carrying the wires down its north side, benches
 *  and bins round the statue, a stop sign and the street names where Church Street meets Main,
 *  the post office's box. Solid (a tile each, a bench two); `ry` turns its front (+z) to face. */
export interface StreetThing {
  /** which one, for ever (docs/plan/53-the-god-mode.md): its place, not its order */
  key: string;
  kind:
    | "hydrant"
    | "bin"
    | "newsbox"
    | "pole"
    | "bench"
    | "stop"
    | "streetsign"
    | "postbox"
    // (plan 143) a bus shelter: a bench under a roof, glass behind, its bus plate on a post; its front (+z) to the road
    | "shelter"
    // (plan 144) a cash machine against a wall: its screen and keys on its front (+z), the Bank app moves money by it
    | "atm"
    // (plan 150 F4a) the bank's counter: a teller's window, a kiosk against the Town hall's front; its counter (+z) to
    // the street, the teller (features/job-folk.ts) behind it — moves money as an ATM does
    | "teller"
    // god mode's own (docs/plan/53-the-god-mode.md, phase 8)
    | "boulder"
    | "planter"
    | "sign"
    | "fence"
    // a wall drawn along a line out of doors (plan 72 phase 11.10: the build tool's walls, in god mode)
    | "gwall"
    // parkour pieces: grind rails, free-standing walls, swing poles (Flowmotion's)
    | "pk_rail"
    | "pk_rail_long"
    | "pk_wall"
    | "pk_wall_tall"
    | "pk_pole"
    | "pk_pole_tall";
  x: number;
  z: number;
  ry: number;
  /** how big (a boulder, a planter) */
  s?: number;
  /** what a sign says */
  text?: string;
  /** a fence's line */
  pts?: P[];
  /** an outdoor wall's height over the land (m; GWALL_HEIGHT.base when not given) */
  h?: number;
}
/** An outdoor wall's heights (plan 72 phase 11: god-mode walls with heights): low as a garden's
 *  edge to as high as a storey and more. */
export const GWALL_HEIGHT = { min: 0.6, base: 2.4, max: 6 };
export const STREET: StreetThing[] = [];
/** How far a long thing reaches either side of where it stands, along its own x (a grind rail, a
 *  parkour wall): picked anywhere along it, what it reaches checked, redrawn round all of it. */
export const THING_SPAN: Partial<Record<StreetThing["kind"], number>> = {
  pk_rail: 2,
  pk_rail_long: 4,
  pk_wall: 2,
  pk_wall_tall: 2,
};
/** A long thing's ends (a rail's, a wall's: along its x turned `ry`, as three.js turns), or null. */
export function thingEnds(t: { kind: string; x: number; z: number; ry: number }): [P, P] | null {
  const L = THING_SPAN[t.kind as StreetThing["kind"]];
  if (!L) return null;
  const dx = Math.cos(t.ry) * L;
  const dz = -Math.sin(t.ry) * L;
  return [
    [t.x - dx, t.z - dz],
    [t.x + dx, t.z + dz],
  ];
}
/** (plan 143) The shelter by a bus stop (a stop: on its lane, `a` its way; its right (−sin a, cos a), the kerb's):
 *  one already standing on its right within 10 m — God mode's own put there by hand, or the one laid for another line's
 *  stop —, else where one is laid (`busShelterSpot`); null: no room for one near it. Its front (+z) to the road. Riders
 *  wait inside it (features/npc-life.ts). */
export function busShelterAt(st: { x: number; z: number; a: number }): { x: number; z: number; ry: number } | null {
  return shelterBy(st) ?? busShelterSpot(st);
}
/** (plan 143) A shelter standing by a stop: on its right (half a metre past its line at least), the nearest within 10 m. */
function shelterBy(st: { x: number; z: number; a: number }): { x: number; z: number; ry: number } | null {
  const rx = -Math.sin(st.a);
  const rz = Math.cos(st.a);
  let best: StreetThing | null = null;
  let bd = 10;
  for (const t of STREET) {
    if (t.kind !== "shelter") continue;
    const dx = t.x - st.x;
    const dz = t.z - st.z;
    const d = Math.hypot(dx, dz);
    if (d < bd && dx * rx + dz * rz > 0.5) {
      best = t;
      bd = d;
    }
  }
  return best && { x: best.x, z: best.z, ry: best.ry };
}
/** (plan 143) A shelter's footprint in its own terms (shapes/grounds.ts' solids: its roof x ±1.7, z ±0.8; the plate's
 *  post at x 1.95). */
/** (plan 143) A shelter's roof's top (an awning above it is no matter). */
const SHELTER_TOP = 2.55;
const SHELTER_FOOT = { x0: -1.75, x1: 2.05, z0: -0.85, z1: 0.85 };
/** (plan 143) Where a stop's shelter is laid: past the kerb on its right, `SHELTER_IN` in, its front to the road — slid
 *  along the way up to 10 m to where it's clear (off every way's carriageway and a side street's mouth, a building's
 *  porch and steps, a home's lot, the lamps, the street things, the water; not on a bridge); null: nowhere near. */
export function busShelterSpot(st: { x: number; z: number; a: number }): { x: number; z: number; ry: number } | null {
  const fx = Math.cos(st.a);
  const fz = Math.sin(st.a);
  const rx = -fz;
  const rz = fx;
  for (const d of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8, 10, -10]) {
    const on = wayAt(st.x + fx * d, st.z + fz * d, 3);
    if (!on || on.w.bridged[on.i]) continue;
    const { w, i } = on;
    const [ax, az] = w.line[Math.max(0, i - 1)];
    const [bx, bz] = w.line[Math.min(w.line.length - 1, i + 1)];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    // (the way it's by, not one crossing it there)
    if (Math.abs(((bx - ax) * fx + (bz - az) * fz) / l) < 0.7) continue;
    let nx = -(bz - az) / l;
    let nz = (bx - ax) / l;
    if (nx * rx + nz * rz < 0) {
      nx = -nx;
      nz = -nz;
    }
    // (on a pavement: its own inset, then nearer the kerb as the shops' fronts allow — on Main's south side they stand 2 m
    // from it —, its front 0.15 off it at the nearest)
    const insets = wayPave(w, i) > 0 ? [SHELTER_IN, 1.35, 1.0] : [SHELTER_IN];
    for (const inset of insets) {
      const off = wayHalf(w, i) + inset;
      const at = { x: w.line[i][0] + nx * off, z: w.line[i][1] + nz * off, ry: Math.atan2(-nx, -nz) };
      if (shelterRoom(at, w)) return at;
    }
  }
  return null;
}
function shelterRoom(at: { x: number; z: number; ry: number }, by: Way): boolean {
  const c = Math.cos(at.ry);
  const s = Math.sin(at.ry);
  const F = SHELTER_FOOT;
  // (something standing in it, `pad` round)
  const inIt = (x: number, z: number, pad: number) => {
    const dx = x - at.x;
    const dz = z - at.z;
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    return lx > F.x0 - pad && lx < F.x1 + pad && lz > F.z0 - pad && lz < F.z1 + pad;
  };
  for (const lx of [F.x0, 0, F.x1])
    for (const lz of [F.z0, 0, F.z1]) {
      const x = at.x + lx * c + lz * s;
      const z = at.z - lx * s + lz * c;
      for (const [f, n] of nearLines(x, z)) {
        if (f === RAVINE_F) {
          if (n.d < RAVINE.w / 2) return false;
          continue;
        }
        if (f === RIVER_F) {
          if (n.d < RIVER.w / 2 + 1) return false;
          continue;
        }
        const u = WAYS[f];
        if (u && n.d < u.w / 2 + (u === by ? 0.1 : 0.6)) return false;
      }
      for (const bd of nearBuildings(x, z)) if (rectDist(bd, x, z) < (layoutOf(bd) ? 0.1 : 2.2)) return false;
      if (homeLotAt(x, z, 0.3)) return false;
      if (inSkateYard(x, z, 0.5)) return false;
      if (((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 1.1) return false;
    }
  // (a building's porch, steps, stoop, columns, an awning down below its roof — its kit's solids —; its door and
  // the 2.5 m before it; one with no kit: 2.2 m off it all round, above)
  const R = Math.hypot(F.x1 - F.x0, F.z1 - F.z0) / 2 + 3;
  const rectIn = (x0: number, z0: number, x1: number, z1: number, pad: number) => {
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++) if (inIt(x0 + ((x1 - x0) * i) / 4, z0 + ((z1 - z0) * j) / 4, pad)) return true;
    return false;
  };
  for (const bd of nearBuildings(at.x, at.z)) {
    if (rectDist(bd, at.x, at.z) > R) continue;
    const L = layoutOf(bd);
    if (!L) continue;
    for (const so of L.solids) {
      if ("box" in so) {
        if (so.what !== "mass" && so.box[4] < SHELTER_TOP && rectIn(so.box[0], so.box[1], so.box[2], so.box[3], 0.15))
          return false;
      } else if ("cyl" in so) {
        if (so.cyl[3] < SHELTER_TOP && inIt(so.cyl[0], so.cyl[1], so.cyl[2] + 0.3)) return false;
      } else if ("steps" in so && rectIn(so.steps.x0, so.steps.z0, so.steps.x1, so.steps.z1, 0.3)) return false;
    }
    const d = L.door;
    for (const o of [0.3, 1.3, 2.3])
      if (inIt(d.x + d.ox * o, d.z + d.oz * o, Math.max(0.6, d.w / 2 + 0.3))) return false;
  }
  for (const m of LAMPS) if (inIt(m.x, m.z, 0.35)) return false;
  for (const t of STREET) if (inIt(t.x, t.z, t.kind === "shelter" ? 2 : 0.45)) return false;
  for (const p of SNOW_POLES) if (inIt(p.x, p.z, 0.2)) return false;
  return true;
}
/** (plan 143) Where riders wait at a stop with no shelter: on the pavement by it, a metre past the kerb on its right. */
export function busKerbAt(st: { x: number; z: number; a: number }): { x: number; z: number } {
  const w = wayAt(st.x, st.z, 3);
  const kerb = Math.max(1.6, (w?.w.w ?? 8) / 2 - Math.max(0, w?.d ?? 0));
  return { x: st.x - Math.sin(st.a) * (kerb + 1), z: st.z + Math.cos(st.a) * (kerb + 1) };
}
/** (plan 143) The bus lines God mode placed (a bus driver's stops — the shelters laid by them, the client's street drawn
 *  again when they change): each driver's key and their stops, the ones that are places. */
export function busLinesOf(e: GroundsEdits): { key: string; stops: { x: number; z: number; a: number }[] }[] {
  const npcs = e.npcs;
  if (!npcs?.add?.length) return [];
  const gone = new Set(npcs.remove ?? []);
  const out: { key: string; stops: { x: number; z: number; a: number }[] }[] = [];
  for (const d0 of npcs.add) {
    const d = { ...d0, ...(npcs.change?.[d0.key] ?? {}) } as {
      key: string;
      type?: string;
      stops?: { x: number; z: number; a: number }[];
    };
    if (gone.has(d.key) || d.type !== "bus" || !Array.isArray(d.stops)) continue;
    const stops = d.stops.filter((st) => Number.isFinite(st?.x) && Number.isFinite(st?.z) && Number.isFinite(st?.a));
    out.push({ key: d.key, stops });
  }
  return out;
}
/** (plan 143) A bus shelter's middle this far in from the kerb (it's 1.6 deep: its front 0.8 m in). */
export const SHELTER_IN = 1.6;

function layStreet() {
  STREET.length = 0;
  const MZ = -405;
  const doors = BUILDINGS.filter((b) => b.sign || b.vacant).map((b) => ({
    x: (b.x0 + b.x1) / 2,
    side: b.face === "n" ? 1 : -1,
  }));
  const lampNear = (x: number, z: number, d: number) => LAMPS.some((l) => Math.hypot(l.x - x, l.z - z) < d);
  const clear = (x: number, side: number) =>
    !doors.some((d) => d.side === side && Math.abs(d.x - x) < 3) &&
    !(side > 0 && (x < 332 || (x > PLAZA.x0 - 2 && x < PLAZA.x1 + 2))) &&
    !(side < 0 && Math.abs(x - 420) < 8);
  // along both kerbs: a hydrant, a bin, a newspaper box, a bin…
  const seq: StreetThing["kind"][] = ["hydrant", "bin", "newsbox", "bin"];
  let k = 0;
  for (const side of [1, -1])
    for (let x = 322; x < 516; x += 9) {
      const z = MZ + side * 7.7;
      if (!clear(x, side) || lampNear(x, z, 2.5)) continue;
      STREET.push({
        key: `street:main-${side > 0 ? "s" : "n"}:${x}`,
        kind: seq[k++ % seq.length],
        x,
        z,
        ry: side > 0 ? Math.PI : 0,
      });
    }
  // the poles down the north side, every 26 tiles or so
  for (let x = 306; x < 520; x += 26) {
    let px = x;
    while (!clear(px, -1) || lampNear(px, MZ - 8, 3.5)) px += 2;
    if (px < 524) STREET.push({ key: `street:pole:${x}`, kind: "pole", x: px, z: MZ - 8, ry: 0 });
  }
  // round the statue: two benches facing it, a bin by each
  for (const bx of [STATUE.x - 7, STATUE.x + 5]) {
    const at = bx < STATUE.x ? "w" : "e";
    STREET.push({ key: `street:statue-bench:${at}`, kind: "bench", x: bx, z: STATUE.z - 7, ry: 0 });
    STREET.push({
      key: `street:statue-bin:${at}`,
      kind: "bin",
      x: bx + (at === "w" ? -1.2 : 3.2),
      z: STATUE.z - 6.6,
      ry: 0,
    });
  }
  // where Church Street meets Main: its stop sign, the street names
  STREET.push({ key: "street:stop", kind: "stop", x: 424.8, z: -415.6, ry: 0 });
  STREET.push({ key: "street:streetsign", kind: "streetsign", x: 415.2, z: -415.6, ry: 0 });
  STREET.push({ key: "street:postbox", kind: "postbox", x: 349.6, z: MZ - 7.7, ry: 0 });
  // (plan 144) the cash machines: against the Market's front, the Hotel's and the clinic's, facing the street
  STREET.push({ key: "street:atm:market", kind: "atm", x: 371.6, z: -396.3, ry: Math.PI });
  STREET.push({ key: "street:atm:hotel", kind: "atm", x: 449.6, z: -413.7, ry: 0 });
  STREET.push({ key: "street:atm:clinic", kind: "atm", x: 481.2, z: -413.7, ry: 0 });
  // (plan 150 F4a) the bank's counter: a teller's window against the Town hall's front, east of its door
  STREET.push({ key: "street:teller:hall", kind: "teller", x: 396.8, z: -413.3, ry: 0 });
  // the long road's: benches and bins at the rest stop, the pull-out, the lookout (docs/plan/69, L7)
  if (LONG_ROAD)
    for (const [n, p] of PADS.entries()) {
      const [px, pz] = padAt(p);
      const benches =
        n === 0
          ? [
              [-8, -4],
              [0, -10],
              [7, -2],
            ]
          : n === 1
            ? [[2, 0]]
            : [
                [-6, 6],
                [4, 8],
              ];
      for (const [k, [dx, dz]] of benches.entries())
        STREET.push({ key: `street:long:${n}:bench:${k}`, kind: "bench", x: px + dx, z: pz + dz, ry: 0 });
      if (n !== 1) STREET.push({ key: `street:long:${n}:bin`, kind: "bin", x: px + 3, z: pz - 6, ry: 0 });
    }
}
layStreet();
/** The tiles street furniture stands on (a rail's, a wall's: every one along it). */
/** The road closed's tiles: its three barricades across the road and the drift past them
 *  (the shapes' solids there: 1.3 high, the drift's first step 0.55 — nobody walks onto them). */
function roadClosedTiles(): [number, number][] {
  const { x: X, z: Z } = ROAD_CLOSED;
  const out: [number, number][] = [];
  const rect = (x0: number, z0: number, x1: number, z1: number) => {
    for (let z = Math.floor(z0); z < Math.ceil(z1); z++)
      for (let x = Math.floor(x0); x < Math.ceil(x1); x++) out.push([x, z]);
  };
  for (const zc of [Z - 4.6, Z, Z + 4.6]) rect(X - 0.35, zc - 2.2, X + 0.35, zc + 2.2);
  rect(X + 5 - 3.6, Z - 6.3, X + 5 + 3.6, Z + 6.3);
  return out;
}
function streetTiles(): [number, number][] {
  return STREET.flatMap((t): [number, number][] => {
    if (t.kind === "bench")
      return [
        [Math.floor(t.x), Math.floor(t.z)],
        [Math.floor(t.x) + 1, Math.floor(t.z)],
      ];
    const ends = thingEnds(t);
    if (!ends) return [[Math.floor(t.x), Math.floor(t.z)]];
    const [[ax, az], [bx, bz]] = ends;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2);
    return Array.from({ length: n + 1 }, (_, i): [number, number] => [
      Math.floor(ax + ((bx - ax) * i) / n),
      Math.floor(az + ((bz - az) * i) / n),
    ]);
  });
}

/** Snow poles along the driveway and the county road (docs/plan/33-the-look.md): an orange
 *  stake with a reflector each side every 25 tiles or so, out in the plough's bank — where the
 *  road's edge is when it's all white. Only to look at (thin; not in the walking). */
export const SNOW_POLES: { key: string; x: number; z: number; ry: number }[] = [];
function laySnowPoles() {
  SNOW_POLES.length = 0;
  for (const key of ["driveway", "road", ...(KART_LAND ? ["kart-road"] : [])]) {
    const w = WAYS.find((u) => u.key === key);
    if (!w) continue;
    const L = w.line;
    for (let i = 8; i < L.length - 8; i += 25)
      for (const s of [1, -1]) {
        const [px, pz] = L[i - 1];
        const [qx, qz] = L[i + 1];
        const l = Math.hypot(qx - px, qz - pz) || 1;
        const nx = (-(qz - pz) / l) * s;
        const nz = ((qx - px) / l) * s;
        const x = L[i][0] + nx * (w.w / 2 + 1.5);
        const z = L[i][1] + nz * (w.w / 2 + 1.5);
        // (not on a bridge, across another way, in the lot or by a lamp)
        if (w.bridged[i] || w.bridged[i - 3] || w.bridged[i + 3]) continue;
        const crossing = [...nearLines(x, z)].some(([f, n]) => {
          const u = WAYS[f];
          return !!u && u !== w && u.kind !== "trail" && n.d < u.w / 2 + 2;
        });
        if (crossing) continue;
        if (x > LOT.x0 - 3 && x < LOT.x1 + 3 && z > LOT.z0 - 3 && z < LOT.z1 + 3) continue;
        if (LAMPS.some((m) => Math.hypot(m.x - x, m.z - z) < 3)) continue;
        SNOW_POLES.push({ key: `snowpole:${key}:${i}${s > 0 ? "l" : "r"}`, x, z, ry: Math.atan2(nx, nz) });
      }
  }
}
laySnowPoles();

/** God mode's things: the generated ones moved or taken away, new ones put down. */
function layThings() {
  const e = keep<ThingDef>(EDITS.things);
  const place = (c: Partial<ThingDef> | undefined) =>
    c
      ? {
          ...(c.x !== undefined && { x: c.x }),
          ...(c.z !== undefined && { z: c.z }),
          ...(c.ry !== undefined && { ry: c.ry }),
          ...(c.s !== undefined && { s: c.s }),
          ...(c.text !== undefined && { text: c.text }),
          ...(c.pts !== undefined && { pts: c.pts }),
          ...(c.h !== undefined && { h: c.h }),
        }
      : null;
  const edit = <T extends { key: string; x: number; z: number; ry: number }>(list: T[]) => {
    const kept = list.filter((t) => !e.gone.has(t.key));
    list.length = 0;
    for (const t of kept) {
      const c = place(e.change[t.key]);
      list.push(c ? { ...t, ...c } : t);
    }
  };
  edit(LAMPS);
  edit(STREET);
  edit(SNOW_POLES);
  for (const d of e.add) {
    if (e.gone.has(d.key)) continue;
    const t = { ...d, ...e.change[d.key] };
    if (t.kind.startsWith("lamp-"))
      LAMPS.push({ key: t.key, x: t.x, z: t.z, ry: t.ry, kind: t.kind.slice(5) as Lamp["kind"] });
    else if (t.kind === "snowpole") SNOW_POLES.push({ key: t.key, x: t.x, z: t.z, ry: t.ry });
    else
      STREET.push({
        key: t.key,
        kind: t.kind as StreetThing["kind"],
        x: t.x,
        z: t.z,
        ry: t.ry,
        ...(t.s !== undefined && { s: t.s }),
        ...(t.text !== undefined && { text: t.text }),
        ...(t.pts !== undefined && { pts: t.pts }),
        ...(t.h !== undefined && { h: t.h }),
      });
  }
  // (plan 143) the bus lines God mode placed: a shelter by each stop that has none on its side (one put there by hand
  // in God mode, another line's) — laid last, clear of all the rest (the things put down above too); moved or taken
  // away in God mode as any street thing is
  for (const d of busLinesOf(EDITS))
    d.stops.forEach((st, i) => {
      const key = `street:bus:${d.key}:${i}`;
      if (e.gone.has(key) || shelterBy(st)) return;
      const at = busShelterSpot(st);
      if (!at) return;
      const c = place(e.change[key]);
      STREET.push({ key, kind: "shelter", ...at, ...(c ?? {}) });
    });
}
layThings();

/** Where the barrier closes the road at the edge of the world (east, past the town). */
export const ROAD_CLOSED = { x: 528, z: -405 };

// ── the Grounds underfoot: chunks of heights and walkable tiles ─────────────
// What the ground floor's grid reads beyond its stored tiles (shared grid.ts
// Outdoors): the height where you stand (a bridge's deck over the river), and
// which tiles you can walk on. Made a chunk at a time when first asked, kept — up to a number of
// them (docs/plan/69, L2: the land is long; the least lately used go, made again from nothing if
// they're asked for: the same chunk).
const LAT = 2; // height samples a tile
const LN = CHUNK * LAT + 1;
export interface GroundsChunk {
  cx: number;
  cz: number;
  /** heights, (CHUNK·LAT + 1)², row by row (z), a sample every 1/LAT tile */
  h: Float32Array;
  /** walkable tiles, CHUNK², row by row */
  walk: Uint8Array;
  trees: Tree[];
  /** when it was last asked for (the cache's: the least lately used go first) */
  used?: number;
}
const chunks = new Map<number, GroundsChunk>();
const chunkKey = packCell;
// (~33 KB a chunk — ~14 KB of JS, its heights' 17 KB: 4,000 is ~130 MB, of the land's 21,026 since the long road;
// people roaming fill it, then the least lately used go: docs/plan/89-the-weight.md phase 8)
let chunkCap = 4000;
let useTick = 0;
/** How many chunks are kept at most (the least lately used go past it). The browser keeps fewer. */
export function setChunkCap(n: number): void {
  chunkCap = Math.max(64, n);
  trimChunks();
}
/** How many chunks are kept now. */
export function chunkCount(): number {
  return chunks.size;
}
// past the cap: down to nine tenths of it, the least lately used first, their surfaces with them
function trimChunks() {
  if (chunks.size <= chunkCap) return;
  const by = [...chunks.entries()].sort((a, b) => (a[1].used ?? 0) - (b[1].used ?? 0));
  const n = chunks.size - Math.floor(chunkCap * 0.9);
  for (let i = 0; i < n; i++) {
    chunks.delete(by[i][0]);
    surfaces.delete(by[i][0]);
  }
}

// The client's (docs/plan/122): a chunk god mode's edit dropped is handed out as it was when next asked, and made again
// after the frames, a few rows of its heights at a time. Made in the frame that first asked (the feet's, the lift onto
// the land) it was ~6 ms on top of the edit's other costs there: a frame missed at every publish. What's drawn of the
// land there is the old one still meanwhile (its blocks are made again in the land's workers).
let remakeAfter: ((step: () => boolean) => void) | null = null;
const stale = new Map<number, GroundsChunk>();
const remakeQ = new Set<number>();
/** (the client's) Chunks an edit drops handed out as they were till each is made again: `after` runs the step it's
 *  given (a few rows of a chunk's heights each) after the frames, till it says it's done; null: made again when next
 *  asked, as the server's are. */
export function remakeDroppedAfter(after: ((step: () => boolean) => void) | null) {
  remakeAfter = after;
  if (!after) {
    stale.clear();
    remakeQ.clear();
  }
}
let remaking: { k: number; v: number; steps: Generator<void, GroundsChunk> } | null = null;
function remakeNext() {
  remakeAfter?.(() => {
    if (!remaking) {
      const k = remakeQ.values().next().value;
      if (k === undefined) return true;
      const was = stale.get(k);
      if (!was || chunks.has(k)) {
        remakeQ.delete(k);
        stale.delete(k);
        return remakeQ.size === 0;
      }
      remaking = { k, v: editsVersion, steps: chunkSteps(was.cx, was.cz) };
    }
    const r = remaking.steps.next();
    if (!r.done) return false;
    const { k, v } = remaking;
    remaking = null;
    // (made for edits laid since: made again)
    if (v !== editsVersion) return false;
    remakeQ.delete(k);
    stale.delete(k);
    if (!chunks.has(k)) {
      r.value.used = ++useTick;
      chunks.set(k, r.value);
      if (chunks.size > chunkCap) trimChunks();
    }
    // (its tiles' surfaces, read off it meanwhile: asked afresh)
    surfaces.delete(k);
    return remakeQ.size === 0;
  });
}
/** The chunk (cx, cz) (CHUNK tiles a side, building coords / CHUNK). */
export function groundsChunk(cx: number, cz: number): GroundsChunk {
  const k = chunkKey(cx, cz);
  const hit = chunks.get(k);
  if (hit) {
    hit.used = ++useTick;
    return hit;
  }
  // (one an edit dropped, while it's made again after a frame: as it was — `remakeAfter`)
  const was = remakeAfter ? stale.get(k) : undefined;
  if (was) {
    if (!remakeQ.has(k)) {
      remakeQ.add(k);
      if (remakeQ.size === 1) remakeNext();
    }
    return was;
  }
  const c = makeChunk(cx, cz);
  c.used = ++useTick;
  chunks.set(k, c);
  if (chunks.size > chunkCap) trimChunks();
  return c;
}
/** Whether the land at (x, z) is made already (its chunk): reading it then costs nothing — the
 *  fog's banks wait for it rather than make it (a chunk by the river is 30–50 ms: fog-banks.ts). */
export function landReady(x: number, z: number): boolean {
  const k = chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
  // (one an edit dropped, being made again: handed out as it was meanwhile, for nothing)
  return chunks.has(k) || (!!remakeAfter && stale.has(k));
}
/** The Kart Park's layout to race (docs/plan/47-the-track-changer.md): what's asphalt there
 *  follows it, and the bridge (there for a layout over it: its deck walked, its guard strips not),
 *  so the park's chunks are dropped, to be made again. True if it changed. */
export function setParkLayout(key: string, reverse: boolean): boolean {
  if (!setKartLayout(key, reverse)) return false;
  layoutVersion++;
  const cs = chunksOver(KART_FENCE, 4);
  drop(cs);
  for (const f of changed) f(cs, "park");
  return true;
}
// ── what lines the long road (docs/plan/69, L3): guard rails over a drop (the land 3 m under it 14 m
// from its middle; not on a bridge — the bridge has its own), reflector posts every 50 m, snow poles every
// 25 m past the treeline's foot, km markers, its signs. Worked out a chunk at a time, as asked ──
export interface LongDress {
  kind: "rail" | "post" | "pole" | "km" | "sign";
  /** where it stands (a rail: its start; `bx`, `bz` its end) and its foot's height (a rail's: the road's) */
  x: number;
  z: number;
  y: number;
  bx?: number;
  bz?: number;
  by?: number;
  /** which way it faces (a sign, a marker: the oncoming driver), radians about y (three's) */
  ry: number;
  side: 1 | -1;
  /** a sign's or marker's words, its colours */
  text?: string[];
  bg?: string;
  fg?: string;
}
const DRESS_HALF = 4.5;
// the spine's samples by chunk
let spineBy: Map<number, number[]> | null = null;
// (by chunk, as the edits laid made it — its heights the land's — a few thousand kept)
const dressBy = new Map<number, LongDress[]>();
let dressV = -1;
function spineFrame(i: number) {
  const a = SPINE[Math.max(0, i - 2)];
  const b = SPINE[Math.min(SPINE.length - 1, i + 2)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const tx = (b[0] - a[0]) / l;
  const tz = (b[1] - a[1]) / l;
  // (its left looking along it)
  return { tx, tz, lx: tz, lz: -tx };
}
/** The long road's dressing in chunk (cx, cz) (what stands in it). */
export function longDressIn(cx: number, cz: number): LongDress[] {
  if (!LONG_ROAD) return [];
  const k = chunkKey(cx, cz);
  if (dressV !== editsVersion || dressBy.size > 4000) {
    dressBy.clear();
    dressV = editsVersion;
  }
  const hit = dressBy.get(k);
  if (hit) return hit;
  if (!spineBy) {
    spineBy = new Map();
    for (let i = 0; i < SPINE.length; i++) {
      const q = chunkKey(Math.floor(SPINE[i][0] / CHUNK), Math.floor(SPINE[i][1] / CHUNK));
      const l = spineBy.get(q) ?? [];
      spineBy.set(q, l);
      l.push(i);
    }
  }
  const out: LongDress[] = [];
  const w = WAYS.find((u) => u.key === "long-road");
  const S0 = (i: number) => longS(i);
  const at = (i: number, side: 1 | -1, o: number) => {
    const f = spineFrame(i);
    return [SPINE[i][0] + f.lx * side * o, SPINE[i][1] + f.lz * side * o] as const;
  };
  for (const i of spineBy.get(k) ?? []) {
    const f = spineFrame(i);
    const bridged = !!w?.bridged[i];
    const s0 = S0(i);
    const s1 = S0(Math.min(SPINE.length - 1, i + 1));
    for (const side of [1, -1] as const) {
      // a rail: a 2 m piece where the land falls away
      if (!bridged && i % 2 === 0 && i + 2 < SPINE.length) {
        // (the land 14 m out 3 m under the road: an embankment, a drop, the gorge's rim)
        const [px, pz] = at(i, side, DRESS_HALF + 9.5);
        if (ALT[i] - terrainAt(px, pz) > 3) {
          const [ax, az] = at(i, side, DRESS_HALF + 1.3);
          const [bx, bz] = at(i + 2, side, DRESS_HALF + 1.3);
          out.push({ kind: "rail", x: ax, z: az, y: ALT[i], bx, bz, by: ALT[i + 2], ry: Math.atan2(f.tx, f.tz), side });
        }
      }
      // a reflector post every 50 m, a snow pole every 25 m from the treeline's foot
      if (!bridged && Math.floor(s1 / 50) > Math.floor(s0 / 50)) {
        const [x, z] = at(i, side, DRESS_HALF + 1.9);
        out.push({ kind: "post", x, z, y: terrainAt(x, z), ry: Math.atan2(f.tx, f.tz), side });
      }
      if (!bridged && ALT[i] > 330 && Math.floor(s1 / 25) > Math.floor(s0 / 25)) {
        const [x, z] = at(i, side, DRESS_HALF + 2.6);
        out.push({ kind: "pole", x, z, y: terrainAt(x, z), ry: 0, side });
      }
    }
    // a km marker, on the right going out
    if (!bridged && i > 0 && Math.floor(s1 / 1000) > Math.floor(s0 / 1000)) {
      const [x, z] = at(i, -1, DRESS_HALF + 2.2);
      const km = Math.round(s1 / 1000);
      out.push({
        kind: "km",
        x,
        z,
        y: terrainAt(x, z),
        ry: Math.atan2(-f.tx, -f.tz),
        side: -1,
        text: [String(km)],
        bg: "#1f5a3a",
        fg: "#f4f4ee",
      });
    }
    // its signs
    for (const sg of LONG_SIGNS)
      if (sg.i === i) {
        const [x, z] = at(i, sg.side, DRESS_HALF + 2.8);
        out.push({
          kind: "sign",
          x,
          z,
          y: terrainAt(x, z),
          ry: Math.atan2(-f.tx, -f.tz),
          side: sg.side,
          text: sg.text,
          bg: sg.bg,
          fg: sg.fg,
        });
      }
  }
  dressBy.set(k, out);
  return out;
}
/** The rails in chunk (cx, cz) and those round it (one that starts next door can reach in). */
function railsNear(cx: number, cz: number): LongDress[] {
  const out: LongDress[] = [];
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) for (const d of longDressIn(cx + dx, cz + dz)) if (d.kind === "rail") out.push(d);
  return out;
}
/** The guard rails whose middle is in chunk (cx, cz) (each in one chunk: the physics' compound's). */
export function longRailsIn(cx: number, cz: number): LongDress[] {
  return railsNear(cx, cz).filter(
    (d) =>
      d.bx !== undefined &&
      d.bz !== undefined &&
      Math.floor((d.x + d.bx) / 2 / CHUNK) === cx &&
      Math.floor((d.z + d.bz) / 2 / CHUNK) === cz,
  );
}
/** On the long road or its verges (6 m past its edge: the shadowed keep off it — docs/plan/69). */
export { onLongRoad } from "./longroad.ts";
/** Is (x, z) on a guard rail (a 1 m tile's middle within three quarters of a metre of one)? */
export function onLongRail(x: number, z: number): boolean {
  if (!LONG_ROAD) return false;
  for (const d of railsNear(Math.floor(x / CHUNK), Math.floor(z / CHUNK))) {
    if (d.bx === undefined || d.bz === undefined) continue;
    const dx = d.bx - d.x;
    const dz = d.bz - d.z;
    const l2 = dx * dx + dz * dz || 1;
    const u = Math.max(0, Math.min(1, ((x - d.x) * dx + (z - d.z) * dz) / l2));
    if (Math.hypot(x - d.x - dx * u, z - d.z - dz * u) < 0.75) return true;
  }
  return false;
}
/** Forget every chunk made (a full rebuild; the tests, to check what's kept against what's made). */
export function forgetGrounds(): void {
  chunks.clear();
  surfaces.clear();
  dressBy.clear();
}
/** The chunks a rectangle (and `pad` round it) falls in. */
function chunksOver(r: { x0: number; z0: number; x1: number; z1: number }, pad: number): [number, number][] {
  const out: [number, number][] = [];
  for (let cz = Math.floor((r.z0 - pad) / CHUNK); cz <= Math.floor((r.z1 + pad) / CHUNK); cz++)
    for (let cx = Math.floor((r.x0 - pad) / CHUNK); cx <= Math.floor((r.x1 + pad) / CHUNK); cx++) out.push([cx, cz]);
  return out;
}
/** Drop these chunks and their tiles' surfaces: they're made again when next asked. */
function drop(cs: [number, number][]) {
  for (const [cx, cz] of cs) {
    const k = chunkKey(cx, cz);
    const c = chunks.get(k);
    if (remakeAfter && c) stale.set(k, c);
    chunks.delete(k);
    surfaces.delete(k);
  }
  // (the ones dropped before and never asked since: gone — what's there's long moved on)
  if (stale.size > 64)
    for (const k of [...stale.keys()].slice(0, stale.size - 64)) if (!remakeQ.has(k)) stale.delete(k);
}
type Changed = (chunks: [number, number][], why: "park" | "edits" | "cuts") => void;
const changed = new Set<Changed>();
/** Told each time chunks change here (the park's layout raced, god mode's edits laid): what's
 *  made of them — drawn, solid — makes itself again. Gives back the unsubscribe. */
export function onGroundsChanged(f: Changed): () => void {
  changed.add(f);
  return () => {
    changed.delete(f);
  };
}
/** The Strike Park's arena changed (docs/plan/114: its map struck or put up — strike/park.ts setStrikeMap): its
 *  chunks' solids are made again by whoever built them (the land under it is the same pad). */
export function arenaChanged() {
  layoutVersion++;
  const cs = chunksOver(STRIKE_WALL, 4);
  for (const f of changed) f(cs, "park");
}
/** How many times the park's layout or god mode's edits changed here (a chunk made elsewhere
 *  before: not taken). */
export let layoutVersion = 0;
/** A chunk made elsewhere (a worker) put in the cache. */
export function adoptChunk(c: GroundsChunk): void {
  c.used = ++useTick;
  chunks.set(chunkKey(c.cx, c.cz), c);
  if (chunks.size > chunkCap) trimChunks();
}
export function hasChunk(cx: number, cz: number): boolean {
  return chunks.has(chunkKey(cx, cz));
}
/** A chunk round (cx, cz) not made yet (it, or one of its eight neighbours: its
 *  slopes reach into them), or null. Drawing makes them one a frame first. */
export function missingLand(cx: number, cz: number): [number, number] | null {
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) if (!chunks.has(chunkKey(cx + dx, cz + dz))) return [cx + dx, cz + dz];
  return null;
}

function makeChunk(cx: number, cz: number): GroundsChunk {
  const steps = chunkSteps(cx, cz);
  for (;;) {
    const r = steps.next();
    if (r.done) return r.value;
  }
}
/** Chunk (cx, cz) made a few rows of its heights a step (`remakeDroppedAfter`'s), its tiles the last. */
function* chunkSteps(cx: number, cz: number): Generator<void, GroundsChunk> {
  const x0 = cx * CHUNK;
  const z0 = cz * CHUNK;
  const h = new Float32Array(LN * LN);
  for (let j = 0; j < LN; j++) {
    for (let i = 0; i < LN; i++) h[j * LN + i] = terrainAt(x0 + i / LAT, z0 + j / LAT);
    if (j % 4 === 3) yield;
  }
  const walk = new Uint8Array(CHUNK * CHUNK);
  const trees = treesIn(cx, cz);
  const blocked = new Set<number>();
  const shut = (x: number, z: number) => {
    const i = Math.floor(x) - x0;
    const j = Math.floor(z) - z0;
    if (i >= 0 && j >= 0 && i < CHUNK && j < CHUNK) blocked.add(j * CHUNK + i);
  };
  for (const t of trees) shut(t.x, t.z);
  for (const l of LAMPS) if (l.kind !== "porch") shut(l.x, l.z);
  // (the clearing's bench as it's drawn: a metre each side of BENCH.x)
  shut(BENCH.x - 1, BENCH.z);
  shut(BENCH.x, BENCH.z);
  for (const [x, z] of streetTiles()) shut(x + 0.5, z + 0.5);
  for (const [x, z] of motorsTiles()) shut(x + 0.5, z + 0.5);
  // the road closed's barricades and the drift past them (shapes/grounds.ts: solid, a dead end)
  if (!LONG_ROAD) for (const [x, z] of roadClosedTiles()) shut(x + 0.5, z + 0.5);
  // (the long road's guard rails: docs/plan/69, L3)
  for (const d of railsNear(cx, cz))
    if (d.bx !== undefined && d.bz !== undefined)
      for (let t = 0; t <= 1; t += 0.25) shut(d.x + (d.bx - d.x) * t, d.z + (d.bz - d.z) * t);
  for (let j = 0; j < CHUNK; j++)
    for (let i = 0; i < CHUNK; i++) {
      const x = x0 + i + 0.5;
      const z = z0 + j + 0.5;
      // the tile's own slope, from its corners' heights
      const at = (a: number, b: number) => h[(j * LAT + b) * LN + i * LAT + a];
      let lo = Number.POSITIVE_INFINITY;
      let hi = Number.NEGATIVE_INFINITY;
      for (let b = 0; b <= LAT; b++)
        for (let a = 0; a <= LAT; a++) {
          const v = at(a, b);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      // (a bridge's deck: walkable whatever's under it; the water: its ice's flat, its shelf's waded —
      // `walkableCell` says which, by the weather: plan 66)
      const flat = deckAt(x, z) !== null || waterAt(x, z) !== null;
      walk[j * CHUNK + i] = !blocked.has(j * CHUNK + i) && (flat || hi - lo < 0.9) && walkable(x, z) ? 1 : 0;
    }
  return { cx, cz, h, walk, trees };
}

/** Can you stand on the tile whose middle is (x, z)? (Its slope aside: the chunk checks that.) */
function walkable(x: number, z: number): boolean {
  // (on the land drawn, 2 m in: its regions' boxes, not the box round them all — the long road's L)
  if (
    !inLandDrawn(x - 2, z - 2) ||
    !inLandDrawn(x + 2, z + 2) ||
    !inLandDrawn(x - 2, z + 2) ||
    !inLandDrawn(x + 2, z - 2)
  )
    return false;
  if (beyond(x, z) > 24) return false;
  for (const bd of nearBuildings(x, z)) {
    // (what stands past its plot: the meetinghouse's tower — plan 110, its layout's)
    const out = bd.kind === "church" ? (layoutOf(bd)?.outside ?? []) : [];
    for (const s of out) if (x > s.x0 - 0.2 && x < s.x1 + 0.2 && z > s.z0 - 0.2 && z < s.z1 + 0.2) return false;
    // (a parking garage: its plot's open ground, walked and driven; its decks and ramps are its solids)
    if (bd.kind === "garage" && x >= bd.x0 && x < bd.x1 && z >= bd.z0 && z < bd.z1) return true;
    // (the bus shelter: walked into from the street — its glass back and sides are walls on the
    // tiles' edges: wallEdgeAt)
    if (bd.kind === "shelter") continue;
    if (bd.kind !== "hq" && x >= bd.x0 && x < bd.x1 && z >= bd.z0 && z < bd.z1)
      // (inside one you walk into: its floor, round its furniture; its open ground: round what's on it)
      return inBuilt(bd, x, z)
        ? !!insideOf(bd) && !FIT_TILES.has(`${Math.floor(x)},${Math.floor(z)}`)
        : bd.kind === "gas" && !onForecourt(bd, x, z, 0.2);
  }
  // (the town's parked cars and the farm's tractor are vehicles now — shared car/homes.ts: their
  // own boxes)
  // (the fences are walls on the tiles' edges, thin as they're drawn: wallEdgeAt)
  if (onBridgeRail(x, z)) return false;
  for (const c of SCARECROWS) if (Math.abs(x - c.x) < 0.5 && Math.abs(z - c.z) < 0.5) return false;
  // the water tower: its stem, and the fence round it (a gap to the south)
  const td = Math.hypot(x - TOWER.x, z - TOWER.z);
  if (td < 2.6) return false;
  if (Math.abs(td - 9) < 0.6 && !(z > TOWER.z && Math.abs(x - TOWER.x) < 1.5)) return false;
  if (Math.abs(x - STATUE.x) < 2.5 && Math.abs(z - STATUE.z) < 2.5) return false;
  // the Kart Park: its fence, stands, tower, bowl, the bridge's ramps (kart/park.ts)
  if (KART_LAND && kartWalkBlocked(x, z)) return false;
  // (and outside it: the turning circle's island, the billboard's and the fingerpost's posts)
  if (KART_LAND && Math.hypot(x - KART_TURN.x, z - KART_TURN.z) < KART_TURN.island - 0.3) return false;
  if (KART_LAND && kartSignPosts().some(([px, pz]) => Math.abs(x - px) < 0.6 && Math.abs(z - pz) < 0.6)) return false;
  // the Strike Park's walls (strike/land.ts: the gate and the team doors open; the map's own pieces
  // are the physics world's — shapes/grounds.ts)
  if (STRIKE_LAND && strikeWalkBlocked(x, z)) return false;
  if (STRIKE_LAND && Math.hypot(x - STRIKE_TURN.x, z - STRIKE_TURN.z) < STRIKE_TURN.island - 0.3) return false;
  if (STRIKE_LAND && strikeSignPosts().some(([px, pz]) => Math.abs(x - px) < 0.6 && Math.abs(z - pz) < 0.6))
    return false;
  return true;
}
/** A tile a car can't go into (docs/plan/28-the-car.md): the fence, the tower, the statue,
 *  the world's edge — what's really there. Not the tiles people walk round (a tree's, a
 *  lamp's, a steep one's: a car hits the trunk, climbs what it can). Buildings are boxes of
 *  their own. */
export function carBlockedCell(tx: number, tz: number): boolean {
  // (and the Kart Park, its gate too: the karts are the park's, the cars stay out)
  return (
    !walkable(tx + 0.5, tz + 0.5) ||
    onFence(tx + 0.5, tz + 0.5) ||
    (KART_LAND && kartCarBlocked(tx + 0.5, tz + 0.5)) ||
    onLongRail(tx + 0.5, tz + 0.5)
  );
}
/** On the company's fence line (not at the gate). */
function onFence(x: number, z: number): boolean {
  for (let i = 0; i < FENCE.length; i++) {
    const [ax, az] = FENCE[i];
    const [bx, bz] = FENCE[(i + 1) % FENCE.length];
    const vert = ax === bx;
    if (vert ? Math.abs(x - ax) < 0.6 && z > Math.min(az, bz) - 0.6 && z < Math.max(az, bz) + 0.6 : false) return true;
    if (!vert && Math.abs(z - az) < 0.6 && x > Math.min(ax, bx) - 0.6 && x < Math.max(ax, bx) + 0.6)
      return !(Math.abs(z - GATE.z) < 1 && x > GATE.x - 5 && x < GATE.x + 3); // the gate: the road's way through
  }
  return false;
}

/** Where you stand at (x, z): the land (or a bridge's deck), from the chunks. */
export function heightAt(x: number, z: number): number {
  const deck = deckAt(x, z);
  if (deck !== null) return deck;
  const land = landAt(x, z);
  // (the pond's dock: its planks — plan 66, the water deep under them)
  if (x >= DOCK.x0 && x <= DOCK.x1 && z >= DOCK.z0 && z <= DOCK.z1) return Math.max(land, DOCK.top);
  // (the water's ice, where it's walked: its top — physics/build.ts iceSheet)
  const i = iceAt(x, z);
  return i ? Math.max(land, i.top) : land;
}
/** Is (x, z) out in open water past its shelf — swum, not stood in (plan 66)? */
export function inDeepWater(x: number, z: number): boolean {
  const w = waterAt(x, z);
  return !!w && w.depth >= SHELF && !iceAt(x, z);
}
/** The nearest point to (x, z) out of deep open water (its shelf, its bank — where a thing dropped
 *  in it washes up, where a pet waits), within `reach` m; (x, z) itself if it isn't in it. */
export function bankNear(x: number, z: number, reach = 40): { x: number; z: number } | null {
  if (!inDeepWater(x, z)) return { x, z };
  for (let r = 1; r <= reach; r += 1)
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      const px = x + Math.cos(a) * r;
      const pz = z + Math.sin(a) * r;
      if (!inDeepWater(px, pz)) return { x: px, z: pz };
    }
  return null;
}
/** The top of what's at (x, z): the water's level over its bed (plan 66), else where you stand — what
 *  the rain lands on, the fog lies over, the ear's height is from. */
export function topAt(x: number, z: number): number {
  const h = heightAt(x, z);
  const w = waterAt(x, z);
  return w ? Math.max(h, w.level) : h;
}
/** The land's height from the chunks (no bridges). */
export function landAt(x: number, z: number): number {
  const cx = Math.floor(x / CHUNK);
  const cz = Math.floor(z / CHUNK);
  const c = groundsChunk(cx, cz);
  const u = (x - cx * CHUNK) * LAT;
  const v = (z - cz * CHUNK) * LAT;
  const i = Math.min(LN - 2, Math.max(0, Math.floor(u)));
  const j = Math.min(LN - 2, Math.max(0, Math.floor(v)));
  const fu = u - i;
  const fv = v - j;
  const a = c.h[j * LN + i];
  const b = c.h[j * LN + i + 1];
  const d = c.h[(j + 1) * LN + i];
  const e = c.h[(j + 1) * LN + i + 1];
  return a + (b - a) * fu + (d - a) * fv + (a - b - d + e) * fu * fv;
}
/** How steep it is at (x, z) (rise a tile). */
export function slopeAt(x: number, z: number): number {
  return Math.hypot(heightAt(x + 0.5, z) - heightAt(x - 0.5, z), heightAt(x, z + 0.5) - heightAt(x, z - 0.5));
}
/** What's low on a tile you can't walk, over the ground (tiles): the clearing's bench (its seat) —
 *  to vault or climb onto (docs/plan/29-the-move.md M4); else NaN. (The town's cars and the farm's
 *  tractor are vehicles now: their tops are their boxes' — shared grid.ts.) */
export function topTile(tx: number, tz: number): number {
  if (tz === Math.floor(BENCH.z) && (tx === Math.floor(BENCH.x) - 1 || tx === Math.floor(BENCH.x))) return 0.45;
  return Number.NaN;
}

/** Can you walk on tile (tx, tz) (building coords)? */
/** The water's ice from which most of it is frozen over (W6) — the sounds' (the river quiet, the
 *  ice's ticks); what's walked is where it's iced (`iceAt`: plan 66, S4). */
export const ICE_WALK = 0.8;
/** The water's ice's top over its level (drawn and walked). */
export const ICE_TOP = 0.04;

// ── the water's ice (W6; docs/plan/66-the-water.md, S4): in from the shores as it freezes, out from
// the middle as it thaws — walked where it's drawn (the one rule: wx3d.ts WX_ICE), thin near its
// edge while it's young, and broken through in holes (the room's: a few, freezing over again) ──
/** Is the water `side` across (0 its middle, 1 a shore) iced over at `ice` (the room's, 0 … 1)? */
export const iceCovers = (side: number, ice: number): boolean => 1 - Math.min(Math.abs(side), 1) <= ice * 1.02 - 0.01;
/** Where the ice's edge is at `ice`, across (0 its middle, 1 a shore): iced from it out to the shore. */
export const iceEdge = (ice: number): number => 1 - (ice * 1.02 - 0.01);
/** Water this fast doesn't freeze (m/s): the rapid and the falls stay open, white. */
export const ICE_FAST = 1.2;
/** A hole broken through the ice (Grounds coords, radius m), and since when (server ms). */
export interface IceHole {
  x: number;
  z: number;
  r: number;
  at: number;
}
/** How big a hole is, how long it takes to freeze over (ms), how many there are at most. */
export const ICE_HOLE = { r: 1.1, heal: 10 * 60_000, most: 8 } as const;
let iceHoles: readonly IceHole[] = [];
/** The holes as the room has them (its `weather.holes`). */
export function setIceHoles(h: readonly IceHole[]): void {
  iceHoles = h;
}
export const iceHolesNow = (): readonly IceHole[] => iceHoles;
/** `weather.holes` on the wire: "x,z,at;…" (decimetres, seconds). */
export const holesToWire = (h: readonly IceHole[]): string =>
  h.map((o) => `${Math.round(o.x * 10)},${Math.round(o.z * 10)},${Math.round(o.at / 1000)}`).join(";");
export function holesFromWire(s: string): IceHole[] {
  if (!s) return [];
  return s.split(";").flatMap((t) => {
    const [x, z, at] = t.split(",").map(Number);
    return Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(at)
      ? [{ x: x / 10, z: z / 10, r: ICE_HOLE.r, at: at * 1000 }]
      : [];
  });
}
/** How far across the water (x, z) is (0 its middle, 1 a shore), and how many metres that is a unit
 *  of: the pond's ellipse's measure (its smaller radius), the river's half width — or null on land. */
export function waterSide(x: number, z: number): { side: number; m: number; fast?: boolean } | null {
  const e = ((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2;
  if (e < 1) return { side: Math.sqrt(e), m: Math.min(POND.rx, POND.rz) };
  // (god mode's grown land: a lake ices as the pond does; the sea never)
  if (GROWN_REGIONS.length) {
    const g = grownAt(x, z);
    const w = g ? waterAt(x, z) : null;
    if (g && w?.kind === "lake") return { side: Math.min(1, grownLakeR(g.g, x, z)), m: 60 };
    if (w?.kind === "sea") return { side: 1, m: 10, fast: true };
  }
  // (Silver Lake ices as the pond does, from its shores in; the creek runs, open — docs/plan/69)
  if (LONG_ROAD && longOwn(x, z) > 0.5) {
    const w = waterAt(x, z);
    if (!w) return null;
    if (w.kind === "lake") return { side: Math.min(1, lakeR(x, z)), m: LAKE.rz };
    const c = creekNear(x, z, 4);
    return { side: c ? c.d / 2.6 : 1, m: 2.6, fast: true };
  }
  const r = nearLines(x, z).get(RIVER_F);
  if (!r || r.d >= RIVER.w / 2) return null;
  return { side: r.d / (RIVER.w / 2), m: RIVER.w / 2, fast: riverWater().speed[r.i] > ICE_FAST };
}
/** The ice at (x, z) at `ice`: its top, and whether it's thin (within 2 m of its edge while it's
 *  under 0.95, or all of it under 0.3) — null where the water's open, in a hole, or on land. */
export function iceAt(x: number, z: number, ice = UNDER.ice): { top: number; thin: boolean } | null {
  if (ice <= 0.01) return null;
  const s = waterSide(x, z);
  if (!s || s.fast || !iceCovers(s.side, ice)) return null;
  for (const h of iceHoles) if (Math.hypot(x - h.x, z - h.z) < h.r) return null;
  const w = waterAt(x, z);
  if (!w) return null;
  const fromEdge = (s.side - iceEdge(ice)) * s.m;
  return { top: w.level + ICE_TOP, thin: ice < 0.3 || (ice < 0.95 && fromEdge < 2) };
}

export function walkableCell(tx: number, tz: number): boolean {
  const cx = Math.floor(tx / CHUNK);
  const cz = Math.floor(tz / CHUNK);
  if (groundsChunk(cx, cz).walk[(tz - cz * CHUNK) * CHUNK + (tx - cx * CHUNK)] !== 1) return false;
  // (open water's walked only on its shelf: the pond's, the river's — W6, plan 66 S1, S4)
  if (surfaceCellAt(tx, tz) !== "ice") return true;
  // (its ice where it's iced over; else its shelf, waded)
  return !!iceAt(tx + 0.5, tz + 0.5) || (waterAt(tx + 0.5, tz + 0.5)?.depth ?? 0) < SHELF;
}

/** The ground floor's outdoors (shared grid.ts Outdoors), for a floor whose
 *  corner is at (ox, oy) in the building's coords. */
export function outdoorsAt(
  ox: number,
  oy: number,
): {
  walkable(tx: number, ty: number): boolean;
  height(x: number, y: number): number;
  speed(x: number, y: number): number;
  edge(dir: "h" | "v", x: number, y: number): boolean;
  top(tx: number, ty: number): number;
} {
  return {
    walkable: (tx, ty) => walkableCell(tx + ox, ty + oy),
    top: (tx, ty) => topTile(tx + ox, ty + oy),
    height: (x, y) => heightAt(x + ox, y + oy),
    speed: (x, y) => speedOn(surfaceCellAt(Math.floor(x + ox), Math.floor(y + oy))),
    edge: (dir, x, y) => wallEdgeAt(dir, x + ox, y + oy),
  };
}

/** How fast you go on a surface (1: a floor) — by the snow on it (W5: deep snow as slow as ever,
 *  the woods' floor and the grass bare as a floor, mud a little slower). */
export function speedOn(s: Surface): number {
  if (s === "rock") return 0.7;
  if (s === "sand") return 0.9;
  if (s !== "deep" && s !== "snow" && s !== "path") return 1;
  const k = Math.min(1, Math.max(0, (UNDER.snow - 0.25) / 0.5));
  const bare = UNDER.wet > 0.6 && s !== "path" ? 0.92 : 1;
  return s === "deep" ? bare + (0.6 - bare) * k : s === "snow" ? bare + (0.85 - bare) * k : bare;
}

// a tile's surface (kept: walking asks every frame)
const surfaces = new Map<number, Uint8Array>();
/** The surfaces a painted tile can be (its byte: the index + 1; 0 as generated). */
export const SURFACES: Surface[] = ["snow", "deep", "path", "asphalt", "walk", "ice", "floor", "rock", "sand"];
/** What the tile (tx, tz) (building coords) is. */
export function surfaceCellAt(tx: number, tz: number): Surface {
  const cx = Math.floor(tx / CHUNK);
  const cz = Math.floor(tz / CHUNK);
  const k = chunkKey(cx, cz);
  let a = surfaces.get(k);
  if (!a) {
    // (kept as the chunks are: past the cap, those of chunks not kept go)
    if (surfaces.size > chunkCap * 1.25) for (const s of surfaces.keys()) if (!chunks.has(s)) surfaces.delete(s);
    a = new Uint8Array(CHUNK * CHUNK).fill(255);
    surfaces.set(k, a);
  }
  const i = (tz - cz * CHUNK) * CHUNK + (tx - cx * CHUNK);
  if (a[i] === 255) a[i] = SURFACES.indexOf(groundSurfaceAt(tx + 0.5, tz + 0.5));
  return SURFACES[a[i]];
}
/** The Grounds round a building's ground floor (for shared grid.ts setOutdoors):
 *  level 0 of a map with floors; nothing for any other floor or a lone map. */
export function groundsOutdoors(map: MapDef): ReturnType<typeof outdoorsAt> | null {
  if ((map.floor ?? 0) !== 0 || !map.levels?.length) return null;
  const w = worldShift(map);
  return outdoorsAt(w.x, w.y);
}

// the bridges' decks: the bridged samples of the ways, boxed for a quick "not here"
/** The bridges' decks (docs/plan/33-the-look.md, "Bugs on the ways"): flush with their way —
 *  no lip to hit, its height along the line interpolated —, as wide as to their guard rails,
 *  from the first bridged sample to the last. Past the rails, a strip nobody walks or drives on
 *  (you fell off into the river). */
interface Deck {
  w: Way;
  /** its bridge (the Kart Park's isn't one of these) */
  br?: Bridge;
  a: number;
  b: number;
  half: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}
const RAIL = 1.6; // the blocked strip's width past the deck
/** A way's bridges' samples, each a run first to last (one rule for the decks walked, the solids —
 *  shapes/grounds.ts — and the drawing — tp/grounds3d.ts): BRIDGES' (docs/plan/109). */
export function bridgeRuns(w: Way): number[][] {
  return BRIDGES.filter((b) => b.w === w).map((b) => Array.from({ length: b.b - b.a + 1 }, (_, k) => b.a + k));
}
/** The bridge whose deck (or its rails) is at (x, z), or null (God mode's Select). */
export function bridgeAt(x: number, z: number): Bridge | null {
  for (const d of DECKS) {
    if (!d.br || x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
    const p = alongDeck(d, x, z);
    if (p.within && p.off < d.half + RAIL) return d.br;
  }
  return null;
}
const DECKS: Deck[] = [];
function layDecks() {
  DECKS.length = 0;
  DECKS.push(
    ...WAYS.flatMap((w) => {
      // (a deck a bridge: the long road has more than one — docs/plan/69 L3)
      const brs = BRIDGES.filter((b) => b.w === w);
      const half = w.w / 2 + (w.kind === "trail" ? 0.2 : 0.35);
      const m = half + RAIL + 0.5;
      return brs.map((br) => {
        const idx = Array.from({ length: br.b - br.a + 1 }, (_, k) => br.a + k);
        const xs = idx.map((i) => w.line[i][0]);
        const zs = idx.map((i) => w.line[i][1]);
        // (a segment more each end: onto the land flattened to the way, no gap over the bank)
        return {
          w,
          br,
          a: Math.max(0, idx[0] - 1),
          b: Math.min(w.line.length - 1, idx[idx.length - 1] + 1),
          half,
          x0: Math.min(...xs) - m,
          x1: Math.max(...xs) + m,
          z0: Math.min(...zs) - m,
          z1: Math.max(...zs) + m,
        };
      });
    }),
  );
}
layDecks();
/** Where (x, z) falls along a deck: the segment and how far along it, how far off its line,
 *  and whether that's within the bridge's span (not past either end). */
function alongDeck(d: Deck, x: number, z: number): { i: number; u: number; off: number; within: boolean } {
  const L = d.w.line;
  let best = { i: d.a, u: 0, off: Number.POSITIVE_INFINITY, within: false };
  for (let i = d.a; i < d.b; i++) {
    const [ax, az] = L[i];
    const [bx, bz] = L[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz || 1;
    const raw = ((x - ax) * dx + (z - az) * dz) / l2;
    const u = Math.min(1, Math.max(0, raw));
    const off = Math.hypot(x - (ax + dx * u), z - (az + dz * u));
    if (off < best.off) {
      const within = (i > d.a || raw >= 0) && (i < d.b - 1 || raw <= 1);
      best = { i, u, off, within };
    }
  }
  return best;
}
/** A bridge's deck height at (x, z), or null (not on one). */
export function deckAt(x: number, z: number): number | null {
  // (the Kart Park's bridge: kart/park.ts)
  if (KART_LAND) {
    const k = kartDeckAt(x, z);
    if (k !== null) return terrainAt(x, z) + k;
  }
  for (const d of DECKS) {
    if (x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
    const p = alongDeck(d, x, z);
    if (p.within && p.off < d.half) return d.w.h[p.i] + (d.w.h[p.i + 1] - d.w.h[p.i]) * p.u;
  }
  return null;
}
/** Just past a bridge's guard rail (along its span): nobody walks or drives there. */
export function onBridgeRail(x: number, z: number): boolean {
  for (const d of DECKS) {
    // (one with no sides: off its edge you go)
    if (d.br?.rails === "none" || x < d.x0 || x > d.x1 || z < d.z0 || z > d.z1) continue;
    const p = alongDeck(d, x, z);
    if (p.within && p.off >= d.half && p.off < d.half + RAIL) return true;
  }
  return false;
}

// ── inside: the town's bar, diner and market, the gatehouse (phase 4) ────────
// Their ground floors are the Grounds' own (code, not stored): walls round
// them with a doorway on the street, a floor, the furniture. Private rooms:
// everyone inside hears everyone inside, nobody outside.
export type FitKind =
  | "counter"
  | "stool"
  | "table"
  | "chair"
  | "shelf"
  | "booth"
  | "fridge"
  | "jukebox"
  | "till"
  | "desk"
  | "screens"
  | "locker"
  | "hay"
  | "stall"
  | "bench"
  | "stove"
  | "sofa"
  | "armchair"
  | "coffee"
  | "rug"
  | "fireplace"
  | "bookshelf"
  | "bed"
  | "nightstand"
  | "wardrobe"
  // (plan 110: the city's insides)
  | "pew"
  | "altar"
  | "lectern"
  | "boat"
  | "engine"
  | "cell"
  | "exam"
  | "plant"
  | "board"
  | "rack";
export interface Fit {
  kind: FitKind;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number; // tiles up
  solid: boolean;
}
export interface Inside {
  b: Building;
  floor: string; // its colour
  fits: Fit[];
  door: { dir: "h" | "v"; at: number; from: number; to: number };
  /** its floor's height over its ground: its door's sill (plan 111 — a kit building's plinth kept, its floor a
   *  slab up to it) */
  fy: number;
  /** its inside a space of the structure's (plan 112: a kit building's — its floors, walls and things there) */
  space?: boolean;
}
/** The furniture a furnished building's kind lays in it (plan 112: its space's first things). */
export const furnishingsOf = (b: Building): Fit[] => (b.enter ? fitsOf(b).fits : []);
function doorOf(b: Building): Inside["door"] {
  // (a kit building's: where its style put its door — on its side, the tiles under its width, two at least)
  const d = isKit(b.kind) ? layoutOf(b)?.door : null;
  if (d && d.w > 0.5 && d.x >= b.x0 - 0.5 && d.x <= b.x1 + 0.5 && d.z >= b.z0 - 0.5 && d.z <= b.z1 + 0.5) {
    const h = Math.abs(d.oz) >= Math.abs(d.ox);
    const c = h ? d.x : d.z;
    const lo = h ? b.x0 : b.z0;
    const hi = h ? b.x1 : b.z1;
    let from = Math.floor(c - d.w / 2 + 0.05);
    let to = Math.ceil(c + d.w / 2 - 0.05);
    if (to - from < 2) {
      from = Math.round(c) - 1;
      to = from + 2;
    }
    from = Math.max(lo, from);
    to = Math.min(hi, Math.max(from + 1, to));
    if (h) return { dir: "h", at: d.oz > 0 ? b.z1 : b.z0, from, to };
    return { dir: "v", at: d.ox > 0 ? b.x1 : b.x0, from, to };
  }
  const xm = Math.round((b.x0 + b.x1) / 2);
  const zm = Math.round((b.z0 + b.z1) / 2);
  if (b.face === "n") return { dir: "h", at: b.z0, from: xm - 1, to: xm + 1 };
  if (b.face === "s") return { dir: "h", at: b.z1, from: xm - 1, to: xm + 1 };
  if (b.face === "e") return { dir: "v", at: b.x1, from: zm - 1, to: zm + 1 };
  return { dir: "v", at: b.x0, from: zm - 1, to: zm + 1 };
}
// (each kind's furniture is laid with its door on one side — the north, but the barn's, the gatehouse's and the
// skate hall's — and turned to its door's: plan 110 F4a, any side)
const FIT_FACE: Partial<Record<BuildingKind, Building["face"]>> = { barn: "w", gatehouse: "w" };
/** An empty inside's floor: the colour its kind's furnished one would be. */
function emptyFloor(b: Building): string {
  return fitsNative({ ...b, enter: true }).floor;
}
function fitsOf(b: Building): { floor: string; fits: Fit[] } {
  const nf = b.key === SKATE_HALL.key ? "s" : (FIT_FACE[b.kind] ?? "n");
  let k = 0;
  for (let g = nf; g !== b.face && k < 4; k++) g = TURNED[g];
  if (k === 0 || k >= 4) return fitsNative(b);
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  const r = fitsNative({ ...quarterRect(b, cx, cz, 4 - k), face: nf });
  return {
    floor: r.floor,
    fits: r.fits.map((f) => {
      const q = quarterRect({ x0: f.x, z0: f.z, x1: f.x + f.w, z1: f.z + f.d }, cx, cz, k);
      return { ...f, x: q.x0, z: q.z0, w: q.x1 - q.x0, d: q.z1 - q.z0 };
    }),
  };
}
function fitsNative(b: Building): { floor: string; fits: Fit[] } {
  const { x0, z0, x1, z1 } = b;
  const xm = (x0 + x1) / 2;
  const fits: Fit[] = [];
  const f = (kind: FitKind, x: number, z: number, w: number, d: number, h: number, solid = true) =>
    fits.push({ kind, x, z, w, d, h, solid });
  const W = x1 - x0;
  const D = z1 - z0;
  /** (the way in kept clear: the door's 2 m and 2.5 in) */
  const clear = (x: number, z: number, w: number, d: number) =>
    !(x < xm + 1.3 && x + w > xm - 1.3 && z < z0 + 2.6 && z + d > z0);
  const g = (kind: FitKind, x: number, z: number, w: number, d: number, h: number, solid = true) => {
    if (clear(x, z, w, d) && x >= x0 + 0.1 && z >= z0 + 0.1 && x + w <= x1 - 0.1 && z + d <= z1 - 0.1)
      f(kind, x, z, w, d, h, solid);
  };
  /** desks in rows (a table, its chair behind, a screen on it), from `za` to `zb`, `dx` apart */
  const desks = (za: number, zb: number, dx: number, dz: number, screens: boolean, w = 1.6) => {
    for (let z = za; z + 1.6 < zb; z += dz)
      for (let x = x0 + 1.0; x + w < x1 - 0.8; x += dx) {
        if (Math.abs(x + w / 2 - xm) < 0.9 + w / 2) continue;
        g("table", x, z, w, 0.8, 0.76);
        g("chair", x + w / 2 - 0.35, z + 0.95, 0.7, 0.7, 0.9, false);
        if (screens) g("screens", x + w / 2 - 0.2, z + 0.1, 0.4, 0.5, 1.2, false);
      }
  };
  if (b.kind === "house" || b.kind === "townhouses") {
    // a home: the living room west of the door, the kitchen east, a bed at the back
    g("bookshelf", x0 + 0.4, z0 + 0.15, Math.min(2.2, W * 0.25), 0.5, 2.0);
    g("sofa", x0 + 0.2, z0 + D * 0.3, 1.0, Math.min(3.0, D * 0.3), 0.85);
    g("rug", x0 + 1.4, z0 + D * 0.25, Math.min(3.4, W * 0.3), Math.min(4, D * 0.4), 0.02, false);
    g("coffee", x0 + 2.0, z0 + D * 0.35, 1.1, 1.4, 0.45);
    g("armchair", x0 + Math.min(3.8, W * 0.35), z0 + D * 0.62, 1.1, 1.1, 0.9);
    g("fireplace", x0 + 0.8, z1 - 0.8, 2.4, 0.8, 1.6);
    g("counter", x1 - 0.9, z0 + 1.0, 0.8, Math.min(3.6, D * 0.35), 0.95);
    g("stove", x1 - 0.9, z0 + 1.0 + Math.min(3.6, D * 0.35), 0.8, 0.9, 0.95);
    g("fridge", x1 - 1.0, z0 + 2.1 + Math.min(3.6, D * 0.35), 0.9, 0.9, 2.0);
    g("table", xm + W * 0.12, z0 + D * 0.4, 1.6, 1.4, 0.78);
    g("chair", xm + W * 0.12 - 0.9, z0 + D * 0.4 + 0.35, 0.7, 0.7, 0.9, false);
    g("chair", xm + W * 0.12 + 1.8, z0 + D * 0.4 + 0.35, 0.7, 0.7, 0.9, false);
    g("bed", x1 - 2.5, z1 - 3.1, 2.2, 2.9, 0.6);
    g("nightstand", x1 - 3.1, z1 - 1.0, 0.5, 0.5, 0.6);
    g("wardrobe", xm, z1 - 0.7, 1.6, 0.6, 2.0);
    g("plant", x0 + 0.3, z1 - 1.2, 0.6, 0.6, 1.2);
    return { floor: "#9a7a58", fits };
  }
  if (b.kind === "church") {
    // pews either side of the aisle, the altar and lectern at the back
    g("altar", xm - 1.5, z1 - 2.4, 3, 1, 1.0);
    g("lectern", xm + 2.2, z1 - 3.2, 0.7, 0.7, 1.2);
    g("rug", xm - 0.8, z0 + 2.0, 1.6, D - 4.6, 0.02, false);
    for (let z = z0 + 3.2; z < z1 - 4.4; z += 1.25) {
      g("pew", x0 + 1.0, z, xm - 0.8 - (x0 + 1.0), 0.55, 0.95);
      g("pew", xm + 0.8, z, x1 - 1.0 - (xm + 0.8), 0.55, 0.95);
    }
    return { floor: "#7a5a3c", fits };
  }
  if (b.kind === "office") {
    g("counter", xm + 1.6, z0 + 1.0, 2.2, 0.8, 1.05);
    g("plant", x0 + 0.3, z0 + 0.3, 0.6, 0.6, 1.3);
    desks(z0 + 3.4, z1 - 0.6, 3.0, 2.6, true);
    return { floor: "#8a8f92", fits };
  }
  if (b.kind === "school") {
    g("board", x0 + W * 0.2, z1 - 0.2, W * 0.6, 0.1, 2.4, false);
    g("desk", xm - 1, z1 - 2.6, 2, 0.9, 0.78);
    desks(z0 + 3.0, z1 - 3.4, 1.6, 1.7, false, 1.1);
    g("locker", x0 + 0.15, z0 + 0.5, 0.5, Math.min(6, D * 0.4), 1.8);
    return { floor: "#b8a98c", fits };
  }
  if (b.kind === "police") {
    g("counter", x0 + 1.0, z0 + 3.0, xm - 1.4 - x0 - 1.0, 0.8, 1.1);
    g("counter", xm + 1.4, z0 + 3.0, x1 - 1.0 - xm - 1.4, 0.8, 1.1);
    desks(z0 + 5.0, z1 - 4.2, 3.2, 2.6, true);
    g("cell", x1 - 3.6, z1 - 3.6, 3.4, 3.4, 2.6);
    g("locker", x0 + 0.15, z1 - 4.0, 0.55, 3.6, 1.9);
    return { floor: "#9a9c98", fits };
  }
  if (b.kind === "fire") {
    // the engines behind their doors (the bays either side of the door: building-styles.ts `block`, "bays")
    const nb = Math.max(1, Math.floor((W / 2 - 1.8) / 4.6));
    for (let i = 0; i < nb; i++)
      for (const sg of [-1, 1]) {
        const x = xm + sg * (1.8 + 2.3 + i * 4.6);
        g("engine", x - 1.3, z0 + 1.2, 2.6, Math.min(8.5, D - 3), 3.0);
      }
    g("locker", x0 + 0.5, z1 - 0.7, Math.min(6, W * 0.4), 0.55, 1.9);
    g("rack", x1 - 4.5, z1 - 0.6, 4, 0.45, 2.2);
    return { floor: "#a8a69e", fits };
  }
  if (b.kind === "clinic") {
    g("counter", x0 + 1.2, z0 + 2.8, Math.min(3, xm - 1.6 - x0 - 1.2), 0.8, 1.05);
    for (let x = xm + 1.4; x + 0.7 < x1 - 0.6; x += 0.8) g("chair", x, z0 + 1.2, 0.7, 0.7, 0.9, false);
    for (let x = x0 + 1.0; x + 0.9 < x1 - 0.8; x += 2.6) g("exam", x, z1 - 2.6, 0.9, 2.0, 0.8);
    g("plant", x1 - 0.9, z0 + 0.3, 0.6, 0.6, 1.3);
    return { floor: "#d8dcd8", fits };
  }
  if (b.kind === "library") {
    g("desk", xm + 1.6, z0 + 1.2, 2.2, 0.9, 1.0);
    for (let z = z0 + D * 0.5; z + 0.5 < z1 - 1.2; z += 2.2) {
      g("bookshelf", x0 + 1.0, z, xm - 1.0 - x0 - 1.0, 0.5, 2.0);
      g("bookshelf", xm + 1.0, z, x1 - 1.0 - xm - 1.0, 0.5, 2.0);
    }
    desks(z0 + 3.0, z0 + D * 0.5 - 0.4, 3.0, 2.4, false, 1.8);
    g("bookshelf", x0 + 0.15, z0 + 1.0, 0.5, D * 0.4, 2.0);
    return { floor: "#8a6a4a", fits };
  }
  if (b.kind === "apartments" || b.kind === "hotel") {
    // a lobby: the desk (or the mailboxes) at the back, sofas and armchairs on a rug, plants
    if (b.kind === "hotel") g("counter", xm - 2, z1 - 2.6, 4, 0.9, 1.1);
    else g("locker", x0 + 0.15, z0 + 3, 0.5, Math.min(4, D * 0.4), 1.6);
    g("rug", xm - 2.4, z0 + D * 0.35, 4.8, Math.min(4, D * 0.35), 0.02, false);
    g("sofa", xm - 3.6, z0 + D * 0.4, 1.0, 2.6, 0.85);
    g("sofa", xm + 2.6, z0 + D * 0.4, 1.0, 2.6, 0.85);
    g("coffee", xm - 0.8, z0 + D * 0.45, 1.6, 1.0, 0.45);
    g("armchair", xm - 0.55, z0 + D * 0.62, 1.1, 1.1, 0.9);
    for (const x of [x0 + 0.3, x1 - 0.9]) g("plant", x, z0 + 0.3, 0.6, 0.6, 1.4);
    if (b.kind === "hotel") g("plant", xm + 2.3, z1 - 1.0, 0.6, 0.6, 1.4);
    return { floor: b.kind === "hotel" ? "#6b4a3a" : "#a89c88", fits };
  }
  if (b.kind === "warehouse" && b.key !== SKATE_HALL.key) {
    for (let z = z0 + 4; z + 1 < z1 - 1; z += 3.2) {
      g("rack", x0 + 1.2, z, xm - 1.6 - x0 - 1.2, 1.0, 3.2);
      g("rack", xm + 1.6, z, x1 - 1.2 - xm - 1.6, 1.0, 3.2);
    }
    return { floor: "#8e8b85", fits };
  }
  if (b.kind === "shed" || b.kind === "boathouse") {
    if (b.kind === "boathouse") g("boat", xm - 1.0, z0 + 2.8, 2.0, Math.min(5.2, D - 3.6), 1.0);
    g("bench", x0 + 0.3, z1 - 1.1, Math.min(3, W * 0.35), 0.8, 0.95);
    g("rack", x1 - 0.7, z0 + 2.8, 0.5, Math.min(4, D - 3.6), 2.0);
    g("shelf", x0 + 0.2, z0 + 2.8, 0.6, Math.min(2.4, D - 4.2), 1.8);
    return { floor: b.kind === "boathouse" ? "#7a6248" : "#8f8b83", fits };
  }
  if (b.kind === "bar") {
    // the counter along the back wall, stools before it, the bottles behind;
    // tables either side of the way in, the jukebox in the corner
    f("shelf", x0 + 2, z1 - 1, x1 - x0 - 4, 1, 2.2);
    f("counter", x0 + 2, z1 - 3, x1 - x0 - 4, 1, 1.1);
    for (let x = x0 + 2.5; x < x1 - 2; x += 1.6) f("stool", x, z1 - 4.4, 0.6, 0.6, 0.75, false);
    for (const tx of [x0 + 1.5, x1 - 3.5])
      for (const tz of [z0 + 4, z0 + 8]) {
        f("table", tx, tz, 2, 2, 0.8);
        f("chair", tx - 0.9, tz + 0.6, 0.7, 0.7, 0.9, false);
        f("chair", tx + 2.2, tz + 0.6, 0.7, 0.7, 0.9, false);
      }
    f("jukebox", x1 - 1.6, z0 + 0.6, 1.2, 0.9, 1.7);
    return { floor: "#5b3a26", fits };
  }
  if (b.kind === "diner") {
    f("counter", x0 + 2, z1 - 3, x1 - x0 - 4, 1, 1.05);
    f("shelf", x0 + 2, z1 - 1, x1 - x0 - 4, 1, 1.9);
    for (let x = x0 + 2.5; x < x1 - 2; x += 1.6) f("stool", x, z1 - 4.4, 0.6, 0.6, 0.75, false);
    // booths along the front windows (the way in kept clear)
    for (const bx of [x0 + 0.6, x0 + 4.4, x1 - 7.6, x1 - 3.8]) {
      if (Math.abs(bx + 1.6 - xm) < 3) continue;
      f("booth", bx, z0 + 1, 3.2, 3, 1.2);
    }
    return { floor: "#c9c2b2", fits };
  }
  if (b.kind === "barn") {
    // stalls down the south side, hay stacked at the back, the workbench by the door
    for (let x = x0 + 3; x + 3 <= x1 - 4; x += 4) f("stall", x, z1 - 4, 0.3, 4, 1.3);
    f("hay", x1 - 3.5, z0 + 1, 2.5, 3, 1.6);
    f("hay", x1 - 3.5, z0 + 4.5, 2.5, 2.5, 1.0);
    f("hay", x1 - 6.5, z0 + 1, 2.5, 2, 0.9);
    f("bench", x0 + 2, z0 + 0.5, 4, 1, 0.95);
    return { floor: "#6d5a44", fits };
  }
  if (b.kind === "farmhouse") {
    // one room under the beams (the door in the north wall, middle): the living room west of the
    // door — books by it, the sofa, a rug and a low table, an armchair, the fireplace on the south
    // wall; the kitchen east — the counter and stove along the east wall, the fridge, a table and
    // chairs; a bed, a nightstand and a wardrobe in the south-east corner
    f("bookshelf", x0 + 0.4, z0 + 0.15, 2.8, 0.5, 2.0);
    f("sofa", x0 + 0.2, z0 + 2.5, 1.0, 3.2, 0.85);
    f("rug", x0 + 1.4, z0 + 2.2, 3.6, 4.6, 0.02, false);
    f("coffee", x0 + 2.0, z0 + 3.3, 1.2, 1.6, 0.45);
    f("armchair", x0 + 3.8, z0 + 6.4, 1.1, 1.1, 0.9);
    f("fireplace", x0 + 1.3, z1 - 0.8, 2.4, 0.8, 1.6);
    f("counter", x1 - 0.9, z0 + 1, 0.8, 4, 0.95);
    f("stove", x1 - 0.9, z0 + 5, 0.8, 0.9, 0.95);
    f("fridge", x1 - 1, z0 + 6.2, 0.9, 0.9, 2.0);
    f("table", x0 + 8.5, z0 + 3, 1.6, 1.6, 0.8);
    f("chair", x0 + 7.6, z0 + 3.45, 0.7, 0.7, 0.9, false);
    f("chair", x0 + 10.3, z0 + 3.45, 0.7, 0.7, 0.9, false);
    f("bed", x1 - 2.5, z1 - 3.1, 2.2, 2.9, 0.6);
    f("nightstand", x1 - 3.1, z1 - 1.0, 0.5, 0.5, 0.6);
    f("wardrobe", x0 + 8.4, z1 - 0.7, 1.6, 0.6, 2.0);
    return { floor: "#8a6a4a", fits };
  }
  // (the skate hall: its ramps are the skate's pieces, skate/parks.ts; only the pro shop's counter fitted, east of
  // the door — drawn with the hall, tools/art/skate-parks)
  if (b.key === SKATE_HALL.key) {
    f("counter", SKATE_SHOP.x, SKATE_SHOP.z, SKATE_SHOP.w, SKATE_SHOP.d, SKATE_SHOP.h);
    return { floor: "#8e8b85", fits };
  }
  if (b.kind === "gatehouse") {
    f("desk", x1 - 1.2, z0 + 0.8, 0.9, z1 - z0 - 1.6, 0.8);
    f("screens", x1 - 1.0, z0 + 1.6, 0.4, 2.4, 1.3, false);
    // the guards' locker against the north wall (docs/plan/30-the-dark.md: a revolver in it)
    f("locker", x0 + 1, z0 + 0.15, 1, 0.55, 1.9);
    return { floor: "#8f8b83", fits };
  }
  // the market: shelves in rows, the till by the door, the fridges down a side
  for (const z of [z0 + 5, z0 + 8.5, z0 + 12]) {
    f("shelf", x0 + 2, z, xm - 1.2 - (x0 + 2), 1, 1.8);
    f("shelf", xm + 1.2, z, x1 - 3 - (xm + 1.2), 1, 1.8);
  }
  f("till", x0 + 1.5, z0 + 1.5, 3, 1.2, 1.0);
  f("fridge", x1 - 1.2, z0 + 3, 1, z1 - z0 - 5, 2.4);
  return { floor: "#d8d2c4", fits };
}
export const INSIDES: Inside[] = [];
const insideBy = new Map<string, Inside>();
/** The inside of a building you walk into (not the stored ones), or null. */
/** How tall a building's walls stand over its ground (shapes/grounds.ts `shell`'s H: a test keeps
 *  them the same) — the ones you walk into and the blocks; a house's own is its look's, not here. */
export function wallsHigh(b: Building): number {
  if (b.key === SKATE_HALL.key) return SKATE_HALL.walls;
  // (plan 110: a kit building's eaves, its layout's)
  const L = layoutOf(b);
  if (L) return L.eave;
  switch (b.kind) {
    case "gatehouse":
      return 2.6;
    case "boathouse":
      return 3.2;
    case "shed":
      return 4;
    case "church":
      return 6;
    case "barn":
      return 5.2;
    case "farmhouse":
      return 6.2;
    case "warehouse":
      return SKATE_HALL.walls;
    default:
      return b.floors * 3.8 + 0.8;
  }
}

export function insideOf(b: Building): Inside | null {
  return insideBy.get(b.key) ?? null;
}
// the tiles their solid furniture stands on; their walls' edges
const FIT_TILES = new Set<string>();
const WALL_EDGES = new Set<string>();
function layInsides() {
  INSIDES.length = 0;
  // (plan 111: every kit building that can be walked into is, empty inside unless it's furnished — `enter`; the
  // rest as before, walked into when they're furnished)
  for (const b of BUILDINGS) {
    if (b.stored || b.kind === "hq") continue;
    const kit = isKit(b.kind) && !!layoutOf(b);
    if (kit ? !KINDS[b.kind as keyof typeof KINDS].enter : !b.enter) continue;
    const fy = kit ? Math.max(0, layoutOf(b)?.door.y ?? 0) : 0;
    // (plan 112: a kit building's inside is its space, the structure's — its furniture things there, not fits)
    const furnished = b.enter && !kit ? fitsOf(b) : { floor: emptyFloor(b), fits: [] };
    INSIDES.push({ b, door: doorOf(b), fy, ...furnished, ...(kit ? { space: true } : {}) });
  }
  insideBy.clear();
  for (const i of INSIDES) insideBy.set(i.b.key, i);
  FIT_TILES.clear();
  WALL_EDGES.clear();
  for (const i of INSIDES) {
    for (const f of i.fits)
      if (f.solid)
        for (let z = Math.floor(f.z); z < Math.ceil(f.z + f.d); z++)
          for (let x = Math.floor(f.x); x < Math.ceil(f.x + f.w); x++) FIT_TILES.add(`${x},${z}`);
    const { b, door } = i;
    const open = (dir: "h" | "v", at: number, u: number) =>
      door.dir === dir && door.at === at && u >= door.from && u < door.to;
    for (let x = b.x0; x < b.x1; x++) for (const z of [b.z0, b.z1]) if (!open("h", z, x)) WALL_EDGES.add(`h${x},${z}`);
    for (let z = b.z0; z < b.z1; z++) for (const x of [b.x0, b.x1]) if (!open("v", x, z)) WALL_EDGES.add(`v${x},${z}`);
  }
  // the bus shelter's glass: its back (north) and its sides, open to the street (shapes/grounds.ts)
  for (const b of BUILDINGS)
    if (b.kind === "shelter") {
      for (let x = b.x0; x < b.x1; x++) WALL_EDGES.add(`h${x},${b.z0}`);
      for (let z = b.z0; z < b.z1 - 1; z++) for (const x of [b.x0, b.x1]) WALL_EDGES.add(`v${x},${z}`);
    }
  // the fences, thin as they're drawn (docs/plan/50-the-volume.md: their physics a 0.12 wall on the
  // line): the company's, open at its gate as drawn (x −43…−28, the gatehouse's stretch too); the
  // Kart Park's, open at its gate
  {
    const line = (ax: number, az: number, bx: number, bz: number, open: (x: number, z: number) => boolean) => {
      if (az === bz)
        for (let x = Math.min(ax, bx); x < Math.max(ax, bx); x++) {
          if (!open(x + 0.5, az)) WALL_EDGES.add(`h${x},${az}`);
        }
      else
        for (let z = Math.min(az, bz); z < Math.max(az, bz); z++) {
          if (!open(ax, z + 0.5)) WALL_EDGES.add(`v${ax},${z}`);
        }
    };
    for (let i = 0; i < FENCE.length; i++) {
      const [ax, az] = FENCE[i];
      const [bx, bz] = FENCE[(i + 1) % FENCE.length];
      line(ax, az, bx, bz, (x, z) => z === GATE.z && x > GATE.x - 3 && x < GATE.x + 12);
    }
    if (KART_LAND) {
      const F = KART_FENCE;
      const G = KART_GATE;
      const corners: P[] = [
        [F.x0, F.z0],
        [F.x1, F.z0],
        [F.x1, F.z1],
        [F.x0, F.z1],
      ];
      for (let i = 0; i < 4; i++)
        line(...corners[i], ...corners[(i + 1) % 4], (x, z) => z === G.z && Math.abs(x - G.x) < G.w / 2);
    }
  }
}
layInsides();
/** A wall on an edge (building coords: h the north edge of tile (x, z), v the west). */
export function wallEdgeAt(dir: "h" | "v", x: number, z: number): boolean {
  return WALL_EDGES.has(`${dir}${x},${z}`);
}

/** The room or the place at (x, z) (building coords): inside a building you walk
 *  into, its room; out on the land, the place's name (one room for hearing). */
export function placeAt(x: number, z: number): { key: string; name: string; private: boolean; b?: Building } {
  for (const bd of nearBuildings(x, z)) {
    const i = insideOf(bd);
    if (i && x >= bd.x0 && x < bd.x1 && z >= bd.z0 && z < bd.z1)
      return { key: `grounds-${bd.key}`, name: bd.name, private: true, b: bd };
  }
  const name = (): string => {
    if (x >= PLAZA.x0 && x < PLAZA.x1 && z >= PLAZA.z0 && z < PLAZA.z1) return "The square";
    if (x >= CORN.x0 && x < CORN.x1 && z >= CORN.z0 && z < CORN.z1) return "The cornfield";
    if (x >= FARM.x0 && x < FARM.x1 && z >= FARM.z0 && z < FARM.z1) return "The farm";
    if (((x - POND.cx) / POND.rx) ** 2 + ((z - POND.cz) / POND.rz) ** 2 < 1.4) return "The pond";
    if (Math.hypot(x - CLEARING.x, z - CLEARING.z) < CLEARING.r) return "The clearing";
    if (KART_LAND && x >= KART_FENCE.x0 && x < KART_FENCE.x1 && z >= KART_FENCE.z0 && z < KART_FENCE.z1)
      return "Yutopia Kart Park";
    if (KART_LAND && (rectDist(KART_CARPARK, x, z) < 2 || Math.hypot(x - KART_TURN.x, z - KART_TURN.z) < KART_TURN.r))
      return "The Kart Park's car park";
    const near = nearLines(x, z);
    const r = near.get(RIVER_F);
    if (r && r.d < RIVER.w / 2 + 2) return "The river";
    const v = near.get(RAVINE_F);
    if (v && v.d < RAVINE.w / 2 + 1) return "The ravine";
    let best: { d: number; w: Way } | null = null;
    for (const [f, n] of near) {
      if (f >= WAYS.length) continue;
      const w = WAYS[f];
      if (n.d < w.w / 2 + 2.5 && (!best || n.d < best.d)) best = { d: n.d, w };
    }
    if (best) return best.w.name;
    if (x > TOWN.x0 && x < TOWN.x1 && z > TOWN.z0 && z < TOWN.z1) return "The town";
    if (inLawn(x, z) < 1) return "The lawn";
    return "The woods";
  };
  return { key: "outdoors", name: name(), private: false };
}

/** Rooms and places round a building's ground floor (shared map.ts setAreasBeyond). */
export function groundsAreaAt(map: MapDef, x: number, y: number): AreaDef | null {
  if ((map.floor ?? 0) !== 0 || !map.levels?.length) return null;
  const { x: ox, y: oy } = worldShift(map);
  const p = placeAt(x + ox, y + oy);
  if (p.b)
    return {
      key: p.key,
      name: p.name,
      kind: "private",
      x: p.b.x0 - ox,
      y: p.b.z0 - oy,
      w: p.b.x1 - p.b.x0,
      h: p.b.z1 - p.b.z0,
    };
  const L = landBounds();
  return {
    key: p.key,
    name: p.name,
    kind: "open",
    x: L.x0 - ox,
    y: L.z0 - oy,
    w: L.x1 - L.x0,
    h: L.z1 - L.z0,
  };
}

// ── life (phase 6): what moves on the Grounds, driven by the server ──────────
// A route is a line of points a tile apart. The night guard walks the fence, inside it. (Plan 143: the visitor's
// car, the shuttle and the long road's bus and traffic, which drove themselves along routes made here, are gone: cast
// NPCs drive the roads' lanes now — car/lanes.ts.)

export interface Route {
  pts: P[];
  s: number[]; // the distance along it to each point
  len: number;
}
/** A route through `pts` (each one's distance along it counted). */
export function routeOf(pts: P[]): Route {
  const s = [0];
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, s, len: s[s.length - 1] };
}
/** Where `s` along `r` is, and its heading there (radians, atan2 of z, x). */
export function along(r: Route, s: number): { x: number; z: number; a: number } {
  const t = Math.max(0, Math.min(r.len, s));
  let lo = 0;
  let hi = r.s.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (r.s[m] <= t) lo = m;
    else hi = m;
  }
  const k = (t - r.s[lo]) / Math.max(1e-6, r.s[hi] - r.s[lo]);
  const [ax, az] = r.pts[lo];
  const [bx, bz] = r.pts[hi];
  // (the heading from a little behind to a little ahead: corners turn, not snap)
  const b = r.pts[Math.max(0, lo - 2)];
  const f = r.pts[Math.min(r.pts.length - 1, hi + 2)];
  return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, a: Math.atan2(f[1] - b[1], f[0] - b[0]) };
}
// straight between points, a tile apart
function straight(pts: P[]): P[] {
  const out: P[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
    for (let j = 0; j < n; j++) out.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
/** The night guard's round: the fence, three tiles inside it. */
export const GUARD_ROUND: Route = (() => {
  const [x0, z0, x1, z1] = [-397, -357, 217, 167];
  return routeOf(
    straight([
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
      [x0, z0],
    ]),
  );
})();

// ── keys and anchors (docs/plan/53-the-god-mode.md, phase 1) ────────────────
// Every generated thing on the Grounds has a key that stays its own whatever is edited round it
// (a way's and a building's own key, a lamp's way and its place along it, a tree's cell), so an
// edit can move or take away that one thing. Anchored ones are what other features hang on:
// god mode can't move or remove them, and the land in an anchored area stays as generated.

/** A tree's key: its 3.2 m cell (treesIn puts one tree at most in each). */
export function treeKey(t: { x: number; z: number }): string {
  return `tree:${Math.floor(t.x / TREE_CELL)},${Math.floor(t.z / TREE_CELL)}`;
}
export type GroundsThingKind =
  | "way"
  | "building"
  | "lamp"
  | "street"
  | "snowpole"
  | "fence"
  | "gwall"
  | "landmark"
  | "scarecrow"
  | "town-car"
  | "tractor"
  | "field"
  | "water"
  | "park";
export interface GroundsThing {
  key: string;
  kind: GroundsThingKind;
  x: number;
  z: number;
}
let things: GroundsThing[] | null = null;
/** Every generated thing but the trees (they're per chunk: treesIn, treeKey), with its key. */
export function groundsThings(): GroundsThing[] {
  if (things) return things;
  const mid = (r: { x0: number; z0: number; x1: number; z1: number }) => ({
    x: (r.x0 + r.x1) / 2,
    z: (r.z0 + r.z1) / 2,
  });
  const t = (key: string, kind: GroundsThingKind, p: { x: number; z: number }): GroundsThing => ({
    key,
    kind,
    x: p.x,
    z: p.z,
  });
  things = [
    ...WAYS.map((w) => t(`way:${w.key}`, "way", { x: w.line[0][0], z: w.line[0][1] })),
    ...BUILDINGS.map((b) => t(`building:${b.key}`, "building", mid(b))),
    ...LAMPS.map((l) => t(l.key, "lamp", l)),
    ...STREET.map((s) => t(s.key, "street", s)),
    ...SNOW_POLES.map((p) => t(p.key, "snowpole", p)),
    t("fence:company", "fence", { x: GATE.x, z: GATE.z }),
    t("landmark:tower", "landmark", TOWER),
    t("landmark:statue", "landmark", STATUE),
    t("landmark:bench", "landmark", BENCH),
    ...SCARECROWS.map((c, i) => t(`scarecrow:${i}`, "scarecrow", c)),
    ...TOWN_CARS.map((c, i) => t(`town-car:${i}`, "town-car", c)),
    t("tractor", "tractor", TRACTOR),
    t("field:corn", "field", mid(CORN)),
    t("water:pond", "water", { x: POND.cx, z: POND.cz }),
    t("water:river", "water", { x: RIVER.line[0][0], z: RIVER.line[0][1] }),
    t("water:ravine", "water", { x: RAVINE.line[0][0], z: RAVINE.line[0][1] }),
    ...(KART_LAND ? [t("park:kart", "park", KART_PARK)] : []),
  ];
  return things;
}
/** What other features hang on, and why (key → why). God mode can't move or remove these. */
export const ANCHORED: Readonly<Record<string, string>> = {
  "building:hq": "The HQ: its floors are the stored map, its lifts and stairs, everyone's arrival",
  "building:east": "The east block: its ground floor is the stored map's",
  "building:south": "The south block: its ground floor is the stored map's",
  "building:gatehouse": "The gatehouse: its locker gives the first revolver; the night guard keeps it",
  "building:gas": "The gas station: its pumps and forecourt",
  "building:motors": "Motors, the car dealer: its forecourt, the collection bay",
  "building:depot": "The depot: Transport hires at its window, its vehicles live in its yard — move it with Depots",
  "building:station": "The police station: Police hires at its desk, the cell, its patrol cars live in its lot",
  "building:chopshop": "The chop shop: cars stolen to order are delivered to its yard, the fence stands at its door",
  "building:siteoffice": "The builders' yard's site office: Builder hires at its door",
  "building:sawmill": "The builders' yard's sawmill: logs are sawn into planks before its door",
  "building:hall": "The town hall: a town car's home",
  "building:hotel": "The hotel: a town car's home",
  "building:skatehall": "The skate hall: its ramps are laid out in it (skate/parks.ts)",
  "way:driveway": "The driveway: the shuttle's and the visitors' way in, the lot's mouth",
  "way:road": "The county road: the shuttle's and the visitors' way",
  "way:main": "Main Street: the shuttle's stop in town",
  "way:kart-road": "The Kart Park's road in",
  "fence:company": "The company's fence: the guard walks it, the gate is on it",
  tractor: "The farm's tractor: driven, its home by the barn",
  "park:kart": "The Kart Park: its circuits, paddock and bowl (the track changer's)",
  "water:pond": "Water stays as it is for now (plan 53, open question 4)",
  "water:river": "Water stays as it is for now (plan 53, open question 4)",
  "water:ravine": "Water stays as it is for now (plan 53, open question 4)",
  ...Object.fromEntries(TOWN_CARS.map((_, i) => [`town-car:${i}`, "A town car: someone's, kept at its home"])),
};
/** Where the land stays as generated: no sculpting, painting or building there. */
type AnchoredArea = { key: string; why: string; x0: number; z0: number; x1: number; z1: number };
const FIXED_AREAS: readonly AnchoredArea[] = [
  { key: "area:campus", why: "The campus: the HQ, its blocks and the parking lot", ...SITE },
  ...(KART_LAND ? [{ key: "area:kart", why: "The Kart Park and its road in", ...KART_GROUND }] : []),
  ...BUILDINGS.filter((b) => ANCHORED[`building:${b.key}`] && b.key !== TOWN_DEPOT.key).map((b) => ({
    key: `area:${b.key}`,
    why: ANCHORED[`building:${b.key}`],
    x0: b.x0 - 2,
    z0: b.z0 - 2,
    x1: b.x1 + 2,
    z1: b.z1 + 2,
  })),
  { key: "area:forecourt", why: "Motors' forecourt", ...MOTORS.yard },
  { key: "area:station-lot", why: "The police station's lot: its patrol cars' bays", ...STATION.lot },
  { key: "area:chop-yard", why: "The chop shop's yard: where cars to order are delivered", ...CHOP_SHOP.yard },
  {
    key: "area:builders-yard",
    why: "The builders' yard: its log pile, the saw",
    x0: BUILDERS_YARD.x0,
    z0: BUILDERS_YARD.z0,
    x1: BUILDERS_YARD.x1,
    z1: BUILDERS_YARD.z1,
  },
  {
    key: "area:skatepark",
    why: "The outdoor skate park: its ramps are laid out on it (skate/parks.ts)",
    ...SKATE_YARD,
  },
];
/** Where the land stays as generated: the fixed ones, and (plan 156) each depot's shed and yard where it's laid. */
export const ANCHORED_AREAS: AnchoredArea[] = [];
function layAnchored() {
  ANCHORED_AREAS.length = 0;
  ANCHORED_AREAS.push(...FIXED_AREAS);
  for (const k of DEPOTS) {
    const why = k.key === TOWN_DEPOT.key ? ANCHORED["building:depot"] : `${k.name ?? "A depot"}: move it with Depots`;
    ANCHORED_AREAS.push(
      { key: `area:${k.key}`, why, x0: k.x0 - 2, z0: k.z0 - 2, x1: k.x1 + 2, z1: k.z1 + 2 },
      { key: `area:${k.key}-yard`, why: `${why} (its yard)`, ...k.yard },
    );
  }
}
layAnchored();
/** The anchored area at (x, z), or null; past the world's edge counts as one. */
export function anchoredAt(x: number, z: number): { key: string; why: string } | null {
  if (beyond(x, z) > 0) return { key: "area:edge", why: "Past the world's edge: scenery" };
  return ANCHORED_AREAS.find((a) => x >= a.x0 && x < a.x1 && z >= a.z0 && z < a.z1) ?? null;
}

/** (plan 156) How much a depot's ground may rise and fall over its shed and yard (m). */
const DEPOT_STEEP = 3;
/** (plan 156) Why a depot can't lie where it is (null: it can): its shed and yard in the world, on no ground that stays
 *  as it is but its own, the shed on no way, on no building (`plots`: the buildings there are — its own shed among them
 *  is left out), on no other depot. God mode's ghost and the publish check both ask it. */
export function depotFault(
  k: DepotKit,
  plots: readonly (Rect & { key?: string; name?: string })[],
  depots: readonly DepotKit[],
  inWorld: (x: number, z: number) => boolean = (x, z) => beyond(x, z) === 0,
  lots: readonly HomeLotDef[] = HOME_LOTS,
): string | null {
  const r = k.span;
  for (const [x, z] of [
    [r.x0, r.z0],
    [r.x1, r.z0],
    [r.x0, r.z1],
    [r.x1, r.z1],
    [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2],
  ]) {
    if (!inWorld(x, z)) return "past the world's edge";
    const a = anchoredAt(x, z);
    if (a && a.key !== `area:${k.key}` && a.key !== `area:${k.key}-yard`)
      return `on ground that stays as it is (${a.why})`;
  }
  const across = wayOver({ x0: k.x0, z0: k.z0, x1: k.x1, z1: k.z1 });
  if (across) return `its shed on ${across}`;
  // (dry, and flat enough for its yard: its vans park on it — level it first with the Land tool)
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let x = r.x0; x <= r.x1; x += 3)
    for (let z = r.z0; z <= r.z1; z += 3) {
      if (waterAt(x, z)) return "in the water";
      const h = terrainAt(x, z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  if (hi - lo > DEPOT_STEEP) return `on ground too steep (${(hi - lo).toFixed(1)} m up and down: level it first)`;
  const over = plots.find((b) => b.key !== k.key && b.x0 < r.x1 && r.x0 < b.x1 && b.z0 < r.z1 && r.z0 < b.z1);
  if (over) return `on top of ${over.name ?? "another building"}`;
  const other = depots.find(
    (q) => q.key !== k.key && q.span.x0 < r.x1 && r.x0 < q.span.x1 && q.span.z0 < r.z1 && r.z0 < q.span.z1,
  );
  if (other) return `on top of ${other.name ?? "the depot"}`;
  const lot = lots.find((l) => l.x0 < r.x1 && r.x0 < l.x1 && l.z0 < r.z1 && r.z0 < l.z1);
  return lot ? `on a home lot (${lot.name})` : null;
}

/** (plan 130) Why a home lot can't lie where it is on the Grounds — any of it on ground that stays as it is, past the
 *  world's edge, on a way — or null. God mode's ghost and the publish check both ask it. */
export function lotGroundWhy(
  d: { x0: number; z0: number; x1: number; z1: number },
  past: (x: number, z: number) => boolean = (x, z) => beyond(x, z) > 0,
): string | null {
  const a = ANCHORED_AREAS.find((q) => d.x0 < q.x1 && d.x1 > q.x0 && d.z0 < q.z1 && d.z1 > q.z0);
  if (a) return `on ground that stays as it is (${a.why})`;
  const corners = [
    [d.x0, d.z0],
    [d.x1, d.z0],
    [d.x1, d.z1],
    [d.x0, d.z1],
  ];
  if (corners.some(([x, z]) => past(x, z))) return "past the world's edge";
  const w = wayOver(d);
  return w ? `on ${w}` : null;
}

// ── laying god mode's edits (docs/plan/53-the-god-mode.md § B) ──────────────
/** How many times edits were laid here: what's made from the Grounds once and kept (the solids'
 *  buckets, the GPS's graph) makes itself again when this moves. */
export let editsVersion = 0;
/** The edits laid now. */
export function editsNow(): GroundsEdits {
  return EDITS;
}
type Rect = { x0: number; z0: number; x1: number; z1: number };
/** What's on the Grounds now, each thing's look as a string and the ground it reaches. */
function sigs(): Map<string, { sig: string; r: Rect }> {
  const out = new Map<string, { sig: string; r: Rect }>();
  const around = (x: number, z: number, pad: number): Rect => ({ x0: x - pad, z0: z - pad, x1: x + pad, z1: z + pad });
  for (const w of WAYS) {
    const xs = w.line.map((p) => p[0]);
    const zs = w.line.map((p) => p[1]);
    // (30 round: its verges eased in, the trees and lamps cleared, a way joined to it levelled)
    out.set(`way:${w.key}`, {
      sig: JSON.stringify([w.kind, w.w, w.pave, w.pts, w.closed, w.lamps]),
      r: { x0: Math.min(...xs) - 30, z0: Math.min(...zs) - 30, x1: Math.max(...xs) + 30, z1: Math.max(...zs) + 30 },
    });
  }
  // (12 round: its pad eased in, the trees cleared, its door's street things)
  for (const b of BUILDINGS)
    out.set(`building:${b.key}`, {
      sig: JSON.stringify(b),
      r: { x0: b.x0 - 12, z0: b.z0 - 12, x1: b.x1 + 12, z1: b.z1 + 12 },
    });
  for (const l of LAMPS) out.set(l.key, { sig: `${l.kind} ${l.x} ${l.z} ${l.ry}`, r: around(l.x, l.z, 3) });
  // (plan 156: a depot — its yard's trees cleared; plan 157: its paved way in as far as it can reach, 24 m out, the
  // trees cleared 4 m round that, and its pylon — outside its yard's fence when a street's at its gate)
  for (const k of DEPOTS) {
    const a = depotPoint(k, DEPOT_SPAN.x0 - 4, DEPOT_SPAN.z0);
    const b = depotPoint(k, DEPOT_SPAN.x1, DEPOT_YARD.z1 + 28);
    out.set(`depot:${k.key}`, {
      sig: JSON.stringify([k.x, k.z, k.face]),
      r: {
        x0: Math.min(a[0], b[0]) - 6,
        z0: Math.min(a[1], b[1]) - 6,
        x1: Math.max(a[0], b[0]) + 6,
        z1: Math.max(a[1], b[1]) + 6,
      },
    });
  }
  // (plan 130: a home lot — its pad eased in, its trees cleared, its sign and stakes)
  for (const l of HOME_LOTS)
    out.set(`homelot:${l.key}`, {
      sig: JSON.stringify(l),
      r: { x0: l.x0 - 10, z0: l.z0 - 10, x1: l.x1 + 10, z1: l.z1 + 10 },
    });
  // (a piece of grown land: its drawn land and the ridges round it, 300 out — its start height and
  // side in its look: they're read from the land it meets, another piece's added beside it too)
  for (const g of grownNow())
    out.set(`land:${g.def.key}`, {
      sig: JSON.stringify([g.def, g.y, g.from]),
      r: { x0: g.def.x0 - 300, z0: g.def.z0 - 300, x1: g.def.x1 + 300, z1: g.def.z1 + 300 },
    });
  for (const t of STREET) {
    const sig = `${t.kind} ${t.x} ${t.z} ${t.ry} ${t.s ?? ""} ${t.text ?? ""} ${t.pts ? JSON.stringify(t.pts) : ""} ${t.h ?? ""}`;
    const r = t.pts
      ? {
          x0: Math.min(...t.pts.map((p) => p[0])) - 3,
          z0: Math.min(...t.pts.map((p) => p[1])) - 3,
          x1: Math.max(...t.pts.map((p) => p[0])) + 3,
          z1: Math.max(...t.pts.map((p) => p[1])) + 3,
        }
      : around(t.x, t.z, 3 * (t.s ?? 1) + (THING_SPAN[t.kind] ?? 0));
    out.set(t.key, { sig, r });
  }
  for (const p of SNOW_POLES) out.set(p.key, { sig: `${p.x} ${p.z} ${p.ry}`, r: around(p.x, p.z, 1) });
  // (a bridge: its stretch and its look; the land at its ends and under it, its verges eased in — 30 round)
  for (const b of BRIDGES) {
    const xs = b.w.line.slice(b.a, b.b + 1).map((p) => p[0]);
    const zs = b.w.line.slice(b.a, b.b + 1).map((p) => p[1]);
    out.set(`bridge:${b.key}`, {
      sig: JSON.stringify([b.w.key, b.a, b.b, b.style, b.colour, b.rails, b.piers]),
      r: { x0: Math.min(...xs) - 30, z0: Math.min(...zs) - 30, x1: Math.max(...xs) + 30, z1: Math.max(...zs) + 30 },
    });
  }
  return out;
}
// (each grid decoded from its string kept with it: a grid the next edits have the same string for isn't decoded again
// — a publish's brushed land decoded whole was ~1 ms of the frame it's laid in: docs/plan/122)
const decodedFrom = new WeakMap<Map<number, unknown>, Map<number, string>>();
function decode<T>(into: Map<number, T>, grids: Record<string, string> | undefined, f: (s: string) => T | null) {
  const from = decodedFrom.get(into) ?? new Map<number, string>();
  decodedFrom.set(into, from);
  const keep = new Set<number>();
  for (const [k, s] of Object.entries(grids ?? {})) {
    const [cx, cz] = k.split(",").map(Number);
    if (!Number.isInteger(cx) || !Number.isInteger(cz)) continue;
    const ck = chunkKey(cx, cz);
    if (from.get(ck) === s && into.has(ck)) {
      keep.add(ck);
      continue;
    }
    const g = f(s);
    if (!g) continue;
    into.set(ck, g);
    from.set(ck, s);
    keep.add(ck);
  }
  for (const ck of [...into.keys()])
    if (!keep.has(ck)) {
      into.delete(ck);
      from.delete(ck);
    }
}
// (what's on the Grounds as the edits laid last left it: the next's "before")
let sigsNow: ReturnType<typeof sigs> | null = null;
/** Lay these edits over the generated Grounds (in place of the ones laid before) and give back
 *  the chunks that changed: they're dropped here, to be made again when next asked. The same on
 *  the server and every client, so they agree. */
export function applyEdits(next: GroundsEdits): [number, number][] {
  const before = sigsNow ?? sigs();
  const was = EDITS;
  EDITS = next;
  decode(lifts, next.height, (s) => decodeHeights(s, LIFT_N * LIFT_N));
  decode(paints, next.paint, (s) => decodeBytes(s, CHUNK * CHUNK));
  decode(treeMasks, next.trees, (s) => decodeBytes(s, 100));
  layLand();
  layWays();
  layDepots();
  layAnchored();
  layBuildings();
  layHomeLots();
  layIndex();
  layLevels();
  layLamps();
  layStreet();
  laySnowPoles();
  layThings();
  layDecks();
  layInsides();
  things = null;
  // what changed: a thing whose look did, where it was and where it is
  const after = sigs();
  sigsNow = after;
  const dirty = new Map<number, [number, number]>();
  const add = (cs: [number, number][]) => {
    for (const c of cs) dirty.set(chunkKey(c[0], c[1]), c);
  };
  for (const [k, a] of after) {
    const b = before.get(k);
    if (b?.sig === a.sig) continue;
    add(chunksOver(a.r, 0));
    if (b) add(chunksOver(b.r, 0));
  }
  for (const [k, b] of before) if (!after.has(k)) add(chunksOver(b.r, 0));
  // a grid that changed: its chunk and those round it (its slopes reach them; a tree cell's
  // chunk can be the next one's)
  for (const f of ["height", "paint", "trees"] as const) {
    const o = was[f] ?? {};
    const n = next[f] ?? {};
    for (const k of new Set([...Object.keys(o), ...Object.keys(n)]))
      if (o[k] !== n[k]) {
        const [cx, cz] = k.split(",").map(Number);
        if (Number.isInteger(cx) && Number.isInteger(cz))
          add(
            chunksOver(
              { x0: cx * CHUNK, z0: cz * CHUNK, x1: cx * CHUNK + CHUNK - 1, z1: cz * CHUNK + CHUNK - 1 },
              CHUNK,
            ),
          );
      }
  }
  const list = [...dirty.values()];
  drop(list);
  layoutVersion++;
  editsVersion++;
  for (const f of changed) f(list, "edits");
  return list;
}

// ── the rule book (docs/plan/53-the-god-mode.md § A): what edits may do ─────
/** The building kinds god mode puts down, and how big each may be (m a side). */
export const PREFABS: Partial<Record<BuildingKind, { min: number; max: number; floors: number; minFloors: number }>> =
  Object.fromEntries(
    KIT_KINDS.map((k) => [
      k,
      { min: KINDS[k].min, max: KINDS[k].max, floors: KINDS[k].floors[1], minFloors: KINDS[k].floors[0] },
    ]),
  );
/** Why a building's look (its style, its colours, walked into or not) isn't one god mode allows, or null. */
function lookFault(d: Partial<Building> & { kind: BuildingKind }): string | null {
  if (!isKit(d.kind)) return null;
  const kd = KINDS[d.kind];
  if (d.style !== undefined && !kd.styles.some((s) => s.id === d.style)) return "not one of its kind's styles";
  if (d.colours !== undefined) {
    if (typeof d.colours !== "object" || d.colours === null) return "its colours";
    const st = styleOf({ ...(d as Building), x0: d.x0 ?? 0, z0: d.z0 ?? 0 });
    const pal = PALETTES[st?.pal ?? "clapboard"] as { walls: string[]; trim: string[]; roof: string[]; door: string[] };
    for (const [k, v] of Object.entries(d.colours)) {
      const allowed = (pal as Record<string, string[]>)[k];
      if (!allowed) return `no colour ${k}`;
      if (v !== undefined && !allowed.includes(v as string)) return `not one of its style's ${k} colours`;
    }
  }
  if (d.enter && !kd.enter) return `a ${kd.name.toLowerCase()} isn't walked into`;
  return null;
}
/** A boulder's or a planter's size, times its own; a sign's words; a fence's longest run (m). */
export const THING_SIZE = { min: 0.5, max: 2 };
export const SIGN_TEXT = 40;
export const FENCE_RUN = 60;
/** A fence's line: a sample every metre along its runs (straight). */
export function fenceLine(pts: P[]): P[] {
  const out: P[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1];
    const [bx, bz] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  return out;
}
export const EDIT_LIMITS = {
  bytes: 6_000_000,
  ways: 400,
  buildings: 300,
  things: 20_000,
  lift: 30,
  wayPts: 64,
} as const;
const WAY_KINDS: WayKind[] = ["driveway", "road", "street", "trail", "walk"];
const THING_KINDS = new Set<string>([
  "lamp-cobra",
  "lamp-town",
  "lamp-lone",
  "lamp-porch",
  "hydrant",
  "bin",
  "newsbox",
  "pole",
  "bench",
  "stop",
  "streetsign",
  "postbox",
  "shelter",
  "atm",
  "teller",
  "snowpole",
  "boulder",
  "planter",
  "sign",
  "fence",
  "gwall",
  "pk_rail",
  "pk_rail_long",
  "pk_wall",
  "pk_wall_tall",
  "pk_pole",
  "pk_pole_tall",
]);
/** What's wrong with a set of edits (none: it may be laid), each a line an admin can read. The
 *  world server's say before a publish; the god mode ghost's, as they edit. */
export function checkEdits(e: GroundsEdits): string[] {
  const out: string[] = [];
  const no = (s: string) => out.length < 50 && out.push(s);
  // (the world as this draft has it: the land that's always there and its pieces grown — docs/plan/69)
  const draftLand = [...FIXED_LAND, ...growDefs(e).map(growRegion)];
  const inWorld = (x: number, z: number) => Number.isFinite(x) && Number.isFinite(z) && beyondOf(draftLand, x, z) === 0;
  const draftChunk = (cx: number, cz: number) =>
    draftLand.some((r) => {
      const d = r.drawn;
      const x = cx * CHUNK;
      const z = cz * CHUNK;
      return x >= Math.floor(d.x0 / CHUNK) * CHUNK && x < d.x1 && z >= Math.floor(d.z0 / CHUNK) * CHUNK && z < d.z1;
    });
  const anchoredHere = (x: number, z: number) => {
    const a = anchoredAt(x, z);
    return a && a.key !== "area:edge" ? a : null;
  };
  if (JSON.stringify(e).length > EDIT_LIMITS.bytes) no(`Too big: at most ${EDIT_LIMITS.bytes / 1e6} MB`);
  // the grids: a chunk that's there, the right size, nothing on anchored ground
  const grid = (
    name: "height" | "paint" | "trees",
    n: number,
    per: number,
    ok: (v: number) => boolean,
    decode: (s: string) => ArrayLike<number> | null,
  ) => {
    for (const [k, s] of Object.entries(e[name] ?? {})) {
      const [cx, cz] = k.split(",").map(Number);
      if (!Number.isInteger(cx) || !Number.isInteger(cz) || !(isLandChunk(cx, cz, CHUNK) || draftChunk(cx, cz))) {
        no(`${name} ${k}: not a chunk of the Grounds`);
        continue;
      }
      const g = typeof s === "string" ? decode(s) : null;
      if (!g || g.length !== n) {
        no(`${name} ${k}: not ${n} values`);
        continue;
      }
      const side = Math.round(Math.sqrt(n));
      for (let i = 0; i < n; i++) {
        if (!g[i]) continue;
        if (!ok(g[i])) {
          no(`${name} ${k}: ${g[i]} is out of bounds`);
          break;
        }
        const x = cx * CHUNK + ((i % side) + 0.5) * per;
        const z = cz * CHUNK + (Math.floor(i / side) + 0.5) * per;
        const a = anchoredHere(x, z) ?? (inWorld(x, z) ? null : { why: "Past the world's edge" });
        if (a) {
          no(`${name} ${k}: on ground that stays as it is (${a.why})`);
          break;
        }
      }
    }
  };
  grid(
    "height",
    LIFT_N * LIFT_N,
    0.5,
    (v) => Math.abs(v) <= EDIT_LIMITS.lift * 100,
    (s) => decodeHeights(s, LIFT_N * LIFT_N),
  );
  grid(
    "paint",
    CHUNK * CHUNK,
    1,
    (v) => v >= 1 && v <= SURFACES.length,
    (s) => decodeBytes(s, CHUNK * CHUNK),
  );
  grid(
    "trees",
    100,
    TREE_CELL,
    (v) => v >= 1 && v <= TREE_MASK.bare,
    (s) => decodeBytes(s, 100),
  );
  // what's anchored: not moved, not taken away (the shuttle's ways: wider, lit, no more)
  const touched = (prefix: string, s: Section<{ key: string }> | undefined, may: string[] = []) => {
    for (const k of s?.remove ?? [])
      if (ANCHORED[`${prefix}${k}`]) no(`Can't take away ${k}: ${ANCHORED[`${prefix}${k}`]}`);
    for (const [k, c] of Object.entries(s?.change ?? {}))
      if (ANCHORED[`${prefix}${k}`] && Object.keys(c ?? {}).some((f) => !may.includes(f)))
        no(`Can't move ${k}: ${ANCHORED[`${prefix}${k}`]}`);
  };
  touched("way:", e.ways, ["w", "pave", "lamps"]);
  touched("building:", e.buildings);
  touched("", e.things);
  // new keys: god mode's own (never one the generator makes), each once
  const fresh = (key: unknown, _prefix: string, seen: Set<string>) => {
    if (typeof key !== "string" || !/^god-[a-z0-9-]{1,40}$/.test(key)) {
      no(`A new key "${String(key)}": "god-" and letters, digits, dashes`);
      return false;
    }
    if (seen.has(key)) {
      no(`${key}: twice`);
      return false;
    }
    seen.add(key);
    return true;
  };
  // ways
  const wk = new Set<string>();
  const ways = [...(e.ways?.add ?? []).map((d) => ({ ...d, ...e.ways?.change?.[d.key] }))];
  if (ways.length > EDIT_LIMITS.ways) no(`At most ${EDIT_LIMITS.ways} new ways`);
  for (const d of ways) {
    if (!fresh(d.key, "way:", wk)) continue;
    if (!WAY_KINDS.includes(d.kind)) no(`${d.key}: not a kind of way`);
    if (!(d.w >= 2 && d.w <= 16)) no(`${d.key}: 2–16 m wide`);
    if (!Array.isArray(d.pts) || d.pts.length < 2 || d.pts.length > EDIT_LIMITS.wayPts) {
      no(`${d.key}: 2–${EDIT_LIMITS.wayPts} points`);
      continue;
    }
    const line = dense(d.pts as P[], !!d.closed, 2);
    const bad = line.find(([x, z]) => !inWorld(x, z) || anchoredHere(x, z));
    if (bad)
      no(
        `${d.key}: through ground that stays as it is (${anchoredHere(bad[0], bad[1])?.why ?? "past the world's edge"})`,
      );
  }
  // a generated way moved (its points): not onto what's anchored either
  for (const [k, c] of Object.entries(e.ways?.change ?? {})) {
    const base = BASE_WAYS.find((w) => w.key === k);
    if (!base || !c?.pts) continue;
    if (!Array.isArray(c.pts) || c.pts.length < 2 || c.pts.length > EDIT_LIMITS.wayPts) {
      no(`${k}: 2–${EDIT_LIMITS.wayPts} points`);
      continue;
    }
    const bad = dense(c.pts as P[], !!base.closed, 2).find(([x, z]) => !inWorld(x, z) || anchoredHere(x, z));
    if (bad)
      no(`${k}: through ground that stays as it is (${anchoredHere(bad[0], bad[1])?.why ?? "past the world's edge"})`);
  }
  // bridges (docs/plan/109): on a way the draft has, a stretch of it 4–400 m long, a style and sides there are; the
  // generator's changed or taken away by their keys ("<way>~<n>"), new ones god mode's
  const brk = new Set<string>();
  const wayKeys = new Set([
    ...BASE_WAYS.filter((w) => !e.ways?.remove?.includes(w.key)).map((w) => w.key),
    ...(e.ways?.add ?? []).filter((d) => !e.ways?.remove?.includes(d.key)).map((d) => d.key),
  ]);
  const brAdds = (e.bridges?.add ?? []).map((d) => ({ ...d, ...e.bridges?.change?.[d.key] }));
  if (brAdds.length > BRIDGE_LIMITS.count) no(`At most ${BRIDGE_LIMITS.count} new bridges`);
  const brLook = (key: string, d: Partial<BridgeDef>) => {
    if (d.style !== undefined && !BRIDGE_STYLES.includes(d.style)) no(`${key}: not a kind of bridge`);
    if (d.rails !== undefined && !BRIDGE_RAILS.includes(d.rails)) no(`${key}: not a bridge's sides`);
    if (d.colour !== undefined && !(Number.isInteger(d.colour) && d.colour >= 0 && d.colour <= 0xffffff))
      no(`${key}: not a colour`);
    if (d.piers !== undefined && typeof d.piers !== "boolean") no(`${key}: piers or none`);
    const s0 = d.s0;
    const s1 = d.s1;
    if (s0 !== undefined || s1 !== undefined) {
      if (!Number.isFinite(s0) || !Number.isFinite(s1) || (s0 as number) < 0) no(`${key}: where it starts and ends`);
      else {
        const len = Math.abs((s1 as number) - (s0 as number));
        if (len < BRIDGE_LIMITS.min || len > BRIDGE_LIMITS.max)
          no(`${key}: ${BRIDGE_LIMITS.min}–${BRIDGE_LIMITS.max} m long`);
      }
    }
  };
  for (const d of brAdds) {
    if (!fresh(d.key, "bridge:", brk)) continue;
    if (typeof d.way !== "string" || !wayKeys.has(d.way)) no(`${d.key}: on no way there is`);
    if (d.style === undefined) no(`${d.key}: not a kind of bridge`);
    if (d.s0 === undefined || d.s1 === undefined) no(`${d.key}: where it starts and ends`);
    brLook(d.key, d);
  }
  for (const [k, c] of Object.entries(e.bridges?.change ?? {})) {
    if (brAdds.some((d) => d.key === k)) continue;
    if (!/^.{1,60}~\d{1,3}$/.test(k)) no(`${k}: not a bridge`);
    if (c && "way" in c) no(`${k}: stays on its way`);
    brLook(k, c ?? {});
  }
  // buildings
  const bk = new Set<string>();
  const adds = (e.buildings?.add ?? []).map((d) => ({ ...d, ...e.buildings?.change?.[d.key] }));
  if (adds.length > EDIT_LIMITS.buildings) no(`At most ${EDIT_LIMITS.buildings} new buildings`);
  // (plan 156: the depots' sheds where the draft has them)
  const draftDepots = depotsFor(e);
  const plots: Rect[] = [
    ...BASE_BUILDINGS.filter((b) => b.key !== TOWN_DEPOT.key && !e.buildings?.remove?.includes(b.key)).map((b) => ({
      ...b,
      ...e.buildings?.change?.[b.key],
    })),
    ...draftDepots.map(depotBuilding),
  ];
  for (const d of adds) {
    if (!fresh(d.key, "building:", bk)) continue;
    const p = PREFABS[d.kind];
    if (!p) {
      no(`${d.key}: not a kind god mode builds`);
      continue;
    }
    const w = d.x1 - d.x0;
    const h = d.z1 - d.z0;
    if (![d.x0, d.z0, d.x1, d.z1].every(Number.isInteger)) no(`${d.key}: its corners on whole metres`);
    if (!(w >= p.min && w <= p.max && h >= p.min && h <= p.max))
      no(`${d.key}: a ${d.kind} is ${p.min}–${p.max} m a side`);
    if (!(d.floors >= p.minFloors && d.floors <= p.floors))
      no(`${d.key}: a ${d.kind} has ${p.minFloors}–${p.floors} floors`);
    if (!["n", "s", "e", "w"].includes(d.face)) no(`${d.key}: its door's side`);
    const lf = lookFault(d);
    if (lf) no(`${d.key}: ${lf}`);
    if (d.tint !== undefined && !(WALL_TINTS as readonly string[]).includes(d.tint))
      no(`${d.key}: not one of the walls' colours`);
    if (typeof d.name !== "string" || !d.name.trim() || d.name.length > 40) no(`${d.key}: a name, 40 at most`);
    if (d.sign !== undefined && (typeof d.sign !== "string" || d.sign.length > 24))
      no(`${d.key}: its sign, 24 at most`);
    for (const [x, z] of [
      [d.x0, d.z0],
      [d.x1, d.z0],
      [d.x0, d.z1],
      [d.x1, d.z1],
      [(d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2],
    ]) {
      const a = anchoredHere(x, z);
      if (a || !inWorld(x, z)) {
        no(`${d.key}: on ground that stays as it is (${a?.why ?? "past the world's edge"})`);
        break;
      }
    }
    const over = plots.find((b) => b.x0 < d.x1 && d.x0 < b.x1 && b.z0 < d.z1 && d.z0 < b.z1);
    if (over) no(`${d.key}: on top of ${(over as Building).name ?? "another building"}`);
    const across = wayOver(d);
    if (across) no(`${d.key}: on ${across}`);
    plots.push(d);
  }
  // a generator's building changed: its look as god mode's are; moved, not onto what's anchored, nor onto another
  for (const [k, c] of Object.entries(e.buildings?.change ?? {})) {
    const base = BASE_BUILDINGS.find((b) => b.key === k);
    if (!base || !c) continue;
    {
      const d = { ...base, ...c };
      const lf = lookFault(d);
      if (lf) no(`${k}: ${lf}`);
      const p = PREFABS[d.kind];
      if (p && ("floors" in c || "kind" in c) && !(d.floors >= p.minFloors && d.floors <= p.floors))
        no(`${k}: a ${d.kind} has ${p.minFloors}–${p.floors} floors`);
      if ("kind" in c && !p) no(`${k}: not a kind god mode builds`);
    }
    if (!["x0", "z0", "x1", "z1"].some((f) => f in c)) continue;
    const d = { ...base, ...c };
    if ([d.x0, d.z0, d.x1, d.z1].some((v) => !Number.isInteger(v))) no(`${k}: its corners on whole metres`);
    const hit = [
      [d.x0, d.z0],
      [d.x1, d.z1],
      [(d.x0 + d.x1) / 2, (d.z0 + d.z1) / 2],
    ].find(([x, z]) => anchoredHere(x, z) || !inWorld(x, z));
    if (hit) no(`${k}: moved onto ground that stays as it is`);
    const over = plots.find(
      (b) => b !== d && (b as Building).key !== k && b.x0 < d.x1 && d.x0 < b.x1 && b.z0 < d.z1 && d.z0 < b.z1,
    );
    if (over) no(`${k}: on top of ${(over as Building).name ?? "another building"}`);
  }
  // (plan 156) depots: the town's moved or turned (never taken away), God mode's put down — the middle on whole metres,
  // a side faced; shed and yard in the world, on no ground that stays as it is but their own, the shed on no way, on
  // no building, and no two on each other
  const dk = new Set<string>();
  if ((e.depots?.add?.length ?? 0) > 8) no("At most 8 new depots");
  if (e.depots?.remove?.includes(TOWN_DEPOT.key)) no("The town's depot: moved, never taken away");
  for (const d of e.depots?.add ?? []) fresh(d.key, "depot:", dk);
  for (const k of draftDepots) {
    const def = k.key === TOWN_DEPOT.key ? e.depots?.change?.[k.key] : k;
    if (!def) continue;
    if (k.name !== undefined && (typeof k.name !== "string" || !k.name.trim() || k.name.length > 40))
      no(`${k.key}: a name, 40 at most`);
    if (![k.x, k.z].every(Number.isInteger)) no(`${k.key}: its middle on whole metres`);
    if (!isFace(("face" in def ? def.face : undefined) ?? k.face)) no(`${k.key}: the side its door faces`);
    const f = depotFault(k, plots as (Rect & { key?: string; name?: string })[], draftDepots, inWorld, homeLotsFor(e));
    if (f) no(`${k.name ?? k.key}: ${f}`);
  }
  // (plan 130) home lots: their size, on nothing else, on ground that can be built on
  const hk = new Set<string>();
  const lots = homeLotsFor(e);
  for (const d of e.homeLots?.add ?? []) {
    if (!fresh(d.key, "homelot:", hk)) continue;
    if (typeof d.name !== "string" || !d.name.trim() || d.name.length > 40) no(`${d.key}: a name, 40 at most`);
  }
  for (const d of lots) {
    if (!(e.homeLots?.add ?? []).some((q) => q.key === d.key) && !(d.key in (e.homeLots?.change ?? {}))) continue;
    const f = lotFault(d, [...lots, ...plots.map((b, i) => ({ key: `b${i}`, ...b }))]);
    if (f) no(`${d.name}: ${f}`);
    const g = lotGroundWhy(d, (x, z) => !inWorld(x, z));
    if (g) no(`${d.name}: ${g}`);
  }
  // things
  const tk = new Set<string>();
  const things = (e.things?.add ?? []).map((d) => ({ ...d, ...e.things?.change?.[d.key] }));
  if (things.length > EDIT_LIMITS.things) no(`At most ${EDIT_LIMITS.things} new things`);
  for (const d of things) {
    if (!fresh(d.key, "", tk)) continue;
    if (!THING_KINDS.has(d.kind)) no(`${d.key}: not a kind of thing`);
    // (anywhere in the world: on a road, in a building, on the campus — only not past its edge)
    if (!inWorld(d.x, d.z)) no(`${d.key}: past the world's edge`);
    if (![d.x, d.z, d.ry].every(Number.isFinite)) no(`${d.key}: where it is, which way`);
    else {
      // a long one (a rail, a wall): its ends too
      const ends = thingEnds(d);
      if (ends?.some(([x, z]) => !inWorld(x, z))) no(`${d.key}: reaches past the world's edge`);
    }
    if (d.s !== undefined && !(d.kind === "boulder" || d.kind === "planter"))
      no(`${d.key}: only a boulder or a planter is sized`);
    if (d.s !== undefined && !(d.s >= THING_SIZE.min && d.s <= THING_SIZE.max))
      no(`${d.key}: ${THING_SIZE.min}–${THING_SIZE.max} times its size`);
    if (d.h !== undefined && (d.kind !== "gwall" || !(d.h >= GWALL_HEIGHT.min && d.h <= GWALL_HEIGHT.max)))
      no(`${d.key}: a wall's height, ${GWALL_HEIGHT.min}–${GWALL_HEIGHT.max} m`);
    if (d.text !== undefined && (d.kind !== "sign" || typeof d.text !== "string" || d.text.length > SIGN_TEXT))
      no(`${d.key}: a sign's words, ${SIGN_TEXT} at most`);
    if (d.kind === "fence" || d.kind === "gwall") {
      const ok =
        Array.isArray(d.pts) &&
        d.pts.length >= 2 &&
        d.pts.length <= EDIT_LIMITS.wayPts &&
        d.pts.every((p, i, all) => i === 0 || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) <= FENCE_RUN);
      if (!ok) no(`${d.key}: a fence's line: 2–${EDIT_LIMITS.wayPts} points, each run ${FENCE_RUN} m at most`);
      else if (fenceLine(d.pts as P[]).some(([x, z]) => !inWorld(x, z))) no(`${d.key}: past the world's edge`);
    } else if (d.pts !== undefined) no(`${d.key}: only a fence or a wall has a line`);
  }
  // a generator's thing moved: anywhere in the world too
  for (const [k, c] of Object.entries(e.things?.change ?? {}))
    if (!e.things?.add?.some((d) => d.key === k) && c && (c.x !== undefined || c.z !== undefined)) {
      const x = c.x ?? 0;
      const z = c.z ?? 0;
      if (!inWorld(x, z)) no(`${k}: moved past the world's edge`);
    }
  // grown land (docs/plan/69, phase 10): pieces on the chunks' grid, each joined to the land (over
  // or touching it), none over another; what's taken away has nothing put on it (the checks above
  // judge everything by this draft's land)
  const lk = new Set<string>();
  const pieces = (e.land?.add ?? []).map((d) => ({ ...d, ...e.land?.change?.[d.key] }));
  if (pieces.length > GROW_LIMITS.count) no(`At most ${GROW_LIMITS.count} pieces of land`);
  for (const k of e.land?.remove ?? [])
    if (!pieces.some((d) => d.key === k)) no(`Can't take away ${k}: only land god mode grew`);
  let area = 0;
  const good: GrowDef[] = [];
  for (const d of pieces) {
    if (!fresh(d.key, "land:", lk)) continue;
    if (e.land?.remove?.includes(d.key)) continue;
    if (!GROW_BIOMES.includes(d.biome)) no(`${d.key}: not a kind of land`);
    const sides = [d.x0, d.z0, d.x1, d.z1];
    if (!sides.every((v) => Number.isInteger(v) && v % GROW_SNAP === 0)) {
      no(`${d.key}: its sides on the ${GROW_SNAP} m grid`);
      continue;
    }
    const w = d.x1 - d.x0;
    const h = d.z1 - d.z0;
    if (!(w >= GROW_LIMITS.min && h >= GROW_LIMITS.min && w <= GROW_LIMITS.max && h <= GROW_LIMITS.max))
      no(`${d.key}: ${GROW_LIMITS.min}–${GROW_LIMITS.max} m a side`);
    if (sides.some((v) => Math.abs(v) > GROW_LIMITS.reach)) no(`${d.key}: past ${GROW_LIMITS.reach / 1000} km out`);
    if (d.lift !== undefined && !(Math.abs(d.lift) <= GROW_LIMITS.lift))
      no(`${d.key}: raised or lowered ${GROW_LIMITS.lift} m at most`);
    if (d.name !== undefined && (typeof d.name !== "string" || d.name.length > 40)) no(`${d.key}: a name, 40 at most`);
    area += Math.max(0, w) * Math.max(0, h);
    const over = good.find((o) => o.x0 < d.x1 && d.x0 < o.x1 && o.z0 < d.z1 && d.z0 < o.z1);
    if (over) no(`${d.key}: over ${over.key}`);
    // (a lake's bowl clear of the town and the road's land: eased into them, its shore fell under
    // its water — a lake held by nothing)
    if (d.biome === "lake") {
      if (w > GROW_LIMITS.lake || h > GROW_LIMITS.lake) no(`${d.key}: a lake ${GROW_LIMITS.lake} m a side at most`);
      const b = lakeBowl(d);
      const ex = b.rx * 1.4;
      const ez = b.rz * 1.4;
      let near = Number.POSITIVE_INFINITY;
      for (let t = 0; t <= 1; t += 1 / Math.ceil((2 * Math.max(ex, ez)) / 16))
        for (const [x, z] of [
          [b.cx - ex + 2 * ex * t, b.cz - ez],
          [b.cx - ex + 2 * ex * t, b.cz + ez],
          [b.cx - ex, b.cz - ez + 2 * ez * t],
          [b.cx + ex, b.cz - ez + 2 * ez * t],
        ])
          near = Math.min(near, beyondOf(FIXED_LAND, x, z));
      if (near < GROW_BLEND) no(`${d.key}: a lake's water ${GROW_BLEND} m clear of the town and the road`);
    }
    good.push(d);
  }
  if (area > GROW_LIMITS.area) no(`At most ${GROW_LIMITS.area / 1e6} km² of land grown`);
  if (good.filter((d) => d.biome === "lake").length > GROW_LIMITS.lakes) no(`At most ${GROW_LIMITS.lakes} lakes`);
  // (joined: over the land that's always there, or a piece joined to it, touching — 4 m out)
  const joined = new Set<string>();
  const touches = (d: GrowDef, rs: readonly Region[]) => {
    // (every 16 m along its sides: a short meeting found on a long piece)
    const n = Math.ceil(Math.max(d.x1 - d.x0, d.z1 - d.z0) / 16);
    for (let t = 0; t <= 1; t += 1 / n)
      for (const [x, z] of [
        [d.x0 - 4, d.z0 + (d.z1 - d.z0) * t],
        [d.x1 + 4, d.z0 + (d.z1 - d.z0) * t],
        [d.x0 + (d.x1 - d.x0) * t, d.z0 - 4],
        [d.x0 + (d.x1 - d.x0) * t, d.z1 + 4],
        [d.x0 + (d.x1 - d.x0) * t, d.z0 + (d.z1 - d.z0) * t],
      ])
        if (beyondOf(rs, x, z) === 0) return true;
    return false;
  };
  for (let grew = true; grew; ) {
    grew = false;
    for (const d of good) {
      if (joined.has(d.key)) continue;
      const rs = [...FIXED_LAND, ...good.filter((o) => joined.has(o.key)).map(growRegion)];
      if (touches(d, rs)) {
        joined.add(d.key);
        grew = true;
      }
    }
  }
  for (const d of good) if (!joined.has(d.key)) no(`${d.key}: not joined to the land (it must touch it)`);
  return out;
}
