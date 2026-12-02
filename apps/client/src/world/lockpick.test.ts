import assert from "node:assert/strict";
import test from "node:test";
import { FALLOFF, newLock, PICKS, room, seeded, stepLock } from "./lockpick";

// (plan 147 F6a) the lockpick's rules.

const run = (L: ReturnType<typeof newLock>, pick: number, turning: boolean, secs: number) => {
  const out: string[] = [];
  for (let t = 0; t < secs; t += 1 / 60) {
    const e = stepLock(L, pick, turning, 1 / 60);
    if (e) out.push(e);
  }
  return out;
};

test("the lock turns all the way in the sweet spot, less off it, none far off", () => {
  const L = newLock(3, 0.1, seeded(1));
  assert.equal(room({ ...L, pick: L.sweet }), 1);
  assert.equal(room({ ...L, pick: L.sweet + 0.049 }), 1, "by its edge");
  const half = room({ ...L, pick: L.sweet + 0.05 + FALLOFF / 2 });
  assert.ok(Math.abs(half - 0.5) < 1e-9, "half way off: half");
  assert.equal(room({ ...L, pick: L.sweet + 0.05 + FALLOFF + 0.01 }), 0);
});

test("held in the sweet spot: each pin sets, then it's open", () => {
  const L = newLock(3, 0.12, seeded(7));
  const ev: string[] = [];
  for (let i = 0; i < 3; i++) {
    // (let go, the pick moved to the next pin's spot, then turned)
    run(L, L.sweet, false, 0.1);
    ev.push(...run(L, L.sweet, true, 0.8));
  }
  assert.deepEqual(ev, ["set", "set", "won"]);
  assert.equal(L.state, "won");
  assert.equal(L.picks, PICKS, "no pick lost");
});

test("held off the spot: stuck, the pick strains and snaps; out of picks, given up", () => {
  const L = newLock(2, 0.1, seeded(3));
  const off = L.sweet > 0.5 ? L.sweet - 0.2 : L.sweet + 0.2;
  const ev = run(L, off, true, 1.5);
  assert.deepEqual(ev, ["snap"]);
  assert.equal(L.picks, PICKS - 1);
  assert.equal(L.set, 0, "the pin's not set");
  assert.ok(L.turn < 1);
  const rest = run(L, off, true, 3);
  assert.deepEqual(rest, ["snap", "lost"]);
  assert.equal(L.state, "lost");
  assert.equal(stepLock(L, L.sweet, true, 1), null, "done: nothing more");
});

test("let go: the lock springs back and the strain eases; the pick stays put while turning", () => {
  const L = newLock(2, 0.1, seeded(5));
  const off = L.sweet > 0.5 ? L.sweet - 0.2 : L.sweet + 0.2;
  run(L, off, true, 0.7);
  assert.ok(L.strain > 0.2 && L.turn > 0);
  run(L, 0.9, true, 0.1);
  assert.equal(L.pick, off, "not moved while the lock's turned");
  run(L, 0.9, false, 1);
  assert.equal(L.turn, 0);
  assert.equal(L.strain, 0);
  assert.equal(L.pick, 0.9);
});

test("the sweet spot is always wholly on the pick's turn", () => {
  const rng = seeded(11);
  for (let i = 0; i < 200; i++) {
    const L = newLock(2, 0.18, rng);
    assert.ok(L.sweet - L.width / 2 >= 0 && L.sweet + L.width / 2 <= 1);
  }
});
