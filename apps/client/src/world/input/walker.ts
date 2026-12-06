import { inArea, isCarryHeld, type JumpKind, type Point } from "@yutopia/shared";
import { rankOf } from "@yutopia/shared/jobs";
import {
  type Body,
  type FlowLook,
  type Footing,
  flowCode,
  flowLook,
  type Gait,
  KH_FEEL,
  MoveClock,
  type MoveEnv,
  type MoveInput,
  type MoveSpec,
  MV_WINDED,
  newBody,
  packMv,
  SPIN_LEN,
  STEP_DT,
  type StepEvents,
  speedOf,
  stepBody,
  type VerbKind,
  verbProgress,
  type WaterHere,
  yawToByte,
} from "@yutopia/shared/move";
import type { Place } from "@yutopia/shared/physics/place";
import {
  BREATH_AFTER,
  BREATH_FROM,
  BREATH_SLOW,
  CARGO,
  type CargoKind,
  carrySpeed,
  carryWeight,
} from "@yutopia/shared/transport";
import { FULL_VITALS, freshClock, spendRoll, stepVitals } from "@yutopia/shared/vitals";
import { lang } from "@/lib/i18n";
import { rooted } from "../builder-math";
import { agencyLets } from "../case-math";
import { anim137, root137, speeds137 } from "../chars/anim/switch";
import type { WorldController } from "../controller";
import { sackSlow } from "../crime-math";
import { lawKeys } from "../law-keys";
import type { SkateRide } from "../skate/ride";
import { hud, toast } from "../store";
import { strikeKeys } from "../strike/flag";
import { type Action, actionOf } from "./bindings";
import { afterFirstStep, camKeys, HeldOver, MoveControls, type Press } from "./controls";
import { PadState } from "./pad";
import { FAST_X, FLY_ACROSS, FLY_RISE, FLY_SPRINT, FLY_TOP, P_CLIP, P_FAST, P_FLY, P_UNHURT } from "./powers";
import { Targets } from "./targets";

// My body in the world (docs/plan/29-the-move.md, phase 2): the movement core
// run on its fixed step under the keys, the pad or a click-to-walk path, and
// handed to the controller drawn smoothly between steps — where I am, how
// high, which way I face, what happened (a jump, a landing). Put somewhere
// from outside (the server's snap, a floor change on the stairs, a ride), the
// body is put there too.

export interface WalkCtx {
  grid: Place;
  footing(x: number, y: number): Footing;
  /** something the grid doesn't know about in the way (a car on the move) */
  blocked?(x: number, y: number): boolean;
  /** where the camera faces on the floor (atan2): W, the stick's up, go that way */
  camYaw: number;
  /** first person: I face where the camera looks (S backs up, A / D step aside) */
  faceLook: boolean;
  /** a jump (or a verb, a crouch) may start (not seated, not busy at something) */
  canJump: boolean;
  /** aiming is possible (a 3D view) */
  canAim: boolean;
  /** the keys and the pad walk me (not while a console is being played on the pad) */
  usePad: boolean;
  /** a path to walk (click-to-walk), when the keys aren't moving me; walked off as I go */
  path: Point[] | null;
  /** where I am as far as everyone else knows (moved from outside: the body follows) */
  at: { x: number; y: number; z: number };
  /** the water here, the floor's coords (docs/plan/66-the-water.md: the Grounds' pond and river) */
  water?(x: number, y: number): WaterHere | null;
  /** where the camera looks up (+) or down, rad: swimming under, it steers */
  camPitch?: number;
  /** the water's warmth now, °C (shared weather.ts waterTempAt): its cold in it */
  waterTemp?: number;
}

export interface WalkOut {
  x: number;
  y: number;
  z: number;
  /** the feet off whatever's under them, and rising (tiles / s) */
  up: boolean;
  vz: number;
  yaw: number;
  speed: number;
  gait: Gait;
  /** moved this frame */
  moved: boolean;
  /** the keys or the pad are moving me (a path gives way) */
  manual: boolean;
  /** a jump left the ground this frame (which), a landing (how hard) */
  jumped: JumpKind | null;
  /** …that jump was in the air (a second one), or the verb an air dash (sent as `air`) */
  air: boolean;
  landed: number | null;
  /** a verb started this frame (and the top it goes over), and the one under way (how far in) */
  started: { kind: VerbKind; h: number } | null;
  verb: { kind: VerbKind; t: number; h?: number; near?: number; far?: number; dist?: number } | null;
  /** a Flowmotion move under way, or a flow jump's spin (docs/plan/56-the-controls.md F); round a
   *  pole, the pole (the camera holds on it) */
  flow: FlowLook | null;
  /** …as it goes on the wire (Player.flow) */
  flowCode: number;
  pole: { x: number; y: number; r: number } | null;
  crouch: boolean;
  aim: boolean;
  presses: Set<Press>;
  /** Player.mv, Player.yaw */
  mv: number;
  yawByte: number;
  /** in the water (plan 66): 0 out of it, 1 wading, 2 afloat, 3 under; and into it this frame, how hard */
  swim: number;
  splash: number | null;
  /** on a board (plan 103): its code for the wire (shared skateCode; 0 on foot), the ground's normal under it */
  sk: number;
  skN: [number, number, number] | null;
}

// the body after Kingdom Hearts 3 (docs/plan/56-the-controls.md B: signed off in /dev/move)
// (plan 58: the KH body with weight — ~0.2 s to a run, ~0.25 s to a stop, arcs on the run; decided
// 9, "not visual-only" — signed off with the animations, the world's since the switch)
// (plan 137 F4c: the walk and the run at the captured people's own speeds — CMU 104's walk 1.1–1.5, its run 3.6 — the
// sprint kept fast; crouched, the captured crouch walk's own — only where asked: the world keeps plan 56's, decided
// 2026-11-30, its vault and Flowmotion gated on them)
const SPEC: MoveSpec = speeds137() ? { ...KH_FEEL, walk: 1.3, jog: 3.6, crouch: 1.0 } : KH_FEEL;
/** (plan 137) a landing keeps this share of her speed along the ground (less the harder she came down) */
const LAND_KEEP = 0.45;
/** (plan 137) …and gets back to it over this long (s) */
const LAND_BACK = 0.35;
const AIM_BLADE = 0.45; // (shared beam.ts AIM_BLADE: a copy — this chunk doesn't carry beam.ts)
const AIR = 30; // s of air under the water (docs/plan/66-the-water.md, S3)

