import assert from "node:assert/strict";
import test from "node:test";
import * as C from "@yutopia/shared/crime";
import {
  BAG_REACH,
  bagShare,
  CAR_COLOUR_NAMES,
  CHOP_AT,
  CHOP_INSIDE,
  CONTACT_AT,
  CONTACT_ID,
  FENCE_AT,
  FENCE_CUT,
  FENCE_ID,
  FENCE_REACH,
  fenceClean,
  KIND_NAMES,
  ORDER_RANK,
  orderName,
  orderWhere,
  PICK,
  PICK_BUSY,
  sackFill,
  sackSlow,
  TAKE_MS,
  TAKE_REACH,
  takeTarget,
  wireNeeded,
} from "./crime-math";

// (plan 147) the criminal's sums on my side.

test("the copies agree with shared crime.ts (and grounds.ts CHOP_SHOP)", () => {
  assert.equal(CONTACT_AT.key, C.CONTACT.key);
  assert.equal(CONTACT_AT.storey, C.CONTACT.storey);
  assert.equal(CONTACT_AT.x, C.CONTACT.x);
  assert.equal(CONTACT_AT.y, C.CONTACT.y);
  assert.equal(CONTACT_AT.name, C.CONTACT.name);
  assert.ok(Math.abs(FENCE_AT.x - C.FENCE.x) < 1e-9 && Math.abs(FENCE_AT.y - C.FENCE.y) < 1e-9, "the fence");
  assert.equal(FENCE_AT.name, C.FENCE.name);
  assert.equal(FENCE_REACH, C.FENCE_REACH);
  assert.deepEqual(CHOP_AT.door, C.CHOP_SHOP.door);
  assert.deepEqual(CHOP_AT.yard, C.CHOP_SHOP.yard);
  assert.equal(CONTACT_ID, C.CONTACT_ID);
  assert.equal(FENCE_ID, C.FENCE_ID);
  assert.equal(TAKE_REACH, C.TAKE_REACH);
  assert.equal(BAG_REACH, C.BAG_REACH);
  assert.equal(TAKE_MS, C.TAKE_MS);
  assert.deepEqual(CHOP_INSIDE, C.CHOP_INSIDE);
  assert.equal(PICK_BUSY, C.PICK_BUSY);
  assert.equal(ORDER_RANK, C.ORDER_RANK);
  assert.equal(FENCE_CUT, C.FENCE_CUT);
  assert.deepEqual(PICK, C.PICK);
  assert.deepEqual(CAR_COLOUR_NAMES, C.CAR_COLOUR_NAMES);
  assert.deepEqual(KIND_NAMES, C.KIND_NAMES);
  assert.ok(C.inChopYard((CHOP_AT.yard.x0 + CHOP_AT.yard.x1) / 2, (CHOP_AT.yard.z0 + CHOP_AT.yard.z1) / 2));
});

test("an order's name, the fence's cut, the lockpick by rank", () => {
  assert.equal(orderName({ kind: "sedan", colour: 1 }, false), "maroon sedan");
  assert.equal(orderName({ kind: "offroad", colour: 4 }, true), "SUV preto");
  assert.equal(orderName({ kind: "boat", colour: 99 }, false), "boat");
  assert.equal(fenceClean(100), 85);
  assert.equal(fenceClean(333.7), Math.round(333 * 0.85));
});

test("a car to hotwire: picked, not wired yet", () => {
  const self = { picked: ["car:a", "car:b"], wired: ["car:b"] };
  assert.ok(wireNeeded(self, "car:a"));
  assert.ok(!wireNeeded(self, "car:b"));
  assert.ok(!wireNeeded(self, "car:c"));
  assert.ok(!wireNeeded(self, ""));
  assert.ok(!wireNeeded(null, "car:a"));
});

test("the bag's share", () => {
  assert.equal(bagShare({ n: 0, left: 400 }), 0);
  assert.equal(bagShare({ n: 100, left: 300 }), 0.25);
  assert.equal(bagShare({ n: 0, left: 0 }), 1);
});

test("whose cash: the nearest held up on my floor, not one just taken", () => {
  const me = { x: 0, y: 0, level: 0 };
  const npcs = [
    { id: "place:a", act: "hands", level: 0, x: 1.5, y: 0, name: "Ana" },
    { id: "place:b", act: "", level: 0, x: 0.5, y: 0, name: "Bo" },
    { id: "place:c", act: "hands", level: 3, x: 0.2, y: 0, name: "Cy" },
    { id: "cop:0", act: "hands", level: 0, x: 0.3, y: 0, name: "Reis" },
    { id: "place:d", act: "hands", level: 0, x: 3, y: 0, name: "Di" },
  ];
  const players = [
    { sid: "s1", level: 0, x: 1, y: 0, name: "Bia", held: false },
    { sid: "s2", level: 0, x: 1.8, y: 0, name: "Caio", held: true },
  ];
  assert.deepEqual(
    takeTarget(me, npcs, players, () => false),
    { npc: "place:a", name: "Ana" },
    "Bo's hands aren't up, Cy's another floor, the officer's no townsperson, Di's too far",
  );
  assert.deepEqual(
    takeTarget(me, npcs, players, (k) => k === "n:place:a"),
    { sid: "s2", name: "Caio" },
    "Ana taken just now: Caio, hands up",
  );
  assert.equal(
    takeTarget(me, npcs, players, (k) => k !== "p:s1"),
    null,
  );
});

test("(153) the sack grows with what's in it, and the order's place is named in my language", () => {
  assert.equal(sackFill(0), 0);
  assert.ok(sackFill(100) > 0 && sackFill(100) < sackFill(600));
  assert.equal(sackFill(5000), 1);
  for (const n of [0, 40, 300, 1499, 9000]) assert.equal(sackFill(n), C.sackFill(n));
  for (const n of [0, 40, 300, 1499, 9000])
    for (const rk of [1, 3, 4, 5]) assert.equal(sackSlow(n, rk), C.sackSlow(n, rk));
  assert.equal(sackSlow(5000, 4), 0.925);
  assert.equal(sackSlow(5000), 0.85);
  assert.equal(orderWhere({ where: "Market", x: 1, y: 2 }, false), "near the Market");
  assert.equal(orderWhere({ where: "Market", x: 1, y: 2 }, true), "perto de Market");
  assert.equal(orderWhere({ where: "", x: 1.4, y: 2.6 }, false), "1, 3");
});

test("the goods' names are shared's (plan 170 phase 19)", async () => {
  const { GOODS } = await import("@yutopia/shared/crime");
  const { GOOD_NAMES } = await import("./crime-math");
  assert.deepEqual(Object.keys(GOOD_NAMES).sort(), Object.keys(GOODS).sort());
  for (const k of Object.keys(GOODS)) assert.deepEqual([...GOOD_NAMES[k]], [...GOODS[k].name]);
});
