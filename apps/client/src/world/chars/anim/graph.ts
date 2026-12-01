// Plan 137 phase 1 — the runtime (F2a): GTA's way of playing captured clips. A small state graph — standing,
// setting off, moving, stopping, pivoting — each state a clip player (moving: a blend of loops in step); transitions
// picked and timed by the feet (each clip's strikes are its sync markers: a stop entered so its next step lands where
// the walk's would have), blended by inertialization (the old pose's offset and its velocity decayed onto the new
// clip, never a cross-fade's mush); root motion where F3c says the animation leads (setting off, stopping, pivoting,
// standing), the capsule's own way while moving (the cycle's phase run by the distance covered, so its feet never
// slide).
//
// Phase 3 — moving: the loops (walk, jog, run) blended by speed in step (each loop's phase its feet's: 0 at the left
// strike, ½ at the right — GTA's sync markers), the sprint the run played faster with longer strides and a lean (F4c:
// no capture has one); starts by the speed wanted and by angle (a start that turns), stops by speed and by foot, 180°
// pivots at walking and running speed, walking sideways and back blended by the way moved, a lean into turns.
//
// Out of it each update: the pose (the 25 posed joints), the hips' lift, each foot's ankle (her space: the legs are
// solved to them on whichever body: `fitFeet`), which feet are down, and the root's motion this update (her space:
// x her left, z ahead, the turn + to her left) with whether it leads.
import { Euler, Quaternion, Vector3 } from "three";
import { HIP_H, SHIN, THIGH } from "../moves";
import { HANDS, handPose, type JointName, type Pose } from "../rig";
import { eulerOf } from "./euler";
import { type FlowIn, type FlowPose, flowPose } from "./flow";
import { applyLayers, MASKS } from "./layers";
import { type MocapClip, type MocapPack, type Sampled, sampleClip, sampleClipQ, sampleLift, sampleRoot } from "./mocap";
import { type WaterIn, type WaterMode, waterPose, waterRate } from "./water";

/** One person's clips by role (ids in the pack; each start and stop has its mirror, `-m`: the other foot first).
 *  Phase 2: the ways of standing a person's picked from (`idles`, by their seed), what they do now and then
 *  standing (`variations`), and the turns on the spot. Phase 3: the moving loops, starts, stops, pivots, sideways. */
export interface MoveSet {
  idle: string;
  walk: string;
  start: string;
  stop: string;
  idles?: string[];
  variations?: string[];
  /** (round 15) a player's smart idle (Mixamo's): a weight shift now and then; a warm-up after action and in a long
   *  wait; low (tired, hurt), the sad one */
  smart?: { neutral: string; sad: string; warmups: string[] };
  turns?: { L90: string; R90: string };
  /** (phase 3) the loops ahead by speed, slowest first (each its own speed); the last is also the sprint's */
  gaits?: string[];
  /** (phase 15) a sprint loop of its own (Mixamo's), switched to only while she sprints (Shift held) — the run's the
   *  gaits' fastest otherwise */
  sprint?: string;
  /** starts by the speed they set off to (m/s), slowest first */
  starts?: [string, number][];
  /** stops by the speed they brake from (m/s), slowest first */
  stops?: [string, number][];
  /** a start that turns as it sets off (its own turn in the pack; its mirror the other way) */
  startTurn?: string;
  /** 180° pivots by the speed they're taken at (m/s), slowest first */
  pivots?: [string, number][];
  /** walking sideways (to her left; its mirror to her right) and back (its mirror the other foot) */
  side?: { left: string; back: string };
  /** (phase 5) the crouched set, and the clips down into it from standing and up again */
  crouch?: { set: MoveSet; down: string; up: string };
  /** (phase 6) jumps — standing, standing forward, running — and the landings past a jump's own: off a ledge, a roll */
  air?: { up: string; fwd: string; run: string; drop: string; roll: string };
  /** (phase 10) the person's own small ways over all of it (people.ts) */
  tweak?: import("./people").Tweak;
}
/** (phase 10) The moods' walks and stands, laid over a person's by how much they feel it (`GraphIn.mood`): a limp
 *  (its side by their seed), the depressed walk for tired, arms folded and hunched for cold, a scared walk. */
export const MOODS = {
  hurt: { walk: "walk-limpleft", idle: "idle-limpleft", most: 1 },
  tired: { walk: "walk-depressed", idle: "idle-depressed", most: 1 },
  cold: { walk: "walk-armsfolded", idle: "idle-armsfolded", most: 1 },
  // (phase 11: CMU 91's scared walk and 79's scared stand — the dark's groping walk had its arms out ahead)
  scared: { walk: "walk-scared", idle: "scared", most: 1 },
} as const;
export type Mood = keyof typeof MOODS;
// (100STYLE's heavyset stands with its arms out round a belly, its old stooped, head down, hands on the thighs: kept
// in the pack for heavy builds and the old — phase 10's sets by build and age — not for everyone)
const IDLES = ["idle", "idle-armsbyside", "idle-handsinpockets", "idle-armsfolded", "idle77"];
// (phase 5: 100STYLE's Crouched — its crouched stand and walk, a start from crouching; it never stops crouched: its
// stops brake in step to a halt)
export const SET_CROUCH: MoveSet = {
  // (round 16, the user's: Mixamo's crouch — its stand (a deep squat on the balls of the feet), its sneaking walk, down
  // into it and up out of it. It has no start of its own: she sets off into the walk, and brakes in step)
  idle: "mxcrouch-idle",
  walk: "mxcrouch-walk",
  start: "",
  stop: "",
  idles: ["mxcrouch-idle", "mxcrouch-idle-m"],
  gaits: ["mxcrouch-walk"],
  starts: [],
  stops: [],
};
export const SET_104: MoveSet = {
  idle: "idle",
  walk: "walk104",
  start: "start104",
  stop: "stop104",
  idles: [...IDLES, ...IDLES.map((i) => `${i}-m`)],
  // (things done standing: another way of standing held a few seconds — arms folded a while, hands in the pockets
  // or on the hips, a stretch overhead, a look up; [clip, how long it's held (s)]. CMU 77's vignettes were acted —
  // a crouched search, an exercise routine — not idle)
  variations: ["idle-armsfolded", "idle-handsinpockets", "idle-akimbo", "idle-armsabovehead", "idle-lookup"],
  turns: { L90: "turnL90", R90: "turnR90" },
  // (phase 3: CMU 104's own walk, jog and run; its starts and stops to and from each; its start turning 90°; the
  // pivots and the walk sideways and back from CMU 143 and 39 — no one person has them all)
  gaits: ["walk104", "jog104", "run104"],
  // (phase 15: Shift's sprint Mixamo's — W's run stays CMU 104's)
  sprint: "sprintmx",
  starts: [
    ["start104", 1.15],
    ["startjog104", 2.5],
    ["startrun104", 3.9],
  ],
  stops: [
    ["stop104", 1.14],
    ["stopjog104", 2.98],
    ["stoprun104", 4.25],
  ],
  startTurn: "startR90",
  pivots: [
    ["pivotwalk", 0.95],
    ["pivotrun", 2.3],
  ],
  side: { left: "strafeL", back: "back" },
  crouch: { set: SET_CROUCH, down: "", up: "mxcrouch-up" },
  air: { up: "jumpup", fwd: "jumpfwd", run: "jumprun", drop: "landdrop", roll: "landroll" },
};

export type GraphState =
  | "idle"
  | "fidget"
  | "turn"
  | "start"
  | "move"
  | "stop"
  | "pivot"
  | "shift"
  | "air"
  | "land"
  | "verb"
  | "flow"
  | "down"
  | "getup"
  | "stagger";

/** (phase 8) How she gets up from where she lies — on her face, on her back, on her side — each a run of captured
 *  clips from lying to standing (from `at` s into the first, each played `rate` fast), and the stumbles a push she takes
 *  on her feet plays (forward, back; `-m` their mirrors). */
export type LieSide = "front" | "back" | "side";
export const GETUP: Record<LieSide, { clips: string[]; at: number; rate: number[] }> = {
  front: { clips: ["getupfront"], at: 0, rate: [1.1] },
  // (CMU 111 sits up, sits a while, stands: the sit cut out, the two chained)
  back: { clips: ["situp", "sitstand"], at: 0.2, rate: [1.25, 1.15] },
  side: { clips: ["getupside"], at: 0, rate: [1.15] },
};
const STUMBLE = { fwd: "stumblefwd", back: "stumbleback" };
/** (phase 8) A stagger turns her onto the push over this long (s): her back to it, or her front. */
const STAGGER_TURN = 0.35;
export interface GraphIn {
  /** the speed wanted (m/s): the stick's push, 0 let go */
  speed: number;
  /** the way wanted off her facing (rad, + to her left): standing, past ~35° she turns on the spot (or sets off
   *  turning); moving, past ~120° she pivots */
  face?: number;
  /** (phase 3) moving: the way she goes off her facing (rad, + to her left) — locked on, she walks sideways or back */
  dir?: number;
  /** (phase 3) moving: her heading's turn (rad/s, + to her left) — she leans into it */
  turn?: number;
  /** (phase 3) moving: the capsule's own speed (m/s), if not the one wanted — what the feet must keep up with */
  actual?: number;
  /** (phase 4) stairs ahead (ground.ts `stairsAhead`): her step matched to a tread or two, landing mid-tread */
  stairs?: { tread: number; rise: number; next: number } | null;
  /** (phase 4) the way she's pushed is blocked (a wall a step ahead): she doesn't set off into it, and stops moving */
  blocked?: boolean;
  /** (phase 5) crouching: standing she crouches down into it (and up out of it); moving, her loops change in step */
  crouch?: boolean;
  /** (phase 6) the body in the air: off the ground, rising at `vz` (m/s), this high over the ground under it (m), a
   *  jump's push-off this far off (s; −1: none coming) */
  air?: { up: boolean; vz: number; above: number; takeoff: number };
  /** (phase 6) the core's verb under way (vault, roll, mantle, slide…) and how far through (0…1); one with no clip of
   *  the graph's own is the caller's to pose (`GraphOut.bridge`) */
  verb?: { kind: string; t: number } | null;
  /** (phase 6) Flowmotion and the climbs, the slide, the dash, the spin, the flip — posed on the new runtime
   *  (`flow.ts`); one it can't pose is bridged */
  flow?: FlowIn | null;
  /** (phase 7) in the water: treading, a stroke, under, a duck dive, a dive in (`water.ts`) — over a flow move */
  swim?: WaterIn | null;
  /** (phase 7) wading: the water's depth over her feet (m) — past her thighs her arms come up out of it, she leans
   *  into it (her knees' lift is the ground fit's, `GroundIn.deep`) */
  wade?: number;
  /** (phase 8) down on the ragdoll: the caller shows it (`shown`), the graph blends from it — once it's lain still, how
   *  she lies (`up`): the get-up from there, played by its own motion (the root put where it begins: `active.ts`) */
  down?: { up: { side: LieSide; mirror: boolean } | null } | null;
  /** (phase 8) a push taken on her feet (her space, m/s: x her left, z ahead) — given once: she stumbles the way she's
   *  pushed, turned onto it, a step or three, and stands again (harder ones are the ragdoll's, `active.ts`) */
  push?: { x: number; z: number } | null;
  /** (phase 10) how much she feels each mood (0…1): laid over her walk and her stand, eased in over a second */
  mood?: Partial<Record<Mood, number>> | null;
  /** (round 15) just been in action — struck, aiming (1): the smart idle shakes it off once she stands */
  action?: number;
  /** (round 15) something in her hands: no warm-up swinging them */
  hands?: boolean;
  /** (phase 15) the world's pace — the capsule leading at plan 56's speed (a run in 0.2 s, a turn round in a moment):
   *  a start played to keep up and handed to the run early, a pivot quicker and left once she faces the way, a stop
   *  quicker and done once she's at rest (the user's, 2026-11-30) */
  quick?: boolean;
  /** (phase 15) sprinting (Shift held): the set's own sprint loop, if it has one */
  sprint?: boolean;
}
export interface GraphOut {
  pose: Pose;
  lift: [number, number, number];
  feet: number[] | null;
  down: [number, number];
  /** the root's motion this update, her space (x her left, z ahead, yaw + to her left) */
  move: { x: number; z: number; yaw: number };
  /** the animation leads the body (root motion): starting, stopping, pivoting, standing; else the capsule does */
  leads: boolean;
  state: GraphState;
  /** the speed the moving cycle is played for (m/s): its phase runs by the distance, the capsule's own */
  walkSpeed: number;
  /** (phase 3) the way that's played off her facing (rad, + left): sideways ±π/2, back π */
  walkWay: number;
  /** (phase 6) a move the graph has no clip for (a mantle, Flowmotion): the caller poses her, telling the graph
   *  what it shows (`shown`) so it blends back from it */
  bridge?: boolean;
  /** (phase 6) each foot's tip (her space, laid on its turn when its leg's solved) and the hands' targets (her space,
   *  y up from her feet: `PersonModel.handsTo`) — a Flowmotion move's */
  tilt?: [Quaternion, Quaternion];
  hands?: FlowPose["hands"];
}
export interface GraphDebug {
  state: GraphState;
  clip: string;
  t: number;
  /** the blend still decaying (0…1: how much of the last pose is left in it) */
  blend: number;
  next: { foot: "L" | "R"; in: number } | null;
  rate: number;
}

/** When a state turns into another (m/s): going below SLOW asks to stop, above GO to set off — (phase 10) lower for a
 *  person whose walk is slower (the old's shuffle 0.25 m/s): 60% and 40% of it at most. */
const GO0 = 0.35;
const SLOW0 = 0.25;
/** The inertial blend's half-life (s): what's left of the old pose halves this often. */
const HALF = 0.09;
/** A turn on the spot past this (rad, ~35°); a 180° clip past 135°; a turn warped at most this far off its own. */
const TURN_MIN = 0.6;
const TURN_180 = 2.36;
const WARP = [0.4, 1.6];
/** Between one thing done standing and the next (s): GTA's 10–20 s; how long one's held; its blends' half-life
 *  (s: folding the arms takes a second, not a snap). */
const FIDGET = [10, 20];
/** (round 15) the smart idle: tired or hurt past this, the sad one; a warm-up within this long (s) of action; still
 *  this long (s), bored — the warm-ups now and then; sprinting this long (s) lately counts as action */
const SMART_LOW = 0.5;
const SMART_SHAKE = 4;
const SMART_BORED = 30;
const SMART_SPRINT = 3;
/** (round 15) just stood: no weight shift or sad one in her first this many seconds */
const SMART_SETTLE = 3;
/** (round 15) Mixamo's stands: each arm carried out from the flank this much more (rad, about her way ahead) */
const ARMS_OUT = 0.11;
const HOLD: Record<string, [number, number]> = {
  "idle-armsabovehead": [1.8, 2.6],
  "idle-lookup": [2.2, 3.4],
};
const HOLD_ELSE: [number, number] = [4, 7];
const SLOW_HALF = 0.28;
/** How far a loop's cycle is played off its own speed (rate): below the slowest, at most this slow; past the
 *  fastest (the sprint), at most SPRINT_RATE fast, its strides then lengthened up to STRIDE_MAX (F4c: the sprint kept
 *  fast — the run's cadence ×1.5, its stride ×1.45: ~8 m/s, a sprinter's 4.5–5 steps a second). */
const RATE_MIN = 0.7;
const RATE_MAX = 1.35;
const SPRINT_RATE = 1.5;
const SPRINT_RATE_CAUGHT = 1.08;
const STRIDE_MAX = 1.5;
/** Loops whose speeds differ this much (×) aren't blended in step for long — a walk's foot is down while a jog's is
 *  in the air: 15 cm of slide at 2 m/s — but switched, in step, over SWITCH (s), with hysteresis about their gap;
 *  the slower stretched toward it (a brisk walk: its cadence to WALK_RATE, its stride to WALK_STRIDE). */
const APART = 1.5;
const SWITCH = 0.3;
const SPRINT_SWITCH = 0.6;
const WALK_RATE = 1.6;
const WALK_STRIDE = 1.3;
const STRIDE_MIN = 0.85;
/** The sprint's own look from this far past the run's speed (m/s): the trunk leant on, all of it by SPRINT_V. */
const SPRINT_V = 7;
const SPRINT_LEAN = 0.16;
/** (round 11) on the move the rolls' running middles taken over this (s) */
const HIP_ROLL_MEAN = 0.8;
/** (round 11) the levelling's own ease in and out with moving (s) */
const ROLL_EASE = 0.2;
/** (round 11) the pelvis', trunk's and head's roll kept about its middle */
const ROLL_KEEP = [0.4, 0.6, 0.3] as const;
/** (round 8) Mixamo's low sprint: its hips raised (m) toward a sprinter's and its bob cut by this share */
const SPRINT_RAISE = 0.13;
const SPRINT_BOB_CUT = 0.5;
/** (round 8) the window (s) the sprint's raise is the least of: a stride and a bit */
const SPRINT_STRIDE = 0.5;
/** (round 8) a foot down this far (m) behind the hip pushing off: no limit on the raise */
const SPRINT_PUSH = 0.42;
/** (round 8) Mixamo's hunched sprint straightened, local pitch (rad, − back): the trunk back 15°; the neck to the run's
 *  own against the chest (27° back of it) and the head to the run's (eyes a little down) — round 8's −20°/+15° left
 *  the neck leant ahead and the chin 23° up on the run's: "pescoçudo" */
const SPRINT_UPRIGHT = [
  // (round 13: Fast Run's trunk 9° less over than Sprint's — back 10°, not 15)
  ["spine", -0.08],
  ["chest", -0.09],
  ["neck", -0.45],
  ["head", 0.62],
] as const;
/** (round 14) the sprint's hands: fists */
const SPRINT_FISTS = { ...handPose(1, HANDS.fist), ...handPose(-1, HANDS.fist) } as Pose;
/** (round 9) the sprint's arms: its elbow opened as the arm goes back — by this much of the swing behind (rad/rad), to
 *  no less than ELBOW_MIN — and its throw ahead past ARM_AHEAD (rad) eased by ARM_AHEAD_CUT */
