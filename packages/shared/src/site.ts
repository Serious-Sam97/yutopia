// (plan 171 phases 7–11, F4a) A site's work in the small: a piece goes up in stages (the frame, the boards, the
// finish), each stage takes its share of the piece's material off the site's pile, its nails are spots walked along
// it and driven on a beat (a rushed blow bends one), and the finished house is graded — bent nails, waste, time.
// Pure: the server judges with it; the page reads the copies in builder-math.

const SWING = 650; // builder.ts SWING_MS (no import: this file's the page's too)

export type StageKind = "floor" | "wall" | "roof" | "opening" | "furnish";
type Names = readonly (readonly [string, string])[];
const FOOT: Names = [
  ["stakes and string", "estacas e linha"],
  ["the trench", "a vala"],
  ["the sill", "o baldrame"],
];
const FLOOR: Names = [
  ["joists", "barrotes"],
  ["boards", "assoalho"],
];
/** A piece's stages, in order (en, pt): a ground floor begins with its footing; a wall's cladding by its face. */
export function stagesOf(kind: StageKind, storey = 0, mat = ""): Names {
  if (kind === "floor") return storey <= 0 ? [...FOOT, ...FLOOR] : FLOOR;
  if (kind === "wall")
    return [
      ["the frame", "a estrutura"],
      /brick/.test(mat) ? ["brick courses", "fiadas de tijolo"] : ["boards", "tábuas"],
      ["the finish", "o acabamento"],
    ];
  if (kind === "roof")
    return [
      ["rafters", "caibros"],
      ["sheathing", "forro"],
      ["shingles", "telhas"],
    ];
  if (kind === "opening")
    return [
      ["the frame", "o marco"],
      ["hung and set", "colocada"],
    ];
  return [["brought in", "trazida"]];
}
/** Which stage a piece is at: `hits` of its `nails` in, over `n` stages. */
export const stageAt = (n: number, hits: number, nails: number): number =>
  Math.max(0, Math.min(n - 1, Math.floor((hits / Math.max(1, nails)) * n)));
/** What a piece has taken off the pile by the time stage `i` (of `n`) is under way — its last blow wants it all. */
export const stageNeed = (need: number, i: number, n: number): number => Math.ceil((need * (i + 1)) / Math.max(1, n));

/** The nail: a blow this soon after the last (× a swing) was rushed — it bends; up to `on` it's on the beat — it
 *  sinks two; later it's a plain blow; after `fresh` it's a new nail set (a tap, a plain blow). */
export const BEAT = { rushed: 0.95, on: 1.17, fresh: 2.5 } as const;
export type Blow = "set" | "beat" | "rushed" | "plain";
export function blowLands(gapMs: number): Blow {
  const g = gapMs / SWING;
  return g < BEAT.rushed ? "rushed" : g <= BEAT.on ? "beat" : g <= BEAT.fresh ? "plain" : "set";
}
/** A wall's nails are walked along it: where the next goes (`hits` of `nails` in), and how near it's driven from. */
export const NAIL_REACH = 2.4;
export function nailSpot(
  line: readonly [readonly [number, number], readonly [number, number]],
  hits: number,
  nails: number,
): [number, number] {
  const k = Math.max(0, Math.min(1, (Math.min(hits, nails - 1) + 0.5) / Math.max(1, nails)));
  return [line[0][0] + (line[1][0] - line[0][0]) * k, line[0][1] + (line[1][1] - line[0][1]) * k];
}

// ── the inspection (phase 11) ──
export type Grade = "A" | "B" | "C" | "D";
/** What each grade pays of the contract's. */
export const GRADE_PAYS: Record<Grade, number> = { A: 1, B: 0.9, C: 0.75, D: 0.6 };
/** How long a blueprint's allowed: this long a nail (ms) — walking, carrying and all. */
export const NAIL_ALLOWED_MS = 6000;
export interface Inspection {
  grade: Grade;
  score: number;
  /** points off for bent nails, wasted material, time over */
  bent: number;
  waste: number;
  late: number;
}
/** The foreman's grade: `bent` nails of `nails`, `left` planks on the pile of `need` brought for, `ms` taken. */
export function inspect(bent: number, nails: number, left: number, need: number, ms: number): Inspection {
  const b = Math.min(30, Math.round((bent / Math.max(1, nails)) * 150));
  const w = Math.min(20, Math.round((left / Math.max(1, need)) * 40));
  const allowed = Math.max(60_000, nails * NAIL_ALLOWED_MS);
  const l = Math.min(20, Math.round(Math.max(0, ms / allowed - 1) * 40));
  const score = 100 - b - w - l;
  return { grade: score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : "D", score, bent: b, waste: w, late: l };
}

// ── demolition (phase 13) ──
/** What comes down is rubble on the plot (units), shovelled off before the contract closes; the good boards and
 *  bricks picked out of it by how gently it came down — the sledge's, or the hammer's claw (wood only, twice the
 *  blows). */
export const RUBBLE = { shovel: 4, max: 60, everyMs: 700, reach: 16 } as const;
export const SALVAGE = { sledge: 0.3, claw: 0.6 } as const;
export const rubbleOf = (bill: { planks: number; bricks: number; glass: number }): number =>
  Math.max(1, Math.round(bill.planks / 3 + bill.bricks / 6 + bill.glass));
export const salvageOf = (
  bill: { planks: number; bricks: number },
  how: keyof typeof SALVAGE,
): { planks: number; bricks: number } => ({
  planks: Math.floor(bill.planks * SALVAGE[how]),
  bricks: Math.floor(bill.bricks * SALVAGE[how]),
});
