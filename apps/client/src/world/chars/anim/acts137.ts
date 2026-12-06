// Plan 137 phase 9 — the acts, from captures: sitting down onto anything and getting up, sat (its variations: the chin
// in a hand, leant on the knees; typing at keys), the phone's every way, a mug held and sipped, the busy uses, the
// together acts, the emotes; and three new ones — leaning on a counter, picking something up, opening a door.
//
// Each takes what today's (`acts.ts`, plan 58/62) takes and gives what it gives (an `Act`: the pose, the hips' lift,
// the hands' targets, how far down onto a seat), so the world switches by module (phase 15). The motion is the captures'
// (CMU 13/14/86 sitting, 79/80's everyday acts, 26 picking up, 22 leaning, 80/111/113 the emotes) — standing acts as the
// upper body laid over her stand or walk, as GTA does (the phone while walking); sat ones whole, their legs solved onto
// the seat's height and the floor. Where a hand must be ON something — the keys, a game's controls, the partner's hand,
// the selfie's arm — its target is still today's (the props' contract): IK takes it there over the captured arm.
import { Euler, Quaternion, Vector3 } from "three";
import { ANKLE, HIP_H, SHIN, THIGH } from "../moves";
import type { Euler3, JointName, Pose } from "../rig";
import * as K from "./acts";
import { type Act, type Hands, type Keys4, SIT_ANY, type SitFit } from "./acts";
import { kneeWay, type LegBody, legTo } from "./legs";
import { type MocapClip, type MocapPack, type Sampled, sampleClip } from "./mocap";

export { SIT_ANY, type Act, type Hands, type Keys4, type SitFit };

