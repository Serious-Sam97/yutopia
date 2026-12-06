import { CAR_COLOURS, entry, type ObjectKind, STOREY } from "@yutopia/shared";
import { type Layout, OPENINGS } from "@yutopia/shared/building-kit";
import { coloursOf, KINDS as KIT_KINDS, layoutOf } from "@yutopia/shared/building-styles";
import {
  BENCH,
  BRIDGES,
  type Bridge,
  BUILDINGS,
  type Building,
  bridgePiers,
  CHUNK,
  CORN,
  DOCK,
  editsVersion,
  FARM,
  FENCE,
  FENCE_H,
  GATE,
  groundAt,
  groundSurfaceAt,
  groundsRng,
  ICE_FAST,
  type Inside,
  insideFence,
  insideOf,
  KART_CROWD,
  KART_GATE,
  KART_LAND,
  KART_PARK,
  KART_SHOW,
  kartBridged,
  kartFloods,
  kartLayoutNow,
  kartShowNow,
  kartTrack,
  LAMPS,
  landBounds,
  longDressIn,
  MOTORS,
  type P,
  PLAZA,
  POND,
  POND_LEVEL,
  pavedAt,
  pierSize,
  quarter,
  RAVINE,
  RIVER,
  ROAD_CLOSED,
  riverWater,
  SCARECROWS,
  SKATE_HALL,
  SKATE_YARD,
  STATUE,
  STREET,
  standLights,
  TOWER,
  TRACTOR,
  type Tree,
  terrainAt,
  trackAt,
  treesIn,
  turnOf,
  WAYS,
  type Way,
  wallEdgeAt,
  wallsHigh,
  waterAt,
} from "@yutopia/shared/grounds";
import { grownLakeR, grownLevel, grownNow } from "@yutopia/shared/grow";
import {
  CREEK,
  creekWater,
  LAKE,
  LONG_ROAD,
  LOOKOUT_DECK,
  lakeR,
  PADS,
  padAt,
  SHORE,
  SPINE,
} from "@yutopia/shared/longroad";
import { lotLayout } from "@yutopia/shared/lot";
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LOD,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  type Sphere,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
  Vector3,
  WebGLRenderTarget,
} from "three";
import { hexOf } from "../grounds-look";
import { lampOut, lampsOutRev } from "../lamps-out";
import { litMaterial } from "../look/lit";
import { HIDDEN_LAYER } from "./below-cull";
import {
  BARE_LEAVES,
  BIRCH_LEAVES,
  bareTree3,
  carGeometry,
  crowned,
  facadeCanvases,
  G,
  lettersCanvas,
  place,
  poolCanvas,
  roadCanvas,
  snowCanvas,
  tinted,
  type V,
} from "./campus";
import type { Occluder } from "./horizon";
import {
  kitBatches,
  kitMaterial,
  kitReady,
  loadKit,
  type MatKey,
  type Pack,
  type Packed,
  packBatches,
  packGeometry,
  roomsByStorey,
} from "./kit-buildings";
import { kitRenderer } from "./kit-mats";
import { roomUse } from "./kit-rooms";
import { landAround, SURF } from "./land-block";
import { beam, railing, truss } from "./landmarks3d";
import { lifeDress } from "./life-dress";
import { lotDressing, lotPaintCanvas, lotSignCanvas } from "./lot3d";
import { mergeDeep, mergeDeepSteps, type Paints, shadowProxy, wholeOf } from "./merge-static";
import { occluderOf } from "./occluders";
import {
  asphaltCanvas,
  crossingHeaps,
  crossingPaint,
  lotCover,
  paintCover,
  roadCover,
  slabCanvas,
  snowPoles,
} from "./roads3d";
import type { Themes } from "./sky";
import { driftAlong, face, flatSnow, icicles, ridge, SNOW, slopeSnow, snowBox, wobble } from "./snow3d";
import { motorsForecourt } from "./spot3d";
import { atmFaces, signFaces, streetGeometry, tellerSign } from "./town3d";
import {
  boxOf,
  type Near,
  type PieceAsk,
  type PieceData,
  pieceGeometry,
  type Slot,
  sinks,
  spanOf,
  wayGeo,
} from "./way-piece";
import { AT, atOf, BURIED, mergeGeometries, smoothAt, snowShadow, tagged, type WxKind, wx } from "./wx3d";

// the change's show: the old circuit whitens to the snow's colour (docs/plan/47-the-track-changer.md)
const SHOW_SNOW = new Color("#eef2f5");
// (how far the park's bridge sinks to be gone: its deck, 5.6 m up, and its parapets under the snow)
const BRIDGE_SINK = 8;
/** (plan 110's quality pass) The furniture kit's pieces for each of an inside's fits (catalog kinds), the first that
 *  fits its spot drawn; the ones laid one after another along a long spot (a market's shelves, a counter). */
const NATIVE_FIT: Partial<Record<string, string[]>> = {
  sofa: ["sofa", "loveseat"],
  armchair: ["armchair"],
  coffee: ["coffee_table"],
  bookshelf: ["bookcase"],
  chair: ["chair"],
  stool: ["bar_stool"],
  desk: ["desk"],
  fridge: ["fridge"],
  shelf: ["shelving"],
  locker: ["locker"],
  plant: ["plant", "indoor_tree"],
  rug: ["rug", "round_rug", "runner_rug"],
  fireplace: ["fireplace"],
  counter: ["counter"],
  table: ["dining_table", "round_table"],
  stove: ["kitchen_stove"],
  jukebox: ["jukebox"],
  bench: ["workbench"],
  nightstand: ["bedside_table"],
  till: ["reception"],
};
/** (the work places' tables are desks) */
const DESK_KINDS = new Set(["office", "police", "school", "library", "gatehouse"]);
const TILED = new Set(["shelving", "counter", "locker", "bookcase"]);
/** (plan 110) how far off a kit building's (its cell's) parts go: its walls, roofs and panes stay */
const KIT_FAR = 110;
/** (plan 161 phase 6) A kit cell's shadow cast by a mesh or two a level, not a mesh a material: `?kitproxy=off` as before. */
/** (plan 161 phase 6) the cornfield's far look (stems) past this from a band's middle: `?corn=full` as before */
const CORN_FAR = 110;
const CORN_LOD = typeof location === "undefined" || new URLSearchParams(location.search).get("corn") !== "full";
/** (plan 161 phase 6) the Kart Park's still pieces merged: `?kartmerge=off` as before. */
/** (plan 163 phase 1) a district's still pieces merged once it's made (`?groundsmerge=off`: as they were, A/B) */
const GROUNDS_MERGE =
  typeof location === "undefined" || new URLSearchParams(location.search).get("groundsmerge") !== "off";
/** (plan 163 phase 1) the squares a district's pieces are merged by (m): each still culled on its own */
const GROUNDS_CELL = 48;
const KART_MERGE = typeof location === "undefined" || new URLSearchParams(location.search).get("kartmerge") !== "off";
// (plan 164 phase 6: `?paint=off` — a material at a time, as before: the same picture)
const KART_PAINT = typeof location === "undefined" || new URLSearchParams(location.search).get("paint") !== "off";
/** (plan 164 phase 10: `?kartwhole=off` — the park's merged cells drawn a cell at a time from anywhere, to compare) */
const KART_WHOLE = typeof location === "undefined" || new URLSearchParams(location.search).get("kartwhole") !== "off";
const KIT_PROXY = typeof location === "undefined" || new URLSearchParams(location.search).get("kitproxy") !== "off";
/** How high a building's inside's walls go (its rooms you walk into: the farm's under their roofs; the rest open
 *  above, a ceiling over them from outside — kitBuilding). */
function insideHeight(b: Building): number {
  return b.kind === "barn"
    ? wallsHigh(b)
    : b.kind === "farmhouse"
      ? 3.0
      : b.kind === "fire" || b.kind === "warehouse"
        ? 5
        : b.kind === "church"
          ? 5.5
          : 2.7;
}
// (dev: the kit's own pieces for the buildings' scan — e2e/buildings-scan.mts, plan 111 phase 0)
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined")
  (window as unknown as { __kit?: unknown }).__kit = {
    KINDS: KIT_KINDS,
    layoutOf,
    coloursOf,
    kitBatches,
    kitMaterial,
    packBatches,
    packGeometry,
    loadKit,
    roomUse,
    // (a target with no MSAA: a nudge flips only what really fights, not the edges' samples)
    target: (w: number, h: number) => new WebGLRenderTarget(w, h, { samples: 0 }),
    // (each batch flat in a colour of its own: what swaps is a fight, not a texture's shimmer)
    flat: (hex: number) => new MeshBasicMaterial({ color: hex, vertexColors: true }),
  };

/** The Kart Park's 3D (karts3d.ts), loaded from here only: the game's scenery, the stills and the
 *  sandbox share this one import, so the build makes one chunk of it, not one for each. */
export const loadKarts = () => import("./karts3d");

// The Grounds in 3D — phase 0's prototype (docs/plan/27-the-grounds.md): the
// land, the ways, the water, the woods, every building and lamp, built from
// the shared Grounds (packages/shared grounds.ts) round a point, the detail
// falling off with the distance. Units are tiles, y up, the ground round the
// headquarters at y = 0. Phase 1 makes this the game's: chunks streamed in
// and out as you walk instead of built once round a spot.

const BAY = 4;

/** A lamp's light, for the scene to light the nearest few for real. */
export interface LampLight {
  p: Vector3; // the head
  kind: "cobra" | "town" | "lone" | "porch" | "gate";
  color: number;
  r: number; // its pool's radius
}

export interface GroundsOpts {
  cx: number;
  cz: number;
  radius: number; // build out to here (tiles)
  /** chunks nearer than this at full detail */
  near?: number;
  /** no trees here (the game's camera fades what's between it and you) */
  clear?: { x: number; z: number; r: number }[];
  /** in the game (grounds-stream.ts): the land and the woods are streamed by
   *  chunk, the headquarters is the campus's, the lot is the ground floor's own */
  stream?: boolean;
  /** the studio's east wall (its map's width): a bigger studio than the Grounds' own 48
   *  pushes it east, and the courtyard bridge starts there, not inside the studio */
  hqEast?: number;
  /** a still's own cars parked in the lot's bays, besides the seeded ones (no snow under them) */
  parked?: { x: number; z: number }[];
  /** in the game: only the Kart Park (it's never edited: made once), or all but it (made again
   *  with god mode's edits — docs/plan/53-the-god-mode.md); a still: all */
  part?: "kart" | "rest" | "district";
  /** a district (docs/plan/69, L2: the land is long): only what's in this square and out of the
   *  rest's circle (`skip`, its middle and radius) — the ways, buildings and lamps there */
  own?: { x0: number; z0: number; x1: number; z1: number; skip: { cx: number; cz: number; r: number } };
  /** the pictures and materials kept between the parts and their remakes (else its own) */
  shared?: GroundsShared;
  /** made again after this one: the ways that didn't change taken from it when swapped in
   *  (`adopt`), not made again — save these (the land moved under them). `chunks`: the land's chunks the edits
   *  changed, `lists`: whether anything but the land's heights changed (its water taken too when neither touches
   *  it — plan 121's specs: a held land brush made it again, ~125 ms, every step) */
  from?: { g: Grounds3; moved: Set<string>; chunks?: ReadonlySet<string>; lists?: boolean };
}

/** The Grounds' pictures and the materials made of them: one lot for every part of the game's
 *  Grounds and every time they're made again (freed with the stream). */
export interface GroundsShared {
  ts: {
    snow: CanvasTexture;
    road: CanvasTexture;
    trail: CanvasTexture;
    walk: CanvasTexture;
    slabs: CanvasTexture;
    ice: CanvasTexture;
    pool: CanvasTexture;
    glow: CanvasTexture;
  };
  lambert: Map<string, MeshLambertMaterial>;
  paint: Map<string, MeshLambertMaterial>;
  disp: { dispose(): void }[];
}
export function groundsShared(T: Themes): GroundsShared {
  const disp: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X): X => {
    disp.push(x);
    return x;
  };
  return {
    ts: {
      snow: keep(tex(snowCanvas(T, 512, 43))),
      road: keep(tex(roadCanvas(T))),
      trail: keep(tex(trailCanvas(T))),
      walk: keep(tex(walkCanvas(T))),
      slabs: keep(tex(slabCanvas(T))),
      ice: keep(tex(iceCanvas(T))),
      pool: keep(tex(poolCanvas(T), false)),
      glow: keep(tex(glowCanvas(T), false)),
    },
    lambert: new Map(),
    paint: new Map(),
    disp,
  };
}
/** What a way's drawing is made of (its own: the others near it are the remake's `changed`). */
function waySig(w: Way): string {
  return JSON.stringify([WAYS.indexOf(w), w.kind, w.w, w.pave, w.closed, w.flare, w.line, w.h, w.bridged]);
}

// ── textures ────────────────────────────────────────────────────────────────
function tex(c: HTMLCanvasElement, repeat = true): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  if (repeat) {
    t.wrapS = RepeatWrapping;
    t.wrapT = RepeatWrapping;
  }
  t.anisotropy = 8;
  return t;
}
// A trail (docs/plan/65, W3): packed earth, gravel, two ruts worn along it, grass at its edges —
// the snow on it the weather's.
function trailCanvas(T: Themes): HTMLCanvasElement {
  const { c, g } = T.canvas(128, 512);
  const r = T.rng(301);
  g.fillStyle = "#8a7860";
  g.fillRect(0, 0, 128, 512);
  // the earth's patches, lighter and darker
  for (let i = 0; i < 90; i++) {
    const x = r() * 128;
    const y = r() * 512;
    g.fillStyle = r() < 0.5 ? `rgba(160,146,120,${0.15 + r() * 0.2})` : `rgba(80,66,48,${0.12 + r() * 0.18})`;
    for (const oy of [-512, 0, 512]) {
      g.beginPath();
      g.ellipse(x, y + oy, 6 + r() * 14, 10 + r() * 22, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // the ruts, worn along it
  for (const x of [44, 84]) {
    g.fillStyle = "rgba(72,58,42,0.28)";
    g.fillRect(x - 7, 0, 14, 512);
  }
  // gravel: small stones, light and dark
  for (let i = 0; i < 2400; i++) {
    const v = r();
    g.fillStyle = v < 0.5 ? `rgba(196,188,170,${0.3 + r() * 0.4})` : `rgba(60,52,42,${0.25 + r() * 0.35})`;
    g.fillRect(r() * 128, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  // its edges: darker, softer earth
  for (const x0 of [0, 128]) {
    const grd = g.createLinearGradient(x0, 0, x0 === 0 ? 22 : 106, 0);
    grd.addColorStop(0, "rgba(96,80,58,0.8)");
    grd.addColorStop(1, "rgba(96,80,58,0)");
    g.fillStyle = grd;
    g.fillRect(x0 === 0 ? 0 : 106, 0, 22, 512);
  }
  return c;
}
// A pavement: concrete slabs, a little stained, a kerb on the street side (u = 0) — the dusting on it
// the weather's.
function walkCanvas(T: Themes): HTMLCanvasElement {
  const { c, g } = T.canvas(128, 256);
  const r = T.rng(303);
  g.fillStyle = "#b9b8b3";
  g.fillRect(0, 0, 128, 256);
  g.strokeStyle = "rgba(80,80,80,0.35)";
  g.lineWidth = 2;
  for (let y = 0; y < 256; y += 64) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(128, y);
    g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(120,118,112,${0.05 + r() * 0.08})`;
    g.beginPath();
    g.ellipse(r() * 128, r() * 256, 6 + r() * 20, 3 + r() * 8, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#8f9196";
  g.fillRect(0, 0, 10, 256);
  return c;
}
// Ice under snow: mostly a white crust, wind-scoured patches of bare grey-blue
// ice with white cracks in them.
// Ice (docs/plan/33-the-look.md): dark and clear where the wind swept it, snow lying across it in
// long drifts the wind laid down one way, white cracks; tileable.
function iceCanvas(T: Themes): HTMLCanvasElement {
  const S = 512;
  const { c, g } = T.canvas(S, S);
  const r = T.rng(307);
  g.fillStyle = "#7f93a4";
  g.fillRect(0, 0, S, S);
  // darker clear patches, lighter frosted ones
  for (let i = 0; i < 30; i++) {
    const x = r() * S;
    const y = r() * S;
    const w = 50 + r() * 90;
    const dark = r() < 0.5;
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, w);
        grd.addColorStop(0, dark ? "rgba(84,104,122,0.55)" : "rgba(176,192,205,0.45)");
        grd.addColorStop(1, "rgba(127,147,164,0)");
        g.fillStyle = grd;
        g.beginPath();
        g.ellipse(x + ox, y + oy, w, w * 0.55, -0.45, 0, Math.PI * 2);
        g.fill();
      }
  }
  // snow drifted across it, all one way
  for (let i = 0; i < 46; i++) {
    const x = r() * S;
    const y = r() * S;
    const w = 30 + r() * 90;
    const h = 3 + r() * 9;
    g.fillStyle = `rgba(238,243,247,${0.35 + r() * 0.45})`;
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, w, h, -0.45, 0, Math.PI * 2);
        g.fill();
      }
  }
  // cracks: white, branching
  g.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) {
    let x = r() * S;
    let y = r() * S;
    let a = r() * Math.PI * 2;
    g.strokeStyle = `rgba(232,240,246,${0.45 + r() * 0.35})`;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 9; k++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * (10 + r() * 16);
      y += Math.sin(a) * (10 + r() * 16);
      g.lineTo(x, y);
    }
    g.stroke();
  }
  return c;
}
// Corrugated metal.
function corrugatedCanvas(T: Themes): HTMLCanvasElement {
  const { c, g } = T.canvas(128, 64);
  for (let x = 0; x < 128; x++) {
    const k = 0.5 + 0.5 * Math.sin((x / 128) * Math.PI * 2 * 12);
    const v = (130 + k * 50) | 0;
    g.fillStyle = `rgb(${v},${v + 3},${v + 6})`;
    g.fillRect(x, 0, 1, 64);
  }
  return c;
}
// Chain-link: a diamond mesh on transparent.
function chainCanvas(T: Themes): HTMLCanvasElement {
  const { c, g } = T.canvas(64, 64);
  g.clearRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(70,74,80,0.95)";
  g.lineWidth = 2.2;
  for (let k = -64; k < 128; k += 16) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + 64, 64);
    g.stroke();
    g.beginPath();
    g.moveTo(k + 64, 0);
    g.lineTo(k, 64);
    g.stroke();
  }
  return c;
}
// A painted sign: dark board, a thin rule, letters in cream (lit at night).
// A sign's face painted once for what it says, its size and colours (docs/plan/89-the-weight.md phase 3: the town's
// signs alike — every FOR LEASE — each painted its own 512 px canvas): one texture for all of them (Georgia: a system
// font, nothing to wait for), kept, never let go by a sign; `repaint` for e2e/weight.mts' A/B.
const signTextures = new Map<string, CanvasTexture>();
function signFace(T: Themes, text: string, h: number, bg: string, fg: string): CanvasTexture {
  const key = JSON.stringify([text, h, bg, fg]);
  let t = signTextures.get(key);
  if (!t) {
    const paint = () => tex(signCanvas(T, text, 512, h, bg, fg), false);
    t = paint();
    t.userData.repaint = paint;
    t.userData.painted = key;
    t.dispose = () => {};
    signTextures.set(key, t);
  }
  return t;
}
function signCanvas(T: Themes, text: string, w = 512, h = 128, bg = "#1d2226", fg = "#efe3c4"): HTMLCanvasElement {
  const { c, g } = T.canvas(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = fg;
  g.lineWidth = 3;
  g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = fg;
  const lines = text.split("\n");
  const size = Math.min(h * 0.62, (h * 0.8) / lines.length, (w * 1.5) / Math.max(...lines.map((l) => l.length)));
  g.font = `600 ${size}px Georgia, 'Times New Roman', serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const [i, l] of lines.entries()) g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.1);
  return c;
}
// (plan 150) An ATM's pictures: its screen's welcome (the bank's green, the § and the words) and its crown's name.
function atmCanvas(T: Themes, kind: "screen" | "top" | "teller"): HTMLCanvasElement {
  if (kind === "teller") {
    const { c, g } = T.canvas(1024, 140);
    g.fillStyle = "#14693f";
    g.fillRect(0, 0, 1024, 140);
    g.fillStyle = "#f4f1df";
    g.font = "700 72px Georgia, 'Times New Roman', serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("§  YUTOPIA BANK  ·  BANCO", 512, 74);
    return c;
  }
  if (kind === "top") {
    const { c, g } = T.canvas(512, 116);
    g.fillStyle = "#14693f";
    g.fillRect(0, 0, 512, 116);
    g.fillStyle = "#f4f1df";
    g.font = "700 64px Georgia, 'Times New Roman', serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("§  BANK  ·  ATM", 256, 60);
    return c;
  }
  const { c, g } = T.canvas(256, 156);
  const grd = g.createLinearGradient(0, 0, 0, 156);
  grd.addColorStop(0, "#0f4d33");
  grd.addColorStop(1, "#08291c");
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 156);
  g.fillStyle = "#1f7a4a";
  g.fillRect(0, 0, 256, 30);
  g.fillStyle = "#eaf6ee";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 20px sans-serif";
  g.fillText("§ YUTOPIA BANK", 128, 16);
  g.font = "600 22px sans-serif";
  g.fillText("Welcome · Bem-vindo", 128, 72);
  g.font = "16px sans-serif";
  g.fillStyle = "#a9dcbf";
  g.fillText("Press Use to begin", 128, 108);
  g.fillText("Use para começar", 128, 130);
  return c;
}
// A ring of light for a lamp's head (a sprite-less glow card).
function glowCanvas(T: Themes): HTMLCanvasElement {
  const { c, g } = T.canvas(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,240,210,1)");
  grd.addColorStop(0.18, "rgba(255,226,170,0.55)");
  grd.addColorStop(0.5, "rgba(255,210,150,0.12)");
  grd.addColorStop(1, "rgba(255,210,150,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return c;
}

// ── trees ───────────────────────────────────────────────────────────────────
// A birch in winter: a white trunk with dark marks, thin dark twigs.
export function birchGeometry(r: () => number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  // the trunk, a few segments with marks
  let y = 0;
  const lean = new Vector3((r() - 0.5) * 0.08, 1, (r() - 0.5) * 0.08).normalize();
  for (let i = 0; i < 9; i++) {
    const h = 1.0;
    const rad = 0.17 - i * 0.012;
    const g = new CylinderGeometry(rad - 0.012, rad, h, 7, 1, true).translate(0, y + h / 2, 0);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, lean));
    parts.push(tinted(g, r() < 0.5 ? 0xd9d6cf : 0xeeebe4));
    // a few dark marks on it
    for (let k = 0; k < 2; k++)
      if (r() < 0.6) {
        const a = r() * Math.PI * 2;
        const m = new BoxGeometry(0.1, 0.07 + r() * 0.12, 0.02).translate(0, y + r() * h, rad - 0.005).rotateY(a);
        m.applyQuaternion(new Quaternion().setFromUnitVectors(up, lean));
        parts.push(tinted(m, 0x24221f));
      }
    y += h;
  }
  const branch = (p: Vector3, dir: Vector3, len: number, rad: number, depth: number) => {
    const g = new CylinderGeometry(rad * 0.6, rad, len, 4, 1, true).translate(0, len / 2, 0);
    g.applyQuaternion(new Quaternion().setFromUnitVectors(up, dir));
    g.translate(p.x, p.y, p.z);
    parts.push(tinted(g, depth > 2 ? 0xbdb9b0 : 0x4b3d36));
    if (depth <= 0) return;
    const end = p.clone().add(dir.clone().multiplyScalar(len));
    for (let i = 0; i < 2; i++) {
      const d = dir
        .clone()
        .add(new Vector3((r() - 0.5) * 1.4, 0.2 + r() * 0.5, (r() - 0.5) * 1.4))
        .normalize();
      branch(end, d, len * 0.62, rad * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < 6; i++) {
    const a = r() * Math.PI * 2;
    const h = 3.8 + i * 0.85;
    branch(
      lean.clone().multiplyScalar(h),
      new Vector3(Math.cos(a), 0.9 + r() * 0.5, Math.sin(a)).normalize(),
      1.6 + r() * 0.8,
      0.06,
      3,
    );
  }
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
}
// A spruce near you: seven tiers of drooping boughs, their tips ragged, snow
// lying on the top of each tier; the trunk showing under the lowest.
// Its shape by `o` (docs/plan/33-the-look.md: a wood of one tree read as a plantation): how many
// tiers, how tall, how broad, how much of each tier the snow covers.
export function pineGeometry(
  r: () => number,
  o: { tiers?: number; H?: number; width?: number; snow?: number } = {},
): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const tiers = o.tiers ?? 7;
  const H = o.H ?? 10.5;
  const wide = o.width ?? 1;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1);
    const y0 = 1.1 + k * (H - 2.6);
    const rad = 2.7 * wide * (1 - k * 0.82) * (0.92 + r() * 0.16);
    const h = (2.6 - k * 0.9) * (H / 10.5) ** 0.5;
    const seg = 13;
    const g = new ConeGeometry(rad, h, seg, 2, true).translate(0, y0 + h / 2, 0).toNonIndexed();
    const pos = g.getAttribute("position");
    // the boughs' tips: ragged and drooping
    const jag = Array.from({ length: seg + 1 }, () => 0.78 + r() * 0.42);
    jag[seg] = jag[0];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = pos.getY(i);
      const d = Math.hypot(x, z);
      if (d < 1e-4) continue;
      const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
      const j = jag[Math.round((a / (Math.PI * 2)) * seg) % seg];
      const f = (d / rad) ** 1.5;
      pos.setXYZ(i, x * (1 + (j - 1) * f), y - f * 0.35 * (j - 0.7), z * (1 + (j - 1) * f));
    }
    g.computeVertexNormals();
    const col = new Float32Array(pos.count * 3);
    const dark = new Color(0x1f2b26);
    const light = new Color(0x34463d);
    for (let i = 0; i < pos.count; i++) {
      const c = dark.clone().lerp(light, Math.min(1, (pos.getY(i) - y0) / h + r() * 0.15));
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    parts.push(g);
    // the snow on it: a thinner cone over the upper part, a little ragged
    const sh = h * (o.snow ?? 0.5);
    const sg = new ConeGeometry(rad * 0.72, sh, seg, 1, true).translate(0, y0 + h - sh / 2 + 0.06, 0).toNonIndexed();
    const sp = sg.getAttribute("position");
    for (let i = 0; i < sp.count; i++) {
      const x = sp.getX(i);
      const z = sp.getZ(i);
      if (Math.hypot(x, z) < 1e-4) continue;
      const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2);
      const j = jag[Math.round((a / (Math.PI * 2)) * seg) % seg];
      sp.setXYZ(i, x * (0.85 + 0.25 * j), sp.getY(i) - (j - 0.8) * 0.2, z * (0.85 + 0.25 * j));
    }
    sg.computeVertexNormals();
    // (the weather's: pressed onto the tier's slope under it, each tier in at its own)
    const surf = (x: number, z: number) => y0 + h - (h * Math.hypot(x, z)) / rad;
    parts.push(
      tagged(tinted(sg, 0xeef2f5), AT.cone[0] + (AT.cone[1] - AT.cone[0]) * ((t * 0.618 + 0.3) % 1), (x, y, z) =>
        Math.max(0, y - surf(x, z) + 0.05),
      ),
    );
  }
  parts.push(tinted(new CylinderGeometry(0.16, 0.3, 2.2, 7).translate(0, 1.1, 0), 0x3a2e26));
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
}
// A far pine: two tiers, snow on the shoulders (cheap).
export function farPineGeometry(): BufferGeometry {
  // (open underneath: a far tree's seen from the side and above — its bottoms were a third of it, and
  // a hundred thousand of them are drawn in the long road's forest: docs/plan/69)
  const parts = [
    tinted(new ConeGeometry(2.4, 5.5, 6, 1, true).translate(0, 4.2, 0), 0x26332d),
    tinted(new ConeGeometry(1.6, 4.4, 6, 1, true).translate(0, 7.6, 0), 0x2d3b34),
    tagged(tinted(new ConeGeometry(1.25, 1.6, 6, 1, true).translate(0, 9.0, 0), 0xe2e8ec), 0.48, (x, y, z) =>
      Math.max(0, y - (9.8 - (4.4 * Math.hypot(x, z)) / 1.6) + 0.04),
    ),
    tinted(new CylinderGeometry(0.2, 0.3, 1.6, 4, 1, true).translate(0, 0.8, 0), 0x3a2e26),
  ];
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
}

// A far birch and a far bare tree: a trunk and a few limbs (the near ones' wire of twigs, at a
// hundred tiles and more, is a few pixels; they went missing there instead).
export function farBirchGeometry(): BufferGeometry {
  const parts = [tinted(new CylinderGeometry(0.1, 0.18, 9, 4).translate(0, 4.5, 0), 0xe6e2da)];
  for (const [a, y, l] of [
    [0.4, 5.2, 2.2],
    [2.5, 6.4, 2],
    [4.4, 7.4, 1.6],
  ]) {
    const g = new CylinderGeometry(0.03, 0.06, l, 3).translate(0, l / 2, 0);
    g.rotateZ(-0.9).rotateY(a).translate(0, y, 0);
    parts.push(tinted(g, 0x4b3d36));
  }
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
}
export function farBareGeometry(): BufferGeometry {
  const parts = [tinted(new CylinderGeometry(0.12, 0.24, 5, 4).translate(0, 2.5, 0), 0x4a525c)];
  for (const [a, y, l] of [
    [0.3, 3.6, 2.6],
    [2.2, 4.2, 2.4],
    [4.1, 3.9, 2.5],
    [5.4, 4.6, 1.8],
  ]) {
    const g = new CylinderGeometry(0.03, 0.08, l, 3).translate(0, l / 2, 0);
    g.rotateZ(-0.7).rotateY(a).translate(0, y, 0);
    parts.push(tinted(g, 0x4a525c));
  }
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
}

// ── the module ──────────────────────────────────────────────────────────────
/** A district's road piece the land's workers may make (way-piece.ts): what to ask, what came back. */
interface Remote {
  w: Way;
  ask: PieceAsk;
  data?: PieceData;
}

export class Grounds3 {
  readonly root = new Group();
  readonly lights: LampLight[] = [];
  private disposables: { dispose(): void }[] = [];
  private night: { m: MeshBasicMaterial | MeshLambertMaterial | MeshStandardMaterial; on: number; kind: string }[] = [];
  private sh: GroundsShared;
  private trim = new G(); // a building's sills and such, added with it (settle)
  private asphalts = new Map<string, Texture>();
  /** The lines' material for a kind of way: worn and snowed over with it (roads3d.ts). */
  private paintMat(kind: string): MeshLambertMaterial {
    let m = this.sh.paint.get(kind);
    if (!m) {
      m = litMaterial({ vertexColors: true });
      this.sh.disp.push(m);
      paintCover(m, kind);
      this.sh.paint.set(kind, m);
    }
    return m;
  }
  /** A way's asphalt picture (its lanes by its width), one per way. */
  private asphalt(w: Way): Texture {
    let t = this.asphalts.get(w.key);
    if (!t) {
      t = this.keep(tex(asphaltCanvas(this.T, w)));
      t.anisotropy = 8;
      this.asphalts.set(w.key, t);
    }
    return t;
  }
  private get ts(): GroundsShared["ts"] {
    return this.sh.ts;
  }

  constructor(
    private T: Themes,
    private o: GroundsOpts,
  ) {
    this.sh = o.shared ?? groundsShared(T);
    // (in the game a step a frame or so: `step()`; for a still, all at once)
    // (`at`, `g`: a district's step's place and group — the nearest of the first group left made first: plan 91)
    const run = (f: () => void, at?: { x: number; z: number }, g = 0) => (o.stream ? this.queue(f, at, g) : f());
    // a district: its ways' stretches, its buildings, its lamps
    if (o.part === "district" && o.own) {
      const r = o.own;
      // (a way a piece at a time — 32 m squares: a district's stretch of a long road in one step was
      // a 150 ms frame, 128 m pieces 35–55 ms, 64 m 26–45)
      const P = 32;
      // (the long road's pieces: its dressing only there — a district's 256 pieces each a step was minutes
      // of a slow machine's steps for the few the road passes, plan 91)
      let longBy: Set<number> | null = null;
      for (const w of WAYS) {
        const b = boxOf(w);
        if (!(b.x0 - 40 < r.x1 && b.x1 + 40 > r.x0 && b.z0 - 40 < r.z1 && b.z1 + 40 > r.z0)) continue;
        // (the pieces its line passes within 40 m of — not all in its box: the long road's is 13 km
        // by 3, and each piece of it went over all of its line for nothing)
        const by = new Set<number>();
        const n = Math.ceil((r.x1 - r.x0) / P);
        for (const [x, z] of w.line) {
          if (x < r.x0 - 40 || x > r.x1 + 40 || z < r.z0 - 40 || z > r.z1 + 40) continue;
          for (let q = Math.floor((z - 40 - r.z0) / P); q <= Math.floor((z + 40 - r.z0) / P); q++)
            for (let p = Math.floor((x - 40 - r.x0) / P); p <= Math.floor((x + 40 - r.x0) / P); p++)
              if (p >= 0 && q >= 0 && p < n) by.add(q * n + p);
        }
        if (w.key === "long-road") longBy = by;
        for (let z0 = r.z0; z0 < r.z1; z0 += P)
          for (let x0 = r.x0; x0 < r.x1; x0 += P)
            if (by.has(((z0 - r.z0) / P) * n + (x0 - r.x0) / P)) {
              const at = { x0, z0, x1: x0 + P, z1: z0 + P };
              // (made by the land's workers when there are any: the stream asks them, `roadAsks`; here
              // otherwise — plan 91 phase 3)
              const remote: Remote = {
                w,
                ask: { piece: `${r.x0},${r.z0}|${w.key}|${x0},${z0}`, way: w.key, at, own: r },
              };
              const f = () => {
                if (remote.data) this.placePiece(w, remote.data, at);
                else {
                  this.piece = at;
                  this.ways(w);
                  this.piece = null;
                }
              };
              this.queue(f, { x: x0 + P / 2, z: z0 + P / 2 }, 0, remote);
            }
      }
      // (the asphalt, the bridges, the crossings first — what you drive on —, then what stands by them,
      // the lamps last: they gather every light)
      run(() => this.waysAll());
      // (what lines the long road: a piece at a time too)
      const nP = Math.ceil((r.x1 - r.x0) / P);
      if (LONG_ROAD && longBy)
        for (let z0 = r.z0; z0 < r.z1; z0 += P)
          for (let x0 = r.x0; x0 < r.x1; x0 += P)
            if ((longBy as Set<number>).has(((z0 - r.z0) / P) * nP + (x0 - r.x0) / P))
              run(
                () => {
                  this.piece = { x0, z0, x1: x0 + P, z1: z0 + P };
                  this.longDress();
                  this.piece = null;
                },
                { x: x0 + P / 2, z: z0 + P / 2 },
                1,
              );
      for (const b of BUILDINGS)
        if (this.near(b.x0, b.z0, 60)) run(() => this.building(b), { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }, 1);
      run(() => this.skateParks(), { x: SKATE_YARD.x0, z: SKATE_YARD.z0 }, 1);
      // (its water: Silver Lake's and the creek's out on the long road, a grown lake's — the rest's
      // circle was the only one to draw any, and it's round the town)
      run(() => this.waterStep(1), undefined, 1);
      run(() => this.lamps(2), undefined, 2);
      return;
    }
    const rest = o.part !== "kart";
    if (rest) {
      if (!o.stream) this.terrain();
      if (o.stream) {
        for (const w of WAYS) run(() => this.wayStep(w));
        run(() => this.waysAll());
      } else this.ways();
      run(() => this.waterStep());
      run(() => this.keptStep("lot", () => this.lot()));
      if (!o.stream) this.woods();
      for (const b of BUILDINGS)
        if (this.near(b.x0, b.z0, 60) && !(o.stream && b.kind === "hq")) run(() => this.building(b));
      run(() => this.courtyardBridge());
      run(() => this.keptStep("fence", () => this.fence()));
      run(() => this.landmarks());
      run(() => this.town());
      if (LONG_ROAD) run(() => this.longDress());
      run(() => this.motors());
      run(() => this.keptStep("skate", () => this.skateParks()));
      for (const f of this.farmSteps()) run(f);
    }
    // the Kart Park (the game's: the stills and the sandbox stage it themselves)
    if (o.part !== "rest" && o.stream && KART_LAND) {
      run(() => this.kartParkLamps());
      run(() => this.kartPark());
    }
    // (last: they gather every light and glow the steps before added)
    run(() => this.lamps());
    // (the painted ridges: the far land's real ones instead with the long road — far3d.ts)
    if (rest && !LONG_ROAD) run(() => this.ridges());
  }

