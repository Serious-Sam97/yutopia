// The builder's work (docs/plan/148-builder.md): wood from the trees (F1a — an axe fells a real tree, it falls, it's
// limbed into logs carried or hauled, the sawmill makes planks), building's costs (F2 — the user's: every option an
// admin setting on the Economy page, off by default), contracts on the town's plots and players' lots (F3a — everyone
// still builds their own lot), the hammer (F4a — a contract's pieces are ghosts till hammered, a builder's quicker),
// the sledgehammer (F5a — knocked down, some planks back), the stumps' regrowth (F6a — 3 days, a sapling first) and the
// builders' yard by the woods (F7a). The world-server decides all of it (features/builder.ts); the client draws.

import { BUILDERS_YARD, CROWN_REACH, PINE_H, pineVariant, type Tree, type TreeCut } from "./grounds.ts";
import type { BlueprintData, BlueprintThing } from "./blueprints.ts";
import type { WorldObjectDef } from "./catalog.ts";
import type { Economy } from "./jobs.ts";
import { isOpening } from "./openings.ts";
import type { StructOp } from "./structure/ops.ts";
import type { Floor, Roof, Slab, Structure, Wall, XY } from "./structure/types.ts";

export { BUILDERS_YARD };

// ── places (F7a) ─────────────────────────────────────────────────────────────
/** The foreman: at the site office's door, Main Street before him — the job's desk (jobs.ts builder's place). */
export const FOREMAN = { x: 295.5, y: -395.4, a: -Math.PI / 2, name: "Rui" } as const;
export const FOREMAN_ID = "builder:foreman";
/** The saw: before the sawmill's door, a log in, planks out (a 4 s act). */
export const SAW = { x: 295, y: -382.8, r: 2.4 } as const;
/** Where the yard's logs lie (dressing, and where an NPC crew's are set down). */
export const LOG_PILE = { x: 289.5, y: -386 } as const;
/** (phase 1) Hardware's counter, before its door on Main Street: bricks and glass. */
export const HARDWARE = { x: 475, y: -397.4, r: 2.6 } as const;
/** What Hardware hands over at once (free unless the shops' prices are on: Economy costs.shops — then each unit's §
 *  the build costs' `prices`). */
export const HARDWARE_SELLS = { bricks: 20, glass: 10 } as const;
/** (phase 1) The yard's tool rack, at the foreman's: a builder on duty takes the tools there. */
export const TOOL_RACK = { x: 293.2, y: -395.6, r: 2.4 } as const;

// ── tools and materials (phase 1) ────────────────────────────────────────────
export const TOOLS = ["axe", "hammer", "sledge"] as const;
export type Tool = (typeof TOOLS)[number];
export const isTool = (k: unknown): k is Tool => typeof k === "string" && (TOOLS as readonly string[]).includes(k);
export const MATERIALS = ["planks", "bricks", "glass"] as const;
export type Material = (typeof MATERIALS)[number];
/** A swing reaches this far from the one swinging (m, to a trunk's middle or a wall's line). */
export const TOOL_REACH = 2.4;
/** Swings no closer than this (ms: the act's own length). */
export const SWING_MS = 650;

