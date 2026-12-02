import { isLoadHeld } from "@yutopia/shared";
import { carKindOf, parkedPose } from "@yutopia/shared/car";
import { BUILDINGS, type Building } from "@yutopia/shared/grounds";
import { JOBS, payAt, rankOf } from "@yutopia/shared/jobs";
import { doorOf, route } from "@yutopia/shared/route";
import {
  BOARD_MAX,
  BOARD_MS,
  BOOT_REACH,
  type BoardLoad,
  backPoint,
  CARGO,
  type CargoKind,
  cargoOfDrop,
  carries,
  classFor,
  DOCK_REACH,
  DOCKS,
  DROP_REACH,
  GIVE_UP_AFTER,
  heldOfCargo,
  isLoadDrop,
  isLoadKind,
  KIND_NAME,
  KIND_RANK,
  KITCHENS,
  kindsAt,
  type Load,
  type LoadDone,
  type LoadKind,
  loadDrop,
  loadLine,
  type Orderer,
  payFor,
  placesOf,
  priceOf,
  type RunView,
  STOP_REACH,
  STOPPED,
  type Stop,
  type TransportView,
  trolleyTakes,
} from "@yutopia/shared/transport";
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
  /** (plan 148) a loose load laid on the land (a felled tree's logs): nobody's, anyone's to carry off */
  lay(cargo: CargoKind, n: number, x: number, y: number): void;
  /** (plan 148) the loose load in someone's hands (none: null) — and taken out of them (the saw's) */
  hands(p: Player): Loose | null;
  takeHands(p: Player): Loose | null;
  /** (plan 148) loose loads aboard a car (by its key): how many of a cargo, and taken out (all) */
  aboard(car: string, cargo: CargoKind): number;
  takeAboard(car: string, cargo: CargoKind): number;
  /** (plan 148) a car's loose loads changed: every car's of `cargo` (features/builder.ts tells the clients) */
  onAboard: ((cargo: CargoKind, byCar: Record<string, number>) => void) | null;
  /** a car of this key now (its kind, its back, stopped) */
  car(key: string): { key: string; kind: string; back: { x: number; z: number }; stopped: boolean } | null;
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
/** what a food order is, eaten (inventory EATEN: health and warmth) */
const MEAL = "meat_cooked";
/** (tests: YUTOPIA_COURIER_MS shortens the wait for the courier and its ride, read when it's needed) */
const courierAfter = () => Number(process.env.YUTOPIA_COURIER_MS) || COURIER_AFTER;
const LOOSE_MS = 10 * 60_000;
/** (plan 148) a felled tree's logs lie longer */
const looseMs = (c: CargoKind) => (c === "log" ? 45 * 60_000 : LOOSE_MS);
const KNOCK_EVERY = 250;
/** each kind's share of the board */
const SHARE: Record<LoadKind, number> = { food: 3, parcels: 3, cargo: 3, taxi: 2, bus: 1 };

