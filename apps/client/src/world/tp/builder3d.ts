import {
  type BuilderSelf,
  type ContractPiece,
  type Debris,
  FALL_MS,
  fallRest,
  LIE_MS,
  LOG_PILE,
  type Material,
  type NotchSeen,
  pieceReady,
  pileAt,
  SAW,
  type SawRun,
  type Site,
  TIMBER_STACK,
  type Timber,
  TOOL_RACK,
  type Tool,
  type TreeFall,
} from "@yutopia/shared/builder";
import type { TrunkSeen } from "@yutopia/shared/felling";
import type * as GroundsModule from "@yutopia/shared/grounds";
import type { MillSeen } from "@yutopia/shared/mill";
import type { PhysicsWorld } from "@yutopia/shared/physics";
import { box3 } from "@yutopia/shared/shapes";
import { roofFaces } from "@yutopia/shared/structure";
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  FrontSide,
  Group,
  type InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  Quaternion,
  Shape,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";
import type { mixer as Mixer } from "../audio";
import { fallLook } from "./builder-poses";
import { tinted } from "./campus";
import { cargoModel } from "./cargo3d";
import { toolModel } from "./tools3d";
import type { ThirdPersonView } from "./view";

// (plan 148) The builder's work as it's seen, loaded when there's something of it to draw (world/builder.ts): the yard's
// dressing — the log pile, a stack of sawn timber, the saw bench (its round blade spinning while it runs), the tool rack
// with its three tools —; my contract's pieces as ghosts on the plot (a build's: bright when it's their turn, dim till
// then, gone once hammered; a demolition's ready pieces a red haze over the real ones); a felled tree falling and
// lying, then gone into the logs; pieces knocked down as boxes on Jolt for a while; a blow's chips and its sound.
// (plan 154, docs/plan/154-builder-quality.md) Done well: ghosts as the pieces will stand (each wall's height and
// thickness, pitched roofs from their faces, doors and windows their size) and the piece under my hammer rising as the
// nails go in; every site's fence, sign, scaffold and pile of planks (`builder:sites`); "Timber!"'s warning line on the
// ground; the fall resting on the land along its line (or leant on what stopped it), its crown shaking, a bounce; the
// saw's run seen by everyone — each log through the blade, the outfeed's planks, sawdust; debris by what it was, lit;
// chips sharing their materials; the sounds from the game's own recordings (public/sfx), the saw synthesized. Land
// coords: x, z on the land, y up.

type G = typeof GroundsModule;
const GHOST_H = 2.9;
const DEBRIS_S = 8;
const DEBRIS_MAX = 64;
const MAT_COLOUR: Record<Material, number> = { planks: 0xa8794a, bricks: 0xa04a32, glass: 0xbfe0f0 };
const ROOF_COLOUR = 0x4a4440;
/** (the outfeed table: beyond the blade along +x) */
const OUTFEED = { x: SAW.x + 2.2, y: SAW.y };

interface Fall {
  pivot: Group;
  tree: InstancedMesh;
  at: number;
  axis: Vector3;
  dir: Vector3;
  rest: number;
  thud: boolean;
  whoosh: boolean;
  cell: string;
  /** (plan 171 phase 2) hung up in another's crown: leant there till `lain` */
  hung?: boolean;
  /** (phase 3) down and lying: there till it's bucked (its last log's cut lets it go) */
  lying?: boolean;
}
interface Chip {
  m: Mesh;
  v: Vector3;
  t: number;
  life: number;
}
interface Heap {
  group: Group;
  slot: number;
  boxes: { id: number; mesh: Mesh }[];
  at: number;
}
interface SiteLook {
  sig: string;
  group: Group;
  tex: CanvasTexture | null;
}
/** the game's own recordings a sound's made of (public/sfx: CC0, plan 75's sources.json) — one picked at random */
const SOUNDS = {
  chop: ["cars/hit-tree-1.mp3", "cars/hit-tree-2.mp3", "cars/hit-post-a1.mp3"],
  tap: ["cars/hit-light-a1.mp3", "cars/hit-light-b1.mp3", "cars/hit-light-c1.mp3"],
  sledge: ["cars/hit-heavy-a1.mp3", "cars/hit-heavy-b1.mp3", "cars/hit-mid-a1.mp3"],
  crack: ["water/ice-crack-1.mp3", "water/ice-crack-3.mp3", "water/ice-crack-5.mp3"],
  thud: ["cars/thump-1.mp3", "cars/hit-snowbank-a1.mp3", "cars/hit-snowbank-b1.mp3"],
  crash: ["cars/hit-heavy-c1.mp3", "cars/hit-heavy-c2.mp3", "cars/hit-mid-c1.mp3"],
  glass: ["cars/hit-glass-a1.mp3", "cars/hit-glass-b1.mp3", "cars/hit-glass-c1.mp3", "cars/hit-glass-d1.mp3"],
  planks: ["steps/wood-1.mp3", "steps/wood-3.mp3", "steps/wood-5.mp3"],
} as const;
type Sound = keyof typeof SOUNDS | "creak" | "whoosh";

