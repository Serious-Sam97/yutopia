import { isFloor, STAIRS_D, STOREY } from "@yutopia/shared";
import { cellOf } from "@yutopia/shared/structure";
import { Box3, Frustum, Matrix4, type Mesh, type Object3D, Quaternion, Vector3 } from "three";
import { BelowCull, boxInParent, HIDDEN_LAYER } from "../below-cull";
import type { World3 } from "../build";
import type { Grounds3 } from "../grounds3d";
import { Horizon } from "../horizon";
import { type Gather, lazyMatrices, seal } from "../lazy-matrices";
import { mergeStill, shadowProxy } from "../merge-static";
import { splitTwoPass } from "../two-pass";
import type { ThirdPersonView } from "../view";

/** What Culling reads of the ThirdPersonView (plan 72 phase 4: its dependencies, said). */
export type CullingHost = Pick<
  ThirdPersonView,
  "around" | "camera" | "floors" | "games3" | "level" | "lifts3" | "quality" | "scene" | "stairs3" | "target" | "world"
>;

/** (plan 163 phase 2) how far from the kart park its small pieces are drawn (m), and what's small (a bounding radius,
 *  m); `?kartfar=off`: drawn from anywhere, as they were (A/B) */
const KART_NEAR = 150;
const KART_SMALL = 3;
const KART_FAR_CULL = typeof location === "undefined" || new URLSearchParams(location.search).get("kartfar") !== "off";
/** (plan 165) what the town's buildings hide left out of my view; `?occl=off`: drawn, as it was (A/B) */
const OCCLUDE = typeof location === "undefined" || new URLSearchParams(location.search).get("occl") !== "off";

export class Culling {
  constructor(private readonly c: CullingHost) {}

  // ── what my floor hides (below-cull.ts) ─────────────────────────────────────
  below3 = new BelowCull();

  cullUnits: { obj: Object3D; box: Box3 }[] = [];

  belowBoxes = new WeakMap<Object3D, { at: Vector3; box: Box3 }>();

  /** (tests: nothing left out — the same picture, the long way) */
  noCull = false;

  looseFrustum = new Frustum();

  viewHid: Object3D[] = []; // (parked cars out of the current render's view)
  /** (plan 164 phase 10) what's on for the current render alone — a far form drawn in its pieces' place: off again
   *  after it (view.ts' scene.onAfterRender) */
  viewShown: Object3D[] = [];
  /** How far my view draws what's built (the view distance's: lib/graphics.ts VIEW — the town, the kart park, the
   *  districts, the parked cars no further, whatever's made; the far land past it); Infinity for any other camera. */
  drawR = Number.POSITIVE_INFINITY;
  /** All of `box` past the view distance (in plan, from the eye). */
  beyond(box: Box3): boolean {
    const e = this.eye;
    if (this.drawR === Number.POSITIVE_INFINITY) return false;
    return (
      Math.hypot(Math.max(box.min.x - e.x, 0, e.x - box.max.x), Math.max(box.min.z - e.z, 0, e.z - box.max.z)) >
      this.drawR
    );
  }
  /** Some of `box` past it, some not: its pieces worth looking at one by one. */
  across(box: Box3): boolean {
    if (this.drawR === Number.POSITIVE_INFINITY) return false;
    const e = this.eye;
    const far = Math.hypot(Math.max(e.x - box.min.x, box.max.x - e.x), Math.max(e.z - box.min.z, box.max.z - e.z));
    return far > this.drawR;
  }
  /** the eye my view's render aimed the window portal from (below-cull.ts aim); `nowhere`: no aim */
  readonly eye = new Vector3();
  readonly nowhere = new Vector3(Number.NaN, Number.NaN, Number.NaN);

  looseM = new Matrix4();

  /** (tests: every floor drawn the old way, piece by piece — the same picture: World3) */
  setUnmerged(on: boolean) {
    this.viewCull = !on;
    for (const b of this.c.floors.values()) b.world.setUnmerged(on);
    this.c.games3?.setUnmerged(on);
  }

  viewCull = true;

  // ── what's built outside, out of a camera's sight (docs/plan/89-the-weight.md phase 4) ──
  /** (tests: e2e/weight.mts' A/B — off, nothing outside left out: the same picture, the long way) */
  outCull = true;

