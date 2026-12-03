import type { Ground } from "./grip.ts";
import type { CarSpec } from "./specs.ts";
import { headingOf } from "./state.ts";

// The lorry's trailer (docs/plan/145-transport.md, F6a): an 11 m box on its own two axles at the back, its kingpin on
// the tractor's fifth wheel — kinematic, not on Jolt. The driver's client pulls it along (`followTrailer`: its axles
// roll only along its own length — the standard trailer's dθ/dt = v / L · sin(ψ − θ), done as a pull so it's the same
// forward and backing) and says its angle (`car:trailer`); everyone else draws it from the Vehicle's `trailer`, a parked
// lorry from its props' `trailer`.
//
// Poses as Vehicle x/z/a and parkedPose: the tractor's centre of gravity on the floor (x, z), its heading `a` (its nose
// along (cos a, sin a)). `rel`: the trailer's yaw less the tractor's (rad, the same sense as `a`); 0 straight behind.

export const TRAILER = {
  /** the fifth wheel (the kingpin's centre): this far behind the tractor's centre of gravity (m) — 0.3 m ahead of its
   *  back axle (shared specs LORRY: the back axle 2.0 m behind) */
  hitch: 1.7,
  /** (plan 158) the kingpin's height off the ground, the fifth wheel's plate under it (m) */
  pin: 1.22,
  /** the trailer's length (m), its front this far ahead of the kingpin */
  length: 11,
  front: 1.2,
  /** its two axles' middle, this far behind the kingpin (m): the length it swings on (L) */
  axle: 7.6,
  /** its axles' own spacing (m), its wheels' radius and track */
  axles: 1.31,
  wheelR: 0.45,
  track: 2.04,
  /** its box: the width, the floor's height and the roof's (m) */
  width: 2.5,
  floor: 1.25,
  height: 3.95,
  /** the most it swings round off straight (rad): a jack-knife held at ~80° */
  most: (80 * Math.PI) / 180,
} as const;

/** The rear doors' middle behind the kingpin (m). */
export const TRAILER_BACK = TRAILER.length - TRAILER.front;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The fifth wheel (the kingpin) in the world from the tractor's pose. */
export function trailerHitch(x: number, z: number, a: number): { x: number; z: number } {
  return { x: x - Math.cos(a) * TRAILER.hitch, z: z - Math.sin(a) * TRAILER.hitch };
}

/** The trailer's own heading (world) from the tractor's and its angle to it. */
export const trailerYaw = (a: number, rel: number): number => wrap(a + rel);

/** The middle of the trailer's rear doors (on the floor, world x/z) from the tractor's pose (x, z, heading a) and the
 *  trailer's angle to it: where a dock's back-in is judged. */
export function trailerBack(x: number, z: number, a: number, rel: number): { x: number; z: number } {
  const h = trailerHitch(x, z, a);
  const t = a + rel;
  return { x: h.x - Math.cos(t) * TRAILER_BACK, z: h.z - Math.sin(t) * TRAILER_BACK };
}

/** The middle of its axles (world x/z). */
export function trailerAxle(x: number, z: number, a: number, rel: number): { x: number; z: number } {
  const h = trailerHitch(x, z, a);
  const t = a + rel;
  return { x: h.x - Math.cos(t) * TRAILER.axle, z: h.z - Math.sin(t) * TRAILER.axle };
}

/** The trailer pulled from one tractor pose to the next: its axles kept where they were but drawn along its length
 *  toward the hitch's new place (forward and backing alike: they never slide sideways); its angle held within
 *  `TRAILER.most`. The angle to the tractor after. */
export function followTrailer(
  rel: number,
  from: { x: number; z: number; a: number },
  to: { x: number; z: number; a: number },
): number {
  const ax = trailerAxle(from.x, from.z, from.a, rel);
  const h = trailerHitch(to.x, to.z, to.a);
  const dx = h.x - ax.x;
  const dz = h.z - ax.z;
  // (a jump — teleported, a new driver — or nothing moved: it keeps its angle)
  const d = Math.hypot(dx, dz);
  if (!(d > 1e-6) || Math.abs(d - TRAILER.axle) > 3) return clampTrailer(rel);
  return clampTrailer(wrap(Math.atan2(dz, dx) - to.a));
}

/** An angle held within the jack-knife's stop. */
export const clampTrailer = (rel: number): number => {
  const r = wrap(Number.isFinite(rel) ? rel : 0);
  return r > TRAILER.most ? TRAILER.most : r < -TRAILER.most ? -TRAILER.most : r;
};