/** (plan 171 phase 2) a hung tree's clock held here (ms into its fall: down, not yet lying long) */
const HUNG_HOLD = 2300;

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
  /** (plan 154) the piece going up under the hammer: warm, more solid as its nails go in */
  private readonly nailMat = new MeshBasicMaterial({ color: 0xfff1b0, depthTest: false, transparent: true });
  private readonly ghostBuild = new MeshBasicMaterial({
    color: 0xe8c48a,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    side: FrontSide,
  });
  private readonly timberMat = new MeshBasicMaterial({
    color: 0xff5a2a,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  });
  private readonly ghosts = new Group();
  private ghostSig = "";
  private blade: Mesh | null = null;
  private sawLog: Mesh | null = null;
  private outfeed: Mesh[] = [];
  private saw: SawRun | null = null;
  private spin = 0;
  private dustAt = 0;
  private buzz: {
    o: OscillatorNode;
    g: GainNode;
    cut: GainNode;
    n: AudioBufferSourceNode;
    bp: BiquadFilterNode;
  } | null = null;
  private falls: Fall[] = [];
  private timbers = new Map<string, { mesh: Mesh; until: number }>();
  private chips: Chip[] = [];
  private readonly chipGeo = new BoxGeometry(0.05, 0.03, 0.04);
  private readonly dustGeo = new BoxGeometry(0.03, 0.03, 0.03);
  private readonly chipMats: Record<"wood" | "stone" | "dust" | "glass", MeshStandardMaterial>;
  private readonly debrisGeo = new BoxGeometry(1, 1, 1);
  private readonly debrisMats = new Map<string, MeshStandardMaterial>();
  private heaps: Heap[] = [];
  private world: PhysicsWorld | null = null;
  private worldLoading = false;
  private waiting: Debris[][] = [];
  private nextSlot = 0;
  private last = performance.now();
  private acc = 0;
  private readonly pose = new Float32Array(7);
  private dead = false;
  private readonly sites = new Map<string, SiteLook>();
  private readonly bank = new Map<string, AudioBuffer | "loading" | "failed">();
  private pt = false;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
    private readonly mixer: typeof Mixer,
  ) {
    this.root.name = "builder";
    this.mats = {
      vertex: new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }),
    };
    const lit = (color: number, rough = 0.85) => {
      const m = new MeshStandardMaterial({ color, roughness: rough });
      tp.light.patch(m);
      return m;
    };
    tp.light.patch(this.mats.vertex);
    this.chipMats = { wood: lit(0xd8b98a), stone: lit(0x9a8a7a), dust: lit(0xe8d6b0, 1), glass: lit(0xcfe6ef, 0.1) };
    this.ghosts.name = "builder-ghosts";
    this.root.add(this.ghosts);
    this.yard();
    tp.scene.add(this.root);
  }

  /** (the sign's words: the game's language) */
  lang(pt: boolean) {
    this.pt = pt;
  }

  private ground(x: number, z: number): number {
    return this.G.terrainAt(x, z);
  }
  private mesh(g: BufferGeometry, x: number, z: number, ry = 0, dy = 0, parent: Group = this.root): Mesh {
    const m = new Mesh(g, this.mats.vertex);
    m.position.set(x, this.ground(x, z) + dy, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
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
    // the timber stack (the bundles' spot, TIMBER_STACK): sawn planks in layers on bearers, by the pile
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
    // (stickers between the layers, as a drying stack has)
    for (let layer = 1; layer < 6; layer++)
      for (let k = 0; k < 3; k++)
        planks.push(
          tinted(new BoxGeometry(0.04, 0.02, 1.5).translate(-1.3 + k * 1.3, 0.1 + layer * 0.07, 0), 0x6a5038),
        );
    this.mesh(mergeGeometries(planks, false), TIMBER_STACK.x, TIMBER_STACK.y, 0, -0.02);
    for (const g of planks) g.dispose();
    // the saw bench before the sawmill's door: its table along x, the blade up through a slot in it, its guard
    const bench: BufferGeometry[] = [tinted(new BoxGeometry(2.8, 0.08, 0.9).translate(0, 0.86, 0), 0x6e6a62)];
    for (const [x, z] of [
      [-1.25, -0.36],
      [1.25, -0.36],
      [-1.25, 0.36],
      [1.25, 0.36],
    ])
      bench.push(tinted(new BoxGeometry(0.08, 0.82, 0.08).translate(x, 0.41, z), 0x3a3d42));
    bench.push(tinted(new BoxGeometry(0.5, 0.36, 0.5).translate(0, 0.6, 0), 0x2f5a8a));
    // (the guard: a hood over the blade's top on an arm, yellow)
    bench.push(tinted(new BoxGeometry(0.8, 0.06, 0.14).translate(0, 1.42, 0), 0xe0a21c));
    bench.push(tinted(new BoxGeometry(0.06, 0.5, 0.06).translate(-0.42, 1.18, 0.3), 0x3a3d42));
    bench.push(tinted(new BoxGeometry(0.06, 0.06, 0.32).translate(-0.42, 1.42, 0.14), 0x3a3d42));
    // (the fence the log rides against)
    bench.push(tinted(new BoxGeometry(2.6, 0.12, 0.04).translate(0, 0.96, -0.3), 0x8a8a8a));
    // the outfeed table beyond, where the planks come off
    for (const [x, z] of [
      [1.6, -0.36],
      [2.8, -0.36],
      [1.6, 0.36],
      [2.8, 0.36],
    ])
      bench.push(tinted(new BoxGeometry(0.07, 0.78, 0.07).translate(x, 0.39, z), 0x5a4232));
    bench.push(tinted(new BoxGeometry(1.4, 0.05, 0.9).translate(2.2, 0.8, 0), 0x8a6a48));
    // the sawdust heap under the blade's far side
    bench.push(tinted(new CylinderGeometry(0.15, 0.75, 0.35, 12).translate(0.3, 0.17, 0.85), 0xd8c49a));
    bench.push(tinted(new CylinderGeometry(0.05, 0.4, 0.18, 10).translate(-0.4, 0.09, 1.1), 0xe0cca4));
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
    // (the outfeed's planks as they come off: a log's six)
    const plank = tinted(new BoxGeometry(1.3, 0.05, 0.2), 0xd2ab72);
    for (let i = 0; i < 6; i++) {
      const m = this.mesh(plank, OUTFEED.x, OUTFEED.y, 0, 0.85 + Math.floor(i / 3) * 0.055);
      m.position.z += -0.24 + (i % 3) * 0.24;
      m.visible = false;
      this.outfeed.push(m);
    }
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

  /** (plan 154) The saw's run (`builder:sawrun`, everyone's): its blade spun up, each log through it, its planks off. */
  sawRun(m: SawRun | null) {
    this.saw = m;
  }
  /** (plan 148: my own run's word — the same run as the broadcast's, kept for an older server) */
  sawing(until: number, from?: number, logs?: number) {
    if (until > Date.now() && (!this.saw || this.saw.until !== until))
      this.saw = { from: from ?? Date.now(), until, logs: logs ?? 1 };
  }

  // ── my contract's ghosts ──
  contract(c: BuilderSelf["contract"], hammer: BuilderSelf["hammer"] = null) {
    const k = hammer && (hammer.of ?? 0) > 0 ? Math.min(1, (hammer.nails ?? 0) / (hammer.of ?? 1)) : 0;
    const sig = c
      ? `${c.id}|${c.kind}|${c.pieces.map((p) => (p.done ? 1 : 0)).join("")}|${hammer?.piece ?? ""}:${k.toFixed(2)}|${hammer?.spot?.join(",") ?? ""}`
      : "";
    if (sig === this.ghostSig) return;
    this.ghostSig = sig;
    for (const o of [...this.ghosts.children]) {
      o.removeFromParent();
      (o as Mesh).geometry?.dispose();
    }
    if (!c) return;
    const demolish = c.kind === "demolish";
    // (plan 171 phase 9: where the next nail goes on the wall under my hammer — a bright head at working height)
    const nailed = hammer?.spot ? c.pieces.find((p) => p.id === hammer.piece) : undefined;
    if (hammer?.spot && nailed) {
      const nail = new Mesh(new BoxGeometry(0.09, 0.09, 0.09), this.nailMat);
      nail.position.set(hammer.spot[0], nailed.z - (nailed.h ?? 2.6) / 2 + 1.25, hammer.spot[1]);
      nail.rotation.set(0.6, 0.8, 0);
      nail.renderOrder = 6;
      this.ghosts.add(nail);
    }
    for (const p of c.pieces) {
      if (p.done) continue;
      const ready = pieceReady(c.pieces, p.id, demolish);
      // (a demolition's: only the pieces whose turn it is, over the real ones)
      if (demolish && !ready) continue;
      const rising = !demolish && hammer?.piece === p.id;
      const mat = demolish ? this.ghostDown : rising ? this.ghostBuild : ready ? this.ghostOn : this.ghostOff;
      const m = this.ghost(p, c.pieces, demolish ? 0.06 : 0, rising ? 0.12 + 0.88 * k : 1);
      if (!m) continue;
      m.material = mat;
      m.renderOrder = 3;
      this.ghosts.add(m);
    }
    this.ghostBuild.opacity = 0.42 + 0.4 * k;
  }
  /** A piece's ghost as it'll stand (`up`: how far it's risen, 0–1 — a wall from its foot, a roof or a floor its faces
   *  closing in). */
  private ghost(p: ContractPiece, all: readonly ContractPiece[], grow: number, up: number): Mesh | null {
    if (p.kind === "wall" && p.line) {
      const [a, b] = p.line;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const h = p.h ?? GHOST_H;
      const t = p.t ?? 0.22;
      const m = new Mesh(new BoxGeometry(len + grow, (h + grow) * up, t + grow * 2));
      // (p.z: its middle — risen from its foot)
      m.position.set(p.x, p.z - h / 2 + ((h + grow) * up) / 2, p.y);
      m.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      return m;
    }
    if (p.kind === "roof" && p.roofs?.length) {
      const g = this.roofGeometry(p, up);
      if (g) return new Mesh(g);
    }
    if ((p.kind === "floor" || p.kind === "roof") && p.ring && p.ring.length > 2) {
      const sh = new Shape(p.ring.map(([x, y]) => new Vector2((x - p.x) * up, (y - p.y) * up)));
      const g = new ExtrudeGeometry(sh, { depth: 0.1 + grow, bevelEnabled: false }).rotateX(Math.PI / 2);
      const m = new Mesh(g);
      m.position.set(p.x, p.z + 0.1, p.y);
      return m;
    }
    if (p.kind === "opening") {
      // (along the wall it goes in; its size by what it is — a door, a window at its sill)
      const w = all.find((q) => q.id === p.needs[0])?.line;
      const door = !/window/.test(p.thing ?? "");
      const [ow, oh] = door ? [0.95, 2.1] : [1.2, 1.25];
      const m = new Mesh(new BoxGeometry(ow + grow, oh * up + grow, (p.t ?? 0.22) + 0.1 + grow));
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
  /** a roof's faces (structure/roof.ts roofFaces) as triangles (a fan each: they're convex), world coords */
  private roofGeometry(p: ContractPiece, up: number): BufferGeometry | null {
    const pos: number[] = [];
    for (const r of p.roofs ?? []) {
      let faces: ReturnType<typeof roofFaces>;
      try {
        faces = roofFaces(r);
      } catch {
        continue;
      }
      for (const f of faces) {
        const pts = f.pts;
        if (pts.length < 3) continue;
        // (closing in from its eaves' middle as it's nailed)
        const cx = pts.reduce((s, q) => s + q[0], 0) / pts.length;
        const cy = pts.reduce((s, q) => s + q[1], 0) / pts.length;
        const cz = pts.reduce((s, q) => s + q[2], 0) / pts.length;
        const at = (q: readonly number[]) => [cx + (q[0] - cx) * up, cz + (q[2] - cz) * up, cy + (q[1] - cy) * up];
        for (let i = 1; i < pts.length - 1; i++) pos.push(...at(pts[0]), ...at(pts[i]), ...at(pts[i + 1]));
      }
    }
    if (!pos.length) return null;
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.computeVertexNormals();
    return g;
  }

  // ── the building sites: fence, sign, scaffold, pile (everyone's) ──
  setSites(list: readonly Site[]) {
    const seen = new Set<string>();
    for (const s of list) {
      seen.add(s.id);
      const sig = JSON.stringify([
        s.box,
        s.top,
        Math.ceil(s.pile / 6),
        s.bricks > 0,
        s.glass > 0,
        s.down,
        s.title,
        this.pt,
      ]);
      const have = this.sites.get(s.id);
      if (have?.sig === sig) continue;
      if (have) this.dropSite(have);
      this.sites.set(s.id, this.site(s, sig));
    }
    for (const [id, l] of this.sites)
      if (!seen.has(id)) {
        this.dropSite(l);
        this.sites.delete(id);
      }
  }
  private dropSite(l: SiteLook) {
    l.group.removeFromParent();
    l.group.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        if (m.material !== this.mats.vertex) (m.material as MeshStandardMaterial).dispose();
      }
    });
    l.tex?.dispose();
  }
  private site(s: Site, sig: string): SiteLook {
    const group = new Group();
    group.name = `site-${s.lot}`;
    this.root.add(group);
    const parts: BufferGeometry[] = [];
    const at = (g: BufferGeometry, x: number, z: number, dy = 0) => {
      parts.push(g.translate(x, this.ground(x, z) + dy, z));
    };
    // the fence round the plot: posts, two rails, the gate's gap on its street side (z1) by the pile
    const post = (x: number, z: number) => at(tinted(new BoxGeometry(0.08, 1.1, 0.08), 0x6a5038), x, z, 0.55);
    const rail = (x0: number, z0: number, x1: number, z1: number) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const yaw = -Math.atan2(z1 - z0, x1 - x0);
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      for (const h of [0.45, 0.95])
        at(tinted(new BoxGeometry(L, 0.06, 0.03).rotateY(yaw), h > 0.5 ? 0xd8d0c0 : 0xb83a2a), mx, mz, h);
    };
    const pile = pileAt(s);
    const gate = { x0: pile.x + 1.6, x1: pile.x + 5.6 };
    const edges: [number, number, number, number][] = [
      [s.x0, s.z0, s.x1, s.z0],
      [s.x1, s.z0, s.x1, s.z1],
      [s.x0, s.z0, s.x0, s.z1],
      [s.x0, s.z1, gate.x0, s.z1],
      [gate.x1, s.z1, s.x1, s.z1],
    ];
    for (const [x0, z0, x1, z1] of edges) {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(L / 2.5));
      for (let i = 0; i <= n; i++) post(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
      for (let i = 0; i < n; i++)
        rail(
          x0 + ((x1 - x0) * i) / n,
          z0 + ((z1 - z0) * i) / n,
          x0 + ((x1 - x0) * (i + 1)) / n,
          z0 + ((z1 - z0) * (i + 1)) / n,
        );
    }
    // the scaffold round the house going up: standards at its corners and every ~2.5 m, a deck of boards each storey
    if (!s.down) {
      const [bx0, bz0, bx1, bz1] = s.box;
      const o = 0.9;
      const ring: [number, number][] = [
        [bx0 - o, bz0 - o],
        [bx1 + o, bz0 - o],
        [bx1 + o, bz1 + o],
        [bx0 - o, bz1 + o],
      ];
      const g0 = this.ground((bx0 + bx1) / 2, (bz0 + bz1) / 2);
      const top = Math.max(1.6, s.top - g0 + 1.1);
      for (let e = 0; e < 4; e++) {
        const [x0, z0] = ring[e];
        const [x1, z1] = ring[(e + 1) % 4];
        const L = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.ceil(L / 2.5));
        const yaw = -Math.atan2(z1 - z0, x1 - x0);
        for (let i = 0; i < n; i++) {
          const x = x0 + ((x1 - x0) * i) / n;
          const z = z0 + ((z1 - z0) * i) / n;
          const gy = this.ground(x, z);
          parts.push(tinted(new CylinderGeometry(0.025, 0.025, top, 6), 0x9aa0a8).translate(x, gy + top / 2, z));
        }
        // (decks every 2 m up to the top, a guard rail above the last)
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        const gy = Math.max(this.ground(x0, z0), this.ground(x1, z1));
        for (let h = 2; h <= top - 0.4; h += 2)
          parts.push(tinted(new BoxGeometry(L, 0.04, 0.5).rotateY(yaw), 0xb8925a).translate(mx, gy + h, mz));
        parts.push(
          tinted(new CylinderGeometry(0.02, 0.02, L, 5).rotateZ(Math.PI / 2).rotateY(yaw), 0x9aa0a8).translate(
            mx,
            gy + top - 0.1,
            mz,
          ),
        );
      }
    }
    // the pile of planks by the gate: a layer of six a bundle; the foreman's bricks on a pallet, the glass in a crate
    const layers = Math.min(12, Math.ceil(s.pile / 6));
    for (let k = 0; k < 2; k++)
      at(tinted(new BoxGeometry(0.1, 0.1, 1.0), 0x5a4232).translate(-0.7 + k * 1.4, 0.05, 0), pile.x, pile.y);
    for (let l = 0; l < layers; l++)
      for (let i = 0; i < 4; i++)
        at(
          tinted(new BoxGeometry(2.2, 0.05, 0.2), (l + i) % 3 ? 0xd2ab72 : 0xc49a62).translate(
            0,
            0.125 + l * 0.055,
            -0.33 + i * 0.22,
          ),
          pile.x,
          pile.y,
        );
    if (!s.down && s.bricks > 0) {
      const bx = pile.x + 0.3;
      const bz = pile.y - 1.8;
      at(tinted(new BoxGeometry(1.1, 0.14, 1.1), 0x8a6a48).translate(0, 0.07, 0), bx, bz);
      at(tinted(new BoxGeometry(1.0, 0.6, 1.0), 0xa04a32).translate(0, 0.44, 0), bx, bz);
      at(tinted(new BoxGeometry(1.02, 0.04, 1.02), 0x6a3020).translate(0, 0.5, 0), bx, bz);
    }
    if (!s.down && s.glass > 0) {
      const gx = pile.x - 0.2;
      const gz = pile.y - 3.2;
      at(tinted(new BoxGeometry(1.2, 0.9, 0.35), 0xb8925a).translate(0, 0.45, 0), gx, gz);
      at(tinted(new BoxGeometry(1.1, 0.8, 0.02), 0xbfe0f0).translate(0, 0.5, 0.19), gx, gz);
    }
    // the sign by the gate: two posts and its board
    const sx = gate.x1 + 0.9;
    const sz = s.z1 + 0.35;
    at(tinted(new BoxGeometry(0.07, 1.9, 0.07), 0x5a4232).translate(-0.6, 0.95, 0), sx, sz);
    at(tinted(new BoxGeometry(0.07, 1.9, 0.07), 0x5a4232).translate(0.6, 0.95, 0), sx, sz);
    if (parts.length) {
      const m = new Mesh(mergeGeometries(parts, false), this.mats.vertex);
      m.castShadow = m.receiveShadow = true;
      group.add(m);
      for (const g of parts) g.dispose();
    }
    const tex = this.signTexture(s);
    const board = new MeshStandardMaterial({ map: tex, roughness: 0.8 });
    this.tp.light.patch(board);
    const b = new Mesh(new PlaneGeometry(1.4, 0.8), board);
    b.position.set(sx, this.ground(sx, sz) + 1.45, sz + 0.045);
    // (facing the street: +z)
    group.add(b);
    const back = new Mesh(tinted(new BoxGeometry(1.44, 0.84, 0.05), 0xe8e0d0), this.mats.vertex);
    back.position.set(sx, this.ground(sx, sz) + 1.45, sz + 0.01);
    back.castShadow = true;
    group.add(back);
    return { sig, group, tex };
  }
  private signTexture(s: Site): CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 146;
    const x = c.getContext("2d");
    if (x) {
      x.fillStyle = "#f2ead8";
      x.fillRect(0, 0, 256, 146);
      x.fillStyle = s.down ? "#a8322a" : "#e0a21c";
      x.fillRect(0, 0, 256, 34);
      x.fillStyle = "#1c1c1c";
      x.font = "bold 20px sans-serif";
      x.textAlign = "center";
      x.fillText(
        s.down ? (this.pt ? "DEMOLIÇÃO" : "DEMOLITION") : this.pt ? "OBRA EM ANDAMENTO" : "BUILDING SITE",
        128,
        24,
      );
      x.font = "15px sans-serif";
      const words = (s.title[this.pt ? 1 : 0] || "").split(" ");
      let line = "";
      let y = 64;
      for (const w of words) {
        const t = line ? `${line} ${w}` : w;
        if (x.measureText(t).width > 232 && line) {
          x.fillText(line, 128, y);
          line = w;
          y += 20;
        } else line = t;
      }
      if (line) x.fillText(line, 128, y);
      x.font = "12px sans-serif";
      x.fillStyle = "#5a4a3a";
      x.fillText(this.pt ? "Pátio dos construtores · capacete obrigatório" : "Builders' yard · hard hats on", 128, 136);
    }
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  }

  // ── "Timber!": the line it'll fall along, on the ground ──
  timber(m: Timber) {
    this.timbers.get(m.cell)?.mesh.removeFromParent();
    const parts: BufferGeometry[] = [];
    const c = Math.cos(m.yaw);
    const s = Math.sin(m.yaw);
    for (let d = 0.8; d < m.len; d += 0.7) {
      const x = m.x + c * d;
      const z = m.z + s * d;
      parts.push(new BoxGeometry(0.45, 0.02, 0.12).rotateY(-m.yaw).translate(x, this.ground(x, z) + 0.04, z));
    }
    if (!parts.length) return;
    const mesh = new Mesh(mergeGeometries(parts, false), this.timberMat);
    for (const g of parts) g.dispose();
    mesh.renderOrder = 3;
    this.root.add(mesh);
    this.timbers.set(m.cell, { mesh, until: performance.now() + 12_000 });
    this.sound("crack", m.x, m.z);
  }

  // ── (plan 171 phase 1) a tree's notches: the face and the back cut, pale wood showing in the bark, deeper as they
  // are cut — gone when it falls, or left alone a while ──
  private notches = new Map<string, { g: Group; until: number }>();
  private notchMat: MeshStandardMaterial | null = null;
  private notchGeo: BufferGeometry | null = null;
  notch(m: NotchSeen) {
    let n = this.notches.get(m.cell);
    if (!n) {
      n = { g: new Group(), until: 0 };
      n.g.position.set(m.x, this.ground(m.x, m.z), m.z);
      this.root.add(n.g);
      this.notches.set(m.cell, n);
    }
    n.until = performance.now() + 120_000;
    this.notchMat ??= new MeshStandardMaterial({ color: 0xe6cb94, roughness: 0.9 });
    // (a wedge: its mouth at the bark, its point in the wood)
    this.notchGeo ??= new CylinderGeometry(0.5, 0.5, 1, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2);
    for (const [i, c] of [m.face, m.back].entries()) {
      let w = n.g.children[i] as Mesh | undefined;
      if (!w) {
        w = new Mesh(this.notchGeo, this.notchMat);
        n.g.add(w);
      }
      w.visible = !!c;
      if (!c) continue;
      const deep = Math.min(1.5, 0.25 + c.k * 1.6) * m.r;
      w.scale.set(m.r * 1.9, 0.07 + Math.min(0.3, c.k * 0.45), deep * 2);
      w.position.set(Math.cos(c.side) * (m.r + 0.015 - deep * 0.5), c.h, Math.sin(c.side) * (m.r + 0.015 - deep * 0.5));
      w.rotation.set(0, -c.side + Math.PI / 2, 0);
    }
    // (a blow that bit: the crown shaken — needles and snow drift down round the trunk; past 70% it creaks)
    if (m.last !== "glance") {
      const top = n.g.position.y + 2.2 + Math.random() * 1.6;
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = 0.4 + Math.random() * 1.1;
        const f = new Mesh(this.dustGeo, this.chipMats.dust);
        f.position.set(m.x + Math.cos(a) * d, top, m.z + Math.sin(a) * d);
        this.root.add(f);
        this.chips.push({ m: f, v: new Vector3(0, -0.4 - Math.random() * 0.5, 0), t: 0, life: 1.6 });
      }
    }
    if (m.k > 0.7 && performance.now() - this.creakAt > 2500) {
      this.creakAt = performance.now();
      this.sound("creak", m.x, m.z);
    }
  }
  private creakAt = 0;
  private dropNotch(cell: string) {
    const n = this.notches.get(cell);
    if (!n) return;
    n.g.removeFromParent();
    this.notches.delete(cell);
  }

  /** (plan 171 phase 2) a hung tree brought the rest of the way down: it lies, and is limbed as any */
  lain(cell: string) {
    const f = this.falls.find((x) => x.cell === cell && x.hung);
    if (!f) return;
    f.hung = false;
    f.rest = Math.PI / 2;
    f.thud = false;
    f.at = performance.now() - HUNG_HOLD;
    this.sound("crack", f.pivot.position.x, f.pivot.position.z);
  }

  private trunkWas = new Map<string, { limbs: number; freed: number }>();
  private millWas = { bound: false, planks: 0 };
  /** (plan 171 phases 5, 20) the saw under someone's hand: a bind's crack and stall, a plank dropped on the outfeed */
  mill(m: MillSeen) {
    if (m.bound && !this.millWas.bound && m.logs > 0) {
      this.sound("crack", SAW.x, SAW.y);
      this.sound("crash", SAW.x, SAW.y);
    }
    if (m.planks > this.millWas.planks) this.sound("planks", OUTFEED.x, OUTFEED.y);
    this.millWas = { bound: m.bound, planks: m.logs > 0 ? m.planks : 0 };
  }
  /** (plan 171 phase 3) a lying trunk as it's worked: its limbs off (the crown thinned), a log a cut (shorter from
   *  the top), the last one and it's gone */
  trunk(m: TrunkSeen) {
    const f = this.falls.find((x) => x.cell === m.cell);
    // (phase 20: a cluster of limbs cracks off; a log freed thuds down where it lay)
    const was = this.trunkWas.get(m.cell);
    if (was && m.limbs < was.limbs) this.sound("crack", m.x + Math.cos(m.yaw) * 3, m.z + Math.sin(m.yaw) * 3);
    if (was && m.freed > was.freed) this.sound("thud", m.x + Math.cos(m.yaw) * 2, m.z + Math.sin(m.yaw) * 2);
    if (m.freed >= m.n) this.trunkWas.delete(m.cell);
    else this.trunkWas.set(m.cell, { limbs: m.limbs, freed: m.freed });
    if (!f) return;
    if (m.freed >= m.n) {
      f.lying = false;
      f.at = performance.now() - FALL_MS - LIE_MS;
      return;
    }
    const thin = 1 - 0.5 * (1 - m.limbs / 3);
    f.tree.scale.set(thin, 1 - 0.75 * (m.freed / Math.max(1, m.n)), thin);
    f.tree.updateMatrix();
  }

  // ── a felled tree ──
  fall(f: TreeFall) {
    this.dropNotch(f.cell);
    const tree = this.tp.around.grounds?.treeCopy({ x: f.x, z: f.z, y: f.y, kind: f.kind, s: f.s, ry: f.ry });
    if (!tree) return;
    const pivot = new Group();
    pivot.position.set(f.x, f.y, f.z);
    pivot.add(tree);
    this.root.add(pivot);
    const dir = new Vector3(Math.cos(f.yaw), 0, Math.sin(f.yaw));
    const axis = new Vector3(0, 1, 0).cross(dir).normalize();
    // (F2a: down to the land along its line, or leant on what stopped it)
    const t = { x: f.x, z: f.z, y: f.y, kind: f.kind, s: f.s, ry: f.ry } as Parameters<typeof fallRest>[0];
    const rest = fallRest(t, f.yaw, (x, z) => this.ground(x, z), f.reach);
    // (begun on the server's clock: a late word joins it part way)
    const late = Math.max(0, Math.min(2000, Date.now() - f.at));
    this.falls.push({
      pivot,
      tree,
      at: performance.now() - late,
      axis,
      dir,
      rest,
      thud: false,
      whoosh: false,
      cell: f.cell,
      hung: !!f.hung,
      lying: true,
    });
    // (its line: gone once it's down)
    const tm = this.timbers.get(f.cell);
    if (tm) tm.until = Math.min(tm.until, performance.now() + 2600);
    this.sound("creak", f.x, f.z);
  }

  // ── a blow: chips and its sound ──
  blow(x: number, y: number, z: number, tool: Tool, what: "wood" | "stone" | "glass") {
    const n = tool === "hammer" ? 3 : 8;
    const mat = this.chipMats[what];
    for (let i = 0; i < n; i++) {
      const m = new Mesh(this.chipGeo, mat);
      m.position.set(x, z, y);
      this.root.add(m);
      const a = Math.random() * Math.PI * 2;
      const s = 1.2 + Math.random() * 2;
      this.chips.push({
        m,
        v: new Vector3(Math.cos(a) * s, 1.5 + Math.random() * 2.5, Math.sin(a) * s),
        t: 0,
        life: 0.9,
      });
    }
    this.sound(tool === "axe" ? "chop" : tool === "hammer" ? "tap" : what === "glass" ? "glass" : "sledge", x, y);
  }
  private dust(x: number, y: number, z: number) {
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(this.dustGeo, this.chipMats.dust);
      m.position.set(x + (Math.random() - 0.5) * 0.1, y, z + 0.1 + Math.random() * 0.1);
      this.root.add(m);
      const a = (Math.random() - 0.5) * 1.2;
      this.chips.push({
        m,
        v: new Vector3(Math.sin(a) * 0.6, 0.6 + Math.random() * 1.2, 0.8 + Math.random() * 1.2),
        t: 0,
        life: 0.7,
      });
    }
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
  private debrisMat(key: string, color: number, rough: number): MeshStandardMaterial {
    let m = this.debrisMats.get(key);
    if (!m) {
      m = new MeshStandardMaterial({ color, roughness: rough });
      this.tp.light.patch(m);
      this.debrisMats.set(key, m);
    }
    return m;
  }
  /** What a piece breaks into (its own frame: x along it, y up, z across): (plan 154) a wall's courses, a roof's boards
   *  and slates, a floor's planks, a door's leaf and frame, a window's frame and its shards. */
  private bits(
    d: Debris,
  ): { w: number; h: number; t: number; x: number; y: number; z: number; mat: MeshStandardMaterial; kg: number }[] {
    const out: ReturnType<Builder3["bits"]> = [];
    const r = (s: number) => (Math.random() - 0.5) * s;
    const kind = d.kind ?? (d.mat === "glass" ? "window" : "wall");
    if (kind === "roof" || kind === "floor") {
      const depth = d.d ?? 2;
      const n = Math.max(2, Math.min(8, Math.round(depth / 0.7)));
      const boards = this.debrisMat("planks", MAT_COLOUR.planks, 0.85);
      const slate = this.debrisMat("slate", ROOF_COLOUR, 0.7);
      const L = Math.min(4, d.w);
      for (let i = 0; i < n; i++) {
        const z = -depth / 2 + ((i + 0.5) * depth) / n;
        out.push({ w: L, h: 0.05, t: 0.22, x: r(0.3), y: d.h * 0.5 + i * 0.03, z, mat: boards, kg: 8 });
        if (kind === "roof" && i % 2 === 0)
          out.push({
            w: 0.6,
            h: 0.03,
            t: 0.35,
            x: r(L * 0.8),
            y: d.h * 0.6 + i * 0.03,
            z: z + r(0.2),
            mat: slate,
            kg: 3,
          });
      }
      return out;
    }
    if (kind === "door") {
      const wood = this.debrisMat("planks", MAT_COLOUR.planks, 0.85);
      const frame = this.debrisMat("frame", 0xe8e0d0, 0.6);
      out.push({ w: d.w * 0.95, h: d.h * 0.95, t: 0.05, x: 0, y: d.h / 2, z: 0.05, mat: wood, kg: 20 });
      out.push({ w: 0.08, h: d.h, t: 0.1, x: -d.w / 2, y: d.h / 2, z: 0, mat: frame, kg: 4 });
      out.push({ w: 0.08, h: d.h, t: 0.1, x: d.w / 2, y: d.h / 2, z: 0, mat: frame, kg: 4 });
      return out;
    }
    if (kind === "window") {
      const glass = this.debrisMat("glass", MAT_COLOUR.glass, 0.12);
      const frame = this.debrisMat("frame", 0xe8e0d0, 0.6);
      out.push({ w: d.w, h: 0.08, t: 0.1, x: 0, y: d.h, z: 0, mat: frame, kg: 3 });
      out.push({ w: d.w, h: 0.08, t: 0.1, x: 0, y: 0.1, z: 0, mat: frame, kg: 3 });
      for (let i = 0; i < 7; i++)
        out.push({
          w: 0.15 + Math.random() * 0.25,
          h: 0.12 + Math.random() * 0.2,
          t: 0.01,
          x: r(d.w),
          y: 0.3 + Math.random() * d.h * 0.7,
          z: r(0.1),
          mat: glass,
          kg: 0.5,
        });
      return out;
    }
    // a wall: courses about a metre each, a little apart, each leant out more — it topples
    const nx = Math.max(1, Math.min(6, Math.round(d.w / 1.1)));
    const ny = Math.max(1, Math.min(4, Math.round(d.h / 1.1)));
    const bw = Math.max(0.2, d.w / nx - 0.05);
    const bh = Math.max(0.2, d.h / ny - 0.05);
    const t = d.mat === "glass" ? 0.04 : Math.max(0.1, Math.min(0.3, d.d ?? 0.18));
    const mat = this.debrisMat(d.mat, MAT_COLOUR[d.mat], d.mat === "glass" ? 0.15 : 0.85);
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        out.push({
          w: bw,
          h: bh,
          t,
          x: -d.w / 2 + (i + 0.5) * (d.w / nx) + r(0.08),
          y: (j + 0.5) * (d.h / ny) + j * 0.03,
          z: j * 0.1 + r(0.05),
          mat,
          kg: d.mat === "bricks" ? 60 : 20,
        });
    return out;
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
    const boxes: Heap["boxes"] = [];
    for (const b of this.bits(d)) {
      const id = w.addBox(b.w / 2, b.h / 2, b.t / 2, ox + b.x, b.y, b.z, b.kg);
      if (id === null) continue;
      const m = new Mesh(this.debrisGeo, b.mat);
      m.scale.set(b.w, b.h, b.t);
      m.position.set(b.x, b.y, b.z);
      m.castShadow = true;
      group.add(m);
      boxes.push({ id, mesh: m });
    }
    this.heaps.push({ group, slot: ox, boxes, at: performance.now() });
    this.sound(d.kind === "window" || d.mat === "glass" ? "glass" : "crash", d.x, d.y);
    if (d.kind === "roof" || d.kind === "floor") this.sound("planks", d.x, d.y);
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
      // (hung: it stays leant where it stopped — no lying, no limbing — till it's cut again)
      const ms = f.hung ? Math.min(now - f.at, HUNG_HOLD) : f.lying ? Math.min(now - f.at, FALL_MS + 300) : now - f.at;
      const look = fallLook(ms, f.rest);
      f.pivot.quaternion.setFromAxisAngle(f.axis, look.angle);
      // (its crown's shake: a twist across its fall)
      if (look.shake) f.pivot.quaternion.multiply(shakeQ.setFromAxisAngle(f.dir, look.shake));
      if (look.fade < 1) {
        // (limbed: sunk into the snow as its logs are laid)
        f.pivot.scale.setScalar(Math.max(0.01, look.fade));
      }
      if (!f.whoosh && look.angle >= f.rest * 0.45) {
        f.whoosh = true;
        this.sound("whoosh", f.pivot.position.x, f.pivot.position.z);
      }
      if (!f.thud && look.angle >= f.rest - 1e-3) {
        f.thud = true;
        this.sound("thud", f.pivot.position.x, f.pivot.position.z);
        this.sound("chop", f.pivot.position.x + f.dir.x * 3, f.pivot.position.z + f.dir.z * 3);
      }
      if (look.done) {
        f.pivot.removeFromParent();
        f.tree.dispose();
        this.falls.splice(i, 1);
      }
    }
    // "Timber!"'s lines: pulsing, gone in time
    this.timberMat.opacity = 0.45 + 0.35 * (0.5 + 0.5 * Math.sin(now / 120));
    for (const [k, n] of this.notches) if (now > n.until) this.dropNotch(k);
    for (const [k, t] of this.timbers)
      if (now > t.until) {
        t.mesh.removeFromParent();
        t.mesh.geometry.dispose();
        this.timbers.delete(k);
      }
    // the chips
    for (let i = this.chips.length - 1; i >= 0; i--) {
      const c = this.chips[i];
      c.t += dt;
      c.v.y -= 9.81 * dt * (c.life < 0.8 ? 0.35 : 1);
      c.m.position.addScaledVector(c.v, dt);
      c.m.rotation.x += dt * 9;
      c.m.rotation.z += dt * 7;
      if (c.t > c.life) {
        c.m.removeFromParent();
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
    // the saw: spun up while it runs, each log fed through, its planks off onto the outfeed, sawdust
    const wall = Date.now();
    const run = this.saw && this.saw.until > wall ? this.saw : null;
    const running = !!run;
    this.spin += ((running ? 1 : 0) - this.spin) * (1 - Math.exp(-dt * (running ? 3 : 1.2)));
    if (this.blade) this.blade.rotation.z -= this.spin * dt * 60;
    let cutting = false;
    if (this.sawLog) {
      this.sawLog.visible = running;
      if (run) {
        const k = Math.max(0, Math.min(1, (wall - run.from) / Math.max(1, run.until - run.from)));
        const n = Math.max(1, run.logs);
        const i = Math.min(n - 1, Math.floor(k * n));
        const u = k * n - i;
        this.sawLog.position.x = SAW.x - 1.3 + u * 2.6;
        cutting = u > 0.12 && u < 0.88;
        const off = Math.round((Math.max(0, u - 0.3) / 0.7) * 6);
        this.outfeed.forEach((m, j) => {
          m.visible = j < off;
        });
        if (cutting && now - this.dustAt > 70) {
          this.dustAt = now;
          this.dust(SAW.x + 0.3, this.ground(SAW.x, SAW.y) + 0.95, SAW.y);
        }
      } else for (const m of this.outfeed) m.visible = false;
    }
    this.whine(running, cutting);
    // the ghosts: the ready ones breathe
    const k = 0.5 + 0.5 * Math.sin(now / 420);
    this.ghostOn.opacity = 0.24 + 0.14 * k;
    this.ghostDown.opacity = 0.16 + 0.12 * k;
    for (const o of this.ghosts.children) if (o.userData.spin) o.rotation.y += dt * 1.2;
  }

  // ── sounds: the game's recordings (public/sfx), the saw synthesized ──
  private me = { x: 0, y: 0 };
  private near(x: number, z: number, far: number): number {
    const d = Math.hypot(x - this.me.x, z - this.me.y);
    return d >= far ? 0 : (1 - d / far) ** 2;
  }
  private buffer(path: string): AudioBuffer | null {
    const have = this.bank.get(path);
    if (have && typeof have !== "string") return have;
    if (have) return null;
    this.bank.set(path, "loading");
    const ctx = this.mixer.ensure();
    void fetch(asset(`/sfx/${path}`))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => {
        this.bank.set(path, buf);
      })
      .catch(() => this.bank.set(path, "failed"));
    return null;
  }
  /** (warm the bank: the first blow's sound isn't lost to its fetch) */
  warm() {
    for (const list of Object.values(SOUNDS)) for (const p of list) this.buffer(p);
  }
  private sound(kind: Sound, x: number, z: number) {
    const ctx = this.mixer.ensure();
    if (ctx.state !== "running") return;
    const far =
      kind === "creak" || kind === "crash" || kind === "thud" || kind === "whoosh" || kind === "crack" ? 80 : 38;
    const k = this.near(x, z, far);
    if (k <= 0.01) return;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.connect(this.mixer.buses.effects);
    out.gain.value = k;
    if (kind in SOUNDS) {
      const list = SOUNDS[kind as keyof typeof SOUNDS];
      const buf = this.buffer(list[Math.floor(Math.random() * list.length)]);
      if (buf) {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        // (a tool's blow: pitched by what it is — the hammer's a light tap, the sledge low)
        src.playbackRate.value =
          (kind === "tap" ? 1.5 : kind === "sledge" ? 0.85 : kind === "chop" ? 1.1 : 1) * (0.94 + Math.random() * 0.12);
        const g = ctx.createGain();
        g.gain.value = kind === "planks" ? 1.4 : kind === "crack" ? 0.8 : 1;
        src.connect(g).connect(out);
        src.start(t);
        return;
      }
    }
    const noise = (len: number, f: number, q: number, peak: number, at = 0, f1?: number) => {
      const n = Math.ceil(ctx.sampleRate * len);
      const buf = ctx.createBuffer(1, n, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(f, t + at);
      if (f1) bp.frequency.exponentialRampToValueAtTime(f1, t + at + len);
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
    // (the synthesized: the creak and the whoosh have no recording; the rest while theirs is fetched)
    if (kind === "chop") {
      noise(0.12, 900, 1.2, 0.9);
      tone("triangle", 220, 120, 0.1, 0.35);
    } else if (kind === "tap") {
      tone("sine", 2300, 1900, 0.09, 0.18);
      noise(0.05, 3000, 2, 0.3);
    } else if (kind === "thud" || kind === "sledge") {
      tone("sine", 95, 45, 0.35, 0.7);
      noise(0.3, 300, 0.8, 0.8);
    } else if (kind === "creak") {
      // (the trunk going: the hinge's cracks, a long low groan rising)
      noise(0.08, 1800, 1.5, 0.8);
      noise(0.06, 2400, 1.5, 0.6, 0.35);
      tone("sawtooth", 62, 150, 1.5, 0.05, 0.05);
      tone("triangle", 90, 180, 1.2, 0.05, 0.4);
    } else if (kind === "whoosh") {
      // (the crown through the air: a falling sweep of noise)
      noise(0.7, 900, 0.6, 0.9, 0, 220);
    } else if (kind === "glass") {
      noise(0.25, 4200, 1.2, 0.7);
      tone("sine", 3100, 2600, 0.2, 0.08);
    } else if (kind === "planks" || kind === "crack") {
      noise(0.1, kind === "crack" ? 2200 : 700, 1.4, 0.8);
    } else {
      noise(0.5, 600, 0.7, 1);
      tone("sine", 80, 40, 0.4, 0.5);
    }
  }
  /** The saw: its motor spun up and run down (`on`), the blade's bite while a log's in it (`cut`: a hiss, the motor
   *  dragged down a little). */
  private whine(on: boolean, cut: boolean) {
    const want = on ? this.near(SAW.x, SAW.y, 50) * 0.07 : 0;
    if (!this.buzz && want <= 0.001) return;
    const ctx = this.mixer.ensure();
    if (!this.buzz) {
      if (ctx.state !== "running") return;
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = 60;
      const g = ctx.createGain();
      g.gain.value = 0;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1400;
      o.connect(lp).connect(g).connect(this.mixer.buses.effects);
      o.start();
      // (the cut: a loop of noise through a band where a blade in wood sings)
      const len = ctx.sampleRate;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const n = ctx.createBufferSource();
      n.buffer = buf;
      n.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2600;
      bp.Q.value = 2.5;
      const cg = ctx.createGain();
      cg.gain.value = 0;
      n.connect(bp).connect(cg).connect(this.mixer.buses.effects);
      n.start();
      this.buzz = { o, g, cut: cg, n, bp };
    }
    const t = ctx.currentTime;
    const k = this.near(SAW.x, SAW.y, 50);
    this.buzz.g.gain.setTargetAtTime(want, t, 0.2);
    // (spun up to its note, dragged down in the cut, running down when off)
    this.buzz.o.frequency.setTargetAtTime(on ? (cut ? 190 : 230) : 40, t, on ? 0.35 : 0.9);
    this.buzz.cut.gain.setTargetAtTime(cut ? k * 0.12 : 0, t, 0.06);
    this.buzz.bp.frequency.setTargetAtTime(cut ? 2300 + 300 * Math.sin(t * 7) : 2600, t, 0.05);
    if (want <= 0.001 && this.spin < 0.02) {
      this.buzz.o.stop(t + 0.5);
      this.buzz.n.stop(t + 0.5);
      this.buzz = null;
    }
  }

  dispose() {
    this.dead = true;
    this.root.removeFromParent();
    for (const h of this.heaps) this.dropHeap(h);
    this.heaps = [];
    for (const l of this.sites.values()) this.dropSite(l);
    this.sites.clear();
    this.world?.destroy();
    this.world = null;
    this.buzz?.o.stop();
    this.buzz?.n.stop();
    this.buzz = null;
    this.root.traverse((o) => {
      const m = o as Mesh;
      if (
        m.isMesh &&
        m.geometry !== this.debrisGeo &&
        m.geometry !== this.chipGeo &&
        m.geometry !== this.dustGeo &&
        !(m as unknown as InstancedMesh).isInstancedMesh
      )
        m.geometry.dispose();
    });
    this.chipGeo.dispose();
    this.dustGeo.dispose();
    this.debrisGeo.dispose();
    for (const m of [
      this.ghostOn,
      this.ghostOff,
      this.ghostDown,
      this.ghostBuild,
      this.timberMat,
      this.mats.vertex,
      ...Object.values(this.chipMats),
      ...this.debrisMats.values(),
    ])
      m.dispose();
  }
}
const shakeQ = new Quaternion();
