// Transport (docs/plan/145-transport.md): the board of loads — food, parcels, cargo, taxi fares, the bus line — and
// their pay rules. The world-server makes the loads (features/transport.ts) and decides when one's done; this is the
// data and the sums both sides read. Pay goes through plan 144's jobs.done (by rank, the Economy's scale).

import { SPECS } from "./car/specs.ts";
import { TRAILER_BACK, trailerBack } from "./car/trailer.ts";
import { RANK_XP } from "./jobs.ts";

export const LOAD_KINDS = ["food", "parcels", "cargo", "taxi", "bus"] as const;
export type LoadKind = (typeof LOAD_KINDS)[number];
export const isLoadKind = (k: unknown): k is LoadKind =>
  typeof k === "string" && (LOAD_KINDS as readonly string[]).includes(k);

/** (F1a) each kind opens at a rank of the Transport job. */
export const KIND_RANK: Record<LoadKind, number> = { food: 1, parcels: 1, cargo: 2, taxi: 3, bus: 4 };
export const KIND_NAME: Record<LoadKind, readonly [string, string]> = {
  food: ["Food", "Comida"],
  parcels: ["Parcels", "Encomendas"],
  cargo: ["Cargo", "Carga"],
  taxi: ["Taxi", "Táxi"],
  bus: ["Bus", "Ônibus"],
};

/** A place on a load's way: out on the land (x, z), what it's called, whose (an NPC's key, a player's uid). */
export interface Stop {
  x: number;
  z: number;
  name: string;
  /** the building it's at (grounds.ts BUILDINGS' key), if any */
  building?: string;
  /** the NPC it's for (their cast key) */
  npc?: string;
  /** the player it's for */
  uid?: number;
  /** done (a parcel route's stop handed over, a bus stop served) */
  done?: boolean;
}

/** What a load is made of, carried by hand or on a vehicle (a job item: never in the pack, never saved). */
export type CargoKind = "bag" | "pizza" | "parcel" | "crate" | "milk" | "hay" | "timber" | "tools" | "log";
export const CARGO: Record<
  CargoKind,
  {
    name: readonly [string, string] /** boot places one takes */;
    size: number /** breaks easily (0–1) */;
    frail: number /** both hands */;
    carry: boolean;
  }
> = {
  bag: { name: ["Food bag", "Sacola de comida"], size: 1, frail: 0.3, carry: false },
  pizza: { name: ["Pizza boxes", "Caixas de pizza"], size: 1, frail: 0.3, carry: true },
  parcel: { name: ["Parcel", "Encomenda"], size: 1, frail: 0.2, carry: true },
  crate: { name: ["Crate", "Caixote"], size: 2, frail: 0.5, carry: true },
  milk: { name: ["Milk churns", "Latões de leite"], size: 2, frail: 0.6, carry: true },
  hay: { name: ["Hay bales", "Fardos de feno"], size: 3, frail: 0.05, carry: true },
  timber: { name: ["Timber", "Madeira"], size: 4, frail: 0.1, carry: true },
  tools: { name: ["Tool chests", "Caixas de ferramentas"], size: 2, frail: 0.15, carry: true },
  // (plan 148) a log off a felled tree: on the shoulder, or hauled in a pickup's bed, a truck, a trailer
  log: { name: ["Logs", "Toras"], size: 3, frail: 0, carry: true },
};

/** (held.ts) what a cargo's held as in the hands; and back */
export const heldOfCargo = (c: CargoKind): `load_${CargoKind}` => `load_${c}`;
export const cargoOfHeld = (k: string): CargoKind | null => {
  const c = k.startsWith("load_") ? k.slice(5) : "";
  return Object.hasOwn(CARGO, c) ? (c as CargoKind) : null;
};
/** A load set down (or spilled, or stolen) lies as a Drop of item `load:<cargo>` — the job's, never the case's. */
export const loadDrop = (c: CargoKind): string => `load:${c}`;
export const isLoadDrop = (item: string): boolean => item.startsWith("load:");
export const cargoOfDrop = (item: string): CargoKind | null => {
  const c = isLoadDrop(item) ? item.slice(5) : "";
  return Object.hasOwn(CARGO, c) ? (c as CargoKind) : null;
};
/** A trolley takes this many boot places of a load at once (F7a), small things only (size ≤ 2). */
export const TROLLEY_PLACES = 6;
export const trolleyTakes = (c: CargoKind): number =>
  CARGO[c].size <= 2 ? Math.floor(TROLLEY_PLACES / CARGO[c].size) : 0;

