// Plan 166 — asked of the picture: what the frame's own depth hides isn't drawn.
//
// At my view's first see-through draw — its opaque things all down — the box of each opaque thing drawn is drawn
// again with a program of our own: depth tested, nothing written, the GPU counting whether any of it passed (an
// occlusion query). The answers are read at the next frame's start, and what passed nothing is left out of it (off
// for my view's render alone, through `Culling.viewHid`: its shadow is still cast). Only an answer hides: a thing
// with none — new in the view, new-made, every thing after a camera cut — is drawn.
//
// The asking is what it costs, so it's kept small: a thing seen is asked again every eighth frame (each at its own),
// a thing hidden every frame, eight to a query (one that passes: its eight drawn, and asked one by one); the queries
// kept and used again. Plan 165's horizon stays under it: what that hides is never drawn, so never asked.
import type { BufferGeometry, Camera, Frustum, InstancedMesh, Material, Mesh, Object3D, WebGLRenderer } from "three";

const ON = typeof location === "undefined" || new URLSearchParams(location.search).get("occq") !== "off";
/** a seen thing's turn comes every eighth frame */
const TURN = 7;
/** hidden things to a query */
const GROUP = 8;
/** things new in the view asked at once, a frame (the rest the frame after: a cut asks everything) */
const NEW_CAP = 96;
/** frames an answer holds: asked at N, it hides at N+1 — and at N+2 when the next one isn't in yet */
const KEEP = 2;
/** an eye that's moved further than this in a frame (and faster than anything drives) has cut: every answer dropped */
const CUT = 2.5;
const CUT_SPEED = 70;
/** a box is grown by this and a hundredth of its size (a flat thing's box is its own face) … */
const PAD = 0.05;
/** … an instanced one's by this (the wind sways the crowns) */
const PAD_MANY = 1;
/** a box the eye's in, or this near, isn't asked: it's seen */
const NEAR = 1;
/** a thing shown again that was shown again not long before is left drawn this many frames, twice as long each
 *  time (something that moves — a crown in the wind — covers and uncovers it: it would blink) */
const HOLD = 16;
const HOLD_MAX = 256;
const BOUNCE = 30;
/** the camera's turned: any of its axes, or its lens, changed by more than this since the frame before (a
 *  thirtieth of a degree — under a pixel) */
const TURNED = 5e-4;
/** a thing asked with part of it off the picture's edge is drawn once the eye's moved more than this for each
 *  metre it's away (a quarter of a degree of it come in: a strip some four pixels wide) */
const EDGE_SLIP = 4e-3;

type Unit = {
  /** what's left out: the mesh — or a person's, an animal's root (asked by the ball plan 165 gives it) */
  o: Object3D;
  ball: boolean;
  due: number;
  /** left out since the answer asked at frame `hidAt` */
  hid: boolean;
  hidAt: number;
  /** asked at the next chance, not at its turn */
  now: boolean;
  /** the frame it was last drawn in */
  f: number;
  /** the frame it was last left out of */
  k: number;
  /** left drawn, unasked, till this frame — `hold` frames from `back`, when its eight were last shown again */
  wait: number;
  hold: number;
  back: number;
  /** the last frame it was asked with part of its box off the picture's edge */
  edgeAt: number;
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
};
type Batch = { q: WebGLQuery[]; who: (Unit | Unit[])[]; frame: number; cut: number };
type GL = WebGL2RenderingContext;
type Rbd = (cam: Camera, scene: unknown, geo: unknown, mat: Material, ob: Object3D, group: unknown) => void;

export class OccQuery {
  /** (the proof's switch, and God mode's) */
  off = false;
  /** what a frame came to (the bench reads these): things left out, queries asked, the answers that came late */
  stats = { frames: 0, hid: 0, queries: 0, late: 0, shown: 0 };
  private gl: GL | null = null;
  private prog: WebGLProgram | null = null;
  private um: WebGLUniformLocation | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buf: WebGLBuffer | null = null;
  private pool: WebGLQuery[] = [];
  private units = new WeakMap<Object3D, Unit | null>();
  private drawn: Unit[] = [];
  private hidden: Unit[] = [];
  private waiting: Batch[] = [];
  private frame = 0;
  private cuts = 0;
  private cam: Camera | null = null;
  private asked = false;
  private ex = Number.NaN;
  private ey = 0;
  private ez = 0;
  private at = 0;
  private VP = new Float64Array(16);
  private M = new Float32Array(16);
  private orig: Rbd | null = null;
  private view: Frustum | null = null;
  /** the last frame the camera turned in; how it stood the frame before; how far the eye moved in the last two */
  private turned = 0;
  private stood = new Float64Array(11);
  private mv1 = 0;
  private mv2 = 0;

