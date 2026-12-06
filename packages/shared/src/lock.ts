// (docs/plan/170-criminal-in-depth.md, phase 7, F4a) A car door's lock, picked as a pin tumbler is: a tension key held
// (too light and what's set drops, too heavy and everything binds), a pick moved pin to pin and lifted. Only the binding
// pin sets — the others are springy —, in an order hashed by the car and the day; a security pin false-sets under plain
// tension (a deeper click, the plug a hair round, then nothing moves: ease the tension with the pick on it); a pin
// lifted too far over-sets (back down, start it again); a pick forced under heavy tension bends. The server's: the
// heights and the order (LockSecret) are never sent — the client's told only what the hand would feel (LockFeel).
// Pure; the server steps it (features/crime.ts), the panel draws what it's told (LockpickPanel.tsx).

export const LOCK = {
  /** a set of picks */
  picks: 5,
  /** the tension's bands (0–1): under `light` what's set drops; `light`…`ease` is eased (a security pin sets true
   *  here); up to `heavy` plain; over it everything binds */
  light: 0.22,
  ease: 0.4,
  heavy: 0.72,
  /** lifted this far past its height: over-set */
  over: 0.13,
  /** forced this high under heavy tension: the pick bends */
  bend: 0.9,
  /** under light tension a set pin drops every (ms) */
  dropEvery: 350,
  /** the slim jim (rank 3, old cars): this long feeling for the rod */
  slimRank: 3,
  slimMs: 2000,
  /** a window broken: the car's worth this much less */
  window: 0.15,
  /** the window's butt: this long */
  buttMs: 700,
} as const;

/** What the hand feels of a pin, of the lock. */
export type LockFeel =
  | "loose" // springy: not the binding pin
  | "bind" // stiff: the binding pin (or, under heavy tension or a false set, any)
  | "click" // set
  | "false" // a deeper click: the security pin's false set
  | "over" // pushed past: over-set
  | "drop" // a set pin fell (the tension too light)
  | "bent" // the pick bent
  | "open";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

const PINS: Record<string, number> = { pickup: 3, hatch: 4, sedan: 4, estate: 4, van: 5, offroad: 6 };
/** A car's lock by what it is: an old one a pin fewer and no security pin (and the slim jim's); a new one with five
 *  pins or more has a security pin and an alarm. Age by the car itself (two in five are old; pickups mostly). */
export function lockOf(kind: string, carId: string): { pins: number; security: boolean; old: boolean } {
  const old = hash(`age:${carId}`) < (kind === "pickup" ? 0.7 : kind === "offroad" ? 0.15 : 0.4);
  const base = PINS[kind] ?? 4;
  const pins = Math.max(3, Math.min(6, base - (old ? 1 : 0)));
  return { pins, security: !old && pins >= 5, old };
}

export interface LockSecret {
  /** each pin's height at the shear line (0–1 of the lift) */
  heights: number[];
  /** the binding order (pins' indices) */
  order: number[];
  /** the security pin (-1: none) */
  security: number;
}
/** The lock's answer for a seed (the server's own salt in it: the client can't work it out). */
export function lockSecret(seed: string, pins: number, security: boolean): LockSecret {
  const heights = Array.from({ length: pins }, (_, i) => 0.3 + hash(`h:${seed}:${i}`) * 0.4);
  const order = Array.from({ length: pins }, (_, i) => i).sort(
    (a, b) => hash(`o:${seed}:${a}`) - hash(`o:${seed}:${b}`),
  );
  // (the security pin never binds first: there's a pin set to drop when it's eased badly)
  const at = security ? order[1 + Math.floor(hash(`s:${seed}`) * (pins - 1))] : -1;
  return { heights, order, security: at };
}

export interface LockState {
  set: boolean[];
  over: boolean[];
  /** the set pins, in the order they were set (the last drops first) */
  stack: number[];
  /** the security pin at its false set */
  falseOn: boolean;
  /** the pin under the pick and how far it was lifted, last */
  pin: number;
  lift: number;
  /** what was last felt (told once, not every step) */
  felt: string;
  dropAt: number;
  open: boolean;
}
export const newLockState = (pins: number): LockState => ({
  set: Array.from({ length: pins }, () => false),
  over: Array.from({ length: pins }, () => false),
  stack: [],
  falseOn: false,
  pin: -1,
  lift: 0,
  felt: "",
  dropAt: 0,
  open: false,
});

export interface LockInput {
  pin: number;
  lift: number;
  tension: number;
}
const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

