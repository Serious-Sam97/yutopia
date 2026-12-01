// Plan 137 phase 6 — Flowmotion and the climbs on the new runtime (F7a: kept superhuman, its own clips). No free
// capture has a wall run, a grind or a pole swing, so each is made here from the captured clips and a few key poses:
//   - running along a wall (wallside): the captured run, the whole body rolled ~63° off the wall it runs on, its feet
//     on the wall's face;
//   - running up a wall (wallrun): the captured run at the core's climbing speed, its feet carried up in front onto the
//     wall and their soles turned to it, the trunk into the wall;
//   - a rail (grind): 100STYLE's Balance style's stand, a little crouched;
//   - a ledge hang, the climb up onto its top, a mantle onto a chest-high top, the sprint's slide, a pole swing: key
//     poses (the rig's own angles) blended in time, the hands put on the edge or the pole (`PersonModel.handsTo`);
//   - the flow jump's spin, the double jump's flip: the standing jump's tuck turned a whole turn; the air dash: the
//     running jump's flight laid forward.
// Her space: x her left, y up from the capsule's feet, z ahead. Out: the pose, the hips' lift, each foot's ankle (by the
// pose's own joints on the man's rig — the legs solved to them on the body as ever), which feet are down, each foot's
// tilt, the hands' targets.
import { Euler, Quaternion, Vector3 } from "three";
import { HIP_H, SHIN, THIGH } from "../moves";
import type { JointName, Pose } from "../rig";
import { eulerOf } from "./euler";
import { type MocapPack, sampleClip } from "./mocap";

export interface FlowIn {
  kind: string;
  /** s into it — a climb's, a mantle's, a slide's, a spin's, a flip's, a dash's: how far through (0…1) */
  t: number;
  /** the wall's or pole's side (1 her left, −1 her right) */
  side?: number;
  /** a run's speed along or up the wall (m/s) */
  speed?: number;
  /** an edge's top over her feet (m): a hang's, a climb's, a mantle's */
  top?: number;
  /** a pole's distance from her (m) */
  r?: number;
  /** (phase 7: a swim's, `swim:<mode>`) the climb or dive under water (rad, + up), the surface over her feet (m) */
  pitch?: number;
  sea?: number;
}
export interface FlowHand {
  at: [number, number, number];
  w: number;
  palm?: [number, number, number];
}
export interface FlowPose {
  pose: Pose;
  lift: [number, number, number];
  feet: number[];
  down: [number, number];
  tilt: [Quaternion, Quaternion];
  hands: { L?: FlowHand; R?: FlowHand } | null;
}

const _e = new Euler();
const _q = new Quaternion();
const _q2 = new Quaternion();
const _v = new Vector3();
const qOf = (e: number[] | undefined, out: Quaternion) =>
  out.setFromEuler(_e.set(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0, "XYZ"));
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (x: number) => {
  const u = clamp(x, 0, 1);
  return u * u * (3 - 2 * u);
};

/** A key pose: the rig's joints' Euler angles (three.js XYZ, under their parents; unturned the arms hang and the legs
 *  stand) and the hips' lift. The rig's ways: a thigh or a shoulder forward is −x, a knee or an elbow bent is +x / −x,
 *  the spine forward +x. */
