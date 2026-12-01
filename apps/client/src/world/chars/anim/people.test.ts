// Plan 137 phase 10 — people: a crowd where no two walk alike (each person's style from who they are, and their own
// small ways on top), the styles following the traits (the old shuffle, the broad and heavy walk heavyset more often),
// and the moods (hurt, tired, cold, scared) changing a walk and a stand, eased in with no pops.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion } from "three";
import { LocoGraph, MOODS, type Mood } from "./graph";
import { decodePack } from "./mocap";
import { personSet, type Traits } from "./people";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const q = (e: number[] | undefined) => new Quaternion().setFromEuler(new Euler(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0));
const PERSONAS = ["calm", "bouncy", "heavy", "brisk", "tired", "old"];
const BUILDS = ["slim", "regular", "broad"];
const traitsOf = (i: number): Traits => ({
  gender: i % 2 ? "feminine" : "masculine",
  build: BUILDS[(i * 7) % 3],
  age: ((i * 0.618) % 1) * 0.9,
  persona: PERSONAS[(i * 5) % 6],
  seed: i + 1,
});

/** A person walking at their own speed a while: their walk's look, measured over its last 3 s at 120 Hz. */
function walkOf(t: Traits, mood?: Partial<Record<Mood, number>>, secs = 7, ramp = 0) {
  const ps = personSet(P, t);
  const g = new LocoGraph(P, ps.set, t.seed);
  const dt = 1 / 120;
  const f: { pose: Record<string, number[]>; lift: number[] }[] = [];
  for (let s = 0; s < secs; s += dt) {
    const m =
      mood && ramp
        ? Object.fromEntries(Object.entries(mood).map(([k, v]) => [k, v * Math.min(1, Math.max(0, (s - 2) / ramp))]))
        : mood;
    const o = g.update(dt, { speed: s > 0.5 ? ps.walkSpeed : 0, mood: m });
    f.push({ pose: { ...o.pose } as never, lift: [...o.lift] });
  }
  const tail = f.slice(-360);
  const mean = (j: string, k: number) => tail.reduce((a, x) => a + (x.pose[j]?.[k] ?? 0), 0) / tail.length;
  const range = (j: string, k: number) => {
    const v = tail.map((x) => x.pose[j]?.[k] ?? 0);
    return Math.max(...v) - Math.min(...v);
  };
  // (the cadence: how often the left thigh swings through its middle, per second)
  const mid = mean("thighL", 0);
  let cross = 0;
  for (let i = 1; i < tail.length; i++)
    if ((tail[i - 1].pose.thighL?.[0] ?? 0) < mid !== (tail[i].pose.thighL?.[0] ?? 0) < mid) cross++;
  return {
    style: ps.style,
    look: {
      speed: ps.walkSpeed,
      cadence: cross / 2 / 3,
      lean: mean("spine", 0) + mean("chest", 0),
      head: mean("neck", 0),
      swing: range("shoulderL", 0),
      elbow: mean("elbowL", 0),
      sway: range("hips", 2),
      toe: mean("thighL", 1) - mean("thighR", 1),
      wide: mean("shoulderL", 2) - mean("shoulderR", 2),
    },
    frames: f,
  };
}
/** the least difference a watcher sees in each (rad, m/s, Hz) */
const JND = {
  speed: 0.1,
  cadence: 0.12,
  lean: 0.03,
  head: 0.04,
  swing: 0.06,
  elbow: 0.08,
  sway: 0.015,
  toe: 0.04,
  wide: 0.03,
};

test("a crowd of 40, no two walking alike", () => {
  const crowd = Array.from({ length: 40 }, (_, i) => walkOf(traitsOf(i)));
  const styles = new Set(crowd.map((c) => c.style));
  assert.ok(styles.size >= 12, `only ${styles.size} styles among 40`);
  const alike: string[] = [];
  for (let a = 0; a < crowd.length; a++)
    for (let b = a + 1; b < crowd.length; b++) {
      if (crowd[a].style !== crowd[b].style) continue;
      const k = (Object.keys(JND) as (keyof typeof JND)[]).find(
        (n) => Math.abs(crowd[a].look[n] - crowd[b].look[n]) >= JND[n],
      );
      if (!k) alike.push(`${a} and ${b} (${crowd[a].style})`);
    }
  assert.deepEqual(alike, []);
});

