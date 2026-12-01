// The rig's leg solved onto a target (plan 104's skate first — its feet on the deck —, plan 137's captured clips
// now: each foot where the clip has it, on whichever body). Two bones, the rig's own lengths (a life leg is fitted
// to the rig's after: chars/model.ts fitLeg), the knee toward a pole, the foot turned as given.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { JointName, Pose } from "../rig";
import { eulerOf } from "./euler";

const _e = new Euler();
const _qa = new Quaternion();
const _qb = new Quaternion();
/** What the legs' IK needs of the body (a life one's: its legs fitted to the rig's after, chars/model.ts fitLeg —
 *  the rig's thigh joint HIP_H − hipY straight down the root under its own). */
export interface LegBody {
  restHips: [number, number, number];
  /** each thigh joint's place under the hips (its bone's rest), L then R */
  thigh: [Vector3, Vector3];
  /** the rig's thigh joint under the life one (HIP_H − its hip height; 0 for today's) */
  drop: number;
  thighLen: number;
  shinLen: number;
  ankle: number;
}
const _H = new Vector3();
const _D = new Vector3();
const _u = new Vector3();
const _v = new Vector3();
const _T = new Vector3();
const _K = new Vector3();
const _S = new Vector3();
const _F = new Vector3();
const _X = new Vector3();
const _Yv = new Vector3();
const _m = new Matrix4();
const _m2 = new Matrix4();
const _hq = new Quaternion();
const _tq = new Quaternion();
const _kq = new Quaternion();
const _aq = new Quaternion();
const _hp = new Vector3();
/** Leg `s` (0 her left) of `pose` (lifted `lift`) solved for its ankle at `ankle` (her space), its knee toward `pole`,
 *  its foot turned `foot` (her space) — into `pose`, `w` of the way from the clip's. */
export function legTo(
  B: LegBody,
  pose: Pose,
  lift: Vector3,
  s: 0 | 1,
  ankle: Vector3,
  pole: Vector3,
  foot: Quaternion,
  w: number,
  soft = 0,
): void {
  if (w <= 1e-3) return;
  const S = s === 0 ? "L" : "R";
  const he = pose.hips ?? [0, 0, 0];
  _hq.setFromEuler(_e.set(he[0], he[1], he[2], "XYZ"));
  _hp.set(B.restHips[0] + lift.x, B.restHips[1] + lift.y, B.restHips[2] + lift.z);
  const H = _H.copy(B.thigh[s]).applyQuaternion(_hq).add(_hp);
  H.y += B.drop;
  const a = B.thighLen;
  const b = B.shinLen;
  const D = _D.copy(ankle).sub(H);
  // (soft: within `soft` of the leg's full length the reach eases toward straight instead of stopping dead — a knee
  // snapped straight where a target passed its reach: a kink, plan 137)
  const full = a + b - 1e-4;
  const want = D.length();
  const at = full - soft;
  const d = Math.max(
    0.05,
    soft > 0 && want > at ? at + soft * (1 - Math.exp(-(want - at) / soft)) : Math.min(full, want),
  );
  const u = _u.copy(D).normalize();
  const v = _v.copy(pole).addScaledVector(u, -pole.dot(u));
  if (v.lengthSq() < 1e-8) v.set(0, 0, 1).addScaledVector(u, -u.z);
  v.normalize();
  const ca = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  const T = _T.copy(u).multiplyScalar(ca).addScaledVector(v, sa).normalize();
  const K = _K.copy(H).addScaledVector(T, a);
  const Sh = _S.copy(H).addScaledVector(u, d).sub(K).normalize();
  const F = _F.copy(Sh).addScaledVector(T, -Sh.dot(T)).multiplyScalar(-1);
  if (F.lengthSq() < 1e-8) F.copy(v).addScaledVector(T, -v.dot(T));
  F.normalize();
  const bend = Math.acos(Math.max(-1, Math.min(1, T.dot(Sh))));
  const Y = _Yv.copy(T).multiplyScalar(-1);
  const X = _X.crossVectors(Y, F);
  _m.makeBasis(X, Y, F);
  const Wt = _tq.setFromRotationMatrix(_m);
  // (under the hips)
  const thighQ = _aq.copy(_hq).invert().multiply(Wt);
  const shinW = _kq.copy(Wt).multiply(_qa.setFromAxisAngle(_X.set(1, 0, 0), bend));
  const ankQ = _qb.copy(shinW).invert().multiply(foot);
  // (blended from the clip's own leg)
  const blendJ = (j: JointName, q: Quaternion) => {
    const c = pose[j] ?? [0, 0, 0];
    _m2.makeRotationFromEuler(_e.set(c[0], c[1], c[2], "XYZ"));
    const cq = new Quaternion().setFromRotationMatrix(_m2);
    cq.slerp(q, w);
    eulerOf(cq, _e);
    pose[j] = [_e.x, _e.y, _e.z];
  };
  blendJ(`thigh${S}` as JointName, thighQ);
  const kc = pose[`knee${S}` as JointName] ?? [0, 0, 0];
  pose[`knee${S}` as JointName] = [kc[0] + (bend - kc[0]) * w, kc[1] * (1 - w), kc[2] * (1 - w)];
  eulerOf(ankQ, _e);
  // (within a real ankle's reach — softly when `soft` is asked, as plan 137's clips are baked: a hard clamp snapped a
  // pivoting foot round where its turn passed the limit)
  const lim = soft > 0 ? softLimit : (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const ae: [number, number, number] = [lim(_e.x, -0.85, 0.95), lim(_e.y, -0.45, 0.45), lim(_e.z, -0.4, 0.4)];
  _aq.setFromEuler(_e.set(ae[0], ae[1], ae[2], "XYZ"));
  blendJ(`ankle${S}` as JointName, _aq);
}

/** The knee's way in the clip's leg (her space): its thigh's front (+z) under the hips, the pole for the IK. */
export function kneeWay(pose: Pose, s: 0 | 1, out: Vector3): Vector3 {
  const he = pose.hips ?? [0, 0, 0];
  const te = pose[s === 0 ? "thighL" : "thighR"] ?? [0, 0, 0];
  _hq.setFromEuler(_e.set(he[0], he[1], he[2], "XYZ"));
  _tq.setFromEuler(_e.set(te[0], te[1], te[2], "XYZ"));
  return out.set(0, 0, 1).applyQuaternion(_hq.multiply(_tq));
}

/** `v` kept within [lo, hi] smoothly: as it is to 3/4 of the way to a limit, then easing onto it (tools/art/anim
 *  target.py soft_limit, the same). */
export function softLimit(v: number, lo: number, hi: number, knee = 0.75): number {
  for (const [lim, sgn] of [
    [hi, 1],
    [lo, -1],
  ] as const) {
    const start = lim * knee;
    if (sgn * v > sgn * start) {
      const room = Math.abs(lim - start);
      return start + sgn * room * (1 - Math.exp(-Math.abs(v - start) / room));
    }
  }
  return v;
}
