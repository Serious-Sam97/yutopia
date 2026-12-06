import { readFileSync } from "node:fs";
import { type AuthContext, type Client, Room } from "@colyseus/core";
import type { SlabUnder } from "@yutopia/shared";
import {
  ANIM,
  across,
  areaAt,
  atLevel,
  avatarFromSeed,
  bayById,
  CATALOG,
  type ClientMessages,
  calledSky,
  canBeFree,
  canPlace,
  carried,
  clampLift,
  DECOR,
  doorStartState,
  EMOTES,
  edgeKey,
  entry,
  FOG_KINDS,
  type FogKind,
  flightRise,
  floorsOf,
  fogAt,
  fogOf,
  footprint,
  freeFits,
  type Ground,
  getMap,
  groundAt,
  HEARING_HZ,
  hearingGain,
  homeOf,
  hostOf,
  hungOnEdge,
  isFreeThing,
  isHomeSpace,
  isJump,
  isKind,
  isOpening,
  isWindowKind,
  LAYOUT_VERSION,
  levelMap,
  liftFront,
  liftRect,
  lockedRooms,
  lotLayout,
  lotOf,
  lotsFix,
  lotWhy,
  type MapDef,
  mapFromLayout,
  objLevel,
  onLevel,
  openingBlocker,
  openingEdges,
  outdoorsOf,
  overFloor,
  type Point,
  parseAvatar,
  quarterOf,
  quarterYaw,
  replacedByTemplate,
  ringOf,
  SEAT_FACE,
  type ServerMessages,
  type Sky,
  SPLIT_KINDS,
  STOREY,
  type Status,
  seatByte,
  setAreasBeyond,
  setOutdoors,
  setSpaceFloors,
  skyAt,
  spaceFloor,
  spaceGroundAt,
  spaceGroundOf,
  spDay,
  spHour,
  stepGround,
  stopOver,
  TEMPLATES,
  TICK_HZ,
  thingMiddle,
  thunderOf,
  tileInMap,
  topCell,
  validLayout,
  WEATHER_CALLS,
  type WeatherCall,
  type WorldObjectDef,
  weatherFrom,
  windAt,
  worldToV3,
  worldZ,
} from "@yutopia/shared";
import {
  FOG_CALL_MS,
  GROUND_CALL_MS,
  hasPower,
  REMOVE_MINUTES,
  STORM_CALL_MS,
  WEATHER_CALL_MS,
} from "@yutopia/shared/admin";
import { layoutOf } from "@yutopia/shared/building-styles";
import { cleanText } from "@yutopia/shared/glyphs";
import {
  BUILDINGS,
  editsNow,
  groundsAreaAt,
  groundsOutdoors,
  HOME_LOTS,
  inDeepWater,
  setUnderfoot,
} from "@yutopia/shared/grounds";
import { CITY_ARRIVAL, CLINIC_KEY, DEFAULT_ECONOMY, type Economy } from "@yutopia/shared/jobs";
import { cleanPlaylists, keepPlaying } from "@yutopia/shared/media";
import { isFlowCode, isVerb, MV_WINDED } from "@yutopia/shared/move";
import { BuildingNav } from "@yutopia/shared/nav";
import type { NpcDef } from "@yutopia/shared/npc";
import { Place } from "@yutopia/shared/physics";
import { type Feet, HAND, offBand, spanOf } from "@yutopia/shared/reach";
import { kindSolids, type Solid3, WALL_H } from "@yutopia/shared/shapes";
import { isSkateCode } from "@yutopia/shared/skate";
import { boardOfOwner } from "@yutopia/shared/spot";
import {
  applyOps,
  attachAll,
  attachable,
  columnsHoldWhy,
  columnsOf,
  diffStructures,
  freeOpeningWhy,
  isFreeOpening,
  onOf,
  openingOutside,
  overAt,
  placeOnWall,
  STRUCTURE_VERSION,
  type StructOp,
  type Structure,
  SUPPORT_KINDS,
  stopOnDeckWhy,
  structureFromMap,
  viewOf,
  wallOf,
  withOn,
} from "@yutopia/shared/structure";
import { finishWorld } from "@yutopia/shared/structure/finish";
import { furnishingsFix, isFitOf, layoutAdditions, spacesFix } from "@yutopia/shared/structure/spaces";
import { ApiError, api, type PresenceEntry, type WorldInfo } from "./api.ts";
import { verifyWorldToken, type WorldClaims } from "./auth.ts";
import { castMap, loadCast, placedKeys } from "./cast.ts";
import { config } from "./config.ts";
import type { AnimalHooks } from "./features/animals.ts";
import type { DarkHooks } from "./features/dark.ts";
import { type Feature, featureNames, installFeatures } from "./features/index.ts";
import type { JobsHooks } from "./features/jobs.ts";
import type { MoneyHooks } from "./features/money.ts";
import type { PballHooks } from "./features/pballs.ts";
import type { StrikeHooks } from "./features/strike.ts";
import type { SurvivalHooks } from "./features/survival.ts";
import type { VortexHooks } from "./features/vortex.ts";
import { landEdits } from "./land.ts";
import { removeParticipant, setCanPublish } from "./livekit.ts";
import { metrics } from "./metrics.ts";
import { Player, WorldObject, WorldState } from "./schema.ts";

// The ground floor stands on the Grounds (docs/plan/27-the-grounds.md): its
// grids know the land round it (its tiles beyond the stored ones).
setOutdoors(groundsOutdoors);
setAreasBeyond(groundsAreaAt);

// after a snap, what they sent before it reached them (a round trip, over a slow line too)
const SNAP_QUIET_MS = 1000;
const WEATHER_SAVE_MS = 3 * 60_000; // the weather saved this often (and after a call, and on shutdown)

// a knock on a room's door: how near its walls (m)
const KNOCK_REACH = 3;
// back where they were with no way there now (a lift's car, the stairs' well): the nearest spot with one, this
// many tiles off at most (a car's three deep; a well five)
const BACK_NEAR = 5;
/** The small games' state on their pieces (plan 68: features/games68.ts) — only the games set it. */
// (plan 70: the chess game's time of its last move, a draw offered, who gave up, Vortex's side and level)
const GAME_KEYS = [
  "fen",
  "w",
  "wn",
  "b",
  "bn",
  "over",
  "last",
  "lastAt",
  "offer",
  "loser",
  "vx",
  "vxSide",
  "log",
  "si",
  "darts",
  "turn",
  "best",
  "won",
];

// A spot in the building: a floor (shared levels.ts) and where on it.
export interface Spot {
  x: number;
  y: number;
  level: number;
}

interface ClientData {
  claims: WorldClaims;
  lastPosAt: number;
  snapAt?: number; // when they were last put back (a snap): what they sent before it reached them is let go
  footAt: number; // when their feet were last on something (a jump starts from there)
  avatarAt?: number; // last look change (rate limit)
  avatarNext?: string; // (plan 140) a look sent too soon: put on when the 2 s are up
  hears: Set<string>; // sids this client can hear
  heardByKey: string; // last "heard by" list sent, to skip no-op updates
  kicked?: boolean; // replaced by a newer tab
  bye?: boolean; // their page said goodbye (WorldRoom.bye): leaving, not dropped
  snaps?: number; // times the server put them back (features/perf.ts reports it)
}

export type WorldClient = Client<ClientData, WorldClaims>;

const STATUSES: Status[] = ["online", "away", "dnd"];

// The one world everybody walks in: a single room for the whole process (never a
// second copy writing the same world), its voice in one LiveKit room.
// a feature's tick that throws this many times in a row (~5 s at 20 Hz) is switched off
const TICK_FAILS = 100;
// a failed layout save tried again after these (the last one repeats)
const LAYOUT_RETRY_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

// What the room keeps per person, for the memory checker (docs/plan/72-the-3d-core.md, phase 13): a
// count that only grows over hours of people coming and going is a leak.
metrics.gauge("room_places", () => WorldRoom.current?.memoryCounts().places ?? 0);
metrics.gauge("room_waiting", () => WorldRoom.current?.memoryCounts().waiting ?? 0);
metrics.gauge("room_removed", () => WorldRoom.current?.memoryCounts().removed ?? 0);
metrics.gauge("room_spawns", () => WorldRoom.current?.memoryCounts().spawns ?? 0);
metrics.gauge("room_handlers", () => WorldRoom.current?.memoryCounts().handlers ?? 0);
// (plan 97) the cars' own maps, by name (features/cars.ts carMaps): each as big as the cars, the drivers or the fires
// there are now — one only growing is a leak
for (const k of ["live", "bySid", "knockedAt", "unstuckAt", "shovedAt", "saveSoon", "chainJobs", "heat", "burning"])
  metrics.gauge(`room_cars_${k}`, () => WorldRoom.current?.carMaps?.()[k] ?? 0);

/** (plan 172) Built-in pieces added to the studio after worlds were made: laid into a saved world at boot */
const LATE_PIECES = ["lobby-cage", "tr-map-table"];

export class WorldRoom extends Room<WorldState> {
  // the most people in at once; past it a join is refused (Colyseus would
  // otherwise open a second copy of the world at maxClients)
  static CAPACITY = 500;
  maxClients = WorldRoom.CAPACITY + 50;
  // Reconnects (network blips, laptop sleep) keep your avatar for this long.
  static RECONNECT_SECONDS = 20;
  // Everyone comes back where they were when they left, however long ago
  // (docs/plan/36-the-ghost.md); off, everyone arrives at the arrival point (tests).
  static comeBack = true;
  // the live world (the API's pushes reach people through it, server.ts)
  static current: WorldRoom | null = null;
  // the API is replacing the world's data (server.ts /internal/hold): no opening it meanwhile
  static held = false;

  map!: MapDef;
  /** The home floor's place for nobody in particular (no one's locked doors open). */
  grid!: Place;
  readonly livekitRoom = "world";
  private features: Feature[] = [];
  /** Who's being carried (a lift's car on the move): their own moves aren't taken meanwhile. */
  readonly carried = new Set<string>();
  // the seats kept for a reconnection, by person: a new join of theirs ends the wait
  private waiting = new Map<number, { sid: string; token: string; end: () => void }>();
  // the rooms open in this process (offline sandboxes: several), for a page's goodbye (bye)
  static live = new Set<WorldRoom>();
  // where each person was when they left, saved in the API (last-spots) and kept
  // here till they're back: fresher than the API's for a quick return (its save may
  // still be on the way), and by the server, not the room — the last one out closes
  // the room (autoDispose), and they come back to a new one
  private static lastSpot = new Map<number, Spot & { yaw: number }>();
  private presenceTimer: ReturnType<typeof setTimeout> | null = null;
  // removed by an admin: until when, and who (the admins' panel lists them: docs/plan/48-the-admin.md)
  private removedUntil = new Map<number, number>();
  private removedName = new Map<number, string>();
  // the arrival points people picked for themselves (user id → tile centre, its floor)
  readonly mySpawns = new Map<number, { x: number; y: number; level?: number }>();
  private lastPresence = "";
  // features that watch every message before it's handled (build history)
  readonly messageTaps: ((client: WorldClient, type: string) => void)[] = [];
  // the Grounds' loot as the API kept it, for features/survival.ts to pick up; and that
  // feature's answers for the move's checks (out of breath: a jog's allowance; a roll's cost)
  savedLoot: unknown = null;
  // (plan 88 phase 4) Vortex's memory as last saved: his scars, the grudge
  savedVortex: unknown = null;
  savedKarts: unknown = null; // the Kart Park's record (features/karts.ts)
  savedStrike: unknown = null; // the Strike Park's cards, by account (features/strike.ts)
  survival: SurvivalHooks | null = null;
  // (plan 144) money and jobs (features/money.ts, features/jobs.ts); the economy an admin set (the API's, live)
  money: MoneyHooks | null = null;
  jobs: JobsHooks | null = null;
  /** (plan 150) what a feature's dispose still has on its way (money back to its owners, jobs saved): waited for */
  readonly closing: Promise<unknown>[] = [];
  /** (plan 150 phase 7) when each was last woken at the clinic (clinicSpot): its receptionist sees them out */
  readonly wokeAt = new Map<number, number>();
  economy: Economy = DEFAULT_ECONOMY;
  savedEconomy: unknown = null;
  // (plan 148) the builders' record as last saved: the trees cut, the contracts (features/builder.ts)
  savedBuilder: unknown = null;
  /** (plan 149) the detective's record as the API keeps it (features/detective.ts) */
  savedDetective: unknown = null;
  /** (plan 149) features/detective.ts: case creatures shot (features/arms.ts), the agency's rooms (mayEnter) */
  cases: import("./features/detective.ts").CaseHooks | null = null;
  builder: import("./features/builder.ts").BuilderHooks | null = null;
  // (plan 148) the lots' own (features/homes.ts): a lot claimed for someone, freed — the builders' town plots
  homes: import("./features/homes.ts").HomesHooks | null = null;
  dark: DarkHooks | null = null; // features/dark.ts: shots and flares (features/arms.ts)
  vortex: VortexHooks | null = null; // (plan 88) features/vortex.ts: the fight — shots at him (features/arms.ts)
  animals: AnimalHooks | null = null; // (plan 126) features/animals.ts: shots at them (features/arms.ts)
  // (plan 120) the world's cast by key (cast.ts): the town's features make their people from it, and take a change live
  cast: Map<string, NpcDef> = new Map();
  private castPushed = false;
  /** (plan 121) the cast NPCs God mode placed (features/npc-life.ts plays them): their own features let them go */
  placed: ReadonlySet<string> = new Set();
  /** (plan 123) a placed NPC's mind (features/npc-life.ts): read, and their needs set — a fresh choice made then */
  npcMind: {
    needs(key: string): Record<string, number> | null;
    nudge(key: string, needs: Record<string, number>): void;
    /** what they're at: their mode, their plan's kind and where, its stage */
    doing(key: string): { mode: string; kind: string; at: string; stage: string } | null;
    /** (plan 145) who has a home (a building's key), in it or not, their hunger (100 fed … 0 starving) */
    homes(): { key: string; name: string; home: string; inHome: boolean; hunger: number }[];
    /** (plan 145) a taxi fare: to the kerb at `at`, hailing (false: busy, a driver, home, gone) */
    fare(key: string, at: { x: number; y: number }): boolean;
    /** a fare into a free seat of vehicle `vid` (the back first) */
    board(key: string, vid: string): boolean;
    /** a fare out by their seat's door, on to `to` on foot */
    alight(key: string, to: { x: number; y: number } | null): void;
    fareOf(key: string): { phase: "walk" | "wait" | "on"; vid: string; x: number; y: number } | null;
    /** a fare let go: back to their life (out of the cab if aboard) */
    fareOff(key: string): void;
    /** (plan 151) one at home out on their doorstep at `at`, facing `face`, taking it from `sid` a while (their id;
     *  null: not home, busy) */
    answerDoor?(
      key: string,
      at: { x: number; y: number },
      face: { x: number; y: number },
      sid: string,
      ms: number,
    ): string | null;
    /** (plan 168 phase 18) an act of their own on their body for `ms` (a look at a box, a refusal) — nothing while
     *  they're in a car, down or gone */
    gesture?(key: string, act: string, ms: number): boolean;
    /** (plan 151) the cook at work in `building` nearest (x, y) hands it over to `sid` (null: nobody at work there) */
    handOver?(building: string, sid: string, x: number, y: number): { key: string; id: string } | null;
    /** (plan 168 phase 8) where a customer's served in a building now (its cook's pass, its clerk's counter) */
    passOf?(building: string): { x: number; z: number; key: string } | null;
    /** (plan 151) one out and about near (x, y) takes it from `sid` (their id; null: not there) */
    takeFrom?(key: string, sid: string, x: number, y: number): string | null;
    /** who's out and about (a fare's choice) */
    about(): { key: string; name: string; x: number; y: number }[];
    /** (plan 146) who could see something at (x, y) on `level` within `r`: out, awake, on their feet, not in a car */
    lookers(
      level: number,
      x: number,
      y: number,
      r: number,
    ): { key: string; id: string; name: string; x: number; y: number }[];
    /** (plan 146) a call to the police: the phone at their ear, still, for `ms` (false: they can't now) — and let go */
    phone(key: string, ms: number, force?: boolean): boolean;
    phoneOff(key: string): void;
    /** (plan 146) where they are, and whether they're down */
    where(key: string): { level: number; x: number; y: number; down: boolean } | null;
    /** (plan 146) whose car (a cast driver's key) a parked car object is; null: nobody's */
    /** the town's person whose car this is (none: a bus lent to `uid` on their shift, plan 145) */
    carOwner(objId: string, uid?: number): string | null;
    /** (plan 147) a gun on an NPC (its id): who, where, what they're at, and their till if at work at one */
    held(id: string): {
      key: string;
      name: string;
      level: number;
      x: number;
      y: number;
      mode: string;
      act: string;
      work: { building: string; job: string } | null;
      /** (plan 170 phase 2) what they are (at work or not), where they live, their look's JSON */
      job?: string;
      home?: string;
      look?: string;
    } | null;
    /** (plan 147) hands up (or `act` "fill": the bag at the till), facing (x, y), still for `ms` */
    handsUp(key: string, ms: number, x: number, y: number, act?: string): boolean;
    runFrom(key: string, x: number, y: number, far?: number, ms?: number): void;
    /** (plan 147) their own gun out at (x, y) for `ms` (act "draw") */
    draw(key: string, ms: number, x: number, y: number): boolean;
    letGo(key: string): void;
    /** (plan 153) turned to face (x, y) where they stand; down behind whatever's near a while (a robbery's end) */
    face(key: string, x: number, y: number): void;
    duck(key: string, ms: number): void;
    /** (plan 149) the town's people for the detective's cases: where each is, their home and work (buildings' keys) */
    people(): {
      key: string;
      id: string;
      name: string;
      level: number;
      x: number;
      y: number;
      home: string;
      work: string;
      taken: boolean;
    }[];
    /** (plan 149) a client walks up to a detective (on their floor) and stays `ms` there (false: busy, elsewhere) */
    come(key: string, to: { level: number; x: number; y: number }, ms: number): boolean;
    sayLine(key: string, line: string): void;
    /** (plan 149 F7a) taken: out of sight till given back — down and shaken at `at`, or at their place (null) */
    take(key: string): boolean;
    giveBack(key: string, at: { level: number; x: number; y: number } | null, stand?: boolean): void;
    /** (plan 155 F6b) a taken one held at `at` (its lair: down, to be freed), or out of sight again (null) */
    holdTaken(key: string, at: { level: number; x: number; y: number } | null): void;
  } | null = null;
  /** (plan 145) features/transport.ts: its load Drops picked up (survival's dark:pick hands them over) */
  transport: import("./features/transport.ts").TransportHooks | null = null;
  /** (plan 145) features/npc-life.ts: the bus line for a player's shift — its stops, the shift taken (its NPC driver
   *  parks it at home and stays off), given back, a stop served (its riders off and on), where the bus is */
  busStops: (() => { x: number; z: number; name: string; building?: string }[]) | null = null;
  /** (plan 151 F5a) who's at the shift's stop `i`: waiting to get on, aboard to get off there */
  busNeed: ((i: number) => number) | null = null;
  /** (plan 168 phase 12) the riders aboard the shift's bus (their NPCs' keys), the stop each gets off at */
  busRiders: (() => { key: string; to: number }[]) | null = null;
  busTake: ((p: Player) => boolean) | null = null;
  busGive: ((uid: number) => void) | null = null;
  busServe: ((vid: string, i: number) => void) | null = null;
  busWhere: (() => { x: number; z: number } | null) | null = null;
  /** (plan 143) features/cars.ts: what the cast's drivers (features/npc-drive.ts) may do with the world's cars */
  npcCars: import("./npc-cars.ts").NpcCarHub | null = null;
  /** (plan 169 phase 7) features/npc-life.ts: the cast's drivers — the law's own at a wheel drive by them too */
  npcDrivers: import("./npc-drive.ts").NpcDrivers | null = null;
  /** (plan 146) features/law.ts: crimes the server saw, the arrest, the cell */
  law: import("./features/law.ts").LawHooks | null = null;
  /** (plan 146 F8a) NPCs a shot or a taser can hit: each feature that plays some says which, and takes the hit */
  readonly npcShots: {
    hittable(id: string): boolean;
    hurt(id: string, n: number, by: Player): void;
    stun?(id: string, ms: number, fromX: number, fromY: number): void;
  }[] = [];
  /** (plan 168 phase 10) features/cars.ts: a lorry's rig (0 its trailer on, 1 let down at `drop`, 2 none) by its
   *  object's id — read, set, every lorry's id, its trailer's flats mended */
  carRig?: {
    of(id: string): {
      rig: number;
      drop: { x: number; z: number; a: number } | null;
      live: boolean;
      moving: boolean;
      x: number;
      z: number;
      a: number;
      owned: boolean;
      flat: boolean;
    } | null;
    set(id: string, rig: number, drop: { x: number; z: number; a: number } | null): void;
    lorries(): string[];
    mend(id: string): void;
  };
  /** (plan 146) features/cars.ts: a cuffed suspect put into a car's back seat, or out of whatever they sit in */
  carSeat: {
    out(sid: string): void;
    /** (plan 147) the town's parked cars an order may ask for: those with a home, no role, nobody's own, not driven */
    orderable(): { id: string; model: string; colour: number; x: number; y: number }[];
    /** (plan 147) a car chopped: everyone out, back home made new (its object's id); (plan 153) `stay`: out and parked
     *  where it is, not home yet */
    chop(objId: string, stay?: boolean): void;
    /** (plan 153) a parked car moved (the chop shop's winch), its alarm set off (a failed lockpick) */
    place(objId: string, x: number, z: number, a: number): void;
    alarm(objId: string): void;
    /** (plan 170 phase 8) its alarm cut (the snips), or dead as it starts */
    quiet(objId: string): void;
  } | null = null;
  /** (plan 147) features/crime.ts: hold-ups, robberies, cars to order, the fence */
  crime: import("./features/crime.ts").CrimeHooks | null = null;
  strike: StrikeHooks | null = null; // (plan 114) features/strike.ts: the match — its players' hits (features/arms.ts)
  /** (plan 97) features/cars.ts: the size of each of its maps, for the memory checker */
  carMaps: (() => Record<string, number>) | null = null;
  /** (plan 93 S1) features/cars.ts: the nearest car along a shot's ray on the ground floor — what it struck,
   *  whether the round goes on — and `apply` it (the car's damage, its hole) once it's taken */
  carShot: {
    along(
      level: number,
      o: { x: number; y: number; z: number },
      d: { x: number; y: number; z: number },
      range: number,
      gun: string,
      /** (plan 93 S2) the shooter's own car: never struck by their own round */
      skip?: string,
      /** (plan 95 F4a) the shooter's screen's word on this round: where on which car (checked), or 0 — none */
      claim?: import("@yutopia/shared/car").CarClaim | 0 | null,
    ):
      | (import("@yutopia/shared/car").CarShot & {
          id: string;
          /** taken: its damage; `by`, the shooter (plan 94 P1: who set it alight) */
          apply(by?: string): void;
          /** (plan 94 P4) who sat in it the round reaches on its way through (the nearest; it stops in them) */
          seated?(): { sid: string; t: number; head: boolean } | null;
        })
      | null;
    /** (plan 93 S2) the car someone's sat in: which seat, its side (−1 the driver's, +1 the other), how it
     *  points (its heading), how fast it goes (m/s) */
    seatOf(sid: string): { vid: string; seat: number; side: number; a: number; speed: number } | null;
  } | null = null;
  pballs: PballHooks | null = null; // features/pballs.ts: pool balls out of a game

