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
