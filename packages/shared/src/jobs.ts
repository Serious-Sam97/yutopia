import { spaceStoreyOf } from "./levels.ts";
// The jobs' ground (docs/plan/144-the-jobs.md): the five jobs, their ranks, the money's look, and the economy's
// settings — each job's pay, the ranks' bonuses, the drop when someone goes down, and every cost, all costs off till an
// admin turns them on (the user: "all these options about costs and money on the admin panel so I have control").
// The world-server decides every § (features/money.ts, features/jobs.ts); the API keeps it (apps/api Money).
// Each job's own work is its plan's: Transport 145, Police 146, Criminal 147, Builder 148, Detective 149.

export const JOB_IDS = ["transport", "police", "criminal", "builder", "detective"] as const;
export type JobId = (typeof JOB_IDS)[number];
export const isJob = (j: unknown): j is JobId => typeof j === "string" && (JOB_IDS as readonly string[]).includes(j);

/** Where a job hires you and puts you on duty (F5a): a spot on a floor, within `r` metres — by a thing in the world
 *  when it's there (`objectId`: its middle), else the spot itself. Null: its place isn't built yet (its plan's). */
export interface JobPlace {
  /** the floor ("home": the HQ's — the world's home floor; "space:<key>": a town building's ground storey, plan 146;
   *  "space:<key>:<n>": its storey n, plan 147) */
  level: number | "home" | `space:${string}`;
  x: number;
  y: number;
  r: number;
  objectId?: string;
  /** what the place is called (en, pt) */
  name: readonly [string, string];
}

/** (plan 146) A job place's floor on this world: the HQ's (`home`), a town building's ground storey (its index as
 *  laid: spaceGroundOf), else as given. */
export function jobLevel(pl: JobPlace, home: number): number {
  if (pl.level === "home") return home;
  // ("space:<key>" its ground storey, "space:<key>:<n>" its storey n — plan 147: the bar's upstairs)
  if (typeof pl.level === "string") {
    const [, key, n] = pl.level.split(":");
    return spaceStoreyOf(key, Number(n) || 0)?.index ?? -999;
  }
  return pl.level;
}

export interface JobDef {
  id: JobId;
  name: readonly [string, string];
  /** one line on what it is (en, pt) */
  blurb: readonly [string, string];
  /** its own plan (docs/plan/NNN-*.md) */
  plan: number;
  place: JobPlace | null;
  /** the five ranks' titles (en, pt) */
  ranks: readonly (readonly [string, string])[];
}

export const JOBS: Record<JobId, JobDef> = {
  transport: {
    id: "transport",
    name: ["Transport", "Transporte"],
    blurb: ["Food, parcels, cargo, taxi and the bus.", "Comida, encomendas, carga, táxi e o ônibus."],
    plan: 145,
    // (plan 145: the depot's dispatcher's window, out on the land — grounds.ts DEPOT.window; jobs.test checks)
    place: { level: 0, x: 304, y: -430.6, r: 2.6, name: ["depot's window", "janela do depósito"] },
    ranks: [
      ["Courier", "Entregador"],
      ["Driver", "Motorista"],
      ["Hauler", "Carreteiro"],
      ["Senior driver", "Motorista sênior"],
      ["Fleet boss", "Chefe de frota"],
    ],
  },
  police: {
    id: "police",
    name: ["Police", "Polícia"],
    blurb: ["Keep the law: answer calls, chase, arrest.", "Mantenha a lei: atenda chamados, persiga, prenda."],
    plan: 146,
    // (plan 146: the station's front counter, inside on Main Street — grounds.ts STATION.desk)
    place: {
      level: "space:station",
      x: 530.7,
      y: -432.4,
      r: 2.6,
      name: ["station's front desk", "balcão da delegacia"],
    },
    ranks: [
      ["Cadet", "Cadete"],
      ["Officer", "Policial"],
      ["Sergeant", "Sargento"],
      ["Lieutenant", "Tenente"],
      ["Chief", "Delegado"],
    ],
  },
  criminal: {
    id: "criminal",
    name: ["Criminal", "Criminoso"],
    blurb: ["Hold-ups, robberies, cars to order.", "Assaltos, roubos, carros sob encomenda."],
    plan: 147,
    // (plan 147 F4a: the contact upstairs in the Bar — its function room, the back room; shared crime.ts CONTACT)
    place: {
      level: "space:bar:1",
      x: 450.8,
      y: -391.4,
      r: 2.6,
      name: ["contact, upstairs in the Bar", "contato, no andar de cima do Bar"],
    },
    ranks: [
      ["Small-timer", "Pé de chinelo"],
      ["Hustler", "Malandro"],
      ["Crook", "Bandido"],
      ["Boss", "Chefão"],
      ["Kingpin", "Poderoso chefão"],
    ],
  },
  builder: {
    id: "builder",
    name: ["Builder", "Construtor"],
    blurb: ["Chop wood, build and break houses on contract.", "Corte madeira, construa e derrube casas sob contrato."],
    plan: 148,
    // (plan 148 F7a: the builders' yard — the foreman at the site office's door; shared builder.ts FOREMAN)
    place: { level: 0, x: 295.5, y: -395.4, r: 2.6, name: ["builders' yard", "pátio dos construtores"] },
    ranks: [
      ["Labourer", "Servente"],
      ["Carpenter", "Carpinteiro"],
      ["Builder", "Pedreiro"],
      ["Foreman", "Mestre de obras"],
      ["Master builder", "Construtor-mestre"],
    ],
  },
  detective: {
    id: "detective",
    name: ["Detective", "Detetive"],
    blurb: ["Mysteries and monsters, from the HQ.", "Mistérios e monstros, a partir do QG."],
    plan: 149,
    // (F5a: the HQ — the agency — hires at its Lobby's reception)
    place: {
      level: "home",
      x: 5,
      y: 25.3,
      r: 2.6,
      objectId: "lobby-reception",
      name: ["HQ reception", "Recepção do QG"],
    },
    ranks: [
      ["Rookie", "Novato"],
      ["Investigator", "Investigador"],
      ["Detective", "Detetive"],
      ["Inspector", "Inspetor"],
      ["Chief inspector", "Inspetor-chefe"],
    ],
  },
};

