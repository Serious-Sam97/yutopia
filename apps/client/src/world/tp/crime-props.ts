import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  type Object3D,
  TorusGeometry,
  Vector2,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";

// (plan 153) The criminal's things in a hand, small and built here (no GLB to wait for): the loot sack — burlap, its
// neck cinched with a cord, hung from the fist, bulging as it fills (F1a) —; a wad of notes in a paper band; the hook
// pick and the L tension wrench (knelt at a car's door); the burner — a black candybar, its small green screen and
// its keys. Each: its group (origin where the hand holds it, +y up) and how to let it go.

type Mat = (color: string) => Material;
export interface Prop {
  root: Group;
  dispose: () => void;
}
function make(mat: Mat, parts: [BufferGeometry, string, number?, number?, number?][]): Prop {
  const root = new Group();
  const geos: BufferGeometry[] = [];
  for (const [g, c, x = 0, y = 0, z = 0] of parts) {
    const m = new Mesh(g, mat(c));
    m.position.set(x, y, z);
    m.castShadow = true;
    root.add(m);
    geos.push(g);
  }
  return {
    root,
    dispose: () => {
      for (const g of geos) g.dispose();
    },
  };
}

/** (plan 161 phase 3) as `make`, its parts merged a colour each — the burner was 15 meshes, each drawn and shadowed */
function merged(mat: Mat, parts: [BufferGeometry, string, number?, number?, number?][]): Prop {
  const by = new Map<string, BufferGeometry[]>();
  for (const [g, c, x = 0, y = 0, z = 0] of parts) {
    g.translate(x, y, z);
    by.set(c, [...(by.get(c) ?? []), g]);
  }
  const root = new Group();
  const geos: BufferGeometry[] = [];
  for (const [c, gs] of by) {
    const g = gs.length > 1 ? (mergeGeometries(gs) ?? gs[0]) : gs[0];
    for (const x of gs) if (x !== g) x.dispose();
    const m = new Mesh(g, mat(c));
    m.castShadow = true;
    root.add(m);
    geos.push(g);
  }
  return {
    root,
    dispose: () => {
      for (const g of geos) g.dispose();
    },
  };
}

// ── (plan 170 phase 16) the life look's models (tools/art/crime/crime.py → /life/crime.glb): one file, a root a thing,
// loaded once (world/crime.ts asks, the first frame there's a view); the shapes built here are drawn till it's in ──
let kit: Map<string, Object3D> | "loading" | "failed" | null = null;
let kitRev = 0;
export function adopt(renderer: WebGLRenderer): void {
  if (kit !== null) return;
  kit = "loading";
  void import("../look/life-assets")
    .then((A) => A.loadLifeGLTF(renderer, asset("/life/crime.glb")))
    .then((gltf) => {
      const out = new Map<string, Object3D>();
      for (const root of [...gltf.scene.children]) {
        root.position.set(0, 0, 0);
        root.traverse((o) => {
          const m = o as Mesh;
          if (m.isMesh) m.castShadow = true;
        });
        out.set(root.name, root);
      }
      kit = out;
      kitRev++;
    })
    .catch((e) => {
      console.warn("[crime] the kit:", e);
      kit = "failed";
    });
}
/** how many times the kit's come in (0: not yet — what's drawn is the fallback) */
export const kitReady = (): number => kitRev;
/** One of the kit's things, its own copy (the geometry and materials shared: nothing to let go); null till loaded. */
export function kitThing(name: string): Object3D | null {
  return kit instanceof Map ? (kit.get(name)?.clone(true) ?? null) : null;
}
function fromKit(name: string): Prop | null {
  const o = kitThing(name);
  if (!o) return null;
  const root = new Group();
  root.add(o);
  return { root, dispose: () => {} };
}

