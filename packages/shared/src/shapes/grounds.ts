// The Grounds' solids in metres (docs/plan/50-the-volume.md, A): everything out on the land a body
// walks into or flies over, as the boxes and cylinders the physics world (phase 2) merges into one
// compound per 32 m chunk. World coords (x, z as grounds.ts: the building's, z = map y), y absolute
// (the land's height at the thing included). Heights as the 3D view draws them (tp/grounds3d.ts,
// tp/town3d.ts, tp/spot3d.ts, tp/karts3d.ts, tp/kart/park3d.ts, tp/roads3d.ts); footprints as
// grounds.ts `walkable()` and kart/park.ts `kartWalkBlocked` block today, unless the drawing
// clearly differs (GROUND_WHATS says where). Imports grounds.ts: lazy on the client, never the page.
//
// Not here: the land itself (a heightfield in phase 2 from `groundsChunk`'s heights, 2 samples a
// metre, the bridges' decks over it as solids here); the HQ and the east and south blocks (stored
// floors: phase 6, one building); the parking lot's islands and posts (the stored ground floor's,
// lot.ts); every vehicle (the town's parked cars, the tractor, MOTORS' show: car/homes.ts boxes).

import { layoutOf } from "../building-styles.ts";
import {
  DEPOT_ANNEX,
  DEPOT_FENCE,
  DEPOT_FENCE_H,
  DEPOT_GATE,
  DEPOT_PROP_SIZE,
  DEPOT_PROPS,
  type DepotKit,
  depotPoint,
} from "../depots.ts";
import {
  BENCH,
  BRIDGES,
  BUILDINGS,
  type Building,
  bridgePiers,
  CHUNK,
  DEPOTS,
  DOCK,
  depotPylon,
  editsVersion,
  FENCE,
  FENCE_H,
  GATE,
  groundAt,
  INSIDES,
  type Inside,
  KART_BOWL,
  KART_DESK,
  KART_FENCE,
  KART_GATE,
  KART_LAND,
  KART_RACK,
  KART_SHED,
  KART_SIGN,
  KART_STANDS,
  KART_THINGS,
  KART_TOWER,
  KART_TURN,
  kartBridged,
  kartFloods,
  kartSignWings,
  kartTrackNow,
  LAMPS,
  layoutVersion,
  longRailsIn,
  MOTORS,
  onGroundsChanged,
  PINE_H,
  pavedAt,
  paveSlabs,
  pierSize,
  pineVariant,
  ROAD_CLOSED,
  SCARECROWS,
  SNOW_POLES,
  STATUE,
  STREET,
  standRoof,
  TOWER,
  terrainAt,
  treesIn,
  WAYS,
  wallEdgeAt,
  wallsHigh,
  waterAt,
  worldRects,
} from "../grounds.ts";
import { KART_FENCE_H } from "../kart/land.ts";
import { DECK_HALF } from "../kart/park.ts";
import { STRIKE_LAND } from "../land.ts";
import { LAKE, LONG_ROAD, LOOKOUT_DECK, SHORE } from "../longroad.ts";
import { boxInPlan, pieceBoxes, TOWN_PARKS } from "../skate/parks.ts";
import {
  STRIKE_DESK,
  STRIKE_INNER,
  STRIKE_PARK,
  STRIKE_SIGN,
  STRIKE_STAIRS,
  STRIKE_WALL_H,
  STRIKE_WALL_T,
  strikeSignPosts,
  strikeSignWings,
  strikeWalls,
} from "../strike/land.ts";
import { strikeVersion, strikeWorldBoxes } from "../strike/park.ts";
import { type Blocks, type Solid3, type SolidBox3, WALL_T } from "./index.ts";

export type GroundWhat =
  | "fence"
  | "tree_pine"
  | "tree_birch"
  | "tree_bare"
  | "lamp_cobra"
  | "lamp_town"
  | "lamp_porch"
  | "tower"
  | "tower_fence"
  | "statue"
  | "scarecrow"
  | "bench"
  | "street"
  | "snow_pole"
  | "street_pole"
  | "pavement"
  | "building"
  | "awning"
  | "porch"
  | "porch_rail"
  | "roof"
  | "building_wall"
  | "fit"
  | "bridge_deck"
  | "bridge_rail"
  | "bridge_pier"
  | "dock"
  | "lookout_deck"
  | "jetty"
  | "motors"
  | "forecourt"
  | "kart_fence"
  | "kart_gate"
  | "kart_tower"
  | "kart_desk"
  | "kart_thing"
  | "kart_rack"
  | "kart_shed"
  | "kart_stand"
  | "kart_bowl"
  | "kart_bridge"
  | "kart_flood"
  | "kart_sign"
  | "kart_island"
  | "strike_wall"
  | "strike_lobby"
  | "strike_map"
  | "pk_rail"
  | "pk_wall"
  | "pk_pole"
  | "skate_wood"
  | "skate_concrete"
  | "depot"
  | "edge";

export interface GroundSolid {
  what: GroundWhat;
  s: Solid3;
  /** what a body does with it (none given: walks into it) — the benches and the insides' chairs are seats */
  blocks?: Blocks;
}

/** The land isn't solids: a heightfield per chunk (grounds.ts `groundsChunk`, LAT samples a metre). */
export const LAND = { samplesPerTile: 2, note: "the land is the heightfield from groundsChunk (phase 2), not here" };

