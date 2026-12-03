// The town's furnished buildings' layouts, by hand (docs/plan/113-the-furniture-by-hand.md), and the stairs of every
// other building with storeys. In each building's own frame (structure/furnishings.ts): from outside facing its
// door, `u` along its front from the left, `v` in from the front; a piece's footprint's middle and the way its front
// looks. Measured from life (design/furniture-by-hand/refs.md): a bar's back bar 0.95 behind its counter, its
// stools 0.68 apart; a booth's benches 1.9 a booth back to back; a 4-top's chairs pulled up to its edge; aisles
// 1.2 m and more; a shop's checkout by its door, its coolers on the back wall.
import type { Face, Layout, Piece } from "./furnishings.ts";

// ── the patterns rooms are made of ──
/** A diner's (or a bar's) booth: its table's end at the wall, a bench each side facing over it; `at` where along
 *  the wall its first bench's back stands. Walls: the building's left (u 0), right (u W), front (v 0), back (v D). */
function booth(wall: "left" | "right" | "front" | "back", at: number, W: number, D: number, v = 0): Piece[] {
  const t = 0.1; // (the wall's inner face)
  const along = (k: number) => at + k;
  if (wall === "left")
    return [
      { kind: "booth_table", u: t + 1.0, v: along(0.94), face: "right", variant: v },
      { kind: "booth_seat", u: t + 0.6, v: along(0.48), face: "in", variant: v },
      { kind: "booth_seat", u: t + 0.6, v: along(1.4), face: "out", variant: v },
    ];
  if (wall === "right")
    return [
      { kind: "booth_table", u: W - t - 1.0, v: along(0.94), face: "left", variant: v },
      { kind: "booth_seat", u: W - t - 0.6, v: along(0.48), face: "in", variant: v },
      { kind: "booth_seat", u: W - t - 0.6, v: along(1.4), face: "out", variant: v },
    ];
  if (wall === "front")
    return [
      { kind: "booth_table", u: along(0.94), v: t + 1.0, face: "in", variant: v },
      { kind: "booth_seat", u: along(0.48), v: t + 0.6, face: "right", variant: v },
      { kind: "booth_seat", u: along(1.4), v: t + 0.6, face: "left", variant: v },
    ];
  return [
    { kind: "booth_table", u: along(0.94), v: D - t - 1.0, face: "out", variant: v },
    { kind: "booth_seat", u: along(0.48), v: D - t - 0.6, face: "right", variant: v },
    { kind: "booth_seat", u: along(1.4), v: D - t - 0.6, face: "left", variant: v },
  ];
}
/** A table for four (0.76 square: the bar's oak, the diner's Formica) with a chair pulled up to each side (bentwood:
 *  variant 2), its seat's front at the table's edge. */
function fourTop(u: number, v: number, storey = 0, chair = 2, table = 0): Piece[] {
  const d = 0.72;
  return [
    { kind: "pub_table", u, v, face: "in", storey, variant: table },
    { kind: "chair", u, v: v - d, face: "in", variant: chair, storey },
    { kind: "chair", u, v: v + d, face: "out", variant: chair, storey },
    { kind: "chair", u: u - d, v, face: "right", variant: chair, storey },
    { kind: "chair", u: u + d, v, face: "left", variant: chair, storey },
  ];
}
/** A pub's high table by its window, a bar stool either side of it. */
function highTop(u: number, v: number, storey = 0): Piece[] {
  return [
    { kind: "high_table", u, v, face: "in", storey },
    { kind: "bar_stool", u: u - 0.6, v, face: "right", storey },
    { kind: "bar_stool", u: u + 0.6, v, face: "left", storey },
  ];
}
/** Pieces in a row along v at u (each `step` apart from `from`, `n` of them), all one way. */
function rowV(
  kind: string,
  u: number,
  from: number,
  step: number,
  n: number,
  face: Face,
  extra: Partial<Piece> = {},
): Piece[] {
  return Array.from({ length: n }, (_, i) => ({ kind, u, v: from + i * step, face, ...extra }));
}
function rowU(
  kind: string,
  v: number,
  from: number,
  step: number,
  n: number,
  face: Face,
  extra: Partial<Piece> = {},
): Piece[] {
  return Array.from({ length: n }, (_, i) => ({ kind, u: from + i * step, v, face, ...extra }));
}