  // ── a way a step, and what's kept of it to be taken by the next one made (god mode's edits:
  // docs/plan/53-the-god-mode.md) — a way's step adds only its own meshes, its own asphalt ──
  private wayParts = new Map<
    string,
    { sig: string; box: ReturnType<typeof boxOf>; objects: Object3D[]; disp: { dispose(): void }[] }
  >();
  /** the ways to be taken from `from` when this one's swapped in */
  private takes: string[] = [];
  /** the water's meshes and what they hold, and where it all is (world x, z) — taken by the next one made when the
   *  land under it didn't change */
  private waterPart: {
    objects: Object3D[];
    disp: { dispose(): void }[];
    /** the chunks it's in, round its vertices (a box round it took in most of the map: a road anywhere had it made
     *  again) — worked out when the next one made asks (~7 ms: not in the swap's frame) */
    cells: ReadonlySet<string> | null;
  } | null = null;
  private takesWater = false;
  /** The water (a step): taken from the one made before when nothing it stands on changed, else made. */
  private waterStep(g = 0) {
    const from = this.o.from;
    const was = from?.g.waterPart;
    // (it's of the land under and round it alone, and the dock: the chunks an edit changed — its land, its things —
    // say where; one that changed none by it, whatever the lists did, keeps it — a road added was ~100 ms a step
    // made again: docs/plan/122)
    if (from && was && from.chunks) {
      was.cells ??= cellsOf(was.objects);
      if (!touchedBy(from.chunks, was.cells)) {
        this.takesWater = true;
        this.waterPart = { objects: [], disp: [], cells: was.cells };
        return;
      }
    }
    // (a part a step, put back after each — the river alone was ~60 ms in a frame; at once for a still)
    const made = this.waterMade();
    const objects: Object3D[] = [];
    const disp: { dispose(): void }[] = [];
    const part = () => {
      const n = this.root.children.length;
      const d = this.disposables.length;
      const r = made.next();
      objects.push(...this.root.children.slice(n));
      disp.push(...this.disposables.slice(d));
      return !!r.done;
    };
    this.stepped(
      (function* () {
        while (!part()) yield;
      })(),
      g,
      () => this.waterMadeAll(objects, disp),
    );
  }
  /** The water made: what it is and where, kept for the next one made to take. */
  private waterMadeAll(objects: Object3D[], disp: { dispose(): void }[]) {
    const part: NonNullable<Grounds3["waterPart"]> = { objects, disp, cells: null };
    this.waterPart = part;
    // (where it is worked out in a step of its own: the next one made asks it in its first, ~7 ms)
    if (this.o.stream)
      this.queue(() => {
        part.cells ??= cellsOf(part.objects);
      });
  }
  // ── a step of what stands on its own — the lot, the company's fence, the skate parks: of the land under it alone —
  // taken from the one made before when no chunk an edit changed is by it (as the water is): made again for a road
  // anywhere they were 10–30 ms steps each: docs/plan/122 ──
  private keptParts = new Map<
    string,
    {
      objects: Object3D[];
      disp: { dispose(): void }[];
      night: Grounds3["night"];
      /** the chunks it's in (`cellsOf`), when asked: a model still loading when it's made is in by then */
      cells: ReadonlySet<string> | null;
    }
  >();
  private takesKept: string[] = [];
  private keptStep(name: string, make: () => void) {
    const from = this.o.from;
    const was = from?.g.keptParts.get(name);
    if (was) was.cells ??= cellsOf(was.objects);
    if (from?.chunks && was?.cells && !touchedBy(from.chunks, was.cells)) {
      this.takesKept.push(name);
      this.keptParts.set(name, { objects: [], disp: [], night: [], cells: was.cells });
      return;
    }
    const n = this.root.children.length;
    const d = this.disposables.length;
    const k = this.night.length;
    this.keptNow = name;
    make();
    this.keptNow = null;
    // (one that put itself back to wait for what's loading: kept once it's made, its step again)
    if (this.waiting) return;
    const objects = this.root.children.slice(n);
    this.keptParts.set(name, {
      objects,
      disp: this.disposables.slice(d),
      night: this.night.slice(k),
      cells: null,
    });
  }
  /** the kept step being made (one that puts itself back is put back as it) */
  private keptNow: string | null = null;
  /** what was handed on to the next one made: not freed with this one */
  private handed = new WeakSet<object>();
  /** round the ways that changed (made, gone, moved): a way near one is made again (its banks,
   *  crossings and corners see the others) */
  private changed: ReturnType<typeof boxOf>[] | null = null;
  private wayStep(w: Way) {
    const sig = waySig(w);
    const box = boxOf(w);
    const from = this.o.from;
    if (from && !from.moved.has(w.key) && from.g.wayParts.get(w.key)?.sig === sig) {
      if (!this.changed) {
        const now = new Map(WAYS.map((u) => [u.key, u]));
        this.changed = [];
        for (const [k, p] of from.g.wayParts) {
          const u = now.get(k);
          if (u && waySig(u) === p.sig) continue;
          this.changed.push(p.box);
          if (u) this.changed.push(boxOf(u));
        }
        for (const u of WAYS) if (!from.g.wayParts.has(u.key)) this.changed.push(boxOf(u));
      }
      const pad = 30;
      const near = this.changed.some(
        (b) => b.x0 - pad < box.x1 && b.x1 + pad > box.x0 && b.z0 - pad < box.z1 && b.z1 + pad > box.z0,
      );
      if (!near) {
        this.takes.push(w.key);
        this.wayParts.set(w.key, { sig, box, objects: [], disp: [] });
        return;
      }
    }
    // (one made again behind what's shown: made whole by the land's workers when there are any, as a district's
    // pieces are — its banks were 15–55 ms of a frame here: docs/plan/122)
    const make = (remote?: Remote) => {
      const n = this.root.children.length;
      const d = this.disposables.length;
      if (remote?.data) this.placePiece(w, remote.data, remote.ask.at);
      else this.ways(w);
      this.wayParts.set(w.key, { sig, box, objects: this.root.children.slice(n), disp: this.disposables.slice(d) });
    };
    if (!from || !this.o.stream || this.o.own) return make();
    const remote: Remote = {
      w,
      ask: {
        piece: `rest|${w.key}`,
        way: w.key,
        at: { x0: box.x0, z0: box.z0, x1: box.x1, z1: box.z1 },
        own: { circle: { cx: this.o.cx, cz: this.o.cz, r: this.o.radius } },
      },
    };
    this.queue(() => make(remote), undefined, 0, remote);
  }
  /** Swapped in: the ways not made again taken from the one made before (once it's done). */
  adopt() {
    const from = this.o.from?.g;
    if (!from) return;
    for (const k of this.takes) {
      const p = from.wayParts.get(k);
      const mine = this.wayParts.get(k);
      if (!p || !mine) continue;
      for (const o of p.objects) this.root.add(o);
      for (const d of p.disp) {
        from.handed.add(d);
        this.disposables.push(d);
      }
      mine.objects = p.objects;
      mine.disp = p.disp;
      const t = from.asphalts.get(k);
      if (t) this.asphalts.set(k, t);
    }
    this.takes = [];
    // (the water, when it wasn't made again)
    const w = from.waterPart;
    if (this.takesWater && w && this.waterPart) {
      for (const o of w.objects) this.root.add(o);
      for (const d of w.disp) {
        from.handed.add(d);
        this.disposables.push(d);
      }
      this.waterPart.objects = w.objects;
      this.waterPart.disp = w.disp;
    }
    this.takesWater = false;
    // (the steps kept: their meshes, and all they're made of — a material made by another step of the old one's too)
    for (const name of this.takesKept) {
      const p = from.keptParts.get(name);
      const mine = this.keptParts.get(name);
      if (!p || !mine) continue;
      const mats = new Set<{ dispose(): void }>(p.disp);
      for (const o of p.objects)
        o.traverse((c) => {
          const m = c as Mesh;
          if (m.geometry) mats.add(m.geometry);
          if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x);
        });
      // (what's shared by every one made — the stream's — stays the stream's to free)
      const shared = new Set<unknown>(this.sh.disp);
      for (const x of [...mats]) if (shared.has(x)) mats.delete(x);
      for (const o of p.objects) this.root.add(o);
      for (const x of mats) {
        from.handed.add(x);
        this.disposables.push(x);
      }
      for (const nt of p.night) this.night.push(nt);
      mine.objects = p.objects;
      mine.disp = [...mats];
      mine.night = p.night;
    }
    this.takesKept = [];
    this.setNight(this.lastNight);
  }
  private pending: { f: () => void; x: number; z: number; at: boolean; g: number; remote?: Remote }[] = [];
  private queue(f: () => void, at?: { x: number; z: number }, g = 0, remote?: Remote) {
    this.pending.push({ f, x: at?.x ?? 0, z: at?.z ?? 0, at: !!at, g, remote });
  }
  /** The land's workers make the road pieces (the stream says): one not back yet waits, the others go on. */
  remoteOn = false;
  /** The road pieces nearest the focus not made yet and not in a worker's hand (`inHand`), `n` at most. */
  roadAsks(n: number, inHand: (piece: string) => boolean): PieceAsk[] {
    const F = this.focus;
    const out: { a: PieceAsk; d: number }[] = [];
    for (const p of this.pending) {
      if (!p.remote || p.remote.data || inHand(p.remote.ask.piece)) continue;
      out.push({ a: p.remote.ask, d: F ? Math.hypot(p.x - F.x, p.z - F.z) : 0 });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, n).map((o) => o.a);
  }
  /** A worker's road piece: kept for its step (one made under older edits dropped — asked again). */
  takePiece(d: PieceData) {
    if (d.v !== editsVersion) return;
    for (const p of this.pending) if (p.remote?.ask.piece === d.piece) p.remote.data = d;
  }
  /** steps still to build (`step()`) */
  get left(): number {
    return this.pending.length;
  }
  /** Where what's built first is nearest (a district's: the stream's look-ahead); null: in order. */
  focus: { x: number; z: number } | null = null;
  /** The next step (`step()`'s): its index, and its priority — its group, then how far from the focus. */
  private pick(): { i: number; key: number } {
    let i = -1;
    let key = Number.POSITIVE_INFINITY;
    const F = this.focus;
    for (let j = 0; j < this.pending.length; j++) {
      const p = this.pending[j];
      // (a road piece still with a worker: not ready)
      if (this.remoteOn && p.remote && !p.remote.data) continue;
      // (in order when there's no focus or the step has no place: the first of its group)
      const d = F && p.at ? Math.hypot(p.x - F.x, p.z - F.z) : 0;
      const k = p.g * 1e6 + d;
      if (k < key) {
        key = k;
        i = j;
        if (!F) break;
      }
    }
    return { i, key };
  }
  /** What's next's priority (lower first): its group × 1e6 + metres from the focus; Infinity when done. */
  nextKey(): number {
    return this.pending.length ? this.pick().key : Number.POSITIVE_INFINITY;
  }
  // the stored blocks' storeys above their ground floor (gone while you're in one); `under`: how
  // high the eyes are still in it (up on its roof they aren't: it's all there)
  // (`space`: one with a real inside — plan 112: its outside stays while you're in it, its windows' frames and
  // glass, its door, seen through its walls' gaps; gone only while building in it, cutFor — plan 113 review)
  private cuts = new Map<string, { b: Building; parts: Object3D[]; under: number; space?: boolean }>();
  /** A building whose outside stays gone wherever the eyes are (plan 112: built inside — its storeys seen from
   *  over it, as The Sims has it); null: by where the eyes are. */
  cutFor: string | null = null;
  private cutKey = "";
  /** Your eyes are at (x, y, z) (building coords, y up): inside a stored block, its storeys above go. */
  cutAt(x: number, y: number, z: number) {
    let key = this.cutFor ?? "";
    if (!key)
      for (const [k, c] of this.cuts)
        if (!c.space && x >= c.b.x0 && x < c.b.x1 && z >= c.b.z0 && z < c.b.z1 && y < c.under) key = k;
    if (key === this.cutKey) return;
    this.cutKey = key;
    for (const [k, c] of this.cuts) for (const p of c.parts) p.visible = k !== key;
  }
  private lastNight = 0;
  /** Built a step more (the game's: a few ms a frame). The new meshes, to patch. False: all built. */
  step(): Object3D[] | false {
    const { i } = this.pick();
    if (i < 0) return false;
    const f = this.pending.splice(i, 1)[0].f;
    const n = this.root.children.length;
    f();
    if (!this.pending.length) {
      this.setNight(this.lastNight);
      // (plan 110: every building's in its cell — what each cell kept of them to make it again, let go)
      for (const c of this.kitCells.values()) c.packs = [];
    }
    // (a step waiting on what's still loading, put back: no more this frame — asked again at once,
    // the stream's loop spun on it for all its budget, every frame, ~200k times a load)
    if (this.waiting) {
      this.waiting = false;
      return false;
    }
    return this.root.children.slice(n);
  }
  /** set by a step that put itself back to wait (step: none more this frame) */
  private waiting = false;

  private keep<T extends { dispose(): void }>(t: T): T {
    this.disposables.push(t);
    return t;
  }
  /** a district's way made a piece at a time: the piece (a square of it) being made now */
  private piece: { x0: number; z0: number; x1: number; z1: number } | null = null;
  /** Whether any of the box x0…x1, z0…z1 is this one's to draw (a district's square; the circle). */
  private meets(x0: number, z0: number, x1: number, z1: number): boolean {
    const own = this.o.own;
    if (own) return x0 < own.x1 && x1 > own.x0 && z0 < own.z1 && z1 > own.z0;
    const { cx, cz, radius } = this.o;
    return Math.hypot(Math.max(x0 - cx, 0, cx - x1), Math.max(z0 - cz, 0, cz - z1)) < radius;
  }
  private near(x: number, z: number, pad = 0): boolean {
    const own = this.o.own;
    // (a district's: its square, less what the rest's circle has at the same pad — each thing once)
    if (own) {
      const q = this.piece ?? own;
      return (
        x >= q.x0 &&
        x < q.x1 &&
        z >= q.z0 &&
        z < q.z1 &&
        Math.hypot(x - own.skip.cx, z - own.skip.cz) >= own.skip.r + pad
      );
    }
    return Math.hypot(x - this.o.cx, z - this.o.cz) < this.o.radius + pad;
  }
  // (one of the shared pictures', or none: kept with them; else with this one's own pictures)
  private ownLambert = new Map<string, MeshLambertMaterial>();
  // (`wx`: what it is to the snow's dusting — wx3d.ts)
  private lambert(hex = 0xffffff, map?: Texture, vertex = true, wx?: WxKind): MeshLambertMaterial {
    const key = `${hex}|${map?.uuid ?? ""}|${vertex}|${wx ?? ""}`;
    const shared = !map || Object.values(this.sh.ts).includes(map as CanvasTexture);
    const cache = shared ? this.sh.lambert : this.ownLambert;
    let m = cache.get(key);
    if (!m) {
      m = litMaterial({ color: hex, map: map ?? null, vertexColors: vertex });
      if (wx) m.userData.wx = wx;
      if (shared) this.sh.disp.push(m);
      else this.keep(m);
      cache.set(key, m);
    }
    return m;
  }
  private add(g: BufferGeometry, m: Material, shadow: "both" | "cast" | "receive" | "none" = "both"): Mesh {
    const mesh = snowShadow(new Mesh(g, m));
    mesh.castShadow = shadow === "both" || shadow === "cast";
    mesh.receiveShadow = shadow === "both" || shadow === "receive";
    this.root.add(mesh);
    this.keep(g);
    return mesh;
  }
  /** Lit at night: `on` is how bright when it's fully dark. */
  private glows<M extends MeshBasicMaterial | MeshLambertMaterial | MeshStandardMaterial>(
    m: M,
    on = 1,
    kind = "lamp",
  ): M {
    this.night.push({ m, on, kind });
    return m;
  }

  private beacon: { m: MeshBasicMaterial; halo: SpriteMaterial; sprite: Sprite } | null = null;
  /** The water tower's beacon: a second on, a second and a half off, after dark. */
  tick(t: number) {
    this.kartCircuit();
    this.kartShow(t);
    if (!this.beacon) return;
    const on = t % 2.5 < 1 ? 1 : 0.06;
    const k = Math.min(1, this.lastNight * 1.4);
    this.beacon.m.opacity = k * on;
    this.beacon.halo.opacity = k * on * 0.9;
  }

  /** 0 = day, 1 = full night: the lamps, the windows, the signs. */
  setNight(k: number) {
    this.lastNight = k;
    for (const n of this.night) {
      const v = n.on * k;
      if (n.m instanceof MeshBasicMaterial) {
        n.m.opacity = Math.min(1, v);
        n.m.visible = v > 0.01;
      } else n.m.emissiveIntensity = v;
    }
  }

  // ── the land ──
  private terrain() {
    const { cx, cz, radius } = this.o;
    const near = this.o.near ?? 140;
    const mat = this.lambert(0xffffff, this.ts.snow, true, "land");
    const c0 = Math.floor((cx - radius) / CHUNK);
    const c1 = Math.floor((cx + radius) / CHUNK);
    const r0 = Math.floor((cz - radius) / CHUNK);
    const r1 = Math.floor((cz + radius) / CHUNK);
    const parts: BufferGeometry[] = [];
    const far: BufferGeometry[] = [];
    const tint = new Color();
    const blue = new Color(0xdbe5f0);
    for (let j = r0; j <= r1; j++)
      for (let i = c0; i <= c1; i++) {
        const x0 = i * CHUNK;
        const z0 = j * CHUNK;
        // (outside the Grounds: the ridges carry on to the far ring)
        const d = Math.hypot(x0 + CHUNK / 2 - cx, z0 + CHUNK / 2 - cz);
        if (d > radius + CHUNK) continue;
        const step = d < near ? 1 : d < near * 2 ? 2 : 4;
        const n = CHUNK / step;
        const pos: number[] = [];
        const col: number[] = [];
        const uv: number[] = [];
        const idx: number[] = [];
        const surf: string[] = [];
        const vert = (x: number, z: number, y: number) => {
          pos.push(x, y, z);
          const s = d < near * 2 ? groundSurfaceAt(x, z) : "deep";
          surf.push(s);
          tint.setHex(SURF[s]);
          if (s === "snow" || s === "deep") tint.lerp(blue, 0.35 + 0.35 * Math.sin(x * 0.05 + z * 0.031));
          col.push(tint.r, tint.g, tint.b);
          uv.push(x / 14, z / 14);
        };
        for (let b = 0; b <= n; b++)
          for (let a = 0; a <= n; a++) {
            const x = x0 + a * step;
            const z = z0 + b * step;
            vert(x, z, terrainAt(x, z));
          }
        for (let b = 0; b < n; b++)
          for (let a = 0; a < n; a++) {
            const p = b * (n + 1) + a;
            idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2);
          }
        // skirts down from the edges (no cracks where detail changes)
        const edge = (list: number[]) => {
          const base = pos.length / 3;
          for (const p of list) vert(pos[p * 3], pos[p * 3 + 2], pos[p * 3 + 1] - 1.6);
          for (let k = 0; k < list.length - 1; k++) {
            const a = list[k];
            const bb = list[k + 1];
            idx.push(a, base + k, bb, bb, base + k, base + k + 1);
            idx.push(a, bb, base + k, bb, base + k + 1, base + k);
          }
        };
        const row = (b: number) => Array.from({ length: n + 1 }, (_, a) => b * (n + 1) + a);
        const colm = (a: number) => Array.from({ length: n + 1 }, (_, b) => b * (n + 1) + a);
        edge(row(0));
        edge(row(n));
        edge(colm(0));
        edge(colm(n));
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(pos, 3));
        g.setAttribute("color", new Float32BufferAttribute(col, 3));
        g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
        // (the green's: the woods and the ways round each vertex — the skirts' as their edges')
        const around = landAround(
          (a, b) =>
            a >= 0 && b >= 0 && a <= n && b <= n
              ? surf[b * (n + 1) + a]
              : d < near * 2
                ? groundSurfaceAt(x0 + a * step, z0 + b * step)
                : "deep",
          n,
          step,
        );
        const all = new Float32Array((pos.length / 3) * 2);
        all.set(around);
        for (let k = around.length; k < all.length; k += 2) {
          // (a skirt vertex: its edge vertex's, by where it is)
          const v = k / 2;
          const a = Math.round((pos[v * 3] - x0) / step);
          const b = Math.round((pos[v * 3 + 2] - z0) / step);
          const p = Math.min(n, Math.max(0, b)) * (n + 1) + Math.min(n, Math.max(0, a));
          all[k] = around[p * 2];
          all[k + 1] = around[p * 2 + 1];
        }
        g.setAttribute("wxLand", new Float32BufferAttribute(all, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        (step === 1 ? parts : far).push(g);
      }
    if (parts.length) this.add(mergeGeometries(parts, false), mat, "receive");
    if (far.length) this.add(mergeGeometries(far, false), mat, "none");
    for (const g of [...parts, ...far]) g.dispose();
  }

  // ── roads, streets, trails, pavements; the plough's banks ──
  /** The ways (`only`: one of them; then the bridges with the last) — their geometry way-piece.ts's. */
  private ways(only?: Way) {
    const s = sinks();
    const r = groundsRng(77 + (only ? WAYS.indexOf(only) : 0));
    const near: Near = (x, z, pad) => this.near(x, z, pad);
    for (const w of only ? [only] : WAYS) {
      // (a district's piece: the stretch of it there, a few samples either side — not all its line)
      const span = this.piece ? spanOf(w, this.piece) : null;
      if (this.piece && !span) continue;
      const { asphalt, lines } = wayGeo(w, near, span, r, s);
      if (!asphalt.empty) this.add(asphalt.build(), this.slotMat("asphalt", w), "receive");
      if (!lines.empty) this.add(lines.build(), this.slotMat("lines", w), "receive");
    }
    for (const k of ["paint", "slabs", "trail", "walk", "banks"] as const)
      if (!s[k].empty) this.add(s[k].build(), this.slotMat(k), "receive");
    if (!only) this.waysAll();
  }
  /** What a way's slot is drawn with (way-piece.ts): its asphalt its own picture, its lines its kind's paint. */
  private slotMat(slot: Slot, w?: Way): Material {
    switch (slot) {
      case "asphalt": {
        const k = (w as Way).key;
        let am = this.asphaltMats.get(k);
        if (!am) {
          // (its own, as its picture is: with the way's step — wayStep)
          am = this.keep(litMaterial({ map: this.asphalt(w as Way), vertexColors: true }));
          roadCover(am, w as Way);
          // (the life look: the library's asphalt underfoot, after its cover — plan 73 phase 8)
          this.worn(am, "asphalt");
          this.asphaltMats.set(k, am);
        }
        return am;
      }
      case "lines":
        return this.paintMat((w as Way).kind);
      case "slabs":
        return this.worn(this.lambert(0xffffff, this.ts.slabs, true, "way"), "concrete");
      case "trail":
        return this.worn(this.lambert(0xffffff, this.ts.trail, true, "trail"), "dirt");
      case "walk":
        return this.worn(this.lambert(0xffffff, this.ts.walk, true, "way"), "concrete");
      default:
        // (paint, banks: they only take shadows — a long low ridge's own came out jagged on the road)
        return this.lambert();
    }
  }
  private asphaltMats = new Map<string, Material>();
  /** A district's road piece made by a worker (way-piece.ts): its meshes, as `ways` would have made them. */
  private placePiece(w: Way, d: PieceData, at: { x0: number; z0: number }) {
    // (its geometry from the piece's corner: way-piece.ts — the mesh put there)
    for (const g of d.geos) {
      const m = this.add(pieceGeometry(g), this.slotMat(g.slot, w), "receive");
      m.position.set(at.x0, 0, at.z0);
      m.updateMatrix();
      m.updateMatrixWorld(true);
    }
  }
  /** What's of all the ways, not one: the square's crossing, the snow poles, the bridges. */
  private waysAll() {
    if (this.near(420, -405, 40)) {
      const cw = new G();
      crossingPaint(cw, groundAt);
      this.add(cw.build(), this.paintMat("street"), "receive");
      const heaps = crossingHeaps(groundAt);
      this.add(mergeGeometries(heaps, false), this.lambert(), "receive");
      for (const h of heaps) h.dispose();
    }
    const poles = snowPoles((x, z, p) => this.near(x, z, p), groundAt);
    if (poles.length) {
      this.add(mergeGeometries(poles, false), this.lambert());
      for (const p of poles) p.dispose();
    }
    // bridges (docs/plan/109): each by its style — steel (a through truss, its piers on the ice), timber (stringers
    // and a railing), concrete (parapets, tall piers: the long road's high one over the gorge), stone (arches on its
    // piers) —, in its colour, its sides as chosen
    for (const br of BRIDGES) {
      const { w, a, b } = br;
      if (b - a < 1) continue;
      // (drawn by the part its start's in: one bridge, drawn once)
      if (!this.near(w.line[a][0], w.line[a][1], 30)) continue;
      const g = new G();
      drawBridge(g, br);
      this.add(g.build(), this.lambert());
    }
  }

  // ── the pond and the river, frozen ──
  /** The water, a part a step (`waterStep`): the pond, its weeds, the reeds, the river a stretch at a time, the creek,
   *  the lakes. */
  private *waterMade(): Generator<void> {
    const ice = this.keep(
      new MeshStandardMaterial({ map: this.ts.ice, roughness: 0.38, metalness: 0.0, color: 0xf2f6f9 }),
    );
    // (its snow drifted across it is its own picture's; it comes in from the shores and goes from
    // the middle by the room's ice — wx3d.ts WX_ICE — over the water: docs/plan/65, W6)
    ice.userData.wx = "ice";
    // (drawn ahead of the water 2.5 cm under it: far off the depth can't tell them apart, and the
    // water flickered through)
    ice.polygonOffset = true;
    ice.polygonOffsetFactor = -1;
    ice.polygonOffsetUnits = -4;
    // (the water: see-through where it's shallow, faceted by its waves — wx3d.ts WX_WATER: plan 66 S7)
    const wet = this.keep(litMaterial({ color: 0xffffff, transparent: true, flatShading: true }));
    wet.userData.wx = "water";
    const under = this.keep(litMaterial({ color: 0x000000, side: BackSide }));
    under.userData.wx = "under";
    // (plan 166: its waves lift it out of its own flat box — never asked whether the picture's depth hides it)
    under.userData.occq = false;
    // the ice and, a little under it, the water: each vertex how far from its shore (wxSide: 0 the
    // middle, 1 a shore — signed across a ribbon, so its middle comes out between)
    const sided = (g: BufferGeometry, side: (i: number, x: number, z: number) => number) => {
      const p = g.getAttribute("position");
      const s = new Float32Array(p.count);
      for (let i = 0; i < p.count; i++) s[i] = side(i, p.getX(i), p.getZ(i));
      g.setAttribute("wxSide", new Float32BufferAttribute(s, 1));
      return g;
    };
    // the water's surface (plan 66 S7): a grid fine enough to wave, each vertex how far from its shore
    // (wxSide), how deep to its bed, along and across it, its current and any foam fixed there (wxFlow),
    // its way (wxDir)
    const surface = (v: {
      p: number[];
      side: number[];
      depth: number[];
      flow: number[];
      dir: number[];
      idx: number[];
    }) => {
      if (!v.idx.length) return;
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(v.p, 3));
      g.setAttribute("wxSide", new Float32BufferAttribute(v.side, 1));
      g.setAttribute("wxDepth", new Float32BufferAttribute(v.depth, 1));
      g.setAttribute("wxFlow", new Float32BufferAttribute(v.flow, 4));
      g.setAttribute("wxDir", new Float32BufferAttribute(v.dir, 2));
      g.setIndex(v.idx);
      g.computeVertexNormals();
      this.add(g, wet, "receive");
      // (and its underside, seen from under it: S8)
      this.add(g, under, "none");
    };
    const grid = () => ({
      p: [] as number[],
      side: [] as number[],
      depth: [] as number[],
      flow: [] as number[],
      dir: [] as number[],
      idx: [] as number[],
    });
    // (a strip of rows `cols + 1` across: each row joined to the one before)
    const join = (v: ReturnType<typeof grid>, cols: number) => {
      const row = v.p.length / 3 / (cols + 1) - 1;
      if (row < 1) return;
      const s0 = (row - 1) * (cols + 1);
      for (let c = 0; c < cols; c++) {
        const a = s0 + c;
        const b = s0 + cols + 1 + c;
        v.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    };
    // (a ribbon's: by the segment each quad is of, signed across it)
    const ribbon = (segs: { a: V; n: [number, number]; o: number }[]) => (i: number, x: number, z: number) => {
      const q = segs[Math.floor(i / 6)];
      return ((x - q.a[0]) * q.n[0] + (z - q.a[2]) * q.n[1]) / q.o;
    };
    if (this.near(POND.cx, POND.cz, POND.rx)) {
      const g = new G();
      const n = 64;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const y = POND_LEVEL + 0.04;
        const P = (a: number, k: number): V => [
          POND.cx + Math.cos(a) * POND.rx * k,
          y,
          POND.cz + Math.sin(a) * POND.rz * k,
        ];
        const U = (p: V): [number, number] => [p[0] / 30, p[2] / 30];
        const ps = [P(a0, 0), P(a1, 0), P(a1, 1.02), P(a0, 1.02)];
        g.quad(ps[0], ps[1], ps[2], ps[3], [0, 1, 0], ps.map(U) as [number, number][]);
      }
      // (its ice the disc; its water a grid in rings, the waves' facets)
      this.add(
        sided(g.build(), (_i, x, z) => Math.min(1, Math.hypot((x - POND.cx) / POND.rx, (z - POND.cz) / POND.rz))),
        ice,
        "receive",
      );
      const pw = grid();
      const A = 120;
      const R = 40;
      for (let k = 0; k <= R; k++) {
        const r = (1.04 * k) / R;
        for (let a = 0; a < A; a++) {
          const t = (a / A) * Math.PI * 2;
          const x = POND.cx + Math.cos(t) * POND.rx * r;
          const z = POND.cz + Math.sin(t) * POND.rz * r;
          pw.p.push(x, POND_LEVEL, z);
          pw.side.push(Math.min(1, r));
          pw.depth.push(POND_LEVEL - terrainAt(x, z));
          pw.flow.push(t * 30, r, 0, 0);
          pw.dir.push(0.8, 0.6);
        }
        if (k > 0)
          for (let a = 0; a < A; a++) {
            const i0 = (k - 1) * A + a;
            const i1 = (k - 1) * A + ((a + 1) % A);
            const o0 = k * A + a;
            const o1 = k * A + ((a + 1) % A);
            pw.idx.push(i0, i1, o0, i1, o1, o0);
          }
      }
      yield;
      surface(pw);
      yield;
      // the shore: snow lying over the ice's edge all round (but where the dock goes out)
      const shore = new G();
      const rs = groundsRng(911);
      const lump = wobble(rs, 6);
      const st = Array.from({ length: 161 }, (_, i) => {
        const a = (i / 160) * Math.PI * 2;
        const x = POND.cx + Math.cos(a) * POND.rx;
        const z = POND.cz + Math.sin(a) * POND.rz;
        // (the ellipse's outward normal)
        const nx0 = Math.cos(a) / POND.rx;
        const nz0 = Math.sin(a) / POND.rz;
        const l = Math.hypot(nx0, nz0);
        const dock = x > -257 && x < -247 && z < -85;
        return { x, z, nx: nx0 / l, nz: nz0 / l, k: dock ? 0 : 0.8 + 0.35 * lump(i * 1.4) };
      });
      ridge(
        shore,
        st,
        [
          [-1.6, -1],
          [-0.7, 0.22],
          [0.3, 0.4],
          [1.4, -1],
        ],
        (x, z) => Math.max(groundAt(x, z), POND_LEVEL + 0.1),
      );
      this.add(shore.build(), this.lambert());
      yield;
      // the dock: planks on posts, a canoe turned over under snow
      const d = new G();
      const dx0 = DOCK.x0;
      const dx1 = DOCK.x1;
      const y = DOCK.top - 0.12;
      for (let z = -98; z < -84; z += 0.45)
        d.color(z % 0.9 < 0.45 ? 0x6b5442 : 0x5e4a3b).box(dx0, y, z, dx1, y + 0.12, z + 0.4);
      snowBox(d.color(0xf1f4f7), dx0 + 0.15, y + 0.12, -97.8, dx1 - 0.15, y + 0.2, -84.4);
      for (const z of DOCK.posts)
        for (const x of [dx0 + 0.15, dx1 - 0.15]) {
          // (down to the bed: the water's deep under it — plan 66)
          const bed = waterAt(x, z)?.bed ?? POND_LEVEL - 0.3;
          d.color(0x3f342c).box(x - 0.14, bed - 0.2, z - 0.14, x + 0.14, y + 0.55, z + 0.14);
          snowBox(d.color(0xf1f4f7), x - 0.16, y + 0.55, z - 0.16, x + 0.16, y + 0.66, z + 0.16); // snow capping it
        }
      // a ladder down to the ice at its end, a mooring cleat
      const ladderFoot = (waterAt(-252, -84.45)?.bed ?? POND_LEVEL) + 0.1;
      for (const x of [dx0 + 1, dx1 - 1]) d.color(0x3f342c).box(x - 0.04, ladderFoot, -84.5, x + 0.04, y + 0.12, -84.4);
      for (let yy = ladderFoot + 0.2; yy < y; yy += 0.3)
        d.color(0x3f342c).box(dx0 + 1, yy, -84.48, dx1 - 1, yy + 0.05, -84.42);
      d.color(0x2a2e33).box(dx0 + 0.3, y + 0.12, -90.2, dx0 + 0.7, y + 0.22, -90.0);
      this.add(d.build(), this.lambert());
      // the canoe afloat (plan 66), tied off the dock's east side: its hull down in the water, its
      // floor and two thwarts showing
      const hull = tinted(
        new SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).scale(0.45, 0.32, 2.3),
        0x7a2f22,
      );
      const floor = tinted(new BoxGeometry(0.62, 0.04, 3.6).translate(0, -0.1, 0), 0x5a4636);
      const thwarts = [-0.9, 0.9].map((z) =>
        tinted(new BoxGeometry(0.86, 0.05, 0.16).translate(0, -0.02, z), 0x6b5442),
      );
      const c = mergeGeometries([hull, floor, ...thwarts], false);
      this.add(place(c, DOCK.x1 + 0.95, POND_LEVEL + 0.1, -89, 0.03), this.lambert());
    }
    yield;
    // under the water (plan 66 S8): weeds up off the pond's deep bed, stones on the river's slow one
    {
      const rr = groundsRng(3907);
      const p: number[] = [];
      const c: number[] = [];
      for (let n = 0; n < 900; n++) {
        const t = rr() * Math.PI * 2;
        const k = Math.sqrt(rr()) * 0.85;
        const x = POND.cx + Math.cos(t) * POND.rx * k;
        const z = POND.cz + Math.sin(t) * POND.rz * k;
        const w = waterAt(x, z);
        if (!w || w.depth < 1.2 || !this.near(x, z, 6)) continue;
        for (let b = 0; b < 3 + Math.floor(rr() * 4); b++) {
          const bx = x + (rr() - 0.5) * 0.6;
          const bz = z + (rr() - 0.5) * 0.6;
          const h = 0.4 + rr() * Math.min(1.2, w.depth - 0.6);
          const a = rr() * Math.PI;
          const wx0 = Math.cos(a) * 0.05;
          const wz0 = Math.sin(a) * 0.05;
          const sway = (rr() - 0.5) * 0.4;
          p.push(bx - wx0, w.bed, bz - wz0, bx + wx0, w.bed, bz + wz0, bx + sway, w.bed + h, bz + sway * 0.6);
          const g0 = 0.6 + rr() * 0.3;
          for (let v = 0; v < 3; v++) c.push(0.12 * g0, 0.26 * g0, 0.14 * g0);
        }
      }
      if (p.length) {
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(p, 3));
        g.setAttribute("color", new Float32BufferAttribute(c, 3));
        g.computeVertexNormals();
        this.add(g, this.keep(litMaterial({ vertexColors: true, side: DoubleSide })), "none");
      }
      const L1 = RIVER.line;
      const rw1 = riverWater();
      const stones: BufferGeometry[] = [];
      for (let i = 0; i < L1.length; i += 4) {
        if (rw1.speed[i] > 1.2 || !this.near(L1[i][0], L1[i][1], 30) || rr() < 0.5) continue;
        const a = L1[Math.max(0, i - 1)];
        const b = L1[Math.min(L1.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = (rr() - 0.5) * 18;
        const x = L1[i][0] - ((b[1] - a[1]) / l) * off;
        const z = L1[i][1] + ((b[0] - a[0]) / l) * off;
        const w = waterAt(x, z);
        if (!w || w.depth < 0.6) continue;
        const r = 0.2 + rr() * 0.35;
        stones.push(
          tinted(new SphereGeometry(1, 5, 3).scale(r * 1.4, r * 0.6, r), rr() < 0.5 ? 0x5a5650 : 0x6a6458).translate(
            x,
            w.bed + r * 0.2,
            z,
          ),
        );
      }
      if (stones.length) this.add(mergeGeometries(stones, false), this.lambert(), "receive");
    }
    yield;
    // reeds (plan 66 S7): clumps of blades in the shallows — the pond's shelf and the river's slow
    // reach — standing out of the water, its depth to a metre and a half over it
    {
      const rr = groundsRng(2617);
      const p: number[] = [];
      const c: number[] = [];
      const spots: [number, number][] = [];
      for (let n = 0; n < 2400; n++) {
        const t = rr() * Math.PI * 2;
        const k = 0.86 + rr() * 0.16;
        spots.push([POND.cx + Math.cos(t) * POND.rx * k, POND.cz + Math.sin(t) * POND.rz * k]);
      }
      const L0 = RIVER.line;
      const rw0 = riverWater();
      for (let i = 0; i < L0.length; i += 2) {
        if (rw0.speed[i] > 0.6 || rr() < 0.55) continue;
        const a = L0[Math.max(0, i - 1)];
        const b = L0[Math.min(L0.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = (rr() < 0.5 ? -1 : 1) * (8.8 + rr() * 2);
        spots.push([L0[i][0] - ((b[1] - a[1]) / l) * off, L0[i][1] + ((b[0] - a[0]) / l) * off]);
      }
      for (const [x, z] of spots) {
        if (!this.near(x, z, 6)) continue;
        const w = waterAt(x, z);
        if (!w || w.depth > 0.5 || w.depth < 0.04 || rr() < 0.5) continue;
        const blades = 5 + Math.floor(rr() * 7);
        for (let k = 0; k < blades; k++) {
          const bx = x + (rr() - 0.5) * 0.9;
          const bz = z + (rr() - 0.5) * 0.9;
          const y0 = w.bed;
          const h = w.depth + 0.6 + rr() * 1.1;
          const lean = rr() * Math.PI * 2;
          const lx = Math.cos(lean) * 0.25 * rr();
          const lz = Math.sin(lean) * 0.25 * rr();
          const a = rr() * Math.PI;
          const wx0 = Math.cos(a) * 0.035;
          const wz0 = Math.sin(a) * 0.035;
          p.push(bx - wx0, y0, bz - wz0, bx + wx0, y0, bz + wz0, bx + lx, y0 + h, bz + lz);
          const gk = 0.55 + rr() * 0.25;
          const col = rr() < 0.3 ? [0.55 * gk, 0.5 * gk, 0.28 * gk] : [0.32 * gk, 0.45 * gk, 0.2 * gk];
          for (let v = 0; v < 3; v++) c.push(...col);
        }
      }
      if (p.length) {
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(p, 3));
        g.setAttribute("color", new Float32BufferAttribute(c, 3));
        g.computeVertexNormals();
        const m = this.keep(litMaterial({ vertexColors: true, side: DoubleSide }));
        this.add(g, m, "none");
      }
    }
    yield;
    // the river: a ribbon of water at its level, ice on it where it's slow enough to freeze (the rapid
    // and the falls stay open: grounds.ts ICE_FAST, plan 66)
    const g = new G();
    const gi = new G();
    const rs: { a: V; n: [number, number]; o: number }[] = [];
    const ri: { a: V; n: [number, number]; o: number }[] = [];
    let v = 0;
    const L = RIVER.line;
    // (at its level, running downhill: plan 66)
    const rw = riverWater();
    for (let i = 0; i < L.length - 1; i++) {
      const [ax, az] = L[i];
      const [bx, bz] = L[i + 1];
      if (!this.near(ax, az, 30)) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const o = RIVER.w / 2 + 0.6;
      const ya = rw.level[i] + 0.04;
      const yb = rw.level[i + 1] + 0.04;
      const ps: V[] = [
        [ax - nx * o, ya, az - nz * o],
        [ax + nx * o, ya, az + nz * o],
        [bx + nx * o, yb, bz + nz * o],
        [bx - nx * o, yb, bz - nz * o],
      ];
      const uv = ps.map((p) => [p[0] / 24, p[2] / 24]) as [number, number][];
      g.quad(ps[0], ps[1], ps[2], ps[3], [0, 1, 0], uv);
      rs.push({ a: [ax, ya, az], n: [nx, nz], o: RIVER.w / 2 });
      if (rw.speed[i] <= ICE_FAST && rw.speed[i + 1] <= ICE_FAST) {
        gi.quad(ps[0], ps[1], ps[2], ps[3], [0, 1, 0], uv);
        ri.push({ a: [ax, ya, az], n: [nx, nz], o: RIVER.w / 2 });
      }
      v += len;
    }
    void rs;
    // its water: a row a sample, 26 across out to over its banks' foot; rocks in it where it's fast
    // (the rapid, the falls), white round them
    const rocks: { x: number; z: number; r: number }[] = [];
    const rr = groundsRng(4417);
    for (let i = 0; i < L.length; i += 3) {
      if (rw.speed[i] < 1.5 || !this.near(L[i][0], L[i][1], 30)) continue;
      for (let n = 0; n < 2; n++) {
        if (rr() < 0.4) continue;
        const a = L[Math.max(0, i - 1)];
        const b = L[Math.min(L.length - 1, i + 1)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = (rr() - 0.5) * 16;
        rocks.push({
          x: L[i][0] - ((b[1] - a[1]) / l) * off,
          z: L[i][1] + ((b[0] - a[0]) / l) * off,
          r: 0.4 + rr() * 0.6,
        });
      }
    }
    const COLS = 26;
    let rv = grid();
    const flush = () => {
      surface(rv);
      rv = grid();
    };
    for (let i = 0; i < L.length; i++) {
      // (a stretch a step: its depth is the land's under each of its 27 a row)
      if (i % 32 === 31) yield;
      if (!this.near(L[i][0], L[i][1], 30)) {
        flush();
        continue;
      }
      const a = L[Math.max(0, i - 1)];
      const b = L[Math.min(L.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / l;
      const tz = (b[1] - a[1]) / l;
      for (let c = 0; c <= COLS; c++) {
        const off = -13 + (26 * c) / COLS;
        const x = L[i][0] - tz * off;
        const z = L[i][1] + tx * off;
        let foam = 0;
        for (const k of rocks) foam = Math.max(foam, 1 - Math.hypot(x - k.x, z - k.z) / (k.r + 1.4));
        rv.p.push(x, rw.level[i], z);
        rv.side.push(off / (RIVER.w / 2));
        rv.depth.push(rw.level[i] - terrainAt(x, z));
        rv.flow.push(rw.along[i], off / (RIVER.w / 2), rw.speed[i], foam);
        rv.dir.push(tx, tz);
      }
      join(rv, COLS);
    }
    flush();
    if (rocks.length) {
      const parts = rocks.map((k) => {
        const bed = waterAt(k.x, k.z)?.bed ?? terrainAt(k.x, k.z);
        const lv = waterAt(k.x, k.z)?.level ?? bed;
        // (faceted, its top a little out of the water)
        const top = lv + 0.1 + k.r * 0.3;
        const h = Math.max(k.r, top - bed);
        return tinted(new SphereGeometry(1, 5, 3).scale(k.r * 1.3, h, k.r), 0x5f625f, atOf("cap", k.x, k.z)).translate(
          k.x,
          top - h,
          k.z,
        );
      });
      this.add(mergeGeometries(parts, false), this.lambert());
    }
    if (!gi.empty) this.add(sided(gi.build(), ribbon(ri)), ice, "receive");
    void v;
    yield;
    // the ravine's creek: a thin ice line on its floor
    const k = new G();
    const ks: { a: V; n: [number, number]; o: number }[] = [];
    for (let i = 0; i < RAVINE.line.length - 1; i++) {
      const [ax, az] = RAVINE.line[i];
      const [bx, bz] = RAVINE.line[i + 1];
      if (!this.near(ax, az, 20)) continue;
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const nx = -(bz - az) / len;
      const nz = (bx - ax) / len;
      const ya = terrainAt(ax, az) + 0.05;
      const yb = terrainAt(bx, bz) + 0.05;
      const ps: V[] = [
        [ax - nx * 1.4, ya, az - nz * 1.4],
        [ax + nx * 1.4, ya, az + nz * 1.4],
        [bx + nx * 1.4, yb, bz + nz * 1.4],
        [bx - nx * 1.4, yb, bz - nz * 1.4],
      ];
      k.quad(ps[0], ps[1], ps[2], ps[3], [0, 1, 0], ps.map((p) => [p[0] / 24, p[2] / 24]) as [number, number][]);
      ks.push({ a: [ax, ya, az], n: [nx, nz], o: 1.4 });
    }
    if (!k.empty) {
      // (its ice the ribbon; its water a shallow one over it, waded: plan 66)
      const kg = sided(k.build(), ribbon(ks));
      this.add(kg, ice, "receive");
      const cw = grid();
      const P = kg.getAttribute("position");
      const S = kg.getAttribute("wxSide");
      for (let i = 0; i < P.count; i++) {
        cw.p.push(P.getX(i), P.getY(i) - 0.025, P.getZ(i));
        cw.side.push(S.getX(i));
        cw.depth.push(0.3);
        cw.flow.push(P.getX(i) * 0.3 + P.getZ(i) * 0.3, S.getX(i), 0.6, 0);
        cw.dir.push(0.7, 0.7);
        cw.idx.push(i);
      }
      surface(cw);
    }
    yield;
    this.longWater(ice, sided, surface, grid);
  }

  /** Silver Lake and god mode's grown lakes, iced as the pond is (from their shores in, by the room's
   *  ice), their water a grid under it in their own frame, 8 m a cell; the sea off a grown beach, never
   *  iced; the creek's water a ribbon down its bed, running, never iced (docs/plan/69, L7, phase 10). */
  private longWater(
    ice: MeshStandardMaterial,
    sided: (g: BufferGeometry, side: (i: number, x: number, z: number) => number) => BufferGeometry,
    surface: (v: {
      p: number[];
      side: number[];
      depth: number[];
      flow: number[];
      dir: number[];
      idx: number[];
    }) => void,
    grid: () => { p: number[]; side: number[]; depth: number[]; flow: number[]; dir: number[]; idx: number[] },
  ) {
    // still water in its own frame (u, v), a grid of 8 m cells from (i0, j0) to (i1, j1): each cell the
    // district's whose square its middle's in, drawn where it's within `keep` of the middle (`r`: 0
    // its middle, 1 its shore) and some of it's under the level (the land over the rest hides it);
    // iced (the room's ice, from its shores in) or not (the sea)
    const still = (o: {
      pt: (u: number, v: number) => [number, number];
      i0: number;
      i1: number;
      j0: number;
      j1: number;
      level: number;
      r: (x: number, z: number) => number;
      keep: number;
      iced: boolean;
    }) => {
      const S = 8;
      const { pt, level } = o;
      const g = new G();
      const w = grid();
      const at = new Map<number, number>();
      const cols = o.i1 - o.i0 + 1;
      const vert = (i: number, j: number) => {
        const k = (j - o.j0) * cols + (i - o.i0);
        let n = at.get(k);
        if (n === undefined) {
          const [x, z] = pt(i * S, j * S);
          const r = Math.min(1, o.r(x, z));
          n = w.p.length / 3;
          at.set(k, n);
          w.p.push(x, level, z);
          w.side.push(r);
          // (signed: over dry land below nought — the water left out there, its edge where the land
          // comes up through it, not its cells' squares: past the near land nothing hid them)
          w.depth.push(level - terrainAt(x, z));
          w.flow.push(i * S, r, 0, 0);
          w.dir.push(0.8, 0.6);
        }
        return n;
      };
      const y = level + 0.04;
      const q4 = (i: number, j: number) => [
        pt(i * S, j * S),
        pt((i + 1) * S, j * S),
        pt((i + 1) * S, (j + 1) * S),
        pt(i * S, (j + 1) * S),
        pt((i + 0.5) * S, (j + 0.5) * S),
      ];
      for (let j = o.j0; j < o.j1; j++)
        for (let i = o.i0; i < o.i1; i++) {
          const [mx, mz] = pt((i + 0.5) * S, (j + 0.5) * S);
          const r = o.r(mx, mz);
          if (r > o.keep || !this.near(mx, mz)) continue;
          // (left out where its land's all over the water: read at nine points, a cell with water in a
          // dip between its corners went missing, the shore a stair of its cells — and not past half a
          // metre over it: with 2.5, the water's waves showed through a flat shore a metre over it)
          if (r > 0.95) {
            let wet = false;
            for (let a = 0; a <= 2 && !wet; a++)
              for (let b = 0; b <= 2 && !wet; b++) {
                const [x, z] = pt((i + a / 2) * S, (j + b / 2) * S);
                wet = terrainAt(x, z) < level + 0.5;
              }
            if (!wet) continue;
          }
          const a = vert(i, j);
          const b = vert(i + 1, j);
          const d = vert(i + 1, j + 1);
          const e = vert(i, j + 1);
          w.idx.push(a, e, b, b, e, d);
          if (!o.iced) continue;
          const ps = q4(i, j)
            .slice(0, 4)
            .map(([x, z]): V => [x, y, z]);
          g.quad(ps[0], ps[3], ps[2], ps[1], [0, 1, 0], ps.map((p) => [p[0] / 30, p[2] / 30]) as [number, number][]);
        }
      if (!g.empty)
        this.add(
          sided(g.build(), (_i, x, z) => Math.min(1, o.r(x, z))),
          ice,
          "receive",
        );
      surface(w);
    };
    // Silver Lake, tilted on its long axis
    if (
      LONG_ROAD &&
      this.meets(LAKE.cx - LAKE.rx * 1.4, LAKE.cz - LAKE.rx * 1.4, LAKE.cx + LAKE.rx * 1.4, LAKE.cz + LAKE.rx * 1.4)
    ) {
      const c = Math.cos(LAKE.tilt);
      const s = Math.sin(LAKE.tilt);
      const U = Math.ceil((LAKE.rx * 1.4) / 8);
      const V = Math.ceil((LAKE.rz * 1.4) / 8);
      still({
        pt: (u, v) => [LAKE.cx + u * c - v * s, LAKE.cz + u * s + v * c],
        i0: -U,
        i1: U,
        j0: -V,
        j1: V,
        level: LAKE.level,
        r: lakeR,
        // (out to where its water ends — waterAt's — and not past: a plane over a hollow by it was a
        // pond nobody could swim in)
        keep: 1.25,
        iced: true,
      });
    }
    // god mode's grown land's (docs/plan/69, phase 10): a lake's, iced; the sea off a beach, never
    for (const gr of grownNow()) {
      const d = gr.def;
      if (d.biome !== "lake" && d.biome !== "beach") continue;
      if (!this.meets(d.x0, d.z0, d.x1, d.z1)) continue;
      const lake = d.biome === "lake";
      still({
        pt: (u, v) => [u, v],
        i0: Math.floor(d.x0 / 8),
        i1: Math.ceil(d.x1 / 8),
        j0: Math.floor(d.z0 / 8),
        j1: Math.ceil(d.z1 / 8),
        level: grownLevel(gr),
        r: lake ? (x, z) => grownLakeR(gr, x, z) : () => 0.5,
        keep: lake ? 1.3 : 1,
        iced: lake,
      });
    }
    // the creek: stations every 2 m, each the district's whose square it's in
    if (!LONG_ROAD) return;
    const cw = grid();
    let last = -1;
    for (let i = 0; i < CREEK.length; i += 2) {
      const [x, z] = CREEK[i];
      if (!this.near(x, z)) {
        last = -1;
        continue;
      }
      const a = CREEK[Math.max(0, i - 2)];
      const b = CREEK[Math.min(CREEK.length - 1, i + 2)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const tx = (b[0] - a[0]) / l;
      const tz = (b[1] - a[1]) / l;
      const y = creekWater(i);
      const n = cw.p.length / 3;
      for (const o of [-1, 1]) {
        const px = x - tz * o * 2.9;
        const pz = z + tx * o * 2.9;
        cw.p.push(px, y, pz);
        cw.side.push(o);
        cw.depth.push(Math.max(0.15, y - terrainAt(px, pz)));
        cw.flow.push(i, o, 1.4, 0);
        cw.dir.push(tx, tz);
      }
      if (last >= 0) cw.idx.push(last, last + 1, n, last + 1, n + 1, n);
      last = n;
    }
    surface(cw);
  }

  // ── the parking lot (docs/plan/42-the-lot.md): the stills draw the new one whole from the
  // shared layout; the game (stream) the ground floor's own, with its banks and cover ──
  private lot() {
    const l = lotLayout(18);
    if (!this.near((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, 40)) return;
    // (in the game the ground floor draws its asphalt, its cars and lamp posts: stills only)
    if (!this.o.stream) this.lotFloor(l);
    // the roads' weather over the driven asphalt (not the dump's strip nor the pavement)
    {
      const c = new G().color(0xffffff);
      const [x0, x1] = [l.dump.x1, l.pavement.x0];
      // (a little past the lot's north and south edges: up over the floor, seen at a slant its edge
      // parted from the floor's and a strip of bare asphalt showed, a dark line; east and west the
      // kerbs cover it)
      const [z0, z1] = [l.z0 - 0.4, l.z1 + 0.4];
      c.quad([x0, 0.12, z0], [x1, 0.12, z0], [x1, 0.12, z1], [x0, 0.12, z1], [0, 1, 0]);
      const m = this.keep(litMaterial({ color: 0xffffff }));
      // (it lies on the ground floor's asphalt: lit as that is, by its light map — its lamps' pools
      // — not the land's: the game's view sees to it, sky.ts)
      m.userData.onFloor = true;
      lotCover(m, {
        aisles: l.aisles,
        cross: [(l.cross[0].z0 + l.cross[0].z1) / 2, (l.cross[1].z0 + l.cross[1].z1) / 2],
      });
      // (its weather is a Grounds patch: the game's view.ts puts every one on — light3d.ts
      // patchGrounds; a still has this one put on by itself, unlit by the land's light)
      if (!this.o.stream) {
        const own = m.userData.grounds as { patch: (sh: unknown) => void };
        m.onBeforeCompile = (sh) => own.patch(sh);
        m.customProgramCacheKey = () => "yutopia-lot-cover-still";
      }
      this.add(c.build(), m, "receive");
    }
    // its kerbs, islands, pavement, snow and sign (the game's cars come and go: no snow in its
    // empty bays there yet)
    const d = lotDressing(l, this.o.stream ? null : [...l.cars, ...(this.o.parked ?? [])]);
    this.add(d.solid, this.lambert());
    this.add(d.snow, this.lambert());
    const st = this.keep(tex(lotSignCanvas(this.T), false));
    this.add(d.sign, this.lambert(0xffffff, st, false), "none");
  }

  /** The lot's floor as a still draws it (the game's is the ground floor's own): the asphalt
   *  painted, the seeded cars under snow, the lamps, the path to the doors. */
  private lotFloor(l: ReturnType<typeof lotLayout>) {
    // the asphalt, painted
    const t = this.keep(tex(lotPaintCanvas(this.T, l, 20), false));
    const a = new G();
    a.quad(
      [l.x0, 0.03, l.z0],
      [l.x1, 0.03, l.z0],
      [l.x1, 0.03, l.z1],
      [l.x0, 0.03, l.z1],
      [0, 1, 0],
      [
        [0, 1],
        [1, 1],
        [1, 0],
        [0, 0],
      ],
    );
    this.add(a.build(), this.lambert(0xffffff, t, false), "receive");
    // the cars, under snow
    const solids: BufferGeometry[] = [];
    const glass: BufferGeometry[] = [];
    for (const c of l.cars) {
      const { solid, glass: gl } = carGeometry(c.wagon, CAR_COLOURS[c.colour], c.snowy);
      const ry = (c.dir > 0 ? 0 : Math.PI) + c.tilt;
      solids.push(place(solid, c.x, 0.03, c.z, ry));
      glass.push(place(gl, c.x, 0.03, c.z, ry));
    }
    this.add(mergeGeometries(solids, false), this.lambert());
    this.add(mergeGeometries(glass, false), this.lambert(0x9aa6ae), "cast");
    for (const g of [...solids, ...glass]) g.dispose();
    for (const m of l.lamps) this.lampAt(m.x, m.z, m.rot === 0 ? 0 : Math.PI, "cobra");
    // the cleared path from the pavement to the doors
    const p = new G().color(0xbab9b4);
    p.quad([l.pavement.x1, 0.035, 16], [0, 0.035, 16], [0, 0.035, 20], [l.pavement.x1, 0.035, 20], [0, 1, 0]);
    this.add(p.build(), this.lambert(), "receive");
  }

  // ── the woods: instanced, full detail near, cheap far ──
  private woods() {
    const { cx, cz, radius } = this.o;
    const near = (this.o.near ?? 140) * 1.1;
    const trees: Tree[] = [];
    for (let j = Math.floor((cz - radius) / CHUNK); j <= Math.floor((cz + radius) / CHUNK); j++)
      for (let i = Math.floor((cx - radius) / CHUNK); i <= Math.floor((cx + radius) / CHUNK); i++)
        for (const t of treesIn(i, j))
          if (
            Math.hypot(t.x - cx, t.z - cz) < radius &&
            !(this.o.clear ?? []).some((c) => Math.hypot(t.x - c.x, t.z - c.z) < c.r)
          )
            trees.push(t);
    const r = groundsRng(9);
    const pines = [0, 1, 2].map(() => this.keep(pineGeometry(r)));
    const farPine = this.keep(farPineGeometry());
    const birches = [0, 1, 2].map(() => this.keep(crowned(birchGeometry(r), ...BIRCH_LEAVES)));
    const bares = [0, 1, 2].map((i) => this.keep(i < 2 ? crowned(bareTree3(r), ...BARE_LEAVES) : bareTree3(r)));
    const mat = this.lambert();
    const groups = new Map<BufferGeometry, Matrix4[]>();
    const m4 = (t: Tree, s: number) =>
      new Matrix4().compose(
        new Vector3(t.x, t.y - 0.25, t.z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.ry),
        new Vector3(s, s * (0.9 + (t.s % 0.2)), s),
      );
    for (const t of trees) {
      const d = Math.hypot(t.x - cx, t.z - cz);
      let g: BufferGeometry;
      let s = t.s;
      if (t.kind === "pine") {
        g = d < near ? pines[Math.floor(t.ry * 10) % 3] : farPine;
        s *= 1.45;
      } else if (d > near * 1.8) continue;
      else if (t.kind === "birch") g = birches[Math.floor(t.ry * 10) % 3];
      else {
        g = bares[Math.floor(t.ry * 10) % 3];
        s *= 1.7;
      }
      const l = groups.get(g) ?? [];
      groups.set(g, l);
      l.push(m4(t, s));
    }
    for (const [g, ms] of groups) {
      const mesh = snowShadow(new InstancedMesh(g, mat, ms.length));
      for (const [i, m] of ms.entries()) mesh.setMatrixAt(i, m);
      mesh.castShadow = g !== farPine;
      mesh.receiveShadow = false;
      this.root.add(mesh);
    }
    // soft snow mounds at the trunks' feet (near only)
    const mounds: BufferGeometry[] = [];
    for (const t of trees)
      if (t.kind === "pine" && Math.hypot(t.x - cx, t.z - cz) < near * 0.6)
        mounds.push(
          place(
            tinted(new SphereGeometry(1, 7, 4).scale(2.2 * t.s, 0.45, 2.2 * t.s), 0xf6f8fb, atOf("mound", t.x, t.z)),
            t.x,
            t.y - 0.2,
            t.z,
          ),
        );
    if (mounds.length) this.add(mergeGeometries(mounds, false), mat, "receive");
    for (const m of mounds) m.dispose();
  }

  // ── buildings ──
  private facade: { map: CanvasTexture; lit: CanvasTexture; ledge: CanvasTexture } | null = null;
  private curtainMat(): MeshLambertMaterial {
    if (!this.facade) {
      this.facade = facadeCanvases(this.T);
      this.keep(this.facade.map);
      this.keep(this.facade.lit);
      this.keep(this.facade.ledge);
    }
    const m = this.keep(
      litMaterial({
        map: this.facade.map,
        emissive: 0xffffff,
        emissiveMap: this.facade.lit,
        emissiveIntensity: 0,
      }),
    );
    // (the ledges' snow by its mask, as the snow lies: light3d.ts)
    m.userData.wxLedge = this.facade.ledge;
    return this.glows(m, 0.9, "windows");
  }
  private building(b: Building) {
    // (plan 110: every kind but the HQ's and the blocks' is laid out by the kit: building-styles.ts)
    const L = layoutOf(b);
    if (L) return this.kitBuilding(b, L);
    // (turned: built on a side its kind's builder draws, then turned about its plot's middle —
    // shared turnOf, its solids the same — docs/plan/53-the-god-mode.md phase 9)
    const t = turnOf(b);
    if (t.k) return this.turned(b, t);
    const n = this.root.children.length;
    this.buildingBody(b);
    this.settle(b);
    // one you walk into (the town's bar, diner, market; the gatehouse): its
    // inside; while you're in, its outside goes (a doll's house: the inside's
    // walls face in, the near one turned away from the camera)
    const inside = this.o.stream ? insideOf(b) : null;
    if (!inside) return;
    const added = this.root.children.slice(n);
    // (in it while the eyes are under its roof: up on it, it's all there)
    const under = groundAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + wallsHigh(b) - 0.3;
    this.cuts.set(b.key, { b, parts: added, under });
    this.interior(inside);
  }
  // ── plan 110: a kit building — its layout's batches into its cell's (a few draws a street), near and far;
  // one you walk into its own (its outside goes while you're in); its signs, lamps, snow, drifts ──
  private kitCells = new Map<
    string,
    { lod: LOD; packs: { near: Packed; far: Packed }[]; geos: BufferGeometry[]; cx: number; cz: number }
  >();
  private kitLoading = false;
  /** What a step made again in place (a kit cell a building joined): the stream patches its new meshes' materials
   *  (`step()` hands on only what's new at the root). Emptied by whoever reads it. */
  touched: Object3D[] = [];
  private nativeMod: (typeof import("../furn/native") & { Out: typeof import("./kit3d").Out }) | null = null;
  private nativeLoading = false;
  private kitBuilding(b: Building, L: Layout) {
    // (one walked into: its furniture the kit's, furn/native.ts — loaded first)
    const wantsNative = this.o.stream && !!insideOf(b) && !this.nativeMod;
    if (wantsNative && !this.nativeLoading) {
      this.nativeLoading = true;
      void Promise.all([import("../furn/native"), import("./kit3d")]).then(([m, k]) => {
        this.nativeMod = { ...m, Out: k.Out };
      });
    }
    if (!kitReady() || wantsNative) {
      if (!this.kitLoading && !kitReady()) {
        this.kitLoading = true;
        void loadKit().then((ok) => {
          // (a still's Grounds are made at once: drawn as soon as it's in)
          if (ok && !this.o.stream)
            for (const u of BUILDINGS) if (this.near(u.x0, u.z0, 60) && layoutOf(u)) this.building(u);
        });
      }
      if (this.o.stream) {
        this.queue(() => this.building(b), { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }, 1);
        this.waiting = true;
      }
      return;
    }
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const y0 = groundAt(cx, cz);
    const c = coloursOf(b);
    const inside = this.o.stream ? insideOf(b) : null;
    // (the rooms behind its glass — none on a floor walked into: its own inside's seen through it, plan 111)
    // (plan 112: a building with a space has its real inside, drawn near — none of the rooms; far, its panes)
    const raw = kitBatches(
      L,
      y0,
      c,
      inside?.space ? null : { ...roomUse(b.kind), insideH: inside ? inside.fy + insideHeight(b) : undefined },
      !!inside?.space,
    );
    const near = packBatches(raw.near);
    const far = packBatches(raw.far);
    const n = this.root.children.length;
    let drawn: Object3D;
    if (inside) {
      // its own, near and far, round its middle
      const geos: BufferGeometry[] = [];
      const lod = this.kitLod(cx, cz, [{ near, far }], geos);
      for (const g of geos) this.keep(g);
      this.root.add(lod);
      drawn = lod;
      if (inside.space) this.standInRooms(b, L, y0, cx, cz);
      // (its inside's ceiling, as high as its walls: through its windows no sky over the room — gone with the
      // outside while you're in, so the camera over your shoulder still sees down in; a space's storeys have
      // their own — plan 112)
      if (!inside.space) {
        const H = inside.fy + insideHeight(b);
        const e = 0.12;
        const cg = new G();
        cg.color(0xe8e2d6).quad(
          [b.x0 + e, y0 + H, b.z1 - e],
          [b.x1 - e, y0 + H, b.z1 - e],
          [b.x1 - e, y0 + H, b.z0 + e],
          [b.x0 + e, y0 + H, b.z0 + e],
          [0, -1, 0],
        );
        this.add(cg.build(), this.lambert());
      }
    } else {
      const key = `${Math.floor(cx / 64)},${Math.floor(cz / 64)}`;
      let cell = this.kitCells.get(key);
      if (!cell) {
        const gx = Math.floor(cx / 64) * 64 + 32;
        const gz = Math.floor(cz / 64) * 64 + 32;
        cell = { lod: new LOD(), packs: [], geos: [], cx: gx, cz: gz };
        cell.lod.position.set(gx, 0, gz);
        cell.lod.name = `kit-cell:${key}`;
        this.kitCells.set(key, cell);
        this.root.add(cell.lod);
      }
      cell.packs.push({ near, far });
      for (const g of cell.geos) g.dispose();
      cell.geos = [];
      this.kitLod(cell.cx, cell.cz, cell.packs, cell.geos, cell.lod);
      drawn = cell.lod;
    }
    this.occlude(b, L, y0, drawn, inside);
    for (const sg of L.signs) this.kitSign(sg, y0);
    for (const p of L.lamps)
      this.lights.push({ p: new Vector3(p[0], y0 + p[1], p[2]), kind: "porch", color: 0xffd9a0, r: 6 });
    if (L.snow.length) {
      const g = new G();
      const r = groundsRng(Math.round(b.x0 * 13 + b.z0 * 7 + 1));
      // (each lies a hair in from the edges it's laid to: its sides in the plane of a fascia's or a verge's
      // face flickered — plan 111)
      const IN = 0.025;
      for (const s of L.snow) {
        if (s.t === "flat") flatSnow(g, s.x0 + IN, s.z0 + IN, s.x1 - IN, s.z1 - IN, y0 + s.y + 0.004, s.deep ?? 0.3, r);
        else {
          // (in along its eave, from each end)
          const ex = s.h1[0] - s.h0[0];
          const ez = s.h1[2] - s.h0[2];
          const el = Math.hypot(ex, ez) || 1;
          const ix = (ex / el) * IN;
          const iz = (ez / el) * IN;
          slopeSnow(
            g,
            [s.h0[0] + ix, y0 + s.h0[1], s.h0[2] + iz],
            [s.h1[0] - ix, y0 + s.h1[1], s.h1[2] - iz],
            [s.l0[0] + ix, y0 + s.l0[1], s.l0[2] + iz],
            [s.l1[0] - ix, y0 + s.l1[1], s.l1[2] - iz],
            s.deep ?? 0.24,
            r,
            0.55,
          );
        }
      }
      // (a pitched roof's eaves: icicles along them)
      for (const s of L.snow)
        if (s.t === "slope" && s.h0[1] - s.l0[1] > 0.6)
          icicles(g, [s.l0[0], y0 + s.l0[1] - 0.12, s.l0[2]], [s.l1[0], y0 + s.l1[1] - 0.12, s.l1[2]], r, 0.32);
      // (every window's sill: the snow on it)
      for (const p of L.parts) {
        const o = OPENINGS[p.part];
        if (
          !o ||
          !p.part.startsWith("win-") ||
          p.part === "win-curtain" ||
          p.part === "win-bay" ||
          p.part.includes("ribbon")
        )
          continue;
        const ax = Math.cos(p.ry);
        const az = -Math.sin(p.ry);
        const ox = Math.sin(p.ry);
        const oz = Math.cos(p.ry);
        const hw = o.w / 2 + 0.12;
        const xs = [p.x - ax * hw - ox * 0.02, p.x + ax * hw + ox * 0.07];
        const zs = [p.z - az * hw - oz * 0.02, p.z + az * hw + oz * 0.07];
        const yy = y0 + p.y + 0.004;
        snowBox(
          g,
          Math.min(...xs),
          yy,
          Math.min(...zs),
          Math.max(...xs),
          yy + 0.04 + 0.03 * Math.abs(Math.sin(p.x * 12.9 + p.z * 7.3)),
          Math.max(...zs),
        );
      }
      if (!g.empty) this.add(g.build(), this.lambert());
    }
    if (b.kind !== "garage" && b.kind !== "silo") this.settle(b);
    if (b.kind === "house" && (b.face === "e" || b.face === "w")) this.housePlants(b);
    if (!inside) return;
    const added = this.root.children.slice(n);
    const under = y0 + L.eave - 0.3;
    this.cuts.set(b.key, { b, parts: added, under, space: !!inside.space });
    this.interior(inside);
  }
  /** (plan 165) What each kit building here hides with while it's drawn (tp/horizon.ts; Culling.layHorizon reads
   *  them): its walled masses and its openings, its heights over `y0`; `drawn`: what's in the scene of it (not
   *  shown: it hides nothing); `rooms`: its stand-in rooms by storey — a storey whose rooms are off has its real
   *  inside drawn, and is seen through; `always`: the storeys seen through whatever (a walked-into building with no
   *  space: its ground floor's real). */
  readonly occluders = new Map<
    string,
    {
      o: Occluder;
      y0: number;
      drawn: Object3D;
      rooms: Map<number, Object3D> | null;
      always: number;
      x0: number;
      z0: number;
      x1: number;
      z1: number;
    }
  >();
  private occlude(b: Building, L: Layout, y0: number, drawn: Object3D, inside: ReturnType<typeof insideOf>) {
    const fl = L.storeys ?? [];
    // (a space's storeys as its rooms have them — standInRooms; one walked into without a space: its openings under
    // its inside's height are its ground floor's, seen through — kit-rooms.ts `insideH`)
    const H = inside && !inside.space ? inside.fy + insideHeight(b) : 0;
    const o = occluderOf(L, (y) => {
      if (H) return y < H + 0.5 ? 0 : 1;
      let s = 0;
      for (let i = 0; i < fl.length - 1; i++) if (y >= fl[i] - 0.3) s = i;
      return s;
    });
    if (!o) {
      this.occluders.delete(b.key);
      return;
    }
    let x0 = Number.POSITIVE_INFINITY;
    let z0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let z1 = Number.NEGATIVE_INFINITY;
    for (let m = 0; m < o.masses.length; m += 5) {
      x0 = Math.min(x0, o.masses[m]);
      z0 = Math.min(z0, o.masses[m + 1]);
      x1 = Math.max(x1, o.masses[m + 2]);
      z1 = Math.max(z1, o.masses[m + 3]);
    }
    const rooms = inside?.space ? (this.rooms.get(b.key) ?? null) : null;
    // (a space's storey with openings and no rooms to stand behind them — solid doors only —: taken as seen through)
    let always = H ? 1 : 0;
    if (inside?.space)
      for (let h = 8; h < o.holes.length; h += 9) if (!rooms?.has(o.holes[h])) always |= 1 << o.holes[h];
    this.occluders.set(b.key, {
      o,
      y0,
      drawn,
      rooms,
      always,
      x0,
      z0,
      x1,
      z1,
    });
  }
  /** (plan 161 phase 5, F4) Each walked-into building's stand-in rooms behind its openings, by storey (0 its
   *  ground): the view shows a storey's where its real inside isn't drawn (`View.syncRooms`) — the real one only
   *  near, these from the street. Near only, as the kit's own rooms are (past KIT_FAR its panes). */
  readonly rooms = new Map<string, Map<number, Object3D>>();
  private standInRooms(b: Building, L: Layout, y0: number, cx: number, cz: number) {
    const fl = L.storeys ?? [];
    // (an opening's storey: the last floor at or under its foot — the list's last is the top's ceiling)
    const storeyOf = (y: number) => {
      let s = 0;
      for (let i = 0; i < fl.length - 1; i++) if (y - y0 >= fl[i] - 0.3) s = i;
      return s;
    };
    const by = roomsByStorey(L, y0, roomUse(b.kind), storeyOf);
    if (!by.size) return;
    const lod = new LOD();
    lod.name = `kit-rooms:${b.key}`;
    lod.position.set(cx, 0, cz);
    const near = new Group();
    const map = new Map<number, Object3D>();
    for (const [st, packed] of by) {
      const g = new Group();
      g.name = `rooms:${st}`;
      for (const [k, p] of packed) {
        const geo = this.keep(packGeometry([p]));
        geo.translate(-cx, 0, -cz);
        const m = new Mesh(
          geo,
          kitMaterial(k, (mm, on, kind) => this.glows(mm as MeshStandardMaterial, on, kind)),
        );
        m.castShadow = false;
        m.receiveShadow = true;
        g.add(m);
      }
      near.add(g);
      map.set(st, g);
    }
    lod.addLevel(near, 0);
    lod.addLevel(new Group(), KIT_FAR);
    this.root.add(lod);
    this.rooms.set(b.key, map);
  }
  /** Batches (a cell's or a building's) as an LOD at (cx, cz): its near level all of them, its far one without
   *  the parts (past KIT_FAR). Its geometries in `geos`, kept. */
  private kitLod(
    cx: number,
    cz: number,
    packs: { near: Packed; far: Packed }[],
    geos: BufferGeometry[],
    into?: LOD,
  ): LOD {
    const lod = into ?? new LOD();
    if (!into) lod.position.set(cx, 0, cz);
    else {
      // (made again in place: the view's cull boxes it again — its old box was its first building's, and the cell
      // went whenever that one was out of sight: plan 111 — and the stream patches what's new in it)
      lod.userData.cullV = ((lod.userData.cullV as number | undefined) ?? 0) + 1;
      if (this.o.stream) this.touched.push(lod);
    }
    for (const lv of [...lod.levels]) lod.removeLevel(lv.distance);
    for (const ch of [...lod.children]) lod.remove(ch);
    const level = (which: "near" | "far") => {
      const g = new Group();
      const all = new Map<MatKey, Pack[]>();
      for (const p of packs)
        for (const [k, a] of p[which]) {
          let t = all.get(k);
          if (!t) {
            t = [];
            all.set(k, t);
          }
          t.push(a);
        }
      for (const [k, list] of all) {
        const geo = packGeometry(list);
        geo.translate(-cx, 0, -cz);
        // (a cell's: made again as each of its buildings comes, so kept by its cell, not with the rest —
        // each making's let go when the next is in, not held till the Grounds go)
        geos.push(geo);
        const m = snowShadow(
          new Mesh(
            geo,
            kitMaterial(k, (mm, on, kind) => this.glows(mm as MeshStandardMaterial, on, kind)),
          ),
        );
        const lit = k === "glow" || k === "pane-lit";
        // (the rooms are inside: they cast nothing; the glass drawn after the rest)
        const inner = k === "glass" || k === "glass-in" || k === "room" || k === "room-lit";
        m.castShadow = !lit && !inner;
        m.receiveShadow = k !== "glass" && k !== "glass-in";
        if (k === "glass" || k === "glass-in") m.renderOrder = 2;
        g.add(m);
      }
      // (plan 161 phase 6: its shadow the same, cast by a mesh a side of the faces — every material's mesh was its
      // own draw in each of the sun's maps)
      if (KIT_PROXY) {
        shadowProxy(g, HIDDEN_LAYER);
        for (const c of g.children) if (c.name === "shadow") geos.push((c as Mesh).geometry);
      }
      return g;
    };
    lod.addLevel(level("near"), 0);
    lod.addLevel(level("far"), KIT_FAR);
    return lod;
  }
  /** A sign's words on its board (`y0` its building's ground). */
  private kitSign(sg: Layout["signs"][number], y0: number) {
    const t = signFace(this.T, sg.text, Math.max(48, Math.round((512 * sg.h) / Math.max(0.2, sg.w))), sg.bg, sg.fg);
    const m = sg.lit
      ? this.glows(
          this.keep(litMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 })),
          0.6,
          "sign",
        )
      : this.keep(litMaterial({ map: t }));
    const mesh = new Mesh(this.keep(new PlaneGeometry(sg.w, sg.h)), m);
    mesh.position.set(sg.x, y0 + sg.y + sg.h / 2, sg.z);
    mesh.rotation.y = sg.ry;
    this.root.add(mesh);
  }
  /** God mode's turned building: what's built of it moved into a pivot at its plot's middle,
   *  turned `t.k` quarters; its lights and pools turned with it (`xf`). */
  private xf: ((x: number, z: number) => [number, number]) | null = null;
  private turned(b: Building, t: { k: number; b: Building }) {
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const n = this.root.children.length;
    const l = this.lights.length;
    this.xf = (x, z) => quarter(x, z, cx, cz, t.k);
    this.buildingBody(t.b);
    this.settle(t.b);
    this.xf = null;
    const pivot = new Group();
    pivot.name = `turned:${b.key}`;
    pivot.position.set(cx, 0, cz);
    pivot.rotation.y = (t.k * Math.PI) / 2;
    for (const o of this.root.children.slice(n)) {
      this.root.remove(o);
      o.position.x -= cx;
      o.position.z -= cz;
      pivot.add(o);
    }
    this.root.add(pivot);
    for (const L of this.lights.slice(l)) {
      const [x, z] = quarter(L.p.x, L.p.z, cx, cz, t.k);
      L.p.x = x;
      L.p.z = z;
    }
  }
  /** An inside's fits the furniture kit has a piece for, drawn as the kit draws them (each its back to the wall
   *  nearest it, centred in its spot or repeated along it), as one mesh; the ones drawn returned. */
  private nativeFits(i: Inside, y0: number): Set<Inside["fits"][number]> {
    const done = new Set<Inside["fits"][number]>();
    const m = this.nativeMod;
    if (!m) return done;
    const { b } = i;
    const out = new m.Out();
    let n = 0;
    const work = DESK_KINDS.has(b.kind);
    const mid = (f: Inside["fits"][number]) => [f.x + f.w / 2, f.z + f.d / 2] as const;
    const tables = i.fits.filter(
      (f) => f.kind === "table" || f.kind === "counter" || f.kind === "desk" || f.kind === "booth",
    );
    for (const f of i.fits) {
      const list = f.kind === "table" && work ? ["desk", "folding_table"] : NATIVE_FIT[f.kind];
      if (!list) continue;
      // (a seat faces what it's at — the nearest table or counter; the rest put their backs to the nearest wall)
      let rot: number;
      if ((f.kind === "chair" || f.kind === "stool") && tables.length) {
        const [cx, cz] = mid(f);
        let best = tables[0];
        let bd = Number.POSITIVE_INFINITY;
        for (const t of tables) {
          const [tx, tz] = mid(t);
          const d = Math.max(0, Math.abs(cx - tx) - t.w / 2) + Math.max(0, Math.abs(cz - tz) - t.d / 2);
          if (d < bd) {
            bd = d;
            best = t;
          }
        }
        const [tx, tz] = mid(best);
        const dx = tx - cx;
        const dz = tz - cz;
        // (facing +z: its back north, rot 0; −x: back east, 1; −z: back south, 2; +x: back west, 3)
        rot = Math.abs(dx) > Math.abs(dz) ? (dx < 0 ? 1 : 3) : dz > 0 ? 0 : 2;
      } else {
        const dN = f.z - b.z0;
        const dS = b.z1 - (f.z + f.d);
        const dW = f.x - b.x0;
        const dE = b.x1 - (f.x + f.w);
        const near = Math.min(dN, dS, dW, dE);
        const free = f.kind === "rug" || f.kind === "coffee" || f.kind === "table";
        rot = free ? (f.w >= f.d ? 0 : 1) : near === dN ? 0 : near === dE ? 1 : near === dS ? 2 : 3;
      }
      let drawn = false;
      for (const kind of list) {
        let e: ReturnType<typeof entry>;
        try {
          e = entry(kind as ObjectKind);
        } catch {
          continue;
        }
        if (!e || !m.isNative(kind)) continue;
        const [rw, rh] = rot % 2 ? [e.h, e.w] : [e.w, e.h];
        // (too big for its spot: the next, or drawn as it was)
        if (rw > f.w + 0.6 || rh > f.d + 0.6) continue;
        const along = rot % 2 ? f.d / rh : f.w / rw;
        const count = TILED.has(kind) ? Math.max(1, Math.floor(along + 0.15)) : 1;
        // (a home's, a bar's, a diner's chairs bentwood; the work places' task chairs)
        const props = kind === "chair" ? { variant: work ? 0 : 2 } : undefined;
        for (let k = 0; k < count; k++) {
          const ox = rot % 2 ? (f.w - rw) / 2 : (f.w - rw * count) / 2 + k * rw;
          const oz = rot % 2 ? (f.d - rh * count) / 2 + k * rh : (f.d - rh) / 2;
          const one = new m.Out();
          m.nativeInto(one, {
            id: `in-${b.key}-${n++}`,
            kind,
            x: f.x + ox,
            y: f.z + oz,
            yaw: (rot * Math.PI) / 2,
            ...(props && { props }),
          });
          for (let q = 1; q < one.lit.pos.length; q += 3) one.lit.pos[q] += y0 + 0.03;
          // (a loop, not a spread: a piece's tens of thousands of numbers overflow the call's arguments)
          for (const v of one.lit.pos) out.lit.pos.push(v);
          for (const v of one.lit.nor) out.lit.nor.push(v);
          for (const v of one.lit.col) out.lit.col.push(v);
        }
        drawn = true;
        break;
      }
      if (drawn) done.add(f);
    }
    if (!out.lit.empty) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(out.lit.pos, 3));
      g.setAttribute("normal", new Float32BufferAttribute(out.lit.nor, 3));
      g.setAttribute("color", new Float32BufferAttribute(out.lit.col, 4));
      this.add(g, this.lambert(), "both");
    }
    return done;
  }
  private interior(i: Inside) {
    const { b } = i;
    // (plan 112: a space's floors, walls and things are the structure's — drawn by the 3D view's floors)
    if (i.space) return;
    // (its floor at its door's sill: the plinth kept, plan 111)
    const y0 = groundAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) + (i.fy ?? 0);
    // (plan 104: the skate hall's inside as Blender built it — its floor, walls, trusses, fittings, murals, the
    // pro shop's counter over its fit — and its lamps at the fittings)
    if (b.key === SKATE_HALL.key && this.hallGlb("in")) {
      // (its fittings: three rows down the hall, one a bay between its trusses — tools/art/skate-parks/hall.py —
      // a lamp at every other)
      const rows = [b.z0 + 0.12 + 6, (b.z0 + b.z1) / 2, b.z1 - 0.12 - 6.5];
      let k = 0;
      for (const z of rows)
        for (let bay = 0; bay < 6; bay++)
          if (k++ % 2 === 0)
            this.lights.push({
              p: new Vector3(b.x0 + 6.1 + bay * 6.1, y0 + 6.45, z),
              kind: "porch",
              color: 0xeef3ff,
              r: 13,
            });
      return;
    }
    const g = new G();
    // the floor
    g.color(new Color(i.floor).getHex());
    g.quad(
      [b.x0 + 0.05, y0 + 0.03, b.z0 + 0.05],
      [b.x1 - 0.05, y0 + 0.03, b.z0 + 0.05],
      [b.x1 - 0.05, y0 + 0.03, b.z1 - 0.05],
      [b.x0 + 0.05, y0 + 0.03, b.z1 - 0.05],
      [0, 1, 0],
    );
    // the walls from inside (the doorway open)
    const hall = b.key === SKATE_HALL.key;
    const wallC =
      b.kind === "bar"
        ? 0x4a3426
        : ((
            {
              church: 0xece6d8,
              school: 0xd9d2b8,
              police: 0xc9ccc4,
              fire: 0xb8b4aa,
              clinic: 0xe4ebe8,
              library: 0xd8c9a8,
              office: 0xd8d6d0,
              hotel: 0xc9b89a,
              apartments: 0xd6cdb8,
              house: 0xe2d8c4,
              shed: 0x9a8a72,
              boathouse: 0x8a7a64,
              warehouse: 0xa8a69e,
            } as Partial<Record<string, number>>
          )[b.kind] ?? (b.kind === "barn" ? 0x6a4a34 : b.kind === "farmhouse" ? 0xd8c9a8 : hall ? 0x9aa0a4 : 0xe6e0d4));
    // (the farm's and the skate hall's: as tall as they are outside — under their roofs, not open to the sky)
    // (plan 110: the barn's walls as tall as its kit's, the fire station's bays as tall as their doors)
    const H = hall ? wallsHigh(b) : insideHeight(b);
    // (as high as the doorway outside: tp barn(), farmhouse(), warehouse())
    const doorH = b.kind === "barn" || hall ? 2.8 : 2.4;
    const e = 0.12;
    g.color(wallC);
    for (let x = b.x0; x < b.x1; x++) {
      if (wallEdgeAt("h", x, b.z0))
        g.quad([x, y0, b.z0 + e], [x + 1, y0, b.z0 + e], [x + 1, y0 + H, b.z0 + e], [x, y0 + H, b.z0 + e], [0, 0, 1]);
      if (wallEdgeAt("h", x, b.z1))
        g.quad([x, y0, b.z1 - e], [x + 1, y0, b.z1 - e], [x + 1, y0 + H, b.z1 - e], [x, y0 + H, b.z1 - e], [0, 0, -1]);
    }
    for (let z = b.z0; z < b.z1; z++) {
      if (wallEdgeAt("v", b.x0, z))
        g.quad([b.x0 + e, y0, z], [b.x0 + e, y0, z + 1], [b.x0 + e, y0 + H, z + 1], [b.x0 + e, y0 + H, z], [1, 0, 0]);
      if (wallEdgeAt("v", b.x1, z))
        g.quad([b.x1 - e, y0, z], [b.x1 - e, y0, z + 1], [b.x1 - e, y0 + H, z + 1], [b.x1 - e, y0 + H, z], [-1, 0, 0]);
    }
    // over the doorway, when the walls go higher than it
    if (H > doorH + 0.2) {
      const d = i.door;
      for (let u = d.from; u < d.to; u++) {
        if (d.dir === "h") {
          const z = d.at === b.z0 ? b.z0 + e : b.z1 - e;
          const n: V = d.at === b.z0 ? [0, 0, 1] : [0, 0, -1];
          g.quad([u, y0 + doorH, z], [u + 1, y0 + doorH, z], [u + 1, y0 + H, z], [u, y0 + H, z], n);
        } else {
          const x = d.at === b.x0 ? b.x0 + e : b.x1 - e;
          const n: V = d.at === b.x0 ? [1, 0, 0] : [-1, 0, 0];
          g.quad([x, y0 + doorH, u], [x, y0 + doorH, u + 1], [x, y0 + H, u + 1], [x, y0 + H, u], n);
        }
      }
    }
    // the barn's roof from below: the underside of its slopes, its gable ends, the trusses (they
    // face down: a camera above them still sees in). (The farmhouse has none: its room's too low for
    // the camera over your shoulder to be under a ceiling — as the town's, it's open above.)
    if (b.kind === "barn") {
      const zm = (b.z0 + b.z1) / 2;
      const top = y0 + H;
      const ridge = top + 4.2;
      g.color(0x5a3e2c);
      g.quad([b.x1, top, b.z0 + e], [b.x0, top, b.z0 + e], [b.x0, ridge, zm], [b.x1, ridge, zm], [0, -1, 0.6]);
      g.quad([b.x0, top, b.z1 - e], [b.x1, top, b.z1 - e], [b.x1, ridge, zm], [b.x0, ridge, zm], [0, -1, -0.6]);
      g.color(wallC);
      g.quad([b.x0 + e, top, b.z1], [b.x0 + e, top, b.z0], [b.x0 + e, ridge, zm], [b.x0 + e, ridge, zm], [1, 0, 0]);
      g.quad([b.x1 - e, top, b.z0], [b.x1 - e, top, b.z1], [b.x1 - e, ridge, zm], [b.x1 - e, ridge, zm], [-1, 0, 0]);
      // trusses: a tie beam across, two rafters up to the ridge, a king post
      g.color(0x4a3426);
      for (let x = b.x0 + 3; x < b.x1 - 1; x += 4) {
        g.box(x - 0.1, top - 0.2, b.z0 + 0.1, x + 0.1, top, b.z1 - 0.1);
        g.box(x - 0.08, top, zm - 0.08, x + 0.08, ridge - 0.1, zm + 0.08);
        for (let k = 0; k < 8; k++) {
          const u = (k + 0.5) / 8;
          for (const [za, zb] of [
            [b.z0 + 0.2, zm],
            [b.z1 - 0.2, zm],
          ]) {
            const z = za + (zb - za) * u;
            const y = top + (ridge - top) * u - 0.25;
            g.box(x - 0.08, y - 0.12, z - 0.35, x + 0.08, y + 0.12, z + 0.35);
          }
        }
      }
      g.box(b.x0, ridge - 0.35, zm - 0.12, b.x1, ridge - 0.1, zm + 0.12);
      // the hay loft over the east end: its floor, a ladder up to it
      g.color(0x6d5a44).box(b.x1 - 6, top - 2.2, b.z0 + 0.15, b.x1 - 0.15, top - 2.0, b.z1 - 0.15);
      g.color(0xc9a95a).box(b.x1 - 5.5, top - 2.0, b.z0 + 1, b.x1 - 0.5, top - 1.2, b.z0 + 6);
      g.color(0x5a4636);
      for (const dz of [-0.35, 0.35]) g.box(b.x1 - 6.4, y0, zm + dz - 0.05, b.x1 - 6.3, top - 2.0, zm + dz + 0.05);
      for (let y = y0 + 0.4; y < top - 2.1; y += 0.4) g.box(b.x1 - 6.4, y, zm - 0.35, b.x1 - 6.3, y + 0.06, zm + 0.35);
    }
    // the skate hall's roof from below: its shallow slopes, the gables, steel trusses, the strip lights hung
    // under them (lit at night); its ramps are the skate's pieces (skateParks)
    if (hall) {
      const zm = (b.z0 + b.z1) / 2;
      const top = y0 + H;
      const ridge = top + 1.6;
      g.color(0x6b7075);
      g.quad([b.x1, top, b.z0 + e], [b.x0, top, b.z0 + e], [b.x0, ridge, zm], [b.x1, ridge, zm], [0, -1, 0.2]);
      g.quad([b.x0, top, b.z1 - e], [b.x1, top, b.z1 - e], [b.x1, ridge, zm], [b.x0, ridge, zm], [0, -1, -0.2]);
      g.color(wallC);
      g.quad([b.x0 + e, top, b.z1], [b.x0 + e, top, b.z0], [b.x0 + e, ridge, zm], [b.x0 + e, ridge, zm], [1, 0, 0]);
      g.quad([b.x1 - e, top, b.z0], [b.x1 - e, top, b.z1], [b.x1 - e, ridge, zm], [b.x1 - e, ridge, zm], [-1, 0, 0]);
      g.color(0x3c4146);
      for (let x = b.x0 + 4; x < b.x1 - 1; x += 6) {
        g.box(x - 0.08, top - 0.35, b.z0 + 0.1, x + 0.08, top - 0.15, b.z1 - 0.1);
        g.box(x - 0.06, top - 0.15, zm - 0.06, x + 0.06, ridge - 0.1, zm + 0.06);
        for (const [za, zb] of [
          [b.z0 + 0.2, zm],
          [b.z1 - 0.2, zm],
        ])
          for (let k = 0; k < 6; k++) {
            const u = (k + 0.5) / 6;
            const z = za + (zb - za) * u;
            const y = top + (ridge - top) * u - 0.2;
            g.box(x - 0.06, y - 0.08, z - 0.5, x + 0.06, y + 0.08, z + 0.5);
          }
      }
    }
    // the furniture: the furniture kit's own where it has the piece (plan 110 quality pass: furn/native.ts), the
    // rest drawn here
    const glow: [number, number, number, number, number, number, number][] = [];
    const natives = this.nativeMod ? this.nativeFits(i, y0) : new Set<Inside["fits"][number]>();
    for (const f of i.fits) {
      if (natives.has(f)) continue;
      const { x, z, w, d, h } = f;
      switch (f.kind) {
        case "counter":
          g.color(b.kind === "bar" ? 0x3e2718 : 0xd8d2c4).box(x, y0, z, x + w, y0 + h - 0.08, z + d);
          g.color(b.kind === "bar" ? 0x7a5236 : 0xb9b2a3).box(
            x - 0.08,
            y0 + h - 0.08,
            z - 0.12,
            x + w + 0.08,
            y0 + h,
            z + d + 0.08,
          );
          break;
        case "stool":
          g.color(0x2b2a26).box(x + 0.25, y0, z + 0.25, x + 0.35, y0 + h - 0.08, z + 0.35);
          g.color(0xb5562f).box(x, y0 + h - 0.1, z, x + w, y0 + h, z + d);
          break;
        case "table": {
          // (a table the kit has none of its size for: four turned legs, an apron, a top a little over them)
          const top = 0.045;
          g.color(0x6b4a30).box(x, y0 + h - top, z, x + w, y0 + h, z + d);
          g.color(0x5a3e28).box(x + 0.06, y0 + h - 0.14, z + 0.06, x + w - 0.06, y0 + h - top, z + d - 0.06);
          for (const [lx, lz] of [
            [x + 0.08, z + 0.08],
            [x + w - 0.14, z + 0.08],
            [x + 0.08, z + d - 0.14],
            [x + w - 0.14, z + d - 0.14],
          ])
            g.color(0x5a3e28).box(lx, y0, lz, lx + 0.06, y0 + h - 0.14, lz + 0.06);
          break;
        }
        case "chair":
          g.color(0x5b3a26).box(x, y0 + 0.42, z, x + w, y0 + 0.5, z + d);
          g.color(0x5b3a26).box(x, y0, z, x + 0.06, y0 + 0.42, z + 0.06);
          g.color(0x5b3a26).box(x + w - 0.06, y0, z + d - 0.06, x + w, y0 + h, z + d);
          break;
        case "booth":
          g.color(0x8a3b2e).box(x, y0, z, x + w, y0 + 0.5, z + 0.7);
          g.color(0x8a3b2e).box(x, y0, z, x + w, y0 + h, z + 0.25);
          g.color(0x8a3b2e).box(x, y0, z + d - 0.7, x + w, y0 + 0.5, z + d);
          g.color(0xd8d2c4).box(x + 0.4, y0 + 0.75, z + 1.0, x + w - 0.4, y0 + 0.8, z + d - 1.0);
          g.color(0x9aa1a6).box(x + w / 2 - 0.05, y0, z + d / 2 - 0.05, x + w / 2 + 0.05, y0 + 0.75, z + d / 2 + 0.05);
          break;
        case "shelf":
          g.color(b.kind === "bar" ? 0x3e2718 : 0x9aa0a6).box(x, y0, z, x + w, y0 + h, z + d);
          // what's on it: bottles, tins, boxes, a row a shelf
          for (let k = 0.5; k < h - 0.2; k += 0.55)
            for (let u = x + 0.1; u < x + w - 0.2; u += 0.3) {
              const r = Math.sin(u * 12.9 + k * 78.2) * 43758.5453;
              const c = [0x2f4a3b, 0x6b2430, 0xc39a4a, 0x3d4a5c, 0xe8e6df, 0xb5562f][
                Math.floor((r - Math.floor(r)) * 6)
              ];
              const front = f.z + f.d > b.z1 - 1.5 ? z - 0.02 : z + d + 0.02;
              g.color(c).box(
                u,
                y0 + k,
                Math.min(front, front - 0.2),
                u + 0.2,
                y0 + k + 0.35,
                Math.max(front, front - 0.2),
              );
            }
          break;
        case "fridge":
          g.color(0xd6d2c8).box(x, y0, z, x + w, y0 + h, z + d);
          glow.push([x - 0.02, y0 + 0.2, z + 0.2, x, y0 + h - 0.2, z + d - 0.2, 0xdfeeff]);
          break;
        case "jukebox":
          g.color(0x5a1e1e).box(x, y0, z, x + w, y0 + h, z + d);
          glow.push([x + 0.15, y0 + 0.8, z + d, x + w - 0.15, y0 + h - 0.15, z + d + 0.02, 0xffb35c]);
          break;
        case "till":
          g.color(0x9a948a).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x2b2a26).box(x + 0.4, y0 + h, z + 0.3, x + 1.0, y0 + h + 0.3, z + 0.8);
          break;
        case "desk":
          g.color(0x5a4636).box(x, y0, z, x + w, y0 + h, z + d);
          break;
        case "locker":
          // two doors, a gap between, louvres up top, a handle each
          g.color(0x4f5a52).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x2b2f2c).box(x + w / 2 - 0.015, y0 + 0.05, z + d, x + w / 2 + 0.015, y0 + h - 0.05, z + d + 0.01);
          for (let k = 0; k < 3; k++)
            for (const u of [x + 0.1, x + w / 2 + 0.1])
              g.color(0x3a423d).box(
                u,
                y0 + h - 0.35 + k * 0.07,
                z + d,
                u + w / 2 - 0.2,
                y0 + h - 0.32 + k * 0.07,
                z + d + 0.01,
              );
          for (const u of [x + w / 2 - 0.09, x + w / 2 + 0.06])
            g.color(0xa7a9ad).box(u, y0 + 0.95, z + d, u + 0.03, y0 + 1.1, z + d + 0.03);
          break;
        case "screens":
          glow.push([x, y0 + 0.85, z, x + 0.06, y0 + h, z + d, 0x9fd2c0]);
          break;
        // the barn's: hay stacked in bales, the stalls' boards, the workbench and its tools
        case "hay":
          for (let k = 0; k < h - 0.05; k += 0.5)
            for (let u = x; u < x + w - 0.05; u += 1.25)
              g.color(k % 1 < 0.25 ? 0xc9a95a : 0xbf9e50).box(
                u + 0.03,
                y0 + k,
                z + 0.03,
                Math.min(x + w, u + 1.2),
                y0 + Math.min(h, k + 0.48),
                z + d - 0.03,
              );
          break;
        case "stall":
          for (let k = 0; k < 4; k++)
            g.color(0x7a5a3e).box(x, y0 + 0.15 + k * 0.3, z, x + w, y0 + 0.4 + k * 0.3, z + d);
          g.color(0x5a4636).box(x, y0, z, x + w, y0 + h, z + 0.12);
          break;
        // the farmhouse's
        case "stove":
          g.color(0x2b2a26).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x3a3a38).box(x - 0.02, y0 + h, z + 0.05, x + w - 0.05, y0 + h + 0.03, z + d - 0.05);
          for (const [u, v] of [
            [0.25, 0.25],
            [0.25, 0.65],
            [0.55, 0.25],
            [0.55, 0.65],
          ])
            g.color(0x111111).box(x + u - 0.1, y0 + h + 0.03, z + v - 0.1, x + u + 0.1, y0 + h + 0.05, z + v + 0.1);
          g.color(0x8a8f94).box(x - 0.03, y0 + 0.2, z + 0.1, x, y0 + h - 0.15, z + d - 0.1); // the oven's door
          g.color(0x4a4a46).box(x + 0.25, y0 + h, z + d - 0.25, x + 0.35, y0 + h + 1.6, z + d - 0.15); // its pipe
          break;
        case "sofa":
          g.color(0x6b4a3a).box(x, y0 + 0.15, z, x + w, y0 + 0.45, z + d);
          g.color(0x6b4a3a).box(x, y0 + 0.45, z, x + 0.25, y0 + h, z + d);
          g.color(0x5a3c2e).box(x, y0 + 0.45, z, x + w, y0 + 0.65, z + 0.2);
          g.color(0x5a3c2e).box(x, y0 + 0.45, z + d - 0.2, x + w, y0 + 0.65, z + d);
          for (let k = 0; k < 3; k++)
            g.color(0x7d5844).box(
              x + 0.3,
              y0 + 0.45,
              z + 0.25 + k * ((d - 0.5) / 3),
              x + w - 0.05,
              y0 + 0.55,
              z + 0.2 + (k + 1) * ((d - 0.5) / 3),
            );
          g.color(0x2a2420).box(x + 0.05, y0, z + 0.05, x + w - 0.05, y0 + 0.15, z + d - 0.05);
          g.color(0xb9a77a).box(x + 0.3, y0 + 0.55, z + 0.4, x + 0.55, y0 + 0.85, z + 0.9); // a cushion
          break;
        case "armchair":
          g.color(0x2f4a3b).box(x, y0 + 0.15, z, x + w, y0 + 0.45, z + d);
          g.color(0x2f4a3b).box(x, y0 + 0.45, z + d - 0.25, x + w, y0 + h, z + d);
          g.color(0x27402f).box(x, y0 + 0.45, z, x + 0.2, y0 + 0.65, z + d);
          g.color(0x27402f).box(x + w - 0.2, y0 + 0.45, z, x + w, y0 + 0.65, z + d);
          g.color(0x2a2420).box(x + 0.05, y0, z + 0.05, x + w - 0.05, y0 + 0.15, z + d - 0.05);
          break;
        case "coffee":
          g.color(0x6a4a34).box(x, y0 + h - 0.06, z, x + w, y0 + h, z + d);
          for (const [u, v] of [
            [0.08, 0.08],
            [w - 0.14, 0.08],
            [0.08, d - 0.14],
            [w - 0.14, d - 0.14],
          ])
            g.color(0x4a3426).box(x + u, y0, z + v, x + u + 0.06, y0 + h - 0.06, z + v + 0.06);
          g.color(0xe8e4dc).box(x + 0.3, y0 + h, z + 0.4, x + 0.6, y0 + h + 0.1, z + 0.7); // a mug
          break;
        case "rug":
          g.color(0x8a3b2e).box(x, y0 + 0.03, z, x + w, y0 + 0.05, z + d);
          g.color(0xc9a95a).box(x + 0.25, y0 + 0.05, z + 0.25, x + w - 0.25, y0 + 0.055, z + d - 0.25);
          g.color(0x8a3b2e).box(x + 0.45, y0 + 0.055, z + 0.45, x + w - 0.45, y0 + 0.06, z + d - 0.45);
          break;
        case "fireplace":
          g.color(0x8a6a5a).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x7a5a4a).box(x + 0.6, y0 + h, z + 0.15, x + w - 0.6, y0 + 3.0, z + d);
          g.color(0x5a4636).box(x - 0.15, y0 + h - 0.05, z - 0.1, x + w + 0.15, y0 + h + 0.08, z + d); // the mantel
          g.color(0x1a1412).box(x + 0.5, y0 + 0.1, z - 0.02, x + w - 0.5, y0 + 0.95, z + 0.1);
          glow.push([x + 0.65, y0 + 0.12, z - 0.03, x + w - 0.65, y0 + 0.4, z - 0.01, 0xff7a2a]); // the embers
          g.color(0x3a2a20).box(x + 0.7, y0 + 0.12, z + 0.05, x + w - 0.7, y0 + 0.25, z + 0.3); // the logs
          g.color(0xc9b28a).box(x + 0.4, y0 + h + 0.08, z + 0.2, x + 0.6, y0 + h + 0.4, z + 0.4); // a candle
          break;
        case "bookshelf":
          g.color(0x5a3e2c).box(x, y0, z, x + w, y0 + h, z + d);
          for (let k = 0.15; k < h - 0.2; k += 0.45)
            for (let u = x + 0.08; u < x + w - 0.12; u += 0.11) {
              const r = Math.sin(u * 91.7 + k * 13.3) * 43758.5453;
              const q = r - Math.floor(r);
              if (q < 0.1) continue;
              const c = [0x6b2430, 0x2f4a3b, 0x3d4a5c, 0xc39a4a, 0xe8e4dc, 0x5a3e2c][Math.floor(q * 6)];
              g.color(c).box(u, y0 + k, z + d, u + 0.09, y0 + k + 0.28 + q * 0.08, z + d + 0.02);
            }
          break;
        case "bed":
          g.color(0x5a3e2c).box(x, y0, z, x + w, y0 + 0.35, z + d);
          g.color(0xe8e4dc).box(x + 0.05, y0 + 0.35, z + 0.05, x + w - 0.05, y0 + 0.5, z + d - 0.05);
          g.color(0x6b8aa8).box(x + 0.02, y0 + 0.5, z + 0.8, x + w - 0.02, y0 + 0.58, z + d - 0.02); // the quilt
          for (const u of [0.25, w / 2 + 0.05])
            g.color(0xf4f1ea).box(x + u, y0 + 0.5, z + 0.15, x + u + w / 2 - 0.35, y0 + 0.65, z + 0.65);
          g.color(0x4a3426).box(x, y0, z - 0.1, x + w, y0 + 1.1, z + 0.05); // the headboard
          break;
        case "nightstand":
          g.color(0x5a3e2c).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x3a2a20).box(x + 0.05, y0 + h * 0.5, z - 0.01, x + w - 0.05, y0 + h * 0.52, z);
          g.color(0xe8d8b0).box(x + 0.15, y0 + h, z + 0.15, x + 0.35, y0 + h + 0.35, z + 0.35); // a lamp, unlit
          break;
        case "wardrobe":
          g.color(0x5a3e2c).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x3a2a20).box(x + w / 2 - 0.01, y0 + 0.1, z - 0.01, x + w / 2 + 0.01, y0 + h - 0.1, z);
          for (const u of [w / 2 - 0.12, w / 2 + 0.08])
            g.color(0xc9a24a).box(x + u, y0 + 1.0, z - 0.03, x + u + 0.04, y0 + 1.2, z);
          break;
        // (plan 110: the city's insides — grounds.ts fitsOf)
        case "pew": {
          const along = w >= d;
          g.color(0x5a3b26).box(x, y0 + 0.42, z, x + w, y0 + 0.48, z + d);
          if (along) g.color(0x4e3220).box(x, y0 + 0.48, z + d - 0.08, x + w, y0 + h, z + d);
          else g.color(0x4e3220).box(x + w - 0.08, y0 + 0.48, z, x + w, y0 + h, z + d);
          for (const u of along ? [x, x + w - 0.06] : [z, z + d - 0.06])
            if (along) g.color(0x4e3220).box(u, y0, z, u + 0.06, y0 + 0.9, z + d);
            else g.color(0x4e3220).box(x, y0, u, x + w, y0 + 0.9, u + 0.06);
          break;
        }
        case "altar":
          g.color(0xe8e2d2).box(x, y0, z, x + w, y0 + h, z + d);
          g.color(0x7a2a2a).box(x + 0.2, y0 + h - 0.6, z - 0.01, x + w - 0.2, y0 + h, z + d + 0.01);
          g.color(0xd9a948).box(
            x + w / 2 - 0.04,
            y0 + h,
            z + d / 2 - 0.04,
            x + w / 2 + 0.04,
            y0 + h + 0.5,
            z + d / 2 + 0.04,
          );
          g.color(0xd9a948).box(
            x + w / 2 - 0.18,
            y0 + h + 0.32,
            z + d / 2 - 0.03,
            x + w / 2 + 0.18,
            y0 + h + 0.38,
            z + d / 2 + 0.03,
          );
          break;
        case "lectern":
          g.color(0x5a3b26).box(
            x + w / 2 - 0.12,
            y0,
            z + d / 2 - 0.12,
            x + w / 2 + 0.12,
            y0 + h - 0.15,
            z + d / 2 + 0.12,
          );
          g.color(0x6b4a30).box(x, y0 + h - 0.15, z, x + w, y0 + h, z + d);
          break;
        case "boat": {
          // a rowing boat on its slip: its hull narrowing to the bow, its thwarts, two oars
          const along = d >= w;
          const L = along ? d : w;
          for (let k = 0; k < 6; k++) {
            const t0 = k / 6;
            const narrow = 1 - Math.max(0, (k - 3) / 3) * 0.7;
            const hw = (along ? w : d) * 0.5 * narrow;
            const c0 = (along ? z : x) + L * t0;
            const c1 = c0 + L / 6;
            const mid = along ? x + w / 2 : z + d / 2;
            if (along) g.color(k % 2 ? 0x2f5d8a : 0x2a5480).box(mid - hw, y0 + 0.1, c0, mid + hw, y0 + h * 0.75, c1);
            else g.color(k % 2 ? 0x2f5d8a : 0x2a5480).box(c0, y0 + 0.1, mid - hw, c1, y0 + h * 0.75, mid + hw);
          }
          g.color(0xe8e2d2).box(x + 0.05, y0 + h * 0.75, z + 0.05, x + w - 0.05, y0 + h * 0.8, z + d - 0.05);
          g.color(0x8a6a44).box(x + 0.1, y0 + h * 0.6, z + d * 0.3, x + w - 0.1, y0 + h * 0.66, z + d * 0.38);
          break;
        }
        case "engine": {
          // a fire engine: its cab, its body, its ladder on top, its wheels
          const along = d >= w;
          g.color(0xa8221c).box(x, y0 + 0.45, z, x + w, y0 + h - 0.5, z + d);
          if (along) g.color(0x1d2226).box(x + 0.1, y0 + 1.6, z - 0.01, x + w - 0.1, y0 + 2.3, z + 0.01);
          g.color(0xcfd2d4).box(x + 0.3, y0 + h - 0.5, z + 0.8, x + w - 0.3, y0 + h - 0.35, z + d - 0.4);
          for (let u = z + 1.2; u < z + d - 0.4; u += 0.45)
            g.color(0xcfd2d4).box(x + 0.35, y0 + h - 0.35, u, x + w - 0.35, y0 + h - 0.3, u + 0.06);
          for (const zz of [z + 1.2, z + d - 1.8])
            for (const xx of [x - 0.02, x + w - 0.28])
              g.color(0x111111).box(xx, y0, zz, xx + 0.3, y0 + 0.95, zz + 0.95);
          glow.push([x + 0.2, y0 + h - 0.5, z + 0.3, x + 0.6, y0 + h - 0.35, z + 0.5, 0xff3030]);
          glow.push([x + w - 0.6, y0 + h - 0.5, z + 0.3, x + w - 0.2, y0 + h - 0.35, z + 0.5, 0x3060ff]);
          break;
        }
        case "cell":
          // a holding cell: bars on its two open sides, a bunk
          for (let u = x; u <= x + w; u += 0.15)
            g.color(0x3a3e42).box(u - 0.02, y0, z - 0.02, u + 0.02, y0 + h, z + 0.02);
          for (let u = z; u <= z + d; u += 0.15)
            g.color(0x3a3e42).box(x - 0.02, y0, u - 0.02, x + 0.02, y0 + h, u + 0.02);
          g.color(0x3a3e42).box(x, y0 + h - 0.06, z, x + w, y0 + h, z + d);
          g.color(0x8a8f94).box(x + w - 0.9, y0 + 0.4, z + 0.4, x + w - 0.1, y0 + 0.5, z + d - 0.4);
          break;
        case "exam":
          g.color(0xcfd2d4).box(x + 0.05, y0, z + 0.05, x + w - 0.05, y0 + h - 0.15, z + d - 0.05);
          g.color(0x9fc4c8).box(x, y0 + h - 0.15, z, x + w, y0 + h, z + d);
          g.color(0xf1eee6).box(x + 0.05, y0 + h, z + 0.05, x + w - 0.05, y0 + h + 0.02, z + d - 0.05);
          g.color(0xf1eee6).box(x + 0.1, y0 + h, z + d - 0.45, x + w - 0.1, y0 + h + 0.1, z + d - 0.08);
          break;
        case "plant":
          g.color(0x8a5a36).box(x + 0.12, y0, z + 0.12, x + w - 0.12, y0 + 0.4, z + d - 0.12);
          g.color(0x3d6b3a).box(x, y0 + 0.4, z, x + w, y0 + h * 0.75, z + d);
          g.color(0x4f8048).box(x + 0.1, y0 + h * 0.75, z + 0.1, x + w - 0.1, y0 + h, z + d - 0.1);
          break;
        case "board":
          g.color(0x5a3b26).box(x - 0.04, y0 + 0.86, z - 0.02, x + w + 0.04, y0 + h + 0.04, z + d);
          g.color(0x23392e).box(x, y0 + 0.9, z - 0.03, x + w, y0 + h, z + d);
          g.color(0x5a3b26).box(x, y0 + 0.86, z - 0.12, x + w, y0 + 0.9, z + d);
          break;
        case "rack": {
          // shelving: uprights, three or four boards, what's on them
          const along = w >= d;
          const n = Math.max(2, Math.round((along ? w : d) / 2));
          for (let k = 0; k <= n; k++) {
            const u = (along ? x : z) + ((along ? w : d) * k) / n;
            if (along) g.color(0x2f5d8a).box(u - 0.04, y0, z, u + 0.04, y0 + h, z + d);
            else g.color(0x2f5d8a).box(x, y0, u - 0.04, x + w, y0 + h, u + 0.04);
          }
          for (let yy = 0.15; yy < h; yy += h / 4) {
            g.color(0xd88a2a).box(x, y0 + yy, z, x + w, y0 + yy + 0.05, z + d);
            for (let k = 0; k < n; k++) {
              const u0 = (along ? x : z) + ((along ? w : d) * (k + 0.15)) / n;
              const u1 = (along ? x : z) + ((along ? w : d) * (k + 0.8)) / n;
              const c = [0xb8a888, 0x8a7a5c, 0x6a7a8a][(k + Math.round(yy * 3)) % 3];
              if (along) g.color(c).box(u0, y0 + yy + 0.05, z + 0.1, u1, y0 + yy + h / 4 - 0.15, z + d - 0.1);
              else g.color(c).box(x + 0.1, y0 + yy + 0.05, u0, x + w - 0.1, y0 + yy + h / 4 - 0.15, u1);
            }
          }
          break;
        }
        case "bench":
          g.color(0x5a4636).box(x, y0 + h - 0.1, z, x + w, y0 + h, z + d);
          for (const u of [x + 0.1, x + w - 0.2])
            g.color(0x4a3a2c).box(u, y0, z + 0.1, u + 0.1, y0 + h - 0.1, z + d - 0.1);
          g.color(0x8a8f94).box(x + 0.4, y0 + h, z + 0.2, x + 0.9, y0 + h + 0.2, z + 0.6);
          g.color(0x2f5d8a).box(x + 1.6, y0 + h, z + 0.25, x + 2.3, y0 + h + 0.25, z + 0.7);
          g.color(0x6a4a34).box(x, y0 + 1.6, z, x + w, y0 + 2.3, z + 0.06); // the pegboard
          break;
      }
    }
    this.add(g.build(), this.lambert());
    if (glow.length) {
      const gg = new G();
      for (const [ax, ay, az, bx, by, bz, c] of glow) gg.color(c).box(ax, ay, az, bx, by, bz);
      const m = this.glows(
        this.keep(litMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 })),
        0.8,
        "windows",
      );
      m.emissiveMap = null;
      this.add(gg.build(), m, "none");
    }
    // its light, for the night (the skate hall's: strip lights down its length, high under the trusses)
    if (hall) {
      const gl = new G();
      for (let x = b.x0 + 7; x < b.x1 - 4; x += 12)
        for (const z of [b.z0 + 7, b.z1 - 7]) {
          gl.color(0xf4f1e6).box(x - 1.2, y0 + H - 0.9, z - 0.1, x + 1.2, y0 + H - 0.8, z + 0.1);
          this.lights.push({ p: new Vector3(x, y0 + H - 1.2, z), kind: "porch", color: 0xf2efe4, r: 14 });
        }
      const m = this.glows(
        this.keep(litMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0 })),
        1.2,
        "windows",
      );
      this.add(gl.build(), m, "none");
      return;
    }
    this.lights.push({
      p: new Vector3((b.x0 + b.x1) / 2, y0 + 2.4, (b.z0 + b.z1) / 2),
      kind: "porch",
      color: 0xffd29a,
      r: 6,
    });
  }
  /** What settled round a building: drifts banked against its walls (but its front where it
   *  meets a pavement, a porch or the water, and its doors), its windows' sills. */
  private settle(b: Building) {
    this.flushWindows();
    const g = this.trim;
    this.trim = new G();
    if (!["hq", "block", "silo", "shelter", "gas"].includes(b.kind)) {
      const r = groundsRng(Math.round(b.x0 * 17 + b.z0 * 5 + 11));
      const keepFront = b.kind === "church" || b.kind === "barn";
      const sides: [number, number, number, number, number, number, string][] = [
        [b.x0, b.z0, b.x1, b.z0, 0, -1, "n"],
        [b.x0, b.z1, b.x1, b.z1, 0, 1, "s"],
        [b.x0, b.z0, b.x0, b.z1, -1, 0, "w"],
        [b.x1, b.z0, b.x1, b.z1, 1, 0, "e"],
      ];
      const small = b.x1 - b.x0 < 8 || b.z1 - b.z0 < 8;
      for (const [ax, az, bx, bz, nx, nz, side] of sides) {
        if (side === b.face && !keepFront) continue;
        // (the door, in the middle of its face)
        const mx = (ax + bx) / 2;
        const mz = (az + bz) / 2;
        const gap = Math.min(5.5, Math.hypot(bx - ax, bz - az) * 0.3);
        driftAlong(g, [ax, az], [bx, bz], [nx, nz], groundAt, r, {
          h: small ? 0.4 : 0.55 + r() * 0.25,
          w: small ? 1.0 : 1.5,
          skip: side === b.face ? (x, z) => Math.hypot(x - mx, z - mz) < gap : undefined,
        });
      }
    }
    if (!g.empty) this.add(g.build(), this.lambert());
  }
  private buildingBody(b: Building) {
    // (plan 110: what's left of the builders — the HQ's and the blocks', the skate hall's; the rest the kit's)
    if (b.kind === "warehouse") return this.warehouse(b);
    return this.block(b);
  }
  private block(b: Building) {
    const y0 = terrainAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    const top = y0 + b.floors * STOREY;
    const skin = new G();
    const S = 0.12;
    // (a block whose ground floor is the stored floor's: that floor draws its
    // glass; the skin starts a storey up, a slab's edge between)
    const own = !!(b.stored && this.o.stream);
    const base = own ? y0 + STOREY : y0;
    const v0 = (base - y0) / (STOREY * 4);
    const v1 = (top - y0) / (STOREY * 4);
    const face = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
      const len = Math.hypot(bx - ax, bz - az);
      skin.quad(
        [ax + nx * S, base, az + nz * S],
        [bx + nx * S, base, bz + nz * S],
        [bx + nx * S, top, bz + nz * S],
        [ax + nx * S, top, az + nz * S],
        [nx, 0, nz],
        [
          [0, v0],
          [len / (BAY * 4), v0],
          [len / (BAY * 4), v1],
          [0, v1],
        ],
      );
    };
    face(b.x0, b.z0, b.x1, b.z0, 0, -1);
    face(b.x1, b.z1, b.x0, b.z1, 0, 1);
    face(b.x0, b.z1, b.x0, b.z0, -1, 0);
    face(b.x1, b.z0, b.x1, b.z1, 1, 0);
    const skinMesh = this.add(skin.build(), this.curtainMat());
    const above: Object3D[] = [skinMesh];
    // parapet, roof under snow, rooftop plant
    const cap = new G().color(0xe9ebec);
    if (own) cap.color(0xd8d4cb).box(b.x0 - S, y0 + 3.2, b.z0 - S, b.x1 + S, base, b.z1 + S);
    cap.color(0xe9ebec);
    cap.box(b.x0 - 0.3, top, b.z0 - 0.3, b.x1 + 0.3, top + 0.7, b.z0 + 0.2);
    cap.box(b.x0 - 0.3, top, b.z1 - 0.2, b.x1 + 0.3, top + 0.7, b.z1 + 0.3);
    cap.box(b.x0 - 0.3, top, b.z0 - 0.3, b.x0 + 0.2, top + 0.7, b.z1 + 0.3);
    cap.box(b.x1 - 0.2, top, b.z0 - 0.3, b.x1 + 0.3, top + 0.7, b.z1 + 0.3);
    // (the roofing under it: the snow's the weather's)
    cap.color(0x6f7378).box(b.x0, top - 0.14, b.z0, b.x1, top - 0.04, b.z1);
    snowBox(cap.color(0xf6f8fa), b.x0, top - 0.1, b.z0, b.x1, top + 0.35, b.z1, "roof");
    const r = groundsRng(b.x0 * 7 + b.z0);
    for (let i = 0; i < 5; i++) {
      const x = b.x0 + 3 + r() * (b.x1 - b.x0 - 8);
      const z = b.z0 + 3 + r() * (b.z1 - b.z0 - 8);
      const w = 2 + r() * 3;
      const d = 1.5 + r() * 2;
      const h = 0.9 + r() * 0.8;
      cap.color(0x8e9399).box(x, top, z, x + w, top + h, z + d);
      snowBox(cap.color(0xf6f8fa), x - 0.05, top + h, z - 0.05, x + w + 0.05, top + h + 0.2, z + d + 0.05);
    }
    above.push(this.add(cap.build(), this.lambert()));
    if (own) this.cuts.set(b.key, { b, parts: above, under: top - 0.3 });
    // drifts at the foot of the walls (open at the doors)
    const dg = new G();
    const rd = groundsRng(b.z1 * 13 + 5);
    const skip = (x: number, z: number) => this.isDoor(b, x, z);
    for (const [ax, az, bx, bz, nx, nz] of [
      [b.x0, b.z0, b.x1, b.z0, 0, -1],
      [b.x0, b.z1, b.x1, b.z1, 0, 1],
      [b.x0, b.z0, b.x0, b.z1, -1, 0],
      [b.x1, b.z0, b.x1, b.z1, 1, 0],
    ])
      driftAlong(dg, [ax, az], [bx, bz], [nx, nz], () => y0, rd, { h: 0.7, w: 2.0, skip });
    this.add(dg.build(), this.lambert());
    // the doors: a lit glass vestibule (you walk in)
    if (b.enter && !own)
      for (const d of this.doorsOf(b)) this.vestibule(d.x, d.z, d.nx, d.nz, y0, b.kind === "hq" && d.nx < 0);
  }
  private doorsOf(b: Building): { x: number; z: number; nx: number; nz: number }[] {
    if (b.key === "hq")
      return [
        { x: 0, z: 18, nx: -1, nz: 0 },
        { x: b.x1, z: 18, nx: 1, nz: 0 },
      ];
    if (b.key === "east") return [{ x: b.x0, z: 18, nx: -1, nz: 0 }];
    if (b.key === "south") return [{ x: 24, z: b.z0, nx: 0, nz: -1 }];
    return [];
  }
  private isDoor(b: Building, x: number, z: number): boolean {
    return this.doorsOf(b).some((d) => Math.hypot(d.x - x, d.z - z) < 6.5);
  }
  private vestibule(x: number, z: number, nx: number, nz: number, y0: number, canopy: boolean) {
    const g = new G();
    const tx = -nz;
    const tz = nx;
    const W = 4;
    const D = 1.4;
    const H = 3;
    const P = (a: number, d: number, y: number): V => [x + tx * a + nx * d, y0 + y, z + tz * a + nz * d];
    // the frame
    g.color(0x2a3036);
    for (const a of [-W / 2, -W / 6, W / 6, W / 2]) {
      const [px, , pz] = P(a, D, 0);
      g.box(px - 0.08, y0, pz - 0.08, px + 0.08, y0 + H, pz + 0.08);
    }
    const [ax, , az] = P(-W / 2 - 0.1, 0, 0);
    const [bx, , bz] = P(W / 2 + 0.1, D + 0.1, 0);
    g.color(0xd8d4cb).box(Math.min(ax, bx), y0 + H, Math.min(az, bz), Math.max(ax, bx), y0 + H + 0.3, Math.max(az, bz));
    snowBox(
      g.color(0xf6f8fa),
      Math.min(ax, bx),
      y0 + H + 0.3,
      Math.min(az, bz),
      Math.max(ax, bx),
      y0 + H + 0.45,
      Math.max(az, bz),
    );
    // the mat
    g.color(0x50545a);
    g.quad(P(-W / 2, D + 1.5, 0.04), P(W / 2, D + 1.5, 0.04), P(W / 2, 0, 0.04), P(-W / 2, 0, 0.04), [0, 1, 0]);
    if (canopy) {
      g.color(0xd8d4cb);
      const [cx0, , cz0] = P(-6, 0, 0);
      const [cx1, , cz1] = P(6, 4.4, 0);
      g.box(Math.min(cx0, cx1), y0 + 3.4, Math.min(cz0, cz1), Math.max(cx0, cx1), y0 + 3.8, Math.max(cz0, cz1));
      g.color(0xffffff).box(
        Math.min(cx0, cx1),
        y0 + 3.8,
        Math.min(cz0, cz1),
        Math.max(cx0, cx1),
        y0 + 4.0,
        Math.max(cz0, cz1),
      );
      g.color(0x8e9399);
      for (const a of [-5.5, 5.5]) {
        const [px, , pz] = P(a, 4.1, 0);
        g.box(px - 0.18, y0, pz - 0.18, px + 0.18, y0 + 3.4, pz + 0.18);
      }
    }
    this.add(g.build(), this.lambert());
    // its glass, lit from inside
    const glass = new G().color(0xffffff);
    glass.quad(P(-W / 2, D, 0), P(W / 2, D, 0), P(W / 2, D, H), P(-W / 2, D, H), [nx, 0, nz]);
    for (const s of [-1, 1])
      glass.quad(P((s * W) / 2, 0, 0), P((s * W) / 2, D, 0), P((s * W) / 2, D, H), P((s * W) / 2, 0, H), [
        tx * s,
        0,
        tz * s,
      ]);
    const gm = this.keep(
      litMaterial({
        color: 0x6f8798,
        emissive: 0xffe2b0,
        emissiveIntensity: 0,
        transparent: true,
        opacity: 0.8,
        side: DoubleSide,
      }),
    );
    this.add(glass.build(), this.glows(gm, 0.75, "windows"), "none");
    // its light on the ground in front
    const [lx, , lz] = P(0, D + 0.3, 0);
    this.lights.push({ p: new Vector3(lx, y0 + 2.9, lz), kind: "porch", color: 0xffd7a0, r: 5 });
    this.pool(lx + nx * 1.5, lz + nz * 1.5, 5, 0xffd9a8);
    if (canopy) {
      const lt = this.keep(tex(lettersCanvas(this.T, "YUTOPIA"), false));
      const lm = this.keep(new MeshBasicMaterial({ map: lt, transparent: true, toneMapped: false }));
      const plane = new Mesh(this.keep(new BoxGeometry(9, 1.4, 0.02)), lm);
      const [px, , pz] = P(0, 4.42, 0);
      plane.position.set(px, y0 + 3.62, pz);
      plane.rotation.y = Math.atan2(nx, nz);
      this.root.add(plane);
    }
  }
  /** A glass bridge across the courtyard at the studio's level: the headquarters' east wall
   *  to the east block's west one (it stopped in mid-air when the block moved east). */
  private courtyardBridge() {
    const east = BUILDINGS.find((b) => b.key === "east");
    const hq = BUILDINGS.find((b) => b.key === "hq");
    if (!east || !hq) return;
    const a = Math.max(hq.x1, this.o.hqEast ?? hq.x1) + 0.1;
    const b = east.x0 - 0.1;
    if (b - a < 1 || !this.near((a + b) / 2, 18, 30)) return;
    const y = 14;
    const g = new G();
    g.color(0xe3e6ea).box(a, y + 2.9, 16.4, b, y + 3.15, 19.6);
    snowBox(g.color(0xf6f8fa), a, y + 3.15, 16.4, b, y + 3.35, 19.6, "roof");
    g.color(0xd3d6da).box(a, y - 0.35, 16.4, b, y, 19.6);
    // mullions every 2 tiles along both sides
    for (let x = a + 2; x < b - 0.5; x += 2) {
      g.color(0x9aa3ad).box(x - 0.06, y, 16.38, x + 0.06, y + 2.9, 16.5);
      g.color(0x9aa3ad).box(x - 0.06, y, 19.5, x + 0.06, y + 2.9, 19.62);
    }
    this.add(g.build(), this.lambert());
    const gl = new G().color(0x7f95a6);
    gl.quad([a, y, 16.45], [b, y, 16.45], [b, y + 2.9, 16.45], [a, y + 2.9, 16.45], [0, 0, -1]);
    gl.quad([a, y, 19.55], [b, y, 19.55], [b, y + 2.9, 19.55], [a, y + 2.9, 19.55], [0, 0, 1]);
    const m = this.keep(
      litMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.6,
        side: DoubleSide,
        emissive: 0xffe6c0,
        emissiveIntensity: 0,
      }),
    );
    this.add(gl.build(), this.glows(m, 0.4, "windows"), "none");
  }
  /** A box with a pitched roof (ridge along x when `alongX`), snow on it. */
  /** A pitched roof over (x0, z0)–(x1, z1) at y, its ridge `rise` up (along x when `alongX`):
   *  boards with an edge to them (a soffit under the overhang, a fascia along the eaves, rake
   *  boards up the gables), the snow settled on it with a lip over the eaves and icicles, the
   *  gables in the walls' colour. */
  private pitched(
    g: G,
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    y: number,
    rise: number,
    alongX: boolean,
    roof: number,
    over = 0.4,
    gable = 0xd9d4c9,
  ) {
    const r = groundsRng(Math.round(x0 * 7 + z0 * 13 + 3));
    const xm = (x0 + x1) / 2;
    const zm = (z0 + z1) / 2;
    const trim = 0xe6e1d6;
    const soffit = new Color(roof).multiplyScalar(0.7).getHex();
    // (in the roof's frame: u along the ridge, v across it; back to x, z)
    const P = (u: number, yy: number, v: number): V => (alongX ? [u, yy, v] : [v, yy, u]);
    const [u0, u1] = alongX ? [x0 - over, x1 + over] : [z0 - over, z1 + over];
    const [v0, v1, vm] = alongX ? [z0, z1, zm] : [x0, x1, xm];
    // (the life look: the slopes in the library's slate, their own mesh — UVs along the eave and up the
    // slope in metres, the roof's colour its tone; plan 73 phase 7.3)
    const slates = !!lifeDress.on && lifeDress.material ? new G() : null;
    for (const [va, vw, s] of [
      [v0 - over, v0, -1],
      [v1 + over, v1, 1],
    ] as const) {
      const out: V = P(0, 0, s);
      g.color(roof);
      const sl = (slates ?? g).color(
        slates && lifeDress.tintOver ? lifeDress.tintOver("roof-slate", roof).getHex() : roof,
      );
      const top = Math.hypot(rise, Math.abs(vm - va));
      face(
        sl,
        P(u0, y, va),
        P(u1, y, va),
        P(u1, y + rise, vm),
        P(u0, y + rise, vm),
        [out[0] * 0.6, 1, out[2] * 0.6],
        [
          [u0, 0],
          [u1, 0],
          [u1, top],
          [u0, top],
        ],
      );
      // the soffit under the overhang, the fascia board along the eave
      g.color(soffit);
      face(g, P(u0, y - 0.15, va), P(u1, y - 0.15, va), P(u1, y - 0.15, vw), P(u0, y - 0.15, vw), [0, -1, 0]);
      g.color(trim);
      face(g, P(u0, y - 0.17, va), P(u1, y - 0.17, va), P(u1, y + 0.03, va), P(u0, y + 0.03, va), out);
      // rake boards up both gables
      for (const [u, k] of [
        [u0, -1],
        [u1, 1],
      ] as const)
        face(
          g,
          P(u, y - 0.17, va),
          P(u, y - 0.17 + rise, vm),
          P(u, y + 0.03 + rise, vm),
          P(u, y + 0.03, va),
          P(k, 0, 0),
        );
      // the snow on this side
      slopeSnow(
        g,
        P(u0 + 0.06, y + rise, vm),
        P(u1 - 0.06, y + rise, vm),
        P(u0 + 0.06, y, va),
        P(u1 - 0.06, y, va),
        0.24,
        r,
        0.55,
      );
    }
    g.color(gable);
    for (const u of alongX ? [x0, x1] : [z0, z1]) {
      const k = u === (alongX ? x0 : z0) ? -1 : 1;
      face(g, P(u, y, v0), P(u, y, v1), P(u, y + rise, vm), P(u, y + rise, vm), P(k, 0, 0));
    }
    if (slates) this.add(slates.build(), this.slateMat());
  }
  // (plan 73 phase 7.3) the town's roofs' slate, one material for all of them (their tones in their vertices)
  private slate: Material | null = null;
  private slateMat(): Material {
    if (!this.slate) {
      this.slate = lifeDress.material?.("roof-slate") ?? this.lambert(0x3a3f45);
      this.keep(this.slate);
    }
    return this.slate;
  }
  /** (plan 73 phase 8.2, the life look) A house's garden: a flower bed along each side in one of a few
   *  colours, a bush at each front corner, tufts along the back and about the yard (tp/life-trees.ts
   *  through the hooks; they lie down into the ground as the snow comes). */
  private housePlants(b: Building) {
    const lt = lifeDress.out ? lifeDress.trees : undefined;
    if (!lt) return;
    const r = groundsRng(b.x0 * 13 + b.z0 * 7 + 5);
    const FLOWERS = [0xe7c25a, 0xd9667a, 0xf2efe6, 0x9b6fc4, 0xe58c4a];
    const bed = FLOWERS[Math.floor(r() * FLOWERS.length)];
    const bed2 = FLOWERS[Math.floor(r() * FLOWERS.length)];
    const items: Parameters<typeof lt.plants>[0] = [];
    const put = (kind: "tuft" | "flower" | "bush", x: number, z: number, hex?: number, sc?: number) =>
      items.push({ kind, x, y: groundAt(x, z), z, hex, s: sc });
    const { x0, z0, x1, z1 } = b;
    const nx = b.face === "e" ? 1 : -1;
    const fx = b.face === "e" ? x1 : x0;
    const back = b.face === "e" ? x0 : x1;
    for (const [z, out] of [
      [z0, -1],
      [z1, 1],
    ] as const) {
      for (let x = x0 + 0.7; x < x1 - 0.7; x += 0.3)
        for (const row of [0, 1]) put("flower", x + row * 0.15, z + out * (0.35 + row * 0.25), row ? bed2 : bed);
      put("bush", fx + nx * 0.8, z + out * 0.8, undefined, 1 + r() * 0.3);
    }
    for (let z = z0; z < z1; z += 0.6) put("tuft", back - nx * (0.35 + r() * 0.3), z + r() * 0.3);
    for (let i = 0; i < 26; i++) {
      const a = r() * Math.PI * 2;
      const d = 1.6 + r() * 3.5;
      const x = (x0 + x1) / 2 + Math.cos(a) * ((x1 - x0) / 2 + d);
      const z = (z0 + z1) / 2 + Math.sin(a) * ((z1 - z0) / 2 + d);
      put("tuft", x, z, undefined, 0.8 + r() * 0.5);
    }
    if (!this.plantMat) {
      this.plantMat = this.keep(litMaterial({ vertexColors: true }));
      lt.plantMaterial(this.plantMat);
    }
    this.add(this.keep(lt.plants(items, r)), this.plantMat, "receive");
  }
  private plantMat: Material | null = null;
  /** (plan 73 phase 8) A way's painting with the library's `id` underfoot (its relief and roughness by
   *  where it is: tp/kit-mats.ts groundRelief) — once a material (they're shared). */
  private worn<M extends Material>(m: M, id: string): M {
    if (!lifeDress.out || m.userData.worn || !lifeDress.ground) return m;
    m.userData.worn = true;
    lifeDress.ground(m, id);
    return m;
  }
  /** (plan 73 phase 7.3) A wall's painting (siding, brick, corrugated metal) with the library's `id` relief
   *  and sheen over it, its UVs `k` metres a repeat — once a material (they're shared). */
  private relief<M extends Material>(m: M, id: string, k: number): M {
    if (!lifeDress.on || m.userData.relief || !lifeDress.relief) return m;
    m.userData.relief = true;
    lifeDress.relief(m, id, k);
    return m;
  }
  private litWindow(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    nx: number,
    nz: number,
    warm = true,
    on = 1,
    sill = true,
  ) {
    if (sill) {
      // a sill under it (the window's planes face along x or z), snow lying on the sill
      const a = w / 2 + 0.12;
      const [xa, xb] = nz ? [x - a, x + a] : [x + Math.min(0, nx * 0.18), x + Math.max(0, nx * 0.18)];
      const [za, zb] = nz ? [z + Math.min(0, nz * 0.18), z + Math.max(0, nz * 0.18)] : [z - a, z + a];
      this.trim.color(0xd6d0c4).box(xa, y - 0.12, za, xb, y, zb);
      const i = 0.04;
      snowBox(
        this.trim.color(SNOW),
        xa + (nz ? i : 0),
        y,
        za + (nz ? 0 : i),
        xb - (nz ? i : 0),
        y + 0.05 + 0.03 * Math.abs(Math.sin(x * 12.9 + z * 7.3)),
        zb - (nz ? 0 : i),
      );
    }
    // (a building's windows are one mesh a kind of light: hundreds of little meshes, drawn
    // the first time all at once, were a long frame on the way into the town)
    const g = this.windows(warm, on);
    const tx = -nz;
    const tz = nx;
    const o = 0.04;
    g.quad(
      [x - (tx * w) / 2 + nx * o, y, z - (tz * w) / 2 + nz * o],
      [x + (tx * w) / 2 + nx * o, y, z + (tz * w) / 2 + nz * o],
      [x + (tx * w) / 2 + nx * o, y + h, z + (tz * w) / 2 + nz * o],
      [x - (tx * w) / 2 + nx * o, y + h, z - (tz * w) / 2 + nz * o],
      [nx, 0, nz],
    );
  }
  private winBatch = new Map<string, G>();
  private windows(warm: boolean, on: number): G {
    const k = `${warm}|${on}`;
    let g = this.winBatch.get(k);
    if (!g) {
      g = new G().color(0xffffff);
      this.winBatch.set(k, g);
    }
    return g;
  }
  private winMats = new Map<string, MeshLambertMaterial>();
  private flushWindows() {
    for (const [k, g] of this.winBatch) {
      let m = this.winMats.get(k);
      if (!m) {
        const [warm, on] = k.split("|");
        m = this.keep(
          litMaterial({
            color: 0x2c3540,
            emissive: warm === "true" ? 0xffc87a : 0xbcd2ea,
            emissiveIntensity: 0,
          }),
        );
        this.glows(m, Number(on), "windows");
        this.winMats.set(k, m);
      }
      if (!g.empty) this.add(g.build(), m, "none");
    }
    this.winBatch.clear();
  }
  private signBoard(
    text: string,
    x: number,
    z: number,
    ry: number,
    w: number,
    h: number,
    up: number,
    bg = "#1d2226",
    fg = "#efe3c4",
    lit = false,
    posts = true,
  ) {
    const y0 = groundAt(x, z);
    const t = signFace(this.T, text, Math.round((512 * h) / w), bg, fg);
    const m = lit
      ? this.glows(
          this.keep(litMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0 })),
          0.6,
          "sign",
        )
      : this.keep(litMaterial({ map: t }));
    const board = new Mesh(this.keep(new BoxGeometry(w, h, 0.08)), [
      this.lambert(0x2a2e33, undefined, false),
      this.lambert(0x2a2e33, undefined, false),
      this.lambert(0x2a2e33, undefined, false), // (its top: the dusting's)
      this.lambert(0x2a2e33, undefined, false),
      m,
      this.lambert(0x2a2e33, undefined, false),
    ]);
    board.position.set(x, y0 + up + h / 2, z);
    board.rotation.y = ry;
    board.castShadow = true;
    this.root.add(board);
    if (!posts) return;
    const legs = new G().color(0x3a3e44);
    const tx = Math.cos(ry);
    const tz = -Math.sin(ry);
    for (const s of [-1, 1]) {
      const px = x + tx * s * (w / 2 - 0.2);
      const pz = z + tz * s * (w / 2 - 0.2);
      legs.box(px - 0.06, y0, pz - 0.06, px + 0.06, y0 + up + h, pz + 0.06);
    }
    this.add(legs.build(), this.lambert());
  }
  // ── the farm (docs/plan/31-the-day.md): the barn, the silo, the farmhouse ──
  // walls as quads round a box, with a gap (a doorway) on one face if asked
  private walls(
    g: G,
    b: { x0: number; z0: number; x1: number; z1: number },
    y0: number,
    H: number,
    gap?: { face: "w" | "e" | "n" | "s"; from: number; to: number; h: number },
  ) {
    const U = (a: number, y: number): [number, number] => [a / 3, y / 3];
    const side = (ax: number, az: number, bx: number, bz: number, ya: number, yb: number, n: V) => {
      const len = Math.hypot(bx - ax, bz - az);
      g.quad([ax, ya, az], [bx, ya, bz], [bx, yb, bz], [ax, yb, az], n, [
        U(0, ya - y0),
        U(len, ya - y0),
        U(len, yb - y0),
        U(0, yb - y0),
      ]);
    };
    const face = (f: "w" | "e" | "n" | "s", ax: number, az: number, bx: number, bz: number, n: V) => {
      if (!gap || gap.face !== f) return side(ax, az, bx, bz, y0, y0 + H, n);
      const alongZ = ax === bx;
      const a = alongZ ? az : ax;
      const c = alongZ ? bz : bx;
      const lo = Math.min(gap.from, gap.to);
      const hi = Math.max(gap.from, gap.to);
      const at = (u: number): [number, number] => (alongZ ? [ax, u] : [u, az]);
      const [p0, p1] = a < c ? [a, c] : [c, a];
      const seg = (u0: number, u1: number, ya: number, yb: number) => {
        const [x0, z0] = at(u0);
        const [x1, z1] = at(u1);
        if (a < c) side(x0, z0, x1, z1, ya, yb, n);
        else side(x1, z1, x0, z0, ya, yb, n);
      };
      seg(p0, lo, y0, y0 + H);
      seg(hi, p1, y0, y0 + H);
      seg(lo, hi, y0 + gap.h, y0 + H);
    };
    face("n", b.x0, b.z0, b.x1, b.z0, [0, 0, -1]);
    face("s", b.x1, b.z1, b.x0, b.z1, [0, 0, 1]);
    face("w", b.x0, b.z1, b.x0, b.z0, [-1, 0, 0]);
    face("e", b.x1, b.z0, b.x1, b.z1, [1, 0, 0]);
  }
  // ── the skate hall (docs/plan/103-the-skate.md F7c): a disused warehouse — corrugated walls on a block plinth,
  // a shallow gable, high windows down its long sides, a roller door's frame round its doorway, its sign ──
  private warehouse(b: Building) {
    const y0 = groundAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
    // (plan 104: as Blender built it — brick on a block plinth, the clerestory, the roof and its skylights, the
    // doorway's frame and drum, the sign; the lamp over the door as before)
    if (this.hallGlb("out")) {
      const d = insideOf(b)?.door;
      if (d) {
        const x = (d.from + d.to) / 2;
        this.lights.push({ p: new Vector3(x, y0 + 3.5, b.z1 + 0.6), kind: "porch", color: 0xffd29a, r: 5 });
        this.pool(x, b.z1 + 2, 4, 0xffd9a8);
      }
      return;
    }
    const metal = this.keep(tex(corrugatedCanvas(this.T)));
    const H = wallsHigh(b);
    const i = insideOf(b);
    const door = i?.door;
    const g = new G();
    this.walls(g, b, y0 + 1, H - 1, door ? { face: "s", from: door.from - 1, to: door.to + 1, h: 2.8 - 1 } : undefined);
    this.add(g.build(), this.relief(this.lambert(b.tint ? hexOf(b.tint) : 0x9ea6ab, metal), "metal-brushed", 2));
    const r = new G();
    // the block plinth (the doorway's gap kept)
    const dx0 = door ? door.from - 1 : b.x1;
    const dx1 = door ? door.to + 1 : b.x1;
    r.color(0x8f8c86);
    r.box(b.x0 - 0.05, y0, b.z0 - 0.05, b.x1 + 0.05, y0 + 1, b.z0 + 0.2);
    r.box(b.x0 - 0.05, y0, b.z0, b.x0 + 0.2, y0 + 1, b.z1);
    r.box(b.x1 - 0.2, y0, b.z0, b.x1 + 0.05, y0 + 1, b.z1);
    r.box(b.x0 - 0.05, y0, b.z1 - 0.2, dx0, y0 + 1, b.z1 + 0.05);
    r.box(dx1, y0, b.z1 - 0.2, b.x1 + 0.05, y0 + 1, b.z1 + 0.05);
    // the roof: a shallow gable over the walls, its gables the walls' metal
    this.pitched(r, b.x0, b.z0, b.x1, b.z1, y0 + H, 1.6, true, 0x5a5f64, 0.4, 0x9ea6ab);
    // the roller door's frame and its drum's box over the doorway; a lamp over it
    if (door) {
      const [d0, d1] = [door.from - 1, door.to + 1];
      const z = b.z1;
      r.color(0x4a4f54);
      r.box(d0 - 0.25, y0, z - 0.02, d0, y0 + 3.1, z + 0.14);
      r.box(d1, y0, z - 0.02, d1 + 0.25, y0 + 3.1, z + 0.14);
      r.box(d0 - 0.25, y0 + 2.8, z - 0.02, d1 + 0.25, y0 + 3.4, z + 0.45);
      r.color(0x2a2e33).box((d0 + d1) / 2 - 0.2, y0 + 3.6, z, (d0 + d1) / 2 + 0.2, y0 + 3.8, z + 0.35);
      this.lights.push({ p: new Vector3((d0 + d1) / 2, y0 + 3.5, z + 0.6), kind: "porch", color: 0xffd29a, r: 5 });
      this.pool((d0 + d1) / 2, z + 2, 4, 0xffd9a8);
    }
    this.add(r.build(), this.lambert());
    // the high windows down the long sides, lit from inside at night
    for (let x = b.x0 + 3; x < b.x1 - 2; x += 4) {
      this.litWindow(x, y0 + H - 2.6, b.z0, 2.2, 1.4, 0, -1, false, 0.6, false);
      this.litWindow(x, y0 + H - 2.6, b.z1, 2.2, 1.4, 0, 1, false, 0.6, false);
    }
    // its sign over the door
    if (b.sign && door) {
      const st = this.keep(tex(signCanvas(this.T, b.sign, 512, 96, "#1d2226", "#f2c94a"), false));
      const sm = this.glows(
        this.keep(litMaterial({ map: st, emissive: 0xffffff, emissiveMap: st, emissiveIntensity: 0 })),
        0.9,
        "sign",
      );
      const sw = 7;
      const sh = sw * 0.1875;
      const plane = new Mesh(this.keep(new BoxGeometry(sw, sh, 0.12)), sm);
      plane.position.set((door.from + door.to) / 2, y0 + 4.6 + sh / 2, b.z1 + 0.12);
      this.root.add(plane);
    }
  }

  // ── the town's skate parks (docs/plan/103-the-skate.md F7c): the hall's ramps and the outdoor park's, each piece
  // from its own profile (tp/skate3d.ts, loaded when this step comes: it waits for it); the outdoor park's
  // concrete slab, the snow kept off it as the ways' ──
  private skateMod: typeof import("./skate3d") | null = null;
  private skateLoading = false;
  private skateMats = new Map<string, Material>();
  private skateImport: Promise<typeof import("./skate3d")> | null = null;
  /** (plan 104) The skate's drawing module, loaded once. */
  private skate3d(): Promise<typeof import("./skate3d")> {
    this.skateImport ??= import("./skate3d").then((m) => {
      this.skateMod = m;
      return m;
    });
    return this.skateImport;
  }
  /** (plan 104) The parks' models' hooks: their windows and sign lit at night with the rest. */
  private skateHooks = {
    glow: (m: MeshStandardMaterial, on: number, kind: string) => {
      this.glows(m, on, kind);
      m.emissiveIntensity = on * this.lastNight;
    },
  };
  /** (plan 104) The skate hall's inside or outside as built, into a group of its own here now (the Grounds cut the
   *  outside's while you're in: it's among what this building added), filled when it's loaded. False: no renderer
   *  to load it — drawn as before. */
  private hallGlb(which: "in" | "out"): boolean {
    if (!kitRenderer()) return false;
    const holder = new Group();
    holder.name = `skatehall-${which}`;
    this.root.add(holder);
    void this.skate3d().then((m) => holder.add(m.hallModel(which, this.skateHooks)));
    return true;
  }
  private skateParks() {
    const R = (r: { x0: number; z0: number; x1: number; z1: number }) =>
      this.near((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 40);
    if (!R(SKATE_HALL) && !R(SKATE_YARD)) return;
    if (!this.skateMod) {
      if (!this.skateLoading) {
        this.skateLoading = true;
        void import("./skate3d").then((m) => {
          this.skateMod = m;
          // (a still's Grounds are made at once, no steps after: drawn as soon as it's here)
          if (!this.o.stream) this.skateParks();
        });
      }
      if (this.o.stream) {
        // (kept, when it's a kept step: `keptStep`)
        const k = this.keptNow;
        this.queue(k ? () => this.keptStep(k, () => this.skateParks()) : () => this.skateParks());
        this.waiting = true;
      }
      return;
    }
    const m = this.skateMod;
    if (R(SKATE_YARD)) {
      const Y = SKATE_YARD;
      const y = groundAt((Y.x0 + Y.x1) / 2, (Y.z0 + Y.z1) / 2) + 0.012;
      const slab = new G();
      slab.metres = true;
      slab.color(0xffffff);
      for (let x = Y.x0; x < Y.x1; x += 4)
        for (let z = Y.z0; z < Y.z1; z += 4) {
          const [x1, z1] = [Math.min(Y.x1, x + 4), Math.min(Y.z1, z + 4)];
          slab.quad(
            [x, y, z],
            [x1, y, z],
            [x1, y, z1],
            [x, y, z1],
            [0, 1, 0],
            [
              [x / 4, z / 4],
              [x1 / 4, z / 4],
              [x1 / 4, z1 / 4],
              [x / 4, z1 / 4],
            ],
          );
        }
      // (its edge: a low concrete kerb round it)
      slab.color(0xc9c4ba);
      slab.box(Y.x0 - 0.15, y - 0.2, Y.z0 - 0.15, Y.x1 + 0.15, y + 0.05, Y.z0);
      slab.box(Y.x0 - 0.15, y - 0.2, Y.z1, Y.x1 + 0.15, y + 0.05, Y.z1 + 0.15);
      slab.box(Y.x0 - 0.15, y - 0.2, Y.z0, Y.x0, y + 0.05, Y.z1);
      slab.box(Y.x1, y - 0.2, Y.z0, Y.x1 + 0.15, y + 0.05, Y.z1);
      this.add(slab.build(), this.slotMat("walk"), "receive");
    }
    for (const p of m.PARKS) {
      if (!R(p)) continue;
      // (plan 104: the ramps as Blender built them from the board's own profiles; the profiles drawn here meanwhile,
      // or if they won't load)
      const geo = m.skateParkGeometry(p);
      const made: Mesh[] = [];
      for (const k of m.SKATE_SLOTS) {
        const gk = geo[k];
        if (gk) made.push(this.add(gk, this.skateMat(k, p.indoor)));
      }
      for (const x of made) this.unmerged.add(x);
      if (m.parksLoadable())
        this.root.add(
          m.parkModel(p.key, !p.indoor, this.skateHooks, (ok) => {
            if (ok) for (const x of made) x.visible = false;
          }),
        );
    }
    // (plan 103 F10a) the racks, their boards in them
    for (const r of m.SKATE_RACKS) if (this.near(r.x, r.z, 40)) this.root.add(m.rackGroup(r));
  }
  /** A skate park slot's material: the life look's library one (masonite paint, birch ply, concrete, galvanised
   *  steel — its parts' colours through it), else the Grounds' Lambert. */
  private skateMat(slot: "face" | "side" | "steel", indoor: boolean): Material {
    const key = `${slot}|${indoor}`;
    let m = this.skateMats.get(key);
    if (!m) {
      const name = slot === "steel" ? "metal-brushed" : indoor ? (slot === "side" ? "birch" : "plain") : "concrete";
      const lib = lifeDress.on ? lifeDress.material?.(name) : undefined;
      // (the outdoor park's concrete dusted as the ways are: wx3d.ts)
      const wxk = !indoor && slot !== "steel" ? "way" : undefined;
      if (lib && wxk) lib.userData.wx = wxk;
      m = lib ? this.keep(lib) : this.lambert(0xffffff, undefined, true, wxk);
      this.skateMats.set(key, m);
    }
    return m;
  }
  /** The farm's yard a step at a time (the cornfield in bands of rows: all at once was a 100 ms frame). */
  private farmSteps(): (() => void)[] {
    if (!this.near((FARM.x0 + FARM.x1) / 2, (FARM.z0 + FARM.z1) / 2, 200)) return [];
    const bands = 6;
    const rows = Math.ceil((CORN.x1 - CORN.x0 - 1) / CORN.row);
    const per = Math.ceil(rows / bands);
    const out: (() => void)[] = [];
    for (let k = 0; k < bands; k++) out.push(() => this.corn(k * per, Math.min(rows, (k + 1) * per)));
    out.push(() => this.farm());
    return out;
  }
  // the stalks of rows [r0, r1): a thin stem (two crossed strips), dry leaves drooping off it, a
  // tassel; some broken off short, some leaning
  private corn(r0: number, r1: number) {
    const r = groundsRng(3131 + r0);
    const corn = new G();
    // (plan 161 phase 6: its far look — each stalk's stem and tassel, no leaves nor snow: past CORN_FAR from the band's
    // middle, its leaves' strips under two pixels wide)
    const far = new G();
    let into = corn;
    const strip = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number) => {
      // a thin card from a to b, facing across (both sides drawn; lit as from above, even)
      const dx = bx - ax;
      const dz = bz - az;
      const l = Math.hypot(dx, dz) || 1;
      const px = (-dz / l) * (w / 2) || w / 2;
      const pz = (dx / l) * (w / 2);
      into.quad(
        [ax - px, ay, az - pz],
        [ax + px, ay, az + pz],
        [bx + px, by, bz + pz],
        [bx - px, by, bz - pz],
        [0.15, 1, 0.1],
      );
    };
    for (let x = CORN.x0 + 1 + r0 * CORN.row; x < Math.min(CORN.x1, CORN.x0 + 1 + r1 * CORN.row); x += CORN.row)
      for (let z = CORN.z0 + 0.4; z < CORN.z1; z += 0.5 + r() * 0.3) {
        if (r() < 0.1) continue;
        const sx = x + (r() - 0.5) * 0.3;
        const sz = z;
        const short = r() < 0.14;
        const h = short ? 0.45 + r() * 0.45 : 1.5 + r() * 0.7;
        const lx = (r() - 0.5) * 0.3;
        const lz = (r() - 0.5) * 0.3;
        const y = groundAt(sx, sz) - 0.05;
        const c = [0xb59c6c, 0xa88d5c, 0xc4ad7f, 0x9a8458][Math.floor(r() * 4)];
        corn.color(c);
        strip(sx, y, sz, sx + lx, y + h, sz + lz, 0.07);
        strip(sx, y, sz - 0.035, sx + lx, y + h, sz + lz - 0.035, 0.07);
        far.color(c);
        into = far;
        strip(sx, y, sz, sx + lx, y + h, sz + lz, 0.07);
        into = corn;
        if (short) continue;
        // the leaves: out and down from the stem, each a long thin strip, dry
        const n = 3 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const t = 0.25 + (k / n) * 0.6;
          const a = r() * Math.PI * 2;
          const L = 0.45 + r() * 0.35;
          const ax = sx + lx * t;
          const az = sz + lz * t;
          const ay = y + h * t;
          corn.color(c - 0x0a0a06);
          strip(ax, ay, az, ax + Math.cos(a) * L, ay + 0.12 - r() * 0.35, az + Math.sin(a) * L, 0.09);
        }
        // the tassel, and now and then snow caught in the top leaves
        corn.color(0xd2bc8c);
        strip(sx + lx, y + h, sz + lz, sx + lx * 1.3, y + h + 0.3, sz + lz * 1.3, 0.05);
        far.color(0xd2bc8c);
        into = far;
        strip(sx + lx, y + h, sz + lz, sx + lx * 1.3, y + h + 0.3, sz + lz * 1.3, 0.05);
        into = corn;
        if (r() < 0.2)
          snowBox(
            corn.color(0xf4f7fa),
            sx + lx - 0.07,
            y + h * 0.8,
            sz + lz - 0.07,
            sx + lx + 0.07,
            y + h * 0.8 + 0.07,
            sz + lz + 0.07,
          );
      }
    // (its own material, both sides of the cards — the cached ones are shared; one for the field)
    this.cornMat ??= this.keep(litMaterial({ vertexColors: true, side: DoubleSide }));
    if (!CORN_LOD) {
      this.add(corn.build(), this.cornMat);
      return;
    }
    // (an LOD at the band's middle: near, all of it; far, its stems)
    const mx = CORN.x0 + 1 + ((r0 + r1) / 2) * CORN.row;
    const mz = (CORN.z0 + CORN.z1) / 2;
    const lod = new LOD();
    lod.position.set(mx, 0, mz);
    for (const [g, d] of [
      [corn, 0],
      [far, CORN_FAR],
    ] as const) {
      const geo = g.build();
      geo.translate(-mx, 0, -mz);
      this.keep(geo);
      const m = snowShadow(new Mesh(geo, this.cornMat));
      m.castShadow = m.receiveShadow = true;
      lod.addLevel(m, d);
    }
    this.root.add(lod);
  }
  private cornMat: MeshLambertMaterial | null = null;
  // the rest of the yard: the fence round the field, the scarecrows, the tractor, hay bales
  private farm() {
    const rr = groundsRng(4747);
    // the fence round the field (the lane's side open at its gate): split rails on round-topped posts
    const f = new G();
    const post = (x: number, z: number) => {
      const y = groundAt(x, z);
      f.color(0x5a4636).box(x - 0.08, y, z - 0.08, x + 0.08, y + 1.15, z + 0.08);
      f.color(0x4a3a2c).box(x - 0.06, y + 1.15, z - 0.06, x + 0.06, y + 1.22, z + 0.06);
      snowBox(f.color(0xf4f7fa), x - 0.08, y + 1.22, z - 0.08, x + 0.08, y + 1.27, z + 0.08);
    };
    const rail = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 2.5));
      for (let k = 0; k < n; k++) {
        const x0 = ax + ((bx - ax) * k) / n;
        const z0 = az + ((bz - az) * k) / n;
        const x1 = ax + ((bx - ax) * (k + 1)) / n;
        const z1 = az + ((bz - az) * (k + 1)) / n;
        const y = groundAt((x0 + x1) / 2, (z0 + z1) / 2);
        for (const hy of [0.45, 0.8]) {
          const wob = (rr() - 0.5) * 0.08;
          f.color(rr() < 0.5 ? 0x6b5442 : 0x5f4a3a);
          f.box(
            Math.min(x0, x1) - 0.05,
            y + hy + wob,
            Math.min(z0, z1) - 0.05,
            Math.max(x0, x1) + 0.05,
            y + hy + wob + 0.11,
            Math.max(z0, z1) + 0.05,
          );
          snowBox(
            f.color(0xf4f7fa),
            Math.min(x0, x1) - 0.04,
            y + hy + wob + 0.11,
            Math.min(z0, z1) - 0.04,
            Math.max(x0, x1) + 0.04,
            y + hy + wob + 0.15,
            Math.max(z0, z1) + 0.04,
          );
        }
        post(x1, z1);
      }
      post(ax, az);
    };
    const e = { x0: CORN.x0 - 1.5, z0: CORN.z0 - 1.5, x1: CORN.x1 + 1.5, z1: CORN.z1 + 1.5 };
    rail(e.x0, e.z0, e.x1, e.z0);
    rail(e.x0, e.z1, e.x1, e.z1);
    rail(e.x0, e.z0, e.x0, e.z1);
    const gm = (e.z0 + e.z1) / 2;
    rail(e.x1, e.z0, e.x1, gm - 3);
    rail(e.x1, gm + 3, e.x1, e.z1);
    this.add(f.build(), this.lambert());
    // the scarecrows: a post and crossbar, a plaid shirt stuffed with straw, patched trousers, a
    // burlap head with a stitched face, a hat; snow on the shoulders and the brim
    const crows: BufferGeometry[] = [];
    for (const sc of SCARECROWS) {
      const y = groundAt(sc.x, sc.z);
      const shirt = 0x8a3b2e;
      const parts = [
        tinted(new BoxGeometry(0.12, 2.6, 0.12).translate(0, 1.3, 0), 0x5a4636),
        tinted(new BoxGeometry(1.9, 0.1, 0.1).translate(0, 1.9, 0), 0x5a4636),
        tinted(new CylinderGeometry(0.28, 0.36, 0.75, 10).translate(0, 1.55, 0), shirt), // the body
        tinted(new BoxGeometry(1.55, 0.26, 0.26).translate(0, 1.9, 0), shirt), // the arms
        tinted(new BoxGeometry(1.57, 0.04, 0.27).translate(0, 1.82, 0), 0x5e2620), // the plaid's lines
        tinted(new BoxGeometry(0.05, 0.75, 0.37).translate(0.12, 1.55, 0), 0x5e2620),
        tinted(new BoxGeometry(0.05, 0.75, 0.37).translate(-0.12, 1.55, 0), 0x5e2620),
        tinted(new CylinderGeometry(0.13, 0.11, 0.85, 8).translate(-0.13, 0.95, 0), 0x3d4a5c), // the trousers
        tinted(new CylinderGeometry(0.13, 0.11, 0.85, 8).translate(0.13, 0.95, 0), 0x3d4a5c),
        tinted(new BoxGeometry(0.12, 0.14, 0.02).translate(0.13, 0.9, 0.12), 0x8a6a4a), // a patch
        tinted(new SphereGeometry(0.27, 10, 8).scale(1, 1.1, 1).translate(0, 2.32, 0), 0xc9b48a), // burlap
        tinted(new BoxGeometry(0.08, 0.05, 0.02).translate(-0.09, 2.38, 0.26), 0x2a2420), // the eyes
        tinted(new BoxGeometry(0.08, 0.05, 0.02).translate(0.09, 2.38, 0.26), 0x2a2420),
        tinted(new BoxGeometry(0.22, 0.03, 0.02).translate(0, 2.22, 0.26), 0x2a2420), // the stitched mouth
        tinted(new CylinderGeometry(0.4, 0.42, 0.05, 12).translate(0, 2.55, 0), 0x3a3228), // the hat
        tinted(new CylinderGeometry(0.2, 0.24, 0.3, 12).translate(0, 2.72, 0), 0x3a3228),
        tinted(new CylinderGeometry(0.4, 0.4, 0.03, 12).translate(0, 2.59, 0), 0xf4f7fa, atOf("cap", sc.x, sc.z)),
        tinted(new BoxGeometry(1.4, 0.06, 0.28).translate(0, 2.05, 0), 0xf4f7fa, atOf("cap", sc.x, sc.z)),
      ];
      for (const [x, yy] of [
        [-0.8, 1.88],
        [0.8, 1.88],
        [-0.13, 0.5],
        [0.13, 0.5],
        [0, 2.05],
      ])
        for (let k = 0; k < 3; k++)
          parts.push(
            tinted(
              new ConeGeometry(0.05, 0.3, 4)
                .rotateZ(Math.PI + (k - 1) * 0.5 + (x < 0 ? 0.3 : x > 0 ? -0.3 : 0))
                .translate(x + (k - 1) * 0.05, yy - 0.1, 0),
              0xd8c08a,
            ),
          );
      crows.push(place(mergeGeometries(parts, false), sc.x, y, sc.z, sc.ry));
      for (const p of parts) p.dispose();
    }
    this.add(mergeGeometries(crows, false), this.lambert());
    for (const c of crows) c.dispose();
    // the tractor's toolbox (the loot spot's), on the ground where the tractor parks (the tractor
    // itself is a vehicle now — shared car/homes.ts — drawn by world/car/cars.ts)
    {
      const y = groundAt(TRACTOR.x, TRACTOR.z);
      const tb = new G();
      const tx = TRACTOR.x - Math.sin(TRACTOR.ry) * 1.9;
      const tz = TRACTOR.z + Math.cos(TRACTOR.ry) * 1.9;
      tb.color(0x2f5d8a).box(tx - 0.3, y, tz - 0.15, tx + 0.3, y + 0.27, tz + 0.15);
      tb.color(0x244a6e).box(tx - 0.31, y + 0.2, tz - 0.16, tx + 0.31, y + 0.23, tz + 0.16);
      tb.color(0x8a8f94).box(tx - 0.12, y + 0.27, tz - 0.02, tx + 0.12, y + 0.33, tz + 0.02);
      this.add(tb.build(), this.lambert());
    }
    // round hay bales by the barn: their wrapped sides, their darker ends, snow on top
    const bales: BufferGeometry[] = [];
    for (const [x, z, rot] of [
      [437, -298, 0],
      [437.2, -296.6, 0.2],
      [438.4, -297.4, 1.4],
      // (plan 168: clear of the barn's dock — its pallets and its forklift stand at z −300…−304)
      [466, -294.5, 0.1],
    ]) {
      const y = groundAt(x, z);
      bales.push(
        place(
          tinted(new CylinderGeometry(0.62, 0.62, 1.1, 18).rotateX(Math.PI / 2).translate(0, 0.62, 0), 0xc9a95a),
          x,
          y,
          z,
          rot,
        ),
      );
      for (const sd of [-1, 1])
        bales.push(
          place(
            tinted(
              new CylinderGeometry(0.5, 0.5, 0.02, 16).rotateX(Math.PI / 2).translate(0, 0.62, sd * 0.56),
              0xa88a44,
            ),
            x,
            y,
            z,
            rot,
          ),
        );
      bales.push(
        place(
          tinted(new BoxGeometry(0.75, 0.1, 1.05).translate(0, 1.22, 0), 0xf6f8fa, atOf("cap", x, z)),
          x,
          y,
          z,
          rot,
        ),
      );
    }
    this.add(mergeGeometries(bales, false), this.lambert());
    for (const b of bales) b.dispose();
  }

  // ── the Kart Park (docs/plan/46-the-karts.md): its floodlights and the gate's lamps among the
  // lamps, their pools on the ground; the park itself (tp/karts3d.ts, a chunk of its own, loaded
  // when the steps get here: the step waits for it) ──
  private parkMod: {
    m: typeof import("./karts3d");
    T3: typeof import("three");
    native: typeof import("../furn/native");
  } | null = null;
  private parkLoading = false;
  private kartParkLamps() {
    for (const f of kartFloods()) {
      const y = groundAt(f.x, f.z);
      this.lights.push({ p: new Vector3(f.x, y + 12.8, f.z), kind: "porch", color: 0xfff0d6, r: 16 });
      this.pool(f.x + Math.cos(f.ry) * 12, f.z + Math.sin(f.ry) * 12, 11, 0xfff0d6);
    }
    // the stands' lights (shared standLights; the game's are the view's — tp/view.ts) and the
    // floods' pools on the straight
    for (const l of standLights()) {
      const y = groundAt(l.x, l.z);
      this.lights.push({ p: new Vector3(l.x, y + l.h, l.z), kind: "porch", color: 0xffe6bc, r: l.radius });
      if (l.pz !== l.z) this.pool(l.x, l.pz, l.pool, 0xfff0d6);
    }
    const gy = groundAt(KART_GATE.x, KART_GATE.z);
    this.lights.push({ p: new Vector3(KART_GATE.x, gy + 6.6, KART_GATE.z + 1), kind: "porch", color: 0xffd9a0, r: 8 });
    this.pool(KART_GATE.x, KART_GATE.z + 3, 6, 0xffd9a0);
  }
  /** (plan 164 phase 10) the park's merged cells and, a material each, the one mesh that draws them all (hidden:
   *  the view's far cull shows it in their place) */
  kartWhole: { cells: Mesh[]; whole: Mesh[] } | null = null;
  private kartPark() {
    if (!this.parkMod) {
      if (!this.parkLoading) {
        this.parkLoading = true;
        // (and the kit: the fire's benches are the office's — kart/park3d.ts)
        void Promise.all([loadKarts(), import("three"), import("../furn/native")]).then(([m, T3, native]) => {
          this.parkMod = { m, T3, native };
        });
      }
      this.queue(() => this.kartPark());
      this.waiting = true;
      return;
    }
    const { m, T3, native } = this.parkMod;
    const g = new Group();
    const park = m.stageKarts(
      T3,
      g,
      // (the stands' painted crowd: their seats; the rest are for people: shared kartSeats)
      { karts: [], rack: true, crowd: KART_CROWD, lap: "—", order: [], noCrates: true, circuit: false },
      { night: 0, lit: false, cam: new Vector3(KART_PARK.x, 0, KART_PARK.z), native },
    );
    for (const x of park.glows) this.glows(x.m, x.on);
    // (plan 161 phase 6: its still pieces merged a material and 48 m at a time — the stands, the paddock, the rack's
    // karts and their ink were ~1,500 draws, seen from Main Street; what changes — the gantry's lights, the bridge,
    // the crowd, the circuit — is named and left)
    // (plan 164 phase 6: and its plain-coloured pieces by paint, whatever their colours — a material a colour and a
    // finish was 33 draws a cell, and a piece alone with its colour wasn't merged: 117 draws of it from Main Street)
    const paints: Paints | null = KART_PAINT ? new Map() : null;
    // (and what's left alone in its cell — a mast's lamp with its own glow — across the park, a material at a time)
    if (KART_MERGE)
      mergeDeep(g, (o) => o.name.startsWith("kart-"), 48, new Set(park.glows.map((x) => x.m)), paints, !!paints);
    if (paints) for (const m of paints.values()) this.disposables.push(m);
    // (plan 164 phase 10: and from past the park — every cell of it in view or none — a material's cells one draw:
    // the same points, drawn whole (parts/culling.ts kartFar shows it for cells; 24 of its paint's draws → 4))
    if (KART_MERGE && KART_WHOLE) {
      const w = wholeOf(g);
      this.kartWhole = w.whole.length ? w : null;
      this.disposables.push(w);
    }
    this.root.add(g);
    this.disposables.push(park);
    this.parkBuilt = true;
    this.kartCircuit();
  }

  // ── the circuit raced (docs/plan/47-the-track-changer.md): built a part a step, and again when
  // the layout changes — the new one swapped in for the old in one step, nothing missing between ──
  private parkBuilt = false;
  private circuitWant = "";
  private circuit: { id: string; g: Group; dispose(): void } | null = null;
  /** circuits being built (their parts so far), and old ones waiting a step to go: freed with the
   *  Grounds if they're still about */
  private circuitBuilds = new Set<{ dispose(): void }[]>();
  private circuitGone = new Set<{ dispose(): void }>();
  /** The layout raced drawn (now or a few steps on). Asked every frame (tick): cheap. */
  private kartCircuit() {
    if (!this.parkMod || !this.parkBuilt) return;
    const now = kartLayoutNow();
    const id = `${now.key}${now.reverse ? "-r" : ""}`;
    if (id === this.circuitWant) return;
    this.circuitWant = id;
    // (a change before this client saw the last one's show out: that one's done now)
    this.showEnd();
    const { m, T3 } = this.parkMod;
    const g = new Group();
    g.name = "kart-circuit";
    const made: { dispose(): void }[] = [];
    this.circuitBuilds.add(made);
    const keep = <T extends { dispose(): void }>(d: T): T => {
      made.push(d);
      return d;
    };
    const parts = m.buildCircuit(T3, kartTrack(now.key, now.reverse), g, 0, keep);
    const step = () => {
      // (wanted no more: another layout since)
      if (this.circuitWant !== id) {
        for (const d of made) d.dispose();
        this.circuitBuilds.delete(made);
        return;
      }
      if (!parts.next().done) {
        this.queue(step);
        return;
      }
      this.circuitBuilds.delete(made);
      // (the new one in first: what this step added is what gets the Grounds' light — step())
      this.root.add(g);
      // the gantry over the line (the park's): its lights to the grid, whichever way it's raced
      const gantry = this.root.getObjectByName("kart-gantry");
      if (gantry) {
        const p = trackAt(kartTrack(now.key, now.reverse), 0);
        gantry.position.x = p.x;
        gantry.position.z = p.z;
        gantry.rotation.y = -p.a;
      }
      const old = this.circuit;
      this.circuit = {
        id,
        g,
        dispose: () => {
          for (const d of made) d.dispose();
          g.removeFromParent();
        },
      };
      // the bridge (the park's: there for a layout over it), sunk under the snow or risen out of it
      // as the ploughs go
      const bridge = this.root.getObjectByName("kart-bridge");
      const has = kartBridged(now.key);
      if (kartShowNow() >= 0) {
        // (the change's show on: the new one drawn behind the ploughs, the old drifting over)
        this.showBegin(g, kartTrack(now.key, now.reverse), old);
        if (this.shown && bridge && bridge.visible !== has) this.shown.bridge = { o: bridge, has };
      } else {
        if (bridge) bridge.visible = has;
        // (the old one gone a step on: removed in this one, what this step added would come back
        // short — step() — and the new one go unlit)
        if (old) {
          this.circuitGone.add(old);
          this.queue(() => {
            this.circuitGone.delete(old);
            old.dispose();
          });
        }
      }
    };
    this.queue(step);
  }

  // ── the change's show (docs/plan/47-the-track-changer.md, phase 6): the new circuit drawn behind
  // the ploughs (its sweeps to the ploughs' phase — karts3d.ts makeSweep —, the rest as a plough
  // passes), lifted a little over the old; the old one whitening under the snow, gone at the end ──
  private shown: {
    g: Group;
    parts: { o: Mesh; ph: number[]; n: number[] }[];
    bits: { o: Object3D; ph: number }[];
    old: { dispose(): void } | null;
    mats: { m: MeshStandardMaterial; c: Color; e: number }[];
    /** the old's parts a colour can't whiten (a map, vertex colours): hidden once the rest's white */
    painted: Object3D[];
    /** the bridge, going (`has` false) or coming */
    bridge?: { o: Object3D; has: boolean };
    f: number;
    t: number;
  } | null = null;
  private showBegin(g: Group, t: ReturnType<typeof kartTrack>, old: { g: Group; dispose(): void } | null) {
    this.showEnd();
    const q = t.len / KART_SHOW.ploughs;
    const parts: NonNullable<typeof this.shown>["parts"] = [];
    const bits: NonNullable<typeof this.shown>["bits"] = [];
    const at = new Vector3();
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const rv = o.userData.reveal as { ph: number[]; n: number[] } | undefined;
      if (rv) {
        parts.push({ o, ph: rv.ph, n: rv.n });
        o.geometry.setDrawRange(0, 0);
        return;
      }
      // (a thing on its own: shown as the plough gets to the nearest of the circuit)
      // (an instanced one's spread is its instances')
      let sp: Sphere | null;
      if (o instanceof InstancedMesh) {
        o.computeBoundingSphere();
        sp = o.boundingSphere;
      } else {
        o.geometry.computeBoundingSphere();
        sp = o.geometry.boundingSphere;
      }
      // (in the circuit's own frame, the Grounds' coords: each is the circuit's child)
      o.updateMatrix();
      at.copy(sp?.center ?? at.set(0, 0, 0)).applyMatrix4(o.matrix);
      let best = 0;
      let bd = Number.POSITIVE_INFINITY;
      for (const p of t.pts) {
        const d = (p.x - at.x) ** 2 + (p.z - at.z) ** 2;
        if (d < bd) {
          bd = d;
          best = p.s;
        }
      }
      bits.push({ o, ph: (best % q) / q });
      o.visible = false;
    });
    g.position.y = 0.02;
    const mats: NonNullable<typeof this.shown>["mats"] = [];
    const painted: Object3D[] = [];
    if (old) {
      old.g.position.y = -0.02;
      const seen = new Set<MeshStandardMaterial>();
      old.g.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if ((m as MeshStandardMaterial).map || (m as MeshStandardMaterial).vertexColors) painted.push(o);
          if (m instanceof MeshStandardMaterial && !seen.has(m)) {
            seen.add(m);
            mats.push({ m, c: m.color.clone(), e: m.emissiveIntensity });
          }
        }
      });
    }
    this.shown = { g, parts, bits, old, mats, painted, f: Math.max(0, kartShowNow()), t: -1 };
  }
  private kartShow(t: number) {
    const sh = this.shown;
    if (!sh) return;
    const dt = sh.t < 0 ? 0 : Math.min(0.1, t - sh.t);
    sh.t = t;
    const want = kartShowNow();
    if (want < 0 || sh.g.parent !== this.root) return this.showEnd();
    // (the server's a few times a second: run on between, never far ahead of it)
    const run = 1000 / (KART_SHOW.to - KART_SHOW.from);
    sh.f = Math.max(want, Math.min(sh.f + dt * run, want + 0.04));
    for (const p of sh.parts) {
      let i = 0;
      while (i < p.ph.length && p.ph[i] <= sh.f) i++;
      p.o.geometry.setDrawRange(0, i ? p.n[i - 1] : 0);
    }
    for (const b of sh.bits) b.o.visible = b.ph <= sh.f;
    // the old: white over, its lights out
    const w = Math.min(1, sh.f / 0.6);
    for (const m of sh.mats) {
      m.m.color.copy(m.c).lerp(SHOW_SNOW, w);
      m.m.emissiveIntensity = m.e * (1 - w);
    }
    for (const o of sh.painted) o.visible = w < 1;
    if (sh.bridge) {
      const up = sh.bridge.has ? sh.f : 1 - sh.f;
      sh.bridge.o.visible = up > 0;
      sh.bridge.o.position.y = -BRIDGE_SINK * (1 - up);
    }
  }
  private showEnd() {
    const sh = this.shown;
    if (!sh) return;
    this.shown = null;
    for (const p of sh.parts) p.o.geometry.setDrawRange(0, Number.POSITIVE_INFINITY);
    for (const b of sh.bits) b.o.visible = true;
    sh.g.position.y = 0;
    if (sh.bridge) {
      sh.bridge.o.visible = sh.bridge.has;
      sh.bridge.o.position.y = 0;
    }
    sh.old?.dispose();
  }

  // ── the car dealer's forecourt (docs/plan/43-the-spot.md, tp/spot3d.ts): its concrete, kerb,
  // rail, signs, bunting and flood lamps; the vehicles on show are cars (shared car/homes.ts) ──
  private motors() {
    const { yard } = MOTORS;
    if (!this.near((yard.x0 + yard.x1) / 2, (yard.z0 + yard.z1) / 2, 40)) return;
    const m = motorsForecourt(this.T, groundAt(512, -389));
    m.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      this.keep(o.geometry);
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        this.keep(mat);
        if ((mat as MeshLambertMaterial).map) this.keep((mat as MeshLambertMaterial).map as Texture);
      }
    });
    this.root.add(m.root);
    for (const l of m.lit) this.glows(l.m, l.on, l.m.map ? "sign" : "lamp");
    for (const p of m.floods) {
      this.lights.push({ p, kind: "porch", color: 0xfff1d6, r: 9 });
      this.pool(p.x, p.z, 7, 0xfff1d6);
    }
  }

  // ── lamps: posts, heads lit at night, pools of light on the snow ──
  private lampGeo: BufferGeometry[] = [];
  private headGeo = new G();
  private glowCards: { x: number; y: number; z: number; s: number; c: number }[] = [];
  private pools = new G();
  // (draped over the ground a cell at a time: one flat quad at the lamp's own height sank under
  // the land's rolls and the road's camber round it, and most of a pool went unseen)
  private pool(x: number, z: number, r: number, c = 0xdce8ff) {
    if (this.xf) [x, z] = this.xf(x, z);
    if (!this.near(x, z, 10)) return;
    this.pools.color(c);
    const N = Math.max(2, Math.ceil(r / 1.5));
    const y = (px: number, pz: number) => groundAt(px, pz) + 0.1;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const [x0, x1] = [x - r + (2 * r * i) / N, x - r + (2 * r * (i + 1)) / N];
        const [z0, z1] = [z - r + (2 * r * j) / N, z - r + (2 * r * (j + 1)) / N];
        const [u0, u1, v0, v1] = [i / N, (i + 1) / N, j / N, (j + 1) / N];
        this.pools.quad(
          [x0, y(x0, z0), z0],
          [x1, y(x1, z0), z0],
          [x1, y(x1, z1), z1],
          [x0, y(x0, z1), z1],
          [0, 1, 0],
          [
            [u0, v0],
            [u1, v0],
            [u1, v1],
            [u0, v1],
          ],
        );
      }
  }
  // (plan 172) a lamp put out: its head's and its pool's vertices in the merged meshes, blacked while a case has it
  // out (world/lamps-out.ts) — the head goes dark, the pool adds nothing
  private lampSpans: { x: number; z: number; head: [number, number]; pool: [number, number] }[] = [];
  private headMesh: Mesh | null = null;
  private poolMesh: Mesh | null = null;
  private lampsRev = -1;
  private lampsDark() {
    if (this.lampsRev === lampsOutRev() || !this.lampSpans.length) return;
    this.lampsRev = lampsOutRev();
    for (const [mesh, key] of [
      [this.headMesh, "head"],
      [this.poolMesh, "pool"],
    ] as const) {
      const col = mesh?.geometry.getAttribute("color");
      if (!mesh || !col) continue;
      if (!mesh.userData.lampCol) mesh.userData.lampCol = Float32Array.from(col.array as Float32Array);
      const was = mesh.userData.lampCol as Float32Array;
      const arr = col.array as Float32Array;
      for (const s of this.lampSpans) {
        const out = lampOut(s.x, s.z);
        const [a, b] = s[key];
        for (let i = a * 3; i < b * 3 && i < arr.length; i++) arr[i] = out ? 0 : was[i];
      }
      col.needsUpdate = true;
    }
  }
  private lampAt(x: number, z: number, ry: number, kind: LampLight["kind"]) {
    if (!this.near(x, z, 20)) return;
    const h0 = this.headGeo.pos.length / 3;
    const p0 = this.pools.pos.length / 3;
    const cards0 = this.glowCards.length;
    this.lampAt0(x, z, ry, kind);
    const at = this.glowCards[cards0] ?? { x, z };
    this.lampSpans.push({
      x: at.x,
      z: at.z,
      head: [h0, this.headGeo.pos.length / 3],
      pool: [p0, this.pools.pos.length / 3],
    });
  }
  private lampAt0(x: number, z: number, ry: number, kind: LampLight["kind"]) {
    // (on a street's pavement: stood on it — shared pavedAt, its solid's too; a porch's on its wall)
    const gy = groundAt(x, z) + (kind === "porch" ? 0 : pavedAt(x, z));
    const P = this.lampGeo;
    if (kind === "cobra") {
      P.push(place(tinted(new CylinderGeometry(0.09, 0.13, 9, 8).translate(0, 4.5, 0), 0x3a3e44), x, gy, z, ry));
      P.push(place(tinted(new CylinderGeometry(0.22, 0.26, 0.5, 8).translate(0, 0.25, 0), 0x3a3e44), x, gy, z, ry));
      P.push(place(tinted(new BoxGeometry(2.2, 0.12, 0.12).translate(1.0, 8.95, 0), 0x3a3e44), x, gy, z, ry));
      P.push(place(tinted(new BoxGeometry(1.0, 0.24, 0.42).translate(2.0, 8.9, 0), 0x50555b), x, gy, z, ry));
      // (the snow on its head: the weather's — docs/plan/65, W4)
      P.push(
        place(
          tinted(new BoxGeometry(1.0, 0.08, 0.42).translate(2.0, 9.06, 0), 0xffffff, atOf("cap", x, z)),
          x,
          gy,
          z,
          ry,
        ),
      );
      const hx = x + Math.cos(ry) * 2.0;
      const hz = z - Math.sin(ry) * 2.0;
      this.headGeo.color(0xeaf2ff);
      this.headGeo.quad(
        [hx - 0.45, gy + 8.76, hz - 0.2],
        [hx + 0.45, gy + 8.76, hz - 0.2],
        [hx + 0.45, gy + 8.76, hz + 0.2],
        [hx - 0.45, gy + 8.76, hz + 0.2],
        [0, -1, 0],
      );
      this.lights.push({ p: new Vector3(hx, gy + 8.7, hz), kind, color: 0xdfe8ff, r: 10 });
      this.glowCards.push({ x: hx, y: gy + 8.6, z: hz, s: 2.4, c: 0xdfe8ff });
      this.pool(hx, hz, 10);
    } else if (kind === "porch") {
      P.push(place(tinted(new BoxGeometry(0.25, 0.35, 0.25).translate(0, 2.4, 0), 0x2a2e33), x, gy, z, ry));
      this.glowCards.push({ x, y: gy + 2.3, z, s: 1.6, c: 0xffd29a });
      this.lights.push({ p: new Vector3(x, gy + 2.3, z), kind, color: 0xffd29a, r: 4 });
      this.pool(x, z, 4, 0xffd9a8);
    } else {
      // a town lamp: a dark post, a lantern on top
      P.push(place(tinted(new CylinderGeometry(0.08, 0.14, 4.2, 8).translate(0, 2.1, 0), 0x1f2a26), x, gy, z));
      P.push(place(tinted(new CylinderGeometry(0.24, 0.3, 0.6, 8).translate(0, 0.3, 0), 0x1f2a26), x, gy, z));
      P.push(place(tinted(new CylinderGeometry(0.34, 0.2, 0.18, 8).translate(0, 4.9, 0), 0x1f2a26), x, gy, z));
      P.push(place(tinted(new ConeGeometry(0.42, 0.4, 8).translate(0, 5.18, 0), 0x1f2a26), x, gy, z));
      P.push(
        place(tinted(new ConeGeometry(0.36, 0.22, 8).translate(0, 5.3, 0), 0xf4f7fa, atOf("cap", x, z)), x, gy, z),
      );
      this.headGeo.color(0xffe0a8);
      const s = new G();
      s.color(0xffe0a8).box(-0.24, 4.25, -0.24, 0.24, 4.82, 0.24);
      this.headGeo.pos.push(...s.pos.map((v, i) => (i % 3 === 0 ? v + x : i % 3 === 1 ? v + gy : v + z)));
      this.headGeo.nor.push(...s.nor);
      this.headGeo.uv.push(...s.uv);
      this.headGeo.col.push(...s.col);
      this.lights.push({ p: new Vector3(x, gy + 4.55, z), kind, color: 0xffd9a0, r: kind === "lone" ? 7 : 6 });
      this.glowCards.push({ x, y: gy + 4.55, z, s: 1.5, c: 0xffd9a0 });
      this.pool(x, z, kind === "lone" ? 7 : 6, 0xffd9a8);
    }
  }
  /** The lamps (a step): a few dozen a step, then their posts, heads, pools and glow cards a step each. */
  private lamps(g = 0) {
    this.stepped(this.lampsMade(), g);
  }
  /** A step's parts each a step of its own, put back after each — a step of 30–40 ms was a frame missed while a
   *  publish was made again (docs/plan/122) —; at once for a still. */
  private stepped(made: Generator<void>, g = 0, done?: () => void) {
    if (!this.o.stream) {
      while (!made.next().done);
      done?.();
      return;
    }
    const go = () => {
      if (made.next().done) done?.();
      else this.queue(go, undefined, g);
    };
    go();
  }
  private *lampsMade(): Generator<void> {
    // (the Kart Park's floods are its own masts: karts3d.ts, their pools kartParkLamps; its own
    // part has no lamps of the Grounds')
    let n = 0;
    if (this.o.part !== "kart")
      for (const l of LAMPS)
        if (l.kind !== "flood" && this.near(l.x, l.z)) {
          this.lampAt(l.x, l.z, l.ry, l.kind);
          if (++n % 24 === 0) yield;
        }
    yield;
    if (this.lampGeo.length) this.add(mergeGeometries(this.lampGeo, false), this.lambert());
    for (const g of this.lampGeo) g.dispose();
    yield;
    const head = this.glows(
      this.keep(new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, toneMapped: false })),
      1,
      "lamp",
    );
    if (!this.headGeo.empty) this.headMesh = this.add(this.headGeo.build(), head, "none");
    yield;
    // the pools: added light on the ground — over whatever's painted on it (the paddock's paint, a
    // circuit's lines: pulled to the camera by their polygon offset, at a glancing look they came
    // in front of the pool and hid it, a straight edge across the ground past some distance)
    const pm = this.glows(
      this.keep(
        new MeshBasicMaterial({
          map: this.ts.pool,
          vertexColors: true,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -10,
          polygonOffsetUnits: -4,
        }),
      ),
      0.85,
      "pool",
    );
    if (!this.pools.empty) {
      const m = this.add(this.pools.build(), pm, "none");
      m.renderOrder = 2;
      this.poolMesh = m;
      this.lampsRev = -1;
    }
    // glow cards round the heads (always facing up the camera's way: billboards set by the scene)
    const gm = this.glows(
      this.keep(
        new MeshBasicMaterial({
          map: this.ts.glow,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
      0.9,
      "glow",
    );
    const card = this.keep(new BufferGeometry());
    card.copy(new BoxGeometry(1, 1, 0.001));
    this.cards = new InstancedMesh(card, gm, Math.max(1, this.glowCards.length));
    this.cards.count = this.glowCards.length;
    this.cards.renderOrder = 3;
    this.root.add(this.cards);
  }
  private cards: InstancedMesh | null = null;
  /** Face the lamps' glow cards to the camera; `halo`: how much bigger (the morning fog's halos,
   *  docs/plan/64-the-fog.md F4). */
  faceCards(cam: Vector3, halo = 1) {
    if (this.beacon) this.beacon.sprite.scale.setScalar(6 * halo);
    this.lampsDark();
    if (!this.cards) return;
    const o = new Object3D();
    this.glowCards.forEach((c, i) => {
      o.position.set(c.x, c.y, c.z);
      o.lookAt(cam);
      // (plan 172: a lamp a case has put out has no glow)
      const k = lampOut(c.x, c.z) ? 0 : c.s * halo;
      o.scale.set(k, k, 1);
      o.updateMatrix();
      this.cards?.setMatrixAt(i, o.matrix);
    });
    this.cards.instanceMatrix.needsUpdate = true;
  }

  // ── the company's fence: chain-link to 1.2 m (FENCE_H), posts, signs — low enough to fly over
  // (docs/plan/50-the-volume.md; it was 2.45 m with barbed-wire arms to 2.95 m) ──
  private fence() {
    const chain = this.keep(tex(chainCanvas(this.T)));
    const posts = new G().color(0x5d6268);
    const mesh = new G().color(0xffffff);
    let n = 0;
    for (let i = 0; i < FENCE.length; i++) {
      const [ax, az] = FENCE[i];
      const [bx, bz] = FENCE[(i + 1) % FENCE.length];
      const len = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / len;
      const tz = (bz - az) / len;
      for (let t = 0; t < len; t += 3) {
        const x = ax + tx * t;
        const z = az + tz * t;
        if (!this.near(x, z, 6)) continue;
        if (Math.abs(z - GATE.z) < 1 && x > GATE.x - 5 && x < GATE.x + 12) continue; // the gate, the booth
        const x2 = ax + tx * Math.min(len, t + 3);
        const z2 = az + tz * Math.min(len, t + 3);
        const y = terrainAt(x, z);
        const y2 = terrainAt(x2, z2);
        posts.box(x - 0.05, y - 0.2, z - 0.05, x + 0.05, y + FENCE_H, z + 0.05);
        // which way is out (the snow drifts against that side)
        const mx = (x + x2) / 2;
        const mz = (z + z2) / 2;
        const out = insideFence(mx - tz * 2, mz + tx * 2) ? -1 : 1;
        const ox = -tz * out;
        const oz = tx * out;
        const top = FENCE_H - 0.05;
        mesh.quad(
          [x, y + 0.05, z],
          [x2, y2 + 0.05, z2],
          [x2, y2 + top, z2],
          [x, y + top, z],
          [-tz, 0, tx],
          [
            [0, 0],
            [3, 0],
            [3, top],
            [0, top],
          ],
        );
        // the top rail
        beam(posts, [x, y + top, z], [x2, y2 + top, z2], 0.06, 0x5d6268, true);
        // snow caught on the mesh's foot, following the ground (the weather's: out of the ground)
        posts.color(0xf4f7fa).snow(
          (p) => smoothAt(p[0], p[2], AT.drift[0], AT.drift[1]) + BURIED,
          (p) => p[1] - (terrainAt(p[0], p[2]) - 0.5),
        );
        face(posts, [x, y - 0.05, z], [x2, y2 - 0.05, z2], [x2, y2 + 0.32, z2], [x, y + 0.38, z], [ox, 0, oz]);
        face(
          posts,
          [x, y + 0.38, z],
          [x2, y2 + 0.32, z2],
          [x2 + ox * 0.6, y2 - 0.05, z2 + oz * 0.6],
          [x + ox * 0.6, y - 0.05, z + oz * 0.6],
          [ox, 1, oz],
        );
        face(posts, [x, y - 0.05, z], [x2, y2 - 0.05, z2], [x2, y2 + 0.25, z2], [x, y + 0.3, z], [-ox, 0, -oz]);
        face(
          posts,
          [x, y + 0.3, z],
          [x2, y2 + 0.25, z2],
          [x2 - ox * 0.45, y2 - 0.05, z2 - oz * 0.45],
          [x - ox * 0.45, y - 0.05, z - oz * 0.45],
          [-ox, 1, -oz],
        );
        posts.snow(null).color(0x5d6268);
        if (++n % 20 === 7)
          this.signBoard(
            "PRIVATE PROPERTY\nNO TRESPASSING",
            x + tz * 0.2 + tx * 1.5,
            z - tx * 0.2 + tz * 1.5,
            Math.atan2(-tz, tx) + Math.PI,
            1.2,
            0.6,
            0.35,
            "#e9e6dc",
            "#8b2a22",
          );
      }
    }
    if (!posts.empty) this.add(posts.build(), this.lambert());
    if (!mesh.empty) {
      const m = this.keep(litMaterial({ map: chain, transparent: true, alphaTest: 0.35, side: DoubleSide }));
      this.add(mesh.build(), m, "cast");
    }
  }

  // ── the tower, the statue, the bench, the road's end ──
  private landmarks() {
    if (this.near(TOWER.x, TOWER.z, 60)) {
      // the water tower: four legs splayed out from its foot (inside the ring nobody walks in)
      // to under the tank, braced in X at three levels, a riser up the middle, a ladder, a
      // walkway round the tank with its rail, the tank and its roof under snow, the beacon
      const { x: tx, z: tz } = TOWER;
      const y = terrainAt(tx, tz);
      const g = new G();
      const steel = 0x8e959c;
      const leg = (k: number, yy: number): V => {
        const a = Math.PI / 4 + (k * Math.PI) / 2;
        const r = 2.3 + ((yy - y) / 24) * 2.6;
        return [tx + Math.cos(a) * r, yy, tz + Math.sin(a) * r];
      };
      for (let k = 0; k < 4; k++) {
        beam(g, leg(k, y), leg(k, y + 24.2), 0.5, steel);
        g.color(0x9a9690).box(
          leg(k, y)[0] - 0.5,
          y - 0.3,
          leg(k, y)[2] - 0.5,
          leg(k, y)[0] + 0.5,
          y + 0.35,
          leg(k, y)[2] + 0.5,
        );
        for (const [y0, y1] of [
          [y + 1, y + 8],
          [y + 8, y + 16],
          [y + 16, y + 24],
        ]) {
          beam(g, leg(k, y0), leg(k + 1, y1), 0.12, 0x6f767d);
          beam(g, leg(k, y1), leg(k + 1, y0), 0.12, 0x6f767d);
          beam(g, leg(k, y1), leg(k + 1, y1), 0.2, steel, true);
        }
      }
      beam(g, [tx, y, tz], [tx, y + 24.5, tz], 0.9, 0x7d848b);
      // the ladder up the south leg (the gate's side)
      {
        const p0 = leg(0, y + 0.3);
        const p1 = leg(0, y + 24);
        for (const o of [-0.25, 0.25])
          beam(g, [p0[0] + o, p0[1], p0[2] + 0.45], [p1[0] + o, p1[1], p1[2] + 0.45], 0.05, 0x5d6268);
        for (let t = 0.02; t < 1; t += 0.03) {
          const p: V = [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, p0[2] + (p1[2] - p0[2]) * t + 0.45];
          beam(g, [p[0] - 0.25, p[1], p[2]], [p[0] + 0.25, p[1], p[2]], 0.04, 0x5d6268);
        }
      }
      this.add(g.build(), this.lambert());
      const tank: BufferGeometry[] = [];
      tank.push(place(tinted(new CylinderGeometry(6.6, 4.4, 2.6, 24, 1).translate(0, 25.6, 0), 0xc9ced3), tx, y, tz)); // its bowl
      tank.push(place(tinted(new CylinderGeometry(6.6, 6.6, 6.4, 24, 3).translate(0, 30.1, 0), 0xdadde0), tx, y, tz));
      tank.push(place(tinted(new CylinderGeometry(6.65, 6.65, 0.35, 24).translate(0, 28.2, 0), 0xb9bec4), tx, y, tz)); // seams
      tank.push(place(tinted(new CylinderGeometry(6.65, 6.65, 0.35, 24).translate(0, 31.4, 0), 0xb9bec4), tx, y, tz));
      tank.push(place(tinted(new ConeGeometry(7.1, 3.6, 24, 1).translate(0, 35.1, 0), 0xb4b9bf), tx, y, tz));
      tank.push(
        place(
          tagged(
            tinted(new ConeGeometry(7.15, 3.65, 24, 1, true, 0, Math.PI * 2).translate(0, 35.2, 0), 0xf2f5f8),
            atOf("roof", tx, tz),
            (x, yy, z) => Math.max(0, yy - (36.9 - (3.6 * Math.hypot(x, z)) / 7.1) + 0.03),
          ),
          tx,
          y,
          tz,
        ),
      );
      tank.push(place(tinted(new CylinderGeometry(0.35, 0.35, 1.6, 8).translate(0, 37.6, 0), 0x8e959c), tx, y, tz));
      // the walkway round the bowl and its rail
      tank.push(
        place(tinted(new CylinderGeometry(7.6, 7.6, 0.18, 28, 1, false).translate(0, 26.9, 0), 0x6f767d), tx, y, tz),
      );
      tank.push(
        place(
          tinted(new CylinderGeometry(7.55, 7.55, 0.08, 28).translate(0, 27.03, 0), 0xf2f5f8, atOf("cap", tx, tz)),
          tx,
          y,
          tz,
        ),
      );
      tank.push(
        place(tinted(new CylinderGeometry(7.6, 7.6, 0.06, 28, 1, true).translate(0, 28.0, 0), 0x5d6268), tx, y, tz),
      );
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 14)
        tank.push(
          place(
            tinted(new BoxGeometry(0.05, 1, 0.05).translate(0, 27.5, 0), 0x5d6268),
            tx + Math.cos(a) * 7.58,
            y,
            tz + Math.sin(a) * 7.58,
          ),
        );
      this.add(mergeGeometries(tank, false), this.lambert());
      for (const t of tank) t.dispose();
      // the beacon: it blinks (tick)
      const beacon = this.keep(
        new MeshBasicMaterial({ color: 0xff2a1a, toneMapped: false, transparent: true, opacity: 0 }),
      );
      const bm = new Mesh(this.keep(new SphereGeometry(0.5, 10, 8)), beacon);
      bm.position.set(tx, y + 38.7, tz);
      this.root.add(bm);
      const halo = new Sprite(
        this.keep(
          new SpriteMaterial({
            map: this.ts.glow,
            color: 0xff3a2a,
            blending: AdditiveBlending,
            depthWrite: false,
            transparent: true,
            opacity: 0,
          }),
        ),
      );
      halo.position.copy(bm.position);
      halo.scale.setScalar(6);
      this.root.add(halo);
      this.beacon = { m: beacon, halo: halo.material, sprite: halo };
      // its fence: chain-link between posts, a gate to the south
      const chain = this.keep(tex(chainCanvas(this.T)));
      const posts = new G().color(0x5d6268);
      const mesh = new G().color(0xffffff);
      const step = Math.PI / 12;
      for (let a = 0; a < Math.PI * 2 - 1e-6; a += step) {
        const P = (an: number): V => [
          tx + Math.cos(an) * 9,
          terrainAt(tx + Math.cos(an) * 9, tz + Math.sin(an) * 9),
          tz + Math.sin(an) * 9,
        ];
        const p = P(a);
        const q = P(a + step);
        posts.box(p[0] - 0.05, p[1] - 0.2, p[2] - 0.05, p[0] + 0.05, p[1] + 2, p[2] + 0.05);
        // (the gap to the south: x within 1.5 of the middle, z past it)
        if ((p[2] > tz && Math.abs(p[0] - tx) < 1.6) || (q[2] > tz && Math.abs(q[0] - tx) < 1.6)) continue;
        const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
        mesh.quad(
          [p[0], p[1] + 0.05, p[2]],
          [q[0], q[1] + 0.05, q[2]],
          [q[0], q[1] + 1.9, q[2]],
          [p[0], p[1] + 1.9, p[2]],
          [Math.cos(a), 0, Math.sin(a)],
          [
            [0, 0],
            [L, 0],
            [L, 1.9],
            [0, 1.9],
          ],
        );
        beam(posts, [p[0], p[1] + 1.95, p[2]], [q[0], q[1] + 1.95, q[2]], 0.06, 0x5d6268, true);
      }
      this.add(posts.build(), this.lambert());
      this.add(
        mesh.build(),
        this.keep(litMaterial({ map: chain, transparent: true, alphaTest: 0.35, side: DoubleSide })),
        "cast",
      );
      this.signBoard("DANGER\nNO CLIMBING", tx + 2.2, tz + 9.15, 0, 1.2, 0.7, 0.9, "#e9e6dc", "#8b2a22", false, false);
    }
    if (this.near(STATUE.x, STATUE.z, 40)) {
      // the plaza paved in slabs (the joints between them dark), snow along its edges; the
      // pedestal in three steps with a cornice and a bronze plaque; the founder in his long
      // coat and hat, pointing the way, green where the weather's had him, snow on him
      const y = groundAt(STATUE.x, STATUE.z);
      const p = new G();
      const rp = groundsRng(4242);
      p.color(0x6f6c66).quad(
        [PLAZA.x0, y + 0.05, PLAZA.z0],
        [PLAZA.x1, y + 0.05, PLAZA.z0],
        [PLAZA.x1, y + 0.05, PLAZA.z1],
        [PLAZA.x0, y + 0.05, PLAZA.z1],
        [0, 1, 0],
      );
      for (let x = PLAZA.x0; x < PLAZA.x1; x += 2)
        for (let z = PLAZA.z0; z < PLAZA.z1; z += 2) {
          const v = rp();
          // (a paler flag now and then, more towards the edges: they were snowed over — the snow's
          // the weather's now, docs/plan/65)
          const edge = Math.min(x - PLAZA.x0, PLAZA.x1 - x - 2, z - PLAZA.z0, PLAZA.z1 - z - 2);
          const pale = rp() < (edge < 3 ? 0.55 : 0.12);
          p.color(pale ? 0xc6c2ba : v < 0.33 ? 0xb4b0a8 : v < 0.66 ? 0xbcb8b0 : 0xa9a59d).quad(
            [x + 0.05, y + 0.07, z + 0.05],
            [x + 1.95, y + 0.07, z + 0.05],
            [x + 1.95, y + 0.07, z + 1.95],
            [x + 0.05, y + 0.07, z + 1.95],
            [0, 1, 0],
          );
        }
      const X = STATUE.x;
      const Z = STATUE.z;
      p.color(0x8f8b83).box(X - 2.4, y, Z - 2.4, X + 2.4, y + 0.3, Z + 2.4);
      p.color(0x97938b).box(X - 2.0, y + 0.3, Z - 2.0, X + 2.0, y + 0.6, Z + 2.0);
      p.color(0x9d988f).box(X - 1.4, y + 0.6, Z - 1.4, X + 1.4, y + 2.9, Z + 1.4);
      p.color(0xa8a39a).box(X - 1.6, y + 2.9, Z - 1.6, X + 1.6, y + 3.2, Z + 1.6);
      p.color(0x5f6b5a).box(X - 0.7, y + 1.3, Z - 1.42, X + 0.7, y + 2.1, Z - 1.38); // the plaque (north, to the street)
      flatSnow(p, X - 2.35, Z - 2.35, X + 2.35, Z + 2.35, y + 0.3, 0.12, rp);
      flatSnow(p, X - 1.55, Z - 1.55, X + 1.55, Z + 1.55, y + 3.2, 0.18, rp);
      // (a paved square: trodden and swept, a way to the snow — wx3d.ts)
      this.add(p.build(), this.lambert(0xffffff, undefined, true, "way"), "both");
      const bronze = 0x47423a;
      const verd = 0x5f7a6c;
      const fig: BufferGeometry[] = [
        tinted(new BoxGeometry(0.3, 0.14, 0.18).translate(0.06, 0.07, 0.17), bronze), // his shoes
        tinted(new BoxGeometry(0.3, 0.14, 0.18).translate(0.06, 0.07, -0.17), bronze),
        tinted(new CylinderGeometry(0.12, 0.13, 0.8, 8).translate(0, 0.54, 0.16), bronze),
        tinted(new CylinderGeometry(0.12, 0.13, 0.8, 8).translate(0, 0.54, -0.16), bronze),
        tinted(new CylinderGeometry(0.42, 0.62, 1.8, 12, 1, true).translate(0, 1.45, 0), bronze), // the long coat
        tinted(new CylinderGeometry(0.4, 0.42, 0.65, 12).translate(0, 2.68, 0), bronze),
        tinted(new CylinderGeometry(0.43, 0.43, 0.14, 12).translate(0, 3.05, 0), verd), // the collar
        tinted(new CylinderGeometry(0.13, 0.15, 0.22, 8).translate(0, 3.17, 0), bronze),
        tinted(new SphereGeometry(0.28, 12, 9).translate(0, 3.42, 0), bronze),
        tinted(new CylinderGeometry(0.46, 0.46, 0.05, 14).translate(0, 3.6, 0), verd), // the hat's brim
        tinted(new CylinderGeometry(0.25, 0.28, 0.32, 12).translate(0, 3.78, 0), verd),
        // the arm, out and up the way he points; the hand
        tinted(new CylinderGeometry(0.1, 0.13, 1.25, 7).rotateZ(-1.15).translate(0.6, 3.05, -0.38), verd),
        tinted(new SphereGeometry(0.09, 7, 5).translate(1.17, 3.33, -0.38), bronze),
        // the other at his side, a hat-less hand on a cane
        tinted(new CylinderGeometry(0.1, 0.13, 1.05, 7).rotateZ(0.12).translate(-0.06, 2.4, 0.46), bronze),
        tinted(new CylinderGeometry(0.035, 0.035, 1.9, 6).rotateZ(0.12).translate(-0.12, 0.95, 0.52), 0x2f2c27),
        // snow: on his hat, his shoulders, his arm
        tinted(new CylinderGeometry(0.24, 0.26, 0.07, 12).translate(0, 3.97, 0), SNOW, 0.32),
        tinted(new CylinderGeometry(0.47, 0.47, 0.04, 14, 1, true).translate(0, 3.645, 0), SNOW, 0.36),
        tinted(new CylinderGeometry(0.44, 0.44, 0.05, 12).translate(0, 3.12, 0), SNOW, 0.4),
        tinted(new BoxGeometry(0.9, 0.04, 0.14).rotateZ(0.42).translate(0.6, 3.21, -0.38), SNOW, 0.44),
      ];
      this.add(place(mergeGeometries(fig, false), STATUE.x, y + 3.2, STATUE.z, Math.PI / 2, 1.05), this.lambert());
      for (const f of fig) f.dispose();
    }
    if (this.near(BENCH.x, BENCH.z, 20)) {
      const y = groundAt(BENCH.x, BENCH.z);
      const b = new G();
      b.color(0x5a4636);
      for (const dz of [0, 0.22, 0.44])
        b.box(BENCH.x - 1, y + 0.45, BENCH.z + dz, BENCH.x + 1, y + 0.52, BENCH.z + dz + 0.16);
      for (const dy of [0.7, 0.9])
        b.box(BENCH.x - 1, y + dy, BENCH.z - 0.06, BENCH.x + 1, y + dy + 0.12, BENCH.z + 0.04);
      b.color(0x2a2e33);
      for (const dx of [-0.85, 0.85])
        b.box(BENCH.x + dx - 0.05, y, BENCH.z - 0.05, BENCH.x + dx + 0.05, y + 1.0, BENCH.z + 0.6);
      snowBox(b.color(0xf4f7fa), BENCH.x - 1, y + 0.52, BENCH.z, BENCH.x + 1, y + 0.62, BENCH.z + 0.6);
      this.add(b.build(), this.lambert());
    }
    if (!LONG_ROAD && this.near(ROAD_CLOSED.x, ROAD_CLOSED.z, 30)) {
      const y = groundAt(ROAD_CLOSED.x, ROAD_CLOSED.z);
      // two sawhorse barricades across the road: striped boards on A-frame legs, a lamp on each
      const g = new G();
      const X = ROAD_CLOSED.x;
      for (const zc of [ROAD_CLOSED.z - 4.6, ROAD_CLOSED.z, ROAD_CLOSED.z + 4.6]) {
        for (const dz of [-1.9, 1.9])
          for (const dx of [-0.35, 0.35]) beam(g, [X, y + 1.25, zc + dz], [X + dx, y, zc + dz], 0.08, 0xe9e6dc);
        for (const yy of [0.55, 1.05])
          for (let k = 0; k < 8; k++)
            g.color(k % 2 ? 0xf2f2f2 : 0xc8322a).box(
              X - 0.2,
              y + yy,
              zc - 2.2 + k * 0.55,
              X - 0.16,
              y + yy + 0.22,
              zc - 1.65 + k * 0.55,
            );
        snowBox(g.color(SNOW), X - 0.22, y + 1.27, zc - 2.2, X - 0.14, y + 1.31, zc + 2.2);
        g.color(0x2a2e33).box(X - 0.25, y + 1.27, zc + 1.7, X - 0.1, y + 1.47, zc + 1.9);
      }
      this.add(g.build(), this.lambert());
      const lamps = new G().color(0xffffff);
      for (const zc of [ROAD_CLOSED.z - 4.6, ROAD_CLOSED.z, ROAD_CLOSED.z + 4.6])
        lamps.box(X - 0.27, y + 1.47, zc + 1.72, X - 0.08, y + 1.62, zc + 1.88);
      this.add(
        lamps.build(),
        this.glows(this.keep(litMaterial({ color: 0x5a4014, emissive: 0xffb02a, emissiveIntensity: 0 })), 1.2, "lamp"),
        "none",
      );
      const drift = tinted(
        new SphereGeometry(1, 12, 7).scale(4, 1.8, 7),
        0xf4f7fa,
        atOf("drift", ROAD_CLOSED.x + 5, ROAD_CLOSED.z),
      );
      this.add(place(drift, ROAD_CLOSED.x + 5, y - 0.3, ROAD_CLOSED.z), this.lambert());
      this.signBoard(
        "ROAD CLOSED",
        ROAD_CLOSED.x - 0.6,
        ROAD_CLOSED.z,
        Math.PI / 2,
        2.4,
        0.7,
        1.3,
        "#f2f2ee",
        "#a5281c",
      );
    }
  }

  // ── what lines the long road (shared grounds.ts longDressIn — docs/plan/69, L3): guard rails over
  // its drops, reflector posts, snow poles, km markers, its signs — what's this part's ──
  private longDress() {
    // (the chunks to look in: a piece's, a district's, or — the rest's — those the road passes in its circle)
    const keys = new Set<string>();
    const q = this.piece ?? this.o.own;
    if (q) {
      for (let cz = Math.floor((q.z0 - 4) / CHUNK); cz * CHUNK < q.z1 + 4; cz++)
        for (let cx = Math.floor((q.x0 - 4) / CHUNK); cx * CHUNK < q.x1 + 4; cx++) keys.add(`${cx},${cz}`);
    } else
      for (let i = 0; i < SPINE.length; i += 8)
        if (this.near(SPINE[i][0], SPINE[i][1], 40))
          keys.add(`${Math.floor(SPINE[i][0] / CHUNK)},${Math.floor(SPINE[i][1] / CHUNK)}`);
    const g = new G();
    for (const k of keys) {
      const [cx, cz] = k.split(",").map(Number);
      for (const d of longDressIn(cx, cz)) {
        if (!this.near(d.x, d.z)) continue;
        if (d.kind === "rail" && d.bx !== undefined && d.bz !== undefined) {
          const by = d.by ?? d.y;
          // the W-beam on its post
          beam(g, [d.x, d.y + 0.72, d.z], [d.bx, by + 0.72, d.bz], 0.3, 0xc9ced3);
          beam(g, [d.x, d.y - 0.5, d.z], [d.x, d.y + 0.78, d.z], 0.1, 0x6f757c);
        } else if (d.kind === "post") {
          g.color(0xf2f2ee).box(d.x - 0.06, d.y - 0.1, d.z - 0.06, d.x + 0.06, d.y + 1.0, d.z + 0.06);
          g.color(0x22262b).box(d.x - 0.065, d.y + 0.72, d.z - 0.065, d.x + 0.065, d.y + 0.86, d.z + 0.065);
          g.color(0xff8a1c).box(d.x - 0.066, d.y + 0.88, d.z - 0.066, d.x + 0.066, d.y + 0.95, d.z + 0.066);
        } else if (d.kind === "pole") {
          for (let k2 = 0; k2 < 5; k2++)
            g.color(k2 % 2 ? 0x22262b : 0xff6a14).box(
              d.x - 0.04,
              d.y - 0.1 + k2 * 0.5,
              d.z - 0.04,
              d.x + 0.04,
              d.y + 0.4 + k2 * 0.5,
              d.z + 0.04,
            );
        } else if (d.kind === "km" && d.text)
          this.signBoard(d.text.join("\n"), d.x, d.z, d.ry, 0.45, 0.55, 1.1, d.bg, d.fg, false, true);
        else if (d.kind === "sign" && d.text)
          this.signBoard(d.text.join("\n"), d.x, d.z, d.ry, 2.6, 1.3, 1.4, d.bg, d.fg, false, true);
      }
    }
    this.longPlaces(g);
    if (!g.empty) this.add(g.build(), this.lambert());
  }
  // the long road's places' own (docs/plan/69, L7): the rest stop's picnic tables and fire pit, the
  // lookout's deck out towards the lake and its coin binoculars, the jetty and its rowing boat
  private longPlaces(g: G) {
    const WOOD = 0x8a6a4a;
    const DARK = 0x4a3a2c;
    const [rx, rz] = padAt(PADS[0]);
    if (this.near(rx, rz)) {
      const y = groundAt(rx, rz);
      for (const [dx, dz] of [
        [-12, 2],
        [-4, 6],
        [5, 4],
      ]) {
        const x = rx + dx;
        const z = rz + dz;
        g.color(WOOD).box(x - 1, y + 0.72, z - 0.45, x + 1, y + 0.78, z + 0.45);
        for (const s of [-1, 1])
          g.color(WOOD).box(x - 1, y + 0.42, z + s * 0.8 - 0.14, x + 1, y + 0.47, z + s * 0.8 + 0.14);
        for (const s of [-0.8, 0.8]) g.color(DARK).box(x + s - 0.05, y, z - 0.5, x + s + 0.05, y + 0.72, z + 0.5);
      }
      // the fire pit: a ring of stones
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const x = rx + 2 + Math.cos(a) * 0.9;
        const z = rz - 4 + Math.sin(a) * 0.9;
        g.color(0x6f6a66).box(x - 0.18, y, z - 0.18, x + 0.18, y + 0.26, z + 0.18);
      }
    }
    // the lookout's deck: from its pad out over the drop past its edge, towards the lake (shared
    // LOOKOUT_DECK: its planks solid as drawn), its rails; the binoculars at its end
    const D = LOOKOUT_DECK;
    if (this.near(D.x, D.z, D.a1)) {
      const y = D.top - 0.1;
      const P = (a: number, b: number, up: number): V => [D.x + D.dx * a - D.dz * b, y + up, D.z + D.dz * a + D.dx * b];
      const H = D.half;
      for (let a = D.a0; a < D.a1; a += 1.2) beam(g, P(a, -H, 0), P(a, H, 0), 0.18, WOOD);
      // (its joists under the planks, along it)
      for (const b of [-H + 0.4, -1.3, 1.3, H - 0.4]) beam(g, P(D.a0, b, -0.2), P(D.a1, b, -0.2), 0.16, DARK);
      for (const b of [-H, H]) beam(g, P(D.a0, b, 1.0), P(D.a1, b, 1.0), 0.08, DARK);
      beam(g, P(D.a1, -H, 1.0), P(D.a1, H, 1.0), 0.08, DARK);
      // its posts, down to the ground under it (the further, the longer: over the drop)
      for (let a = D.a0; a <= D.a1 + 0.01; a += 4)
        for (const b of [-H, H]) {
          const [x, , z] = P(a, b, 0);
          beam(g, [x, groundAt(x, z) - 0.5, z], P(a, b, 1.0), 0.14, DARK);
        }
      beam(g, P(D.a1 - 1.5, 0, 0.1), P(D.a1 - 1.5, 0, 1.25), 0.1, 0x3a3f45);
      beam(g, P(D.a1 - 1.7, 0, 1.3), P(D.a1 - 1.2, 0, 1.3), 0.26, 0x2f6f5a);
    }
    const J = SHORE.jetty;
    if (this.near(J.x, J.z0)) {
      const y = LAKE.level + 0.5;
      for (let z = J.z0; z > J.z1; z -= 1.2) g.color(WOOD).box(J.x - 1.2, y, z - 0.55, J.x + 1.2, y + 0.12, z + 0.55);
      for (let z = J.z0; z >= J.z1; z -= 4)
        for (const s of [-1.1, 1.1])
          g.color(DARK).box(J.x + s - 0.08, y - 3, z - 0.08, J.x + s + 0.08, y + 0.1, z + 0.08);
      // the rowing boat, tied up beside it
      g.color(0x8c2f24).box(J.x + 2.2, LAKE.level - 0.1, J.z1 + 3, J.x + 3.4, LAKE.level + 0.4, J.z1 + 7.4);
    }
  }

  // ── the town: its street furniture (its parked cars are cars like the lot's: world/car/cars.ts) ──
  private town() {
    if (!this.near(420, -405, 160)) return;
    // the street furniture (shared STREET: it stands in the way)
    const parts = streetGeometry(STREET);
    this.add(mergeGeometries(parts, false), this.lambert());
    for (const p of parts) p.dispose();
    // a sign's words (god mode's signs: docs/plan/53-the-god-mode.md), its own picture each
    for (const t of STREET) {
      if (t.kind !== "sign" || !t.text || !this.near(t.x, t.z, 10)) continue;
      const faces = signFaces(t);
      const m = this.keep(
        litMaterial({
          map: this.keep(tex(signCanvas(this.T, t.text, 512, 205, "#3e2f24", "#efe7d4"), false)),
        }),
      );
      this.add(mergeGeometries(faces, false), m, "none");
      for (const f of faces) f.dispose();
    }
    // (plan 150) the ATMs' lit screens (always on) and their backlit names (brighter at night): one picture each, kept
    const atms = STREET.filter((t) => t.kind === "atm" && this.near(t.x, t.z, 40)).map(atmFaces);
    if (atms.length) {
      const scr = this.keep(tex(atmCanvas(this.T, "screen"), false));
      const top = this.keep(tex(atmCanvas(this.T, "top"), false));
      const screens = atms.map((a) => a.screen);
      const tops = atms.map((a) => a.top);
      this.add(
        mergeGeometries(screens, false),
        this.keep(litMaterial({ map: scr, emissive: 0xffffff, emissiveMap: scr, emissiveIntensity: 0.85 })),
        "none",
      );
      this.add(
        mergeGeometries(tops, false),
        this.glows(
          this.keep(litMaterial({ map: top, emissive: 0xffffff, emissiveMap: top, emissiveIntensity: 0 })),
          0.9,
          "sign",
        ),
        "none",
      );
      for (const g of [...screens, ...tops]) g.dispose();
    }
    // (plan 150 F4a) the teller's window's name on its fascia: the same bank, the same backlit green
    const tellers = STREET.filter((t) => t.kind === "teller" && this.near(t.x, t.z, 40)).map(tellerSign);
    if (tellers.length) {
      const name = this.keep(tex(atmCanvas(this.T, "teller"), false));
      this.add(
        mergeGeometries(tellers, false),
        this.glows(
          this.keep(litMaterial({ map: name, emissive: 0xffffff, emissiveMap: name, emissiveIntensity: 0 })),
          0.9,
          "sign",
        ),
        "none",
      );
      for (const g of tellers) g.dispose();
    }
  }

  // ── far ridges and mountains: the one painted thing (beyond everything you can reach) ──
  // (past the day's fog, as they always were — but the morning's takes them: fog3d.ts)
  // (snowy as the snow lies; dark green hills without it — docs/plan/65, W3: the approved mock's)
  readonly ridgeMat = ridgeMaterial();
  private ridges() {
    this.keep(this.ridgeMat);
    const g = new G();
    const L = landBounds();
    const cx = (L.x0 + L.x1) / 2;
    const cz = (L.z0 + L.z1) / 2;
    const r = groundsRng(1717);
    for (const [R, hMin, hMax, shade] of [
      [1500, 90, 220, 0.62],
      [1150, 50, 130, 0.78],
    ] as const) {
      const n = 220;
      let h0: number = hMin;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const h1 = Math.max(hMin, Math.min(hMax, h0 + (r() - 0.5) * (hMax - hMin) * 0.45));
        const P = (a: number, y: number): V => [cx + Math.cos(a) * R, y, cz + Math.sin(a) * R];
        g.color(new Color(shade, shade, shade + 0.04).getHex());
        g.quad(P(a0, -20), P(a1, -20), P(a1, h1), P(a0, h0), [-Math.cos(a0), 0, -Math.sin(a0)]);
        h0 = h1;
      }
    }
    const m = new Mesh(g.build(), this.ridgeMat);
    this.keep(m.geometry);
    m.renderOrder = -1;
    this.root.add(m);
  }

  /** (plan 163 phase 1, F2 c) Pieces hidden or shown on their own after they're made (a skate park's stand-ins, gone
   *  when its model's in): never merged. A building's storeys cut while you're inside (`cuts`) are kept too. */
  private unmerged = new Set<Object3D>();
  /** (plan 163 phase 1) This one made: its still pieces drawn merged, a material at a time — a step a job (the stream's,
   *  after the frames). Town's were ~1,000 draws of ~1k triangles each, a draw a piece.
   *  - each building's pieces (`cuts`: gone together while you're inside it) merged among themselves, and those
   *    merged meshes its pieces from then on;
   *  - a district's other pieces by GROUNDS_CELL m squares (each still culled on its own) — the rest's circle's are
   *    handed on to the next one made after an edit (its ways, its kept steps, its water), so left as they are.
   *  What an edit changes is made again whole, so nothing merged is changed in place. Null: the kart park (merged
   *  as it's made), or merging's off (`?groundsmerge=off`). The merged geometries go with this one. */
  mergeSteps(): { readonly cells: number; step(): boolean } | null {
    if (this.o.part === "kart" || !GROUNDS_MERGE) return null;
    const own = new Set<Material>(this.night.map((n) => n.m));
    const jobs: (() => ReturnType<typeof mergeDeepSteps>)[] = [];
    for (const c of this.cuts.values())
      jobs.push(() => {
        const s = mergeDeepSteps(this.root, (o) => this.unmerged.has(o), 1e6, own, c.parts);
        return {
          cells: s.cells,
          step: () => {
            const r = s.step();
            if (r) c.parts = [...c.parts.filter((p) => p.parent), ...r.meshes];
            return r;
          },
        };
      });
    // (a building's levels — near, far — each merged on its own: what's in an LOD is drawn by it, a level at a time)
    const lods = new Set<LOD>();
    const lodsIn = (o: Object3D) =>
      o.traverse((x) => {
        if ((x as LOD).isLOD) lods.add(x as LOD);
      });
    if (this.o.part === "district") lodsIn(this.root);
    else for (const c of this.cuts.values()) for (const p of c.parts) lodsIn(p);
    for (const l of lods)
      for (const lv of l.levels) jobs.push(() => mergeDeepSteps(lv.object, (o) => this.unmerged.has(o), 1e6, own));
    if (this.o.part === "district")
      jobs.push(() => {
        const keep = new Set<Object3D>(this.unmerged);
        for (const c of this.cuts.values()) for (const p of c.parts) keep.add(p);
        return mergeDeepSteps(this.root, (o) => keep.has(o), GROUNDS_CELL, own);
      });
    let now: ReturnType<typeof mergeDeepSteps> | null = null;
    return {
      cells: jobs.length,
      step: () => {
        for (;;) {
          if (!this.root.parent) return true;
          if (!now) {
            const j = jobs.shift();
            if (!j) return true;
            now = j();
          }
          const r = now.step();
          if (!r) {
            now = null;
            continue;
          }
          for (const m of r.meshes) this.disposables.push(m.geometry);
          this.merged += r.used;
          return false;
        }
      },
    };
  }
  /** how many pieces went into merged meshes (the census) */
  merged = 0;

  dispose() {
    for (const c of this.kitCells.values()) for (const g of c.geos) g.dispose();
    this.kitCells.clear();
    this.occluders.clear();
    this.showEnd();
    this.circuit?.dispose();
    for (const o of this.circuitGone) o.dispose();
    for (const made of this.circuitBuilds) for (const d of made) d.dispose();
    for (const d of this.disposables) if (!this.handed.has(d)) d.dispose();
    if (!this.o.shared) for (const d of this.sh.disp) d.dispose();
    this.root.removeFromParent();
  }
}

