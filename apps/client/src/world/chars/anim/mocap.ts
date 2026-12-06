// Plan 137 phase 0 — captured clips (tools/art/anim → public/life/anim/mocap.json) read and played on the game's
// rig. A clip is a run of frames at `fps`: each of the 25 posed joints' quaternion under its parent (three.js), the
// hips' lift off their rest, and the root's place and heading (root motion: its ground place x, z and its yaw, in
// the clip's own space — x her left, z ahead at its start). A loop runs on: past its end the root carries on from
// where the cycle took it. Each foot's ankle is kept too (her space): the legs are solved to it on whichever body
// plays the clip (`fitFeet`) — the clip's angles are the man's legs', another's hips stand otherwise.
import { Euler, Quaternion, Vector3 } from "three";
import { asset } from "@/lib/asset";
import type { PersonModel } from "../model";
import { ANKLE, BALL, HEEL, HIP_H, SHIN, THIGH } from "../moves";
import type { JointName, Pose } from "../rig";
import { eulerOf } from "./euler";
import { kneeWay, type LegBody, legTo } from "./legs";
import { int16s } from "./pack";

export interface MocapClip {
  id: string;
  dur: number;
  n: number;
  loop: boolean;
  src: string;
  /** a loop's way over one cycle (m) and its speed (m/s) */
  dist: number;
  speed: number | null;
  q: Float32Array;
  lift: Float32Array;
  /** each foot's ankle per frame (L x y z, R x y z), her space */
  feet: Float32Array | null;
  root: Float32Array;
  /** per foot, per frame: 0 off, 1 heel, 2 ball, 3 both */
  down: { L: Uint8Array; R: Uint8Array };
  /** each foot's coming down (s): the sync markers */
  strikes: { L: number[]; R: number[] };
  /** (phase 2) a turn on the spot's own turn (degrees, + to her left) */
  turn?: number | null;
  /** (phase 3) a loop's way off her facing (rad, + to her left): 0 ahead; a walk sideways ±~1.9, back ~±3.1 */
  way?: number;
}
export interface MocapPack {
  fps: number;
  joints: JointName[];
  /** the man's thigh joints under his hips: the body the clips are solved on */
  rig?: { thighL: number[]; thighR: number[]; hips?: number[] };
  clips: Record<string, MocapClip>;
}
export interface Sampled {
  pose: Pose;
  lift: [number, number, number];
  /** the root's ground place (x her left, z ahead) and heading (rad, + to her left), the clip's space */
  root: { x: number; z: number; yaw: number };
  /** each foot down now (0 off, 1 heel, 2 ball, 3 both) */
  down: [number, number];
  /** each foot's ankle (L x y z, R x y z), her space — the legs' targets */
  feet: number[] | null;
}

interface Raw {
  version: number;
  fps: number;
  joints: JointName[];
  rig?: { thighL: number[]; thighR: number[]; hips?: number[] };
  clips: Record<
    string,
    {
      dur: number;
      n: number;
      loop: boolean;
      src: string;
      dist: number;
      speed: number | null;
      q: string;
      lift: string;
      feet?: string;
      root: number[];
      down: { L: string; R: string };
      strikes: { L: number[]; R: number[] };
      turn?: number | null;
      way?: number | null;
      /** (version 2) its mirror "<id>-m" made here */
      mirror?: boolean;
    }
  >;
}

