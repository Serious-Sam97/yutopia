// Plan 137 phase 14 — update rates by distance: the rate drops with distance, no step's time is lost, a crowd's steps
// are spread over the frames, and a person stepped at 30, 15 or 10 a second does what she does at 60 — the same states
// in the same order, her pose near the full rate's at the same moments, and nothing blown up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion } from "three";
import { LocoGraph } from "./graph";
import { decodePack } from "./mocap";
import { personSet, type Traits } from "./people";
import { RATE, Stepper, stepEvery } from "./rate";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const q = (e: number[] | undefined) => new Quaternion().setFromEuler(new Euler(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0));

test("the rate drops with distance; every frame near", () => {
  assert.equal(stepEvery(2), 0);
  assert.equal(stepEvery(RATE.full - 0.1), 0);
  let last = 0;
  for (let d = 0; d < 80; d += 0.5) {
    const e = stepEvery(d);
    assert.ok(e >= last, `${d} m: every ${e} after ${last}`);
    assert.ok(e <= 0.1);
    last = e;
  }
});

test("a stepper loses no time, and a crowd's steps are spread over the frames", () => {
  const dt = 1 / 60;
  for (const d of [3, 15, 30, 60]) {
    const s = new Stepper(7);
    let stepped = 0;
    for (let f = 0; f < 600; f++) stepped += s.tick(dt, d);
    // (what's left is at most one interval not stepped yet)
    assert.ok(Math.abs(10 - stepped) <= stepEvery(d) + 1e-6, `${d} m: stepped ${stepped.toFixed(3)} of 10 s`);
  }
  // (20 people at 30 m — 15 a second: each frame about a quarter of them, never all)
  const crowd = Array.from({ length: 20 }, (_, i) => new Stepper(i + 1));
  let most = 0;
  for (let f = 0; f < 240; f++) {
    let n = 0;
    for (const s of crowd) if (s.tick(dt, 30) > 0) n++;
    if (f > 8) most = Math.max(most, n);
  }
  assert.ok(most <= 10, `${most} of 20 stepped on one frame`);
});

test("stepped at 30, 15 or 10 a second she does what she does at 60", () => {
  // (three people walking, stopping, walking again and stopping)
  for (const seed of [5, 11, 17]) {
    const t: Traits = {
      gender: seed % 2 ? "feminine" : "masculine",
      build: "regular",
      age: 0.3,
      persona: "brisk",
      seed,
    };
    const ps = personSet(P, t);
    const want = (s: number) => (s > 0.5 && s < 4 ? ps.walkSpeed : s > 6 && s < 9 ? ps.walkSpeed : 0);
    const run = (hz: number) => {
      const g = new LocoGraph(P, ps.set, seed);
      const states: string[] = [];
      const clips: string[] = [];
      const poses = new Map<number, Record<string, number[]>>();
      let was: Record<string, number[]> | null = null;
      let fastest = 0;
      // (long enough for the last stop to end at every rate: a run's last state's end isn't cut at one rate and not
      // another)
      for (let f = 0; f / hz < 13; f++) {
        const s = f / hz;
        const o = g.update(1 / hz, { speed: want(s) });
        const p = { ...(o.pose as Record<string, number[]>) };
        for (const j of Object.keys(p))
          for (const v of p[j]) assert.ok(Number.isFinite(v), `${seed} at ${hz} Hz: ${j} @${s.toFixed(2)}`);
        if (states[states.length - 1] !== o.state) states.push(o.state);
        const c = g.debug().clip;
        if (clips[clips.length - 1] !== c) clips.push(c);
        if (was) for (const j of Object.keys(p)) fastest = Math.max(fastest, q(p[j]).angleTo(q(was[j])) * hz);
        was = p;
        // (each tenth of a second it's stepped on)
        const k = Math.round(s * 10);
        if (Math.abs(s * 10 - k) < 1e-6) poses.set(k, p);
      }
      return { states, clips, poses, fastest };
    };
    const full = run(60);
    // (each rate's bound: a step later to a hand-over can start a stop at another foot's point — the same stop, its
    // moment shifted; the walk's phase drifts a little with the coarser steps. Measured 11-30: p80 ≤ 0.15 rad at 30 Hz,
    // ≤ 0.26 at 15, ≤ 0.86 at 10 — the last past 40 m, a person a few pixels high)
    for (const [hz, p80] of [
      [30, 0.2],
      [15, 0.32],
      [10, 1],
    ] as const) {
      const r = run(hz);
      assert.deepEqual(r.states, full.states, `${seed} at ${hz} Hz: states`);
      if (hz >= 15) assert.deepEqual(r.clips, full.clips, `${seed} at ${hz} Hz: clips`);
      const d: number[] = [];
      for (const [k, p] of r.poses) {
        const f = full.poses.get(k);
        if (!f) continue;
        let w = 0;
        for (const j of Object.keys(p)) w = Math.max(w, q(p[j]).angleTo(q(f[j])));
        d.push(w);
      }
      d.sort((a, b) => a - b);
      const at80 = d[Math.floor(d.length * 0.8)];
      assert.ok(at80 < p80, `${seed} at ${hz} Hz: 80% of moments within ${at80.toFixed(3)} rad`);
      // (no joint swung faster between its steps than the full rate's fastest)
      assert.ok(r.fastest <= full.fastest * 1.05, `${seed} at ${hz} Hz: ${r.fastest.toFixed(1)} rad/s`);
    }
  }
});
