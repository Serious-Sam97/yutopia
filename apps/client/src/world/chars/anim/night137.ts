// Plan 137 phase 11 — the night, from captures: the torch held out in a crouched, careful stance (CMU 77_05, a
// flashlight raised looking round — mirrored into the left hand), struck with the arms up to guard (76_03's), down on
// hands and knees crawling (133_01), kneeling by someone (23_03, a hand on them), bent over a car's engine (22_18's lean),
// and the shadowed: a zombie's walk for their lurch (104_41), a shamble standing (120_22), the attack at the end of
// backing off for the windup and the strike (76_01), arms up against a beam when exposed and ducking from it in the
// recoil (76_03). The fear's walk is the graph's scared mood (91_32), its stand 79_73.
//
// Each takes what today's (`night.ts`, plan 58) takes and gives what it gives, so the world switches by module (phase
// 15). What today's sets as a contact or a direction stays today's: the torch's hand along the look and the chest turned
// after it, the hands planted crawling, the hand on the one knelt by, the hands in the engine, the blow's throw from
// where it came, a beam's side covered and turned from — the captures move the rest.
import type { Moved } from "../moves";
import type { JointName, Pose } from "../rig";
import { at, mixPose, round, upperOver } from "./acts137";
import type { Hands, ShadeKind } from "./night";
import * as K from "./night";

export { aim2, fearOf, glitch, hunch, LIMP, NIGHT_CHUNK, reload2, type ShadeKind, shadeShot } from "./night";

const UPPER: JointName[] = [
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
];
const BODY: JointName[] = ["hips", ...UPPER, "thighL", "kneeL", "ankleL", "toeL", "thighR", "kneeR", "ankleR", "toeR"];
const smooth = (x: number) => {
  const u = Math.max(0, Math.min(1, x));
  return u * u * (3 - 2 * u);
};
/** (each finger as today's holds them — a fist round the torch, a claw: the captures have none) */
function fingers(from: Pose, to: Pose) {
  for (const j of Object.keys(from) as JointName[]) if (/^(fingers|index|thumb)/.test(j)) to[j] = from[j];
}

/** The torch held out (as torch2): the captured careful stance — crouched over, looking round, the light raised — in
 *  the trunk, head and free arm, more scared the more she's afraid; the torch's arm along the look and the chest
 *  turned after it, today's. */
export function torch2(
  yaw: number,
  pitch: number,
  t: number,
  fear: number,
  breath: number,
): ReturnType<typeof K.torch2> {
  const old = K.torch2(yaw, pitch, t, fear, breath);
  const s = at("torch", t, true);
  if (!s) return old;
  const sc = at("scared", t * 0.8);
  const body = sc ? { ...s, pose: mixPose(s.pose, sc.pose, 0.5 * fear, UPPER) } : s;
  const out = upperOver({ pose: old.pose, hands: old.hands }, body);
  // (the chest's turn after the light, today's: the arm never sweeps across a body that stays put)
  for (const j of ["spine", "chest"] as JointName[]) {
    const o = old.pose[j];
    const p = out.pose[j];
    if (o && p) out.pose[j] = [p[0], o[1], p[2]];
  }
  fingers(old.pose, out.pose);
  return { ...old, pose: out.pose };
}

// (the guard's arms at their highest in 76_03 — read once)
let guardAt = -1;
function guardTime(): number {
  if (guardAt >= 0) return guardAt;
  let best = 0;
  let lo = 9;
  for (let t = 0; t < 2.6; t += 0.05) {
    const s = at("guard", t);
    const x = Math.min(s?.pose.shoulderL?.[0] ?? 9, s?.pose.shoulderR?.[0] ?? 9);
    if (x < lo) {
      lo = x;
      best = t;
    }
  }
  guardAt = best;
  return best;
}
/** Struck (as hit2): today's throw from the blow (where it came from, the knees giving, the hips shoved), the arms up
 *  to guard as 76_03's guarded against an attacker. */
export function hit2(from: number, t: number, k: number): ReturnType<typeof K.hit2> {
  const old = K.hit2(from, t, k);
  const g = at("guard", guardTime());
  if (!g) return old;
  const guard = mixPose(old.guard, g.pose, 1, [
    "shoulderL",
    "elbowL",
    "wristL",
    "shoulderR",
    "elbowR",
    "wristR",
    "neck",
    "head",
  ]);
  return { ...old, guard };
}