type RawClip = Raw["clips"][string];
/** One clip's numbers decoded (its base64 into numbers). */
function decodeClip(id: string, c: RawClip): MocapClip {
  const q16 = int16s(c.q);
  const q = new Float32Array(q16.length);
  for (let i = 0; i < q16.length; i++) q[i] = q16[i] / 32767;
  const l16 = int16s(c.lift);
  const lift = new Float32Array(l16.length);
  for (let i = 0; i < l16.length; i++) lift[i] = l16[i] / 10000;
  const dn = (s: string) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) - 48);
  let feet: Float32Array | null = null;
  if (c.feet) {
    const f16 = int16s(c.feet);
    feet = new Float32Array(f16.length);
    for (let i = 0; i < f16.length; i++) feet[i] = f16[i] / 10000;
  }
  return {
    id,
    dur: c.dur,
    n: c.n,
    loop: c.loop,
    src: c.src,
    dist: c.dist,
    speed: c.speed,
    q,
    lift,
    feet,
    root: Float32Array.from(c.root),
    down: { L: dn(c.down.L), R: dn(c.down.R) },
    strikes: c.strikes,
    turn: c.turn ?? null,
    way: c.way ?? 0,
  };
}

/** (phase 14) A clip's mirror — the other side's: L and R swapped, each turn mirrored in her left–right (x, −y, −z in
 *  three's XYZ: the quaternion's y and z negated), the hips and the root sideways the other way, the turns the other
 *  way (tools/art/anim/retarget.py `mirror`; fold_mirrors.py checked the pack's were exactly these). */
export function mirrorClip(joints: JointName[], c: MocapClip, id = `${c.id}-m`): MocapClip {
  const J = joints.length;
  const sw = joints.map((j) => {
    if (j === "hips" || !/[LR]$/.test(j)) return joints.indexOf(j);
    return joints.indexOf(`${j.slice(0, -1)}${j.endsWith("L") ? "R" : "L"}` as JointName);
  });
  const q = new Float32Array(c.q.length);
  for (let f = 0; f < c.n; f++)
    for (let j = 0; j < J; j++) {
      const s = (f * J + sw[j]) * 4;
      const d = (f * J + j) * 4;
      q[d] = c.q[s];
      q[d + 1] = -c.q[s + 1];
      q[d + 2] = -c.q[s + 2];
      q[d + 3] = c.q[s + 3];
    }
  const lift = new Float32Array(c.lift.length);
  const root = new Float32Array(c.root.length);
  for (let f = 0; f < c.n; f++) {
    lift[f * 3] = -c.lift[f * 3];
    lift[f * 3 + 1] = c.lift[f * 3 + 1];
    lift[f * 3 + 2] = c.lift[f * 3 + 2];
    root[f * 3] = -c.root[f * 3];
    root[f * 3 + 1] = c.root[f * 3 + 1];
    root[f * 3 + 2] = -c.root[f * 3 + 2];
  }
  let feet: Float32Array | null = null;
  if (c.feet) {
    const fe = c.feet;
    const out = new Float32Array(fe.length);
    for (let f = 0; f < c.n; f++)
      for (const [s, o] of [
        [0, 3],
        [3, 0],
      ]) {
        out[f * 6 + o] = -fe[f * 6 + s];
        out[f * 6 + o + 1] = fe[f * 6 + s + 1];
        out[f * 6 + o + 2] = fe[f * 6 + s + 2];
      }
    feet = out;
  }
  return {
    ...c,
    id,
    q,
    lift,
    feet,
    root,
    down: { L: c.down.R, R: c.down.L },
    strikes: { L: c.strikes.R, R: c.strikes.L },
    turn: c.turn == null ? null : -c.turn,
    way: -(c.way ?? 0) || 0,
  };
}

/** The pack read (phase 14: lazily — each clip decoded the first time it's asked for, and a mirror made from its clip
 *  then: a crowd that never swims never decodes a stroke). */
export function decodePack(raw: Raw): MocapPack {
  const clips: Record<string, MocapClip> = {};
  const own = (id: string, v: MocapClip) => {
    Object.defineProperty(clips, id, { value: v, enumerable: true, writable: true, configurable: true });
    return v;
  };
  for (const [id, c] of Object.entries(raw.clips)) {
    Object.defineProperty(clips, id, {
      get: () => own(id, decodeClip(id, c)),
      enumerable: true,
      configurable: true,
    });
    if (c.mirror)
      Object.defineProperty(clips, `${id}-m`, {
        get: () => own(`${id}-m`, mirrorClip(raw.joints, clips[id])),
        enumerable: true,
        configurable: true,
      });
  }
  return { fps: raw.fps, joints: raw.joints, rig: raw.rig, clips };
}

