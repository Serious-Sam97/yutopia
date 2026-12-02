// The lorry's trailer (plan 145 F6a): pulled straight it stays straight; round a steady turn it settles at the angle
// the turn's radius gives; backed with the wheel turned it swings — held at the jack-knife's stop; its back doors where
// the docks look for them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { followTrailer, TRAILER, TRAILER_BACK, trailerBack, trailerHitch } from "./trailer.ts";

/** A tractor driven on its rear axle's arc (a bicycle model): speed v (m/s, − backing), its wheel's turn d (rad). */
function drive(rel: number, secs: number, v: number, d: number, start = { x: 0, z: 0, a: 0 }) {
  const WB = 3.6;
  const REAR = 2.0; // (LORRY: the back axle 2.0 m behind the centre of gravity)
  let p = { ...start };
  let r = rel;
  let most = 0;
  for (let i = 0; i < secs * 60; i++) {
    const dt = 1 / 60;
    // (the rear axle's middle moves along the heading; the heading turns at v/WB·tan d)
    const rx = p.x - Math.cos(p.a) * REAR;
    const rz = p.z - Math.sin(p.a) * REAR;
    const a = p.a + ((v * Math.tan(d)) / WB) * dt;
    const nrx = rx + Math.cos(p.a) * v * dt;
    const nrz = rz + Math.sin(p.a) * v * dt;
    const next = { x: nrx + Math.cos(a) * REAR, z: nrz + Math.sin(a) * REAR, a };
    r = followTrailer(r, p, next);
    most = Math.max(most, Math.abs(r));
    p = next;
  }
  return { rel: r, pose: p, most };
}

test("pulled straight, it stays straight behind; a kink straightens out going forward", () => {
  assert.ok(Math.abs(drive(0, 5, 10, 0).rel) < 1e-6);
  const r = drive(0.5, 8, 8, 0).rel;
  assert.ok(Math.abs(r) < 0.02, `straightened to ${r.toFixed(3)}`);
});

test("round a steady turn it settles where the radius puts it, inside the turn", () => {
  const d = 0.3;
  const { rel } = drive(0, 30, 5, d);
  // (the steady state: the hitch on a circle of radius Rh round the turn's middle; the trailer's axle on its tangent:
  // sin(rel) = −L / Rh … with the hitch 0.3 m ahead of the back axle, Rh² = R² + 0.3²)
  const R = 3.6 / Math.tan(d);
  const off = TRAILER.hitch - 2.0;
  const Rh = Math.hypot(R, off);
  const want = -Math.asin(TRAILER.axle / Rh) - Math.atan2(off, R);
  assert.ok(Math.abs(rel - want) < 0.03, `settled at ${rel.toFixed(3)} (want ${want.toFixed(3)})`);
  assert.ok(rel < 0, "swung to the inside");
});

test("backed with the wheel turned it swings round, held at ±80°; backed straight from straight, it stays", () => {
  assert.ok(Math.abs(drive(0, 5, -2, 0).rel) < 1e-6);
  const { rel, most } = drive(0, 20, -2.5, 0.35);
  assert.ok(most <= TRAILER.most + 1e-9, `never past the stop: ${most.toFixed(3)}`);
  assert.ok(Math.abs(Math.abs(rel) - TRAILER.most) < 1e-6, `jack-knifed to the stop: ${rel.toFixed(3)}`);
  // (and pulled forward again, straight, it comes back in line)
  const back = drive(rel, 20, 6, 0).rel;
  assert.ok(Math.abs(back) < 0.05, `out of it: ${back.toFixed(3)}`);
});

test("its back doors: TRAILER_BACK behind the kingpin along the trailer, the kingpin TRAILER.hitch behind the tractor", () => {
  const h = trailerHitch(10, 20, Math.PI / 2);
  assert.ok(Math.abs(h.x - 10) < 1e-9 && Math.abs(h.z - (20 - TRAILER.hitch)) < 1e-9);
  const straight = trailerBack(10, 20, Math.PI / 2, 0);
  assert.ok(Math.abs(straight.x - 10) < 1e-9);
  assert.ok(Math.abs(straight.z - (20 - TRAILER.hitch - TRAILER_BACK)) < 1e-9);
  // (swung a quarter turn to the tractor's left — +rel — the doors out to that side of the kingpin)
  const swung = trailerBack(0, 0, 0, Math.PI / 2);
  assert.ok(Math.abs(swung.x + TRAILER.hitch) < 1e-9 && Math.abs(swung.z + TRAILER_BACK) < 1e-9);
  assert.equal(TRAILER_BACK, 9.8);
});
