import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { skyLit } from "./model";

// Plan 161 phase 4 (F1, F7) — every far car of a body drawn at once. A far file (build_cars.py build_far: a body's
// outline, ~1.5–2.4k triangles in 15–21 materials) made one primitive when it's in — each material's colour, its
// roughness and metalness on its points, the paint marked to take each car's own colour — and drawn as one
// InstancedMesh for every car showing it: a far car was 11–14 draws (each material, each in the shadow pass), the
// street's dozen ~150; now a body's worth is 2. A car with a livery keeps its own (its zones' pictures), and so does
// anything not plain far (cars.ts decides). Each car still has its own empty root, placed and shown as before: the
// fleet reads them once a frame (sync).

/** One far car among its body's: its own root to place and show (empty — the instance is drawn from it). */
export interface FarSlot {
  root: Group;
  ready: () => boolean;
  dispose: () => void;
}

/** (a livery's) what's drawn over a body's far outline: each painted zone, its picture's material */
export interface FarExtra {
  geo: BufferGeometry;
  mat: Material;
}
/** A livery among a body's far cars: its key (cars with the same one drawn together) and its zones, made from the file. */
export interface FarLook {
  key: string;
  make: (scene: Group) => FarExtra[];
}

interface Batch {
  file: string;
  mesh: InstancedMesh | null;
  /** (a livery's zones, each drawn for every car of the batch — the body's matrices shared) */
  extras: FarExtra[];
  extraMeshes: InstancedMesh[];
  slots: Set<Slot>;
  /** the merged file once in */
  geo: BufferGeometry | null;
  mat: MeshStandardMaterial | null;
  /** what was last written (skips the upload when nothing moved) */
  sig: number;
}
interface Slot {
  root: Group;
  colour: Color;
  batch: Batch;
  /** what a shot's ray meets (cars.ts: the roots' visible meshes) — never drawn */
  hit: Mesh | null;
}
/** (the shot's proxy's: there, never drawn — three draws nothing whose material isn't visible) */
const UNSEEN = new MeshBasicMaterial({ visible: false });

const _m = new Matrix4();
const TURN = new Matrix4().makeRotationY(Math.PI);

export class FarFleet {
  private readonly batches = new Map<string, Batch>();
  private dead = false;

  constructor(
    /** where the cars are (their roots' parent: the instances are drawn in its space) */
    private readonly parent: Object3D,
    /** the file, prepared as the cars' are, when it's in (glb.ts hold) */
    private readonly load: (file: string, then: (scene: Group) => void, gone: () => boolean) => void,
    private readonly release: (file: string) => void,
  ) {}

  /** A far car of `file`'s, in `colour` — and `look`'s livery over it (those with the same drawn together). */
  add(file: string, colour: number, look?: FarLook): FarSlot {
    const key = look ? `${file}|${look.key}` : file;
    let b = this.batches.get(key);
    if (!b) {
      const nb: Batch = {
        file,
        mesh: null,
        extras: [],
        extraMeshes: [],
        slots: new Set(),
        geo: null,
        mat: null,
        sig: Number.NaN,
      };
      b = nb;
      this.batches.set(key, nb);
      this.load(
        file,
        (scene) => {
          if (this.dead) return;
          nb.geo = mergedFar(scene);
          nb.mat = farMaterial();
          if (look) nb.extras = look.make(scene);
        },
        () => this.dead,
      );
    }
    const s: Slot = { root: new Group(), colour: new Color(colour), batch: b, hit: null };
    s.root.name = "far-slot";
    b.slots.add(s);
    const bb = b;
    return {
      root: s.root,
      ready: () => !!bb.geo,
      dispose: () => {
        bb.slots.delete(s);
        s.root.removeFromParent();
      },
    };
  }

