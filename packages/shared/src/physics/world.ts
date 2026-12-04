// The physics world (docs/plan/50-the-volume.md, B): Jolt, the same on the world server and in
// the browser, built from the same data (./build.ts). The one owner of every Jolt object
// (guardrail 3): bodies, shapes, characters and the scratch objects are made and destroyed here,
// nowhere else — feature code asks it things and never touches the Jolt module.
//
// Guardrails (docs/plan/50, "Guardrails"):
//   1. Sizes, never an abort: mMaxBodies, pairs and contacts fixed at creation from the world's
//      own counts (sizesFor: ×2 headroom); every add checked first — past the limit it's refused
//      and logged, never handed to Jolt (whose temp allocator, run out, aborts the process). And
//      its memory: our build's heap (packages/jolt: the published one's is a fixed 128 MB) starts
//      at 16 MB and grows to HEAP_MAX (a world ~14 MB empty, the whole game's ~34 MB, ~15 MB a
//      room with the land round one person — plan 72 phase 7); running out aborts Jolt for good —
//      so a world isn't made, nor an add made, without MIN_FREE left of HEAP_MAX.
//   2. Continuous collision on everything that moves by itself: a thing (addThing) is always
//      EMotionQuality_LinearCast (without it 81 of 400 balls fell through the land).
//   3. One owner, scratch objects made once and reused; the long session's heap flat
//      (tools/physics-bench, `pnpm physics`).
//   4. Determinism: Jolt pinned at 1.1.1 with the bench's hashes (`pnpm physics`).
//
// Coordinates as the shapes' (shared/shapes): x, z the building's (z = map y), y up, metres.

import type Jolt from "jolt-physics";
import type { Solid3, SolidBox3 } from "../shapes/index.ts";
import { type CarDef, PulledCar, WorldCar } from "./car.ts";
import type { JoltModule } from "./load.ts";
import { BODY } from "./size.ts";

/** A ragdoll's part (docs/plan/58 5d): a bone's body, set at its joint `at` (world, m) turned `q`
 *  (the bone's own turn: what it reads back is the bone's), a capsule of radius `r` from the joint
 *  along `end` (the bone's own space: to its child's joint), weighing `mass` kg. Jointed to its
 *  `parent` (−1: none) at `at`: `dir` the bone's way (world), `axis` its own x (world); a hinge about
 *  `axis` within `hinge` (rad, from how it's bent now: a knee, an elbow), else a cone of `cone` about
 *  `rest` (the way it hangs from its parent at rest, world) and a twist of ±`twist`. */
export interface RagPart {
  parent: number;
  at: [number, number, number];
  q: [number, number, number, number];
  end: [number, number, number];
  r: number;
  mass: number;
  dir: [number, number, number];
  axis: [number, number, number];
  rest?: [number, number, number];
  hinge?: [number, number];
  cone?: number;
  twist?: number;
}

/** A dangle's part (docs/plan/61): a box (`box`: half its sides) or a capsule (`r`, `h` half its
 *  length, along its own y), its centre `c` turned `q` (world), weighing `mass` kg; jointed to its
 *  `parent` (−1: the anchor) at `at` (world), `across` the way across it (world: a person's left) —
 *  let rise up its strap `slack` m (stretching back on a spring of `stretch` Hz), swung no further
 *  than `cone` (rad) forward, `back` back (for what lies on the body: into it), `coneAcross` out, twisted ±`twist`, against the joint's
 *  `friction` (N·m), drawn back to how it hung at first on a spring of `rest` Hz (what lies on the
 *  body). Its `drag`, `spin` (damping), `bounce`; the owner's stand-ins it never meets
 *  (`skip`). How hard it feels its anchor's moves at most (`feel`, m/s²): past it, they carry it
 *  along whole (a pole swing's 16 g, a dash's start — no body moves so, and no joint holds it). */
export interface DanglePart {
  parent: number;
  at: [number, number, number];
  c: [number, number, number];
  q: [number, number, number, number];
  box?: [number, number, number];
  r?: number;
  h?: number;
  mass: number;
  across?: [number, number, number];
  slack?: number;
  stretch?: number;
  cone: number;
  back?: number;
  coneAcross?: number;
  twist?: number;
  friction?: number;
  rest?: number;
  drag?: number;
  spin?: number;
  bounce?: number;
  skip?: number[];
  feel?: number;
}

/** What the world may hold, fixed when it's made (Jolt can't grow them). */
export interface Sizes {
  maxBodies: number;
  maxPairs: number;
  maxContacts: number;
}

/** Sizes for a world of this much, with ×2 headroom (build mode adds, things get dropped); `worn`: what
 *  swings on people near and their stand-ins (docs/plan/61). */
export function sizesFor(n: { statics: number; things?: number; vehicles?: number; worn?: number }): Sizes {
  const bodies = n.statics + (n.things ?? 0) + (n.vehicles ?? 0) + (n.worn ?? 0);
  const maxBodies = Math.max(1024, 2 * bodies);
  // (pairs and contacts: what moves touching what's near it — things and vehicles, a few each)
  const moving = (n.things ?? 0) + (n.vehicles ?? 0) + (n.worn ?? 0);
  const contacts = Math.max(4096, 2 * 8 * moving);
  return { maxBodies, maxPairs: contacts, maxContacts: contacts };
}

export interface PhysicsCounts {
  bodies: number;
  maxBodies: number;
  statics: number;
  things: number;
  vehicles: number;
  characters: number;
  /** adds refused for want of room (guardrail 1): anything but 0 wants bigger sizes */
  refused: number;
  /** Jolt's heap in use, bytes */
  heap: number;
  /** Jolt's heap as big as it's grown (the wasm memory: it never shrinks), bytes */
  heapTotal: number;
}

/** A thing that falls (docs/plan/50, F): a ball or a crate, its size in m. */
export type Thing = { kind: "ball"; r: number } | { kind: "crate"; h: number };

/** A land chunk's heights: n × n samples `step` m apart from (x0, z0), row by row (z). */
export interface Land {
  x0: number;
  z0: number;
  n: number;
  step: number;
  h: Float32Array;
}

/** What a body is, for what meets it (Jolt's object layers): furniture; what moves (things falling,
 *  vehicles); the land; the floors' slabs; locked doors (passed by whoever may); walls (the
 *  building's, the Grounds' things — what sight doesn't go through). */
export const LAYER = { solid: 0, moving: 1, land: 2, floor: 3, door: 4, wall: 5 } as const;
export type Layer = keyof typeof LAYER;
const MOVING = LAYER.moving;
/** How far over its top a ground cast starts (groundUnder) */
const LIFT = 0.002;
/** What a question or a body on the move meets: everything; through walls (an admin's power: only
 *  the floors and the land hold you); a ghost (through walls, flying: the floors too — up through
 *  a ceiling onto the next floor, docs/plan/50 D); tops (all but the land: what's stood on over
 *  it); the land; sight (walls, floors, doors, the land: not furniture, nothing moving — E). */
export type Mask = "all" | "clip" | "ghost" | "tops" | "land" | "sight";
const MEETS: Record<Mask, number[]> = {
  all: [0, 1, 2, 3, 4, 5],
  clip: [2, 3],
  ghost: [2],
  tops: [0, 1, 3, 4, 5],
  land: [2],
  sight: [2, 3, 4, 5],
};
// (a query's own layer, after the bodies' — no body is ever on one: it only says what it meets)
const QUERY: Record<Mask, number> = { all: 6, clip: 7, tops: 8, land: 9, sight: 10, ghost: 11 };
// (docs/plan/61: what's worn and swings — a bag, a ponytail — meets what's still and the bodies'
// stand-ins, never anything gameplay; the stand-ins meet only it; a dangle's anchor meets nothing)
const COSMETIC = 12;
const PROXY = 13;
const NONE = 14;
// (plan 58 5d: a ragdoll's parts meet what's still — the land, the floors, the walls, furniture —
// one another (its own parts but a joint's two: its group filter), never a body on the move — the
// walker's own character stood up on its own ragdoll)
const RAG = 15;
/** (plan 137 phase 8) a ragdoll motor's spring (Hz): stiff enough to hold a pose against its own weight, its pull capped by the
 *  torque it's given */
const RAG_MOTOR_HZ = 9;
const LAYERS = 16;

export { BODY } from "./size.ts";
/** Bodies a question or a body on the move goes through (locked doors its owner may pass). */
export interface Pass {
  readonly keys: string;
}
const BLOCK = 4; // the heightfield's block size (its side a multiple of it: padded with holes)
const DT = 1 / 60;
const MB = 1024 * 1024;
const MIN_FREE = 16 * MB; // Jolt's heap kept free: an add past this is refused (guardrail 1)
const NEW_WORLD = 24 * MB; // what making a world wants free: its temp allocator (10 MB), its tables

/** How far Jolt's heap can grow (packages/jolt/build.sh: MAXIMUM_MEMORY). */
const HEAP_MAX = 2048 * MB;
/** Jolt's heap: what's free of it (to HEAP_MAX, not just what it's taken from the system yet).
 *  Asking exactly walks its allocator (sGetFreeMemory: mallinfo) — a world's every add asked it, and
 *  a test's dozen worlds spent most of their time there (plan 72 phase 7) — so the heap's size is
 *  taken first: what's past it is free for sure (the heap grows), and only near HEAP_MAX is it
 *  asked exactly. */
function freeOf(J: JoltModule): number {
  const size = J.JoltInterface.prototype.sGetTotalMemory();
  const max = Math.max(size, HEAP_MAX);
  if (max - size > 8 * NEW_WORLD) return max - size;
  return max - (size - J.JoltInterface.prototype.sGetFreeMemory());
}

// (a way turned by a turn, x y z w: q · v · q⁻¹)
function rotate(q: ArrayLike<number>, x: number, y: number, z: number, out: number[]): number[] {
  const tx = 2 * (q[1] * z - q[2] * y);
  const ty = 2 * (q[2] * x - q[0] * z);
  const tz = 2 * (q[0] * y - q[1] * x);
  out[0] = x + q[3] * tx + (q[1] * tz - q[2] * ty);
  out[1] = y + q[3] * ty + (q[2] * tx - q[0] * tz);
  out[2] = z + q[3] * tz + (q[0] * ty - q[1] * tx);
  return out;
}

/** A dangle: its anchor, parts and joints; how hard each part feels the anchor's moves at most
 *  (0: all of them), and how the anchor carried each last step (the velocity it gave the point
 *  where the part was, and its spin — null till it's moved once). */
interface Dangle {
  anchor: Owned;
  parts: Owned[];
  joints: Jolt.Constraint[];
  feel: number[];
  rides: (Float64Array | null)[];
}

