// (plan 171 phase 5, F3a) The saw by hand. A log dogged on the carriage is sawn in passes; the feed lever is held
// and eased — held, the feed runs up; let go, it runs down. Fed too fast for too long the blade binds: it stalls,
// the pass is lost and the board it was cutting comes off scorched. A pass at a good pace drops two planks, a slow
// one (or the one after a bind) one: 4–8 a log. Pure: the server steps it, the HUD reads the same numbers.

export const MILL = {
  /** passes a log */
  passes: 4,
  /** a pass at full feed (s) */
  passS: 1.5,
  /** the feed's run up to full, and down to nothing (s) */
  up: 1.4,
  down: 0.7,
  /** fed faster than this for `bindS` (s): it binds */
  bindAt: 0.88,
  bindS: 0.45,
  /** a pass whose mean feed was at least this drops two planks */
  good: 0.5,
  /** the motor's start (ms); cleared and started again after a bind (ms) */
  startMs: 1200,
  clearMs: 2500,
  /** the sawyer stays this near the saw (m) */
  reach: 4.5,
} as const;

export interface MillRun {
  /** logs still to saw (the one on the carriage counted) */
  logs: number;
  /** the pass under way (0-based), how far through (0–1) */
  pass: number;
  k: number;
  /** the feed now (0–1); how long it's been over the bind line (s) */
  rate: number;
  hot: number;
  /** this pass's feed summed, and its time (s) */
  sum: number;
  t: number;
  /** this pass was begun again after a bind: one plank at best */
  scorched: boolean;
  /** planks dropped so far; binds so far */
  planks: number;
  binds: number;
  /** stalled till (ms; 0: running) */
  bound: number;
}
export const newMill = (logs: number, now: number): MillRun => ({
  logs,
  pass: 0,
  k: 0,
  rate: 0,
  hot: 0,
  sum: 0,
  t: 0,
  scorched: false,
  planks: 0,
  binds: 0,
  bound: now + MILL.startMs,
});
/** A step of the saw: `feed` — the lever held; `dt` s. What happened: a pass done (`plank`), the log done (`log`),
 *  the last log done (`done`), the blade bound (`bind`), nothing (`""`). `speed`: the cut's own (tests), not the
 *  lever's. */
export function millStep(
  m: MillRun,
  feed: boolean,
  dt: number,
  now: number,
  speed = 1,
): "" | "plank" | "log" | "done" | "bind" {
  if (m.logs <= 0) return "done";
  if (m.bound > now) {
    m.rate = 0;
    return "";
  }
  m.bound = 0;
  m.rate = Math.max(0, Math.min(1, m.rate + (feed ? dt / MILL.up : -dt / MILL.down)));
  m.hot = m.rate > MILL.bindAt ? m.hot + dt : Math.max(0, m.hot - dt * 2);
  if (m.hot >= MILL.bindS) {
    m.bound = now + MILL.clearMs;
    m.rate = 0;
    m.hot = 0;
    m.k = 0;
    m.sum = 0;
    m.t = 0;
    m.scorched = true;
    m.binds++;
    return "bind";
  }
  if (m.rate <= 0.02) return "";
  m.k += (m.rate * dt * speed) / MILL.passS;
  m.sum += m.rate * dt;
  m.t += dt;
  if (m.k < 1) return "";
  m.planks += !m.scorched && m.sum / Math.max(1e-6, m.t) >= MILL.good ? 2 : 1;
  m.k = 0;
  m.sum = 0;
  m.t = 0;
  m.scorched = false;
  m.pass++;
  if (m.pass < MILL.passes) return "plank";
  m.pass = 0;
  m.logs--;
  return m.logs > 0 ? "log" : "done";
}
/** The saw as its sawyer's told (in `BuilderSelf.mill`) and as everyone sees it (`builder:mill`). */
export interface MillSeen {
  by: string;
  logs: number;
  pass: number;
  k: number;
  rate: number;
  bound: boolean;
  planks: number;
}
