// The law (docs/plan/146-police.md): what's a crime and its weight in stars (F1a), who must see it for a star (F2a:
// a witness reports — no witness, no star), the search circle and how the stars go, the arrest (F4a: cuffs on someone
// down, hands up or tased; led; the back seat; booked at the station's desk) and the cell (F5a: 30 s a star, guns
// kept, no fine for now — plan 144: nothing costs yet), the taser (F6a), the badge's rules (F7a). The world-server
// decides all of it (features/law.ts) — every crime is one the server itself saw happen, never a client's word.

// ── crimes (F1a) ─────────────────────────────────────────────────────────────
export const CRIMES = {
  /** hurting someone (a player, or an NPC: F8a) */
  hurt: { stars: 1, name: ["Assault", "Agressão"] },
  /** downing them */
  down: { stars: 2, name: ["Assault with a weapon", "Lesão grave"] },
  /** hurting or downing an officer on duty */
  officer: { stars: 3, name: ["Attacking an officer", "Agressão a policial"] },
  /** shots fired where people are */
  shots: { stars: 1, name: ["Shots fired", "Disparos"] },
  /** a driver pulled out of their car */
  jack: { stars: 2, name: ["Carjacking", "Roubo de carro"] },
  /** someone else's car driven off */
  theft: { stars: 2, name: ["Car theft", "Furto de carro"] },
  /** someone else's boot, a shut building, broken into */
  breakin: { stars: 1, name: ["Break-in", "Arrombamento"] },
  /** (plan 147) a hold-up, a robbery */
  holdup: { stars: 3, name: ["Hold-up", "Assalto"] },
  robbery: { stars: 4, name: ["Robbery", "Roubo"] },
  /** a load taken from its runner (plan 145 F8a) */
  stolen: { stars: 1, name: ["Theft", "Furto"] },
} as const;
export type CrimeKind = keyof typeof CRIMES;
export const isCrime = (k: unknown): k is CrimeKind => typeof k === "string" && k in CRIMES;
export const MAX_STARS = 5;

/** Stars after a crime of `kind` reported on someone with `had`: its own weight, or one more than they had (a crime of
 *  the same kind within REPEAT_MS of the last one adds nothing — a burst of shots is one). */
export function starsAfter(had: number, kind: CrimeKind): number {
  const w = CRIMES[kind].stars;
  return Math.min(MAX_STARS, had > 0 ? Math.max(w, had + 1) : w);
}
export const REPEAT_MS = 20_000;

// ── witnesses (F2a) ──────────────────────────────────────────────────────────
/** How far a witness sees a crime (m): by day, and at night (the dark's 1); in between eased. */
export const WITNESS_DAY = 40;
export const WITNESS_NIGHT = 22;
export const witnessReach = (night: number) => WITNESS_DAY + (WITNESS_NIGHT - WITNESS_DAY) * Math.max(0, Math.min(1, night));
/** shots are heard, not seen: this far, any light */
export const SHOTS_HEARD = 55;
/** An NPC who saw it phones it in: the call takes this long (the phone to the ear); hurt, downed, or the suspect this
 *  near them first — no call. */
export const CALL_MS = 5000;
export const CALL_STOPPED = 3;
/** At most this many NPCs pick up a phone for one crime. */
export const CALLERS = 2;
/** A player who saw it has this long to report it (the prompt, R). */
export const REPORT_MS = 12_000;

// ── stars and the search circle ──────────────────────────────────────────────
/** The circle's radius (m) at `stars`: where they were last seen, its middle. */
export const circleR = (stars: number) => 60 + 30 * stars;
/** An officer sees a wanted suspect this far (with the server's sight): the circle moves to them. */
export const OFFICER_SEES = 55;
/** Out of the circle and unseen by any officer this long (ms): the stars flash, then go. */
export const lostAfter = (stars: number) => 12_000 + 4000 * stars;
/** In the circle but unseen this long: they go too (the search gives up). */
export const searchAfter = (stars: number) => 90_000 + 30_000 * stars;

// ── the arrest (F4a) ─────────────────────────────────────────────────────────
/** cuffing: this near, this long (held) */
export const CUFF_REACH = 1.8;
export const CUFF_MS = 2000;
/** the led walk behind their officer: this far behind, never further than LEAD_LOST (let go) */
export const LEAD_GAP = 1.1;
export const LEAD_LOST = 12;
/** put in a car's back: the officer this near its door */
export const SEAT_REACH = 3.2;
/** booked: the officer at the station's desk, the suspect this near */
export const BOOK_REACH = 4.5;
/** cuffs come off by themselves after this (an officer gone, a lost lead) */
export const CUFF_MAX_MS = 6 * 60_000;
/** hands up: the gun put away for this long at least */
export const HANDS_MIN_MS = 1500;

