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
  /** (plan 169 phase 0) someone on foot run down, driven on */
  hitrun: { stars: 2, name: ["Hit and run", "Atropelamento"] },
  /** a load taken from its runner (plan 145 F8a) */
  stolen: { stars: 1, name: ["Theft", "Furto"] },
  /** (plan 169 phase 4) what the townspeople get up to, laid for the officers on duty */
  brawl: { stars: 1, name: ["Brawl", "Briga"] },
  shoplift: { stars: 1, name: ["Shoplifting", "Furto em loja"] },
  vandal: { stars: 1, name: ["Vandalism", "Vandalismo"] },
  trespass: { stars: 1, name: ["Trespassing", "Invasão"] },
  face: { stars: 2, name: ["Wanted person", "Procurado"] },
  /** (plan 169 phase 5) breaking out of the cuffing; a weapon found in the search (a charge, no star of its own) */
  resist: { stars: 1, name: ["Resisting arrest", "Resistência à prisão"] },
  /** (plan 169 phase 7) the traffic stop's: the stop itself (a call's kind), driving on from one, drunk at the
   *  wheel, no licence, a dead lamp */
  stop: { stars: 1, name: ["Traffic stop", "Abordagem"] },
  evade: { stars: 1, name: ["Evading police", "Fuga da polícia"] },
  dui: { stars: 2, name: ["Drunk driving", "Embriaguez ao volante"] },
  nolicence: { stars: 1, name: ["Driving unlicensed", "Dirigir sem habilitação"] },
  lamp: { stars: 1, name: ["Defective lamp", "Farol queimado"] },
  /** (plan 169 phase 13) not a crime: an officer's call for backup, on the board as the calls are */
  backup: { stars: 1, name: ["Officer needs backup", "Policial pede apoio"] },
  armed: { stars: 1, name: ["Carrying a weapon", "Porte de arma"] },
} as const;
export type CrimeKind = keyof typeof CRIMES;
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
export const witnessReach = (night: number) =>
  WITNESS_DAY + (WITNESS_NIGHT - WITNESS_DAY) * Math.max(0, Math.min(1, night));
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
/** (plan 169 phase 2) Sight: a cone ahead (140°) — 55 m by day, 30 m at night, 55 m again down a torch's or a
 *  spotlight's beam (50°) — and 12 m all round (heard: steps, a breath). The ray is the server's. */
export const SIGHT = {
  cone: (140 * Math.PI) / 180,
  day: OFFICER_SEES,
  night: 30,
  near: 12,
  beam: OFFICER_SEES,
  beamCone: (50 * Math.PI) / 180,
} as const;
/** Is `s` within what `o` (facing `yaw`, rad) can see — `night` 0 day … 1 night, `beam` a torch or spotlight on? */
export function inSight(
  o: { x: number; y: number; yaw: number },
  s: { x: number; y: number },
  night: number,
  beam = false,
): boolean {
  const dx = s.x - o.x;
  const dy = s.y - o.y;
  const d = Math.hypot(dx, dy);
  if (d <= SIGHT.near) return true;
  let off = Math.atan2(dy, dx) - o.yaw;
  off = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
  if (off > SIGHT.cone / 2) return false;
  const k = Math.max(0, Math.min(1, night));
  const reach = beam && off <= SIGHT.beamCone / 2 ? SIGHT.beam : SIGHT.day + (SIGHT.night - SIGHT.day) * k;
  return d <= reach;
}
/** (plan 169 phase 2) what the units go by: on foot or the car they were in, what they wore — changed unseen, the
 *  units pass them by till they're seen at it again or checked this close (m) */
export const DESC_CLOSE = 8;
/** …the circle drifts on the way they were heading when last seen, this fast (m/s), this long (ms) */
export const DRIFT = { foot: 2.2, car: 9, ms: 20_000 } as const;
/** …a star's last seconds, blinking (ms) */
export const STAR_BLINK_MS = 10_000;
/** …a unit searching: a new spot of the circle to look at this often (ms), a word asked of someone this near (m) */
export const SEARCH = { every: 9000, ask: 6 } as const;
/** Out of the circle and unseen by any officer this long (ms): the stars flash, then go. */
export const lostAfter = (stars: number) => 12_000 + 4000 * stars;
/** In the circle but unseen this long: they go too (the search gives up). */
export const searchAfter = (stars: number) => 90_000 + 30_000 * stars;

// ── the arrest (F4a) ─────────────────────────────────────────────────────────
/** cuffing: this near, this long (held) */
export const CUFF_REACH = 1.8;
export const CUFF_MS = 2400;
/** the led walk: further from their officer than this, let go */
export const LEAD_LOST = 12;
/** (plan 152 F2a) led: the suspect a step ahead of the officer, the officer's hand on their arm (this far before them,
 *  a little to the officer's right), held to a walk */
export const LEAD_AHEAD = 0.72;
export const LEAD_SIDE = 0.18;
/** (plan 152) an NPC officer shouts first, then tases only if they run (faster than this, m/s) or draw — or still
 *  haven't given up this long after */
export const SHOUT_MS = 2500;
export const RUN_SPEED = 2.4;
export const SHOUT_GIVEUP_MS = 7000;
/** (plan 152 F1a) the pull-over: hands on the wheel in a car stopped (under this, m/s); an officer at the driver's door
 *  holds E this long to drag them out — stiff on the ground this long after, to be cuffed */
