import {
  CAR_FLAGS,
  type CarKind,
  type CarSpec,
  type CarWire,
  type Controls,
  carKindOf,
  groundsWorld,
  headingOf,
  headingQuat,
  parkedPose,
  SEATS_OF,
  SPECS,
  setEngine,
  toWire,
} from "@yutopia/shared/car";
import { aiControls } from "@yutopia/shared/car/ai";
import type { Drive } from "@yutopia/shared/car/drive";
import {
  backControls,
  Driver,
  forwardAgain,
  Junctions,
  type Obstacle,
  type Order,
  projectExact,
  railStep,
  type Sense,
} from "@yutopia/shared/car/driver";
import { JoltCarWorld } from "@yutopia/shared/car/jolt-world";
import {
  buildLanes,
  freeBack,
  freeInto,
  freeOnto,
  type Lane,
  type LaneAt,
  type LaneGraph,
  lanePath,
  nearestLane,
  pointOn,
  type Seg,
  segRoute,
} from "@yutopia/shared/car/lanes";
import { nightness } from "@yutopia/shared/dark";
import { heightAt, WAYS } from "@yutopia/shared/grounds";
import type { BusStop } from "@yutopia/shared/npc/places";
import { onEditsLaid } from "./land.ts";
import type { Vehicle } from "./schema.ts";
import { fromSchema, type WorldRoom } from "./WorldRoom.ts";

// The cast's drivers' bodies (docs/plan/143-npc-drivers.md, phase 5). Each NPC at a wheel has a head (shared
// car/driver.ts: the lanes, giving way, the ladder when stuck) and a body that does what it says: near anyone, a Jolt car
// in the server's own car world — the same physics as a player's, bumping what's there (other cars as kinematic boxes);
// away from everyone, on rails (SA's "dummy" cars): its speed eased along its line, nothing simulated. Its state goes out
// as a driver's client's would (features/cars.ts's hub), so every client plays it back as any car.
//
// What they're out for, their job: cruising (F5a: on at each junction, a random turn, kept to their roads — F4a), a bus
// line (F6a: stop to stop, round and round, its doors open at each), to a place (home: into its spot and parked), or a
// halt (pulled up where they are and out — hit hard, out to have a word). npc-life.ts gives the jobs and hears back.

const NEAR = 180; // m: someone this near — on Jolt
const FAR = 210; // m: …and back on rails only once nobody's this near (no flicking between the two at the edge)
const SEEN = 110; // m: someone this near can see it (no jumps under their eyes, F9a)
const MAX_JOLT = 24; // cars on Jolt at once (the rest on rails, nearest first)
const SENSE_R = 60; // m: what's this near is what it looks out for
const STEP = 1 / 60;
const STOP_MS = 18_000; // a bus at a stop, its doors open
const BOX_EVERY = 250; // ms: the other cars' boxes in the Jolt world moved
const PARKED_EVERY = 2000; // ms: the parked cars looked over again
const REPLAN_MS = 15_000; // no way to its job's end by the lanes: cruised this long, then tried again
const GRAPH_LATE = 400; // ms: edits laid — the lanes made again a moment after (several at once: once)
const FAST = process.env.YUTOPIA_LIFE_FAST === "1";
const JOLT = process.env.YUTOPIA_AI_JOLT !== "0";
const LOG = process.env.YUTOPIA_DRIVE_LOG === "1";

export type DriveJob =
  | { k: "cruise"; roads: ReadonlySet<string> | null }
  | { k: "line"; stops: readonly BusStop[]; next: number }
  | { k: "to"; x: number; z: number; a: number }
  | { k: "halt" };

export interface DriveEvents {
  /** parked and out (a "to" or a "halt" done, or the car's gone): beside its door at (x, z) */
  out(who: string, x: number, z: number, why: "parked" | "jacked" | "put-out" | "gone"): void;
  /** a bus at its stop `n` (its doors open till it leaves) / leaving it */
  atStop?(who: string, vid: string, n: number): void;
  offStop?(who: string, vid: string, n: number): void;
  /** honked (something in their way) */
  honked?(who: string): void;
  /** another car ran into theirs, hard as `j` (N·s) */
  struck?(who: string, j: number, by: string): void;
  /** jacked (pulled out by a player): `by` their session */
  jacked?(who: string, by: string, x: number, z: number): void;
}

interface Rider {
  who: string;
  vid: string;
  obj: string;
  kind: CarKind;
  spec: CarSpec;
  job: DriveJob;
  head: Driver;
  order: Order | null;
  // where it is (rails: the truth; Jolt: read back from it)
  x: number;
  z: number;
  a: number;
  v: number;
  back: boolean;
  jolt: Drive | null;
  /** its line's s on Jolt (the pursuit's) */
  js: number;
  seq: number;
  st: number;
  hornUntil: number;
  /** a bus at a stop: which, till when */
  stop: { n: number; until: number } | null;
  /** braking (for its lamps) */
  braking: boolean;
  /** its lanes allowed (cruising in its roads) */
  ok: ((l: Lane) => boolean) | undefined;
  /** its job's end found no way there by the lanes, this many times running (a "to": parked where it is at the third) */
  lost: number;
  /** cruising meanwhile: its job tried again then (ms; 0 none) */
  replanAt: number;
  /** Jolt wouldn't take it: not tried again till then (ms) */
  joltNo: number;
}

