// Plan 137 phase 9 — the captured acts (acts137.ts): each act the capture's (its trunk and head not today's keyed
// ones), each smooth through its time (no pops), sitting down, sat a minute, up again smooth on a low, a chair's and
// a high seat; leaning puts both hands on the counter, picking up the right hand on the thing at the bottom, a door
// the hand on its handle and through. (The props' contracts — every seat, every use's parts, the keys, the sip — are
// the tp/*.137.test.ts copies of today's tests.)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion } from "three";
import type { Pose } from "../rig";
import * as K from "./acts";
import * as A from "./acts137";
import { decodePack } from "./mocap";

A.setActsPack(
  decodePack(JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8"))),
);
const q = (e: number[] | undefined) => new Quaternion().setFromEuler(new Euler(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0));
const turn = (a: Pose, b: Pose, j: string) => q(a[j as never]).angleTo(q(b[j as never]));

const ACTS: [string, (t: number) => K.Act][] = [
  ...["coffee", "water", "icecream", "arcade", "gamepad", "piano", "whiteboard", "computer"].map(
    (w) => [`busy ${w}`, (t: number) => A.busy2(w, t, 0.3)] as [string, (t: number) => K.Act],
  ),
  ...["text", "call", "photo", "selfie"].map(
    (s) => [`phone ${s}`, (t: number) => A.phone2(s, "peace", t, s === "call", 0.3)] as [string, (t: number) => K.Act],
  ),
  ...["wave", "clap", "laugh", "fire", "coffee"].map(
    (e) => [`emote ${e}`, (t: number) => A.emote2(e, t)] as [string, (t: number) => K.Act],
  ),
  ...["handshake", "give", "wave"].map(
    (w) => [`together ${w}`, (t: number) => A.together2(w, Math.min(1, t / 4), 0.4)] as [string, (t: number) => K.Act],
  ),
  ["hold, sipping", (t) => A.hold2(Math.max(0, Math.sin(t)) ** 2, t)],
];
const OLD: Record<string, (t: number) => K.Act> = {};
for (const [name] of ACTS) {
  const [k, w] = name.split(" ");
  OLD[name] =
    k === "busy"
      ? (t) => K.busy2(w, t, 0.3)
      : k === "phone"
        ? (t) => K.phone2(w, "peace", t, w === "call", 0.3)
        : k === "emote"
          ? (t) => K.emote2(w, t)
          : k === "together"
            ? (t) => K.together2(w, Math.min(1, t / 4), 0.4)
            : (t) => K.hold2(Math.max(0, Math.sin(t)) ** 2, t);
}

test("each act moves as captured: its trunk, head or a free arm not today's", () => {
  for (const [name, f] of ACTS) {
    let most = 0;
    for (let t = 0.3; t < 4; t += 0.37) {
      const a = f(t).pose;
      const b = OLD[name](t).pose;
      for (const j of ["spine", "chest", "neck", "head", "shoulderL", "shoulderR"])
        most = Math.max(most, turn(a, b, j));
    }
    assert.ok(most > 0.05, `${name}: no more than ${most.toFixed(3)} rad off today's`);
  }
});

test("each act is smooth through its time: no joint jumps a frame", () => {
  const dt = 1 / 60;
  for (const [name, f] of ACTS) {
    let was = f(0).pose;
    let wasH = OLD[name](0).hands;
    const snapped = { L: 0, R: 0 };
    for (let t = dt; t < 8; t += dt) {
      const now = f(t).pose;
      // (where today's act snaps a hand's target on or off in a frame — its whiteboard's at 6 s — the IK takes the hand
      // there at once in both; that arm's frame is today's jump, not this one's)
      const h = OLD[name](t).hands;
      // (its frame and the next: the time steps add up a hair off its own)
      const snapNow = { L: false, R: false };
      for (const S of ["L", "R"] as const) {
        snapNow[S] = Math.abs((h?.[S]?.w ?? 0) - (wasH?.[S]?.w ?? 0)) > 0.2;
        if (snapNow[S]) snapped[S] = 2;
      }
      const snap = (S: "L" | "R") => snapped[S] > 0;
      wasH = h;
      for (const j of Object.keys(now)) {
        if (/^(fingers|index|thumb)/.test(j)) continue;
        if (/^(shoulder|elbow|wrist)L$/.test(j) && snap("L")) continue;
        if (/^(shoulder|elbow|wrist)R$/.test(j) && snap("R")) continue;
        const d = turn(was, now, j);
        // (an arm's quick gesture — a clap, a wave — to ~15 rad/s; a one-shot that plays round joins in a frame's
        // blend: allowed its first instant)
        // (the emotes' arms their captures' own: a wave's wrist flicks ~22 rad/s, a laugh flings an arm out ~35)
        const lim = /^(shoulder|elbow|wrist)/.test(j) ? (name.startsWith("emote") ? 0.7 : 0.3) : 0.15;
        assert.ok(d < lim, `${name}: ${j} ${d.toFixed(3)} rad @${t.toFixed(2)}`);
      }
      was = now;
      snapped.L--;
      snapped.R--;
    }
  }
});

test("sat down, sat a while, up again — on a low seat, a chair's, a high one: smooth, the hips onto it", () => {
  for (const drop of [-0.2, -0.36, -0.5]) {
    const seat = { drop, floor: 0 };
    const dt = 1 / 60;
    const frames: { pose: Pose; y: number }[] = [];
    for (let t = 0; t < 30; t += dt) {
      const rising = t > 27;
      const u = rising ? Math.max(0, 1 - (t - 27) / 1.7) : Math.min(1, t / 1.9);
      const a = A.sit2(u, rising, Math.max(0, t - 1.9), false, seat, 0.3);
      frames.push({ pose: a.pose, y: (a.lift?.[1] ?? 0) + drop * (a.settle ?? 0) });
      if (t > 3 && t < 26) assert.ok(Math.abs((a.settle ?? 0) - 1) < 1e-6, `sat on it at ${t.toFixed(1)}`);
    }
    assert.ok(Math.abs(frames[0].y) < 0.02, `standing first: ${frames[0].y.toFixed(3)}`);
    for (let i = 1; i < frames.length; i++) {
      for (const j of Object.keys(frames[i].pose)) {
        if (/^(fingers|index|thumb)/.test(j)) continue;
        const d = turn(frames[i - 1].pose, frames[i].pose, j);
        assert.ok(
          d < (/^(shoulder|elbow|wrist)/.test(j) ? 0.3 : 0.2),
          `drop ${drop}: ${j} ${d.toFixed(3)} @${(i * dt).toFixed(2)}`,
        );
      }
      const dy = Math.abs(frames[i].y - frames[i - 1].y);
      assert.ok(dy < 0.03, `drop ${drop}: the hips ${(dy * 100).toFixed(1)} cm in a frame @${(i * dt).toFixed(2)}`);
    }
  }
});

test("leant on a counter both hands on it; picked up, the right hand on the thing; a door's handle, pushed", () => {
  const l = A.lean2(0.94, 2);
  for (const S of ["L", "R"] as const) {
    const h = l.hands?.[S];
    assert.ok(h && h.w === 1 && Math.abs(h.at[1] - 0.97) < 0.01, `lean: the ${S} hand on its top`);
  }
  assert.ok((l.pose.spine?.[0] ?? 0) + (l.pose.chest?.[0] ?? 0) + (l.pose.hips?.[0] ?? 0) > 0.3, "leant over it");
  const item: [number, number, number] = [-0.18, 0.08, 0.42];
  const p = A.pickup2(0.45, item);
  assert.ok(p.hands?.R && p.hands.R.w > 0.95, "the hand on it at the bottom");
  assert.ok((p.lift?.[1] ?? 0) < -0.3, `squatted down: the hips ${(p.lift?.[1] ?? 0).toFixed(2)}`);
  assert.ok(!A.pickup2(0.05, item).hands && !A.pickup2(0.95, item).hands, "not before, not after");
  const d0 = A.door2(0.3, [-0.2, 1, 0.5]).hands?.R;
  const d1 = A.door2(0.8, [-0.2, 1, 0.5]).hands?.R;
  assert.ok(d0 && d1 && d0.w > 0.95 && d1.at[2] - d0.at[2] > 0.15, "on the handle, pushed through");
});