// ── chopping (phase 2, F1a) ──────────────────────────────────────────────────
/** A tree's height and trunk (m) as its solid's (shapes/grounds.ts groundSolidsIn). */
export function treeSize(t: Tree): { h: number; r: number } {
  const sy = 0.9 + (t.s % 0.2);
  if (t.kind === "pine") return { h: PINE_H[pineVariant(t)] * 1.45 * t.s * sy, r: 0.3 * 1.45 * t.s };
  if (t.kind === "birch") return { h: 9 * t.s * sy, r: 0.17 * t.s };
  return { h: 2.4 * 1.7 * t.s * sy, r: 0.2 * 1.7 * t.s };
}
/** A sapling's or a tree's: how many swings fell it (a builder's rank swings harder: `CHOP_RANK`). */
export function hitsFor(t: Tree, rank = 0): number {
  const base = t.kind === "pine" ? 5 + t.s * 6 : t.kind === "birch" ? 3 + t.s * 4 : 3 + t.s * 3;
  return Math.max(2, Math.round(base / (CHOP_RANK[Math.max(0, Math.min(4, rank - 1))] ?? 1)));
}
/** By rank (1–5): a swing's worth. */
export const CHOP_RANK = [1, 1.15, 1.3, 1.45, 1.6] as const;
/** The logs a felled tree's limbed into (a sapling: none). */
export function logsOf(t: Tree): number {
  if (t.s <= SAPLING_MAX) return 0;
  return Math.max(1, Math.round(t.kind === "pine" ? 1 + t.s * 3 : t.kind === "birch" ? 1 + t.s * 2 : t.s * 2));
}
/** A tree this small is a sapling (no logs). */
export const SAPLING_MAX = 0.3;
/** A falling tree's time to the ground (ms): its line hurts whoever's under it till then. */
export const FALL_MS = 2200;
/** …then it lies this long before it's limbed into logs (ms). */
export const LIE_MS = 2500;
/** A falling tree's blow (health off) and its line's width each side (m). */
export const FALL_HURT = 40;
export const FALL_WIDE = 1.1;
/** Which way a tree falls: away from its feller (atan2 of z, x — the land's), a little off. */
export function fallYaw(t: { x: number; z: number }, fx: number, fz: number, wobble = 0): number {
  return Math.atan2(t.z - fz, t.x - fx) + wobble;
}
/** Whether (px, pz) is under a tree falling along `yaw` (its height's reach, its line's width). */
export function underFall(t: Tree, yaw: number, px: number, pz: number): boolean {
  const { h } = treeSize(t);
  const dx = px - t.x;
  const dz = pz - t.z;
  const along = dx * Math.cos(yaw) + dz * Math.sin(yaw);
  if (along < 0.3 || along > h) return false;
  const across = Math.abs(-dx * Math.sin(yaw) + dz * Math.cos(yaw));
  return across <= FALL_WIDE + (CROWN_REACH[t.kind] * t.s * along) / Math.max(1, h) / 3;
}
/** Where a felled tree's logs lie: along its fall line, a few metres apart from its foot. */
export function logSpots(t: Tree, yaw: number, n: number): { x: number; z: number }[] {
  const { h } = treeSize(t);
  const out: { x: number; z: number }[] = [];
  for (let k = 0; k < n; k++) {
    const d = 1.5 + ((k + 0.5) / Math.max(1, n)) * Math.max(1, h * 0.7);
    out.push({ x: t.x + Math.cos(yaw) * d, z: t.z + Math.sin(yaw) * d });
  }
  return out;
}

// ── the stumps' regrowth (F6a: 3 days, a sapling the third) ─────────────────
export const DAY_MS = 86_400_000;
/** A stump this long, then a sapling till REGROW_DAYS, then the tree again. */
export const STUMP_DAYS = 2;
export const REGROW_DAYS = 3;
/** What's where a tree was felled at `at`, `now` (null: grown again). `scale` speeds the days (tests). */
export function cutStage(at: number, now: number, scale = 1): TreeCut | null {
  const days = ((now - at) * scale) / DAY_MS;
  return days < STUMP_DAYS ? "stump" : days < REGROW_DAYS ? "sapling" : null;
}

// ── the sawmill (phase 3) ────────────────────────────────────────────────────
/** A log through the saw: this long (ms), these many planks. */
export const SAW_MS = 4000;
export const PLANKS_PER_LOG = 6;
/** XP: a tree felled, a log sawn, a piece hammered, a piece knocked down (contracts pay their own on top). */
export const XP = { fell: 4, saw: 2, piece: 1, smash: 1 } as const;

