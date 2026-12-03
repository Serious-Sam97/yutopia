import assert from "node:assert/strict";
import test from "node:test";
import { FALL_MS, LIE_MS, TOOLS } from "@yutopia/shared/builder";
import { BLOW_AT, fallAngle, fallLook, swingPose } from "./builder-poses";

// (plan 148) the builder's moves as drawn.

test("a swing's pose: at rest at both ends, the blow ahead", () => {
  for (const t of TOOLS) {
    assert.deepEqual(swingPose(t, 0), swingPose(t, null));
    assert.deepEqual(swingPose(t, 1), swingPose(t, null));
    const blow = swingPose(t, BLOW_AT);
    assert.ok(blow.grip[2] > 0.3, `${t}: the blow lands ahead`);
    assert.ok(Math.abs(Math.hypot(...blow.dir) - 1) < 1e-9);
  }
  assert.ok(swingPose("sledge", 0.4).grip[1] > 0, "the sledge goes up over the head");
  // (plan 154: the axe's a diagonal — from above the shoulder down into the trunk)
  assert.ok(swingPose("axe", 0.4).grip[1] > 0 && swingPose("axe", BLOW_AT).grip[1] < -0.2);
});

test("a felled tree falls, bounces and lies; then fades", () => {
  assert.equal(fallAngle(0), 0);
  assert.ok(fallAngle(FALL_MS * 0.4) < fallAngle(FALL_MS * 0.7));
  assert.ok(Math.abs(fallAngle(FALL_MS * 0.82) - Math.PI / 2) < 1e-9);
  assert.ok(fallAngle(FALL_MS * 0.9) < Math.PI / 2);
  assert.equal(fallAngle(FALL_MS + 10), Math.PI / 2);
  assert.equal(fallLook(FALL_MS + LIE_MS - 1).fade, 1);
  assert.ok(fallLook(FALL_MS + LIE_MS + 300).fade < 1);
  assert.ok(fallLook(FALL_MS + LIE_MS + 700).done);
});

test("(plan 154 F2a) a fall comes to rest where the land or what's in its way has it, and its crown shakes", () => {
  const rest = 1.2;
  assert.ok(Math.abs(fallAngle(FALL_MS * 0.82, rest) - rest) < 1e-9);
  assert.equal(fallAngle(FALL_MS + 10, rest), rest);
  assert.ok(fallAngle(FALL_MS * 0.9, rest) < rest, "a bounce off it");
  assert.ok(fallAngle(FALL_MS * 0.1) > 0 && fallAngle(FALL_MS * 0.1) < 0.1, "the hinge holds a moment");
  assert.ok(Math.abs(fallLook(FALL_MS * 0.1).shake) > 0 || Math.abs(fallLook(FALL_MS * 0.05).shake) > 0);
  assert.ok(Math.abs(fallLook(FALL_MS * 0.9).shake) > 0, "the crown shakes on landing");
  assert.equal(fallLook(FALL_MS * 2).shake, 0);
});