let loading: Promise<MocapPack> | null = null;
let pack: MocapPack | null = null;
/** The pack, fetched once (plan 161 phase 8: under its folder's version, kept a year — it was asked again on every
 *  load, 8.6 MB revalidated). */
export function loadMocap(url = asset("/life/anim/mocap.json")): Promise<MocapPack> {
  loading ??= fetch(url, url.startsWith("/a/") ? undefined : { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(`${url}: ${r.status}`);
      return r.json() as Promise<Raw>;
    })
    .then((raw) => {
      pack = decodePack(raw);
      return pack;
    });
  return loading;
}
export const mocapNow = () => pack;

const _q = new Quaternion();
const _e = new Euler();

/** Catmull-Rom between b and c (a and d their neighbours), at u in [0, 1]: smooth through every frame, so a clip's
 *  60 frames a second never read as corners (played at 120 Hz, a straight line between frames turned each one into
 *  a kink: the bench's pops). */
const cr = (a: number, b: number, c: number, d: number, u: number) => {
  const u2 = u * u;
  return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u2 * u);
};

// (the four frames about a moment, and each one's whole cycles on — a loop's root by a cycle's way: phase 14 keeps
// them in module numbers, no arrays made per sample)
const _f = [0, 0, 0, 0];
const _w = [0, 0, 0, 0];
let _a = 0;
let _cycles = 0;
function frames(P: MocapPack, c: MocapClip, t: number): void {
  const fps = P.fps;
  const n = c.n;
  let u: number;
  _cycles = 0;
  if (c.loop) {
    _cycles = Math.floor(t / c.dur);
    u = (t - _cycles * c.dur) * fps;
  } else u = Math.max(0, Math.min(n - 1, t * fps));
  const i1 = Math.min(n - 1, Math.floor(u));
  _a = u - i1;
  // the four frames about the moment: a loop's run round (one cycle on past its end, one back before its start —
  // its root by a cycle's way), a clip that doesn't holds its ends
  for (let f = 0; f < 4; f++) {
    const k = i1 - 1 + f;
    if (!c.loop) {
      _f[f] = Math.max(0, Math.min(n - 1, k));
      _w[f] = 0;
    } else {
      const w = Math.floor(k / n);
      _f[f] = k - w * n;
      _w[f] = w;
    }
  }
}
/** (frames() first) a channel `k` of `stride` per frame, through the four frames */
const crAt = (v: Float32Array, stride: number, k: number) =>
  cr(v[_f[0] * stride + k], v[_f[1] * stride + k], v[_f[2] * stride + k], v[_f[3] * stride + k], _a);
function rootOf(c: MocapClip, k: 0 | 1 | 2, wx: number, wz: number): number {
  const r = c.root;
  const add = (f: number) => (k === 0 ? _w[f] * wx : k === 1 ? _w[f] * wz : 0);
  return cr(
    r[_f[0] * 3 + k] + add(0),
    r[_f[1] * 3 + k] + add(1),
    r[_f[2] * 3 + k] + add(2),
    r[_f[3] * 3 + k] + add(3),
    _a,
  );
}

/** (phase 14) Each joint's turn of a clip at `t` (as `sampleClip`'s, as quaternions x y z w a joint, into `out`):
 *  for blending, turned into angles only once the blend's made. */
