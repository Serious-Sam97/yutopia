// The lorry's trailer on Jolt (docs/plan/158-the-lorry.md, F3a): its own body on its own wheels — two axles at its
// back, each side's twin tyres one wide Jolt wheel —, its own springs and brakes, no engine; its kingpin locked in the
// tractor's fifth wheel by one six-way joint (physics/world.ts hitch: its turn free to the cab's stop, rocked fore and
// aft a little, its roll held stiff). What then comes of it is Jolt's: its weight on the tractor's back axle, its push
// when you brake, its wheels cutting inside a corner, a jack-knife on ice, a tip in a corner taken too fast.
//
// The driver's Drive carries it (`Drive.trailer`): stepped with it (its brakes the tractor's pedal, eased by its own
// ABS — F4a), read back after the step; placed with it (righted). Its load (F5a) is weight only: its mass and how
// high its centre sits, from empty to full.
//
// Axes as the cars': its own x forward (the kingpin's way), y up, z to its right; its origin its centre of mass.

import type { CarDef, CarRead, WorldCar } from "../physics/car.ts";
import type { PhysicsWorld } from "../physics/world.ts";
import { FEEL, gripAt } from "./drive.ts";
import { GRIP, type Grip, type Ground } from "./grip.ts";
import type { CarSpec } from "./specs.ts";
import type { CarWorld } from "./state.ts";
import {
  fifthWheel,
  kingpinLocal,
  RIG,
  type RigPose,
  rigLoad,
  rigRotate as rotate,
  TRAILER,
  type TrailerState,
  trailerMass,
  trailerPlace,
} from "./trailer.ts";

const G = 9.81;
const AIR = 1.29;
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

/** The trailer with `load` kg aboard as a Jolt car: its box (from the kingpin's plate up), its four wheels — its front
 *  axle's pair, its back axle's (FL FR RL RR, as a car's: the rig and the wire read them so) — braked, never driven. */
export function trailerDef(load: number): CarDef {
  const m = trailerMass(load);
  const L = TRAILER.length;
  const W = TRAILER.width;
  const H = TRAILER.height - TRAILER.floor;
  // (no preload: part of its weight's on the kingpin — a car's preload, made for all of it on its wheels, held it
  // up at full droop, its wheels barely touching)
  const preload = 0;
  const yc = -m.up + TRAILER.wheelR;
  const wheels = [-1, 1].flatMap((ax) =>
    [-1, 1].map((side) => ({
      // (its front axle the nearer the kingpin: ax −1)
      x: m.back - TRAILER.axle - (ax * TRAILER.axles) / 2,
      y: yc + RIG.travel,
      z: side * RIG.twinZ,
      r: TRAILER.wheelR,
      width: RIG.twinW,
      travel: RIG.travel + RIG.droop,
      hz: RIG.hz,
      damp: RIG.damp,
      preload,
      steer: 0,
      brake: RIG.brake,
      hand: RIG.brake,
      inertia: RIG.inertia,
    })),
  );
  // (a box's inertia, its load's share in it: scaled by its mass — setPayload's way)
  const k = m.mass / 12;
  return {
    mass: m.mass,
    inertia: [k * (W * W + H * H), k * (L * L + W * W), k * (L * L + H * H)],
    hull: {
      hx: L / 2,
      hy: H / 2,
      hz: W / 2,
      // (its middle: the box's, from the centre of mass)
      cx: m.back + TRAILER.front - L / 2,
      cy: TRAILER.floor + H / 2 - m.up,
    },
    wheels,
    bars: [
      { l: 0, r: 1, k: RIG.arb },
      { l: 2, r: 3, k: RIG.arb },
    ],
    // (no engine: Jolt's controller wants one — a dead one, tied to nothing)
    drive: {
      torque: 0,
      minRpm: 1,
      maxRpm: 100,
      curve: [
        [0, 1],
        [1, 1],
      ],
      inertia: 1,
      damping: 1,
      gears: [1],
      reverse: -1,
      shiftUp: 90,
      shiftDown: 10,
      shiftTime: 0.1,
      clutch: 1,
      diffs: [],
    },
  };
}

/** The trailer driven: its Jolt car, its tyres' grip by the ground under each, its brakes (with their own ABS), the
 *  ground's rolling and the air on its box. */
export class TrailerDrive {
  readonly st: TrailerState;
  private readonly read: CarRead;
  private readonly grips: Grip[];
  private prevV: [number, number, number] = [0, 0, 0];
  private absT = 0;
  /** the brake asked this step (0..1, after its ABS) */
  brake = 0;
  /** (plan 158 phase 8) its tyres shot out, bits FL FR RL RR (damage.ts FLATS' order): each a twin pair, one of it
   *  flat — the pair on its other tyre, less grip and a drag */
  flats = 0;