/** A step: where the pick is, how far it's lifted, the tension held — what's felt of it (nothing new: nothing). */
export function lockStep(S: LockState, K: LockSecret, inp: LockInput, now: number): LockFeel[] {
  if (S.open) return [];
  const n = K.heights.length;
  const pin = Math.max(0, Math.min(n - 1, Math.round(Number(inp.pin) || 0)));
  const lift = clamp01(inp.lift);
  const t = clamp01(inp.tension);
  const was = S.pin === pin ? S.lift : 0;
  S.pin = pin;
  S.lift = lift;
  const out: LockFeel[] = [];
  const feel = (f: LockFeel) => {
    const k = `${pin}:${f}`;
    if (S.felt !== k) out.push(f);
    S.felt = k;
  };
  // (back down: an over-set pin's ready to be started again; nothing's felt of a pick at rest)
  if (lift < 0.08) {
    S.over[pin] = false;
    S.felt = "";
  }
  // too light: what's set drops, the last first — the false set with them
  if (t < LOCK.light) {
    if ((S.stack.length || S.falseOn) && now - S.dropAt >= LOCK.dropEvery) {
      S.dropAt = now;
      if (S.falseOn) S.falseOn = false;
      else {
        const p = S.stack.pop();
        if (p !== undefined) S.set[p] = false;
      }
      out.push("drop");
    }
    if (lift >= 0.08) feel("loose");
    return out;
  }
  if (lift < 0.08) return out;
  // too heavy: everything binds — forced, the pick bends
  if (t > LOCK.heavy) {
    if (lift >= LOCK.bend && was < LOCK.bend) {
      S.felt = "";
      out.push("bent");
    } else feel("bind");
    return out;
  }
  const eased = t <= LOCK.ease;
  // a false set: nothing moves — but the security pin, the tension eased, lifted to its height
  if (S.falseOn) {
    if (pin === K.security && eased && lift >= K.heights[pin] - 0.05 && lift <= K.heights[pin] + LOCK.over) {
      S.falseOn = false;
      S.set[pin] = true;
      S.stack.push(pin);
      out.push("click");
      S.felt = `${pin}:click`;
    } else feel("bind");
  } else {
    const binding = K.order.find((p) => !S.set[p]);
    const h = K.heights[pin];
    if (S.set[pin]) {
      // (set: pushed on past its height, it over-sets — to be started again)
      if (S.stack.at(-1) === pin && lift > h + LOCK.over && was <= h + LOCK.over) {
        S.set[pin] = false;
        S.stack.pop();
        S.over[pin] = true;
        out.push("over");
        S.felt = `${pin}:over`;
      }
    } else if (pin !== binding || S.over[pin]) feel(S.over[pin] ? "bind" : "loose");
    else if (was < h && lift >= h) {
      if (pin === K.security && !eased) {
        S.falseOn = true;
        out.push("false");
        S.felt = `${pin}:false`;
      } else {
        S.set[pin] = true;
        S.stack.push(pin);
        out.push("click");
        S.felt = `${pin}:click`;
      }
    } else if (lift < h) feel("bind");
  }
  if (S.set.every(Boolean)) {
    S.open = true;
    out.push("open");
  }
  return out;
}
/** How far round the plug's gone (0–1 of its hair's turn): a little a set pin, a little more at a false set. */
export const plugTurn = (sets: number, pins: number, falseOn: boolean): number =>
  Math.min(1, sets / Math.max(1, pins) + (falseOn ? 0.5 / Math.max(1, pins) : 0));

// ── (phase 8) the wire ───────────────────────────────────────────────────────
/** Under the dash: four wires, a pair of them the ignition's (touched together: a dash lamp — any other pair, a
 *  spark); then the starter's wire tapped as the engine coughs — twice an old car, three times a new one, after its
 *  immobiliser's blink's waited out. A tap off the cough floods it. The pair's the server's. */
export const WIRE = {
  wires: 4,
  /** the coughs after the pair's found (ms on), old cars and new */
  old: [1100, 2300] as readonly number[],
  fresh: [1100, 2300, 3500] as readonly number[],
  /** a new car's immobiliser: blinking this long first */
  blink: 2500,
  /** a tap counts from this long before a cough to this long after (the hand's own lag in it) */
  early: 150,
  late: 650,
  flood: 4000,
  /** the snips (rank 3) under the bonnet: this long, and the alarm's dead */
  snipRank: 3,
  snipMs: 3000,
  snipReach: 4.5,
} as const;
export const SNIP_ACT = "crime-snip";
/** The ignition's pair for a seed (a < b). */
export function wirePair(seed: string): [number, number] {
  const a = Math.floor(hash(`wa:${seed}`) * WIRE.wires);
  const b = (a + 1 + Math.floor(hash(`wb:${seed}`) * (WIRE.wires - 1))) % WIRE.wires;
  return a < b ? [a, b] : [b, a];
}
/** Whether a tap `at` lands on the cough due at `due`. */
export const tapOn = (at: number, due: number): boolean => at >= due - WIRE.early && at <= due + WIRE.late;