const ELBOW_OPEN = 0.7;
const ELBOW_MIN = 1.15;
const ARM_AHEAD = 0.87;
const ARM_AHEAD_CUT = 0.5;
/** (phase 5) A stop with no clip of its own brakes the loop in step at this (m/s²) to a halt; a start that can't turn
 *  turns her toward the way asked over its first this many seconds; a crouch's blends' half-life (s). */
const BRAKE = 1.8;
const START_YAW_S = 0.9;
const CROUCH_HALF = 0.2;
/** (round 16) braked to a stand crouched: Mixamo's walk to its squat over this (s) */
const CROUCH_STOP_HALF = 0.35;
/** (round 17, the user's "a long neck in every crouch": Mixamo's crouches hunch the chest flat (its top 80–96° over)
 *  with the neck run out level ahead of it and the head 26° down; phase 5's lift (100STYLE's subject watched its feet)
 *  raised the head level on the end of it — a turtle's neck. Crouched: the chest a little back up, the neck up off it,
 *  the head down again to a look a little below ahead (local pitch, rad, − back) */
const CROUCH_HEAD = [
  ["chest", -0.2],
  ["neck", -0.5],
  ["head", 0.39],
] as const;
/** (round 17) how much of the way from the sneak's hips down to the squat's the crouched walk is lowered */
const CROUCH_LOW = 1;
/** (phase 7) Wading: the arms start coming up out of water this deep over her feet (m), all the way by WADE_FULL. */
const WADE_FROM = 0.6;
const WADE_FULL = 1.0;
/** (phase 7) A swim's blend's half-life: into the water (from a fall, a dive, a wade) quick; a stroke's change a
 *  stroke's length to settle; a duck dive's into under, a dive's into a stroke, quick. */
function swimHalf(was: string | undefined, to: string, swam: boolean): number {
  if (!swam) return 0.12;
  if (was === "swim:duck" || was === "swim:dive") return 0.15;
  if (to === "swim:duck") return 0.1;
  return 0.25;
}
/** (phase 6) Landings by how far she fell (m): a jump's own landing below LAND_OWN, past it off a ledge's — a roll past
 *  LAND_ROLL at a run (≥ ROLL_V m/s) —, harder the further (the hips down SQUASH a metre past LAND_OWN, at most
 *  SQUASH_MAX); falling past FLAIL_S (s), her arms and legs go. */
const LAND_OWN = 1.2;
const LAND_ROLL = 2.2;
const ROLL_V = 2.2;
const SQUASH = 0.06;
/** (phase 15) at the world's pace every landing dips the hips LAND_DIP and LAND_DIP_M more a metre she fell (m); landed
 *  going faster than LAND_RUN (m/s) she runs on at once */
const LAND_DIP = 0.07;
const LAND_DIP_M = 0.05;
const LAND_RUN = 1.2;
const SQUASH_MAX = 0.2;
const FLAIL_S = 0.45;
/** On stairs a step's cadence at most this over the loop's own; a step's length nudged at most this much. */
const STAIR_RATE = 1.45;
const STAIR_NUDGE = 0.18;
/** Moving, past this off her facing (rad, ~120°) she pivots; a pivot warped at most this far off its own turn. */
const PIVOT_MIN = 2.1;
const PIVOT_WARP = [0.75, 1.2];
/** A start that turns warped this far off its own turn (CMU 104's 75°: ~40°…120°); past it, a turn first. */
const START_WARP = [0.5, 1.6];
/** The lean into a turn: its angle's tan the turn's sideways pull over g, this much of it, at most LEAN_MAX (rad). */
const LEAN_K = 0.85;
const LEAN_MAX = 0.32;
/** (round 9, the user's "the arm going back is strange": Mixamo's sprint keeps its elbow bent 110–120° all the way
 *  back — the forearm level, the hand up by the waist as the elbow goes behind, where a sprinter's opens to ~70° and
 *  the hand passes the hip — and throws the arm 76° ahead (the run's 13°). Each arm in the chest's frame (rest: hanging,
 *  +x swings it back): the elbow's bend scaled down by how far behind it's gone; past ARM_AHEAD its throw eased.) */
function sprintArms(pose: Pose, w: number) {
  for (const S of ["L", "R"] as const) {
    const sh = qOf(pose[`shoulder${S}`] ?? [0, 0, 0], _qa);
    _va.set(0, -1, 0).applyQuaternion(sh);
    const swing = Math.atan2(_va.z, -_va.y);
    if (swing > ARM_AHEAD) {
      sh.premultiply(_qc.setFromAxisAngle(_vx, (swing - ARM_AHEAD) * ARM_AHEAD_CUT * w));
      eulerOf(sh, _e);
      pose[`shoulder${S}`] = [_e.x, _e.y, _e.z];
    }
    if (swing < 0) {
      const el = qOf(pose[`elbow${S}`] ?? [0, 0, 0], _qa);
      const a = 2 * Math.acos(clamp(Math.abs(el.w), [0, 1]));
      if (a > ELBOW_MIN) {
        const want = Math.max(ELBOW_MIN, a - ELBOW_OPEN * -swing);
        const k = 1 - w + (w * want) / a;
        el.slerp(_qc.identity(), 1 - k);
        eulerOf(el, _e);
        pose[`elbow${S}`] = [_e.x, _e.y, _e.z];
      }
    }
  }
}
const _qa = new Quaternion();
const _qc = new Quaternion();
const _va = new Vector3();
const _vx = new Vector3(1, 0, 0);

/** (her hips' height over the floor: a lean pivots at the feet, the hips carried in by it) */
const HIP_Y = 0.88;
/** A stop or pivot entered faster or slower than its own: its root motion carries the difference, easing off over
 *  this (s) — a sprint's momentum into a run's stop. */
const CARRY = 0.45;

interface Player {
  c: MocapClip;
  t: number;
}
/** A moving blend: each loop's weight, played in step at one phase. */
interface Blend {
  c: MocapClip;
  w: number;
}

const _q = new Quaternion();
// (phase 14) the moving blend's scratch: its quaternions so far, the next loop's
let _bq = new Float32Array(32 * 4);
let _sq = new Float32Array(32 * 4);
const _qb = new Quaternion();
const _e = new Euler();
const _v = new Vector3();

const qOf = (e: [number, number, number], out: Quaternion) => out.setFromEuler(_e.set(e[0], e[1], e[2], "XYZ"));
/** A turn as a rotation vector (axis × angle), the short way round. */
function logOf(q: Quaternion, out: Vector3): Vector3 {
  const w = Math.min(1, Math.abs(q.w));
  const s = q.w < 0 ? -1 : 1;
  const a = 2 * Math.acos(w);
  const sn = Math.sqrt(Math.max(0, 1 - w * w));
  if (sn < 1e-6) return out.set(0, 0, 0);
  return out.set((s * q.x * a) / sn, (s * q.y * a) / sn, (s * q.z * a) / sn);
}
function expOf(v: Vector3, out: Quaternion): Quaternion {
  const a = v.length();
  if (a < 1e-9) return out.identity();
  const s = Math.sin(a / 2) / a;
  return out.set(v.x * s, v.y * s, v.z * s, Math.cos(a / 2));
}

/** A clip's strikes (each foot's coming down) from `t` on, the nearest first: [time from now, foot 0 L / 1 R]. */
function strikesAfter(c: MocapClip, t: number, horizon: number): [number, 0 | 1][] {
  const out: [number, 0 | 1][] = [];
  const cycles = c.loop ? Math.ceil(horizon / c.dur) + 1 : 1;
  for (let k = 0; k < cycles; k++)
    for (const [f, list] of [
      [0, c.strikes.L],
      [1, c.strikes.R],
    ] as const)
      for (const s of list) {
        const at = s + k * (c.loop ? c.dur : 0) - (c.loop ? t % c.dur : t);
        if (at > 1e-4 && at <= horizon) out.push([at, f]);
      }
  return out.sort((a, b) => a[0] - b[0]);
}
/** A clip's last strike before `t`: [how long ago, foot]. */
function lastStrike(c: MocapClip, t: number): [number, 0 | 1] | null {
  let best: [number, 0 | 1] | null = null;
  for (const [f, list] of [
    [0, c.strikes.L],
    [1, c.strikes.R],
  ] as const)
    for (const s of list) if (s <= t && (!best || t - s < best[0])) best = [t - s, f];
  return best;
}
/** The time in `c` from which its next strike of `foot` comes `dt` on (a loop: always; a clip that plays once: its
 *  first such strike at or after `dt`, else null). */
/** (round 12) when a stop's feet are both down to stay (s): both down PLANT_HOLD after its first strike — a run's
 *  braking has both down 0.13 s between strides */
const plants = new Map<string, number>();
function plantAt(c: MocapClip): number {
  const had = plants.get(c.id);
  if (had !== undefined) return had;
  const first = Math.min(c.strikes.L[0] ?? 0, c.strikes.R[0] ?? 0);
  let run = 0;
  let at = c.dur;
  for (let i = Math.ceil(first * 60) + 1; i < c.n; i++) {
    run = c.down.L[i] && c.down.R[i] ? run + 1 / 60 : 0;
    if (run > PLANT_HOLD) {
      at = i / 60 - run;
      break;
    }
  }
  plants.set(c.id, at);
  return at;
}

function syncTime(c: MocapClip, foot: 0 | 1, dt: number): number | null {
  const list = foot === 0 ? c.strikes.L : c.strikes.R;
  if (!list.length) return null;
  if (c.loop) {
    const s = list[0];
    return (((s - dt) % c.dur) + c.dur) % c.dur;
  }
  const s = list.find((x) => x >= dt);
  return s === undefined ? null : s - dt;
}

/** For a velocity read a step ahead: the frame "a step before" `a`, as far behind it as `ahead` is ahead. */
function mirrorStep(a: Sampled, ahead: Sampled): Sampled {
  const pose: Pose = {};
  for (const [j, e] of Object.entries(a.pose) as [JointName, [number, number, number]][]) {
    const qa = qOf(e, new Quaternion());
    const qn = qOf(ahead.pose[j] ?? e, new Quaternion());
    // (back by the turn a takes to the step ahead: qa · (qn⁻¹ · qa))
    const back = qa.clone().multiply(qn.clone().invert().multiply(qa));
    eulerOf(back, _e);
    pose[j] = [_e.x, _e.y, _e.z];
  }
  const back3 = (x: number[], y: number[]) => x.map((v, k) => 2 * v - y[k]);
  return {
    ...a,
    pose,
    lift: back3(a.lift, ahead.lift) as [number, number, number],
    feet: a.feet && ahead.feet ? back3(a.feet, ahead.feet) : a.feet,
  };
}

/** The decay of an offset and its velocity toward nothing: a critically damped spring's, exact (Holden's). */
function decay(x: number, v: number, y: number, dt: number): [number, number] {
  const j1 = v + x * y;
  const e = Math.exp(-y * dt);
  return [e * (x + j1 * dt), e * (v - j1 * y * dt)];
}

const mod = (x: number, m: number) => ((x % m) + m) % m;
const clamp = (x: number, r: number[]) => Math.max(r[0], Math.min(r[1], x));
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** (phase 8) a one-shot's own speed over it (m/s): its root's way, start to end, over its length */
const rootSpeedOf = (c: MocapClip) =>
  Math.hypot(c.root[(c.n - 1) * 3] - c.root[0], c.root[(c.n - 1) * 3 + 1] - c.root[1]) / Math.max(0.1, c.dur);
const DEG = Math.PI / 180;

/** A loop's left-to-right strike time (s): its first half cycle. */
function halfOf(c: MocapClip): [number, number] {
  const l = c.strikes.L[0] ?? 0;
  const r = c.strikes.R[0];
  const lr = r === undefined ? c.dur / 2 : mod(r - l, c.dur) || c.dur / 2;
  return [l, lr];
}
/** The time in a loop at phase `ph` — 0 its left strike, ½ its right, 1 the next left: GTA's sync markers, so loops
 *  of any length and stride step together. */
function timeAt(c: MocapClip, ph: number): number {
  const [l, lr] = halfOf(c);
  const f = mod(ph, 1);
  const u = f < 0.5 ? (f / 0.5) * lr : lr + ((f - 0.5) / 0.5) * (c.dur - lr);
  return mod(l + u, c.dur);
}
/** (phase 15, the user's: quicker than captured) a stop's and a pivot's playing rates */
const STOP_RATE = 1.15;
const PIVOT_RATE = 1.5;
/** (round 10) at the world's pace a stop stands once its own root has slowed below this (m/s): its feet at rest */
const STOP_REST = 0.08;
/** (round 12) a stop from faster than this (m/s) at the world's pace: this many steps */
const STOP_STEPS = 3;
/** (round 12) Mixamo's hard stop from no faster than this (m/s): the W run's, not the sprint's */
const STOP_HARD_MAX = 6.5;
/** (round 15) run into something: to standing over this (s) */
const BLOCKED_HALF = 0.2;
/** (round 12) over the run's step before the hard stop she slows at this (m/s²) */
const STEP_BRAKE = 4;
/** (round 12) of Mixamo's hard stop's bend past standing the trunk keeps this share; the head's turned back by this */
const STOP_BEND_KEEP = 0.4;
const STOP_HEAD_BACK = 0.15;
/** (round 12) a stop's steps at the world's pace: Mixamo's hard stop its own two; CMU 104's cut to STOP_STEPS */
const stepsFor = (c: MocapClip) => (c.id.startsWith("stoprunmx") ? 2 : STOP_STEPS);
/** (round 12) a stop cut short: what it carries over its clip's speed fades over this (s) */
const STOP_CARRY_SHORT = 0.1;
const STOP_STEPS_FROM = 2;
const PLANT_HOLD = 0.2;
/** (round 10) both feet down this long (s) in a stop: planted — a foot lifting after that, she stands */
const STOP_PLANTED = 0.12;
/** (phase 15) A start's playing rate with the capsule going at `actual` (m/s): as many times the clip's own root speed
 *  then (from 0.6 m/s: its first steps are slow), at least captured, at most 1.6 — quicker, the first steps were a
 *  frantic dash (the user's, 2026-11-30); the capsule past it, the start hands over to the run (`START_OUT`) — plan
 *  56's body is at a run in 0.2 s, quicker than any person: the start is her first push, the run's loops the rest. */
function startRate(P: MocapPack, c: MocapClip, t: number, actual: number | undefined): number {
  if (actual === undefined) return 1;
  return clamp(actual / Math.max(0.6, rootSpeed(P, c, t)), [1, 1.6]);
}
/** (phase 15) the capsule this much quicker than the start's own root, past its first push (s), it's the run's */
const START_OUT = { k: 1.25, t: 0.15 };
/** (phase 15) a pivot left for the run once the way asked is within this of her facing (rad) */
const PIVOT_OUT = 0.5;
/** The root's speed in a clip at `t` (m/s, over the 0.05 s before it). */
function rootSpeed(P: MocapPack, c: MocapClip, t: number): number {
  const a = sampleRoot(P, c, Math.max(0, t - 0.05));
  const b = sampleRoot(P, c, Math.max(0.05, t));
  return Math.hypot(b.x - a.x, b.z - a.z) / 0.05;
}
/** Where a clip's turn gets going (s): its heading 0.1 rad off its first. */
function turnStarts(c: MocapClip): number {
  for (let i = 0; i < c.n; i++) if (Math.abs(c.root[i * 3 + 2] - c.root[2]) > 0.1) return i / 60;
  return 0;
}
/** Of a list by speed, the one nearest `v` (between two: the nearer by their middle). */
function bySpeed(list: [string, number][], v: number): string {
  let id = list[0][0];
  for (let i = 1; i < list.length; i++) if (v >= (list[i - 1][1] + list[i][1]) / 2) id = list[i][0];
  return id;
}

export class LocoGraph {
  state: GraphState = "idle";
  private p: Player;
  /** the pose given last update and the one before (to know its velocity at a transition) */
  private out: Sampled | null = null;
  private outPrev: Sampled | null = null;
  /** the inertial offsets: per joint a rotation vector and its velocity; the lift's and the feet's */
  private off: { j: Vector3[]; jv: Vector3[]; l: number[]; lv: number[]; f: number[]; fv: number[] } | null = null;
  private offAge = 0;
  private justWent = false;
  private readonly joints: JointName[];
  /** (phase 2) her way of standing, where she is in it, the next thing she'll do standing, a turn's warp */
  private idleC: MocapClip;
  private idleT = 0;
  private fidgetIn = 0;
  private lastFidget = "";
  /** (round 15) the smart idle: standing (s), since action (s), sprinting lately (s), shaken off since she stood, the
   *  next warm-up, a player's fidget shown over the mood's stand (0…1) */
  private stillFor = 0;
  private actionAgo = 1e9;
  private sprintFor = 0;
  private shook = false;
  private warm = 0;
  private smartW = 0;

