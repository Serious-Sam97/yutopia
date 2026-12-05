// Plan 165 phase 3 — what a kit building hides with (tp/horizon.ts), read off its layout.
//
// A layout says what's massed (`masses`, the physics' `solids`), but a mass isn't always walls: a gas station's
// canopy, a silo's square round its cylinder, a garage's open decks. What hides is what's DRAWN opaque — so each
// rectangle is checked against the layout's own walls: every side of it walled, without a gap, from the ground up;
// it hides as high as its lowest side stands. No walls round it: it hides nothing.
import type { Layout } from "@yutopia/shared/building-kit";
import type { Occluder } from "./horizon";

/** how far a wall may stand in from a rectangle's side (they're drawn a hair inside it), and how low a wall must
 *  start (a plinth under it — up to a civic building's 0.9 m — is solid; a wall that starts over a carport isn't) */
const IN = 0.15;
const FOOT = 1.3;
/** a mass under this hides too little to keep */
const LOW = 2.2;

/** How high the layout's walls close a side from (ax, az) to (bx, bz) — the lowest of it, sampled along. */
function sideHeight(L: Layout, ax: number, az: number, bx: number, bz: number): number {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.5) return 0;
  const ux = (bx - ax) / len;
  const uz = (bz - az) / len;
  // the walls along this side
  const on: { s0: number; s1: number; y0: number; y1: number }[] = [];
  for (const w of L.walls) {
    const wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (wl < 0.05) continue;
    const wx = (w.b[0] - w.a[0]) / wl;
    const wz = (w.b[1] - w.a[1]) / wl;
    if (Math.abs(wx * ux + wz * uz) < 0.999) continue;
    // (its line this near the side's)
    const off = Math.abs((w.a[0] - ax) * -uz + (w.a[1] - az) * ux);
    if (off > IN) continue;
    const sa = (w.a[0] - ax) * ux + (w.a[1] - az) * uz;
    const sb = (w.b[0] - ax) * ux + (w.b[1] - az) * uz;
    on.push({ s0: Math.min(sa, sb), s1: Math.max(sa, sb), y0: w.y0, y1: w.y1 });
  }
  if (!on.length) return 0;
  on.sort((p, q) => p.y0 - q.y0);
  let low = Number.POSITIVE_INFINITY;
  const n = Math.max(2, Math.ceil(len / 0.25));
  for (let i = 0; i <= n; i++) {
    // (its ends a little in: the corner is the next side's wall's too)
    const s = Math.min(len - 0.02, Math.max(0.02, (i / n) * len));
    let h = FOOT;
    let any = false;
    for (const w of on) {
      if (s < w.s0 - 0.03 || s > w.s1 + 0.03) continue;
      if (w.y0 > h + 0.06) break;
      any = true;
      if (w.y1 > h) h = w.y1;
    }
    if (!any) return 0;
    if (h < low) low = h;
  }
  return low;
}

/** A layout's occluder — its heights over its own ground — or null when nothing of it is walled all round.
 *  `storeyOf`: which storey an opening's foot (over the ground) is of. */
export function occluderOf(L: Layout, storeyOf: (y: number) => number): Occluder | null {
  const rects: [number, number, number, number, number][] = [];
  const seen = new Set<string>();
  const take = (x0: number, z0: number, x1: number, z1: number, cap: number) => {
    const k = [x0, z0, x1, z1].map((v) => v.toFixed(2)).join(",");
    if (seen.has(k) || x1 - x0 < 2 || z1 - z0 < 2) return;
    seen.add(k);
    const h = Math.min(
      cap,
      sideHeight(L, x0, z0, x1, z0),
      sideHeight(L, x1, z0, x1, z1),
      sideHeight(L, x1, z1, x0, z1),
      sideHeight(L, x0, z1, x0, z0),
    );
    if (h >= LOW) rects.push([x0, z0, x1, z1, h]);
  };
  for (const m of L.masses) take(m.x0, m.z0, m.x1, m.z1, m.eave);
  for (const s of L.solids)
    if ("box" in s && s.what === "mass" && s.box[4] <= FOOT) take(s.box[0], s.box[1], s.box[2], s.box[3], s.box[5]);
  if (!rects.length) return null;
  const masses: number[] = [];
  for (const r of rects) masses.push(...r);
  // every opening of every wall (a building's rooms stand behind them, or its real inside: the view says which)
  const holes: number[] = [];
  for (const w of L.walls) {
    const wl = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    if (wl < 0.05) continue;
    const wx = (w.b[0] - w.a[0]) / wl;
    const wz = (w.b[1] - w.a[1]) / wl;
    for (const h of w.holes)
      holes.push(
        w.a[0] + wx * h.s0,
        w.a[1] + wz * h.s0,
        w.a[0] + wx * h.s1,
        w.a[1] + wz * h.s1,
        h.y0,
        h.y1,
        w.o[0],
        w.o[1],
        Math.min(30, Math.max(0, storeyOf(h.y0))),
      );
  }
  return { masses, holes };
}
