// The criminal's work (docs/plan/147-criminal.md): hold-ups (F3a: cash on hand only, up to §500 a hold-up), store
// robbery (a till's clerk fills the bag while you stay), cars stolen to order (F6a: the lockpick and the hotwire,
// delivered undamaged to the chop shop), and getting away — what's taken is hot till the fence makes it clean cash.
// Hired by the contact upstairs in the Bar (F4a), jobs on a burner in the phone's Jobs app. No drugs (F8a); melee is
// its own plan (F7): hold-ups here are at gunpoint. Every crime goes through the law's hooks (plan 146). The
// world-server decides all of it (features/crime.ts); the client draws.

import { CHOP_SHOP } from "./grounds.ts";

export { CHOP_SHOP };

// ── places ───────────────────────────────────────────────────────────────────
/** (F4a) The contact: upstairs in the Bar (its function room — the back room), by the sofa. `storey` 1 of the bar's
 *  space (jobs.ts JobPlace `space:bar:1`). */
export const CONTACT = { key: "bar", storey: 1, x: 450.8, y: -391.4, a: 0, name: "Nico" } as const;
/** The fence: by the chop shop's door in the woods past the farm, out on the land. */
export const FENCE = { x: CHOP_SHOP.door.x + 2.2, y: CHOP_SHOP.door.z - 1.2, a: -Math.PI / 2, name: "Dino" } as const;
export const FENCE_REACH = 2.6;
/** A car's delivered here: stopped in the chop shop's yard, its thief at the wheel. */
export const inChopYard = (x: number, y: number): boolean =>
  x >= CHOP_SHOP.yard.x0 && x <= CHOP_SHOP.yard.x1 && y >= CHOP_SHOP.yard.z0 && y <= CHOP_SHOP.yard.z1;
/** The NPCs of this plan (the law's officers are `cop:N`): their ids in state.npcs. */
export const CONTACT_ID = "crook:contact";
export const FENCE_ID = "crook:fence";

// ── a gun on someone (phase 1) ───────────────────────────────────────────────
/** Aiming (a gun out, MV_AIM) at someone this near, held this long: they react (an NPC by temper, a player told). */
export const AIM_REACH = 12;
/** …within this far of the aim's line (m: a body's width and a hand's shake) */
export const AIM_SLACK = 0.9;
export const AIM_MS = 700;
/** Whether a gun at (ax, ay) aimed along `yaw` (atan2 of y, x) is on someone at (tx, ty): ahead, in reach, near the
 *  line. */
export function aimedAt(ax: number, ay: number, yaw: number, tx: number, ty: number, reach = AIM_REACH): boolean {
  const dx = tx - ax;
  const dy = ty - ay;
  const along = dx * Math.cos(yaw) + dy * Math.sin(yaw);
  if (along <= 0.3 || along > reach) return false;
  const across = Math.abs(-dx * Math.sin(yaw) + dy * Math.cos(yaw));
  return across <= AIM_SLACK + along * 0.03;
}
/** An NPC at gunpoint, by temper: hands up (most), runs, or — a few — draws a gun of their own. */
export type Temper = "comply" | "run" | "draw";
export function temperOf(key: string): Temper {
  const h = hash01(`temper:${key}`);
  return h < 0.65 ? "comply" : h < 0.9 ? "run" : "draw";
}
/** Hands up this long (an NPC), then they let them down — and phone the police. */
export const HANDS_MS = 20_000;
/** One who draws: shots at the one who held them up, then they run. */
export const DRAW = { shots: 3, every: 900, first: 600, hit: 0.45, dmg: 14, reach: 25 } as const;

// ── hold-ups (phase 2, F3a) ──────────────────────────────────────────────────
/** Taking their cash: this near, their hands up, held this long (E). */
export const TAKE_REACH = 2.2;
export const TAKE_MS = 1500;
/** (F3a) the most a hold-up takes — cash on hand only (the bank's safe). */
export const HOLDUP_CAP = 500;
/** What a townsperson carries today (§): theirs by day, taken once. */
export function npcWallet(key: string, day: number): number {
  return 20 + Math.round(hash01(`wallet:${key}:${day}`) * 140);
}

// ── store robbery (phase 3) ──────────────────────────────────────────────────
/** The NPC jobs at a till or counter that keep cash: a gun on them at work is a robbery. */
export const TILL_JOBS: readonly string[] = ["cashier", "clerk", "bartender", "cook", "barista"];
/** Buildings whose clerks aren't a till's (the law's, the clinic's, the HQ's, the hall's). */
export const NO_TILL: readonly string[] = ["station", "clinic", "hq", "hall", "depot", "east", "south"];
/** A till's cash today (§): refilled every day. */
export function tillCash(building: string, day: number): number {
  return 300 + Math.round(hash01(`till:${building}:${day}`) * 600);
}
/** The bag fills this fast while you stay near (§ a second), till the till's empty. */
export const BAG_RATE = 30;
/** Stay this near the clerk (m) or the bag's done. */
export const BAG_REACH = 7;
/** The longest a robbery runs (ms) — the clerk's done after that. */
export const BAG_MAX_MS = 40_000;

