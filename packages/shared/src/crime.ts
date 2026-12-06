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
/** Long guns (the shotgun, the AK, the sniper, Daybreak): a held-up person fears them more. */
export const BIG_GUNS: readonly string[] = ["shotgun", "ak", "sniper", "daybreak"];
/** Let go: the one holding them up this far off (plan 170: the gun away is fear's to answer). */
export const LET_GO = { far: 12, away: 3000 } as const;
/** One who draws: shots at the one who held them up, then they run. */
export const DRAW = { shots: 3, every: 900, first: 600, hit: 0.45, dmg: 14, reach: 25 } as const;
/** (plan 170 phase 3, F2a) A victim's own call: one who bolted, once clear (ms on); one let go, 20–40 s after — time
 *  to be gone. */
export const OWN_CALL = { bolt: 1200, min: 20_000, max: 40_000, ms: 8000 } as const;
/** (plan 153 phase 0) A runner's call: once out of the robber's sight (or this far), the phone at the ear this long. */
export const RUN_CALL = { far: 30, ms: 5000 } as const;

// ── fear (plan 170 phase 2, F1a) ─────────────────────────────────────────────
// A hold-up isn't one roll any more: a victim's fear (0–1) rises with the muzzle on them and drains when it's off;
// what they do comes of fear against their nerve, moment by moment. The server steps it (features/crime-fear.ts).
/** A person's nerve (0.3–0.92) by what they are — a guard, a farmer, a student — and a little by who (their key):
 *  the same person every day. */
export const NERVE: Record<string, number> = {
  guard: 0.85,
  officer: 0.85,
  bartender: 0.75,
  farmer: 0.7,
  mechanic: 0.68,
  builder: 0.66,
  driver: 0.6,
  cook: 0.55,
  clerk: 0.5,
  cashier: 0.42,
  barista: 0.4,
  teacher: 0.45,
  student: 0.36,
};
export function nerveOf(key: string, job = ""): number {
  const base = NERVE[job] ?? 0.5;
  return Math.max(0.3, Math.min(0.92, base + (hash01(`nerve:${key}`) - 0.5) * 0.2));
}
/** What's on a victim this moment. */
export interface FearIn {
  /** the muzzle's on them (false: off — looked away, lowered, holstered) */
  aimed: boolean;
  /** …at their head */
  head: boolean;
  dist: number;
  big: boolean;
  night: boolean;
  friends: number;
}
export const FEAR = {
  /** the jolt as a gun first comes onto them */
  start: 0.3,
  /** a second, the muzzle on them / off them */
  up: 0.12,
  down: 0.1,
  /** a shouted line (each less than the last), an order, a shot into the air or the ground (once) */
  shout: 0.16,
  order: 0.1,
  shot: 0.4,
  /** shouts are heard this far */
  heard: 20,
} as const;
/** The jolt: a gun on them for the first time. */
export function fearStart(s: FearIn): number {
  return FEAR.start + (s.big ? 0.1 : 0) + (s.dist < 4 ? 0.1 : s.dist > 9 ? -0.06 : 0) + (s.night ? 0.05 : 0);
}
/** Fear a second, as things are: up with the muzzle on them (the head more, close more, a long gun more, the dark
 *  more; friends about less), down with it off (faster far away, and with friends). */
export function fearRate(s: FearIn): number {
  const fr = Math.min(2, Math.max(0, s.friends));
  if (s.aimed)
    return (
      FEAR.up *
      (s.head ? 1.3 : 1) *
      (s.dist < 4 ? 1.5 : s.dist > 9 ? 0.7 : 1) *
      (s.big ? 1.3 : 1) *
      (s.night ? 1.15 : 1) *
      (1 - fr * 0.12)
    );
  return -(FEAR.down * (s.dist > 8 ? 1.8 : 1) + fr * 0.03);
}
export const fearStep = (f: number, s: FearIn, dt: number): number => Math.max(0, Math.min(1, f + fearRate(s) * dt));
/** What a held person's body does: nothing yet (they stand and stare), hands up, on their knees, face down. */
export type Stance = "freeze" | "hands" | "kneel" | "prone";
export const STANCES: readonly Stance[] = ["freeze", "hands", "kneel", "prone"];
/** …from fear against nerve; `order` asks for the next (0 none, 1 kneel, 2 face down): told, they go down sooner. */
export function stanceFor(fear: number, nerve: number, order = 0): Stance {
  const r = fear / Math.max(0.05, nerve);
  if (r < 0.6) return "freeze";
  if ((order >= 2 && r >= 1.25) || (fear >= 0.95 && r >= 1.6)) return "prone";
  if ((order >= 1 && r >= 1) || r >= 1.5) return "kneel";
  return "hands";
}
/** How they seem (the card's word): defiant, wary, scared, terrified. */
export type FearMood = "defiant" | "wary" | "scared" | "terrified";
export function fearMood(fear: number, nerve: number): FearMood {
  const r = fear / Math.max(0.05, nerve);
  return r < 0.6 ? "defiant" : r < 1 ? "wary" : fear < 0.9 ? "scared" : "terrified";
}
/** The hand-over: at the speed of their fear — a stall at 3 s when they're only wary, 0.8 s scared; terrified, they
 *  drop it (300 ms). */