  /** (round 15, the user's) A player standing, what they do now and then (Mixamo's idles): just out of action — struck,
   *  aiming, a long sprint — a warm-up once, shaking it off; low (tired or hurt), the sad one; a while still, the
   *  warm-ups now and then; else a weight shift. Never the same twice running but the sad one. */
  private smartIdle(dt: number, hands: boolean) {
    const sm = this.set.smart;
    if (!sm) return;
    // (hands full: the warm-ups' arms swung through what she holds — the weight shift and the sad one only)
    const warmups = hands ? [] : sm.warmups;
    const side = this.idleC.id.endsWith("-m") ? "-m" : "";
    const low = Math.max(this.moodW.tired, this.moodW.hurt) >= SMART_LOW;
    const has = (id: string) => !!this.P.clips[`${id}${side}`];
    // (just stood: none in her first seconds — a shift due from before fired the moment she stopped)
    if (this.stillFor < SMART_SETTLE) this.fidgetIn = Math.max(this.fidgetIn, SMART_SETTLE - this.stillFor);
    // (low now and not shown yet: soon, not at the next turn of the clock)
    if (low && this.lastFidget !== sm.sad) this.fidgetIn = Math.min(this.fidgetIn, 1.5);
    let pick: string | null = null;
    let next = 0;
    // (shaken off once the action's over — not while still aiming —; until then nothing else: a weight shift due from
    // before came first, the moment she stood)
    const due = warmups.length && !this.shook && this.actionAgo < SMART_SHAKE && !low;
    if (due && this.actionAgo > 0.3 && this.stillFor > 0.6) {
      pick = warmups[this.warm++ % warmups.length];
      this.shook = true;
      next = 12 + this.rand() * 8;
    } else if (due) {
      return;
    } else if (this.fidgetIn <= 0) {
      if (low) {
        pick = sm.sad;
        next = 6 + this.rand() * 6;
      } else if (warmups.length && this.stillFor >= SMART_BORED && !sm.warmups.includes(this.lastFidget)) {
        pick = warmups[this.warm++ % warmups.length];
        next = 12 + this.rand() * 8;
      } else {
        pick = sm.neutral;
        next = 8 + this.rand() * 7;
      }
      this.fidgetIn = next;
    }
    if (!pick || !has(pick)) return;
    if (next) this.fidgetIn = next;
    this.lastFidget = pick;
    const c2 = this.clip(`${pick}${side}`);
    // (a warm-up played through once from its start; the weight shift held 4–6 s from a moment of its own; the sad one
    // twice round)
    const warm = sm.warmups.includes(pick);
    const t0 = warm || pick === sm.sad ? 0 : this.rand() * c2.dur;
    this.holdFor = t0 + (warm ? c2.dur : pick === sm.sad ? c2.dur * 2 : 4 + this.rand() * 2);
    this.go("fidget", c2, t0, dt, SLOW_HALF);
  }
  /** a turn's, a turning start's, a pivot's: its own turn scaled to the one asked */
  private warp = 1;
  private holdFor = 0;
  private rand: () => number;
  /** the current blend's decay rate (its half-life's) */
  private yNow = (4 * Math.LN2) / HALF / 2;
  /** (phase 3) moving: the phase, the speed and the way played (eased), the side (a mirror's), the blend now, its
   *  cycle, its own speed and way, the rate and stride it's played at, how far into the sprint's look */
  private mv = {
    ph: 0,
    v: 1,
    dir: 0,
    side: "",
    blend: [] as Blend[],
    dur: 1,
    speed: 1,
    way: 0,
    rate: 1,
    k: 1,
    sprint: 0,
    /** the group of loops played (a fraction while switching between two), the one switched to */
    g: 0,
    gTo: 0,
  };
  private lean = 0;
  private leanV = 0;
  private wadeW = 0;
  /** (phase 4) the stairs she's on, and this step's length nudge (−0.18…0.18) to land mid-tread */
  private stairs: GraphIn["stairs"] = null;
  private stairNudge = 0;
  /** a stop's or pivot's root motion scaled by the speed it came in at over its own, easing off */
  private carry = { k: 1, age: 0, planted: false, both: 0, tau: CARRY };

  /** (phase 5) the set playing — standing's, or its crouched one — and each one's way of standing, the seed's */
  private set: MoveSet;
  private readonly stand: MoveSet;
  private crouched = false;
  private idleOf = new Map<MoveSet, MocapClip>();
  /** a stop braking the loop to a halt (no clip of its own), a start turning her toward the way asked (rad) */
  private braking = false;
  private startYaw = 0;
  private shiftTo = false;
  private headUp = 0;
  private shiftW = 0;
  /** (phase 6) the flight under way: its clip's marks, the push's rise, how high she was at the top, how long falling,
   *  the arms' flail; a landing's squash; a bridged move (the caller's pose) */
  private fly: {
    take: number;
    apex: number;
    land: number;
    vz0: number;
    top: number;
    fallT: number;
    rose: boolean;
  } | null = null;
  private flail = 0;
  private squash = { d: 0, age: 0 };
  private bridged = false;
  /** (phase 6) the Flowmotion move posed now, and its pose */
  private flowIn: FlowIn | null = null;
  private flowNow: FlowPose | null = null;
  /** (phase 8) the get-up's clips still to come, and the rate the one now plays at; a stagger's turn and its push's
   *  speed over its clip's own; the last push given */
  private upNext: string[] = [];
  private upRates: number[] = [];
  private upRate = 1;
  private upMirror = false;
  private stagger = { yaw: 0, k: 1 };
  private pushWas: GraphIn["push"] = null;
  /** (phase 10) each mood as it's felt now (eased), and which side a limp favours */
  private moodW: Record<Mood, number> = { hurt: 0, tired: 0, cold: 0, scared: 0 };
  private limpSide = false;
  private get GO(): number {
    const w = this.P.clips[this.set.gaits?.[0] ?? this.set.walk]?.speed ?? 1;
    return Math.min(GO0, 0.6 * w);
  }
  private get SLOW(): number {
    const w = this.P.clips[this.set.gaits?.[0] ?? this.set.walk]?.speed ?? 1;
    return Math.min(SLOW0, 0.4 * w);
  }
  private clock = 0;
  private marks = new Map<MocapClip, { take: number; apex: number; land: number }>();

  constructor(
    private readonly P: MocapPack,
    set: MoveSet = SET_104,
    seed = 0,
  ) {
    this.set = set;
    this.stand = set;
    this.joints = P.joints;
    // (each person's own: their seed picks the way they stand, where in it they start, when they first fidget)
    let a = (seed * 2654435761) >>> 0 || 1;
    this.rand = () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ids = (set.idles ?? [set.idle]).filter((i) => P.clips[i]);
    this.idleC = this.clip(ids.length ? ids[Math.floor(this.rand() * ids.length)] : set.idle);
    this.idleOf.set(set, this.idleC);
    // (her crouched stand on her own side)
    const cs = set.crouch?.set;
    if (cs && P.clips[cs.idle]) this.idleOf.set(cs, this.sided(cs.idle, this.idleC.id.endsWith("-m")));
    this.idleT = this.rand() * this.idleC.dur;
    this.fidgetIn = FIDGET[0] * 0.4 + this.rand() * FIDGET[0];
    this.limpSide = ((seed * 7919) >>> 0) % 2 === 1;
    this.p = { c: this.idleC, t: this.idleT };
  }

  private clip(id: string): MocapClip {
    const c = this.P.clips[id];
    if (!c) throw new Error(`graph: no clip ${id}`);
    return c;
  }
  /** `id`'s mirror when `mirror` and it's there, else `id` */
  private sided(id: string, mirror: boolean): MocapClip {
    return (mirror && this.P.clips[`${id}-m`]) || this.clip(id);
  }

  /** Begin playing `c` at `t` (or, moving, the blend at its phase); the pose up to now carried over by an inertial
   *  offset. */
  private go(state: GraphState, c: MocapClip | null, t: number, dt: number, half = HALF) {
    this.state = state;
    this.yNow = (4 * Math.LN2) / half / 2;
    if (c) this.p = { c, t };
    if (state !== "stop" && state !== "pivot") this.carry = { k: 1, age: 0, planted: false, both: 0, tau: CARRY };
    // (the offset: what was shown less what the new clip shows now, and the velocities' difference)
    const now = this.out;
    const was = this.outPrev;
    if (!now) return;
    const m = this.mv;
    const at = (o: number) =>
      state === "move"
        ? this.sampleBlend(m.blend, m.ph + (o * m.rate) / this.halfDur(m.ph))
        : state === "flow" && this.flowIn
          ? this.flowSample({ ...this.flowIn, t: this.flowIn.t + o * this.flowRate(this.flowIn) })
          : sampleClip(this.P, c ?? this.p.c, t + o);
    const a = at(0);
    // (the new clip's velocity at `t`: from a step back — or, at a clip's very start, a step on: from its first
    // frame "a step back" is itself, its velocity read nothing and the thigh's speed jumped a frame later)
    const fwd = state !== "move" && state !== "flow" && !!c && !c.loop && t < dt;
    const b0 = at(fwd ? dt : -dt);
    const b = fwd ? mirrorStep(a, b0) : b0;
    const off = {
      j: [] as Vector3[],
      jv: [] as Vector3[],
      l: [0, 0, 0],
      lv: [0, 0, 0],
      f: [0, 0, 0, 0, 0, 0],
      fv: [0, 0, 0, 0, 0, 0],
    };
    // (what was shown is a step behind this moment: carried on a step by its own velocity first — measured against
    // the last pose itself, the hand-over held still for a frame: a pop)
    for (const j of this.joints) {
      const qo = qOf(now.pose[j] ?? [0, 0, 0], new Quaternion());
      const qn = qOf(a.pose[j] ?? [0, 0, 0], new Quaternion());
      // (velocities: the shown pose's over its last step, the clip's over a step back)
      const vo = was
        ? logOf(qo.clone().multiply(qOf(was.pose[j] ?? [0, 0, 0], _q).invert()), new Vector3())
        : new Vector3();
      const vn = logOf(qn.clone().multiply(qOf(b.pose[j] ?? [0, 0, 0], _qb).invert()), new Vector3());
      const ahead = expOf(vo, new Quaternion()).multiply(qo);
      off.j.push(logOf(ahead.multiply(qn.clone().invert()), new Vector3()));
      off.jv.push(vo.sub(vn).divideScalar(Math.max(dt, 1e-3)));
    }
    for (let k = 0; k < 3; k++) {
      const vl = was ? now.lift[k] - was.lift[k] : 0;
      off.l[k] = now.lift[k] + vl - a.lift[k];
      off.lv[k] = (vl - (a.lift[k] - b.lift[k])) / Math.max(dt, 1e-3);
    }
    if (now.feet && a.feet && b.feet)
      for (let k = 0; k < 6; k++) {
        const vf = was?.feet ? now.feet[k] - was.feet[k] : 0;
        off.f[k] = now.feet[k] + vf - a.feet[k];
        off.fv[k] = (vf - (a.feet[k] - b.feet[k])) / Math.max(dt, 1e-3);
      }
    this.off = off;
    this.offAge = 0;
    this.justWent = true;
  }

  /** A turn on the spot toward `face` (rad, + left): the 90° clip that way, warped to the angle — up to 135°; past
   *  it, the 90° as it is, a second chained on while it still turns (GTA strings its turns; a take's own pair paused
   *  between, and its contact flickered). */
  private turnTo(face: number, dt: number) {
    const T = this.set.turns;
    if (!T) return;
    const c = this.P.clips[face > 0 ? T.L90 : T.R90];
    if (!c) return;
    const own = (c.turn ?? 90 * Math.sign(face)) * DEG;
    const ratio = face / own;
    this.warp = ratio > TURN_180 / (Math.PI / 2) ? 1 : clamp(ratio, WARP);
    this.go("turn", c, 0, dt);
  }

  /** What's left of the turn playing (rad): the clip's own turn from now to its end, warped. */
  private turnLeft(): number {
    const c = this.p.c;
    const at = sampleRoot(this.P, c, this.p.t).yaw;
    return (c.root[(c.n - 1) * 3 + 2] - at) * this.warp;
  }

  /** Setting off toward `face` at `want` (m/s): past ~35° off her facing, the start that turns as it goes, warped
   *  to the angle; else the start to the speed wanted (a walk's, a jog's, a run's) — stepping with the foot carrying
   *  less: the weight's over the foot the hips lean toward. */
  private startFor(want: number, face: number, dt: number) {
    const T = this.set.startTurn;
    if (T && Math.abs(face) > TURN_MIN) {
      const k = [this.P.clips[T], this.P.clips[`${T}-m`]].find((x) => x && Math.sign(x.turn ?? 0) === Math.sign(face));
      if (k) {
        this.warp = clamp(face / ((k.turn ?? 90) * DEG), START_WARP);
        this.startYaw = 0;
        this.go("start", k, 0, dt);
        return;
      }
    }
    this.warp = 1;
    // (phase 10: no starts at all — a walk far slower than any captured start, the old's shuffle —: straight into the
    // walk from where she stands, blended in; the start set off to 1.15 m/s and left her in a jog a moment)
    if (this.set.starts && !this.set.starts.length) {
      const m = this.mv;
      m.v = Math.max(0.1, want * 0.6);
      m.dir = 0;
      m.ph = 0;
      m.g = 0;
      m.gTo = 0;
      this.braking = false;
      this.moveNow();
      this.go("move", null, 0, dt, 0.3);
      return;
    }
    // (no start that turns — crouching —: the straight one turned toward the way asked as it sets off, the feet
    // pivoting under her)
    this.startYaw = this.set.startTurn ? 0 : clamp(face, [-Math.PI, Math.PI]);
    const id = bySpeed(this.set.starts?.length ? this.set.starts : [[this.set.start, 1.15]], want);
    // (each start steps off with the left first: when the hips are over the left (+x), the right goes first)
    this.go("start", this.sided(id, (this.out?.lift[0] ?? 0) > 0), 0, dt);
  }

  /** The stop entered now so its next step lands where the gait's next would (the foot, the moment): the stop from
   *  the speed nearest `v` — of it and its mirror, the one that can, at the earliest point of its braking. */
  private stopFrom(c: MocapClip, t: number, v: number): { c: MocapClip; t: number } {
    const next = strikesAfter(c, t, 2)[0];
    // (phase 15: a set with no stops by speed — the slow walkers' — stopping out of the turning start: its own stop, or
    // with none of its own, CMU 104's — the turning start is CMU 104's too)
    const list = this.set.stops?.length
      ? this.set.stops
      : this.set.stop
        ? ([[this.set.stop, 1.14]] as [string, number][])
        : (SET_104.stops ?? [[SET_104.stop, 1.14]]);
    // (round 12, the user's: a run stopped in two steps — Mixamo's "Run To Stop" for CMU 104's run stop, at the
    // world's pace, when it's in)
    const caught = bySpeed(list, v);
    // (from a sprint it's too hard a stop — under a metre from 8 m/s, an 80 cm skid: CMU 104's, cut short)
    const base = caught === "stoprun104" && this.hardStop(v) ? "stoprunmx" : caught;
    // (the same take's side first: the other side places its feet a few cm otherwise — a held foot let go would
    // swing there; the other only when the own one would come in far later in its braking)
    const own = c.id.endsWith("-m") ? `${base}-m` : base;
    const other = own.endsWith("-m") ? base : `${base}-m`;
    const at = (id: string) => {
      const k = this.P.clips[id];
      if (!k) return null;
      // (round 12, the user's "stopping from a run takes 5 steps — make it 2": at the world's pace entered at that
      // foot's strike with one more to come before it's planted — the steps before skipped, her speed carried)
      if (quick && next) {
        const list = next[1] === 0 ? k.strikes.L : k.strikes.R;
        const plant = plantAt(k);
        const all = [...k.strikes.L, ...k.strikes.R];
        const after = (x: number) => all.filter((y) => y > x + 1e-3 && y <= plant + 0.05).length;
        const want = stepsFor(k);
        const s = list.find((x) => x >= next[0] && after(x) <= want - 1);
        if (s !== undefined) return { c: k, t: s - next[0], steps: 1 + after(s), want };
      }
      const x = next ? syncTime(k, next[1], next[0]) : 0;
      return x === null ? null : { c: k, t: x, steps: 0, want: 0 };
    };
    // (round 12, the user's "stopping from a run takes 5 steps — make it 2": at the world's pace a jog's or a run's
    // stop entered at that foot's strike with STOP_STEPS − 1 more to come before it's planted — the steps before
    // skipped, her speed carried; of the take and its mirror the one that lands it in exactly that many — a walk's
    // stays as it was. Two in all skid ~80 cm, CMU 104 has no stop that hard: three, 12 cm)
    const quick = this.quickNow && v > STOP_STEPS_FROM;
    const a = at(own);
    const b = at(other);
    const pick = (x: { c: MocapClip; t: number; steps?: number }) => {
      // (cut short: the speed it carries over the clip's fades quicker — the steps it skipped would have shed it)
      this.stopShort = (x.steps ?? 0) > 0;
      return x;
    };
    if (quick && a && b && a.steps !== a.want && b.steps === b.want) return pick(b);
    if (a && (!b || a.t <= b.t + 0.7)) return pick(a);
    return pick(b ?? a ?? { c: this.clip(base), t: 0 });
  }

  /** The 180° pivot at the speed nearest `v`, the way asked, entered so its plant comes on the gait's next step:
   *  the strike of that foot nearest before its turn gets going. */
  private pivotFrom(c: MocapClip, t: number, v: number, face: number): { c: MocapClip; t: number } | null {
    // (a set with none — the crouch's, some people's own: no pivot, the loop turns her round)
    if (!this.set.pivots?.length) return null;
    const base = bySpeed(this.set.pivots, v);
    const k = [this.P.clips[base], this.P.clips[`${base}-m`]].find(
      (x) => x && Math.sign(x.turn ?? 0) === Math.sign(face),
    );
    if (!k) return null;
    const next = strikesAfter(c, t, 2)[0];
    if (!next) return { c: k, t: 0 };
    const list = next[1] === 0 ? k.strikes.L : k.strikes.R;
    const go = turnStarts(k);
    const s = [...list].reverse().find((x) => x <= go + 0.1 && x >= next[0]) ?? list.find((x) => x >= next[0]);
    return { c: k, t: s === undefined ? 0 : s - next[0] };
  }