export function sampleQuats(P: MocapPack, c: MocapClip, t: number, out: Float32Array): void {
  frames(P, c, t);
  quatsNow(P, c, out);
}
function quatsNow(P: MocapPack, c: MocapClip, out: Float32Array): void {
  const J = P.joints.length;
  const a = _a;
  const f0 = _f[0];
  const f1 = _f[1];
  const f2 = _f[2];
  const f3 = _f[3];
  const q = c.q;
  for (let j = 0; j < J; j++) {
    // (each neighbour on the same side of the sphere as the frame itself: q and −q are one turn)
    const o = (f1 * J + j) * 4;
    const o0 = (f0 * J + j) * 4;
    const o2 = (f2 * J + j) * 4;
    const o3 = (f3 * J + j) * 4;
    const rx = q[o];
    const ry = q[o + 1];
    const rz = q[o + 2];
    const rw = q[o + 3];
    const s0 = q[o0] * rx + q[o0 + 1] * ry + q[o0 + 2] * rz + q[o0 + 3] * rw < 0 ? -1 : 1;
    const s2 = q[o2] * rx + q[o2 + 1] * ry + q[o2 + 2] * rz + q[o2 + 3] * rw < 0 ? -1 : 1;
    const s3 = q[o3] * rx + q[o3 + 1] * ry + q[o3 + 2] * rz + q[o3 + 3] * rw < 0 ? -1 : 1;
    const x = cr(s0 * q[o0], rx, s2 * q[o2], s3 * q[o3], a);
    const y = cr(s0 * q[o0 + 1], ry, s2 * q[o2 + 1], s3 * q[o3 + 1], a);
    const z = cr(s0 * q[o0 + 2], rz, s2 * q[o2 + 2], s3 * q[o3 + 2], a);
    const w = cr(s0 * q[o0 + 3], rw, s2 * q[o2 + 3], s3 * q[o3 + 3], a);
    const l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
    out[j * 4] = x / l;
    out[j * 4 + 1] = y / l;
    out[j * 4 + 2] = z / l;
    out[j * 4 + 3] = w / l;
  }
}
/** (sampleClip's, after its frames(): everything but the pose) */
function restNow(c: MocapClip): Omit<Sampled, "pose"> {
  const lift: [number, number, number] = [crAt(c.lift, 3, 0), crAt(c.lift, 3, 1), crAt(c.lift, 3, 2)];
  // the root: a loop's way is its `way` off her facing (0: straight ahead, +z) by `dist` a cycle (its heading the
  // same at both ends)
  const wx = Math.sin(c.way ?? 0) * c.dist;
  const wz = Math.cos(c.way ?? 0) * c.dist;
  const near = _a < 0.5 ? _f[1] : _f[2];
  const fe = c.feet;
  const feet = fe
    ? [crAt(fe, 6, 0), crAt(fe, 6, 1), crAt(fe, 6, 2), crAt(fe, 6, 3), crAt(fe, 6, 4), crAt(fe, 6, 5)]
    : null;
  return {
    lift,
    root: {
      x: rootOf(c, 0, wx, wz) + _cycles * wx,
      z: rootOf(c, 1, wx, wz) + _cycles * wz,
      yaw: rootOf(c, 2, wx, wz),
    },
    down: [c.down.L[near], c.down.R[near]],
    feet,
  };
}
/** (phase 14) A clip at `t` as `sampleClip` has it, its pose as quaternions (into `quats`) — the rest made. */
export function sampleClipQ(P: MocapPack, c: MocapClip, t: number, quats: Float32Array): Omit<Sampled, "pose"> {
  frames(P, c, t);
  quatsNow(P, c, quats);
  return restNow(c);
}

let _qs = new Float32Array(32 * 4);
/** A clip at `t` s: a loop wraps (its root carried on by whole cycles), a clip that doesn't holds its ends. */
export function sampleClip(P: MocapPack, c: MocapClip, t: number): Sampled {
  const J = P.joints.length;
  if (_qs.length < J * 4) _qs = new Float32Array(J * 4);
  frames(P, c, t);
  quatsNow(P, c, _qs);
  const pose: Pose = {};
  for (let j = 0; j < J; j++) {
    _q.set(_qs[j * 4], _qs[j * 4 + 1], _qs[j * 4 + 2], _qs[j * 4 + 3]);
    eulerOf(_q, _e);
    pose[P.joints[j]] = [_e.x, _e.y, _e.z];
  }
  return { pose, ...restNow(c) };
}

