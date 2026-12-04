// Dynamic resolution (plan 161 phase 7, F8): the GPU's own time for each frame's drawing (a timer query round the
// frame's passes, read back a few frames late, never waited on), and once a second the pixels drawn at scaled down
// when the GPU can't keep the frame rate asked for — in steps, never under a floor — and back up when there's room.
// The CPU's frames are untouched: only what the GPU spends on pixels (High at 2× in town: 17.6 ms a frame, 11.9 at
// 1×). Without the timer (a browser without EXT_disjoint_timer_query_webgl2) the resolution is the setting's, as
// before. `?dynres=off`.

/** A step (of the scale): changes are this coarse — each one sizes the render targets again. */
export const STEP = 0.05;
/** A step up only when the GPU's time at it would be under this share of the budget (no step back down after). */
const ROOM = 0.85;
/** A step up waits this long after any change (ms); a step down only a second. */
const UP_WAIT_MS = 1500;
/** Frames timed before a decision is made on them. */
const MIN_FRAMES = 20;

/** (pure, tests) The scale to draw at now, from the GPU's ms a frame at `scale` (a second's median: a shader compiled
 *  or a texture sent is one frame's, not the scale's), the frame's budget
 *  (`budgetMs`, the frame rate asked for, less a margin) and the lowest scale allowed; `sinceMs` since the last
 *  change. The same scale when nothing should change. */
export function nextScale(gpuMs: number, scale: number, budgetMs: number, min: number, sinceMs: number): number {
  const q = (s: number) => Math.round(s / STEP) / Math.round(1 / STEP);
  if (gpuMs > budgetMs) {
    // (the pixels' cost is the scale squared: down by what the budget asks, at least a step)
    const want = Math.min(q(scale * Math.sqrt(budgetMs / gpuMs)), q(scale - STEP));
    return Math.max(min, Math.min(1, want));
  }
  if (scale < 1 && sinceMs >= UP_WAIT_MS) {
    // (up as far as it'd still be well under the budget — a step at least, or none)
    let up = scale;
    for (let s = Math.min(1, q(scale + STEP)); s <= 1 + 1e-9; s = q(s + STEP)) {
      if (gpuMs * (s / scale) ** 2 >= budgetMs * ROOM) break;
      up = s;
      if (s >= 1) break;
    }
    return up;
  }
  return scale;
}

interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

export class DynRes {
  /** what the setting's pixel ratio is multiplied by */
  scale = 1;
  /** the GPU's ms a frame, averaged over the last decision's window (0: not known) */
  gpuMs = 0;
  /** changes made (the bench) */
  changes = 0;
  readonly on: boolean;
  private readonly ext: TimerExt | null;
  private readonly pending: WebGLQuery[] = [];
  private readonly spare: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  private readonly took: number[] = [];
  private changedAt = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const off = typeof location !== "undefined" && new URLSearchParams(location.search).get("dynres") === "off";
    this.ext = off ? null : (gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExt | null);
    this.on = !!this.ext;
  }

  /** Before the frame's passes. */
  begin() {
    const ext = this.ext;
    if (!ext || this.active) return;
    // (what's come back read first: with only `end` reading, a full queue started none and so read none again —
    // the scale stuck where it was)
    if (this.pending.length) this.poll();
    // (a few frames behind at most: past that the GPU's far behind and a reading's stale anyway)
    if (this.pending.length > 6) return;
    const q = this.spare.pop() ?? this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  /** After them: the timer stopped, and what's come back read. */
  end() {
    const ext = this.ext;
    if (!ext || !this.active) return;
    this.gl.endQuery(ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
    this.poll();
  }

  private poll() {
    const gl = this.gl;
    const ext = this.ext as TimerExt;
    // (the GPU reset its clock: what's in flight says nothing)
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!disjoint && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint && this.took.length < 600)
        this.took.push((gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
      this.spare.push(q);
    }
  }

  /** Once a second: the scale to draw at, for a frame budget of `budgetMs` (0: leave it), never under `min`. A
   *  window with too few frames timed decides nothing. */
  decide(budgetMs: number, min: number, now: number): number {
    if (!this.on) return this.scale;
    const took = this.took;
    if (took.length < MIN_FRAMES) return this.scale;
    took.sort((a, b) => a - b);
    this.gpuMs = took[took.length >> 1];
    took.length = 0;
    if (budgetMs <= 0) return this.scale;
    const next = nextScale(this.gpuMs, this.scale, budgetMs, Math.min(1, min), now - this.changedAt);
    if (next !== this.scale) {
      this.scale = next;
      this.changedAt = now;
      this.changes++;
    }
    return this.scale;
  }

  /** A change of the setting itself: the scale starts again at 1. */
  reset() {
    this.scale = 1;
    this.took.length = 0;
  }

  dispose() {
    if (this.active && this.ext) this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    for (const q of [...this.pending, ...this.spare]) this.gl.deleteQuery(q);
    this.pending.length = this.spare.length = 0;
    this.active = null;
  }
}