  /** The loops ahead in groups that blend in step (a jog and a run: their stances alike), slowest first. */
  // (phase 14: each set's and side's groups made once — they were made three times a frame)
  private groupsOf = new Map<MoveSet, Map<string, MocapClip[][]>>();
  private groups(): MocapClip[][] {
    const side = this.mv.side;
    let bySide = this.groupsOf.get(this.set);
    if (!bySide) {
      bySide = new Map();
      this.groupsOf.set(this.set, bySide);
    }
    const had = bySide.get(side);
    if (had) return had;
    const made = this.makeGroups(side);
    bySide.set(side, made);
    return made;
  }
  private makeGroups(side: string): MocapClip[][] {
    const G = (this.set.gaits ?? [this.set.walk])
      .map((id) => this.P.clips[`${id}${side}`] ?? this.P.clips[id])
      .filter((c): c is MocapClip => !!c);
    const out: MocapClip[][] = [];
    for (const c of G) {
      const last = out[out.length - 1];
      if (last && (c.speed ?? 1) / (last[last.length - 1].speed ?? 1) < APART) last.push(c);
      else out.push([c]);
    }
    // (phase 15: the set's own sprint, a group of its own past the run's — reached only sprinting: `topGroup`)
    const sp = this.set.sprint ? (this.P.clips[`${this.set.sprint}${side}`] ?? this.P.clips[this.set.sprint]) : null;
    if (sp) out.push([sp]);
    return out;
  }
  /** (phase 15) The fastest group she may play now: the sprint's only sprinting. */
  private topGroup(): number {
    const n = this.groups().length - 1;
    return this.set.sprint && this.P.clips[this.set.sprint] && !this.sprintOn ? Math.max(0, n - 1) : n;
  }
  /** (phase 15) sprinting now (Shift held, the input's) */
  private sprintOn = false;
  private quickNow = false;
  /** (round 12) let go of a run: its own next step taken before the hard stop — the speed let go at (m/s), 0 none */
  private stepFirst = 0;
  /** (round 12) a stop from `v` would be Mixamo's hard one */
  private hardStop(v: number): boolean {
    if (!this.quickNow || !this.P.clips.stoprunmx || v >= STOP_HARD_MAX || !this.set.stops?.length) return false;
    return bySpeed(this.set.stops, v) === "stoprun104";
  }
  /** (round 12) the stop just picked was entered steps short of its start */
  private stopShort = false;
  private liftMean = new Map<string, number>();
  /** (round 12) a stop's trunk at its standing end (rad, pitched ahead), per clip */
  private standPitch = new Map<string, number>();
  private braceStop(pose: Pose, c: MocapClip, t: number) {
    const pitch = (p: Pose) => {
      const C = qOf(p.hips ?? [0, 0, 0], new Quaternion())
        .multiply(qOf(p.spine ?? [0, 0, 0], new Quaternion()))
        .multiply(qOf(p.chest ?? [0, 0, 0], new Quaternion()));
      _v.set(0, 1, 0).applyQuaternion(C);
      return { C, a: Math.atan2(_v.z, _v.y) };
    };
    let end = this.standPitch.get(c.id);
    if (end === undefined) {
      end = pitch(sampleClip(this.P, c, c.dur).pose).a;
      this.standPitch.set(c.id, end);
    }
    const { C: C0, a } = pitch(pose);
    const over = a - end;
    if (Math.abs(over) < 1e-3) return;
    const H = qOf(pose.hips ?? [0, 0, 0], new Quaternion());
    const Ch = qOf(pose.chest ?? [0, 0, 0], new Quaternion());
    const Nk = qOf(pose.neck ?? [0, 0, 0], new Quaternion());
    const Hd = qOf(pose.head ?? [0, 0, 0], new Quaternion());
    const D0 = C0.clone().multiply(Nk).multiply(Hd);
    const C1 = new Quaternion().setFromAxisAngle(_vx, -over * (1 - STOP_BEND_KEEP)).multiply(C0);
    const D1 = new Quaternion().setFromAxisAngle(_vx, -over * STOP_HEAD_BACK).multiply(D0);
    const sp = H.clone().invert().multiply(C1).multiply(Ch.clone().invert());
    const nk = C1.clone().invert().multiply(D1).multiply(Hd.clone().invert());
    eulerOf(sp, _e);
    pose.spine = [_e.x, _e.y, _e.z];
    eulerOf(nk, _e);
    pose.neck = [_e.x, _e.y, _e.z];
  }

  /** (round 11) the pelvis', trunk's and head's rolls' running middles on the move (rad) */
  private rolls: [number, number, number] | null = null;
  private rollW = 0;
  /** (round 15) a player's Mixamo stand's arms carried out (0…1, eased) */
  private armsOut = 0;

  /** (round 11) the pelvis, then the trunk (at the spine), then the head (at the neck) each rolled about her way ahead
   *  toward its running middle's level — the middle taken out, ROLL_KEEP of the swing about it kept — each above it
   *  keeping its own turn in her space unless levelled itself. */
  private levelRolls(pose: Pose, dt: number, w: number) {
    const H = qOf(pose.hips ?? [0, 0, 0], new Quaternion());
    const Sp = qOf(pose.spine ?? [0, 0, 0], new Quaternion());
    const Ch = qOf(pose.chest ?? [0, 0, 0], new Quaternion());
    const Nk = qOf(pose.neck ?? [0, 0, 0], new Quaternion());
    const Hd = qOf(pose.head ?? [0, 0, 0], new Quaternion());
    const C0 = H.clone().multiply(Sp).multiply(Ch);
    const D0 = C0.clone().multiply(Nk).multiply(Hd);
    const rollOf = (Q: Quaternion, ax: Vector3) => {
      _v.copy(ax).applyQuaternion(Q);
      return ax.x ? Math.atan2(_v.y, Math.hypot(_v.x, _v.z)) : Math.atan2(-_v.x, _v.y);
    };
    const now: [number, number, number] = [rollOf(H, _vx), rollOf(C0, _vy), rollOf(D0, _vy)];
    if (!this.rolls) this.rolls = [...now];
    const k = 1 - Math.exp(-dt / HIP_ROLL_MEAN);
    const turn = now.map((r, i) => {
      this.rolls![i] += (r - this.rolls![i]) * k;
      return ((r - this.rolls![i]) * ROLL_KEEP[i] - r) * w;
    });
    // (each a turn about her way ahead in her space: the pelvis; then what the trunk's own turn needs at the spine;
    // the head's at the neck)
    const Z = _v.set(0, 0, 1).clone();
    const H1 = new Quaternion().setFromAxisAngle(Z, turn[0]).multiply(H);
    const C1 = new Quaternion().setFromAxisAngle(Z, turn[1]).multiply(C0);
    const D1 = new Quaternion().setFromAxisAngle(Z, turn[2]).multiply(D0);
    const sp = H1.clone().invert().multiply(C1).multiply(Ch.clone().invert());
    const nk = C1.clone().invert().multiply(D1).multiply(Hd.clone().invert());
    // (the legs keep their own turn under the levelled pelvis — only the hip joints move with it: rolled with it,
    // a planted foot turned with the pelvis and its ball slid)
    const back = H1.clone().invert().multiply(H);
    const tl = back.clone().multiply(qOf(pose.thighL ?? [0, 0, 0], new Quaternion()));
    const tr = back.clone().multiply(qOf(pose.thighR ?? [0, 0, 0], new Quaternion()));
    for (const [j, Q] of [
      ["hips", H1],
      ["spine", sp],
      ["neck", nk],
      ["thighL", tl],
      ["thighR", tr],
    ] as const) {
      eulerOf(Q, _e);
      pose[j] = [_e.x, _e.y, _e.z];
    }
  }
  private tall = { at: 0, up: 0, seen: [] as [number, number][] };
  private dtNow = 1 / 60;

  /** Within a group, the two loops either side of `v` (past its ends, the end one). */
  private within(G: MocapClip[], v: number, w0: number, out: Blend[]) {
    const sp = (c: MocapClip) => c.speed ?? 1;
    if (v <= sp(G[0])) out.push({ c: G[0], w: w0 });
    else if (v >= sp(G[G.length - 1])) out.push({ c: G[G.length - 1], w: w0 });
    else
      for (let i = 0; i < G.length - 1; i++)
        if (v < sp(G[i + 1])) {
          const w = (v - sp(G[i])) / (sp(G[i + 1]) - sp(G[i]));
          out.push({ c: G[i], w: w0 * (1 - w) }, { c: G[i + 1], w: w0 * w });
          break;
        }
  }

  /** The moving blend for speed `v` and way `d` (rad off her facing, + left): the loops ahead by speed — the two
   *  either side of it in its group; between groups, the one switched to (`mv.g`, eased over SWITCH) — and, going
   *  off her facing (locked on), the walk sideways and back blended in by the way. */
  private blendFor(v: number, d: number): Blend[] {
    const Gs = this.groups();
    const g = Math.max(0, Math.min(Gs.length - 1, this.mv.g));
    const g0 = Math.floor(g);
    const fwd: Blend[] = [];
    const u = g - g0;
    if (1 - u > 1e-4) this.within(Gs[g0], v, 1 - u, fwd);
    if (u > 1e-4 && Gs[g0 + 1]) this.within(Gs[g0 + 1], v, u, fwd);
    // (phase 10: the moods' walks over hers, by how much she feels each — in the walk's group only: a run has none)
    if (g0 === 0) this.moodBlend(fwd);
    const S = this.set.side;
    if (!S || Math.abs(d) < 0.03) return fwd;
    const L = this.P.clips[S.left];
    const R = this.P.clips[`${S.left}-m`];
    const B = this.P.clips[S.back];
    if (!L || !R || !B) return fwd;
    // (by the way each goes: back … her right … ahead … her left … back; straight back is the one clip both ends —
    // its mirror at −π would swap the feet's sides when the way wavers across it)
    const A: [number, Blend[]][] = [
      [-Math.PI, [{ c: B, w: 1 }]],
      [R.way ?? -Math.PI / 2, [{ c: R, w: 1 }]],
      [0, fwd],
      [L.way ?? Math.PI / 2, [{ c: L, w: 1 }]],
      [Math.PI, [{ c: B, w: 1 }]],
    ];
    const dd = clamp(d, [-Math.PI, Math.PI]);
    for (let i = 0; i < A.length - 1; i++)
      if (dd <= A[i + 1][0]) {
        const w = (dd - A[i][0]) / (A[i + 1][0] - A[i][0]);
        const out: Blend[] = [];
        for (const b of A[i][1]) if (b.w * (1 - w) > 1e-4) out.push({ c: b.c, w: b.w * (1 - w) });
        for (const b of A[i + 1][1]) {
          const x = out.find((o) => o.c === b.c);
          if (x) x.w += b.w * w;
          else if (b.w * w > 1e-4) out.push({ c: b.c, w: b.w * w });
        }
        return out;
      }
    return fwd;
  }

  /** The blend for the speed and way played: its cycle, its own speed and way, the rate it's played at (and past
   *  the fastest loop: longer strides — the sprint — and how far into its look). */
  private moveNow() {
    const m = this.mv;
    m.blend = this.blendFor(m.v, m.dir);
    let vx = 0;
    let vz = 0;
    let dur = 0;
    for (const b of m.blend) {
      const s = b.c.speed ?? 1;
      vx += b.w * s * Math.sin(b.c.way ?? 0);
      vz += b.w * s * Math.cos(b.c.way ?? 0);
      dur += b.w * b.c.dur;
    }
    m.speed = Math.max(0.2, Math.hypot(vx, vz));
    m.way = Math.atan2(vx, vz);
    m.dur = dur;
    const Gs = this.groups();
    const ti = this.topGroup();
    const topG = Gs[ti];
    const top = topG[topG.length - 1].speed ?? m.speed;
    const sprinting = m.v > top && Math.abs(m.dir) < 0.3;
    // (a slower group with a faster after it: stretched toward it — a brisk walk — before the switch)
    const brisk = m.g < ti - 1e-3;
    // (phase 15: a captured sprint the fastest — Mixamo's, 6.7 m/s — stretched to the sprint's pace by its stride more
    // than its cadence: quickened 1.23×, its knees swung past a sprinter's)
    const sprintRate = top >= 6 ? SPRINT_RATE_CAUGHT : SPRINT_RATE;
    m.rate = clamp(m.v / m.speed, [RATE_MIN, sprinting ? sprintRate : brisk ? WALK_RATE : RATE_MAX]);
    m.k = clamp(m.v / (m.speed * m.rate), [STRIDE_MIN, sprinting ? STRIDE_MAX : brisk ? WALK_STRIDE : 1]);
    // (phase 4: on stairs a step is a whole number of treads — one, or two when one would ask too quick a cadence —
    // its length nudged so the next foot lands mid-tread (`stairNudge`); her speed the capsule's still)
    const st = this.stairs;
    if (st && Math.abs(m.dir) < 0.3) {
      const step = (m.speed * m.dur) / 2;
      let n = 1;
      while ((m.v * m.dur) / (2 * n * st.tread) > STAIR_RATE && n < 3) n++;
      const len = n * st.tread * (1 + this.stairNudge);
      m.rate = (m.v * m.dur) / (2 * len);
      m.k = len / step;
      m.sprint = 0;
    }
    m.sprint = clamp((m.v - top * 1.15) / (SPRINT_V - top * 1.15), [0, 1]);
  }

  /** (round 8, the user's "the sprint's backside sinks, the shoulders low": Mixamo's sprint runs on bent knees — its
   *  hips at 0.76 of a stand, the run's at 0.95 — and bobs 17 cm a stride where a sprinter's bob 5–8. Its weight `w`
   *  in the loops: the hips raised toward a sprinter's and the bob halved about its middle, never past the reach of a
   *  foot on the ground (the legs solved to the same feet, straighter: the shoulders up with them). */
  /** A clip's hips' height over its length, on average (cached). */
  private meanLift(c: MocapClip): number {
    let mean = this.liftMean.get(c.id);
    if (mean === undefined) {
      mean = 0;
      const n = Math.max(1, Math.round(c.dur * 60));
      for (let i = 0; i < n; i++) mean += sampleLift(this.P, c, (i / n) * c.dur, 1) / n;
      this.liftMean.set(c.id, mean);
    }
    return mean;
  }

  private sprintTall(s: Sampled, c: MocapClip, w: number) {
    const mean = this.meanLift(c);
    const bob = (s.lift[1] - mean) * -SPRINT_BOB_CUT;
    // (how far up the feet down let the hips go: the least over the last stride, eased — clamped frame by frame,
    // the hips were held down while a foot was and sprang up between: a 35 cm bob)
    let up = SPRINT_RAISE + bob;
    const rig = this.P.rig;
    if (s.feet && rig) {
      // (each foot down: the hips no higher than its leg reaches it from — the thigh joint at HIP_H + the lift)
      const reach = (THIGH + SHIN) * 0.985;
      for (const f of [0, 1]) {
        if (!(s.down?.[f] ?? 0)) continue;
        const th = f === 0 ? rig.thighL : rig.thighR;
        const dx = s.feet[f * 3] - (s.lift[0] + th[0]);
        const dz = s.feet[f * 3 + 2] - (s.lift[2] + (rig.hips?.[2] ?? 0) + th[2]);
        // (a foot pushing off far behind isn't a limit: a sprinter's leg is straight there and the foot leaving)
        if (dz < -SPRINT_PUSH) continue;
        const h2 = dx * dx + dz * dz;
        const dy = HIP_H + s.lift[1] - s.feet[f * 3 + 1];
        up = Math.min(up, Math.sqrt(Math.max(0, reach * reach - h2)) - dy);
      }
    }
    const T = this.tall;
    T.at += this.dtNow;
    T.seen.push([T.at, up - bob]);
    while (T.seen.length && T.seen[0][0] < T.at - SPRINT_STRIDE) T.seen.shift();
    let least = SPRINT_RAISE;
    for (const [, u] of T.seen) least = Math.min(least, u);
    T.up += (Math.max(0, least) - T.up) * (1 - Math.exp(-this.dtNow / 0.25));
    s.lift[1] += (T.up + bob) * w;
  }

  /** Which group of loops the speed `v` asks for, with hysteresis: a switch up past the slower's reach less a
   *  margin, down below the faster's slowest reach. */
  private groupFor(v: number): number {
    const Gs = this.groups();
    // (within this set's groups: switched from one with more — standing's walk, run and sprint into the crouch's one —
    // its group was past the end; phase 15)
    const top = this.topGroup();
    let g = Math.max(0, Math.min(top, Math.round(this.mv.gTo)));
    while (g < top) {
      const a = Gs[g][Gs[g].length - 1].speed ?? 1;
      const b = Gs[g + 1][0].speed ?? 1;
      const mid = Math.min(a * WALK_RATE * WALK_STRIDE, b * RATE_MIN);
      if (v > mid + 0.08) g++;
      else break;
    }
    while (g > 0) {
      const a = Gs[g - 1][Gs[g - 1].length - 1].speed ?? 1;
      const b = Gs[g][0].speed ?? 1;
      const mid = Math.min(a * WALK_RATE * WALK_STRIDE, b * RATE_MIN);
      if (v < mid - 0.08) g--;
      else break;
    }
    return g;
  }

  /** How long the blend takes over a cycle at phase `ph` were all of it like this half (s): each loop's left-to-right
   *  and right-to-left halves differ (CMU 104's walk: 0.7 and 0.6 s) — the phase run evenly through both, its feet
   *  sped up and slowed down against the capsule: an 11 cm slide. */
  private halfDur(ph: number): number {
    let h = 0;
    for (const b of this.mv.blend) {
      const [, lr] = halfOf(b.c);
      h += b.w * (mod(ph, 1) < 0.5 ? lr : b.c.dur - lr);
    }
    return Math.max(0.05, 2 * h);
  }

  /** (phase 10) The moods' loops laid into a blend by how much she feels each (their sum at most all of it). */
  private moodBlend(bl: Blend[]) {
    let sum = 0;
    const add: Blend[] = [];
    for (const k of Object.keys(MOODS) as Mood[]) {
      const w = this.moodW[k] * MOODS[k].most;
      if (w < 1e-3) continue;
      const c = this.sided(MOODS[k].walk, k === "hurt" && this.limpSide);
      if (!this.P.clips[MOODS[k].walk]) continue;
      add.push({ c, w });
      sum += w;
    }
    if (!add.length) return;
    const k = sum > 1 ? 1 / sum : 1;
    const keep = 1 - Math.min(1, sum);
    for (const b of bl) b.w *= keep;
    for (const a of add) bl.push({ c: a.c, w: a.w * k });
  }

