// The builder's work (docs/plan/148-builder.md): wood from the trees (F1a — an axe fells a real tree, it falls, it's
// limbed into logs carried or hauled, the sawmill makes planks), building's costs (F2 — the user's: every option an
// admin setting on the Economy page, off by default), contracts on the town's plots and players' lots (F3a — everyone
// still builds their own lot), the hammer (F4a — a contract's pieces are ghosts till hammered, a builder's quicker),
// the sledgehammer (F5a — knocked down, some planks back), the stumps' regrowth (F6a — 3 days, a sapling first) and the
// builders' yard by the woods (F7a). The world-server decides all of it (features/builder.ts); the client draws.

import type { BlueprintData, BlueprintThing } from "./blueprints.ts";
import type { WorldObjectDef } from "./catalog.ts";
import { BUILDERS_YARD, CROWN_REACH, PINE_H, pineVariant, TOWN, type Tree, type TreeCut } from "./grounds.ts";
import type { Economy } from "./jobs.ts";
import { isOpening } from "./openings.ts";
import { type Flight, flightHole, flightTop } from "./structure/flights.ts";
import type { StructOp } from "./structure/ops.ts";
import type { Floor, Roof, Slab, Structure, Wall, XY } from "./structure/types.ts";

export { BUILDERS_YARD };

/** (plan 171 phase 0, F8a) A tree nobody may fell: the town's (its streets, squares and gardens) and one on a home's
 *  lot. Felling one is vandalism — and so is any tree felled by someone who isn't a builder on duty. */
export function treeProtected(
  x: number,
  z: number,
  lots: readonly { x0: number; z0: number; x1: number; z1: number }[],
) {
  if (x >= TOWN.x0 && x <= TOWN.x1 && z >= TOWN.z0 && z <= TOWN.z1) return true;
  for (const l of lots) if (x >= l.x0 - 2 && x <= l.x1 + 2 && z >= l.z0 - 2 && z <= l.z1 + 2) return true;
  return false;
}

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
/** (plan 154) The yard's timber stack (by the log pile): spare planks sold to the yard, or bundled to carry (a "timber"
 *  load, BUNDLE planks — a pickup's bed takes them to a site). */
export const TIMBER_STACK = { x: 290, y: -381.8, r: 2.6 } as const;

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
/** (plan 154) A swing's blows aren't taken closer than this (ms: a hair under SWING_MS, the wire's jitter). */
export const SWING_GAP = Math.round(SWING_MS * 0.8);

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
// (plan 171 phase 18, F10a: speed with rank is gone — the hand on the axe does it)
export const CHOP_RANK = [1, 1, 1, 1, 1] as const;
/** The logs a felled tree's limbed into (a sapling: none). */
export function logsOf(t: Tree): number {
  if (t.s <= SAPLING_MAX) return 0;
  return Math.max(1, Math.round(t.kind === "pine" ? 1 + t.s * 3 : t.kind === "birch" ? 1 + t.s * 2 : t.s * 2));
}
/** A tree this small is a sapling (no logs). */
export const SAPLING_MAX = 0.3;
/** (plan 154) A tree's swings are the tree's, whoever swung them (two fell one together, a switch keeps them) —
 *  forgotten after this long without another (ms). */
export const CHOP_FORGET = 60_000;
/** (plan 154) "Timber!" called this many swings before it goes (the warning line on the ground with it). */
export const TIMBER_AT = 1;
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
/** Where a felled tree's logs lie: along its fall line, a few metres apart from its foot (no further than it reached:
 *  `reach`, a fall stopped by something in its way), each lying along the line (`yaw`: its heading, the land's
 *  atan2(z, x)). */
export function logSpots(t: Tree, yaw: number, n: number, reach?: number): { x: number; z: number; yaw: number }[] {
  const { h } = treeSize(t);
  const L = Math.max(1.6, Math.min(h, reach ?? h));
  const out: { x: number; z: number; yaw: number }[] = [];
  for (let k = 0; k < n; k++) {
    const d = 1.5 + ((k + 0.5) / Math.max(1, n)) * Math.max(0.6, L * 0.7);
    out.push({ x: t.x + Math.cos(yaw) * d, z: t.z + Math.sin(yaw) * d, yaw });
  }
  return out;
}
/** (plan 154 F2a) How far along its line a falling tree reaches before something stops it — a trunk, a wall (`hit`:
 *  whether a point's in the way) — or its whole height. Never under 1.5 m (it leans on what stopped it). */
