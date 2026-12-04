import assert from "node:assert/strict";
import { test } from "node:test";
import { FrameCap } from "./frame-cap";

// The cap (plan 161 phase 7): drawn frames a second over a run of rAF ticks, each tick's gap given by `next` (the
// gap after a drawn tick, and after a skipped one).
function rate(cap: number, next: (drawn: boolean, i: number) => number, ms = 10_000): number {
  const c = new FrameCap();
  let t = 1000;
  let n = 0;
  let i = 0;
  while (t < 1000 + ms) {
    const d = c.tick(t, cap);
    if (d) n++;
    t += next(d, i++);
  }
  return (n * 1000) / ms;
}
const near = (a: number, b: number, tol = 1.5) => assert.ok(Math.abs(a - b) <= tol, `${a} not ~${b}`);

test("a steady 60 Hz screen: 60 at 60, 30 at 30", () => {
  near(
    rate(60, () => 1000 / 60),
    60,
  );
  near(
    rate(30, () => 1000 / 60),
    30,
  );
});

test("a 120 Hz screen: 60 at 60, 120 at 120, 30 at 30", () => {
  near(
    rate(60, () => 1000 / 120),
    60,
  );
  near(
    rate(120, () => 1000 / 120),
    120,
    3,
  );
  near(
    rate(30, () => 1000 / 120),
    30,
  );
});

test("a 120 Hz screen, a heavy frame making the tick after it late: still 60", () => {
  // (drawn: the next tick in 8.3 ms; a skipped tick after one: the GPU still busy, 16.7)
  near(
    rate(60, (d) => (d ? 1000 / 120 : 1000 / 60)),
    60,
    4,
  );
});

test("no vsync, the tick after a drawn frame early and the one after late (High's lot): near 60, not 37", () => {
  // (the headless bench: 11 ms after a drawn tick, 18 after a skipped one; drawn back to back 11 + 11)
  const r = rate(60, (d) => (d ? 11 : 18));
  assert.ok(r > 55 && r <= 62, `${r}`);
});

test("no vsync, ticks every millisecond: the cap, not more", () => {
  near(
    rate(60, () => 1),
    60,
    2,
  );
  near(
    rate(30, () => 1),
    30,
    2,
  );
});

test("no cap: every tick", () => {
  near(
    rate(0, () => 10),
    100,
  );
});

test("a stall: the grid starts again from the next tick, no burst after", () => {
  const c = new FrameCap();
  let n = 0;
  for (let t = 0; t < 1000; t += 1000 / 120) if (c.tick(t, 60)) n++;
  // (half a second lost)
  let burst = 0;
  for (let t = 1500; t < 1600; t += 1000 / 120) if (c.tick(t, 60)) burst++;
  assert.ok(burst <= 7, `${burst} in 100 ms`);
  assert.ok(n >= 58 && n <= 61, `${n}`);
});
