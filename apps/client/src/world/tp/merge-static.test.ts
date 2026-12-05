import assert from "node:assert/strict";
import { test } from "node:test";
import { BoxGeometry, type DataTexture, Group, Mesh, MeshStandardMaterial, Texture } from "three";
import { mergeDeep, type Paints, wholeOf } from "./merge-static";

// Plan 164 phase 6: plain-coloured pieces drawn by one paint — their colours on their points, their finish a texel.

function place() {
  const root = new Group();
  const box = () => new BoxGeometry(1, 1, 1);
  const at = (m: Mesh, x: number) => {
    m.position.set(x, 0, 0);
    root.add(m);
    return m;
  };
  const red = at(new Mesh(box(), new MeshStandardMaterial({ color: 0xff0000, roughness: 0.4, metalness: 0 })), 0);
  const blue = at(new Mesh(box(), new MeshStandardMaterial({ color: 0x0000ff, roughness: 0.9, metalness: 0.5 })), 2);
  const grey = at(new Mesh(box(), new MeshStandardMaterial({ color: 0x808080, roughness: 0.4, metalness: 0 })), 4);
  // not paint's: a picture, a glow, a look of its own
  const pic = at(new Mesh(box(), new MeshStandardMaterial({ color: 0xffffff, map: new Texture() })), 6);
  const glow = at(
    new Mesh(box(), new MeshStandardMaterial({ color: 0x222222, emissive: 0xffaa00, emissiveIntensity: 1 })),
    8,
  );
  const own = new MeshStandardMaterial({ color: 0x00ff00 });
  own.onBeforeCompile = () => {};
  const hooked = at(new Mesh(box(), own), 10);
  return { root, red, blue, grey, pic, glow, hooked };
}

test("a material at a time, pieces alone with theirs aren't merged", () => {
  const p = place();
  assert.equal(
    mergeDeep(p.root, () => false, 48),
    0,
  );
  assert.equal(p.root.children.length, 6);
});

test("with paints, the plain-coloured ones are one draw", () => {
  const p = place();
  const paints: Paints = new Map();
  assert.equal(
    mergeDeep(p.root, () => false, 48, new Set(), paints),
    3,
  );
  assert.equal(paints.size, 1);
  // the three left as they were, and the one merged mesh
  assert.equal(p.root.children.length, 4);
  for (const m of [p.pic, p.glow, p.hooked]) assert.ok(m.parent === p.root);
  for (const m of [p.red, p.blue, p.grey]) assert.ok(m.parent === null);
  const one = p.root.children.find((c) => c.name === "still") as Mesh;
  const mat = one.material as MeshStandardMaterial;
  assert.equal(mat.name, "paint");
  assert.ok(mat.vertexColors && mat.roughness === 1 && mat.metalness === 1);
  assert.equal(mat.color.getHex(), 0xffffff);
  assert.ok(mat.roughnessMap && mat.roughnessMap === mat.metalnessMap);
  const g = one.geometry;
  // (a box: 12 triangles, 36 points, not indexed)
  assert.equal(g.getAttribute("position").count, 36 * 3);
  const col = g.getAttribute("color");
  const uv = g.getAttribute("uv");
  const tex = (mat.roughnessMap as DataTexture).image.data as Uint8Array;
  // each piece's points: its colour (linear, as the material's), its finish read back from the palette
  const want = [
    { m: p.red, rough: 0.4, metal: 0 },
    { m: p.blue, rough: 0.9, metal: 0.5 },
    { m: p.grey, rough: 0.4, metal: 0 },
  ];
  const seen = new Set<number>();
  for (let i = 0; i < col.count; i += 36) {
    const x = g.getAttribute("position").getX(i);
    const w = want.find((q) => Math.abs(q.m.position.x - x) <= 0.5);
    assert.ok(w, `a piece at ${x}`);
    const c = (w.m.material as MeshStandardMaterial).color;
    assert.ok(Math.abs(col.getX(i) - c.r) < 1e-4 && Math.abs(col.getY(i) - c.g) < 1e-4);
    assert.ok(Math.abs(col.getZ(i) - c.b) < 1e-4);
    const texel = Math.floor(uv.getX(i) * 256);
    assert.ok(Math.abs(tex[texel * 4 + 1] / 255 - w.rough) < 1 / 255);
    assert.ok(Math.abs(tex[texel * 4 + 2] / 255 - w.metal) < 1 / 255);
    seen.add(texel);
  }
  // (red and grey share a finish: two texels in all)
  assert.equal(seen.size, 2);
});