export function handoverMs(fear: number, nerve: number): number {
  if (fear >= 0.9) return 300;
  const r = fear / Math.max(0.05, nerve);
  const k = Math.max(0, Math.min(1, (r - 0.6) / 0.9));
  return Math.round(3000 - 2200 * k);
}
/** The muzzle off them this long (ms), and what they think of: bolt (fear drained under their nerve) or — the few who
 *  carry, with the nerve for it — draw. */
export const OFF_MS = 1200;
export type Carry = "" | "revolver" | "spray";
export function carries(key: string, job = ""): Carry {
  const h = hash01(`carry:${key}`);
  if (job === "guard" || job === "officer") return "revolver";
  if (job === "farmer" || job === "bartender") return h < 0.5 ? "revolver" : "";
  return h < 0.08 ? "revolver" : h < 0.2 ? "spray" : "";
}
/** Whether, the muzzle off them, they go for what they carry. */
export const wouldDraw = (fear: number, nerve: number, c: Carry): boolean =>
  c !== "" && (c === "spray" ? nerve >= 0.45 : nerve >= 0.52) && fear / Math.max(0.05, nerve) < 0.8;
/** Whether they bolt: held, the muzzle off, the fear drained. */
export const wouldBolt = (fear: number, nerve: number): boolean => fear / Math.max(0.05, nerve) < 0.6;
/** Pepper spray: this near, blind this long. */
export const SPRAY = { reach: 4.5, ms: 4000 } as const;
/** A real run: this far, back to their life after this long. */
export const BOLT = { far: 45, ms: 40_000 } as const;
/** The shouted lines (a key each): "Hands up!", "Down!", "Wallet, now!". */
export const SHOUTS: readonly (readonly [string, string])[] = [
  ["Hands up!", "Mãos pra cima!"],
  ["Down! Get down!", "No chão! Deita!"],
  ["Wallet, now!", "A carteira, agora!"],
];
export const SHOUT_EVERY = 1200;
/** A held person's pleading, while they're only wary. */
export const PLEAD_LINES: readonly (readonly [string, string])[] = [
  ["I've got kids…", "Eu tenho filhos…"],
  ["That's all I have, I swear.", "É tudo o que eu tenho, juro."],
  ["You don't have to do this.", "Você não precisa fazer isso."],
  ["Okay, okay… just give me a second.", "Tá, tá… só um segundo."],
  ["Please. Please.", "Por favor. Por favor."],
];
/** One who won't be told (yet). */
export const DEFY_LINES: readonly (readonly [string, string])[] = [
  ["You won't shoot.", "Você não vai atirar."],
  ["Get that thing out of my face.", "Tira isso da minha cara."],
  ["Really? Here?", "Sério? Aqui?"],
];

// ── hold-ups (phase 2, F3a) ──────────────────────────────────────────────────
/** Taking their cash: this near, their hands up; (plan 153) the handover this long — a hand into a pocket, a wad held
 *  out —, called off if the robber steps off (TAKE_REACH + TAKE_SLACK). */
