// (plan 171 phases 1–2, F1a) Felling by where you cut: a swing is drawn and let go (its power by the draw), lands
// where the crosshair is on the trunk (a height, the side its feller stands at), and bites by how it lands — clean on
// the notch it's deepening, in time with the last ones, or glancing off bare bark. The first notch is the face cut;
// one cut opposite it is the back cut; the two set the line the tree comes down along. Pure: the server judges with
// it, the client draws from the same numbers (builder-math's copies are the page's).

/** A swing's draw (ms held before it's let go): under `min` a tap, past `max` no stronger. */
export const DRAW = { min: 400, max: 900 } as const;
/** How hard a swing lands for its draw: a tap 0.35, the least real swing 0.5, a full one 1.25. */
export function drawPower(ms: number): number {
  if (!(ms >= DRAW.min)) return 0.35;
  return 0.5 + 0.75 * Math.min(1, (ms - DRAW.min) / (DRAW.max - DRAW.min));
}
/** Where on a trunk a blow may land (m above its foot). */
export const CUT_H = { min: 0.25, max: 1.5 } as const;
/** A blow is on a notch within this of its side (rad) and its height (m); the back cut is one further round than
 *  `back` from the face (rad). */
export const NOTCH = { side: 0.6, h: 0.3, back: Math.PI - 0.7 } as const;
/** A glancing blow's share of a clean one's bite; a third clean blow in time bites this much more. */
export const GLANCE = 0.3;
export const RHYTHM = { every: 3, bonus: 1.25, min: 500, max: 1700 } as const;
/** The face cut sets the line from this deep; a back cut counts from this; a tree with both comes down this soon. */
export const FACE_SETS = 0.3;
export const BACK_COUNTS = 0.15;
export const HINGE_AT = 0.8;
/** A back cut carrying a tree whose face is shallower than this: it splits up the trunk and kicks (a barber chair). */
export const BARBER_FACE = 0.12;

/** A notch: the side its feller stood at (rad, the land's atan2(z, x) from the trunk), its height (m), how deep
 *  (the share of the tree's felling it's done). */
export interface Notch {
  side: number;
  h: number;
  k: number;
}
/** A tree under the axe. `clean`: the run of clean blows in time; `at`: the last blow's (ms). */
export interface Cut {
  face: Notch | null;
  back: Notch | null;
  clean: number;
  at: number;
}
/** (phase 2) The way a tree leans — its own, by its cell (rad): where it goes when the cuts don't set its line. */
export const leanOf = (ci: number, cj: number): number => ((((ci * 73856093) ^ (cj * 19349663)) >>> 0) % 6283) / 1000;
/** (phase 2) A tree stopped by another's crown before this share of its height hangs up in it — to be cut again. */
export const HUNG_UNDER = 0.6;
/** The blows that bring a hung tree the rest of the way down; a barber chair's kick (hp); "Timber!" heard this far. */
export const HUNG_BLOWS = 3;
export const BARBER_HURT = 25;
export const TIMBER_HEARD = 40;
export const newCut = (): Cut => ({ face: null, back: null, clean: 0, at: 0 });
export const cutDepth = (c: Cut): number => (c.face?.k ?? 0) + (c.back?.k ?? 0);
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export type BlowKind = "face" | "back" | "glance";
export interface Blow {
  kind: BlowKind;
  /** what it cut (the share of the felling) */
  bite: number;
  /** in time: the third of a run, the stronger one */
  rhythm: boolean;
  /** it's coming down */
  done: boolean;
}
/** A blow on a tree that takes `of` clean, ordinary swings: where (`side`, `h`), how hard (`power`), when. The cut
 *  is changed in place. */
export function blow(c: Cut, of: number, at: { side: number; h: number; power: number; now: number }): Blow {
  const h = Math.max(CUT_H.min, Math.min(CUT_H.max, at.h));
  let kind: BlowKind = "glance";
  let notch: Notch | null = null;
  if (!c.face) {
    c.face = { side: at.side, h, k: 0 };
    notch = c.face;
    kind = "face";
  } else {
    const d = Math.abs(turn(at.side - c.face.side));
    if (d <= NOTCH.side && Math.abs(h - c.face.h) <= NOTCH.h) {
      notch = c.face;
      kind = "face";
    } else if (d >= NOTCH.back) {
      if (!c.back) c.back = { side: at.side, h, k: 0 };
      if (Math.abs(h - c.back.h) <= NOTCH.h) {
        notch = c.back;
        kind = "back";
      }
    }
  }
  const gap = at.now - c.at;
  const timed = kind !== "glance" && c.clean > 0 && gap >= RHYTHM.min && gap <= RHYTHM.max;
  c.clean = kind === "glance" ? 0 : timed ? c.clean + 1 : 1;
  c.at = at.now;
  const rhythm = kind !== "glance" && c.clean % RHYTHM.every === 0;
  const bite = (at.power / Math.max(1, of)) * (kind === "glance" ? GLANCE : 1) * (rhythm ? RHYTHM.bonus : 1);
  // (a glance still bruises the nearest notch — a bad axe fells a tree in the end)
  const into = notch ?? c.face;
  into.k += bite;
  return { kind, bite, rhythm, done: comesDown(c) };
}
/** Cut through — or, with a back cut, down to the hinge. */
export function comesDown(c: Cut): boolean {
  const k = cutDepth(c);
  return k >= 1 - 1e-6 || (!!c.back && c.back.k >= BACK_COUNTS && k >= HINGE_AT - 1e-6);
}
/** Whether the cuts set the line: a face deep enough and a back cut opposite. */
export const lineSet = (c: Cut): boolean => !!c.face && c.face.k >= FACE_SETS && !!c.back && c.back.k >= BACK_COUNTS;
/** A back cut brought it down with next to no face: it barber-chairs — the butt kicks back at the feller. */
export const barberChair = (c: Cut): boolean => !!c.back && c.back.k >= BACK_COUNTS && (c.face?.k ?? 0) < BARBER_FACE;
/** Which way it comes down (rad): along the face (toward where its feller stood to cut it) when the cuts set the
 *  line — a hair off (`r`: −1…1); else where its own lean says (`lean`), a good way off. */