export const WHEEL_STOPPED = 1.2;
export const DRAG_MS = 1500;
export const DRAG_REACH = 2.6;
export const DRAG_STIFF = 4500;
/** (plan 152) kneeling with the hands on the head: hands up at this many stars or more (or ordered to) */
export const KNEEL_STARS = 3;
/** (plan 152) the booking act at the desk: this long (the mugshot's flash in it) */
export const BOOK_ACT_MS = 3000;
/** (plan 152 F3a) an NPC officer's arrest: walked this long toward the station, then a fade into the cell */
export const NPC_WALK_MS = 8000;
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
/** (plan 169 phase 10, F9a) and 15 s a prior this week, to 5 min in all */
export const JAIL_PER_PRIOR = 15_000;
export const JAIL_MAX = 5 * 60_000;
export const jailMs = (stars: number, priors = 0) =>
  Math.min(JAIL_MAX, Math.max(1, stars) * JAIL_PER_STAR + Math.max(0, priors) * JAIL_PER_PRIOR);
/** (plan 169 phase 10, F9a) the booking: after the photo the walk to the cell (this long at most: then they're put
 *  in anyway), the gate this near; the evidence cage's shelves; the bookings shown on the cage's list */
export const BOOKING = { walk: 10_000, gate: 1.8, shelves: 24, list: 8 } as const;
/** The charges an officer ticked against what's true of the suspect (seen, found): the true ones stick — none
 *  ticked, or no say (null): all of them — and the false ones are the officer's own (a strike). */
export function sheetCharges(
  ticked: readonly CrimeKind[] | null | undefined,
  truth: readonly CrimeKind[],
): { stick: CrimeKind[]; wrong: CrimeKind[] } {
  if (!ticked) return { stick: [...truth], wrong: [] };
  const mine = [...new Set(ticked)].filter((k) => k in CRIMES);
  const stick = truth.filter((k) => mine.includes(k));
  return { stick: stick.length ? stick : [...truth], wrong: mine.filter((k) => !truth.includes(k)) };
}
/** The booking sheet an officer is shown at the desk: who, their stars and priors, what's true of them, what the
 *  search found, the hot cash on them */
export interface LawSheet {
  sid: string;
  name: string;
  stars: number;
  priors: number;
  charges: CrimeKind[];
  found: Found[];
  cash: number;
  /** the cell's time it comes to (ms) */
  time: number;
}
/** A thing in the evidence cage: its shelf, whose, what, when */
export interface LawEvidence {
  n: number;
  name: string;
  what: string;
  at: number;
}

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
/** (plan 152 F7a) NPC units by stars: 1 a star up to 4 — at 4★ and over even with players on duty */
export const unitsFor = (stars: number) => Math.max(0, Math.min(4, stars | 0));
export const UNITS_ALWAYS_AT = 4;
/** (plan 152) the circle's middle is never the suspect: off them by up to a third of its radius, re-rolled this often */
export const CIRCLE_SHIFT_MS = 9000;
export const circleShift = (stars: number) => circleR(stars) / 3;

/** (plan 152) A car's plate as the MDT and the car show it: its own, else one made from its id ("YTP·" + four). */
export function plateFor(id: string, plate = ""): string {
  if (plate) return plate;
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const A = "ABCDEFGHJKLMNPRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += A[(h >>> 0) % A.length];
    h = Math.imul(h ^ (h >>> 13), 2246822519);
  }
  return `YTP·${out}`;
}

/** (plan 152 F6a) The dispatcher's line for a call (EN, PT): the crime, where, the stars, who. `where` "en\x1fpt". */
/** (plan 170 phase 12) A suspect nobody saw the face of: the call's, the board's name ("en\x1fpt"). */
export const UNKNOWN_SUSPECT = "an unknown suspect\x1fum suspeito desconhecido";
/** A suspect's name as it's said in a language (a name's itself; the unknown's, that language's). */
export const suspectName = (name: string, pt: boolean): string => {
  const [en, p = en] = name.split("\x1f");
  return pt ? p : en;
};
export function dispatchLine(kind: CrimeKind, where: string, stars: number, name: string): [string, string] {
  const [wen, wpt = wen] = where.split("\x1f");
  const [cen, cpt] = CRIMES[kind].name;
  const units = Math.max(1, unitsFor(stars));
  return [
    `All units: ${cen.toLowerCase()} ${wen}. Suspect ${name}, ${stars} star${stars === 1 ? "" : "s"}. ${units === 1 ? "One unit" : `${units} units`} responding.`.replace(
      `Suspect ${name}`,
      `Suspect ${suspectName(name, false)}`,
    ),
    `Todas as viaturas: ${cpt.toLowerCase()} ${wpt}. Suspeito ${suspectName(name, true)}, ${stars} estrela${stars === 1 ? "" : "s"}. ${units === 1 ? "Uma viatura" : `${units} viaturas`} a caminho.`,
  ];
}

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
  /** where (plan 152: "en\x1fpt" — by a building, on a street, or which side of town) */
  where: string;
  at: number;
  /** who called it in (an NPC's name, a player's, "an officer") */
  by: string;
  /** (plan 169 phase 3) its life: how urgent (3 the most), where it stands, how it ended; who took it; when it was
   *  taken, when its first unit was on scene, when it closed; what answering it paid each of them (§) */
  priority?: 1 | 2 | 3;
  state?: CallState;
  end?: CallEnd;
  takers?: { uid: number; name: string }[];
  takenAt?: number;
  sceneAt?: number;
  closedAt?: number;
  pay?: number;
  /** (plan 169 phase 4) an NPC suspect's (its Npc's id; `uid` 0); what's known of them ("en\x1fpt") */
  npc?: string;
  known?: string;
}
/** (plan 169 phase 3) A call's life: open → taken (en route) → on scene → closed — by an arrest, a ticket, a warning,
 *  the suspect gone, or nothing to it. */
