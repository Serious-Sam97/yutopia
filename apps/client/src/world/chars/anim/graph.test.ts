// Plan 137 phase 1 — the graph on the real pack: stand, set off, walk, stop, stand again; and the layers' masks.
// Nothing jumps from one 120 Hz frame to the next (a transition blends by inertia), each state comes in turn, the
// stop's root motion brings the body to rest, a start's carries it off.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import { FootPins, LocoGraph } from "./graph";
import { applyLayers, MASKS } from "./layers";
import { decodePack } from "./mocap";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const angle = (a: number[], b: number[]) => {
  const e = new Euler();
  const qa = new Quaternion().setFromEuler(e.set(a[0], a[1], a[2], "XYZ"));
  const qb = new Quaternion().setFromEuler(e.set(b[0], b[1], b[2], "XYZ"));
  return qa.angleTo(qb);
};

function run(script: (t: number) => number, secs: number) {
  const g = new LocoGraph(P);
  const dt = 1 / 120;
  const frames: { t: number; o: ReturnType<LocoGraph["update"]>; d: ReturnType<LocoGraph["debug"]> }[] = [];
  for (let t = 0; t < secs; t += dt) {
    const o = g.update(dt, { speed: script(t) });
    frames.push({ t, o: { ...o, pose: { ...o.pose } }, d: g.debug() });
  }
  return frames;
}

test("stand, set off, walk, stop, stand: each state in turn", () => {
  const f = run((t) => (t > 1 && t < 7 ? 1.1 : 0), 13);
  const seq: string[] = [];
  for (const x of f) if (seq[seq.length - 1] !== x.o.state) seq.push(x.o.state);
  assert.deepEqual(seq, ["idle", "start", "move", "stop", "idle"]);
});

test("nothing jumps from one frame to the next — the transitions included", () => {
  const f = run((t) => (t > 1 && t < 7 ? 1.1 : t > 9.5 && t < 10.5 ? 1.1 : 0), 14);
  // (the most any joint turns in 1/120 s, inside the clips; a transition may not beat it by much)
  let worst = 0;
  let at = "";
  for (let i = 1; i < f.length; i++)
    for (const j of Object.keys(f[i].o.pose)) {
      const a = angle(f[i - 1].o.pose[j as never], f[i].o.pose[j as never]);
      if (a > worst) {
        worst = a;
        at = `${j} @${f[i].t.toFixed(3)} ${f[i - 1].o.state}→${f[i].o.state}`;
      }
    }
  // (0.12 rad a frame is 14 rad/s: a hand's fastest swing in a walk; a pop is far more)
  assert.ok(worst < 0.12, `a joint jumped ${worst.toFixed(3)} rad: ${at}`);
  for (let i = 1; i < f.length; i++) {
    const d = Math.hypot(...f[i].o.lift.map((v, k) => v - f[i - 1].o.lift[k]));
    assert.ok(d < 0.012, `the hips jumped ${(d * 100).toFixed(2)} cm @${f[i].t.toFixed(3)}`);
  }
});

test("root motion: a start carries the body off, a stop brings it to rest", () => {
  const f = run((t) => (t > 1 && t < 7 ? 1.1 : 0), 13);
  let start = 0;
  let stop = 0;
  for (const x of f) {
    if (x.o.state === "start") start += x.o.move.z;
    if (x.o.state === "stop") stop += x.o.move.z;
  }
  assert.ok(start > 1.0, `a start goes ${start.toFixed(2)} m`);
  assert.ok(stop > 1.0 && stop < 4, `a stop slides ${stop.toFixed(2)} m to rest`);
  // (at rest at the end: the idle's own drift only)
  const tail = f.slice(-120).reduce((s, x) => s + Math.hypot(x.o.move.x, x.o.move.z), 0);
  assert.ok(tail < 0.05, `still moving ${tail.toFixed(3)} m in the last second`);
});

test("a mask keeps a layer to its joints; additive adds the difference", () => {
  const base = { thighL: [0.3, 0, 0], shoulderR: [0, 0, 0] } as never;
  const up = applyLayers(base, [
    { pose: { thighL: [1, 0, 0], shoulderR: [-1, 0, 0] } as never, weight: 1, mask: MASKS.armR },
  ]);
  assert.equal((up as Record<string, number[]>).thighL[0], 0.3);
  assert.ok(Math.abs((up as Record<string, number[]>).shoulderR[0] + 1) < 1e-6);
  const add = applyLayers(base, [
    { pose: { thighL: [0.5, 0, 0] } as never, weight: 1, additive: { ref: { thighL: [0.2, 0, 0] } as never } },
  ]);
  assert.ok(Math.abs((add as Record<string, number[]>).thighL[0] - 0.6) < 1e-6);
});

