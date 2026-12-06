import assert from "node:assert/strict";
import { test } from "node:test";
import { SWING_MS } from "./builder.ts";
import { blowLands, inspect, nailSpot, rubbleOf, salvageOf, stageAt, stageNeed, stagesOf } from "./site.ts";

test("a piece's stages: a ground floor from its footing, a brick wall in courses; the pile drawn stage by stage", () => {
  assert.equal(stagesOf("floor", 0).length, 5);
  assert.equal(stagesOf("floor", 1).length, 2);
  assert.equal(stagesOf("wall", 0, "brick-red")[1][0], "brick courses");
  assert.equal(stagesOf("wall", 0, "siding")[1][0], "boards");
  assert.deepEqual(
    [0, 3, 6, 8].map((h) => stageAt(3, h, 9)),
    [0, 1, 2, 2],
  );
  assert.deepEqual(
    [0, 1, 2].map((i) => stageNeed(10, i, 3)),
    [4, 7, 10],
  );
});
test("the nail: rushed it bends, on the beat it's worth two, walked along the wall", () => {
  assert.equal(blowLands(SWING_MS * 0.85), "rushed");
  assert.equal(blowLands(SWING_MS * 1.05), "beat");
  assert.equal(blowLands(SWING_MS * 1.6), "plain");
  assert.equal(blowLands(9000), "set");
  const line = [
    [0, 0],
    [8, 0],
  ] as const;
  assert.deepEqual(nailSpot(line, 0, 4), [1, 0]);
  assert.deepEqual(nailSpot(line, 3, 4), [7, 0]);
});
test("the inspection: clean work an A; bent nails, waste and a slow job cost grades, D the least", () => {
  assert.equal(inspect(0, 100, 0, 60, 60_000).grade, "A");
  assert.equal(inspect(12, 100, 0, 60, 60_000).grade, "B");
  assert.equal(inspect(20, 100, 30, 60, 60_000).grade, "D");
  assert.equal(inspect(0, 10, 0, 60, 10 * 6000 * 3).grade, "B");
  assert.ok(inspect(99, 100, 99, 60, 9e9).score >= 30);
});
test("a wall down: rubble by what it was made of; the claw saves twice the sledge's boards", () => {
  const bill = { planks: 12, bricks: 0, glass: 0 };
  assert.equal(rubbleOf(bill), 4);
  assert.equal(rubbleOf({ planks: 0, bricks: 0, glass: 0 }), 1);
  assert.equal(salvageOf(bill, "sledge").planks, 3);
  assert.equal(salvageOf(bill, "claw").planks, 7);
});
