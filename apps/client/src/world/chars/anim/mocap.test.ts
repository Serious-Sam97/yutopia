// Plan 137 phase 0 — the captured clips' pack (public/life/anim/mocap.json, tools/art/anim/build.py): every clip
// decodes and samples finite; a loop joins (the frame after its last is its first, a cycle on — no jump in any
// joint, the hips or the root); each foot's ankle, where the clip has it down, stays put.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import { ANKLE, BALL } from "../moves";
import { decodePack, mirrorClip, sampleClip } from "./mocap";

const P = decodePack(
  JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8")),
);
const clips = Object.values(P.clips);
// (plan 137 phase 9: the acts — acts137.ts wears the standing ones' upper body alone, over her stand or walk, and the
// sat loops' with their legs held as they sat down: those clips' legs are never worn, nor checked)
const UPPER_ONLY =
  /^(callup|call|calldown|textup|text|textdown|photo|dial|sip|drink|eat|type|piano|board|pay|throw|lean|handshake2?|give|clap|laugh|cheer|wave|shrug|bow|satchin|satankle|sattalk|pickbend|sat|stool|satground|torch|scared)(-m)?$/;
const WORN = new Set([
  "spine",
  "chest",
  "neck",
  "head",
  "shoulderL",
  "elbowL",
  "wristL",
  "shoulderR",
  "elbowR",
  "wristR",
]);
// (the lean wears its hips too: bent at them over the counter)
const worn = (c: { id: string }, j: string) =>
  !UPPER_ONLY.test(c.id) || WORN.has(j) || (j === "hips" && /^lean/.test(c.id));
/** (an act's arms move as gestures do — a wave's wrist, a laugh's flung arm, a handshake's pump: to ~45 rad/s) */
const ACT =
  /^(callup|call|calldown|textup|text|textdown|photo|dial|sip|drink|eat|type|piano|board|pay|throw|lean|handshake2?|give|clap|laugh|cheer|wave|shrug|bow|satchin|satankle|sattalk|pickbend|sat|stool|satground|sitdown|standup|stooldown|stoolup|pickup|torch|scared|crawldown|crawl|crawlup|kneeldown|kneel|kneelup|lurk|strike|guard|duck)(-m)?$/;
const _te = new Euler();
const turn = (a: number[], b: number[]) => {
  const qa = new Quaternion().setFromEuler(_te.set(a[0], a[1], a[2], "XYZ"));
  const qb = new Quaternion().setFromEuler(_te.set(b[0], b[1], b[2], "XYZ"));
  return qa.angleTo(qb);
};

test("the pack has clips, each with its feet and root", () => {
  assert.ok(clips.length > 0);
  for (const c of clips) {
    assert.equal(c.q.length, c.n * P.joints.length * 4, c.id);
    assert.ok(c.feet && c.feet.length === c.n * 6, `${c.id}: feet`);
    assert.equal(c.root.length, c.n * 3, c.id);
  }
});

test("every clip samples finite all the way through", () => {
  for (const c of clips)
    for (let t = 0; t <= c.dur * 2; t += 1 / 120) {
      const s = sampleClip(P, c, t);
      for (const [j, e] of Object.entries(s.pose)) assert.ok(e.every(Number.isFinite), `${c.id} ${j} @${t}`);
      assert.ok([...s.lift, s.root.x, s.root.z, s.root.yaw, ...(s.feet ?? [])].every(Number.isFinite), c.id);
    }
});

