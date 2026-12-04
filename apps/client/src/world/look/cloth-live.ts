// Plan 135 phase 0 — a garment's cloth simulated live on Jolt (the test): its proxy (sew.py write_cloth:
// NAME.cloth.json — ~1.8k points, faces, the skin's weights, how far each may swing off its skinned place) made a
// Jolt soft body with skinned constraints — each point skinned every frame and kept within its swing of that place,
// a back stop keeping it out of the body — in a Jolt system of its own; the drawn garment rides on the proxy (each
// drawn point on a proxy triangle: its barycentric place and its distance off it), the skinned one hidden.
import type { JoltModule } from "@yutopia/shared/physics";
import {
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  DoubleSide,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  type SkinnedMesh,
  Vector3,
} from "three";

type J = JoltModule;
// biome-ignore lint/suspicious/noExplicitAny: a Jolt class's instance
type I<K extends keyof J> = J[K] extends abstract new (...a: any[]) => infer R ? R : never;

interface ClothFile {
  joints: string[];
  v: number[];
  f: number[];
  w: number[][];
  swing: number[];
  back: number | number[];
  /** a sleeve's points (1) */
  slv?: number[];
  /** (the garment's own cloth: sew.py's spec `phys`) */
  phys?: Partial<Phys>;
  /** how thick what's worn under it is (an outer's: the top's), its capsules that much fuller */
  under?: number;
}

/** a cloth's physics: its edges', shear's and bend's compliance (lower: stiffer), bend by distance or by the faces'
 *  angle, linear damping, the solver's iterations, its swing scaled */
interface Phys {
  edge: number;
  shear: number;
  bend: number;
  dihedral: number;
  damp: number;
  iter: number;
  swing: number;
  mass: number;
}
const PHYS: Phys = { edge: 1e-6, shear: 1e-5, bend: 2e-3, dihedral: 0, damp: 0.3, iter: 6, swing: 1, mass: 1 };

/** the body's capsules the cloth lies on: from a bone's joint to the next one's */
const CAPSULES: [string, string][] = [
  ["hips", "spine"],
  ["spine", "chest"],
  ["chest", "neck"],
  ["shoulderL", "elbowL"],
  ["elbowL", "wristL"],
  ["shoulderR", "elbowR"],
  ["elbowR", "wristR"],
  // (and the legs: a dress's skirt went through the thighs in a run and kneeling, and read as torn)
  ["thighL", "kneeL"],
  ["kneeL", "ankleL"],
  ["thighR", "kneeR"],
  ["kneeR", "ankleR"],
];

const _m = new Matrix4();
const _inv = new Matrix4();
const _y = new Vector3(0, 1, 0);

export class LiveCloth {
  readonly mesh: Mesh;
  private J: J;
  private jolt: I<"JoltInterface">;
  private body: I<"Body">;
  private motion: I<"SoftBodyMotionProperties">;
  private joints: I<"ArrayMat44">;
  private bones: number[];
  private root: I<"RMat44">;
  private n: number;
  private tri: Uint32Array;
  private P: Float32Array;
  // the drawn garment on the proxy: its triangle, barycentric (2), distance off it
  private eT: Uint32Array;
  private eB: Float32Array;
  private pos: BufferAttribute;
  private N: Float32Array;
  private proxyPos: BufferAttribute | null = null;
  private bandNb: number[][] | null = null;
  private bandIdx: Uint32Array | null = null;
  private tmp: Float32Array | null = null;
  private under = 0;
  private eR: Float32Array = new Float32Array(0);
  private pnb: { at: Uint32Array; to: Uint32Array } | null = null;
  private ntmp: Float32Array | null = null;
  // (the displacement mode: the drawn garment skinned on the GPU, moved by the cloth's own motion)
  private disp: BufferAttribute | null = null;
  private P0: Float32Array = new Float32Array(0);
  private wJ: Uint8Array = new Uint8Array(0);
  private wW: Float32Array = new Float32Array(0);
  private jm: Matrix4[] = [];
  private S: Float32Array | null = null;
  private NS: Float32Array | null = null;
  private srcGeo: BufferGeometry | null = null;
  // (each drawn point's share of the cloth's motion: by how far its proxy may swing — none where it's worn)
  private dK: Float32Array = new Float32Array(0);
  private moving: Uint32Array | null = null;
  private D: Float32Array | null = null;
  private Dtmp: Float32Array | null = null;

  private acc = 0;
  /** (plan 161) a soft body's vertex in Jolt's memory, in floats (its points read from there) */
  private vStride = 0;
  /** (plan 161) whether the garment was culled before its cloth (given back on dispose) */
  private srcCulled = true;
  /** the last step's cost (ms) */
  ms = 0;

  // (each capsule held to one bone: its two ends in that bone's rest frame)
  private caps: {
    id: I<"BodyID">;
    bone: number;
    la: Vector3;
    lb: Vector3;
    r: number;
    kind: "arm" | "torso" | "";
    /** (round 15) an arm's, pressed to the body: out of the system; and whether that changed this frame */
    off?: boolean;
    moved?: boolean;
  }[] = [];
  private capMeshes: Mesh[] = [];

  private phys: Phys;
  /** its own solver iterations (the garment's) */
  get iter(): number {
    return this.phys.iter;
  }

  /** (in a shared system) where its person stands in it: x (m) — apart from everyone else's, never meeting them */
  private readonly ox: number;
  private readonly owned: boolean;