// ── making boxes ──
// `a`: the box turned about y as three.js turns things (rotation.y: its +x goes to (cos a, −sin a)):
// what tp/ `place(…, ry)` does, so a thing's `ry` is its `a`.
function turned(
  ox: number,
  oz: number,
  a: number,
  lx0: number,
  lz0: number,
  lx1: number,
  lz1: number,
  y0: number,
  y1: number,
): SolidBox3 {
  const lx = (lx0 + lx1) / 2;
  const lz = (lz0 + lz1) / 2;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return {
    t: "box",
    x: ox + lx * c + lz * s,
    y: (y0 + y1) / 2,
    z: oz - lx * s + lz * c,
    hx: Math.abs(lx1 - lx0) / 2,
    hy: Math.abs(y1 - y0) / 2,
    hz: Math.abs(lz1 - lz0) / 2,
    a,
  };
}
const flat = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): SolidBox3 => ({
  t: "box",
  x: (x0 + x1) / 2,
  y: (y0 + y1) / 2,
  z: (z0 + z1) / 2,
  hx: Math.abs(x1 - x0) / 2,
  hy: Math.abs(y1 - y0) / 2,
  hz: Math.abs(z1 - z0) / 2,
  a: 0,
});
const cyl = (x: number, z: number, r: number, y0: number, y1: number): Solid3 => ({ t: "cyl", x, z, r, y0, y1 });
/** A wall `t` thick from (ax, az) to (bx, bz), its foot `y0`, `h` tall. */
function along(ax: number, az: number, bx: number, bz: number, t: number, y0: number, y1: number): SolidBox3 {
  const L = Math.hypot(bx - ax, bz - az) || 1e-3;
  return turned((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), -L / 2, -t / 2, L / 2, t / 2, y0, y1);
}
/** A run cut into pieces `step` long (each in one chunk), a wall each, its height over the land. */
function run(
  out: GroundSolid[],
  what: GroundWhat,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  step: number,
  t: number,
  h: number,
  skip?: (x: number, z: number) => boolean,
) {
  const L = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(L / step));
  for (let i = 0; i < n; i++) {
    const p = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
    const q = [ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n];
    if (skip?.((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) continue;
    const g0 = terrainAt(p[0], p[1]);
    const g1 = terrainAt(q[0], q[1]);
    out.push({ what, s: along(p[0], p[1], q[0], q[1], t, Math.min(g0, g1) - 0.2, Math.max(g0, g1) + h) });
  }
}
/** A pitched roof over a rectangle (ridge along x if `alongX`), its eaves at y and its ridge `rise`
 *  over them, out `over` past the walls (as tp/grounds3d.ts `pitched` draws it). */
function pitched(
  out: GroundSolid[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  y: number,
  rise: number,
  alongX: boolean,
  over: number,
) {
  const [v0, v1] = alongX ? [z0, z1] : [x0, x1];
  roofSteps(out, x0, z0, x1, z1, alongX, [
    [v0 - over, y],
    [(v0 + v1) / 2, y + rise],
    [v1 + over, y],
  ]);
}
const ROOF_STEP = 0.2; // (under the body's step-up, 0.27: walked up)
// (the roofs as they are bare: the snow drawn on them is the weather's now — docs/plan/65 — and
// on a snowy day you stand a little in it; the user's call, 2026-11-02)
const ROOF_SNOW = 0;
/** A roof by its cross-section `prof` ([across, height]: from one eave over the ridge to the other,
 *  as drawn) as steps ROOF_STEP high, each as wide as the snowed surface stands at its top — never
 *  over the drawn roof, a step under it at most: stood on, walked up. Within the walls (the
 *  overhang isn't solid), so its lowest steps are flush with the walls' faces: a run up a wall goes on
 *  up to where the roof is at the wall, then it's a ledge. */
function roofSteps(
  out: GroundSolid[],
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  alongX: boolean,
  prof: [number, number][],
  what: GroundWhat = "roof",
  snow = ROOF_SNOW,
) {
  const at = (v: number) => {
    for (let k = 0; k + 1 < prof.length; k++) {
      const [va, ya] = prof[k];
      const [vb, yb] = prof[k + 1];
      if (v >= va && v <= vb) return ya + ((yb - ya) * (v - va)) / (vb - va || 1) + snow;
    }
    return Number.NEGATIVE_INFINITY;
  };
  const [v0, v1] = alongX ? [z0, z1] : [x0, x1];
  const base = Math.min(prof[0][1], prof[prof.length - 1][1]);
  const peak = Math.max(...prof.map((p) => p[1])) + snow;
  const n = Math.max(1, Math.ceil((peak - base) / ROOF_STEP));
  const N = Math.ceil((v1 - v0) / 0.02);
  let bottom = base;
  for (let k = 1; k <= n; k++) {
    const top = base + ((peak - base) * k) / n;
    // (where it stands this high, within the walls)
    let a = Number.POSITIVE_INFINITY;
    let b = Number.NEGATIVE_INFINITY;
    for (let i = 0; i <= N; i++) {
      const v = v0 + ((v1 - v0) * i) / N;
      if (at(v) + 1e-9 >= top) {
        a = Math.min(a, v);
        b = Math.max(b, v);
      }
    }
    if (a >= b) break;
    out.push({ what, s: alongX ? flat(x0, a, x1, b, bottom, top) : flat(a, z0, b, z1, bottom, top) });
    bottom = top;
  }
}

// ── the buildings (plan 110: a kit building's solids are its layout's — building-styles.ts; the HQ's and the
// blocks' their own) ──
/** How tall a building's walls are outside, over its ground (`groundAt` of its plot's middle). */
export const shellHeight = (b: Building): number => wallsHigh(b);
/** What's over a building's walls, past them, under the snow: AWNING_IN is how far from a wall's face what
 *  reaches out over the pavement is open (a run up the face goes on up past it); HEAD_ROOM the room under it. */
export const AWNING_IN = 0.6;
export const HEAD_ROOM = 2.2;

function building(out: GroundSolid[], b: Building) {
  const { x0, z0, x1, z1 } = b;
  const y0 = groundAt((x0 + x1) / 2, (z0 + z1) / 2);
  const inside = INSIDES.find((i) => i.b === b);
  const L = layoutOf(b);
  if (!L) {
    // the HQ and the blocks: their walls and a flat top; the skate hall (Blender's): its walls and a shallow
    // gable along x, 1.6 over them, 0.4 out (docs/plan/104)
    const hall = b.kind === "warehouse";
    const H = hall ? wallsHigh(b) : b.floors * 3.8 + 0.8;
    if (inside) insideWalls(out, inside, y0, H);
    else out.push({ what: "building", s: flat(x0, z0, x1, z1, y0, y0 + H) });
    if (hall) pitched(out, x0, z0, x1, z1, y0 + H, 1.6, true, 0.4);
    else out.push({ what: "roof", s: flat(x0, z0, x1, z1, y0 + H - 0.3, y0 + H) });
    if (inside) for (const f of inside.fits) fit(out, f, y0);
    return;
  }
  for (const so of L.solids) {
    if ("h" in so) {
      if (inside) insideWalls(out, inside, y0, so.h);
      continue;
    }
    // (its main mass: walls round its inside when it's walked into, else solid)
    if (so.what === "mass") {
      if (!inside && "box" in so)
        out.push({
          what: "building",
          s: flat(so.box[0], so.box[1], so.box[2], so.box[3], y0 + so.box[4], y0 + so.box[5]),
        });
      continue;
    }
    if ("box" in so)
      out.push({ what: so.what, s: flat(so.box[0], so.box[1], so.box[2], so.box[3], y0 + so.box[4], y0 + so.box[5]) });
    else if ("cyl" in so)
      out.push({ what: so.what, s: cyl(so.cyl[0], so.cyl[1], so.cyl[2], y0 + so.cyl[3], y0 + so.cyl[4]) });
    else {
      const st = so.steps;
      roofSteps(
        out,
        st.x0,
        st.z0,
        st.x1,
        st.z1,
        st.alongX,
        st.prof.map(([c, y]) => [c, y0 + y] as [number, number]),
        so.what,
      );
    }
  }
  if (inside) {
    // (its floor a slab up to its door's sill — the plinth kept: plan 111)
    // (a space's: its storeys' slabs the structure's — plan 112)
    if (inside.fy > 0.02 && !inside.space)
      out.push({ what: "porch", s: flat(x0 + 0.06, z0 + 0.06, x1 - 0.06, z1 - 0.06, y0, y0 + inside.fy) });
    for (const f of inside.fits) fit(out, f, y0 + inside.fy);
  }
}

/** One you walk into: a wall on each of its wall edges (grounds.ts `wallEdgeAt`) as tall as its
 *  walls outside, the doorway open to its head, over it the rest. */
function insideWalls(out: GroundSolid[], i: Inside, y0: number, H: number) {
  const { b, door } = i;
  // (the doorway's head over its sill: the floor raised to it — plan 111)
  const doorH = (b.kind === "barn" || b.kind === "warehouse" ? 2.8 : 2.4) + (i.fy ?? 0);
  const t = WALL_T / 2;
  const wall = (dir: "h" | "v", x: number, z: number, lo: number) =>
    out.push({
      what: "building_wall",
      s: dir === "h" ? flat(x, z - t, x + 1, z + t, y0 + lo, y0 + H) : flat(x - t, z, x + t, z + 1, y0 + lo, y0 + H),
    });
  for (let x = b.x0; x < b.x1; x++)
    for (const z of [b.z0, b.z1]) {
      if (wallEdgeAt("h", x, z)) wall("h", x, z, 0);
      else if (door.dir === "h" && door.at === z) wall("h", x, z, doorH);
    }
  for (let z = b.z0; z < b.z1; z++)
    for (const x of [b.x0, b.x1]) {
      if (wallEdgeAt("v", x, z)) wall("v", x, z, 0);
      else if (door.dir === "v" && door.at === x) wall("v", x, z, doorH);
    }
}

function fit(out: GroundSolid[], f: Inside["fits"][number], y0: number) {
  if (f.kind === "rug" || f.kind === "screens") return; // (underfoot; the gatehouse's screens are on its desk)
  const seat = f.kind === "chair" || f.kind === "stool";
  out.push({
    what: "fit",
    s: flat(f.x, f.z, f.x + f.w, f.z + f.d, y0, y0 + f.h),
    ...(seat ? { blocks: "seat" as const } : {}),
  });
  // (the fireplace's chimney breast to the ceiling)
  if (f.kind === "fireplace")
    out.push({ what: "fit", s: flat(f.x + 0.6, f.z + 0.15, f.x + f.w - 0.6, f.z + f.d, y0 + f.h, y0 + 3) });
}

// ── the streets' pavements and kerbs (tp/roads3d.ts draws them: 0.18 over the road from its edge
// out, the kerb's top 0.28 of it; less as a flared start's pavement opens; none where another way
// crosses, nor on a bridge, nor on the side a street's mouth opens from (paveCut) — grounds.ts paveSlabs, the rule `pavedAt` lifts what stands on them by):
// a slab a sample long each side, its top the drawn one where the ground's lowest under it
// (stepped onto: under the step-up) ──
function* pavements(out: GroundSolid[]): Generator<void> {
  for (const w of WAYS) {
    yield;
    piece(out, `pave:${w.key}`, JSON.stringify([w.kind, w.w, w.pave, w.pts, w.closed, w.line]), (o) =>
      pavementsOf(o, w),
    );
  }
}
function pavementsOf(out: GroundSolid[], w: (typeof WAYS)[number]) {
  for (const p of paveSlabs(w)) {
    if (!p) continue;
    const { ax, az, bx, bz, hw, wide, kerb, sides } = p;
    const len = Math.hypot(bx - ax, bz - az);
    const nx = -(bz - az) / len;
    const nz = (bx - ax) / len;
    for (const sd of sides) {
      // (its lowest ground under it, at its four corners)
      let g = Number.POSITIVE_INFINITY;
      for (const [px, pz] of [
        [ax, az],
        [bx, bz],
      ])
        for (const o of [hw, hw + wide]) g = Math.min(g, groundAt(px + nx * sd * o, pz + nz * sd * o));
      // (the kerb's face as three treads a third of its height each across its top, 0.28 — a body's
      // round foot meets a 0.18 edge as a wall, and slid along it come at it aslant; a third of it
      // it walks up as a slope, whatever way it comes — then the slab at the pavement's height)
      const box = (o0: number, o1: number, top: number) => {
        const [l0, l1] = sd > 0 ? [o0, o1] : [-o1, -o0];
        out.push({
          what: "pavement",
          s: turned(
            (ax + bx) / 2,
            (az + bz) / 2,
            Math.atan2(-(bz - az), bx - ax),
            -len / 2,
            l0,
            len / 2,
            l1,
            g - 0.2,
            top,
          ),
        });
      };
      box(hw, hw + 0.09, g + kerb / 3);
      box(hw + 0.09, hw + 0.18, g + (kerb * 2) / 3);
      box(hw + 0.18, hw + wide, g + kerb);
    }
  }
}

// ── the pond's dock (plan 66: the water has depth under it) ──
function dock(out: GroundSolid[]) {
  const D = DOCK;
  const hx = (D.x1 - D.x0) / 2;
  const hz = (D.z1 - D.z0) / 2;
  out.push({ what: "dock", s: turned(D.x0 + hx, D.z0 + hz, 0, -hx, -hz, hx, hz, D.top - 0.3, D.top) });
  // its posts, from the bed up past the planks
  for (const z of D.posts)
    for (const x of [D.x0 + 0.15, D.x1 - 0.15]) {
      const bed = waterAt(x, z)?.bed ?? terrainAt(x, z);
      out.push({ what: "dock", s: turned(x, z, 0, -0.14, -0.14, 0.14, 0.14, bed - 0.2, D.top + 0.43) });
    }
}

// ── the long road's: the lookout's deck out over its drop, Silver Lake's jetty (docs/plan/69, L7) ──
function longDecks(out: GroundSolid[]) {
  const D = LOOKOUT_DECK;
  const a = Math.atan2(-D.dz, D.dx);
  const at = (u: number, v: number) => [D.x + D.dx * u - D.dz * v, D.z + D.dz * u + D.dx * v] as const;
  const [mx, mz] = at((D.a0 + D.a1) / 2, 0);
  const L = (D.a1 - D.a0) / 2;
  out.push({ what: "lookout_deck", s: turned(mx, mz, a, -L, -D.half, L, D.half, D.top - 0.3, D.top) });
  // its rails: either side, and across its end
  for (const v of [-D.half, D.half])
    out.push({ what: "lookout_deck", s: turned(mx, mz, a, -L, v - 0.06, L, v + 0.06, D.top, D.top + 1.05) });
  const [ex, ez] = at(D.a1, 0);
  out.push({ what: "lookout_deck", s: turned(ex, ez, a, -0.06, -D.half, 0.06, D.half, D.top, D.top + 1.05) });
  // the jetty: its planks, 2.4 wide, at the lake's level + 0.62
  const J = SHORE.jetty;
  const top = LAKE.level + 0.62;
  out.push({
    what: "jetty",
    s: turned(J.x, (J.z0 + J.z1) / 2, 0, -1.2, -(J.z0 - J.z1) / 2, 1.2, (J.z0 - J.z1) / 2, top - 0.3, top),
  });
}

// ── the bridges (grounds.ts BRIDGES: the generator's over the river and the ravine, god mode's — docs/plan/109) ──
function bridges(out: GroundSolid[]) {
  for (const br of BRIDGES) {
    const { w, a, b } = br;
    if (b - a < 1) continue;
    const L = w.line;
    // the deck: a slab a sample long, 0.3 deep, to its edges (w/2 + 0.3), at its middle's height
    // (on a slope a piece's ends are a hair off the road, never a step). A sample more each end, onto
    // the land flattened to the way, as the decks walked (grounds.ts layDecks): the land isn't flattened
    // within half a sample of a bridged one, so without it each end was a slot across the road, the
    // bank under it — the river bridge's 3–4 m deep, every wheel and foot fell in. Each slab a hair
    // longer than its sample, so a bend leaves no wedge open between two.
    for (let i = Math.max(0, a - 1); i < Math.min(L.length - 1, b + 1); i++) {
      const [ax, az] = L[i];
      const [bx, bz] = L[i + 1];
      const y = (w.h[i] + w.h[i + 1]) / 2 + 0.05;
      const len = Math.hypot(bx - ax, bz - az) + 0.2;
      const o = w.w / 2 + 0.3;
      out.push({
        what: "bridge_deck",
        s: turned((ax + bx) / 2, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), -len / 2, -o, len / 2, o, y - 0.3, y),
      });
    }
    // the sides, 3 samples a piece: a railing (1.05, its posts 1.13), a truss (5.2), a parapet (0.95), or none
    if (br.rails !== "none") {
      const [off, h, t] =
        br.rails === "railing"
          ? [w.w / 2 + 0.2, 1.13, 0.12]
          : br.rails === "parapet"
            ? [w.w / 2 + 0.5, 0.95, 0.5]
            : [w.w / 2 + 0.7, 5.2, 0.36];
      // (a parapet as drawn: 0.5 thick)
      for (let i = a; i < b; i += 3) {
        const j = Math.min(b, i + 3);
        for (const s of [1, -1]) {
          const n = (k: number) => {
            const [px, pz] = L[Math.max(a, k - 1)];
            const [qx, qz] = L[Math.min(b, k + 1)];
            const l = Math.hypot(qx - px, qz - pz) || 1;
            return [L[k][0] - ((qz - pz) / l) * s * off, L[k][1] + ((qx - px) / l) * s * off];
          };
          const [px, pz] = n(i);
          const [qx, qz] = n(j);
          const y = Math.min(w.h[i], w.h[j]) + 0.05;
          out.push({ what: "bridge_rail", s: along(px, pz, qx, qz, t, y, Math.max(w.h[i], w.h[j]) + 0.05 + h) });
        }
      }
    }
    // the piers: from the land up to under the deck (grounds.ts pierSize: a steel one's across its deck, a stone one's
    // wider, a concrete one's a column)
    for (const k of bridgePiers(br)) {
      const [x, z] = L[k];
      const top = w.h[k] - 0.3;
      const foot = terrainAt(x, z) - 0.5;
      if (top - foot < 0.6) continue;
      const [px, pz] = L[Math.max(a, k - 1)];
      const [qx, qz] = L[Math.min(b, k + 1)];
      const ang = Math.atan2(-(qz - pz), qx - px);
      const p = pierSize(br);
      out.push({ what: "bridge_pier", s: turned(x, z, ang, -p.along, -p.across, p.along, p.across, foot, top) });
    }
  }
}

// ── the Kart Park (docs/plan/46-the-karts.md; its own sizes: shared kart/park.ts) ──
function kartPark(out: GroundSolid[]) {
  const F = KART_FENCE;
  const G = KART_GATE;
  // the fence: posts every 3 m, two rails — a wall to its posts' tops; the gate open
  const inGate = (x: number, z: number) => Math.abs(z - G.z) < 1 && Math.abs(x - G.x) < G.w / 2;
  const corners: [number, number][] = [
    [F.x0, F.z0],
    [F.x1, F.z0],
    [F.x1, F.z1],
    [F.x0, F.z1],
  ];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = corners[i];
    const [bx, bz] = corners[(i + 1) % 4];
    run(out, "kart_fence", ax, az, bx, bz, 3, 0.14, KART_FENCE_H, inGate);
  }
  // the gate: two pillars 6.2, the beam with the park's name across at 4.8–6.4
  const gy = terrainAt(G.x, G.z);
  for (const s of [1, -1])
    out.push({
      what: "kart_gate",
      s: flat(G.x + (s * G.w) / 2 - 0.3, G.z - 0.3, G.x + (s * G.w) / 2 + 0.3, G.z + 0.3, gy, gy + 6.2),
    });
  out.push({
    what: "kart_gate",
    s: flat(G.x - G.w / 2 - 0.6, G.z - 0.25, G.x + G.w / 2 + 0.6, G.z + 0.25, gy + 4.8, gy + 6.4),
  });
  // the tower: four legs 7.5, the board 3.2 × 0.5 from 7.3 to 11.5
  {
    const { x, z } = KART_TOWER;
    const y = terrainAt(x, z);
    for (const dx of [-1.2, 1.2])
      for (const dz of [-0.6, 0.6])
        out.push({
          what: "kart_tower",
          s: flat(x + dx - 0.09, z + dz - 0.09, x + dx + 0.09, z + dz + 0.09, y, y + 7.5),
        });
    out.push({ what: "kart_tower", s: flat(x - 1.6, z - 0.25, x + 1.6, z + 0.25, y + 7.3, y + 11.5) });
  }
  // the lobby's desk: a counter 1.2 × 3.6, 1.13 high
  {
    const y = terrainAt(KART_DESK.x, KART_DESK.z);
    out.push({
      what: "kart_desk",
      s: flat(KART_DESK.x - 0.6, KART_DESK.z - 1.8, KART_DESK.x + 0.6, KART_DESK.z + 1.8, y, y + 1.13),
    });
  }
  // what stands about the paddock: its footprint (KART_THINGS), its height as drawn
  const TALL: Record<string, number> = {
    hut: 2.8,
    board: 2.7,
    circuits: 2.6,
    fire: 1.05,
    stand: 1.1,
    tools: 1.05,
    tyres: 0.8,
    podium: 1.0,
    cocoa: 1.3,
    bench: 0.3,
  };
  for (const t of KART_THINGS) {
    const y = terrainAt(t.x, t.z);
    out.push({
      what: "kart_thing",
      s: flat(t.x - t.hx, t.z - t.hz, t.x + t.hx, t.z + t.hz, y, y + (TALL[t.kind] ?? 1)),
      ...(t.kind === "bench" ? { blocks: "seat" as const } : {}),
    });
    // (the podium's backdrop: a board on posts behind its steps, to 3.8)
    if (t.kind === "podium")
      out.push({ what: "kart_thing", s: flat(t.x - t.hx, t.z - t.hz, t.x + t.hx, t.z - t.hz + 0.3, y, y + 3.8) });
  }
  // the rack's karts (0.7 high) and its shed: the back wall (2.9), a post every two bays (3.5), the roof
  {
    const R = KART_RACK;
    const S = KART_SHED;
    for (let i = 0; i < R.n; i++) {
      const z = R.z0 + i * R.dz;
      const y = terrainAt(R.x, z);
      out.push({ what: "kart_rack", s: flat(R.x - 1.1, z - 0.75, R.x + 1.1, z + 0.75, y, y + 0.7) });
    }
    const y = terrainAt((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2);
    for (let z = S.z0; z < S.z1; z += 8) {
      const z1 = Math.min(S.z1, z + 8);
      out.push({ what: "kart_shed", s: flat(S.x0 - 0.04, z, S.x0 + 0.2, z1, y, y + 2.9) });
      out.push({ what: "kart_shed", s: flat(S.x0, z, S.x1 + 0.6, z1, y + 2.9, y + 3.62) });
    }
    for (let z = S.z0; z <= S.z1 + 1e-6; z += 2 * R.dz)
      out.push({ what: "kart_shed", s: flat(S.x1 - 0.1, z - 0.1, S.x1 + 0.1, z + 0.1, y, y + 3.5) });
  }
  // the stands: a step a row (1.2 deep, 0.45 up), the front wall (1.06), the side walls a rail over
  // the rows, the back wall to the roof, the roof (a slab rising 0.6 to the front) — in ≤ 8 m pieces
  for (const st of KART_STANDS) {
    const xa = Math.min(st.x0, st.x1);
    const xb = Math.max(st.x0, st.x1);
    const y = terrainAt((xa + xb) / 2, st.z);
    const R = standRoof(st);
    const D = st.rows * 1.2;
    for (let x = xa; x < xb - 1e-6; x += 8) {
      const x1 = Math.min(xb, x + 8);
      for (let r = 0; r < st.rows; r++)
        out.push({ what: "kart_stand", s: flat(x, st.z + r * 1.2, x1, st.z + (r + 1) * 1.2, y, y + 0.45 * (r + 1)) });
      out.push({ what: "kart_stand", s: flat(x, st.z - 0.05, x1, st.z + 0.25, y, y + 1.06) });
      out.push({ what: "kart_stand", s: flat(x, st.z + D, x1, st.z + D + 0.3, y, y + R.back) });
      out.push({ what: "kart_stand", s: flat(x, R.zFront, x1, R.zBack, y + R.back, y + R.front + 0.1) });
    }
    for (const x of [xa, xb])
      for (let r = 0; r < st.rows; r++)
        out.push({
          what: "kart_stand",
          s: flat(x - 0.08, st.z + r * 1.2, x + 0.08, st.z + (r + 1) * 1.2, y, y + 0.45 * (r + 1) + 1.06),
        });
  }
  // the bowl: its banks a quarter-pipe from the floor (r 20) up to the rim (3.2 at r 27), the
  // terrace 3 on top, the outside down to the land 3.5 further — in steps, 24 round
  {
    const B = KART_BOWL;
    const y = terrainAt(B.x, B.z);
    const bands: [number, number, number][] = [
      [B.floor, B.floor + 3.5, 0.6],
      [B.floor + 3.5, B.r, 1.8],
      [B.r, B.r + B.rim, B.wall],
      [B.r + B.rim, B.r + B.rim + 3.5, B.wall / 2],
    ];
    const n = 24;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      for (const [r0, r1, h] of bands) {
        const half = Math.tan(Math.PI / n) * r1;
        const rm = (r0 + r1) / 2;
        // (a box tangent to the ring: its local x out from the middle)
        out.push({
          what: "kart_bowl",
          s: turned(
            B.x + Math.cos(a) * rm,
            B.z + Math.sin(a) * rm,
            -a,
            -(r1 - r0) / 2,
            -half,
            (r1 - r0) / 2,
            half,
            y,
            y + h,
          ),
        });
      }
    }
  }
  // the floodlight masts: 13 m, their lamps' heads at the top facing the track
  for (const f of kartFloods()) {
    const y = terrainAt(f.x, f.z);
    out.push({ what: "kart_flood", s: cyl(f.x, f.z, 0.22, y, y + 13) });
    out.push({ what: "kart_flood", s: turned(f.x, f.z, f.ry, -0.05, -0.75, 0.45, 0.75, y + 12.4, y + 13.65) });
  }
  // the billboard on the county road: each wing's face (3–6.4 up) on two posts; the fingerpost
  for (const w of kartSignWings()) {
    const yg = Math.min(terrainAt(w.x0, w.z0), terrainAt(w.x1, w.z1));
    out.push({ what: "kart_sign", s: along(w.x0, w.z0, w.x1, w.z1, 0.3, yg + 2.9, yg + 6.5) });
    for (const t of [0.2, 0.8]) {
      const x = w.x0 + (w.x1 - w.x0) * t - w.nx * 0.25;
      const z = w.z0 + (w.z1 - w.z0) * t - w.nz * 0.25;
      out.push({ what: "kart_sign", s: cyl(x, z, 0.2, terrainAt(x, z), yg + 6.4) });
    }
  }
  {
    const y = terrainAt(KART_SIGN.fx, KART_SIGN.fz);
    out.push({
      what: "kart_sign",
      s: flat(KART_SIGN.fx - 0.07, KART_SIGN.fz - 0.07, KART_SIGN.fx + 0.07, KART_SIGN.fz + 0.07, y, y + 2.7),
    });
  }
  {
    const x = KART_TURN.x;
    const z = KART_TURN.z;
    const y = terrainAt(x, z);
    out.push({ what: "kart_island", s: cyl(x, z, KART_TURN.island, y, y + 0.27) });
    out.push({ what: "kart_island", s: flat(x - 1.4, z - 0.9, x + 1.4, z + 0.9, y, y + 1.6) });
  }
}

