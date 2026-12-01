// /dev/anim's captured clips (docs/plan/137, phase 0): each clip of public/life/anim/mocap.json played raw on the
// rig — its own root motion carrying the body — beside today's walk at the clip's own speed. The pack is fetched
// with the bench (`readyMocap`); until then a clip is two seconds of standing.
import { Vector3 } from "three";
import type { Moved } from "@/world/chars";
import * as A9 from "@/world/chars/anim/acts137";
import { Face, type FaceIn } from "@/world/chars/anim/face";
import { FootPins, LocoGraph, moveInScene } from "@/world/chars/anim/graph";
import { GroundFit, stairsAhead } from "@/world/chars/anim/ground";
import { loadMocap, type MocapPack, sampleClip } from "@/world/chars/anim/mocap";
import * as N11 from "@/world/chars/anim/night137";
import { personSet, type Traits } from "@/world/chars/anim/people";
import { DIVE_S, DUCK_S, SEA, STROKE, wadeLift } from "@/world/chars/anim/water";
import type { Clip, Frame } from "./clips";

let P: MocapPack | null = null;
export async function readyMocap() {
  P = await loadMocap().catch(() => null);
  if (P) A9.setActsPack(P);
}

const mod1 = (x: number) => ((x % 1) + 1) % 1;
// (the phase-0 clips: the natural walk first)
const IDS: [string, string][] = [
  // (phase 15: the user's Mixamo moves as captured)
  ["slidemx", "mocap running slide (Mixamo)"],
  ["rollfwd", "mocap sprinting forward roll (Mixamo)"],
  ["sprintmx", "mocap fast run (Mixamo, the sprint)"],
  // (round 16: the user's Mixamo crouch)
  ["mxcrouch-idle", "mocap crouching idle (Mixamo)"],
  ["mxcrouch-walk", "mocap crouched walking (Mixamo)"],
  ["mxcrouch-up", "mocap crouch to stand (Mixamo)"],
  // (round 15: the user's Mixamo idles)
  ["mxidle", "mocap idle (Mixamo)"],
  ["mxidle-neutral", "mocap neutral idle (Mixamo)"],
  ["mxidle-offensive", "mocap offensive idle (Mixamo)"],
  ["mxidle-sad", "mocap sad idle (Mixamo)"],
  ["mxidle-warrior", "mocap warrior idle (Mixamo)"],
  ["flipfront", "mocap front flip (Mixamo)"],
  ["walk-cmu39", "mocap walk (CMU 39, 1.5 m/s)"],
  ["walk-cmu39-m", "mocap walk (CMU 39, mirrored)"],
  ["walk-cmu7", "mocap walk (CMU 07, 1.3 m/s)"],
  ["walk-cmu7-m", "mocap walk (CMU 07, mirrored)"],
  ["walk", "mocap walk (100STYLE Neutral, 0.8 m/s)"],
  ["walk104", "mocap walk (CMU 104, 1.1 m/s)"],
  ["start104", "mocap start (CMU 104)"],
  ["stop104", "mocap stop (CMU 104)"],
  ["idle", "mocap idle (100STYLE)"],
  ["jog104", "mocap jog (CMU 104, 3.0 m/s)"],
  ["run104", "mocap run (CMU 104, 3.6 m/s)"],
  ["startjog104", "mocap jog start (CMU 104)"],
  ["stoprun104", "mocap run stop (CMU 104)"],
  ["startR90", "mocap start turning right (CMU 104)"],
  ["pivotwalk", "mocap pivot walking (CMU 39)"],
  ["pivotrun", "mocap pivot running (CMU 143)"],
  ["strafeL", "mocap walk sideways (CMU 143)"],
  ["back", "mocap walk back (CMU 143)"],
  // (phase 8: the get-ups and the stumbles)
  ["getupfront", "mocap get up, face down (CMU 77)"],
  ["getupfront2", "mocap get up, face down, slower (CMU 77)"],
  ["situp", "mocap sit up off the back (CMU 111)"],
  ["sitstand", "mocap stand up from sitting (CMU 111)"],
  ["getupside", "mocap get up off the side (CMU 77)"],
  ["stumblefwd", "mocap stumble forward (CMU 104)"],
  ["stumbleback", "mocap stumble back (CMU 104)"],
  // (phase 10: the people's walks and stands, the moods')
  ["walk-proud", "mocap style walk-proud"],
  ["walk-strutting", "mocap style walk-strutting"],
  ["walk-depressed", "mocap style walk-depressed"],
  ["walk-elated", "mocap style walk-elated"],
  ["walk-old", "mocap style walk-old"],
  ["walk-heavyset", "mocap style walk-heavyset"],
  ["walk-handsinpockets", "mocap style walk-handsinpockets"],
  ["walk-armsbehindback", "mocap style walk-armsbehindback"],
  ["walk-stiff", "mocap style walk-stiff"],
  ["walk-swingshoulders", "mocap style walk-swingshoulders"],
  ["walk-pendulumhands", "mocap style walk-pendulumhands"],
  ["walk-onheels", "mocap style walk-onheels"],
  ["walk-wigglehips", "mocap style walk-wigglehips"],
  ["walk-duckfoot", "mocap style walk-duckfoot"],
  ["walk-slidefeet", "mocap style walk-slidefeet"],
  ["walk-limpleft", "mocap style walk-limpleft"],
  ["walk-inthedark", "mocap style walk-inthedark"],
  ["walk-armsfolded", "mocap style walk-armsfolded"],
  ["idle-depressed", "mocap style idle-depressed"],
  ["idle-inthedark", "mocap style idle-inthedark"],
  ["idle-limpleft", "mocap style idle-limpleft"],
  ["idle-proud", "mocap style idle-proud"],
  ["idle-stiff", "mocap style idle-stiff"],
  // (phase 11: night)
  ["torch", "mocap night torch"],
  ["walk-scared", "mocap night walk-scared"],
  ["scared", "mocap night scared"],
  ["crawldown", "mocap night crawldown"],
  ["crawl", "mocap night crawl"],
  ["crawlup", "mocap night crawlup"],
  ["kneeldown", "mocap night kneeldown"],
  ["kneel", "mocap night kneel"],
  ["kneelup", "mocap night kneelup"],
  ["walk-zombie", "mocap night walk-zombie"],
  ["lurk", "mocap night lurk"],
  ["strike", "mocap night strike"],
  ["guard", "mocap night guard"],
  ["duck", "mocap night duck"],
  // (phase 9: the acts)
  ["sitdown", "mocap act sitdown"],
  ["sat", "mocap act sat"],
  ["standup", "mocap act standup"],
  ["satchin", "mocap act satchin"],
  ["satankle", "mocap act satankle"],
  ["sattalk", "mocap act sattalk"],
  ["stooldown", "mocap act stooldown"],
  ["stool", "mocap act stool"],
  ["stoolup", "mocap act stoolup"],
  ["satground", "mocap act satground"],
  ["callup", "mocap act callup"],
  ["call", "mocap act call"],
  ["calldown", "mocap act calldown"],
  ["textup", "mocap act textup"],
  ["text", "mocap act text"],
  ["textdown", "mocap act textdown"],
  ["photo", "mocap act photo"],
  ["dial", "mocap act dial"],
  ["sip", "mocap act sip"],
  ["drink", "mocap act drink"],
  ["eat", "mocap act eat"],
  ["type", "mocap act type"],
  ["piano", "mocap act piano"],
  ["board", "mocap act board"],
  ["pay", "mocap act pay"],
  ["throw", "mocap act throw"],
  ["pickup", "mocap act pickup"],
  ["pickbend", "mocap act pickbend"],
  ["lean", "mocap act lean"],
  ["handshake", "mocap act handshake"],
  ["handshake2", "mocap act handshake2"],
  ["give", "mocap act give"],
  ["clap", "mocap act clap"],
  ["laugh", "mocap act laugh"],
  ["cheer", "mocap act cheer"],
  ["wave", "mocap act wave"],
  ["shrug", "mocap act shrug"],
  ["bow", "mocap act bow"],
];

