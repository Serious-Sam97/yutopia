// Plan 137 phase 13 — the face: blinks 10–30 a minute at rest (more afraid), each shut and open in under 0.4 s; the eyes
// fixing a while and darting between (never quicker than a saccade), going to a look at once; talking, the jaw opens
// and shuts by syllable (3–6 a second) with pauses between phrases, still when quiet; each mood shows on its shapes; two
// people never alike.
import assert from "node:assert/strict";
import { test } from "node:test";
import { FACE_KEYS, Face, type FaceIn, MOOD_FACE } from "./face";

function run(f: Face, secs: number, i: FaceIn, dt = 1 / 60) {
  const out: { t: number; eyes: [number, number]; s: Record<string, number> }[] = [];
  for (let t = 0; t < secs; t += dt) {
    const o = f.update(dt, i);
    out.push({ t, eyes: [o.eyes[0], o.eyes[1]], s: { ...o.shapes } });
  }
  return out;
}
const blinks = (r: ReturnType<typeof run>) => {
  let n = 0;
  for (let i = 1; i < r.length; i++) if (r[i].s.blink >= 0.99 && r[i - 1].s.blink < 0.99) n++;
  return n;
};

test("blinks: 10–30 a minute at rest, more afraid; each one shut and open again quickly", () => {
  const rest = run(new Face(3), 120, {});
  const n = blinks(rest) / 2;
  assert.ok(n >= 10 && n <= 30, `${n} a minute`);
  const afraid = blinks(run(new Face(3), 120, { mood: { scared: 1 } })) / 2;
  assert.ok(afraid > n * 1.3, `afraid ${afraid} vs ${n}`);
  // (shut to open again: under 0.4 s)
  let i = rest.findIndex((x) => x.s.blink > 0.01);
  const start = rest[i].t;
  while (i < rest.length && rest[i].s.blink > 0.01) i++;
  assert.ok(rest[i].t - start < 0.4, `a blink ${(rest[i].t - start).toFixed(2)} s`);
});

test("the eyes: fixations held a while, darts between no quicker than a saccade; a look gone to at once", () => {
  const r = run(new Face(5), 30, {});
  let moves = 0;
  let still = 0;
  for (let i = 1; i < r.length; i++) {
    const d = Math.hypot((r[i].eyes[0] - r[i - 1].eyes[0]) * 0.6, (r[i].eyes[1] - r[i - 1].eyes[1]) * 0.4);
    assert.ok(d <= (8.7 / 60) * 1.01, `${(d * 60).toFixed(1)} rad/s`);
    if (d > 1e-4) moves++;
    else still++;
  }
  // (mostly fixed — darting a small part of the time — and darting at all)
  assert.ok(moves > 20 && still > moves * 4, `${moves} moving frames, ${still} still`);
  const f = new Face(5);
  run(f, 2, {});
  const o = run(f, 0.15, { look: { yaw: 0.4, pitch: 0.1 } });
  const last = o[o.length - 1].eyes;
  assert.ok(Math.abs(last[0] * 0.6 - 0.4) < 0.06 && Math.abs(last[1] * 0.4 - 0.1) < 0.06, `looked ${last}`);
});

test("talking: the jaw by syllable, 3–6 a second, pauses between phrases; quiet, still", () => {
  const r = run(new Face(7), 20, { speaking: true });
  let peaks = 0;
  let shut = 0;
  for (let i = 1; i < r.length - 1; i++) {
    if (r[i].s.talk > 0.15 && r[i].s.talk >= r[i - 1].s.talk && r[i].s.talk > r[i + 1].s.talk) peaks++;
    if (r[i].s.talk < 0.01) shut++;
  }
  assert.ok(peaks / 20 >= 3 && peaks / 20 <= 6, `${(peaks / 20).toFixed(1)} syllables a second`);
  assert.ok(shut > 30, "pauses");
  assert.ok(
    r.some((x) => x.s.lipsRound > 0.5) && r.some((x) => x.s.lipsPress > 0.5) && r.some((x) => x.s.lipsWide > 0.4),
  );
  const quiet = run(new Face(7), 5, {});
  assert.ok(quiet.every((x) => x.s.talk < 1e-6 && x.s.lipsRound < 1e-6));
});

test("each mood shows on its own shapes, and goes again", () => {
  for (const [m, want] of Object.entries(MOOD_FACE)) {
    const f = new Face(9);
    const on = run(f, 1.5, { mood: { [m]: 1 } }).at(-1) as { s: Record<string, number> };
    const top = FACE_KEYS.filter((k) => k !== "blink" && k !== "talk").sort(
      (a, b) => ((want as Record<string, number>)[b] ?? 0) - ((want as Record<string, number>)[a] ?? 0),
    )[0];
    assert.ok(on.s[top] > (want as Record<string, number>)[top] * 0.9, `${m}: ${top} ${on.s[top].toFixed(2)}`);
    const off = run(f, 2.5, {}).at(-1) as { s: Record<string, number> };
    assert.ok(off.s[top] < 0.02, `${m} gone: ${off.s[top].toFixed(3)}`);
  }
});

test("two people never glance or blink alike", () => {
  const a = run(new Face(1), 10, {});
  const b = run(new Face(2), 10, {});
  assert.notDeepEqual(
    a.map((x) => x.eyes[0].toFixed(3)),
    b.map((x) => x.eyes[0].toFixed(3)),
  );
});

test("a face for the photo (plan 173): a smile held, a wink shut through every blink; gone when let go", () => {
  const f = new Face(4);
  const sm = run(f, 3, { expr: "smile" });
  assert.ok(sm.every((x) => x.s.smile >= 1 && x.s.wink === 0));
  const wk = run(f, 6, { expr: "wink" });
  // (the winking side is blink + wink: shut through every blink, never pushed past shut)
  assert.ok(wk.every((x) => Math.abs(x.s.wink + x.s.blink - 1) < 1e-9 && x.s.smile >= 0.8));
  assert.ok(blinks(wk) > 0, "both eyes still blink over it");
  const off = run(f, 1, {}).at(-1) as { s: Record<string, number> };
  assert.equal(off.s.wink, 0);
  assert.ok(off.s.smile < 0.02);
});
