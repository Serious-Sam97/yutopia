// Plan 137 phase 14 — the cost: 20 people near, each stepped every frame at 60 Hz as the world does, on today's motion
// (plan 58's Motion3, keyed in code) and on the new runtime (each one's graph and its legs solved to the clip's feet,
// the ground fit on flat ground) — the main thread's time per frame for all of them, and what's made per frame (the
// heap grown, a proxy for the garbage the collector must clear).
//   npx tsx src/world/chars/anim/cost.bench.mts [people=20] [seconds=20] [both|today|new]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Vector3 } from "three";
import { loadHero } from "../locomotion";
import { Motion3, type MotionIn } from "../motion";
import { HIP_H, SHIN, THIGH } from "../moves";
import { LocoGraph } from "./graph";
import { decodePack, fitFeet } from "./mocap";
import { personSet, type Traits } from "./people";
import { RATE, Stepper } from "./rate";

const N = Number(process.argv[2] ?? 20);
const SECS = Number(process.argv[3] ?? 20);
/** "both", or only "today" or "new" (to profile one) */
const ONLY = process.argv[4] ?? "both";
const t0 = performance.now();
const raw = readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8");
const t1 = performance.now();
const P = decodePack(JSON.parse(raw));
const t2 = performance.now();
console.log(
  `pack: ${(raw.length / 1e6).toFixed(1)} MB read ${(t1 - t0).toFixed(0)} ms, parsed + decoded ${(t2 - t1).toFixed(0)} ms`,
);
await loadHero();
const rig = P.rig ?? { thighL: [0.09, -0.06, 0], thighR: [-0.09, -0.06, 0] };
const RH = (rig.hips ?? [0, 0.966, -0.083]) as [number, number, number];
const B = {
  restHips: RH,
  thigh: [new Vector3(...rig.thighL), new Vector3(...rig.thighR)] as [Vector3, Vector3],
  drop: HIP_H - (RH[1] + rig.thighL[1]),
  thighLen: THIGH,
  shinLen: SHIN,
  ankle: 0.061,
};
const PERSONAS = ["calm", "bouncy", "heavy", "brisk", "tired", "old"];
const BUILDS = ["slim", "regular", "broad"];
const traits = (i: number): Traits => ({
  gender: i % 2 ? "feminine" : "masculine",
  build: BUILDS[(i * 7) % 3],
  age: ((i * 0.618) % 1) * 0.9,
  persona: PERSONAS[(i * 5) % 6],
  seed: i + 1,
});
/** Each person's day: walking a while, stopping, standing, setting off again — seeded apart. */
const walking = (i: number, t: number) => (t + i * 1.7) % 9 < 5.5;

const dt = 1 / 60;
const frames = Math.round(SECS * 60);
const heap = () => process.memoryUsage().heapUsed;

function time(name: string, step: (f: number) => void) {
  // (warm: the JIT's first passes)
  for (let f = 0; f < 120; f++) step(f);
  global.gc?.();
  const h0 = heap();
  const ms: number[] = [];
  for (let f = 0; f < frames; f++) {
    const a = performance.now();
    step(f + 120);
    ms.push(performance.now() - a);
  }
  const made = (heap() - h0) / frames;
  ms.sort((x, y) => x - y);
  const mean = ms.reduce((s, v) => s + v, 0) / ms.length;
  console.log(
    `${name}: ${N} people ${mean.toFixed(3)} ms a frame (p50 ${ms[Math.floor(ms.length / 2)].toFixed(3)}, p95 ${ms[Math.floor(ms.length * 0.95)].toFixed(3)}), ${((mean / N) * 1000).toFixed(1)} µs each${global.gc ? `, ~${(made / 1024).toFixed(0)} KB a frame kept` : ""}`,
  );
  return mean;
}

const idle: MotionIn = {
  dist: 0,
  walking: false,
  speed: 0,
  sit: false,
  typing: false,
  speaking: false,
  emote: "",
  reduced: false,
};
const old = Array.from({ length: N }, (_, i) => new Motion3(i * 0.137 + 0.05));
const today =
  ONLY === "new"
    ? 1
    : time("today (Motion3)", (f) => {
        const t = f * dt;
        for (let i = 0; i < N; i++) {
          const w = walking(i, t);
          // (as person3d gives it: the move's input — Locomotion, plan 58's — not the old walk cycle)
          old[i].update(dt, {
            ...idle,
            walking: w,
            speed: w ? 1.3 : 0,
            dist: w ? 1.3 * dt : 0,
            loco: { ahead: w ? 1.3 : 0, left: 0, crouch: false, aim: false, pitch: 0 } as never,
          });
        }
      });

const sets = Array.from({ length: N }, (_, i) => personSet(P, traits(i)));
const graphs = sets.map((s, i) => new LocoGraph(P, s.set, i + 1));
const next =
  ONLY === "today"
    ? 1
    : time("new (graph + legs)", (f) => {
        const t = f * dt;
        for (let i = 0; i < N; i++) {
          const o = graphs[i].update(dt, { speed: walking(i, t) ? sets[i].walkSpeed : 0 });
          if (o.feet) fitFeet(B, { ...o.pose }, o.lift, o.feet, o.down, o.tilt ?? null);
        }
      });
console.log(`new / today: ×${(next / today).toFixed(2)}`);

// (a crowd as it stands round someone: 20 people from 2 to 40 m off, each stepped at their distance's rate — the legs
// solved to the clip's feet only within RATE.legs)
const far = sets.map((s, i) => new LocoGraph(P, s.set, i + 1));
const steppers = sets.map((_, i) => new Stepper(i + 1));
const dist = (i: number) => 2 + (38 * i) / Math.max(1, N - 1);
const crowd =
  ONLY === "today"
    ? 1
    : time("new, a crowd 2–40 m at its rates", (f) => {
        const t = f * dt;
        for (let i = 0; i < N; i++) {
          const step = steppers[i].tick(dt, dist(i));
          if (!step) continue;
          const o = far[i].update(step, { speed: walking(i, t) ? sets[i].walkSpeed : 0 });
          if (o.feet && dist(i) < RATE.legs) fitFeet(B, { ...o.pose }, o.lift, o.feet, o.down, o.tilt ?? null);
        }
      });
console.log(`crowd at its rates / today: ×${(crowd / today).toFixed(2)}`);
