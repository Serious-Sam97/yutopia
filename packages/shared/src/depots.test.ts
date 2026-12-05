import assert from "node:assert/strict";
import { test } from "node:test";
import { DEPOT_BAYS, DEPOT_FLEET, homesOf, vehicleSteps } from "./car/homes.ts";
import { DEPOT_FACES, depotFleetId, depotKit, TOWN_DEPOT } from "./depots.ts";
import { applyEdits, BUILDINGS, checkEdits, DEPOT, DEPOTS, depotFault } from "./grounds.ts";
import { type GroundsEdits, NO_EDITS } from "./grounds-edits.ts";
import { jobPlacesOf } from "./jobs.ts";

// (docs/plan/156-depots-and-job-offer.md) Depots as God mode's kits.

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

test("(plan 156) the town depot's kit is plan 145's numbers, exactly", () => {
  assert.deepEqual([DEPOT.x0, DEPOT.z0, DEPOT.x1, DEPOT.z1], [296, -446, 318, -432]);
  assert.deepEqual(DEPOT.yard, { x0: 290, z0: -431, x1: 324, z1: -417 });
  assert.ok(near(DEPOT.window.x, 302.85) && near(DEPOT.window.z, -429.25));
  // (the bays as plan 145 laid them: nosed in to the shed, the lorry along the yard's far side; plan 158: the box
  // truck's centre 1.15 further out, its bonnet ahead of its cab)
  const was = [
    [292.0, -428.4],
    [295.2, -428.4],
    [298.4, -428.04],
    [316.0, -426.15],
    [302.6, -419.3],
    [309.6, -429.48],
    [310.9, -429.48],
    // (plan 168 phase 3: the forklift, past the scooters)
    [312.2, -428.0],
  ];
  DEPOT_BAYS.forEach((b, i) => {
    assert.ok(near(b.x, was[i][0]) && near(b.z, was[i][1]), `bay ${i}: ${b.x},${b.z}`);
  });
  assert.equal(DEPOT_BAYS[4].a, 0);
  assert.ok(near(DEPOT_BAYS[0].a, -Math.PI / 2));
  const shed = BUILDINGS.find((b) => b.key === "depot");
  assert.ok(shed && shed.x0 === 296 && shed.z1 === -432 && shed.face === "s" && shed.enter);
});

test("(plan 156) a turned kit: its yard on its door's side, its window by the door, bays inside the yard", () => {
  for (const face of DEPOT_FACES) {
    const k = depotKit({ key: "god-depot-1", x: 100, z: 200, face });
    const out = { s: [0, 1], n: [0, -1], e: [1, 0], w: [-1, 0] }[face];
    const yx = (k.yard.x0 + k.yard.x1) / 2 - k.x;
    const yz = (k.yard.z0 + k.yard.z1) / 2 - k.z;
    assert.ok(yx * out[0] + yz * out[1] > 10, `${face}: the yard out of the door`);
    // (the shed 22 along its front, 14 deep)
    const along = out[0] ? k.z1 - k.z0 : k.x1 - k.x0;
    assert.equal(along, 22, face);
    const wOut = (k.window.x - k.x) * out[0] + (k.window.z - k.z) * out[1];
    assert.ok(near(wOut, 9.75), `${face}: the window before the annex's hatch`);
    for (const b of k.bays)
      assert.ok(b.x > k.yard.x0 && b.x < k.yard.x1 && b.z > k.yard.z0 && b.z < k.yard.z1, `${face}: a bay in the yard`);
    // (nosed in: toward the shed)
    const nose = [Math.cos(k.bays[0].a), Math.sin(k.bays[0].a)];
    assert.ok(nose[0] * out[0] + nose[1] * out[1] < -0.99, `${face}: nosed in`);
  }
});

