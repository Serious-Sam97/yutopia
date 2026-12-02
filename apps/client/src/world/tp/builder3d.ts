import {
  type BuilderSelf,
  type ContractPiece,
  type Debris,
  LOG_PILE,
  type Material,
  pieceReady,
  SAW,
  SAW_MS,
  TOOL_RACK,
  type Tool,
  type TreeFall,
} from "@yutopia/shared/builder";
import type * as GroundsModule from "@yutopia/shared/grounds";
import type { PhysicsWorld } from "@yutopia/shared/physics";
import { box3 } from "@yutopia/shared/shapes";
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  FrontSide,
  Group,
  type InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  Shape,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { mixer as Mixer } from "../audio";
import { fallLook } from "./builder-poses";
import { tinted } from "./campus";
import { cargoModel } from "./cargo3d";
import { toolModel } from "./tools3d";
import type { ThirdPersonView } from "./view";

// (plan 148) The builder's work as it's seen, loaded when there's something of it to draw (world/builder.ts): the yard's
// dressing — the log pile, a stack of sawn timber, the saw bench (its round blade spinning while I saw), the tool rack
// with its three tools —; my contract's pieces as ghosts on the plot (a build's: bright when it's their turn, dim till
// then, gone once hammered; a demolition's ready pieces a red haze over the real ones); a felled tree falling (a copy of
// the land's own, about its foot, over FALL_MS: a weight's fall and a bounce) and lying, then gone into the logs; pieces
// knocked down as boxes on Jolt for a while; a blow's chips and its sound. Land coords: x, z on the land, y up.

type G = typeof GroundsModule;
const GHOST_H = 2.9;
const DEBRIS_S = 8;
const DEBRIS_MAX = 64;
const MAT_COLOUR: Record<Material, number> = { planks: 0xa8794a, bricks: 0xa04a32, glass: 0xbfe0f0 };

interface Fall {
  pivot: Group;
  tree: InstancedMesh;
  at: number;
  axis: Vector3;
  thud: boolean;
}
interface Chip {
  m: Mesh;
  v: Vector3;
  t: number;
}
interface Heap {
  group: Group;
  slot: number;
  boxes: { id: number; mesh: Mesh }[];
  at: number;
}