interface Owned {
  body: Jolt.Body;
  id: Jolt.BodyID;
}

export class PhysicsWorld {
  private readonly statics = new Map<string, Owned>();
  /** a static's or a vehicle's key by its body (what's stood on: underKey) */
  private readonly named = new Map<number, string>();
  private readonly things = new Map<number, Owned>();
  private readonly vehicles = new Map<string, Owned & { box: SolidBox3 }>();
  /** cars on Jolt (docs/plan/92): driven here, or pulled to another's driving */
  private readonly cars = new Set<WorldCar>();
  private readonly pulled = new Set<PulledCar>();
  private readonly carriers = new Map<string, Owned & { sig: string; at: [number, number, number] }>();
  /** who stood on a carrier when last moved: its key, and where it was then */
  private readonly rides = new Map<number, { key: string; at: [number, number, number] }>();
  private readonly chars = new Map<number, Jolt.CharacterVirtual>();
  private readonly rags = new Map<
    number,
    {
      parts: Owned[];
      joints: Jolt.Constraint[];
      filter: Jolt.GroupFilterTable;
      /** (plan 137 phase 8) each part's motor joint to its parent (null: the root), and the strength set last */
      motors: ({ hinge: Jolt.HingeConstraint } | { swing: Jolt.SwingTwistConstraint } | null)[];
      torque: Float32Array;
    }
  >();
  private nextRag = 1;
  private readonly dangles = new Map<number, Dangle>();
  private readonly proxies = new Map<number, { parts: Owned[]; filter: Jolt.GroupFilterTable; n: number }>();
  private nextDangle = 1;
  private nextThing = 1;
  private nextChar = 1;
  private refused = 0;
  private dead = false;
  // the one of each Jolt needs, made once
  private readonly jolt: Jolt.JoltInterface;
  private readonly system: Jolt.PhysicsSystem;
  private readonly bodies: Jolt.BodyInterface;
  private readonly charSettings: Jolt.CharacterVirtualSettings;
  private readonly walk: Jolt.ExtendedUpdateSettings;
  private readonly air: Jolt.ExtendedUpdateSettings;
  private readonly masks = {} as Record<Mask, { bp: Jolt.BroadPhaseLayerFilter; obj: Jolt.ObjectLayerFilter }>;
  private readonly bodyFilter: Jolt.BodyFilter;
  private readonly passes = new Map<string, { pass: Pass; filter: Jolt.BodyFilter }>();
  private readonly boxes = new Map<string, Jolt.Shape>();
  private readonly castSettings: Jolt.ShapeCastSettings;
  private readonly castHit: Jolt.CastShapeClosestHitCollisionCollector;
  private readonly shapeFilter: Jolt.ShapeFilter;
  // scratch, reused by every call
  private readonly v: Jolt.Vec3;
  private readonly zero: Jolt.Vec3;
  private readonly r: Jolt.RVec3;
  private readonly q: Jolt.Quat;
  private readonly ray: Jolt.RRayCast;
  private readonly hit: Jolt.CastRayClosestHitCollisionCollector;
  private readonly raySettings: Jolt.RayCastSettings;
  private readonly overlapHits: Jolt.CollideShapeAllHitCollisionCollector;
  private readonly overlapSettings: Jolt.CollideShapeSettings;
  private readonly one: Jolt.Vec3;
  private readonly spheres = new Map<number, Jolt.Shape>();

