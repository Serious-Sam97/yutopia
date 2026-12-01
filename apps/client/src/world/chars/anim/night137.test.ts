// Plan 137 phase 11 — the night from captures (night137.ts): today's contracts kept (feel.test's phase 7 and 8 — struck
// from ahead the trunk thrown back, from behind forward, the arms up to guard; crawling, a planted hand stays put; a beam
// from a side, that arm over the face and the body turned from it), each move the capture's (not today's keyed), each
// smooth through its time, nothing not a number.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion } from "three";
import type { Pose } from "../rig";
import { setActsPack } from "./acts137";
import { decodePack } from "./mocap";
import * as K from "./night";
import * as N from "./night137";

setActsPack(
  decodePack(JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8"))),
);
const q = (e: number[] | undefined) => new Quaternion().setFromEuler(new Euler(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0));
const turn = (a: Pose, b: Pose, j: string) => q(a[j as never]).angleTo(q(b[j as never]));

test("today's contracts: struck thrown from the blow and guarding; a planted hand stays; a beam covered, turned from", () => {
  const ahead = N.hit2(0, 0.15, 1);
  const behind = N.hit2(Math.PI, 0.15, 1);
  assert.ok((ahead.add.spine?.[0] ?? 0) < -0.1 && (behind.add.spine?.[0] ?? 0) > 0.05);
  assert.ok(ahead.w > 0.8 && (ahead.guard.shoulderL?.[0] ?? 0) < -1, `guard ${ahead.guard.shoulderL}`);
  const v = 0.6;
  let worst = 0;
  let was: number | null = null;
  for (let i = 0; i < 100; i++) {
    const t = i / 120;
    const h = N.crawl2(((t * v) / 0.42) % 1, t, true).hands.R;
    assert.ok(h);
    const world = h.at[2] + t * v;
    if (h.at[1] < 0.04 && was !== null) worst = Math.max(worst, Math.abs(world - was) * 120);
    was = h.at[1] < 0.04 ? world : null;
  }
  assert.ok(worst < 0.05, `a planted hand slides ${worst.toFixed(2)} m/s`);
  const l = N.shade2("recoil", 0.5, 3, false, 1.2).m.pose;
  const r = N.shade2("recoil", 0.5, 3, false, -1.2).m.pose;
  assert.ok((l.shoulderL?.[0] ?? 0) < -1.5 && (r.shoulderR?.[0] ?? 0) < -1.5);
  assert.ok((l.spine?.[1] ?? 0) < 0 && (r.spine?.[1] ?? 0) > 0);
});

const MOVES: [string, (t: number) => Pose, (t: number) => Pose][] = [
  [
    "torch",
    (t) => N.torch2(0.3 * Math.sin(t), 0, t, 0.6, t * 0.25).pose,
    (t) => K.torch2(0.3 * Math.sin(t), 0, t, 0.6, t * 0.25).pose,
  ],
  [
    "crawl",
    (t) => N.crawl2(((t * 0.6) / 0.42) % 1, t, true).m.pose,
    (t) => K.crawl2(((t * 0.6) / 0.42) % 1, t, true).m.pose,
  ],
  ["kneel", (t) => N.kneel2(t, 0.5).m.pose, (t) => K.kneel2(t, 0.5).m.pose],
  ["bonnet", (t) => N.bonnet2(t).m.pose, (t) => K.bonnet2(t).m.pose],
  ...(["lurch", "lurk", "windup", "strike", "recoil", "exposed"] as const).map(
    (k) =>
      [
        `shade ${k}`,
        (t: number) => N.shade2(k, t, 4, k === "lurch").m.pose,
        (t: number) => K.shade2(k, t, 4, k === "lurch").m.pose,
      ] as [string, (t: number) => Pose, (t: number) => Pose],
  ),
];

test("each move the capture's — its trunk, head or an arm off today's — finite, and smooth through its time", () => {
  for (const [name, f, old] of MOVES) {
    let most = 0;
    for (let t = 0.2; t < 3; t += 0.31)
      for (const j of ["spine", "chest", "neck", "head", "shoulderL", "shoulderR", "thighL"])
        most = Math.max(most, turn(f(t), old(t), j));
    assert.ok(most > 0.05, `${name}: no more than ${most.toFixed(3)} rad off today's`);
    let was = f(0);
    // (60 Hz; the shadowed's held beats and their strike are quick — a swing ~25 rad/s; a crawl's cycle joins in a
    // frame's fold)
    for (let t = 1 / 60; t < 4; t += 1 / 60) {
      const now = f(t);
      // (the shadowed's time held a beat lets go at once — its glitch, on purpose: that frame skipped)
      const caught = name.startsWith("shade") && N.glitch(t, 4) - N.glitch(t - 1 / 60, 4) > 1.5 / 60;
      if (caught) {
        was = now;
        continue;
      }
      for (const [j, e] of Object.entries(now)) {
        assert.ok((e as number[]).every(Number.isFinite), `${name}: ${j} @${t.toFixed(2)}`);
        if (/^(fingers|index|thumb)/.test(j)) continue;
        const d = turn(was, now, j);
        // (a flinch from a beam throws the hands up ~35 rad/s)
        const lim = /^(shoulder|elbow|wrist)/.test(j)
          ? name.startsWith("shade")
            ? 0.6
            : 0.45
          : name.startsWith("shade")
            ? 0.3
            : 0.2;
        assert.ok(d < lim, `${name}: ${j} ${d.toFixed(3)} rad @${t.toFixed(2)}`);
      }
      was = now;
    }
  }
});
