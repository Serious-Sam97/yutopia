// Transport (docs/plan/145-transport.md): the board of loads — food, parcels, cargo, taxi fares, the bus line — and
// their pay rules. The world-server makes the loads (features/transport.ts) and decides when one's done; this is the
// data and the sums both sides read. Pay goes through plan 144's jobs.done (by rank, the Economy's scale).

import { SPECS } from "./car/specs.ts";
import { TRAILER, TRAILER_BACK, trailerBack } from "./car/trailer.ts";
import { BAY_BUMP, type BayPose, bayPose, DOCKING_BONUS } from "./docks.ts";
import { RANK_XP } from "./jobs.ts";

export const LOAD_KINDS = ["food", "parcels", "cargo", "taxi", "bus"] as const;
export type LoadKind = (typeof LOAD_KINDS)[number];
export const isLoadKind = (k: unknown): k is LoadKind =>
  typeof k === "string" && (LOAD_KINDS as readonly string[]).includes(k);

/** (plan 168 phase 16) The Fleet boss's express loads: this rank, this share of a load's time, this much of its pay. */
export const EXPRESS = { rank: 5, time: 0.6, pay: 1.6, xp: 1.5 } as const;
/** (F1a) each kind opens at a rank of the Transport job. */
export const KIND_RANK: Record<LoadKind, number> = { food: 1, parcels: 1, cargo: 2, taxi: 3, bus: 4 };
export const KIND_NAME: Record<LoadKind, readonly [string, string]> = {
  food: ["Food", "Comida"],
  parcels: ["Parcels", "Encomendas"],
  cargo: ["Cargo", "Carga"],
  taxi: ["Taxi", "Táxi"],
  bus: ["Bus", "Ônibus"],
};

/** (plan 151) What a stop is, for its name in either language (`stopName`): a building's door, its dock, someone's
 *  home, a bus stop by a building, a fare at the kerb, a player where they stood, a player's parcel. */
export type StopTag = "door" | "dock" | "home" | "bus" | "kerb" | "me" | "parcel" | "trailer";
/** A place on a load's way: out on the land (x, z), what it's called, whose (an NPC's key, a player's uid). */
export interface Stop {
  x: number;
  z: number;
  /** its name in English (the server's words, the logs'); the client names it from `tag` (`stopName`) */
  name: string;
  /** (plan 151) what it is — with `building` and `who`, named in Portuguese too */
  tag?: StopTag;
  /** (plan 151) a person's name in it (an NPC's home, a fare, a player) */
  who?: string;
  /** (plan 151) a bus stop's number on its line (1…) */
  no?: number;
  /** (plan 151 F4a) nobody in at this door: a parcel's left on the mat */
  out?: boolean;
  /** (plan 151 F5a) a bus stop with nobody to get on or off when it was reached: passed, paid as served */
  skipped?: boolean;
  /** (plan 168 phase 12) a bus stop: when it's due (ms from the shift's start); served early, on time, late */
  due?: number;
  when?: BusWhen;
  /** the building it's at (grounds.ts BUILDINGS' key), if any */
  building?: string;
  /** (plan 168 phase 8) a pick-up inside: at the kitchen's pass, the post office's counter (x/z are there) */
  inside?: boolean;
  /** (plan 168 phase 3) a dock's pallets' place, beside its bay */
  stack?: { x: number; z: number };
  /** the NPC it's for (their cast key) */
  npc?: string;
  /** the player it's for */
  uid?: number;
  /** (plan 168 F2a) a dock's bay (shared docks.ts): its origin on the wall, the heading out of it — the stop itself is
   *  a point in the bay */
  bay?: { x: number; z: number; a: number };
  /** (plan 159 F3a) its building's door itself (world x/z) — the stop's a step out from it */
  door?: [number, number];
  /** done (a parcel route's stop handed over, a bus stop served) */
  done?: boolean;
}

/** What a load is made of, carried by hand or on a vehicle (a job item: never in the pack, never saved). */
export type CargoKind = "bag" | "pizza" | "parcel" | "crate" | "milk" | "hay" | "timber" | "tools" | "log" | "glass";
/** (plan 168 phase 16) Glass is the Senior driver's (rank 4): the board shows its loads from there up. */
export const GLASS_RANK = 4;
export const CARGO: Record<
  CargoKind,
  {
    name: readonly [string, string] /** boot places one takes */;
    size: number /** breaks easily (0–1) */;
    frail: number /** both hands */;
    carry: boolean /** (plan 151 F6a) one's weight (kg): the payload a vehicle carries, how a carry slows you */;
    kg: number;
  }
> = {
  bag: { name: ["Food bag", "Sacola de comida"], size: 1, frail: 0.3, carry: false, kg: 3 },
  pizza: { name: ["Pizza boxes", "Caixas de pizza"], size: 1, frail: 0.3, carry: false, kg: 2 },
  parcel: { name: ["Parcel", "Encomenda"], size: 1, frail: 0.2, carry: true, kg: 6 },
  crate: { name: ["Crate", "Caixote"], size: 2, frail: 0.5, carry: true, kg: 22 },
  milk: { name: ["Milk churns", "Latões de leite"], size: 2, frail: 0.6, carry: true, kg: 40 },
  hay: { name: ["Hay bales", "Fardos de feno"], size: 3, frail: 0.05, carry: true, kg: 25 },
  timber: { name: ["Timber", "Madeira"], size: 4, frail: 0.1, carry: true, kg: 35 },
  tools: { name: ["Tool chests", "Caixas de ferramentas"], size: 2, frail: 0.15, carry: true, kg: 28 },
  // (plan 148) a log off a felled tree: on the shoulder, or hauled in a pickup's bed, a truck, a trailer
  log: { name: ["Logs", "Toras"], size: 3, frail: 0, carry: true, kg: 110 },
  // (plan 168 phase 16) panes in a frame, stood on edge: the Senior driver's — a knock a crate shrugs off cracks one
  glass: { name: ["Glass panes", "Vidros"], size: 3, frail: 0.95, carry: true, kg: 30 },
};
/** each load's box: width (across the chest), height, depth (m) — drawn (cargo3d), on Jolt, and what fits in a back
 *  (car/beds.ts, plan 159) */
export const CARGO_BOX: Record<CargoKind, [number, number, number]> = {
  bag: [0.28, 0.32, 0.16],
  pizza: [0.36, 0.15, 0.36],
  parcel: [0.4, 0.3, 0.3],
  crate: [0.6, 0.4, 0.42],
  milk: [0.34, 0.6, 0.34],
  hay: [0.8, 0.42, 0.45],
  timber: [0.36, 0.15, 1.4],
  tools: [0.6, 0.32, 0.3],
  // (plan 148) a log off a felled tree: lying along its depth
  log: [0.32, 0.32, 2.4],
  // (plan 168 phase 16) a frame of panes on edge
  glass: [0.84, 0.62, 0.16],
};

// ── (plan 168 phase 3, F1a) pallets ──
/** How many of a cargo ride a pallet (none: it never does — carried loose). */
export const PALLET: Partial<Record<CargoKind, number>> = { crate: 4, milk: 6, hay: 4, timber: 4, tools: 4 };
/** A load this big (boot places) and up comes on pallets. */
export const PALLET_FROM = 8;
/** A load's units a pallet (0: it's loose — by hand, by trolley). */
export const palletOf = (c: CargoKind | null, n: number): number =>
  c && PALLET[c] && CARGO[c].size * n >= PALLET_FROM ? (PALLET[c] as number) : 0;
/** How many pallets `n` of it make (0: loose). */
export const palletsOf = (c: CargoKind | null, n: number): number => {
  const per = palletOf(c, n);
  return per ? Math.ceil(n / per) : 0;
};
/** The dock hand brings a pallet this often (ms), the truck in the bay. */
export const DOCK_HAND_MS = 12_000;
/** The dock hands' hours (from, to): at night there's none — the pallets are yours, on the forklift. */
export const DOCK_HAND_HOURS = [6, 20] as const;
export const dockHandIn = (hour: number, hours: readonly [number, number] = DOCK_HAND_HOURS): boolean =>
  hour >= hours[0] && hour < hours[1];

