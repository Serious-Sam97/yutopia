import assert from "node:assert/strict";
import test from "node:test";
import { Group, Quaternion, Vector3 } from "three";
import { bedHolds, bedOf, CargoBed, maxBoxes, StillLoad } from "./transport-bed";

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

// ── plan 151 (docs/plan/151-transport-quality.md) ──

test("phase 0: the boxes drawn by tiers — a lorry's 40 parcels drawn (not 24), never past a shut back's roof", async () => {
  assert.equal(maxBoxes("van"), 24);
  assert.equal(maxBoxes("boxtruck"), 32);
  assert.equal(maxBoxes("lorry"), 44);
  const bed = new CargoBed("v1", "car1", "lorry", "parcel", 0, { spill: () => {}, knock: () => {} });
  await bed.start(physics);
  const root = new Group();
  bed.setCount(40, root);
  assert.equal(bed.count(), Math.min(40, bedHolds(bedOf("lorry"), "parcel")));
  assert.ok(bed.count() > 24, `${bed.count()}`);
  bed.dispose();
  // (hay in a van: as many as fit under its roof)
  assert.ok(bedHolds(bedOf("van"), "hay") < 24);
  assert.equal(bedHolds(bedOf("pickup"), "hay"), Number.POSITIVE_INFINITY);
});

test("cost: 20 boxes in a box truck's back, on the move, step well inside a frame", async () => {
  const bed = new CargoBed("v1", "car1", "boxtruck", "crate", 0, { spill: () => {}, knock: () => {} });
  await bed.start(physics);
  const root = new Group();
  bed.setCount(20, root);
  assert.equal(bed.count(), Math.min(20, bedHolds(bedOf("boxtruck"), "crate")));
  const q = new Quaternion();
  const v = new Vector3(10, 0, 0);
  for (let i = 0; i < 60; i++) bed.frame(1 / 60, q, v, root);
  const t = performance.now();
  for (let i = 0; i < 600; i++) {
    v.z = Math.sin(i / 40) * 3;
    bed.frame(1 / 60, q, v, root);
  }
  const each = (performance.now() - t) / 600;
  const n = bed.count();
  bed.dispose();
  console.log(`bed frame with ${n} crates: ${each.toFixed(3)} ms`);
  assert.ok(each < 1.5, `${each.toFixed(3)} ms a frame`);
});

test("memcheck: 10 rounds of load, spill, dispose — nothing kept, the heap flat", async () => {
  const round = async () => {
    let spilled = 0;
    const bed = new CargoBed("v1", "car1", "pickup", "hay", 0, {
      spill: (n) => {
        spilled += n;
      },
      knock: () => {},
    });
    await bed.start(physics);
    const root = new Group();
    bed.setCount(6, root);
    const q = new Quaternion();
    const v = new Vector3(12, 0, 0);
    for (let i = 0; i < 120; i++) {
      v.z -= 9 / 60;
      bed.frame(1 / 60, q, v, root);
    }
    bed.dispose();
    assert.equal(root.children.length, 0, "its group taken off the model");
    return spilled;
  };
  // (two to warm up: the wasm's heap grows once)
  await round();
  await round();
  const gc = (globalThis as { gc?: () => void }).gc;
  gc?.();
  const before = process.memoryUsage().heapUsed;
  let spilled = 0;
  for (let i = 0; i < 10; i++) spilled += await round();
  gc?.();
  const grew = (process.memoryUsage().heapUsed - before) / 1e6;
  console.log(`10 load/spill/dispose rounds: spilled ${spilled}, heap ${grew.toFixed(1)} MB`);
  assert.ok(spilled > 0, "the hard turns spilled");
  assert.ok(grew < 40, `heap grew ${grew.toFixed(1)} MB`);
});

test("F1a: a load seen still in another's van — one instanced draw, made again only on change", () => {
  const sl = new StillLoad("van", "parcel");
  const root = new Group();
  root.add(sl.group);
  sl.set(10, 0);
  assert.equal(sl.n, 10);
  assert.equal(sl.group.children.length, 1);
  const mesh = sl.group.children[0];
  sl.set(10, 0);
  assert.equal(sl.group.children[0], mesh, "the same count: kept");
  sl.set(30, 0);
  assert.equal(sl.n, Math.min(24, bedHolds(bedOf("van"), "parcel")));
  sl.set(0, 0);
  assert.equal(sl.group.children.length, 0);
  sl.dispose();
  assert.equal(root.children.length, 0);
});