export type CallState = "open" | "taken" | "scene" | "closed";
export type CallEnd = "arrest" | "ticket" | "warned" | "gone" | "false";
export const CALL = {
  /** on scene: this near its place (m) */
  scene: 40,
  /** nobody on scene this long after it opened (ms): closed, gone */
  life: 6 * 60_000,
  /** the response's pay: the most (on scene within a minute), a minute's cost, the least (§) */
  top: 40,
  aMinute: 8,
  least: 8,
  xp: 10,
} as const;
/** How urgent: an officer hurt, an armed job or 3★ and over the most; 2★ next; the rest a patrol's. */
export const callPriority = (kind: CrimeKind, stars: number): 1 | 2 | 3 =>
  stars >= 3 || kind === "officer" || kind === "holdup" || kind === "robbery" || kind === "down" || kind === "backup"
    ? 3
    : stars === 2
      ? 2
      : 1;
/** How many may take one: two on the most urgent, one else. */
export const callUnits = (priority: number) => (priority >= 3 ? 2 : 1);
/** What answering paid: by how long from the call to being on scene (ms) — nothing for one that ended "gone". */
export const responsePay = (ms: number, end: CallEnd): number =>
  end === "gone" ? 0 : Math.max(CALL.least, Math.round(CALL.top - CALL.aMinute * Math.max(0, ms / 60_000 - 1)));
const CALL_OPEN: Record<1 | 2 | 3, [string, string][]> = {
  1: [
    ["Any unit: {crime} {where}. Suspect {name}.", "Qualquer viatura: {crimept} {wherept}. Suspeito {name}."],
    ["Report of {crime} {where}. {name}. Who's near?", "Registro de {crimept} {wherept}. {name}. Quem está perto?"],
    [
      "{crime} {where}, caller on the line. Suspect {name}.",
      "{crimept} {wherept}, denunciante na linha. Suspeito {name}.",
    ],
    ["A unit for {crime} {where}, when one's free.", "Uma viatura para {crimept} {wherept}, quando liberar."],
  ],
  2: [
    [
      "Units: {crime} {where}. Suspect {name}, {stars} stars.",
      "Viaturas: {crimept} {wherept}. Suspeito {name}, {stars} estrelas.",
    ],
    ["{crime} in progress {where}. {name}. Respond.", "{crimept} em andamento {wherept}. {name}. Respondam."],
    [
      "I need a unit {where}: {crime}. Suspect {name}.",
      "Preciso de uma viatura {wherept}: {crimept}. Suspeito {name}.",
    ],
  ],
  3: [
    [
      "All units, priority: {crime} {where}. Suspect {name}, {stars} stars.",
      "Todas as viaturas, prioridade: {crimept} {wherept}. Suspeito {name}, {stars} estrelas.",
    ],
    ["Code 3: {crime} {where}. {name}. Two units.", "Código 3: {crimept} {wherept}. {name}. Duas viaturas."],
    [
      "All units, all units: {crime} {where}. Approach with care.",
      "Atenção todas as viaturas: {crimept} {wherept}. Aproximem com cuidado.",
    ],
  ],
};
const CALL_STATE: Record<"taken" | "scene", [string, string][]> = {
  taken: [
    ["10-4, {unit} en route.", "10-4, {unit} a caminho."],
    ["Copy, {unit}. Show you responding.", "Copiado, {unit}. Registrada em deslocamento."],
    ["{unit}, received. En route {where}.", "{unit}, recebido. A caminho {wherept}."],
  ],
  scene: [
    ["{unit} on scene.", "{unit} no local."],
    ["Dispatch, {unit}: 10-23, on scene {where}.", "Central, {unit}: 10-23, no local {wherept}."],
    ["Show {unit} on scene.", "Registre {unit} no local."],
  ],
};
const CALL_END: Record<CallEnd, [string, string][]> = {
  arrest: [
    ["Code 4. One in custody.", "Código 4. Um detido."],
    ["{unit}: code 4, suspect in custody.", "{unit}: código 4, suspeito detido."],
  ],
  ticket: [
    ["Code 4, cited and released.", "Código 4, autuado e liberado."],
    ["{unit}: citation issued. Clear.", "{unit}: autuação feita. Livre."],
  ],
  warned: [
    ["Code 4, warned and advised.", "Código 4, advertido."],
    ["{unit}: verbal warning. Clear.", "{unit}: advertência verbal. Livre."],
  ],
  gone: [
    ["Suspect gone on arrival. Closing it.", "Suspeito evadiu-se. Encerrando."],
    ["No contact {where}. Call closed.", "Sem contato {wherept}. Chamada encerrada."],
  ],
  false: [
    ["Nothing to it. Unfounded.", "Nada constatado. Improcedente."],
    ["{unit}: unfounded. Clear.", "{unit}: improcedente. Livre."],
  ],
};
/** The radio's line for a call as it stands (EN, PT) — one of its kind's by `seed` (0…1): the call out by its
 *  priority, a unit taking it, on scene, its end. `where` "en\x1fpt"; `unit` whoever's speaking of themselves. */
export function callLine(call: LawCall, unit: string, seed: number): [string, string] {
  const [wen, wpt = wen] = call.where.split("\x1f");
  const [cen, cpt] = CRIMES[call.kind].name;
  const st = call.state ?? "open";
  const list =
    st === "closed" ? CALL_END[call.end ?? "gone"] : st === "open" ? CALL_OPEN[call.priority ?? 1] : CALL_STATE[st];
  const [en, pt] = list[Math.min(list.length - 1, Math.floor(Math.max(0, Math.min(0.999, seed)) * list.length))];
  // (nobody to name — a call no unit had taken: the line without its "{unit}: ")
  const fill = (t0: string) =>
    (unit.trim() ? t0 : t0.replace("{unit}: ", "").replace("{unit}", "a unit"))
      .replace("{crimept}", cpt.toLowerCase())
      .replace("{crime}", cen.toLowerCase())
      .replace("{wherept}", wpt)
      .replace("{where}", wen)
      .replace("{name}", suspectName(call.name, t0 !== en))
      .replace("{stars}", String(call.stars))
      .replace("{unit}", unit);
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  return [cap(fill(en)), cap(fill(pt))];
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
  /** (plan 152) on their knees, the hands on the head (3★+ hands up, or ordered) */
  kneel: boolean;
  /** (plan 169 phase 16) as described when last seen: in a car or on foot; what they're wanted for; their priors
   *  this week */
  car?: boolean;
  charges?: CrimeKind[];
  priors?: number;
}
/** (plan 169 phase 16) The arrest's card, the booking officer's: what stuck, the cell's time (ms), clean or not, what
 *  it paid them (§, their share) and how many it was shared with; booked again within the hour: no pay */