  // ── what the town's buildings hide (plan 165: horizon.ts) ─────────────────────
  /** The masses of the buildings drawn, round my view's eye — laid by `layHorizon` for each of its renders. */
  readonly horizon = new Horizon();
  /** Whether it's laid for the render being made (my own view's, with a building to hide behind). */
  occluding = false;
  /** (the census: what it hid in the last render of my view) */
  occluded = 0;
  private parts: Grounds3[] = [];
  /** My view's render is about to be made (`mine`), or another camera's: the horizon laid from the eye — each kit
   *  building that's drawn (in the scene and shown: not one cut away while I build in it, not one past the view
   *  distance, not one whose model hasn't arrived), with the storeys of it seen through now (their stand-in rooms
   *  off: the real inside's drawn). Any other camera: nothing hides. */
  layHorizon(mine: boolean) {
    this.occluding = false;
    this.occluded = 0;
    const g = this.c.around.grounds;
    if (!mine || !OCCLUDE || this.occlOff || !g) return;
    const e = this.eye;
    const h = this.horizon;
    const f = this.looseFrustum;
    const box = this.landBox;
    const t = this.c.target;
    h.begin(e.x, e.y, e.z);
    this.occlNow = performance.now();
    const far2 = this.drawR === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : (this.drawR - 2) ** 2;
    for (const p of g.shownParts(this.parts)) {
      // (where the part stands in the world: slid, never turned)
      const m = p.root.matrixWorld.elements;
      if (m[0] !== 1 || m[5] !== 1 || m[10] !== 1) continue;
      for (const oc of p.occluders.values()) {
        if (!oc.drawn.visible || oc.drawn.parent !== p.root) continue;
        // (one past the view distance isn't drawn: it hides nothing)
        const dx = Math.max(oc.x0 + m[12] - e.x, 0, e.x - oc.x1 - m[12]);
        const dz = Math.max(oc.z0 + m[14] - e.z, 0, e.z - oc.z1 - m[14]);
        if (dx * dx + dz * dz > far2) continue;
        // (nor the one I'm in, or at the wall of: the camera out in the street looks in at me through it — what's
        // cut of it for that, and its glass at arm's length, aren't a mass's to say)
        if (t.x > oc.x0 + m[12] - 1 && t.x < oc.x1 + m[12] + 1 && t.z > oc.z0 + m[14] - 1 && t.z < oc.z1 + m[14] + 1)
          continue;
        // (nor one wholly out of the view: what it'd hide is out of it too — and nothing's asked of those)
        box.min.set(oc.x0 + m[12], -1e4, oc.z0 + m[14]);
        box.max.set(oc.x1 + m[12], 1e4, oc.z1 + m[14]);
        if (!f.intersectsBox(box)) continue;
        let open = oc.always;
        if (oc.rooms) for (const [st, r] of oc.rooms) if (!r.visible) open |= 1 << st;
        h.add(oc.o, m[12], m[13] + oc.y0, m[14], open);
      }
    }
    this.occluding = h.laid > 0;
  }
  /** Is all of this box behind the buildings, for the render being made? (`o`: whose, for the checks' list) */
  hidden(b: Box3, o?: Object3D): boolean {
    if (!this.occluding || !this.horizon.hides(b)) return false;
    this.occluded++;
    if (o) this.occlLog?.push(o);
    return true;
  }
  /** A still piece (its box `b` from `stillBox`) behind the buildings? A piece's box is kept from when it was first
   *  looked at; one filled in after — a model arriving in it, a thing growing in place — has outgrown it. Left out
   *  at the screen's edge that's a sliver for a frame; behind a building it's the whole of it for as long as it
   *  stands there. So a piece is hidden only by a box made within the last half second (each at its own moment:
   *  not all of a street's in one frame). */
  hiddenPiece(o: Object3D, b: Box3): boolean {
    if (!this.occluding || !this.horizon.hides(b)) return false;
    const e = this.stillBoxes.get(o);
    if (e) {
      if (e.at === undefined || this.occlNow - e.at > 500) {
        e.v = -1;
        const nb = this.stillBox(o);
        const ne = this.stillBoxes.get(o);
        if (ne) ne.at = this.occlNow - Math.random() * 250;
        if (!nb || !this.horizon.hides(nb)) return false;
      }
    }
    this.occluded++;
    this.occlLog?.push(o);
    return true;
  }
  private occlNow = 0;
  /** (the checks: nothing hidden by the buildings while set — the same eye, the long way; and what they hid, listed) */
  occlOff = false;
  occlLog: Object3D[] | null = null;
  private landBox = new Box3();
  /** The streamed land's own pieces behind the buildings — its blocks, its road pieces (their geometry's box), a
   *  cell's trees (their pool's box: grounds-stream.ts `bound`) — off for this render. Three leaves out each one
   *  outside the view itself; nothing left out one behind a street of shops. */
  private occludeLand(root: Object3D, f: Frustum) {
    const box = this.landBox;
    for (const c of root.children) {
      const m = c as Mesh & { isInstancedMesh?: boolean; boundingBox?: Box3 | null };
      if (!m.isMesh || !m.visible || !m.frustumCulled) continue;
      const b = m.isInstancedMesh ? m.boundingBox : m.geometry.boundingBox;
      if (!b || b.isEmpty()) continue;
      // (where it stands: slid, never turned — its box slid with it)
      const e = m.matrixWorld.elements;
      if (e[0] !== 1 || e[5] !== 1 || e[10] !== 1 || e[1] !== 0 || e[2] !== 0 || e[4] !== 0) continue;
      box.min.set(b.min.x + e[12], b.min.y + e[13], b.min.z + e[14]);
      box.max.set(b.max.x + e[12], b.max.y + e[13], b.max.z + e[14]);
      // (out of the view: three leaves it out itself)
      if (f.intersectsBox(box) && this.hidden(box, m)) {
        m.visible = false;
        this.viewHid.push(m);
      }
    }
  }
  /** Where a thing that moves is drawn, for this frame — a person, an animal: a ball round it (`r` 0: it's not to
   *  be left out — me, one thrown). Behind the buildings it isn't drawn for my view (F3 a: posed all the same, its
   *  shadow cast): `occludeLoose`. */
  ball(o: Object3D, x: number, y: number, z: number, r: number) {
    let b = o.userData.ball as Float64Array | undefined;
    if (!b) {
      b = new Float64Array(4);
      o.userData.ball = b;
    }
    b[0] = x;
    b[1] = y;
    b[2] = z;
    b[3] = r;
  }
  /** The scene's own things behind the buildings, off for this render of my view: the people and the animals (the
   *  ball each gave this frame), and the pieces of a root that says its children stand still (`occlKids`: the
   *  depots' — each child marked `occl`, its box as the parked cars'). */
  occludeLoose(scene: Object3D, f: Frustum) {
    if (!this.occluding) return;
    const h = this.horizon;
    for (const top of scene.children) {
      if (!top.visible) continue;
      const u = top.userData;
      const b = u.ball as Float64Array | undefined;
      if (b) {
        const r = b[3];
        if (r > 0 && h.hidesAt(b[0] - r, b[1] - r, b[2] - r, b[0] + r, b[1] + r, b[2] + r)) {
          this.occluded++;
          this.occlLog?.push(top);
          top.visible = false;
          this.viewHid.push(top);
        }
      } else if (u.occlKids)
        for (const o of top.children) {
          if (!o.visible || !o.userData.occl) continue;
          const sb = this.stillBox(o);
          if (sb && f.intersectsBox(sb) && this.hiddenPiece(o, sb)) {
            o.visible = false;
            this.viewHid.push(o);
          }
        }
    }
  }

