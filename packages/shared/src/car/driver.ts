import type { P, Route } from "../grounds.ts";
import { type Lane, type LaneGraph, laneRoute, pointOn, type Seg, segRoute } from "./lanes.ts";
import type { CarState, Controls } from "./state.ts";
import { headingOf } from "./state.ts";

// A driver's head (docs/plan/143-npc-drivers.md, phases 3–4), after GTA San Andreas's ambient drivers: along the lanes
// (car/lanes.ts) piece by piece — a lane, a junction's curve, a free line into a spot or out of it —, as fast as the road
// and what's ahead allow; giving way at junctions (F8a: the lesser road waits, first there goes first); and stuck behind
// something, its ladder: stop, honk, go round it (into the other lane when it's clear, or onto the verge), back up and
// try the other side, and at last — nobody looking — put back on the road past it (F9a). Pure: what it senses is handed
// in, what it wants handed back; the server's npc-drive.ts gives it a body (Jolt near people, rails away).

/** Where along `r` the point (x, z) is, exactly (onto the nearest of its segments), near `s0` (within `win` m). */
export function projectExact(r: Route, x: number, z: number, s0: number, win = 10): number {
  let best = Math.max(0, Math.min(r.len, s0));
  let bd = Number.POSITIVE_INFINITY;
  const a = Math.max(0, s0 - win);
  const b = Math.min(r.len, s0 + win);
  // (the first segment reaching `a`: by halves)
  let lo = 0;
  let hi = r.s.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (r.s[m] <= a) lo = m;
    else hi = m;
  }
  for (let i = lo; i < r.pts.length - 1 && r.s[i] <= b; i++) {
    const [ax, az] = r.pts[i];
    const [bx, bz] = r.pts[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const L = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
    const px = ax + dx * t;
    const pz = az + dz * t;
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bd) {
      bd = d;
      best = r.s[i] + (r.s[i + 1] - r.s[i]) * t;
    }
  }
  return best;
}

/** Something it might drive into: a person, a car, an animal, a thing on the road (r: its size round its middle). */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
  vx?: number;
  vz?: number;
  /** a person or an animal (not a car): honked at, waited for */
  alive?: boolean;
}

/** Who holds which junction curve: each driver asks before it goes onto one (F8a). */
export class Junctions {
  private held = new Map<number, { who: string; at: number; yields: boolean }>();
  private asked = new Map<string, { link: number; at: number; yields: boolean }>();
  /** May `who` go onto link `id` now (`conflicts` its crossing curves)? Asking again holds its place in the queue. */
  ask(who: string, id: number, conflicts: readonly number[], yields: boolean, now: number): boolean {
    const mine = this.held.get(id);
    if (mine?.who === who) return true;
    const a = this.asked.get(who);
    const at = a && a.link === id ? a.at : now;
    this.asked.set(who, { link: id, at, yields });
    for (const c of conflicts) {
      const h = this.held.get(c);
      if (h && h.who !== who) return false;
    }
    // (someone else waiting at a crossing curve, who goes first: not giving way when I do, or there first)
    for (const [o, w] of this.asked) {
      if (o === who || !conflicts.includes(w.link) || now - w.at > 20_000) continue;
      if ((!w.yields && yields) || (w.yields === yields && w.at < at)) return false;
    }
    this.held.set(id, { who, at: now, yields });
    this.asked.delete(who);
    return true;
  }
  /** `who` is through (or gave up): their curves let go. */
  release(who: string, id?: number): void {
    for (const [k, h] of this.held) if (h.who === who && (id === undefined || id === k)) this.held.delete(k);
    if (id === undefined) this.asked.delete(who);
  }
  /** Holds kept past their time (a driver gone): let go. */
  sweep(now: number, alive: (who: string) => boolean): void {
    for (const [k, h] of this.held) if (!alive(h.who) || now - h.at > 60_000) this.held.delete(k);
    for (const [k, a] of this.asked) if (!alive(k) || now - a.at > 60_000) this.asked.delete(k);
  }
}

