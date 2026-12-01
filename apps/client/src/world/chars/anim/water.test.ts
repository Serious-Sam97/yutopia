// Plan 137 phase 7 — the swim on the real pack: each mode lies as it should (the strokes flat and face down at the
// surface, treading upright with her shoulders at it, a dive head first), the strokes loop without a seam, and the
// graph goes between them — treading, a stroke, another, a duck dive, under, up, a dive in from standing — with no
// pops; wading deep, her arms come up out of the water.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import { LocoGraph } from "./graph";
import { decodePack } from "./mocap";
import { DIVE_S, DUCK_S, SEA, STROKE, type WaterIn, type WaterMode, waterPose } from "./water";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const q = (e: number[] | undefined) => new Quaternion().setFromEuler(new Euler(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0));
const angle = (a: number[] | undefined, b: number[] | undefined) => q(a).angleTo(q(b));
const REST = P.rig?.hips ?? [0, 0.966, -0.083];

test("each mode poses: the strokes flat and face down at the surface, treading upright, a dive head first", () => {
  for (const mode of ["breast", "crawl"] as WaterMode[])
    for (let c = 0; c < 2; c += 0.05) {
      const k = waterPose(P, { mode, t: c });
      assert.ok(k, mode);
      const h = q(k.pose.hips);
      const up = new Vector3(0, 1, 0).applyQuaternion(h);
      const belly = new Vector3(0, 0, 1).applyQuaternion(h);
      // (along her way, within 30° of level; her belly down)
      assert.ok(up.z > Math.cos((30 * Math.PI) / 180), `${mode} @${c.toFixed(2)}: trunk ${up.toArray()}`);
      assert.ok(belly.y < -0.75, `${mode} @${c.toFixed(2)}: belly ${belly.toArray()}`);
      // (her hips a hand under the surface, her feet behind them and under it)
      const hy = REST[1] + k.lift[1];
      assert.ok(hy > SEA - 0.2 && hy < SEA, `${mode}: hips ${hy.toFixed(2)}`);
      for (const f of [0, 3]) {
        assert.ok(k.feet[f + 2] < REST[2] + k.lift[2] - 0.35, `${mode} @${c.toFixed(2)}: a foot ahead`);
        assert.ok(k.feet[f + 1] < SEA + 0.05, `${mode} @${c.toFixed(2)}: a foot out of the water`);
      }
    }
  for (let t = 0; t < 3; t += 0.1) {
    const k = waterPose(P, { mode: "tread", t });
    assert.ok(k);
    const up = new Vector3(0, 1, 0).applyQuaternion(q(k.pose.hips));
    assert.ok(up.y > 0.95, "treading upright");
    // (her shoulders at the surface: the hips half a metre under it)
    const hy = REST[1] + k.lift[1];
    assert.ok(Math.abs(SEA - 0.45 - hy) < 0.05, `treading hips ${hy.toFixed(2)}`);
  }
  // (a dive: from leaning off the edge to head down into the water — past 30° under level — and level again under)
  const pitchOf = (t: number) => {
    const k = waterPose(P, { mode: "dive", t });
    assert.ok(k);
    const up = new Vector3(0, 1, 0).applyQuaternion(q(k.pose.hips));
    return Math.atan2(up.y, up.z);
  };
  assert.ok(pitchOf(0) > 1, `dive starts upright: ${pitchOf(0).toFixed(2)}`);
  assert.ok(pitchOf(0.75) < -0.5, `head first into it: ${pitchOf(0.75).toFixed(2)}`);
  assert.ok(pitchOf(1) > pitchOf(0.75) + 0.3, "levelling under");
  // (under: laid along her pitch)
  for (const p of [-0.6, 0, 0.6]) {
    const k = waterPose(P, { mode: "under", t: 0.5, pitch: p });
    assert.ok(k);
    const up = new Vector3(0, 1, 0).applyQuaternion(q(k.pose.hips));
    assert.ok(Math.abs(Math.atan2(up.y, up.z) - p) < 0.45, `under pitched ${p}: ${Math.atan2(up.y, up.z).toFixed(2)}`);
  }
});

test("the strokes loop without a seam, and none jumps inside a cycle", () => {
  for (const [mode, s] of [
    ["breast", STROKE.breast.s],
    ["crawl", STROKE.crawl.s],
    ["tread", 1 / 1],
  ] as [WaterMode, number][]) {
    const dt = 1 / 120;
    const step = mode === "tread" ? dt : dt / s;
    let worst = 0;
    let at = "";
    let was = waterPose(P, { mode, t: 0 });
    for (let t = step; t < (mode === "tread" ? 6 : 4.5); t += step) {
      const k = waterPose(P, { mode, t });
      assert.ok(k && was);
      for (const j of Object.keys(k.pose)) {
        // (the arms' own speed allowed as the graph's tests allow it: a stroke's insweep ~18 rad/s)
        const a = angle(was.pose[j as never], k.pose[j as never]) * (/^(shoulder|elbow|wrist)/.test(j) ? 0.75 : 1);
        if (a > worst) {
          worst = a;
          at = `${j} @${t.toFixed(3)}`;
        }
      }
      was = k;
    }
    // (an arm's fastest through a stroke ~14 rad/s; a seam far more)
    assert.ok(worst < 0.13, `${mode}: ${worst.toFixed(3)} rad in a frame, ${at}`);
  }
});