export function fallLine(c: Cut, lean: number, r: number): { yaw: number; set: boolean } {
  if (c.face && lineSet(c)) return { yaw: turn(c.face.side + r * 0.08), set: true };
  // (one-sided: it tends to the cut — the wood's gone there — but its lean has the say)
  const to = c.face ? turn(lean + turn(c.face.side - lean) * 0.35) : lean;
  return { yaw: turn(to + r * 0.5), set: false };
}

// ── (phase 3) the lying trunk: limbed, then bucked ──
/** Swings to clear a lying trunk's limbs; swings a cut to buck a log off it; a trunk left this long rots away (ms);
 *  how near its line a swing must be struck (m). */
export const LIMB_BLOWS = 3;
export const BUCK_BLOWS = 2;
export const TRUNK_ROTS = 30 * 60_000;
export const BUCK_REACH = 2.2;
/** A lying trunk's work: limbs still on (swings), blows into the cut being made, logs freed of `n`. */
export interface Trunk {
  limbs: number;
  blows: number;
  freed: number;
  n: number;
}
export const newTrunk = (n: number): Trunk => ({ limbs: n > 0 ? LIMB_BLOWS : 0, blows: 0, freed: 0, n });
/** One swing at a lying trunk: a cluster of limbs off, or a blow into the next cut — `log` when it frees one, `done`
 *  when that was the last. */
export function workTrunk(t: Trunk): "limb" | "cut" | "log" | "done" {
  if (t.freed >= t.n) return "done";
  if (t.limbs > 0) {
    t.limbs--;
    return "limb";
  }
  t.blows++;
  if (t.blows < BUCK_BLOWS) return "cut";
  t.blows = 0;
  t.freed++;
  return t.freed >= t.n ? "done" : "log";
}
/** How far (px, pz) is from a trunk lying from (x, z) along `yaw` for `len` m. */
export function trunkDist(x: number, z: number, yaw: number, len: number, px: number, pz: number): number {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const along = Math.max(0, Math.min(len, (px - x) * c + (pz - z) * s));
  return Math.hypot(px - x - c * along, pz - z - s * along);
}
/** A lying trunk as everyone's told of it. */
export interface TrunkSeen {
  cell: string;
  x: number;
  z: number;
  yaw: number;
  len: number;
  limbs: number;
  freed: number;
  n: number;
}

// ── (phase 4) logs on the land ──
/** A log rolls across its length where the land falls more than `starts` (rise over run) and stops where it's under
 *  `stops`, at something in its way, or after `far` m; a shove with a tool rolls it `shove` m first. */
export const ROLL = { starts: 0.16, stops: 0.08, far: 14, step: 0.5, shove: 1.5, reach: 2 } as const;
/** Where a log lying at (x, z) along `yaw` comes to rest: rolled downhill across its length while the land's steep
 *  enough. `ground`: the land's height; `hit`: whether a point's in its way. */
export function rollRest(
  x: number,
  z: number,
  yaw: number,
  ground: (x: number, z: number) => number,
  hit: (x: number, z: number) => boolean = () => false,
): { x: number; z: number; rolled: number } {
  // across its length: the two ways it may roll
  const ax = -Math.sin(yaw);
  const az = Math.cos(yaw);
  let rolled = 0;
  let going = false;
  while (rolled < ROLL.far) {
    const h = ground(x, z);
    const a = (h - ground(x + ax * ROLL.step, z + az * ROLL.step)) / ROLL.step;
    const b = (h - ground(x - ax * ROLL.step, z - az * ROLL.step)) / ROLL.step;
    const fall = Math.max(a, b);
    if (fall < (going ? ROLL.stops : ROLL.starts)) break;
    const s = a >= b ? 1 : -1;
    const nx = x + ax * ROLL.step * s;
    const nz = z + az * ROLL.step * s;
    if (hit(nx, nz)) break;
    x = nx;
    z = nz;
    rolled += ROLL.step;
    going = true;
  }
  return { x, z, rolled };
}
