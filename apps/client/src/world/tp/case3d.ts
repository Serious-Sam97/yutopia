import { CASE, CAUGHT, type CaseView, type WrittenCase } from "@yutopia/shared/cases";

const CASE_FLOOD_R = CAUGHT.floodR;

import type * as GroundsModule from "@yutopia/shared/grounds";
import type { SolidBox3 } from "@yutopia/shared/shapes";
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Sprite,
  SpriteMaterial,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";
import { type ClueAt, clueShown, type Hand, tapeRing } from "../case-math";
import { loadLifeGLTF } from "../look/life-assets";
import { litMaterial } from "../look/lit";
import type { ThirdPersonView } from "./view";

// ── (plan 155 F3b) the clues' things: tools/art/clues/build_clues.py's one GLB, a node a prop (cases.ts `prop`), loaded
// while anyone holds it (a case's scene, the found card's close-up), let go when nobody does ──
type Props = Map<string, BufferGeometry>;
let propsP: Promise<Props> | null = null;
let propsHeld = 0;
/** The props, loaded once while held — call `letGoProps()` for each */
export function holdProps(renderer: WebGLRenderer): Promise<Props> {
  propsHeld++;
  propsP ??= loadLifeGLTF(renderer, asset("/life/clues/clues.glb")).then(
    (g) => {
      const out: Props = new Map();
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        // (each node offset in the file: its place zeroed, its turn and size kept)
        const mx = m.matrixWorld.clone();
        mx.elements[12] = 0;
        mx.elements[14] = 0;
        const geo = m.geometry.clone().applyMatrix4(mx);
        out.set(m.name.replace(/_\d+$/, ""), geo);
        m.geometry.dispose();
        (m.material as Material).dispose();
      });
      return out;
    },
    () => new Map() as Props,
  );
  return propsP;
}
export function letGoProps(): void {
  propsHeld = Math.max(0, propsHeld - 1);
  if (propsHeld || !propsP) return;
  const p = propsP;
  propsP = null;
  void p.then((m) => {
    for (const g of m.values()) g.dispose();
  });
}
/** The flat ones: drawn on the snow (a decal), not a thing */
const DECALS = new Set(["tracks", "wet", "dogprints", "ash"]);
/** A prop stands this far from the scene in sight (m) */
const PROP_R = 40;
/** A stable turn from a clue's id */
const turnOf = (id: string) => {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 628) / 100;
};

// (plan 149) A case's scene as it's seen, loaded while I've a case (world/detective.ts): police tape round it (posts on
// the scene's ring, the yellow tape between them), my own case's clues — found: a numbered evidence tent where each lay;
// not yet: a faint glint once I'm near (L.A. Noire's shimmer), the UV's only in my UV beam, a violet smear —, nobody
// else's. On the land only (a written case's scene indoors: its clues chime and prompt, but aren't drawn). Land coords:
// x, z on the land, y up.

type G = typeof GroundsModule;
type Me = { x: number; y: number; level: number };
const TAPE_H = 0.92;
const POST_H = 1.05;

interface ClueDraw {
  id: string;
  tent: Mesh | null;
  glint: Sprite;
  uv: Mesh;
  y: number;
  prop: Mesh | null;
  decal: Mesh | null;
}
interface Puff {
  pts: Points;
  vel: Float32Array;
  t0: number;
}
interface Omen {
  s: Sprite;
  t0: number;
}

/** (plan 172) The lair's own piece by creature: how far beyond the spot it stands, how deep it's sunk in the land */
// `walls`: what stops a walker there — [x, depth behind the front, half width, half depth, height], the piece's own
// metres (the barn's walls and its shut door, the cave's flanks and back, the culvert's headwall and bank)
const DENS: Record<string, { prop: string; back: number; sink: number; walls: number[][] }> = {
  shadowed: { prop: "hatch", back: 1.4, sink: 0, walls: [] },
  hollow: {
    prop: "cave",
    back: 4.2,
    sink: 0.12,
    walls: [
      [-1.45, 1.3, 0.5, 1.4, 1.5],
      [1.45, 1.3, 0.5, 1.4, 1.5],
      [0, 2.7, 1.9, 0.6, 1.7],
    ],
  },
  moth: {
    prop: "barn",
    back: 4.6,
    sink: 0.05,
    walls: [
      [-2.14, 2.5, 0.07, 2.5, 3.5],
      [2.14, 2.5, 0.07, 2.5, 3.5],
      [0, 5, 2.2, 0.07, 3.5],
      [-1.9, 0.02, 0.3, 0.07, 3.5],
      [1.9, 0.02, 0.3, 0.07, 3.5],
      [-0.72, -0.02, 0.72, 0.06, 3],
    ],
  },
  drowned: {
    prop: "culvert",
    back: 3.8,
    sink: 0.1,
    walls: [
      [0, 0.3, 1.5, 0.16, 2.1],
      [0, 2.8, 3, 2, 1.6],
    ],
  },
};
const LAIR_KEY = "case:lair";

