// Still pieces drawn merged, one mesh per material (docs/plan/38-the-lag.md).
//
// Draws are what an indoor 3D frame is made of: every mesh is one (twice with the sun's
// shadow), and the stairwells, the lifts, the floors' walls and the parked cars are built
// of hundreds of small ones. Pieces that never move, never change material and never hide
// on their own are drawn the same merged: their triangles where they stand, one mesh per
// material and shadow settings. What moves (doors, wheels), switches (lit buttons) or is
// see-through (drawn in order with what's behind it) stays as it was.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  type Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  NearestFilter,
  type Object3D,
  RGBAFormat,
  type Side,
  Vector3,
} from "three";

const plain = new Mesh().onBeforeRender;
const IDENTITY = new Matrix4();

// a mesh that may be drawn merged: plain, opaque, one material, nothing hanging off it
function mergeable(m: Mesh, root: Object3D, seeThrough = false): boolean {
  return (
    !!m.isMesh &&
    !(m as { isSkinnedMesh?: boolean }).isSkinnedMesh &&
    !(m as { isInstancedMesh?: boolean }).isInstancedMesh &&
    !Array.isArray(m.material) &&
    (seeThrough || !m.material.transparent) &&
    !m.morphTargetInfluences &&
    m.onBeforeRender === plain &&
    m.frustumCulled &&
    m.layers.mask === root.layers.mask &&
    !m.children.length
  );
}

// ── plan 164 phase 6: plain-coloured pieces, one draw whatever their colours ──
// A place built of painted pieces — the Kart Park's stands, a street's props — has a material a colour and a finish:
// merged a material at a time it was still 33 draws a cell there, and a piece alone with its colour in a cell
// wasn't merged at all (117 draws of the park, seen from Main Street). A plain piece — a standard material with a
// colour, a roughness and a metalness and nothing else — can be drawn by one material instead: its colour on its
// points, its roughness and metalness read from a picture a texel a finish (three's own roughnessMap and
// metalnessMap: no shader of ours), by a uv that's the same all over the piece. The same light on the same
// triangles; the finish to 1/255.

/** A piece drawn by a paint material: which, its own colour, and its finish's place in the palette. */
interface Paint {
  mat: Material;
  color: Color;
  u: number;
}
/** A place's paint materials, by what's left of a look without its colour and finish (its owner frees them). */
export type Paints = Map<string, Material>;

const PALETTE = 256;
let palette: { tex: DataTexture; at: Map<number, number> } | null = null;
// a finish's place in the palette (0…255; null: it's full — that piece keeps its own material)
function finishAt(rough: number, metal: number): number | null {
  if (!palette) {
    const tex = new DataTexture(new Uint8Array(PALETTE * 4), PALETTE, 1, RGBAFormat);
    tex.magFilter = NearestFilter;
    tex.minFilter = NearestFilter;
    tex.generateMipmaps = false;
    palette = { tex, at: new Map() };
  }
  const g = Math.round(Math.min(1, Math.max(0, rough)) * 255);
  const b = Math.round(Math.min(1, Math.max(0, metal)) * 255);
  const k = g * 256 + b;
  let i = palette.at.get(k);
  if (i === undefined) {
    i = palette.at.size;
    if (i >= PALETTE) return null;
    palette.at.set(k, i);
    // (three reads roughness from green, metalness from blue)
    const d = palette.tex.image.data as Uint8Array;
    d[i * 4 + 1] = g;
    d[i * 4 + 2] = b;
    d[i * 4 + 3] = 255;
    palette.tex.needsUpdate = true;
  }
  return i;
}

/** What's left of a plain material's look without its colour, roughness and metalness — or null: not one paint can
 *  draw (a picture, colours on its points already, see-through, lit of itself, a look of its own). */
