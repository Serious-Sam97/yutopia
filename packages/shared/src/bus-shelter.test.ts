import assert from "node:assert/strict";
import { test } from "node:test";
import { buildLanes, pointOn } from "./car/lanes.ts";
import { BUILDINGS, busShelterAt, LAMPS, STREET, WAYS, wayAt } from "./grounds.ts";

// (plan 143) A placed bus stop's shelter: past the kerb on the stop's right, off the road, its open front to the road —
// slid along clear of what stands there (a building, its porch and steps, a lamp, a street thing), or none.
test("a bus stop's shelter: off the road on its right, its front to the road, clear of what stands there", () => {
  const g = buildLanes(WAYS);
  let n = 0;
  let laid = 0;
  for (const L of g.lanes) {
    const way = WAYS.find((w) => w.key === L.way);
    if (!way || (way.kind !== "road" && way.kind !== "street")) continue;
    for (const f of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const st = pointOn(L.r, L.r.len * f);
      n++;
      const s = busShelterAt(st);
      if (!s) continue;
      laid++;
      // (on the stop's right: (−sin a, cos a); within its slide)
      const side = (s.x - st.x) * -Math.sin(st.a) + (s.z - st.z) * Math.cos(st.a);
      assert.ok(side > 0, `${L.way}: on its right (${side.toFixed(2)})`);
      assert.ok(Math.hypot(s.x - st.x, s.z - st.z) < 16, `${L.way}: near its stop`);
      // (its middle off every way's carriageway)
      const on = wayAt(s.x, s.z, 0);
      assert.ok(!on || on.d > on.w.w / 2, `${L.way}: off the road (${on?.w.key})`);
      // (its front, local +z = (sin ry, cos ry), to the stop)
      const face = Math.sin(s.ry) * (st.x - s.x) + Math.cos(s.ry) * (st.z - s.z);
      assert.ok(face > 0, `${L.way}: facing the road`);
      // (no lamp or street thing inside it, out of any building and the 2 m before it)
      const c = Math.cos(s.ry);
      const sn = Math.sin(s.ry);
      const inIt = (x: number, z: number) => {
        const lx = (x - s.x) * c - (z - s.z) * sn;
        const lz = (x - s.x) * sn + (z - s.z) * c;
        return lx > -1.75 && lx < 2.05 && lz > -0.85 && lz < 0.85;
      };
      for (const m of LAMPS) assert.ok(!inIt(m.x, m.z), `${L.way}: ${m.key} in it`);
      for (const t of STREET) assert.ok(!inIt(t.x, t.z), `${L.way}: ${t.key} in it`);
      // (its corners, edges and middle out of every building)
      for (const lx of [-1.75, 0, 2.05])
        for (const lz of [-0.85, 0, 0.85]) {
          const x = s.x + lx * c + lz * sn;
          const z = s.z - lx * sn + lz * c;
          for (const b of BUILDINGS)
            assert.ok(!(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1), `${L.way}: in ${b.key}`);
        }
    }
  }
  assert.ok(n > 20, "some stops looked at");
  // (nearly every stop has room for one)
  assert.ok(laid > n * 0.85, `laid ${laid} of ${n}`);
});