/** The park's bridge (for the layouts that go over it: docs/plan/47-the-track-changer.md): its deck
 *  (0.8 deep) and the parapets (0.35, 0.9 over the road) along its raised stretch, 3 samples a piece. */
function kartBridge(out: GroundSolid[]) {
  if (!kartBridged()) return;
  const pts = kartTrackNow().pts;
  const H = DECK_HALF;
  // (a piece a track point long, at its middle's height: up the ramps, a lip never a step)
  for (let i = 0; i + 1 < pts.length; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    if (p.y <= 0.3 && q.y <= 0.3) continue;
    const yp = terrainAt(p.x, p.z);
    const yq = terrainAt(q.x, q.z);
    const top = (yp + p.y + yq + q.y) / 2 + 0.05;
    const bot = Math.min(yp + p.y, yq + q.y) - 0.75;
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const a = Math.atan2(-(q.z - p.z), q.x - p.x);
    const mx = (p.x + q.x) / 2;
    const mz = (p.z + q.z) / 2;
    out.push({ what: "kart_bridge", s: turned(mx, mz, a, -len / 2, -H, len / 2, H, bot, top) });
    for (const s of [1, -1])
      out.push({
        what: "kart_bridge",
        s: turned(mx, mz, a, -len / 2, s * H, len / 2, s * (H + 0.35), bot, top + 0.85),
      });
  }
}

