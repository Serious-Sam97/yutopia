import { BAY, BAY_OUT, type Bay, type BayRect, type BaySide, bayRect } from "./docks.ts";
import {
  BUILDINGS,
  type Building,
  CHUNK,
  DEPOTS,
  HOME_LOTS,
  STREET,
  terrainAt,
  treesIn,
  waterAt,
  wayOver,
} from "./grounds.ts";

// (plan 168 phase 1, F2a) Where each building's dock is (docks.ts: the bay itself): searched in Grounds.

/** How much the ground may rise and fall over a bay and its apron (m). */
const BAY_STEEP = 1.2;
const OPP: Record<BaySide, BaySide> = { n: "s", s: "n", e: "w", w: "e" };

const over = (r: BayRect, q: BayRect) => q.x0 < r.x1 && r.x0 < q.x1 && q.z0 < r.z1 && r.z0 < q.z1;
/** Why a bay can't be here (null: it can): its ground and apron on no other building, no way, no home lot, no
 *  depot's yard but its own, dry, flat enough, no tree and no street thing in it. */
export function bayFault(b: Building, bay: Pick<Bay, "x" | "z" | "side">): string | null {
  const r = bayRect(bay, BAY.apron);
  if (BUILDINGS.some((q) => q.key !== b.key && over(r, q))) return "a building";
  const way = wayOver(r);
  if (way) return way;
  if (HOME_LOTS.some((l) => over(r, l))) return "a home lot";
  if (DEPOTS.some((k) => k.key !== b.key && over(r, k.span))) return "a depot";
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (let x = r.x0; x <= r.x1; x += 1.5)
    for (let z = r.z0; z <= r.z1; z += 1.5) {
      if (waterAt(x, z)) return "water";
      const h = terrainAt(x, z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  if (hi - lo > BAY_STEEP) return "steep ground";
  const chunks = new Set<string>();
  for (const x of [r.x0, r.x1])
    for (const z of [r.z0, r.z1]) chunks.add(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
  for (const k of chunks) {
    const [cx, cz] = k.split(",").map(Number);
    if (treesIn(cx, cz).some((t) => t.x > r.x0 - 1 && t.x < r.x1 + 1 && t.z > r.z0 - 1 && t.z < r.z1 + 1))
      return "a tree";
  }
  if (STREET.some((t) => t.x > r.x0 - 0.5 && t.x < r.x1 + 0.5 && t.z > r.z0 - 0.5 && t.z < r.z1 + 0.5))
    return "a street thing";
  return null;
}

const bayAt = (b: Building, side: BaySide, t: number): Bay => {
  const [ox, oz] = BAY_OUT[side];
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  return {
    building: b.key,
    x: ox ? (ox > 0 ? b.x1 : b.x0) : cx + t,
    z: oz ? (oz > 0 ? b.z1 : b.z0) : cz + t,
    a: Math.atan2(oz, ox),
    side,
  };
};

/** A building's dock: a depot's is its big door (its yard's bay, plan 157); any other's the first place a bay fits —
 *  its back first, then its sides, its front last; along a wall its middle first, then toward its corners. Null when
 *  no bay fits anywhere (its loads are handed over at its door, as before). */
export function bayOf(b: Building): Bay | null {
  if (DEPOTS.some((k) => k.key === b.key)) return bayAt(b, b.face, 0);
  const sides: BaySide[] =
    b.face === "n" || b.face === "s" ? [OPP[b.face], "e", "w", b.face] : [OPP[b.face], "n", "s", b.face];
  for (const side of sides) {
    const along = side === "n" || side === "s" ? b.x1 - b.x0 : b.z1 - b.z0;
    const room = along - BAY.w - 0.6;
    if (room < 0) {
      // (a hut narrower than a bay: its bay centred on the wall)
      const bay = bayAt(b, side, 0);
      if (!bayFault(b, bay)) return bay;
      continue;
    }
    for (const k of [0, -0.3, 0.3, -0.45, 0.45]) {
      const bay = bayAt(b, side, k * room);
      if (!bayFault(b, bay)) return bay;
    }
  }
  return null;
}

const kept = new Map<string, Bay | null>();
/** A building's dock, found once for where the building is (`bayOf`). */
export function bayFor(b: Building): Bay | null {
  const k = `${b.key}|${b.x0}|${b.z0}|${b.x1}|${b.z1}|${b.face}`;
  let bay = kept.get(k);
  if (bay === undefined) {
    bay = bayOf(b);
    kept.set(k, bay);
  }
  return bay;
}