export class NpcDrivers {
  private g: LaneGraph;
  private readonly riders = new Map<string, Rider>();
  private readonly junctions = new Junctions();
  private jw: JoltCarWorld | null = null;
  private acc = 0;
  private boxesAt = 0;
  private parkedAt = 0;
  /** (plan 152 phase 2) pulled over for a police siren till then (ms), by who's at the wheel */
  private pulled = new Map<string, number>();
  private parkedCars: { id: string; x: number; z: number; a: number; kind: CarKind }[] = [];
  private boxes = new Set<string>();
  private remakeAt = 0;
  private trimAt = 0;
  private readonly logAt = new Map<string, number>();
  private readonly offLaid: () => void;
  private dead = false;

  constructor(
    private readonly room: WorldRoom,
    private readonly ev: DriveEvents,
  ) {
    this.g = buildLanes(WAYS);
    this.offLaid = onEditsLaid(() => {
      this.remakeAt = Date.now() + GRAPH_LATE;
    });
    if (JOLT)
      void JoltCarWorld.create(groundsWorld(), { statics: 4000, things: 8, vehicles: 120 })
        .then((w) => {
          if (this.dead) w.dispose();
          else this.jw = w;
        })
        .catch((e) => console.warn("[drivers] no Jolt for the cast's cars:", e));
    const hub = room.npcCars;
    if (hub) {
      hub.onJack = (vid, who, by) => {
        const r = this.riders.get(who);
        if (!r || r.vid !== vid) return;
        this.drop(r);
        const out = this.door(r, 0);
        this.ev.jacked?.(who, by, out.x, out.z);
        this.ev.out(who, out.x, out.z, "jacked");
      };
      hub.onOut = (vid, who, x, z) => {
        // (a driver, or one riding with them — a bus's: either way out, there)
        const r = this.riders.get(who);
        if (r && r.vid === vid) this.drop(r);
        this.ev.out(who, x, z, "put-out");
      };
      hub.onStruck = (vid, j, by, _x, _z, vx, vz) => {
        for (const r of this.riders.values()) {
          if (r.vid !== vid) continue;
          // (its body pushed: on Jolt, the blow; on rails, it's slowed)
          if (r.jolt) {
            const m = r.spec.mass;
            const s = r.jolt.s;
            r.jolt.car.setVelocity(
              [
                s.v.x + (Math.sign(vx) * Math.min(j, 40_000)) / m,
                s.v.y,
                s.v.z + (Math.sign(vz) * Math.min(j, 40_000)) / m,
              ],
              [0, 0, 0],
            );
          } else r.v = Math.max(0, r.v - j / r.spec.mass);
          this.ev.struck?.(r.who, j, by);
        }
      };
    }
  }

  /** The lanes, for a path's look-ups (npc-life's: the nearest stop's lane). */
  graph(): LaneGraph {
    return this.g;
  }
  has(who: string): boolean {
    return this.riders.has(who);
  }
  vidOf(who: string): string | null {
    return this.riders.get(who)?.vid ?? null;
  }
  /** Where they are (their car's middle), and how fast. */
  where(who: string): { x: number; z: number; a: number; v: number } | null {
    const r = this.riders.get(who);
    return r ? { x: r.x, z: r.z, a: r.a, v: r.v } : null;
  }
  /** A bus at a stop now: which (null: on its way). */
  stopOf(who: string): number | null {
    return this.riders.get(who)?.stop?.n ?? null;
  }