  /** (phase 10) Standing, the moods' stands laid over hers; cold, a shiver; and her own small ways over all of it. */
  private personal(s: Sampled, standing: boolean) {
    if (standing) {
      for (const k of Object.keys(MOODS) as Mood[]) {
        // (round 15: a player's something-done-standing shown over it — the mood's stand eased out while it plays)
        const w = this.moodW[k] * MOODS[k].most * (1 - this.smartW);
        if (w < 1e-3 || !this.P.clips[MOODS[k].idle]) continue;
        const c = this.sided(MOODS[k].idle, k === "hurt" && this.limpSide);
        const m = sampleClip(this.P, c, this.clock % c.dur);
        for (const j of this.joints) {
          if (/^(thigh|knee|ankle|toe)/.test(j)) continue;
          qOf(s.pose[j] ?? [0, 0, 0], _q).slerp(qOf(m.pose[j] ?? [0, 0, 0], _qb), w);
          eulerOf(_q, _e);
          s.pose[j] = [_e.x, _e.y, _e.z];
        }
      }
    }
    const add = (j: JointName, x: number, y: number, z: number) => {
      const e = s.pose[j] ?? [0, 0, 0];
      s.pose[j] = [e[0] + x, e[1] + y, e[2] + z];
    };
    // (cold: a shiver through the trunk and the jaw's muscles, and the shoulders drawn up)
    const cold = this.moodW.cold;
    if (cold > 1e-3) {
      const sh = 0.012 * cold * Math.sin(this.clock * 2 * Math.PI * 9);
      add("chest", sh, 0, 0);
      add("neck", 0.06 * cold, 0, sh);
      add("spine", 0.05 * cold, 0, 0);
    }
    const T = this.set.tweak;
    if (!T) return;
    add("spine", T.lean, 0, 0);
    add("chest", T.lean * 0.5, 0, 0);
    add("neck", T.head, 0, 0);
    for (const S of ["L", "R"] as const) {
      const side = S === "L" ? 1 : -1;
      const sh = s.pose[`shoulder${S}`] ?? [0, 0, 0];
      // (the arm's swing — fore and aft — more or less; carried out from the body a little or not)
      s.pose[`shoulder${S}`] = [sh[0] * (1 + T.swing), sh[1], sh[2] + side * T.wide];
      const el = s.pose[`elbow${S}`] ?? [0, 0, 0];
      s.pose[`elbow${S}`] = [el[0] * (1 + T.elbow), el[1], el[2]];
      add(`thigh${S}` as JointName, 0, side * T.toe, 0);
    }
    const h = s.pose.hips ?? [0, 0, 0];
    s.pose.hips = [h[0], h[1], h[2] * (1 + T.sway)];
  }

  /** (round 17, the user's "crouched, walking stands her up: walk as low as she squats": Mixamo's sneak carries the
   *  hips at 0.85 of a stand, its squat at 0.51) The crouched set's walk lowered by the difference of their means —
   *  the feet where the walk puts them, the legs solved to them with the knees bent deeper: a duck walk at the squat's
   *  height, no rise and drop setting off or stopping. In the loops' own sample, so a hand-over's offset sees it. */
  private crouchDrop(c: MocapClip): number {
    const C = this.stand.crouch?.set;
    if (!C || c.id.replace(/-m$/, "") !== C.walk) return 0;
    const wc = this.P.clips[C.walk];
    const ic = this.P.clips[C.idle];
    return wc && ic ? Math.max(0, this.meanLift(wc) - this.meanLift(ic)) * CROUCH_LOW : 0;
  }

  /** Each loop of `bl` at phase `ph`, blended by its weight (phase 14: in quaternions, each joint turned into angles
   *  once — not back and forth for every loop). */
  private sampleBlend(bl: Blend[], ph: number): Sampled {
    if (!bl.length) return sampleClip(this.P, this.p.c, this.p.t);
    const J = this.P.joints.length;
    if (_bq.length < J * 4) {
      _bq = new Float32Array(J * 4);
      _sq = new Float32Array(J * 4);
    }
    let out: Omit<Sampled, "pose"> | null = null;
    let wsum = 0;
    let heavy = 0;
    for (const b of bl) {
      const s = sampleClipQ(this.P, b.c, timeAt(b.c, ph), out ? _sq : _bq);
      s.lift[1] -= this.crouchDrop(b.c);
      if (!out) {
        out = s;
        wsum = b.w;
        heavy = b.w;
        continue;
      }
      const u = b.w / (wsum + b.w);
      for (let j = 0; j < J; j++) {
        const k = j * 4;
        _q.set(_bq[k], _bq[k + 1], _bq[k + 2], _bq[k + 3]).slerp(
          _qb.set(_sq[k], _sq[k + 1], _sq[k + 2], _sq[k + 3]),
          u,
        );
        _bq[k] = _q.x;
        _bq[k + 1] = _q.y;
        _bq[k + 2] = _q.z;
        _bq[k + 3] = _q.w;
      }
      for (let k = 0; k < 3; k++) out.lift[k] += (s.lift[k] - out.lift[k]) * u;
      if (out.feet && s.feet) for (let k = 0; k < 6; k++) out.feet[k] += (s.feet[k] - out.feet[k]) * u;
      if (b.w > heavy) {
        heavy = b.w;
        out.down = s.down;
      }
      wsum += b.w;
    }
    const pose: Pose = {};
    for (let j = 0; j < J; j++) {
      _q.set(_bq[j * 4], _bq[j * 4 + 1], _bq[j * 4 + 2], _bq[j * 4 + 3]);
      eulerOf(_q, _e);
      pose[this.P.joints[j]] = [_e.x, _e.y, _e.z];
    }
    return { ...(out as Omit<Sampled, "pose">), pose };
  }

  /** The heaviest loop of the moving blend and where it is now. */
  private dominant(): { c: MocapClip; t: number } {
    let best = this.mv.blend[0];
    for (const b of this.mv.blend) if (b.w > best.w) best = b;
    return best ? { c: best.c, t: timeAt(best.c, this.mv.ph) } : this.p;
  }

  /** Into moving from `c` at `t`, at the speed it was going, in step with it: its next strike the same foot at the
   *  same moment — or, near a clip's end (a start ends on a strike: none left in it), its last strike as long ago;
   *  the same take's side (a mirror's into the loops' mirrors: the subject's own slight asymmetries carried on). */
  private enterMove(c: MocapClip, t: number, dt: number, input: GraphIn) {
    const m = this.mv;
    m.side = c.id.endsWith("-m") ? "-m" : "";
    // (phase 15: at the world's pace the loops at the capsule's own speed at once — eased up from the start's, she
    // walked her legs a quarter second while it carried her at a run)
    m.v = Math.max(this.SLOW, rootSpeed(this.P, c, t), input.quick ? (input.actual ?? 0) : 0);
    m.dir = input.dir ?? 0;
    m.gTo = 0;
    m.gTo = m.g = this.groupFor(m.v);
    this.moveNow();
    // (the half a strike ends — before a left one, the right-to-left; after it, its own — at this pace)
    const per = (ph: number) => this.halfDur(ph) / m.rate;
    const next = strikesAfter(c, t, c.loop ? 2 : Math.max(0, c.dur - t))[0];
    if (next) m.ph = mod((next[1] === 0 ? 1 : 0.5) - next[0] / per(next[1] === 0 ? 0.75 : 0.25), 1);
    else {
      const last = lastStrike(c, t);
      m.ph = last ? mod((last[1] === 0 ? 0 : 0.5) + last[0] / per(last[1] === 0 ? 0.25 : 0.75), 1) : 0;
    }
    this.go("move", null, 0, dt);
  }

  /** A stop's or pivot's root motion carries the speed it came in at, its own's difference easing off. */
  private carryIn(v: number, c: MocapClip, t: number) {
    this.carry = {
      k: clamp(v / Math.max(0.3, rootSpeed(this.P, c, t)), [0.6, 2.5]),
      age: 0,
      planted: false,
      both: 0,
      tau: this.stopShort ? STOP_CARRY_SHORT : CARRY,
    };
    this.stopShort = false;
  }

  /** (phase 4) On stairs: where the next foot will land (her z: the capsule's travel till its strike and the foot's
   *  place at it, as played) against the middle of the tread nearest it — this step's length nudged toward it, both
   *  feet's cadence with it (the capsule's speed kept: the stride shortens as the cadence quickens). */
  private nudgeStairs(dt: number) {
    const st = this.stairs;
    const m = this.mv;
    if (!st) {
      this.stairNudge *= Math.exp(-dt / 0.2);
      return;
    }
    const d = this.dominant();
    const next = strikesAfter(d.c, d.t, 2)[0];
    if (!next) return;
    const tau = next[0] / Math.max(0.2, m.rate);
    const ph = mod(m.ph + (tau * m.rate) / this.halfDur(m.ph), 1);
    const at = this.sampleBlend(m.blend, ph);
    if (!at.feet) return;
    // (the foot's middle, heel to ball, as the stride warp has it about the hips)
    const fz = at.lift[2] + (at.feet[next[1] * 3 + 2] - at.lift[2]) * m.k + 0.016;
    const land = m.v * tau + fz;
    // (the treads' middles: the edges at next + j·tread; going up a foot lands on the tread past an edge, going
    // down the same — a tread is the run between two edges either way)
    const j = Math.round((land - st.next) / st.tread - 0.5);
    const mid = st.next + (j + 0.5) * st.tread;
    const err = land - mid;
    const want = clamp(-err / Math.max(0.2, m.v * tau + 0.3), [-STAIR_NUDGE, STAIR_NUDGE]);
    this.stairNudge += (want - this.stairNudge) * (1 - Math.exp(-dt / 0.08));
  }

  /** A jump's marks (s): its feet's last push off the ground, the hips' top in the air, the first foot down again —
   *  the longest spell with both feet off; a landing clip's first foot down as its `land`. */
  private marksOf(c: MocapClip): { take: number; apex: number; land: number } {
    let m = this.marks.get(c);
    if (m) return m;
    const off = (i: number) => c.down.L[i] === 0 && c.down.R[i] === 0;
    let best: [number, number] = [0, 0];
    for (let i = 0; i < c.n; i++) {
      if (!off(i)) continue;
      let j = i;
      while (j < c.n && off(j)) j++;
      if (j - i > best[1] - best[0] && j < c.n) best = [i, j];
      i = j;
    }
    let apex = best[0];
    for (let i = best[0]; i < best[1]; i++) if (c.lift[i * 3 + 1] > c.lift[apex * 3 + 1]) apex = i;
    m = { take: best[0] / 60, apex: apex / 60, land: best[1] / 60 };
    this.marks.set(c, m);
    return m;
  }

  /** Off the ground: a jump's push (by her speed: straight up, forward, running — off the foot that's down), or a
   *  step off an edge (the forward jump's fall) — the clip's flight timed to the body's from here on. */
  private takeOff(input: GraphIn, dt: number, stepped: boolean) {
    const A = this.set.air ?? this.stand.air;
    if (!A) return;
    const v = this.state === "move" || this.braking ? this.mv.v : 0;
    const id = v < 0.5 ? A.up : v < 1.8 ? A.fwd : A.run;
    // (off the foot that's down: of the clip and its mirror, the one whose last foot down before the flight is it)
    const down = this.out?.down ?? [3, 3];
    const pick = (k: MocapClip) => {
      const m = this.marksOf(k);
      const i = Math.max(0, Math.round(m.take * 60) - 1);
      return k.down.L[i] && !k.down.R[i] ? 0 : k.down.R[i] && !k.down.L[i] ? 1 : -1;
    };
    const a = this.clip(id);
    const b = this.P.clips[`${id}-m`];
    const want = down[0] && !down[1] ? 0 : down[1] && !down[0] ? 1 : -1;
    const c = b && want >= 0 && pick(a) !== want && pick(b) === want ? b : a;
    const m = this.marksOf(c);
    this.fly = { ...m, vz0: 0, top: 0, fallT: 0, rose: false };
    this.squash = { d: 0, age: 0 };
    this.braking = false;
    // (a push begun just before its feet leave — the core's is near instant — or straight into a step off's fall)
    const lead = Math.max(0.12, input.air?.takeoff ?? 0);
    this.go("air", c, stepped ? m.apex : Math.max(0, m.take - lead), dt, stepped ? 0.12 : 0.06);
    if (stepped) this.fly.rose = true;
  }

  /** Down again from how far she fell: a jump's own landing, off a ledge's (harder the further), or a roll. */
  private landFrom(input: GraphIn, dt: number) {
    const A = this.set.air ?? this.stand.air;
    const f = this.fly;
    if (!A || !f) {
      this.go("idle", this.idleC, this.idleT, dt);
      return;
    }
    const fell = f.top;
    const v = input.speed;
    // (phase 15, the user's: a landing with weight — at the world's pace every one dips, by how far she fell; and
    // landed on the move, the run's at once — its own landing's feet stood still while the body ran on over them)
    if (input.quick) this.squash = { d: clamp(LAND_DIP + LAND_DIP_M * fell, [LAND_DIP, SQUASH_MAX]), age: 0 };
    const going = input.quick && (input.actual ?? 0) > LAND_RUN;
    if (fell < LAND_OWN && going) {
      this.enterMove(this.p.c, Math.max(f.land, this.p.t), dt, input);
    } else if (fell < LAND_OWN) {
      // (its own landing, on from where its flight has got to — snapped to its landing, a pop)
      this.state = "land";
      this.carryIn(v, this.p.c, Math.max(f.land, this.p.t));
    } else if (fell >= LAND_ROLL && v >= ROLL_V && this.P.clips[A.roll]) {
      const c = this.sided(A.roll, this.p.c.id.endsWith("-m"));
      this.carryIn(v, c, 0.3);
      this.go("land", c, 0, dt, 0.1);
    } else {
      const c = this.sided(A.drop, this.p.c.id.endsWith("-m"));
      this.go("land", c, this.marksOf(c).land, dt, 0.06);
      if (!input.quick) this.squash = { d: Math.min(SQUASH_MAX, (fell - LAND_OWN) * SQUASH), age: 0 };
      // (landed off a ledge on the move: into the run, the dip over it)
      if (going) this.enterMove(c, this.marksOf(c).land, dt, input);
    }
    this.fly = null;
  }

  /** (phase 6) A Flowmotion move's pose as a sample (no root motion: the core carries her). */
  private flowSample(f: FlowIn): Sampled {
    const k = this.posed(f);
    if (!k) return sampleClip(this.P, this.p.c, this.p.t);
    return { pose: k.pose, lift: k.lift, feet: k.feet, down: k.down, root: { x: 0, z: 0, yaw: 0 } };
  }

  /** (phase 7) A flow move's pose — a swim's (kind `swim:<mode>`) from `water.ts`, the rest from `flow.ts`. */
  private posed(f: FlowIn): FlowPose | null {
    if (!f.kind.startsWith("swim:")) return flowPose(this.P, f);
    return waterPose(this.P, { mode: f.kind.slice(5) as WaterMode, t: f.t, pitch: f.pitch, sea: f.sea });
  }
  /** How fast a flow move's `t` runs a second: a swim's by its mode, the rest 1 (velocities read a step apart). */
  private flowRate(f: FlowIn): number {
    return f.kind.startsWith("swim:") ? waterRate(f.kind.slice(5) as WaterMode) : 1;
  }

  /** (phase 6) What the caller shows while it poses her (a bridged move): the graph blends back from it. */
  shown(pose: Pose, lift: [number, number, number], feet: number[] | null) {
    this.outPrev = this.out;
    this.out = {
      pose: { ...pose },
      lift: [...lift],
      feet: feet ? [...feet] : null,
      root: { x: 0, z: 0, yaw: 0 },
      down: [0, 0],
    };
  }

  /** Whether crouching's asked (and this set has a crouch to give). */
  private crouchAsked(input: GraphIn): boolean {
    return !!input.crouch && !!this.stand.crouch?.set;
  }
  /** The crouched set or standing's, and its way of standing. */
  private pickSet(crouch: boolean) {
    const C = this.stand.crouch;
    this.crouched = crouch && !!C;
    this.set = this.crouched && C ? C.set : this.stand;
    this.idleC = this.idleOf.get(this.set) ?? this.idleC;
    // (the group moving in, within this set's)
    const n = this.groups().length - 1;
    this.mv.g = Math.min(this.mv.g, n);
    this.mv.gTo = Math.min(this.mv.gTo, n);
  }
  /** Crouching down from standing, or up from crouching: the clip for it, on her own way of standing's side. */
  private shift(dt: number) {
    const C = this.stand.crouch;
    if (!C) return;
    this.shiftTo = !this.crouched;
    const id = this.shiftTo ? C.down : C.up;
    if (!this.P.clips[id]) {
      this.pickSet(this.shiftTo);
      this.go("idle", this.idleC, 0, dt, CROUCH_HALF);
      return;
    }
    this.go("shift", this.sided(id, this.idleC.id.endsWith("-m")), 0, dt, CROUCH_HALF);
  }

