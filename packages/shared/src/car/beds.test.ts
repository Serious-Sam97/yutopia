import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bedHolds, bedSpace, modelBedOf, modelHolds } from "./beds.ts";
import { MODEL_BEDS } from "./beds-measured.ts";

test("the shared backs are the manifest's (one measure: beds.py writes both)", () => {
  const url = new URL("../../../../apps/client/public/life/cars/manifest.json", import.meta.url);
  const man = JSON.parse(readFileSync(url, "utf8")) as { cars: Record<string, { bed?: unknown }> };
  const fromManifest = Object.fromEntries(Object.entries(man.cars).flatMap(([v, e]) => (e.bed ? [[v, e.bed]] : [])));
  assert.deepEqual(MODEL_BEDS, fromManifest);
});

test("what fits is the model's back: no churns in a saloon's boot, parcels in a van, anything on a pickup", () => {
  assert.equal(modelHolds("sedan", "saloon-base", "milk"), 0, "a churn's taller than a saloon's boot");
  assert.equal(modelHolds("sedan", "saloon-base", "timber"), 0, "timber's longer than its boot");
  assert.ok(modelHolds("sedan", "saloon-base", "parcel") >= 4);
  assert.ok(modelHolds("van", "van-panel", "parcel") >= 20);
  assert.equal(modelHolds("pickup", "pickup-flatbed", "log"), Number.POSITIVE_INFINITY, "an open bed: over its sides");
  // (a lorry's back is its trailer's; a kind with none measured: no limit but its places)
  assert.equal(modelBedOf("lorry", "lorry"), MODEL_BEDS["lorry-trailer"]);
  assert.equal(modelHolds("scooter", "scooter", "bag"), Number.POSITIVE_INFINITY);
  // every measured back holds parcels, and the space is inside its walls
  for (const [v, m] of Object.entries(MODEL_BEDS)) {
    const sp = bedSpace(m);
    assert.ok(sp.x1 > sp.x0 && sp.w > 0 && sp.wall > 0, v);
    assert.ok(sp.zc - sp.w / 2 >= m.zl - 1e-6 && sp.zc + sp.w / 2 <= m.zr + 1e-6, v);
    assert.ok(bedHolds(sp, "parcel") > 0, `${v} holds a parcel`);
  }
});
