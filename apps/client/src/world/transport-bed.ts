import { CAR_BODY } from "@yutopia/shared/car";
import { bedHolds, bedSpace, type ModelBed } from "@yutopia/shared/car/beds";
import type { PhysicsWorld } from "@yutopia/shared/physics";
import { box3 } from "@yutopia/shared/shapes";
import { BACK, BOX, CARGO, type CargoKind, LORRY_BACK, RULES } from "@yutopia/shared/transport";
import {
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";
import { cargoModel, cargoSize } from "./tp/cargo3d";

// (plan 145 F2a) A load's boxes in the back of the vehicle I drive, on Jolt: a little world of their own — the back's
// floor and walls (a pickup's bed open over its sides and tailgate; a van's, a boot's, a box truck's shut), the boxes
// dynamic in it — whose gravity each step is the vehicle's as its load feels it: the world's, less the vehicle's own
// acceleration, turned into the vehicle's frame. So they slide out in a hard turn, slam forward braking, jump on a bump;
// one that goes over the side of an open bed has spilled (the server lays it on the road), one that hits hard is
// knocked (the load's damage). Drawn in the vehicle's model, at their places in it — the body's frame (x ahead) is the
// model's turned half round (every car model's nose is −x: cars.ts FLIP). A lorry's are in its trailer: its frame,
// from the kingpin on the ground.

const STEP = 1 / 60;
/** (plan 151 phase 0) how many boxes a back draws on Jolt: a lorry's trailer more, a box truck's more than a van's —
 *  the rest of a big count not drawn, nor what wouldn't fit under its roof (bedHolds) */
export const maxBoxes = (kind: string): number => (kind === "lorry" ? 44 : kind === "boxtruck" ? 32 : 24);
const G = 9.81;
/** (plan 168 phase 5) how far over an open bed's walls its strap holds a load down (m: a stack rides above them) */
const STRAP_OVER = 0.55;
/** a hit this hard (m/s, a box's speed changed in one step) knocks it */
const KNOCK_DV = 2.2;

export interface Bed {
  /** the back's floor's length (from its tail forward), the width boxes are laid in (about zc: clear of what stands
   *  in from its sides), floor height over the ground, walls' height; open: a pickup's bed (its load can go over its
   *  sides) */
  x0: number;
  x1: number;
  w: number;
  zc: number;
  floor: number;
  wall: number;
  open: boolean;
  /** its side walls' inner faces (z: right +) — wider than w where something stands in from them (a wheel tub) */
  zl: number;
  zr: number;
  /** (plan 159 F1) the model's own floor, walls, roof and what stands in, as Jolt boxes [x0, y0, z0, x1, y1, z1] —
   *  none: the hand numbers' box — and its tailgate's or doors' (let down for a load longer than an open bed) */
  solids?: number[][];
  tail?: number[];
}
/** (plan 159 F1) A model's back as measured on the model (tools/art/cars/beds.py): shared/car/beds.ts's — the
 *  server counts what fits from the same numbers. */
export type { ModelBed };
/** how thick the Jolt walls are (outward from the model's inner faces: a box can't tunnel them) */
const WALL = 0.3;
/** (plan 159 F1) The back of a model as measured on it: the boxes laid between its walls, its walls on Jolt. */
export function bedFromModel(m: ModelBed): Bed {
  const sp = bedSpace(m);
  const top = (h: number) => (sp.open ? h : (m.roof as number));
  const solids: number[][] = [
    // (its floor, its front wall or headboard (open: up its cab's back), its tailgate or doors, its sides)
    [m.x0 - WALL, m.floor - WALL, m.zl - WALL, m.x1 + WALL, m.floor, m.zr + WALL],
    [m.x1, m.floor, m.zl - WALL, m.x1 + WALL, top(m.walls.front), m.zr + WALL],
    [m.x0 - WALL, m.floor, m.zl - WALL, m.x1 + WALL, top(m.walls.left), m.zl],
    [m.x0 - WALL, m.floor, m.zr, m.x1 + WALL, top(m.walls.right), m.zr + WALL],
    ...m.blocks,
  ];
  if (!sp.open)
    solids.push([m.x0 - WALL, m.roof as number, m.zl - WALL, m.x1 + WALL, (m.roof as number) + WALL, m.zr + WALL]);
  return {
    ...sp,
    zl: m.zl,
    zr: m.zr,
    solids,
    tail: [m.x0 - WALL, m.floor, m.zl - WALL, m.x0, top(m.walls.back), m.zr + WALL],
  };
}
/** The back of a vehicle: its model's as measured on it (plan 159), or its kind's from the hand numbers below. */
export function bedOf(kind: string, model?: ModelBed | null): Bed {
  if (model) return bedFromModel(model);
  const h = handBed(kind);
  return { ...h, zc: 0, zl: -h.w / 2, zr: h.w / 2 };
}
/** The back of each kind, in its own frame from the ground under its centre of gravity (x ahead) — the hand numbers
 *  of 2026-12-02, kept for a model with none measured (a scooter's box). */
function handBed(kind: string): Omit<Bed, "zc" | "zl" | "zr"> {
  const b =
    (CAR_BODY as Record<string, { ahead: number; behind: number; width: number; height: number }>)[kind] ??
    CAR_BODY.van;
  const w = b.width - 0.3;
  switch (kind) {
    case "pickup":
      return { x0: -b.behind + 0.15, x1: -b.behind + 1.85, w, floor: 0.95, wall: 0.45, open: true };
    case "van":
      return { x0: -b.behind + 0.2, x1: -b.behind + 2.7, w, floor: 0.55, wall: 1.25, open: false };
    case "boxtruck":
      return { x0: -b.behind + 0.15, x1: -b.behind + 5.0, w, floor: 1.05, wall: 2.3, open: false };
    case "lorry":
      // (its trailer's box, in the trailer's own frame: from the kingpin, x ahead — the doors LORRY_BACK behind it)
      return { x0: -LORRY_BACK + 0.12, x1: 1.0, w: 2.3, floor: 1.25, wall: 2.55, open: false };
    case "scooter":
      return { x0: -b.behind + 0.05, x1: -b.behind + 0.5, w: 0.42, floor: 0.75, wall: 0.4, open: false };
    default:
      // (a car's boot)
      return { x0: -b.behind + 0.2, x1: -b.behind + 1.15, w: w - 0.2, floor: 0.62, wall: 0.5, open: false };
  }
}

/** (plan 151) The i-th box's place in a back, laid in from the front (its frame: x ahead, from the ground under its
 *  centre of gravity), and its half sizes — the Jolt bed's and the still loads' (others' vehicles) alike. */
export function bedSlot(
  b: Bed,
  c: CargoKind,
  i: number,
): { x: number; y: number; z: number; half: [number, number, number] } {
  const [sx, sy, sz] = cargoSize(c);
  // (laid lengthwise along the back: its depth along x)
  const half: [number, number, number] = [sz / 2, sy / 2, sx / 2];
  // (a hand's width between them: each box its own, not one slab)
  const GAP = 0.03;
  const across = Math.max(1, Math.floor((b.w - 0.04 + GAP) / (sx + GAP)));
  const along = Math.max(1, Math.floor((b.x1 - b.x0 - 0.04 + GAP) / (sz + GAP)));
  const col = i % across;
  const row = Math.floor(i / across) % along;
  const tier = Math.floor(i / (across * along));
  const x = b.x1 - half[0] - 0.02 - row * (sz + GAP);
  const z = b.zc - b.w / 2 + half[2] + 0.02 + col * (sx + GAP);
  const y = b.floor + half[1] + 0.01 + tier * (sy + 0.01);
  return { x, y, z, half };
}
/** how many of a cargo's boxes a back holds (shared/car/beds.ts: the server's count is the same) */
export { bedHolds };

/** (plan 159 F1) The Jolt bed's statics: the model's own walls (bedFromModel), or the hand numbers' box — the floor,
 *  the front wall, the sides, the tail; shut: a roof too. Open: the sides and tailgate a bed's height. */
export function bedSolids(b: Bed, c?: CargoKind, back = 0) {
  // (a load longer than an open bed rides with its tailgate down, over it: a pickup's logs — plan 168 phase 5, F3a:
  // and a back left open, its doors' or its tailgate's wall gone; an open bed's load strapped down: a lid over it)
  const down = (!!c && b.open && cargoSize(c)[2] > b.x1 - b.x0 - 0.04) || !!(back & BACK.open);
  const t = 0.1;
  const { zl, zr } = b;
  const strap =
    b.open && back & BACK.strapped && !(back & BACK.open)
      ? [box3(b.x0 - t, zl - t, b.x1 + t, zr + t, b.floor + b.wall + STRAP_OVER, b.floor + b.wall + STRAP_OVER + t)]
      : [];
  if (b.solids) {
    const all = down || !b.tail ? b.solids : [...b.solids, b.tail];
    return [...all.map(([x0, y0, z0, x1, y1, z1]) => box3(x0, z0, x1, z1, y0, y1)), ...strap];
  }
  const solids = [
    box3(b.x0 - 0.3, zl - 0.3, b.x1 + 0.3, zr + 0.3, b.floor - t, b.floor),
    box3(b.x1, zl - t, b.x1 + t, zr + t, b.floor, b.floor + b.wall + (b.open ? 0.9 : 0)),
    box3(b.x0 - t, zl - t, b.x1, zl, b.floor, b.floor + b.wall),
    box3(b.x0 - t, zr, b.x1, zr + t, b.floor, b.floor + b.wall),
  ];
  if (!down) solids.push(box3(b.x0 - t, zl - t, b.x0, zr + t, b.floor, b.floor + b.wall));
  if (!b.open) solids.push(box3(b.x0 - t, zl - t, b.x1 + t, zr + t, b.floor + b.wall, b.floor + b.wall + t));
  return [...solids, ...strap];
}

/** (plan 151 F1a) A load seen still in a vehicle that isn't on my Jolt bed — someone else's, a parked one: its boxes
 *  at their slots, one InstancedMesh (one draw), in the model's frame like the bed's. */
/** (plan 168 phase 6, F4a) a box's state drawn: whole, dented (darker), ruined (dark, and crushed to this height) */
const TINT = [new Color(1, 1, 1), new Color(0.7, 0.66, 0.6), new Color(0.36, 0.32, 0.28)];
const CRUSH = 0.7;
let flagMat: MeshStandardMaterial | null = null;
/** a long load's red flag, at its end past an open bed's tail */
function flagOf(b: Bed, c: CargoKind): Mesh {
  flagMat ??= new MeshStandardMaterial({ color: 0xd0201a, roughness: 0.8, side: 2 });
  const f = new Mesh(new BoxGeometry(0.01, 0.3, 0.3), flagMat);
  const over = Math.max(0.2, cargoSize(c)[2] - (b.x1 - b.x0));
  f.position.set(b.x0 - over - 0.02, b.floor + 0.22, b.zc);
  f.name = "cargo-flag";
  return f;
}

/** (plan 168 phase 5) An open bed's ratchet straps, in the bed's frame: two bands over the load, down to its sides. */
let strapMat: MeshStandardMaterial | null = null;
function strapsOf(b: Bed, drop = 0): Group {
  strapMat ??= new MeshStandardMaterial({ color: 0xd08a12, roughness: 0.9, metalness: 0 });
  const g = new Group();
  g.name = "cargo-straps";
  const y = b.floor + b.wall + 0.32 - drop;
  const w = b.zr - b.zl + 0.08;
  for (const k of [0.3, 0.72]) {
    const x = b.x0 + (b.x1 - b.x0) * k;
    const over = new Mesh(new BoxGeometry(0.055, 0.012, w), strapMat);
    over.position.set(x, y, (b.zl + b.zr) / 2);
    g.add(over);
    for (const z of [b.zl - 0.04, b.zr + 0.04]) {
      const side = new Mesh(new BoxGeometry(0.055, 0.34, 0.012), strapMat);
      side.position.set(x, y - 0.17, z);
      g.add(side);
    }
  }
  return g;
}
const strapsOff = (g: Group | null) => {
  if (!g) return;
  g.removeFromParent();
  for (const m of g.children) (m as Mesh).geometry.dispose();
};

export class StillLoad {
  private straps: Group | null = null;
  /** (plan 168 phase 5) strapped down, or not */
  setStrap(on: boolean) {
    if (on === !!this.straps) return;
    strapsOff(this.straps);
    this.straps = on && this.bed.open ? strapsOf(this.bed) : null;
    if (this.straps) this.group.add(this.straps);
  }
  readonly group = new Group();
  private mesh: InstancedMesh | null = null;
  n = 0;
  private rev = -1;
  private readonly bed: Bed;
  constructor(
    readonly kind: string,
    readonly cargo: CargoKind,
    /** (plan 159) its model's back as measured (none: its kind's hand numbers) */
    readonly model: ModelBed | null = null,
  ) {
    this.bed = bedOf(kind, model);
    this.group.name = "cargo-still";
    this.group.rotation.y = Math.PI;
  }
  /** `rev`: cargo3d's model revision (the life GLB in: made again with it) */
  private states = "";
  private flag: Mesh | null = null;
  /** (plan 168 phase 6, F4a) `dent`, `ruin`: how many of them are dented, ruined — drawn darker, the ruined crushed */
  set(n: number, rev: number, dent = 0, ruin = 0) {
    const want = Math.min(maxBoxes(this.kind), bedHolds(this.bed, this.cargo), Math.max(0, n));
    const states = `${dent}|${ruin}`;
    if (want === this.n && rev === this.rev && states === this.states) return;
    this.n = want;
    this.rev = rev;
    this.states = states;
    // (a long load over an open bed's tail: a red flag on its end)
    if (!!want !== !!this.flag && RULES[this.cargo].long && this.bed.open) {
      this.flag?.removeFromParent();
      this.flag = want ? flagOf(this.bed, this.cargo) : null;
      if (this.flag) this.group.add(this.flag);
    }
    this.mesh?.removeFromParent();
    this.mesh?.dispose();
    this.mesh = null;
    if (!want) return;
    CargoBed.mat ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    const m = new InstancedMesh(cargoModel(this.cargo), CargoBed.mat, want);
    const b = this.bed;
    const M = new Matrix4();
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    const one = new Vector3(1, 1, 1);
    const crushed = new Vector3(1, CRUSH, 1);
    for (let i = 0; i < want; i++) {
      const at = bedSlot(b, this.cargo, i);
      // (the last laid in — the top, the tail's — are the ones that show it)
      const st = i >= want - ruin ? BOX.ruined : i >= want - ruin - dent ? BOX.dented : BOX.whole;
      M.compose(new Vector3(at.x, at.y - at.half[1], at.z), q, st === BOX.ruined ? crushed : one);
      m.setMatrixAt(i, M);
      if (dent || ruin) m.setColorAt(i, TINT[st]);
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    m.castShadow = true;
    this.group.add(m);
    this.mesh = m;
  }
  dispose() {
    this.mesh?.removeFromParent();
    this.mesh?.dispose();
    this.mesh = null;
    this.group.removeFromParent();
  }
}

interface Box {
  id: number;
  /** (plan 168 phase 6) tipped over already told (a churn) */
  tipped?: boolean;
  mesh: Object3D;
  half: [number, number, number];
  vel: [number, number, number];
}

/** (plan 145; moved here from transport.ts by plan 148 so three stays off the page) Where the boxes ride: the
 *  vehicle's model and body — a lorry's trailer's (turned `rel` off the tractor), once drawn. */
const trQ = new Quaternion();
const turn = new Quaternion();
const UP = new Vector3(0, 1, 0);
export function bedOn(car: {
  kind: string;
  root: Object3D;
  q: Quaternion;
  trailer?: { root: Object3D; rel: number } | null;
}): { root: Object3D; q: Quaternion } | null {
  if (car.kind !== "lorry") return { root: car.root, q: car.q };
  if (!car.trailer) return null;
  return { root: car.trailer.root, q: trQ.copy(car.q).multiply(turn.setFromAxisAngle(UP, -car.trailer.rel)) };
}

export class CargoBed {
  readonly key: string;
  private world: PhysicsWorld | null = null;
  private boxes: Box[] = [];
  private readonly group = new Group();
  private readonly bed: Bed;
  private readonly cog: number;
  private acc = 0;
  private lastV = new Vector3();
  private hasV = false;
  private felt = new Vector3(0, -G, 0);
  private readonly pose = new Float32Array(7);
  private readonly tmpV: [number, number, number] = [0, 0, 0];
  private readonly q = new Quaternion();
  private readonly a = new Vector3();
  private readonly down = new Vector3(0, -G, 0);
  private readonly at = new Vector3();
  /** a spill told the server: no box laid in again till its count's come back */
  private holdUntil = 0;
  private dead = false;
  static mat: MeshStandardMaterial | null = null;

  constructor(
    readonly vid: string,
    key: string,
    readonly kind: string,
    readonly cargo: CargoKind,
    cog: number,
    private readonly out: {
      spill: (n: number, x: number, y: number) => void;
      /** `tip`: one of them tipped over (plan 168 phase 6: a churn — spilled) */
      knock: (j: number, tip?: boolean) => void;
    },
    /** (plan 159) its model's back as measured (none: its kind's hand numbers) */
    model: ModelBed | null = null,
  ) {
    this.key = key;
    this.bed = bedOf(kind, model);
    this.cog = cog;
    this.group.name = "cargo-bed";
    // (the body's frame in the model's: turned half round)
    this.group.rotation.y = Math.PI;
  }

  async start(load: () => Promise<typeof import("@yutopia/shared/physics")>) {
    const P = await load();
    if (this.dead) return;
    const w = await P.PhysicsWorld.create(
      P.loadJolt,
      P.sizesFor({ statics: 12, things: maxBoxes(this.kind) + 4 }),
      () => {},
    );
    if (this.dead) {
      w.destroy();
      return;
    }
    this.world = w;
    w.setStatic("bed", bedSolids(this.bed, this.cargo, this.back));
  }
  /** (plan 168 phase 5) its back opened, shut, strapped (BACK's bits): its walls made again */
  private get tips() {
    return !!RULES[this.cargo].tips;
  }
  /** (plan 168 phase 6, F4a) how many of them are dented, ruined (the server's count): the last laid in drawn so */
  private states = "";
  setStates(dent: number, ruin: number) {
    const key = `${dent}|${ruin}|${this.boxes.length}`;
    if (key === this.states) return;
    this.states = key;
    const n = this.boxes.length;
    CargoBed.tints ??= [1, 2].map((s) => {
      const m = (CargoBed.mat as MeshStandardMaterial).clone();
      m.color.copy(TINT[s]);
      return m;
    });
    this.boxes.forEach((bx, i) => {
      const st = i >= n - ruin ? BOX.ruined : i >= n - ruin - dent ? BOX.dented : BOX.whole;
      const m = bx.mesh.children[0] as Mesh;
      if (!m) return;
      m.material = st === BOX.whole ? (CargoBed.mat as MeshStandardMaterial) : (CargoBed.tints?.[st - 1] ?? m.material);
      m.scale.y = st === BOX.ruined ? CRUSH : 1;
    });
  }
  static tints: MeshStandardMaterial[] | null = null;
  private back = 0;
  private straps: Group | null = null;
  setBack(bits: number) {
    if (bits === this.back) return;
    this.back = bits;
    this.world?.setStatic("bed", bedSolids(this.bed, this.cargo, bits));
    strapsOff(this.straps);
    this.straps = this.bed.open && bits & BACK.strapped && !(bits & BACK.open) ? strapsOf(this.bed, this.cog) : null;
    if (this.straps) this.group.add(this.straps);
  }

  /** As many boxes as the server says are aboard (up to maxBoxes drawn): more laid in from the front, fewer taken. */
  setCount(n: number, root: Object3D) {
    if (this.group.parent !== root) root.add(this.group);
    const want = Math.min(maxBoxes(this.kind), bedHolds(this.bed, this.cargo), Math.max(0, n));
    while (this.boxes.length > want) this.remove(this.boxes.length - 1);
    if (!this.world || performance.now() < this.holdUntil) return;
    while (this.boxes.length < want) if (!this.add()) break;
  }

  private add(): boolean {
    const w = this.world;
    if (!w) return false;
    const { x, y, z, half } = bedSlot(this.bed, this.cargo, this.boxes.length);
    const kg = Math.max(4, CARGO[this.cargo].size * 12);
    const id = w.addBox(half[0], half[1], half[2], x, y, z, kg);
    if (id === null) return false;
    CargoBed.mat ??= new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
    const holder = new Group();
    const m = new Mesh(cargoModel(this.cargo), CargoBed.mat);
    // (the model's origin is its bottom's middle, its depth along z: turned to lie along x, dropped to the centre)
    m.rotation.y = Math.PI / 2;
    m.position.y = -half[1];
    m.castShadow = true;
    holder.add(m);
    holder.position.set(x, y - this.cog, z);
    this.group.add(holder);
    this.boxes.push({ id, mesh: holder, half, vel: [0, 0, 0] });
    return true;
  }

  private remove(i: number) {
    const b = this.boxes[i];
    if (!b) return;
    this.world?.removeThing(b.id);
    b.mesh.removeFromParent();
    this.boxes.splice(i, 1);
  }

  /** A frame: the vehicle's (a lorry's: its trailer's) body orientation and velocity (three's, world; x ahead), the
   *  model its boxes are drawn in, how long since the last. */
  frame(dt: number, q: Quaternion, v: Vector3, root: Object3D) {
    const w = this.world;
    if (!w || this.dead) return;
    if (this.group.parent !== root) root.add(this.group);
    // the vehicle's acceleration (eased; a jump — the server put it somewhere — ignored)
    if (this.hasV && dt > 0) {
      this.a.copy(v).sub(this.lastV).divideScalar(dt);
      // (a teleport's jump — the server put it somewhere — ignored; a crash's kept, short of absurd)
      const m = this.a.length();
      if (m > 600) this.a.set(0, 0, 0);
      else if (m > 120) this.a.multiplyScalar(120 / m);
    } else this.a.set(0, 0, 0);
    this.lastV.copy(v);
    this.hasV = true;
    // felt: gravity less the acceleration, into the vehicle's frame
    const k = 1 - Math.exp(-dt * 18);
    const want = this.a.negate().add(this.down).applyQuaternion(this.q.copy(q).invert());
    this.felt.lerp(want, k);
    w.setGravity(this.felt.x, this.felt.y, this.felt.z);
    this.acc = Math.min(this.acc + dt, STEP * 4);
    while (this.acc >= STEP) {
      w.step(STEP);
      this.acc -= STEP;
    }
    const b = this.bed;
    let spilled = 0;
    let sx = 0;
    let sz = 0;
    for (let i = this.boxes.length - 1; i >= 0; i--) {
      const bx = this.boxes[i];
      if (!w.thingPose(bx.id, this.pose)) continue;
      const [x, y, z] = this.pose;
      // out over an open bed's side or tail, or fallen through: spilled
      const out = y < b.floor - 0.6 || x < b.x0 - 0.35 || z < b.zl - 0.35 || z > b.zr + 0.35;
      if (out) {
        spilled++;
        sx += x;
        sz += z;
        this.remove(i);
        continue;
      }
      bx.mesh.position.set(x, y - this.cog, z);
      bx.mesh.quaternion.set(this.pose[3], this.pose[4], this.pose[5], this.pose[6]);
      // (plan 168 phase 6: a churn on its side — its up no longer up)
      if (this.tips && !bx.tipped && 1 - 2 * (this.pose[3] ** 2 + this.pose[5] ** 2) < 0.35) {
        bx.tipped = true;
        this.out.knock(1, true);
      }
      // a hard hit: its speed changed a lot in a frame
      if (w.thingVel(bx.id, this.tmpV)) {
        const dv = Math.hypot(this.tmpV[0] - bx.vel[0], this.tmpV[1] - bx.vel[1], this.tmpV[2] - bx.vel[2]);
        bx.vel[0] = this.tmpV[0];
        bx.vel[1] = this.tmpV[1];
        bx.vel[2] = this.tmpV[2];
        if (dv > KNOCK_DV) this.out.knock(Math.min(1, (dv - KNOCK_DV) / 6));
      }
    }
    if (spilled) {
      // (where they went over: the vehicle's frame → the world's ground)
      this.group.updateWorldMatrix(true, false);
      const at = this.group.localToWorld(this.at.set(sx / spilled, 0, sz / spilled));
      this.holdUntil = performance.now() + 2500;
      this.out.spill(spilled, at.x, at.z);
    }
  }

  count(): number {
    return this.boxes.length;
  }

  dispose() {
    this.dead = true;
    for (let i = this.boxes.length - 1; i >= 0; i--) this.remove(i);
    this.group.removeFromParent();
    this.world?.destroy();
    this.world = null;
  }
}
