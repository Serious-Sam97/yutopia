import type { CatalogEntry } from "../catalog.ts";
import type { SeatSpec } from "../furniture.ts";
import { box, cyl, type KindShape, one } from "./units.ts";

// Plan 152 phases 4 and 7 (docs/plan/152-police-quality.md): the police station's own pieces — the holding cell's
// bars (a run of them, and one with the gate's gap: the gate itself the client's, swung as prisoners come and go —
// tp/cell3d.ts), its steel bunk and its steel toilet-and-sink; the booking corner's mugshot backdrop (the height
// lines) and its station (the camera on its arm, the fingerprint glass); the caged evidence lockers, the locked gun
// rack, the flags, the dispatcher's console and the wanted board. Their catalog entries, shapes (from their models:
// the client's world/furn/fam/police.ts), seats, spread into the shared tables (catalog.ts, shapes/index.ts,
// furniture.ts, hang.ts). Buildable (moved in build mode, placed free), but not in the shop: the station's alone. Measures from life: cell bars
// 2.4 m high at 0.15 m centres, a gate 0.95 m; a cell bunk 1.9 × 0.7 at 0.45; a combination toilet-sink 0.58 × 0.5,
// its basin at 0.9; a height chart to 2.1 m.

export const CATALOG = {
  cell_bars: { label: "Cell bars", w: 4, h: 1, solid: true, buildable: true },
  cell_gate_bars: { label: "Cell bars with gate", w: 4, h: 1, solid: true, buildable: true },
  cell_bunk: { label: "Cell bunk", w: 2, h: 1, solid: false, seat: true, buildable: true },
  cell_toilet: { label: "Cell toilet and sink", w: 1, h: 1, solid: true, buildable: true },
  mugshot_board: { label: "Mugshot backdrop", w: 1, h: 1, solid: true, buildable: true },
  booking_station: { label: "Booking station", w: 1, h: 1, solid: true, buildable: true },
  evidence_cage: { label: "Evidence lockers", w: 2, h: 1, solid: true, buildable: true },
  gun_rack: { label: "Gun rack", w: 1, h: 1, solid: true, buildable: true },
  flag_pair: { label: "Flags", w: 1, h: 1, solid: true, buildable: true },
  // (its screens glow — no light of their own: plan 152's guardrail)
  dispatch_console: { label: "Dispatch console", w: 2, h: 1, solid: true, buildable: true },
  wanted_board: { label: "Wanted board", w: 2, h: 1, solid: true, buildable: true },
  // (plan 172, what was left) the detective agency's own: the cage its gear's kept in, the Tracking Room's map table
  agency_cage: { label: "Agency cage", w: 2, h: 1, solid: true, buildable: true },
  map_table: { label: "Map table", w: 2, h: 1, solid: true, buildable: true },
} satisfies Record<string, CatalogEntry>;

/** The bars' line: along the footprint's middle (+v its front either way), the walls' to the walls' */
const BARS = { u0: 0.28, u1: 3.72, v0: 0.46, v1: 0.54, h: 2.4 };
/** The gate's gap in the gated run (its middle), m */
export const CELL_GATE = { u0: 1.525, u1: 2.475 };

export const SHAPES = {
  cell_bars: one(box(BARS.u0, BARS.v0, BARS.u1, BARS.v1, 0, BARS.h)),
  cell_gate_bars: one(
    box(BARS.u0, BARS.v0, CELL_GATE.u0, BARS.v1, 0, BARS.h),
    box(CELL_GATE.u1, BARS.v0, BARS.u1, BARS.v1, 0, BARS.h),
    // (the frame over the gate)
    box(CELL_GATE.u0, BARS.v0, CELL_GATE.u1, BARS.v1, 2.3, BARS.h),
  ),
  // (its back to the wall at v 0, its front out at +v)
  cell_bunk: one(box(0.05, 0.08, 1.95, 0.8, 0, 0.5)),
  cell_toilet: one(box(0.21, 0.08, 0.79, 0.6, 0, 0.95)),
  mugshot_board: one(box(0.05, 0.1, 0.95, 0.45, 0, 2.15)),
  booking_station: one(box(0.25, 0.28, 0.75, 0.72, 0, 1.62)),
  evidence_cage: one(box(0.05, 0.1, 1.95, 0.66, 0, 2.0)),
  gun_rack: one(box(0.08, 0.1, 0.92, 0.56, 0, 1.92)),
  flag_pair: one(cyl(0.5, 0.5, 0.24, 0, 2.35)),
  dispatch_console: one(box(0.05, 0.1, 1.95, 0.86, 0, 1.3)),
  wanted_board: one(box(0.1, 0.1, 1.9, 0.56, 0, 1.95)),
  agency_cage: one(box(0.05, 0.08, 1.95, 0.8, 0, 2.1)),
  map_table: one(box(0.1, 0.1, 1.9, 0.9, 0, 0.82)),
} satisfies Record<string, KindShape>;

export const SEATS: Record<string, SeatSpec> = {
  // (sat on the bunk's mattress, the wall behind — no back to lean on)
  cell_bunk: { top: 0.5, front: 0.3, back: null, lean: [0, 0] },
};
export const SURFACES: Record<string, number> = {};
export const STANDS: Record<string, number> = {};
export const HANGS: Record<string, [number, number, number]> = {};
