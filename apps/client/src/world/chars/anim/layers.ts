// Plan 137 phase 1 — layers over the base (F2a): GTA's upper-body acts (the phone while walking, a carried box) and
// small additive moves (a breath, a flinch) laid on what the graph plays, each through a bone mask — a weight per
// joint, so an arm can take a layer while the legs keep the walk.
//   override: the joint turned toward the layer's own, by weight × mask;
//   additive: the layer's difference from its reference pose added on top, by weight × mask.
// The guns keep theirs (Locomotion's aim, reload, kick: laid after the base, as today) — weapons aren't redone.
import { Euler, Quaternion } from "three";
import { JOINTS, type JointName, type Pose } from "../rig";
import { eulerOf } from "./euler";

export type Mask = Partial<Record<JointName, number>>;
export interface Layer {
  pose: Pose;
  weight: number;
  mask?: Mask;
  /** additive: the layer's difference from `ref` (its own neutral) is what's added */
  additive?: { ref: Pose };
}

const arm = (S: "L" | "R"): Mask => ({
  [`shoulder${S}`]: 1,
  [`elbow${S}`]: 1,
  [`wrist${S}`]: 1,
  [`fingers${S}`]: 1,
  [`index${S}`]: 1,
  [`thumb${S}`]: 1,
});
/** The masks the acts use: the trunk up (the spine's half, so the hips' sway still reaches it), each arm, the head. */
export const MASKS = {
  armL: arm("L"),
  armR: arm("R"),
  arms: { ...arm("L"), ...arm("R") },
  head: { neck: 1, head: 1 },
  upper: { spine: 0.5, chest: 1, neck: 1, head: 1, ...arm("L"), ...arm("R") },
} satisfies Record<string, Mask>;

const _e = new Euler();
const _a = new Quaternion();
const _b = new Quaternion();
const _r = new Quaternion();
const I = new Quaternion();
const q = (e: [number, number, number] | undefined, out: Quaternion) =>
  e ? out.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")) : out.identity();

/** The base with each layer laid on in order (a new pose; the base untouched). */
export function applyLayers(base: Pose, layers: Layer[]): Pose {
  const out: Pose = { ...base };
  for (const L of layers) {
    if (L.weight <= 0) continue;
    for (const j of JOINTS) {
      const m = L.mask ? (L.mask[j] ?? 0) : 1;
      const w = L.weight * m;
      if (w <= 0 || !(j in L.pose)) continue;
      q(out[j], _a);
      if (L.additive) {
        // (the layer's turn off its own neutral, scaled, then on top of what's there)
        q(L.pose[j], _b).premultiply(q(L.additive.ref[j], _r).invert());
        _r.copy(I).slerp(_b, Math.min(1, w));
        _a.multiply(_r);
      } else _a.slerp(q(L.pose[j], _b), Math.min(1, w));
      eulerOf(_a, _e);
      out[j] = [_e.x, _e.y, _e.z];
    }
  }
  return out;
}
