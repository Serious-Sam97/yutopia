// Plan 137 phase 12 — vehicles (F6): no free capture has anyone getting into a car or riding a bicycle (CMU's
// "driving" and "motorcycle pose" are mimed standing), so the get-in and get-out keep plan 100's planned geometry and
// legs (the faults test over every door), the bike plan 101's rider (her feet on the pedals, hands on the grips, hips
// on the saddle). What the captures give them is life: sat in a car or on a saddle she breathes, shifts her weight,
// turns her head as a sat person does — CMU 13_04's sat, laid on as a change from its own mean, so nothing a
// contact holds moves (the trunk a little, the head more; a driver's eyes kept mostly on the road).
import { Euler, Quaternion } from "three";
import type { JointName, Pose } from "../rig";
import type { Act, CarFit } from "./acts";
import * as K from "./acts";
import { at } from "./acts137";

export { type CarFit, type CarStep, carStep } from "./acts";

const LIFE: JointName[] = ["spine", "chest", "neck", "head"];
const _q = new Quaternion();
const _m = new Quaternion();
const _e = new Euler();
let mean: Map<JointName, Quaternion> | null = null;
/** The sat capture's mean turn of each joint (over its loop): its life is how far it is from it. */
function meanOf(): Map<JointName, Quaternion> | null {
  if (mean) return mean;
  const first = at("sat", 0);
  if (!first) return null;
  const dur = 3;
  const out = new Map<JointName, Quaternion>();
  for (const j of LIFE) {
    const acc = new Quaternion(0, 0, 0, 0);
    for (let t = 0; t < dur; t += 0.05) {
      const e = at("sat", t)?.pose[j] ?? [0, 0, 0];
      _q.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ"));
      const s = acc.x * _q.x + acc.y * _q.y + acc.z * _q.z + acc.w * _q.w < 0 ? -1 : 1;
      acc.set(acc.x + _q.x * s, acc.y + _q.y * s, acc.z + _q.z * s, acc.w + _q.w * s);
    }
    out.set(j, acc.normalize());
  }
  mean = out;
  return out;
}

/** A sat person's life laid over `pose` (in place): each joint turned as far as the sat capture is from its mean at
 *  `t` (her seed's own part of it), times `w` per joint. */
export function satLife(pose: Pose, t: number, seed: number, w: Partial<Record<JointName, number>>): Pose {
  const M = meanOf();
  const s = at("sat", t + seed * 1.37);
  if (!M || !s) return pose;
  for (const j of LIFE) {
    const k = w[j] ?? 0;
    if (k <= 0) continue;
    const e = s.pose[j] ?? [0, 0, 0];
    // (the change: now × mean⁻¹, scaled toward none by its weight, then before today's turn — the parent's frame)
    _q.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")).multiply(_m.copy(M.get(j) as Quaternion).invert());
    _q.slerp(_m.identity(), 1 - Math.min(1, k));
    const o = pose[j] ?? [0, 0, 0];
    _q.multiply(_m.setFromEuler(_e.set(o[0], o[1], o[2], "XYZ")));
    _e.setFromQuaternion(_q, "XYZ");
    pose[j] = [_e.x, _e.y, _e.z];
  }
  return pose;
}

/** Sat in a vehicle (as car3): today's seat fit — the hips onto it, the back to its back, each foot where it goes —
 *  with a sat person's life over it (a driver's head kept on the road). */
export function car3(f: CarFit, t: number, seed: number): Act {
  const old = K.car3(f, t, seed);
  const driver = !f.lap;
  const pose = satLife({ ...old.pose }, t, seed, {
    spine: 0.6,
    chest: 0.6,
    neck: driver ? 0.35 : 0.8,
    head: driver ? 0.25 : 0.8,
  });
  return { ...old, pose };
}

/** A bike's rider's life over plan 101's (`riderAct`'s act): the trunk and head as a sat person's, less the harder
 *  she's riding or standing on the pedals. */
export function riderLife(act: Act, t: number, seed: number, effort: number): Act {
  const k = Math.max(0, 1 - effort);
  return {
    ...act,
    pose: satLife({ ...act.pose }, t, seed, { spine: 0.4 * k, chest: 0.4 * k, neck: 0.5 * k, head: 0.5 * k }),
  };
}
