// Plan 137 phase 8 — the active ragdoll on the real physics (Jolt) and the real pack: pushed from behind she goes over
// forward, her hands out ahead, and gets up off her face; pushed from in front, back, her hands behind her, up off her
// back or side; hit by a car her hands go to her head, she writhes a while, gets up; fallen 6 m, the same; pushed at
// the top of a flight of stairs she tumbles down them and gets up where she lies. Nothing goes into the ground.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { DEFAULT_AVATAR } from "@yutopia/shared";
import { loadJolt, PhysicsWorld, sizesFor } from "@yutopia/shared/physics";
import { box3 } from "@yutopia/shared/shapes";
import { Euler, Quaternion } from "three";
import { CharFactory, PersonModel } from "../model";
import { ActiveRag, type Knock, type RagOut } from "./active";
import { LocoGraph } from "./graph";
import { decodePack, sampleClip } from "./mocap";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const f = new CharFactory();
after(() => f.dispose());

/** the stairs: down along +z from a 1.36 m landing (17 cm risers, 28 cm treads), as the sandbox's */
const ST = { z0: 2, rise: 0.17, tread: 0.28, n: 8 };
const stairsY = (_x: number, z: number) => {
  if (z < ST.z0) return ST.n * ST.rise;
  const i = Math.floor((z - ST.z0) / ST.tread);
  return i >= ST.n ? 0 : (ST.n - 1 - i) * ST.rise;
};

async function scene(stairs: boolean) {
  const w = await PhysicsWorld.create(loadJolt, sizesFor({ statics: 8, things: 16 }));
  const n = 129;
  w.setLand("land", { x0: -32, z0: -32, n, step: 0.5, h: new Float32Array(n * n) });
  if (stairs) {
    const boxes = [box3(-2, -4, 2, ST.z0, 0, ST.n * ST.rise)];
    for (let i = 0; i < ST.n - 1; i++)
      boxes.push(box3(-2, ST.z0 + i * ST.tread, 2, ST.z0 + (i + 1) * ST.tread, 0, (ST.n - 1 - i) * ST.rise));
    w.setStatic("stairs", boxes);
  }
  w.settle();
  const m = new PersonModel(f, DEFAULT_AVATAR, 2);
  m.update();
  f.pump(1000);
  assert.ok(m.update());
  return { w, m };
}

/** Knocked over standing at (x, y, z) facing +z, run at 60 Hz till she's up (or `secs`). */
async function knocked(how: Knock, at: [number, number, number], secs: number, stairs = false) {
  const { w, m } = await scene(stairs);
  const ground = stairs ? stairsY : () => 0;
  const idle = sampleClip(P, P.clips.idle, 0);
  m.root.position.set(...at);
  m.root.rotation.y = 0;
  m.setPose(idle.pose, idle.lift);
  m.root.updateMatrixWorld(true);
  const R = new ActiveRag(w, m, P);
  assert.ok(R.knock(idle.pose, how, ground), "knocked over");
  const states: string[] = [];
  // (the graph shown the ragdoll as it goes — bridged — then the get-up from where she lies, to standing)
  const g = new LocoGraph(P);
  const frames: { t: number; pose: Record<string, number[]>; lift: number[]; state: string }[] = [];
  let brace = [0, 0, 0, 0, 0];
  let out: RagOut | null = null;
  let t = 0;
  let lowest = Number.POSITIVE_INFINITY;
  for (; t < secs; t += 1 / 60) {
    w.step(1 / 60);
    out = R.update(1 / 60, ground);
    if (!out) break;
    if (states[states.length - 1] !== out.state) states.push(out.state);
    // (the brace at its strongest while she went over)
    if (out.state === "fall") brace = brace.map((b, i) => Math.max(b, R.braceW[i]));
    lowest = Math.min(lowest, out.root.y);
    g.update(1 / 60, { speed: 0, down: { up: null } });
    if (out.up) {
      // (the root's moved under her as the get-up begins: shown twice, so the move isn't read as her speed)
      g.shown(out.m.pose, out.m.lift, null);
      g.shown(out.m.pose, out.m.lift, null);
      break;
    }
    g.shown(out.m.pose, out.m.lift, null);
  }
  if (out?.up)
    for (let k = 0; k < 600; k++) {
      const o = g.update(1 / 60, { speed: 0, down: { up: { side: out.up.side, mirror: out.up.mirror } } });
      frames.push({ t: t + k / 60, pose: { ...o.pose } as never, lift: [...o.lift], state: o.state });
      if (o.state === "idle" && k > 30) break;
    }
  const hurt = R.hurt;
  const sink = R.worstSink;
  R.stop();
  m.dispose();
  w.destroy();
  console.log(
    `  ${states.join(" → ")} · up ${out?.up?.side} at ${t.toFixed(2)} s (${out?.up?.root.x.toFixed(2)}, ${out?.up?.root.y.toFixed(2)}, ${out?.up?.root.z.toFixed(2)}) · hurt ${hurt.toFixed(2)} · sink ${(sink * 100).toFixed(1)} cm`,
  );
  return { states, brace, up: out?.up, t, hurt, sink, lowest, frames };
}

test("pushed from behind: she fights it, goes over forward with her hands out ahead, gets up off her face", async () => {
  const r = await knocked({ vel: [0, 0.3, 4.5], upright: true, hit: { part: 2, impulse: [0, 0, 60] } }, [0, 0, 0], 8);
  assert.deepEqual(r.states.slice(0, 3), ["balance", "fall", "down"]);
  assert.ok(r.up, `up within 8 s (${r.states.join(" → ")})`);
  assert.equal(r.up.side, "front");
  assert.ok(r.brace[0] > 0.5 && r.brace[0] > r.brace[1], `hands out ahead: ${r.brace.map((b) => b.toFixed(2))}`);
  assert.ok(r.sink < 0.05, `into the ground ${(r.sink * 100).toFixed(1)} cm`);
});