  /** `who` gets in their car (an object parked: out on the road for them) and off on `job`. False: it's not there to
   *  take (in use, gone). */
  start(who: string, objId: string, job: DriveJob): Vehicle | null {
    const hub = this.room.npcCars;
    if (!hub || this.riders.has(who)) return null;
    const live = hub.liveOf(objId);
    // (no road near where it's parked: not taken out at all — nowhere to drive it)
    const at = live ? { x: live.x, z: live.z } : hub.parked(objId);
    if (!at || !nearestLane(this.g, at.x, at.z, 400)) return null;
    // (out already: theirs only if nobody's at its wheel — left where it was pulled up, say)
    const v = live ?? hub.takeOut(objId);
    if (!v) return null;
    if (!hub.seat(v.id, 0, who)) {
      if (!live) hub.park(v.id);
      return null;
    }
    const kind = (v.kind as CarKind) in SPECS ? (v.kind as CarKind) : carKindOf(v.kind);
    const spec = SPECS[kind];
    const b = spec.body;
    const r: Rider = {
      who,
      vid: v.id,
      obj: objId,
      kind,
      spec,
      job,
      head: new Driver(this.g, who, b.width / 2, b.ahead, topOf(spec, job)),
      order: null,
      x: v.x,
      z: v.z,
      a: v.a,
      v: 0,
      back: false,
      jolt: null,
      js: 0,
      seq: v.seq + 1,
      st: v.st,
      hornUntil: 0,
      stop: null,
      braking: false,
      ok: undefined,
      lost: 0,
      replanAt: 0,
      joltNo: 0,
    };
    this.riders.set(who, r);
    // (its own parked pose no longer in the way of itself — the parked list is looked over only every 2 s)
    this.parkedCars = this.parkedCars.filter((c) => c.id !== objId);
    if (this.boxes.delete(`p:${objId}`)) this.jw?.world.removeVehicle(`p:${objId}`);
    // (a bus: on from the stop nearest by the road — not one just behind it, round the whole town to get back to)
    if (job.k === "line") job.next = this.firstStop(r, job.stops);
    this.plan(r);
    return v;
  }
  /** A new job for one at the wheel (home time: "to" its spot; hit hard: "halt"). */
  setJob(who: string, job: DriveJob): void {
    const r = this.riders.get(who);
    if (!r) return;
    if (r.stop) this.leaveStop(r);
    r.job = job;
    r.lost = 0;
    r.replanAt = 0;
    // (a line — its stops changed —: on from the stop nearest by the road)
    if (job.k === "line") job.next = this.firstStop(r, job.stops);
    if (job.k !== "halt") this.plan(r);
  }
  /** (plan 169 phase 9) Lights and siren on their car (an NPC unit's), or off. */
  siren(who: string, on: boolean): void {
    if (on) this.sirenOn.add(who);
    else this.sirenOn.delete(who);
  }
  private sirenOn = new Set<string>();
  /** (plan 169 phase 7) Held where they are (a traffic stop: eased to a stop, the hazards on) for `ms` more. */
  hold(who: string, ms: number): void {
    if (this.riders.has(who)) this.pulled.set(who, Date.now() + ms);
  }
  /** Floored away for `s` seconds (F10a: shot at) — off a bus's stop, on along its job, fast and waiting for nobody. */
  rush(who: string, s: number): void {
    const r = this.riders.get(who);
    if (!r) return;
    if (r.stop) {
      this.leaveStop(r);
      if (r.job.k === "line") this.plan(r);
    }
    r.head.rush = Math.max(r.head.rush, s);
  }
  /** Sent home (an admin's "every NPC driver parked home"): out beside it, the car parked and back at its home. */
  sendHome(who: string): void {
    const r = this.riders.get(who);
    const hub = this.room.npcCars;
    if (!r || !hub) return;
    const out = this.door(r, 0);
    this.drop(r);
    hub.unseat(r.vid, who);
    // (out first — a bus's riders with them —, so it's empty to park)
    this.ev.out(who, out.x, out.z, "put-out");
    hub.park(r.vid);
    hub.home(r.obj);
  }
  /** Out of it at once (they're gone, the room's closing): the car left where it is. */
  leave(who: string): void {
    const r = this.riders.get(who);
    if (!r) return;
    const hub = this.room.npcCars;
    this.drop(r);
    hub?.unseat(r.vid, who);
    hub?.park(r.vid);
  }

  /** Off the wheel: its Jolt body gone, its junctions let go, forgotten. */
  private drop(r: Rider): void {
    if (r.jolt && this.jw) this.jw.remove(r.jolt);
    r.jolt = null;
    this.junctions.release(r.who);
    if (r.stop) this.leaveStop(r);
    this.riders.delete(r.who);
  }
  private leaveStop(r: Rider): void {
    const n = r.stop?.n ?? -1;
    r.stop = null;
    const v = this.room.state.vehicles.get(r.vid);
    if (v) v.stop = "";
    if (n >= 0) this.ev.offStop?.(r.who, r.vid, n);
  }
  /** A seat's door, out on the ground. */
  private door(r: Rider, i: number): { x: number; z: number } {
    const [lx, lz] = SEATS_OF[r.kind].out[i]?.[0] ?? [0, 2];
    const c = Math.cos(r.a);
    const s = Math.sin(r.a);
    return { x: r.x + c * lx - s * lz, z: r.z + s * lx + c * lz };
  }

