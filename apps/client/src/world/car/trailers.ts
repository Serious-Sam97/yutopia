import {
  type CarLook,
  type Damage,
  FLATS,
  parseDamage,
  parseHoles,
  TRAILER,
  TRAILER_BACK,
  trailerQuat,
} from "@yutopia/shared/car";
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  type Texture,
  Vector3,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import { buildCar, carManifest } from "../tp/car/glb";
import type { Sedan } from "../tp/car/model";

// The lorry's trailer drawn (docs/plan/145-transport.md, F6a): its own model (tools/art/cars work.py → public/life/cars/
// lorry-trailer.glb: its origin on the ground under the kingpin, its nose −x as every car model's) hung behind each
// lorry's model in view — the tractor's frame, moved back to its fifth wheel (shared car/trailer.ts TRAILER.hitch) and
// turned by the trailer's angle (its yaw less the tractor's: the driver's own pull, the Vehicle's `trailer` eased for
// everyone else, the parked object's props). Kinematic, not on Jolt: a model and nothing else. Its wheels roll as its
// axles go; its tail lamps with the tractor's.
// (plan 151 phase 7) Its box on Jolt too (another's, a parked one's — never the one I pull: cars.ts trailerBodies), from
// its pose here; and far off, where the tractor's a far model, a plain box in the depot's white for it.
// (plan 158) Its own body now: hung at its kingpin by its own heading, pitch and roll — mine as my Jolt has it, another's
// as its driver says, a parked one's and a dropped one's (let down on its legs) as the ground has it. Its legs wound up
// on a fifth wheel, down on their own.

export const TRAILER_VARIANT = "lorry-trailer";

interface On {
  m: Sedan;
  seen: number;
  /** its box's centre and turn in the world this frame (for its body on Jolt) */
  box: { p: Vector3; q: Quaternion };
  /** where its axles were last frame (to roll its wheels) */
  at: Vector3 | null;
  turn: number;
  /** (plan 158) its legs' node (its feet: wound up hitched, down dropped), where the model has them */
  legs?: Object3D | null;
  legsY?: number;
  /** (plan 158 F7a) its mud flaps on their hangers: swung by its speeding up and slowing, a bump, and back */
  /** (looked for once its file's in: undefined till then) */
  flaps?: Flaps | null;
  /** (plan 158 phase 8) its wear as last drawn: its dents and parts' string, its holes' */
  dmgKey?: string;
  dm?: Damage;
  /** (plan 158 phase 8) its tractor's object (a shot's claim: `tr:` and it) */
  id?: string;
  holesKey?: string;
}

/** (plan 158 phase 8) A trailer's wear: its dirt, its dents and broken bits (damage.ts's string), its holes'. */
export interface TrailerWear {
  grime: number;
  dmg: string;
  holes: string;
}

const tmp = new Matrix4();
const local = new Matrix4();
const v1 = new Vector3();
const fwd = new Vector3();

/** its box's middle in the model's frame (+x behind the kingpin, from the ground) — and its half sizes */
// (its front 2 m behind the kingpin: clear of a tractor's hull under it at any angle — the tractor's back corners
// ~1.73 m off the fifth wheel — its own, pulled on Jolt too, or mine backing out from under one let down)
const BOX_FRONT = 2;
const BOX_X = (TRAILER_BACK + BOX_FRONT) / 2;
const BOX_Y = (TRAILER.floor + TRAILER.height) / 2;
export const TRAILER_BOX = {
  hx: (TRAILER_BACK - BOX_FRONT) / 2,
  hy: (TRAILER.height - TRAILER.floor) / 2,
  hz: TRAILER.width / 2,
} as const;
let FAR_GEO: BufferGeometry | null = null;
/** a box coloured (non-indexed, its colour per vertex — tp/campus.ts tinted's, kept out of the cars' chunk) */
function tinted(g: BufferGeometry, hex: number): BufferGeometry {
  const n = g.toNonIndexed();
  g.dispose();
  const c = new Color(hex);
  const k = n.getAttribute("position").count;
  const col = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) col.set([c.r, c.g, c.b], i * 3);
  n.setAttribute("color", new Float32BufferAttribute(col, 3));
  return n;
}
let FAR_MAT: MeshStandardMaterial | null = null;
/** the far trailer: its white box, a grey underframe, black wheels — one geometry, every far lorry's */
function farBox(): BufferGeometry {
  const L = TRAILER.length;
  const parts = [
    tinted(
      new BoxGeometry(L, TRAILER.height - TRAILER.floor, TRAILER.width).translate(TRAILER_BACK - L / 2, BOX_Y, 0),
      0xe9e9e4,
    ),
    tinted(
      new BoxGeometry(L * 0.9, 0.3, TRAILER.width * 0.8).translate(TRAILER_BACK - L / 2, TRAILER.floor - 0.2, 0),
      0x45484c,
    ),
    tinted(
      new BoxGeometry(TRAILER.axles + TRAILER.wheelR * 2, TRAILER.wheelR * 2, TRAILER.track + 0.3).translate(
        TRAILER.axle,
        TRAILER.wheelR,
        0,
      ),
      0x1b1b1d,
    ),
  ];
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return g;
}