// ── (plan 168 phase 3, F1a) the forklift ──
/** Its forks: how high they go (m, at 1), how fast (of that a second); set down at or under `low`, at a truck's bed at
 *  or over `up`; their point this far ahead of its middle, within `reach` of the pallets' place (`stack`) or of the
 *  truck; `still`: stopped enough to take or leave one (m/s). Carried higher than `tipH` faster than `tipV` (m/s): off
 *  the forks, its boxes lost. */
export const FORK = {
  lift: 1.6,
  rate: 0.6,
  low: 0.12,
  up: 0.35,
  point: 1.75,
  stack: 1.7,
  reach: 2.7,
  still: 0.8,
  tipH: 0.55,
  tipV: 3.2,
} as const;
/** What rides a pallet, in order: a Vehicle's `pal` is 1 + its place here (0: its forks bare). */
export const PALLET_KINDS = Object.keys(PALLET) as CargoKind[];
export const palletCode = (c: CargoKind | null): number => (c ? PALLET_KINDS.indexOf(c) + 1 : 0);
export const cargoOfPallet = (code: number): CargoKind | null => PALLET_KINDS[code - 1] ?? null;
/** The forks' point of a forklift at (x, z) heading `a`. */
export const forkPoint = (x: number, z: number, a: number) => ({
  x: x + Math.cos(a) * FORK.point,
  z: z + Math.sin(a) * FORK.point,
});
/** How far a point is from a vehicle's body's middle line (its back's point to its middle, a little past). */
export function offBody(p: { x: number; z: number }, back: { x: number; z: number }, mid: { x: number; z: number }) {
  const dx = mid.x - back.x;
  const dz = mid.z - back.z;
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1.3, ((p.x - back.x) * dx + (p.z - back.z) * dz) / l2));
  return Math.hypot(p.x - (back.x + dx * t), p.z - (back.z + dz * t));
}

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
// ── (plan 168 phase 4, F8a) by hand ──
/** Parcels stack this high in the arms (a sprint, a jump or a bump tips the top one off). */
export const ARMS_STACK = 3;
/** A load in the hands at or over this weight (carryWeight) tires: after `BREATH_AFTER` ms carried, slower by
 *  `BREATH_SLOW` — never stopped. Set down, the breath's back. */
export const BREATH_FROM = 0.45;
export const BREATH_AFTER = 30_000;
export const BREATH_SLOW = 0.8;
/** What a load takes: dropped (G tapped) — a share of its `frail`; the top parcel tipped off; a trolley tipped. */
export const KNOCK = { drop: 0.15, tip: 0.2, trolley: 0.25 } as const;
/** A stack of parcels in the arms rides in Player.heldAt as its count (2…ARMS_STACK); anything else there is a time. */
export const armsStack = (held: string, heldAt: number | undefined): number =>
  held === "load_parcel" && Number(heldAt) >= 2 && Number(heldAt) <= ARMS_STACK ? Math.round(Number(heldAt)) : 1;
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
  /** (plan 168 phase 16) an express load: a short clock, the best pay — the Fleet boss's (EXPRESS) */
  express?: boolean;
  /** (plan 168 phase 10, F5a) drop-and-hook: a trailer standing loaded in its sender's bay — hitched, hauled, backed
   *  into the receiver's bay and dropped there */
  hook?: boolean;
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
/** (plan 159 F3a) Within this of a stop's door itself (m), on foot, a hand-over counts too: the reach to the door. */
export const DOOR_REACH = 2.4;
/** Am I at this stop on foot: within `reach` of its point, or (a door's, not a dock's) at its door. */
export const atStop = (s: Stop, x: number, z: number, reach: number, door = true): boolean =>
  Math.hypot(x - s.x, z - s.z) <= reach || (door && !!s.door && Math.hypot(x - s.door[0], z - s.door[1]) <= DOOR_REACH);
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
// ── (plan 168 phase 10, F5a) drop-and-hook ──
export const HOOK = {
  /** of the board's lorry loads, this share a trailer standing loaded */
  share: 0.6,
  /** the empty one hitched again and taken back to the depot's yard: this share of the load's pay on top */
  bonus: 0.25,
  /** …within this long of the drop (ms); after, the yard fetches it itself */
  back: 15 * 60_000,
  /** the depot's yard: this near its door (m) */
  yard: 60,
} as const;
/** Where a trailer stands backed into a bay (its kingpin and heading: car/trailer.ts TrailerDrop): its doors half a
 *  metre off the bumpers, straight down the middle. */
export function hookDrop(bay: { x: number; z: number; a: number }): { x: number; z: number; a: number } {
  const along = BAY_BUMP + 0.5 + TRAILER_BACK;
  return { x: bay.x + Math.cos(bay.a) * along, z: bay.z + Math.sin(bay.a) * along, a: bay.a };
}
/** (plan 168 phase 2, F2a) How a vehicle sits in a dock's bay (docks.ts bayPose): what's backed in is its body — a
 *  lorry's, its trailer — its tail, its heading, its length; and that body's width. */
export function dockPose(
  bay: { x: number; z: number; a: number },
  kind: string,
  x: number,
  z: number,
  a: number,
  rel = 0,
): { pose: BayPose; width: number } {
  const b = backBody(kind, x, z, a, rel);
  return { pose: bayPose(bay, b.tail, b.a, b.len), width: b.width };
}
/** What's backed in of a vehicle: its body — a lorry's, its trailer — its tail (world x/z), heading, length, width. */
export function backBody(
  kind: string,
  x: number,
  z: number,
  a: number,
  rel = 0,
): { tail: { x: number; z: number }; a: number; len: number; width: number } {
  const tail = backPoint(kind, x, z, a, rel, 0);
  if (kind === "lorry") return { tail, a: a + rel, len: TRAILER.length, width: TRAILER.width };
  const b = SPECS[kind as keyof typeof SPECS]?.body;
  return { tail, a, len: b ? b.ahead + b.behind : 4.5, width: b?.width ?? 1.9 };
}
/** A docking's grade as a letter: A from 0.85, B from 0.6, C from 0.3, else D. */
export const dockLetter = (g: number): "A" | "B" | "C" | "D" =>
  g >= 0.85 ? "A" : g >= 0.6 ? "B" : g >= 0.3 ? "C" : "D";
/** The kinds with a rear camera (a key, driving): the ones you can't see out of the back of. */
export const REAR_CAM: ReadonlySet<string> = new Set(["van", "boxtruck", "lorry", "bus", "ploughtruck"]);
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

/** (plan 151 F3a) A taxi's pay is its meter's, held to this share of the route's price either way. */
export const METER_MIN = 0.8;
export const METER_MAX = 1.4;
/** (plan 151) A taxi's smooth-ride tip loses this share for each hard brake, each hit, with a fare aboard. */
export const ROUGH_BRAKE = 0.25;
export const ROUGH_HIT = 0.5;
/** (plan 151) Braking harder than this (m/s²) with a fare aboard: a hard brake. */
export const HARD_BRAKE = 7;
/** (plan 151 F4a) A parcel left on the mat (nobody in) pays this share. */
export const MAT_PAY = 0.8;
/** (plan 151 F2a) A run done within CHAIN_MS of the last: +CHAIN_STEP of its pay, up to +CHAIN_MAX. */
export const CHAIN_MS = 120_000;
export const CHAIN_STEP = 0.1;
export const CHAIN_MAX = 0.5;
/** The chain a run done `now` earns, the last done at `lastAt` with its chain `prev` (none before: 0). */
export const chainNext = (prev: number, lastAt: number, now: number): number =>
  lastAt > 0 && now - lastAt <= CHAIN_MS ? Math.min(CHAIN_MAX, Math.round((prev + CHAIN_STEP) * 100) / 100) : 0;
/** (plan 151 F5a) A bus stop held this long (ms), doors open, is served. */
export const BUS_HOLD_MS = 4000;