  // ── paths ──
  /** Its path for its job, from where it is. */
  private plan(r: Rider): void {
    const g = this.g;
    const j = r.job;
    r.ok = undefined;
    if (j.k === "cruise" && j.roads?.size) {
      const roads = j.roads;
      // (its roads only — if they're there to drive)
      if (g.lanes.some((l) => roads.has(l.way))) r.ok = (l) => roads.has(l.way);
    }
    const head = new Driver(g, r.who, r.spec.body.width / 2, r.spec.body.ahead, topOf(r.spec, j));
    head.rush = r.head.rush;
    this.junctions.release(r.who);
    r.head = head;
    const onto = this.onto(r);
    if (!onto) {
      // (no lane anywhere near: nowhere to go — parked again, they'll get out)
      r.job = { k: "halt" };
      return;
    }
    const { segs, at } = onto;
    if (j.k === "cruise") {
      const L = g.lanes[at.lane];
      segs.push({ k: "lane", id: at.lane, s0: at.s, s1: L.r.len });
      head.more = (last) => this.cruiseOn(r, last);
    } else {
      const to = j.k === "line" ? j.stops[j.next % j.stops.length] : j.k === "to" ? j : null;
      if (!to) return;
      // (its end: a stop on the lane by it, its way; a spot off the lanes, the last stretch into it from whichever lane
      // near it is the shortest way there — the one it's on, often, a few metres on)
      const into = j.k === "to";
      const ends: LaneAt[] = [];
      const e0 = nearestLane(g, to.x, to.z, 80, r.ok, to.a) ?? nearestLane(g, to.x, to.z, 400);
      if (e0) ends.push(e0);
      if (into)
        for (let k = 0; k < 4; k++) {
          const e = nearestLane(g, to.x, to.z, 30, (l) => !ends.some((x) => x.lane === l.id));
          if (e) ends.push(e);
        }
      let best: { way: Seg[]; lane: number; s: number; len: number } | null = null;
      for (const e of ends) {
        let endS = into ? Math.max(0, e.s - 8) : e.s;
        // (on that lane already, the spot ahead: in from just past here)
        if (into && e.lane === at.lane && e.s > at.s + 1) endS = Math.max(at.s + 0.5, endS);
        const way =
          lanePath(g, at, { lane: e.lane, s: endS, d: 0 }, r.ok) ?? lanePath(g, at, { lane: e.lane, s: endS, d: 0 });
        if (!way) continue;
        let len = 0;
        for (const sg of way) {
          const q = segRoute(g, sg);
          len += q.s1 - q.s0;
        }
        if (into) {
          const p = pointOn(g.lanes[e.lane].r, endS);
          len += Math.hypot(p.x - to.x, p.z - to.z) * 1.5;
        }
        if (!best || len < best.len) best = { way, lane: e.lane, s: endS, len };
      }
      if (!best) {
        r.lost++;
        // (no way there by the lanes, again and again: a "to" pulled up and parked where it is — they walk —; a bus's
        // stop out of reach, on to its next)
        if (j.k === "to" && r.lost >= 3) {
          r.job = { k: "halt" };
          return;
        }
        if (j.k === "line") j.next = (j.next + 1) % j.stops.length;
        // (cruised a while meanwhile — the next try, from somewhere else)
        segs.push({ k: "lane", id: at.lane, s0: at.s, s1: g.lanes[at.lane].r.len });
        head.more = (last) => this.cruiseOn(r, last);
        r.replanAt = Date.now() + REPLAN_MS;
      } else {
        r.lost = 0;
        r.replanAt = 0;
        segs.push(...best.way);
        if (into) {
          const p = pointOn(g.lanes[best.lane].r, best.s);
          segs.push({ k: "free", r: freeInto(p, j.x, j.z, j.a) });
        }
      }
    }
    head.setPath(segs);
  }
  /** From where it is onto the lanes: the pieces to get there (backing out of a spot first if it faces away), and
   *  where on the lanes it then is. */
  private onto(r: Rider): { segs: Seg[]; at: LaneAt } | null {
    const g = this.g;
    const near = nearestLane(g, r.x, r.z, 80, r.ok, r.a) ?? nearestLane(g, r.x, r.z, 400, undefined, r.a);
    if (!near) return null;
    const L = g.lanes[near.lane];
    const here = pointOn(L.r, near.s);
    const off = Math.abs(Math.atan2(Math.sin(here.a - r.a), Math.cos(here.a - r.a)));
    // (on it already, going its way: on from here)
    if (near.d < 2.5 && off < 0.7) return { segs: [], at: near };
    const segs: Seg[] = [];
    let x = r.x;
    let z = r.z;
    let a = r.a;
    const s1 = Math.min(L.r.len, near.s + 14);
    const p = pointOn(L.r, s1);
    // (the lane's behind it — nosed into its spot —: backed out first, then round onto it)
    if ((p.x - x) * Math.cos(a) + (p.z - z) * Math.sin(a) < 2) {
      const back = freeBack(x, z, a, 7);
      segs.push({ k: "free", r: back, back: true });
      x -= Math.cos(a) * 7;
      z -= Math.sin(a) * 7;
      a += wrap(Math.atan2(p.z - z, p.x - x) - a) * 0.5;
    }
    segs.push({ k: "free", r: freeOnto(x, z, a, p) });
    return { segs, at: { lane: near.lane, s: s1, d: 0 } };
  }
  /** The stop it's nearest by the road from where it is (its path's length). */
  private firstStop(r: Rider, stops: readonly BusStop[]): number {
    const g = this.g;
    const on = this.onto(r);
    if (!on) return 0;
    let best = 0;
    let bd = Number.POSITIVE_INFINITY;
    stops.forEach((st, i) => {
      const e = nearestLane(g, st.x, st.z, 80, undefined, st.a);
      if (!e) return;
      const p = lanePath(g, on.at, { lane: e.lane, s: e.s, d: 0 });
      if (!p) return;
      let len = 0;
      for (const sg of p) {
        const q = segRoute(g, sg);
        len += q.s1 - q.s0;
      }
      if (len < bd) [best, bd] = [i, len];
    });
    return best;
  }
  /** Cruising on (F5a): at the junction, a random way on — one of its roads, if it keeps to some. */
  private cruiseOn(r: Rider, last: Seg): Seg[] | null {
    const g = this.g;
    if (last.k !== "lane") return null;
    const ks = g.next[last.id] ?? [];
    if (!ks.length) return null;
    const mine = r.ok ? ks.filter((k) => r.ok?.(g.lanes[g.links[k].to])) : ks;
    // (a U-turn only where there's nothing else: a dead end)
    const pool = mine.length ? mine : ks;
    const fwd = pool.filter((k) => g.links[k].turn !== "u");
    const from = fwd.length ? fwd : pool;
    const k = g.links[from[Math.floor(Math.random() * from.length)]];
    return [
      { k: "link", id: k.id },
      { k: "lane", id: k.to, s0: 0, s1: g.lanes[k.to].r.len },
    ];
  }