// ── phase 2: standing
const idleOf = (seed: number) => {
  const g = new LocoGraph(P, undefined, seed);
  return { g, d: g.debug() };
};

test("no two people stand alike: each seed its own way of standing, or the same at another moment", () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const { d } = idleOf(seed);
    seen.add(`${d.clip}@${d.t.toFixed(1)}`);
  }
  assert.equal(seen.size, 12);
  const clips = new Set(Array.from({ length: 12 }, (_, i) => idleOf(i + 1).d.clip));
  assert.ok(clips.size >= 6, `only ${clips.size} ways of standing among 12 people`);
});

test("standing, she does something now and then (10–20 s apart) and comes back to standing", () => {
  const g = new LocoGraph(P, undefined, 5);
  const seq: string[] = [];
  for (let t = 0; t < 60; t += 1 / 60) {
    g.update(1 / 60, { speed: 0 });
    if (seq[seq.length - 1] !== g.state) seq.push(g.state);
  }
  const fidgets = seq.filter((s) => s === "fidget").length;
  assert.ok(fidgets >= 2 && fidgets <= 6, `${fidgets} fidgets in a minute: ${seq.join(" ")}`);
  assert.equal(seq[seq.length - 1] === "idle" || seq[seq.length - 1] === "fidget", true);
});

test("a turn on the spot turns as far as asked (45°…180°, each way)", () => {
  for (const want of [Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI, -Math.PI * 0.75]) {
    const g = new LocoGraph(P, undefined, 3);
    let yaw = 0;
    for (let t = 0; t < 6; t += 1 / 120) {
      const o = g.update(1 / 120, { speed: 0, face: t > 0.5 ? want - yaw : 0 });
      if (o.leads) yaw += o.move.yaw;
    }
    assert.ok(Math.abs(yaw - want) < 0.17, `asked ${(want * 57.3).toFixed(0)}°, turned ${(yaw * 57.3).toFixed(0)}°`);
  }
});

