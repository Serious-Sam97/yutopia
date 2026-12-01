// Plan 137 phase 10 — people (F8a): GTA's movement sets. Each person gets a way of walking and of standing from who they
// are — their age (the face's, plan 131), gender, build and persona (`AvatarLayers.gait`: calm, bouncy, heavy; the
// folk's brisk, tired, old) — picked by their seed among the styles that fit (100STYLE's: proud, strutting,
// hands in the pockets, arms behind the back, stiff, swaggering, heavyset, the old's shuffle…), walked at its own
// speed; then their own small ways on top (how far they lean, carry the head, swing the arms, bend the elbows, sway the
// hips, turn the toes out), so two people of a style still don't walk alike. Moods (cold, tired, hurt, scared) are laid
// over any of it by the graph (`GraphIn.mood`): a limp, the depressed walk, arms folded and hunched, walking scared.

import { type MoveSet, SET_104 } from "./graph";
import type { MocapPack } from "./mocap";

export interface Traits {
  /** "feminine" | "masculine" */
  gender: string;
  /** "slim" | "regular" | "broad" */
  build: string;
  /** 0 young … 1 old (the face's) */
  age: number;
  /** the avatar's gait: calm, bouncy, heavy; brisk, tired, old */
  persona: string;
  seed: number;
  /** (round 15) someone's player — not the town's cast: Mixamo's stand and what they do standing, by their state */
  player?: boolean;
}

/** A person's own small ways, laid over whatever they play (rad, or fractions): `lean` the trunk forward, `head` the
 *  chin down, `swing` the arms' swing more or less, `elbow` the elbows bent more or less, `sway` the hips' roll, `toe`
 *  the toes turned out, `wide` the arms carried out from the body, `pace` their speed over the style's. */
export interface Tweak {
  lean: number;
  head: number;
  swing: number;
  elbow: number;
  sway: number;
  toe: number;
  wide: number;
  pace: number;
}

/** The styles a persona walks in, each with the traits that make it likelier (×). */
interface Style {
  walk: string;
  idle?: string;
  w: number;
  fem?: number;
  masc?: number;
  broad?: number;
  slim?: number;
  young?: number;
  old?: number;
}
const BY: Record<string, Style[]> = {
  calm: [
    { walk: "walk104", w: 3 },
    { walk: "walk", w: 2 },
    { walk: "walk-handsinpockets", idle: "idle-handsinpockets", w: 2, young: 1.5 },
    { walk: "walk-armsbehindback", w: 1.2, old: 2.5 },
    { walk: "walk-swingshoulders", w: 1, masc: 2, broad: 1.5 },
    { walk: "walk-wigglehips", w: 0.8, fem: 2.5, masc: 0.3 },
    { walk: "walk-onheels", w: 0.6, fem: 2 },
  ],
  bouncy: [
    { walk: "walk-elated", w: 2, young: 2 },
    { walk: "walk-strutting", w: 2, slim: 1.5 },
    { walk: "walk-proud", idle: "idle-proud", w: 1.5 },
    { walk: "walk-wigglehips", w: 0.8, fem: 2 },
  ],
  heavy: [
    { walk: "walk-heavyset", idle: "idle-heavyset", w: 3, broad: 2 },
    { walk: "walk-stiff", idle: "idle-stiff", w: 1.5 },
    { walk: "walk-duckfoot", w: 1, broad: 1.5 },
    { walk: "walk-swingshoulders", w: 1, masc: 2 },
  ],
  // (brisk: quick walkers — their pace over the style's own a fifth more)
  brisk: [
    { walk: "walk-proud", idle: "idle-proud", w: 1.5 },
    { walk: "walk104", w: 2 },
    { walk: "walk-strutting", w: 1, young: 1.5 },
  ],
  tired: [
    { walk: "walk-depressed", idle: "idle-depressed", w: 2 },
    { walk: "walk-slidefeet", w: 1.5, old: 1.5 },
  ],
  old: [
    { walk: "walk-old", idle: "idle-old", w: 2, old: 2 },
    { walk: "walk-slidefeet", w: 1.2 },
    { walk: "walk-armsbehindback", w: 1.5 },
  ],
};

export { MOODS, type Mood } from "./graph";

