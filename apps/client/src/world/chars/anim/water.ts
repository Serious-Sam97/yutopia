// Plan 137 phase 7 — swimming on the new runtime. CMU 126's swimmer swam bent over a bench: its hips upright, its
// spine folded ~110° onto the bench, its legs on the floor. So of its breaststroke (`swimbreast`, four cycles looped
// where they match) the arms, head and trunk are used — the trunk laid flat at the surface (its undulation kept, a third
// of it), the arms lifted toward straight ahead — and the frog kick is composed in step with them (heels drawn up as
// the hands come in, the kick as they shoot forward, legs together through the glide). Its backstroke's arms swing too
// wide to read as a crawl (and there's no crawl in the free sets), so the crawl is composed: each arm round over her
// back with a high elbow and pulled under her, the body rolled to the pulling side, a breath to the right each cycle,
// a six-beat flutter kick. Under water the breaststroke pitched to the way she goes. Treading (an upright eggbeater,
// the hands sculling at the waterline), the duck dive and the dive in are composed from key poses and the running
// jump. Plan 66's modes and their reading of the core (afloat, under, a sprint, a dive) are kept; GTA's swim is the
// reference, nothing of it used.
//
// Her space: x her left, y up from the capsule's feet (a swimmer's ride `sea` under the surface), z ahead.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { JointName, Pose } from "../rig";
import { eulerOf } from "./euler";
import { type FlowPose, feetOf } from "./flow";
import { type MocapPack, sampleClip } from "./mocap";

export type WaterMode = "tread" | "breast" | "crawl" | "under" | "duck" | "dive";
export interface WaterIn {
  mode: WaterMode;
  /** s along (treading's), or the stroke's phase in cycles (the strokes', under's), or how far through (0…1: the duck
   *  dive's, the dive's) */
  t: number;
  /** the climb or dive under water (rad, + up) */
  pitch?: number;
  /** the surface over her feet (m) */
  sea?: number;
}

/** The surface over a swimmer's feet (shared/move/swim.ts SWIM.ride, as plan 66's swim body has it). */
export const SEA = 1.25;
/** A stroke's water covered a cycle (m), and how long one takes (s); treading's cycle (s). */
export const STROKE = { breast: { m: 1.5, s: 1.975 }, crawl: { m: 2.4, s: 1.4 }, under: { m: 2.2, s: 1.975 } };
export const TREAD_S = 1.4;
/** A duck dive's and a dive in's length (s). */
export const DUCK_S = 0.6;
export const DIVE_S = 0.9;
/** The breaststroke capture's cycle (s): four in its 7.9 s. */
const BREAST_CLIP = 7.9 / 4;
/** How much of the capture's trunk undulation is kept (its bench subject rose ~45° each breath). */
const UNDULATE = 0.5;
/** The capture's arms lifted this much toward straight ahead (rad: on the bench they reached ahead and down). */
const ARM_LIFT = 0.45;
const REST_Y = 0.966;

/** Wading this deep (m over her feet): how high her knees come up out of it (the ground fit's `deep`, m) — high
 *  through shallow water, pushing through it past her thighs. */
export function wadeLift(d: number): number {
  return 0.2 * smooth(d / 0.5) * (1 - 0.6 * smooth((d - 0.8) / 0.5));
}
/** How fast a mode's `t` runs a second, at its own pace. */
export function waterRate(mode: WaterMode): number {
  switch (mode) {
    case "tread":
      return 1;
    case "breast":
      return 1 / STROKE.breast.s;
    case "crawl":
      return 1 / STROKE.crawl.s;
    case "under":
      return 1 / STROKE.under.s;
    case "duck":
      return 1 / DUCK_S;
    case "dive":
      return 1 / DIVE_S;
  }
}

const _e = new Euler();
const _q = new Quaternion();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const qOf = (e: number[] | undefined, out: Quaternion) =>
  out.setFromEuler(_e.set(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0, "XYZ"));
