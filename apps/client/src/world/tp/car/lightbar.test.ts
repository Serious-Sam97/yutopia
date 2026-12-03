import assert from "node:assert/strict";
import { test } from "node:test";
import { BAR_CYCLE, barLamps, barPattern } from "./lightbar.ts";

// (plan 152) The light bar's pattern: the red half's quad flash, then the blue's, the crossing wig-wag, the double
// strobe with the takedown lights between — and never both halves dark the whole cycle long.
test("the light bar: quad flash each side, the wig-wag crossing, the strobe; the pods with their side", () => {
  const L = barLamps();
  barPattern(0.02, L);
  assert.deepEqual(
    [L.r, L.b],
    [
      [1, 1, 1, 1],
      [0, 0, 0, 0],
    ],
  );
  assert.equal(L.pr, 1);
  assert.equal(L.pb, 0);
  barPattern(0.07, L);
  assert.equal(L.r[0], 0, "between the pulses");
  barPattern(0.42, L);
  assert.deepEqual(
    [L.r, L.b],
    [
      [0, 0, 0, 0],
      [1, 1, 1, 1],
    ],
  );
  barPattern(0.82, L);
  assert.deepEqual(
    [L.r, L.b],
    [
      [1, 1, 0, 0],
      [0, 0, 1, 1],
    ],
  );
  barPattern(0.9, L);
  assert.deepEqual(
    [L.r, L.b],
    [
      [0, 0, 1, 1],
      [1, 1, 0, 0],
    ],
  );
  barPattern(1.25, L);
  assert.equal(L.w, 0);
  assert.deepEqual(
    [L.r, L.b],
    [
      [1, 1, 1, 1],
      [1, 1, 1, 1],
    ],
  );
  barPattern(1.35, L);
  assert.equal(L.w, 1, "the takedown lights between the strobes");
  // (the same lamps a cycle on, and before 0)
  barPattern(0.42 + 3 * BAR_CYCLE, L);
  assert.equal(L.b[0], 1);
  barPattern(0.42 - BAR_CYCLE, L);
  assert.equal(L.b[0], 1);
  // (some lamp lit in each tenth of the cycle)
  for (let t = 0; t < BAR_CYCLE; t += 0.1) {
    let lit = 0;
    for (let s = 0; s < 0.1; s += 0.01) {
      barPattern(t + s, L);
      lit += Math.max(...L.r, ...L.b, L.w);
    }
    assert.ok(lit > 0, `dark at ${t.toFixed(1)}`);
  }
});