export interface LawArrest {
  name: string;
  charges: CrimeKind[];
  stars: number;
  time: number;
  clean: boolean;
  pay: number;
  shared: number;
  again: boolean;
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
  /** (plan 152) the clocks as ms left when sent (the server's clock isn't mine): the cell's, fired's */
  jailLeft: number;
  firedLeft: number;
  /** (plan 152) what I'm wanted for (crime kinds, the latest last); booked: by whom, for what */
  charges: CrimeKind[];
  booked: { by: string; charges: CrimeKind[]; stars: number } | null;
  /** (plan 152) kneeling (hands up at 3★+, or ordered) */
  kneel: boolean;
  /** (plan 169 phase 2) seen by an officer right now; unseen: ms till the next star falls (0: not counting), where I
   *  was last seen; do they still have my description (false: changed car or clothes unseen) */
  seen?: boolean;
  starIn?: number;
  last?: { x: number; y: number } | null;
  known?: boolean;
  /** (plan 170 phase 12) wanted as an unknown suspect: a description, no name (my face was covered) */
  anon?: boolean;
  /** (plan 169 phase 5) cuffed and torn loose of the grip (nobody's hand on me: I may run); searched already */
  loose?: boolean;
  searched?: boolean;
}
/** (plan 152) A booking on the record (the MDT's records): who, for what, by whom, when */
export interface LawRecord {
  uid: number;
  name: string;
  charges: CrimeKind[];
  stars: number;
  by: string;
  at: number;
}
/** The police board: calls and the wanted — to everyone (the Jobs app), the plates too to officers */
export interface LawBoard {
  calls: LawCall[];
  wanted: Wanted[];
  /** cars reported stolen: their id, the plate on them (plan 152: the real one), what, taken at; where and when an
   *  officer last saw them (`seen` 0: never — x, y where it was taken) */
  plates: { id: string; plate: string; kind: string; x: number; y: number; at: number; seen: number }[];
  /** (plan 152) the bookings on record (officers alone; the newest last) */
  records: LawRecord[];
  /** officers on duty: players, and NPC officers filling in */
  officers: number;
  npcOfficers: number;
  /** (plan 169 phase 8) the spike strips laid: where each starts, which way it runs (radians) */
  strips?: LawStrip[];
  /** (plan 169 phase 10) the evidence cage's last shelves filled (officers alone) */
  evidence?: LawEvidence[];
}
export interface LawStrip {
  id: string;
  x: number;
  y: number;
  a: number;
}
/** A crime I saw (a player): R reports it, for REPORT_MS */
export interface LawSaw {
  id: string;
  kind: CrimeKind;
  name: string;
  until: number;
}

// ── (plan 169 phase 4, F1a) the townspeople offend: work for an officer with no criminal online ──
/** What they do: the crime it's called in as, whether they're armed, how often by day and by night (weights), the act
 *  their body plays at it (the client's NPC acts). */
export const OFFENCES = {
  brawl: { crime: "brawl", armed: false, day: 3, night: 6, act: "brawl" },
  shoplift: { crime: "shoplift", armed: false, day: 5, night: 1, act: "" },
  holdup: { crime: "holdup", armed: true, day: 1, night: 3, act: "draw" },
  face: { crime: "face", armed: false, day: 3, night: 2, act: "" },
  vandal: { crime: "vandal", armed: false, day: 2, night: 4, act: "spray" },
  trespass: { crime: "trespass", armed: false, day: 0, night: 4, act: "" },
  /** (plan 169 phase 7) at the wheel: a car driven off (its plate on the call), a drunk driver */
  stolencar: { crime: "theft", armed: false, day: 2, night: 3, act: "" },
  drunk: { crime: "dui", armed: false, day: 1, night: 4, act: "" },
} as const satisfies Record<string, { crime: CrimeKind; armed: boolean; day: number; night: number; act: string }>;
export type Offence = keyof typeof OFFENCES;
export const OFFENCE_KINDS = Object.keys(OFFENCES) as Offence[];
/** Which, by a roll (0…1) and the hour's side. */
export function offenceBy(roll: number, night: boolean): Offence {
  const w: number[] = OFFENCE_KINDS.map((k) => (night ? OFFENCES[k].night : OFFENCES[k].day));
  let at = Math.max(0, Math.min(0.9999, roll)) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) {
    at -= w[i];
    if (at < 0) return OFFENCE_KINDS[i];
  }
  return "brawl";
}
export const LIFE = {
  /** one laid every so long for the officers on duty (ms: least, most), this many alive at most */
  every: [120_000, 240_000],
  alive: 2,
  /** how far from the officer it's laid (m: least, most) */
  far: [70, 150],
  /** an officer this near and they answer unasked (their temper rolled) — from further, at "Stop! Police!" */
  near: 6,
  /** on the run: how fast (m/s), for how long before they tire (ms), then at a walk; lost this far behind (m) */
  run: 4.2,
  wind: 22_000,
  lost: 85,
  /** nobody came in this long (ms): gone */
  wait: 5 * 60_000,
  /** a tased one stays down (ms); a cell's time an NPC sits (ms a star) */
  down: 5000,
  cell: 30_000,
} as const;
export type Temper = "comply" | "run" | "fight";
/** How a suspect answers an officer, by a roll (0…1): comply 45%, run 43% (the 8% who'd drive off run, on foot),
 *  fight 12% — moved by what they did (armed: likelier to fight; a brawler too), by force shown (a taser or a gun in
 *  the officer's hand: likelier to comply), by how many officers are there. */