// (phase 1: the graph driven by a script of the speed wanted — stand, set off, walk, stop; pushed again mid-stop.
// Phase 2: turns on the spot to a heading (her facing wanted, rad, + left, from the start), and people standing —
// each seed its own way of standing and its own fidgets)
const SCRIPTS = new Map<string, GraphScript>();
interface GraphScript {
  speed: (t: number) => number;
  len: number;
  seed?: number;
  /** the heading wanted at `t` (rad, + to her left of where she began) */
  heading?: (t: number) => number;
  /** (phase 3) moving: the way she goes off her facing (rad, + left: locked on, sideways and back) */
  dir?: (t: number) => number;
  /** (phase 3) moving: the capsule's turn (rad/s, + left: a curve — she leans into it) */
  turn?: (t: number) => number;
  /** (phase 5) crouched at `t` */
  crouch?: (t: number) => boolean;
  /** (phase 6) jumps pushed at these times (s); the body falls when the ground drops away under it (KH's g) */
  jumps?: number[];
  /** (phase 6) a Flowmotion move under way at `t`, and the body's place then (the core's: up a wall, along a rail) */
  flow?: (t: number) => import("@/world/chars/anim/flow").FlowIn | null;
  /** (phase 15) a verb under way (a vault, Q's roll) and how far through; Shift held; the world's pace */
  verb?: (t: number) => { kind: string; t: number } | null;
  sprint?: (t: number) => boolean;
  quick?: boolean;
  path?: (t: number) => [number, number, number] | null;
  /** (the bench's things: a wall, a rail, an edge; a pole) */
  props?: { hx: number; hy: number; hz: number; x: number; y: number; z: number }[];
  pole?: [number, number];
  /** (phase 4) the ground she walks on (the bench's: x her left of the lane, z along it): slopes, stairs; deep snow */
  ground?: (x: number, z: number) => number;
  deep?: number;
  /** (phase 7) in the water at `t` (a mode and its time), the surface's height (the bench draws it), wading this deep */
  swim?: (t: number) => import("@/world/chars/anim/water").WaterIn | null;
  water?: number;
  /** wading: in the water as deep as the surface over the ground under her */
  wades?: boolean;
  /** (phase 9) an act at `t` (acts137.ts): laid over the upper body — or `whole`, the body's (sat, picking up); a
   *  seat's drop (m) under the hips as it settles */
  act?: (t: number) => { a: import("@/world/chars/anim/acts").Act; whole?: boolean; drop?: number } | null;
  /** (phase 10) who walks: their traits pick their set, and the speed asked is their own walk's (× `speed`'s) */
  person?: Traits;
  /** (phase 13) her face at `t`: where she looks, talking, her moods (chars/anim/face.ts) */
  face?: (t: number) => FaceIn;
  /** (phase 10) how much she feels each mood at `t` */
  mood?: (t: number) => Partial<Record<import("@/world/chars/anim/graph").Mood, number>>;
  /** (round 15) just been in action at `t` (struck, aiming): 1 */
  action?: (t: number) => number;
}
const D = Math.PI / 180;
// (phase 4's grounds: a flight up eight 17 cm risers on 28 cm treads from 2.5 m, a metre's landing, eight down; a 20°
// rise from 2 m to a plateau 2.2 m up, then down)
const flight = (_x: number, z: number) => {
  const u = z - 2.5;
  if (u < 0) return 0;
  const up = Math.min(8, Math.floor(u / 0.28) + 1);
  if (u < 8 * 0.28) return up * 0.17;
  const v = u - 8 * 0.28 - 1;
  if (v < 0) return 8 * 0.17;
  return Math.max(0, (8 - Math.floor(v / 0.28) - 1) * 0.17);
};
const T20 = Math.tan(20 * D);
// (a ledge `h` high she starts on, its edge 3.5 m along)
const ledge = (h: number) => (_x: number, z: number) => (z < 3.5 ? h : 0);
const hill = (z: number) => Math.max(0, Math.min(2.2, (z - 2) * T20, (2 + 2.2 / T20 + 2 - z) * T20));
// (phase 7's courses: where the swimmer is — each stroke at its own water a cycle)
const BREAST_V = STROKE.breast.m / STROKE.breast.s;
const CRAWL_V = STROKE.crawl.m / STROKE.crawl.s;
const UNDER_V = STROKE.under.m / STROKE.under.s;
const swimZ = (t: number) => (t < 3 ? 0 : t < 9 ? (t - 3) * BREAST_V : 6 * BREAST_V + Math.min(5, t - 9) * CRAWL_V);
// (under: down after the duck dive, level, up to the surface by 9 s)
const underPitch = (t: number) => (t < 5 ? -0.35 : t < 7.2 ? 0 : 0.7);
const UNDER: [number, number][] = [];
{
  let z = 0;
  let d = 0;
  for (let i = 0; i <= 1200; i++) {
    const t = i / 100;
    UNDER.push([z, d]);
    const v = t < 1.5 ? 0 : t < 3 ? BREAST_V : t < 3 + DUCK_S ? 0.6 : t < 9 ? UNDER_V : BREAST_V;
    const p = t < 3 ? 0 : t < 3 + DUCK_S ? -1.2 : t < 9 ? underPitch(t) : 0;
    z += (v * Math.cos(p)) / 100;
    d = t < 3 + DUCK_S && t >= 3 ? d + 1.1 / DUCK_S / 100 : Math.max(0, d - (v * Math.sin(p)) / 100);
    if (t >= 3 + DUCK_S && t < 9 && t > 7.2) d = Math.max(0, d);
  }
}
const underAt = (t: number) => UNDER[Math.max(0, Math.min(UNDER.length - 1, Math.round(t * 100)))];
const underZ = (t: number) => underAt(t)[0];
const underDepth = (t: number) => underAt(t)[1];
// (the dive: standing on the edge 3.2 m along, in at 1 s; under, up, a breaststroke across to the far side's edge, out)
const DIVE_AT = 1;
const OUT_AT = 9.7;
const POOL = -0.35;
function diveCourse(t: number): [number, number, number] | null {
  if (t < DIVE_AT) return [0, 0, 3.2];
  if (t < DIVE_AT + DIVE_S) {
    const u = (t - DIVE_AT) / DIVE_S;
    return [0, -2.1 * u * u + 1.6 * u * (1 - u), 3.2 + 2.6 * u];
  }
  const t1 = DIVE_AT + DIVE_S;
  if (t < 5.3) {
    const u = (t - t1) / (5.3 - t1);
    return [0, -2.1 + (POOL - SEA + 2.1) * u * u * (3 - 2 * u), 5.8 + (t - t1) * UNDER_V];
  }
  const z0 = 5.8 + (5.3 - t1) * UNDER_V;
  if (t < OUT_AT) return [0, POOL - SEA, Math.min(12.85, z0 + (t - 5.3) * BREAST_V)];
  if (t < OUT_AT + 0.7) {
    const u = (t - OUT_AT) / 0.7;
    return [0, (POOL - SEA) * (1 - u), 12.85 + 0.95 * u];
  }
  return null;
}

