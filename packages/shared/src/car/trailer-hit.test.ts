import assert from "node:assert/strict";
import { test } from "node:test";
import { noDamage, PART } from "./damage.ts";
import { LORRY } from "./specs.ts";
import { dropOfRig, RIG, TRAILER, TRAILER_BACK, trailerHitch } from "./trailer.ts";
import {
  claimTrailer,
  TRAILER_PARTS,
  trailerAlong,
  trailerAtDrop,
  trailerAtRig,
  trailerClaimId,
  trailerClaimOf,
  trailerKnock,
  trailerKnockFace,
  trailerShotDamage,
} from "./trailer-hit.ts";

// (plan 158 phase 8) The trailer struck: where a round meets it, what it breaks; a knock's face.

const flat = () => 0;
const near = (a: number, b: number, e = 1e-6) => Math.abs(a - b) < e;
/** a trailer let down at the origin facing +x (the server's frame), on flat ground */
const AT = trailerAtDrop({ x: 0, z: 0, a: 0 }, flat);
const D = (x: number, y: number, z: number) => {
  const n = Math.hypot(x, y, z);
  return { x: x / n, y: y / n, z: z / n };
};

test("its claim id round-trips; anything else isn't a trailer's", () => {
  assert.equal(trailerClaimOf(trailerClaimId("depot-4")), "depot-4");
  assert.equal(trailerClaimOf("car:depot-4"), null);
  assert.equal(trailerClaimOf("tr:"), null);
  assert.equal(trailerClaimOf(7), null);
});

test("from its side at the box's height: its box, that side, a rifle's round on through it", () => {
  // (standing 10 m off its left (−y: its right is +y facing +x), level with its middle)
  const h = trailerAlong({ x: -5, y: -10, z: 2.5 }, D(0, 1, 0), AT, 50, "ak");
  assert.ok(h);
  assert.equal(h.struck, "panel");
  assert.equal(h.face, 2);
  assert.ok(near(h.t, 10 - TRAILER.width / 2), `in at ${h.t}`);
  assert.ok(near(h.out, 10 + TRAILER.width / 2), `out at ${h.out}`);
  assert.ok(near(h.u, -5) && near(h.h, 2.5));
  assert.equal(h.through, true);
  // (the shotgun's pellets stop in it)
  assert.equal(trailerAlong({ x: -5, y: -10, z: 2.5 }, D(0, 1, 0), AT, 50, "shotgun")?.through, false);
});

test("low at its wheels: a tyre, by its axle and side; under its floor between them, by it", () => {
  const ax = -TRAILER.axle;
  const front = ax + TRAILER.axles / 2;
  const back = ax - TRAILER.axles / 2;
  const fl = trailerAlong({ x: front, y: -10, z: 0.45 }, D(0, 1, 0), AT, 50, "ak");
  assert.equal(fl?.struck, "tyre");
  assert.equal(fl?.which, 0);
  assert.equal(fl?.through, false);
  const rr = trailerAlong({ x: back, y: 10, z: 0.45 }, D(0, -1, 0), AT, 50, "ak");
  assert.equal(rr?.struck, "tyre");
  assert.equal(rr?.which, 3);
  // (between the kingpin and its wheels, under its floor: on under it)
  assert.equal(trailerAlong({ x: -3, y: -10, z: 0.6 }, D(0, 1, 0), AT, 50, "ak"), null);
});

test("from behind at its sill's corners: its tail lamps, each side's; its doors above them", () => {
  const tail = -TRAILER_BACK;
  const l = trailerAlong({ x: tail - 10, y: -1.0, z: 1.1 }, D(1, 0, 0), AT, 50, "revolver");
  assert.equal(l?.struck, "lamp");
  assert.equal(l?.which, 0);
  const r = trailerAlong({ x: tail - 10, y: 1.0, z: 1.1 }, D(1, 0, 0), AT, 50, "revolver");
  assert.equal(r?.struck, "lamp");
  assert.equal(r?.which, 1);
  const doors = trailerAlong({ x: tail - 10, y: 0.3, z: 2.4 }, D(1, 0, 0), AT, 50, "revolver");
  assert.equal(doors?.struck, "panel");
  assert.equal(doors?.face, 1);
  // (the revolver doesn't go through its doors: only its sides)
  assert.equal(doors?.through, false);
});