export const TAKE_REACH = 2.2;
export const TAKE_MS = 1200;
export const TAKE_SLACK = 0.8;
/** (F3a) the most a hold-up takes — cash on hand only (the bank's safe). */
export const HOLDUP_CAP = 500;
// ── the take (plan 170 phase 4, F8a) ──────────────────────────────────────────
/** How well-off someone looks — read off their clothes (the look they already have: no new strings). */
export type Wealth = "plain" | "smart" | "rich";
const SMART: Record<string, readonly string[]> = {
  top: ["shirt", "blazer", "turtleneck", "cardigan", "shirttie", "polo"],
  outer: ["coat", "sportcoat"],
  bottom: ["trousers", "chinos", "pleated", "suit", "longskirt"],
  shoes: ["loafers", "chelsea", "flats", "laceboots"],
  extra: ["watch", "necklace", "earrings", "bracelets", "tie"],
};
/** …from their look's JSON (an avatar's layers): each smart thing a point — four, rich; two, smart. */
export function wealthOf(look: string | Record<string, unknown> | null | undefined): Wealth {
  let l: Record<string, unknown> = {};
  try {
    l = typeof look === "string" ? (JSON.parse(look || "{}") as Record<string, unknown>) : (look ?? {});
  } catch {}
  let n = 0;
  for (const [k, list] of Object.entries(SMART)) if (list.includes(String(l?.[k] ?? ""))) n++;
  return n >= 4 ? "rich" : n >= 2 ? "smart" : "plain";
}
/** The wad, by how they look (§): 10–60 plain, 40–160 smart, 150–400 rich. */
export const WAD: Record<Wealth, readonly [number, number]> = { plain: [10, 60], smart: [40, 160], rich: [150, 400] };
/** What a townsperson carries today (§): theirs by day, taken once. */
export function npcWallet(key: string, day: number, w: Wealth = "plain"): number {
  const [lo, hi] = WAD[w];
  return lo + Math.round(hash01(`wallet:${key}:${day}`) * (hi - lo));
}
/** The goods a fence prices: what each is worth (§, at his first price), its name. */
export const GOODS: Record<string, { n: readonly [number, number]; name: readonly [string, string] }> = {
  watch: { n: [40, 120], name: ["watch", "relógio"] },
  phone: { n: [30, 80], name: ["phone", "celular"] },
  jewellery: { n: [80, 300], name: ["jewellery", "joias"] },
};
export const goodWorth = (kind: string, key: string): number => {
  const g = GOODS[kind];
  return g ? g.n[0] + Math.round(hash01(`good:${kind}:${key}`) * (g.n[1] - g.n[0])) : 0;
};
/** What they have on them besides the wad (not the phone): a watch, jewellery — sure if it's worn where you can see
 *  it (the look's `extra`), else by how well-off they are. */
export function carried(key: string, w: Wealth, look: string | Record<string, unknown> | null | undefined): string[] {
  let extra = "";
  try {
    const l = typeof look === "string" ? (JSON.parse(look || "{}") as Record<string, unknown>) : (look ?? {});
    extra = String(l?.extra ?? "");
  } catch {}
  const out: string[] = [];
  const pw = w === "rich" ? 0.8 : w === "smart" ? 0.35 : 0.06;
  const pj = w === "rich" ? 0.6 : w === "smart" ? 0.15 : 0.02;
  if (extra === "watch" || hash01(`has:watch:${key}`) < pw) out.push("watch");
  if (["necklace", "earrings", "bracelets"].includes(extra) || hash01(`has:jewel:${key}`) < pj) out.push("jewellery");
  return out;
}
/** Nearly everyone has a phone — taken, it's goods and there's no call. */
export const hasPhone = (key: string): boolean => hash01(`has:phone:${key}`) < 0.9;
/** The phone asked for after the rest: its own hand-over (ms). Someone down searched: kneeling by them this long. */
export const PHONE_MS = 900;
export const SEARCH_MS = 3000;
// ── (plan 170 phase 14, F9a) Nico and the job ───────────────────────────────────
/** What Nico's asked: work (the list, what he heard of the last job), a tip (today's, its place), the heat (what the
 *  police have — a name, a description, nothing — and how warm the cash is), the tools (the picks made whole, what
 *  the rank carries). At his table: within `reach` m of him. */
export const NICO_TOPICS = ["work", "tip", "heat", "tools"] as const;
export type NicoTopic = (typeof NICO_TOPICS)[number];
export const NICO = { reach: 4.5 } as const;
export const NICO_WORDS: Record<NicoTopic, [string, string]> = {
  work: ["Any work?", "Tem trabalho?"],
  tip: ["Heard anything?", "Ouviu alguma coisa?"],
  heat: ["How hot am I?", "Quão quente estou?"],
  tools: ["I need tools.", "Preciso de ferramentas."],
};
/** The tools of a rank, named (what Nico hands over or vouches for). */
export const RANK_TOOLS: readonly { rank: number; name: [string, string] }[] = [
  { rank: 1, name: ["a bandana", "uma bandana"] },
  { rank: 2, name: ["a set of picks", "um jogo de gazuas"] },
  { rank: 3, name: ["the slim jim", "a haste"] },
  { rank: 3, name: ["the snips", "o alicate"] },
  { rank: 3, name: ["a balaclava", "uma balaclava"] },
  { rank: 4, name: ["the drill", "a furadeira"] },
  { rank: 5, name: ["cold plates at Dino's", "placas frias com o Dino"] },
  { rank: 5, name: ["my back room", "meu quarto dos fundos"] },
];
export const toolsOf = (rank: number, pt: boolean): string[] =>
  RANK_TOOLS.filter((t) => rank >= t.rank).map((t) => t.name[pt ? 1 : 0]);