// ── phase 10: people — each by who they are, walking at their own speed; one through the moods
const WHO: [string, Traits][] = [
  ["a calm young man, slim", { gender: "masculine", build: "slim", age: 0.2, persona: "calm", seed: 11 }],
  ["a calm woman, regular", { gender: "feminine", build: "regular", age: 0.4, persona: "calm", seed: 12 }],
  ["a bouncy young woman", { gender: "feminine", build: "slim", age: 0.15, persona: "bouncy", seed: 13 }],
  ["a heavy broad man", { gender: "masculine", build: "broad", age: 0.45, persona: "heavy", seed: 14 }],
  ["a brisk woman", { gender: "feminine", build: "regular", age: 0.35, persona: "brisk", seed: 15 }],
  ["a tired man", { gender: "masculine", build: "regular", age: 0.5, persona: "tired", seed: 16 }],
  ["an old woman", { gender: "feminine", build: "slim", age: 0.85, persona: "calm", seed: 17 }],
  ["an old man, broad", { gender: "masculine", build: "broad", age: 0.8, persona: "old", seed: 18 }],
];
const PEOPLE: [string, GraphScript][] = [
  ...WHO.map(
    ([name, person]) =>
      [`people: ${name}`, { speed: (t: number) => (t > 0.5 && t < 7 ? 1 : 0), len: 9, person }] as [
        string,
        GraphScript,
      ],
  ),
  [
    // (round 15: a player standing — Mixamo's idle and the smart idle over it: weight shifts, bored past 30 s the
    // warm-ups, a sprint and stood again — shaken off —, struck, then tired — the sad one)
    "graph: a player standing — Mixamo's smart idle",
    {
      speed: (t) => (t > 40 && t < 44.5 ? 5 : 0),
      sprint: (t) => t > 40 && t < 44.5,
      quick: true,
      len: 75,
      person: { ...WHO[1][1], player: true },
      action: (t) => (t > 58 && t < 59 ? 1 : 0),
      mood: (t) => ({ tired: t > 64 ? 1 : 0 }),
    },
  ],
  [
    "people: one walking hurt, tired, cold, scared",
    {
      speed: (t) => (t > 0.5 && t < 25 ? 1 : 0),
      len: 28,
      person: WHO[1][1],
      mood: (t) => ({
        hurt: t > 2 && t < 7 ? 1 : 0,
        tired: t > 8 && t < 13 ? 1 : 0,
        cold: t > 14 && t < 19 ? 1 : 0,
        scared: t > 20 && t < 25 ? 1 : 0,
      }),
    },
  ],
];