  private constructor(
    J: J,
    readonly src: SkinnedMesh,
    file: ClothFile,
    body: SkinnedMesh | null,
    shared: { jolt: I<"JoltInterface">; at: number } | null = null,
    url = "",
  ) {
    this.ox = shared?.at ?? 0;
    this.owned = !shared;
    // (the cloth's own physics, the test's address overriding: &cedge= &cbend= …)
    this.phys = { ...PHYS, ...(file.phys ?? {}) };
    for (const k of Object.keys(PHYS) as (keyof Phys)[])
      if (LiveCloth.set.has(k)) this.phys[k] = (LiveCloth.tune as unknown as Record<string, number>)[k];
    this.J = J;
    const n = file.v.length / 3;
    this.n = n;
    this.tri = Uint32Array.from(file.f);
    if (LiveCloth.tune.flip)
      for (let k = 0; k < this.tri.length; k += 3) {
        const t = this.tri[k + 1];
        this.tri[k + 1] = this.tri[k + 2];
        this.tri[k + 2] = t;
      }
    this.P = Float32Array.from(file.v);
    this.jolt = shared ? shared.jolt : LiveCloth.system(J, 4);
    const system = this.jolt.GetPhysicsSystem();
    // ── the shared settings: points, faces, edges/shear/bend, skinned constraints, inverse binds
    const ss = new J.SoftBodySharedSettings();
    for (let i = 0; i < n; i++) {
      const v = new J.SoftBodySharedSettingsVertex();
      // (plan 161: each temporary let go — Jolt's JS keeps every wrapper it made till it's destroyed)
      const f3 = new J.Float3(file.v[i * 3], file.v[i * 3 + 1], file.v[i * 3 + 2]);
      v.mPosition = f3;
      J.destroy(f3);
      v.mInvMass = 1 / this.phys.mass;
      ss.mVertices.push_back(v);
      J.destroy(v);
    }
    for (let k = 0; k < this.tri.length; k += 3) {
      const f = new J.SoftBodySharedSettingsFace(this.tri[k], this.tri[k + 1], this.tri[k + 2], 0);
      ss.AddFace(f);
      J.destroy(f);
    }
    const attr = new J.SoftBodySharedSettingsVertexAttributes();
    const ph = this.phys;
    attr.mCompliance = ph.edge;
    attr.mShearCompliance = ph.shear;
    attr.mBendCompliance = ph.bend;
    ss.CreateConstraints(
      attr,
      1,
      ph.dihedral ? J.SoftBodySharedSettings_EBendType_Dihedral : J.SoftBodySharedSettings_EBendType_Distance,
    );
    J.destroy(attr);
    // (the joints by name, in the skeleton the drawn garment is skinned to)
    const sk = src.skeleton;
    this.bones = file.joints.map((nm) => sk.bones.findIndex((b) => b.name === nm));
    // (these have no constructors in the bindings: the arrays sized, their entries filled in place)
    ss.mInvBindMatrices.resize(file.joints.length);
    for (let j = 0; j < file.joints.length; j++) {
      const ib = ss.mInvBindMatrices.at(j);
      ib.mJointIndex = j;
      const M = mat44(J, sk.boneInverses[Math.max(0, this.bones[j])]);
      ib.mInvBind = M;
    }
    ss.mSkinnedConstraints.resize(n);
    for (let i = 0; i < n; i++) {
      const c = ss.mSkinnedConstraints.at(i);
      c.mVertex = i;
      const row = file.w[i] ?? [];
      for (let k = 0; k < 4; k++) {
        const w = c.get_mWeights(k);
        w.mInvBindIndex = k * 2 < row.length ? row[k * 2] : 0;
        w.mWeight = k * 2 < row.length ? row[k * 2 + 1] : 0;
      }
      c.mMaxDistance = file.swing[i] ?? 0;
      c.mBackStopDistance = typeof file.back === "number" ? file.back : (file.back[i] ?? 0.006);
      c.mBackStopRadius = 0.04;
    }
    ss.CalculateSkinnedConstraintNormals();
    ss.Optimize();
    const at0 = new J.RVec3(this.ox, 0, 0);
    const q0 = new J.Quat(0, 0, 0, 1);
    const cs = new J.SoftBodyCreationSettings(ss, at0, q0, 0);
    J.destroy(at0);
    J.destroy(q0);
    cs.mAllowSleeping = false;
    cs.mNumIterations = this.phys.iter;
    cs.mLinearDamping = this.phys.damp;
    cs.mGravityFactor = 1;
    cs.mPressure = 0;
    cs.mVertexRadius = 0.002;
    // (the body kept where it was made — at the person's own origin — so the skinning's places are its own; left to
    // follow its points' middle it chased its own skinning upward, metres a step)
    cs.mUpdatePosition = false;
    const bi = system.GetBodyInterface();
    this.body = bi.CreateSoftBody(cs);
    bi.AddBody(this.body.GetID(), J.EActivation_Activate);
    J.destroy(cs);
    this.motion = J.castObject(this.body.GetMotionProperties(), J.SoftBodyMotionProperties);
    // (the body as capsules the cloth lies on — kinematic, moved with the bones: with only its back stop, the cloth
    // had nothing to lie across where a raised arm pulled it)
    if (body) {
      this.under = file.under ?? 0;
      for (const [from, to] of CAPSULES) this.capsule(J, body, from, to);
      // (and the torso across: a capsule side to side through each of hips, spine and chest, as deep as the body
      // there — the chain down its middle left the chest's sides and the flanks to sink into)
      for (const bn of ["hips", "spine", "chest"]) this.slab(J, body, bn);
    }
    this.joints = new J.ArrayMat44();
    this.joints.resize(file.joints.length);
    // (plan 161: its own matrix — `sTranslation` hands back one static the bindings share, rewritten by every sweep
    // the physics makes: a cloth's root was wherever the last character cast was)
    const ro = new J.RVec3(this.ox && LiveCloth.tune.smode !== 1 ? this.ox : 0, 0, 0);
    this.root = new J.RMat44();
    this.root.SetRotation(J.Mat44.prototype.sIdentity());
    this.root.SetTranslation(ro);
    J.destroy(ro);
    // ── the drawn garment, riding on the proxy
    const g0 = src.geometry;
    const rest = g0.getAttribute("position");
    const g = new BufferGeometry();
    for (const [k, a] of Object.entries(g0.attributes))
      if (k !== "skinIndex" && k !== "skinWeight") g.setAttribute(k, a);
    this.pos = new BufferAttribute(new Float32Array(rest.count * 3), 3);
    g.setAttribute("position", this.pos);
    g.setIndex(g0.getIndex());
    this.N = new Float32Array(this.P.length);
    // (the drawn points' places on the proxy as sew.py found them, in the A pose — else found here, at rest)
    const ec = g0.getAttribute("_cloth");
    const eo = g0.getAttribute("_clotho");
    vertexNormals(this.P, this.tri, this.N);
    if (LiveCloth.tune.nsm > 0) this.smoothNormals(this.N, LiveCloth.tune.nsm);
    // (each drawn point on the proxy's triangles of its own kind — a sleeve's on the sleeve's: found anywhere at rest,
    // a cuff hanging by the hip took the hip's and flapped on the hand when the arm moved)
    const kindOf = eo ? (i: number) => ((eo as { getZ(i: number): number }).getZ(i) > 0.5 ? 1 : 0) : null;
    const triKind = file.slv
      ? Uint8Array.from({ length: this.tri.length / 3 }, (_, t) =>
          (file.slv?.[this.tri[t * 3]] ?? 0) +
            (file.slv?.[this.tri[t * 3 + 1]] ?? 0) +
            (file.slv?.[this.tri[t * 3 + 2]] ?? 0) >=
          2
            ? 1
            : 0,
        )
      : null;
    // (plan 161: the drawn points' places on the proxy are the same for everyone wearing this garment — the same
    // file, the same drawn geometry — found once and kept: they were found again for each wearer coming in, ~95% of
    // a cloth's making, the arrivals' freezes)
    const fitKey = `${url}|${JSON.stringify(LiveCloth.tune)}`;
    let byGeo = LiveCloth.fits.get(g0);
    if (!byGeo) {
      byGeo = new Map();
      LiveCloth.fits.set(g0, byGeo);
    }
    const had = url ? byGeo.get(fitKey) : undefined;
    const fit: Fit = had ?? {
      ...embed(rest, this.P, this.tri, this.N, kindOf && triKind ? { kindOf, triKind } : null),
      bandNb: null,
      bandIdx: null,
      dK: null,
      moving: null,
    };
    if (url && !had) byGeo.set(fitKey, fit);
    const emb = fit;
    void ec;
    if (had) {
      this.bandNb = fit.bandNb;
      this.bandIdx = fit.bandIdx;
    }
    // (an edge's band smoothed along its own rings each frame: riding the proxy's ragged rim, it came out jagged)
    else if (eo && g0.getIndex()) {
      const band = new Uint8Array(rest.count);
      for (let i = 0; i < rest.count; i++) band[i] = (eo as { getY(i: number): number }).getY(i) > 0.5 ? 1 : 0;
      const nb: number[][] = Array.from({ length: rest.count }, () => []);
      const ix = g0.getIndex() as { count: number; getX(i: number): number };
      for (let k = 0; k < ix.count; k += 3) {
        const t = [ix.getX(k), ix.getX(k + 1), ix.getX(k + 2)];
        for (let a = 0; a < 3; a++) {
          const u = t[a];
          const v = t[(a + 1) % 3];
          if (band[u] && band[v]) {
            nb[u].push(v);
            nb[v].push(u);
          }
        }
      }
      this.bandNb = nb.map((l) => [...new Set(l)]);
      this.bandIdx = Uint32Array.from(nb.flatMap((l, i) => (l.length ? [i] : [])));
      fit.bandNb = this.bandNb;
      fit.bandIdx = this.bandIdx;
    }
    this.eT = emb.t;
    this.eB = emb.b;
    this.eR = emb.r;
    this.mesh = new Mesh(g, src.material as Material);
    if (LiveCloth.tune.proxy) {
      // (the test's look at the proxy itself, its own triangles)
      const pg = new BufferGeometry();
      this.proxyPos = new BufferAttribute(this.P, 3);
      pg.setAttribute("position", this.proxyPos);
      pg.setIndex(new BufferAttribute(this.tri, 1));
      this.mesh = new Mesh(pg, src.material as Material);
      if (LiveCloth.tune.proxy === 2) {
        // (coloured by how much each point follows an arm — red — or the trunk — blue; green: may swing far)
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const row = file.w[i] ?? [];
          let arm = 0;
          for (let k = 0; k + 1 < row.length; k += 2)
            if (/^(shoulder|elbow|forearm|wrist)/.test(file.joints[row[k]])) arm += row[k + 1];
          col[i * 3] = arm;
          col[i * 3 + 1] = Math.min(1, (file.swing[i] ?? 0) / 0.1);
          col[i * 3 + 2] = 1 - arm;
        }
        pg.setAttribute("color", new BufferAttribute(col, 3));
        this.mesh.material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
      }
    }
    this.mesh.frustumCulled = false;
    this.mesh.name = `${src.name}-live`;
    if (LiveCloth.tune.disp && !LiveCloth.tune.proxy) {
      this.P0 = Float32Array.from(file.v);
      this.wJ = new Uint8Array(n * 4);
      this.wW = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        const row = file.w[i] ?? [];
        for (let k = 0; k < 4 && k * 2 < row.length; k++) {
          this.wJ[i * 4 + k] = row[k * 2];
          this.wW[i * 4 + k] = row[k * 2 + 1];
        }
      }
      this.jm = this.bones.map(() => new Matrix4());
      // (where the cloth may hardly swing — the shoulders, round the armpits — its motion is only its fight with the
      // body's capsules, and added to the skinned coat it tore it up in shards there: those points skinned alone)
      if (fit.dK && fit.moving) {
        this.dK = fit.dK;
        this.moving = fit.moving;
      } else {
        this.dK = new Float32Array(rest.count);
        const sw = file.swing;
        const lo = LiveCloth.tune.dlo;
        const hi = LiveCloth.tune.dhi;
        for (let i = 0; i < rest.count; i++) {
          const t = emb.t[i] * 3;
          const u = emb.b[i * 2];
          const v = emb.b[i * 2 + 1];
          const h =
            (1 - u - v) * (sw[this.tri[t]] ?? 0) + u * (sw[this.tri[t + 1]] ?? 0) + v * (sw[this.tri[t + 2]] ?? 0);
          const x = Math.min(1, Math.max(0, (h - lo) / (hi - lo)));
          this.dK[i] = x * x * (3 - 2 * x);
        }
        // (only those the cloth moves ridden each frame: the rest stay as skinned)
        this.moving = Uint32Array.from(Array.from(this.dK.keys()).filter((i) => this.dK[i] > 0));
        fit.dK = this.dK;
        fit.moving = this.moving;
      }
      this.NS = new Float32Array(n * 3);
      // (its own copy of the garment's geometry and material — both may be shared with others wearing it — with the
      // cloth's motion as an attribute added after the skinning)
      this.disp = new BufferAttribute(new Float32Array(rest.count * 3), 3);
      const gd = new BufferGeometry();
      for (const [k, a] of Object.entries(g0.attributes)) gd.setAttribute(k, a);
      gd.morphAttributes = g0.morphAttributes;
      gd.morphTargetsRelative = g0.morphTargetsRelative;
      gd.setIndex(g0.getIndex());
      gd.boundingBox = g0.boundingBox;
      gd.boundingSphere = g0.boundingSphere;
      gd.setAttribute("_clothd", this.disp);
      this.srcGeo = g0;
      src.geometry = gd;
      // (its own material, the cloth's motion read in its shader — in place, not a copy: the person's tint on the
      // land, faded while away, the water's line are set on it; drawn without the attribute, it moves by nothing)
      clothShader(src.material as Material);
      this.srcCulled = src.frustumCulled;
      src.frustumCulled = false;
    } else {
      src.parent?.add(this.mesh);
      this.mesh.position.copy(src.position);
      this.mesh.quaternion.copy(src.quaternion);
      this.mesh.scale.copy(src.scale);
      src.visible = false;
    }
    this.skin(true);
    this.draw();
  }

  /** (the test's knobs) swing ×`swing` (+`floor` everywhere it's free at all), constraint iterations, the
   *  edges' compliance */
  static tune = {
    swing: 1,
    floor: 0,
    iter: 6,
    edge: 1e-6,
    back: 1,
    sleeve: 1,
    sfloor: 0,
    limb: 0.8,
    proxy: 0,
    filed: 1,
    flip: 0,
    nsm: 3,
    disp: 1,
    dsm: 4,
    dnorm: 1,
    shared: -1,
    smode: 0,
    dlo: 0.004,
    dhi: 0.025,
    pad: 0.003,
    caps: 0,
    shear: 1e-5,
    bend: 2e-3,
    dihedral: 0,
    damp: 0.3,
    mass: 1,
  };
  /** the tune's keys the address set */
  static set = new Set<string>();

  private static files = new Map<string, Promise<ClothFile | null>>();
  /** (plan 161) the drawn points' fit on the proxy, by the drawn geometry and the file (and the knobs) — shared */
  private static fits = new WeakMap<BufferGeometry, Map<string, Fit>>();

  /** a garment's cloth file, fetched once (null: it has none — not a live garment) */
  static file(url: string): Promise<ClothFile | null> {
    let f = LiveCloth.files.get(url);
    if (!f) {
      f = fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<ClothFile>) : null))
        .catch(() => null);
      LiveCloth.files.set(url, f);
    }
    return f;
  }

  private t0 = 0;
  private tSkin = 0;
  private readonly inv = new Matrix4();

  static async make(
    J: J,
    src: SkinnedMesh,
    url: string,
    body: SkinnedMesh | null = null,
    shared: { jolt: I<"JoltInterface">; at: number } | null = null,
  ): Promise<LiveCloth> {
    const got = await LiveCloth.file(url);
    if (!got) throw new Error(`no cloth at ${url}`);
    // (its own copy: the swings scaled below, and the file shared by everyone wearing it)
    const file = structuredClone(got);
    const k = LiveCloth.tune;
    const ps = file.phys?.swing ?? 1;
    file.swing = file.swing.map((s, i) =>
      file.slv?.[i] ? s * ps * k.sleeve + k.sfloor : s > 0 ? s * ps * k.swing + k.floor : 0,
    );
    if (Array.isArray(file.back)) file.back = file.back.map((b) => b * k.back);
    return new LiveCloth(J, src, file, body, shared, url);
  }

  /** a capsule round the body's segment `from`→`to`: its radius the skin's (the inner third of that bone's skin's
   *  distances off the segment, at rest — under the cloth, never pushing it off the body) */
  private capsule(J: J, body: SkinnedMesh, from: string, to: string): void {
    const sk = this.src.skeleton;
    const a = sk.bones.findIndex((b) => b.name === from);
    const b = sk.bones.findIndex((x) => x.name === to);
    if (a < 0 || b < 0) return;
    const A = new Vector3().setFromMatrixPosition(_m.copy(sk.boneInverses[a]).invert());
    const B = new Vector3().setFromMatrixPosition(_m.copy(sk.boneInverses[b]).invert());
    const g = body.geometry;
    const pos = g.getAttribute("position");
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    const bodyBone = body.skeleton.bones.findIndex((x) => x.name === from);
    const ds: number[] = [];
    const ab = B.clone().sub(A);
    const L = ab.length();
    const p = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bodyBone) w += sw.getComponent(i, k);
      if (w < 0.6) continue;
      p.set(pos.getX(i), pos.getY(i), pos.getZ(i)).sub(A);
      const t = p.dot(ab) / (L * L);
      if (t < 0.1 || t > 0.9) continue;
      ds.push(p.addScaledVector(ab, -t).length());
    }
    if (ds.length < 8) return;
    ds.sort((x, y) => x - y);
    // (a limb's capsule its skin's outside — thinner, a sleeve's hem sank into the arm and read as a hole)
    // (plan 136: a skirt's thighs and knees fuller — its leg's whole outside and a little more: a running knee came
    // through a knee-length skirt's front)
    const skirt = /wear-bottom-/.test(this.src.name) && /^(thigh|knee)/.test(from);
    const r = skirt
      ? ds[Math.floor(ds.length * 0.95)] + 0.008
      : ds[Math.floor(ds.length * (/^(shoulder|elbow|thigh|knee)/.test(from) ? LiveCloth.tune.limb : 0.33))];
    void b;
    this.addCapsule(J, a, A, B, r + this.under);
  }

  /** a capsule side to side through the body at bone `bn` (its skin's middle 80% across, its depth front to back) */
  private slab(J: J, body: SkinnedMesh, bn: string): void {
    const sk = this.src.skeleton;
    const a = sk.bones.findIndex((b) => b.name === bn);
    const bodyBone = body.skeleton.bones.findIndex((x) => x.name === bn);
    if (a < 0 || bodyBone < 0) return;
    const g = body.geometry;
    const pos = g.getAttribute("position");
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bodyBone) w += sw.getComponent(i, k);
      if (w < 0.35) continue;
      xs.push(pos.getX(i));
      ys.push(pos.getY(i));
      zs.push(pos.getZ(i));
    }
    if (xs.length < 20) return;
    const pc = (v: number[], f: number) =>
      [...v].sort((p, q) => p - q)[Math.max(0, Math.min(v.length - 1, Math.floor(v.length * f)))];
    // (three slabs up the bone's skin, each as deep as the body there — a capsule a little inside it pushed the cloth
    // in where a raised arm drew it up over the chest)
    const y0 = pc(ys, 0.03);
    const y1 = pc(ys, 0.97);
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const yc = y0 + (y1 - y0) * f;
      const band = (y1 - y0) * 0.12;
      const bx: number[] = [];
      const bz: number[] = [];
      for (let i = 0; i < ys.length; i++)
        if (Math.abs(ys[i] - yc) < band) {
          bx.push(xs[i]);
          bz.push(zs[i]);
        }
      if (bx.length < 12) continue;
      const z0 = pc(bz, 0.04);
      const z1 = pc(bz, 0.96);
      const r = (z1 - z0) / 2 + LiveCloth.tune.pad + this.under;
      const x0 = pc(bx, 0.05) + r;
      const x1 = pc(bx, 0.95) - r;
      if (x1 <= x0) continue;
      const zc = (z0 + z1) / 2;
      // (round 15, the user's "the straps shake": no deeper than the garment lies — the chest thins to the armpits, and
      // a slab as deep as the chest's middle stood out of the body there, a strap at rest inside it: held to its skin
      // and pushed off it, 24 mm/frame²)
      const A = new Vector3(x0, yc, zc);
      const B = new Vector3(x1, yc, zc);
      let pen = 0;
      const P = this.P;
      for (let i = 0; i < P.length; i += 3) {
        _pa.set(P[i], P[i + 1], P[i + 2]);
        segClosest(A, B, _pa, _pa, _pb, _push);
        pen = Math.max(pen, r - _pb.distanceTo(_pa));
      }
      this.addCapsule(J, a, A, B, pen > 0 ? Math.max(r * 0.5, r - pen - SLAB_CLEAR) : r);
    }
  }

  private addCapsule(J: J, bone: number, A: Vector3, B: Vector3, r: number): void {
    const L = A.distanceTo(B);
    const shape = new J.CapsuleShape(Math.max(0.005, L / 2), r);
    const at0 = new J.RVec3(0, 0, 0);
    const q0 = new J.Quat(0, 0, 0, 1);
    const bcs = new J.BodyCreationSettings(shape, at0, q0, J.EMotionType_Kinematic, 0);
    const bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    const bb = bi.CreateBody(bcs);
    J.destroy(bcs);
    J.destroy(at0);
    J.destroy(q0);
    bi.AddBody(bb.GetID(), J.EActivation_Activate);
    // (its ends in the bone's rest frame: carried by that bone alone)
    const rest = _m.copy(this.src.skeleton.boneInverses[bone]);
    const name = this.src.skeleton.bones[bone]?.name ?? "";
    // (the body an arm hangs against: the torso's capsules and the thighs' — a hand by the thigh held the hem there)
    const kind = /^(shoulder|elbow)/.test(name) ? "arm" : /^(hips|spine|chest|thigh)/.test(name) ? "torso" : "";
    this.caps.push({
      id: bb.GetID(),
      bone,
      la: A.clone().applyMatrix4(rest),
      lb: B.clone().applyMatrix4(rest),
      r,
      kind,
    });
    if (LiveCloth.tune.caps) {
      // (the test's look at the capsules)
      const m = new Mesh(new CapsuleGeometry(r, L, 4, 12), new MeshBasicMaterial({ color: 0x33cc66, wireframe: true }));
      this.capMeshes.push(m);
      this.src.parent?.add(m);
    }
  }

  /** the capsules to the bones now (`hard`: put there; else moved there over `dt`) */
  private place(hard: boolean, dt: number): void {
    const J = this.J;
    const bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    const sk = this.src.skeleton;
    const A = new Vector3();
    const B = new Vector3();
    const q = new Quaternion();
    void sk;
    // (round 15, the user's "the shirt's sides and straps shake": an arm hung against the body — the cast's arms by
    // their sides, Mixamo's stand — put its capsule within the cloth's width of the torso's and the thighs', and the
    // shirt's side and hem between were pushed out by the one and in by the other each iteration: 40–130 mm/frame²
    // there against under a millimetre elsewhere. An arm's capsule that close is out of the system — parked far off —
    // till it's clear again (by ARM_BACK more: no flicker). Nothing swings between an arm and the body it's pressed
    // to, and the drawn cloth never goes in along its normal, so no sleeve sinks into the arm)
    const ends = this.caps.map((c) => {
      this.boneMat(c.bone, _m);
      return [c.la.clone().applyMatrix4(_m), c.lb.clone().applyMatrix4(_m)];
    });
    for (let i = 0; i < this.caps.length; i++) {
      const c = this.caps[i];
      if (c.kind !== "arm") continue;
      let gap = 1e9;
      for (let k = 0; k < this.caps.length; k++) {
        const t = this.caps[k];
        if (t.kind !== "torso") continue;
        segClosest(ends[i][0], ends[i][1], ends[k][0], ends[k][1], _pa, _pb);
        gap = Math.min(gap, _pa.distanceTo(_pb) - c.r - t.r);
      }
      const off = c.off ? gap < ARM_ROOM + ARM_BACK : gap < ARM_ROOM;
      c.moved = off !== !!c.off;
      c.off = off;
    }
    for (let i = 0; i < this.caps.length; i++) {
      const c = this.caps[i];
      A.copy(ends[i][0]);
      B.copy(ends[i][1]);
      const mid = A.clone().add(B).multiplyScalar(0.5);
      if (c.off) mid.y -= 500;
      q.setFromUnitVectors(_y, B.clone().sub(A).normalize());
      const P = new J.RVec3(mid.x + this.ox, mid.y, mid.z);
      const Q = new J.Quat(q.x, q.y, q.z, q.w);
      const cm = this.capMeshes[this.caps.indexOf(c)];
      if (cm) {
        cm.position.copy(mid);
        cm.quaternion.copy(q);
      }
      // (out of the system or back in: put there — moved, its speed flung the cloth)
      if (hard || c.moved) bi.SetPositionAndRotation(c.id, P, Q, J.EActivation_Activate);
      else bi.MoveKinematic(c.id, P, Q, dt);
      J.destroy(P);
      J.destroy(Q);
    }
  }

  /** the joints' matrices now (the drawn garment's space), the cloth skinned to them (`hard`: put there at once) */
  /** (the test) the skeleton's bones' matrices to skin to in place of the live pose — a blend from rest */
  private pose: Matrix4[] | null = null;

  private boneMat(k: number, out: Matrix4): Matrix4 {
    if (this.pose) return out.copy(this.pose[k]);
    return out.multiplyMatrices(this.inv, this.src.skeleton.bones[k].matrixWorld);
  }

  private skin(hard: boolean, dt = 1 / 60): void {
    const J = this.J;
    this.src.updateMatrixWorld(true);
    // (its own: a hub prepares everyone's before the step and draws them after — a shared one was the last's, and
    // the others' skinned proxy came out metres off, their cloth flung across the street)
    this.inv.copy(this.src.matrixWorld).invert();
    const JJ = J as unknown as { HEAPF32: Float32Array; getPointer(o: unknown): number };
    const heap = JJ.HEAPF32;
    const base = JJ.getPointer(this.joints.data()) / 4;
    for (let j = 0; j < this.bones.length; j++) {
      this.boneMat(Math.max(0, this.bones[j]), _m);
      // (in the system's space: at its person's place in it — the body's own transform, `root`, is taken off them)
      if (LiveCloth.tune.smode === 1) _m.elements[12] += this.ox;
      // (straight into the array's memory: Mat44s of 16 floats, column by column — its `at` hands back a copy)
      heap.set(_m.elements, base + j * 16);
    }
    this.motion.SkinVertices(this.root, this.joints.data(), this.bones.length, hard, this.jolt.GetTempAllocator());
    this.place(hard, dt);
  }

  /** a frame: skinned to the pose, stepped at 60 Hz, the drawn garment moved */
  /** (the bench's read) the last step's parts (ms): skinning, Jolt, the drawn garment */
  parts = [0, 0, 0];

  /** how many of the solver's iterations a step (fewer for someone else in a crowd: its cost is near all of Jolt's) */
  iterations(n: number): void {
    const want = Math.max(2, Math.min(this.phys.iter, Math.round(n)));
    if (this.motion.GetNumIterations() !== want) this.motion.SetNumIterations(want);
  }

  step(dt: number, most = 4): void {
    const t0 = performance.now();
    this.skin(false);
    const t1 = performance.now();
    this.acc += Math.min(dt, 0.1);
    let k = 0;
    if (most <= 1) {
      // (one step for what time there is, at most a 30th: someone else's cloth, a step a frame however long)
      const h = Math.min(Math.max(this.acc, 1 / 120), 1 / 30);
      this.jolt.Step(h, 1);
      this.acc = 0;
      k = 1;
    }
    while (this.acc >= 1 / 60 && k < most) {
      this.jolt.Step(1 / 60, 1);
      this.acc -= 1 / 60;
      k++;
    }
    // (what's left past `most` let go: stepped less often, a far one doesn't catch up all at once)
    this.acc = Math.min(this.acc, 1 / 60);
    const t2 = performance.now();
    this.draw();
    const t3 = performance.now();
    this.parts = [t1 - t0, t2 - t1, t3 - t2];
    this.ms = t3 - t0;
  }

  /** (the test's probe) the body's place, a point raw and as filed */
  probe(): string {
    const at = this.body.GetPosition();
    const v = this.motion.GetVertices().at(0).mPosition;
    const sk = this.src.skeleton;
    const b0 = sk.bones[Math.max(0, this.bones[0])];
    return JSON.stringify({
      body: [at.GetX(), at.GetY(), at.GetZ()],
      v0: [v.GetX(), v.GetY(), v.GetZ()],
      file0: [this.P[0], this.P[1], this.P[2]],
      joint0: b0.name,
      boneWorld: b0.matrixWorld.elements.map((x) => +x.toFixed(3)),
      inv: sk.boneInverses[Math.max(0, this.bones[0])].elements.map((x) => +x.toFixed(3)),
      srcWorld: this.src.matrixWorld.elements.map((x) => +x.toFixed(3)),
    });
  }

  /** (the test) from the body at rest — the bind pose — eased into the pose as it is over `seconds`, stepping all
   *  the way (a clip that starts with its arms up gives the cloth no rise to follow) */
  raise(seconds: number): void {
    this.src.updateMatrixWorld(true);
    _inv.copy(this.src.matrixWorld).invert();
    const sk = this.src.skeleton;
    const to = sk.bones.map((b) => new Matrix4().multiplyMatrices(_inv, b.matrixWorld));
    const from = sk.boneInverses.map((m) => m.clone().invert());
    const pa = new Vector3();
    const pb = new Vector3();
    const qa = new Quaternion();
    const qb = new Quaternion();
    const sa = new Vector3();
    const sb = new Vector3();
    this.pose = from.map((m) => m.clone());
    this.skin(true);
    for (let i = 0; i < 30; i++) {
      this.skin(false);
      this.jolt.Step(1 / 60, 1);
    }
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const e = t * t * (3 - 2 * t);
      for (let k = 0; k < to.length; k++) {
        from[k].decompose(pa, qa, sa);
        to[k].decompose(pb, qb, sb);
        this.pose[k].compose(pa.lerp(pb, e), qa.slerp(qb, e), sa.lerp(sb, e));
      }
      this.skin(false);
      this.jolt.Step(1 / 60, 1);
    }
    this.pose = null;
    for (let i = 0; i < 20; i++) {
      this.skin(false);
      this.jolt.Step(1 / 60, 1);
    }
    this.draw();
  }

  /** put on the pose as it is and let it settle `seconds` (a bench's jump to a frame) */
  settle(seconds: number, hard = true): void {
    if (hard) this.skin(true);
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      this.skin(false);
      this.jolt.Step(1 / 60, 1);
    }
    this.draw();
  }

  private draw(): void {
    // (a soft body's points are kept off its own place, which Jolt moves to their middle)
    const vs = this.motion.GetVertices();
    const at = this.body.GetPosition();
    const ox = at.GetX() - this.ox;
    const oy = at.GetY();
    const oz = at.GetZ();
    const P = this.P;
    // (plan 161: the points straight from Jolt's memory — a wrapper a point, every frame, was most of a read)
    const JJ = this.J as unknown as { HEAPF32: Float32Array; getPointer(o: unknown): number };
    const heap = JJ.HEAPF32;
    const base = JJ.getPointer(vs.at(0).mPosition) >> 2;
    if (!this.vStride) this.vStride = this.n > 1 ? (JJ.getPointer(vs.at(1).mPosition) >> 2) - base : 4;
    const st = this.vStride;
    for (let i = 0, k = base; i < this.n; i++, k += st) {
      P[i * 3] = ox + heap[k];
      P[i * 3 + 1] = oy + heap[k + 1];
      P[i * 3 + 2] = oz + heap[k + 2];
    }
    if (this.disp) {
      // (the drawn garment skinned as ever — its correctives, its offsets — and moved by what the cloth adds to its
      // skinning: the proxy's ride as simulated less its ride as skinned. Ridden outright, the proxy's own skinning,
      // without the correctives, folded the coat's sides under a raised arm into sharp bright creases)
      const S = this.skinProxy();
      const d = this.disp.array as Float32Array;
      // (the motion on the proxy itself — simulated less skinned — smoothed there, and the drawn points take it
      // between their triangle's corners, with what the turn of its normal does to their distance off it: ridden
      // twice over the drawn garment and smoothed over it, it cost 2 ms a person)
      const n = this.n;
      this.D ??= new Float32Array(n * 3);
      const D = this.D;
      const NP = vertexNormals(P, this.tri, this.N);
      const NS = vertexNormals(S, this.tri, this.NS as Float32Array);
      if (LiveCloth.tune.nsm > 0) {
        this.smoothNormals(NP, LiveCloth.tune.nsm);
        this.smoothNormals(NS, LiveCloth.tune.nsm);
      }
      for (let i = 0; i < n; i++) {
        let dx = P[i * 3] - S[i * 3];
        let dy = P[i * 3 + 1] - S[i * 3 + 1];
        let dz = P[i * 3 + 2] - S[i * 3 + 2];
        // (never in, along the skinned cloth's normal — on the proxy, before it's smoothed: in a run the sleeve swung
        // in onto the bent elbow and the skin came through; clamped point by point on the drawn garment, round a
        // knee it scalloped the hem)
        const dn = dx * NS[i * 3] + dy * NS[i * 3 + 1] + dz * NS[i * 3 + 2];
        if (dn < 0) {
          dx -= NS[i * 3] * dn;
          dy -= NS[i * 3 + 1] * dn;
          dz -= NS[i * 3 + 2] * dn;
        }
        D[i * 3] = dx;
        D[i * 3 + 1] = dy;
        D[i * 3 + 2] = dz;
      }
      if (LiveCloth.tune.dsm > 0) this.smoothProxy(D, LiveCloth.tune.dsm);
      const K = this.dK;
      const T = this.tri;
      for (const i of this.moving as Uint32Array) {
        const k = K[i];
        const t = this.eT[i] * 3;
        const a = T[t] * 3;
        const b = T[t + 1] * 3;
        const c = T[t + 2] * 3;
        const u = this.eB[i * 2];
        const v = this.eB[i * 2 + 1];
        const w = 1 - u - v;
        const o = this.eR[i * 3 + 2] * LiveCloth.tune.dnorm;
        let px = w * NP[a] + u * NP[b] + v * NP[c];
        let py = w * NP[a + 1] + u * NP[b + 1] + v * NP[c + 1];
        let pz = w * NP[a + 2] + u * NP[b + 2] + v * NP[c + 2];
        const lp = Math.hypot(px, py, pz) || 1;
        px /= lp;
        py /= lp;
        pz /= lp;
        let sx = w * NS[a] + u * NS[b] + v * NS[c];
        let sy = w * NS[a + 1] + u * NS[b + 1] + v * NS[c + 1];
        let sz = w * NS[a + 2] + u * NS[b + 2] + v * NS[c + 2];
        const ls = Math.hypot(sx, sy, sz) || 1;
        sx /= ls;
        sy /= ls;
        sz /= ls;
        d[i * 3] = (w * D[a] + u * D[b] + v * D[c] + (px - sx) * o) * k;
        d[i * 3 + 1] = (w * D[a + 1] + u * D[b + 1] + v * D[c + 1] + (py - sy) * o) * k;
        d[i * 3 + 2] = (w * D[a + 2] + u * D[b + 2] + v * D[c + 2] + (pz - sz) * o) * k;
      }
      this.smoothBands(d);
      this.disp.needsUpdate = true;
      if (this.proxyPos) this.proxyPos.needsUpdate = true;
      return;
    }
    const out = this.pos.array as Float32Array;
    this.rideOn(P, this.N, out);
    this.smoothBands(out);
    this.pos.needsUpdate = true;
    if (this.proxyPos) this.proxyPos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }

  /** the drawn points' places riding the proxy at `P` (its normals into `N`) */
  private rideOn(P: Float32Array, Nbuf: Float32Array, out: Float32Array, only: Uint32Array | null = null): void {
    const T = this.tri;
    // (each drawn point off the proxy along its points' normals blended — a face's own, edge to edge, rippled the
    // bands riding it)
    const N = vertexNormals(P, T, Nbuf);
    // (and smoothed over the proxy's neighbours: its rims' normals swung point to point, and a coat's lapels, 1–2 cm
    // off it, rode them in ruffles)
    if (LiveCloth.tune.nsm > 0) this.smoothNormals(N, LiveCloth.tune.nsm);
    const count = only ? only.length : this.eT.length;
    for (let q = 0; q < count; q++) {
      const i = only ? only[q] : q;
      const t = this.eT[i] * 3;
      const a = T[t] * 3;
      const b = T[t + 1] * 3;
      const c = T[t + 2] * 3;
      const u = this.eB[i * 2];
      const v = this.eB[i * 2 + 1];
      const w = 1 - u - v;
      let nx = w * N[a] + u * N[b] + v * N[c];
      let ny = w * N[a + 1] + u * N[b + 1] + v * N[c + 1];
      let nz = w * N[a + 2] + u * N[b + 2] + v * N[c + 2];
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const r0 = this.eR[i * 3];
      const r1 = this.eR[i * 3 + 1];
      const o = this.eR[i * 3 + 2];
      let ex = P[b] - P[a];
      let ey = P[b + 1] - P[a + 1];
      let ez = P[b + 2] - P[a + 2];
      const dn = ex * nx + ey * ny + ez * nz;
      ex -= nx * dn;
      ey -= ny * dn;
      ez -= nz * dn;
      const el = Math.hypot(ex, ey, ez) || 1;
      ex /= el;
      ey /= el;
      ez /= el;
      const fx = ny * ez - nz * ey;
      const fy = nz * ex - nx * ez;
      const fz = nx * ey - ny * ex;
      out[i * 3] = w * P[a] + u * P[b] + v * P[c] + nx * o + ex * r0 + fx * r1;
      out[i * 3 + 1] = w * P[a + 1] + u * P[b + 1] + v * P[c + 1] + ny * o + ey * r0 + fy * r1;
      out[i * 3 + 2] = w * P[a + 2] + u * P[b + 2] + v * P[c + 2] + nz * o + ez * r0 + fz * r1;
    }
  }

  /** a vector a proxy point smoothed over its neighbours (`iters` times, half and half) */
  private smoothProxy(D: Float32Array, iters: number): void {
    this.smoothNormals(this.N, 0);
    const { at, to } = this.pnb as { at: Uint32Array; to: Uint32Array };
    this.Dtmp ??= new Float32Array(D.length);
    const M = this.Dtmp;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < this.n; i++) {
        const k = at[i + 1] - at[i];
        let x = 0;
        let y = 0;
        let z = 0;
        for (let q = at[i]; q < at[i + 1]; q++) {
          const j = to[q] * 3;
          x += D[j];
          y += D[j + 1];
          z += D[j + 2];
        }
        M[i * 3] = k ? 0.5 * D[i * 3] + (0.5 * x) / k : D[i * 3];
        M[i * 3 + 1] = k ? 0.5 * D[i * 3 + 1] + (0.5 * y) / k : D[i * 3 + 1];
        M[i * 3 + 2] = k ? 0.5 * D[i * 3 + 2] + (0.5 * z) / k : D[i * 3 + 2];
      }
      D.set(M);
    }
  }

  private smoothBands(out: Float32Array): void {
    if (!this.bandNb || !this.bandIdx) return;
    const nb = this.bandNb;
    this.tmp ??= new Float32Array(out.length);
    const tmp = this.tmp;
    for (let it = 0; it < 6; it++) {
      for (const i of this.bandIdx) {
        let x = 0;
        let y = 0;
        let z = 0;
        for (const j of nb[i]) {
          x += out[j * 3];
          y += out[j * 3 + 1];
          z += out[j * 3 + 2];
        }
        const k = nb[i].length;
        tmp[i * 3] = 0.5 * out[i * 3] + (0.5 * x) / k;
        tmp[i * 3 + 1] = 0.5 * out[i * 3 + 1] + (0.5 * y) / k;
        tmp[i * 3 + 2] = 0.5 * out[i * 3 + 2] + (0.5 * z) / k;
      }
      for (const i of this.bandIdx) {
        out[i * 3] = tmp[i * 3];
        out[i * 3 + 1] = tmp[i * 3 + 1];
        out[i * 3 + 2] = tmp[i * 3 + 2];
      }
    }
  }

  /** the proxy as skinned now (linear blend, as Jolt skins its constraints' places) */
  private skinProxy(): Float32Array {
    const n = this.n;
    this.S ??= new Float32Array(n * 3);
    const S = this.S;
    const sk = this.src.skeleton;
    const M = this.jm;
    for (let j = 0; j < this.bones.length; j++) {
      const b = Math.max(0, this.bones[j]);
      this.boneMat(b, _m);
      M[j].multiplyMatrices(_m, sk.boneInverses[b]);
    }
    const R = this.P0;
    for (let i = 0; i < n; i++) {
      const x = R[i * 3];
      const y = R[i * 3 + 1];
      const z = R[i * 3 + 2];
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (let k = 0; k < 4; k++) {
        const w = this.wW[i * 4 + k];
        if (!w) continue;
        const e = M[this.wJ[i * 4 + k]].elements;
        sx += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
        sy += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
        sz += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
      }
      S[i * 3] = sx;
      S[i * 3 + 1] = sy;
      S[i * 3 + 2] = sz;
    }
    return S;
  }

  private smoothNormals(N: Float32Array, iters: number): void {
    if (!this.pnb) {
      const sets: Set<number>[] = Array.from({ length: this.n }, () => new Set());
      const T = this.tri;
      for (let t = 0; t < T.length; t += 3)
        for (let a = 0; a < 3; a++) {
          sets[T[t + a]].add(T[t + ((a + 1) % 3)]);
          sets[T[t + ((a + 1) % 3)]].add(T[t + a]);
        }
      const at = new Uint32Array(this.n + 1);
      for (let i = 0; i < this.n; i++) at[i + 1] = at[i] + sets[i].size;
      const to = new Uint32Array(at[this.n]);
      for (let i = 0; i < this.n; i++) to.set([...sets[i]], at[i]);
      this.pnb = { at, to };
    }
    const { at, to } = this.pnb;
    this.ntmp ??= new Float32Array(N.length);
    const M = this.ntmp;
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < this.n; i++) {
        let x = N[i * 3];
        let y = N[i * 3 + 1];
        let z = N[i * 3 + 2];
        for (let k = at[i]; k < at[i + 1]; k++) {
          const j = to[k] * 3;
          x += N[j];
          y += N[j + 1];
          z += N[j + 2];
        }
        const l = Math.hypot(x, y, z) || 1;
        M[i * 3] = x / l;
        M[i * 3 + 1] = y / l;
        M[i * 3 + 2] = z / l;
      }
      N.set(M);
    }
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.src.visible = true;
    // (plan 161: culled again — left off, a let-go garment was drawn wherever it was, on screen or not)
    if (this.srcGeo) this.src.frustumCulled = this.srcCulled;
    if (this.srcGeo) {
      // (the copy let go with only its own attribute: the rest — the index too — are the garment's)
      const gd = this.src.geometry;
      if (gd !== this.srcGeo) {
        this.src.geometry = this.srcGeo;
        for (const k of Object.keys(gd.attributes)) if (k !== "_clothd") gd.deleteAttribute(k);
        gd.morphAttributes = {};
        gd.setIndex(null);
        gd.dispose();
      }
    }
    const bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    bi.RemoveBody(this.body.GetID());
    bi.DestroyBody(this.body.GetID());
    for (const c of this.caps) {
      bi.RemoveBody(c.id);
      bi.DestroyBody(c.id);
    }
    for (const m of this.capMeshes) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    this.J.destroy(this.joints);
    this.J.destroy(this.root);
    if (this.owned) this.J.destroy(this.jolt);
  }

  /** a Jolt system for cloth: one layer, everything in it meeting everything (people apart in it by `ox`) */
  static system(J: J, bodies: number): I<"JoltInterface"> {
    const settings = new J.JoltSettings();
    const pairs = new J.ObjectLayerPairFilterTable(1);
    pairs.EnableCollision(0, 0);
    const bp = new J.BroadPhaseLayerInterfaceTable(1, 1);
    bp.MapObjectToBroadPhaseLayer(0, new J.BroadPhaseLayer(0));
    settings.mObjectLayerPairFilter = pairs;
    settings.mBroadPhaseLayerInterface = bp;
    settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 1, pairs, 1);
    settings.mMaxBodies = bodies;
    settings.mMaxBodyPairs = bodies * 4;
    settings.mMaxContactConstraints = bodies * 4;
    const jolt = new J.JoltInterface(settings);
    J.destroy(settings);
    jolt.GetPhysicsSystem().SetGravity(new J.Vec3(0, -9.81, 0));
    return jolt;
  }

  // ── stepped by a hub, many in one system: skinned to the pose, then all stepped at once, then drawn

  /** before the shared step: skinned to the pose now, its capsules moved there over `dt` */
  prepare(dt: number): void {
    this.t0 = performance.now();
    this.skin(false, dt);
    this.tSkin = performance.now() - this.t0;
  }

  /** after the shared step: the drawn garment moved by it */
  finish(): void {
    const t = performance.now();
    this.draw();
    this.parts = [this.tSkin, 0, performance.now() - t];
    this.ms = this.tSkin + this.parts[2];
  }

  /** (plan 161 phase 3) the drawn garment's motion as the last step left it (the displacement mode) — the worker's
   *  answer to the page */
  get displacement(): Float32Array | null {
    return (this.disp?.array as Float32Array | undefined) ?? null;
  }

  /** whether the shared step moves it (a body asleep in it costs nothing) */
  setActive(on: boolean): void {
    const bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    const id = this.body.GetID();
    if (bi.IsActive(id) === on) return;
    if (on) bi.ActivateBody(id);
    else {
      bi.DeactivateBody(id);
      // (and its capsules: a kinematic body keeps the velocity it was last moved with — not moved again, they drifted
      // on, awake, across the system, every step)
      for (const c of this.caps) bi.DeactivateBody(c.id);
    }
  }
}

