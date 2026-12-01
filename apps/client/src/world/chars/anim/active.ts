// Plan 137 phase 8 — the unplanned (F5a): the active ragdoll. A body knocked over isn't limp — GTA's (Euphoria's) fights
// for its balance a moment, puts its arms out the way it falls (its hands to its head when it's hit hard), takes the
// ground, writhes as much as it's hurt, then lies as a get-up begins and gets up from there. Here each of the ragdoll's
// joints has a motor (shared physics `driveRagdoll`) pulled toward a pose made for the moment, as hard as the moment
// wants; while it fights for its balance a hand holds its hips and chest up (`steer`), letting go as it goes over.
//
// The states: balance → fall → down → writhe → settle → up (the graph's get-up, from the root put where its first frame
// lies). A push she takes on her feet isn't this — it's the graph's stagger (`GraphIn.push`).
import type { PhysicsWorld } from "@yutopia/shared/physics";
import { Euler, Quaternion, Vector3 } from "three";
import type { PersonModel } from "../model";
import type { Moved } from "../moves";
import type { Euler3, JointName, Pose } from "../rig";
import { GETUP, type LieSide } from "./graph";
import { type MocapPack, sampleClip } from "./mocap";
import { RAG_BONES, RagdollRig } from "./rag";

export type RagState = "balance" | "fall" | "down" | "writhe" | "settle";

/** How she's knocked over. */
export interface Knock {
  /** the body's speed as it goes (m/s, the scene's) */
  vel: [number, number, number];
  /** a blow to a part (`RAG_BONES`' index: 0 the hips, 2 the chest, 3 the head) as an impulse (N·s, the scene's) */
  hit?: { part: number; impulse: [number, number, number] };
  /** stood when it came: she fights for her balance a moment first */
  upright?: boolean;
  /** hit by a car (or as hard): her hands to her head, hurt the longer */
  car?: boolean;
}

export interface RagOut {
  /** the body to show (its pose off the root, the hips' lift) */
  m: Moved;
  state: RagState;
  /** the root (the scene's) under her hips while she's down */
  root: { x: number; y: number; z: number; yaw: number };
  /** lain still: get up — how she lies, the get-up's mirror, and the root put where its first frame lies (`m` read
   *  off it: what the graph blends from) */
  up?: { side: LieSide; mirror: boolean; root: { x: number; y: number; z: number; yaw: number } };
}

// (the parts: 0 hips, 1 spine, 2 chest, 3 neck, 4 shoulderL, 5 elbowL, 6 shoulderR, 7 elbowR, 8 thighL, 9 kneeL,
// 10 thighR, 11 kneeR, 12 ankleL, 13 ankleR)
const HIPS = 0;
const CHEST = 2;
const HEAD = 3;
/** each part's strength (0…1) from the groups': the trunk, the neck, the arms, the legs */
function strength(trunk: number, neck: number, arms: number, legs: number, out = new Float32Array(14)) {
  out.set([0, trunk, trunk, neck, arms, arms, arms, arms, legs, legs, legs, legs, legs * 0.8, legs * 0.8]);
  return out;
}
/** how much she weighs (kg, the parts': rag.ts) */
const MASS = 72;
const G = 9.81;