// ── the bar (16 × 16, its shopfront glass to the floor, party walls each side; two storeys) ──
// The bar down the right-hand wall (a tavern's long counter, its back bar 0.95 behind, 13 stools), booths along the
// left-hand wall, four 4-tops between, high tables at the window, the jukebox by the booths; the stairs across the
// back, up to its function room: the pool table, a sofa by the windows, high tables.
const BAR: Layout = {
  stairs: { u: 6, v: 12, face: "left" },
  pieces: [
    // (from 3 m in from the glass to the back: seen from the door, the back wall free — refs.md §1)
    ...rowV("back_bar", 15.4, 4.5, 3, 3, "left", { variant: 0 }),
    ...rowV("bar_counter", 13.93, 4.5, 3, 3, "left", { variant: 0 }),
    ...rowV("bar_stool", 13.2, 3.4, 0.62, 14, "right"),
    ...[2.4, 4.3, 6.2, 8.1, 10.0].flatMap((v) => booth("left", v, 16, 16, 2)),
    ...fourTop(4.6, 5.2),
    ...fourTop(8.4, 5.2),
    ...fourTop(4.6, 9.0),
    ...fourTop(8.4, 9.0),
    ...highTop(3.0, 1.4),
    ...highTop(5.6, 1.4),
    ...highTop(11.2, 1.4),
    { kind: "jukebox", u: 0.6, v: 12.6, face: "right" },
    // upstairs: the function room
    { kind: "pool_table", u: 7.0, v: 6.0, face: "in", storey: 1 },
    { kind: "sofa", u: 0.55, v: 4.6, face: "right", storey: 1 },
    { kind: "coffee_table", u: 1.75, v: 4.6, face: "right", storey: 1 },
    ...highTop(13.6, 4.6, 1),
    ...highTop(13.6, 8.0, 1),
    // (plan 123, added after worlds had it laid: an umbrella stand just in the door, against the glass to its right)
    { kind: "umbrella_stand", u: 9.6, v: 0.4, face: "in", atWindow: true, since: 1 },
  ],
};

// ── the diner (18 × 14, windows all round, its door in the middle of its front; one storey) ──
// Its counter across the back with 13 chrome stools, the back counter under the back windows (the pastry case, the
// griddles, the prep counters); booths along the front windows each side of the door and along both ends; four
// 4-tops between; the jukebox by the counter's end.
const DINER: Layout = {
  pieces: [
    { kind: "cafe_counter", u: 7.0, v: 13.4, face: "out", variant: 2, atWindow: true },
    { kind: "kitchen_stove", u: 9.0, v: 13.4, face: "out", variant: 1, atWindow: true },
    { kind: "kitchen_stove", u: 10.0, v: 13.4, face: "out", variant: 1, atWindow: true },
    { kind: "counter", u: 11.5, v: 13.4, face: "out", atWindow: true },
    { kind: "counter", u: 13.5, v: 13.4, face: "out", atWindow: true },
    ...rowU("bar_counter", 11.48, 7, 3, 3, "out", { variant: 1 }),
    ...rowU("bar_stool", 10.74, 6.0, 0.68, 13, "in", { variant: 1 }),
    ...[0.1, 2.0, 3.9, 5.8, 10.3, 12.2, 14.1, 16.0].flatMap((u) => booth("front", u, 18, 14, 0)),
    ...[2.4, 4.3, 6.2, 8.1].flatMap((v) => [...booth("left", v, 18, 14, 0), ...booth("right", v, 18, 14, 0)]),
    ...fourTop(4.8, 5.0, 0, 2, 1),
    ...fourTop(4.8, 8.0, 0, 2, 1),
    ...fourTop(13.2, 5.0, 0, 2, 1),
    ...fourTop(13.2, 8.0, 0, 2, 1),
    // (at the counter's end, facing the room: every wall's windows)
    { kind: "jukebox", u: 4.85, v: 11.48, face: "out" },
    // (plan 123, added after: an umbrella stand just in the door, by the booth to its left)
    { kind: "umbrella_stand", u: 7.85, v: 0.4, face: "in", atWindow: true, since: 1 },
  ],
};

