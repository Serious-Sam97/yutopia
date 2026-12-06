import type { LotClaim } from "../homes.ts";

// The world's structure (docs/plan/72-the-3d-core.md, phase 6): what the building is made of, in
// one frame — world metres, x/y the ground plane (the land's own coords), z up — instead of a tile
// map per floor placed by its corner. Walls are segments with two faces, floors are slabs (polygons
// with holes, at a height), rooms are polygons. Saved as the world's layout version 4.
//
// Walls drawn at any angle, arcs, floors as any polygons, roofs (phase 11's free build tool); what
// was drawn in tiles — the generators', an old save's — on whole metres. Every reader asks the
// structure (query.ts): the floor under a point, a wall on the cells' edges, a floor's extent.

/** A point on the ground plane (world metres). */
export type XY = [number, number];
/** A closed polygon (its last point joins its first). An outline and its holes wind opposite ways
 *  (rings.ts); read by even-odd, the way doesn't matter. */
export type Ring = XY[];

export const STRUCTURE_VERSION = 4;

export interface Floor {
  /** the old floor number: a working height for the build tool and the HUD's label */
  index: number;
  name: string;
  /** its floor's height (m, world): the slab tops */
  z: number;
  /** open sky (the parking lot): no ceiling, snow falls */
  outdoor?: boolean;
  /** where someone arriving on this floor stands (world) */
  spawn?: XY;
  /** the floor's extent: the cells it was laid out on, its corner (world) and size in cells — a
   *  raster's bounds (the light's, the floor's bake) */
  grid: { x0: number; y0: number; w: number; h: number };
  /** a town building's storey (plan 112: its space — the building's key, its storey from 0 at its door, how high
   *  its walls stand to the floor above or its ceiling); none: the HQ's */
  space?: string;
  storey?: number;
  ceil?: number;
  /** its building taken away in a publish: kept, out of the world (a rollback brings it back) */
  away?: boolean;
  /** the quarter turn of its building's frame when it was laid (its door's side): turned since, laid again */
  turn?: number;
  /** (plan 123; a ground storey's) the layout's rounds of additions its space has had (furnishings.ts Piece.since) */
  added?: number;
  /** (plan 130; a home lot's ground storey) who it's whose, who else builds there */
  claim?: LotClaim;
  /** (plan 130; a home lot's ground storey) its foundation's height over the land (m): its floors and walls stand on it */
  found?: number;
}

/** A floor surface: one material, an outline with holes, at its floor's height. */
export interface Slab {
  id: string;
  floor: number;
  z: number;
  /** its top (the old floor char: "." wood, "," carpet, "_" tile, …) */
  top: string;
  outline: Ring;
  holes: Ring[];
}

/** A wall: a segment from `a` to `b` standing on `base` (m), `height` tall, centred on its line. */
export interface Wall {
  id: string;
  floor: number;
  a: XY;
  b: XY;
  base: number;
  height: number;
  /** what it's made of, as the old edge char: a material ("p" plaster, "w" walnut, "f" foam, "b"
   *  brick, "k" cork, "g" glass), upper case with a painted window, "h" a half wall — the face
   *  on its +y side (a wall along x) or +x side (along y) */
  front: string;
  /** the other face's material, when it isn't the front's (opaque faced walls only) */
  back?: string;
  /** an arc (phase 11): how far its middle stands off the straight line a–b (m), to that line's left
   *  (+: towards (−dy, dx)); half the chord at most, a half circle. None: straight (arc.ts) */
  bow?: number;
  /** how thick (m; phase 11.4: 0.1 a partition, 0.2, 0.3 an outer wall). None: WALL_T */
  thick?: number;
  /** a town building's own wall (plan 112: its space's shell — the kit draws it and the Grounds' solids hold it;
   *  here for the tools to snap to, hang on, paint the inside of and close rooms with; never moved nor erased) */
  shell?: boolean;
  /** its openings the kit cut (a shell's windows and door): along it from a (m), over its base (m) */
  gaps?: [number, number, number, number][];
  /** (plan 130 phase 3) not a wall but a fence, a railing, a spandrel, a gate (edit.ts WALL_STYLES): drawn as itself,
   *  solid as its box (a gate: open), never closing a room, taking no paint, door or window */
  style?: string;
  /** (plan 130 phase 3) its trims, both faces: "base" (skirting), "chair" (a rail at 0.9 m), "crown" (moulding at its
   *  top), "frieze" (a band under its top, outside) */
  /** (plan 130 phase 9) its faces' coverings (coverings.ts keys: a library material and its tint) over their paint */
  coverF?: string;
  coverB?: string;
  trim?: string[];
}

/** A room: an outline on a floor, with everything the old area kept (name, kind, owner, lock…). */
export interface Room {
  key: string;
  floor: number;
  /** the room: the face its walls close round (faces.ts), or its rectangle where they don't */
  outline: Ring;
  /** the room's rectangle as drawn (its outline's box; an area's x, y, w, h), world: x0, y0, x1, y1 */
  rect: [number, number, number, number];
  /** the rest of the old area, as it was (name, kind, priority, owner, dressing…) */
  props: Record<string, unknown>;
}

export interface Structure {
  version: typeof STRUCTURE_VERSION;
  key: string;
  name: string;
  /** the home floor (the studio): the old map's own */
  home: number;
  /** the world's arrival point (world) */
  spawn: XY;
  /** where the building's core stands (its stairs and elevators), world */
  core?: XY;
  floors: Floor[];
  slabs: Slab[];
  walls: Wall[];
  rooms: Room[];
  /** (plan 172) the built-in pieces that came after this world was made and were offered to it once (laid, or not
   *  where their spot was taken): never again — one an admin takes away stays away */
  laid?: string[];
  /** roofs over closed sets of walls (phase 11.7; none in older structures) */
  roofs?: Roof[];
  /** (plan 130) a floor's other layers, by name then floor: "tiles" (floors painted tile by tile — tiles.ts),
   *  "found" (foundations), "pools" — each its own shape, kept and sent as the structure's */
  layers?: Record<string, Record<string, unknown>>;
}

/** A roof over a closed set of walls (phase 11.7; the user's call: flat and pitched — gable, hip —
 *  now): its outline (world), the height of its eaves (m, world), its kind, how steep (degrees), and
 *  which way a gable's ridge runs (0: along the outline's long side, 1: across). */
export interface Roof {
  id: string;
  floor: number;
  outline: XY[];
  z: number;
  /** (plan 130 phase 7) and shed, half-hip, mansard, gambrel, Dutch gable, round; a dormer (a little gabled box on a
   *  roof's slope, its window in front), a chimney (a brick stack, `z` its foot, `top` its top) */
  kind:
    | "flat"
    | "gable"
    | "hip"
    | "shed"
    | "halfhip"
    | "mansard"
    | "gambrel"
    | "dutch"
    | "round"
    | "dormer"
    | "chimney";
  pitch: number;
  ridge?: 0 | 1;
  /** (plan 130) how far past its walls (m; none: ROOF_OVERHANG) */
  over?: number;
  /** (plan 130) what it's covered with (roof.ts ROOF_MATS; none: slate) */
  mat?: string;
  /** (plan 130) a chimney's top (world m) */
  top?: number;
}
