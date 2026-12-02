import assert from "node:assert/strict";
import test from "node:test";
import { NO_BILL, wallBill } from "@yutopia/shared/builder";
import { msgBill } from "./costs";

// (plan 148 F2) what a build view message puts up, priced as the server will (shared builder.ts' bills)

test("a wall added is priced by its face; a door put in by its kind; a door moved, nothing", () => {
  const a: [number, number] = [0, 0];
  const b: [number, number] = [6, 0];
  assert.deepEqual(
    msgBill("struct:walls", { add: [{ a, b, front: "b", height: 3 }] }, null),
    wallBill({ a, b, height: 3, front: "b" }),
  );
  assert.deepEqual(msgBill("obj:put", { kind: "door", x: 0, y: 0, yaw: 0 }, null), { ...NO_BILL, planks: 4 });
  assert.deepEqual(msgBill("obj:put", { id: "o1", kind: "door", x: 0, y: 0, yaw: 0 }, null), NO_BILL);
  assert.deepEqual(msgBill("struct:walls", { remove: ["w1"] }, null), NO_BILL);
});

test("a floor's planks by its area, holes left out; grass, free", () => {
  const sq: [number, number][] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  assert.equal(msgBill("struct:slabs", { add: [{ outline: sq, top: "w" }] }, null).planks, 4);
  assert.equal(msgBill("struct:slabs", { add: [{ outline: sq, top: "g" }] }, null).planks, 0);
});