let P: MocapPack | null = null;
/** The pack the acts play from (loaded with the runtime: `loadMocap`). */
export function setActsPack(p: MocapPack) {
  P = p;
  marks.clear();
}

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
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const u = clamp01(x);
  return u * u * (3 - 2 * u);
};
const hash = (n: number, s: number) => {
  const x = Math.sin(n * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function clip(id: string, mirror = false): MocapClip | null {
  if (!P) return null;
  return (mirror && P.clips[`${id}-m`]) || P.clips[id] || null;
}
/** `id` at `t` (a loop round its cycle; a one-shot held at its ends), or null without the pack. */
export function at(id: string, t: number, mirror = false): Sampled | null {
  const c = clip(id, mirror);
  return c ? sampleClip(P as MocapPack, c, c.loop ? t : Math.max(0, Math.min(c.dur, t))) : null;
}

/** `id` played round and round: a one-shot's last 0.4 s eased into its first frame, so it joins (a loop as it is). */
export function round(id: string, t: number, mirror = false): Sampled | null {
  const c = clip(id, mirror);
  if (!c) return null;
  if (c.loop) return at(id, t, mirror);
  const ph = ((t % c.dur) + c.dur) % c.dur;
  const x = at(id, ph, mirror) as Sampled;
  const f = Math.min(0.4, c.dur * 0.2);
  if (ph < c.dur - f) return x;
  const y = at(id, 0, mirror) as Sampled;
  return { ...x, pose: mixPose(x.pose, y.pose, smooth((ph - (c.dur - f)) / f)) };
}

const _qa = new Quaternion();
const _qb = new Quaternion();
const _e = new Euler();
/** Each joint of `b` laid over `a` (slerped `w` of the way); joints only one has kept. */
export function mixPose(a: Pose, b: Pose, w: number, only?: JointName[]): Pose {
  if (w <= 1e-4) return a;
  const out: Pose = { ...a };
  for (const j of only ?? (Object.keys(b) as JointName[])) {
    const y = b[j];
    if (!y) continue;
    if (w >= 0.9999) {
      out[j] = [...y] as Euler3;
      continue;
    }
    const x = a[j] ?? [0, 0, 0];
    _qa.setFromEuler(_e.set(x[0], x[1], x[2], "XYZ")).slerp(_qb.setFromEuler(_e.set(y[0], y[1], y[2], "XYZ")), w);
    _e.setFromQuaternion(_qa, "XYZ");
    out[j] = [_e.x, _e.y, _e.z];
  }
  return out;
}
/** The captured upper body over today's act (its fingers, its legs where it has them). */
export function upperOver(base: Act, s: Sampled | null, w = 1): Act {
  if (!s) return base;
  // (each arm the capture's as much as its hand isn't on something — eased as the hand's target is: a switch popped
  // the arm a radian; the trunk as much as both aren't)
  const on = (S: "L" | "R") => clamp01(base.hands?.[S]?.w ?? 0);
  const both = Math.min(on("L"), on("R"));
  let pose = mixPose(base.pose, s.pose, w, ["neck", "head"]);
  pose = mixPose(pose, s.pose, w * (1 - both), ["spine", "chest"]);
  pose = mixPose(pose, s.pose, w * (1 - on("L")), ["shoulderL", "elbowL", "wristL"]);
  pose = mixPose(pose, s.pose, w * (1 - on("R")), ["shoulderR", "elbowR", "wristR"]);
  return { ...base, pose };
}
/** The upper joints the capture may move: an arm whose hand today's act puts on something (a key, a button, the
 *  partner's hand) stays today's — the contact is the act. */
function freeOf(hands: Hands | null | undefined): JointName[] {
  const on = (S: "L" | "R") => (hands?.[S]?.w ?? 0) > 0.01;
  // (both on something — keys, controls —: the trunk's lean is the reach to them, today's too)
  const both = on("L") && on("R");
  return UPPER.filter(
    (j) => !(/L$/.test(j) && on("L")) && !(/R$/.test(j) && on("R")) && !(both && (j === "spine" || j === "chest")),
  );
}

// ── a one-shot's marks: where it goes down and comes up (its hips' height), read once
const marks = new Map<string, { a: number; b: number; y: number; x: number; z: number }>();
/** Where a sit clip's hips leave standing height and reach their seat (s), and the seat's lift. */
function descent(id: string, rising: boolean) {
  const key = `${id}:${rising}`;
  const m = marks.get(key);
  if (m) return m;
  const c = clip(id) as MocapClip;
  const n = Math.max(2, Math.round(c.dur * 30));
  const ys: number[] = [];
  for (let i = 0; i <= n; i++) ys.push(sampleClip(P as MocapPack, c, (i / n) * c.dur).lift[1]);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  // (from 4% of the way down to 97%: the clip's own approach and settle trimmed off)
  const down = (y: number) => (hi - y) / Math.max(1e-3, hi - lo);
  let a = 0;
  let b = c.dur;
  if (!rising) {
    a = (ys.findIndex((y) => down(y) > 0.04) / n) * c.dur;
    b = (ys.findIndex((y) => down(y) > 0.97) / n) * c.dur;
  } else {
    const ia = ys.findLastIndex((y) => down(y) > 0.97);
    const ib = ys.findIndex((y, i) => i > ia && down(y) < 0.03);
    a = (ia / n) * c.dur;
    b = ((ib < 0 ? n : ib) / n) * c.dur;
  }
  const end = sampleClip(P as MocapPack, c, rising ? a : b).lift;
  const out = { a: Math.max(0, a - 0.25), b: Math.min(c.dur, b + 0.15), y: end[1], x: end[0], z: end[2] };
  marks.set(key, out);
  return out;
}

// ── sitting
const _lift = new Vector3();
const _ankle = new Vector3();
const _pole = new Vector3();
const _fq = new Quaternion();
const _jq = new Quaternion();
function footOf(pose: Pose, S: "L" | "R", out: Quaternion) {
  out.identity();
  for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`] as JointName[]) {
    const e = pose[j] ?? [0, 0, 0];
    out.multiply(_jq.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ")));
  }
  return out;
}
/** (the sat variations: every 10–20 s a while with the chin in a hand or leant on the knees, by her seed) */
function satNow(t: number, seed: number): Sampled | null {
  const base = at("sat", t + hash(2, seed) * 7);
  if (!base) return null;
  const n = Math.floor(t / 16 + hash(3, seed));
  const ph = t / 16 + hash(3, seed) - n;
  const v = ["satchin", "satankle"][Math.floor(hash(n, seed) * 2)];
  const w = n > 0 ? smooth((ph - 0.15) / 0.12) * (1 - smooth((ph - 0.62) / 0.12)) : 0;
  if (w <= 0.001) return base;
  const s = at(v, (ph - 0.15) * 16, hash(n + 5, seed) < 0.5);
  if (!s) return base;
  return { ...base, pose: mixPose(base.pose, s.pose, w, UPPER) };
}

/** Sitting (as `acts.ts` sit2): `u` 0→1 down onto the seat (1→0 up, `rising`), then sat `t` s — the captured sit down,
 *  sat, its variations and the getting up, the hips to the seat's height and the legs solved to the floor. */
export function sit2(
  u: number,
  rising: boolean,
  t: number,
  typing: boolean,
  seat: SitFit = SIT_ANY,
  seed = 0,
  keys?: Keys4,
): Act {
  const old = K.sit2(u, rising, t, typing, seat, seed, keys);
  if (!P || !clip("sitdown")) return old;
  const mirror = hash(9, seed) < 0.5;
  const D = descent("sitdown", false);
  const U = descent("standup", true);
  const satS0 = satNow(t, seed) as Sampled;
  // (sat, the feet and legs stay as they came down: the sat loop's slid 18 cm and turned an ankle across its join)
  const sat0 = at("sat", 0) as Sampled;
  const satS: Sampled = {
    ...satS0,
    feet: sat0.feet,
    pose: mixPose(satS0.pose, sat0.pose, 1, ["thighL", "kneeL", "ankleL", "toeL", "thighR", "kneeR", "ankleR", "toeR"]),
  };
  // (each clip against its own sat — its root is its own hips low-passed, so a sit down's ends behind where the sat
  // loop's is — and sat, her hips where the seat's fit puts them: today's, the world places her root by it)
  const fit = K.sit2(1, false, t, typing, seat, seed, keys).lift ?? [0, 0, 0];
  const satRef = (at("sat", 0) as Sampled).lift;
  const place = (x: Sampled, rx: number, rz: number, d: number) => {
    const ox = (fit[0] - rx) * d;
    const oz = (fit[2] - rz) * d;
    return {
      s: x,
      lx: x.lift[0] + ox,
      lz: x.lift[2] + oz,
      feet: x.feet ? x.feet.map((v, i) => (i % 3 === 0 ? v + ox : i % 3 === 2 ? v + oz : v)) : null,
    };
  };
  let main: ReturnType<typeof place>;
  let wo = 0;
  let down: number;
  if (rising) {
    // (up: it settles out of the sat she was in)
    const st = at("standup", U.a + (U.b - U.a) * (1 - u), mirror) as Sampled;
    down = clamp01(st.lift[1] / U.y);
    main = place(st, U.x, U.z, down);
    wo = 1 - smooth((1 - u) / 0.15);
  } else if (u < 1) {
    const sd = at("sitdown", D.a + (D.b - D.a) * u, mirror) as Sampled;
    down = clamp01(sd.lift[1] / D.y);
    main = place(sd, D.x, D.z, down);
    wo = smooth((u - 0.85) / 0.15);
  } else {
    main = place(satS, satRef[0], satRef[2], 1);
    down = 1;
  }
  // (into the sat and out of it: pose, hips and feet eased together — the feet apart, a leg jumped 0.4 rad)
  const other = wo > 0 ? place(satS, satRef[0], satRef[2], 1) : null;
  const lerp = (x: number, y: number) => x + (y - x) * wo;
  let s: Sampled = other ? { ...main.s, pose: mixPose(main.s.pose, other.s.pose, wo) } : main.s;
  const feet =
    other && main.feet && other.feet ? main.feet.map((v, i) => lerp(v, (other.feet as number[])[i])) : main.feet;
  const lift: [number, number, number] = [
    other ? lerp(main.lx, other.lx) : main.lx,
    0,
    other ? lerp(main.lz, other.lz) : main.lz,
  ];
  // (typing: the captured typist's trunk and arms over the sat — its hands on the keys by today's targets)
  if (typing && u >= 1) {
    const ty = at("type", t + hash(4, seed) * 3);
    if (ty) s = { ...s, pose: mixPose(s.pose, ty.pose, 1, UPPER) };
  }
  const pose: Pose = { ...s.pose };
  // (hands on keys or an armchair's arms: those arms today's, on them)
  const keep = typing || seat.arms != null ? old.hands : null;
  for (const j of UPPER) if (!freeOf(keep).includes(j) && old.pose[j]) pose[j] = old.pose[j];
  // (a seat with a back: sat back in it — the capture sat forward on a stool — the trunk eased toward today's upright)
  if ((seat.recline ?? 0) > 0 && !typing) {
    const k = rising ? 0 : clamp01((u - 0.85) / 0.15);
    Object.assign(pose, mixPose(pose, old.pose, k, ["spine", "chest", "neck"]));
  }
  // (each finger as today's holds them: the captures have none)
  for (const j of Object.keys(old.pose) as JointName[]) if (/^(fingers|index|thumb)/.test(j)) pose[j] = old.pose[j];
  // (leant back onto a seat's back — the pelvis, the head kept level)
  const sat = rising ? 0 : clamp01((u - 0.85) / 0.15);
  const back = (typing ? 0 : (seat.recline ?? 0)) * sat;
  if (back) {
    const h = pose.hips ?? [0, 0, 0];
    pose.hips = [h[0] - back, h[1], h[2]];
    const n = pose.neck ?? [0, 0, 0];
    pose.neck = [n[0] + 0.45 * back, n[1], n[2]];
  }
  // (typing: leant in to the keys from the pelvis — its reach today's, the pelvis and the hips' place with it)
  // (a seat with a back too: where her hips sit is the seat's fit — against its back —, today's)
  // (the pelvis leant back into a seat's back, or in toward the keys: the capture sat forward on a stool, slumped —
  // sat back, it lay too far; typing, the reach to the keys is the pelvis' lean)
  if ((((seat.recline ?? 0) > 0 && !rising) || typing) && u >= 1 && old.pose.hips) pose.hips = old.pose.hips;
  // (…its hips held against the back: the sat capture's sway forward and back on a stool would lift her off it)
  if ((seat.recline ?? 0) > 0 && !rising && u >= 1) lift[2] = fit[2];
  // (the legs: each ankle where the clip has it against its seat, on this floor — clear of a solid front — solved
  // from these hips)
  if (feet) {
    const stand = seat.stand ?? HIP_H;
    const B: LegBody = {
      restHips: [0, 0, 0],
      thigh: [new Vector3(0.078, 0, 0), new Vector3(-0.078, 0, 0)],
      drop: stand,
      thighLen: seat.thigh ?? THIGH,
      shinLen: SHIN,
      ankle: ANKLE,
    };
    _lift.set(lift[0], seat.drop * down, lift[2]);
    const floor = seat.floor ?? 0;
    for (const side of [0, 1] as const) {
      const S = side === 0 ? "L" : "R";
      _ankle.set(
        feet[side * 3],
        floor * down + Math.max(ANKLE, feet[side * 3 + 1]),
        Math.max(feet[side * 3 + 2], (seat.ahead ?? -9) * down),
      );
      kneeWay(pose, side, _pole);
      footOf(pose, S, _fq);
      // (standing, the legs as captured; solved onto the seat's floor as the hips go down — a straight leg out of reach
      // snapped bent the instant the hips dropped a centimetre)
      legTo(B, pose, _lift, side, _ankle, _pole, _fq, smooth(down / 0.3), 0.02);
    }
  }
  return {
    ...old,
    pose,
    lift,
    settle: down,
    // (typing's and an armchair's hands are today's targets; sat, the captured hands lie on her thighs)
    hands: typing || seat.arms != null ? old.hands : null,
  };
}

// ── holding a mug, the phone
/** A mug held and sipped (as hold2): the captured coffee drinker's arm and head, today's grip and reach. */
export function hold2(sip: number, t: number): Act {
  const old = K.hold2(sip, t);
  // (79_41: the cup low at its start, at the lips 1.2 s in — the sip between the two)
  const lo = at("sip", 0.2 + 0.15 * Math.sin(t * 0.7));
  const hi = at("sip", 1.25);
  if (!lo || !hi) return old;
  return upperOver(old, { ...lo, pose: mixPose(lo.pose, hi.pose, smooth(sip), UPPER) });
}

/** The phone (as phone2): texting thumbed in both hands (79_80), a call raised to the right ear and held (80_25,
 *  mirrored), a photo or video held up (79_78), a selfie (the photo's body, today's arm out). */
export function phone2(state: string, pose: string, t: number, talking: boolean, seed: number): Act {
  const old = K.phone2(state, pose, t, talking, seed);
  const o = hash(6, seed) * 3;
  switch (state) {
    case "text":
      return upperOver(old, t < 1 ? mixSample("textup", t, "text", t + o, smooth(t)) : at("text", t + o));
    case "call": {
      // (raised over its first 1.4 s, then held; talking, today's free hand talks along)
      const s = t < 1.4 ? mixSample("callup", t, "call", t + o, smooth((t - 1) / 0.4), true) : at("call", t + o, true);
      if (!s) return old;
      const out = upperOver(old, s);
      if (talking) out.pose = mixPose(out.pose, old.pose, 1, ["shoulderL", "elbowL", "wristL"]);
      return out;
    }
    case "video":
    case "photo":
    case "selfie":
      return upperOver(old, at("photo", t + o), state === "photo" ? 1 : 0.7);
    default:
      return old;
  }
}
function mixSample(a: string, ta: number, b: string, tb: number, w: number, mirror = false): Sampled | null {
  const x = at(a, ta, mirror);
  const y = at(b, tb, mirror);
  if (!x || !y) return x ?? y;
  return { ...x, pose: mixPose(x.pose, y.pose, w) };
}

// ── busy, together, the emotes
/** Each use's captured body (its hands on the controls by today's targets). */
const BUSY: Record<string, string> = {
  coffee: "sip",
  cocoa: "sip",
  tea: "sip",
  water: "drink",
  icecream: "eat",
  vending: "pay",
  arcade: "text",
  gamepad: "text",
  slotcar: "text",
  pong: "text",
  piano: "piano",
  whiteboard: "board",
  computer: "type",
  pool: "pickbend",
};
/** Busy at a use (as busy2). */
export function busy2(
  what: string,
  t: number,
  seed: number,
  keys?: Keys4,
  parts?: [number, number, number][],
): Act & { legs: boolean } {
  const old = K.busy2(what, t, seed, keys, parts);
  const id = BUSY[what];
  // (a use she bends or crouches to — the vending tray, a pool shot — reaches with all of her: today's whole)
  if (!id || old.legs) return old;
  // (a one-shot plays round: the drink's sip again, the payment again)
  return { ...upperOver(old, round(id, t + hash(7, seed) * 2), what === "pool" ? 0.5 : 1), legs: old.legs };
}

/** Together (as together2), `k` 0…1 through it: a handshake and a thing passed are captured; a wave captured; the
 *  rest (high five, fist bump, cheers, hug, kiss) today's reach to where the two meet, over the captured wave's
 *  stance. */
export function together2(what: string, k: number, contact: number, w: [number, number] = [0, 1.2]): Act {
  const old = K.together2(what, k, contact, w);
  const cs = CASE[what];
  if (cs) return caseOver(old, cs, k);
  const id = what === "handshake" ? "handshake2" : what === "give" ? "give" : what === "wave" ? "wave" : null;
  if (!id) return old;
  const c = clip(id);
  if (!c) return old;
  // (the clip's whole length over the act's; the hands still meeting where the two meet)
  return upperOver(old, at(id, k * c.dur), id === "wave" ? 1 : 0.75);
}

// (plan 172, the limits) the detective's acts on captured bodies: bent to a clue and dusting a print on the bend of
// 26's pick-up (played down to its lowest, held there breathing, played back up), the verse read out over the proud
// stand — the trunk, the head and the hips' drop the capture's; the hands still today's targets (the glass, the
// brush, the page: the props' contract). The ropes are cut on the knees: the view's kneel (person3d, as the law's
// and the criminal's knelt work), the hands' targets over it
type CaseClip = { id: string; w: number; bend?: boolean; secs: number };
const CASE: Record<string, CaseClip> = {
  "case-look": { id: "pickbend", w: 0.85, bend: true, secs: 1.6 },
  "case-dust": { id: "pickbend", w: 0.7, bend: true, secs: 2.8 },
  "case-rhyme": { id: "idle-proud", w: 1, secs: 4.2 },
};
/** When a bending clip is furthest bent (s), found once: its spine's pitch at its most (26's pick-up bends at the
 *  waist — its hips hardly drop: by their lift its "lowest" was its first frame, stood leaning back). */
function lowest(id: string): number {
  const key = `${id}:low`;
  const m = marks.get(key);
  if (m) return m.a;
  const c = clip(id) as MocapClip;
  const n = Math.max(2, Math.round(c.dur * 30));
  let a = 0;
  let y = -Infinity;
  for (let i = 0; i <= n; i++) {
    const l = sampleClip(P as MocapPack, c, (i / n) * c.dur).pose.spine?.[0] ?? 0;
    if (l > y) {
      y = l;
      a = (i / n) * c.dur;
    }
  }
  marks.set(key, { a, b: a, y, x: 0, z: 0 });
  return a;
}
function caseOver(old: Act, cs: CaseClip, k: number): Act {
  const c = clip(cs.id);
  if (!c) return old;
  const t = k * cs.secs;
  let s: Sampled;
  // (how far into it: down over its first 0.7 s, up over its last 0.6 — the caller's own ease in and out on top)
  // (a short one — the look, 1.6 s — goes down and comes up quicker, to be held bent at all)
  const dn = Math.min(0.7, cs.secs * 0.28);
  const up = Math.min(0.6, cs.secs * 0.25);
  const a = smooth(t / dn) * (1 - smooth((t - (cs.secs - up)) / up));
  if (cs.bend) {
    const low = lowest(cs.id);
    s = sampleClip(P as MocapPack, c, Math.max(0, low * a + (a > 0.98 ? 0.06 * Math.sin(t * 2.1) : 0)));
  } else s = at(cs.id, t) as Sampled;
  // (the head partly today's — the look at the thing)
  if (!cs.bend) {
    // (stood reading the verse: the chest and the head the proud stand's; the hips and the legs left as they stand —
    // the hips turned by a capture over legs that aren't its own slid the feet 6 cm)
    let pose = mixPose(old.pose, s.pose, cs.w * a, ["spine", "chest"]);
    pose = mixPose(pose, s.pose, cs.w * 0.5 * a, ["neck", "head"]);
    return { ...old, pose };
  }
  // (a bend: the hips' turn and place the capture's whole, the trunk its by the act's share; the feet kept where she
  // stood — `pin`: the motion solves her legs to them under these hips. Measured on the bones: over today's legs as
  // they were she hung 10 cm off the ground, the feet 28 cm back; on the capture's own legs they stepped 22 cm into
  // its stance as the act came in)
  let pose = mixPose(old.pose, s.pose, 1, ["hips"]);
  pose = mixPose(pose, s.pose, cs.w, ["spine", "chest"]);
  pose = mixPose(pose, s.pose, cs.w * 0.5, ["neck", "head"]);
  return { ...old, pose, lift: [s.lift[0], s.lift[1], s.lift[2]], pin: true };
}

/** The emotes (as emote2): wave, clap, laugh, cheer ("fire") and a sip ("coffee") captured; the heart, the question
 *  and the tape today's (game signs no one was captured making). */
export function emote2(e: string, t: number): Act & { legs: boolean } {
  const old = K.emote2(e, t);
  const id = { wave: "wave", clap: "clap", laugh: "laugh", fire: "cheer", coffee: "sip" }[e];
  if (!id) return old;
  // (phase 15, the user's: the wave and the cheer held at their best — the arm raised, then its waving (the cheer's
  // pump) played back and forth for as long as the emote lasts; played round, the hand dropped half way and came up
  // again. Their heads today's: the wave's capture drooped hers aside)
  const held = HELD_EMOTE[e];
  const s = held ? at(id, heldTime(held, t)) : round(id, t);
  const out = upperOver(old, s);
  if (held) for (const j of ["neck", "head"] as JointName[]) if (old.pose[j]) out.pose[j] = old.pose[j];
  return { ...out, legs: old.legs };
}
/** (phase 15) an emote's capture played up to `from`, then back and forth between `from` and `to` (s) */
const HELD_EMOTE: Record<string, { from: number; to: number }> = {
  wave: { from: 0.5, to: 1.2 },
  fire: { from: 0.3, to: 0.7 },
};
function heldTime(h: { from: number; to: number }, t: number): number {
  if (t <= h.from) return t;
  const span = h.to - h.from;
  const u = (t - h.from) % (2 * span);
  return h.from + (u < span ? u : 2 * span - u);
}

// ── new: leaning on a counter, picking up, a door
/** Leant on a counter `h` m high in front of her, both hands on it (22_18's lean), `t` s. */
export function lean2(h: number, t: number): Act & { legs: boolean } {
  const s = at("lean", t);
  if (!s) return { pose: {}, legs: false };
  const hands: Hands = {
    L: { at: [0.2, h + 0.03, 0.42], w: 1, pole: [0.5, -1, -0.3] },
    R: { at: [-0.2, h + 0.03, 0.42], w: 1, pole: [-0.5, -1, -0.3] },
  };
  return { pose: mixPose({}, s.pose, 1, ["hips", ...UPPER]), hands, legs: false };
}

/** Picking something up at `item` (her space) — `u` 0→1 through the squat (26_09) — the right hand onto it at the
 *  bottom. Whole body: its legs the caller's feet fit's. */
export function pickup2(u: number, item: [number, number, number]): Act & { legs: boolean; grab: number } {
  const c = clip("pickup");
  if (!c) return { pose: {}, legs: true, grab: 0 };
  const s = at("pickup", u * c.dur) as Sampled;
  // (her hand on it while she's down: from 35% to 60% of the way through)
  const w = smooth((u - 0.25) / 0.1) * (1 - smooth((u - 0.6) / 0.1));
  return {
    pose: s.pose,
    lift: s.lift,
    hands: w > 0.01 ? { R: { at: item, w, pole: [-0.6, -1, 0.2] } } : null,
    legs: true,
    grab: clamp01((u - 0.4) / 0.05),
  };
}

/** Opening a door, `u` 0→1: a hand (`side` 1 her left, −1 her right) to the handle (`handle`, her space) and pushed
 *  through as she leans in — composed (no capture has a door) on the captured give's reach. */
export function door2(u: number, handle: [number, number, number], side: 1 | -1 = -1): Act {
  const s = at("give", 0.9 + u * 0.6, side > 0);
  const reach = smooth(u / 0.3);
  const push = smooth((u - 0.3) / 0.5);
  const at3: [number, number, number] = [handle[0], handle[1], handle[2] + 0.3 * push];
  const S = side > 0 ? "L" : "R";
  const pose: Pose = s ? mixPose({}, s.pose, 0.6 * reach, UPPER) : {};
  // (leant into it as it opens)
  const sp = pose.spine ?? [0, 0, 0];
  pose.spine = [sp[0] + 0.12 * push, sp[1] - side * 0.1 * push, sp[2]];
  return {
    pose,
    hands: { [S]: { at: at3, w: reach * (1 - smooth((u - 0.9) / 0.1)), pole: [side * 0.6, -1, -0.2] } },
  };
}