/** (phase 14) Only the root of a clip at `t` (as `sampleClip`'s): its place and heading, no pose — for a speed, a turn
 *  left, the way moved this frame. */
export function sampleRoot(P: MocapPack, c: MocapClip, t: number): { x: number; z: number; yaw: number } {
  frames(P, c, t);
  const wx = Math.sin(c.way ?? 0) * c.dist;
  const wz = Math.cos(c.way ?? 0) * c.dist;
  return { x: rootOf(c, 0, wx, wz) + _cycles * wx, z: rootOf(c, 1, wx, wz) + _cycles * wz, yaw: rootOf(c, 2, wx, wz) };
}
/** (phase 14) Only the hips' lift of a clip at `t` (`k`: 0 x, 1 y, 2 z). */
export function sampleLift(P: MocapPack, c: MocapClip, t: number, k: 0 | 1 | 2): number {
  frames(P, c, t);
  return crAt(c.lift, 3, k);
}

const _lift = new Vector3();
const _at = new Vector3();
const _pole = new Vector3();
const _fq = new Quaternion();
const _fq2 = new Quaternion();
const _sole = new Vector3();
/** (tools/art/anim/retarget.py: the shoe's sole lies SOLE under the rig's foot; the ball and heel held on it) */
export const SOLE = 0.021;
/** how near its full length a leg eases into straight (m): legTo's soft reach */
const SOFT = 0.006;
const _ball = new Vector3(0, -ANKLE - SOLE, BALL);
const _heel = new Vector3(0, -ANKLE - SOLE, -HEEL);
const _jq = new Quaternion();
/** The legs of a sampled pose solved, on body `B`, to the clip's ankles: each knee its way in the clip, each foot
 *  turned as the clip has it (the hips', thigh's, knee's and ankle's turns together, her space). In place. */
export function fitFeet(
  B: LegBody,
  pose: Pose,
  lift: [number, number, number],
  feet: number[],
  down?: [number, number],
  tilt?: [Quaternion, Quaternion] | null,
): void {
  _lift.set(lift[0], lift[1], lift[2]);
  for (const s of [0, 1] as const) {
    const S = s === 0 ? "L" : "R";
    footOf(pose, S, _fq);
    kneeWay(pose, s, _pole);
    _at.set(feet[s * 3], feet[s * 3 + 1], feet[s * 3 + 2]);
    // (the sole's point the clip holds down — its ball, else its heel —, where the clip's foot has it)
    const d = down?.[s] ?? 0;
    const v = d & 2 ? _ball : d & 1 ? _heel : null;
    if (v) _sole.copy(v).applyQuaternion(_fq).add(_at);
    // (phase 4: the foot tipped to the ground — about that point: the second solve keeps it still)
    if (tilt) _fq.premultiply(tilt[s]);
    legTo(B, pose, _lift, s, _at, _pole, _fq, 1, SOFT);
    // (this body's foot can turn less than the clip's — an ankle's reach is a real one's — so the ankle's put again
    // where the foot as solved keeps that point still, and the leg solved again: as the bake does)
    if (v) {
      footOf(pose, S, _fq2);
      _at.copy(v).applyQuaternion(_fq2).negate().add(_sole);
      legTo(B, pose, _lift, s, _at, _pole, _fq, 1, SOFT);
    }
  }
}