/** A text from Nico as the burner keeps it. */
export interface NicoText {
  topic: NicoTopic | "warn";
  en: string;
  pt: string;
  at: number;
  way?: { x: number; y: number; name: string };
}

/** (plan 170 phase 13, F10a) A player robbed: hands up, the hand-over takes this long — theirs to break (a step
 *  off, `step` m; the hands down: a draw, at their risk); down, they're searched (SEARCH_MS). The §500 cap and the
 *  pair's half hour stay. */
export const ROB = { ms: 2000, step: 0.8 } as const;
export const SEARCH_ACT = "crime-search";
/** What all of it comes to (§). */
export const goodsWorth = (goods: readonly Good[]): number => goods.reduce((a, g) => a + g.n, 0);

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
// ── the till has people in it (plan 170 phase 5, F3a) ────────────────────────
/** A clerk held up goes by stages: hands up, the drawer opened, bagging it (the drawer's notes seen leaving), "that's
 *  all". */
export type TillStage = "hands" | "open" | "bag" | "done";
export const TILL = {
  /** the drawer: this long to open once they give in */
  open: 1200,
  /** § a second into the bag: terrified … stalling */
  rateMax: 30,
  rateMin: 8,
  /** the muzzle off them this long: the hand drifts to the button (this long to reach it) — or, where there's one and
   *  the nerve for it, the shotgun comes up (a wind-up this long: aim, or a shot, stops it) */
  away: 2000,
  drift: 1500,
  wind: 1400,
  /** a fumble while only wary: every so often, this long */
  fumbleEvery: 6000,
  fumble: 1200,
  /** the longest a robbery runs */
  max: 90_000,
  /** customers this near react; one out of the door calls this long after; one with a phone under a table has it
   *  out after this long, and the call takes this long (seen: a gun on them stops it) */
  customers: 10,
  doorCall: 15_000,
  phoneAfter: 4000,
  phoneMs: 8000,
} as const;
/** How fast the bag fills (§/s): by the clerk's fear against their nerve — and half with the gun only out, nothing
 *  with it away. */
export function tillRate(fear: number, nerve: number, gun: boolean, aimed: boolean): number {
  if (!gun) return 0;
  const k = Math.max(0, Math.min(1, (fear / Math.max(0.05, nerve) - 0.6) / 0.6));
  return (TILL.rateMin + (TILL.rateMax - TILL.rateMin) * k) * (aimed ? 1 : 0.5);
}
/** The places with a shotgun under the counter: the bar's, and a few others (by the building). */
export const hasShotgun = (building: string): boolean => building === "bar" || hash01(`shotgun:${building}`) < 0.14;
/** A clerk's shotgun: two shots, heavier than a townsperson's revolver. */
export const SHOTGUN = { shots: 2, every: 1300, first: 500, hit: 0.6, dmg: 34, reach: 14 } as const;
/** The safe under the counter (rank 4): the clerk won't open it — the drill, this long, loud. */
export const SAFE = { rank: 4, ms: 25_000, reach: 3.5 } as const;
export const DRILL_ACT = "crime-drill";
export function safeCash(building: string, day: number): number {
  return 400 + Math.round(hash01(`safe:${building}:${day}`) * 800);
}
/** What a customer does when the gun comes out: down on the floor, out of the door (a call after), a phone out
 *  under a table. */
export type CustomerDoes = "down" | "door" | "phone";
export function customerDoes(key: string, day: number): CustomerDoes {
  const h = hash01(`customer:${key}:${day}`);
  return h < 0.55 ? "down" : h < 0.8 ? "door" : "phone";
}
/** A clerk's lines by the moment. */
export const TILL_LINES = {
  open: [
    ["Okay — okay. I'm opening it.", "Tá — tá bom. Tô abrindo."],
    ["Don't shoot. It's opening.", "Não atira. Tá abrindo."],
  ],
  stall: [
    ["It sticks, this drawer…", "Essa gaveta emperra…"],
    ["My hands are shaking, give me a second.", "Minha mão tá tremendo, só um segundo."],
    ["There's not much today, honest.", "Hoje não tem muito, juro."],
  ],
  done: [
    ["That's all. That's all there is.", "É tudo. É tudo o que tem."],
    ["It's empty. Go.", "Tá vazio. Vai embora."],
  ],
  caught: [
    ["I wasn't — I wasn't doing anything!", "Eu não — eu não tava fazendo nada!"],
    ["Okay! Hands where you can see them!", "Tá! Mãos onde dá pra ver!"],
  ],
  gun: [
    ["Not in my place.", "Na minha casa, não."],
    ["Wrong counter, friend.", "Balcão errado, amigo."],
  ],
} as const;