const eOf = (q: Quaternion): [number, number, number] => {
  eulerOf(q, _e);
  return [_e.x, _e.y, _e.z];
};
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
function smooth(x: number) {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
}
const ID = () => [new Quaternion(), new Quaternion()] as [Quaternion, Quaternion];
const wrap1 = (x: number) => x - Math.floor(x);
const REST_HIPS = [0, REST_Y, -0.083];
/** The hips put at `at` (her space): the pose's place. */
const liftTo = (P: MocapPack, at: Vector3): [number, number, number] => {
  const rh = P.rig?.hips ?? REST_HIPS;
  return [at.x - rh[0], at.y - rh[1], at.z - rh[2]];
};

/** Keys along a cycle (or a move), eased between: each key's joints (Euler XYZ). */
type LegKey = Partial<Record<JointName, [number, number, number]>>;
function keyed(keys: [number, LegKey][], u: number): LegKey {
  let i = 0;
  while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
  const [ua, a] = keys[i];
  const [ub, b] = keys[i + 1];
  const w = smooth((u - ua) / Math.max(1e-6, ub - ua));
  const out: LegKey = {};
  for (const j of Object.keys(a) as JointName[]) {
    const x = a[j] ?? [0, 0, 0];
    const y = b[j] ?? x;
    out[j] = [lerp(x[0], y[0], w), lerp(x[1], y[1], w), lerp(x[2], y[2], w)];
  }
  return out;
}

// ── the breaststroke
/** The capture's trunk (its hips then spine) over it on the mean, and each cycle's moment the hands are furthest back
 *  (the insweep's end: where the kick's keyed from). */
interface BreastMarks {
  mean: Quaternion;
  ins: number[];
}
const marks = new WeakMap<object, BreastMarks>();
function trunkOf(pose: Pose): Quaternion {
  return qOf(pose.hips, new Quaternion()).multiply(qOf(pose.spine, _q));
}
function breastMarks(P: MocapPack): BreastMarks | null {
  const c = P.clips.swimbreast;
  if (!c) return null;
  const had = marks.get(c);
  if (had) return had;
  const sum = new Quaternion(0, 0, 0, 0);
  const reach: number[] = [];
  const first = trunkOf(sampleClip(P, c, 0).pose);
  for (let i = 0; i < c.n; i++) {
    const s = sampleClip(P, c, i / P.fps);
    const q = trunkOf(s.pose);
    if (q.dot(first) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    sum.set(sum.x + q.x, sum.y + q.y, sum.z + q.z, sum.w + q.w);
    let r = 0;
    for (const S of ["L", "R"] as const) r += new Vector3(0, -1, 0).applyQuaternion(qOf(s.pose[`shoulder${S}`], _q)).y;
    reach.push(r / 2);
  }
  // (the hands furthest back once a cycle: the least reach over most of a cycle about it)
  const ins: number[] = [];
  const half = Math.round(BREAST_CLIP * 0.4 * P.fps);
  for (let i = 0; i < c.n; i++) {
    let least = true;
    for (let k = -half; k <= half && least; k++) if (reach[(i + k + c.n) % c.n] < reach[i]) least = false;
    if (least && (!ins.length || i / P.fps - ins[ins.length - 1] > BREAST_CLIP * 0.6)) ins.push(i / P.fps);
  }
  const m = { mean: sum.normalize(), ins };
  marks.set(c, m);
  return m;
}

/** The frog kick, keyed by the time (s) from the hands' furthest back: heels drawn up as the hands come in, whipped
 *  round and together as they shoot forward, straight and together through the glide and the pull. */
const GLIDE: LegKey = {
  thighL: [0.06, 0, 0.04],
  thighR: [0.06, 0, -0.04],
  kneeL: [0.12, 0, 0],
  kneeR: [0.12, 0, 0],
  ankleL: [0.75, 0, 0],
  ankleR: [0.75, 0, 0],
};
const DRAWN: LegKey = {
  thighL: [-0.75, 0, 0.3],
  thighR: [-0.75, 0, -0.3],
  kneeL: [2.0, 0, 0],
  kneeR: [2.0, 0, 0],
  ankleL: [-0.35, 0, 0],
  ankleR: [-0.35, 0, 0],
};
const WHIP: LegKey = {
  thighL: [-0.3, 0, 0.6],
  thighR: [-0.3, 0, -0.6],
  kneeL: [0.9, 0, 0],
  kneeR: [0.9, 0, 0],
  ankleL: [0.1, 0, 0],
  ankleR: [0.1, 0, 0],
};
const FROG: [number, LegKey][] = [
  [-0.6, GLIDE],
  [-0.42, GLIDE],
  [0.02, DRAWN],
  [0.2, WHIP],
  [0.4, GLIDE],
  [0.6, GLIDE],
];

/** The breaststroke at `cycles`, lying along `dir` (her space) with its hips at `at`. */
function breast(P: MocapPack, cycles: number, dir: Vector3, at: Vector3, breathe = true): FlowPose | null {
  const c = P.clips.swimbreast;
  const M = breastMarks(P);
  if (!c || !M) return null;
  const t = wrap1(cycles / 4) * c.dur;
  const s = sampleClip(P, c, t);
  const pose: Pose = { ...s.pose };
  // (the trunk laid along `dir`, belly down — what's kept of the capture's own undulation on it)
  const r = M.mean.clone().invert().multiply(trunkOf(s.pose));
  if (r.w < 0) r.set(-r.x, -r.y, -r.z, -r.w);
  r.slerp(new Quaternion(), 1 - UNDULATE);
  pose.hips = eOf(new Quaternion().setFromUnitVectors(Y, dir).multiply(r));
  pose.spine = [-0.08, 0, 0];
  // (the arms lifted toward straight ahead)
  const up = new Quaternion().setFromAxisAngle(X, -ARM_LIFT);
  for (const S of ["L", "R"] as const) pose[`shoulder${S}`] = eOf(up.clone().multiply(qOf(s.pose[`shoulder${S}`], _q)));
  // (the kick keyed from the nearest moment the hands were furthest back)
  let d = Number.POSITIVE_INFINITY;
  for (const m of M.ins) for (const k of [-c.dur, 0, c.dur]) if (Math.abs(t - (m + k)) < Math.abs(d)) d = t - (m + k);
  Object.assign(pose, keyed(FROG, clamp(d, -0.6, 0.6)));
  // (the breath: as the hands come in the head comes up and looks ahead, the shoulders out of the water)
  const b = breathe ? smooth((d + 0.55) / 0.3) * (1 - smooth((d - 0.05) / 0.3)) : 0;
  for (const [j, a] of [
    ["neck", -0.4],
    ["head", -0.35],
  ] as const) {
    const q = qOf(pose[j], new Quaternion()).premultiply(_q.setFromAxisAngle(X, a * b));
    pose[j] = eOf(q);
  }
  const lift = liftTo(P, at.clone().add(new Vector3(0, 0.06 * b, 0)));
  return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: null };
}

