import assert from "node:assert/strict";
import { test } from "node:test";
import {
  barberChair,
  blow,
  comesDown,
  cutDepth,
  DRAW,
  drawPower,
  fallLine,
  lineSet,
  newCut,
  newTrunk,
  rollRest,
  trunkDist,
  workTrunk,
} from "./felling.ts";

test("a swing's power is its draw: a tap is weak, a full draw the most", () => {
  assert.equal(drawPower(100), 0.35);
  assert.equal(drawPower(DRAW.min), 0.5);
  assert.equal(drawPower(DRAW.max), 1.25);
  assert.equal(drawPower(5000), 1.25);
});
test("the first blow opens the face; blows on it are clean, off it they glance", () => {
  const c = newCut();
  const a = blow(c, 10, { side: 0, h: 0.8, power: 1, now: 1000 });
  assert.equal(a.kind, "face");
  assert.ok(Math.abs(a.bite - 0.1) < 1e-9);
  // (the same notch, a little off: clean)
  assert.equal(blow(c, 10, { side: 0.3, h: 0.9, power: 1, now: 5000 }).kind, "face");
  // (round the side, not opposite: a glance — a third of a bite)
  const g = blow(c, 10, { side: 1.4, h: 0.8, power: 1, now: 9000 });
  assert.equal(g.kind, "glance");
  assert.ok(Math.abs(g.bite - 0.03) < 1e-9);
  // (too high for the notch: a glance)
  assert.equal(blow(c, 10, { side: 0, h: 1.4, power: 1, now: 13000 }).kind, "glance");
});
test("a third clean blow in time bites a quarter more; out of time the run starts over", () => {
  const c = newCut();
  let t = 0;
  const hit = (gap: number) => blow(c, 100, { side: 0, h: 0.8, power: 1, now: (t += gap) });
  assert.equal(hit(1000).rhythm, false);
  assert.equal(hit(900).rhythm, false);
  const third = hit(900);
  assert.equal(third.rhythm, true);
  assert.ok(Math.abs(third.bite - 0.0125) < 1e-9);
  assert.equal(hit(900).rhythm, false);
  // (too slow: over)
  assert.equal(hit(4000).rhythm, false);
  assert.equal(hit(900).rhythm, false);
  assert.equal(hit(900).rhythm, true);
});
test("a face and a back cut opposite: down at the hinge, along the face; one-sided: through, where it leans", () => {
  const c = newCut();
  let t = 0;
  for (let i = 0; i < 4; i++) blow(c, 10, { side: 0, h: 0.8, power: 1, now: (t += 3000) });
  assert.ok(!comesDown(c) && !lineSet(c));
  let last = blow(c, 10, { side: Math.PI, h: 0.9, power: 1, now: (t += 3000) });
  assert.equal(last.kind, "back");
  while (!last.done) last = blow(c, 10, { side: Math.PI, h: 0.9, power: 1, now: (t += 3000) });
  assert.ok(cutDepth(c) < 0.95, "the hinge: it didn't take cutting through");
  assert.ok(lineSet(c) && !barberChair(c));
  const f = fallLine(c, 2, 0);
  assert.ok(f.set && Math.abs(f.yaw) < 1e-9);
  // one-sided
  const o = newCut();
  let n = 0;
  while (!blow(o, 10, { side: 0, h: 0.8, power: 1, now: (t += 3000) }).done) n++;
  assert.equal(n, 9);
  const g = fallLine(o, 2, 0);
  assert.ok(!g.set && Math.abs(g.yaw - 2) > 0.3 && Math.abs(g.yaw - 2) < 1);
});
test("a back cut with next to no face barber-chairs", () => {
  const c = newCut();
  let t = 0;
  blow(c, 10, { side: 0, h: 0.8, power: 1, now: (t += 3000) });
  let last = blow(c, 10, { side: Math.PI, h: 0.8, power: 1, now: (t += 3000) });
  while (!last.done) last = blow(c, 10, { side: Math.PI, h: 0.8, power: 1, now: (t += 3000) });
  assert.ok(barberChair(c));
});

test("a lying trunk: limbed in three swings, then two a cut — a log each, the last one ends it", () => {
  const t = newTrunk(3);
  assert.deepEqual([workTrunk(t), workTrunk(t), workTrunk(t)], ["limb", "limb", "limb"]);
  assert.deepEqual([workTrunk(t), workTrunk(t)], ["cut", "log"]);
  assert.deepEqual([workTrunk(t), workTrunk(t), workTrunk(t), workTrunk(t)], ["cut", "log", "cut", "done"]);
  assert.equal(workTrunk(t), "done");
  assert.equal(t.freed, 3);
  // beside it half way along: near; past its top: far
  assert.ok(trunkDist(0, 0, 0, 10, 5, 1) < 1.01);
  assert.ok(trunkDist(0, 0, 0, 10, 14, 0) > 3.9);
});

test("a log on a slope rolls across its length to where the land levels, or to what's in its way; on the flat it stays", () => {
  // the land falls to the east (x) till x = 6, then it's flat; the log lies north–south (yaw π/2)
  const g = (x: number) => (x < 6 ? (6 - x) * 0.3 : 0);
  const r = rollRest(0, 0, Math.PI / 2, g);
  assert.ok(r.x >= 6 && r.x <= 7, `at the foot of the slope: ${r.x}`);
  assert.equal(rollRest(0, 0, Math.PI / 2, () => 0).rolled, 0);
  // lying along the fall line it doesn't roll
  assert.equal(rollRest(0, 0, 0, g).rolled, 0);
  assert.ok(rollRest(0, 0, Math.PI / 2, g, (x) => x > 2.2).x <= 2.2);
});