// ── costs (phase 4, F2: the Economy's `costs.build`) ─────────────────────────
export type Bill = Record<Material, number>;
export const NO_BILL: Bill = { planks: 0, bricks: 0, glass: 0 };
const addBill = (a: Bill, b: Bill, k = 1): Bill => ({
  planks: a.planks + b.planks * k,
  bricks: a.bricks + b.bricks * k,
  glass: a.glass + b.glass * k,
});
export const billTotal = (b: Bill): number => b.planks + b.bricks + b.glass;
const ringArea = (r: readonly XY[]): number => {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i];
    const [x1, y1] = r[(i + 1) % r.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
};
/** What a wall's face is made of: brick, glass, else wood (a plaster wall's frame). */
export function wallMaterial(w: Pick<Wall, "front" | "style">): Material {
  if (w.style) return "planks";
  const m = (w.front ?? "p").toLowerCase();
  return m === "b" ? "bricks" : m === "g" ? "glass" : "planks";
}
/** A wall's bill: a unit every 3 m² of it (its material's), and a plank a 6 m² for a brick wall's frame. */
export function wallBill(w: Pick<Wall, "a" | "b" | "height" | "front" | "style">): Bill {
  const area = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) * Math.max(0.3, w.height || 0);
  const mat = wallMaterial(w);
  const out = { ...NO_BILL };
  out[mat] += Math.max(1, Math.ceil(area / 3));
  if (mat !== "planks") out.planks += Math.ceil(area / 6);
  return out;
}
/** A floor's: a plank every 4 m² (holes left out). */
export function slabBill(s: Pick<Slab, "outline" | "holes">): Bill {
  const a = ringArea(s.outline) - s.holes.reduce((q, h) => q + ringArea(h), 0);
  return { ...NO_BILL, planks: Math.max(1, Math.ceil(a / 4)) };
}
/** A roof's: a plank every 3 m² of its plan (its slopes over it); a chimney's bricks. */
export function roofBill(r: Pick<Roof, "outline" | "kind">): Bill {
  const a = ringArea(r.outline);
  if (r.kind === "chimney") return { ...NO_BILL, bricks: Math.max(4, Math.ceil(a * 6)) };
  return { ...NO_BILL, planks: Math.max(1, Math.ceil((a * (r.kind === "flat" ? 1 : 1.25)) / 3)) };
}
/** A door's or a window's (the build view's openings): a door 4 planks, a window its glass and a plank. Others: none
 *  (furniture's the shops' price, not a build's). */
export function thingBill(kind: string): Bill | null {
  if (kind === "door" || kind.startsWith("door_")) return { ...NO_BILL, planks: 4 };
  if (kind === "window") return { ...NO_BILL, planks: 1, glass: 2 };
  if (kind.startsWith("window_")) return { ...NO_BILL, planks: 2, glass: 4 };
  return null;
}
/** What an edit costs: the pieces it puts up (or makes bigger) and what it takes down (or makes smaller) — walls,
 *  floors, roofs, compared by id between before and after. */
export function editBill(before: Structure, after: Structure): { add: Bill; back: Bill } {
  let add = { ...NO_BILL };
  let back = { ...NO_BILL };
  const cmp = <T extends { id: string }>(was: readonly T[], now: readonly T[], f: (x: T) => Bill) => {
    const old = new Map(was.map((x) => [x.id, x]));
    const seen = new Set<string>();
    for (const x of now) {
      seen.add(x.id);
      const o = old.get(x.id);
      if (o === x) continue;
      const nb = f(x);
      const ob = o ? f(o) : NO_BILL;
      for (const m of MATERIALS) {
        const d = nb[m] - ob[m];
        if (d > 0) add[m] += d;
        else if (d < 0) back[m] -= d;
      }
    }
    for (const o of was) if (!seen.has(o.id)) back = addBill(back, f(o));
  };
  cmp(before.walls, after.walls, (w) => (w.shell ? NO_BILL : wallBill(w)));
  cmp(before.slabs, after.slabs, (s) => (s.top === "g" ? NO_BILL : slabBill(s)));
  cmp(before.roofs ?? [], after.roofs ?? [], roofBill);
  add = { planks: Math.round(add.planks), bricks: Math.round(add.bricks), glass: Math.round(add.glass) };
  return { add, back };
}
type BuildCosts = Economy["costs"]["build"];
/** A bill as the Economy has it: its `scale`, a builder's share off. */
export function costed(c: BuildCosts, bill: Bill, builder: boolean): Bill {
  const k = c.scale * (builder ? 1 - c.builderOff : 1);
  return {
    planks: Math.ceil(bill.planks * k),
    bricks: Math.ceil(bill.bricks * k),
    glass: Math.ceil(bill.glass * k),
  };
}
export const billPrice = (c: BuildCosts, b: Bill): number =>
  b.planks * c.prices.planks + b.bricks * c.prices.bricks + b.glass * c.prices.glass;
/** How a bill's paid (F2): off — nothing; materials only — from the pack, all of it there or not built; money only —
 *  its price; both — what's in the pack first, the rest in §. Or why it can't be (a sentence's end). */