test("turning on the spot, a foot down never slides (its sole's ball in the scene)", () => {
  const e = new Euler();
  const qj = new Quaternion();
  for (const want of [Math.PI / 2, -Math.PI]) {
    const g = new LocoGraph(P, undefined, 2);
    const pins = new FootPins();
    let x = 0;
    let z = 0;
    let yaw = 0;
    const held: ([number, number] | null)[] = [null, null];
    let worst = 0;
    for (let t = 0; t < 6; t += 1 / 120) {
      const o = g.update(1 / 120, { speed: 0, face: t > 0.5 ? want - yaw : 0 });
      if (o.leads) {
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        x += o.move.x * c + o.move.z * s;
        z += -o.move.x * s + o.move.z * c;
        yaw += o.move.yaw;
      }
      if (!o.feet) continue;
      // (the feet as played: the pins hold what's down where it came down — the blend into a turn from another
      // person's stance moved them 12 cm in the clips alone)
      const feet = pins.apply(o.pose, o.feet, o.down, { x, z, yaw }, 1 / 120);
      if (g.state !== "turn") continue;
      for (const [k, S] of [
        [0, "L"],
        [1, "R"],
      ] as const) {
        if (!(o.down[k] & 2)) {
          held[k] = null;
          continue;
        }
        const q = new Quaternion();
        for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`]) {
          const r = o.pose[j as never] as unknown as number[];
          q.multiply(qj.setFromEuler(e.set(r[0], r[1], r[2], "XYZ")));
        }
        const b = new Vector3(0, -0.082, 0.114).applyQuaternion(q);
        const hx = feet[k * 3] + b.x;
        const hz = feet[k * 3 + 2] + b.z;
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        const w: [number, number] = [x + hx * c + hz * s, z - hx * s + hz * c];
        const h = held[k];
        if (h) worst = Math.max(worst, Math.hypot(w[0] - h[0], w[1] - h[1]));
        else held[k] = w;
      }
    }
    assert.ok(worst < 0.005, `turning ${(want * 57.3).toFixed(0)}°, a ball moved ${(worst * 100).toFixed(1)} cm`);
  }
});

// ── phase 3: moving
type In = Parameters<LocoGraph["update"]>[1];
/** The graph stepped at 120 Hz by a script of what's asked, the body carried as the sandbox does: by the clip's root
 *  motion where it leads, else by the capsule at the cycle's own speed along the way it's played. */
function drive(script: (t: number, s: { yaw: number; state: string }) => In, secs: number, seed = 0) {
  const g = new LocoGraph(P, undefined, seed);
  const dt = 1 / 120;
  let x = 0;
  let z = 0;
  let yaw = 0;
  const frames: {
    t: number;
    o: ReturnType<LocoGraph["update"]>;
    d: ReturnType<LocoGraph["debug"]>;
    x: number;
    z: number;
    yaw: number;
  }[] = [];
  for (let t = 0; t < secs; t += dt) {
    const o = g.update(dt, script(t, { yaw, state: g.state }));
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    if (o.leads) {
      x += o.move.x * c + o.move.z * s;
      z += -o.move.x * s + o.move.z * c;
      yaw += o.move.yaw;
    } else {
      const mx = Math.sin(o.walkWay) * o.walkSpeed * dt;
      const mz = Math.cos(o.walkWay) * o.walkSpeed * dt;
      x += mx * c + mz * s;
      z += -mx * s + mz * c;
    }
    frames.push({ t, o: { ...o, pose: { ...o.pose }, feet: o.feet && [...o.feet] }, d: g.debug(), x, z, yaw });
  }
  return frames;
}
/** The worst a joint turns from one 120 Hz frame to the next (a running clip's feet and knees their own, as in
 *  mocap.test), and the hips' worst step. */
function pops(f: ReturnType<typeof drive>) {
  const out: string[] = [];
  for (let i = 1; i < f.length; i++) {
    const run = /jog|run|sprint/.test(f[i].d.clip) || /jog|run/.test(f[i - 1].d.clip);
    // (plan 137 phase 15: Mixamo's sprint is stylised and quick — its swing knee snapped straight at ~38 rad/s, 0.32 a
    // frame as captured, where the run's tops 0.08; its arms pumped as fast —: its own speeds, not pops)
    const caught = /sprintmx/.test(f[i].d.clip);
    for (const j of Object.keys(f[i].o.pose)) {
      const a = angle(f[i - 1].o.pose[j as never], f[i].o.pose[j as never]);
      const lim = caught
        ? 0.4
        : /^(shoulder|elbow|wrist|toe)/.test(j)
          ? 0.16
          : run && /^(ankle)/.test(j)
            ? 0.2
            : run && /^(thigh|knee)/.test(j)
              ? 0.16
              : 0.12;
      if (a > lim) out.push(`${j} ${a.toFixed(3)} @${f[i].t.toFixed(3)} ${f[i - 1].d.clip}→${f[i].d.clip}`);
    }
    const d = Math.hypot(...f[i].o.lift.map((v, k) => v - f[i - 1].o.lift[k]));
    // (the captured sprint's bounce: 1.7 cm a frame at 8.2 m/s)
    if (d > (caught ? 0.02 : run ? 0.014 : 0.012))
      out.push(`hips ${(d * 100).toFixed(2)} cm @${f[i].t.toFixed(3)} ${f[i].d.clip}`);
  }
  return out;
}
const seqOf = (f: ReturnType<typeof drive>) => {
  const seq: string[] = [];
  for (const x of f) if (seq[seq.length - 1] !== x.o.state) seq.push(x.o.state);
  return seq;
};

test("walk, jog, run, sprint and back down: one move, in step, no pops; the sprint kept fast (~8 m/s)", () => {
  const sp = (t: number) =>
    t < 1 ? 0 : t < 5 ? 1.2 : t < 7 ? 3 : t < 9 ? 3.6 : t < 11 ? 6 : t < 14 ? 8.2 : t < 15 ? 3 : 0;
  const f = drive((t) => ({ speed: sp(t) }), 19);
  assert.deepEqual(seqOf(f), ["idle", "start", "move", "stop", "idle"]);
  assert.deepEqual(pops(f), []);
  const at = (t: number) => f[Math.round(t * 120)];
  assert.ok(Math.abs(at(4.9).o.walkSpeed - 1.2) < 0.15, `walking at ${at(4.9).o.walkSpeed.toFixed(2)}`);
  assert.ok(Math.abs(at(8.9).o.walkSpeed - 3.6) < 0.2, `running at ${at(8.9).o.walkSpeed.toFixed(2)}`);
  assert.ok(at(13.9).o.walkSpeed > 7.7, `sprinting at ${at(13.9).o.walkSpeed.toFixed(2)}`);
  assert.match(at(6.9).d.clip, /jog104/);
});

test("a start to the speed wanted, a stop from the speed going (each with its foot)", () => {
  for (const [v, start, stop] of [
    [1.1, /^start104/, /^stop104/],
    [2.8, /^startjog104/, /^stopjog104/],
    [4.2, /^startrun104/, /^stoprun104/],
  ] as const) {
    const f = drive((t) => ({ speed: t > 0.5 && t < 6 ? v : 0 }), 10);
    const st = f.find((x) => x.o.state === "start");
    const sp = f.find((x) => x.o.state === "stop");
    assert.match(st?.d.clip ?? "", start, `setting off to ${v} m/s`);
    assert.match(sp?.d.clip ?? "", stop, `stopping from ${v} m/s`);
    assert.deepEqual(pops(f), [], `at ${v} m/s`);
    // (at rest at the end, and the stop's slide its speed's: a run's a few metres)
    const tail = f.slice(-120).reduce((s, x) => s + Math.hypot(x.o.move.x, x.o.move.z), 0);
    assert.ok(tail < 0.05, `still moving ${tail.toFixed(3)} m in the last second after ${v} m/s`);
  }
});

test("setting off toward a way off her facing: a start that turns (45°…120°), or a turn first past it", () => {
  for (const want of [Math.PI / 4, -Math.PI / 2, (2 * Math.PI) / 3, Math.PI]) {
    let goal = want;
    const f = drive((t, s) => ({ speed: t > 0.5 && t < 4 ? 1.1 : 0, face: t > 0.5 ? wrap(goal - s.yaw) : 0 }), 5, 3);
    goal = want;
    const end = f[Math.round(3.9 * 120)];
    assert.ok(
      Math.abs(wrap(end.yaw - want)) < 0.3,
      `asked ${(want * 57.3).toFixed(0)}°, faces ${(end.yaw * 57.3).toFixed(0)}° (${seqOf(f).join(" ")})`,
    );
    assert.deepEqual(pops(f), [], `setting off ${(want * 57.3).toFixed(0)}°`);
  }
});
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

test("a 180° pivot while moving — walking and running — then on the other way", () => {
  for (const v of [1.1, 3.6]) {
    for (const side of [1, -1]) {
      // (her goal heading turned round at 4 s: the way asked off her facing — past ~120°, a pivot)
      const f = drive((t, s) => ({ speed: t > 0.5 && t < 9 ? v : 0, face: t > 4 ? wrap(side * 3.1 - s.yaw) : 0 }), 9);
      const seq = seqOf(f);
      assert.ok(seq.includes("pivot"), `at ${v} m/s: ${seq.join(" ")}`);
      const end = f[Math.round(8.8 * 120)];
      assert.ok(Math.abs(wrap(end.yaw - side * 3.1)) < 0.35, `at ${v} m/s turned ${(end.yaw * 57.3).toFixed(0)}°`);
      assert.equal(end.o.state, "move");
      assert.deepEqual(pops(f), [], `pivoting at ${v} m/s`);
    }
  }
});

test("locked on, she walks the way she goes: sideways and back blended by it", () => {
  for (const dir of [Math.PI / 2, -Math.PI / 2, Math.PI, (-3 * Math.PI) / 4, Math.PI / 4]) {
    const f = drive((t) => ({ speed: t > 0.5 ? 0.9 : 0, dir: t > 2.5 ? dir : 0 }), 6);
    const end = f[f.length - 1];
    assert.equal(end.o.state, "move");
    assert.ok(
      Math.abs(wrap(end.o.walkWay - dir)) < 0.3,
      `asked ${(dir * 57.3).toFixed(0)}°, plays ${(end.o.walkWay * 57.3).toFixed(0)}°`,
    );
    assert.deepEqual(pops(f), [], `going ${(dir * 57.3).toFixed(0)}°`);
  }
});

test("she leans into a turn (the hips in toward it), and back upright after", () => {
  const f = drive((t) => ({ speed: t > 0.5 ? 3.6 : 0, turn: t > 4 && t < 6 ? 1.5 : 0 }), 8);
  const lean = (t: number) => {
    const h = f[Math.round(t * 120)].o.pose.hips as unknown as number[];
    const up = new Vector3(0, 1, 0).applyQuaternion(
      new Quaternion().setFromEuler(new Euler().set(h[0], h[1], h[2], "XYZ")),
    );
    return up.x;
  };
  // (turning left: her top toward her left, +x)
  assert.ok(lean(5.8) - lean(3.8) > 0.15, `leans ${lean(3.8).toFixed(2)} → ${lean(5.8).toFixed(2)}`);
  assert.ok(Math.abs(lean(7.9) - lean(3.8)) < 0.05, "upright again");
  assert.deepEqual(pops(f), []);
});

test("moving at any speed, a foot down stays down where it landed (the capsule's speed, no pins)", () => {
  const e = new Euler();
  const qj = new Quaternion();
  for (const v of [1.1, 2, 3, 3.6, 5.5, 8.2]) {
    const f = drive((t) => ({ speed: t > 0.3 ? v : 0 }), 7);
    const held: ([number, number] | null)[] = [null, null];
    let worst = 0;
    for (const x of f) {
      if (x.t < 4 || x.o.state !== "move" || !x.o.feet) continue;
      for (const [k, S] of [
        [0, "L"],
        [1, "R"],
      ] as const) {
        if (!(x.o.down[k] & 2)) {
          held[k] = null;
          continue;
        }
        const q = new Quaternion();
        for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`]) {
          const r = x.o.pose[j as never] as unknown as number[];
          q.multiply(qj.setFromEuler(e.set(r[0], r[1], r[2], "XYZ")));
        }
        const b = new Vector3(0, -0.082, 0.114).applyQuaternion(q);
        const hx = x.o.feet[k * 3] + b.x;
        const hz = x.o.feet[k * 3 + 2] + b.z;
        const c = Math.cos(x.yaw);
        const s = Math.sin(x.yaw);
        const w: [number, number] = [x.x + hx * c + hz * s, x.z - hx * s + hz * c];
        const h = held[k];
        if (h) worst = Math.max(worst, Math.hypot(w[0] - h[0], w[1] - h[1]));
        else held[k] = w;
      }
    }
    assert.ok(worst < 0.03, `at ${v} m/s a ball slid ${(worst * 100).toFixed(1)} cm while down`);
  }
});

