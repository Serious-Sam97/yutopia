// (plan 158, phase 8) The lorry's trailer struck: by a round, by what it hits. Its own damage (damage.ts's Damage,
// its zones the box's — its nose, its doors, each side, its roof —, its parts only its tail lamps and its four twin
// wheels' tyres, nothing comes off it) and its own holes, kept on the tractor's object and its Vehicle (`tdmg`,
// `tholes`) as a car's are (`dmg`, `holes`).
//
// Its frame for both: the ground under its kingpin, u forward (toward the kingpin and past it to its nose), w to its
// right, h up — the trailer model's own (trailers.ts: its root on the ground under the kingpin, its nose −x).

import { type Damage, knock, PART, type Zone } from "./damage.ts";
import type { CarClaim, CarShot, Struck } from "./shot.ts";
import type { CarSpec } from "./specs.ts";
import { headingOf } from "./state.ts";
import {
  fifthWheel,
  RIG,
  rigRotate,
  TRAILER,
  TRAILER_BACK,
  type TrailerDrop,
  type TrailerState,
  trailerQuat,
} from "./trailer.ts";

/** A round's claim, the shooter's, on a trailer: its tractor's object's id behind this. */
export const TRAILER_CLAIM = "tr:";
export const trailerClaimId = (obj: string): string => `${TRAILER_CLAIM}${obj}`;
/** The tractor's object id a trailer's claim is on, or null if it isn't a trailer's. */
export const trailerClaimOf = (id: unknown): string | null =>
  typeof id === "string" && id.startsWith(TRAILER_CLAIM) ? id.slice(TRAILER_CLAIM.length) || null : null;

/** A trailer where it is (the server's frame: x, y on the ground, z up): the ground under its kingpin, its axes. */
export interface TrailerFrame {
  x: number;
  y: number;
  z: number;
  fwd: [number, number, number];
  right: [number, number, number];
  up: [number, number, number];
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const cross = (a: [number, number, number], b: [number, number, number]): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** A trailer standing — let down on its legs, or a parked lorry's, its kingpin `d` — its nose up or down by the
 *  ground under its kingpin and under its axles (its wheels on the ground, its kingpin on its legs at its height). */
export function trailerAtDrop(d: TrailerDrop, heightAt: (x: number, y: number) => number): TrailerFrame {
  const c = Math.cos(d.a);
  const s = Math.sin(d.a);
  const gk = heightAt(d.x, d.z);
  const ga = heightAt(d.x - c * TRAILER.axle, d.z - s * TRAILER.axle);
  const p = Math.atan2(gk - ga, TRAILER.axle);
  const fwd: [number, number, number] = [c * Math.cos(p), s * Math.cos(p), Math.sin(p)];
  const right: [number, number, number] = [-s, c, 0];
  return { x: d.x, y: d.z, z: gk, fwd, right, up: cross(fwd, right) };
}

/** A trailer on its tractor's fifth wheel: the tractor's pose (the wire's frame: x, y up, z), the trailer's angle to
 *  it and its own pitch and roll (as trailerAngles gives them: the Vehicle's trailer, tp, tr). */
export function trailerAtRig(
  tractor: CarSpec,
  p: { x: number; y: number; z: number },
  q: TrailerState["q"],
  rel: number,
  pitch: number,
  roll: number,
): TrailerFrame {
  const k = fifthWheel(tractor, { p, q });
  const qt = trailerQuat(wrap(headingOf(q) + rel), pitch, roll);
  const X = rigRotate(qt, 1, 0, 0);
  const Y = rigRotate(qt, 0, 1, 0);
  const Z = rigRotate(qt, 0, 0, 1);
  // (the wire's frame to the server's: its y up → z)
  return {
    x: k[0] - Y[0] * TRAILER.pin,
    y: k[2] - Y[2] * TRAILER.pin,
    z: k[1] - Y[1] * TRAILER.pin,
    fwd: [X[0], X[2], X[1]],
    right: [Z[0], Z[2], Z[1]],
    up: [Y[0], Y[2], Y[1]],
  };
}

// ── its shapes, in its own frame (u, w, h) ──
const W2 = TRAILER.width / 2;
/** the box: its nose to its doors, its sides, its floor to its roof */
const BOX_LO: [number, number, number] = [-TRAILER_BACK, -W2, TRAILER.floor];
const BOX_HI: [number, number, number] = [TRAILER.front, W2, TRAILER.height];
/** its four twin wheels (FL FR RL RR: the front axle's left and right, then the back's) */
const WHEELS = [0, 1, 2, 3].map((i) => {
  const u = -TRAILER.axle + (i < 2 ? 1 : -1) * (TRAILER.axles / 2);
  const w = (i % 2 ? 1 : -1) * RIG.twinZ;
  const r = TRAILER.wheelR;
  const hw = RIG.twinW / 2 + 0.04;
  return { lo: [u - r, w - hw, 0] as [number, number, number], hi: [u + r, w + hw, 2 * r] as [number, number, number] };
});
/** its tail lamps: on its rear sill's corners, left and right */
const LAMPS = [-1, 1].map((sd) => ({
  lo: [-TRAILER_BACK - 0.12, sd < 0 ? -W2 : W2 - 0.5, 0.95] as [number, number, number],
  hi: [-TRAILER_BACK + 0.05, sd < 0 ? -W2 + 0.5 : W2, 1.3] as [number, number, number],
}));

/** A ray (its own frame: from `p` along `v`) into a box: where it comes in and goes out, the axis it came in by and
 *  from which side; null if it misses within `range` (or starts inside it). */
function slab(
  p: number[],
  v: number[],
  lo: [number, number, number],
  hi: [number, number, number],
  range: number,
): { t0: number; t1: number; axis: number; neg: boolean } | null {
  let t0 = 0;
  let t1 = range;
  let axis = -1;
  let neg = false;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(v[i]) < 1e-9) {
      if (p[i] < lo[i] || p[i] > hi[i]) return null;
      continue;
    }
    let ta = (lo[i] - p[i]) / v[i];
    let tb = (hi[i] - p[i]) / v[i];
    let n = true;
    if (ta > tb) {
      [ta, tb] = [tb, ta];
      n = false;
    }
    if (ta > t0) {
      t0 = ta;
      axis = i;
      neg = n;
    }
    t1 = Math.min(t1, tb);
    if (t0 > t1) return null;
  }
  return axis < 0 ? null : { t0, t1, axis, neg };
}

