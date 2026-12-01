// Plan 137 phase 14 — update rates by distance (GTA's way with its crowds): a person near is stepped every frame; past
// a few metres their motion is stepped less often — at 20 m a frame's change of pose is a pixel or two — and their
// legs solved to the clip's feet only near enough to see a foot slide. Each person's steps are staggered by their
// seed, so a crowd's cost is spread evenly over the frames rather than all on one.
//
// (Off screen: as today's — person3d steps them every half second, caught up in one.)

/** Seconds between steps of someone `dist` metres from the camera (0: every frame). */
export function stepEvery(dist: number): number {
  if (dist < RATE.full) return 0;
  if (dist < RATE.half) return 1 / 30;
  if (dist < RATE.quarter) return 1 / 15;
  return 1 / 10;
}
/** the distances (m) the rate drops at: every frame nearer than `full`, 30 a second to `half`, 15 to `quarter`, then
 *  10; the legs solved to the clip's feet nearer than `legs` (past it the clip's own legs, the man's — a foot's slide
 *  of a centimetre or two is under a pixel there) */
export const RATE = { full: 10, half: 22, quarter: 40, legs: 25 };

/** One person's clock for their steps: `tick` each frame with the frame's time and their distance; it says how much
 *  time to step them by now (0: not this frame — show the last pose). No time is lost: what's skipped is stepped at
 *  the next. */
export class Stepper {
  private due = 0;
  private wait: number;
  constructor(seed = 0) {
    // (staggered: someone's first step comes part way into their own interval)
    this.wait = (((seed * 0.6180339887) % 1) + 1) % 1;
  }
  tick(dt: number, dist: number): number {
    this.due += dt;
    const every = stepEvery(dist);
    // (a stagger in place as the rate drops: the first wait is a share of the interval)
    if (this.wait > 0 && every > 0) {
      if (this.due + 1e-6 < this.wait * every) return 0;
      // (stepped now: from here on its own interval, offset from the others')
      this.wait = 0;
    } else if (this.due + 1e-6 < every) return 0;
    this.wait = 0;
    const step = this.due;
    this.due = 0;
    return step;
  }
}