export function fallReach(t: Tree, yaw: number, hit: (x: number, z: number) => boolean): number {
  const { h } = treeSize(t);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let d = 1.2; d < h; d += 0.4) if (hit(t.x + c * d, t.z + s * d)) return Math.max(1.5, d - 0.2);
  return h;
}
/** (plan 154 F2a) The angle (rad from upright) a felled tree comes to rest at: lying on the land along its line — over
 *  the level when the land falls away ahead, short of it when it rises — or, stopped at `reach` short of its height,
 *  leant on what stopped it. `ground`: the land's height at a point. */
export function fallRest(t: Tree, yaw: number, ground: (x: number, z: number) => number, reach?: number): number {
  const { h } = treeSize(t);
  if (reach !== undefined && reach < h - 0.3)
    return Math.max(0.35, Math.min(Math.PI / 2, Math.asin(Math.min(1, reach / h)) + 0.12));
  // (where its crown's middle lands: the trunk's line from its foot to there)
  const L = h * 0.75;
  const gy = ground(t.x + Math.cos(yaw) * L, t.z + Math.sin(yaw) * L);
  const drop = t.y - gy;
  return Math.max(1.15, Math.min(Math.PI / 2 + 0.45, Math.PI / 2 + Math.atan2(drop, L)));
}
/** (plan 154) Under a falling tree's line within how far it reaches (`underFall`, cut short at `reach`). */
export function underFallTo(t: Tree, yaw: number, px: number, pz: number, reach: number): boolean {
  const along = (px - t.x) * Math.cos(yaw) + (pz - t.z) * Math.sin(yaw);
  return along <= reach + 0.5 && underFall(t, yaw, px, pz);
}

// ── the stumps' regrowth (F6a: 3 days, a sapling the third) ─────────────────
export const DAY_MS = 86_400_000;
/** A stump this long, then a sapling till REGROW_DAYS, then the tree again. */
export const STUMP_DAYS = 2;
export const REGROW_DAYS = 6;
/** (plan 171 phase 17) A stump planted with a sapling from the yard grows this many days sooner. */
export const PLANT_DAYS = 2;
/** (plan 171 phase 18) The ranks' gates: the saw (and the hammer's claw) from Carpenter. */
export const MILL_RANK = 2;
/** What's where a tree was felled at `at`, `now` (null: grown again). `scale` speeds the days (tests). */
export function cutStage(at: number, now: number, scale = 1): TreeCut | null {
  const days = ((now - at) * scale) / DAY_MS;
  return days < STUMP_DAYS ? "stump" : days < REGROW_DAYS ? "sapling" : null;
}
/** (plan 154) …and how far through it: a stump's cut face pale and fresh, then weathering grey over its two days
 *  (steps 0–2, then 3 the old snowy one at the end); a sapling growing through its day (0–3). As the cut set's laid. */
export function cutState(at: number, now: number, scale = 1): TreeCut | null {
  const days = ((now - at) * scale) / DAY_MS;
  const st = cutStage(at, now, scale);
  if (!st) return null;
  const k = st === "stump" ? days / STUMP_DAYS : (days - STUMP_DAYS) / (REGROW_DAYS - STUMP_DAYS);
  const step = Math.max(0, Math.min(3, Math.floor(k * 4)));
  return step ? (`${st}:${step as 1 | 2 | 3}` as TreeCut) : st;
}

// ── the sawmill (phase 3) ────────────────────────────────────────────────────
/** A log through the saw: this long (ms), these many planks. */
export const SAW_MS = 4000;
export const PLANKS_PER_LOG = 6;
/** XP: a tree felled, a log sawn, a piece hammered, a piece knocked down (contracts pay their own on top). */
export const XP = { fell: 4, saw: 2, piece: 1, smash: 1, buck: 1 } as const;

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
  // (plan 171 phase 18: a builder's quicker than anyone, at any rank the same)
  const k = rank > 0 ? 0.8 : 1;
  return Math.round(base * k);
}
/** The hammer reaches a piece within this (m: a wall's line, a floor's or roof's edge, an opening's middle). */
export const HAMMER_REACH = 3.2;
/** (plan 154 F3a) The blows a piece takes — each a nail, the left button held: its hammering's time in swings. */
export function nailsFor(bill: Bill, rank = 0): number {
  return Math.max(2, Math.round(hammerMs(bill, rank) / (SWING_MS * 0.75)));
}
/** (plan 154) A hammering stands still: a blow from further than this from where its first nail went in (m) drops
 *  its bar — the nails already in the piece stay (the server's `Self.nail`: where they stood, not the piece's count). */
