// The phone's focus moves (docs/plan/173-the-phone.md, Keys): an arrow goes to the nearest thing in that direction,
// by where things are on the screen, not by their order — a header's button no longer skews a grid. Pure: rects in,
// an index out (ui.tsx useNav measures; the tests and the reach check feed it fixtures).

export type NavDir = "up" | "down" | "left" | "right";
export interface NavRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const cx = (r: NavRect) => r.x + r.w / 2;
const cy = (r: NavRect) => r.y + r.h / 2;

/** The index an arrow goes to from `cur` (`cur` itself when there's nowhere to go). Up and down wrap round (lists
 *  wrap: the last row's ↓ is the first row, nearest the same column); left and right with nothing that way go to the
 *  next or previous in reading order (a grid's row end to the next row's start). */
export function navPlace(rects: NavRect[], cur: number, dir: NavDir): number {
  const n = rects.length;
  if (n <= 0) return 0;
  const at = Math.max(0, Math.min(n - 1, Number.isFinite(cur) ? Math.floor(cur) : 0));
  if (n === 1) return 0;
  const a = rects[at] as NavRect;
  const ax = cx(a);
  const ay = cy(a);
  const vert = dir === "up" || dir === "down";
  const sign = dir === "down" || dir === "right" ? 1 : -1;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < n; i++) {
    if (i === at) continue;
    const b = rects[i] as NavRect;
    // along the arrow: from my edge to theirs (overlapping rows or columns count by centres)
    const along = vert ? (cy(b) - ay) * sign : (cx(b) - ax) * sign;
    if (along <= 1) continue;
    // across it: how far out of my column (or row) it sits — 0 while they overlap
    const overlap = vert
      ? Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      : Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const across = overlap > 0 ? 0 : vert ? Math.abs(cx(b) - ax) : Math.abs(cy(b) - ay);
    // (a thing beside me is no "down": left and right need it mostly that way)
    if (!vert && Math.abs(cy(b) - ay) > Math.max(a.h, b.h)) continue;
    const score = along + across * 3 + (vert ? Math.abs(cx(b) - ax) * 0.3 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best >= 0) return best;
  if (vert) {
    // wrap: the far end, nearest my column
    let far = -1;
    let farKey = Infinity;
    for (let i = 0; i < n; i++) {
      if (i === at) continue;
      const b = rects[i] as NavRect;
      const key = cy(b) * sign * 1000 + Math.abs(cx(b) - ax);
      if (key < farKey) {
        farKey = key;
        far = i;
      }
    }
    return far >= 0 ? far : at;
  }
  // reading order: the next or the previous, by rows then columns
  const order = rects.map((_, i) => i).sort((i, j) => readKey(rects[i] as NavRect) - readKey(rects[j] as NavRect));
  const k = order.indexOf(at);
  const to = order[(k + sign + n) % n];
  return to ?? at;
}
const readKey = (r: NavRect) => Math.round(cy(r) / 8) * 100000 + cx(r);
