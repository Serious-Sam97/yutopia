import { ANIM, isSpaceLevel, overFloor, sameStreet, spaceFloor, spaceGroundOf } from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { parkedPose } from "@yutopia/shared/car";
import { nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { bearingOf, de, placeName } from "@yutopia/shared/cases";
import { BACK_ROOM } from "@yutopia/shared/crime";
import { nightness } from "@yutopia/shared/dark";
import { BUILDINGS, STATION, wayAt } from "@yutopia/shared/grounds";
import {
  addStack,
  addWeapon,
  carries,
  count,
  type StackId,
  takeStack,
  takeWeapon,
  WEAPONS,
  type Weapon,
  type WeaponId,
} from "@yutopia/shared/inventory";
import { CITY_ARRIVAL, fmtMoney, rankOf } from "@yutopia/shared/jobs";
import {
  ARMED_CHARGES,
  ARREST,
  arrestShares,
  BACKUP,
  BOOK_ACT_MS,
  BOOK_REACH,
  BOOKING,
  CALL,
  CALL_MS,
  CALL_STOPPED,
  CALLERS,
  type CallEnd,
  CIRCLE_SHIFT_MS,
  CLEAN_BONUS,
  CRIMES,
  type CrimeKind,
  CUFF_MAX_MS,
  CUFF_MS,
  CUFF_REACH,
  callLine,
  callPriority,
  callUnits,
  carRank,
  circleR,
  circleShift,
  DESC_CLOSE,
  DRAG_MS,
  DRAG_REACH,
  DRAG_STIFF,
  DRIFT,
  dispatchLine,
  FIRED_MS,
  FOUND,
  type ForceOn,
  type Found,
  HANDS_MIN_MS,
  inSight,
  jailMs,
  KIT,
  KNEEL_STARS,
  type LawArrest,
  type LawBoard,
  type LawCall,
  type LawEvidence,
  type LawRecord,
  type LawSelf,
  type LawSheet,
  LEAD_LOST,
  LIFE,
  lostAfter,
  MAX_STARS,
  NPC_OFFICERS,
  NPC_OFFICERS_UNDER,
  NPC_WALK_MS,
  OFFENCES,
  OFFICER_RUN,
  OFFICER_SEES,
  OFFICER_WALK,
  type Offence,
  offLadder,
  PAY_A_STAR,
  packLaw,
  plateFor,
  REPEAT_MS,
  REPORT_MS,
  RUN_SPEED,
  rackIssue,
  responsePay,
  SEARCH,
  SEAT_REACH,
  SHOTS_HEARD,
  SHOUT_GIVEUP_MS,
  SHOUT_MS,
  STATUS,
  STRIKES_A_DAY,
  STRIP,
  type StationLine,
  type StatusCode,
  searchAfter,
  sheetCharges,
  starsAfter,
  stationLine,
  TASER,
  tackles,
  UNITS,
  UNITS_ALWAYS_AT,
  UNKNOWN_SUSPECT,
  type UnitLine,
  unitLine,
  unitsFor,
  type Wanted,
  WHEEL_STOPPED,
  witnessReach,
  XP_A_STAR,
} from "@yutopia/shared/law";
import { byteToYaw } from "@yutopia/shared/move";
import { bi } from "@yutopia/shared/say";
import { inStrikeCompound } from "@yutopia/shared/strike/land";
import { dutyLook, inUniform, NPC_OFFICER_LOOK } from "@yutopia/shared/uniform";
import { api, type LawKept } from "../api.ts";
import { config } from "../config.ts";
import { jobText } from "../job-texts.ts";
import { Npc, type Player } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";
import { type LawLife, lawLife } from "./law-life.ts";
import { type LawRoad, lawRoad } from "./law-road.ts";
import { type LawStops, lawStops } from "./law-stop.ts";

// The law and the police (docs/plan/146-police.md). A crime is something the server itself saw happen — its own hit
// (features/arms.ts), its own jack or theft (features/cars.ts), a boot broken into, shots heard — never a client's
// word. Someone has to see it (F2a): a player in sight is asked to report it (R), an NPC phones it in after a few
// seconds (stopped if they're hurt, or the suspect gets to them), an officer who sees it needs no call. Reported: stars
// (shared law.ts CRIMES), a search circle where they were seen; police on duty (players — and under two of them, NPC
// officers: F3a) seeing the suspect move the circle onto them; out of it and unseen long enough, the stars go. The
// arrest (F4a): someone with stars down, tased or with their hands up, cuffed (held 2 s), led, put in a car's back,
// booked at the station's desk — the cell, 30 s a star, guns kept, no fine (F5a). The badge's rules (F7a): an officer
// who downs or tases someone without stars, or hurts an NPC, loses a rank; three in a day, fired for a day.
// What everyone must draw (stars over a head for police, hands up, cuffs, tased, in a cell) is Player.law, one byte;
// the rest goes in private messages ("law", "law:board", "law:saw", "law:call").

/** What the rest of the server asks of the law. */
export interface LawHooks {
  /** a crime by `by`, the server's own sight of it (`at`: where; their spot if not given), against someone (a player's
   *  sid, an NPC's id) */
  crime(
    kind: CrimeKind,
    by: Player,
    o?: {
      at?: { level: number; x: number; y: number };
      sid?: string;
      npc?: string;
      car?: string;
      /** (plan 147) the victim's own report, `ms` on (a clerk's alarm, a townsperson's call once their hands are
       *  down): a witness the suspect beside them can't stop */
      alarm?: { name: string; ms: number };
      /** (plan 170 phase 5) no townsperson phones it in of themselves (their own feature says who does what) */
      quiet?: boolean;
    },
  ): void;
  /** (plan 170 phase 3, F2a) a victim's or a witness's own call, starting now: the phone at their ear `ms`, stopped
   *  as any caller's is (the suspect on them, down — or a gun on them again); false: they can't phone now */
  call?: (
    kind: CrimeKind,
    who: { uid: number; name: string },
    at: { level: number; x: number; y: number },
    caller: { key: string; name: string },
    ms: number,
  ) => boolean;
  /** (plan 170 phase 10) whether a car (its vehicle's id) is on the board as stolen */
  stolen?: (id: string) => boolean;
  /** (plan 170 phase 6) something for the evidence cage (a sack picked up off the ground): its shelf */
  evidence?: (name: string, what: string) => number;
  /** (plan 170) a report filed at once (a silent alarm's): `by` is who's named as its caller */
  filed?: (
    kind: CrimeKind,
    who: { uid: number; name: string },
    at: { level: number; x: number; y: number },
    by: string,
  ) => void;
  /** hands up, cuffed, tased or in a cell: no shots, no taking things in hand */
  bound(sid: string): boolean;
  /** cuffed or in a cell: no wheel */
  noDrive(sid: string): boolean;
  /** cuffed or in a cell: the one car they may get into (the officer's pick, "" none); null when free */
  seatOnly(sid: string): string | null;
  /** a player went down (survival's goDown) / woke at the clinic (awake): wanted and not cuffed — the stars go */
  downed(p: Player): void;
  woke(p: Player): void;
  stars(uid: number): number;
  /** (plan 170 phase 14) wanted by their name (false: not wanted, or as an unknown suspect) */
  named?: (uid: number) => boolean;
  /** (plan 153 F5a) stars off — a change of clothes no officer saw (none seeing them now): false if seen or none */
  ease(p: Player, n: number): boolean;
  /** on police duty (the badge's rules ask) */
  officer(p: Player): boolean;
  /** (plan 169 phase 1; the tests', offline) what's written of someone as it changes; what's read of them when they
   *  come */
  kept?: ((uid: number, k: LawKept) => void) | null;
  keptOf?: ((uid: number) => LawKept | null) | null;
  /** (plan 169 phase 4) the townspeople's offences (features/law-life.ts) */
  life?: LawLife;
  /** (plan 169 phase 7) the traffic stops (features/law-stop.ts) */
  stops?: LawStops;
  /** (plan 169 phase 8) the PIT, the spike strips (features/law-road.ts) */
  road?: LawRoad;
  /** (plan 169 phase 9; the tests') a roadblock laid ahead of a wanted driver, as the units' think would */
  roadblock?: (uid: number) => boolean;
  /** (plan 169 phase 11, F10a) the rank short for a fleet car's wheel (0: fine); a unit sent to a place; a roadblock
   *  where someone stands; the units home */
  carRank?: (p: Player, model: string | undefined) => number;
  sendUnit?: (x: number, y: number, uid?: number) => boolean;
  blockAt?: (x: number, y: number) => boolean;
  standDown?: () => boolean;
  /** (plan 169 phase 5; the tests') an officer's tackle of someone, as the tick lands one */
  tackle?: (officer: Player, to: { sid?: string; npc?: string }) => void;
}

/** One of us the law knows of — by user, so a reconnect keeps it. */
interface Rec {
  uid: number;
  name: string;
  stars: number;
  /** (plan 169 phase 5) broke out of the cuffing: not to be cuffed till then; tore loose of the grip (cuffed, not
   *  led); the next window to tear loose in, its end, the presses in it, the officer holding through it; a gun was
   *  on them when taken; searched, and what was found */
  /** (plan 169 phase 6) wanted since; shot by an officer since (no clean arrest) */
  since?: number;
  unclean?: boolean;
  freeUntil?: number;
  told?: number;
  loose?: boolean;
  tugAt?: number;
  tugUntil?: number;
  tugN?: number;
  tugGrip?: boolean;
  armed?: boolean;
  searched?: boolean;
  found?: Found[];
  /** the circle: its middle and floor, when an officer (or the crime) last put it there */
  cx: number;
  cy: number;
  level: number;
  seenAt: number;
  /** the last of each crime reported on them (a repeat within REPEAT_MS adds nothing) */
  last: Map<CrimeKind, number>;
  hands: boolean;
  handsAt: number;
  /** cuffed by (an officer's sid, a NPC officer's id), since; led by; told to get into a car's back */
  cuffedBy: string;
  cuffedAt: number;
  led: string;
  into: string;
  /** in the cell till then */
  jail: number;
  /** tased till then */
  tased: number;
  /** the taser: darts left, a fresh cartridge in at, the last pull */
  darts: number;
  reloadAt: number;
  pullAt: number;
  /** the badge: strikes today (the day's number), fired till */
  strikes: number;
  strikeDay: number;
  strikeAt: number;
  fired: number;
  /** what was last sent them */
  sent: string;
  sentAt: number;
  /** (plan 152) what they're wanted for (the latest last); the circle's shift off them (re-rolled now and then) */
  charges: CrimeKind[];
  ox: number;
  oy: number;
  shiftAt: number;
  /** (plan 169 phase 2) as last seen: when, where, heading (a unit vector) and how fast; the car they drove ("" on
   *  foot) and what they wore; seen right now; a unit's search spots are laid in the circle from these */
  desc: { car: string; look: string };
  /** (plan 170 phase 12) wanted without a name: the face was covered at it, and nobody's seen it since */
  anon: boolean;
  lastAt: number;
  lastX: number;
  lastY: number;
  hx: number;
  hy: number;
  hv: number;
  seenNow: boolean;
  /** (plan 169 phase 1) kept by the API: read once when they come (`loaded`), what was last written (`kept`); their
   *  bookings this week (the cell's time by them: phase 10) */
  loaded: boolean;
  kept: string;
  priors: number;
  /** (phase 13) the officers (uids) who cuffed, led or seated them this time: an arrest's pay shared */
  helped?: number[];
  /** (phase 11) what the rack signed out to them: theirs to hand back */
  issued?: { id: string; n: number; weapon?: boolean }[];
  /** (plan 152) ordered to their knees (hands up); last booked: by whom, for what */
  ordered: boolean;
  booked: { by: string; charges: CrimeKind[]; stars: number } | null;
  /** (plan 152) where they were half a second ago (an NPC officer reads their pace: running?) and how fast */
  lx: number;
  ly: number;
  pace: number;
  /** (plan 152) their own look, kept while they wear the uniform on duty (F5a) */
  own: string;
}
/** A crime seen, not yet reported: who may still report it */
interface Pending {
  id: string;
  kind: CrimeKind;
  uid: number;
  name: string;
  level: number;
  x: number;
  y: number;
  at: number;
  /** NPCs on the phone: their keys, the call done at */
  callers: { key: string; name: string; until: number }[];
  /** players who saw it (sids): R reports it till `until` */
  saw: Set<string>;
  until: number;
  done: boolean;
  /** (plan 147) the victim's report, due at `at` */
  alarm?: { name: string; at: number; npc?: string };
}
/** An NPC officer (F3a): the law's own, on foot — run by this feature, not the cast's life */
interface Cop {
  /** (plan 169 phase 11) sent to a place by a Lieutenant (till then); stood down by the Chief till */
  sent?: { x: number; y: number; until: number };
  heldUntil?: number;
  npc: Npc;
  post: { level: number; x: number; y: number };
  hp: number;
  downUntil: number;
  /** who they're after (a uid; 0 none), their way there (points on the street), being found, found at */
  target: number;
  pts: { x: number; y: number }[];
  finding: boolean;
  wayAt: number;
  hopAt: number;
  taseAt: number;
  /** cuffing someone (their uid) till then; booked at (cuffed, then taken in) */
  cuffing: { uid: number; until: number } | null;
  bookAt: number;
  /** (plan 169 phase 9) at the wheel of a police car (its vehicle, its object), where it's driving them to; their
   *  sidearm's last round; had their target in sight last think */
  car?: string;
  carObj?: string;
  driveTo?: { x: number; y: number };
  gunAt?: number;
  sawAt?: number;
  /** (plan 152) the shout at their target (its uid, when): the tase only after it, and only if they run or draw */
  shout: { uid: number; at: number } | null;
  /** (plan 152) inside the station (the storey's level) or out on the land (0) */
  level: number;
  /** (plan 152 F3a) the faded walk in: the fade sent at */
  fadeAt: number;
  /** (plan 169 phase 2) searching: whose circle, the spot it's going to look at (the k-th), till when; there, looking
   *  about till; asked someone there */
  search?: { uid: number; x: number; y: number; k: number; until: number; lookUntil: number; said: boolean } | null;
}

const day = (now: number) => Math.floor(now / 86_400_000);
/** (tests) the law's clocks scaled — the calls, the cuffs, the circle's patience, the cell; NPC officers off */
const T = Number(process.env.YUTOPIA_LAW_SCALE) || 1;
/** (plan 169 phase 5) the arrest's own clocks — its windows are for hands on keys: never under half their length */
const TA = Math.max(T, 0.5);
const copsOff = () => process.env.YUTOPIA_LAW_COPS === "0";
/** (grounds.ts STATION) a spot's floor: "inside" — its ground storey as laid in this world */
const lv = (l: number | "inside") => (l === "inside" ? (spaceGroundOf(STATION.key)?.index ?? -999) : l);
const EYE = 1.6;

registerFeature((room: WorldRoom) => {
  const recs = new Map<number, Rec>();
  const pending: Pending[] = [];
  const calls: LawCall[] = [];
  const plates = new Map<
    string,
    { id: string; plate: string; kind: string; x: number; y: number; at: number; seen: number }
  >();
  /** (plan 152) the bookings on record (the MDT's records; the room's memory) */
  const records: LawRecord[] = [];
  /** (phase 12) officers with the patrol car's spotlight on (their sids) */
  const spot = new Set<string>();
  const rankNow = (p: Player) => rankOf(room.jobs?.of(p.uid).find((j) => j.job === "police")?.xp ?? 0);
  /** (plan 169 phase 10) the evidence cage: what was taken at a booking, a shelf each (round the cage's 24) */
  const evidence: LawEvidence[] = [];
  let shelf = 0;
  const shelve = (name: string, what: string) => {
    shelf = (shelf % BOOKING.shelves) + 1;
    evidence.push({ n: shelf, name, what, at: Date.now() });
    staffSay("staff:floor", "cage", { n: shelf });
    if (evidence.length > BOOKING.list) evidence.splice(0, evidence.length - BOOKING.list);
    return shelf;
  };
  const cops: Cop[] = [];
  let seq = 0;
  let boardSent = "";
  let boardAt = 0;
  let thinkAt = 0;
  /** cuffings under way by player officers: the suspect's uid → who, done at */
  const cuffing = new Map<
    number,
    { by: string; until: number; at: number; w: number; n: number; grip?: boolean; winUntil?: number }
  >();

  const rec = (uid: number, name = ""): Rec => {
    let r = recs.get(uid);
    if (!r) {
      r = {
        uid,
        name,
        stars: 0,
        cx: 0,
        cy: 0,
        level: 0,
        seenAt: 0,
        last: new Map(),
        hands: false,
        handsAt: 0,
        cuffedBy: "",
        cuffedAt: 0,
        led: "",
        into: "",
        jail: 0,
        tased: 0,
        darts: TASER.darts,
        reloadAt: 0,
        pullAt: 0,
        strikes: 0,
        strikeDay: 0,
        strikeAt: 0,
        fired: 0,
        sent: "",
        sentAt: 0,
        charges: [],
        ox: 0,
        oy: 0,
        shiftAt: 0,
        ordered: false,
        booked: null,
        desc: { car: "", look: "" },
        anon: false,
        lastAt: 0,
        lastX: 0,
        lastY: 0,
        hx: 0,
        hy: 0,
        hv: 0,
        seenNow: false,
        loaded: false,
        kept: "",
        priors: 0,
        lx: 0,
        ly: 0,
        pace: 0,
        own: "",
      };
      recs.set(uid, r);
    }
    if (name) r.name = name;
    return r;
  };
  const playerOf = (uid: number): Player | undefined => {
    for (const p of room.state.players.values()) if (p.uid === uid && !p.bot) return p;
    return undefined;
  };
  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  /** a toast in both languages (plan 150 F6a) */
  const say = (sid: string, en: string, pt: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(sid);
    if (c) room.send(c, "toast", { ...bi(en, pt), tone });
  };
  const onDuty = (p: Player) => !p.bot && !!room.jobs?.onDuty(p, "police");
  const officers = () => [...room.state.players.values()].filter(onDuty);
  /** exempt from the law: bots, the Strike Park's players, unhurt admins */
  const exempt = (p: Player) =>
    p.bot || !!room.strike?.claims(p.sid) || (p.admin && hasPower(p.powers, "unhurt")) || inStrikeCompound(p.x, p.y);
  const eyes = (level: number, x: number, y: number, z: number) => ({ x, y, z: overFloor(level, z) + EYE });
  const sees = (level: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    room.sight?.(level, a, b) ?? true;
  // ── (plan 169 phase 2) sight is a cone and a memory ──
  /** what they'd be described by, now: the car they drive ("" on foot), what they wear */
  const descOf = (p: Player) => ({
    car: p.busy.startsWith("drive:") ? p.busy.slice(6) : "",
    // (plan 170 phase 12: a covered face is part of it — off, unseen, they're not as described)
    look: p.avatar + (room.crime?.masked?.(p) ? "\x01m" : ""),
  });
  /** the name they're wanted by: their own — or none, the face covered at it */
  const nameOf = (r: Rec) => (r.anon ? UNKNOWN_SUSPECT : r.name);
  /** still as described? (a car left, another taken, a change of clothes: not them, to a unit that isn't close) */
  const asDescribed = (r: Rec, p: Player) => {
    const d = descOf(p);
    return d.car === r.desc.car && d.look === r.desc.look;
  };
  /** seen by this one — an officer (a player: their facing, their torch) or a unit (theirs always lit at night) — as
   *  the cone has it, the ray clear, and known for who they are (as described, or checked close) */
  const spots = (
    r: Rec,
    p: Player,
    o: { x: number; y: number; yaw: number; beam: boolean; eye: { x: number; y: number; z: number } },
  ) =>
    inSight(o, p, night(), o.beam) &&
    sees(p.level, o.eye, eyes(p.level, p.x, p.y, p.z)) &&
    (asDescribed(r, p) || Math.hypot(o.x - p.x, o.y - p.y) <= DESC_CLOSE);
  const officerEye = (o: Player) => ({
    x: o.x,
    y: o.y,
    yaw: byteToYaw(o.yaw),
    // (phase 12: a Sergeant's spotlight from a patrol car's wheel is a beam too)
    beam: !!o.torch || (spot.has(o.sid) && o.busy.startsWith("drive:")),
    eye: eyes(o.level, o.x, o.y, o.z),
  });
  /** seen: the circle on them, the description fresh, the way they're going noted */
  const sighted = (r: Rec, p: Player, now: number) => {
    place(r, p.x, p.y, p.level, now);
    r.seenAt = now;
    r.desc = descOf(p);
    const w = wheelOf(p);
    const v = w ? w.speed : r.pace;
    const yaw = byteToYaw(p.yaw);
    const [hx, hy] = w && w.speed > 0.5 ? [w.v.vx / w.speed, w.v.vz / w.speed] : [Math.cos(yaw), Math.sin(yaw)];
    Object.assign(r, { lastAt: now, lastX: p.x, lastY: p.y, hx, hy, hv: v > 0.6 ? (w ? DRIFT.car : DRIFT.foot) : 0 });
  };
  /** the ground's height under an NPC on its floor (the land's, out on it) */
  const npcZ = (level: number, x: number, y: number, z: number) =>
    (room.gridFor(0, level).onLand(x, y) ? room.groundOf(0, level, x, y) : 0) + z;
  const night = () => nightness(room.state.hour);

  // ── the board (everyone's Jobs app; officers' MDT) ──
  const board = (): LawBoard => {
    const now = Date.now();
    const wanted: Wanted[] = [];
    for (const r of recs.values()) {
      if (r.stars <= 0 || r.jail) continue;
      const p = playerOf(r.uid);
      if (!p) continue;
      wanted.push({
        uid: r.uid,
        sid: p.sid,
        name: nameOf(r),
        stars: r.stars,
        x: Math.round(r.cx),
        y: Math.round(r.cy),
        r: circleR(r.stars),
        level: r.level,
        seen: now - r.seenAt < 2500,
        cuffed: !!r.cuffedBy,
        kneel: kneels(r, p),
        car: !!r.desc?.car,
        charges: [...r.charges],
        priors: r.priors,
      });
    }
    return {
      calls: calls.slice(-20),
      wanted,
      plates: [...plates.values()].filter((q) => now - Math.max(q.at, q.seen) < 15 * 60_000),
      records: records.slice(-30),
      officers: officers().length,
      npcOfficers: cops.length,
      strips: hooks.road?.strips() ?? [],
      evidence: [...evidence],
    };
  };
  const pushBoard = (force = false) => {
    const now = Date.now();
    if (!force && now - boardAt < 1000) return;
    const b = board();
    const s = JSON.stringify(b);
    if (s === boardSent && now - boardAt < 10_000) return;
    boardSent = s;
    boardAt = now;
    // (the plates and the records: officers' alone — the MDT's)
    const open = { ...b, plates: [], records: [], evidence: [] };
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      room.send(c, "law:board", q && onDuty(q) ? b : open);
    }
  };

  // ── a crime reported: stars, the circle, the call ──
  const report = (pd: Pending, by: string) => {
    if (pd.done) return;
    pd.done = true;
    const now = Date.now();
    const r = rec(pd.uid, pd.name);
    if (r.jail) return;
    const lastAt = r.last.get(pd.kind) ?? 0;
    r.last.set(pd.kind, now);
    if (now - lastAt < REPEAT_MS * T && r.stars > 0) return;
    // (plan 170 phase 12, F5a: the face covered at it — a description, no name; bare at any of it, they're named)
    const who = playerOf(pd.uid);
    const covered = !!who && !!room.crime?.masked?.(who);
    const wasNamed = r.stars > 0 && !r.anon;
    if (r.stars <= 0) {
      r.since = now;
      r.unclean = false;
      r.anon = covered;
    } else if (!covered) r.anon = false;
    // (plan 170 phase 14: the police have a name they hadn't — the burner's warning)
    if (!r.anon && !wasNamed) room.crime?.named?.(pd.uid);
    r.stars = starsAfter(r.stars, pd.kind);
    r.charges = [...r.charges.filter((k) => k !== pd.kind), pd.kind].slice(-6);
    // (the circle where it was done — an officer seeing them moves it; plan 152: never centred on them)
    place(r, pd.x, pd.y, pd.level, now);
    r.seenAt = now;
    // (plan 169 phase 2: seen at it — described as they are now; no way they were heading known yet)
    if (who) r.desc = descOf(who);
    Object.assign(r, { lastAt: now, lastX: pd.x, lastY: pd.y, hv: 0 });
    const call: LawCall = {
      id: pd.id,
      kind: pd.kind,
      uid: pd.uid,
      name: nameOf(r),
      stars: r.stars,
      x: Math.round(pd.x),
      y: Math.round(pd.y),
      level: pd.level,
      where: whereIs(pd.x, pd.y),
      at: now,
      by,
      priority: callPriority(pd.kind, r.stars),
      state: "open",
      takers: [],
    };
    calls.push(call);
    if (calls.length > 40) calls.splice(0, calls.length - 40);
    const [we, wp] = call.where.split("\x1f");
    for (const o of officers()) {
      const c = clientOf(o.sid);
      if (c) room.send(c, "law:call", call);
      // (plan 173: the desk texts it to the officers on duty — their phone's record of the call)
      jobText(
        o.uid,
        "desk",
        `${CRIMES[call.kind].name[0]} — ${we ?? ""}. Priority ${call.priority ?? 1}.`,
        `${CRIMES[call.kind].name[1]} — ${wp ?? we ?? ""}. Prioridade ${call.priority ?? 1}.`,
      );
    }
    radio(call);
    sync(pd.uid, true);
    pushBoard(true);
  };
  /** (plan 152 F6a) the dispatcher on the radio of every police car — heard by whoever's near one (officers on duty
   *  hear it as their call already) */
  const radio = (call: LawCall, unit = "") => {
    const [en, pt] =
      (call.state ?? "open") === "open"
        ? dispatchLine(call.kind, call.where, call.stars, call.name)
        : callLine(call, unit, Math.random());
    const cars: { x: number; y: number }[] = [];
    for (const v of room.state.vehicles.values()) if (v.role === "police") cars.push({ x: v.x, y: v.z });
    for (const c of cops) if (c.level === 0) cars.push({ x: c.npc.x, y: c.npc.y });
    if (!cars.length) return;
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      if (!q || onDuty(q) || !sameStreet(q.level, 0)) continue;
      if (cars.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < 14))
        room.send(c, "law:radio", { en, pt, kind: call.kind });
    }
  };
  /** (plan 152) Where a spot is, for a call, in both languages ("en\x1fpt"): by a building (the nearest named, within
   *  30 m of its walls), on a street, else which side of town. */
  const whereIs = (x: number, y: number): string => {
    let best: { name: string; d: number } | null = null;
    for (const b of BUILDINGS) {
      if (!b.name || b.vacant) continue;
      const dx = Math.max(b.x0 - x, 0, x - b.x1);
      const dy = Math.max(b.z0 - y, 0, y - b.z1);
      const d = Math.hypot(dx, dy);
      if (d < 30 && (!best || d < best.d)) best = { name: b.name, d };
    }
    if (best) {
      const [en, pt] = placeName(best.name);
      return `by ${en}\x1fperto ${de(pt)}`;
    }
    const w = wayAt(x, y, 8);
    if (w?.w.name) return `on ${w.w.name}\x1fna ${w.w.name}`;
    const far = Math.hypot(x - CITY_ARRIVAL.x, y - CITY_ARRIVAL.y);
    const [en, pt] = bearingOf(x - CITY_ARRIVAL.x, y - CITY_ARRIVAL.y);
    return far < 120 ? `in town\x1fna cidade` : `${en} of town\x1fa ${pt} da cidade`;
  };
  /** (plan 152) the circle put round (x, y): off its middle by up to a third of its radius, the shift kept a while */
  const place = (r: Rec, x: number, y: number, level: number, now: number) => {
    if (now - r.shiftAt > CIRCLE_SHIFT_MS * T || !r.shiftAt) {
      r.shiftAt = now;
      const a = Math.random() * Math.PI * 2;
      const k = Math.sqrt(Math.random()) * circleShift(Math.max(1, r.stars));
      r.ox = Math.cos(a) * k;
      r.oy = Math.sin(a) * k;
    }
    r.cx = x + r.ox;
    r.cy = y + r.oy;
    r.level = level;
  };
  /** (plan 152) kneeling: hands up (on foot) at 3★ or more, or told to */
  const kneels = (r: Rec, p: Player) =>
    r.hands && !p.busy.startsWith("drive:") && (r.stars >= KNEEL_STARS || r.ordered);

  const hooks: LawHooks = {
    crime(kind, by, o = {}) {
      if (exempt(by)) return;
      const now = Date.now();
      const at = o.at ?? { level: by.level, x: by.x, y: by.y };
      const r = rec(by.uid, by.name);
      if (r.jail) return;
      // (a car taken: its plate on the board — reported or not, its owner knows; F1a)
      if (o.car && (kind === "jack" || kind === "theft")) {
        const v = room.state.vehicles.get(o.car);
        // (plan 170 phase 10: cold plates on it — nothing for the board)
        if (v && !room.crime?.cold(String(v.obj || o.car)))
          plates.set(o.car, {
            id: o.car,
            // (plan 152: the plate on it — its own, or the one made from its car's id, as it's drawn)
            plate: plateFor(String(v.obj || o.car), String(v.plate ?? "")),
            kind: String(v.kind),
            x: Math.round(v.x),
            y: Math.round(v.z),
            at: now,
            seen: 0,
          });
      }
      // (the badge's rules, F7a: an officer hurting, downing or tasing someone with no stars, or any NPC — a strike;
      // a wanted suspect hurt by an officer is the job)
      const victim = o.sid ? room.state.players.get(o.sid) : undefined;
      if (onDuty(by) && (kind === "hurt" || kind === "down" || kind === "shots" || kind === "officer")) {
        // (plan 169 phase 6, F3a: a wanted suspect hurt by an officer is the job — on the ladder; off it — the
        // cuffed, the surrendered, an unarmed one of 1–2★ — a strike; either way the arrest's no longer clean)
        const vr = victim ? recs.get(victim.uid) : undefined;
        if (victim && vr && vr.stars > 0) {
          vr.unclean = true;
          const off = offLadder("gun", forceOn(vr, victim));
          if (off && now - r.strikeAt > REPEAT_MS * T) {
            r.strikeAt = now;
            strike(by, off);
          }
          return;
        }
        // (a shot that hit nobody: a warning — runners near think again, once)
        if (kind === "shots") {
          hooks.life?.warned(by);
          return;
        }
        const sus = o.npc ? hooks.life?.force(o.npc) : null;
        if (sus) {
          const off = offLadder("gun", sus);
          if (off && now - r.strikeAt > REPEAT_MS * T) {
            r.strikeAt = now;
            strike(by, off);
          }
          return;
        }
        // (once for a burst: a strike for downing someone with no stars, or for any NPC hurt)
        if ((kind === "down" || o.npc) && now - r.strikeAt > REPEAT_MS * T) {
          r.strikeAt = now;
          strike(
            by,
            o.npc
              ? ["hurt someone in town", "feriu alguém na cidade"]
              : ["downed someone with no warrant", "derrubou alguém sem mandado"],
          );
        }
        // (plan 169 phase 0: the badge answers with a strike, not with stars — it fell through and made the officer
        // a suspect of their own force)
        return;
      }
      // (a wanted suspect's attacker — not police — is still a crime; an officer's attacker, worse)
      const k: CrimeKind = victim && onDuty(victim) && (kind === "hurt" || kind === "down") ? "officer" : kind;
      // (shots at night are the dark's fight, not a crime: by day, or someone hit)
      if (k === "shots" && night() > 0.5) return;
      // one pending per suspect and kind: more of it while it waits adds nothing
      if (pending.some((q) => !q.done && q.uid === by.uid && q.kind === k)) return;
      // (the shot heard first: its callers already on the phone tell of what came of it — someone hit — not a
      // second call they can't make; by day a down was a ★ short)
      if (k !== "shots") {
        const sh = pending.find((q) => !q.done && q.uid === by.uid && q.kind === "shots" && q.callers.length);
        if (sh) {
          sh.kind = k;
          return;
        }
      }
      const pd: Pending = {
        id: `c${(++seq).toString(36)}`,
        kind: k,
        uid: by.uid,
        name: by.name,
        level: at.level,
        x: at.x,
        y: at.y,
        at: now,
        callers: [],
        saw: new Set(),
        until: now + REPORT_MS * T,
        done: false,
      };
      const heard = k === "shots";
      const reach = heard ? SHOTS_HEARD : witnessReach(night());
      const from = eyes(by.level, by.x, by.y, by.z);
      // an officer who saw it: reported at once
      for (const q of room.state.players.values()) {
        if (q.sid === by.sid || q.bot || q.downAt || !sameStreet(q.level, at.level)) continue;
        const d = Math.hypot(q.x - at.x, q.y - at.y);
        if (d > reach) continue;
        if (!heard && !sees(at.level, eyes(q.level, q.x, q.y, q.z), from)) continue;
        if (onDuty(q)) {
          pending.push(pd);
          report(pd, `Officer ${q.name}\x1fPolicial ${q.name}`);
          return;
        }
        pd.saw.add(q.sid);
      }
      for (const c of cops) {
        if (c.downUntil > now || c.npc.level !== at.level) continue;
        if (Math.hypot(c.npc.x - at.x, c.npc.y - at.y) > OFFICER_SEES) continue;
        if (!sees(at.level, { x: c.npc.x, y: c.npc.y, z: npcZ(c.npc.level, c.npc.x, c.npc.y, 0) + EYE }, from))
          continue;
        pending.push(pd);
        report(pd, `${c.npc.name}\x1f${c.npc.name.replace(/^Officer /, "Policial ")}`);
        return;
      }
      // NPCs who saw (or heard) it: the nearest few pick up a phone
      const lookers = (o.quiet ? [] : (room.npcMind?.lookers(at.level, at.x, at.y, reach) ?? []))
        .filter((n) => n.id !== o.npc)
        .filter((n) => heard || sees(at.level, { x: n.x, y: n.y, z: npcZ(at.level, n.x, n.y, 0) + EYE }, from))
        .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
        .slice(0, CALLERS);
      for (const n of lookers) {
        const ms = (CALL_MS + Math.random() * 2000) * T;
        if (room.npcMind?.phone(n.key, ms)) pd.callers.push({ key: n.key, name: n.name, until: now + ms });
      }
      if (o.alarm) pd.alarm = { name: o.alarm.name, at: now + o.alarm.ms * T, npc: o.npc };
      if (!pd.saw.size && !pd.callers.length && !pd.alarm) return; // (F2a: no witness, no star)
      pd.until = Math.max(pd.until, ...pd.callers.map((c) => c.until + 500), (pd.alarm?.at ?? 0) + 500);
      pending.push(pd);
      for (const sid of pd.saw) {
        const c = clientOf(sid);
        if (c) room.send(c, "law:saw", { id: pd.id, kind: k, name: by.name, until: now + REPORT_MS * T });
      }
    },
    bound(sid) {
      const p = room.state.players.get(sid);
      const r = p ? recs.get(p.uid) : undefined;
      return !!r && (r.hands || !!r.cuffedBy || r.tased > Date.now() || !!r.jail);
    },
    noDrive(sid) {
      const p = room.state.players.get(sid);
      const r = p ? recs.get(p.uid) : undefined;
      return !!r && (!!r.cuffedBy || !!r.jail);
    },
    seatOnly(sid) {
      const p = room.state.players.get(sid);
      const r = p ? recs.get(p.uid) : undefined;
      return r && (r.cuffedBy || r.jail) ? (r.jail ? "" : r.into) : null;
    },
    downed(p) {
      // (plan 147: down — what was hot on them gone)
      room.crime?.lost(p.uid, "down");
      const r = recs.get(p.uid);
      if (r) {
        r.hands = false;
        sync(p.uid);
      }
    },
    woke(p) {
      const r = recs.get(p.uid);
      if (!r || r.stars <= 0 || r.cuffedBy || r.jail) return;
      // (GTA's wasted: woken at the clinic, the police lost them)
      clear(r);
    },
    stars: (uid) => recs.get(uid)?.stars ?? 0,
    named: (uid) => {
      const r = recs.get(uid);
      return !!r && r.stars > 0 && !r.anon;
    },
    ease(p, n) {
      const r = recs.get(p.uid);
      if (!r || r.stars <= 0 || r.cuffedBy || r.jail || Date.now() - r.seenAt < 2500 * T) return false;
      r.stars = Math.max(0, r.stars - n);
      if (r.stars <= 0) clear(r);
      else {
        sync(r.uid, true);
        pushBoard(true);
      }
      return true;
    },
    officer: onDuty,
    evidence: (name, what) => shelve(name, what),
    stolen: (id) => plates.has(id),
  };
  room.law = hooks;
  // (plan 145 F8a) a load taken from its runner: theft — seen as any crime
  if (room.transport)
    room.transport.onStolen = (_from, by) => {
      const p = playerOf(by);
      if (p) hooks.crime("stolen", p);
    };

  // ── (plan 169 phase 3) a call's life: taken (one an officer; two on a priority 3), on scene within CALL.scene of
  // its place, closed by what happened — an arrest (the booking), the suspect gone (their stars out, or nobody on
  // scene in its time). The response paid at the close, by how long each took to get there; "gone" pays nothing. ──
  /** who was on scene of a call, and when (ms) — by the call's id */
  const onScene = new Map<string, Map<number, number>>();
  /** (phase 17) one of the station's people says a line (those by them hear it): the dispatcher, the floor officer,
   *  the desk sergeant */
  const staffSay = (
    id: string,
    k: StationLine,
    v: Record<string, string | number> = {},
    pt?: Record<string, string | number>,
  ) => {
    const n = room.state.npcs.get(id);
    if (!n) return;
    const roll = Math.random();
    const en = stationLine(k, roll, v);
    const p2 = pt ? stationLine(k, roll, pt) : en;
    n.say = `${en[0].slice(0, 110)}\x1f${p2[1].slice(0, 110)}`;
    n.sayAt = Date.now();
  };
  let consoleAt = 0;
  const tellCall = (call: LawCall, unit = "") => {
    // (phase 17: the dispatcher reads it out at the console as it opens and as it closes — one every 3 s)
    if ((call.state === "open" || call.state === "closed") && Date.now() - consoleAt > 3000 * T) {
      consoleAt = Date.now();
      const [we, wp] = call.where.split("\x1f");
      staffSay(
        "staff:radio",
        call.state === "open" ? "console" : "consoleClosed",
        { crime: CRIMES[call.kind].name[0], where: we ?? "", p: call.priority ?? 1 },
        { crime: CRIMES[call.kind].name[1], where: wp ?? we ?? "", p: call.priority ?? 1 },
      );
    }
    for (const o of officers()) {
      const c = clientOf(o.sid);
      if (c) room.send(c, "law:call", call);
    }
    radio(call, unit);
    pushBoard(true);
  };
  const untake = (call: LawCall, uid: number) => {
    const n = call.takers?.length ?? 0;
    call.takers = (call.takers ?? []).filter((t) => t.uid !== uid);
    if (call.takers.length === n) return false;
    // (nobody's: open again — whoever takes it next is paid from their own taking of it)
    if (!call.takers.length) {
      call.state = "open";
      call.takenAt = call.sceneAt = undefined;
    }
    return true;
  };
  const closeCall = (call: LawCall, end: CallEnd, now: number) => {
    if (call.state === "closed") return;
    const there = onScene.get(call.id);
    call.state = "closed";
    call.end = end;
    call.closedAt = now;
    let unit = "";
    for (const t of call.takers ?? []) {
      const at = there?.get(t.uid);
      const o = playerOf(t.uid);
      if (at === undefined || !o) continue;
      unit ||= t.name;
      const pay = responsePay((at - (call.takenAt ?? call.at)) / T, end);
      if (pay <= 0) continue;
      call.pay = Math.max(call.pay ?? 0, pay);
      void room.jobs?.done(o, "police", pay, CALL.xp, `call:${call.id}`);
    }
    onScene.delete(call.id);
    tellCall(call, unit || call.takers?.[0]?.name || "Dispatch");
  };
  const closeCallsOf = (uid: number, end: CallEnd) => {
    const now = Date.now();
    for (const c of calls) if (c.uid === uid && c.state !== "closed") closeCall(c, end, now);
  };
  room.on("law:take", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const call = calls.find((c) => c.id === m?.id);
    if (!me || !onDuty(me) || !call || call.state === "closed") return;
    // (taken already by me: let go of)
    if (untake(call, me.uid)) {
      onScene.get(call.id)?.delete(me.uid);
      return tellCall(call, me.name);
    }
    // (phase 11, F10a: a priority 3 is an Officer's and up)
    if ((call.priority ?? 1) >= 3 && rankNow(me) < KIT.p3)
      return say(
        client.sessionId,
        "Priority 3 calls go to Officers and up. Back them up on foot.",
        "Chamados de prioridade 3 são de Policial para cima. Dê apoio a pé.",
        "warn",
      );
    if ((call.takers?.length ?? 0) >= callUnits(call.priority ?? 1))
      return say(client.sessionId, "That call has its units.", "Essa chamada já tem viaturas.", "warn");
    // (one call an officer: the one they had let go of)
    for (const c of calls)
      if (c !== call && c.state !== "closed" && untake(c, me.uid)) {
        onScene.get(c.id)?.delete(me.uid);
        tellCall(c, me.name);
      }
    call.takers = [...(call.takers ?? []), { uid: me.uid, name: me.name }];
    if (call.state === "open" || !call.state) {
      call.state = "taken";
      call.takenAt = Date.now();
    }
    tellCall(call, me.name);
  });
  const callsTick = (now: number) => {
    for (const call of calls) {
      if (call.state === "closed") continue;
      // (a taker gone, or off duty: theirs no more)
      for (const t of [...(call.takers ?? [])]) {
        const o = playerOf(t.uid);
        if (o && onDuty(o)) continue;
        untake(call, t.uid);
        onScene.get(call.id)?.delete(t.uid);
        tellCall(call, t.name);
      }
      // (an NPC suspect's: closed by features/law-life.ts — what became of them)
      const r = recs.get(call.uid);
      if (!call.npc && (!r || (r.stars <= 0 && !r.jail))) {
        closeCall(call, "gone", now);
        continue;
      }
      for (const t of call.takers ?? []) {
        const o = playerOf(t.uid);
        if (!o || !sameStreet(o.level, call.level) || Math.hypot(o.x - call.x, o.y - call.y) > CALL.scene) continue;
        const there = onScene.get(call.id) ?? new Map<number, number>();
        onScene.set(call.id, there);
        if (there.has(t.uid)) continue;
        there.set(t.uid, now);
        if (call.state !== "scene") {
          call.state = "scene";
          call.sceneAt = now;
          tellCall(call, t.name);
        }
      }
      // (nobody on scene in its time: gone)
      if (!call.npc && call.state !== "scene" && now - call.at > CALL.life * T) closeCall(call, "gone", now);
    }
  };

  const clear = (r: Rec) => {
    r.stars = 0;
    r.anon = false;
    r.last.clear();
    r.charges = [];
    r.ordered = false;
    r.hands = false;
    r.led = "";
    r.into = "";
    sync(r.uid, true);
    pushBoard(true);
  };

  // ── the badge's rules (F7a) ──
  const strike = (p: Player, why: [string, string]) => {
    const now = Date.now();
    const r = rec(p.uid, p.name);
    if (r.strikeDay !== day(now)) {
      r.strikeDay = day(now);
      r.strikes = 0;
    }
    r.strikes++;
    room.jobs?.demote?.(p, "police");
    if (r.strikes >= STRIKES_A_DAY) {
      r.fired = now + FIRED_MS;
      room.jobs?.fire?.(p, "police", r.fired);
      say(
        p.sid,
        `Fired from the police for a day: ${why[0]}, three times today.`,
        `Demitido da polícia por um dia: ${why[1]}, três vezes hoje.`,
        "warn",
      );
    } else
      say(
        p.sid,
        `The badge's rules: you ${why[0]} — a rank lost (${r.strikes}/${STRIKES_A_DAY} today).`,
        `As regras do distintivo: você ${why[1]} — perdeu uma patente (${r.strikes}/${STRIKES_A_DAY} hoje).`,
        "warn",
      );
    sync(p.uid, true);
  };

  // ── what each of us is sent: their own law (private), Player.law (everyone) ──
  const selfOf = (r: Rec, p: Player): LawSelf => {
    const now = Date.now();
    const out = r.stars > 0 && !inCircle(r, p);
    return {
      stars: r.stars,
      circle: r.stars > 0 ? { x: Math.round(r.cx), y: Math.round(r.cy), r: circleR(r.stars) } : null,
      flash: out || now - r.seenAt > searchAfter(r.stars) * T * 0.75,
      hands: r.hands,
      cuffed: !!r.cuffedBy,
      led: r.led,
      jail: r.jail,
      tased: r.tased > now ? r.tased : 0,
      darts: p.held === "taser" ? r.darts : 0,
      fired: r.fired > now ? r.fired : 0,
      strikes: r.strikeDay === day(now) ? r.strikes : 0,
      into: r.into,
      jailLeft: r.jail ? Math.max(0, r.jail - now) : 0,
      firedLeft: r.fired > now ? r.fired - now : 0,
      charges: r.charges,
      booked: r.jail ? r.booked : null,
      kneel: kneels(r, p),
      // (plan 169 phase 2)
      seen: r.stars > 0 && r.seenNow,
      starIn:
        r.stars > 0 && !r.seenNow && !r.cuffedBy
          ? Math.max(
              0,
              Math.round(
                ((out ? lostAfter(r.stars) : searchAfter(r.stars)) *
                  T *
                  (room.crime?.lyingLow?.(p) ? 1 / BACK_ROOM.k : 1) -
                  (now - r.seenAt)) /
                  T,
              ),
            )
          : 0,
      last: r.stars > 0 && !r.seenNow && r.lastAt ? { x: Math.round(r.lastX), y: Math.round(r.lastY) } : null,
      known: r.stars > 0 ? asDescribed(r, p) : true,
      anon: r.stars > 0 && r.anon,
      // (plan 169 phase 5)
      loose: !!r.cuffedBy && !!r.loose,
      searched: !!r.searched,
    };
  };
  // (plan 152: any storey of a building in the circle counts — upstairs is no way out of it)
  const inCircle = (r: Rec, p: Player) =>
    Math.hypot(p.x - r.cx, p.y - r.cy) <= circleR(r.stars) &&
    (sameStreet(p.level, r.level) || p.level === r.level || isSpaceLevel(p.level));
  const sync = (uid: number, now = false) => {
    const r = recs.get(uid);
    const p = playerOf(uid);
    if (!r || !p) return;
    const t = Date.now();
    p.law = packLaw({
      stars: r.stars,
      hands: r.hands,
      cuffed: !!r.cuffedBy,
      tased: r.tased > t,
      jailed: !!r.jail,
      led: !!r.led,
    });
    // (plan 152) on their knees: the body's act (everyone draws it — Player.act, no new field)
    const kn = kneels(r, p);
    if (kn && p.act !== "law-kneel") act(p, "law-kneel", "", 0);
    else if (!kn && p.act === "law-kneel") act(p, "", "", 0);
    const self = selfOf(r, p);
    // (the clocks left change every send: not a change)
    const s = JSON.stringify({ ...self, jailLeft: 0, firedLeft: 0, starIn: self.starIn ? 1 : 0, last: null });
    if (s === r.sent && !now && t - r.sentAt < 5000) return;
    r.sent = s;
    r.sentAt = t;
    const c = clientOf(p.sid);
    if (c) room.send(c, "law", self);
  };

  // ── (plan 152) the acts drawn on a body: Player.act "law-…" (cuffing, leading, guarding a head into a car, dragging
  // out, booking, kneeling), with whom, since — let go after `ms` (0: kept till changed) ──
  const acts = new Map<string, number>();
  const act = (p: Player, what: string, withSid: string, ms: number) => {
    if (!what && !p.act.startsWith("law-")) return;
    if (p.act === what && p.actWith === withSid && (!ms || acts.has(p.sid))) {
      if (ms) acts.set(p.sid, Date.now() + ms);
      return;
    }
    p.act = what;
    p.actAt = what ? Date.now() : 0;
    p.actWith = withSid;
    if (ms && what) acts.set(p.sid, Date.now() + ms);
    else acts.delete(p.sid);
  };
  const actsTick = (now: number) => {
    for (const [sid, until] of acts) {
      if (now < until) continue;
      acts.delete(sid);
      const p = room.state.players.get(sid);
      if (p?.act.startsWith("law-")) act(p, "", "", 0);
    }
  };

  // ── the station: the cell, booking, release ──
  /** (plan 152) where prisoners stand in the cell: spread out (the bunk and the toilet-and-sink along its west wall,
   *  the bench at its back, the gate mid-east — shared fam/police.ts) — each put in goes to the one furthest from the
   *  others there */
  const CELL_SPOTS = (() => {
    const c = STATION.cell;
    return [
      { x: c.x0 + 1.2, y: c.z1 - 0.6 },
      { x: c.x1 - 0.5, y: c.z1 - 0.6 },
      { x: c.x1 - 0.6, y: c.z0 + 1.1 },
      { x: c.x0 + 1.6, y: c.z0 + 1.7 },
    ];
  })();
  const cellSpot = (p: Player) => {
    const level = lv(STATION.cell.level);
    const others = [...room.state.players.values()].filter((q) => q !== p && q.level === level && inCell(q));
    let best = CELL_SPOTS[0];
    let bd = -1;
    for (const s of CELL_SPOTS) {
      const d = Math.min(9, ...others.map((q) => Math.hypot(q.x - s.x, q.y - s.y)));
      if (d > bd) {
        bd = d;
        best = s;
      }
    }
    return { level, x: best.x, y: best.y };
  };
  const inCell = (p: Player) =>
    p.level === lv(STATION.cell.level) &&
    p.x >= STATION.cell.x0 - 0.8 &&
    p.x <= STATION.cell.x1 + 0.8 &&
    p.y >= STATION.cell.z0 - 0.8 &&
    p.y <= STATION.cell.z1 + 0.8;
  const putIn = (p: Player) => {
    const c = clientOf(p.sid);
    if (!c) return;
    // (out of any car first: the seat let go — cars.ts's leave, as if asked)
    room.carSeat?.out(p.sid);
    room.moveTo(c, p, cellSpot(p));
  };
  // (an officer's bookings of one suspect: when — an hour between paid ones)
  const bookedAt = new Map<string, number>();
  const BOOK_AGAIN_MS = 60 * 60_000;
  /** what's true of a suspect: what they were seen at, what the search found */
  const truthOf = (r: Rec): CrimeKind[] => (r.charges.length ? [...r.charges] : (["hurt"] as CrimeKind[]));
  const book = (r: Rec, p: Player, by: string, officer?: Player, ticked?: CrimeKind[] | null) => {
    const n = Math.max(1, r.stars);
    const now = Date.now();
    // (plan 169 phase 10, F9a: 30 s a star and 15 s a prior this week, to 5 min)
    r.jail = now + jailMs(n, r.priors) * T;
    // (plan 147: what was on them hot — taken as evidence; phase 10: counted aloud, onto a shelf of the cage)
    const cash = room.crime?.hotOf(r.uid) ?? 0;
    r.anon = false;
    room.crime?.lost(r.uid, "caught");
    if (cash > 0) {
      const at = shelve(r.name, fmtMoney(cash));
      if (officer)
        say(
          officer.sid,
          `${fmtMoney(cash)} hot, counted into evidence: shelf ${at}.`,
          `${fmtMoney(cash)} quente, contado e guardado como prova: prateleira ${at}.`,
        );
    }
    // (plan 152: on the record — the BUSTED card's charges and officer, the MDT's records; phase 10: the charges
    // the officer ticked that are true — a false one is theirs, a strike)
    const sheet = sheetCharges(officer ? ticked : null, truthOf(r));
    const charges = sheet.stick;
    if (officer && sheet.wrong.length) {
      rec(officer.uid).strikeAt = now;
      strike(officer, [
        `booked ${r.name} on a charge that wasn't true (${CRIMES[sheet.wrong[0]].name[0]})`,
        `fichou ${r.name} por algo que não era verdade (${CRIMES[sheet.wrong[0]].name[1]})`,
      ]);
    }
    r.booked = { by, charges, stars: n };
    records.push({ uid: r.uid, name: r.name, charges, stars: n, by, at: now });
    closeCallsOf(r.uid, "arrest");
    if (records.length > 60) records.splice(0, records.length - 60);
    // (plan 169 phase 1: on the record for good — once, by its op; a prior from now on)
    r.priors++;
    if (!config.offline)
      void api
        .lawRecord({ op: `book:${r.uid}:${now}`, user: r.uid, name: r.name, charges, stars: n, officer: by, at: now })
        .catch((e: unknown) => console.warn(`[law] ${r.uid}'s record: ${String(e)}`));
    r.stars = 0;
    r.last.clear();
    r.charges = [];
    r.ordered = false;
    r.cuffedBy = "";
    r.cuffedAt = 0;
    r.led = "";
    r.into = "";
    r.hands = false;
    r.tased = 0;
    cuffing.delete(r.uid);
    booking.delete(r.uid);
    walking.delete(r.uid);
    putIn(p);
    staffSay("staff:floor", "cellIn", { name: p.name.split(" ")[0] });
    const c = clientOf(p.sid);
    if (c) room.send(c, "law:mug", {});
    if (officer) {
      act(officer, "", "", 0);
      // (the same suspect booked by the same officer again within the hour: booked, not paid — two friends' loop)
      const key = `${officer.uid}|${r.uid}`;
      const again = now - (bookedAt.get(key) ?? 0) < BOOK_AGAIN_MS;
      bookedAt.set(key, now);
      // (plan 169 phase 6: a clean arrest — no shot into them, no strike of the officer's since they were wanted)
      const clean = !r.unclean && rec(officer.uid).strikeAt < (r.since ?? 0);
      const pay = Math.round(PAY_A_STAR * n * (clean ? 1 + CLEAN_BONUS : 1));
      // (phase 13: shared — 60% whoever booked, 40% between those who cuffed, led or seated them)
      const others = (r.helped ?? [])
        .filter((uid) => uid !== officer.uid)
        .map((uid) => playerOf(uid))
        .filter((o): o is Player => !!o && onDuty(o));
      const share = arrestShares(pay, again ? 0 : others.length);
      if (!again) void room.jobs?.done(officer, "police", share.booker, XP_A_STAR * n, `arrest:${p.name}`);
      if (!again)
        for (const o of others) {
          void room.jobs?.done(o, "police", share.each, Math.round((XP_A_STAR * n) / 2), `assist:${p.name}`);
          say(
            o.sid,
            `${p.name} booked by ${officer.name}: your share of the arrest.`,
            `${p.name} fichado por ${officer.name}: sua parte da prisão.`,
          );
        }
      say(
        officer.sid,
        `${p.name} booked: ${n} ★.${clean && !again ? " A clean arrest: +25%." : ""}${again ? " (Booked by you within the hour: no pay.)" : ""}`,
        `${p.name} fichado: ${n} ★.${clean && !again ? " Prisão limpa: +25%." : ""}${again ? " (Fichado por você há menos de uma hora: sem pagamento.)" : ""}`,
      );
      r.unclean = false;
      // (phase 16: the arrest's card)
      const oc = clientOf(officer.sid);
      const card: LawArrest = {
        name: p.name,
        charges,
        stars: n,
        time: jailMs(n, r.priors - 1),
        clean,
        pay: again ? 0 : share.booker,
        shared: again ? 0 : others.length,
        again,
      };
      if (oc) room.send(oc, "law:arrest", card);
    }
    r.helped = [];
    sync(r.uid, true);
    pushBoard(true);
  };
  const release = (r: Rec, p: Player | undefined) => {
    if (p) staffSay("staff:floor", "cellOut", { name: p.name.split(" ")[0] });
    r.jail = 0;
    r.booked = null;
    if (p) {
      const c = clientOf(p.sid);
      if (c) room.moveTo(c, p, { level: 0, x: STATION.door.x, y: STATION.door.z });
    }
    sync(r.uid, true);
  };
  /** (plan 152) the booking act at the desk: the suspect by the height chart, the mugshot, then the cell (uid → who,
   *  done at) */
  const booking = new Map<number, { by: string; until: number; charges?: CrimeKind[] | null }>();
  /** (plan 169 phase 10, F9a) after the photo, the walk: led by the officer to the cell's gate — there, or after
   *  BOOKING.walk, the gate and the lock */
  const walking = new Map<number, { by: string; until: number; charges?: CrimeKind[] | null }>();
  const GATE = { x: STATION.cell.x1, y: (STATION.cell.z0 + STATION.cell.z1) / 2 };

  // ── the suspect's own: hands up (H), a crime seen reported (R) ──
  /** (plan 152) the car someone's at the wheel of, and how fast it's going */
  const wheelOf = (p: Player) => {
    if (!p.busy.startsWith("drive:")) return null;
    const v = room.state.vehicles.get(p.busy.slice(6));
    return v ? { v, speed: Math.hypot(v.vx, v.vz) } : null;
  };
  room.on("law:hands", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot || p.downAt) return;
    const r = rec(p.uid, p.name);
    const up = !!m?.up;
    if (r.cuffedBy || r.jail || up === r.hands) return;
    if (!up && Date.now() - r.handsAt < HANDS_MIN_MS) return;
    // (plan 152 F1a: in a car, the hands on the wheel — only stopped, at the wheel; a passenger's stay down)
    if (up && p.busy.startsWith("ride:")) return;
    const w = wheelOf(p);
    if (up && p.busy.startsWith("drive:") && (!w || w.speed > WHEEL_STOPPED)) return;
    r.hands = up;
    r.handsAt = Date.now();
    if (!up) r.ordered = false;
    if (up && p.gun) r.armed = true;
    if (up) p.gun = "";
    sync(p.uid, true);
  });
  room.on("law:report", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const pd = pending.find((q) => q.id === String(m?.id ?? ""));
    if (!p || !pd || pd.done || !pd.saw.has(client.sessionId) || Date.now() > pd.at + REPORT_MS * T + 2000) return;
    report(pd, p.name);
    say(client.sessionId, "Reported to the police.", "Denunciado à polícia.");
  });
  room.on("law:board", (client) => {
    const q = room.state.players.get(client.sessionId);
    const b = board();
    room.send(client, "law:board", q && onDuty(q) ? b : { ...b, plates: [], records: [], evidence: [] });
  });

  // ── an officer's: the cuffs (held), off; the lead; the car's back; booking ──
  /** a call the law makes of its own (an NPC's offence, a stop) */
  const makeCall = (
    o: Omit<LawCall, "id" | "at" | "where" | "state" | "takers" | "priority">,
    own?: Player,
  ): LawCall => {
    const now = Date.now();
    const call: LawCall = {
      ...o,
      id: `n${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
      at: now,
      where: whereIs(o.x, o.y),
      priority: callPriority(o.kind, o.stars),
      // (an officer's own — a stop: theirs from the start, on scene)
      state: own ? "scene" : "open",
      takers: own ? [{ uid: own.uid, name: own.name }] : [],
      ...(own ? { takenAt: now, sceneAt: now } : {}),
    };
    calls.push(call);
    if (calls.length > 40) calls.splice(0, calls.length - 40);
    tellCall(call);
    return call;
  };
  // ── (plan 169 phase 4, F1a) the townspeople offend (features/law-life.ts): its calls, its bookings ──
  const life = lawLife(room, {
    T,
    onDuty,
    officers,
    whereIs,
    call: (o) => makeCall(o),
    endCall(id, end) {
      const call = calls.find((c) => c.id === id);
      if (call) closeCall(call, end, Date.now());
    },
    booked(name, charges, stars, officer, since, shot, wrong, found) {
      const now = Date.now();
      if (wrong?.length) {
        rec(officer.uid).strikeAt = now;
        strike(officer, [
          `booked ${name} on a charge that wasn't true (${CRIMES[wrong[0]].name[0]})`,
          `fichou ${name} por algo que não era verdade (${CRIMES[wrong[0]].name[1]})`,
        ]);
      }
      // (what the search found on them: into the cage, a shelf)
      if (found?.length) {
        const at = shelve(name, found.map((k) => FOUND[k][0]).join(", "));
        say(
          officer.sid,
          `${found.map((k) => FOUND[k][0]).join(", ")} into evidence: shelf ${at}.`,
          `${found.map((k) => FOUND[k][1]).join(", ")} para as provas: prateleira ${at}.`,
        );
      }
      records.push({ uid: 0, name, charges, stars, by: officer.name, at: now });
      if (records.length > 60) records.splice(0, records.length - 60);
      const clean = !shot && rec(officer.uid).strikeAt < since;
      const pay = Math.round(PAY_A_STAR * stars * (clean ? 1 + CLEAN_BONUS : 1));
      void room.jobs?.done(officer, "police", pay, XP_A_STAR * stars, `arrest:${name}`);
      say(
        officer.sid,
        `${name} booked: ${stars} ★.${clean ? " A clean arrest: +25%." : ""}`,
        `${name} fichado: ${stars} ★.${clean ? " Prisão limpa: +25%." : ""}`,
      );
      pushBoard(true);
    },
    act,
    say,
    night: () => night() > 0.5,
    inside: () => lv("inside"),
    cellAt: (i) => CELL_SPOTS[i % CELL_SPOTS.length],
  });
  hooks.life = life;
  // ── (plan 169 phase 7, F2a) the traffic stop (features/law-stop.ts) ──
  const stops = lawStops(room, {
    T,
    act,
    onDuty,
    officers,
    call: (o, own) => makeCall(o, own),
    endCall(id, end, pay) {
      const call = calls.find((c) => c.id === id);
      if (!call) return;
      if (pay) {
        // (a stop's own pay, not the response's by the minute)
        call.pay = pay.n;
        void room.jobs?.done(pay.officer, "police", pay.n, CALL.xp, `stop:${id}`);
      }
      closeCall(call, end, Date.now());
    },
    cite(name, charges, officer) {
      records.push({ uid: 0, name, charges, stars: 0, by: officer.name, at: Date.now() });
      if (records.length > 60) records.splice(0, records.length - 60);
      pushBoard(true);
    },
    say,
    crime: (kind, by) => hooks.crime(kind, by),
    stars: (uid) => recs.get(uid)?.stars ?? 0,
    hot: (objId) => plates.has(objId),
    plate: (v) => plateFor(String(v.obj || v.id), String(v.plate ?? "")),
    life,
  });
  hooks.stops = stops;
  // ── (plan 169 phase 8, F4a) the PIT and the spike strip (features/law-road.ts) ──
  const road = lawRoad(room, {
    T,
    onDuty,
    officers,
    say,
    wanted: (uid) => {
      const r = recs.get(uid);
      return !!r && r.stars > 0 && !r.cuffedBy && !r.jail;
    },
    life,
    changed: () => pushBoard(true),
    rank: (p) => rankNow(p),
  });
  hooks.road = road;
  /** (plan 169 phase 6) a player suspect as force meets them */
  const forceOn = (r: Rec, q: Player): ForceOn => ({
    stars: r.stars,
    armed: !!q.gun || !!r.armed || r.charges.some((c) => ARMED_CHARGES.includes(c)),
    hands: r.hands,
    cuffed: !!r.cuffedBy,
  });
  const suspectFor = (client: WorldClient, sid: unknown, reach: number) => {
    const me = room.state.players.get(client.sessionId);
    const q = room.state.players.get(String(sid ?? ""));
    if (!me || !q || q === me || !onDuty(me)) return null;
    if (!sameStreet(q.level, me.level) && q.level !== me.level) return null;
    if (Math.hypot(q.x - me.x, q.y - me.y) > reach) return null;
    return { me, q, r: rec(q.uid, q.name) };
  };
  room.on("law:cuff", (client, m) => {
    if (life.take("cuff", client, m ?? {})) return;
    const s = suspectFor(client, m?.sid, CUFF_REACH + 0.4);
    if (!s) return;
    const { me, q, r } = s;
    if (r.cuffedBy || r.jail) return;
    if (q.admin && hasPower(q.powers, "unhurt")) return say(client.sessionId, "Not them.", "Essa pessoa não.", "warn");
    if (r.stars <= 0)
      return say(client.sessionId, "No warrant: they've no stars.", "Sem mandado: não há estrelas.", "warn");
    if (!q.downAt && !r.hands && r.tased <= Date.now())
      return say(
        client.sessionId,
        "They have to be down, tased or have their hands up.",
        "A pessoa precisa estar no chão, imobilizada pelo taser ou com as mãos ao alto.",
        "warn",
      );
    if ((r.freeUntil ?? 0) > Date.now())
      return say(client.sessionId, "They've just broken free.", "A pessoa acabou de se soltar.", "warn");
    if (cuffing.has(q.uid)) return;
    cuffing.set(q.uid, { by: client.sessionId, at: Date.now(), until: Date.now() + CUFF_MS * TA, w: 0, n: 0 });
    // (plan 152: the cuffing act — the officer behind them, their hands taken)
    act(me, "law-cuff", q.sid, CUFF_MS * TA + 600);
  });
  // ── (plan 169 phase 5, F8a) the arrest, played ──
  /** a window opened: told to the suspect (struggle in it) and to the officer (hold through it) */
  const window = (what: "cuff" | "lead", q: Player, officer: string, ms: number) => {
    const c = clientOf(q.sid);
    if (c) room.send(c, "law:window", { what, ms, sid: officer, officer: false });
    const o = clientOf(officer);
    if (o) room.send(o, "law:window", { what, ms, sid: q.sid, officer: true });
  };
  room.on("law:struggle", (client) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r) return;
    const now = Date.now();
    const k = cuffing.get(p.uid);
    if (k && (k.winUntil ?? 0) > now) k.n++;
    else if (r.led && (r.tugUntil ?? 0) > now) r.tugN = (r.tugN ?? 0) + 1;
  });
  room.on("law:grip", (client, m) => {
    const q = room.state.players.get(String(m?.sid ?? ""));
    const r = q ? recs.get(q.uid) : undefined;
    if (!q || !r) return;
    const now = Date.now();
    const k = cuffing.get(q.uid);
    if (k && k.by === client.sessionId && (k.winUntil ?? 0) > now) k.grip = true;
    else if (r.led === client.sessionId && (r.tugUntil ?? 0) > now) r.tugGrip = true;
  });
  /** led: every so long a window to tear loose — two presses in it, the officer not holding through it: loose
   *  (cuffed still, nobody's hand on them) */
  const tugTick = (now: number) => {
    for (const r of recs.values()) {
      if (!r.led || !r.cuffedBy) {
        r.tugAt = 0;
        r.tugUntil = 0;
        continue;
      }
      if (!r.tugAt) r.tugAt = now + ARREST.tug * TA;
      const q = playerOf(r.uid);
      if (!q) continue;
      if (!r.tugUntil && now >= r.tugAt) {
        r.tugUntil = now + ARREST.tugWindow * TA;
        r.tugN = 0;
        r.tugGrip = false;
        window("lead", q, r.led, ARREST.tugWindow * TA);
      }
      if (r.tugUntil && now >= r.tugUntil) {
        r.tugUntil = 0;
        r.tugAt = now + ARREST.tug * TA;
        if ((r.tugN ?? 0) >= ARREST.presses && !r.tugGrip) {
          const o = room.state.players.get(r.led);
          if (o) {
            act(o, "", "", 0);
            say(o.sid, `${q.name} tore loose!`, `${q.name} se soltou!`, "warn");
          }
          r.led = "";
          r.loose = true;
          sync(r.uid, true);
        }
      }
    }
  };
  // "Stop! Police!" — heard 25 m: a wanted player is told; a townsperson at something answers (their temper)
  const orderedAt = new Map<string, number>();
  room.on("law:order", (client) => {
    const me = room.state.players.get(client.sessionId);
    const now = Date.now();
    if (!me || !onDuty(me) || me.downAt || now - (orderedAt.get(me.sid) ?? 0) < ARREST.orderEvery * TA) return;
    orderedAt.set(me.sid, now);
    act(me, "law-order", "", 900);
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      if (!q || !sameStreet(q.level, me.level) || Math.hypot(q.x - me.x, q.y - me.y) > ARREST.order) continue;
      const r = recs.get(q.uid);
      const told = q !== me && !!r && r.stars > 0 && !r.cuffedBy;
      if (told && r) r.told = now;
      room.send(c, "law:shout", { name: me.name, x: Math.round(me.x), y: Math.round(me.y), me: told });
    }
    life.order(me);
  });
  // the search: a cuffed suspect, hands down their sides — what's on them a charge, and for the evidence cage
  const searching = new Map<number, { by: string; until: number }>();
  room.on("law:search", (client, m) => {
    if (life.take("search", client, m ?? {})) return;
    const s = suspectFor(client, m?.sid, ARREST.searchReach + 0.4);
    if (!s || !s.r.cuffedBy || s.r.searched || searching.has(s.q.uid) || s.q.busy.startsWith("ride:")) return;
    searching.set(s.q.uid, { by: client.sessionId, until: Date.now() + ARREST.search * TA });
    act(s.me, "law-search", s.q.sid, ARREST.search * TA + 300);
  });
  const searchTick = (now: number) => {
    for (const [uid, k] of searching) {
      const r = recs.get(uid);
      const q = playerOf(uid);
      const me = room.state.players.get(k.by);
      if (!r || !q || !me || !r.cuffedBy || Math.hypot(q.x - me.x, q.y - me.y) > ARREST.searchReach + 1.2) {
        searching.delete(uid);
        if (me) act(me, "", "", 0);
        continue;
      }
      if (now < k.until) continue;
      searching.delete(uid);
      const found: Found[] = [];
      if (r.armed) found.push("gun");
      if ((room.crime?.hotOf(uid) ?? 0) > 0) found.push("cash");
      r.searched = true;
      r.found = found;
      const armed: CrimeKind = "armed";
      if (r.armed) r.charges = [...r.charges.filter((c) => c !== armed), armed].slice(-6);
      act(me, "", "", 0);
      const c = clientOf(me.sid);
      if (c) room.send(c, "law:found", { sid: q.sid, name: q.name, found });
      sync(uid, true);
    }
  };
  // the tackle: an officer sprinting into a running suspect's back — both down, the suspect stiff the longer
  const moves = new Map<string, { x: number; y: number; at: number; vx: number; vy: number }>();
  const tackledAt = new Map<string, number>();
  const upAt = new Map<string, number>();
  let movesAt = 0;
  const tackle = (o: Player, to: { sid?: string; npc?: string }, now: number) => {
    tackledAt.set(o.sid, now);
    const q = to.sid ? room.state.players.get(to.sid) : undefined;
    const at = q ?? (to.npc ? room.state.npcs.get(to.npc) : undefined);
    if (!at) return;
    const yaw = Math.atan2(at.y - o.y, at.x - o.x);
    o.fellAt = now;
    o.fellYaw = yaw;
    upAt.set(o.sid, now + ARREST.tackleDown * TA);
    if (q) {
      const r = rec(q.uid, q.name);
      q.fellAt = now;
      q.fellYaw = yaw;
      if (q.gun) r.armed = true;
      q.gun = "";
      r.hands = false;
      r.tased = now + ARREST.tackleStiff * TA;
      room.fightAt.set(q.sid, now);
      sync(q.uid, true);
    } else if (to.npc) life.tackled(to.npc, ARREST.tackleStiff * TA);
  };
  hooks.tackle = (officer, to) => tackle(officer, to, Date.now());
  // (plan 170 phase 3) a call of its own — the victim's once they're clear, a customer's from outside the door
  const ownPending = (
    kind: CrimeKind,
    who: { uid: number; name: string },
    at: { level: number; x: number; y: number },
  ) => {
    const now = Date.now();
    const pd: Pending = {
      id: `c${(++seq).toString(36)}`,
      kind,
      uid: who.uid,
      name: who.name,
      level: at.level,
      x: at.x,
      y: at.y,
      at: now,
      callers: [],
      saw: new Set(),
      until: now + REPORT_MS * T,
      done: false,
    };
    return pd;
  };
  hooks.call = (kind, who, at, caller, ms) => {
    if (recs.get(who.uid)?.jail) return false;
    if (!room.npcMind?.phone(caller.key, ms * T, true)) return false;
    const pd = ownPending(kind, who, at);
    pd.callers.push({ key: caller.key, name: caller.name, until: pd.at + ms * T });
    pd.until = pd.at + ms * T + 500;
    pending.push(pd);
    return true;
  };
  hooks.filed = (kind, who, at, by) => {
    if (recs.get(who.uid)?.jail) return;
    const pd = ownPending(kind, who, at);
    pending.push(pd);
    report(pd, by);
  };
  const tackleTick = (now: number) => {
    for (const [sid, t] of upAt) {
      if (now < t) continue;
      upAt.delete(sid);
      const p = room.state.players.get(sid);
      if (p) p.fellAt = 0;
    }
    if (now - movesAt < 200) return;
    const dt = (now - movesAt) / 1000;
    movesAt = now;
    const duty = officers();
    if (!duty.length) {
      moves.clear();
      return;
    }
    for (const p of room.state.players.values()) {
      const m = moves.get(p.sid);
      const jumped = !m || Math.hypot(p.x - m.x, p.y - m.y) > 4;
      moves.set(p.sid, {
        x: p.x,
        y: p.y,
        at: now,
        vx: jumped || !m ? 0 : (p.x - m.x) / dt,
        vy: jumped || !m ? 0 : (p.y - m.y) / dt,
      });
    }
    for (const sid of [...moves.keys()]) if (!room.state.players.has(sid)) moves.delete(sid);
    for (const o of duty) {
      const ov = moves.get(o.sid);
      if (!ov || o.fellAt || o.downAt || o.busy || now - (tackledAt.get(o.sid) ?? 0) < ARREST.tackleEvery * TA)
        continue;
      const v = { x: ov.vx, y: ov.vy };
      let hit: { sid?: string; npc?: string } | null = null;
      for (const q of room.state.players.values()) {
        const r = recs.get(q.uid);
        const qv = moves.get(q.sid);
        if (q === o || !r || r.stars <= 0 || r.cuffedBy || r.jail || !qv || q.busy || q.level !== o.level) continue;
        if (tackles(o, v, q, { x: qv.vx, y: qv.vy })) hit = { sid: q.sid };
      }
      if (!hit)
        for (const s of life.all()) {
          if (s.state !== "run" || s.npc.level !== o.level) continue;
          const a = byteToYaw(s.npc.yaw);
          if (tackles(o, v, s.npc, { x: Math.cos(a) * LIFE.run, y: Math.sin(a) * LIFE.run })) hit = { npc: s.id };
        }
      if (hit) tackle(o, hit, now);
    }
  };
  /** (phase 13) an officer had a hand in this arrest */
  const helped = (r: Rec, sid: string) => {
    const o = room.state.players.get(sid);
    if (!o) return;
    r.helped ??= [];
    if (!r.helped.includes(o.uid)) r.helped.push(o.uid);
  };
  const cuffDone = (r: Rec, q: Player, by: string) => {
    helped(r, by);
    r.cuffedBy = by;
    r.cuffedAt = Date.now();
    r.hands = false;
    r.ordered = false;
    r.tased = 0;
    q.fellAt = 0;
    if (q.gun) r.armed = true;
    r.loose = false;
    r.searched = false;
    r.found = [];
    q.gun = "";
    if (q.downAt) room.survival?.lift?.(q.sid, 30);
    sync(q.uid, true);
    pushBoard(true);
  };
  room.on("law:uncuff", (client, m) => {
    if (life.take("uncuff", client, m ?? {})) return;
    const s = suspectFor(client, m?.sid, 3);
    if (!s || !s.r.cuffedBy) return;
    s.r.cuffedBy = "";
    s.r.led = "";
    s.r.into = "";
    act(s.me, "", "", 0);
    sync(s.q.uid, true);
    pushBoard(true);
  });
  room.on("law:lead", (client, m) => {
    if (life.take("lead", client, m ?? {})) return;
    const s = suspectFor(client, m?.sid, 3);
    if (!s || !s.r.cuffedBy) return;
    s.r.led = s.r.led === client.sessionId ? "" : client.sessionId;
    if (s.r.led) helped(s.r, client.sessionId);
    s.r.into = "";
    if (s.r.led) s.r.loose = false;
    // (plan 152 F2a: the officer's hand on their arm while led)
    act(s.me, s.r.led ? "law-lead" : "", s.r.led ? s.q.sid : "", 0);
    sync(s.q.uid, true);
  });
  room.on("law:seat", (client, m) => {
    if (life.take("seat", client, m ?? {})) return;
    const s = suspectFor(client, m?.sid, 6);
    if (s?.r.cuffedBy) helped(s.r, client.sessionId);
    // (out on the road — a live vehicle — or parked: the car thing itself, its id what car:enter takes)
    const id = String(m?.car ?? "");
    const v = room.state.vehicles.get(id);
    const o = v ? null : room.state.objects.get(id);
    const at = v ? { x: v.x, y: v.z } : o?.kind === "car" ? parkedPose(fromSchema(o)) : null;
    if (!s || !s.r.cuffedBy || !at) return;
    if (Math.hypot(s.me.x - at.x, s.me.y - at.y) > SEAT_REACH + 2) return;
    s.r.led = "";
    s.r.into = id;
    // (plan 152: pushed in, the officer's hand over their head at the door)
    act(s.me, "law-guard", s.q.sid, 2600);
    // (their client gets in, a back seat — cars.ts's own checks; the wheel refused them)
    sync(s.q.uid, true);
  });
  const tickedOf = (m: unknown): CrimeKind[] | null => {
    const c = (m as { charges?: unknown } | null)?.charges;
    return Array.isArray(c) ? (c.filter((k) => typeof k === "string" && k in CRIMES) as CrimeKind[]) : null;
  };
  // (plan 169 phase 10) the booking sheet, asked at the desk: what's true of them, their priors, the time it comes to
  room.on("law:sheet", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    if (!me || !onDuty(me)) return;
    const sid = String(m?.sid ?? "");
    const ours = life.sheet(sid);
    if (ours) {
      const out: LawSheet = { sid, ...ours, priors: 0, cash: 0, time: LIFE.cell * ours.stars };
      return room.send(client, "law:sheet", out);
    }
    const q = room.state.players.get(sid);
    const r = q ? recs.get(q.uid) : undefined;
    if (!q || !r?.cuffedBy) return;
    const n = Math.max(1, r.stars);
    const out: LawSheet = {
      sid,
      name: q.name,
      stars: n,
      priors: r.priors,
      charges: truthOf(r),
      found: r.found ?? [],
      cash: r.searched ? (room.crime?.hotOf(q.uid) ?? 0) : 0,
      time: jailMs(n, r.priors),
    };
    room.send(client, "law:sheet", out);
  });
  room.on("law:book", (client, m) => {
    if (life.take("book", client, m ?? {})) return;
    const me = room.state.players.get(client.sessionId);
    const q = room.state.players.get(String(m?.sid ?? ""));
    if (!me || !q || !onDuty(me)) return;
    const r = recs.get(q.uid);
    if (!r?.cuffedBy || booking.has(r.uid) || walking.has(r.uid)) return;
    const b = STATION.booking;
    const atDesk = me.level === lv(b.level) && Math.hypot(me.x - b.x, me.y - b.z) <= BOOK_REACH;
    // (plan 169 phase 0: no booking from the car at the kerb — out of it, walked in, stood at the desk)
    const near = q.level === me.level && Math.hypot(q.x - me.x, q.y - me.y) <= BOOK_REACH;
    if (!(atDesk && near))
      return say(
        client.sessionId,
        q.busy.startsWith("ride:")
          ? "Out of the car first: walk them in to the desk."
          : "Book them at the station's desk.",
        q.busy.startsWith("ride:")
          ? "Tire a pessoa do carro: leve-a até o balcão."
          : "Fiche a pessoa no balcão da delegacia.",
        "warn",
      );
    // (plan 152: the booking act — the suspect stood at the height chart behind the desk's west end, the officer at
    // the camera; the flash; then the cell)
    booking.set(r.uid, { by: me.sid, until: Date.now() + BOOK_ACT_MS * T, charges: tickedOf(m) });
    r.led = "";
    const c = clientOf(q.sid);
    if (c) room.moveTo(c, q, { level: lv(b.level), x: STATION.x0 + 1.0, y: b.z + 0.4 });
    act(me, "law-book", q.sid, BOOK_ACT_MS * T + 500);
    sync(r.uid, true);
  });
  // ── (plan 152 F1a) the pull-over: a stopped wanted driver dragged out at their door (held: DRAG_MS) ──
  const dragging = new Map<number, { by: string; until: number }>();
  room.on("law:drag", (client, m) => {
    const s = suspectFor(client, m?.sid, DRAG_REACH + 0.4);
    if (!s) return;
    const { me, q, r } = s;
    if (me.busy || r.stars <= 0 || r.cuffedBy || r.jail || dragging.has(q.uid)) return;
    if (q.admin && hasPower(q.powers, "unhurt")) return;
    const w = wheelOf(q);
    if (!w) return;
    if (w.speed > WHEEL_STOPPED)
      return say(client.sessionId, "The car has to be stopped.", "O carro precisa estar parado.", "warn");
    dragging.set(q.uid, { by: me.sid, until: Date.now() + DRAG_MS * T });
    act(me, "law-drag", q.sid, DRAG_MS * T + 900);
  });
  const dragTick = (now: number) => {
    for (const [uid, k] of dragging) {
      const r = recs.get(uid);
      const q = playerOf(uid);
      // (an officer of ours, or an NPC officer)
      const me: { x: number; y: number } | undefined =
        room.state.players.get(k.by) ?? cops.find((c) => c.npc.id === k.by)?.npc;
      const w = q ? wheelOf(q) : null;
      if (
        !r ||
        !q ||
        !me ||
        !w ||
        w.speed > WHEEL_STOPPED + 0.8 ||
        Math.hypot(q.x - me.x, q.y - me.y) > DRAG_REACH + 1
      ) {
        dragging.delete(uid);
        const pl = room.state.players.get(k.by);
        if (pl) act(pl, "", "", 0);
        continue;
      }
      if (now < k.until) continue;
      dragging.delete(uid);
      // (cars.ts's own leave — the seat let go, set down by the door — then on the ground, stiff, to be cuffed)
      room.carSeat?.out(q.sid);
      r.hands = false;
      r.tased = now + DRAG_STIFF;
      q.fellAt = now;
      q.fellYaw = Math.atan2(q.y - me.y, q.x - me.x);
      q.gun = "";
      room.fightAt.set(q.sid, now);
      sync(uid, true);
    }
  };
  const bookingTick = (now: number) => {
    for (const [uid, k] of booking) {
      if (now < k.until) continue;
      booking.delete(uid);
      const r = recs.get(uid);
      const q = playerOf(uid);
      const me = room.state.players.get(k.by);
      if (!(r?.cuffedBy && q && me && onDuty(me))) continue;
      // (the photo taken: now the walk — in the officer's grip to the gate)
      walking.set(uid, { by: k.by, until: now + BOOKING.walk * T, charges: k.charges });
      r.led = me.sid;
      r.loose = false;
      act(me, "law-lead", q.sid, 0);
      say(me.sid, "Photo taken. Walk them to the cell.", "Foto tirada. Leve a pessoa até a cela.");
      sync(uid, true);
    }
    for (const [uid, k] of walking) {
      const r = recs.get(uid);
      const q = playerOf(uid);
      const me = room.state.players.get(k.by);
      if (!r?.cuffedBy || !q) {
        walking.delete(uid);
        continue;
      }
      const there = q.level === lv(STATION.cell.level) && Math.hypot(q.x - GATE.x, q.y - GATE.y) <= BOOKING.gate;
      if (!there && now < k.until) continue;
      walking.delete(uid);
      if (me && onDuty(me)) book(r, q, me.name, me, k.charges);
      else book(r, q, me?.name ?? "");
    }
  };
  // ── (plan 152) "on your knees": a suspect with their hands up told down ──
  room.on("law:kneel", (client, m) => {
    const s = suspectFor(client, m?.sid, 6);
    if (!s || !s.r.hands || s.r.cuffedBy || s.r.stars <= 0) return;
    s.r.ordered = true;
    sync(s.q.uid, true);
    pushBoard(true);
  });

  // ── (plan 169 phase 11, F10a) the gun rack: the sidearm from Officer, the shotgun from Sergeant — a real take
  // and return (E again puts them back); what's the station's goes back off duty ──
  const unissue = (p: Player, r: Rec) => {
    const inv = room.survival?.inventory(p.sid);
    if (!r.issued?.length) return;
    if (inv) {
      for (const it of r.issued) {
        if (it.weapon) takeWeapon(inv, it.id as WeaponId);
        else takeStack(inv, it.id as StackId, Math.min(it.n, count(inv, it.id as StackId)));
      }
      room.survival?.changed(p.sid);
    }
    if (p.gun === "revolver" || p.gun === "shotgun") p.gun = "";
    r.issued = [];
  };
  room.on("law:rack", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !onDuty(p)) return;
    const k = STATION.rack;
    if (p.level !== lv(k.level) || Math.hypot(p.x - k.x, p.y - k.z) > KIT.reach) return;
    const r = rec(p.uid, p.name);
    if (r.issued?.length) {
      unissue(p, r);
      return say(client.sessionId, "Back on the rack.", "De volta ao armeiro.");
    }
    const rank = rankNow(p);
    const want = rackIssue(rank);
    if (!want.length)
      return say(
        client.sessionId,
        "The rack opens to an Officer's badge.",
        "O armeiro abre para o distintivo de Policial.",
        "warn",
      );
    const inv = room.survival?.inventory(client.sessionId);
    if (!inv) return;
    const got: { id: string; n: number; weapon?: boolean }[] = [];
    for (const it of want) {
      if (it.weapon) {
        // (one of a kind: their own stays theirs — not issued, not taken back)
        if (carries(inv, it.id as WeaponId)) continue;
        const mag = WEAPONS[it.id as WeaponId].mag;
        if (addWeapon(inv, { id: it.id as WeaponId, loaded: mag } as Weapon) === null) got.push(it);
      } else {
        const n = addStack(inv, it.id as StackId, it.n);
        if (n > 0) got.push({ id: it.id, n });
      }
    }
    r.issued = got;
    room.survival?.changed(client.sessionId);
    const has = (id: string) => got.some((g) => g.id === id);
    say(
      client.sessionId,
      got.length
        ? `Signed out: ${[has("revolver") && "the sidearm", has("shotgun") && "the shotgun"].filter(Boolean).join(", ") || "rounds"}. Back on the rack off duty.`
        : "No room for it: make space in your case.",
      got.length
        ? `Retirado: ${[has("revolver") && "a pistola", has("shotgun") && "a espingarda"].filter(Boolean).join(", ") || "munição"}. Volta ao armeiro fora de serviço.`
        : "Sem espaço: libere lugar na maleta.",
      got.length ? "info" : "warn",
    );
  });
  // ── (phase 18) an admin's, on duty: an offence laid by them to look at — a townsperson at something (`up`: hands
  // up already), a driver pulled over at once ("stop"), a strip at their feet ("strip"), a roadblock ("block") ──
  room.on("law:lay", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p?.admin || !onDuty(p)) return;
    const kind = String(m?.kind ?? "");
    if (kind === "block") return void hooks.blockAt?.(p.x, p.y);
    if (kind === "strip") {
      const a = byteToYaw(p.yaw);
      return void road.lay(
        p,
        p.x + Math.cos(a) * 2 - Math.sin(a) * (STRIP.len / 2),
        p.y + Math.sin(a) * 2 + Math.cos(a) * (STRIP.len / 2),
        a - Math.PI / 2,
      );
    }
    if (kind === "stop") {
      const s = life.spawn("drunk", p);
      const v = s ? room.state.vehicles.get(s.npc.car) : undefined;
      if (v) stops.begin(p, v);
      return;
    }
    if (!(kind in OFFENCES)) return;
    const s = life.spawn(kind as Offence, p, { x: p.x + 1.4, y: p.y });
    if (s && m?.up) {
      s.state = "up";
      Object.assign(s.npc, { x: p.x + 1.4, y: p.y, level: p.level });
      s.npc.act = "hands";
    }
  });
  // ── (phase 13) radio and backup: a call for backup (a priority 3 for every officer, the nearest unit sent), the
  // status codes on the air ──
  const onAir = (en: string, pt: string, kind: string) => {
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      if (q && onDuty(q)) room.send(c, "law:radio", { en, pt, kind });
    }
  };
  const backups = new Map<string, { by: string; until: number }>();
  const backupAt = new Map<number, number>();
  room.on("law:backup", (client) => {
    const me = room.state.players.get(client.sessionId);
    if (!me || !onDuty(me)) return;
    const now = Date.now();
    if (now - (backupAt.get(me.uid) ?? 0) < BACKUP.every * T)
      return say(client.sessionId, "Backup's already called.", "O apoio já foi chamado.", "warn");
    backupAt.set(me.uid, now);
    const call = makeCall({
      kind: "backup",
      uid: 0,
      npc: `backup:${me.sid}`,
      name: me.name,
      by: me.name,
      stars: 3,
      x: Math.round(me.x),
      y: Math.round(me.y),
      level: me.level,
    } as Parameters<typeof makeCall>[0]);
    backups.set(call.id, { by: me.sid, until: now + BACKUP.life * T });
    if (!me.busy) act(me, "law-radio", "", 1800);
    const sent = hooks.sendUnit?.(me.x, me.y) ?? false;
    say(
      client.sessionId,
      sent ? "Backup called: a unit's on its way." : "Backup called.",
      sent ? "Apoio chamado: uma viatura a caminho." : "Apoio chamado.",
    );
    pushBoard(true);
  });
  room.on("law:status", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const code = String(m?.code ?? "") as StatusCode;
    if (!me || !onDuty(me) || !(code in STATUS)) return;
    const [en, pt] = STATUS[code];
    onAir(en.replace("{name}", me.name), pt.replace("{name}", me.name), "status");
    if (!me.busy) act(me, "law-radio", "", 1500);
    // (code 4: my own call for backup stood down)
    if (code === "code4")
      for (const [id, b] of backups) {
        if (b.by !== me.sid) continue;
        const call = calls.find((c) => c.id === id);
        if (call) closeCall(call, "warned", Date.now());
        backups.delete(id);
      }
  });
  const backupTick = (now: number) => {
    for (const [id, b] of backups) {
      const o = room.state.players.get(b.by);
      if (now < b.until && o && onDuty(o)) continue;
      const call = calls.find((c) => c.id === id);
      if (call) closeCall(call, "gone", now);
      backups.delete(id);
    }
  };
  // (phase 12) the spotlight: a Sergeant's, at a patrol car's wheel — sight down its beam at night as by day
  room.on("law:spot", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !onDuty(p)) return;
    const v = p.busy.startsWith("drive:") ? room.state.vehicles.get(p.busy.slice(6)) : undefined;
    if (v?.role !== "police") return;
    if (rankNow(p) < KIT.spotlight)
      return say(client.sessionId, "The spotlight is a Sergeant's.", "O holofote é de Sargento.", "warn");
    if (m?.on) spot.add(p.sid);
    else spot.delete(p.sid);
    room.send(client, "law:spot", { on: spot.has(p.sid) });
  });
  // (F10a: the fleet by rank — the SUV a Sergeant's, the van a Lieutenant's; cars.ts asks)
  hooks.carRank = (p, model) => (p.admin || rankNow(p) >= carRank(model) ? 0 : carRank(model));
  // (F10a, Lieutenant) a unit sent to a call: the nearest NPC unit with nobody to go after walks (or drives) there
  room.on("law:send", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const call = calls.find((c) => c.id === m?.id);
    if (!me || !onDuty(me) || !call || call.state === "closed") return;
    if (rankNow(me) < KIT.send)
      return say(client.sessionId, "Sending a unit is a Lieutenant's.", "Mandar uma viatura é de Tenente.", "warn");
    const ok = hooks.sendUnit?.(call.x, call.y, call.uid) ?? false;
    say(
      client.sessionId,
      ok ? `A unit's on its way ${call.where.split("\x1f")[0]}.` : "No unit free.",
      ok ? `Uma viatura a caminho ${call.where.split("\x1f")[1] ?? ""}.` : "Nenhuma viatura livre.",
      ok ? "info" : "warn",
    );
  });
  // (F10a, Chief) orders to the units: block here (a roadblock across the lane where I stand), stand down (home)
  room.on("law:units", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    if (!me || !onDuty(me)) return;
    if (rankNow(me) < KIT.orders)
      return say(
        client.sessionId,
        "Orders to the units are the Chief's.",
        "Ordens às viaturas são do Delegado.",
        "warn",
      );
    const ok = m?.order === "block" ? (hooks.blockAt?.(me.x, me.y) ?? false) : (hooks.standDown?.() ?? false);
    say(
      client.sessionId,
      m?.order === "block"
        ? ok
          ? "Roadblock going up here."
          : "No road here, or no cars free."
        : "Units standing down.",
      m?.order === "block"
        ? ok
          ? "Barreira sendo montada aqui."
          : "Sem pista aqui, ou sem carros livres."
        : "Viaturas recolhendo.",
      ok || m?.order !== "block" ? "info" : "warn",
    );
  });

  // ── the taser (F6a): from the station's locker on duty, aimed and pulled ──
  room.on("law:kit", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !onDuty(p)) return;
    const l = STATION.locker;
    if (p.level !== lv(l.level) || Math.hypot(p.x - l.x, p.y - l.z) > 2.6) return;
    p.held = "taser";
    p.heldAt = Date.now();
    const r = rec(p.uid, p.name);
    r.darts = TASER.darts;
    sync(p.uid, true);
    say(
      client.sessionId,
      "The taser: aim (right button), pull (left). Two cartridges.",
      "O taser: mire (botão direito), dispare (esquerdo). Dois cartuchos.",
    );
  });
  room.on("law:reload", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.held !== "taser") return;
    const r = rec(p.uid, p.name);
    if (r.darts >= TASER.darts) return;
    r.reloadAt = Date.now() + TASER.reload;
    sync(p.uid, true);
  });
  /** the nearest body along a ray within the taser's reach and cone: a player's or an NPC's */
  const along = (
    level: number,
    o: { x: number; y: number; z: number },
    d: { x: number; y: number; z: number },
    skip: string,
  ) => {
    let best: { t: number; sid?: string; npc?: string; x: number; y: number; z: number } | null = null;
    const test = (x: number, y: number, z: number, id: { sid?: string; npc?: string }) => {
      const t = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z;
      if (t < 0.3 || t > TASER.range) return;
      const px = o.x + d.x * t;
      const py = o.y + d.y * t;
      const pz = o.z + d.z * t;
      const off = Math.hypot(px - x, py - y, (pz - z) * 0.6);
      if (off > 0.45 + t * TASER.cone) return;
      if (!best || t < best.t) best = { t, ...id, x: px, y: py, z: pz };
    };
    for (const q of room.state.players.values()) {
      if (q.sid === skip || q.downAt || q.hp <= 0 || !sameStreet(q.level, level)) continue;
      if (q.busy.startsWith("ride:") || q.busy.startsWith("drive:") || room.strike?.claims(q.sid)) continue;
      test(q.x, q.y, overFloor(q.level, q.z) + 1.0, { sid: q.sid });
    }
    for (const n of room.state.npcs.values()) {
      if (n.level !== level || n.car || !room.npcShots.some((s) => s.hittable(n.id))) continue;
      test(n.x, n.y, npcZ(n.level, n.x, n.y, n.z) + 1.0, { npc: n.id });
    }
    return best as { t: number; sid?: string; npc?: string; x: number; y: number; z: number } | null;
  };
  const tase = (
    by: { sid: string; x: number; y: number; level: number; name: string },
    o: { x: number; y: number; z: number },
    yaw: number,
    pitch: number,
    officer: Player | null,
    /** (an NPC officer's dart: it counts on the one they chased alone — a bystander in the way isn't dropped) */
    only?: string,
  ) => {
    const now = Date.now();
    const d = { x: Math.cos(pitch) * Math.cos(yaw), y: Math.cos(pitch) * Math.sin(yaw), z: Math.sin(pitch) };
    const hit0 = along(by.level, o, d, by.sid);
    const hit = only !== undefined && hit0 && hit0.sid !== only ? null : hit0;
    let at = { x: o.x + d.x * TASER.range, y: o.y + d.y * TASER.range, z: o.z + d.z * TASER.range };
    let who = "";
    if (hit && sees(by.level, o, { x: hit.x, y: hit.y, z: hit.z })) {
      at = { x: hit.x, y: hit.y, z: hit.z };
      if (hit.sid) {
        const q = room.state.players.get(hit.sid);
        if (q && !(q.admin && hasPower(q.powers, "unhurt"))) {
          const r = rec(q.uid, q.name);
          r.tased = now + TASER.drop;
          r.hands = false;
          q.fellAt = now;
          q.fellYaw = Math.atan2(q.y - by.y, q.x - by.x);
          q.gun = "";
          who = q.sid;
          room.fightAt.set(q.sid, now);
          // (F7a: tasing someone with no stars is a strike)
          const cuffedOff = officer && r.stars > 0 ? offLadder("taser", forceOn(r, q)) : null;
          if (officer && (r.stars <= 0 || cuffedOff) && now - rec(officer.uid).strikeAt > REPEAT_MS * T) {
            rec(officer.uid).strikeAt = now;
            strike(officer, cuffedOff ?? ["tased someone with no warrant", "deu choque em alguém sem mandado"]);
          }
          sync(q.uid, true);
        }
      } else if (hit.npc) {
        for (const s of room.npcShots) if (s.hittable(hit.npc)) s.stun?.(hit.npc, TASER.drop, by.x, by.y);
        who = hit.npc;
        const sus = life.force(hit.npc);
        const off = sus ? offLadder("taser", sus) : null;
        if (
          officer &&
          !hit.npc.startsWith("cop:") &&
          (!sus || off) &&
          now - rec(officer.uid).strikeAt > REPEAT_MS * T
        ) {
          rec(officer.uid).strikeAt = now;
          strike(officer, off ?? ["tased someone in town", "deu choque em alguém na cidade"]);
        }
      }
    }
    const msg = { sid: by.sid, ox: o.x, oy: o.y, oz: o.z, ...at, hit: who };
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      if (q && sameStreet(q.level, by.level) && Math.hypot(q.x - o.x, q.y - o.y) < 80) room.send(c, "law:dart", msg);
    }
  };
  room.on("law:tase", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.held !== "taser" || !onDuty(p) || p.downAt || p.fellAt || hooks.bound(p.sid)) return;
    const r = rec(p.uid, p.name);
    const now = Date.now();
    if (r.reloadAt && now >= r.reloadAt) {
      r.darts = TASER.darts;
      r.reloadAt = 0;
    }
    if (r.darts <= 0 || r.reloadAt || now - r.pullAt < TASER.every) return;
    const ox = Number(m?.ox);
    const oy = Number(m?.oy);
    const oz = Number(m?.oz);
    const yaw = Number(m?.yaw);
    const pitch = Number(m?.pitch);
    if (![ox, oy, oz, yaw, pitch].every(Number.isFinite)) return;
    if (Math.hypot(ox - p.x, oy - p.y) > 2) return;
    // (the dart from their hands' height — not from over a wall the sight check would then look over)
    const hz = overFloor(p.level, p.z) + 1.3;
    if (Math.abs(oz - hz) > 1.2) return;
    r.darts--;
    r.pullAt = now;
    tase(p, { x: ox, y: oy, z: oz }, yaw, Math.max(-1.2, Math.min(1.2, pitch)), p);
    sync(p.uid, true);
  });

  // ── NPC officers (F3a; plan 152 F7a: units by stars) — their posts by the station's door (one out on the step on
  // watch, the rest inside its lobby: they walk out when they're wanted, and back in) ──
  const COP_NAMES = ["Officer Reis", "Officer Lima", "Officer Costa", "Officer Alves"];
  const ins = () => lv("inside");
  /** the lobby's side of the door, and the step outside it */
  const DOOR_IN = { x: STATION.door.x, y: STATION.door.z - 1.5 };
  const DOOR_OUT = { x: STATION.door.x, y: STATION.door.z + 1.4 };
  const POSTS_IN = [
    { x: STATION.door.x + 2.2, y: STATION.door.z - 2.0 },
    { x: STATION.door.x - 2.2, y: STATION.door.z - 2.0 },
    { x: STATION.door.x + 3.6, y: STATION.door.z - 2.2 },
  ];
  const yawByte = (dx: number, dy: number, was: number) =>
    Math.abs(dx) + Math.abs(dy) < 1e-6 ? was : Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 256) & 255;
  /** cop i's post: the first out on the step (on watch — and the one who sees what's done by the door), the others
   *  inside (no storey laid: out on the step too) */
  const postOf = (i: number): { level: number; x: number; y: number } => {
    if (i > 0 && ins() > 0) return { level: ins(), ...POSTS_IN[(i - 1) % POSTS_IN.length] };
    const st = STATION.door;
    const at = room.gridFor(0, 0).nearestOpen(st.x + (i - 0.5) * 2.5, st.z + 2.5, 6) ?? { x: st.x, y: st.z + 2.5 };
    return { level: 0, x: at.x, y: at.y };
  };
  const makeCop = (i: number): Cop => {
    const npc = new Npc();
    npc.id = `cop:${i}`;
    npc.kind = "folk";
    const post = postOf(i);
    Object.assign(npc, { x: post.x, y: post.y, z: 0, level: post.level, a: ANIM.idle });
    npc.name = COP_NAMES[i % COP_NAMES.length];
    npc.role = "Police officer\x1fPolicial";
    // (plan 152 F5a: the uniform — the duty kit's whole look)
    npc.look = NPC_OFFICER_LOOK;
    npc.mood = "";
    npc.yaw = post.level ? 64 : 64;
    room.state.npcs.set(npc.id, npc);
    return {
      npc,
      post,
      hp: 100,
      downUntil: 0,
      target: 0,
      pts: [],
      finding: false,
      wayAt: 0,
      hopAt: 0,
      taseAt: 0,
      cuffing: null,
      bookAt: 0,
      shout: null,
      level: post.level,
      fadeAt: 0,
    };
  };
  const dropCop = (c: Cop) => {
    if (c.car) {
      room.npcDrivers?.siren(c.npc.id, false);
      room.npcDrivers?.leave(c.npc.id);
    }
    if (c.carObj) room.npcCars?.home(c.carObj);
    room.state.npcs.delete(c.npc.id);
    const k = cops.indexOf(c);
    if (k >= 0) cops.splice(k, 1);
  };
  room.npcShots.push({
    hittable: (id) => {
      const c = cops.find((q) => q.npc.id === id);
      return !!c && !c.car && c.downUntil <= Date.now();
    },
    hurt: (id, n, by) => {
      const c = cops.find((q) => q.npc.id === id);
      if (!c) return;
      c.hp -= n;
      const down = c.hp <= 0;
      hooks.crime("officer", by, { npc: id });
      if (down) {
        c.downUntil = Date.now() + 30_000;
        c.npc.act = "down";
        c.npc.actAt = Date.now();
        c.npc.a = ANIM.idle;
        c.npc.mood = "";
        c.pts = [];
        c.cuffing = null;
      }
    },
    stun: (id, ms) => {
      const c = cops.find((q) => q.npc.id === id);
      if (!c) return;
      c.downUntil = Date.now() + ms;
      c.npc.act = "down";
      c.npc.actAt = Date.now();
      c.pts = [];
    },
  });
  const goTo = (c: Cop, to: { x: number; y: number }, now: number) => {
    // (inside: straight across the floor — the lobby's open; out on the land, the navmesh's way)
    if (c.level !== 0) {
      c.pts = [to];
      return;
    }
    if (c.finding || now - c.wayAt < 1200) return;
    c.finding = true;
    c.wayAt = now;
    // (the navmesh's way; a land window not made in time, or none: straight at them)
    const late = new Promise<null>((res) => setTimeout(() => res(null), 2000));
    void Promise.race([room.waySoon(null, 0, { x: c.npc.x, y: c.npc.y }, to), late])
      .then((pts) => {
        c.pts = pts?.length ? pts : [to];
      })
      .catch(() => {
        c.pts = [to];
      })
      .finally(() => {
        c.finding = false;
      });
  };
  /** through the station's door: out onto the step, or in to the lobby */
  const through = (c: Cop, out: boolean) => {
    const at = out ? DOOR_OUT : DOOR_IN;
    c.level = out ? 0 : ins();
    Object.assign(c.npc, { x: at.x, y: at.y, level: c.level });
    c.pts = [];
  };
  /** to the land (from inside: to the door first, then out); true while on the way */
  const outFirst = (c: Cop) => {
    if (c.level === 0) return false;
    const n = c.npc;
    if (Math.hypot(n.x - DOOR_IN.x, n.y - DOOR_IN.y) < 0.6) through(c, true);
    else c.pts = [DOOR_IN];
    return true;
  };
  const stepCop = (c: Cop, dt: number, v: number) => {
    const n = c.npc;
    let left = v * dt;
    while (c.pts.length && left > 0) {
      const t = c.pts[0];
      const dx = t.x - n.x;
      const dy = t.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d <= left) {
        n.x = t.x;
        n.y = t.y;
        left -= d;
        c.pts.shift();
        continue;
      }
      n.x += (dx / d) * left;
      n.y += (dy / d) * left;
      n.yaw = yawByte(dx, dy, n.yaw);
      left = 0;
    }
    n.a = c.pts.length ? ANIM.walk : ANIM.idle;
    n.mood = c.pts.length && v > OFFICER_WALK * 1.5 ? "run" : "";
  };
  /** a cop's eyes, on their floor */
  const copEye = (c: Cop) => ({
    x: c.npc.x,
    y: c.npc.y,
    z: (c.level === 0 ? npcZ(0, c.npc.x, c.npc.y, 0) : 0) + EYE,
  });
  /** (plan 169 phase 2) a unit's eyes: where it faces; its torch lit at night */
  const copEyes = (c: Cop) => ({ x: c.npc.x, y: c.npc.y, yaw: byteToYaw(c.npc.yaw), beam: true, eye: copEye(c) });
  /** does `p` see this spot (their eyes to a standing body's chest there)? */
  const seenFrom = (p: Player, x: number, y: number) =>
    Math.hypot(p.x - x, p.y - y) < 120 && sees(0, eyes(p.level, p.x, p.y, p.z), { x, y, z: npcZ(0, x, y, 0) + 1.2 });
  /** a building's door, out on the land (its face's side) */
  const doorOf = (key: string) => {
    const b = BUILDINGS.find((q) => q.key === key);
    if (!b) return null;
    const mx = (b.x0 + b.x1) / 2;
    const mz = (b.z0 + b.z1) / 2;
    const o = { n: [mx, b.z0 - 2], s: [mx, b.z1 + 2], w: [b.x0 - 2, mz], e: [b.x1 + 2, mz] }[b.face];
    return { x: o[0], y: o[1] };
  };
  const say2 = (n: Npc, en: string, pt: string, now: number) => {
    n.say = `${en}\x1f${pt}`;
    n.sayAt = now;
  };
  const goHome = (c: Cop, now: number) => {
    const n = c.npc;
    n.held = "";
    if (n.act.startsWith("law-")) n.act = "";
    const home = c.post;
    if (c.level === home.level) {
      const far = Math.hypot(n.x - home.x, n.y - home.y);
      // (far off and nobody about to see it: driven back — the ride skipped)
      if (far > 60 && ![...room.state.players.values()].some((p) => seenFrom(p, n.x, n.y))) {
        Object.assign(n, { x: home.x, y: home.y });
        c.pts = [];
      } else if (far > 1.2 && !c.pts.length) goTo(c, home, now);
      else if (far <= 1.2) n.yaw = 64;
      return;
    }
    // (home inside, out on the land: to the step, in, then to the post)
    if (c.level === 0) {
      const far = Math.hypot(n.x - DOOR_OUT.x, n.y - DOOR_OUT.y);
      if (far > 60 && ![...room.state.players.values()].some((p) => seenFrom(p, n.x, n.y))) {
        through(c, false);
        c.pts = [{ x: home.x, y: home.y }];
      } else if (far < 1.2) {
        through(c, false);
        c.pts = [{ x: home.x, y: home.y }];
      } else if (!c.pts.length) goTo(c, DOOR_OUT, now);
    }
  };
  // ── (plan 169 phase 9, F5a) the units drive the fleet: a police car parked near, lights and siren, to the road
  // nearest where the suspect's known to be; out of it there, on foot from then ──
  const line = (n: Npc, k: UnitLine, now: number) => {
    const [en, pt] = unitLine(k, Math.random());
    say2(n, en, pt, now);
  };
  const policeCars = () => {
    const out: { id: string; x: number; y: number }[] = [];
    for (const o of room.state.objects.values()) {
      if (o.kind !== "car" || !o.props.includes('"police"')) continue;
      const def = fromSchema(o);
      if (def.props?.role !== "police" || def.props?.driven) continue;
      const at = parkedPose(def);
      out.push({ id: o.id, x: at.x, y: at.y });
    }
    return out;
  };
  const leaveCar = (c: Cop, now: number, said = true) => {
    const drivers = room.npcDrivers;
    const w = drivers?.where(c.npc.id);
    drivers?.siren(c.npc.id, false);
    drivers?.leave(c.npc.id);
    c.car = "";
    c.driveTo = undefined;
    c.npc.car = "";
    c.npc.seat = -1;
    if (w) {
      const side = { x: w.x - Math.sin(w.a) * 1.7, y: w.z + Math.cos(w.a) * 1.7 };
      const open = room.gridFor(0, 0).nearestOpen(side.x, side.y, 5) ?? side;
      Object.assign(c.npc, { x: open.x, y: open.y, level: 0, a: ANIM.idle });
    }
    c.pts = [];
    if (said) line(c.npc, "arrived", now);
  };
  const driveTo = (c: Cop, x: number, y: number, now: number): boolean => {
    const drivers = room.npcDrivers;
    if (!drivers) return false;
    const g = drivers.graph();
    const at = nearestLane(g, x, y, 140);
    if (!at) return false;
    const pt = pointOn(g.lanes[at.lane].r, at.s);
    const job = { k: "to" as const, x: pt.x, z: pt.z, a: pt.a };
    if (c.car) {
      drivers.setJob(c.npc.id, job);
      c.driveTo = { x, y };
      return true;
    }
    const n = c.npc;
    const car = policeCars()
      .map((q) => ({ q, d: Math.hypot(q.x - n.x, q.y - n.y) }))
      .filter((q) => q.d < UNITS.car)
      .sort((a, b) => a.d - b.d)[0]?.q;
    const v = car ? drivers.start(n.id, car.id, job) : null;
    if (!car || !v) return false;
    c.car = v.id;
    c.carObj = car.id;
    c.driveTo = { x, y };
    n.car = v.id;
    n.seat = 0;
    n.act = "";
    n.held = "";
    c.pts = [];
    drivers.siren(n.id, true);
    drivers.rush(n.id, 60);
    line(n, "rolling", now);
    return true;
  };
  /** at the wheel: where the car is; there, or put out of it: on foot. True while driving. */
  const driving = (c: Cop, kx: number, ky: number, now: number): boolean => {
    if (!c.car) return false;
    const drivers = room.npcDrivers;
    const w = drivers?.where(c.npc.id);
    if (!drivers || !w) {
      // (parked by the driver's own arriving, or pulled out of it)
      c.car = "";
      c.driveTo = undefined;
      c.npc.car = "";
      c.npc.seat = -1;
      drivers?.siren(c.npc.id, false);
      line(c.npc, "arrived", now);
      return false;
    }
    c.npc.x = w.x;
    c.npc.y = w.z;
    if (Math.hypot(w.x - kx, w.z - ky) < UNITS.out) {
      leaveCar(c, now);
      return false;
    }
    // (they've moved on: after them)
    if (c.driveTo && Math.hypot(c.driveTo.x - kx, c.driveTo.y - ky) > 60) driveTo(c, kx, ky, now);
    drivers.rush(c.npc.id, 10);
    return true;
  };
  /** (F6a) a sidearm: at 3★ and over, against an armed suspect told and not giving up — a round now and then */
  const fire = (c: Cop, p: Player, d: number, now: number) => {
    const n = c.npc;
    c.gunAt = now;
    n.held = "revolver";
    n.act = "law-aim";
    n.actAt = now;
    n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
    const o = { x: n.x, y: n.y, z: npcZ(0, n.x, n.y, 0) + 1.4 };
    const tz = overFloor(p.level, p.z) + 1.0;
    const r = recs.get(p.uid);
    const hit = Math.random() < UNITS.gunHit * ((r?.pace ?? 0) > RUN_SPEED ? 0.5 : 1) * (d > 15 ? 0.7 : 1);
    const yaw = Math.atan2(p.y - n.y, p.x - n.x) + (hit ? 0 : (Math.random() < 0.5 ? 1 : -1) * 0.07);
    const msg = {
      sid: n.id,
      gun: "revolver",
      ox: o.x,
      oy: o.y,
      oz: o.z,
      yaw,
      pitch: Math.atan2(tz - o.z, d),
      seed: Math.floor(Math.random() * 65535),
      spread: 0,
    };
    for (const cl of room.clients as WorldClient[]) {
      const q = room.state.players.get(cl.sessionId);
      if (q && sameStreet(q.level, 0) && Math.hypot(q.x - o.x, q.y - o.y) < 160) room.send(cl, "arms:shot", msg);
    }
    if (hit) {
      room.survival?.hurt(p.sid, UNITS.gunHurt);
      room.fightAt.set(p.sid, now);
    }
  };
  // ── (F6a) a roadblock at 4★: two of the fleet's cars across the road ahead of a suspect driving, a strip before
  // them; home again after ──
  const blocks: { cars: string[]; until: number }[] = [];
  const blockAt = new Map<number, number>();
  const roadblock = (r: Rec, p: Player, now: number) => {
    const drivers = room.npcDrivers;
    const v = p.busy.startsWith("drive:") ? room.state.vehicles.get(p.busy.slice(6)) : undefined;
    if (!drivers || !v || r.stars < UNITS.blockStars || Math.hypot(v.vx, v.vz) < UNITS.blockSpeed) return false;
    if (now - (blockAt.get(r.uid) ?? 0) < UNITS.blockEvery * T) return false;
    const g = drivers.graph();
    const at = nearestLane(
      g,
      v.x + Math.cos(v.a) * UNITS.blockAhead,
      v.z + Math.sin(v.a) * UNITS.blockAhead,
      70,
      undefined,
      v.a,
    );
    if (!at || !layBlock(at, now)) return false;
    blockAt.set(r.uid, now);
    const first = cops.find((c) => c.target === r.uid);
    if (first) line(first.npc, "block", now);
    return true;
  };
  /** two of the fleet's free cars across a lane at a point of it, a strip 14 m before them: false — no two free */
  const layBlock = (at: { lane: number; s: number }, now: number) => {
    const g = room.npcDrivers?.graph();
    const used = new Set(cops.map((c) => c.carObj).filter(Boolean));
    const cars = policeCars().filter((q) => !used.has(q.id) && !blocks.some((b) => b.cars.includes(q.id)));
    if (!g || cars.length < 2) return false;
    const pt = pointOn(g.lanes[at.lane].r, at.s);
    // (side by side across the road, nose to tail, each turned across it)
    const sx = -Math.sin(pt.a);
    const sz = Math.cos(pt.a);
    const two = cars.slice(0, 2);
    two.forEach((car, i) => {
      // (across the whole road, not the lane alone: the lane's own half and the oncoming one — (−sin a, cos a) is
      // the kerb's side here, so the other lane is the other way)
      const k = i ? -4.1 : 0.5;
      room.carSeat?.place(car.id, pt.x + sx * k, pt.z + sz * k, pt.a + Math.PI / 2);
    });
    blocks.push({ cars: two.map((q) => q.id), until: now + UNITS.blockLife * T });
    // (the strip 14 m before them, across the whole road)
    const bx = pt.x - Math.cos(pt.a) * 14;
    const bz = pt.z - Math.sin(pt.a) * 14;
    hooks.road?.lay(null, bx - sx * (1.75 + STRIP.len / 2), bz - sz * (1.75 + STRIP.len / 2), pt.a + Math.PI / 2);
    return true;
  };
  // (plan 169 phase 11, F10a) the Chief's: a roadblock where they stand; every unit home, the blocks with them
  hooks.blockAt = (x, y) => {
    const g = room.npcDrivers?.graph();
    const at = g ? nearestLane(g, x, y, 30) : null;
    return !!at && layBlock(at, Date.now());
  };
  hooks.standDown = () => {
    const now = Date.now();
    for (const b of blocks) b.until = now;
    for (const c of cops) {
      c.sent = undefined;
      if (!c.cuffing && !recs.get(c.target)?.cuffedBy) c.target = 0;
      c.heldUntil = now + 60_000 * T;
    }
    return true;
  };
  // (F10a) the Lieutenant's: the nearest unit with nobody to go after sent to a place (one made if none stands)
  hooks.sendUnit = (x, y) => {
    if (copsOff()) return false;
    const now = Date.now();
    let free = cops
      .filter((c) => !c.target && !c.sent && c.downUntil <= now)
      .sort((m, n) => Math.hypot(m.npc.x - x, m.npc.y - y) - Math.hypot(n.npc.x - x, n.npc.y - y))[0];
    if (!free && cops.length < 4) {
      free = makeCop(cops.length);
      cops.push(free);
    }
    if (!free) return false;
    free.sent = { x, y, until: now + 120_000 * T };
    return true;
  };
  hooks.roadblock = (uid) => {
    const r = recs.get(uid);
    const p = r ? playerOf(uid) : undefined;
    return !!r && !!p && roadblock(r, p, Date.now());
  };
  const blocksTick = (now: number) => {
    for (let i = blocks.length - 1; i >= 0; i--) {
      if (now < blocks[i].until) continue;
      for (const id of blocks[i].cars) room.npcCars?.home(id);
      blocks.splice(i, 1);
    }
  };
  const thinkCop = (c: Cop, now: number) => {
    const n = c.npc;
    if (c.downUntil > now) return;
    if (c.downUntil && now >= c.downUntil) {
      c.downUntil = 0;
      if (c.hp <= 0) {
        // (downed: back at their post a while later, whole)
        c.hp = 100;
        c.level = c.post.level;
        Object.assign(n, { x: c.post.x, y: c.post.y, level: c.level });
      }
      n.act = "";
    }
    const r = c.target ? recs.get(c.target) : undefined;
    const p = r ? playerOf(r.uid) : undefined;
    if (!r || !p || r.jail || (r.stars <= 0 && r.cuffedBy !== n.id)) {
      // (plan 169 phase 11: sent to a call's place by a Lieutenant — there, a look round, till its time is up)
      if (!c.target && c.sent && now < c.sent.until) {
        const { x, y } = c.sent;
        if (c.level !== 0) through(c, true);
        if (driving(c, x, y, now)) return;
        const far = Math.hypot(n.x - x, n.y - y);
        if (far > UNITS.drive && now - c.hopAt > 6000 && driveTo(c, x, y, now)) {
          c.hopAt = now;
          return;
        }
        if (far > 3 && !c.pts.length) goTo(c, { x, y }, now);
        return;
      }
      c.sent = undefined;
      // (plan 169 phase 9: nobody to go after — out of the car where it is; it's home again once they are)
      if (c.car) leaveCar(c, now, false);
      c.target = 0;
      c.cuffing = null;
      c.shout = null;
      c.bookAt = 0;
      goHome(c, now);
      return;
    }
    const d = Math.hypot(p.x - n.x, p.y - n.y);
    // (F3a) cuffed by them: walked toward the station a while, the hand on the arm; then a fade, and the cell
    if (r.cuffedBy === n.id) {
      n.held = "";
      if (!c.bookAt) c.bookAt = now + NPC_WALK_MS * T;
      if (n.act !== "law-lead") {
        n.act = "law-lead";
        n.actAt = now;
        n.actWith = p.sid;
      }
      if (r.led !== n.id) {
        r.led = n.id;
        sync(r.uid, true);
      }
      if (c.level === 0 && !c.pts.length) goTo(c, DOOR_OUT, now);
      if (!c.fadeAt && now >= c.bookAt - 1200 * T) {
        c.fadeAt = now;
        const cl = clientOf(p.sid);
        if (cl) room.send(cl, "law:fade", { ms: Math.round(1600 * T) });
      }
      if (now >= c.bookAt) {
        c.bookAt = 0;
        c.fadeAt = 0;
        n.act = "";
        book(r, p, n.name, undefined);
        // (back at their post: the drive in skipped under the fade)
        c.level = c.post.level;
        Object.assign(n, { x: c.post.x, y: c.post.y, level: c.level });
        c.pts = [];
        c.target = 0;
      }
      return;
    }
    // (in a building: wait at its door, keeping the circle on it — any storey; the station's own lobby walked into)
    const sf = isSpaceLevel(p.level) ? spaceFloor(p.level) : null;
    if (sf && !(p.level === c.level && c.level !== 0)) {
      const door = doorOf(sf.space);
      if (!door) return goHome(c, now);
      if (outFirst(c)) return;
      if (Math.hypot(n.x - door.x, n.y - door.y) > 2.5) {
        if (!c.pts.length) goTo(c, door, now);
      } else {
        c.pts = [];
        n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
        // (plan 169 phase 0: a unit at the door knows where they are — the stars don't run out with it stood there)
        if (r.stars > 0 && !r.cuffedBy) {
          place(r, door.x, door.y, 0, now);
          r.seenAt = now;
        }
      }
      n.held = "taser";
      return;
    }
    if (p.level !== c.level && !(c.level === 0 && sameStreet(p.level, 0))) {
      if (outFirst(c)) return;
    }
    // far: dropped off near them by a car (the chase's drive skipped) — only out of their sight, both where they are
    // and where they're set down
    // (plan 169 phase 2: near where they're known to be — themselves while seen, else the circle's middle)
    const kx = r.seenNow ? p.x : r.cx;
    const ky = r.seenNow ? p.y : r.cy;
    // (plan 169 phase 9: at the wheel — nothing else till they're there; far off and a car near: taken, lights on)
    if (driving(c, kx, ky, now)) return;
    if (r.stars >= UNITS.blockStars) roadblock(r, p, now);
    if (
      c.level === 0 &&
      !r.cuffedBy &&
      Math.hypot(n.x - kx, n.y - ky) > UNITS.drive &&
      now - c.hopAt > 6000 &&
      driveTo(c, kx, ky, now)
    ) {
      c.hopAt = now;
      return;
    }
    if (c.level === 0 && Math.hypot(n.x - kx, n.y - ky) > 70 && now - c.hopAt > 6000 && !seenFrom(p, n.x, n.y)) {
      c.hopAt = now;
      const a0 = Math.atan2(n.y - ky, n.x - kx);
      for (const k of [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4, Math.PI]) {
        const at = room.gridFor(0, 0).nearestOpen(kx + Math.cos(a0 + k) * 35, ky + Math.sin(a0 + k) * 35, 10);
        if (!at || seenFrom(p, at.x, at.y)) continue;
        Object.assign(n, { x: at.x, y: at.y });
        c.pts = [];
        break;
      }
    }
    // (plan 169 phase 2: what this unit sees — its cone; told over the radio while any officer has them in sight)
    const seen = spots(r, p, copEyes(c)) || (r.seenNow && d < OFFICER_SEES);
    const helpless = !!p.downAt || r.hands || r.tased > now;
    // (plan 169 phase 9: said as they're found and as they're lost)
    if (seen && !c.sawAt && now - n.sayAt > 5000) line(n, "found", now);
    if (!seen && !r.seenNow && c.sawAt && now - n.sayAt > 5000) line(n, "lost", now);
    c.sawAt = seen ? now : 0;
    // (nobody has them in sight: the unit doesn't know where they are — it searches the circle: to where they were
    // last seen, then on the way they were going, then spot after spot of it, looking about, asking people)
    if (!r.seenNow && !seen && !r.cuffedBy) {
      n.held = "taser";
      if (n.act === "law-aim") n.act = "";
      c.cuffing = null;
      search(c, r, now);
      return;
    }
    c.search = null;
    n.held = "taser";
    // (F1a) at a stopped car's wheel: dragged out at the door
    const w = wheelOf(p);
    if (w) {
      if (seen && d < DRAG_REACH && w.speed <= WHEEL_STOPPED && !dragging.has(r.uid)) {
        dragging.set(r.uid, { by: n.id, until: now + DRAG_MS * T });
        n.act = "law-drag";
        n.actAt = now;
        n.actWith = p.sid;
        c.pts = [];
        n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
        return;
      }
      if (seen && w.speed <= WHEEL_STOPPED && (!c.shout || c.shout.uid !== r.uid)) {
        c.shout = { uid: r.uid, at: now };
        line(n, "wheel", now);
      }
      if (d > 1.6) goTo(c, { x: p.x, y: p.y }, now);
      return;
    }
    if (seen && d < CUFF_REACH + 0.3 && helpless) {
      c.pts = [];
      // (plan 152: behind them, their hands taken)
      const fy = byteToYaw(p.yaw);
      const bx = p.x - Math.cos(fy) * 0.55;
      const by = p.y - Math.sin(fy) * 0.55;
      if (Math.hypot(bx - n.x, by - n.y) < 1.6) Object.assign(n, { x: bx, y: by });
      n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
      if (!c.cuffing || c.cuffing.uid !== r.uid) {
        c.cuffing = { uid: r.uid, until: now + CUFF_MS * T };
        n.act = "law-cuff";
        n.actAt = now;
        n.actWith = p.sid;
      } else if (now >= c.cuffing.until) {
        c.cuffing = null;
        cuffDone(r, p, n.id);
        r.led = n.id;
        c.bookAt = now + NPC_WALK_MS * T;
        line(n, "arrest", now);
      }
      return;
    }
    c.cuffing = null;
    if (n.act === "law-cuff") n.act = "";
    // (plan 152) in reach and not giving up: the shout first — then the taser only if they run or draw, or still
    // haven't given up a while after
    if (seen && d < TASER.range - 1.5 && !helpless) {
      if (!c.shout || c.shout.uid !== r.uid) {
        c.shout = { uid: r.uid, at: now };
        // (F6a: a gun on them at 3★ and over — told to drop it first)
        const armedOne = r.stars >= UNITS.gunStars && forceOn(r, p).armed;
        line(n, armedOne ? "gun" : r.stars >= KNEEL_STARS ? "kneel" : "hands", now);
        n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
        // (the taser drawn on them while they're told: its laser's dot on them)
        n.act = "law-aim";
        n.actAt = now;
      } else {
        const since = now - c.shout.at;
        n.act = "law-aim";
        n.actAt = now;
        const flees = r.pace > RUN_SPEED || !!p.gun;
        // (F6a: the sidearm — 3★ and over, armed, told, a gun still in their hand: a round now and then)
        if (
          r.stars >= UNITS.gunStars &&
          !!p.gun &&
          since >= SHOUT_MS * T &&
          d < UNITS.gunReach &&
          now - (c.gunAt ?? 0) > UNITS.gunEvery
        ) {
          if (!c.gunAt || now - c.gunAt > 8000) line(n, "shots", now);
          fire(c, p, d, now);
          return;
        }
        if (since >= SHOUT_MS * T && (flees || since >= SHOUT_GIVEUP_MS * T) && now - c.taseAt > 3500) {
          c.taseAt = now;
          const o = { x: n.x, y: n.y, z: npcZ(0, n.x, n.y, 0) + 1.3 };
          const tz = overFloor(p.level, p.z) + 1.0;
          const miss = Math.random() < 0.33 ? (Math.random() - 0.5) * 0.5 : 0;
          const yaw = Math.atan2(p.y - n.y, p.x - n.x) + miss;
          const pitch = Math.atan2(tz - o.z, d);
          n.yaw = yawByte(p.x - n.x, p.y - n.y, n.yaw);
          n.act = "law-aim";
          n.actAt = now;
          tase({ sid: n.id, x: n.x, y: n.y, level: 0, name: n.name }, o, yaw, pitch, null, p.sid);
          return;
        }
      }
    }
    if (n.act === "law-aim" && now - n.actAt > 900) n.act = "";
    // (closing in: at a walk once they've been told and stand still — no need to run at them)
    if (d > 1.4) goTo(c, { x: p.x, y: p.y }, now);
  };
  /** (plan 169 phase 2) a unit with nobody in sight: the last-seen place first, then on along their heading, then a
   *  spot of the circle after another (each looked over from where it stands: turned about), a word asked of
   *  whoever's near */
  const search = (c: Cop, r: Rec, now: number) => {
    const n = c.npc;
    const at = c.search;
    const there = at && Math.hypot(n.x - at.x, n.y - at.y) < 3;
    if (!at || at.uid !== r.uid || now >= at.until || (there && now >= at.lookUntil)) {
      const k = at && at.uid === r.uid ? at.k + 1 : 0;
      let to: { x: number; y: number };
      if (k === 0 && r.lastAt) to = { x: r.lastX, y: r.lastY };
      else if (k === 1 && r.hv > 0) to = { x: r.lastX + r.hx * 30, y: r.lastY + r.hy * 30 };
      else {
        const a = Math.random() * Math.PI * 2;
        const q = Math.sqrt(Math.random()) * circleR(r.stars) * 0.8;
        to = { x: r.cx + Math.cos(a) * q, y: r.cy + Math.sin(a) * q };
      }
      const open = room.gridFor(0, 0).nearestOpen(to.x, to.y, 12) ?? to;
      c.search = { uid: r.uid, x: open.x, y: open.y, k, until: now + 40_000, lookUntil: 0, said: false };
      goTo(c, open, now);
      return;
    }
    if (there) {
      // (looking about: a quarter turn a tick — its cone sweeps the place)
      c.pts = [];
      if (!at.lookUntil) at.lookUntil = now + 2500;
      n.yaw = (n.yaw + 40) & 255;
      if (!at.said) {
        at.said = true;
        const near = room.npcMind?.lookers(0, n.x, n.y, SEARCH.ask)[0];
        if (near) line(n, r.desc.car ? "askCar" : "askFoot", now);
      }
    } else if (!c.pts.length) goTo(c, at, now);
  };
  /** (plan 152 F7a) NPC units: idle, two posted (when under two of us on duty); someone wanted, a unit a star (up to
   *  four in all) — at 4★ and over even with players on duty. Each wanted one gets their units, the nearest first. */
  const unitsTick = (now: number, onDutyN: number) => {
    const wanted = [...recs.values()].filter((r) => (r.stars > 0 || r.cuffedBy.startsWith("cop:")) && !r.jail);
    const top = Math.max(0, ...wanted.map((r) => r.stars));
    const need = Math.min(
      4,
      wanted.reduce((s, r) => s + Math.max(1, unitsFor(r.stars)), 0),
    );
    const want = copsOff()
      ? 0
      : onDutyN < NPC_OFFICERS_UNDER
        ? Math.max(NPC_OFFICERS, need)
        : top >= UNITS_ALWAYS_AT
          ? need
          : 0;
    while (cops.length < want) cops.push(makeCop(cops.length));
    while (cops.length > want) {
      const c = cops[cops.length - 1];
      if (c.target || c.sent) break;
      dropCop(c);
    }
    // who goes after whom: a cuffing or a walk in kept; then the nearest free unit for each one short
    const taken = new Map<number, number>();
    for (const c of cops) {
      const r = c.target ? recs.get(c.target) : undefined;
      if (r && (r.cuffedBy === c.npc.id || c.cuffing?.uid === r.uid)) taken.set(r.uid, (taken.get(r.uid) ?? 0) + 1);
      else c.target = 0;
    }
    const pairs: { c: Cop; r: Rec; d: number }[] = [];
    for (const c of cops) {
      if (c.target || c.downUntil > now || (c.heldUntil ?? 0) > now) continue;
      for (const r of wanted) {
        if (r.stars <= 0 || (r.cuffedBy && r.cuffedBy !== c.npc.id)) continue;
        const p = playerOf(r.uid);
        if (!p || exempt(p)) continue;
        pairs.push({ c, r, d: Math.hypot(p.x - c.npc.x, p.y - c.npc.y) });
      }
    }
    pairs.sort((a, b) => a.d - b.d);
    for (const { c, r } of pairs) {
      if (c.target || (taken.get(r.uid) ?? 0) >= Math.max(1, unitsFor(r.stars))) continue;
      c.target = r.uid;
      taken.set(r.uid, (taken.get(r.uid) ?? 0) + 1);
    }
    for (const c of cops) thinkCop(c, now);
    blocksTick(now);
    // (a unit home again: its car put back in its bay)
    for (const c of cops)
      if (!c.target && !c.car && c.carObj && Math.hypot(c.npc.x - c.post.x, c.npc.y - c.post.y) < 3) {
        room.npcCars?.home(c.carObj);
        c.carObj = "";
      }
  };

  const cuffTick = (now: number) => {
    for (const [uid, k] of cuffing) {
      const r = recs.get(uid);
      const q = playerOf(uid);
      const me = room.state.players.get(k.by);
      if (!r || !q || !me || r.cuffedBy || Math.hypot(q.x - me.x, q.y - me.y) > CUFF_REACH + 0.8) {
        cuffing.delete(uid);
        // (plan 169 phase 5: why it failed, said)
        if (me && r && !r.cuffedBy) {
          act(me, "", "", 0);
          say(
            me.sid,
            "They moved off: the cuffs didn't go on.",
            "A pessoa se afastou: as algemas não fecharam.",
            "warn",
          );
        }
        continue;
      }
      // (plan 169 phase 5: after the first ratchet and the second, the suspect's window — standing with their hands
      // up, not down or tased; two presses in it and the officer not re-taking the wrist: free, resisting)
      const able = !q.downAt && r.tased <= now && !q.fellAt;
      if (able && k.w < 2 && !k.winUntil && now - k.at >= ARREST.ratchet * (k.w + 1) * TA) {
        k.w++;
        k.n = 0;
        k.grip = false;
        k.winUntil = now + ARREST.window * TA;
        window("cuff", q, k.by, ARREST.window * TA);
      }
      if (k.winUntil && now >= k.winUntil) {
        k.winUntil = 0;
        if (k.n >= ARREST.presses && !k.grip) {
          cuffing.delete(uid);
          r.hands = false;
          r.ordered = false;
          r.freeUntil = now + ARREST.free * TA;
          act(me, "", "", 0);
          say(me.sid, `${q.name} broke free!`, `${q.name} se soltou!`, "warn");
          hooks.crime("resist", q);
          sync(uid, true);
          continue;
        }
      }
      if (now >= k.until) {
        cuffing.delete(uid);
        if (r.stars > 0 && (q.downAt || r.hands || r.tased > now)) cuffDone(r, q, k.by);
        else {
          act(me, "", "", 0);
          say(me.sid, "They got up: the cuffs didn't go on.", "A pessoa se levantou: as algemas não fecharam.", "warn");
        }
      }
    }
  };

  // ── (plan 169 phase 1, F11a) kept by the API: the stars and what for, the cell's time left, the badge ──
  let tickAt = 0;
  // (the station's record as the API has it: the board's, the MDT's — read when the room wakes)
  if (!config.offline)
    void api.lawRecords().then(
      (g) => {
        const mine = new Set(records.map((q) => `${q.uid}|${q.at}`));
        records.unshift(
          ...g.records
            .filter((q) => !mine.has(`${q.uid}|${q.at}`))
            .map((q) => ({ ...q, charges: q.charges.filter((c): c is CrimeKind => c in CRIMES) })),
        );
        pushBoard(true);
      },
      (e: unknown) => console.warn(`[law] the records: ${String(e)}`),
    );
  const keptOf = (r: Rec, now: number): LawKept => ({
    stars: r.stars,
    charges: [...r.charges],
    // (unscaled ms, capped as the API takes it; to 5 s: a clock running isn't a change a tick)
    jailLeft: r.jail ? Math.min(3_600_000, Math.max(1000, Math.ceil((r.jail - now) / T / 5000) * 5000)) : 0,
    booked: r.jail ? r.booked : null,
    strikes: r.strikeDay === day(now) ? r.strikes : 0,
    strikeDay: r.strikeDay,
    firedTill: r.fired > now ? r.fired : 0,
  });
  const keep = (r: Rec, now: number) => {
    if (!r.loaded) return;
    const k = keptOf(r, now);
    const key = JSON.stringify(k);
    if (key === r.kept) return;
    r.kept = key;
    hooks.kept?.(r.uid, k);
    if (config.offline) return;
    void api.putLaw(r.uid, k).catch((e: unknown) => console.warn(`[law] ${r.uid}'s state: ${String(e)}`));
  };
  /** what the API kept of them, onto their record — once, when they come (nothing in memory wins over it) */
  const restore = (r: Rec, k: LawKept | null, priors: number, p: Player | undefined) => {
    const now = Date.now();
    r.loaded = true;
    r.priors = Math.max(r.priors, priors);
    if (k && !r.stars && !r.jail) {
      r.stars = Math.max(0, Math.min(MAX_STARS, k.stars));
      r.charges = k.charges.filter((c): c is CrimeKind => c in CRIMES);
      if (r.stars > 0 && p) {
        // (back in, wanted: the search starts where they stand, fresh)
        place(r, p.x, p.y, p.level, now);
        r.seenAt = now;
      }
      if (k.jailLeft > 0) {
        r.jail = now + k.jailLeft * T;
        r.booked = k.booked
          ? {
              by: k.booked.by,
              stars: k.booked.stars,
              charges: k.booked.charges.filter((c): c is CrimeKind => c in CRIMES),
            }
          : null;
        if (p) putIn(p);
      }
      if (k.strikeDay === day(now)) {
        r.strikeDay = k.strikeDay;
        r.strikes = k.strikes;
      }
      if (k.firedTill > now) r.fired = k.firedTill;
    }
    r.kept = JSON.stringify(keptOf(r, now));
    if (p) sync(r.uid, true);
    pushBoard(true);
  };
  const lawTick = (now: number) => {
    // the calls being made: done, or stopped (the caller hurt or down, the suspect on them)
    for (const pd of pending) {
      if (pd.done) continue;
      const suspect = playerOf(pd.uid);
      for (const c of [...pd.callers]) {
        const w = room.npcMind?.where(c.key);
        const stopped =
          !w ||
          w.down ||
          (suspect && suspect.level === w.level && Math.hypot(suspect.x - w.x, suspect.y - w.y) < CALL_STOPPED) ||
          // (plan 170 phase 3: a gun on them — the phone comes down)
          !!room.crime?.holding(pd.uid, c.key);
        if (stopped) {
          room.npcMind?.phoneOff(c.key);
          pd.callers.splice(pd.callers.indexOf(c), 1);
          continue;
        }
        if (now >= c.until) {
          report(pd, c.name);
          break;
        }
      }
      // (plan 170 phase 0: the victim's own call — not from someone down)
      if (!pd.done && pd.alarm && now >= pd.alarm.at) {
        if (pd.alarm.npc && room.npcMind?.held(pd.alarm.npc)?.mode === "down") pd.alarm = undefined;
        else report(pd, pd.alarm.name);
      }
      if (!pd.done && now > pd.until && !pd.callers.length && !pd.alarm) pd.done = true;
    }
    for (let i = pending.length - 1; i >= 0; i--)
      if (pending[i].done && now - pending[i].at > 60_000) pending.splice(i, 1);

    const cops0 = officers();
    uniformTick();
    const gone = tickAt ? now - tickAt : 0;
    tickAt = now;
    for (const r of recs.values()) {
      const p = playerOf(r.uid);
      // (plan 169 phase 1, F11a) not in the world: the cell's clock stands still, the stars wait — and what's kept is
      // written when it changes
      if (!p) {
        if (r.jail) r.jail += gone;
        if (r.stars > 0) r.seenAt += gone;
        keep(r, now);
        continue;
      }
      keep(r, now);
      // (plan 152) their pace over the last half second (an NPC officer reads it: running?)
      if (p) {
        r.pace = r.lx || r.ly ? Math.hypot(p.x - r.lx, p.y - r.ly) / 0.5 : 0;
        r.lx = p.x;
        r.ly = p.y;
        // (hands on the wheel: the car driven off, they're down again)
        if (r.hands && p.busy.startsWith("drive:") && (wheelOf(p)?.speed ?? 0) > WHEEL_STOPPED + 1.5) {
          r.hands = false;
          r.ordered = false;
          sync(r.uid, true);
        }
      }
      // in the cell: kept there till their time's up
      if (r.jail) {
        if (now >= r.jail) release(r, p);
        else if (p && !inCell(p)) putIn(p);
        if (p) sync(r.uid);
        continue;
      }
      if (r.tased && now >= r.tased) {
        r.tased = 0;
        if (p) p.fellAt = 0;
      }
      if (r.reloadAt && now >= r.reloadAt) {
        r.reloadAt = 0;
        r.darts = TASER.darts;
      }
      if (r.cuffedBy) {
        // (their officer gone or off duty, the lead lost, too long: the cuffs off)
        const by = room.state.players.get(r.cuffedBy);
        const npcBy = cops.some((c) => c.npc.id === r.cuffedBy);
        if ((!by && !npcBy) || (by && !onDuty(by)) || now - r.cuffedAt > CUFF_MAX_MS) {
          if (by?.act === "law-lead") act(by, "", "", 0);
          r.cuffedBy = "";
          r.led = "";
          r.into = "";
        } else if (r.led && by && p && Math.hypot(p.x - by.x, p.y - by.y) > LEAD_LOST) {
          r.led = "";
          act(by, "", "", 0);
        }
        if (r.into && p?.busy.startsWith("ride:")) r.into = "";
      }
      if (r.stars > 0 && p && !r.cuffedBy) {
        // an officer sees them: the circle on them
        // (plan 169 phase 2: the cone, by the hour, a torch's beam; known by their description or from close)
        const seenBy =
          cops0.some((o) => o.uid !== p.uid && sameStreet(o.level, p.level) && spots(r, p, officerEye(o))) ||
          cops.some((c) => c.downUntil <= now && c.npc.level === p.level && spots(r, p, copEyes(c)));
        const was = r.seenNow;
        r.seenNow = seenBy;
        if (seenBy) {
          sighted(r, p, now);
          // (plan 170 phase 12: seen bare-faced by one who knows them for the one — the face has a name now)
          if (r.anon && !room.crime?.masked?.(p)) {
            r.anon = false;
            say(
              p.sid,
              "They've seen your face: you're wanted by name.",
              "Viram seu rosto: procurado pelo nome.",
              "warn",
            );
            pushBoard(true);
          }
        } else {
          // (just lost: the circle drifts on the way they were going, a while)
          if (r.hv > 0 && now - r.lastAt < DRIFT.ms * T) {
            r.cx += r.hx * r.hv * 0.5;
            r.cy += r.hy * r.hv * 0.5;
          }
          // (the stars fall one at a time: each its own wait, the last taking the rest with it)
          // (plan 170 phase 12: lying low in Nico's back room, twice as fast)
          const low = room.crime?.lyingLow?.(p) ? 1 / BACK_ROOM.k : 1;
          if (now - r.seenAt > (!inCircle(r, p) ? lostAfter(r.stars) : searchAfter(r.stars)) * T * low) {
            if (r.stars > 1) {
              r.stars--;
              r.seenAt = now;
              sync(r.uid, true);
              pushBoard(true);
            } else clear(r);
          }
        }
        if (was !== seenBy) sync(r.uid, true);
      } else r.seenNow = false;
      if (p) sync(r.uid);
    }
    // NPC officers (F3a, plan 152 F7a)
    unitsTick(now, cops0.length);
    staffTick(now);
    // (plan 152) the stolen plates: where an officer last saw each (none seeing it: where it was, as it was)
    for (const [id, q] of plates) {
      const v = room.state.vehicles.get(id);
      if (v) {
        const z = (v.y ?? 0) + 1;
        const at = { x: v.x, y: v.z, z };
        const seen =
          cops0.some(
            (o) =>
              o.level === 0 &&
              Math.hypot(o.x - v.x, o.y - v.z) <= OFFICER_SEES &&
              sees(0, eyes(o.level, o.x, o.y, o.z), at),
          ) ||
          cops.some(
            (c) =>
              c.level === 0 &&
              c.downUntil <= now &&
              Math.hypot(c.npc.x - v.x, c.npc.y - v.z) <= OFFICER_SEES &&
              sees(0, copEye(c), at),
          );
        if (seen) {
          q.x = Math.round(v.x);
          q.y = Math.round(v.z);
          q.seen = now;
        }
      } else if (now - Math.max(q.at, q.seen) > 15 * 60_000) plates.delete(id);
    }
    pushBoard();
  };

  // ── (plan 152 F5a) the uniform: worn on duty (their own look kept), their own back off duty ──
  const uniformTick = () => {
    for (const p of room.state.players.values()) {
      if (p.bot) continue;
      const duty = onDuty(p);
      const worn = inUniform(p.avatar);
      if (duty && !worn) {
        // (phase 17: on duty — the sergeant's briefing: the open calls, the wanted, whom to find first)
        const open = calls.filter((c) => c.state !== "closed").length;
        const wanted = [...recs.values()].filter((q) => q.stars > 0 && !q.jail && !!playerOf(q.uid));
        const top = wanted.sort((m, n) => n.stars - m.stars)[0];
        const k: StationLine = !open && !wanted.length ? "briefNone" : night() > 0.5 ? "briefNight" : "brief";
        const v = { calls: open, wanted: wanted.length, top: top ? `${top.name} (${top.stars}★)` : "the board" };
        const roll = Math.random();
        const [en] = stationLine(k, roll, v);
        const [, pt] = stationLine(k, roll, { ...v, top: top ? `${top.name} (${top.stars}★)` : "o quadro" });
        const sgt = room.state.npcs.get("folk:sergeant");
        if (sgt) {
          sgt.say = `${en.slice(0, 110)}\x1f${pt.slice(0, 110)}`;
          sgt.sayAt = Date.now();
        }
        say(p.sid, `Sgt. Duarte: ${en}`, `Sgt. Duarte: ${pt}`);
        const r = rec(p.uid, p.name);
        r.own = p.avatar;
        const u = dutyLook(p.avatar);
        if (u !== p.avatar) p.avatar = u;
      } else if (!duty && worn) {
        const r = recs.get(p.uid);
        if (r?.own) p.avatar = r.own;
        if (r) r.own = "";
      }
      if (!duty) {
        const r = recs.get(p.uid);
        if (r?.issued?.length) unissue(p, r);
      }
      // (plan 169 phase 0: what the station issued stays the station's — out of the hands off duty)
      if (!duty && p.held === "taser") {
        p.held = "";
        p.heldAt = 0;
        const r = recs.get(p.uid);
        if (r) r.darts = 0;
      }
    }
  };

  // ── (plan 152 phase 7) the station alive: a dispatcher at the console, an officer walking the floor (the law's own,
  // on the station's storey: there when it's laid). The desk sergeant at the hiring desk is plan 150's (job-folk.ts
  // folk:sergeant — he greets and hires): not made twice ──
  const staff: { npc: Npc; route: { x: number; y: number }[]; leg: number; waitUntil: number }[] = [];
  const STAFF = [
    {
      id: "staff:radio",
      name: "Dispatcher Nunes",
      role: "Dispatcher\x1fDespachante",
      // (at the dispatch console under the back window — shared furnish-layouts' station, u 11.15 — facing it)
      route: [{ x: 523.85, y: -444.45 }],
      face: [0, -1],
    },
    {
      id: "staff:floor",
      name: "Officer Prado",
      role: "Police officer\x1fPolicial",
      route: [
        { x: 526, y: -435.6 },
        { x: 526, y: -441.2 },
        { x: 531, y: -441.6 },
        { x: 526, y: -441.2 },
      ],
      face: [0, 1],
    },
  ];
  const staffTick = (now: number) => {
    const level = ins();
    if (level <= 0) return;
    if (!staff.length)
      for (const s of STAFF) {
        const npc = new Npc();
        npc.id = s.id;
        npc.kind = "folk";
        npc.name = s.name;
        npc.role = s.role;
        npc.look = NPC_OFFICER_LOOK;
        npc.mood = "";
        const yaw = yawByte(s.face[0], s.face[1], 0);
        Object.assign(npc, { x: s.route[0].x, y: s.route[0].y, z: 0, level, a: ANIM.idle, yaw });
        room.state.npcs.set(npc.id, npc);
        staff.push({ npc, route: s.route, leg: 0, waitUntil: now + 4000 });
      }
    for (const s of staff) {
      if (s.route.length < 2 || now < s.waitUntil) continue;
      const t = s.route[(s.leg + 1) % s.route.length];
      if (Math.hypot(t.x - s.npc.x, t.y - s.npc.y) < 0.1) {
        s.leg = (s.leg + 1) % s.route.length;
        s.waitUntil = now + 3000 + Math.random() * 5000;
        s.npc.a = ANIM.idle;
      }
    }
  };
  const stepStaff = (dt: number, now: number) => {
    for (const s of staff) {
      if (s.route.length < 2 || now < s.waitUntil) continue;
      const t = s.route[(s.leg + 1) % s.route.length];
      const n = s.npc;
      const dx = t.x - n.x;
      const dy = t.y - n.y;
      const d = Math.hypot(dx, dy);
      const k = Math.min(d, OFFICER_WALK * 0.9 * dt);
      if (d > 1e-3) {
        n.x += (dx / d) * k;
        n.y += (dy / d) * k;
        n.yaw = yawByte(dx, dy, n.yaw);
        n.a = ANIM.walk;
      }
    }
  };

  return {
    tick(dt, now) {
      life.tick(dt, now);
      cuffTick(now);
      tugTick(now);
      stops.tick(now);
      road.tick(now);
      searchTick(now);
      tackleTick(now);
      dragTick(now);
      bookingTick(now);
      backupTick(now);
      actsTick(now);
      for (const c of cops) {
        if (c.downUntil > now || c.cuffing) continue;
        // (a walk while leading someone they've cuffed, or once they've been told and stand there; a run after them)
        const r = c.target ? recs.get(c.target) : undefined;
        const walk = !r || r.cuffedBy === c.npc.id || (!!c.shout && c.shout.uid === r.uid && r.pace < RUN_SPEED);
        stepCop(c, dt, walk ? OFFICER_WALK : OFFICER_RUN);
      }
      stepStaff(dt, now);
      if (now - thinkAt >= 500) {
        thinkAt = now;
        lawTick(now);
        callsTick(now);
      }
    },
    join(client, p) {
      room.send(client, "law:board", { ...board(), plates: [], records: [], evidence: [] });
      // (plan 169 phase 1: what the API kept of them, read once a room's life)
      if (!p.bot && !recs.get(p.uid)?.loaded) {
        const fresh = rec(p.uid, p.name);
        if (config.offline) restore(fresh, hooks.keptOf?.(p.uid) ?? null, 0, p);
        else
          void api.lawOf(p.uid).then(
            (g) => restore(fresh, g.state, g.priors, playerOf(p.uid)),
            (e: unknown) => {
              console.warn(`[law] ${p.uid}'s state: ${String(e)}`);
              fresh.loaded = true;
            },
          );
      }
      const r = recs.get(p.uid);
      if (!r) return;
      r.sent = "";
      // (back in, wanted: the search starts fresh where they are)
      if (r.stars > 0 && !r.cuffedBy) {
        place(r, p.x, p.y, p.level, Date.now());
        r.seenAt = Date.now();
      }
      // (back in while in the cell: in it again)
      if (r.jail && Date.now() < r.jail) setTimeout(() => room.state.players.get(client.sessionId) && putIn(p), 1500);
      sync(p.uid, true);
    },
    leave(_client, p) {
      const r = recs.get(p.uid);
      if (!r) return;
      // (an officer gone: their suspects' cuffs off; their own lead let go)
      for (const q of recs.values()) {
        if (q.cuffedBy === p.sid) q.cuffedBy = "";
        if (q.led === p.sid) q.led = "";
      }
      r.hands = false;
      r.tased = 0;
      // (cuffed and gone: still cuffed back in — their officer's, till the usual end — not a way out of them)
      r.led = "";
      r.into = "";
      r.ordered = false;
      cuffing.delete(p.uid);
      dragging.delete(p.uid);
      booking.delete(p.uid);
      acts.delete(p.sid);
    },
    dispose() {
      life.dispose();
      stops.dispose();
      road.dispose();
      room.law = null;
      if (room.transport) room.transport.onStolen = null;
      for (const c of [...cops]) dropCop(c);
      for (const s of staff) room.state.npcs.delete(s.npc.id);
      staff.length = 0;
    },
  };
});