// ── the market (16 × 16, shopfront glass, a back door; a stockroom upstairs) ──
// The checkout left of the door facing the aisles, the ice-cream freezer by it; produce right of the door; wall
// shelves down the left and right; gondolas front to back with a 3 m main aisle off the door; the coolers along
// the back wall; the stairs in the back right corner up to the stockroom's shelving and its desk.
const MARKET: Layout = {
  stairs: { u: 12, v: 9, face: "out" },
  pieces: [
    { kind: "checkout", u: 5.6, v: 2.0, face: "in" },
    { kind: "ice_cream_freezer", u: 3.2, v: 2.0, face: "in" },
    // (past the first 2.5 m in from the door: its landing strip kept clear — refs.md §3)
    { kind: "produce_stand", u: 11.0, v: 3.4, face: "out" },
    { kind: "produce_stand", u: 13.2, v: 3.4, face: "out", variant: 1 },
    ...rowV("grocery_shelf", 0.54, 3.6, 2, 5, "right"),
    ...rowV("grocery_shelf", 15.46, 3.6, 2, 3, "left"),
    ...rowV("grocery_shelf", 3.4, 5.2, 2, 4, "right"),
    ...rowV("grocery_shelf", 6.0, 5.2, 2, 4, "right"),
    ...rowV("grocery_shelf", 10.0, 5.2, 2, 4, "left"),
    { kind: "grocery_shelf", u: 12.6, v: 5.2, face: "left" },
    ...rowU("drinks_fridge", 15.55, 5.6, 0.64, 10, "out"),
    // the stockroom
    ...rowV("shelving", 0.3, 4.6, 3.4, 3, "right", { storey: 1 }),
    ...rowU("shelving", 15.7, 4.6, 3.4, 2, "out", { storey: 1 }),
    { kind: "desk", u: 6.0, v: 5.0, face: "in", storey: 1 },
    { kind: "chair", u: 6.0, v: 5.85, face: "out", storey: 1 },
    // (plan 123, added after: an umbrella stand just in the door, before the checkout)
    { kind: "umbrella_stand", u: 6.5, v: 0.4, face: "in", atWindow: true, since: 1 },
  ],
};

