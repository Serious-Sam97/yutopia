import assert from "node:assert/strict";
import test from "node:test";
import { MATERIALS, TOOLS } from "@yutopia/shared/builder";
import { hasModel, itemModel } from "./items3d";

// (plan 154) every builder's item lying on the snow has its own model — not the grey stand-in cube.
test("the builder's items have models", () => {
  for (const id of [...MATERIALS, ...TOOLS]) {
    assert.ok(hasModel(id), `${id} has a model`);
    const g = itemModel(id);
    g.computeBoundingBox();
    const b = g.boundingBox;
    assert.ok(b && b.max.x - b.min.x > 0.2, `${id} is bigger than the stand-in`);
  }
  assert.ok(hasModel("load:log") && hasModel("load:timber"));
});

// (plan 151 phase 0) a set-down pile of n loads drawn as n boxes (up to PILE_MAX), not one; bread and pizza their own
test("a dropped pile drawn by how many lie there", () => {
  const verts = (n: number) => itemModel("load:parcel", n).getAttribute("position").count;
  assert.equal(verts(3), verts(1) * 3);
  assert.equal(verts(8), verts(1) * 8);
  assert.equal(verts(40), verts(8), "PILE_MAX drawn");
  assert.ok(hasModel("bread") && hasModel("pizza"));
});