// ── phase 5: crouch and stealth
test("crouch down standing, walk crouched, stop, stand up: each in turn, no pops, as deep as captured", () => {
  const f = drive((t) => ({ speed: t > 3 && t < 7 ? 0.6 : 0, crouch: t > 1 && t < 10 }), 13);
  const seq = seqOf(f);
  // (round 16: Mixamo's crouch — no start of its own: she sets off into the walk; round 17: no clip down either —
  // its Crouching kneels and slides a leg out — the stand blended straight into the squat)
  assert.deepEqual(seq, ["idle", "move", "stop", "idle", "shift", "idle"], seq.join(" "));
  assert.deepEqual(pops(f), []);
  const at = (t: number) => f[Math.round(t * 120)];
  assert.match(at(2.8).d.clip, /mxcrouch-idle/);
  assert.match(at(6).d.clip, /mxcrouch-walk/);
  assert.ok(at(2.8).o.lift[1] < -0.08, `crouched, the hips ${(at(2.8).o.lift[1] * 100).toFixed(0)} cm`);
  assert.ok(at(12.8).o.lift[1] > -0.03, "stood up again");
  // (round 17, the user's: walking crouched as low as she squats — Mixamo's sneak stood 0.34 of a stand higher)
  let walkY = 0;
  for (let t = 4.5; t < 6.5; t += 0.05) walkY += at(t).o.lift[1] / 40;
  assert.ok(Math.abs(walkY - at(2.8).o.lift[1]) < 0.06, `the sneak's hips ${((walkY - at(2.8).o.lift[1]) * 100).toFixed(0)} cm off the squat's`);
  // (braked to rest: still within a metre of where she let go)
  const go = f.findIndex((x) => x.t > 7);
  const rest = f.findIndex((x, i) => i > go && x.o.state === "idle");
  assert.ok(Math.hypot(f[rest].x - f[go].x, f[rest].z - f[go].z) < 1, "the brake slid her over a metre");
});

