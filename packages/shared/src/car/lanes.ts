import type { P, Route, WayKind } from "../grounds.ts";

// The roads' lanes (docs/plan/143-npc-drivers.md, phase 2) — what the cast's drivers keep to, after GTA San Andreas's
// car paths: every drivable way (a driveway, a road, a street) cut at its junctions into roads, each road a lane each way
// kept to the right of its middle, and at each junction a curve from every lane coming in to every lane going out (none
// back the way it came, but at a dead end: there, the turn round). Each curve knows the curves it crosses at its junction
// and whether it gives way (F8a: the lesser road to the greater, first there goes first, no lights). Positions the
// Grounds' (x east, z south); a heading atan2(dz, dx) — + a turn to the right.
//
// The ways are handed in (as route.ts has them): the Grounds are big, and the client's bundler copies a module into every
// chunk that imports it.

/** What a lane graph is made from: a way as the Grounds have it (shared grounds.ts Way). */
export interface LaneWay {
  key: string;
  kind: WayKind;
  w: number;
  /** its middle, a sample a metre along */
  line: P[];
  closed?: boolean;
}

export type Turn = "straight" | "left" | "right" | "u";

export interface Lane {
  id: number;
  /** the way it's a lane of, and which of its roads (cut at junctions) */
  way: string;
  road: number;
  /** along the way's points (1) or against them (−1) */
  dir: 1 | -1;
  r: Route;
  /** the junctions (or ends) it runs from and to */
  from: number;
  to: number;
  /** m/s: a careful driver's top on it (by the way's kind) */
  speed: number;
  /** the way's standing at a junction: a road over a street over a driveway */
  rank: number;
  /** its way's half width (m) */
  half: number;
  /** the lane the other way on the same road */
  twin: number;
}

export interface Link {
  id: number;
  /** from the end of lane `from` to the start of lane `to`, through junction `node` */
  from: number;
  to: number;
  node: number;
  r: Route;
  turn: Turn;
  /** it gives way to the others crossing it at its junction (from a lesser road) */
  yields: boolean;
  /** the links at its junction whose curves come near its own (a car on each would meet) */
  conflicts: number[];
}

export interface Node {
  id: number;
  x: number;
  z: number;
  /** a road's end with nowhere on from it */
  dead: boolean;
  ins: number[];
  outs: number[];
}

export interface LaneGraph {
  lanes: Lane[];
  links: Link[];
  nodes: Node[];
  /** the links on from the end of a lane */
  next: number[][];
}

/** A place on the lanes: a lane and how far along it. */
export interface LaneAt {
  lane: number;
  s: number;
  /** how far off the lane's line (m) */
  d: number;
}

/** A piece of a drive: a lane (from `s0` to `s1` along it), a junction's curve, or a free line (into a parking spot,
 *  out of it, across to a lane). */
export type Seg =
  | { k: "lane"; id: number; s0: number; s1: number }
  | { k: "link"; id: number }
  | { k: "free"; r: Route; back?: boolean };

const DRIVE: ReadonlySet<WayKind> = new Set(["driveway", "road", "street"]);
const RANK: Partial<Record<WayKind, number>> = { road: 3, street: 2, driveway: 1 };
/** m/s a way's kind is driven at (route.ts's car speeds) */
export const LANE_SPEED: Partial<Record<WayKind, number>> = { road: 17, street: 11, driveway: 8 };
/** a way's loose end joins another way within this of its edge (m) */
const JOIN = 10;
/** split points this near one another are one junction (m) */
const CLUSTER = 12;
/** two curves at a junction this near: they cross (m) */
const MEET = 2.4;