export function temperBy(roll: number, kind: Offence, shown: boolean, officers: number): Temper {
  let comply = 0.45;
  let fight = 0.12;
  if (OFFENCES[kind].armed) {
    comply -= 0.15;
    fight += 0.18;
  }
  if (kind === "brawl") fight += 0.08;
  if (shown) {
    comply += 0.15;
    fight -= 0.05;
  }
  if (officers >= 2) {
    comply += 0.12;
    fight -= 0.04;
  }
  fight = Math.max(0.02, fight);
  comply = Math.min(0.85, comply);
  return roll < comply ? "comply" : roll > 1 - fight ? "fight" : "run";
}

// ── (plan 169 phase 5, F8a) the arrest, played by both sides ──
export const ARREST = {
  /** "Stop! Police!": heard this far (m), again no sooner (ms) */
  order: 25,
  orderEvery: 2000,
  /** the tackle: a sprint (m/s, at least) into a running suspect's back this near (m); the officer down (ms), the
   *  suspect stiff (ms), again no sooner (ms) */
  sprint: 3.4,
  tackle: 1.3,
  tackleDown: 1500,
  tackleStiff: 2500,
  tackleEvery: 3000,
  /** the cuffs: three ratchets this far apart (ms: CUFF_MS in all); after the first and the second the suspect's
   *  window (ms) — `presses` of the key in it break them free, unless the officer re-takes the wrist in it; free,
   *  they've a start (ms) before the cuffs may be tried again */
  ratchet: 800,
  window: 550,
  presses: 2,
  free: 4000,
  /** the search (ms; this near, m) */
  search: 3000,
  searchReach: 2.2,
  /** led: a window to tear loose (ms) every so long (ms) */
  tug: 20_000,
  tugWindow: 1500,
} as const;
/** A tackle: the officer (at `o`, moving `ov` m/s) sprinting into the back of a suspect (at `s`, moving `sv`) who's
 *  running — near enough, fast enough, from behind (the suspect moving away from them). */
export function tackles(
  o: { x: number; y: number },
  ov: { x: number; y: number },
  s: { x: number; y: number },
  sv: { x: number; y: number },
): boolean {
  const dx = s.x - o.x;
  const dy = s.y - o.y;
  if (Math.hypot(dx, dy) > ARREST.tackle) return false;
  if (Math.hypot(ov.x, ov.y) < ARREST.sprint || Math.hypot(sv.x, sv.y) <= RUN_SPEED) return false;
  // (from behind: they run away from the officer; the officer runs at them)
  return sv.x * dx + sv.y * dy > 0 && ov.x * dx + ov.y * dy > 0;
}
/** What a search turns up, as said to the officer (EN, PT). */
export const FOUND = {
  gun: ["a gun", "uma arma"],
  cash: ["hot cash", "dinheiro sujo"],
  goods: ["stolen goods", "mercadoria furtada"],
  can: ["a spray can", "uma lata de spray"],
} as const;
export type Found = keyof typeof FOUND;

// ── (plan 169 phase 6, F3a) force, a ladder: presence → order → taser → gun ──
/** What the suspect is, as the officer's force meets them. */
export interface ForceOn {
  stars: number;
  /** a gun in their hand, or one used in what they're wanted for */
  armed: boolean;
  /** hands up; in cuffs */
  hands: boolean;
  cuffed: boolean;
}
/** Off the ladder — what the badge's rules call it (EN, PT), or null when it's on it: any force on the cuffed; a shot
 *  at the surrendered; lethal force on an unarmed suspect of one or two stars. (The taser on a wanted suspect is on
 *  it; on the unwanted it was a strike already.) */
export function offLadder(use: "taser" | "gun", s: ForceOn): [string, string] | null {
  if (s.cuffed)
    return use === "gun"
      ? ["shot someone in cuffs", "atirou em alguém algemado"]
      : ["tased someone in cuffs", "deu choque em alguém algemado"];
  if (use === "taser") return null;
  if (s.hands) return ["shot someone who'd surrendered", "atirou em alguém que se rendeu"];
  if (!s.armed && s.stars <= 2)
    return ["used lethal force on an unarmed suspect", "usou força letal contra um suspeito desarmado"];
  return null;
}
/** The charges that mean a weapon was used. */
export const ARMED_CHARGES: readonly CrimeKind[] = ["shots", "holdup", "robbery", "down", "armed"];
/** A clean arrest (no shot into them, no strike over it): this much more. */
export const CLEAN_BONUS = 0.25;
/** A warning shot: runners this near (m) think again, once. */
export const WARNING_REACH = 30;

