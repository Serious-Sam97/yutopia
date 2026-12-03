// A car's world on Jolt for the tests and the /dev/car bench (docs/plan/92-the-cars.md, phase 1):
// a CarWorld (heights, grounds, solids) made a Jolt world — its land in 32 m chunks round the car as
// it goes, its solids (posts, walls, trunks) as statics — with a car on it, stepped as the game
// steps its own (two collision steps a frame). Not for the game: the browser's world is its own
// (tp/physics3d.ts). Not in the car's index: it brings Jolt with it.

import { BikeDrive, bikeDefOf } from "../bike/drive.ts";
import { loadJolt } from "../physics/load.ts";
import { PhysicsWorld, sizesFor } from "../physics/world.ts";
import type { Solid3 } from "../shapes/index.ts";
import { Drive, defOf } from "./drive.ts";
import { hitchTrailer } from "./rig.ts";
import type { CarSpec } from "./specs.ts";
import {
  type CarState,
  type CarWorld,
  type Controls,
  createCar,
  HELPS,
  type Helps,
  type Solid,
  settle,
} from "./state.ts";

const CHUNK = 32;
const STEP = 0.5;
const RING = 3;

export class JoltCarWorld {
  private readonly built = new Set<string>();
  private readonly solidsBuilt = new Set<string>();
  readonly drives: (Drive | BikeDrive)[] = [];

  private constructor(
    readonly world: PhysicsWorld,
    readonly cw: CarWorld,
  ) {}

  /** (plan 143: the server's NPC drivers — more cars, more land, kinematic boxes for the cars it doesn't drive) */
  static async create(
    cw: CarWorld,
    n: { statics: number; things?: number; vehicles?: number } = { statics: 600, things: 16, vehicles: 16 },
  ): Promise<JoltCarWorld> {
    const world = await PhysicsWorld.create(loadJolt, sizesFor(n), () => {});
    return new JoltCarWorld(world, cw);
  }

  /** The land (and what stands on it) round (x, z). */
  around(x: number, z: number, ring = RING): void {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    let made = false;
    for (let dz = -ring; dz <= ring; dz++)
      for (let dx = -ring; dx <= ring; dx++) made = this.chunk(cx + dx, cz + dz) || made;
    if (made) this.world.settle();
  }
  private chunk(cx: number, cz: number): boolean {
    const k = `${cx},${cz}`;
    if (this.built.has(k)) return false;
    this.built.add(k);
    const n = CHUNK / STEP + 1;
    const h = new Float32Array(n * n);
    const x0 = cx * CHUNK;
    const z0 = cz * CHUNK;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = this.cw.height(x0 + i * STEP, z0 + j * STEP);
    this.world.setLand(`land:${k}`, { x0, z0, n, step: STEP, h });
    // its solids: the hard ones (soft ones — people, banks — are the drive's own)
    const out: Solid[] = [];
    this.cw.solids(x0 + CHUNK / 2, z0 + CHUNK / 2, CHUNK / 2, out);
    const s3: Solid3[] = [];
    for (const o of out) {
      if (o.soft || o.vx || o.vz || o.shove) continue;
      const key = `${o.kind}:${o.x.toFixed(2)},${o.z.toFixed(2)}`;
      if (this.solidsBuilt.has(key)) continue;
      if (Math.floor(o.x / CHUNK) !== cx || Math.floor(o.z / CHUNK) !== cz) continue;
      this.solidsBuilt.add(key);
      const y = this.cw.height(o.x, o.z);
      if (o.kind === "circle") s3.push({ t: "cyl", x: o.x, z: o.z, r: o.r ?? 0.2, y0: y - 1, y1: y + 4 });
      else s3.push({ t: "box", x: o.x, y: y + 1, z: o.z, hx: o.hx ?? 0.5, hy: 2.5, hz: o.hz ?? 0.5, a: -(o.a ?? 0) });
    }
    if (s3.length) this.world.setStatic(`solids:${k}`, s3, "wall");
    return true;
  }

