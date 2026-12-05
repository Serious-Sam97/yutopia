import type { DepotDef } from "./grounds-edits.ts";

// (plan 156 F1a) A depot as a kit God mode puts down, moves and turns as one: its shed (a town building), its yard
// before the shed's door, the dispatcher's window by the door, the fleet's bays in the yard. Laid out in one frame —
// the town depot's (plan 145: its door south, onto its yard) with the shed's middle at 0, +x along its front, +z out
// of its door — and turned a quarter at a time for a depot facing another way (town buildings are axis-aligned).
// No imports at run time: the client's chunks, the world server and car/homes.ts all read it.

export type DepotFace = "n" | "s" | "e" | "w";
export const DEPOT_FACES: readonly DepotFace[] = ["s", "e", "n", "w"];

/** The town's own (the generator's): where plan 145 put it, on the town's west edge north of Main Street. Moved by
 *  God mode, never taken away. */
export const TOWN_DEPOT: DepotDef = { key: "depot", x: 307, z: -439, face: "s" };

/** The shed's half sizes (along its front, in from its door). */
export const DEPOT_SHED = { hx: 11, hz: 7 } as const;
/** The yard, in the kit's frame: a metre off the shed's door side, 34 × 14. */
export const DEPOT_YARD = { x0: -17, z0: 8, x1: 17, z1: 22 } as const;
/** (plan 157 F3a) The dispatcher's office: an annex on the shed's front between the west dock door and the big door,
 *  its hatch on its front — she stands inside behind the glass (`DEPOT_DESK`), you at the hatch (`DEPOT_WINDOW`). */
export const DEPOT_ANNEX = { x0: -6.0, x1: -2.3, z0: 7, z1: 9.0, h: 3.0 } as const;
/** The dispatcher's window: before the annex's hatch, where Transport hires. */
export const DEPOT_WINDOW = { x: -4.15, z: 9.75 } as const;
/** Where the dispatcher stands: inside the annex, behind its hatch. */
export const DEPOT_DESK = { x: -4.15, z: 8.05 } as const;
/** Everything the kit takes (shed and yard, the trees cleared a little round them). */
export const DEPOT_SPAN = { x0: -17, z0: -7, x1: 17, z1: 22 } as const;

/** (plan 145) The fleet, in the order of its bays: vans, the pickup, the box truck, the lorry, two scooters. */
export const DEPOT_FLEET_KINDS = [
  "van",
  "van",
  "pickup",
  "boxtruck",
  "lorry",
  "scooter",
  "scooter",
  "forklift",
] as const;
/** (plan 145) The fleet's bays in the kit's frame (`a`: the nose's heading, atan2 of its z, x): the vans, the pickup,
 *  the scooters and the box truck nosed in to the shed along the yard's shed side (the middle — before the window —
 *  left clear to walk up to it); the lorry along the far side heading +x, its trailer straight behind. */
export const DEPOT_BAYS_LOCAL: readonly { x: number; z: number; a: number }[] = (() => {
  const nose = DEPOT_YARD.z0 + 0.6;
  const nosedIn = (x: number, ahead: number) => ({ x: x - TOWN_DEPOT.x, z: nose + ahead, a: -Math.PI / 2 });
  return [
    nosedIn(292.0, 2.0),
    nosedIn(295.2, 2.0),
    nosedIn(298.4, 2.36),
    // (plan 158: the box truck's bonnet 4.25 ahead of its centre)
    nosedIn(316.0, 4.25),
    // (its bumper at kit x −0.15 — plan 158's bonnet —: the trailer's back at ~−15.9, trailer.ts)
    { x: 302.6 - TOWN_DEPOT.x, z: DEPOT_YARD.z1 - 2.3, a: 0 },
    nosedIn(309.6, 0.92),
    nosedIn(310.9, 0.92),
    // (plan 168 phase 3) the forklift, past the scooters: its forks' tips 2.4 ahead of its middle
    nosedIn(312.2, 2.4),
  ];
})();

// ── (plan 157) the yard as it's dressed: everything in the kit's frame, so a depot God mode puts down has it all ──
/** The dock doors along the shed's front (x): the big door's (the building's own roll-up, framed: seals, bumpers, its
 *  light and signal) and one either side (a door of the kit's) — clear of the shed's high windows at ±6.5. */
export const DEPOT_DOCKS = [-8.8, 0, 8.8] as const;
/** The building's own big door's sizes (building-kit OPENINGS "door-rollup"); the kit's side doors'. */
export const DEPOT_BIG_DOOR = { w: 3.6, h: 4.3 } as const;
export const DEPOT_SIDE_DOOR = { w: 3.0, h: 3.6 } as const;
/** The yard's far side: open from x0 to x1 (the way in; the rest fenced), the way in's paving that wide. */
export const DEPOT_GATEWAY = { x0: -12, x1: 17 } as const;

export type DepotPropKind =
  | "cage"
  | "bollard"
  | "dumpster"
  | "bench"
  | "tank"
  | "pallet"
  | "palletload"
  | "palletstack"
  | "cone"
  | "wheelstop"
  | "flood";
