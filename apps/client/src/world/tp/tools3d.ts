import type { Tool } from "@yutopia/shared/builder";
import { BoxGeometry, type BufferGeometry, CylinderGeometry, TorusGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { tinted } from "./campus";

// (plan 148) The builder's tools in the hand, life size, vertex-coloured: the axe, the claw hammer, the sledgehammer.
// Each is drawn from where the right hand grips it (the origin), its handle up +y to its head; the head's face (the
// axe's edge, a hammer's striking face) toward +z. person3d.ts poses it (builderToolFrame) and the hands reach to it.

const WOOD = 0xa8794a;
const WOOD_DARK = 0x7a5534;
const STEEL = 0x8a9098;
const STEEL_DARK = 0x4a4f56;
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) =>
  tinted(new BoxGeometry(w, h, d).translate(x, y, z), c);
const rod = (r: number, h: number, y: number, c: number, r2 = r) =>
  tinted(new CylinderGeometry(r, r2, h, 8).translate(0, y, 0), c);

/** (plan 149) …and the detective's kit, held the same way: the magnifier (its lens up the handle), the fingerprint kit
 *  (a little case hanging from its handle) */
export type HandTool = Tool | "magnifier" | "printkit";
export const isHandTool = (k: unknown): k is HandTool =>
  k === "axe" || k === "hammer" || k === "sledge" || k === "magnifier" || k === "printkit";

/** How long each is (m: grip to head), and where the other hand takes it two-handed (m up the handle; 0: one hand). */
export const TOOL_LEN: Record<HandTool, { len: number; other: number }> = {
  axe: { len: 0.74, other: -0.04 },
  hammer: { len: 0.3, other: 0 },
  sledge: { len: 0.84, other: 0.3 },
  magnifier: { len: 0.17, other: 0 },
  printkit: { len: 0.2, other: 0 },
};

function parts(t: HandTool): BufferGeometry[] {
  const L = TOOL_LEN[t].len;
  switch (t) {
    case "axe":
      return [
        // (the haft, a little swelled at the end the hands hold)
        rod(0.016, L + 0.06, (L - 0.06) / 2, WOOD, 0.02),
        rod(0.021, 0.07, -0.05, WOOD_DARK),
        // (the head: its eye round the haft, the cheeks out to the edge, a short poll behind)
        box(0.05, 0.1, 0.06, 0, L - 0.03, 0, STEEL_DARK),
        box(0.024, 0.13, 0.12, 0, L - 0.03, 0.08, STEEL),
        box(0.012, 0.16, 0.02, 0, L - 0.03, 0.145, 0xc8ced6),
        box(0.04, 0.06, 0.04, 0, L - 0.03, -0.045, STEEL_DARK),
      ];
    case "hammer":
      return [
        rod(0.013, L + 0.05, (L - 0.05) / 2, WOOD, 0.016),
        // (the head across the handle's top: its round face ahead, the claw curling behind)
        box(0.03, 0.032, 0.07, 0, L - 0.01, 0.01, STEEL_DARK),
        tinted(new CylinderGeometry(0.018, 0.018, 0.035, 10).rotateX(Math.PI / 2).translate(0, L - 0.01, 0.06), STEEL),
        box(0.03, 0.02, 0.06, 0, L + 0.002, -0.05, STEEL),
        box(0.03, 0.02, 0.03, 0, L - 0.015, -0.085, STEEL),
      ];
    case "sledge":
      return [
        rod(0.018, L + 0.06, (L - 0.06) / 2, WOOD, 0.021),
        rod(0.022, 0.08, -0.05, 0x2a2a2a),
        // (the head: a heavy block, a face each end)
        box(0.075, 0.075, 0.22, 0, L, 0, STEEL_DARK),
        box(0.082, 0.082, 0.02, 0, L, 0.115, STEEL),
        box(0.082, 0.082, 0.02, 0, L, -0.115, STEEL),
      ];
    case "magnifier":
      return [
        // (a turned wooden handle, a brass collar, the brass ring round its lens — the lens facing +z)
        rod(0.012, 0.11, 0.03, WOOD_DARK, 0.015),
        rod(0.014, 0.02, 0.095, BRASS),
        tinted(new TorusGeometry(0.048, 0.006, 8, 24).translate(0, L, 0), BRASS),
        tinted(new CylinderGeometry(0.045, 0.045, 0.004, 24).rotateX(Math.PI / 2).translate(0, L, 0), GLASS),
      ];
    case "printkit":
      return [
        // (its handle in the fist, the little black case under it, a brush and a jar of powder clipped on its side)
        box(0.07, 0.012, 0.016, 0, 0.004, 0, 0x1c1c1c),
        box(0.012, 0.03, 0.014, -0.03, 0.02, 0, 0x1c1c1c),
        box(0.012, 0.03, 0.014, 0.03, 0.02, 0, 0x1c1c1c),
        box(0.2, 0.15, 0.07, 0, 0.11, 0, 0x26282c),
        box(0.202, 0.012, 0.072, 0, 0.12, 0, STEEL),
        rod(0.012, 0.05, 0.1, 0xd8d2c4).translate(0.08, 0, 0.042),
      ];
  }
}
const BRASS = 0xb08a3e;
const GLASS = 0xcfe6ef;

const made = new Map<HandTool, BufferGeometry>();
/** A tool's model (cached; never disposed — five of them). */
export function toolModel(t: HandTool): BufferGeometry {
  let g = made.get(t);
  if (g) return g;
  const ps = parts(t);
  g = mergeGeometries(ps, false);
  for (const p of ps) p.dispose();
  made.set(t, g);
  return g;
}