  /** (plan 101) A bicycle of `spec` at (x, z) heading a, on its wheels, its rider on it. */
  addBike(spec: CarSpec, x: number, z: number, a = 0): BikeDrive {
    this.around(x, z);
    const s = createCar(spec, x, this.cw.height(x, z), z, a);
    settle(s, this.cw);
    const car = this.world.addCar(bikeDefOf(spec), s.p.x, s.p.y + 0.03, s.p.z, [s.q.x, s.q.y, s.q.z, s.q.w]);
    if (!car) throw new Error("no room for a bike");
    const d = new BikeDrive(s, car);
    this.drives.push(d);
    d.post(this.cw, 1 / 60);
    return d;
  }

  /** A car of `spec` at (x, z) heading a, on its wheels. */
  add(spec: CarSpec, x: number, z: number, a = 0): Drive {
    this.around(x, z);
    const s = createCar(spec, x, this.cw.height(x, z), z, a);
    settle(s, this.cw);
    const car = this.world.addCar(defOf(spec), s.p.x, s.p.y + 0.05, s.p.z, [s.q.x, s.q.y, s.q.z, s.q.w]);
    if (!car) throw new Error("no room for a car");
    const d = new Drive(s, car);
    this.drives.push(d);
    // (read once: where it is before the first step)
    d.post(this.cw, 1 / 60);
    return d;
  }

  /** (plan 158) The lorry with its trailer on its fifth wheel, turned `rel` off straight behind, `load` kg aboard. */
  addRig(spec: CarSpec, x: number, z: number, a = 0, rel = 0, load = 0): Drive {
    const d = this.add(spec, x, z, a);
    const t = hitchTrailer(this.world, d.car, spec, d.s, rel, load);
    if (!t) throw new Error("no room for a trailer");
    d.trailer = t;
    // (a moment to settle: its kingpin's weight on the fifth wheel, its wheels on the ground)
    d.prime();
    return d;
  }

  /** One frame: each car's driver, the world's step (two collision steps), each read back. */
  step(controls: Controls[] | Controls, dt = 1 / 60, helps: Helps = HELPS): void {
    this.drives.forEach((d, i) => {
      const c = Array.isArray(controls) ? (controls[i] ?? controls[0]) : controls;
      d.pre(c, this.cw, dt, helps);
    });
    this.world.step(dt, 2);
    for (const d of this.drives) {
      d.post(this.cw, dt);
      this.around(d.s.p.x, d.s.p.z, 2);
      // (plan 158: the land under a trailer, 9 m behind)
      if (d instanceof Drive && d.trailer) this.around(d.trailer.st.p.x, d.trailer.st.p.z, 2);
    }
  }

  /** (plan 143) A car taken off it. */
  remove(d: Drive | BikeDrive): void {
    const i = this.drives.indexOf(d);
    if (i < 0) return;
    this.drives.splice(i, 1);
    this.world.removeCar(d.car);
  }
  /** (plan 143) The land and its solids no car's near (more than `ring` chunks off every one): let go — a server's
   *  cars cross the whole map in an hour. */
  trim(ring = RING + 1): void {
    const at = this.drives.map((d) => [Math.floor(d.s.p.x / CHUNK), Math.floor(d.s.p.z / CHUNK)]);
    for (const k of [...this.built]) {
      const [cx, cz] = k.split(",").map(Number);
      if (at.some(([x, z]) => Math.abs(x - cx) <= ring && Math.abs(z - cz) <= ring)) continue;
      this.built.delete(k);
      this.world.remove(`land:${k}`);
      this.world.remove(`solids:${k}`);
      for (const sk of [...this.solidsBuilt]) {
        const [sx, sz] = sk
          .slice(sk.indexOf(":") + 1)
          .split(",")
          .map(Number);
        if (Math.floor(sx / CHUNK) === cx && Math.floor(sz / CHUNK) === cz) this.solidsBuilt.delete(sk);
      }
    }
  }

  /** Seconds of the same controls. */
  run(
    c: Controls | ((s: CarState, t: number) => Controls),
    seconds: number,
    helps: Helps = HELPS,
    each?: (s: CarState, t: number) => boolean | undefined,
  ): number {
    const n = Math.round(seconds * 60);
    for (let i = 0; i < n; i++) {
      this.step(typeof c === "function" ? c(this.drives[0].s, i / 60) : c, 1 / 60, helps);
      if (each?.(this.drives[0].s, (i + 1) / 60)) return (i + 1) / 60;
    }
    return seconds;
  }

  dispose(): void {
    this.world.destroy();
  }
}
