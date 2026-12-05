import assert from "node:assert/strict";
import { test } from "node:test";
import { Horizon, type Occluder } from "./horizon";

// The horizon (plan 165): what the town's masses hide from an eye — a thing wholly behind them, under the line over
// their far top edges; never one that a line of sight reaches (over a roof, past a corner, through two openings of a
// storey seen through).

const mass = (x0: number, z0: number, x1: number, z1: number, top: number): Occluder => ({
  masses: [x0, z0, x1, z1, top],
  holes: [],
});
const laid = (eye: [number, number, number], ...os: (Occluder | [Occluder, number])[]) => {
  const h = new Horizon();
  h.begin(...eye);
  for (const o of os) Array.isArray(o) ? h.add(o[0], 0, 0, 0, o[1]) : h.add(o, 0, 0, 0);
  return h;
};
/** a box by its plan and heights */
const hid = (h: Horizon, x0: number, z0: number, x1: number, z1: number, y0 = 0, y1 = 2) =>
  h.hidesAt(x0, y0, z0, x1, y1, z1);

// a shop 20 m wide, 10 deep, 7 high, 20 m east of an eye 1.7 m up
const shop = mass(20, -10, 30, 10, 7);
const eye: [number, number, number] = [0, 1.7, 0];

test("nothing laid: nothing hidden", () => {
  assert.equal(hid(laid(eye), 100, -1, 102, 1), false);
});

test("wholly behind a mass and under its roof's line: hidden", () => {
  const h = laid(eye, shop);
  assert.equal(hid(h, 40, -2, 44, 2), true);
  // (far behind it: the line over its far edge is higher still out there — 5.3 m at 30 m is ~70 m at 400)
  assert.equal(hid(h, 400, -50, 420, 50, 0, 40), true);
});

test("past its corner, over its roof's line, in front of it or in it: seen", () => {
  const h = laid(eye, shop);
  // (a part of it past the shop's south corner as the eye sees it)
  assert.equal(hid(h, 40, 8, 44, 30), false);
  // (a mast behind it, taller than the line over the roof)
  assert.equal(hid(h, 40, -1, 41, 1, 0, 12), false);
  // (in front of it)
  assert.equal(hid(h, 10, -1, 12, 1), false);
  // (inside its plan: its own things)
  assert.equal(hid(h, 22, -2, 26, 2), false);
  // (right at its back wall, a part of it inside)
  assert.equal(hid(h, 29.5, -1, 31, 1), false);
  // (the other way)
  assert.equal(hid(h, -44, -2, -40, 2), false);
});

test("round the eye: across the seam of the bearings too", () => {
  // (the same shop west of the eye: its bearings straddle ±π)
  const h = laid(eye, mass(-30, -10, -20, 10, 7));
  assert.equal(hid(h, -44, -2, -40, 2), true);
  assert.equal(hid(h, -44, 8, -40, 30), false);
  assert.equal(hid(h, 40, -2, 44, 2), false);
});

test("an eye over the roof: only what's close under the far wall", () => {
  // (12 m up, over a 7 m shop: the line down past its far edge — 5 m down in 30 — meets the ground 72 m out)
  const h = laid([0, 12, 0], shop);
  assert.equal(hid(h, 31, -2, 34, 2, 0, 2), true);
  assert.equal(hid(h, 60, -2, 64, 2, 0, 2), false);
  assert.equal(hid(h, 120, -2, 124, 2, 0, 2), false);
});

test("an eye inside a mass: it hides nothing", () => {
  const h = laid([25, 1.7, 0], shop);
  assert.equal(hid(h, 40, -2, 44, 2), false);
});

test("two masses: each hides its own, a thing across the gap between them is seen", () => {
  const h = laid(eye, mass(20, -10, 30, -1, 7), mass(20, 1, 30, 10, 7));
  assert.equal(hid(h, 40, -8, 42, -6), true);
  assert.equal(hid(h, 40, 6, 42, 8), true);
  assert.equal(hid(h, 40, -3, 42, 3), false);
  // (a low one behind a tall one: the tall one's line counts)
  const g = laid(eye, mass(20, -10, 30, 10, 3), mass(40, -10, 50, 10, 30));
  assert.equal(hid(g, 60, -2, 64, 2, 0, 20), true);
  assert.equal(hid(g, 32, -2, 36, 2, 0, 20), false);
});

test("a mass placed by its building's own offset", () => {
  const h = new Horizon();
  h.begin(100, 51.7, 200);
  h.add(shop, 100, 50, 200);
  assert.equal(h.hidesAt(140, 50, 198, 144, 52, 202), true);
  assert.equal(h.hidesAt(140, 50, 208, 144, 52, 230), false);
});

