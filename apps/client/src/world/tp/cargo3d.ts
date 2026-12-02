import { CARGO, type CargoKind } from "@yutopia/shared/transport";
import { BoxGeometry, type BufferGeometry, CylinderGeometry } from "three";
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

/** each load's box: width (across the chest), height, depth (m) */
export const CARGO_SIZE: Record<CargoKind, [number, number, number]> = {
  bag: [0.28, 0.32, 0.16],
  pizza: [0.36, 0.15, 0.36],
  parcel: [0.4, 0.3, 0.3],
  crate: [0.6, 0.4, 0.42],
  milk: [0.34, 0.6, 0.34],
  hay: [0.8, 0.42, 0.45],
  timber: [0.36, 0.15, 1.4],
  tools: [0.6, 0.32, 0.3],
  // (plan 148) a log off a felled tree: lying along its depth
  log: [0.32, 0.32, 2.4],
};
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
      // (bark round, a little uneven; its sawn ends pale wood with a darker heart)
      const r = w / 2;
      const bark = tinted(
        new CylinderGeometry(r * 0.95, r, d, 10, 1, true).rotateX(Math.PI / 2).translate(0, r, 0),
        0x5a4232,
      );
      const ends = [-1, 1].flatMap((k) => [
        tinted(
          new CylinderGeometry(r * 0.97, r * 0.97, 0.02, 10).rotateX(Math.PI / 2).translate(0, r, (k * d) / 2),
          0xd8b98a,
        ),
        tinted(
          new CylinderGeometry(r * 0.3, r * 0.3, 0.024, 8).rotateX(Math.PI / 2).translate(0, r, (k * d) / 2),
          0xa87c4e,
        ),
      ]);
      return [bark, ...ends];
    }
    case "tools":
      return [
        box(w, h * 0.8, d, 0, h * 0.4, 0, 0xa8322a),
        box(w * 1.01, h * 0.06, d * 1.01, 0, h * 0.5, 0, 0x2a2a2a),
        box(w * 0.4, h * 0.06, 0.05, 0, h * 0.86, 0, 0x2a2a2a),
      ];
  }
}

const made = new Map<string, BufferGeometry>();
/** One load's model (cached; never disposed — eight of them). */
export function cargoModel(c: CargoKind): BufferGeometry {
  let g = made.get(c);
  if (g) return g;
  const ps = parts(c);
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(c, g);
  return g;
}

/** The hand trolley: its frame tipped back on its wheels, a stack of the load on its toe; its handles at +y top.
 *  The origin's between its wheels on the ground; its toe toward +z. */
export function trolleyModel(c: CargoKind | null, n: number): BufferGeometry {
  const key = `trolley|${c ?? ""}|${n}`;
  let g = made.get(key);
  if (g) return g;
  const STEEL = 0x3c5a7a;
  const ps: Part[] = [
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
    const each = parts(c);
    for (let i = 0; i < Math.min(n, 6); i++)
      for (const p of each)
        ps.push(
          p
            .clone()
            .scale(0.9, 0.9, 0.9)
            .translate(0, 0.04 + i * (h * 0.9 + 0.018), 0.12),
        );
    for (const p of each) p.dispose();
  }
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(key, g);
  return g;
}

/** a load's name (en, pt) */
export const cargoName = (c: CargoKind, pt = false): string => CARGO[c].name[pt ? 1 : 0];