  update(dt: number, input: GraphIn): GraphOut {
    this.sprintOn = !!input.sprint;
    // (round 15: the smart idle's — how long she's stood, how long since she was in action, how hard she's run)
    const still = this.state === "idle" || this.state === "fidget";
    if (!still) {
      this.stillFor = 0;
      this.shook = false;
    }
    this.sprintFor =
      this.state === "move" && this.sprintOn ? this.sprintFor + dt : Math.max(0, this.sprintFor - dt * 3);
    this.actionAgo = (input.action ?? 0) > 0 || this.sprintFor > SMART_SPRINT ? 0 : this.actionAgo + dt;
    this.smartW += ((this.set.smart && this.state === "fidget" ? 1 : 0) - this.smartW) * (1 - Math.exp(-dt / 0.3));
    this.quickNow = !!input.quick;
    this.dtNow = dt;
    this.clock += dt;
    // (phase 10: the moods eased toward how much she feels each, over about a second)
    for (const k of Object.keys(this.moodW) as Mood[]) {
      const want = clamp(input.mood?.[k] ?? 0, [0, 1]);
      const d = want - this.moodW[k];
      this.moodW[k] += Math.sign(d) * Math.min(Math.abs(d), dt * 1.2);
    }
    const p = this.p;
    const c = p.c;
    const was = p.t;
    let walkSpeed = 0;
    // ── the state's own time, and its way out
    const face = input.face ?? 0;
    const air = input.air;
    // (phase 8: down on the ragdoll — shown by the caller, bridged — and up from where she lies; a push on her feet)
    if (input.down) {
      if (!input.down.up) {
        this.state = "down";
        this.bridged = true;
        this.fly = null;
        this.braking = false;
        this.flowIn = null;
        this.flowNow = null;
      } else if (this.state === "down") {
        // (from the ragdoll only: once up, a `down` still given is the caller's lag)
        const G = GETUP[input.down.up.side];
        this.bridged = false;
        this.upMirror = input.down.up.mirror;
        this.upNext = G.clips.slice(1);
        this.upRates = G.rate.slice(1);
        this.upRate = G.rate[0];
        // (from how the ragdoll lay — the root put where the clip's first frame lies: a settle, not a snap)
        this.go("getup", this.sided(G.clips[0], this.upMirror), G.at, dt, 0.22);
      }
    } else if (this.state === "down") {
      // (let go of before she's up: standing from what's shown)
      this.bridged = false;
      this.upNext = [];
      this.go("idle", this.idleC, this.idleT, dt, 0.2);
    }
    const pushed = input.push && input.push !== this.pushWas ? input.push : null;
    this.pushWas = input.push ?? null;
    if (pushed && !input.down && this.state !== "flow" && this.state !== "air" && this.state !== "verb") {
      const a = Math.atan2(pushed.x, pushed.z);
      const fwd = Math.abs(a) < Math.PI * 0.4;
      const c = this.sided(fwd ? STUMBLE.fwd : STUMBLE.back, this.rand() < 0.5);
      // (turned onto it: her front to the way she's pushed, or her back; the clip's own way taken as straight)
      const own = Math.atan2(c.root[(c.n - 1) * 3] - c.root[0], c.root[(c.n - 1) * 3 + 1] - c.root[1]) - c.root[2];
      this.stagger = {
        yaw: wrapPi(a - own),
        k: clamp(Math.hypot(pushed.x, pushed.z) / Math.max(0.4, rootSpeedOf(c)), [0.5, 1.8]),
      };
      this.braking = false;
      this.go("stagger", c, 0, dt, 0.08);
    }
    // (phase 6: a Flowmotion move, a climb, a slide, a dash, a spin, a flip — posed here; one it can't, bridged)
    // (phase 7: in the water — a swim is a flow move of the graph's own, its modes blended slower)
    const fin: FlowIn | null =
      input.down || this.state === "getup"
        ? null
        : input.swim
          ? { kind: `swim:${input.swim.mode}`, t: input.swim.t, pitch: input.swim.pitch, sea: input.swim.sea }
          : (input.flow ?? null);
    if (fin) {
      const k = this.posed(fin);
      if (k) {
        const was = this.flowIn?.kind;
        this.flowIn = fin;
        this.flowNow = k;
        if (this.state !== "flow" || was !== fin.kind || this.bridged) {
          const swam = !!was?.startsWith("swim:") && this.state === "flow";
          this.bridged = false;
          this.fly = null;
          this.braking = false;
          this.go("flow", null, 0, dt, input.swim ? swimHalf(was, fin.kind, swam) : 0.08);
        }
      } else {
        this.state = "flow";
        this.bridged = true;
        this.flowIn = null;
        this.flowNow = null;
      }
    } else if (this.state === "flow") {
      // (out of it: falling on, or down on her feet — moving or standing)
      const wasBridged = this.bridged;
      this.bridged = false;
      this.flowIn = null;
      this.flowNow = null;
      if (air?.up) this.takeOff(input, dt, true);
      else if (input.speed > this.GO) this.startFor(input.speed, 0, dt);
      else this.go("idle", this.idleC, this.idleT, dt, wasBridged ? 0.12 : 0.15);
    }
    // (phase 6: a verb the core's under way with: one the graph has a clip for played to its time, the rest bridged)
    if (input.verb && this.state !== "flow") {
      const A = this.set.air ?? this.stand.air;
      // (phase 15, the user's: Q's dodge Mixamo's sprinting forward roll when it's in — a landing's roll stays 127_23's)
      const own =
        input.verb.kind === "vault"
          ? A?.run
          : input.verb.kind === "roll"
            ? this.P.clips.rollfwd
              ? "rollfwd"
              : A?.roll
            : undefined;
      if (own && this.P.clips[own]) {
        if (this.state !== "verb" || this.bridged) {
          this.bridged = false;
          this.fly = null;
          this.go("verb", this.sided(own, this.p.c.id.endsWith("-m")), 0, dt, 0.08);
        }
        const k = this.p.c;
        const m = this.marksOf(k);
        // (a vault over the top: from its push to past its landing; a roll: all of it but its run on)
        // (Mixamo's roll: from its dive to it up and running — 0.05–1.15 s)
        const [a, b] =
          input.verb.kind === "vault"
            ? [Math.max(0, m.take - 0.25), Math.min(k.dur, m.land + 0.2)]
            : own === "rollfwd"
              ? [0.05, Math.min(k.dur, 1.15)]
              : [0, k.dur * 0.8];
        this.p.t = a + (b - a) * clamp(input.verb.t, [0, 1]);
      } else {
        this.state = "verb";
        this.bridged = true;
      }
    } else if (this.state === "verb") {
      // (out of it: on as she goes — a bridge blends back from what the caller showed)
      this.bridged = false;
      if (input.speed > this.GO) this.enterMove(this.p.c, Math.min(this.p.t, this.p.c.dur - 0.05), dt, input);
      else this.go("idle", this.idleC, this.idleT, dt, 0.12);
    }
    // (phase 6: off the ground — a push, or stepping off an edge)
    if (
      air &&
      this.state !== "verb" &&
      this.state !== "air" &&
      this.state !== "flow" &&
      this.state !== "down" &&
      this.state !== "getup" &&
      (air.up || air.takeoff >= 0)
    )
      this.takeOff(input, dt, air.up && air.takeoff < 0);
    switch (this.state) {
      case "idle":
        p.t += dt;
        this.idleT = p.t;
        this.fidgetIn -= dt;
        this.stillFor += dt;
        if (this.crouchAsked(input) !== this.crouched) this.shift(dt);
        else if (input.speed > this.GO && !(input.blocked && Math.abs(face) < TURN_MIN)) {
          // (set off toward the way asked: turning as she goes, or past what a start can turn, round on the spot
          // first and off from it — not into a wall a step ahead)
          // (phase 15, the user's: at the world's pace straight off — plan 56's body faces the way asked in a moment;
          // a turn on the spot first turned her slowly, the stick waiting)
          if (input.quick) this.startFor(input.speed, 0, dt);
          else if (Math.abs(face) > START_WARP[1] * 75 * DEG && this.set.turns) this.turnTo(face, dt);
          else this.startFor(input.speed, face, dt);
        } else if (Math.abs(face) > TURN_MIN && this.set.turns && !input.quick) this.turnTo(face, dt);
        else if (this.set.smart) this.smartIdle(dt, !!input.hands);
        else if (this.fidgetIn <= 0 && this.set.variations?.length) {
          // (something she does standing: never her own way of standing, never the same twice running; its side
          // hers)
          const own = this.idleC.id.replace(/-m$/, "");
          const side = this.idleC.id.endsWith("-m") ? "-m" : "";
          const vs = this.set.variations.filter(
            (v) => v !== own && v !== this.lastFidget && this.P.clips[`${v}${side}`],
          );
          if (vs.length) {
            const v = vs[Math.floor(this.rand() * vs.length)];
            this.lastFidget = v;
            const c2 = this.clip(`${v}${side}`);
            const [a, b] = HOLD[v] ?? HOLD_ELSE;
            this.holdFor = a + this.rand() * (b - a);
            // (a loop held from a moment of its own; a clip that plays once from its start)
            this.go("fidget", c2, c2.loop ? this.rand() * c2.dur : 0, dt, SLOW_HALF);
            this.holdFor += this.p.t;
          }
          this.fidgetIn = FIDGET[0] + this.rand() * (FIDGET[1] - FIDGET[0]);
        }
        break;
      case "fidget":
        p.t += dt;
        this.stillFor += dt;
        if (this.crouchAsked(input) !== this.crouched) this.shift(dt);
        else if (input.speed > this.GO && !(input.blocked && Math.abs(face) < TURN_MIN))
          this.startFor(input.speed, input.quick ? 0 : face, dt);
        else if (Math.abs(face) > TURN_MIN && this.set.turns && p.t > 0.5 && !input.quick) this.turnTo(face, dt);
        else if (
          (c.loop ? p.t >= this.holdFor : p.t >= c.dur - 0.4) ||
          (this.set.smart &&
            ((input.action ?? 0) > 0 || (input.hands && this.set.smart.warmups.includes(c.id.replace(/-m$/, "")))))
        )
          // (round 15: a player's cut short by action — aiming, struck)
          this.go("idle", this.idleC, this.idleT, dt, SLOW_HALF);
        break;
      case "turn": {
        p.t += dt;
        this.idleT += dt;
        // (still more to turn than this one will: the next chained on, two thirds into this, while it still turns)
        const after = face - this.turnLeft();
        if (input.speed > this.GO && (input.quick || p.t > c.dur * 0.5))
          this.startFor(input.speed, input.quick ? 0 : face, dt);
        else if (p.t > c.dur * 0.62 && Math.abs(after) > TURN_MIN && Math.sign(after) === Math.sign(face))
          this.turnTo(face, dt);
        else if (p.t >= c.dur - 0.3) this.go("idle", this.idleC, this.idleT, dt);
        break;
      }
      case "start":
        // (the capsule leading — the world's, at plan 56's pace: a run in a fifth of a second —: the start played as
        // fast as the ground goes by under her, its steps keeping up with the body, never slower than captured;
        // its root motion leading, the speed's its own and the rate 1)
        p.t += dt * (input.quick ? startRate(this.P, c, p.t, input.actual) : 1);
        // (round 15: setting off into something — still pushed, the body not going: stood again)
        if (input.quick && input.blocked && Math.abs(face) < PIVOT_MIN)
          this.go("idle", this.idleC, this.idleT, dt, BLOCKED_HALF);
        else if (input.speed < this.SLOW && p.t > 0.4) {
          const v = rootSpeed(this.P, c, p.t);
          const s = this.stopFrom(c, p.t, v);
          this.carryIn(v, s.c, s.t);
          this.go("stop", s.c, s.t, dt);
        } else if (
          p.t >= c.dur - 0.25 ||
          // (the capsule well past the start's own pace once its first push is made: into the run, in step)
          (input.quick &&
            input.actual !== undefined &&
            p.t > START_OUT.t &&
            input.actual > START_OUT.k * Math.max(0.6, rootSpeed(this.P, c, p.t)))
        )
          this.enterMove(c, p.t, dt, input);
        break;
      case "move": {
        const m = this.mv;
        // (the speed and way played eased to those asked, over about a quarter second: a rate that jumps is a pop
        // in every joint; the cycle run by the distance the body covers)
        const want = Math.max(input.actual ?? input.speed, this.SLOW);
        // (phase 15: at the world's pace, kept closer to the capsule's — checked on a landing, picking up again, the
        // feet slid while the loops eased after it)
        m.v += (want - m.v) * (1 - Math.exp(-dt / (input.quick ? 0.1 : 0.25)));
        m.dir += wrapPi((input.dir ?? 0) - m.dir) * (1 - Math.exp(-dt / 0.15));
        // (between groups — walk and jog — switched over SWITCH, in step: the phase is shared)
        m.gTo = this.groupFor(m.v);
        // (phase 15: into the sprint's own and out of it slower — its hips ride lower than the run's: 2 cm a frame)
        const into = this.set.sprint && Math.max(m.g, m.gTo) > this.groups().length - 2 ? SPRINT_SWITCH : SWITCH;
        m.g += Math.sign(m.gTo - m.g) * Math.min(Math.abs(m.gTo - m.g), dt / into);
        this.stairs = input.stairs ?? null;
        // (crouched or up while moving: the other set's loops, in step — the phase kept)
        if (this.crouchAsked(input) !== this.crouched) {
          this.pickSet(!this.crouched);
          this.moveNow();
          this.go("move", null, 0, dt, CROUCH_HALF);
        }
        this.moveNow();
        this.nudgeStairs(dt);
        m.ph = mod(m.ph + (dt * m.rate) / this.halfDur(m.ph), 1);
        walkSpeed = m.speed * m.rate * m.k;
        // (round 12, the user's: Mixamo's stop "stops at once" — let go of a run headed for it, one more of the run's
        // own steps first, slowing — the body carried by it, as a stop's is (left to the capsule it stood still while
        // the loop crept to its next strike, a second) — and the hard stop on the next: three in all)
        if (input.speed < this.SLOW && !input.blocked && this.hardStop(m.v)) {
          this.stepFirst = m.v;
          this.state = "stop";
          this.braking = true;
          break;
        }
        // (round 15: run into something at the world's pace — a wall, furniture — standing against it: a stop's steps
        // carried her into it, stepping on the spot; still pushed, she stays stood)
        if (input.quick && input.speed >= this.SLOW && input.blocked && Math.abs(face) < PIVOT_MIN) {
          this.go("idle", this.idleC, this.idleT, dt, BLOCKED_HALF);
          break;
        }
        // (walked into a wall: stopped against it, not stepping on the spot)
        if ((input.speed < this.SLOW || (input.blocked && Math.abs(face) < PIVOT_MIN)) && !this.set.stops?.length) {
          // (no stop of its own: braked in step)
          this.state = "stop";
          this.braking = true;
        } else if (input.speed < this.SLOW || (input.blocked && Math.abs(face) < PIVOT_MIN)) {
          const d = this.dominant();
          const s = this.stopFrom(d.c, d.t, m.v);
          this.carryIn(m.v, s.c, s.t);
          this.go("stop", s.c, s.t, dt);
        } else if (Math.abs(face) > PIVOT_MIN && Math.abs(m.dir) < 0.5 && this.set.pivots?.length) {
          const d = this.dominant();
          const s = this.pivotFrom(d.c, d.t, m.v, face);
          if (s) {
            this.warp = clamp(face / ((s.c.turn ?? 180) * DEG), PIVOT_WARP);
            this.carryIn(m.v, s.c, s.t);
            this.go("pivot", s.c, s.t, dt);
          }
        }
        break;
      }
      case "air": {
        const f = this.fly;
        // (the clip's time toward where her flight has it — never back, never jumped: a few frames of it at once
        // was a pop in every joint)
        const catchUp = (to: number) => {
          p.t += Math.min(Math.max(0, to - p.t), dt * 2.5);
        };
        if (!f || !air) {
          this.go("idle", this.idleC, this.idleT, dt);
          break;
        }
        if (!air.up && air.takeoff >= 0) {
          // (the push, to its feet leaving)
          p.t = Math.min(p.t + dt * 1.5, f.take);
        } else if (air.up) {
          if (air.vz > 0 && !f.rose) {
            f.vz0 = Math.max(f.vz0, air.vz);
            catchUp(f.take + clamp(1 - air.vz / f.vz0, [0, 1]) * (f.apex - f.take));
          } else {
            // (falling: through the clip's own fall by how far of hers is done)
            if (!f.rose) {
              f.rose = true;
            }
            f.top = Math.max(f.top, air.above, 0.05);
            f.fallT += dt;
            const u = clamp(1 - air.above / f.top, [0, 1]);
            catchUp(f.apex + u * Math.max(0, f.land - 0.03 - f.apex));
          }
        } else this.landFrom(input, dt);
        break;
      }
      case "land": {
        p.t += dt;
        this.carry.age += dt;
        const k = this.p.c;
        const end = k.dur - 0.3;
        if (input.speed > this.GO && p.t > this.marksOf(k).land + 0.3) this.enterMove(k, p.t, dt, input);
        else if (p.t >= end) {
          if (input.speed > this.GO) this.enterMove(k, p.t, dt, input);
          else this.go("idle", this.idleC, this.idleT, dt, 0.15);
        }
        break;
      }
      case "verb":
      case "flow":
      case "down":
        break;
      case "getup":
        // (up from the ground: each clip of it in turn, then standing — or off, if she's pushed to go)
        p.t += dt * this.upRate;
        if (p.t >= c.dur - 0.3) {
          const next = this.upNext.shift();
          if (next && this.P.clips[next]) {
            this.upRate = this.upRates.shift() ?? 1;
            this.go("getup", this.sided(next, this.upMirror), 0, dt, 0.2);
          } else if (input.speed > this.GO) this.startFor(input.speed, face, dt);
          else this.go("idle", this.idleC, this.idleT, dt, 0.3);
        }
        break;
      case "stagger":
        p.t += dt;
        this.carry.age += dt;
        if (p.t >= c.dur - 0.25) {
          if (input.speed > this.GO) this.startFor(input.speed, face, dt);
          else this.go("idle", this.idleC, this.idleT, dt, 0.18);
        }
        break;
      case "shift":
        // (crouching down, or up: then standing in the other set's way)
        p.t += dt;
        if (p.t >= c.dur - 0.3) {
          this.pickSet(this.shiftTo);
          this.go("idle", this.idleC, this.idleC.loop ? this.rand() * this.idleC.dur : 0, dt, CROUCH_HALF);
        }
        break;
      case "pivot":
        p.t += dt * (input.quick ? PIVOT_RATE : 1);
        this.carry.age += dt;
        if (input.speed < this.SLOW && p.t > turnStarts(c) + 0.3) {
          const v = rootSpeed(this.P, c, p.t);
          const s = this.stopFrom(c, p.t, v);
          this.carryIn(v, s.c, s.t);
          this.go("stop", s.c, s.t, dt);
        } else if (
          p.t >= c.dur - 0.3 ||
          // (phase 15: the capsule leading the turn round — plan 56's body faces the new way in a moment —: once she's
          // turned and the way asked is ahead, into the run; nothing held till the clip's end)
          (input.quick && p.t > turnStarts(c) + 0.2 && Math.abs(face) < PIVOT_OUT)
        )
          this.enterMove(c, p.t, dt, input);
        break;
      case "stop": {
        if (this.braking) {
          const m = this.mv;
          if (input.speed > this.GO && !input.blocked && this.crouchAsked(input) === this.crouched) {
            // (pushed again while braking: on as she was)
            this.braking = false;
            this.stepFirst = 0;
            this.state = "move";
            break;
          }
          if (this.stepFirst) {
            // (round 12: the run's own step before the hard stop — at its stride, slowing — then the stop at its strike,
            // chosen by the speed let go at: read now she'd slowed toward a walk's)
            m.v = Math.max(this.SLOW, m.v - STEP_BRAKE * dt);
            this.moveNow();
            const ph0 = m.ph;
            m.ph = mod(m.ph + (dt * m.rate) / this.halfDur(m.ph), 1);
            walkSpeed = m.speed * m.rate * m.k;
            if (m.ph < ph0 || (ph0 < 0.5 && m.ph >= 0.5)) {
              const from = this.stepFirst;
              this.stepFirst = 0;
              this.braking = false;
              const d = this.dominant();
              const s = this.stopFrom(d.c, d.t, from);
              this.carryIn(m.v, s.c, s.t);
              this.go("stop", s.c, s.t, dt);
            }
            break;
          }
          m.v = Math.max(0, m.v - BRAKE * dt);
          this.moveNow();
          // (slowed past the loops' least: its cadence to nothing, the stride kept)
          m.rate = m.v / m.speed;
          m.k = 1;
          m.ph = mod(m.ph + (dt * m.rate) / this.halfDur(m.ph), 1);
          walkSpeed = m.speed * m.rate;
          if (m.v < 0.06) {
            this.braking = false;
            // (round 16: crouched, Mixamo's walk stands much higher than its squat — over longer: 0.2 s jerked the spine)
            this.go("idle", this.idleC, this.idleT, dt, this.crouched ? CROUCH_STOP_HALF : CROUCH_HALF);
          }
          break;
        }
        // (a stop a little quicker than captured: the user's, 2026-11-30 — it carries her on, then she's still)
        p.t += dt * (input.quick ? STOP_RATE : 1);
        this.carry.age += dt;
        // (round 10: both feet down after its steps — planted; a foot lifting again after that is the capture's
        // shuffle into its stance, her steps on the spot: she stands there instead)
        const fk = Math.min(c.n - 1, Math.round(p.t * 60));
        const both = !!c.down.L[fk] && !!c.down.R[fk];
        // (both down a moment, not the instant both touch mid-braking)
        this.carry.both = both ? this.carry.both + dt : 0;
        if (this.carry.both > STOP_PLANTED && this.carry.age > 0.25) this.carry.planted = true;
        if (input.speed > this.GO && !input.blocked) {
          // (pushed again: back into moving in step while it's still going, else setting off anew)
          if (p.t < c.dur * 0.45) this.enterMove(c, p.t, dt, input);
          else this.startFor(input.speed, face, dt);
        } else if (
          p.t >= c.dur - 0.3 ||
          // (phase 15: the stop's own body at rest, once she's braked a moment: she stands — its last settling held
          // her a while)
          (input.quick &&
            this.carry.age > 0.25 &&
            (rootSpeed(this.P, c, p.t) < STOP_REST || (this.carry.planted && !both)))
        )
          this.go("idle", this.idleC, this.idleT, dt);
        break;
      }
    }
    // ── the pose: the clip now (moving: the blend at its phase), with what's left of the last transition's offset
    // laid over it
    const q = this.p;
    const moving = this.state === "move" || this.braking;
    const s = moving
      ? this.sampleBlend(this.mv.blend, this.mv.ph)
      : this.state === "flow" && this.flowNow
        ? {
            pose: { ...this.flowNow.pose },
            lift: [...this.flowNow.lift] as [number, number, number],
            feet: [...this.flowNow.feet],
            down: this.flowNow.down,
            root: { x: 0, z: 0, yaw: 0 },
          }
        : sampleClip(this.P, q.c, q.t);
    // ── (phase 6) in a jump's flight, the capture's own rise taken out of its hips and feet — the body's carried by
    // the core's (higher, quicker): left in, she rose twice; what's left is the tuck and the stretch
    // (round 8, the user's "the roll never puts its back on the ground": of the verbs only the vault's a flight — a
    // roll's feet are off the floor all through its tumble, and its dip to the floor was taken out as a jump's rise:
    // a straight ramp, upside down half a metre up)
    const vaulting = this.state !== "verb" || q.c.id.replace(/-m$/, "") === (this.set.air ?? this.stand.air)?.run;
    if ((this.state === "air" || this.state === "verb" || this.state === "land") && !moving && vaulting) {
      const m = this.marksOf(q.c);
      if (m.land > m.take && q.t > m.take && q.t < m.land) {
        const at = (t: number) => sampleLift(this.P, q.c, t, 1);
        const u = (q.t - m.take) / (m.land - m.take);
        const arc = s.lift[1] - (at(m.take) + (at(m.land) - at(m.take)) * u);
        s.lift[1] -= arc;
        if (s.feet) {
          s.feet[1] -= arc;
          s.feet[4] -= arc;
        }
      }
    }
    if (this.off) {
      // (not decayed on the frame it's made: the offset already carries the last pose a step on — decayed too, its
      // velocity counted twice: a knee jumped double its speed at a hand-over)
      const fresh = this.offAge === 0 && this.justWent;
      this.justWent = false;
      this.offAge += dt;
      const step = fresh ? 0 : dt;
      const o = this.off;
      let left = 0;
      // (phase 14: the spring's step worked once for all of them — the same y, the same dt — no pairs made)
      const y = this.yNow;
      const e = Math.exp(-y * step);
      for (let i = 0; i < this.joints.length; i++) {
        const j = this.joints[i];
        const x = o.j[i];
        const v = o.jv[i];
        let j1 = v.x + x.x * y;
        x.x = e * (x.x + j1 * step);
        v.x = e * (v.x - j1 * y * step);
        j1 = v.y + x.y * y;
        x.y = e * (x.y + j1 * step);
        v.y = e * (v.y - j1 * y * step);
        j1 = v.z + x.z * y;
        x.z = e * (x.z + j1 * step);
        v.z = e * (v.z - j1 * y * step);
        left = Math.max(left, x.length());
        const base = qOf(s.pose[j] ?? [0, 0, 0], _qb);
        const qq = expOf(x, _q).multiply(base);
        eulerOf(qq, _e);
        s.pose[j] = [_e.x, _e.y, _e.z];
      }
      for (let k = 0; k < 3; k++) {
        [o.l[k], o.lv[k]] = decay(o.l[k], o.lv[k], this.yNow, step);
        s.lift[k] += o.l[k];
      }
      if (s.feet)
        for (let k = 0; k < 6; k++) {
          [o.f[k], o.fv[k]] = decay(o.f[k], o.fv[k], this.yNow, step);
          s.feet[k] += o.f[k];
        }
      if (left < 1e-4 && this.offAge > (4 * Math.LN2) / this.yNow) this.off = null;
    }
    // ── (phase 2) turning on the spot, her arms are her own way of standing's — the turn's were another person's
    // (CMU 69, arms down): folded arms dropped for the turn and folded again after (a layer through the arms' mask)
    if (this.state === "turn") {
      const own = sampleClip(this.P, this.idleC, this.idleT).pose;
      s.pose = applyLayers(s.pose, [{ pose: own, weight: 1, mask: MASKS.arms }]);
    }
    // ── (phase 5) crouching down or up, her arms go from her one way of standing to the other — the capture's
    // subject flung hers out ahead going down and aside coming up; crouched, her head up off the floor to watch ahead
    // (the subject looked at its feet: GTA's sneak watches the way)
    if (this.state === "shift") {
      const from = this.idleOf.get(this.shiftTo ? this.stand : (this.stand.crouch?.set ?? this.stand));
      const to = this.idleOf.get(this.shiftTo ? (this.stand.crouch?.set ?? this.stand) : this.stand);
      if (from && to) {
        const u = clamp(q.t / Math.max(0.3, q.c.dur - 0.3), [0, 1]);
        const w = u * u * (3 - 2 * u);
        this.shiftW = w;
        const a = sampleClip(this.P, from, this.idleT).pose;
        const b = sampleClip(this.P, to, this.idleT).pose;
        const mix = applyLayers(a, [{ pose: b, weight: w, mask: MASKS.arms }]);
        s.pose = applyLayers(s.pose, [{ pose: mix, weight: 1, mask: MASKS.arms }]);
      }
    }
    // ── (phase 6) a long fall: her arms wheel and her legs pedal (GTA's flail); a hard landing squashed further down
    {
      const want = this.state === "air" && this.fly ? clamp((this.fly.fallT - FLAIL_S) / 0.4, [0, 1]) : 0;
      this.flail += (want - this.flail) * (1 - Math.exp(-dt / 0.15));
      if (this.flail > 1e-3) {
        const w = this.flail;
        const tt = this.offAge * 9;
        for (const [j, x, z] of [
          ["shoulderL", -1.4 * Math.sin(tt), 0.5 + 0.35 * Math.cos(tt)],
          ["shoulderR", -1.4 * Math.sin(tt + Math.PI), -0.5 - 0.35 * Math.cos(tt + Math.PI)],
          ["elbowL", -0.6 - 0.3 * Math.sin(tt * 0.7), 0],
          ["elbowR", -0.6 - 0.3 * Math.sin(tt * 0.7 + 1), 0],
          ["thighL", -0.5 - 0.35 * Math.sin(tt * 0.6), 0],
          ["thighR", -0.5 - 0.35 * Math.sin(tt * 0.6 + Math.PI), 0],
          ["kneeL", 0.9 + 0.4 * Math.sin(tt * 0.6 + 0.8), 0],
          ["kneeR", 0.9 + 0.4 * Math.sin(tt * 0.6 + Math.PI + 0.8), 0],
        ] as const) {
          const a = qOf(s.pose[j] ?? [0, 0, 0], _qb);
          a.slerp(_q.setFromEuler(_e.set(x, 0, z, "XYZ")), w);
          eulerOf(a, _e);
          s.pose[j] = [_e.x, _e.y, _e.z];
        }
      }
      // (a landing's dip: the hips down — the knees bending under, the feet where they are — and at the world's pace
      // the chest thrown forward with it; over the landing, and over the run it lands into)
      if (this.squash.d > 0 && (this.state === "land" || this.state === "move")) {
        this.squash.age += dt;
        const u = this.squash.age;
        const w = this.squash.d * Math.min(1, u / 0.06) * Math.exp(-u / (input.quick ? 0.28 : 0.45));
        s.lift[1] -= w;
        if (input.quick)
          for (const [j, k] of [
            ["spine", 1.6],
            ["chest", 1.0],
          ] as const) {
            const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
            r.multiply(_q.setFromEuler(_e.set(w * k, 0, 0, "XYZ")));
            eulerOf(r, _e);
            s.pose[j] = [_e.x, _e.y, _e.z];
          }
        if (u > 1.5) this.squash.d = 0;
      } else this.squash.d = 0;
    }
    // ── (phase 3) moving: past the fastest loop the strides lengthened along the way she goes (each foot's reach
    // off the hips scaled), the sprint's lean; a lean into a turn — the body tipped about the feet toward its inside
    // (tan = the turn's sideways pull over g), the hips carried in, the chest a little back upright
    const m = this.mv;
    if (moving && Math.abs(m.k - 1) > 0.0005 && s.feet) {
      const ux = Math.sin(m.way);
      const uz = Math.cos(m.way);
      for (const f of [0, 1]) {
        const d = (s.feet[f * 3] - s.lift[0]) * ux + (s.feet[f * 3 + 2] - s.lift[2]) * uz;
        s.feet[f * 3] += (m.k - 1) * d * ux;
        s.feet[f * 3 + 2] += (m.k - 1) * d * uz;
      }
    }
    // (round 11, the user's "running on W she wiggles her hips": CMU 104's pelvis rolls 23° a stride, its middle 11°
    // to one side — a runner's rolls about ±5° — its capture's pelvis bone rolling far more than the pelvis did. On
    // the move the roll about her way ahead is centred (its running mean) and kept to HIP_ROLL_KEEP of its swing;
    // the legs are solved to the same feet; the trunk and the head likewise, each about its own middle — the spine
    // had leant back against that roll, and her head sat 6° to one side)
    // (round 8, the user's: "the neck far forward" — Mixamo's Sprint is hunched: measured on its own FBX, the trunk 33°
    // over, the neck 50°, the head 20°; a sprinter's is 15–20° with the head over it, eyes ahead. Its weight in the
    // loops, straightened by it: the trunk back 15°, the neck 20°, the head kept level)
    if (moving && this.set.sprint && this.P.clips[this.set.sprint]) {
      const w = clamp(this.mv.g - (this.groups().length - 2), [0, 1]);
      if (w > 1e-3) this.sprintTall(s, this.P.clips[this.set.sprint], w);
      if (w > 1e-3)
        for (const [j, x] of SPRINT_UPRIGHT) {
          const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
          r.multiply(_q.setFromEuler(_e.set(x * w, 0, 0, "XYZ")));
          eulerOf(r, _e);
          s.pose[j] = [_e.x, _e.y, _e.z];
        }
      if (w > 1e-3) sprintArms(s.pose, w);
      // (round 14, the user's: sprinting, the hands closed — what she holds closes them on itself after, in the view)
      if (w > 1e-3)
        for (const [j, x] of Object.entries(SPRINT_FISTS) as [JointName, [number, number, number]][]) {
          const a = s.pose[j] ?? [0, 0, 0];
          s.pose[j] = [a[0] + (x[0] - a[0]) * w, a[1] + (x[1] - a[1]) * w, a[2] + (x[2] - a[2]) * w];
        }
    }
    // (round 12: Mixamo's hard stop bends 30° over its braking — its crouch — where a runner braking braces upright:
    // the trunk's bend past its own standing end kept to STOP_BEND_KEEP, the head nearly where it was)
    if (this.state === "stop" && q.c.id.startsWith("stoprunmx")) this.braceStop(s.pose, q.c, q.t);
    // (what the next hand-over blends from: the clips' own pose with its offset and what's tied to the state — a turn's
    // or a crouch's arms, a stride stretched — but not the springs that run on across states, the lean and the head's
    // lift: carried into a blend's offset as well as laid on again after, they doubled at every hand-over)
    this.outPrev = this.out;
    this.out = {
      ...s,
      pose: { ...s.pose },
      lift: [...s.lift] as [number, number, number],
      feet: s.feet ? [...s.feet] : null,
    };
    // (round 16: laid on after what the next hand-over blends from, as the springs are — in it, they were laid on
    // twice through every blend: crouched, walk to stand, the spine jerked 0.13 rad)
    // (round 15, the user's "the shirt's hem shakes": Mixamo's stands hang the arms tight to the flanks — its body's
    // slimmer than ours — and the live cloth's arm capsules sat inside the shirt's sides, pushing them out each frame
    // (the flanks 40–50 mm/frame² against 1 at its middle). A player's stand and what's done standing: the arms a
    // little out, as our own stands carry them; eased with them)
    const mx = this.set.smart && (this.state === "idle" || this.state === "fidget") && /^mxidle/.test(q.c.id) ? 1 : 0;
    this.armsOut += (mx - this.armsOut) * (1 - Math.exp(-dt / 0.2));
    if (this.armsOut > 1e-3)
      for (const [j, z] of [
        ["shoulderL", ARMS_OUT],
        ["shoulderR", -ARMS_OUT],
      ] as const) {
        const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
        r.premultiply(_q.setFromAxisAngle(_v.set(0, 0, 1), z * this.armsOut));
        eulerOf(r, _e);
        s.pose[j] = [_e.x, _e.y, _e.z];
      }
    // (round 11: levelled after the sprint's own posture — its neck and head pitched about a rolled neck leant aside)
    // (eased in and out with moving: switched at once, every start and stop popped)
    this.rollW += ((moving ? 1 : 0) - this.rollW) * (1 - Math.exp(-dt / ROLL_EASE));
    if (this.rollW > 1e-3) this.levelRolls(s.pose, dt, this.rollW);
    else this.rolls = null;
    {
      // (with the crouch as it comes: lifted while still upright she looked at the ceiling)
      // (round 17: none through Mixamo's up, its own head already up off the squat — kept on it, she looked at the
      // ceiling rising)
      const want = this.state === "shift" ? 0 : this.crouched ? 1 : 0;
      this.headUp += (want - this.headUp) * (1 - Math.exp(-dt / 0.25));
      if (this.headUp > 1e-3) {
        for (const [j, a] of CROUCH_HEAD) {
          const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
          r.multiply(_q.setFromEuler(_e.set(a * this.headUp, 0, 0, "XYZ")));
          eulerOf(r, _e);
          s.pose[j] = [_e.x, _e.y, _e.z];
        }
      }
    }
    // ── (phase 7) wading: past her thighs the arms come up and out over the water (on top of their swing, which the
    // water damps), the trunk leant into it; eased in and out as the depth changes
    {
      const d = this.state === "flow" ? 0 : (input.wade ?? 0);
      const want = clamp((d - WADE_FROM) / (WADE_FULL - WADE_FROM), [0, 1]);
      this.wadeW += (want - this.wadeW) * (1 - Math.exp(-dt / 0.3));
      const w = this.wadeW * this.wadeW * (3 - 2 * this.wadeW);
      if (w > 1e-3) {
        for (const [j, x, z] of [
          ["shoulderL", -0.3, 0.6],
          ["shoulderR", -0.3, -0.6],
          ["elbowL", -0.45, 0],
          ["elbowR", -0.45, 0],
          ["wristL", 0, -0.25],
          ["wristR", 0, 0.25],
          ["spine", 0.12, 0],
          ["chest", 0.06, 0],
        ] as const) {
          const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
          r.multiply(_q.setFromEuler(_e.set(x * w, 0, z * w, "XYZ")));
          eulerOf(r, _e);
          s.pose[j] = [_e.x, _e.y, _e.z];
        }
      }
    }
    const leanWant = moving
      ? clamp(Math.atan((walkSpeed * (input.turn ?? 0)) / 9.81) * LEAN_K, [-LEAN_MAX, LEAN_MAX])
      : 0;
    // (a critically damped spring, half-life ~0.15 s: eased in and out, its speed never jumps — the hips with it)
    {
      const y = (4 * Math.LN2) / 0.15 / 2;
      const [x, v] = decay(this.lean - leanWant, this.leanV, y, dt);
      this.lean = leanWant + x;
      this.leanV = v;
    }
    // (a captured sprint leans as captured — the stretched run's lean laid on it hunched it further)
    const pitch = moving && !(this.set.sprint && this.P.clips[this.set.sprint]) ? m.sprint * SPRINT_LEAN : 0;
    if (Math.abs(this.lean) > 1e-4 || pitch > 1e-4) {
      const h = qOf(s.pose.hips ?? [0, 0, 0], _qb);
      h.premultiply(_q.setFromAxisAngle(_v.set(0, 0, 1), -this.lean));
      eulerOf(h, _e);
      s.pose.hips = [_e.x, _e.y, _e.z];
      s.lift[0] += HIP_Y * Math.sin(this.lean);
      for (const [j, roll, tip] of [
        ["spine", 0.1, 0.5],
        ["chest", 0.15, 0.5],
      ] as const) {
        const r = qOf(s.pose[j] ?? [0, 0, 0], _qb);
        r.multiply(_q.setFromEuler(_e.set(pitch * tip, 0, this.lean * roll, "XYZ")));
        eulerOf(r, _e);
        s.pose[j] = [_e.x, _e.y, _e.z];
      }
    }
    // ── (phase 10) the moods over her stand, and her own small ways over whatever she does on her feet
    if (this.state !== "down" && this.state !== "getup" && this.state !== "flow")
      this.personal(s, this.state === "idle" || this.state === "fidget" || this.state === "turn");
    // ── the root's motion: the clip's own over this update (where it leads), turned into her space at its start
    let move = { x: 0, z: 0, yaw: 0 };
    const leads =
      (!moving || this.braking) &&
      this.state !== "air" &&
      this.state !== "verb" &&
      this.state !== "flow" &&
      this.state !== "down";
    if (this.braking) {
      // (braking: the loop's own way, at the speed it's played)
      move = { x: Math.sin(this.mv.way) * walkSpeed * dt, z: Math.cos(this.mv.way) * walkSpeed * dt, yaw: 0 };
    } else if (leads && q.c === c && q.t > was) {
      const a = sampleRoot(this.P, c, was);
      const b = s.root;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const cy = Math.cos(-a.yaw);
      const sy = Math.sin(-a.yaw);
      move = { x: dx * cy + dz * sy, z: -dx * sy + dz * cy, yaw: b.yaw - a.yaw };
      // (a turn on the spot, a start that turns, a pivot: turned as far as was asked — its own turn warped)
      if (this.state === "turn" || this.state === "start" || this.state === "pivot") move.yaw *= this.warp;
      // (a start that can't turn: turned toward the way asked over its first second)
      if (this.state === "start" && this.startYaw) {
        const e = (u: number) => {
          const x = clamp(u / START_YAW_S, [0, 1]);
          return x * x * (3 - 2 * x);
        };
        move.yaw += this.startYaw * (e(q.t) - e(was));
      }
      // (phase 8: a stagger turned onto the push over its first steps, its way the push's, as far as the push was hard;
      // a get-up played quicker than captured moves as much quicker — its time's)
      if (this.state === "stagger") {
        const e = (u: number) => {
          const x = clamp(u / STAGGER_TURN, [0, 1]);
          return x * x * (3 - 2 * x);
        };
        move.yaw += this.stagger.yaw * (e(q.t) - e(was));
        const f = 1 + (this.stagger.k - 1) * Math.exp(-q.t / 0.6);
        // (her way the push's from the first step: the clip's own turned by what of the turn's still to come)
        const r = this.stagger.yaw * (1 - e(q.t));
        const cr = Math.cos(r);
        const sr = Math.sin(r);
        const mx = move.x * cr + move.z * sr;
        move.z = (-move.x * sr + move.z * cr) * f;
        move.x = mx * f;
      }
      // (a stop or pivot come into faster than its own: the speed carried, easing off)
      if (this.state === "stop" || this.state === "pivot" || this.state === "land") {
        // (round 10, the user's: "she stops but the animation goes on stepping" — the stop's way was eased to nothing
        // over 0.75 s while its steps went on, and cut to standing there: her legs stepped 0.45 s on the spot. Now the
        // body goes with its steps to the end, and she stands when the clip itself has come to rest)
        const f = 1 + (this.carry.k - 1) * Math.exp(-this.carry.age / this.carry.tau);
        move.x *= f;
        move.z *= f;
      }
      // (something done standing ends facing where it began: a look round's own leftover turn — CMU 77's ~40° —
      // taken back over it; the feet turn round under her as they stepped)
      if (this.state === "fidget" && !c.loop) {
        const net = c.root[(c.n - 1) * 3 + 2] - c.root[2];
        move.yaw -= (net * (q.t - was)) / c.dur;
      }
    }
    return {
      pose: s.pose,
      lift: s.lift,
      feet: s.feet,
      down: s.down,
      move,
      leads,
      state: this.state,
      walkSpeed: this.braking ? 0 : walkSpeed,
      walkWay: moving ? m.way : 0,
      bridge: this.bridged,
      tilt: this.state === "flow" && this.flowNow ? this.flowNow.tilt : undefined,
      hands: this.state === "flow" && this.flowNow ? this.flowNow.hands : undefined,
    };
  }