  constructor(
    readonly car: WorldCar,
    /** whose tyres (the tractor's: the same rubber) */
    readonly tyres: CarSpec,
    load: number,
  ) {
    this.read = readOf4();
    this.grips = [GRIP.asphalt, GRIP.asphalt, GRIP.asphalt, GRIP.asphalt];
    this.st = {
      p: { x: 0, y: 0, z: 0 },
      q: { x: 0, y: 0, z: 0, w: 1 },
      v: { x: 0, y: 0, z: 0 },
      w: { x: 0, y: 0, z: 0 },
      wheels: [0, 1, 2, 3].map(() => ({
        spin: 0,
        turn: 0,
        c: 0,
        contact: false,
        slip: 0,
        ground: "asphalt" as Ground,
      })),
      hit: null,
      load: rigLoad(load),
    };
    car.tire = (i, sl, sa, susp) => {
      const g = this.grips[i];
      const mu = FEEL.mu0 + g.mu * FEEL.mu;
      const sx = sl / (g.kappa * FEEL.peak);
      const sy = sa / (g.alpha * FEEL.peak);
      const sn = Math.hypot(sx, sy);
      const slide = g.slide + (1 - g.slide) * FEEL.slide;
      const cap = sn <= 1 ? 1 : slide + (1 - slide) * Math.exp(-g.shape * 0.8 * (sn - 1));
      const wl = sn > 1e-3 ? sx / sn : 0.7;
      const wa = sn > 1e-3 ? sy / sn : 0.7;
      const f = mu * cap * susp;
      const fk = this.flats & (1 << i) ? 0.7 : 1;
      car.out.long = f * (0.35 + 0.65 * wl) * fk;
      car.out.lat = f * (0.35 + 0.65 * wa) * fk;
    };
    this.prime();
  }

  /** (plan 158 phase 8) Tyres burst (bits as `flats`), now: its tail kicked a little toward the burst side, by how
   *  fast it goes (a twin pair: the other tyre holds it). Then flat. */
  burst(bits: number) {
    const s = this.st;
    const X = rotate(s.q, 1, 0, 0);
    const Y = rotate(s.q, 0, 1, 0);
    const vf = s.v.x * X[0] + s.v.y * X[1] + s.v.z * X[2];
    const k = clamp((Math.abs(vf) - 3) / 17, 0, 1);
    let yaw = 0;
    for (let i = 0; i < 4; i++) if (bits & (1 << i)) yaw -= (i % 2 ? 1 : -1) * 0.35 * k * Math.sign(vf || 1);
    this.flats |= bits;
    if (!yaw) return;
    const w: [number, number, number] = [s.w.x + Y[0] * yaw, s.w.y + Y[1] * yaw, s.w.z + Y[2] * yaw];
    this.car.setVelocity([s.v.x, s.v.y, s.v.z], w);
    s.w.x = w[0];
    s.w.y = w[1];
    s.w.z = w[2];
  }

  /** Read from Jolt as it is now (made, placed): no knock from the jump. */
  prime() {
    this.car.read(this.read);
    this.copy();
    this.prevV = [this.st.v.x, this.st.v.y, this.st.v.z];
  }

  /** Before the world's step: its brakes (`brake` 0..1, the tractor's pedal; `hand` its spring brake), eased on a
   *  locking wheel by its ABS; the ground's rolling, the air. */
  pre(world: CarWorld, brake: number, hand: number, dt: number, abs: boolean) {
    const r = this.read;
    const s = this.st;
    s.hit = null;
    const X = rotate(s.q, 1, 0, 0);
    const vf = s.v.x * X[0] + s.v.y * X[1] + s.v.z * X[2];
    for (let i = 0; i < 4; i++) {
      const w = r.wheels[i];
      const x = w.contact ? w.cx : s.p.x;
      const z = w.contact ? w.cz : s.p.z;
      const g = world.ground(x, z);
      s.wheels[i].ground = g;
      this.grips[i] = gripAt(world, this.tyres, i, g, x, z);
    }
    let b = clamp(brake, 0, 1);
    if (abs && b > 0.1 && Math.abs(vf) > 2) {
      let lock = 0;
      for (let i = 0; i < 4; i++) {
        const w = r.wheels[i];
        if (w.contact) lock = Math.max(lock, w.slipLong / (this.grips[i].kappa * FEEL.peak) - 1.3);
      }
      if (lock > 0) {
        this.absT += dt;
        b *= clamp(1 - lock * 0.5, 0.45, 1) * (Math.sin(this.absT * Math.PI * 24) > 0 ? 1 : 0.7);
      } else this.absT = 0;
    }
    this.brake = b;
    this.car.input(0, 0, b, clamp(hand, 0, 1));
    // the ground's rolling (and ploughing the snow), the air on its box
    let fx = 0;
    let fy = 0;
    let fz = 0;
    for (let i = 0; i < 4; i++) {
      const w = r.wheels[i];
      if (!w.contact) continue;
      const g = this.grips[i];
      // (a flat in the pair drags: its rubber's rolling ×4, half the pair's)
      const flat = this.flats & (1 << i) ? 3.5 * g.crr + 0.03 : 0;
      const rr =
        (g.crr + RIG.crr + flat + g.plough * Math.min(Math.abs(vf), 12)) * Math.max(0, w.load) * Math.tanh(vf / 0.3);
      fx -= X[0] * rr;
      fy -= X[1] * rr;
      fz -= X[2] * rr;
    }
    const sp = Math.hypot(s.v.x, s.v.y, s.v.z);
    const ad = 0.5 * AIR * RIG.cda * sp;
    fx -= ad * s.v.x;
    fy -= ad * s.v.y;
    fz -= ad * s.v.z;
    this.car.push(fx, fy, fz);
  }

