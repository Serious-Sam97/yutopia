// Plan 164 phase 2: a person's casting pieces as one skinned geometry (chars/life-shadow.ts) — only the points their
// triangles use, each piece's triangles still on its own points, bones and weights kept.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BufferAttribute, BufferGeometry } from "three";
import { shadowGeometry } from "./life-shadow";

function piece(n: number, bone: number, x: number, quant = false): BufferGeometry {
  const g = new BufferGeometry();
  const pos = new Float32Array(n * 3);
  for (let v = 0; v < n; v++) pos.set([x, v, 0], v * 3);
  g.setAttribute("position", new BufferAttribute(pos, 3));
  const si = new Uint8Array(n * 4);
  for (let v = 0; v < n; v++) si.set([bone, bone + 1, 0, 0], v * 4);
  g.setAttribute("skinIndex", new BufferAttribute(si, 4));
  // (a file's weights: floats, or bytes that three reads as 0…1)
  const sw = quant ? new Uint8Array(n * 4) : new Float32Array(n * 4);
  for (let v = 0; v < n; v++) sw.set(quant ? [191, 64, 0, 0] : [0.75, 0.25, 0, 0], v * 4);
  g.setAttribute("skinWeight", new BufferAttribute(sw, 4, quant));
  return g;
}

test("two pieces: one geometry of the points their triangles use", () => {
  const a = piece(6, 3, 1);
  const b = piece(5, 7, 2, true);
  const g = shadowGeometry([
    { geometry: a, index: new BufferAttribute(new Uint16Array([0, 2, 4]), 1) },
    { geometry: b, index: null },
  ]);
  assert.ok(g);
  const pos = g.getAttribute("position");
  // a's three used points, b's first three (five points: one triangle and two left over, kept as points)
  assert.equal(pos.count, 3 + 5);
  const idx = g.getIndex();
  assert.ok(idx);
  assert.equal(idx.count, 6);
  const at = (k: number) => [pos.getX(idx.getX(k)), pos.getY(idx.getX(k))];
  assert.deepEqual(
    [at(0), at(1), at(2)],
    [
      [1, 0],
      [1, 2],
      [1, 4],
    ],
  );
  assert.deepEqual(
    [at(3), at(4), at(5)],
    [
      [2, 0],
      [2, 1],
      [2, 2],
    ],
  );
  const si = g.getAttribute("skinIndex");
  const sw = g.getAttribute("skinWeight");
  assert.deepEqual([si.getX(idx.getX(0)), si.getY(idx.getX(0))], [3, 4]);
  assert.deepEqual([si.getX(idx.getX(3)), si.getY(idx.getX(3))], [7, 8]);
  for (const k of [0, 3]) {
    const v = idx.getX(k);
    assert.ok(Math.abs(sw.getX(v) - 0.75) < 0.01 && Math.abs(sw.getY(v) - 0.25) < 0.01);
    assert.ok(Math.abs(sw.getX(v) + sw.getY(v) + sw.getZ(v) + sw.getW(v) - 1) < 1e-6, "weights sum to one");
  }
});

test("a piece with no skin: none", () => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  assert.equal(shadowGeometry([{ geometry: g, index: null }]), null);
});