  debug(): GraphDebug {
    const mv = this.state === "move" || this.braking;
    const d = mv ? this.dominant() : this.p;
    const next = strikesAfter(d.c, d.t, 3)[0];
    let blend = 0;
    if (this.off) for (const x of this.off.j) blend = Math.max(blend, x.length());
    const clip =
      this.state === "down"
        ? "down"
        : this.state === "flow"
          ? `flow:${this.flowIn?.kind ?? "bridged"}`
          : mv
            ? this.mv.blend.map((b) => `${b.c.id}${b.w < 0.995 ? ` ${Math.round(b.w * 100)}%` : ""}`).join(" + ")
            : this.p.c.id;
    return {
      state: this.state,
      clip,
      t: d.t,
      blend: Math.min(1, blend / 0.5),
      next: next ? { foot: next[1] === 0 ? "L" : "R", in: next[0] } : null,
      rate: mv ? this.mv.rate * this.mv.k : 1,
    };
  }
}

/** (so the root's motion can be read as a step in the world) her-space motion turned by her heading (rad, three's
 *  rotation.y: + turns her left) into the scene's x and z. */
export function moveInScene(m: { x: number; z: number }, heading: number, out = _v): Vector3 {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  return out.set(m.x * c + m.z * s, 0, -m.x * s + m.z * c);
}