test("pushed from in front: over backward, her hands behind her, up off her back or side", async () => {
  const r = await knocked({ vel: [0, 0.3, -4.5], upright: true, hit: { part: 2, impulse: [0, 0, -60] } }, [0, 0, 0], 8);
  assert.ok(r.up, `up within 8 s (${r.states.join(" → ")})`);
  assert.ok(r.up.side === "back" || r.up.side === "side", r.up.side);
  assert.ok(r.brace[1] > 0.5 && r.brace[1] > r.brace[0], `hands behind: ${r.brace.map((b) => b.toFixed(2))}`);
  assert.ok(r.sink < 0.05, `into the ground ${(r.sink * 100).toFixed(1)} cm`);
});

test("hit by a car: no fight, her hands to her head, she writhes, gets up", async () => {
  const r = await knocked(
    { vel: [8, 2, 0], upright: true, car: true, hit: { part: 0, impulse: [120, 40, 0] } },
    [0, 0, 0],
    14,
  );
  assert.equal(r.states[0], "fall");
  assert.ok(r.brace[4] > 0.6, `her head covered: ${r.brace.map((b) => b.toFixed(2))}`);
  assert.ok(r.states.includes("writhe") && r.hurt >= 1.5, `writhed ${r.hurt.toFixed(2)} s: ${r.states.join(" → ")}`);
  assert.ok(r.up, `up within 14 s (${r.states.join(" → ")})`);
  assert.ok(r.sink < 0.05, `into the ground ${(r.sink * 100).toFixed(1)} cm`);
});

test("fallen 6 m: down hard, hurt, up again", async () => {
  const r = await knocked({ vel: [0.5, -10.8, 0] }, [0, 6, 0], 12);
  assert.equal(r.states[0], "fall");
  assert.ok(r.hurt > 0.5, `hurt ${r.hurt.toFixed(2)}`);
  assert.ok(r.up, `up within 12 s (${r.states.join(" → ")})`);
  assert.ok(r.sink < 0.05, `into the ground ${(r.sink * 100).toFixed(1)} cm`);
});

test("pushed at the top of the stairs: she tumbles down them, gets up where she lies", async () => {
  const top = ST.n * ST.rise;
  const r = await knocked(
    { vel: [0, 0.5, 4.5], upright: true, hit: { part: 2, impulse: [0, 0, 60] } },
    [0, top, ST.z0 - 0.12],
    12,
    true,
  );
  assert.ok(r.up, `up within 12 s (${r.states.join(" → ")})`);
  assert.ok(r.up.root.y < top - 0.5, `down the stairs: up at ${r.up.root.y.toFixed(2)} from ${top.toFixed(2)}`);
  assert.ok(Math.abs(r.up.root.y - stairsY(r.up.root.x, r.up.root.z)) < 0.2, "on the tread she lies on");
  assert.ok(r.sink < 0.05, `into the stairs ${(r.sink * 100).toFixed(1)} cm`);
});

// (each frame's turn of each joint, and the hips' move, against the last: the hand-over's first 0.4 s held to the
// graph's tests' limits; the get-up after it to its capture's own — its push up off the floor is quick: an elbow
// ~15 rad/s, the hips springing up ~1.6 m/s, as the jumps' are allowed)
function pops(f: { t: number; pose: Record<string, number[]>; lift: number[]; state: string }[]) {
  const qa = new Quaternion();
  const qb = new Quaternion();
  const e = new Euler();
  const out: string[] = [];
  for (let i = 1; i < f.length; i++) {
    for (const j of Object.keys(f[i].pose)) {
      const a = f[i - 1].pose[j] ?? [0, 0, 0];
      const b = f[i].pose[j] ?? [0, 0, 0];
      const d = qa.setFromEuler(e.set(a[0], a[1], a[2])).angleTo(qb.setFromEuler(e.set(b[0], b[1], b[2])));
      const early = f[i].t - f[0].t < 0.4;
      const lim = /^(shoulder|elbow|wrist)/.test(j) ? (early ? 0.16 : 0.3) : early ? 0.12 : 0.26;
      if (d > lim) out.push(`${j} ${d.toFixed(3)} @${f[i].t.toFixed(2)} ${f[i].state}`);
    }
    const dl = Math.hypot(...f[i].lift.map((v, k) => v - f[i - 1].lift[k]));
    if (dl > (f[i].t - f[0].t < 0.4 ? 0.012 : 0.036))
      out.push(`hips ${(dl * 100).toFixed(1)} cm @${f[i].t.toFixed(2)} ${f[i].state}`);
  }
  return out;
}

test("from where she lies into the get-up and up to standing, with no pops", async () => {
  for (const vel of [
    [0, 0.3, 4.5],
    [0, 0.3, -4.5],
    [3.5, 0.3, 0],
  ] as [number, number, number][]) {
    const r = await knocked({ vel, upright: true }, [0, 0, 0], 8);
    assert.ok(r.up, "up");
    const seen = [...new Set(r.frames.map((x) => x.state))];
    assert.deepEqual(seen, ["getup", "idle"], `${r.up.side}: ${seen.join(" → ")}`);
    // (stood up: her hips back at a standing height)
    assert.ok(r.frames[r.frames.length - 1].lift[1] > -0.12, `standing: ${r.frames[r.frames.length - 1].lift[1]}`);
    assert.deepEqual(pops(r.frames), [], r.up.side);
  }
});
