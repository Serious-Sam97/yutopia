import assert from "node:assert/strict";
import test from "node:test";
import { STATION } from "@yutopia/shared/grounds";
import { LEAD_GAP, packLaw } from "@yutopia/shared/law";
import { ago, backSeat, clock, lawBits, leadSpot, STATION_AT, starsText, steerTo } from "./law-math";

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

test("led: LEAD_GAP behind the officer, walked to, still once there", () => {
  const at = leadSpot({ x: 10, y: 0 }, { x: 0, y: 0 });
  assert.ok(Math.abs(at.x - LEAD_GAP) < 1e-9 && at.y === 0);
  const s = steerTo({ x: 10, y: 0 }, at, 0.2);
  assert.ok(s.x < -0.99 && Math.abs(s.y) < 1e-9 && s.run, "far: towards them, running");
  const near = steerTo({ x: LEAD_GAP + 0.5, y: 0 }, at, 0.2);
  assert.ok(near.x < 0 && near.x > -1 && !near.run, "near: eased, walking");
  const there = steerTo({ x: LEAD_GAP + 0.1, y: 0 }, at, 0.2);
  assert.equal(there.x, 0);
  assert.equal(there.y, 0);
});

test("a free back seat: the back first, the front passenger's last, none", () => {
  assert.equal(backSeat("me|||"), 3);
  assert.equal(backSeat("me||a|"), 3);
  assert.equal(backSeat("me||a|b"), 1);
  assert.equal(backSeat("me|c|a|b"), -1);
  assert.equal(backSeat("me|"), 1);
  assert.equal(backSeat("me"), -1);
});