/** (F4.2a) never both held by one person. */
export const APART: readonly (readonly [JobId, JobId])[] = [["police", "criminal"]];

/** Why `job` can't be taken by someone who holds `held` (null: it can). */
export function hireWhy(held: readonly JobId[], job: JobId): "held" | "apart" | null {
  if (held.includes(job)) return "held";
  for (const [a, b] of APART) if ((job === a && held.includes(b)) || (job === b && held.includes(a))) return "apart";
  return null;
}

// ── ranks (F9a: five a job, XP per task, a bonus at each) ────────────────────
/** The XP each rank starts at. */
export const RANK_XP = [0, 100, 300, 700, 1500] as const;
/** The bonus paid on reaching each rank (§; the first is where you start). The Economy's `rankBonus` scales it. */
export const RANK_BONUS = [0, 250, 500, 1000, 2500] as const;
/** The rank (1–5) at `xp`. */
export function rankOf(xp: number): number {
  let r = 1;
  for (let i = 1; i < RANK_XP.length; i++) if (xp >= RANK_XP[i]) r = i + 1;
  return r;
}
/** How far through this rank (0–1; 1 at the top rank). */
export function rankProgress(xp: number): number {
  const r = rankOf(xp);
  if (r >= RANK_XP.length) return 1;
  return (xp - RANK_XP[r - 1]) / (RANK_XP[r] - RANK_XP[r - 1]);
}
/** A task's pay at a rank: +10% a rank over the first, times the job's pay setting. */
export function payAt(base: number, rank: number, scale = 1): number {
  return Math.max(0, Math.round(base * (1 + 0.1 * (rank - 1)) * scale));
}

/** Someone's job as kept (apps/api JobRank). */
export interface JobState {
  job: JobId;
  xp: number;
  hired: boolean;
  onDuty: boolean;
}

/** On duty, as it goes on the wire (Player.jobs): the ids, comma-joined (≤ 255 bytes: Colyseus's strings). */
export const dutyWire = (jobs: readonly JobState[]): string =>
  jobs
    .filter((j) => j.hired && j.onDuty)
    .map((j) => j.job)
    .join(",");
export const dutyOf = (wire: string): JobId[] => wire.split(",").filter(isJob);