/** Who asked for it. */
export type Orderer = { npc: string; name: string } | { uid: number; name: string } | { town: true; name: string };

/** One load on the board (or taken). */
export interface Load {
  id: string;
  kind: LoadKind;
  /** where it's picked up (food: the kitchen; parcels: the post office; cargo: its dock; taxi: the fare's kerb;
   *  bus: the first stop) */
  from: Stop;
  /** where it goes: one drop, or a parcel route's / the bus line's stops, in order */
  to: Stop[];
  cargo: CargoKind | null;
  /** how many of it (boxes, parcels; a fare: 1) */
  n: number;
  /** the pay at rank 1 when done well (§) — jobs.done scales it by rank and the Economy */
  pay: number;
  xp: number;
  /** the time it's given, from when it's taken (ms) */
  time: number;
  /** the way's length (m, along the roads when known) */
  dist: number;
  who: Orderer;
  /** the vehicles it needs (null: any — on foot even) */
  needs: VehicleClass | null;
  /** made at (ms) — off the board after BOARD_MS untaken */
  at: number;
  /** taken: by whom, when, in what */
  taken?: { uid: number; at: number; vehicle?: string; own?: boolean };
  /** what's happened to it: picked up, its damage (0–1), what's left of a route */
  picked?: boolean;
  damage?: number;
}

/** What vehicle a load needs. */
export type VehicleClass = "car" | "van" | "truck" | "lorry";
/** The boot places each class gives at least (a load bigger than any of your own cars needs the depot's). */
export const CLASS_PLACES: Record<VehicleClass, number> = { car: 4, van: 10, truck: 18, lorry: 40 };

/** A load's room on board (boot places). */
export const loadSize = (l: Pick<Load, "cargo" | "n">): number => (l.cargo ? CARGO[l.cargo].size * l.n : 0);

/** Untaken, a load leaves the board after this. */
export const BOARD_MS = 10 * 60_000;
/** At most this many on the board at once (each kind its share). */
export const BOARD_MAX = 12;
/** Taken and not done in time × this: failed, given back. */
export const GIVE_UP_AFTER = 3;
/** Within this of a stop (m), on foot, a hand-over counts; a bus stop's from the bus's door. */
export const DROP_REACH = 3.5;
export const STOP_REACH = 9;

/** Where a vehicle's load goes in and out (world x/z): `out` m behind its back — a lorry's, its trailer's doors (its
 *  angle to the tractor `rel`); anything else's, its body's tail. */
export function backPoint(
  kind: string,
  x: number,
  z: number,
  a: number,
  rel = 0,
  out = 0.35,
): { x: number; z: number } {
  if (kind === "lorry") {
    const b = trailerBack(x, z, a, rel);
    const t = a + rel;
    return { x: b.x - Math.cos(t) * out, z: b.z - Math.sin(t) * out };
  }
  const r = (SPECS[kind as keyof typeof SPECS]?.body.behind ?? 2.2) + out;
  return { x: x - Math.cos(a) * r, z: z - Math.sin(a) * r };
}
/** (the trailer's length behind its kingpin, for the bed) */
export const LORRY_BACK = TRAILER_BACK;

// ── the pay (F3a, F4a, F2a) ─────────────────────────────────────────────────
/** Your own vehicle pays this much more (no depot van's wear). */
export const OWN_BONUS = 0.15;
/** Done in under this share of its time: a tip of TIP (food, taxi). */
export const TIP_EARLY = 0.6;
export const TIP = 0.2;

/** (F4a) Food's warmth (1 hot, 0 cold) `ms` after it was handed over, its time `time`: hot through its time, then
 *  cooling to cold at twice it. */