// ── the farmhouse (14 × 12, a centre hall, two storeys of 2.67 and 2.9) ──
// In at the front door: the hall with the stairs straight ahead; the parlour on the left (the fire on its end wall,
// the sofa facing it, armchairs), the dining room on the right (its table for six, the bookcase); the kitchen across
// the back (the range, the counters, the sink under the window, the fridge), its back door. Upstairs: a bedroom each
// side of the hall (a double bed with its head to the hall wall, its nightstands, a wardrobe between the front windows), and
// a reading corner at the back.
const FARMHOUSE: Layout = {
  stairs: { u: 5, v: 2, face: "out" },
  walls: [
    // the hall's walls, an opening each side by the front door
    { storey: 0, a: [5, 0.1], b: [5, 1.0] },
    { storey: 0, a: [5, 2.1], b: [5, 7] },
    { storey: 0, a: [9, 0.1], b: [9, 1.0] },
    { storey: 0, a: [9, 2.1], b: [9, 7] },
    // the front rooms' back walls, an opening each into the kitchen
    { storey: 0, a: [0.1, 7], b: [2.0, 7] },
    { storey: 0, a: [3.0, 7], b: [5, 7] },
    { storey: 0, a: [9, 7], b: [11.0, 7] },
    { storey: 0, a: [12.0, 7], b: [13.9, 7] },
    // upstairs: the bedrooms' walls, their doorways off the hall by the landing
    { storey: 1, a: [5, 0.1], b: [5, 0.4] },
    { storey: 1, a: [5, 1.4], b: [5, 9] },
    { storey: 1, a: [9, 0.1], b: [9, 0.4] },
    { storey: 1, a: [9, 1.4], b: [9, 9] },
  ],
  pieces: [
    // the parlour
    { kind: "fireplace", u: 0.6, v: 4.4, face: "right" },
    { kind: "sofa", u: 4.35, v: 4.4, face: "left", variant: 1 },
    { kind: "coffee_table", u: 3.0, v: 4.4, face: "left" },
    { kind: "rug", u: 2.6, v: 4.4, face: "left" },
    { kind: "armchair", u: 2.0, v: 2.4, face: "in", variant: 1 },
    { kind: "rocking_chair", u: 2.0, v: 6.3, face: "out" },
    // the dining room
    { kind: "farm_table", u: 11.3, v: 3.8, face: "left" },
    ...rowV("chair", 10.45, 3.3, 1.0, 2, "right", { variant: 2 }),
    ...rowV("chair", 12.15, 3.3, 1.0, 2, "left", { variant: 2 }),
    { kind: "chair", u: 11.3, v: 2.45, face: "in", variant: 2 },
    { kind: "chair", u: 11.3, v: 5.15, face: "out", variant: 2 },
    { kind: "bookcase", u: 13.4, v: 4.4, face: "left" },
    // the kitchen
    { kind: "kitchen_stove", u: 5.5, v: 11.4, face: "out", variant: 0 },
    { kind: "counter", u: 7.0, v: 11.4, face: "out" },
    { kind: "kitchen_sink", u: 8.45, v: 11.4, face: "out", variant: 0, atWindow: true },
    { kind: "dishwasher", u: 9.4, v: 11.4, face: "out", variant: 1 },
    { kind: "fridge", u: 12.6, v: 11.4, face: "out" },
    { kind: "cupboard", u: 0.6, v: 10.8, face: "right" },
    { kind: "coat_rack", u: 2.0, v: 11.35, face: "out" },
    // (the kitchen's own table, for four, by its side window)
    { kind: "farm_table", u: 2.3, v: 9.2, face: "in", variant: 0 },
    { kind: "chair", u: 1.8, v: 8.35, face: "in", variant: 2 },
    { kind: "chair", u: 2.8, v: 8.35, face: "in", variant: 2 },
    { kind: "chair", u: 1.8, v: 10.05, face: "out", variant: 2 },
    { kind: "chair", u: 2.8, v: 10.05, face: "out", variant: 2 },
    // upstairs: the bedrooms
    { kind: "double_bed", u: 3.35, v: 5.0, face: "left", variant: 0, storey: 1 },
    { kind: "bedside_table", u: 4.5, v: 3.6, face: "left", storey: 1 },
    { kind: "bedside_table", u: 4.5, v: 6.4, face: "left", storey: 1 },
    { kind: "wardrobe", u: 3.55, v: 0.6, face: "in", variant: 0, storey: 1 },
    { kind: "runner_rug", u: 1.4, v: 5.0, face: "right", storey: 1 },
    { kind: "rocking_chair", u: 1.2, v: 9.8, face: "in", skew: 30, storey: 1 },
    { kind: "double_bed", u: 10.65, v: 5.0, face: "right", variant: 1, storey: 1 },
    { kind: "bedside_table", u: 9.5, v: 3.6, face: "right", storey: 1 },
    { kind: "bedside_table", u: 9.5, v: 6.4, face: "right", storey: 1 },
    { kind: "wardrobe", u: 10.45, v: 0.6, face: "in", variant: 1, storey: 1 },
    { kind: "runner_rug", u: 12.6, v: 5.0, face: "left", storey: 1 },
    { kind: "armchair", u: 12.8, v: 9.8, face: "in", skew: -30, variant: 1, storey: 1 },
    // the reading corner behind the stairs, between the bedrooms
    { kind: "bookcase", u: 7.0, v: 11.4, face: "out", storey: 1 },
    { kind: "armchair", u: 7.0, v: 10.0, face: "in", variant: 0, storey: 1 },
  ],
};