/** (plan 158) Where a trailer hangs: its kingpin (the world's), its heading (as a car's `a`), pitch (+ nose up) and
 *  roll (+ its right side down). */
export interface TrailerAt {
  kingpin: Vector3;
  yaw: number;
  pitch: number;
  roll: number;
}
const flip = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
const qt = new Quaternion();
/** The fifth wheel of a tractor's model (its root: the model's frame, +x behind, from the ground under its centre of
 *  gravity) in the world, and its heading. */
export function fifthWheelOf(tractor: Object3D, out: TrailerAt): TrailerAt {
  tractor.updateMatrix();
  out.kingpin.set(TRAILER.hitch, TRAILER.pin, 0).applyMatrix4(tractor.matrix);
  fwd.set(-1, 0, 0).applyQuaternion(tractor.quaternion);
  out.yaw = Math.atan2(fwd.z, fwd.x);
  return out;
}
/** (plan 158 F7a) A model's mud flaps (`flap_l`, `flap_r` on their hangers), each a pendulum: kicked back as it speeds
 *  up, forward as it brakes, up by a bump; damped, and back to hang. A trailer's, a tractor's, the box truck's. */
export class Flaps {
  private a = 0;
  private v = 0;
  private lastD = 0;
  private at: Vector3 | null = null;
  private constructor(private flaps: Object3D[]) {}
  static of(root: Object3D): Flaps | null {
    const f = ["flap_l", "flap_r"].map((n) => root.getObjectByName(n)).filter((x): x is Object3D => !!x);
    return f.length ? new Flaps(f) : null;
  }
  /** this frame's way along it (m, + ahead) and up (m) */
  swing(d: number, up: number) {
    this.v += (d - this.lastD) * 6 + up * 4 - this.a * 0.12;
    this.v *= 0.86;
    this.a = Math.max(-0.7, Math.min(0.7, this.a + this.v));
    this.lastD = d;
    for (const f of this.flaps) f.rotation.z = this.a;
  }
  /** …from its root as it's moved (its frame: the nose −x): where it went since last frame */
  follow(root: Object3D) {
    root.updateMatrix();
    v1.setFromMatrixPosition(root.matrix);
    if (this.at) {
      fwd.set(-1, 0, 0).applyQuaternion(root.quaternion);
      const d = (v1.x - this.at.x) * fwd.x + (v1.z - this.at.z) * fwd.z;
      if (Math.abs(d) < 5) this.swing(d, v1.y - this.at.y);
    }
    this.at = (this.at ?? new Vector3()).copy(v1);
  }
}

/** (plan 158 phase 8) a trailer's flat tyres' bits */
const FLAT_BITS = FLATS.reduce((a: number, b) => a | b, 0);
/** (the legs' feet: wound up this far on a fifth wheel, m) */
const LEGS_UP = 0.32;

export class Trailers {
  private on = new Map<object, On>();
  private far = new Map<object, { mesh: Mesh; seen: number }>();
  private frame = 0;

