import { CRIMES, type CrimeKind, LAW, LEAD_AHEAD, LEAD_SIDE } from "@yutopia/shared/law";

// (plan 146) The law on my side, the sums: the station's spots (a copy — the page mustn't carry shared grounds.ts:
// law-math.test.ts checks it against STATION), Player.law's bits read, a crime's name, the stars as text, a clock, the
// way to walk led behind an officer, a free back seat.

/** shared grounds.ts STATION's spots (x, z on its floor; "inside": the station's ground storey) */
export const STATION_AT = {
  key: "station",
  door: { x: 526, z: -429.4 },
  desk: { x: 530.7, z: -432.4 },
  booking: { x: 521.3, z: -432.4 },
  locker: { x: 533.7, z: -443.8 },
  rack: { x: 529.2, z: -444.3 },
  cell: { x0: 517.2, z0: -445.8, x1: 520.6, z1: -442.4 },
} as const;
/** the locker's reach for the taser (the server's: 2.6 m) */
export const LOCKER_REACH = 2.4;
/** the door's reach to book someone brought in a car's back (the server's: 30 m) */
export const DOOR_BOOK = 28;

export interface LawBits {
  stars: number;
  hands: boolean;
  cuffed: boolean;
  tased: boolean;
  jailed: boolean;
  led: boolean;
}
/** Player.law's byte read (shared law.ts LAW) into `out` (no allocation per frame). */
export function lawBits(b: number, out: LawBits = blank()): LawBits {
  out.stars = b & LAW.stars;
  out.hands = (b & LAW.hands) !== 0;
  out.cuffed = (b & LAW.cuffed) !== 0;
  out.tased = (b & LAW.tased) !== 0;
  out.jailed = (b & LAW.jailed) !== 0;
  out.led = (b & LAW.led) !== 0;
  return out;
}
const blank = (): LawBits => ({ stars: 0, hands: false, cuffed: false, tased: false, jailed: false, led: false });

export const crimeName = (k: CrimeKind | string, pt: boolean): string =>
  k in CRIMES ? CRIMES[k as CrimeKind].name[pt ? 1 : 0] : String(k);

/** ★★☆☆☆ for 2 of 5 (`all`: the empty ones too) */
export const starsText = (n: number, all = false): string =>
  "★".repeat(Math.max(0, Math.min(5, n | 0))) + (all ? "☆".repeat(5 - Math.max(0, Math.min(5, n | 0))) : "");

/** 0:45 (ms left, never below 0) */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "2 min ago" / "há 2 min" */
export function ago(ms: number, pt: boolean): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const t = s < 60 ? `${s} s` : `${Math.round(s / 60)} min`;
  return pt ? `há ${t}` : `${t} ago`;
}

/** (plan 152 F2a) Where I walk led: a step ahead of the officer, a little to their right (their hand on my arm) —
 *  `yaw` the way they face (radians, x east, y south: atan2's). */
export function leadSpot(by: { x: number; y: number }, yaw: number, out = { x: 0, y: 0 }) {
  const fx = Math.cos(yaw);
  const fy = Math.sin(yaw);
  // (their right: the facing turned a quarter clockwise on the map — x east, y south)
  out.x = by.x + fx * LEAD_AHEAD - fy * LEAD_SIDE;
  out.y = by.y + fy * LEAD_AHEAD + fx * LEAD_SIDE;
  return out;
}

/** (plan 152) A word in both languages ("en\x1fpt", or one for both): mine. */
export const pick = (s: string, pt: boolean): string => {
  const [en, p] = s.split("\x1f");
  return pt ? (p ?? en) : en;
};
/** (plan 152 phase 4) The cell's gate: its gap along the cell's east side (x1) from z0 to z1 (the hinge at z1, the
 *  north end — shared fam/police.ts CELL_GATE in the layout's frame); when it was last opened (performance.now, 0:
 *  never) — world/law.ts sets it as someone's put in or let out, tp/cell3d.ts swings it */
export const CELL_GATE = { x: 520.6, z0: -444.635, z1: -443.685, openAt: 0 };

/** (plan 152) Who's behind whom: the spot `gap` behind someone facing `yaw` (the officer's while cuffing). */
export function behind(q: { x: number; y: number }, yaw: number, gap = 0.55, out = { x: 0, y: 0 }) {
  out.x = q.x - Math.cos(yaw) * gap;
  out.y = q.y - Math.sin(yaw) * gap;
  return out;
}

/** The stick for walking from `me` to `to` (the walker's move: the floor's way, 0..1): still within `stop`, eased in
 *  over the last metre; `run` once far behind. */
export function steerTo(
  me: { x: number; y: number },
  to: { x: number; y: number },
  stop: number,
  out = { x: 0, y: 0, run: false },
) {
  const dx = to.x - me.x;
  const dy = to.y - me.y;
  const d = Math.hypot(dx, dy);
  if (d <= stop) {
    out.x = 0;
    out.y = 0;
    out.run = false;
    return out;
  }
  const mag = Math.min(1, (d - stop) / 0.8 + 0.15);
  out.x = (dx / d) * mag;
  out.y = (dy / d) * mag;
  out.run = d > 4;
  return out;
}

/** A free back seat of a vehicle by its seats ("a|b|c|d": the session in each, "" free, "*" an NPC): the back's
 *  furthest free, else the front passenger's; -1 none. */
export function backSeat(seats: string): number {
  const s = seats.split("|");
  for (let i = s.length - 1; i >= 2; i--) if (!s[i]) return i;
  return s.length > 1 && !s[1] ? 1 : -1;
}