test("a shooter's claim on it is taken near the ray, and only what a trailer has", () => {
  const o = { x: -5, y: -10, z: 2.5 };
  const d = D(0, 1, 0);
  const c = { id: trailerClaimId("x"), u: -5, w: -TRAILER.width / 2, h: 2.5, f: 2, s: "glass" as const };
  const h = claimTrailer(o, d, AT, c, 50, "ak");
  assert.ok(h);
  // (glass on a trailer: its box)
  assert.equal(h.struck, "panel");
  assert.equal(h.face, 2);
  assert.ok(near(h.out, 10 + TRAILER.width / 2, 1e-3), `out ${h.out}`);
  // (2 m off the round's line: not taken)
  assert.equal(claimTrailer(o, d, AT, { ...c, u: -7 }, 50, "ak"), null);
  // (off the trailer: not taken)
  assert.equal(claimTrailer(o, d, AT, { ...c, w: -3 }, 50, "ak"), null);
  // (a tyre: which by where on it — the front axle's left — whatever the claim's n says)
  const fa = -TRAILER.axle + TRAILER.axles / 2;
  const t = claimTrailer({ x: fa, y: -10, z: 0.45 }, d, AT, { ...c, u: fa, w: -1, h: 0.45, s: "tyre", n: 3 }, 50, "ak");
  assert.equal(t?.struck, "tyre");
  assert.equal(t?.which, 0);
  // (a "tyre" up its side: its box)
  assert.equal(claimTrailer(o, d, AT, { ...c, s: "tyre" }, 50, "ak")?.struck, "panel");
  // (a "lamp" at its middle — a side marker: its box; at its rear sill's corner: a tail lamp)
  assert.equal(claimTrailer({ x: -5, y: -10, z: 1.4 }, d, AT, { ...c, h: 1.4, s: "lamp" }, 50, "ak")?.struck, "panel");
  const tail = -TRAILER_BACK + 0.1;
  const tl = claimTrailer({ x: tail, y: -10, z: 1.1 }, d, AT, { ...c, u: tail, h: 1.1, s: "lamp" }, 50, "ak");
  assert.equal(tl?.struck, "lamp");
  assert.equal(tl?.which, 0);
});

test("on its tractor's fifth wheel, level and straight: the same trailer as let down there", () => {
  for (const [a, rel] of [
    [0, 0],
    [0.7, 0.4],
    [-2.1, -0.9],
  ]) {
    // (the tractor's centre of mass at its height on flat ground, turned to heading a: the wire's quaternion)
    const q = { x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(-a / 2) };
    const rig = trailerAtRig(LORRY, { x: 12, y: LORRY.cog, z: -4 }, q, rel, 0, 0);
    const drop = trailerAtDrop(dropOfRig(12, -4, a, rel), flat);
    for (const k of ["x", "y", "z"] as const) assert.ok(near(rig[k], drop[k], 1e-6), `${k} ${rig[k]} vs ${drop[k]}`);
    for (const k of ["fwd", "right", "up"] as const)
      for (let i = 0; i < 3; i++)
        assert.ok(near(rig[k][i], drop[k][i], 1e-6), `${k}[${i}] ${rig[k][i]} vs ${drop[k][i]}`);
    // (its kingpin the tractor's fifth wheel)
    const h = trailerHitch(12, -4, a);
    assert.ok(near(rig.x, h.x) && near(rig.y, h.z));
  }
});

test("let down on a slope: nose up when the ground under its kingpin is higher than under its wheels", () => {
  const up = trailerAtDrop({ x: 0, z: 0, a: 0 }, (x) => x * 0.1);
  assert.ok(up.fwd[2] > 0.09 && up.fwd[2] < 0.11, `nose up ${up.fwd[2]}`);
  assert.ok(up.up[2] > 0.99);
});

test("what a round does: a tyre flat, a lamp out, its box holed; a knock: its zone, its tail lamps, nothing off it", () => {
  const dm = noDamage();
  const base = { t: 1, out: 1, x: 0, y: 0, z: 0, u: 0, w: 0, h: 0, pane: -1 as const, through: false };
  assert.equal(trailerShotDamage(dm, { ...base, face: 2, struck: "tyre", which: 2 }), PART.flatRL);
  assert.equal(trailerShotDamage(dm, { ...base, face: 1, struck: "lamp", which: 1 }), PART.tailR);
  trailerShotDamage(dm, { ...base, face: 3, struck: "panel", which: 0 });
  assert.ok(dm.zones[3] > 0.02);
  // (a hard knock at its back: dented, both lamps — and nothing hanging off a trailer)
  const k = noDamage();
  trailerKnock(k, 1, 0.75, 0);
  assert.ok(k.zones[1] >= 0.75);
  assert.equal(k.parts, PART.tailL | PART.tailR);
  assert.equal(k.wreck, 0);
  // (a hard knock at its nose: no head lamps, no bumper on a trailer)
  const f = noDamage();
  trailerKnock(f, 0, 0.9, 0.5);
  assert.equal(f.parts & ~TRAILER_PARTS, 0);
  assert.equal(f.wreck, 0);
});

test("a knock's face from how it was pushed", () => {
  // (heading +x: pushed back → struck in front; forward → behind; to its right → on its left)
  assert.equal(trailerKnockFace(-3, 0, 0).zone, 0);
  assert.equal(trailerKnockFace(3, 0, 0).zone, 1);
  assert.equal(trailerKnockFace(0, 3, 0).zone, 2);
  assert.equal(trailerKnockFace(0, -3, 0).zone, 3);
  // (heading +z (a = π/2): its right is −x — pushed toward −x, struck on its left)
  assert.equal(trailerKnockFace(-3, 0, Math.PI / 2).zone, 2);
  void RIG;
});