function paintKey(m: Material): string | null {
  const x = m as MeshStandardMaterial;
  if (m.type !== "MeshStandardMaterial" || x.map || m.vertexColors || m.transparent || m.alphaTest) return null;
  if (x.emissiveIntensity && x.emissive.getHex()) return null;
  if (lookKey(m) === null) return null;
  return [
    x.flatShading,
    m.side,
    m.shadowSide,
    m.polygonOffset,
    m.polygonOffsetFactor,
    m.polygonOffsetUnits,
    m.depthWrite,
    m.depthTest,
    x.fog,
    m.toneMapped,
    m.visible,
    x.wireframe,
    m.blending,
    m.colorWrite,
    x.envMapIntensity,
  ].join("|");
}

// the paint for `m`'s kind of look: `m` again, white, every finish's — its colour and finish come from the piece
function paintFor(paints: Paints, key: string, m: Material): Material {
  let p = paints.get(key);
  if (!p) {
    const c = m.clone() as MeshStandardMaterial;
    c.name = "paint";
    c.color.setRGB(1, 1, 1);
    c.vertexColors = true;
    c.roughness = 1;
    c.metalness = 1;
    c.roughnessMap = (palette as NonNullable<typeof palette>).tex;
    c.metalnessMap = c.roughnessMap;
    p = c;
    paints.set(key, p);
  }
  return p;
}

// a piece's geometry (its own copy, not indexed) as a paint draws it: its places and normals, its colour on every
// point (16 bits a channel: a dark paint is a small number), its finish's texel as its uv
function painted(geo: BufferGeometry, p: Paint): BufferGeometry {
  const pos = geo.getAttribute("position");
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  const out = new BufferGeometry();
  out.setAttribute("position", pos);
  out.setAttribute("normal", geo.getAttribute("normal"));
  const n = pos.count;
  const col = new Uint16Array(n * 3);
  const r = Math.round(Math.min(1, Math.max(0, p.color.r)) * 65535);
  const g = Math.round(Math.min(1, Math.max(0, p.color.g)) * 65535);
  const b = Math.round(Math.min(1, Math.max(0, p.color.b)) * 65535);
  const uv = new Float32Array(n * 2);
  const u = (p.u + 0.5) / PALETTE;
  for (let i = 0; i < n; i++) {
    col[i * 3] = r;
    col[i * 3 + 1] = g;
    col[i * 3 + 2] = b;
    uv[i * 2] = u;
    uv[i * 2 + 1] = 0.5;
  }
  out.setAttribute("color", new BufferAttribute(col, 3, true));
  out.setAttribute("uv", new BufferAttribute(uv, 2));
  return out;
}

// `list` grouped by material, shadows and attributes; each group of two or more drawn as one
// mesh added to `into` (`xf`: a mesh's matrix into `into`, or null: its points as they are).
// Returns the new meshes and the ones that went into them. (`paint`: the pieces a paint draws —
// grouped by their paint, whatever their own materials.)
function mergeGroups(
  list: Mesh[],
  into: Object3D,
  xf: ((m: Mesh) => Matrix4) | null,
  paint: Map<Mesh, Paint> | null = null,
): { meshes: Mesh[]; used: Mesh[] } {
  const groups = new Map<string, Mesh[]>();
  for (const m of list) {
    const p = paint?.get(m);
    const attrs = p ? "paint" : Object.keys(m.geometry.attributes).sort().join(",");
    const key = `${((p ? p.mat : m.material) as { uuid: string }).uuid}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}|${attrs}`;
    let g = groups.get(key);
    if (!g) {
      g = [];
      groups.set(key, g);
    }
    g.push(m);
  }
  const meshes: Mesh[] = [];
  const used: Mesh[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const geos = g.map((m) => {
      const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      geo.clearGroups();
      const t = xf?.(m);
      if (t && !t.equals(IDENTITY)) {
        geo.applyMatrix4(t);
        // (plan 161 phase 4: a mirrored piece — a car's left bumper end, its other door's trim — turned round as it's
        // moved: three draws one alone with its faces the other way, merged it was drawn from behind, lit dark)
        if (t.determinant() < 0) turnRound(geo);
      }
      const p = paint?.get(m);
      return p ? painted(geo, p) : geo;
    });
    const one = concat(geos);
    for (const geo of geos) geo.dispose();
    if (!one) continue;
    one.computeBoundingSphere();
    const first = g[0];
    const mesh = new Mesh(one, paint?.get(first)?.mat ?? first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.name = "still";
    into.add(mesh);
    meshes.push(mesh);
    used.push(...g);
  }
  return { meshes, used };
}

// a non-indexed geometry's triangles the other way round (each one's second and third points swapped, every attribute)
function turnRound(geo: BufferGeometry) {
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.getAttribute(name) as BufferAttribute;
    if (!a.isBufferAttribute) continue;
    const arr = a.array;
    const s = a.itemSize;
    for (let i = 0; i + 2 < a.count; i += 3)
      for (let c = 0; c < s; c++) {
        const p = (i + 1) * s + c;
        const q = (i + 2) * s + c;
        const x = arr[p];
        arr[p] = arr[q];
        arr[q] = x;
      }
  }
}

