// Plan 137 phase 15 — a person in the world on the new runtime: their own movement set (from who they are: phase 10),
// the graph (phases 1–11), each foot held where it lands (FootPins), the ground under them (GroundFit, near), the legs
// solved to the clip's feet on their own body (near), the face (phase 13), and their steps heard as the clips put each
// foot down. What it's given is what the world knows of them — where they are, how fast they go and turn, crouched,
// in the air, a verb or a Flowmotion move, in the water — the capsule leading (the remote and the townsfolk; mine's
// root motion is the controller's to take: `move` when `leads`).
import type { PersonModel } from "../model";
import type { Pose } from "../rig";
import { Face, type FaceIn, type FaceOut } from "./face";
import type { FlowIn } from "./flow";
import { FootPins, type GraphIn, type GraphOut, LocoGraph, type Mood } from "./graph";
import { GroundFit, type GroundIn, type HandOn } from "./ground";
import { fitOnModel, type MocapPack } from "./mocap";

export { pinOnModel } from "./mocap";

import { personSet, type Traits } from "./people";
import { DUCK_S, STROKE, type WaterIn } from "./water";

export interface World137In {
  /** the speed asked for (m/s) and the capsule's own */
  speed: number;
  actual?: number;
  /** (mine) the way asked for off her facing (rad, + to her left): standing, she turns on the spot to it, or sets off
   *  turning; moving, past ~120° she pivots */
  want?: number;
  /** the way she goes off her facing (rad, + to her left), and her turn (rad/s, + to her left) */
  dir?: number;
  turn?: number;
  crouch?: boolean;
  /** (Shift held: the sprint's own loop) */
  sprint?: boolean;
  air?: GraphIn["air"];
  verb?: GraphIn["verb"];
  flow?: FlowIn | null;
  /** (plan 66) the swim's code (2 afloat, 3 under), a dive's progress, how fast, how deep the water over her feet */
  swim?: { code: number; dive?: number | null; fast: boolean; speed: number; pitch: number; sea: number } | null;
  wade?: number;
  mood?: Partial<Record<Mood, number>> | null;
  /** (round 15) just been in action (struck, aiming): 1 */
  action?: number;
  /** (round 15) something in her hands */
  hands?: boolean;
  /** (round 15) pushed into something: the body not going */
  blocked?: boolean;
  /** where she is in the scene (x, the floor's y as z) and her heading as three has it */
  root: { x: number; z: number; yaw: number };
  /** the ground under her (her space) and solid at her shoulders, near only; snow the feet sink in */
  ground?: GroundIn["at"] | null;
  solid?: GroundIn["solid"];
  deep?: number;
  /** her legs solved to the clip's feet on her own body (near: `RATE.legs`) */
  legs: boolean;
  face: FaceIn;
}
export interface World137Out {
  pose: Pose;
  lift: [number, number, number];
  hands: { L?: HandOn; R?: HandOn } | null;
  out: GraphOut;
  face: FaceOut;
  /** the feet put down this update (their steps heard) */
  steps: ("L" | "R")[];
}

/** (plan 66's swim, as the graph's water moves: one mode at a time, its stroke by the water covered) */
class Water137 {
  private t = 0;
  private ph = { breast: 0, crawl: 0, under: 0 };
  private was = 0;
  private duck = -1;
  update(dt: number, s: NonNullable<World137In["swim"]>): WaterIn | null {
    if (s.dive != null) {
      this.was = s.code;
      return { mode: "dive", t: Math.min(1, s.dive), sea: s.sea };
    }
    if (s.code < 2) {
      this.was = s.code;
      this.duck = -1;
      return null;
    }
    this.t += dt;
    const d = s.speed * dt;
    this.ph.breast += d / STROKE.breast.m;
    this.ph.crawl += d / STROKE.crawl.m;
    this.ph.under += d / STROKE.under.m;
    const under = s.code === 3;
    if (under && this.was === 2) this.duck = 0;
    else if (!under) this.duck = -1;
    else if (this.duck >= 0) this.duck += dt / DUCK_S;
    if (this.duck >= 1) this.duck = -1;
    this.was = s.code;
    if (this.duck >= 0) return { mode: "duck", t: this.duck, sea: s.sea };
    if (under) return { mode: "under", t: this.ph.under, pitch: s.pitch, sea: s.sea };
    if (s.speed < 0.3) return { mode: "tread", t: this.t, sea: s.sea };
    return s.fast
      ? { mode: "crawl", t: this.ph.crawl, sea: s.sea }
      : { mode: "breast", t: this.ph.breast, pitch: s.pitch, sea: s.sea };
  }
}