export class Builder3 {
  readonly root = new Group();
  private readonly mats: { vertex: MeshStandardMaterial };
  private readonly ghostOn = new MeshBasicMaterial({
    color: 0x8fd0ff,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    side: FrontSide,
  });
  private readonly ghostOff = new MeshBasicMaterial({
    color: 0x6a7f90,
    transparent: true,
    opacity: 0.1,
    depthWrite: false,
    side: FrontSide,
  });
  private readonly ghostDown = new MeshBasicMaterial({
    color: 0xff6a4a,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: FrontSide,
  });
  private readonly ghosts = new Group();
  private ghostSig = "";
  private blade: Mesh | null = null;
  private sawLog: Mesh | null = null;
  private sawUntil = 0;
  private sawFrom = 0;
  private spin = 0;
  private buzz: { o: OscillatorNode; g: GainNode } | null = null;
  private falls: Fall[] = [];
  private chips: Chip[] = [];
  private readonly chipGeo = new BoxGeometry(0.05, 0.03, 0.04);
  private readonly debrisGeo = new BoxGeometry(1, 1, 1);
  private readonly debrisMats = new Map<Material, MeshStandardMaterial>();
  private heaps: Heap[] = [];
  private world: PhysicsWorld | null = null;
  private worldLoading = false;
  private waiting: Debris[][] = [];
  private nextSlot = 0;
  private last = performance.now();
  private acc = 0;
  private readonly pose = new Float32Array(7);
  private dead = false;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
    private readonly mixer: typeof Mixer,
  ) {
    this.root.name = "builder";
    this.mats = {
      vertex: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }),
    };
    this.ghosts.name = "builder-ghosts";
    this.root.add(this.ghosts);
    this.yard();
    tp.scene.add(this.root);
  }

  private ground(x: number, z: number): number {
    return this.G.terrainAt(x, z);
  }
  private mesh(g: BufferGeometry, x: number, z: number, ry = 0, dy = 0): Mesh {
    const m = new Mesh(g, this.mats.vertex);
    m.position.set(x, this.ground(x, z) + dy, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    this.root.add(m);
    return m;
  }

  // ── the yard's dressing ──
  private yard() {
    // the log pile: three courses, the logs across the yard
    const log = cargoModel("log");
    const r = 0.16;
    const pile: BufferGeometry[] = [];
    for (const [row, n] of [
      [0, 4],
      [1, 3],
      [2, 2],
    ] as const)
      for (let i = 0; i < n; i++)
        pile.push(
          log
            .clone()
            .rotateY(Math.PI / 2)
            .translate((i - (n - 1) / 2) * r * 2.05, row * r * 1.75, (i % 2) * 0.12 - 0.06),
        );
    this.mesh(mergeGeometries(pile, false), LOG_PILE.x, LOG_PILE.y, 0.1, -0.02);
    for (const g of pile) g.dispose();
    // the timber stack: sawn planks in layers on bearers, by the pile
    const planks: BufferGeometry[] = [];
    for (let k = 0; k < 3; k++)
      planks.push(tinted(new BoxGeometry(0.1, 0.1, 1.6).translate(-1.3 + k * 1.3, 0.05, 0), 0x5a4232));
    for (let layer = 0; layer < 6; layer++)
      for (let i = 0; i < 6; i++)
        planks.push(
          tinted(
            new BoxGeometry(3.6, 0.05, 0.2).translate(0, 0.125 + layer * 0.07, -0.6 + i * 0.24),
            (layer + i) % 3 ? 0xc49a62 : 0xb48a52,
          ),
        );
    this.mesh(mergeGeometries(planks, false), LOG_PILE.x + 0.5, LOG_PILE.y + 4.2, 0, -0.02);
    for (const g of planks) g.dispose();
    // the saw bench before the sawmill's door: its table along x, the blade up through a slot in it
    const bench: BufferGeometry[] = [tinted(new BoxGeometry(2.8, 0.08, 0.9).translate(0, 0.86, 0), 0x6e6a62)];
    for (const [x, z] of [
      [-1.25, -0.36],
      [1.25, -0.36],
      [-1.25, 0.36],
      [1.25, 0.36],
    ])
      bench.push(tinted(new BoxGeometry(0.08, 0.82, 0.08).translate(x, 0.41, z), 0x3a3d42));
    bench.push(tinted(new BoxGeometry(0.5, 0.36, 0.5).translate(0, 0.6, 0), 0x2f5a8a));
    this.mesh(mergeGeometries(bench, false), SAW.x, SAW.y, 0);
    for (const g of bench) g.dispose();
    // (the blade: a disc on its axle across the table, its teeth round it — they show it turning)
    const disc: BufferGeometry[] = [tinted(new CylinderGeometry(0.34, 0.34, 0.012, 32).rotateX(Math.PI / 2), 0xb8bec6)];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      disc.push(
        tinted(
          new BoxGeometry(0.05, 0.035, 0.014).rotateZ(a + 0.4).translate(Math.cos(a) * 0.35, Math.sin(a) * 0.35, 0),
          i % 2 ? 0x8a9098 : 0x6a7078,
        ),
      );
    }
    disc.push(tinted(new CylinderGeometry(0.06, 0.06, 0.04, 12).rotateX(Math.PI / 2), 0x2a2a2a));
    disc.push(tinted(new BoxGeometry(0.2, 0.03, 0.016).translate(0.16, 0, 0), 0x9a3a2a));
    this.blade = this.mesh(mergeGeometries(disc, false), SAW.x, SAW.y, 0, 0.9 + 0.2);
    for (const g of disc) g.dispose();
    // (a log on the table while it's being sawn, fed through the blade)
    this.sawLog = this.mesh(log, SAW.x, SAW.y, Math.PI / 2, 0.9);
    this.sawLog.visible = false;
    // the tool rack at the foreman's: two posts, a rail, the three tools hung head down
    const rack: BufferGeometry[] = [
      tinted(new BoxGeometry(0.08, 1.7, 0.08).translate(-0.7, 0.85, 0), 0x5a4232),
      tinted(new BoxGeometry(0.08, 1.7, 0.08).translate(0.7, 0.85, 0), 0x5a4232),
      tinted(new BoxGeometry(1.6, 0.06, 0.1).translate(0, 1.55, 0), 0x5a4232),
    ];
    const hung: [Tool, number][] = [
      ["axe", -0.45],
      ["hammer", 0],
      ["sledge", 0.45],
    ];
    for (const [t, x] of hung) rack.push(toolModel(t).clone().rotateZ(Math.PI).translate(x, 1.55, 0.06));
    this.mesh(mergeGeometries(rack, false), TOOL_RACK.x, TOOL_RACK.y, Math.PI, -0.02);
    for (const g of rack) g.dispose();
  }

  /** The saw running till `until` (server ms): its blade spun up, a log through it, its whine. */
  sawing(until: number) {
    if (until === this.sawUntil) return;
    this.sawUntil = until;
    if (until > Date.now()) this.sawFrom = Date.now();
  }

  // ── my contract's ghosts ──
  contract(c: BuilderSelf["contract"]) {
    const sig = c ? `${c.id}|${c.kind}|${c.pieces.map((p) => (p.done ? 1 : 0)).join("")}` : "";
    if (sig === this.ghostSig) return;
    this.ghostSig = sig;
    for (const o of [...this.ghosts.children]) {
      o.removeFromParent();
      (o as Mesh).geometry?.dispose();
    }
    if (!c) return;
    const demolish = c.kind === "demolish";
    for (const p of c.pieces) {
      if (p.done) continue;
      const ready = pieceReady(c.pieces, p.id, demolish);
      // (a demolition's: only the pieces whose turn it is, over the real ones)
      if (demolish && !ready) continue;
      const mat = demolish ? this.ghostDown : ready ? this.ghostOn : this.ghostOff;
      const m = this.ghost(p, c.pieces, demolish ? 0.06 : 0);
      if (!m) continue;
      m.material = mat;
      m.renderOrder = 3;
      this.ghosts.add(m);
    }
  }
  private ghost(p: ContractPiece, all: readonly ContractPiece[], grow: number): Mesh | null {
    if (p.kind === "wall" && p.line) {
      const [a, b] = p.line;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const m = new Mesh(new BoxGeometry(len + grow, GHOST_H + grow, 0.22 + grow * 2));
      m.position.set(p.x, p.z, p.y);
      m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      return m;
    }
    if ((p.kind === "floor" || p.kind === "roof") && p.ring && p.ring.length > 2) {
      const sh = new Shape(p.ring.map(([x, y]) => new Vector2(x - p.x, y - p.y)));
      const g = new ExtrudeGeometry(sh, { depth: 0.1 + grow, bevelEnabled: false }).rotateX(Math.PI / 2);
      const m = new Mesh(g);
      m.position.set(p.x, p.z + 0.1, p.y);
      return m;
    }
    if (p.kind === "opening") {
      // (along the wall it goes in)
      const w = all.find((q) => q.id === p.needs[0])?.line;
      const m = new Mesh(new BoxGeometry(1 + grow, 2 + grow, 0.32 + grow));
      m.position.set(p.x, p.z, p.y);
      if (w) m.rotation.y = -Math.atan2(w[1][1] - w[0][1], w[1][0] - w[0][0]);
      return m;
    }
    // (the furniture: a marker where it goes)
    const m = new Mesh(new OctahedronGeometry(0.35));
    m.position.set(p.x, p.z + 0.8, p.y);
    m.userData.spin = true;
    return m;
  }

  // ── a felled tree ──
  fall(f: TreeFall) {
    const tree = this.tp.around.grounds?.treeCopy({ x: f.x, z: f.z, y: f.y, kind: f.kind, s: f.s, ry: f.ry });
    if (!tree) return;
    const pivot = new Group();
    pivot.position.set(f.x, f.y, f.z);
    pivot.add(tree);
    this.root.add(pivot);
    const dir = new Vector3(Math.cos(f.yaw), 0, Math.sin(f.yaw));
    const axis = new Vector3(0, 1, 0).cross(dir).normalize();
    // (begun on the server's clock: a late word joins it part way)
    const late = Math.max(0, Math.min(2000, Date.now() - f.at));
    this.falls.push({ pivot, tree, at: performance.now() - late, axis, thud: false });
    this.sound("creak", f.x, f.z);
  }

  // ── a blow: chips and its sound ──
  blow(x: number, y: number, z: number, tool: Tool, what: "wood" | "stone") {
    const n = tool === "hammer" ? 3 : 8;
    const col = what === "wood" ? 0xd8b98a : 0x9a8a7a;
    for (let i = 0; i < n; i++) {
      const m = new Mesh(this.chipGeo, new MeshBasicMaterial({ color: col }));
      m.position.set(x, z, y);
      this.root.add(m);
      const a = Math.random() * Math.PI * 2;
      const s = 1.2 + Math.random() * 2;
      this.chips.push({ m, v: new Vector3(Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s), t: 0 });
    }
    this.sound(tool === "axe" ? "chop" : tool === "hammer" ? "tap" : "thud", x, y);
  }

  // ── debris on Jolt ──
  debris(list: Debris[]) {
    if (!list.length) return;
    if (!this.world) {
      this.waiting.push(list);
      void this.startWorld();
      return;
    }
    for (const d of list) this.heap(d);
  }
  private async startWorld() {
    if (this.worldLoading) return;
    this.worldLoading = true;
    const P = await import("@yutopia/shared/physics");
    const w = await P.PhysicsWorld.create(P.loadJolt, P.sizesFor({ statics: 4, things: DEBRIS_MAX + 8 }), () => {});
    if (this.dead) {
      w.destroy();
      return;
    }
    // (one flat ground for every heap: each heap's own patch of it, far apart — its own frame, turned along it)
    w.setStatic("ground", [box3(-1e4, -1e4, 1e4, 1e4, -1, 0)]);
    w.setGravity(0, -9.81, 0);
    this.world = w;
    for (const l of this.waiting.splice(0)) for (const d of l) this.heap(d);
  }
  private heap(d: Debris) {
    const w = this.world;
    if (!w) return;
    // (too many lying: the oldest go)
    let count = this.heaps.reduce((a, h) => a + h.boxes.length, 0);
    while (count > DEBRIS_MAX - 12 && this.heaps.length) {
      const h = this.heaps.shift();
      if (!h) break;
      count -= h.boxes.length;
      this.dropHeap(h);
    }
    const slot = this.nextSlot++ % 32;
    const ox = (slot - 16) * 120;
    const base = Math.max(this.ground(d.x, d.y), d.z - d.h / 2);
    const group = new Group();
    group.position.set(d.x, base, d.y);
    group.rotation.y = -d.yaw;
    this.root.add(group);
    // (broken into pieces about a metre each, a little apart, each course leant out more: it topples)
    const nx = Math.max(1, Math.min(6, Math.round(d.w / 1.1)));
    const ny = Math.max(1, Math.min(4, Math.round(d.h / 1.1)));
    const bw = Math.max(0.2, d.w / nx - 0.05);
    const bh = Math.max(0.2, d.h / ny - 0.05);
    const t = d.mat === "glass" ? 0.04 : 0.18;
    let mat = this.debrisMats.get(d.mat);
    if (!mat) {
      mat = new MeshStandardMaterial({ color: MAT_COLOUR[d.mat], roughness: d.mat === "glass" ? 0.15 : 0.85 });
      this.debrisMats.set(d.mat, mat);
    }
    const boxes: Heap["boxes"] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const lx = -d.w / 2 + (i + 0.5) * (d.w / nx) + (Math.random() - 0.5) * 0.08;
        const ly = (j + 0.5) * (d.h / ny) + j * 0.03;
        const lz = j * 0.1 + (Math.random() - 0.5) * 0.05;
        const id = w.addBox(bw / 2, bh / 2, t / 2, ox + lx, ly, lz, d.mat === "bricks" ? 60 : 20);
        if (id === null) continue;
        const m = new Mesh(this.debrisGeo, mat);
        m.scale.set(bw, bh, t);
        m.position.set(lx, ly, lz);
        m.castShadow = true;
        group.add(m);
        boxes.push({ id, mesh: m });
      }
    this.heaps.push({ group, slot: ox, boxes, at: performance.now() });
    this.sound("crash", d.x, d.y);
  }
  private dropHeap(h: Heap) {
    for (const b of h.boxes) this.world?.removeThing(b.id);
    h.group.removeFromParent();
  }

  /** Each frame: the falls, the chips, the heaps, the blade, the ghosts' pulse. (mx, my: where I am, for the sounds) */
  frame(mx: number, my: number) {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.me = { x: mx, y: my };
    // the falls
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      const look = fallLook(now - f.at);
      f.pivot.quaternion.setFromAxisAngle(f.axis, look.angle);
      if (look.fade < 1) {
        // (limbed: sunk into the snow as its logs are laid)
        f.pivot.scale.setScalar(Math.max(0.01, look.fade));
      }
      if (!f.thud && look.angle >= Math.PI / 2 - 1e-3) {
        f.thud = true;
        this.sound("thud", f.pivot.position.x, f.pivot.position.z);
      }
      if (look.done) {
        f.pivot.removeFromParent();
        f.tree.dispose();
        this.falls.splice(i, 1);
      }
    }
    // the chips
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.t += dt;
      c.v.y -= 9.81 * dt;
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 9;
      c.m.rotation.z += dt * 7;
      if (c.t > 0.9) {
        c.m.removeFromParent();
        (c.m.material as MeshBasicMaterial).dispose();
        this.chips.splice(i, 1);
      }
    }
    // the heaps
    const w = this.world;
    if (w && this.heaps.length) {
      this.acc = Math.min(this.acc + dt, 4 / 60);
      while (this.acc >= 1 / 60) {
        w.step(1 / 60);
        this.acc -= 1 / 60;
      }
      for (let i = this.heaps.length - 1; i >= 0; i--) {
        const h = this.heaps[i];
        const age = (now - h.at) / 1000;
        for (const b of h.boxes) {
          if (!w.thingPose(b.id, this.pose)) continue;
          // (the last second: sunk away)
          const sink = Math.max(0, age - (DEBRIS_S - 1)) * 0.6;
          b.mesh.position.set(this.pose[0] - h.slot, this.pose[1] - sink, this.pose[2]);
          b.mesh.quaternion.set(this.pose[3], this.pose[4], this.pose[5], this.pose[6]);
        }
        if (age > DEBRIS_S) {
          this.dropHeap(h);
          this.heaps.splice(i, 1);
        }
      }
    }
    // the saw: spun up while it runs, a log fed through
    const running = this.sawUntil > Date.now();
    this.spin += ((running ? 1 : 0) - this.spin) * (1 - Math.exp(-dt * (running ? 3 : 1.2)));
    if (this.blade) this.blade.rotation.z -= this.spin * dt * 60;
    if (this.sawLog) {
      this.sawLog.visible = running;
      if (running) {
        const k = Math.min(1, (Date.now() - this.sawFrom) / SAW_MS);
        this.sawLog.position.x = SAW.x - 1.3 + k * 2.6;
      }
    }
    this.whine(running);
    // the ghosts: the ready ones breathe
    const k = 0.5 + 0.5 * Math.sin(now / 420);
    this.ghostOn.opacity = 0.24 + 0.14 * k;
    this.ghostDown.opacity = 0.16 + 0.12 * k;
    for (const o of this.ghosts.children) if (o.userData.spin) o.rotation.y += dt * 1.2;
  }

  // ── sounds (synthesized: no files) ──
  private me = { x: 0, y: 0 };
  private near(x: number, z: number, far: number): number {
    const d = Math.hypot(x - this.me.x, z - this.me.y);
    return d >= far ? 0 : (1 - d / far) ** 2;
  }
  private sound(kind: "chop" | "tap" | "thud" | "creak" | "crash", x: number, z: number) {
    const ctx = this.mixer.ensure();
    if (ctx.state !== "running") return;
    const far = kind === "creak" || kind === "crash" || kind === "thud" ? 70 : 35;
    const k = this.near(x, z, far);
    if (k <= 0.01) return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.connect(this.mixer.buses.effects);
    out.gain.value = k;
    const noise = (len: number, f: number, q: number, peak: number, at = 0) => {
      const n = Math.ceil(ctx.sampleRate * len);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = f;
      bp.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = peak;
      src.connect(bp).connect(g).connect(out);
      src.start(t + at);
    };
    const tone = (type: OscillatorType, f0: number, f1: number, len: number, peak: number, at = 0) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t + at);
      o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
      g.gain.setValueAtTime(0.0001, t + at);
      g.gain.exponentialRampToValueAtTime(peak, t + at + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
      o.connect(g).connect(out);
      o.start(t + at);
      o.stop(t + at + len + 0.02);
    };
    if (kind === "chop") {
      noise(0.12, 900, 1.2, 0.9);
      tone("triangle", 220, 120, 0.1, 0.35);
    } else if (kind === "tap") {
      tone("sine", 2300, 1900, 0.09, 0.18);
      noise(0.05, 3000, 2, 0.3);
    } else if (kind === "thud") {
      tone("sine", 95, 45, 0.35, 0.7);
      noise(0.3, 300, 0.8, 0.8);
    } else if (kind === "creak") {
      // (the trunk going: a long low groan, rising, the crack of the hinge)
      noise(0.08, 1800, 1.5, 0.8);
      tone("sawtooth", 70, 140, 1.4, 0.06, 0.05);
    } else {
      noise(0.5, 600, 0.7, 1);
      tone("sine", 80, 40, 0.4, 0.5);
    }
  }
  private whine(on: boolean) {
    const want = on ? this.near(SAW.x, SAW.y, 45) * 0.08 : 0;
    if (!this.buzz && want <= 0.001) return;
    const ctx = this.mixer.ensure();
    if (!this.buzz) {
      if (ctx.state !== "running") return;
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 180;
      const g = ctx.createGain();
      g.gain.value = 0;
      o.connect(g).connect(this.mixer.buses.effects);
      o.start();
      this.buzz = { o, g };
    }
    const t = ctx.currentTime;
    this.buzz.g.gain.setTargetAtTime(want, t, 0.15);
    this.buzz.o.frequency.setTargetAtTime(on ? 220 + 40 * Math.sin(t * 3) : 120, t, 0.3);
    if (want <= 0.001 && this.spin < 0.02) {
      this.buzz.o.stop(t + 0.5);
      this.buzz = null;
    }
  }

  dispose() {
    this.dead = true;
    this.root.removeFromParent();
    for (const h of this.heaps) this.dropHeap(h);
    this.heaps = [];
    this.world?.destroy();
    this.world = null;
    this.buzz?.o.stop();
    this.buzz = null;
    this.root.traverse((o) => {
      const m = o as Mesh;
      if (
        m.isMesh &&
        m.geometry !== this.debrisGeo &&
        m.geometry !== this.chipGeo &&
        !(m as unknown as InstancedMesh).isInstancedMesh
      )
        m.geometry.dispose();
    });
    this.chipGeo.dispose();
    this.debrisGeo.dispose();
    for (const m of [this.ghostOn, this.ghostOff, this.ghostDown, this.mats.vertex, ...this.debrisMats.values()])
      m.dispose();
  }
}