export const HAMMER_ROOT = 1.2;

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
  /** swings so far (a demolition's); (plan 154 F3a) a build's nails in so far */
  hits?: number;
  /** (plan 154) a build's nails to put it up (its hammering in blows: `nailsFor`) */
  nails?: number;
  /** (plan 154: its ghost as it'll stand) a wall's height and thickness and its face's material (Wall.front); a
   *  roof's roofs (structure/roof.ts roofFaces draws them); a door's or window's kind and the way it faces */
  h?: number;
  t?: number;
  mat?: string;
  roofs?: Roof[];
  thing?: string;
  /** (plan 171 phase 8) the planks it's taken off the pile so far (stage by stage) */
  got?: number;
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
  /** (plan 154 F1a) its site's pile: the planks brought to it (builders', carried or by pickup) — bricks and glass are
   *  on the foreman's tab, there when they're wanted. A piece takes its planks from it as it's hammered. */
  pile?: number;
  /** (plan 171 phases 9, 11) nails bent on it, the blows that went in; how it was graded */
  bent?: number;
  blows?: number;
  /** (plan 171 phase 12) § off its pay: the yard's deliveries, bricks and glass the yard was out of */
  docked?: number;
  /** (plan 171 phase 13) a demolition's rubble still on the plot; the boards and bricks picked out of it */
  rubble?: number;
  salvage?: { planks: number; bricks: number };
  /** (plan 171 phase 15) who's joined its taker on it (uids, to `CREW_MAX` with them); each one's work counted (by
   *  uid: nails, carries, blows) — the pay's split by it */
  with?: number[];
  share?: Record<string, number>;
}
/** (plan 171 phase 15) A contract's hands at most (its taker and who joined), and how near its plot one joins (m). */
export const CREW_MAX = 4;
export const JOIN_REACH = 30;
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
  /** (plan 171 phase 15) how many are on it (its taker and who joined) */
  hands?: number;
  crew: boolean;
  /** (a job I posted — mine to take off while nobody's on it) */
  posted?: boolean;
  /** where (the plot's middle) */
  x: number;
  y: number;
  /** (plan 154 F1a) a build's planks on its site's pile, and those its pieces still want (`siteNeed`) */
  pile?: number;
  need?: number;
  /** (plan 171 phase 13) a demolition's rubble still to shovel off */
  rubble?: number;
  /** (plan 154) its lot's and its client's names in Portuguese */
  lotPt?: string;
  forPt?: string;
}
/** What the server tells me of my building (`builder`). */
export interface BuilderSelf {
  /** the contract I took (its pieces, for the ghosts and their markers) */
  contract: (BoardContract & { pieces: ContractPiece[] }) | null;
  /** a tree under my axe: its cell, swings so far, to fell it */
  chop: {
    cell: string;
    hits: number;
    of: number;
    /** (plan 171 phase 1) how far through (0–1); how my last blow landed; whether the cuts set the line */
    k?: number;
    last?: "face" | "back" | "glance";
    rhythm?: boolean;
    set?: boolean;
  } | null;
  /** sawing a log: till when (ms) — (plan 154) since when, how many logs */
  sawUntil: number;
  sawFrom?: number;
  sawLogs?: number;
  /** hammering a piece: which, till when (plan 154 F3a: its blows go on while they come — the nails in, of those it
   *  takes) */
  hammer: {
    piece: string;
    until: number;
    nails?: number;
    of?: number;
    /** (plan 171 phases 7–9) its stage (of how many, named), where the next nail goes (a wall's), how my last blow
     *  landed, the nails I've bent on this contract */
    stage?: number;
    stages?: number;
    what?: readonly [string, string];
    spot?: [number, number];
    last?: import("./site.ts").Blow;
    bent?: number;
  } | null;
  /** (plan 171 phase 5) the saw under my hand: the logs left, the pass, the feed, whether it's bound */
  mill?: import("./mill.ts").MillSeen | null;
}
/** (plan 171 phase 1) A tree's notches after a blow (`builder:notch`, to everyone): the trunk (its foot and radius), the
 *  face and the back cut (the side from the trunk, the height, how deep), how the blow landed and whose it was. */