// ── the money ────────────────────────────────────────────────────────────────
/** F1a: the game's own money. */
export const MONEY = "§";
/** §1,234 (a minus: −§1,234). */
export function fmtMoney(n: number): string {
  const a = Math.abs(Math.round(n));
  const s = a.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "−" : ""}${MONEY}${s}`;
}
export interface Wallet {
  cash: number;
  bank: number;
}
/** What the server tells a player of their money (`money`): it now, and what just moved and why. */
export interface MoneyNote extends Wallet {
  d?: { cash: number; bank: number };
  why?: string;
}
/** One line of someone's statement (apps/api MoneyLog). */
export interface MoneyLine {
  id: number;
  cash: number;
  bank: number;
  cashAfter: number;
  bankAfter: number;
  why: string;
  detail: string | null;
  at: number;
}
/** What a `why` reads as on a statement (en, pt); a job's pay is `pay:<job>`. */
export function whyName(why: string, pt = false): string {
  const [w, j] = why.split(":");
  if (w === "pay" && isJob(j)) return pt ? `Pagamento · ${JOBS[j].name[1]}` : `Pay · ${JOBS[j].name[0]}`;
  if (w === "rank" && isJob(j)) return pt ? `Promoção · ${JOBS[j].name[1]}` : `Promotion · ${JOBS[j].name[0]}`;
  const names: Record<string, [string, string]> = {
    admin: ["From the town", "Da prefeitura"],
    atm: ["ATM", "Caixa eletrônico"],
    drop: ["Dropped when down", "Caiu ao desmaiar"],
    found: ["Cash picked up", "Dinheiro achado"],
    clinic: ["The clinic", "A clínica"],
    robbed: ["Held up", "Assaltado"],
    fence: ["The fence", "O receptador"],
  };
  const n = names[w];
  return n ? n[pt ? 1 : 0] : why;
}
/** (F3a) the cash dropped when someone goes down lies this long for anyone to take (then it's gone). */
export const CASH_DROP_MS = 30 * 60_000;
/** A dropped bundle is picked up within this reach (m). */
export const CASH_REACH = 1.6;
/** Standing this near an ATM, the Bank app moves money (m). */
export const ATM_REACH = 2.2;
/** Most moved at an ATM at once. */
export const ATM_MAX = 100_000;

// ── the economy's settings (phase 3b) ────────────────────────────────────────
export interface Economy {
  /** each job's pay, times (0–5) */
  pay: Record<JobId, number>;
  /** the ranks' bonuses, times (0–5) */
  rankBonus: number;
  /** F3a: going down drops a share of the cash on you */
  drop: { on: boolean; share: number };
  /** what things cost — all off by default (F6: "it will in the future, not right now") */
  costs: {
    /** building (plan 148 F2: the user's — every option here, off by default): by materials (planks, bricks, glass)
     *  and/or § per piece; with both, what's in the pack first and the rest in §. `scale`: materials a piece, times;
     *  `prices`: § a unit of each; `refund`: the share given back for a piece taken down in the build view; a builder's
     *  share off (`builderOff`) */
    build: {
      on: boolean;
      materials: boolean;
      money: boolean;
      builderOff: number;
      scale: number;
      prices: { planks: number; bricks: number; glass: number };
      refund: number;
    };
    /** jail's fine per star (plan 146) */
    fines: { on: boolean; perStar: number };
    /** waking at the clinic (F8a) */
    clinic: { on: boolean; fee: number };
    /** the shops' prices (the catalog's `price`) */
    shops: { on: boolean };
  };
}
export const DEFAULT_ECONOMY: Economy = {
  pay: { transport: 1, police: 1, criminal: 1, builder: 1, detective: 1 },
  rankBonus: 1,
  drop: { on: true, share: 0.25 },
  costs: {
    build: {
      on: false,
      materials: true,
      money: false,
      builderOff: 0.25,
      scale: 1,
      prices: { planks: 4, bricks: 3, glass: 12 },
      refund: 0.5,
    },
    fines: { on: false, perStar: 250 },
    clinic: { on: false, fee: 100 },
    shops: { on: false },
  },
};
const num = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d;
};
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
/** An economy as stored (or null), every field there and in bounds — the defaults where it's missing. */
export function parseEconomy(raw: unknown): Economy {
  // biome-ignore lint/suspicious/noExplicitAny: an untrusted stored blob, each field read and bounded below
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const D = DEFAULT_ECONOMY;
  const pay = {} as Record<JobId, number>;
  for (const j of JOB_IDS) pay[j] = num(r.pay?.[j], 0, 5, D.pay[j]);
  const c = r.costs ?? {};
  return {
    pay,
    rankBonus: num(r.rankBonus, 0, 5, D.rankBonus),
    drop: { on: bool(r.drop?.on, D.drop.on), share: num(r.drop?.share, 0, 1, D.drop.share) },
    costs: {
      build: {
        on: bool(c.build?.on, D.costs.build.on),
        materials: bool(c.build?.materials, D.costs.build.materials),
        money: bool(c.build?.money, D.costs.build.money),
        builderOff: num(c.build?.builderOff, 0, 1, D.costs.build.builderOff),
        scale: num(c.build?.scale, 0, 10, D.costs.build.scale),
        prices: {
          planks: Math.round(num(c.build?.prices?.planks, 0, 1e4, D.costs.build.prices.planks)),
          bricks: Math.round(num(c.build?.prices?.bricks, 0, 1e4, D.costs.build.prices.bricks)),
          glass: Math.round(num(c.build?.prices?.glass, 0, 1e4, D.costs.build.prices.glass)),
        },
        refund: num(c.build?.refund, 0, 1, D.costs.build.refund),
      },
      fines: { on: bool(c.fines?.on, D.costs.fines.on), perStar: Math.round(num(c.fines?.perStar, 0, 1e5, 250)) },
      clinic: { on: bool(c.clinic?.on, D.costs.clinic.on), fee: Math.round(num(c.clinic?.fee, 0, 1e5, 100)) },
      shops: { on: bool(c.shops?.on, D.costs.shops.on) },
    },
  };
}

// ── where people arrive and wake (F7a, F8a) ─────────────────────────────────
/** The town square (F7a): by the plaza's Main Street edge, the statue behind (the land's coords: x, z as y). */
export const CITY_ARRIVAL = { x: 420, y: -393.2 } as const;
/** The clinic's key among the town's buildings (grounds.ts): you wake at its door (F8a). */
export const CLINIC_KEY = "clinic";
