import { isLoadHeld, JOB_ACT_MS } from "@yutopia/shared";
import {
  type CarKind,
  carKindOf,
  dropBack,
  lookFor,
  parkedPose,
  parseDamage,
  parseDrop,
  type TrailerDrop,
} from "@yutopia/shared/car";
import { modelHolds } from "@yutopia/shared/car/beds";
import { buildLanes, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { bayFor, yardOf } from "@yutopia/shared/dock-sites";
import { BAY_ANGLE, BAY_GAP, BAY_STOP, bayGrade, bayPoint, inBay } from "@yutopia/shared/docks";
import { BUILDINGS, type Building, busKerbAt, DEPOTS, WAYS } from "@yutopia/shared/grounds";
import { JOBS, payAt, rankOf } from "@yutopia/shared/jobs";
import { GAITS } from "@yutopia/shared/move";
import { biOf } from "@yutopia/shared/npc";
import { doorOf, route } from "@yutopia/shared/route";
import { bi } from "@yutopia/shared/say";
import {
  ARMS_STACK,
  atStop,
  BACK,
  BOARD_MAX,
  BOARD_MS,
  BOOT_REACH,
  BOX,
  type BoardLoad,
  BUS,
  BUS_DOOR,
  BUS_HOLD_MS,
  backOf,
  backPoint,
  backSecure,
  boxAfter,
  busDue,
  busRide,
  busStopPay,
  busWhen,
  CARGO,
  type CargoKind,
  CHAIN_MAX,
  CLERK_MS,
  CLERK_SAYS,
  COOK_MS,
  COOK_WAIT,
  cargoOfDrop,
  carries,
  chainNext,
  classFor,
  type DispatchSays,
  DOCK_HAND_HOURS,
  DOCK_HAND_MS,
  DOCK_REACH,
  DOCKS,
  type Dock,
  DROP_REACH,
  dispatchLine,
  dockHandIn,
  dockHandLine,
  dockLetter,
  dockPose,
  EXPRESS,
  FARE_FAST,
  FARE_MOODS,
  type FareMood,
  type FareSays,
  FORK,
  fareLine,
  fitsIn,
  forkPoint,
  GIVE_UP_AFTER,
  GLASS_RANK,
  HAIL_AGAIN,
  HAIL_NEAR,
  HARD_BRAKE,
  HAY_EVERY,
  HAY_WIND,
  type Handed,
  HOOK,
  handedWhen,
  handOver,
  heldOfCargo,
  hookDrop,
  isLoadDrop,
  isLoadKind,
  KIND_NAME,
  KIND_RANK,
  KITCHENS,
  KNOCK,
  KNOCK_J,
  kerbGrade,
  kindsAt,
  LORRY_RANK,
  type Load,
  type LoadDone,
  type LoadKind,
  LUGGAGE_MS,
  loadDrop,
  loadLine,
  loadLines,
  loadSecure,
  MAT_PAY,
  MOODS,
  meter as meterPay,
  type Orderer,
  offBody,
  PACK,
  PASS_REACH,
  packWorn,
  palletCode,
  palletOf,
  payFor,
  placesOf,
  priceOf,
  RULES,
  type RunView,
  receiverLine,
  STOP_REACH,
  STOPPED,
  STRAP_REACH,
  type Stop,
  shopOpen,
  stopName,
  strapsOn,
  type TransportSeen,
  type TransportView,
  trolleyCode,
  trolleyTakes,
  VEHICLE_NAME,
  warmth,
} from "@yutopia/shared/transport";
import { WORN } from "@yutopia/shared/worn";
import { jobText } from "../job-texts.ts";
import { Drop, type Player, type Vehicle } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Transport (docs/plan/145-transport.md): the board of loads at the depot's window (and the phone's Jobs app) — food
// from the kitchens to people's doors, parcel rounds from the post office, cargo dock to dock, taxi fares, the bus line
// — taken one at a time by whoever's on duty (F1a, by rank). A load's boxes are real: in your hands (both, F7a — or a
// hand trolley's stack), in a vehicle's back (yours pays more, F3a; the depot's lent on duty), set down on the ground
// as a Drop anyone can take (F8a: stolen), spilled from the back on a hard turn (the driver's client's Jolt boxes, F2a)
// and knocked about (damage cuts the pay). Food cools (F4a). Done: paid through plan 144's jobs.done (rank, Economy).
// Players order too, free (F5a); with nobody on duty an NPC courier takes theirs.

export interface TransportHooks {
  /** a load's Drop picked up (survival's dark:pick hands it over): back into a runner's hands, or stolen */
  pick(client: WorldClient, p: Player, d: Drop): void;
  /** (F8a, plans 146/147) someone took another's load: who from, who, what */
  onStolen: ((from: number, by: number, cargo: CargoKind, n: number) => void) | null;
  /** (plan 168 phase 0) has a run in hand: back in the game they're on duty still, and can't go off it till it's done or
   *  given back — a run finished off duty paid nothing and said nothing */
  has(uid: number): boolean;
  /** (plan 148) a loose load laid on the land (a felled tree's logs): nobody's, anyone's to carry off */
  lay(cargo: CargoKind, n: number, x: number, y: number, yaw?: number): void;
  /** (plan 148) the loose load in someone's hands (none: null) — and taken out of them (the saw's) */
  hands(p: Player): Loose | null;
  takeHands(p: Player): Loose | null;
  /** (plan 148) loose loads aboard a car (by its key): how many of a cargo, and taken out (all) */
  aboard(car: string, cargo: CargoKind): number;
  takeAboard(car: string, cargo: CargoKind): number;
  /** (plan 158) everything aboard a car (by its key): every run's load and the loose ones, in places */
  held(car: string): number;
  /** (plan 148) a car's loose loads changed: every car's of `cargo` (features/builder.ts tells the clients) */
  onAboard: ((cargo: CargoKind, byCar: Record<string, number>) => void) | null;
  /** (plan 168) a cargo load laid on the board by hand, dock to dock (their buildings): its id (the tests') */
  offer(from: string, to: string, cargo: CargoKind, n: number): string | null;
  /** (plan 168 phase 8) a food order laid on the board from this kitchen (the tests') */
  offerFood(kitchen: string, doors?: number): string | null;
  /** (plan 168 phase 10) a drop-and-hook load laid on the board (the tests') */
  offerHook(from: string, to: string, cargo: CargoKind, n: number): string | null;
  /** (plan 168 phase 10, F5a) a lorry's trailer about to be let down (still on its fifth wheel) by `p`: in its run's
   *  receiver's bay that's the delivery; anywhere else it's still the run's */
  unhitch?(id: string, p: Player): void;
  /** (plan 168 phase 10) lorry `from`'s dropped trailer taken by lorry `to`: what's in it is aboard `to` now */
  rehitch?(from: string, to: string): void;
  /** (plan 168 phase 3) the docks (their buildings) where the dock hand's at work on someone's truck now */
  handAt(): string[];
  /** a car of this key now (its kind, its back, stopped) */
  car(key: string): {
    key: string;
    kind: string;
    back: { x: number; z: number };
    stopped: boolean;
    /** (its driver, or at its back — a locked one its owner's alone) */
    may: (p: Player) => boolean;
  } | null;
}

interface Run {
  load: Load;
  uid: number;
  /** units still at its start, in the hands (a trolley's stack: several), in vehicles (by the car's object id) */
  left: number;
  hand: number;
  trolley: boolean;
  aboard: Map<string, number>;
  /** Drops of its units lying about */
  dropped: Set<string>;
  given: number;
  lost: number;
  damage: number;
  /** picked up (food's warmth runs from here) */
  hotAt: number;
  own: boolean;
  /** taxi: the fare (an NPC's key, or a player's uid), the meter */
  fareKey: string;
  fareUid: number;
  meterM: number;
  meterAt: { x: number; z: number } | null;
  /** (plan 151) taxi: hard brakes and hits with the fare aboard; the speed last seen (its state's time), its dents */
  brakes: number;
  hits: number;
  lastV: number;
  lastAt: number;
  dents: number;
  roughAt: number;
  /** (plan 151 F5a) bus: held at a stop since (its index), what the stops have paid (§ at my rank) */
  holdAt: number;
  holdStop: number;
  paid: number;
  late: number;
  /** (plan 151 F4a) parcels left on mats */
  mat: number;
  /** (plan 168 F2a) cargo: each back-in's grade (0–1); the pulls forward made lining up for the one coming, and which
   *  way it was last moving by the bay (−1 backing, 1 forward) */
  docks: number[];
  pulls: number;
  pullDir: number;
  /** (plan 168 phase 4) the last jump or bump the stack in my arms was checked against */
  joltAt?: number;
  /** (plan 168 phase 6, F4a) of what's still mine: how many boxes are dented, ruined */
  dent: number;
  ruin: number;
  /** (plan 168 phase 8) food: when the cook has it up at the pass (0: no wait) */
  upAt: number;
  /** (plan 168 phase 9, F12a) orders in the thermal backpack (hands free); the clock it last cooled by; the fall
   *  it was last shaken by */
  pack: number;
  /** (plan 168 phase 10, F5a) drop-and-hook: the lorry whose trailer stands loaded with it */
  hook?: string;
  /** (plan 168 phase 11, F10a) an NPC fare's mood; a case for the boot — going in since, coming out since; when
   *  they next speak on the way, last said I was going fast, last spoke of the radio */
  mood?: FareMood;
  luggage?: boolean;
  lugIn?: number;
  lugOut?: number;
  chatAt?: number;
  fastAt?: number;
  radioAt?: number;
  /** (plan 168 phase 12, F10a) the bus: its doors open (BUS_DOOR's bits), knelt; stopped at this stop since, told to
   *  open them; how near the kerb there; the stop the bell's rung for; the rough ride counted at the last stop */
  doors?: number;
  kneel?: boolean;
  askAt?: number;
  asked?: boolean;
  kerb?: number;
  bell?: number;
  roughAtStop?: number;
  doorSaid?: number;
  packAt?: number;
  packJolt?: number;
  viewAt?: number;
  /** (plan 168 phase 7) how many the receivers refused (ruined) */
  refused: number;
  /** hay's last bale off in the wind (ms) */
  windAt?: number;
  /** (plan 168 phase 5) told once that they drove off with the back open or the load unstrapped */
  backSaid?: boolean;
  /** (plan 168 phase 3) a pallet of this load on the forks of the forklift I drive: how many units */
  fork: { vid: string; n: number } | null;
  /** (plan 168 phase 3) the dock hand at work on a truck of mine in a bay: which, loading or unloading, at which
   *  stop, the next pallet at (ms) */
  job: { car: string; dir: "in" | "out"; stop: Stop; at: number } | null;
}

/** Someone with a load in their hands that's no run's (a thief's; plan 148: a log). */
export interface Loose {
  cargo: CargoKind;
  n: number;
}

const BOARD_EVERY = 12_000;
const SEND_EVERY = 1000;
const TAXI_BOARD_MS = 3 * 60_000;
const COURIER_AFTER = 75_000;
/** a run's never given up sooner than this (ms) */
const GIVE_UP_MIN = 5 * 60_000;
/** (a test's: every run out of time after this) */
const GIVE_UP_TEST = Number(process.env.YUTOPIA_GIVE_UP_MS) || 0;
/** what a food order is, eaten (inventory EATEN: health and warmth) */
const MEAL = "meat_cooked";
/** (tests: YUTOPIA_COURIER_MS shortens the wait for the courier and its ride, read when it's needed) */
const courierAfter = () => Number(process.env.YUTOPIA_COURIER_MS) || COURIER_AFTER;
const LOOSE_MS = 10 * 60_000;
/** (plan 151) the fare's words: on getting in (where to), on a hard brake, on a hit, on getting out */
const FARE = {
  in: (to: Stop): [string, string] => [`${stopName(to)}, please.`, `${stopName(to, true)}, por favor.`],
  brake: [
    ["Whoa — easy!", "Opa — calma!"],
    ["Mind the brakes, will you?", "Vai com calma no freio, tá?"],
    ["I'd like to get there in one piece.", "Quero chegar inteiro."],
  ] as [string, string][],
  hit: [
    ["Hey! Watch where you're going!", "Ei! Olha por onde anda!"],
    ["Are you even looking at the road?", "Você está olhando a estrada?"],
  ] as [string, string][],
  out: (smooth: boolean): [string, string] =>
    smooth
      ? ["Lovely ride — keep the change.", "Ótima corrida — fica com o troco."]
      : ["Here's your fare.", "Tá aqui a corrida."],
};
/** (plan 151 F4a) a parcel on a mat this long: taken in */
const MAT_MS = 4 * 60_000;
/** (plan 148) a felled tree's logs lie longer */
const looseMs = (c: CargoKind) => (c === "log" ? 45 * 60_000 : LOOSE_MS);
const KNOCK_EVERY = 250;
/** (plan 168 phase 8; the tests') shops open at every hour; the cook's and the clerk's time */
const SHOPS_OPEN = !!process.env.YUTOPIA_SHOPS_OPEN;
const COOK_TEST = Number(process.env.YUTOPIA_COOK_MS) || 0;
const CLERK_EVERY = Number(process.env.YUTOPIA_CLERK_MS) || CLERK_MS;
/** (plan 168 phase 5) a spill's boxes lie each its own, up to this many (the rest one pile with the last) */
const SPILL_EACH = 12;
/** each kind's share of the board */
const SHARE: Record<LoadKind, number> = { food: 3, parcels: 3, cargo: 3, taxi: 2, bus: 1 };

const pick1 = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
/** (plan 168 phase 14, F11a) why a run failed, and what the dispatcher says of each: [en, pt] */
type FailWhy = "late" | "ruined" | "lost" | "stolen" | "quit" | "fare";
const FAIL_LINES: Record<Exclude<FailWhy, "quit" | "fare">, readonly [string, string][]> = {
  late: [
    [
      "They stopped waiting an hour ago. It's gone to someone else.",
      "Desistiram de esperar faz tempo. Passei pra outro.",
    ],
    ["A clock comes with every load. Read it next time.", "Toda carga vem com relógio. Da próxima, olhe pra ele."],
    [
      "I had the customer on the line twice. Don't take what you can't make.",
      "O cliente ligou duas vezes. Não pegue o que não dá conta.",
    ],
  ],
  ruined: [
    ["It got there in pieces. Nobody signs for pieces.", "Chegou em pedaços. Ninguém assina por pedaços."],
    [
      "Strap it, shut it, drive like it's yours. That one's a write-off.",
      "Amarre, feche, dirija como se fosse seu. Essa foi pro lixo.",
    ],
    ["I've seen loads fall off a cliff in better shape.", "Já vi carga cair de barranco e chegar melhor."],
  ],
  lost: [
    ["You left with a load and came back with a story.", "Você saiu com a carga e voltou com uma história."],
    ["It's somewhere on a road. Not where it was going.", "Está em alguma estrada. Não onde devia."],
    ["Count them in, count them out. You came up empty.", "Conte na entrada, conte na saída. Você voltou zerado."],
  ],
  stolen: [
    ["Robbed. Lock the back and don't leave it standing open.", "Roubaram. Tranque a traseira e não largue aberta."],
    [
      "Somebody's selling our boxes tonight. Watch your back doors.",
      "Tem alguém vendendo nossas caixas hoje. Olho na traseira.",
    ],
    ["It walked off while you weren't looking. It happens once.", "Sumiu enquanto você não olhava. Acontece uma vez."],
  ],
};
/** (F11a) a kind held back from someone after failing one of it */
const HOLD_MS = Number(process.env.YUTOPIA_HOLD_MS) || 5 * 60_000;
/** (plan 168 phase 3) the dock hand's pace (a test's: shorter) */
const HAND_MS = Number(process.env.YUTOPIA_DOCK_HAND_MS) || DOCK_HAND_MS;
/** (plan 168 phase 11) a fare's case into the boot and out (the tests' shorter); a mood forced, a second hail sure
 *  or never (the tests') */
const LUG_MS = Number(process.env.YUTOPIA_LUGGAGE_MS) || LUGGAGE_MS;
const HAIL_CHANCE = process.env.YUTOPIA_HAIL_AGAIN ? Number(process.env.YUTOPIA_HAIL_AGAIN) : HAIL_AGAIN;
const moodTest = () => process.env.YUTOPIA_FARE_MOOD as FareMood | undefined;
/** (plan 168 phase 10) an empty trailer's bonus stands this long (the tests' shorter) */
const HOOK_BACK = Number(process.env.YUTOPIA_HOOK_BACK_MS) || HOOK.back;
const SPRINT = GAITS.indexOf("sprint");
/** (tests: YUTOPIA_DOCK_HAND_HOURS "0-24" — a dock hand whatever the hour the suite's run at) */
const HAND_HOURS = ((): readonly [number, number] => {
  const m = /^(\d+)-(\d+)$/.exec(process.env.YUTOPIA_DOCK_HAND_HOURS ?? "");
  return m ? [Number(m[1]), Number(m[2])] : DOCK_HAND_HOURS;
})();
/** (plan 151) what one says taking their order at the door: [en, pt] */
const THANKS: readonly [string, string][] = [
  ["Thanks — just what I was waiting for.", "Obrigado — era isso que eu estava esperando."],
  ["Oh, that was quick. Thank you!", "Nossa, que rápido. Obrigado!"],
  ["Lovely, thanks.", "Ótimo, valeu."],
  ["Cheers — mind the step.", "Valeu — cuidado com o degrau."],
];
const bOf = (key: string): Building | undefined => BUILDINGS.find((b) => b.key === key);
const stopAt = (b: Building, out = 2): Stop => {
  const [x, z] = doorOf(b, out);
  return { x, z, name: b.name, building: b.key, tag: "door", door: doorOf(b, 0) };
};
/** (plan 168 phase 1, F2a) a building's dock: its bay (shared docks.ts — a side or the back, off the street), the stop
 *  a point in it by the bumpers; with no bay anywhere, its door a vehicle's length out as before (plan 151) */
const dockAt = (b: Building): Stop => {
  const bay = bayFor(b);
  if (!bay) return { ...stopAt(b, 4), name: `${b.name} dock`, tag: "dock" };
  const at = bayPoint(bay, BAY_STOP);
  return {
    x: at.x,
    z: at.z,
    name: `${b.name} dock`,
    building: b.key,
    tag: "dock",
    door: [bay.x, bay.z],
    bay: { x: bay.x, z: bay.z, a: bay.a },
    stack: yardOf(b, bay).stack,
  };
};
/** (plan 151) a cargo's name (en, pt), lower case */
const cargoNames = (c: CargoKind): [string, string] => [CARGO[c].name[0].toLowerCase(), CARGO[c].name[1].toLowerCase()];
const kindNames = (k: LoadKind): [string, string] => [KIND_NAME[k][0], KIND_NAME[k][1]];
/** (plan 151 phase 0) the road's edge nearest (x, y): a lane's point, out to its kerb (where a cab can stop by them) */
let lanes: ReturnType<typeof buildLanes> | null = null;
function kerbNear(x: number, y: number): { x: number; z: number } | null {
  try {
    lanes ??= buildLanes(WAYS);
    const at = nearestLane(lanes, x, y, 60);
    if (!at) return null;
    const p = pointOn(lanes.lanes[at.lane].r, at.s);
    return busKerbAt({ x: p.x, z: p.z, a: p.a });
  } catch {
    return null;
  }
}
/** (plan 156 F2a) The docks as laid: the code's, and every depot God mode put down (a depot's makes the town's). */
const docksNow = (): Dock[] => {
  const town = DOCKS.find((d) => d.building === "depot");
  return [
    ...DOCKS,
    ...DEPOTS.filter((k) => k.key !== "depot").map((k) => ({ building: k.key, makes: town?.makes ?? [] })),
  ];
};
const isDepot = (key: string) => DEPOTS.some((k) => k.key === key);
/** How far a depot's cargo goes at most when a dock's that near (m): the doors round it (F2a). */
const DEPOT_ROUND = 1500;
const homesOfTown = () =>
  BUILDINGS.filter((b) => b.kind === "house" || b.kind === "farmhouse" || b.kind === "hotel").filter(
    (b) => !b.key.startsWith("strike-"),
  );