// ── locks (phase 4, F6a) ─────────────────────────────────────────────────────
/** The lockpick: the pins to set, by the job's rank (1–5: fewer as you rank up), and the sweet spot's width
 *  (0–1 of the pick's turn). The client plays it; the server's told it's open (no anticheat for now). */
export const PICK = { pins: [4, 4, 3, 3, 2] as const, sweet: [0.1, 0.12, 0.14, 0.16, 0.18] as const, reach: 2.4 };
/** The hotwire: held this long under the dash, then it starts. */
export const HOTWIRE_MS = 3000;

// ── cars to order (phase 5) ──────────────────────────────────────────────────
/** The colours' names (lot.ts CAR_COLOURS, by index). */
export const CAR_COLOUR_NAMES: readonly (readonly [string, string])[] = [
  ["beige", "bege"],
  ["maroon", "vinho"],
  ["slate blue", "azul-ardósia"],
  ["white", "branco"],
  ["black", "preto"],
  ["brown", "marrom"],
  ["grey", "cinza"],
  ["green", "verde"],
  ["orange", "laranja"],
];
/** The kinds an order asks for (a car, not a bus, a plough, a bike). */
export const ORDER_KINDS: readonly string[] = ["sedan", "estate", "hatch", "van", "offroad", "pickup"];
export const KIND_NAMES: Record<string, readonly [string, string]> = {
  sedan: ["sedan", "sedã"],
  estate: ["estate", "perua"],
  hatch: ["hatchback", "hatch"],
  van: ["van", "van"],
  offroad: ["SUV", "SUV"],
  pickup: ["pickup", "picape"],
};
/** The contact's list: this many at once (rank 2 up), a new one after one's done or lapses. */
export const ORDERS = 3;
export const ORDER_RANK = 2;
/** Delivered within this long of taking it (ms). */
export const ORDER_MS = 20 * 60_000;
/** An order's pay (§, base: by rank and the economy's scale) at full condition; its XP. */
export const ORDER_PAY = 450;
export const ORDER_XP = 30;
/** A car's condition (0–1) from its damage (car/damage.ts): its dents, what's come off, fire. */
export function condition(d: { zones: readonly number[]; wreck: number; fire: number }): number {
  if (d.fire >= 2) return 0;
  const dents = d.zones.reduce((a, z) => a + z, 0) / Math.max(1, d.zones.length);
  let off = 0;
  for (let b = d.wreck; b; b &= b - 1) off++;
  return Math.max(0, Math.min(1, 1 - dents * 1.6 - off * 0.08 - (d.fire === 1 ? 0.3 : 0)));
}
/** What an order pays at a condition: under a third, nothing (the contact won't take a wreck). */
export const orderPay = (base: number, cond: number): number => (cond < 0.33 ? 0 : Math.round(base * cond));

// ── what's hot, and the fence (phase 8) ──────────────────────────────────────
/** The fence keeps this share of what's cleaned. */
export const FENCE_CUT = 0.15;
/** XP: a hold-up, a robbery, cleaned at the fence (a share of each §100). */
export const XP = { holdup: 8, robbery: 15, fence: 2 } as const;

// ── the wire ─────────────────────────────────────────────────────────────────
/** An order on the contact's list. */
export interface CrimeOrder {
  id: string;
  /** the car: its object's id (parked) — its vehicle's `car:<obj>` once driven (Vehicle.obj) */
  obj: string;
  /** the car's kind and colour (CAR_COLOUR_NAMES's index) */
  kind: string;
  colour: number;
  /** where it was last seen: near what (en), and its spot */
  where: string;
  x: number;
  y: number;
  pay: number;
  /** taken by me (its time left: until, ms) */
  mine: boolean;
  until: number;
}
/** The burner (crime:board): the contact's list, my rank's reach. */
export interface CrimeBoard {
  orders: CrimeOrder[];
  /** the rank orders open at */
  ordersAt: number;
}
/** What the server tells me of my crimes (`crime`). */
export interface CrimeSelf {
  /** hot cash (§): the fence makes it clean */
  hot: number;
  /** the order I took (its id) */
  order: string;
  /** a robbery under way: the bag so far, the till's left, where the clerk is */
  bag: { n: number; left: number; x: number; y: number } | null;
  /** cars I may open (picked) / start (hotwired): object or vehicle ids */
  picked: string[];
  wired: string[];
}
/** To the one held up (a player): who has a gun on them. */
export interface CrimeAimed {
  by: string;
  sid: string;
}

/** A hash of a string to 0–1 (the same everywhere). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
