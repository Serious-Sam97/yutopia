// The frame rate cap (plan 161 phase 7): which of the screen's frames (rAF ticks) the game draws, at most `cap` a
// second, evenly. Drawn frames keep to a grid of 1000/cap ms; a tick is drawn when it's nearer its slot than the next
// tick would be — and how soon that next tick comes is learned from the ticks after a skipped one, not from all of
// them. Counting from the last drawn tick with the screen's average gap (as before) skipped a tick 11 ms after a heavy
// frame whose next came 18 ms later, the GPU still busy: High's 60 drew at 37 where it could draw 76 — on a 120 Hz
// screen the same, any frame past ~8 ms.

export class FrameCap {
  /** when the next drawn frame is due (the grid) */
  private due = 0;
  /** the screen's gap after a tick that drew nothing (ms, smoothed) */
  skipGap = 1000 / 60;
  private last = 0;
  private skipped = false;

  /** A rAF tick at `t`: true when this one's drawn. `cap` 0: every one. */
  tick(t: number, cap: number): boolean {
    const gap = t - this.last;
    this.last = t;
    if (this.skipped && gap > 0 && gap < 100) this.skipGap += (gap - this.skipGap) * 0.2;
    if (!cap) {
      this.skipped = false;
      return true;
    }
    const iv = 1000 / cap;
    // (behind by more than a frame — a stall, a hidden tab, the first — : the grid from now)
    if (t - this.due > iv) this.due = t;
    if (t < this.due - Math.min(this.skipGap, iv) / 2) {
      this.skipped = true;
      return false;
    }
    this.due += iv;
    this.skipped = false;
    return true;
  }
}