export function payFor(
  c: BuildCosts,
  bill: Bill,
  have: Bill,
  cash: number,
  builder: boolean,
): { take: Bill; money: number } | string {
  if (!c.on || billTotal(bill) <= 0 || (!c.materials && !c.money)) return { take: { ...NO_BILL }, money: 0 };
  const need = costed(c, bill, builder);
  if (c.materials && !c.money) {
    for (const m of MATERIALS)
      if (have[m] < need[m]) return `not enough ${m} (${need[m]} needed, ${Math.max(0, have[m])} on you)`;
    return { take: need, money: 0 };
  }
  const take = c.materials
    ? {
        planks: Math.min(need.planks, Math.max(0, have.planks)),
        bricks: Math.min(need.bricks, Math.max(0, have.bricks)),
        glass: Math.min(need.glass, Math.max(0, have.glass)),
      }
    : { ...NO_BILL };
  const money = billPrice(c, addBill(need, take, -1));
  if (money > cash) return `not enough cash (§${money} needed)`;
  return { take, money };
}
/** What's given back for a piece taken down in the build view (`refund` of its cost: materials when they're on, else
 *  §). */
export function refundFor(c: BuildCosts, bill: Bill, builder: boolean): { give: Bill; money: number } {
  if (!c.on || billTotal(bill) <= 0 || (!c.materials && !c.money)) return { give: { ...NO_BILL }, money: 0 };
  const b = costed(c, bill, builder);
  const k = c.refund;
  const give = { planks: Math.floor(b.planks * k), bricks: Math.floor(b.bricks * k), glass: Math.floor(b.glass * k) };
  if (c.materials) return { give, money: 0 };
  return { give: { ...NO_BILL }, money: Math.floor(billPrice(c, b) * k) };
}

// ── the hammer (phase 5, F4a) ────────────────────────────────────────────────
/** A piece's hammering (ms): 1–3 s by its size (its bill's units), a builder's quicker by rank. */
export function hammerMs(bill: Bill, rank = 0): number {
  const base = 1000 + Math.min(2000, billTotal(bill) * 110);
  const k = rank > 0 ? 0.8 - 0.07 * (Math.min(5, rank) - 1) : 1;
  return Math.round(base * k);
}
/** The hammer reaches a piece within this (m: a wall's line, a floor's or roof's edge, an opening's middle). */
export const HAMMER_REACH = 3.2;

// ── breaking (phase 6, F5a) ──────────────────────────────────────────────────
/** Swings to knock a piece down, and the share of its planks back (lying as a drop where it stood). */
export const SMASH_HITS = 3;
export const SMASH_BACK = 0.3;
export const SMASH_REACH = 2.8;

// ── contracts (phase 7) ──────────────────────────────────────────────────────
export type ContractKind = "build" | "demolish" | "post";
export type PieceKind = "floor" | "wall" | "roof" | "opening" | "furnish";
/** One piece of a contract: what's hammered (or knocked down) as one, where (its middle, land coords), what must be up
 *  first. */