// ── the poses its motors pull toward (each joint off its parent's, the rig's: thighs and shoulders forward with x < 0,
// knees bent x > 0, elbows bent x < 0, the trunk forward x > 0, the neck chin-down x > 0; a left limb out z > 0)
const e = (x = 0, y = 0, z = 0): Euler3 => [x, y, z];
/** going over forward: hands out ahead to take it, the head up out of the way */
const FRONT: Pose = {
  spine: e(-0.15),
  chest: e(-0.1),
  neck: e(-0.35),
  shoulderL: e(-1.3, 0, 0.3),
  shoulderR: e(-1.3, 0, -0.3),
  elbowL: e(-0.3),
  elbowR: e(-0.3),
  wristL: e(-0.5),
  wristR: e(-0.5),
  thighL: e(-0.3, 0, 0.08),
  thighR: e(-0.05, 0, -0.08),
  kneeL: e(0.6),
  kneeR: e(0.25),
  ankleL: e(0.3),
  ankleR: e(0.3),
};
/** going over backward: the chin tucked, curled, the hands back and out to the ground, the knees up */
const BACK: Pose = {
  spine: e(0.35),
  chest: e(0.25),
  neck: e(0.5),
  shoulderL: e(0.55, 0, 0.75),
  shoulderR: e(0.55, 0, -0.75),
  elbowL: e(-0.45),
  elbowR: e(-0.45),
  thighL: e(-0.95, 0, 0.15),
  thighR: e(-0.8, 0, -0.15),
  kneeL: e(1.15),
  kneeR: e(1.0),
  ankleL: e(0.1),
  ankleR: e(0.1),
};
/** going over to her left (`s` 1) or right (−1): that arm out to the ground, the other across her, her head away */
function side(s: 1 | -1): Pose {
  const near: [JointName, JointName] = s > 0 ? ["shoulderL", "elbowL"] : ["shoulderR", "elbowR"];
  const far: [JointName, JointName] = s > 0 ? ["shoulderR", "elbowR"] : ["shoulderL", "elbowL"];
  return {
    spine: e(0.15, 0, -s * 0.15),
    chest: e(0.1, 0, -s * 0.1),
    neck: e(0.2, 0, -s * 0.35),
    [near[0]]: e(-0.35, 0, s * 1.35),
    [near[1]]: e(-0.2),
    [far[0]]: e(-1.0, 0, s * 0.2),
    [far[1]]: e(-1.5),
    thighL: e(-0.5, 0, 0.1),
    thighR: e(-0.5, 0, -0.1),
    kneeL: e(0.7),
    kneeR: e(0.7),
    ankleL: e(0.2),
    ankleR: e(0.2),
  };
}
const LEFT = side(1);
const RIGHT = side(-1);
/** hit hard (a car): curled, both hands over her head */
const GUARD: Pose = {
  spine: e(0.45),
  chest: e(0.3),
  neck: e(0.55),
  shoulderL: e(-2.3, 0, 0.55),
  shoulderR: e(-2.3, 0, -0.55),
  elbowL: e(-2.25),
  elbowR: e(-2.25),
  thighL: e(-1.15, 0, 0.12),
  thighR: e(-1.15, 0, -0.12),
  kneeL: e(1.6),
  kneeR: e(1.6),
  ankleL: e(0.3),
  ankleR: e(0.3),
};
/** fighting for her balance at `t` (s), going over that way (her space: ahead, to her left): arms flung out and
 *  wheeling, short quick steps under her the way she's going */
function teeter(t: number, ahead: number, left: number): Pose {
  const step = Math.sin(2 * Math.PI * 2.2 * t);
  const leg = (s: number) => {
    const up = Math.max(0, s * step);
    return { flex: -(0.15 + 0.5 * ahead * up), out: 0.05 + 0.3 * left * up, knee: 0.15 + 0.6 * up };
  };
  const L = leg(1);
  const R = leg(-1);
  return {
    spine: e(-0.1 * ahead, 0, 0.1 * left),
    chest: e(0.05),
    neck: e(0.1),
    shoulderL: e(-0.6 + 0.7 * Math.sin(7 * t), 0, 1.0 + 0.25 * Math.sin(5 * t)),
    shoulderR: e(-0.6 + 0.7 * Math.sin(7 * t + Math.PI), 0, -1.0 - 0.25 * Math.sin(5 * t + 1)),
    elbowL: e(-0.5),
    elbowR: e(-0.5),
    thighL: e(L.flex, 0, L.out),
    thighR: e(R.flex, 0, -R.out),
    kneeL: e(L.knee),
    kneeR: e(R.knee),
  };
}
/** writhing at `t` (s): curled, the knees drawn up in turn, a hand held to where it hurts, the other pushing at the
 *  ground, the head rolling */