  /** A trailer shown this frame (`key`: its tractor's model, or a dropped one's own key) at `at`, in `parent`: made the
   *  first time (once the manifest has it). `legs`: 1 down on the ground, 0 wound up. */
  show(
    key: object,
    parent: Object3D,
    at: TrailerAt,
    o: {
      renderer: WebGLRenderer;
      look: CarLook;
      env: Texture | null;
      level: "near" | "mid";
      lit: boolean;
      visible: boolean;
      legs: number;
      brake?: number;
      wear?: TrailerWear | null;
      id?: string;
    },
  ) {
    let t = this.on.get(key);
    if (!t) {
      if (!carManifest()?.cars[TRAILER_VARIANT]) return;
      // (its box the depot's white, its frame in the tractor's paint)
      const m = buildCar({
        variant: TRAILER_VARIANT,
        look: { ...o.look, variant: TRAILER_VARIANT, extras: [], wheels: "steel" },
        level: o.level,
        renderer: o.renderer,
      });
      m.setEnv(o.env);
      t = {
        m,
        seen: 0,
        at: null,
        turn: 0,
        box: { p: new Vector3(), q: new Quaternion() },
      };
      this.on.set(key, t);
    }
    t.seen = this.frame;
    if (o.id) t.id = o.id;
    const m = t.m;
    // (its flaps and legs looked for once its file's in: before that, none to find)
    if (t.flaps === undefined && m.ready !== false) {
      t.flaps = Flaps.of(m.root);
      t.legs = m.root.getObjectByName("legs") ?? null;
      t.legsY = t.legs?.position.y ?? 0;
    }
    if (m.root.parent !== parent) parent.add(m.root);
    m.root.visible = o.visible;
    // its turn (the world's: a heading, pitch, roll — the model's nose −x, a half turn from the car's own frame), its
    // root on the ground under the kingpin (as its turn has the ground: down its own up)
    const q = trailerQuat(at.yaw, at.pitch, at.roll);
    qt.set(q.x, q.y, q.z, q.w);
    m.root.quaternion.copy(qt).multiply(flip);
    v1.set(0, -TRAILER.pin, 0).applyQuaternion(qt);
    m.root.position.copy(at.kingpin).add(v1);
    m.root.updateMatrix();
    // (its wheels rolled by how far its axles went along it)
    v1.set(TRAILER.axle, 0, 0).applyMatrix4(m.root.matrix);
    if (t.at) {
      fwd.set(-1, 0, 0).applyQuaternion(m.root.quaternion);
      const d = (v1.x - t.at.x) * fwd.x + (v1.z - t.at.z) * fwd.z;
      const up = v1.y - t.at.y;
      if (Math.abs(d) < 5) {
        t.turn += d / TRAILER.wheelR;
        t.flaps?.swing(d, up);
      }
    }
    t.at = (t.at ?? new Vector3()).copy(v1);
    for (const w of m.wheels) w.spin.rotation.z = t.turn * (w.turnK ?? 1);
    if (t.legs) t.legs.position.y = (t.legsY ?? 0) + LEGS_UP * (1 - Math.max(0, Math.min(1, o.legs)));
    // (its box's middle: back from the kingpin half its length behind it, up half its height — the model's +x behind)
    m.root.updateMatrixWorld(true);
    t.box.p.set(BOX_X, BOX_Y, 0).applyMatrix4(m.root.matrixWorld);
    m.root.getWorldQuaternion(t.box.q);
    m.setLights({ beams: "off", tail: o.lit, brake: o.brake ?? 0, reverse: false, ind: 0, dash: 0, dome: false });
    // (plan 158 phase 8) its dents, tail lamps and flat tyres, its dirt up its sides (in its own frame: each frame, as
    // it moves), its holes where they were shot
    const w = o.wear;
    if (w && (w.dmg || w.grime > 0 || t.dm)) {
      if (!t.dm || w.dmg !== t.dmgKey) {
        t.dmgKey = w.dmg;
        t.dm = parseDamage(w.dmg, t.dm);
      }
      m.setWear(w.grime, t.dm.zones, t.dm.parts, 0, 0);
      // (a flat's squash: its hubs where they are this frame, the wheel down on its rim — nothing else poses a
      // trailer's wheels; a car's are cars.ts's, per frame, for the same reason)
      if (t.dm.parts & FLAT_BITS) m.flatsTick?.(true);
    }
    const holes = w?.holes ?? "";
    if (holes !== (t.holesKey ?? "")) {
      t.holesKey = holes;
      m.setHoles?.(parseHoles(holes));
    }
  }