export class Case3 {
  readonly root = new Group();
  private tape: Mesh | null = null;
  private tapeSig = "";
  private clues = new Map<string, ClueDraw>();
  private clueSig = "";
  private readonly tapeMat = new MeshStandardMaterial({ color: 0xf2c31b, roughness: 0.6, side: DoubleSide });
  private readonly postMat = new MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.7 });
  private readonly tentGeo: BufferGeometry;
  private readonly tentMats = new Map<number, MeshStandardMaterial>();
  private readonly glintMat: SpriteMaterial;
  private readonly uvMat = new MeshBasicMaterial({
    color: 0x9d6bff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  });
  private readonly uvGeo = new CircleGeometry(0.45, 18).rotateX(-Math.PI / 2);
  private dead = false;
  // (plan 155) the props, the decals, the dust, the omens
  private props: Props | null = null;
  private readonly propMat: MeshStandardMaterial;
  private readonly decalMats = new Map<string, MeshStandardMaterial>();
  private puffs: Puff[] = [];
  private readonly puffMat = new PointsMaterial({
    color: 0xd9d4c8,
    size: 0.05,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  });
  private omens: Omen[] = [];
  // (plan 155) the lair dressed once it's known: by its zone
  private lair: Group | null = null;
  private lairWalls: SolidBox3[] = [];
  /** the physics world the lair's walls are in (null: not put yet — Jolt loads late, or it was remade) */
  private wallsIn: {
    setStatic(k: string, s: SolidBox3[], layer: "wall"): boolean;
    remove(k: string): void;
    settle(): void;
  } | null = null;
  private wallsTick() {
    const w = this.tp.physics?.carWorld ?? null;
    if (w === this.wallsIn || !this.lairWalls.length) return;
    this.wallsIn = null;
    if (!w) return;
    if (w.setStatic(LAIR_KEY, this.lairWalls, "wall")) w.settle();
    this.wallsIn = w;
  }
  private lairSig = "";
  // (plan 172 phase 14, the rest) a case being written, drawn where it'll be
  private draftGrp: Group | null = null;
  private draftSig = "";
  private readonly draftMats = [0xf2c31b, 0xd2452f, 0x7a4fd0, 0x3fa7d6].map(
    (color) => new MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthTest: false }),
  );
  // (plan 172, the rest) tape where it struck again; the scene dressed by the case's kind
  private more: Group | null = null;
  private moreSig = "";
  private readonly moreGeos: BufferGeometry[] = [];
  private readonly woolMat = new MeshStandardMaterial({ color: 0xe9e4d6, roughness: 1 });
  private readonly lairGeos: BufferGeometry[] = [];
  private omenMat: SpriteMaterial | null = null;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
  ) {
    this.root.name = "case-scene";
    this.propMat = litMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.8,
    }) as unknown as MeshStandardMaterial;
    tp.light.patch(this.propMat);
    void holdProps(tp.renderer).then((m) => {
      if (this.dead) return;
      this.props = m;
      // (the clues laid before they came: laid again)
      this.clueSig = "";
    });
    // the evidence tent: an A of card, yellow, on the ground
    const a = new BoxGeometry(0.16, 0.004, 0.13).rotateX(0.95).translate(0, 0.055, 0.04);
    const b = new BoxGeometry(0.16, 0.004, 0.13).rotateX(-0.95).translate(0, 0.055, -0.04);
    this.tentGeo = mergeGeometries([a, b], false);
    a.dispose();
    b.dispose();
    // the glint: a soft star
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    if (g) {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
      r.addColorStop(0, "rgba(255,248,220,1)");
      r.addColorStop(0.25, "rgba(255,236,170,.55)");
      r.addColorStop(1, "rgba(255,236,170,0)");
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "rgba(255,250,235,.9)";
      g.fillRect(31, 4, 2, 56);
      g.fillRect(4, 31, 56, 2);
    }
    this.glintMat = new SpriteMaterial({
      map: new CanvasTexture(cv),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      opacity: 0,
    });
    tp.scene.add(this.root);
  }

  private ground(x: number, z: number): number {
    return this.G.heightAt(x, z);
  }

  /** Each frame: the case I work on (null: none), where I am, what's in my hand. */
  frame(v: CaseView | null, me: Me, hand: Hand): void {
    if (this.dead) return;
    this.lay(v);
    this.root.visible = !!v && me.level === 0;
    this.stepPuffs();
    this.stepOmens(me);
    this.layLair(v);
    this.wallsTick();
    this.layMore(v);
    if (!v || me.level !== 0) return;
    const t = performance.now() / 1000;
    const near = Math.hypot(v.scene.x - me.x, v.scene.y - me.y) < PROP_R + v.scene.r;
    for (const c of v.clues) {
      const d = this.clues.get(c.id);
      if (!d) continue;
      const shown = clueShown(c as ClueAt, me, hand);
      if (shown === "marker" && !d.tent) {
        // (found: its tent, numbered by its colour band — the order they were laid)
        const n = v.clues.indexOf(c);
        let mat = this.tentMats.get(n);
        if (!mat) {
          mat = new MeshStandardMaterial({ color: n % 2 ? 0xf2c31b : 0xf6d24a, roughness: 0.55 });
          this.tentMats.set(n, mat);
        }
        d.tent = new Mesh(this.tentGeo, mat);
        d.tent.position.set(c.x + 0.25, d.y, c.y + 0.1);
        d.tent.rotation.y = n * 0.7;
        d.tent.castShadow = true;
        this.root.add(d.tent);
      }
      if (d.tent) d.tent.visible = shown === "marker";
      // the glint: breathing, brighter as I near
      const glint = shown === "glint";
      d.glint.visible = glint;
      if (glint) {
        const dist = Math.hypot(c.x - me.x, c.y - me.y);
        const k = Math.max(0.15, 1 - dist / 8);
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.6 + c.x);
        d.glint.scale.setScalar(0.18 + 0.12 * pulse * k);
        (d.glint.material as SpriteMaterial).opacity = 0.25 + 0.55 * pulse * k;
      }
      d.uv.visible = shown === "uv";
      if (d.prop) d.prop.visible = near;
      if (d.decal) d.decal.visible = near;
    }
    this.uvMat.opacity = 0.55 + 0.25 * Math.sin(t * 3.1);
  }

  /** The tape and the clues' things laid for a case (again only when it changes) */
  private lay(v: CaseView | null): void {
    const sig = v && v.scene.level === 0 ? `${v.id}|${v.scene.x},${v.scene.y},${v.scene.r}` : "";
    if (sig !== this.tapeSig) {
      this.tapeSig = sig;
      if (this.tape) {
        this.tape.removeFromParent();
        this.tape.geometry.dispose();
        this.tape = null;
      }
      if (v && sig) this.tape = this.tapeOf(v.scene);
    }
    const csig = v ? `${v.id}|${v.clues.map((c) => `${c.id}:${c.x},${c.y},${c.z},${c.level}`).join(";")}` : "";
    if (csig === this.clueSig) return;
    this.clueSig = csig;
    for (const d of this.clues.values()) this.dropClue(d);
    this.clues.clear();
    if (!v) return;
    for (const c of v.clues) {
      if (c.level !== 0) continue;
      const y = this.ground(c.x, c.y);
      const glint = new Sprite(this.glintMat.clone());
      glint.position.set(c.x, y + 0.12 + c.z, c.y);
      glint.renderOrder = 6;
      glint.visible = false;
      this.root.add(glint);
      const uv = new Mesh(this.uvGeo, this.uvMat);
      // (on a wall or a door — z up — stood up facing out; on the ground, laid flat)
      if (c.z > 0.3) {
        uv.rotation.x = Math.PI / 2;
        uv.position.set(c.x, y + c.z, c.y);
      } else uv.position.set(c.x, y + 0.03, c.y);
      uv.renderOrder = 5;
      uv.visible = false;
      this.root.add(uv);
      // (the ash: a heap where it starts, and its line on)
      const prop = c.prop && (!DECALS.has(c.prop) || c.prop === "ash") ? this.propOf(c.prop, c, y) : null;
      // (a trail's decal runs from the clue on away from the scene: the way it went)
      const decal = c.prop && DECALS.has(c.prop) ? this.decalOf(c.prop, c, v.scene) : null;
      this.clues.set(c.id, { id: c.id, tent: null, glint, uv, y, prop, decal });
    }
  }

  /** The clue's thing where it lies (the handprint post: stood beside its mark, the board at the mark's height) */
  private propOf(name: string, c: { id: string; x: number; y: number; z: number }, y: number): Mesh | null {
    const geo = this.props?.get(name);
    if (!geo) return null;
    const m = new Mesh(geo, this.propMat);
    const a = turnOf(c.id);
    if (name === "post") m.position.set(c.x - Math.sin(a) * 0.12, y, c.y - Math.cos(a) * 0.12);
    else m.position.set(c.x, y + 0.005, c.y);
    m.rotation.y = a;
    m.castShadow = name === "post";
    m.receiveShadow = true;
    m.name = `clue-${name}`;
    this.root.add(m);
    return m;
  }

  /** A trail on the snow: a strip laid over the land, 7 m from the clue on, away from the scene */
  private decalOf(name: string, c: { x: number; y: number }, scene: { x: number; y: number }): Mesh {
    const dx = c.x - scene.x;
    const dz = c.y - scene.y;
    const l = Math.hypot(dx, dz) || 1;
    const ux = dx / l;
    const uz = dz / l;
    const len = name === "dogprints" ? 3 : 7;
    const w = name === "wet" ? 0.9 : name === "ash" ? 0.5 : 0.8;
    const seg = 14;
    const pos = new Float32Array((seg + 1) * 2 * 3);
    const uvs = new Float32Array((seg + 1) * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i <= seg; i++) {
      const t = i / seg;
      const along = -1 + t * len;
      // (a little wander, so it isn't ruled)
      const side = Math.sin(t * 5 + c.x) * 0.25;
      const cx = c.x + ux * along - uz * side;
      const cz = c.y + uz * along + ux * side;
      for (let k = 0; k < 2; k++) {
        const s = (k - 0.5) * w;
        const px = cx - uz * s;
        const pz = cz + ux * s;
        const j = i * 2 + k;
        pos[j * 3] = px;
        pos[j * 3 + 1] = this.ground(px, pz) + 0.02;
        pos[j * 3 + 2] = pz;
        uvs[j * 2] = k;
        uvs[j * 2 + 1] = (t * len) / 2;
      }
      if (i < seg) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("uv", new BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new Mesh(g, this.decalMat(name));
    m.renderOrder = 4;
    m.receiveShadow = true;
    m.name = `clue-${name}`;
    this.root.add(m);
    return m;
  }

  private decalMat(name: string): MeshStandardMaterial {
    let m = this.decalMats.get(name);
    if (m) return m;
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 256;
    const g = cv.getContext("2d");
    if (g) drawDecal(g, name);
    const tex = new CanvasTexture(cv);
    tex.wrapT = RepeatWrapping;
    m = litMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      roughness: name === "wet" ? 0.2 : 0.9,
    }) as unknown as MeshStandardMaterial;
    this.tp.light.patch(m);
    this.decalMats.set(name, m);
    return m;
  }

  /** (plan 155) The lair, once it's known (found, won): dressed by its creature's zone — the woods' birch splinters
   *  and a bundle of sticks, the street's blown bulbs and wing scales, the water's ice hole and weed, the nest's ash */
  private layLair(v: CaseView | null) {
    const l = v && (v.stage === "found" || v.stage === "won") ? v.creature.lair : null;
    const kind = v?.creature.kind ?? "";
    const sig = l && l.level === 0 && this.props ? `${v?.id}|${l.x},${l.y}|${kind}` : "";
    if (sig === this.lairSig) return;
    this.lairSig = sig;
    if (this.lair) {
      this.lair.removeFromParent();
      this.lair = null;
    }
    for (const g of this.lairGeos) g.dispose();
    this.lairGeos.length = 0;
    this.lairWalls = [];
    this.wallsIn?.remove(LAIR_KEY);
    this.wallsIn = null;
    if (!l || !sig) return;
    const grp = new Group();
    grp.name = "case-lair";
    const at = (a: number, r: number) => {
      const x = l.x + Math.cos(a) * r;
      const z = l.y + Math.sin(a) * r;
      return { x, z, y: this.ground(x, z) };
    };
    const put = (prop: string, a: number, r: number) => {
      const geo = this.props?.get(prop);
      if (!geo) return;
      const p = at(a, r);
      const m = new Mesh(geo, this.propMat);
      m.position.set(p.x, p.y + 0.005, p.z);
      m.rotation.y = a * 3.1;
      m.receiveShadow = true;
      grp.add(m);
    };
    const patch = (name: string, r: number) => {
      const g = new CircleGeometry(r, 24).rotateX(-Math.PI / 2);
      this.lairGeos.push(g);
      const m = new Mesh(g, this.decalMat(name));
      m.position.set(l.x, this.ground(l.x, l.y) + 0.03, l.y);
      m.renderOrder = 4;
      grp.add(m);
    };
    // (plan 172) the place itself, a little beyond the spot from the scene and facing back at whoever comes:
    // the nest's hatch, the Hollow's cave mouth, the Moth's shut barn, the Drowned's culvert
    const den = DENS[kind] ?? DENS.shadowed;
    const dgeo = this.props?.get(den.prop);
    if (dgeo && v) {
      const dx = l.x - v.scene.x;
      const dz = l.y - v.scene.y;
      const d = Math.hypot(dx, dz) || 1;
      const x = l.x + (dx / d) * den.back;
      const z = l.y + (dz / d) * den.back;
      const m = new Mesh(dgeo, this.propMat);
      m.position.set(x, this.ground(x, z) - den.sink, z);
      m.rotation.y = Math.atan2(-dx, -dz);
      m.castShadow = den.back > 2;
      m.receiveShadow = true;
      m.name = `lair-${den.prop}`;
      grp.add(m);
      // (what stops a walker: the client's own physics — the server takes moves as sent)
      const a = m.rotation.y;
      const gy = m.position.y;
      this.lairWalls = den.walls.map(([bx, by, hx, hz, h]) => ({
        t: "box" as const,
        x: x + bx * Math.cos(a) - by * Math.sin(a),
        y: gy + h / 2,
        z: z - bx * Math.sin(a) - by * Math.cos(a),
        hx,
        hy: h / 2 + 0.3,
        hz,
        a,
      }));
    }
    if (kind === "hollow") {
      for (let i = 0; i < 5; i++) put("bark", i * 1.26, 1.6 + (i % 2));
      // a bundle of sticks, leant together
      const sticks: BufferGeometry[] = [];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        sticks.push(
          new CylinderGeometry(0.025, 0.04, 1.9, 5)
            .translate(0, 0.95, 0)
            .rotateZ(0.32)
            .rotateY(a)
            .translate(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55),
        );
      }
      const g = mergeGeometries(sticks, false);
      for (const x of sticks) x.dispose();
      this.lairGeos.push(g);
      const p = at(0.4, 2.6);
      const m = new Mesh(g, this.postMat);
      m.position.set(p.x, p.y, p.z);
      m.castShadow = true;
      grp.add(m);
    } else if (kind === "moth") {
      for (let i = 0; i < 3; i++) put("bulb", i * 2.1, 1.2 + i * 0.6);
      for (let i = 0; i < 4; i++) put("scale", i * 1.57 + 0.5, 0.8 + i * 0.5);
    } else if (kind === "drowned") {
      patch("wet", 2.4);
      // the ice hole: dark water in a pale rim
      const hole = new CircleGeometry(0.85, 20).rotateX(-Math.PI / 2);
      const rim = new CylinderGeometry(1.05, 1.15, 0.08, 20, 1, true);
      this.lairGeos.push(hole, rim);
      const y = this.ground(l.x, l.y);
      const hm = new Mesh(hole, this.uvHole());
      hm.position.set(l.x + 1.2, y + 0.035, l.y);
      const rm = new Mesh(rim, this.rimMat());
      rm.position.set(l.x + 1.2, y + 0.03, l.y);
      grp.add(hm, rm);
      put("rag", 2.5, 1.8);
    } else {
      patch("ash", 2.2);
      for (let i = 0; i < 3; i++) put("ash", i * 2.1, 1.4 + i * 0.4);
    }
    this.root.add(grp);
    this.lair = grp;
  }
  /** (plan 172 phase 9, the second phases) The Drowned's lair flooded: dark water over the low ground round it,
   *  come up over a few seconds */
  private floodMesh: Mesh | null = null;
  private floodAt = 0;
  private floodMat: MeshStandardMaterial | null = null;
  flood(v: CaseView | null): void {
    if (this.dead) return;
    const l = v?.creature.lair && v.creature.lair.level === 0 ? v.creature.lair : null;
    if (!l) {
      if (this.floodMesh) {
        this.floodMesh.removeFromParent();
        this.floodMesh.geometry.dispose();
        this.floodMesh = null;
      }
      return;
    }
    if (!this.floodMesh) {
      this.floodMat ??= new MeshStandardMaterial({
        color: 0x16303c,
        roughness: 0.12,
        metalness: 0.3,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      });
      this.floodMesh = new Mesh(new CircleGeometry(CASE_FLOOD_R, 40).rotateX(-Math.PI / 2), this.floodMat);
      this.floodMesh.renderOrder = 5;
      this.floodAt = performance.now();
      this.tp.scene.add(this.floodMesh);
    }
    const k = Math.min(1, (performance.now() - this.floodAt) / 4000);
    this.floodMesh.position.set(l.x, this.ground(l.x, l.y) - 0.1 + 0.32 * k, l.y);
    if (this.floodMat) this.floodMat.opacity = 0.82 * k;
  }
  /** (plan 172 phase 14, the rest) The editor's case on the land (the land only): the tape's ring where the scene
   *  is, a numbered-by-height marker a clue (yellow, 1 … 5 taller each), the lair and the second (red, violet), the
   *  trail's stretches joined (blue). Seen through things, as God mode's handles are. */
  draft(w: WrittenCase | null): void {
    if (this.dead) return;
    const sig = w
      ? JSON.stringify([w.scene, w.lair.x, w.lair.y, w.lair.level, w.lair2, w.trail, w.clues.map((c) => c.at), w.plant])
      : "";
    if (sig === this.draftSig) return;
    this.draftSig = sig;
    if (this.draftGrp) {
      this.draftGrp.traverse((o) => (o as Mesh).geometry?.dispose());
      this.draftGrp.removeFromParent();
      this.draftGrp = null;
    }
    if (!w) return;
    const grp = new Group();
    grp.name = "case-draft";
    grp.renderOrder = 20;
    const post = (x: number, z: number, h: number, r: number, mat: number) => {
      const m = new Mesh(new CylinderGeometry(r, r, h, 8).translate(0, h / 2, 0), this.draftMats[mat]);
      m.position.set(x, this.ground(x, z), z);
      m.renderOrder = 20;
      grp.add(m);
    };
    const ring = (x: number, z: number, r: number, mat: number) => {
      const parts: BufferGeometry[] = [];
      const n = Math.max(16, Math.round(r * 4));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const b = ((i + 1) / n) * Math.PI * 2;
        const ax = x + Math.cos(a) * r;
        const az = z + Math.sin(a) * r;
        const bx = x + Math.cos(b) * r;
        const bz = z + Math.sin(b) * r;
        parts.push(
          new BoxGeometry(Math.hypot(bx - ax, bz - az) + 0.02, 0.06, 0.06)
            .rotateY(-Math.atan2(bz - az, bx - ax))
            .translate((ax + bx) / 2, (this.ground(ax, az) + this.ground(bx, bz)) / 2 + 0.12, (az + bz) / 2),
        );
      }
      const g = mergeGeometries(parts, false);
      for (const q of parts) q.dispose();
      const m = new Mesh(g, this.draftMats[mat]);
      m.renderOrder = 20;
      grp.add(m);
    };
    const line = (a: { x: number; y: number }, b: { x: number; y: number }, mat: number) => {
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 0.5) return;
      const ya = this.ground(a.x, a.y) + 0.25;
      const yb = this.ground(b.x, b.y) + 0.25;
      const m = new Mesh(
        new BoxGeometry(len, 0.05, 0.05)
          .rotateZ(Math.atan2(yb - ya, len))
          .rotateY(-Math.atan2(b.y - a.y, b.x - a.x))
          .translate((a.x + b.x) / 2, (ya + yb) / 2, (a.y + b.y) / 2),
        this.draftMats[mat],
      );
      m.renderOrder = 20;
      grp.add(m);
    };
    const set = (q: { x: number; y: number; level: number } | undefined) =>
      !!q && q.level === 0 && (q.x !== 0 || q.y !== 0);
    if (set(w.scene)) ring(w.scene.x, w.scene.y, CASE.sceneR, 0);
    w.clues.forEach((c, i) => {
      if (set(c.at)) post(c.at.x, c.at.y, 0.8 + i * 0.3, 0.07, 0);
    });
    // (the false trace: a violet marker and a small ring)
    if (w.plant && set(w.plant)) {
      post(w.plant.x, w.plant.y, 1.2, 0.07, 2);
      ring(w.plant.x, w.plant.y, 0.8, 2);
    }
    if (set(w.lair)) {
      ring(w.lair.x, w.lair.y, 3, 1);
      post(w.lair.x, w.lair.y, 3, 0.1, 1);
    }
    if (w.lair2 && set(w.lair2)) {
      ring(w.lair2.x, w.lair2.y, 3, 2);
      post(w.lair2.x, w.lair2.y, 3, 0.1, 2);
    }
    let from: { x: number; y: number } | null = set(w.scene) ? w.scene : null;
    for (const t of w.trail ?? []) {
      post(t.x, t.y, 0.6, 0.06, 3);
      if (from) line(from, t, 3);
      from = t;
    }
    if (from && w.trail?.length && set(w.lair)) line(from, w.lair, 3);
    this.tp.scene.add(grp);
    this.draftGrp = grp;
  }
  /** (plan 172, the rest) Tape round each place it struck again (the later nights'), and the first scene dressed by
   *  the case's kind: an ice hole by the lake, a nest that isn't a bird's, wool on a wire, lamps' glass, prints, what
   *  was dropped. Made of plain shapes (and the clue props, once they're in). */
  private layMore(v: CaseView | null) {
    const sc = v && v.scene.level === 0 ? v.scene : null;
    const sig =
      v && sc ? `${v.id}|${v.kind}|${(v.strikes ?? []).map((q) => `${q.x},${q.y}`).join(";")}|${!!this.props}` : "";
    if (sig === this.moreSig) return;
    this.moreSig = sig;
    if (this.more) {
      this.more.traverse((o) => {
        if ((o as Mesh).name === "case-tape") (o as Mesh).geometry.dispose();
      });
      for (const t of this.more.children)
        if (t.name === "case-tape") for (const c of t.children) (c as Mesh).geometry.dispose();
      this.more.removeFromParent();
      this.more = null;
    }
    for (const g of this.moreGeos) g.dispose();
    this.moreGeos.length = 0;
    if (!v || !sc) return;
    const grp = new Group();
    grp.name = "case-more";
    for (const q of v.strikes ?? []) {
      // (the first night's strike may be the scene itself: its tape's up already)
      if (Math.hypot(q.x - sc.x, q.y - sc.y) < sc.r) continue;
      const t = this.tapeOf({ x: q.x, y: q.y, r: 7 });
      grp.add(t);
    }
    const A = 2.2;
    const cx = sc.x + Math.cos(A) * sc.r * 0.55;
    const cz = sc.y + Math.sin(A) * sc.r * 0.55;
    const cy = this.ground(cx, cz);
    const add = (g: BufferGeometry, mat: MeshStandardMaterial, x = cx, y = cy, z = cz) => {
      this.moreGeos.push(g);
      const m = new Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      grp.add(m);
      return m;
    };
    const prop = (name: string, dx: number, dz: number) => {
      const geo = this.props?.get(name);
      if (!geo) return;
      const m = new Mesh(geo, this.propMat);
      m.position.set(cx + dx, this.ground(cx + dx, cz + dz) + 0.005, cz + dz);
      m.rotation.y = dx * 2.3 + dz;
      m.receiveShadow = true;
      grp.add(m);
    };
    if (v.kind === "lake") {
      const m = add(new CircleGeometry(0.8, 20).rotateX(-Math.PI / 2), this.uvHole(), cx, cy + 0.035, cz);
      m.castShadow = false;
      add(new CylinderGeometry(1, 1.1, 0.08, 20, 1, true), this.rimMat(), cx, cy + 0.03, cz);
      prop("rag", 1.6, 0.4);
    } else if (v.kind === "nest") {
      // a nest that isn't a bird's: a ring of sticks, too big, on the ground
      const sticks: BufferGeometry[] = [];
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2;
        const r = 0.8 + ((i * 7) % 5) * 0.05;
        sticks.push(
          new CylinderGeometry(0.02, 0.03, 0.9 + ((i * 3) % 4) * 0.12, 5)
            .rotateZ(Math.PI / 2 - 0.25 + ((i * 5) % 3) * 0.12)
            .rotateY(-a + Math.PI / 2 + ((i % 3) - 1) * 0.3)
            .translate(Math.cos(a) * r, 0.1 + ((i * 11) % 4) * 0.07, Math.sin(a) * r),
        );
      }
      const g = mergeGeometries(sticks, false);
      for (const x of sticks) x.dispose();
      add(g, this.postMat);
      prop("bark", 0.2, 0.1);
    } else if (v.kind === "herd") {
      // wool on the wire: a run of fence, tufts caught along it
      const parts: BufferGeometry[] = [];
      for (let i = 0; i < 4; i++)
        parts.push(new CylinderGeometry(0.04, 0.05, 1.1, 6).translate(i * 1.8 - 2.7, 0.55, 0));
      for (const h of [0.45, 0.8, 1.05]) parts.push(new BoxGeometry(5.4, 0.012, 0.012).translate(0, h, 0));
      const g = mergeGeometries(parts, false);
      for (const x of parts) x.dispose();
      const fence = add(g, this.postMat);
      fence.rotation.y = 0.6;
      const tufts: BufferGeometry[] = [];
      for (let i = 0; i < 6; i++)
        tufts.push(
          new BoxGeometry(0.16, 0.1, 0.07).translate(
            i * 0.8 - 2.1,
            [0.45, 0.8, 1.05][i % 3] - 0.03,
            ((i % 2) - 0.5) * 0.04,
          ),
        );
      const tg = mergeGeometries(tufts, false);
      for (const x of tufts) x.dispose();
      add(tg, this.woolMat).rotation.y = 0.6;
    } else if (v.kind === "lights") {
      for (let i = 0; i < 4; i++) prop("bulb", Math.cos(i * 1.7) * (1 + i * 0.5), Math.sin(i * 1.7) * (1 + i * 0.5));
    } else if (v.kind === "prints") {
      const g = new CircleGeometry(1.6, 20).rotateX(-Math.PI / 2);
      const m = add(g, this.decalMat("dogprints"), cx, cy + 0.03, cz);
      m.castShadow = false;
      m.renderOrder = 4;
    } else if (v.kind === "missing") {
      prop("rag", 0.3, 0.2);
      // a lantern dropped, on its side
      add(new CylinderGeometry(0.09, 0.11, 0.3, 8).rotateZ(Math.PI / 2), this.postMat, cx - 0.5, cy + 0.11, cz + 0.6);
    }
    this.root.add(grp);
    this.more = grp;
  }
  private holeMat: MeshStandardMaterial | null = null;
  private rimMat_: MeshStandardMaterial | null = null;
  private uvHole(): MeshStandardMaterial {
    if (!this.holeMat) {
      this.holeMat = litMaterial({ color: 0x0b1418, roughness: 0.05 }) as unknown as MeshStandardMaterial;
      this.tp.light.patch(this.holeMat);
    }
    return this.holeMat;
  }
  private rimMat(): MeshStandardMaterial {
    if (!this.rimMat_) {
      this.rimMat_ = litMaterial({ color: 0xdfe9ee, roughness: 0.35 }) as unknown as MeshStandardMaterial;
      this.tp.light.patch(this.rimMat_);
    }
    return this.rimMat_;
  }

  /** (plan 155) The print kit's powder: a puff where it's brushed (mine, or anyone's near) */
  dust(x: number, y: number, z: number): void {
    if (this.dead) return;
    const n = 48;
    const pos = new Float32Array(n * 3);
    const vel = new Float32Array(n * 3);
    const gy = this.ground(x, y) + Math.max(0.05, z);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x + (Math.random() - 0.5) * 0.15;
      pos[i * 3 + 1] = gy + (Math.random() - 0.5) * 0.15;
      pos[i * 3 + 2] = y + (Math.random() - 0.5) * 0.15;
      vel[i * 3] = (Math.random() - 0.5) * 0.5;
      vel[i * 3 + 1] = Math.random() * 0.35;
      vel[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    const pts = new Points(g, this.puffMat.clone());
    pts.frustumCulled = false;
    this.root.add(pts);
    this.puffs.push({ pts, vel, t0: performance.now() });
  }
  private stepPuffs() {
    if (!this.puffs.length) return;
    const now = performance.now();
    const keep: Puff[] = [];
    for (const p of this.puffs) {
      const age = (now - p.t0) / 1000;
      if (age > 1.6) {
        p.pts.removeFromParent();
        p.pts.geometry.dispose();
        (p.pts.material as PointsMaterial).dispose();
        continue;
      }
      const a = p.pts.geometry.getAttribute("position") as BufferAttribute;
      const arr = a.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] += p.vel[i] * 0.016;
        arr[i + 1] += (p.vel[i + 1] - age * 0.25) * 0.016;
        arr[i + 2] += p.vel[i + 2] * 0.016;
      }
      a.needsUpdate = true;
      const m = p.pts.material as PointsMaterial;
      m.opacity = 0.8 * (1 - age / 1.6);
      m.size = 0.05 + age * 0.06;
      keep.push(p);
    }
    this.puffs = keep;
  }

  /** (plan 155 F5b) An omen: a tall shape at the edge of the light, 14–18 m off, there a moment and gone */
  omen(at: { x: number; y: number; level: number }, sec: number): void {
    if (this.dead || at.level !== 0 || this.omens.length) return;
    if (!this.omenMat) {
      const cv = document.createElement("canvas");
      cv.width = 64;
      cv.height = 192;
      const g = cv.getContext("2d");
      if (g) drawShape(g);
      this.omenMat = new SpriteMaterial({
        map: new CanvasTexture(cv),
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
    }
    const a = (sec * 2.39996) % (Math.PI * 2);
    const d = 14 + (sec % 5);
    const x = at.x + Math.cos(a) * d;
    const z = at.y + Math.sin(a) * d;
    const s = new Sprite(this.omenMat.clone());
    s.center.set(0.5, 0);
    s.scale.set(0.9, 2.6, 1);
    s.position.set(x, this.ground(x, z), z);
    this.root.add(s);
    this.omens.push({ s, t0: performance.now() });
  }
  private stepOmens(me: Me) {
    if (!this.omens.length) return;
    const now = performance.now();
    this.omens = this.omens.filter((o) => {
      const age = (now - o.t0) / 1000;
      // (it doesn't stay to be looked at: closer than 9 m, it's gone)
      const close = Math.hypot(o.s.position.x - me.x, o.s.position.z - me.y) < 9;
      if (age > 2.2 || close) {
        o.s.removeFromParent();
        (o.s.material as SpriteMaterial).dispose();
        return false;
      }
      (o.s.material as SpriteMaterial).opacity = 0.75 * Math.min(1, age / 0.4) * Math.min(1, (2.2 - age) / 0.6);
      return true;
    });
  }

  private dropClue(d: ClueDraw) {
    d.tent?.removeFromParent();
    d.prop?.removeFromParent();
    if (d.decal) {
      d.decal.removeFromParent();
      d.decal.geometry.dispose();
    }
    d.glint.removeFromParent();
    (d.glint.material as SpriteMaterial).dispose();
    d.uv.removeFromParent();
  }

  /** The tape: a post every few metres round the ring, the tape strung between them, sagging a little */
  private tapeOf(scene: { x: number; y: number; r: number }): Mesh {
    const ring = tapeRing(scene);
    const parts: BufferGeometry[] = [];
    const ys = ring.map((p) => this.ground(p.x, p.y));
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % ring.length];
      const y0 = ys[i];
      const y1 = ys[(i + 1) % ring.length];
      const dx = q.x - p.x;
      const dz = q.y - p.y;
      const len = Math.hypot(dx, dz);
      const yaw = Math.atan2(dz, dx);
      // (two halves, the middle a little lower: a sag)
      for (const h of [0, 1]) {
        const ax = p.x + dx * h * 0.5;
        const az = p.y + dz * h * 0.5;
        const ay = (h ? (y0 + y1) / 2 - 0.05 : y0) + TAPE_H;
        const by = (h ? y1 : (y0 + y1) / 2 - 0.05) + TAPE_H;
        const seg = new BoxGeometry(len / 2 + 0.02, 0.07, 0.004)
          .rotateZ(Math.atan2(by - ay, len / 2))
          .rotateY(-yaw)
          .translate(ax + dx / 4, (ay + by) / 2, az + dz / 4);
        parts.push(seg);
      }
    }
    const tape = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    const mesh = new Mesh(tape, this.tapeMat);
    mesh.castShadow = false;
    mesh.name = "case-tape";
    // the posts: one mesh too (a group of two materials)
    const posts: BufferGeometry[] = ring.map((p, i) =>
      new CylinderGeometry(0.025, 0.03, POST_H, 6).translate(p.x, ys[i] + POST_H / 2, p.y),
    );
    const pg = mergeGeometries(posts, false);
    for (const g of posts) g.dispose();
    const pm = new Mesh(pg, this.postMat);
    pm.castShadow = true;
    mesh.add(pm);
    this.root.add(mesh);
    return mesh;
  }

  dispose(): void {
    this.dead = true;
    this.wallsIn?.remove(LAIR_KEY);
    this.wallsIn = null;
    for (const d of this.clues.values()) this.dropClue(d);
    this.clues.clear();
    for (const p of this.puffs) {
      p.pts.geometry.dispose();
      (p.pts.material as PointsMaterial).dispose();
    }
    this.puffs = [];
    for (const o of this.omens) (o.s.material as SpriteMaterial).dispose();
    this.omens = [];
    this.omenMat?.map?.dispose();
    this.omenMat?.dispose();
    this.puffMat.dispose();
    this.propMat.dispose();
    for (const m of this.decalMats.values()) {
      m.map?.dispose();
      m.dispose();
    }
    this.decalMats.clear();
    this.props = null;
    letGoProps();
    for (const g of this.lairGeos) g.dispose();
    this.lairGeos.length = 0;
    for (const g of this.moreGeos) g.dispose();
    this.moreGeos.length = 0;
    this.woolMat.dispose();
    if (this.draftGrp) {
      this.draftGrp.traverse((o) => (o as Mesh).geometry?.dispose());
      this.draftGrp.removeFromParent();
      this.draftGrp = null;
    }
    for (const m of this.draftMats) m.dispose();
    if (this.floodMesh) {
      this.floodMesh.removeFromParent();
      this.floodMesh.geometry.dispose();
    }
    this.floodMat?.dispose();
    this.holeMat?.dispose();
    this.rimMat_?.dispose();
    if (this.tape) {
      for (const c of this.tape.children) (c as Mesh).geometry.dispose();
      this.tape.geometry.dispose();
    }
    this.root.removeFromParent();
    this.tentGeo.dispose();
    this.uvGeo.dispose();
    for (const m of this.tentMats.values()) m.dispose();
    this.tapeMat.dispose();
    this.postMat.dispose();
    this.uvMat.dispose();
    this.glintMat.map?.dispose();
    this.glintMat.dispose();
  }
}