  // ── a step of every driver ──
  tick(dt: number, now: number): void {
    if (!this.riders.size) {
      this.acc = 0;
      return;
    }
    if (this.remakeAt && now >= this.remakeAt) {
      this.remakeAt = 0;
      this.g = buildLanes(WAYS);
      for (const r of this.riders.values()) if (r.job.k !== "halt") this.plan(r);
    }
    const hub = this.room.npcCars;
    if (!hub) return;
    // (who's out there to see, to be careful of)
    const people: { x: number; z: number }[] = [];
    const walkers: Obstacle[] = [];
    const cars: { id: string; x: number; z: number; a: number; vx: number; vz: number; kind: CarKind }[] = [];
    const sirens: { id: string; x: number; z: number; v: number }[] = [];
    for (const p of this.room.state.players.values()) {
      if (p.level !== 0) continue;
      people.push({ x: p.x, z: p.y });
      if (!p.busy.startsWith("drive:") && !p.busy.startsWith("ride:"))
        walkers.push({ x: p.x, z: p.y, r: 0.45, alive: true });
    }
    for (const n of this.room.state.npcs.values())
      if (n.level === 0 && !n.car) walkers.push({ x: n.x, z: n.y, r: 0.45, alive: true });
    for (const an of this.room.state.animals.values())
      if (an.h < 0.5) walkers.push({ x: an.x, z: an.y, r: 0.8, alive: true });
    for (const v of this.room.state.vehicles.values()) {
      if (!v.shown && !v.seats) continue;
      const kind = (v.kind as CarKind) in SPECS ? (v.kind as CarKind) : null;
      if (kind) cars.push({ id: v.id, x: v.x, z: v.z, a: v.a, vx: v.vx, vz: v.vz, kind });
      if (v.fl & CAR_FLAGS.siren) sirens.push({ id: v.id, x: v.x, z: v.z, v: Math.hypot(v.vx, v.vz) });
    }
    if (now >= this.parkedAt) {
      this.parkedAt = now + PARKED_EVERY;
      this.parkedCars = [];
      for (const o of this.room.state.objects.values()) {
        if (o.kind !== "car") continue;
        const def = fromSchema(o);
        if (def.props?.driven || Number(def.props?.level ?? 0) !== 0) continue;
        const p = parkedPose(def);
        this.parkedCars.push({ id: o.id, x: p.x, z: p.y, a: p.a, kind: carKindOf(def.props?.model) });
      }
    }
    const night = nightness(this.room.state.hour);
    const w = this.room.state.weather;
    const slip = w.kind === "snow" || w.kind === "sleet" ? 0.35 : w.kind === "rain" ? 0.12 : 0;
    // (on Jolt: the nearest to someone, as many as it takes)
    const want: [Rider, number][] = [];
    for (const r of this.riders.values()) {
      let d = Number.POSITIVE_INFINITY;
      for (const p of people) d = Math.min(d, Math.hypot(p.x - r.x, p.z - r.z));
      want.push([r, d]);
    }
    want.sort((a, b) => a[1] - b[1]);
    // (a parked car taken out since — anyone's — not in the way of anyone)
    if (this.parkedCars.length)
      this.parkedCars = this.parkedCars.filter((c) => !this.room.state.vehicles.has(`car:${c.id}`));
    const jw = this.jw;
    want.forEach(([r, d], i) => {
      // (on near someone; off only once they're well away — or past the most there may be)
      const on = !!jw && i < MAX_JOLT && d < (r.jolt ? FAR : NEAR);
      if (on && !r.jolt && jw && now >= r.joltNo) this.toJolt(r, jw);
      else if (!on && r.jolt) this.toRails(r);
    });
    this.junctions.sweep(now, (who) => this.riders.has(who));
    // ── each one's head: what it wants ──
    for (const [r, d] of want) {
      const v = this.room.state.vehicles.get(r.vid);
      // (its car gone from under it — towed, deleted, a player at its wheel)
      if (!v || hub.seats(r.vid)[0] !== r.who) {
        this.drop(r);
        const out = this.door(r, 0);
        this.ev.out(r.who, out.x, out.z, "gone");
        continue;
      }
      if (r.jolt) {
        const s = r.jolt.s;
        r.x = s.p.x;
        r.z = s.p.z;
        r.a = headingOf(s.q);
        r.v = Math.abs(s.v.x * Math.cos(r.a) + s.v.z * Math.sin(r.a));
      }
      const seen = d < SEEN;
      // ── a bus at its stop: doors open, then on to the next ──
      if (r.stop) {
        r.v = 0;
        if (now < r.stop.until) {
          if (!r.jolt) this.rails(r, v, now, night, dt, 0);
          continue;
        }
        const j = r.job;
        this.leaveStop(r);
        if (j.k === "line") {
          j.next = (j.next + 1) % j.stops.length;
          this.plan(r);
        }
      }
      // (cruising meanwhile, no way to its job's end found: tried again)
      if (r.replanAt && now >= r.replanAt && !r.stop) {
        r.replanAt = 0;
        this.plan(r);
      }
      const sense: Sense = {
        now,
        obstacles: this.near(r, walkers, cars),
        seen,
        junctions: this.junctions,
        cars: cars.filter((c) => c.id !== r.vid && Math.hypot(c.x - r.x, c.z - r.z) < 80 && Math.hypot(c.vx, c.vz) > 1),
        slip,
      };
      const o = r.head.think(dt, r.x, r.z, r.a, r.back ? -r.v : r.v, sense);
      if (r.job.k === "halt") {
        o.want = 0;
        o.horn = false;
        o.reset = null;
      }
      // (plan 152 phase 2) a police siren coming up from behind (or alongside): eased to a stop, the hazards on, and
      // held a few seconds after it's gone by — the GTA way, the lane left to it
      for (const c of sirens) {
        if (c.id === r.vid || c.v < 2) continue;
        const dx = c.x - r.x;
        const dz = c.z - r.z;
        if (Math.hypot(dx, dz) < 45 && dx * Math.cos(r.a) + dz * Math.sin(r.a) < 6) this.pulled.set(r.who, now + 3000);
      }
      if ((this.pulled.get(r.who) ?? 0) > now) {
        o.want = 0;
        o.horn = false;
      } else this.pulled.delete(r.who);
      // (into its spot: there, near enough — pulled up and parked; the last metres' curve is the head's least sure)
      const j = r.job;
      if (
        j.k === "to" &&
        (Math.hypot(r.x - j.x, r.z - j.z) < 2.5 || (r.head.left() < 6 && Math.hypot(r.x - j.x, r.z - j.z) < 8))
      ) {
        o.want = 0;
        o.done = true;
        o.reset = null;
      }
      r.order = o;
      if (LOG && now >= (this.logAt.get(r.who) ?? 0)) {
        this.logAt.set(r.who, now + 2000);
        console.log(
          `[drivers] ${r.who} ${r.job.k} ${r.jolt ? "jolt" : "rails"} at ${r.x.toFixed(1)},${r.z.toFixed(1)} v ${r.v.toFixed(1)} want ${o.want.toFixed(1)} ${o.why} ${r.head.ladder} left ${r.head.left().toFixed(0)} done ${o.done}`,
        );
      }
      if (o.horn) {
        r.hornUntil = now + 450;
        this.ev.honked?.(r.who);
      }
      if (o.reset) {
        // (nobody looking: put past what it couldn't get round — F9a)
        r.x = o.reset.x;
        r.z = o.reset.z;
        r.a = o.reset.a;
        r.v = 0;
        if (r.jolt) {
          const y = heightAt(r.x, r.z) + r.spec.cog + 0.05;
          const q = headingQuat(r.a);
          r.jolt.car.place(r.x, y, r.z, [q.x, q.y, q.z, q.w]);
        }
        v.jump = (v.jump + 1) & 255;
        continue;
      }
      r.back = o.back;
      // ── on rails: its step here ──
      if (!r.jolt) {
        const was = r.v;
        const st = railStep(o, r.v, dt);
        const wy = wrap(st.a - r.a) / Math.max(dt, 1e-3);
        r.x = st.x;
        r.z = st.z;
        r.a = st.a;
        r.v = st.v;
        r.braking = st.v < was - 0.05 || (o.want < 0.2 && st.v < 0.3);
        this.rails(r, v, now, night, dt, wy);
      }
      // ── done: at its stop, in its spot, halted ──
      const stopped = r.v < 0.3;
      if ((o.done || (r.job.k === "halt" && stopped)) && stopped) this.arrive(r, v, now, seen);
    }
    // ── the Jolt cars stepped, their states out ──
    if (jw && [...this.riders.values()].some((r) => r.jolt)) {
      this.boxesNow(jw, now, cars);
      this.acc = Math.min(this.acc + dt, STEP * 6);
      while (this.acc >= STEP) {
        this.acc -= STEP;
        const idle: Controls = { up: 0, down: 0.5, steer: 0, hand: 1, digital: false };
        const by = new Map<Drive, Rider>();
        for (const r of this.riders.values()) if (r.jolt) by.set(r.jolt, r);
        const cs = jw.drives.map((dr) => {
          const r = by.get(dr as Drive);
          const o = r?.order;
          if (!r || !o || r.stop) return idle;
          r.js = projectExact(o.r, dr.s.p.x, dr.s.p.z, r.js || o.s, 6);
          if (o.back) return backControls(dr.s, o.r, r.js, o.want);
          return forwardAgain(dr.s) ?? aiControls(dr.s, o.r, r.js, o.want);
        });
        jw.step(cs, STEP);
      }
      for (const r of this.riders.values()) {
        if (!r.jolt) continue;
        const v = this.room.state.vehicles.get(r.vid);
        if (!v) continue;
        r.js = 0;
        r.braking = r.jolt.s.v.x * Math.cos(r.a) + r.jolt.s.v.z * Math.sin(r.a) > (r.order?.want ?? 0) + 0.5;
        r.st += Math.round(dt * 1000);
        hub.drive(r.vid, toWire(r.jolt.s, r.seq++, this.flags(r, now, night), r.st));
      }
      if (now >= this.trimAt) {
        this.trimAt = now + 5000;
        jw.trim();
      }
    }
  }