export function warmth(ms: number, time: number): number {
  if (ms <= time) return 1;
  return Math.max(0, 1 - (ms - time) / time);
}

/** What a done load pays at rank 1 (§), before the rank and the Economy: its pay, less its damage, less late (food:
 *  by its warmth; others: down to half at twice its time), a tip for early (food, taxi), own vehicle's bonus. */
export function payFor(
  l: Pick<Load, "kind" | "pay" | "time">,
  o: { ms: number; damage?: number; own?: boolean },
): {
  pay: number;
  late: number;
  tip: number;
  damage: number;
} {
  const base = l.pay * (o.own ? 1 + OWN_BONUS : 1);
  const damage = Math.max(0, Math.min(1, o.damage ?? 0));
  const onTime =
    l.kind === "food"
      ? 0.5 + 0.5 * warmth(o.ms, l.time)
      : o.ms <= l.time
        ? 1
        : Math.max(0.5, 1 - 0.5 * ((o.ms - l.time) / l.time));
  const tipped = (l.kind === "food" || l.kind === "taxi") && o.ms <= l.time * TIP_EARLY && damage < 0.1;
  const after = base * onTime * (1 - damage);
  const tip = tipped ? base * TIP : 0;
  return {
    pay: Math.max(0, Math.round(after + tip)),
    late: Math.round(base * (1 - onTime)),
    tip: Math.round(tip),
    damage: Math.round(base * onTime * damage),
  };
}

/** A load's pay and XP from its kind and length: longer, bigger, later kinds pay more. */
export function priceOf(kind: LoadKind, dist: number, n = 1): { pay: number; xp: number; time: number } {
  const km = dist / 1000;
  switch (kind) {
    case "food":
      // (from the pick-up: a minute and a half, and a scooter's pace — on foot, running, in time over a few hundred m)
      return { pay: Math.round(35 + 30 * km), xp: 12, time: Math.round(90_000 + km * 150_000) };
    case "parcels":
      return { pay: Math.round(20 * n + 25 * km), xp: 4 * n, time: Math.round(90_000 + n * 45_000 + km * 90_000) };
    case "cargo":
      return { pay: Math.round(60 + 12 * n + 55 * km), xp: 20 + 2 * n, time: Math.round(120_000 + km * 100_000) };
    case "taxi":
      return { pay: Math.round(25 + 45 * km), xp: 15, time: Math.round(45_000 + km * 80_000) };
    case "bus":
      return { pay: Math.round(15 * n + 20 * km), xp: 6 * n, time: Math.round(n * 70_000 + km * 60_000) };
  }
}

/** The taxi's meter: §3 down, §1.20 each 100 m (shown; the pay's the fare's priceOf). */
export const meter = (m: number): number => Math.round(3 + (m / 100) * 1.2);

/** The kinds open at Transport XP `xp`. */
export function kindsAt(xp: number): LoadKind[] {
  let rank = 1;
  for (let i = 1; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) rank = i + 1;
  return LOAD_KINDS.filter((k) => KIND_RANK[k] <= rank);
}

/** A load as the board shows it (en, pt): "Food · Diner → Ana's home". */
export function loadLine(l: Pick<Load, "kind" | "from" | "to">, pt = false): string {
  const last = l.to[l.to.length - 1];
  const many = l.to.length > 1 ? ` (${l.to.length})` : "";
  return `${KIND_NAME[l.kind][pt ? 1 : 0]} · ${l.from.name} → ${last?.name ?? "?"}${many}`;
}

// ── vehicles: the boot places each kind gives (F1: your own car too, if the load fits its boot) ──
/** Boot places by car kind (shared car/specs.ts CarKind; a kind not here carries nothing). The scooter's box takes one
 *  food bag; the depot's box truck and lorry the big loads. */