/** The lines of a done load's pay (§ at rank 1 — the server scales each with the rank), the done card's. */
export interface PaySum {
  /** all of it */
  pay: number;
  late: number;
  tip: number;
  damage: number;
  /** your own vehicle's bonus (F3a) */
  own: number;
  /** the chain's bonus (F2a) */
  chain: number;
  /** taxi: the meter over (+) or under (−) the route's price (F3a) */
  meter: number;
  /** taxi: the smooth-ride tip lost to hard brakes and hits */
  rough: number;
  /** (plan 168 F2a) cargo: what the dockings' grade added */
  dock: number;
  /** parcels left on the mat: what they didn't pay (F4a) */
  mat: number;
}
/** What a done load pays at rank 1 (§), before the rank and the Economy: its pay (a taxi's by its meter, F3a), less
 *  its damage, less late (food: by its warmth; others: down to half at twice its time), a tip (food: for early; a
 *  taxi: for a smooth ride, more for early), own vehicle's bonus, parcels on the mat at MAT_PAY, the chain's bonus. */
export function payFor(
  l: Pick<Load, "kind" | "pay" | "time">,
  o: {
    ms: number;
    damage?: number;
    own?: boolean;
    /** taxi: metres on the meter (none: the route's price) */
    meterM?: number;
    brakes?: number;
    hits?: number;
    /** (plan 168 phase 11) taxi: seconds on the meter; the fare's mood; the route's metres (a tourist's long way) */
    meterS?: number;
    mood?: FareMood;
    route?: number;
    /** the share of the load left on mats (0–1) */
    mat?: number;
    /** the chain's bonus share (chainNext) */
    chain?: number;
    /** (plan 168 F2a) cargo: the dockings' grade, 0–1 (none backed in: left out) */
    dock?: number;
  },
): PaySum {
  let price = l.pay;
  if (l.kind === "taxi" && o.meterM !== undefined)
    price = Math.max(l.pay * METER_MIN, Math.min(l.pay * METER_MAX, meter(o.meterM, o.meterS)));
  const mood = l.kind === "taxi" && o.mood ? MOODS[o.mood] : null;
  const own = o.own ? price * OWN_BONUS : 0;
  const base = price + own;
  const damage = Math.max(0, Math.min(1, o.damage ?? 0));
  const onTime =
    l.kind === "food"
      ? 0.5 + 0.5 * warmth(o.ms, l.time)
      : o.ms <= l.time
        ? 1
        : Math.max(0.5, 1 - 0.5 * (mood ? mood.late : 1) * ((o.ms - l.time) / l.time));
  let tip = 0;
  let rough = 0;
  if (l.kind === "food") tip = o.ms <= l.time * TIP_EARLY && damage < 0.1 ? base * TIP : 0;
  else if (l.kind === "taxi" && (o.ms <= l.time || mood?.late === 0)) {
    // (plan 168 phase 11: by their mood — how much early counts, how much a rough ride; a tourist's long way)
    const early = o.ms <= l.time * TIP_EARLY ? 1 + 0.5 * (mood ? mood.early : 1) : 1;
    const long = mood?.long && o.route && (o.meterM ?? 0) >= o.route * mood.long ? 1.5 : 1;
    const full = base * TIP * early * long;
    const smooth = Math.max(
      0,
      1 - (mood ? mood.ride : 1) * (ROUGH_BRAKE * (o.brakes ?? 0) + ROUGH_HIT * (o.hits ?? 0)),
    );
    tip = full * smooth;
    rough = full - tip;
  }
  const after = base * onTime * (1 - damage);
  const mat = after * Math.max(0, Math.min(1, o.mat ?? 0)) * (1 - MAT_PAY);
  const chain = (after - mat) * Math.max(0, Math.min(CHAIN_MAX, o.chain ?? 0));
  const dock = l.kind === "cargo" ? after * DOCKING_BONUS * Math.max(0, Math.min(1, o.dock ?? 0)) : 0;
  return {
    pay: Math.max(0, Math.round(after - mat + chain + tip + dock)),
    dock: Math.round(dock),
    late: Math.round(base * (1 - onTime)),
    tip: Math.round(tip),
    damage: Math.round(base * onTime * damage),
    own: Math.round(own),
    chain: Math.round(chain),
    meter: Math.round(price - l.pay),
    rough: Math.round(rough),
    mat: Math.round(mat),
  };
}
/** (plan 151 F5a) A bus stop's pay (§ at rank 1): the shift's pay shared out over its stops, each due by its share of
 *  the time — late, down to half. */
export function busStopPay(l: Pick<Load, "pay" | "time" | "to">, i: number, ms: number): { pay: number; late: number } {
  const n = Math.max(1, l.to.length);
  const each = l.pay / n;
  const due = (l.time * (i + 1)) / n;
  const onTime = ms <= due ? 1 : Math.max(0.5, 1 - 0.5 * ((ms - due) / (l.time / n)));
  return { pay: Math.round(each * onTime), late: Math.round(each * (1 - onTime)) };
}

// ── (plan 168 phase 15) the people: the dispatchers (two — the day's, the night's), the dock hands, the cook, the
// clerk — what each says ──
export interface Dispatcher {
  name: string;
  /** on from this hour to that one (the other the rest of the day) */
  from: number;
  to: number;
}
export const DISPATCHERS: { day: Dispatcher; night: Dispatcher } = {
  day: { name: "Marta", from: 6, to: 18 },
  night: { name: "Joaquim", from: 18, to: 6 },
};
export const dispatcherAt = (hour: number): "day" | "night" => {
  const h = ((hour % 24) + 24) % 24;
  return h >= DISPATCHERS.day.from && h < DISPATCHERS.day.to ? "day" : "night";
};
export type DispatchSays = "first" | "good" | "pack" | "keys" | "off";
type Line = [string, string];
/** What the dispatcher on says: the shift's first load, a good run, the backpack handed over, the fleet's keys, off
 *  duty. (A bad run's word is phase 14's, by its cause.) */