  send<K extends keyof ServerMessages>(client: Client, type: K, msg: ServerMessages[K]): void {
    // (put back: counted for their performance reports — features/perf.ts — and when, for
    // what they sent before it reached them: the pos handler lets that go)
    if (type === "snap" && client.userData) {
      const ud = client.userData as ClientData;
      ud.snaps = (ud.snaps ?? 0) + 1;
      ud.snapAt = Date.now();
    }
    client.send(type, msg);
  }

  broadcastMsg<K extends keyof ServerMessages>(type: K, msg: ServerMessages[K], except?: Client): void {
    this.broadcast(type, msg, except ? { except } : undefined);
  }

  // ── a feature that throws (docs/plan/72-the-3d-core.md, phase 1) ──
  // One feature's bug must never take the world down with it: each feature's hooks and its tick
  // run on their own (the rest still run), what's thrown is logged and counted; a tick that has
  // thrown TICK_FAILS times in a row is switched off (said loudly, `features_off`) rather than
  // throwing 20 times a second for ever. Anything else Colyseus runs for the room (its own hooks,
  // the clock's timers, the simulation interval) comes to `onUncaughtException`.
  private featureOff = new Set<number>();
  private tickFails: number[] = [];
  private failLogged = new Map<string, number>();

  /** (plan 120) The cast as an admin left it (the API's POST /internal/cast): the town's people dressed, made or
   *  taken away by their features. */
  /** (plan 121) A cast NPC their own feature plays: in the cast and not placed by God mode (placed: npc-life's). */
  castFree(key: string): NpcDef | undefined {
    return this.placed.has(key) ? undefined : this.cast.get(key);
  }
  /** (plan 121) Who's placed now (npc-life, on edits laid or the cast changed): the town's features told, as by a
   *  change of the cast, when it's someone else. */
  setPlaced(keys: ReadonlySet<string>) {
    if (keys.size === this.placed.size && [...keys].every((k) => this.placed.has(k))) return;
    this.placed = keys;
    this.hook("cast", this.cast);
  }
  setCast(list: NpcDef[]) {
    this.castPushed = true;
    this.cast = castMap(list);
    this.hook("cast", this.cast);
  }

  /** Every feature's `name` hook, each on its own. */
  hook<K extends Exclude<keyof Feature, "tick">>(name: K, ...args: Parameters<NonNullable<Feature[K]>>) {
    for (let i = 0; i < this.features.length; i++) {
      const f = this.features[i];
      const fn = f[name] as ((...a: unknown[]) => void) | undefined;
      if (!fn) continue;
      try {
        fn.apply(f, args);
      } catch (e) {
        this.featureFailed(i, name, e);
      }
    }
  }

  private featureFailed(i: number, what: string, e: unknown) {
    const name = featureNames[i] ?? `feature ${i}`;
    metrics.inc("feature_errors_total");
    // (logged the first time and every 200th after, by feature and hook: a tick throwing at 20 Hz
    // would bury everything else)
    const key = `${name}.${what}`;
    const n = (this.failLogged.get(key) ?? 0) + 1;
    this.failLogged.set(key, n);
    if (n === 1 || n % 200 === 0) console.error(`[world] ${key} threw (${n}×):`, (e as Error)?.stack ?? e);
    if (what !== "tick") return;
    this.tickFails[i] = (this.tickFails[i] ?? 0) + 1;
    if (this.tickFails[i] >= TICK_FAILS && !this.featureOff.has(i)) {
      this.featureOff.add(i);
      metrics.inc("features_switched_off_total");
      console.error(`[world] ${name}'s tick threw ${TICK_FAILS} times in a row: switched off until a restart`);
    }
  }

  /** The features whose tick is switched off (the health check and /metrics say so). */
  featuresOff(): string[] {
    return [...this.featureOff].map((i) => featureNames[i] ?? `feature ${i}`);
  }

  /** What Colyseus caught for the room — its hooks, the clock's timers, the simulation interval
   *  (it wraps them all once this exists): logged and counted, the room goes on. */
  onUncaughtException(err: unknown, methodName: string) {
    metrics.inc("room_errors_total");
    const e = (err as { cause?: unknown })?.cause ?? err;
    console.error(`[world] ${methodName} threw:`, (e as Error)?.stack ?? e);
  }

  /** Each message's handlers: a type may have several (the HQ shuttle's and the long road's bus
   *  both take ride:board — Colyseus keeps only the last one given it). */
  private handlers = new Map<string, ((client: WorldClient, msg: never) => void)[]>();
  on<K extends keyof ClientMessages>(type: K, fn: (client: WorldClient, msg: ClientMessages[K]) => void): void {
    const had = this.handlers.get(type as string);
    if (had) {
      had.push(fn);
      return;
    }
    const fns: ((client: WorldClient, msg: never) => void)[] = [fn];
    this.handlers.set(type as string, fns);
    this.onMessage(type, (client: WorldClient, msg: unknown) => {
      if (!msg || typeof msg !== "object") return;
      metrics.inc("messages_total");
      const t0 = performance.now();
      const run = (f: () => void) => {
        try {
          f();
        } catch (e) {
          metrics.inc("message_errors_total");
          console.warn(`[world] ${String(type)} failed:`, (e as Error).message);
        }
      };
      run(() => {
        for (const tap of this.messageTaps) tap(client, type as string);
      });
      for (const f of fns) run(() => f(client, msg as never));
      metrics.message(type as string, performance.now() - t0);
    });
  }

  // (timed: the state's patch, encoded for every client — metrics.ts)
  override broadcastPatch(): boolean {
    const t0 = performance.now();
    const sent = super.broadcastPatch();
    metrics.time("patch", performance.now() - t0);
    return sent;
  }

  /** offline, the sandbox this copy is (server.ts); "" for the one world */
  sandbox = "";

  async onCreate(options?: { sandbox?: unknown }) {
    if (config.offline) this.sandbox = String(options?.sandbox ?? "");
    // (offline sandboxes, server.ts, may be several: the newest is "current")
    if (WorldRoom.held) throw new Error("The world is being reset — try again in a moment");
    if (WorldRoom.current && !config.offline) throw new Error("The world is already open");
    WorldRoom.current = this;
    WorldRoom.live.add(this);
    this.setState(new WorldState());
    this.autoDispose = true;

    const info = config.offline
      ? config.worldFile
        ? // (a world kept as a file, saved before metres: brought up to today's form as it's read —
          // the database's are moved by the API's migration; shared migrate.ts)
          worldToV3(JSON.parse(readFileSync(config.worldFile, "utf8")) as WorldInfo).world
        : null
      : await api.world().catch((e) => {
          WorldRoom.current = null;
          throw e;
        });
    // god mode's edits to the Grounds as published, laid before anything's made of the land
    // (docs/plan/53-the-god-mode.md; offline: the world file's)
    if (info?.edits && info.edits.rev !== editsNow().rev) landEdits(info.edits);
    this.state.groundsRev = editsNow().rev;
    const base = getMap(info?.mapKey ?? "studio");
    // the building (docs/plan/72-the-3d-core.md, phase 6): its structure is the truth, the tile map
    // its view — floors, rooms, the arrival point — made from it (shared structure/view.ts)
    let objects: WorldObjectDef[];
    const saved = info?.structure as Structure | undefined;
    if (saved?.version === STRUCTURE_VERSION) {
      this.structure = saved;
      objects = info?.objects ?? [];
      // (plan 172) the HQ's pieces that came after this world was made — the agency's cage, the map table: laid
      // once where the built-in studio has them, if the world has none of the kind and the spot's free
      const offered = new Set(saved.laid ?? []);
      const late = LATE_PIECES.filter((id) => !offered.has(id) && !objects.some((o) => o.id === id));
      if (LATE_PIECES.some((id) => !offered.has(id))) {
        // (offered once: what an admin takes away after stays away)
        saved.laid = [...new Set([...offered, ...LATE_PIECES])];
        if (!config.offline)
          void api.putStructure(saved).catch((e) => console.warn("[world] late pieces' note not saved", e.message));
      }
      if (late.length) {
        const fresh = finishWorld(base, base.objects, { fresh: true, building: config.building });
        for (const t of attachAll(
          this.structure,
          fresh.objects.filter((o) => late.includes(o.id)),
          (o) => objLevel(o, fresh.map),
        ).objects) {
          if (objects.some((o) => o.kind === t.kind || (Math.abs(o.x - t.x) < 2 && Math.abs(o.y - t.y) < 1))) continue;
          objects.push(t);
          console.log(`[world] laid ${t.id} (${t.kind}) at ${t.x}, ${t.y}`);
          if (!config.offline)
            void api.putObject(t).catch((e) => console.warn("[world] late piece not saved", e.message));
        }
      }
    } else if (info?.seeded && !config.offline) {
      // a world from before structures: refused, loudly — it's made one once, offline
      WorldRoom.current = null;
      throw new Error(
        "The world has no structure yet: run `pnpm --filter @yutopia/world-server world-v4` (plan 72 phase 6)",
      );
    } else if (info?.seeded) {
      // (offline, a world kept as a file from before structures: made one here — files only)
      const layout = info.layout && validLayout(info.layout) ? info.layout : null;
      if (!layout || (layout.version ?? 2) < LAYOUT_VERSION) throw new Error("The world file's layout is too old");
      const done = finishWorld(mapFromLayout(base.key, base.name, layout), info.objects ?? [], {
        fresh: false,
        building: config.building,
      });
      this.structure = structureFromMap(done.map);
      objects = attachAll(this.structure, done.objects, (o) => objLevel(o, done.map)).objects;
    } else {
      // a new world: the built-in studio, made today's (the old boot's conversions, once)
      const done = finishWorld(base, base.objects, { fresh: true, building: config.building });
      for (const l of done.log) console.log(`[world] new: ${l}`);
      this.structure = structureFromMap(done.map);
      this.structure.laid = [...LATE_PIECES];
      // (its doors, windows and hung things fixed to their walls)
      objects = attachAll(this.structure, done.objects, (o) => objLevel(o, done.map)).objects;
      if (info) {
        objects = (await api.seed(objects)).objects;
        await api.putStructure(this.structure);
      }
    }
    // the town's buildings' insides (docs/plan/112-the-insides.md): a space each, laid where there's none yet (its
    // floors, shell and slabs in the structure; its stairs and a furnished one's furniture as things), kept
    objects = this.fixSpaces(objects, true);
    // (the town's storeys registered from the live structure only — plan 113 review)
    setSpaceFloors(this.structure.floors);
    this.map = viewOf(this.structure);
    this.state.mapKey = this.map.key;
    this.state.name = info?.name ?? "Offline studio";
    this.syncMapState();
    for (const o of objects) this.state.objects.set(o.id, toSchema(o));
    this.rebuildGrid();

    this.state.playlists = JSON.stringify(cleanPlaylists(info?.playlists ?? []));
    this.savedLoot = info?.loot ?? null;
    this.savedVortex = info?.vortex ?? null;
    this.savedKarts = info?.karts ?? null;
    this.savedStrike = info?.strike ?? null;
    this.savedEconomy = info?.economy ?? null;
    this.savedBuilder = info?.builder ?? null;
    this.savedDetective = info?.detective ?? null;
    // the steps' volume an admin set (kept in the world's settings)
    const sv = Number(info?.sound?.steps);
    if (Number.isFinite(sv)) {
      this.state.stepsVol = Math.max(0, Math.min(2, sv));
      this.state.stepsBy = typeof info?.sound?.by === "string" ? info.sound.by : "";
      this.state.stepsAt = Number(info?.sound?.at) || 0;
    }
    // the weather as it was saved, brought up to now (docs/plan/65-the-weather.md, W2), and its
    // sound's volume an admin set
    this.loadWeather(info?.weather, Date.now());
    const wv = Number(info?.sound?.weather);
    if (Number.isFinite(wv)) {
      const w = this.state.weather;
      w.vol = Math.max(0, Math.min(2, wv));
      w.volBy = typeof info?.sound?.weatherBy === "string" ? info.sound.weatherBy : "";
      w.volAt = Number(info?.sound?.weatherAt) || 0;
    }
    // (and build mode's music, plan 124)
    const mv = Number(info?.sound?.music);
    if (Number.isFinite(mv)) {
      this.state.buildMusicVol = Math.max(0, Math.min(2, mv));
      this.state.buildMusicBy = typeof info?.sound?.musicBy === "string" ? info.sound.musicBy : "";
      this.state.buildMusicAt = Number(info?.sound?.musicAt) || 0;
    }
    this.registerMessages();
    // (plan 120) the world's cast, before the features that make the town's people from it
    // (a cast pushed while this one loaded — POST /internal/cast — is newer: kept)
    const loaded = await loadCast(info);
    if (!this.castPushed) this.cast = castMap(loaded);
    // (plan 121) who's placed, before the town's features make their people: a placed one isn't made by their own
    this.placed = placedKeys(editsNow(), this.cast);
    this.features = installFeatures(this);
    // (the physics world built before anyone's let in: Jolt the only truth — plan 72 phase 7)
    await this.physicsReady;

    this.setPatchRate(1000 / TICK_HZ);
    let last = Date.now();
    this.setSimulationInterval(() => {
      const now = Date.now();
      const t0 = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      this.state.tickAt = now;
      // (each feature timed: a slow tick says whose — metrics.ts logs it)
      let worst = 0;
      let worstAt = -1;
      for (let i = 0; i < this.features.length; i++) {
        const f = this.features[i];
        if (!f.tick || this.featureOff.has(i)) continue;
        const a = performance.now();
        try {
          f.tick(dt, now);
          this.tickFails[i] = 0;
        } catch (e) {
          this.featureFailed(i, "tick", e);
        }
        const d = performance.now() - a;
        if (d > worst) {
          worst = d;
          worstAt = i;
        }
      }
      for (const p of this.state.players.values()) if (p.emote && now - p.emoteAt > 3500) p.emote = "";
      metrics.tick(
        performance.now() - t0,
        worstAt >= 0 ? `${featureNames[worstAt] ?? worstAt} ${worst.toFixed(0)} ms` : "",
      );
    }, 1000 / TICK_HZ);
    this.clock.setInterval(() => {
      const t0 = performance.now();
      this.hearingPass();
      metrics.time("hearing", performance.now() - t0);
    }, 1000 / HEARING_HZ);
    this.clock.setInterval(() => this.pushPresence(true), 60_000);
    this.clock.setInterval(() => this.saveSpots([...this.state.players.values()]), 60_000);
    this.clock.setInterval(() => this.weather(), 1000);
    this.clock.setInterval(() => void this.saveWeather(), WEATHER_SAVE_MS);
    this.weather();
    this.hook("ready", Date.now());
  }