export interface NotchSeen {
  cell: string;
  x: number;
  z: number;
  r: number;
  face: { side: number; h: number; k: number } | null;
  back: { side: number; h: number; k: number } | null;
  last: "face" | "back" | "glance";
  rhythm: boolean;
  k: number;
  by: string;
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
  /** (plan 154 F2a) how far along its line it reaches before something stops it (m: its height if nothing) */
  reach?: number;
  /** (plan 171 phase 2) hung up in another's crown: it leans there till it's cut again (`builder:lain`) */
  hung?: boolean;
}
/** (plan 154) "Timber!" (`builder:timber`, to everyone): a tree about to go — its foot, the way it'll fall, how far
 *  (the warning line on the ground till it's down). */
export interface Timber {
  cell: string;
  x: number;
  z: number;
  yaw: number;
  len: number;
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
  /** (plan 154) what it was: a wall's courses, a roof's boards and slates, a door's or a window's frame, a floor's
   *  planks (`d` a floor's or roof's depth across) */
  kind?: "wall" | "roof" | "floor" | "door" | "window";
  d?: number;
}
/** (plan 154) The saw running (`builder:saw`, to everyone): till when, since when, how many logs through it. */
export interface SawRun {
  from: number;
  until: number;
  logs: number;
}
/** (plan 154) A building site (`builder:sites`, to everyone): a build under way — its plot, the house's footprint (its
 *  scaffold), its pile of planks and what it still wants, the storeys up, its sign. */