  /** The obstacles near it (the others' cars as three circles along their length). */
  private near(
    r: Rider,
    walkers: readonly Obstacle[],
    cars: readonly { id: string; x: number; z: number; a: number; vx: number; vz: number; kind: CarKind }[],
  ): Obstacle[] {
    const out: Obstacle[] = [];
    for (const o of walkers) if (Math.abs(o.x - r.x) < SENSE_R && Math.abs(o.z - r.z) < SENSE_R) out.push(o);
    const add = (x: number, z: number, a: number, kind: CarKind, vx = 0, vz = 0) => {
      if (Math.abs(x - r.x) > SENSE_R || Math.abs(z - r.z) > SENSE_R) return;
      const b = SPECS[kind].body;
      const half = b.width / 2;
      const mid = (b.ahead - b.behind) / 2;
      const len = (b.ahead + b.behind) / 2 - half;
      for (const k of [-1, 0, 1]) {
        const o = mid + k * len;
        out.push({ x: x + Math.cos(a) * o, z: z + Math.sin(a) * o, r: half + 0.15, vx, vz });
      }
    };
    for (const c of cars) if (c.id !== r.vid) add(c.x, c.z, c.a, c.kind, c.vx, c.vz);
    for (const c of this.parkedCars) add(c.x, c.z, c.a, c.kind);
    return out;
  }

