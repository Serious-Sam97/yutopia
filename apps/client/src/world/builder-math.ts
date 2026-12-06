import type { BoardContract, BuilderSelf, ContractPiece } from "@yutopia/shared/builder";

// (plan 148) The builder's work on my side, the sums: the yard's spots and the reaches (a copy — the page mustn't carry
// shared grounds.ts, which shared builder.ts pulls in for the yard: builder-math.test.ts checks each against shared),
// which piece of my contract is the hammer's or the sledge's, the tree an axe's swing is at, a vehicle's back by the saw.
// (A swing's pose and a felled tree's fall are the 3D view's: tp/builder-poses.ts.)

/** shared builder.ts SAW, LOG_PILE, HARDWARE, TOOL_RACK, FOREMAN_ID (x, y: the land's x, z) */
export const SAW = { x: 295, y: -382.8, r: 2.4 } as const;
export const LOG_PILE = { x: 289.5, y: -386 } as const;
export const HARDWARE = { x: 475, y: -397.4, r: 2.6 } as const;
export const HARDWARE_SELLS = { bricks: 20, glass: 10 } as const;
export const TOOL_RACK = { x: 293.2, y: -395.6, r: 2.4 } as const;
export const FOREMAN_ID = "builder:foreman";
/** shared builder.ts TOOLS, TOOL_REACH, SWING_MS, HAMMER_REACH, SMASH_REACH, SMASH_HITS, FALL_MS, LIE_MS, SAW_MS */
export const TOOLS = ["axe", "hammer", "sledge"] as const;
export type ToolKind = (typeof TOOLS)[number];
export const isToolKind = (k: unknown): k is ToolKind =>
  typeof k === "string" && (TOOLS as readonly string[]).includes(k);
export const TOOL_REACH = 2.4;
export const SWING_MS = 650;
export const HAMMER_REACH = 3.2;
export const SMASH_REACH = 2.8;
export const SMASH_HITS = 3;
export const FALL_MS = 2200;
export const LIE_MS = 2500;
export const SAW_MS = 4000;
/** (tp/builder-poses.ts BLOW_AT) when in its swing a blow lands (0–1) */
export const BLOW_AT = 0.56;
/** shared transport.ts LOG_KINDS: what logs ride in */
export const LOG_KINDS: readonly string[] = ["pickup", "boxtruck", "lorry"];
/** (the client's) a vehicle's back this near the saw: its logs sawn as a load */
export const SAW_LOAD_REACH = 6;
/** the town's plots (shared homes.ts BASE_HOME_LOTS `town`): their area's name */
export const ROW_NAME = ["Builders' Row", "Rua dos Construtores"] as const;
/** (plan 154) shared builder.ts SWING_GAP, TIMBER_STACK, BUNDLE, PILE_REACH, PILE_CAR, YARD_PLANK, pileAt: the site's
 *  pile and the yard's stack of bundles */
export const SWING_GAP = Math.round(SWING_MS * 0.8);
export const TIMBER_STACK = { x: 290, y: -381.8, r: 2.6 } as const;
export const BUNDLE = 6;
export const PILE_REACH = 2.6;
export const PILE_CAR = 6;
export const YARD_PLANK = 3;
export function pileAt(lot: { x0: number; z0: number; x1: number; z1: number }): { x: number; y: number } {
  return { x: lot.x0 + 2.2, y: lot.z1 - 2.4 };
}
/** (plan 154 F3a) the hammer roots me: no walking till this (performance.now) — each blow keeps it a swing on
 *  (input/walker.ts reads it) */
export const rooted = { until: 0 };

// ── where things are ──
type XY = readonly [number, number];
/** How far (x, y) is from the segment a–b. */
export function segDist(x: number, y: number, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const L = dx * dx + dy * dy;
  const t = L > 1e-9 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0;
  return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t));
}
/** Whether (x, y) is inside the ring. */
export function inRing(x: number, y: number, r: readonly XY[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-12) + xi) inside = !inside;
  }
  return inside;
}
/** How far (x, y) is from a piece: a wall's line, a floor's or a roof's ring (0 inside it), else its middle. */
export function pieceDist(p: Pick<ContractPiece, "x" | "y" | "line" | "ring">, x: number, y: number): number {
  if (p.line) return segDist(x, y, p.line[0], p.line[1]);
  if (p.ring && p.ring.length > 2) {
    if (inRing(x, y, p.ring)) return 0;
    let d = Number.POSITIVE_INFINITY;
    for (let i = 0; i < p.ring.length; i++) d = Math.min(d, segDist(x, y, p.ring[i], p.ring[(i + 1) % p.ring.length]));
    return d;
  }
  return Math.hypot(x - p.x, y - p.y);
}

/** shared builder.ts pieceReady: a piece's turn — everything it needs is done (a build), or (a demolition) everything
 *  that needs it is gone. */
export function pieceReady(pieces: readonly ContractPiece[], id: string, demolish = false): boolean {
  const p = pieces.find((q) => q.id === id);
  if (!p || p.done) return false;
  if (!demolish) return p.needs.every((n) => pieces.find((q) => q.id === n)?.done !== false);
  return pieces.every((q) => q.done || !q.needs.includes(id));
}
/** The ready piece of my contract nearest me within `reach` (a build's for the hammer, a demolition's for the sledge),
 *  or null. Its storey's floor near my feet (±2 m) wins over one the reach finds through a ceiling. */