/** What it senses this moment. */
export interface Sense {
  now: number;
  obstacles: readonly Obstacle[];
  /** somebody can see it (no putting it back on the road under their eyes) */
  seen: boolean;
  /** the junctions everyone asks */
  junctions: Junctions;
  /** cars people drive near: a minor road waits for one coming to the junction */
  cars: readonly { x: number; z: number; vx: number; vz: number }[];
  /** how slippery (0 dry .. 1 black ice): it goes slower */
  slip?: number;
}

/** What it wants: along `r` from `s` at `want` m/s (backing when `back`), its horn, put somewhere (`reset`), done. */
export interface Order {
  r: Route;
  s: number;
  want: number;
  back: boolean;
  horn: boolean;
  reset: { x: number; z: number; a: number } | null;
  /** the path's end reached and stopped */
  done: boolean;
  /** why it's stopped (for its face and its lines): "", "way" (giving way), "block" (something in its way) */
  why: "" | "way" | "block";
}

export type Ladder = "go" | "honk" | "round" | "reverse";

const WINDOW = 120; // m of the path ahead it looks along
const REBUILD = 40; // m into its window: made again from where it is
const LINK_V = 8; // m/s round a junction's curve
const U_V = 3; // …round a turn back
const STOP_G = 2.2; // m/s²: a careful stop
const GAP = 3; // m: kept behind what's ahead, stopped
const HONK_AFTER = 1.5;
const HONK_EVERY = 6;
const ROUND_AFTER = 4;
const ROUND_V = 5;
const REVERSE_AFTER = 14;
const BACK_M = 6;
const RESET_AFTER = 40;
const END = 0.6; // m from its path's end: there
const RUSH = 1.45; // floored away: this much over the road's speed, and its turns'

interface Window {
  r: Route;
  /** its start, in the path's own distance (from where the path began) */
  at: number;
}

/** A driver. `who` its name at the junctions; `half` its body's half width; `len` how far its nose is ahead of its
 *  middle; `top` its own top speed (m/s). */
export class Driver {
  /** the path: pieces ahead, the first one under way */
  segs: Seg[] = [];
  /** where the first piece begins, in the path's own distance */
  base = 0;
  /** where it is along the path */
  abs = 0;
  ladder: Ladder = "go";
  blockedFor = 0;
  /** s held up with no headway past `best` (backing and trying again counted in): the reset's clock */
  stuckFor = 0;
  private best = 0;
  /** path driven going back and round again, not headway (m) */
  private detour = 0;
  private win: Window | null = null;
  private s = 0;
  private hornAt = 0;
  private round: { a: number; b: number; lat: number; tries: number; since: number } | null = null;
  private side = -1;
  private backFrom = 0;
  /** the junction curve it holds (let go once through) */
  private holding: { id: number; end: number } | null = null;
  /** s left floored away (F10a: shot at — fast, the junctions' turns not waited for; what's in its way still is) */
  rush = 0;
  /** more path when it runs short (cruising); none: the path ends where it ends */
  more: ((last: Seg) => Seg[] | null) | null = null;

  constructor(
    readonly g: LaneGraph,
    readonly who: string,
    readonly half: number,
    readonly len: number,
    readonly top: number,
  ) {}

  /** A new path from here (what it held let go). */
  setPath(segs: Seg[], sense?: Sense): void {
    this.segs = segs.slice();
    this.base = this.abs;
    this.win = null;
    this.round = null;
    this.ladder = "go";
    this.blockedFor = 0;
    this.stuckFor = 0;
    this.best = this.abs - this.detour;
    if (this.holding && sense) sense.junctions.release(this.who, this.holding.id);
    this.holding = null;
  }
  /** How much path is left (m). */
  left(): number {
    let t = this.base - this.abs;
    for (const sg of this.segs) {
      const r = segRoute(this.g, sg);
      t += r.s1 - r.s0;
    }
    return t;
  }
  /** The lane it's on (or going onto next), if any. */
  lane(): Lane | null {
    for (const sg of this.segs) if (sg.k === "lane") return this.g.lanes[sg.id];
    return null;
  }

