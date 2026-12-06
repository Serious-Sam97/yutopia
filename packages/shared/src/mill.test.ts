import assert from "node:assert/strict";
import { test } from "node:test";
import { MILL, millStep, newMill } from "./mill.ts";

/** runs the saw with a lever rule till the logs are done (or 5 min): planks, binds */
const run = (logs: number, lever: (rate: number) => boolean) => {
  const m = newMill(logs, 0);
  let feed = false;
  let now = 0;
  for (; now < 300_000 && m.logs > 0; now += 50) {
    feed = lever(m.rate) ? true : lever(m.rate - 0.001) && feed;
    millStep(m, feed, 0.05, now);
  }
  return m;
};

test("the saw: a steady hand gets eight planks a log, a slow one four, the lever held down binds the blade", () => {
  // held till 0.8, eased under: a good pace, never over the line long
  let on = true;
  const steady = run(2, (r) => (on = on ? r < 0.8 : r < 0.6));
  assert.equal(steady.binds, 0);
  assert.equal(steady.planks, 2 * MILL.passes * 2);
  // feathered low: every pass slow
  let lo = true;
  const slow = run(1, (r) => (lo = lo ? r < 0.3 : r < 0.15));
  assert.equal(slow.planks, MILL.passes);
  // held flat out: it binds, again and again — each lost pass a scorched board
  const m = newMill(1, 0);
  let binds = 0;
  for (let now = 0; now < 8000; now += 50) if (millStep(m, true, 0.05, now) === "bind") binds++;
  assert.ok(binds >= 1, "it bound");
  assert.equal(m.planks, 0);
  assert.ok(m.bound > 0 || m.k < 1);
});
