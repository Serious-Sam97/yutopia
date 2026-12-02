// (plan 147 F6a) The lockpick, Skyrim's and Fallout's: the pick turned across the keyhole (0 one side, 1 the other),
// the lock turned while a key's held. Each pin has its sweet spot, a strip of the pick's turn: there the lock turns all
// the way and the pin sets (the next one's spot somewhere else); off it the lock turns less the further off, stops, and
// the pick strains — shaking — till it snaps. Out of picks: given up. Pure: the panel (components/hud/LockpickPanel.tsx)
// feeds it the pick, the key and the time, and draws it; the server's only told it's open (crime:pick).

export interface Lock {
  /** pins to set, set so far */
  pins: number;
  set: number;
  /** this pin's sweet spot (its middle, 0–1) and its width */
  sweet: number;
  width: number;
  /** the pick's place (0–1), the lock's turn (0–1: 1 sets the pin), the pick's strain (1 snaps it) */
  pick: number;
  turn: number;
  strain: number;
  /** picks left */
  picks: number;
  state: "picking" | "won" | "lost";
  rng: () => number;
}

/** how far off the sweet spot the lock still gives at all (0–1 of the pick's turn) */
export const FALLOFF = 0.28;
/** the lock's turn a second, held; its spring back, let go */
export const TURN_RATE = 1.5;
export const SPRING = 3;
/** the strain a second, held stuck; its ease, not */
export const STRAIN_RATE = 1.1;
export const STRAIN_EASE = 1.6;
export const PICKS = 3;

/** A seeded 0–1 (mulberry32): the same lock for the same seed. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const spot = (rng: () => number, width: number) => width / 2 + 0.04 + rng() * (1 - width - 0.08);

export function newLock(pins: number, width: number, rng: () => number = Math.random, picks = PICKS): Lock {
  const w = Math.max(0.02, Math.min(0.5, width));
  return {
    pins: Math.max(1, pins | 0),
    set: 0,
    sweet: spot(rng, w),
    width: w,
    pick: 0.5,
    turn: 0,
    strain: 0,
    picks,
    state: "picking",
    rng,
  };
}

/** How far the lock turns with the pick here (0–1): all the way in the sweet spot, less the further off. */
export function room(L: Pick<Lock, "pick" | "sweet" | "width">): number {
  const off = Math.abs(L.pick - L.sweet) - L.width / 2;
  return off <= 0 ? 1 : Math.max(0, 1 - off / FALLOFF);
}

export type LockEvent = "set" | "snap" | "won" | "lost" | null;

/** A step: the pick where it's put (0–1), the lock turned or not, `dt` seconds. What happened, if anything. */
export function stepLock(L: Lock, pick: number, turning: boolean, dt: number): LockEvent {
  if (L.state !== "picking") return null;
  const h = Math.max(0, Math.min(0.25, dt));
  // (the pick stays put while the lock's turned: Skyrim's)
  if (!turning || L.turn < 0.02) L.pick = Math.max(0, Math.min(1, pick));
  if (!turning) {
    L.turn = Math.max(0, L.turn - SPRING * h);
    L.strain = Math.max(0, L.strain - STRAIN_EASE * h);
    return null;
  }
  const r = room(L);
  const to = L.turn + TURN_RATE * h;
  if (to < r || r >= 1) {
    L.turn = Math.min(1, to);
    L.strain = Math.max(0, L.strain - STRAIN_EASE * h);
  } else {
    // stuck: as far as it goes, the pick straining
    L.turn = r;
    L.strain += STRAIN_RATE * h;
    if (L.strain >= 1) {
      L.picks--;
      L.strain = 0;
      L.turn = 0;
      if (L.picks <= 0) {
        L.state = "lost";
        return "lost";
      }
      return "snap";
    }
    return null;
  }
  if (L.turn >= 1) {
    L.set++;
    L.turn = 0;
    L.strain = 0;
    if (L.set >= L.pins) {
      L.state = "won";
      return "won";
    }
    L.sweet = spot(L.rng, L.width);
    return "set";
  }
  return null;
}