// gone for good: out of the scene, their geometry freed unless something left still draws it
function drop(root: Object3D, gone: Mesh[]) {
  for (const m of gone) m.removeFromParent();
  const kept = new Set<BufferGeometry>();
  root.traverse((o) => {
    if ((o as Mesh).isMesh) kept.add((o as Mesh).geometry);
  });
  for (const m of gone) if (!kept.has(m.geometry)) m.geometry.dispose();
}

const ownMatrix = (m: Mesh) => {
  m.updateMatrix();
  return m.matrix;
};

/** Merges the still meshes that are `root`'s own children (not those in `keep`; nothing
 *  inside a group — a group may be moved). Returns how many meshes went into merged ones. */
export function mergeStatic(root: Object3D, keep: Iterable<Object3D> = []): number {
  const kept = new Set(keep);
  const list = root.children.filter((c) => !kept.has(c) && c.visible && mergeable(c as Mesh, root)) as Mesh[];
  const { used } = mergeGroups(list, root, ownMatrix);
  drop(root, used);
  return used.length;
}

/** The given meshes drawn as one mesh per material and shadow settings in `into`'s space
 *  (`xf`: a mesh's matrix into it), added to `into`; the originals are left as they are —
 *  `used` says which went in (hide them). See-through ones (unless `seeThrough`), and ones alone with their
 *  material, aren't merged. */
export function mergeWith(
  meshes: Mesh[],
  into: Object3D,
  xf: (m: Mesh) => Matrix4,
  seeThrough = false, // (see-through ones too: they blend among themselves in the one mesh — a car's glass)
): { meshes: Mesh[]; used: Mesh[] } {
  return mergeGroups(
    meshes.filter((m) => mergeable(m, into, seeThrough)),
    into,
    xf,
  );
}

/** The given meshes (each `into`'s own child) drawn as one mesh per material and shadow
 *  settings, added to `into`; the originals are left as they are (hide them). See-through
 *  ones (merged, they'd blend in another order), and ones alone with their material,
 *  aren't merged. */
export function mergeMeshes(meshes: Mesh[], into: Object3D): Mesh[] {
  const list = meshes.filter((m) => m.parent === into && mergeable(m, into));
  return mergeGroups(list, into, ownMatrix).meshes;
}

// Non-indexed geometries one after the other, attribute by attribute (what three's
// mergeGeometries does for these, without pulling its module into this chunk: ~12 KB).
// null if they don't line up (another attribute, size, type or morphs).
function concat(geos: BufferGeometry[]): BufferGeometry | null {
  const first = geos[0];
  const names = Object.keys(first.attributes);
  for (const g of geos) {
    if (g.index || Object.keys(g.morphAttributes).length) return null;
    if (Object.keys(g.attributes).length !== names.length) return null;
    for (const n of names) {
      const a = g.getAttribute(n) as BufferAttribute | undefined;
      const b = first.getAttribute(n) as BufferAttribute;
      if (!a?.isBufferAttribute || a.itemSize !== b.itemSize || a.normalized !== b.normalized) return null;
      if (a.array.constructor !== b.array.constructor) return null;
    }
  }
  const out = new BufferGeometry();
  for (const n of names) {
    const b = first.getAttribute(n) as BufferAttribute;
    let len = 0;
    for (const g of geos) len += (g.getAttribute(n) as BufferAttribute).array.length;
    const Arr = b.array.constructor as Float32ArrayConstructor;
    const arr = new Arr(len);
    let at = 0;
    for (const g of geos) {
      const src = (g.getAttribute(n) as BufferAttribute).array as Float32Array;
      arr.set(src, at);
      at += src.length;
    }
    out.setAttribute(n, new BufferAttribute(arr, b.itemSize, b.normalized));
  }
  return out;
}