/** A thing in the yard: its kind, where (the kit's frame), turned `a` (three's rotateY: its front, +z, faces
 *  (sin a, cos a)). */
export interface DepotProp {
  kind: DepotPropKind;
  x: number;
  z: number;
  a: number;
}
/** Each kind's footprint (half sizes across, deep) and height — what's solid (shapes/grounds.ts depotSolids; none: walked
 *  through, as a cone or a wheel stop is), as the models are made (tools/art/depot/depot.py). */
export const DEPOT_PROP_SIZE: Record<
  DepotPropKind,
  { hx: number; hz: number; h: number; solid: boolean; round?: boolean }
> = {
  cage: { hx: 0.42, hz: 0.37, h: 1.9, solid: true },
  bollard: { hx: 0.09, hz: 0.09, h: 1.1, solid: true, round: true },
  dumpster: { hx: 0.95, hz: 0.6, h: 1.3, solid: true },
  bench: { hx: 0.8, hz: 0.3, h: 0.85, solid: true },
  tank: { hx: 1.55, hz: 0.65, h: 1.75, solid: true },
  pallet: { hx: 0.6, hz: 0.4, h: 0.15, solid: false },
  palletload: { hx: 0.62, hz: 0.42, h: 1.55, solid: true },
  palletstack: { hx: 0.62, hz: 0.42, h: 1.2, solid: true },
  cone: { hx: 0.2, hz: 0.2, h: 0.75, solid: false },
  wheelstop: { hx: 0.9, hz: 0.1, h: 0.12, solid: false },
  flood: { hx: 0.14, hz: 0.14, h: 8.4, solid: true, round: true },
};
/** Everything in the yard but the annex, the docks, the fence and the signs. The fleet's bays (DEPOT_BAYS_LOCAL) are
 *  kept clear: the vans and the pickup at x −16.6…−7, the scooters 1.9…4.6, the box truck 7.4…10.6 (all from z 8.9),
 *  the lorry along z 18.1…21.3 from x −16. */
export const DEPOT_PROPS: readonly DepotProp[] = (() => {
  const out: DepotProp[] = [];
  const p = (kind: DepotPropKind, x: number, z: number, a = 0) => out.push({ kind, x, z, a });
  // (the roll cages of parcels by the big door, east of it)
  p("cage", 5.0, 7.55, 0.08);
  p("cage", 5.95, 7.6, -0.05);
  // (bollards: either side of each dock door, the annex's front corners, before the diesel tank)
  for (const x of DEPOT_DOCKS) {
    p("bollard", x - 1.95, 7.45);
    p("bollard", x + 1.95, 7.45);
  }
  p("bollard", -5.8, 9.3);
  p("bollard", -2.5, 9.3);
  p("bollard", 13.1, 2.9);
  p("bollard", 16.1, 2.9);
  // (west of the shed: the dumpsters along the fence, a smokers' bench on the gable, stacks of empty pallets)
  p("dumpster", -15.95, 3.2, Math.PI / 2);
  p("dumpster", -15.95, 0.9, Math.PI / 2);
  p("bench", -11.35, -1.8, -Math.PI / 2);
  p("palletstack", -13.0, -4.6, 0.08);
  p("palletstack", -13.3, -3.0, -0.06);
  p("pallet", -14.6, -4.3, 0.5);
  // (east of the shed: the diesel tank and its pump facing the yard, wrapped loads waiting, empty pallets)
  p("tank", 14.6, 1.5, 0);
  p("palletload", 12.6, 5.7, 0.06);
  p("palletload", 13.95, 5.8, -0.04);
  p("palletload", 12.7, 4.3, 0.02);
  p("palletstack", 15.9, 5.9, 0.12);
  p("palletstack", 15.95, 4.45, -0.08);
  p("pallet", 12.5, 7.35, 0.45);
  // (wheel stops in the nosed-in bays; cones at the lorry's bay's corners)
  for (const b of [0, 1, 2, 3]) p("wheelstop", DEPOT_BAYS_LOCAL[b].x, 9.05);
  p("cone", -11.5, 17.6, 0.3);
  p("cone", 8.7, 17.6, -0.2);
  p("cone", 8.95, 21.5, 0.1);
  // (the flood poles: the yard's far corners and the back ones, their heads turned to the yard)
  p("flood", -16.4, 21.35, Math.atan2(16.4, -9.3));
  p("flood", 16.4, 21.35, Math.atan2(-16.4, -9.3));
  p("flood", -16.4, -6.4, Math.atan2(4, 9));
  p("flood", 16.4, -6.4, Math.atan2(-4, 9));
  return out;
})();
/** The chain-link fence's runs (the kit's frame): round the sides and the back corners, the far side west of the way
 *  in; its gate's leaf rolled open in front of that last run. */