function writhe(t: number): Pose {
  const s = Math.sin;
  return {
    spine: e(0.35 + 0.12 * s(0.9 * t), 0.15 * s(0.6 * t)),
    chest: e(0.2),
    neck: e(0.3 + 0.15 * s(1.1 * t), 0.2 * s(0.5 * t)),
    shoulderR: e(-0.95, 0, -0.15),
    elbowR: e(-2.05),
    shoulderL: e(-0.5 + 0.55 * s(0.8 * t), 0, 0.6 + 0.3 * s(1.1 * t)),
    elbowL: e(-0.6 - 0.3 * s(0.8 * t + 1)),
    thighL: e(-0.75 - 0.6 * s(1.3 * t), 0, 0.1),
    thighR: e(-0.75 - 0.6 * s(1.3 * t + 2.2), 0, -0.1),
    kneeL: e(1.1 + 0.35 * s(1.3 * t + 0.6)),
    kneeR: e(1.1 + 0.35 * s(1.3 * t + 2.8)),
  };
}

// (poses mixed by weight: each joint's turns summed as quaternions, kept on one side, normalised)
const _q = new Quaternion();
const _qs = new Quaternion();
const _eu = new Euler();
function mix(parts: [Pose, number][], out: Pose = {}): Pose {
  const acc = new Map<JointName, Quaternion>();
  for (const [p, w] of parts) {
    if (w <= 1e-4) continue;
    for (const j of Object.keys(p) as JointName[]) {
      const v = p[j] as Euler3;
      _q.setFromEuler(_eu.set(v[0], v[1], v[2], "XYZ"));
      let a = acc.get(j);
      if (!a) {
        a = new Quaternion(0, 0, 0, 0);
        acc.set(j, a);
      }
      const sg = a.x * _q.x + a.y * _q.y + a.z * _q.z + a.w * _q.w < 0 ? -w : w;
      a.set(a.x + _q.x * sg, a.y + _q.y * sg, a.z + _q.z * sg, a.w + _q.w * sg);
    }
  }
  for (const [j, a] of acc) {
    // (a joint only some of the poses have: the rest of its weight its rest's)
    const n = Math.hypot(a.x, a.y, a.z, a.w);
    if (n < 1e-6) continue;
    a.set(a.x / n, a.y / n, a.z / n, a.w / n);
    _eu.setFromQuaternion(a, "XYZ");
    out[j] = [_eu.x, _eu.y, _eu.z];
  }
  return out;
}

const Y = new Vector3(0, 1, 0);
const _p = new Vector3();
const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _h = new Quaternion();
const _ch = new Quaternion();

/** A lying body's roll about its trunk's line (rad): 0 face down, ±π face up, ±π/2 on a side — from the hips' turn
 *  (the scene's or the root's: its y the trunk's line, its z the belly). */
function rollOf(hips: Quaternion): { roll: number; axis: number } {
  const u = _a.set(0, 1, 0).applyQuaternion(hips);
  const b = _b.set(0, 0, 1).applyQuaternion(hips);
  // (the way down across the trunk's line, and its side)
  const d = _c.set(0, -1, 0).addScaledVector(u, u.y).normalize();
  const sd = new Vector3().crossVectors(u, d);
  return { roll: Math.atan2(b.dot(sd), b.dot(d)), axis: Math.atan2(u.x, u.z) };
}

/** One person's active ragdoll: knocked over (`knock`), run by the world, its motors driven each frame (`update`). */
export class ActiveRag {
  readonly rig: RagdollRig;
  state: RagState = "fall";
  /** how long in this state, and since it began (s) */
  st = 0;
  t = 0;
  /** how long she'll writhe (s), from how hard she hit */
  hurt = 0;
  private car = false;
  private bal = 0;
  /** the height her hips were at when she began to fight (over the ground) */
  private h0 = 0;
  /** the brace's mix: front, back, left, right, the guard */
  private w = [0, 0, 0, 0, 0];
  private stillFor = 0;
  private lie: { side: LieSide; mirror: boolean; pose: Pose; roll: number; axis: number; lift: number[] } | null = null;
  private readonly k = new Float32Array(14);
  private target: Pose = {};
  /** (for the benches) the hips over the ground, the quickest part's speed, last update */
  seen = { above: 0, top: 0, y: 0 };
  /** (for the tests) the most any part went into the ground under it (m), and the head's worst speed into it */
  worstSink = 0;