// ── the cell (F5a) ───────────────────────────────────────────────────────────
/** 30 s a star in the cell; guns kept; no fine (nothing costs yet: plan 144) */
export const JAIL_PER_STAR = 30_000;
export const jailMs = (stars: number) => Math.max(1, stars) * JAIL_PER_STAR;

// ── the taser (F6a) ──────────────────────────────────────────────────────────
export const TASER = {
  /** its darts' reach (m), the cone it forgives (radians off the aim), its two cartridges, the time to swap one */
  range: 10,
  cone: 0.09,
  darts: 2,
  reload: 2500,
  /** the target down this long (ms), stiff */
  drop: 5000,
  /** one pull, then this long before the next */
  every: 900,
} as const;

// ── the badge's rules (F7a) ──────────────────────────────────────────────────
/** an officer who downs someone without stars, or hurts an NPC: a strike — a rank lost; this many a day: fired */
export const STRIKES_A_DAY = 3;
export const FIRED_MS = 24 * 60 * 60_000;

// ── pay (plan 144's jobs.done: by rank, the Economy's scale) ─────────────────
export const PAY_A_STAR = 60;
export const XP_A_STAR = 12;

// ── NPC officers (F3a) ───────────────────────────────────────────────────────
/** fewer than this many players on duty: NPC officers fill in */
export const NPC_OFFICERS_UNDER = 2;
export const NPC_OFFICERS = 2;
export const OFFICER_RUN = 5.2;
export const OFFICER_WALK = 1.5;

// ── what everyone sees (Player.law: one byte — the 64th field) ───────────────
/** bits: the stars (0–5, three bits), hands up, cuffed, tased (down, stiff), jailed, led */
export const LAW = { stars: 0b111, hands: 8, cuffed: 16, tased: 32, jailed: 64, led: 128 } as const;
export const lawStars = (b: number) => b & LAW.stars;
export const packLaw = (o: {
  stars: number;
  hands?: boolean;
  cuffed?: boolean;
  tased?: boolean;
  jailed?: boolean;
  led?: boolean;
}) =>
  (Math.max(0, Math.min(MAX_STARS, o.stars | 0)) & LAW.stars) |
  (o.hands ? LAW.hands : 0) |
  (o.cuffed ? LAW.cuffed : 0) |
  (o.tased ? LAW.tased : 0) |
  (o.jailed ? LAW.jailed : 0) |
  (o.led ? LAW.led : 0);

// ── on the wire ──────────────────────────────────────────────────────────────
/** A reported crime: a call on the police board (the MDT, F6) */
export interface LawCall {
  id: string;
  kind: CrimeKind;
  /** the suspect (uid; their name) */
  uid: number;
  name: string;
  stars: number;
  x: number;
  y: number;
  level: number;
  /** the street's name, or the place (en) */
  where: string;
  at: number;
  /** who called it in (an NPC's name, a player's, "an officer") */
  by: string;
}
/** Someone wanted, as the board shows them: their circle (an officer seeing them moves it) */
export interface Wanted {
  uid: number;
  sid: string;
  name: string;
  stars: number;
  x: number;
  y: number;
  r: number;
  level: number;
  /** seen by an officer just now (the circle on them) */
  seen: boolean;
  cuffed: boolean;
}
/** My own law, private: my stars and circle (flashing: out of it, being lost), cuffs, my cell's time */
export interface LawSelf {
  stars: number;
  circle: { x: number; y: number; r: number } | null;
  flash: boolean;
  hands: boolean;
  cuffed: boolean;
  /** led by (their sid) — my client walks me behind them */
  led: string;
  /** in the cell till then (server ms; 0 not) */
  jail: number;
  tased: number;
  /** the taser's darts left (on duty with one) */
  darts: number;
  /** fired from the police till then (ms; 0 not), strikes today */
  fired: number;
  strikes: number;
  /** told into a car's back (its vehicle id): my client gets in, cuffed */
  into: string;
}
/** The police board: calls and the wanted — to everyone (the Jobs app), the plates too to officers */
export interface LawBoard {
  calls: LawCall[];
  wanted: Wanted[];
  /** cars reported stolen: their plate (the vehicle's id), what, where last seen */
  plates: { id: string; kind: string; x: number; y: number; at: number }[];
  /** officers on duty: players, and NPC officers filling in */
  officers: number;
  npcOfficers: number;
}
/** A crime I saw (a player): R reports it, for REPORT_MS */
export interface LawSaw {
  id: string;
  kind: CrimeKind;
  name: string;
  until: number;
}

/** The NPC officers' uniform (F3a): a navy shirt and tie, a dark vest, a cap — as a cast look's wire (packLook's). */
export const OFFICER_LOOK = JSON.stringify({
  top: "shirttie",
  topColor: "#1f2c44",
  outer: "vest",
  outerColor: "#15181d",
  bottom: "trousers",
  bottomColor: "#1a2233",
  accessory: "cap",
  accessoryColor: "#1a2233",
  shoes: "boots",
  shoesColor: "#111111",
});
