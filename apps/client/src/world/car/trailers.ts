import { type CarLook, TRAILER, TRAILER_BACK } from "@yutopia/shared/car";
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

export const TRAILER_VARIANT = "lorry-trailer";

interface On {
  m: Sedan;
  seen: number;
  /** its box's centre and turn in the world this frame (for its body on Jolt) */
  box: { p: Vector3; q: Quaternion };
  /** where its axles were last frame (to roll its wheels) */
  at: Vector3 | null;
  turn: number;
}

const tmp = new Matrix4();
const local = new Matrix4();
const v1 = new Vector3();
const fwd = new Vector3();

/** its box's middle in the model's frame (+x behind the kingpin, from the ground) — and its half sizes */
// (its front 1.6 m behind the kingpin: clear of its own tractor's hull, which is pulled on Jolt too)
const BOX_X = (TRAILER_BACK + 1.6) / 2;
const BOX_Y = (TRAILER.floor + TRAILER.height) / 2;
export const TRAILER_BOX = {
  hx: (TRAILER_BACK - 1.6) / 2,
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

export class Trailers {
  private on = new Map<Sedan, On>();
  private far = new Map<Object3D, { mesh: Mesh; seen: number }>();
  private frame = 0;

  /** A lorry's model shown this frame, its trailer at `rel` (rad): made the first time (once the manifest has it), hung
   *  behind it. */
  show(
    tractor: Sedan,
    rel: number,
    o: { renderer: WebGLRenderer; look: CarLook; env: Texture | null; level: "near" | "mid"; lit: boolean },
  ) {
    const parent = tractor.root.parent;
    if (!parent) return;
    let t = this.on.get(tractor);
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
      t = { m, seen: 0, at: null, turn: 0, box: { p: new Vector3(), q: new Quaternion() } };
      this.on.set(tractor, t);
    }
    t.seen = this.frame;
    const m = t.m;
    if (m.root.parent !== parent) parent.add(m.root);
    m.root.visible = tractor.root.visible;
    // the tractor's frame (in their shared parent's), back to the fifth wheel (the model's +x is behind), turned by the
    // trailer's angle (the model's y turns the other way to the world's heading: placeModel's π − a)
    tractor.root.updateMatrix();
    local.makeRotationY(-rel).setPosition(TRAILER.hitch, 0, 0);
    tmp.multiplyMatrices(tractor.root.matrix, local);
    tmp.decompose(m.root.position, m.root.quaternion, m.root.scale);
    // (its wheels rolled by how far its axles went along it)
    v1.set(TRAILER.axle, 0, 0).applyMatrix4(tmp);
    if (t.at) {
      fwd.set(-1, 0, 0).applyQuaternion(m.root.quaternion);
      const d = (v1.x - t.at.x) * fwd.x + (v1.z - t.at.z) * fwd.z;
      if (Math.abs(d) < 5) t.turn += d / TRAILER.wheelR;
    }
    t.at = (t.at ?? new Vector3()).copy(v1);
    for (const w of m.wheels) w.spin.rotation.z = t.turn * (w.turnK ?? 1);
    // (its box's middle: back from the kingpin half its length behind it, up half its height — the model's +x behind)
    m.root.updateMatrixWorld(true);
    t.box.p.set(BOX_X, BOX_Y, 0).applyMatrix4(m.root.matrixWorld);
    m.root.getWorldQuaternion(t.box.q);
    m.setLights({ beams: "off", tail: o.lit, brake: 0, reverse: false, ind: 0, dash: 0, dome: false });
  }

  /** (plan 151) the trailers drawn this frame: their tractor and their box's pose (cars.ts puts them on Jolt) */
  *boxes(): Generator<[Sedan, { p: Vector3; q: Quaternion }]> {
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

  /** (the cargo bed's: a tractor's trailer model, if it's drawn) */
  rootOf(tractor: Sedan) {
    return this.on.get(tractor)?.m.root ?? null;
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
