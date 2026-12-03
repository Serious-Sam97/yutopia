import assert from "node:assert/strict";
import test from "node:test";
import { STATION } from "@yutopia/shared/grounds";
import { dispatchLine, LEAD_AHEAD, LEAD_SIDE, packLaw, plateFor } from "@yutopia/shared/law";
import { ago, backSeat, behind, clock, lawBits, leadSpot, pick, STATION_AT, starsText, steerTo } from "./law-math";

// (plan 146) the law's sums on my side.

test("the station's spots agree with shared grounds.ts STATION", () => {
  assert.equal(STATION_AT.key, STATION.key);
  for (const k of ["door", "desk", "booking", "locker"] as const) {
    assert.equal(STATION_AT[k].x, STATION[k].x, k);
    assert.equal(STATION_AT[k].z, STATION[k].z, k);
  }
  for (const k of ["x0", "z0", "x1", "z1"] as const) assert.equal(STATION_AT.cell[k], STATION.cell[k], k);
});

test("Player.law's bits read back as packed", () => {
  const b = lawBits(packLaw({ stars: 3, hands: true, led: true }));
  assert.deepEqual(b, { stars: 3, hands: true, cuffed: false, tased: false, jailed: false, led: true });
  const c = lawBits(packLaw({ stars: 0, cuffed: true, tased: true, jailed: true }), b);
  assert.equal(c, b, "into the same object");
  assert.deepEqual(c, { stars: 0, hands: false, cuffed: true, tased: true, jailed: true, led: false });
});

test("stars, a clock, how long ago", () => {
  assert.equal(starsText(2), "★★");
  assert.equal(starsText(2, true), "★★☆☆☆");
  assert.equal(starsText(9), "★★★★★");
  assert.equal(clock(45_000), "0:45");
  assert.equal(clock(90_500), "1:31");
  assert.equal(clock(-5), "0:00");
  assert.equal(ago(30_000, false), "30 s ago");
  assert.equal(ago(150_000, true), "há 3 min");
});

test("led (plan 152 F2a): a step ahead of the officer, to their right; walked to, still once there", () => {
  // (the officer at the origin facing east: x east, y south — their right is south, +y)
  const at = leadSpot({ x: 0, y: 0 }, 0);
  assert.ok(Math.abs(at.x - LEAD_AHEAD) < 1e-9 && Math.abs(at.y - LEAD_SIDE) < 1e-9);
  // (facing south: ahead is +y, their right is west, −x)
  const s2 = leadSpot({ x: 0, y: 0 }, Math.PI / 2);
  assert.ok(Math.abs(s2.y - LEAD_AHEAD) < 1e-9 && Math.abs(s2.x + LEAD_SIDE) < 1e-9);
  const s = steerTo({ x: 10, y: 0 }, at, 0.2);
  assert.ok(s.x < -0.99 && s.run, "far: towards the spot, running");
  const there = steerTo({ x: at.x + 0.1, y: at.y }, at, 0.2);
  assert.equal(there.x, 0);
  assert.equal(there.y, 0);
});

test("(plan 152) behind someone, a word in my language, plates, the dispatcher", () => {
  const b = behind({ x: 5, y: 5 }, 0, 0.5);
  assert.ok(Math.abs(b.x - 4.5) < 1e-9 && Math.abs(b.y - 5) < 1e-9);
  assert.equal(pick("by the Bakery\x1fperto da padaria", true), "perto da padaria");
  assert.equal(pick("by the Bakery\x1fperto da padaria", false), "by the Bakery");
  assert.equal(pick("Ana", true), "Ana");
  assert.equal(plateFor("car-7", "ANA·86"), "ANA·86");
  const p1 = plateFor("car-7");
  assert.match(p1, /^YTP·[A-Z0-9]{4}$/);
  assert.equal(plateFor("car-7"), p1, "the same car, the same plate");
  assert.notEqual(plateFor("car-8"), p1);
  const [en, pt] = dispatchLine("holdup", "by the Bakery\x1fperto da padaria", 3, "Bia");
  assert.match(en, /hold-up by the Bakery\. Suspect Bia, 3 stars\. 3 units responding\./);
  assert.match(pt, /assalto perto da padaria\. Suspeito Bia, 3 estrelas\. 3 viaturas a caminho\./);
});

test("a free back seat: the back first, the front passenger's last, none", () => {
  assert.equal(backSeat("me|||"), 3);
  assert.equal(backSeat("me||a|"), 3);
  assert.equal(backSeat("me||a|b"), 1);
  assert.equal(backSeat("me|c|a|b"), -1);
  assert.equal(backSeat("me|"), 1);
  assert.equal(backSeat("me"), -1);
});