export const DEPOT_FENCE: readonly { x0: number; z0: number; x1: number; z1: number }[] = [
  { x0: -17, z0: -7, x1: -17, z1: 22 },
  { x0: 17, z0: -7, x1: 17, z1: 16 },
  { x0: -17, z0: -7, x1: -11, z1: -7 },
  { x0: 11, z0: -7, x1: 17, z1: -7 },
  { x0: -17, z0: 22, x1: DEPOT_GATEWAY.x0, z1: 22 },
];
export const DEPOT_FENCE_H = 2.0;
export const DEPOT_GATE = { x: -14.5, z: 22.35, L: 5, h: 1.9 } as const;
/** The sign pylon: outside by the way in, west of it (on the mouth's edge, or the cleared land there when there's no
 *  street); out past the west fence (`outX`, `outZ`) when a street's pavement would be under it there — grounds.ts
 *  depotPylon. Inside, the yard's west corner is the lorry's trailer's. Turned to face along the far side (both its
 *  faces read from the street). */
export const DEPOT_PYLON = { x: -13.6, z: 24.2, outX: -17.8, outZ: 19.2, a: Math.PI / 2 } as const;

/** The kit's turn (three's rotateY): a local (x, z) is (x cos θ + z sin θ, −x sin θ + z cos θ) from its middle. */
export const FACE_TURN: Record<DepotFace, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };

type Rect = { x0: number; z0: number; x1: number; z1: number };
/** A depot as it's laid: its def's, and every piece where it is in the world. */
export interface DepotKit extends Rect {
  key: string;
  /** the shed's middle */
  x: number;
  z: number;
  face: DepotFace;
  /** FACE_TURN's */
  turn: number;
  name?: string;
  yard: Rect;
  /** shed and yard: what it takes */
  span: Rect;
  window: { x: number; z: number };
  bays: { x: number; z: number; a: number }[];
}

const clean = (v: number) => Math.round(v * 1e6) / 1e6;
/** A point of the kit's frame, in the world. */
export function depotPoint(d: { x: number; z: number; turn: number }, lx: number, lz: number): [number, number] {
  const c = Math.cos(d.turn);
  const s = Math.sin(d.turn);
  return [clean(d.x + lx * c + lz * s), clean(d.z - lx * s + lz * c)];
}
/** A heading of the kit's frame (atan2 of z, x), in the world. */
export const depotHeading = (d: { turn: number }, a: number): number => {
  const h = a - d.turn;
  return clean(Math.atan2(Math.sin(h), Math.cos(h)));
};
function rectOf(d: { x: number; z: number; turn: number }, r: Rect): Rect {
  const a = depotPoint(d, r.x0, r.z0);
  const b = depotPoint(d, r.x1, r.z1);
  return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]) };
}

export const isFace = (f: unknown): f is DepotFace => typeof f === "string" && (DEPOT_FACES as string[]).includes(f);

/** A depot's kit from its def. */
export function depotKit(def: DepotDef): DepotKit {
  const face = isFace(def.face) ? def.face : "s";
  const d = { x: def.x, z: def.z, turn: FACE_TURN[face] };
  const shed = rectOf(d, { x0: -DEPOT_SHED.hx, z0: -DEPOT_SHED.hz, x1: DEPOT_SHED.hx, z1: DEPOT_SHED.hz });
  const [wx, wz] = depotPoint(d, DEPOT_WINDOW.x, DEPOT_WINDOW.z);
  return {
    key: def.key,
    x: def.x,
    z: def.z,
    face,
    turn: d.turn,
    ...(def.name ? { name: def.name } : {}),
    ...shed,
    yard: rectOf(d, DEPOT_YARD),
    span: rectOf(d, DEPOT_SPAN),
    window: { x: wx, z: wz },
    bays: DEPOT_BAYS_LOCAL.map((b) => {
      const [x, z] = depotPoint(d, b.x, b.z);
      return { x, z, a: depotHeading(d, b.a) };
    }),
  };
}

/** A depot's fleet's ids: the town depot's as plan 145 made them (`depot-<i>`: God mode's changes by id still hold),
 *  another's `<its key>-fleet-<i>`. */
export const depotFleetId = (depot: string, i: number): string =>
  depot === TOWN_DEPOT.key ? `depot-${i}` : `${depot}-fleet-${i}`;
/** An id of a depot's fleet God mode put down (not the town's). */
export const GOD_FLEET_ID = /^god-depot-\d+-fleet-\d+$/;

/** The depots a set of God mode's edits has: the town's (moved, turned, renamed — never taken away) and those it put
 *  down. */
export function depotDefsFor(edits: {
  depots?: { add?: DepotDef[]; change?: Record<string, Partial<Omit<DepotDef, "key">>>; remove?: string[] };
}): DepotDef[] {
  const s = edits.depots;
  const gone = new Set(s?.remove ?? []);
  const out: DepotDef[] = [];
  for (const d of [TOWN_DEPOT, ...(s?.add ?? [])]) {
    if (d.key !== TOWN_DEPOT.key && gone.has(d.key)) continue;
    const c = s?.change?.[d.key];
    out.push(c ? { ...d, ...c, key: d.key } : d);
  }
  return out;
}