// ── phase 11: night — the torch, the crawl, a kneel, the bonnet; the shadowed
const whole = (m: {
  m: { pose: import("@/world/chars/rig").Pose; lift: [number, number, number] };
  hands?: unknown;
}) => ({
  a: { pose: m.m.pose, lift: m.m.lift, hands: (m.hands ?? null) as import("@/world/chars/anim/acts").Hands | null },
  whole: true,
});
const NIGHT: [string, GraphScript][] = [
  [
    "night: the torch held out, looking round, walking scared",
    {
      speed: (t) => (t > 6 && t < 13 ? 0.7 : 0),
      len: 15,
      mood: (t) => ({ scared: t > 6 ? 0.8 : 0 }),
      act: (t) => ({ a: N11.torch2(0.6 * Math.sin(t * 0.5), 0.1 * Math.sin(t * 0.8), t, 0.7, t * 0.25) }),
    },
  ],
  [
    "night: down on hands and knees, crawling",
    { speed: () => 0, len: 6, act: (t) => whole(N11.crawl2(((t * 0.6) / 0.42) % 1, t, true)) },
  ],
  ["night: kneeling by someone down", { speed: () => 0, len: 6, act: (t) => whole(N11.kneel2(t, 0.6)) }],
  ["night: under a car's bonnet", { speed: () => 0, len: 6, act: (t) => whole(N11.bonnet2(t)) }],
  [
    "night: the shadowed — lurch, lurk, windup, strike, exposed, recoil",
    {
      speed: () => 0,
      len: 18,
      act: (t) => {
        const k = (["lurch", "lurk", "windup", "strike", "exposed", "recoil"] as const)[Math.min(5, Math.floor(t / 3))];
        const r = N11.shade2(k, t % 3, 4, false, k === "recoil" || k === "exposed" ? 0.8 : 0);
        return { a: { pose: r.m.pose, lift: r.m.lift }, whole: r.legs };
      },
    },
  ],
];

// ── phase 13: the face — each mood held, then talking, the eyes on their own
const FACES: [string, GraphScript][] = [
  [
    "face: the moods one after another — happy, sad, angry, scared, surprised, tired, cold, hurt",
    {
      speed: () => 0,
      len: 24,
      face: (t) => {
        const m = (["happy", "sad", "angry", "scared", "surprised", "tired", "cold", "hurt"] as const)[
          Math.min(7, Math.floor(t / 3))
        ];
        return { mood: { [m]: 1 }, look: { yaw: 0, pitch: 0 } };
      },
    },
  ],
  ["face: talking, looking about", { speed: () => 0, len: 10, face: () => ({ speaking: true }) }],
  ["face: the eyes on their own, blinking", { speed: () => 0, len: 12, face: () => ({}) }],
];

// ── phase 9: the acts
const CHAIR = { hx: 0.22, hy: 0.21, hz: 0.22, x: 0, y: 0.21, z: 0.04 };
const DESK = { hx: 0.55, hy: 0.36, hz: 0.25, x: 0, y: 0.36, z: 0.62 };
const COUNTER = { hx: 0.6, hy: 0.47, hz: 0.25, x: 0, y: 0.47, z: 0.62 };
const DOOR = { hx: 0.45, hy: 1.0, hz: 0.02, x: 0.2, y: 1.0, z: 0.55 };
const SEAT = { drop: -0.36, floor: 0 };
const KEYS: [number, number, number] = [0, 0.74, 0.46];
const span = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
/** (a script's acts one after another: [from s, the act at its own time]) */
const seq = (t: number, parts: [number, (u: number) => ReturnType<NonNullable<GraphScript["act"]>>][]) => {
  let pick: (typeof parts)[number] | null = null;
  for (const p of parts) if (t >= p[0]) pick = p;
  return pick ? pick[1](t - pick[0]) : null;
};
/** sat down at 1 s, up at `up` s */
const sat = (t: number, up: number, typing: boolean, keys?: [number, number, number]) => {
  if (t < 1) return null;
  const rising = t > up;
  const u = rising ? 1 - span(t, up, up + 1.7) : span(t, 1, 2.9);
  if (rising && u <= 0) return null;
  return { a: A9.sit2(u, rising, Math.max(0, t - 2.9), typing, SEAT, 3, keys), whole: true, drop: SEAT.drop };
};
const ACTS: [string, GraphScript][] = [
  [
    "acts: sit down on a chair, sat (a variation), up",
    { speed: () => 0, len: 40, props: [CHAIR], act: (t) => sat(t, 36, false) },
  ],
  [
    "acts: sat at a desk, typing",
    { speed: () => 0, len: 14, props: [CHAIR, DESK], act: (t) => sat(t, 11, true, KEYS) },
  ],
  [
    "acts: the phone — text, a call, a photo, a selfie",
    {
      speed: () => 0,
      len: 25,
      act: (t) =>
        seq(t, [
          [0.5, (u) => ({ a: A9.phone2("text", "", u, false, 2) })],
          [7, (u) => ({ a: A9.phone2("call", "", u, u > 4, 2) })],
          [15, (u) => ({ a: A9.phone2("photo", "", u, false, 2) })],
          [20, (u) => ({ a: A9.phone2("selfie", "peace", u, false, 2) })],
        ]),
    },
  ],
  [
    "acts: walking on the phone",
    {
      speed: (t) => (t > 0.5 && t < 11 ? 1.3 : 0),
      len: 13,
      act: (t) => (t > 1 ? { a: A9.phone2("text", "", t - 1, false, 4) } : null),
    },
  ],
  [
    "acts: a mug held, sipped",
    { speed: () => 0, len: 12, act: (t) => ({ a: A9.hold2(Math.max(0, Math.sin((t * Math.PI) / 4)) ** 2, t) }) },
  ],
  [
    "acts: busy — at a computer, the whiteboard, a gamepad, the vending machine, coffee",
    {
      speed: () => 0,
      len: 30,
      props: [DESK],
      act: (t) =>
        seq(t, [
          [0.5, (u) => ({ a: A9.busy2("computer", u, 2, KEYS) })],
          [6, (u) => ({ a: A9.busy2("whiteboard", u, 2) })],
          [12, (u) => ({ a: A9.busy2("gamepad", u, 2) })],
          [18, (u) => ({ a: A9.busy2("vending", u, 2) })],
          [24, (u) => ({ a: A9.busy2("coffee", u, 2) })],
        ]),
    },
  ],
  [
    "acts: together — a handshake, a thing given, a wave, a high five",
    {
      speed: () => 0,
      len: 15,
      act: (t) =>
        seq(t, [
          [0.5, (u) => (u < 3.2 ? { a: A9.together2("handshake", u / 3.2, 0.3) } : null)],
          [4, (u) => (u < 3 ? { a: A9.together2("give", u / 3, 0.5) } : null)],
          [7.5, (u) => (u < 2.4 ? { a: A9.together2("wave", u / 2.4, 0.3) } : null)],
          [10.5, (u) => (u < 1.6 ? { a: A9.together2("highfive", u / 1.6, 0.45) } : null)],
        ]),
    },
  ],
  [
    "acts: emotes — wave, clap, laugh, fire, coffee",
    {
      speed: () => 0,
      len: 26,
      act: (t) =>
        seq(t, [
          [0.5, (u) => (u < 2.1 ? { a: A9.emote2("wave", u) } : null)],
          [3, (u) => (u < 5.6 ? { a: A9.emote2("clap", u) } : null)],
          [9, (u) => (u < 6.4 ? { a: A9.emote2("laugh", u) } : null)],
          [16, (u) => (u < 5.3 ? { a: A9.emote2("fire", u) } : null)],
          [22, (u) => (u < 3.5 ? { a: A9.emote2("coffee", u) } : null)],
        ]),
    },
  ],
  [
    "acts: leant on a counter",
    { speed: () => 0, len: 8, props: [COUNTER], act: (t) => (t > 0.5 ? { a: A9.lean2(0.94, t) } : null) },
  ],
  [
    "acts: something picked up",
    {
      speed: () => 0,
      len: 5,
      act: (t) => (t > 0.5 && t < 3.6 ? { a: A9.pickup2(span(t, 0.5, 3.6), [-0.18, 0.08, 0.42]), whole: true } : null),
    },
  ],
  [
    "acts: a door opened",
    {
      speed: () => 0,
      len: 4,
      props: [DOOR],
      act: (t) => (t > 0.4 && t < 3 ? { a: A9.door2(span(t, 0.4, 3), [-0.2, 1.0, 0.5]) } : null),
    },
  ],
];

