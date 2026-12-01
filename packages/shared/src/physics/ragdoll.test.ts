import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { loadJolt } from "./load.ts";
import { PhysicsWorld, type RagPart, sizesFor } from "./world.ts";

// A ragdoll in the physics world (docs/plan/58-the-animation.md, 5d): dropped, it comes to rest on
// the land, its parts held together at their joints; gone, it leaves nothing behind.

const worlds: PhysicsWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.destroy();
});
const flat = (x0 = -16, z0 = -16, n = 65) => ({ x0, z0, n, step: 0.5, h: new Float32Array(n * n) });
const up: [number, number, number] = [0, 1, 0];
const down: [number, number, number] = [0, -1, 0];
const x: [number, number, number] = [1, 0, 0];

test("a ragdoll dropped from 3 m lands, settles on the ground, its knee held at its joint", async () => {
  const w = await PhysicsWorld.create(loadJolt, sizesFor({ statics: 8, things: 16 }));
  worlds.push(w);
  w.setLand("land", flat());
  w.settle();
  const at = (y: number): [number, number, number] => [0, y, 0];
  const parts: RagPart[] = [
    { parent: -1, at: at(3.9), q: [0, 0, 0, 1], end: [0, 0.5, 0], r: 0.13, mass: 25, dir: up, axis: x },
    {
      parent: 0,
      at: at(3.9),
      q: [1, 0, 0, 0],
      end: [0, 0.4, 0],
      r: 0.07,
      mass: 8,
      dir: down,
      axis: x,
      rest: down,
      cone: 0.9,
    },
    {
      parent: 1,
      at: at(3.5),
      q: [1, 0, 0, 0],
      end: [0, 0.4, 0],
      r: 0.06,
      mass: 4,
      dir: down,
      axis: x,
      hinge: [0, 2.4],
    },
  ];
  const id = w.addRagdoll(parts, [0, -2, 1]);
  assert.ok(id !== null);
  const before = w.counts();
  const out = new Float32Array(parts.length * 7);
  for (let i = 0; i < 300; i++) w.step(1 / 60);
  assert.ok(w.ragdollParts(id as number, out));
  for (let i = 0; i < parts.length; i++)
    assert.ok(out[i * 7 + 1] > -0.05 && out[i * 7 + 1] < 1, `part ${i} on the ground: y ${out[i * 7 + 1]}`);
  // (the shin's joint where the thigh's end is: the thigh's joint plus its bone turned)
  const [qx, qy, qz, qw] = [out[7 + 3], out[7 + 4], out[7 + 5], out[7 + 6]];
  const e = [0, 0.4, 0];
  const t = [2 * (qy * e[2] - qz * e[1]), 2 * (qz * e[0] - qx * e[2]), 2 * (qx * e[1] - qy * e[0])];
  const end = [
    e[0] + qw * t[0] + (qy * t[2] - qz * t[1]),
    e[1] + qw * t[1] + (qz * t[0] - qx * t[2]),
    e[2] + qw * t[2] + (qx * t[1] - qy * t[0]),
  ];
  const gap = Math.hypot(out[7] + end[0] - out[14], out[8] + end[1] - out[15], out[9] + end[2] - out[16]);
  assert.ok(gap < 0.03, `the knee holds: ${gap.toFixed(3)} m apart`);
  assert.ok(w.ragdollSpeed(id as number) < 0.3, `at rest: ${w.ragdollSpeed(id as number)}`);
  w.removeRagdoll(id as number);
  assert.equal(w.counts().bodies, before.bodies - parts.length);
});

// (plan 137 phase 8, the active ragdoll) Its joints' motors pull each part toward its turn off its parent's, as hard as
// they're let: a knee driven bends to it and holds it on the ground; let go (no torque) it isn't pulled anywhere.
test("a ragdoll's motors bend a knee to the pose asked and straighten it; with no torque they don't pull", async () => {
  const w = await PhysicsWorld.create(loadJolt, sizesFor({ statics: 8, things: 16 }));
  worlds.push(w);
  w.setLand("land", flat());
  w.settle();
  const at = (y: number): [number, number, number] => [0, y, 0];
  // (lying along x a hand over the ground: hips, a thigh off them, a shin off it — the bones' own y along each)
  const side: [number, number, number, number] = [0, 0, -Math.SQRT1_2, Math.SQRT1_2];
  const ax: [number, number, number] = [1, 0, 0];
  const parts: RagPart[] = [
    { parent: -1, at: at(0.2), q: side, end: [0, 0.5, 0], r: 0.13, mass: 25, dir: ax, axis: [0, 0, 1] },
    {
      parent: 0,
      at: at(0.2),
      q: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      end: [0, 0.4, 0],
      r: 0.07,
      mass: 8,
      dir: [-1, 0, 0],
      axis: [0, 1, 0],
      rest: [-1, 0, 0],
      cone: 0.9,
    },
    {
      parent: 1,
      at: [-0.4, 0.2, 0],
      q: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      end: [0, 0.4, 0],
      r: 0.06,
      mass: 4,
      dir: [-1, 0, 0],
      // (the knee about the bone's own x — as the game's are: its turn's x, the world's y here)
      axis: [0, 1, 0],
      hinge: [0, 2.4],
    },
  ];
  const id = w.addRagdoll(parts, [0, 0, 0]) as number;
  assert.ok(id !== null);
  const out = new Float32Array(parts.length * 7);
  const bend = () => {
    w.ragdollParts(id, out);
    const q1 = [out[10], out[11], out[12], out[13]];
    const q2 = [out[17], out[18], out[19], out[20]];
    // (the shin's turn off the thigh's: q1⁻¹·q2's angle)
    const d = Math.abs(q1[0] * q2[0] + q1[1] * q2[1] + q1[2] * q2[2] + q1[3] * q2[3]);
    return 2 * Math.acos(Math.min(1, d));
  };
  const rel = new Float32Array(parts.length * 4);
  const knee = (a: number) => {
    // (about the bone's own x: the hinge's)
    rel.set([0, 0, 0, 1, 0, 0, 0, 1, Math.sin(a / 2), 0, 0, Math.cos(a / 2)]);
  };
  const torque = new Float32Array([0, 60, 80]);
  knee(1.2);
  for (let i = 0; i < 120; i++) {
    w.driveRagdoll(id, rel, torque);
    w.step(1 / 60);
  }
  assert.ok(Math.abs(bend() - 1.2) < 0.15, `bent to 1.2: ${bend().toFixed(3)}`);
  // (driven straight again)
  knee(0.1);
  for (let i = 0; i < 90; i++) {
    w.driveRagdoll(id, rel, torque);
    w.step(1 / 60);
  }
  assert.ok(bend() < 0.3, `straightened: ${bend().toFixed(3)}`);
  // (let go: asked to bend with no torque, nothing bends it)
  knee(1.2);
  for (let i = 0; i < 90; i++) {
    w.driveRagdoll(id, rel, new Float32Array(3));
    w.step(1 / 60);
  }
  assert.ok(bend() < 0.5, `limp, not pulled: ${bend().toFixed(3)}`);
  w.removeRagdoll(id);
});
