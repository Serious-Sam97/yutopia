import { CARGO_BOX, type CargoKind } from "../transport.ts";
import { MODEL_BEDS } from "./beds-measured.ts";

// (docs/plan/159-jobs-feedback.md, F1) Each carrying model's back as measured on the model (tools/art/cars/beds.py):
// its floor, walls, roof and what stands in from its sides. The client lays its load in it and puts its walls on Jolt
// (apps/client/src/world/transport-bed.ts); the server counts from it what fits, so a load that won't go in the
// model's back (milk churns in a saloon's boot, timber in a hatch's) is refused rather than carried unseen.

/** A model's back: glTF frame (x ahead, y up, z right) from the ground under its centre of gravity — a trailer's
 *  under its kingpin. */
export interface ModelBed {
  x0: number;
  x1: number;
  zl: number;
  zr: number;
  /** the width between what stands in from its sides */
  in: [number, number];
  floor: number;
  /** null: open over its top (a pickup's bed, a flatbed) */
  roof: number | null;
  /** each wall's top (a pickup's front: its cab's roof) */
  walls: { front: number; back: number; left: number; right: number };
  /** what stands in from its sides (a wheel tub): [x0, y0, z0, x1, y1, z1] */
  blocks: number[][];
}

/** What a load is laid in: its length (x0…x1), the width between what stands in (w, about zc), its floor, how high
 *  it's laid (to the roof; open: its sides), open over its top or not. */
export interface BedSpace {
  x0: number;
  x1: number;
  w: number;
  floor: number;
  wall: number;
  open: boolean;
}

/** A measured back as the space a load is laid in. */
export function bedSpace(m: ModelBed): BedSpace & { zc: number } {
  const open = m.roof === null;
  const [l, r] = m.in;
  return {
    x0: m.x0,
    x1: m.x1,
    w: r - l,
    zc: (l + r) / 2,
    floor: m.floor,
    wall: open ? Math.min(m.walls.left, m.walls.right) - m.floor : (m.roof as number) - m.floor,
    open,
  };
}

/** how many of a cargo's boxes a back holds laid in (lengthwise, a hand's width apart) under its roof — none that
 *  wouldn't fit between its walls; an open bed: stacked as high as it goes (what's over its sides can go over them,
 *  a longer load over its tailgate let down) */
export function bedHolds(b: BedSpace, c: CargoKind): number {
  const [sx, sy, sz] = CARGO_BOX[c];
  if (sx + 0.04 > b.w) return 0;
  if (b.open) return Number.POSITIVE_INFINITY;
  const GAP = 0.03;
  const across = Math.floor((b.w - 0.04 + GAP) / (sx + GAP));
  const along = Math.floor((b.x1 - b.x0 - 0.04 + GAP) / (sz + GAP));
  const tiers = Math.floor((b.wall - 0.02) / (sy + 0.01));
  return Math.max(0, across) * Math.max(0, along) * Math.max(0, tiers);
}

/** A vehicle's back as measured on its model (its variant's; a lorry's: its trailer's) — none measured: null. */
export function modelBedOf(kind: string, variant: string): ModelBed | null {
  if (kind === "lorry") return MODEL_BEDS["lorry-trailer"] ?? null;
  return MODEL_BEDS[variant] ?? (kind === "boxtruck" ? (MODEL_BEDS.boxtruck ?? null) : null);
}

/** How many of a cargo's boxes this vehicle's model holds (none measured: no limit but its places). */
export function modelHolds(kind: string, variant: string, c: CargoKind): number {
  const m = modelBedOf(kind, variant);
  return m ? bedHolds(bedSpace(m), c) : Number.POSITIVE_INFINITY;
}