test("a material that changes after is never paint's", () => {
  const p = place();
  const paints: Paints = new Map();
  const own = new Set([p.red.material as MeshStandardMaterial]);
  assert.equal(
    mergeDeep(p.root, () => false, 48, own, paints),
    2,
  );
  assert.ok(p.red.parent === p.root);
});

test("what a cell's merge leaves alone is merged across the place", () => {
  // two lamps of one glow, 100 m apart: each alone in its cell
  const make = () => {
    const root = new Group();
    const glow = new MeshStandardMaterial({ color: 0x222222, emissive: 0xffaa00, emissiveIntensity: 1 });
    for (const x of [0, 100]) {
      const m = new Mesh(new BoxGeometry(1, 1, 1), glow);
      m.position.set(x, 0, 0);
      root.add(m);
    }
    return { root, glow };
  };
  const a = make();
  assert.equal(
    mergeDeep(a.root, () => false, 48, new Set([a.glow])),
    0,
  );
  const b = make();
  assert.equal(
    mergeDeep(b.root, () => false, 48, new Set([b.glow]), null, true),
    2,
  );
  assert.equal(b.root.children.length, 1);
  assert.ok((b.root.children[0] as Mesh).material === b.glow);
});

// Plan 164 phase 10: a place's merged cells, a material's drawn whole from afar — the same points, none copied twice.
test("a material's cells share their points with the one mesh that draws them whole", () => {
  const root = new Group();
  const paints: Paints = new Map();
  // plain boxes of four colours in three cells 100 m apart (two a cell: a cell's merge wants two), and a lamp alone
  for (const [i, x] of [0, 2, 100, 102, 200, 202].entries()) {
    const m = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({ color: 0x102030 * (i + 1), roughness: 0.5 }),
    );
    m.position.set(x, 0, 0);
    root.add(m);
  }
  const lamp = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ emissive: 0xffaa00 }));
  lamp.position.set(50, 0, 0);
  root.add(lamp);
  mergeDeep(root, () => false, 48, new Set(), paints);
  const cells = root.children.filter((c) => c.name === "still") as Mesh[];
  assert.equal(cells.length, 3);
  const before = cells.map((c) => {
    c.geometry.computeBoundingSphere();
    return {
      n: c.geometry.getAttribute("position").count,
      at: c.geometry.boundingSphere?.center.x,
      first: c.geometry.getAttribute("position").getX(0),
      col: c.geometry.getAttribute("color").getX(0),
    };
  });
  const w = wholeOf(root);
  assert.equal(w.whole.length, 1);
  assert.equal(w.cells.length, 3);
  const all = w.whole[0];
  assert.equal(all.visible, false);
  assert.equal(all.castShadow, false);
  assert.ok(all.material === cells[0].material);
  const pos = all.geometry.getAttribute("position");
  assert.equal(pos.count, before[0].n + before[1].n + before[2].n);
  let from = 0;
  for (const [i, c] of cells.entries()) {
    // the very same points, a run of them each; its own bounds
    assert.ok(c.geometry.getAttribute("position") === pos);
    assert.ok(c.geometry.getAttribute("color") === all.geometry.getAttribute("color"));
    assert.deepEqual(c.geometry.drawRange, { start: from, count: before[i].n });
    assert.equal(c.geometry.boundingSphere?.center.x, before[i].at);
    assert.equal(pos.getX(from), before[i].first);
    assert.equal(all.geometry.getAttribute("color").getX(from), before[i].col);
    from += before[i].n;
  }
  // (the whole's bounds are all of it)
  assert.ok((all.geometry.boundingSphere?.radius ?? 0) > 100);
  // what's alone with its material is left as it was
  assert.ok(lamp.parent === root && lamp.geometry.drawRange.count === Number.POSITIVE_INFINITY);
  w.dispose();
  assert.equal(all.parent, null);
});