export interface Site {
  id: string;
  lot: string;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  /** the house's footprint (its outline's box, land coords), its walls' top over the land's (m) */
  box: [number, number, number, number];
  top: number;
  pile: number;
  need: number;
  bricks: number;
  glass: number;
  done: number;
  of: number;
  title: readonly [string, string];
  /** the crew's on it */
  crew: boolean;
  /** a demolition */
  down: boolean;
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
// (plan 171 phase 18: demolitions from Mason, residents' posted jobs from Master)
export const CONTRACT_RANK: Record<ContractKind, number> = { build: 1, demolish: 3, post: 4 };

// ── the site's pile (plan 154 F1a: what wood's for with costs off) ────────────
/** A piece takes this share of its bill's planks from its site's pile (rounded up): a starter house ~40 planks — a
 *  few trees through the saw. */
export const SITE_SHARE = 0.35;
/** The planks a piece takes from the pile. */
export const pieceNeed = (p: Pick<ContractPiece, "bill" | "kind">): number =>
  p.kind === "furnish" ? 0 : Math.ceil(p.bill.planks * SITE_SHARE);
/** The planks a build's pieces not up yet still want. */
export const siteNeed = (pieces: readonly ContractPiece[]): number =>
  pieces.reduce((n, p) => n + (p.done ? 0 : pieceNeed(p)), 0);
/** A build's bricks and glass (the foreman's tab: Hardware's, delivered). */
export const siteTab = (pieces: readonly ContractPiece[]): { bricks: number; glass: number } =>
  pieces.reduce((t, p) => ({ bricks: t.bricks + p.bill.bricks, glass: t.glass + p.bill.glass }), {
    bricks: 0,
    glass: 0,
  });
/** Where a plot's pile is: inside its front (street) edge, by its left corner (land coords). */
export function pileAt(lot: { x0: number; z0: number; x1: number; z1: number }): { x: number; y: number } {
  return { x: lot.x0 + 2.2, y: lot.z1 - 2.4 };
}
/** How near the pile planks are put on it (m; a vehicle's back: PILE_CAR). */
export const PILE_REACH = 2.6;
export const PILE_CAR = 6;
/** (plan 154) A bundle of sawn planks (the "timber" load: carried, or a pickup's bed full) — so many planks. */
export const BUNDLE = 6;
/** (plan 154 F1a) The yard buys spare planks: § each (by the Economy's builder pay), so many at a time at most. */
export const YARD_PLANK = 3;
export const YARD_BUYS_MAX = 60;
/** (plan 171 phase 6) The yard's stock: its piles are counts — what selling adds to and a site's order takes from. */
export interface YardStock {
  logs: number;
  planks: number;
  bricks: number;
  glass: number;
}
/** (plan 171 phase 12) An order from a site: the yard's truck brings it this long after (ms), at this a bundle (§,
 *  off the contract's pay); bricks or glass the yard's out of are had in at this each (§, off the pay). */
export const ORDER_MS = 120_000;
export const ORDER_FEE = 4;
export const RUSH_PRICE = { bricks: 2, glass: 5 } as const;
export const YARD_STOCK_START: YardStock = { logs: 0, planks: 60, bricks: 200, glass: 40 };

// ── Portuguese for the board (plan 154) ──────────────────────────────────────
const AREA_PT: Record<string, string> = {
  "Builders' Row": "Rua dos Construtores",
  "Pine Meadow": "Prado dos Pinheiros",
};
/** A lot's name on the board, in Portuguese ("Plot 2, Builders' Row" → "Lote 2, Rua dos Construtores"). */
export function lotNamePt(name: string, area?: string): string {
  const n = name.replace(/^Plot\b/, "Lote").replace(/^Lot\b/, "Lote");
  const a = area ? (AREA_PT[area] ?? area) : "cidade";
  return `${n}, ${a}`;
}
/** Who a contract's for, in Portuguese (the town hall's; a person's name's their own). */
export const forNamePt = (name: string): string => (name === "Town hall" ? "Prefeitura" : name);
/** A refusal of `payFor`'s (a sentence's end) in Portuguese. */
export function payWhyPt(why: string): string {
  const m = /^not enough (planks|bricks|glass) \((\d+) needed, (\d+) on you\)$/.exec(why);
  if (m) {
    const what = { planks: "tábuas", bricks: "tijolos", glass: "vidro" }[m[1] as Material];
    return `${what} insuficientes (${m[2]} necessários, ${m[3]} com você)`;
  }
  const c = /^not enough cash \(§(\d+) needed\)$/.exec(why);
  if (c) return `dinheiro insuficiente (§${c[1]} preciso)`;
  return why;
}
/** A material's name (en, pt). */
export const MATERIAL_NAME: Record<Material, readonly [string, string]> = {
  planks: ["planks", "tábuas"],
  bricks: ["bricks", "tijolos"],
  glass: ["glass", "vidro"],
};
/** A tool's name (en, pt). */
export const TOOL_NAME: Record<Tool, readonly [string, string]> = {
  axe: ["axe", "machado"],
  hammer: ["hammer", "martelo"],
  sledge: ["sledgehammer", "marreta"],
};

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
    {
      storey: 0,
      kind: "door",
      x: x0 + hw / 2,
      y: y0 + hd,
      yaw: 0,
      props: { free: true, on: { wall: "w2", at: hw / 2 } },
    },
  ];
  const win = (wall: string, at: number, x: number, y: number) =>
    things.push({ storey: 0, kind: "window", x, y, yaw: 0, props: { free: true, on: { wall, at } } });
  win("w2", hw * 0.2, x0 + hw * 0.8, y0 + hd);
  win("w2", hw * 0.8, x0 + hw * 0.2, y0 + hd);
  win("w0", hw / 2, x0 + hw / 2, y0);
  win("w1", hd / 2, x0 + hw, y0 + hd / 2);
  win("w3", hd / 2, x0, y0 + hd / 2);
  // (plan 154) furnished: a sofa and its table by the left wall, the bed at the back left, the kitchen along the back
  // on the right, a table for two before it
  const F = (kind: string, x: number, y: number, yaw: number, storey = 0) =>
    things.push({ storey, kind, x: r3(x), y: r3(y), yaw, props: { free: true } });
  const ly = y0 + hd - 2.2;
  F("rug", x0 + 1.9, ly, FACE_X);
  F("sofa", x0 + 0.65, ly, FACE_X);
  F("coffee_table", x0 + 1.9, ly, FACE_X);
  F("armchair", x0 + 3.2, ly, FACE_NX);
  F("double_bed", x0 + 1.4, y0 + 1.7, 0);
  F("bedside_table", x0 + 2.9, y0 + 0.55, 0);
  F("counter", x0 + hw - 2.2, y0 + 0.65, 0);
  F("kitchen_stove", x0 + hw - 3.7, y0 + 0.65, 0);
  F("fridge", x0 + hw - 0.7, y0 + 0.65, 0);
  F("farm_table", x0 + hw - 2.4, y0 + hd / 2 + 0.4, 0);
  F("chair", x0 + hw - 2.4, y0 + hd / 2 - 0.35, 0);
  F("chair", x0 + hw - 2.4, y0 + hd / 2 + 1.15, Math.PI);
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
/** (a thing's yaw: its front +v faces (−sin yaw, cos yaw): 0 faces +y, these face +x and −x) */
const FACE_X = r3((3 * Math.PI) / 2);
const FACE_NX = r3(Math.PI / 2);
/** (plan 154) A house of two storeys for a plot `w` × `d` (m): a straight stair up the left wall from the front door's
 *  side (its hole railed round upstairs), a living room and the kitchen below, a bedroom and a reading corner above,
 *  windows round both storeys, a roof over the top. Measured from the lot's corner (a blueprint's). */