test("crouching while walking (and up again): the loops change in step, no pops", () => {
  const f = drive((t) => ({ speed: t > 0.5 && t < 9 ? 1.1 : 0, crouch: t > 4 && t < 7 }), 11);
  assert.deepEqual(pops(f), []);
  const at = (t: number) => f[Math.round(t * 120)];
  assert.match(at(3.5).d.clip, /walk104/);
  assert.match(at(6).d.clip, /crouch(walk|run)|mxcrouch-walk/);
  assert.match(at(8.5).d.clip, /walk104/);
});

test("setting off crouched (round 16: Mixamo's crouch, no start of its own): straight into the walk, no pops", () => {
  // (the world's pace — everyone's in the world: the capsule faces the way asked, the graph sets off from it)
  for (const quick of [true, false]) {
    const f = drive((t) => ({ speed: t > 2.5 && t < 6 ? 0.6 : 0, crouch: true, quick }), 6.5);
    const seq = seqOf(f);
    assert.ok(seq.includes("move") && !seq.includes("start"), `quick ${quick}: ${seq.join(" ")}`);
    assert.match(f[Math.round(4 * 120)].d.clip, /mxcrouch-walk/);
    assert.deepEqual(pops(f), [], `quick ${quick}`);
  }
});

// ── phase 6: air
/** The graph with a body that jumps or falls as the core's does (KH's g 26 m/s²): `jumpAt` a push (0.04 s to its feet
 *  leaving, up at `vz0`), `dropAt` stepping off an edge `drop` m high; her speed `v`. */
