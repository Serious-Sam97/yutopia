// The criminal's work (docs/plan/147-criminal.md): hold-ups (F3a: cash on hand only, up to §500 a hold-up), store
// robbery (a till's clerk fills the bag while you stay), cars stolen to order (F6a: the lockpick and the hotwire,
// delivered undamaged to the chop shop), and getting away — what's taken is hot till the fence makes it clean cash.
// Hired by the contact upstairs in the Bar (F4a), jobs on a burner in the phone's Jobs app. No drugs (F8a); melee is
// its own plan (F7): hold-ups here are at gunpoint. Every crime goes through the law's hooks (plan 146). The
// world-server decides all of it (features/crime.ts); the client draws.

import { CHOP_SHOP } from "./grounds.ts";

export { CHOP_SHOP };

// ── places ───────────────────────────────────────────────────────────────────
/** (F4a) The contact: upstairs in the Bar (its function room — the back room), by the sofa. `storey` 1 of the bar's
 *  space (jobs.ts JobPlace `space:bar:1`). */
export const CONTACT = { key: "bar", storey: 1, x: 450.8, y: -391.4, a: 0, name: "Nico" } as const;
/** The fence: by the chop shop's door in the woods past the farm, out on the land. */
export const FENCE = { x: CHOP_SHOP.door.x + 2.2, y: CHOP_SHOP.door.z - 1.2, a: -Math.PI / 2, name: "Dino" } as const;
export const FENCE_REACH = 2.6;
/** A car's delivered here: stopped in the chop shop's yard, its thief at the wheel. */
export const inChopYard = (x: number, y: number): boolean =>
  x >= CHOP_SHOP.yard.x0 && x <= CHOP_SHOP.yard.x1 && y >= CHOP_SHOP.yard.z0 && y <= CHOP_SHOP.yard.z1;
/** The NPCs of this plan (the law's officers are `cop:N`): their ids in state.npcs. */
export const CONTACT_ID = "crook:contact";
export const FENCE_ID = "crook:fence";

// ── a gun on someone (phase 1) ───────────────────────────────────────────────
/** Aiming (a gun out, MV_AIM) at someone this near, held this long: they react (an NPC by temper, a player told). */
export const AIM_REACH = 12;
/** …within this far of the aim's line (m: a body's width and a hand's shake) */
export const AIM_SLACK = 0.9;
export const AIM_MS = 700;
/** Whether a gun at (ax, ay) aimed along `yaw` (atan2 of y, x) is on someone at (tx, ty): ahead, in reach, near the
 *  line. */
export function aimedAt(ax: number, ay: number, yaw: number, tx: number, ty: number, reach = AIM_REACH): boolean {
  const dx = tx - ax;
  const dy = ty - ay;
  const along = dx * Math.cos(yaw) + dy * Math.sin(yaw);
  if (along <= 0.3 || along > reach) return false;
  const across = Math.abs(-dx * Math.sin(yaw) + dy * Math.cos(yaw));
  return across <= AIM_SLACK + along * 0.03;
}
/** An NPC at gunpoint, by temper: hands up (most), runs, or — a few — draws a gun of their own. */
export type Temper = "comply" | "run" | "draw";
/** (plan 153 phase 2) What a held-up townsperson weighs: the gun (a long one scares more), how near it is, the dark,
 *  and friends about (more nerve). */
export interface TemperSay {
  big: boolean;
  dist: number;
  night: boolean;
  friends: number;
}
export const TEMPER_PLAIN: TemperSay = { big: false, dist: 6, night: false, friends: 0 };
/** Long guns (the shotgun, the AK, the sniper, Daybreak): a held-up person's more likely to do as told. */
export const BIG_GUNS: readonly string[] = ["shotgun", "ak", "sniper", "daybreak"];
/** Their temper today, as things are (plan 153 phase 2: no longer the same every day, whatever's pointed at them). Plain
 *  (TEMPER_PLAIN): comply 65%, run 25%, draw 10%, as plan 147's. */