export const DISPATCH: Readonly<Record<"day" | "night", Readonly<Record<DispatchSays, readonly Line[]>>>> = {
  day: {
    first: [
      [
        "First one of the day. Bring it back in one piece — and yourself.",
        "A primeira do dia. Volte inteiro — você e a carga.",
      ],
      ["Morning. Board's full, roads are white. Off you go.", "Bom dia. Quadro cheio, estrada branca. Pode ir."],
    ],
    good: [
      ["Clean run. That's how it's done.", "Corrida limpa. É assim que se faz."],
      ["They rang to say thanks. That never happens.", "Ligaram pra agradecer. Isso nunca acontece."],
      ["On time and whole. I'll remember that.", "No horário e inteira. Vou lembrar disso."],
    ],
    pack: [
      [
        "Backpack's on the hook by the door. Zip it — it's cold out.",
        "A mochila está no gancho da porta. Feche o zíper — está frio.",
      ],
    ],
    keys: [
      [
        "Keys are on the board. Check the doors before you pull out.",
        "As chaves estão no quadro. Confira as portas antes de sair.",
      ],
    ],
    off: [["Go on, then. Same again tomorrow.", "Vai lá. Amanhã tem mais."]],
  },
  night: {
    first: [
      ["Night shift. Fewer cars, more ice. Take it steady.", "Turno da noite. Menos carros, mais gelo. Vai com calma."],
      [
        "Evening. No dock hands till six — the forklift's yours.",
        "Boa noite. Sem ajudantes até as seis — a empilhadeira é sua.",
      ],
    ],
    good: [
      ["Not a scratch, in the dark. Good.", "Nem um arranhão, no escuro. Bom."],
      ["Quick and quiet. That's a night driver.", "Rápido e sem barulho. Isso é motorista da noite."],
      ["That's one less to worry about.", "Uma preocupação a menos."],
    ],
    pack: [["Backpack's by the heater. Bring it back dry.", "A mochila está perto do aquecedor. Devolva seca."]],
    keys: [
      [
        "Keys. Lights on, and mind the deer on the east road.",
        "Chaves. Farol aceso, e cuidado com os cervos na estrada leste.",
      ],
    ],
    off: [["Get some sleep. I can't.", "Vai dormir. Eu não posso."]],
  },
};
/** One of the dispatcher's lines at this hour, with their name: [en, pt]. */
export const dispatchLine = (hour: number, what: DispatchSays, pick: number): Line => {
  const who = dispatcherAt(hour);
  const ls = DISPATCH[who][what];
  const l = ls[Math.min(ls.length - 1, Math.floor(Math.max(0, pick) * ls.length))] as Line;
  const n = DISPATCHERS[who].name;
  return [`${n}: “${l[0]}”`, `${n}: “${l[1]}”`];
};
/** A dock hand's lines — a line or two each, by his dock: as the truck's backed in, as he's done. */
export const DOCK_HAND: { in: readonly Line[]; done: readonly Line[] } = {
  in: [
    ["Straight as a ruler. Stay put, I'll have it on.", "Reto como régua. Fica aí que eu carrego."],
    ["That'll do. Mind your toes.", "Tá bom assim. Cuidado com os pés."],
    ["Morning. Handbrake on? Good.", "Bom dia. Freio de mão puxado? Ótimo."],
    ["Seen worse. Hold it there.", "Já vi pior. Segura aí."],
    ["Right on the bumpers. Lovely.", "Certinho nos batentes. Beleza."],
    ["Don't move — pallets coming.", "Não se mexe — lá vêm os paletes."],
  ],
  done: [
    ["That's the lot. Shut her up.", "É tudo. Pode fechar."],
    ["All on. Go easy over the kerbs.", "Tudo em cima. Devagar nos meios-fios."],
    ["Done. Sign nothing — just go.", "Pronto. Não assina nada — só vai."],
    ["Last one. Strap it if it's a pickup.", "O último. Amarra, se for picape."],
    ["There. Tell Marta I said hello.", "Pronto. Fala pra Marta que mandei um oi."],
    ["Full. Drive it like it's yours.", "Cheio. Dirige como se fosse seu."],
  ],
};
/** Which of a dock's hand's lines: the same man at the same dock says the same couple of things. */
export const dockHandLine = (building: string, what: "in" | "done", turn = 0): Line => {
  let h = 0;
  for (let i = 0; i < building.length; i++) h = (h * 31 + building.charCodeAt(i)) >>> 0;
  const ls = DOCK_HAND[what];
  return ls[(h + (turn % 2)) % ls.length] as Line;
};
/** The cook, asked before it's up; the post office's clerk, the round on the counter. */
export const COOK_WAIT: readonly Line[] = [
  ["Two minutes — it's in the pan.", "Dois minutos — está na frigideira."],
  ["Not yet! Do I come and rush your driving?", "Ainda não! Eu vou lá apressar sua direção?"],
  ["Nearly. Stand there and look hungry.", "Quase. Fica aí com cara de fome."],
];
export const CLERK_SAYS: readonly Line[] = [
  [
    "Here's the first. The rest are coming — mind the top one.",
    "Aí vai a primeira. O resto já vem — cuidado com a de cima.",
  ],
  ["Sorted by street. Don't shuffle them.", "Separadas por rua. Não embaralhe."],
  ["Sign here. No — I'm joking. Off you go.", "Assina aqui. Não — brincadeira. Pode ir."],
];

// ── (plan 168 phase 12, F10a) the bus: a timetable, doors by the driver's keys, the kerb, the ride ──
export const BUS = {
  /** at a stop this long before it's due: early (riders not there yet) — a tenth off its pay */
  early: 45_000,
  /** its side this near the stop's point: at the kerb (m) — full marks; none at STOP_REACH */
  kerb: 2.5,
  /** a rider aboard for the stop ahead rings the bell this far before it (m) */
  bell: 140,
  /** one door only: getting on and off takes this much longer; knelt: this much less */
  one: 1.4,
  kneel: 0.75,
  /** told to open the doors after this long stopped at a stop with them shut (ms) */
  ask: 2500,
} as const;
export const BUS_DOOR = { front: 1, back: 2 } as const;
export type BusWhen = "early" | "on" | "late";
/** When stop `i` is due (ms from the shift's start): its share of the line's time. */
export const busDue = (l: Pick<Load, "time" | "to">, i: number): number =>
  (l.time * (i + 1)) / Math.max(1, l.to.length);
/** Served `ms` into the shift: early, on time, late. */
export const busWhen = (l: Pick<Load, "time" | "to">, i: number, ms: number): BusWhen => {
  const due = busDue(l, i);
  return ms > due ? "late" : ms < due - BUS.early ? "early" : "on";
};
/** How near the kerb, 0–1: 1 within BUS.kerb of the stop's point, 0 at STOP_REACH. */
export const kerbGrade = (d: number): number => Math.max(0, Math.min(1, 1 - (d - BUS.kerb) / (STOP_REACH - BUS.kerb)));
/** What the ride does to a stop's pay (×): a tenth off a hard brake or a hit since the last stop (three at most), a
 *  tenth on at the kerb, a tenth off for running early. */
export const busRide = (o: { rough: number; kerb: number; when: BusWhen }): number =>
  Math.max(
    0.6,
    Math.min(
      1.1,
      1 -
        0.1 * Math.min(3, Math.max(0, o.rough)) +
        0.1 * Math.max(0, Math.min(1, o.kerb)) -
        (o.when === "early" ? 0.1 : 0),
    ),
  );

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

/** (plan 151 F3a) The taxi's meter (§ at rank 1): the fare's price for the metres driven with them aboard — §25 down,
 *  §4.50 each 100 m; what it pays (held to METER_MIN–METER_MAX of the route's price). (plan 168 phase 11: and by
 *  the second, `s` with them aboard.) */
export const meter = (m: number, s = 0): number =>
  Math.round(priceOf("taxi", Math.max(0, m)).pay + Math.max(0, s) * METER_SEC);