const GRAPHS: [string, GraphScript][] = [
  ["graph: stand, walk, stop", { speed: (t) => (t > 1 && t < 6 ? 1.1 : 0), len: 10 }],
  ["graph: stop and go again", { speed: (t) => (t > 0.8 && t < 4.5 ? 1.1 : t > 5.6 && t < 8.5 ? 1.1 : 0), len: 12 }],
  ["graph: walk fast and slow", { speed: (t) => (t < 0.6 ? 0 : t < 4 ? 1.4 : t < 7 ? 0.8 : t < 8 ? 1.1 : 0), len: 11 }],
  [
    "graph: turns on the spot",
    {
      speed: () => 0,
      len: 16,
      seed: 4,
      heading: (t) => (t < 1 ? 0 : t < 4 ? 90 * D : t < 8 ? -90 * D : t < 12 ? -45 * D : 135 * D),
    },
  ],
  ...[1, 2, 3, 4].map(
    (seed) => [`graph: standing (person ${seed})`, { speed: () => 0, len: 30, seed }] as [string, GraphScript],
  ),
  // (phase 3: moving)
  [
    "graph: walk, jog, run, sprint, stop",
    {
      speed: (t) => (t < 0.6 ? 0 : t < 4.5 ? 1.3 : t < 6.5 ? 3 : t < 8.5 ? 3.6 : t < 11 ? 8.2 : 0),
      len: 15,
    },
  ],
  ["graph: jog start and stop", { speed: (t) => (t > 0.6 && t < 5 ? 2.8 : 0), len: 9 }],
  ["graph: run start and stop", { speed: (t) => (t > 0.6 && t < 5 ? 4 : 0), len: 9 }],
  [
    "graph: set off turning (90° left, then 120° right)",
    {
      speed: (t) => ((t > 0.6 && t < 3.6) || (t > 6 && t < 9) ? 1.2 : 0),
      heading: (t) => (t < 6 ? 90 * D : -30 * D),
      len: 12,
    },
  ],
  [
    "graph: pivots walking (180° and back)",
    { speed: (t) => (t > 0.6 && t < 11 ? 1.2 : 0), heading: (t) => (t < 4.5 ? 0 : t < 8 ? 179 * D : 0), len: 14 },
  ],
  [
    "graph: pivots running (180° and back)",
    { speed: (t) => (t > 0.6 && t < 11 ? 3.6 : 0), heading: (t) => (t < 4.5 ? 0 : t < 8 ? 179 * D : 0), len: 14 },
  ],
  [
    "graph: locked on — sideways, back, diagonals",
    {
      speed: (t) => (t > 0.6 && t < 15 ? 0.9 : 0),
      dir: (t) => [0, 90, 180, -90, -135, 45, 0][Math.min(6, Math.floor(t / 2.2))] * D,
      len: 18,
    },
  ],
  // (phase 4: the ground — the flights a real stair's, 17 cm risers and 28 cm treads)
  ["graph: up and down stairs (walking)", { speed: (t) => (t > 0.6 && t < 12 ? 1.1 : 0), ground: flight, len: 14 }],
  ["graph: up and down stairs (running)", { speed: (t) => (t > 0.6 && t < 6 ? 3.6 : 0), ground: flight, len: 9 }],
  [
    "graph: up and down a 20° slope",
    { speed: (t) => (t > 0.6 && t < 11 ? 1.2 : 0), ground: (_x, z) => hill(z), len: 13 },
  ],
  ["graph: deep snow", { speed: (t) => (t > 0.6 && t < 8 ? 0.9 : 0), deep: 0.3, len: 10 }],
  // (phase 6: air — the ledges' edges at 3 m along)
  ["graph: standing jump", { speed: () => 0, jumps: [1.2, 3.2], ground: () => 0, len: 5 }],
  ["graph: running jump", { speed: (t) => (t > 0.6 && t < 7 ? 3.6 : 0), jumps: [3.6], ground: () => 0, len: 9 }],
  ["graph: walk off a 1.5 m ledge", { speed: (t) => (t > 0.6 && t < 6 ? 1.1 : 0), ground: ledge(1.5), len: 8 }],
  ["graph: run off a 3 m ledge (the roll)", { speed: (t) => (t > 0.6 && t < 6 ? 3.6 : 0), ground: ledge(3), len: 8 }],
  // (phase 6: Flowmotion — the body's way the core's; the wall, the rail, the edge, the pole drawn)
  [
    "graph: Flowmotion — run along a wall",
    {
      speed: () => 0,
      ground: () => 0,
      flow: (t) => (t > 1 && t < 4 ? { kind: "wallside", t: t - 1, side: -1, speed: 5 } : null),
      path: (t) => (t > 1 && t < 4 ? [0, 1.1, (t - 1) * 5] : null),
      props: [{ hx: 0.05, hy: 2, hz: 9, x: -0.72, y: 2, z: 7.5 }],
      len: 5,
    },
  ],
  [
    "graph: Flowmotion — run up a wall",
    {
      speed: () => 0,
      ground: () => 0,
      flow: (t) => (t > 1 && t < 2 ? { kind: "wallrun", t: t - 1, speed: 4 } : null),
      path: (t) => (t > 1 && t < 2 ? [0, (t - 1) * 4, 0] : null),
      props: [{ hx: 1.5, hy: 3, hz: 0.1, x: 0, y: 3, z: 0.78 }],
      len: 3,
    },
  ],
  [
    "graph: Flowmotion — grind a rail",
    {
      speed: () => 0,
      ground: () => 0,
      flow: (t) => (t > 1 && t < 4 ? { kind: "grind", t: t - 1, speed: 4 } : null),
      path: (t) => (t > 1 && t < 4 ? [0, 0.9, (t - 1) * 4] : null),
      props: [{ hx: 0.03, hy: 0.03, hz: 9, x: 0, y: 0.87, z: 7 }],
      len: 5,
    },
  ],
  [
    "graph: Flowmotion — hang, climb up",
    {
      speed: () => 0,
      ground: (_x, z) => (z > 0.32 ? 2 : 0),
      flow: (t) =>
        t > 1 && t < 3
          ? { kind: "hang", t: t - 1, top: 1.45 }
          : t >= 3 && t < 3.34
            ? { kind: "climb", t: (t - 3) / 0.34, top: 2 - (0.55 + ((t - 3) / 0.34) * 1.45) }
            : null,
      path: (t) =>
        t > 1 && t < 3
          ? [0, 0.55, 0]
          : t >= 3 && t < 3.34
            ? [0, 0.55 + ((t - 3) / 0.34) * 1.45, ((t - 3) / 0.34) * 0.6]
            : t >= 3.34
              ? [0, 2, 0.6]
              : null,
      len: 5,
    },
  ],
  [
    "graph: Flowmotion — swing round a pole",
    {
      speed: () => 0,
      ground: () => 0,
      flow: (t) => (t > 1 && t < 4 ? { kind: "swing", t: t - 1, side: 1, r: 0.42 } : null),
      path: (t) => (t > 1 && t < 4 ? [0, 0.6, 0] : null),
      pole: [0.42, 0],
      len: 5,
    },
  ],
  [
    "graph: Flowmotion — spin, flip, dash",
    {
      speed: () => 0,
      ground: () => 0,
      flow: (t) =>
        t > 1 && t < 1.6
          ? { kind: "spin", t: (t - 1) / 0.6 }
          : t > 2.4 && t < 2.9
            ? { kind: "flip", t: (t - 2.4) / 0.5 }
            : t > 3.6 && t < 3.8
              ? { kind: "adash", t: (t - 3.6) / 0.2 }
              : null,
      path: (t) =>
        t > 0.9 && t < 1.7
          ? [0, 1.2 * Math.sin(Math.PI * ((t - 0.9) / 0.8)), 0]
          : t > 2.3 && t < 3
            ? [0, 1.2 * Math.sin(Math.PI * ((t - 2.3) / 0.7)), 0]
            : t > 3.5 && t < 3.9
              ? [0, 0.8, (t - 3.5) * 6]
              : null,
      len: 5,
    },
  ],
  [
    // (phase 15: the user's Mixamo moves at the world's pace — running, Shift's sprint, C's slide over its 1.2 s, the
    // run on, Q's roll over its 0.8 s)
    "graph: run, sprint, slide, roll (Mixamo)",
    {
      speed: (t) => (t < 0.5 ? 0 : t < 2 ? 5 : t < 4 ? 8.2 : t < 5.2 ? 0 : t < 7 ? 5 : t < 7.8 ? 0 : t < 9 ? 5 : 0),
      sprint: (t) => t >= 2 && t < 4,
      quick: true,
      flow: (t) => (t >= 4 && t < 5.2 ? { kind: "slide", t: (t - 4) / 1.2 } : null),
      verb: (t) => (t >= 7 && t < 7.8 ? { kind: "roll", t: (t - 7) / 0.8 } : null),
      len: 10,
    },
  ],
  [
    "graph: mantle, slide",
    {
      speed: () => 0,
      ground: (_x, z) => (z > 0.45 && z < 3 ? 1.3 : 0),
      flow: (t) =>
        t > 1 && t < 1.6
          ? { kind: "mantle", t: (t - 1) / 0.6, top: 1.3 - ((t - 1) / 0.6) * 1.3 }
          : t > 4 && t < 4.7
            ? { kind: "slide", t: (t - 4) / 0.7 }
            : null,
      path: (t) =>
        t > 1 && t < 1.6
          ? [0, ((t - 1) / 0.6) * 1.3, ((t - 1) / 0.6) * 0.7]
          : t >= 1.6 && t < 3.5
            ? [0, 1.3, 0.7]
            : t > 4 && t < 4.7
              ? [0, 0, 3.6 + (t - 4) * 5]
              : null,
      len: 6,
    },
  ],
  // (phase 7: the water — a pool 3 m deep, its surface at 0; a swimmer rides SEA under it)
  [
    "graph: swim — tread, breaststroke, crawl, tread",
    {
      speed: () => 0,
      ground: () => -3,
      water: 0,
      swim: (t) =>
        t < 3
          ? { mode: "tread", t }
          : t < 9
            ? { mode: "breast", t: (t - 3) / STROKE.breast.s }
            : t < 14
              ? { mode: "crawl", t: (t - 9) / STROKE.crawl.s }
              : { mode: "tread", t: t - 14 },
      path: (t) => [0, -SEA, swimZ(t)],
      len: 16,
    },
  ],
  [
    "graph: swim — duck dive, under, up again",
    {
      speed: () => 0,
      ground: () => -4,
      water: 0,
      swim: (t) =>
        t < 1.5
          ? { mode: "tread", t }
          : t < 3
            ? { mode: "breast", t: (t - 1.5) / STROKE.breast.s }
            : t < 3 + DUCK_S
              ? { mode: "duck", t: (t - 3) / DUCK_S }
              : t < 9
                ? { mode: "under", t: (t - 3 - DUCK_S) / STROKE.under.s, pitch: underPitch(t) }
                : { mode: "breast", t: (t - 9) / STROKE.breast.s },
      path: (t) => [0, -SEA - underDepth(t), underZ(t)],
      len: 12,
    },
  ],
  [
    "graph: dive in, swim across, climb out",
    {
      speed: (t) => (t > 0.6 && t < 1.9 ? 3.6 : 0),
      ground: (_x, z) => (z < 3.5 || z > 13.5 ? 0 : -3),
      water: -0.35,
      swim: (t) =>
        t >= DIVE_AT && t < DIVE_AT + DIVE_S
          ? { mode: "dive", t: (t - DIVE_AT) / DIVE_S }
          : t >= DIVE_AT + DIVE_S && t < 5.3
            ? { mode: "under", t: (t - DIVE_AT - DIVE_S) / STROKE.under.s, pitch: 0.3 }
            : t >= 5.3 && t < OUT_AT
              ? { mode: "breast", t: (t - 5.3) / STROKE.breast.s }
              : null,
      flow: (t) =>
        t >= OUT_AT && t < OUT_AT + 0.7
          ? { kind: "mantle", t: (t - OUT_AT) / 0.7, top: 1.6 - ((t - OUT_AT) / 0.7) * 1.6 }
          : null,
      path: diveCourse,
      len: 13,
    },
  ],
  [
    "graph: wade in, out to the chest, back",
    {
      speed: (t) => (t > 0.6 && t < 12 ? 1.0 : 0),
      heading: (t) => (t > 6.2 ? Math.PI : 0),
      ground: (_x, z) => -Math.max(0, Math.min(1.3, (z - 1.5) * 0.4)),
      water: 0,
      wades: true,
      len: 14,
    },
  ],
  // (phase 5: crouch and stealth)
  [
    "graph: crouch, sneak, stop, stand",
    { speed: (t) => (t > 3 && t < 8 ? 0.7 : 0), crouch: (t) => t > 1 && t < 10.5, len: 13 },
  ],
  [
    "graph: crouch while walking",
    { speed: (t) => (t > 0.6 && t < 10 ? 1.1 : 0), crouch: (t) => t > 4 && t < 7.5, len: 12 },
  ],
  [
    "graph: crouched, set off turning (90° left)",
    { speed: (t) => (t > 3 && t < 6.5 ? 0.6 : 0), crouch: (t) => t > 0.8, heading: () => 90 * D, len: 8 },
  ],
  // (phase 9: the acts — acts137.ts over the graph's stand or walk; the bench's chair, desk, counter, door drawn)
  ...ACTS,
  ...PEOPLE,
  ...NIGHT,
  ...FACES,
  [
    "graph: run round a bend (the lean)",
    { speed: (t) => (t > 0.6 && t < 12 ? 3.6 : 0), turn: (t) => (t > 4 && t < 9 ? 1.2 : 0), len: 15 },
  ],
];

