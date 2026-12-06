import assert from "node:assert/strict";
import { test } from "node:test";
import { LOCK, type LockFeel, lockOf, lockSecret, lockStep, newLockState, plugTurn } from "./lock.ts";

const PLAIN = 0.55;
const EASED = 0.3;

test("(170) a lock by the car: an old pickup three pins, a new SUV six and a security pin; the answer by its seed", () => {
  const cars = Array.from({ length: 200 }, (_, i) => `car-${i}`);
  for (const id of cars) {
    const p = lockOf("pickup", id);
    const s = lockOf("offroad", id);
    assert.ok(p.pins === 3 && !p.security);
    assert.ok(s.pins === (s.old ? 5 : 6) && s.security === !s.old);
  }
  assert.ok(cars.filter((id) => lockOf("pickup", id).old).length > 110);
  assert.ok(cars.filter((id) => lockOf("offroad", id).old).length < 50);
  const a = lockSecret("x:1", 6, true);
  assert.deepEqual(a, lockSecret("x:1", 6, true));
  assert.notDeepEqual(a.order, lockSecret("x:2", 6, true).order);
  assert.deepEqual([...a.order].sort(), [0, 1, 2, 3, 4, 5]);
  assert.ok(a.security >= 0 && a.security !== a.order[0], "the security pin never binds first");
  assert.equal(lockSecret("x:1", 4, false).security, -1);
  for (const h of a.heights) assert.ok(h >= 0.3 && h <= 0.7);
});

test("(170) only the binding pin sets: the others are springy; in order, it opens", () => {
  const K = lockSecret("plain", 4, false);
  const S = newLockState(4);
  let now = 0;
  const lift = (pin: number, to: number, tension = PLAIN) => {
    const out: LockFeel[] = [];
    for (let l = 0; l <= to + 1e-9; l += 0.02) out.push(...lockStep(S, K, { pin, lift: l, tension }, (now += 50)));
    out.push(...lockStep(S, K, { pin, lift: 0, tension }, (now += 50)));
    return out;
  };
  // (a pin out of order: springy all the way up — nothing sets)
  assert.deepEqual(lift(K.order[1], 1), ["loose"]);
  assert.ok(!S.set.some(Boolean));
  for (const [i, p] of K.order.entries()) {
    const felt = lift(p, K.heights[p] + 0.04);
    assert.deepEqual(felt.slice(0, 2), ["bind", "click"], `pin ${p}: stiff, then it sets`);
    assert.equal(felt.includes("open"), i === 3);
  }
  assert.ok(S.open);
  assert.deepEqual(lockStep(S, K, { pin: 0, lift: 0.5, tension: PLAIN }, now + 50), []);
});

test("(170) over-set, too light, too heavy, the security pin's false set", () => {
  const K = lockSecret("sec", 5, true);
  let S = newLockState(5);
  let now = 0;
  const lift = (pin: number, to: number, tension = PLAIN, down = true) => {
    const out: LockFeel[] = [];
    for (let l = 0.1; l <= to + 1e-9; l += 0.02) out.push(...lockStep(S, K, { pin, lift: l, tension }, (now += 50)));
    if (down) out.push(...lockStep(S, K, { pin, lift: 0, tension }, (now += 50)));
    return out;
  };
  const first = K.order[0];
  // pushed past its height: over-set — unset, and stiff till the pick's back down
  assert.deepEqual(lift(first, K.heights[first] + LOCK.over + 0.05, PLAIN, false), ["bind", "click", "over", "bind"]);
  assert.ok(!S.set[first]);
  lockStep(S, K, { pin: first, lift: 0, tension: PLAIN }, (now += 50));
  assert.deepEqual(lift(first, K.heights[first] + 0.03), ["bind", "click"]);
  // the tension let go: it drops
  now += 1000;
  assert.deepEqual(lockStep(S, K, { pin: 0, lift: 0, tension: 0.1 }, now), ["drop"]);
  assert.ok(!S.set[first]);
  // too heavy: everything binds; forced, the pick bends
  assert.deepEqual(lift(K.order[2], 0.6, 0.9), ["bind"]);
  assert.ok(lift(K.order[2], 0.95, 0.9).includes("bent"));
  // in order to the security pin: a false set — then nothing moves till it's eased with the pick on it
  S = newLockState(5);
  for (const p of K.order) {
    if (p !== K.security) {
      assert.ok(lift(p, K.heights[p] + 0.03).includes("click"));
      continue;
    }
    assert.deepEqual(lift(p, K.heights[p] + 0.03), ["bind", "false"]);
    assert.ok(S.falseOn && !S.set[p]);
    assert.equal(plugTurn(S.stack.length, 5, true) > plugTurn(S.stack.length, 5, false), true);
    const next = K.order[K.order.indexOf(p) + 1];
    if (next !== undefined) assert.deepEqual(lift(next, 0.9), ["bind"], "nothing else moves");
    assert.deepEqual(lift(p, K.heights[p] + 0.03, EASED), ["bind", "click"]);
  }
  assert.ok(S.open);
});