// ── (plan 168 phase 11, F10a) the fare: a mood each — what they say on the way, what weighs on their tip ──
export type FareMood = "hurry" | "nervous" | "chatty" | "sleepy" | "tourist";
export const FARE_MOODS: readonly FareMood[] = ["hurry", "nervous", "chatty", "sleepy", "tourist"];
export interface MoodRule {
  name: [string, string];
  /** how much being early swells the tip (1: as plan 151's), how much being late takes off the fare */
  early: number;
  late: number;
  /** how much a hard brake or a hit takes off the tip (1: as plan 151's) */
  ride: number;
  /** going fast: liked (1), feared (−1: felt as a hard brake), all the same (0) */
  fast: -1 | 0 | 1;
  /** wants the long way: the meter this many times the route's metres swells the tip by half (0: no) */
  long: number;
  /** has a case for the boot this often */
  luggage: number;
  /** talks this often on the way (s between lines, about) */
  talk: number;
}
export const MOODS: Readonly<Record<FareMood, MoodRule>> = {
  hurry: {
    name: ["in a hurry", "com pressa"],
    early: 2,
    late: 2,
    ride: 0.5,
    fast: 1,
    long: 0,
    luggage: 0.15,
    talk: 16,
  },
  nervous: { name: ["nervous", "nervoso"], early: 0.5, late: 1, ride: 2, fast: -1, long: 0, luggage: 0.25, talk: 18 },
  chatty: { name: ["chatty", "falante"], early: 1, late: 1, ride: 1, fast: 0, long: 0, luggage: 0.25, talk: 9 },
  sleepy: { name: ["sleepy", "sonolento"], early: 0.5, late: 0.5, ride: 1.6, fast: 0, long: 0, luggage: 0.2, talk: 30 },
  tourist: { name: ["a tourist", "turista"], early: 0, late: 0, ride: 1, fast: 0, long: 1.25, luggage: 0.8, talk: 12 },
};
/** A hard brake's worth of fright for a nervous fare, going faster than this (m/s) — and what a hurried one cheers. */
export const FARE_FAST = 21;
/** A case into the boot, and out of it (ms). */
export const LUGGAGE_MS = 2600;
/** After a fare's let off, this often another hails near by (and within this far, m). */
export const HAIL_AGAIN = 0.4;
export const HAIL_NEAR = 180;
export type FareSays = "in" | "way" | "brake" | "hit" | "fast" | "radio" | "good" | "bad" | "case";
type L2 = [string, string];
/** What a fare says, by their mood and what's happened. */
export const FARE_LINES: Readonly<Record<FareMood, Readonly<Record<FareSays, readonly L2[]>>>> = {
  hurry: {
    in: [["Quick as you can — I'm late.", "O mais rápido que der — estou atrasado."]],
    way: [
      ["Can we go any faster?", "Dá pra ir mais rápido?"],
      ["I should've been there ten minutes ago.", "Eu devia ter chegado há dez minutos."],
      ["Take the short way, please.", "Pelo caminho mais curto, por favor."],
      ["Come on, come on…", "Vamos, vamos…"],
    ],
    brake: [
      ["No time for that!", "Não tenho tempo pra isso!"],
      ["Just keep moving!", "Só não para!"],
    ],
    hit: [["Great. Now I'm really late.", "Ótimo. Agora atrasei de vez."]],
    fast: [
      ["That's more like it!", "Agora sim!"],
      ["Yes — keep it there.", "Isso — mantém assim."],
    ],
    radio: [["Turn it up or off, I don't care — just drive.", "Aumenta ou desliga, tanto faz — só dirige."]],
    good: [["Made it. You're a lifesaver — keep it.", "Cheguei. Você me salvou — fica com o troco."]],
    bad: [["Too slow. Here.", "Devagar demais. Toma."]],
    case: [["My bag — quick, in the boot.", "Minha mala — rápido, no porta-malas."]],
  },
  nervous: {
    in: [["Carefully, please. I don't like cars.", "Com cuidado, por favor. Não gosto de carro."]],
    way: [
      ["Not too fast, all right?", "Não muito rápido, tá?"],
      ["Is that ice on the road?", "Aquilo é gelo na pista?"],
      ["Both hands on the wheel, please.", "As duas mãos no volante, por favor."],
      ["I'll just hold on to this.", "Vou só me segurar aqui."],
    ],
    brake: [
      ["Oh! Please don't do that!", "Ai! Não faz isso, por favor!"],
      ["My heart…", "Meu coração…"],
    ],
    hit: [
      ["I knew it! I knew it!", "Eu sabia! Eu sabia!"],
      ["Let me out. No — don't stop here.", "Me deixa descer. Não — aqui não."],
    ],
    fast: [
      ["Too fast! Too fast!", "Rápido demais! Rápido demais!"],
      ["Slow down, I'm begging you.", "Devagar, eu imploro."],
    ],
    radio: [["Could you turn that down? I need to concentrate.", "Pode abaixar? Preciso me concentrar."]],
    good: [["That was… actually fine. Thank you.", "Foi… até tranquilo. Obrigado."]],
    bad: [["Never again.", "Nunca mais."]],
    case: [["Gently with the case, it's fragile.", "Devagar com a mala, é frágil."]],
  },
  chatty: {
    in: [["Evening! Lovely cab. Had it long?", "Boa! Belo táxi. Faz tempo que tem?"]],
    way: [
      ["My cousin drove a cab once. Lasted a week.", "Meu primo foi taxista uma vez. Durou uma semana."],
      ["They say the lake freezes solid by the solstice.", "Dizem que o lago congela inteiro no solstício."],
      ["Have you tried the diner's pie? You must.", "Já provou a torta da lanchonete? Tem que provar."],
      ["I don't usually talk this much.", "Eu não costumo falar tanto assim."],
      [
        "Who's the best tipper you ever had? Don't say me yet.",
        "Quem te deu a melhor gorjeta? Não diz que fui eu ainda.",
      ],
      ["That house there — sold twice this year.", "Aquela casa ali — vendida duas vezes este ano."],
    ],
    brake: [["Whoa! Where was I? Oh — yes.", "Opa! Onde eu estava? Ah — sim."]],
    hit: [["Well, that's one for the story.", "Bom, essa vai pra história."]],
    fast: [["Brisk! I like a driver with somewhere to be.", "Ligeiro! Gosto de motorista com destino."]],
    radio: [["Oh, I love this one! Leave it on.", "Ah, adoro essa! Deixa tocar."]],
    good: [["Lovely chat, lovely ride. Keep the change!", "Ótimo papo, ótima corrida. Fica com o troco!"]],
    bad: [["Bumpy, but good company. Here.", "Sacudiu, mas boa companhia. Toma."]],
    case: [["Mind my case? It's got my whole life in it.", "Cuida da mala? Minha vida inteira está aí."]],
  },
  sleepy: {
    in: [["Mm. Wake me when we're there.", "Hm. Me acorda quando chegar."]],
    way: [
      ["Zzz…", "Zzz…"],
      ["…five more minutes…", "…só mais cinco minutos…"],
      ["Mm? Are we there?", "Hm? Já chegamos?"],
    ],
    brake: [["Wha—! I was asleep!", "Qu—! Eu estava dormindo!"]],
    hit: [["Hey! Some of us are sleeping!", "Ei! Tem gente dormindo!"]],
    fast: [["Zzz…", "Zzz…"]],
    radio: [["Could you turn that off? Trying to sleep.", "Dá pra desligar? Quero dormir."]],
    good: [["Slept the whole way. Perfect.", "Dormi o caminho todo. Perfeito."]],
    bad: [["Didn't sleep a wink. Here.", "Não preguei o olho. Toma."]],
    case: [["Mm… the case… boot.", "Hm… a mala… porta-malas."]],
  },
  tourist: {
    in: [["No rush at all — show me the town!", "Sem pressa nenhuma — me mostra a cidade!"]],
    way: [
      ["Oh! What's that building?", "Ah! Que prédio é aquele?"],
      ["Could we go round by the lake?", "Dá pra passar pelo lago?"],
      ["It's all so white. Wonderful.", "É tudo tão branco. Maravilhoso."],
      ["Slow here — I want a picture.", "Devagar aqui — quero uma foto."],
      ["Is it always this cold?", "É sempre frio assim?"],
    ],
    brake: [["Oof — my camera!", "Ufa — minha câmera!"]],
    hit: [["Is that… part of the tour?", "Isso… faz parte do passeio?"]],
    fast: [["Not so fast, I can't see anything!", "Não tão rápido, não vejo nada!"]],
    radio: [["Local music! Turn it up!", "Música daqui! Aumenta!"]],
    good: [["What a tour! Worth every coin.", "Que passeio! Valeu cada moeda."]],
    bad: [["Quick, wasn't it? I saw nothing.", "Rápido, né? Não vi nada."]],
    case: [["Both cases, please — careful with the skis.", "As duas malas, por favor — cuidado com os esquis."]],
  },
};
/** One of a mood's lines for what happened (`pick`: 0–1). */
export const fareLine = (mood: FareMood, what: FareSays, pick: number): L2 => {
  const ls = FARE_LINES[mood][what];
  return ls[Math.min(ls.length - 1, Math.floor(Math.max(0, pick) * ls.length))] as L2;
};
/** The meter's second (§ at rank 1): stopped or crawling, it still ticks. */
export const METER_SEC = 0.15;

/** (plan 168 phase 0) A lorry's load (a trailer's worth) opens with the Hauler's rank. */
export const LORRY_RANK = 3;

/** The kinds open at Transport XP `xp`. */
export function kindsAt(xp: number): LoadKind[] {
  let rank = 1;
  for (let i = 1; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) rank = i + 1;
  return LOAD_KINDS.filter((k) => KIND_RANK[k] <= rank);
}