test("the styles follow who they are: the old shuffle, the broad and heavy walk heavyset more often", () => {
  const old = personSet(P, { gender: "feminine", build: "slim", age: 0.85, persona: "calm", seed: 3 });
  assert.ok(["walk-old", "walk-slidefeet", "walk-armsbehindback"].includes(old.style), old.style);
  let heavy = 0;
  for (let s = 1; s <= 40; s++)
    if (
      personSet(P, { gender: "masculine", build: "broad", age: 0.4, persona: "heavy", seed: s }).style ===
      "walk-heavyset"
    )
      heavy++;
  assert.ok(heavy >= 16, `heavyset ${heavy} of 40`);
  // (a slim young bouncy woman never walks the old's shuffle)
  for (let s = 1; s <= 40; s++)
    assert.notEqual(
      personSet(P, { gender: "feminine", build: "slim", age: 0.2, persona: "bouncy", seed: s }).style,
      "walk-old",
    );
});

test("each mood changes her walk and her stand, eased in with no pops", () => {
  const t = traitsOf(4);
  const base = walkOf(t);
  for (const k of Object.keys(MOODS) as Mood[]) {
    const m = walkOf(t, { [k]: 1 });
    const moved = (Object.keys(JND) as (keyof typeof JND)[]).filter(
      (n) => n !== "speed" && Math.abs(m.look[n] - base.look[n]) >= JND[n] * 2,
    );
    assert.ok(moved.length >= 1, `${k}: the walk unchanged`);
    // (ramped in over 2 s from 2 s on, walking: no joint jumps a frame — 120 Hz; a mood's walk played at her speed —
    // the scared walk's own a careful 0.46 m/s, nearly doubled — swings the knees a quickened walk's ~15 rad/s)
    const r = walkOf(t, { [k]: 1 }, 6, 2);
    for (let i = 1; i < r.frames.length; i++)
      for (const j of Object.keys(r.frames[i].pose)) {
        const d = q(r.frames[i - 1].pose[j]).angleTo(q(r.frames[i].pose[j]));
        assert.ok(
          d < (/^(shoulder|elbow|wrist|ankle|toe)/.test(j) ? 0.16 : /^(thigh|knee)/.test(j) ? 0.14 : 0.12),
          `${k}: ${j} ${d.toFixed(3)} @${(i / 120).toFixed(2)}`,
        );
      }
  }
  // (standing: each mood's stand over hers)
  for (const k of Object.keys(MOODS) as Mood[]) {
    const g = new LocoGraph(P, personSet(P, t).set, t.seed);
    const g0 = new LocoGraph(P, personSet(P, t).set, t.seed);
    let most = 0;
    for (let s = 0; s < 3; s += 1 / 60) {
      const a = g.update(1 / 60, { speed: 0, mood: { [k]: 1 } });
      const b = g0.update(1 / 60, { speed: 0 });
      if (s > 2)
        for (const j of ["spine", "neck", "shoulderL", "shoulderR"])
          most = Math.max(most, q(a.pose[j as never]).angleTo(q(b.pose[j as never])));
    }
    assert.ok(most > 0.08, `${k}: her stand unchanged (${most.toFixed(3)})`);
  }
});

test("each of the crowd sets off, walks at their own speed and stops — never a jog, no pops", () => {
  const dt = 1 / 120;
  for (let i = 0; i < 40; i++) {
    const t = traitsOf(i);
    const ps = personSet(P, t);
    const g = new LocoGraph(P, ps.set, t.seed);
    let was: Record<string, number[]> | null = null;
    let wasL: number[] | null = null;
    const seen = new Set<string>();
    for (let s = 0; s < 9; s += dt) {
      const o = g.update(dt, { speed: s > 0.5 && s < 6 ? ps.walkSpeed : 0 });
      seen.add(g.debug().clip);
      const pose = o.pose as Record<string, number[]>;
      if (was && wasL)
        for (const j of Object.keys(pose)) {
          const d = q(was[j]).angleTo(q(pose[j]));
          // (an arm's quick swing in an elated or proud walk ~19 rad/s, a foot's push-off quickened by a brisk pace; the
          // legs and trunk the graph's own limits)
          assert.ok(
            d < (/^(shoulder|elbow|wrist|toe|ankle)/.test(j) ? 0.16 : 0.12),
            `${i} (${ps.style}): ${j} ${d.toFixed(3)} @${s.toFixed(2)}`,
          );
        }
      if (wasL) {
        const dl = Math.hypot(...o.lift.map((v, k) => v - (wasL as number[])[k]));
        assert.ok(dl < 0.012, `${i} (${ps.style}): the hips ${(dl * 100).toFixed(2)} cm @${s.toFixed(2)}`);
      }
      was = pose;
      wasL = [...o.lift];
    }
    assert.ok(![...seen].some((c) => /jog|run/.test(c)), `${i} (${ps.style}) jogged: ${[...seen].join(", ")}`);
    assert.ok(
      [...seen].some((c) => c.includes(ps.style)),
      `${i}: never walked ${ps.style}`,
    );
  }
});