/** (a round in from under it — its floor — dents its roof's zone too: there's no floor zone; rare, low and close) */
const faceOfAxis = (axis: number, neg: boolean): Zone => (axis === 0 ? (neg ? 1 : 0) : axis === 1 ? (neg ? 2 : 3) : 4);
/** (a rifle's round through its box's thin skin, the revolver's through its side; the shotgun's stop in it) */
const throughBox = (gun: string, face: Zone) =>
  gun === "ak" || gun === "sniper" || (gun === "revolver" && (face === 2 || face === 3));

/** Where a ray (from `o`, along the unit `d`: the server's frame) first meets a trailer within `range`, and what:
 *  its box (a panel), a tyre, a tail lamp. Under its floor between its wheels a round goes on by: null. */
export function trailerAlong(
  o: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
  at: TrailerFrame,
  range: number,
  gun: string,
): CarShot | null {
  const rx = o.x - at.x;
  const ry = o.y - at.y;
  const rz = o.z - at.z;
  const dot = (a: [number, number, number], x: number, y: number, z: number) => a[0] * x + a[1] * y + a[2] * z;
  const p = [dot(at.fwd, rx, ry, rz), dot(at.right, rx, ry, rz), dot(at.up, rx, ry, rz)];
  const v = [dot(at.fwd, d.x, d.y, d.z), dot(at.right, d.x, d.y, d.z), dot(at.up, d.x, d.y, d.z)];
  let best: { t0: number; t1: number; axis: number; neg: boolean; struck: Struck; which: number } | null = null;
  const take = (lo: [number, number, number], hi: [number, number, number], struck: Struck, which: number) => {
    const h = slab(p, v, lo, hi, best ? best.t0 : range);
    if (h && (!best || h.t0 < best.t0)) best = { ...h, struck, which };
  };
  take(BOX_LO, BOX_HI, "panel", 0);
  WHEELS.forEach((x, i) => {
    take(x.lo, x.hi, "tyre", i);
  });
  LAMPS.forEach((x, i) => {
    take(x.lo, x.hi, "lamp", i);
  });
  if (!best) return null;
  const b = best as { t0: number; t1: number; axis: number; neg: boolean; struck: Struck; which: number };
  const face = faceOfAxis(b.axis, b.neg);
  // (on through its box: where it'd come out of the box, not just the wheel or lamp it met)
  const box = b.struck === "panel" ? b : null;
  return {
    t: b.t0,
    out: box ? box.t1 : b.t0,
    x: o.x + d.x * b.t0,
    y: o.y + d.y * b.t0,
    z: o.z + d.z * b.t0,
    u: p[0] + v[0] * b.t0,
    w: p[1] + v[1] * b.t0,
    h: p[2] + v[2] * b.t0,
    face,
    struck: b.struck,
    which: b.which,
    pane: -1,
    through: b.struck === "panel" && throughBox(gun, face),
  };
}

/** A shooter's claim on a trailer (the point on it in its own frame, what it met there) checked against the trailer
 *  where the server has it and the round's own ray: on it (a hand's width over), near the ray. Null: not taken. */