// ── (plan 169 phase 7, F2a) the traffic stop ──
export const STOP = {
  /** lights on this near behind (m) for this long (ms): they're being pulled over */
  behind: 25,
  hold: 2000,
  /** a player who drives on this long (ms) past the cue, faster than this (m/s): evading */
  evade: 10_000,
  evadeSpeed: 3,
  /** at the window: on foot this near the car (m), the car this slow (m/s) */
  window: 4,
  slow: 0.6,
  /** the officer this far off (m) this long (ms): the stop's dropped */
  far: 70,
  drop: 25_000,
  /** what it pays (§): a clean driver sent on with a word; a true fault cited; an arrestable one cited instead */
  warn: 15,
  ticket: 25,
  soft: 10,
} as const;
/** What the terminal says of a driver. */
export type StopFact = "clean" | "nolicence" | "lamp" | "wanted" | "stolen" | "drunk";
export type StopEnd = "warn" | "ticket" | "out";
export const STOP_FACTS: Record<StopFact, { line: [string, string]; arrest: boolean; charge: CrimeKind | null }> = {
  clean: { line: ["Licence valid. Nothing on file.", "Habilitação válida. Nada consta."], arrest: false, charge: null },
  nolicence: { line: ["No valid licence.", "Sem habilitação válida."], arrest: false, charge: "nolicence" },
  lamp: {
    line: ["Licence valid. A lamp's out.", "Habilitação válida. Um farol queimado."],
    arrest: false,
    charge: "lamp",
  },
  wanted: { line: ["WANTED. Take them in.", "PROCURADO. Leve preso."], arrest: true, charge: "face" },
  stolen: { line: ["The car's reported STOLEN.", "O carro consta como ROUBADO."], arrest: true, charge: "theft" },
  drunk: {
    line: ["Slurring, the breath says it: DRUNK.", "Fala arrastada, o hálito confirma: EMBRIAGADO."],
    arrest: true,
    charge: "dui",
  },
};
/** What a tap of E does once checked, and what holding it does. */
export const stopEnds = (f: StopFact): [StopEnd, StopEnd] =>
  STOP_FACTS[f].arrest ? ["out", "ticket"] : f === "clean" ? ["warn", "ticket"] : ["ticket", "warn"];
/** What an end pays (§): the right one for what they are — a clean driver warned, a fault cited; an arrestable one
 *  let off with a ticket a little, with a word nothing; a clean one cited nothing (they'll complain). "out" pays by
 *  the arrest. */
export function stopPay(f: StopFact, end: StopEnd): number {
  if (end === "out") return 0;
  if (STOP_FACTS[f].arrest) return end === "ticket" ? STOP.soft : 0;
  if (f === "clean") return end === "warn" ? STOP.warn : 0;
  return end === "ticket" ? STOP.ticket : STOP.warn;
}
/** A townsperson at the wheel, by a hash of who and the day (0…1): mostly clean. */
export const factBy = (h: number): StopFact => (h < 0.78 ? "clean" : h < 0.9 ? "nolicence" : "lamp");
/** The driver's manner at the window (EN, PT), by a roll. */
export const STOP_MANNERS: [string, string][] = [
  ["Evening, officer. Was I going too fast?", "Boa noite, policial. Eu estava correndo?"],
  ["Is this going to take long? I'm late.", "Vai demorar? Estou atrasado."],
  ["I've done nothing. Check all you like.", "Não fiz nada. Pode checar à vontade."],
  ["Here. It's all in order, you'll see.", "Aqui. Está tudo em ordem, vai ver."],
  ["Again? You people stopped me last week.", "De novo? Vocês me pararam semana passada."],
  ["The lamp? I had no idea.", "O farol? Eu nem sabia."],
];
export interface LawStop {
  vid: string;
  name: string;
  plate: string;
  /** pulled over and rolling to a stop; stopped (the licence to ask for); checked (what the terminal said) */
  state: "pulled" | "stopped" | "checked";
  fact?: StopFact;
  x: number;
  y: number;
}

// ── (plan 169 phase 8, F4a) stopping a car: the PIT, the spike strip ──
export const PIT = {
  /** the officer's car this fast (m/s) at least; the hit car's rear grip gone this long (ms); again no sooner (ms) */
  speed: 9,
  ms: 1500,
  every: 4000,
} as const;
/** A car on the road, for the law's geometry: its middle, heading (radians: cos, sin on x, z), speed. */
export interface CarAt2 {
  x: number;
  z: number;
  a: number;
  v: number;
}
/** A PIT: the officer's front quarter (2.2 m ahead of their middle) on the other car's rear quarter — behind its
 *  middle, off its centre line — going much the same way, fast enough. Which side it was struck on (1 its left, −1
 *  its right), or 0. */
export function pits(o: CarAt2, s: CarAt2): -1 | 0 | 1 {
  if (o.v < PIT.speed || Math.cos(o.a - s.a) < 0.5) return 0;
  const fx = o.x + Math.cos(o.a) * 2.2 - s.x;
  const fz = o.z + Math.sin(o.a) * 2.2 - s.z;
  const along = fx * Math.cos(s.a) + fz * Math.sin(s.a);
  const side = -fx * Math.sin(s.a) + fz * Math.cos(s.a);
  if (along > -0.5 || along < -3.2 || Math.abs(side) < 0.45 || Math.abs(side) > 1.7) return 0;
  return side > 0 ? 1 : -1;
}
export const STRIP = {
  /** thrown open this long (m), from this far ahead of the officer (m); a police car's boot this near (m) */
  len: 4.5,
  start: 0.8,
  boot: 7,
  /** taken up from this near its middle (m); gone by itself after (ms) */
  reach: 3,
  life: 10 * 60_000,
  /** a wheel this near its line (m) is over it; a car's wheels: half its track, half its base (m) */
  wheel: 0.4,
  track: 0.8,
  base: 1.35,
} as const;
/** The wheels of a car over a strip: FL, FR, RL, RR (the damage's order). */
export function overStrip(st: LawStrip, c: CarAt2): [boolean, boolean, boolean, boolean] {
  const fx = Math.cos(c.a);
  const fz = Math.sin(c.a);
  const dx = Math.cos(st.a);
  const dz = Math.sin(st.a);
  const hit = (long: number, lat: number) => {
    // (left: +lat along the car's left — x, z: (−sin, cos))
    const wx = c.x + fx * long - fz * lat - st.x;
    const wz = c.z + fz * long + fx * lat - st.y;
    const t = wx * dx + wz * dz;
    return t >= -0.2 && t <= STRIP.len + 0.2 && Math.abs(-wx * dz + wz * dx) <= STRIP.wheel;
  };
  return [
    hit(STRIP.base, STRIP.track),
    hit(STRIP.base, -STRIP.track),
    hit(-STRIP.base, STRIP.track),
    hit(-STRIP.base, -STRIP.track),
  ];
}