// ── the crawl
/** One arm through its cycle (her chest's space, her left arm: x out, y toward her head, z her belly — down in the
 *  water): the upper arm's way, the way its elbow bends the forearm, how far. From the hand leaving the water at her
 *  hip, the elbow up and out to her side with the hand hanging low over the water, in ahead of her shoulder (40%);
 *  the catch with the forearm down, pulled under her chest and pushed back past her hip (60%). */
const ARM: [number, [number, number, number], [number, number, number], number][] = [
  [0.0, [0.15, -1, 0.1], [0, 0.2, 1], 0.3],
  [0.1, [0.65, -0.55, -0.5], [-0.2, 0.3, 1], 1.25],
  [0.2, [0.9, 0.1, -0.4], [-0.25, 0.6, 0.8], 1.6],
  [0.32, [0.5, 0.75, -0.3], [0, 0.6, 0.8], 0.9],
  [0.4, [0.2, 1, 0.15], [0, 0, 1], 0.2],
  [0.48, [0.15, 0.9, 0.4], [0, 0, 1], 0.6],
  [0.6, [0.15, 0.6, 0.75], [0, -0.3, 1], 1.35],
  [0.75, [0.05, -0.1, 1], [0, -1, 0.3], 1.15],
  // (the push past her hip: the forearm straightened as the upper arm turns half round on itself, so it leaves the
  // water elbow first — a frame between, or the turn's way round is a coin's toss)
  [0.88, [0.12, -0.75, 0.65], [-1, 0.1, -0.05], 0.15],
  [1.0, [0.15, -1, 0.1], [0, 0.2, 1], 0.3],
];
/** Each key's upper-arm turn (her chest's space): its −y along the arm, its +z the way the elbow bends the forearm. */
const armKeys = new Map<number, Quaternion[]>();
function keysOf(side: 1 | -1): Quaternion[] {
  const had = armKeys.get(side);
  if (had) return had;
  const m = new Matrix4();
  const out = ARM.map(([, D, B]) => {
    const y = new Vector3(-D[0] * side, -D[1], -D[2]).normalize();
    const z = new Vector3(B[0] * side, B[1], B[2]);
    z.addScaledVector(y, -z.dot(y)).normalize();
    const x = new Vector3().crossVectors(y, z);
    return new Quaternion().setFromRotationMatrix(m.makeBasis(x, y, z));
  });
  armKeys.set(side, out);
  return out;
}
function crawlArm(u: number, side: 1 | -1): { shoulder: [number, number, number]; elbow: [number, number, number] } {
  let i = 0;
  while (i < ARM.length - 2 && u > ARM[i + 1][0]) i++;
  const w = smooth((u - ARM[i][0]) / (ARM[i + 1][0] - ARM[i][0]));
  const K = keysOf(side);
  const q = K[i].clone().slerp(K[i + 1], w);
  return { shoulder: eOf(q), elbow: [-lerp(ARM[i][3], ARM[i + 1][3], w), 0, 0] };
}
function crawl(P: MocapPack, cycles: number, dir: Vector3, at: Vector3): FlowPose {
  const base = P.clips.idle ? sampleClip(P, P.clips.idle, 0).pose : {};
  const pose: Pose = { ...base };
  const u = wrap1(cycles);
  const L = crawlArm(u, 1);
  const R = crawlArm(wrap1(u + 0.5), -1);
  pose.shoulderL = L.shoulder;
  pose.elbowL = L.elbow;
  pose.shoulderR = R.shoulder;
  pose.elbowR = R.elbow;
  pose.wristL = [0.15, 0, 0];
  pose.wristR = [0.15, 0, 0];
  // (rolled onto the pulling arm's side — most mid-pull — and a breath to the right as her right side's up)
  const roll = -0.55 * Math.sin(2 * Math.PI * (u - 0.45));
  // (the shoulders roll most, the hips a third as much)
  pose.hips = eOf(
    new Quaternion().setFromUnitVectors(Y, dir).multiply(new Quaternion().setFromAxisAngle(Y, 0.35 * roll)),
  );
  pose.spine = [0, 0.35 * roll, 0];
  pose.chest = [0, 0.3 * roll, 0];
  const breath = smooth((-roll - 0.25) / 0.3);
  pose.neck = [-0.15, -0.45 * breath, 0];
  pose.head = [-0.1, -0.75 * breath, 0];
  // (six beats a cycle, from the hips, the knees soft on the down-beat, toes pointed)
  const w = 2 * Math.PI * u * 3;
  pose.thighL = [0.1 * Math.sin(w), 0, 0.03];
  pose.thighR = [0.1 * Math.sin(w + Math.PI), 0, -0.03];
  pose.kneeL = [0.1 + 0.22 * Math.max(0, Math.sin(w + 0.9)), 0, 0];
  pose.kneeR = [0.1 + 0.22 * Math.max(0, Math.sin(w + Math.PI + 0.9)), 0, 0];
  pose.ankleL = [0.85, 0, 0];
  pose.ankleR = [0.85, 0, 0];
  const lift = liftTo(P, at);
  return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: null };
}

