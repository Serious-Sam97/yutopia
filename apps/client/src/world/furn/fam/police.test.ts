import assert from "node:assert/strict";
import { test } from "node:test";
import { entry, quarterYaw, SEAT_SPEC } from "@yutopia/shared";
import { SHAPES } from "@yutopia/shared/fam/police";
import { type BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import type { LivePart } from "../kit";
import { modelOf } from "../native";
import { MAX_TRIS } from "../tris-limit";
import { LOOKS } from "./police";

// Plan 152 phases 4 and 7: the police station's own pieces — every look on its footprint, on the floor, under the
// ceiling and 8k tris, inside its shape (the solid the physics has: no bar out past it); the bunk sat on at its spec.

const KINDS = Object.keys(LOOKS);

function bounds(g: BufferGeometry) {
  const p = g.attributes.position.array;
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
  const take = (x: number, y: number, z: number) => {
    b.x0 = Math.min(b.x0, x);
    b.x1 = Math.max(b.x1, x);
    b.y0 = Math.min(b.y0, y);
    b.y1 = Math.max(b.y1, y);
    b.z0 = Math.min(b.z0, z);
    b.z1 = Math.max(b.z1, z);
  };
  for (let i = 0; i < p.length; i += 3) take(p[i], p[i + 1], p[i + 2]);
  for (const l of (g.userData.live as LivePart[]) ?? []) {
    const q = l.geo.attributes.position.array;
    for (let i = 0; i < q.length; i += 3) take(q[i] + l.at[0], q[i + 1] + l.at[1], q[i + 2] + l.at[2]);
  }
  return b;
}

const model = (kind: string, props: Record<string, unknown> = {}, id = "k") =>
  modelOf({ id, kind, x: 0, y: 0, yaw: quarterYaw(0), props });

test("police: every look on its footprint, on the floor, under the ceiling, 8k tris, near its shape", () => {
  for (const kind of KINDS) {
    const e = entry(kind);
    assert.equal(e.variants ?? 1, LOOKS[kind].length, `${kind}: a name a look`);
    assert.ok(e.buildable && !e.outdoor, `${kind}: moved in build mode, indoors`);
    const g = model(kind);
    const b = bounds(g);
    assert.ok(
      b.x0 >= -0.005 && b.x1 <= e.w + 0.005 && b.z0 >= -0.005 && b.z1 <= e.h + 0.005,
      `${kind}: on its footprint (${b.x0.toFixed(3)}..${b.x1.toFixed(3)} × ${b.z0.toFixed(3)}..${b.z1.toFixed(3)})`,
    );
    assert.ok(b.y0 > -0.01 && b.y0 < 0.02, `${kind}: on the floor (${b.y0.toFixed(3)})`);
    assert.ok(b.y1 < 3.27, `${kind}: ${b.y1.toFixed(2)} m`);
    assert.ok(
      g.attributes.position.count / 3 < MAX_TRIS,
      `${kind}: under 8k tris (${g.attributes.position.count / 3})`,
    );
    // (its shape round what's drawn: within 12 cm of it every way — the flags' cloth aside)
    const parts = SHAPES[kind as keyof typeof SHAPES].parts;
    const s = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity, y1: 0 };
    for (const p of parts) {
      const [u0, u1, v0, v1] = p.t === "box" ? [p.u0, p.u1, p.v0, p.v1] : [p.u - p.r, p.u + p.r, p.v - p.r, p.v + p.r];
      s.u0 = Math.min(s.u0, u0);
      s.u1 = Math.max(s.u1, u1);
      s.v0 = Math.min(s.v0, v0);
      s.v1 = Math.max(s.v1, v1);
      s.y1 = Math.max(s.y1, p.y1);
    }
    if (kind === "flag_pair") continue;
    const k = 0.12;
    assert.ok(
      Math.abs(s.u0 - b.x0) < k && Math.abs(s.u1 - b.x1) < k && Math.abs(s.v0 - b.z0) < k && Math.abs(s.v1 - b.z1) < k,
      `${kind}: its shape (${s.u0}..${s.u1} × ${s.v0}..${s.v1}) round its model (${b.x0.toFixed(2)}..${b.x1.toFixed(2)} × ${b.z0.toFixed(2)}..${b.z1.toFixed(2)})`,
    );
    assert.ok(Math.abs(s.y1 - b.y1) < 0.15, `${kind}: its shape ${s.y1} m high, its model ${b.y1.toFixed(2)}`);
  }
});

test("police: the bunk's mattress at its seat's spec", () => {
  const s = SEAT_SPEC.cell_bunk;
  const g = model("cell_bunk");
  const ray = new Raycaster(new Vector3(1, 1.2, 0.5 + s.front - 0.08), new Vector3(0, -1, 0));
  const h = ray.intersectObject(new Mesh(g, new MeshBasicMaterial({ side: DoubleSide })))[0]?.point.y ?? 0;
  assert.ok(Math.abs(h - s.top) < 0.04, `the bunk's top at ${h.toFixed(3)} (spec ${s.top})`);
});