// (plan 159 F1) every model's back, as measured on it: each box laid between its walls, off what stands in from its
// sides, under its roof — none through the flatbed's headboard (the user's still, 2026-12-03)
test("each model's boxes are laid inside its own walls", async () => {
  const { readFileSync } = await import("node:fs");
  const { CARGO, carries, placesOf } = await import("@yutopia/shared/transport");
  const { bedSlot, bedFromModel } = await import("./transport-bed");
  const man = JSON.parse(readFileSync(new URL("../../public/life/cars/manifest.json", import.meta.url), "utf8")) as {
    cars: Record<string, { kind: string; bed?: import("./transport-bed").ModelBed | null }>;
  };
  let models = 0;
  for (const [vid, e] of Object.entries(man.cars)) {
    if (!e.bed) continue;
    models++;
    const kind = e.kind === "lorry-trailer" ? "lorry" : e.kind;
    const b = bedFromModel(e.bed);
    assert.ok(b.x1 - b.x0 > 0.3 && b.w > 0.3, `${vid}: a back ${b.x1 - b.x0} × ${b.w}`);
    for (const c of Object.keys(CARGO) as (keyof typeof CARGO)[]) {
      if (!carries(kind, c)) continue;
      const n = Math.min(maxBoxes(kind), bedHolds(b, c), Math.floor(placesOf(kind) / CARGO[c].size) || 1);
      for (let i = 0; i < n; i++) {
        const { x, y, z, half } = bedSlot(b, c, i);
        const at = `${vid} ${c} #${i}`;
        const longer = b.open && half[0] * 2 > b.x1 - b.x0 - 0.04;
        assert.ok(x + half[0] <= b.x1 + 1e-6, `${at}: through its front ${x + half[0]} > ${b.x1}`);
        if (!longer) assert.ok(x - half[0] >= b.x0 - 1e-6, `${at}: through its tail`);
        assert.ok(
          z - half[2] >= b.zc - b.w / 2 - 1e-6 && z + half[2] <= b.zc + b.w / 2 + 1e-6,
          `${at}: through a side`,
        );
        assert.ok(y - half[1] >= b.floor, `${at}: under its floor`);
        if (!b.open) assert.ok(y + half[1] <= b.floor + b.wall + 1e-6, `${at}: through its roof`);
        for (const [x0, , z0, x1, y1, z1] of e.bed.blocks)
          assert.ok(
            x + half[0] <= x0 || x - half[0] >= x1 || z + half[2] <= z0 || z - half[2] >= z1 || y - half[1] >= y1,
            `${at}: in a wheel tub`,
          );
      }
    }
  }
  assert.ok(models >= 15, `measured backs: ${models}`);
  // (the flatbed's headboard: its front row behind it)
  const fb = bedFromModel(man.cars["pickup-flatbed"].bed as import("./transport-bed").ModelBed);
  assert.ok(bedSlot(fb, "parcel", 0).x + 0.15 <= fb.x1 && fb.x1 < -1.1, `flatbed's front ${fb.x1}`);
});

test("a measured bed's Jolt walls hold its boxes: settled, none spilled or through", async () => {
  const { readFileSync } = await import("node:fs");
  const man = JSON.parse(readFileSync(new URL("../../public/life/cars/manifest.json", import.meta.url), "utf8")) as {
    cars: Record<string, { bed?: import("./transport-bed").ModelBed | null }>;
  };
  for (const vid of ["pickup-flatbed", "pickup-single", "van-panel"]) {
    let spilled = 0;
    const kind = vid.split("-")[0];
    const bed = new CargoBed(
      "v1",
      "car1",
      kind,
      "parcel",
      0,
      {
        spill: (n) => {
          spilled += n;
        },
        knock: () => {},
      },
      man.cars[vid].bed,
    );
    await bed.start(physics);
    const root = new Group();
    bed.setCount(8, root);
    assert.equal(bed.count(), 8, vid);
    const q = new Quaternion();
    const v = new Vector3(0, 0, 0);
    for (let i = 0; i < 180; i++) bed.frame(1 / 60, q, v, root);
    assert.equal(spilled, 0, `${vid}: spilled ${spilled}`);
    assert.equal(bed.count(), 8, vid);
    const b = bedOf(kind, man.cars[vid].bed);
    const g = root.children[0];
    for (const h of g.children) {
      const p = h.position;
      assert.ok(
        p.x < b.x1 && p.x > b.x0 && p.z > b.zl && p.z < b.zr,
        `${vid}: a box at ${p.x.toFixed(2)},${p.z.toFixed(2)}`,
      );
      assert.ok(p.y > b.floor && p.y < b.floor + 0.4, `${vid}: a box at height ${p.y.toFixed(2)}`);
    }
    bed.dispose();
  }
});
