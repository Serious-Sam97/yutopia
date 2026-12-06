import { ANIM, lotsOf, overFloor, type ServerMessages, sameStreet, seatByte, spaceStoreyOf } from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { AIM_BLADE } from "@yutopia/shared/beam";
import { carKindOf, parkedPose, parseDamage } from "@yutopia/shared/car";
import {
  AIM_MS,
  AIM_REACH,
  aimedAt,
  BACK_ROOM,
  CAR_COLOUR_NAMES,
  CHANGE_STARS,
  CHOP_INSIDE,
  CONTACT,
  CONTACT_ID,
  type CrimeBoard,
  type CrimeDay,
  type CrimeKept,
  type CrimeOrder,
  type CrimeSelf,
  carried,
  DELIVER,
  DINO_BARKS,
  DRAW,
  type Fault,
  FENCE,
  FENCE_ID,
  FENCE_REACH,
  faults,
  faultsCond,
  fenceCut,
  fenceDay,
  GOODS,
  GOODS_MAX,
  type Good,
  goodPrice,
  goodsWorth,
  goodWorth,
  HOLDUP_CAP,
  HOT,
  hash01,
  hasPhone,
  heatOf,
  inChopYard,
  KIND_NAMES,
  lineOf,
  MASK,
  MASK_ACT,
  MASKS,
  maskOfCode,
  NICO,
  NICO_BARKS,
  NICO_TOPICS,
  type NicoText,
  NO_TILL,
  npcWallet,
  ORDER_KINDS,
  ORDER_MS,
  ORDER_RANK,
  ORDER_XP,
  ORDERS,
  OWN_CALL,
  OWNER_ID,
  OWNER_LINES,
  orderBase,
  orderPay,
  PICK,
  PICK_BUSY,
  PLATES,
  PLATES_ACT,
  ROB,
  RUN_CALL,
  SACK,
  SEARCH_ACT,
  SEARCH_MS,
  SEEN,
  SHOTGUN,
  sackFill,
  TAKE_REACH,
  TAKE_SLACK,
  TILL_JOBS,
  tillCash,
  toolsOf,
  wealthOf,
  XP,
  YARD_WATCH,
} from "@yutopia/shared/crime";
import { buildingsFor, editsNow, HOME_LOTS } from "@yutopia/shared/grounds";
import { fmtMoney, JOBS, rankOf } from "@yutopia/shared/jobs";
import {
  LOCK,
  type LockFeel,
  type LockSecret,
  type LockState,
  lockOf,
  lockSecret,
  lockStep,
  newLockState,
  plugTurn,
  SNIP_ACT,
  tapOn,
  WIRE,
  wirePair,
} from "@yutopia/shared/lock";
import { byteToYaw, faceByte, MV_AIM } from "@yutopia/shared/move";
import { biOf } from "@yutopia/shared/npc";
import { bi } from "@yutopia/shared/say";
import { inStrikeCompound } from "@yutopia/shared/strike/land";
import { api } from "../api.ts";
import { wire } from "../cast.ts";
import { config } from "../config.ts";
import { jobText } from "../job-texts.ts";
import { Drop, Npc, type Player } from "../schema.ts";
import { fromSchema, seatFacing, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { crimeFear, moodOf, type Victim } from "./crime-fear.ts";
import { crimeTill } from "./crime-till.ts";
import { registerFeature } from "./index.ts";

// The criminal's work (docs/plan/147-criminal.md; done well: 153-criminal-quality.md; in depth: 170). Hired by the
// contact upstairs in the Bar (F4a: jobs.ts's criminal place) — and on duty from then (170 F9a). A gun held on
// someone (a gun out and aimed, AIM_MS): a townsperson's fear is theirs from there (features/crime-fear.ts, 170 F1a:
// fear against nerve, live — hands up, kneeling, face down; pleading; the bolt when the muzzle's off; the few who
// draw); a player is told and may put their hands up (the law's H). Near, E: their cash handed over at the speed of
// their fear. A clerk at their till held up: the bag fills while you stay near, by how the gun's held; the clerk
// ducks behind the counter after, the customers who saw it too. The loot's carried in a sack (F1a: Player.held
// "sack", its § in heldAt). Cars to order (rank 2 up): the contact's list, its cars locked from the listing (the
// lockpick's for its taker; anyone else: locked, its alarm), the break-in seen as the picking starts, hotwired,
// driven into the chop shop's yard: Dino walks round it, names its %, it's pulled into the shed. What's taken is hot
// — kept by the API (170 F11a) — till the fence makes it clean cash. A change at your own wardrobe, no officer
// seeing you, drops a star (153 F5a).

/** The law's clock scale (tests): the same as features/law.ts reads. */
const T = Number(process.env.YUTOPIA_LAW_SCALE) || 1;
const day = (now = Date.now()) => Math.floor(now / 86_400_000);
const BARK_MS = 22_000;
const BARK_REACH = 7;
const COUNT_MS = 3000;

export interface CrimeHooks {
  /** a car door tried: "pick" — on its taker's order, not picked yet (the lockpick's); "shut" — someone else's order
   *  (locked: its alarm); "" — open as ever */
  lock(objId: string, p: Player): "" | "pick" | "shut";
  /** (plan 170 phase 0) a car on the contact's list (taken or not): driven off, it's a theft */
  listed(objId: string): boolean;
  /** (plan 170 phase 10) a car with cold plates on (its object): never on the police's board */
  cold(objId: string): boolean;
  /** (plan 170 phase 7) a locked car shot at: a listed one's window's gone — in at once, worth less */
  shotCar(objId: string): void;
  /** (plan 170 phase 2) a shot fired by someone: those they hold up near hear it */
  shot(p: Player): void;
  /** (plan 170 phase 3) whether `uid` has their gun on this townsperson now (a call stopped) */
  holding(uid: number, key: string): boolean;
  /** what's hot on them gone: caught (booked: evidence), or down (plan 170 phase 6: the sack falls where they fell) */
  lost(uid: number, why: "caught" | "down"): void;
  /** (plan 170 phase 6) a sack lying on the ground picked up (a Drop of SACK.item): anyone's — an officer's is evidence */
  pick(client: WorldClient, p: Player, d: Drop): boolean;
  /** (plan 169 phase 5) the hot cash on them, the bag's with it (a search finds it) */
  hotOf(uid: number): number;
  /** (plan 170 phase 1; the tests', offline) what's written of someone as it changes, read when they come; the
   *  town's day as written, and read when the room wakes */
  kept?: ((uid: number, k: CrimeKept) => void) | null;
  keptOf?: ((uid: number) => CrimeKept | null) | null;
  dayKept?: ((day: number, d: CrimeDay) => void) | null;
  dayOf?: ((day: number) => CrimeDay | null) | null;
  /** (plan 170 phase 9; the tests') which listed cars are hot orders, said outright */
  hotFor?: ((objId: string) => boolean) | null;
  /** (plan 170 phase 12) their face covered, and nobody saw them cover it: the law has no name for what they do */
  masked?: (p: Player) => boolean;
  /** (plan 170 phase 14) the police have their name now: Nico's warning on the burner */
  named?: (uid: number) => void;
  /** (plan 170 phase 13; the tests') how long a player's hand-over takes, said outright */
  robMs?: number | null;
  /** (phase 12) in Nico's back room, a Boss: the stars fall faster */
  lyingLow?: (p: Player) => boolean;
}

interface Rec {
  uid: number;
  hot: number;
  /** (plan 170 phase 1) when hot cash was last added to (its heat); the goods taken; read from the API yet; what
   *  was last written */
  hotAt: number;
  goods: Good[];
  loaded: boolean;
  kept: string;
  /** (plan 170 phase 4) someone down being searched: who, done at */
  search: { key: string; id: string; name: string; until: number } | null;
  /** (phase 13) a player being robbed: the hand-over or, down, the search — where they stood as it began */
  rob: {
    sid: string;
    uid: number;
    name: string;
    until: number;
    ms: number;
    down: boolean;
    x: number;
    y: number;
  } | null;
  /** the order taken (its id) */
  order: string;
  picked: Set<string>;
  wired: Set<string>;
  /** (plan 153) the car being picked (its object), since */
  picking: string;
  /** (plan 170 phase 7) its lock under the pick (the answer's the server's), the picks left of the set, a slim jim's
   *  feel for the rod (done at) */
  lock: { id: string; K: LockSecret; S: LockState } | null;
  picks: number;
  slim: { id: string; until: number } | null;
  /** (plan 170 phase 8) under the dash of a car: the pair found, the coughs' zero (server ms), taps landed, flooded
   *  till; the snips at an alarm (the car, done at) */
  wire: { id: string; zero: number; coughs: readonly number[]; taps: number; flood: number } | null;
  /** (plan 170 phase 9) a hot car driven off: its tracker — the police told at `until` unless it's pulled */
  track: { obj: string; until: number; pulled: boolean; pulling: number; told: boolean } | null;
  /** (plan 170 phase 10) cars with my cold plates on; fitting a set (the car, done at); Dino's last wave-off */
  cold: Set<string>;
  /** (plan 170 phase 11) what the fence has taken off them today (§ of hot cash and goods' worth) */
  fenced: { day: number; n: number } | null;
  plating: { id: string; until: number } | null;
  waved: number;
  snip: { id: string; until: number } | null;
  /** (phase 14) the last job that paid XP: what, when — what Nico's heard */
  lastJob: { what: string; at: number } | null;
  /** (phase 12) the face covered (MASKS' code; 0 bare), seen pulling it on; the act on its way (to which, done at) */
  mask: number;
  maskSeen: boolean;
  masking: { to: number; until: number } | null;
  /** (plan 153) a delivery at the chop shop */
  deliver: Deliver | null;
  sent: string;
  /** their look last seen (F5a: changed at their wardrobe) */
  look: string;
}
interface Deliver {
  order: string;
  obj: string;
  vid: string;
  stage: "look" | "pull" | "shut";
  at: number;
  pct: number;
  base: number;
  kind: string;
  /** where the car stood (Dino's walk round it) */
  x: number;
  y: number;
  /** (plan 170 phase 10) what's wrong with it, the worst first (those he'll stop at), how many he's named, the
   *  order's whole pay */
  faults: Fault[];
  said: number;
  pay: number;
}
interface Order {
  id: string;
  obj: string;
  kind: string;
  colour: number;
  where: string;
  x: number;
  y: number;
  uid: number;
  until: number;
  /** (plan 170 phase 9) what it pays whole; hot: its owner about, a tracker in it; looked at by its taker */
  pay: number;
  hot: boolean;
  seen: boolean;
  /** a hot car's owner: their name; a gun's been on them till; they've called; gone for good */
  owner?: { name: string; at: number; held: number; called: boolean; gone: boolean; by?: number; callAt?: number };
}

registerFeature((room: WorldRoom) => {
  const recs = new Map<number, Rec>();
  const rec = (uid: number): Rec => {
    let r = recs.get(uid);
    if (!r) {
      r = {
        uid,
        hot: 0,
        hotAt: 0,
        goods: [],
        loaded: false,
        kept: "",
        search: null,
        rob: null,
        order: "",
        picked: new Set(),
        wired: new Set(),
        picking: "",
        lock: null,
        picks: LOCK.picks,
        slim: null,
        wire: null,
        track: null,
        cold: new Set(),
        fenced: null,
        plating: null,
        waved: 0,
        snip: null,
        lastJob: null,
        mask: 0,
        maskSeen: false,
        masking: null,
        deliver: null,
        sent: "",
        look: "",
      };
      recs.set(uid, r);
    }
    return r;
  };
  /** who's aiming at whom, since when (and whether it's been answered) */
  const aims = new Map<string, { target: string; since: number; done: boolean }>();
  /** wallets emptied today (an NPC's key → the day) */
  const emptied = new Map<string, number>();
  /** each till's cash left today */
  const tills = new Map<string, { day: number; left: number }>();
  /** townspeople who drew: their shots to come, till when */
  const draws = new Map<
    string,
    { id: string; sid: string; next: number; left: number; until: number; gun?: typeof SHOTGUN }
  >();
  /** (plan 170 phase 4) the townspeople whose phone's been taken today (their keys) */
  const phoneless = new Set<string>();
  /** (plan 170 phase 3) the calls owed: a townsperson held up and now free — theirs once clear (`bolt`: out of the
   *  robber's sight; let go: `wait` on) */
  const owed = new Map<
    string,
    {
      id: string;
      name: string;
      uid: number;
      who: string;
      since: number;
      wait: number;
      bolt: boolean;
      level: number;
      x: number;
      y: number;
      kind?: "robbery";
    }
  >();
  /** a player told someone has a gun on them (their sid → when) */
  const told = new Map<string, number>();
  /** (plan 153 phase 6) the plan's NPCs' last bark, Dino's count till */
  const barkAt = new Map<string, number>();
  let countUntil = 0;
  let orders: Order[] = [];
  let seq = 0;
  let thinkAt = 0;

  // ── (plan 170 phase 1, F11a) kept by the API: someone's hot cash and goods; the day's wallets and tills ──
  const keptOf = (r: Rec): CrimeKept => ({
    hot: Math.max(0, Math.round(r.hot + (till.of(r.uid)?.n ?? 0))),
    hotAt: Math.round(r.hotAt),
    goods: r.goods.slice(0, GOODS_MAX).map((g) => ({ kind: g.kind, n: Math.round(g.n), at: Math.round(g.at) })),
  });
  const keep = (r: Rec) => {
    if (!r.loaded) return;
    const k = keptOf(r);
    const key = JSON.stringify(k);
    if (key === r.kept) return;
    r.kept = key;
    hooks.kept?.(r.uid, k);
    if (config.offline) return;
    void api.putCrime(r.uid, k).catch((e: unknown) => console.warn(`[crime] ${r.uid}'s state: ${String(e)}`));
  };
  /** what the API kept of them, onto their record — once, when they come (what's in memory wins: they never left) */
  const restore = (r: Rec, k: CrimeKept | null) => {
    r.loaded = true;
    if (k && !r.hot && !r.goods.length) {
      r.hot = Math.max(0, Number(k.hot) || 0);
      r.hotAt = Number(k.hotAt) || 0;
      r.goods = (k.goods ?? []).filter((g) => g && typeof g.kind === "string").slice(0, GOODS_MAX);
    }
    r.kept = JSON.stringify(keptOf(r));
    const p = playerOfUid(r.uid);
    if (p) sack(p);
    sync(r.uid, true);
  };
  let dayKept = "";
  let dayLoaded = -1;
  const dayNow = (d: number): CrimeDay => ({
    wallets: [...emptied].filter(([, at]) => at === d).map(([k]) => k),
    tills: Object.fromEntries([...tills].filter(([, t]) => t.day === d).map(([k, t]) => [k, Math.round(t.left)])),
  });
  const takeDay = (d: number, k: CrimeDay | null) => {
    if (!k) return;
    for (const key of k.wallets ?? []) if (!emptied.has(key)) emptied.set(key, d);
    for (const [b, left] of Object.entries(k.tills ?? {}))
      if (tills.get(b)?.day !== d) tills.set(b, { day: d, left: Math.max(0, Number(left) || 0) });
  };
  /** each think: today's read once (a new day: read again — nothing there), what's changed written */
  const keepDay = () => {
    const d = day();
    if (dayLoaded !== d) {
      dayLoaded = d;
      dayKept = "";
      if (config.offline) takeDay(d, hooks.dayOf?.(d) ?? null);
      else
        void api.crimeDay(d).then(
          (k) => takeDay(d, k),
          (e: unknown) => console.warn(`[crime] the day: ${String(e)}`),
        );
      return;
    }
    const k = dayNow(d);
    const key = JSON.stringify(k);
    if (key === dayKept) return;
    const first = dayKept === "";
    dayKept = key;
    if (first && !k.wallets.length && !Object.keys(k.tills).length) return;
    hooks.dayKept?.(d, k);
    if (config.offline) return;
    void api.putCrimeDay(d, k).catch((e: unknown) => console.warn(`[crime] the day: ${String(e)}`));
  };

  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  const playerOfUid = (uid: number) =>
    [...room.state.players.values()].find((q) => q.uid === uid && !q.bot) as Player | undefined;
  // (plan 153 phase 1: every word in both languages — the client picks)
  const say = (p: Player, en: string, pt: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(p.sid);
    if (c) room.send(c, "toast", { ...bi(en, pt), tone });
  };
  const exempt = (p: Player) =>
    p.bot || !!room.strike?.claims(p.sid) || (p.admin && hasPower(p.powers, "unhurt")) || inStrikeCompound(p.x, p.y);
  /** (plan 170 phase 7) cars with a window broken to get in (their objects): open to anyone, worth less; the locks'
   *  salt (the room's own: the answer can't be worked out outside it) */
  const brokeIn = new Set<string>();
  const SALT = `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const hired = (p: Player) => room.jobs?.of(p.uid).some((j) => j.job === "criminal" && j.hired) ?? false;
  const rankNow = (p: Player) => rankOf(room.jobs?.of(p.uid).find((j) => j.job === "criminal")?.xp ?? 0);
  const free = (p: Player) => !p.downAt && (!p.busy || p.busy === PICK_BUSY) && !room.law?.bound(p.sid);
  const xp = (p: Player, n: number, detail: string) => {
    if (hired(p) && n > 0) {
      void room.jobs?.done(p, "criminal", 0, n, detail);
      // (plan 170 phase 14: what Nico hears of it)
      rec(p.uid).lastJob = { what: detail, at: Date.now() };
    }
  };
  /** an NPC's line, both languages (under 255 bytes: cast.ts wire) */
  const npcSay = (n: Npc, line: readonly [string, string]) => {
    n.say = wire(biOf({ en: line[0], pt: line[1] }));
    n.sayAt = Date.now();
  };
  const lineFor = (key: string, list: readonly (readonly [string, string])[]) =>
    lineOf(list, `${key}:${Math.floor(Date.now() / 1000)}`);
  /** the server's own sight from an eye to a spot (the law's) */
  const seen = (level: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    room.sight?.(level, a, b) ?? true;
  const eyeOf = (p: Player) => ({ x: p.x, y: p.y, z: overFloor(p.level, p.z) + 1.5 });
  /** a townsperson's eye (the land's height under them out on it — as the law's npcZ) */
  const npcEye = (level: number, x: number, y: number) => ({
    x,
    y,
    z: (room.gridFor(0, level).onLand(x, y) ? room.groundOf(0, level, x, y) : 0) + 1.5,
  });

  // ── mine, on the wire ──
  const selfOf = (r: Rec): CrimeSelf => ({
    hot: Math.round(r.hot),
    order: r.order,
    bag: till.wire(r.uid),
    drill: till.drillOf(r.uid),
    take: takeOf(r.uid),
    victims: fear
      .mine(r.uid)
      .map((v) => ({ id: v.id, stance: v.stance, mood: moodOf(v), taken: v.taken, phone: !v.noPhone })),
    goods: r.goods.map((g) => ({ kind: g.kind, n: g.n, at: g.at })),
    search: r.search ? { npc: r.search.id, until: r.search.until } : null,
    rob: r.rob ? { sid: r.rob.sid, name: r.rob.name, until: r.rob.until, ms: r.rob.ms, down: r.rob.down } : null,
    picked: [...r.picked],
    picks: r.picks,
    track: r.track ? { until: r.track.until, pulled: r.track.pulled, pulling: r.track.pulling || undefined } : null,
    slim: r.slim ? { until: r.slim.until, ms: LOCK.slimMs * T } : null,
    wired: [...r.wired],
    held: fear
      .mine(r.uid)
      .filter((v) => v.stance !== "freeze" && !v.take && (!v.taken || !v.noPhone))
      .map((v) => v.id),
    cond: condOf(r),
    deliver:
      r.deliver && r.deliver.stage !== "shut"
        ? {
            stage: r.deliver.stage,
            pct: r.deliver.pct,
            faults: r.deliver.faults
              .slice(0, r.deliver.said)
              .map((f) => ({ line: f.line, n: Math.round(r.deliver ? r.deliver.pay * f.off : 0) })),
            pay: r.deliver.stage === "pull" ? r.deliver.base : undefined,
          }
        : null,
    cold: [...r.cold],
    fence: {
      left: fenceLeft(r, rankOf(room.jobs?.of(r.uid).find((j) => j.job === "criminal")?.xp ?? 0), Date.now()),
      cut: r.hot >= 1 ? fenceCut((Date.now() - (r.hotAt || Date.now())) / T) : 0,
    },
    plating: r.plating ? { until: r.plating.until, ms: PLATES.ms * T } : null,
    mask: maskOfCode(r.mask),
    maskSeen: r.mask > 0 && r.maskSeen,
  });
  const takeOf = (uid: number) => {
    const v = fear.mine(uid).find((q) => q.take);
    return v ? { npc: v.id, until: v.take, ms: v.takeMs } : null;
  };
  /** (plan 153 phase 5) my order's car's condition now: driven, its live damage; parked, its last */
  const condOf = (r: Rec): number => {
    const o = r.order ? orders.find((q) => q.id === r.order) : undefined;
    if (!o) return -1;
    const f = faultsOf(o.obj);
    return f ? Math.round(faultsCond(f) * 100) / 100 : -1;
  };
  /** (plan 170 phase 11) what the fence will still take off them today */
  const fenceLeft = (r: Rec, rank: number, now: number) =>
    Math.max(0, fenceDay(rank) - (r.fenced?.day === day(now) ? r.fenced.n : 0));
  /** (plan 170 phase 10) an officer on duty in sight of the yard */
  // ── (plan 170 phase 12, F5a) the mask ──
  /** everyone's told who's covered (the avatar's: nothing new on the Player — it's at 64 fields) */
  const masks = (to?: WorldClient) => {
    const m: Record<string, number> = {};
    for (const q of room.state.players.values()) {
      const k = recs.get(q.uid)?.mask ?? 0;
      if (k) m[q.sid] = k;
    }
    if (to) room.send(to, "crime:masks", m);
    else room.broadcast("crime:masks", m);
  };
  /** who'd see them pull it on: a townsperson near, an officer further, the way clear */
  const maskWitness = (p: Player): string => {
    const eye = eyeOf(p);
    for (const q of room.state.players.values())
      if (
        q.sid !== p.sid &&
        room.law?.officer(q) &&
        sameStreet(q.level, p.level) &&
        Math.hypot(q.x - p.x, q.y - p.y) <= MASK.cop &&
        seen(p.level, eyeOf(q), eye)
      )
        return q.name;
    for (const n of room.npcMind?.lookers(p.level, p.x, p.y, MASK.npc) ?? [])
      if (seen(p.level, npcEye(p.level, n.x, n.y), eye)) return n.name;
    return "";
  };
  const inBackRoom = (p: Player) =>
    hired(p) &&
    rankNow(p) >= BACK_ROOM.rank &&
    p.level === contactLevel() &&
    Math.hypot(p.x - CONTACT.x, p.y - CONTACT.y) <= BACK_ROOM.r;
  const lawAbout = (p: Player) =>
    [...room.state.players.values()].some(
      (q) => q.sid !== p.sid && room.law?.officer(q) && Math.hypot(q.x - FENCE.x, q.y - FENCE.y) < YARD_WATCH,
    );
  /** (plan 170 phase 10, F7a) what's wrong with a car, the whole of it: dents, what's off it, glass, lamps, tyres,
   *  the dirt, bullet holes — and how it was got into */
  const faultsOf = (obj: string): Fault[] | null => {
    const v = vehicleOf(obj);
    const window = brokeIn.has(obj);
    if (v)
      return faults(parseDamage(v.dmg), { grime: v.grime, holes: v.holes ? v.holes.split(";").length : 0, window });
    const ob = room.state.objects.get(obj);
    if (!ob) return null;
    const pr = fromSchema(ob).props ?? {};
    const holes = typeof pr.holes === "string" && pr.holes ? pr.holes.split(";").length : 0;
    return faults(parseDamage(typeof pr.dmg === "string" ? pr.dmg : ""), {
      grime: Number(pr.grime) || 0,
      holes,
      window,
    });
  };
  const sync = (uid: number, force = false) => {
    const r = recs.get(uid);
    if (!r) return;
    const self = selfOf(r);
    const s = JSON.stringify(self);
    if (!force && s === r.sent) return;
    r.sent = s;
    const p = playerOfUid(uid);
    const c = p ? clientOf(p.sid) : undefined;
    if (c) room.send(c, "crime", self);
  };

  const OWNER_NAMES = ["Mr Hale", "Ms Brandt", "Mr Okafor", "Ms Lindqvist", "Mr Varga", "Ms Duarte"] as const;
  const OWNER_LOOK = JSON.stringify({
    gender: "masculine",
    skin: "#c99b78",
    hair: "short",
    hairColor: "#3a2c20",
    top: "shirt",
    topColor: "#5b6b7a",
    bottom: "trousers",
    bottomColor: "#2f2f33",
    shoes: "loafers",
  });
  // ── the contact and the fence (the plan's own NPCs, like the law's officers) ──
  const contactLevel = () => spaceStoreyOf(CONTACT.key, CONTACT.storey)?.index ?? -1;
  const makeNpc = (id: string, name: string, role: string, look: string, at: { x: number; y: number; a: number }) => {
    const npc = new Npc();
    npc.id = id;
    npc.kind = "folk";
    Object.assign(npc, { x: at.x, y: at.y, z: 0, level: 0, a: ANIM.idle });
    npc.yaw = faceByte(Math.cos(at.a), Math.sin(at.a));
    npc.name = name;
    npc.role = role;
    npc.look = look;
    npc.mood = "";
    room.state.npcs.set(id, npc);
    return npc;
  };
  const contact = makeNpc(
    CONTACT_ID,
    CONTACT.name,
    "The contact\x1fO contato",
    JSON.stringify({
      gender: "masculine",
      skin: "#b98a68",
      hair: "short",
      hairColor: "#1c1816",
      top: "shirt",
      topColor: "#2b2b30",
      outer: "sportcoat",
      outerColor: "#3a2c26",
      bottom: "trousers",
      bottomColor: "#18181b",
      shoes: "boots",
    }),
    CONTACT,
  );
  const fence = makeNpc(
    FENCE_ID,
    FENCE.name,
    "The fence\x1fO receptador",
    JSON.stringify({
      gender: "masculine",
      skin: "#d9b08c",
      hair: "curly",
      hairColor: "#6b4a2e",
      top: "tee",
      topColor: "#6b6f55",
      outer: "denim",
      outerColor: "#34465e",
      bottom: "jeans",
      bottomColor: "#2a3346",
      shoes: "boots",
      accessory: "cap",
    }),
    FENCE,
  );
  // (plan 153 phase 6: Nico on his phone — texting —, sat on the seat he stands by if the room has one)
  contact.act = "text";
  // (the contact's floor is the world's: the bar's upstairs, its index as laid — put there once it's known)
  const placeContact = () => {
    const lv = contactLevel();
    if (lv < 0 || contact.level === lv) return;
    contact.level = lv;
    const g = room.gridFor(0, lv);
    for (const [dx, dy] of [
      [0, 0],
      [0.6, 0],
      [-0.6, 0],
      [0, 0.6],
      [0, -0.6],
      [1.1, 0],
      [-1.1, 0],
      [0, 1.1],
      [0, -1.1],
    ]) {
      const seat = g.seatAt(CONTACT.x + dx, CONTACT.y + dy);
      if (!seat) continue;
      const at = g.seatSpot(CONTACT.x + dx, CONTACT.y + dy);
      contact.x = at.x;
      contact.y = at.y;
      contact.a = ANIM.sit;
      contact.yaw = seat.front ? seatByte(seat) : seatFacing(seat.rot);
      return;
    }
  };
  /** (plan 153 phase 5–6) Dino back at his barrel, facing the yard */
  const fenceHome = () => {
    fence.x = FENCE.x;
    fence.y = FENCE.y;
    fence.a = ANIM.idle;
    fence.yaw = faceByte(Math.cos(FENCE.a), Math.sin(FENCE.a));
  };

  // ── the tills ──
  const tillLeft = (building: string) => {
    const d = day();
    let t = tills.get(building);
    if (!t || t.day !== d) {
      t = { day: d, left: tillCash(building, d) };
      tills.set(building, t);
    }
    return t.left;
  };
  const tillTake = (building: string, n: number) => {
    const left = tillLeft(building);
    const k = Math.min(left, n);
    const t = tills.get(building);
    if (t) t.left = left - k;
    return k;
  };
  const buildingOf = (key: string) => buildingsFor(editsNow()).find((b) => b.key === key);
  const buildingName = (key: string) => buildingOf(key)?.name ?? key;

  // ── a gun on someone (phase 1) ──
  /** who `p` has their gun on now, if anyone: a player ("p:<sid>") or a townsperson ("n:<id>") */
  const targetOf = (p: Player): string => {
    // (an officer on duty holds no one up — their gun's the law's, plan 146)
    if (!p.gun || (p.mv & MV_AIM) === 0 || !free(p) || exempt(p) || room.law?.officer(p)) return "";
    // (plan 170 phase 2: pepper spray in the eyes — no aim to speak of)
    if (fear.blind(p.sid, Date.now())) return "";
    // (a gun on them through a wall isn't on them: the server's own sight, as the law's)
    const eye = eyeOf(p);
    // (aiming, the body stands bladed: its facing AIM_BLADE right of the look, which the gun is along — shared beam.ts)
    const yaw = byteToYaw(p.yaw) - AIM_BLADE;
    let best = "";
    let bd = AIM_REACH + 1;
    for (const q of room.state.players.values()) {
      if (q.sid === p.sid || q.bot || q.downAt || !sameStreet(q.level, p.level) || exempt(q)) continue;
      if (!aimedAt(p.x, p.y, yaw, q.x, q.y)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd && seen(p.level, eye, { x: q.x, y: q.y, z: overFloor(q.level, q.z) + 1.5 }))
        [best, bd] = [`p:${q.sid}`, d];
    }
    for (const n of room.state.npcs.values()) {
      if ((!n.id.startsWith("place:") && !n.id.startsWith(OWNER_ID)) || n.level !== p.level || n.car) continue;
      if (!aimedAt(p.x, p.y, yaw, n.x, n.y)) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < bd && seen(p.level, eye, npcEye(n.level, n.x, n.y))) [best, bd] = [`n:${n.id}`, d];
    }
    return best;
  };
  room.onMessage("crime:safe", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    if (p && !exempt(p)) till.safe(p, Date.now());
  });
  /** A clerk at work at a till: theirs the robbery's (the building's key), else null. */
  const tillOf = (h: NonNullable<ReturnType<NonNullable<WorldRoom["npcMind"]>["held"]>>) =>
    h.work && TILL_JOBS.includes(h.work.job) && !NO_TILL.includes(h.work.building) ? h.work.building : null;
  /** (plan 153 phase 2) a townsperson's friends about: others near them, out and on their feet */
  const friendsOf = (id: string, level: number, x: number, y: number) =>
    (room.npcMind?.lookers(level, x, y, 8) ?? []).filter((n) => n.id !== id).length;

  /** A townsperson at gunpoint, AIM_MS on: by temper — or a robbery, at their till. */
  const npcAimed = (p: Player, id: string, now: number) => {
    // (plan 170 phase 9: a hot car's owner — hands up, and no call while the gun's on them)
    if (id.startsWith(OWNER_ID)) return ownerAimed(p, id, now);
    const h = room.npcMind?.held(id);
    if (!h || h.mode === "flee" || h.mode === "down" || till.holds(h.key) || draws.has(h.key)) return;
    if (fear.has(h.key)) return;
    const building = tillOf(h);
    if (building) {
      till.start(p, id, h, building, now);
      return;
    }
    // (plan 170 phase 2: fear's theirs from here — features/crime-fear.ts; seen by whoever's near)
    // (phase 3, F2a: no alarm of the victim's own any more — whoever saw it may call, and they once they're clear)
    if (!fear.aimed(p, h, now)) return;
    room.law?.crime("holdup", p, { npc: id });
    bystanders(p, h.level, h.x, h.y, id);
  };
  /** (plan 170 phase 3) the others near who see a gun come out — those not already phoning: most run, some get
   *  down where they are, a few film it */
  const bystanders = (p: Player, level: number, x: number, y: number, but: string) => {
    for (const n of room.npcMind?.lookers(level, x, y, 12) ?? []) {
      if (n.id === but || fear.has(n.key)) continue;
      const h = room.npcMind?.held(n.id);
      if (!h || h.act === "phone" || h.mode === "duck" || h.mode === "flee" || h.mode === "down") continue;
      if (!seen(level, npcEye(level, n.x, n.y), eyeOf(p))) continue;
      const k = hash01(`by:${n.key}:${day()}`);
      if (k < 0.5) room.npcMind?.runFrom(n.key, p.x, p.y, 25, 20_000);
      else if (k < 0.8) room.npcMind?.duck(n.key, 8000);
      else room.npcMind?.gesture?.(n.key, "film", 6000);
    }
  };
  /** A townsperson off from a gun: away. */
  const run = (p: Player, key: string) => room.npcMind?.runFrom(key, p.x, p.y);
  /** A player with a gun on them: told (again every few seconds while it's on them). */
  const playerAimed = (p: Player, q: Player, now: number) => {
    if (now - (told.get(q.sid) ?? 0) < 4000) return;
    told.set(q.sid, now);
    const c = clientOf(q.sid);
    if (c) room.send(c, "crime:aimed", { by: p.name, sid: p.sid });
  };

  /** (plan 170 phase 6) the sacks lying on the ground (by their Drop's id): what's in each, whose it was */
  const sacks = new Map<
    string,
    { hot: number; hotAt: number; goods: Good[]; from: number; name: string; at: number }
  >();
  const SACK_MS = Number(process.env.YUTOPIA_SACK_MS) || SACK.ms;
  // ── (plan 153 F1a) the loot sack: in the left hand while there's hot cash or a bag (Player.held "sack", its § in
  // heldAt — a toy kind, never put away by held.ts); not over something else in the hand ──
  const sack = (p: Player) => {
    const r = recs.get(p.uid);
    const bag = till.of(p.uid);
    const n = Math.round((r?.hot ?? 0) + (bag?.n ?? 0) + goodsWorth(r?.goods ?? []));
    const want = n > 0 || !!bag;
    if (want && (p.held === "" || p.held === "sack")) {
      if (p.held !== "sack") p.held = "sack";
      // (its § rounded to tens: a fresh heldAt only when it's grown or shrunk enough to show)
      const at = Math.round(n / 10) * 10;
      if (p.heldAt !== at) p.heldAt = at;
    } else if (!want && p.held === "sack") {
      p.held = "";
      p.heldAt = 0;
    }
  };

  // ── (plan 153 phase 2; plan 170 phase 2) what a held-up townsperson hands over, once the hand-over's done ──
  /** all a townsperson has on them but the phone, into the robber's sack: the wad by how they look, a watch,
   *  jewellery (once a day: the day's emptied are kept) — what it came to, said */
  const strip = (r: Rec, key: string, look: string | undefined, now: number) => {
    const d = day(now);
    if (emptied.get(key) === d) return null;
    emptied.set(key, d);
    const w = wealthOf(look);
    const n = npcWallet(key, d, w);
    r.hot += n;
    r.hotAt = now;
    const got: Good[] = carried(key, w, look).map((kind) => ({ kind, n: goodWorth(kind, key), at: now }));
    addGoods(r, got);
    return { n, got };
  };
  const addGoods = (r: Rec, got: Good[]) => {
    r.goods = [...r.goods, ...got].slice(-GOODS_MAX);
  };
  const goodsLine = (got: Good[], pt: boolean) =>
    got.length ? ` + ${got.map((g) => (GOODS[g.kind]?.name ?? [g.kind, g.kind])[pt ? 1 : 0]).join(", ")}` : "";
  const give = (p: Player, v: Victim, now: number, dropped: boolean) => {
    const r = rec(p.uid);
    const t = strip(r, v.key, room.state.npcs.get(v.id)?.look, now);
    if (!t)
      return say(
        p,
        `${v.name} has nothing on them — taken already today.`,
        `${v.name} está sem nada — já levaram hoje.`,
        "warn",
      );
    sack(p);
    say(
      p,
      `${dropped ? `${v.name} threw it down` : `From ${v.name}`}: ${fmtMoney(t.n)}${goodsLine(t.got, false)} — hot till the fence has it.`,
      `${dropped ? `${v.name} jogou no chão` : `De ${v.name}`}: ${fmtMoney(t.n)}${goodsLine(t.got, true)} — quente até o receptador.`,
    );
    xp(p, XP.holdup, v.name);
  };
  const givePhone = (p: Player, v: Victim, now: number) => {
    const r = rec(p.uid);
    addGoods(r, [{ kind: "phone", n: goodWorth("phone", v.key), at: now }]);
    owed.delete(v.key);
    phoneless.add(v.key);
    sack(p);
    say(p, `${v.name}'s phone — they'll call no one.`, `O celular de ${v.name} — não vai ligar pra ninguém.`);
  };
  const fear = crimeFear(room, {
    T,
    masked: (p) => (recs.get(p.uid)?.mask ?? 0) > 0,
    playerOfUid: (uid) => playerOfUid(uid),
    clientOf: (sid) => clientOf(sid),
    aimOf: (sid) => aims.get(sid)?.target ?? "",
    free,
    friendsOf: (id, level, x, y) => friendsOf(id, level, x, y),
    npcSay: (n, line) => npcSay(n, line),
    say,
    sync: (uid, force) => sync(uid, force),
    give,
    givePhone,
    phoneless: (key) => phoneless.has(key),
    // (the few who carry, the muzzle off them: their shots, then they run — as plan 147's draw)
    draw: (p, v, now) => {
      const ms = DRAW.first + DRAW.every * DRAW.shots + 400;
      room.npcMind?.draw(v.key, ms * 2, p.x, p.y);
      draws.set(v.key, { id: v.id, sid: p.sid, next: now + DRAW.first, left: DRAW.shots, until: now + ms * 2 });
    },
    // (plan 170 phase 3, F2a: bolted or let go — their own call, once they're clear and the robber's had time to be
    // gone: stoppable, and never made by someone down or whose phone was taken)
    released: (v, why, p, now) => {
      if (why === "gone" || why === "draw" || !p || !v.heldEver) return;
      if (why === "left") room.npcMind?.runFrom(v.key, p.x, p.y);
      if (v.noPhone) return;
      owed.set(v.key, {
        id: v.id,
        name: v.name,
        uid: p.uid,
        who: p.name,
        since: now,
        wait:
          (why === "bolt"
            ? OWN_CALL.bolt
            : OWN_CALL.min + hash01(`call:${v.key}:${now}`) * (OWN_CALL.max - OWN_CALL.min)) * T,
        bolt: why === "bolt",
        level: v.level,
        x: v.x,
        y: v.y,
      });
    },
  });

  const till = crimeTill(room, {
    T,
    masked: (p) => (recs.get(p.uid)?.mask ?? 0) > 0,
    playerOfUid: (uid) => playerOfUid(uid),
    clientOf: (sid) => clientOf(sid),
    aimOf: (sid) => aims.get(sid)?.target ?? "",
    free,
    hired,
    rankOf: (p) => rankNow(p),
    npcSay: (n, line) => npcSay(n, line),
    say,
    sync: (uid, force) => sync(uid, force),
    sack: (p) => sack(p),
    xp,
    addHot: (uid, n, now) => {
      const r = rec(uid);
      r.hot += n;
      r.hotAt = now;
    },
    tillLeft: (b) => tillLeft(b),
    tillTake: (b, n) => tillTake(b, n),
    buildingName: (b) => buildingName(b),
    seen,
    eyeOf,
    npcEye,
    owe: (key, o) => owed.set(key, { ...o, since: Date.now(), bolt: false, kind: "robbery" }),
    // (the shotgun from under the counter: two shots, heavier — then they're down behind it)
    gun: (p, t, now) => {
      const ms = SHOTGUN.first + SHOTGUN.every * SHOTGUN.shots + 400;
      room.npcMind?.draw(t.key, ms * 2, p.x, p.y);
      const n = room.state.npcs.get(t.npc);
      if (n) n.act = "draw2";
      draws.set(t.key, {
        id: t.npc,
        sid: p.sid,
        next: now + SHOTGUN.first,
        left: SHOTGUN.shots,
        until: now + ms * 2,
        gun: SHOTGUN,
      });
    },
    // (the safe drilled today: kept with the day's tills, as `safe:<building>` emptied)
    mark: (key) => {
      tills.set(key, { day: day(), left: 0 });
    },
    marked: (key) => tills.get(key)?.day === day() && tills.get(key)?.left === 0,
  });

  // ── a draw: their shots at whoever held them up — (plan 153) only where they see them ──
  const drawTick = (now: number) => {
    for (const [key, d] of draws) {
      if (now < d.next) continue;
      const q = room.state.players.get(d.sid);
      const n = room.state.npcs.get(d.id);
      const h = room.npcMind?.held(d.id);
      if (!q || !n || !h || d.left <= 0 || now > d.until) {
        draws.delete(key);
        room.npcMind?.letGo(key);
        if (q && h) run(q, key);
        continue;
      }
      // (out of their sight — round a corner, behind a wall: no shot, they hold the aim)
      if (q.level !== n.level || !seen(n.level, npcEye(n.level, n.x, n.y), eyeOf(q))) {
        d.next = now + 250;
        continue;
      }
      d.left--;
      const G = d.gun ?? DRAW;
      d.next = now + G.every;
      room.npcMind?.face(key, q.x, q.y);
      const far = Math.hypot(q.x - n.x, q.y - n.y);
      const hit = !q.downAt && far <= G.reach && Math.random() < G.hit * (1 - far / (G.reach * 1.5));
      if (hit) {
        room.survival?.hurt(q.sid, G.dmg);
        q.hitAt = now;
        q.hitYaw = Math.atan2(n.y - q.y, n.x - q.x);
      }
      const shot = {
        npc: d.id,
        sid: q.sid,
        ox: n.x,
        oy: n.y,
        oz: 1.35,
        x: q.x + (hit ? 0 : (Math.random() - 0.5) * 2),
        y: q.y + (hit ? 0 : (Math.random() - 0.5) * 2),
        z: 1.1,
        hit,
        ...(d.gun ? { gun: "shotgun" } : {}),
      };
      for (const c of room.clients as WorldClient[]) {
        const o = room.state.players.get(c.sessionId);
        if (o && sameStreet(o.level, n.level) && Math.hypot(o.x - n.x, o.y - n.y) < 120)
          room.send(c, "crime:npcshot", shot);
      }
    }
  };

  // ── the held-up, each think: facing whoever holds them; let go early (the holder off, the gun away); a runner's call
  // once out of sight; hands down at their time (and their call: the law's alarm) ──
  const holdsTick = (now: number) => {
    // (plan 170 phase 3) the calls owed: a victim clear of the robber phones — unless they're down, or held again
    for (const [key, o] of owed) {
      const at = room.npcMind?.where(key);
      if (!at || at.down || now - o.since > 5 * 60_000 * T) {
        owed.delete(key);
        continue;
      }
      if (fear.has(key)) continue;
      if (now - o.since < o.wait) continue;
      const p = playerOfUid(o.uid);
      // (one who bolted calls once out of the robber's sight, or far enough; one let go, when their time's up)
      const clear =
        !p ||
        p.level !== at.level ||
        Math.hypot(p.x - at.x, p.y - at.y) > RUN_CALL.far ||
        !seen(at.level, npcEye(at.level, at.x, at.y), eyeOf(p));
      if (o.bolt && !clear) continue;
      // (they can't just now — mid-step, at something: again next think)
      if (room.law?.call?.(o.kind ?? "holdup", { uid: o.uid, name: o.who }, o, { key, name: o.name }, OWN_CALL.ms))
        owed.delete(key);
    }
  };

  // ── cars to order (phase 5) ──
  /** where a car is: the building it's near (its name, named on the client: "near the X"), "" none */
  const whereOf = (x: number, y: number) => {
    let best = "";
    let bd = 90;
    for (const b of buildingsFor(editsNow())) {
      const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - y);
      if (d < bd) [best, bd] = [b.name, d];
    }
    return best;
  };
  /** a dropped or lapsed order's car: its lock and wires theirs no more */
  const forget = (r: Rec, obj: string) => {
    r.picked.delete(obj);
    for (const id of [...r.wired]) if (id === obj || room.state.vehicles.get(id)?.obj === obj) r.wired.delete(id);
  };
  const refill = (now: number) => {
    // (lapsed: off the list — its taker told)
    for (const o of orders)
      if (o.uid && now > o.until && !recs.get(o.uid)?.deliver) {
        const p = playerOfUid(o.uid);
        const r = recs.get(o.uid);
        if (r?.order === o.id) {
          r.order = "";
          forget(r, o.obj);
          sync(o.uid, true);
        }
        if (p)
          say(
            p,
            "The contact: too slow — that car's off the list.",
            "O contato: lento demais — esse carro saiu da lista.",
            "warn",
          );
        o.uid = -1;
      }
    // (plan 170 phase 0: one nobody took that's out being driven is off the list)
    orders = orders.filter((o) => o.uid >= 0 && room.state.objects.has(o.obj) && (o.uid > 0 || !vehicleOf(o.obj)));
    // (the tests' word on which are hot: those listed otherwise, not taken, listed again)
    const hf = hooks.hotFor;
    if (hf) orders = orders.filter((o) => o.uid !== 0 || o.hot === hf(o.obj));
    if (orders.length >= ORDERS) return;
    const cars = (room.carSeat?.orderable() ?? []).filter(
      (c) => ORDER_KINDS.includes(carKindOf(c.model)) && !orders.some((o) => o.obj === c.id),
    );
    // (the same pick for a while: shuffled by the hour)
    const hour = Math.floor(now / 3_600_000);
    cars.sort((a, b) => hash01(`${a.id}:${hour}`) - hash01(`${b.id}:${hour}`));
    for (const c of cars.slice(0, ORDERS - orders.length)) {
      const kind = carKindOf(c.model);
      const spec = lockOf(kind, c.id);
      const hot = hooks.hotFor ? hooks.hotFor(c.id) : hash01(`hot:${c.id}:${hour}`) < HOT.share;
      const o: Order = {
        id: `o${(++seq).toString(36)}`,
        obj: c.id,
        kind,
        colour: c.colour,
        where: whereOf(c.x, c.y),
        x: Math.round(c.x),
        y: Math.round(c.y),
        uid: 0,
        until: 0,
        pay: orderBase(kind, spec.old, spec.pins, Math.hypot(c.x - FENCE.x, c.y - FENCE.y), hot),
        hot,
        seen: false,
      };
      if (hot)
        o.owner = {
          name: OWNER_NAMES[Math.floor(hash01(`owner:${c.id}`) * OWNER_NAMES.length)],
          at: now,
          held: 0,
          called: false,
          gone: false,
        };
      orders.push(o);
      texted(o);
    }
  };
  /** (plan 170 phase 9, F6a) Nico's text when a car comes onto the list: to those it's open to — the burner buzzes */
  const texted = (o: Order) => {
    const col = CAR_COLOUR_NAMES[o.colour] ?? ["", ""];
    const [ken, kpt] = kindName(o.kind);
    const mins = Math.round((o.hot ? HOT.ms : ORDER_MS) / 60_000);
    for (const p of room.state.players.values()) {
      if (p.bot || !hired(p) || rankNow(p) < (o.hot ? HOT.rank : ORDER_RANK)) continue;
      const c = clientOf(p.sid);
      if (!c) continue;
      room.send(c, "crime:buzz", {});
      const en = `${col[0]} ${ken}${o.where ? `, by the ${o.where}` : ""}, ${fmtMoney(o.pay)}, ${mins} min${o.hot ? " — hot: the owner's about, and it's tracked" : ""}.`;
      const pt = `${kpt} ${col[1]}${o.where ? `, perto de ${o.where}` : ""}, ${fmtMoney(o.pay)}, ${mins} min${o.hot ? " — quente: o dono tá por perto, e tem rastreador" : ""}.`;
      say(p, `Nico: ${en}`, `Nico: ${pt}`);
      // (plan 173: and on the phone, his thread)
      jobText(p.uid, "nico", en, pt);
    }
  };
  // ── (plan 170 phase 9) a hot car's owner: by it a while, away a while; sees a break-in (a call at once) unless a
  // gun's on them — then their hands are up, and they call once they've been let go a while ──
  const ownerNpc = (o: Order) => room.state.npcs.get(`${OWNER_ID}${o.id}`);
  const ownerThere = (o: Order, now: number) => {
    if (!o.owner || o.owner.gone) return false;
    if (o.owner.held) return true;
    // (by it from the listing, then away a while, and back)
    return (now - o.owner.at) % ((HOT.there + HOT.away) * T) < HOT.there * T;
  };
  const ownerCalls = (o: Order, p: Player, kind: "breakin" | "holdup" | "theft") => {
    const n = ownerNpc(o);
    if (!o.owner || o.owner.called) return;
    o.owner.called = true;
    room.law?.filed?.(kind, { uid: p.uid, name: p.name }, { level: 0, x: n?.x ?? o.x, y: n?.y ?? o.y }, o.owner.name);
  };
  /** the taker at its door, or off in it: seen by its owner, if they're there and no gun's on them */
  const ownerSees = (o: Order, p: Player, kind: "breakin" | "theft") => {
    const n = ownerNpc(o);
    const now = Date.now();
    if (!n || !o.owner || o.owner.called || now < o.owner.held) return;
    if (Math.hypot(n.x - p.x, n.y - p.y) > HOT.sees) return;
    npcSay(n, lineFor(o.id, OWNER_LINES.mine));
    n.act = "phone";
    ownerCalls(o, p, kind);
    say(
      p,
      `${o.owner.name} saw you — they're calling it in.`,
      `${o.owner.name} viu você — tá ligando pra polícia.`,
      "warn",
    );
  };
  const ownerAimed = (p: Player, id: string, now: number) => {
    const o = orders.find((q) => `${OWNER_ID}${q.id}` === id);
    const n = o ? ownerNpc(o) : undefined;
    if (!o?.owner || !n || o.owner.called) return;
    if (!o.owner.held) {
      npcSay(n, lineFor(o.id, OWNER_LINES.held));
      room.law?.crime("holdup", p, { quiet: true });
    }
    o.owner.held = now + HOT.held * T;
    n.act = "hands";
    o.owner.by = p.uid;
  };
  const ownerTick = (now: number) => {
    for (const o of orders) {
      if (!o.owner) continue;
      const id = `${OWNER_ID}${o.id}`;
      const n = room.state.npcs.get(id);
      const there = o.uid >= 0 && ownerThere(o, now) && !o.owner.gone;
      if (there && !n) {
        const ob = room.state.objects.get(o.obj);
        if (!ob) continue;
        const pose = parkedPose(fromSchema(ob));
        makeNpc(id, o.owner.name, "The owner\x1fO dono", OWNER_LOOK, {
          x: pose.x + Math.cos(pose.a + Math.PI / 2) * 2.4,
          y: pose.y + Math.sin(pose.a + Math.PI / 2) * 2.4,
          a: pose.a - Math.PI / 2,
        });
      } else if (!there && n) room.state.npcs.delete(id);
      if (!n || !there) continue;
      // (a gun on them still: held on; let go — a while, then their call, and they're gone)
      const by = o.owner.by;
      const holder = by ? playerOfUid(by) : undefined;
      if (o.owner.held && holder && aims.get(holder.sid)?.target === `n:${id}`) o.owner.held = now + HOT.held * T;
      if (o.owner.held && now >= o.owner.held) {
        if (n.act === "hands") {
          n.act = "phone";
          o.owner.held = now - 1;
          o.owner.callAt = now + HOT.call * T;
        }
        const at = o.owner.callAt ?? 0;
        if (at && now >= at) {
          if (holder) ownerCalls(o, holder, "holdup");
          o.owner.gone = true;
          room.state.npcs.delete(id);
        }
      }
      // (their car driven off before their eyes)
      const v = vehicleOf(o.obj);
      if (v && !o.owner.called && !(o.owner.held && now < o.owner.held)) {
        const p = o.uid > 0 ? playerOfUid(o.uid) : undefined;
        if (p) ownerSees(o, p, "theft");
        o.owner.gone = true;
        room.state.npcs.delete(id);
      }
    }
    // (an order gone: its owner with it)
    for (const n of [...room.state.npcs.values()])
      if (n.id.startsWith(OWNER_ID) && !orders.some((o) => `${OWNER_ID}${o.id}` === n.id)) room.state.npcs.delete(n.id);
  };
  // ── (plan 170 phase 9) a hot car's tracker: from the first time its taker drives it — the police told where it is
  // unless it's pulled from under the seat (at a stop, 2 s) in time ──
  const trackTick = (r: Rec, p: Player, now: number) => {
    const o = r.order ? orders.find((q) => q.id === r.order) : undefined;
    if (!o?.hot) {
      if (r.track) r.track = null;
      return;
    }
    const v = vehicleOf(o.obj);
    const driving = !!v && v.seats.split("|")[0] === p.sid;
    if (!r.track) {
      if (!driving) return;
      r.track = { obj: o.obj, until: now + HOT.tracker * T, pulled: false, pulling: 0, told: false };
      say(
        p,
        "Nico: it's tracked. Stop somewhere and pull it from under the seat (B) — you have three minutes.",
        "Nico: tem rastreador. Pare em algum lugar e arranque de baixo do banco (B) — você tem três minutos.",
        "warn",
      );
      return sync(r.uid, true);
    }
    const k = r.track;
    if (k.pulled) return;
    if (k.pulling) {
      if (!driving || !v || Math.hypot(v.vx, v.vz) > 1.5) {
        k.pulling = 0;
        sync(r.uid, true);
      } else if (now >= k.pulling) {
        k.pulling = 0;
        k.pulled = true;
        say(p, "The tracker's out — and under your heel.", "O rastreador saiu — e foi pro chão.");
        sync(r.uid, true);
      }
      return;
    }
    if (!k.told && now >= k.until) {
      k.told = true;
      room.law?.filed?.(
        "theft",
        { uid: p.uid, name: p.name },
        { level: 0, x: v?.x ?? p.x, y: v?.z ?? p.y },
        "the car's tracker",
      );
      say(
        p,
        "The tracker talked — the police know where the car is.",
        "O rastreador falou — a polícia sabe onde o carro está.",
        "warn",
      );
    }
  };
  /** (plan 153 phase 6) the contact's tips: today's fattest till, a mark with a fat wallet */
  let tipsFor: { day: number; tips: NonNullable<CrimeBoard["tips"]> } | null = null;
  const tips = (): NonNullable<CrimeBoard["tips"]> => {
    const d = day();
    if (tipsFor?.day === d) return tipsFor.tips;
    let till = "";
    let most = -1;
    const people = room.npcMind?.people() ?? [];
    const works = new Set(people.map((q) => q.work));
    for (const b of buildingsFor(editsNow())) {
      if (NO_TILL.includes(b.key) || !works.has(b.key)) continue;
      const n = tillCash(b.key, d);
      if (n > most) [till, most] = [b.name, n];
    }
    let mark = "";
    let markAt = "";
    let fat = -1;
    for (const q of people) {
      if (q.taken) continue;
      const n = npcWallet(q.key, d);
      if (n > fat) {
        fat = n;
        mark = q.name;
        markAt = buildingOf(q.work)?.name ?? buildingOf(q.home)?.name ?? "";
      }
    }
    // (plan 170 phase 14: where each is — the tip's a waypoint)
    const mid = (b: { x0: number; z0: number; x1: number; z1: number } | undefined) =>
      b ? { x: Math.round((b.x0 + b.x1) / 2), y: Math.round((b.z0 + b.z1) / 2) } : undefined;
    const tillB = buildingsFor(editsNow()).find((b) => b.name === till);
    const markB = buildingsFor(editsNow()).find((b) => b.name === markAt);
    tipsFor = { day: d, tips: { till, mark, markAt, tillXY: mid(tillB), markXY: mid(markB) } };
    return tipsFor.tips;
  };
  const boardFor = (p: Player): CrimeBoard => ({
    ordersAt: ORDER_RANK,
    tips: hired(p) ? tips() : null,
    orders:
      hired(p) && rankNow(p) >= ORDER_RANK
        ? orders
            .filter((o) => (!o.uid || o.uid === p.uid) && (!o.hot || rankNow(p) >= HOT.rank))
            .map(
              (o): CrimeOrder => ({
                id: o.id,
                obj: o.obj,
                kind: o.kind,
                colour: o.colour,
                where: o.where,
                // (no marker till it's been looked at: only near the truth)
                x: o.seen ? o.x : Math.round(o.x / SEEN.blur) * SEEN.blur,
                y: o.seen ? o.y : Math.round(o.y / SEEN.blur) * SEEN.blur,
                pay: o.pay,
                mine: o.uid === p.uid,
                until: o.until,
                hot: o.hot,
                seen: o.seen,
              }),
            )
        : [],
  });
  const sendBoard = (p: Player) => {
    const c = clientOf(p.sid);
    if (c) room.send(c, "crime:board", boardFor(p));
  };
  /** The car of an order: driven (its vehicle) or parked (its object). */
  const vehicleOf = (obj: string) => [...room.state.vehicles.values()].find((v) => v.obj === obj);
  const kindName = (kind: string) => KIND_NAMES[kind] ?? ([kind, kind] as const);

  // ── (plan 153 phase 5) the delivery: stopped in the yard at its wheel — Dino walks round it, names its %, its
  // driver out, the roll-up up, the car pulled into the shed, the door down; paid ──
  const deliverTick = (now: number) => {
    for (const o of orders) {
      if (o.uid <= 0) continue;
      const r = recs.get(o.uid);
      if (!r || r.deliver) continue;
      const v = vehicleOf(o.obj);
      if (!v || !inChopYard(v.x, v.z) || Math.hypot(v.vx, v.vz) > 0.6) continue;
      const p = playerOfUid(o.uid);
      const driver = v.seats.split("|")[0];
      if (!p || driver !== p.sid) continue;
      // (plan 170 phase 10: not with the law on them, or in sight of the yard — waved off)
      const hot = (room.law?.stars(p.uid) ?? 0) > 0;
      const watched = lawAbout(p);
      if (hot || watched) {
        if (now - r.waved > 8000 * T) {
          r.waved = now;
          npcSay(
            fence,
            hot
              ? ["Not with them on you. Go!", "Não com eles atrás de você. Vai!"]
              : ["There's a badge about. Not now.", "Tem polícia por perto. Agora não."],
          );
          say(
            p,
            hot ? "Dino waves you off: lose the police first." : "Dino waves you off: the law's in sight of the yard.",
            hot
              ? "O Dino manda você embora: despiste a polícia primeiro."
              : "O Dino manda você embora: tem polícia à vista do pátio.",
            "warn",
          );
        }
        continue;
      }
      const all = faultsOf(o.obj) ?? [];
      const cond = faultsCond(all);
      r.deliver = {
        faults: all.slice(0, DELIVER.faults),
        said: 0,
        pay: o.pay,
        order: o.id,
        obj: o.obj,
        vid: v.id,
        stage: "look",
        at: now,
        pct: Math.round(cond * 100),
        base: orderPay(o.pay, cond, o.kind),
        kind: o.kind,
        x: v.x,
        y: v.z,
      };
      sync(p.uid, true);
    }
  };
  /** each frame: Dino's walk round the car, the stages on */
  const deliverStep = (now: number) => {
    let busy = false;
    for (const r of recs.values()) {
      const d = r.deliver;
      if (!d) continue;
      busy = true;
      const p = playerOfUid(r.uid);
      const t = now - d.at;
      if (d.stage === "look") {
        // (once round the car, a few metres off it, looking at it — a stop at each thing wrong with it, his word
        // and what it takes off)
        const n = d.faults.length;
        const k = Math.min(1, t / ((DELIVER.look + n * DELIVER.fault) * T));
        if (d.said < n && k >= (d.said + 1) / (n + 1)) {
          const f = d.faults[d.said++];
          const cut = fmtMoney(Math.round(d.pay * f.off));
          npcSay(fence, [`${f.line[0]} — ${cut} off`, `${f.line[1]} — menos ${cut}`]);
          sync(r.uid, true);
        }
        const a = -Math.PI / 2 + k * Math.PI * 2;
        fence.x = d.x + Math.cos(a) * 3.2;
        fence.y = d.y + Math.sin(a) * 3.2;
        fence.a = k < 1 ? ANIM.walk : ANIM.idle;
        fence.yaw = faceByte(d.x - fence.x, d.y - fence.y);
        if (k < 1) continue;
        // (his word on it: the %)
        npcSay(
          fence,
          d.pct >= 33
            ? [`${fmtMoney(d.base)}. I'll take it.`, `${fmtMoney(d.base)}. Eu fico com ele.`]
            : [`That's scrap. ${fmtMoney(d.base)} for the weight.`, `Isso é sucata. ${fmtMoney(d.base)} pelo peso.`],
        );
        d.stage = "pull";
        d.at = now;
        // (out of it, the car let go where it stands: its driver's seat freed, parked — then the winch)
        room.carSeat?.chop(d.obj, true);
        fence.act = "open";
        sync(r.uid, true);
        continue;
      }
      if (d.stage === "pull") {
        const k = Math.min(1, t / (DELIVER.pull * T));
        const e = k * k * (3 - 2 * k);
        room.carSeat?.place(d.obj, d.x + (CHOP_INSIDE.x - d.x) * e, d.y + (CHOP_INSIDE.z - d.y) * e, CHOP_INSIDE.a);
        fenceHome();
        if (k < 1) continue;
        d.stage = "shut";
        d.at = now;
        paid(r, p, d);
        continue;
      }
      if (t >= DELIVER.shut * T) {
        // (the door down: the car home again, made new)
        fence.act = "";
        room.carSeat?.chop(d.obj);
        r.deliver = null;
        sync(r.uid, true);
      }
    }
    if (!busy && fence.act === "open") fence.act = "";
  };
  const paid = (r: Rec, p: Player | undefined, d: Deliver) => {
    const o = orders.find((q) => q.id === d.order);
    if (o) o.uid = -1;
    if (r.order === d.order) r.order = "";
    r.picked.delete(d.obj);
    r.wired.delete(d.obj);
    r.wired.delete(d.vid);
    if (!p) return;
    const [en, pt] = kindName(d.kind);
    r.cold.delete(d.obj);
    if (d.base <= 0) {
      say(
        p,
        `The chop shop won't take that wreck. Nothing for the ${en}.`,
        `O desmanche não quer essa sucata. Nada pelo ${pt}.`,
        "warn",
      );
      xp(p, Math.round(ORDER_XP / 3), "a wreck");
    } else if (d.pct < 33) {
      // (scrap: by its weight, whatever the order said — a third of the XP)
      void room.jobs
        ?.done(p, "criminal", d.base, Math.round(ORDER_XP / 3), `${en}, scrap`, true)
        .then((paidN) =>
          say(
            p,
            `Scrap: the ${en} at ${d.pct}% — ${fmtMoney(paidN)} for its weight.`,
            `Sucata: ${pt} a ${d.pct}% — ${fmtMoney(paidN)} pelo peso.`,
            "warn",
          ),
        );
    } else {
      // (an order's pay is clean cash — the contact's, not hot: plan 144 F2, crimes pay cash)
      void room.jobs
        ?.done(p, "criminal", d.base, ORDER_XP, `${en}, ${d.pct}%`, true)
        .then((paidN) =>
          paidN > 0
            ? say(
                p,
                `Delivered: the ${en} at ${d.pct}% — paid ${fmtMoney(paidN)} in cash.`,
                `Entregue: ${pt} a ${d.pct}% — pago ${fmtMoney(paidN)} em dinheiro.`,
              )
            : say(
                p,
                `Delivered: the ${en} at ${d.pct}% — but you're not on the job: nothing paid.`,
                `Entregue: ${pt} a ${d.pct}% — mas você não está no trabalho: nada pago.`,
                "warn",
              ),
        );
    }
    sync(p.uid, true);
    sendBoard(p);
  };

  // ── (plan 153 phase 6) the plan's NPCs about: their barks when someone's near; Dino counting when he cleans ──
  const barks = (now: number) => {
    for (const [n, list] of [
      [contact, NICO_BARKS],
      [fence, DINO_BARKS],
    ] as const) {
      if (now - (barkAt.get(n.id) ?? 0) < BARK_MS) continue;
      const near = [...room.state.players.values()].some(
        (q) => !q.bot && q.level === n.level && Math.hypot(q.x - n.x, q.y - n.y) <= BARK_REACH,
      );
      if (!near) continue;
      barkAt.set(n.id, now);
      npcSay(n, lineFor(n.id, list));
    }
    if (countUntil && now > countUntil) {
      countUntil = 0;
      if (fence.act === "count") fence.act = "";
    }
  };

  // ── (plan 153 F5a) a change at your own wardrobe, no officer seeing you: a star off ──
  const changes = (p: Player, r: Rec) => {
    const look = p.avatar;
    if (!r.look) {
      r.look = look;
      return;
    }
    if (look === r.look) return;
    r.look = look;
    if (p.busy !== "wardrobe" || (room.law?.stars(p.uid) ?? 0) <= 0) return;
    // (at home: on a lot of theirs)
    const mine = lotsOf(room.structure, p.uid);
    const home = HOME_LOTS.some(
      (l) => mine.includes(l.key) && p.x >= l.x0 - 1 && p.x <= l.x1 + 1 && p.y >= l.z0 - 1 && p.y <= l.z1 + 1,
    );
    if (!home) return;
    if (room.law?.ease(p, CHANGE_STARS))
      say(
        p,
        "A change of clothes — they're looking for someone else now.",
        "Troca de roupa — agora procuram outra pessoa.",
      );
  };

  const hooks: CrimeHooks = {
    lock(objId, p) {
      // (plan 170 phase 0: locked from the listing — it was the town's as ever till taken, so one sat in it and
      // took the order after: no lock, no wires)
      const o = orders.find((q) => q.obj === objId && q.uid >= 0);
      if (!o || brokeIn.has(objId)) return "";
      if (o.uid !== p.uid) return "shut";
      return recs.get(p.uid)?.picked.has(objId) ? "" : "pick";
    },
    shot: (p) => {
      fear.shot(p);
      till.shot(p);
    },
    holding: (uid, key) => {
      const p = playerOfUid(uid);
      return !!p && !!p.gun && aims.get(p.sid)?.target === `n:place:${key}`;
    },
    listed: (objId) => orders.some((q) => q.obj === objId && q.uid >= 0),
    cold: (objId) => [...recs.values()].some((r) => r.cold.has(objId)),
    shotCar(objId) {
      // (a shot through a listed car's glass: it's open, and worth less)
      if (orders.some((q) => q.obj === objId && q.uid >= 0)) brokeIn.add(objId);
    },
    hotOf(uid) {
      const r = recs.get(uid);
      return r ? Math.round(r.hot + (till.of(uid)?.n ?? 0) + goodsWorth(r.goods)) : 0;
    },
    named: (uid) => {
      const p = playerOfUid(uid);
      if (!p || !hired(p)) return;
      nicoText(p, {
        topic: "warn",
        en: "They've got your name. Stay off the street — and off my stairs.",
        pt: "Eles têm seu nome. Fique fora da rua — e longe da minha escada.",
        at: Date.now(),
      });
    },
    masked: (p) => {
      const r = recs.get(p.uid);
      return !!r && r.mask > 0 && !r.maskSeen;
    },
    lyingLow: (p) => inBackRoom(p),
    lost(uid, why) {
      const r = recs.get(uid);
      if (!r) return;
      // (phase 12: caught, the mask's off them)
      if (why === "caught" && r.mask) {
        r.mask = 0;
        r.maskSeen = false;
        masks();
      }
      const had = Math.round(r.hot + till.lost(uid) + goodsWorth(r.goods));
      r.search = null;
      for (const v of fear.mine(uid)) fear.drop(v.key);
      const p = playerOfUid(uid);
      // (plan 170 phase 6) down: the sack falls where they fell — a thing on the ground with its § and goods
      const fell = why === "down" && had > 0 && !!p;
      if (fell && p) {
        const now = Date.now();
        const d = new Drop();
        d.id = `k${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
        d.item = SACK.item;
        d.n = 1;
        d.loaded = Math.max(1, Math.round(sackFill(had) * 255));
        d.x = p.x + (Math.random() - 0.5) * 0.5;
        d.y = p.y + (Math.random() - 0.5) * 0.5;
        d.level = Math.max(0, Math.min(255, p.level | 0));
        d.at = now;
        sacks.set(d.id, {
          hot: had - goodsWorth(r.goods),
          hotAt: r.hotAt || now,
          goods: r.goods,
          from: uid,
          name: p.name,
          at: now,
        });
        room.state.drops.set(d.id, d);
      }
      r.hot = 0;
      r.goods = [];
      keep(r);
      sync(uid, true);
      if (p) sack(p);
      if (fell && p)
        say(
          p,
          `Your sack fell where you fell — ${fmtMoney(had)} lying there for anyone.`,
          `Seu saco caiu onde você caiu — ${fmtMoney(had)} ali pra quem pegar.`,
          "warn",
        );
      else if (p && had > 0)
        if (why === "caught")
          say(
            p,
            `${fmtMoney(had)} hot — taken as evidence.`,
            `${fmtMoney(had)} quente — apreendido como prova.`,
            "warn",
          );
        else say(p, `${fmtMoney(had)} hot — lost.`, `${fmtMoney(had)} quente — perdido.`, "warn");
    },
    pick(client, p, d) {
      if (d.item !== SACK.item) return false;
      const k = sacks.get(d.id);
      // (one the room doesn't know: from before a restart — nothing in it)
      if (!k) {
        room.state.drops.delete(d.id);
        return true;
      }
      if (Math.hypot(p.x - d.x, p.y - d.y) > SACK.reach + 0.6 || !free(p)) return true;
      sacks.delete(d.id);
      room.state.drops.delete(d.id);
      const n = Math.round(k.hot + goodsWorth(k.goods));
      // (an officer on duty: it's evidence — a shelf of the cage)
      if (room.law?.officer(p)) {
        const at = room.law.evidence?.(k.name, `a sack, ${fmtMoney(n)}`) ?? 0;
        say(
          p,
          `${k.name}'s sack, ${fmtMoney(n)} — into evidence: shelf ${at}.`,
          `O saco de ${k.name}, ${fmtMoney(n)} — pras provas: prateleira ${at}.`,
        );
        return true;
      }
      const r = rec(p.uid);
      r.hot += k.hot;
      r.hotAt = Math.max(r.hotAt, k.hotAt);
      addGoods(r, k.goods);
      keep(r);
      sack(p);
      sync(p.uid, true);
      void client;
      say(
        p,
        k.from === p.uid
          ? `Your sack: ${fmtMoney(n)} — still hot.`
          : `${k.name}'s sack: ${fmtMoney(n)} — hot till the fence has it.`,
        k.from === p.uid
          ? `Seu saco: ${fmtMoney(n)} — ainda quente.`
          : `O saco de ${k.name}: ${fmtMoney(n)} — quente até o receptador.`,
      );
      return true;
    },
  };
  room.crime = hooks;

  // ── the messages ──
  // (a player robbed by another: when — not again for a while; set once the money's moved, plan 153 phase 0)
  const robbedAt = new Map<string, number>();
  const ROB_AGAIN_MS = 30 * 60_000;
  // take the cash of someone held up: hands up, near (F3a: cash on hand, up to §500)
  room.onMessage("crime:take", (client: WorldClient, m: { sid?: string; npc?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || exempt(p)) return;
    const now = Date.now();
    if (typeof m?.npc === "string" && m.npc.startsWith("place:")) {
      // (plan 170 phase 2: the hand-over, at the speed of their fear)
      fear.take(p, m.npc, now);
      return;
    }
    const q = typeof m?.sid === "string" ? room.state.players.get(m.sid) : undefined;
    if (!q || q.sid === p.sid || exempt(q) || q.level !== p.level) return;
    if (Math.hypot(q.x - p.x, q.y - p.y) > TAKE_REACH + 0.4) return;
    // (a hold-up's: a gun out, no badge — and once a person a while, not their pockets again and again)
    if (!p.gun || room.law?.officer(p)) return;
    const pair = `${p.uid}|${q.uid}`;
    if (now - (robbedAt.get(pair) ?? 0) < ROB_AGAIN_MS)
      return say(p, `${q.name}'s been robbed by you already.`, `Você já roubou ${q.name}.`, "warn");
    // (their hands up: the law's own H — or down where they lie)
    if (!(room.law?.bound(q.sid) || q.downAt)) return;
    const r = rec(p.uid);
    if (r.rob || r.search) return;
    if (Math.floor(room.money?.wallet(q.uid)?.cash ?? 0) <= 0)
      return say(p, `${q.name} has no cash on them.`, `${q.name} está sem dinheiro.`, "warn");
    // (plan 170 phase 13, F10a: not at once — a hand-over they may break; down, a search)
    const down = !!q.downAt;
    const ms = hooks.robMs ?? (down ? SEARCH_MS : ROB.ms) * T;
    r.rob = { sid: q.sid, uid: q.uid, name: q.name, until: now + ms, ms, down, x: q.x, y: q.y };
    if (down) {
      p.act = SEARCH_ACT;
      p.actAt = now;
      p.actWith = q.sid;
    }
    const qc = clientOf(q.sid);
    if (qc) room.send(qc, "crime:robbing", { by: p.name, ms, down });
    sync(p.uid, true);
  });
  const robTick = (r: Rec, now: number) => {
    const s = r.rob;
    if (!s) return;
    const p = playerOfUid(r.uid);
    const q = room.state.players.get(s.sid);
    const qc = clientOf(s.sid);
    const over = (end: "taken" | "broken" | "left", n = 0) => {
      r.rob = null;
      if (p?.act === SEARCH_ACT && p.actWith === s.sid) p.act = "";
      if (qc) room.send(qc, "crime:robbing", { by: p?.name ?? "", ms: 0, down: s.down, end, n });
      if (p) sync(p.uid, true);
    };
    // (the robber's side: the gun put up, a step off, hands up themselves — they let it go)
    if (
      !p ||
      !q ||
      !free(p) ||
      !p.gun ||
      q.level !== p.level ||
      Math.hypot(q.x - p.x, q.y - p.y) > TAKE_REACH + TAKE_SLACK
    )
      return over("left");
    // (the victim's: a step off, the hands down — a draw, at their risk; one down who's up again)
    const broke = s.down
      ? !q.downAt
      : !room.law?.bound(q.sid) || !!q.downAt || Math.hypot(q.x - s.x, q.y - s.y) > ROB.step;
    if (broke) {
      over("broken");
      say(p, `${s.name} broke it off — nothing taken.`, `${s.name} se soltou — nada levado.`, "warn");
      say(q, "You broke it off.", "Você se soltou.");
      return;
    }
    if (now < s.until) return;
    r.rob = null;
    if (p.act === SEARCH_ACT && p.actWith === s.sid) p.act = "";
    void (async () => {
      const w = room.money?.wallet(q.uid);
      const n = Math.min(HOLDUP_CAP, Math.max(0, Math.floor(w?.cash ?? 0)));
      const after = n > 0 ? await room.money?.change(q.uid, -n, 0, "robbed", p.name, p.uid) : null;
      if (!after) {
        if (qc) room.send(qc, "crime:robbing", { by: p.name, ms: 0, down: s.down, end: "left" });
        sync(p.uid, true);
        return;
      }
      robbedAt.set(`${p.uid}|${q.uid}`, Date.now());
      r.hot += n;
      r.hotAt = Date.now();
      sack(p);
      sync(p.uid, true);
      if (qc) room.send(qc, "crime:robbing", { by: p.name, ms: 0, down: s.down, end: "taken", n });
      say(
        p,
        `${fmtMoney(n)} from ${q.name} — hot till the fence cleans it.`,
        `${fmtMoney(n)} de ${q.name} — quente até o receptador lavar.`,
      );
      say(q, `${p.name} took ${fmtMoney(n)} from you.`, `${p.name} levou ${fmtMoney(n)} de você.`, "warn");
      room.law?.crime("holdup", p, { sid: q.sid });
      xp(p, XP.holdup, q.name);
    })();
  };
  // (plan 170 phase 2) a shouted line: "Hands up!", "Down!", "Wallet, now!"
  room.onMessage("crime:shout", (client: WorldClient, m: { line?: number }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || exempt(p) || room.law?.officer(p)) return;
    fear.shout(p, Number(m?.line) | 0, Date.now());
    // (plan 170 phase 18: the muzzle thrust at them with it)
    if (!p.act && p.gun) {
      p.act = "crime-shout";
      p.actAt = Date.now();
    }
  });
  // (plan 170 phase 4) someone down searched: kneeling by them 3 s — all they have, the phone with it
  room.onMessage("crime:search", (client: WorldClient, m: { npc?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.busy || exempt(p) || room.law?.officer(p)) return;
    const id = typeof m?.npc === "string" && m.npc.startsWith("place:") ? m.npc : "";
    const key = id.slice(6);
    const at = id ? room.npcMind?.where(key) : null;
    const r = rec(p.uid);
    if (!at?.down || r.search || at.level !== p.level || Math.hypot(at.x - p.x, at.y - p.y) > TAKE_REACH + 0.4) return;
    const now = Date.now();
    r.search = { key, id, name: room.state.npcs.get(id)?.name ?? "", until: now + SEARCH_MS * T };
    p.act = SEARCH_ACT;
    p.actAt = now;
    p.actWith = id;
    sync(p.uid, true);
  });
  const searchTick = (r: Rec, now: number) => {
    const s = r.search;
    if (!s) return;
    const p = playerOfUid(r.uid);
    const at = room.npcMind?.where(s.key);
    const near =
      !!p && !!at && free(p) && at.level === p.level && Math.hypot(at.x - p.x, at.y - p.y) <= TAKE_REACH + TAKE_SLACK;
    if (!near || !at?.down) {
      r.search = null;
      if (p?.act === SEARCH_ACT) p.act = "";
      if (p) sync(p.uid, true);
      return;
    }
    if (now < s.until) return;
    r.search = null;
    if (p.act === SEARCH_ACT) p.act = "";
    const t = strip(r, s.key, room.state.npcs.get(s.id)?.look, now);
    const phone = hasPhone(s.key) && !phoneless.has(s.key);
    if (phone) {
      phoneless.add(s.key);
      addGoods(r, [{ kind: "phone", n: goodWorth("phone", s.key), at: now }]);
    }
    owed.delete(s.key);
    sack(p);
    sync(p.uid, true);
    if (!t && !phone) return say(p, `Nothing on ${s.name}.`, `Nada com ${s.name}.`, "warn");
    const got = [...(t?.got ?? []), ...(phone ? [{ kind: "phone", n: 0, at: now }] : [])];
    say(
      p,
      `Off ${s.name}: ${fmtMoney(t?.n ?? 0)}${goodsLine(got, false)} — hot till the fence has it.`,
      `De ${s.name}: ${fmtMoney(t?.n ?? 0)}${goodsLine(got, true)} — quente até o receptador.`,
    );
    // (going through the pockets of someone down: a hold-up to whoever sees it)
    room.law?.crime("holdup", p, { npc: s.id });
    if (t) xp(p, XP.holdup, s.name);
  };
  room.onMessage("crime:board", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    if (p) sendBoard(p);
  });
  room.onMessage("crime:order", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !hired(p) || !room.jobs?.onDuty(p, "criminal")) return;
    if (rankNow(p) < ORDER_RANK)
      return say(
        p,
        "The contact: cars are for those who've proved themselves.",
        "O contato: carros são para quem já se provou.",
        "warn",
      );
    const r = rec(p.uid);
    if (r.order) return say(p, "One car at a time.", "Um carro de cada vez.", "warn");
    const o = orders.find((q) => q.id === m?.id && !q.uid);
    // (plan 170 phase 0: not a car that's out being driven — by them least of all)
    if (!o || vehicleOf(o.obj)) return sendBoard(p);
    o.uid = p.uid;
    // (plan 170 phase 7: a fresh set of picks with the job — Nico's, free)
    r.picks = LOCK.picks;
    if (o.hot && rankNow(p) < HOT.rank) return sendBoard(p);
    o.until = Date.now() + (o.hot ? HOT.ms : ORDER_MS);
    r.order = o.id;
    sync(p.uid, true);
    sendBoard(p);
    const col = CAR_COLOUR_NAMES[o.colour] ?? ["", ""];
    const [ken, kpt] = kindName(o.kind);
    say(
      p,
      `The contact: a ${col[0]} ${ken}${o.where ? `, near the ${o.where}` : ""}. To the chop shop, no scratches.`,
      `O contato: ${kpt} ${col[1]}${o.where ? `, perto de ${o.where}` : ""}. Pro desmanche, sem arranhões.`,
    );
  });
  room.onMessage("crime:drop", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r?.order || r.deliver) return;
    const o = orders.find((q) => q.id === r.order);
    if (o) {
      o.uid = 0;
      o.until = 0;
      o.seen = false;
      forget(r, o.obj);
      r.cold.delete(o.obj);
    }
    r.order = "";
    r.track = null;
    sync(p.uid, true);
    sendBoard(p);
  });
  // (plan 170 phase 9) my order's car looked at: marked from now — its true place on the list
  room.onMessage("crime:seen", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    const o = p ? orders.find((q) => q.id === m?.id && q.uid === p.uid) : undefined;
    if (!p || !o || o.seen) return;
    const v = vehicleOf(o.obj);
    const ob = room.state.objects.get(o.obj);
    const at = v ? { x: v.x, y: v.z } : ob ? parkedPose(fromSchema(ob)) : null;
    if (!at || Math.hypot(at.x - p.x, at.y - p.y) > SEEN.reach + 8) return;
    o.seen = true;
    o.x = Math.round(at.x);
    o.y = Math.round(at.y);
    sendBoard(p);
  });
  // (plan 170 phase 10) cold plates (rank 5): fitted on my order's car where it's parked, front and back — 4 s; a car
  // with them on is never on the police's board
  room.onMessage("crime:plates", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.busy || p.act) return;
    const o = orders.find((q) => q.obj === m?.id && q.uid === p.uid);
    const ob = o ? room.state.objects.get(o.obj) : undefined;
    if (!o || !ob || p.level !== 0) return;
    const r = rec(p.uid);
    if (r.cold.has(o.obj) || r.plating) return;
    if (rankNow(p) < PLATES.rank) return say(p, "Cold plates are the Boss's.", "Placas frias são do Chefe.", "warn");
    const pose = parkedPose(fromSchema(ob));
    if (Math.hypot(pose.x - p.x, pose.y - p.y) > PLATES.reach) return;
    r.plating = { id: o.obj, until: Date.now() + PLATES.ms * T };
    p.act = PLATES_ACT;
    p.actAt = Date.now();
    sync(p.uid, true);
  });
  // (plan 170 phase 9) the tracker pulled from under the seat: at its wheel, stopped — 2 s
  room.onMessage("crime:track", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r?.track || r.track.pulled || r.track.pulling) return;
    const v = vehicleOf(r.track.obj);
    if (!v || v.seats.split("|")[0] !== p.sid) return;
    if (Math.hypot(v.vx, v.vz) > 1.5) return say(p, "Not while it's moving.", "Não com o carro andando.", "warn");
    r.track.pulling = Date.now() + HOT.pullMs * T;
    sync(p.uid, true);
  });
  /** the car of my order, by its object: near enough to work its door */
  const myLockedCar = (p: Player, id: unknown) => {
    if (typeof id !== "string") return null;
    const o = orders.find((q) => q.obj === id && q.uid === p.uid);
    const ob = room.state.objects.get(id);
    if (!o || !ob || p.level !== 0) return null;
    const pose = parkedPose(fromSchema(ob));
    if (Math.hypot(pose.x - p.x, pose.y - p.y) > PICK.reach + 2.5) return null;
    return o;
  };
  // (plan 153 phase 4) the lockpick out at its door: knelt there (busy), the break-in the law's from the start
  /** what the lock's panel is told: never the answer — what's felt, how far the plug's gone round */
  const lockTell = (p: Player, r: Rec, id: string, feel: LockFeel[], o: Order, done?: "open" | "out") => {
    const c = clientOf(p.sid);
    const L = r.lock;
    const spec = lockOf(o.kind, o.obj);
    if (c)
      room.send(c, "crime:lockfeel", {
        id,
        pins: spec.pins,
        picks: r.picks,
        slim: spec.old && rankNow(p) >= LOCK.slimRank,
        feel,
        turn: L ? plugTurn(L.S.stack.length, spec.pins, L.S.falseOn) : 0,
        done,
      });
  };
  room.onMessage("crime:picking", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.busy) return;
    const o = myLockedCar(p, m?.id);
    if (!o) return;
    const r = rec(p.uid);
    r.picking = o.obj;
    p.busy = PICK_BUSY;
    const spec = lockOf(o.kind, o.obj);
    // (the same lock all day: what was learnt of it stays learnt — what was set doesn't)
    r.lock = {
      id: o.obj,
      K: lockSecret(`${SALT}:${o.obj}:${day(Date.now())}`, spec.pins, spec.security),
      S: newLockState(spec.pins),
    };
    lockTell(p, r, o.obj, [], o);
    room.law?.crime("breakin", p, { car: o.obj });
    ownerSees(o, p, "breakin");
  });
  const unpick = (p: Player) => {
    const r = recs.get(p.uid);
    if (r) {
      r.picking = "";
      r.lock = null;
      r.slim = null;
    }
    if (p.busy === PICK_BUSY) p.busy = "";
  };
  // (plan 170 phase 7, F4a) the pick moved, lifted, the tension held: the lock stepped here — what's felt sent back
  room.onMessage("crime:lock", (client: WorldClient, m: { pin?: number; lift?: number; tension?: number }) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r?.lock || p.busy !== PICK_BUSY || r.slim) return;
    const o = myLockedCar(p, r.lock.id);
    if (!o) return unpick(p);
    if (r.picks <= 0) return;
    const now = Date.now();
    const feel = lockStep(
      r.lock.S,
      r.lock.K,
      { pin: Number(m?.pin) || 0, lift: Number(m?.lift) || 0, tension: Number(m?.tension) || 0 },
      now,
    );
    if (!feel.length) return;
    if (feel.includes("bent")) {
      r.picks = Math.max(0, r.picks - 1);
      // (plan 170 phase 8: a new car feels it — its alarm)
      if (!lockOf(o.kind, o.obj).old) room.carSeat?.alarm(o.obj);
    }
    if (feel.includes("open")) {
      r.picked.add(o.obj);
      lockTell(p, r, o.obj, feel, o, "open");
      unpick(p);
      sync(p.uid, true);
      return;
    }
    if (r.picks <= 0) {
      // (F3a) the last pick bent in the lock: the car's alarm
      lockTell(p, r, o.obj, feel, o, "out");
      unpick(p);
      sync(p.uid, true);
      room.carSeat?.alarm(o.obj);
      return say(
        p,
        "Your last pick bent in the lock — the alarm's going! Nico has another set.",
        "Sua última gazua entortou na fechadura — o alarme disparou! O Nico tem outro jogo.",
        "warn",
      );
    }
    lockTell(p, r, o.obj, feel, o);
    if (feel.includes("bent")) sync(p.uid, true);
  });
  // given up (Esc, another panel): only knelt no more
  room.onMessage("crime:pickfail", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    if (p) unpick(p);
  });
  // (plan 170 phase 7) the window: the gun's butt through it — anyone's way in, at once, loud: the alarm, the pane
  // gone (the car's worth less), a break-in to whoever sees
  room.onMessage("crime:window", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.level !== 0 || typeof m?.id !== "string") return;
    const o = orders.find((q) => q.obj === m.id && q.uid >= 0);
    const ob = room.state.objects.get(m.id);
    if (!o || !ob || brokeIn.has(o.obj)) return;
    const pose = parkedPose(fromSchema(ob));
    if (Math.hypot(pose.x - p.x, pose.y - p.y) > PICK.reach + 2.5) return;
    if (!p.gun)
      return say(p, "Something hard to break it with: a gun out.", "Algo duro pra quebrar: uma arma na mão.", "warn");
    unpick(p);
    // (plan 170 phase 18: the butt through it)
    p.act = "crime-butt";
    p.actAt = Date.now();
    brokeIn.add(o.obj);
    // (in it, no key: theirs to wire)
    rec(p.uid).picked.add(o.obj);
    room.carSeat?.alarm(o.obj);
    room.law?.crime("breakin", p, { car: o.obj });
    room.broadcast("crime:glass", { id: o.obj, x: pose.x, y: pose.y });
    ownerSees(o, p, "breakin");
    sync(p.uid, true);
    say(
      p,
      "The window's gone — you're in. Loud, and Dino will see it.",
      "O vidro já era — pode entrar. Barulhento, e o Dino vai ver.",
      "warn",
    );
  });
  // (plan 170 phase 7) the slim jim (rank 3): old cars only — 2 s feeling for the rod, quiet
  room.onMessage("crime:slim", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p)) return;
    const o = myLockedCar(p, m?.id);
    if (!o) return;
    const r = rec(p.uid);
    if (r.slim) return;
    if (rankNow(p) < LOCK.slimRank || !lockOf(o.kind, o.obj).old)
      return say(p, "No rod to feel for in this door.", "Essa porta não tem haste pra fisgar.", "warn");
    if (!r.picking) room.law?.crime("breakin", p, { car: o.obj });
    ownerSees(o, p, "breakin");
    r.picking = o.obj;
    p.busy = PICK_BUSY;
    r.slim = { id: o.obj, until: Date.now() + LOCK.slimMs * T };
    sync(p.uid, true);
  });
  // ── (plan 170 phase 8, F4a) the wire: under the dash of the car on my order — the ignition's pair found by touch
  // (the server's: a spark, or the dash lamp), then the starter's wire tapped on the coughs (timed here) ──
  const wireCar = (p: Player, id: unknown) => {
    if (p.downAt || typeof id !== "string") return null;
    const r = rec(p.uid);
    // (a car I got into — picked, or its window broken by me: on the list still)
    const obj = room.state.vehicles.get(id)?.obj || id;
    const o = orders.find((q) => q.obj === obj && q.uid >= 0);
    if (!o || !r.picked.has(o.obj)) return null;
    return { r, o };
  };
  const wireTell = (p: Player, m: ServerMessages["crime:wirefeel"]) => {
    const c = clientOf(p.sid);
    if (c) room.send(c, "crime:wirefeel", m);
  };
  room.onMessage("crime:wiretry", (client: WorldClient, m: { id?: string; a?: number; b?: number }) => {
    const p = room.state.players.get(client.sessionId);
    const w = p ? wireCar(p, m?.id) : null;
    if (!p || !w) return;
    const { r, o } = w;
    if (r.wired.has(o.obj) || r.wired.has(m.id as string)) return;
    const now = Date.now();
    if (r.wire && now < r.wire.flood) return;
    const [a, b] = [Number(m.a) | 0, Number(m.b) | 0].sort((x, y) => x - y);
    const pair = wirePair(`${SALT}:${o.obj}:${day(now)}`);
    if (a !== pair[0] || b !== pair[1]) {
      r.wire = null;
      return wireTell(p, { id: m.id as string, spark: true });
    }
    const fresh = !lockOf(o.kind, o.obj).old;
    const blink = fresh ? WIRE.blink : 0;
    const coughs = fresh ? WIRE.fresh : WIRE.old;
    r.wire = { id: m.id as string, zero: now + blink, coughs, taps: 0, flood: 0 };
    wireTell(p, { id: r.wire.id, start: blink, coughs: [...coughs], blink });
  });
  room.onMessage("crime:wiretap", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    const w = p ? wireCar(p, m?.id) : null;
    if (!p || !w?.r.wire || w.r.wire.id !== m?.id) return;
    const { r, o } = w;
    const L = w.r.wire;
    const now = Date.now();
    if (now < L.flood) return;
    if (!tapOn(now, L.zero + L.coughs[L.taps])) {
      // (off the cough: flooded — the coughs again once it's cleared)
      L.flood = now + WIRE.flood;
      L.zero = L.flood;
      L.taps = 0;
      return wireTell(p, { id: L.id, flood: WIRE.flood, start: WIRE.flood, coughs: [...L.coughs] });
    }
    L.taps++;
    if (L.taps < L.coughs.length) return wireTell(p, { id: L.id, taps: L.taps });
    r.wire = null;
    r.wired.add(L.id);
    // (it's running: its alarm dies)
    room.carSeat?.quiet(o.obj);
    wireTell(p, { id: L.id, taps: L.taps, done: true });
    sync(p.uid, true);
  });
  // ── (plan 170 phase 14, F9a) Nico talks ──
  const nicoText = (p: Player, t: NicoText) => {
    const c = clientOf(p.sid);
    if (!c) return;
    room.send(c, "crime:nicosaid", t);
    room.send(c, "crime:buzz", {});
    // (plan 173: a warning reaches the phone — his thread; what he says at his table is said there)
    if (t.topic === "warn") jobText(p.uid, "nico", t.en, t.pt);
  };
  room.onMessage("crime:nico", (client: WorldClient, m: { topic?: string }) => {
    const p = room.state.players.get(client.sessionId);
    const topic = NICO_TOPICS.find((t) => t === m?.topic);
    if (!p || !topic || !hired(p)) return;
    const now = Date.now();
    if (p.level !== contactLevel() || Math.hypot(p.x - CONTACT.x, p.y - CONTACT.y) > NICO.reach)
      return say(
        p,
        "Nico talks at his table, upstairs in the Bar.",
        "O Nico fala na mesa dele, em cima do Bar.",
        "warn",
      );
    const r = rec(p.uid);
    const rank = rankNow(p);
    const stars = room.law?.stars(p.uid) ?? 0;
    let en = "";
    let pt = "";
    let way: NicoText["way"];
    if (topic === "work") {
      const heard = r.lastJob && now - r.lastJob.at < 60 * 60_000 ? r.lastJob.what : "";
      const named = !!room.law?.named?.(p.uid);
      const open = orders.filter((o) => !o.uid).length;
      const [hen, hpt] = heard
        ? named
          ? [`Heard about ${heard}. Sloppy — they've your name. `, `Soube de ${heard}. Malfeito — eles têm seu nome. `]
          : stars > 0
            ? [
                `Heard about ${heard}. They're looking, but not for a name. `,
                `Soube de ${heard}. Estão procurando, mas não um nome. `,
              ]
            : [`Heard about ${heard}. Clean. `, `Soube de ${heard}. Limpo. `]
        : ["", ""];
      if (rank < ORDER_RANK) {
        en = `${hen}Wallets and tills till you're a ${JOBS.criminal.ranks[ORDER_RANK - 1]?.[0] ?? "Thief"}. Then I've cars for you.`;
        pt = `${hpt}Carteiras e caixas até virar ${JOBS.criminal.ranks[ORDER_RANK - 1]?.[1] ?? "Ladrão"}. Depois tenho carros pra você.`;
      } else {
        en = `${hen}${open ? `${open} on the list — it's on your burner.` : "Nothing on the list now. Later."}`;
        pt = `${hpt}${open ? `${open} na lista — está no seu celular.` : "Nada na lista agora. Mais tarde."}`;
      }
      sendBoard(p);
    } else if (topic === "tip") {
      const t = tips();
      if (t.till) {
        en = `Fattest till today: the ${t.till}.`;
        pt = `O caixa mais gordo hoje: ${t.till}.`;
        if (t.tillXY) way = { ...t.tillXY, name: t.till };
      }
      if (t.mark) {
        en += `${en ? " " : ""}${t.mark}${t.markAt ? ` (the ${t.markAt})` : ""} carries a fat wallet.`;
        pt += `${pt ? " " : ""}${t.mark}${t.markAt ? ` (${t.markAt})` : ""} anda com a carteira cheia.`;
        if (!way && t.markXY) way = { ...t.markXY, name: t.mark };
      }
      if (!en)
        [en, pt] = ["Quiet town today. Nothing worth the walk.", "Cidade parada hoje. Nada que valha a caminhada."];
    } else if (topic === "heat") {
      const named = !!room.law?.named?.(p.uid);
      [en, pt] =
        stars <= 0
          ? ["Nobody's looking for you.", "Ninguém está te procurando."]
          : named
            ? [
                `${stars} star${stars === 1 ? "" : "s"}, and your name with them. Lose them before you come back.`,
                `${stars} estrela${stars === 1 ? "" : "s"}, e seu nome junto. Despiste antes de voltar.`,
              ]
            : [
                `${stars} star${stars === 1 ? "" : "s"} — on a description. Other clothes, another car, nobody watching: gone.`,
                `${stars} estrela${stars === 1 ? "" : "s"} — por descrição. Outra roupa, outro carro, ninguém vendo: some.`,
              ];
      if (r.hot >= 1) {
        const h = heatOf((now - (r.hotAt || now)) / T);
        en += ` That cash: Dino keeps ${Math.round(h.cut * 100)}% of it now.`;
        pt += ` Esse dinheiro: o Dino fica com ${Math.round(h.cut * 100)}% agora.`;
      }
      if (inBackRoom(p)) {
        en += " Sit. In here it cools twice as fast.";
        pt += " Senta. Aqui esfria duas vezes mais rápido.";
      }
    } else {
      const refill = rank >= ORDER_RANK && r.picks < LOCK.picks;
      if (refill) r.picks = LOCK.picks;
      en = `${refill ? "A fresh set of picks. " : ""}Yours: ${toolsOf(rank, false).join(", ")}.`;
      pt = `${refill ? "Um jogo novo de gazuas. " : ""}Seus: ${toolsOf(rank, true).join(", ")}.`;
      sync(p.uid, true);
    }
    npcSay(contact, [en.slice(0, 110), pt.slice(0, 110)]);
    nicoText(p, { topic, en, pt, at: now, ...(way ? { way } : {}) });
  });
  // (plan 170 phase 12) the mask on or off: a 1 s act — seen pulling it on, it hides nothing
  room.onMessage("crime:mask", (client: WorldClient, m: { kind?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.busy || p.act) return;
    const r = rec(p.uid);
    const kind = m?.kind === "bandana" || m?.kind === "balaclava" ? m.kind : "";
    if (kind) {
      if (!hired(p)) return say(p, "A mask is Nico's people's.", "Máscara é coisa do pessoal do Nico.", "warn");
      if (rankNow(p) < MASKS[kind].rank)
        return say(p, "The balaclava's a Wheelman's.", "A balaclava é coisa de Piloto de fuga.", "warn");
    } else if (!r.mask) return;
    r.masking = { to: kind ? MASKS[kind].code : 0, until: Date.now() + MASK.ms * T };
    p.act = MASK_ACT;
    p.actAt = Date.now();
  });
  // (rank 3) the snips under the bonnet of a car whose alarm's going: 3 s, and it's dead
  room.onMessage("crime:snip", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || p.busy || p.act || p.level !== 0 || typeof m?.id !== "string") return;
    const ob = room.state.objects.get(m.id);
    if (!ob || !hired(p)) return;
    if (rankNow(p) < WIRE.snipRank)
      return say(p, "The snips are a Wheelman's.", "O alicate é coisa de Piloto de fuga.", "warn");
    const def = fromSchema(ob);
    const pose = parkedPose(def);
    if (Math.hypot(pose.x - p.x, pose.y - p.y) > WIRE.snipReach) return;
    if (!(Number(def.props?.alarmAt) > 0)) return;
    const r = rec(p.uid);
    r.snip = { id: m.id, until: Date.now() + WIRE.snipMs * T };
    p.act = SNIP_ACT;
    p.actAt = Date.now();
  });
  // the fence: what's hot, clean (a cut kept), into cash — (F4a) not while the police are after you
  room.onMessage("crime:fence", async (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r || !free(p) || p.level !== 0) return;
    if (Math.hypot(p.x - FENCE.x, p.y - FENCE.y) > FENCE_REACH + 0.6) return;
    if (Math.floor(r.hot) <= 0 && !r.goods.length)
      return say(p, "Dino: nothing hot on you, friend.", "Dino: você não tem nada quente, amigo.");
    if ((room.law?.stars(p.uid) ?? 0) > 0) {
      npcSay(fence, ["Not with the cops on you.", "Não com a polícia atrás de você."]);
      return say(p, "Dino: lose the police first.", "Dino: despiste a polícia primeiro.", "warn");
    }
    // (plan 170 phase 11: nor with a badge in sight of the yard)
    if (lawAbout(p)) {
      npcSay(fence, ["There's a badge about. Not now.", "Tem polícia por perto. Agora não."]);
      return say(p, "Dino: not with the law about.", "Dino: não com a polícia por perto.", "warn");
    }
    const now = Date.now();
    const rank = rankNow(p);
    let left = fenceLeft(r, rank, now);
    if (left <= 0) {
      npcSay(fence, ["That's my day done with you.", "Por hoje chega de você."]);
      return say(
        p,
        `Dino: that's all I take off one person in a day (${fmtMoney(fenceDay(rank))}). Tomorrow.`,
        `Dino: é o que eu pego de uma pessoa por dia (${fmtMoney(fenceDay(rank))}). Amanhã.`,
        "warn",
      );
    }
    // the things first, each its price (a share of its worth — what's over the day's limit stays in the sack)
    const sold: Good[] = [];
    const kept: Good[] = [];
    let got = 0;
    for (const g of r.goods) {
      if (g.n <= left) {
        left -= g.n;
        got += goodPrice(g, rank);
        sold.push(g);
      } else kept.push(g);
    }
    // then the cash, at its heat's cut
    const hot = Math.min(Math.floor(r.hot), Math.floor(left));
    const heat = heatOf((now - (r.hotAt || now)) / T);
    const clean = Math.round(hot * (1 - heat.cut));
    if (hot <= 0 && !sold.length)
      return say(p, "Dino: too rich for what's left of my day.", "Dino: caro demais pro que me sobra hoje.", "warn");
    const was = { hot: r.hot, goods: r.goods };
    r.hot -= hot;
    r.goods = kept;
    const took = hot + sold.reduce((a, g) => a + g.n, 0);
    r.fenced = { day: day(now), n: (r.fenced?.day === day(now) ? r.fenced.n : 0) + took };
    sync(p.uid, true);
    const what = [hot > 0 ? `${fmtMoney(hot)} hot` : "", sold.length ? `${sold.length} things` : ""].filter(Boolean);
    const w = await room.money?.change(p.uid, clean + got, 0, "fence", what.join(", "));
    if (!w) {
      r.hot = was.hot;
      r.goods = was.goods;
      r.fenced.n -= took;
      sync(p.uid, true);
      return say(p, "Dino: not now — come back in a bit.", "Dino: agora não — volte daqui a pouco.", "warn");
    }
    keep(r);
    sack(p);
    // (he counts it: the wad in his hands a moment — and says what he thinks of it)
    fence.act = "count";
    countUntil = Date.now() + COUNT_MS;
    if (hot > 0) npcSay(fence, heat.line);
    else npcSay(fence, ["I'll find these a home.", "Eu arrumo dono pra isso."]);
    const things = (pt: boolean) =>
      sold
        .map((g) => `${(GOODS[g.kind]?.name ?? [g.kind, g.kind])[pt ? 1 : 0]} ${fmtMoney(goodPrice(g, rank))}`)
        .join(", ");
    const pc = Math.round(heat.cut * 100);
    say(
      p,
      `Dino: ${[hot > 0 ? `${fmtMoney(hot)} hot → ${fmtMoney(clean)} clean (his ${pc}%)` : "", sold.length ? things(false) : ""].filter(Boolean).join("; ")}.${kept.length || r.hot >= 1 ? " The rest another day." : ""}`,
      `Dino: ${[hot > 0 ? `${fmtMoney(hot)} quente → ${fmtMoney(clean)} limpo (${pc}% dele)` : "", sold.length ? things(true) : ""].filter(Boolean).join("; ")}.${kept.length || r.hot >= 1 ? " O resto outro dia." : ""}`,
    );
    xp(p, Math.max(1, Math.round((took / 100) * XP.fence)), "the fence");
  });
  // (plan 153 phase 6) the burner out: a black candybar in the hand while it's open (its case, back after)
  const cases = new Map<string, string>();
  room.onMessage("crime:burner", (client: WorldClient, m: { on?: boolean }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p) return;
    if (m?.on) {
      if (p.phoneCase !== "burner") cases.set(p.sid, p.phoneCase);
      p.phoneCase = "burner";
    } else if (p.phoneCase === "burner") {
      p.phoneCase = cases.get(p.sid) ?? "";
      cases.delete(p.sid);
    }
  });

  return {
    tick(dt, now) {
      // aims: held long enough, answered once
      for (const p of room.state.players.values()) {
        const t = targetOf(p);
        const a = aims.get(p.sid);
        if (!t) {
          if (a) aims.delete(p.sid);
          continue;
        }
        if (!a || a.target !== t) {
          aims.set(p.sid, { target: t, since: now, done: false });
          continue;
        }
        if (now - a.since < AIM_MS) continue;
        if (t.startsWith("p:")) {
          const q = room.state.players.get(t.slice(2));
          if (q) playerAimed(p, q, now);
        } else if (!a.done) {
          a.done = true;
          npcAimed(p, t.slice(2), now);
        }
      }
      for (const r of recs.values()) {
        if (r.search) searchTick(r, now);
        if (r.rob) robTick(r, now);
      }
      // (a sack lying too long, or its Drop gone: forgotten)
      for (const [id, k] of sacks)
        if (now - k.at > SACK_MS || !room.state.drops.has(id)) {
          sacks.delete(id);
          room.state.drops.delete(id);
        }
      till.step(now, dt);
      fear.step(now);
      drawTick(now);
      deliverStep(now);
      ownerTick(now);
      if (now - thinkAt < 250) return;
      fear.think(now, Math.min(1, (now - thinkAt) / 1000));
      thinkAt = now;
      placeContact();
      keepDay();
      holdsTick(now);
      refill(now);
      deliverTick(now);
      barks(now);
      for (const r of recs.values()) {
        const p = playerOfUid(r.uid);
        if (p) {
          sack(p);
          changes(p, r);
          // (knelt at a door walked away from, or the door's car gone: up again)
          if (r.picking && (p.busy !== PICK_BUSY || !myLockedCar(p, r.picking))) unpick(p);
          trackTick(r, p, now);
          if (r.plating && (p.act !== PLATES_ACT || now >= r.plating.until)) {
            if (p.act === PLATES_ACT && now >= r.plating.until) {
              r.cold.add(r.plating.id);
              say(p, "Cold plates on, front and back.", "Placas frias no lugar, na frente e atrás.");
            }
            if (p.act === PLATES_ACT) p.act = "";
            r.plating = null;
            sync(r.uid, true);
          }
          // (phase 12: the mask's on, or off)
          if (r.masking && (p.act !== MASK_ACT || now >= r.masking.until)) {
            if (p.act === MASK_ACT && now >= r.masking.until) {
              r.mask = r.masking.to;
              const by = r.mask ? maskWitness(p) : "";
              r.maskSeen = !!by;
              masks();
              if (by)
                say(
                  p,
                  `${by} saw you pull it on — it hides nothing now.`,
                  `${by} viu você colocar — agora não esconde nada.`,
                  "warn",
                );
              sync(r.uid, true);
            }
            if (p.act === MASK_ACT) p.act = "";
            r.masking = null;
          }
          // (the snips through the horn's wire)
          if (r.snip && (p.act !== SNIP_ACT || now >= r.snip.until)) {
            if (p.act === SNIP_ACT && now >= r.snip.until) {
              room.carSeat?.quiet(r.snip.id);
              say(p, "Cut — the alarm's dead.", "Cortado — o alarme morreu.");
            }
            if (p.act === SNIP_ACT) p.act = "";
            r.snip = null;
          }
          // (the slim jim's found the rod)
          if (r.slim && now >= r.slim.until && r.picking === r.slim.id) {
            r.picked.add(r.slim.id);
            unpick(p);
            sync(p.uid, true);
            say(p, "The rod's up — it's open, and nobody heard.", "A haste subiu — abriu, e ninguém ouviu.");
          }
        }
        keep(r);
        sync(r.uid);
      }
    },
    join(client, p) {
      // (plan 153 F6a: everyone's told their crimes on joining — nothing hot after a restart, the client says so)
      const r = rec(p.uid);
      r.sent = "";
      r.look = "";
      // (plan 170 phase 1: what the API kept of them — read once; a restart no longer wipes what's hot)
      if (!r.loaded) {
        if (config.offline) restore(r, hooks.keptOf?.(p.uid) ?? null);
        else
          void api.crimeOf(p.uid).then(
            (g) => restore(r, g.state),
            (e: unknown) => {
              console.warn(`[crime] ${p.uid}'s state: ${String(e)}`);
              r.loaded = true;
            },
          );
      }
      sync(p.uid, true);
      sack(p);
      masks(client);
      room.send(client, "crime:board", boardFor(p));
    },
    leave(_client, p) {
      aims.delete(p.sid);
      fear.leave(p.sid);
      told.delete(p.sid);
      cases.delete(p.sid);
      const r = recs.get(p.uid);
      if (r) {
        r.picking = "";
        r.lock = null;
        r.slim = null;
        if (r.mask) {
          r.mask = 0;
          r.maskSeen = false;
          r.masking = null;
          // (after they're gone from the state: the map's without them)
          setTimeout(() => room.crime && masks(), 0);
        }
      }
    },
    dispose() {
      room.crime = null;
    },
  };
});