// ── the barn (18 wide × 24 deep, its big door in the front's middle; a hay loft over) ──
// Its drive floor down the middle from the big door; a row of box stalls along each side wall, their backs to it,
// their doors on the floor; the workbench by the door, hay stacked at the back, a couple of bales to sit on; the
// stairs up in the back corner to the loft, its hay mow.
const BARN: Layout = {
  stairs: { u: 14, v: 17, face: "out" },
  pieces: [
    ...rowV("horse_stall", 2.1, 5.5, 3.0, 5, "right", { atWindow: true, variant: 1 }),
    ...rowV("horse_stall", 15.9, 5.5, 3.0, 4, "left", { atWindow: true, variant: 1 }),
    { kind: "workbench", u: 1.9, v: 0.6, face: "in" },
    { kind: "hay_stack", u: 7.0, v: 22.8, face: "out" },
    { kind: "hay_stack", u: 9.1, v: 22.8, face: "out", variant: 1 },
    { kind: "hay_stack", u: 7.0, v: 20.7, face: "out" },
    { kind: "hay_bale", u: 12.0, v: 3.0, face: "left" },
    { kind: "hay_bale", u: 12.4, v: 4.0, face: "left", skew: 20 },
    // the loft's hay
    ...[2.0, 4.1, 6.2, 8.3, 10.4].flatMap((u) => [
      { kind: "hay_stack", u, v: 2.2, face: "in" as const, storey: 1 },
      { kind: "hay_stack", u, v: 4.3, face: "in" as const, storey: 1 },
    ]),
    ...[3.0, 5.1, 7.2].flatMap((v) => [{ kind: "hay_stack", u: 2.0, v: 6.4 + v, face: "in" as const, storey: 1 }]),
    // (a mow's worth down the other side, clear of the stairs' well at the back)
    ...[2.2, 4.3, 6.4, 8.5, 10.6, 12.7].flatMap((v) => [
      { kind: "hay_stack", u: 16.0, v, face: "in" as const, storey: 1, variant: 1 },
      { kind: "hay_stack", u: 13.9, v, face: "in" as const, storey: 1 },
    ]),
    { kind: "hay_bale", u: 9.0, v: 8.0, face: "in", storey: 1 },
    { kind: "hay_bale", u: 9.6, v: 9.0, face: "left", skew: 15, storey: 1 },
  ],
};

// ── the gatehouse (6 × 5, glass round three sides, its door in the solid one; one storey) ──
// The guard's desk under a side window's sill, looking along the road, the chair at it; the supply locker against the
// solid wall by the door, a coat rack; a table and chair for a break at the back.
const GATEHOUSE: Layout = {
  pieces: [
    // (a desk under the sill of a side window, looking along the road; no monitors before the glass — refs.md §6)
    { kind: "desk", u: 5.4, v: 2.2, face: "left", variant: 1 },
    { kind: "chair", u: 4.5, v: 2.2, face: "right", variant: 1 },
    { kind: "locker", u: 1.3, v: 0.6, face: "in" },
    { kind: "coat_rack", u: 4.2, v: 0.5, face: "in" },
    // (the break corner at the back)
    { kind: "pub_table", u: 1.0, v: 4.2, face: "in" },
    { kind: "chair", u: 1.0, v: 3.45, face: "in", variant: 2 },
  ],
};

// ── the Strike Park's lobby (docs/plan/115, arc F): its own rooms (the canteen and the bar are the diner's and the
// bar's twins). Frames as the town's: u along the front from the left, v in from the door. ──