// ── the glass: a shop with a window in its west wall (facing the eye) and one in its east, in line, sill 0.9 to 2.2
const glassy: Occluder = {
  masses: [20, -10, 30, 10, 7],
  holes: [20, -1, 20, 1, 0.9, 2.2, -1, 0, 0, 30, -1, 30, 1, 0.9, 2.2, 1, 0, 0],
};

test("a storey with its rooms behind its glass is solid", () => {
  const h = laid(eye, glassy);
  assert.equal(hid(h, 40, -1, 44, 1), true);
});

test("a storey seen through: what's in line with two openings is seen, the rest hidden", () => {
  const h = laid(eye, [glassy, 1]);
  // (straight through both windows)
  assert.equal(hid(h, 40, -1, 44, 1), false);
  // (off the windows' line: behind the wall)
  assert.equal(hid(h, 40, -8, 42, -6), true);
  // (in line, but all of it above the lines through the windows' heads: a sign 8–12 m up, 400 m out — under the
  // roof's line, over the glass's)
  assert.equal(hid(h, 400, -2, 404, 2, 30, 40), true);
  // (another storey's bit: this one's openings aren't that storey's)
  assert.equal(hid(laid(eye, [glassy, 2]), 40, -1, 44, 1), true);
});

test("a camera over the windows' heads sees the floor through them, not the far land", () => {
  // (3.7 m up: the lines through a 2.2 m head at 20 m go down — they're in the ground by ~50 m)
  const h = laid([0, 3.7, 0], [glassy, 1]);
  assert.equal(hid(h, 400, -2, 404, 2, 0, 3), true);
  assert.equal(hid(h, 32, -1, 36, 1, 0, 1), false);
});

test("one opening only: no way through", () => {
  const front: Occluder = { masses: glassy.masses, holes: glassy.holes.slice(0, 9) };
  assert.equal(hid(laid(eye, [front, 1]), 40, -1, 44, 1), true);
});

// ── against rays: whatever it calls hidden, no line from the eye reaches
interface B {
  m: [number, number, number, number, number];
  holes: number[];
  open: boolean;
}
/** does the eye's line to p stop at this building? */
function stops(b: B, e: [number, number, number], p: [number, number, number]): boolean {
  const [x0, z0, x1, z1, top] = b.m;
  const dx = p[0] - e[0];
  const dy = p[1] - e[1];
  const dz = p[2] - e[2];
  let tn = 0;
  let tf = 1;
  let wn = "";
  let wf = "";
  for (const [o, d, lo, hi, a] of [
    [e[0], dx, x0, x1, "x"],
    [e[2], dz, z0, z1, "z"],
  ] as const) {
    if (Math.abs(d) < 1e-12) {
      if (o < lo || o > hi) return false;
      continue;
    }
    const ta = (lo - o) / d;
    const tb = (hi - o) / d;
    const n = Math.min(ta, tb);
    const f = Math.max(ta, tb);
    if (n > tn) {
      tn = n;
      wn = a + (ta < tb ? "0" : "1");
    }
    if (f < tf) {
      tf = f;
      wf = a + (ta < tb ? "1" : "0");
    }
  }
  if (tn >= tf) return false;
  // (in its plan from tn to tf: under its top somewhere there?)
  if (Math.min(e[1] + dy * tn, e[1] + dy * tf) > top) return false;
  if (!b.open || !wn || !wf) return true;
  // (through it: in by an opening of the wall it enters, out by one of the wall it leaves)
  const through = (t: number, wall: string) => {
    const px = e[0] + dx * t;
    const py = e[1] + dy * t;
    const pz = e[2] + dz * t;
    for (let h = 0; h < b.holes.length; h += 9) {
      const [ax, az, bx, bz, y0, y1] = b.holes.slice(h, h + 6);
      const on =
        wall[0] === "x"
          ? Math.abs(ax - (wall[1] === "0" ? x0 : x1)) < 1e-9 && Math.abs(bx - ax) < 1e-9
          : Math.abs(az - (wall[1] === "0" ? z0 : z1)) < 1e-9 && Math.abs(bz - az) < 1e-9;
      if (!on) continue;
      const s = wall[0] === "x" ? pz : px;
      const s0 = wall[0] === "x" ? Math.min(az, bz) : Math.min(ax, bx);
      const s1 = wall[0] === "x" ? Math.max(az, bz) : Math.max(ax, bx);
      if (s >= s0 && s <= s1 && py >= y0 && py <= y1) return true;
    }
    return false;
  };
  return !(through(tn, wn) && through(tf, wf));
}

