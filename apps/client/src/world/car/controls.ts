import type { Controls } from "@yutopia/shared/car";

// The car's controls (docs/plan/28-the-car.md, Controls): the keyboard and a
// gamepad read into the sim's Controls, plus the switches pressed this frame.
//
//              keys            pad
//   throttle   W ↑             RT
//   brake      S ↓             LT          (held at a stop: reverse)
//   steer      A D ← →         left stick
//   handbrake  Space           A / ✕
//   gears      E / Q           RB / LB     (the manual box)
//   horn       H               left stick press
//   lights     L               d-pad ↑     (off · low · high)
//   indicators , .  hazards /  d-pad ← → ↓
//   wipers     V               B / ○
//   radio      R               —
//   fill up    F               —           (stopped at a pump)
//   pull out   T               —           (stuck: to the nearest clear spot)
//   siren      G               —           (the police car's)
//   window     N               —           (my seat's own: down, up — plan 93 S5)
//   flash      U               —           (the lights flashed twice — plan 93 S10)
//   toot       Y               —           (the horn's two-tone tap)
//   camera     C  look back B  Y / △  right stick press
//   rear cam   P               —           (plan 168: a van's, a truck's, a lorry's, a bus's — its guide lines)
//   look round the mouse (dragged, or the view's mouse look) · the right stick (car/cars.ts)
//   forks      I up · K down   —           (plan 168: a forklift's, held — it has no diff to lock)
//   get out    X               X / □
//
// A phone has neither: the screen's own wheel and pedals (car/cars.ts) set `touch`.

export type Switch =
  | "rear"
  | "lights"
  | "left"
  | "right"
  | "hazard"
  | "wipers"
  | "radio"
  | "camera"
  | "exit"
  | "up"
  | "down"
  | "diff"
  | "range"
  | "fill"
  | "unstick"
  | "siren"
  | "window"
  | "flash"
  | "toot"
  // (plan 94 P10) the keys' slip again
  | "keys"
  // (plan 94 G6) its doors locked, or not, from the driver's seat
  | "lock";

const KEY_SWITCH: Record<string, Switch> = {
  KeyL: "lights",
  Comma: "left",
  Period: "right",
  Slash: "hazard",
  KeyV: "wipers",
  KeyR: "radio",
  KeyF: "fill",
  KeyT: "unstick",
  KeyG: "siren",
  KeyC: "camera",
  KeyP: "rear",
  KeyX: "exit",
  KeyE: "up",
  KeyQ: "down",
  KeyK: "diff",
  KeyJ: "range",
  KeyN: "window",
  KeyU: "flash",
  KeyY: "toot",
  F1: "keys",
  KeyO: "lock",
};
const PAD_SWITCH: [number, Switch][] = [
  [12, "lights"],
  [14, "left"],
  [15, "right"],
  [13, "hazard"],
  [1, "wipers"],
  [3, "camera"],
  [2, "exit"],
  [5, "up"],
  [4, "down"],
];

export class CarInput {
  private keys = new Set<string>();
  private pressed: Switch[] = [];
  private padPrev: boolean[] = [];
  /** the last thing used: the keys (smoothed in the sim) or a pad (analog) */
  pad = false;
  horn = false;
  lookBack = false;
  /** the screen's wheel and pedals (a phone): what's held now */
  touch = { on: false, up: 0, down: 0, steer: 0, hand: 0, horn: false };
  /** a button on the screen pressed */
  press(sw: Switch) {
    this.pressed.push(sw);
  }

  keyDown(code: string): boolean {
    const known = code in KEY_SWITCH || DRIVE_KEYS.has(code) || code === "KeyH" || code === "KeyB" || code === "KeyI";
    if (!known) return false;
    if (!this.keys.has(code) && KEY_SWITCH[code]) this.pressed.push(KEY_SWITCH[code]);
    this.keys.add(code);
    this.pad = false;
    return true;
  }
  keyUp(code: string) {
    this.keys.delete(code);
  }
  /** (plan 101) a key held now (a bike's Shift, Q, Z, E) */
  held(...codes: string[]): boolean {
    return codes.some((c) => this.keys.has(c));
  }
  /** (plan 168 phase 3) a forklift's mast: up (1), down (−1), held */
  mast(): number {
    return (this.keys.has("KeyI") ? 1 : 0) - (this.keys.has("KeyK") ? 1 : 0);
  }
  /** (plan 101) a pad's button held now */
  padHeld(pad: Gamepad | null, i: number): boolean {
    return (pad?.buttons[i]?.value ?? 0) > 0.5;
  }
  clear() {
    this.keys.clear();
    this.pressed = [];
    Object.assign(this.touch, { up: 0, down: 0, steer: 0, hand: 0, horn: false });
  }