/** A trail's picture on the snow (the strip's u across, v along; repeats along) */
function drawDecal(g: CanvasRenderingContext2D, name: string) {
  const W = 128;
  const H = 256;
  g.clearRect(0, 0, W, H);
  if (name === "wet") {
    // a dark, glossy streak, blotched
    for (let i = 0; i < 40; i++) {
      const y = (i / 40) * H;
      const x = W / 2 + Math.sin(i * 1.3) * 14;
      const r = 10 + ((i * 37) % 13);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(40,52,60,.55)");
      gr.addColorStop(1, "rgba(40,52,60,0)");
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    return;
  }
  if (name === "ash") {
    for (let i = 0; i < 900; i++) {
      const y = Math.random() * H;
      const x = W / 2 + (Math.random() + Math.random() - 1) * 26;
      g.fillStyle = `rgba(20,18,18,${0.15 + Math.random() * 0.4})`;
      g.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 3);
    }
    return;
  }
  // prints: pressed into the snow (a blue-grey hollow, a lit rim)
  const print = (x: number, y: number, rx: number, ry: number, rot: number) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.fillStyle = "rgba(120,140,165,.55)";
    g.beginPath();
    g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "rgba(255,255,255,.35)";
    g.lineWidth = 1.5;
    g.beginPath();
    g.ellipse(-1, -1, rx, ry, 0, Math.PI, Math.PI * 1.8);
    g.stroke();
    g.restore();
  };
  if (name === "dogprints") {
    for (let i = 0; i < 6; i++) {
      const y = 20 + i * 40;
      const x = W / 2 + (i % 2 ? 14 : -14) + Math.sin(i) * 6;
      print(x, y, 7, 8, 0);
      for (let k = -1; k <= 1; k++) print(x + k * 7, y - 12 - (k ? 0 : 3), 3, 3.5, 0);
    }
    return;
  }
  // bare feet: a heel, a sole, five toes — left, right
  for (let i = 0; i < 4; i++) {
    const y = 34 + i * 62;
    const left = i % 2 === 0;
    const x = W / 2 + (left ? -16 : 16);
    print(x, y, 9, 13, left ? -0.08 : 0.08);
    print(x + (left ? 2 : -2), y - 20, 8, 9, 0);
    for (let k = 0; k < 5; k++) print(x + (left ? -1 : 1) * (k * 4 - 8), y - 33 + Math.abs(k - 1) * 1.5, 2.4, 3, 0);
  }
}

/** The omen: a tall gaunt shape, soft-edged, darker at its middle */
function drawShape(g: CanvasRenderingContext2D) {
  g.clearRect(0, 0, 64, 192);
  g.filter = "blur(3px)";
  g.fillStyle = "rgba(6,6,8,.95)";
  g.beginPath();
  g.ellipse(32, 26, 9, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(20, 40);
  g.quadraticCurveTo(32, 34, 44, 40);
  g.lineTo(46, 120);
  g.lineTo(40, 188);
  g.lineTo(34, 188);
  g.lineTo(32, 128);
  g.lineTo(30, 188);
  g.lineTo(24, 188);
  g.lineTo(18, 120);
  g.closePath();
  g.fill();
  // (arms too long)
  g.fillRect(14, 44, 5, 92);
  g.fillRect(45, 44, 5, 92);
  g.filter = "none";
}
