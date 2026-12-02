import assert from "node:assert/strict";
import test from "node:test";
import { Group, Quaternion, Vector3 } from "three";
import { CargoBed } from "./transport-bed";

// (plan 145 F2a) the load's boxes in a vehicle's back on Jolt: a hard turn throws them over an open pickup's side
// (spilled) and slams them into a van's wall (knocked) — a gentle drive does neither.

const physics = () => import("@yutopia/shared/physics");

async function drive(
  kind: string,
  o: { side: number; secs: number; crest?: number; stop?: boolean; cargo?: "parcel" | "hay" },
) {
  const out = { spilled: 0, knocks: 0 };
  const bed = new CargoBed("v1", "car1", kind, o.cargo ?? "parcel", 0.7, {
    spill: (n) => {
      out.spilled += n;
    },
    knock: () => {
      out.knocks++;
    },
  });
  await bed.start(physics);
  const root = new Group();
  bed.setCount(6, root);
  assert.equal(bed.count(), 6);
  const q = new Quaternion();
  const v = new Vector3(12, 0, 0);
  // (settle, then turning — pushed toward +z at `side` m/s² —, over a crest a moment: falling faster than gravity)
  for (let i = 0; i < 60; i++) bed.frame(1 / 60, q, v, root);
  for (let i = 0; i < o.secs * 60; i++) {
    v.z -= o.side / 60;
    if (o.crest && i >= 30 && i < 30 + o.crest * 60) v.y -= 13 / 60;
    else if (v.y < 0) v.y = Math.min(0, v.y + 40 / 60);
    bed.frame(1 / 60, q, v, root);
  }
  // (a hard stop: all of it gone in a tenth of a second)
  if (o.stop)
    for (let i = 0; i < 6; i++) {
      v.multiplyScalar(0.4);
      bed.frame(1 / 60, q, v, root);
    }
  for (let i = 0; i < 60; i++) bed.frame(1 / 60, q, v, root);
  const left = bed.count();
  bed.dispose();
  return { ...out, left };
}

test("a gentle drive: nothing spills, nothing knocked", async () => {
  const r = await drive("pickup", { side: 1.5, secs: 2 });
  assert.equal(r.spilled, 0);
  assert.equal(r.left, 6);
});

test("a hard turn: hay stacked over an open pickup's sides goes over them; parcels below them stay", async () => {
  const low = await drive("pickup", { side: 9, secs: 2 });
  assert.equal(low.spilled, 0);
  const r = await drive("pickup", { side: 9, secs: 2, cargo: "hay" });
  assert.ok(r.spilled > 0, `spilled ${r.spilled}`);
  assert.equal(r.left + r.spilled, 6);
});

test("the same in a shut van, then a hard stop: kept in, knocked against its walls", async () => {
  const r = await drive("van", { side: 9, secs: 2, crest: 0.5, stop: true });
  assert.equal(r.spilled, 0);
  assert.equal(r.left, 6);
  assert.ok(r.knocks > 0, `knocks ${r.knocks}`);
});

test("cost: a full van (24 boxes) on the move steps well inside a frame", async () => {
  const bed = new CargoBed("v1", "car1", "van", "parcel", 0.7, { spill: () => {}, knock: () => {} });
  await bed.start(physics);
  const root = new Group();
  bed.setCount(24, root);
  const q = new Quaternion();
  const v = new Vector3(12, 0, 0);
  for (let i = 0; i < 60; i++) bed.frame(1 / 60, q, v, root);
  const t = performance.now();
  for (let i = 0; i < 600; i++) {
    v.z = Math.sin(i / 40) * 3;
    bed.frame(1 / 60, q, v, root);
  }
  const each = (performance.now() - t) / 600;
  bed.dispose();
  console.log(`bed frame with ${24} boxes: ${each.toFixed(3)} ms`);
  assert.ok(each < 1.5, `${each.toFixed(3)} ms a frame`);
});

test("drawn where they ride: a van's boxes behind its cab in the world (the model's nose is −x)", async () => {
  const bed = new CargoBed("v1", "car1", "van", "parcel", 0.7, { spill: () => {}, knock: () => {} });
  await bed.start(physics);
  // (a model as cars.ts places one heading +x: the body's quaternion × FLIP)
  const root = new Group();
  root.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
  bed.setCount(6, root);
  const q = new Quaternion();
  const v = new Vector3(0, 0, 0);
  for (let i = 0; i < 30; i++) bed.frame(1 / 60, q, v, root);
  root.updateWorldMatrix(true, true);
  const xs: number[] = [];
  root.traverse((o) => {
    if (o.parent?.name === "cargo-bed") xs.push(o.getWorldPosition(new Vector3()).x);
  });
  bed.dispose();
  assert.equal(xs.length, 6);
  assert.ok(Math.max(...xs) < 0, `behind the middle: ${xs.map((x) => x.toFixed(2)).join(", ")}`);
});

test("a lorry: the load in its trailer's box, kept through a hard stop", async () => {
  const r = await drive("lorry", { side: 3, secs: 1, stop: true });
  assert.equal(r.spilled, 0);
  assert.equal(r.left, 6);
});