  // the storm over the Grounds, from the schedule (shared weather.ts) unless an
  // admin called one up or sent it off (until the schedule's next change)
  private stormSet: { to: number; until: number } | null = null;
  private weather(now = Date.now()) {
    if (this.stormSet && now > this.stormSet.until) {
      this.stormSet = null;
      this.state.stormBy = "";
      this.state.stormTo = -1;
      this.state.stormUntil = 0;
    }
    const sky = this.weatherTick(now);
    // (the Grounds' footing and speed by what lies: docs/plan/65, W5)
    const w = this.state.weather;
    setUnderfoot({ snow: w.snow, wet: w.wet, freezing: w.temp < 0, ice: w.ice });
    // (a storm only while it's coming down: a front's gusts, a blizzard or a downpour)
    const want = this.stormSet?.to ?? sky.storm;
    // (a called-up storm comes up as a scheduled one does, over a minute or so)
    const s = this.state.storm;
    this.state.storm = Math.abs(want - s) < 0.02 ? want : s + Math.sign(want - s) * Math.min(Math.abs(want - s), 0.02);
    this.state.weather.thunder = thunderOf(sky.kind, this.state.storm, this.state.weather.temp);
    this.state.wind = windAt(now);
    this.clockTick(now);
    this.fogTick(now);
  }

  // the weather (shared weather.ts, docs/plan/65-the-weather.md): the sky by the schedule or an
  // admin's call (an hour), eased; the ground stepped by the one rule each second — or, while an
  // admin's call on it runs, carried to where they asked over two minutes, the rule taking over
  // after. Saved with the world's settings every few minutes, after a call and on shutdown.
  private weatherSet: { to: WeatherCall; until: number } | null = null;
  private groundSet: { to: "snow" | "melt" | "auto"; from: Ground; want: Ground; at: number } | null = null;
  private weatherAt = 0;
  private skyNow(now: number): Sky {
    const base = skyAt(now);
    return this.weatherSet ? calledSky(this.weatherSet.to, base) : base;
  }
  // `at`: the sky at once (a call made now); `ground`: a ground call running finished too (a load)
  private weatherTick(now = Date.now(), at = false, ground = at): Sky {
    const w = this.state.weather;
    if (this.weatherSet && now > this.weatherSet.until) {
      this.weatherSet = null;
      w.to = "";
      w.by = "";
      w.until = 0;
    }
    const sky = this.skyNow(now);
    const ease = (was: number, want: number, by: number) =>
      at || Math.abs(want - was) <= by ? want : was + Math.sign(want - was) * by;
    // (what was falling stays what's falling till it's eased out: the rain going over the 40 s its
    // fall takes, not gone at once with "clear" over a downpour's fall)
    const falls = (k: string) => k === "rain" || k === "sleet" || k === "snow";
    if (at || falls(sky.kind) || !falls(w.kind) || w.fall <= 0.02) w.kind = sky.kind;
    w.fall = ease(w.fall, sky.fall, 0.02);
    w.cloud = ease(w.cloud, sky.cloud, 0.02);
    w.temp = ease(w.temp, sky.temp, 0.05); // (a called snow's cold comes over a minute or two)
    const dt = Math.min(5000, Math.max(0, now - (this.weatherAt || now)));
    this.weatherAt = now;
    const g: Ground = { snow: w.snow, wet: w.wet, puddles: w.puddles, ice: w.ice };
    let next: Ground;
    if (this.groundSet) {
      const c = this.groundSet;
      const k = ground ? 1 : Math.min(1, (now - c.at) / GROUND_CALL_MS);
      const e = k * k * (3 - 2 * k);
      const lerp = (a: number, b: number) => a + (b - a) * e;
      next = {
        snow: lerp(c.from.snow, c.want.snow),
        wet: lerp(c.from.wet, c.want.wet),
        puddles: lerp(c.from.puddles, c.want.puddles),
        ice: lerp(c.from.ice, c.want.ice),
      };
      if (k >= 1) {
        this.groundSet = null;
        w.groundTo = "";
        w.groundBy = "";
      }
    } else next = stepGround(g, { ...sky, temp: w.temp, storm: this.state.storm }, this.state.hour, dt);
    w.snow = next.snow;
    w.wet = next.wet;
    w.puddles = next.puddles;
    w.ice = next.ice;
    return sky;
  }
  private loadWeather(saved: unknown, now: number) {
    const { ground, call } = weatherFrom(saved, now);
    Object.assign(this.state.weather, ground);
    // (the tests' world: snowed in, the water frozen — their spots on the pond's ice, the winter they
    // were written in; the weather's own tests take the schedule's: YUTOPIA_WEATHER unset)
    if (process.env.YUTOPIA_WEATHER === "winter")
      Object.assign(this.state.weather, { snow: 1, ice: 1, wet: 0, puddles: 0 });
    if (call) {
      this.weatherSet = { to: call.to, until: call.until };
      this.state.weather.to = call.to;
      this.state.weather.by = call.by;
      this.state.weather.until = call.until;
    }
    this.weatherTick(now, true);
  }
  // (a ground call running: where it's taking the ground — the room may close before its two minutes)
  // the world's sound an admin set, all of it (the API keeps it as one: the steps' and the weather's)
  private saveSound(what: string) {
    if (config.offline) return;
    const s = this.state;
    void api
      .putSound({
        steps: s.stepsVol,
        by: s.stepsBy || null,
        at: s.stepsAt,
        weather: s.weather.vol,
        weatherBy: s.weather.volBy || null,
        weatherAt: s.weather.volAt,
        music: s.buildMusicVol,
        musicBy: s.buildMusicBy || null,
        musicAt: s.buildMusicAt,
      })
      .catch((e) => console.warn(`[sound] ${what}`, e.message));
  }
  private saveWeather(): Promise<void> {
    // (offline; or a room that never got its state: its onCreate refused — nothing to keep)
    if (config.offline || !this.state?.weather) return Promise.resolve();
    const w = this.state.weather;
    const g = this.groundSet?.want ?? w;
    const call = this.weatherSet ? { to: this.weatherSet.to, by: w.by, until: this.weatherSet.until } : null;
    return api
      .putWeather({ snow: g.snow, wet: g.wet, puddles: g.puddles, ice: g.ice, at: Date.now(), call })
      .then(() => {})
      .catch((e) => console.warn("[weather] save", e.message));
  }

  // the morning fog (shared weather.ts, docs/plan/64-the-fog.md): the day's by the world's hour,
  // or the one an admin called (at its height, any hour) till the call runs out; eased as the
  // storm is, and blown away by it
  private fogSet: { to: FogKind | null; until: number } | null = null;
  private fogTick(now = Date.now(), at = false) {
    if (this.fogSet && now > this.fogSet.until) {
      this.fogSet = null;
      this.state.fogBy = "";
      this.state.fogTo = "";
      this.state.fogUntil = 0;
    }
    const f = this.fogSet ? fogOf(this.fogSet.to) : fogAt(spDay(now), this.state.hour);
    const calm = 1 - this.state.storm;
    const ease = (was: number, want: number) =>
      at || Math.abs(want - was) < 0.02 ? want : was + Math.sign(want - was) * 0.02;
    this.state.fog = ease(this.state.fog, f.haze * calm);
    this.state.fogWall = ease(this.state.fogWall, f.wall * calm);
    this.state.fogLift = ease(this.state.fogLift, f.lift);
  }
  // the world's hour: São Paulo's (shared clock.ts), or the one an admin set
  // running on from when they set it (for the next six hours)
  private clockTick(now = Date.now()) {
    if (this.hourSet && now > this.hourSet.at + 6 * 3_600_000) {
      this.hourSet = null;
      this.state.hourBy = "";
      this.state.hourAt = 0;
    }
    this.state.hour = this.hourSet ? (this.hourSet.h + (now - this.hourSet.at) / 3_600_000) % 24 : spHour(now);
  }
  private hourSet: { h: number; at: number } | null = null;

  async onAuth(_client: Client, options: { token?: string }, _ctx: AuthContext): Promise<WorldClaims> {
    const claims = await this.claimsFor(options);
    if ((this.removedUntil.get(claims.userId) ?? 0) > Date.now()) throw new Error("Removed by an admin for a while");
    // (someone already in, opening a new tab, takes their own place)
    const here = this.clients.some((c) => c.auth?.userId === claims.userId);
    if (!here && this.clients.length >= WorldRoom.CAPACITY) throw new Error("The world is full right now");
    return claims;
  }

  private async claimsFor(options: { token?: string }): Promise<WorldClaims> {
    const token = String(options?.token ?? "");
    if (config.offline && token.startsWith("dev:")) {
      // offline tests only: a real (non-bot) person without the API
      const [, id, name, roles] = token.split(":");
      return {
        userId: Number(id),
        name: name || `Dev ${id}`,
        avatar: avatarFromSeed(Number(id)),
        roles: (roles || "member").split(","),
      };
    }
    if (config.allowBots && token.startsWith("bot:")) {
      const [, id, name] = token.split(":");
      return {
        userId: Number(id),
        name: name || `Bot ${id}`,
        avatar: avatarFromSeed(Number(id)),
        roles: ["member", "bot"],
      };
    }
    return verifyWorldToken(token);
  }

  async onJoin(client: WorldClient, _options: unknown, claims: WorldClaims) {
    // One avatar per person: a second tab takes over from the first.
    for (const other of this.clients) {
      if (other !== client && other.auth?.userId === claims.userId) {
        if (other.userData) (other.userData as ClientData).kicked = true;
        this.send(other, "kicked", { reason: "Opened in another tab" });
        other.leave(4001);
      }
    }
    client.userData = {
      claims,
      lastPosAt: Date.now(),
      footAt: 0,
      hears: new Set(),
      heardByKey: "",
    };
    const p = new Player();
    p.sid = client.sessionId;
    p.uid = claims.userId;
    p.name = claims.name;
    p.avatar = JSON.stringify(claims.avatar);
    p.builder = claims.roles.includes("builder");
    p.admin = claims.roles.includes("admin");
    p.bot = claims.roles.includes("bot");

    // Everyone arrives at the arrival point (set in build mode → Map), or at
    // the spot they picked for themselves (features/arrival.ts).
    // Your desk is still yours — "My desk" takes you there — but entering
    // doesn't hand one out: someone assigns it in build mode, or you kept it from before.
    if (!p.bot && !config.offline) {
      const seats = [...this.state.objects.values()].filter((o) => entry(o.kind).seat && safeJson(o.props).desk);
      const owned = seats.find((o) => safeJson(o.props).ownerId === claims.userId);
      const free = seats.filter((o) => safeJson(o.props).ownerId == null).map((o) => o.id);
      const [desk, mine, last] = await Promise.all([
        owned ? { desk: owned.id } : api.desk(claims.userId, free, false).catch(() => ({ desk: null })),
        api.spawn(claims.userId).catch(() => ({ spawn: undefined })),
        api.lastSpot(claims.userId).catch(() => ({ spot: null })),
      ]);
      if (last.spot && !WorldRoom.lastSpot.has(claims.userId)) WorldRoom.lastSpot.set(claims.userId, last.spot);
      if (desk.desk && this.state.objects.get(desk.desk)) p.desk = desk.desk;
      if (mine.spawn) this.mySpawns.set(claims.userId, { ...mine.spawn, level: mine.spawn.level ?? undefined });
      else if (mine.spawn === null) this.mySpawns.delete(claims.userId);
    }
    // back (a reload, the tab opened again, the next day): where they were
    const back = p.bot ? null : this.comeBack(p, client.sessionId);
    const at = back ?? (p.bot ? this.homeSpot() : this.arrivalFor(p));
    const g = this.gridFor(p.uid, at.level);
    const open = g.fits(at.x, at.y) ? at : (g.nearestOpen(at.x, at.y) ?? this.map.spawn);
    p.level = at.level;
    p.x = open.x;
    p.y = open.y;
    // (on their floor: its height, the world's — out on the land, the land's: plan 144's arrival in town)
    p.z = worldZ(at.level, g.onLand(open.x, open.y) ? this.groundOf(p.uid, at.level, open.x, open.y) : 0);
    if (back) p.yaw = back.yaw;
    p.area = this.areaOf(p)?.key ?? "";
    this.state.players.set(client.sessionId, p);
    metrics.inc("joins_total");
    this.hook("join", client, p);
    if (p.admin) this.sendRemoved(client);
    // their old line's seat, still kept for a reconnection: given up now, so the old one goes at
    // once — with this one already here, as when a second tab takes over (no ghost of themselves)
    const kept = this.waiting.get(p.uid);
    if (kept && kept.sid !== client.sessionId) kept.end();
    this.pushPresence();
  }

  // Where someone coming back arrives: where their last session is (kept for a
  // reconnection, or a tab being put out), or where they were when they last left —
  // on the nearest open tile if that one's taken now; not if the floor's gone, or the
  // walls have changed round it (walled in, a room shut to them now), as for their own
  // arrival point: the arrival point then (also for anyone the first time) — but a spot with
  // no way to it (a lift's car, the stairs): the nearest on that floor they can get to.
  private comeBack(p: Player, sid: string): (Spot & { yaw: number }) | null {
    const old = [...this.state.players.values()].find((q) => q.uid === p.uid && q.sid !== sid);
    const last = WorldRoom.lastSpot.get(p.uid);
    WorldRoom.lastSpot.delete(p.uid);
    const was = old ? { level: old.level, x: old.x, y: old.y, yaw: old.yaw } : last;
    if (!WorldRoom.comeBack || !was || !levelMap(this.map, was.level)) return null;
    const g = this.gridFor(p.uid, was.level);
    // (out on the land: it's all one place)
    if (g.onLand(was.x, was.y)) return was;
    const open = g.fits(was.x, was.y) ? was : g.nearestOpen(was.x, was.y);
    if (!open) return null;
    const at = { x: open.x, y: open.y, level: was.level };
    const home = this.homeSpot();
    if (!this.arrivalProblem(p, at, home)) return { ...at, yaw: was.yaw };
    // (a room shut to them now — a booth someone's talking in: the arrival point, as ever)
    const area = areaAt(this.levelMap(at.level), at.x, at.y);
    if (area && !this.mayEnter(p, area.key, at.level)) return null;
    // (no way there from the arrival point — in a lift's car, its doors shut since; up the stairs' well; between
    // desks the navmesh keeps clear of: out by the nearest spot there is a way to, on their floor — the arrival
    // point was a floor or more off: up on floor 4, back on 3 — the user's, 2026-11-23)
    const near = this.nearestArrival(p, at, home);
    return near ? { ...near, yaw: was.yaw } : null;
  }