// ── treading
/** Treading water: upright, the shoulders at the surface, the legs' eggbeater, the hands sculling wide at the
 *  waterline. */
function tread(P: MocapPack, t: number, sea: number): FlowPose {
  const w = (2 * Math.PI * t) / TREAD_S;
  const base = P.clips.idle ? sampleClip(P, P.clips.idle, 0).pose : {};
  const pose: Pose = { ...base };
  const set = (j: JointName, x: number, y: number, z: number) => {
    pose[j] = [x, y, z];
  };
  set("hips", 0.12, 0, 0);
  set("spine", 0.05, 0, 0);
  set("head", -0.12, 0, 0);
  // (the eggbeater: each thigh up and out, each shin circling the other way round)
  set("thighL", -0.9 + 0.18 * Math.sin(w), 0, 0.45 + 0.12 * Math.cos(w));
  set("thighR", -0.9 + 0.18 * Math.sin(w + Math.PI), 0, -0.45 - 0.12 * Math.cos(w + Math.PI));
  set("kneeL", 1.45 + 0.35 * Math.cos(w), 0, 0);
  set("kneeR", 1.45 + 0.35 * Math.cos(w + Math.PI), 0, 0);
  set("ankleL", 0.35, 0, 0);
  set("ankleR", 0.35, 0, 0);
  // (the hands sculling: out at the waterline, sweeping in and out)
  const sw = 0.35 * Math.sin(w * 1.5);
  set("shoulderL", -1.1, 0.45 * sw, 0.7);
  set("shoulderR", -1.1, -0.45 * sw, -0.7);
  set("elbowL", -0.85, 0, 0);
  set("elbowR", -0.85, 0, 0);
  set("wristL", 0.1 * Math.cos(w * 1.5), 0, 0);
  set("wristR", -0.1 * Math.cos(w * 1.5), 0, 0);
  // (the shoulders at the surface, bobbing with the kick)
  const lift: [number, number, number] = [0, sea - 0.45 - REST_Y + 0.03 * Math.sin(w * 2), 0];
  return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: null };
}