function jumpRun(o: {
  v: number;
  jumpAt?: number;
  vz0?: number;
  dropAt?: number;
  drop?: number;
  secs?: number;
  verb?: (t: number) => In["verb"];
}) {
  const g = new LocoGraph(P);
  const dt = 1 / 120;
  let z = 0;
  let vz = 0;
  let up = false;
  let floor = 0;
  let takeoff = -1;
  const frames: { t: number; o: ReturnType<LocoGraph["update"]>; d: ReturnType<LocoGraph["debug"]> }[] = [];
  for (let t = 0; t < (o.secs ?? 7); t += dt) {
    if (o.jumpAt !== undefined && Math.abs(t - o.jumpAt) < dt / 2) takeoff = 0.04;
    if (takeoff >= 0) {
      takeoff -= dt;
      if (takeoff < 0) {
        up = true;
        vz = o.vz0 ?? 6;
      }
    }
    if (o.dropAt !== undefined && Math.abs(t - o.dropAt) < dt / 2) {
      floor = -(o.drop ?? 1);
      up = true;
      vz = 0;
    }
    if (up) {
      vz -= 26 * dt;
      z += vz * dt;
      if (z <= floor) {
        z = floor;
        up = false;
        vz = 0;
      }
    }
    const r = g.update(dt, {
      speed: t > 0.3 ? o.v : 0,
      air: { up, vz, above: z - floor, takeoff },
      verb: o.verb?.(t) ?? null,
    });
    frames.push({ t, o: { ...r, pose: { ...r.pose } }, d: g.debug() });
  }
  return frames;
}
const statesOf = (f: { o: { state: string } }[]) => {
  const seq: string[] = [];
  for (const x of f) if (seq[seq.length - 1] !== x.o.state) seq.push(x.o.state);
  return seq;
};
/** As `pops`, a jump's own speeds allowed in the air and landing: its push and its landing are explosive — knees
 *  through 15–20 rad/s, the hips up to ~4 m/s, the arms flung — not a walk's. */
const airPops = (f: { t: number; o: ReturnType<LocoGraph["update"]>; d: ReturnType<LocoGraph["debug"]> }[]) =>
  pops(f.map((x) => ({ ...x, x: 0, z: 0, yaw: 0 })) as never).filter((line) => {
    const t = Number(line.match(/@([\d.]+)/)?.[1]);
    const i0 = Math.round(t * 120);
    // (getting onto a wall or a pole, off it, is the core's snap: as quick as a jump's — its blend out too, the 0.4 s
    // after)
    const jumping = f.slice(Math.max(0, i0 - 48), i0 + 1).some((x) => /air|land|verb|flow/.test(x.o.state));
    if (!jumping) return true;
    const v = Number(line.match(/ ([\d.]+)( cm)? @/)?.[1]);
    // (the hips through the push and into a landing at up to ~4 m/s; the arms flung through a running jump)
    return line.startsWith("hips") ? v > 4 : /^(shoulder|elbow|wrist)/.test(line) ? v > 0.35 : v > 0.25;
  });

test("a standing jump: up, its flight timed to hers, down and standing again — no pops", () => {
  const f = jumpRun({ v: 0, jumpAt: 1.5 });
  assert.deepEqual(statesOf(f), ["idle", "air", "land", "idle"]);
  assert.match(f.find((x) => x.o.state === "air")?.d.clip ?? "", /^jumpup/);
  assert.deepEqual(airPops(f), []);
});

test("a running jump off the foot that's down, landing on into the run — no pops", () => {
  const f = jumpRun({ v: 3.6, jumpAt: 4.5, secs: 8 });
  const seq = statesOf(f);
  assert.deepEqual(seq.slice(seq.indexOf("move")), ["move", "air", "land", "move"], seq.join(" "));
  assert.match(f.find((x) => x.o.state === "air")?.d.clip ?? "", /^jumprun/);
  assert.deepEqual(airPops(f), []);
});