  // ── the window: the path ahead as one line, gone round what's in the way ──
  private build(): Window {
    const pts: P[] = [];
    let at = this.base;
    let start = -1;
    let made = 0;
    for (const sg of this.segs) {
      const { r, s0, s1 } = segRoute(this.g, sg);
      const len = s1 - s0;
      // (from a little behind where it is: the pursuit's look starts at it)
      const from = Math.max(s0, s0 + (this.abs - 4 - at));
      if (at + len >= this.abs - 4) {
        if (start < 0) start = at + (from - s0);
        const n = Math.max(1, Math.ceil(s1 - from));
        for (let i = pts.length ? 1 : 0; i <= n; i++) {
          const p = pointOn(r, from + ((s1 - from) * i) / n);
          const d = start + made + ((s1 - from) * i) / n;
          pts.push(this.shift(p, d));
        }
        made += s1 - from;
        if (made > WINDOW) break;
      }
      at += len;
    }
    if (pts.length < 2) {
      const p = pts[0] ?? [0, 0];
      pts.push([p[0] + 0.01, p[1]]);
    }
    return { r: laneRoute(pts), at: Math.max(0, start) };
  }
  /** A point of the path moved aside where it goes round something. */
  private shift(p: { x: number; z: number; a: number }, d: number): P {
    const o = this.round;
    if (!o) return [p.x, p.z];
    const RAMP = 7;
    const k = d < o.a || d > o.b ? 0 : Math.min(1, (d - o.a) / RAMP, (o.b - d) / RAMP);
    const e = k * k * (3 - 2 * k);
    // (the right of a heading a is (−sin a, cos a); lat + to the right)
    return [p.x - Math.sin(p.a) * o.lat * e, p.z + Math.cos(p.a) * o.lat * e];
  }

  /** The piece it's on now (and its start in the path's distance). */
  private current(): { sg: Seg; at: number } | null {
    let at = this.base;
    for (const sg of this.segs) {
      const r = segRoute(this.g, sg);
      if (this.abs < at + (r.s1 - r.s0)) return { sg, at };
      at += r.s1 - r.s0;
    }
    return null;
  }