/** (plan 153 phase 3) The police's way there after the alarm (a rough ~s on the bag's card): the alarm's own wait, then
 *  this many m a second from the station (a car's in-town pace), at least `min`. */
export const POLICE_ETA = { alarm: 8000, speed: 14, min: 15_000 } as const;
export function policeEta(alarmMs: number, distFromStation: number): number {
  return Math.max(POLICE_ETA.min, alarmMs + (distFromStation / POLICE_ETA.speed) * 1000);
}
/** (plan 153 F1a) The loot sack's size for what's in it (0 empty … 1 bulging): a share of §1500, eased. */
export const sackFill = (n: number): number => Math.max(0, Math.min(1, Math.sqrt(Math.max(0, n) / 1500)));
/** (plan 170 phase 6) The sack as a thing: full, the sprint's this much slower; over the shoulder from this fill; down,
 *  it falls where they fell — a Drop of this item (its fill in `loaded`, 0–255), anyone's within reach, gone after `ms`. */
export const SACK = {
  item: "sack",
  slow: 0.15,
  shoulder: 0.45,
  reach: 2.6,
  ms: 10 * 60_000,
  bigRank: 4,
  big: 0.5,
} as const;
/** (phase 15: a Safecracker's bigger sack — the same § slows them half as much) */
export const sackSlow = (n: number, rank = 1): number =>
  1 - SACK.slow * sackFill(n) * (rank >= SACK.bigRank ? SACK.big : 1);
/** Stay this near the clerk (m) or the bag's done. */
export const BAG_REACH = 7;
/** The longest a robbery runs (ms) — the clerk's done after that. */
export const BAG_MAX_MS = 40_000;

// ── locks (phase 4, F6a) ─────────────────────────────────────────────────────
/** The lockpick: the pins to set, by the job's rank (1–5: fewer as you rank up), and the sweet spot's width
 *  (0–1 of the pick's turn). The client plays it; the server's told it's open (no anticheat for now). */
export const PICK = { pins: [4, 4, 3, 3, 2] as const, sweet: [0.1, 0.12, 0.14, 0.16, 0.18] as const, reach: 2.4 };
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
/** (plan 170 phase 9, F6a) What an order pays, whole: by the kind, its age, its lock, how far it is from the yard —
 *  §200–900; a hot one half as much again. */
export const KIND_PAY: Record<string, number> = {
  hatch: 260,
  sedan: 320,
  estate: 340,
  pickup: 300,
  van: 420,
  offroad: 620,
};
export function orderBase(kind: string, old: boolean, pins: number, dist: number, hot: boolean): number {
  const n = (KIND_PAY[kind] ?? 300) * (old ? 0.85 : 1.15) + (pins - 3) * 25 + Math.min(120, dist * 0.08);
  return Math.max(200, Math.min(900, Math.round((n * (hot ? HOT.pay : 1)) / 10) * 10));
}
/** Hot orders (rank 3): one in three of the list — the owner's by it (there a while, away a while: a wait, or a gun on
 *  them), a ten-minute clock, a tracker to pull (under the seat, at a stop) within three minutes of driving off or the
 *  police are told where it is. */
export const HOT = {
  rank: 3,
  share: 0.34,
  pay: 1.5,
  ms: 10 * 60_000,
  tracker: 3 * 60_000,
  pullMs: 2000,
  /** the owner: by the car this long, away this long; sees a break-in within; held this long once a gun's been on
   *  them; their call this long after they're let go */
  there: 180_000,
  away: 120_000,
  sees: 16,
  held: 25_000,
  call: 30_000,
} as const;
export const OWNER_ID = "crook:owner:";
export const OWNER_LINES = {
  mine: [
    ["Hey! That's my car!", "Ei! Esse carro é meu!"],
    ["Get away from it! I'm calling the police!", "Sai de perto! Vou chamar a polícia!"],
  ],
  held: [
    ["Take it — just take it.", "Leva — pode levar."],
    ["The keys are in my coat… please.", "A chave tá no casaco… por favor."],
  ],
} as const;
/** No marker on an order's car till it's been looked at: within this far, this long; till then its place is only
 *  this near the truth. */