// ── (plan 158) the rig on Jolt: its numbers and its shapes (the Jolt side: rig.ts) ──
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** The rig's numbers (the trailer's own; its sizes are TRAILER's). */
export const RIG = {
  /** the trailer empty (kg), and the most it carries (a full load: CLASS_PLACES.lorry's worth) */
  empty: 7000,
  most: 18000,
  /** its centre of mass empty: this far behind the kingpin and this high off the ground (m) — its chassis and axles
   *  low and to the back; a load's own centre: the box's middle, and how high */
  cogBack: 4.7,
  cogUp: 1.45,
  loadBack: 4.3,
  loadUp: 2.25,
  /** its springs: travel from the bump stop to rest and on to full droop (m), Hz at the wheel, damping */
  travel: 0.1,
  droop: 0.06,
  hz: 1.55,
  damp: 0.5,
  /** each side's twin tyres as one wheel: its width (m), how far out its middle is (m) */
  twinW: 0.56,
  twinZ: 0.9,
  /** each wheel's brake (N·m: a full trailer stopped at ~5 m/s² by its own), its spin's inertia */
  brake: 18000,
  inertia: 14,
  /** the anti-roll each axle (Jolt's, as FEEL.arb scales the cars') */
  arb: 3200,
  /** the joint: its turn's stop (the cab's), its rock fore and aft, its roll; the plate's friction (N·m) */
  yaw: TRAILER.most,
  pitch: (12 * Math.PI) / 180,
  roll: (3 * Math.PI) / 180,
  friction: 600,
  /** the air's drag (Cd·A, m²: the box's face behind the cab, its sides in the wind) */
  cda: 2.2,
  /** rolling (the tyres' own share of each wheel's load, on top of the ground's) */
  crr: 0.006,
} as const;

/** The load's mass in kg, clamped to what it may carry. */
export const rigLoad = (kg: number): number => clamp(Number.isFinite(kg) ? kg : 0, 0, RIG.most);

/** The trailer with `load` kg aboard: its mass, its centre of mass (behind the kingpin, off the ground). */
export function trailerMass(load: number): { mass: number; back: number; up: number } {
  const l = rigLoad(load);
  const mass = RIG.empty + l;
  return {
    mass,
    back: (RIG.empty * RIG.cogBack + l * RIG.loadBack) / mass,
    up: (RIG.empty * RIG.cogUp + l * RIG.loadUp) / mass,
  };
}

/** The kingpin in the trailer's own frame (from its centre of mass), with `load` aboard. */
export function kingpinLocal(load: number): [number, number, number] {
  const m = trailerMass(load);
  return [m.back, TRAILER.pin - m.up, 0];
}

/** The fifth wheel in the tractor's own frame (from its centre of mass): its spec's `cog` the height that is. */
export function fifthWheelLocal(tractor: CarSpec): [number, number, number] {
  return [-TRAILER.hitch, TRAILER.pin - tractor.cog, 0];
}

/** What the trailer's like after a step: for the view (its body and wheels), the wire (its angle, pitch and roll) and
 *  the sound (a knock). */
export interface TrailerState {
  p: { x: number; y: number; z: number };
  q: { x: number; y: number; z: number; w: number };
  v: { x: number; y: number; z: number };
  w: { x: number; y: number; z: number };
  /** FL FR RL RR: spin (rad/s), turn (rad), the spring's travel from rest (m, + up), on the ground, slip (m/s) */
  wheels: { spin: number; turn: number; c: number; contact: boolean; slip: number; ground: Ground }[];
  /** a knock this step: how hard (N·s), where */
  hit: { j: number; x: number; z: number; dvx?: number; dvz?: number } | null;
  /** its load (kg) */
  load: number;
}

const rotate = (q: TrailerState["q"], x: number, y: number, z: number): [number, number, number] => {
  const ix = q.w * x + q.y * z - q.z * y;
  const iy = q.w * y + q.z * x - q.x * z;
  const iz = q.w * z + q.x * y - q.y * x;
  const iw = -q.x * x - q.y * y - q.z * z;
  return [
    ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  ];
};
export { rotate as rigRotate };

/** Its turn to the tractor (the same sense as a heading: + its nose round to the tractor's left of straight behind…
 *  as trailer.ts `rel`), and its own pitch (+ nose up) and roll (+ right side down), both the world's. */
export function trailerAngles(
  tractorQ: TrailerState["q"],
  q: TrailerState["q"],
): { rel: number; pitch: number; roll: number } {
  const a = headingOf(tractorQ);
  const b = headingOf(q);
  const rel = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  const X = rotate(q, 1, 0, 0);
  const Z = rotate(q, 0, 0, 1);
  return { rel, pitch: Math.asin(clamp(X[1], -1, 1)), roll: Math.asin(clamp(-Z[1], -1, 1)) };
}

/** The trailer's orientation from its heading, pitch and roll (the world's: as trailerAngles gives them). */
export function trailerQuat(yaw: number, pitch: number, roll: number): TrailerState["q"] {
  // (yaw about y by −yaw, then pitch about its own z by pitch, then roll about its own x by roll)
  const cy = Math.cos(-yaw / 2);
  const sy = Math.sin(-yaw / 2);
  const cp = Math.cos(pitch / 2);
  const sp = Math.sin(pitch / 2);
  const cr = Math.cos(roll / 2);
  const sr = Math.sin(roll / 2);
  // q = qy · qz · qx (qy·qz first: y's (0, sy, 0, cy) times z's (0, 0, sp, cp))
  const yz = { x: sy * sp, y: sy * cp, z: cy * sp, w: cy * cp };
  return {
    x: yz.w * sr + yz.x * cr,
    y: yz.y * cr + yz.z * sr,
    z: yz.z * cr - yz.y * sr,
    w: yz.w * cr - yz.x * sr,
  };
}