// ── everything else on the land ──
function* things(out: GroundSolid[]): Generator<void> {
  // the company's fence: chain-link on posts every 3 m, to FENCE_H, 0.12 thick; open at the gate
  // (as drawn: x −45 to −28, the gatehouse's stretch too)
  piece(out, "fence", "", fence);
  yield;
  yield* rest(out);
}
function fence(out: GroundSolid[]) {
  for (let i = 0; i < FENCE.length; i++) {
    const [ax, az] = FENCE[i];
    const [bx, bz] = FENCE[(i + 1) % FENCE.length];
    run(
      out,
      "fence",
      ax,
      az,
      bx,
      bz,
      3,
      0.12,
      FENCE_H,
      (x, z) => Math.abs(z - GATE.z) < 1 && x > GATE.x - 5 && x < GATE.x + 12,
    );
  }
}
function* rest(out: GroundSolid[]): Generator<void> {
  // the lamps
  // (on a street's pavement: stood on it, grounds.ts pavedAt — as drawn; a porch's on its wall)
  for (const l of LAMPS) {
    const y = groundAt(l.x, l.z) + (l.kind === "porch" ? 0 : pavedAt(l.x, l.z));
    if (l.kind === "cobra") {
      out.push({ what: "lamp_cobra", s: cyl(l.x, l.z, 0.26, y, y + 0.5) });
      out.push({ what: "lamp_cobra", s: cyl(l.x, l.z, 0.13, y, y + 9) });
      // (its arm and head over the road: 2.5 out along ry)
      out.push({ what: "lamp_cobra", s: turned(l.x, l.z, l.ry, -0.1, -0.21, 2.5, 0.21, y + 8.78, y + 9.1) });
    } else if (l.kind === "porch")
      out.push({ what: "lamp_porch", s: flat(l.x - 0.13, l.z - 0.13, l.x + 0.13, l.z + 0.13, y + 2.22, y + 2.58) });
    else if (l.kind !== "flood") {
      out.push({ what: "lamp_town", s: cyl(l.x, l.z, 0.3, y, y + 0.6) });
      out.push({ what: "lamp_town", s: cyl(l.x, l.z, 0.14, y, y + 4.25) });
      out.push({ what: "lamp_town", s: cyl(l.x, l.z, 0.34, y + 4.25, y + 5.4) });
    }
  }
  yield;
  // the water tower: its riser (0.9 thick, 24.5), four legs splayed out to under the tank (each in
  // four upright pieces following its lean), the tank (6.6 round, its bowl from 24.3 to 33.3), the
  // walkway round it with its rail (7.6, 26.8–28.0), the roof's cone (as a drum, to 36.9), the vent
  {
    const { x, z } = TOWER;
    const y = terrainAt(x, z);
    out.push({ what: "tower", s: cyl(x, z, 0.45, y, y + 24.5) });
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      for (let j = 0; j < 4; j++) {
        const r = 2.3 + ((j + 0.5) / 4) * 2.6;
        out.push({
          what: "tower",
          s: cyl(x + Math.cos(a) * r, z + Math.sin(a) * r, 0.5, y + j * 6.05, y + (j + 1) * 6.05),
        });
      }
    }
    out.push({ what: "tower", s: cyl(x, z, 6.6, y + 24.3, y + 33.3) });
    out.push({ what: "tower", s: cyl(x, z, 7.6, y + 26.8, y + 28.0) });
    out.push({ what: "tower", s: cyl(x, z, 3.6, y + 33.3, y + 36.9) });
    out.push({ what: "tower", s: cyl(x, z, 0.35, y + 36.9, y + 38.4) });
    // its fence: chain-link 2.0 on a ring of 9, the gap to the south (x within 1.6)
    const n = 24;
    for (let i = 0; i < n; i++) {
      const p = [x + Math.cos((i * 2 * Math.PI) / n) * 9, z + Math.sin((i * 2 * Math.PI) / n) * 9];
      const q = [x + Math.cos(((i + 1) * 2 * Math.PI) / n) * 9, z + Math.sin(((i + 1) * 2 * Math.PI) / n) * 9];
      if ((p[1] > z && Math.abs(p[0] - x) < 1.6) || (q[1] > z && Math.abs(q[0] - x) < 1.6)) continue;
      const gp = terrainAt(p[0], p[1]);
      const gq = terrainAt(q[0], q[1]);
      out.push({
        what: "tower_fence",
        s: along(p[0], p[1], q[0], q[1], 0.1, Math.min(gp, gq) - 0.2, Math.max(gp, gq) + 2),
      });
    }
  }
  // the statue on Main Street's plaza: its pedestal's steps (4.8 to 0.3, 4.0 to 0.6, 2.8 to 2.9,
  // its cap 3.2 to 3.2) and the figure on it (a coat 0.62 round, its hat to 7.4)
  {
    const { x, z } = STATUE;
    const y = groundAt(x, z);
    out.push({ what: "statue", s: flat(x - 2.4, z - 2.4, x + 2.4, z + 2.4, y, y + 0.3) });
    out.push({ what: "statue", s: flat(x - 2, z - 2, x + 2, z + 2, y + 0.3, y + 0.6) });
    out.push({ what: "statue", s: flat(x - 1.4, z - 1.4, x + 1.4, z + 1.4, y + 0.6, y + 2.9) });
    out.push({ what: "statue", s: flat(x - 1.6, z - 1.6, x + 1.6, z + 1.6, y + 2.9, y + 3.2) }); // (bare)
    out.push({ what: "statue", s: cyl(x, z, 0.62, y + 3.2, y + 7.4) });
  }
  // the farm's scarecrows: a post to 2.6, a body round it, the arms out 1.55
  for (const c of SCARECROWS) {
    const y = terrainAt(c.x, c.z);
    out.push({ what: "scarecrow", s: cyl(c.x, c.z, 0.36, y, y + 2.6) });
    out.push({ what: "scarecrow", s: turned(c.x, c.z, c.ry, -0.78, -0.13, 0.78, 0.13, y + 1.77, y + 2.03) });
  }
  // the clearing's bench: a seat 2 × 0.66 (0.62 up), its back to 1.0
  {
    const y = groundAt(BENCH.x, BENCH.z);
    out.push({
      what: "bench",
      s: flat(BENCH.x - 1, BENCH.z - 0.06, BENCH.x + 1, BENCH.z + 0.6, y, y + 1.0),
      blocks: "seat",
    });
  }
  // the town's street furniture (tp/town3d.ts): at (x, z), turned ry; a bench's middle (x + 1, z + 0.5);
  // on a street's pavement, stood on it (grounds.ts pavedAt, as drawn)
  const on = (x: number, z: number) => groundAt(x, z) + pavedAt(x, z);
  yield;
  let n = 0;
  for (const t of STREET) {
    if (++n % 32 === 0) yield;
    const y = on(t.x, t.z);
    const b = (lx0: number, lz0: number, lx1: number, lz1: number, y0: number, y1: number) =>
      out.push({ what: "street", s: turned(t.x, t.z, t.ry, lx0, lz0, lx1, lz1, y + y0, y + y1) });
    switch (t.kind) {
      case "hydrant":
        out.push({ what: "street", s: cyl(t.x, t.z, 0.17, y, y + 0.84) });
        break;
      case "bin":
        out.push({ what: "street", s: cyl(t.x, t.z, 0.3, y, y + 0.96) });
        break;
      case "newsbox":
        b(-0.25, -0.22, 0.25, 0.22, 0, 1.18);
        break;
      case "postbox":
        b(-0.26, -0.25, 0.26, 0.25, 0, 1.31);
        break;
      case "atm":
        b(-0.36, -0.3, 0.36, 0.3, 0, 1.72);
        break;
      case "teller":
        b(-1.2, -0.7, 1.2, 0.7, 0, 2.6);
        break;
      case "pole":
        // (its own: swung round — physics/flow.ts never uses "street")
        out.push({ what: "street_pole", s: cyl(t.x, t.z, 0.16, y, y + 8.6) });
        b(-0.07, -1.2, 0.07, 1.2, 7.53, 7.76); // (its crossarm, across the street)
        break;
      case "stop":
        out.push({ what: "street", s: cyl(t.x, t.z, 0.05, y, y + 2.66) });
        b(-0.38, 0.03, 0.38, 0.1, 1.87, 2.63);
        break;
      case "shelter":
        // (plan 143, tp/town3d.ts: its back and sides to 2.35, the roof over heads, the bench along its back, the plate's
        // post at its front right; its front open)
        b(-1.6, -0.66, 1.6, -0.58, 0, 2.35);
        b(-1.6, -0.62, -1.5, 0.56, 0, 2.35);
        b(1.48, -0.62, 1.62, 0.56, 0, 2.35);
        b(-1.7, -0.8, 1.7, 0.8, 2.35, 2.52);
        out.push({ what: "street", s: turned(t.x, t.z, t.ry, -1.15, -0.58, 1.15, -0.22, y, y + 0.5), blocks: "seat" });
        b(1.9, 0.7, 2.0, 0.8, 0, 2.65);
        break;
      case "streetsign":
        out.push({ what: "street", s: cyl(t.x, t.z, 0.05, y, y + 3.06) });
        b(-0.2, -0.03, 1.1, 0.03, 2.43, 2.67);
        b(-0.03, -0.2, 0.03, 1.1, 2.7, 2.94);
        break;
      case "bench":
        out.push({
          what: "street",
          s: turned(t.x + 1, t.z + 0.5, t.ry, -1, -0.27, 1, 0.27, y, y + 0.92),
          blocks: "seat",
        });
        break;
      // god mode's own (docs/plan/53-the-god-mode.md, phase 8: tp/town3d.ts draws them)
      case "boulder": {
        const k = t.s ?? 1;
        // (the drawn rock's middle: its points reach 0.85 out, its faces less)
        out.push({ what: "street", s: cyl(t.x, t.z, 0.72 * k, y, y + 1.05 * k) });
        break;
      }
      case "planter": {
        const k = t.s ?? 1;
        b(-0.6 * k, -0.6 * k, 0.6 * k, 0.6 * k, 0, 0.55 * k);
        out.push({ what: "street", s: cyl(t.x, t.z, 0.1 * k, y, y + 2.3 * k) });
        break;
      }
      case "sign":
        out.push({ what: "street", s: cyl(t.x, t.z, 0.06, y, y + 2.05) });
        b(-0.8, -0.04, 0.8, 0.04, 1.3, 2.0);
        break;
      case "fence": {
        // its runs: rails 1.1 high, a box a run (8 m at most a box: the land rolls under it)
        const pts = t.pts ?? [];
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1];
          const [bx, bz] = pts[i];
          const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 8));
          for (let k = 0; k < n; k++) {
            const p0 = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
            const p1 = [ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n];
            const y0 = Math.min(on(p0[0], p0[1]), on(p1[0], p1[1]));
            const y1 = Math.max(on(p0[0], p0[1]), on(p1[0], p1[1]));
            out.push({ what: "street", s: along(p0[0], p0[1], p1[0], p1[1], 0.12, y0, y1 + 1.1) });
          }
        }
        break;
      }
      case "gwall": {
        // a wall along its line (plan 72 phase 11.10): 0.3 thick, 2.4 over the land, a box a run of
        // 4 m at most (the land rolls under it) — a wall Flowmotion runs up, as a building's
        const pts = t.pts ?? [];
        for (let i = 1; i < pts.length; i++) {
          const [ax, az] = pts[i - 1];
          const [bx, bz] = pts[i];
          const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
          for (let k = 0; k < n; k++) {
            const p0 = [ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n];
            const p1 = [ax + ((bx - ax) * (k + 1)) / n, az + ((bz - az) * (k + 1)) / n];
            const y0 = Math.min(on(p0[0], p0[1]), on(p1[0], p1[1])) - 0.3;
            const y1 = Math.max(on(p0[0], p0[1]), on(p1[0], p1[1]));
            out.push({ what: "building_wall", s: along(p0[0], p0[1], p1[0], p1[1], 0.3, y0, y1 + (t.h ?? 2.4)) });
          }
        }
        break;
      }
      // parkour (tp/town3d.ts draws them; Flowmotion grinds, runs and swings by their `what`)
      case "pk_rail":
      case "pk_rail_long": {
        // the bar alone, one box 0.1 thick to its top (the posts under it inside)
        const L = t.kind === "pk_rail" ? 2 : 4;
        out.push({ what: "pk_rail", s: turned(t.x, t.z, t.ry, -L, -0.05, L, 0.05, y, y + 0.9) });
        break;
      }
      case "pk_wall":
      case "pk_wall_tall":
        out.push({
          what: "pk_wall",
          s: turned(t.x, t.z, t.ry, -2, -0.15, 2, 0.15, y, y + (t.kind === "pk_wall" ? 3.2 : 6)),
        });
        break;
      case "pk_pole":
      case "pk_pole_tall":
        out.push({ what: "pk_pole", s: cyl(t.x, t.z, 0.08, y, y + (t.kind === "pk_pole" ? 3 : 5.5)) });
        break;
    }
  }
  yield;
  // the road closed (tp/grounds3d.ts): three sawhorse barricades across it, 1.3 high, and the drift
  // past them (an ellipsoid 4 × 1.8 × 7 at x + 5, sunk 0.3: three steps under its curve)
  if (!LONG_ROAD) {
    const { x: X, z: Z } = ROAD_CLOSED;
    const y = groundAt(X, Z);
    for (const zc of [Z - 4.6, Z, Z + 4.6])
      out.push({ what: "street", s: flat(X - 0.35, zc - 2.2, X + 0.35, zc + 2.2, y, y + 1.3) });
    for (const [rx, rz, h] of [
      [3.6, 6.3, 0.55],
      [2.7, 4.7, 1.05],
      [1.5, 2.6, 1.4],
    ])
      out.push({ what: "street", s: flat(X + 5 - rx, Z - rz, X + 5 + rx, Z + rz, y, y + h) });
  }
  // the snow poles: orange stakes 1.74 by the roads (thin: in the walking today)
  for (const p of SNOW_POLES) {
    const y = groundAt(p.x, p.z);
    out.push({ what: "snow_pole", s: cyl(p.x, p.z, 0.04, y, y + 1.74) });
  }
  // the car dealer's forecourt (tp/spot3d.ts): the pole sign (posts 4.6, its board 4.55–6.3), the
  // flood poles (5.6, their heads), the collection sign, the low rail (0.75) along the back and east
  {
    const y = groundAt(512, -389);
    for (const [x, z] of MOTORS.signPosts)
      out.push({ what: "motors", s: flat(x - 0.09, z - 0.09, x + 0.09, z + 0.09, y, y + 4.6) });
    const S = MOTORS.sign;
    out.push({ what: "motors", s: flat(S.x - 2.24, S.z - 0.2, S.x + 2.24, S.z + 0.2, y + 4.55, y + 6.29) });
    for (const [x, z] of MOTORS.floods)
      out.push({ what: "motors", s: flat(x - 0.07, z - 0.07, x + 0.07, z + 0.07, y, y + 5.7) });
    const C = MOTORS.collectSign;
    out.push({ what: "motors", s: flat(C.x - 0.04, C.z - 0.04, C.x + 0.04, C.z + 0.04, y, y + 1.5) });
    for (const [x0, z0, x1, z1] of MOTORS.rails) {
      const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 8));
      for (let i = 0; i < n; i++) {
        const a = [x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n];
        const c = [x0 + ((x1 - x0) * (i + 1)) / n, z0 + ((z1 - z0) * (i + 1)) / n];
        out.push({ what: "motors", s: along(a[0], a[1], c[0], c[1], 0.1, y, y + 0.75) });
      }
    }
  }
  yield;
  for (const b of BUILDINGS) {
    yield;
    if (b.kind !== "hq" && !b.stored)
      piece(out, `building:${b.key}`, JSON.stringify([b, INSIDES.find((i) => i.b === b) ?? null]), (o) =>
        building(o, b),
      );
  }
  yield;
  // (plan 157) each depot's yard: its office, its things, its fence and gate, its sign
  for (const k of DEPOTS) {
    const p = depotPylon(k);
    piece(out, `depot:${k.key}`, `${k.x},${k.z},${k.face},${p.x},${p.z}`, (o) => depotSolids(o, k));
  }
  yield;
  bridges(out);
  dock(out);
  if (LONG_ROAD) longDecks(out);
  yield* pavements(out);
  yield;
  if (KART_LAND) piece(out, "kart", `${layoutVersion}`, kartPark);
  yield;
  if (STRIKE_LAND) piece(out, "strike", `${strikeVersion}`, strikePark);
  yield;
  piece(out, "skate", "", skateParks, false);
}