// an admin's powers (docs/plan/48-the-admin.md): fast, through walls, flying — the server holds
// them and takes the moves they allow; here they're only how I move
// (plan 151 phase 8) a heavy carry walks slower: the walk spec scaled by carrySpeed, memoized by the 5% step
const carrySpecs = new Map<number, MoveSpec>();
const sackSpecs = new Map<number, MoveSpec>();
let carriedSince = 0;
let stareSpec: MoveSpec | null = null;
function carrySpecOf(): MoveSpec | null {
  // (plan 172 phase 9: the Hollow's stare on me — no sprint while it holds)
  if (hud.get().caseStare > Date.now()) {
    stareSpec ??= { ...SPEC, sprint: SPEC.jog };
    return stareSpec;
  }
  const kind = hud.get().held?.kind;
  // (plan 170 phase 6) the loot sack: the sprint slower as it fills (to −15% full)
  if (kind === "sack") {
    // (plan 170 phase 15: a Safecracker's bigger sack, half the drag)
    const rk = rankOf(hud.get().jobs.find((j) => j.job === "criminal" && j.hired)?.xp ?? 0);
    const k = Math.round(sackSlow(hud.get().held?.at ?? 0, rk) * 80) / 80;
    if (k >= 1) return null;
    let s = sackSpecs.get(k);
    if (!s) sackSpecs.set(k, (s = { ...SPEC, sprint: SPEC.sprint * k }));
    return s;
  }
  if (!kind || !isCarryHeld(kind)) {
    carriedSince = 0;
    return null;
  }
  const run = hud.get().transport?.run;
  const trolley = kind === "trolley";
  const c = (trolley ? run?.cargo : kind.startsWith("load_") ? kind.slice(5) : null) as CargoKind | null;
  if (!c || !CARGO[c]) return null;
  const w = carryWeight(c, trolley ? (run?.hand ?? 1) : 1, trolley);
  // (plan 168 phase 4, F8a) out of breath: a heavy one carried long — slower still, till it's set down
  if (!carriedSince) carriedSince = performance.now();
  const winded = !trolley && w >= BREATH_FROM && performance.now() - carriedSince > BREATH_AFTER;
  if (winded !== hud.get().winded) hud.set({ winded });
  const k = Math.round(carrySpeed(w) * (winded ? BREATH_SLOW : 1) * 20) / 20;
  if (k >= 1) return null;
  let s = carrySpecs.get(k);
  if (!s) carrySpecs.set(k, (s = { ...SPEC, walk: SPEC.walk * k }));
  return s;
}
const FAST_SPEC: MoveSpec = {
  ...KH_FEEL,
  walk: KH_FEEL.walk * FAST_X,
  jog: KH_FEEL.jog * FAST_X,
  sprint: KH_FEEL.sprint * FAST_X,
  crouch: KH_FEEL.crouch * FAST_X,
  aim: KH_FEEL.aim * FAST_X,
};
// (plan 114, S-M1) in the Strike Park's match: CS's ground — the run by the gun in the hand, the walk and the
// crouch its shares (CS's 52 % and 34 %), no double jump or air dash, no parkour; (plan 116 feedback, the user's
// pick 2026-11-22) Shift sprints, 1.4× the run — it had been held to the run, only its animation changed
const strikeSpecs = new Map<number, MoveSpec>();
const STRIKE_SPRINT = 1.4;
function strikeSpec(run: number): MoveSpec {
  const had = strikeSpecs.get(run);
  if (had) return had;
  const s: MoveSpec = {
    ...KH_FEEL,
    walk: run * 0.52,
    jog: run,
    sprint: run * STRIKE_SPRINT,
    crouch: run * 0.34,
    aim: run * 0.52,
    airJumps: 0,
    airDash: undefined,
    flow: undefined,
    turn: 40,
    grip: 3,
  };
  strikeSpecs.set(run, s);
  return s;
}
/** Till Jolt's world is in (a second after the 3D view): nowhere to go — the body holds where it is,
 *  on the floor's height. */
function holdStill(place: Place): Place {
  const g = Object.create(place) as Place;
  g.fitsAt = () => false;
  g.clear = () => false;
  return g;
}
/** A flier's step: across at a jog's pace (×3 sprinting), up while the jump's held, down while
 *  sinking; never below the ground, nor through what's in the way (unless the grid lets it). */
function stepFly(b: Body, inp: MoveInput, env: MoveEnv, dt: number, sinking: boolean, fast: boolean): StepEvents {
  const k = fast ? FAST_X : 1;
  const speed = FLY_ACROSS * (inp.sprint ? FLY_SPRINT : 1) * k;
  const mag = Math.min(1, Math.hypot(inp.x, inp.y));
  const tx = mag > 1e-3 ? (inp.x / Math.hypot(inp.x, inp.y)) * mag * speed : 0;
  const ty = mag > 1e-3 ? (inp.y / Math.hypot(inp.x, inp.y)) * mag * speed : 0;
  const ease = Math.min(1, dt * 8);
  b.vx += (tx - b.vx) * ease;
  b.vy += (ty - b.vy) * ease;
  b.vz = ((inp.jump ? 1 : 0) - (sinking ? 1 : 0)) * FLY_RISE * k;
  b.t += dt;
  b.verb = null;
  b.takeoff = -1;
  b.rising = false;
  // (on Jolt: its character, no gravity — over the fence, the ceiling in the way)
  if (env.mover) {
    if (b.z + b.vz * dt > FLY_TOP) b.vz = Math.max(0, (FLY_TOP - b.z) / dt);
    env.mover.step(b, dt, 0, env.blocked, true);
    if (mag > 0.05) b.yaw = inp.faceLook ? inp.look : Math.atan2(b.vy, b.vx);
    b.gait = mag < 0.05 ? "still" : inp.sprint ? "sprint" : "jog";
    return {};
  }
  const g = env.grid;
  const nz = Math.min(FLY_TOP, b.z + b.vz * dt);
  const fits = (x: number, y: number, z: number) => g.fitsAt(x, y, z) && g.clear(b, { x, y }, undefined, z);
  let nx = b.x + b.vx * dt;
  let ny = b.y + b.vy * dt;
  // (into something: along it, one way or the other)
  if (!fits(nx, ny, nz)) {
    if (fits(nx, b.y, nz)) ny = b.y;
    else if (fits(b.x, ny, nz)) nx = b.x;
    else {
      nx = b.x;
      ny = b.y;
    }
  }
  const ground = g.groundAt(nx, ny, nz);
  b.x = nx;
  b.y = ny;
  b.z = Math.max(ground, nz);
  b.up = b.z > ground + 0.05;
  if (mag > 0.05) b.yaw = inp.faceLook ? inp.look : Math.atan2(b.vy, b.vx);
  b.gait = mag < 0.05 ? "still" : inp.sprint ? "sprint" : "jog";
  return {};
}