export interface ContractPiece {
  id: string;
  kind: PieceKind;
  storey: number;
  x: number;
  y: number;
  /** its middle's height (m, world) */
  z: number;
  /** (a wall: its ends, for the ghost; a floor/roof: its outline) */
  line?: [XY, XY];
  ring?: XY[];
  /** the ids of the pieces before it */
  needs: string[];
  /** hammered (a build) / knocked down (a demolition) */
  done: boolean;
  /** what it costs (a build: the contract's own materials — the client's not charged) */
  bill: Bill;
  /** swings so far (a demolition's) */
  hits?: number;
}
/** Who it's for. */
export type ContractFor = { npc: string; name: string } | { uid: number; name: string } | { town: true; name: string };
export interface Contract {
  id: string;
  kind: ContractKind;
  /** the lot it's on (homes.ts) */
  lot: string;
  for: ContractFor;
  /** what it's called on the board (en, pt) */
  title: readonly [string, string];
  /** the pay at rank 1 (§: jobs.done scales it) and the XP */
  pay: number;
  xp: number;
  /** a build's: its blueprint (lot-relative), the pieces made of it */
  blueprint?: BlueprintData;
  pieces: ContractPiece[];
  /** taken by (uid; 0: on the board), and since */
  by: number;
  takenAt: number;
  /** put on the board (ms) */
  at: number;
  /** (a player's posted build) the pay held from the poster */
  escrow?: number;
  /** the NPC crew's on it (nobody's on duty) */
  crew?: boolean;
  /** (a build's: the server's own, never sent) each piece's operations and things, made when it was posted */
  work?: Record<string, PieceWork>;
  /** (a build's) the plot's storeys staked out, its pieces' last progress (ms) */
  staked?: boolean;
  lastAt?: number;
}
/** The board as sent (`builder:board`): contracts with their pieces' state, my rank's reach. */
export interface BoardContract {
  id: string;
  kind: ContractKind;
  lot: string;
  lotName: string;
  title: readonly [string, string];
  forName: string;
  pay: number;
  xp: number;
  done: number;
  of: number;
  /** taken: by me, by someone (their first name), the crew */
  mine: boolean;
  takenBy: string;
  crew: boolean;
  /** where (the plot's middle) */
  x: number;
  y: number;
}
/** What the server tells me of my building (`builder`). */
export interface BuilderSelf {
  /** the contract I took (its pieces, for the ghosts and their markers) */
  contract: (BoardContract & { pieces: ContractPiece[] }) | null;
  /** a tree under my axe: its cell, swings so far, to fell it */
  chop: { cell: string; hits: number; of: number } | null;
  /** sawing a log: till when (ms) */
  sawUntil: number;
  /** hammering a piece: which, till when */
  hammer: { piece: string; until: number } | null;
}
/** A tree falling (`builder:fall`, to everyone near): its cell, which way, when it began. */
export interface TreeFall {
  cell: string;
  x: number;
  z: number;
  y: number;
  kind: Tree["kind"];
  s: number;
  ry: number;
  yaw: number;
  at: number;
}
/** A piece knocked down (`builder:debris`): where, how big, what of — the client's Jolt boxes for a while. */
export interface Debris {
  x: number;
  y: number;
  z: number;
  /** a wall's length and height (a floor's, a roof's: its box), its heading */
  w: number;
  h: number;
  yaw: number;
  mat: Material;
}
/** Contracts on the board at once (the town's plots each one, players' posted jobs on top). */
export const BOARD_MAX = 8;
/** A taken contract's given back after this long with nothing hammered (ms). */
export const IDLE_MS = 20 * 60_000;
/** A built house on a town plot stands this long before its demolition's posted (ms). */
export const STANDS_MS = 6 * 60 * 60_000;
/** The NPC crew: a piece every this long (ms) on a posted job nobody's on duty for, after CREW_AFTER. */
export const CREW_EVERY = 45_000;
export const CREW_AFTER = 5 * 60_000;
/** Pay at rank 1 (§): a build by its pieces, a demolition's. */
export const PAY = { piece: 12, demolish: 8, base: 150 } as const;
export const contractPay = (kind: ContractKind, pieces: number): number =>
  PAY.base + pieces * (kind === "demolish" ? PAY.demolish : PAY.piece);
/** The rank a contract's open at: a demolition from 1, a town house from 1, a posted job from 2. */
export const CONTRACT_RANK: Record<ContractKind, number> = { build: 1, demolish: 1, post: 2 };

// ── the town's starter houses (the contracts' blueprints) ────────────────────
const r3 = (v: number) => Math.round(v * 1000) / 1000;
/** A hash of a string to 0–1 (the same everywhere). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
const LOOKS = [
  { front: "w", roof: "gable", floor: "cov:oak-honey" },
  { front: "b", roof: "hip", floor: "cov:oak-honey" },
  { front: "p", roof: "gable", floor: "cov:oak-honey" },
] as const;
/** A small house for a plot `w` × `d` (m): one storey, timber, brick or plaster, its door to the plot's front (+z,
 *  the street's side), windows each side, a roof. Measured from the lot's corner (a blueprint's). */
