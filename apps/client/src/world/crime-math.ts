import type { CrimeOrder, CrimeSelf } from "@yutopia/shared/crime";

// (plan 147) The criminal's work on my side, the sums: the contact's and the fence's spots, the chop shop's yard, the
// reaches and clocks (a copy — the page mustn't carry shared grounds.ts, which shared crime.ts pulls in for the chop
// shop: crime-math.test.ts checks each against shared), an order's name, what the fence gives back, the lockpick's
// pins and sweet spot by rank, a car still to hotwire, and who's near enough to take the cash of.

/** shared crime.ts CONTACT (upstairs in the Bar: its storey 1) */
export const CONTACT_AT = { key: "bar", storey: 1, x: 450.8, y: -391.4, name: "Nico" } as const;
/** shared crime.ts FENCE (by the chop shop's door, out on the land) */
export const FENCE_AT = { x: 524.2, y: -233.8, name: "Dino" } as const;
export const FENCE_REACH = 2.6;
/** shared grounds.ts CHOP_SHOP's door and yard (x, z on the land) */
export const CHOP_AT = {
  door: { x: 522, z: -232.6 },
  yard: { x0: 510, z0: -246, x1: 534, z1: -233 },
} as const;
/** the yard's middle: where an order's car is driven to */
export const CHOP_YARD = { x: (CHOP_AT.yard.x0 + CHOP_AT.yard.x1) / 2, y: (CHOP_AT.yard.z0 + CHOP_AT.yard.z1) / 2 };
export const CONTACT_ID = "crook:contact";
export const FENCE_ID = "crook:fence";
export const TAKE_REACH = 2.2;
export const BAG_REACH = 7;
export const HOTWIRE_MS = 3000;
/** shared crime.ts TAKE_MS (the handover), HOTWIRE_BEATS, CHOP_INSIDE, PICK_BUSY */
export const TAKE_MS = 1200;
export const HOTWIRE_BEATS = [0.4, 0.62, 0.84] as const;
export const CHOP_INSIDE = { x: 522, z: -226.6, a: Math.PI / 2 } as const;
export const PICK_BUSY = "picklock";
export const ORDER_RANK = 2;
export const FENCE_CUT = 0.15;
export const PICK = { pins: [4, 4, 3, 3, 2], sweet: [0.1, 0.12, 0.14, 0.16, 0.18], reach: 2.4 } as const;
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
export const KIND_NAMES: Record<string, readonly [string, string]> = {
  sedan: ["sedan", "sedã"],
  estate: ["estate", "perua"],
  hatch: ["hatchback", "hatch"],
  van: ["van", "van"],
  offroad: ["SUV", "SUV"],
  pickup: ["pickup", "picape"],
};

/** (plan 153) the hotwire's beat at `k` (0–1): the wires stripped, two coughs, it catches (shared crime.ts wireBeat) */
export type WireBeat = "strip" | "cough1" | "cough2" | "catch";
export function wireBeat(k: number): WireBeat {
  return k < HOTWIRE_BEATS[0] ? "strip" : k < HOTWIRE_BEATS[1] ? "cough1" : k < HOTWIRE_BEATS[2] ? "cough2" : "catch";
}
/** …where the beat `k` is in starts: let go, it drops back there (shared crime.ts beatStart) */
export function beatStart(k: number): number {
  let s = 0;
  for (const b of HOTWIRE_BEATS) if (k >= b) s = b;
  return s;
}
/** (plan 153 F1a) the sack's size for its § (shared crime.ts sackFill) */
export const sackFill = (n: number): number => Math.max(0, Math.min(1, Math.sqrt(Math.max(0, n) / 1500)));
/** (plan 170 phase 6) the sprint's share with the sack on me (shared crime.ts sackSlow) */
export const sackSlow = (n: number): number => 1 - 0.15 * sackFill(n);
/** (plan 153 phase 1) where an order's car was seen, in my language: near the building the server named, or its spot */
export function orderWhere(o: Pick<CrimeOrder, "where" | "x" | "y">, pt: boolean): string {
  if (o.where) return pt ? `perto de ${o.where}` : `near the ${o.where}`;
  return `${Math.round(o.x)}, ${Math.round(o.y)}`;
}

/** "maroon sedan" / "sedã vinho" */
export function orderName(o: Pick<CrimeOrder, "kind" | "colour">, pt: boolean): string {
  const kind = KIND_NAMES[o.kind]?.[pt ? 1 : 0] ?? o.kind;
  const col = CAR_COLOUR_NAMES[o.colour]?.[pt ? 1 : 0] ?? "";
  if (!col) return kind;
  return pt ? `${kind} ${col}` : `${col} ${kind}`;
}

/** What the fence gives back for what's hot (the server's: whole §, his cut kept) */
export const fenceClean = (hot: number): number => Math.round(Math.floor(hot) * (1 - FENCE_CUT));

/** The lockpick by the job's rank (1–5): the pins to set, the sweet spot's width */
export function pickSpec(rank: number): { pins: number; sweet: number } {
  const i = Math.max(0, Math.min(PICK.pins.length - 1, (rank | 0) - 1));
  return { pins: PICK.pins[i], sweet: PICK.sweet[i] };
}

/** A car (its object id) picked open but not hotwired yet: no start till it is */
export const wireNeeded = (self: Pick<CrimeSelf, "picked" | "wired"> | null, obj: string): boolean =>
  !!self && !!obj && self.picked.includes(obj) && !self.wired.includes(obj);

/** How full the bag is (0–1): what's in it of what was in the till */
export const bagShare = (b: { n: number; left: number }): number => {
  const all = b.n + b.left;
  return all > 0 ? Math.max(0, Math.min(1, b.n / all)) : 1;
};

type At = { x: number; y: number };
export interface TakeNpc extends At {
  id: string;
  act: string;
  level: number;
  name: string;
}
export interface TakePlayer extends At {
  sid: string;
  level: number;
  name: string;
  /** hands up (the law's bit) or down */
  held: boolean;
}
/** The nearest one I may take the cash of (within TAKE_REACH, on my floor): a townsperson held up (their act
 *  "hands"), or a player with their hands up or down — none taken by me just now (`skip`). */
export function takeTarget(
  me: At & { level: number },
  npcs: Iterable<TakeNpc>,
  players: Iterable<TakePlayer>,
  skip: (key: string) => boolean,
): { npc?: string; sid?: string; name: string } | null {
  let best: { npc?: string; sid?: string; name: string } | null = null;
  let bd = TAKE_REACH;
  for (const n of npcs) {
    if (n.act !== "hands" || !n.id.startsWith("place:") || n.level !== me.level || skip(`n:${n.id}`)) continue;
    const d = Math.hypot(n.x - me.x, n.y - me.y);
    if (d <= bd) [best, bd] = [{ npc: n.id, name: n.name }, d];
  }
  for (const q of players) {
    if (!q.held || q.level !== me.level || skip(`p:${q.sid}`)) continue;
    const d = Math.hypot(q.x - me.x, q.y - me.y);
    if (d <= bd) [best, bd] = [{ sid: q.sid, name: q.name }, d];
  }
  return best;
}