  /** The nearest tile centre to `at` on its floor, within BACK_NEAR tiles, that someone could arrive at walking
   *  from `from` (arrivalProblem's) — or null. */
  private nearestArrival(p: Player, at: Spot, from: Spot): Spot | null {
    const g = this.gridFor(p.uid, at.level);
    const cx = Math.floor(at.x);
    const cy = Math.floor(at.y);
    const near: { q: Spot; d: number }[] = [];
    for (let dy = -BACK_NEAR; dy <= BACK_NEAR; dy++)
      for (let dx = -BACK_NEAR; dx <= BACK_NEAR; dx++) {
        const q = { x: cx + dx + 0.5, y: cy + dy + 0.5, level: at.level };
        const d = Math.hypot(q.x - at.x, q.y - at.y);
        if (d <= BACK_NEAR && g.fits(q.x, q.y)) near.push({ q, d });
      }
    near.sort((a, b) => a.d - b.d);
    for (const { q } of near) if (!this.arrivalProblem(p, q, from)) return q;
    return null;
  }

  // Where everyone is, saved (as each leaves, and everyone a minute apart: a server
  // stopped without its goodbyes loses no more than that).
  private saveSpots(players: Player[]) {
    if (config.offline) return;
    const spots = players
      .filter((p) => !p.bot)
      .map((p) => ({ user_id: p.uid, x: p.x, y: p.y, level: p.level, yaw: p.yaw }));
    if (spots.length) void api.putLastSpots(spots).catch(() => {});
  }

  // A page's goodbye on its way out (server.ts /bye: a beacon, which the browser sends
  // however the page goes — its socket's own close doesn't always get out before the
  // page is gone, and without a goodbye the room keeps a faded body for a
  // reconnection: docs/plan/36-the-ghost.md). `token`: the session's reconnection
  // token, its proof. The line still open: closed as a consented leave; already
  // dropped: its kept seat given up.
  static bye(token: string): boolean {
    const t = token.slice(token.lastIndexOf(":") + 1);
    if (!t) return false;
    for (const room of WorldRoom.live) {
      const c = room.clients.find((x) => x.reconnectionToken === t);
      if (c) {
        // (cut at once: a close would wait for the page's answer, and the page is gone)
        if (c.userData) (c.userData as ClientData).bye = true;
        (c as unknown as { ref?: { terminate?(): void } }).ref?.terminate?.();
        return true;
      }
      for (const w of room.waiting.values())
        if (w.token === t) {
          w.end();
          return true;
        }
    }
    return false;
  }

  async onLeave(client: WorldClient, consented: boolean) {
    const p = this.state.players.get(client.sessionId);
    const replaced =
      client.userData?.kicked || this.clients.some((c) => c !== client && c.auth?.userId === client.auth?.userId);
    if (p && !consented && !replaced && !client.userData?.bye) {
      p.status = "away";
      this.hook("drop", client, p);
      const seat = this.allowReconnection(client, WorldRoom.RECONNECT_SECONDS);
      this.waiting.set(p.uid, {
        sid: client.sessionId,
        token: client.reconnectionToken,
        end: () => seat.reject(new Error("gone")),
      });
      try {
        const again = (await seat) as WorldClient;
        p.status = "online";
        this.hook("back", again, p);
        return;
      } catch {
        // timed out, or they're back in a new session (onJoin) — fall through and remove
      } finally {
        if (this.waiting.get(p.uid)?.sid === client.sessionId) this.waiting.delete(p.uid);
      }
    }
    if (p && !p.bot) {
      WorldRoom.lastSpot.set(p.uid, { level: p.level, x: p.x, y: p.y, yaw: p.yaw });
      this.saveSpots([p]);
    }
    if (p) this.hook("leave", client, p);
    this.state.players.delete(client.sessionId);
    // Only drop the LiveKit identity if this person has no other live session.
    const stillHere = [...this.state.players.values()].some((q) => q.uid === p?.uid);
    if (p && !p.bot && !stillHere) void removeParticipant(this.livekitRoom, String(p.uid));
    this.cleanBooths();
    this.pushPresence();
  }

  async onDispose() {
    if (WorldRoom.current === this) WorldRoom.current = null;
    WorldRoom.live.delete(this);
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    // an edit still waiting on its debounce (e.g. a deploy right after a resize)
    if (this.layoutTimer) {
      clearTimeout(this.layoutTimer);
      await this.saveStructure();
    }
    if (!config.offline) await api.presence([]).catch(() => {});
    await this.saveWeather();
    this.hook("dispose");
    if (this.closing.length) await Promise.allSettled(this.closing);
  }

