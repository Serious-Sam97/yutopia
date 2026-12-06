// The phone's keyboard over a screen (components/hud/phone/ui.tsx useNav): which of the screen's
// [data-nav] things an arrow goes to. Today a flat list walked in reading order, a grid's arrows
// up and down a row's length (the screen's one data-cols). Plan 173 phase 2 makes it by place.

export type NavDir = "up" | "down" | "left" | "right";

/** The thing an arrow goes to, from `cur` among `count` things laid out `cols` to a row. */
export function navStep(cur: number, dir: NavDir, count: number, cols: number): number {
  if (count <= 0) return 0;
  const c = Number.isFinite(cols) && cols >= 1 ? Math.floor(cols) : 1;
  const at = Math.max(0, Math.min(count - 1, cur));
  const step = dir === "up" ? -c : dir === "down" ? c : dir === "left" ? -1 : 1;
  return Math.max(0, Math.min(count - 1, at + step));
}
