// (plan 146) What the law asks of my walk (world/law.ts sets it; the walker reads it each frame — input/walker.ts):
// slow (cuffed, hands up: a walk, no run, jump, roll or aim), and steered (led behind an officer, or to a car's back
// door: my own keys ignored) — `steer` the stick for where I am now, or null. `police`: I'm on police duty (the
// stars over the wanted drawn for me — tp/parts/tags.ts).
export const lawKeys = {
  slow: false,
  police: false,
  /** (plan 169 phase 8) PIT-ed at the wheel: the rear let go till then (performance.now), struck on that side */
  pitUntil: 0,
  pitSide: 0,
  steer: null as ((me: { x: number; y: number }) => { x: number; y: number; run: boolean } | null) | null,
};