  /** Once a frame, after the cars are placed: each body's instances from its cars' roots (placed, shown). */
  sync(): void {
    for (const b of this.batches.values()) {
      if (!b.geo || !b.mat) continue;
      let n = 0;
      for (const s of b.slots) if (s.root.visible && s.root.parent) n++;
      if (!b.mesh || b.mesh.instanceMatrix.count < n) this.grow(b, n);
      const mesh = b.mesh as InstancedMesh;
      let i = 0;
      let sig = n;
      for (const s of b.slots) {
        const r = s.root;
        if (!s.hit) {
          s.hit = new Mesh(b.geo, UNSEEN);
          s.hit.name = "far-hit";
          s.hit.rotation.y = Math.PI;
          s.hit.castShadow = false;
          r.add(s.hit);
        }
        if (!r.visible || !r.parent) continue;
        r.updateMatrix();
        _m.multiplyMatrices(r.matrix, TURN);
        mesh.setMatrixAt(i, _m);
        mesh.setColorAt(i, s.colour);
        const e = r.matrix.elements;
        sig += (e[12] + e[13] * 3 + e[14] * 7 + e[0] * 11 + e[2] * 13) * (i + 1) + s.colour.r + s.colour.g * 2;
        i++;
      }
      mesh.count = n;
      mesh.visible = n > 0;
      for (const x of b.extraMeshes) {
        x.count = n;
        x.visible = n > 0;
      }
      if (sig !== b.sig) {
        b.sig = sig;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
  }

  private grow(b: Batch, n: number) {
    const cap = Math.max(8, 2 ** Math.ceil(Math.log2(Math.max(1, n))));
    b.mesh?.removeFromParent();
    b.mesh?.dispose();
    const mesh = new InstancedMesh(b.geo as BufferGeometry, b.mat as MeshStandardMaterial, cap);
    mesh.name = `far-fleet:${b.file}`;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.setColorAt(0, new Color(1, 1, 1));
    mesh.instanceColor?.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    // (spread over the whole view: its sphere is every car's — never worth the walk)
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.farFleet = true;
    b.mesh = mesh;
    b.sig = Number.NaN;
    this.parent.add(mesh);
    // (a livery's zones: the body's matrices, the same buffer — moved with it, uploaded once)
    for (const x of b.extraMeshes) {
      x.removeFromParent();
      x.dispose();
    }
    b.extraMeshes = b.extras.map((e) => {
      const x = new InstancedMesh(e.geo, e.mat, cap);
      x.instanceMatrix = mesh.instanceMatrix;
      x.name = `far-fleet-zone:${b.file}`;
      x.count = 0;
      x.frustumCulled = false;
      x.castShadow = false;
      x.receiveShadow = true;
      x.userData.farFleet = true;
      this.parent.add(x);
      return x;
    });
  }

  /** (the bench's read) how many far cars, drawn in how many batches */
  get stats(): { cars: number; batches: number } {
    let cars = 0;
    let batches = 0;
    for (const b of this.batches.values()) {
      if (b.mesh?.visible) batches += 1 + b.extraMeshes.length;
      cars += b.mesh?.count ?? 0;
    }
    return { cars, batches };
  }

  dispose(): void {
    this.dead = true;
    for (const b of this.batches.values()) {
      b.mesh?.removeFromParent();
      b.mesh?.dispose();
      b.geo?.dispose();
      b.mat?.dispose();
      for (const x of b.extraMeshes) x.removeFromParent();
      for (const e of b.extras) {
        e.geo.dispose();
        e.mat.dispose();
      }
      this.release(b.file);
    }
    this.batches.clear();
  }
}

/** A far file as one geometry: every mesh but the livery's zones, in the file's frame; each point its material's
 *  colour (the paint's white, marked `farPaint`), roughness and metalness (`farRM`). */
export function mergedFar(scene: Group): BufferGeometry {
  scene.updateMatrixWorld(true);
  const inv = new Matrix4().copy(scene.matrixWorld).invert();
  const parts: BufferGeometry[] = [];
  scene.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as MeshStandardMaterial;
    const name = mat?.name ?? "";
    if (name.startsWith("zone_")) return;
    const src = m.geometry;
    const g = src.index ? src.toNonIndexed() : src.clone();
    // (plan 162 phase 6: a baked far file's points carry their own look — glb.ts baked)
    const own = !!g.getAttribute("farRM");
    const KEEP = own ? ["position", "normal", "color", "farRM", "farPaint"] : ["position", "normal"];
    for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
    g.morphAttributes = {};
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    g.applyMatrix4(_m.copy(inv).multiply(m.matrixWorld));
    if (!own) lookOn(g, mat, name === "paint");
    parts.push(g);
  });
  const out = mergeGeometries(parts, false) as BufferGeometry;
  for (const p of parts) p.dispose();
  out.computeBoundingSphere();
  return out;
}

/** `g`'s points given `mat`'s look — its colour (white for the paint, `farPaint` set: each car's colour on it), its
 *  roughness and metalness (`farRM`) — for farMaterial. (glb.ts collapse fills its own the same way.) */
export function lookOn(g: BufferGeometry, mat: MeshStandardMaterial | undefined, paint: boolean): void {
  const n = g.getAttribute("position").count;
  const c = paint ? new Color(1, 1, 1) : (mat?.color ?? new Color(0.5, 0.5, 0.5));
  const col = new Float32Array(n * 3);
  const rm = new Float32Array(n * 2);
  const pf = new Float32Array(n);
  const rough = mat?.roughness ?? 0.5;
  const metal = mat?.metalness ?? 0;
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    rm[i * 2] = rough;
    rm[i * 2 + 1] = metal;
    pf[i] = paint ? 1 : 0;
  }
  g.setAttribute("color", new BufferAttribute(col, 3));
  g.setAttribute("farRM", new BufferAttribute(rm, 2));
  g.setAttribute("farPaint", new BufferAttribute(pf, 1));
}

/** The far cars' one material: the points' own colour, roughness and metalness; the paint × each car's colour (the
 *  instance's; one alone, `paint`'s — plan 162's baked far file on a car of its own, glb.ts buildFar). */
export function farMaterial(paint?: Color): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  m.name = "far-fleet";
  const uPaint = { value: paint ?? new Color(1, 1, 1) };
  m.userData.farPaint = uPaint;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFarPaint = uPaint;
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute vec2 farRM;\nattribute float farPaint;\nuniform vec3 uFarPaint;\nvarying vec2 vFarRM;",
      )
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
vFarRM = farRM;
#ifdef USE_INSTANCING_COLOR
	vColor.xyz = mix( color.xyz, color.xyz * instanceColor.xyz, farPaint );
#else
	vColor.xyz = mix( color.xyz, color.xyz * uFarPaint, farPaint );
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vFarRM;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = vFarRM.x;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFarRM.y;");
  };
  m.customProgramCacheKey = () => "far-fleet";
  skyLit(m);
  return m;
}