  /** (plan 151) the trailers drawn this frame: their key and their box's pose (cars.ts puts them on Jolt) */
  *boxes(): Generator<[object, { p: Vector3; q: Quaternion }]> {
    for (const [k, t] of this.on) if (t.seen === this.frame) yield [k, t.box];
  }

  /** (plan 151 phase 7) A far tractor (cars.ts's far model): its trailer a plain box behind it. */
  showFar(tractor: Object3D, rel: number) {
    const parent = tractor.parent;
    if (!parent) return;
    let f = this.far.get(tractor);
    if (!f) {
      FAR_GEO ??= farBox();
      FAR_MAT ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
      f = { mesh: new Mesh(FAR_GEO, FAR_MAT), seen: 0 };
      f.mesh.userData.still = true;
      this.far.set(tractor, f);
    }
    f.seen = this.frame;
    if (f.mesh.parent !== parent) parent.add(f.mesh);
    f.mesh.visible = tractor.visible;
    tractor.updateMatrix();
    local.makeRotationY(-rel).setPosition(TRAILER.hitch, 0, 0);
    tmp.multiplyMatrices(tractor.matrix, local);
    tmp.decompose(f.mesh.position, f.mesh.quaternion, f.mesh.scale);
  }

  /** (plan 158) A far dropped trailer: its plain box where it stands. */
  showFarAt(key: object, parent: Object3D, at: TrailerAt) {
    let f = this.far.get(key);
    if (!f) {
      FAR_GEO ??= farBox();
      FAR_MAT ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 });
      f = { mesh: new Mesh(FAR_GEO, FAR_MAT), seen: 0 };
      f.mesh.userData.still = true;
      this.far.set(key, f);
    }
    f.seen = this.frame;
    if (f.mesh.parent !== parent) parent.add(f.mesh);
    f.mesh.visible = true;
    const q = trailerQuat(at.yaw, at.pitch, at.roll);
    f.mesh.quaternion.set(q.x, q.y, q.z, q.w).multiply(flip);
    v1.set(0, -TRAILER.pin, 0).applyQuaternion(f.mesh.quaternion);
    f.mesh.position.copy(at.kingpin).add(v1);
  }

  /** (plan 158 phase 8) the trailers drawn (those kept from the last frame): their tractor's object, their model's root
   *  (its frame: on the ground under the kingpin, its nose −x, its right −z) */
  *drawn(): Generator<[string, Object3D]> {
    for (const t of this.on.values()) if (t.id && t.m.root.parent) yield [t.id, t.m.root];
  }
  /** …one's heading in the world (as a car's `a`), drawn */
  headingOf(id: string): number | null {
    for (const t of this.on.values())
      if (t.id === id) {
        fwd.set(-1, 0, 0).applyQuaternion(t.m.root.getWorldQuaternion(qt));
        return Math.atan2(fwd.z, fwd.x);
      }
    return null;
  }

  /** (the cargo bed's: a tractor's trailer model — or a dropped one's —, if it's drawn) */
  rootOf(key: object) {
    return this.on.get(key)?.m.root ?? null;
  }

  /** After the frame's lorries: the trailers of those not shown let go. */
  sweep() {
    for (const [k, t] of this.on)
      if (t.seen !== this.frame) {
        t.m.root.removeFromParent();
        t.m.dispose();
        this.on.delete(k);
      }
    for (const [k, f] of this.far)
      if (f.seen !== this.frame) {
        f.mesh.removeFromParent();
        this.far.delete(k);
      }
    this.frame++;
  }

  setEnv(env: Texture | null) {
    for (const t of this.on.values()) t.m.setEnv(env);
  }

  dispose() {
    for (const t of this.on.values()) {
      t.m.root.removeFromParent();
      t.m.dispose();
    }
    this.on.clear();
    for (const f of this.far.values()) f.mesh.removeFromParent();
    this.far.clear();
  }
}