// the armory (16 × 10): two rows of lockers back to back down the middle, the workbenches at the back, the cases on
// the right, the quartermaster's table and the plan chest by the door, crates in the back corner
const STRIKE_ARMORY: Layout = {
  pieces: [
    ...rowU("wardrobe", 4.6, 3.4, 2.2, 4, "out"),
    ...rowU("wardrobe", 5.6, 3.4, 2.2, 4, "in"),
    ...rowU("workbench", 8.2, 3.0, 2.4, 4, "out"),
    ...rowV("display_cabinet", 13.6, 3.2, 1.3, 4, "left"),
    { kind: "folding_table", u: 3.2, v: 2.4, face: "in" },
    { kind: "plan_chest", u: 12.6, v: 1.8, face: "in" },
    { kind: "record_crates", u: 1.6, v: 7.8, face: "right" },
    { kind: "record_crates", u: 1.6, v: 6.8, face: "right" },
    { kind: "track_lights", u: 8.0, v: 5.0, face: "out" },
  ],
};
// the briefing hall (28 × 12): the stage at the back with its whiteboard, the projector over the room, two banks of
// bleachers either side of the aisle up the middle
const STRIKE_HALL: Layout = {
  pieces: [
    ...rowU("stage_riser", 10.0, 11.0, 2.0, 4, "out"),
    { kind: "mobile_whiteboard", u: 8.4, v: 10.0, face: "out" },
    { kind: "ceiling_projector", u: 14.0, v: 6.0, face: "in" },
    ...rowU("bleachers", 4.5, 5.2, 3.2, 2, "in"),
    ...rowU("bleachers", 4.5, 19.6, 3.2, 2, "in"),
    ...rowU("bleachers", 7.8, 5.2, 3.2, 2, "in"),
    ...rowU("bleachers", 7.8, 19.6, 3.2, 2, "in"),
    { kind: "track_lights", u: 14.0, v: 9.0, face: "out" },
  ],
};
// the trophy hall (20 × 9): a run of cases down the middle, a trophy on each, the sculpture behind them on its rug
const STRIKE_TROPHIES: Layout = {
  pieces: [
    ...rowU("display_cabinet", 4.0, 4.4, 1.6, 8, "out"),
    ...rowU("trophy", 4.0, 4.4, 1.6, 8, "out"),
    { kind: "round_rug", u: 10.0, v: 6.6, face: "out" },
    { kind: "sculpture", u: 10.0, v: 6.6, face: "out" },
    { kind: "track_lights", u: 10.0, v: 4.5, face: "out" },
  ],
};
// the war room (24 × 9, two storeys): banks of monitors across the room with a chair at each, the security desk by
// the door; upstairs the planning room — the table, the plan chest, the whiteboards
const STRIKE_WAR: Layout = {
  stairs: { u: 21.0, v: 1.0, face: "left" },
  pieces: [
    ...rowU("corner_desk", 4.6, 5.0, 2.8, 5, "out"),
    ...rowU("gaming_chair", 5.9, 5.0, 2.8, 5, "out"),
    ...rowU("security_monitors", 7.4, 7.0, 4.0, 3, "out"),
    { kind: "security_desk", u: 3.0, v: 2.2, face: "out" },
    { kind: "gaming_chair", u: 3.0, v: 3.3, face: "out" },
    { kind: "ceiling_projector", u: 11.0, v: 4.0, face: "in" },
    { kind: "plan_chest", u: 5.0, v: 4.5, face: "out", storey: 1 },
    { kind: "folding_table", u: 11.0, v: 4.5, face: "out", storey: 1 },
    ...rowU("gaming_chair", 5.5, 10.2, 1.6, 2, "out", { storey: 1 }),
    { kind: "mobile_whiteboard", u: 9.0, v: 7.4, face: "out", storey: 1 },
    { kind: "mobile_whiteboard", u: 13.0, v: 7.4, face: "out", storey: 1 },
  ],
};

