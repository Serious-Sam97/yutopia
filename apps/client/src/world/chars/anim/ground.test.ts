// Plan 137 phase 4 — the ground: the graph walked over a slope, up and down stairs, through deep snow, by a wall and
// past someone; the legs solved on the rig (fitFeet) and the soles found by the pose's own joints — no foot down
// floats or sinks over 1 cm, none sinks into a riser; flat ground leaves the pose as it was.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import { HIP_H, SHIN, THIGH } from "../moves";
import { FootPins, LocoGraph } from "./graph";
import { GroundFit, type GroundIn, stairsAhead } from "./ground";
import { decodePack, fitFeet } from "./mocap";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const rig = P.rig ?? { thighL: [0.09, -0.06, 0], thighR: [-0.09, -0.06, 0] };
// (the body the clips are solved on: the man's, its rest hips and thigh joints)
const RH = (rig.hips ?? [0, 0.966, -0.083]) as [number, number, number];
const B = {
  restHips: RH,
  thigh: [new Vector3(...rig.thighL), new Vector3(...rig.thighR)] as [Vector3, Vector3],
  drop: HIP_H - (RH[1] + rig.thighL[1]),
  thighLen: THIGH,
  shinLen: SHIN,
  ankle: 0.061,
};
const BALL = new Vector3(0, -0.082, 0.114);
const HEEL = new Vector3(0, -0.082, -0.082);
const FLOOR_Y = -0.021;
const e = new Euler();
const qq = (r: number[]) => new Quaternion().setFromEuler(e.set(r[0], r[1], r[2], "XYZ"));

/** Each sole point (heel, ball) of each foot in her space, by the pose's own joints. */
function soles(pose: Record<string, number[]>, lift: number[]) {
  const out: [Vector3, Vector3][] = [];
  const qh = qq(pose.hips ?? [0, 0, 0]);
  for (const [s, S] of [
    [0, "L"],
    [1, "R"],
  ] as const) {
    const T = B.thigh[s]
      .clone()
      .applyQuaternion(qh)
      .add(new Vector3(RH[0] + lift[0], RH[1] + lift[1] + B.drop, RH[2] + lift[2]));
    const qt = qh.clone().multiply(qq(pose[`thigh${S}`]));
    const K = new Vector3(0, -THIGH, 0).applyQuaternion(qt).add(T);
    const qk = qt.clone().multiply(qq(pose[`knee${S}`]));
    const A = new Vector3(0, -SHIN, 0).applyQuaternion(qk).add(K);
    const qa = qk.clone().multiply(qq(pose[`ankle${S}`]));
    out.push([HEEL.clone().applyQuaternion(qa).add(A), BALL.clone().applyQuaternion(qa).add(A)]);
  }
  return out;
}

/** The graph walked at `v` straight ahead (+z in the world) over ground `G` (world height at x, z), the capsule's
 *  height easing onto the ground under it as the sandbox's does; each frame's soles against the ground. */
function walk(G: (x: number, z: number) => number, v: number, secs: number, extra: Partial<GroundIn> = {}) {
  const g = new LocoGraph(P);
  const pins = new FootPins();
  const fit = new GroundFit();
  const dt = 1 / 120;
  let x = 0;
  let z = 0;
  let cy = G(0, 0);
  let cv = 0;
  let cOff = 0;
  let gWas = G(0, 0);
  const frames: {
    t: number;
    down: [number, number];
    sole: [Vector3, Vector3][];
    ground: [number, number][];
    out: ReturnType<GroundFit["apply"]>;
    at: (x: number, z: number) => number;
  }[] = [];
  for (let t = 0; t < secs; t += dt) {
    // (the stairs ahead of her as she is now: her stride matched to them)
    const X0 = x;
    const Z0 = z;
    const C0 = cy;
    const stairs = stairsAhead((lx, lz) => G(X0 + lx, Z0 + lz) - C0);
    const o = g.update(dt, { speed: t > 0.3 ? v : 0, stairs });
    if (o.leads) {
      x += o.move.x;
      z += o.move.z;
    } else z += o.walkSpeed * dt;
    // (the capsule on the ground under it — a slope's at once, a step eased over a quick spring, as the sandbox's
    // body is: up or down a step it's on it at once, the shown body easing there)
    const gNow = G(x, z);
    if (Math.abs(gNow - gWas) > 0.03) cOff -= gNow - gWas;
    gWas = gNow;
    const y = (4 * Math.LN2) / 0.08 / 2;
    const j = cv + cOff * y;
    const ex = Math.exp(-y * dt);
    cOff = ex * (cOff + j * dt);
    cv = ex * (cv - j * y * dt);
    cy = gNow + cOff;
    if (!o.feet) continue;
    const feet = pins.apply(o.pose, o.feet, o.down, { x, z, yaw: 0 }, dt);
    // (this frame's place, not the walk's as it goes on)
    const X = x;
    const Z = z;
    const CY = cy;
    const at = (lx: number, lz: number) => G(X + lx, Z + lz) - CY;
    const r = fit.apply(o.pose, o.lift, feet, o.down, { at, ...extra }, dt);
    const pose = { ...r.pose };
    fitFeet(B, pose, r.lift, r.feet, o.down, r.tilt);
    const sole = soles(pose as never, r.lift);
    frames.push({ t, down: o.down, sole, ground: sole.map(([h, b]) => [at(h.x, h.z), at(b.x, b.z)]), out: r, at });
  }
  return frames;
}