  /** The Grounds' still pieces — the statics, the kart park, the districts — off for one render when wholly
   *  outside its camera (view.ts' scene.onBeforeRender; the shadow pass has them on again, as the parked cars).
   *  Three tests each mesh against the view as it walks them; a piece left out isn't walked at all — the kart
   *  park's 2,000 meshes, out of sight from almost everywhere. A piece is what three's own culling would trust
   *  (stillBox: no particles, sprites, instances, skinned or unculled meshes — its box made again when it moves);
   *  one that isn't is looked into, a level at a time. What's wholly outside the camera draws nothing: the same
   *  picture. */
  cullOutdoors(f: Frustum) {
    if (!this.outCull) return;
    // (the eye aimed by view.ts' onBeforeRender: my own view's; any other camera's, nothing past the walls)
    const g = this.c.around.grounds;
    if (!g) return;
    // (plan 165: the kart park wholly behind the town — from Main Street it is —: none of it looked at)
    const k = g.kartPark;
    // (its box made every 5 s: only one that came out the same twice running — the park still being made, its
    // models still arriving, isn't hidden by a box it has outgrown)
    const ks = this.occluding && k?.root.visible && k.root.parent ? this.kartOf(k) : null;
    if (k && ks?.settled && this.hidden(ks.box, k.root)) {
      k.root.visible = false;
      this.viewHid.push(k.root);
    }
    for (const r of g.stillRoots()) if (r.visible && r.parent) this.cullIn(r, f, 3);
    this.kartFar(k);
    if (this.occluding) this.occludeLand(g.root, f);
  }