/** A model that stands still from now on (a parked car): its meshes that already sit at its
 *  origin — every group between them and `root` at its origin too — merged one mesh per
 *  material and shadow settings, their points kept to the bit (shaders that work from a
 *  mesh's own coordinates, like a car's wear, see the same numbers). Fewer meshes to draw and
 *  fewer nodes for every pass to walk. Nothing in `keep` is touched. */
export function mergeStill(root: Object3D, keep: Iterable<Object3D> = []): number {
  const kept = new Set(keep);
  const found: Mesh[] = [];
  const walk = (o: Object3D) => {
    for (const c of o.children) {
      if (kept.has(c) || !c.visible) continue;
      c.updateMatrix();
      if (!c.matrix.equals(IDENTITY)) continue;
      if ((c as Mesh).isMesh) {
        if (mergeable(c as Mesh, root)) found.push(c as Mesh);
      } else walk(c);
    }
  };
  walk(root);
  const { used } = mergeGroups(found, root, null);
  drop(root, used);
  return used.length;
}

/** (plan 161 phase 6) A whole built place that never moves (the Kart Park's stands, paddock, rack): every still mesh
 *  under `root` at any depth — not one `keep` says to leave, nor anything under it, nor an LOD's — drawn merged a
 *  material at a time in `root`'s space, a `cell` m square at a time (each still culled on its own). Its pieces were
 *  each a draw: a kart on the rack ~60 with its ink. Returns how many meshes went into merged ones. */
export function mergeDeep(
  root: Object3D,
  keep: (o: Object3D) => boolean,
  cell = 48,
  /** materials that change after (a glow turned up at night): never taken as another's look */
  own: ReadonlySet<Material> = new Set(),
  /** (plan 164 phase 6) its plain-coloured pieces drawn by these paints, whatever their colours (made as needed) */
  paints: Paints | null = null,
  /** (plan 164 phase 6) what's left alone in its cell after — a lamp head with its own glow, a mast — merged across
   *  the whole place, a material at a time: a few triangles each, drawn as one whatever the view */
  rest = false,
): number {
  const s = mergeDeepSteps(root, keep, cell, own, undefined, paints, rest);
  let n = 0;
  for (let r = s.step(); r; r = s.step()) n += r.used;
  return n;
}

/** (plan 164 phase 10) A merged place seen whole from afar: its merged meshes (`root`'s own "still" ones, as
 *  mergeDeep leaves them) that share a material, shadows and layout — a cell's each, a draw each — given one set of
 *  points between them: each cell's mesh draws its own run of it (its bounds its own: culled a cell at a time, as
 *  before), and a `whole` mesh, hidden, draws all of it in one. Nothing is copied twice and no pixel changes: whoever
 *  shows the whole hides the cells (parts/culling.ts kartFar: from past the place, where every cell is in view or
 *  none is). */