/** The graph driven through the water, frame by frame at 120 Hz. */
function swim(script: (t: number) => { speed?: number; swim?: WaterIn | null; wade?: number }, secs: number) {
  const g = new LocoGraph(P);
  const dt = 1 / 120;
  const out: { t: number; o: ReturnType<LocoGraph["update"]>; clip: string }[] = [];
  for (let t = 0; t < secs; t += dt) {
    const s = script(t);
    const o = g.update(dt, { speed: s.speed ?? 0, swim: s.swim ?? null, wade: s.wade ?? 0 });
    out.push({
      t,
      o: { ...o, pose: { ...o.pose }, lift: [...o.lift] as [number, number, number] },
      clip: g.debug().clip,
    });
  }
  return out;
}
function pops(f: ReturnType<typeof swim>) {
  const out: string[] = [];
  for (let i = 1; i < f.length; i++) {
    for (const j of Object.keys(f[i].o.pose)) {
      const a = angle(f[i - 1].o.pose[j as never], f[i].o.pose[j as never]);
      const lim = /^(shoulder|elbow|wrist)/.test(j) ? 0.16 : 0.12;
      if (a > lim) out.push(`${j} ${a.toFixed(3)} @${f[i].t.toFixed(3)} ${f[i - 1].clip}→${f[i].clip}`);
    }
    const d = Math.hypot(...f[i].o.lift.map((v, k) => v - f[i - 1].o.lift[k]));
    if (d > 0.012) out.push(`hips ${(d * 100).toFixed(2)} cm @${f[i].t.toFixed(3)} ${f[i].clip}`);
  }
  return out;
}

test("treading, the breaststroke, the crawl, a duck dive, under, up again — no pops", () => {
  const f = swim((t) => {
    if (t < 2) return { swim: { mode: "tread", t } };
    if (t < 6) return { swim: { mode: "breast", t: (t - 2) / STROKE.breast.s } };
    if (t < 9.3) return { swim: { mode: "crawl", t: (t - 6) / STROKE.crawl.s } };
    if (t < 10) return { swim: { mode: "breast", t: (t - 9.3) / STROKE.breast.s } };
    if (t < 10 + DUCK_S) return { swim: { mode: "duck", t: (t - 10) / DUCK_S } };
    if (t < 14) {
      // (her pitch eased, as the core's is)
      const pitch = -0.3 + 0.8 * Math.min(1, Math.max(0, t - 11.5));
      return { swim: { mode: "under", t: (t - 10 - DUCK_S) / STROKE.under.s, pitch } };
    }
    return { swim: { mode: "breast", t: (t - 14) / STROKE.breast.s } };
  }, 16);
  const kinds = [...new Set(f.map((x) => x.clip))];
  assert.deepEqual(kinds, [
    "flow:swim:tread",
    "flow:swim:breast",
    "flow:swim:crawl",
    "flow:swim:duck",
    "flow:swim:under",
  ]);
  assert.deepEqual(pops(f), []);
});

test("a dive in from standing, under, up into the breaststroke; out of it standing again — no pops", () => {
  const f = swim((t) => {
    if (t < 1) return {};
    if (t < 1 + DIVE_S) return { swim: { mode: "dive", t: (t - 1) / DIVE_S } };
    if (t < 4) return { swim: { mode: "under", t: (t - 1 - DIVE_S) / STROKE.under.s, pitch: 0.3 } };
    if (t < 7) return { swim: { mode: "breast", t: (t - 4) / STROKE.breast.s } };
    return {};
  }, 9);
  const states = [...new Set(f.map((x) => x.o.state))];
  assert.deepEqual(states, ["idle", "flow"]);
  assert.equal(f[f.length - 1].o.state, "idle");
  // (the dive's own launch is as quick as a jump's: its arms flung up — allowed as the jumps' are)
  const bad = pops(f).filter((l) => {
    const t = Number(l.match(/@([\d.]+)/)?.[1]);
    const v = Number(l.match(/ ([\d.]+)( cm)? @/)?.[1]);
    const quick = (t > 1 && t < 1.5) || (t > 7 && t < 7.6);
    return !quick || (l.startsWith("hips") ? v > 3 : v > 0.3);
  });
  assert.deepEqual(bad, []);
});

test("wading deep, her arms come up out of the water, eased in", () => {
  const f = swim((t) => ({ speed: t > 0.5 ? 1 : 0, wade: t < 4 ? 0.2 : 1.1 }), 8);
  const out = (i: number) => angle(f[i].o.pose.shoulderL, [0, 0, 0]) + angle(f[i].o.pose.shoulderR, [0, 0, 0]);
  // (averaged over a stride: the arms swing either way)
  const mean = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i < b; i++) s += out(i);
    return s / (b - a);
  };
  const dry = mean(300, 460);
  const deep = mean(800, 960);
  assert.ok(deep > dry + 0.35, `arms out ${dry.toFixed(2)} → ${deep.toFixed(2)}`);
  assert.deepEqual(
    pops(f).filter((l) => !/^(thigh|knee|ankle|toe)/.test(l)),
    [],
  );
});
