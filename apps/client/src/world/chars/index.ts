// The 3D people chunk (docs/plan/22-people-3d.md): loaded on demand, like the
// pets. Marks the chunk for `pnpm budget`.
export const CHARS_CHUNK = "yutopia-chars";

export { RATE, Stepper, stepEvery } from "./anim/rate";
export { anim137 } from "./anim/switch";
export { bake } from "./bake";
export { buildPerson } from "./build";
export { INK, inkMaterial, inkResolution } from "./ink";
export type { Anchor } from "./kit";
export { type LifeHost, lifeFilesIn, nameSeed, setLifeHost } from "./life";
export {
  actsNow,
  airNow,
  heroNow,
  jumpNowOf,
  type LocoIn,
  Locomotion,
  lifeNow,
  loadHero,
  localVel,
  nightNow,
  swimNow,
  verbIn,
  verbT,
  w137Now,
} from "./locomotion";
export { bodyMaterial, CharFactory, celShade, legShade, lookKey, PersonModel, type Reach } from "./model";
export { blend, CONTACT, carPose, jumpPose, Motion3, type MotionIn, type MotionOut, STRIDE, walkPose } from "./motion";
export {
  ANKLE,
  aimPose,
  BACK_STRIDE,
  backpedalPose,
  crawlPose,
  crouchPose,
  crouchWalkPose,
  deathPose,
  FALL_LEN,
  type FlowPoseIn,
  type FlowPoseKind,
  fellPose,
  flowPose,
  HIP_H,
  kneelPose,
  landPose,
  lurkPose,
  type Moved,
  runPose,
  runStride,
  type ShadeKind,
  SNEAK_STRIDE,
  STRAFE_STRIDE,
  shadePose,
  spinPose,
  strafePose,
  VERB_LEN,
  type Verb,
  verbPose,
  verbRoot,
} from "./moves";
export { BASE, LODS, type Lod, type Params, paramsFor } from "./params";
export { type PictureMotion, pictures, verbAt } from "./picture";
export {
  buildPad,
  buildProp,
  gripLine,
  gripPlace,
  HELD_SHAPE,
  heldDistance,
  inHand,
  keepUpright,
  type PropKind,
  pointAlong,
} from "./props";
export { HANDS, type HandShape, handPose, JOINTS, type JointName, type Pose, REST } from "./rig";