  private constructor(
    private readonly J: JoltModule,
    readonly sizes: Sizes,
    private readonly log: (msg: string) => void,
  ) {
    this.v = new J.Vec3(0, 0, 0);
    this.zero = new J.Vec3(0, 0, 0);
    this.one = new J.Vec3(1, 1, 1);
    this.r = new J.RVec3(0, 0, 0);
    this.q = new J.Quat(0, 0, 0, 1);
    const settings = new J.JoltSettings();
    settings.mMaxBodies = sizes.maxBodies;
    settings.mMaxBodyPairs = sizes.maxPairs;
    settings.mMaxContactConstraints = sizes.maxContacts;
    // what moves meets everything; each question's layer what its mask says. Two broadphase
    // layers: the still (walls, land, floors, doors) and the moving (and the questions')
    const pairs = new J.ObjectLayerPairFilterTable(LAYERS);
    for (const l of Object.values(LAYER)) pairs.EnableCollision(MOVING, l);
    for (const [m, q] of Object.entries(QUERY)) for (const l of MEETS[m as Mask]) pairs.EnableCollision(q, l);
    for (const l of [0, 2, 3, 4, 5, PROXY]) pairs.EnableCollision(COSMETIC, l);
    for (const l of [0, 2, 3, 4, 5, RAG]) pairs.EnableCollision(RAG, l);
    const bp = new J.BroadPhaseLayerInterfaceTable(LAYERS, 2);
    for (let l = 0; l < LAYERS; l++)
      bp.MapObjectToBroadPhaseLayer(l, new J.BroadPhaseLayer(l === MOVING || l === RAG || l >= QUERY.all ? 1 : 0));
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, pairs, LAYERS);
    this.jolt = new J.JoltInterface(settings);
    J.destroy(settings);
    this.system = this.jolt.GetPhysicsSystem();
    this.bodies = this.system.GetBodyInterface();
    for (const [m, q] of Object.entries(QUERY))
      this.masks[m as Mask] = {
        bp: new J.DefaultBroadPhaseLayerFilter(this.jolt.GetObjectVsBroadPhaseLayerFilter(), q),
        obj: new J.DefaultObjectLayerFilter(this.jolt.GetObjectLayerPairFilter(), q),
      };
    this.bodyFilter = new J.BodyFilter();
    this.castSettings = new J.ShapeCastSettings();
    this.castHit = new J.CastShapeClosestHitCollisionCollector();
    this.shapeFilter = new J.ShapeFilter();
    this.ray = new J.RRayCast();
    this.hit = new J.CastRayClosestHitCollisionCollector();
    this.raySettings = new J.RayCastSettings();
    this.overlapHits = new J.CollideShapeAllHitCollisionCollector();
    this.overlapSettings = new J.CollideShapeSettings();
    // a body (docs/plan/50 C): a capsule (BODY), its feet at its position; slopes to 45°; how high
    // it steps and how far down it's kept to the floor, each move's (shared/move's spec)
    this.walk = new J.ExtendedUpdateSettings();
    this.air = new J.ExtendedUpdateSettings();
    this.air.mWalkStairsStepUp = this.zero;
    this.air.mStickToFloorStepDown = this.zero;
    this.charSettings = new J.CharacterVirtualSettings();
    this.charSettings.mMaxSlopeAngle = (45 * Math.PI) / 180;
    const capsule = new J.CapsuleShapeSettings(BODY.h / 2 - BODY.r, BODY.r);
    this.v.Set(0, BODY.h / 2, 0);
    const up = new J.RotatedTranslatedShapeSettings(this.v, J.Quat.prototype.sIdentity(), capsule);
    const body = this.shape(up);
    if (!body) throw new Error("[physics] no body shape");
    this.charSettings.mShape = body;
    const plane = new J.Plane(J.Vec3.prototype.sAxisY(), -0.3);
    this.charSettings.mSupportingVolume = plane;
    J.destroy(plane);
    this.charSettings.mCharacterPadding = 0.02;
  }

  /** A world of these sizes; `log` hears what's refused (guardrail 1). Throws (never aborts) if
   *  Jolt's heap hasn't room for another. */
  static async create(load: () => Promise<JoltModule>, sizes: Sizes, log = (m: string) => console.warn(m)) {
    const J = await load();
    const free = freeOf(J);
    if (free < NEW_WORLD)
      throw new Error(`[physics] no room for a world: ${(free / MB).toFixed(1)} MB of Jolt's heap free`);
    return new PhysicsWorld(J, sizes, log);
  }

  // ── what's there ──
  private room(what: string): boolean {
    if (this.dead) return false;
    const free = freeOf(this.J);
    if (this.system.GetNumBodies() < this.sizes.maxBodies && free > MIN_FREE) return true;
    this.refused++;
    if (this.refused === 1 || this.refused % 100 === 0)
      this.log(
        `[physics] full (${this.sizes.maxBodies} bodies, ${(free / MB).toFixed(1)} MB of Jolt's heap free): ${what} refused (${this.refused} so far)`,
      );
    return false;
  }

  /** A shape from its settings, the settings gone; held once (Release it when done: a body holds
   *  its own). Null if Jolt wouldn't make it (logged). */
  private shape(s: Jolt.ShapeSettings): Jolt.Shape | null {
    const res = s.Create();
    const bad = res.HasError();
    const shape = bad ? null : res.Get();
    if (bad) this.log(`[physics] a shape refused: ${res.GetError().c_str()}`);
    shape?.AddRef();
    this.J.destroy(res);
    this.J.destroy(s);
    return shape;
  }

  /** A wrapper let go of (its C++ object freed or held elsewhere): Jolt's JS keeps every one it hands
   *  out in a cache by address, till destroyed — a body, its id, a shape, a compound's parts, made
   *  and dropped as the land streams round people, piled up there for good (the memory checker's
   *  soak, plan 72 phase 13). */
  private forget(...os: (object | null | undefined)[]): void {
    const J = this.J as unknown as {
      getCache(c: unknown): Record<number, unknown>;
      getClass(o: unknown): unknown;
      getPointer(o: unknown): number;
    };
    for (const o of os) if (o) delete J.getCache(J.getClass(o))[J.getPointer(o)];
  }
  /** A shape we made given up (a body holds its own), its wrapper with it. */
  private letGo(shape: Jolt.Shape): void {
    shape.Release();
    this.forget(shape);
  }

  private solidSettings(s: Solid3): Jolt.ShapeSettings | null {
    const J = this.J;
    if (s.t === "box") {
      const m = Math.min(s.hx, s.hy, s.hz);
      if (!(m > 0.001)) return null;
      this.v.Set(s.hx, s.hy, s.hz);
      return new J.BoxShapeSettings(this.v, Math.min(0.05, m * 0.5));
    }
    const hh = (s.y1 - s.y0) / 2;
    if (!(hh > 0.001 && s.r > 0.001)) return null;
    return new J.CylinderShapeSettings(hh, s.r, Math.min(0.05, s.r * 0.5, hh * 0.5));
  }

  private middle(s: Solid3): [number, number, number] {
    return s.t === "box" ? [s.x, s.y, s.z] : [s.x, (s.y0 + s.y1) / 2, s.z];
  }

  private turn(a: number): Jolt.Quat {
    // (about y as three.js's rotation.y: shared/shapes)
    this.q.Set(0, Math.sin(a / 2), 0, Math.cos(a / 2));
    return this.q;
  }

  private settings(shape: Jolt.Shape, x: number, y: number, z: number, a: number, motion: number, layer: number) {
    this.r.Set(x, y, z);
    return new this.J.BodyCreationSettings(shape, this.r, this.turn(a), motion, layer);
  }

  private make(bcs: Jolt.BodyCreationSettings, activate: boolean): Owned {
    const body = this.bodies.CreateBody(bcs);
    this.J.destroy(bcs);
    const id = body.GetID();
    this.bodies.AddBody(id, activate ? this.J.EActivation_Activate : this.J.EActivation_DontActivate);
    return { body, id };
  }

  // (its shape goes with it: the body held the only ref — shape() gave ours up once it was made)
  private drop(o: Owned) {
    this.bodies.RemoveBody(o.id);
    this.bodies.DestroyBody(o.id);
    this.forget(o.body, o.id);
  }

  /** Statics under a key (a chunk's Grounds, a floor's walls, a thing in the building): one body,
   *  a compound of them; again with the same key replaces them, none removes them. Each solid
   *  in world coords; the body sits at the first one's middle. False if refused. */
  setStatic(key: string, solids: Solid3[], layer: Layer = "solid"): boolean {
    this.remove(key);
    if (key.startsWith("door:")) this.dropPasses();
    if (!solids.length || !this.room(`statics ${key}`)) return false;
    const J = this.J;
    const [ox, oy, oz] = this.middle(solids[0]);
    const cs = new J.StaticCompoundShapeSettings();
    let n = 0;
    for (const s of solids) {
      const st = this.solidSettings(s);
      if (!st) continue;
      const [x, y, z] = this.middle(s);
      this.v.Set(x - ox, y - oy, z - oz);
      cs.AddShape(this.v, this.turn(s.t === "box" ? s.a : 0), st, 0);
      this.forget(st); // (the compound holds it now)
      n++;
    }
    if (!n) {
      J.destroy(cs);
      return false;
    }
    const shape = this.shape(cs);
    if (!shape) return false;
    this.keep(key, this.make(this.settings(shape, ox, oy, oz, 0, J.EMotionType_Static, LAYER[layer]), false));
    this.letGo(shape);
    return true;
  }

  /** The land under a key: a heightfield (its side padded to Jolt's block size with holes, so it
   *  ends where its chunk does — no flat skirt over the next one). */
  setLand(key: string, land: Land): boolean {
    this.remove(key);
    if (!this.room(`land ${key}`)) return false;
    const J = this.J;
    const n = Math.ceil(land.n / BLOCK) * BLOCK;
    const hs = new J.HeightFieldShapeSettings();
    this.v.Set(land.x0, 0, land.z0);
    hs.mOffset = this.v;
    this.v.Set(land.step, 1, land.step);
    hs.mScale = this.v;
    hs.mSampleCount = n;
    hs.mBlockSize = BLOCK;
    const samples = hs.mHeightSamples;
    samples.resize(n * n);
    const hole = J.HeightFieldShapeConstantValues.prototype.cNoCollisionValue;
    const at = samples.data();
    const out = new Float32Array(J.HEAPF32.buffer, J.getPointer(at), n * n);
    this.forget(samples, at); // (the settings' own: gone with them)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        // (plan 130: a NaN sample a hole — a basement's, a pool's)
        const v = i < land.n && j < land.n ? land.h[j * land.n + i] : hole;
        out[j * n + i] = Number.isNaN(v) ? hole : v;
      }
    const shape = this.shape(hs);
    if (!shape) return false;
    this.keep(key, this.make(this.settings(shape, 0, 0, 0, 0, J.EMotionType_Static, LAYER.land), false));
    this.letGo(shape);
    return true;
  }
  private keep(key: string, o: Owned): void {
    this.statics.set(key, o);
    this.named.set(o.id.GetIndexAndSequenceNumber(), key);
  }

  /** Statics gone (a key from setStatic or setLand). */
  remove(key: string): void {
    const o = this.statics.get(key);
    if (!o) return;
    this.named.delete(o.id.GetIndexAndSequenceNumber());
    this.drop(o);
    this.statics.delete(key);
    // (a door's body made again has another id: who passes which made again too)
    if (key.startsWith("door:")) this.dropPasses();
  }
  private dropPasses(): void {
    for (const p of this.passes.values()) this.J.destroy(p.filter);
    this.passes.clear();
  }

  has(key: string): boolean {
    return this.statics.has(key);
  }

  /** Every static key (the builders diff against it). */
  keys(): IterableIterator<string> {
    return this.statics.keys();
  }

  /** Once the statics are in (the broadphase sorted for queries). */
  settle(): void {
    this.system.OptimizeBroadPhase();
  }

  // ── things that fall (docs/plan/50 F; guardrail 2: LinearCast, always) ──
  /** A thing (a ball, a crate) let go at (x, y, z), moving `v` (plan 94 P1: thrown by a blast). */
  addThing(t: Thing, x: number, y: number, z: number, v?: [number, number, number]): number | null {
    if (!this.room(`a ${t.kind}`)) return null;
    const J = this.J;
    let st: Jolt.ShapeSettings;
    if (t.kind === "ball") st = new J.SphereShapeSettings(t.r);
    else {
      this.v.Set(t.h, t.h, t.h);
      st = new J.BoxShapeSettings(this.v, Math.min(0.05, t.h * 0.5));
    }
    const shape = this.shape(st);
    if (!shape) return null;
    const bcs = this.settings(shape, x, y, z, 0, J.EMotionType_Dynamic, MOVING);
    bcs.mMotionQuality = J.EMotionQuality_LinearCast;
    if (t.kind === "ball") bcs.mRestitution = 0.3;
    if (v) bcs.mLinearVelocity.Set(v[0], v[1], v[2]);
    const id = this.nextThing++;
    this.things.set(id, this.make(bcs, true));
    this.letGo(shape);
    return id;
  }

  thingAt(id: number, out: [number, number, number]): boolean {
    const o = this.things.get(id);
    if (!o) return false;
    const p = this.bodies.GetPosition(o.id);
    out[0] = p.GetX();
    out[1] = p.GetY();
    out[2] = p.GetZ();
    return true;
  }

  /** (plan 145) A box of half extents (hx, hy, hz) that falls and tumbles: a Transport load in a vehicle's back (the
   *  driver's own little world of them, client side). `kg` its mass; null if refused. */
  addBox(hx: number, hy: number, hz: number, x: number, y: number, z: number, kg = 20): number | null {
    if (!this.room("a box")) return null;
    const J = this.J;
    this.v.Set(hx, hy, hz);
    const shape = this.shape(new J.BoxShapeSettings(this.v, Math.min(0.03, Math.min(hx, hy, hz) * 0.4)));
    if (!shape) return null;
    const bcs = this.settings(shape, x, y, z, 0, J.EMotionType_Dynamic, MOVING);
    bcs.mMotionQuality = J.EMotionQuality_LinearCast;
    bcs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
    bcs.mMassPropertiesOverride.mMass = kg;
    bcs.mFriction = 0.55;
    bcs.mRestitution = 0.08;
    // (its world's pull changes every step — the vehicle's turns and stops: never asleep through one)
    bcs.mAllowSleeping = false;
    const id = this.nextThing++;
    this.things.set(id, this.make(bcs, true));
    this.letGo(shape);
    return id;
  }

  /** (plan 145) A thing's place (x y z) and turn (qx qy qz qw); false if it's gone. */
  thingPose(id: number, out: Float32Array): boolean {
    const o = this.things.get(id);
    if (!o) return false;
    const p = this.bodies.GetPosition(o.id);
    const q = this.bodies.GetRotation(o.id);
    out[0] = p.GetX();
    out[1] = p.GetY();
    out[2] = p.GetZ();
    out[3] = q.GetX();
    out[4] = q.GetY();
    out[5] = q.GetZ();
    out[6] = q.GetW();
    return true;
  }

  /** (plan 145) A thing's velocity (m/s); false if it's gone. */
  thingVel(id: number, out: [number, number, number]): boolean {
    const o = this.things.get(id);
    if (!o) return false;
    const v = this.bodies.GetLinearVelocity(o.id);
    out[0] = v.GetX();
    out[1] = v.GetY();
    out[2] = v.GetZ();
    return true;
  }

  /** (plan 145) The pull every body here feels (m/s²): a vehicle's back as its load feels it — gravity less the
   *  vehicle's own acceleration, in the vehicle's frame. */
  setGravity(x: number, y: number, z: number): void {
    this.v.Set(x, y, z);
    this.system.SetGravity(this.v);
  }

  thingAsleep(id: number): boolean {
    const o = this.things.get(id);
    return !!o && !this.bodies.IsActive(o.id);
  }

  removeThing(id: number): void {
    const o = this.things.get(id);
    if (!o) return;
    this.drop(o);
    this.things.delete(id);
  }

  // ── ragdolls (docs/plan/58 5d): a person gone limp — a body a bone, capsules jointed as the
  // skeleton is; the animation reads each part back as its bone ──
  /** A ragdoll from its parts (a bone each, see RagPart), all going at `vel`; null if refused. */
  addRagdoll(parts: RagPart[], vel: [number, number, number]): number | null {
    if (!parts.length || this.system.GetNumBodies() + parts.length >= this.sizes.maxBodies || !this.room("a ragdoll"))
      return null;
    const J = this.J;
    // (a part never meets the one it hangs from, nor that one's parent: the shoulder in the chest)
    const filter = new J.GroupFilterTable(parts.length);
    filter.AddRef();
    parts.forEach((p, i) => {
      for (let k = p.parent, n = 0; k >= 0 && n < 2; k = parts[k].parent, n++) filter.DisableCollision(i, k);
    });
    const id = this.nextRag++;
    const owned: Owned[] = [];
    const v3 = (x: [number, number, number]) => new J.Vec3(x[0], x[1], x[2]);
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const len = Math.hypot(p.end[0], p.end[1], p.end[2]) || 1e-3;
      // (the capsule along the bone from its joint: up its own y turned onto `end`, its middle halfway)
      const cap = new J.CapsuleShapeSettings(Math.max(0.01, len / 2 - p.r), p.r);
      const [dx, dy, dz] = [p.end[0] / len, p.end[1] / len, p.end[2] / len];
      const ax = [dz, 0, -dx];
      const s = Math.hypot(ax[0], ax[2]);
      const ang = Math.acos(Math.max(-1, Math.min(1, dy)));
      const sh = Math.sin(ang / 2);
      const rot =
        s > 1e-6
          ? new J.Quat((ax[0] / s) * sh, 0, (ax[2] / s) * sh, Math.cos(ang / 2))
          : new J.Quat(dy < 0 ? 1 : 0, 0, 0, dy < 0 ? 0 : 1);
      this.v.Set(p.end[0] / 2, p.end[1] / 2, p.end[2] / 2);
      const shape = this.shape(new J.RotatedTranslatedShapeSettings(this.v, rot, cap));
      J.destroy(rot);
      if (!shape) break;
      this.r.Set(p.at[0], p.at[1], p.at[2]);
      this.q.Set(p.q[0], p.q[1], p.q[2], p.q[3]);
      const bcs = new J.BodyCreationSettings(shape, this.r, this.q, J.EMotionType_Dynamic, RAG);
      bcs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
      bcs.mMassPropertiesOverride.mMass = p.mass;
      bcs.mMotionQuality = J.EMotionQuality_LinearCast;
      bcs.mLinearDamping = 0.15;
      bcs.mAngularDamping = 0.9;
      bcs.mFriction = 0.8;
      const g = new J.CollisionGroup(filter, id, i);
      bcs.mCollisionGroup = g;
      J.destroy(g);
      const o = this.make(bcs, true);
      this.letGo(shape);
      this.v.Set(vel[0], vel[1], vel[2]);
      this.bodies.SetLinearVelocity(o.id, this.v);
      owned.push(o);
    }
    const joints: Jolt.Constraint[] = [];
    const motors: ({ hinge: Jolt.HingeConstraint } | { swing: Jolt.SwingTwistConstraint } | null)[] = parts.map(
      () => null,
    );
    // (a motor's spring: stiff and critically damped — how hard it pulls is its torque's limit, set as it's driven)
    const motorOf = (m: Jolt.MotorSettings) => {
      m.mSpringSettings.mFrequency = RAG_MOTOR_HZ;
      m.mSpringSettings.mDamping = 1;
      m.mMinTorqueLimit = 0;
      m.mMaxTorqueLimit = 0;
    };
    if (owned.length === parts.length)
      parts.forEach((p, i) => {
        if (p.parent < 0) return;
        this.r.Set(p.at[0], p.at[1], p.at[2]);
        let c: Jolt.Constraint;
        if (p.hinge) {
          // (a knee, an elbow: about the bone's own x, its limits from where it's bent now)
          const s = new J.HingeConstraintSettings();
          s.mSpace = J.EConstraintSpace_WorldSpace;
          s.mPoint1 = s.mPoint2 = this.r;
          const h = v3(p.axis);
          const n = v3(p.dir);
          s.mHingeAxis1 = s.mHingeAxis2 = h;
          s.mNormalAxis1 = s.mNormalAxis2 = n;
          s.mLimitsMin = p.hinge[0];
          s.mLimitsMax = p.hinge[1];
          // (plan 137 phase 8: a motor toward the pose — off till driven, `driveRagdoll`)
          motorOf(s.mMotorSettings);
          c = s.Create(owned[p.parent].body, owned[i].body);
          J.destroy(h);
          J.destroy(n);
          J.destroy(s);
        } else {
          // (a hip, a shoulder, the neck, the back: a cone about where the bone hangs at rest, a twist)
          const s = new J.SwingTwistConstraintSettings();
          s.mSpace = J.EConstraintSpace_WorldSpace;
          s.mPosition1 = s.mPosition2 = this.r;
          const t1 = v3(p.rest ?? p.dir);
          const t2 = v3(p.dir);
          const pl = v3(p.axis);
          s.mTwistAxis1 = t1;
          s.mTwistAxis2 = t2;
          s.mPlaneAxis1 = s.mPlaneAxis2 = pl;
          s.mNormalHalfConeAngle = s.mPlaneHalfConeAngle = p.cone ?? 0.6;
          s.mTwistMinAngle = -(p.twist ?? 0.3);
          s.mTwistMaxAngle = p.twist ?? 0.3;
          motorOf(s.mSwingMotorSettings);
          motorOf(s.mTwistMotorSettings);
          c = s.Create(owned[p.parent].body, owned[i].body);
          J.destroy(t1);
          J.destroy(t2);
          J.destroy(pl);
          J.destroy(s);
        }
        c.AddRef();
        this.system.AddConstraint(c);
        joints.push(c);
        motors[i] = p.hinge
          ? { hinge: J.castObject(c, J.HingeConstraint) }
          : { swing: J.castObject(c, J.SwingTwistConstraint) };
      });
    this.rags.set(id, { parts: owned, joints, filter, motors, torque: new Float32Array(parts.length) });
    if (owned.length < parts.length) {
      this.removeRagdoll(id);
      return null;
    }
    return id;
  }

  /** A ragdoll's parts as they are: each its joint's place and its turn (x y z, qx qy qz qw). */
  ragdollParts(id: number, out: Float32Array): boolean {
    const R = this.rags.get(id);
    if (!R) return false;
    R.parts.forEach((o, i) => {
      const p = this.bodies.GetPosition(o.id);
      const q = this.bodies.GetRotation(o.id);
      out.set([p.GetX(), p.GetY(), p.GetZ(), q.GetX(), q.GetY(), q.GetZ(), q.GetW()], i * 7);
    });
    return true;
  }

  /** How fast its quickest part goes (m/s): near nought, it's come to rest. */
  ragdollSpeed(id: number): number {
    const R = this.rags.get(id);
    let top = 0;
    for (const o of R?.parts ?? []) {
      const v = this.bodies.GetLinearVelocity(o.id);
      top = Math.max(top, Math.hypot(v.GetX(), v.GetY(), v.GetZ()));
    }
    return top;
  }

  /** A blow to one of its parts (an impulse, N·s). */
  pushRagdoll(id: number, part: number, impulse: [number, number, number]): void {
    const o = this.rags.get(id)?.parts[part];
    if (!o) return;
    this.v.Set(impulse[0], impulse[1], impulse[2]);
    this.bodies.AddImpulse(o.id, this.v);
  }

  /** (plan 137 phase 8: the active ragdoll) Each part's motor driven toward its turn off its parent's part —
   *  `rel` x y z w per part (body space: the parent's turn times it is the part's, as a pose's joint is its bone's
   *  off its parent's) — as hard as `torque` (N·m, per part; 0 lets it go limp). The root (no parent) has none. */
  driveRagdoll(id: number, rel: Float32Array, torque: Float32Array): void {
    const R = this.rags.get(id);
    if (!R) return;
    const J = this.J;
    R.motors.forEach((m, i) => {
      if (!m) return;
      const k = torque[i] ?? 0;
      const was = R.torque[i];
      if (k <= 0) {
        if (was > 0) {
          if ("hinge" in m) m.hinge.SetMotorState(J.EMotorState_Off);
          else {
            m.swing.SetSwingMotorState(J.EMotorState_Off);
            m.swing.SetTwistMotorState(J.EMotorState_Off);
          }
          R.torque[i] = 0;
        }
        return;
      }
      this.q.Set(rel[i * 4], rel[i * 4 + 1], rel[i * 4 + 2], rel[i * 4 + 3]);
      if ("hinge" in m) {
        const ms = m.hinge.GetMotorSettings();
        ms.mMinTorqueLimit = -k;
        ms.mMaxTorqueLimit = k;
        if (was <= 0) m.hinge.SetMotorState(J.EMotorState_Position);
        m.hinge.SetTargetOrientationBS(this.q);
      } else {
        for (const ms of [m.swing.GetSwingMotorSettings(), m.swing.GetTwistMotorSettings()]) {
          ms.mMinTorqueLimit = -k;
          ms.mMaxTorqueLimit = k;
        }
        if (was <= 0) {
          m.swing.SetSwingMotorState(J.EMotorState_Position);
          m.swing.SetTwistMotorState(J.EMotorState_Position);
        }
        m.swing.SetTargetOrientationBS(this.q);
      }
      R.torque[i] = k;
    });
    // (a motor pulls only a body that's awake)
    for (const o of R.parts) this.bodies.ActivateBody(o.id);
  }

  /** (plan 137 phase 8) A push held on a part through the next step: a force (N, at its centre) and a torque (N·m) —
   *  the balance's "hand" holding the hips and the chest up while it can. */
  steerRagdoll(id: number, part: number, force: [number, number, number], torque?: [number, number, number]): void {
    const o = this.rags.get(id)?.parts[part];
    if (!o) return;
    const J = this.J;
    this.v.Set(force[0], force[1], force[2]);
    this.bodies.AddForce(o.id, this.v, J.EActivation_Activate);
    if (torque) {
      this.v.Set(torque[0], torque[1], torque[2]);
      this.bodies.AddTorque(o.id, this.v, J.EActivation_Activate);
    }
  }

  /** (plan 137 phase 8) Each part's velocity: its centre's (m/s) and its spin (rad/s), x y z each, six a part. */
  ragdollVels(id: number, out: Float32Array): boolean {
    const R = this.rags.get(id);
    if (!R) return false;
    R.parts.forEach((o, i) => {
      const v = this.bodies.GetLinearVelocity(o.id);
      const w = this.bodies.GetAngularVelocity(o.id);
      out.set([v.GetX(), v.GetY(), v.GetZ(), w.GetX(), w.GetY(), w.GetZ()], i * 6);
    });
    return true;
  }

  removeRagdoll(id: number): void {
    const R = this.rags.get(id);
    if (!R) return;
    for (const c of R.joints) {
      this.system.RemoveConstraint(c);
      c.Release();
    }
    for (const o of R.parts) this.drop(o);
    R.filter.Release();
    this.rags.delete(id);
  }

  // ── dangles (docs/plan/61): what's worn and swings — a bag on its strap, a ponytail. A chain of
  // bodies off a kinematic anchor moved to its bone; a person's stand-ins (proxies: kinematic
  // capsules moved to the bones) for it to rest and knock against ──
  /** A person's stand-ins: capsules (radius `r`, `h` half the length between their ends' centres,
   *  along their own y), kinematic, met only by dangles; null if refused. `room` subgroups are kept
   *  for the person's dangles (their parts' collisions with these filtered by addDangle's `skip`). */
  addProxies(caps: { r: number; h: number }[], room = 12): number | null {
    if (this.system.GetNumBodies() + caps.length >= this.sizes.maxBodies || !this.room("a body's stand-ins"))
      return null;
    const J = this.J;
    const filter = new J.GroupFilterTable(caps.length + room);
    filter.AddRef();
    const id = this.nextDangle++;
    const parts: Owned[] = [];
    caps.forEach((c, i) => {
      const shape = this.shape(
        c.h > 0.005 ? new J.CapsuleShapeSettings(c.h, Math.max(0.01, c.r)) : new J.SphereShapeSettings(c.r),
      );
      if (!shape) return;
      const bcs = this.settings(shape, 0, -100, 0, 0, J.EMotionType_Kinematic, PROXY);
      const g = new J.CollisionGroup(filter, id, i);
      bcs.mCollisionGroup = g;
      J.destroy(g);
      bcs.mFriction = 0.6;
      parts.push(this.make(bcs, true));
      this.letGo(shape);
    });
    this.proxies.set(id, { parts, filter, n: caps.length + room });
    return id;
  }

  /** Stand-ins to where the bones are now (x y z, qx qy qz qw each, world), reached over `dt` s —
   *  so what they knock goes at their speed. `snap`: put there, still (a teleport). */
  moveProxies(id: number, at: Float32Array, dt: number, snap = false): void {
    const P = this.proxies.get(id);
    if (!P) return;
    P.parts.forEach((o, i) => {
      this.moveTo(o, at, i * 7, dt, snap);
    });
  }

  private moveTo(o: Owned, at: Float32Array, k: number, dt: number, snap: boolean) {
    this.r.Set(at[k], at[k + 1], at[k + 2]);
    this.q.Set(at[k + 3], at[k + 4], at[k + 5], at[k + 6]);
    if (snap || dt <= 0) {
      this.bodies.SetPositionAndRotation(o.id, this.r, this.q, this.J.EActivation_Activate);
      this.bodies.SetLinearVelocity(o.id, this.zero);
      this.bodies.SetAngularVelocity(o.id, this.zero);
    } else this.bodies.MoveKinematic(o.id, this.r, this.q, dt);
  }

  removeProxies(id: number): void {
    const P = this.proxies.get(id);
    if (!P) return;
    for (const o of P.parts) this.drop(o);
    P.filter.Release();
    this.proxies.delete(id);
  }

  /** A dangle hung at `anchor` (x y z, qx qy qz qw: its bone's place and turn, world) from its
   *  parts (see DanglePart), of `owner`'s (addProxies: its parts don't meet the stand-ins in their
   *  `skip`), its parts in the owner's subgroups from `sub` (past the stand-ins' own: the caller's to
   *  keep apart, one dangle from another); null if refused. */
  addDangle(anchor: Float32Array, parts: DanglePart[], owner = 0, sub = 0): number | null {
    if (
      !parts.length ||
      this.system.GetNumBodies() + parts.length + 1 >= this.sizes.maxBodies ||
      !this.room("a dangle")
    )
      return null;
    const J = this.J;
    const P0 = this.proxies.get(owner);
    const P = P0 && sub >= P0.parts.length && sub + parts.length <= P0.n ? P0 : undefined;
    const shapeA = this.shape(new J.SphereShapeSettings(0.01));
    if (!shapeA) return null;
    const bA = this.settings(shapeA, anchor[0], anchor[1], anchor[2], 0, J.EMotionType_Kinematic, NONE);
    this.q.Set(anchor[3], anchor[4], anchor[5], anchor[6]);
    bA.mRotation = this.q;
    const a = this.make(bA, true);
    const owned: Owned[] = [];
    const joints: Jolt.Constraint[] = [];
    const v3 = (x: number[]) => new J.Vec3(x[0], x[1], x[2]);
    for (const [i, p] of parts.entries()) {
      let st: Jolt.ShapeSettings;
      if (p.box) {
        this.v.Set(p.box[0], p.box[1], p.box[2]);
        st = new J.BoxShapeSettings(this.v, Math.min(0.02, ...p.box.map((b) => b * 0.4)));
      } else st = new J.CapsuleShapeSettings(Math.max(0.005, p.h ?? 0.05), p.r ?? 0.03);
      const shape = this.shape(st);
      if (!shape) break;
      this.r.Set(p.c[0], p.c[1], p.c[2]);
      this.q.Set(p.q[0], p.q[1], p.q[2], p.q[3]);
      const bcs = new J.BodyCreationSettings(shape, this.r, this.q, J.EMotionType_Dynamic, COSMETIC);
      bcs.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia;
      bcs.mMassPropertiesOverride.mMass = p.mass;
      bcs.mMotionQuality = J.EMotionQuality_LinearCast;
      bcs.mLinearDamping = p.drag ?? 0.2;
      bcs.mAngularDamping = p.spin ?? 0.6;
      bcs.mFriction = 0.5;
      bcs.mRestitution = p.bounce ?? 0.1;
      bcs.mAllowSleeping = false;
      if (P) {
        const g = new J.CollisionGroup(P.filter, owner, sub + i);
        for (const k of p.skip ?? []) P.filter.DisableCollision(sub + i, k);
        // (the part it hangs from: never)
        if (p.parent >= 0) P.filter.DisableCollision(sub + i, sub + p.parent);
        bcs.mCollisionGroup = g;
        J.destroy(g);
      }
      const o = this.make(bcs, true);
      this.letGo(shape);
      owned.push(o);
      const from = p.parent >= 0 ? owned[p.parent].body : a.body;
      // its joint to what it hangs from (six ways, Jolt's: its x the way it hangs, up — the twist —
      // its y across): held at `at`, or let rise up its strap by `slack` m (a bag's strap gone slack:
      // it lifts in a jump's fall) and stretched on a spring; swung no further than `cone` fore and
      // aft, `coneAcross` out, twisted ±`twist`, all of it against the joint's `friction`
      const s = new J.SixDOFConstraintSettings();
      s.mSpace = J.EConstraintSpace_WorldSpace;
      this.r.Set(p.at[0], p.at[1], p.at[2]);
      s.mPosition1 = s.mPosition2 = this.r;
      const tw = [p.at[0] - p.c[0], p.at[1] - p.c[1], p.at[2] - p.c[2]];
      const tl = Math.hypot(tw[0], tw[1], tw[2]) || 1;
      const up = tw.map((x) => x / tl);
      // (across: the given way, made square to the hang)
      const g = p.across ?? [1, 0, 0];
      const dot = g[0] * up[0] + g[1] * up[1] + g[2] * up[2];
      let ac = [g[0] - dot * up[0], g[1] - dot * up[1], g[2] - dot * up[2]];
      const al = Math.hypot(ac[0], ac[1], ac[2]);
      ac = al > 1e-3 ? ac.map((x) => x / al) : [up[1], -up[0], 0];
      const X = v3(up);
      const Y = v3(ac);
      s.mAxisX1 = s.mAxisX2 = X;
      s.mAxisY1 = s.mAxisY2 = Y;
      J.destroy(X);
      J.destroy(Y);
      s.MakeFixedAxis(J.SixDOFConstraintSettings_EAxis_TranslationY);
      s.MakeFixedAxis(J.SixDOFConstraintSettings_EAxis_TranslationZ);
      const tx = J.SixDOFConstraintSettings_EAxis_TranslationX;
      if (p.slack) {
        s.SetLimitedAxis(tx, 0, p.slack);
        if (p.stretch) {
          const sp = s.get_mLimitsSpringSettings(tx);
          sp.mFrequency = p.stretch;
          sp.mDamping = 0.5;
        }
      } else s.MakeFixedAxis(tx);
      const across = p.coneAcross ?? p.cone;
      // (a pyramid's limits each their own: back and forward unalike — a cone's must match)
      s.mSwingType = J.ESwingType_Pyramid;
      const turns: [Jolt.SixDOFConstraintSettings_EAxis, number][] = [
        [J.SixDOFConstraintSettings_EAxis_RotationX, p.twist ?? 0.3],
        [J.SixDOFConstraintSettings_EAxis_RotationY, p.cone],
        [J.SixDOFConstraintSettings_EAxis_RotationZ, across],
      ];
      for (const [r, lim] of turns) {
        // (about across, + swings it back: no further than `back` that way)
        s.SetLimitedAxis(r, -lim, r === J.SixDOFConstraintSettings_EAxis_RotationY ? (p.back ?? lim) : lim);
        s.set_mMaxFriction(r, p.friction ?? 0);
        // (drawn back to how it hung at first on a spring of `rest` Hz: a tie lying on the shirt)
        if (p.rest) {
          const m = s.get_mMotorSettings(r).mSpringSettings;
          m.mFrequency = p.rest;
          m.mDamping = 1;
        }
      }
      const c = s.Create(from, o.body);
      J.destroy(s);
      if (p.rest) {
        const six = J.castObject(c, J.SixDOFConstraint);
        for (const [r] of turns) six.SetMotorState(r, J.EMotorState_Position);
      }
      c.AddRef();
      this.system.AddConstraint(c);
      joints.push(c);
    }
    this.letGo(shapeA);
    const id = this.nextDangle++;
    this.dangles.set(id, {
      anchor: a,
      parts: owned,
      joints,
      feel: parts.map((p) => p.feel ?? 0),
      rides: parts.map(() => null),
    });
    if (owned.length < parts.length) {
      this.removeDangle(id);
      return null;
    }
    return id;
  }

  /** A dangle's anchor to its bone now (x y z, qx qy qz qw, world), reached over `dt` s — what of
   *  the move its parts can't feel (past their `feel`) carried into them. */
  moveDangle(id: number, anchor: Float32Array, dt: number): void {
    const D = this.dangles.get(id);
    if (!D) return;
    if (dt > 0) this.carry(D, anchor, dt);
    else D.rides.fill(null);
    this.moveTo(D.anchor, anchor, 0, dt, false);
  }

  // Each part: how the anchor changes the velocity of a point riding it where the part is — its
  // own motion against the anchor turned with it, plus where the anchor takes that point this step
  // (its speeding up, its turning, the spin's pull in) — felt up to `feel`, the rest put in its
  // velocity as is: the joint only ever holds what a body could do to it.
  private carry(D: Dangle, a: Float32Array, dt: number) {
    if (!D.feel.some((f) => f > 0)) return;
    const B = this.bodies;
    const P = B.GetPosition(D.anchor.id);
    const p0 = [P.GetX(), P.GetY(), P.GetZ()];
    const Q = B.GetRotation(D.anchor.id);
    const q0 = [Q.GetX(), Q.GetY(), Q.GetZ(), Q.GetW()];
    // the anchor's turn this step (q1 · q0⁻¹), its spin from it
    const R = [
      a[6] * -q0[0] + a[3] * q0[3] + a[4] * -q0[2] - a[5] * -q0[1],
      a[6] * -q0[1] - a[3] * -q0[2] + a[4] * q0[3] + a[5] * -q0[0],
      a[6] * -q0[2] + a[3] * -q0[1] - a[4] * -q0[0] + a[5] * q0[3],
      a[6] * q0[3] - a[3] * -q0[0] - a[4] * -q0[1] - a[5] * -q0[2],
    ];
    if (R[3] < 0) for (let i = 0; i < 4; i++) R[i] = -R[i];
    const s = Math.hypot(R[0], R[1], R[2]);
    const f = s > 1e-9 ? (2 * Math.atan2(s, R[3])) / (s * dt) : 2 / dt;
    const w1 = [R[0] * f, R[1] * f, R[2] * f];
    const t = [0, 0, 0];
    D.parts.forEach((o, i) => {
      const feel = D.feel[i];
      if (!(feel > 0)) return;
      const C = B.GetPosition(o.id);
      const c = [C.GetX(), C.GetY(), C.GetZ()];
      // (where the anchor takes the point it's at: its velocity riding)
      rotate(R, c[0] - p0[0], c[1] - p0[1], c[2] - p0[2], t);
      const u = [(t[0] + a[0] - c[0]) / dt, (t[1] + a[1] - c[1]) / dt, (t[2] + a[2] - c[2]) / dt];
      const was = D.rides[i];
      const ride = was ?? new Float64Array(6);
      const pu = [ride[0], ride[1], ride[2]];
      const pw = [ride[3], ride[4], ride[5]];
      ride.set([...u, ...w1]);
      D.rides[i] = ride;
      if (!was) return;
      const L = B.GetLinearVelocity(o.id);
      const v = [L.GetX(), L.GetY(), L.GetZ()];
      // carried whole, it'd go: its own against the anchor, turned with it, plus the ride
      rotate(R, v[0] - pu[0], v[1] - pu[1], v[2] - pu[2], t);
      const dv = [t[0] + u[0] - v[0], t[1] + u[1] - v[1], t[2] + u[2] - v[2]];
      const n = Math.hypot(dv[0], dv[1], dv[2]);
      if (n <= feel * dt) return;
      const k = 1 - (feel * dt) / n;
      const W = B.GetAngularVelocity(o.id);
      const w = [W.GetX(), W.GetY(), W.GetZ()];
      rotate(R, w[0] - pw[0], w[1] - pw[1], w[2] - pw[2], t);
      this.v.Set(v[0] + dv[0] * k, v[1] + dv[1] * k, v[2] + dv[2] * k);
      B.SetLinearVelocity(o.id, this.v);
      this.v.Set(w[0] + (t[0] + w1[0] - w[0]) * k, w[1] + (t[1] + w1[1] - w[1]) * k, w[2] + (t[2] + w1[2] - w[2]) * k);
      B.SetAngularVelocity(o.id, this.v);
    });
  }

  /** A dangle's parts as they are: each its centre and its turn (x y z, qx qy qz qw). */
  dangleParts(id: number, out: Float32Array): boolean {
    const D = this.dangles.get(id);
    if (!D) return false;
    D.parts.forEach((o, i) => {
      const p = this.bodies.GetPosition(o.id);
      const q = this.bodies.GetRotation(o.id);
      out.set([p.GetX(), p.GetY(), p.GetZ(), q.GetX(), q.GetY(), q.GetZ(), q.GetW()], i * 7);
    });
    return true;
  }

  removeDangle(id: number): void {
    const D = this.dangles.get(id);
    if (!D) return;
    for (const c of D.joints) {
      this.system.RemoveConstraint(c);
      c.Release();
    }
    for (const o of D.parts) this.drop(o);
    this.drop(D.anchor);
    this.dangles.delete(id);
  }

  // ── vehicles: kinematic boxes the car sim moves (it stays their driver) ──
  setVehicle(id: string, box: SolidBox3): boolean {
    const J = this.J;
    const had = this.vehicles.get(id);
    if (had && had.box.hx === box.hx && had.box.hy === box.hy && had.box.hz === box.hz) {
      this.r.Set(box.x, box.y, box.z);
      this.bodies.SetPositionAndRotationWhenChanged(had.id, this.r, this.turn(box.a), J.EActivation_DontActivate);
      had.box = box;
      return true;
    }
    this.removeVehicle(id);
    if (!this.room(`vehicle ${id}`)) return false;
    const st = this.solidSettings(box);
    if (!st) return false;
    const shape = this.shape(st);
    if (!shape) return false;
    const o = this.make(this.settings(shape, box.x, box.y, box.z, box.a, J.EMotionType_Kinematic, MOVING), false);
    this.letGo(shape);
    this.vehicles.set(id, { ...o, box });
    this.named.set(o.id.GetIndexAndSequenceNumber(), id);
    return true;
  }

  removeVehicle(id: string): void {
    const o = this.vehicles.get(id);
    if (!o) return;
    this.named.delete(o.id.GetIndexAndSequenceNumber());
    this.drop(o);
    this.vehicles.delete(id);
  }

  vehicleIds(): IterableIterator<string> {
    return this.vehicles.keys();
  }

  // ── cars on Jolt (docs/plan/92-the-cars.md, phase 1): a body on a vehicle constraint ──
  /** A car of `def`, its centre of mass at (x, y, z) turned q; null if refused. */
  addCar(
    def: CarDef,
    x: number,
    y: number,
    z: number,
    q: [number, number, number, number],
    key?: string,
  ): WorldCar | null {
    // (its body, and room for what it meets)
    if (!this.room(`car ${key ?? ""}`)) return null;
    let car: WorldCar;
    try {
      car = new WorldCar(this.carHost(), def, { x, y, z, q });
    } catch (e) {
      this.log(`[physics] a car refused: ${(e as Error).message}`);
      return null;
    }
    this.cars.add(car);
    if (key) this.named.set(car.id.GetIndexAndSequenceNumber(), key);
    return car;
  }
  removeCar(car: WorldCar): void {
    if (!this.cars.has(car)) return;
    // (plan 158: a tractor takes its trailer with it; a trailer leaves its tractor's jaws empty)
    const child = this.unhitch(car);
    for (const [a, h] of this.hitches) if (h.b === car) this.unhitch(a);
    if (child) this.removeCar(child);
    this.cars.delete(car);
    this.named.delete(car.id.GetIndexAndSequenceNumber());
    car.destroy();
  }
  /** Someone else's car (or the Grounds' own vehicle): a body pulled to its driver's pose; null if refused. */
  addPulled(
    hull: CarDef["hull"],
    mass: number,
    x: number,
    y: number,
    z: number,
    q: [number, number, number, number],
    key?: string,
  ): PulledCar | null {
    if (!this.room(`pulled car ${key ?? ""}`)) return null;
    let car: PulledCar;
    try {
      car = new PulledCar(this.carHost(), hull, mass, { x, y, z, q });
    } catch (e) {
      this.log(`[physics] a pulled car refused: ${(e as Error).message}`);
      return null;
    }
    this.pulled.add(car);
    if (key) this.named.set(car.id.GetIndexAndSequenceNumber(), key);
    return car;
  }
  removePulled(car: PulledCar): void {
    if (!this.pulled.delete(car)) return;
    this.named.delete(car.id.GetIndexAndSequenceNumber());
    car.destroy();
  }
  /** Cars on Jolt here, driven or pulled. */
  carCount(): number {
    return this.cars.size + this.pulled.size;
  }
  /** (plan 161) Cars here that need the world stepped: every one driven on it, and the pulled ones that moved — a
   *  parked trailer's box, a car stood still across the street, kept the whole world stepped twice a frame. */
  carsMoving(): number {
    let n = this.cars.size;
    for (const p of this.pulled) if (p.moving) n++;
    return n;
  }

  // ── (plan 158) a trailer's kingpin locked in a tractor's fifth wheel: one six-way joint at `at` (the world's) — its
  // moves held, its turn about the tractor's up free to ±`yaw` (the cab's stop), rocked fore and aft ±`pitch`, rolled
  // ±`roll`; the two never meet each other (a group filter of their own: the trailer's nose over the chassis). The
  // trailer's the tractor's child: the tractor removed (removeCar), its trailer goes with it ──
  private readonly hitches = new Map<
    WorldCar,
    { b: WorldCar; joint: Jolt.Constraint; filter: Jolt.GroupFilterTable }
  >();
  // (its group ids far above the ragdolls' and the proxies': a filter only weighs two bodies of the same id)
  private nextHitch = 0x40000000;
  hitch(
    a: WorldCar,
    b: WorldCar,
    at: [number, number, number],
    up: [number, number, number],
    fwd: [number, number, number],
    lim: { yaw: number; pitch: number; roll: number; friction?: number },
  ): boolean {
    if (!this.cars.has(a) || !this.cars.has(b) || this.hitches.has(a) || a === b) return false;
    const J = this.J;
    const filter = new J.GroupFilterTable(2);
    filter.AddRef();
    filter.DisableCollision(0, 1);
    const id = this.nextHitch++;
    for (const [c, sub] of [
      [a, 0],
      [b, 1],
    ] as const) {
      const g = new J.CollisionGroup(filter, id, sub);
      this.bodies.SetCollisionGroup(c.id, g);
      J.destroy(g);
    }
    const s = new J.SixDOFConstraintSettings();
    s.mSpace = J.EConstraintSpace_WorldSpace;
    this.r.Set(at[0], at[1], at[2]);
    s.mPosition1 = s.mPosition2 = this.r;
    // (its x the tractor's up — the turn about the kingpin its twist —, its y the tractor's nose)
    const X = new J.Vec3(up[0], up[1], up[2]);
    const Y = new J.Vec3(fwd[0], fwd[1], fwd[2]);
    s.mAxisX1 = s.mAxisX2 = X;
    s.mAxisY1 = s.mAxisY2 = Y;
    J.destroy(X);
    J.destroy(Y);
    s.MakeFixedAxis(J.SixDOFConstraintSettings_EAxis_TranslationX);
    s.MakeFixedAxis(J.SixDOFConstraintSettings_EAxis_TranslationY);
    s.MakeFixedAxis(J.SixDOFConstraintSettings_EAxis_TranslationZ);
    s.mSwingType = J.ESwingType_Pyramid;
    s.SetLimitedAxis(J.SixDOFConstraintSettings_EAxis_RotationX, -lim.yaw, lim.yaw);
    s.SetLimitedAxis(J.SixDOFConstraintSettings_EAxis_RotationY, -lim.roll, lim.roll);
    s.SetLimitedAxis(J.SixDOFConstraintSettings_EAxis_RotationZ, -lim.pitch, lim.pitch);
    // (the plate's grease: a little friction against its turn)
    s.set_mMaxFriction(J.SixDOFConstraintSettings_EAxis_RotationX, lim.friction ?? 0);
    const joint = s.Create(a.body, b.body);
    J.destroy(s);
    joint.AddRef();
    this.system.AddConstraint(joint);
    this.hitches.set(a, { b, joint, filter });
    this.bodies.ActivateBody(a.id);
    this.bodies.ActivateBody(b.id);
    return true;
  }
  /** The tractor's trailer let go of (its kingpin out of the jaws): the joint gone, the two meeting again as any two
   *  bodies do. The trailer stays (its own to remove). */
  unhitch(a: WorldCar): WorldCar | null {
    const h = this.hitches.get(a);
    if (!h) return null;
    const J = this.J;
    this.hitches.delete(a);
    this.system.RemoveConstraint(h.joint);
    h.joint.Release();
    const none = new J.CollisionGroup();
    for (const c of [a, h.b]) if (this.cars.has(c)) this.bodies.SetCollisionGroup(c.id, none);
    J.destroy(none);
    h.filter.Release();
    return h.b;
  }
  /** The trailer on this tractor's fifth wheel, if any. */
  hitchedTo(a: WorldCar): WorldCar | null {
    return this.hitches.get(a)?.b ?? null;
  }
  private carHost() {
    return {
      J: this.J,
      system: this.system,
      bodies: this.bodies,
      layer: MOVING,
      forget: (...o: (object | null | undefined)[]) => this.forget(...o),
      shape: (st: Jolt.ShapeSettings) => this.shape(st),
      letGo: (sh: Jolt.Shape) => this.letGo(sh),
    };
  }
  /** What a body is called (a static's key, a vehicle's or a car's id), by its index and sequence. */
  nameOf(body: number): string | undefined {
    return this.named.get(body);
  }

  // ── carriers: what moves and carries whoever stands on it (a lift's car: docs/plan/72 phase 8) ──
  /** A carrier with its origin at (x, y, z), its solids its own (from that origin), holding you up
   *  as a slab does (layer floor). Again with the same solids it's moved there — whoever stood on it
   *  goes with it (moveCharacter). False if refused. */
  setCarrier(key: string, solids: Solid3[], x: number, y: number, z: number): boolean {
    const J = this.J;
    const sig = JSON.stringify(solids);
    const had = this.carriers.get(key);
    if (had && had.sig === sig) {
      if (had.at[0] !== x || had.at[1] !== y || had.at[2] !== z) {
        this.r.Set(x, y, z);
        this.bodies.SetPositionAndRotation(had.id, this.r, this.turn(0), J.EActivation_DontActivate);
        had.at = [x, y, z];
      }
      return true;
    }
    this.removeCarrier(key);
    if (!solids.length || !this.room(`carrier ${key}`)) return false;
    const cs = new J.StaticCompoundShapeSettings();
    for (const s of solids) {
      const st = this.solidSettings(s);
      if (!st) continue;
      const [sx, sy, sz] = this.middle(s);
      this.v.Set(sx, sy, sz);
      cs.AddShape(this.v, this.turn(s.t === "box" ? s.a : 0), st, 0);
      this.forget(st); // (the compound holds it now)
    }
    const shape = this.shape(cs);
    if (!shape) return false;
    const o = this.make(this.settings(shape, x, y, z, 0, J.EMotionType_Kinematic, LAYER.floor), false);
    this.letGo(shape);
    this.carriers.set(key, { ...o, sig, at: [x, y, z] });
    this.named.set(o.id.GetIndexAndSequenceNumber(), key);
    return true;
  }

  removeCarrier(key: string): void {
    const o = this.carriers.get(key);
    if (!o) return;
    this.named.delete(o.id.GetIndexAndSequenceNumber());
    this.drop(o);
    this.carriers.delete(key);
  }

  carrierKeys(): IterableIterator<string> {
    return this.carriers.keys();
  }

  // ── bodies (docs/plan/50 C; phase 3 moves people with them) ──
  addCharacter(x: number, y: number, z: number): number | null {
    if (this.dead) return null;
    this.r.Set(x, y, z);
    const ch = new this.J.CharacterVirtual(this.charSettings, this.r, this.J.Quat.prototype.sIdentity(), this.system);
    const id = this.nextChar++;
    this.chars.set(id, ch);
    return id;
  }

  /** Moved by its velocity (m/s) for dt, sliding along what's in the way. Walking: up a step
   *  `stepUp` high without a jump and kept to the floor down to `stickDown` (`walking` false: in
   *  the air, neither); `along`: walking on a slope it goes along the ground at the speed it's
   *  given across it (up and down hills at its own pace: docs/plan/56-the-controls.md H.3 —
   *  without, a slope eats the speed into it). What it meets: `mask`, less what `pass` lets it
   *  through. True: on the ground after. */
  moveCharacter(
    id: number,
    vx: number,
    vy: number,
    vz: number,
    dt: number,
    walking: boolean,
    o: { stepUp?: number; stickDown?: number; mask?: Mask; pass?: Pass | null; along?: boolean } = {},
  ): boolean {
    const ch = this.chars.get(id);
    if (!ch) return false;
    // stood on a carrier when last moved: on with it as far as it's gone since (a lift's car going
    // up the shaft lifts its riders as it goes; one going down lets them down with it)
    const ride = this.rides.get(id);
    if (ride) {
      const c = this.carriers.get(ride.key);
      if (c && (c.at[0] !== ride.at[0] || c.at[1] !== ride.at[1] || c.at[2] !== ride.at[2])) {
        const p = ch.GetPosition();
        this.r.Set(p.GetX() + c.at[0] - ride.at[0], p.GetY() + c.at[1] - ride.at[1], p.GetZ() + c.at[2] - ride.at[2]);
        ch.SetPosition(this.r);
      }
    }
    const on = this.moveOn(ch, vx, vy, vz, dt, walking, o);
    // (what it stands on now: a carrier's, kept with where that carrier is)
    const key = on ? this.named.get(ch.GetGroundBodyID().GetIndexAndSequenceNumber()) : undefined;
    const c = key ? this.carriers.get(key) : undefined;
    if (key && c) this.rides.set(id, { key, at: [c.at[0], c.at[1], c.at[2]] });
    else this.rides.delete(id);
    return on;
  }

  private moveOn(
    ch: Jolt.CharacterVirtual,
    vx: number,
    vy: number,
    vz: number,
    dt: number,
    walking: boolean,
    o: { stepUp?: number; stickDown?: number; mask?: Mask; pass?: Pass | null; along?: boolean },
  ): boolean {
    let up = vy;
    if (o.along && walking && ch.GetGroundState() === this.J.EGroundState_OnGround) {
      // the way across the ground lifted onto its plane (a walkable one: not a wall's side)
      const n = ch.GetGroundNormal();
      const ny = n.GetY();
      if (ny > 0.5) up = -(vx * n.GetX() + vz * n.GetZ()) / ny;
    }
    const m = this.masks[o.mask ?? "all"];
    if (walking) {
      this.v.Set(0, o.stepUp ?? 0.35, 0);
      this.walk.mWalkStairsStepUp = this.v;
      this.v.Set(0, -(o.stickDown ?? 0.5), 0);
      this.walk.mStickToFloorStepDown = this.v;
    }
    this.v.Set(vx, up, vz);
    ch.SetLinearVelocity(this.v);
    const pass = this.passFilter(o.pass);
    const temp = this.jolt.GetTempAllocator();
    const p0 = ch.GetPosition();
    const [x0, z0] = [p0.GetX(), p0.GetZ()];
    ch.ExtendedUpdate(dt, this.zero, walking ? this.walk : this.air, m.bp, m.obj, pass, this.shapeFilter, temp);
    // walking, held up short at a step it may walk up: onto it. (A capsule's round foot meets a kerb's
    // edge as a slope it can walk, not the wall Jolt walks stairs from: it slid up the edge, stopping
    // dead a frame first — a jog at a 15 cm stair or a 20 cm kerb stalled to 0. Jolt's own stair walk
    // gave up: a few centimetres on, a capsule's middle is still over the floor below.)
    const stepUp = o.stepUp ?? 0.35;
    if (walking && stepUp > 0) {
      const p1 = ch.GetPosition();
      const wx = vx * dt;
      const wz = vz * dt;
      const want = Math.hypot(wx, wz);
      const [x1, y1, z1] = [p1.GetX(), p1.GetY(), p1.GetZ()];
      // (how far it got the way it meant: sliding along a kerb's face at an angle isn't getting on)
      const [ux, uz] = want > 1e-4 ? [wx / want, wz / want] : [0, 0];
      const got = (x1 - x0) * ux + (z1 - z0) * uz;
      if (want > 1e-4 && got < want * 0.5) {
        // (the top just past its front, let down from a step's height over its feet)
        const top = this.groundUnder(
          x1 + ux * (BODY.r + 0.05),
          y1 + stepUp + 0.02,
          z1 + uz * (BODY.r + 0.05),
          0.04,
          stepUp + 0.02,
          o.mask,
          o.pass,
        );
        const nx = x1 + ux * (want - got);
        const nz = z1 + uz * (want - got);
        const room = top !== null && this.fits(nx, top + 0.01, nz, BODY.r - 0.03, BODY.h - 0.05, o.mask, o.pass);
        if (top !== null && top > y1 + 0.01 && top <= y1 + stepUp + 1e-3 && room) {
          this.r.Set(nx, top + 0.005, nz);
          ch.SetPosition(this.r);
        }
      }
    }
    const on = ch.GetGroundState() === this.J.EGroundState_OnGround;
    if (on || !walking) return on;
    // (off a stair's edge walking: down onto the tread, as the move steps down — Jolt's own update
    // only sticks when it was on the ground the whole update)
    this.v.Set(0, -(o.stickDown ?? 0.5), 0);
    return ch.StickToFloor(this.v, m.bp, m.obj, pass, this.shapeFilter, temp);
  }

  characterAt(id: number, out: [number, number, number]): boolean {
    const ch = this.chars.get(id);
    if (!ch) return false;
    const p = ch.GetPosition();
    out[0] = p.GetX();
    out[1] = p.GetY();
    out[2] = p.GetZ();
    return true;
  }

  placeCharacter(id: number, x: number, y: number, z: number): void {
    const ch = this.chars.get(id);
    if (!ch) return;
    this.rides.delete(id); // (put somewhere: not carried from where it stood)
    this.r.Set(x, y, z);
    ch.SetPosition(this.r);
  }

  removeCharacter(id: number): void {
    const ch = this.chars.get(id);
    if (!ch) return;
    this.rides.delete(id);
    this.J.destroy(ch);
    this.chars.delete(id);
  }

  // ── time ──
  /** On by `dt` s, in `steps` steps (Jolt's collision steps: what's on a quick-turned anchor — a
   *  badge on a chest that pitches — holds its limits the better for them, docs/plan/61). */
  step(dt = DT, steps = 1): void {
    if (!this.dead) this.jolt.Step(dt, steps);
  }

  // ── who goes through what (locked doors: their owner) ──
  /** Bodies under these keys gone through (a person's own locked doors); made once a set. */
  pass(keys: string[]): Pass | null {
    if (!keys.length) return null;
    const k = [...keys].sort().join("|");
    const had = this.passes.get(k);
    if (had) return had.pass;
    const J = this.J;
    const ids = new Set<number>();
    for (const key of keys) {
      const o = this.statics.get(key);
      if (o) ids.add(o.id.GetIndexAndSequenceNumber());
    }
    const filter = new J.BodyFilterJS();
    filter.ShouldCollide = (ptr: number) => !ids.has(J.wrapPointer(ptr, J.BodyID).GetIndexAndSequenceNumber());
    filter.ShouldCollideLocked = () => true;
    const pass: Pass = { keys: k };
    this.passes.set(k, { pass, filter });
    return pass;
  }
  private passFilter(p: Pass | null | undefined): Jolt.BodyFilter {
    return (p && this.passes.get(p.keys)?.filter) || this.bodyFilter;
  }

  // ── questions (where a body fits and what's under it: the move's, the server's check; reach
  //    and sight: docs/plan/50 E) ──
  /** How far along (ox, oy, oz) + (dx, dy, dz)·t the first solid is, t ≤ max (d a unit
   *  vector), or null. */
  rayHit(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    max: number,
    mask: Mask = "all",
  ): number | null {
    if (this.dead) return null;
    const m = this.masks[mask];
    this.ray.mOrigin.Set(ox, oy, oz);
    this.ray.mDirection.Set(dx * max, dy * max, dz * max);
    this.hit.Reset();
    this.system
      .GetNarrowPhaseQuery()
      .CastRay(this.ray, this.raySettings, this.hit, m.bp, m.obj, this.bodyFilter, this.shapeFilter);
    return this.hit.HadHit() ? this.hit.mHit.mFraction * max : null;
  }

  /** Nothing that stops sight (walls, floors, doors, the land) between two points (a hand and what
   *  it reaches for: docs/plan/50 E) — `skip` m short of the far one (its own surface). */
  sees(ax: number, ay: number, az: number, bx: number, by: number, bz: number, skip = 0.05): boolean {
    const d = Math.hypot(bx - ax, by - ay, bz - az);
    if (d <= skip) return true;
    return this.rayHit(ax, ay, az, (bx - ax) / d, (by - ay) / d, (bz - az) / d, d - skip, "sight") === null;
  }

  // an upright box r each way across and h tall (made once a size)
  private boxOf(r: number, h: number): Jolt.Shape | null {
    const k = `${r}|${h}`;
    let b = this.boxes.get(k);
    if (!b) {
      this.v.Set(r, h / 2, r);
      b = this.shape(new this.J.BoxShapeSettings(this.v, Math.min(0.02, r * 0.5, h * 0.25))) ?? undefined;
      if (!b) return null;
      this.boxes.set(k, b);
    }
    return b;
  }

  /** Nothing in an upright box r each way across, h tall, its foot at (x, y, z) — of what `mask`
   *  meets, less what `pass` goes through: a body fits there. */
  fits(x: number, y: number, z: number, r: number, h: number, mask: Mask = "all", pass?: Pass | null): boolean {
    if (this.dead) return true;
    const shape = this.boxOf(r, h);
    if (!shape) return true;
    const m = this.masks[mask];
    this.r.Set(x, y + h / 2, z);
    const at = this.J.RMat44.prototype.sTranslation(this.r);
    this.overlapHits.Reset();
    this.r.Set(0, 0, 0);
    this.system
      .GetNarrowPhaseQuery()
      .CollideShape(
        shape,
        this.one,
        at,
        this.overlapSettings,
        this.r,
        this.overlapHits,
        m.bp,
        m.obj,
        this.passFilter(pass),
        this.shapeFilter,
      );
    return this.overlapHits.mHits.size() === 0;
  }

  /** The top of what's under a square r each way across at (x, z): the highest no higher than
   *  `top`, down to `depth` below it (a thin box let down from there) — or null, nothing. */
  groundUnder(
    x: number,
    top: number,
    z: number,
    r: number,
    depth: number,
    mask: Mask = "all",
    pass?: Pass | null,
  ): number | null {
    if (this.dead) return null;
    const T = 0.01;
    const shape = this.boxOf(r, T);
    if (!shape) return null;
    const J = this.J;
    const m = this.masks[mask];
    // (from a hair over `top`: a surface right at it is met on the way down, not where it starts)
    const from = top + LIFT;
    this.r.Set(x, from + T / 2, z);
    this.v.Set(0, -(depth + LIFT), 0);
    const cast = new J.RShapeCast(shape, this.one, J.RMat44.prototype.sTranslation(this.r), this.v);
    this.castHit.Reset();
    this.r.Set(0, 0, 0);
    this.system
      .GetNarrowPhaseQuery()
      .CastShape(cast, this.castSettings, this.r, this.castHit, m.bp, m.obj, this.passFilter(pass), this.shapeFilter);
    J.destroy(cast);
    if (!this.castHit.HadHit()) return null;
    const f = this.castHit.mHit.mFraction;
    // (met where it starts: the box began inside something beside the body — a parked car's side
    // grazed by a corner — not on it; what's under the body's middle instead)
    if (f <= 1e-9 && r > 0.05) return this.groundUnder(x, top, z, Math.max(0.04, r / 2), depth, mask, pass);
    return from - f * (depth + LIFT);
  }

  /** What the last groundUnder stood on: its static's key (setStatic's, setLand's) or its
   *  vehicle's id — null if it hit nothing or something else (a body, a ragdoll). */
  underKey(): string | null {
    if (this.dead || !this.castHit.HadHit()) return null;
    return this.named.get(this.castHit.mHit.mBodyID2.GetIndexAndSequenceNumber()) ?? null;
  }

  /** How many solids a sphere at (x, y, z) touches. */
  overlaps(x: number, y: number, z: number, r: number): number {
    if (this.dead) return 0;
    const J = this.J;
    let shape = this.spheres.get(r);
    if (!shape) {
      shape = this.shape(new J.SphereShapeSettings(r)) ?? undefined;
      if (!shape) return 0;
      this.spheres.set(r, shape);
    }
    this.r.Set(x, y, z);
    const at = J.RMat44.prototype.sTranslation(this.r);
    this.overlapHits.Reset();
    this.r.Set(0, 0, 0);
    this.system
      .GetNarrowPhaseQuery()
      .CollideShape(
        shape,
        this.one,
        at,
        this.overlapSettings,
        this.r,
        this.overlapHits,
        this.masks.all.bp,
        this.masks.all.obj,
        this.bodyFilter,
        this.shapeFilter,
      );
    return this.overlapHits.mHits.size();
  }

  counts(): PhysicsCounts {
    const J = this.J;
    return {
      bodies: this.dead ? 0 : this.system.GetNumBodies(),
      maxBodies: this.sizes.maxBodies,
      statics: this.statics.size,
      things: this.things.size,
      vehicles: this.vehicles.size + this.cars.size + this.pulled.size,
      characters: this.chars.size,
      refused: this.refused,
      heap: J.JoltInterface.prototype.sGetTotalMemory() - J.JoltInterface.prototype.sGetFreeMemory(),
      heapTotal: J.JoltInterface.prototype.sGetTotalMemory(),
    };
  }

  /** Every solid near (x, z) as Jolt has it, its triangles' edges as line segments (x, y, z
   *  pairs) — the admins' debug view. At most `max` triangles. */
  debugLines(x: number, z: number, r: number, max = 400_000): Float32Array {
    const J = this.J;
    const out: number[] = [];
    let tris = 0;
    const box = J.AABox.prototype.sBiggest();
    const ids = new J.BodyIDVector();
    this.system.GetBodies(ids);
    const scale = new J.Vec3(1, 1, 1);
    const at = new J.Vec3(0, 0, 0);
    for (let i = 0; i < ids.size() && tris < max; i++) {
      const id = ids.at(i);
      // (Jolt hands these back in reused temporaries: read at once, never destroyed)
      const ts = this.bodies.GetTransformedShape(id);
      const com = ts.mShapePositionCOM;
      at.Set(com.GetX(), com.GetY(), com.GetZ());
      const bounds = ts.GetWorldSpaceBounds();
      const [x0, z0, x1, z1] = [bounds.mMin.GetX(), bounds.mMin.GetZ(), bounds.mMax.GetX(), bounds.mMax.GetZ()];
      // (by its bounds: a land chunk's or a long wall's reach)
      if (x1 < x - r || x0 > x + r || z1 < z - r || z0 > z + r) continue;
      const shape = this.bodies.GetShape(id);
      const t = new J.ShapeGetTriangles(shape, box, at, this.bodies.GetRotation(id), scale);
      const n = t.GetNumTriangles();
      // (a raw pointer into Jolt's heap: 3 vertices of 3 floats a triangle)
      const v = new Float32Array(J.HEAPF32.buffer, t.GetVerticesData() as number, n * 9);
      for (let k = 0; k < n && tris < max; k++, tris++) {
        const o = k * 9;
        for (const [a, c] of [
          [0, 3],
          [3, 6],
          [6, 0],
        ])
          out.push(v[o + a], v[o + a + 1], v[o + a + 2], v[o + c], v[o + c + 1], v[o + c + 2]);
      }
      J.destroy(t);
    }
    J.destroy(ids);
    J.destroy(scale);
    J.destroy(at);
    return Float32Array.from(out);
  }

  /** Everything gone, Jolt's memory with it. */
  destroy(): void {
    if (this.dead) return;
    const J = this.J;
    for (const id of [...this.chars.keys()]) this.removeCharacter(id);
    for (const id of [...this.rags.keys()]) this.removeRagdoll(id);
    for (const id of [...this.dangles.keys()]) this.removeDangle(id);
    for (const id of [...this.proxies.keys()]) this.removeProxies(id);
    for (const id of [...this.things.keys()]) this.removeThing(id);
    for (const id of [...this.vehicles.keys()]) this.removeVehicle(id);
    for (const c of [...this.cars]) this.removeCar(c);
    for (const c of [...this.pulled]) this.removePulled(c);
    for (const k of [...this.carriers.keys()]) this.removeCarrier(k);
    for (const k of [...this.statics.keys()]) this.remove(k);
    for (const s of [...this.spheres.values(), ...this.boxes.values()]) s.Release();
    this.spheres.clear();
    this.boxes.clear();
    this.dropPasses();
    for (const m of Object.values(this.masks)) {
      J.destroy(m.bp);
      J.destroy(m.obj);
    }
    this.charSettings.mShape.Release();
    for (const o of [
      this.walk,
      this.air,
      this.charSettings,
      this.bodyFilter,
      this.castSettings,
      this.castHit,
      this.shapeFilter,
      this.v,
      this.zero,
      this.one,
      this.r,
      this.q,
      this.ray,
      this.hit,
      this.raySettings,
      this.overlapHits,
      this.overlapSettings,
    ])
      J.destroy(o);
    J.destroy(this.jolt);
    this.dead = true;
  }
}