export function starterHouse(seed: string, w: number, d: number): BlueprintData {
  const h = (k: string) => hash01(`${seed}:${k}`);
  const look = LOOKS[Math.floor(h("look") * LOOKS.length) % LOOKS.length];
  const hw = Math.min(w - 6, 8 + Math.round(h("w") * 3));
  const hd = Math.min(d - 8, 7 + Math.round(h("d") * 2));
  const x0 = r3((w - hw) / 2);
  const y0 = r3((d - hd) / 2 + 1.5);
  const box: XY[] = [
    [x0, y0],
    [x0 + hw, y0],
    [x0 + hw, y0 + hd],
    [x0, y0 + hd],
  ];
  const H = 2.9;
  const walls = box.map((a, i) => ({
    id: `w${i}`,
    a,
    b: box[(i + 1) % 4],
    base: 0,
    height: H,
    front: look.front,
    thick: 0.2,
  }));
  const tiles: Record<string, string> = {};
  for (let x = Math.ceil(x0); x < x0 + hw; x++)
    for (let y = Math.ceil(y0); y < y0 + hd; y++) tiles[`${x},${y}`] = look.floor;
  // (the front wall is w2: from [x0+hw, y0+hd] to [x0, y0+hd] — the plot's +z side, the street's)
  const things: BlueprintThing[] = [
    { storey: 0, kind: "door", x: x0 + hw / 2, y: y0 + hd, yaw: 0, props: { free: true, on: { wall: "w2", at: hw / 2 } } },
  ];
  const win = (wall: string, at: number, x: number, y: number) =>
    things.push({ storey: 0, kind: "window", x, y, yaw: 0, props: { free: true, on: { wall, at } } });
  win("w2", hw * 0.2, x0 + hw * 0.8, y0 + hd);
  win("w2", hw * 0.8, x0 + hw * 0.2, y0 + hd);
  win("w0", hw / 2, x0 + hw / 2, y0);
  win("w1", hd / 2, x0 + hw, y0 + hd / 2);
  win("w3", hd / 2, x0, y0 + hd / 2);
  return {
    v: 1,
    w,
    d,
    found: 0,
    storeys: [
      {
        storey: 0,
        rise: "normal",
        walls,
        slabs: [],
        roofs: [{ id: "r0", outline: box, z: H, kind: look.roof, pitch: 30, ridge: 0 } as Omit<Roof, "floor">],
        layers: { tiles },
      },
    ],
    things,
  };
}
/** The NPCs a town house is built for (their names on the board). */
export const FOR_NAMES = ["Marta", "Joaquim", "Helena", "Tomás", "Lúcia", "Bento", "Clara", "Otávio"] as const;

// ── a contract's pieces (phase 7) ────────────────────────────────────────────
/** What's put up (a build's piece) as the structure's operations and things: the floor's slabs and layers, a wall, the
 *  roof, an opening, the furniture. */
export interface PieceWork {
  ops: StructOp[];
  things: WorldObjectDef[];
}
const mid = (r: readonly XY[]): [number, number] => {
  let x = 0;
  let y = 0;
  for (const p of r) {
    x += p[0];
    y += p[1];
  }
  return [x / Math.max(1, r.length), y / Math.max(1, r.length)];
};
/** A blueprint built (blueprintBuild's ops and things) split into a contract's pieces: what's staked out at once (its
 *  storeys — the floors op), then per storey its floor, each wall (after the floor; an upper storey's after the
 *  walls under it), the roof (after its walls), each door and window (after its wall), the furniture last. */