/** a seeded number in 0…1 for the n-th thing */
const rnd = (seed: number, n: number) => {
  const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** −1…1, peaked at 0 (most people near the middle) */
const spread = (seed: number, n: number) => (rnd(seed, n) + rnd(seed, n + 50) - 1) * 1.2;

/** Who walks how: the style picked from what fits them (by their seed), its stand, their own tweaks, their speed. */
export function personSet(P: MocapPack, t: Traits): { set: MoveSet; style: string; walkSpeed: number; tweak: Tweak } {
  // (the old walk as their age goes past 65%; the persona's styles otherwise, the ones their traits fit likelier)
  const persona = t.age > 0.72 && t.persona !== "brisk" ? "old" : BY[t.persona] ? t.persona : "calm";
  const fem = t.gender === "feminine";
  const opts = BY[persona].filter((s) => P.clips[s.walk]);
  const weight = (s: Style) =>
    s.w *
    (fem ? (s.fem ?? 1) : (s.masc ?? 1)) *
    (t.build === "broad" ? (s.broad ?? 1) : t.build === "slim" ? (s.slim ?? 1) : 1) *
    (t.age < 0.3 ? (s.young ?? 1) : t.age > 0.55 ? (s.old ?? 1) : 1);
  const total = opts.reduce((a, s) => a + weight(s), 0);
  let r = rnd(t.seed, 1) * total;
  let pick = opts[0] ?? { walk: "walk104", w: 1 };
  for (const s of opts) {
    r -= weight(s);
    if (r <= 0) {
      pick = s;
      break;
    }
  }
  // (their own small ways: each a little either side of most people's, the old and the heavy leaning and bending
  // more, the young swinging their arms more)
  const tweak: Tweak = {
    lean: 0.05 * spread(t.seed, 2) + (t.age > 0.6 ? 0.05 : 0) + (t.build === "broad" ? 0.015 : 0),
    head: 0.07 * spread(t.seed, 3) + (t.age > 0.6 ? 0.06 : 0),
    swing: 0.3 * spread(t.seed, 4) + (t.age < 0.3 ? 0.1 : 0) - (t.age > 0.6 ? 0.15 : 0),
    elbow: 0.35 * spread(t.seed, 5),
    sway: 0.45 * spread(t.seed, 6) + (fem ? 0.2 : -0.1),
    toe: 0.08 * spread(t.seed, 7) + (t.build === "broad" ? 0.04 : 0),
    wide: 0.05 * spread(t.seed, 8) + (t.build === "broad" ? 0.05 : t.build === "slim" ? -0.02 : 0),
    pace: 1 + 0.08 * spread(t.seed, 9) + (t.persona === "brisk" ? 0.2 : 0),
  };
  const c = P.clips[pick.walk];
  const own = c?.speed ?? 1.1;
  // (walked at the style's own speed, give or take theirs — the old's shuffle 0.25 m/s, a rush 1.9: asked much faster,
  // the graph would take her into a jog)
  const walkSpeed = Math.max(0.2, own * tweak.pace);
  // (their way of standing: the style's own if it has one, else one of everyone's by their seed)
  const idles = pick.idle ? [pick.idle, `${pick.idle}-m`] : SET_104.idles;
  const set: MoveSet = {
    ...SET_104,
    walk: pick.walk,
    idle: pick.idle ?? SET_104.idle,
    idles,
    gaits: [pick.walk, "jog104", "run104"],
    // (phase 15: everyone's sprint, Shift's, Mixamo's — their run CMU 104's)
    ...(P.clips.sprintmx ? { sprint: "sprintmx" } : {}),
    tweak,
  };
  // (round 15, the user's: a player stands in Mixamo's "Idle" — its side by their seed — and what they do standing
  // is the graph's smart idle over Mixamo's others; the cast keep their own ways of standing)
  if (t.player && P.clips.mxidle) {
    set.idle = "mxidle";
    set.idles = ["mxidle", "mxidle-m"];
    set.variations = [];
    set.smart = { neutral: "mxidle-neutral", sad: "mxidle-sad", warmups: ["mxidle-warrior", "mxidle-offensive"] };
  }
  // (a walk far slower than the captured start and stop — CMU 104's, to and from 1.15 m/s —: none; she sets off into
  // her own and brakes in step)
  if (walkSpeed < 0.75) {
    set.starts = [];
    set.stops = [];
    set.startTurn = undefined;
  }
  return { set, style: pick.walk, walkSpeed, tweak };
}