export function twoStoreyHouse(seed: string, w: number, d: number): BlueprintData {
  const h = (k: string) => hash01(`${seed}:${k}`);
  const look = LOOKS[Math.floor(h("look") * LOOKS.length) % LOOKS.length];
  const hw = Math.min(w - 6, 9 + Math.round(h("w") * 2));
  const hd = Math.min(d - 8, 9);
  const x0 = r3((w - hw) / 2);
  const y0 = r3((d - hd) / 2 + 1.5);
  const box: XY[] = [
    [x0, y0],
    [x0 + hw, y0],
    [x0 + hw, y0 + hd],
    [x0, y0 + hd],
  ];
  // (the ground storey's walls up to the floor over it — the storey's rise less its slab —, the top one's to its roof)
  const H0 = 3.266;
  const H1 = 2.9;
  const ring = (pre: string, H: number) =>
    box.map((a, i) => ({
      id: `${pre}${i}`,
      a,
      b: box[(i + 1) % 4],
      base: 0,
      height: H,
      front: look.front,
      thick: 0.2,
    }));
  const flight: Flight = {
    id: "st0",
    x: r3(x0 + 0.75),
    y: r3(y0 + hd - 1.0),
    dir: -Math.PI / 2,
    shape: "straight",
    turn: 1,
    width: 1,
    rise: 3.5,
    style: "oak",
    rail: "oak",
  };
  const hole = flightHole(flight);
  const top = flightTop(flight);
  const out = [Math.cos(top.dir), Math.sin(top.dir)];
  const rails = hole
    .map((p, i) => [p, hole[(i + 1) % 4], i] as const)
    .filter(([p, q]) => {
      const m = [(p[0] + q[0]) / 2 - top.at[0], (p[1] + q[1]) / 2 - top.at[1]];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nrm = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L];
      return !(Math.abs(nrm[0] * out[0] + nrm[1] * out[1]) > 0.7 && Math.hypot(m[0], m[1]) < flight.width + 0.6);
    })
    // (along the house's own walls no rail: the wall's there)
    .filter(([p, q]) => !(Math.abs(p[0] - q[0]) < 1e-3 && Math.abs(p[0] - x0) < 0.3))
    .map(([p, q, i]) => ({
      id: `rail-st0-${i}`,
      a: p,
      b: q,
      base: 0,
      height: 0.95,
      front: "p",
      thick: 0.1,
      style: "rail",
    }));
  const tiles: Record<string, string> = {};
  for (let x = Math.ceil(x0); x < x0 + hw; x++)
    for (let y = Math.ceil(y0); y < y0 + hd; y++) tiles[`${x},${y}`] = look.floor;
  const things: BlueprintThing[] = [
    {
      storey: 0,
      kind: "door",
      x: x0 + hw / 2,
      y: y0 + hd,
      yaw: 0,
      props: { free: true, on: { wall: "g2", at: hw / 2 } },
    },
  ];
  const win = (storey: number, wall: string, at: number, x: number, y: number) =>
    things.push({ storey, kind: "window", x, y, yaw: 0, props: { free: true, on: { wall, at } } });
  for (const [st, pre] of [
    [0, "g"],
    [1, "u"],
  ] as const) {
    win(st, `${pre}2`, hw * 0.2, x0 + hw * 0.8, y0 + hd);
    win(st, `${pre}2`, hw * 0.8, x0 + hw * 0.2, y0 + hd);
    win(st, `${pre}0`, hw * 0.65, x0 + hw * 0.65, y0);
    win(st, `${pre}1`, hd / 2, x0 + hw, y0 + hd / 2);
  }
  win(1, "u3", hd * 0.7, x0, y0 + hd * 0.3);
  const F = (storey: number, kind: string, x: number, y: number, yaw: number) =>
    things.push({ storey, kind, x: r3(x), y: r3(y), yaw, props: { free: true } });
  // below: the living room on the right at the front, the kitchen along the back, the dining table between
  const ly = y0 + hd - 2.4;
  F(0, "rug", x0 + hw - 1.9, ly, FACE_NX);
  F(0, "sofa", x0 + hw - 0.65, ly, FACE_NX);
  F(0, "coffee_table", x0 + hw - 1.9, ly, FACE_NX);
  F(0, "armchair", x0 + hw - 3.3, ly, FACE_X);
  F(0, "counter", x0 + hw - 2.2, y0 + 0.65, 0);
  F(0, "kitchen_stove", x0 + hw - 3.7, y0 + 0.65, 0);
  F(0, "fridge", x0 + hw - 0.7, y0 + 0.65, 0);
  F(0, "farm_table", x0 + 4, y0 + hd / 2 - 0.6, 0);
  F(0, "chair", x0 + 4, y0 + hd / 2 - 1.35, 0);
  F(0, "chair", x0 + 4, y0 + hd / 2 + 0.15, Math.PI);
  // above: the bed at the back right, its nightstand, a wardrobe by the front, the reading corner
  F(1, "double_bed", x0 + hw - 1.6, y0 + 1.7, 0);
  F(1, "bedside_table", x0 + hw - 3.1, y0 + 0.55, 0);
  F(1, "wardrobe", x0 + hw - 0.6, y0 + hd - 2.2, FACE_NX);
  F(1, "bookcase", x0 + 3.6, y0 + 0.6, 0);
  F(1, "armchair", x0 + 3.6, y0 + hd - 1.4, Math.PI);
  F(1, "rug", x0 + hw - 2.4, y0 + hd / 2, 0);
  return {
    v: 1,
    w,
    d,
    found: 0,
    storeys: [
      { storey: 0, rise: "normal", walls: ring("g", H0), slabs: [], roofs: [], layers: { tiles, flights: [flight] } },
      {
        storey: 1,
        rise: "normal",
        walls: [...ring("u", H1), ...rails],
        slabs: [{ id: "s1", z: 0, top: ".", outline: box, holes: [hole] }],
        roofs: [{ id: "r1", outline: box, z: H1, kind: look.roof, pitch: 30, ridge: 0 } as Omit<Roof, "floor">],
        layers: {},
      },
    ],
    things,
  };
}
/** (plan 154) The town's houses on its plots: one storey or two, by the seed (each furnished). */
export function townHouse(seed: string, w: number, d: number): BlueprintData {
  return hash01(`${seed}:storeys`) < 0.5 ? starterHouse(seed, w, d) : twoStoreyHouse(seed, w, d);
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
  const roofs = new Map<number, StructOp & { op: "roofs" }>();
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
      const ring: XY[] =
        slabs[0]?.outline ??
        (() => {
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
        ...wallLook(w),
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
        roofs: ro.roofs,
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
        thing: t.kind,
        ...(w ? { t: w.thick ?? 0.2 } : {}),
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
  for (const q of pieces) q.nails = nailsFor(q.bill);
  return { stake, pieces, work };
}
/** (plan 154) A wall's look for its ghost: its height, thickness, the material of its face. */
const wallLook = (w: Wall): Pick<ContractPiece, "h" | "t" | "mat"> => ({
  h: w.height,
  t: w.thick ?? 0.2,
  mat: w.style ? "rail" : (w.front ?? "p").toLowerCase(),
});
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
export function demolishPieces(
  st: Structure,
  levels: readonly Floor[],
  things: readonly WorldObjectDef[],
): ContractPiece[] {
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
        ...wallLook(w),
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
        roofs: rs,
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
        thing: t.kind,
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