export function planPieces(
  ops: readonly StructOp[],
  things: readonly WorldObjectDef[],
  floors: readonly Floor[],
): { stake: StructOp[]; pieces: ContractPiece[]; work: Record<string, PieceWork> } {
  const stake: StructOp[] = [];
  const pieces: ContractPiece[] = [];
  const work: Record<string, PieceWork> = {};
  const fz = new Map(floors.map((f) => [f.index, f]));
  const storeyOf = (f: number) => fz.get(f)?.storey ?? 0;
  const zOf = (f: number) => fz.get(f)?.z ?? 0;
  const perFloor = new Map<number, StructOp[]>();
  const roofs = new Map<number, (StructOp & { op: "roofs" })>();
  let walls: Wall[] = [];
  for (const o of ops) {
    if (o.op === "floors" || o.op === "meta") stake.push(o);
    else if (o.op === "walls") walls = o.add;
    else if (o.op === "roofs") {
      if (o.roofs.length) roofs.set(o.floor, o);
    } else if (o.op === "slabs" || o.op === "layer") {
      const l = perFloor.get(o.floor) ?? [];
      l.push(o);
      perFloor.set(o.floor, l);
    }
    // (rooms: found by the server as the walls close round them — features/builder.ts)
  }
  const used = [...new Set([...perFloor.keys(), ...walls.map((w) => w.floor), ...roofs.keys()])].sort(
    (a, b) => storeyOf(a) - storeyOf(b),
  );
  const wallsOn = (f: number) => walls.filter((w) => w.floor === f);
  for (const f of used) {
    const st = storeyOf(f);
    const below = used.filter((g) => storeyOf(g) === st - 1).flatMap((g) => wallsOn(g).map((w) => `wall:${w.id}`));
    const fo = perFloor.get(f);
    let floorId: string | null = null;
    if (fo?.length) {
      floorId = `floor:${f}`;
      const slabs = fo.flatMap((o) => (o.op === "slabs" ? o.slabs.filter((q) => q.top !== "g") : []));
      const ring: XY[] = slabs[0]?.outline ?? (() => {
        const ws = wallsOn(f);
        const xs = ws.flatMap((w) => [w.a[0], w.b[0]]);
        const ys = ws.flatMap((w) => [w.a[1], w.b[1]]);
        return xs.length
          ? ([
              [Math.min(...xs), Math.min(...ys)],
              [Math.max(...xs), Math.min(...ys)],
              [Math.max(...xs), Math.max(...ys)],
              [Math.min(...xs), Math.max(...ys)],
            ] as XY[])
          : [];
      })();
      const [x, y] = ring.length ? mid(ring) : [0, 0];
      const bill = slabs.reduce((b, q) => addBill(b, slabBill(q)), { ...NO_BILL });
      if (!slabs.length && ring.length) bill.planks += Math.max(1, Math.ceil(Math.abs(ringArea(ring)) / 8));
      pieces.push({ id: floorId, kind: "floor", storey: st, x, y, z: zOf(f), ring, needs: below, done: false, bill });
      work[floorId] = { ops: fo, things: [] };
    }
    for (const w of wallsOn(f)) {
      const id = `wall:${w.id}`;
      pieces.push({
        id,
        kind: "wall",
        storey: st,
        x: (w.a[0] + w.b[0]) / 2,
        y: (w.a[1] + w.b[1]) / 2,
        z: w.base + w.height / 2,
        line: [w.a, w.b],
        needs: floorId ? [floorId] : below,
        done: false,
        bill: wallBill(w),
      });
      work[id] = { ops: [{ op: "walls", remove: [], add: [w] }], things: [] };
    }
    const ro = roofs.get(f);
    if (ro) {
      const id = `roof:${f}`;
      const ring = ro.roofs[0].outline;
      const [x, y] = mid(ring);
      pieces.push({
        id,
        kind: "roof",
        storey: st,
        x,
        y,
        z: Math.max(...ro.roofs.map((r) => r.z)),
        ring,
        needs: wallsOn(f).map((w) => `wall:${w.id}`),
        done: false,
        bill: ro.roofs.reduce((b, r) => addBill(b, roofBill(r)), { ...NO_BILL }),
      });
      work[id] = { ops: [ro], things: [] };
    }
  }
  const furniture: WorldObjectDef[] = [];
  for (const t of things) {
    const on = isOpening(t.kind) ? (t.props?.on as { wall?: string } | undefined) : undefined;
    const lv = Number(t.props?.level);
    if (on?.wall) {
      const id = `thing:${t.id}`;
      const w = walls.find((q) => q.id === on.wall);
      pieces.push({
        id,
        kind: "opening",
        storey: storeyOf(lv),
        x: t.x,
        y: t.y,
        z: (w?.base ?? zOf(lv)) + 1.1,
        needs: [`wall:${on.wall}`],
        done: false,
        bill: thingBill(t.kind) ?? { ...NO_BILL, planks: 1 },
      });
      work[id] = { ops: [], things: [t] };
    } else furniture.push(t);
  }
  if (furniture.length) {
    const [x, y] = mid(furniture.map((t) => [t.x, t.y] as XY));
    pieces.push({
      id: "furnish",
      kind: "furnish",
      storey: 0,
      x,
      y,
      z: zOf(Number(furniture[0].props?.level)) + 0.5,
      needs: pieces.map((q) => q.id),
      done: false,
      bill: { ...NO_BILL },
    });
    work.furnish = { ops: [], things: furniture };
  }
  return { stake, pieces, work };
}
/** A piece's turn: everything it needs is done (a build), or (a demolition) everything that needs it is gone. */
export function pieceReady(pieces: readonly ContractPiece[], id: string, demolish = false): boolean {
  const p = pieces.find((q) => q.id === id);
  if (!p || p.done) return false;
  if (!demolish) return p.needs.every((n) => pieces.find((q) => q.id === n)?.done !== false);
  return pieces.every((q) => q.done || !q.needs.includes(id));
}
/** A demolition's pieces from what stands on a lot's floors: the furniture, then openings, the roofs, the walls (an
 *  upper storey's first), the floors — each needing (as a build would) what goes after it, so `pieceReady(…, true)`
 *  takes them down top first. */