/** The way she lies, pitched `a` (rad, + head up) along her facing. */
const along = (a: number) => new Vector3(0, Math.sin(a), Math.cos(a));

/** The swim body now — the mode's pose (her space) — or null when the pack hasn't its clips. */
export function waterPose(P: MocapPack, w: WaterIn): FlowPose | null {
  const sea = w.sea ?? SEA;
  const pitch = clamp(w.pitch ?? 0, -1.3, 1.3);
  // (the hips a hand under the surface; under water, where the core carries her)
  const top = new Vector3(0, sea - 0.07, -0.1);
  switch (w.mode) {
    case "tread":
      return tread(P, w.t, sea);
    case "breast":
      return breast(P, w.t, along(0.12), top);
    case "crawl":
      return crawl(P, w.t, along(0.04), top);
    case "under":
      return breast(P, w.t, along(pitch), top, false);
    case "duck": {
      // (going under from the surface: head down, hips up, the legs after — into under's dive)
      const a = -1.2 * Math.sin(Math.PI * 0.5 * smooth(w.t / 0.7)) * (1 - 0.5 * smooth((w.t - 0.7) / 0.3));
      return breast(P, 0.15 + 0.2 * w.t, along(a), top, false);
    }
    case "dive": {
      // (a dive in: the running jump's flight, arms out over the head, laid head first as it falls)
      const c = P.clips.jumprun;
      if (!c) return null;
      let apex = 0;
      for (let i = 0; i < c.n; i++) if (c.lift[i * 3 + 1] > c.lift[apex * 3 + 1]) apex = i;
      const s = sampleClip(P, c, apex / P.fps);
      const u = smooth(w.t);
      const pose: Pose = {
        ...s.pose,
        spine: [0.05, 0, 0],
        shoulderL: [-2.95, 0, 0.12],
        shoulderR: [-2.95, 0, -0.12],
        elbowL: [-0.1, 0, 0],
        elbowR: [-0.1, 0, 0],
        thighL: [lerp(-0.5, 0.05, u), 0, 0.02],
        thighR: [lerp(-0.5, 0.05, u), 0, -0.02],
        kneeL: [lerp(0.6, 0.1, u), 0, 0],
        kneeR: [lerp(0.6, 0.1, u), 0, 0],
        ankleL: [0.8, 0, 0],
        ankleR: [0.8, 0, 0],
        head: [0.25, 0, 0],
      };
      // (head first as it falls: from leaning on off the edge to straight down into the water, level under it)
      const a = 0.3 + 2.0 * Math.sin(Math.PI * 0.5 * smooth(w.t / 0.75)) - 0.6 * smooth((w.t - 0.75) / 0.25);
      pose.hips = eOf(new Quaternion().setFromAxisAngle(X, a));
      const lift: [number, number, number] = [0, -0.05, 0];
      return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: null };
    }
  }
  return null;
}