  /** Its lamps and switches. */
  private flags(r: Rider, now: number, night: number): number {
    let fl = CAR_FLAGS.engine;
    if (night > 0.25) fl |= CAR_FLAGS.low;
    if (r.braking) fl |= CAR_FLAGS.brake;
    if (r.back) fl |= CAR_FLAGS.reverse;
    if (now < r.hornUntil) fl |= CAR_FLAGS.horn;
    if (this.sirenOn.has(r.who)) fl |= CAR_FLAGS.siren | CAR_FLAGS.sirenTone;
    if (r.job.k === "halt" || (this.pulled.get(r.who) ?? 0) > now) fl |= CAR_FLAGS.hazard;
    // (its indicator round a junction's turn)
    const sg = r.head.segs[0]?.k === "link" ? r.head.segs[0] : r.head.segs[1]?.k === "link" ? r.head.segs[1] : null;
    if (sg && sg.k === "link") {
      const t = this.g.links[sg.id]?.turn;
      if (t === "left") fl |= CAR_FLAGS.left;
      else if (t === "right") fl |= CAR_FLAGS.right;
    }
    return fl;
  }

  /** On rails: its state as a client would send it. */
  private rails(r: Rider, v: Vehicle, now: number, night: number, dt: number, wy: number): void {
    const hub = this.room.npcCars;
    if (!hub) return;
    const spec = r.spec;
    const sp = r.back ? -r.v : r.v;
    // (its nose up a hill, down one: the land ahead and behind)
    const b = spec.body;
    const c = Math.cos(r.a);
    const s = Math.sin(r.a);
    const hf = heightAt(r.x + c * b.ahead * 0.7, r.z + s * b.ahead * 0.7);
    const hb = heightAt(r.x - c * b.behind * 0.7, r.z - s * b.behind * 0.7);
    const pitch = Math.atan2(hf - hb, (b.ahead + b.behind) * 0.7);
    const q = turn(r.a, pitch);
    const y = (hf + hb) / 2 + spec.cog;
    const gear = r.back ? -1 : r.v < 0.2 ? 1 : Math.min(spec.gears.length - 2, 1 + Math.floor(r.v / 6));
    const rpm = Math.round(
      Math.min(spec.engine.limit * 0.8, spec.engine.idle + Math.abs(r.v) * 90 * (r.back ? 1.4 : 1)),
    );
    const steer =
      r.v > 0.5 ? Math.max(-spec.steer.max, Math.min(spec.steer.max, Math.atan((wy * spec.wheelbase) / r.v))) : 0;
    r.st += Math.round(dt * 1000);
    const w: CarWire = {
      seq: r.seq++,
      x: r.x,
      y,
      z: r.z,
      qx: q[0],
      qy: q[1],
      qz: q[2],
      qw: q[3],
      vx: c * sp,
      vy: 0,
      vz: s * sp,
      wy,
      steer,
      rpm,
      gear,
      fl: this.flags(r, now, night),
      slip: 0,
      grip: 0,
      thr: r.braking ? 0 : r.v > 0.2 ? 25 : 0,
      fuel: spec.fuel.litres * Math.max(0.2, v.fuel),
      st: r.st,
      wc: 0,
    };
    hub.drive(r.vid, w);
  }
  /** At its path's end: a bus at its stop; one into its spot (or halted) parked and out. */
  private arrive(r: Rider, v: Vehicle, now: number, seen: boolean): void {
    const hub = this.room.npcCars;
    if (!hub) return;
    const j = r.job;
    if (j.k === "line") {
      if (r.stop) return;
      r.stop = { n: j.next % j.stops.length, until: now + (FAST ? 2500 : STOP_MS) };
      v.stop = String(r.stop.n);
      this.ev.atStop?.(r.who, r.vid, r.stop.n);
      return;
    }
    if (j.k === "cruise") {
      // (the lanes ran out — a dead end its roads don't go on from): a new path from here
      this.plan(r);
      return;
    }
    const out = this.door(r, 0);
    const obj = r.obj;
    this.drop(r);
    hub.unseat(r.vid, r.who);
    // (out first — a bus's riders with them —, so it's empty to park)
    this.ev.out(r.who, out.x, out.z, "parked");
    // (someone looking: left live the two still seconds a player's is — they see them climb out by its door —, then
    // parked by features/cars.ts; nobody: parked at once, and home squared into its spot just so)
    if (!seen) {
      hub.park(r.vid);
      if (j.k === "to") hub.home(obj);
    }
  }

