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

// (plan 168 phase 1, F2a) A dock a building: a bay painted out from a wall — a side or the back, off the street —
// where a truck backs in to be loaded and unloaded. The bay's own frame: its origin on the wall's line at the bay's
// middle (where the bumpers are), `a` the heading out of it (a vehicle straight in the bay nose out has this heading:
// cos a along x, sin a along z — the cars'), its length out along `a`, its width across.
// Found the same on the server and on every client (`bayFor`: once a building's rect, kept) — and a run's dock carries
// its bay as the server found it (Stop.bay), which is the one a back-in's judged by: a tree felled since, a thing God
// mode put down, may have moved where one would be found now.

/** The bay: wide enough for a lorry's mirrors, as long as a box truck; the apron past its mouth kept clear too (a
 *  trailer's length). */
export const BAY = { w: 3.4, l: 9, apron: 12 } as const;
/** How far off the wall a vehicle's tail stops against the bumpers (m). */
export const BAY_BUMP = 0.3;
/** A dock's stop (where its run's sent, what a load carried by hand is put down by): this far out from the wall. */
export const BAY_STOP = 2.5;
/** In the bay: the tail within this of the bumpers (m), within this of the bay's heading (rad), every wheel inside. */
export const BAY_GAP = 1.2;
export const BAY_ANGLE = (12 * Math.PI) / 180;
/** How much the ground may rise and fall over a bay and its apron (m). */
const BAY_STEEP = 1.2;

export type BaySide = "n" | "s" | "e" | "w";
export interface Bay {
  building: string;
  /** the bay's origin: on the wall, at its middle */
  x: number;
  z: number;
  /** the heading out of it */
  a: number;
  side: BaySide;
}

const OUT: Record<BaySide, readonly [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const OPP: Record<BaySide, BaySide> = { n: "s", s: "n", e: "w", w: "e" };
type Rect = { x0: number; z0: number; x1: number; z1: number };

/** A bay's ground: out from the wall `len` m (the bay, or the bay and its apron). */
export function bayRect(b: Pick<Bay, "x" | "z" | "side">, len: number = BAY.l): Rect {
  const [ox, oz] = OUT[b.side];
  return ox
    ? { x0: Math.min(b.x, b.x + ox * len), x1: Math.max(b.x, b.x + ox * len), z0: b.z - BAY.w / 2, z1: b.z + BAY.w / 2 }
    : {
        x0: b.x - BAY.w / 2,
        x1: b.x + BAY.w / 2,
        z0: Math.min(b.z, b.z + oz * len),
        z1: Math.max(b.z, b.z + oz * len),
      };
}
/** A point of a bay's frame (`along` m out from the wall, `across` m to its left looking out) in the world. */
export function bayPoint(b: Pick<Bay, "x" | "z" | "a">, along: number, across = 0): { x: number; z: number } {
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  return { x: b.x + c * along - s * across, z: b.z + s * along + c * across };
}
/** A world point in a bay's frame. */
export function inBayFrame(b: Pick<Bay, "x" | "z" | "a">, x: number, z: number): { along: number; across: number } {
  const c = Math.cos(b.a);
  const s = Math.sin(b.a);
  const dx = x - b.x;
  const dz = z - b.z;
  return { along: dx * c + dz * s, across: -dx * s + dz * c };
}

const over = (r: Rect, q: Rect) => q.x0 < r.x1 && r.x0 < q.x1 && q.z0 < r.z1 && r.z0 < q.z1;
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
  const [ox, oz] = OUT[side];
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

/** How a vehicle sits in a bay: its tail's gap to the bumpers (m; under 0: through the wall's line), how far its
 *  tail and its nose are off the bay's middle line (m), its angle to the bay's heading (rad, 0…π). `tail`: its back
 *  (shared transport.ts backPoint, out 0), `a`: the heading of what's backed in (a lorry: its trailer's), `len`: that
 *  body's length. */
export interface BayPose {
  gap: number;
  off: number;
  noseOff: number;
  angle: number;
}
export function bayPose(
  bay: Pick<Bay, "x" | "z" | "a">,
  tail: { x: number; z: number },
  a: number,
  len: number,
): BayPose {
  const t = inBayFrame(bay, tail.x, tail.z);
  const n = inBayFrame(bay, tail.x + Math.cos(a) * len, tail.z + Math.sin(a) * len);
  let d = Math.abs(a - bay.a) % (Math.PI * 2);
  if (d > Math.PI) d = Math.PI * 2 - d;
  return { gap: t.along - BAY_BUMP, off: Math.abs(t.across), noseOff: Math.abs(n.across), angle: d };
}
/** In the bay (F2a: only this counts): straight enough, close enough to the bumpers, its body between the lines
 *  (`width`: the body's). */
export function inBay(p: BayPose, width: number): boolean {
  const side = (BAY.w - width) / 2 + 0.05;
  return p.angle <= BAY_ANGLE && p.gap <= BAY_GAP && p.gap > -0.6 && p.off <= side && p.noseOff <= side + 0.15;
}
/** (F2a) The docking's grade, 0…1: 1 at 3° or straighter, 0.25 m or nearer the middle line, 0.5 m or nearer the
 *  bumpers — falling to 0 at the bay's limits; each pull forward to line up again takes a fifth off. */
export function bayGrade(p: BayPose, width: number, pulls = 0): number {
  const side = Math.max(0.3, (BAY.w - width) / 2);
  const part = (v: number, best: number, worst: number) => 1 - Math.max(0, Math.min(1, (v - best) / (worst - best)));
  const g =
    part(p.angle, (3 * Math.PI) / 180, BAY_ANGLE) * 0.4 +
    part(Math.max(p.off, p.noseOff), 0.25, Math.max(0.3, side)) * 0.35 +
    part(Math.max(0, p.gap), 0.5, BAY_GAP) * 0.25;
  return Math.max(0, Math.min(1, g * (1 - 0.2 * Math.min(4, Math.max(0, pulls)))));
}
/** The docking's share of a load's pay at grade `g` (F2a: to +15%). */
export const DOCKING_BONUS = 0.15;