// ── (plan 146) the police station (18 × 16, its door mid-front; one storey) ──
// The lobby by the door — a bench each side of it under the windows —, the front counter across the room behind it:
// booking on the left (grounds.ts STATION.booking before it), the front desk on the right (STATION.desk: hiring);
// the officers' desks in two rows behind, the way down the middle kept clear to the back; the holding cell in the
// back left corner (its bars the client's: tp/cell3d.ts) with its bench; the lockers on the right-hand wall
// (STATION.locker: the taser); the duty sergeant's desk and its monitors at the back.
const P1 = { since: 1 } as const;
const STATION_LAYOUT: Layout = {
  pieces: [
    { kind: "bench", u: 3.6, v: 0.55, face: "in" },
    { kind: "bench", u: 14.4, v: 0.55, face: "in" },
    { kind: "plant", u: 0.6, v: 0.6, face: "in" },
    { kind: "water_cooler", u: 17.4, v: 0.6, face: "in" },
    // the front counter (its lobby side at v 2.9), the clerks' chairs behind it
    ...rowU("reception", 3.4, 2.8, 3, 2, "out"),
    ...rowU("reception", 3.4, 12.2, 3, 2, "out"),
    ...rowU("chair", 4.5, 2.8, 3, 2, "out"),
    ...rowU("chair", 4.5, 12.2, 3, 2, "out"),
    // the officers' desks, two rows of four, a chair behind each
    ...[2.4, 5.6, 12.4, 15.6].flatMap((u) => [
      { kind: "desk", u, v: 6.6, face: "out" as const },
      { kind: "chair", u, v: 7.5, face: "out" as const },
      { kind: "desk", u, v: 9.4, face: "out" as const },
      { kind: "chair", u, v: 10.3, face: "out" as const },
    ]),
    // the cell's bench along its back wall
    { kind: "bench", u: 16.1, v: 15.35, face: "out" },
    // the lockers on the right-hand wall
    ...rowV("locker", 0.54, 14.0, 0.95, 2, "right"),
    { kind: "first_aid_cabinet", u: 17.6, v: 7.9, face: "left" },
    // the sergeant's desk and the monitors behind
    { kind: "security_desk", u: 9.0, v: 13.0, face: "out" },
    { kind: "chair", u: 9.0, v: 13.9, face: "out" },
    { kind: "security_monitors", u: 9.0, v: 15.4, face: "out" },
    ...rowV("filing_cabinet", 17.4, 10.7, 0.9, 2, "left"),
    { kind: "mobile_whiteboard", u: 13.2, v: 15.3, face: "out" },
    // (plan 152, round 1) the station alive: the cell's bars (solid now: the gate's gap in the east run, its gate the
    // client's) with a steel bunk and a toilet-and-sink along its west wall; the booking corner in the lobby's left —
    // the mugshot backdrop on the side wall, the camera's station facing it; the wanted board on the right-hand wall
    // behind the counter; the evidence cage, the locked gun rack and the flags across the back (the back door kept
    // clear), the dispatcher's console under the back window between the monitors and the whiteboard
    { kind: "cell_bars", u: 16.12, v: 12.4, face: "out", ...P1 },
    { kind: "cell_gate_bars", u: 14.4, v: 14.16, face: "left", atWindow: true, ...P1 },
    { kind: "cell_bunk", u: 17.4, v: 13.45, face: "left", ...P1 },
    { kind: "cell_toilet", u: 17.4, v: 14.76, face: "left", ...P1 },
    { kind: "mugshot_board", u: 17.4, v: 1.8, face: "left", ...P1 },
    { kind: "booking_station", u: 15.3, v: 1.85, face: "right", ...P1 },
    { kind: "wanted_board", u: 0.6, v: 4.7, face: "right", ...P1 },
    { kind: "evidence_cage", u: 2.6, v: 15.4, face: "out", ...P1 },
    { kind: "gun_rack", u: 5.8, v: 15.4, face: "out", ...P1 },
    { kind: "flag_pair", u: 7.75, v: 14.85, face: "out", ...P1 },
    { kind: "dispatch_console", u: 11.15, v: 15.4, face: "out", atWindow: true, ...P1 },
  ],
};