/** One person on the new runtime. */
export class World137 {
  readonly graph: LocoGraph;
  private pins = new FootPins();
  private ground = new GroundFit();
  private water = new Water137();
  readonly face: Face;
  readonly walkSpeed: number;
  readonly style: string;
  private wasDown: [number, number] = [0, 0];
  constructor(
    readonly P: MocapPack,
    traits: Traits,
  ) {
    const ps = personSet(P, traits);
    this.graph = new LocoGraph(P, ps.set, traits.seed);
    this.walkSpeed = ps.walkSpeed;
    this.style = ps.style;
    this.face = new Face(traits.seed);
  }

  /** What's shown when it isn't the graph's (sat, a ragdoll, a board): the graph blends back from it. */
  shown(pose: Pose, lift: [number, number, number]) {
    this.graph.shown(pose, lift, null);
  }

  step(dt: number, i0: World137In, model: PersonModel): World137Out {
    // (plan 138 F5c: a taller or shorter person — the root scaled — goes the world's metres in their own: speeds, the
    // ground and where they are divided by their scale; what the clips move them, times it — Person3D's root137)
    const k = model.scaleH || 1;
    const i: World137In =
      k === 1
        ? i0
        : {
            ...i0,
            speed: i0.speed / k,
            actual: i0.actual === undefined ? undefined : i0.actual / k,
            // (the water's top over her feet, m: her own over her scale)
            swim: i0.swim ? { ...i0.swim, speed: i0.swim.speed / k, sea: i0.swim.sea / k } : i0.swim,
            wade: i0.wade === undefined ? undefined : i0.wade / k,
            root: { x: i0.root.x / k, z: i0.root.z / k, yaw: i0.root.yaw },
            ground: i0.ground ? (x: number, z: number) => (i0.ground as GroundIn["at"])(x * k, z * k) / k : i0.ground,
            solid: i0.solid
              ? (x: number, z: number) => (i0.solid as NonNullable<GroundIn["solid"]>)(x * k, z * k)
              : i0.solid,
            deep: i0.deep === undefined ? undefined : i0.deep / k,
          };
    const swim = i.swim ? this.water.update(dt, i.swim) : null;
    const g: GraphIn = {
      speed: i.speed,
      actual: i.actual,
      face: i.want,
      dir: i.dir,
      turn: i.turn,
      crouch: i.crouch,
      sprint: i.sprint,
      air: i.air,
      verb: i.verb,
      flow: i.flow ?? null,
      swim: swim,
      wade: i.wade,
      mood: i.mood,
      action: i.action,
      hands: i.hands,
      blocked: i.blocked,
      quick: true,
    };
    const out = this.graph.update(dt, g);
    let pose = out.pose;
    let lift = out.lift;
    let hands: World137Out["hands"] = out.hands ?? null;
    if (out.feet) {
      // (a held foot pulled no more than 6 cm going and stopping — the capsule's pace isn't the clip's —; turning on
      // the spot or pivoting, as far as the turn's warp needs)
      // (round 10: standing, held where they came down — the idle's own stance is reached by a settling step, not
      // slid to: blending out of a stop the clip's feet moved 15–28 cm under her)
      const pull =
        out.state === "turn" || out.state === "pivot"
          ? 0.2
          : out.state === "idle" || out.state === "fidget"
            ? 0.5
            : 0.06;
      const feet = this.pins.apply(out.pose, out.feet, out.down, i.root, dt, pull);
      const at = i.ground ?? (() => 0);
      const gr = this.ground.apply(
        out.pose,
        out.lift,
        feet,
        out.down,
        {
          at,
          solid: i.ground ? i.solid : undefined,
          deep: i.deep ?? 0,
          airborne: !!i.air?.up || !!i.flow,
          speed: i.actual ?? i.speed,
        },
        dt,
      );
      lift = gr.lift;
      pose = i.legs ? fitOnModel(model, gr.pose, gr.lift, gr.feet, out.down, out.tilt ?? gr.tilt) : gr.pose;
      hands = out.hands ?? gr.hands;
    }
    // (a foot put down: its step)
    const steps: ("L" | "R")[] = [];
    for (const s of [0, 1] as const) {
      if (out.down[s] && !this.wasDown[s] && !i.air?.up && !swim) steps.push(s === 0 ? "L" : "R");
      this.wasDown[s] = out.down[s];
    }
    const face = this.face.update(dt, i.face);
    return { pose, lift, hands, out, face, steps };
  }
}

/** Who a person is, as the movement sets read it (phase 10): the avatar's gender, build and gait, and the face's age. */
export function traitsOf(avatar: { gender?: string; body?: string; gait?: string }, age: number, seed: number): Traits {
  return {
    gender: avatar.gender === "feminine" ? "feminine" : "masculine",
    build: avatar.body ?? "regular",
    age,
    persona: avatar.gait ?? "calm",
    seed,
  };
}