export function wholeOf(root: Object3D): { cells: Mesh[]; whole: Mesh[]; dispose(): void } {
  const groups = new Map<string, Mesh[]>();
  for (const c of root.children) {
    const m = c as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (!m.isMesh || m.name !== "still" || !m.visible || Array.isArray(m.material)) continue;
    if (m.isInstancedMesh || m.isSkinnedMesh || m.children.length) continue;
    const g = m.geometry;
    if (g.index || g.groups.length || Object.keys(g.morphAttributes).length) continue;
    if (g.drawRange.start !== 0 || g.drawRange.count !== Number.POSITIVE_INFINITY) continue;
    m.updateMatrix();
    if (!m.matrix.equals(IDENTITY)) continue;
    let plain = true;
    const layout = Object.keys(g.attributes)
      .sort()
      .map((n) => {
        const a = g.getAttribute(n) as BufferAttribute;
        if (!a.isBufferAttribute) plain = false;
        return `${n}:${a.itemSize}:${a.array?.constructor.name}:${a.normalized}`;
      })
      .join(",");
    if (!plain || !g.getAttribute("position")) continue;
    // (not by what casts: the whole casts nothing, and each cell keeps its own)
    const key = `${(m.material as Material).uuid}|${m.receiveShadow}|${m.renderOrder}|${m.layers.mask}|${layout}`;
    const l = groups.get(key);
    if (l) l.push(m);
    else groups.set(key, [m]);
  }
  const cells: Mesh[] = [];
  const whole: Mesh[] = [];
  const made: BufferGeometry[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const first = list[0];
    const names = Object.keys(first.geometry.attributes);
    let total = 0;
    const from: number[] = [];
    for (const m of list) {
      from.push(total);
      total += m.geometry.getAttribute("position").count;
    }
    const all = new BufferGeometry();
    for (const n of names) {
      const b = first.geometry.getAttribute(n) as BufferAttribute;
      const Arr = b.array.constructor as Float32ArrayConstructor;
      const arr = new Arr(total * b.itemSize);
      for (const [i, m] of list.entries())
        arr.set((m.geometry.getAttribute(n) as BufferAttribute).array as Float32Array, from[i] * b.itemSize);
      all.setAttribute(n, new BufferAttribute(arr, b.itemSize, b.normalized));
    }
    for (const [i, m] of list.entries()) {
      const old = m.geometry;
      old.boundingSphere ?? old.computeBoundingSphere();
      old.boundingBox ?? old.computeBoundingBox();
      const g = new BufferGeometry();
      for (const n of names) g.setAttribute(n, all.getAttribute(n));
      g.setDrawRange(from[i], old.getAttribute("position").count);
      // (its own bounds, not the run's whole: three would work them out from every point there is)
      g.boundingSphere = old.boundingSphere?.clone() ?? null;
      g.boundingBox = old.boundingBox?.clone() ?? null;
      g.userData = { ...old.userData };
      m.geometry = g;
      old.dispose();
      made.push(g);
      cells.push(m);
    }
    all.userData = { ...first.geometry.userData };
    all.computeBoundingSphere();
    all.computeBoundingBox();
    made.push(all);
    const mesh = new Mesh(all, first.material);
    // (seen from afar only: past the sun's maps — the cells cast, as they did)
    mesh.castShadow = false;
    mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder;
    mesh.layers.mask = first.layers.mask;
    mesh.name = "whole";
    mesh.visible = false;
    root.add(mesh);
    whole.push(mesh);
  }
  return {
    cells,
    whole,
    dispose() {
      for (const g of made) g.dispose();
      for (const m of whole) m.removeFromParent();
    },
  };
}

/** (plan 163 phase 1) mergeDeep a cell at a time: what's to merge gathered now (and each piece's look shared), each
 *  `step()` one cell's merged — the new meshes, how many went in — null when done, or when `root` has left the scene
 *  (a district let go before it's through). A district's ~1,000 pieces at once were a frame's worth of copying. */