/** A click-to-walk path, step by step: towards its next point (one passed counts as reached:
 *  no turning back for it), easing into the last; walked off as it goes. */
function follow(b: Body, path: Point[], move: { x: number; y: number }) {
  while (path.length) {
    const wp = path[0];
    const dx = wp.x - b.x;
    const dy = wp.y - b.y;
    const d = Math.hypot(dx, dy);
    const last = path.length === 1;
    const behind = d < 0.4 && dx * b.vx + dy * b.vy < 0;
    if (d < (last ? 0.04 : 0.15) || (behind && (!last || d < 0.15))) path.shift();
    else break;
  }
  if (!path.length) {
    move.x = 0;
    move.y = 0;
    return;
  }
  const wp = path[0];
  const d = Math.hypot(wp.x - b.x, wp.y - b.y);
  const mag = path.length === 1 ? Math.max(0.2, Math.min(1, d / 0.6)) : 1;
  move.x = ((wp.x - b.x) / d) * mag;
  move.y = ((wp.y - b.y) / d) * mag;
}

/** What the dark's chunk (world/dark) is handed: it shows the stamina and claims a use press
 *  near something to search or pick up. */
export interface DarkHooks {
  /** the room it listens to: a rejoin (a world restart, the network) is another, and it's made again */
  readonly room: unknown;
  /** a use press (E is its own; this is the pad's X): taken (true) or left to the world */
  use(): boolean;
  /** first aid from the pockets (the pad's d-pad ↓) */
  aid(): void;
  /** the inventory opened or closed (I, the pad's Menu) */
  inventory(): void;
  /** (plan 87) the left hand's use: key 1, the pad's ↑ — the torch on or off, a first aid, a battery, a flare */
  hand(): void;
  /** (plan 87) a number key 1–5 before the dark's own keys listen: 0 the left hand, 1–4 the quick slots */
  slotKey(n: number): void;
  /** (plan 125 F4a) the new UI's keys 1–8: a kind of thing (1 the left hand … 8 nothing in hand) */
  kindKey(n: number): void;
  /** (plan 140) the second wheel's pack things: eaten, a first aid, the umbrella or a board to the left hand */
  wheelUse(what: "eat" | "aid" | "umbrella" | "board", id?: string): void;
  /** the inventory open: I stand still, and don't aim */
  frozen(): boolean;
  /** (plan 123) how many of an item I carry, the pockets, quick slots and hands all told */
  countOf(id: string): number;
  /** (plan 126) what's in my left hand (the food held out to an animal) */
  handId?(): string | undefined;
  /** (plan 88 act III) my move as Vortex has it: possessed — walked to him; the glitch — the other way round */
  steer(move: { x: number; y: number; sprint: boolean; aim: boolean; jump: boolean; jumpPressed: boolean }): void;
  /** the frame's pad presses, before the world has them: taken ones are deleted (Y while aiming
   *  is the next weapon, not the camera) */
  presses(p: Set<Press>, aiming: boolean): void;
  dispose(): void;
}