/** A graph clip worked out: the graph stepped at `rate`, the body carried by its root motion where it leads and by
 *  the walk's own speed (the capsule's) where it doesn't; heading three's (rotation.y). */
export function graphTable(clip: Clip, rate: number): Frame[] | null {
  if (!P || !clip.graph) return null;
  const script = SCRIPTS.get(clip.name);
  const who = script?.person ? personSet(P, script.person) : null;
  const face = script?.face ? new Face(script.person?.seed ?? script.seed ?? 0) : null;
  const g = new LocoGraph(P, who?.set, script?.person?.seed ?? script?.seed ?? 0);
  const pins = new FootPins();
  const fit = new GroundFit();
  const dt = 1 / rate;
  const n = Math.round(clip.len * rate) + 1;
  let x = 0;
  let z = 0;
  let yaw = 0;
  // (phase 4: the body on its ground — a slope's at once, a step eased over a quick spring, as the game's shown body
  // is — and the ground under her in her space)
  const G = script?.ground ?? (() => 0);
  let cOff = 0;
  let cv = 0;
  let gWas = G(0, 0);
  let cy = gWas;
  // (phase 6: the body in the air — up, its rise, a push coming)
  let up = false;
  let vz = 0;
  let takeoff = -1;
  const her = (X: number, Z: number, Y: number, R: number) => (lx: number, lz: number) => {
    const w = moveInScene({ x: lx, z: lz }, R, new Vector3());
    return G(X + w.x, Z + w.z) - Y;
  };
  const out: Frame[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const turn = script?.turn?.(t) ?? 0;
    const o = g.update(dt, {
      // (phase 10: a person walks at their own walk's speed — the script's as a fraction of it)
      speed: who ? clip.graph(t) * who.walkSpeed : clip.graph(t),
      mood: script?.mood?.(t),
      action: script?.action?.(t),
      face: script?.heading ? Math.atan2(Math.sin(script.heading(t) - yaw), Math.cos(script.heading(t) - yaw)) : 0,
      dir: script?.dir?.(t) ?? 0,
      turn,
      stairs: script?.ground ? stairsAhead(her(x, z, cy, yaw)) : null,
      crouch: script?.crouch?.(t) ?? false,
      air: { up, vz, above: up ? Math.max(0, cy - G(x, z)) : 0, takeoff },
      flow: script?.flow?.(t) ?? null,
      verb: script?.verb?.(t) ?? null,
      sprint: script?.sprint?.(t) ?? false,
      quick: script?.quick,
      actual: script?.quick ? clip.graph(t) : undefined,
      swim: script?.swim?.(t) ?? null,
      wade: script?.wades ? Math.max(0, (script.water ?? 0) - G(x, z)) : 0,
    });
    if (o.leads) {
      const m = moveInScene(o.move, yaw);
      x += m.x;
      z += m.z;
      yaw += o.move.yaw;
    } else {
      // (the capsule: at the cycle's speed, the way it's played off her facing, turning as the script has it)
      const m = moveInScene(
        { x: Math.sin(o.walkWay) * o.walkSpeed * dt, z: Math.cos(o.walkWay) * o.walkSpeed * dt },
        yaw,
      );
      x += m.x;
      z += m.z;
      yaw += turn * dt;
    }
    const gNow = G(x, z);
    // (a push: 0.04 s to the feet leaving, up at 6 m/s — 0.7 m under KH's g)
    if (script?.jumps?.some((j) => Math.abs(t - j) < dt / 2) && !up) takeoff = 0.04;
    if (takeoff >= 0) {
      takeoff -= dt;
      if (takeoff < 0) {
        up = true;
        vz = 6;
      }
    }
    // (stepping off an edge more than a step down: falling)
    if (!up && gNow < cy - 0.4) {
      up = true;
      vz = 0;
    }
    if (up) {
      vz -= 26 * dt;
      cy += vz * dt;
      if (cy <= gNow) {
        cy = gNow;
        up = false;
        vz = 0;
        cOff = 0;
        cv = 0;
      }
      gWas = gNow;
    } else {
      if (Math.abs(gNow - gWas) > 0.03) cOff -= gNow - gWas;
      gWas = gNow;
      const y = (4 * Math.LN2) / 0.08 / 2;
      const j = cv + cOff * y;
      const ex = Math.exp(-y * dt);
      cOff = ex * (cOff + j * dt);
      cv = ex * (cv - j * y * dt);
      cy = gNow + cOff;
    }
    // (a Flowmotion move's body where the core has it)
    const pth = script?.path?.(t);
    if (pth) {
      [x, cy, z] = pth;
      up = cy > G(x, z) + 0.05;
      vz = 0;
    }
    const d = g.debug();
    const feet = o.feet ? pins.apply(o.pose, o.feet, o.down, { x, z, yaw }, dt) : undefined;
    const gr =
      feet && (script?.ground || script?.deep) && !script?.swim?.(t)
        ? fit.apply(
            o.pose,
            o.lift,
            feet,
            o.down,
            {
              at: her(x, z, cy, yaw),
              deep: script?.wades ? wadeLift(Math.max(0, (script.water ?? 0) - G(x, z))) : script?.deep,
              airborne: up || !!script?.flow?.(t) || !!script?.swim?.(t),
            },
            dt,
          )
        : null;
    // (phase 9: an act over it — the upper body, or the whole of her sat or picking up)
    const ac = script?.act?.(t) ?? null;
    let aPose = gr?.pose ?? o.pose;
    let aLift = gr?.lift ?? o.lift;
    if (ac) {
      const UP = ["spine", "chest", "neck", "head", "shoulderL", "elbowL", "wristL", "shoulderR", "elbowR", "wristR"];
      aPose = { ...aPose };
      for (const j of Object.keys(ac.a.pose) as (keyof typeof aPose)[])
        if (ac.whole || UP.includes(j) || /^(fingers|index|thumb)/.test(j)) aPose[j] = ac.a.pose[j];
      if (ac.whole) {
        const l = ac.a.lift ?? [0, 0, 0];
        aLift = [l[0], l[1] + (ac.drop ?? 0) * (ac.a.settle ?? 0), l[2]];
      }
    }
    const fo = face && script?.face ? face.update(dt, script.face(t)) : null;
    // (the face's close-ups: the trunk and head held upright, the idle's own looks about kept off the face)
    if (fo) aPose = { ...aPose, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0] };
    out.push({
      ...(fo ? { face: { ...fo.shapes } } : {}),
      pose: aPose,
      lift: aLift,
      root: { x, y: script?.ground || pth ? cy : 0, z, yaw },
      eyes: fo ? [fo.eyes[0], fo.eyes[1]] : [0, 0],
      blink: 0,
      feet: ac?.whole ? undefined : (gr?.feet ?? feet),
      tilt: o.tilt ?? gr?.tilt,
      hands: (ac ? (ac.a.hands ?? undefined) : undefined) ?? o.hands ?? undefined,
      down: o.down,
      debug: `${d.state} · ${d.clip} ${d.t.toFixed(2)} s${d.rate !== 1 ? ` ×${d.rate.toFixed(2)}` : ""} · blend ${Math.round(
        d.blend * 100,
      )}% · next ${d.next ? `${d.next.foot} in ${d.next.in.toFixed(2)} s` : "—"} · wants ${clip.graph(t).toFixed(1)} m/s`,
    });
  }
  return out;
}