export function temperFor(key: string, day: number, s: TemperSay = TEMPER_PLAIN): Temper {
  const h = hash01(`temper:${key}:${day}`);
  const comply = Math.max(
    0.3,
    Math.min(
      0.92,
      0.65 +
        (s.big ? 0.12 : 0) +
        (s.dist < 3.5 ? 0.08 : s.dist > 9 ? -0.08 : 0) -
        (s.night ? 0.06 : 0) -
        Math.min(2, s.friends) * 0.06,
    ),
  );
  // (of the rest: a run, more by night; a draw, more with friends near and no big gun on them)
  const draw = Math.max(0.02, Math.min(0.25, 0.1 + Math.min(2, s.friends) * 0.04 - (s.big ? 0.05 : 0)));
  return h < comply ? "comply" : h < 1 - draw ? "run" : "draw";
}
/** Hands up this long (an NPC), then they let them down — and phone the police. */
export const HANDS_MS = 20_000;
/** (plan 153 phase 2) Let go early: the one holding them up this far off, or their gun away this long. */
export const LET_GO = { far: 12, away: 3000 } as const;
/** One who draws: shots at the one who held them up, then they run. */
export const DRAW = { shots: 3, every: 900, first: 600, hit: 0.45, dmg: 14, reach: 25 } as const;
/** (plan 153 phase 0) A runner's call: once out of the robber's sight (or this far), the phone at the ear this long. */
export const RUN_CALL = { far: 30, ms: 5000 } as const;

// ── hold-ups (phase 2, F3a) ──────────────────────────────────────────────────
/** Taking their cash: this near, their hands up; (plan 153) the handover this long — a hand into a pocket, a wad held
 *  out —, called off if the robber steps off (TAKE_REACH + TAKE_SLACK). */
export const TAKE_REACH = 2.2;
export const TAKE_MS = 1200;
export const TAKE_SLACK = 0.8;
/** (F3a) the most a hold-up takes — cash on hand only (the bank's safe). */
export const HOLDUP_CAP = 500;
/** What a townsperson carries today (§): theirs by day, taken once. */
export function npcWallet(key: string, day: number): number {
  return 20 + Math.round(hash01(`wallet:${key}:${day}`) * 140);
}

// ── store robbery (phase 3) ──────────────────────────────────────────────────
/** The NPC jobs at a till or counter that keep cash: a gun on them at work is a robbery. */
export const TILL_JOBS: readonly string[] = ["cashier", "clerk", "bartender", "cook", "barista"];
/** Buildings whose clerks aren't a till's (the law's, the clinic's, the HQ's, the hall's). */
export const NO_TILL: readonly string[] = ["station", "clinic", "hq", "hall", "depot", "east", "south"];
/** A till's cash today (§): refilled every day. */
export function tillCash(building: string, day: number): number {
  return 300 + Math.round(hash01(`till:${building}:${day}`) * 600);
}
/** The bag fills this fast while you stay near (§ a second), till the till's empty. */
export const BAG_RATE = 30;
/** (plan 153 phase 3) …at this share of it by the gun: aimed at them all of it, out half, holstered none. */
export function bagRate(gun: boolean, aimed: boolean): number {
  return !gun ? 0 : aimed ? BAG_RATE : BAG_RATE / 2;
}
/** (plan 153 phase 3) The police's way there after the alarm (a rough ~s on the bag's card): the alarm's own wait, then
 *  this many m a second from the station (a car's in-town pace), at least `min`. */
export const POLICE_ETA = { alarm: 8000, speed: 14, min: 15_000 } as const;
export function policeEta(alarmMs: number, distFromStation: number): number {
  return Math.max(POLICE_ETA.min, alarmMs + (distFromStation / POLICE_ETA.speed) * 1000);
}
/** (plan 153 F1a) The loot sack's size for what's in it (0 empty … 1 bulging): a share of §1500, eased. */
export const sackFill = (n: number): number => Math.max(0, Math.min(1, Math.sqrt(Math.max(0, n) / 1500)));
/** Stay this near the clerk (m) or the bag's done. */
export const BAG_REACH = 7;
/** The longest a robbery runs (ms) — the clerk's done after that. */
export const BAG_MAX_MS = 40_000;

// ── locks (phase 4, F6a) ─────────────────────────────────────────────────────
/** The lockpick: the pins to set, by the job's rank (1–5: fewer as you rank up), and the sweet spot's width
 *  (0–1 of the pick's turn). The client plays it; the server's told it's open (no anticheat for now). */
export const PICK = { pins: [4, 4, 3, 3, 2] as const, sweet: [0.1, 0.12, 0.14, 0.16, 0.18] as const, reach: 2.4 };
/** The hotwire: held this long under the dash, then it starts. */
export const HOTWIRE_MS = 3000;
/** (plan 153 phase 4) …in three beats: the wires stripped, two coughs of the starter, then it catches. Let go: a spark
 *  and back to the start of the beat you were in. */
