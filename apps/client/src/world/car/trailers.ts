import { type CarLook, TRAILER } from "@yutopia/shared/car";
import { Matrix4, type Texture, Vector3, type WebGLRenderer } from "three";
import { buildCar, carManifest } from "../tp/car/glb";
import type { Sedan } from "../tp/car/model";

// The lorry's trailer drawn (docs/plan/145-transport.md, F6a): its own model (tools/art/cars work.py → public/life/cars/
// lorry-trailer.glb: its origin on the ground under the kingpin, its nose −x as every car model's) hung behind each
// lorry's model in view — the tractor's frame, moved back to its fifth wheel (shared car/trailer.ts TRAILER.hitch) and
// turned by the trailer's angle (its yaw less the tractor's: the driver's own pull, the Vehicle's `trailer` eased for
// everyone else, the parked object's props). Kinematic, not on Jolt: a model and nothing else. Its wheels roll as its
// axles go; its tail lamps with the tractor's.

export const TRAILER_VARIANT = "lorry-trailer";

interface On {
  m: Sedan;
  seen: number;
  /** where its axles were last frame (to roll its wheels) */
  at: Vector3 | null;
  turn: number;
}

const tmp = new Matrix4();
const local = new Matrix4();
const v1 = new Vector3();
const fwd = new Vector3();

export class Trailers {
  private on = new Map<Sedan, On>();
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
      t = { m, seen: 0, at: null, turn: 0 };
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
    m.setLights({ beams: "off", tail: o.lit, brake: 0, reverse: false, ind: 0, dash: 0, dome: false });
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
  }
}
