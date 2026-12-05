import { CARGO, CARGO_BOX, type CargoKind } from "@yutopia/shared/transport";
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CylinderGeometry,
  Matrix4,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tinted } from "./campus";

// (plan 145) Transport's loads, life size, vertex-coloured: lying on the ground (a Drop, items3d.ts), carried before
// the chest in both hands (person3d's carry), stacked on the hand trolley, packed in a vehicle's back (the driver's
// Jolt boxes: their sizes from `cargoSize`). The origin is the bottom's middle; +x across, +z its depth.

type Part = BufferGeometry;
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number): Part =>
  tinted(new BoxGeometry(w, h, d).translate(x, y, z), c);
const can = (r: number, h: number, x: number, y: number, z: number, c: number, r2 = r): Part =>
  tinted(new CylinderGeometry(r, r2, h, 14).translate(x, y, z), c);

/** each load's box: width (across the chest), height, depth (m) — shared's (the server counts what fits from them) */
export const CARGO_SIZE: Record<CargoKind, [number, number, number]> = CARGO_BOX;
export const cargoSize = (c: CargoKind): [number, number, number] => CARGO_SIZE[c];

const KRAFT = 0xb8925e;
const TAPE = 0xd9c9a0;
function parts(c: CargoKind): Part[] {
  const [w, h, d] = CARGO_SIZE[c];
  switch (c) {
    case "bag":
      return [
        box(w, h * 0.86, d, 0, h * 0.43, 0, 0xb08a5a),
        box(w * 1.01, h * 0.12, d * 1.01, 0, h * 0.62, 0, 0xb8322a),
        box(w * 0.5, h * 0.14, 0.012, 0, h * 0.93, 0, 0x8a6a46),
      ];
    case "pizza":
      return [0, 1, 2].flatMap((i) => [
        box(w, 0.045, d, 0, 0.0225 + i * 0.05, 0, 0xc9a878),
        box(w * 0.5, 0.002, d * 0.3, 0, 0.046 + i * 0.05, 0, 0xb8322a),
      ]);
    case "parcel":
      return [box(w, h, d, 0, h / 2, 0, KRAFT), box(w * 1.005, 0.002, 0.06, 0, h + 0.001, 0, TAPE)];
    case "crate": {
      const out = [box(w * 0.96, h * 0.96, d * 0.96, 0, h / 2, 0, 0x8a5a30)];
      for (const y of [0.12, 0.5, 0.88]) out.push(box(w, h * 0.2, d, 0, h * y, 0, 0xa8784a));
      return out;
    }
    case "milk":
      return [
        can(w * 0.48, h * 0.62, 0, h * 0.31, 0, 0xc8ccd0, w * 0.5),
        can(w * 0.32, h * 0.26, 0, h * 0.75, 0, 0xc8ccd0, w * 0.48),
        can(w * 0.34, h * 0.06, 0, h * 0.91, 0, 0x8a8e94),
      ];
    case "hay":
      return [
        box(w, h, d, 0, h / 2, 0, 0xd8c070),
        box(0.025, h * 1.01, d * 1.01, -w * 0.28, h / 2, 0, 0x8a6a3a),
        box(0.025, h * 1.01, d * 1.01, w * 0.28, h / 2, 0, 0x8a6a3a),
      ];
    case "timber": {
      const out: Part[] = [];
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++)
          out.push(box(0.11, 0.07, d, -w / 3 + i * (w / 3), 0.035 + j * 0.075, 0, j ? 0xc49a62 : 0xb48a52));
      out.push(
        box(w * 1.02, h * 1.02, 0.03, 0, h / 2, d * 0.35, 0x3a3a3a),
        box(w * 1.02, h * 1.02, 0.03, 0, h / 2, -d * 0.35, 0x3a3a3a),
      );
      return out;
    }
    case "log": {
      // (plan 154: bark round and uneven — its furrows two browns, a swell here and there; its sawn ends pale wood with
      // growth rings round a darker heart; a branch's stub knocked off near one end)
      const r = w / 2;
      const SEG = 16;
      const bark = new CylinderGeometry(r * 0.94, r, d, SEG, 4, true);
      const pos = bark.getAttribute("position");
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const a = Math.atan2(z, x);
        const k = 1 + 0.05 * Math.sin(a * 5 + y * 3.1) + 0.03 * Math.sin(a * 11 - y * 7);
        pos.setXYZ(i, x * k, y, z * k);
      }
      bark.computeVertexNormals();
      const tb = bark.toNonIndexed();
      bark.dispose();
      const tp = tb.getAttribute("position");
      const col = new Float32Array(tp.count * 3);
      for (let i = 0; i < tp.count; i += 3) {
        // (a face's furrow or ridge by its angle round)
        const a = Math.atan2(tp.getZ(i), tp.getX(i));
        const ridge = Math.sin(a * SEG * 0.5) > 0;
        const [cr, cg, cb] = ridge ? [0.36, 0.26, 0.19] : [0.24, 0.17, 0.12];
        for (let j = 0; j < 3; j++) col.set([cr, cg, cb], (i + j) * 3);
      }
      tb.setAttribute("color", new BufferAttribute(col, 3));
      tb.rotateX(Math.PI / 2).translate(0, r, 0);
      const ends = [-1, 1].flatMap((k) =>
        [
          [0.97, 0xd8b98a, 0.02],
          [0.72, 0xc9a674, 0.022],
          [0.48, 0xd2b07e, 0.024],
          [0.26, 0xa87c4e, 0.026],
        ].map(([f, c, t]) =>
          tinted(new CylinderGeometry(r * f, r * f, t, SEG).rotateX(Math.PI / 2).translate(0, r, (k * d) / 2), c),
        ),
      );
      const stub = tinted(
        new CylinderGeometry(r * 0.18, r * 0.26, r * 0.7, 7).rotateZ(-1.1).translate(r * 0.95, r * 1.35, d * 0.3),
        0x4a3626,
      );
      const stubEnd = tinted(
        new CylinderGeometry(r * 0.17, r * 0.17, 0.02, 7).rotateZ(-1.1).translate(r * 1.25, r * 1.5, d * 0.3),
        0xcfae80,
      );
      return [tb, ...ends, stub, stubEnd];
    }
    case "glass":
      // (plan 168 phase 16: a timber frame, its panes on edge between the rails — pale green)
      return [
        box(w, 0.05, d, 0, 0.025, 0, 0x8a6a42),
        box(0.05, h, d, -w / 2 + 0.025, h / 2, 0, 0x8a6a42),
        box(0.05, h, d, w / 2 - 0.025, h / 2, 0, 0x8a6a42),
        box(w, 0.05, d * 0.5, 0, h - 0.025, 0, 0x8a6a42),
        ...[-0.045, -0.015, 0.015, 0.045].map((z) => box(w - 0.12, h - 0.12, 0.008, 0, h / 2, z, 0xbfe3dc)),
      ];
    case "tools":
      return [
        box(w, h * 0.8, d, 0, h * 0.4, 0, 0xa8322a),
        box(w * 1.01, h * 0.06, d * 1.01, 0, h * 0.5, 0, 0x2a2a2a),
        box(w * 0.4, h * 0.06, 0.05, 0, h * 0.86, 0, 0x2a2a2a),
      ];
  }
}