  constructor(
    world: PhysicsWorld,
    private readonly model: PersonModel,
    private readonly P: MocapPack,
    origin?: () => { x: number; y: number; z: number },
  ) {
    this.rig = new RagdollRig(world, model, origin);
  }

  get on(): boolean {
    return this.rig.on;
  }
  /** (for the tests and the bench) the brace's mix now: front, back, left, right, the guard */
  get braceW(): readonly number[] {
    return this.w;
  }

  /** Knocked over from the model's pose as shown now (false: refused, the world's full). */
  knock(pose: Pose, how: Knock, groundY: (x: number, z: number) => number): boolean {
    this.car = !!how.car;
    this.t = 0;
    this.st = 0;
    this.stillFor = 0;
    this.lie = null;
    this.worstSink = 0;
    this.w = [0, 0, 0, 0, this.car ? 1 : 0];
    const v = Math.hypot(how.vel[0], how.vel[2]);
    // (stood: a moment fighting it — the harder the blow, the shorter; a car's no time at all)
    this.bal = how.upright && !this.car ? Math.max(0.15, Math.min(0.45, 0.5 - 0.05 * v)) : 0;
    this.state = this.bal > 0 ? "balance" : "fall";
    if (!this.rig.start(pose, how.vel, how.hit)) return false;
    this.rig.part(HIPS, _p, _h);
    this.h0 = _p.y - groundY(_p.x, _p.z);
    this.target = { ...pose };
    return true;
  }

