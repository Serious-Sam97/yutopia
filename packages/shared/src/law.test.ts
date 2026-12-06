import assert from "node:assert/strict";
import test from "node:test";
import { inSight, SIGHT } from "./law.ts";

test("(plan 169 phase 2) sight: a cone ahead by the hour, a beam's reach at night, heard all round up close", () => {
  const o = { x: 0, y: 0, yaw: 0 };
  // ahead, by day: to 55 m; at night: 30 m — 55 again down a torch's beam
  assert.equal(inSight(o, { x: 50, y: 0 }, 0), true);
  assert.equal(inSight(o, { x: 60, y: 0 }, 0), false);
  assert.equal(inSight(o, { x: 40, y: 0 }, 1), false);
  assert.equal(inSight(o, { x: 28, y: 0 }, 1), true);
  assert.equal(inSight(o, { x: 50, y: 0 }, 1, true), true);
  // (the beam is narrow: off to its side at night, the night's reach)
  const off = (deg: number, d: number) => ({
    x: Math.cos((deg * Math.PI) / 180) * d,
    y: Math.sin((deg * Math.PI) / 180) * d,
  });
  assert.equal(inSight(o, off(40, 50), 1, true), false);
  assert.equal(inSight(o, off(40, 28), 1, true), true);
  // the cone: 70° to a side is in, 80° out, behind out — but within 12 m all round, heard
  assert.equal(inSight(o, off(65, 30), 0), true);
  assert.equal(inSight(o, off(80, 30), 0), false);
  assert.equal(inSight(o, { x: -30, y: 0 }, 0), false);
  assert.equal(inSight(o, { x: -(SIGHT.near - 1), y: 0 }, 1), true);
  // (turned round, they're ahead)
  assert.equal(inSight({ ...o, yaw: Math.PI }, { x: -30, y: 0 }, 0), true);
});