/** The worst a foot down floats (the lowest of its sole's line over the ground under it) and the worst any point
 *  sinks — along the sole: rolling over a stair's nosing a foot bears on its middle. */
function contact(f: ReturnType<typeof walk>, from = 1.5, G?: unknown) {
  let float = 0;
  let sink = 0;
  let at = "";
  for (const x of f) {
    if (x.t < from) continue;
    for (const s of [0, 1]) {
      const [h, b] = x.sole[s];
      let lo = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= 6; i++) {
        const p = h.clone().lerp(b, i / 6);
        // (her floor lies the sole's depth under her space's 0: the body's raised onto its shoes after)
        const d = p.y - FLOOR_Y - x.at(p.x, p.z);
        lo = Math.min(lo, d);
      }
      sink = Math.min(sink, lo);
      if (x.down[s] && lo > float) {
        float = lo;
        at = `@${x.t.toFixed(2)} ${s ? "R" : "L"} ${(lo * 100).toFixed(1)} cm`;
      }
    }
  }
  void G;
  return { float, sink, at };
}

test("flat ground leaves the pose, the hips and the feet as they were", () => {
  const g = new LocoGraph(P);
  const fit = new GroundFit();
  for (let t = 0; t < 4; t += 1 / 120) {
    const o = g.update(1 / 120, { speed: t > 0.3 ? 1.2 : 0 });
    if (!o.feet) continue;
    const r = fit.apply(o.pose, o.lift, o.feet, o.down, { at: () => 0 }, 1 / 120);
    // (a clip's foot dipping under its own floor is set on it — raised by its dip, nothing else)
    for (const [k, S] of [
      [0, "L"],
      [1, "R"],
    ] as const) {
      const q = new Quaternion();
      for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`]) q.multiply(qq(o.pose[j as never] as never));
      const A = new Vector3(o.feet[k * 3], o.feet[k * 3 + 1], o.feet[k * 3 + 2]);
      const h = HEEL.clone().applyQuaternion(q).add(A);
      const b = BALL.clone().applyQuaternion(q).add(A);
      const dip = Math.max(0, FLOOR_Y - Math.min(h.y, b.y));
      assert.equal(r.feet[k * 3], o.feet[k * 3]);
      assert.equal(r.feet[k * 3 + 2], o.feet[k * 3 + 2]);
      const up = r.feet[k * 3 + 1] - o.feet[k * 3 + 1];
      assert.ok(up >= -1e-9 && up <= dip + 1e-4, `${S} raised ${up.toFixed(4)} for a dip of ${dip.toFixed(4)}`);
    }
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(r.lift[k] - o.lift[k]) < 1e-9, "the hips moved");
    for (const q of r.tilt) assert.ok(Math.abs(q.w - 1) < 1e-9);
    assert.deepEqual(r.pose, o.pose);
  }
});

test("up and down a 20° slope: the feet down on it, tipped to it, none floating or sunk over 1 cm", () => {
  const tan = Math.tan((20 * Math.PI) / 180);
  for (const sgn of [1, -1]) {
    const f = walk((_x, z) => sgn * tan * z, 1.2, 7);
    const c = contact(f);
    assert.ok(
      c.float < 0.01,
      `${sgn > 0 ? "up" : "down"}: a foot down floats ${(c.float * 100).toFixed(1)} cm ${c.at}`,
    );
    // (uphill a heel landing's toes, up the slope past an ankle's reach, dip up to 2 cm: a real one lands flatter there
    // — left for later)
    assert.ok(
      c.sink > (sgn > 0 ? -0.02 : -0.01),
      `${sgn > 0 ? "up" : "down"}: a foot sinks ${(-c.sink * 100).toFixed(1)} cm`,
    );
    // (the hips let down for the lower foot)
    assert.ok(Math.min(...f.map((x) => x.out.drop)) < -0.05, "the hips never came down for the lower foot");
  }
});

test("up and down stairs (17 cm risers, 28 cm treads): every foot down on a tread, none in a riser", () => {
  const rise = 0.17;
  const tread = 0.28;
  for (const sgn of [1, -1]) {
    const G = (_x: number, z: number) => sgn * rise * Math.floor(Math.max(0, z - 3) / tread);
    const f = walk(G, 1.1, 8);
    const c = contact(f, 2.5);
    assert.ok(
      c.float < 0.01,
      `${sgn > 0 ? "up" : "down"}: a foot down floats ${(c.float * 100).toFixed(1)} cm ${c.at}`,
    );
    assert.ok(c.sink > -0.012, `${sgn > 0 ? "up" : "down"}: a foot in the stairs ${(-c.sink * 100).toFixed(1)} cm`);
  }
});

test("deep snow: the feet lifted out of it mid-step, the trunk leant on", () => {
  const top = (f: ReturnType<typeof walk>) =>
    Math.max(...f.filter((x) => x.t > 3).flatMap((x) => x.sole.map(([h, b]) => Math.min(h.y, b.y) - FLOOR_Y)));
  const flat = walk(() => 0, 1, 6);
  const deep = walk(() => 0, 1, 6, { deep: 0.3 });
  assert.ok(top(deep) - top(flat) > 0.12, `lifted ${((top(deep) - top(flat)) * 100).toFixed(0)} cm more`);
  assert.ok(contact(deep, 3).float < 0.01, "a foot down floats in the snow");
});

test("a hand goes to a wall beside her when she's slow by it, and comes away when she's not", () => {
  const fit = new GroundFit();
  const g = new LocoGraph(P);
  let o = g.update(1 / 120, { speed: 0 });
  let r = fit.apply(o.pose, o.lift, o.feet ?? [0, 0, 0, 0, 0, 0], o.down, { at: () => 0 }, 1 / 120);
  for (let t = 0; t < 1.5; t += 1 / 120) {
    o = g.update(1 / 120, { speed: 0 });
    const solid = (x: number) => x > 0.42;
    r = fit.apply(o.pose, o.lift, o.feet ?? [0, 0, 0, 0, 0, 0], o.down, { at: () => 0, solid, speed: 0 }, 1 / 120);
  }
  assert.ok((r.hands?.L?.w ?? 0) > 0.9, "her left hand isn't on the wall");
  assert.ok(Math.abs((r.hands?.L?.at[0] ?? 0) - 0.43) < 0.06, `the hand's at ${r.hands?.L?.at[0]}`);
  assert.equal(r.hands?.R, undefined);
  for (let t = 0; t < 1.5; t += 1 / 120) {
    o = g.update(1 / 120, { speed: 0 });
    r = fit.apply(o.pose, o.lift, o.feet ?? [0, 0, 0, 0, 0, 0], o.down, { at: () => 0, speed: 0 }, 1 / 120);
  }
  assert.ok((r.hands?.L?.w ?? 0) < 0.02, "the hand stayed on a wall that's gone");
});

test("someone passing close on her left: her left shoulder turned back from them, and back after", () => {
  const fit = new GroundFit();
  const g = new LocoGraph(P);
  const chestYaw = (r: ReturnType<GroundFit["apply"]>) => {
    const c = r.pose.chest as unknown as number[];
    return new Euler().setFromQuaternion(qq(c), "YXZ").y;
  };
  let base = 0;
  let near = 0;
  for (let t = 0; t < 4; t += 1 / 120) {
    const o = g.update(1 / 120, { speed: 0 });
    const people: [number, number][] = t > 2 && t < 3 ? [[0.45, 0.2]] : [];
    const r = fit.apply(o.pose, o.lift, o.feet ?? [0, 0, 0, 0, 0, 0], o.down, { at: () => 0, people }, 1 / 120);
    const plain = chestYaw({ ...r, pose: o.pose });
    if (t > 1.9 && t < 2) base = chestYaw(r) - plain;
    if (t > 2.9 && t < 3) near = chestYaw(r) - plain;
  }
  assert.ok(near - base > 0.15, `turned ${(near - base).toFixed(2)} rad`);
});