export function mergeDeepSteps(
  root: Object3D,
  keep: (o: Object3D) => boolean,
  cell = 48,
  own: ReadonlySet<Material> = new Set(),
  /** only what's under these (each `root`'s own child or deeper): a building's pieces of a district (default: all) */
  from?: readonly Object3D[],
  /** (plan 164 phase 6) the place's paints: its plain-coloured pieces merged whatever their colours (null: a material
   *  at a time, as ever) */
  paints: Paints | null = null,
  rest = false,
): { readonly cells: number; step(): { meshes: Mesh[]; used: number } | null } {
  root.updateMatrixWorld(true);
  const inv = new Matrix4().copy(root.matrixWorld).invert();
  const by = new Map<string, Mesh[]>();
  const at = new Vector3();
  const walk = (o: Object3D) => {
    for (const c of o.children) {
      if (keep(c) || !c.visible || (c as { isLOD?: boolean }).isLOD) continue;
      if ((c as Mesh).isMesh) {
        if (!mergeable(c as Mesh, root)) {
          walk(c);
          continue;
        }
        c.getWorldPosition(at).applyMatrix4(inv);
        const k = `${Math.floor(at.x / cell)},${Math.floor(at.z / cell)}`;
        let l = by.get(k);
        if (!l) {
          l = [];
          by.set(k, l);
        }
        l.push(c as Mesh);
      } else walk(c);
    }
  };
  if (from) walk({ children: from } as unknown as Object3D);
  else walk(root);
  // (a material each piece, made alike — the park's `std()` makes one a call: one material a look, so they merge)
  const looks = new Map<string, Material>();
  for (const list of by.values())
    for (const m of list) {
      const k = own.has(m.material as Material) ? null : lookKey(m.material as Material);
      if (k === null) continue;
      const was = looks.get(k);
      if (was) m.material = was;
      else looks.set(k, m.material as Material);
    }
  // (plan 164 phase 6: the plain-coloured ones, each by the paint of its kind)
  const paint = paints ? new Map<Mesh, Paint>() : null;
  if (paints && paint)
    for (const list of by.values())
      for (const m of list) {
        const mat = m.material as MeshStandardMaterial;
        if (own.has(mat)) continue;
        const k = paintKey(mat);
        if (k === null) continue;
        const u = finishAt(mat.roughness, mat.metalness);
        if (u === null) continue;
        paint.set(m, { mat: paintFor(paints, k, mat), color: mat.color, u });
      }
  const rel = new Matrix4();
  const lists = [...by.values()];
  // (the rest: every cell's pieces again as one last list — those a cell's merge left are still in the scene)
  if (rest && lists.length > 1) lists.unshift(lists.flat());
  const wasIn = !!root.parent;
  return {
    cells: lists.length,
    step() {
      const list = lists.pop();
      if (!list || (wasIn && !root.parent)) return null;
      // (still in the scene, and each piece still where it was gathered: a step after it's let go does nothing)
      const here = list.filter((m) => m.parent && m.visible);
      if (!here.length) return { meshes: [], used: 0 };
      for (const m of here) m.updateWorldMatrix(true, false);
      const r = mergeGroups(here, root, (m) => rel.multiplyMatrices(inv, m.matrixWorld), paint);
      drop(root, r.used);
      return { meshes: r.meshes, used: r.used.length };
    },
  };
}

const plainCompile = new MeshBasicMaterial().onBeforeCompile;
const plainKey = new MeshBasicMaterial().customProgramCacheKey;
/** A material's look as a key — two with the same draw the same — or null: one with its own shader hooks, or
 *  anything this doesn't read (its pictures but the colour map, its userData), is only itself. */
function lookKey(m: Material): string | null {
  const x = m as Material & Record<string, unknown>;
  if (x.onBeforeCompile !== plainCompile || x.customProgramCacheKey !== plainKey) return null;
  if (Object.keys(x.userData).length) return null;
  for (const t of [
    "normalMap",
    "roughnessMap",
    "metalnessMap",
    "emissiveMap",
    "alphaMap",
    "aoMap",
    "lightMap",
    "envMap",
    "bumpMap",
    "displacementMap",
  ])
    if (x[t]) return null;
  const c = (v: unknown) =>
    v && typeof (v as { getHexString?: () => string }).getHexString === "function"
      ? (v as { getHexString(): string }).getHexString()
      : "";
  return [
    m.type,
    c(x.color),
    c(x.emissive),
    x.emissiveIntensity,
    x.roughness,
    x.metalness,
    x.flatShading,
    m.vertexColors,
    m.side,
    m.transparent,
    m.opacity,
    m.alphaTest,
    (x.map as { uuid?: string } | null)?.uuid ?? "",
    m.polygonOffset,
    m.polygonOffsetFactor,
    m.polygonOffsetUnits,
    m.depthWrite,
    m.depthTest,
    x.fog,
    m.toneMapped,
    m.visible,
    x.wireframe,
    m.blending,
    m.colorWrite,
  ].join("|");
}