test("falls by height — 0.3 to 6 m, standing and running: a jump's own landing, off a ledge's (harder), or a roll", () => {
  for (const [v, drop, want] of [
    [0, 0.3, /^jumpfwd|^jumpup/],
    [0, 1, /^jumpfwd|^jumpup/],
    [0, 2, /^landdrop/],
    [0, 6, /^landdrop/],
    [1.2, 3, /^landdrop/],
    [3.6, 3, /^landroll/],
    [3.6, 6, /^landroll/],
  ] as const) {
    const f = jumpRun({ v, dropAt: 4.5, drop, secs: 9 });
    const land = f.find((x) => x.o.state === "land");
    assert.ok(land, `${drop} m at ${v} m/s: never landed (${statesOf(f).join(" ")})`);
    assert.match(land.d.clip, want, `${drop} m at ${v} m/s landed on ${land.d.clip}`);
    const end = f[f.length - 1].o.state;
    assert.ok(v > 0 ? end === "move" : end === "idle", `${drop} m at ${v} m/s ended ${end}`);
    // (a long fall's flail and a hard landing are violent, not pops: the hips' worst step a landing's)
    const bad = airPops(f).filter((x) => !/^(shoulder|elbow|thigh|knee)/.test(x) || !/air/.test(x));
    assert.deepEqual(
      bad.filter((x) => !x.startsWith("hips")),
      [],
      `${drop} m at ${v} m/s`,
    );
  }
});

test("a vault (the core's verb) played over the top in step with it, on into the run", () => {
  const f = jumpRun({
    v: 3.6,
    secs: 7,
    verb: (t) => (t > 4.5 && t < 5.1 ? { kind: "vault", t: (t - 4.5) / 0.6 } : null),
  });
  const seq = statesOf(f);
  assert.ok(seq.includes("verb"), seq.join(" "));
  assert.equal(f[f.length - 1].o.state, "move");
  assert.equal(f.find((x) => x.o.state === "verb")?.o.bridge, false);
  // (a mantle has no clip of the graph's: the caller's to pose)
  const g = jumpRun({ v: 0, secs: 3, verb: (t) => (t > 1 && t < 2 ? { kind: "mantle", t: t - 1 } : null) });
  assert.ok(g.some((x) => x.o.bridge));
  assert.equal(g[g.length - 1].o.state, "idle");
});

// ── phase 6: Flowmotion and the climbs on the new runtime
test("every Flowmotion move, the climbs, the slide, the dash, the spin and the flip: posed, in and out, no pops", () => {
  const moves: [In["flow"], number][] = [
    [{ kind: "wallside", t: 0, side: 1, speed: 5 }, 1.2],
    [{ kind: "wallside", t: 0, side: -1, speed: 5 }, 1.2],
    [{ kind: "wallrun", t: 0, speed: 5 }, 0.8],
    [{ kind: "grind", t: 0, speed: 4 }, 1.5],
    [{ kind: "hang", t: 0, top: 1.45 }, 1.5],
    [{ kind: "climb", t: 0, top: 1.45 }, 0.34],
    [{ kind: "mantle", t: 0, top: 1.3 }, 0.6],
    // (plan 137 phase 15: the slide over the world's own — KH_FEEL's slide 1.2 s — Mixamo's played over it)
    [{ kind: "slide", t: 0 }, 1.2],
    [{ kind: "swing", t: 0, side: 1, r: 0.4 }, 1.2],
    [{ kind: "spin", t: 0 }, 0.6],
    // (plan 137 phase 15: the double jump's captured flip over its flight in the world — the jump kind "flip"'s
    // 0.76 s — not the procedural turn's half second)
    [{ kind: "flip", t: 0 }, 0.8],
    [{ kind: "adash", t: 0 }, 0.18],
  ];
  for (const [f, len] of moves) {
    if (!f) continue;
    const g = new LocoGraph(P);
    const dt = 1 / 120;
    const frames: { t: number; o: ReturnType<LocoGraph["update"]>; d: ReturnType<LocoGraph["debug"]> }[] = [];
    const norm = ["climb", "mantle", "slide", "spin", "flip", "adash"].includes(f.kind);
    for (let t = 0; t < 1 + len + 1.5; t += dt) {
      const into = t - 1;
      const on = into >= 0 && into < len;
      const r = g.update(dt, {
        speed: 0,
        air: { up: false, vz: 0, above: 0, takeoff: -1 },
        flow: on ? { ...f, t: norm ? into / len : into } : null,
      });
      frames.push({ t, o: { ...r, pose: { ...r.pose } }, d: g.debug() });
      if (on) {
        assert.equal(r.state, "flow", `${f.kind}: ${r.state}`);
        assert.equal(r.bridge, false, `${f.kind} bridged`);
        assert.ok(r.feet?.every(Number.isFinite), `${f.kind}: feet`);
      }
    }
    const mid = frames[Math.round((1 + len / 2) * 120)].o;
    if (f.kind === "wallside")
      assert.ok(Math.sign(mid.feet?.[0] ?? 0) === (f.side ?? 1), `${f.kind}: feet off the wall's side`);
    if (f.kind === "wallrun")
      assert.ok((mid.feet?.[2] ?? 0) > 0.2 || (mid.feet?.[5] ?? 0) > 0.2, "wallrun: no foot up in front on the wall");
    if (f.kind === "hang") assert.ok(Math.abs((mid.hands?.L?.at[1] ?? 0) - 1.45) < 1e-6, "hang: hands not on the edge");
    if (f.kind === "swing") assert.ok((mid.hands?.L?.w ?? 0) > 0.9, "swing: hands not on the pole");
    assert.equal(frames[frames.length - 1].o.state, "idle", `${f.kind}: ended ${frames[frames.length - 1].o.state}`);
    // (the moves' own speeds — a spin's or a flip's whole turn in half a second — aren't pops: only the blends in and
    // out of them are judged, the frames either side of each)
    const edges = frames.filter((x) => Math.abs(x.t - 1) < 0.1 || Math.abs(x.t - (1 + len)) < 0.2);
    const bad = airPops(frames).filter((line) => {
      const t = Number(line.match(/@([\d.]+)/)?.[1]);
      return edges.some((x) => Math.abs(x.t - t) < 1e-3);
    });
    assert.deepEqual(
      // (the spin's arms and hips swing as fast as it turns; the slide's hips drop as fast as Mixamo's slider went down)
      bad.filter(
        (x) =>
          !(/^(shoulder|elbow|wrist|hips)/.test(x) && f.kind === "spin") && !(/^hips/.test(x) && f.kind === "slide"),
      ),
      [],
      f.kind,
    );
  }
});