export const SEEN = { reach: 30, ms: 1000, blur: 40 } as const;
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
export const orderPay = (base: number, cond: number, kind = ""): number =>
  cond < 0.33 ? (SCRAP[kind] ?? 0) : Math.round(base * cond);
/** (plan 170 phase 10, F7a) Under a third it's scrap: paid by its weight, whatever the order said. */
export const SCRAP: Record<string, number> = { hatch: 40, sedan: 50, estate: 55, pickup: 60, van: 70, offroad: 80 };
/** What Dino finds wrong with a car, walking round it: each fault its share off the price and his word for it. */
export interface Fault {
  key: string;
  off: number;
  line: readonly [string, string];
}
const ZONE_LINES: readonly (readonly [string, string])[] = [
  ["the front's pushed in", "a frente tá amassada"],
  ["the back's stove in", "a traseira tá afundada"],
  ["the left side's creased", "a lateral esquerda tá riscada"],
  ["the right side's creased", "a lateral direita tá riscada"],
  ["the roof's dented", "o teto tá amassado"],
];
/** the parts' bits read here (shared car/damage.ts PART, WRECK — copied: this file doesn't carry the car's) */
const P = {
  lamps: 16 | 32 | 64 | 128,
  screenCrack: 256,
  screenGone: 1 << 17,
  rearCrack: 1 << 18,
  rearGone: 1 << 19,
  sideCrack: (1 << 20) | (1 << 21) | (1 << 22) | (1 << 23),
  sideGone: (1 << 24) | (1 << 25) | (1 << 26) | (1 << 27) | 1024 | 2048,
  flats: 4096 | 8192 | 16384 | 32768,
  engine: 65536,
  mirrors: 4 | 8,
  bumper: 1 | 2,
} as const;
const bits = (n: number) => {
  let c = 0;
  for (let b = n >>> 0; b; b &= b - 1) c++;
  return c;
};
export function faults(
  d: { zones: readonly number[]; parts?: number; wreck: number; fire: number },
  o: { grime?: number; holes?: number; window?: boolean } = {},
): Fault[] {
  const out: Fault[] = [];
  const add = (key: string, off: number, en: string, pt: string) => {
    if (off > 0.004) out.push({ key, off: Math.round(off * 1000) / 1000, line: [en, pt] });
  };
  if (d.fire >= 2) return [{ key: "fire", off: 1, line: ["it's burnt out", "tá queimado"] }];
  if (d.fire === 1) add("smoke", 0.3, "the engine's smoking", "o motor tá fumando");
  d.zones.forEach((z, i) => {
    if (z > 0.04)
      add(
        `zone${i}`,
        (z * 1.6) / Math.max(1, d.zones.length),
        ZONE_LINES[i]?.[0] ?? "a dent",
        ZONE_LINES[i]?.[1] ?? "um amassado",
      );
  });
  const off = bits(d.wreck);
  if (off)
    add(
      "wreck",
      off * 0.08,
      off > 1 ? `${off} pieces hanging off or gone` : "a piece hanging off",
      off > 1 ? `${off} peças penduradas ou faltando` : "uma peça pendurada",
    );
  const p = d.parts ?? 0;
  if (p & P.engine) add("engine", 0.25, "the engine's dead", "o motor morreu");
  const screen = p & P.screenGone ? 0.06 : p & P.screenCrack ? 0.03 : 0;
  add(
    "screen",
    screen,
    p & P.screenGone ? "the screen's gone" : "the screen's cracked",
    p & P.screenGone ? "o para-brisa já era" : "o para-brisa tá trincado",
  );
  const glass =
    bits(p & P.sideGone) * 0.04 + bits(p & P.sideCrack) * 0.015 + (p & P.rearGone ? 0.05 : p & P.rearCrack ? 0.02 : 0);
  add("glass", glass, "glass out", "vidro quebrado");
  if (o.window) add("window", 0.15, "you came in through the window", "você entrou pelo vidro");
  add(
    "lamps",
    bits(p & P.lamps) * 0.03,
    bits(p & P.lamps) > 1 ? "lamps out" : "a lamp's out",
    bits(p & P.lamps) > 1 ? "faróis quebrados" : "um farol quebrado",
  );
  add(
    "tyres",
    bits(p & P.flats) * 0.04,
    bits(p & P.flats) > 1 ? "tyres flat" : "a tyre's flat",
    bits(p & P.flats) > 1 ? "pneus furados" : "um pneu furado",
  );
  add("trim", bits(p & P.mirrors) * 0.015 + (p & P.bumper ? 0.03 : 0), "trim knocked off", "acabamento arrancado");
  add("holes", Math.min(0.15, (o.holes ?? 0) * 0.02), "bullet holes", "furos de bala");
  if ((o.grime ?? 0) > 0.6) add("dirt", 0.03, "it's filthy", "tá imundo");
  return out.sort((a, b) => b.off - a.off);
}
/** A car's condition from what's wrong with it (0–1). */
export const faultsCond = (f: readonly Fault[]): number =>
  Math.max(0, Math.min(1, 1 - f.reduce((a, x) => a + x.off, 0)));