  constructor(private renderer: WebGLRenderer) {
    if (!ON) return;
    const R = renderer as unknown as { renderBufferDirect: Rbd };
    const orig = R.renderBufferDirect;
    this.orig = orig;
    // (the context taken away: its queries, program and cube with it)
    renderer.domElement?.addEventListener?.("webglcontextlost", this.lost);
    // every draw of my view's main render: an opaque one marks its thing drawn; the first see-through one asks
    const self = this;
    R.renderBufferDirect = function (this: unknown, cam, scene, geo, mat, ob, group) {
      if (cam === self.cam) {
        if (!mat.transparent) self.mark(ob, mat);
        else if (!self.asked) self.ask();
      }
      return orig.call(this, cam, scene, geo, mat, ob, group);
    };
  }

  /** My view's main render begins (after everything else that hides has hidden): the answers in are read, and what
   *  they hide is left out of it — pushed to `hid`, to be shown again after (and for the shadow pass). `f` is the
   *  view's frustum. Not called for a render that's another camera's, a second one of the frame, or in God mode. */
  begin(cam: Camera, f: Frustum, hid: Object3D[], scene: Object3D) {
    if (!this.orig || this.off) {
      this.idle();
      return;
    }
    this.frame++;
    this.cam = cam;
    this.view = f;
    this.asked = false;
    this.drawn.length = 0;
    // a cut — the eye somewhere else all at once: nothing asked from where it was holds
    const E = cam.matrixWorld.elements;
    const t = performance.now();
    const d = Math.hypot(E[12] - this.ex, E[13] - this.ey, E[14] - this.ez);
    if (!(d <= Math.max(CUT, (CUT_SPEED * (t - this.at)) / 1000))) this.forget();
    this.mv2 = this.mv1;
    this.mv1 = d > 0 ? d : 0;
    // (and turned, or its lens changed: what was off the picture's edge may be in it now)
    const P = cam.projectionMatrix.elements;
    const S = this.stood;
    let turn = Math.max(Math.abs(P[0] - S[9]), Math.abs(P[5] - S[10]));
    S[9] = P[0];
    S[10] = P[5];
    for (let i = 0, k = 0; i < 11; i++) {
      if ((i & 3) === 3) continue;
      turn = Math.max(turn, Math.abs(E[i] - S[k]));
      S[k++] = E[i];
    }
    if (turn > TURNED) this.turned = this.frame;
    const slip = this.mv1 + this.mv2;
    this.ex = E[12];
    this.ey = E[13];
    this.ez = E[14];
    this.at = t;
    this.read();
    // who's left out of this render: one still under an answer no older than KEEP frames, still there to be
    // drawn (in the scene, nothing over it off), still drawn through the depth, and in the view
    const keep: Unit[] = [];
    for (const u of this.hidden) {
      if (!u.hid || u.k === this.frame) continue;
      // (the eye come to it — in its box, or a metre off —: seen)
      if (this.frame - u.hidAt > KEEP || !this.there(u, scene) || !this.box(u) || !this.inView(u, f) || this.near(u)) {
        u.hid = false;
        continue;
      }
      // (asked with part of it off the picture's edge — the depth said nothing of that part —: its answer holds
      // while the camera hasn't turned since, nor the eye moved enough to bring a strip of it in. Else it's drawn,
      // this very frame: the turn's known before the frame's drawn)
      if (u.edgeAt >= u.hidAt && (u.hidAt < this.turned || slip > EDGE_SLIP * this.away(u))) {
        u.hid = false;
        continue;
      }
      if (!this.wholly(u, f)) u.edgeAt = this.frame;
      u.k = this.frame;
      u.o.visible = false;
      hid.push(u.o);
      keep.push(u);
    }
    this.hidden = keep;
    this.stats.frames++;
    this.stats.hid += keep.length;
  }

  /** My view's main render is over: a frame with nothing see-through in it asks now (straight to the screen only —
   *  a target's depth may be gone by here). */
  end(cam: Camera) {
    if (cam !== this.cam) return;
    if (!this.asked && this.renderer.getRenderTarget() === null) this.ask();
    this.cam = null;
  }