/** The foot's turn in her space: the hips', thigh's, knee's and ankle's together. */
function footOf(pose: Pose, S: "L" | "R", out: Quaternion): Quaternion {
  out.identity();
  for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`] as const) {
    const e = pose[j as JointName] ?? [0, 0, 0];
    out.multiply(_jq.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")));
  }
  return out;
}

/** What the legs' IK needs of a life body `m` (none of another: its legs aren't fitted). */
function legBody(m: PersonModel): LegBody | null {
  const tl = m.bone("thighL");
  const tr = m.bone("thighR");
  if (!m.isLife || !tl || !tr) return null;
  const rh = m.restHips;
  return {
    restHips: rh,
    thigh: [tl.position, tr.position],
    drop: HIP_H - (rh[1] + tl.position.y),
    thighLen: THIGH,
    shinLen: SHIN,
    ankle: ANKLE,
  };
}

const _ph = new Quaternion();
const _pt = new Quaternion();
const _pk = new Quaternion();
const _pe = new Euler();
const _pv = new Vector3();
/** (plan 172) `pose` (lifted `lift`) with its legs solved again, on body `m`, to the feet of `stood` (lifted
 *  `stoodLift`): each ankle where that pose has it on this body, each foot turned as it is there, the knees its way —
 *  the feet kept where she stands under hips an act has turned and moved (`only`: that leg alone, 0 her left). A new
 *  pose; a body that isn't a life one, null (the caller's own solve). */
export function pinOnModel(
  m: PersonModel,
  pose: Pose,
  lift: [number, number, number],
  stood: Pose,
  stoodLift: [number, number, number],
  only?: 0 | 1,
): Pose | null {
  const B = legBody(m);
  if (!B) return null;
  const out = { ...pose };
  _lift.set(lift[0], lift[1], lift[2]);
  const q = (j: JointName, o: Quaternion) => {
    const e = stood[j] ?? [0, 0, 0];
    return o.setFromEuler(_pe.set(e[0], e[1], e[2], "XYZ"));
  };
  for (const s of [0, 1] as const) {
    if (only !== undefined && s !== only) continue;
    const S = s === 0 ? "L" : "R";
    // (where `stood`'s ankle is on this body: its thigh joint under the hips, the thigh and the shin down it)
    q("hips", _ph);
    _at
      .copy(B.thigh[s])
      .applyQuaternion(_ph)
      .add(_pv.set(B.restHips[0] + stoodLift[0], B.restHips[1] + stoodLift[1] + B.drop, B.restHips[2] + stoodLift[2]));
    _pt.copy(_ph).multiply(q(`thigh${S}` as JointName, _pk));
    _at.add(_pv.set(0, -B.thighLen, 0).applyQuaternion(_pt));
    _pt.multiply(q(`knee${S}` as JointName, _pk));
    _at.add(_pv.set(0, -B.shinLen, 0).applyQuaternion(_pt));
    footOf(stood, S, _fq);
    kneeWay(stood, s, _pole);
    legTo(B, out, _lift, s, _at, _pole, _fq, 1, SOFT);
  }
  return out;
}

/** A captured clip's frame on body `m`: its legs solved to the clip's feet (that body's own hips and thighs), a new
 *  pose; a body that isn't a life one (no fitted legs) as the clip has it. */
export function fitOnModel(
  m: PersonModel,
  pose: Pose,
  lift: [number, number, number],
  feet: number[],
  down?: [number, number],
  tilt?: [Quaternion, Quaternion] | null,
): Pose {
  const B = legBody(m);
  const tl = m.bone("thighL");
  const tr = m.bone("thighR");
  if (!B || !tl || !tr) return pose;
  // (the clips' feet are the man's stance: another body's hips are narrower or wider — each foot moved out or in by
  // its own thigh joint's difference, so its legs stand as his do, not splayed)
  const rig = pack?.rig;
  const fit = rig ? [...feet] : feet;
  if (rig) {
    fit[0] += tl.position.x - rig.thighL[0];
    fit[3] += tr.position.x - rig.thighR[0];
  }
  const out = { ...pose };
  fitFeet(B, out, lift, fit, down, tilt);
  return out;
}