// ── (plan 170 phase 12, F5a) the mask: unknown, till seen ───────────────────────
/** A covered face: the bandana (over the nose; anyone hired) and the balaclava (a Wheelman's). On or off is a 1 s
 *  act — seen putting it on (a townsperson within `npc` m, an officer within `cop`, the way clear), it hides nothing.
 *  Covered at the crime, the call's a description, not a name. A covered face frightens before the gun's out
 *  (`fear` on what a victim or a clerk starts at). */
export const MASK = { ms: 1000, npc: 12, cop: 30, fear: 0.12 } as const;
export const MASK_ACT = "crime-mask";
export const MASKS = {
  bandana: { code: 1, rank: 1, name: ["bandana", "bandana"] },
  balaclava: { code: 2, rank: 3, name: ["balaclava", "balaclava"] },
} as const;
export type MaskKind = keyof typeof MASKS;
export const maskOfCode = (c: number): MaskKind | "" => (c === 1 ? "bandana" : c === 2 ? "balaclava" : "");
/** Nico's back room (rank 5): within `r` m of him upstairs in the Bar, unseen, the stars fall `k` times as fast. */
export const BACK_ROOM = { rank: 5, r: 5, k: 2 } as const;

/** (plan 170 phase 10) Cold plates (rank 5): fitted front and back before the drive — this long — and the car's
 *  never on the board. Dino has the law in sight within this far of the yard. */
export const PLATES = { rank: 5, ms: 4000, reach: 4.5 } as const;
export const PLATES_ACT = "crime-plates";
export const YARD_WATCH = 70;

// ── what's hot, and the fence (phase 8) ──────────────────────────────────────
/** The fence keeps this share of what's cleaned (F4a: flat — and he won't touch it while you have stars). */
export const FENCE_CUT = 0.15;
/** (plan 170 phase 11, F8a) …by its heat now: how long since the last of it was taken — 35% within ten minutes, a
 *  quarter within the hour, 15% within the day, 10% after. */
export const HEAT: readonly { under: number; cut: number; line: readonly [string, string] }[] = [
  { under: 10 * 60_000, cut: 0.35, line: ["Still warm, this. Thirty-five.", "Isso ainda tá quente. Trinta e cinco."] },
  {
    under: 60 * 60_000,
    cut: 0.25,
    line: ["They're still looking for it. A quarter.", "Ainda tão procurando. Um quarto."],
  },
  { under: 24 * 3_600_000, cut: FENCE_CUT, line: ["Fifteen. As always.", "Quinze. Como sempre."] },
  { under: Number.POSITIVE_INFINITY, cut: 0.1, line: ["Cold as the yard. Ten.", "Frio que nem o pátio. Dez."] },
];
export const heatOf = (ageMs: number) => HEAT.find((h) => ageMs < h.under) ?? HEAT[HEAT.length - 1];
export const fenceCut = (ageMs: number): number => heatOf(ageMs).cut;
/** What he gives for a thing: a share of its worth — a better one from rank 4. */
export const GOOD_PRICE = { plain: 0.6, better: 0.8, rank: 4 } as const;
export const goodPrice = (g: Good, rank: number): number =>
  Math.round(g.n * (rank >= GOOD_PRICE.rank ? GOOD_PRICE.better : GOOD_PRICE.plain));
/** The most he'll take off one person in a day (§ of hot cash cleaned and goods' worth), by rank. */
export const FENCE_DAY: readonly number[] = [400, 800, 1500, 3000, 6000];
export const fenceDay = (rank: number): number => FENCE_DAY[Math.max(0, Math.min(FENCE_DAY.length - 1, rank - 1))];
/** (plan 153 F5a) A change of clothes at your own wardrobe, no officer seeing you: one star off. */
export const CHANGE_STARS = 1;
/** (plan 153 phase 5) The chop shop's delivery: Dino walks round the car (ms), names its %, the car's pulled in (ms), the
 *  roll-up shut after (ms). */
