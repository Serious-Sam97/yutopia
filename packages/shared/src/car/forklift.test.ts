import assert from "node:assert/strict";
import { test } from "node:test";
import { JoltCarWorld } from "./jolt-world.ts";
import { FORKLIFT } from "./specs.ts";
import { type Controls, setEngine } from "./state.ts";
import { flatWorld } from "./world.ts";

// (docs/plan/168-transport-in-depth.md phase 3) The forklift on Jolt: slow, one gear each way, steered by its rear
// wheels — it turns about its inside front wheel, in its own length, from a standstill.
const NONE: Controls = { up: 0, down: 0, steer: 0, hand: 0, digital: true };

test("the forklift: 18 km/h flat out; from rest on full lock it turns round in its own length, ahead and backing", async () => {
  for (const ground of ["asphalt", "snow"] as const) {
    const w = await JoltCarWorld.create(flatWorld(ground));
    const d = w.add(FORKLIFT, 0, 0, 0);
    setEngine(d.s, true);
    w.run(NONE, 1);
    const kmh = () => Math.hypot(d.s.v.x, d.s.v.z) * 3.6;
    const yaw = () => Math.atan2(2 * (d.s.q.w * d.s.q.y + d.s.q.x * d.s.q.z), 1 - 2 * (d.s.q.y ** 2 + d.s.q.z ** 2));
    /** how far it turns in `secs` (rad, summed frame by frame), how far it strays */
    const turn = (c: Controls, secs: number) => {
      const from = { x: d.s.p.x, z: d.s.p.z };
      let sum = 0;
      let far = 0;
      let was = yaw();
      for (let i = 0; i < secs * 60; i++) {
        w.step(c);
        const a = yaw();
        sum += Math.atan2(Math.sin(a - was), Math.cos(a - was));
        was = a;
        far = Math.max(far, Math.hypot(d.s.p.x - from.x, d.s.p.z - from.z));
      }
      return { sum: Math.abs(sum), far };
    };
    const ahead = turn({ ...NONE, up: 1, steer: 1 }, 4);
    assert.ok(
      ahead.sum > 2.5 && ahead.far < 5,
      `${ground}: ahead ${ahead.sum.toFixed(2)} rad within ${ahead.far.toFixed(1)} m`,
    );
    w.run(NONE, 3);
    const back = turn({ ...NONE, down: 1, steer: -1 }, 4);
    assert.ok(
      back.sum > 2.5 && back.far < 5,
      `${ground}: backing ${back.sum.toFixed(2)} rad within ${back.far.toFixed(1)} m`,
    );
    w.run({ ...NONE, up: 1 }, 2);
    w.run({ ...NONE, up: 1 }, 7);
    assert.ok(kmh() > 16 && kmh() < 22, `${ground}: ${kmh().toFixed(1)} km/h flat out`);
    assert.ok(d.s.p.y > 0.4 && d.s.p.y < 0.75, "on its wheels");
  }
});
