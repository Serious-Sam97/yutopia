import type { BufferGeometry, Mesh, Object3D } from "three";
import { asset } from "@/lib/asset";
import type { LiveAnim, Model } from "./kit";
import type { KitMat } from "./life-mats";
import { P } from "./palette";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md, F2c): the Armário — six wardrobes and a walk-in closet modelled in
// Blender (tools/art/furniture/wardrobe.py → public/life/furn/wardrobes.glb), a node a look ("wardrobe.<n>",
// "walkin_closet.0"), its meshes "<node>|<role>". A door is a node "<node>.door.<k>" at its hinge with a "swing" (rad
// round y) or a "slide" (m along x) in its extras: drawn as a live part that opens while someone's at it (liveparts'
// "door", eased by World3's live groups). Loaded the first time one's drawn; till then the kind draws its code stand-in
// (fam/town.ts), and the floors are drawn again when it's in (World3, as the ornate pieces).

export const WARDROBE_KINDS = new Set(["wardrobe", "walkin_closet"]);

interface Part {
  geo: BufferGeometry;
  role: string;
}
interface Door {
  at: [number, number, number];
  swing: number;
  slide: number;
  parts: Part[];
}
interface Piece {
  parts: Part[];
  doors: Door[];
}

let pieces: Map<string, Piece> | null = null;
let loading: Promise<boolean> | null = null;
/** Whether the wardrobes are in. */
export const wardrobesReady = (): boolean => !!pieces;

// (three's loader strips the dots from names — "wardrobe.0" comes in as "wardrobe0", "wood.001" as "wood001": matched
// without them)
const roleOf = (m: Mesh): string => (m.name.split("|")[1] ?? "").replace(/[._]?\d+$/, "");
const keyOf = (name: string): string => name.replace(/\./g, "");

let failedAt = Number.NEGATIVE_INFINITY;
/** The wardrobes loaded (once; after a failure, again — not sooner than 30 s on). */
export function loadWardrobes(): Promise<boolean> {
  if (!loading && Date.now() - failedAt < 30_000) return Promise.resolve(false);
  loading ??= (async () => {
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }, { Float32BufferAttribute, Matrix4, Vector3 }] = await Promise.all([
        import("three/addons/loaders/GLTFLoader.js"),
        import("three/addons/libs/meshopt_decoder.module.js"),
        import("three"),
      ]);
      await MeshoptDecoder.ready;
      const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(asset("/life/furn/wardrobes.glb"));
      g.scene.updateMatrixWorld(true);
      const out = new Map<string, Piece>();
      const flat = (m: Mesh, into: Object3D | null): BufferGeometry => {
        const geo = m.geometry.clone();
        const mat = into ? new Matrix4().copy(into.matrixWorld).invert().multiply(m.matrixWorld) : m.matrixWorld;
        geo.applyMatrix4(mat);
        // (the shade baked in Blender — its vertex colour, grey — kept as "ao": the kit darkens the part's colour by it)
        const c = geo.getAttribute("color");
        const ao = c ? new Float32Array(c.count) : null;
        if (c && ao) for (let i = 0; i < c.count; i++) ao[i] = c.getX(i);
        for (const k of Object.keys(geo.attributes)) if (k !== "position") geo.deleteAttribute(k);
        if (ao) geo.setAttribute("ao", new Float32BufferAttribute(ao, 1));
        return geo;
      };
      const top = g.scene.getObjectByName("wardrobes") ?? g.scene;
      for (const node of top.children) {
        const piece: Piece = { parts: [], doors: [] };
        for (const c of node.children) {
          if ((c as Mesh).isMesh) {
            piece.parts.push({ geo: flat(c as Mesh, null), role: roleOf(c as Mesh) });
            continue;
          }
          if (!/\.?door\.?\d+$/.test(c.name)) continue;
          const x = c.userData as { swing?: number; slide?: number };
          const at = c.getWorldPosition(new Vector3());
          const door: Door = { at: [at.x, at.y, at.z], swing: x.swing ?? 0, slide: x.slide ?? 0, parts: [] };
          c.traverse((d) => {
            if ((d as Mesh).isMesh) door.parts.push({ geo: flat(d as Mesh, c), role: roleOf(d as Mesh) });
          });
          piece.doors.push(door);
        }
        out.set(keyOf(node.name), piece);
      }
      pieces = out;
      return true;
    } catch (e) {
      console.warn("[wardrobes] not loaded", e);
      // (asked again next time: a fetch that failed once — the network, a restart — isn't for the whole visit)
      loading = null;
      failedAt = Date.now();
      return false;
    }
  })();
  return loading;
}