export function claimTrailer(
  o: { x: number; y: number; z: number },
  d: { x: number; y: number; z: number },
  at: TrailerFrame,
  c: CarClaim,
  range: number,
  gun: string,
): CarShot | null {
  if (![c.u, c.w, c.h, c.f].every((x) => typeof x === "number" && Number.isFinite(x))) return null;
  const m = 0.3;
  if (
    c.u < -TRAILER_BACK - m ||
    c.u > TRAILER.front + m ||
    Math.abs(c.w) > W2 + m ||
    c.h < -0.1 ||
    c.h > TRAILER.height + m
  )
    return null;
  const x = at.x + at.fwd[0] * c.u + at.right[0] * c.w + at.up[0] * c.h;
  const y = at.y + at.fwd[1] * c.u + at.right[1] * c.w + at.up[1] * c.h;
  const z = at.z + at.fwd[2] * c.u + at.right[2] * c.w + at.up[2] * c.h;
  const t = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z;
  if (t < 0 || t > range) return null;
  if (Math.hypot(o.x + d.x * t - x, o.y + d.y * t - y, o.z + d.z * t - z) > 0.45 + 0.03 * t) return null;
  // (only what a trailer has: its tyres, low by its axles; its tail lamps, on its rear sill's corners — a side marker
  // or a reflector elsewhere is its box's; else its box. Which one by where on it, not by the claim's say)
  const tyre = c.s === "tyre" && c.h < 2 * TRAILER.wheelR + 0.25 && Math.abs(c.u + TRAILER.axle) < TRAILER.axles + 0.6;
  const lamp = c.s === "lamp" && c.u < -TRAILER_BACK + 0.4 && c.h < 1.6;
  const struck: Struck = tyre ? "tyre" : lamp ? "lamp" : "panel";
  const face = Math.max(0, Math.min(4, Math.round(c.f))) as Zone;
  const which = tyre ? (c.u > -TRAILER.axle ? 0 : 2) + (c.w < 0 ? 0 : 1) : lamp ? (c.w < 0 ? 0 : 1) : 0;
  const n =
    [c.nu, c.nw, c.nh].every((q) => typeof q === "number" && Number.isFinite(q)) &&
    Math.hypot(c.nu as number, c.nw as number, c.nh as number) > 50
      ? ([(c.nu as number) / 100, (c.nw as number) / 100, (c.nh as number) / 100] as [number, number, number])
      : undefined;
  // (on through its box: out where the ray leaves the box)
  let out = t;
  if (struck === "panel") {
    const rx = o.x - at.x;
    const ry = o.y - at.y;
    const rz = o.z - at.z;
    const dt = (a: [number, number, number], px: number, py: number, pz: number) => a[0] * px + a[1] * py + a[2] * pz;
    const p = [dt(at.fwd, rx, ry, rz), dt(at.right, rx, ry, rz), dt(at.up, rx, ry, rz)];
    const v = [dt(at.fwd, d.x, d.y, d.z), dt(at.right, d.x, d.y, d.z), dt(at.up, d.x, d.y, d.z)];
    const s = slab(p, v, BOX_LO, BOX_HI, range);
    if (s) out = Math.max(t, s.t1);
  }
  return {
    t,
    out,
    x,
    y,
    z,
    u: c.u,
    w: c.w,
    h: c.h,
    face,
    struck,
    which,
    pane: -1,
    through: struck === "panel" && throughBox(gun, face),
    ...(n ? { n } : {}),
  };
}

/** The bits a trailer's damage may carry: its tail lamps, its tyres. */
export const TRAILER_PARTS = PART.tailL | PART.tailR | PART.flatFL | PART.flatFR | PART.flatRL | PART.flatRR;

/** What a round did to a trailer: a tyre flat (its pair's outer, the pair running on the inner), a tail lamp broken, a
 *  hole and a little dent in its box. The parts newly broken. */
export function trailerShotDamage(dm: Damage, hit: CarShot): number {
  const before = dm.parts;
  const z = hit.face;
  if (hit.struck === "tyre") dm.parts |= [PART.flatFL, PART.flatFR, PART.flatRL, PART.flatRR][hit.which] ?? 0;
  else if (hit.struck === "lamp") {
    dm.parts |= hit.which === 0 ? PART.tailL : PART.tailR;
    dm.zones[1] = Math.min(1, dm.zones[1] + 0.02);
  } else dm.zones[z] = Math.min(1, dm.zones[z] + 0.03);
  dm.wreck = 0;
  return dm.parts & ~before;
}

/** A knock on a trailer (damage.ts knock: its zone pressed in by `k`) — only its tail lamps broken by it, nothing
 *  hanging off or gone (it has no bumper, no lids, no glass). The parts newly broken. */
export function trailerKnock(dm: Damage, zone: Zone, k: number, across: number): number {
  const before = dm.parts;
  knock(dm, zone, k, across);
  dm.parts = before | (dm.parts & (PART.tailL | PART.tailR));
  dm.wreck = 0;
  return dm.parts & ~before;
}

/** Which face of a trailer a knock came in by, from how its velocity changed (`dv`, the world's x, z) and its heading
 *  `a`: pushed back, it was struck in front; pushed forward, behind; to one side, on the other. And across it (−1 its
 *  back or its left .. 1 its front or its right). */
export function trailerKnockFace(dvx: number, dvz: number, a: number): { zone: Zone; across: number } {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const du = dvx * c + dvz * s;
  const dw = -dvx * s + dvz * c;
  const n = Math.hypot(du, dw) || 1;
  if (Math.abs(du) >= Math.abs(dw)) return { zone: du < 0 ? 0 : 1, across: Math.max(-1, Math.min(1, -dw / n)) };
  return { zone: dw > 0 ? 2 : 3, across: 0 };
}
