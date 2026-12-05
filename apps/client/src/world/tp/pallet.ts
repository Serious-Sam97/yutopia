import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";

// (plan 168 phase 3, F1a) A pallet and what rides it: on a forklift's forks, at a dock's stack. Its long side (1.2 m)
// along x, 1.0 m deep, its foot on y 0. Made of a few boxes: there are never many about.
const WOOD = 0xb08d5e;
const LOAD: Record<string, { c: number; h: number; kind: "box" | "churn" | "bale" | "plank" }> = {
  crate: { c: 0x9a7448, h: 0.92, kind: "box" },
  milk: { c: 0xb9bec4, h: 0.74, kind: "churn" },
  hay: { c: 0xcfae52, h: 1.0, kind: "bale" },
  timber: { c: 0xc79a62, h: 0.62, kind: "plank" },
  tools: { c: 0xa23a2c, h: 0.78, kind: "box" },
};
export const PALLET_SIZE = { w: 1.2, d: 1.0, h: 0.144 } as const;

/** A pallet (its deck, its three runners), `cargo`'s load on it (none: bare). */
export function palletModel(cargo: string | null): Group {
  const g = new Group();
  g.name = "pallet";
  const wood = new MeshStandardMaterial({ color: WOOD, roughness: 0.9 });
  const put = (m: Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const P = PALLET_SIZE;
  for (const z of [-0.45, 0, 0.45]) put(new Mesh(new BoxGeometry(P.w, 0.1, 0.09), wood), 0, 0.05, z);
  for (const x of [-0.5, -0.25, 0, 0.25, 0.5]) put(new Mesh(new BoxGeometry(0.14, 0.022, P.d), wood), x, 0.111, 0);
  for (const x of [-0.5, 0, 0.5]) put(new Mesh(new BoxGeometry(0.1, 0.022, P.d), wood), x, 0.011, 0);
  const l = cargo ? LOAD[cargo] : null;
  if (!l) return g;
  const mat = new MeshStandardMaterial({
    color: l.c,
    roughness: l.kind === "churn" ? 0.35 : 0.85,
    metalness: l.kind === "churn" ? 0.7 : 0,
  });
  const y0 = 0.122;
  if (l.kind === "churn") {
    for (const x of [-0.38, 0, 0.38])
      for (const z of [-0.24, 0.24]) {
        put(new Mesh(new CylinderGeometry(0.17, 0.17, l.h * 0.72, 12), mat), x, y0 + l.h * 0.36, z);
        put(new Mesh(new CylinderGeometry(0.1, 0.15, l.h * 0.28, 12), mat), x, y0 + l.h * 0.86, z);
      }
  } else if (l.kind === "plank") {
    for (let r = 0; r < 4; r++)
      for (const z of [-0.33, 0, 0.33])
        put(new Mesh(new BoxGeometry(1.5, 0.13, 0.29), mat), 0, y0 + 0.075 + r * 0.15, z);
  } else if (l.kind === "bale") {
    for (const y of [0, 1])
      for (const x of [-0.3, 0.3]) put(new Mesh(new BoxGeometry(0.57, 0.47, 0.94), mat), x, y0 + 0.24 + y * 0.49, 0);
  } else {
    for (const y of [0, 1])
      for (const x of [-0.3, 0.3])
        put(new Mesh(new BoxGeometry(0.56, l.h / 2 - 0.03, 0.9), mat), x, y0 + l.h / 4 + (y * l.h) / 2, y ? 0.02 : 0);
  }
  // (a strap round it)
  const strap = new MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.7 });
  if (l.kind !== "churn") put(new Mesh(new BoxGeometry(0.05, l.h + 0.03, P.d * 0.96), strap), 0, y0 + l.h / 2, 0);
  return g;
}
/** Its geometry and materials let go. */
export function dropPallet(g: Group) {
  g.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    (m.material as MeshStandardMaterial).dispose();
  });
}
