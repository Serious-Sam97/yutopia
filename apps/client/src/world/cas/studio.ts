import { type AvatarLayers, faceOf } from "@yutopia/shared";
import {
  BackSide,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { lifeMod, nameSeed } from "../chars/life";
import { loadHero, w137Now } from "../chars/locomotion";
import { CharFactory, PersonModel } from "../chars/model";
import { Motion3 } from "../chars/motion";
import { setLifeTone } from "../look/life-tone";
import { yuLit } from "../look/yulit";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md, F3a): the Create-a-Sim's stage. The world fades out; the person stands on
// a lit round stage in a soft studio (The Sims 3's), drawn by a renderer of its own on the screen's canvas: their own
// model, idling on plan 137's runtime, a light for skin and cloth, the camera framed on the part being edited, eased
// between, turned by a drag and zoomed by the wheel; a click on the body says which part it was.

/** What the camera frames: the tab's part. */
export type Focus = "body" | "face" | "hair" | "top" | "bottom" | "feet" | "head";
/** A part of the body a click finds. */
export type BodyPart = "hair" | "face" | "top" | "bottom" | "feet";

const STAGE_TOP = 0.06; // the stage's top, m (the person stands on it)
const YAW0 = 0.38; // the person turned to the camera's three-quarter by default (rad)

/** Each focus's framing: the point looked at (× their height, or their eyes'), how far back (m at 1.75 tall). */
const FRAME: Record<Focus, { y: number | "eye"; dy?: number; d: number; pitch: number }> = {
  body: { y: 0.52, d: 4.7, pitch: 0.07 },
  face: { y: "eye", dy: -0.03, d: 1.25, pitch: 0.03 },
  hair: { y: "eye", dy: 0.05, d: 1.55, pitch: 0.16 },
  head: { y: "eye", dy: 0.0, d: 1.7, pitch: 0.08 },
  top: { y: 0.63, d: 2.7, pitch: 0.05 },
  bottom: { y: 0.33, d: 2.9, pitch: 0.1 },
  feet: { y: 0.08, d: 1.7, pitch: 0.38 },
};