  /** A step of its head: where it is (x, z, heading a, speed v along its nose), what it senses — what it wants. */
  think(dt: number, x: number, z: number, a: number, v: number, sense: Sense): Order {
    // ── where it is along its path ──
    if (!this.win) {
      this.win = this.build();
      this.s = projectExact(this.win.r, x, z, Math.min(this.win.r.len, Math.max(0, this.abs - this.win.at)), 30);
    } else this.s = projectExact(this.win.r, x, z, this.s, 10);
    this.abs = Math.max(this.abs, this.win.at + this.s);
    // pieces passed: gone (and more path asked for, cruising)
    for (;;) {
      const sg = this.segs[0];
      if (!sg) break;
      const r = segRoute(this.g, sg);
      const len = r.s1 - r.s0;
      if (this.abs < this.base + len || this.segs.length < 2) break;
      this.base += len;
      this.segs.shift();
    }
    if (this.more && this.left() < 160) {
      const last = this.segs[this.segs.length - 1];
      const add = last ? this.more(last) : null;
      if (add?.length) {
        this.segs.push(...add);
        this.win = null;
      }
    }
    if (this.holding && this.abs > this.holding.end + this.len + 1) {
      sense.junctions.release(this.who, this.holding.id);
      this.holding = null;
    }
    if (this.round && this.abs > this.round.b) {
      this.round = null;
      this.win = null;
      this.ladder = "go";
    }
    if (!this.win || this.s > REBUILD) {
      this.win = this.build();
      this.s = projectExact(this.win.r, x, z, Math.max(0, this.abs - this.win.at), 12);
    }
    const win = this.win;
    const left = this.left();
    const cur = this.current();
    const backing = cur?.sg.k === "free" && !!cur.sg.back;
    const order: Order = {
      r: win.r,
      s: this.s,
      want: 0,
      back: backing,
      horn: false,
      reset: null,
      done: false,
      why: "",
    };

    // ── backing out (of a spot, or up from what it can't get round) ──
    if (backing && cur) {
      if (this.ladder === "reverse") this.stuckFor += dt;
      const r = segRoute(this.g, cur.sg);
      const togo = cur.at + (r.s1 - r.s0) - this.abs;
      order.want = togo > 0.3 ? Math.min(2, Math.sqrt(2 * STOP_G * togo)) : 0;
      if (togo <= 0.3 && Math.abs(v) < 0.3) {
        // (backed far enough: on along the rest)
        this.base += r.s1 - r.s0;
        this.abs = this.base;
        this.segs.shift();
        this.win = null;
        if (this.ladder === "reverse") this.ladder = "go";
      }
      return order;
    }

    // ── how fast the road lets it ──
    const rush = this.rush > 0;
    if (rush) this.rush = Math.max(0, this.rush - dt);
    const hurry = rush ? RUSH : 1;
    let want = this.top * hurry;
    if (cur) {
      const sg = cur.sg;
      if (sg.k === "lane") want = Math.min(want, this.g.lanes[sg.id].speed * hurry);
      else if (sg.k === "link") want = Math.min(want, (this.g.links[sg.id].turn === "u" ? U_V : LINK_V) * hurry);
      else want = Math.min(want, 4);
    }
    // (the next turn's curve, slowed for in time)
    let ahead = cur ? cur.at + (segRoute(this.g, cur.sg).s1 - segRoute(this.g, cur.sg).s0) : this.abs;
    for (const sg of this.segs.slice(this.segs.indexOf(cur?.sg as Seg) + 1, this.segs.indexOf(cur?.sg as Seg) + 3)) {
      const d = ahead - this.abs;
      const vl =
        (sg.k === "link" ? (this.g.links[sg.id].turn === "u" ? U_V : LINK_V) : sg.k === "free" ? 3 : this.top) * hurry;
      want = Math.min(want, Math.sqrt(vl * vl + 2 * STOP_G * Math.max(0, d)));
      const r = segRoute(this.g, sg);
      ahead += r.s1 - r.s0;
    }
    want *= 1 - 0.45 * Math.max(0, Math.min(1, sense.slip ?? 0));
    if (this.round) want = Math.min(want, ROUND_V);
    // (the path's end: eased to a stop on it)
    want = left < END ? 0 : Math.min(want, Math.sqrt(2 * STOP_G * Math.max(0, left - 0.4)));

    // ── a junction ahead: its curve asked for, waited at if it's someone else's ──
    let wait = false;
    {
      let at = this.base;
      for (const sg of this.segs) {
        const r = segRoute(this.g, sg);
        const len = r.s1 - r.s0;
        const d = at - this.abs;
        if (d > Math.max(8, (v * v) / (2 * STOP_G) + 6)) break;
        // (floored away: no waiting its turn)
        if (sg.k === "link" && !rush && (!this.holding || this.holding.id !== sg.id) && at + len > this.abs) {
          const L = this.g.links[sg.id];
          let ok = sense.junctions.ask(this.who, L.id, L.conflicts, L.yields, sense.now);
          // (from a lesser road: a person's car coming to it on the greater one waited for too)
          if (ok && L.yields) {
            const n = this.g.nodes[L.node];
            for (const c of sense.cars) {
              const dx = n.x - c.x;
              const dz = n.z - c.z;
              const dn = Math.hypot(dx, dz);
              const sp = Math.hypot(c.vx, c.vz);
              if (dn < 35 && sp > 2 && (dx * c.vx + dz * c.vz) / (dn * sp + 1e-6) > 0.5) ok = false;
            }
            if (!ok) sense.junctions.release(this.who, L.id);
          }
          if (ok) this.holding = { id: L.id, end: at + len };
          else {
            wait = true;
            want = Math.min(want, Math.sqrt(2 * STOP_G * Math.max(0, d - 1.5)));
            if (d < 1.5) want = 0;
          }
          break;
        }
        at += len;
      }
    }

    // ── what's in its way along the window ──
    const look = Math.max(14, (v * v) / (2 * STOP_G) + 12);
    let near = Number.POSITIVE_INFINITY;
    let nearV = 0;
    let nearStill = true;
    let nearAlive = false;
    let nearOb: Obstacle | null = null;
    let nearAt = 0;
    const r = win.r;
    for (const o of sense.obstacles) {
      if (Math.abs(o.x - x) > look + 12 || Math.abs(o.z - z) > look + 12) continue;
      const reach = this.half + o.r + 0.35;
      for (let d = 0; d <= look; d += 1) {
        const p = pointOn(r, this.s + d);
        if (Math.hypot(p.x - o.x, p.z - o.z) > reach) continue;
        const gap = d - this.len - o.r;
        if (gap < near) {
          near = gap;
          const sp = (o.vx ?? 0) * Math.cos(p.a) + (o.vz ?? 0) * Math.sin(p.a);
          nearV = sp;
          nearStill = Math.hypot(o.vx ?? 0, o.vz ?? 0) < 0.4;
          nearAlive = !!o.alive;
          nearOb = o;
          nearAt = this.abs + d;
        }
        break;
      }
    }
    let blocked = false;
    if (near < Number.POSITIVE_INFINITY) {
      const keep = GAP + Math.max(0, v) * 0.9;
      const follow = Math.max(0, nearV) + 0.6 * (near - keep);
      const stop = Math.sqrt(2 * STOP_G * 1.6 * Math.max(0, near - GAP));
      const w = Math.max(0, Math.min(follow, stop));
      if (w < want) want = w;
      blocked = near < keep + 1.5 && nearV < 0.8;
    }
    if (want < 0.25) want = 0;
    order.want = want;
    order.why = wait ? "way" : blocked ? "block" : "";

    // ── stuck: the ladder ──
    // (headway: past the furthest it got, the reset's clock back to nothing; held up, or backing to try again, it runs)
    if (this.abs - this.detour > this.best + 4) {
      this.best = this.abs - this.detour;
      this.stuckFor = 0;
    } else if (blocked || this.ladder === "reverse" || this.ladder === "round") this.stuckFor += dt;
    if (blocked && Math.abs(v) < 0.6) this.blockedFor += dt;
    else if (!blocked) {
      this.blockedFor = Math.max(0, this.blockedFor - dt * 2);
      if (this.blockedFor === 0 && this.ladder !== "round") this.ladder = "go";
    }
    if (blocked) {
      if (this.blockedFor > HONK_AFTER && sense.now - this.hornAt > HONK_EVERY * 1000 * (0.8 + Math.random() * 0.4)) {
        this.hornAt = sense.now;
        order.horn = true;
        if (this.ladder === "go") this.ladder = "honk";
      }
      // (round what stays put — a car left in the road, a thing —; a person or an animal waited for a while longer)
      const after = ROUND_AFTER * (nearAlive ? 2.5 : 1);
      if (nearOb && nearStill && this.blockedFor > after && !this.round && this.ladder !== "reverse")
        this.tryRound(nearOb, nearAt, sense, r);
      if (this.blockedFor > REVERSE_AFTER && this.ladder !== "reverse" && this.abs - this.backFrom > 3) {
        // back up a little and try the other side
        this.ladder = "reverse";
        this.backFrom = this.abs;
        this.side = -this.side;
        this.round = null;
        this.blockedFor = REVERSE_AFTER * 0.5;
        const back = (() => {
          const pts: P[] = [];
          for (let i = 0; i <= BACK_M; i++) pts.push([x - Math.cos(a) * i, z - Math.sin(a) * i]);
          return laneRoute(pts);
        })();
        // (backed along a line, then onto the path again from there)
        const p = pointOn(r, this.s);
        const onto = laneRoute([
          [x - Math.cos(a) * BACK_M, z - Math.sin(a) * BACK_M],
          [p.x + Math.cos(p.a) * 2, p.z + Math.sin(p.a) * 2],
        ]);
        const rest = this.restFrom(this.abs + 2);
        this.detour += back.len + onto.len - 2;
        this.segs = [{ k: "free", r: back, back: true }, { k: "free", r: onto }, ...rest];
        this.base = this.abs;
        this.win = null;
      }
      if (this.stuckFor > RESET_AFTER && !sense.seen) {
        // nobody looking: put back on the road past it (F9a)
        const past = this.abs + Math.max(12, near + (nearOb?.r ?? 2) * 2 + this.len * 2 + 6);
        order.reset = this.jump(past, sense);
        this.blockedFor = 0;
        this.stuckFor = 0;
        this.best = this.abs - this.detour;
        this.ladder = "go";
        this.round = null;
        order.want = 0;
      }
    }
    // (as near as it's let go: `want` is 0 inside END — a body brakes to rest anywhere in there)
    if (left < END + 0.05 && Math.abs(v) < 0.3) order.done = true;
    return order;
  }