/** The feet held where they land, whatever the capsule does (F3c: walking, the capsule leads at its own steady
 *  speed while the captured step surges and eases ±10% — a planted foot would slide). Each foot's sole point the
 *  clip holds down (its ball, else its heel) is pinned in the scene when it comes down and kept there while the clip
 *  has it down; the ankle moved by what that takes (her space), let go smoothly as the foot lifts. In: the clip's
 *  ankles, the pose (for each foot's turn), which feet are down, the root in the scene. Out: the ankles to solve the
 *  legs to (`fitFeet`). */
export class FootPins {
  private pin: ({ kind: 1 | 2; x: number; z: number; yaw?: number } | null)[] = [null, null];
  private off = [
    [0, 0],
    [0, 0],
  ];
  /** (phase 15) where the root was last update: still, a held foot's pull eases away */
  private was: { x: number; z: number; yaw: number } | null = null;
  /** (round 10) how long the root's been still (s), and each foot's settling step under way */
  private stillFor = 0;
  private step: ({ t: number; from: [number, number] } | null)[] = [null, null];
  /** (round 10) a settling step taken since she last stood still: one, no more */
  private settled = false;
  /** (round 10) each held foot's offset last update (m): a pull asked smaller lets it go back gradually */
  private lastD = [0, 0];

  apply(
    pose: Pose,
    feet: number[],
    down: [number, number],
    root: { x: number; z: number; yaw: number },
    dt: number,
    pull = PIN_PULL,
  ): number[] {
    const out = [...feet];
    const c = Math.cos(root.yaw);
    const sn = Math.sin(root.yaw);
    // (phase 15: the root still — stopped, standing — what a held foot's pulled by eases away over about half a second:
    // the clip's own stance comes back, the foot sliding a few cm a second where nobody sees it)
    // (still: neither going nor turning — turning on the spot its feet are held as it pivots on them)
    const still =
      !!this.was &&
      Math.hypot(root.x - this.was.x, root.z - this.was.z) < 0.02 * dt &&
      Math.abs(Math.atan2(Math.sin(root.yaw - this.was.yaw), Math.cos(root.yaw - this.was.yaw))) < 0.05 * dt;
    this.was = { x: root.x, z: root.z, yaw: root.yaw };
    this.stillFor = still ? this.stillFor + dt : 0;
    if (!still) this.settled = false;
    for (const s of [0, 1] as const) {
      const d = down[s];
      const kind: 0 | 1 | 2 = d & 2 ? 2 : d & 1 ? 1 : 0;
      const o = this.off[s];
      if (kind) {
        // (round 10: standing — held as it came down — a planted foot keeps its turn too: blending into the idle its
        // clip's foot turned from the stop's toe-out to the idle's, the heel swinging 10 cm round the held ball)
        const pk = this.pin[s];
        if (pull >= PIN_HOLD && pk && pk.kind === kind) {
          footTurn(pose, s, _q);
          _v.set(0, 0, 1).applyQuaternion(_q);
          const yaw = root.yaw + Math.atan2(_v.x, _v.z);
          if (pk.yaw === undefined) pk.yaw = yaw;
          let dy = Math.atan2(Math.sin(pk.yaw - yaw), Math.cos(pk.yaw - yaw));
          const st = this.step[s];
          if (st) dy *= 1 - Math.min(1, st.t / SETTLE_T);
          if (Math.abs(dy) > 1e-4) turnFoot(pose, s, clamp(dy, [-0.6, 0.6]));
        } else if (pk) pk.yaw = undefined;
        // (the sole point in her space, as the clip has it, then where the offset puts it)
        footTurn(pose, s, _q);
        _v.copy(kind === 2 ? PIN_BALL : PIN_HEEL).applyQuaternion(_q);
        const px = feet[s * 3] + _v.x + o[0];
        const pz = feet[s * 3 + 2] + _v.z + o[1];
        const p = this.pin[s];
        if (!p || p.kind !== kind) {
          // (down now, or handed from heel to ball: pinned where it is — the offset carried on, no jump)
          this.pin[s] = { kind, x: root.x + px * c + pz * sn, z: root.z - px * sn + pz * c };
        } else {
          // (held: the pin back in her space, the offset what it takes)
          const wx = p.x - root.x;
          const wz = p.z - root.z;
          const hx = wx * c - wz * sn;
          const hz = wx * sn + wz * c;
          o[0] += hx - px;
          o[1] += hz - pz;
          // (round 10, the user's "she stops and the steps go on": standing, a foot held far from where her stance
          // has it isn't slid there — it steps: lifted, carried and set down over SETTLE_T, one foot at a time, once
          // she's been still a moment; a little way off it eases in unseen as before)
          const st = this.step[s];
          if (st && !still) this.step[s] = null;
          else if (st) {
            st.t += dt;
            const u = Math.min(1, st.t / SETTLE_T);
            const e = 1 - u * u * (3 - 2 * u);
            o[0] = st.from[0] * e;
            o[1] = st.from[1] * e;
            out[s * 3 + 1] += SETTLE_LIFT * Math.sin(Math.PI * u);
            if (u >= 1) {
              this.step[s] = null;
              if (this.pin[s]) this.pin[s]!.yaw = undefined;
            }
          } else if (
            still &&
            !this.settled &&
            this.stillFor > SETTLE_WAIT &&
            Math.hypot(o[0], o[1]) > SETTLE_MIN &&
            !this.step[1 - s] &&
            Math.hypot(o[0], o[1]) >= Math.hypot(this.off[1 - s][0], this.off[1 - s][1])
          ) {
            this.step[s] = { t: 0, from: [o[0], o[1]] };
            this.settled = true;
          } else if (still && this.stillFor > SETTLE_WAIT && !this.step[1 - s] && Math.hypot(o[0], o[1]) < PIN_TINY) {
            // (only a little off, once she's settled: eased in unseen — more than that she stands as she came down;
            // eased whatever its size, the hand-over into the idle slid both feet 0.7 m/s)
            const k = Math.exp(-dt / PIN_EASE);
            o[0] *= k;
            o[1] *= k;
          }
          // (phase 15: a capsule going quicker or turning harder than the clip's own feet — the world's, at plan 56's
          // pace — would drag a held foot metres out of line: held no further than `pull`, past it the foot slides
          // with her, its pin moved along)
          const d = Math.hypot(o[0], o[1]);
          // (round 10: held further than now asked — stood in her stance, then off — let back no quicker than PIN_BACK:
          // cut to the pull at once, the planted foot jumped up to 25 cm)
          const lim = Math.max(pull, Math.min(d, this.lastD[s] - PIN_BACK * dt));
          if (d > lim || still || this.step[s]) {
            if (d > lim) {
              o[0] *= lim / d;
              o[1] *= lim / d;
            }
            const qx = feet[s * 3] + _v.x + o[0];
            const qz = feet[s * 3 + 2] + _v.z + o[1];
            p.x = root.x + qx * c + qz * sn;
            p.z = root.z - qx * sn + qz * c;
          }
        }
        this.lastD[s] = Math.hypot(o[0], o[1]);
      } else {
        this.pin[s] = null;
        this.step[s] = null;
        // (let go in the air — only once the sole's off the floor: from 5 mm up, all of it by 2.5 cm, the offset
        // gone in about a fifth of a second — so a lifting toe never drags along the floor)
        footTurn(pose, s, _q);
        const lowY = Math.min(_v.copy(PIN_BALL).applyQuaternion(_q).y, _v.copy(PIN_HEEL).applyQuaternion(_q).y);
        const clear = feet[s * 3 + 1] + lowY - FLOOR_Y;
        const free = Math.max(0, Math.min(1, (clear - 0.005) / 0.02));
        const k = Math.exp((-dt / 0.08) * free);
        o[0] *= k;
        o[1] *= k;
        this.lastD[s] = Math.hypot(o[0], o[1]);
      }
      out[s * 3] += o[0];
      out[s * 3 + 2] += o[1];
    }
    return out;
  }
}

/** (phase 15) the furthest a pin holds a foot from where the clip has it (m) — a turn on the spot, warped to the angle
 *  asked, holds a planted foot up to ~18 cm from its clip's; going and stopping, the caller asks less (`pull`) — and
 *  how quickly the pull eases when she's still (s) */
const PIN_PULL = 0.2;
const PIN_EASE = 0.25;
/** (round 10) standing, a held foot further than this (m) from her stance's place steps there — over SETTLE_T (s),
 *  lifted SETTLE_LIFT (m) at its middle — once she's been still SETTLE_WAIT (s) */
const SETTLE_MIN = 0.18;
/** (round 10) a held foot this little off (m) eases in standing; one let back from a wider pull, at most this (m/s) */
const PIN_TINY = 0.04;
const PIN_BACK = 1.2;
/** (round 10) a pull this wide or wider is standing's: the planted foot's turn held as well as its place */
const PIN_HOLD = 0.5;
const SETTLE_T = 0.32;
const SETTLE_LIFT = 0.06;
const SETTLE_WAIT = 0.25;
// (tools/art/anim/retarget.py: the sole SOLE under the rig's foot; its ball and heel)
const PIN_BALL = new Vector3(0, -0.061 - 0.021, 0.114);
const PIN_HEEL = new Vector3(0, -0.061 - 0.021, -0.082);
/** (the floor in her space, before the body's raised onto its sole) */
const FLOOR_Y = -0.021;
const _fe = new Euler();
const _fj = new Quaternion();
/** (round 10) the foot turned `dy` (rad, about up, her space) at its ankle — the leg above as it was */
const _tp = new Quaternion();
const _ty = new Quaternion();
function turnFoot(pose: Pose, s: 0 | 1, dy: number) {
  const S = s === 0 ? "L" : "R";
  _tp.identity();
  for (const j of ["hips", `thigh${S}`, `knee${S}`] as const) {
    const e = pose[j as JointName] ?? [0, 0, 0];
    _tp.multiply(_fj.setFromEuler(_fe.set(e[0], e[1], e[2], "XYZ")));
  }
  const a = pose[`ankle${S}` as JointName] ?? [0, 0, 0];
  const local = _fj.setFromEuler(_fe.set(a[0], a[1], a[2], "XYZ"));
  // (parent⁻¹ · turn · parent · local)
  _ty.setFromAxisAngle(_vy, dy);
  const w = _tp.clone().invert().multiply(_ty).multiply(_tp).multiply(local);
  _fe.setFromQuaternion(w, "XYZ");
  pose[`ankle${S}` as JointName] = [_fe.x, _fe.y, _fe.z];
}
const _vy = new Vector3(0, 1, 0);
function footTurn(pose: Pose, s: 0 | 1, out: Quaternion): Quaternion {
  const S = s === 0 ? "L" : "R";
  out.identity();
  for (const j of ["hips", `thigh${S}`, `knee${S}`, `ankle${S}`] as const) {
    const e = pose[j as JointName] ?? [0, 0, 0];
    out.multiply(_fj.setFromEuler(_fe.set(e[0], e[1], e[2], "XYZ")));
  }
  return out;
}