const SACK = "#8a7350";
const SACK_DARK = "#5f4e33";
/** The sack: its neck at the origin, hanging down; `fill(k)` 0 (a limp rag of a sack) … 1 (bulging). */
export function sack(mat: Mat): Prop & { fill: (k: number) => void } {
  const k0 = fromKit("sack");
  if (k0) {
    const body = k0.root.children[0];
    const fill = (k: number) => {
      const f = Math.max(0, Math.min(1, k));
      body.scale.set(0.55 + f * 0.6, 0.62 + f * 0.48, 0.55 + f * 0.6);
    };
    fill(0.4);
    return { ...k0, fill };
  }
  // (a lathe: the tuft over the cord, the cinched neck, a belly, a round bottom)
  const prof: [number, number][] = [
    [0.0, -0.34],
    [0.07, -0.335],
    [0.12, -0.31],
    [0.15, -0.26],
    [0.155, -0.19],
    [0.14, -0.12],
    [0.1, -0.06],
    [0.045, -0.02],
    [0.035, 0.0],
    [0.05, 0.03],
    [0.065, 0.055],
  ];
  const body = new LatheGeometry(
    prof.map(([r, y]) => new Vector2(r, y)),
    14,
  );
  const cord = new TorusGeometry(0.04, 0.008, 6, 14).rotateX(Math.PI / 2);
  // (a patch sewn on its side: burlap's not a vase)
  const patch = new BoxGeometry(0.07, 0.07, 0.006).rotateY(0.3);
  const p = make(mat, [
    [body, SACK],
    [cord, SACK_DARK, 0, -0.005, 0],
    [patch, SACK_DARK, 0.04, -0.2, 0.142],
  ]);
  const belly = p.root.children[0];
  const patchMesh = p.root.children[2];
  const fill = (k: number) => {
    const f = Math.max(0, Math.min(1, k));
    // (empty: narrow and short, hanging slack; full: round and long)
    belly.scale.set(0.55 + f * 0.6, 0.62 + f * 0.48, 0.55 + f * 0.6);
    patchMesh.position.set(0.04 * (0.55 + f * 0.6), -0.2 * (0.62 + f * 0.48), 0.142 * (0.55 + f * 0.6));
  };
  fill(0.4);
  return { ...p, fill };
}

/** A wad of notes: green, a paper band round its middle; long along z. */
export function wad(mat: Mat): Prop {
  const k0 = fromKit("wad");
  if (k0) return k0;
  return merged(mat, [
    [new BoxGeometry(0.072, 0.016, 0.152), "#5f7d4e"],
    [new BoxGeometry(0.068, 0.004, 0.148), "#7d9a66", 0, 0.009, 0],
    [new BoxGeometry(0.076, 0.022, 0.03), "#e9dfc4"],
  ]);
}

/** The hook pick (along +z from the fist, its hook up) and the L tension wrench under it. */
export function picks(mat: Mat): Prop {
  const k0 = fromKit("picks");
  if (k0) return k0;
  return merged(mat, [
    [new BoxGeometry(0.006, 0.004, 0.12), "#c9ced3", 0, 0, 0.06],
    [new BoxGeometry(0.006, 0.014, 0.004), "#c9ced3", 0, 0.006, 0.12],
    [new CylinderGeometry(0.008, 0.008, 0.05, 8).rotateX(Math.PI / 2), "#2b2b2e", 0, 0, -0.01],
    [new BoxGeometry(0.004, 0.004, 0.07), "#9aa0a6", 0.012, -0.014, 0.045],
    [new BoxGeometry(0.004, 0.03, 0.004), "#9aa0a6", 0.012, -0.03, 0.01],
  ]);
}

/** The burner: a black candybar (+y up its face, the screen to +z), its little green screen and keys. */
/** (plan 170 phase 16) A tool in the fist for its act — the snips (their jaws to +z), the drill (by its grip, the bit
 *  to +z), a pair of plates (flat to +z): the kit's, or a plain shape of its size till that's in. */
export type ToolKind = "snips" | "drill" | "plates";
export function tool(mat: Mat, kind: ToolKind): Prop {
  const k0 = fromKit(kind);
  if (k0) return k0;
  if (kind === "snips")
    return merged(mat, [
      [new BoxGeometry(0.05, 0.012, 0.07), "#8f2a22", 0, 0, -0.02],
      [new BoxGeometry(0.014, 0.01, 0.05), "#2b2b2e", 0, 0, 0.045],
    ]);
  if (kind === "drill")
    return merged(mat, [
      [new BoxGeometry(0.036, 0.11, 0.046), "#b8862a"],
      [new CylinderGeometry(0.034, 0.034, 0.14, 10).rotateX(Math.PI / 2), "#b8862a", 0, 0.085, 0],
      [new CylinderGeometry(0.005, 0.005, 0.15, 6).rotateX(Math.PI / 2), "#c9ced3", 0, 0.085, 0.16],
    ]);
  return merged(mat, [[new BoxGeometry(0.3, 0.15, 0.004), "#d6d6cf"]]);
}

export function burner(mat: Mat): Prop {
  const k0 = fromKit("burner");
  if (k0) return k0;
  const parts: [BufferGeometry, string, number?, number?, number?][] = [
    [new BoxGeometry(0.048, 0.118, 0.016), "#141516"],
    [new BoxGeometry(0.036, 0.034, 0.002), "#7f9c5a", 0, 0.03, 0.0085],
    [new BoxGeometry(0.008, 0.016, 0.008), "#141516", 0.016, 0.066, -0.002],
  ];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 3; c++)
      parts.push([new BoxGeometry(0.009, 0.007, 0.002), "#3a3d40", (c - 1) * 0.013, -0.006 - r * 0.012, 0.0085]);
  return merged(mat, parts);
}