/** A role's colour and its life-look material, for the look `look` of `kind` (and the paint picked, if any). */
export function roleLook(kind: string, look: number, role: string, paint: number | null): { c: number; mat?: KitMat } {
  switch (role) {
    case "wood":
      if (kind === "walkin_closet") return { c: 0xd9c4a0, mat: "birch" };
      return look === 2
        ? { c: P.walnut, mat: "walnut" }
        : look === 4
          ? { c: 0xc9a46a, mat: "pine" }
          : { c: P.oak, mat: "oak" };
    case "wood-dark":
      return { c: P.walnutDark, mat: "walnut" };
    case "inner":
      // (inside: the look's own wood, a shade lighter — a veneer — or its paint; plan 138 had a flat matte here that
      // read as a smeared texture)
      if (kind === "walkin_closet") return { c: 0xe2d2b4, mat: "birch" };
      if (look === 1 || look === 3 || look === 5)
        return { c: paint ?? (look === 1 ? 0xeee6d2 : 0xf1efe9), mat: "plain" };
      return look === 2
        ? { c: 0xb08a66, mat: "walnut" }
        : look === 4
          ? { c: 0xd8b98a, mat: "pine" }
          : { c: 0xe6d3b0, mat: "birch" };
    case "paint":
      return {
        c: paint ?? (look === 1 ? P.cream : look === 5 ? 0xf6f6f3 : 0xefede6),
        mat: look === 5 ? "gloss" : "plain",
      };
    case "mirror":
      // (silvered glass: darker than a pale panel, so the room's light on it reads as a reflection)
      return { c: 0xaab3b9, mat: "metal-polished" };
    case "glint":
      // (a mirror's two diagonal glints: furn/wardrobe.py)
      return { c: 0xcfd6da, mat: "gloss" };
    case "metal":
      return { c: P.chrome, mat: "metal-brushed" };
    case "brass":
      return { c: P.brass, mat: "metal-polished" };
    case "iron":
      return { c: 0x2a2a2c, mat: "metal-cast" };
    case "hanger":
      return { c: 0xa87448, mat: "oak" };
    case "card":
      return { c: 0xc9b28e, mat: "matte" };
    case "sole":
      return { c: 0x1f1d1b, mat: "matte" };
    default: {
      const i = "abcdef".indexOf(role.slice(-1));
      const CLOTH: [number, KitMat][] = [
        [0xa8403a, "linen"],
        [0x34507a, "twill"],
        [0xd9d1bd, "linen"],
        [0x3d6b4f, "tweed"],
        [0x2a2b30, "twill"],
        [0xc49a5a, "boucle"],
      ];
      const [c, mat] = CLOTH[i >= 0 ? i : 0];
      return { c, mat };
    }
  }
}

/** (the quality pass) a wood's grain broader on a wardrobe: the library's 1 m read as close stripes on its tall
 *  boards; the rest as the library has them */
const grainOf = (mat: KitMat): number =>
  mat === "oak" || mat === "pine" || mat === "ash" ? 0.45 : mat === "birch" ? 0.6 : 1;

/** (the quality pass) paint's shade kept light: a plain white panel showed its shade as dirt */
const floorOf = (mat: KitMat | undefined): number => (mat === "plain" || mat === "gloss" ? 0.6 : 0.4);

/** A wardrobe's Blender model into `m` (true), its doors live parts; false when it isn't in yet (the caller draws its
 *  stand-in). */
export function wardrobeInto(m: Model, kind: string, look: number, paint: number | null = null): boolean {
  const name = kind === "walkin_closet" ? "walkin_closet.0" : `wardrobe.${look}`;
  const p = pieces?.get(keyOf(name));
  if (!p) {
    void loadWardrobes();
    return false;
  }
  for (const part of p.parts) {
    const r = roleLook(kind, look, part.role, paint);
    m.add(part.geo.clone(), r.c, {
      ...(r.mat ? { mat: r.mat, grain: grainOf(r.mat) } : {}),
      shadeFloor: floorOf(r.mat),
    });
  }
  for (const d of p.doors) {
    const anim: LiveAnim = { kind: "door", swing: d.swing, slide: d.slide };
    for (const part of d.parts) {
      const r = roleLook(kind, look, part.role, paint);
      // (in its material where the world's floors draw them — the wood's grain, the mirror's polish —, flat elsewhere)
      m.live(part.geo.clone(), r.c, anim, {
        at: d.at,
        ...(r.mat ? { mat: r.mat, grain: grainOf(r.mat) } : {}),
        shadeFloor: floorOf(r.mat),
      });
    }
  }
  return true;
}

/** Whether a placed wardrobe's doors stand open: someone's at it (its `u`, the server's — plan 138 phase 2). */
export const wardrobeOpen = (props: Record<string, unknown> | undefined): boolean =>
  typeof props?.u === "string" && props.u !== "";