// ── (plan 151) names in both languages: the town's places, the stops from their tags ──
/** The town's buildings' names in Portuguese, by key (God mode's own keep the name they were given). */
export const PLACE_PT: Readonly<Record<string, string>> = {
  hq: "Sede",
  east: "Bloco leste",
  south: "Bloco sul",
  gatehouse: "Portaria",
  boathouse: "Casa de barcos",
  shed: "Galpão do parque",
  shelter: "Ponto de ônibus",
  gas: "Posto de gasolina",
  diner: "Lanchonete",
  market: "Mercado",
  books: "Livraria",
  bar: "Bar",
  hardware: "Loja de ferragens",
  motors: "Concessionária",
  post: "Correios",
  laundry: "Lavanderia",
  hall: "Prefeitura",
  hotel: "Hotel",
  bakery: "Padaria",
  depot: "Depósito",
  station: "Delegacia",
  clinic: "Clínica",
  church: "Igreja",
  barn: "Celeiro",
  silo: "Silo",
  farmhouse: "Casa da fazenda",
  chopshop: "Ferro-velho",
  siteoffice: "Escritório da obra",
  sawmill: "Serraria",
  skatehall: "Pista de skate",
  "rest-hut": "Abrigo da estrada",
  "lake-boathouse": "Casa de barcos do lago",
  "cabin-west": "Cabana oeste",
  "cabin-east": "Cabana leste",
};
/** English names that read the same way in Portuguese once their kind's word is swapped ("House 3" → "Casa 3"). */
const WORD_PT: readonly [RegExp, string][] = [
  [/^House\b/, "Casa"],
  [/^Shop\b/, "Loja"],
  [/^Barn\b/, "Celeiro"],
  [/^Shed\b/, "Galpão"],
  [/^Warehouse\b/, "Armazém"],
  [/^Farmhouse\b/, "Casa da fazenda"],
  [/^Gas station\b/, "Posto"],
  [/^Diner\b/, "Lanchonete"],
  [/^Hotel\b/, "Hotel"],
  [/^Church\b/, "Igreja"],
  [/^Plot\b/, "Lote"],
];
/** A building's name (its key's, the name it was given) in the language asked. */
export function placeName(key: string | undefined, name: string, pt = false): string {
  if (!pt) return name;
  const k = key ?? "";
  if (PLACE_PT[k]) return PLACE_PT[k];
  for (const [re, w] of WORD_PT) if (re.test(name)) return name.replace(re, w);
  return name;
}
/** A stop's name in the language asked, from its tag (none: its English name as given). */
export function stopName(s: Stop, pt = false): string {
  if (!s.tag) return s.name;
  // (the building's own name: the English one the stop was made with, less what the tag put round it)
  const bare = s.name
    .replace(/ dock$/, "")
    .replace(/^Stop · /, "")
    .replace(/^.* · /, "");
  const b = placeName(s.building, bare, pt);
  switch (s.tag) {
    case "dock":
      return pt ? `Doca · ${b}` : `${b} dock`;
    case "bus":
      return s.building ? (pt ? `Parada · ${b}` : `Stop · ${b}`) : pt ? `Parada ${s.no ?? ""}`.trim() : s.name;
    case "home":
      return s.who ? `${s.who} · ${b}` : b;
    case "kerb":
    case "me":
      return s.who ?? s.name;
    case "parcel":
      return pt ? `Encomenda de ${s.who ?? ""}` : `${s.who ?? ""}'s parcel`;
    default:
      return b;
  }
}
/** A load as the board shows it (en, pt): "Food · Diner → Ana's home". */
export function loadLine(l: Pick<Load, "kind" | "from" | "to">, pt = false): string {
  const last = l.to[l.to.length - 1];
  const many = l.to.length > 1 ? ` (${l.to.length})` : "";
  return `${KIND_NAME[l.kind][pt ? 1 : 0]} · ${stopName(l.from, pt)} → ${last ? stopName(last, pt) : "?"}${many}`;
}
/** (plan 151) A line in both languages, as a toast or a log wants it: [en, pt]. */
export const loadLines = (l: Pick<Load, "kind" | "from" | "to">): [string, string] => [loadLine(l), loadLine(l, true)];

// ── vehicles: the boot places each kind gives (F1: your own car too, if the load fits its boot) ──
/** Boot places by car kind (shared car/specs.ts CarKind; a kind not here carries nothing). The scooter's box takes one
 *  food bags (plan 168 phase 9: four); the depot's box truck and lorry the big loads. */
export const PLACES: Readonly<Record<string, number>> = {
  sedan: 4,
  hatch: 4,
  estate: 6,
  offroad: 5,
  pickup: 8,
  van: 10,
  snowcat: 2,
  scooter: 4,
  boxtruck: 18,
  lorry: 40,
};
export const placesOf = (kind: string): number => PLACES[kind] ?? 0;
/** (plan 148) What logs ride in: an open bed or a big back — not a car's boot. */
export const LOG_KINDS: readonly string[] = ["pickup", "boxtruck", "lorry"];
/** May this kind carry this cargo at all (the scooter's box: a food bag or pizzas only; logs: LOG_KINDS). */
export const carries = (kind: string, c: CargoKind): boolean =>
  placesOf(kind) > 0 &&
  (kind !== "scooter" || c === "bag" || c === "pizza") &&
  (c !== "log" || LOG_KINDS.includes(kind));
/** The smallest class a load fits (null: in the hands — a food bag, a parcel round on foot). */
export function classFor(size: number): VehicleClass | null {
  if (size <= 1) return null;
  for (const c of ["car", "van", "truck", "lorry"] as const) if (size <= CLASS_PLACES[c]) return c;
  return "lorry";
}

/** (plan 151) The vehicles' names (en, pt), for the board's "fits your …". */
export const VEHICLE_NAME: Readonly<Record<string, readonly [string, string]>> = {
  sedan: ["sedan", "sedã"],
  hatch: ["hatchback", "hatch"],
  estate: ["estate", "perua"],
  offroad: ["SUV", "SUV"],
  pickup: ["pickup", "picape"],
  van: ["van", "van"],
  snowcat: ["snowcat", "trator de neve"],
  scooter: ["scooter", "scooter"],
  boxtruck: ["box truck", "caminhão baú"],
  lorry: ["lorry", "carreta"],
};
/** (plan 151) The classes' names (en, pt): what a load needs. */
export const CLASS_NAME: Record<VehicleClass, readonly [string, string]> = {
  car: ["a car", "um carro"],
  van: ["a van", "uma van"],
  truck: ["a box truck", "um caminhão baú"],
  lorry: ["a lorry", "uma carreta"],
};
/** (F1, plan 151) Whether a whole load fits a vehicle of this kind (empty). */
export const fitsIn = (kind: string, c: CargoKind, n: number): boolean =>
  carries(kind, c) && placesOf(kind) >= CARGO[c].size * n;

/** (plan 151) The hand trolley's stack in Player.heldAt (held "trolley"): what's on it and how many — a small
 *  number, never a time (others' trolleys are drawn with their own load). */
const CARGO_KEYS = Object.keys(CARGO) as CargoKind[];
export const trolleyCode = (c: CargoKind, n: number): number =>
  1 + Math.max(0, CARGO_KEYS.indexOf(c)) * 8 + Math.max(1, Math.min(7, Math.round(n)));
export function trolleyStack(code: number | undefined): { cargo: CargoKind; n: number } | null {
  const k = Math.round(Number(code) || 0) - 1;
  if (k < 0 || k >= CARGO_KEYS.length * 8) return null;
  const n = k % 8;
  return n > 0 ? { cargo: CARGO_KEYS[Math.floor(k / 8)], n } : null;
}
/** (plan 151 F6a) What a load weighs aboard (kg): the payload added to the vehicle's mass, nothing else. */
export const payloadKg = (c: CargoKind | null, n: number): number => (c ? CARGO[c].kg * Math.max(0, n) : 0);
/** (plan 151) How a carry in the hands weighs on a walk (0 light … 1 heavy): slower, leaning back. A trolley's stack
 *  rolls — a third of it. */
export function carryWeight(c: CargoKind | null, n = 1, trolley = false): number {
  if (!c) return 0;
  const kg = CARGO[c].kg * (trolley ? n / 3 : 1);
  return Math.max(0, Math.min(1, (kg - 5) / 40));
}
/** A walk's speed carrying `weight` (carryWeight): down to 70%. */
export const carrySpeed = (weight: number): number => 1 - 0.3 * Math.max(0, Math.min(1, weight));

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
  { building: "hardware", makes: ["timber", "tools", "glass"] },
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
// ── (plan 168 phase 8, F7a) pick-ups inside: at the pass, at the counter — by the hour ──
/** When a kitchen cooks for the board, when the post office gives out rounds: [from, till) by the town's hour (over
 *  midnight when from > till). The diner never shuts. */
export const SHOP_HOURS: Record<string, readonly [number, number]> = {
  diner: [0, 24],
  bakery: [5, 19],
  bar: [16, 3],
  post: [8, 20],
};
export const shopOpen = (building: string, hour: number): boolean => {
  const h = SHOP_HOURS[building];
  if (!h) return true;
  return h[0] < h[1] ? hour >= h[0] && hour < h[1] : hour >= h[0] || hour < h[1];
};
/** The cook cooks an order from when it's taken: up after this long (ms: least, most) — early, you wait at the pass. */
export const COOK_MS: readonly [number, number] = [12_000, 40_000];
/** The clerk brings a round's parcels from the cage to the counter: one every this long (ms), the first there. */
export const CLERK_MS = 4000;
// ── (plan 168 phase 9, F12a) the courier: the thermal backpack ──
/** Orders the backpack holds; how fast they cool in it (a share of the clock); the board's batches (doors a run:
 *  least, most) and how often a food order is one; what a fall shakes them by. */