// ── (plan 169 phase 9, F5a, F6a) NPC units ──
export const UNITS = {
  /** a suspect this far off (m) and a unit takes a car to them (one parked within `car` m of it); out of it this
   *  near where they're known to be (m) */
  drive: 90,
  car: 60,
  out: 28,
  /** a sidearm: only at 3★ and over, against an armed suspect who's been told and hasn't given up; a round every so
   *  long (ms), this likely to hit a standing one (halved at a run), this much off their health */
  gunStars: 3,
  gunEvery: 1300,
  gunHit: 0.34,
  gunHurt: 12,
  gunReach: 28,
  /** a roadblock: at 4★ and over, the suspect driving above this (m/s): two cars across the road this far ahead (m),
   *  a strip before them; again no sooner (ms); the cars home again after (ms) */
  blockStars: 4,
  blockSpeed: 8,
  blockAhead: 150,
  blockEvery: 75_000,
  blockLife: 180_000,
} as const;
/** What the units say, by the moment (EN, PT): one of each by a roll. */
export const UNIT_LINES = {
  hands: [
    ["Police! Hands up!", "Polícia! Mãos ao alto!"],
    ["Police! Show me your hands!", "Polícia! Mostre as mãos!"],
    ["Stop right there! Hands where I can see them!", "Parado aí! Mãos onde eu possa ver!"],
    ["Don't move! Hands up, now!", "Não se mexa! Mãos ao alto, agora!"],
  ],
  kneel: [
    ["Police! On your knees, hands on your head!", "Polícia! De joelhos, mãos na cabeça!"],
    ["Down on your knees! Hands behind your head!", "De joelhos! Mãos atrás da cabeça!"],
    ["On the ground! On your knees, now!", "No chão! De joelhos, agora!"],
  ],
  wheel: [
    ["Police! Hands on the wheel!", "Polícia! Mãos no volante!"],
    ["Engine off! Hands on the wheel!", "Desligue o motor! Mãos no volante!"],
    ["Driver! Keep your hands where I can see them!", "Motorista! Mãos onde eu possa ver!"],
  ],
  arrest: [
    ["You're under arrest. Walk.", "Você está preso. Ande."],
    ["That's it. You're coming with me.", "Acabou. Você vem comigo."],
    ["Cuffs are on. Let's go.", "Algemado. Vamos."],
    ["Under arrest. Don't make it worse.", "Preso. Não piore as coisas."],
  ],
  askFoot: [
    ["Seen someone run through here?", "Viu alguém passar correndo por aqui?"],
    ["Anyone come by here in a hurry?", "Passou alguém com pressa por aqui?"],
    ["We're looking for someone. Seen anybody?", "Estamos procurando alguém. Viu alguma coisa?"],
  ],
  askCar: [
    ["Seen a car come through here, fast?", "Viu um carro passar por aqui, correndo?"],
    ["A car, going fast. Which way?", "Um carro, em alta velocidade. Para que lado?"],
    ["Did a car just tear through here?", "Um carro passou voando por aqui agora?"],
  ],
  lost: [
    ["Lost visual. Checking the area.", "Perdi contato visual. Verificando a área."],
    ["Suspect's out of sight. Searching.", "Suspeito fora de vista. Procurando."],
    ["They can't have gone far.", "Não pode ter ido longe."],
    ["Dispatch, I've lost them. Sweeping the block.", "Central, perdi o suspeito. Varrendo o quarteirão."],
  ],
  found: [
    ["There! I have eyes on them!", "Ali! Estou vendo o suspeito!"],
    ["Got them! Suspect in sight!", "Achei! Suspeito à vista!"],
    ["Dispatch, suspect located!", "Central, suspeito localizado!"],
  ],
  rolling: [
    ["Dispatch, unit rolling.", "Central, viatura em deslocamento."],
    ["On my way, lights and siren.", "A caminho, luzes e sirene."],
    ["Copy. Responding code 3.", "Copiado. Deslocando em código 3."],
  ],
  arrived: [
    ["On scene. Going on foot.", "No local. Seguindo a pé."],
    ["Unit on scene.", "Viatura no local."],
    ["I'm out of the car. Moving in.", "Desembarquei. Avançando."],
  ],
  gun: [
    ["Drop the weapon! Drop it!", "Largue a arma! Largue!"],
    ["Gun! Put it down, now!", "Arma! Abaixe isso, agora!"],
    ["Last warning! Drop it!", "Último aviso! Largue!"],
  ],
  shots: [
    ["Shots fired! Shots fired!", "Disparos! Disparos!"],
    ["Returning fire!", "Revidando!"],
    ["Suspect is armed! Engaging!", "Suspeito armado! Reagindo!"],
  ],
  block: [
    ["Roadblock's up ahead of them.", "Bloqueio montado à frente."],
    ["All units, road's closed ahead. Strip's down.", "Atenção, pista fechada à frente. Tapete na pista."],
    ["They're coming to the block.", "Estão chegando no bloqueio."],
  ],
} as const satisfies Record<string, readonly (readonly [string, string])[]>;
export type UnitLine = keyof typeof UNIT_LINES;
export const unitLine = (k: UnitLine, roll: number): readonly [string, string] => {
  const l = UNIT_LINES[k];
  return l[Math.min(l.length - 1, Math.floor(Math.max(0, roll) * l.length))];
};