export function demolishPieces(st: Structure, levels: readonly Floor[], things: readonly WorldObjectDef[]): ContractPiece[] {
  const pieces: ContractPiece[] = [];
  const set = new Set(levels.map((f) => f.index));
  const byF = new Map(levels.map((f) => [f.index, f]));
  const sorted = [...levels].sort((a, b) => (a.storey ?? 0) - (b.storey ?? 0));
  for (const f of sorted) {
    const st0 = f.storey ?? 0;
    const below = sorted
      .filter((g) => (g.storey ?? 0) === st0 - 1)
      .flatMap((g) => st.walls.filter((w) => w.floor === g.index && !w.shell).map((w) => `wall:${w.id}`));
    const slabs = st.slabs.filter((q) => q.floor === f.index && q.top !== "g");
    const tiles = st.layers?.tiles?.[String(f.index)];
    const ws = st.walls.filter((w) => w.floor === f.index && !w.shell);
    let floorId: string | null = null;
    if (slabs.length || (tiles && Object.keys(tiles as object).length)) {
      floorId = `floor:${f.index}`;
      const ring = slabs[0]?.outline ?? [];
      const [x, y] = ring.length ? mid(ring) : ws.length ? mid(ws.map((w) => w.a)) : [0, 0];
      pieces.push({
        id: floorId,
        kind: "floor",
        storey: st0,
        x,
        y,
        z: f.z,
        ring,
        needs: below,
        done: false,
        bill: slabs.reduce((b, q) => addBill(b, slabBill(q)), { ...NO_BILL, planks: slabs.length ? 0 : 2 }),
      });
    }
    for (const w of ws)
      pieces.push({
        id: `wall:${w.id}`,
        kind: "wall",
        storey: st0,
        x: (w.a[0] + w.b[0]) / 2,
        y: (w.a[1] + w.b[1]) / 2,
        z: w.base + w.height / 2,
        line: [w.a, w.b],
        needs: floorId ? [floorId] : below,
        done: false,
        bill: wallBill(w),
      });
    const rs = (st.roofs ?? []).filter((r) => r.floor === f.index);
    if (rs.length) {
      const [x, y] = mid(rs[0].outline);
      pieces.push({
        id: `roof:${f.index}`,
        kind: "roof",
        storey: st0,
        x,
        y,
        z: Math.max(...rs.map((r) => r.z)),
        ring: rs[0].outline,
        needs: ws.map((w) => `wall:${w.id}`),
        done: false,
        bill: rs.reduce((b, r) => addBill(b, roofBill(r)), { ...NO_BILL }),
      });
    }
  }
  const mine = things.filter((t) => set.has(Number(t.props?.level)));
  const furniture: WorldObjectDef[] = [];
  for (const t of mine) {
    const on = isOpening(t.kind) ? (t.props?.on as { wall?: string } | undefined) : undefined;
    if (on?.wall && pieces.some((q) => q.id === `wall:${on.wall}`))
      pieces.push({
        id: `thing:${t.id}`,
        kind: "opening",
        storey: byF.get(Number(t.props?.level))?.storey ?? 0,
        x: t.x,
        y: t.y,
        z: (byF.get(Number(t.props?.level))?.z ?? 0) + 1.1,
        needs: [`wall:${on.wall}`],
        done: false,
        bill: thingBill(t.kind) ?? { ...NO_BILL, planks: 1 },
      });
    else furniture.push(t);
  }
  if (furniture.length) {
    const [x, y] = mid(furniture.map((t) => [t.x, t.y] as XY));
    pieces.push({
      id: "furnish",
      kind: "furnish",
      storey: 0,
      x,
      y,
      z: (levels[0]?.z ?? 0) + 0.5,
      needs: pieces.map((q) => q.id),
      done: false,
      bill: { ...NO_BILL },
    });
  }
  return pieces;
}