export function pieceAt(
  c: BuilderSelf["contract"],
  x: number,
  y: number,
  z: number,
  reach: number,
  demolish: boolean,
): ContractPiece | null {
  if (!c || (c.kind === "demolish") !== demolish) return null;
  let best: ContractPiece | null = null;
  let bd = reach;
  for (const p of c.pieces) {
    if (!pieceReady(c.pieces, p.id, demolish)) continue;
    // (a wall's middle is half its height up; a floor's at its top: either is reached from 3 m under to 3 over)
    const dz = p.kind === "wall" ? Math.abs(z - (p.z - 1.45)) : Math.abs(z - p.z);
    if (dz > 3.2) continue;
    const d = pieceDist(p, x, y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best;
}
/** A piece's name (en, pt). */
export function pieceName(p: Pick<ContractPiece, "kind" | "storey">, pt: boolean): string {
  const n = {
    floor: ["floor", "piso"],
    wall: ["wall", "parede"],
    roof: ["roof", "telhado"],
    opening: ["door or window", "porta ou janela"],
    furnish: ["furniture", "mobília"],
  }[p.kind];
  return n[pt ? 1 : 0];
}
/** A contract's line on the board (its kind, done of its pieces). */
export function contractLine(c: Pick<BoardContract, "kind" | "done" | "of">, pt: boolean): string {
  const k =
    c.kind === "demolish"
      ? pt
        ? "Demolição"
        : "Demolition"
      : c.kind === "post"
        ? pt
          ? "Obra de morador"
          : "Resident's job"
        : pt
          ? "Casa da cidade"
          : "Town house";
  return `${k} · ${c.done}/${c.of} ${pt ? "peças" : "pieces"}`;
}

/** The tree an axe's swing is at: the nearest within reach of (x, y), ahead of `face` (rad: the land's atan2(z, x))
 *  within ±80° — or, right by its trunk, any. Trees as the land has them (x, z). */
export function treeAt<T extends { x: number; z: number }>(
  trees: Iterable<T>,
  x: number,
  y: number,
  face: number | null,
  reach = TOOL_REACH,
): T | null {
  let best: T | null = null;
  let bd = reach;
  for (const t of trees) {
    const dx = t.x - x;
    const dy = t.z - y;
    const d = Math.hypot(dx, dy);
    if (d >= bd) continue;
    if (face !== null && d > 1) {
      let da = Math.atan2(dy, dx) - face;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      if (Math.abs(da) > (80 * Math.PI) / 180) continue;
    }
    bd = d;
    best = t;
  }
  return best;
}

/** A vehicle's back near the saw (its logs sawn as a load). */
export const backBySaw = (b: { x: number; z: number }): boolean =>
  Math.hypot(b.x - SAW.x, b.z - SAW.y) <= SAW_LOAD_REACH;

// ── (plan 171 phase 0) the hard hat ──
const hatLooks = new Map<string, { base: object; out: object }>();
/** A builder on duty wears the yard's hard hat over whatever's on their head (Player.jobs: the jobs on duty,
 *  comma-joined). The same object while nothing's changed (the people's rebuild is by it). */
export function hardHatLook<T extends object>(sid: string, jobs: string | undefined, base: T): T {
  if (!jobs || !jobs.split(",").includes("builder")) {
    if (hatLooks.size) hatLooks.delete(sid);
    return base;
  }
  const was = hatLooks.get(sid);
  if (was && was.base === base) return was.out as T;
  const out = { ...base, accessory: "hardhat", accessoryColor: "#f2c230" } as T;
  hatLooks.set(sid, { base, out });
  return out;
}

// ── (plan 171 phase 1) the axe's swing: shared felling.ts's numbers (a copy: the page's) ──
/** A swing's draw (ms): under `min` a tap, past `max` no stronger. */
export const DRAW = { min: 400, max: 900 } as const;
/** Where on a trunk a blow may land (m above its foot). */
export const CUT_H = { min: 0.25, max: 1.5 } as const;
/** (plan 171 phase 2) shared felling.ts leanOf: the way a tree leans, by its cell (rad) */
export const leanOf = (ci: number, cj: number): number => ((((ci * 73856093) ^ (cj * 19349663)) >>> 0) % 6283) / 1000;
/** The plumb line's word: a lean (rad) as seen by one looking along `look` (rad) — away, toward them, to a side. */
export function leanSeen(lean: number, look: number): "away" | "toward" | "left" | "right" {
  const d = Math.atan2(Math.sin(lean - look), Math.cos(lean - look));
  if (Math.abs(d) < Math.PI / 4) return "away";
  if (Math.abs(d) > (3 * Math.PI) / 4) return "toward";
  return d > 0 ? "right" : "left";
}

/** (plan 171 phase 3; shared `BUCK_REACH`'s copy) how near a lying trunk's line a swing is struck */
export const BUCK_REACH = 2.2;

/** (plan 171 phase 5; shared `MILL`'s copies) the saw's passes a log, the feed past which the blade binds */
export const MILL_PASSES = 4;
export const MILL_BIND = 0.88;

/** (plan 171 phase 9) the hammer's paces, × a swing: a click's taken from `HAMMER_EARLY` (under shared `BEAT.rushed`
 *  it bends the nail, up to `BEAT.on` it's on the beat); the held button swings every `HAMMER_HELD` (a plain blow). */
export const HAMMER_EARLY = 0.86;
export const HAMMER_HELD = 1.28;
/** (shared `BEAT`'s copy, for the HUD's beat mark) */
export const BEAT = { rushed: 0.95, on: 1.17 } as const;