  /** My view's render with nothing asked of it (God mode; switched off): everything shown. */
  idle() {
    if (this.hidden.length) this.forget();
    this.drawn.length = 0;
    this.cam = null;
  }

  /** Everything shown, nothing waited for (a cut; switched off). */
  forget() {
    for (const u of this.hidden) u.hid = false;
    this.hidden.length = 0;
    this.cuts++;
  }

  dispose() {
    if (this.orig) (this.renderer as unknown as { renderBufferDirect: Rbd }).renderBufferDirect = this.orig;
    this.orig = null;
    this.renderer.domElement?.removeEventListener?.("webglcontextlost", this.lost);
    this.idle();
    const gl = this.gl;
    if (!gl) return;
    for (const b of this.waiting) for (const q of b.q) gl.deleteQuery(q);
    for (const q of this.pool) gl.deleteQuery(q);
    this.waiting.length = this.pool.length = 0;
    gl.deleteProgram(this.prog);
    gl.deleteVertexArray(this.vao);
    gl.deleteBuffer(this.buf);
    this.gl = null;
  }

  private mark(ob: Object3D, mat: Material) {
    let u = this.units.get(ob);
    if (u === undefined) {
      u = this.make(ob);
      this.units.set(ob, u);
    }
    if (!u) return;
    // (drawn over everything — no depth test —: seen whatever the depth says)
    if (!mat.depthTest) {
      u.f = -this.frame;
      return;
    }
    if (u.f === this.frame || u.f === -this.frame) return;
    if (u.f !== this.frame - 1) u.now = true; // (new in the view: asked at once)
    u.f = this.frame;
    this.drawn.push(u);
  }

  /** A thing's unit: none for what a box can't speak for (not a mesh; one whose own bounds aren't trusted —
   *  `frustumCulled` off —, morphed, or skinned outside a person's or an animal's root; `userData.occq === false` on it or its material). */
  private make(ob: Object3D): Unit | null {
    const m = ob as Mesh;
    if (!m.isMesh) return null;
    // (a person's, an animal's every piece: the one unit of its root, by the ball plan 165 gives it each frame)
    for (let r: Object3D | null = ob; r; r = r.parent)
      if (r.userData.ball) {
        let u = this.units.get(r);
        if (!u) {
          u = this.unit(r, true);
          this.units.set(r, u);
        }
        return u;
      }
    if ((m as { isSkinnedMesh?: boolean }).isSkinnedMesh || !m.frustumCulled || m.userData.occq === false) return null;
    if (m.morphTargetInfluences?.length || (m as { isBatchedMesh?: boolean }).isBatchedMesh) return null;
    // (and one whose material says so: a shader that moves its points out of its box)
    const mat = m.material as Material | Material[] | undefined;
    for (const x of Array.isArray(mat) ? mat : [mat]) if (x?.userData.occq === false) return null;
    return this.unit(ob, false);
  }
  private unit(o: Object3D, ball: boolean): Unit {
    const due = (Math.random() * (TURN + 1)) | 0;
    return {
      o,
      ball,
      due,
      hid: false,
      hidAt: 0,
      now: true,
      f: 0,
      k: 0,
      wait: 0,
      hold: 0,
      back: -1e9,
      edgeAt: -1,
      x0: 0,
      y0: 0,
      z0: 0,
      x1: 0,
      y1: 0,
      z1: 0,
    };
  }