/** (plan 161 phase 3) the drawn garment made to take a cloth's motion stepped elsewhere (cloth.worker.ts): its own
 *  copy of the geometry with the motion as an attribute, read in its shader — as LiveCloth's displacement mode does
 *  to it; `undo` gives it back as it was */
export function clothDisp(src: SkinnedMesh): { disp: BufferAttribute; undo(): void } {
  const g0 = src.geometry;
  const count = g0.getAttribute("position").count;
  const disp = new BufferAttribute(new Float32Array(count * 3), 3);
  const gd = new BufferGeometry();
  for (const [k, a] of Object.entries(g0.attributes)) gd.setAttribute(k, a);
  gd.morphAttributes = g0.morphAttributes;
  gd.morphTargetsRelative = g0.morphTargetsRelative;
  gd.setIndex(g0.getIndex());
  gd.boundingBox = g0.boundingBox;
  gd.boundingSphere = g0.boundingSphere;
  gd.setAttribute("_clothd", disp);
  src.geometry = gd;
  clothShader(src.material as Material);
  const culled = src.frustumCulled;
  src.frustumCulled = false;
  return {
    disp,
    undo() {
      src.frustumCulled = culled;
      if (src.geometry !== gd) return;
      src.geometry = g0;
      for (const k of Object.keys(gd.attributes)) if (k !== "_clothd") gd.deleteAttribute(k);
      gd.morphAttributes = {};
      gd.setIndex(null);
      gd.dispose();
    },
  };
}