test("a loop joins: across its end nothing jumps more than inside it", () => {
  const dt = 1 / 120;
  for (const c of clips.filter((k) => k.loop)) {
    // (the biggest step from one 120 Hz frame to the next, inside the cycle and across its end)
    const step = (t: number) => {
      const a = sampleClip(P, c, t);
      const b = sampleClip(P, c, t + dt);
      let turnMax = 0;
      for (const j of Object.keys(a.pose))
        if (worn(c, j)) turnMax = Math.max(turnMax, turn(a.pose[j as never], b.pose[j as never]));
      const hips = Math.hypot(...a.lift.map((v, k) => v - b.lift[k]));
      const root = Math.hypot(a.root.x - b.root.x, a.root.z - b.root.z);
      return { turnMax, hips, root };
    };
    let inside = { turnMax: 0, hips: 0, root: 0 };
    for (let t = 0.05; t < c.dur - 0.05; t += dt) {
      const s = step(t);
      inside = {
        turnMax: Math.max(inside.turnMax, s.turnMax),
        hips: Math.max(inside.hips, s.hips),
        root: Math.max(inside.root, s.root),
      };
    }
    for (let t = c.dur - 0.03; t < c.dur + 0.03; t += dt) {
      const s = step(t);
      assert.ok(
        // (an act's still loop: its arm's join a gesture's — a 3 rad/s step, 0.03 in 1/120 s — over a nearly still one)
        s.turnMax <= Math.max(inside.turnMax * 1.25, ACT.test(c.id) ? 0.03 : 0.01),
        `${c.id}: a turn jumps at the join (${s.turnMax} vs ${inside.turnMax})`,
      );
      assert.ok(s.hips <= inside.hips * 1.25 + 1e-4, `${c.id}: the hips jump at the join`);
      assert.ok(s.root <= inside.root * 1.25 + 1e-4, `${c.id}: the root jumps at the join`);
    }
  }
});