test("(plan 156) the fleets: the town's moves with its depot (same ids), God mode's own after, gone with it", () => {
  const plain = homesOf(null);
  // (plan 168 phase 3: the docks' forklifts are Transport's too — `dock-fork-<building>` — not a depot's fleet)
  const fleet = (h: { role?: string; id: string }) => h.role === "depot" && !h.id.startsWith("dock-fork-");
  assert.equal(plain.filter(fleet).length, DEPOT_FLEET.length);
  const moved: GroundsEdits = { rev: 1, depots: { change: { depot: { x: 307, z: -439, face: "e" } } } };
  const m = homesOf(moved).filter(fleet);
  assert.deepEqual(
    m.map((h) => h.id),
    DEPOT_FLEET.map((_, i) => depotFleetId("depot", i)),
  );
  assert.ok(
    m.every((h, i) => h.x !== DEPOT_BAYS[i].x || h.z !== DEPOT_BAYS[i].z),
    "moved with it",
  );
  const added: GroundsEdits = { rev: 1, depots: { add: [{ key: "god-depot-1", x: 0, z: -900, face: "n" }] } };
  const a = homesOf(added).filter(fleet);
  assert.equal(a.length, DEPOT_FLEET.length * 2);
  assert.ok(a.some((h) => h.id === "god-depot-1-fleet-0"));
  // (the steps God mode's laying takes: the new fleet made; taken away again, gone)
  const made = vehicleSteps(NO_EDITS, added, () => new Map());
  assert.equal(made.filter((s) => s.id.startsWith("god-depot-1-fleet-")).length, DEPOT_FLEET.length);
  const gone = vehicleSteps(added, NO_EDITS, () => new Map());
  assert.ok(gone.filter((s) => "gone" in s).length === DEPOT_FLEET.length);
});

test("(plan 156 F2a) Transport hires at every depot's window", () => {
  const ks = [depotKit(TOWN_DEPOT), depotKit({ key: "god-depot-1", x: 0, z: -900, face: "w" })];
  const ps = jobPlacesOf("transport", ks);
  assert.equal(ps.length, 2);
  assert.ok(near(ps[1].x, ks[1].window.x) && near(ps[1].y, ks[1].window.z));
  assert.equal(jobPlacesOf("police", ks).length, 1);
});

test("(plan 156) God mode lays a depot: its shed a building, its ground kept; publishing checks where it is", () => {
  // (where it is now: fine — the town's own, unmoved)
  assert.equal(depotFault(DEPOT, BUILDINGS, DEPOTS), null);
  // (on Main Street's buildings: refused)
  const onTown = depotKit({ key: "god-depot-1", x: 440, z: -425, face: "s" });
  assert.ok(depotFault(onTown, BUILDINGS, DEPOTS));
  const bad: GroundsEdits = { rev: 1, depots: { add: [{ key: "god-depot-1", x: 440, z: -425, face: "s" }] } };
  assert.ok(checkEdits(bad).some((l) => l.includes("god-depot-1") || l.includes("Depot")));
  const noKey: GroundsEdits = { rev: 1, depots: { add: [{ key: "depot2", x: 0, z: -900, face: "s" }] } };
  assert.ok(checkEdits(noKey).some((l) => l.includes("depot2")));
  const takeTown: GroundsEdits = { rev: 1, depots: { remove: ["depot"] } };
  assert.ok(checkEdits(takeTown).some((l) => l.includes("never taken away")));
  // (laid: the town depot moved — its shed with it, its old ground free, its new kept)
  const moved: GroundsEdits = { rev: 1, depots: { change: { depot: { x: 307, z: -439, face: "e" } } } };
  try {
    applyEdits(moved);
    assert.equal(DEPOTS[0].face, "e");
    const shed = BUILDINGS.find((b) => b.key === "depot");
    assert.ok(shed && shed.face === "e" && shed.x1 - shed.x0 === 14);
  } finally {
    applyEdits(NO_EDITS);
  }
  assert.equal(DEPOTS[0].face, "s");
});