  // ── Jolt ──
  private toJolt(r: Rider, jw: JoltCarWorld): void {
    try {
      const d = jw.add(r.spec, r.x, r.z, r.a);
      setEngine(d.s, true);
      d.s.temp = 0.55;
      const sp = r.back ? -r.v : r.v;
      const q = headingQuat(r.a);
      d.car.place(
        d.s.p.x,
        d.s.p.y,
        d.s.p.z,
        [q.x, q.y, q.z, q.w],
        [Math.cos(r.a) * sp, 0, Math.sin(r.a) * sp],
        [0, 0, 0],
      );
      r.jolt = d;
      r.js = 0;
    } catch (e) {
      // (not tried again for a while: no warning twenty times a second)
      r.joltNo = Date.now() + 10_000;
      console.warn("[drivers] a car not on Jolt:", (e as Error).message);
    }
  }
  private toRails(r: Rider): void {
    const d = r.jolt;
    if (!d) return;
    r.x = d.s.p.x;
    r.z = d.s.p.z;
    r.a = headingOf(d.s.q);
    r.v = Math.abs(d.s.v.x * Math.cos(r.a) + d.s.v.z * Math.sin(r.a));
    this.jw?.remove(d);
    r.jolt = null;
  }
  /** The cars it doesn't drive near its own on Jolt: kinematic boxes (players' cars where their states say, parked ones). */
  private boxesNow(
    jw: JoltCarWorld,
    now: number,
    cars: readonly { id: string; x: number; z: number; a: number; kind: CarKind }[],
  ): void {
    if (now < this.boxesAt) return;
    this.boxesAt = now + BOX_EVERY;
    const mine = new Set([...this.riders.values()].filter((r) => r.jolt).map((r) => r.vid));
    const js = [...this.riders.values()].filter((r) => r.jolt);
    const keep = new Set<string>();
    const put = (id: string, x: number, z: number, a: number, kind: CarKind, y?: number) => {
      if (keep.size >= 80 || !js.some((r) => Math.abs(r.x - x) < 70 && Math.abs(r.z - z) < 70)) return;
      const b = SPECS[kind].body;
      const mid = (b.ahead - b.behind) / 2;
      const gy = y ?? heightAt(x, z);
      keep.add(id);
      jw.world.setVehicle(id, {
        t: "box",
        x: x + Math.cos(a) * mid,
        y: gy + b.height / 2 + 0.1,
        z: z + Math.sin(a) * mid,
        hx: (b.ahead + b.behind) / 2,
        hy: b.height / 2 - 0.1,
        hz: b.width / 2,
        a: -a,
      });
    };
    for (const c of cars) if (!mine.has(c.id)) put(`v:${c.id}`, c.x, c.z, c.a, c.kind);
    for (const c of this.parkedCars) put(`p:${c.id}`, c.x, c.z, c.a, c.kind);
    for (const id of this.boxes) if (!keep.has(id)) jw.world.removeVehicle(id);
    this.boxes = keep;
  }

  dispose(): void {
    this.dead = true;
    this.offLaid();
    for (const r of [...this.riders.values()]) this.leave(r.who);
    this.jw?.dispose();
    this.jw = null;
    const hub = this.room.npcCars;
    if (hub) {
      hub.onJack = null;
      hub.onOut = null;
      hub.onStruck = null;
    }
  }
}

/** Its top speed for its job: a bus slower, the roads' own limits its lanes'. */
function topOf(spec: CarSpec, job: DriveJob): number {
  // (plan 145: the box truck and the lorry slower too; the scooter its cruise)
  const base =
    spec.kind === "bus" || spec.kind === "boxtruck" || spec.kind === "scooter"
      ? 13
      : spec.kind === "ploughtruck" || spec.kind === "lorry"
        ? 11
        : 17;
  return job.k === "to" ? Math.min(base, 12) : base;
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Its turn: heading `a` (the ground's atan2(z, x)), its nose up by `pitch`. */
function turn(a: number, pitch: number): [number, number, number, number] {
  const h = headingQuat(a);
  // (then about its own z — its right —: the nose up)
  const pz = Math.sin(pitch / 2);
  const pw = Math.cos(pitch / 2);
  return [h.x * pw + h.y * pz, h.y * pw - h.x * pz, h.w * pz + h.z * pw, h.w * pw - h.z * pz];
}