test("a foot down stays put (the sole's ball, held while the clip has its ball down)", () => {
  // (tools/art/anim/retarget.py: the sole lies SOLE under the rig's foot; its ball is held while it's down)
  const SOLE = 0.021;
  const q = new Quaternion();
  const qj = new Quaternion();
  const e = new Euler();
  for (const c of clips) {
    if (UPPER_ONLY.test(c.id)) continue;
    for (const [s, S] of [
      [0, "L"],
      [1, "R"],
    ] as const) {
      let at: [number, number] | null = null;
      let worst = 0;
      for (let t = 0; t < c.dur * 2; t += 1 / 60) {
        const k = sampleClip(P, c, t);
        if (!k.feet) continue;
        if (!(k.down[s] & 2)) {
          at = null;
          continue;
        }
        q.identity();
        for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`]) {
          const r = k.pose[j as never] as unknown as number[];
          q.multiply(qj.setFromEuler(e.set(r[0], r[1], r[2], "XYZ")));
        }
        const ball = new Vector3(0, -ANKLE - SOLE, BALL).applyQuaternion(q);
        const ax = k.feet[s * 3] + ball.x;
        const az = k.feet[s * 3 + 2] + ball.z;
        const cy = Math.cos(k.root.yaw);
        const sy = Math.sin(k.root.yaw);
        const w: [number, number] = [k.root.x + ax * cy + az * sy, k.root.z - ax * sy + az * cy];
        if (at) worst = Math.max(worst, Math.hypot(w[0] - at[0], w[1] - at[1]));
        else at = w;
      }
      assert.ok(worst < 0.01, `${c.id} ${S}: the ball moved ${(worst * 100).toFixed(2)} cm while down`);
    }
  }
});

test("no joint jumps inside a clip (a leg's IK never flips; 0.12 rad in 1/120 s is a hand's fastest swing)", () => {
  const out: string[] = [];
  for (const c of clips) {
    // (the swim captures are worn only laid in the water — `water.ts`, half their trunk's heave, none of their hips'
    // travel, its own test — their bench subject's breath heaved his spine faster than this)
    if (/^swim/.test(c.id)) continue;
    let worst = 0;
    let at = "";
    for (let t = 0; t < c.dur - 1 / 120; t += 1 / 120) {
      const a = sampleClip(P, c, t);
      const b = sampleClip(P, c, t + 1 / 120);
      for (const j of Object.keys(a.pose)) {
        if (!worn(c, j)) continue;
        const d = turn(a.pose[j as never], b.pose[j as never]);
        if (d > worst) {
          worst = d;
          at = `${j} @${t.toFixed(3)}`;
        }
      }
    }
    // (an arm's quick gesture can pass the legs' and trunk's limit: 0.16 rad for shoulders, elbows and wrists, and a
    // toe bending as the heel comes up off it (a pivot rolling onto its ball); a run's ankle and toe push off at up
    // to ~20 rad/s: 0.2 for a running clip's feet, its knee swings through at ~15: 0.16)
    // (a jump's push and its landing are explosive — knees through 15–20 rad/s, the hips at 2.5 m/s up and ~3.7 m/s
    // into a landing off a ledge, tumbling through a roll: "air" and "land" clips held to a run's limits and the hips to
    // 3.5 cm)
    // (plan 137 phase 8: a get-up's spring up off the floor onto her feet is a jump's — her hips up at ~1.2–1.8 m/s)
    // (plan 137 phase 15: the double jump's front flip too — its arms thrown up through the take-off as an act's)
    // (round 16: Mixamo's crouch going down drops the hips as fast as a landing's — 0.6 m/s)
    const jumping = /^(jump|land|getup|flip|slidemx|rollfwd)/.test(c.id);
    const running = /jog|run|sprint/.test(c.id) || jumping;
    // (plan 137 phase 15: Mixamo's — the flip, the slide, the sprint, the roll — are stylised and quicker than CMU's and
    // 100STYLE's: every joint held to a tumble's limits, the roll's arms whipping round at 0.41 rad a frame)
    const mixamo = /^(flipfront|slidemx|sprintmx|rollfwd)/.test(c.id);
    const lim = mixamo
      ? 0.45
      : /^(shoulder|elbow|wrist)/.test(at)
        ? ACT.test(c.id)
          ? 0.36
          : 0.16
        : running && /^(ankle|toe)/.test(at)
          ? 0.2
          : /^toe/.test(at) || (running && /^(thigh|knee)/.test(at))
            ? 0.16
            : 0.12;
    if (worst >= lim) out.push(`${c.id}: ${worst.toFixed(3)} rad, ${at}`);
    // (the hips: 1 cm in 1/120 s is 1.2 m/s up or down — a hop's, not a walk's or a stretch's; a run lands at ~1.1
    // m/s down and its hips surge ahead of the root: 1.4 cm there)
    for (let t = 0; t < c.dur - 1 / 120; t += 1 / 120) {
      const a = sampleClip(P, c, t).lift;
      const b = sampleClip(P, c, t + 1 / 120).lift;
      const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      // (an act's hips: a clap's bounce of delight, a sit's drop onto the seat — a hop's, 1.2 cm)
      // (the flip's rise is never worn: flow.ts takes it out, the core carries her)
      // (Mixamo's roll goes head over at 4.2 m/s: 3.54 cm a frame)
      // (and the sprint's hips surge ahead of its root faster than the run's: 1.43 cm a frame at 6.7 m/s)
      const hipsLim = /^rollfwd/.test(c.id)
        ? 0.04
        : jumping
          ? 0.035
          : /sprint/.test(c.id)
            ? 0.018
            : running
              ? 0.014
              : ACT.test(c.id)
                ? 0.012
                : 0.01;
      if (c.id !== "flipfront" && d >= hipsLim) {
        out.push(`${c.id}: the hips ${(d * 100).toFixed(2)} cm @${t.toFixed(3)}`);
        break;
      }
    }
  }
  assert.deepEqual(out, []);
});

test("(phase 14) the pack read lazily: a clip decoded only when asked for; each flagged clip's mirror made, and mirrored again it's the clip", () => {
  const raw = JSON.parse(readFileSync(join(import.meta.dirname, "../../../../public/life/anim/mocap.json"), "utf8"));
  const L = decodePack(raw);
  // (not decoded yet: a getter, till asked)
  const first = Object.keys(raw.clips)[0];
  assert.equal(typeof Object.getOwnPropertyDescriptor(L.clips, first)?.get, "function");
  const c = L.clips[first];
  assert.equal(Object.getOwnPropertyDescriptor(L.clips, first)?.value, c);
  assert.equal(L.clips[first], c, "decoded once");
  let flagged = 0;
  for (const [id, r] of Object.entries(raw.clips) as [string, { mirror?: boolean }][]) {
    if (!r.mirror) continue;
    flagged++;
    const a = L.clips[id];
    const m = L.clips[`${id}-m`];
    assert.ok(m, `${id}-m`);
    assert.deepEqual([m.down.L, m.down.R], [a.down.R, a.down.L]);
    const back = mirrorClip(L.joints, m, id);
    for (const k of ["q", "lift", "root", "feet"] as const) {
      const x = a[k] as Float32Array | null;
      const y = back[k] as Float32Array | null;
      assert.deepEqual(x && Array.from(x), y && Array.from(y), `${id} ${k}`);
    }
    assert.deepEqual([back.turn, back.way, back.strikes], [a.turn, a.way, a.strikes], id);
  }
  assert.ok(flagged >= 100, `${flagged} mirrors`);
});