  /** Round something left in the way: into the other lane when nothing's coming up it, else onto the verge. */
  private tryRound(o: Obstacle, at: number, sense: Sense, r: Route) {
    const p = pointOn(r, this.s + Math.max(0, at - this.abs));
    // (where it is across the path: + to the right)
    const across = -(o.x - p.x) * Math.sin(p.a) + (o.z - p.z) * Math.cos(p.a);
    const clear = o.r + this.half + 0.8;
    const lane = this.lane();
    const roadHalf = lane?.half ?? 4;
    // left: past its left side; right: past its right
    const latL = Math.min(-0.5, across - clear);
    const latR = Math.max(0.5, across + clear);
    const tries: number[] = this.side < 0 ? [latL, latR] : [latR, latL];
    for (const lat of tries) {
      // (no further out than the road and its verge)
      if (Math.abs(lat) > roadHalf + 3.5) continue;
      const a0 = at - 10 - this.len;
      const b0 = at + o.r * 2 + this.len + 9;
      // nothing coming the other way up where it'd go, nor anything else in that line
      let free = true;
      for (const q of sense.obstacles) {
        if (q === o) continue;
        const qa = Math.hypot(q.x - p.x, q.z - p.z);
        if (qa > b0 - a0 + 40) continue;
        const qAcross = -(q.x - p.x) * Math.sin(p.a) + (q.z - p.z) * Math.cos(p.a);
        const qAlong = (q.x - p.x) * Math.cos(p.a) + (q.z - p.z) * Math.sin(p.a);
        const coming = (q.vx ?? 0) * Math.cos(p.a) + (q.vz ?? 0) * Math.sin(p.a) < -0.5;
        const inLine = Math.abs(qAcross - lat) < q.r + this.half + 0.6;
        if (inLine && (Math.abs(qAlong) < (b0 - a0) / 2 + 6 || (coming && qAlong > -10 && qAlong < 60))) {
          free = false;
          break;
        }
      }
      if (!free) continue;
      this.round = { a: a0, b: b0, lat, tries: 1, since: sense.now };
      this.ladder = "round";
      this.side = lat < 0 ? -1 : 1;
      this.win = null;
      this.blockedFor = 0;
      return;
    }
  }