  /** This frame's controls and the switches pressed since the last read. */
  read(pad: Gamepad | null): { c: Controls; switches: Switch[] } {
    const k = this.keys;
    const on = (...c: string[]) => c.some((x) => k.has(x));
    let up = on("KeyW", "ArrowUp") ? 1 : 0;
    let down = on("KeyS", "ArrowDown") ? 1 : 0;
    let steer = (on("KeyD", "ArrowRight") ? 1 : 0) - (on("KeyA", "ArrowLeft") ? 1 : 0);
    let hand = on("Space") ? 1 : 0;
    this.horn = on("KeyH");
    this.lookBack = on("KeyB");
    let digital = true;
    const switches = this.pressed;
    this.pressed = [];
    const tc = this.touch;
    if (tc.on) {
      up = Math.max(up, tc.up);
      down = Math.max(down, tc.down);
      hand = Math.max(hand, tc.hand);
      this.horn ||= tc.horn;
      // (the wheel's analog: dragged, as far as it's turned)
      if (tc.steer !== 0) {
        steer = tc.steer;
        digital = false;
      }
    }
    if (pad) {
      const b = (i: number) => pad.buttons[i]?.value ?? 0;
      // (plan 98 phase 12) the stick's dead zone round, not square — a diagonal rest doesn't steer — with an outer one
      // (a worn stick never quite reaches its edge); the triggers' own (one resting at 0.03 held a whisper of throttle
      // and beat the hold at a stop)
      const x = pad.axes[0] ?? 0;
      const y = pad.axes[1] ?? 0;
      const r = Math.hypot(x, y);
      const rk = r < 0.1 ? 0 : Math.min(1, (r - 0.1) / 0.85) / r;
      const sx = x * rk;
      const trig = (v: number) => (v < 0.06 ? 0 : Math.min(1, (v - 0.06) / 0.9));
      const used = b(7) > 0.05 || b(6) > 0.05 || Math.abs(sx) > 0 || b(0) > 0.5;
      if (used) this.pad = true;
      if (this.pad) {
        up = Math.max(up, trig(b(7)));
        down = Math.max(down, trig(b(6)));
        // (a little expo: fine near the middle)
        if (sx !== 0) steer = Math.sign(sx) * Math.abs(sx) ** 1.5;
        hand = Math.max(hand, b(0) > 0.5 ? 1 : 0);
        digital = false;
      }
      this.horn ||= b(10) > 0.5;
      this.lookBack ||= b(11) > 0.5;
      for (const [i, sw] of PAD_SWITCH) {
        const now = b(i) > 0.5;
        if (now && !this.padPrev[i]) switches.push(sw);
        this.padPrev[i] = now;
      }
    }
    return {
      c: {
        up,
        down,
        steer,
        hand,
        digital,
        shiftUp: switches.includes("up"),
        shiftDown: switches.includes("down"),
      },
      switches,
    };
  }

  /** A gamepad's rumble: the surface, a knock, the limiter. */
  rumble(pad: Gamepad | null, strong: number, weak: number, ms = 60) {
    const act = (
      pad as (Gamepad & { vibrationActuator?: { playEffect(t: string, p: object): Promise<unknown> } }) | null
    )?.vibrationActuator;
    if (!act || !this.pad || (strong < 0.02 && weak < 0.02)) return;
    void act
      .playEffect("dual-rumble", {
        duration: ms,
        strongMagnitude: Math.min(1, strong),
        weakMagnitude: Math.min(1, weak),
      })
      .catch(() => {});
  }
}
const DRIVE_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Space",
  // (plan 101: a bike's — stood on the pedals, the weight back and forward)
  "ShiftLeft",
  "ShiftRight",
  "KeyZ",
]);