export const HOTWIRE_BEATS = [0.4, 0.62, 0.84] as const;
export type WireBeat = "strip" | "cough1" | "cough2" | "catch";
export function wireBeat(k: number): WireBeat {
  return k < HOTWIRE_BEATS[0] ? "strip" : k < HOTWIRE_BEATS[1] ? "cough1" : k < HOTWIRE_BEATS[2] ? "cough2" : "catch";
}
/** Where a beat starts (0–1): let go, it drops back there. */
export function beatStart(k: number): number {
  let s = 0;
  for (const b of HOTWIRE_BEATS) if (k >= b) s = b;
  return s;
}
/** (plan 153 F3a) The lockpick's picks are free each try; a failure (out of picks) sets off the car's alarm. The kneel
 *  at the door: busy this while picking. */
export const PICK_BUSY = "picklock";

// ── cars to order (phase 5) ──────────────────────────────────────────────────
/** The colours' names (lot.ts CAR_COLOURS, by index). */
export const CAR_COLOUR_NAMES: readonly (readonly [string, string])[] = [
  ["beige", "bege"],
  ["maroon", "vinho"],
  ["slate blue", "azul-ardósia"],
  ["white", "branco"],
  ["black", "preto"],
  ["brown", "marrom"],
  ["grey", "cinza"],
  ["green", "verde"],
  ["orange", "laranja"],
];
/** The kinds an order asks for (a car, not a bus, a plough, a bike). */
export const ORDER_KINDS: readonly string[] = ["sedan", "estate", "hatch", "van", "offroad", "pickup"];
export const KIND_NAMES: Record<string, readonly [string, string]> = {
  sedan: ["sedan", "sedã"],
  estate: ["estate", "perua"],
  hatch: ["hatchback", "hatch"],
  van: ["van", "van"],
  offroad: ["SUV", "SUV"],
  pickup: ["pickup", "picape"],
};
/** The contact's list: this many at once (rank 2 up), a new one after one's done or lapses. */
export const ORDERS = 3;
export const ORDER_RANK = 2;
/** Delivered within this long of taking it (ms). */
export const ORDER_MS = 20 * 60_000;
/** An order's pay (§, base: by rank and the economy's scale) at full condition; its XP. */
export const ORDER_PAY = 450;
export const ORDER_XP = 30;
/** A car's condition (0–1) from its damage (car/damage.ts): its dents, what's come off, fire. */
export function condition(d: { zones: readonly number[]; wreck: number; fire: number }): number {
  if (d.fire >= 2) return 0;
  const dents = d.zones.reduce((a, z) => a + z, 0) / Math.max(1, d.zones.length);
  let off = 0;
  for (let b = d.wreck; b; b &= b - 1) off++;
  return Math.max(0, Math.min(1, 1 - dents * 1.6 - off * 0.08 - (d.fire === 1 ? 0.3 : 0)));
}
/** What an order pays at a condition: under a third, nothing (the contact won't take a wreck). */
export const orderPay = (base: number, cond: number): number => (cond < 0.33 ? 0 : Math.round(base * cond));

// ── what's hot, and the fence (phase 8) ──────────────────────────────────────
/** The fence keeps this share of what's cleaned (F4a: flat — and he won't touch it while you have stars). */
export const FENCE_CUT = 0.15;
/** (plan 153 F5a) A change of clothes at your own wardrobe, no officer seeing you: one star off. */
export const CHANGE_STARS = 1;
/** (plan 153 phase 5) The chop shop's delivery: Dino walks round the car (ms), names its %, the car's pulled in (ms), the
 *  roll-up shut after (ms). */
export const DELIVER = { look: 3000, pull: 2400, shut: 1600 } as const;
/** Inside the shed: where a delivered car's pulled to (x, z on the land; heading). */
export const CHOP_INSIDE = { x: CHOP_SHOP.door.x, z: CHOP_SHOP.door.z + 6, a: Math.PI / 2 } as const;
/** XP: a hold-up, a robbery, cleaned at the fence (a share of each §100). */
export const XP = { holdup: 8, robbery: 15, fence: 2 } as const;

