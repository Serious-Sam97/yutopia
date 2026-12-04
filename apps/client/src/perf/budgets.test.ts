import assert from "node:assert/strict";
import { test } from "node:test";
import { ASSET_BUDGETS, assetBreaks, assetKind, BUDGETS, check, glbStats, said } from "./budgets";

test("the frame budget: a measure over or under its limits breaks, one within passes", () => {
  const good = {
    fps: 60,
    mainMs: 6,
    mainP95: 9,
    gpuMs: 10,
    over50: 0,
    draws: 500,
    objects: 4000,
    programs: 200,
    newPrograms: 0,
    heapMB: 700,
  };
  assert.deepEqual(check(good, BUDGETS.high), []);
  const bad = { ...good, fps: 31, draws: 1450, newPrograms: 3 };
  const b = check(bad, BUDGETS.high);
  assert.deepEqual(b.map(said).sort(), ["draws 1450 > 600", "fps 31 < 58", "newPrograms 3 > 0"]);
  // (what wasn't measured isn't a break)
  assert.deepEqual(check({ fps: 60 }, BUDGETS.high), []);
  // (120 asks more of the same frame)
  assert.ok(check(good, BUDGETS.medium120).some((x) => x.key === "fps"));
});

test("an asset's kind by where it is, a served URL or a path under public/", () => {
  assert.equal(assetKind("life/wear-man-bs/shoes-boots.glb"), "shoes");
  assert.equal(assetKind("/a/24e20d64e9/life/wear-woman-bs/hair-curly.glb"), "hair");
  assert.equal(assetKind("http://localhost:3109/a/x/life/wear-man-bs/top-jacket.glb?v=1"), "garment");
  assert.equal(assetKind("life/person-man-bs.glb"), "body");
  assert.equal(assetKind("life/cars/saloon-base.glb"), "car");
  assert.equal(assetKind("life/furn/wardrobes.glb"), "kit");
  // (a dev page's mock, the old look's, not a GLB: none)
  assert.equal(assetKind("life/p131/bs-gtav-man.glb"), null);
  assert.equal(assetKind("life/wear-man/hair-afro.glb"), null);
  assert.equal(assetKind("life/hair/strands-curly.ktx2"), null);
});

test("a GLB's numbers from its JSON, and what's over its kind's budget", () => {
  const json = {
    meshes: [
      { primitives: [{ indices: 0, attributes: { POSITION: 1 }, targets: [{}, {}] }] },
      { primitives: [{ attributes: { POSITION: 2 } }] },
    ],
    accessors: [{ count: 3000 * 3 }, { count: 2000 }, { count: 600 }],
    materials: [{}, {}],
  };
  const s = glbStats(json, 1048576 * 0.25);
  assert.deepEqual(s, { tris: 3200, mats: 2, morphs: 2, prims: 2, mb: 0.25 });
  assert.deepEqual(assetBreaks(s, "shoes"), []);
  assert.deepEqual(assetBreaks({ ...s, tris: 23092, mats: 5 }, "shoes"), ["tris 23092 > 4000", "mats 5 > 4"]);
  // (F7 a's numbers)
  assert.equal(ASSET_BUDGETS.shoes.tris, 4000);
  assert.equal(ASSET_BUDGETS.car.mats, 8);
});