const townDoors = () =>
  BUILDINGS.filter(
    (b) =>
      !b.key.startsWith("strike-") &&
      !b.key.startsWith("bus-") &&
      b.kind !== "shelter" &&
      b.kind !== "silo" &&
      b.key !== "hq" &&
      b.key !== "east" &&
      b.key !== "south",
  );

/** A way's length (m): along the roads when there's a route, else straight × 1.3. */
const lengths = new Map<string, number>();
function wayLen(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const k = `${Math.round(a.x)},${Math.round(a.z)}>${Math.round(b.x)},${Math.round(b.z)}`;
  const got = lengths.get(k);
  if (got !== undefined) return got;
  let m = Math.hypot(a.x - b.x, a.z - b.z) * 1.3;
  try {
    const r = route([a.x, a.z], [b.x, b.z], "car");
    if (r?.along.length) m = r.along[r.along.length - 1];
  } catch {
    // (no graph: straight)
  }
  if (lengths.size > 4000) lengths.clear();
  lengths.set(k, m);
  return m;
}

registerFeature((room: WorldRoom) => {
  const board = new Map<string, Load>();
  const runs = new Map<number, Run>(); // by the runner's uid
  const loose = new Map<number, Loose>(); // a thief's hands, by uid
  const looseDrops = new Map<string, { cargo: CargoKind; at: number }>();
  // (plan 148) loose loads aboard: a car's key → cargo → how many (a builder's logs in a pickup's bed)
  const looseAboard = new Map<string, Map<CargoKind, number>>();
  const looseIn = (key: string) => {
    let n = 0;
    for (const [c, k] of looseAboard.get(key) ?? []) n += k * CARGO[c].size;
    return n;
  };
  const aboardChanged = (cargo: CargoKind) => {
    if (!hooks.onAboard) return;
    const out: Record<string, number> = {};
    for (const [k, m] of looseAboard) {
      const n = m.get(cargo) ?? 0;
      if (n > 0) out[k] = n;
    }
    hooks.onAboard(cargo, out);
  };
  const dropRun = new Map<string, number>(); // a Drop's id → its run's uid
  /** (plan 151 F2a) each runner's chain: its bonus share, when their last run was done */
  const chains = new Map<number, { k: number; at: number }>();
  /** (plan 168 F11a) the kinds dispatch is holding back from someone (till when) */
  const heldBack = new Map<number, Map<LoadKind, number>>();
  const heldLeft = (uid: number, k: LoadKind, now: number) => Math.max(0, (heldBack.get(uid)?.get(k) ?? 0) - now);
  const chainOf = (uid: number, now: number) => {
    const c = chains.get(uid);
    return c ? chainNext(c.k, c.at, now) : 0;
  };
  /** (plan 151 F4a) parcels left on mats: a Drop's id → when, whose run it was (lifted by anyone: a theft) */
  const mats = new Map<string, { at: number; from: number }>();
  const knockAt = new Map<number, number>();
  let seq = 0;
  let seenAt = 0;
  let seenSig = "";
  /** (plan 168 phase 5, F3a) each vehicle's back, by its key: BACK's bits (none: shut, no strap on) */
  const backs = new Map<string, number>();
  const shutSaid = new Map<number, number>();
  /** (plan 151 F1a) what's aboard each vehicle (a run's load, a loose one), as everyone draws it */
  const seenNow = (): TransportSeen["cars"] => {
    const out: TransportSeen["cars"] = {};
    const put = (key: string, c: CargoKind, n: number, dent = 0, ruin = 0) => {
      if (n > 0 && (!out[key] || out[key][1] < n)) out[key] = dent || ruin ? [c, n, dent, ruin] : [c, n];
    };
    // (plan 168 phase 6: a run's dented and ruined boxes drawn among what's aboard — the ruined first)
    for (const r of runs.values())
      if (r.load.cargo)
        for (const [k, n] of r.aboard) {
          const ruin = Math.min(n, r.ruin);
          put(k, r.load.cargo, n, Math.min(n - ruin, r.dent), ruin);
        }
    for (const [k, m] of looseAboard) for (const [c, n] of m) put(k, c, n);
    return out;
  };
  let boardAt = 0;
  let sendAt = 0;
  let dirty = true;

  const players = () => [...room.state.players.values()].filter((q) => !q.bot);
  const playerOf = (uid: number) => players().find((q) => q.uid === uid);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  /** (plan 140 Eat & drink) a player's food come: a hot meal in their pack (or at their feet, the pack full) */
  const fed = (q: Player, meal: { item: string; n: number } = { item: MEAL, n: 1 }) => {
    const sv = room.survival;
    if (sv && !sv.give(q.sid, meal.item, meal.n)) sv.give(q.sid, meal.item, meal.n, true);
  };
  /** (plan 150 F6a, plan 151 phase 1) a toast in both languages */
  const say = (p: Player, en: string, pt: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", { ...bi(en, pt), tone });
  };
  /** (plan 151) an NPC's line, both languages (over their head) */
  const npcSay = (key: string, en: string, pt: string) => room.npcMind?.sayLine(key, biOf({ en, pt }));
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "transport");
  /** (plan 168 phase 15) the dispatcher on at this hour — the day's, the night's — has a word: on the feed, and from
   *  whoever works the depot's window, if someone does */
  const dispatch = (p: Player, what: DispatchSays) => {
    const [en, pt] = dispatchLine(room.state.hour, what, Math.random());
    say(p, en, pt);
    // (plan 173: and on the phone — Dispatch's thread)
    jobText(p.uid, "dispatch", en.replace(/^[^“]*“|”$/g, ""), pt.replace(/^[^“]*“|”$/g, ""));
    const at = room.npcMind?.passOf?.("depot");
    if (at) npcSay(at.key, en.replace(/^[^“]*“|”$/g, ""), pt.replace(/^[^“]*“|”$/g, ""));
  };
  /** who's had the shift's first load, the backpack, the keys from the dispatcher (till they're off duty) */
  const told = new Map<number, Set<DispatchSays>>();
  const dispatchOnce = (p: Player, what: DispatchSays): boolean => {
    if (!onDuty(p)) return false;
    const s = told.get(p.uid) ?? new Set<DispatchSays>();
    if (s.has(what)) return false;
    s.add(what);
    told.set(p.uid, s);
    dispatch(p, what);
    return true;
  };
  const xpOf = (uid: number) => room.jobs?.of(uid).find((j) => j.job === "transport")?.xp ?? 0;
  const newId = (k: string) => `${k[0]}${(++seq).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

  // ── the board ──
  const make = (kind: LoadKind, who: Orderer, from: Stop, to: Stop[], cargo: CargoKind | null, n: number): Load => {
    let dist = 0;
    let at = from;
    for (const s of to) {
      dist += wayLen(at, s);
      at = s;
    }
    const price = priceOf(kind, dist, n);
    const size = cargo ? CARGO[cargo].size * n : 0;
    return {
      id: newId(kind),
      kind,
      from,
      to,
      cargo,
      n,
      pay: price.pay,
      xp: price.xp,
      time: price.time,
      dist: Math.round(dist),
      who,
      needs: kind === "cargo" ? classFor(size) : null,
      at: Date.now(),
    };
  };
  /** (plan 168 phase 8) open at this hour (every hour with YUTOPIA_SHOPS_OPEN) */
  const shopIn = (key: string) => SHOPS_OPEN || shopOpen(key, room.state.hour);
  const makeFood = (from?: string, doors = 0): Load | null => {
    const open = KITCHENS.filter(shopIn);
    const kitchen = open.length ? bOf(from ?? pick1(open)) : undefined;
    if (!kitchen) return null;
    // (F5a) an NPC at home, hungry first; else anyone with a home; else a door in town
    const homes = room.npcMind?.homes() ?? [];
    const hungry = homes.filter((h) => h.hunger < 60);
    const h = pick1(hungry.length ? hungry : homes.length ? homes : [null]);
    const b = h ? bOf(h.home) : pick1(homesOfTown());
    if (!b || b.key === kitchen.key) return null;
    const to: Stop = {
      ...stopAt(b),
      name: h ? `${h.name} · ${b.name}` : b.name,
      npc: h?.key,
      tag: h ? "home" : "door",
      who: h?.name,
    };
    // (plan 151: the bakery's a bag of bread; the bar's and the diner's pizza boxes or a bag)
    const cargo: CargoKind = kitchen.key === "bakery" || Math.random() < 0.6 ? "bag" : "pizza";
    // (plan 168 phase 9, F12a) batched: two or three doors' orders from the one kitchen, for the backpack — each
    // other door a home of its own
    const want =
      doors ||
      (Math.random() < PACK.share
        ? PACK.batch[0] + Math.floor(Math.random() * (PACK.batch[1] - PACK.batch[0] + 1))
        : 1);
    const tos = [to];
    const others = homes.filter((o) => o.key !== h?.key).sort(() => Math.random() - 0.5);
    for (const o of others) {
      if (tos.length >= Math.min(want, PACK.holds)) break;
      const ob = bOf(o.home);
      if (!ob || ob.key === kitchen.key || tos.some((t) => t.building === ob.key)) continue;
      tos.push({ ...stopAt(ob), name: `${o.name} · ${ob.name}`, npc: o.key, tag: "home", who: o.name });
    }
    // (not enough of them with a home: doors in town)
    for (const ob of [...homesOfTown()].sort(() => Math.random() - 0.5)) {
      if (tos.length >= Math.min(want, PACK.holds)) break;
      if (ob.key === kitchen.key || tos.some((t) => t.building === ob.key)) continue;
      tos.push({ ...stopAt(ob), name: ob.name, tag: "door" });
    }
    return make(
      "food",
      h ? { npc: h.key, name: h.name } : { town: true, name: b.name },
      stopAt(kitchen),
      tos,
      cargo,
      tos.length,
    );
  };
  const makeParcels = (): Load | null => {
    const post = bOf("post");
    if (!post || !shopIn("post")) return null;
    const doors = townDoors().filter((b) => b.key !== "post" && !isDepot(b.key) && b.key !== "station");
    const n = 3 + Math.floor(Math.random() * 4);
    const pickd: Building[] = [];
    while (pickd.length < n && doors.length) pickd.push(doors.splice(Math.floor(Math.random() * doors.length), 1)[0]);
    // (round in an order a postman would walk it: nearest next)
    const to: Stop[] = [];
    let at = stopAt(post);
    // (plan 168 phase 0: a home's door is its NPC's — they take it at the door; nobody in is known on arrival, never
    // rolled here)
    const homes = room.npcMind?.homes() ?? [];
    const rest: Stop[] = pickd.map((b) => {
      const h = homes.find((q) => q.home === b.key);
      return h ? { ...stopAt(b), npc: h.key, who: h.name, tag: "home" as const } : stopAt(b);
    });
    while (rest.length) {
      rest.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
      at = rest.shift() as Stop;
      to.push(at);
    }
    return make("parcels", { town: true, name: "Post office" }, stopAt(post), to, "parcel", to.length);
  };
  const makeCargo = (): Load | null => {
    const docks = docksNow();
    const froms = docks.filter((d) => d.makes.length && bOf(d.building));
    const f = pick1(froms);
    const tos = docks.filter((d) => d.building !== f.building && bOf(d.building));
    // (plan 156 F2a: a depot's cargo to the doors round it, when there are any)
    const from = bOf(f.building);
    const near =
      from && isDepot(f.building)
        ? tos.filter((d) => {
            const b = bOf(d.building);
            return !!b && Math.hypot(b.x0 - from.x0, b.z0 - from.z0) < DEPOT_ROUND;
          })
        : [];
    const t = pick1(near.length ? near : tos);
    const fb = bOf(f.building);
    const tb = bOf(t.building);
    if (!fb || !tb) return null;
    // (plan 168 phase 16: glass is the Senior driver's — never the only cargo load a Driver could have had)
    const open = [...board.values()].some(
      (l) => l.kind === "cargo" && !l.taken && !l.express && l.needs !== "lorry" && l.cargo !== "glass",
    );
    const plain = f.makes.filter((c) => c !== "glass");
    const cargo = pick1(open || !plain.length ? f.makes : plain);
    const size = CARGO[cargo].size;
    // (a car's boot, a van's, a box truck's or a lorry's worth)
    const rooms = [4, 4, 8, 10, 16, 18, 30, 40];
    const count = (r: number) => Math.max(1, Math.floor(r / size));
    // (plan 168: with none on the board a Driver may take — every one a lorry's, the Hauler's — this one's smaller)
    const fit = open ? rooms : rooms.filter((r) => classFor(count(r) * size) !== "lorry");
    // (glass: a few frames, a van's or a pickup's worth)
    const n = cargo === "glass" ? 2 + Math.floor(Math.random() * 3) : count(pick1(fit.length ? fit : rooms));
    const l = make("cargo", { town: true, name: tb.name }, dockAt(fb), [dockAt(tb)], cargo, n);
    // (plan 168 phase 10, F5a) a lorry's load: most a trailer standing loaded in the sender's bay
    if (l.needs === "lorry" && l.from.bay && l.to[0]?.bay && Math.random() < HOOK.share) l.hook = true;
    return l;
  };
  const makeTaxi = (near?: { x: number; z: number }): Load | null => {
    // (plan 168 phase 11: `near` — a second fare hailing by where the last got out)
    const about = (room.npcMind?.about() ?? []).filter(
      (q) => !near || Math.hypot(q.x - near.x, q.y - near.z) <= HAIL_NEAR,
    );
    const taken = new Set(
      [...board.values(), ...[...runs.values()].map((r) => r.load)]
        .map((l) => l.who)
        .flatMap((w) => ("npc" in w ? [w.npc] : [])),
    );
    const free = about.filter((a) => !taken.has(a.key));
    if (!free.length) return null;
    const a = pick1(free);
    const far = townDoors().filter((b) => {
      const [x, z] = doorOf(b);
      return Math.hypot(x - a.x, z - a.y) > 220;
    });
    if (!far.length) return null;
    const b = pick1(far);
    // (plan 151: at the road's edge nearest them — where a cab can pull in — not just open ground)
    const edge = kerbNear(a.x, a.y);
    const kerb = (edge && Math.hypot(edge.x - a.x, edge.z - a.y) < 60
      ? room.gridFor(0, 0).nearestOpen(edge.x, edge.z, 3)
      : null) ??
      room.gridFor(0, 0).nearestOpen(a.x, a.y, 4) ?? { x: a.x, y: a.y };
    return make(
      "taxi",
      { npc: a.key, name: a.name },
      { x: kerb.x, z: kerb.y, name: a.name, npc: a.key, tag: "kerb", who: a.name },
      [stopAt(b)],
      null,
      1,
    );
  };
  const MAKERS: Record<Exclude<LoadKind, "bus">, () => Load | null> = {
    food: makeFood,
    parcels: makeParcels,
    cargo: makeCargo,
    taxi: () => makeTaxi(),
  };
  const fillBoard = (now: number) => {
    for (const [id, l] of board) {
      const life = l.kind === "taxi" && "npc" in l.who ? TAXI_BOARD_MS : BOARD_MS;
      // (a player's order waits longer — then an NPC courier takes it: courier below)
      if (!("uid" in l.who) && now - l.at > life) {
        board.delete(id);
        dirty = true;
      }
    }
    // (an express load is over and above its kind's share: the ranks under the Fleet boss's don't see it)
    const count = (k: LoadKind) =>
      [...board.values()].filter((l) => l.kind === k && !("uid" in l.who) && !l.express).length;
    for (const k of Object.keys(MAKERS) as Exclude<LoadKind, "bus">[]) {
      if (board.size >= BOARD_MAX) break;
      if (count(k) >= SHARE[k]) continue;
      const l = MAKERS[k]();
      // (plan 168 phase 16) one express load on the board at a time — food, parcels or cargo: a short clock, the best
      // pay, the Fleet boss's
      if (
        l &&
        k !== "taxi" &&
        !("uid" in l.who) &&
        Math.random() < 0.2 &&
        count(k) > 0 &&
        ![...board.values()].some((q) => q.express)
      ) {
        l.express = true;
        l.time = Math.round(l.time * EXPRESS.time);
        l.pay = Math.round(l.pay * EXPRESS.pay);
        l.xp = Math.round(l.xp * EXPRESS.xp);
      }
      if (l) {
        board.set(l.id, l);
        dirty = true;
      }
    }
    // the bus line: one shift on the board while a line runs (the bus's driver hands it over)
    const bus = busLine();
    if (bus && !count("bus") && ![...runs.values()].some((r) => r.load.kind === "bus")) {
      const l = make("bus", { town: true, name: "Town bus" }, bus[0], bus, null, bus.length);
      board.set(l.id, l);
      dirty = true;
    }
  };

  // ── the bus line (plan 143's stops) ──
  const busLine = (): Stop[] | null => {
    const stops = room.busStops?.() ?? [];
    return stops.length >= 2
      ? stops.map((s, i) => ({
          x: s.x,
          z: s.z,
          name: s.name || `Stop ${i + 1}`,
          tag: "bus" as const,
          no: i + 1,
          building: s.building || undefined,
        }))
      : null;
  };

  // ── vehicles ──
  interface Car {
    /** the car's lasting id: its object's */
    key: string;
    kind: string;
    x: number;
    z: number;
    a: number;
    /** a lorry's trailer's angle to it */
    rel: number;
    back: { x: number; z: number };
    stopped: boolean;
    own: (uid: number) => boolean;
    locked: boolean;
    vid: string;
    /** (plan 158) a lorry with no trailer on its fifth wheel: nothing goes in */
    bare: boolean;
    /** (plan 168 phase 10) its trailer let down: where */
    drop: TrailerDrop | null;
    /** (plan 159 F1) its model (the look's variant): what fits in its back is its measured back's */
    variant: string;
  }
  /** (the back-in's: its driver, or at its back — a locked one its owner's alone) */
  const mayUse = (p: Player, car: Car): boolean =>
    (!!car.vid && p.busy === `drive:${car.vid}`) || (near(p, car.back, 8) && (car.own(p.uid) || !car.locked));
  /** (plan 168 phase 2, F2a) Backed in at a dock's stop: in its bay — straight, close to the bumpers, between the
   *  lines — and how well (0–1, less for each pull forward it took); a dock with no bay: its back within reach, not
   *  graded (−1). Not in: why, when it's near enough to have been tried. */
  const dockedAt = (car: Car, s: Stop, pulls: number): { ok: boolean; grade: number; why: [string, string] | null } => {
    const d = Math.hypot(car.back.x - s.x, car.back.z - s.z);
    if (!s.bay) return { ok: d <= DOCK_REACH, grade: -1, why: null };
    const { pose, width } = dockPose(s.bay, car.kind, car.x, car.z, car.a, car.rel);
    if (inBay(pose, width)) return { ok: true, grade: bayGrade(pose, width, pulls), why: null };
    if (d > DOCK_REACH + 4) return { ok: false, grade: 0, why: null };
    if (pose.angle > Math.PI / 2)
      return {
        ok: false,
        grade: 0,
        why: ["Back in: its tail to the dock's door.", "Entre de ré: a traseira na porta da doca."],
      };
    if (pose.angle > BAY_ANGLE)
      return {
        ok: false,
        grade: 0,
        why: ["Not straight in the bay: pull forward and line up.", "Torto na vaga: vá à frente e alinhe."],
      };
    if (pose.gap > BAY_GAP)
      return {
        ok: false,
        grade: 0,
        why: ["Too far from the bumpers: back up closer.", "Longe dos batentes: chegue mais de ré."],
      };
    return {
      ok: false,
      grade: 0,
      why: ["Over the bay's lines: come in between them.", "Em cima das faixas: entre no meio da vaga."],
    };
  };
  /** a back-in made: its grade kept for the pay, said */
  const docked = (p: Player, r: Run, grade: number) => {
    r.pulls = 0;
    r.pullDir = 0;
    if (grade < 0) return;
    r.docks.push(grade);
    const g = dockLetter(grade);
    say(p, `Docking: ${g}.`, `Encostada: ${g}.`);
  };
  const driving = (p: Player, car: Car) => !!car.vid && p.busy === `drive:${car.vid}`;
  /** (plan 168 phase 3) a dock hand at work at this hour (none at night) */
  const handIn = () => dockHandIn(room.state.hour, HAND_HOURS);
  const NO_HAND = [
    "No dock hand at this hour: the pallets are yours. Take the forklift.",
    "Sem ajudante a esta hora: os paletes são seus. Pegue a empilhadeira.",
  ] as const;
  /** (plan 168 phase 3) the forklift this player drives, if they're on one */
  const forkOf = (uid: number): Vehicle | null => {
    const q = [...room.state.players.values()].find((x) => x.uid === uid);
    const v = q?.busy.startsWith("drive:") ? room.state.vehicles.get(q.busy.slice(6)) : undefined;
    return v && v.kind === "forklift" ? v : null;
  };
  const carOf = (id: string): Car | null => {
    const v: Vehicle | undefined =
      room.state.vehicles.get(id) ?? [...room.state.vehicles.values()].find((q) => q.obj === id);
    const o = room.state.objects.get(v?.obj || id);
    const def = o && o.kind === "car" ? fromSchema(o) : null;
    if (v) {
      const kind = v.kind;
      return {
        key: v.obj || v.id,
        kind,
        x: v.x,
        z: v.z,
        a: v.a,
        rel: Number(v.trailer) || 0,
        back: backPoint(kind, v.x, v.z, v.a, Number(v.trailer) || 0),
        stopped: Math.abs(v.v) < STOPPED,
        own: (uid) => Number(def?.props?.ownerId) === uid,
        locked: !!def?.props?.locked,
        vid: v.id,
        bare: kind === "lorry" && v.rig !== 0,
        drop: kind === "lorry" && v.rig === 1 ? parseDrop(v.drop) : null,
        variant: lookFor(o?.id ?? v.id, kind as CarKind, def?.props ?? { variant: v.colour, role: v.role }).variant,
      };
    }
    if (!def || def.props?.driven) return null;
    const pose = parkedPose(def);
    const kind = carKindOf(def.props?.model);
    const pd = kind === "lorry" ? parseDrop(def.props?.drop) : null;
    return {
      drop: pd,
      key: id,
      kind,
      x: pose.x,
      z: pose.y,
      a: pose.a,
      rel: Number(def.props?.trailer) || 0,
      back: pd ? dropBack(pd) : backPoint(kind, pose.x, pose.y, pose.a, Number(def.props?.trailer) || 0),
      stopped: true,
      own: (uid) => Number(def.props?.ownerId) === uid,
      locked: !!def.props?.locked,
      vid: "",
      bare: kind === "lorry" && (!!def.props?.bare || !!def.props?.drop),
      variant: lookFor(id, kind, def.props ?? {}).variant,
    };
  };
  const aboardOf = (key: string): number => {
    let n = 0;
    for (const r of runs.values()) {
      const k = r.aboard.get(key) ?? 0;
      if (r.load.cargo) n += k * CARGO[r.load.cargo].size;
    }
    return n;
  };
  /** (plan 159 F1) how many of a cargo's boxes are in a car's back (every run's and the loose ones) */
  const boxesIn = (key: string, c: CargoKind): number => {
    let n = looseAboard.get(key)?.get(c) ?? 0;
    for (const r of runs.values()) if (r.load.cargo === c) n += r.aboard.get(key) ?? 0;
    return n;
  };
  /** (plan 159 F1) how many more of a cargo its model's back takes, laid in between its walls under its roof — the
   *  client lays them in the same (shared/car/beds.ts); none measured: no limit but its places */
  const roomFor = (car: Car, c: CargoKind): number => modelHolds(car.kind, car.variant, c) - boxesIn(car.key, c);
  /** (plan 159 F1) may this load go in this car's back at all: its kind carries it, its model's back is big enough */
  const takes = (car: Car, c: CargoKind): boolean => carries(car.kind, c) && modelHolds(car.kind, car.variant, c) > 0;
  const roomIn = (c: Car) => (c.bare ? 0 : placesOf(c.kind)) - aboardOf(c.key) - looseIn(c.key);
  const drivingOf = (p: Player): Car | null => {
    const m = /^drive:(.+)$/.exec(p.busy);
    return m ? carOf(m[1]) : null;
  };

  // ── the views ──
  const near = (p: Player, s: { x: number; z: number }, r: number) =>
    p.level === 0 && Math.hypot(p.x - s.x, p.y - s.z) <= r;
  /** (plan 151, F1) the kinds of my own vehicles (looked over every few seconds) */
  /** a player's own cars: each one's kind and model (plan 159: what fits is its model's back) */
  const ownKinds = new Map<number, { at: number; cars: { kind: string; variant: string }[] }>();
  const carsOwned = (uid: number): { kind: string; variant: string }[] => {
    const now = Date.now();
    const got = ownKinds.get(uid);
    if (got && now - got.at < 5000) return got.cars;
    const out: { kind: string; variant: string }[] = [];
    for (const o of room.state.objects.values()) {
      if (o.kind !== "car" || !o.props.includes(`"ownerId":${uid}`)) continue;
      const d = fromSchema(o);
      if (Number(d.props?.ownerId) !== uid) continue;
      const kind = carKindOf(d.props?.model);
      if (placesOf(kind) > 0) out.push({ kind, variant: lookFor(o.id, kind, d.props ?? {}).variant });
    }
    ownKinds.set(uid, { at: now, cars: out });
    if (ownKinds.size > 200) ownKinds.clear();
    return out;
  };
  const boardFor = (p: Player): BoardLoad[] => {
    const now = Date.now();
    const rank = rankOf(xpOf(p.uid));
    const scale = room.economy.pay.transport;
    const mine = carsOwned(p.uid);
    // (the kinds of mine a load fits all at once: its places, and its model's back — plan 159)
    const fits = (c: CargoKind, n: number) => [
      ...new Set(mine.filter((k) => fitsIn(k.kind, c, n) && modelHolds(k.kind, k.variant, c) >= n).map((k) => k.kind)),
    ];
    return [...board.values()]
      .filter(
        (l) =>
          !l.taken &&
          (l.needs !== "lorry" || rank >= LORRY_RANK) &&
          (!l.express || rank >= EXPRESS.rank) &&
          (l.cargo !== "glass" || rank >= GLASS_RANK),
      )
      .map((l) => ({
        id: l.id,
        kind: l.kind,
        from: l.from,
        to: l.to,
        cargo: l.cargo,
        n: l.n,
        pay: payAt(l.pay, rank, scale),
        xp: l.xp,
        time: l.time,
        dist: l.dist,
        who: l.who.name,
        player: "uid" in l.who,
        needs: l.needs,
        left: "uid" in l.who ? 0 : Math.max(0, BOARD_MS - (now - l.at)),
        fits: l.cargo && (l.kind === "cargo" || l.n > 1) ? fits(l.cargo, l.n) : null,
        mine: "uid" in l.who && l.who.uid === p.uid,
        held: heldLeft(p.uid, l.kind, now) || undefined,
        express: l.express || undefined,
        hook: l.hook || undefined,
        glass: l.cargo === "glass" || undefined,
      }))
      .sort((a, b) => Number(b.player) - Number(a.player) || KIND_RANK[a.kind] - KIND_RANK[b.kind]);
  };
  const legOf = (r: Run): Stop | null => {
    const l = r.load;
    if (l.kind === "taxi") {
      const f = r.fareKey ? room.npcMind?.fareOf(r.fareKey) : null;
      if (r.fareKey && f && f.phase !== "on") return { ...l.from, x: f.x, z: f.y };
      if (r.fareUid) {
        const q = playerOf(r.fareUid);
        if (q && !q.busy.startsWith("ride:car:")) return { ...l.from, x: q.x, z: q.y };
      }
      return l.to[0] ?? null;
    }
    if (l.kind === "bus") {
      const p = playerOf(r.uid);
      const bus = p ? drivingOf(p) : null;
      const at = bus?.kind === "bus" ? null : room.busWhere?.();
      return at ? { x: at.x, z: at.z, name: "The bus" } : (l.to.find((s) => !s.done) ?? null);
    }
    // (plan 168 phase 10) drop-and-hook: its trailer let down — in the yard, or on the way —: to it
    if (r.hook) {
      const d = room.carRig?.of(r.hook)?.drop;
      if (d) return { x: d.x, z: d.z, name: l.from.name, tag: "trailer" };
    }
    // (all picked or nothing in hand and none left to pick: the next stop not done)
    const toGo = l.to.find((s) => !s.done) ?? null;
    if (r.left > 0 && r.hand === 0 && r.pack === 0 && sumAboard(r) === 0) return l.from;
    if (toGo?.uid) {
      const q = playerOf(toGo.uid);
      if (q) return { ...toGo, x: q.x, z: q.y };
    }
    return toGo;
  };
  /** (plan 168 phase 10) a drop-and-hook run's trailer: standing in its sender's yard, on a fifth wheel, let down */
  const hookState = (r: Run): "yard" | "on" | "off" => {
    const L = r.hook ? room.carRig?.of(r.hook) : null;
    if (!L || L.rig === 0) return "on";
    const bay = r.load.from.bay;
    const at = bay ? hookDrop(bay) : null;
    return at && L.drop && Math.hypot(L.drop.x - at.x, L.drop.z - at.z) < 1 ? "yard" : "off";
  };
  /** the empties: a dropped-and-delivered trailer's lorry → whose run, its bonus (§, xp), till when */
  const empties = new Map<string, { uid: number; pay: number; xp: number; until: number }>();
  /** a lorry of the town's parked with its trailer on, nothing in it: its trailer the one stood in the yard — the
   *  nearest the depot */
  const hookLorry = (): string | null => {
    const dep = bOf("depot");
    const all = (room.carRig?.lorries() ?? [])
      .map((id) => ({ id, L: room.carRig?.of(id) }))
      .filter(
        (q) =>
          !!q.L &&
          !q.L.live &&
          q.L.rig === 0 &&
          !q.L.owned &&
          aboardOf(q.id) === 0 &&
          !empties.has(q.id) &&
          !looseAboard.get(q.id)?.size,
      );
    const d = (q: (typeof all)[number]) => (dep && q.L ? Math.hypot(q.L.x - dep.x0, q.L.z - dep.z0) : 0);
    return all.sort((a, b) => d(a) - d(b))[0]?.id ?? null;
  };
  const sumAboard = (r: Run) => [...r.aboard.values()].reduce((a, b) => a + b, 0);
  const runView = (r: Run): RunView => {
    const now = Date.now();
    const l = r.load;
    const f = r.fareKey ? room.npcMind?.fareOf(r.fareKey) : null;
    const rank = rankOf(xpOf(r.uid));
    const p0 = playerOf(r.uid);
    return {
      id: l.id,
      kind: l.kind,
      line: loadLine(l),
      cargo: l.cargo,
      n: l.n,
      left: r.left,
      hand: r.hand,
      trolley: r.trolley,
      aboard: [...r.aboard]
        .filter(([, n]) => n > 0)
        .map(([car, n]) => {
          // (plan 168 phase 5: and its back's state, where it has one to forget)
          const c = carOf(car);
          const bits = c ? backBits(c) : 0;
          const back =
            !c || !backOf(c.kind)
              ? undefined
              : bits & BACK.open
                ? ("open" as const)
                : !strapsOn(c.kind)
                  ? ("shut" as const)
                  : bits & BACK.strapped
                    ? ("strapped" as const)
                    : ("loose" as const);
          return back ? { car, n, back } : { car, n };
        }),
      given: r.given,
      lost: r.lost,
      damage: r.damage,
      dented: (settle(r), r.dent),
      ruined: r.ruin,
      ms: now - (l.taken?.at ?? now),
      hotMs: r.hotAt ? now - r.hotAt : 0,
      hook: r.hook ? hookState(r) : undefined,
      hookCar: r.hook,
      pack: r.pack || undefined,
      packOn: (l.kind === "food" && !!p0 && packOn(p0)) || undefined,
      cook: r.upAt > now && !r.hotAt ? r.upAt - now : undefined,
      ready:
        l.from.inside && l.cargo === "parcel" && r.left > 0
          ? Math.max(0, Math.min(l.n, 1 + Math.floor((now - (l.taken?.at ?? now)) / CLERK_EVERY)) - (l.n - r.left))
          : undefined,
      time: l.time,
      leg: legOf(r),
      from: l.from,
      to: l.to,
      fare: l.kind === "taxi" ? (f?.phase ?? (r.fareUid ? (r.meterAt ? "on" : "wait") : null)) : null,
      meterM: Math.round(r.meterM),
      meter: r.meterAt
        ? payAt(meterPay(r.meterM, r.hotAt ? (now - r.hotAt) / 1000 : 0), rank, room.economy.pay.transport)
        : 0,
      mood: r.mood,
      luggage: r.luggage || undefined,
      pay: payAt(l.pay, rank, room.economy.pay.transport),
      own: r.own,
      chain: chainOf(r.uid, now),
      hold: r.holdAt ? Math.max(0, busHold(r) - (now - r.holdAt)) : 0,
      doors: l.kind === "bus" ? (r.doors ?? 0) : undefined,
      kneel: r.kneel || undefined,
      bell: (l.kind === "bus" && r.bell !== undefined && !l.to[r.bell]?.done) || undefined,
      kerb: l.kind === "bus" && r.holdStop >= 0 ? r.kerb : undefined,
      rough: r.brakes + r.hits,
      docks: r.docks,
      dockHand: r.job
        ? {
            dir: r.job.dir,
            left: Math.ceil(
              (r.job.dir === "in" ? r.left : (r.aboard.get(r.job.car) ?? 0)) / (palletOf(l.cargo, l.n) || 1),
            ),
            next: Math.max(0, r.job.at - now),
            ...(r.fork ? { fork: r.fork.n } : {}),
            ...(forkOf(r.uid) ? { self: true } : {}),
            ...(handIn() ? {} : { night: true }),
          }
        : undefined,
    };
  };
  const viewFor = (p: Player): TransportView => ({
    board: onDuty(p) ? boardFor(p) : [],
    run: runs.get(p.uid) ? runView(runs.get(p.uid) as Run) : null,
    kinds: kindsAt(xpOf(p.uid)),
    rank: rankOf(xpOf(p.uid)),
    duty: onDuty(p),
  });
  const sendTo = (p: Player) => {
    const c = clientOf(p);
    if (c) room.send(c, "transport", viewFor(p));
  };
  const sendAll = () => {
    for (const p of players()) if (onDuty(p) || runs.has(p.uid) || watching.has(p.sid)) sendTo(p);
  };
  /** who opened the board (off duty too: the Jobs app's Transport page) */
  const watching = new Set<string>();

  // ── hands ──
  const setHands = (p: Player, cargo: CargoKind | null, n: number, trolley = false) => {
    if (!cargo || n <= 0) {
      if (isLoadHeld(p.held)) {
        p.held = "";
        p.heldAt = 0;
      }
      return;
    }
    p.held = trolley ? "trolley" : heldOfCargo(cargo);
    // (plan 151: a trolley's stack — its cargo and how many — rides in heldAt, so everyone draws it with its load;
    // plan 168 phase 4: parcels stacked in the arms, their count there — shared armsStack)
    p.heldAt = trolley ? trolleyCode(cargo, n) : cargo === "parcel" && n > 1 ? Math.min(ARMS_STACK, n) : Date.now();
  };
  /** (plan 168 phase 9, F12a) the thermal backpack on their back: a food run's, on foot, on a bicycle or a scooter */
  const packOn = (p: Player) => {
    if (runs.get(p.uid)?.load.kind !== "food") return false;
    if (p.busy.startsWith("ride:")) return false;
    const c = drivingOf(p);
    return packWorn(p.busy.startsWith("drive:") ? (c?.kind ?? "car") : null);
  };
  const busyHands = (p: Player) => p.busy.startsWith("drive:") || p.busy.startsWith("ride:") || p.hp <= 0 || !!p.downAt;
  const mkDrop = (p: Player, cargo: CargoKind, n: number, owner: number, at?: { x: number; y: number }): Drop => {
    const d = new Drop();
    const now = Date.now();
    d.id = `l${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    d.item = loadDrop(cargo);
    d.n = Math.max(1, Math.min(255, n));
    d.x = (at?.x ?? p.x) + (Math.random() - 0.5) * 0.5;
    d.y = (at?.y ?? p.y) + (Math.random() - 0.5) * 0.5;
    d.level = at ? 0 : Math.max(0, Math.min(255, p.level | 0));
    d.at = now;
    d.owner = owner;
    room.state.drops.set(d.id, d);
    return d;
  };
  const hurt = (r: Run, amount: number) => {
    r.damage = Math.max(0, Math.min(1, r.damage + amount));
    dirty = true;
  };
  /** (plan 168 phase 6, F4a) what's still this run's (not handed over, not lost), and its boxes' states kept within it */
  const pool = (r: Run) => Math.max(0, r.load.n - r.given - r.lost);
  const settle = (r: Run) => {
    const n = pool(r);
    while (r.dent + r.ruin > n) {
      if (r.dent > 0) r.dent--;
      else r.ruin--;
    }
  };
  /** (plan 168 phase 7, F6b) `g` boxes handed to a receiver: the good ones taken (given), the ruined refused — unpaid,
   *  out of the run (lost) —; how it went, for their line and the stamp. */
  const receive = (r: Run, g: number): { ok: number; refused: number; state: Handed } => {
    settle(r);
    const h = handOver(g, pool(r), r.dent, r.ruin);
    r.given += h.ok;
    r.lost += h.refused;
    r.refused += h.refused;
    r.ruin -= h.refused;
    r.dent -= h.dented;
    settle(r);
    return { ok: h.ok, refused: h.refused, state: h.ok <= 0 ? "refused" : h.dented > 0 ? "dented" : "whole" };
  };
  /** A knock `j` (0–1) to `n` of a run's boxes, by its cargo's rule: a whole one dented or ruined, a dented one
   *  ruined — a state only worsens. Returns how many were ruined by it. */
  const strike = (r: Run, j: number, n = 1): number => {
    const c = r.load.cargo;
    if (!c || j <= 0) return 0;
    settle(r);
    let lost = 0;
    for (let k = 0; k < n; k++) {
      const whole = pool(r) - r.dent - r.ruin;
      const to = boxAfter(c, whole > 0 ? BOX.whole : BOX.dented, j);
      if (whole > 0) {
        if (to === BOX.dented) r.dent++;
        else if (to === BOX.ruined) {
          r.ruin++;
          lost++;
        }
      } else if (r.dent > 0 && to === BOX.ruined) {
        r.dent--;
        r.ruin++;
        lost++;
      }
    }
    dirty = true;
    return lost;
  };

  // ── done, failed ──
  /** (plan 151) what a food order is, eaten: the bakery's bread, the pizza boxes' slices, else a hot meal */
  const mealOf = (l: Load): { item: "bread" | "pizza" | typeof MEAL; n: number } =>
    l.cargo === "pizza"
      ? { item: "pizza", n: 2 }
      : l.from.building === "bakery"
        ? { item: "bread", n: 2 }
        : { item: MEAL, n: 1 };
  const finish = (r: Run, failed = false, why?: FailWhy) => {
    const l = r.load;
    runs.delete(r.uid);
    board.delete(l.id);
    // (plan 168 phase 10) a drop-and-hook run ended with its trailer still out: the yard fetches it (now, parked;
    // driven off with: when it's next let alone)
    if (r.hook) empties.set(r.hook, { uid: 0, pay: 0, xp: 0, until: 0 });
    const fail = failed || r.given <= 0;
    for (const id of r.dropped) {
      // (plan 168 F11a: a failed run's spill stays on the road — anyone's — till picked up or its ten minutes)
      if (fail && l.cargo && room.state.drops.has(id)) looseDrops.set(id, { cargo: l.cargo, at: Date.now() });
      else room.state.drops.delete(id);
      dropRun.delete(id);
    }
    if (r.fareKey) room.npcMind?.fareOff(r.fareKey);
    if (l.kind === "bus") {
      room.busGive?.(r.uid);
      busDoors(r, false);
    }
    const p = playerOf(r.uid);
    if (p && r.hand) setHands(p, null, 0);
    dirty = true;
    const now = Date.now();
    const ms = l.kind === "food" && r.hotAt ? now - r.hotAt : now - (l.taken?.at ?? now);
    const last = l.to[l.to.length - 1];
    const done: LoadDone = {
      id: l.id,
      kind: l.kind,
      dist: l.dist,
      pay: 0,
      tip: 0,
      late: 0,
      damage: 0,
      given: r.given,
      refused: r.refused || undefined,
      n: l.n,
      from: l.from,
      to: last,
    };
    // (plan 151 F5a: a bus shift's stops paid as they were served — the card sums them)
    if (l.kind === "bus" && r.given > 0 && !failed) {
      if (p) {
        const c = clientOf(p);
        if (c) room.send(c, "transport:done", { ...done, pay: r.paid, late: r.late });
        sendTo(p);
      }
      return;
    }
    if (failed || r.given <= 0) {
      done.failed = true;
      // (plan 168 phase 14, F11a) why: said by the caller, else read off the run — all of it gone, all of it ruined, or
      // out of time; the run of good ones ends; the dispatcher's word, and that kind held back a while
      const cause: FailWhy =
        why ??
        (r.refused > 0 && r.refused >= r.lost
          ? "ruined"
          : r.lost >= l.n
            ? "lost"
            : r.damage >= 0.99
              ? "ruined"
              : "late");
      done.why = cause;
      chains.delete(r.uid);
      const lines = cause === "quit" || cause === "fare" ? null : FAIL_LINES[cause];
      if (lines) {
        const m = heldBack.get(r.uid) ?? new Map<LoadKind, number>();
        heldBack.set(r.uid, m);
        m.set(l.kind, now + HOLD_MS);
        done.held = HOLD_MS;
      }
      // (the Economy's costs.loads, off by default: what wasn't delivered is paid for)
      if (lines && room.economy.costs.loads.on && l.pay > 0)
        void room.money?.charge(r.uid, Math.round(l.pay), "load").then((took) => {
          const q = playerOf(r.uid);
          if (q && took > 0) say(q, `The load's on you: §${took}.`, `A carga ficou por sua conta: §${took}.`, "warn");
        });
      if (p) {
        const c = clientOf(p);
        if (c) room.send(c, "transport:done", done);
        const [en, pt] = kindNames(l.kind);
        if (lines) {
          const [len, lpt] = pick1(lines);
          say(p, `Dispatch: “${len}”`, `Despacho: “${lpt}”`, "warn");
        } else say(p, `${en}: not delivered — the load's gone back.`, `${pt}: não entregue — a carga voltou.`, "warn");
        sendTo(p);
      }
      courierFor(l);
      return;
    }
    const share = r.given / l.n;
    // (F2a) the chain: a run done within its time of the last — this one's bonus, and the next's from here
    const chain = chainOf(r.uid, now);
    chains.set(r.uid, { k: chain, at: now });
    const sum = payFor(l, {
      ms,
      damage: r.damage,
      own: r.own,
      meterM: l.kind === "taxi" && r.meterAt ? r.meterM : undefined,
      meterS: l.kind === "taxi" && r.meterAt && r.hotAt ? (now - r.hotAt) / 1000 : undefined,
      mood: r.mood,
      route: l.dist,
      brakes: r.brakes,
      hits: r.hits,
      mat: r.given > 0 ? r.mat / r.given : 0,
      chain,
      dock: r.docks.length ? r.docks.reduce((a, g) => a + g, 0) / r.docks.length : undefined,
    });
    const base = Math.round(sum.pay * share);
    // (plan 168 phase 15: a good run — whole, on time, nothing refused — has the dispatcher's word, most times)
    if (
      p &&
      share >= 1 &&
      r.damage < 0.05 &&
      r.refused === 0 &&
      r.brakes + r.hits === 0 &&
      ms <= l.time &&
      Math.random() < 0.6
    )
      dispatch(p, "good");
    // the orderer's side: an NPC fed, a player told
    if (l.kind === "food") {
      for (const to of l.to) if (to.npc) room.npcMind?.nudge(to.npc, { hunger: 100 });
    }
    if ("uid" in l.who) {
      const q = playerOf(l.who.uid);
      if (q && l.kind === "food") fed(q, mealOf(l));
      if (q && q.uid !== r.uid) {
        const [en, pt] = kindNames(l.kind);
        if (l.kind === "food")
          say(q, "Food: delivered — it's in your pack.", "Comida: entregue — está na sua mochila.");
        else say(q, `${en}: delivered.`, `${pt}: entregue.`);
      }
    }
    if (!p) return;
    const detail = loadLine(l);
    void room.jobs?.done(p, "transport", base, Math.round(l.xp * share), detail).then((paid) => {
      // (plan 151 phase 0: every line at the rank's scale — what was really paid over what was asked)
      const k = base > 0 ? paid / base : 0;
      const at = (v: number) => Math.round(v * share * k);
      const c = clientOf(p);
      if (c)
        room.send(c, "transport:done", {
          ...done,
          pay: paid,
          tip: at(sum.tip),
          late: at(sum.late),
          damage: at(sum.damage),
          own: at(sum.own),
          chain: at(sum.chain),
          meter: at(sum.meter),
          rough: at(sum.rough),
          mat: at(sum.mat),
          dock: at(sum.dock),
          refused: r.refused || undefined,
          dockG: r.docks.length ? r.docks.reduce((a, g) => a + g, 0) / r.docks.length : undefined,
          chainK: chain,
        });
      sendTo(p);
    });
  };
  /** (F5a) a player's order nobody took: an NPC courier does it, after its time. */
  const couriers: { at: number; load: Load }[] = [];
  const courierFor = (l: Load) => {
    if (!("uid" in l.who)) return;
    couriers.push({
      at: Date.now() + Math.min(l.time, 90_000, Number(process.env.YUTOPIA_COURIER_MS) || 90_000),
      load: { ...l, taken: undefined },
    });
  };
  const courierDone = (l: Load) => {
    if (!("uid" in l.who)) return;
    const q = playerOf(l.who.uid);
    if (!q) return;
    if (l.kind === "taxi") {
      // (the town's cab took them: there, if they're still where they waited)
      const c = clientOf(q);
      const to = l.to[0];
      if (c && to && near(q, l.from, 25) && !busyHands(q)) {
        room.moveTo(c, q, { x: to.x, y: to.z, level: 0 });
        say(q, `The town's cab took you to ${stopName(to)}.`, `O táxi da cidade levou você até ${stopName(to, true)}.`);
      } else
        say(
          q,
          "Your cab came and went — you weren't there.",
          "Seu táxi veio e foi embora — você não estava lá.",
          "warn",
        );
      return;
    }
    if (l.kind === "food") {
      fed(q, mealOf(l));
      say(
        q,
        "A courier brought your food — it's in your pack.",
        "Um entregador trouxe sua comida — está na sua mochila.",
      );
    } else {
      const to = l.to[0];
      say(
        q,
        `A courier took your parcel to ${to ? stopName(to) : "its door"}.`,
        `Um entregador levou sua encomenda até ${to ? stopName(to, true) : "a porta"}.`,
      );
    }
  };

  // ── messages ──
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot ? p : null;
  };
  room.on("transport:board", (client) => {
    const p = ready(client);
    if (!p) return;
    watching.add(client.sessionId);
    sendTo(p);
  });
  room.on("transport:take", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const l = board.get(String(m?.id ?? ""));
    if (!onDuty(p))
      return say(
        p,
        "Go on duty at the depot's window first.",
        "Entre de serviço na janela do depósito primeiro.",
        "warn",
      );
    if (runs.has(p.uid))
      return say(
        p,
        "Finish (or give back) the load you have first.",
        "Termine (ou devolva) a carga que já tem primeiro.",
        "warn",
      );
    if (!l || l.taken) return say(p, "That one's been taken.", "Essa já foi pega.", "warn");
    if (!kindsAt(xpOf(p.uid)).includes(l.kind))
      return say(
        p,
        `${KIND_NAME[l.kind][0]} opens at rank ${KIND_RANK[l.kind]}: ${JOBS.transport.ranks[KIND_RANK[l.kind] - 1][0]}.`,
        `${KIND_NAME[l.kind][1]} abre no nível ${KIND_RANK[l.kind]}: ${JOBS.transport.ranks[KIND_RANK[l.kind] - 1][1] ?? JOBS.transport.ranks[KIND_RANK[l.kind] - 1][0]}.`,
        "warn",
      );
    if (l.express && rankOf(xpOf(p.uid)) < EXPRESS.rank)
      return say(
        p,
        `Express loads open at rank ${EXPRESS.rank}: ${JOBS.transport.ranks[EXPRESS.rank - 1][0]}.`,
        `Cargas expressas abrem no nível ${EXPRESS.rank}: ${JOBS.transport.ranks[EXPRESS.rank - 1][1]}.`,
        "warn",
      );
    // (plan 168 F11a: a kind failed a moment ago is held back from them)
    const hold = heldLeft(p.uid, l.kind, Date.now());
    if (hold > 0 && !("uid" in l.who)) {
      const m = Math.ceil(hold / 60_000);
      return say(
        p,
        `Dispatch is holding ${KIND_NAME[l.kind][0].toLowerCase()} back from you: ${m} min.`,
        `O despacho está segurando ${KIND_NAME[l.kind][1].toLowerCase()} de você: ${m} min.`,
        "warn",
      );
    }
    // (plan 168 phase 0: a lorry's load is the Hauler's — rank 3)
    if (l.needs === "lorry" && rankOf(xpOf(p.uid)) < LORRY_RANK)
      return say(
        p,
        `Lorry loads open at rank ${LORRY_RANK}: ${JOBS.transport.ranks[LORRY_RANK - 1][0]}.`,
        `Cargas de carreta abrem no nível ${LORRY_RANK}: ${JOBS.transport.ranks[LORRY_RANK - 1][1]}.`,
        "warn",
      );
    if (l.cargo === "glass" && rankOf(xpOf(p.uid)) < GLASS_RANK)
      return say(
        p,
        `Glass opens at rank ${GLASS_RANK}: ${JOBS.transport.ranks[GLASS_RANK - 1][0]}.`,
        `Vidro abre no nível ${GLASS_RANK}: ${JOBS.transport.ranks[GLASS_RANK - 1][1]}.`,
        "warn",
      );
    if ("uid" in l.who && l.who.uid === p.uid)
      return say(p, "That's your own order.", "Esse é o seu próprio pedido.", "warn");
    // (plan 168 phase 8, F7a) picked up inside: at the pass before the cook at work there, at the clerk's counter —
    // nobody at work: at the door, as it was. The cook starts on it now: up in a while
    const pass =
      (l.kind === "food" || l.kind === "parcels") && l.from.building ? room.npcMind?.passOf?.(l.from.building) : null;
    if (pass) l.from = { ...l.from, x: pass.x, z: pass.z, inside: true };
    const r: Run = {
      load: l,
      uid: p.uid,
      upAt:
        pass && l.kind === "food"
          ? Date.now() + (COOK_TEST || COOK_MS[0] + Math.random() * (COOK_MS[1] - COOK_MS[0]))
          : 0,
      left: l.kind === "taxi" || l.kind === "bus" ? 0 : l.n,
      hand: 0,
      trolley: false,
      aboard: new Map(),
      dropped: new Set(),
      given: 0,
      lost: 0,
      damage: 0,
      dent: 0,
      ruin: 0,
      refused: 0,
      pack: 0,
      hotAt: 0,
      own: false,
      fareKey: "",
      fareUid: 0,
      meterM: 0,
      meterAt: null,
      brakes: 0,
      hits: 0,
      lastV: 0,
      lastAt: 0,
      dents: -1,
      roughAt: 0,
      holdAt: 0,
      holdStop: -1,
      paid: 0,
      late: 0,
      mat: 0,
      docks: [],
      pulls: 0,
      pullDir: 0,
      job: null,
      fork: null,
    };
    if (l.kind === "taxi") {
      if ("npc" in l.who) {
        if (!room.npcMind?.fare(l.who.npc, { x: l.from.x, y: l.from.z })) {
          board.delete(l.id);
          dirty = true;
          return say(p, `${l.who.name} found another way.`, `${l.who.name} arrumou outro jeito.`, "warn");
        }
        r.fareKey = l.who.npc;
        // (plan 168 phase 11, F10a) a mood each, a case for the boot some
        r.mood = moodTest() ?? pick1([...FARE_MOODS]);
        r.luggage = Math.random() < MOODS[r.mood].luggage;
      } else if ("uid" in l.who) r.fareUid = l.who.uid;
    }
    if (l.kind === "bus") l.to.forEach((q, k) => (q.due = Math.round(busDue(l, k))));
    if (l.kind === "bus" && !room.busTake?.(p))
      // (plan 151: busTake says no only with no line running, or a shift of mine already on one)
      return say(p, "No bus line is running just now.", "Nenhuma linha de ônibus está rodando agora.", "warn");
    l.taken = { uid: p.uid, at: Date.now() };
    runs.set(p.uid, r);
    dirty = true;
    const [len, lpt] = loadLines(l);
    say(p, `Taken: ${len}.`, `Pegou: ${lpt}.`);
    jobText(p.uid, "dispatch", `Yours: ${len}.`, `Sua: ${lpt}.`);
    // (plan 168 phase 15) the dispatcher: the shift's first load; the backpack with the first food, the fleet's keys
    // with the first cargo
    if (!dispatchOnce(p, "first")) {
      if (l.kind === "food") dispatchOnce(p, "pack");
      else if (l.kind === "cargo") dispatchOnce(p, "keys");
    }
    // (plan 168 phase 10, F5a) drop-and-hook: a town lorry's trailer stands loaded in the sender's bay — its tractor
    // waits bare where it's parked; none free: a dock load as any other
    if (l.hook) {
      const id = l.from.bay ? hookLorry() : null;
      if (id && l.from.bay) {
        room.carRig?.set(id, 1, hookDrop(l.from.bay));
        r.hook = id;
        r.aboard.set(id, l.n);
        r.left = 0;
        lid(id);
        say(
          p,
          `Its trailer's standing loaded at ${stopName(l.from)}: take the tractor, back under it.`,
          `A carreta está carregada em ${stopName(l.from, true)}: pegue o cavalo e engate de ré.`,
        );
      } else l.hook = undefined;
    }
    if ("uid" in l.who) {
      const q = playerOf(l.who.uid);
      if (q)
        say(
          q,
          `${p.name} took your ${KIND_NAME[l.kind][0].toLowerCase()} order.`,
          `${p.name} pegou seu pedido (${KIND_NAME[l.kind][1].toLowerCase()}).`,
        );
    }
    // (plan 151 F5a) the bus's NPC driver brings it to the next stop and steps out there
    if (l.kind === "bus")
      say(
        p,
        "The driver hands the bus over at the next stop — meet it there.",
        "O motorista entrega o ônibus na próxima parada — encontre-o lá.",
      );
    sendTo(p);
  });
  room.on("transport:quit", (client) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r) return;
    const l = r.load;
    if (l.kind === "bus") room.busGive?.(p.uid);
    // (given back: onto the board again if it's whole and a player's)
    if (r.given === 0 && "uid" in l.who) {
      runs.delete(p.uid);
      for (const id of r.dropped) {
        room.state.drops.delete(id);
        dropRun.delete(id);
      }
      r.dropped.clear();
      r.aboard.clear();
      if (r.fareKey) room.npcMind?.fareOff(r.fareKey);
      setHands(p, null, 0);
      l.taken = undefined;
      for (const s of l.to) s.done = false;
      dirty = true;
      sendTo(p);
      return;
    }
    finish(r, r.given === 0, "quit");
  });
  room.on("transport:pick", (client, m) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || !r.load.cargo || busyHands(p)) return;
    const c = r.load.cargo;
    const inside = !!r.load.from.inside;
    /** (plan 168 phase 8) the round's parcels the clerk has on the counter by now */
    const onDesk = (q: Run) =>
      Math.min(q.load.n, 1 + Math.floor((Date.now() - (q.load.taken?.at ?? Date.now())) / CLERK_EVERY));
    // (plan 168 phase 4, F8a) parcels stack to three in the arms: one more on top
    if (c === "parcel" && r.hand > 0 && r.hand < ARMS_STACK && !r.trolley && !m?.trolley && r.left > 0) {
      if (!near(p, r.load.from, inside ? PASS_REACH : DROP_REACH + 1.5)) return;
      if (inside && onDesk(r) - (r.load.n - r.left) <= 0)
        return say(p, "The clerk's fetching the next one.", "O atendente está buscando a próxima.");
      r.left -= 1;
      r.hand += 1;
      setHands(p, c, r.hand);
      dirty = true;
      return sendTo(p);
    }
    if (r.left <= 0 || r.hand > 0) return;
    if (!near(p, r.load.from, inside ? PASS_REACH : DROP_REACH + 1.5))
      return inside
        ? say(
            p,
            r.load.kind === "food" ? "Inside: at the pass." : "Inside: at the counter.",
            r.load.kind === "food" ? "Lá dentro: no balcão da cozinha." : "Lá dentro: no balcão.",
            "warn",
          )
        : say(p, `Pick it up at ${stopName(r.load.from)}.`, `Pegue em ${stopName(r.load.from, true)}.`, "warn");
    // (plan 168 phase 8) early: the cook's still on it
    const cooking = r.upAt - Date.now();
    if (cooking > 0) {
      const s = Math.ceil(cooking / 1000);
      // (plan 168 phase 15: the cook's own word about it)
      const cook = r.load.from.building ? room.npcMind?.passOf?.(r.load.from.building) : null;
      if (cook) {
        const [en, pt] = pick1([...COOK_WAIT]);
        npcSay(cook.key, en, pt);
      }
      return say(p, `Still cooking: ${s} s.`, `Ainda no fogo: ${s} s.`);
    }
    const onCounter = inside && c === "parcel" ? onDesk(r) - (r.load.n - r.left) : r.left;
    if (onCounter <= 0) return say(p, "The clerk's fetching the next one.", "O atendente está buscando a próxima.");
    // (plan 168 phase 9, F12a) food with the backpack on: every order of the run into it, the hands free
    const packed = r.load.kind === "food" && packOn(p);
    const many = packed
      ? Math.min(r.left, PACK.holds - r.pack)
      : !!m?.trolley && trolleyTakes(c) > 1
        ? Math.min(r.left, onCounter, trolleyTakes(c))
        : 1;
    if (many <= 0) return;
    // (plan 168 phase 15: the clerk's word with the round's first)
    if (inside && c === "parcel" && r.left === r.load.n && r.load.from.building) {
      const clerk = room.npcMind?.passOf?.(r.load.from.building);
      if (clerk) {
        const [en, pt] = pick1([...CLERK_SAYS]);
        npcSay(clerk.key, en, pt);
      }
    }
    r.left -= many;
    if (packed) {
      r.pack += many;
      r.packAt = Date.now();
    } else {
      r.hand = many;
      r.trolley = many > 1 || !!m?.trolley;
    }
    if (!r.hotAt) {
      r.hotAt = Date.now();
      // (plan 151 phase 4: food — the cook at work there hands the order over the counter)
      if (r.load.kind === "food" && r.load.from.building) {
        const cook = room.npcMind?.handOver?.(r.load.from.building, p.sid, p.x, p.y);
        if (cook) {
          giveAct(p, cook.id, "take");
          // (plan 168 phase 8: slid over the pass, and the door it's for)
          const to = r.load.to[0];
          npcSay(
            cook.key,
            to ? `Order up — ${stopName(to)}. Still hot!` : "Order up — still hot!",
            to ? `Pedido pronto — ${stopName(to, true)}. Ainda quente!` : "Pedido pronto — ainda quente!",
          );
        }
      }
    }
    if (!packed) setHands(p, c, many, r.trolley && CARGO[c].carry);
    dirty = true;
    sendTo(p);
  });
  /** (plan 151 phase 4) the hand-over's acts: arms out (give) — or taking (take) — with `withId` */
  const giveAct = (p: Player, withId: string, act: "give" | "take" = "give") => {
    p.act = act;
    p.actAt = Date.now();
    p.actWith = withId;
  };
  /** (plan 168 phase 18) one of the job's own acts (shared JOB_ACT_MS): on their body for its length, then let go */
  const jobAct = (p: Player, act: string) => {
    const at = Date.now();
    p.act = act;
    p.actAt = at;
    p.actWith = "";
    room.clock.setTimeout(() => {
      if (p.act === act && p.actAt === at) {
        p.act = "";
        p.actAt = 0;
      }
    }, JOB_ACT_MS[act] ?? 1500);
  };
  room.on("transport:load", (client, m) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    const car = carOf(String(m?.car ?? ""));
    // (plan 148) a loose load (a log) in the hands, no run's: into the back
    const h = p && !r?.hand ? loose.get(p.uid) : undefined;
    if (p && car && h) {
      if (busyHands(p)) return;
      if (!takes(car, h.cargo)) return cantCarry(p, car.kind, h.cargo);
      if (!near(p, car.back, BOOT_REACH + 0.4)) return say(p, "Stand at its back.", "Fique atrás dele.", "warn");
      if (h.n * CARGO[h.cargo].size > roomIn(car) || h.n > roomFor(car, h.cargo))
        return say(p, "No room left in it.", "Não cabe mais nada.", "warn");
      const mm = looseAboard.get(car.key) ?? new Map<CargoKind, number>();
      mm.set(h.cargo, (mm.get(h.cargo) ?? 0) + h.n);
      looseAboard.set(car.key, mm);
      loose.delete(p.uid);
      setHands(p, null, 0);
      aboardChanged(h.cargo);
      return;
    }
    if (p && car?.bare && (h || r?.load.cargo))
      return say(p, "No trailer on it: hitch one first.", "Sem carreta: engate uma antes.", "warn");
    if (!p || !r || !car || !r.load.cargo) return;
    const c = r.load.cargo;
    if (!takes(car, c)) return cantCarry(p, car.kind, c);
    const size = CARGO[c].size;
    // (F6a; plan 168 F2a) the back-in: stopped in the dock's bay — all of it at once (as much as fits)
    const dk = r.hand === 0 && r.left > 0 && car.stopped ? dockedAt(car, r.load.from, r.pulls) : null;
    if (dk?.why && driving(p, car)) return say(p, dk.why[0], dk.why[1], "warn");
    const atDock = !!dk?.ok;
    if (atDock) {
      if (!mayUse(p, car)) return say(p, "That's not your car to load.", "Esse carro não é seu para carregar.", "warn");
      const n = Math.min(r.left, Math.floor(roomIn(car) / size), roomFor(car, c));
      if (n <= 0) return say(p, "It's full.", "Está cheio.", "warn");
      // (plan 168 phase 3, F1a) on pallets: the dock hand brings them one by one while it stands in the bay
      const per = palletOf(c, r.load.n);
      if (per) {
        if (r.job) return;
        // (phase 5: the dock hand opens the back himself; none at this hour — mine to open)
        if (handIn()) setBack(car, BACK.open);
        r.job = { car: car.key, dir: "in", stop: r.load.from, at: Date.now() + HAND_MS };
        const pallets = Math.ceil(n / per);
        if (handIn()) {
          say(
            p,
            `The dock hand's loading: ${pallets} pallet${pallets > 1 ? "s" : ""}. Stay in the bay.`,
            `O ajudante está carregando: ${pallets} palete${pallets > 1 ? "s" : ""}. Fique na vaga.`,
          );
          // (plan 168 phase 15: and his own word, by his dock)
          const [den, dpt] = dockHandLine(r.load.from.building ?? r.load.from.name, "in", r.docks.length);
          say(p, `Dock hand: “${den}”`, `Ajudante: “${dpt}”`);
        } else say(p, ...NO_HAND);
        docked(p, r, dk?.grade ?? -1);
        lid(car.key);
        dirty = true;
        sendTo(p);
        return;
      }
      r.left -= n;
      r.aboard.set(car.key, (r.aboard.get(car.key) ?? 0) + n);
      if (!r.hotAt) r.hotAt = Date.now();
      if (car.own(p.uid)) r.own = true;
      dirty = true;
      const [cen, cpt] = cargoNames(c);
      say(p, `Loaded ${n} × ${cen} from the dock.`, `Carregou ${n} × ${cpt} da doca.`);
      docked(p, r, dk?.grade ?? -1);
      lid(car.key);
      sendTo(p);
      return;
    }
    if (r.hand <= 0 || busyHands(p)) return;
    if (!near(p, car.back, BOOT_REACH + 0.4)) return say(p, "Stand at its back.", "Fique atrás dele.", "warn");
    if (!backOpen(car)) return say(p, ...SHUT_FIRST, "warn");
    if (r.hand * size > roomIn(car) || r.hand > roomFor(car, c))
      return say(p, "No room left in it.", "Não cabe mais nada.", "warn");
    lid(car.key);
    r.aboard.set(car.key, (r.aboard.get(car.key) ?? 0) + r.hand);
    r.hand = 0;
    r.trolley = false;
    if (car.own(p.uid)) r.own = true;
    setHands(p, null, 0);
    dirty = true;
    sendTo(p);
  });
  room.on("transport:unload", (client, m) => {
    const p = ready(client);
    const car = carOf(String(m?.car ?? ""));
    if (!p || !car) return;
    const r = runs.get(p.uid);
    // (F6a) the back-in at the drop's dock: all of mine in it out at once
    if (r?.load.cargo && r.load.kind === "cargo" && car.stopped) {
      const to = r.load.to[0];
      const mine = r.aboard.get(car.key) ?? 0;
      const dk = to && mine > 0 && r.hand === 0 && mayUse(p, car) ? dockedAt(car, to, r.pulls) : null;
      if (dk?.why && driving(p, car)) return say(p, dk.why[0], dk.why[1], "warn");
      // (plan 168 phase 10) drop-and-hook: nothing's unloaded — the trailer's dropped here
      if (dk?.ok && r.hook === car.key)
        return say(
          p,
          "In the bay. Get out and drop it: legs down, unhitch at the fifth wheel.",
          "Na vaga. Desça e solte: pés no chão, desengate na quinta roda.",
        );
      if (dk?.ok && to && palletOf(r.load.cargo, r.load.n)) {
        if (r.job) return;
        if (handIn()) setBack(car, BACK.open);
        r.job = { car: car.key, dir: "out", stop: to, at: Date.now() + HAND_MS };
        if (handIn())
          say(p, "The dock hand's unloading. Stay in the bay.", "O ajudante está descarregando. Fique na vaga.");
        else say(p, ...NO_HAND);
        docked(p, r, dk.grade);
        lid(car.key);
        dirty = true;
        sendTo(p);
        return;
      }
      if (dk?.ok) {
        docked(p, r, dk.grade);
        r.aboard.delete(car.key);
        // (plan 168 phase 7: the foreman counts them off — the ruined left out)
        const got = receive(r, mine);
        dirty = true;
        say(p, `Unloaded ${got.ok} at ${stopName(to)}.`, `Descarregou ${got.ok} em ${stopName(to, true)}.`);
        if (got.refused)
          say(
            p,
            `The foreman's refused ${got.refused}: ruined.`,
            `O encarregado recusou ${got.refused}: estragado.`,
            "warn",
          );
        lid(car.key);
        if (r.given + r.lost >= r.load.n) finish(r);
        else sendTo(p);
        return;
      }
    }
    if (busyHands(p) || !near(p, car.back, BOOT_REACH + 0.4)) return;
    if (r?.load.cargo && (r.aboard.get(car.key) ?? 0) > 0) {
      if (r.hand > 0) return;
      if (!backOpen(car)) return say(p, ...SHUT_FIRST, "warn");
      const has = r.aboard.get(car.key) ?? 0;
      const c = r.load.cargo;
      const n = m?.trolley && trolleyTakes(c) > 1 ? Math.min(has, trolleyTakes(c)) : 1;
      r.aboard.set(car.key, has - n);
      r.hand = n;
      r.trolley = n > 1 || !!m?.trolley;
      setHands(p, c, n, r.trolley && CARGO[c].carry);
      dirty = true;
      sendTo(p);
      return;
    }
    // (plan 148) a loose load aboard (a log), empty hands: one out
    if (!loose.has(p.uid) && !r?.hand && !isLoadHeld(p.held)) {
      const mm = looseAboard.get(car.key);
      const c = mm ? [...mm.entries()].find(([, n]) => n > 0)?.[0] : undefined;
      if (mm && c) {
        const left = (mm.get(c) ?? 0) - 1;
        if (left > 0) mm.set(c, left);
        else mm.delete(c);
        if (!mm.size) looseAboard.delete(car.key);
        loose.set(p.uid, { cargo: c, n: 1 });
        setHands(p, c, 1);
        aboardChanged(c);
        return;
      }
    }
    // (F8a) someone else's load from an unlocked back: stolen
    if (car.locked || loose.has(p.uid) || r?.hand) return;
    for (const o of runs.values()) {
      const has = o.aboard.get(car.key) ?? 0;
      if (o.uid === p.uid || has <= 0 || !o.load.cargo) continue;
      o.aboard.set(car.key, has - 1);
      o.lost += 1;
      steal(o, p, o.load.cargo, 1);
      return;
    }
  });
  const steal = (o: Run, p: Player, cargo: CargoKind, n: number) => {
    loose.set(p.uid, { cargo, n });
    setHands(p, cargo, n);
    hooks.onStolen?.(o.uid, p.uid, cargo, n);
    const victim = playerOf(o.uid);
    const [cen, cpt] = cargoNames(cargo);
    if (victim)
      say(victim, `Someone took ${n} × ${cen} from your load!`, `Alguém pegou ${n} × ${cpt} da sua carga!`, "warn");
    dirty = true;
    if (o.given + o.lost >= o.load.n) finish(o, o.given === 0, "stolen");
  };
  room.on("transport:drop", (client) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || (r.hand <= 0 && r.pack <= 0) || busyHands(p)) return;
    const l = r.load;
    // (plan 168 phase 9, F12a) nothing in the hands: one out of the backpack, for this door
    const fromPack = r.hand <= 0;
    const reach = l.kind === "cargo" ? DOCK_REACH : DROP_REACH + 0.6;
    // (plan 159: the nearest stop I'm at — terraced doors side by side: the one I stand at, not the first listed)
    const at = l.to
      .filter((s) => {
        if (s.done) return false;
        if (s.uid) {
          const q = playerOf(s.uid);
          return !!q && q.level === p.level && Math.hypot(q.x - p.x, q.y - p.y) <= reach;
        }
        return p.level === 0 && atStop(s, p.x, p.y, reach, l.kind !== "cargo");
      })
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.y) - Math.hypot(b.x - p.x, b.z - p.y))[0];
    if (!at) return say(p, "Not here — follow the marker.", "Aqui não — siga o marcador.", "warn");
    // (plan 151 phase 4: the hand-over — whoever it's for takes it: one at home comes to the door, a player turns to
    // you; a parcel for a door with nobody in is left on its mat, F4a)
    const nobody =
      l.kind === "parcels" &&
      (at.npc ? !room.npcMind?.homes().find((h) => h.key === at.npc)?.inHome : !!at.out) &&
      !at.uid;
    let taken = false;
    let said = "";
    if (nobody && l.cargo) {
      const d = mkDrop(p, l.cargo, 1, 0, { x: at.x, y: at.z });
      mats.set(d.id, { at: Date.now(), from: r.uid });
      r.mat += 1;
      say(p, "Nobody in — left on the mat.", "Ninguém em casa — deixada no capacho.");
    } else {
      const q = at.uid ? playerOf(at.uid) : undefined;
      const npcKey = at.npc ?? (l.kind === "food" && "npc" in l.who ? l.who.npc : undefined);
      let withId = "";
      if (q) {
        withId = q.sid;
        giveAct(q, p.sid, "take");
      } else if (npcKey) {
        withId =
          room.npcMind?.takeFrom?.(npcKey, p.sid, p.x, p.y) ??
          room.npcMind?.answerDoor?.(npcKey, { x: at.x, y: at.z }, { x: p.x, y: p.y }, p.sid, 6000) ??
          "";
        said = npcKey;
      }
      // (plan 168 phase 18: out of the backpack — swung round for it, then handed)
      if (fromPack) jobAct(p, "pack");
      else giveAct(p, withId);
      taken = !!withId;
    }
    const gave = l.kind === "parcels" || fromPack ? 1 : r.hand;
    // (plan 168 phase 7, F6b) who's there looks at it: the ruined refused (unpaid), a line by its state, by the
    // clock, by its warmth — a dock's foreman counts it off
    const nowAt = Date.now();
    const since = l.kind === "food" && r.hotAt ? r.hotAt : (l.taken?.at ?? nowAt);
    const got = nobody ? { ok: gave, refused: 0, state: "whole" as Handed } : receive(r, gave);
    if (nobody) r.given += gave;
    const when = handedWhen(nowAt - since, l.time);
    const line = nobody
      ? undefined
      : receiverLine(
          {
            state: got.state,
            when,
            warm: l.kind === "food" && r.hotAt ? warmth(nowAt - r.hotAt, l.time) : undefined,
            dock: l.kind === "cargo",
            short: l.kind === "cargo" && r.lost > 0,
          },
          Math.random(),
        );
    if (line && said) npcSay(said, ...line);
    // (plan 168 phase 18: a dented one looked over, a ruined one waved off — once they've had it in their hands)
    if (said && got.state !== "whole") {
      const key = said;
      const g = got.state === "refused" ? "refuse" : "look";
      room.clock.setTimeout(() => room.npcMind?.gesture?.(key, g, JOB_ACT_MS[g]), 900);
    }
    if (fromPack) r.pack -= gave;
    else r.hand -= gave;
    if (l.kind === "food" && at.npc) room.npcMind?.nudge(at.npc, { hunger: 100 });
    if (l.kind !== "cargo") at.done = true;
    // (plan 159 F4b: each hand-over seen — the stamp, its share of the pay, the stop ticked)
    const hc = clientOf(p);
    if (hc)
      room.send(hc, "transport:handed", {
        i: r.given,
        n: l.n,
        stop: at,
        // (its share at my rank, as the board shows it — on the mat at MAT_PAY; the done card counts time, damage
        // and the chain on the whole)
        pay: Math.round(
          (payAt(l.pay, rankOf(xpOf(p.uid)), room.economy.pay.transport) * got.ok * (nobody ? MAT_PAY : 1)) /
            Math.max(1, l.n),
        ),
        out: nobody || undefined,
        taken: taken || undefined,
        last: r.given + r.lost >= l.n || undefined,
        state: nobody ? undefined : got.state,
        when: nobody ? undefined : when,
        refused: got.refused || undefined,
        said: line,
      });
    if (got.refused && !said)
      say(
        p,
        `Refused: ${got.refused} ruined.`,
        `Recusado: ${got.refused} estragado${got.refused > 1 ? "s" : ""}.`,
        "warn",
      );
    if (fromPack) {
      // (the hands were never full)
    } else if (r.hand <= 0) {
      r.trolley = false;
      // (the hands empty as they meet — the arms out first)
      const was = p.held;
      room.clock.setTimeout(() => {
        if (p.held === was && !runs.get(p.uid)?.hand) setHands(p, null, 0);
      }, 600);
    } else if (l.cargo) setHands(p, l.cargo, r.hand, r.trolley && CARGO[l.cargo].carry);
    dirty = true;
    if (r.given + r.lost >= l.n) {
      for (const s of l.to) s.done = true;
      finish(r);
      return;
    }
    sendTo(p);
  });
  /** (plan 168 phase 4) what's in a run's hands onto the ground where they stand — `n` of it (all by default) —, theirs
   *  to pick up again; `knock`: it wasn't set down (a share of its `frail`, by how much of the load it is) */
  const toGround = (p: Player, r: Run, knock = 0, n = r.hand) => {
    const c = r.load.cargo;
    if (!c || n <= 0) return;
    const d = mkDrop(p, c, n, p.uid);
    r.dropped.add(d.id);
    dropRun.set(d.id, r.uid);
    if (knock) {
      hurt(r, r.load.kind === "food" ? knock : (CARGO[c].frail * knock * n) / r.load.n);
      strike(r, knock === KNOCK.trolley ? KNOCK_J.trolley : knock === KNOCK.tip ? KNOCK_J.tip : KNOCK_J.drop, n);
    }
    r.hand -= n;
    if (r.hand <= 0) {
      r.hand = 0;
      r.trolley = false;
    }
    setHands(p, r.hand ? c : null, r.hand, r.trolley && CARGO[c].carry);
    dirty = true;
    sendTo(p);
  };
  room.on("transport:put", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const r = runs.get(p.uid);
    if (r?.load.cargo && r.hand > 0) {
      // (plan 168 phase 4, F8a) set down (held: slow, safe) or dropped (tapped: a knock)
      const drop = !!m?.drop && !r.trolley;
      toGround(p, r, drop ? KNOCK.drop : 0);
      if (drop && CARGO[r.load.cargo].frail >= 0.15)
        say(
          p,
          "Dropped: it took a knock. Hold G to set it down.",
          "Largou: levou uma pancada. Segure G para pousar.",
          "warn",
        );
      return;
    }
    const h = loose.get(p.uid);
    if (h) {
      const d = mkDrop(p, h.cargo, h.n, 0);
      looseDrops.set(d.id, { cargo: h.cargo, at: Date.now() });
      loose.delete(p.uid);
      setHands(p, null, 0);
    }
  });
  // (plan 168 phase 16) the Fleet boss's first call on the fleet: its vehicles left about — parked, empty, nobody by
  // them — called home, fuelled
  room.on("transport:fleet", (client) => {
    const p = ready(client);
    if (!p || !onDuty(p)) return;
    if (rankOf(xpOf(p.uid)) < EXPRESS.rank)
      return say(
        p,
        `The fleet's the ${JOBS.transport.ranks[EXPRESS.rank - 1][0]}'s to call.`,
        `Chamar a frota é do ${JOBS.transport.ranks[EXPRESS.rank - 1][1]}.`,
        "warn",
      );
    let n = 0;
    for (const o of [...room.state.objects.values()]) {
      if (o.kind !== "car") continue;
      const pr = fromSchema(o).props ?? {};
      if (pr.role !== "depot" || pr.driven || !pr.parkedAt) continue;
      if (aboardOf(o.id) > 0 || looseAboard.get(o.id)?.size || empties.has(o.id)) continue;
      if ([...runs.values()].some((r) => r.hook === o.id)) continue;
      const c = carOf(o.id);
      if (!c || players().some((q) => q.level === 0 && Math.hypot(q.x - c.x, q.y - c.z) < 30)) continue;
      room.carSeat?.chop(o.id);
      n++;
    }
    say(
      p,
      n ? `${n} of the fleet called home, fuelled.` : "The fleet's all home, or in use.",
      n
        ? `${n} da frota chamado${n > 1 ? "s" : ""} de volta, abastecido${n > 1 ? "s" : ""}.`
        : "A frota está toda em casa, ou em uso.",
    );
  });
  // (plan 168 phase 12, F10a) the bus's doors — a key each — and its kneel: the driver's, stopped
  room.on("transport:bus", (client, m) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    const car = p ? drivingOf(p) : null;
    if (!p || !r || r.load.kind !== "bus" || !car || car.kind !== "bus") return;
    const now = Date.now();
    const moving = () => {
      if (now - (r.doorSaid ?? 0) > 3000) {
        r.doorSaid = now;
        say(
          p,
          "Stop first: the doors stay shut on the move.",
          "Pare antes: as portas ficam fechadas em movimento.",
          "warn",
        );
      }
    };
    if (m?.kneel !== undefined) {
      if (!car.stopped) return moving();
      r.kneel = !!m.kneel;
      dirty = true;
      return sendTo(p);
    }
    const bit = m?.door === "back" ? BUS_DOOR.back : m?.door === "front" ? BUS_DOOR.front : 0;
    if (!bit) return;
    const was = r.doors ?? 0;
    const open = m?.open === undefined ? !(was & bit) : !!m.open;
    if (open === !!(was & bit)) return;
    if (open && !car.stopped) return moving();
    r.doors = open ? was | bit : was & ~bit;
    const i =
      r.holdStop >= 0
        ? r.holdStop
        : Math.max(
            0,
            r.load.to.findIndex((q) => !q.done),
          );
    busDoors(r, r.doors !== 0, i);
    if (!r.doors) {
      // (shut before everyone's on: they wait — the hold starts again when they open)
      r.holdAt = 0;
      r.kneel = false;
    }
    dirty = true;
    sendTo(p);
  });
  // (plan 168 phase 11) the cab's radio switched on, a fare aboard: a word about it, by their mood
  room.on("transport:radio", (client) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || r.load.kind !== "taxi" || !r.mood || !r.meterAt || !r.fareKey) return;
    const now = Date.now();
    if (now - (r.radioAt ?? 0) < 15_000) return;
    r.radioAt = now;
    r.chatAt = now + MOODS[r.mood].talk * 1000;
    fareSay(r, "radio");
  });
  // (plan 168 phase 4) the trolley took a kerb wrong (its pusher's client saw it): its stack on the ground, knocked
  room.on("transport:tip", (client) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || !r.trolley || r.hand <= 0) return;
    toGround(p, r, KNOCK.trolley);
    say(p, "The trolley's tipped: its load's on the ground.", "O carrinho tombou: a carga está no chão.", "warn");
  });
  // the driver's client's Jolt boxes: n out of the back onto the road at (x, y)
  room.on("transport:spill", (client, m) => {
    const p = ready(client);
    const car = p ? drivingOf(p) : null;
    if (!p || !car || String(m?.car ?? "") !== car.key) return;
    const n0 = Math.max(0, Math.min(255, Math.floor(Number(m?.n) || 0)));
    let x = Number(m?.x);
    let y = Number(m?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - car.x, y - car.z) > 15) {
      x = car.back.x;
      y = car.back.z;
    }
    for (const r of runs.values()) {
      const has = r.aboard.get(car.key) ?? 0;
      if (has <= 0 || !r.load.cargo || n0 <= 0) continue;
      const n = Math.min(has, n0);
      r.aboard.set(car.key, has - n);
      // (plan 168 phase 5: each its own on the road, along where it fell — a big spill's last ones a pile)
      for (let i = 0; i < n; i++) {
        const rest = i === SPILL_EACH - 1 ? n - i : 1;
        const d = mkDrop(p, r.load.cargo, rest, r.uid, {
          x: x + Math.cos(i * 2.4) * 0.45 * Math.sqrt(i),
          y: y + Math.sin(i * 2.4) * 0.45 * Math.sqrt(i),
        });
        r.dropped.add(d.id);
        dropRun.set(d.id, r.uid);
        if (rest > 1) break;
      }
      hurt(r, (CARGO[r.load.cargo].frail * 0.35 * n) / r.load.n);
      strike(r, KNOCK_J.spill, n);
      const q = playerOf(r.uid);
      const [cen, cpt] = cargoNames(r.load.cargo);
      if (q) say(q, `${n} × ${cen} fell out of the back!`, `${n} × ${cpt} caíram da traseira!`, "warn");
      return;
    }
  });
  room.on("transport:knock", (client, m) => {
    const p = ready(client);
    const car = p ? drivingOf(p) : null;
    if (!p || !car || String(m?.car ?? "") !== car.key) return;
    const now = Date.now();
    if (now - (knockAt.get(p.uid) ?? 0) < KNOCK_EVERY) return;
    knockAt.set(p.uid, now);
    const j = Math.max(0, Math.min(1, Number(m?.j) || 0));
    for (const r of runs.values())
      if ((r.aboard.get(car.key) ?? 0) > 0 && r.load.cargo) {
        hurt(r, CARGO[r.load.cargo].frail * j * 0.08);
        // (plan 168 phase 6, F4a: the box that took it — by its cargo's rule; a churn tipped over is spilled)
        const tipped = !!m?.tip && !!RULES[r.load.cargo].tips;
        const was = r.ruin;
        strike(r, tipped ? 1 : j);
        const q = playerOf(r.uid);
        if (q && r.ruin > was) {
          const [cen, cpt] = cargoNames(r.load.cargo);
          if (tipped) say(q, "A churn's tipped over: spilled.", "Um latão tombou: derramou.", "warn");
          else say(q, `That one's ruined (${cen}).`, `Essa estragou (${cpt}).`, "warn");
          sendTo(q);
        }
      }
  });
  // (F5a) a player's own order — free (plan 144 F6): onto the board first; an NPC courier if nobody's on duty
  room.on("transport:order", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const kind = m?.kind;
    if (kind !== "food" && kind !== "parcels" && kind !== "taxi") return;
    if (
      [...board.values(), ...[...runs.values()].map((r) => r.load)].some((l) => "uid" in l.who && l.who.uid === p.uid)
    )
      return say(p, "You've an order out already.", "Você já tem um pedido em aberto.", "warn");
    const me: Stop = { x: p.x, z: p.y, name: p.name, uid: p.uid };
    const who = { uid: p.uid, name: p.name };
    let l: Load | null = null;
    if (kind === "food") {
      const kitchen = [...KITCHENS]
        .map((k) => bOf(k))
        .filter((b): b is Building => !!b)
        .sort(
          (a, b) =>
            Math.hypot(...(doorOf(a).map((v, i) => v - [p.x, p.y][i]) as [number, number])) -
            Math.hypot(...(doorOf(b).map((v, i) => v - [p.x, p.y][i]) as [number, number])),
        )[0];
      if (!kitchen) return;
      l = make("food", who, stopAt(kitchen), [me], "bag", 1);
    } else {
      // (one of the town's doors — the list the phone offers; no Strike Park, no bus shelter)
      const key = String(m?.to ?? "");
      const b = townDoors().find((q) => q.key === key);
      if (!b) return say(p, "Where to?", "Para onde?", "warn");
      l =
        kind === "parcels"
          ? make("parcels", who, { ...me, uid: undefined, name: `${p.name}'s parcel` }, [stopAt(b)], "parcel", 1)
          : make("taxi", who, { ...me, uid: undefined }, [stopAt(b)], null, 1);
    }
    if (p.level !== 0) return say(p, "Order from outside, on the ground.", "Peça do lado de fora, no térreo.", "warn");
    board.set(l.id, l);
    dirty = true;
    const anyone = players().some((q) => q.uid !== p.uid && onDuty(q));
    if (anyone)
      say(
        p,
        `Ordered: ${KIND_NAME[kind][0]}. A driver on duty will take it.`,
        `Pedido feito: ${KIND_NAME[kind][1]}. Um motorista de serviço vai pegar.`,
      );
    else
      say(
        p,
        `Ordered: ${KIND_NAME[kind][0]}. Nobody's on duty — a courier will see to it.`,
        `Pedido feito: ${KIND_NAME[kind][1]}. Ninguém de serviço — um entregador cuida disso.`,
      );
  });
  /** (plan 151) a vehicle's back can't take this load */
  const cantCarry = (p: Player, kind: string, c: CargoKind) => {
    const [cen, cpt] = cargoNames(c);
    const v = VEHICLE_NAME[kind] ?? [kind, kind];
    say(p, `A ${v[0]} can't carry ${cen}.`, `Um(a) ${v[1]} não leva ${cpt}.`, "warn");
  };
  /** (plan 151 phase 5) its back opened a moment, for everyone (a boot's lid, a roll-up door) as a load goes in or out */
  const lid = (key: string) => room.broadcast("transport:lid", { car: key });
  /** (plan 168 phase 5) the back's bits of a vehicle with one; a boot, a box: always as good as open and shut */
  const backBits = (car: Car) => (backOf(car.kind) ? (backs.get(car.key) ?? 0) : 0);
  const backOpen = (car: Car) => !backOf(car.kind) || !!(backBits(car) & BACK.open);
  const setBack = (car: Car, bits: number) => {
    if (!backOf(car.kind) || (backs.get(car.key) ?? 0) === bits) return;
    if (bits) backs.set(car.key, bits);
    else backs.delete(car.key);
    seenAt = 0;
    dirty = true;
  };
  const SHUT_FIRST: [string, string] = ["Open its back first.", "Abra a traseira antes."];
  room.on("transport:back", (client, m) => {
    const p = ready(client);
    const car = p ? carOf(String(m?.car ?? "")) : null;
    if (!p || !car || !backOf(car.kind) || busyHands(p) || !car.stopped) return;
    if (car.locked && !car.own(p.uid)) return say(p, "It's locked.", "Está trancado.", "warn");
    const bits = backBits(car);
    const act = String(m?.act ?? "");
    if (act === "strap") {
      if (!strapsOn(car.kind) || bits & BACK.strapped) return;
      if (Math.hypot(p.x - car.x, p.y - car.z) > STRAP_REACH) return;
      // (plan 168 phase 6: timber, logs — over the tailgate, let down: strapped as it lies)
      const long = [...runs.values()].some(
        (r) => (r.aboard.get(car.key) ?? 0) > 0 && !!r.load.cargo && !!RULES[r.load.cargo].long,
      );
      if (bits & BACK.open && !long) return say(p, "Tailgate up first.", "Feche a tampa antes.", "warn");
      setBack(car, bits | BACK.strapped);
      jobAct(p, "strap");
      say(p, "Strapped down.", "Carga amarrada.");
      sendTo(p);
      return;
    }
    if (!near(p, car.back, BOOT_REACH + 0.6)) return say(p, "Stand at its back.", "Fique atrás dele.", "warn");
    // (opened: its strap's off with it)
    if (act === "open") setBack(car, BACK.open);
    else if (act === "shut") setBack(car, bits & ~BACK.open);
    if (act === "open" || act === "shut") jobAct(p, "tailgate");
    sendTo(p);
  });

  const hooks: TransportHooks = {
    offerFood(kitchen, doors) {
      const l = makeFood(kitchen, doors);
      if (!l) return null;
      board.set(l.id, l);
      dirty = true;
      return l.id;
    },
    offerHook(from, to, cargo, n) {
      const id = hooks.offer(from, to, cargo, n);
      const l = id ? board.get(id) : undefined;
      if (!l?.from.bay || !l.to[0]?.bay) return null;
      l.hook = true;
      return id;
    },
    rehitch(from, to) {
      for (const r of runs.values()) {
        const n = r.aboard.get(from) ?? 0;
        if (n > 0) {
          r.aboard.delete(from);
          r.aboard.set(to, (r.aboard.get(to) ?? 0) + n);
        }
        if (r.hook === from) r.hook = to;
      }
      const lm = looseAboard.get(from);
      if (lm) {
        looseAboard.delete(from);
        looseAboard.set(to, lm);
      }
      const b = backs.get(from);
      if (b !== undefined) {
        backs.delete(from);
        backs.set(to, b);
      }
      dirty = true;
    },
    unhitch(id, by) {
      const r = [...runs.values()].find((q) => (q.aboard.get(id) ?? 0) > 0 && q.load.kind === "cargo");
      const car = r ? carOf(id) : null;
      if (!r || !car) return;
      const p = playerOf(r.uid) ?? by;
      const to = r.load.to[0];
      const mine = r.aboard.get(id) ?? 0;
      const dk = r.hook === id && to ? dockedAt(car, to, r.pulls) : null;
      if (!dk?.ok) {
        dirty = true;
        return say(
          p,
          dk?.why?.[0] ?? `Dropped here — its load's still yours: ${to ? stopName(to) : "its dock"} is waiting.`,
          dk?.why?.[1] ?? `Solta aqui — a carga ainda é sua: ${to ? stopName(to, true) : "a doca"} espera.`,
          "warn",
        );
      }
      // (in its receiver's bay: that's the delivery — the foreman counts it off as any other)
      docked(p, r, dk.grade);
      r.aboard.delete(id);
      const got = receive(r, mine);
      say(p, `Dropped at ${stopName(to)}: ${got.ok} in it.`, `Solta em ${stopName(to, true)}: ${got.ok} nela.`);
      if (got.refused)
        say(
          p,
          `The foreman's refused ${got.refused}: ruined.`,
          `O encarregado recusou ${got.refused}: estragado.`,
          "warn",
        );
      // (the empty one: back to the depot's yard within a while, a bonus)
      const rank = rankOf(xpOf(r.uid));
      empties.set(id, {
        uid: r.uid,
        pay: Math.round(payAt(r.load.pay, rank, room.economy.pay.transport) * HOOK.bonus),
        xp: Math.round(r.load.xp * HOOK.bonus),
        until: Date.now() + HOOK_BACK,
      });
      say(
        p,
        "The empty one's yours to take back to the depot's yard — a bonus.",
        "A vazia é sua para levar de volta ao pátio do depósito — um bônus.",
      );
      r.hook = undefined;
      dirty = true;
      if (r.given + r.lost >= r.load.n) finish(r);
      else sendTo(p);
    },
    offer(from, to, cargo, n) {
      const fb = bOf(from);
      const tb = bOf(to);
      if (!fb || !tb) return null;
      const l = make("cargo", { town: true, name: tb.name }, dockAt(fb), [dockAt(tb)], cargo, n);
      board.set(l.id, l);
      dirty = true;
      return l.id;
    },
    handAt() {
      if (!handIn()) return [];
      return [...runs.values()].flatMap((r) => (r.job?.stop.building && !forkOf(r.uid) ? [r.job.stop.building] : []));
    },
    pick(client, p, d) {
      const cargo = cargoOfDrop(d.item);
      if (!cargo || busyHands(p)) return;
      const ownerRun = dropRun.get(d.id);
      const r = ownerRun !== undefined ? runs.get(ownerRun) : undefined;
      const mine = runs.get(p.uid);
      if (r && r.uid === p.uid) {
        // (plan 168 phase 4) a parcel back on the stack in my arms; from empty hands: up to three parcels in the arms,
        // a bigger pile on its trolley (it was parked there)
        const stacking = cargo === "parcel" && r.hand > 0 && r.hand < ARMS_STACK && !r.trolley;
        if (r.hand > 0 && !stacking) return;
        const arms = cargo === "parcel" && d.n <= ARMS_STACK;
        const n = stacking ? 1 : Math.min(d.n, CARGO[cargo].carry ? (arms ? ARMS_STACK : trolleyTakes(cargo) || 1) : 1);
        r.hand += n;
        r.trolley = !stacking && !arms && n > 1;
        if (n >= d.n) {
          room.state.drops.delete(d.id);
          r.dropped.delete(d.id);
          dropRun.delete(d.id);
        } else d.n -= n;
        setHands(p, cargo, r.hand, r.trolley);
        hurt(r, 0);
        sendTo(p);
        return;
      }
      if (mine?.hand || loose.has(p.uid)) return;
      // (plan 151 F4a) a parcel on someone's mat: lifted — the courier's run was done, it's a theft all the same
      const mat = mats.get(d.id);
      if (mat) {
        mats.delete(d.id);
        room.state.drops.delete(d.id);
        loose.set(p.uid, { cargo, n: 1 });
        setHands(p, cargo, 1);
        hooks.onStolen?.(mat.from, p.uid, cargo, 1);
        return;
      }
      // (F8a) someone else's, or nobody's now: theirs to carry off
      const n = 1;
      if (d.n > n) d.n -= n;
      else {
        room.state.drops.delete(d.id);
        dropRun.delete(d.id);
        looseDrops.delete(d.id);
        r?.dropped.delete(d.id);
      }
      if (r) {
        r.lost += n;
        steal(r, p, cargo, n);
      } else {
        loose.set(p.uid, { cargo, n });
        setHands(p, cargo, n);
      }
      void client;
    },
    onStolen: null,
    has: (uid) => runs.has(uid),
    lay(cargo, n, x, y, yaw) {
      const d = new Drop();
      const now = Date.now();
      // (plan 154: a log lies the way its tree fell — its heading in its id, `~h<degrees>`, the land's atan2(z, x))
      const h =
        yaw !== undefined && Number.isFinite(yaw) ? `~h${Math.round((((yaw * 180) / Math.PI) % 360) + 360) % 360}` : "";
      d.id = `l${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}${h}`;
      d.item = loadDrop(cargo);
      d.n = Math.max(1, Math.min(255, n));
      d.x = x;
      d.y = y;
      d.level = 0;
      d.at = now;
      d.owner = 0;
      room.state.drops.set(d.id, d);
      looseDrops.set(d.id, { cargo, at: now });
    },
    hands: (p) => loose.get(p.uid) ?? null,
    takeHands(p) {
      const h = loose.get(p.uid) ?? null;
      if (h) {
        loose.delete(p.uid);
        setHands(p, null, 0);
      }
      return h;
    },
    aboard: (key, cargo) => looseAboard.get(key)?.get(cargo) ?? 0,
    takeAboard(key, cargo) {
      const mm = looseAboard.get(key);
      const n = mm?.get(cargo) ?? 0;
      if (!mm || n <= 0) return 0;
      mm.delete(cargo);
      if (!mm.size) looseAboard.delete(key);
      aboardChanged(cargo);
      return n;
    },
    held(key) {
      return aboardOf(key) + looseIn(key);
    },
    onAboard: null,
    car(key) {
      const c = carOf(key);
      return c ? { key: c.key, kind: c.kind, back: c.back, stopped: c.stopped, may: (p) => mayUse(p, c) } : null;
    },
  };
  room.transport = hooks;

  return {
    tick(_dt, now) {
      if (now - boardAt >= BOARD_EVERY) {
        boardAt = now;
        fillBoard(now);
        // (orphan hands: a load kind held that no run or thief knows — after a restart)
        for (const p of players())
          if (isLoadHeld(p.held) && !(runs.get(p.uid)?.hand ?? 0) && !loose.has(p.uid)) setHands(p, null, 0);
        // (load Drops nobody tracks — kept from before a restart — and a thief's left lying too long)
        // (plan 151 F4a: a parcel on a mat a while: taken in)
        for (const [id, m] of mats)
          if (now - m.at > MAT_MS) {
            mats.delete(id);
            room.state.drops.delete(id);
          }
        for (const d of [...room.state.drops.values()])
          if (
            isLoadDrop(d.item) &&
            !dropRun.has(d.id) &&
            !mats.has(d.id) &&
            (!looseDrops.has(d.id) ||
              now - (looseDrops.get(d.id)?.at ?? 0) > looseMs(looseDrops.get(d.id)?.cargo ?? "crate"))
          ) {
            room.state.drops.delete(d.id);
            looseDrops.delete(d.id);
          }
        // (a player's order nobody took in time: the courier)
        for (const [id, l] of board)
          if (
            "uid" in l.who &&
            !l.taken &&
            now - l.at > courierAfter() &&
            // (drivers on duty idle but not taking it: the courier all the same, in a while)
            (now - l.at > courierAfter() * 3 ||
              !players().some((q) => q.uid !== (l.who as { uid: number }).uid && onDuty(q) && !runs.has(q.uid)))
          ) {
            board.delete(id);
            courierFor(l);
            dirty = true;
          }
      }
      // (a thief, a builder with a log, down: it falls where they lie)
      for (const [uid, h] of loose) {
        const q = playerOf(uid);
        if (!q || !(q.downAt || q.hp <= 0)) continue;
        const d = mkDrop(q, h.cargo, h.n, 0);
        looseDrops.set(d.id, { cargo: h.cargo, at: now });
        loose.delete(uid);
        setHands(q, null, 0);
      }
      // (plan 151 F1a) every load aboard every vehicle, to everyone — when it changes
      if (now - seenAt >= 500) {
        seenAt = now;
        const cars = seenNow();
        const bk = Object.fromEntries(backs);
        const sig = JSON.stringify([cars, bk]);
        if (sig !== seenSig) {
          seenSig = sig;
          room.broadcast("transport:seen", { cars, backs: bk });
        }
      }
      for (let i = couriers.length - 1; i >= 0; i--)
        if (now >= couriers[i].at) {
          courierDone(couriers[i].load);
          couriers.splice(i, 1);
        }
      // (plan 168 phase 10, F5a) the empties: hitched again and stood in the depot's yard, its bonus; out of time (or
      // a run's that failed), fetched back onto its tractor once that's parked
      for (const [id, e] of empties) {
        const L = room.carRig?.of(id);
        if (!L) {
          empties.delete(id);
          continue;
        }
        const dep = bOf("depot");
        const home = !!dep && Math.hypot(L.x - (dep.x0 + dep.x1) / 2, L.z - (dep.z0 + dep.z1) / 2) < HOOK.yard;
        if (e.pay > 0 && now < e.until && L.rig === 0 && home && !L.moving) {
          empties.delete(id);
          const q = playerOf(e.uid);
          if (q) {
            say(q, "The empty trailer's back in the yard.", "A carreta vazia voltou ao pátio.");
            void room.jobs?.done(q, "transport", e.pay, e.xp, "Empty trailer back");
          }
          continue;
        }
        if (now >= e.until && !L.live) {
          if (L.rig !== 0) room.carRig?.set(id, 0, null);
          empties.delete(id);
        }
      }
      // (a shot trailer tyre: mended in the depot's yard, the lorry stopped there by someone on duty)
      for (const q of players()) {
        const c = onDuty(q) ? drivingOf(q) : null;
        if (!c || c.kind !== "lorry" || !c.stopped) continue;
        const L = room.carRig?.of(c.key);
        const dep = bOf("depot");
        if (!L?.flat || !dep || Math.hypot(c.x - (dep.x0 + dep.x1) / 2, c.z - (dep.z0 + dep.z1) / 2) > HOOK.yard)
          continue;
        room.carRig?.mend(c.key);
        say(q, "The yard's mended the trailer's tyre.", "O pátio consertou o pneu da carreta.");
      }
      // (plan 168 phase 9, F12a) the thermal backpack seen on a food run's courier — a bit of `worn`
      for (const q of players()) {
        // (plan 168 phase 15: off duty — the dispatcher's goodnight, and the next shift's first is a first again)
        if (told.has(q.uid) && !onDuty(q)) {
          told.delete(q.uid);
          dispatch(q, "off");
        }
        const on = packOn(q);
        if (on !== !!(q.worn & WORN.thermal)) q.worn = on ? q.worn | WORN.thermal : q.worn & ~WORN.thermal;
      }
      // each run: the taxi's fare, the bus, out of time
      for (const r of [...runs.values()]) {
        const l = r.load;
        const p = playerOf(r.uid);
        // (out of time: food's from its pick-up — as its pay and warmth are —, the rest from when it was taken; never
        // under GIVE_UP_MIN — getting to a far kitchen or dock takes a while)
        const since = l.kind === "food" && r.hotAt ? r.hotAt : (l.taken?.at ?? now);
        if (now - since > (GIVE_UP_TEST || Math.max(GIVE_UP_MIN, l.time * GIVE_UP_AFTER))) {
          finish(r, true, "late");
          continue;
        }
        if (!p) continue;
        // (plan 168 phase 8: the cook's clock and the clerk's counter, told as they go — a second apart)
        if (
          l.from.inside &&
          r.left > 0 &&
          now - (r.viewAt ?? 0) > 1000 &&
          (r.upAt > now || (l.cargo === "parcel" && now - (l.taken?.at ?? now) < (l.n + 1) * CLERK_EVERY))
        ) {
          r.viewAt = now;
          sendTo(p);
        }
        // (plan 168 phase 5, F3a) driving off with the back open, or an open bed's load unstrapped: said once
        {
          let loose: Car | null = null;
          let any = false;
          for (const [k, n] of r.aboard) {
            const car = n > 0 ? carOf(k) : null;
            if (!car || loadSecure(car.kind, backBits(car), l.cargo)) continue;
            any = true;
            if (driving(p, car) && !car.stopped) loose = car;
          }
          if (!any) r.backSaid = false;
          else if (loose && !r.backSaid) {
            r.backSaid = true;
            if (backBits(loose) & BACK.open)
              say(
                p,
                "The back's open: your load will be out on the road. Stop and shut it.",
                "A traseira está aberta: a carga vai cair na rua. Pare e feche.",
                "warn",
              );
            else
              say(
                p,
                "The load's not strapped down: easy on the corners.",
                "A carga não está amarrada: devagar nas curvas.",
                "warn",
              );
          }
        }
        // (plan 168 phase 6: a fire reaches the load — burnt out with it aboard, it's gone)
        for (const [k, n] of r.aboard) {
          if (n <= 0) continue;
          const v = room.state.vehicles.get(k) ?? [...room.state.vehicles.values()].find((q) => q.obj === k);
          const o = room.state.objects.get(k);
          const dmg = v ? v.dmg : o ? String(fromSchema(o).props?.dmg ?? "") : "";
          if (!dmg || parseDamage(dmg).fire < 3) continue;
          r.aboard.delete(k);
          r.lost += n;
          settle(r);
          dirty = true;
          say(p, "Your load's burnt with it.", "Sua carga queimou junto.", "warn");
        }
        if (r.given + r.lost >= l.n && l.cargo && !r.hand && !r.left) {
          finish(r, r.given === 0, "lost");
          continue;
        }
        // (plan 168 phase 6) hay on an open bed, not strapped, over 60 km/h: a bale off in the wind every few seconds
        if (l.cargo && RULES[l.cargo].wind && now - (r.windAt ?? 0) > HAY_EVERY)
          for (const [k, n] of r.aboard) {
            const car = n > 0 ? carOf(k) : null;
            const v = car?.vid ? room.state.vehicles.get(car.vid) : undefined;
            if (!car || !v || !strapsOn(car.kind) || backBits(car) & BACK.strapped) continue;
            if (Math.hypot(v.vx, v.vz) < HAY_WIND) continue;
            r.windAt = now;
            r.aboard.set(k, n - 1);
            const d = mkDrop(p, l.cargo, 1, r.uid, { x: car.back.x, y: car.back.z });
            r.dropped.add(d.id);
            dropRun.set(d.id, r.uid);
            dirty = true;
            say(p, "A bale's off in the wind: strap it down.", "Um fardo voou com o vento: amarre a carga.", "warn");
            sendTo(p);
            break;
          }
        // (plan 168 phase 4, F8a) a stack of parcels in the arms: a sprint, a jump or a bump tips the top one off
        if (l.cargo === "parcel" && r.hand > 1 && !r.trolley && !p.downAt && p.hp > 0) {
          const jolt = Math.max(p.jumpAt || 0, p.hitAt || 0, p.fellAt || 0);
          if ((p.mv & 7) === SPRINT || jolt > (r.joltAt || now - 400)) {
            toGround(p, r, KNOCK.tip, 1);
            say(p, "The top one's off the stack.", "A de cima caiu da pilha.", "warn");
          }
          r.joltAt = Math.max(jolt, now - 400);
        }
        // (plan 168 phase 9, F12a) in the backpack: cooling at half pace (its clock held back), and a fall, a hit or
        // going down shakes every order in it
        if (r.pack > 0) {
          if (r.hotAt && r.packAt) r.hotAt = Math.min(now, r.hotAt + (now - r.packAt) * (1 - PACK.cool));
          r.packAt = now;
          const jolt = Math.max(p.hitAt || 0, p.fellAt || 0, p.downAt || 0);
          if (jolt > (r.packJolt ?? now - 400)) {
            hurt(r, (PACK.fall * 0.5 * r.pack) / l.n);
            strike(r, PACK.fall, r.pack);
            say(p, "The backpack took a knock.", "A mochila levou uma pancada.", "warn");
            sendTo(p);
          }
          r.packJolt = Math.max(jolt, now - 400);
        }
        // (plan 151 phase 0: down — knocked out, shot — what's in the hands falls where they lie; food's hurt by it)
        if (r.hand > 0 && l.cargo && (p.downAt || p.hp <= 0)) {
          const d = mkDrop(p, l.cargo, r.hand, p.uid);
          r.dropped.add(d.id);
          dropRun.set(d.id, r.uid);
          hurt(r, l.kind === "food" ? 0.25 : (CARGO[l.cargo].frail * 0.3 * r.hand) / l.n);
          strike(r, KNOCK_J.fall, r.hand);
          r.hand = 0;
          r.trolley = false;
          setHands(p, null, 0);
          dirty = true;
          say(p, "You dropped the load.", "Você deixou a carga cair.", "warn");
        }
        // (in a vehicle with a load in my hands: on the seat beside me if it fits — else set down where I got in)
        if (r.hand > 0 && l.cargo && busyHands(p)) {
          const vid = /^(?:drive|ride:car):(.+)$/.exec(p.busy)?.[1];
          const car = vid ? carOf(vid) : null;
          if (
            car &&
            takes(car, l.cargo) &&
            r.hand * CARGO[l.cargo].size <= roomIn(car) &&
            r.hand <= roomFor(car, l.cargo)
          ) {
            r.aboard.set(car.key, (r.aboard.get(car.key) ?? 0) + r.hand);
            if (car.own(p.uid)) r.own = true;
          } else {
            const d = mkDrop(p, l.cargo, r.hand, p.uid);
            r.dropped.add(d.id);
            dropRun.set(d.id, r.uid);
          }
          r.hand = 0;
          r.trolley = false;
          setHands(p, null, 0);
          dirty = true;
        }
        // (plan 168 phase 3) the dock hand's job: a pallet each HAND_MS while the truck stands in the bay — or mine,
        // on the forklift (he leaves it to me while I'm on one)
        if (r.fork && (!r.job || forkOf(r.uid)?.id !== r.fork.vid)) {
          // (off the forklift, or the truck out of the bay, a pallet on the forks: back where it came from)
          const back = r.fork;
          r.fork = null;
          const fv = room.state.vehicles.get(back.vid);
          if (fv) fv.pal = 0;
          const tk = r.job ? carOf(r.job.car) : null;
          if (r.job?.dir === "out" && tk) r.aboard.set(tk.key, (r.aboard.get(tk.key) ?? 0) + back.n);
          else if (r.left + back.n + r.given + r.lost <= l.n) r.left += back.n;
          else r.given += back.n;
          dirty = true;
          sendTo(p);
        }
        if (r.job && l.cargo) {
          const j = r.job;
          const car = carOf(j.car);
          const per = palletOf(l.cargo, l.n) || 1;
          const size = CARGO[l.cargo].size;
          const cargo = l.cargo;
          const fits = (c: Car) => Math.min(r.left, Math.floor(roomIn(c) / size), roomFor(c, cargo));
          /** a pallet into the truck; true: that was the last (nothing left, or no room) */
          const palletIn = (c: Car, n: number): boolean => {
            if (n > 0) {
              r.aboard.set(c.key, (r.aboard.get(c.key) ?? 0) + n);
              if (!r.hotAt) r.hotAt = now;
              if (c.own(p.uid)) r.own = true;
            }
            if (n > 0 && fits(c) > 0) return false;
            r.job = null;
            const [cen, cpt] = cargoNames(cargo);
            const on = r.aboard.get(c.key) ?? 0;
            say(p, `Loaded: ${on} × ${cen}. Shut the back.`, `Carregado: ${on} × ${cpt}. Feche a traseira.`);
            if (handIn()) {
              const [den, dpt] = dockHandLine(j.stop.building ?? j.stop.name, "done", r.docks.length);
              say(p, `Dock hand: “${den}”`, `Ajudante: “${dpt}”`);
            }
            return true;
          };
          /** a pallet out of the truck and down at the dock; true: the run's done with it */
          const palletOut = (c: Car, n: number): boolean => {
            // (plan 168 phase 7: the foreman counts each pallet off — its ruined boxes left out)
            const got = receive(r, n);
            if (got.refused)
              say(
                p,
                `Refused off that pallet: ${got.refused} ruined.`,
                `Recusado nesse palete: ${got.refused} estragado.`,
                "warn",
              );
            if ((r.aboard.get(c.key) ?? 0) > 0) return false;
            r.job = null;
            say(p, `Unloaded at ${stopName(j.stop)}.`, `Descarregado em ${stopName(j.stop, true)}.`);
            if (r.given + r.lost < l.n) return false;
            finish(r);
            return true;
          };
          const fv = forkOf(r.uid);
          if (!car || !car.stopped || !dockedAt(car, j.stop, 0).ok) {
            r.job = null;
            dirty = true;
            say(p, "Out of the bay: the dock hand's stopped.", "Saiu da vaga: o ajudante parou.", "warn");
          } else if (fv) {
            // (F1a) on the forklift: the pallets are mine to move — from their place by the bay to the truck (forks
            // down under one, up at its bed), or the other way
            j.at = Math.max(j.at, now + HAND_MS / 2);
            const pt = forkPoint(fv.x, fv.z, fv.a);
            const h = fv.fork / 100;
            const sp = Math.abs(fv.v);
            const stack = j.stop.stack ?? j.stop;
            const atStack = Math.hypot(pt.x - stack.x, pt.z - stack.z) <= FORK.stack;
            const byTruck = offBody(pt, car.back, car) <= FORK.reach;
            // (phase 5: through its open back only — no dock hand to open it at night)
            const atTruck = byTruck && backOpen(car);
            if (byTruck && !atTruck && sp < FORK.still && now - (shutSaid.get(r.uid) ?? 0) > 8000) {
              shutSaid.set(r.uid, now);
              say(p, "Its back's shut: open it first.", "A traseira está fechada: abra antes.", "warn");
            }
            const pallets = (n: number) => `${n} pallet${n === 1 ? "" : "s"}`;
            const paletes = (n: number) => `${n} palete${n === 1 ? "" : "s"}`;
            if (r.fork && h > FORK.tipH && sp > FORK.tipV) {
              // (carried high and fast: off the forks)
              const n = r.fork.n;
              r.fork = null;
              fv.pal = 0;
              r.lost += n;
              dirty = true;
              say(
                p,
                `The pallet's off the forks: ${n} lost. Carry it low.`,
                `O palete caiu do garfo: ${n} perdidos. Leve baixo.`,
                "warn",
              );
              if (r.given + r.lost >= l.n && !r.left && ![...r.aboard.values()].some((k) => k > 0)) {
                finish(r, true, "lost");
                continue;
              }
              if (j.dir === "in" && fits(car) <= 0) palletIn(car, 0);
              sendTo(p);
            } else if (j.dir === "in" && !r.fork && atStack && h <= FORK.low && sp < FORK.still) {
              const n = Math.min(per, fits(car));
              if (n > 0) {
                r.left -= n;
                r.fork = { vid: fv.id, n };
                fv.pal = palletCode(cargo);
                dirty = true;
                say(p, "On the forks. Up, and to the truck.", "No garfo. Suba e leve ao caminhão.");
                sendTo(p);
              }
            } else if (j.dir === "in" && r.fork && atTruck && h >= FORK.up && sp < FORK.still) {
              const n = r.fork.n;
              r.fork = null;
              fv.pal = 0;
              dirty = true;
              if (!palletIn(car, n)) {
                const more = Math.ceil(fits(car) / per);
                say(p, `In. ${pallets(more)} to go.`, `Dentro. Falta${more === 1 ? "" : "m"} ${paletes(more)}.`);
              }
              sendTo(p);
            } else if (j.dir === "out" && !r.fork && atTruck && h >= FORK.up && sp < FORK.still) {
              const mine = r.aboard.get(car.key) ?? 0;
              const n = Math.min(per, mine);
              if (n > 0) {
                if (mine - n > 0) r.aboard.set(car.key, mine - n);
                else r.aboard.delete(car.key);
                r.fork = { vid: fv.id, n };
                fv.pal = palletCode(cargo);
                dirty = true;
                say(p, "On the forks. Down by the dock.", "No garfo. Desça ao lado da doca.");
                sendTo(p);
              }
            } else if (j.dir === "out" && r.fork && atStack && h <= FORK.low) {
              // (set down still moving: rough — one of its boxes hurt)
              const rough = sp >= FORK.still ? 1 : 0;
              const n = r.fork.n - rough;
              r.fork = null;
              fv.pal = 0;
              r.lost += rough;
              dirty = true;
              if (rough) say(p, "Set down rough: one hurt.", "Baixou com tudo: um estragado.", "warn");
              if (palletOut(car, n)) continue;
              sendTo(p);
            }
          } else if (!handIn()) {
            // (no hand at night: nothing moves till I'm on the forklift)
            j.at = now + HAND_MS;
          } else if (now >= j.at) {
            j.at = now + HAND_MS;
            dirty = true;
            if (j.dir === "in") {
              const n = Math.min(per, fits(car));
              r.left -= n;
              palletIn(car, n);
            } else {
              const mine = r.aboard.get(car.key) ?? 0;
              const n = Math.min(per, mine);
              if (mine - n > 0) r.aboard.set(car.key, mine - n);
              else r.aboard.delete(car.key);
              if (palletOut(car, n)) continue;
            }
            sendTo(p);
          }
        }
        // (plan 168 F2a) lining up at the dock: each time it stops backing and pulls forward again by the bay
        if (l.kind === "cargo" && p.busy.startsWith("drive:")) {
          const s = r.left > 0 ? l.from : l.to[0];
          const v = room.state.vehicles.get(p.busy.slice(6));
          if (s?.bay && v && Math.hypot(v.x - s.bay.x, v.z - s.bay.z) < 26) {
            const dir = v.v < -0.4 ? -1 : v.v > 0.6 ? 1 : 0;
            if (dir && dir !== r.pullDir) {
              if (dir === 1 && r.pullDir === -1) r.pulls++;
              r.pullDir = dir;
            }
          } else if (r.pulls || r.pullDir) {
            r.pulls = 0;
            r.pullDir = 0;
          }
        }
        if (l.kind === "taxi") taxiStep(r, p);
        if (l.kind === "bus") busStep(r, p);
      }
      if (dirty && now - sendAt >= SEND_EVERY) {
        dirty = false;
        sendAt = now;
        sendAll();
      } else if (now - sendAt >= 5000) {
        sendAt = now;
        for (const r of runs.values()) {
          const p = playerOf(r.uid);
          if (p) sendTo(p);
        }
      }
    },
    leave(client, p) {
      watching.delete(client.sessionId);
      // (their hands set down where they stood; their run kept — back in time, they carry on)
      const r = runs.get(p.uid);
      if (r?.load.cargo && r.hand > 0) {
        const d = mkDrop(p, r.load.cargo, r.hand, p.uid);
        r.dropped.add(d.id);
        dropRun.set(d.id, r.uid);
        r.hand = 0;
        r.trolley = false;
      }
      const h = loose.get(p.uid);
      if (h) {
        const d = mkDrop(p, h.cargo, h.n, 0);
        looseDrops.set(d.id, { cargo: h.cargo, at: Date.now() });
        loose.delete(p.uid);
      }
      if (isLoadHeld(p.held)) setHands(p, null, 0);
      // (gone for good — no other tab of theirs: a run that holds others up fails — the bus's line, a fare waiting at
      // the kerb — and their own orders nobody's taken come off the board)
      if (players().some((q) => q.uid === p.uid && q !== p)) return;
      if (r && (r.load.kind === "bus" || r.fareKey)) finish(r, true, "fare");
      for (const [id, l] of board)
        if ("uid" in l.who && l.who.uid === p.uid && !l.taken) {
          board.delete(id);
          dirty = true;
        }
    },
    join(client, p) {
      if (runs.has(p.uid)) dirty = true;
      room.send(client, "transport:seen", { cars: seenNow(), backs: Object.fromEntries(backs) });
    },
    dispose() {
      room.transport = null;
    },
  };

  // ── the taxi: the fare aboard, the meter, let off ──
  /** (plan 151) a hard brake or a hit with the fare aboard: counted (the smooth-ride tip's), the fare says so */
  function roughRide(r: Run, car: Car, p: Player) {
    const v = room.state.vehicles.get(car.vid);
    if (!v) return;
    const now = Date.now();
    const at = Number(v.at) || now;
    const speed = Math.abs(Number(v.v) || 0);
    let what: "brake" | "hit" | null = null;
    if (r.lastAt && at > r.lastAt) {
      const dt = (at - r.lastAt) / 1000;
      if (dt >= 0.04 && dt < 1.5 && r.lastV > 4 && (r.lastV - speed) / dt > HARD_BRAKE) what = "brake";
    }
    if (at > r.lastAt) {
      r.lastAt = at;
      r.lastV = speed;
    }
    const dm = parseDamage(v.dmg);
    const dents = dm.zones.reduce((a, z) => a + z, 0);
    if (r.dents >= 0 && dents > r.dents + 0.02) what = "hit";
    r.dents = Math.max(r.dents, dents);
    if (!what || now - r.roughAt < 1500) return;
    r.roughAt = now;
    if (what === "brake") r.brakes += 1;
    else r.hits += 1;
    dirty = true;
    const line = r.mood ? fareLine(r.mood, what, Math.random()) : pick1(FARE[what]);
    if (r.fareKey) npcSay(r.fareKey, line[0], line[1]);
    else if (r.load.kind === "bus") {
      // (plan 168 phase 12: someone standing goes over — and says so)
      const riders = room.busRiders?.() ?? [];
      if (!riders.length) return;
      const who = pick1(riders).key;
      const [en, pt] =
        what === "brake"
          ? pick1<[string, string]>([
              ["Ow! I was standing!", "Ai! Eu estava em pé!"],
              ["Hold on, will you? Some of us are on our feet!", "Calma aí! Tem gente em pé!"],
              ["My shopping!", "Minhas compras!"],
            ])
          : pick1<[string, string]>([
              ["What was that?!", "O que foi isso?!"],
              ["Driver! Look where you're going!", "Motorista! Olha por onde anda!"],
            ]);
      npcSay(who, en, pt);
      say(
        p,
        what === "brake" ? "Hard brake — a rider's gone over." : "A hit — the riders are shaken.",
        what === "brake" ? "Freada brusca — um passageiro caiu." : "Batida — os passageiros se assustaram.",
        "warn",
      );
    } else if (r.fareUid) {
      // (a player riding: the driver's told — the rider felt it)
      say(
        p,
        what === "brake" ? "Hard brake — the fare felt that." : "A hit — the fare's shaken.",
        what === "brake" ? "Freada brusca — o passageiro sentiu." : "Batida — o passageiro levou um susto.",
        "warn",
      );
    }
  }
  function taxiStep(r: Run, p: Player) {
    const l = r.load;
    const car = drivingOf(p);
    const to = l.to[0];
    if (r.fareKey) {
      const f = room.npcMind?.fareOf(r.fareKey);
      if (!f) {
        // (gone: put out, taken off the map — if they were aboard and near enough, it counts)
        finish(r, !(to && car && Math.hypot(car.x - to.x, car.z - to.z) <= STOP_REACH * 2 && r.meterM > 50));
        return;
      }
      if (f.phase === "wait" && car?.stopped && Math.hypot(car.x - f.x, car.z - f.y) <= STOP_REACH) {
        if (placesOf(car.kind) <= 0 || car.kind === "scooter") return;
        // (plan 168 phase 11) a case: into the boot first — its lid up, a moment
        if (r.luggage && !r.lugIn) {
          r.lugIn = Date.now();
          lid(car.key);
          fareSay(r, "case");
          say(p, "A case for the boot — a moment.", "Uma mala pro porta-malas — um instante.");
          dirty = true;
          return;
        }
        if (r.luggage && Date.now() - (r.lugIn ?? 0) < LUG_MS) return;
        if (room.npcMind?.board(r.fareKey, car.vid)) {
          r.meterAt = { x: car.x, z: car.z };
          r.hotAt = Date.now();
          r.dents = -1;
          r.lastAt = 0;
          // (plan 151 phase 0: your own car pays its bonus on a cab too)
          if (car.own(p.uid)) r.own = true;
          if (to) {
            const [en, pt] = FARE.in(to);
            npcSay(r.fareKey, en, pt);
          }
          // (their mood said a breath after "where to")
          r.chatAt = Date.now() + 6000;
          const key = r.fareKey;
          room.clock.setTimeout(() => {
            if (runs.get(r.uid) === r && r.fareKey === key) fareSay(r, "in");
          }, 2200);
          const m = r.mood ? MOODS[r.mood].name : null;
          say(
            p,
            `${l.who.name} got in${m ? ` — ${m[0]}` : ""}. To ${to ? stopName(to) : "town"}.`,
            `${l.who.name} entrou${m ? ` — ${m[1]}` : ""}. Para ${to ? stopName(to, true) : "a cidade"}.`,
          );
          dirty = true;
        }
        return;
      }
      if (f.phase === "on" && car && f.vid === car.vid) {
        meter(r, car);
        roughRide(r, car, p);
        fareWay(r, car);
        if (to && car.stopped && Math.hypot(car.x - to.x, car.z - to.z) <= STOP_REACH) {
          // (plan 168 phase 11: paid at the kerb, by their mood; a case out of the boot first)
          if (r.luggage && !r.lugOut) {
            r.lugOut = Date.now();
            lid(car.key);
            say(p, "Their case out of the boot — a moment.", "A mala saindo do porta-malas — um instante.");
            dirty = true;
            return;
          }
          if (r.luggage && Date.now() - (r.lugOut ?? 0) < LUG_MS) return;
          const smooth = r.brakes + r.hits === 0;
          const [en, pt] = r.mood ? fareLine(r.mood, smooth ? "good" : "bad", Math.random()) : FARE.out(smooth);
          npcSay(r.fareKey, en, pt);
          room.npcMind?.alight(r.fareKey, { x: to.x, y: to.z });
          r.fareKey = "";
          r.given = 1;
          finish(r);
          // (a second fare may hail near by: on the board, said)
          if (Math.random() < HAIL_CHANCE) {
            const again = makeTaxi({ x: to.x, z: to.z });
            if (again) {
              board.set(again.id, again);
              dirty = true;
              say(
                p,
                `${again.who.name}'s hailing a cab near by — on your board.`,
                `${again.who.name} está chamando um táxi aqui perto — no seu quadro.`,
              );
            }
          }
        }
      }
      return;
    }
    if (r.fareUid) {
      const q = playerOf(r.fareUid);
      if (!q) return finish(r, true, "fare");
      const aboard = !!car && q.busy === `ride:car:${car.vid}`;
      if (aboard && car) {
        if (!r.meterAt) {
          r.meterAt = { x: car.x, z: car.z };
          r.hotAt = Date.now();
          r.dents = -1;
          r.lastAt = 0;
          if (car.own(p.uid)) r.own = true;
          if (to)
            say(
              q,
              `Off to ${stopName(to)} — the meter's running.`,
              `Rumo a ${stopName(to, true)} — o taxímetro está rodando.`,
            );
          dirty = true;
        }
        meter(r, car);
        roughRide(r, car, p);
        if (to && car.stopped && Math.hypot(car.x - to.x, car.z - to.z) <= STOP_REACH) {
          r.given = 1;
          say(q, `Here's ${stopName(to)}.`, `Chegamos: ${stopName(to, true)}.`);
          finish(r);
        }
      }
    }
  }
  /** (plan 168 phase 11) what the fare says of their own accord */
  function fareSay(r: Run, what: FareSays) {
    if (!r.mood || !r.fareKey) return;
    const [en, pt] = fareLine(r.mood, what, Math.random());
    npcSay(r.fareKey, en, pt);
  }
  /** (plan 168 phase 11, F10a) on the way: a line now and then by their mood; going fast — cheered by one in a hurry,
   *  a fright (a hard brake's worth) for a nervous one */
  function fareWay(r: Run, car: Car) {
    if (!r.mood) return;
    const now = Date.now();
    const m = MOODS[r.mood];
    const v = room.state.vehicles.get(car.vid);
    const speed = Math.abs(Number(v?.v) || 0);
    if (speed > FARE_FAST && now - (r.fastAt ?? 0) > 20_000 && m.fast !== 0) {
      r.fastAt = now;
      r.chatAt = now + m.talk * 1000;
      fareSay(r, "fast");
      if (m.fast < 0) {
        r.brakes += 1;
        dirty = true;
      }
      return;
    }
    if (now >= (r.chatAt ?? 0)) {
      r.chatAt = now + m.talk * 1000 * (0.7 + Math.random() * 0.6);
      fareSay(r, "way");
    }
  }
  function meter(r: Run, car: Car) {
    if (!r.meterAt) return;
    const d = Math.hypot(car.x - r.meterAt.x, car.z - r.meterAt.z);
    if (d > 0.5 && d < 60) r.meterM += d;
    r.meterAt = { x: car.x, z: car.z };
  }

  // ── the bus shift (F1a rank 4): the line driven by a player, a stop at a time (features/npc-drive.ts gives way) ──
  /** (plan 151 F5a) its doors open at a stop (everyone sees them: Vehicle.stop), shut again */
  function busDoors(r: Run, open: boolean, i = 0) {
    const p = playerOf(r.uid);
    const car = p ? drivingOf(p) : null;
    const v = car?.vid ? room.state.vehicles.get(car.vid) : undefined;
    if (v && v.kind === "bus") v.stop = open ? String(i) : "";
  }
  /** (plan 151 F5a) stop `i` served (or passed empty): its share paid now, at my rank — on time or late */
  function busPay(r: Run, p: Player, i: number) {
    const l = r.load;
    const ms = Date.now() - (l.taken?.at ?? Date.now());
    const base = busStopPay(l, i, ms);
    // (plan 168 phase 12: by timekeeping and by the ride — the rough since the last stop, the kerb, running early)
    const when = busWhen(l, i, ms);
    const rough = r.brakes + r.hits - (r.roughAtStop ?? 0);
    r.roughAtStop = r.brakes + r.hits;
    const st = l.to[i];
    if (st) st.when = when;
    const k = st?.skipped ? 1 : busRide({ rough, kerb: r.kerb ?? 0, when });
    const sum = { pay: Math.round(base.pay * k), late: base.late };
    const xp = Math.round(l.xp / Math.max(1, l.to.length));
    void room.jobs?.done(p, "transport", sum.pay, xp, `${loadLine(l)} · ${l.to[i]?.name ?? ""}`).then((paid) => {
      r.paid += paid;
      r.late += sum.pay > 0 ? Math.round((sum.late * paid) / sum.pay) : 0;
    });
  }
  /** (plan 168 phase 12) how long a stop's held, doors open: longer by one door, shorter knelt */
  function busHold(r: Run) {
    const both = (r.doors ?? 0) === (BUS_DOOR.front | BUS_DOOR.back);
    return BUS_HOLD_MS * (both ? 1 : BUS.one) * (r.kneel ? BUS.kneel : 1);
  }
  function busStep(r: Run, p: Player) {
    const car = drivingOf(p);
    const l = r.load;
    if (!car || car.kind !== "bus") return;
    const i = l.to.findIndex((s) => !s.done);
    if (i < 0) {
      finish(r);
      return;
    }
    const next = l.to[i];
    roughRide(r, car, p);
    // (plan 168 phase 12) the bell: a rider aboard for the stop ahead rings it before theirs
    if (r.bell !== i && Math.hypot(car.x - next.x, car.z - next.z) <= BUS.bell) {
      const off = (room.busRiders?.() ?? []).filter((q) => q.to === i);
      if (off.length) {
        r.bell = i;
        dirty = true;
        const c = clientOf(p);
        if (c) room.send(c, "transport:bell", { stop: i });
        npcSay(pick1(off).key, "Next stop, please!", "Próxima parada, por favor!");
      }
    }
    // (an empty stop ahead — nobody to get on or off — passed by: done, paid as served, F5a)
    const need = room.busNeed?.(i) ?? 1;
    if (need === 0 && Math.hypot(car.x - next.x, car.z - next.z) <= STOP_REACH * 2.5 && !car.stopped) {
      next.done = true;
      next.skipped = true;
      r.given += 1;
      busPay(r, p, i);
      dirty = true;
      return;
    }
    // (stopped at a stop further on: the ones before it are behind me — empty ones paid, missed ones not)
    const at = l.to.findIndex((s, k) => k >= i && !s.done && Math.hypot(car.x - s.x, car.z - s.z) <= STOP_REACH);
    if (at < 0 || !car.stopped) {
      // (plan 168 phase 12) pulled away with the doors open: someone in the door — a fright, as a hard brake's —,
      // shut on the move; after the stop's served they just shut
      if (r.doors && !car.stopped) {
        if (r.holdAt) {
          r.brakes += 1;
          const riders = room.busRiders?.() ?? [];
          if (riders.length) npcSay(pick1(riders).key, "Hey — the doors!", "Ei — as portas!");
          say(p, "Pulled away with someone in the door.", "Arrancou com gente na porta.", "warn");
        }
        r.doors = 0;
        r.kneel = false;
        busDoors(r, false);
        dirty = true;
      }
      if (r.holdAt || r.holdStop >= 0) {
        r.holdAt = 0;
        r.holdStop = -1;
        if (!r.doors) busDoors(r, false);
        dirty = true;
      }
      return;
    }
    // (plan 168 phase 12: stopped at it — how near the kerb; its doors are the driver's keys)
    const nowB = Date.now();
    if (r.holdStop !== at) {
      r.holdStop = at;
      r.holdAt = 0;
      r.askAt = nowB;
      r.asked = false;
      r.kerb = kerbGrade(Math.hypot(car.x - l.to[at].x, car.z - l.to[at].z));
      dirty = true;
    }
    if (!r.doors) {
      r.holdAt = 0;
      if (!r.asked && nowB - (r.askAt ?? nowB) > BUS.ask) {
        r.asked = true;
        say(
          p,
          "Open the doors: 1 the front, 2 the back — 3 kneels.",
          "Abra as portas: 1 a da frente, 2 a de trás — 3 ajoelha.",
        );
      }
      return;
    }
    // (plan 151 F5a: held there, doors open — then served: riders off and on)
    if (!r.holdAt) {
      r.holdAt = nowB;
      busDoors(r, true, at);
      room.busServe?.(car.vid, at);
      dirty = true;
      return;
    }
    if (nowB - r.holdAt < busHold(r)) return;
    for (let k = i; k < at; k++) {
      const s = l.to[k];
      if (s.done) continue;
      s.done = true;
      if ((room.busNeed?.(k) ?? 0) === 0) {
        s.skipped = true;
        r.given += 1;
        busPay(r, p, k);
      } else r.lost += 1;
    }
    const st = l.to[at];
    st.done = true;
    r.given += 1;
    busPay(r, p, at);
    room.busServe?.(car.vid, at);
    r.holdAt = 0;
    dirty = true;
    const rest = l.to.find((s) => !s.done);
    if (!rest) {
      // (the last one's pay in before the card: a moment)
      room.clock.setTimeout(() => {
        if (runs.get(r.uid) === r) finish(r);
      }, 400);
    } else
      say(
        p,
        `${stopName(st)} served${st.when === "late" ? " late" : st.when === "early" ? " early" : ""} — doors, then on to ${stopName(rest)}.`,
        `${stopName(st, true)} atendida${st.when === "late" ? " com atraso" : st.when === "early" ? " adiantado" : ""} — portas, e agora ${stopName(rest, true)}.`,
      );
  }
});

export { isLoadKind };