// ── words (plan 153 phase 1–2, 6: EN + PT) ───────────────────────────────────
/** A held-up townsperson's line as the hands go up. */
export const HANDS_LINES: readonly (readonly [string, string])[] = [
  ["Easy, easy!", "Calma, calma!"],
  ["Don't shoot!", "Não atira!"],
  ["Okay, okay — take it!", "Tá bom, tá bom — leva!"],
  ["Please, I've got kids!", "Por favor, tenho filhos!"],
];
/** A clerk told to fill the bag. */
export const CLERK_LINES: readonly (readonly [string, string])[] = [
  ["All right, all right!", "Tá, tá bom!"],
  ["It's all there is!", "É tudo o que tem!"],
  ["Just don't hurt anyone!", "Só não machuca ninguém!"],
];
/** The contact, Nico, when someone's near (his barks). */
export const NICO_BARKS: readonly (readonly [string, string])[] = [
  ["Keep your voice down.", "Fala baixo."],
  ["You didn't see me.", "Você não me viu."],
  ["Got something for me?", "Tem algo pra mim?"],
  ["The list changes by the hour.", "A lista muda de hora em hora."],
];
/** The fence, Dino, at his barrel. */
export const DINO_BARKS: readonly (readonly [string, string])[] = [
  ["Cold one tonight.", "Noite fria."],
  ["Bring it clean, leave it clean.", "Traz limpo, leva limpo."],
  ["Nobody followed you, right?", "Ninguém te seguiu, né?"],
  ["Fifteen percent. Always.", "Quinze por cento. Sempre."],
];
/** One of a list, picked by a seed. */
export const lineOf = <T>(list: readonly T[], seed: string): T => list[Math.floor(hash01(seed) * list.length)];

// ── the wire ─────────────────────────────────────────────────────────────────
/** An order on the contact's list. */
export interface CrimeOrder {
  id: string;
  /** the car: its object's id (parked) — its vehicle's `car:<obj>` once driven (Vehicle.obj) */
  obj: string;
  /** the car's kind and colour (CAR_COLOUR_NAMES's index) */
  kind: string;
  colour: number;
  /** where it was last seen: the building it's near (its name — "" none: its spot), named on the client (plan 153) */
  where: string;
  x: number;
  y: number;
  pay: number;
  /** taken by me (its time left: until, ms) */
  mine: boolean;
  until: number;
}
/** The burner (crime:board): the contact's list, my rank's reach. */
export interface CrimeBoard {
  orders: CrimeOrder[];
  /** the rank orders open at */
  ordersAt: number;
  /** (plan 153 phase 6) the contact's tips (rank 1 up): today's fattest till (a building's name), a mark with a fat
   *  wallet (a townsperson's name and where they live or work) */
  tips?: { till: string; mark: string; markAt: string } | null;
}
/** What the server tells me of my crimes (`crime`). */
export interface CrimeSelf {
  /** hot cash (§): the fence makes it clean */
  hot: number;
  /** the order I took (its id) */
  order: string;
  /** a robbery under way: the bag so far, the till's left, where the clerk is; (plan 153) filling at this share now
   *  (1 aimed, .5 out, 0 holstered), the police's rough arrival (server ms) */
  bag: { n: number; left: number; x: number; y: number; rate?: number; eta?: number } | null;
  /** (plan 153) a handover under way: from whom (an NPC's id), done at (server ms) */
  take?: { npc: string; until: number } | null;
  /** (plan 153 phase 5) my order's car's condition now (0–1; -1: not known — parked, not looked at) */
  cond?: number;
  /** (plan 153 phase 5) a delivery under way: its stage ("look" Dino walks round, "pull" in it goes) and the % named */
  deliver?: { stage: "look" | "pull"; pct: number } | null;
  /** cars I may open (picked) / start (hotwired): object or vehicle ids */
  picked: string[];
  wired: string[];
  /** (plan 170 phase 0) the townspeople I hold up now (their ids): the take's prompt is mine alone */
  held?: string[];
}
/** To the one held up (a player): who has a gun on them. */
export interface CrimeAimed {
  by: string;
  sid: string;
}

// ── kept (plan 170 phase 1, F11a) ────────────────────────────────────────────
/** Something taken that isn't cash: what it is, what the fence would give (§), when it was taken (ms). */
export interface Good {
  kind: string;
  n: number;
  at: number;
}
/** What the API keeps of a criminal: hot cash (and when it was last added to — its heat), the goods. */
export interface CrimeKept {
  hot: number;
  hotAt: number;
  goods: Good[];
}
/** The town's day, kept: the wallets emptied (townspeople's keys), each till's cash left (by building). */
export interface CrimeDay {
  wallets: string[];
  tills: Record<string, number>;
}
export const GOODS_MAX = 40;

/** A hash of a string to 0–1 (the same everywhere). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}