// ── phase 8: a push taken on her feet
test("a push on her feet: she stumbles the way she's pushed, turned onto it, and stands again — no pops", () => {
  for (const [px, pz] of [
    [0, 2.2],
    [0, -2.2],
    [2.2, 0],
    [-2.2, 0],
  ]) {
    const push = { x: px, z: pz };
    const f = drive((t) => ({ speed: 0, push: t >= 1 && t < 1.2 ? push : null }), 4);
    const seq = seqOf(f);
    assert.deepEqual(seq, ["idle", "stagger", "idle"], `pushed ${px},${pz}: ${seq.join(" → ")}`);
    const a = f.findIndex((x) => x.o.state === "stagger");
    const b = f.findLastIndex((x) => x.o.state === "stagger");
    const dx = f[b].x - f[a].x;
    const dz = f[b].z - f[a].z;
    // (carried a good half metre or more, within 40° of the push)
    const off = Math.abs(
      Math.atan2(Math.sin(Math.atan2(dx, dz) - Math.atan2(px, pz)), Math.cos(Math.atan2(dx, dz) - Math.atan2(px, pz))),
    );
    assert.ok(Math.hypot(dx, dz) > 0.5, `pushed ${px},${pz}: carried ${Math.hypot(dx, dz).toFixed(2)} m`);
    assert.ok(off < 0.7, `pushed ${px},${pz}: went ${(off * 57.3).toFixed(0)}° off it`);
    assert.deepEqual(pops(f), [], `pushed ${px},${pz}`);
  }
});

// ── phase 15: Shift's sprint
test("(phase 15) the run is the run's; sprinting (Shift held) Mixamo's sprint, in and out in step, no pops", () => {
  const sprint = (t: number) => t > 4 && t < 8;
  const f = drive((t) => ({ speed: t < 1 ? 0 : sprint(t) ? 8.2 : t < 10 ? 5 : 0, sprint: sprint(t) }), 13);
  const at = (t: number) => f[Math.round(t * 120)];
  assert.doesNotMatch(at(3.5).d.clip, /sprintmx/, `running with W: ${at(3.5).d.clip}`);
  assert.match(at(7.5).d.clip, /sprintmx/, `sprinting: ${at(7.5).d.clip}`);
  assert.doesNotMatch(at(9.5).d.clip, /sprintmx/, `back to the run: ${at(9.5).d.clip}`);
  // (the captured sprint's own speeds aside — its knee, its arms, its bounce: `pops` allows them)
  assert.deepEqual(pops(f), []);
});

test("(round 15) run into a wall at the world's pace — still pushed, the body not going — she stands, no steps on the spot", () => {
  for (const sprint of [false, true]) {
    const g = new LocoGraph(P);
    const dt = 1 / 120;
    let at = -1;
    for (let t = 0; t < 5; t += dt) {
      const blocked = t > 2;
      const o = g.update(dt, {
        speed: sprint ? 8.2 : 5,
        actual: blocked ? undefined : sprint ? 8.2 : 5,
        sprint,
        quick: true,
        blocked,
      });
      if (blocked && o.state === "idle" && at < 0) at = t - 2;
      if (at >= 0) assert.equal(o.state, "idle", `back to ${o.state} while still blocked`);
    }
    assert.ok(at >= 0 && at < 0.1, `stood ${at.toFixed(2)} s after (sprint ${sprint})`);
  }
});