  /** (plan 163 phase 2, F5 a) The kart park's small pieces — its cones, barriers, lamps, gantries, crowd, a circuit's
   *  bits — off for my view past KART_NEAR m of it: seen from town (~500 m) they were ~330 draws of a few pixels each.
   *  What stays is what's big (the track, the stands, the paddock merged). Its list made again as the park's made. */
  private kartSmall: {
    root: Object3D;
    left: number;
    at: number;
    list: Object3D[];
    box: Box3;
    settled: boolean;
  } | null = null;
  private kartFar(
    k: { root: Object3D; left: number; kartWhole?: { cells: Object3D[]; whole: Object3D[] } | null } | null | undefined,
  ) {
    if (!k || !k.root.visible || !k.root.parent || !KART_FAR_CULL) return;
    const s = this.kartOf(k);
    const e = this.eye;
    const b = s.box;
    const d = Math.hypot(Math.max(b.min.x - e.x, 0, e.x - b.max.x), Math.max(b.min.z - e.z, 0, e.z - b.max.z));
    if (!(d > KART_NEAR)) return;
    for (const o of s.list)
      if (o.visible) {
        o.visible = false;
        this.viewHid.push(o);
      }
    // (plan 164 phase 10: and its merged cells, a material's in one draw — the same points: from out here every
    // cell of it is in view or none is, so a draw a cell bought nothing)
    const w = k.kartWhole;
    if (!w) return;
    for (const o of w.cells)
      if (o.visible) {
        o.visible = false;
        this.viewHid.push(o);
      }
    for (const o of w.whole)
      if (!o.visible) {
        o.visible = true;
        this.viewShown.push(o);
      }
  }
  /** The kart park's small pieces and its box (made again as the park's made, and every 5 s). */
  private kartOf(k: { root: Object3D; left: number }) {
    const now = performance.now();
    let s = this.kartSmall;
    if (!s || s.root !== k.root || s.left !== k.left || now - s.at > 5000) {
      const list: Object3D[] = [];
      k.root.updateMatrixWorld();
      const sp = new Vector3();
      const sc = new Vector3();
      k.root.traverse((o) => {
        const m = o as Mesh & { isInstancedMesh?: boolean };
        if (!m.isMesh && !(o as { isLine?: boolean }).isLine && !(o as { isPoints?: boolean }).isPoints) return;
        if (o.name.startsWith("kart-crowd") || m.isInstancedMesh) {
          list.push(o);
          return;
        }
        const g = m.geometry;
        if (!g) return;
        g.boundingSphere ?? g.computeBoundingSphere();
        const r = g.boundingSphere?.radius ?? 0;
        o.matrixWorld.decompose(sp, new Quaternion(), sc);
        if (r * Math.max(sc.x, sc.y, sc.z) < KART_SMALL) list.push(o);
      });
      const box = new Box3().setFromObject(k.root);
      const settled = !!s && s.root === k.root && s.left === k.left && s.box.equals(box);
      s = this.kartSmall = { root: k.root, left: k.left, at: now, list, box, settled };
    }
    return s;
  }

  /** (plan 161 phase 7) The sun's shadow pass: what's built (the Grounds' still roots, a level or two in) and the
   *  parked cars wholly outside its box — the same still boxes as the view's — off for it, into `out` (shown again
   *  after it). Three tests each caster against the same box: the same map. */
  cullForShadow(f: Frustum, out: Object3D[]) {
    const g = this.c.around.grounds;
    if (g) for (const r of g.stillRoots()) if (r.visible && r.parent) this.sunIn(r, f, 2, out);
    for (const top of this.c.scene.children)
      if (top.userData.cullKids && top.visible)
        for (const o of top.children) {
          if (!o.userData.still || !o.visible) continue;
          const b = this.stillBox(o);
          if (b && !f.intersectsBox(b)) {
            o.visible = false;
            out.push(o);
          }
        }
  }