/** Crawling (as crawl2), `phase` 0…1 a cycle: 133_01's crawl at its phase — the trunk, head and legs — over today's
 *  hands planted on the ground. */
export function crawl2(phase: number, t: number, moving: boolean): { m: Moved; hands: Hands } {
  const old = K.crawl2(phase, t, moving);
  const c = at("crawl", 0);
  if (!c) return old;
  const s = round("crawl", moving ? phase * 1.05 : 0.2 + 0.03 * Math.sin(t * 1.5));
  if (!s) return old;
  const pose = mixPose(old.m.pose, s.pose, 1, [
    "hips",
    "spine",
    "chest",
    "neck",
    "head",
    "thighL",
    "kneeL",
    "ankleL",
    "thighR",
    "kneeR",
    "ankleR",
  ]);
  return { m: { pose, lift: old.m.lift }, hands: old.hands };
}

/** Kneeling by someone down (as kneel2): 23_03's kneel to comfort someone, its body; today's hand on them. */
export function kneel2(t: number, fear: number): { m: Moved; hands: Hands } {
  const old = K.kneel2(t, fear);
  const s = round("kneel", t);
  if (!s) return old;
  const pose = mixPose(old.m.pose, s.pose, 1, BODY);
  // (the hand on them and its arm today's: the contact)
  for (const S of ["L", "R"] as const)
    if (old.hands[S])
      for (const j of [`shoulder${S}`, `elbow${S}`, `wrist${S}`] as JointName[]) pose[j] = old.m.pose[j];
  fingers(old.m.pose, pose);
  return { m: { pose, lift: s.lift }, hands: old.hands };
}

/** Bent over a car's engine (as bonnet2): 22_18's lean over a stool, its hips and trunk; today's hands at work in it. */
export function bonnet2(t: number): { m: Moved; hands: Hands } {
  const old = K.bonnet2(t);
  const s = round("lean", t);
  if (!s) return old;
  const pose = mixPose(old.m.pose, s.pose, 1, ["hips", "spine", "chest", "neck", "head"]);
  return { m: { pose, lift: old.m.lift }, hands: old.hands };
}

/** One of the shadowed (as shade2): the captures by what it does — the zombie's walk lurching (its top over its own
 *  walk), a shamble lurking, the attack winding up and striking, arms up exposed to a beam, ducking from it — their
 *  time caught now and then (today's glitch), their hands clawed; a beam's side covered and turned from, today's. */
export function shade2(
  kind: ShadeKind,
  t0: number,
  seed: number,
  moving: boolean,
  from = 0,
): { m: Moved; legs: boolean } {
  const old = K.shade2(kind, t0, seed, moving, from);
  const t = K.glitch(t0, seed);
  const mirror = seed % 2 === 0;
  const s =
    kind === "lurch"
      ? round("walk-zombie", t + seed * 0.37, mirror)
      : kind === "lurk"
        ? round("lurk", t + seed * 0.53, mirror)
        : kind === "windup"
          ? at("strike", Math.min(0.85, t), mirror)
          : kind === "strike"
            ? at("strike", 0.85 + t, mirror)
            : kind === "exposed"
              ? at("guard", guardTime() + 0.2 * Math.sin(t * 2), mirror)
              : at("duck", Math.min(1.2, t * 1.2), mirror);
  if (!s) return old;
  const pose = mixPose(old.m.pose, s.pose, 1, old.legs ? BODY : UPPER);
  // (a beam: the arm on its side over the face, the body turned from it — today's, by where it comes from)
  if ((kind === "recoil" || kind === "exposed") && Math.abs(from) > 0.2) {
    const S = from > 0 ? "L" : "R";
    const w = smooth((Math.abs(from) - 0.2) / 0.5);
    Object.assign(pose, mixPose(pose, old.m.pose, w, [`shoulder${S}`, `elbow${S}`, `wrist${S}`] as JointName[]));
    for (const j of ["spine", "chest"] as JointName[]) {
      const o = old.m.pose[j];
      const p = pose[j];
      if (o && p) pose[j] = [p[0], p[1] + (o[1] - p[1]) * w, p[2]];
    }
  }
  fingers(old.m.pose, pose);
  return { m: { pose, lift: old.legs ? s.lift : old.m.lift }, legs: old.legs };
}