  /** The path from `d` along it on: its first piece cut to start there (a lane's from there; a curve's or a free line's
   *  the rest of its line). */
  private restFrom(d: number): Seg[] {
    let at = this.base;
    const out: Seg[] = [];
    for (const sg of this.segs) {
      const { r, s0, s1 } = segRoute(this.g, sg);
      const len = s1 - s0;
      if (!out.length) {
        if (at + len <= d && sg !== this.segs[this.segs.length - 1]) {
          at += len;
          continue;
        }
        const cut = Math.min(s1, s0 + Math.max(0, d - at));
        if (sg.k === "lane") out.push({ k: "lane", id: sg.id, s0: cut, s1 });
        else {
          const pts: P[] = [];
          const n = Math.max(1, Math.ceil(s1 - cut));
          for (let i = 0; i <= n; i++) {
            const q = pointOn(r, cut + ((s1 - cut) * i) / n);
            pts.push([q.x, q.z]);
          }
          if (pts.length < 2) pts.push([pts[0][0] + 0.01, pts[0][1]]);
          out.push({ k: "free", r: laneRoute(pts) });
        }
      } else out.push(sg);
      at += len;
    }
    return out;
  }

  /** Where `d` along its path is (put there), the path passed over to it. */
  private jump(d: number, sense: Sense): { x: number; z: number; a: number } {
    let at = this.base;
    while (this.segs.length > 1) {
      const r = segRoute(this.g, this.segs[0]);
      const len = r.s1 - r.s0;
      if (at + len > d) break;
      at += len;
      this.base = at;
      this.segs.shift();
    }
    const sg = this.segs[0];
    const { r, s0, s1 } = segRoute(this.g, sg);
    const s = Math.min(s1, s0 + (d - at));
    this.abs = Math.min(d, at + (s1 - s0));
    this.win = null;
    // (put past it: the junction's curve it held let go — the others waiting on it go)
    if (this.holding) {
      sense.junctions.release(this.who, this.holding.id);
      this.holding = null;
    }
    const p = pointOn(r, s);
    return { x: p.x, z: p.z, a: p.a };
  }
}