/** A still model's shadow drawn in a few draws (docs/plan/38-the-lag.md): the meshes under
 *  `root` that cast one (not those in `keep`, nor inside them) give their triangles — where
 *  they stand in the model — to one shadow-only mesh per shadow side, on a layer only the
 *  shadow pass draws (below-cull.ts' HIDDEN_LAYER), and stop casting themselves. The shadow
 *  map holds the same triangles from the sun; a mesh three draws into it some other way
 *  (alpha-tested, displaced, clipped, its own depth material) keeps casting as it was. */
export function shadowProxy(root: Object3D, layer: number, keep: Iterable<Object3D> = []): number {
  const kept = new Set(keep);
  const groups = new Map<number, { geos: BufferGeometry[]; meshes: Mesh[] }>();
  const rel = new Matrix4();
  const walk = (o: Object3D) => {
    for (const c of o.children) {
      if (kept.has(c) || !c.visible) continue;
      const m = c as Mesh & { customDepthMaterial?: unknown };
      if (m.isMesh && m.castShadow && !Array.isArray(m.material)) {
        const mat = m.material as Material & {
          map?: unknown;
          alphaMap?: unknown;
          displacementMap?: unknown;
          displacementScale?: number;
          wireframe?: boolean;
        };
        const special =
          (mat.alphaTest > 0 && (mat.map || mat.alphaMap)) ||
          (mat.displacementMap && mat.displacementScale !== 0) ||
          mat.alphaToCoverage ||
          (mat.clippingPlanes?.length ?? 0) > 0 ||
          mat.wireframe ||
          !mat.visible ||
          !!m.customDepthMaterial ||
          (m as { isSkinnedMesh?: boolean }).isSkinnedMesh ||
          (m as { isInstancedMesh?: boolean }).isInstancedMesh ||
          !!m.morphTargetInfluences ||
          m.layers.mask !== root.layers.mask;
        if (!special) {
          const side = mat.shadowSide ?? ({ 0: 1, 1: 0, 2: 2 } as Record<number, number>)[mat.side];
          let g = groups.get(side);
          if (!g) {
            g = { geos: [], meshes: [] };
            groups.set(side, g);
          }
          rel.identity();
          for (let x: Object3D | null = m; x && x !== root; x = x.parent) {
            x.updateMatrix();
            rel.premultiply(x.matrix);
          }
          const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
          const geo = new BufferGeometry();
          geo.setAttribute("position", (src.getAttribute("position") as BufferAttribute).clone());
          if (src !== m.geometry) src.dispose();
          if (!rel.equals(IDENTITY)) geo.applyMatrix4(rel);
          g.geos.push(geo);
          g.meshes.push(m);
        }
      }
      walk(c);
    }
  };
  walk(root);
  let n = 0;
  for (const [side, g] of groups) {
    const one = concat(g.geos);
    for (const geo of g.geos) geo.dispose();
    if (!one) continue;
    one.computeBoundingSphere();
    // (its material only sets the side the depth pass draws: the shadow side as it was)
    const proxy = new Mesh(
      one,
      new MeshBasicMaterial({ side: side === 1 ? FrontSide : side === 0 ? BackSide : DoubleSide }),
    );
    (proxy.material as Material).shadowSide = side as Side;
    proxy.castShadow = true;
    proxy.receiveShadow = false;
    proxy.layers.set(layer);
    proxy.name = "shadow";
    proxy.userData.from = g.meshes; // (what it casts for: tests swap them back)
    root.add(proxy);
    for (const m of g.meshes) m.castShadow = false;
    n += g.meshes.length;
  }
  // (its parts that cast nothing now: the shadow pass need not walk them — tp/view.ts)
  if (n) {
    const casts = (o: Object3D) => {
      let any = false;
      o.traverse((x) => {
        if ((x as Mesh).isMesh && x.castShadow) any = true;
      });
      return any;
    };
    root.userData.shadowSkip = root.children.filter((c) => c.name !== "shadow" && !casts(c));
    PROXIED.add(root);
  }
  return n;
}

/** The models with shadow proxies (their `userData.shadowSkip`: parts the shadow pass can skip). */
export const PROXIED = new Set<Object3D>();