// ── the Strike Park (docs/plan/114-the-strike-park.md; its sizes: shared strike/land.ts): the
// compound's walls with their parapets (the gallery walks their top), the lobby's desk, the stairs
// up to the gallery. The map in the arena is its own list (strikeMapSolids) ──
function strikePark(out: GroundSolid[]) {
  const y = STRIKE_PARK.h;
  for (const [ax, az, bx, bz, h] of strikeWalls()) {
    run(out, "strike_wall", ax, az, bx, bz, 8, STRIKE_WALL_T, h);
    // the parapets either side of the gallery's walk
    for (const side of [-1, 1]) {
      const o = side * (STRIKE_WALL_T / 2 - 0.1);
      const [px, pz, qx, qz] = az === bz ? [ax, az + o, bx, bz + o] : [ax + o, az, bx + o, bz];
      const L = Math.hypot(qx - px, qz - pz);
      const n = Math.max(1, Math.ceil(L / 8));
      for (let i = 0; i < n; i++) {
        const t0 = i / n;
        const t1 = (i + 1) / n;
        out.push({
          what: "strike_wall",
          s: along(
            px + (qx - px) * t0,
            pz + (qz - pz) * t0,
            px + (qx - px) * t1,
            pz + (qz - pz) * t1,
            0.2,
            y + h,
            y + h + 1.1,
          ),
        });
      }
    }
  }
  const D = STRIKE_DESK;
  out.push({ what: "strike_lobby", s: flat(D.x - 1.8, D.z - 0.6, D.x + 1.8, D.z + 0.6, y, y + 1.1) });
  // the stairs up to the gallery: along the inner wall's yard face, rising east to the wall's top
  const S = STRIKE_STAIRS;
  const steps = Math.ceil(STRIKE_WALL_H / 0.25);
  for (let k = 0; k < steps; k++) {
    const x0 = S.x0 + ((S.x1 - S.x0) * k) / steps;
    out.push({
      what: "strike_lobby",
      s: flat(x0, S.z - S.w / 2, S.x1, S.z + S.w / 2, y, y + (STRIKE_WALL_H * (k + 1)) / steps),
    });
  }
  // (the landing onto the inner wall's walk: the stairs end against it)
  void STRIKE_INNER;
  // the billboard on the county road (plan 115 phase 39): its boards, their posts
  const yg = groundAt(STRIKE_SIGN.x, STRIKE_SIGN.z);
  for (const w of strikeSignWings())
    out.push({ what: "strike_lobby", s: along(w.x0, w.z0, w.x1, w.z1, 0.3, yg + STRIKE_SIGN.h0, yg + STRIKE_SIGN.h1) });
  for (const [x, z] of strikeSignPosts())
    out.push({ what: "strike_lobby", s: cyl(x, z, 0.18, terrainAt(x, z), yg + STRIKE_SIGN.h1 - 0.1) });
}

