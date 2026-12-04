import { editsVersion, underfoot } from "@yutopia/shared/grounds";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import { inLandDrawn } from "@yutopia/shared/land";
import {
  Box3,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  type Fog,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from "three";
import type { DrawnQuality } from "@/lib/prefs";
import { litMaterial } from "../look/lit";
import type { FarAsk, FarLandData } from "./far-land.worker";

// The far land (docs/plan/69-the-long-road.md L5, L6): past the near land (grounds-stream.ts, 440 m),
// the land out to the horizon in rings round the camera — 16 m a sample out to 2 km, 64 m to 8 km,
// 256 m to 24 km (High; fewer below) — the forest's canopy in its colour, and far trees out to
// 1.8 km. Worked out in a worker (far-land.worker.ts), made again as the camera moves on.
// Drawn first in the frame, after the sky: in its own projection (near 20 m, far 60 km — the near
// scene's depth untouched), in the scene's own haze (the same fog, its colour and reach), then the
// depth cleared for everything else: the near scene's always in front of it; it has no ink. A ring
// isn't drawn where the one inside it is now (`farHole`, each draw: the inner one's made again far
// more often — cut where it was when made, the seam opened behind you, overlapped ahead).

interface RingSpec {
  size: number;
  step: number;
}
const RINGS: Record<DrawnQuality, RingSpec[]> = {
  high: [
    { size: 4096, step: 16 },
    { size: 16384, step: 64 },
    { size: 49152, step: 256 },
  ],
  medium: [
    { size: 4096, step: 16 },
    { size: 16384, step: 64 },
  ],
  low: [
    { size: 4096, step: 32 },
    { size: 12288, step: 96 },
  ],
  lowest: [{ size: 8192, step: 64 }],
};
// (a cell a tree at most: past 500 m a tree's a few pixels — at 10 m, ~40k of them on High)
const TREES: Record<DrawnQuality, { r1: number; cell: number } | null> = {
  high: { r1: 1800, cell: 14 },
  medium: { r1: 1200, cell: 16 },
  low: null,
  lowest: null,
};
/** (plan 161 phase 6) the far rings in tiles and the far trees in squares, each drawn only when the far camera sees
 *  it: `?fartiles=off` each one mesh, drawn all round, as before */
const FAR_TILES = typeof location === "undefined" || new URLSearchParams(location.search).get("fartiles") !== "off";
const RING_TILES = 4;
const TREE_TILE = 512;
const _v = new Vector3();
const _m = new Matrix4();
const _f = new Frustum();
const _b = new Box3();
/** The near land's reach at most (grounds-stream.ts RADIUS; reach.ts nearer): the far land's under it there. */
const NEAR = 440;

interface Ring {
  spec: RingSpec;
  /** (plan 161 phase 6) its tiles, a group */
  mesh: Object3D | null;
  at: { x: number; z: number } | null;
  asked: boolean;
  /** the edits it was made under (grounds' editsVersion) */
  v: number;
  /** its own material (the one program): its own `farHole` */
  mat: MeshLambertMaterial;
  hole: { value: Vector4 };
}

export class FarLand {
  readonly root = new Group();
  private readonly mat: MeshLambertMaterial;
  private readonly treeMat: MeshLambertMaterial;
  private readonly u = {
    farProj: { value: new Matrix4() },
    hazeNear: { value: 120 },
    hazeFar: { value: 520 },
    hazeCol: { value: new Color() },
  };
  private readonly farCam = new PerspectiveCamera();
  private rings: Ring[] = [];
  /** (plan 161 phase 6) the far trees, a mesh a TREE_TILE square */
  private trees: Group | null = null;
  private worker: Worker | null = null;
  private seq = 0;
  private waiting = new Map<number, (d: FarLandData) => void>();
  private quality: DrawnQuality = "high";
  private iced = false;
  private gone = false;

  constructor(
    private readonly treeGeo: BufferGeometry | null,
    private readonly edits: () => GroundsEdits | null,
  ) {
    this.mat = this.patch(litMaterial({ vertexColors: true }), "far-land");
    this.treeMat = this.patch(litMaterial({ vertexColors: true }), "far-trees");
    // (its depth cleared once it's drawn: the near scene in front of it, its own depth)
    const clear = new Mesh(new BufferGeometry(), this.mat);
    clear.geometry.setAttribute("position", new Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
    clear.renderOrder = -4;
    clear.frustumCulled = false;
    clear.onBeforeRender = (r: WebGLRenderer) => r.clearDepth();
    this.root.add(clear);
    this.setQuality("high");
  }

  /** Its own projection and the scene's haze, in its shaders. */
  private patch(
    m: MeshLambertMaterial,
    key: string,
    hole: { value: Vector4 } = { value: new Vector4(1, 0, 0, 0) },
  ): MeshLambertMaterial {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u, { farHole: hole });
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform mat4 farProj;\nvarying float vFarD;\nvarying vec2 vFarXZ;",
        )
        .replace(
          "#include <project_vertex>",
          "#include <project_vertex>\ngl_Position = farProj * mvPosition;\nvFarD = length( mvPosition.xyz );\nvFarXZ = transformed.xz;",
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform float hazeNear;\nuniform float hazeFar;\nuniform vec3 hazeCol;\nuniform vec4 farHole;\nvarying float vFarD;\nvarying vec2 vFarXZ;",
        )
        .replace(
          "#include <clipping_planes_fragment>",
          "#include <clipping_planes_fragment>\nif ( vFarXZ.x > farHole.x && vFarXZ.x < farHole.z && vFarXZ.y > farHole.y && vFarXZ.y < farHole.w ) discard;",
        )
        .replace(
          "#include <fog_fragment>",
          "gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeCol, smoothstep( hazeNear, hazeFar, vFarD ) );",
        );
    };
    m.customProgramCacheKey = () => key;
    return m;
  }

  /** The near land's reach (grounds-stream.ts: by the tier, reach.ts): the far land's hole under it, and its trees past it. */
  private near = NEAR;
  setNear(r: number) {
    if (r === this.near) return;
    this.near = r;
    // (every ring made again with its new hole, the old shown meanwhile)
    for (const ring of this.rings) ring.at = null;
  }
  /** the far trees (the settings' far trees: lib/graphics.ts — a tier's own by default) */
  private treeSpec: { r1: number; cell: number } | null = null;
  setQuality(q: DrawnQuality, farTrees: number = TREES[q]?.r1 ?? 0) {
    const trees = farTrees >= 1800 ? TREES.high : farTrees >= 1200 ? TREES.medium : null;
    if (q === this.quality && trees?.r1 === this.treeSpec?.r1 && this.rings.length) return;
    this.treeSpec = trees;
    this.quality = q;
    for (const r of this.rings) {
      this.drop(r.mesh);
      r.mat.dispose();
    }
    this.rings = RINGS[q].map((spec) => {
      // (the land not drawn: the inner ring's square, x0 z0 x1 z1 — none: x0 > x1)
      const hole = { value: new Vector4(1, 0, 0, 0) };
      const mat = this.patch(litMaterial({ vertexColors: true }), "far-land", hole);
      return { spec, mesh: null, at: null, asked: false, v: -1, mat, hole };
    });
    this.dropTrees();
  }
  private drop(m: Object3D | null) {
    if (!m) return;
    m.traverse((o) => (o as Mesh).geometry?.dispose());
    m.removeFromParent();
  }
  // (the trees' geometry is the near stream's own: only their instances freed)
  private dropTrees() {
    for (const im of (this.trees?.children ?? []) as InstancedMesh[]) im.dispose();
    this.trees?.removeFromParent();
    this.trees = null;
  }

  private ask(a: Omit<FarAsk, "id" | "edits" | "v" | "iced">): Promise<FarLandData> {
    if (!this.worker) {
      this.worker = new Worker(new URL("./far-land.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<FarLandData>) => {
        const f = this.waiting.get(e.data.id);
        this.waiting.delete(e.data.id);
        f?.(e.data);
      };
    }
    const id = ++this.seq;
    return new Promise((done) => {
      this.waiting.set(id, done);
      this.worker?.postMessage({ ...a, id, v: editsVersion, edits: this.edits(), iced: this.iced } satisfies FarAsk);
    });
  }

  /** (the edits each ring was last made with, by what the far land sees of them: the grown land, the heights) */
  private seenEdits: { v: number; land: string; height: Record<string, string> } | null = null;
  /** Whether the edits laid since the rings were made change anything out past the near land they leave out (the
   *  grown land; a height beyond it) — a hill or a brush in the town: nothing, the rings kept as they are (each was
   *  asked again, and its mesh made on the main thread — plan 121's specs). */
  private farMoved(x: number, z: number): boolean {
    const e = this.edits();
    const land = JSON.stringify(e?.land ?? null);
    const height = e?.height ?? {};
    const was = this.seenEdits;
    this.seenEdits = { v: editsVersion, land, height };
    if (!was) return true;
    if (was.land !== land) return true;
    const C = 32; // (shared CHUNK)
    for (const k of new Set([...Object.keys(was.height), ...Object.keys(height)])) {
      if (was.height[k] === height[k]) continue;
      const [cx, cz] = k.split(",").map(Number);
      // (the chunk's nearest point to the camera, out past the near land's edge)
      const dx = Math.max(cx * C - x, 0, x - (cx + 1) * C);
      const dz = Math.max(cz * C - z, 0, z - (cz + 1) * C);
      if (Math.hypot(dx, dz) > this.near - 2 * C) return true;
    }
    return false;
  }

  /** The camera (the Grounds' coords): the rings made again round it as it moves on. */
  update(x: number, z: number) {
    if (this.gone) return;
    // (what the rings are first made with)
    this.seenEdits ??= {
      v: editsVersion,
      land: JSON.stringify(this.edits()?.land ?? null),
      height: this.edits()?.height ?? {},
    };
    // (edits laid that the far land can't see: the rings as they are, made with them)
    if (this.seenEdits?.v !== editsVersion && this.rings.some((r) => r.v !== editsVersion) && !this.farMoved(x, z))
      for (const r of this.rings) if (r.at && !r.asked) r.v = editsVersion;
    // (the lakes iced over or open again: drawn again, their colour the room's — iced only once
    // they're all but frozen over: nearer, the ice comes in from the shores, their middle open)
    const iced = underfoot().ice > 0.95;
    if (iced !== this.iced) {
      this.iced = iced;
      for (const r of this.rings) r.v = -1;
    }
    for (const [n, r] of this.rings.entries()) {
      const { size, step } = r.spec;
      // (again once it's gone a tenth of the ring's way from where it was made — the first, with the
      // far trees, every 80 m: none of them ever in the near land, drawn over it with no depth)
      // (and with god mode's edits laid again: what's grown seen from afar)
      const again = n === 0 ? 80 : size / 10;
      if (r.asked || (r.at && r.v === editsVersion && Math.hypot(x - r.at.x, z - r.at.z) < again)) continue;
      const cx = Math.round(x / (step * 4)) * step * 4;
      const cz = Math.round(z / (step * 4)) * step * 4;
      const v = editsVersion;
      r.asked = true;
      const tr = n === 0 ? this.treeSpec : null;
      void this.ask({
        x0: cx - size / 2,
        z0: cz - size / 2,
        n: size / step + 1,
        step,
        near: { cx: x, cz: z, r: this.near },
        trees: tr ? { cx: x, cz: z, r0: this.near + 80, r1: tr.r1, cell: tr.cell } : null,
      }).then((d) => {
        if (this.gone || !this.rings.includes(r)) return;
        r.asked = false;
        r.at = { x: cx, z: cz };
        r.v = v;
        this.drop(r.mesh);
        r.mesh = this.ringMesh(r, n, d);
        this.root.add(r.mesh);
        if (n === 0 && tr) this.treesFrom(d.trees);
      });
    }
  }

  private ringMesh(r: Ring, n: number, d: FarLandData): Object3D {
    const { size, step } = r.spec;
    const N = size / step + 1;
    const x0 = (r.at?.x ?? 0) - size / 2;
    const z0 = (r.at?.z ?? 0) - size / 2;
    const pos = new Float32Array(N * N * 3);
    const col = new Float32Array(N * N * 3);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        pos[k * 3] = x0 + i * step;
        pos[k * 3 + 1] = d.h[k];
        pos[k * 3 + 2] = z0 + j * step;
        // (sRGB bytes to three's linear)
        for (let q = 0; q < 3; q++) col[k * 3 + q] = (d.c[k * 3 + q] / 255) ** 2.2;
      }
    const idx: number[] = [];
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const p = j * N + i;
        idx.push(p, p + N, p + 1, p + 1, p + N, p + N + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // (where the ring inside is now — a step in from its edge, the two a little over each other there)
    const hole = () => {
      const inner = this.rings[n - 1];
      const h = r.hole.value;
      if (!inner?.at || !inner.mesh) h.set(1, 0, 0, 0);
      else {
        const e = inner.spec.size / 2 - inner.spec.step;
        h.set(inner.at.x - e, inner.at.z - e, inner.at.x + e, inner.at.z + e);
      }
    };
    if (!FAR_TILES) {
      const m = new Mesh(g, r.mat);
      m.frustumCulled = false;
      m.renderOrder = -5;
      m.onBeforeRender = hole;
      return m;
    }
    // (plan 161 phase 6: the ring in RING_TILES² tiles, each drawn only when the far camera sees it — the ring was
    // one mesh drawn all round, three quarters of it behind you — and without the cells nothing of which can show
    // while it stands: the first ring's under the near land (drawn over it), an outer one's under the ring inside
    // (cut by `farHole`), each as far as the camera can go before it's made again, and some)
    const again = n === 0 ? 80 : size / 10;
    let under: (cx: number, cz: number, h: number) => boolean = () => false;
    const ax = r.at?.x ?? 0;
    const az = r.at?.z ?? 0;
    if (n === 0) {
      // (the near land round where the camera was when the ring was asked: the ring's middle, near enough)
      // (the ring's middle is the camera's place snapped to 4 steps: up to 2 steps off each way)
      const R = this.near - again - 2 * step - 40 - 2 * step * Math.SQRT2;
      // (and only where the near land is: on the land's drawn regions — past their edge the far land is all there is)
      if (R > 0)
        under = (cx, cz, h) =>
          Math.hypot(Math.abs(cx - ax) + h, Math.abs(cz - az) + h) < R &&
          inLandDrawn(cx - h, cz - h) &&
          inLandDrawn(cx + h, cz - h) &&
          inLandDrawn(cx - h, cz + h) &&
          inLandDrawn(cx + h, cz + h);
    } else {
      const inner = this.rings[n - 1];
      const ia = n - 1 === 0 ? 80 : inner.spec.size / 10;
      // (both rings' middles the camera's place snapped to 4 of their steps: up to 2 steps off each way)
      const e = inner.spec.size / 2 - inner.spec.step - again - ia - 2 * inner.spec.step - 2 * step;
      if (e > 0) under = (cx, cz, h) => Math.abs(cx - ax) + h < e && Math.abs(cz - az) + h < e;
    }
    const group = new Group();
    const T = RING_TILES;
    const per = Math.ceil((N - 1) / T);
    for (let tj = 0; tj < T; tj++)
      for (let ti = 0; ti < T; ti++) {
        const ti0 = tj * per;
        const ii0 = ti * per;
        const tIdx: number[] = [];
        const box = new Box3();
        for (let j = ti0; j < Math.min(N - 1, ti0 + per); j++)
          for (let i = ii0; i < Math.min(N - 1, ii0 + per); i++) {
            const cx = x0 + (i + 0.5) * step;
            const cz = z0 + (j + 0.5) * step;
            if (under(cx, cz, step / 2)) continue;
            const p = j * N + i;
            tIdx.push(p, p + N, p + 1, p + 1, p + N, p + N + 1);
            for (const q of [p, p + 1, p + N, p + N + 1])
              box.expandByPoint(_v.set(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]));
          }
        if (!tIdx.length) continue;
        const tg = new BufferGeometry();
        for (const a of ["position", "color", "normal"]) tg.setAttribute(a, g.getAttribute(a));
        tg.setIndex(tIdx);
        const m = new Mesh(tg, r.mat);
        m.frustumCulled = false;
        m.renderOrder = -5;
        m.onBeforeRender = hole;
        m.userData.box = box;
        group.add(m);
      }
    return group;
  }

  private treesFrom(t: Float32Array) {
    if (!this.treeGeo) return;
    this.dropTrees();
    const n = t.length / 4;
    const im = new InstancedMesh(this.treeGeo, this.treeMat, Math.max(1, n));
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const p = new Vector3();
    const s = new Vector3();
    for (let i = 0; i < n; i++) {
      q.setFromAxisAngle(up, (t[i * 4] * 7.3 + t[i * 4 + 2] * 3.1) % (Math.PI * 2));
      p.set(t[i * 4], t[i * 4 + 1], t[i * 4 + 2]);
      s.setScalar(t[i * 4 + 3] * 1.45);
      im.setMatrixAt(i, m.compose(p, q, s));
    }
    im.count = n;
    im.frustumCulled = false;
    im.renderOrder = -5;
    const group = new Group();
    if (!FAR_TILES) group.add(im);
    else {
      // (plan 161 phase 6: a mesh a TREE_TILE square, each drawn only when the far camera sees it — ~23,000 trees
      // drawn all round you, three in four behind)
      this.treeGeo.boundingSphere ?? this.treeGeo.computeBoundingSphere();
      const rad = (this.treeGeo.boundingSphere?.radius ?? 10) + (this.treeGeo.boundingSphere?.center.length() ?? 0);
      const by = new Map<string, number[]>();
      for (let i = 0; i < n; i++) {
        const k = `${Math.floor(t[i * 4] / TREE_TILE)},${Math.floor(t[i * 4 + 2] / TREE_TILE)}`;
        let l = by.get(k);
        if (!l) {
          l = [];
          by.set(k, l);
        }
        l.push(i);
      }
      const all = im.instanceMatrix.array as Float32Array;
      for (const l of by.values()) {
        const tm = new InstancedMesh(this.treeGeo, this.treeMat, l.length);
        const arr = tm.instanceMatrix.array as Float32Array;
        const box = new Box3();
        for (const [o, i] of l.entries()) {
          arr.set(all.subarray(i * 16, i * 16 + 16), o * 16);
          const r = rad * t[i * 4 + 3] * 1.45;
          box.expandByPoint(_v.set(t[i * 4] - r, t[i * 4 + 1] - r, t[i * 4 + 2] - r));
          box.expandByPoint(_v.set(t[i * 4] + r, t[i * 4 + 1] + r, t[i * 4 + 2] + r));
        }
        tm.count = l.length;
        tm.frustumCulled = false;
        tm.renderOrder = -5;
        tm.userData.box = box;
        group.add(tm);
      }
      im.dispose();
    }
    this.trees = group;
    this.root.add(group);
  }

  /** A frame: its projection from the camera's, its haze the scene fog's (hidden in the morning
   *  fog's wall and a storm: `seen` 0). */
  frame(camera: PerspectiveCamera, fog: Fog | null, seen: number) {
    this.root.visible = seen > 0.02 && !!fog;
    if (!fog || !this.root.visible) return;
    const c = this.farCam;
    c.fov = camera.fov;
    c.aspect = camera.aspect;
    c.zoom = camera.zoom;
    c.near = 20;
    c.far = 60000;
    c.updateProjectionMatrix();
    this.u.farProj.value.copy(c.projectionMatrix);
    // (plan 161 phase 6: the tiles the far camera sees — its projection with the camera's view)
    if (FAR_TILES) {
      camera.updateMatrixWorld();
      _m.multiplyMatrices(c.projectionMatrix, camera.matrixWorldInverse.copy(camera.matrixWorld).invert());
      _f.setFromProjectionMatrix(_m);
      this.root.updateMatrixWorld();
      const see = (o: Object3D) => {
        const b = o.userData.box as Box3 | undefined;
        o.visible = !b || _f.intersectsBox(_b.copy(b).applyMatrix4(o.matrixWorld));
      };
      for (const r of this.rings) for (const o of r.mesh?.children ?? []) see(o);
      for (const o of this.trees?.children ?? []) see(o);
    }
    this.u.hazeNear.value = fog.near;
    this.u.hazeFar.value = fog.far;
    this.u.hazeCol.value.copy(fog.color);
  }

  dispose() {
    this.gone = true;
    this.worker?.terminate();
    for (const r of this.rings) {
      this.drop(r.mesh);
      r.mat.dispose();
    }
    this.dropTrees();
    this.mat.dispose();
    this.treeMat.dispose();
    this.root.removeFromParent();
  }
}
