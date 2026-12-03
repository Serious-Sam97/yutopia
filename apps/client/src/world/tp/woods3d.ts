import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
} from "three";
import { mergeGeometries, tagged } from "./wx3d";

// The woods' floor (docs/plan/33-the-look.md, phase 3): what lies between the
// trees — snowed-on shrubs, stumps, a fallen log now and then, stones; boulders
// on the steep rock (the ravine's walls, the ridges). Only to look at: they're
// low, or stand where nobody walks (the shared Grounds' walking is the trees',
// the server's as well as ours, and this isn't in it). Made per chunk from its
// own seed: the same for everyone.

/** Faceted, its faces coloured: `top` on whatever faces up (it was the snow's white: the snow's the
 *  weather's now — docs/plan/65), `base` (a little varied) on the rest. */
function snowedOn(g: BufferGeometry, base: number, r: () => number, up = 0.55, top = base): BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  if (f !== g) g.dispose();
  f.computeVertexNormals();
  const pos = f.getAttribute("position");
  const nor = f.getAttribute("normal");
  const col = new Float32Array(pos.count * 3);
  const b = new Color(base);
  const t = new Color(top);
  for (let i = 0; i < pos.count; i += 3) {
    const ny = (nor.getY(i) + nor.getY(i + 1) + nor.getY(i + 2)) / 3;
    const c = ny > up ? t : b.clone().multiplyScalar(0.85 + r() * 0.3);
    for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3);
  }
  f.setAttribute("color", new Float32BufferAttribute(col, 3));
  return f;
}

/** Its corners nudged (a rock isn't a regular solid). */
function rough<T extends BufferGeometry>(g: T, r: () => number, k: number): T {
  const pos = g.getAttribute("position");
  const seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let d = seen.get(key);
    if (!d) {
      d = [(r() - 0.5) * k, (r() - 0.5) * k, (r() - 0.5) * k];
      seen.set(key, d);
    }
    pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
  }
  return g;
}

const merge = (parts: BufferGeometry[]) => {
  const m = mergeGeometries(parts, false);
  for (const g of parts) g.dispose();
  return m;
};

/** A low shrub: a few small green blobs (their tops lighter), bare twigs poking out. */
export function shrubGeometry(r: () => number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const s = 0.28 + r() * 0.22;
    const g = rough(new IcosahedronGeometry(s, 0), r, 0.08).scale(1, 0.85, 1);
    g.translate((r() - 0.5) * 1.0, s * 0.6 + r() * 0.25, (r() - 0.5) * 1.0);
    parts.push(snowedOn(g, i % 2 ? 0x34452f : 0x46502f, r, 0.72, 0x55673c));
  }
  for (let i = 0; i < 7; i++) {
    const l = 0.5 + r() * 0.5;
    const g = new CylinderGeometry(0.008, 0.02, l, 3).translate(0, l / 2, 0);
    g.rotateZ((r() - 0.5) * 1.3).rotateY(r() * Math.PI * 2);
    g.translate((r() - 0.5) * 0.7, 0.15, (r() - 0.5) * 0.7);
    parts.push(snowedOn(g, 0x3a2f28, r, 2));
  }
  return merge(parts);
}

/** A stump, its cut top under a cap of snow (the weather's). */
export function stumpGeometry(r: () => number): BufferGeometry {
  const bark = new CylinderGeometry(0.28, 0.36, 0.55, 7).translate(0, 0.27, 0);
  const cap = new CylinderGeometry(0.31, 0.29, 0.08, 7).translate(0, 0.58, 0);
  return merge([
    snowedOn(rough(bark, r, 0.05), 0x3a2e26, r, 2),
    tagged(snowedOn(cap, 0xf2f5f8, r, 0.55, 0xf2f5f8), 0.4),
  ]);
}

/** (plan 154) A freshly felled tree's stump, `age` 0–2 (shared grounds.ts cutStep: its first two days, in thirds): its
 *  cut face pale new wood with a darker heart, greying as it weathers; the felling notch on the side it fell, the
 *  hinge's splinters standing on its top; snow settling on it only the last third (then the old snowy one). */
export function freshStumpGeometry(r: () => number, age: number): BufferGeometry {
  const face = [0xe8d2a8, 0xcdb894, 0xa89c8a][Math.max(0, Math.min(2, age))];
  const heart = [0xb88a58, 0xa88a68, 0x8a8070][Math.max(0, Math.min(2, age))];
  const bark = new CylinderGeometry(0.29, 0.36, 0.5, 9).translate(0, 0.25, 0);
  const top = new CylinderGeometry(0.285, 0.29, 0.03, 9).translate(0, 0.505, 0);
  const core = new CylinderGeometry(0.1, 0.1, 0.034, 8).translate(0, 0.507, 0);
  // (the notch: a pale sloped cut into its side, +z the way it fell)
  const notch = new BoxGeometry(0.42, 0.04, 0.16).rotateX(-0.55).translate(0, 0.43, 0.24);
  const splinters = [
    new BoxGeometry(0.03, 0.09, 0.02).rotateZ(0.2).translate(-0.06, 0.56, 0.02),
    new BoxGeometry(0.025, 0.07, 0.02).rotateZ(-0.15).translate(0.05, 0.55, -0.01),
    new BoxGeometry(0.02, 0.06, 0.015).translate(0.12, 0.54, 0.04),
  ];
  const parts = [
    snowedOn(rough(bark, r, 0.04), 0x3a2e26, r, 2),
    snowedOn(top, face, r, 2),
    snowedOn(core, heart, r, 2),
    snowedOn(notch, face, r, 2),
    ...splinters.map((g) => snowedOn(g, face, r, 2)),
  ];
  // (the last third: snow beginning to settle on the cut)
  if (age >= 2)
    parts.push(
      tagged(
        snowedOn(new CylinderGeometry(0.26, 0.27, 0.02, 9).translate(0, 0.53, 0), 0xf2f5f8, r, 0.55, 0xf2f5f8),
        0.6,
      ),
    );
  return merge(parts);
}

/** A fallen log along x, snow along its top, its broken ends showing the wood. */
export function logGeometry(r: () => number): BufferGeometry {
  const L = 3.4;
  const g = new CylinderGeometry(0.22, 0.26, L, 7, 1).rotateZ(Math.PI / 2).translate(0, 0.2, 0);
  const wood = snowedOn(rough(g, r, 0.04), 0x3d3129, r, 0.8, 0x4a3b2e);
  const top = new CylinderGeometry(0.2, 0.22, L * 0.92, 7, 1, true, 0, Math.PI)
    .rotateZ(Math.PI / 2)
    .rotateX(Math.PI / 2)
    .scale(1, 0.55, 1)
    .translate(0, 0.33, 0);
  return merge([wood, tagged(snowedOn(top, 0xf2f5f8, r, -1, 0xf2f5f8), 0.45)]);
}

/** A stone half in the ground, moss on its top. */
export function stoneGeometry(r: () => number): BufferGeometry {
  const g = rough(new DodecahedronGeometry(0.42, 0), r, 0.14).scale(1, 0.62, 0.85).translate(0, 0.08, 0);
  return snowedOn(g, 0x6c7178, r, 0.5, 0x6e7764);
}

/** A boulder (the steep rock's): big, broken, moss on its ledges. */
export function boulderGeometry(r: () => number): BufferGeometry {
  const g = rough(new IcosahedronGeometry(1.3, 1), r, 0.45).scale(1.25, 0.8, 1).translate(0, 0.45, 0);
  return snowedOn(g, 0x5f646b, r, 0.6, 0x66705c);
}
