import { CRIMES, type CrimeKind, LAW, LEAD_GAP } from "@yutopia/shared/law";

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

/** Where I walk led: LEAD_GAP behind the officer, on the line from them to me (I trail where they've been). */
export function leadSpot(me: { x: number; y: number }, by: { x: number; y: number }, out = { x: 0, y: 0 }) {
  const dx = me.x - by.x;
  const dy = me.y - by.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-3) {
    out.x = me.x;
    out.y = me.y;
    return out;
  }
  out.x = by.x + (dx / d) * LEAD_GAP;
  out.y = by.y + (dy / d) * LEAD_GAP;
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