  /** After the world's step: the motors set for the next, the body read; null when it's not on. */
  update(dt: number, groundY: (x: number, z: number) => number): RagOut | null {
    const R = this.rig;
    if (!R.on) return null;
    const M = this.model;
    // (the root kept under the hips as she goes: for the camera and the world)
    const was = R.lying();
    if (was) M.root.position.set(was.hips.x, groundY(was.hips.x, was.hips.z), was.hips.z);
    R.read();
    this.t += dt;
    this.st += dt;
    const V = R.vels();
    R.part(HIPS, _p, _h);
    R.part(CHEST, _c, _ch);
    const hips = _p.clone();
    const up = new Vector3(0, 1, 0).applyQuaternion(_ch);
    const front = new Vector3(0, 0, 1).applyQuaternion(_ch);
    const left = new Vector3(1, 0, 0).applyQuaternion(_ch);
    const above = hips.y - groundY(hips.x, hips.z);
    const vh = V ? new Vector3(V[0], 0, V[2]) : new Vector3();
    let top = 0;
    if (V) for (let i = 0; i < 14; i++) top = Math.max(top, Math.hypot(V[i * 6], V[i * 6 + 1], V[i * 6 + 2]));
    // (how deep anything's gone into the ground under it: the parts' joints, less their thickness)
    for (let i = 0; i < 14; i++) {
      R.part(i, _a, _q);
      this.worstSink = Math.max(this.worstSink, groundY(_a.x, _a.z) - _a.y - 0.06);
    }
    // (the way she's going over: her hips' way and her top's lean, in her own frame)
    const lean = new Vector3(up.x, 0, up.z);
    const dir = vh.clone().addScaledVector(lean, 3);
    const dl = dir.length();
    const fh = new Vector3(front.x, 0, front.z).normalize();
    const lh = new Vector3(left.x, 0, left.z).normalize();
    const ahead = dl > 1e-3 ? dir.dot(fh) / dl : 0;
    const toLeft = dl > 1e-3 ? dir.dot(lh) / dl : 0;
    this.seen = { above, top, y: hips.y };
    const k = this.k;
    switch (this.state) {
      case "balance": {
        // (a hand under her hips and at her chest, letting go as she goes: her weight held, the push slowed, her trunk
        // turned upright — the fight; her arms wheel, her feet patter the way she's going)
        const w = Math.max(0, 1 - this.st / this.bal) ** 1.5;
        const vy = V ? V[1] : 0;
        R.steer(
          HIPS,
          [
            -MASS * 2.5 * vh.x * w,
            (MASS * G * 0.85 + MASS * (8 * (this.h0 - above) - 2 * vy)) * w,
            -MASS * 2.5 * vh.z * w,
          ],
          this.uprightTorque(up, V, HIPS, 300 * w, 40 * w),
        );
        R.steer(CHEST, [0, 0, 0], this.uprightTorque(up, V, CHEST, 300 * w, 40 * w));
        this.target = mix([[teeter(this.st, ahead, toLeft), 1]], { ...this.target });
        strength(0.9, 0.8, 0.6, 0.85, k);
        if (up.y < Math.cos(0.8) || this.st >= this.bal) this.go("fall");
        break;
      }
      case "fall": {
        // (her arms out the way she's going over — the hands to take it — while there's time; hit hard, her hands to
        // her head)
        // (the trunk's own speed — an arm flung about goes faster than the body does)
        if (above > 0.4) this.aim(ahead, toLeft, V ? Math.hypot(V[0], V[1], V[2]) : 0, dt);
        this.target = this.brace();
        strength(0.55, 0.7, 0.75, 0.35, k);
        const lying = above < 0.45 && up.y < 0.6;
        if (lying || (this.st > 0.4 && top < 1.5 && above < 0.6) || this.st > 3) {
          // (the ground: how hard she hit it — how long she'll writhe)
          this.hurt = Math.min(4, Math.max(0, (top - 4) * 0.5) + (this.car ? 1.5 : 0));
          this.go("down");
        }
        break;
      }
      case "down": {
        // (taking the ground: gone soft as she lands, a little of the brace kept as she tumbles)
        this.target = this.brace();
        const s = this.st < 0.2 ? 0.25 : 0.4;
        strength(0.55 * s, 0.7 * s, 0.75 * s, 0.35 * s, k);
        this.stillFor = top < 1 ? this.stillFor + dt : 0;
        if (this.stillFor > 0.25 || this.st > 4) this.go(this.hurt > 0.3 ? "writhe" : "settle");
        break;
      }
      case "writhe": {
        // (as much as she's hurt: easing in, easing off)
        const a = Math.min(1, this.st / 0.5) * Math.min(1, (this.hurt - this.st) / 0.6 + 0.2);
        this.target = mix([
          [writhe(this.t), Math.max(0.05, a)],
          [this.brace(), 1 - a],
        ]);
        // (strong enough to be seen: at a third it barely stirred from the brace's curl)
        strength(0.5 * a + 0.1, 0.45 * a + 0.1, 0.55 * a + 0.1, 0.5 * a + 0.08, k);
        if (this.st >= this.hurt) this.go("settle");
        break;
      }
      case "settle": {
        // (lying as a get-up begins: how she lies now picks it — on her face, her back, her side — and her limbs are
        // drawn to where its first frame has them)
        R.part(HIPS, _a, _h);
        const now = rollOf(_h);
        this.lie = this.pickLie(now.roll);
        const a = Math.min(1, this.st / 0.4);
        this.target = mix([
          [this.lie.pose, a],
          [this.target, 1 - a],
        ]);
        strength(0.45, 0.45, 0.45, 0.4, k);
        this.stillFor = top < 0.35 ? this.stillFor + dt : 0;
        if ((this.st > 0.5 && this.stillFor > 0.15) || this.st > 2) return this.handOver(groundY);
        break;
      }
    }
    R.drive(this.target, k);
    return {
      m: R.moved(),
      state: this.state,
      root: { x: M.root.position.x, y: M.root.position.y, z: M.root.position.z, yaw: M.root.rotation.y },
    };
  }

  private go(s: RagState) {
    this.state = s;
    this.st = 0;
    this.stillFor = 0;
  }