/** The tractor's pose a trailer's hitched to: its centre of mass, orientation, velocities. */
export interface RigPose {
  p: { x: number; y: number; z: number };
  q: { x: number; y: number; z: number; w: number };
  v: { x: number; y: number; z: number };
  w: { x: number; y: number; z: number };
}

/** The fifth wheel's place in the world from the tractor's pose. */
export function fifthWheel(tractor: CarSpec, pose: Pick<RigPose, "p" | "q">): [number, number, number] {
  const f = fifthWheelLocal(tractor);
  const d = rotate(pose.q, f[0], f[1], f[2]);
  return [pose.p.x + d[0], pose.p.y + d[1], pose.p.z + d[2]];
}

/** Where the trailer's centre of mass goes for its kingpin at the fifth wheel, turned `rel` off the tractor about the
 *  tractor's up (its pitch and roll the tractor's), and its orientation. */
export function trailerPlace(
  tractor: CarSpec,
  pose: Pick<RigPose, "p" | "q">,
  rel: number,
  load: number,
): { p: [number, number, number]; q: [number, number, number, number] } {
  // (the tractor's turn, then about its up by −rel: a heading's sense)
  const h = -rel / 2;
  const r = { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) };
  const a = pose.q;
  const q = {
    x: a.w * r.x + a.x * r.w + a.y * r.z - a.z * r.y,
    y: a.w * r.y - a.x * r.z + a.y * r.w + a.z * r.x,
    z: a.w * r.z + a.x * r.y - a.y * r.x + a.z * r.w,
    w: a.w * r.w - a.x * r.x - a.y * r.y - a.z * r.z,
  };
  const f = fifthWheel(tractor, pose);
  const k = kingpinLocal(load);
  const d = rotate(q, k[0], k[1], k[2]);
  return { p: [f[0] - d[0], f[1] - d[1], f[2] - d[2]], q: [q.x, q.y, q.z, q.w] };
}

/** The trailer's turn off straight behind kept within the cab's stop (the joint's own, as a number). */
export const rigRel = (rel: number): number => clamp(Number.isFinite(rel) ? rel : 0, -RIG.yaw, RIG.yaw);

// ── (plan 158 F6a) coupling: a trailer let down on its legs and left (its kingpin's place and its heading), backed
// under again ──
export const HITCH = {
  /** the fifth wheel this near a dropped trailer's kingpin (m, on the floor) to take it */
  reach: 1.4,
  /** its heading this near the tractor's (rad) */
  turn: (50 * Math.PI) / 180,
  /** slower than this (m/s) */
  slow: 1.5,
  /** on foot, this near the fifth wheel to let it down (m) */
  hand: 3.2,
  /** the act: the legs wound up or down, the lines on or off (s) */
  act: 2.2,
} as const;

/** A dropped trailer: its kingpin (world x/z) and its heading. */
export interface TrailerDrop {
  x: number;
  z: number;
  a: number;
}
/** The Vehicle's / props' `drop` ("x,z,a") read; null if none. */
export function parseDrop(s: unknown): TrailerDrop | null {
  if (typeof s !== "string" || !s) return null;
  const [x, z, a] = s.split(",").map(Number);
  return Number.isFinite(x) && Number.isFinite(z) && Number.isFinite(a) ? { x, z, a } : null;
}
export const dropString = (d: TrailerDrop): string =>
  `${Math.round(d.x * 1000) / 1000},${Math.round(d.z * 1000) / 1000},${Math.round(d.a * 10000) / 10000}`;
/** Where a lorry's trailer is let down: its kingpin at the fifth wheel, its heading the tractor's and its angle. */
export function dropOfRig(x: number, z: number, a: number, rel: number): TrailerDrop {
  const h = trailerHitch(x, z, a);
  return { x: h.x, z: h.z, a: Math.atan2(Math.sin(a + rel), Math.cos(a + rel)) };
}
/** Can the lorry at (x, z, heading a) back under the dropped trailer `d`? Its angle to it after, or null. */
export function hitchable(x: number, z: number, a: number, d: TrailerDrop): number | null {
  const h = trailerHitch(x, z, a);
  if (Math.hypot(h.x - d.x, h.z - d.z) > HITCH.reach) return null;
  const rel = Math.atan2(Math.sin(d.a - a), Math.cos(d.a - a));
  return Math.abs(rel) <= HITCH.turn ? rel : null;
}
/** The middle of a dropped trailer's rear doors (on the floor). */
export function dropBack(d: TrailerDrop): { x: number; z: number } {
  return { x: d.x - Math.cos(d.a) * TRAILER_BACK, z: d.z - Math.sin(d.a) * TRAILER_BACK };
}
