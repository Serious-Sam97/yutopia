import type { CaseView } from "@yutopia/shared/cases";
import type * as GroundsModule from "@yutopia/shared/grounds";
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type ClueAt, clueShown, type Hand, tapeRing } from "../case-math";
import type { ThirdPersonView } from "./view";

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
}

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

  constructor(
    tp: ThirdPersonView,
    private readonly G: G,
  ) {
    this.root.name = "case-scene";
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
    if (!v || me.level !== 0) return;
    const t = performance.now() / 1000;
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
      this.clues.set(c.id, { id: c.id, tent: null, glint, uv, y });
    }
  }

  private dropClue(d: ClueDraw) {
    d.tent?.removeFromParent();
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
    for (const d of this.clues.values()) this.dropClue(d);
    this.clues.clear();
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