/** The chunks ("cx,cz") these objects are in: round their vertices (a few thousand of each mesh's), `PAD` m — on the
 *  Grounds' x, z, their place in a Grounds3's root. A group still empty (a model loading): 80 m round where it stands. */
const CELLS_PAD = 12;
function cellsOf(objects: Object3D[]): Set<string> {
  const out = new Set<string>();
  const v = new Vector3();
  const mark = (x: number, z: number, r: number) => {
    for (let cx = Math.floor((x - r) / CHUNK); cx <= Math.floor((x + r) / CHUNK); cx++)
      for (let cz = Math.floor((z - r) / CHUNK); cz <= Math.floor((z + r) / CHUNK); cz++) out.add(`${cx},${cz}`);
  };
  for (const o of objects) {
    o.updateMatrixWorld(true);
    const inv = o.parent ? o.parent.matrixWorld.clone().invert() : null;
    let any = false;
    o.traverse((c) => {
      const g = (c as { geometry?: BufferGeometry }).geometry;
      const pos = g?.getAttribute("position");
      if (!g || !pos) return;
      any = true;
      const m = c.matrixWorld.clone();
      if (inv) m.premultiply(inv);
      // (one instanced: its box, by its instances' — they're few, or set by the scene)
      if ((c as InstancedMesh).isInstancedMesh) {
        const im = c as InstancedMesh;
        im.computeBoundingBox();
        const b = im.boundingBox?.clone().applyMatrix4(m);
        if (b)
          for (let x = b.min.x; x <= b.max.x + CHUNK; x += CHUNK)
            for (let z = b.min.z; z <= b.max.z + CHUNK; z += CHUNK)
              mark(Math.min(x, b.max.x), Math.min(z, b.max.z), CELLS_PAD);
        return;
      }
      // (a small one: its box — a park's models are hundreds of meshes, their triangles 25 ms a look)
      if (!g.boundingBox) g.computeBoundingBox();
      const bb = g.boundingBox?.clone().applyMatrix4(m);
      if (bb && bb.max.x - bb.min.x < 64 && bb.max.z - bb.min.z < 64) {
        for (
          let cx = Math.floor((bb.min.x - CELLS_PAD) / CHUNK);
          cx <= Math.floor((bb.max.x + CELLS_PAD) / CHUNK);
          cx++
        )
          for (
            let cz = Math.floor((bb.min.z - CELLS_PAD) / CHUNK);
            cz <= Math.floor((bb.max.z + CELLS_PAD) / CHUNK);
            cz++
          )
            out.add(`${cx},${cz}`);
        return;
      }
      // (a long one — the fence, the river —: each triangle's own area, a big quad's middle too; a few thousand)
      const idx = g.getIndex();
      const n = idx ? idx.count : pos.count;
      const step = Math.max(1, Math.floor(n / 3 / 4000)) * 3;
      for (let t = 0; t + 2 < n; t += step) {
        let x0 = Number.POSITIVE_INFINITY;
        let z0 = Number.POSITIVE_INFINITY;
        let x1 = Number.NEGATIVE_INFINITY;
        let z1 = Number.NEGATIVE_INFINITY;
        for (let j = 0; j < 3; j++) {
          v.fromBufferAttribute(pos, idx ? idx.getX(t + j) : t + j).applyMatrix4(m);
          x0 = Math.min(x0, v.x);
          z0 = Math.min(z0, v.z);
          x1 = Math.max(x1, v.x);
          z1 = Math.max(z1, v.z);
        }
        for (let cx = Math.floor((x0 - CELLS_PAD) / CHUNK); cx <= Math.floor((x1 + CELLS_PAD) / CHUNK); cx++)
          for (let cz = Math.floor((z0 - CELLS_PAD) / CHUNK); cz <= Math.floor((z1 + CELLS_PAD) / CHUNK); cz++)
            out.add(`${cx},${cz}`);
      }
    });
    if (!any) mark(o.position.x, o.position.z, 80);
  }
  return out;
}
/** Whether any of these chunks (an edit's changed: "cx,cz") is one of `cells`. */
function touchedBy(chunks: ReadonlySet<string>, cells: ReadonlySet<string>): boolean {
  for (const k of chunks) if (cells.has(k)) return true;
  return false;
}
function ridgeMaterial(): MeshBasicMaterial {
  const m = Object.assign(new MeshBasicMaterial({ vertexColors: true }), { defines: { MF_MORNING_ONLY: "" } });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.wxSnow = wx.wxSnow;
    sh.uniforms.wxHaze = wx.wxHaze;
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float wxSnow;\nuniform float wxHaze;")
      // (the day's haze over them, as over the far woods in front: in the fog's colour, after it)
      .replace(
        "#include <fog_fragment>",
        "#include <fog_fragment>\n#ifdef USE_FOG\ngl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, wxHaze);\n#endif",
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  float l = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
  vec3 hill = vec3(0.071, 0.118, 0.105) * (0.55 + 0.9 * l);
  diffuseColor.rgb = mix(hill, diffuseColor.rgb, smoothstep(0.35, 0.8, wxSnow));
}`,
      );
  };
  m.customProgramCacheKey = () => "yutopia-ridges-wx";
  return m;
}

export type { P };

// ── a bridge (docs/plan/109-bridges.md): its sides, its deck's underside and edges, its piers or arches ──
const shade = (c: number, k: number) => {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * k));
  const gg = Math.min(255, Math.round(((c >> 8) & 255) * k));
  const bb = Math.min(255, Math.round((c & 255) * k));
  return (r << 16) | (gg << 8) | bb;
};
/** One bridge drawn into g (shared grounds.ts BRIDGES: what Jolt's solids are made of too — shapes/grounds.ts). */
export function drawBridge(g: G, br: Bridge): void {
  const { w, a, b, style, colour: col } = br;
  const L = w.line;
  const deck = (i: number): V => [L[i][0], w.h[i] + 0.05, L[i][1]];
  // (the way's side at sample i, `by` out from its line)
  const side = (i: number, s: number, by: number): V => {
    const [px, pz] = L[Math.max(a, i - 1)];
    const [qx, qz] = L[Math.min(b, i + 1)];
    const l = Math.hypot(qx - px, qz - pz) || 1;
    const p = deck(i);
    return [p[0] - ((qz - pz) / l) * s * by, p[1], p[2] + ((qx - px) / l) * s * by];
  };
  const under = style === "timber" ? 0x4a3b2e : style === "steel" ? 0x3d4247 : shade(col, 0.85);
  const piers = bridgePiers(br);
  // the sides
  if (br.rails === "truss") truss(g, deck(a), deck(b), w.w / 2 + 0.7, 5.2, 4, col);
  else if (br.rails === "railing")
    for (const s of [1, -1])
      for (let i = a; i < b; i += 3) {
        const j = Math.min(b, i + 3);
        railing(
          g,
          side(i, s, w.w / 2 + 0.2),
          side(j, s, w.w / 2 + 0.2),
          1.05,
          1.5,
          style === "timber" ? 0x5a4636 : col,
        );
      }
  else if (br.rails === "parapet")
    for (const s of [1, -1])
      for (let i = a; i < b; i += 4) {
        const p = side(i, s, w.w / 2 + 0.5);
        const q = side(Math.min(b, i + 4), s, w.w / 2 + 0.5);
        for (const y of [0.25, 0.7]) beam(g, [p[0], p[1] + y, p[2]], [q[0], q[1] + y, q[2]], 0.5, col);
      }
  // timber: a stringer either side under its deck
  if (style === "timber")
    for (const s of [1, -1])
      for (let i = a; i < b; i += 3) {
        const p = side(i, s, w.w / 2 + 0.2);
        const q = side(Math.min(b, i + 3), s, w.w / 2 + 0.2);
        beam(g, [p[0], p[1] - 0.3, p[2]], [q[0], q[1] - 0.3, q[2]], 0.32, 0x4a3b2e);
      }
  // the deck's underside and its edges seen from the side (a stone one's: its arches' spandrels, below)
  const o = w.w / 2 + 0.3;
  for (let i = a; i < b; i++) {
    const [ax, az] = L[i];
    const [bx, bz] = L[i + 1];
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / l;
    const nz = (bx - ax) / l;
    g.color(under);
    g.quad(
      [ax + nx * o, w.h[i] - 0.25, az + nz * o],
      [bx + nx * o, w.h[i + 1] - 0.25, bz + nz * o],
      [bx - nx * o, w.h[i + 1] - 0.25, bz - nz * o],
      [ax - nx * o, w.h[i] - 0.25, az - nz * o],
      [0, -1, 0],
    );
    if (style === "stone") continue;
    for (const s of [1, -1])
      face(
        g,
        [ax + nx * s * o, w.h[i] - 0.25, az + nz * s * o],
        [bx + nx * s * o, w.h[i + 1] - 0.25, bz + nz * s * o],
        [bx + nx * s * o, w.h[i + 1] + 0.06, bz + nz * s * o],
        [ax + nx * s * o, w.h[i] + 0.06, az + nz * s * o],
        [nx * s, 0, nz * s],
      );
  }
  // the piers (shared bridgePiers / pierSize: where Jolt's are)
  const { along, across } = pierSize(br);
  for (const k of piers) {
    const [x, z] = L[k];
    const land = terrainAt(x, z);
    const top = w.h[k] - 0.3;
    if (top - land < 0.6) continue;
    const [px, pz] = L[Math.max(a, k - 1)];
    const [qx, qz] = L[Math.min(b, k + 1)];
    const l = Math.hypot(qx - px, qz - pz) || 1;
    const ux = (qx - px) / l;
    const uz = (qz - pz) / l;
    const pc = style === "timber" ? 0x4a3b2e : style === "steel" ? 0x6a6f75 : shade(col, 0.9);
    turnedBox(g, x, z, ux, uz, along, across, land - 1, top, pc);
    if (style === "steel") {
      turnedBox(g, x, z, ux, uz, along + 0.3, across + 0.5, top - 0.35, top + 0.05, 0x7a7f85); // its cap
      // ice heaped against it upstream
      g.color(0xe6eef4);
      turnedBox(
        g,
        x - ux * (along + 0.15),
        z - uz * (along + 0.15),
        ux,
        uz,
        0.25,
        across + 0.2,
        land - 0.2,
        land + 0.5,
        0xe6eef4,
      );
    }
  }
  // stone: an arch either side of each pier, its spandrel walls from the deck down to the arch's curve, its soffit
  if (style === "stone") {
    const ends = [a, ...piers, b];
    for (let e = 0; e + 1 < ends.length; e++) {
      const i0 = ends[e];
      const i1 = ends[e + 1];
      if (i1 - i0 < 2) continue;
      const lo = Math.min(terrainAt(L[i0][0], L[i0][1]), terrainAt(L[i1][0], L[i1][1]));
      const crown = (w.h[i0] + w.h[i1]) / 2 - 0.9;
      const rise = Math.max(0.4, Math.min(crown - lo, (i1 - i0) * 0.45));
      const archY = (i: number) => crown - rise * (1 - Math.sin((Math.PI * (i - i0)) / (i1 - i0)));
      for (let i = i0; i < i1; i++) {
        const [ax, az] = L[i];
        const [bx, bz] = L[i + 1];
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const nx = -(bz - az) / l;
        const nz = (bx - ax) / l;
        const ya = archY(i);
        const yb = archY(i + 1);
        g.color(col);
        for (const s of [1, -1])
          face(
            g,
            [ax + nx * s * o, ya, az + nz * s * o],
            [bx + nx * s * o, yb, bz + nz * s * o],
            [bx + nx * s * o, w.h[i + 1] + 0.06, bz + nz * s * o],
            [ax + nx * s * o, w.h[i] + 0.06, az + nz * s * o],
            [nx * s, 0, nz * s],
          );
        g.color(shade(col, 0.7));
        g.quad(
          [ax + nx * o, ya, az + nz * o],
          [bx + nx * o, yb, bz + nz * o],
          [bx - nx * o, yb, bz - nz * o],
          [ax - nx * o, ya, az - nz * o],
          [0, -1, 0],
        );
      }
    }
  }
}
/** A box `along` × `across` (half-sizes) turned to (ux, uz), from y0 to y1 (its bottom left open). */
function turnedBox(
  g: G,
  x: number,
  z: number,
  ux: number,
  uz: number,
  along: number,
  across: number,
  y0: number,
  y1: number,
  col: number,
) {
  g.color(col);
  const vx = -uz;
  const vz = ux;
  const c = (sa: number, sb: number, y: number): V => [
    x + ux * along * sa + vx * across * sb,
    y,
    z + uz * along * sa + vz * across * sb,
  ];
  const sides: [number, number, number, number, V][] = [
    [1, -1, 1, 1, [ux, 0, uz]],
    [-1, 1, -1, -1, [-ux, 0, -uz]],
    [-1, 1, 1, 1, [vx, 0, vz]],
    [1, -1, -1, -1, [-vx, 0, -vz]],
  ];
  for (const [sa0, sb0, sa1, sb1, n] of sides)
    g.quad(c(sa0, sb0, y0), c(sa1, sb1, y0), c(sa1, sb1, y1), c(sa0, sb0, y1), n);
  g.quad(c(-1, -1, y1), c(1, -1, y1), c(1, 1, y1), c(-1, 1, y1), [0, 1, 0]);
}