export const PLACES: Readonly<Record<string, number>> = {
  sedan: 4,
  hatch: 4,
  estate: 6,
  offroad: 5,
  pickup: 8,
  van: 10,
  snowcat: 2,
  scooter: 1,
  boxtruck: 18,
  lorry: 40,
};
export const placesOf = (kind: string): number => PLACES[kind] ?? 0;
/** (plan 148) What logs ride in: an open bed or a big back — not a car's boot. */
export const LOG_KINDS: readonly string[] = ["pickup", "boxtruck", "lorry"];
/** May this kind carry this cargo at all (the scooter's box: a food bag or pizzas only; logs: LOG_KINDS). */
export const carries = (kind: string, c: CargoKind): boolean =>
  placesOf(kind) > 0 && (kind !== "scooter" || c === "bag" || c === "pizza") && (c !== "log" || LOG_KINDS.includes(kind));
/** The smallest class a load fits (null: in the hands — a food bag, a parcel round on foot). */
export function classFor(size: number): VehicleClass | null {
  if (size <= 1) return null;
  for (const c of ["car", "van", "truck", "lorry"] as const) if (size <= CLASS_PLACES[c]) return c;
  return "lorry";
}

// ── the cargo's docks (F1a's cargo): where loads are made and where they go ──
export interface Dock {
  /** the building (grounds.ts BUILDINGS' key) whose door it's at */
  building: string;
  /** what's loaded there */
  makes: CargoKind[];
}
export const DOCKS: readonly Dock[] = [
  { building: "depot", makes: ["crate", "parcel"] },
  { building: "barn", makes: ["hay", "milk"] },
  { building: "silo", makes: ["hay"] },
  { building: "farmhouse", makes: ["milk"] },
  { building: "hardware", makes: ["timber", "tools"] },
  { building: "market", makes: ["crate"] },
  { building: "motors", makes: ["tools"] },
  { building: "gas", makes: [] },
  { building: "skatehall", makes: [] },
  { building: "hotel", makes: [] },
  { building: "diner", makes: [] },
  { building: "lake-boathouse", makes: [] },
  { building: "rest-hut", makes: [] },
];
/** The kitchens food's picked up at. */
export const KITCHENS = ["diner", "bakery", "bar"] as const;
/** Within this of a dock (m), a vehicle's back: loaded or unloaded at once — the back-in (F6a). */
export const DOCK_REACH = 5;
/** Within this of a vehicle's back (m), a load's put in or taken out by hand. */
export const BOOT_REACH = 2.4;
/** Stopped: slower than this (m/s). */
export const STOPPED = 1.2;

// ── what the client's shown ──
/** A load on the board, as its taker sees it. */
export interface BoardLoad {
  id: string;
  kind: LoadKind;
  from: Stop;
  to: Stop[];
  cargo: CargoKind | null;
  n: number;
  /** what it pays you at your rank (§), done well */
  pay: number;
  xp: number;
  time: number;
  dist: number;
  who: string;
  /** a player's order (sorted first) */
  player: boolean;
  needs: VehicleClass | null;
  /** ms left on the board */
  left: number;
}
/** My run under way. */
export interface RunView {
  id: string;
  kind: LoadKind;
  line: string;
  cargo: CargoKind | null;
  n: number;
  /** still to pick up at its start, in my hands (a trolley's: more than one), in vehicles (by car), given */
  left: number;
  hand: number;
  trolley: boolean;
  aboard: { car: string; n: number }[];
  given: number;
  lost: number;
  /** 0–1 */
  damage: number;
  /** ms since taken, since picked up (food's warmth), its time */
  ms: number;
  hotMs: number;
  time: number;
  /** where to now: the pick-up, the next stop, the fare */
  leg: Stop | null;
  from: Stop;
  to: Stop[];
  /** taxi: the fare's state; the meter (m driven with them aboard) */
  fare: "walk" | "wait" | "on" | null;
  meterM: number;
  pay: number;
  own: boolean;
}
export interface TransportView {
  board: BoardLoad[];
  run: RunView | null;
  /** my Transport XP's kinds open */
  kinds: LoadKind[];
  /** on duty for Transport */
  duty: boolean;
}
export interface LoadDone {
  id: string;
  kind: LoadKind;
  pay: number;
  tip: number;
  late: number;
  damage: number;
  given: number;
  n: number;
  failed?: boolean;
}