export const PACK = { holds: 3, cool: 0.5, batch: [2, 3], share: 0.45, fall: 0.4 } as const;
/** Worn on foot, on a bicycle, on a scooter — off in a car's seat (it's on the seat beside you). */
export const packWorn = (riding: string | null): boolean =>
  riding === null || riding === "scooter" || riding.startsWith("bike_");
/** How near the pass or the counter (m) an order's taken. */
export const PASS_REACH = 2.6;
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
  /** (plan 151, F1) which of my own vehicles it fits whole (their kinds; null: it needs none — food, a fare, the bus) */
  fits: string[] | null;
  /** (plan 151) my own order (never mine to take) */
  mine: boolean;
  /** (plan 168 F11a) its kind held back from me by dispatch: ms left */
  held?: number;
  /** (plan 168 phase 10) drop-and-hook: a loaded trailer to hitch */
  hook?: boolean;
  /** (plan 168 phase 16) glass: the Senior driver's */
  glass?: boolean;
  /** (plan 168 phase 16) an express load (the Fleet boss's) */
  express?: boolean;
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
  /** (plan 168 phase 5) `back`: its doors or tailgate open, shut, an open bed's load strapped or not (loose) */
  aboard: { car: string; n: number; back?: "open" | "shut" | "strapped" | "loose" }[];
  /** (plan 168 phase 6, F4a) of what's still mine (not handed over, not lost): how many are dented, ruined */
  dented?: number;
  ruined?: number;
  given: number;
  lost: number;
  /** 0–1 */
  damage: number;
  /** (plan 168 F2a) cargo: each back-in's grade so far (0–1) */
  docks?: number[];
  /** (plan 168 phase 3) the dock hand at work on my truck: loading or unloading, the pallets left, ms to the next */
  dockHand?: {
    dir: "in" | "out";
    left: number;
    next: number;
    /** (the forklift) units on my forks; I'm on one: the hand's left it to me */
    fork?: number;
    self?: boolean;
    /** no dock hand at this hour: the forklift's the only way */
    night?: boolean;
  };
  /** ms since taken, since picked up (food's warmth), its time */
  ms: number;
  hotMs: number;
  /** (plan 168 phase 9, F12a) the courier's backpack: how many orders are in it (worn: `packOn`) */
  pack?: number;
  packOn?: boolean;
  /** (plan 168 phase 10, F5a) drop-and-hook: its trailer standing loaded in the yard, on my fifth wheel, or let
   *  down somewhere on the way (the lorry it's of: `hookCar`) */
  hook?: "yard" | "on" | "off";
  hookCar?: string;
  /** (plan 168 phase 12) the bus: its doors open (BUS_DOOR's bits), knelt, the bell rung for the stop ahead, how
   *  near the kerb it stands at this stop (0–1) */
  doors?: number;
  kneel?: boolean;
  bell?: boolean;
  kerb?: number;
  /** (plan 168 phase 11) taxi: the fare's mood, a case in the boot */
  mood?: FareMood;
  luggage?: boolean;
  /** (plan 168 phase 8) food: still cooking — ms till it's up at the pass; parcels: how many are on the counter */
  cook?: number;
  ready?: number;
  time: number;
  /** where to now: the pick-up, the next stop, the fare */
  leg: Stop | null;
  from: Stop;
  to: Stop[];
  /** taxi: the fare's state; the meter (m driven with them aboard) */
  fare: "walk" | "wait" | "on" | null;
  meterM: number;
  /** (plan 151) the meter in money (§ at my rank) */
  meter: number;
  pay: number;
  own: boolean;
  /** (plan 151 F2a) the chain this run would earn if done now (0–CHAIN_MAX) */
  chain: number;
  /** (plan 151 F5a) bus: held at a stop, its doors open — ms still to hold (0: not at one) */
  hold: number;
  /** (plan 151) taxi: hard brakes and hits with the fare aboard */
  rough: number;
}
export interface TransportView {
  board: BoardLoad[];
  run: RunView | null;
  /** my Transport XP's kinds open */
  kinds: LoadKind[];
  /** (plan 168 phase 16) my Transport rank (1–5) */
  rank?: number;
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
  /** (plan 168 F11a) why it failed; that kind held back from me this long (ms) */
  why?: "late" | "ruined" | "lost" | "stolen" | "quit" | "fare";
  held?: number;
  /** (plan 151) the done card's lines, at my rank (what each added or took) */
  own?: number;
  chain?: number;
  meter?: number;
  rough?: number;
  mat?: number;
  /** (plan 168 phase 7) how many the receivers refused (ruined: unpaid) */
  refused?: number;
  /** (plan 168 F2a) the dockings: what they added, their grade (0–1; none backed in: left out) */
  dock?: number;
  dockG?: number;
  /** (plan 168 phase 13) how far it was (m) */
  dist?: number;
  /** the chain's share now (0–CHAIN_MAX), for "×n in a row" */
  chainK?: number;
  /** the load's line's parts, named on the client (stopName) */
  from?: Stop;
  to?: Stop;
}
/** (plan 159 F4b) One hand-over at a stop, told to the courier as it's made: the stamp ("DELIVERED · 2/3"), its share
 *  of the run's pay (at rank 1 — the done card pays the run at its rank), whether it was left on the mat. */
// ── (plan 168 phase 7, F6b) the receiver: who's there looks at what they're handed ──
/** How a hand-over went, for the receiver's line and the stamp. */
export type Handed = "whole" | "dented" | "refused";
export type HandedWhen = "early" | "ontime" | "late";
/** By the clock: `ms` since it was taken (food: since it was picked up), of the `time` it's given. */
export const handedWhen = (ms: number, time: number): HandedWhen =>
  ms <= time * 0.6 ? "early" : ms <= time ? "ontime" : "late";
type Lines = readonly [string, string][];
/** The receiver's lines (30): by what they got — refused, dented — else by warmth (food) or by the clock; a dock's
 *  foreman counts. */