export const DELIVER = { look: 3000, fault: 1500, faults: 5, pull: 2400, shut: 1600 } as const;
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
  /** (plan 170 phase 9) hot: its owner about, a tracker in it; seen: I've looked at it — `x`,`y` are true (till then
   *  only near) */
  hot?: boolean;
  seen?: boolean;
}
/** The burner (crime:board): the contact's list, my rank's reach. */
export interface CrimeBoard {
  orders: CrimeOrder[];
  /** the rank orders open at */
  ordersAt: number;
  /** (plan 153 phase 6) the contact's tips (rank 1 up): today's fattest till (a building's name), a mark with a fat
   *  wallet (a townsperson's name and where they live or work) */
  tips?: {
    till: string;
    mark: string;
    markAt: string;
    /** (plan 170 phase 14) where each is: the till's door, the mark's place — a waypoint's */
    tillXY?: { x: number; y: number };
    markXY?: { x: number; y: number };
  } | null;
}
/** What the server tells me of my crimes (`crime`). */
export interface CrimeSelf {
  /** hot cash (§): the fence makes it clean */
  hot: number;
  /** the order I took (its id) */
  order: string;
  /** a robbery under way: the bag so far, the till's left, where the clerk is; (plan 153) filling at this share now
   *  (1 aimed, .5 out, 0 holstered), the police's rough arrival (server ms) */
  bag: {
    n: number;
    left: number;
    x: number;
    y: number;
    rate?: number;
    eta?: number;
    /** (plan 170 phase 5) the clerk's stage and how they seem; their hand drifting to the button; the shotgun coming
     *  up; customers with a phone out (their ids); the safe: 0 none for me, 1 to drill, 2 done */
    stage?: TillStage;
    mood?: FearMood;
    button?: boolean;
    gun?: boolean;
    phoning?: string[];
    safe?: number;
  } | null;
  /** (plan 170 phase 5) the safe's drill under way: done at, how long */
  drill?: { until: number; ms: number } | null;
  /** (plan 153) a handover under way: from whom (an NPC's id), done at (server ms) */
  take?: { npc: string; until: number; ms?: number } | null;
  /** (plan 153 phase 5) my order's car's condition now (0–1; -1: not known — parked, not looked at) */
  cond?: number;
  /** (plan 153 phase 5) a delivery under way: its stage ("look" Dino walks round, "pull" in it goes) and the % named */
  deliver?: {
    stage: "look" | "pull";
    pct: number;
    /** (plan 170 phase 10) what Dino's named so far: his word, the § off */
    faults?: { line: readonly [string, string]; n: number }[];
    /** what it comes to */
    pay?: number;
  } | null;
  /** (plan 170 phase 11) the fence today: what he'll still take off me (§), his cut on my cash as hot as it is now */
  fence?: { left: number; cut: number };
  /** (phase 12) my face covered ("": bare); seen pulling it on (it hides nothing); lying low in Nico's back room */
  mask?: MaskKind | "";
  maskSeen?: boolean;
  lyingLow?: boolean;
  /** (plan 170 phase 10) cars with my cold plates on (their objects); fitting them (done at) */
  cold?: string[];
  plating?: { until: number; ms: number } | null;
  /** cars I may open (picked) / start (hotwired): object or vehicle ids */
  picked: string[];
  wired: string[];
  /** (plan 170 phase 9) a hot car's tracker: the police told at `until` unless it's pulled (`pulling`: done at) */
  track?: { until: number; pulled: boolean; pulling?: number } | null;
  /** (plan 170 phase 7) the picks left of my set; the slim jim feeling for the rod (done at) */
  picks?: number;
  slim?: { until: number; ms: number } | null;
  /** (plan 170 phase 0) the townspeople I hold up now (their ids) who'd hand over: the take's prompt is mine alone */
  held?: string[];
  /** (plan 170 phase 2) everyone with my gun on them: how their body is, how they seem, whether they've given */
  victims?: { id: string; stance: Stance; mood: FearMood; taken: boolean; phone?: boolean }[];
  /** (plan 170 phase 4) the goods on me (the fence prices them), a search of someone down under way */
  goods?: Good[];
  search?: { npc: string; until: number } | null;
  /** (phase 13) a player I'm robbing: the hand-over (2 s) or, down, the search (3 s) */
  rob?: { sid: string; name: string; until: number; ms: number; down: boolean } | null;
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
