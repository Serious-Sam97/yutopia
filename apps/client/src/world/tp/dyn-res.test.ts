import assert from "node:assert/strict";
import { test } from "node:test";
import { nextScale } from "./dyn-res";

// Dynamic resolution's steps (plan 161 phase 7): down by what the budget asks, never under the floor, up a step at a
// time only after a wait and with room — and never up into a frame that would go straight back down.

test("over budget: down at least a step, by the square root of what's asked", () => {
  assert.equal(nextScale(16, 1, 15, 0.7, 0), 0.95);
  // (twice the budget: 1/√2 ≈ 0.71)
  assert.equal(nextScale(30, 1, 15, 0.5, 0), 0.7);
});

test("never under the floor, never over 1", () => {
  assert.equal(nextScale(60, 1, 15, 0.7, 0), 0.7);
  assert.equal(nextScale(60, 0.7, 15, 0.7, 0), 0.7);
  assert.equal(nextScale(1, 1, 15, 0.7, 1e6), 1);
});

test("up only after the wait, as far as there's room", () => {
  assert.equal(nextScale(8, 0.8, 15, 0.7, 1000), 0.8);
  // (8 × (0.9/0.8)² ≈ 10.1 < 12.75; 8 × (0.95/0.8)² ≈ 11.3; 8 × (1/0.8)² = 12.5: all the way)
  assert.equal(nextScale(8, 0.8, 15, 0.7, 5000), 1);
  // (9 × (0.85/0.8)² ≈ 10.2, (0.9/0.8)² ≈ 11.4, (0.95/0.8)² ≈ 12.7 < 12.75, 1 → 14.1: to 0.95)
  assert.equal(nextScale(9, 0.8, 15, 0.7, 5000), 0.95);
  // (at 0.85 it'd be 8 × (0.85/0.8)² ≈ 9.0: room; at 12 it'd be 13.5 > 12.75: stays)
  assert.equal(nextScale(12, 0.8, 15, 0.7, 5000), 0.8);
});

test("inside the band nothing changes", () => {
  assert.equal(nextScale(14, 0.9, 15, 0.7, 1e6), 0.9);
  assert.equal(nextScale(14.9, 1, 15, 0.7, 1e6), 1);
});
