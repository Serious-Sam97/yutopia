import assert from "node:assert/strict";
import { test } from "node:test";
import { bayFault, bayFor } from "./dock-sites.ts";
import { BAY, BAY_BUMP, bayGrade, bayPoint, bayPose, bayRect, inBay, inBayFrame } from "./docks.ts";
import { BUILDINGS, DEPOTS } from "./grounds.ts";
import { DOCKS } from "./transport.ts";

test("every dock's building has a bay: off every way, on no other building, on dry ground", () => {
  for (const d of DOCKS) {
    const b = BUILDINGS.find((q) => q.key === d.building);
    assert.ok(b, d.building);
    const bay = bayFor(b);
    assert.ok(bay, `${d.building} has a bay`);
    if (!DEPOTS.some((k) => k.key === b.key)) assert.equal(bayFault(b, bay), null, d.building);
    // (on the wall, heading out of it)
    const out = bayPoint(bay, 1);
    assert.ok(out.x < b.x0 || out.x > b.x1 || out.z < b.z0 || out.z > b.z1, `${d.building}: out of its walls`);
    const r = bayRect(bay);
    assert.ok(Math.abs((r.x1 - r.x0) * (r.z1 - r.z0) - BAY.w * BAY.l) < 1e-6);
    assert.equal(bayFor(b), bay, "found once");
  }
});

test("a depot's bay is at its big door", () => {
  const k = DEPOTS[0];
  const b = BUILDINGS.find((q) => q.key === k.key);
  assert.ok(b);
  const bay = bayFor(b);
  assert.ok(bay);
  assert.ok(Math.hypot(bay.x - k.x, bay.z - k.z) < 12, "by the depot's own place");
});

test("a bay's frame, there and back", () => {
  const bay = { x: 10, z: -4, a: Math.PI / 2 };
  const p = bayPoint(bay, 3, 1);
  const q = inBayFrame(bay, p.x, p.z);
  assert.ok(Math.abs(q.along - 3) < 1e-9 && Math.abs(q.across - 1) < 1e-9);
  assert.ok(Math.abs(p.z - -1) < 1e-9, "along its heading");
});

test("backed in: straight and close is in the bay and graded high; crooked, wide or far isn't", () => {
  const bay = { x: 0, z: 0, a: 0 };
  const good = bayPose(bay, { x: BAY_BUMP + 0.2, z: 0.05 }, 0.02, 7);
  assert.ok(inBay(good, 2.4));
  assert.ok(bayGrade(good, 2.4) > 0.95);
  assert.ok(bayGrade(good, 2.4, 2) < bayGrade(good, 2.4), "a pull forward costs");
  const crooked = bayPose(bay, { x: 0.5, z: 0 }, 0.3, 7);
  assert.ok(!inBay(crooked, 2.4));
  const wide = bayPose(bay, { x: 0.5, z: 1.2 }, 0, 7);
  assert.ok(!inBay(wide, 2.4));
  const far = bayPose(bay, { x: 3, z: 0 }, 0, 7);
  assert.ok(!inBay(far, 2.4));
  const nose = bayPose(bay, { x: 0.5, z: 0 }, Math.PI, 7);
  assert.ok(!inBay(nose, 2.4), "nose in isn't backed in");
  const soso = bayPose(bay, { x: BAY_BUMP + 0.7, z: 0.3 }, 0.05, 7);
  assert.ok(inBay(soso, 2.4));
  assert.ok(bayGrade(soso, 2.4) < 0.6 && bayGrade(soso, 2.4) >= 0);
});

test("the docking's pay: up to 15% of a cargo load by its grade, none for other kinds; a van backed into a bay is posed by its tail", async () => {
  const { payFor, dockPose, dockLetter } = await import("./transport.ts");
  const l = { kind: "cargo" as const, pay: 200, time: 60_000 };
  const none = payFor(l, { ms: 1000 });
  const best = payFor(l, { ms: 1000, dock: 1 });
  const half = payFor(l, { ms: 1000, dock: 0.5 });
  assert.equal(none.dock, 0);
  assert.equal(best.dock, 30);
  assert.equal(best.pay, none.pay + 30);
  assert.equal(half.dock, 15);
  assert.equal(payFor({ ...l, kind: "parcels" }, { ms: 1000, dock: 1 }).dock, 0);
  assert.deepEqual([dockLetter(0.9), dockLetter(0.7), dockLetter(0.4), dockLetter(0.1)], ["A", "B", "C", "D"]);
  // (a van straight in a bay heading +x, its tail 0.5 m off the wall)
  const { SPECS } = await import("./car/specs.ts");
  const bay = { x: 0, z: 0, a: 0 };
  const d = dockPose(bay, "van", 0.5 + SPECS.van.body.behind, 0, 0);
  assert.ok(Math.abs(d.pose.gap - (0.5 - BAY_BUMP)) < 1e-6 && d.pose.off < 1e-6 && d.pose.angle < 1e-6);
  assert.ok(inBay(d.pose, d.width));
});

test("pallets: a load of 8 places and up of a cargo that rides them; parcels and small loads stay loose", async () => {
  const { palletOf, palletsOf } = await import("./transport.ts");
  assert.equal(palletOf("crate", 3), 0, "6 places: loose");
  assert.equal(palletOf("crate", 4), 4);
  assert.equal(palletsOf("crate", 9), 3);
  assert.equal(palletsOf("milk", 15), 3);
  assert.equal(palletOf("parcel", 40), 0);
  assert.equal(palletsOf(null, 3), 0);
});

test("(plan 168 phase 3) the dock hands' hours: 6 to 20 — none at night", async () => {
  const { dockHandIn, DOCK_HAND_HOURS } = await import("./transport.ts");
  assert.deepEqual([...DOCK_HAND_HOURS], [6, 20]);
  for (const [h, on] of [
    [5.9, false],
    [6, true],
    [12, true],
    [19.99, true],
    [20, false],
    [23.5, false],
    [0, false],
  ] as const)
    assert.equal(dockHandIn(h), on, `${h} h`);
  assert.ok(dockHandIn(3, [0, 24]));
});
