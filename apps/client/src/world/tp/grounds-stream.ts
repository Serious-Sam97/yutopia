import {
  BUILDINGS,
  busLinesOf,
  CHUNK,
  chunkCount,
  cutsVersion,
  editsNow,
  editsVersion,
  heightAt,
  insideOf,
  KART_LAND,
  KART_PARK,
  LAMPS,
  landBounds,
  onGroundsChanged,
  overlapsLand,
  pineVariant,
  SNOW_POLES,
  STREET,
  setChunkCap,
  type Tree,
  terrainAt,
  topAt,
  WAYS,
} from "@yutopia/shared/grounds";
import { decodeHeights } from "@yutopia/shared/grounds-edits";
import { STRIKE_LAND, townBounds } from "@yutopia/shared/land";
import { LONG_ROAD } from "@yutopia/shared/longroad";
import { STRIKE_YARD_ROOF } from "@yutopia/shared/strike/land";
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  type DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  Sphere,
  SphereGeometry,
  SRGBColorSpace,
  StaticDrawUsage,
  Vector3,
} from "three";
import { afterFrame, afterFrameSteps } from "../after-frame";
import { litMaterial } from "../look/lit";
import { BARE_LEAVES, BIRCH_LEAVES, bareTree3, crowned, snowCanvas, tinted } from "./campus";
import { FarLand } from "./far3d";
import {
  birchGeometry,
  farBareGeometry,
  farBirchGeometry,
  farPineGeometry,
  Grounds3,
  type GroundsShared,
  groundsShared,
  pineGeometry,
} from "./grounds3d";
import { kitRenderer } from "./kit-mats";
import { type BlockData, blockData, TREE_KINDS } from "./land-block";
import { patchLandHoles } from "./land-holes";
import { landPool } from "./land-pool";
import { lifeDress } from "./life-dress";
import {
  lifeBushGeometry,
  lifeFarLeafyGeometry,
  lifeLeafyGeometry,
  lifePineGeometry,
  lifeTreeDepth,
  lifeTreeMaterial,
  solidUV,
  treeAtlas,
} from "./life-trees";
import { deviceMemory, GONE_PAST, type Reach } from "./reach";
import type { Themes } from "./sky";
import type { PieceAsk } from "./way-piece";
import { loadWoods, type WoodsKind } from "./woods-glb";
import { bakeImpostors, type Impostors } from "./woods-impostor";
import {
  boulderGeometry,
  freshStumpGeometry,
  logGeometry,
  shrubGeometry,
  stoneGeometry,
  stumpGeometry,
} from "./woods3d";
import { snowShadow, wx } from "./wx3d";

// The Grounds in the game's 3D view (docs/plan/27-the-grounds.md, phase 1):
// the land and the woods streamed round you, the rest (the ways, the water,
// the other buildings, the lamps, the fence, the town) built once.
//
// The land is a quadtree of blocks — 128 tiles a side far off, 64 nearer, a
// 32-tile chunk near you — each a mesh at its own detail (a sample every 4, 2,
// 1 tiles), with skirts so the seams between details don't show. A block is
// built when it's wanted, nearest first, a few milliseconds a frame; until it
// is, what covers its ground (its parent, or its children) stays. The trees
// are pools of instances (one draw a kind of tree, however many there are),
// filled from the blocks shown; a few near you cast the sun's shadow.
//
// God mode's edits laid (docs/plan/53-the-god-mode.md, phase 4): the blocks over the chunks that
// changed are made again under the same budget, the old one shown till the new is; the rest is
// made again whole behind what's shown, and swapped in when it's all there (its steps feed what
// the lamps' step gathers — pools, glows, the night's list — so a part can't be made alone).
//
// Units are tiles in the building's coords, y up, the ground round the
// headquarters at 0 (the campus's GROUND: the root is placed by the caller).

/** The tiles the ground floor draws itself (its lobby and lot): no land over them. */
export type Covered = (bx: number, bz: number) => boolean;

const TIERS = [
  { size: 128, step: 4, near: 300 }, // shown when its middle is further than `near`, else split
  { size: 64, step: 2, near: 150 },
  { size: 32, step: 1, near: -1 },
];
/** (plan 161 phase 6) the near trees pooled by squares this big, each culled with the view; `?treecells=off` one pool
 *  a kind for all of them, as before */
const TREE_CELL = 64;
/** (plan 164 phase 6) the far blocks' trees by squares this big, a draw a kind a square: a draw a kind a block was
 *  68 of Main Street's, for three kinds; `?fartrees=block` as before */
const FAR_TREE_CELL = 256;
const FAR_TREE_CELLS =
  typeof location === "undefined" || new URLSearchParams(location.search).get("fartrees") !== "block";
const TREE_CELLS = typeof location === "undefined" || new URLSearchParams(location.search).get("treecells") !== "off";
/** (plan 164 phase 9) where a kind's trees are few — a town's street trees: five a cell, a draw each — its pool by
 *  squares this many cells a side instead, while the square holds no more than TREE_SPARSE of the kind (the woods'
 *  cells, hundreds of trees each, stay cells: culled with the view); `?sparse=off` every kind by cell */
const TREE_SPARSE_CELLS = 4;
const TREE_SPARSE =
  typeof location !== "undefined" && new URLSearchParams(location.search).get("sparse") === "off" ? 0 : 48;
/** (plan 161 phase 6) the trees' snow mounds drawn within this of me (a block's nearest point); `?mounds=all` all */
const MOUND_M = 40;
const MOUNDS_ALL = typeof location !== "undefined" && new URLSearchParams(location.search).get("mounds") === "all";
/** (plan 163 phase 5) the Blender spruces (`?woods=old`: the procedural ones, A/B); a cell's drawn near within this of
 *  its nearest point (m), its mid level past it */
const WOODS_GLB = typeof location === "undefined" || new URLSearchParams(location.search).get("woods") !== "old";
const WOODS_NEAR = 30;
// (the far blocks' spruces as cards — woods-impostor.ts; `?impostors=off` their solid level as before)
const IMPOSTORS = typeof location === "undefined" || new URLSearchParams(location.search).get("impostors") !== "off";
const RADIUS = 440; // land out to here (the fog has it all by then)
const LOOK_S = 1.5; // going fast: what's built first is what's nearest where you'll be this soon
// the rest of the Grounds out past the rest's circle (docs/plan/69, L2): made by district, these
// squares, within DISTRICT_R of you, freed past DISTRICT_GONE
const DISTRICT = 512;
const DISTRICT_R = 900;
const DISTRICT_GONE = 1300;
const DISTRICT_WAIT = 200; // (waited for behind the loading screen: those this near you)
const BUDGET_MS = 6; // building a frame
const MADE_CAP = 256; // the land's blocks made and waiting to be placed, at most
const BOOST_MS = 40; // …and behind the loading screen, where a long frame doesn't show
// (plan 91 phase 2: one build lane — what you'd see first first; the land and the districts share a frame's
// budget, neither waiting for the other to have nothing to do)
const URGENT_M = 64; // the land this near where you'll be: urgent
const URGENT_ROAD_M = 160; // a district's road piece (its asphalt, its bridges) this near: urgent
const STEP_MIN_MS = 1.5; // the steps' share at least, whatever the land took
// (plan 91 phase 4, F4a: nothing built for good — the rest's circle (the town) and the Kart Park made when you're
// within the districts' reach of them, freed when you've been past DISTRICT_GONE of them a while: a few minutes,
// so going out and back is no rebuild)
const AWAY_MS = 120_000;
const KART_R = 260; // (the Kart Park's own part: its circuit, stands and lamps within this of its middle)

interface Block {
  key: string;
  tier: number;
  x0: number;
  z0: number;
  mesh: Mesh | null;
  trees: Map<number, Float32Array>; // pool → its instances' matrices
  /** a far block's trees: its own instances, a mesh a kind — culled with the view (not in the
   *  pools, drawn all round you: ~100k of them in the long road's forest, 3 of 4 behind you) */
  far: InstancedMesh[];
  /** (plan 164 phase 6) …or, by FAR_TREE_CELL squares, just its instances: a kind's matrices, and each one's own
   *  kind where they're cards */
  farTrees: { pool: number; m: Float32Array; kind?: Float32Array }[];
  /** …and which making of it this is (one made again has other trees under the same key) */
  farV: number;
  shown: boolean;
}

export class GroundsStream {
  readonly root = new Group();
  statics: Grounds3;
  /** the rest made again (god mode's edits), not shown till it's all there */
  private next: Grounds3 | null = null;
  /** the rest as it was, hidden, to be freed */
  private gone: { g: Grounds3; frames: number } | null = null;
  private night = { k: 0, land: new Color() };
  // where the camera's feet were, and how fast they're going (m/s)
  private went = { x: 0, z: 0, t: 0, vx: 0, vz: 0 };
  private blocks = new Map<string, Block>();
  /** blocks over changed chunks: made again (their old shown meanwhile) */
  private stale = new Set<string>();
  private landMat: MeshLambertMaterial;
  private snowTex: CanvasTexture;
  private pools: Pool[] = [];
  private poolsDirty = true;
  /** (plan 161 phase 6) the blocks whose trees' snow mounds are drawn, each key and a `;` */
  private moundKey = "";
  private wantKey = "";
  private wantWas: string[] = [];
  private moundNear = new Set<string>();
  /** the woods' sway: the time, and how hard (sky.ts: harder in a storm) */
  readonly wind = { value: 1 };
  /** The rime on the trees, 0 … 1 (the morning fog's: view.ts sets it — docs/plan/64-the-fog.md F6). */
  readonly rime = { value: 0 };
  private windT = { value: 0 };
  private fade = { a: { value: new Vector3() }, b: { value: new Vector3() } };
  /** god mode's camera (docs/plan/53): the trees between it and where it looks stay (it looks at
   *  the land, not at me) */
  fadeOff = false;
  /** behind the loading screen (docs/plan/35): build with a much bigger budget a frame */
  boost = false;
  /** Lowest (a weak CPU): built one frame in three, in half the time (what covers the ground
   *  meanwhile — a coarser block — stays) */
  lite = false;
  private turn = 0;
  /** what's under you or just ahead still missing (the land within URGENT_M, the road's next piece within
   *  URGENT_ROAD_M): built every frame, Lowest's one in three aside (plan 91 phase 2) */
  private urgent = false;
  /** the road's next piece within URGENT_ROAD_M last frame: the land gets half the budget, the road the rest */
  private roadUrgent = false;
  /** How far the land and the districts are made (reach.ts: by the tier, the device's memory, the settings). */
  private reach = { land: RADIUS, districts: DISTRICT_R, gone: DISTRICT_GONE };
  setReach(r: Reach) {
    this.reach = { land: r.land, districts: r.districts, gone: r.districts + GONE_PAST };
    this.far?.setNear(r.land);
  }
  /** what's still to build: land blocks wanted and missing, and the rest's steps */
  readonly left = { blocks: 0, statics: 0 };

