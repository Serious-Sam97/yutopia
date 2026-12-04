// Plan 163 phase 5 (F3 a) — the woods' spruces made in Blender (tools/art/life/build_woods.py → public/life/woods.glb):
// a trunk, whorls of drooping branches of needle cards, snow along their tops — in place of the stacked cones the
// procedural ones were. Each comes as three levels: near (every whorl), mid (every other, wider sprays) and solid (a
// few ragged cones: the shadow pass and the blocks past 150 m). Read into the woods' pools' shape: position, normal,
// colour, uv into the woods' atlas and the snow's `wxTag` (wx3d.ts) from the file's `_drop` and `_at`.
import { type BufferAttribute, BufferGeometry, Float32BufferAttribute, type Mesh } from "three";
import { asset } from "@/lib/asset";

export interface WoodsKind {
  near: BufferGeometry;
  mid: BufferGeometry;
  solid: BufferGeometry;
}

/** How many spruces the file has (the pools' pine kinds, land-block.ts TREE_KINDS.pine) */
export const WOODS_SPRUCES = 6;

let woods: Promise<WoodsKind[] | null> | null = null;

/** The spruces, loaded once (null: the file isn't there or didn't load — the procedural ones stay). */
export function loadWoods(): Promise<WoodsKind[] | null> {
  woods ??= (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
        import("three/addons/loaders/GLTFLoader.js"),
        import("three/addons/libs/meshopt_decoder.module.js"),
      ]);
      await MeshoptDecoder.ready;
      const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset("/life/woods.glb"));
      const byName = new Map<string, BufferGeometry>();
      g.scene.traverse((o) => {
        const m = o as Mesh;
        if (m.isMesh) byName.set(m.name, woodsGeometry(m.geometry));
      });
      const out: WoodsKind[] = [];
      for (let i = 0; i < WOODS_SPRUCES; i++) {
        const near = byName.get(`spruce-${i}`);
        const mid = byName.get(`spruce-${i}-mid`);
        const solid = byName.get(`spruce-${i}-solid`);
        if (!near || !mid || !solid) return null;
        for (const x of [near, mid]) {
          x.userData.cards = true;
          x.userData.shadow = solid;
        }
        near.userData.mid = mid;
        out.push({ near, mid, solid });
      }
      return out;
    } catch (e) {
      console.warn("[woods] not loaded:", e instanceof Error ? e.message : e);
      return null;
    }
  })();
  return woods;
}

/** A file's mesh as the woods draw it: its colour three-wide, its snow's tag (drop, −at) — none (0, 0) where `_at`'s 0. */
function woodsGeometry(src: BufferGeometry): BufferGeometry {
  const g = new BufferGeometry();
  g.setIndex(src.index);
  g.setAttribute("position", src.getAttribute("position"));
  g.setAttribute("normal", src.getAttribute("normal"));
  g.setAttribute("uv", src.getAttribute("uv"));
  const c = src.getAttribute("color") as BufferAttribute;
  const n = c.count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = c.getX(i);
    rgb[i * 3 + 1] = c.getY(i);
    rgb[i * 3 + 2] = c.getZ(i);
  }
  g.setAttribute("color", new Float32BufferAttribute(rgb, 3));
  const drop = src.getAttribute("_drop");
  const at = src.getAttribute("_at");
  const tag = new Float32Array(n * 2);
  if (drop && at)
    for (let i = 0; i < n; i++) {
      const a = at.getX(i);
      if (a <= 0) continue;
      tag[i * 2] = drop.getX(i);
      tag[i * 2 + 1] = -a;
    }
  g.setAttribute("wxTag", new Float32BufferAttribute(tag, 2));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