  private sunIn(o: Object3D, f: Frustum, depth: number, out: Object3D[]) {
    for (const c of o.children) {
      if (!c.visible) continue;
      const b = this.stillBox(c);
      if (b) {
        if (!f.intersectsBox(b)) {
          c.visible = false;
          out.push(c);
        } else if (depth > 0 && c.children.length > 1) this.sunIn(c, f, depth - 1, out);
      } else if (depth > 0 && c.children.length) this.sunIn(c, f, depth - 1, out);
    }
  }

  private cullIn(o: Object3D, f: Frustum, depth: number) {
    for (const c of o.children) {
      if (!c.visible) continue;
      const b = this.stillBox(c);
      if (b) {
        if (!f.intersectsBox(b) || this.beyond(b) || this.below3.hidesFar(b) || this.hiddenPiece(c, b)) {
          c.visible = false;
          this.viewHid.push(c);
        } else if ((this.below3.aimedNow || this.across(b)) && depth > 0 && c.children.length > 1)
          this.cullIn(c, f, depth - 1);
        // (seen as a whole from in my floor: its pieces looked at one by one — a district's half behind the walls)
      } else if (depth > 0 && c.children.length) this.cullIn(c, f, depth - 1);
    }
  }

  /** Glass and ink merged too (World3.setMergeClear: a few overlapping see-through pixels
   *  blend in another order). */
  setMergeClear(on: boolean) {
    for (const b of this.c.floors.values()) b.world.setMergeClear(on);
  }

  // (made at its first use: the view makes its parts before its scene — plan 72 phase 4)
  private gatherMade: Gather | null = null;
  get gather(): Gather {
    this.gatherMade ??= { root: this.c.scene, below: 0, out: [] };
    return this.gatherMade;
  }

  gathered: Gather["out"] | null = null;

  cullBelow(slab: ReturnType<World3["slab"]>) {
    this.below3.setSlab(slab?.slab ?? null, slab?.key ?? null);
    if (!slab) return;
    // (and its walls: solid ones hide what's outside below their top — not while faded)
    const shell = this.c.world.shell();
    const map = this.c.world.map;
    this.below3.setShell(shell, shell.key, (x, y) => !isFloor(cellOf(map, x, y)));
    this.below3.faded = this.c.world.fades.filter((f) => f.alpha < 0.999 && (!f.item || f.wall));
    const units = this.cullUnits;
    let n = 0;
    const unit = () => {
      units[n] ??= { obj: this.c.scene, box: new Box3() };
      return units[n];
    };
    // the floors below mine: each thing built on them (a still mesh, an area, a card…)
    for (const [f, b] of this.c.floors) {
      if (f >= this.c.level || !b.world.root.visible || !b.world.root.parent) continue;
      const at = b.world.root.position;
      for (const c of b.world.root.children) {
        const u = unit();
        // (a still piece's box kept while its floor stays where it is; cards turn: every frame)
        const had = this.belowBoxes.get(c);
        if (had && !c.matrixAutoUpdate && had.at.equals(at)) u.box.copy(had.box);
        else if (c.userData.loose) {
          // (an area's loose pieces: their bounds, kept by the floor while they don't change)
          const lb = b.world.looseBox(c);
          if (!lb) continue;
          u.box.copy(lb).translate(at);
        } else {
          if (!boxInParent(c as Mesh, u.box)) continue;
          u.box.translate(at);
          if (!c.matrixAutoUpdate) this.belowBoxes.set(c, { at: at.clone(), box: u.box.clone() });
        }
        u.obj = c;
        n++;
      }
    }
    // the stairwells and lift stops below: round their footprint, a storey (and a bit) high
    const around = (o: Object3D, r: number, top: number) => {
      if (!o.visible || o.position.y > -0.01) return;
      const u = unit();
      const p = o.position;
      u.box.min.set(p.x - r, p.y - 0.5, p.z - r);
      u.box.max.set(p.x + r, p.y + top, p.z + r);
      u.obj = o;
      n++;
    };
    // things that stand still outside: the parked cars, the campus (boxes made when they move)
    const still = (o: Object3D) => {
      const b = this.stillBox(o);
      if (!b) return;
      const u = unit();
      u.box.copy(b);
      u.obj = o;
      n++;
    };
    for (const top of this.c.scene.children)
      if (top.userData.cullKids) for (const o of top.children) if (o.userData.still && o.visible) still(o);
    // (the campus mesh by mesh: its groups move inside it — with my floor — so a group's box
    // can't be kept by its own place; each mesh's can, by its own world matrix)
    const got = this.gathered;
    if (got)
      // (gathered by the matrices' pass: those low enough to be under my floor)
      for (let i = 0; i < got.length; i += 2) {
        const u = unit();
        u.box.copy(got[i + 1] as Box3);
        u.obj = got[i] as Object3D;
        n++;
      }
    else
      this.c.around.root.traverseVisible((o) => {
        const d = o as Mesh & { isLine?: boolean };
        if (d.isMesh || d.isLine) still(o);
      });
    for (const o of this.c.stairs3.root.children) around(o, STAIRS_D / 2 + 1, STOREY + 1.5);
    for (const o of this.c.lifts3?.root.children ?? []) around(o, 2, STOREY + 0.5);
    units.length = n;
    this.below3.begin(this.c.camera, units);
  }