test("against rays: nothing it hides can be reached by a line from the eye", () => {
  let seed = 12345;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const r = (a: number, b: number) => a + rnd() * (b - a);
  let hidden = 0;
  let behindGlass = 0;
  const h = new Horizon();
  for (let scene = 0; scene < 250; scene++) {
    const bs: B[] = [];
    for (let i = 0; i < 7; i++) {
      const x0 = r(-90, 70);
      const z0 = r(-90, 70);
      const x1 = x0 + r(6, 26);
      const z1 = z0 + r(6, 26);
      const b: B = { m: [x0, z0, x1, z1, r(3, 12)], holes: [], open: rnd() < 0.5 };
      // (windows and a door on each wall)
      for (const [fixed, nx, nz] of [
        ["x0", -1, 0],
        ["x1", 1, 0],
        ["z0", 0, -1],
        ["z1", 0, 1],
      ] as const) {
        const along = fixed[0] === "x" ? [z0, z1] : [x0, x1];
        for (let k = 0; k < 3; k++) {
          const s0 = r(along[0] + 0.3, along[1] - 2.5);
          const s1 = s0 + r(0.8, 2.2);
          const y0 = rnd() < 0.3 ? 0.1 : r(0.6, 1.2);
          const at = fixed === "x0" ? x0 : fixed === "x1" ? x1 : fixed === "z0" ? z0 : z1;
          if (fixed[0] === "x") b.holes.push(at, s0, at, s1, y0, r(2, 2.6), nx, nz, 0);
          else b.holes.push(s0, at, s1, at, y0, r(2, 2.6), nx, nz, 0);
        }
      }
      bs.push(b);
    }
    const e: [number, number, number] = [r(-40, 40), rnd() < 0.2 ? r(8, 20) : r(0.8, 4.5), r(-40, 40)];
    h.begin(...e);
    for (const b of bs) h.add({ masses: b.m, holes: b.holes }, 0, 0, 0, b.open ? 1 : 0);
    for (let k = 0; k < 300; k++) {
      const cx = r(-250, 250);
      const cz = r(-250, 250);
      const sx = r(0.3, rnd() < 0.2 ? 40 : 6);
      const sz = r(0.3, rnd() < 0.2 ? 40 : 6);
      const y0 = r(-1, 3);
      const y1 = y0 + r(0.3, rnd() < 0.2 ? 15 : 4);
      if (!h.hidesAt(cx - sx, y0, cz - sz, cx + sx, y1, cz + sz)) continue;
      hidden++;
      // (its corners, its edges' middles and points in it)
      for (let s = 0; s < 40; s++) {
        const p: [number, number, number] =
          s < 8
            ? [s & 1 ? cx + sx : cx - sx, s & 2 ? y1 : y0, s & 4 ? cz + sz : cz - sz]
            : [r(cx - sx, cx + sx), rnd() < 0.5 ? y1 : r(y0, y1), r(cz - sz, cz + sz)];
        const by = bs.find((b) => stops(b, e, p));
        if (!by)
          assert.fail(
            `scene ${scene}: (${p.map((v) => v.toFixed(2))}) of a hidden box is reached from (${e.map((v) => v.toFixed(2))})`,
          );
        if (by.open) behindGlass++;
      }
    }
  }
  // (and it does hide: a good share of 75,000 boxes, some behind buildings seen through)
  assert.ok(hidden > 3000, `hid ${hidden}`);
  assert.ok(behindGlass > 2000, `behind glass ${behindGlass}`);
});

test("laying a town and asking 600 boxes is quick, and makes nothing", () => {
  const h = new Horizon();
  const town: Occluder[] = [];
  for (let i = 0; i < 40; i++) {
    const x = ((i % 8) - 4) * 30 + 5;
    const z = (Math.floor(i / 8) - 2.5) * 40;
    town.push(mass(x, z, x + 18, z + 14, 5 + (i % 4) * 2));
  }
  const t0 = performance.now();
  let n = 0;
  for (let f = 0; f < 200; f++) {
    h.begin(f * 0.1, 3.7, 3);
    for (const o of town) h.add(o, 0, 0, 0);
    for (let k = 0; k < 600; k++) {
      const a = k * 0.37;
      const d = 60 + (k % 50) * 9;
      if (h.hidesAt(Math.cos(a) * d - 3, 0, Math.sin(a) * d - 3, Math.cos(a) * d + 3, 4, Math.sin(a) * d + 3)) n++;
    }
  }
  const ms = (performance.now() - t0) / 200;
  assert.ok(n > 200 * 100, `hid ${n / 200} a frame`);
  // (a frame's whole work: well under a millisecond here — 0.3 ms is the M1's proxy's budget for it)
  assert.ok(ms < 1, `${ms.toFixed(3)} ms a frame`);
});
