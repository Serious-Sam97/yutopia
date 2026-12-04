// The frame budget (docs/plan/161-the-frame-budget.md): what a frame may cost, as numbers, and the check that says
// which broke. The bench (e2e/frame-budget.mts) measures; this decides. Every later plan runs the bench near what it
// touches — a number over its budget is a fault, like a failing test, not a note.
//
// Three settings, each on a prod build, the window 1440×900 at 2× (a Retina laptop):
//   high       High on this M4 Pro, capped at 60 like a player (F2: locked at 60)
//   m1         Low with the CPU slowed 2.5× — a friend's M1 (plan 90's proxy), capped at 60
//   medium120  Medium on this M4 Pro, capped at 120 (F2 b: ProMotion)
// Places: the car park (lot), the lawn, the woods, Main Street (town), 20 people round me (crowd), the long road at
// 120 km/h (drive). Plus: idle (no input 10 s) and the load.

export type Setting = "high" | "m1" | "medium120";

export const SETTINGS: Record<Setting, { quality: string; cpu: number; cap: number; label: string }> = {
  high: { quality: "high", cpu: 1, cap: 60, label: "High 2× · M4 Pro · cap 60" },
  m1: { quality: "low", cpu: 2.5, cap: 60, label: "Low 2× · CPU 2.5× (an M1) · cap 60" },
  medium120: { quality: "medium", cpu: 1, cap: 120, label: "Medium 2× · M4 Pro · cap 120" },
};

/** One window of play measured (a place, still or walking). */
export interface Measure {
  /** drawn frames a second */
  fps: number;
  /** the controller's frame on the main thread, median and p95 (ms) */
  mainMs: number;
  mainP95: number;
  /** the GPU process's busy time a drawn frame (ms; from the browser's trace) */
  gpuMs: number;
  /** frames that came more than 50 ms after the one before */
  over50: number;
  /** draw calls in one whole frame, every pass */
  draws: number;
  /** objects in the scene (what the matrix walk and the cull go over) */
  objects: number;
  /** shader programs the renderer holds, and how many were made during the window */
  programs: number;
  newPrograms: number;
  /** JS heap (MB) */
  heapMB: number;
}

export type Budget = { [K in keyof Measure]?: { max?: number; min?: number } };

// (the plan's targets, 2026-12-03 — the bench before phase 1 is far over every one of them: that's the point)
const COMMON: Budget = {
  over50: { max: 0 },
  draws: { max: 600 },
  objects: { max: 5000 },
  programs: { max: 250 },
  newPrograms: { max: 0 },
  heapMB: { max: 800 },
};

export const BUDGETS: Record<Setting, Budget> = {
  // 60 locked: ≥ 58 drawn a second over the window; main ≤ 8 ms, the GPU ≤ 12 ms a frame
  high: { ...COMMON, fps: { min: 58 }, mainMs: { max: 8 }, mainP95: { max: 12 }, gpuMs: { max: 12 } },
  // the CPU slowed 2.5×: its main thread's 16 ms is ~6.5 on this Mac; the GPU isn't slowed — Low's is small anyway
  m1: { ...COMMON, fps: { min: 58 }, mainMs: { max: 16 }, mainP95: { max: 20 }, gpuMs: { max: 10 } },
  // 120: ≥ 115 a second; main ≤ 7, the GPU ≤ 7
  medium120: { ...COMMON, fps: { min: 115 }, mainMs: { max: 7 }, mainP95: { max: 8.3 }, gpuMs: { max: 7 } },
};

/** Idle: no input for 10 s — the game drops to its idle cap and the GPU rests. */
export const IDLE = { fpsMax: 31, gpuBusyMax: 30 };
/** The load: the world ready (ms) on this machine's own network; the cold load at 20 Mbps is phase 8's. */
export const LOAD = { readyMs: 15_000 };

export interface Break {
  key: keyof Measure;
  got: number;
  limit: number;
  /** "over" a max, "under" a min */
  way: "over" | "under";
}

/** What of `m` breaks `b`. */
export function check(m: Partial<Measure>, b: Budget): Break[] {
  const out: Break[] = [];
  for (const k of Object.keys(b) as (keyof Measure)[]) {
    const lim = b[k];
    const got = m[k];
    if (!lim || got === undefined || !Number.isFinite(got)) continue;
    if (lim.max !== undefined && got > lim.max) out.push({ key: k, got, limit: lim.max, way: "over" });
    if (lim.min !== undefined && got < lim.min) out.push({ key: k, got, limit: lim.min, way: "under" });
  }
  return out;
}

/** A break as words: `draws 1450 > 600`. */
export const said = (x: Break) => `${x.key} ${+x.got.toFixed(2)} ${x.way === "over" ? ">" : "<"} ${x.limit}`;