// ── (plan 169 phase 11, F10a) the kit, by rank: from the locker and the rack, back off duty ──
/** The least rank for each thing; the fleet's cars by their model; what the rack hands over; how near it. */
export const KIT = {
  sidearm: 2,
  strip: 2,
  p3: 2,
  shotgun: 3,
  spotlight: 3,
  send: 4,
  orders: 5,
  cars: { sedan: 1, offroad: 3, van: 4 } as Record<string, number>,
  rounds: 12,
  shells: 8,
  reach: 2.6,
} as const;
/** The rank a fleet car asks of who's at its wheel (1: anyone on duty). */
export const carRank = (model: string | undefined): number => KIT.cars[model ?? ""] ?? 1;
/** What the gun rack hands an officer of `rank`: weapons (loaded) and their rounds. */
export function rackIssue(rank: number): { id: string; n: number; weapon?: boolean }[] {
  const out: { id: string; n: number; weapon?: boolean }[] = [];
  if (rank >= KIT.sidearm) out.push({ id: "revolver", n: 1, weapon: true }, { id: "r38", n: KIT.rounds });
  if (rank >= KIT.shotgun) out.push({ id: "shotgun", n: 1, weapon: true }, { id: "shell", n: KIT.shells });
  return out;
}
/** What each rank carries and may do (the locker's card, the offer's perks). */
export const KIT_LINES: [string, string][] = [
  ["Cuffs, taser + 2 cartridges, ticket pad; the sedan", "Algemas, taser + 2 cartuchos, bloco de multas; o sedã"],
  [
    "The sidearm from the rack, the spike strip, priority 3 calls",
    "A pistola do armeiro, o tapete de pregos, chamados de prioridade 3",
  ],
  ["The SUV, the shotgun, the spotlight", "O SUV, a espingarda, o holofote"],
  ["The van, a unit sent to a call", "A van, uma viatura mandada a um chamado"],
  ["Orders to the units: block here, stand down", "Ordens às viaturas: bloquear aqui, recolher"],
];

// ── (plan 169 phase 12) the patrol car: the plate ahead read by itself, the PA, the spotlight ──
/** The car ahead read this far; the PA heard this far, a line every so long; its two lines. */
export const PATROL = {
  read: 30,
  pa: 40,
  paEvery: 2500,
  lines: [
    ["Pull over.", "Encoste."],
    ["Stop the car, now!", "Pare o carro, agora!"],
  ],
} as const;
/** What the terminal says of the car ahead */
export interface LawPlate {
  vid: string;
  plate: string;
  model: string;
  /** on the board as stolen */
  hot: boolean;
}

// ── (plan 169 phase 13) radio and backup ──
/** Backup: one call every so long, standing this long; the status codes said on the air. */
export const BACKUP = { every: 45_000, life: 180_000 } as const;
export const STATUS = {
  enroute: ["{name}: en route.", "{name}: a caminho."],
  scene: ["{name}: on scene.", "{name}: no local."],
  code4: ["{name}: code 4 — no further units.", "{name}: código 4 — sem mais viaturas."],
} as const;
export type StatusCode = keyof typeof STATUS;
/** An arrest's pay shared: whoever booked keeps 60%, those who cuffed, led or seated the suspect (not the booker)
 *  split 40% — nobody else in it, all of it the booker's. */
export const ASSIST_SHARE = 0.4;
export function arrestShares(pay: number, helpers: number): { booker: number; each: number } {
  if (helpers <= 0) return { booker: pay, each: 0 };
  const each = Math.round((pay * ASSIST_SHARE) / helpers);
  return { booker: pay - each * helpers, each };
}

// ── (plan 169 phase 17) the station's people: what they say, when ──
/** The sergeant's briefing as someone goes on duty ({calls}, {wanted}, {top}: the most wanted's name and stars),
 *  by the hour; the dispatcher reading a call out at the console; the floor officer at the cage and at the cell. */
export const STATION_LINES = {
  briefNone: [
    ["Quiet board. Walk your beat, keep your eyes open.", "Quadro calmo. Faça a ronda, olhos abertos."],
    ["Nothing open. Check the plates, show the car around.", "Nada em aberto. Confira placas, mostre a viatura."],
  ],
  brief: [
    [
      "{calls} open, {wanted} wanted. {top} is the one to find.",
      "{calls} em aberto, {wanted} procurados. {top} é a prioridade.",
    ],
    [
      "Board's got {calls} calls, {wanted} wanted. Start with {top}.",
      "O quadro tem {calls} chamados, {wanted} procurados. Comece por {top}.",
    ],
  ],
  briefNight: [
    [
      "Night shift: torch on, {calls} open, {wanted} wanted.",
      "Turno da noite: lanterna acesa, {calls} em aberto, {wanted} procurados.",
    ],
  ],
  console: [
    ["All units: {crime} {where}.", "Todas as viaturas: {crime} {where}."],
    ["Dispatch: {crime} {where}. Who's near?", "Central: {crime} {where}. Quem está perto?"],
    ["Priority {p}: {crime} {where}.", "Prioridade {p}: {crime} {where}."],
  ],
  consoleClosed: [
    ["{crime} {where}: closed.", "{crime} {where}: encerrado."],
    ["Clear on {crime} {where}.", "Liberado: {crime} {where}."],
  ],
  cage: [
    ["Shelf {n}. Signed for.", "Prateleira {n}. Assinado."],
    ["Into the cage, shelf {n}.", "Para a cage, prateleira {n}."],
  ],
  cellIn: [
    ["In you go, {name}.", "Para dentro, {name}."],
    ["Mind the gate, {name}.", "Cuidado com o portão, {name}."],
  ],
  cellOut: [
    ["Out you come, {name}. Don't come back.", "Pode sair, {name}. Não volte."],
    ["Time's up, {name}. Your things are at the desk.", "Acabou o tempo, {name}. Suas coisas estão no balcão."],
  ],
} as const;
export type StationLine = keyof typeof STATION_LINES;
export const stationLine = (
  k: StationLine,
  roll: number,
  v: Record<string, string | number> = {},
): [string, string] => {
  const l = STATION_LINES[k];
  const [en, pt] = l[Math.min(l.length - 1, Math.floor(Math.max(0, roll) * l.length))];
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_, n) => String(v[n] ?? ""));
  return [fill(en), fill(pt)];
};