/** a garment's material made to read the live cloth's motion (`_clothd`, after the skinning) — once */
function clothShader(m: Material): void {
  if (m.userData.clothd) return;
  m.userData.clothd = true;
  const before = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    before(sh, r);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 _clothd;")
      .replace("#include <project_vertex>", "transformed += _clothd;\n#include <project_vertex>");
  };
  m.customProgramCacheKey = () => `${key()}+clothd`;
  m.needsUpdate = true;
}

/** (plan 161) a garment's drawn points on its proxy, found once: `embed`'s answer and what's made from it — read only */
interface Fit {
  t: Uint32Array;
  b: Float32Array;
  r: Float32Array;
  bandNb: number[][] | null;
  bandIdx: Uint32Array | null;
  dK: Float32Array | null;
  moving: Uint32Array | null;
}

function mat44(J: J, m: Matrix4): I<"Mat44"> {
  const M = J.Mat44.prototype.sIdentity();
  const e = m.elements;
  for (let c = 0; c < 4; c++) {
    const v = new J.Vec4(e[c * 4], e[c * 4 + 1], e[c * 4 + 2], e[c * 4 + 3]);
    M.SetColumn4(c, v);
    J.destroy(v);
  }
  return M;
}

/** Each drawn point on the proxy at rest: its nearest triangle (a grid of the triangles' boxes), the barycentric
 *  place of its foot on it and its distance off it along the triangle's normal. */