interface Key {
  p: Partial<Record<JointName, [number, number, number]>>;
  lift: [number, number, number];
}
function blendKeys(a: Key, b: Key, u: number): Key {
  const p: Key["p"] = {};
  const names = new Set([...Object.keys(a.p), ...Object.keys(b.p)]) as Set<JointName>;
  for (const j of names) {
    qOf(a.p[j], _q).slerp(qOf(b.p[j], _q2), u);
    eulerOf(_q, _e);
    p[j] = [_e.x, _e.y, _e.z];
  }
  return { p, lift: [0, 1, 2].map((k) => a.lift[k] + (b.lift[k] - a.lift[k]) * u) as [number, number, number] };
}
/** Keys at times (0…1), played through by `t`, each span eased. */
function track(keys: [number, Key][], t: number): Key {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++)
    if (t <= keys[i][0])
      return blendKeys(keys[i - 1][1], keys[i][1], smooth((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
  return keys[keys.length - 1][1];
}

// ── the key poses (the hips' rest is the man's: 0.966 m over his feet)
const REST_Y = 0.966;
const at = (y: number): [number, number, number] => [0, y - REST_Y, 0];
// a ledge hang: hands up on the edge, knees bent and the feet against the wall under it, the trunk to the wall
const HANG: Key = {
  p: {
    spine: [0.12, 0, 0],
    chest: [0.08, 0, 0],
    head: [-0.25, 0, 0],
    shoulderL: [-2.85, 0, 0.1],
    shoulderR: [-2.85, 0, -0.1],
    elbowL: [-0.2, 0, 0],
    elbowR: [-0.2, 0, 0],
    thighL: [-0.9, 0, 0.05],
    thighR: [-0.75, 0, -0.05],
    kneeL: [1.5, 0, 0],
    kneeR: [1.35, 0, 0],
    ankleL: [0.2, 0, 0],
    ankleR: [0.25, 0, 0],
  },
  lift: at(0.4),
};
// pulled up over the edge: the chest at the hands, the arms pushing down, the left knee up to the top
const PULL: Key = {
  p: {
    spine: [0.55, 0, 0],
    chest: [0.35, 0, 0],
    head: [-0.35, 0, 0],
    shoulderL: [-0.75, 0, 0.25],
    shoulderR: [-0.75, 0, -0.25],
    elbowL: [-1.1, 0, 0],
    elbowR: [-1.1, 0, 0],
    thighL: [-1.7, 0, 0.1],
    thighR: [-0.25, 0, -0.05],
    kneeL: [2.2, 0, 0],
    kneeR: [0.8, 0, 0],
    ankleL: [-0.2, 0, 0],
    ankleR: [0.4, 0, 0],
  },
  lift: at(0.55),
};
// crouched on the top: both knees bent under her, a hand down on it
const ON_TOP: Key = {
  p: {
    spine: [0.5, 0, 0],
    chest: [0.25, 0, 0],
    head: [-0.3, 0, 0],
    shoulderL: [-0.6, 0, 0.15],
    shoulderR: [-0.35, 0, -0.15],
    elbowL: [-0.35, 0, 0],
    elbowR: [-0.5, 0, 0],
    thighL: [-1.3, 0, 0.12],
    thighR: [-1.0, 0, -0.12],
    kneeL: [2.1, 0, 0],
    kneeR: [1.9, 0, 0],
    ankleL: [-0.55, 0, 0],
    ankleR: [-0.5, 0, 0],
  },
  lift: at(0.58),
};
// standing reaching up to a chest-high top before a mantle
const REACH: Key = {
  p: {
    spine: [0.05, 0, 0],
    head: [-0.25, 0, 0],
    shoulderL: [-2.2, 0, 0.15],
    shoulderR: [-2.2, 0, -0.15],
    elbowL: [-0.35, 0, 0],
    elbowR: [-0.35, 0, 0],
    thighL: [-0.25, 0, 0],
    thighR: [-0.1, 0, 0],
    kneeL: [0.55, 0, 0],
    kneeR: [0.45, 0, 0],
    ankleL: [-0.25, 0, 0],
    ankleR: [-0.3, 0, 0],
  },
  lift: at(0.88),
};
// the sprint's slide: low on the hip, the left leg out ahead straight, the right tucked under, leant back, a hand down
const SLIDE: Key = {
  p: {
    hips: [-0.55, 0, 0.12],
    spine: [0.15, 0, -0.05],
    chest: [0.2, 0, 0],
    head: [0.15, 0, 0],
    shoulderL: [0.35, 0, 0.55],
    shoulderR: [-0.9, 0, -0.35],
    elbowL: [-0.15, 0, 0],
    elbowR: [-0.9, 0, 0],
    thighL: [-1.0, 0, 0.05],
    thighR: [-0.25, 0, -0.1],
    kneeL: [0.15, 0, 0],
    kneeR: [1.95, 0, 0],
    ankleL: [0.35, 0, 0],
    ankleR: [0.2, 0, 0],
  },
  lift: [0, -0.58, -0.15],
};
// a pole swing: both hands on the pole beside her, leant out from it, legs together trailing
const SWING: Key = {
  p: {
    spine: [0.05, 0, 0],
    head: [-0.1, 0, 0],
    shoulderL: [-1.4, 0, 0.9],
    shoulderR: [-1.55, 0, 0.6],
    elbowL: [-0.35, 0, 0],
    elbowR: [-0.6, 0, 0],
    thighL: [-0.35, 0, -0.05],
    thighR: [-0.3, 0, 0.05],
    kneeL: [0.45, 0, 0],
    kneeR: [0.6, 0, 0],
    ankleL: [0.35, 0, 0],
    ankleR: [0.35, 0, 0],
  },
  lift: at(0.95),
};

/** A key as a pose over a base (its joints taken, the rest the base's — the standing idle's, fingers and all, when
 *  none is given). */
let neutral: Pose | null = null;
let neutralOf: MocapPack | null = null;
function onBase(k: Key, base: Pose | null, P?: MocapPack): Pose {
  if (!base && P && (neutralOf !== P || !neutral)) {
    neutral = P.clips.idle ? sampleClip(P, P.clips.idle, 0).pose : {};
    neutralOf = P;
  }
  const out: Pose = { ...(base ?? neutral ?? {}) };
  for (const [j, e] of Object.entries(k.p) as [JointName, [number, number, number]][]) out[j] = e;
  return out;
}
/** Each foot's ankle (her space) by the pose's own joints on the man's rig (`pack.rig`: his rest hips, thigh joints). */
export function feetOf(P: MocapPack, pose: Pose, lift: [number, number, number]): number[] {
  const rh = P.rig?.hips ?? [0, REST_Y, -0.083];
  const out: number[] = [];
  const qh = qOf(pose.hips, new Quaternion());
  for (const S of ["L", "R"] as const) {
    const th = (S === "L" ? P.rig?.thighL : P.rig?.thighR) ?? [S === "L" ? 0.127 : -0.128, 0.0045, 0.114];
    const drop = HIP_H - (rh[1] + th[1]);
    const T = _v
      .set(th[0], th[1], th[2])
      .applyQuaternion(qh)
      .add(new Vector3(rh[0] + lift[0], rh[1] + lift[1] + drop, rh[2] + lift[2]));
    const qt = qh.clone().multiply(qOf(pose[`thigh${S}`], _q));
    const K = new Vector3(0, -THIGH, 0).applyQuaternion(qt).add(T);
    const qk = qt.multiply(qOf(pose[`knee${S}`], _q));
    const A = new Vector3(0, -SHIN, 0).applyQuaternion(qk).add(K);
    out.push(A.x, A.y, A.z);
  }
  return out;
}

/** The whole figure turned by `R` about a point (her space) — the hips, their place, the feet — then moved by `d`. */
function turnFigure(
  pose: Pose,
  lift: [number, number, number],
  feet: number[],
  P: MocapPack,
  R: Quaternion,
  pivot: Vector3,
  d: Vector3,
): [number, number, number] {
  const rh = P.rig?.hips ?? [0, REST_Y, -0.083];
  const h = qOf(pose.hips, new Quaternion()).premultiply(R);
  eulerOf(h, _e);
  pose.hips = [_e.x, _e.y, _e.z];
  const hp = new Vector3(rh[0] + lift[0], rh[1] + lift[1], rh[2] + lift[2])
    .sub(pivot)
    .applyQuaternion(R)
    .add(pivot)
    .add(d);
  for (const k of [0, 3]) {
    const f = new Vector3(feet[k], feet[k + 1], feet[k + 2]).sub(pivot).applyQuaternion(R).add(pivot).add(d);
    feet[k] = f.x;
    feet[k + 1] = f.y;
    feet[k + 2] = f.z;
  }
  return [hp.x - rh[0], hp.y - rh[1], hp.z - rh[2]];
}

const ID = () => [new Quaternion(), new Quaternion()] as [Quaternion, Quaternion];
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** Flowmotion's moves and the climbs, the slide, the dash, the spin and the flip, posed — or null for one it hasn't. */
export function flowPose(P: MocapPack, f: FlowIn): FlowPose | null {
  const side = f.side ?? 1;
  const loop = (id: string, speed: number, t: number) => {
    const c = P.clips[id];
    if (!c) return null;
    const rate = speed / Math.max(0.3, c.speed ?? 1);
    return sampleClip(P, c, ((t * rate) % c.dur) + c.dur);
  };
  const apexOf = (id: string) => {
    const c = P.clips[id];
    if (!c) return null;
    let best = 0;
    for (let i = 0; i < c.n; i++) if (c.lift[i * 3 + 1] > c.lift[best * 3 + 1]) best = i;
    return sampleClip(P, c, best / 60);
  };
  switch (f.kind) {
    case "wallside": {
      // (the run rolled off the wall it's on: its feet on the wall's face, her down toward it)
      const s = loop("run104", Math.max(2, f.speed ?? 4), f.t);
      if (!s?.feet) return null;
      const pose = { ...s.pose };
      const feet = [...s.feet];
      const lift = turnFigure(
        pose,
        s.lift,
        feet,
        P,
        new Quaternion().setFromAxisAngle(Z, side * 1.1),
        new Vector3(),
        new Vector3(side * 0.42, 0.25, 0),
      );
      return { pose, lift, feet, down: s.down, tilt: ID(), hands: null };
    }
    case "wallrun": {
      // (the run up the wall: the feet carried up in front onto it, their soles turned to it, the trunk into it)
      const s = loop("run104", Math.max(2, f.speed ?? 5), f.t);
      if (!s?.feet) return null;
      const pose = { ...s.pose };
      const rh = P.rig?.hips ?? [0, REST_Y, -0.083];
      const hip = new Vector3(rh[0] + s.lift[0], rh[1] + s.lift[1] - 0.05, rh[2] + s.lift[2]);
      const R = new Quaternion().setFromAxisAngle(X, -1.05);
      const feet = [...s.feet];
      for (const k of [0, 3]) {
        const v = new Vector3(feet[k], feet[k + 1], feet[k + 2])
          .sub(hip)
          .multiplyScalar(0.8)
          .applyQuaternion(R)
          .add(hip);
        feet[k] = v.x;
        feet[k + 1] = v.y;
        feet[k + 2] = v.z;
      }
      const sp = qOf(pose.spine, new Quaternion()).multiply(_q.setFromAxisAngle(X, 0.3));
      eulerOf(sp, _e);
      pose.spine = [_e.x, _e.y, _e.z];
      return { pose, lift: s.lift, feet, down: s.down, tilt: [R.clone(), R.clone()], hands: null };
    }
    case "grind": {
      const c = P.clips.grind;
      if (!c) return null;
      const s = sampleClip(P, c, f.t % c.dur);
      if (!s.feet) return null;
      // (a little crouched: the rail moving under her)
      const lift: [number, number, number] = [s.lift[0], s.lift[1] - 0.07, s.lift[2]];
      const feet = [...s.feet];
      return { pose: s.pose, lift, feet, down: [3, 3], tilt: ID(), hands: null };
    }
    case "hang": {
      const top = f.top ?? 1.45;
      // (a slow sway on her arms)
      const k = blendKeys(HANG, HANG, 0);
      k.p.hips = [0.06 * Math.sin(f.t * 2.2), 0, 0.04 * Math.sin(f.t * 1.3)];
      const lift: [number, number, number] = [0, top - 1.05 - REST_Y, -0.05];
      const pose = onBase(k, null, P);
      return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: edgeHands(top, 0.22, 1) };
    }
    case "climb":
    case "mantle": {
      // (up from a hang or standing, by how far through: over the edge, a knee on it, crouched on top; the capsule's
      // feet rise to the top under her the while — the hands on the edge till she's over it)
      const t = clamp(f.t, 0, 1);
      const top = f.top ?? 0;
      const k =
        f.kind === "climb"
          ? track(
              [
                [0, HANG],
                [0.55, PULL],
                [1, ON_TOP],
              ],
              t,
            )
          : track(
              [
                [0, REACH],
                [0.35, HANG],
                [0.7, PULL],
                [1, ON_TOP],
              ],
              t,
            );
      // (the hips kept up to the edge where the hands hold it)
      if (top > 0.05) k.lift[1] = Math.max(k.lift[1], Math.min(top - 1.05, top - 0.35) - REST_Y);
      const pose = onBase(k, null, P);
      const lift = k.lift;
      const w = 1 - smooth((t - 0.75) / 0.25);
      return {
        pose,
        lift,
        feet: feetOf(P, pose, lift),
        down: t > 0.92 ? [3, 3] : [0, 0],
        tilt: ID(),
        hands: edgeHands(Math.max(0, top), 0.22, w),
      };
    }
    case "slide": {
      // (phase 15, the user's: Mixamo's running slide when it's in — down into it, along, up and running — over the
      // slide's own time; the keyed one otherwise)
      if (P.clips.slidemx) {
        const c = P.clips.slidemx;
        const s = sampleClip(P, c, SLIDE_FROM + clamp(f.t, 0, 1) * (SLIDE_TO - SLIDE_FROM));
        const pose = { ...s.pose };
        // (its feet slide — none held, none set flat on the ground: held and grounded, the lead leg stretched along
        // the floor was folded up under the low hips)
        // (the clip's own ankles, as its raw play has them: worked out from its leg's turns on our rig, the deep slide's
        // knees folded)
        return { pose, lift: s.lift, feet: s.feet ?? feetOf(P, pose, s.lift), down: [0, 0], tilt: ID(), hands: null };
      }
      // (down into it, along on the hip, up out of it)
      const t = clamp(f.t, 0, 1);
      const run = loop("run104", 3.6, 0.1);
      const base: Key = { p: (run?.pose ?? {}) as Key["p"], lift: run?.lift ?? [0, 0, 0] };
      const k =
        t < 0.3
          ? blendKeys(base, SLIDE, smooth(t / 0.3))
          : t > 0.8
            ? blendKeys(SLIDE, ON_TOP, smooth((t - 0.8) / 0.2))
            : SLIDE;
      const pose = onBase(k, null, P);
      return { pose, lift: k.lift, feet: feetOf(P, pose, k.lift), down: [1, 3], tilt: ID(), hands: null };
    }
    case "swing": {
      const r = f.r ?? 0.4;
      const pose = onBase(SWING, null, P);
      // (leant out from the pole: her top away from it)
      const h = qOf(pose.hips, new Quaternion()).premultiply(_q.setFromAxisAngle(Z, -side * 0.45));
      eulerOf(h, _e);
      pose.hips = [_e.x, _e.y, _e.z];
      if (side < 0) mirrorPose(pose);
      const lift = SWING.lift;
      return {
        pose,
        lift,
        feet: feetOf(P, pose, lift),
        down: [0, 0],
        tilt: ID(),
        hands: { L: { at: [side * r, 1.45, 0.03], w: 1 }, R: { at: [side * r, 1.28, -0.02], w: 1 } },
      };
    }
    case "spin":
    case "flip": {
      // (phase 15, the user's: the double jump Mixamo's captured front somersault — the arms and the tuck its own —
      // when it's in; the procedural turn otherwise)
      if (f.kind === "flip" && P.clips.flipfront) return flipFront(P, f);
      // (the standing jump's tuck turned a whole turn — round her up for a flow jump's spin, over forward for the
      // double jump's flip — about her hips)
      const s = apexOf("jumpup");
      if (!s?.feet) return null;
      const pose = { ...s.pose };
      // (the hips where a tucked body's are over its feet — the capture's own rise left out: the core carries her up)
      const tuck: [number, number, number] = [s.lift[0], -0.14, s.lift[2]];
      // (the knees drawn up further into the tuck through its middle)
      const deep = Math.sin(Math.PI * clamp(f.t, 0, 1));
      for (const S of ["L", "R"] as const) {
        const th = qOf(pose[`thigh${S}`], new Quaternion()).multiply(_q.setFromAxisAngle(X, -0.9 * deep));
        eulerOf(th, _e);
        pose[`thigh${S}`] = [_e.x, _e.y, _e.z];
        const kn = qOf(pose[`knee${S}`], new Quaternion()).multiply(_q.setFromAxisAngle(X, 0.9 * deep));
        eulerOf(kn, _e);
        pose[`knee${S}`] = [_e.x, _e.y, _e.z];
      }
      const legs = feetOf(P, pose, tuck);
      const rh = P.rig?.hips ?? [0, REST_Y, -0.083];
      const pivot = new Vector3(rh[0] + tuck[0], rh[1] + tuck[1], rh[2] + tuck[2]);
      const a = 2 * Math.PI * smooth(f.t);
      const R = new Quaternion().setFromAxisAngle(f.kind === "spin" ? Y : X, a);
      const lift = turnFigure(pose, tuck, legs, P, R, pivot, new Vector3());
      return { pose, lift, feet: legs, down: [0, 0], tilt: ID(), hands: null };
    }
    case "adash": {
      // (the running jump's flight laid forward into the dash, the arms swept back)
      const c = P.clips.jumprun;
      if (!c) return null;
      const s = apexOf("jumprun");
      if (!s) return null;
      const pose = {
        ...s.pose,
        shoulderL: [0.7, 0, 0.25],
        shoulderR: [0.7, 0, -0.25],
        elbowL: [-0.2, 0, 0],
        elbowR: [-0.2, 0, 0],
      } as Pose;
      const l0: [number, number, number] = [s.lift[0], -0.08, s.lift[2]];
      const legs = feetOf(P, pose, l0);
      const rh = P.rig?.hips ?? [0, REST_Y, -0.083];
      const pivot = new Vector3(rh[0] + l0[0], rh[1] + l0[1], rh[2] + l0[2]);
      const lift = turnFigure(
        pose,
        l0,
        legs,
        P,
        new Quaternion().setFromAxisAngle(X, 0.55 * Math.sin(Math.PI * clamp(f.t, 0, 1))),
        pivot,
        new Vector3(),
      );
      return { pose, lift, feet: legs, down: [0, 0], tilt: ID(), hands: null };
    }
  }
  return null;
}

/** Both hands up on an edge `top` over her feet, `w` of the way. */
function edgeHands(top: number, half: number, w: number): FlowPose["hands"] {
  if (w < 1e-3) return null;
  return {
    L: { at: [half, top, 0.28], w, palm: [0, -1, 0] },
    R: { at: [-half, top, 0.28], w, palm: [0, -1, 0] },
  };
}

/** A pose's left and right swapped (the body's left–right mirror: x, −y, −z). */
function mirrorPose(pose: Pose) {
  const out: Pose = {};
  for (const [j, e] of Object.entries(pose) as [JointName, [number, number, number]][]) {
    const o = (j.endsWith("L") ? `${j.slice(0, -1)}R` : j.endsWith("R") ? `${j.slice(0, -1)}L` : j) as JointName;
    out[o] = [e[0], -e[1], -e[2]];
  }
  for (const k of Object.keys(pose) as JointName[]) delete pose[k];
  Object.assign(pose, out);
}

/** (phase 15) Mixamo's "Front Flip" (tools/art/anim/clips.py `flipfront`): from its take-off to its touchdown over
 *  `f.t` 0…1, its whole body as captured — the somersault in the hips, the arms, the tuck — its own rise taken out
 *  (a parabola through its take-off, top and touchdown: the core carries her up and down), its feet off the ground. */
const FLIP = { take: 0.05, land: 0.86 };
/** (phase 15) the running slide (cut from 0.12 s: its run-in's last step flicked a toe) played from its start to here
 *  (its last frames ran on from the slide) */
const SLIDE_FROM = 0;
const SLIDE_TO = 1.33;
let flipArc: { a: number; b: number; c: number } | null = null;
function flipFront(P: MocapPack, f: FlowIn): FlowPose | null {
  const c = P.clips.flipfront;
  if (!c) return null;
  if (!flipArc) {
    // (the hips' rise through the flight: take-off, the highest, touchdown — a parabola through them)
    const y = (t: number) => sampleClip(P, c, t).lift[1];
    let top = FLIP.take;
    for (let t = FLIP.take; t <= FLIP.land; t += 1 / 60) if (y(t) > y(top)) top = t;
    const [t0, t1, t2] = [FLIP.take, top, FLIP.land];
    const [y0, y1, y2] = [y(t0), y(t1), y(t2)];
    // (y = a t² + b t + c through the three)
    const d = (t0 - t1) * (t0 - t2) * (t1 - t2);
    const a = (t2 * (y1 - y0) + t1 * (y0 - y2) + t0 * (y2 - y1)) / d;
    const b = (t2 * t2 * (y0 - y1) + t1 * t1 * (y2 - y0) + t0 * t0 * (y1 - y2)) / d;
    flipArc = { a, b, c: y0 - a * t0 * t0 - b * t0 };
  }
  const t = FLIP.take + clamp(f.t, 0, 1) * (FLIP.land - FLIP.take);
  const s = sampleClip(P, c, t);
  const arc = flipArc.a * t * t + flipArc.b * t + flipArc.c;
  const lift: [number, number, number] = [s.lift[0], s.lift[1] - arc, s.lift[2]];
  const pose = { ...s.pose };
  return { pose, lift, feet: feetOf(P, pose, lift), down: [0, 0], tilt: ID(), hands: null };
}