  /** After the world's step: read back; a knock found (its velocity changed past what its tyres could). */
  post(dt: number) {
    this.car.read(this.read);
    this.copy();
    const s = this.st;
    const dvx = s.v.x - this.prevV[0];
    const dvz = s.v.z - this.prevV[2];
    const dh = Math.hypot(dvx, dvz);
    const can = 1.6 * G * dt + 0.25;
    if (dh > can) {
      const m = trailerMass(s.load).mass;
      s.hit = { j: m * (dh - can * 0.5), x: s.p.x, z: s.p.z, dvx, dvz };
    }
    this.prevV = [s.v.x, s.v.y, s.v.z];
  }

  private copy() {
    const r = this.read;
    const s = this.st;
    s.p.x = r.p[0];
    s.p.y = r.p[1];
    s.p.z = r.p[2];
    s.q.x = r.q[0];
    s.q.y = r.q[1];
    s.q.z = r.q[2];
    s.q.w = r.q[3];
    s.v.x = r.v[0];
    s.v.y = r.v[1];
    s.v.z = r.v[2];
    s.w.x = r.w[0];
    s.w.y = r.w[1];
    s.w.z = r.w[2];
    const X = rotate(s.q, 1, 0, 0);
    const vf = s.v.x * X[0] + s.v.y * X[1] + s.v.z * X[2];
    const def = this.car.def;
    for (let i = 0; i < 4; i++) {
      const w = r.wheels[i];
      const sw = s.wheels[i];
      sw.spin = w.spin;
      sw.turn = w.angle % (Math.PI * 2);
      // (up from rest: the spring's length at rest is its travel from the bump stop)
      sw.c = RIG.travel - w.len;
      sw.contact = w.contact;
      sw.slip = w.contact
        ? Math.hypot(w.spin * def.wheels[i].r - vf, Math.abs(vf) * Math.tan(Math.min(1.4, w.slipLat)))
        : 0;
    }
  }

  /** Where its kingpin is now (the world's). */
  kingpin(): [number, number, number] {
    const k = kingpinLocal(this.st.load);
    const d = rotate(this.st.q, k[0], k[1], k[2]);
    return [this.st.p.x + d[0], this.st.p.y + d[1], this.st.p.z + d[2]];
  }
}

function readOf4(): CarRead {
  return {
    p: [0, 0, 0],
    q: [0, 0, 0, 1],
    v: [0, 0, 0],
    w: [0, 0, 0],
    rpm: 0,
    gear: 0,
    clutch: 0,
    shifting: false,
    wheels: [0, 1, 2, 3].map(() => ({
      contact: false,
      len: 0,
      spin: 0,
      angle: 0,
      steer: 0,
      cx: 0,
      cy: 0,
      cz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      slipLong: 0,
      slipLat: 0,
      load: 0,
      on: 0,
    })),
  };
}

/** A trailer made on `world` and hitched to the tractor `car` (its pose `pose`, spec `tractor`): turned `rel` off it,
 *  `load` kg aboard, going as the tractor goes. Null if refused. */
export function hitchTrailer(
  world: PhysicsWorld,
  car: WorldCar,
  tractor: CarSpec,
  pose: RigPose,
  rel: number,
  load: number,
  key?: string,
): TrailerDrive | null {
  const at = trailerPlace(tractor, pose, rel, load);
  const t = world.addCar(trailerDef(load), at.p[0], at.p[1], at.p[2], at.q, key);
  if (!t) return null;
  // (going as the tractor goes: its velocity at the kingpin, the tractor's spin)
  t.setVelocity([pose.v.x, pose.v.y, pose.v.z], [pose.w.x, pose.w.y, pose.w.z]);
  const f = fifthWheel(tractor, pose);
  const up = rotate(pose.q, 0, 1, 0);
  const fwd = rotate(pose.q, 1, 0, 0);
  if (!world.hitch(car, t, f, up, fwd, { yaw: RIG.yaw, pitch: RIG.pitch, roll: RIG.roll, friction: RIG.friction })) {
    world.removeCar(t);
    return null;
  }
  return new TrailerDrive(t, tractor, load);
}