// ── routes ──
function routeOf(pts: P[]): Route {
  const s = [0];
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, s, len: s[s.length - 1] };
}
/** The point `s` along a route and its heading. */
export function pointOn(r: Route, s: number): { x: number; z: number; a: number } {
  const t = Math.max(0, Math.min(r.len, s));
  let lo = 0;
  let hi = r.s.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (r.s[m] <= t) lo = m;
    else hi = m;
  }
  const k = (t - r.s[lo]) / Math.max(1e-6, r.s[hi] - r.s[lo]);
  const [ax, az] = r.pts[lo];
  const [bx, bz] = r.pts[hi];
  return { x: ax + (bx - ax) * k, z: az + (bz - az) * k, a: Math.atan2(bz - az, bx - ax) };
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** A line through points, a sample about every `step` m (the ends kept). */
function resample(pts: P[], step = 1): P[] {
  if (pts.length < 2) return pts.slice();
  const r = routeOf(pts);
  const n = Math.max(1, Math.round(r.len / step));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const p = pointOn(r, (r.len * i) / n);
    out.push([p.x, p.z]);
  }
  return out;
}
/** A line kept `by` m to the right of itself (going the way its points run). */
function rightOf(pts: P[], by: number): P[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // (x east, z south: the right of a heading (dx, dz) is (−dz, dx))
    return [p[0] - ((b[1] - a[1]) / l) * by, p[1] + ((b[0] - a[0]) / l) * by] as P;
  });
}
/** A cubic from p0 heading a0 to p3 heading a3, a sample about a metre. */
function curve(p0: P, a0: number, p3: P, a3: number, k = 0.45): P[] {
  const d = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]);
  // (a turn back the way it came — a dead end's —: handles long enough to swing round)
  const u = Math.abs(wrap(a3 - a0)) > 2.6;
  const L = u ? Math.max(5, d * 1.1) : Math.max(0.5, d * k);
  const p1: P = [p0[0] + Math.cos(a0) * L, p0[1] + Math.sin(a0) * L];
  const p2: P = [p3[0] - Math.cos(a3) * L, p3[1] - Math.sin(a3) * L];
  const n = Math.max(4, Math.ceil(d * (u ? 2.5 : 1.2)));
  const out: P[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const m = 1 - t;
    out.push([
      m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
      m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return out;
}

/** The nearest sample of `line` to (x, z): its index and how far. */
function nearestIdx(line: P[], x: number, z: number): { i: number; d: number } {
  let i = 0;
  let d = Number.POSITIVE_INFINITY;
  for (let j = 0; j < line.length; j++) {
    const e = Math.hypot(line[j][0] - x, line[j][1] - z);
    if (e < d) {
      d = e;
      i = j;
    }
  }
  return { i, d };
}
/** Where two segments cross (t along the first), or null. */
function cross(a: P, b: P, c: P, d: P): number | null {
  const r0 = b[0] - a[0];
  const r1 = b[1] - a[1];
  const s0 = d[0] - c[0];
  const s1 = d[1] - c[1];
  const den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den;
  const u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null;
}

/** The lanes of `ways` (only the drivable ones are driven). */
export function buildLanes(ways: readonly LaneWay[]): LaneGraph {
  const W = ways.filter((w) => DRIVE.has(w.kind) && w.line.length >= 2);
  // ── where each way is cut: its ends, where another's end meets it, where another crosses it ──
  type Cut = { w: number; i: number; x: number; z: number; node: number };
  const cuts: Cut[] = [];
  const cutAt = (w: number, i: number, at?: P) => {
    const p = at ?? W[w].line[i];
    cuts.push({ w, i, x: p[0], z: p[1], node: -1 });
  };
  for (let a = 0; a < W.length; a++) {
    const A = W[a];
    const ends = A.closed ? [] : [0, A.line.length - 1];
    for (const e of ends) {
      const [x, z] = A.line[e];
      // (its end on another way: a junction there — its end counted at the other's line, so the two are one)
      let joined: P | undefined;
      for (let b = 0; b < W.length; b++) {
        if (b === a) continue;
        const B = W[b];
        const n = nearestIdx(B.line, x, z);
        if (n.d > B.w / 2 + JOIN) continue;
        cutAt(b, n.i);
        joined ??= B.line[n.i];
      }
      cutAt(a, e, joined);
    }
    // crossings (a way over another, not at its ends): both cut there
    for (let b = a + 1; b < W.length; b++) {
      const B = W[b];
      for (let i = 0; i < A.line.length - 1; i++) {
        const p = A.line[i];
        const q = A.line[i + 1];
        // (a quick reject: far from every point of B's — checked in steps)
        for (let j = 0; j < B.line.length - 1; j++) {
          const c = B.line[j];
          if (Math.abs(c[0] - p[0]) > 4 || Math.abs(c[1] - p[1]) > 4) continue;
          const t = cross(p, q, c, B.line[j + 1]);
          if (t === null) continue;
          cutAt(a, t < 0.5 ? i : i + 1);
          cutAt(b, j);
        }
      }
    }
    // (a loop no other way meets: cut once, so it has a junction to run round from)
    if (A.closed && !cuts.some((c) => c.w === a)) cutAt(a, 0);
  }
  // ── the cuts gathered into junctions ──
  const nodes: Node[] = [];
  for (const c of cuts) {
    let best = -1;
    let bd = CLUSTER;
    for (const n of nodes) {
      const d = Math.hypot(n.x - c.x, n.z - c.z);
      if (d < bd) {
        bd = d;
        best = n.id;
      }
    }
    if (best < 0) {
      best = nodes.length;
      nodes.push({ id: best, x: c.x, z: c.z, dead: false, ins: [], outs: [] });
    }
    c.node = best;
  }
  // (each junction at the middle of its cuts)
  for (const n of nodes) {
    const cs = cuts.filter((c) => c.node === n.id);
    n.x = cs.reduce((t, c) => t + c.x, 0) / cs.length;
    n.z = cs.reduce((t, c) => t + c.z, 0) / cs.length;
  }
  // ── each way's roads, junction to junction, and their lanes ──
  const lanes: Lane[] = [];
  let roadN = 0;
  // (a node's ways: how many roads meet there, how wide the widest)
  const meets = new Map<number, { roads: number; half: number }>();
  type Road = { w: number; pts: P[]; a: number; b: number };
  const roads: Road[] = [];
  for (let w = 0; w < W.length; w++) {
    const A = W[w];
    // its cuts, one per junction (the one nearest the junction's middle), in order along it
    const by = new Map<number, number>();
    for (const c of cuts) {
      if (c.w !== w) continue;
      const had = by.get(c.node);
      const n = nodes[c.node];
      if (
        had === undefined ||
        Math.hypot(A.line[c.i][0] - n.x, A.line[c.i][1] - n.z) < Math.hypot(A.line[had][0] - n.x, A.line[had][1] - n.z)
      )
        by.set(c.node, c.i);
    }
    const at = [...by.entries()].map(([node, i]) => ({ node, i })).sort((p, q) => p.i - q.i);
    if (A.closed) {
      // round the loop: from each cut to the next, the last back round to the first
      for (let k = 0; k < at.length; k++) {
        const p = at[k];
        const q = at[(k + 1) % at.length];
        const pts = q.i > p.i ? A.line.slice(p.i, q.i + 1) : [...A.line.slice(p.i), ...A.line.slice(0, q.i + 1)];
        if (pts.length >= 2) roads.push({ w, pts, a: p.node, b: q.node });
      }
      continue;
    }
    for (let k = 0; k < at.length - 1; k++) {
      const p = at[k];
      const q = at[k + 1];
      if (q.i - p.i < 1 || p.node === q.node) continue;
      roads.push({ w, pts: A.line.slice(p.i, q.i + 1), a: p.node, b: q.node });
    }
  }
  for (const r of roads) {
    for (const n of [r.a, r.b]) {
      const m = meets.get(n) ?? { roads: 0, half: 0 };
      m.roads++;
      m.half = Math.max(m.half, W[r.w].w / 2);
      meets.set(n, m);
    }
  }
  for (const n of nodes) n.dead = (meets.get(n.id)?.roads ?? 0) <= 1;
  for (const r of roads) {
    const A = W[r.w];
    const road = roadN++;
    // (its ends to the junction's middle, so every road's lanes meet there; trimmed back for the junction's curves)
    const na = nodes[r.a];
    const nb = nodes[r.b];
    const pts = resample([[na.x, na.z], ...r.pts.slice(1, -1), [nb.x, nb.z]] as P[]);
    const full = routeOf(pts);
    const trimOf = (n: number) => {
      const m = meets.get(n);
      if (!m || nodes[n].dead) return 0;
      // (a way going on into the next: a little; a junction of three or more: clear of the crossing ways)
      return m.roads <= 2 ? 3 : m.half + 3;
    };
    let t0 = trimOf(r.a);
    let t1 = trimOf(r.b);
    if (t0 + t1 > full.len - 2) {
      const k = Math.max(0, full.len - 2) / Math.max(1e-6, t0 + t1);
      t0 *= k;
      t1 *= k;
    }
    const mid: P[] = [];
    const n = Math.max(1, Math.round(full.len - t0 - t1));
    for (let i = 0; i <= n; i++) {
      const p = pointOn(full, t0 + ((full.len - t0 - t1) * i) / n);
      mid.push([p.x, p.z]);
    }
    if (mid.length < 2) continue;
    const off = Math.max(1.2, Math.min(2.2, A.w / 4));
    const speed = LANE_SPEED[A.kind] ?? 8;
    const rank = (RANK[A.kind] ?? 1) * 100 + A.w;
    const f = lanes.length;
    lanes.push({
      id: f,
      way: A.key,
      road,
      dir: 1,
      r: routeOf(rightOf(mid, off)),
      from: r.a,
      to: r.b,
      speed,
      rank,
      half: A.w / 2,
      twin: f + 1,
    });
    lanes.push({
      id: f + 1,
      way: A.key,
      road,
      dir: -1,
      r: routeOf(rightOf(mid.slice().reverse(), off)),
      from: r.b,
      to: r.a,
      speed,
      rank,
      half: A.w / 2,
      twin: f,
    });
  }
  for (const l of lanes) {
    nodes[l.to].ins.push(l.id);
    nodes[l.from].outs.push(l.id);
  }
  // ── the junctions' curves ──
  const links: Link[] = [];
  const next: number[][] = lanes.map(() => []);
  for (const n of nodes) {
    const top = Math.max(0, ...n.ins.map((i) => lanes[i].rank));
    const here: number[] = [];
    for (const i of n.ins) {
      const L = lanes[i];
      const e = pointOn(L.r, L.r.len);
      for (const o of n.outs) {
        const O = lanes[o];
        const back = O.road === L.road;
        // (never back the way it came — but at a dead end, or a loop's own end)
        if (back && !n.dead) continue;
        const s = pointOn(O.r, 0);
        const turn: Turn = back
          ? "u"
          : (() => {
              const a = wrap(s.a - e.a);
              return Math.abs(a) < 0.55 ? "straight" : a > 0 ? "right" : "left";
            })();
        const pts = curve([e.x, e.z], e.a, [s.x, s.z], s.a);
        const id = links.length;
        // (gives way: from a lesser road than the junction's greatest; turning left off its own road across the
        // oncoming, too)
        const yields = L.rank < top || (turn === "left" && O.way !== L.way && n.ins.length > 2);
        links.push({ id, from: i, to: o, node: n.id, r: routeOf(pts), turn, yields, conflicts: [] });
        next[i].push(id);
        here.push(id);
      }
    }
    // (curves that come near each other cross: not two from the same lane — one car after the other)
    for (let a = 0; a < here.length; a++)
      for (let b = a + 1; b < here.length; b++) {
        const A = links[here[a]];
        const B = links[here[b]];
        if (A.from === B.from) continue;
        let near = A.to === B.to;
        for (let i = 0; !near && i < A.r.pts.length; i += 1)
          for (let j = 0; j < B.r.pts.length; j += 1)
            if (Math.hypot(A.r.pts[i][0] - B.r.pts[j][0], A.r.pts[i][1] - B.r.pts[j][1]) < MEET) {
              near = true;
              break;
            }
        if (!near) continue;
        A.conflicts.push(B.id);
        B.conflicts.push(A.id);
      }
  }
  return { lanes, links, nodes, next };
}

// ── finding a place and a way ──
const CELL = 16;
const grids = new WeakMap<LaneGraph, Map<string, [number, number][]>>();
function gridOf(g: LaneGraph) {
  let m = grids.get(g);
  if (m) return m;
  m = new Map();
  for (const l of g.lanes)
    for (let i = 0; i < l.r.pts.length; i++) {
      const [x, z] = l.r.pts[i];
      const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
      let c = m.get(k);
      if (!c) {
        c = [];
        m.set(k, c);
      }
      c.push([l.id, i]);
    }
  grids.set(g, m);
  return m;
}
/** The lane nearest (x, z) within `reach` m (`ok`: only lanes it allows; `a`: the way a car there faces — a lane going
 *  against it, more than a right angle off, passed over unless nothing else is near). */
export function nearestLane(
  g: LaneGraph,
  x: number,
  z: number,
  reach = 60,
  ok?: (l: Lane) => boolean,
  a?: number,
): LaneAt | null {
  const m = gridOf(g);
  const R = Math.ceil(reach / CELL);
  const cx = Math.floor(x / CELL);
  const cz = Math.floor(z / CELL);
  let best: LaneAt | null = null;
  let bd = Number.POSITIVE_INFINITY;
  for (let dz = -R; dz <= R; dz++)
    for (let dx = -R; dx <= R; dx++) {
      const c = m.get(`${cx + dx},${cz + dz}`);
      if (!c) continue;
      for (const [id, i] of c) {
        const l = g.lanes[id];
        if (ok && !ok(l)) continue;
        const [px, pz] = l.r.pts[i];
        let d = Math.hypot(px - x, pz - z);
        if (d > reach) continue;
        if (a !== undefined) {
          const p = pointOn(l.r, l.r.s[i]);
          if (Math.abs(wrap(p.a - a)) > Math.PI / 2) d += 25;
        }
        if (d < bd) {
          bd = d;
          best = { lane: id, s: l.r.s[i], d: Math.hypot(px - x, pz - z) };
        }
      }
    }
  return best;
}

/** The way from a place on the lanes to another, as lanes and junction curves (Dijkstra, by time), only on lanes `ok`
 *  allows; null if there's none. */
export function lanePath(g: LaneGraph, from: LaneAt, to: LaneAt, ok?: (l: Lane) => boolean): Seg[] | null {
  if (from.lane === to.lane && to.s >= from.s) return [{ k: "lane", id: from.lane, s0: from.s, s1: to.s }];
  const N = g.lanes.length;
  const dist = new Float64Array(N).fill(Number.POSITIVE_INFINITY);
  const via = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const L0 = g.lanes[from.lane];
  // (the first lane's rest, to its end)
  const startT = (L0.r.len - from.s) / L0.speed;
  for (const k of g.next[from.lane]) {
    const lk = g.links[k];
    if (ok && !ok(g.lanes[lk.to])) continue;
    const t = startT + lk.r.len / Math.min(8, g.lanes[lk.to].speed);
    if (t < dist[lk.to]) {
      dist[lk.to] = t;
      via[lk.to] = k;
    }
  }
  for (;;) {
    let u = -1;
    let ud = Number.POSITIVE_INFINITY;
    for (let i = 0; i < N; i++)
      if (!done[i] && dist[i] < ud) {
        ud = dist[i];
        u = i;
      }
    if (u < 0) return null;
    if (u === to.lane) break;
    done[u] = 1;
    const U = g.lanes[u];
    for (const k of g.next[u]) {
      const lk = g.links[k];
      if (ok && !ok(g.lanes[lk.to])) continue;
      // (a turn round counted dear: taken only when there's no other way)
      const t = ud + U.r.len / U.speed + lk.r.len / Math.min(8, g.lanes[lk.to].speed) + (lk.turn === "u" ? 60 : 0);
      if (t < dist[lk.to]) {
        dist[lk.to] = t;
        via[lk.to] = k;
      }
    }
  }
  // back from the last lane: its links, the lanes between
  const out: Seg[] = [{ k: "lane", id: to.lane, s0: 0, s1: to.s }];
  let cur = to.lane;
  for (let guard = 0; guard < N + 2; guard++) {
    const k = via[cur];
    if (k < 0) return null;
    out.unshift({ k: "link", id: k });
    const prev = g.links[k].from;
    if (prev === from.lane) {
      out.unshift({ k: "lane", id: from.lane, s0: from.s, s1: g.lanes[from.lane].r.len });
      return out;
    }
    out.unshift({ k: "lane", id: prev, s0: 0, s1: g.lanes[prev].r.len });
    cur = prev;
    // (a lane passed twice — round a loop back to where it began —: its first time is the start)
    if (cur === from.lane && via[cur] < 0) return null;
  }
  return null;
}

/** The route a piece of a drive runs along (a lane's part of it from s0 to s1). */
export function segRoute(g: LaneGraph, s: Seg): { r: Route; s0: number; s1: number } {
  if (s.k === "lane") return { r: g.lanes[s.id].r, s0: s.s0, s1: s.s1 };
  if (s.k === "link") return { r: g.links[s.id].r, s0: 0, s1: g.links[s.id].r.len };
  return { r: s.r, s0: 0, s1: s.r.len };
}

/** A free line from a pose (x, z heading a) onto a place on the lanes (its heading there), a sample a metre. */
export function freeOnto(x: number, z: number, a: number, to: { x: number; z: number; a: number }): Route {
  return routeOf(curve([x, z], a, [to.x, to.z], to.a, 0.4));
}
/** A free line from a place on the lanes into a pose (a parking spot), nosed in. */
export function freeInto(from: { x: number; z: number; a: number }, x: number, z: number, a: number): Route {
  return routeOf(curve([from.x, from.z], from.a, [x, z], a, 0.4));
}
/** A straight line back from a pose `m` metres (backing out of a spot). */
export function freeBack(x: number, z: number, a: number, m: number): Route {
  const pts: P[] = [];
  const n = Math.max(2, Math.round(m));
  for (let i = 0; i <= n; i++) pts.push([x - (Math.cos(a) * m * i) / n, z - (Math.sin(a) * m * i) / n]);
  return routeOf(pts);
}
/** A route through points (exported for the drivers' windows). */
export const laneRoute = routeOf;