const made = new Map<string, BufferGeometry>();
/** (plan 151 F7a) the life look's models adopted (tools/art/cargo/cargo.py → /life/cargo.glb): bumped each time, so a
 *  cache built on the old ones (items3d's piles) knows to make its own again */
let lifeRev = 0;
const life = new Map<string, BufferGeometry>();
export const cargoRev = (): number => lifeRev;
/** (plan 151) one load's procedural model — the far one, and the fallback till the life look's loads */
export function cargoFar(c: CargoKind): BufferGeometry {
  const key = `far|${c}`;
  let g = made.get(key);
  if (g) return g;
  const ps = parts(c);
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(key, g);
  return g;
}
/** (plan 168 phase 9, F12a) the courier's thermal backpack: a square insulated bag — its origin the middle of the face
 *  against the back, +z out of it —, the lid's band, a reflective strip, the two straps over the shoulders. */
export function thermalPack(): BufferGeometry {
  let g = made.get("thermal");
  if (g) return g;
  const O = 0xe8731c;
  const D = 0x24262a;
  const ps = [
    box(0.4, 0.42, 0.3, 0, 0, 0.15, O),
    box(0.405, 0.05, 0.305, 0, 0.19, 0.15, D),
    box(0.3, 0.035, 0.004, 0, 0.02, 0.302, 0xd8dcd8),
    box(0.405, 0.03, 0.305, 0, -0.195, 0.15, D),
    box(0.05, 0.4, 0.02, -0.12, 0.02, -0.01, D),
    box(0.05, 0.4, 0.02, 0.12, 0.02, -0.01, D),
    box(0.12, 0.02, 0.03, 0, 0.225, 0.15, D),
  ];
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set("thermal", g);
  return g;
}
/** One load's model (cached; never disposed — a handful of them): the life look's once adopted, else procedural. */
export function cargoModel(c: CargoKind): BufferGeometry {
  return life.get(c) ?? cargoFar(c);
}
/** (plan 151 F7a) The life look's scene: each load's root merged to one vertex-coloured mesh (its materials' colours),
 *  its origin kept at its bottom's middle — the beds, the piles, the loads aboard others' vehicles draw it from now. */
