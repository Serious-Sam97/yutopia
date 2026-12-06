// (plan 172) A lair's own piece by creature — the nest's hatch, the Hollow's cave mouth, the Moth's barn, the
// Drowned's culvert (tools/art/clues/build_clues.py) — where it stands and what of it stops a walker: the same for
// the client's picture and physics (tp/case3d.ts) and the server's physics (features/detective.ts).
import type { SolidBox3 } from "./shapes/index.ts";

/** `back`: how far beyond the lair's spot from the scene it stands; `sink`: how deep in the land; `walls`: [x, depth
 *  behind its front, half width, half depth, height], the piece's own metres */
export const DENS: Record<string, { prop: string; back: number; sink: number; walls: number[][] }> = {
  shadowed: { prop: "hatch", back: 1.4, sink: 0, walls: [] },
  hollow: {
    prop: "cave",
    back: 4.2,
    sink: 0.12,
    walls: [
      [-1.45, 1.3, 0.5, 1.4, 1.5],
      [1.45, 1.3, 0.5, 1.4, 1.5],
      [0, 2.7, 1.9, 0.6, 1.7],
    ],
  },
  moth: {
    prop: "barn",
    back: 4.6,
    sink: 0.05,
    walls: [
      [-2.14, 2.5, 0.07, 2.5, 3.5],
      [2.14, 2.5, 0.07, 2.5, 3.5],
      [0, 5, 2.2, 0.07, 3.5],
      [-1.9, 0.02, 0.3, 0.07, 3.5],
      [1.9, 0.02, 0.3, 0.07, 3.5],
      [-0.72, -0.02, 0.72, 0.06, 3],
    ],
  },
  drowned: {
    prop: "culvert",
    back: 3.8,
    sink: 0.1,
    walls: [
      [0, 0.3, 1.5, 0.16, 2.1],
      [0, 2.8, 3, 2, 1.6],
    ],
  },
};

/** The piece of `kind` at a lair found from a scene: its place (x, z on the land, y its base), its turn (three's
 *  rotation.y: its front back at whoever comes from the scene) and its walls as solids */
export function denAt(
  kind: string,
  scene: { x: number; y: number },
  lair: { x: number; y: number },
  ground: (x: number, z: number) => number,
): { prop: string; x: number; y: number; z: number; a: number; tall: boolean; walls: SolidBox3[] } {
  const den = DENS[kind] ?? DENS.shadowed;
  const dx = lair.x - scene.x;
  const dz = lair.y - scene.y;
  const d = Math.hypot(dx, dz) || 1;
  const x = lair.x + (dx / d) * den.back;
  const z = lair.y + (dz / d) * den.back;
  const y = ground(x, z) - den.sink;
  const a = Math.atan2(-dx, -dz);
  return {
    prop: den.prop,
    x,
    y,
    z,
    a,
    tall: den.back > 2,
    walls: den.walls.map(([bx, by, hx, hz, h]) => ({
      t: "box" as const,
      x: x + bx * Math.cos(a) - by * Math.sin(a),
      y: y + h / 2,
      z: z - bx * Math.sin(a) - by * Math.cos(a),
      hx,
      hy: h / 2 + 0.3,
      hz,
      a,
    })),
  };
}