  /** A model that stands still from now on (a parked car: nothing on it moves): the pieces at
   *  its origin drawn merged, a material each, its shadow in a draw or two (merge-static.ts),
   *  its parts' own matrices made once (the model itself may still be slid by a knock). */
  stillModel(root: Object3D) {
    mergeStill(root);
    shadowProxy(root, HIDDEN_LAYER);
    // (its glass's two passes as two meshes: no shader worked out again every draw — two-pass.ts)
    splitTwoPass(root);
    root.traverse((o) => {
      if (o === root) return;
      o.updateMatrix();
      o.matrixAutoUpdate = false;
    });
    seal(root);
  }

  /** `root`'s world matrices made now (Low and Lowest: only where something moved). */
  matrices(root: Object3D) {
    if (this.c.quality === "low" || this.c.quality === "lowest") lazyMatrices(root);
    else root.updateMatrixWorld();
  }

  // A still thing's world box, made again only when it moves; null if its bounds can't be
  // trusted (anything three itself doesn't cull by its box: particles, sprites, instances,
  // skinned or unculled meshes — their points move without the box knowing).
  // (kept by its world matrix and its `userData.cullV`: what's made again in place — plan 110's kit cells, a building
  // joining one — bumps it, its box made again: plan 111)
  stillBoxes = new WeakMap<Object3D, { m: Matrix4; v: number; box: Box3 | null; at?: number }>();

  matricesMade = false; // (this frame's, all of them: frame())

  stillBox(o: Object3D): Box3 | null {
    if (!this.matricesMade) o.updateWorldMatrix(true, false);
    const had = this.stillBoxes.get(o);
    const v = (o.userData.cullV as number | undefined) ?? 0;
    if (had && had.v === v && had.m.equals(o.matrixWorld)) return had.box;
    // (one that says how far its shader moves its points from where they are — a crowd's people — boxed with
    // that: its instances' own boxes, `cullPad` round them)
    const pad = o.userData.cullPad as number | undefined;
    if (typeof pad === "number") {
      const box = new Box3().setFromObject(o);
      const out = box.isEmpty() ? null : box.expandByScalar(pad);
      this.stillBoxes.set(o, { m: o.matrixWorld.clone(), v, box: out });
      return out;
    }
    let ok = true;
    o.traverse((x) => {
      const d = x as Mesh & {
        isPoints?: boolean;
        isSprite?: boolean;
        isInstancedMesh?: boolean;
        isSkinnedMesh?: boolean;
        isLine?: boolean;
      };
      if (d.isPoints || d.isSprite || d.isInstancedMesh || d.isSkinnedMesh) ok = false;
      else if ((d.isMesh || d.isLine) && !d.frustumCulled) ok = false;
    });
    const box = ok ? new Box3().setFromObject(o) : null;
    if (box?.isEmpty()) {
      this.stillBoxes.set(o, { m: o.matrixWorld.clone(), v, box: null });
      return null;
    }
    this.stillBoxes.set(o, { m: o.matrixWorld.clone(), v, box });
    return box;
  }
}