export function adoptLife(scene: Object3D) {
  scene.updateMatrixWorld(true);
  for (const c of [...Object.keys(CARGO), "trolley"]) {
    const root = scene.getObjectByName(c);
    if (!root || life.has(c)) continue;
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const out: BufferGeometry[] = [];
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      const g = m.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inv, m.matrixWorld));
      for (const a of Object.keys(g.attributes)) if (a !== "position" && a !== "normal") g.deleteAttribute(a);
      const mat = m.material as MeshStandardMaterial;
      out.push(tinted(g, mat?.color ? mat.color.getHex() : 0x888888));
    });
    if (!out.length) continue;
    const g = mergeGeometries(out, false);
    for (const p of out) p.dispose();
    if (g) life.set(c, g);
  }
  lifeRev++;
  // (the trolleys made on the old ones made again as they're asked for)
  for (const [k, g] of made)
    if (k.startsWith("trolley|")) {
      g.dispose();
      made.delete(k);
    }
}

/** (plan 151 phase 0) A pile of `n` of a load as it lies set down or spilled: side by side, then a tier up — up to
 *  PILE_MAX drawn (each a hair apart, a little turned). */
export const PILE_MAX = 8;
export function pileModel(c: CargoKind, n: number): BufferGeometry {
  const k = Math.max(1, Math.min(PILE_MAX, Math.round(n)));
  const key = `pile|${c}|${k}|${lifeRev}`;
  let g = made.get(key);
  if (g) return g;
  const one = cargoModel(c);
  const [w, h, d] = CARGO_SIZE[c];
  const across = 2;
  const per = across * 2;
  const ps: BufferGeometry[] = [];
  for (let i = 0; i < k; i++) {
    const tier = Math.floor(i / per);
    const j = i % per;
    const x = ((j % across) - (across - 1) / 2) * (w + 0.03);
    const z = (Math.floor(j / across) - 0.5) * (d + 0.03) * (k > across ? 1 : 0);
    const turn = (((i * 7919) % 13) / 13 - 0.5) * 0.25;
    ps.push(
      one
        .clone()
        .rotateY(turn)
        .translate(x + tier * 0.04, tier * (h + 0.005), z),
    );
  }
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(key, g);
  return g;
}

/** The hand trolley: its frame tipped back on its wheels, a stack of the load on its toe; its handles at +y top.
 *  The origin's between its wheels on the ground; its toe toward +z. */
export function trolleyModel(c: CargoKind | null, n: number): BufferGeometry {
  const key = `trolley|${c ?? ""}|${n}`;
  let g = made.get(key);
  if (g) return g;
  const STEEL = 0x3c5a7a;
  const frame = life.get("trolley");
  const ps: Part[] = frame
    ? [frame.clone()]
    : [
        box(0.03, 1.15, 0.03, -0.2, 0.6, -0.02, STEEL),
        box(0.03, 1.15, 0.03, 0.2, 0.6, -0.02, STEEL),
        box(0.44, 0.03, 0.03, 0, 1.16, -0.02, 0x1a1a1a),
        box(0.44, 0.02, 0.02, 0, 0.6, -0.02, STEEL),
        box(0.44, 0.015, 0.22, 0, 0.03, 0.1, STEEL),
        tinted(new CylinderGeometry(0.1, 0.1, 0.05, 12).rotateZ(Math.PI / 2).translate(-0.26, 0.1, -0.04), 0x1a1a1a),
        tinted(new CylinderGeometry(0.1, 0.1, 0.05, 12).rotateZ(Math.PI / 2).translate(0.26, 0.1, -0.04), 0x1a1a1a),
      ];
  if (c) {
    // (stacked a hair apart: one box each, not one slab)
    const [, h] = CARGO_SIZE[c];
    const each = cargoModel(c);
    for (let i = 0; i < Math.min(n, 6); i++)
      ps.push(
        each
          .clone()
          .scale(0.9, 0.9, 0.9)
          .translate(0, 0.04 + i * (h * 0.9 + 0.018), 0.12),
      );
  }
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(key, g);
  return g;
}

/** a load's name (en, pt) */
export const cargoName = (c: CargoKind, pt = false): string => CARGO[c].name[pt ? 1 : 0];