/** The map standing in the arena, as solids (follows `strikeVersion`). */
function strikeMapSolids(out: GroundSolid[]) {
  for (const b of strikeWorldBoxes())
    out.push({ what: "strike_map", s: { t: "box", x: b.x, y: b.y, z: b.z, hx: b.hx, hy: b.hy, hz: b.hz, a: b.a } });
}

// ── the skate parks (docs/plan/103-the-skate.md F7c; skate/parks.ts): each piece's stepped boxes under its riding
// surface (skate/parks.ts pieceBoxes: walked up where it's gentle, a wall where it's steep), from the park's floor
// up (a stair set's treads stand on each other); its rails a thin wall to the bar — Flowmotion's rails ──
function skateParks(out: GroundSolid[]) {
  for (const p of TOWN_PARKS) {
    const what: GroundWhat = p.indoor ? "skate_wood" : "skate_concrete";
    for (const pc of p.pieces) {
      const at = { ...pc, z: p.h + pc.z };
      for (const b of pieceBoxes(pc)) {
        const c = boxInPlan(at, b);
        out.push({
          what: b.rail ? "pk_rail" : what,
          s: turned(c.x, c.y, -c.a, -b.hu, -b.hw, b.hu, b.hw, p.h, at.z + b.z1),
        });
      }
    }
  }
}