export const RECEIVER: {
  refused: Lines;
  dented: Lines;
  early: Lines;
  ontime: Lines;
  late: Lines;
  hot: Lines;
  warm: Lines;
  cold: Lines;
  dock: Lines;
  short: Lines;
} = {
  refused: [
    ["I'm not signing for that. Take it back.", "Isso eu não assino. Pode levar de volta."],
    ["Look at the state of it! No.", "Olha o estado disso! Não."],
    ["That's ruined. It's yours, not mine.", "Está estragado. É seu, não meu."],
    ["What did you do, drive through a wall? No, thank you.", "Você atravessou uma parede? Não, obrigado."],
  ],
  dented: [
    ["It's seen better days… I'll take it.", "Já viu dias melhores… mas eu fico."],
    ["Bit knocked about, isn't it? All right.", "Meio amassado, não? Tudo bem."],
    ["Hm. Dented. I'll be telling dispatch.", "Hm. Amassado. Vou avisar o despacho."],
    ["Careful with the next one, eh?", "Mais cuidado na próxima, hein?"],
  ],
  early: [
    ["Already? That was quick. Thank you!", "Já? Que rápido. Obrigado!"],
    ["Didn't expect you for a while yet. Lovely.", "Não esperava tão cedo. Ótimo."],
    ["You must have flown. Cheers!", "Você deve ter voado. Valeu!"],
  ],
  ontime: [
    ["Thanks — just what I was waiting for.", "Obrigado — era isso que eu estava esperando."],
    ["Lovely, thanks.", "Ótimo, valeu."],
    ["Right on time. Mind the step.", "Bem na hora. Cuidado com o degrau."],
  ],
  late: [
    ["About time. I'd nearly given up.", "Até que enfim. Quase desisti."],
    ["You took the scenic route, did you?", "Veio pelo caminho mais bonito, foi?"],
    ["It was due a while ago, you know.", "Era para ter chegado faz tempo, sabia?"],
  ],
  hot: [
    ["Still steaming! Perfect.", "Ainda soltando fumaça! Perfeito."],
    ["Hot — just as I like it. Thanks.", "Quente — do jeito que eu gosto. Valeu."],
    ["Smells wonderful. Cheers!", "Que cheiro bom. Valeu!"],
  ],
  warm: [
    ["Warm enough. Thanks.", "Morno, dá para o gasto. Obrigado."],
    ["Could be hotter, but it'll do.", "Podia estar mais quente, mas serve."],
  ],
  cold: [
    ["It's stone cold.", "Está gelado."],
    ["Cold. I'll have to heat it up myself.", "Frio. Vou ter que esquentar eu mesmo."],
    ["Did you walk it round the town first?", "Você deu uma volta na cidade antes?"],
  ],
  dock: [
    ["All there. Signed.", "Tudo aí. Assinado."],
    ["Counted and right. Off you go.", "Contado e certo. Pode ir."],
    ["That's the lot. Good work.", "É tudo. Bom trabalho."],
  ],
  short: [
    ["You're short. I sign for what I see.", "Está faltando. Eu assino o que eu vejo."],
    ["That's not what the sheet says.", "Não é o que diz a folha."],
  ],
};
/** The receiver's line for a hand-over (`pick`: 0–1, which of the lines). */
export function receiverLine(
  o: { state: Handed; when: HandedWhen; warm?: number; dock?: boolean; short?: boolean },
  pick: number,
): [string, string] {
  const of = (l: Lines) => l[Math.min(l.length - 1, Math.floor(Math.max(0, pick) * l.length))];
  if (o.state === "refused") return of(RECEIVER.refused);
  if (o.state === "dented") return of(RECEIVER.dented);
  if (o.dock) return of(o.short ? RECEIVER.short : RECEIVER.dock);
  if (o.warm !== undefined) return of(o.warm >= 0.8 ? RECEIVER.hot : o.warm >= 0.4 ? RECEIVER.warm : RECEIVER.cold);
  return of(RECEIVER[o.when]);
}
/** A hand-over of `g` boxes out of `pool` still mine, `ruin` of them ruined, `dent` dented: the receiver takes the
 *  good ones first — refused: only what's left when there's nothing else to hand them; dented: any of those taken. */
export function handOver(
  g: number,
  pool: number,
  dent: number,
  ruin: number,
): { ok: number; refused: number; dented: number } {
  const good = Math.max(0, pool - ruin);
  const ok = Math.min(g, good);
  const whole = Math.max(0, good - dent);
  return { ok, refused: g - ok, dented: Math.max(0, ok - whole) };
}

export interface TransportHanded {
  /** handed over so far, of n */
  i: number;
  n: number;
  stop: Stop;
  pay: number;
  /** (plan 168 phase 7) what counted: how it was taken, by the clock; how many were refused; what they said */
  state?: Handed;
  when?: HandedWhen;
  refused?: number;
  said?: [string, string];
  /** nobody in: left on the mat */
  out?: boolean;
  /** someone took it from my hands (an NPC come to the door, a player) */
  taken?: boolean;
  /** the run's last: its done card follows */
  last?: boolean;
}

/** (plan 151 F1a) Every load aboard every vehicle, for all to see (sent on change): by the vehicle's key (its object's
 *  id) — [cargo, n]. (A trolley's stack rides in Player.heldAt: trolleyCode.) */
export interface TransportSeen {
  /** (plan 168 phase 6: and how many of them are dented, ruined — drawn so) */
  cars: Record<string, [CargoKind, number, number?, number?]>;
  /** (plan 168 phase 5) each vehicle's back that isn't shut and bare: BACK's bits */
  backs?: Record<string, number>;
}

// ── (plan 168 phase 5, F3a) the back: open, shut, strapped ──
/** A back's state, bits. */
export const BACK = { open: 1, strapped: 2 } as const;
/** What a vehicle's back is: doors (a van's, a box truck's, a trailer's), a tailgate (a pickup's) — null: a boot, a
 *  box, a rack: nothing to open by hand for a load, nothing to forget. */
export const backOf = (kind: string): "doors" | "tailgate" | null =>
  kind === "van" || kind === "boxtruck" || kind === "lorry" ? "doors" : kind === "pickup" ? "tailgate" : null;
/** An open bed's load is strapped down (a pickup's): unstrapped, it may go over the side. */
export const strapsOn = (kind: string): boolean => kind === "pickup";
/** Nothing can leave it: shut, and strapped where it's strapped. */
export const backSecure = (kind: string, bits: number): boolean =>
  !backOf(kind) || (!(bits & BACK.open) && (!strapsOn(kind) || !!(bits & BACK.strapped)));
/** (plan 168 phase 6) …timber and logs ride over a let-down tailgate: strapped is all they need. */
export const loadSecure = (kind: string, bits: number, c: CargoKind | null): boolean =>
  c && RULES[c].long && strapsOn(kind) ? !!(bits & BACK.strapped) : backSecure(kind, bits);

// ── (plan 168 phase 6, F4a) a state a box, a rule a cargo ──
/** A box: whole, dented (it still counts, less for care), ruined (the receiver won't have it). Only ever worse. */
export const BOX = { whole: 0, dented: 1, ruined: 2 } as const;
export interface CargoRule {
  /** the knock (0–1: a box's speed changed in a step, a drop, a fall) that dents one; that ruins one outright */
  dent: number;
  ruin: number;
  /** stands tall and tips: tipped over, it's spilled — ruined */
  tips?: boolean;
  /** light and wide: off an open bed over HAY_WIND unless it's strapped */
  wind?: boolean;
  /** long: over a let-down tailgate, flagged */
  long?: boolean;
  /** how it's said on the board and the card */
  note: [string, string];
}
export const RULES: Record<CargoKind, CargoRule> = {
  bag: { dent: 0.3, ruin: 0.7, note: ["Shakes: easy on the bumps", "Sacode: devagar nos buracos"] },
  pizza: { dent: 0.25, ruin: 0.6, note: ["Keep it flat", "Mantenha na horizontal"] },
  parcel: { dent: 0.5, ruin: 0.9, note: ["Handle with care", "Cuidado ao manusear"] },
  crate: { dent: 0.45, ruin: 0.85, note: ["Stacked three high", "Empilhados de três"] },
  milk: {
    dent: 0.5,
    ruin: 0.9,
    tips: true,
    note: ["Churns tip in a hard corner: spilled", "Latões tombam em curva forte: derramam"],
  },
  hay: {
    dent: 2,
    ruin: 2,
    wind: true,
    note: ["Light: strap it down over 60 km/h", "Leve: amarre acima de 60 km/h"],
  },
  timber: {
    dent: 0.9,
    ruin: 2,
    long: true,
    note: ["Long: tailgate down, strapped, flagged", "Comprida: tampa baixa, amarrada, com bandeira"],
  },
  tools: { dent: 0.2, ruin: 0.45, note: ["Fragile · this way up", "Frágil · este lado para cima"] },
  log: { dent: 2, ruin: 2, long: true, note: ["Long: tailgate down", "Comprida: tampa baixa"] },
  // (plan 168 phase 16) glass: the least knock cracks a pane, a drop's the end of it; laid over, it's gone
  glass: {
    dent: 0.12,
    ruin: 0.3,
    tips: true,
    note: ["Glass · on edge, strapped, slowly", "Vidro · em pé, amarrado, devagar"],
  },
};
/** What a knock `j` makes of a box in state `s` (BOX): never better. */
export const boxAfter = (c: CargoKind, s: number, j: number): number =>
  j >= RULES[c].ruin ? BOX.ruined : j >= RULES[c].dent ? Math.min(BOX.ruined, s + 1) : s;
/** The knocks Transport's own rules give (the driver's Jolt boxes give theirs by how hard they hit). */
export const KNOCK_J = { drop: 0.5, tip: 0.5, trolley: 0.55, spill: 0.7, fall: 0.6, rough: 0.7 } as const;
/** Hay off an open bed, unstrapped, over this (m/s: 60 km/h): a bale every HAY_EVERY ms. */
export const HAY_WIND = 60 / 3.6;
export const HAY_EVERY = 3000;
/** How near its middle a strap's thrown from (m). */
export const STRAP_REACH = 4.2;