/** Backing along `r` from `s` (its tail first) at up to `want` m/s: the driver's hands and feet (the automatic box: S held
 *  at a stop puts it in reverse, and then S drives it back). */
export function backControls(st: CarState, r: Route, s: number, want: number): Controls {
  const h = headingOf(st.q);
  const fx = Math.cos(h);
  const fz = Math.sin(h);
  const v = st.v.x * fx + st.v.z * fz;
  // (aimed at a point behind along the line: steered the other way round)
  const L = 3;
  const t = pointOn(r, Math.min(r.len, s + L));
  const dx = t.x - st.p.x;
  const dz = t.z - st.p.z;
  const tail = h + Math.PI;
  const al = Math.atan2(Math.sin(Math.atan2(dz, dx) - tail), Math.cos(Math.atan2(dz, dx) - tail));
  const delta = Math.atan((2 * st.spec.wheelbase * Math.sin(al)) / Math.max(1, Math.hypot(dx, dz)));
  const steer = Math.max(-1, Math.min(1, -delta / st.spec.steer.max));
  if (st.gear >= 0) {
    // still going forward: stopped, then S held to change into reverse
    return v > 0.4
      ? { up: 0, down: 0.8, steer: 0, hand: 0, digital: false }
      : { up: 0, down: 1, steer, hand: 0, digital: false };
  }
  const back = -v;
  // (in reverse S drives it, W brakes)
  const go = Math.max(0, Math.min(0.6, (want - back) * 0.6 + (want > 0.2 ? 0.08 : 0)));
  const brake = want < 0.2 ? 0.6 : Math.max(0, Math.min(1, (back - want) * 0.5));
  return { up: brake, down: go, steer, hand: 0, digital: false };
}

/** Forward again after backing (in reverse still): W held at a stop to change back into first. */
export function forwardAgain(st: CarState): Controls | null {
  if (st.gear >= 0) return null;
  const h = headingOf(st.q);
  const v = st.v.x * Math.cos(h) + st.v.z * Math.sin(h);
  return v < -0.4
    ? { up: 0.8, down: 0, steer: 0, hand: 0, digital: false }
    : { up: 1, down: 0, steer: 0, hand: 0, digital: false };
}

/** A step on rails (no physics — away from everyone, as SA's dummy cars): its speed eased to what it wants, along its
 *  order's line; where it is then, and its heading (its tail first when backing). */
export function railStep(o: Order, v: number, dt: number): { x: number; z: number; a: number; v: number; s: number } {
  const want = o.want;
  const nv = want < v ? Math.max(want, v - 4 * dt) : Math.min(want, v + 1.8 * dt);
  const s = Math.min(o.r.len, o.s + nv * dt);
  const p = pointOn(o.r, s);
  // (its window's end: stopped there)
  return { x: p.x, z: p.z, a: o.back ? p.a + Math.PI : p.a, v: s >= o.r.len ? 0 : nv, s };
}
