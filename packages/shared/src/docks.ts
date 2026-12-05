// (plan 168 phase 1, F2a) A dock a building: a bay painted out from a wall — a side or the back, off the street —
// where a truck backs in to be loaded and unloaded. The bay's own frame: its origin on the wall's line at the bay's
// middle (where the bumpers are), `a` the heading out of it (a vehicle straight in the bay nose out has this heading:
// cos a along x, sin a along z — the cars'), its length out along `a`, its width across.
// Where each building's is: dock-sites.ts (it reads Grounds; this file is the bay's geometry alone, light enough for
// the page). Found the same on the server and on every client (`bayFor`: once a building's rect, kept) — and a run's dock carries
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

export const BAY_OUT: Record<BaySide, readonly [number, number]> = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
export type BayRect = { x0: number; z0: number; x1: number; z1: number };

/** A bay's ground: out from the wall `len` m (the bay, or the bay and its apron). */
export function bayRect(b: Pick<Bay, "x" | "z" | "side">, len: number = BAY.l): BayRect {
  const [ox, oz] = BAY_OUT[b.side];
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