const pick1 = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const bOf = (key: string): Building | undefined => BUILDINGS.find((b) => b.key === key);
const stopAt = (b: Building, out = 2): Stop => {
  const [x, z] = doorOf(b, out);
  return { x, z, name: b.name, building: b.key };
};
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
  const knockAt = new Map<number, number>();
  let seq = 0;
  let boardAt = 0;
  let sendAt = 0;
  let dirty = true;

  const players = () => [...room.state.players.values()].filter((q) => !q.bot);
  const playerOf = (uid: number) => players().find((q) => q.uid === uid);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  /** (plan 140 Eat & drink) a player's food come: a hot meal in their pack (or at their feet, the pack full) */
  const fed = (q: Player) => {
    const sv = room.survival;
    if (sv && !sv.give(q.sid, MEAL, 1)) sv.give(q.sid, MEAL, 1, true);
  };
  const say = (p: Player, text: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", { text, tone });
  };
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "transport");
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
  const makeFood = (): Load | null => {
    const kitchen = bOf(pick1(KITCHENS));
    if (!kitchen) return null;
    // (F5a) an NPC at home, hungry first; else anyone with a home; else a door in town
    const homes = room.npcMind?.homes() ?? [];
    const hungry = homes.filter((h) => h.hunger < 60);
    const h = pick1(hungry.length ? hungry : homes.length ? homes : [null]);
    const b = h ? bOf(h.home) : pick1(homesOfTown());
    if (!b || b.key === kitchen.key) return null;
    const to = { ...stopAt(b), name: h ? `${h.name} · ${b.name}` : b.name, npc: h?.key };
    const cargo: CargoKind = kitchen.key === "bakery" || Math.random() < 0.6 ? "bag" : "pizza";
    return make(
      "food",
      h ? { npc: h.key, name: h.name } : { town: true, name: b.name },
      stopAt(kitchen),
      [to],
      cargo,
      1,
    );
  };
  const makeParcels = (): Load | null => {
    const post = bOf("post");
    if (!post) return null;
    const doors = townDoors().filter((b) => b.key !== "post" && b.key !== "depot" && b.key !== "station");
    const n = 3 + Math.floor(Math.random() * 4);
    const pickd: Building[] = [];
    while (pickd.length < n && doors.length) pickd.push(doors.splice(Math.floor(Math.random() * doors.length), 1)[0]);
    // (round in an order a postman would walk it: nearest next)
    const to: Stop[] = [];
    let at = stopAt(post);
    const rest = pickd.map((b) => stopAt(b));
    while (rest.length) {
      rest.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
      at = rest.shift() as Stop;
      to.push(at);
    }
    return make("parcels", { town: true, name: "Post office" }, stopAt(post), to, "parcel", to.length);
  };
  const makeCargo = (): Load | null => {
    const froms = DOCKS.filter((d) => d.makes.length && bOf(d.building));
    const f = pick1(froms);
    const tos = DOCKS.filter((d) => d.building !== f.building && bOf(d.building));
    const t = pick1(tos);
    const fb = bOf(f.building);
    const tb = bOf(t.building);
    if (!fb || !tb) return null;
    const cargo = pick1(f.makes);
    const size = CARGO[cargo].size;
    // (a car's boot, a van's, a box truck's or a lorry's worth)
    const room_ = pick1([4, 4, 8, 10, 16, 18, 30, 40]);
    const n = Math.max(1, Math.floor(room_ / size));
    return make(
      "cargo",
      { town: true, name: tb.name },
      { ...stopAt(fb, 4), name: `${fb.name} dock` },
      [{ ...stopAt(tb, 4), name: `${tb.name} dock` }],
      cargo,
      n,
    );
  };
  const makeTaxi = (): Load | null => {
    const about = room.npcMind?.about() ?? [];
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
    const kerb = room.gridFor(0, 0).nearestOpen(a.x, a.y, 4) ?? { x: a.x, y: a.y };
    return make(
      "taxi",
      { npc: a.key, name: a.name },
      { x: kerb.x, z: kerb.y, name: a.name, npc: a.key },
      [stopAt(b)],
      null,
      1,
    );
  };
  const MAKERS: Record<Exclude<LoadKind, "bus">, () => Load | null> = {
    food: makeFood,
    parcels: makeParcels,
    cargo: makeCargo,
    taxi: makeTaxi,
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
    const count = (k: LoadKind) => [...board.values()].filter((l) => l.kind === k && !("uid" in l.who)).length;
    for (const k of Object.keys(MAKERS) as Exclude<LoadKind, "bus">[]) {
      if (board.size >= BOARD_MAX) break;
      if (count(k) >= SHARE[k]) continue;
      const l = MAKERS[k]();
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
    return stops.length >= 2 ? stops.map((s, i) => ({ x: s.x, z: s.z, name: s.name || `Stop ${i + 1}` })) : null;
  };

  // ── vehicles ──
  interface Car {
    /** the car's lasting id: its object's */
    key: string;
    kind: string;
    x: number;
    z: number;
    a: number;
    back: { x: number; z: number };
    stopped: boolean;
    own: (uid: number) => boolean;
    locked: boolean;
    vid: string;
  }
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
        back: backPoint(kind, v.x, v.z, v.a, Number(v.trailer) || 0),
        stopped: Math.abs(v.v) < STOPPED,
        own: (uid) => Number(def?.props?.ownerId) === uid,
        locked: !!def?.props?.locked,
        vid: v.id,
      };
    }
    if (!def || def.props?.driven) return null;
    const pose = parkedPose(def);
    const kind = carKindOf(def.props?.model);
    return {
      key: id,
      kind,
      x: pose.x,
      z: pose.y,
      a: pose.a,
      back: backPoint(kind, pose.x, pose.y, pose.a, Number(def.props?.trailer) || 0),
      stopped: true,
      own: (uid) => Number(def.props?.ownerId) === uid,
      locked: !!def.props?.locked,
      vid: "",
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
  const roomIn = (c: Car) => placesOf(c.kind) - aboardOf(c.key) - looseIn(c.key);
  const drivingOf = (p: Player): Car | null => {
    const m = /^drive:(.+)$/.exec(p.busy);
    return m ? carOf(m[1]) : null;
  };

  // ── the views ──
  const near = (p: Player, s: { x: number; z: number }, r: number) =>
    p.level === 0 && Math.hypot(p.x - s.x, p.y - s.z) <= r;
  const boardFor = (p: Player): BoardLoad[] => {
    const now = Date.now();
    const rank = rankOf(xpOf(p.uid));
    const scale = room.economy.pay.transport;
    return [...board.values()]
      .filter((l) => !l.taken)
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
    // (all picked or nothing in hand and none left to pick: the next stop not done)
    const toGo = l.to.find((s) => !s.done) ?? null;
    if (r.left > 0 && r.hand === 0 && sumAboard(r) === 0) return l.from;
    if (toGo?.uid) {
      const q = playerOf(toGo.uid);
      if (q) return { ...toGo, x: q.x, z: q.y };
    }
    return toGo;
  };
  const sumAboard = (r: Run) => [...r.aboard.values()].reduce((a, b) => a + b, 0);
  const runView = (r: Run): RunView => {
    const now = Date.now();
    const l = r.load;
    const f = r.fareKey ? room.npcMind?.fareOf(r.fareKey) : null;
    const rank = rankOf(xpOf(r.uid));
    return {
      id: l.id,
      kind: l.kind,
      line: loadLine(l),
      cargo: l.cargo,
      n: l.n,
      left: r.left,
      hand: r.hand,
      trolley: r.trolley,
      aboard: [...r.aboard].filter(([, n]) => n > 0).map(([car, n]) => ({ car, n })),
      given: r.given,
      lost: r.lost,
      damage: r.damage,
      ms: now - (l.taken?.at ?? now),
      hotMs: r.hotAt ? now - r.hotAt : 0,
      time: l.time,
      leg: legOf(r),
      from: l.from,
      to: l.to,
      fare: l.kind === "taxi" ? (f?.phase ?? (r.fareUid ? (r.meterAt ? "on" : "wait") : null)) : null,
      meterM: Math.round(r.meterM),
      pay: payAt(l.pay, rank, room.economy.pay.transport),
      own: r.own,
    };
  };
  const viewFor = (p: Player): TransportView => ({
    board: onDuty(p) ? boardFor(p) : [],
    run: runs.get(p.uid) ? runView(runs.get(p.uid) as Run) : null,
    kinds: kindsAt(xpOf(p.uid)),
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
    p.heldAt = Date.now();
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

  // ── done, failed ──
  const finish = (r: Run, failed = false) => {
    const l = r.load;
    runs.delete(r.uid);
    board.delete(l.id);
    for (const id of r.dropped) {
      room.state.drops.delete(id);
      dropRun.delete(id);
    }
    if (r.fareKey) room.npcMind?.fareOff(r.fareKey);
    if (l.kind === "bus") room.busGive?.(r.uid);
    const p = playerOf(r.uid);
    if (p && r.hand) setHands(p, null, 0);
    dirty = true;
    const now = Date.now();
    const ms = l.kind === "food" && r.hotAt ? now - r.hotAt : now - (l.taken?.at ?? now);
    const done: LoadDone = { id: l.id, kind: l.kind, pay: 0, tip: 0, late: 0, damage: 0, given: r.given, n: l.n };
    if (failed || r.given <= 0) {
      done.failed = true;
      if (p) {
        const c = clientOf(p);
        if (c) room.send(c, "transport:done", done);
        say(p, `${KIND_NAME[l.kind][0]}: not delivered — the load's gone back.`, "warn");
        sendTo(p);
      }
      courierFor(l);
      return;
    }
    const share = r.given / l.n;
    const sum = payFor(l, { ms, damage: r.damage, own: r.own });
    const base = Math.round(sum.pay * share);
    Object.assign(done, {
      pay: base,
      tip: Math.round(sum.tip * share),
      late: Math.round(sum.late * share),
      damage: Math.round(sum.damage * share),
    });
    // the orderer's side: an NPC fed, a player told
    if (l.kind === "food") {
      const to = l.to[0];
      if (to?.npc) room.npcMind?.nudge(to.npc, { hunger: 100 });
    }
    if ("uid" in l.who) {
      const q = playerOf(l.who.uid);
      if (q && l.kind === "food") fed(q);
      if (q && q.uid !== r.uid)
        say(q, l.kind === "food" ? "Food: delivered — it's in your pack." : `${KIND_NAME[l.kind][0]}: delivered.`);
    }
    if (!p) return;
    const detail = loadLine(l);
    void room.jobs?.done(p, "transport", base, Math.round(l.xp * share), detail).then((paid) => {
      const c = clientOf(p);
      if (c) room.send(c, "transport:done", { ...done, pay: paid });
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
        say(q, `The town's cab took you to ${to.name}.`);
      } else say(q, "Your cab came and went — you weren't there.", "warn");
      return;
    }
    if (l.kind === "food") {
      fed(q);
      say(q, "A courier brought your food — it's in your pack.");
    } else say(q, `A courier took your parcel to ${l.to[0]?.name ?? "its door"}.`);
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
    if (!onDuty(p)) return say(p, "Go on duty at the depot's window first.", "warn");
    if (runs.has(p.uid)) return say(p, "Finish (or give back) the load you have first.", "warn");
    if (!l || l.taken) return say(p, "That one's been taken.", "warn");
    if (!kindsAt(xpOf(p.uid)).includes(l.kind))
      return say(
        p,
        `${KIND_NAME[l.kind][0]} opens at rank ${KIND_RANK[l.kind]}: ${JOBS.transport.ranks[KIND_RANK[l.kind] - 1][0]}.`,
        "warn",
      );
    if ("uid" in l.who && l.who.uid === p.uid) return say(p, "That's your own order.", "warn");
    const r: Run = {
      load: l,
      uid: p.uid,
      left: l.kind === "taxi" || l.kind === "bus" ? 0 : l.n,
      hand: 0,
      trolley: false,
      aboard: new Map(),
      dropped: new Set(),
      given: 0,
      lost: 0,
      damage: 0,
      hotAt: 0,
      own: false,
      fareKey: "",
      fareUid: 0,
      meterM: 0,
      meterAt: null,
    };
    if (l.kind === "taxi") {
      if ("npc" in l.who) {
        if (!room.npcMind?.fare(l.who.npc, { x: l.from.x, y: l.from.z })) {
          board.delete(l.id);
          dirty = true;
          return say(p, `${l.who.name} found another way.`, "warn");
        }
        r.fareKey = l.who.npc;
      } else if ("uid" in l.who) r.fareUid = l.who.uid;
    }
    if (l.kind === "bus" && !room.busTake?.(p))
      return say(p, "The bus isn't at the depot's side of town — wait for it at a stop.", "warn");
    l.taken = { uid: p.uid, at: Date.now() };
    runs.set(p.uid, r);
    dirty = true;
    say(p, `Taken: ${loadLine(l)}.`);
    if ("uid" in l.who) {
      const q = playerOf(l.who.uid);
      if (q) say(q, `${p.name} took your ${KIND_NAME[l.kind][0].toLowerCase()} order.`);
    }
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
      for (const id of r.dropped) room.state.drops.delete(id);
      if (r.fareKey) room.npcMind?.fareOff(r.fareKey);
      setHands(p, null, 0);
      l.taken = undefined;
      for (const s of l.to) s.done = false;
      dirty = true;
      sendTo(p);
      return;
    }
    finish(r, r.given === 0);
  });
  room.on("transport:pick", (client, m) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || !r.load.cargo || busyHands(p)) return;
    const c = r.load.cargo;
    if (r.left <= 0 || r.hand > 0) return;
    if (!near(p, r.load.from, DROP_REACH + 1.5)) return say(p, `Pick it up at ${r.load.from.name}.`, "warn");
    const many = !!m?.trolley && trolleyTakes(c) > 1 ? Math.min(r.left, trolleyTakes(c)) : 1;
    r.left -= many;
    r.hand = many;
    r.trolley = many > 1 || !!m?.trolley;
    if (!r.hotAt) r.hotAt = Date.now();
    setHands(p, c, many, r.trolley && CARGO[c].carry);
    dirty = true;
    sendTo(p);
  });
  room.on("transport:load", (client, m) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    const car = carOf(String(m?.car ?? ""));
    // (plan 148) a loose load (a log) in the hands, no run's: into the back
    const h = p && !r?.hand ? loose.get(p.uid) : undefined;
    if (p && car && h) {
      if (busyHands(p)) return;
      if (!carries(car.kind, h.cargo))
        return say(p, `A ${car.kind} can't carry ${CARGO[h.cargo].name[0].toLowerCase()}.`, "warn");
      if (!near(p, car.back, BOOT_REACH + 0.4)) return say(p, "Stand at its back.", "warn");
      if (h.n * CARGO[h.cargo].size > roomIn(car)) return say(p, "No room left in it.", "warn");
      const mm = looseAboard.get(car.key) ?? new Map<CargoKind, number>();
      mm.set(h.cargo, (mm.get(h.cargo) ?? 0) + h.n);
      looseAboard.set(car.key, mm);
      loose.delete(p.uid);
      setHands(p, null, 0);
      aboardChanged(h.cargo);
      return;
    }
    if (!p || !r || !car || !r.load.cargo) return;
    const c = r.load.cargo;
    if (!carries(car.kind, c)) return say(p, `A ${car.kind} can't carry ${CARGO[c].name[0].toLowerCase()}.`, "warn");
    const size = CARGO[c].size;
    // (F6a) the back-in: its back at the dock, stopped — all of it at once (as much as fits)
    const atDock =
      r.hand === 0 &&
      r.left > 0 &&
      car.stopped &&
      Math.hypot(car.back.x - r.load.from.x, car.back.z - r.load.from.z) <= DOCK_REACH;
    if (atDock) {
      const n = Math.min(r.left, Math.floor(roomIn(car) / size));
      if (n <= 0) return say(p, "It's full.", "warn");
      r.left -= n;
      r.aboard.set(car.key, (r.aboard.get(car.key) ?? 0) + n);
      if (!r.hotAt) r.hotAt = Date.now();
      if (car.own(p.uid)) r.own = true;
      dirty = true;
      say(p, `Loaded ${n} × ${CARGO[c].name[0].toLowerCase()} from the dock.`);
      sendTo(p);
      return;
    }
    if (r.hand <= 0 || busyHands(p)) return;
    if (!near(p, car.back, BOOT_REACH + 0.4)) return say(p, "Stand at its back.", "warn");
    if (r.hand * size > roomIn(car)) return say(p, "No room left in it.", "warn");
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
      if (to && mine > 0 && r.hand === 0 && Math.hypot(car.back.x - to.x, car.back.z - to.z) <= DOCK_REACH) {
        r.aboard.delete(car.key);
        r.given += mine;
        dirty = true;
        say(p, `Unloaded ${mine} at ${to.name}.`);
        if (r.given + r.lost >= r.load.n) finish(r);
        else sendTo(p);
        return;
      }
    }
    if (busyHands(p) || !near(p, car.back, BOOT_REACH + 0.4)) return;
    if (r?.load.cargo && (r.aboard.get(car.key) ?? 0) > 0) {
      if (r.hand > 0) return;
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
    if (victim) say(victim, `Someone took ${n} × ${CARGO[cargo].name[0].toLowerCase()} from your load!`, "warn");
    dirty = true;
    if (o.given + o.lost >= o.load.n) finish(o, o.given === 0);
  };
  room.on("transport:drop", (client) => {
    const p = ready(client);
    const r = p ? runs.get(p.uid) : undefined;
    if (!p || !r || r.hand <= 0 || busyHands(p)) return;
    const l = r.load;
    const reach = l.kind === "cargo" ? DOCK_REACH : DROP_REACH + 0.6;
    const at = l.to.find((s) => {
      if (s.done) return false;
      if (s.uid) {
        const q = playerOf(s.uid);
        return !!q && q.level === p.level && Math.hypot(q.x - p.x, q.y - p.y) <= reach;
      }
      return near(p, s, reach);
    });
    if (!at) return say(p, "Not here — follow the marker.", "warn");
    if (l.kind === "parcels") {
      at.done = true;
      r.given += 1;
      r.hand -= 1;
    } else {
      r.given += r.hand;
      r.hand = 0;
      if (l.kind === "food") at.done = true;
    }
    if (r.hand <= 0) {
      r.trolley = false;
      setHands(p, null, 0);
    }
    dirty = true;
    if (r.given + r.lost >= l.n) {
      for (const s of l.to) s.done = true;
      finish(r);
      return;
    }
    sendTo(p);
  });
  room.on("transport:put", (client) => {
    const p = ready(client);
    if (!p) return;
    const r = runs.get(p.uid);
    if (r?.load.cargo && r.hand > 0) {
      const d = mkDrop(p, r.load.cargo, r.hand, p.uid);
      r.dropped.add(d.id);
      dropRun.set(d.id, r.uid);
      r.hand = 0;
      r.trolley = false;
      setHands(p, null, 0);
      dirty = true;
      sendTo(p);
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
      const d = mkDrop(p, r.load.cargo, n, r.uid, { x, y });
      r.dropped.add(d.id);
      dropRun.set(d.id, r.uid);
      hurt(r, (CARGO[r.load.cargo].frail * 0.35 * n) / r.load.n);
      const q = playerOf(r.uid);
      if (q) say(q, `${n} × ${CARGO[r.load.cargo].name[0].toLowerCase()} fell out of the back!`, "warn");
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
      if ((r.aboard.get(car.key) ?? 0) > 0 && r.load.cargo) hurt(r, CARGO[r.load.cargo].frail * j * 0.08);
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
      return say(p, "You've an order out already.", "warn");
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
      const b = bOf(String(m?.to ?? ""));
      if (!b) return say(p, "Where to?", "warn");
      l =
        kind === "parcels"
          ? make("parcels", who, { ...me, uid: undefined, name: `${p.name}'s parcel` }, [stopAt(b)], "parcel", 1)
          : make("taxi", who, { ...me, uid: undefined }, [stopAt(b)], null, 1);
    }
    if (p.level !== 0) return say(p, "Order from outside, on the ground.", "warn");
    board.set(l.id, l);
    dirty = true;
    const anyone = players().some((q) => q.uid !== p.uid && onDuty(q));
    say(
      p,
      anyone
        ? `Ordered: ${KIND_NAME[kind][0]}. A driver on duty will take it.`
        : `Ordered: ${KIND_NAME[kind][0]}. Nobody's on duty — a courier will see to it.`,
    );
  });

  const hooks: TransportHooks = {
    pick(client, p, d) {
      const cargo = cargoOfDrop(d.item);
      if (!cargo || busyHands(p)) return;
      const ownerRun = dropRun.get(d.id);
      const r = ownerRun !== undefined ? runs.get(ownerRun) : undefined;
      const mine = runs.get(p.uid);
      if (r && r.uid === p.uid) {
        if (r.hand > 0) return;
        const n = Math.min(d.n, CARGO[cargo].carry ? trolleyTakes(cargo) || 1 : 1);
        r.hand = n;
        r.trolley = n > 1;
        if (n >= d.n) {
          room.state.drops.delete(d.id);
          r.dropped.delete(d.id);
          dropRun.delete(d.id);
        } else d.n -= n;
        setHands(p, cargo, n, r.trolley);
        hurt(r, 0);
        sendTo(p);
        return;
      }
      if (mine?.hand || loose.has(p.uid)) return;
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
    lay(cargo, n, x, y) {
      const d = new Drop();
      const now = Date.now();
      d.id = `l${now.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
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
    onAboard: null,
    car(key) {
      const c = carOf(key);
      return c ? { key: c.key, kind: c.kind, back: c.back, stopped: c.stopped } : null;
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
        for (const d of [...room.state.drops.values()])
          if (
            isLoadDrop(d.item) &&
            !dropRun.has(d.id) &&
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
            !players().some((q) => q.uid !== (l.who as { uid: number }).uid && onDuty(q) && !runs.has(q.uid))
          ) {
            board.delete(id);
            courierFor(l);
            dirty = true;
          }
      }
      for (let i = couriers.length - 1; i >= 0; i--)
        if (now >= couriers[i].at) {
          courierDone(couriers[i].load);
          couriers.splice(i, 1);
        }
      // each run: the taxi's fare, the bus, out of time
      for (const r of [...runs.values()]) {
        const l = r.load;
        const p = playerOf(r.uid);
        // (out of time: food's from its pick-up — as its pay and warmth are —, the rest from when it was taken; never
        // under GIVE_UP_MIN — getting to a far kitchen or dock takes a while)
        const since = l.kind === "food" && r.hotAt ? r.hotAt : (l.taken?.at ?? now);
        if (now - since > Math.max(GIVE_UP_MIN, l.time * GIVE_UP_AFTER)) {
          finish(r, true);
          continue;
        }
        if (!p) continue;
        // (in a vehicle with a load in my hands: on the seat beside me if it fits — else set down where I got in)
        if (r.hand > 0 && l.cargo && busyHands(p)) {
          const vid = /^(?:drive|ride:car):(.+)$/.exec(p.busy)?.[1];
          const car = vid ? carOf(vid) : null;
          if (car && carries(car.kind, l.cargo) && r.hand * CARGO[l.cargo].size <= roomIn(car)) {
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
    },
    join(_client, p) {
      if (runs.has(p.uid)) dirty = true;
    },
    dispose() {
      room.transport = null;
    },
  };

  // ── the taxi: the fare aboard, the meter, let off ──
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
        if (room.npcMind?.board(r.fareKey, car.vid)) {
          r.meterAt = { x: car.x, z: car.z };
          r.hotAt = Date.now();
          say(p, `${l.who.name} got in. To ${to?.name ?? "town"}.`);
          dirty = true;
        }
        return;
      }
      if (f.phase === "on" && car && f.vid === car.vid) {
        meter(r, car);
        if (to && car.stopped && Math.hypot(car.x - to.x, car.z - to.z) <= STOP_REACH) {
          room.npcMind?.alight(r.fareKey, { x: to.x, y: to.z });
          r.fareKey = "";
          r.given = 1;
          finish(r);
        }
      }
      return;
    }
    if (r.fareUid) {
      const q = playerOf(r.fareUid);
      if (!q) return finish(r, true);
      const aboard = !!car && q.busy === `ride:car:${car.vid}`;
      if (aboard && car) {
        if (!r.meterAt) {
          r.meterAt = { x: car.x, z: car.z };
          r.hotAt = Date.now();
          dirty = true;
        }
        meter(r, car);
        if (to && car.stopped && Math.hypot(car.x - to.x, car.z - to.z) <= STOP_REACH) {
          r.given = 1;
          say(q, `Here's ${to.name}.`);
          finish(r);
        }
      }
    }
  }
  function meter(r: Run, car: Car) {
    if (!r.meterAt) return;
    const d = Math.hypot(car.x - r.meterAt.x, car.z - r.meterAt.z);
    if (d > 0.5 && d < 60) r.meterM += d;
    r.meterAt = { x: car.x, z: car.z };
  }

  // ── the bus shift (F1a rank 4): the line driven by a player, a stop at a time (features/npc-drive.ts gives way) ──
  function busStep(r: Run, p: Player) {
    const car = drivingOf(p);
    const l = r.load;
    if (!car || car.kind !== "bus") return;
    const next = l.to.find((s) => !s.done);
    if (!next) {
      finish(r);
      return;
    }
    if (car.stopped && Math.hypot(car.x - next.x, car.z - next.z) <= STOP_REACH) {
      next.done = true;
      r.given += 1;
      room.busServe?.(car.vid, l.to.indexOf(next));
      dirty = true;
      if (l.to.every((s) => s.done)) {
        finish(r);
      } else say(p, `${next.name} served — on to ${l.to.find((s) => !s.done)?.name ?? "the end"}.`);
    }
  }
});

export { isLoadKind };