function embed(
  rest: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  P: Float32Array,
  T: Uint32Array,
  N: Float32Array,
  kinds: { kindOf: (i: number) => number; triKind: Uint8Array } | null = null,
): { t: Uint32Array; b: Float32Array; o: Float32Array; r: Float32Array } {
  const cell = 0.05;
  const grid = new Map<string, number[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const nt = T.length / 3;
  for (let t = 0; t < nt; t++) {
    let x0 = 1e9;
    let y0 = 1e9;
    let z0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    let z1 = -1e9;
    for (let k = 0; k < 3; k++) {
      const i = T[t * 3 + k] * 3;
      x0 = Math.min(x0, P[i]);
      y0 = Math.min(y0, P[i + 1]);
      z0 = Math.min(z0, P[i + 2]);
      x1 = Math.max(x1, P[i]);
      y1 = Math.max(y1, P[i + 1]);
      z1 = Math.max(z1, P[i + 2]);
    }
    for (let a = Math.floor(x0 / cell) - 1; a <= Math.floor(x1 / cell) + 1; a++)
      for (let b = Math.floor(y0 / cell) - 1; b <= Math.floor(y1 / cell) + 1; b++)
        for (let c = Math.floor(z0 / cell) - 1; c <= Math.floor(z1 / cell) + 1; c++) {
          const k = key(a, b, c);
          const l = grid.get(k);
          if (l) l.push(t);
          else grid.set(k, [t]);
        }
  }
  const n = rest.count;
  const outT = new Uint32Array(n);
  const outB = new Float32Array(n * 2);
  const outO = new Float32Array(n);
  // (its whole offset off the foot in the triangle's own frame — first edge, across, the normal — not along the
  // normal alone: with the normals smoothed, the part across was lost and the lapels came off their places)
  const outR = new Float32Array(n * 3);
  const e1 = new Vector3();
  const e2 = new Vector3();
  const p = new Vector3();
  const A = new Vector3();
  const B = new Vector3();
  const C = new Vector3();
  const q = new Vector3();
  const nrm = new Vector3();
  for (let i = 0; i < n; i++) {
    p.set(rest.getX(i), rest.getY(i), rest.getZ(i));
    const all = grid.get(key(Math.floor(p.x / cell), Math.floor(p.y / cell), Math.floor(p.z / cell))) ?? [];
    const kind = kinds ? kinds.kindOf(i) : -1;
    const same = kinds ? all.filter((t) => kinds.triKind[t] === kind) : all;
    const list = same.length ? same : all;
    let best = 1e9;
    for (const t of list.length ? list : Array.from({ length: nt }, (_, k) => k)) {
      A.fromArray(P, T[t * 3] * 3);
      B.fromArray(P, T[t * 3 + 1] * 3);
      C.fromArray(P, T[t * 3 + 2] * 3);
      closest(p, A, B, C, q);
      const d = q.distanceToSquared(p);
      if (d < best) {
        best = d;
        outT[i] = t;
        // barycentric of the foot
        const v0 = B.clone().sub(A);
        const v1 = C.clone().sub(A);
        const v2 = q.clone().sub(A);
        const d00 = v0.dot(v0);
        const d01 = v0.dot(v1);
        const d11 = v1.dot(v1);
        const d20 = v2.dot(v0);
        const d21 = v2.dot(v1);
        const den = d00 * d11 - d01 * d01 || 1e-12;
        outB[i * 2] = (d11 * d20 - d01 * d21) / den;
        outB[i * 2 + 1] = (d00 * d21 - d01 * d20) / den;
        const bu = outB[i * 2];
        const bv = outB[i * 2 + 1];
        const bw = 1 - bu - bv;
        const ia = T[t * 3] * 3;
        const ib = T[t * 3 + 1] * 3;
        const ic = T[t * 3 + 2] * 3;
        nrm
          .set(
            bw * N[ia] + bu * N[ib] + bv * N[ic],
            bw * N[ia + 1] + bu * N[ib + 1] + bv * N[ic + 1],
            bw * N[ia + 2] + bu * N[ib + 2] + bv * N[ic + 2],
          )
          .normalize();
        const r = p.clone().sub(q);
        outO[i] = r.dot(nrm);
        e1.copy(B).sub(A);
        e1.addScaledVector(nrm, -e1.dot(nrm)).normalize();
        e2.crossVectors(nrm, e1);
        outR[i * 3] = r.dot(e1);
        outR[i * 3 + 1] = r.dot(e2);
        outR[i * 3 + 2] = outO[i];
      }
    }
  }
  return { t: outT, b: outB, o: outO, r: outR };
}

/** the point of triangle ABC nearest p (Ericson's) */
function closest(p: Vector3, a: Vector3, b: Vector3, c: Vector3, out: Vector3): Vector3 {
  const ab = b.clone().sub(a);
  const ac = c.clone().sub(a);
  const ap = p.clone().sub(a);
  const d1 = ab.dot(ap);
  const d2 = ac.dot(ap);
  if (d1 <= 0 && d2 <= 0) return out.copy(a);
  const bp = p.clone().sub(b);
  const d3 = ab.dot(bp);
  const d4 = ac.dot(bp);
  if (d3 >= 0 && d4 <= d3) return out.copy(b);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return out.copy(a).addScaledVector(ab, d1 / (d1 - d3));
  const cp = p.clone().sub(c);
  const d5 = ab.dot(cp);
  const d6 = ac.dot(cp);
  if (d6 >= 0 && d5 <= d6) return out.copy(c);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return out.copy(a).addScaledVector(ac, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return out.copy(b).addScaledVector(c.clone().sub(b), (d4 - d3) / (d4 - d3 + (d5 - d6)));
  const den = 1 / (va + vb + vc);
  return out
    .copy(a)
    .addScaledVector(ab, vb * den)
    .addScaledVector(ac, vc * den);
}

/** the proxy's points' normals: their faces' (area-weighted) summed, into `out` */
function vertexNormals(P: Float32Array, T: Uint32Array, out: Float32Array): Float32Array {
  out.fill(0);
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3;
    const b = T[t + 1] * 3;
    const c = T[t + 2] * 3;
    const e1x = P[b] - P[a];
    const e1y = P[b + 1] - P[a + 1];
    const e1z = P[b + 2] - P[a + 2];
    const e2x = P[c] - P[a];
    const e2y = P[c + 1] - P[a + 1];
    const e2z = P[c + 2] - P[a + 2];
    const nx = e1y * e2z - e1z * e2y;
    const ny = e1z * e2x - e1x * e2z;
    const nz = e1x * e2y - e1y * e2x;
    for (const i of [a, b, c]) {
      out[i] += nx;
      out[i + 1] += ny;
      out[i + 2] += nz;
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l;
    out[i + 1] /= l;
    out[i + 2] /= l;
  }
  return out;
}

/** (round 15) an arm's capsule nearer the body's than this (m, surface to surface) is out of the system; back in past
 *  this much more */
const ARM_ROOM = 0.06;
const ARM_BACK = 0.01;
/** (round 15) a slab no deeper than the garment at rest, less this (m) */
const SLAB_CLEAR = 0.003;
const _push = new Vector3();
const _pa = new Vector3();
const _pb = new Vector3();
const _d1 = new Vector3();
const _d2 = new Vector3();
const _r = new Vector3();
/** The closest points of segments p0–p1 and q0–q1, into `outP` and `outQ`. */
function segClosest(p0: Vector3, p1: Vector3, q0: Vector3, q1: Vector3, outP: Vector3, outQ: Vector3): void {
  _d1.subVectors(p1, p0);
  _d2.subVectors(q1, q0);
  _r.subVectors(p0, q0);
  const a = _d1.dot(_d1);
  const e = _d2.dot(_d2);
  const f = _d2.dot(_r);
  let s = 0;
  let t = 0;
  if (a <= 1e-12 && e <= 1e-12) {
    outP.copy(p0);
    outQ.copy(q0);
    return;
  }
  if (a <= 1e-12) t = Math.min(1, Math.max(0, f / e));
  else {
    const c = _d1.dot(_r);
    if (e <= 1e-12) s = Math.min(1, Math.max(0, -c / a));
    else {
      const b = _d1.dot(_d2);
      const den = a * e - b * b;
      s = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.min(1, Math.max(0, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.min(1, Math.max(0, (b - c) / a));
      }
    }
  }
  outP.copy(p0).addScaledVector(_d1, s);
  outQ.copy(q0).addScaledVector(_d2, t);
}
