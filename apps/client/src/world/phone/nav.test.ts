import assert from "node:assert/strict";
import { test } from "node:test";
import { navStep } from "./nav";

// The phone's arrows over a screen (plan 173 phase 0: today's moves, held before phase 2 redoes them).

test("Home's 3×3 grid of eleven: the arrows go by row and column, and stop at the ends", () => {
  // 0 1 2 / 3 4 5 / 6 7 8 / 9 10
  assert.equal(navStep(0, "right", 11, 3), 1);
  assert.equal(navStep(1, "down", 11, 3), 4);
  assert.equal(navStep(4, "up", 11, 3), 1);
  assert.equal(navStep(2, "right", 11, 3), 3); // reading order: the row's end goes on to the next
  assert.equal(navStep(0, "up", 11, 3), 0);
  assert.equal(navStep(0, "left", 11, 3), 0);
  assert.equal(navStep(8, "down", 11, 3), 10); // the last row is short: the last thing
  assert.equal(navStep(10, "right", 11, 3), 10);
});

test("a list (one column): up and down one thing, left and right the same", () => {
  assert.equal(navStep(2, "down", 5, 1), 3);
  assert.equal(navStep(2, "up", 5, 1), 1);
  assert.equal(navStep(2, "right", 5, 1), 3);
  assert.equal(navStep(4, "down", 5, 1), 4);
});

test("odd input: nothing on screen, a mark past the end, no column count", () => {
  assert.equal(navStep(0, "down", 0, 3), 0);
  assert.equal(navStep(9, "up", 4, 1), 2); // the mark is put on the last thing first
  assert.equal(navStep(0, "down", 4, 0), 1);
  assert.equal(navStep(0, "down", 4, Number.NaN), 1);
});