// ── (plan 150) the clinic (20 × 18, its double door mid-front; two storeys) ──
// Its stairs where plan 112's rule put them (along the front, left of the door: worlds have them there). The lobby by
// the door: the reception desk on the right facing in from the door (its receptionist behind — the cast's), the
// waiting chairs down the left wall past the stairs, a water cooler and a plant in the front corners; the nurse's desk
// mid-room; three exam bays across the back — an exam bed against the wall each, curtain screens between them —, the
// medicine cabinets and the first-aid cabinet on the side walls. Every piece a round-1 addition: worlds laid with plan
// 112's fits get it once in their place (spaces.ts layoutAdditions: `fitsGone`).
const C1 = { since: 1 } as const;
const CLINIC_LAYOUT: Layout = {
  stairs: { u: 1, v: 0, face: "right" },
  fitsGone: 1,
  pieces: [
    { kind: "reception", u: 15.0, v: 3.4, face: "out", ...C1 },
    { kind: "chair", u: 15.0, v: 4.5, face: "out", ...C1 },
    { kind: "water_cooler", u: 19.4, v: 0.6, face: "in", ...C1 },
    { kind: "plant", u: 12.6, v: 0.6, face: "in", ...C1 },
    // (the waiting chairs between the left wall's windows)
    ...[4.4, 5.2, 6.0, 8.1, 8.9, 9.7].map((v) => ({ kind: "chair", u: 0.6, v, face: "right" as const, ...C1 })),
    { kind: "filing_cabinet", u: 19.4, v: 4.8, face: "left", ...C1 },
    // the nurse's desk mid-room, her chair behind
    { kind: "desk", u: 15.0, v: 9.6, face: "out", ...C1 },
    { kind: "chair", u: 15.0, v: 10.5, face: "out", ...C1 },
    // the three bays across the back, their beds' raised heads between its windows (the back door kept clear):
    // screens between
    ...[1.6, 8.3, 15.15].map((u) => ({ kind: "exam_bed", u, v: 17.3, face: "out" as const, ...C1 })),
    ...[6.4, 11.7].map((u) => ({ kind: "curtain_screen", u, v: 15.8, face: "right" as const, ...C1 })),
    { kind: "medicine_cabinet", u: 18.6, v: 17.6, face: "out", ...C1 },
    { kind: "medicine_cabinet", u: 19.5, v: 12.9, face: "left", ...C1 },
    { kind: "first_aid_cabinet", u: 19.6, v: 9.0, face: "left", ...C1 },
  ],
};

export const FURNISHED: Record<string, Layout> = {
  "strike-armory": STRIKE_ARMORY,
  "strike-hall": STRIKE_HALL,
  "strike-trophies": STRIKE_TROPHIES,
  "strike-war": STRIKE_WAR,
  bar: BAR,
  diner: DINER,
  market: MARKET,
  farmhouse: FARMHOUSE,
  barn: BARN,
  gatehouse: GATEHOUSE,
  station: STATION_LAYOUT,
  clinic: CLINIC_LAYOUT,
};

/** The stairs of the buildings with storeys and no furniture of theirs: by hand, clear of the door and its way in.
 *  A house (8 × 10) up from its hall along its right-hand wall, its door toward the front door, as a narrow house's
 *  run; a shop's (14 × 14) in its back corner away from its back door (its stockroom over); the hall's (26 × 20) in
 *  its back corner; the hotel's (20 × 22) off its lobby along its right-hand wall. */
const HOUSE = { u: 4, v: 3, face: "out" as const };
const SHOP = { u: 10, v: 7, face: "out" as const };
export const STAIRS: Record<string, { u: number; v: number; face: Face }> = {
  ...Object.fromEntries(
    ["w0", "w1", "w2", "w3", "w4", "w5", "w6", "e0", "e1", "e2", "e3", "e4", "e5", "e6"].map((k) => [
      `house-${k}`,
      HOUSE,
    ]),
  ),
  books: SHOP,
  hardware: SHOP,
  motors: SHOP,
  bakery: SHOP,
  laundry: SHOP,
  post: SHOP,
  hall: { u: 22, v: 13, face: "out" },
  hotel: { u: 16, v: 6, face: "out" },
};
