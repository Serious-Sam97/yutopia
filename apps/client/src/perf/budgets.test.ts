import assert from "node:assert/strict";
import { test } from "node:test";
import { BUDGETS, check, said } from "./budgets";

test("the frame budget: a measure over or under its limits breaks, one within passes", () => {
  const good = {
    fps: 60,
    mainMs: 6,
    mainP95: 9,
    gpuMs: 10,
    over50: 0,
    draws: 500,
    objects: 4000,
    programs: 200,
    newPrograms: 0,
    heapMB: 700,
  };
  assert.deepEqual(check(good, BUDGETS.high), []);
  const bad = { ...good, fps: 31, draws: 1450, newPrograms: 3 };
  const b = check(bad, BUDGETS.high);
  assert.deepEqual(b.map(said).sort(), ["draws 1450 > 600", "fps 31 < 58", "newPrograms 3 > 0"]);
  // (what wasn't measured isn't a break)
  assert.deepEqual(check({ fps: 60 }, BUDGETS.high), []);
  // (120 asks more of the same frame)
  assert.ok(check(good, BUDGETS.medium120).some((x) => x.key === "fps"));
});
