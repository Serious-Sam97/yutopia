// probe: the pins' pull on the feet with plan 56's capsule (to a run in 0.2 s, an arc, a stop in 0.25 s)
import { readFileSync } from "node:fs";
import { decodePack } from "./mocap";
import { World137 } from "./world137";

const P = decodePack(JSON.parse(readFileSync("public/life/anim/mocap.json", "utf8")));
const w = new World137(P, { gender: "feminine", build: "regular", age: 0.3, persona: "calm", seed: 3 });
const dt = 1 / 60;
let x = 0,
  z = 0,
  yaw = 0,
  v = 0;
const phase = (t: number) =>
  t < 0.5 ? "still" : t < 2.2 ? "setoff+run" : t < 3.2 ? "arc 3 rad/s" : t < 5.5 ? "stop" : "after";
const worst: Record<string, number> = {};
const slide: Record<string, number[]> = {};
const prevPins: ({ x: number; z: number } | null)[] = [null, null];
const states: string[] = [];
for (let t = 0; t < 6.5; t += dt) {
  const want = t >= 0.5 && t < 3.2 ? 5 : 0;
  v += Math.sign(want - v) * Math.min(Math.abs(want - v), (want > v ? 25 : 20) * dt);
  const turn = t >= 2.2 && t < 3.2 ? 3 : 0;
  yaw += turn * dt;
  x += Math.sin(yaw) * v * dt;
  z += Math.cos(yaw) * v * dt;
  const o = w.step(
    dt,
    { speed: want, actual: v > 0.2 ? v : undefined, turn, root: { x, z, yaw }, legs: false, face: {} },
    null as never,
  );
  if (states[states.length - 1] !== o.out.state) states.push(o.out.state);
  const off = (w as any).pins.off as number[][];
  const m = Math.max(Math.hypot(off[0][0], off[0][1]), Math.hypot(off[1][0], off[1][1]));
  const k = phase(t);
  worst[k] = Math.max(worst[k] ?? 0, m);
  const pins = (w as any).pins.pin as ({ kind: number; x: number; z: number } | null)[];
  for (const i of [0, 1]) {
    const a = prevPins[i];
    const b = pins[i];
    if (a && b) (slide[k] ??= []).push(Math.hypot(b.x - a.x, b.z - a.z) / dt);
    prevPins[i] = b ? { x: b.x, z: b.z } : null;
  }
}
console.log("states:", states.join(" → "));
for (const [k, m] of Object.entries(worst)) {
  const v = (slide[k] ?? [0]).sort((a, b) => a - b);
  console.log(
    k.padEnd(14),
    "pull up to",
    (m * 100).toFixed(1),
    "cm · a planted foot slides: median",
    (v[v.length >> 1] * 100).toFixed(0),
    "cm/s, p90",
    (v[Math.floor(v.length * 0.9)] * 100).toFixed(0),
    "cm/s",
  );
}
const off = (w as any).pins.off as number[][];
console.log("left at the end:", off.map((o) => (Math.hypot(o[0], o[1]) * 100).toFixed(1) + " cm").join(", "));
