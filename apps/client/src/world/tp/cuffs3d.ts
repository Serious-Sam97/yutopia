import { BoxGeometry, type BufferGeometry, CylinderGeometry, type Material, Mesh, TorusGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// (plan 152 phase 5) The cuffs: a ring for each wrist and the chain between them, and the pouch they're carried in on
// the duty belt — drawn (bevelled tori and boxes, each one merged mesh, one material). `mat` a prop material by colour
// (the view's).
//   cuffRing   one closed cuff, 8.5 cm across: its origin at the ring's middle, its hole along +y (the forearm's
//              bone axis, as a hand prop's) — two strands side by side, the ratchet's housing on its +x side
//   cuffChain  the links between the rings, along +y from 0 to 1: scale its y to the gap between the two rings'
//              housings (its x and z are the links' own size)
//   cuffPouch  a black nylon pouch with its flap and snap: its origin at the belt clip, +y up, +z out of the body

const STEEL = "#a3a8ad";
let RING: BufferGeometry | null = null;
let CHAIN: BufferGeometry | null = null;
let POUCH: BufferGeometry | null = null;

export function cuffRing(mat: (hex: string) => Material): Mesh {
  RING ??= mergeGeometries([
    // the two strands (the hole along y)
    new TorusGeometry(0.0385, 0.0036, 6, 22)
      .rotateX(Math.PI / 2)
      .translate(0, -0.0034, 0),
    new TorusGeometry(0.0385, 0.0036, 6, 22).rotateX(Math.PI / 2).translate(0, 0.0034, 0),
    // the ratchet's housing over them on the +x side, and its swivel where the chain hangs
    new BoxGeometry(0.012, 0.016, 0.03).translate(0.043, 0, 0),
    new CylinderGeometry(0.004, 0.004, 0.006, 8).rotateZ(Math.PI / 2).translate(0.051, 0, 0),
  ]);
  const m = new Mesh(RING, mat(STEEL));
  m.name = "cuff-ring";
  m.castShadow = true;
  return m;
}

export function cuffChain(mat: (hex: string) => Material): Mesh {
  if (!CHAIN) {
    // three links, each turned a quarter from the last; a torus of radius 1 squeezed to a link: 1/3 of the length
    // long, ~6 mm wide, ~1.2 mm wire (y is scaled again by the gap; x and z stay)
    const links: BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) {
      const t = new TorusGeometry(1, 0.16, 5, 12).rotateZ(Math.PI / 2).scale(0.0032, 1 / 6, 0.0032);
      if (i % 2) t.rotateY(Math.PI / 2);
      links.push(t.translate(0, (i + 0.5) / 3, 0));
    }
    CHAIN = mergeGeometries(links);
  }
  const m = new Mesh(CHAIN, mat(STEEL));
  m.name = "cuff-chain";
  return m;
}

export function cuffPouch(mat: (hex: string) => Material): Mesh {
  POUCH ??= mergeGeometries([
    // the body, the flap over its top, the snap, the belt loop behind
    new BoxGeometry(0.058, 0.07, 0.03).translate(0, -0.035, 0.019),
    new BoxGeometry(0.062, 0.008, 0.034).translate(0, 0.002, 0.019),
    new BoxGeometry(0.03, 0.03, 0.004).translate(0, -0.012, 0.036),
    new CylinderGeometry(0.0045, 0.0045, 0.003, 10).rotateX(Math.PI / 2).translate(0, -0.022, 0.039),
    new BoxGeometry(0.04, 0.06, 0.006).translate(0, -0.02, 0.003),
  ]);
  const m = new Mesh(POUCH, mat("#16181b"));
  m.name = "cuff-pouch";
  m.castShadow = true;
  return m;
}