export class Walker {
  readonly controls = new MoveControls();
  // my stamina, run as the server runs it (shared/vitals.ts) so the sprint stops at once when
  // it's out; the server's word (Player.st) taken when they drift apart
  readonly vitals = { ...FULL_VITALS };
  readonly breath = freshClock();
  /** s of air left under the water (docs/plan/66-the-water.md, S3): AIR full, back fast up top */
  air = AIR;
  /** …as a share of it (the HUD's), and whether I'm under */
  get airK(): number {
    return this.air / AIR;
  }
  get under(): boolean {
    return !!this.body.swim?.under;
  }
  /** (plan 173) in the water at all — the phone goes away */
  swimming(): boolean {
    return !!this.body.swim;
  }
  /** out on the land (stamina drains), as of the last frame */
  outside = false;
  /** my torch focused: on, aiming, out on the land, battery left (docs/plan/30-the-dark.md D4) */
  focus = false;
  /** aiming (the right button, LT): as of the last frame */
  aiming = false;
  /** down (docs/plan/30-the-dark.md D7): a crawl, no sprint, no jump, no aim */
  down = false;
  /** knocked down (a pool ball): no moving, no aim, no jump till up */
  fell = false;
  private torchOn = false;
  /** an admin's powers on me (Player.powers), flying now (the power on, not switched off by a
   *  double-tap of the jump), sinking (C or Ctrl held), held still by an admin */
  powers = 0;
  flying = false;
  private sinking = false;
  private spaceAt = 0;
  heldStill = false;
  /** a gun in my hand, in 3D (world/dark/arms.ts says): aiming indoors too */
  armed = false;
  private dark: DarkHooks | null = null;
  /** (plan 123) how many of an item I carry (0 till the dark's chunk is in) */
  carried(id: string): number {
    return this.dark?.countOf(id) ?? 0;
  }
  /** (plan 126) what's in my left hand (undefined till the dark's chunk is in) */
  inHand(): string | undefined {
    return this.dark?.handId?.();
  }
  private steppedAt = 0;
  private onFoot = false;
  private darkLoading = false;
  private darkIdle = 0; // when the dark's chunk comes anyway, indoors too (performance.now; 0: not yet set)
  // the right button: aiming (the world says where it may: WalkCtx.canAim)
  // (the right button aims; the wheel's locks on: docs/plan/56-the-controls.md)
  // (building: the right button orbits the build camera, never aims — plan 124)
  private onDown = (e: PointerEvent) =>
    (e.button === 2 || e.button === 1) && !hud.get().build.on && this.controls.down(`Mouse${e.button}`);
  private onUp = (e: PointerEvent) => (e.button === 2 || e.button === 1) && this.controls.up(`Mouse${e.button}`);
  // the inventory's key (I): wherever I am — the dark's chunk loaded for it if it isn't yet
  private onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (
      e.repeat ||
      e.defaultPrevented ||
      el?.isContentEditable ||
      el?.tagName === "INPUT" ||
      el?.tagName === "TEXTAREA"
    )
      return;
    const action = actionOf(this.controls.b, e.code);
    if (action !== "inventory" && action !== "pets" && action !== "emotes") return;
    // (only on foot: not riding, driving, at an arcade — the walker steps only then)
    if (!this.stepping) return;
    e.preventDefault();
    // the pets' wheel, held (it chooses on the key's release: PetPanel's wheel)
    if (action === "pets") return hud.set({ panel: { kind: "pets", objectId: "wheel" } });
    // the emotes' wheel, held (EmoteWheel: on the key's release)
    if (action === "emotes") return hud.set({ panel: { kind: "emotes" } });
    this.inventory();
  };
  // flying (an admin's power): a double-tap of Space lands or takes off; C or Ctrl held sinks
  private onFlyKey = (e: KeyboardEvent) => {
    if (!(this.powers & P_FLY)) return;
    const el = e.target as HTMLElement | null;
    if (el?.isContentEditable || el?.tagName === "INPUT" || el?.tagName === "TEXTAREA") return;
    const down = e.type === "keydown";
    if (e.code === "KeyC" || e.code === "ControlLeft" || e.code === "ControlRight") this.sinking = down && this.flying;
    if (e.code === "Space" && down && !e.repeat) {
      const now = performance.now();
      if (now - this.spaceAt < 300) {
        this.flying = !this.flying;
        this.spaceAt = 0;
      } else this.spaceAt = now;
    }
  };
  /** What's in front of me I could act on (docs/plan/56-the-controls.md C). */
  readonly targets: Targets | null = null;
  /** An action held on the pad now (Use held: its menu). */
  padHeld(a: Action): boolean {
    const i = this.controls.b.pad[a];
    return i !== undefined && this.controls.pad.held(i);
  }
  // a menu open: the pad read on its own (the walker's is off it): up and down (the stick, the
  // d-pad) move the choice, A or Use does it, B closes it
  private menuPadState = new PadState();
  private menuStick = 0;
  private menuPadAt = 0;
  menuPad(): { step: number; pick: boolean; back: boolean } {
    const p = this.menuPadState;
    p.poll();
    // (just opened — by Use still held: what's down now isn't a press for it)
    const now = performance.now();
    const fresh = now - this.menuPadAt > 150;
    this.menuPadAt = now;
    if (fresh) {
      p.poll();
      this.menuStick = p.left.y < -0.6 ? -1 : p.left.y > 0.6 ? 1 : 0;
      return { step: 0, pick: false, back: false };
    }
    const y = p.left.y;
    const stick = y < -0.6 ? -1 : y > 0.6 ? 1 : 0;
    const step =
      stick && stick !== this.menuStick
        ? stick
        : p.pressed(12) || p.pressed(14)
          ? -1
          : p.pressed(13) || p.pressed(15)
            ? 1
            : 0;
    this.menuStick = stick;
    const use = this.controls.b.pad.use;
    return { step, pick: p.pressed(0) || (use !== undefined && p.pressed(use)), back: p.pressed(1) };
  }
  /** The camera's keys held (the arrows: docs/plan/56-the-controls.md phase 2), -1..1 each. */
  camKeys(): { x: number; y: number } {
    return camKeys(this.controls);
  }
  constructor(readonly ctl?: WorldController) {
    if (ctl) (this as { targets: Targets | null }).targets = new Targets(ctl.focusHost);
    window.addEventListener("pointerdown", this.onDown);
    window.addEventListener("pointerup", this.onUp);
    if (ctl) {
      window.addEventListener("keydown", this.onKey);
      window.addEventListener("keydown", this.onFlyKey);
      window.addEventListener("keyup", this.onFlyKey);
    }
  }
  dispose(): void {
    window.removeEventListener("pointerdown", this.onDown);
    window.removeEventListener("pointerup", this.onUp);
    window.removeEventListener("keydown", this.onKey);
    window.removeEventListener("keydown", this.onFlyKey);
    window.removeEventListener("keyup", this.onFlyKey);
    this.dark?.dispose();
    this.dark = null;
  }
  // the dark's chunk (its HUD, the loot, the pockets, the guns): the first time out on the land, or
  // asked for, or a few seconds in, when the page is idle (the office is armed too)
  private loadDark(then?: () => void): void {
    if (this.dark) {
      then?.();
      return;
    }
    if (this.darkLoading || !this.ctl) return;
    this.darkLoading = true;
    const ctl = this.ctl;
    void import("../dark").then((m) => {
      if (ctl.room) {
        this.dark = m.startDark(ctl, this);
        then?.();
      } else this.darkLoading = false;
    });
  }
  /** On foot just now (the walker stepped this frame or so: not riding, driving, at an arcade). */
  get stepping(): boolean {
    return this.onFoot && performance.now() - this.steppedAt < 250;
  }
  /** The inventory opened or closed (I, the pad's Menu). */
  inventory(): void {
    this.loadDark(() => this.dark?.inventory());
  }
  /** (plan 87) The left hand (the pad's ↑; key 1): the dark's chunk loaded for it if it isn't yet — the torch works
   *  anywhere, indoors from the start. */
  hand(): void {
    if (this.stepping) this.loadDark(() => this.dark?.hand());
  }
  /** (plan 87) A number key 1–5 before the dark's chunk listens (it's loaded for it): 0 the left hand, 1–4 the quick
   *  slots — once it's in, its own listener takes them. */
  kindKey(n: number): void {
    if (this.stepping) this.loadDark(() => this.dark?.kindKey(n));
  }
  wheelUse(what: "eat" | "aid" | "umbrella" | "board", id?: string): void {
    if (this.stepping) this.loadDark(() => this.dark?.wheelUse(what, id));
  }
  slotKey(n: number): void {
    if (this.stepping) this.loadDark(() => this.dark?.slotKey(n));
  }
  /** My 8-way facing (`me.yaw`, radians on 8 ways) and drawn angle (returned) after a frame. First person (`view`): I face where I look — turned some other
   *  way (a seat, someone high-fiving me) the view turns there — flipping 8-way only a
   *  little past a boundary (no flutter on it, no message spam). Else, turned some other
   *  way while standing, I face it in 3D too. */
  face(
    me: { yaw: number },
    view: { yaw: number; lookYaw?: number } | null,
    moved: boolean,
    lookYaw: number, // (NaN: none)
    angle: number,
    face8: (dx: number, dy: number, was?: number) => number, // (the page's: importing it here splits the page's chunks)
  ): number {
    if (view) {
      if (me.yaw !== lookYaw && !Number.isNaN(lookYaw)) view.yaw = me.yaw;
      const f8 = face8(Math.cos(view.yaw), Math.sin(view.yaw), me.yaw);
      if (f8 !== me.yaw) {
        let off = view.yaw - me.yaw;
        off = Math.atan2(Math.sin(off), Math.cos(off));
        if (Math.abs(off) > Math.PI / 8 + 0.1 || Number.isNaN(lookYaw)) me.yaw = f8;
      }
      // (aiming: as the body stands — turned onto the crosshair, bladed: shared beam.ts AIM_BLADE)
      return this.aiming ? (view.lookYaw ?? view.yaw) + AIM_BLADE : view.yaw;
    }
    if (!moved && face8(Math.cos(angle), Math.sin(angle), me.yaw) !== me.yaw) return me.yaw;
    return angle;
  }

  /** (plan 62) Turned to face `yaw` at once (sat down: the seat's way, not the way I walked onto it). */
  faceYaw(yaw: number): void {
    this.body.yaw = yaw;
    this.prev.yaw = yaw;
  }

  /** (plan 137) what the stick asks of my body now: the speed for its gait (m/s) and the way off my facing (rad, +
   *  to my left) — the new runtime's graph starts, turns and pivots from it */
  want137: { speed: number; face: number } = { speed: 0, face: 0 };
  /** (plan 137) a landing being taken: her speed at touchdown, the share kept, how long since (s) */
  private landing: { v: number; k: number; t: number } | null = null;
  /** (plan 137) when my stick last pushed me (ms): a stop's root motion only after my own */
  private stickAt = Number.NEGATIVE_INFINITY;
  /** where my body is (the floor's coords, feet height) */
  where(): { x: number; y: number; z: number } {
    return { x: this.last.x, y: this.last.y, z: this.last.z };
  }
  /** s from a jump's press to its take-off */
  readonly takeoff = SPEC.takeoff;
  /** (plan 58 5d) down on the ragdoll (the view's: my person's), held still till I'm up */
  limp = false;
  /** my board (plan 103: skate/ride.ts), once one's been in hand */
  skate: SkateRide | null = null;
  /** (plan 126) on a horse: its gaits for mine (walk, trot as the jog, gallop as the sprint) */
  ride: MoveSpec | null = null;
  private body: Body = newBody(0, 0);
  /** (plan 103) the body itself, for the board's ride (skate/ride.ts) */
  get stepBody(): Body {
    return this.body;
  }
  /** (plan 58 5d) Down on the ragdoll: moved with it across the ground (its hips' drift) — the body
   *  gets up where it lies, the camera on it. */
  driftBy(dx: number, dy: number): void {
    this.body.x += dx;
    this.body.y += dy;
  }
  /** (plan 99 F5a) Held somewhere from outside (climbing out of a car): standing, its speed gone — it walks on
   *  from rest, not with what it had walking to the door. */
  still(): void {
    const b = this.body;
    b.vx = 0;
    b.vy = 0;
    b.vz = 0;
    b.up = false;
    b.verb = null;
    b.takeoff = -1;
    this.prev = { ...b };
    // (its clock too: the first frame let go isn't a quarter second's walk at once)
    this.wall = 0;
  }
  private prev: Body = newBody(0, 0);
  private clock = new MoveClock();
  private heldOver = new HeldOver();
  // s into a flow jump's spin, or none
  private spinT: number | null = null;
  private last = { x: Number.NaN, y: Number.NaN, z: Number.NaN };
  private wall = 0; // the clock when the last frame was (ms)

  frame(dt: number, c: WalkCtx): WalkOut {
    // (the time that really passed — up to a quarter second — not the frame's capped step:
    // slow frames mustn't walk me in slow motion)
    const now = performance.now();
    if (this.wall > 0) dt = Math.min(0.25, Math.max(0, (now - this.wall) / 1000));
    this.wall = now;
    // put somewhere from outside: the body there (far: a teleport, its speed gone)
    const b0 = this.body;
    // (written so the first frame, from nowhere — NaN — counts as moved too)
    if (
      !(Math.abs(c.at.x - this.last.x) <= 1e-4) ||
      !(Math.abs(c.at.y - this.last.y) <= 1e-4) ||
      !(Math.abs(c.at.z - this.last.z) <= 1e-4)
    ) {
      const far = !(Math.hypot(c.at.x - b0.x, c.at.y - b0.y) < 1.5);
      b0.x = c.at.x;
      b0.y = c.at.y;
      b0.z = c.at.z;
      if (far) {
        b0.vx = 0;
        b0.vy = 0;
        b0.vz = 0;
        b0.up = false;
        b0.verb = null;
        b0.takeoff = -1;
      }
      this.prev = { ...b0 };
    }

    this.steppedAt = performance.now();
    this.onFoot = c.usePad;
    const crouched = this.controls.crouched;
    strikeKeys.crouched = crouched;
    const { move, presses } = this.controls.read(c.camYaw, c.camYaw, c.usePad);
    // the inventory open: standing still, no aim (the world doesn't stop), its own pad
    // (knocked down by a pool ball: where they fell till they're up — shared/pool-throw.ts KNOCK)
    // (held still by an admin, too: docs/plan/48-the-admin.md)
    // (down on the ragdoll from a fall, till I'm up: plan 58 5d)
    // (…and out of the Strike Park's round — dead, lying where I fell: the user's feedback, 2026-11-23)
    // (…and while building: the body stands idle where it was, the keys are the build camera's — plan 124)
    // (…and hammering a piece: rooted while the blows come — plan 154 F3a)
    const frozen =
      !!this.dark?.frozen() ||
      this.fell ||
      this.heldStill ||
      this.limp ||
      strikeKeys.dead ||
      hud.get().build.on ||
      performance.now() < rooted.until;
    if (frozen) {
      move.x = 0;
      move.y = 0;
      move.sprint = false;
      move.aim = false;
      move.jump = false;
      move.jumpPressed = false;
      move.dodgePressed = false;
      move.crouchPressed = false;
      // (the pad's B closes it: not a crouch)
      this.controls.crouched = crouched;
      move.crouch = crouched;
      for (const p of [...presses]) if (p !== "inventory") presses.delete(p);
    }
    if (!frozen) this.dark?.steer(move);
    // (plan 145 F7a) a load in both hands, or a trolley: a walk — no run, no jump, no roll, no aim
    // (plan 168 phase 4, F8a: parcels in the arms may be run with, even jumped — and the stack's top one lost for it)
    const carried = hud.get().held?.kind;
    if (isCarryHeld(carried)) {
      move.aim = false;
      move.dodgePressed = false;
      if (carried !== "load_parcel") {
        move.walk = true;
        move.sprint = false;
        move.jump = false;
        move.jumpPressed = false;
      }
    }
    // (plan 146) cuffed or with my hands up: a walk — no run, jump, roll or aim; led behind an officer (or walked to a
    // car's back door): the law's stick, my own ignored
    if (lawKeys.slow || lawKeys.steer) {
      move.walk = true;
      move.sprint = false;
      move.aim = false;
      move.jump = false;
      move.jumpPressed = false;
      move.dodgePressed = false;
    }
    const lawStick = !frozen && lawKeys.steer ? lawKeys.steer(this.body) : null;
    if (lawStick) {
      move.x = lawStick.x;
      move.y = lawStick.y;
      move.walk = !lawStick.run;
    }
    // (plan 115 phase 85) planting or defusing in the Strike Park: down on a knee, still (CS's: a move stops it)
    if (strikeKeys.holding) {
      move.crouch = true;
      move.x = 0;
      move.y = 0;
      move.sprint = false;
      move.jump = false;
      move.jumpPressed = false;
    }
    const manual = Math.hypot(move.x, move.y) > 0.05;
    const path = manual || frozen ? null : c.path;
    move.faceLook = c.faceLook;
    if (!c.canJump) {
      move.jump = false;
      move.jumpPressed = false;
      move.crouch = false;
      move.crouchPressed = false;
      move.dodgePressed = false;
    }
    if (!c.canAim && !this.armed) move.aim = false;
    // (aiming, the body stands bladed, turned right of the look: shared beam.ts AIM_BLADE)
    move.look = c.camYaw + (move.aim ? AIM_BLADE : 0);
    // out of breath (docs/plan/30-the-dark.md D2): no sprint, no roll
    this.syncBreath();
    move.tired = this.breath.winded;
    if (this.breath.winded) move.dodgePressed = false;
    // down: a crawl (crouched, slow: the crouch's 1.6 at this tilt is 0.6 tiles / s)
    if (this.down) {
      const m = Math.hypot(move.x, move.y);
      if (m > 1e-3) {
        move.x = (move.x / m) * 0.225;
        move.y = (move.y / m) * 0.225;
      }
      move.crouch = true;
      move.sprint = false;
      move.aim = false;
      move.jump = false;
      move.jumpPressed = false;
      move.dodgePressed = false;
      move.crouchPressed = false;
    }
    // (run out, none until it's back to 25%: shared vitals.ts `drained`)
    this.focus = move.aim && this.torchOn && this.vitals.bat > 0 && !this.breath.drained;

    // (an admin's powers: through walls, fast, flying)
    const clip = (this.powers & P_CLIP) !== 0;
    const fast = (this.powers & P_FAST) !== 0;
    // my body on Jolt's world in 3D (docs/plan/50-the-volume.md C: its character moves me, through
    // my own locked doors) — till it's in, still
    const room = this.ctl?.room;
    const uid = room?.state.players.get(room.sessionId)?.uid ?? null;
    const phys = this.ctl?.tp?.body.physicsBody(uid, this.ctl.level, clip, this.flying) ?? null;
    // (a private space I may not go into: its edge stops me like a wall — nobody's put back)
    const shut = clip ? null : this.shutBy(uid);
    const blocked = clip ? undefined : shut ? (x: number, y: number) => !!c.blocked?.(x, y) || shut(x, y) : c.blocked;
    // (Flowmotion out on the Grounds only: indoors a lamp post outside would be in reach through
    // the wall — and not through walls, nor flying)
    const flow = phys && !clip && c.grid.onLand(this.body.x, this.body.y) ? phys.flow : undefined;
    // (the water: swum in — not flying, nor through walls)
    const water = clip ? undefined : c.water;
    const env: MoveEnv = phys
      ? { grid: phys.collider, mover: phys.mover, footing: c.footing, blocked, flow, water }
      : { grid: holdStill(c.grid), footing: c.footing, blocked, water };
    move.pitch = c.camPitch;
    // on a board (plan 103): its keys and the park near — the step is its own (skate/step.ts)
    const ride = this.body.skate ? this.skate : null;
    if (this.body.skate && !ride) this.body.skate = null;
    if (ride) {
      env.skate = ride.env();
      move.skate = ride.keys();
      move.jump = false;
      move.jumpPressed = false;
      move.crouch = false;
      move.crouchPressed = false;
      move.dodgePressed = false;
    }
    const flying = this.flying;
    if (flying) {
      move.crouch = false;
      move.crouchPressed = false;
      move.dodgePressed = false;
    }
    const events: StepEvents[] = [];
    let first = true;
    // (plan 137 F3c: where the frame began — a start, a stop, a pivot, a turn on the spot move me by the clip's own way)
    const at0 = { x: this.body.x, y: this.body.y, z: this.body.z, yaw: this.body.yaw };
    this.heldOver.add(move);
    const alpha = this.clock.advance(dt, () => {
      this.prev = { ...this.body };
      if (path?.length) follow(this.body, path, move);
      const ev = flying
        ? stepFly(this.body, move, env, STEP_DT, this.sinking, fast)
        : stepBody(
            this.body,
            move,
            env,
            fast
              ? FAST_SPEC
              : this.ride
                ? this.ride
                : strikeKeys.speed
                  ? strikeSpec(Math.round(strikeKeys.speed * (strikeKeys.carrying ? 0.6 : 1) * 100) / 100)
                  : (carrySpecOf() ?? SPEC),
          );
      events.push(ev);
      const out = c.grid.onLand(this.body.x, this.body.y);
      if (ev.verb === "roll") spendRoll(this.vitals, this.breath, out);
      // (the crouch press that slid isn't a crouch: out of the slide you're up)
      if (ev.verb === "slide") this.controls.stand();
      // (in the water to the chest, not iced over: its cold)
      const wat = water?.(this.body.x, this.body.y);
      const cold = wat && !wat.ice && this.body.z < wat.level - 0.8 ? (c.waterTemp ?? 10) : null;
      stepVitals(
        this.vitals,
        this.breath,
        {
          sprinting: this.body.gait === "sprint",
          outside: out,
          night: 0,
          storm: 0,
          warm: true,
          focus: this.focus,
          water: cold,
        },
        STEP_DT,
      );
      // the air under the water: 30 s (half at a crawl), back as fast again up top; run out, up
      // gasping (under ice, up on it) and spent — an admin unhurt never runs out
      const under = !!this.body.swim?.under;
      if (under && !(this.powers & P_UNHURT))
        this.air = Math.max(0, this.air - STEP_DT * (this.body.gait === "sprint" ? 2 : 1));
      else if (!under) this.air = Math.min(AIR, this.air + STEP_DT * 6);
      if (under && this.air <= 0 && this.body.swim) {
        this.body.swim.under = false;
        this.vitals.st = 0;
        this.breath.winded = true;
      }
      if (this.breath.winded) {
        move.tired = true;
        move.dodgePressed = false;
      }
      if (first) {
        afterFirstStep(move);
        first = false;
        // (a board's presses are the first step's)
        if (move.skate) {
          ride?.stepped();
          // (every press: J, K, L, Shift, X, the directions, Space's)
          const k = { ...move.skate } as unknown as Record<string, boolean>;
          for (const f of Object.keys(k)) if (f.endsWith("Pressed")) k[f] = false;
          move.skate = k as unknown as typeof move.skate;
        }
      }
    });
    if (ride || this.skate)
      this.skate?.after(
        events.flatMap((e) => (e.skate ? [e.skate] : [])),
        this.body,
        dt,
      );
    this.heldOver.after(move, !first);
    // (plan 137, the user's 2026-11-30: a landing with weight — the feet take it, the body checked by it: at touchdown
    // her speed along the ground down to under half (more the harder she came down), picked up again by the core's
    // own pace — the run's feet keep up with the ground under them. Plan 58's moves (`?anim=old`) as they were)
    {
      let hit = -1;
      for (const e of events) if (e.landed !== undefined) hit = Math.max(hit, e.landed);
      const b = this.body;
      if (hit >= 0 && anim137() && !b.up && !b.swim && !b.flow && !ride) {
        const k = Math.max(0.25, LAND_KEEP - 0.25 * hit);
        this.landing = { v: Math.hypot(b.vx, b.vy), k, t: 0 };
        b.vx *= k;
        b.vy *= k;
      } else if (this.landing) {
        // (picked up again over LAND_BACK, not at the core's own snap: what she had at touchdown its most, rising
        // from the dip — her feet take the landing a moment)
        const L = this.landing;
        L.t += dt;
        const u = Math.min(1, L.t / LAND_BACK);
        const most = L.v * (L.k + (1 - L.k) * u * u);
        const sp = Math.hypot(b.vx, b.vy);
        if (sp > most && sp > 1e-6 && !b.up) {
          b.vx *= most / sp;
          b.vy *= most / sp;
        }
        if (u >= 1 || b.up || b.swim || b.flow) this.landing = null;
      }
    }
    // (plan 137: what the stick asks is the graph's to start from — the speed for its gait, the way off my facing.
    // F3c's root motion — the clip's own way mine as it leads, through the mover, its turn mine — only where this
    // browser asks for it: the world's capsule leads, decided 2026-11-30)
    {
      const b = this.body;
      const push = Math.min(1, Math.hypot(move.x, move.y));
      const spec = this.ride ?? SPEC;
      const gait =
        b.gait === "walk" || b.gait === "sprint" || b.gait === "crouch" ? b.gait : move.crouch ? "crouch" : "jog";
      const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
      this.want137 = {
        speed: push * spec[gait],
        face:
          push > 0.05 && !move.faceLook && !b.flow && !b.verb && !b.up ? wrap(at0.yaw - Math.atan2(move.y, move.x)) : 0,
      };
      // (taken every frame, used only on my feet: none carried over a ride, a flight, a path walked for me — nor a stop
      // after one: only my own stick's, let go in the last 2 s)
      if (manual) this.stickAt = now;
      const R = this.ctl?.tp?.root137() ?? null;
      if (
        R?.leads &&
        now - this.stickAt < 2000 &&
        root137(R.state) &&
        !ride &&
        !flying &&
        !path &&
        !frozen &&
        !b.up &&
        !b.verb &&
        !b.flow &&
        !b.swim &&
        dt > 0
      ) {
        const h = Math.PI / 2 - at0.yaw;
        const mx = R.move.x * Math.cos(h) + R.move.z * Math.sin(h);
        const mz = -R.move.x * Math.sin(h) + R.move.z * Math.cos(h);
        b.x = at0.x;
        b.y = at0.y;
        b.z = at0.z;
        b.vx = mx / dt;
        b.vy = mz / dt;
        if (env.mover && (env.mover.ready?.(b.x, b.y) ?? true)) env.mover.step(b, dt, spec.stepUp, env.blocked);
        else {
          b.x += mx;
          b.y += mz;
        }
        b.yaw = at0.yaw - R.move.yaw;
        // (shown where the clip put it: the fixed steps' in-between — the body before them to it — showed a share of
        // the move that changed frame to frame, a judder)
        this.prev = { ...this.prev, x: b.x, y: b.y, z: b.z, yaw: b.yaw };
      }
    }
    // (in the water C dives and comes up: no crouch kept for when I'm out — plan 66)
    if (this.body.swim) this.controls.stand();
    const b = this.body;
    // first time out on the land: the dark's chunk (its HUD, the loot, the pockets); indoors, a
    // few seconds in, when the page has a moment
    this.outside = c.grid.onLand(b.x, b.y);
    // (rejoined — the world restarted, the line dropped — it's another room: the dark's chunk
    // listening to the old one would keep the pockets as they were, a gun that never empties)
    if (this.dark && this.ctl && this.dark.room !== this.ctl.room) {
      this.dark.dispose();
      this.dark = null;
      this.darkLoading = false;
      this.loadDark();
    }
    if (!this.darkIdle) this.darkIdle = now + 3000;
    if (this.outside) this.loadDark();
    else if (!this.dark && now >= this.darkIdle) {
      this.darkIdle = Number.POSITIVE_INFINITY;
      const go = () => this.loadDark();
      if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 5000 });
      else go();
    }
    if (presses.has("inventory")) this.inventory();
    // (plan 87: the pad's ↑ — the "torch" press — is the left hand's: the torch only from there)
    if (presses.has("torch")) this.hand();
    if (presses.has("use") && this.dark?.use()) presses.delete("use");
    if (presses.has("aid")) this.dark?.aid();
    this.aiming = move.aim;
    this.dark?.presses(presses, move.aim);
    // the pad's d-pad → and ←, held: the pets' wheel, the emotes' (they choose on its release)
    if (this.stepping && !hud.get().panel.kind) {
      if (presses.has("pets")) hud.set({ panel: { kind: "pets", objectId: "wheel:pad" } });
      else if (presses.has("emotes")) hud.set({ panel: { kind: "emotes", objectId: "pad" } });
    }
    const p = this.prev;
    const x = p.x + (b.x - p.x) * alpha;
    const y = p.y + (b.y - p.y) * alpha;
    const z = p.z + (b.z - p.z) * alpha;
    const dyaw = Math.atan2(Math.sin(b.yaw - p.yaw), Math.cos(b.yaw - p.yaw));
    const yaw = p.yaw + dyaw * alpha;
    const moved = Math.hypot(x - this.last.x, y - this.last.y) > 1e-4;
    this.last = { x, y, z };
    let jumped: JumpKind | null = null;
    let landed: number | null = null;
    let splash: number | null = null;
    let started: WalkOut["started"] = null;
    let air = false;
    for (const e of events) {
      if (e.jumped) jumped = e.jumped;
      if (e.airJump) air = true;
      // (the air dash: a verb on the wire, the body's own `airDash` here)
      if (e.airDash) {
        started = { kind: "adash", h: 0 };
        air = true;
      }
      if (e.landed !== undefined) landed = Math.max(landed ?? 0, e.landed);
      if (e.splash !== undefined) splash = Math.max(splash ?? 0, e.splash);
      // (Flowmotion: kicked off a wall, a flip in the air; a flow jump's spin — both from the air)
      if (e.flow === "kick") {
        jumped = "flip";
        air = true;
      }
      if (e.flowEnd === "jump") {
        this.spinT = 0;
        air = true;
      }
      // (a vault's or a mantle's top: a verb lasts longer than a frame, so it's still the body's)
      if (e.verb) started = { kind: e.verb, h: e.verb === "vault" || e.verb === "mantle" ? (b.verb?.h ?? 0) : 0 };
    }
    if (this.spinT !== null) {
      this.spinT += dt;
      if (!b.up || b.flow || b.verb || this.spinT > SPIN_LEN) this.spinT = null;
    }
    const f = b.flow;
    const look: FlowLook | null =
      this.spinT !== null ? { kind: "spin", t: this.spinT / SPIN_LEN, side: 1, speed: 0 } : flowLook(b, SPEC);
    return {
      x,
      y,
      z,
      up: b.up,
      vz: b.vz,
      yaw,
      speed: speedOf(b),
      gait: b.gait,
      moved,
      manual,
      jumped,
      air,
      landed,
      presses,
      started,
      // (getting over or onto something: what it's over, for the hands — plan 58 5b)
      verb: b.verb
        ? b.verb.kind === "vault" || b.verb.kind === "mantle"
          ? {
              kind: b.verb.kind,
              t: verbProgress(b.verb, SPEC),
              h: b.verb.h,
              near: b.verb.near,
              far: b.verb.far,
              dist: b.verb.dist,
            }
          : { kind: b.verb.kind, t: verbProgress(b.verb, SPEC) }
        : b.airDash && SPEC.airDash
          ? { kind: "adash", t: 1 - b.airDash / SPEC.airDash.len }
          : null,
      flow: look,
      flowCode: flowCode(look),
      pole: f?.kind === "swing" ? { x: f.cx, y: f.cy, r: f.r } : null,
      crouch: move.crouch,
      aim: move.aim,
      mv: packMv(b.gait, move.crouch, move.aim) | (this.breath.winded ? MV_WINDED : 0),
      yawByte: yawToByte(b.yaw),
      swim: b.swim
        ? b.swim.under
          ? 3
          : 2
        : (c.water?.(b.x, b.y)?.level ?? Number.NEGATIVE_INFINITY) > b.z + 0.15
          ? 1
          : 0,
      splash,
      sk: this.skate?.code(b) ?? 0,
      skN: b.skate ? b.skate.n : null,
    };
  }

  /** Moved by (dx, dy, dz) from outside on purpose (up or down the stairs into the next
   *  floor's frame): the body goes on as it was. */
  // A booth someone's talking in, or a room its owner locked, that I'm not let into (the server's
  // own rule: world-server WorldRoom.mayEnter): stepping into it, I'm stopped at its edge and knock
  // (once in 4 s). Null when there's none of either on my floor.
  private knockedAt = 0;
  private shutBy(uid: number | null): ((x: number, y: number) => boolean) | null {
    const room = this.ctl?.room;
    const map = this.ctl?.map;
    const st = room?.state;
    if (!room || !st || !map || uid === null) return null;
    // (plan 149 F5a: the HQ's floor — its agency rooms the detectives' on duty, an office its owner's, admins anywhere;
    // the server's mayEnter rule, shared cases.ts agencyLets)
    const lp = st.players.get(room.sessionId) as { area?: string; admin?: boolean; jobs?: string } | undefined;
    const who = { uid, admin: !!lp?.admin, jobs: String(lp?.jobs ?? "") };
    const agency = this.ctl?.level === this.ctl?.homeFloor() && map.areas.some((a) => !agencyLets(a, who));
    const closed = agency || map.areas.some((a) => a.kind === "booth" || st.locks.has(a.key));
    if (!closed) return null;
    const here = lp?.area ?? "";
    return (x, y) => {
      // (the floor's own room there: the one on top)
      let a: (typeof map.areas)[number] | null = null;
      for (const q of map.areas) if (inArea(q, x, y) && (!a || (q.priority ?? 0) > (a.priority ?? 0))) a = q;
      if (!a || a.key === here) return false;
      if (agency && !agencyLets(a, who)) {
        const now = performance.now();
        if (now - this.knockedAt > 4000) {
          this.knockedAt = now;
          toast(
            lang() === "pt" ? "Esta sala é dos detetives da agência." : "This room is the agency detectives'.",
            "warn",
          );
        }
        return true;
      }
      const locked = st.locks.has(a.key);
      if (a.kind !== "booth" && !locked) return false;
      if (a.kind === "booth" && a.ownerId === uid && !locked) return false;
      const key = a.key;
      let taken = false;
      st.players.forEach((q: { uid: number; area: string; bot: boolean }) => {
        if (q.uid !== uid && q.area === key && !q.bot) taken = true;
      });
      if (!taken || st.boothGuests.has(`${key}:${uid}`)) return false;
      const now = performance.now();
      if (now - this.knockedAt > 4000) {
        this.knockedAt = now;
        room.send("knock", { area: key });
      }
      return true;
    };
  }

  shift(dx: number, dy: number, dz: number): void {
    for (const o of [this.body, this.prev, this.last]) {
      o.x += dx;
      o.y += dy;
      o.z += dz;
    }
  }

  // the server's stamina (a byte) against mine: more than 10 apart, or out where I'm not, take its
  private syncBreath(): void {
    const room = this.ctl?.room;
    const me = room?.state.players.get(room.sessionId);
    this.torchOn = !!me?.torch;
    // (an admin's powers, and an admin holding me still)
    const pw = me?.admin ? (me?.powers ?? 0) : 0;
    if (pw & P_FLY && !(this.powers & P_FLY)) this.flying = true;
    if (!(pw & P_FLY)) {
      this.flying = false;
      this.sinking = false;
    }
    this.powers = pw;
    this.heldStill = (me?.frozenUntil ?? 0) > Date.now();
    this.down = (me?.downAt ?? 0) > 0;
    this.fell = (me?.fellAt ?? 0) > 0;
    const st = me?.st;
    if (typeof st !== "number") return;
    this.vitals.wm = me?.wm ?? 100; // (frozen: stamina comes back at half speed)
    if (Math.abs(st - this.vitals.st) > 10 || (st === 0 && !this.breath.winded && this.vitals.st > 0)) {
      this.vitals.st = st;
      if (st === 0) this.breath.winded = true;
    }
  }

  /** Everything let go (the window lost focus); the body stops where it is. */
  clear(): void {
    this.controls.clear();
  }
}