  /** Its box in the world, as it stands now (worked out each time it's asked: a thing moves, turns, is made again
   *  in place). False: none to ask by. */
  private box(u: Unit): boolean {
    if (u.ball) {
      const b = u.o.userData.ball as Float64Array | undefined;
      const r = b ? b[3] : 0;
      if (!b || !(r > 0)) return false; // (me; one who's fallen: never left out)
      u.x0 = b[0] - r;
      u.y0 = b[1] - r;
      u.z0 = b[2] - r;
      u.x1 = b[0] + r;
      u.y1 = b[1] + r;
      u.z1 = b[2] + r;
      return true;
    }
    const ob = u.o as Mesh;
    const many = (ob as unknown as InstancedMesh).isInstancedMesh === true;
    const g = ob.geometry as BufferGeometry;
    // its own bounds: a box where it has one — the geometry's, worked out if it never was; an instanced mesh's only
    // if its maker keeps one — and the sphere three itself leaves it out of the view by. A box the sphere doesn't
    // fit in is an old one, or the sphere was set by hand round what a shader moves: then both hold it.
    const bs = many ? (ob as unknown as InstancedMesh).boundingSphere : g.boundingSphere;
    let bb = many ? (ob as unknown as InstancedMesh).boundingBox : g.boundingBox;
    if (!bb && !many) {
      g.computeBoundingBox();
      bb = g.boundingBox;
    }
    let ax = 0;
    let ay = 0;
    let az = 0;
    let bx = 0;
    let by = 0;
    let bz = 0;
    let have = false;
    if (bb && bb.min.x <= bb.max.x) {
      ax = bb.min.x;
      ay = bb.min.y;
      az = bb.min.z;
      bx = bb.max.x;
      by = bb.max.y;
      bz = bb.max.z;
      have = true;
    }
    if (bs) {
      const c = bs.center;
      const r = bs.radius;
      const fits =
        have &&
        Math.hypot(c.x - (ax + bx) / 2, c.y - (ay + by) / 2, c.z - (az + bz) / 2) + r <=
          (Math.hypot(bx - ax, by - ay, bz - az) / 2) * 1.01 + 1e-3;
      if (!fits) {
        if (!(r >= 0) || r === Number.POSITIVE_INFINITY) return false;
        if (!have) {
          ax = ay = az = Number.POSITIVE_INFINITY;
          bx = by = bz = Number.NEGATIVE_INFINITY;
        }
        ax = Math.min(ax, c.x - r);
        ay = Math.min(ay, c.y - r);
        az = Math.min(az, c.z - r);
        bx = Math.max(bx, c.x + r);
        by = Math.max(by, c.y + r);
        bz = Math.max(bz, c.z + r);
        have = true;
      }
    }
    if (!have) return false;
    const m = ob.matrixWorld.elements;
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = x0;
    let z0 = x0;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = x1;
    let z1 = x1;
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? bx : ax;
      const y = i & 2 ? by : ay;
      const z = i & 4 ? bz : az;
      const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
      const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
      const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (wx < x0) x0 = wx;
      if (wx > x1) x1 = wx;
      if (wy < y0) y0 = wy;
      if (wy > y1) y1 = wy;
      if (wz < z0) z0 = wz;
      if (wz > z1) z1 = wz;
    }
    if (!(x1 - x0 < 1e7 && y1 - y0 < 1e7 && z1 - z0 < 1e7)) return false; // (NaN, or no size to speak of)
    const p = ((ob.userData.occPad as number | undefined) ?? 0) + (many ? PAD_MANY : PAD);
    const px = p + (x1 - x0) * 0.01;
    const py = p + (y1 - y0) * 0.01;
    const pz = p + (z1 - z0) * 0.01;
    u.x0 = x0 - px;
    u.y0 = y0 - py;
    u.z0 = z0 - pz;
    u.x1 = x1 + px;
    u.y1 = y1 + py;
    u.z1 = z1 + pz;
    return true;
  }

  /** Still there to be drawn: in the scene, nothing over it switched off (what else hides has hidden by now —
   *  one it hides is its to hide), and drawn through the depth. */
  private there(u: Unit, scene: Object3D): boolean {
    let o: Object3D | null = u.o;
    for (; o && o !== scene; o = o.parent) if (!o.visible) return false;
    if (!o) return false;
    if (u.ball) return true;
    const mat = (u.o as Mesh).material as Material | Material[];
    if (Array.isArray(mat)) {
      for (const x of mat) if (x && !x.depthTest) return false;
      return true;
    }
    return !mat || mat.depthTest;
  }
  private inView(u: Unit, f: Frustum): boolean {
    for (const p of f.planes) {
      const n = p.normal;
      if (
        n.x * (n.x > 0 ? u.x1 : u.x0) + n.y * (n.y > 0 ? u.y1 : u.y0) + n.z * (n.z > 0 ? u.z1 : u.z0) + p.constant <
        0
      )
        return false;
    }
    return true;
  }
  /** how far the eye is from its box */
  private away(u: Unit): number {
    return Math.hypot(
      Math.max(u.x0 - this.ex, 0, this.ex - u.x1),
      Math.max(u.y0 - this.ey, 0, this.ey - u.y1),
      Math.max(u.z0 - this.ez, 0, this.ez - u.z1),
    );
  }
  /** All of its box inside the view's four sides. The depth says nothing of the part of a box that's off the
   *  picture's edge — and a turn brings that part in, a frame before any answer: an answer asked so holds only
   *  while the camera doesn't turn (`begin`). (All of it asked, the answer holds however the eye turns: what's seen
   *  from a point doesn't change with where it looks.) */
  private wholly(u: Unit, f: Frustum): boolean {
    const n4 = Math.min(4, f.planes.length);
    for (let i = 0; i < n4; i++) {
      const p = f.planes[i];
      const n = p.normal;
      if (
        n.x * (n.x > 0 ? u.x0 : u.x1) + n.y * (n.y > 0 ? u.y0 : u.y1) + n.z * (n.z > 0 ? u.z0 : u.z1) + p.constant <
        0
      )
        return false;
    }
    return true;
  }
  private near(u: Unit): boolean {
    return (
      this.ex > u.x0 - NEAR &&
      this.ex < u.x1 + NEAR &&
      this.ey > u.y0 - NEAR &&
      this.ey < u.y1 + NEAR &&
      this.ez > u.z0 - NEAR &&
      this.ez < u.z1 + NEAR
    );
  }

  /** The answers that are in, oldest first. One asked before a cut, or too long ago, hides nothing. */
  private read() {
    const gl = this.gl;
    if (!gl) return;
    let late = false;
    while (this.waiting.length) {
      const b = this.waiting[0];
      if (!gl.getQueryParameter(b.q[b.q.length - 1], gl.QUERY_RESULT_AVAILABLE)) {
        late = true;
        break;
      }
      this.waiting.shift();
      const holds = b.cut === this.cuts && this.frame - b.frame <= KEEP;
      for (let i = 0; i < b.q.length; i++) {
        const seen = !holds || gl.getQueryParameter(b.q[i], gl.QUERY_RESULT) !== 0;
        this.pool.push(b.q[i]);
        const who = b.who[i];
        if (Array.isArray(who)) {
          // (one of the eight is seen, or all: each asked by itself next — drawn meanwhile. One shown again so
          // not long after the last time is left drawn a while first, longer each time: no blinking)
          for (const u of who)
            if (seen) {
              if (u.hid) {
                this.stats.shown++;
                const quick = this.frame - u.back < u.hold + BOUNCE;
                u.hold = quick ? Math.min(HOLD_MAX, Math.max(HOLD, u.hold * 2)) : 0;
                u.back = this.frame;
                u.wait = this.frame + u.hold;
              }
              u.hid = false;
              u.now = true;
            } else if (u.hid) u.hidAt = b.frame;
        } else if (seen) who.hid = false;
        else if (b.cut === this.cuts) {
          if (!who.hid) this.hidden.push(who);
          who.hid = true;
          who.hidAt = b.frame;
        }
      }
    }
    if (late) this.stats.late++;
  }

  /** The boxes drawn against the depth as it stands — the seen whose turn it is one by one, the hidden eight to
   *  a query. Three's state told what's changed, and the vertex array and program put back as found. */
  private ask() {
    this.asked = true;
    const cam = this.cam;
    // (answers not coming: nothing more asked till they do)
    if (!cam || this.waiting.length >= 6) return;
    const f = this.view;
    const one: Unit[] = [];
    let fresh = 0;
    for (const u of this.drawn) {
      if (u.f !== this.frame || this.frame < u.wait) continue; // (drawn with no depth test too; left drawn a while)
      if (!u.now && ((this.frame + u.due) & TURN) !== 0) continue;
      if (!this.box(u) || this.near(u)) {
        u.now = false;
        continue;
      }
      if (f && !this.wholly(u, f)) u.edgeAt = this.frame;
      if (u.now) {
        if (fresh >= NEW_CAP) continue;
        fresh++;
      }
      u.now = false;
      one.push(u);
    }
    const groups: Unit[][] = [];
    let g: Unit[] | null = null;
    for (const u of this.hidden) {
      if (!g || g.length === GROUP) {
        g = [];
        groups.push(g);
      }
      g.push(u);
    }
    if (!one.length && !groups.length) return;
    const gl = this.ready();
    if (gl) this.issue(gl, cam, one, groups);
  }
  private issue(gl: GL, cam: Camera, one: Unit[], groups: Unit[][]) {
    const P = cam.projectionMatrix.elements;
    const V = cam.matrixWorldInverse.elements;
    const VP = this.VP;
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        VP[c * 4 + r] = P[r] * V[c * 4] + P[4 + r] * V[c * 4 + 1] + P[8 + r] * V[c * 4 + 2] + P[12 + r] * V[c * 4 + 3];
    const S = this.renderer.state;
    S.buffers.color.setMask(false);
    S.buffers.depth.setMask(false);
    S.buffers.depth.setTest(true);
    S.buffers.depth.setFunc(3); // (LessEqualDepth: three's own default, turned for a reversed depth by three)
    S.buffers.stencil.setTest(false);
    S.disable(gl.CULL_FACE);
    S.setPolygonOffset(false);
    const vao0 = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
    const prog0 = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    const MODE = gl.ANY_SAMPLES_PASSED_CONSERVATIVE;
    const batch: Batch = { q: [], who: [], frame: this.frame, cut: this.cuts };
    for (const u of one) {
      const q = this.pool.pop() ?? gl.createQuery();
      if (!q) break;
      gl.beginQuery(MODE, q);
      this.draw(gl, u);
      gl.endQuery(MODE);
      batch.q.push(q);
      batch.who.push(u);
    }
    for (const gr of groups) {
      const q = this.pool.pop() ?? gl.createQuery();
      if (!q) break;
      gl.beginQuery(MODE, q);
      for (const u of gr) this.draw(gl, u);
      gl.endQuery(MODE);
      batch.q.push(q);
      batch.who.push(gr);
    }
    gl.bindVertexArray(vao0);
    gl.useProgram(prog0);
    if (batch.q.length) this.waiting.push(batch);
    this.stats.queries += batch.q.length;
  }
  private draw(gl: GL, u: Unit) {
    const VP = this.VP;
    const M = this.M;
    const sx = u.x1 - u.x0;
    const sy = u.y1 - u.y0;
    const sz = u.z1 - u.z0;
    for (let r = 0; r < 4; r++) {
      M[r] = VP[r] * sx;
      M[4 + r] = VP[4 + r] * sy;
      M[8 + r] = VP[8 + r] * sz;
      M[12 + r] = VP[r] * u.x0 + VP[4 + r] * u.y0 + VP[8 + r] * u.z0 + VP[12 + r];
    }
    gl.uniformMatrix4fv(this.um, false, M);
    gl.drawArrays(gl.TRIANGLES, 0, 36);
  }

  /** The program and the cube, made the first time something's asked (and again after the context's lost). */
  private ready(): GL | null {
    if (this.gl) return this.gl;
    const gl = this.renderer.getContext() as GL;
    if (typeof gl.createQuery !== "function") return null;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type) as WebGLShader;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vs = sh(
      gl.VERTEX_SHADER,
      "#version 300 es\nin vec3 p; uniform mat4 m; void main() { gl_Position = m * vec4(p, 1.0); }",
    );
    const fs = sh(
      gl.FRAGMENT_SHADER,
      "#version 300 es\nprecision lowp float; out vec4 o; void main() { o = vec4(1.0); }",
    );
    const prog = gl.createProgram() as WebGLProgram;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.bindAttribLocation(prog, 0, "p");
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    // a unit cube, both sides drawn: a box the near plane cuts still has its far sides to pass
    const c = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1];
    const quads = [0, 1, 2, 3, 5, 4, 7, 6, 4, 0, 3, 7, 1, 5, 6, 2, 3, 2, 6, 7, 4, 5, 1, 0];
    const tri: number[] = [];
    for (let i = 0; i < 24; i += 4)
      for (const k of [0, 2, 1, 0, 3, 2])
        tri.push(c[quads[i + k] * 3], c[quads[i + k] * 3 + 1], c[quads[i + k] * 3 + 2]);
    const vao0 = gl.getParameter(gl.VERTEX_ARRAY_BINDING) as WebGLVertexArrayObject | null;
    const buf0 = gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer | null;
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(tri), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(vao0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf0);
    this.prog = prog;
    this.um = gl.getUniformLocation(prog, "m");
    this.vao = vao;
    this.buf = buf;
    this.gl = gl;
    return gl;
  }

  private lost = () => {
    this.gl = null;
    this.pool.length = 0;
    this.waiting.length = 0;
    this.forget();
  };
}