  /** a torque turning a part's trunk upright, damped by its spin (N·m) */
  private uprightTorque(
    up: Vector3,
    V: Float32Array | null,
    part: number,
    kp: number,
    kd: number,
  ): [number, number, number] {
    const ax = new Vector3().crossVectors(up, Y);
    const w = V ? new Vector3(V[part * 6 + 3], V[part * 6 + 4], V[part * 6 + 5]) : new Vector3();
    return [ax.x * kp - w.x * kd, ax.y * kp - w.y * kd, ax.z * kp - w.z * kd];
  }

  /** the brace's mix eased toward the way she's going over (front, back, left, right), the guard if hit hard */
  private aim(ahead: number, toLeft: number, trunk: number, dt: number) {
    const want = [Math.max(0, ahead), Math.max(0, -ahead), Math.max(0, toLeft), Math.max(0, -toLeft), 0];
    const sum = want[0] + want[1] + want[2] + want[3] || 1;
    for (let i = 0; i < 4; i++) want[i] /= sum;
    // (a car, or tumbling faster than she could catch herself: her head covered)
    const guard = this.car || trunk > 7 ? 1 : 0;
    for (let i = 0; i < 4; i++) want[i] *= 1 - guard * 0.85;
    want[4] = guard * 0.85;
    const a = 1 - Math.exp(-dt * 8);
    for (let i = 0; i < 5; i++) this.w[i] += (want[i] - this.w[i]) * a;
  }
  private brace(): Pose {
    return mix([
      [FRONT, this.w[0]],
      [BACK, this.w[1]],
      [LEFT, this.w[2]],
      [RIGHT, this.w[3]],
      [GUARD, this.w[4]],
    ]);
  }

  /** the get-up whose first frame lies nearest how she lies (her roll about her trunk's line) */
  private pickLie(roll: number) {
    let best = this.lie;
    let bestD = best ? Math.abs(Math.atan2(Math.sin(best.roll - roll), Math.cos(best.roll - roll))) - 0.15 : 9;
    for (const s of ["front", "back", "side"] as LieSide[]) {
      const G = GETUP[s];
      for (const mirror of [false, true]) {
        const id = mirror ? `${G.clips[0]}-m` : G.clips[0];
        const c = this.P.clips[id];
        if (!c) continue;
        const f = sampleClip(this.P, c, G.at);
        const h = f.pose.hips ?? [0, 0, 0];
        const r = rollOf(_h.setFromEuler(_eu.set(h[0], h[1], h[2], "XYZ")));
        const d = Math.abs(Math.atan2(Math.sin(r.roll - roll), Math.cos(r.roll - roll)));
        if (d < bestD) {
          bestD = d;
          best = { side: s, mirror, pose: f.pose, roll: r.roll, axis: r.axis, lift: [...f.lift] };
        }
      }
    }
    return best as NonNullable<typeof best>;
  }

  /** Lain still: the root put where the get-up's first frame has her hips and her trunk's line, the pose read off it,
   *  the ragdoll gone. */
  private handOver(groundY: (x: number, z: number) => number): RagOut {
    const R = this.rig;
    const M = this.model;
    const L = this.lie as NonNullable<typeof this.lie>;
    R.part(HIPS, _p, _h);
    // (rollOf works in _a/_b/_c: the hips' place kept apart)
    const at = _p.clone();
    const now = rollOf(_h);
    const yaw = now.axis - L.axis;
    // (the clip's hips under its root: the rest's place and its lift, turned by the root's yaw)
    const rest = this.P.rig?.hips ?? M.restHips;
    const hx = rest[0] + L.lift[0];
    const hz = rest[2] + L.lift[2];
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const x = at.x - (hx * c + hz * s);
    const z = at.z - (-hx * s + hz * c);
    const root = { x, y: groundY(at.x, at.z), z, yaw };
    M.root.position.set(root.x, root.y, root.z);
    M.root.rotation.y = yaw;
    R.read();
    const m = R.moved();
    R.stop();
    return { m, state: "settle", root, up: { side: L.side, mirror: L.mirror, root } };
  }

  stop(): void {
    this.rig.stop();
  }
}

export { HEAD as RAG_HEAD, RAG_BONES };