test("(phase 15) each of the crowd asked to turn round on the move, and on the spot: no set without pivots or turns fails", () => {
  const dt = 1 / 60;
  for (let i = 0; i < 40; i++) {
    const t = traitsOf(i);
    const ps = personSet(P, t);
    for (const crouch of [false, true]) {
      const g = new LocoGraph(P, ps.set, t.seed);
      for (let s = 0; s < 6; s += dt) {
        const o = g.update(dt, {
          speed: s > 0.3 && s < 4 ? ps.walkSpeed : 0,
          // (round the other way at 2 s, a quarter turn asked standing at 5 s)
          face: s > 2 && s < 2.4 ? Math.PI * 0.9 : s > 5 && s < 5.3 ? 1.2 : 0,
          crouch,
        });
        for (const v of Object.values(o.pose).flat()) assert.ok(Number.isFinite(v), `${i} ${crouch} @${s.toFixed(2)}`);
      }
    }
  }
});

test("(phase 15) crouched on the sprint and up again: no group past the crouch's own (it threw in the world)", () => {
  const t = traitsOf(2);
  const ps = personSet(P, t);
  const g = new LocoGraph(P, ps.set, t.seed);
  for (let s = 0; s < 6; s += 1 / 60) {
    const o = g.update(1 / 60, {
      speed: s > 0.3 ? 8.2 : 0,
      crouch: s > 3 && s < 4.5,
      quick: true,
      actual: s > 0.5 ? 8.2 : 0,
    });
    for (const v of Object.values(o.pose).flat()) assert.ok(Number.isFinite(v));
  }
});

test("(round 15) a player stands in Mixamo's idle: weight shifts, bored the warm-ups, out of action one, low the sad one", () => {
  const base: Traits = { gender: "masculine", build: "regular", age: 0.3, persona: "calm", seed: 7 };
  // (the cast keep their own ways of standing)
  const npc = personSet(P, base).set;
  assert.equal(npc.smart, undefined);
  assert.ok(!npc.idle.startsWith("mxidle"));
  const who = personSet(P, { ...base, player: true });
  assert.equal(who.set.idle, "mxidle");
  const g = new LocoGraph(P, who.set, 7);
  const dt = 1 / 60;
  const seen: [number, string][] = [];
  let last = "";
  for (let t = 0; t < 75; t += dt) {
    const run = t > 40 && t < 44.5;
    const o = g.update(dt, {
      speed: run ? 5 : 0,
      actual: run ? 5 : 0,
      sprint: run,
      quick: true,
      action: t > 58 && t < 59 ? 1 : 0,
      mood: { tired: t > 64 ? 1 : 0 },
    });
    const c = g.debug().clip.replace(/-m$/, "");
    if (o.state === "fidget" && c !== last) seen.push([t, c]);
    last = o.state === "fidget" ? c : "";
  }
  const at = (a: number, b: number) => seen.filter(([t]) => t >= a && t < b).map(([, c]) => c);
  // (a short wait: only the weight shift)
  assert.ok(at(0, 30).length >= 1 && at(0, 30).every((c) => c === "mxidle-neutral"), `0–30 s: ${at(0, 30)}`);
  // (bored past 30 s: a warm-up)
  assert.ok(
    at(30, 40).some((c) => /warrior|offensive/.test(c)),
    `30–40 s: ${at(30, 40)}`,
  );
  // (stood after a sprint: shaken off within a second or two)
  assert.ok(
    at(44.5, 47).some((c) => /warrior|offensive/.test(c)),
    `after the sprint: ${at(44.5, 47)}`,
  );
  // (tired: the sad one, soon)
  assert.ok(at(64, 68).includes("mxidle-sad"), `tired: ${at(64, 68)}`);
});

test("(round 15) hands full — a gun, a drink, the phone — no warm-up swings them; the weight shift still comes", () => {
  const who = personSet(P, { gender: "feminine", build: "regular", age: 0.3, persona: "calm", seed: 3, player: true });
  const g = new LocoGraph(P, who.set, 3);
  const dt = 1 / 60;
  const seen = new Set<string>();
  for (let t = 0; t < 75; t += dt) {
    const run = t > 40 && t < 44.5;
    const o = g.update(dt, { speed: run ? 5 : 0, actual: run ? 5 : 0, sprint: run, quick: true, hands: true });
    if (o.state === "fidget") seen.add(g.debug().clip.replace(/-m$/, ""));
  }
  assert.ok(![...seen].some((c) => /warrior|offensive/.test(c)), `hands full: ${[...seen]}`);
  assert.ok(seen.has("mxidle-neutral"), `hands full: ${[...seen]}`);
});
