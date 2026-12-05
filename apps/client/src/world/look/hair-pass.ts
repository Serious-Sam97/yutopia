// Plan 132 (F5b) — hair drawn multisampled, alone: the frame has no MSAA (the whole frame's cost 4.6 ms on High,
// plan 74), so a strand card is cut by its alpha at half with a blended fringe over it (life-people.ts
// softEdgeMesh) — soft, a curl's shape blurred. Near hair instead (heads within NEAR of the camera) leaves the frame's
// own pass and is drawn into a small multisampled target round those heads — its coverage from its alpha (alpha to
// coverage), its fragments tested against the frame's depth — then laid over the frame. Far hair keeps the soft edge.
//
// Hair on HAIR_LAYER is invisible to every camera that doesn't enable it (the frame's: its own pass skips it); the
// lights that light hair enable it too (`hairLit`), or the pass would draw it unlit — three tests layers on lights.
// It casts no shadow in the meantime (the shadow pass reads the view camera's layers): a small loss.
import {
  type Camera,
  Color,
  CustomBlending,
  HalfFloatType,
  type Material,
  type Mesh,
  type Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type PerspectiveCamera,
  type Scene,
  ShaderMaterial,
  Sphere,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

/** The layer near hair moves to while the pass draws it. */
export const HAIR_LAYER = 9;
/** How near a head's hair is drawn multisampled (m): talking distance, a close-up, first person. Farther, at the
 *  third person's ~4 m, the soft edge read smoother (and the hair keeps the frame's AO, which this pass misses). */
const NEAR = 2.5;
/** How much farther hair already near stays near (m). */
const NEAR_KEPT = 0.3;
/** The target's sides grown in steps of this (px): resized rarely. */
const STEP = 128;

/** What the hair's shader reads while the pass draws it (life-people.ts GROOM_PIECE): the frame's depth, its size,
 *  where the target sits in it, and whether to test against it at all. */
export const HAIR_UNIFORMS = {
  lifeHairDepth: { value: null as Texture | null },
  lifeHairFull: { value: new Vector2(1, 1) },
  lifeHairAt: { value: new Vector2(0, 0) },
  lifeHairOn: { value: 0 },
};

/** A light that lights hair: on the hair's layer too. */
export function hairLit<T extends Object3D>(l: T): T {
  l.layers.enable(HAIR_LAYER);
  return l;
}

interface Entry {
  mesh: Mesh;
  edge: Mesh | null;
  head: Object3D;
  near: boolean;
  /** how far below the head its hair hangs at rest (the mesh's own units) */
  below: number;
  /** never drawn here: always the frame's, with its soft edge */
  soft: boolean;
}
const entries = new Set<Entry>();

/** A person's groomed hair (its cards and their soft edge), by its head bone; `below`: how far under the head it
 *  hangs (its mesh's units). */
export function registerHair(mesh: Mesh, edge: Mesh | null, head: Object3D, below = 0, soft = false): () => void {
  const e: Entry = { mesh, edge, head, near: false, below, soft };
  entries.add(e);
  return () => {
    entries.delete(e);
    mesh.layers.set(0);
  };
}

const COMPOSITE = {
  uniforms: { tHair: { value: null as Texture | null }, uvScale: { value: new Vector2(1, 1) } },
  vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  // (the corner of the target the hair was drawn in: its UVs scaled to it)
  fragmentShader:
    "uniform sampler2D tHair; uniform vec2 uvScale; varying vec2 vUv; void main() { gl_FragColor = texture2D(tHair, vUv * uvScale); }",
};

const _p = new Vector3();
const _s = new Sphere();
const _v = new Vector4();

/** Put right after the scene's pass: the depth it drew into (a pass between — the AO — swaps the targets, and the
 *  hair pass would read the other one's, a frame old). */
export class DepthGrab extends Pass {
  depth: Texture | null = null;
  constructor() {
    super();
    this.needsSwap = false;
  }
  render(_r: WebGLRenderer, _w: WebGLRenderTarget, read: WebGLRenderTarget) {
    this.depth = read.depthTexture;
  }
}

export class HairPass extends Pass {
  /** (the scene pass's depth: Post3 puts this right after it) */
  readonly grab = new DepthGrab();
  private rt: WebGLRenderTarget;
  private quad: FullScreenQuad;
  private mat: ShaderMaterial;
  /** (ms on the GPU's clock isn't known here: the frame's own timer measures it — e2e/hair-pass) */
  drawn = 0;

  constructor(
    private scene: Scene,
    private camera: PerspectiveCamera,
  ) {
    super();
    this.needsSwap = false;
    this.rt = new WebGLRenderTarget(STEP, STEP, { type: HalfFloatType, samples: 4 });
    this.mat = new ShaderMaterial(COMPOSITE);
    // (premultiplied by its coverage: what's covered replaces the frame, a fringe mixes)
    this.mat.blending = CustomBlending;
    this.mat.blendSrc = OneFactor;
    this.mat.blendDst = OneMinusSrcAlphaFactor;
    this.mat.blendSrcAlpha = OneFactor;
    this.mat.blendDstAlpha = OneMinusSrcAlphaFactor;
    this.mat.depthTest = false;
    this.mat.depthWrite = false;
    this.quad = new FullScreenQuad(this.mat);
  }

  /** Which hair is near — moved to the hair layer, its edge hidden, cut by coverage — and the screen's rectangle
   *  round it (px, from the frame's top left), or null. */
  private gather(fw: number, fh: number): [number, number, number, number] | null {
    const cam = this.camera;
    cam.updateMatrixWorld();
    let x0 = Number.POSITIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (const e of entries) {
      e.head.getWorldPosition(_p);
      const d = _p.distanceTo(cam.position);
      const shown = e.mesh.visible && !!e.mesh.parent && isShown(e.mesh);
      // (a head at the line — the third person's camera pushed in by a tree, walking — swapped passes frame to frame:
      // once near it stays to a little farther)
      const near = shown && d < (e.near ? this.near + NEAR_KEPT : this.near) && !e.soft;
      if (near !== e.near) {
        e.near = near;
        e.mesh.layers.set(near ? HAIR_LAYER : 0);
        const m = e.mesh.material as Material;
        m.alphaToCoverage = near;
        // (three sharpens a covered alpha round its test: low, the faint gaps between strands came out solid)
        m.alphaTest = near ? 0.3 : 0.5;
      }
      // (plan 161: only where its look wants it — set true here, far people's hidden hair drew its edge alone, three a
      // person to the street's end)
      if (e.edge) e.edge.visible = !near && e.edge.userData.want !== false;
      if (!near) continue;
      // (the hair round the head, long hair to the shoulders: a ball under the head. Plan 142: longer hair the ball
      // grown down to its ends, and round them as they swing — the waist style was cut off across the chest: the
      // hair's layer shows nowhere but in this rectangle)
      const drop = Math.max(0, e.below * e.mesh.matrixWorld.getMaxScaleOnAxis() - 0.5);
      _s.center.copy(_p);
      _s.center.y -= 0.12 + drop * 0.5;
      _s.radius = 0.42 + drop * 0.75;
      const r = projectSphere(_s, cam, fw, fh);
      if (!r) continue;
      x0 = Math.min(x0, r[0]);
      y0 = Math.min(y0, r[1]);
      x1 = Math.max(x1, r[2]);
      y1 = Math.max(y1, r[3]);
    }
    if (!(x1 > x0 && y1 > y0)) return null;
    x0 = Math.max(0, Math.floor(x0));
    y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(fw, Math.ceil(x1));
    y1 = Math.min(fh, Math.ceil(y1));
    if (x1 - x0 < 2 || y1 - y0 < 2) return null;
    return [x0, y0, x1 - x0, y1 - y0];
  }

  /** (off: every hair back in the frame's own pass, with its soft edge — a comparison, a setting) */
  on = true;
  /** how near a head is drawn here (m) */
  near = NEAR;

  private reset() {
    for (const e of entries) {
      if (!e.near) continue;
      e.near = false;
      e.mesh.layers.set(0);
      if (e.edge) e.edge.visible = e.edge.userData.want !== false;
      const m = e.mesh.material as Material;
      m.alphaToCoverage = false;
      m.alphaTest = 0.5;
    }
  }

  /** The near look's programs made ahead, off the frame (the browser's parallel compile), a material a frame: the
   *  first head ever within NEAR — the camera pushed in by a tree in the woods, a close-up — compiled its hair's,
   *  brows' and lashes' alpha-to-coverage programs and this pass's own in that frame: 0.85 s frozen, once a session
   *  (the bench's woods walk at 47 fps, its post lap "5 ms" the freeze spread over its window). Each as the pass
   *  draws it: into its target, lit by the hair layer's lights. */
  private warmed = new WeakSet<Material>();
  private warmedOwn = false;
  private warmOne(renderer: WebGLRenderer, read: WebGLRenderTarget) {
    const prev = renderer.getRenderTarget();
    if (!this.warmedOwn) {
      this.warmedOwn = true;
      // (the quad's own mesh, as it draws itself: another geometry's attributes made another program)
      const own = (this.quad as unknown as { _mesh: Mesh })._mesh;
      renderer.setRenderTarget(read);
      void renderer.compileAsync(own, this.camera).catch(() => undefined);
      renderer.setRenderTarget(prev);
      return;
    }
    for (const e of entries) {
      const m = e.mesh.material as Material;
      if (e.near || e.soft || !e.mesh.parent || this.warmed.has(m)) continue;
      this.warmed.add(m);
      const cam = this.camera;
      const mask = cam.layers.mask;
      m.alphaToCoverage = true;
      m.alphaTest = 0.3;
      cam.layers.set(HAIR_LAYER);
      renderer.setRenderTarget(this.rt);
      try {
        void renderer.compileAsync(e.mesh, cam, this.scene).catch(() => undefined);
      } finally {
        renderer.setRenderTarget(prev);
        cam.layers.mask = mask;
        m.alphaToCoverage = false;
        m.alphaTest = 0.5;
        // (the frame's own program looked up again at its next draw: the compile left the near one current)
        m.needsUpdate = true;
      }
      return;
    }
  }

  render(renderer: WebGLRenderer, _write: WebGLRenderTarget, read: WebGLRenderTarget) {
    this.drawn = 0;
    if (!this.on) {
      this.reset();
      HAIR_UNIFORMS.lifeHairDepth.value = null;
      return;
    }
    if (!entries.size) return;
    const fw = read.width;
    const fh = read.height;
    const box = this.gather(fw, fh);
    this.warmOne(renderer, read);
    if (!box) return;
    const [x, y, w, h] = box;
    // (its target only ever grows, by steps)
    const tw = Math.min(fw, Math.ceil(w / STEP) * STEP);
    const th = Math.min(fh, Math.ceil(h / STEP) * STEP);
    if (this.rt.width < tw || this.rt.height < th)
      this.rt.setSize(Math.max(tw, this.rt.width), Math.max(th, this.rt.height));
    const cam = this.camera;
    const mask = cam.layers.mask;
    const auto = renderer.shadowMap.autoUpdate;
    const bg = this.scene.background;
    const clear = renderer.getClearAlpha();
    const cc = renderer.getClearColor(_clearColor);
    // (the sub-frustum of just that rectangle, drawn into the target's corner of the same size)
    cam.setViewOffset(fw, fh, x, y, w, h);
    cam.layers.set(HAIR_LAYER);
    renderer.shadowMap.autoUpdate = false;
    this.scene.background = null;
    HAIR_UNIFORMS.lifeHairDepth.value = this.grab.depth ?? read.depthTexture;
    HAIR_UNIFORMS.lifeHairFull.value.set(fw, fh);
    HAIR_UNIFORMS.lifeHairAt.value.set(x, fh - y - h);
    HAIR_UNIFORMS.lifeHairOn.value = 1;
    // (its viewport set before it's bound: three takes a target's viewport when it binds it)
    this.rt.viewport.set(0, 0, w, h);
    this.rt.scissor.set(0, 0, w, h);
    this.rt.scissorTest = true;
    renderer.setRenderTarget(this.rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(this.scene, cam);
    this.rt.scissorTest = false;
    this.rt.viewport.set(0, 0, this.rt.width, this.rt.height);
    HAIR_UNIFORMS.lifeHairOn.value = 0;
    // (unbound once drawn: hair drawn in the frame's own pass — far hair, or the pass off — would sample the depth
    // of the very target it draws into, a feedback loop, and the browser skips the draw)
    HAIR_UNIFORMS.lifeHairDepth.value = null;
    cam.layers.mask = mask;
    cam.clearViewOffset();
    renderer.shadowMap.autoUpdate = auto;
    this.scene.background = bg;
    renderer.setClearColor(cc, clear);
    // (laid over the frame where it was drawn: its corner of the target over that rectangle)
    const vp = read.viewport.clone();
    read.viewport.set(x, fh - y - h, w, h);
    read.scissor.set(x, fh - y - h, w, h);
    read.scissorTest = true;
    renderer.setRenderTarget(read);
    this.mat.uniforms.tHair.value = this.rt.texture;
    this.mat.uniforms.uvScale.value.set(w / this.rt.width, h / this.rt.height);
    // (not cleared first: three's own render would clear the rectangle black)
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    this.quad.render(renderer);
    renderer.autoClear = ac;
    read.scissorTest = false;
    read.viewport.copy(vp);
    renderer.setRenderTarget(read);
    this.drawn = w * h;
  }

  setSize() {}

  dispose() {
    this.rt.dispose();
    this.mat.dispose();
    this.quad.dispose();
    for (const e of entries) {
      e.mesh.layers.set(0);
      e.near = false;
      if (e.edge) e.edge.visible = e.edge.userData.want !== false;
      const m = e.mesh.material as Material;
      m.alphaToCoverage = false;
      m.alphaTest = 0.5;
    }
  }
}

const _clearColor = new Color();

/** Whether an object and all its parents are visible. */
function isShown(o: Object3D): boolean {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

/** A sphere's rectangle on the screen (px, from the top left), or null if it's behind the camera. */
function projectSphere(s: Sphere, cam: Camera, fw: number, fh: number): [number, number, number, number] | null {
  _p.copy(s.center).applyMatrix4(cam.matrixWorldInverse);
  if (_p.z > -0.05) return null;
  const pc = cam as PerspectiveCamera;
  // (the ball's edge in each direction, conservatively: its radius at its nearest depth)
  const zn = Math.min(-0.05, _p.z + s.radius);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      _v.set(_p.x + dx * s.radius, _p.y + dy * s.radius, zn, 1).applyMatrix4(pc.projectionMatrix);
      const sx = ((_v.x / _v.w) * 0.5 + 0.5) * fw;
      const sy = (1 - ((_v.y / _v.w) * 0.5 + 0.5)) * fh;
      x0 = Math.min(x0, sx);
      x1 = Math.max(x1, sx);
      y0 = Math.min(y0, sy);
      y1 = Math.max(y1, sy);
    }
  return [x0, y0, x1, y1];
}