  // ── messages ───────────────────────────────────────────────────────────────
  private registerMessages() {
    // the building's structure, whole: asked for on joining, and by anyone who fell behind its edits
    this.on("struct:get", (client) =>
      this.send(client, "struct:full", { rev: this.structRev, structure: this.structure }),
    );
    // a way somewhere on my floor (walk-to: docs/plan/72 phase 7 — the navmesh is the server's)
    this.on("way", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || ![m.n, m.x, m.y, m.fx, m.fy].every(Number.isFinite)) return;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      // (each end at its height — mine, the ground's there: a way asked at the floor's own snapped to the lowest
      // thing walked on, a jetty buried under a boathouse's front, and found no way in — plan 111)
      const z = { fromZ: overFloor(p.level, p.z), toZ: this.groundOf(p.uid, p.level, m.x, m.y) };
      void this.wayThrough(p.uid, p.level, { x: m.fx, y: m.fy }, { x: m.x, y: m.y }, z).then((way) =>
        this.send(client, "way", { n: m.n, pts: way ? way.map((q): [number, number] => [r2(q.x), r2(q.y)]) : null }),
      );
    });
    this.on("pos", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !Number.isFinite(m.x) || !Number.isFinite(m.y)) return;
      // (on the shuttle, in a car: it carries them — features/grounds-life.ts, features/cars.ts)
      if (p.busy.startsWith("ride:") || p.busy.startsWith("drive:")) return;
      // (in a lift's car on the move: it carries them — features/lifts.ts)
      if (this.carried.has(client.sessionId)) return;
      const now = Date.now();
      const ud = data(client);
      ud.lastPosAt = now;
      // where they say they are, they are: no check of the way there, the pace or the height —
      // nobody's put back for how they moved (the user's call, 2026-10-28: no anticheat for now)
      const to = { x: m.x, y: m.y };
      const z = Number.isFinite(m.z) ? (m.z as number) : p.z;
      // held still by an admin (docs/plan/48-the-admin.md): where they are till it's over
      if (p.frozenUntil > now) {
        if (now - (ud.snapAt ?? 0) >= SNAP_QUIET_MS)
          this.send(client, "snap", { x: p.x, y: p.y, z: p.z, level: p.level });
        return;
      }
      // another floor: any the building has (one it hasn't: the message let go)
      const level = Number.isInteger(m.l) ? (m.l as number) : p.level;
      if (level !== p.level && !levelMap(this.map, level)) return;
      // (but a placement of ours — a teleport, out of a car — isn't undone by what they sent before
      // it reached them: far from it, in the second after, it's let go)
      if (now - (ud.snapAt ?? 0) < SNAP_QUIET_MS && (level !== p.level || Math.hypot(to.x - p.x, to.y - p.y) > 3))
        return;
      const grid = this.moveAsk(p.uid, level);
      const nextArea = areaAt(this.levelMap(level), to.x, to.y);
      if (level !== p.level) {
        const was = p.level;
        p.level = level;
        this.hook("levelChange", client, p, was, level);
      }
      p.x = to.x;
      p.y = to.y;
      p.z = z;
      p.a = m.a === ANIM.walk || m.a === ANIM.sit ? m.a : ANIM.idle;
      if (Number.isFinite(m.mv)) p.mv = (m.mv as number) & 31;
      // (out of breath, they say: taken at their word — it only holds them back)
      if (Number(m.mv) & MV_WINDED) this.survival?.breathless(client.sessionId);
      if (Number.isFinite(m.yaw)) p.yaw = (m.yaw as number) & 255;
      if (Number.isFinite(m.pitch)) p.pitch = Math.max(-127, Math.min(127, (m.pitch as number) | 0));
      if (Number.isFinite(m.mt)) p.mt = (m.mt as number) >>> 0;
      // (on a board: taken as said — plan 103, no anticheat)
      p.sk = isSkateCode(m.sk) ? m.sk : 0;
      // (their feet on something: a jump may start from here a moment after — the grid's heights
      // are over their floor's; Player.z is the world's)
      const rz = overFloor(level, z);
      if (rz - grid.groundAt(to.x, to.y, rz) < 0.06) ud.footAt = now;
      const area = nextArea?.key ?? "";
      if (area !== p.area) {
        const prev = p.area;
        p.area = area;
        this.hook("areaChange", client, p, prev, area);
        this.cleanBooths();
        this.pushPresence();
      }
    });

    this.on("emote", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !EMOTES.includes(m.e)) return;
      p.emote = m.e;
      p.emoteAt = Date.now();
    });

    // a jump or a verb (shared/move verbs.ts): not seated, not at something
    this.on("jump", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      const k = m?.k;
      if (!p || !(isJump(k) || isVerb(k)) || p.a === ANIM.sit || p.busy || p.act || p.downAt || p.fellAt) return;
      const now = Date.now();
      // from the ground, or just off it (coyote time, plus a message's lag) — a mantle also from
      // the air (catching an edge on the way up); not twice at once
      // (a second jump, an air dash: one right after the jump it follows is the point of it)
      const air = !!m.air || k === "adash";
      if (!air && (isJump(p.jump) || isVerb(p.jump)) && now - p.jumpAt < 200) return;
      const grid = this.moveAsk(p.uid, p.level);
      // (the feet a hair up already: the jump's first step can be in the last position sent)
      const rz = overFloor(p.level, p.z);
      const grounded = rz - grid.groundAt(p.x, p.y, rz) < 0.2;
      // (in the air on purpose — a second jump, an air dash: taken as sent, docs/plan/56 B)
      if (!grounded && now - data(client).footAt > 350 && k !== "mantle" && !air) return;
      // (a roll costs stamina outside; out of breath, none)
      if (k === "roll" && this.survival && !this.survival.roll(client.sessionId)) return;
      p.jump = k;
      p.jumpAt = now;
    });

    // a Flowmotion move begun or ended (docs/plan/56-the-controls.md F): drawn by everyone, taken
    // as sent (docs: no anticheat for now)
    this.on("flow", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !isFlowCode(m?.f)) return;
      p.flow = m.f;
    });

    // a new look, saved in the API by the editor: validated, at most every 2 s
    this.on("avatar", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      const ud = data(client);
      const now = Date.now();
      if (!p) return;
      // (plan 140 F3a: the second wheel's changes on foot only — the client refuses first, this is the room's word)
      if (m?.from === "wheel") {
        const busy = p.busy ?? "";
        const off =
          busy.startsWith("drive:") ||
          busy.startsWith("ride:") ||
          (busy !== "" && busy !== "dress") ||
          !!p.sk ||
          !!p.downAt ||
          (p.level === 0 && inDeepWater(p.x, p.y)) ||
          !!this.strike?.claims(client.sessionId);
        if (off) {
          this.send(client, "toast", { text: "Not now — on foot only.", tone: "warn" });
          return;
        }
      }
      const look = JSON.stringify(parseAvatar(m?.avatar));
      // (one a 2 s at most — the latest kept and put on when the 2 s are up, not dropped: plan 140's wheel toggles a hat
      // then glasses in a breath)
      const wait = 2000 - (now - (ud.avatarAt ?? 0));
      if (wait <= 0) {
        ud.avatarAt = now;
        p.avatar = look;
        return;
      }
      const first = ud.avatarNext === undefined;
      ud.avatarNext = look;
      if (first)
        this.clock.setTimeout(() => {
          const q = this.state.players.get(client.sessionId);
          const next = ud.avatarNext;
          ud.avatarNext = undefined;
          if (!q || next === undefined) return;
          ud.avatarAt = Date.now();
          q.avatar = next;
        }, wait);
    });

    this.on("status", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || !STATUSES.includes(m.status)) return;
      p.status = m.status;
      this.pushPresence();
    });

    this.on("media", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p) return;
      p.mic = !!m.mic && !p.muted;
      p.cam = !!m.cam;
      p.screen = !!m.screen;
      // muted by an admin: their voice line may have reconnected (it sleeps
      // when they're alone, a fresh connection can publish): say no again
      if (p.muted) void setCanPublish(this.livekitRoom, String(p.uid), false);
    });

    this.on("speaking", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (p) p.speaking = !!m.on && p.mic;
    });

    this.on("knock", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || typeof m.area !== "string") return;
      // (at its walls, within a hand's reach of them: shared reach.ts — not from across the floor,
      // nor flying over the roof)
      const a = this.areaByKey(m.area);
      if (!a) return;
      const at = { x: Math.max(a.x, Math.min(p.x, a.x + a.w)), y: Math.max(a.y, Math.min(p.y, a.y + a.h)) };
      if (this.reachSpot(p, at, Math.hypot(p.x - at.x, p.y - at.y), 0, WALL_H, false) > KNOCK_REACH) return;
      this.knock(client, p, m.area);
    });

    this.on("admit", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || p.area !== m.area) return;
      this.state.boothGuests.set(`${m.area}:${m.userId}`, "1");
      const guest = this.clients.find((c) => c.auth?.userId === m.userId);
      if (guest) this.send(guest, "admitted", { area: m.area });
    });

    this.on("teleport", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      // (in a car: out of it first — features/cars.ts)
      if (!p || p.busy.startsWith("drive:") || p.busy.startsWith("ride:car:")) return;
      let target: Spot | null = null;
      if (m.to === "spawn") target = this.hqArrival(p);
      else if (m.to === "desk") {
        // (plan 149 F6a) desks are the detectives' (admins' too)
        // (hired is enough — on duty or not, as the phone's My desk shows it)
        if (!p.admin && !this.jobs?.of(p.uid).some((j) => j.job === "detective" && j.hired)) {
          this.send(client, "toast", { text: "Desks at the agency are the detectives'.", tone: "warn" });
          return;
        }
        const seat = p.desk ? this.state.objects.get(p.desk) : undefined;
        target = seat ? { x: seat.x + 0.5, y: seat.y + 0.5, level: objLevel(fromSchema(seat), this.map) } : null;
      } else if (m.to === "bay") {
        // my own bay of the lot (docs/plan/43-the-spot.md): in it, by the aisle
        const board = boardOfOwner([...this.state.objects.values()].map(fromSchema), p.uid);
        const b = board ? bayById(lotLayout(), String(board.props?.bay)) : null;
        if (b) target = { x: b.x + b.dir * 1.6, y: b.z, level: 0 };
      } else if (typeof m.to === "object" && m.to && "userId" in m.to) {
        const userId = m.to.userId;
        const other = [...this.state.players.values()].find((q) => q.uid === userId);
        if (other) {
          // beside them, somewhere they could walk to (not the far side of a
          // wall, not inside a shut elevator car)
          const og = this.gridFor(p.uid, other.level);
          const near =
            [
              [1, 1],
              [-1, 1],
              [1, -1],
              [-1, -1],
              [0, 1.4],
              [1.4, 0],
              [-1.4, 0],
              [0, -1.4],
            ]
              .map(([dx, dy]) => ({ x: other.x + dx, y: other.y + dy }))
              .find((c) => {
                if (!og.fits(c.x, c.y)) return false;
                const way = this.wayFor(p.uid, other.level, other, c);
                return !!way && way.length <= 4;
              }) ??
            og.nearestOpen(other.x + 1, other.y + 1) ??
            ({ x: other.x, y: other.y } as { x: number; y: number });
          target = { ...near, level: other.level };
        }
      } else if (typeof m.to === "object" && m.to && "x" in m.to && p.builder) {
        // a spot on a floor ("Go there" in build mode)
        const x = Number(m.to.x);
        const y = Number(m.to.y);
        const level = Number.isInteger(m.to.level) ? (m.to.level as number) : p.level;
        const lm = levelMap(this.map, level);
        // (or out on the land round the ground floor: land that's there to stand on — what's on it, a
        // parked car, the landing below finds its way round)
        const inside = lm && tileInMap(lm, x, y);
        const land = lm && !inside && !!outdoorsOf(lm)?.walkable(Math.floor(x), Math.floor(y));
        if (lm && Number.isFinite(x) && Number.isFinite(y) && (inside || land)) target = { x, y, level };
      }
      if (!target) return;
      // never into a room you can't walk into (locked doors, sealed rooms): from
      // your floor's way up (an elevator, the stairs) when it's another floor
      const mine = this.gridFor(p.uid, target.level);
      // (out in open water — beside someone swimming: in it, afloat — plan 66)
      const wet = target.level === 0 && inDeepWater(target.x, target.y);
      const landing = wet || mine.fits(target.x, target.y) ? target : mine.nearestOpen(target.x, target.y);
      const entry = this.levelEntry(target.level, p.uid);
      const startAt: { x: number; y: number } = target.level === p.level ? p : (entry ?? landing ?? p);
      // (a way there from where I am — or, on my own floor, from its way in: out on the land the
      // building's rooms have no way to them from where I stand, and a teleport needn't walk)
      // (a town building's storey: its mesh made when first asked — plan 112 — so asked now, and it's let in as the
      // land is: its rooms are open)
      // (…unless a door's locked on it: then its way's found, as anywhere — plan 113 review)
      if (spaceFloor(target.level) && landing) void this.waySoon(p.uid, target.level, landing, landing).catch(() => {});
      const town = !!spaceFloor(target.level) && !this.lockedOn(target.level);
      const reach = (from: { x: number; y: number } | null | undefined) =>
        town ||
        (!!from &&
          !!landing &&
          (!!this.wayFor(p.uid, target.level, from, landing)?.length ||
            Math.hypot(landing.x - from.x, landing.y - from.y) <= 0.5));
      if (
        !landing ||
        // (the land outdoors is all one place: no need to find the way there; an admin going
        // through walls needs no way at all)
        (!(p.admin && hasPower(p.powers, "clip")) &&
          !mine.onLand(landing.x, landing.y) &&
          !reach(startAt) &&
          !(target.level === p.level && reach(entry)))
      ) {
        this.send(client, "toast", { text: "Can't get there — the door is locked.", tone: "warn" });
        return;
      }
      const lm = this.levelMap(target.level);
      const area = areaAt(lm, landing.x, landing.y);
      if (area && !this.mayEnter(p, area.key, target.level)) {
        // Land at the door instead and knock.
        this.knock(client, p, area.key);
        return;
      }
      const seat = mine.seatAt(landing.x, landing.y);
      const was = p.level;
      p.level = target.level;
      // (onto a seat: where it has you — a desk's chair pulled in to it, docs/plan/62)
      const at = seat ? mine.seatSpot(landing.x, landing.y) : landing;
      p.x = at.x;
      p.y = at.y;
      p.z = worldZ(p.level, mine.onLand(landing.x, landing.y) ? mine.groundAt(landing.x, landing.y, 0) : 0);
      p.a = seat ? ANIM.sit : ANIM.idle;
      if (seat) p.yaw = seat.front ? seatByte(seat) : seatFacing(seat.rot);
      p.area = area?.key ?? "";
      this.send(client, "snap", { x: p.x, y: p.y, z: p.z, level: p.level });
      if (was !== p.level) this.hook("levelChange", client, p, was, p.level);
      this.pushPresence();
    });

    this.on("obj:put", (client, m) => void this.putObject(client, m));
    this.on("obj:remove", (client, m) => void this.removeObject(client, m.id));
    this.on("build:template", (client, m) => void this.applyTemplate(client, String(m.template)));

    // ── moderation (admins) ──
    const owner = (client: WorldClient) => this.state.players.get(client.sessionId)?.admin === true;
    // the weather: a storm called up (1), sent off (0), or back to the schedule (null)
    this.on("mod:storm", (client, m) => {
      if (!owner(client) && !config.offline) return;
      const to = m.storm === null || m.storm === undefined ? null : Math.max(0, Math.min(1, Number(m.storm) || 0));
      this.stormSet = to === null ? null : { to, until: Date.now() + STORM_CALL_MS };
      if (m.now) {
        this.state.storm = to ?? this.skyNow(Date.now()).storm;
        this.fogTick(Date.now(), true); // (and the fog it blows away, or lets back)
      }
      const by = this.state.players.get(client.sessionId);
      this.state.stormBy = to === null ? "" : (by?.name ?? "");
      this.state.stormTo = to ?? -1;
      this.state.stormUntil = this.stormSet?.until ?? 0;
      if (by) this.adminLog(by, "storm", null, to === null ? "as scheduled" : to >= 0.5 ? "a storm" : "clear");
    });
    // the fog: one called up ("mist", "fog", "thick"), sent off ("clear"), or back to the
    // schedule (null). Admins only, offline too
    this.on("mod:fog", (client, m) => {
      if (!owner(client)) return;
      const to = m.fog === null || m.fog === undefined ? null : String(m.fog);
      if (to !== null && to !== "clear" && !FOG_KINDS.includes(to as FogKind)) return;
      const was = this.state.fogTo;
      this.fogSet =
        to === null ? null : { to: to === "clear" ? null : (to as FogKind), until: Date.now() + FOG_CALL_MS };
      const by = this.state.players.get(client.sessionId);
      this.state.fogBy = to === null ? "" : (by?.name ?? "");
      this.state.fogTo = to ?? "";
      this.state.fogUntil = this.fogSet?.until ?? 0;
      this.fogTick(Date.now(), !!m.now);
      // (logged when it changes: the same call again — every e2e spec's "clear" — only runs on)
      if (by && (to ?? "") !== was) this.adminLog(by, "fog", null, to ?? "as scheduled");
    });
    // the weather (docs/plan/65-the-weather.md, W10): a sky called for an hour, or back to the
    // schedule (null). Admins only, offline too; logged when it changes; saved at once
    this.on("mod:weather", (client, m) => {
      if (!owner(client)) return;
      const to = m.to === null || m.to === undefined ? null : String(m.to);
      if (to !== null && !WEATHER_CALLS.includes(to as WeatherCall)) return;
      const w = this.state.weather;
      const was = w.to;
      const now = Date.now();
      this.weatherSet = to === null ? null : { to: to as WeatherCall, until: now + WEATHER_CALL_MS };
      const by = this.state.players.get(client.sessionId);
      w.to = to ?? "";
      w.by = to === null ? "" : (by?.name ?? "");
      w.until = this.weatherSet?.until ?? 0;
      if (m.now) {
        this.weatherTick(now, true, false);
        this.state.storm = this.stormSet?.to ?? this.skyNow(now).storm;
        this.fogTick(now, true); // (and the fog a storm blows away, or lets back)
      }
      if ((to ?? "") !== was || m.now) void this.saveWeather();
      if (by && (to ?? "") !== was) this.adminLog(by, "weather", null, to ?? "as scheduled");
    });
    // what lies on the ground: snowed in (the snow and the water's ice to all of it), melted (none,
    // the ground wet with it) or back to what the weather would have left (the replay) — over two
    // minutes, the rule running on from there. Admins only
    this.on("mod:ground", (client, m) => {
      if (!owner(client)) return;
      const to = m.to === null || m.to === undefined ? "auto" : String(m.to);
      if (to !== "snow" && to !== "melt" && to !== "auto") return;
      const w = this.state.weather;
      const now = Date.now();
      const from: Ground = { snow: w.snow, wet: w.wet, puddles: w.puddles, ice: w.ice };
      const want: Ground =
        to === "snow"
          ? { ...from, snow: 1, ice: 1 }
          : to === "melt"
            ? { ...from, snow: 0, ice: 0, wet: Math.max(from.wet, 0.7) }
            : groundAt(now);
      this.groundSet = { to, from, want, at: now };
      const by = this.state.players.get(client.sessionId);
      w.groundTo = to;
      w.groundBy = by?.name ?? "";
      if (m.now) this.weatherTick(now, true);
      // (saved and logged when it changes the ground: the same call again — every e2e spec's "snow" —
      // only runs on)
      const moved = (Object.keys(want) as (keyof Ground)[]).some((k) => Math.abs(want[k] - from[k]) > 0.01);
      if (!moved) return;
      void this.saveWeather();
      if (by)
        this.adminLog(
          by,
          "weather",
          null,
          to === "snow" ? "snowed in" : to === "melt" ? "melted" : "the ground as the weather has it",
        );
    });
    // the hour: set (0–24, then the clock runs on from it), or back to São Paulo's
    // (null). Admins only, offline too: it's everyone's night
    this.on("mod:hour", (client, m) => {
      if (!owner(client)) return;
      const h = m.h === null || m.h === undefined ? null : Number(m.h);
      this.hourSet = h === null || !Number.isFinite(h) ? null : { h: ((h % 24) + 24) % 24, at: Date.now() };
      const by = this.state.players.get(client.sessionId);
      this.state.hourBy = this.hourSet ? (by?.name ?? "") : "";
      this.state.hourAt = this.hourSet?.at ?? 0;
      this.clockTick();
      if (by) {
        const hh = this.hourSet?.h ?? 0;
        const hm = `${Math.floor(hh)}:${String(Math.round((hh % 1) * 60) % 60).padStart(2, "0")}`;
        this.adminLog(by, "hour", null, this.hourSet ? `to ${hm}` : "back to the real hour");
      }
    });
    // the steps' volume for everyone (docs/plan/63-the-steps.md): 0 … 2, or null: as they are (1).
    // Admins only; kept in the world's settings
    this.on("mod:steps", (client, m) => {
      if (!owner(client)) return;
      const v = m.v === null || m.v === undefined ? null : Number(m.v);
      if (v !== null && !Number.isFinite(v)) return;
      const by = this.state.players.get(client.sessionId);
      this.state.stepsVol = v === null ? 1 : Math.round(Math.max(0, Math.min(2, v)) * 100) / 100;
      this.state.stepsBy = v === null ? "" : (by?.name ?? "");
      this.state.stepsAt = v === null ? 0 : Date.now();
      this.saveSound("steps");
      if (by)
        this.adminLog(
          by,
          "steps",
          null,
          v === null ? "back to as they are" : `to ${Math.round(this.state.stepsVol * 100)} %`,
        );
    });
    // the weather's sound for everyone (docs/plan/65-the-weather.md): the rain, the sleet, the
    // drips, the birds, the river, the thunder, the wind — 0 … 2, or null: as they are (1). Admins
    // only; kept in the world's settings beside the steps'
    this.on("mod:weatherVol", (client, m) => {
      if (!owner(client)) return;
      const v = m.v === null || m.v === undefined ? null : Number(m.v);
      if (v !== null && !Number.isFinite(v)) return;
      const by = this.state.players.get(client.sessionId);
      const w = this.state.weather;
      w.vol = v === null ? 1 : Math.round(Math.max(0, Math.min(2, v)) * 100) / 100;
      w.volBy = v === null ? "" : (by?.name ?? "");
      w.volAt = v === null ? 0 : Date.now();
      this.saveSound("weather");
      if (by)
        this.adminLog(by, "weathersound", null, v === null ? "back to as it is" : `to ${Math.round(w.vol * 100)} %`);
    });
    // build mode's and God mode's music for everyone (docs/plan/124-the-build-view.md) — 0 … 2, or null: as it is (1).
    // Admins only; kept in the world's settings beside the steps' and the weather's
    this.on("mod:buildMusic", (client, m) => {
      if (!owner(client)) return;
      const v = m.v === null || m.v === undefined ? null : Number(m.v);
      if (v !== null && !Number.isFinite(v)) return;
      const by = this.state.players.get(client.sessionId);
      const s = this.state;
      s.buildMusicVol = v === null ? 1 : Math.round(Math.max(0, Math.min(2, v)) * 100) / 100;
      s.buildMusicBy = v === null ? "" : (by?.name ?? "");
      s.buildMusicAt = v === null ? 0 : Date.now();
      this.saveSound("buildMusic");
      if (by)
        this.adminLog(
          by,
          "buildmusic",
          null,
          v === null ? "back to as it is" : `to ${Math.round(s.buildMusicVol * 100)} %`,
        );
    });
    const byUid = (uid: number) => [...this.state.players.values()].find((q) => q.uid === uid);
    this.on("mod:mute", (client, m) => {
      const target = byUid(Number(m.userId));
      if (!owner(client) || !target || target.bot) return;
      target.muted = !!m.muted;
      if (target.muted) target.mic = false;
      const by = this.state.players.get(client.sessionId);
      if (by) this.adminLog(by, target.muted ? "mute" : "unmute", target);
      void setCanPublish(this.livekitRoom, String(target.uid), !target.muted);
      const c = this.clients.getById(target.sid);
      if (c)
        this.send(c, "toast", {
          text: target.muted ? "An admin muted you." : "You can talk again.",
          tone: "warn",
        });
    });
    this.on("mod:kick", (client, m) => {
      const target = byUid(Number(m.userId));
      const me = this.state.players.get(client.sessionId);
      if (!owner(client) || !target || target.uid === me?.uid || !me) return;
      const minutes = (REMOVE_MINUTES as readonly number[]).includes(Number(m.minutes)) ? Number(m.minutes) : 10;
      this.removedUntil.set(target.uid, Date.now() + minutes * 60_000);
      this.removedName.set(target.uid, target.name);
      this.adminLog(
        me,
        "remove",
        target,
        minutes >= 1440 ? "for a day" : minutes >= 60 ? "for an hour" : `for ${minutes} min`,
      );
      this.sendRemoved();
      const c = this.clients.getById(target.sid) as WorldClient | undefined;
      if (c) {
        if (c.userData) c.userData.kicked = true;
        this.send(c, "kicked", { reason: "removed" });
        c.leave(4002);
      }
      void removeParticipant(this.livekitRoom, String(target.uid));
    });
    // let back in before their time's up
    this.on("mod:unremove", (client, m) => {
      const me = this.state.players.get(client.sessionId);
      const uid = Number(m.userId);
      if (!owner(client) || !me || !this.removedUntil.has(uid)) return;
      this.adminLog(me, "unremove", null, "", this.removedName.get(uid) ?? "", uid);
      this.removedUntil.delete(uid);
      this.removedName.delete(uid);
      this.sendRemoved();
    });
    this.on("mod:lock", (client, m) => {
      const p = this.state.players.get(client.sessionId);
      const area = this.areaByKey(m.area);
      if (!owner(client) || !p || !area || area.kind === "open" || area.kind === "stage") return;
      if (!!m.locked === this.state.locks.has(area.key)) return;
      if (m.locked) this.state.locks.set(area.key, p.name);
      else this.state.locks.delete(area.key);
      this.adminLog(p, m.locked ? "lock" : "unlock", null, "", area.name);
    });
  }

  // Where this person arrives: their own spot while they can still get there
  // from the world's arrival point (doors, rooms and furniture change) and may
  // walk in (a booth someone's talking in, a room locked right now), else the world's.
  arrivalFor(p: Player): Spot {
    const m = this.mySpawns.get(p.uid);
    const mine = m ? { x: m.x, y: m.y, level: m.level ?? this.home } : null;
    if (mine && !this.arrivalProblem(p, mine, this.homeSpot())) return mine;
    // (the tests' worlds: the HQ's, as they were written — package.json's YUTOPIA_ARRIVAL=home)
    if (process.env.YUTOPIA_ARRIVAL === "home") return this.homeSpot();
    // (plan 144 F7a) the town: at home if they've a lot, else the square
    return this.homeLotSpot(p.uid) ?? this.citySpot();
  }

  /** The HQ's arrival point (their own picked spot first): "go to the arrival point" (teleport `spawn`). */
  hqArrival(p: Player): Spot {
    const m = this.mySpawns.get(p.uid);
    const mine = m ? { x: m.x, y: m.y, level: m.level ?? this.home } : null;
    return mine && !this.arrivalProblem(p, mine, this.homeSpot()) ? mine : this.homeSpot();
  }

  /** (plan 144 F7a) The town square, out on the land: where anyone without a spot of their own arrives. */
  citySpot(): Spot {
    return { x: CITY_ARRIVAL.x, y: CITY_ARRIVAL.y, level: 0 };
  }

  /** (plan 144 F7a) In front of someone's home lot (its front: the side with the lower z), or null: none. */
  homeLotSpot(uid: number): Spot | null {
    const key = lotOf(this.structure, uid);
    const l = key ? HOME_LOTS.find((q) => q.key === key) : null;
    return l ? { x: (l.x0 + l.x1) / 2, y: l.z0 - 1.2, level: 0 } : null;
  }

  /** (plan 144 F8a) Out of the clinic's door, on the pavement: where someone downed and not revived wakes. The
   *  arrival's when there's no clinic (God mode took it away). */
  clinicSpot(p: Player): Spot {
    const b = BUILDINGS.find((q) => q.key === CLINIC_KEY);
    if (!b) return this.arrivalFor(p);
    const L = layoutOf(b);
    // (plan 150 phase 7: woken inside, just in from its door — the reception's floor — to step out of it; out on the
    // doorstep if the clinic's storey isn't laid, or that spot's not open)
    const inside = spaceGroundOf(CLINIC_KEY);
    this.wokeAt.set(p.uid, Date.now());
    if (L && inside) {
      const at = { x: L.door.x - L.door.ox * 1.6, y: L.door.z - L.door.oz * 1.6, level: inside.index };
      const open = this.gridFor(p.uid, at.level).nearestOpen(at.x, at.y, 1.2);
      if (open) return { ...open, level: at.level };
    }
    if (L) return { x: L.door.x + L.door.ox * 1.8, y: L.door.z + L.door.oz * 1.8, level: 0 };
    const mx = (b.x0 + b.x1) / 2;
    const mz = (b.z0 + b.z1) / 2;
    const out = { n: [mx, b.z0 - 1.8], s: [mx, b.z1 + 1.8], w: [b.x0 - 1.8, mz], e: [b.x1 + 1.8, mz] }[b.face];
    return { x: out[0], y: out[1], level: 0 };
  }

  /** The world's arrival point (on the home floor). */
  homeSpot(): Spot {
    return { ...this.map.spawn, level: this.home };
  }

  get home(): number {
    return homeOf(this.map);
  }

  // Why someone can't arrive at `at` (a tile centre), walking from `from`; null: they can.
  arrivalProblem(p: Player, at: Spot, from: Spot): string | null {
    const g = this.gridFor(p.uid, at.level);
    if (!levelMap(this.map, at.level)) return "That floor isn't there any more.";
    if (!g.inBounds(Math.floor(at.x), Math.floor(at.y))) return "That's off the map.";
    if (!g.ok(Math.floor(at.x), Math.floor(at.y)) || !g.fits(at.x, at.y)) return "Pick an open floor tile.";
    // from another floor: from where the elevators stop on this one
    if (from.level !== at.level) from = { ...(this.levelEntry(at.level, p.uid) ?? at), level: at.level };
    const area = areaAt(this.levelMap(at.level), at.x, at.y);
    if (area && area.key !== p.area && !this.mayEnter(p, area.key, at.level))
      return `Someone's in ${area.name} with the door shut — try again when it's free.`;
    // (a town building's storey — plan 112: let in as the teleport lets it, its rooms open; its mesh made when first
    // asked, so asked now — plan 113 review)
    if (spaceFloor(at.level)) {
      void this.waySoon(p.uid, at.level, at, at).catch(() => {});
      if (!this.lockedOn(at.level)) return null;
    }
    const start = g.fits(from.x, from.y) ? from : g.nearestOpen(from.x, from.y);
    if (!start) return "Can't get there from here.";
    if (Math.hypot(start.x - at.x, start.y - at.y) < 0.5 || this.wayFor(p.uid, at.level, start, at)?.length)
      return null;
    return "Can't get there — the door is locked.";
  }

  // ── booths ────────────────────────────────────────────────────────────────
  /** `level`: the floor the area's on — where they're going (a teleport's target), not where they stand now */
  mayEnter(p: Player, areaKey: string, level = p.level): boolean {
    // (an admin going through walls: anywhere — shared admin.ts)
    if (p.admin && hasPower(p.powers, "clip")) return true;
    const area = this.areaByKey(areaKey);
    // (plan 149 F5a) the HQ's agency rooms: detectives on duty (an office's owner, admins) — the Lobby open to all
    if (area && this.cases && level === this.home && !this.cases.lets(p, area)) return false;
    // booths, and rooms an owner locked: knock to get in
    if (area?.kind !== "booth" && !this.state.locks.has(areaKey)) return true;
    // your own booth is yours: walk in whoever's talking in it (a project
    // owner's lock still holds)
    if (area?.kind === "booth" && area.ownerId === p.uid && !this.state.locks.has(areaKey)) return true;
    // "someone" never means you: your last session may still be in there
    // (a reload keeps it for RECONNECT_SECONDS) — arrivals checked it before
    // the new one was seated and bounced you to the world's arrival point.
    const inside = [...this.state.players.values()].filter((q) => q.uid !== p.uid && q.area === areaKey && !q.bot);
    return inside.length === 0 || this.state.boothGuests.has(`${areaKey}:${p.uid}`);
  }

  private knock(client: WorldClient, p: Player, areaKey: string) {
    const area = this.areaByKey(areaKey);
    if (!area) return;
    const lastKey = `knock:${areaKey}`;
    const ud = client.userData as ClientData & Record<string, number>;
    if (Date.now() - (ud[lastKey] ?? 0) < 4000) return;
    ud[lastKey] = Date.now();
    for (const c of this.clients) {
      const q = this.state.players.get(c.sessionId);
      if (q && q.area === areaKey) this.send(c, "knock", { from: client.sessionId, fromName: p.name, area: areaKey });
    }
    this.send(client, "toast", { text: `Knocked on ${area.name}. Waiting for someone to let you in…` });
    this.hook("knock", client, p, areaKey);
  }

  private cleanBooths() {
    for (const key of [...this.state.locks.keys()]) {
      if (![...this.state.players.values()].some((q) => q.area === key)) this.state.locks.delete(key);
    }
    for (const key of [...this.state.boothGuests.keys()]) {
      const area = key.split(":")[0];
      const someone = [...this.state.players.values()].some((q) => q.area === area);
      if (!someone) this.state.boothGuests.delete(key);
    }
  }

  // ── hearing ────────────────────────────────────────────────────────────────
  // Hearing isn't symmetric (the stage reaches everyone), so each client gets
  // both lists: whom to subscribe to, and whom its own tracks are allowed for.
  // LiveKit enforces the second one at the SFU (publisher track permissions).
  private hearingPass() {
    const players = [...this.state.players.entries()];
    const heardBy = new Map<string, Set<string>>(); // speaker sid → listener uids
    const next = new Map<string, Set<string>>();
    for (const client of this.clients) {
      const ud = client.userData as ClientData | undefined;
      const me = this.state.players.get(client.sessionId);
      if (!ud || !me || me.bot) continue;
      const hears = new Set<string>();
      const ear = this.earOf(me);
      for (const [sid, other] of players) {
        if (sid === client.sessionId || other.bot) continue;
        const g = hearingGain(this.map, ear, this.earOf(other), ud.hears.has(sid));
        if (g > 0) {
          hears.add(sid);
          if (!heardBy.has(sid)) heardBy.set(sid, new Set());
          heardBy.get(sid)?.add(String(me.uid));
        }
      }
      next.set(client.sessionId, hears);
    }
    for (const client of this.clients) {
      const ud = client.userData as ClientData | undefined;
      const hears = next.get(client.sessionId);
      if (!ud || !hears) continue;
      const by = [...(heardBy.get(client.sessionId) ?? [])].sort();
      const byKey = by.join(",");
      if (!sameSet(hears, ud.hears) || byKey !== ud.heardByKey) {
        ud.hears = hears;
        ud.heardByKey = byKey;
        this.send(client, "hear", { ids: [...hears], heardBy: by });
      }
    }
  }

  // Where someone is, as the phone tells others: their room's name, or the
  // world's in the open, in a booth or in focus mode (those stay discreet).
  whereIs(p: Player): string {
    const area = this.areaByKey(p.area);
    if (!area || area.kind === "booth" || p.status === "dnd") return this.state.name;
    return area.name;
  }

  // ── presence → the API (the phone's contacts show where people are) ───────────
  pushPresence(force = false) {
    if (config.offline) return;
    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.presenceTimer = setTimeout(() => {
      const people: PresenceEntry[] = [...this.state.players.values()]
        .filter((p) => !p.bot)
        .map((p) => {
          const area = this.areaByKey(p.area);
          // Booths and focus mode stay discreet.
          const discreet = area?.kind === "booth" || p.status === "dnd";
          return {
            user_id: p.uid,
            name: p.name,
            area: discreet ? null : p.area || null,
            area_name: discreet ? null : (area?.name ?? null),
            status: p.status,
          };
        });
      const key = JSON.stringify(people);
      if (!force && key === this.lastPresence) return;
      this.lastPresence = key;
      api.presence(people).catch((e) => console.warn("[presence]", e.message));
    }, 500);
  }

  // ── build mode ──────────────────────────────────────────────────────────────
  // ── the map ─────────────────────────────────────────────────────────────────
  // each person's place on a floor (their own locked doors open), made as it's asked; let go on
  // every rebuild (and when the physics world's in)
  private places = new Map<string, Place>();
  /** The per-person maps' sizes (the memory checker's: `room_*` on /metrics). */
  memoryCounts(): { places: number; waiting: number; removed: number; spawns: number; handlers: number } {
    let handlers = 0;
    for (const h of this.handlers.values()) handlers += h.length;
    return {
      places: this.places.size,
      waiting: this.waiting.size,
      removed: this.removedUntil.size,
      spawns: this.mySpawns.size,
      handlers,
    };
  }
  private things: WorldObjectDef[] = [];
  private layoutTimer: ReturnType<typeof setTimeout> | null = null;

  // ── reach (docs/plan/50-the-volume.md E; shared reach.ts): a flat distance made the 3D one ──
  /** Sight between two points of a floor (its coords, heights over it): no wall, floor, locked door
   *  or land between — Jolt's (features/physics.ts sets it); none yet, seen. */
  sight: ((level: number, a: Feet, b: Feet) => boolean) | null = null;
  /** (plan 93 S3) when each of us was last in a fight — fired, shot, hurt (server ms): a car that knocks them
   *  down hurts them only then (F8a) */
  readonly fightAt = new Map<string, number>();
  /** Something solid at a point of a floor (its coords, height over it), a ball `r` round there —
   *  a wall, a floor, a thing (Jolt's; features/physics.ts sets it); none yet, nothing. */
  solidAt: ((level: number, p: Feet, r: number) => boolean) | null = null;
  /** Floor `l` has a floor under `p`: its slab, or the stairs' treads up into its well — Jolt's
   *  (features/physics.ts sets it; shared stairs.ts floorAt asks it). */
  slabUnder: SlabUnder | null = null;
  /** The lifts (features/lifts.ts sets them each tick; features/physics.ts puts them in Jolt —
   *  docs/plan/72 phase 8): each car where it is (shared liftCarBody), and what's in a shaft — a
   *  floor there on every floor it goes through (shared lift.ts shaftAt). */
  liftCars: { key: string; solids: Solid3[]; at: [number, number, number] }[] = [];
  inShaft: ((level: number, p: { x: number; y: number }) => boolean) | null = null;
  /** The room's physics world being built (features/physics.ts); onCreate waits for it. */
  physicsReady: Promise<void> | null = null;
  /** (plan 130) the things of a lot's yard set on the land again (features/house.ts) */
  yardThings: ((level: number) => void) | null = null;
  /** Every floor's navmesh (shared nav: recast — plan 72 phase 7), kept matching the building by
   *  features/physics.ts; the locked doors by key and whose they are. */
  readonly nav = new BuildingNav();
  lockedDoors: ReadonlyMap<string, number | null> = new Map();
  /** The way for someone on a floor (the navmesh; their own locked doors let through): the
   *  waypoints after `from`, null when there's none. */
  wayFor(uid: number | null, level: number, from: Point, to: Point): Point[] | null {
    return this.nav.path(level, from, to, { open: this.doorsOf(uid) }) ?? null;
  }
  /** The same, waiting for a window on the land to be made if it needs one (walk-to). */
  /** A way to `to` from my floor (`waySoon`), and through a town building's door (plan 112): from the land in to a
   *  spot on its ground storey, or out of it to the land — each side its own floor's way, the door between. */
  async wayThrough(
    uid: number | null,
    level: number,
    from: Point,
    to: Point,
    z: { fromZ?: number; toZ?: number } = {},
  ): Promise<Point[] | null> {
    const here = spaceFloor(level);
    const there = level === 0 ? spaceGroundAt(to.x, to.y) : null;
    const b =
      here?.storey === 0 && !this.inPlot(here, to)
        ? BUILDINGS.find((q) => q.key === here.space)
        : there
          ? BUILDINGS.find((q) => q.key === there.space)
          : null;
    const d = b ? layoutOf(b)?.door : null;
    if (!b || !d) return this.waySoon(uid, level, from, to, z);
    // (the doorstep: where the door's line crosses the building's own edge — a church's door is its tower's, out
    // in front, the porch between the land's — plan 113 review)
    const edge = d.ox !== 0 ? { x: d.ox > 0 ? b.x1 : b.x0, y: d.z } : { x: d.x, y: d.oz > 0 ? b.z1 : b.z0 };
    const out = { x: edge.x + d.ox * 0.9, y: edge.y + d.oz * 0.9 };
    const inn = { x: edge.x - d.ox * 0.9, y: edge.y - d.oz * 0.9 };
    const ground = here ?? there;
    if (!ground) return null;
    // (each end of each leg at its own height — the land's out there, the storey's floor in here: a leg's end asked
    // without one snapped to the lowest thing walked on, the boathouse's jetty under its front — plan 113 review)
    const land = (p: Point) => this.groundOf(uid ?? 0, 0, p.x, p.y);
    const legs: [number, Point, Point, { fromZ?: number; toZ?: number }][] = here
      ? [
          [level, from, inn, { fromZ: z.fromZ, toZ: 0 }],
          [0, out, to, { fromZ: land(out), toZ: land(to) }],
        ]
      : [
          [0, from, out, { fromZ: z.fromZ, toZ: land(out) }],
          [ground.index, inn, to, { fromZ: 0, toZ: 0 }],
        ];
    const pts: Point[] = [];
    for (const [l, a, c, h] of legs) {
      const w = await this.waySoon(uid, l, a, c, h);
      if (!w) return null;
      pts.push(...w);
    }
    return pts;
  }
  /** A door locked on this floor (a room an owner shut): its way's to be found, not let in as the land is. */
  lockedOn(level: number): boolean {
    for (const k of this.lockedDoors.keys()) {
      const o = this.state.objects.get(k.slice(k.indexOf(":") + 1));
      if (o && objLevel(fromSchema(o), this.map) === level) return true;
    }
    return false;
  }
  private inPlot(f: { grid: { x0: number; y0: number; w: number; h: number } }, p: Point): boolean {
    const { x0, y0, w, h } = f.grid;
    return p.x >= x0 && p.y >= y0 && p.x <= x0 + w && p.y <= y0 + h;
  }

  waySoon(
    uid: number | null,
    level: number,
    from: Point,
    to: Point,
    z: { fromZ?: number; toZ?: number } = {},
  ): Promise<Point[] | null> {
    return this.nav.pathSoon(level, from, to, { open: this.doorsOf(uid), ...z });
  }
  // (the locked doors someone passes: their own rooms')
  private doorsOf(uid: number | null): string[] {
    return uid == null ? [] : [...this.lockedDoors].filter(([, owner]) => owner === uid).map(([k]) => k);
  }
  /** How far a body's hands are from a thing, `flat` across to `at` (the thing's point each feature
   *  measures to; none: its footprint's nearest): its height out of their band added in, Infinity
   *  through a wall (`sight` false: a door, in its wall). Each feature keeps its own reach. */
  reach3(
    p: { uid: number; x: number; y: number; z: number; level: number },
    o: WorldObjectDef,
    flat: number,
    at?: { x: number; y: number },
    sight = true,
  ): number {
    if (!at) {
      const { w, h } = footprint(o.kind, quarterOf(o));
      at = { x: Math.max(o.x, Math.min(p.x, o.x + w)), y: Math.max(o.y, Math.min(p.y, o.y + h)) };
    }
    const level = objLevel(o, this.map);
    if (level !== p.level) return Number.POSITIVE_INFINITY;
    const base = this.groundOf(p.uid, level, at.x, at.y);
    const [y0, y1] = spanOf(o);
    return this.reachSpot(p, at, flat, base + y0, base + y1, sight);
  }
  /** What a thing at (x, y) of a floor stands on: the land's height out on it, else the floor. */
  groundOf(uid: number, level: number, x: number, y: number): number {
    const g = this.gridFor(uid, level);
    return g.onLand(x, y) ? (g.outside?.height(x, y) ?? 0) : 0;
  }
  /** How far a thing `h` tall standing on the ground at `at` (a floor's coords) is up or down out
   *  of a body's hands' band (0: within it) — a car's door, the shuttle, a desk out on the land. */
  upOff(p: { uid: number; z: number; level: number }, at: { x: number; y: number }, h: number): number {
    const g = this.groundOf(p.uid, p.level, at.x, at.y);
    return offBand(overFloor(p.level, p.z), g, g + h);
  }
  /** The same to a spot spanning [y0, y1] over the floor (no thing of the world's: a seat, a bay,
   *  a vehicle's door). */
  reachSpot(
    p: { x: number; y: number; z: number; level: number },
    at: { x: number; y: number },
    flat: number,
    y0: number,
    y1 = y0,
    sight = true,
  ): number {
    // (heights over the floor: Player.z is the world's)
    const z = overFloor(p.level, p.z);
    const off = offBand(z, y0, y1);
    const out = off ? Math.hypot(flat, off) : flat;
    if (!sight || !this.sight) return out;
    const hand = { x: p.x, y: p.y, z: z + HAND };
    const to = { x: at.x, y: at.y, z: Math.max(y0, Math.min(y1, hand.z)) };
    return this.sight(p.level, hand, to) ? out : Number.POSITIVE_INFINITY;
  }

  /** A floor's questions answered by Jolt (shared physics Place) for someone: features/physics.ts
   *  sets it once the room's world is built (before anyone's in); `clip`, an admin through walls. */
  placeFor: ((uid: number | null, level: number, clip: boolean, things: readonly WorldObjectDef[]) => Place) | null =
    null;
  /** Someone's move on a floor: their place (through walls, `clip`). */
  moveAsk(uid: number, level: number, clip = false): Place {
    return this.placeOf(uid, level, clip);
  }
  /** Someone's place on a floor: through their own locked doors, not others'. */
  gridFor(uid: number | null, level = this.home): Place {
    return this.placeOf(uid, level, false);
  }
  private placeOf(uid: number | null, level: number, clip: boolean): Place {
    const key = `${uid}|${level}|${clip ? 1 : 0}`;
    let g = this.places.get(key);
    if (!g) {
      const lm = this.levelMap(level);
      g = this.placeFor?.(uid, level, clip, this.things) ?? new Place(null, lm, this.things);
      this.places.set(key, g);
    }
    return g;
  }
  /** (the physics world's in, or made again: everyone's places asked anew) */
  forgetPlaces(): void {
    this.places.clear();
    this.grid = this.gridFor(null, this.home);
  }

  // ── the building (shared levels.ts) ─────────────────────────────────────
  /** One floor as a map (the home floor for one that isn't there). */
  levelMap(level: number): MapDef {
    return levelMap(this.map, level) ?? this.map;
  }

  /** The room with this key, on whichever floor it is (keys are the building's). */
  areaByKey(key: string) {
    for (const level of floorsOf(this.map)) {
      const a = this.levelMap(level).areas.find((x) => x.key === key);
      if (a) return a;
    }
    return undefined;
  }

  /** The room someone's in. */
  areaOf(p: { x: number; y: number; level: number }) {
    return areaAt(this.levelMap(p.level), p.x, p.y);
  }

  /** How someone hears and is heard: their floor, and whether they're in a stairwell. */
  earOf(p: Player) {
    return {
      x: p.x,
      y: p.y,
      dnd: p.status === "dnd",
      level: p.level,
      stairs: this.gridFor(p.uid, p.level).onRamp(p.x, p.y),
    };
  }

  /** Someone put somewhere in the building by the server (an elevator ride):
   *  their client snaps there, and the features hear of a floor change. */
  /** Put someone there (on its floor, `z` over it): told (a snap), or carried there as they watch —
   *  a lift's car up its shaft (features/lifts.ts), their own client moving them the same. */
  moveTo(client: WorldClient, p: Player, to: Spot, o: { z?: number; carried?: boolean } = {}) {
    const was = p.level;
    p.level = to.level;
    p.x = to.x;
    p.y = to.y;
    // (no height given: out on the land, the land's — plan 144's arrivals in town; else the floor's)
    p.z = worldZ(
      to.level,
      o.z ?? (this.gridFor(p.uid, to.level).onLand(to.x, to.y) ? this.groundOf(p.uid, to.level, to.x, to.y) : 0),
    );
    p.area = this.areaOf(p)?.key ?? "";
    if (!o.carried) this.send(client, "snap", { x: p.x, y: p.y, z: p.z, level: p.level });
    if (was !== p.level) this.hook("levelChange", client, p, was, p.level);
    if (o.carried) this.hook("carried", client, p);
    this.pushPresence();
  }

  /** Where you come out on a floor from another one: in front of its elevators. */
  levelEntry(level: number, uid: number): { x: number; y: number } | null {
    const g = this.gridFor(uid, level);
    for (const o of this.state.objects.values()) {
      const def = fromSchema(o);
      if (o.kind !== "elevator" || objLevel(def, this.map) !== level) continue;
      const front = liftFront(def, 0.5);
      const at = g.nearestOpen(front.x, front.y, 3);
      if (at) return at;
    }
    const lm = this.levelMap(level);
    return g.fits(lm.spawn.x, lm.spawn.y) ? lm.spawn : g.nearestOpen(lm.spawn.x, lm.spawn.y);
  }

  // The building (docs/plan/72-the-3d-core.md, phase 6): its structure and revision (the truth);
  // `map` its view — floors, rooms, the arrival point — every floor and wall asked of the structure.
  structure!: Structure;
  structRev = 0;

  syncMapState() {
    this.state.structRev = this.structRev;
  }

  /** Why `p` can't build on floor `level` (null: they can): a town building's inside is built by admins only
   *  (docs/plan/112-the-insides.md, F1a — members walk in). */
  spaceWhy(p: { admin?: boolean; uid?: number } | undefined, level: number): string | null {
    const f = this.structure.floors.find((q) => q.index === level);
    if (!f?.space) return null;
    // (plan 130: a home lot's — its owner's, their roommates', admins')
    if (isHomeSpace(f.space)) return lotWhy(this.structure, level, p && { uid: p.uid ?? 0, admin: p.admin });
    return p?.admin ? null : "only admins build inside the town's buildings";
  }

  /** (plan 130) Why a thing can't stand at (x, y) on a home lot's floor: off the lot (null: on it, or not a lot's). */
  lotEdgeWhy(level: number, x: number, y: number): string | null {
    const f = this.structure.floors.find((q) => q.index === level);
    if (!f || !isHomeSpace(f.space)) return null;
    const g = f.grid;
    return x < g.x0 - 0.01 || y < g.y0 - 0.01 || x > g.x0 + g.w + 0.01 || y > g.y0 + g.h + 0.01
      ? "it's off the lot"
      : null;
  }

  /** Why a door or window on the tiles' edges can't go where it is (plan 112, F4a): in a town building's own wall. */
  private shellEdgeWhy(def: WorldObjectDef, level: number): string | null {
    const shell = this.structure.walls.filter((w) => w.floor === level && w.shell);
    if (!shell.length) return null;
    for (const e of openingEdges(def)) {
      const [ax, ay, bx, by] = e.dir === "h" ? [e.x, e.y, e.x + 1, e.y] : [e.x, e.y, e.x, e.y + 1];
      const on = (w: (typeof shell)[number]) => {
        const along = (x: number, y: number) =>
          Math.abs((w.b[0] - w.a[0]) * (y - w.a[1]) - (w.b[1] - w.a[1]) * (x - w.a[0])) < 1e-3 &&
          x >= Math.min(w.a[0], w.b[0]) - 1e-3 &&
          x <= Math.max(w.a[0], w.b[0]) + 1e-3 &&
          y >= Math.min(w.a[1], w.b[1]) - 1e-3 &&
          y <= Math.max(w.a[1], w.b[1]) + 1e-3;
        return along(ax, ay) && along(bx, by);
      };
      if (shell.some(on)) return "the building's own wall";
    }
    return null;
  }

  /** The town's spaces made to match its buildings (plan 112: laid, taken out of the world, put back — shared
   *  structure/spaces.ts): at loading (`boot`: the structure and things set in place, saved) and after a publish
   *  (applied as any edit). The things a newly laid space starts with, added. */
  fixSpaces(objects: WorldObjectDef[], boot = false, turned: ReadonlySet<string> = new Set()): WorldObjectDef[] {
    // (plan 130: a home lot's storeys out of the world while God mode's taken its lot away, back when it's back)
    const lots = lotsFix(this.structure, HOME_LOTS);
    if (lots.length) {
      if (boot) {
        this.structure = applyOps(this.structure, lots);
        setSpaceFloors(this.structure.floors);
      } else this.applyStruct(lots);
    }
    const fix = spacesFix(this.structure);
    let touched = false;
    const put = (t: WorldObjectDef) => {
      touched = true;
      if (!boot) this.state.objects.set(t.id, toSchema(t));
      if (!config.offline) void api.putObject(t).catch((e) => console.warn("[spaces] thing save failed", e.message));
    };
    const drop = (id: string) => {
      touched = true;
      if (!boot) this.state.objects.delete(id);
      if (!config.offline) void api.deleteObject(id).catch(() => {});
    };
    // (the things first, then the structure: laid out again with its walls where they've gone, what hangs on a
    // wall is found on it there — not put back where it was, its save racing the move's — plan 113 review)
    // (a space laid again, its building's door turned to another side: its laid things as they're laid now, the
    // rest of its laid ones gone — plan 113 review)
    for (const r of fix.relaid) {
      const keep = new Set(r.things.map((t) => t.id));
      const laid = (o: WorldObjectDef) => o.id.startsWith(r.prefix ?? `sp-${r.key}-`);
      for (const o of objects) if (laid(o) && !keep.has(o.id)) drop(o.id);
      for (const t of r.things) put(t);
      objects = [...objects.filter((o) => !laid(o)), ...r.things];
      console.log(`[spaces] laid again: ${r.key}${r.prefix ? " (its stairs)" : ""}`);
    }
    const fresh = fix.things.filter((t) => !objects.some((o) => o.id === t.id));
    for (const t of fresh) put(t);
    objects = [...objects, ...fresh];
    // (the things in a space whose building moved: with it)
    const by = new Map(fix.moves.map((m) => [m.level, m]));
    if (by.size)
      objects = objects.map((o) => {
        const m = by.get(objLevel(o, this.map ?? viewOf(this.structure)));
        if (!m) return o;
        const moved = { ...o, x: Math.round((o.x + m.dx) * 1000) / 1000, y: Math.round((o.y + m.dy) * 1000) / 1000 };
        put(moved);
        return moved;
      });
    if (fix.moves.length)
      console.log(`[spaces] moved with their buildings: floors ${fix.moves.map((m) => m.level).join(", ")}`);
    if (fix.ops.length) {
      if (fix.laid.length) console.log(`[spaces] laid ${fix.laid.length}: ${fix.laid.join(", ")}`);
      if (boot) {
        this.structure = applyOps(this.structure, fix.ops);
        setSpaceFloors(this.structure.floors);
        // (saved as any edit is: debounced, with saveStructure's retries — plan 113 review)
        if (!config.offline) {
          if (this.layoutTimer) clearTimeout(this.layoutTimer);
          this.layoutTimer = setTimeout(() => void this.saveStructure(), 1200);
        }
      } else this.applyStruct(fix.ops);
    }
    // (plan 123) what the town's layouts gained since its spaces were laid (an umbrella stand by a door): put in once,
    // the space marked as having it — at loading only
    if (boot) {
      const add = layoutAdditions(this.structure);
      if (add.ops.length) {
        // (plan 150: a layout made by hand for a space laid with the old fits — the clinic's: those go first)
        for (const key of add.fitsGone) {
          const gone = objects.filter((o) => isFitOf(key, o.id));
          for (const o of gone) drop(o.id);
          objects = objects.filter((o) => !isFitOf(key, o.id));
          if (gone.length) console.log(`[spaces] ${key}'s old fits taken away for its layout (${gone.length})`);
        }
        const fresh = add.things.filter((t) => !objects.some((o) => o.id === t.id));
        for (const t of fresh) put(t);
        objects = [...objects, ...fresh];
        this.structure = applyOps(this.structure, add.ops);
        setSpaceFloors(this.structure.floors);
        if (!config.offline) {
          if (this.layoutTimer) clearTimeout(this.layoutTimer);
          this.layoutTimer = setTimeout(() => void this.saveStructure(), 1200);
        }
        console.log(`[spaces] layouts' additions put in: ${add.keys.join(", ")} (${fresh.length} things)`);
      }
    }
    // (a building made furnished or empty in this publish: its furniture laid or taken away — plan 113; after the
    // moves, so what's laid is laid where it stands now and isn't moved again)
    if (turned.size) {
      const f = furnishingsFix(this.structure, objects, turned);
      for (const id of f.drop) drop(id);
      for (const t of f.add) put(t);
      if (f.ops.length) {
        if (boot) this.structure = applyOps(this.structure, f.ops);
        else this.applyStruct(f.ops);
      }
      const gone = new Set(f.drop);
      objects = [...objects.filter((o) => !gone.has(o.id)), ...f.add];
    }
    // (what's walked round and what's solid made again from the things as they are now: a toggle's furniture alone
    // changes no structure — plan 113 review)
    if (!boot && touched) this.rebuildGrid();
    return objects;
  }

  // An edit made as the building it leaves (the structure after it): what turns one into the other,
  // applied as operations — kept, sent to everyone (each applies the same), stored (debounced).
  commitStructure(next: Structure) {
    const ops = diffStructures(this.structure, next);
    if (ops.length) this.applyStruct(ops);
  }
  applyStruct(ops: StructOp[]) {
    this.structure = applyOps(this.structure, ops);
    this.structRev++;
    // (the town's storeys registered from the live structure only — plan 113 review)
    setSpaceFloors(this.structure.floors);
    this.map = viewOf(this.structure);
    this.syncMapState();
    this.broadcast("struct:ops", { rev: this.structRev, ops });
    this.rebuildGrid();
    for (const c of this.clients) {
      const p = this.state.players.get(c.sessionId);
      if (p) p.area = this.areaOf(p)?.key ?? "";
    }
    if (config.offline) return;
    if (this.layoutTimer) clearTimeout(this.layoutTimer);
    this.layoutTimer = setTimeout(() => void this.saveStructure(), 1200);
  }

  // A save that failed for the API's or the network's sake (not refused as invalid) is tried
  // again, later each time (LAYOUT_RETRY_MS), until it goes or a newer edit's save takes over —
  // the structure lives only in this process's memory until then (docs/plan/72-the-3d-core.md phase 1).
  private layoutTries = 0;
  private saveStructure(): Promise<void> {
    this.layoutTimer = null;
    const structure = this.structure;
    return api
      .putStructure(structure)
      .then(() => {
        this.layoutTries = 0;
        this.toBuilders("build:saved", { ok: true, at: Date.now() });
      })
      .catch((e) => {
        console.warn("[structure] save failed", e.message);
        const rejected = e instanceof ApiError && e.status >= 400 && e.status < 500;
        this.toBuilders("build:saved", { ok: false, at: Date.now(), rejected });
        if (rejected) return;
        metrics.inc("layout_save_retries_total");
        const wait = LAYOUT_RETRY_MS[Math.min(this.layoutTries, LAYOUT_RETRY_MS.length - 1)];
        this.layoutTries++;
        // (a newer edit already waiting saves the newer structure: no retry of this one)
        if (this.layoutTimer || this.structure !== structure) return;
        this.layoutTimer = setTimeout(() => void this.saveStructure(), wait);
      });
  }

  // ── the admins (docs/plan/48-the-admin.md) ──
  /** A message to every admin in. */
  toAdmins<K extends keyof ServerMessages>(type: K, msg: ServerMessages[K]) {
    for (const c of this.clients) if (this.state.players.get(c.sessionId)?.admin) this.send(c, type, msg);
  }
  /** Who's removed and till when, to the admins (or one of them, joining). */
  sendRemoved(to?: Client) {
    const now = Date.now();
    for (const [uid, until] of this.removedUntil) if (until <= now) this.removedUntil.delete(uid);
    const list = [...this.removedUntil].map(([uid, until]) => ({ uid, until, name: this.removedName.get(uid) ?? "" }));
    if (to) this.send(to, "admin:removed", { list });
    else this.toAdmins("admin:removed", { list });
  }
  /** What an admin did, kept by the API for the log (never offline). `target`: a person here;
   *  else `what` names it (a room, a car), `targetId` someone not here. */
  adminLog(by: Player, kind: string, target: Player | null, detail = "", what = "", targetId?: number) {
    if (config.offline || !by.uid) return;
    void api
      .adminLog({
        adminId: by.uid,
        kind,
        targetId: target?.uid ?? targetId,
        target: target?.name ?? what,
        detail: detail.slice(0, 200),
      })
      .catch((e) => console.warn("[admin] log", (e as Error).message));
  }

  toBuilders<K extends keyof ServerMessages>(type: K, msg: ServerMessages[K]) {
    for (const c of this.clients) if (this.state.players.get(c.sessionId)?.builder) this.send(c, type, msg);
  }

  // People on a floor that's gone go back to the arrival point. Anyone else stays where they are,
  // whatever's been built round them (no put-back: the user's call, 2026-10-28).
  rescue() {
    for (const c of this.clients) {
      const p = this.state.players.get(c.sessionId);
      if (!p || levelMap(this.map, p.level)) continue;
      Object.assign(p, this.homeSpot());
      p.z = worldZ(p.level, 0);
      this.send(c, "snap", { x: p.x, y: p.y, z: p.z, level: p.level });
    }
  }

  rebuildGrid() {
    const all = [...this.state.objects.values()].map(fromSchema);
    this.reattach(all);
    this.things = all;
    this.forgetPlaces();
  }

  // Doors, windows and hung things fixed to their walls (shared structure/attach.ts: `props.on`,
  // the wall and how far along it): kept right whatever moved — the thing, or a wall's run (the
  // tile tool's edits give walls new ids). A thing whose wall changed is saved with its new `on`.
  private reattach(all: WorldObjectDef[]) {
    for (const [i, o] of all.entries()) {
      if (!attachable(o.kind)) continue;
      const n = withOn(this.structure, o, objLevel(o, this.map));
      if (n === o) continue;
      all[i] = n;
      this.state.objects.set(n.id, toSchema(n));
      if (!config.offline) void api.putObject(n).catch((e) => console.warn("[attach] save failed", e.message));
    }
  }

  private async putObject(client: WorldClient, m: ClientMessages["obj:put"]) {
    const p = this.state.players.get(client.sessionId);
    if (!p?.builder || !isKind(m.kind) || !CATALOG[m.kind as keyof typeof CATALOG]) return;
    const e = entry(m.kind);
    if (!e.buildable) return;
    // (metres and radians as sent — plan 72 phase 5; the build tool still sends whole tiles and
    // quarter turns, and the rules below read the quarter)
    if (![m.x, m.y, m.yaw ?? 0].every(Number.isFinite)) return;
    const rot = quarterOf(m);
    const x = m.x;
    const y = m.y;
    const id = typeof m.id === "string" && m.id ? m.id.slice(0, 64) : `b-${m.kind}-${Date.now().toString(36)}`;
    const existing = this.state.objects.get(id);
    if (existing && existing.kind !== m.kind) return;
    const others = [...this.state.objects.values()].filter((o) => o.id !== id).map(fromSchema);
    if (this.heldByOther(id, p.uid)) {
      this.send(client, "toast", { text: `${this.holderName(id)} is moving that.`, tone: "warn" });
      return;
    }
    // which floor (props.level; none: the home floor), one that's there
    const props0 = { ...(m.props ?? safeJson(existing?.props ?? "{}")) };
    // (a game's state is the game's, never a builder's: kept from the piece as it was — plan 68's
    // chess, darts and claw, features/games68.ts)
    if (m.props) {
      const was = existing ? safeJson(existing.props ?? "{}") : {};
      for (const k of GAME_KEYS) {
        if (k in was) props0[k] = was[k];
        else delete props0[k];
      }
    }
    const level = Number.isInteger(props0.level) ? (props0.level as number) : this.home;
    if (!levelMap(this.map, level)) return;
    // (a town building's inside: admins' — plan 112; and no lift in one)
    const spaceNo =
      this.spaceWhy(p, level) ??
      (existing ? this.spaceWhy(p, objLevel(fromSchema(existing), this.map)) : null) ??
      (m.kind === "elevator" && this.structure.floors.some((f) => f.index === level && f.space)
        ? "no lifts in the town's buildings"
        : null) ??
      this.lotEdgeWhy(level, x, y);
    if (spaceNo) {
      this.send(client, "toast", { text: `Can't put it there: ${spaceNo}.`, tone: "warn" });
      return;
    }
    const lm = this.levelMap(level);
    const sameFloor = onLevel(others, lm);
    let def: WorldObjectDef = {
      id,
      kind: m.kind,
      x,
      y,
      yaw: quarterYaw(rot),
      refId: m.refId ?? existing?.refId ?? null,
      props: cleanProps(m.kind, props0, sameFloor, x, y, rot),
    };
    def = atLevel(def, level, this.map);
    // a thing placed free (plan 72 phase 11.9): its middle and its turn as sent, where it fits
    if (props0.free === true && canBeFree(def.kind)) {
      const r = (v: number) => Math.round(v * 1000) / 1000;
      const yaw = (((m.yaw ?? 0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 0;
      def = {
        ...def,
        x: r(m.x),
        y: r(m.y),
        yaw: Math.round(yaw * 1e5) / 1e5,
        props: { ...(def.props ?? {}), free: true },
      };
      const why = freeFits(def, sameFloor, this.structure, level);
      if (why) {
        this.send(client, "toast", { text: `Can't put it there: ${why}.`, tone: "warn" });
        return;
      }
    } else if (def.props && "free" in def.props && !isOpening(def.kind)) {
      const { free: _f, ...rest } = def.props;
      def = { ...def, props: rest };
    }
    // an elevator's stop up on a mezzanine (plan 72 phase 11): all of it on one, at that height
    if (def.kind === "elevator" && stopOver(def)) {
      const why = stopOnDeckWhy(this.structure, level, liftRect(def), stopOver(def));
      if (why) {
        this.send(client, "toast", { text: `Can't put it there: ${why}.`, tone: "warn" });
        return;
      }
    }
    // an elevator's stop joins the shaft of the stops at the same spot on the
    // other floors (or starts one of its own)
    if (def.kind === "elevator" && !def.props?.shaft) {
      const here = across(this.map, level, this.home, def);
      const same = [...this.state.objects.values()].map(fromSchema).find((o) => {
        if (o.kind !== "elevator" || o.id === def.id) return false;
        const at = across(this.map, objLevel(o, this.map), this.home, o);
        return at.x === here.x && at.y === here.y;
      });
      def.props = { ...(def.props ?? {}), shaft: String(same?.props?.shaft ?? def.id), door: "closed" };
    }
    // a door or window in a wall drawn free (plan 72 phase 11.6): by its wall and how far along it its
    // middle is — placed from there, checked against that wall and what's in it
    const freeOn = isOpening(def.kind) && props0.free === true ? onOf({ props: props0 }) : null;
    if (freeOn) {
      const on = { wall: String(freeOn.wall), at: Math.round(Number(freeOn.at) * 1e4) / 1e4 };
      // (plan 130 phase 8: its own width, height, sill, look, shutters, curtains — checked with it)
      const why = freeOpeningWhy(this.structure, level, { kind: def.kind, props: def.props }, on, sameFloor, def.id);
      const w = this.structure.walls.find((q) => q.id === on.wall);
      if (why || !w) {
        this.send(client, "toast", { text: `Can't put it there: ${why ?? "no wall there"}.`, tone: "warn" });
        return;
      }
      def = {
        ...def,
        ...placeOnWall(w, on.at, { kind: def.kind, props: def.props }),
        props: { ...(def.props ?? {}), free: true, on },
      };
      // (which face is out of doors: its shutters' — plan 130 phase 8)
      if (isWindowKind(def.kind) && def.props) def.props.out = openingOutside(this.structure, level, def);
      const locked = this.lockBreak(p, null, existing ? [fromSchema(existing), def] : [def], level);
      if (locked) {
        this.send(client, "toast", { text: `Can't put it there: ${locked}.`, tone: "warn" });
        return;
      }
    } else if (isOpening(def.kind)) {
      // doors and windows sit in a wall, on edges (a quarter turn even: from the north
      // edge of x, y; odd: from the west edge); never into someone's locked room
      def.yaw = quarterYaw(rot % 2);
      const why =
        this.lockBreak(p, null, existing ? [fromSchema(existing), def] : [def], level) ??
        this.shellEdgeWhy(def, level) ??
        openingBlocker(lm, sameFloor, def, hungOnEdge(sameFloor));
      if (why) {
        this.send(client, "toast", { text: `Can't put it there: ${why}.`, tone: "warn" });
        return;
      }
    }
    if (isOpening(def.kind)) {
      // a door keeps its state (a new one, or a copy, starts open: nobody locks by placing)
      const start = doorStartState(def.kind);
      if (start)
        def.props = { ...(def.props ?? {}), state: existing ? (safeJson(existing.props).state ?? start) : start };
      else if (def.props) delete def.props.state;
    }
    // what it plays stays the server's (a stale copy from the builder's hand, or a copy's)
    def.props = keepPlaying(def.props, existing ? safeJson(existing.props) : null);
    const plot = this.townPlotWhy(def);
    if (plot) {
      this.send(client, "toast", { text: `Can't put it there: ${plot}.`, tone: "warn" });
      return;
    }
    if (!this.placementOk(def, others)) {
      this.send(client, "toast", { text: "That doesn't fit there.", tone: "warn" });
      return;
    }
    const before = existing ? fromSchema(existing) : null;
    // (plan 130: in a lot's yard, off its foundation — on the land, its height under the floor)
    {
      const over = onOf(def) ? 0 : overAt(this.structure, level, thingMiddle(def));
      const { over: _o, ...rest } = def.props ?? {};
      def = { ...def, props: over ? { ...rest, over } : rest };
    }
    // (plan 138: a wardrobe's `u` — who's at it, the room's alone — kept through a builder's edit, never sent by one
    // and never saved)
    const held = typeof before?.props?.u === "string" ? before.props.u : undefined;
    if (def.props && "u" in def.props) {
      const { u: _u, ...rest } = def.props;
      def = { ...def, props: rest };
    }
    // (plan 148 F2: a new door's or window's materials or §, when the Economy's build costs are on)
    if (!existing) {
      const owes = this.builder?.chargeThing(p, def.kind, true);
      if (owes) {
        this.send(client, "toast", { text: `Can't put it there: ${owes}.`, tone: "warn" });
        return;
      }
    }
    const put = config.offline ? def : (await api.putObject(def)).object;
    const saved = held ? { ...put, props: { ...(put.props ?? {}), u: held } } : put;
    this.state.objects.set(id, toSchema(saved));
    if (before) await this.carryTabletops(before, saved);
    this.state.holds.delete(id);
    this.rebuildGrid();
  }

  // Mugs and papers on a desk go where the desk goes.
  async carryTabletops(before: WorldObjectDef, after: WorldObjectDef, skip: Set<string> = new Set()) {
    const all = [...this.state.objects.values()].map(fromSchema);
    for (const t of carried(before, after, all)) {
      if (skip.has(t.id)) continue;
      this.state.objects.set(t.id, toSchema(t));
      if (!config.offline) await api.putObject(t).catch(() => {});
    }
  }

  // ── holding (build mode): one builder's hand at a time ──
  heldByOther(id: string, uid: number): boolean {
    const h = this.state.holds.get(id);
    return !!h && Number(h.split("|")[0]) !== uid;
  }
  holderName(id: string): string {
    return this.state.holds.get(id)?.split("|").slice(1).join("|") || "Someone";
  }

  private async removeObject(client: WorldClient, id: string) {
    const p = this.state.players.get(client.sessionId);
    const o = this.state.objects.get(id);
    if (!p?.builder || !o || !entry(o.kind).buildable) return;
    if (this.heldByOther(id, p.uid)) {
      this.send(client, "toast", { text: `${this.holderName(id)} is moving that.`, tone: "warn" });
      return;
    }
    const locked = this.lockBreak(p, null, [fromSchema(o)]) ?? this.spaceWhy(p, objLevel(fromSchema(o), this.map));
    if (locked) {
      this.send(client, "toast", { text: `${locked}.`, tone: "warn" });
      return;
    }
    // (a column holding up the storey over it stays — the quality pass)
    if (SUPPORT_KINDS.has(o.kind)) {
      const lv = objLevel(fromSchema(o), this.map);
      const all = [...this.state.objects.values()].map(fromSchema);
      const held = columnsHoldWhy(
        this.structure,
        lv,
        columnsOf(all, lv),
        columnsOf(
          all.filter((q) => q.id !== id),
          lv,
        ),
      );
      if (held) {
        this.send(client, "toast", { text: `That column stays: ${held}.`, tone: "warn" });
        return;
      }
    }
    // what sits on it goes with it
    const riders = surfaceRiders(fromSchema(o), [...this.state.objects.values()].map(fromSchema));
    for (const rid of [id, ...riders]) {
      if (!config.offline) await api.deleteObject(rid);
      this.state.objects.delete(rid);
      this.state.holds.delete(rid);
    }
    // (plan 148 F2: a door or window taken out — some of what it cost back)
    this.builder?.chargeThing(p, o.kind, false);
    this.rebuildGrid();
  }

  // Why `p` can't make this change (null: they can): it would open a way into
  // someone else's locked room — its walls, its doors and windows, the room
  // itself. Only its owner holds that key (admins too: an owner's lock is
  // theirs). `next`: the map after; `objs`: things moved, added or taken
  // away (where they were and where they'd go).
  lockBreak(p: { uid: number }, next: MapDef | null, objs: WorldObjectDef[] = [], level = this.home): string | null {
    const lm = this.levelMap(level);
    const all = onLevel([...this.state.objects.values()].map(fromSchema), lm);
    for (const { area, ownerId } of lockedRooms(lm, all)) {
      if (ownerId === p.uid) continue;
      const why = `${area.ownerName ?? "Its owner"} locked ${area.name}`;
      const ring = ringOf(area);
      if (next) {
        const a = next.areas.find((x) => x.key === area.key);
        if (!a || a.ownerId !== area.ownerId || a.x !== area.x || a.y !== area.y || a.w !== area.w || a.h !== area.h)
          return why;
        const nl = levelMap(next, level) ?? next;
        if (ring.some((e) => wallOf(lm, e) !== wallOf(nl, e))) return why;
      }
      const keys = new Set(ring.map(edgeKey));
      for (const o of objs) if (isOpening(o.kind) && openingEdges(o).some((e) => keys.has(edgeKey(e)))) return why;
    }
    return null;
  }

  /** Why a thing on the land (floor 0) can't stand where it is: in a town building's plot — its inside is its own
   *  floors', a thing put there on the land's would stand in the room, a member's too (plan 113 review). */
  townPlotWhy(o: WorldObjectDef): string | null {
    if (objLevel(o, this.map) !== 0) return null;
    const pts: [number, number][] = isFreeThing(o) || isFreeOpening(o) ? [[o.x, o.y]] : [[o.x + 0.5, o.y + 0.5]];
    for (const s of kindSolids(o)) {
      if (s.t === "cyl") pts.push([s.x, s.z]);
      else {
        const c = Math.cos(-s.a);
        const n = Math.sin(-s.a);
        for (const [u, v] of [
          [-s.hx, -s.hz],
          [s.hx, -s.hz],
          [s.hx, s.hz],
          [-s.hx, s.hz],
        ])
          pts.push([s.x + u * c - v * n, s.z + u * n + v * c]);
      }
    }
    // (a hair in from each corner: one by the wall outside, against it, is the land's)
    const inside = pts.some(([x, y]) => {
      const g = spaceGroundAt(x, y);
      if (!g) return false;
      const { x0, y0, w, h } = g.grid;
      return x > x0 + 0.05 && y > y0 + 0.05 && x < x0 + w - 0.05 && y < y0 + h - 0.05;
    });
    return inside ? "that's inside a town building — build on its own floor" : null;
  }

  placementOk(o: WorldObjectDef, others: WorldObjectDef[]): boolean {
    // (one in a wall drawn free: checked against that wall; a thing placed free, against what's round
    // it — putObject)
    if (isFreeOpening(o) || isFreeThing(o)) return true;
    // (a lift's stop on a mezzanine: over the floor's grid — checked against its deck, putObject)
    if (o.kind === "elevator" && stopOver(o)) return true;
    const level = objLevel(o, this.map);
    const bodies = [...this.state.players.values()].filter((q) => q.level === level);
    return canPlace(this.levelMap(level), others, o, bodies);
  }

  // Swap a room's furniture for a template (builders). Persisted object by object.
  private async applyTemplate(client: WorldClient, key: string) {
    const p = this.state.players.get(client.sessionId);
    const t = TEMPLATES.find((x) => x.key === key);
    if (!p?.builder || !t) return;
    const inArea = (o: { x: number; y: number }) => areaAt(this.map, o.x + 0.5, o.y + 0.5)?.key === t.area;
    const remove = [...this.state.objects.values()].filter((o) => replacedByTemplate(o.kind) && inArea(o));
    const keep = [...this.state.objects.values()].filter((o) => !remove.includes(o)).map(fromSchema);
    const bodies = [...this.state.players.values()].filter((q) => areaAt(this.map, q.x, q.y)?.key === t.area);
    if (bodies.some((b) => !this.grid.fits(b.x, b.y))) return;
    const add: WorldObjectDef[] = [];
    for (const o of t.objects) {
      if (!canPlace(this.map, [...keep, ...add], o, bodies)) {
        this.send(client, "toast", {
          text: "Someone's standing where the new furniture goes. Try again in a sec.",
          tone: "warn",
        });
        return;
      }
      add.push(o);
    }
    for (const o of remove) {
      this.state.objects.delete(o.id);
      if (!config.offline) await api.deleteObject(o.id).catch(() => {});
    }
    for (const o of add) {
      const saved = config.offline ? o : (await api.putObject(o).catch(() => ({ object: o }))).object;
      this.state.objects.set(saved.id, toSchema(saved));
    }
    this.rebuildGrid();
    this.broadcastMsg("toast", { text: `${p.name} switched the room to "${t.name}".` });
  }

  // A live phone event from the API (a text, a read, typing…) for whoever of
  // that person's sessions is here; nobody here: dropped (they fetch on open).
  relay(uid: number, event: Record<string, unknown>): boolean {
    let sent = false;
    for (const c of this.clients) {
      if (c.auth?.userId !== uid) continue;
      this.send(c, "phone:live", { event });
      sent = true;
    }
    return sent;
  }
}

export function toSchema(o: WorldObjectDef): WorldObject {
  const w = new WorldObject();
  w.id = o.id;
  w.kind = o.kind;
  w.x = o.x;
  w.y = o.y;
  w.yaw = o.yaw ?? 0;
  w.refId = o.refId ?? 0;
  const props = JSON.stringify(o.props ?? {});
  // (schema 3.0.76 sends a string of exactly 255 bytes as "": a space after it — a car's look with its livery, plan
  // 160, is often about that long)
  w.props = Buffer.byteLength(props) === 255 ? `${props} ` : props;
  return w;
}

// Tabletops sitting on a thing with a surface.
export function surfaceRiders(host: WorldObjectDef, all: WorldObjectDef[]): string[] {
  return carried(host, host, all).map((t) => t.id);
}

// Props from a client, made safe: a valid look (variant), decor that is what it
// says, things on a surface in a real cell at their surface's height, and
// furniture placed now is bare (never split again); the rest passes as before.
export function cleanProps(
  kind: string,
  props: Record<string, unknown>,
  others: WorldObjectDef[],
  x: number,
  y: number,
  rot = 0,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...props };
  // (a flight of steps: as high as it's said to rise, in reason — plan 72 phase 11.8)
  if (kind === "flight") out.rise = flightRise({ props: out });
  // (a lift's stop up on a mezzanine: how high, m — plan 72 phase 11; nothing else's)
  if (kind === "elevator" && out.deck !== undefined) {
    const d = Math.round(Number(out.deck) * 1000) / 1000;
    if (d > 0 && d < STOREY) out.deck = d;
    else delete out.deck;
  } else delete out.deck;
  const n = entry(kind).variants ?? 1;
  if (
    out.variant !== undefined &&
    !(Number.isInteger(out.variant) && (out.variant as number) >= 0 && (out.variant as number) < n)
  )
    delete out.variant;
  if (kind === "decor" || kind === "tabletop" || kind === "frame") {
    const allowed = DECOR[kind] as readonly string[];
    if (!allowed.includes(String(out.d))) out.d = allowed[0];
    const seed = Number(out.seed);
    out.seed = Number.isFinite(seed) && seed >= 0 && seed < 1 ? seed : 0.5;
  }
  // a fabric / paint colour: a hex, on things that take one
  if (
    out.color !== undefined &&
    !(entry(kind).paint && typeof out.color === "string" && /^#[0-9a-f]{6}$/i.test(out.color))
  )
    delete out.color;
  if (entry(kind).onSurface) {
    const def: WorldObjectDef = { id: "", kind, x, y, yaw: quarterYaw(rot), props: out };
    out.c = topCell(def);
    out.z = entry(hostOf(others, def)?.kind ?? "").surface ?? 0;
  }
  if ((SPLIT_KINDS as readonly string[]).includes(kind)) out.split = 1;
  // (plan 130 phase 8) a door's or window's own size: to the centimetre (openingSizeWhy says whether it'll do)
  if (isOpening(kind))
    for (const k of ["ow", "oh", "sill"])
      if (out[k] !== undefined) {
        const v = Number(out[k]);
        if (Number.isFinite(v)) out[k] = Math.round(v * 100) / 100;
        else delete out[k];
      }
  // on a wall: where along it (a quarter-tile shift, 0..3) and how high (steps
  // that keep it on the wall); without wu it's an older save's spot
  // words on it (plan 68): what the sign's face can draw, at most its length; none on anything else
  const max = entry(kind).text;
  if (max) {
    if (out.text !== undefined) out.text = cleanText(out.text, max);
  } else delete out.text;
  if (entry(kind).wall) {
    if (out.wu !== undefined) out.wu = Number.isInteger(out.wu) ? Math.max(0, Math.min(3, out.wu as number)) : 0;
    if (out.wz !== undefined) {
      if (Number.isInteger(out.wz)) out.wz = clampLift(kind, out.wz as number);
      else delete out.wz;
    }
  }
  return out;
}

export function fromSchema(o: WorldObject): WorldObjectDef {
  return { id: o.id, kind: o.kind, x: o.x, y: o.y, yaw: o.yaw, refId: o.refId || null, props: safeJson(o.props) };
}

export function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

// Seat rotation → which way you face when sitting: away from the seat's back.
// A seat is drawn with its back on −y and turned like everything else (90°
// clockwise steps, `Sketch.rp`): rot 0 faces +y (screen down-left = SW),
// 1 faces −x (NW), 2 faces −y (NE), 3 faces +x (SE) — the same turn as wall
// items (rot 3 = on the west wall, facing east). As a facing byte (256 a turn: +y is 64).
export function seatFacing(rot: number): number {
  return SEAT_FACE[rot & 3];
}

// Messages only arrive after onJoin has filled userData.
export function data(client: WorldClient): ClientData {
  if (!client.userData) throw new Error("client not joined");
  return client.userData;
}

function sameSet(a: Set<string>, b: Set<string>) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}