// ── by chunk ──
const key = (cx: number, cz: number) => `${cx},${cz}`;
const chunkOf = (s: Solid3) => key(Math.floor(s.x / CHUNK), Math.floor(s.z / CHUNK));
// ── the world's edge: an invisible wall round where anyone may be (grounds.ts worldRects, the same
// line walkable() keeps you inside) — from deep under the land to over the highest flier ──
function edge(out: GroundSolid[]) {
  const rects = worldRects();
  const inside = (x: number, z: number, not: number) =>
    rects.some((r, i) => i !== not && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
  const T = 0.2;
  const PIECE = 8;
  for (const [i, r] of rects.entries())
    for (const [ax, az, bx, bz, nx, nz] of [
      [r.x0, r.z0, r.x1, r.z0, 0, -1],
      [r.x0, r.z1, r.x1, r.z1, 0, 1],
      [r.x0, r.z0, r.x0, r.z1, -1, 0],
      [r.x1, r.z0, r.x1, r.z1, 1, 0],
    ]) {
      const len = Math.hypot(bx - ax, bz - az);
      for (let t = 0; t < len; t += PIECE) {
        const u = Math.min(len, t + PIECE);
        const [x0, z0] = [ax + ((bx - ax) * t) / len, az + ((bz - az) * t) / len];
        const [x1, z1] = [ax + ((bx - ax) * u) / len, az + ((bz - az) * u) / len];
        // (none where it's inside the other rectangle: the line between the two is open)
        if (inside((x0 + x1) / 2 + nx * 0.5, (z0 + z1) / 2 + nz * 0.5, i)) continue;
        // (just outside the line: the last tile in is walked whole)
        const ox = nx * (T / 2);
        const oz = nz * (T / 2);
        out.push({
          what: "edge",
          s: flat(
            Math.min(x0, x1) + ox - (nx ? T / 2 : 0),
            Math.min(z0, z1) + oz - (nz ? T / 2 : 0),
            Math.max(x0, x1) + ox + (nx ? T / 2 : 0),
            Math.max(z0, z1) + oz + (nz ? T / 2 : 0),
            -100,
            200,
          ),
        });
      }
    }
}

// (the list's pieces — a building, a way's pavements, a park, the company's fence, the world's edge — kept from one
// edit to the next while their look is the same and no chunk under them was dropped since (grounds.ts applyEdits: the
// chunks whose land or things changed — what's drawn and the physics' compounds are made again by the same rule).
// Every one made again was ~27 ms a publish, in the frame Flowmotion next asked: plan 122.)
type Kept = { sig: string; ground: boolean; x0: number; z0: number; x1: number; z1: number; solids: GroundSolid[] };
let kept = new Map<string, Kept>();
let made = new Map<string, Kept>();
const dropped = new Set<string>();
// (the chunks dropped before the list being made began: what its pieces are checked against)
let seen = new Set<string>();
let listening = false;
/** `make`'s solids for piece `id` — kept from the list before when its `sig` is the same and (`ground`: it stands on
 *  the land) none of the chunks it reaches over was dropped since. */
/** (plan 157) A depot's yard's solids, in its kit's frame turned its way (shared depots.ts): the dispatcher's annex,
 *  the things in the yard that stand up (bollards, dumpsters, the tank, the loads, the flood poles, the bench), the
 *  chain-link fence's runs and its gate's leaf, the sign pylon by the way in. */
function depotSolids(out: GroundSolid[], k: DepotKit) {
  const at = (lx: number, lz: number) => depotPoint(k, lx, lz);
  const box = (lx: number, lz: number, a: number, hx: number, hz: number, h: number, up = 0) => {
    const [x, z] = at(lx, lz);
    const y = groundAt(x, z);
    out.push({ what: "depot", s: turned(x, z, a + k.turn, -hx, -hz, hx, hz, y + up - 0.1, y + up + h) });
  };
  const A = DEPOT_ANNEX;
  box((A.x0 + A.x1) / 2, (A.z0 + A.z1) / 2, 0, (A.x1 - A.x0) / 2, (A.z1 - A.z0) / 2, A.h);
  // (its hatch's counter, out 0.35 m at a metre up — depot.py's: you lean on it, not into it)
  box((A.x0 + A.x1) / 2, A.z1 + 0.18, 0, 0.9, 0.18, 1.02);
  for (const p of DEPOT_PROPS) {
    const S = DEPOT_PROP_SIZE[p.kind];
    if (!S.solid) continue;
    if (S.round) {
      const [x, z] = at(p.x, p.z);
      const y = groundAt(x, z);
      out.push({ what: "depot", s: cyl(x, z, S.hx, y - 0.1, y + S.h) });
    } else box(p.x, p.z, p.a, S.hx, S.hz, S.h);
  }
  // (the fence: 3 m pieces along each run, each on its own ground; 0.08 thick)
  for (const f of DEPOT_FENCE) {
    const L = Math.hypot(f.x1 - f.x0, f.z1 - f.z0);
    const n = Math.max(1, Math.ceil(L / 3));
    for (let i = 0; i < n; i++) {
      const [ax, az] = at(f.x0 + ((f.x1 - f.x0) * i) / n, f.z0 + ((f.z1 - f.z0) * i) / n);
      const [bx, bz] = at(f.x0 + ((f.x1 - f.x0) * (i + 1)) / n, f.z0 + ((f.z1 - f.z0) * (i + 1)) / n);
      const y = Math.min(groundAt(ax, az), groundAt(bx, bz));
      out.push({ what: "depot", s: along(ax, az, bx, bz, 0.08, y - 0.2, y + DEPOT_FENCE_H) });
    }
  }
  const Gt = DEPOT_GATE;
  box(Gt.x, Gt.z, 0, Gt.L / 2, 0.05, Gt.h);
  // (the pylon: its plinth and cabinet as one box, thin across its faces)
  const P = depotPylon(k);
  box(P.x, P.z, P.a, 1.0, 0.22, 5.4);
}

function piece(out: GroundSolid[], id: string, sig: string, make: (o: GroundSolid[]) => void, ground = true) {
  let k = kept.get(id);
  if (!k || k.sig !== sig || (k.ground && touched(k))) {
    const solids: GroundSolid[] = [];
    make(solids);
    k = { sig, ground, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity, solids };
    for (const g of solids) {
      const r = g.s.t === "cyl" ? g.s.r : Math.hypot(g.s.hx, g.s.hz);
      k.x0 = Math.min(k.x0, g.s.x - r);
      k.z0 = Math.min(k.z0, g.s.z - r);
      k.x1 = Math.max(k.x1, g.s.x + r);
      k.z1 = Math.max(k.z1, g.s.z + r);
    }
  }
  made.set(id, k);
  for (const g of k.solids) out.push(g);
}
function touched(k: Kept): boolean {
  if (!seen.size || !k.solids.length) return false;
  // (a metre round: the land it's stood on read at its edges)
  for (let cx = Math.floor((k.x0 - 1) / CHUNK); cx <= Math.floor((k.x1 + 1) / CHUNK); cx++)
    for (let cz = Math.floor((k.z0 - 1) / CHUNK); cz <= Math.floor((k.z1 + 1) / CHUNK); cz++)
      if (seen.has(key(cx, cz))) return true;
  return false;
}
let fixed: { v: number; by: Map<string, GroundSolid[]> } | null = null;
// (the list being made a step at a time, for the edits laid when it began)
let making: { v: number; steps: Generator<void> } | null = null;
function begin() {
  // (one left unfinished — the edits moved on meanwhile —: the chunks dropped before it began still to be checked)
  making = { v: editsVersion, steps: remakeFixed(making ? seen : null) };
}
function* remakeFixed(carry: Set<string> | null): Generator<void> {
  if (!listening) {
    listening = true;
    onGroundsChanged((cs) => {
      for (const [cx, cz] of cs) dropped.add(key(cx, cz));
    });
  }
  const v = editsVersion;
  // (what's dropped from here on: the next list's)
  seen = new Set([...(carry ?? []), ...dropped]);
  dropped.clear();
  const all: GroundSolid[] = [];
  made = new Map();
  yield* things(all);
  yield;
  piece(all, "edge", JSON.stringify(worldRects()), edge, false);
  kept = made;
  yield;
  fixed = { v, by: bucket(all) };
  making = null;
}
/** (the client's: docs/plan/122) The Grounds' fixed solids made again for the edits laid now, a step each call — false
 *  till they're made. Asked for meanwhile, the rest's made there and then. */
export function solidsInSteps(): () => boolean {
  return () => {
    if (fixed?.v === editsVersion) return true;
    if (making?.v !== editsVersion) begin();
    return !!making?.steps.next().done && fixed?.v === editsVersion;
  };
}
let bridge: { v: number; by: Map<string, GroundSolid[]> } | null = null;
let arena: { v: number; by: Map<string, GroundSolid[]> } | null = null;
function bucket(list: GroundSolid[]): Map<string, GroundSolid[]> {
  const by = new Map<string, GroundSolid[]>();
  for (const g of list) {
    const k = chunkOf(g.s);
    const l = by.get(k);
    if (l) l.push(g);
    else by.set(k, [g]);
  }
  return by;
}

/** Every solid of the Grounds whose middle is in chunk (cx, cz) (CHUNK m a side): what the physics
 *  world makes one compound of. The trees are the chunk's own (grounds.ts `treesIn`): a trunk each,
 *  to its tip, its boughs and twigs open. The park's bridge follows its layout (`layoutVersion`):
 *  its chunks are asked again when that changes. */
export function groundSolidsIn(cx: number, cz: number): GroundSolid[] {
  // (made again when god mode's edits are laid: docs/plan/53-the-god-mode.md)
  if (fixed?.v !== editsVersion) {
    // (made here and now; or what's being made after the frames finished at once — `solidsInSteps`)
    if (making?.v !== editsVersion) begin();
    while (making && !making.steps.next().done);
  }
  if (KART_LAND && bridge?.v !== layoutVersion) {
    const l: GroundSolid[] = [];
    kartBridge(l);
    bridge = { v: layoutVersion, by: bucket(l) };
  }
  if (STRIKE_LAND && arena?.v !== strikeVersion) {
    const l: GroundSolid[] = [];
    strikeMapSolids(l);
    arena = { v: strikeVersion, by: bucket(l) };
  }
  const out = [
    ...(fixed?.by.get(key(cx, cz)) ?? []),
    ...(bridge?.by.get(key(cx, cz)) ?? []),
    ...(arena?.by.get(key(cx, cz)) ?? []),
  ];
  for (const t of treesIn(cx, cz)) {
    // (as tp/grounds-stream.ts sizes them: a pine 1.45 × its scale, a bare tree 1.7 ×, `sy` taller;
    // set 0.25 into the snow)
    const sy = 0.9 + (t.s % 0.2);
    const [what, r, h]: [GroundWhat, number, number] =
      t.kind === "pine"
        ? ["tree_pine", 0.3 * 1.45 * t.s, PINE_H[pineVariant(t)] * 1.45 * t.s * sy]
        : t.kind === "birch"
          ? ["tree_birch", 0.17 * t.s, 9 * t.s * sy]
          : ["tree_bare", 0.2 * 1.7 * t.s, 2.4 * 1.7 * t.s * sy];
    out.push({ what, s: cyl(t.x, t.z, r, t.y - 0.25, t.y - 0.25 + h) });
  }
  // the long road's guard rails (grounds.ts longDressIn — docs/plan/69, L3): a W-beam 0.9 high on its
  // posts, a piece a 2 m stretch, turned along it
  for (const d of longRailsIn(cx, cz)) {
    if (d.bx === undefined || d.bz === undefined) continue;
    const len = Math.hypot(d.bx - d.x, d.bz - d.z);
    const a = Math.atan2(-(d.bz - d.z), d.bx - d.x);
    const y = Math.min(d.y, d.by ?? d.y);
    out.push({
      what: "fence",
      s: turned((d.x + d.bx) / 2, (d.z + d.bz) / 2, a, -len / 2 - 0.05, -0.06, len / 2 + 0.05, 0.06, y - 0.4, y + 0.9),
    });
  }
  return out;
}

/** (tests) Every fixed solid as the list keeps them — `fresh`: every piece made again first. */
export function fixedGroundSolids(fresh = false): GroundSolid[] {
  if (fresh) {
    kept = new Map();
    fixed = null;
  }
  groundSolidsIn(0, 0);
  return [...(fixed?.by.values() ?? [])].flat();
}

/** Chunk (cx, cz)'s thing whose top is at `top` under (x, z), r round, or null: what the feet stand
 *  on there (Jolt's hit on the chunk's compound, `grounds:cx,cz`, doesn't say which of its things —
 *  each is in the chunk of its middle, maybe not the feet's). */
export function groundSolidAt(cx: number, cz: number, x: number, z: number, top: number, r = 0.25): GroundWhat | null {
  let best: GroundWhat | null = null;
  let d = 0.12;
  for (const g of groundSolidsIn(cx, cz)) {
    const s = g.s;
    let t: number;
    if (s.t === "cyl") {
      if (Math.hypot(x - s.x, z - s.z) > s.r + r) continue;
      t = s.y1;
    } else {
      // (into its own frame: Jolt turns it a about y)
      const dx = x - s.x;
      const dz = z - s.z;
      const c = Math.cos(s.a);
      const n = Math.sin(s.a);
      if (Math.abs(dx * c - dz * n) > s.hx + r || Math.abs(dx * n + dz * c) > s.hz + r) continue;
      t = s.y + s.hy;
    }
    if (Math.abs(t - top) < d) {
      d = Math.abs(t - top);
      best = g.what;
    }
  }
  return best;
}

export const GROUND_WHATS: Record<GroundWhat, { label: string; how: string; odd?: string }> = {
  depot: {
    label: "A depot's yard",
    how: "(plan 157, shared depots.ts) the dispatcher's annex (3.7 × 2.0, 3.0 high), bollards (0.09 round, 1.1), dumpsters, the diesel tank, the wrapped loads and pallet stacks, the roll cages, the bench, the flood poles (0.14, 8.4), the chain-link fence (0.08 thick, 2.0) in 3 m pieces with its gate's leaf, the sign pylon (2.0 × 0.44, 5.4)",
    odd: "the cones, the wheel stops, the loose pallets and the snow piles are walked through",
  },
  fence: {
    label: "The company's fence",
    how: "a wall 0.12 thick along the fence line in 3 m pieces, from 0.2 under the land to 1.2 over it (the chain-link, its posts and top rail; lowered from 2.45 with its barbed-wire arms, 2026-10-27, so a flier at 2 m clears it); open at the gate",
    odd: "on the grid a wall on the tiles' edges (thin as drawn), open where the drawing is: x −43…−28; cars keep the old band",
  },
  tree_pine: {
    label: "Spruce",
    how: "a trunk 0.3 × 1.45 × its scale round (~0.44), from 0.25 in the snow to its tip (10.5 × 1.45 × scale × sy, ~15 m); its boughs open",
    odd: "trunk only (the plan's recommended answer, open question: or the canopy solid too?). Paths block the tree's whole cell (the grid's coarse); the trunk is round, a hair into the cells round it",
  },
  tree_birch: {
    label: "Birch",
    how: "a trunk 0.17 × scale round, 9 × scale × sy tall; its branches open",
    odd: "trunk only (open question); walking blocks the whole tile today",
  },
  tree_bare: {
    label: "Bare tree",
    how: "its trunk to where it first forks: 0.2 × 1.7 × scale round, 2.4 × 1.7 × scale × sy tall; the limbs open",
    odd: "trunk only (open question); walking blocks the whole tile today",
  },
  lamp_cobra: {
    label: "Street lamp (cobra)",
    how: "its foot (0.26 round, 0.5), the pole (0.13 round, 9) and its arm and head reaching 2.5 over the road (8.78–9.1)",
  },
  lamp_town: {
    label: "Town / lone lamp",
    how: "its foot (0.3, 0.6), the post (0.14, 4.25), the lantern and cap (0.34, 4.25–5.4)",
    odd: "on a street's pavement it stands on it (grounds.ts pavedAt: the kerb's 0.18 over the ground), drawn and solid — Church Street's on its pavement's outer edge",
  },
  lamp_porch: {
    label: "Porch lamp",
    how: "a box 0.26 square, 2.22–2.58 up (on its wall)",
    odd: "not in the walking today (it's on a wall); a flier hits it",
  },
  tower: {
    label: "The water tower",
    how: "the riser (0.9, to 24.5), four legs splayed from r 2.3 to 4.9 (each 4 upright cylinders 0.5 round), the tank (6.6 round, 24.3–33.3), the walkway and rail (7.6, 26.8–28.0), the roof's cone as a drum (3.6, to 36.9), the vent (to 38.4)",
    odd: "walking blocks a ring of 2.6 round its middle; drawn there: only the riser (0.45) and the legs' feet at 2.3",
  },
  tower_fence: {
    label: "The tower's fence",
    how: "chain-link 2.0 on a ring of 9 m in 24 pieces, 0.1 thick; the gap to the south (x within 1.6)",
  },
  statue: {
    label: "The statue",
    how: "its pedestal's steps (4.8 square to 0.3, 4.0 to 0.6, 2.8 to 2.9, the cap 3.2 to 3.2) and the figure (0.62 round, to 7.4)",
  },
  scarecrow: {
    label: "Scarecrow",
    how: "a cylinder 0.36 round to 2.6 (post, body, head), the arms 1.55 across at 1.77–2.03",
  },
  bench: {
    label: "The clearing's bench",
    how: "a seat: 2 × 0.66, its back to 1.0",
    odd: "the grid blocks the two tiles it's drawn on (x 119–121) since phase 4",
  },
  street: {
    label: "Street furniture",
    how: "hydrant (0.17 round, 0.84), bin (0.3, 0.96), newspaper box (0.5 × 0.44, 1.18), postbox (0.52 × 0.5, 1.31), wooden pole (0.16, 8.6, its crossarm 2.4 across at 7.5), stop sign (pole 2.66, the plate 1.87–2.63), street names (pole 3.06, two blades), bench (a seat 2 × 0.54, 0.92); a townhouse's mailbox (its post 1.1, the box 0.44 × 0.5 to 1.38, 1.9 out from the door); the hotel's blade sign (1.2 × 0.08 from 3.5 to 7.5, its two legs 0.12 square to 7.5)",
    odd: "drawn at (x, z); on a street's pavement stood on it, drawn and solid (grounds.ts pavedAt: the kerb's 0.18 over the ground). Walking blocks the tile whose corner that is (floor(x), floor(z)) — half a tile off. The wires between the poles (7.86) aren't solids",
  },
  pavement: {
    label: "Pavements and kerbs",
    how: "a street's: 0.18 over its ground from the road's edge out (the kerb's top 0.28 of it), a slab a sample long each side",
    odd: "open where another way crosses and on bridges, as drawn; its top the drawn one where the ground's lowest under it",
  },
  street_pole: {
    label: "Wooden pole",
    how: "a utility pole 0.16 round, 8.6 (its crossarm is street furniture)",
    odd: "its own so Flowmotion swings round it (street furniture is never moved off)",
  },
  snow_pole: {
    label: "Snow pole",
    how: "a stake 0.04 round, 1.74",
    odd: "not in the walking today ('only to look at'); solid here, thin",
  },
  building: {
    label: "Building",
    how: "closed ones: a box over the plot to the eaves (boathouse 3.2, shed 4, townhouse 6.4 or 4.2 by its kind, church 6, barn 5.2, farmhouse 6.2, shops 3.8 a floor + 0.8); the silo a cylinder (13 + its dome); the bus shelter's glass back and sides (2.5); the gas station's kiosk (3.2); the church's steeple (to 13.4, its spire 0.9 round to 21.6); a shop's false front 1.4 over its roof; a townhouse's chimney (0.8 × 0.7 to 0.8 over its ridge, its cap 0.15) and a storey and a half's dormer (2.2 across, 0.3 out past the face, to 2.2 over the eaves, its own roof in steps); the town hall's four columns (0.22 round, 0.6–4.35, 2.2 out), its entablature (6.4 × 2.6, 4.35–4.8) and pediment (steps under its slopes, 4.8–6.3); the hotel's marquee posts (0.06 round, 3.1)",
    odd: "the HQ, east and south blocks aren't here (stored floors: phase 6). The steeple and the bus shelter (walked into, its glass walls on the tiles' edges) are as drawn on the grid too since phase 4. Roof overhangs, a false front's raised middle, the diner's roof sign and the stone base course aren't followed; the hall's columns stand at 0.6 as drawn (past its steps)",
  },
  awning: {
    label: "Awnings, canopies, the marquee",
    how: "a shop's awning (3.5 at the wall to 2.9 at 1.6 out, its valance to 2.62; 0.6 in from either end) in three strips, each as high as its outer edge; the post office's canopy (3.2 × 1.4, 3.75–3.95); the hotel's marquee (4.7 × 3, 3.1–3.45)",
    odd: "solid from 0.6 out from the wall's face (shapes/grounds.ts AWNING_IN) to the edge: by the wall it's open, so a run up the face passes up past it; their bottoms at the valance or underside, 2.2 over the pavement at least; the awnings' own snow (0.13) not counted. Not the diner's nor a boarded shop's (none drawn)",
  },
  porch: {
    label: "Porches and steps",
    how: "a townhouse's porch: the deck (0.5, 1.6 out), the step before it (0.25, 1.4 across, 0.5 out), the posts (0.16 square to 2.75), the roof (2.75–2.9, 0.6 to 1.8 out); the town hall's and post office's steps (three of 0.2), the church's door steps (three of 0.15)",
    odd: "each step 0.27 or less over the one before (a body's step-up) up to the door; a porch's roof solid from 0.6 out, as an awning",
  },
  porch_rail: {
    label: "Porch railings",
    how: "a front-gabled townhouse's porch railing either side of its steps: one thin box (0.1) from the deck to its top rail at 1.45",
  },
  roof: {
    label: "Roof",
    how: "flat ones a slab (shops, the shed, the gatehouse's 2.6–2.95, the shelter's, the canopy 4.6–5.4); pitched ones three boxes stepping in to the ridge (boathouse +2.4, townhouses +2.6/3.6/4.4, church +6, barn +4.2, farmhouse +3)",
    odd: "a pitched roof as steps: its slope's outside corners solid a little past the drawing",
  },
  building_wall: {
    label: "Walls of the ones you walk in",
    how: "the diner, bar, market, gatehouse, barn and farmhouse: a wall 0.2 thick on each wall edge (grounds.ts wallEdgeAt) to its eaves outside, the doorway open to 2.4 (the barn's 2.8) with the wall over it",
    odd: "inside they're drawn 2.7 (barn 5.2, farmhouse 3.0) and open above; here the walls and roof are the outside's — the ceiling is the roof",
  },
  fit: {
    label: "Their furniture",
    how: "each fit (grounds.ts fitsOf) as its box, its own height (counters 1.05–1.1, shelves 1.8–2.2, booths 1.2, fridges 2.0–2.4…); chairs and stools seats; the fireplace's chimney breast to 3.0; rugs and the gatehouse's screens none",
  },
  bridge_deck: {
    label: "Bridge decks",
    how: "a slab a sample long, 0.3 deep, w/2 + 0.3 each side of the way's line, its top at the way's height + 0.05",
  },
  bridge_rail: {
    label: "Bridge sides",
    how: "by its sides (docs/plan/109): a railing (1.13, 0.12 thick, w/2 + 0.2 out), a truss's sides (5.2, 0.36, w/2 + 0.7 out), a parapet (0.95, 0.5, w/2 + 0.5 out) or none, 3 samples a piece",
    odd: "the truss's bracing across the top (5.2) isn't a solid: a flier passes between its sides over the road",
  },
  bridge_pier: {
    label: "Bridge piers",
    how: "a bridge's piers (docs/plan/109 bridgePiers, pierSize): the steel one's across its deck on the ice, a concrete one's columns, a stone one's under its arches, a trestle's posts; from the land to under its deck",
  },
  dock: {
    label: "The pond's dock",
    how: "its planks as one slab 0.3 deep to their top (DOCK.top, the water's level + 0.67), x −253.5 … −250.5, z −98 … −84.4; its eight posts (0.28 square) from the bed to 0.43 over the planks",
  },
  lookout_deck: {
    label: "The lookout's deck",
    how: "its planks as one slab 0.3 deep to LOOKOUT_DECK.top (the pad's height + 0.2), 26–46 m out from the lookout towards Silver Lake's middle, 8 wide; its rails (0.12 thick, to 1.05 over it) along both sides and across its end",
    odd: "its posts aren't solids: under it, over the drop",
  },
  jetty: {
    label: "Silver Lake's jetty",
    how: "its planks as one slab 0.3 deep to the lake's level + 0.62, 2.4 wide, SHORE.jetty's z0 … z1",
    odd: "its posts in the water aren't solids",
  },
  motors: {
    label: "MOTORS' forecourt",
    how: "the pole sign (posts 4.6, its board 4.55–6.3), the flood poles (5.7), the collection sign's pole (1.5), the low rail (0.75) along the back and the east side",
    odd: "the cars on show are vehicles (their own boxes), not here",
  },
  forecourt: {
    label: "Gas station forecourt",
    how: "the pump islands' kerbs (1.2 × 3.6, 0.3), two pumps each (0.74 × 0.64, 1.92), the canopy's four posts (0.5, 4.6)",
  },
  kart_fence: {
    label: "Kart Park fence",
    how: "a wall 0.14 thick in 3 m pieces to 1.0 (its posts; the rails 0.45 and 0.9; lowered from 1.4, 2026-10-27); the gate open",
  },
  kart_gate: {
    label: "Kart Park gate",
    how: "two pillars 0.6 square to 6.2, the beam with the name across at 4.8–6.4",
  },
  kart_tower: { label: "The park's tower", how: "four legs 0.18 to 7.5, the board 3.2 × 0.5 from 7.3 to 11.5" },
  kart_desk: { label: "The lobby's desk", how: "a counter 1.2 × 3.6, 1.13 high" },
  kart_thing: {
    label: "The paddock's things",
    how: "each KART_THINGS footprint, as tall as drawn: the hut 2.8, the boards 2.6–2.7, the fire barrel 1.05, the kart on its stand 1.1, the tools 1.05, the tyres 0.8, the podium's steps 1.0 (its backdrop to 3.8), the cocoa cart 1.3; the benches seats (0.3)",
    odd: "the tyres, the kart on its stand and the cocoa cart's umbrella approximate (not measured)",
  },
  kart_rack: { label: "The rack's karts", how: "eight boxes 2.2 × 1.5, 0.7 high (as walking blocks them)" },
  kart_shed: {
    label: "The rack's shed",
    how: "its back wall (2.9), a post every two bays at the front (3.5), the roof (2.9–3.62, to 0.6 past the front)",
  },
  kart_stand: {
    label: "The stands",
    how: "a step a row (1.2 deep, 0.45 up), the front wall (1.06), the side walls (a rail's height over the rows), the back wall up to the roof, the roof (a slab rising 0.6 to the front) — in ≤ 8 m pieces",
    odd: "the rows are steps 0.45 high: a body steps 0.35 — the folk who sit there are placed, not walked up; the aisles' stairs aren't followed",
  },
  kart_bowl: {
    label: "The battle bowl",
    how: "its banks in steps round its floor (24 round): 0.6 from r 20, 1.8 from 23.5, the rim's terrace 3.2 from 27 to 30, its outside 1.6 to 33.5",
    odd: "a curved bank (a lathe) the karts ride up: steps here; phase 2 should make it a mesh shape (or the land's)",
  },
  kart_bridge: {
    label: "The park's bridge",
    how: "for the layouts over it: the deck (0.8 deep) along its raised stretch and a parapet each side (0.35, 0.9 over the road), 3 samples a piece; it changes with the layout",
    odd: "the ramps' side walls down to the land aren't followed (under the deck is open here)",
  },
  kart_flood: {
    label: "The park's floodlights",
    how: "a mast 0.22 round, 13 m, its head of lamps (1.5 across) at 12.4–13.65 facing the track",
  },
  kart_sign: {
    label: "The billboard",
    how: "each wing's face 2.9–6.5 up (0.3 thick), on two posts (0.2 round); the fingerpost on the corner (0.14, 2.7)",
  },
  kart_island: {
    label: "The turning circle's island",
    how: "the kerb (3.4 round, 0.27), the plinth and its kart (2.8 × 1.8, 1.6)",
  },
  strike_wall: {
    label: "The Strike Park's walls",
    how: "concrete STRIKE_WALL_T thick to STRIKE_WALL_H in 8 m pieces, the gate and the two team doors open; the gallery's parapet 1.1 over them",
  },
  strike_lobby: {
    label: "The Strike Park's lobby",
    how: "the desk (3.6 × 1.2, 1.1), the stairs to the gallery (treads 0.25 up to the wall's top)",
  },
  strike_map: {
    label: "The map standing in the arena",
    how: "strike/map.ts mapBoxes moved to the arena (strike/park.ts strikeWorldBoxes): every box, wall, slab, step and crate as built; follows the map standing (strikeVersion)",
  },
  pk_rail: {
    label: "Grind rail",
    how: "god mode's: one box along the bar, 0.1 thick, from the land to its top at 0.9 (4 m, the long one 8 m); its posts under it",
  },
  pk_wall: {
    label: "Parkour wall",
    how: "god mode's: a free-standing wall 4 m along, 0.3 thick, 3.2 tall (the tall one 6), its cap on top",
  },
  pk_pole: {
    label: "Swing pole",
    how: "god mode's: an upright 0.08 round, 3 tall (the tall one 5.5); its base plate under the snow's line",
  },
  skate_wood: {
    label: "The skate hall's ramps",
    how: "each piece (skate/parks.ts TOWN_PARKS) as stepped boxes under its riding face, from the floor: gentle stretches in 0.12 steps as high as the face's lowest over them, steep ones (over 45°) one block to the coping, the decks flat; a bowl's corners in 7.5° sectors, each as wide as it is at its inner edge; rails a 0.06 wall to the bar's top (pk_rail)",
    odd: "the board rides the pieces' exact profiles (skate/pieces.ts), not these: walkers stand up to a step under the face",
  },
  skate_concrete: {
    label: "The outdoor skate park's ramps",
    how: "as the hall's (skate_wood): the outdoor park's pieces, poured concrete",
    odd: "the board rides the pieces' exact profiles (skate/pieces.ts), not these",
  },
  edge: {
    label: "The world's edge",
    how: "an invisible wall 0.2 thick round where anyone may be (grounds.ts worldRects: within 24 of the land's rectangles, as walking keeps you), from 100 under the land to 200 over it, in 8 m pieces",
  },
};