  constructor(
    T: Themes,
    private covered: Covered,
    patch: (m: Material) => void,
    hqEast?: number, // (the studio's own width: Grounds3's courtyard bridge starts past it)
  ) {
    // (the browser keeps fewer chunks than the server: ~36 MB of them — today's land, 1,184, fits; a device of
    // 4 GB or less, half — the road pieces' are the workers' now, plan 91 phase 3, the main thread asks fewer)
    setChunkCap(deviceMemory() <= 4 ? 750 : 1500);
    this.snowTex = new CanvasTexture(snowCanvas(T, 512, 43));
    this.snowTex.colorSpace = SRGBColorSpace;
    this.snowTex.wrapS = RepeatWrapping;
    this.snowTex.wrapT = RepeatWrapping;
    this.snowTex.anisotropy = 8;
    this.landMat = litMaterial({ map: this.snowTex, vertexColors: true });
    // (the land to the snow's layer: its snow is the snow; its picture the dusting's grain — wx3d.ts)
    this.landMat.userData.wx = "land";
    wx.wxTex.value = this.snowTex;
    wx.wxTexOn.value = 1;
    patch(this.landMat);
    // (plan 130: a basement dug, a pool — the land open there)
    patchLandHoles(this.landMat);
    // the trees' kinds, one pool each
    const r = T.rng(9);
    const treeMat = litMaterial({ vertexColors: true });
    treeMat.userData.wx = "tree";
    // (the life look: new shapes, their leaves and needles cards on the atlas — plan 73 phase 8.1)
    const life = !!lifeDress.out;
    if (life) lifeTreeMaterial(treeMat);
    patch(treeMat);
    // a tree between the camera and you goes (as walls fade): its instance
    // folded to a point in the vertex shader; its shadow (the casters) stays
    const outdoors = treeMat.onBeforeCompile;
    treeMat.onBeforeCompile = (shader, r) => {
      outdoors.call(treeMat, shader, r);
      shader.uniforms.fadeA = this.fade.a;
      shader.uniforms.fadeB = this.fade.b;
      shader.uniforms.windT = this.windT;
      shader.uniforms.windK = this.wind;
      shader.uniforms.rimeK = this.rime;
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec3 fadeA;\nuniform vec3 fadeB;\nuniform float windT;\nuniform float windK;\nuniform float rimeK;\nvarying float vFade;\nvarying float vCamD;",
        )
        // (how far from the camera: the fronds in its lens go — plan 163)
        .replace("#include <project_vertex>", "#include <project_vertex>\nvCamD = length(mvPosition.xyz);")
        // each tree its own green and bark (docs/plan/33-the-look.md); the snow on it stays white
        .replace(
          "#include <color_vertex>",
          `#include <color_vertex>
#if defined(USE_INSTANCING) && defined(USE_COLOR)
{
  vec2 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float h1 = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
  float h2 = fract(sin(dot(ip, vec2(39.3468, 11.135))) * 24634.6345);
  float v = 0.84 + 0.26 * h1;
  float warm = (h2 - 0.5) * 0.14;
  vec3 t = vec3(v * (1.0 + warm), v * (1.0 + warm * 0.3), v * (1.0 - warm * 0.8));
  float l = dot(vColor.rgb, vec3(0.299, 0.587, 0.114));
  vColor.rgb *= mix(t, vec3(1.0), smoothstep(0.6, 0.85, l));
  // the rime after a freezing fog: the needles and the bark frosted pale (the snow on it as it is:
  // its pieces are tagged — wx3d.ts — the birch's white bark isn't snow)
  vColor.rgb = mix(vColor.rgb, vec3(0.8, 0.85, 0.9), rimeK * 0.6 * (wxTag.y < 0.0 ? 0.0 : 1.0));
}
#endif`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vFade = 1.0;
#ifdef USE_INSTANCING
{
  // the wind: the crown sways, the foot stays (by its height squared), each tree in its own time
  vec4 wo = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float ph = wo.x * 0.37 + wo.z * 0.21;
  float hk = max(transformed.y, 0.0);
  float k = hk * hk * 0.0011 * windK;
  transformed.x += (sin(windT * 1.3 + ph) + 0.4 * sin(windT * 3.1 + ph * 2.0)) * k;
  transformed.z += sin(windT * 1.05 + ph * 1.3) * k * 0.6;
}
#endif
#ifdef USE_INSTANCING
{
  // how near its trunk is to the way from the camera to you (and to you)
  vec2 io = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  vec2 ab = fadeB.xz - fadeA.xz;
  float u = dot(io - fadeA.xz, ab) / max(dot(ab, ab), 1e-4);
  float t = clamp(u, 0.0, 1.0);
  float d = length(io - (fadeA.xz + ab * t));
  // (wide at the camera: a big pine's canopy round it; by its own size — the woods' spruces reach ~4 m; there or gone:
  // half there, a crown's dither was a stipple over the view without a TAA to blend it — plan 163)
  float r = (u > 1.0 ? 3.4 : mix(6.0, 4.4, sqrt(t))) * length(instanceMatrix[0].xyz);
  vFade = step(r, d);
}
#endif`,
        );
      // see-through as walls fade: a dither, finer the more it's gone — and gone when it's gone (plan 163: a floor of
      // 14% left a dot grid over the whole view once a broad spruce's branches were round the camera)
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFade;\nvarying float vCamD;")
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
{
  // (and what's in the camera's lens cut clean: a dither there, without a TAA to blend it, is a stipple — plan 163)
  if (vCamD < 2.2) discard;
  float f = vFade;
  if (f < 0.999) {
    float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    if (n >= f) discard;
  }
}`,
        );
    };
    treeMat.customProgramCacheKey = () => "yutopia-outdoors-trees";
    const pine = life ? lifePineGeometry : pineGeometry;
    // (the life look: leafy trees in the birch's and the bare tree's places, a bare snag kept)
    const leafy = (i: number, col: [number, number, number], H: number) =>
      lifeLeafyGeometry(r, { col, H: H + i * 0.9, spread: 0.9 + i * 0.12, bark: i === 1 ? 0x6a5d50 : 0x564638 });
    const geos: BufferGeometry[] = [
      // spruces: three of the usual, then a young one, a tall thin one, an old broad one heavy with snow
      ...[0, 1, 2].map(() => pine(r)),
      pine(r, { tiers: 5, H: 6.5, width: 0.82, snow: 0.55 }),
      pine(r, { tiers: 9, H: 13.5, width: 0.72, snow: 0.45 }),
      pine(r, { tiers: 7, H: 11, width: 1.22, snow: 0.68 }),
      // (in leaf — docs/plan/65, W3 — but for one bare snag in three)
      ...[0, 1, 2].map((i) => (life ? leafy(i, [0.48, 0.62, 0.27], 8.5) : crowned(birchGeometry(r), ...BIRCH_LEAVES))),
      ...[0, 1, 2].map((i) =>
        life && i < 2 ? leafy(i, [0.42, 0.56, 0.24], 7) : i < 2 ? crowned(bareTree3(r), ...BARE_LEAVES) : bareTree3(r),
      ),
      farPineGeometry(),
      // (finer than it was: faceted, a coarse one was a heap of shards)
      // (the weather's: each its own, wx3d.ts gives an instance its own threshold round this)
      tinted(new SphereGeometry(1, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0xf6f8fb, 0.62),
      // (the life look: its own far leafy shape, a third of the triangles — plan 73)
      life
        ? lifeFarLeafyGeometry([0.48, 0.62, 0.27], 8.5)
        : crowned(farBirchGeometry(), [0.38, 0.48, 0.25], 0.62, 0.26, true),
      life ? lifeFarLeafyGeometry([0.42, 0.56, 0.24], 7) : crowned(farBareGeometry(), [0.3, 0.39, 0.2], 0.6, 0.3, true),
      // the woods' floor (woods3d.ts)
      life ? lifeBushGeometry(r) : shrubGeometry(r),
      stumpGeometry(r),
      logGeometry(r),
      stoneGeometry(r),
      boulderGeometry(r),
      // (plan 154: a fresh-cut stump through its first two days — TREE_KINDS.fresh)
      ...[0, 1, 2].map((age) => freshStumpGeometry(r, age)),
    ];
    // (the life look: what isn't a card reads the atlas's white — its own UVs would read the leaves)
    if (life) for (const [i, g] of geos.entries()) if (!g.userData.cards) geos[i] = solidUV(g);
    for (const g of geos) {
      const p = new Pool(g, treeMat, false);
      this.pools.push(p);
      this.root.add(p.mesh);
    }
    // (plan 163 phase 5) the spruces made in Blender, in place of these as soon as they're in
    if (life && WOODS_GLB)
      void loadWoods().then((w) => {
        if (w && !this.disposed) this.takeWoods(w);
      });
    // (plan 161, F9: the near trees' shadow casters went — on their own layer, which three's shadow pass never drew
    // (it tests the view camera's layers, not the light's): built and refilled every 6 m for nothing. The trees cast
    // no shadow today, as before.)
    // everything that isn't land or woods: built once, all of it — the Kart Park on its own (never
    // edited), the rest made again with god mode's edits (`invalidate`); their pictures shared
    this.shared = groundsShared(T);
    const opts = {
      // (round today's town — what GROUNDS was — not the land's middle: with the long road that's
      // out in the gorge, and the town's street things, fence, lot and farm were never made)
      cx: (townBounds().x0 + townBounds().x1) / 2,
      cz: (townBounds().z0 + townBounds().z1) / 2,
      radius: 900,
      stream: true,
      hqEast,
      shared: this.shared,
    };
    this.makeStatics = (from) => new Grounds3(T, { ...opts, part: "rest", from });
    // the far land past the near (far3d.ts — docs/plan/69, L5, L6)
    if (LONG_ROAD) {
      this.far = new FarLand(this.pools[TREE_KINDS.far]?.mesh.geometry ?? null, () => editsNow());
      this.root.add(this.far.root);
    }
    this.restCircle = { cx: opts.cx, cz: opts.cz, r: opts.radius };
    this.makeDistrict = (r) => new Grounds3(T, { ...opts, part: "district", own: { ...r, skip: this.restCircle } });
    this.statics = this.makeStatics();
    this.root.add(this.statics.root);
    if (KART_LAND) {
      this.makeKart = () => new Grounds3(T, { ...opts, part: "kart" });
      this.kart = this.makeKart();
      this.root.add(this.kart.root);
    }
    this.patch = patch;
    this.fillBoxes();
    this.drawnOf = staticsOf();
    this.offChanged = onGroundsChanged((cs, why) => {
      // (plan 148) a tree felled or grown again: only those chunks' land blocks made again (their trees and stumps —
      // the old shown till the new's there); nothing else of the Grounds changed
      if (why === "cuts") {
        this.markStale(cs);
        return;
      }
      if (why !== "edits") return;
      // (after the frame, in a task of its own: the edit's laid in one already — docs/plan/122; edits laid meanwhile
      // gathered into the one)
      for (const c of cs) this.laidCs.set(`${c[0]},${c[1]}`, c);
      // (its blocks marked now — cheap —: what's being made again is so from the edit on)
      this.markStale(cs);
      if (this.laidSoon) return;
      this.laidSoon = true;
      afterFrame(() => {
        this.laidSoon = false;
        if (this.disposed) return;
        const all = [...this.laidCs.values()];
        this.laidCs.clear();
        this.laid(all);
      }, "grounds:edits");
    });
  }
  private laidCs = new Map<string, [number, number]>();
  private laidSoon = false;
  private disposed = false;
  /** (plan 148) A tree as the land draws it, alone (a felled one's copy: tp/builder3d.ts) — one instance of its pool's
   *  own model and material, so the woods' own program draws it; turned and sized as the land's (land-block.ts, its
   *  lean left out), its foot at the origin. Null: its pool's not made. */
  treeCopy(t: Tree): InstancedMesh | null {
    const K = TREE_KINDS;
    const v = Math.floor(t.ry * 10) % 3;
    const sy = 0.9 + (t.s % 0.2);
    const pine = t.kind === "pine";
    const pool = pine ? K.pine[pineVariant(t)] : t.kind === "birch" ? K.birch[v] : K.bare[v];
    const s = pine ? t.s * 1.45 : t.s * (t.kind === "bare" ? 1.7 : 1);
    const p = this.pools[pool];
    if (!p) return null;
    const m = snowShadow(new InstancedMesh(p.mesh.geometry, p.mesh.material, 1));
    m.setMatrixAt(
      0,
      new Matrix4().compose(
        new Vector3(0, -0.25, 0),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), t.ry),
        new Vector3(s, pine ? s * sy : t.s * sy, s),
      ),
    );
    m.frustumCulled = false;
    return m;
  }
  /** God mode's edits laid on these chunks: what's drawn of them made again. */
  private laid(cs: [number, number][]) {
    const of = staticsOf();
    const moved = movedUnder(this.drawnOf.height, of.height);
    const lists = of.lists !== this.drawnOf.lists;
    const rest = lists || moved.other || moved.ways.size > 0 ? moved.ways : null;
    this.drawnOf = of;
    // (a brush held in God mode — plan 121's specs: the land's blocks made again live, the rest once it's let go,
    // with all it moved under; made again every lay it ran nearly all the time, ~18 ms a frame)
    if (this.restHeld) {
      if (!this.restLater) this.restLater = { chunks: new Set(), ways: new Set(), lists: false, any: false };
      const d = this.restLater;
      for (const [x, z] of cs) d.chunks.add(`${x},${z}`);
      if (rest) {
        d.any = true;
        for (const w of rest) d.ways.add(w);
      }
      d.lists ||= lists;
      this.invalidate(cs, null);
      return;
    }
    this.listsMoved = lists;
    this.invalidate(cs, rest);
  }
  private shared: GroundsShared;
  /** (the edits laid last: whether more than the land's heights changed — the remake's water made again if so) */
  private listsMoved = true;
  /** (a brush held: what the rest would be made again for, gathered till it's let go) */
  private restHeld = false;
  private restLater: { chunks: Set<string>; ways: Set<string>; lists: boolean; any: boolean } | null = null;
  /** God mode's brush held (true) or let go (false): the rest (ways, buildings, water…) made again once, after. */
  holdRest(on: boolean) {
    this.restHeld = on;
    if (on) return;
    const d = this.restLater;
    this.restLater = null;
    if (!d?.any) return;
    this.listsMoved = d.lists;
    this.invalidateRest(d.ways, d.chunks);
  }
  /** the far land (null: none — the long road off) */
  far: FarLand | null = null;
  private rootAt = new Vector3();
  /** the rest's circle: what's out of it is made by district */
  private restCircle: { cx: number; cz: number; r: number };
  private makeDistrict: (r: { x0: number; z0: number; x1: number; z1: number }) => Grounds3;
  /** the districts made (and being made) round you, by their corner "x0,z0" */
  private districts = new Map<string, Grounds3>();
  /** districts as they were before god mode's edits, shown till their new ones are made */
  private oldDistricts = new Map<string, Grounds3>();
  /** the Kart Park's own part */
  private kart: Grounds3 | null = null;
  /** (plan 163 phase 2) the kart park's Grounds, for the view's far culling */
  get kartPark(): Grounds3 | null {
    return this.kart;
  }
  private makeKart: (() => Grounds3) | null = null;
  /** the rest (the town) and the Kart Park parked — what's to be made queued, nothing made — while you're far
   *  (`away`); since when you've been out of their reach (`out`: 0 when in it) */
  private away = { rest: false, kart: false, restOut: 0, kartOut: 0, seen: false };
  /** what the rest is made from, of god mode's edits (`staticsOf`) */
  private drawnOf: ReturnType<typeof staticsOf>;
  private offChanged: () => void;
  private makeStatics: (from?: {
    g: Grounds3;
    moved: Set<string>;
    chunks?: ReadonlySet<string>;
    lists?: boolean;
  }) => Grounds3;
  private patch: (m: Material) => void;
  private patched = new WeakSet<Material>();
  /** Set by the view: a new thing's shaders made ready before it's drawn (a town
   *  block's, compiled the frame it first showed, was a 200 ms frame on the ride in). */
  prepare: ((o: Object3D) => void) | null = null;

  /** The buildings standing on the Grounds (building coords), to their roofs:
   *  the chase camera keeps out of them as out of walls. (Filled in place: god mode's edits.) */
  readonly boxes: { x0: number; z0: number; x1: number; z1: number; top: number; eaves: number; open?: boolean }[] = [];
  /** How much bigger the lamps' glows are (the morning fog's halos: view.ts sets it). */
  halo = 1;
  private fillBoxes() {
    this.boxes.length = 0;
    // (not the headquarters: the office is the campus's, at the server's size — sky.ts roofsNear)
    // (`open`: one you walk into — its walls Jolt's with its door open: the camera keeps out of them by its ray, so
    // it follows you through the door and out again; its box spanned the doorway — plan 113 review)
    for (const b of BUILDINGS)
      if (b.kind !== "hq") this.boxes.push({ ...boxOf(b), ...(insideOf(b) ? { open: true } : {}) });
    // (the Strike Park's yard under its roof — the user's, 2026-11-23: no rain, no snow under it; `open`: walked
    // under, the camera free in it. Its floor the park's: the roof's heights over it, the eaves its ridge's — the rain
    // stops at the sheets anywhere over the yard; measured as the town's buildings are, from the land under it)
    if (STRIKE_LAND) {
      const R = STRIKE_YARD_ROOF;
      const top = terrainAt((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2) + R.ridge;
      this.boxes.push({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, top, eaves: top - 0.2, open: true });
    }
  }

  /** God mode's edits laid (docs/plan/53-the-god-mode.md): these chunks changed. Their blocks are
   *  made again, nearest first under the frame's budget, the old shown till then. `rest` (the ways
   *  the land moved under), the rest too (the ways, the buildings, the lamps…: anything but the
   *  land's paint and trees), its ways that didn't change taken from the one shown. */
  invalidate(chunks: [number, number][], rest: Set<string> | null) {
    const cs = this.markStale(chunks);
    if (!rest) return;
    this.invalidateRest(rest, cs);
  }
  /** The blocks over these chunks: made again (their old shown meanwhile). */
  private markStale(chunks: [number, number][]): Set<string> {
    const cs = new Set(chunks.map(([x, z]) => `${x},${z}`));
    for (const b of this.blocks.values()) {
      const S = TIERS[b.tier].size;
      let hit = false;
      for (let cz = Math.floor(b.z0 / CHUNK); !hit && cz * CHUNK < b.z0 + S; cz++)
        for (let cx = Math.floor(b.x0 / CHUNK); !hit && cx * CHUNK < b.x0 + S; cx++) hit = cs.has(`${cx},${cz}`);
      if (hit) this.stale.add(b.key);
    }
    return cs;
  }
  /** The rest made again (the ways the land moved under, `chunks` what changed of the land). */
  private invalidateRest(rest: Set<string>, cs: ReadonlySet<string>) {
    this.fillBoxes();
    // (the districts: made again round you, each shown as it was till its new one's all there)
    for (const [k, d] of this.districts) {
      // (one still being made: gone — what it replaces stays shown)
      if (d.left) d.dispose();
      else {
        this.oldDistricts.get(k)?.dispose();
        this.oldDistricts.set(k, d);
      }
    }
    this.districts.clear();
    // (still making the first: that one goes, the new one is made in its place)
    if (this.statics.left) {
      this.statics.dispose();
      this.statics = this.made();
      return;
    }
    // (one being made again already: made after the one shown, as this one is — with what that one was made for too:
    // it's taken from the one shown, older than both)
    if (this.next && this.nextFor) {
      rest = new Set([...this.nextFor.moved, ...rest]);
      cs = new Set([...this.nextFor.chunks, ...cs]);
      this.listsMoved ||= this.nextFor.lists;
    }
    this.next?.dispose();
    this.nextFor = { moved: rest, chunks: cs, lists: this.listsMoved };
    this.next = this.made({ g: this.statics, ...this.nextFor });
  }
  /** what the one being made again is made for */
  private nextFor: { moved: Set<string>; chunks: ReadonlySet<string>; lists: boolean } | null = null;
  private made(from?: { g: Grounds3; moved: Set<string>; chunks?: ReadonlySet<string>; lists?: boolean }): Grounds3 {
    const g = this.makeStatics(from);
    g.root.visible = !from;
    this.root.add(g.root);
    g.setNight(this.night.k);
    g.ridgeMat.color.copy(this.night.land);
    return g;
  }
  /** What's made now (the long road's soak — docs/plan/69, L2): land blocks, districts, chunks kept. */
  stats(): {
    blocks: number;
    districts: number;
    chunks: number;
    statics: number;
    trees: number;
    fills: number;
    asked: number;
    made: number;
    edits: number;
  } {
    return {
      trees:
        this.pools.reduce((a, p) => a + p.mesh.count, 0) +
        [...this.cells.values()].reduce((a, c) => a + [...c.values()].reduce((b, p) => b + p.mesh.count, 0), 0),
      fills: this.fills,
      // (the workers': asked and not back, back and not placed; the edits they're made under)
      asked: landPool()?.asked.size ?? -1,
      made: landPool()?.made.length ?? -1,
      edits: editsVersion,
      blocks: this.blocks.size,
      districts: this.districts.size,
      chunks: chunkCount(),
      statics: this.left.statics,
    };
  }
  /** Still making the rest again (god mode's edits): its steps left. */
  get remaking(): number {
    return this.next?.left ?? 0;
  }

  /** The ground's height at (x, z) (building coords: where clicks land). */
  heightAt(x: number, z: number): number {
    return heightAt(x, z);
  }
  /** The top of what's there: the water's level over its bed (plan 66), else the ground. */
  topAt(x: number, z: number): number {
    return topAt(x, z);
  }

  /** The roots of what's built and stands outside — the statics, the kart park, the districts (and those
   *  being made or going): what the view leaves out a piece at a time when out of a camera's sight
   *  (Culling.cullOutdoors, docs/plan/89-the-weight.md phase 4). */
  stillRoots(): Object3D[] {
    const out: Object3D[] = [];
    for (const s of [this.statics, this.next, this.kart, ...this.districts.values(), ...this.oldDistricts.values()])
      if (s) out.push(s.root);
    return out;
  }
  /** (plan 165) The parts in the scene and shown — their kit buildings hide what's behind them (Grounds3.occluders;
   *  Culling.layHorizon). */
  shownParts(out: Grounds3[]): Grounds3[] {
    out.length = 0;
    const take = (s: Grounds3 | null | undefined) => {
      if (s?.root.visible && s.root.parent && s.occluders.size) out.push(s);
    };
    take(this.statics);
    take(this.next);
    take(this.kart);
    for (const s of this.districts.values()) take(s);
    for (const s of this.oldDistricts.values()) take(s);
    return out;
  }
  setNight(k: number, land: Color) {
    // (the far ridges are painted: they take the hour as a tint)
    this.night.k = k;
    this.night.land.copy(land).multiplyScalar(1 + 0.4 * k);
    for (const s of [this.statics, this.next, this.kart, ...this.districts.values(), ...this.oldDistricts.values()]) {
      if (!s) continue;
      s.setNight(k);
      s.ridgeMat.color.copy(this.night.land);
    }
  }

  /** Round (x, z) (building coords: whose feet the camera's on): what's wanted,
   *  built a little at a time, shown. `target`: those feet (trees in front of them fade). */
  update(x: number, z: number, cam: Vector3, target?: Vector3) {
    this.windT.value = performance.now() / 1000;
    if (this.woods) this.treeLevels(x, z);
    // (the far land round the camera, in the Grounds' coords)
    if (this.far) {
      this.root.getWorldPosition(this.rootAt);
      this.far.update(cam.x - this.rootAt.x, cam.z - this.rootAt.z);
    }
    this.statics.tick(this.windT.value);
    this.next?.tick(this.windT.value);
    this.kart?.tick(this.windT.value);
    this.fade.a.value.copy(cam);
    this.fade.b.value.copy(this.fadeOff ? cam : (target ?? cam));
    // (Lowest: what's wanted, built and shown worked out one frame in three — the land two frames
    // behind at most, what covers it there meanwhile)
    this.turn = (this.turn + 1) % 3;
    // (…only while there's nothing to make: with land missing or steps left, every frame in its half budget —
    // one in three, a slow machine's districts took minutes, plan 91)
    const idle =
      !this.left.blocks &&
      !this.nextDistrict &&
      (this.away.rest || !this.statics.left) &&
      (this.away.kart || !this.kart?.left);
    if (this.lite && !this.boost && this.turn && !this.urgent && idle) {
      if (target) this.statics.cutAt(target.x, target.y, target.z);
      this.statics.faceCards(cam, this.halo);
      this.kart?.faceCards(cam, this.halo);
      return;
    }
    // (plan 161 phase 6: the blocks wanted worked out again only when I've moved a metre, or the reach changed)
    const L = landBounds();
    const wk = `${Math.round(x)},${Math.round(z)},${this.reach.land},${L.x0},${L.z0},${L.x1},${L.z1}`;
    const fresh = wk !== this.wantKey;
    const want: string[] = fresh ? [] : this.wantWas;
    const visit = (tier: number, x0: number, z0: number) => {
      const T = TIERS[tier];
      const mx = x0 + T.size / 2;
      const mz = z0 + T.size / 2;
      // (a block's nearest point: no land beyond the radius, nor outside the Grounds)
      const dx = Math.max(x0 - x, 0, x - (x0 + T.size));
      const dz = Math.max(z0 - z, 0, z - (z0 + T.size));
      if (Math.hypot(dx, dz) > this.reach.land) return;
      if (tier < TIERS.length - 1 && Math.hypot(mx - x, mz - z) < T.near) {
        const h = T.size / 2;
        for (const [ox, oz] of [
          [0, 0],
          [h, 0],
          [0, h],
          [h, h],
        ])
          visit(tier + 1, x0 + ox, z0 + oz);
        return;
      }
      want.push(key(tier, x0, z0));
    };
    const S = TIERS[0].size;
    // (the blocks within reach, those on the land's regions: land.ts — the land is long, docs/plan/69 L2)
    const R = this.reach.land;
    if (fresh) {
      for (let z0 = Math.floor(Math.max(L.z0, z - R) / S) * S; z0 < Math.min(L.z1, z + R); z0 += S)
        for (let x0 = Math.floor(Math.max(L.x0, x - R) / S) * S; x0 < Math.min(L.x1, x + R); x0 += S)
          if (overlapsLand(x0, z0, x0 + S, z0 + S)) visit(0, x0, z0);
      this.wantKey = wk;
      this.wantWas = want;
    }
    // build the nearest missing, a few ms a frame — nearest to where you'll be soon, going fast
    const now = performance.now();
    const dt = Math.min(0.5, Math.max(1e-3, (now - this.went.t) / 1000));
    const ease = Math.min(1, dt * 2);
    this.went.vx += ((x - this.went.x) / dt - this.went.vx) * ease;
    this.went.vz += ((z - this.went.z) / dt - this.went.vz) * ease;
    // (a jump — a teleport, the god camera's — isn't a speed)
    if (Math.hypot(x - this.went.x, z - this.went.z) > 60) this.went.vx = this.went.vz = 0;
    this.went.x = x;
    this.went.z = z;
    this.went.t = now;
    const ax = x + this.went.vx * LOOK_S;
    const az = z + this.went.vz * LOOK_S;
    const missing = want.filter((k) => !this.blocks.get(k)?.mesh || this.stale.has(k));
    missing.sort((a, b) => distTo(a, ax, az) - distTo(b, ax, az));
    const wanted = new Set(want);
    const budget = this.boost ? BOOST_MS : this.lite ? BUDGET_MS / 2 : BUDGET_MS;
    // (the land's share: all of it, but half when the road just ahead is waiting)
    const landShare = this.boost || !this.roadUrgent ? budget : budget / 2;
    const t0 = performance.now();
    let built = 0;
    // (what the workers made: put together nearest first, under the budget — one a frame at least;
    // what's not wanted now, or made under edits since laid again, dropped)
    const pool = landPool();
    if (pool?.made.length) {
      pool.made = pool.made.filter(
        (d) =>
          d.v === editsVersion &&
          d.cv === cutsVersion &&
          wanted.has(d.key) &&
          (!this.blocks.get(d.key)?.mesh || this.stale.has(d.key)),
      );
      pool.made.sort((a, b) => distTo(a.key, ax, az) - distTo(b.key, ax, az));
      // (never more waiting than this: the furthest dropped, asked again when wanted — plan 91 phase 1)
      if (pool.made.length > MADE_CAP) pool.made.length = MADE_CAP;
      // (one an edit made again — its old one shown meanwhile — a frame at most: each is new geometry the GPU takes in
      // on its first draw, several a frame on top of the frame's own were a frame missed at a publish: docs/plan/122)
      let again = 0;
      while (pool.made.length && (built === 0 || performance.now() - t0 < landShare)) {
        const d = pool.made[0];
        const remade = !!this.blocks.get(d.key)?.mesh;
        if (remade && again > 0) break;
        pool.made.shift();
        if (remade) again++;
        this.place(d);
        built++;
      }
    }
    // the nearest missing: asked of the workers — two each in hand as you go (the nearest stays the
    // nearest); behind the loading screen all of them at once (what's made is only taken between
    // frames, and a frame there is a quarter to a whole second: four each, the land came a dozen
    // blocks a frame); made here with none
    if (pool) pool.ask(missing.map(askOf), this.boost ? 1e9 : 2);
    else
      for (const k of missing) {
        if (performance.now() - t0 > landShare) break;
        this.place(blockData({ ...askOf(k), cv: cutsVersion }, editsVersion));
        built++;
      }
    this.left.blocks = 0;
    for (const k of want) if (!this.blocks.get(k)?.mesh || this.stale.has(k)) this.left.blocks++;
    // show: each wanted block, or while it isn't built what covers it
    const show = new Set<string>();
    for (const k of want) {
      if (this.blocks.get(k)?.mesh) {
        show.add(k);
        continue;
      }
      const up = this.ancestorBuilt(k);
      if (up) show.add(up);
      else for (const d of this.descendantsBuilt(k)) show.add(d);
    }
    for (const b of this.blocks.values()) {
      const on = show.has(b.key);
      if (on !== b.shown) {
        b.shown = on;
        if (b.mesh) b.mesh.visible = on;
        for (const m of b.far) m.visible = on && m.count > 0;
        this.poolsDirty = true;
      }
      // not wanted, not covering anything: gone
      if (!on && !wanted.has(b.key)) {
        freeBlock(b);
        this.blocks.delete(b.key);
        this.stale.delete(b.key);
      }
    }
    // (plan 161 phase 6: the snow mounds at the trees' feet only in the blocks within MOUND_M — a mound's 160
    // triangles under every tree to 150 m, a bump on the snow past a few dozen metres)
    let mk = "";
    const near = new Set<string>();
    if (!MOUNDS_ALL)
      for (const b of this.blocks.values())
        if (b.shown && b.tier === TIERS.length - 1) {
          const T = TIERS[b.tier];
          const dx = Math.max(b.x0 - x, 0, x - (b.x0 + T.size));
          const dz = Math.max(b.z0 - z, 0, z - (b.z0 + T.size));
          if (dx * dx + dz * dz < MOUND_M * MOUND_M) {
            mk += `${b.key};`;
            near.add(b.key);
          }
        }
    if (mk !== this.moundKey) {
      this.moundKey = mk;
      this.moundNear = near;
      this.poolsDirty = true;
    }
    if (this.poolsDirty) this.fillPools();
    if (target) this.statics.cutAt(target.x, target.y, target.z);
    // the rest of the Grounds (the ways, the buildings, the lamps…) and the districts round you, in what's left
    // of the budget (a share at least): the rest first while it's being made (the town, behind the loading
    // screen), then the districts' steps by what you'd see first — their road under you and ahead before
    // what stands by it, the nearest district's before the next's — and god mode's remade rest last
    this.parkFar(x, z);
    const s0 = performance.now();
    // (what the land left, a share at least whatever it took — a step is cheap now its road is a worker's,
    // phase 3; the dressing by the road, the buildings, the lamps are steps of a millisecond or so)
    const stepMs = this.boost ? BOOST_MS : Math.max(this.lite ? STEP_MIN_MS / 2 : STEP_MIN_MS, budget - (s0 - t0));
    const making =
      this.statics.left && !this.away.rest ? this.statics : this.kart?.left && !this.away.kart ? this.kart : null;
    while (making && performance.now() - s0 < stepMs) {
      const added = making.step();
      this.patchTouched(making);
      if (!added) break;
      this.patchAdded(added, false);
    }
    // (plan 163 phase 1: the rest's circle done — the first, or one made again and swapped in —: its buildings merged)
    if (!this.statics.left && !this.away.rest) this.mergeLater(this.statics);
    // (the districts' road pieces made by the land's workers — plan 91 phase 3: those back handed to their
    // districts, the nearest not asked yet asked, three in a worker's hand with the land's blocks at most)
    if (pool) {
      if (pool.pieces.length) {
        for (const d of pool.pieces) {
          const k = d.piece.slice(0, d.piece.indexOf("|"));
          // (the rest's ways made again: the one being made's — docs/plan/122)
          if (k === "rest") this.next?.takePiece(d);
          else this.districts.get(k)?.takePiece(d);
        }
        pool.pieces = [];
      }
      const inHand = pool.pieceInHand();
      const asks: { a: PieceAsk; d: number }[] = [];
      for (const g of this.districts.values()) {
        g.remoteOn = true;
        if (!g.left) continue;
        g.focus = { x: ax, z: az };
        for (const a of g.roadAsks(this.boost ? 1e9 : 4, inHand))
          asks.push({ a, d: Math.hypot((a.at.x0 + a.at.x1) / 2 - ax, (a.at.z0 + a.at.z1) / 2 - az) });
      }
      if (this.next?.left) {
        this.next.remoteOn = true;
        for (const a of this.next.roadAsks(this.boost ? 1e9 : 4, inHand)) asks.push({ a, d: -1 });
      }
      asks.sort((p, q) => p.d - q.d);
      pool.askPieces(
        asks.map((o) => o.a),
        this.boost ? 1e9 : 3,
      );
    } else {
      for (const g of this.districts.values()) g.remoteOn = false;
      if (this.next) this.next.remoteOn = false;
    }
    // (the districts made and freed round you, ticked: every frame)
    let district = this.districtsFrame(x, z, ax, az);
    let roadNext = Number.POSITIVE_INFINITY;
    if (!making) {
      let steps = 0;
      while (district && performance.now() - s0 < stepMs) {
        const added = district.step();
        this.patchTouched(district);
        if (!added && !district.left) this.mergeLater(district);
        if (!added) {
          // (done, or waiting on what's loading: the next one by priority)
          if (district.left) break;
          district = this.pickDistrict(ax, az);
          continue;
        }
        steps++;
        this.patchAdded(added, false);
        // (now and then: another district's step may be nearer now)
        if (steps % 8 === 0) district = this.pickDistrict(ax, az);
      }
      roadNext = this.roadNext;
      while (this.next && performance.now() - s0 < stepMs) {
        const added = this.next.step();
        this.patchTouched(this.next);
        if (!added) break;
        this.patchAdded(added, true);
      }
    }
    // urgent next frame: the land just round where you'll be, or the road's next piece near
    this.roadUrgent = roadNext < URGENT_ROAD_M;
    this.urgent = this.roadUrgent;
    if (!this.urgent)
      for (const k of missing) {
        if (distTo(k, ax, az) > URGENT_M) break;
        if (!this.blocks.get(k)?.mesh) {
          this.urgent = true;
          break;
        }
      }
    if (this.gone && --this.gone.frames <= 0) {
      this.gone.g.dispose();
      this.gone = null;
    }
    if (this.next && !this.next.left && !this.gone) {
      // (the old one hidden now, freed a little later: not in the frame the new one's first drawn)
      this.statics.root.visible = false;
      this.gone = { g: this.statics, frames: 20 };
      this.next.adopt();
      this.statics = this.next;
      this.statics.root.visible = true;
      this.next = null;
      // (a stored block's storeys: cut again in the new one)
      if (target) this.statics.cutAt(target.x, target.y, target.z);
    }
    this.left.statics = (this.away.rest ? 0 : this.statics.left) + (this.away.kart ? 0 : (this.kart?.left ?? 0));
    // (the districts by you: those further on are made as you go, not waited for — what one draws is
    // out of the rest's circle, so no nearer than that circle's edge)
    const inner = this.restCircle.r - Math.hypot(x - this.restCircle.cx, z - this.restCircle.cz);
    for (const [k, d] of this.districts) {
      const [x0, z0] = k.split(",").map(Number);
      const D = DISTRICT;
      const box = Math.hypot(Math.max(x0 - x, 0, x - x0 - D), Math.max(z0 - z, 0, z - z0 - D));
      if (Math.max(box, inner) < DISTRICT_WAIT) this.left.statics += d.left;
    }
    this.statics.faceCards(cam, this.halo);
    this.kart?.faceCards(cam, this.halo);
    for (const d of [...this.districts.values(), ...this.oldDistricts.values()]) d.faceCards(cam, this.halo);
  }
  /** (plan 163 phase 1) A district just made: its still pieces merged after the frames, a cell a job. */
  private mergeStarted = new WeakSet<Grounds3>();
  /** (plan 163 phase 5) the Blender spruces in the pools: the kinds', each cell's (its level by how near), the far
   *  blocks' (their solid) */
  private woods: WoodsKind[] | null = null;
  /** (plan 163) the far blocks' spruces as cards: their pictures drawn once the spruces are in */
  private imp: Impostors | null = null;
  private takeWoods(w: WoodsKind[]) {
    this.woods = w;
    const r = kitRenderer();
    if (IMPOSTORS && r && w.length === TREE_KINDS.pine.length)
      this.imp = bakeImpostors(
        r,
        w.map((k) => k.near),
        treeAtlas(),
        this.patch,
        this.rime,
      );
    for (const [n, i] of TREE_KINDS.pine.entries()) {
      const k = w[n];
      if (k) this.pools[i]?.setGeo(k.near);
    }
    for (const b of this.blocks.values()) for (const im of b.far) this.farCards(im);
    // (the far squares' made again: their spruces' solids, and cards once they're drawn)
    for (const c of this.farCells.values()) for (const f of c.values()) f.sig = "";
    this.poolsDirty = true;
    this.levelAt = "";
  }
  /** (plan 163) A far block's spruces (the far pool's: past 150 m every spruce was its two plain cones) as cards, each
   *  its own kind's, once they're drawn. */
  private farCards(im: InstancedMesh) {
    const kind = im.userData.kind as Float32Array | undefined;
    if (!this.imp || !kind || im.userData.card) return;
    im.geometry = this.imp.card(kind);
    im.material = this.imp.mat;
    im.customDepthMaterial = undefined;
    im.userData.card = true;
    im.boundingSphere = null;
  }
  private levelAt = "";
  /** (plan 163 phase 5) each cell's spruces near (within WOODS_NEAR of its nearest point) or mid — worked out again
   *  when I've moved a few metres or the cells changed */
  private treeLevels(x: number, z: number) {
    const w = this.woods;
    if (!w) return;
    const key = `${Math.round(x / 4)},${Math.round(z / 4)},${this.cells.size},${this.fills}`;
    if (key === this.levelAt) return;
    this.levelAt = key;
    for (const [ck, pools] of this.cells) {
      const comma = ck.indexOf(",");
      // (a square of cells — a kind's few trees: plan 164 phase 9 — is "S" and its own corner)
      const sq = ck[0] === "S";
      const size = sq ? TREE_CELL * TREE_SPARSE_CELLS : TREE_CELL;
      const x0 = Number(ck.slice(sq ? 1 : 0, comma)) * size;
      const z0 = Number(ck.slice(comma + 1)) * size;
      const dx = Math.max(x0 - x, 0, x - (x0 + size));
      const dz = Math.max(z0 - z, 0, z - (z0 + size));
      const near = Math.hypot(dx, dz) < WOODS_NEAR;
      for (const [n, i] of TREE_KINDS.pine.entries()) {
        const k = w[n];
        const p = pools.get(i);
        if (k && p) p.setGeo(near ? k.near : k.mid);
      }
    }
  }
  private mergeLater(d: Grounds3) {
    if (this.mergeStarted.has(d)) return;
    this.mergeStarted.add(d);
    const s = d.mergeSteps();
    if (s?.cells) afterFrameSteps(() => s.step(), 1.5, "grounds:merge");
  }
  /** What a step added: its materials patched (the outdoors' light, the snow), made ready. */
  /** A Grounds' step done: what it made again in place (its kit cells) patched as what's new is — its materials,
   *  not its layers (prepare would hide the whole cell while its shaders compile: plan 111). */
  private patchTouched(g: { touched: Object3D[] }) {
    if (!g.touched.length) return;
    for (const o of g.touched.splice(0))
      o.traverse((c) => {
        const m = (c as Mesh).material;
        for (const x of Array.isArray(m) ? m : m ? [m] : [])
          if (
            (x instanceof MeshLambertMaterial || x instanceof MeshStandardMaterial) &&
            !this.patched.has(x) &&
            // (one with a look of its own — the buildings' glass, plan 111: the patch would take its hook's place)
            !x.userData.ownLook
          ) {
            this.patched.add(x);
            this.patch(x);
          }
      });
  }
  private patchAdded(added: Object3D[], remade: boolean) {
    for (const o of added) {
      o.traverse((c) => {
        const m = (c as Mesh).material;
        // (the ice too: unpatched, it stayed as bright as day after dark)
        for (const x of Array.isArray(m) ? m : m ? [m] : [])
          if (
            (x instanceof MeshLambertMaterial || x instanceof MeshStandardMaterial) &&
            !this.patched.has(x) &&
            // (one with a look of its own — the buildings' glass, plan 111: the patch would take its hook's place)
            !x.userData.ownLook
          ) {
            this.patched.add(x);
            this.patch(x);
          }
        // (made again: its bounds worked out now, not all of them the frame it's swapped in — its box too, the
        // still matrices' (lazy-matrices.ts): ~13 ms of the swap's frame, docs/plan/122)
        if (remade && c instanceof Mesh) {
          if (c instanceof InstancedMesh) c.boundingSphere ?? c.computeBoundingSphere();
          else {
            c.geometry.boundingSphere ?? c.geometry.computeBoundingSphere();
            c.geometry.boundingBox ?? c.geometry.computeBoundingBox();
          }
        }
      });
      this.prepare?.(o);
    }
  }
  /** The town and the Kart Park parked when you've been far a while (`AWAY_MS` past DISTRICT_GONE of them; at
   *  once where nothing's made yet — entering out on the long road), made again when you're within DISTRICT_R. */
  private parkFar(x: number, z: number) {
    const now = performance.now();
    const c = this.restCircle;
    const restD = Math.hypot(x - c.cx, z - c.cz) - c.r;
    const kartD = Math.hypot(x - KART_PARK.x, z - KART_PARK.z) - KART_R;
    const first = !this.away.seen;
    this.away.seen = true;
    // the rest
    if (this.away.rest) {
      if (restD < this.reach.districts) this.away.rest = false;
    } else if (restD > this.reach.gone || (first && restD > this.reach.districts)) {
      this.away.restOut ||= now;
      // (not while god mode's remaking it: that one's swapped in first)
      if ((first || now - this.away.restOut > AWAY_MS) && !this.next) {
        this.statics.dispose();
        this.statics = this.made();
        this.away.rest = true;
      }
    } else this.away.restOut = 0;
    // the Kart Park
    if (!this.kart || !this.makeKart) return;
    if (this.away.kart) {
      if (kartD < this.reach.districts) this.away.kart = false;
    } else if (kartD > this.reach.gone || (first && kartD > this.reach.districts)) {
      this.away.kartOut ||= now;
      if (first || now - this.away.kartOut > AWAY_MS) {
        this.kart.dispose();
        this.kart.root.removeFromParent();
        this.kart = this.makeKart();
        this.root.add(this.kart.root);
        this.kart.setNight(this.night.k);
        this.away.kart = true;
      }
    } else this.away.kartOut = 0;
  }
  /** the district `districtsFrame` picked last, and its next step's priority (`Grounds3.nextKey`) */
  private nextDistrict: Grounds3 | null = null;
  private roadNext = Number.POSITIVE_INFINITY;
  /** The districts round (x, z): those wanted made, those far freed; the one whose next step comes first
   *  (its road nearest where you'll be, `ax, az`) — null when none is left to make. */
  private districtsFrame(x: number, z: number, ax: number, az: number): Grounds3 | null {
    const D = DISTRICT;
    const c = this.restCircle;
    const L = landBounds();
    for (
      let z0 = Math.floor(Math.max(L.z0, z - this.reach.districts) / D) * D;
      z0 < Math.min(L.z1, z + this.reach.districts);
      z0 += D
    )
      for (
        let x0 = Math.floor(Math.max(L.x0, x - this.reach.districts) / D) * D;
        x0 < Math.min(L.x1, x + this.reach.districts);
        x0 += D
      ) {
        const k = `${x0},${z0}`;
        if (this.districts.has(k)) continue;
        // (its nearest point within reach, on the land, not all of it in the rest's circle)
        if (Math.hypot(Math.max(x0 - x, 0, x - x0 - D), Math.max(z0 - z, 0, z - z0 - D)) > this.reach.districts)
          continue;
        if (!overlapsLand(x0, z0, x0 + D, z0 + D)) continue;
        const far = Math.max(
          ...[
            [x0, z0],
            [x0 + D, z0],
            [x0, z0 + D],
            [x0 + D, z0 + D],
          ].map(([px, pz]) => Math.hypot(px - c.cx, pz - c.cz)),
        );
        if (far < c.r) continue;
        const g = this.makeDistrict({ x0, z0, x1: x0 + D, z1: z0 + D });
        // (hidden while the one it replaces is shown)
        g.root.visible = !this.oldDistricts.has(k);
        g.remoteOn = !!landPool();
        g.setNight(this.night.k);
        this.root.add(g.root);
        this.districts.set(k, g);
      }
    for (const [k, g] of this.districts) {
      const [x0, z0] = k.split(",").map(Number);
      const d = Math.hypot(Math.max(x0 - x, 0, x - x0 - D), Math.max(z0 - z, 0, z - z0 - D));
      if (d > this.reach.gone) {
        g.dispose();
        this.districts.delete(k);
        continue;
      }
      g.tick(this.windT.value);
      const was = this.oldDistricts.get(k);
      if (was && !g.left) {
        g.root.visible = true;
        was.dispose();
        this.oldDistricts.delete(k);
      }
    }
    // (one as it was with no new one wanted there: gone)
    for (const [k, g] of this.oldDistricts) {
      if (this.districts.has(k)) g.tick(this.windT.value);
      else {
        g.dispose();
        this.oldDistricts.delete(k);
      }
    }
    return this.pickDistrict(ax, az);
  }
  /** Of the districts left to make, the one whose next step comes first from where you'll be (`ax, az`). */
  private pickDistrict(ax: number, az: number): Grounds3 | null {
    let next: Grounds3 | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const g of this.districts.values()) {
      if (!g.left) continue;
      g.focus = { x: ax, z: az };
      const k = g.nextKey();
      if (k < best) {
        best = k;
        next = g;
      }
    }
    this.nextDistrict = next;
    // (the road's next piece's metres from where you'll be: group 0's)
    this.roadNext = best < 1e6 ? best : Number.POSITIVE_INFINITY;
    return next;
  }

  private ancestorBuilt(k: string): string | null {
    let [t, x0, z0] = parse(k);
    while (t > 0) {
      t--;
      const S = TIERS[t].size;
      x0 = Math.floor(x0 / S) * S;
      z0 = Math.floor(z0 / S) * S;
      const a = key(t, x0, z0);
      if (this.blocks.get(a)?.mesh) return a;
    }
    return null;
  }
  private descendantsBuilt(k: string): string[] {
    const [t, x0, z0] = parse(k);
    if (t >= TIERS.length - 1) return [];
    const out: string[] = [];
    const h = TIERS[t].size / 2;
    for (const [ox, oz] of [
      [0, 0],
      [h, 0],
      [0, h],
      [h, h],
    ]) {
      const c = key(t + 1, x0 + ox, z0 + oz);
      if (this.blocks.get(c)?.mesh) out.push(c);
      else out.push(...this.descendantsBuilt(c));
    }
    return out;
  }

  // ── a block of land: its mesh and its trees ──
  /** A block's data made a mesh (the ground floor's own tiles left out: its floor is drawn there),
   *  its trees kept for the pools; in the place of one made before. */
  private place(d: BlockData) {
    const k = d.key;
    const [tier, x0, z0] = parse(k);
    const { size, step } = TIERS[tier];
    const n = size / step;
    const idx: number[] = [];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        if (this.covered(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step)) continue;
        const p = j * (n + 1) + i;
        idx.push(p, p + n + 1, p + 1, p + 1, p + n + 1, p + n + 2);
      }
    for (const v of d.skirt) idx.push(v);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(d.pos, 3));
    g.setAttribute("color", new BufferAttribute(d.col, 3));
    g.setAttribute("uv", new BufferAttribute(d.uv, 2));
    g.setAttribute("wxLand", new BufferAttribute(d.around, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // (a skirt is two-faced: its feet's normals summed to nothing — NaN in the
    // light, and after dark the bloom spread it over the whole frame. They
    // take the normal of the land above them.)
    const nrm = g.getAttribute("normal");
    for (let u = 0; u < d.under.length; u += 2) {
      const p = d.under[u + 1];
      nrm.setXYZ(d.under[u], nrm.getX(p), nrm.getY(p), nrm.getZ(p));
    }
    const mesh = new Mesh(g, this.landMat);
    mesh.position.set(x0, 0, z0);
    mesh.receiveShadow = tier === TIERS.length - 1;
    mesh.visible = false;
    this.root.add(mesh);
    // (made again: in the old one's place, shown as it was)
    const old = this.blocks.get(k);
    this.stale.delete(k);
    if (old) {
      freeBlock(old);
      mesh.visible = old.shown;
    }
    const blk: Block = {
      key: k,
      tier,
      x0,
      z0,
      mesh,
      trees: new Map(),
      far: [],
      farTrees: [],
      farV: ++this.farSeq,
      shown: old?.shown ?? false,
    };
    for (const t of d.trees)
      if (tier === TIERS.length - 1) blk.trees.set(t.pool, t.m);
      else if (FAR_TREE_CELLS) {
        if (t.m.length)
          blk.farTrees.push({ pool: t.pool, m: t.m, kind: t.kind?.length === t.m.length / 16 ? t.kind : undefined });
      } else {
        const pool = this.pools[t.pool].mesh;
        // (past 150 m the life look's trees without their cards — their solid parts and lumps: a card's
        // cut-out there is a few pixels and costs the frame; plan 73 phase 11)
        const far = (pool.geometry.userData.shadow as BufferGeometry | undefined) ?? pool.geometry;
        const im = snowShadow(new InstancedMesh(far, pool.material, 0));
        if (pool.customDepthMaterial && far === pool.geometry) im.customDepthMaterial = pool.customDepthMaterial;
        im.instanceMatrix = new InstancedBufferAttribute(t.m, 16);
        im.userData.pool = t.pool;
        im.count = t.m.length / 16;
        if (t.kind?.length === im.count) {
          im.userData.kind = t.kind;
          this.farCards(im);
        }
        im.visible = mesh.visible && im.count > 0;
        this.root.add(im);
        blk.far.push(im);
      }
    this.blocks.set(k, blk);
    this.poolsDirty = true;
  }

  // the pools hold the trees of the blocks shown
  private fills = 0;
  /** (plan 164 phase 6) the far blocks' trees by square: its key → a kind's mesh, and which blocks' it holds */
  private farCells = new Map<string, Map<number, { im: InstancedMesh; sig: string }>>();
  private farSeq = 0;
  // The far squares hold the trees of the far blocks shown: one whose blocks changed is made again whole (a few
  // hundred KB, when a block comes, goes or splits — every ~64 m walked).
  private fillFar() {
    const want = new Map<string, Map<number, Block[]>>();
    for (const b of this.blocks.values()) {
      if (!b.shown || !b.farTrees.length) continue;
      const ck = `${Math.floor(b.x0 / FAR_TREE_CELL)},${Math.floor(b.z0 / FAR_TREE_CELL)}`;
      let c = want.get(ck);
      if (!c) {
        c = new Map();
        want.set(ck, c);
      }
      for (const t of b.farTrees) {
        const l = c.get(t.pool);
        if (l) l.push(b);
        else c.set(t.pool, [b]);
      }
    }
    const free = (f: { im: InstancedMesh }) => {
      if (f.im.userData.card) f.im.geometry.dispose();
      f.im.dispose();
      f.im.removeFromParent();
    };
    for (const [ck, c] of this.farCells) {
      const w = want.get(ck);
      for (const [i, f] of c)
        if (!w?.has(i)) {
          free(f);
          c.delete(i);
        }
      if (!c.size) this.farCells.delete(ck);
    }
    for (const [ck, w] of want) {
      let c = this.farCells.get(ck);
      if (!c) {
        c = new Map();
        this.farCells.set(ck, c);
      }
      for (const [i, blocks] of w) {
        const sig = blocks.map((b) => `${b.key}@${b.farV}`).join(" ");
        const was = c.get(i);
        if (was?.sig === sig) continue;
        const runs = blocks.map((b) => b.farTrees.find((t) => t.pool === i) as Block["farTrees"][number]);
        let n = 0;
        for (const r of runs) n += r.m.length;
        const m = new Float32Array(n);
        // (cards: where every block's spruces have their kinds, and their pictures are drawn)
        const cards = !!this.imp && runs.every((r) => r.kind);
        const kind = cards ? new Float32Array(n / 16) : null;
        let at = 0;
        for (const r of runs) {
          m.set(r.m, at);
          kind?.set(r.kind as Float32Array, at / 16);
          at += r.m.length;
        }
        const pool = this.pools[i].mesh;
        // (past 150 m the life look's trees without their cards — their solid parts and lumps: a card's
        // cut-out there is a few pixels and costs the frame; plan 73 phase 11)
        const far = (pool.geometry.userData.shadow as BufferGeometry | undefined) ?? pool.geometry;
        const im = snowShadow(new InstancedMesh(far, pool.material, 0));
        if (pool.customDepthMaterial && far === pool.geometry) im.customDepthMaterial = pool.customDepthMaterial;
        im.instanceMatrix = new InstancedBufferAttribute(m, 16);
        im.userData.pool = i;
        im.count = n / 16;
        if (kind) {
          im.userData.kind = kind;
          this.farCards(im);
        }
        this.root.add(im);
        if (was) free(was);
        c.set(i, { im, sig });
      }
    }
  }
  private fillPools() {
    this.poolsDirty = false;
    this.fills++;
    if (FAR_TREE_CELLS) this.fillFar();
    // (each pool told the blocks shown now: only those come or gone uploaded — the whole of them
    // again each time a block came or went was ~5 MB a frame at speed on the long road)
    if (!TREE_CELLS) {
      for (const [i, pool] of this.pools.entries()) {
        const shown = new Map<string, Float32Array>();
        for (const b of this.blocks.values())
          if (b.shown && (i !== TREE_KINDS.mound || MOUNDS_ALL || this.moundNear.has(b.key))) {
            const t = b.trees.get(i);
            if (t) shown.set(b.key, t);
          }
        pool.show(shown);
      }
      return;
    }
    // (plan 161 phase 6: a pool a kind in each TREE_CELL square, culled with the view — one pool a kind drew every
    // tree to 150 m round me, three in four of them behind the camera or off to the side)
    const want = new Map<string, Map<number, Map<string, Float32Array>>>();
    // (plan 164 phase 9: how many of each kind a square of cells holds — few: the square's one pool)
    const SQ = TREE_CELL * TREE_SPARSE_CELLS;
    const few = new Map<string, number>();
    if (TREE_SPARSE)
      for (const b of this.blocks.values()) {
        if (!b.shown || !b.trees.size) continue;
        const sk = `S${Math.floor(b.x0 / SQ)},${Math.floor(b.z0 / SQ)}`;
        for (const [i, t] of b.trees) {
          if (i === TREE_KINDS.mound && !MOUNDS_ALL && !this.moundNear.has(b.key)) continue;
          const k = `${sk}:${i}`;
          few.set(k, (few.get(k) ?? 0) + t.length / 16);
        }
      }
    for (const b of this.blocks.values()) {
      if (!b.shown || !b.trees.size) continue;
      const cell = `${Math.floor(b.x0 / TREE_CELL)},${Math.floor(b.z0 / TREE_CELL)}`;
      const sk = `S${Math.floor(b.x0 / SQ)},${Math.floor(b.z0 / SQ)}`;
      for (const [i, t] of b.trees) {
        if (i === TREE_KINDS.mound && !MOUNDS_ALL && !this.moundNear.has(b.key)) continue;
        const ck = (few.get(`${sk}:${i}`) ?? Infinity) <= TREE_SPARSE ? sk : cell;
        let c = want.get(ck);
        if (!c) {
          c = new Map();
          want.set(ck, c);
        }
        let k = c.get(i);
        if (!k) {
          k = new Map();
          c.set(i, k);
        }
        k.set(b.key, t);
      }
    }
    const none = new Map<string, Float32Array>();
    for (const [ck, pools] of this.cells) {
      const c = want.get(ck);
      let any = false;
      for (const [i, p] of pools) {
        p.show(c?.get(i) ?? none);
        if (p.mesh.count) any = true;
      }
      if (!any && !c) {
        for (const p of pools.values()) p.dispose();
        this.cells.delete(ck);
      }
    }
    for (const [ck, c] of want) {
      let pools = this.cells.get(ck);
      if (!pools) {
        pools = new Map();
        this.cells.set(ck, pools);
      }
      for (const [i, m] of c) {
        let p = pools.get(i);
        if (!p) {
          const kind = this.pools[i];
          p = new Pool(kind.mesh.geometry, kind.mesh.material as Material, false, true);
          p.mesh.layers.mask = kind.mesh.layers.mask;
          pools.set(i, p);
          this.root.add(p.mesh);
        }
        p.show(m);
      }
    }
  }
  /** (plan 161 phase 6) the trees' pools by cell: its key → a pool a kind */
  private cells = new Map<string, Map<number, Pool>>();
  dispose() {
    this.offChanged();
    this.disposed = true;
    this.next?.dispose();
    this.gone?.g.dispose();
    for (const b of this.blocks.values()) freeBlock(b);
    for (const p of this.pools) p.dispose();
    for (const c of this.cells.values()) for (const p of c.values()) p.dispose();
    for (const c of this.farCells.values())
      for (const f of c.values()) {
        f.im.dispose();
        f.im.removeFromParent();
      }
    this.imp?.dispose();
    this.landMat.dispose();
    this.snowTex.dispose();
    this.statics.dispose();
    this.kart?.dispose();
    for (const d of [...this.districts.values(), ...this.oldDistricts.values()]) d.dispose();
    this.far?.dispose();
    for (const d of this.shared.disp) d.dispose();
    this.root.removeFromParent();
  }
}

// One kind of tree, instanced. Each block's trees a run of its instances: a block shown is put on the
// end, one gone blanked (a scale of nothing) — only those runs uploaded — and all of them packed
// again once a quarter's blank. (`set`: all of them at once — the shadow's casters, a few.)
class Pool {
  mesh: InstancedMesh;
  private cap = 0;
  /** the runs: a block's key → where its instances start, its matrices */
  private runs = new Map<string, { at: number; m: Float32Array }>();
  private end = 0;
  private blank = 0;
  constructor(
    private geo: BufferGeometry,
    private mat: Material,
    cast: boolean,
    /** (plan 161 phase 6) a cell's: its geometry the kind's (not freed with it), culled with the view by its trees' box */
    private cell = false,
  ) {
    this.mesh = this.make(cell ? 16 : 256);
    this.mesh.castShadow = cast;
  }
  /** (a cell's) its bounding sphere round its trees: each one's foot, out by its own size */
  private bound() {
    if (!this.cell) return;
    this.geo.boundingSphere ?? this.geo.computeBoundingSphere();
    const gs = this.geo.boundingSphere as Sphere;
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    let z1 = -Infinity;
    for (const { m } of this.runs.values())
      for (let i = 0; i < m.length; i += 16) {
        // (each tree's own scale: its widest axis)
        const sc = Math.max(
          Math.hypot(m[i], m[i + 1], m[i + 2]),
          Math.hypot(m[i + 4], m[i + 5], m[i + 6]),
          Math.hypot(m[i + 8], m[i + 9], m[i + 10]),
        );
        const r = gs.radius * sc;
        const cx = m[i + 12] + gs.center.x * sc;
        const cy = m[i + 13] + gs.center.y * sc;
        const cz = m[i + 14] + gs.center.z * sc;
        if (cx - r < x0) x0 = cx - r;
        if (cy - r < y0) y0 = cy - r;
        if (cz - r < z0) z0 = cz - r;
        if (cx + r > x1) x1 = cx + r;
        if (cy + r > y1) y1 = cy + r;
        if (cz + r > z1) z1 = cz + r;
      }
    this.mesh.boundingSphere ??= new Sphere();
    const s = this.mesh.boundingSphere;
    // (plan 165: and their box — what's behind a building is told by it, Culling.occludeLand: the sphere round a
    // 64 m cell of trees stands 45 m over them)
    this.mesh.boundingBox ??= new Box3();
    if (x0 > x1) {
      s.set(new Vector3(), 0);
      this.mesh.boundingBox.makeEmpty();
    } else {
      s.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      s.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
      this.mesh.boundingBox.min.set(x0, y0, z0);
      this.mesh.boundingBox.max.set(x1, y1, z1);
    }
  }
  /** (plan 163 phase 5) drawn with another model of its kind (a Blender spruce, its near or mid level) */
  setGeo(g: BufferGeometry) {
    if (this.geo === g) return;
    this.geo = g;
    this.mesh.geometry = g;
    this.bound();
  }
  private make(cap: number): InstancedMesh {
    this.cap = cap;
    const m = snowShadow(new InstancedMesh(this.geo, this.mat, cap));
    // (the life look's woods: their cards cut out of their shadows too)
    if (lifeDress.out && (this.mat as { alphaTest?: number }).alphaTest && this.geo.userData.cards)
      m.customDepthMaterial = lifeTreeDepth();
    m.instanceMatrix.setUsage(StaticDrawUsage as unknown as typeof DynamicDrawUsage);
    m.count = 0;
    m.visible = false;
    m.frustumCulled = this.cell;
    return m;
  }
  private grow(n: number) {
    const old = this.mesh;
    const next = this.make(Math.ceil(n * 1.3));
    next.castShadow = old.castShadow;
    next.layers.mask = old.layers.mask;
    old.parent?.add(next);
    old.removeFromParent();
    old.dispose();
    this.mesh = next;
  }
  /** These blocks' trees shown (their key → matrices), the rest not. */
  show(want: Map<string, Float32Array>) {
    const attr = this.mesh.instanceMatrix;
    let changed = false;
    for (const [k, r] of this.runs)
      if (want.get(k) !== r.m) {
        (attr.array as Float32Array).fill(0, r.at, r.at + r.m.length);
        attr.addUpdateRange(r.at, r.m.length);
        this.blank += r.m.length;
        this.runs.delete(k);
        changed = true;
      }
    let add = 0;
    for (const [k, m] of want) if (!this.runs.has(k)) add += m.length;
    if (!changed && !add) return;
    const live = this.end - this.blank;
    if (this.blank > live / 3 || (this.end + add) / 16 > this.cap) {
      // (packed again, all of it uploaded: a quarter blank, or no room on the end)
      const n = (live + add) / 16;
      if (n > this.cap) this.grow(n);
      const a = this.mesh.instanceMatrix.array as Float32Array;
      let o = 0;
      this.runs.clear();
      for (const [k, m] of want) {
        a.set(m, o);
        this.runs.set(k, { at: o, m });
        o += m.length;
      }
      this.end = o;
      this.blank = 0;
      this.mesh.instanceMatrix.clearUpdateRanges();
    } else {
      const a = attr.array as Float32Array;
      const from = this.end;
      for (const [k, m] of want)
        if (!this.runs.has(k)) {
          a.set(m, this.end);
          this.runs.set(k, { at: this.end, m });
          this.end += m.length;
        }
      if (this.end > from) attr.addUpdateRange(from, this.end - from);
    }
    this.mesh.count = this.end / 16;
    // (plan 161 phase 6: none of it here, not drawn — an empty pool was still a draw and its uniforms)
    this.mesh.visible = this.mesh.count > 0;
    this.bound();
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  /** All of them, these. */
  set(parts: Float32Array[]) {
    const n = parts.reduce((a, p) => a + p.length / 16, 0);
    if (n > this.cap) this.grow(n);
    const arr = this.mesh.instanceMatrix.array as Float32Array;
    let o = 0;
    for (const p of parts) {
      arr.set(p, o);
      o += p.length;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.mesh.dispose();
    this.mesh.removeFromParent();
    if (!this.cell) this.geo.dispose();
  }
}

/** A block's land and its own trees freed (the pools' geometry is theirs). */
function freeBlock(b: Block) {
  b.mesh?.geometry.dispose();
  b.mesh?.removeFromParent();
  for (const m of b.far) {
    // (a card's geometry is its block's own: its instances' kinds)
    if (m.userData.card) m.geometry.dispose();
    m.dispose();
    m.removeFromParent();
  }
}
const key = (t: number, x0: number, z0: number) => `${t}:${x0}:${z0}`;
const parse = (k: string) => k.split(":").map(Number) as [number, number, number];
/** What block `k` is, to make. */
function askOf(k: string) {
  const [t, x0, z0] = parse(k);
  return { key: k, x0, z0, size: TIERS[t].size, step: TIERS[t].step, near: t === TIERS.length - 1 };
}
function distTo(k: string, x: number, z: number): number {
  const [t, x0, z0] = parse(k);
  const s = TIERS[t].size;
  return Math.hypot(x0 + s / 2 - x, z0 + s / 2 - z);
}

/** What of god mode's edits the rest of the Grounds is made from: the ways, the buildings, the
 *  things and the bridges (docs/plan/109: drawn with the ways) as listed, and the land's heights under them (the
 *  paint and the trees are the land's own, the blocks'). */
function staticsOf() {
  const e = editsNow();
  return {
    // (plan 143: and the bus lines' stops — a shelter stands by each)
    lists: JSON.stringify([e.ways ?? null, e.buildings ?? null, e.things ?? null, e.bridges ?? null, busLinesOf(e)]),
    height: e.height ?? {},
  };
}
/** Did the land's heights change under anything the rest draws (a way, a building, a lamp, a
 *  thing in the street, a snow pole: each stands on it)? The ways it moved under, and whether
 *  it moved under anything else. A hill in the woods: none, no. */
function movedUnder(was: Record<string, string>, now: Record<string, string>): { ways: Set<string>; other: boolean } {
  const ways = new Set<string>();
  const N = CHUNK * 2 + 1;
  const grids = new Map<string, [Int16Array | null, Int16Array | null]>();
  for (const k of new Set([...Object.keys(was), ...Object.keys(now)]))
    if (was[k] !== now[k])
      grids.set(k, [was[k] ? decodeHeights(was[k], N * N) : null, now[k] ? decodeHeights(now[k], N * N) : null]);
  if (!grids.size) return { ways, other: false };
  // (where the changed chunks are, all of them in one box: anything outside it didn't move — asked of every way's
  // every sample and more, a published hill was ~a long task between frames — plan 121's specs)
  let bx0 = Number.POSITIVE_INFINITY;
  let bz0 = Number.POSITIVE_INFINITY;
  let bx1 = Number.NEGATIVE_INFINITY;
  let bz1 = Number.NEGATIVE_INFINITY;
  for (const k of grids.keys()) {
    const [cx, cz] = k.split(",").map(Number);
    bx0 = Math.min(bx0, cx * CHUNK);
    bz0 = Math.min(bz0, cz * CHUNK);
    bx1 = Math.max(bx1, (cx + 1) * CHUNK);
    bz1 = Math.max(bz1, (cz + 1) * CHUNK);
  }
  const outside = (x0: number, z0: number, x1: number, z1: number) => x1 < bx0 || x0 > bx1 || z1 < bz0 || z0 > bz1;
  // (the lift's nearest sample, every half metre: changed by more than a centimetre)
  const moved = (x: number, z: number) => {
    if (x < bx0 || x > bx1 || z < bz0 || z > bz1) return false;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    const g = grids.get(`${cx},${cz}`);
    if (!g) return false;
    const n = Math.round((z - cz * CHUNK) * 2) * N + Math.round((x - cx * CHUNK) * 2);
    return Math.abs((g[0]?.[n] ?? 0) - (g[1]?.[n] ?? 0)) > 1;
  };
  const round = (x: number, z: number, r: number) =>
    moved(x, z) || moved(x + r, z) || moved(x - r, z) || moved(x, z + r) || moved(x, z - r);
  const plot = (b: (typeof BUILDINGS)[number]) => {
    if (outside(b.x0 - 2, b.z0 - 2, b.x1 + 2, b.z1 + 2)) return false;
    for (let z = b.z0 - 2; z <= b.z1 + 2; z += 2)
      for (let x = b.x0 - 2; x <= b.x1 + 2; x += 2) if (moved(x, z)) return true;
    return false;
  };
  for (const w of WAYS) {
    // (a way whose line's box is off the changed chunks' by more than its half width: not moved)
    const r = w.w / 2 + w.pave + 1;
    let x0 = Number.POSITIVE_INFINITY;
    let z0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let z1 = Number.NEGATIVE_INFINITY;
    for (const [x, z] of w.line) {
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    if (outside(x0 - r, z0 - r, x1 + r, z1 + r)) continue;
    if (w.line.some(([x, z]) => round(x, z, r))) ways.add(w.key);
  }
  return {
    ways,
    other: BUILDINGS.some(plot) || [...LAMPS, ...STREET, ...SNOW_POLES].some((t) => round(t.x, t.z, 1.5)),
  };
}

function boxOf(b: (typeof BUILDINGS)[number]) {
  const y = terrainAt((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  const h =
    b.kind === "block"
      ? b.floors * 3.5 + 0.7
      : b.kind === "house"
        ? 9
        : b.kind === "church"
          ? 12
          : b.kind === "gas" || b.kind === "shelter" || b.kind === "gatehouse"
            ? 3.2
            : b.kind === "boathouse" || b.kind === "shed"
              ? 5.5
              : b.floors * 3.8 + 1.1;
  // (and under its roof: what's inside is out of the weather — its pitched roof's eaves lower)
  const eaves =
    b.kind === "house" ? 5 : b.kind === "church" ? 7 : b.kind === "boathouse" || b.kind === "shed" ? 3.2 : h - 0.4;
  return { x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, top: y + h, eaves: y + eaves };
}