export class Studio {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(30, 1, 0.05, 80);
  private factory: CharFactory;
  private model: PersonModel | null = null;
  private motion = new Motion3(0.37);
  private look: AvatarLayers;
  private seed: number;
  private raf = 0;
  private last = 0;
  private t = 0;
  private focus: Focus = "body";
  /** the person's turn (rad, eased) and the drag's */
  private yaw = YAW0;
  private yawTo = YAW0;
  private zoomK = 1;
  private zoomTo = 1;
  /** the camera's eased frame: where it looks, how far, how steep */
  private cam = { y: 0.9, d: 3.6, pitch: 0.06 };
  private walking = false;
  private walked = 0;
  private react: { kind: BodyPart | "spin"; t: number } | null = null;
  private resize: ResizeObserver;
  private stopped = false;
  private lookFresh = true;
  /** while their clothes come in, the model that was (null until a first one's ready) */
  ready = false;
  /** told when the model is first drawn */
  onReady: (() => void) | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    look: AvatarLayers,
    name = "",
  ) {
    this.look = look;
    this.seed = name ? nameSeed(name) : 0;
    const r = new WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    r.outputColorSpace = SRGBColorSpace;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFSoftShadowMap;
    this.renderer = r;
    setLifeTone(r);
    this.factory = new CharFactory(20_000, 2, { renderer: r, lit: (m, base) => yuLit(m, { base }) });
    this.set();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(canvas);
    this.fit();
    // (the new runtime's clips, as the world loads them: idle on the stage)
    void loadHero().catch(() => {});
    lifeMod();
    // (the checks' handle on it, as the world's __yutopia)
    (window as unknown as { __cas?: unknown }).__cas = this;
  }

  // ── the set: a cyclorama (a sky-to-floor gradient), the floor, a round stage with a glowing rim, the lights ─────────
  private set() {
    const S = this.scene;
    S.background = new Color(0xc9dbea);
    const sky = new Mesh(
      new SphereGeometry(30, 32, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new Color(0xf4f8fc) },
          mid: { value: new Color(0xcfe0ef) },
          low: { value: new Color(0x9fb9d2) },
        },
        vertexShader:
          "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
        fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP;
          void main(){ float h = normalize(vP).y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, low, smoothstep(0.0, 0.25, -h));
          gl_FragColor = vec4(c, 1.0); }`,
      }),
    );
    S.add(sky);
    const floor = new Mesh(
      new CircleGeometry(14, 64),
      new MeshStandardMaterial({ color: 0xdbe6f0, roughness: 0.85, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    S.add(floor);
    const stage = new Mesh(
      new CylinderGeometry(0.82, 0.86, STAGE_TOP, 72),
      new MeshStandardMaterial({ color: 0xf7fbff, roughness: 0.25, metalness: 0.05 }),
    );
    stage.position.y = STAGE_TOP / 2;
    stage.receiveShadow = true;
    stage.castShadow = true;
    S.add(stage);
    const rim = new Mesh(
      new TorusGeometry(0.84, 0.012, 8, 96),
      new MeshStandardMaterial({ color: 0x6ab8ff, emissive: 0x5ec4ff, emissiveIntensity: 1.6, roughness: 0.4 }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = STAGE_TOP;
    S.add(rim);
    // (the light: a sky over and the floor's bounce under, a warm key from the front left that casts, a cool rim
    // behind, a soft fill from the right)
    S.add(new HemisphereLight(0xeaf2ff, 0xa79a8c, 1.35));
    const key = new DirectionalLight(0xfff2e2, 2.3);
    key.position.set(-1.8, 3.2, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = -1.2;
    key.shadow.camera.right = 1.2;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -0.4;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 9;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    S.add(key);
    const back = new DirectionalLight(0xcfe6ff, 1.4);
    back.position.set(1.6, 2.6, -2.8);
    S.add(back);
    const fill = new DirectionalLight(0xe8eef8, 0.55);
    fill.position.set(2.6, 1.4, 1.8);
    S.add(fill);
    const pm = new PMREMGenerator(this.renderer);
    const env = new Scene();
    env.background = new Color(0xc4d4e4);
    S.environment = pm.fromScene(env, 0.04).texture;
    S.environmentIntensity = 0.55;
    pm.dispose();
  }

  private fit() {
    const c = this.canvas;
    const w = c.clientWidth || 1;
    const h = c.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ── what's shown ──────────────────────────────────────────────────────────────────────────────────────────────
  /** Their look now (drawn as soon as its clothes are in; the last one stays till then). */
  setLook(a: AvatarLayers) {
    this.look = a;
    this.lookFresh = true;
  }
  /** Frame a part (eased there). The zoom goes back to the frame's own. */
  setFocus(f: Focus) {
    if (f === this.focus) return;
    this.focus = f;
    this.zoomTo = 1;
  }
  get focused(): Focus {
    return this.focus;
  }
  /** Turn them (rad, + to the camera's left); `to`: to that turn. */
  turn(by: number) {
    this.yawTo += by;
  }
  /** Closer (k < 1) or further (k > 1), within the frame's reach. */
  zoom(k: number) {
    this.zoomTo = Math.max(0.55, Math.min(1.7, this.zoomTo * k));
  }
  /** Back to the three-quarter view, the frame's own distance. */
  reset() {
    this.yawTo = YAW0 + Math.round((this.yawTo - YAW0) / (Math.PI * 2)) * Math.PI * 2;
    this.zoomTo = 1;
  }
  /** Walking on the spot (their gait), or standing. */
  setWalking(on: boolean) {
    this.walking = on;
  }
  get isWalking(): boolean {
    return this.walking;
  }
  /** A short reaction to a piece just changed: a look down at new shoes, a tug at a top, a touch of the hair, a turn. */
  reactTo(kind: BodyPart | "spin") {
    this.react = { kind, t: 0 };
  }

  /** Which part of the body is under a point of the canvas (CSS px), or null. */
  partAt(x: number, y: number): BodyPart | null {
    const m = this.model;
    if (!m?.ready) return null;
    const c = this.canvas;
    const scr = (v: Vector3) => {
      v.project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * c.clientWidth, y: (-v.y * 0.5 + 0.5) * c.clientHeight };
    };
    m.root.updateMatrixWorld(true);
    // (the model's points are in its own space — its height's scale, its turn and the stage's top on the way out)
    const at = (v: Vector3) => scr(m.root.localToWorld(v));
    const eye = at(m.eyePosition(new Vector3()));
    const top = at(m.eyePosition(new Vector3()).add(new Vector3(0, 0.16, 0)));
    const neck = at(m.jointPosition("neck", new Vector3()));
    const hips = at(m.jointPosition("hips", new Vector3()));
    const ankle = at(m.jointPosition("ankleL", new Vector3()));
    const sole = scr(new Vector3(0, STAGE_TOP, 0));
    // (how wide the body is on the screen: the shoulders' span, a little more)
    const sl = at(m.jointPosition("shoulderL", new Vector3()));
    const sr = at(m.jointPosition("shoulderR", new Vector3()));
    const half = Math.max(Math.abs(sl.x - sr.x) * 0.85, (sole.y - top.y) * 0.1);
    const mid = (neck.x + hips.x) / 2;
    if (Math.abs(x - mid) > half * 1.4 || y < top.y - (eye.y - top.y) * 0.4 || y > sole.y + 8) return null;
    const crown = eye.y - (eye.y - top.y) * 0.45;
    if (y < crown) return "hair";
    if (y < neck.y) return "face";
    if (y < hips.y + (ankle.y - hips.y) * 0.04) return "top";
    if (y < ankle.y - (ankle.y - hips.y) * 0.06) return "bottom";
    return "feet";
  }

  // ── the frame loop ────────────────────────────────────────────────────────────────────────────────────────────
  start() {
    this.stopped = false;
    const loop = (now: number) => {
      if (this.stopped) return;
      this.raf = requestAnimationFrame(loop);
      if (document.hidden) {
        this.last = now;
        return;
      }
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
      this.last = now;
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
  }

  private ensureModel(): PersonModel | null {
    if (!this.model) {
      this.model = new PersonModel(this.factory, this.look, 0);
      this.model.seed = this.seed;
      this.model.fitLegs = true;
      this.scene.add(this.model.root);
    } else if (this.lookFresh) this.model.set(this.look, 0);
    this.lookFresh = false;
    for (let i = 0; i < 3 && !this.model.update(3); i++) this.factory.pump(20);
    this.factory.pump(6);
    return this.model;
  }

  private frame(dt: number) {
    this.t += dt;
    const m = this.ensureModel();
    if (m?.ready && !this.ready) {
      this.ready = true;
      this.onReady?.();
    }
    if (m?.ready) {
      m.root.traverse((o) => {
        if ((o as Mesh).isMesh) (o as Mesh).castShadow = true;
      });
      this.pose(m, dt);
    }
    this.place(dt);
    this.renderer.render(this.scene, this.camera);
  }

  // their idle (or walk on the spot) on plan 137's runtime when it's in — plan 58's moves else — and the reaction's
  // look and turn over it
  private pose(m: PersonModel, dt: number) {
    const k = 1 - Math.exp(-dt * 7);
    this.yaw += (this.yawTo - this.yaw) * k;
    const r = this.react;
    let spin = 0;
    let look: { yaw: number; pitch: number } | null = null;
    if (r) {
      r.t += dt;
      const len = r.kind === "spin" ? 1.1 : 1.6;
      const u = Math.min(1, r.t / len);
      const bump = Math.sin(u * Math.PI);
      if (r.kind === "spin") spin = u * u * (3 - 2 * u) * Math.PI * 2;
      else if (r.kind === "feet") look = { yaw: 0.15 * bump, pitch: -0.75 * bump };
      else if (r.kind === "bottom") look = { yaw: -0.2 * bump, pitch: -0.55 * bump };
      else if (r.kind === "top") look = { yaw: 0.35 * bump, pitch: -0.35 * bump };
      else look = { yaw: 0.55 * bump, pitch: 0.1 * bump };
      if (u >= 1) this.react = null;
    }
    m.root.rotation.y = this.yaw + spin;
    m.root.position.set(0, STAGE_TOP, 0);
    const pace = this.walking ? 1.35 : 0;
    this.walked += pace * dt;
    const face = faceOf(this.look, this.seed);
    const X = w137Now();
    const mo = this.motion.update(dt, {
      dist: pace * dt,
      walking: this.walking,
      speed: pace,
      sit: false,
      typing: false,
      speaking: false,
      emote: "",
      reduced: false,
      loco: {
        ahead: pace,
        left: 0,
        crouch: false,
        aim: false,
        pitch: 0,
        yaw: 0,
        turn: 0,
        accel: 0,
        up: false,
        verb: null,
        goal: pace,
      },
      w137: X
        ? {
            input: {
              speed: pace,
              actual: pace,
              root: { x: 0, z: this.walked, yaw: 0 },
              legs: true,
              face: { look, mood: r?.kind === "spin" ? { happy: 0.8 } : { happy: 0.25 } },
            },
            model: m,
            traits: () => ({
              gender: this.look.gender === "feminine" ? "feminine" : "masculine",
              build: this.look.body ?? "regular",
              age: face.old ?? 0.3,
              persona: this.look.gait ?? "calm",
              seed: this.seed,
              player: true,
            }),
          }
        : null,
    });
    m.setPose(mo.pose, mo.lift, mo.reach);
    if (mo.hands) m.handsTo(mo.hands);
    if (mo.shapes) m.setExpression(mo.shapes);
    else m.setFace(mo.blink, mo.talk);
    const eyes = mo.eyes ?? [0, 0];
    m.setEyes(eyes[0] + (look ? look.yaw * 0.6 : 0), eyes[1] + (look ? look.pitch * 0.6 : 0));
    m.step(dt);
  }

  // the camera eased onto the focus's frame, at their height
  private place(dt: number) {
    const m = this.model;
    const h = m?.ready ? m.height : 1.75;
    const f = FRAME[this.focus];
    let y = typeof f.y === "number" ? f.y * h : h * 0.93;
    const eye = f.y === "eye" && !!m?.ready;
    if (eye) {
      m.root.updateMatrixWorld(true);
      y = m.root.localToWorld(m.eyePosition(new Vector3())).y;
    }
    // (an eye's height is the stage's already)
    y += (f.dy ?? 0) * (h / 1.75) + (eye ? 0 : STAGE_TOP);
    const k = 1 - Math.exp(-dt * 5);
    this.zoomK += (this.zoomTo - this.zoomK) * (1 - Math.exp(-dt * 9));
    const d = f.d * (h / 1.75) * this.zoomK;
    this.cam.y += (y - this.cam.y) * k;
    this.cam.d += (d - this.cam.d) * k;
    this.cam.pitch += (f.pitch - this.cam.pitch) * k;
    const c = this.camera;
    c.position.set(0, this.cam.y + Math.sin(this.cam.pitch) * this.cam.d, Math.cos(this.cam.pitch) * this.cam.d);
    c.lookAt(0, this.cam.y, 0);
    // (the person shown right of the screen's middle — the panel's on the left — by the view's frame moved over)
    const W = this.canvas.clientWidth || 1;
    const H = this.canvas.clientHeight || 1;
    c.setViewOffset(W, H, W > 900 ? -W * this.shift : 0, 0, W, H);
  }

  /** How far right of the middle the person stands, as a share of the screen's width (the panel's room). */
  shift = 0.14;

  /** A still of the stage as it is (a PNG data URL): the checks' stills. */
  still(): string {
    this.renderer.render(this.scene, this.camera);
    return this.canvas.toDataURL("image/png");
  }

  dispose() {
    this.stop();
    const w = window as unknown as { __cas?: unknown };
    if (w.__cas === this) w.__cas = undefined;
    this.resize.disconnect();
    // (the person's own, theirs to let go — out of the set first)
    if (this.model) this.scene.remove(this.model.root);
    this.model?.dispose();
    this.model = null;
    this.factory.dispose();
    // (the set: its shapes, their materials, the key's shadow map)
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
      }
      (o as { shadow?: { map?: { dispose(): void } | null } }).shadow?.map?.dispose();
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
    // (each visit's canvas has a context of its own: given back now, not when it's collected — the browser keeps only
    // so many, and drops the oldest: the world's)
    this.renderer.forceContextLoss();
  }
}