export function mocapClips(): Clip[] {
  const graphs = GRAPHS.map(([name, sc]) => {
    SCRIPTS.set(name, sc);
    return {
      name,
      group: "plan 137 · graph",
      len: sc.len,
      graph: sc.speed,
      ground: sc.ground,
      props: sc.props,
      pole: sc.pole,
      water: sc.water,
      // (in the water: looked at from over the surface, on the swimmer)
      ...(sc.swim ? { rise: 1.6, look: () => 1.1 } : {}),
    } as Clip;
  });
  return [
    ...graphs,
    ...IDS.map(([id, name]) => {
      const c = () => P?.clips[id];
      // (a whole number of cycles nearest 2.4 s, so the bench's loop joins)
      const len = () => {
        const k = c();
        return k ? Math.max(1, Math.round(2.4 / k.dur)) * k.dur : 2;
      };
      const clip: Clip = {
        name,
        group: "plan 137 · captured",
        get len() {
          return len();
        },
        raw: {
          after: (_x, t) => {
            const k = c();
            if (!P || !k) return { pose: {}, lift: [0, 0, 0] } as Moved;
            const s = sampleClip(P, k, t);
            return { pose: s.pose, lift: s.lift, feet: s.feet ?? undefined, down: s.down } as Moved;
          },
          // (today's walk at the clip's speed, over the same ground: its phase by the distance)
          before: (x, t) => {
            const k = c();
            const v = k?.speed ?? 1.4;
            return x.H.walk2Pose(mod1((v * t) / x.H.walk2Stride(x.T, x.gait)), x.T, 0, { gait: x.gait });
          },
          root: (t) => {
            const k = c();
            if (!P || !k) return { x: 0, y: 0, z: 0, yaw: 0 };
            const r = sampleClip(P, k, t).root;
            return { x: r.x, y: 0, z: r.z, yaw: r.yaw };
          },
        },
      } as Clip;
      return clip;
    }),
  ];
}

/** (the leg fit lives with the player: world/chars/anim/mocap.ts) */
export { fitOnModel as fitOn } from "@/world/chars/anim/mocap";
