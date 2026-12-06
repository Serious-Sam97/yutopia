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

/** (plan 156 F2a) Every place a job hires at and puts you on duty: Transport's at each depot's window (`depots`: the
 *  Grounds' DEPOTS as laid — God mode's kits), every other job its one place. */
export function jobPlacesOf(
  job: JobId,
  depots: readonly { window: { x: number; z: number }; name?: string }[] | null | undefined,
): JobPlace[] {
  const pl = JOBS[job].place;
  if (!pl) return [];
  if (job !== "transport" || !depots?.length) return [pl];
  return depots.map((d) => ({ ...pl, x: d.window.x, y: d.window.z }));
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
  /** (plan 150 F9a) what each rank opens (en, pt; "" — nothing new but the pay, RANK_PAY) — each job's plan's gates */
  perks: readonly (readonly [string, string])[];
}

export const JOBS: Record<JobId, JobDef> = {
  transport: {
    id: "transport",
    name: ["Transport", "Transporte"],
    blurb: ["Food, parcels, cargo, taxi and the bus.", "Comida, encomendas, carga, táxi e o ônibus."],
    plan: 145,
    // (plan 145: the depot's dispatcher's window, out on the land — grounds.ts DEPOT.window; jobs.test checks)
    place: { level: 0, x: 302.85, y: -429.25, r: 2.6, name: ["depot's window", "janela do depósito"] },
    ranks: [
      ["Courier", "Entregador"],
      ["Driver", "Motorista"],
      ["Hauler", "Carreteiro"],
      ["Senior driver", "Motorista sênior"],
      ["Fleet boss", "Chefe de frota"],
    ],
    perks: [
      ["Food and parcels", "Comida e encomendas"],
      ["Cargo loads", "Cargas"],
      ["The lorry and taxi fares", "A carreta e corridas de táxi"],
      ["Drive the bus", "Dirigir o ônibus"],
      // (plan 168 phase 16: every rank opens something)
      ["Express loads: short clock, best pay", "Cargas expressas: prazo curto, melhor pagamento"],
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
    // (plan 169 phase 11, F10a: the kit by rank — shared law.ts KIT_LINES says the same at the locker)
    perks: [
      ["Cuffs, taser, ticket pad; the sedan", "Algemas, taser, bloco de multas; o sedã"],
      ["The sidearm, the spike strip, priority 3 calls", "A pistola, o tapete de pregos, chamados de prioridade 3"],
      ["The SUV, the shotgun, the spotlight", "O SUV, a espingarda, o holofote"],
      ["The van, a unit sent to a call", "A van, uma viatura mandada a um chamado"],
      ["Orders to the units", "Ordens às viaturas"],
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
      // (plan 170 phase 15, F12a: named for what each brings — tools and ways in)
      ["Lookout", "Olheiro"],
      ["Thief", "Ladrão"],
      ["Wheelman", "Piloto de fuga"],
      ["Safecracker", "Arrombador"],
      ["Boss", "Chefão"],
    ],
    perks: [
      ["Hold-ups, tills, the sack, a bandana", "Assaltos, caixas, o saco, uma bandana"],
      ["A set of picks, cars to order", "Um jogo de gazuas, carros sob encomenda"],
      ["The slim jim, the snips, hot orders, the balaclava", "A haste, o alicate, encomendas quentes, a balaclava"],
      [
        "The drill and the safe, a bigger sack, Dino's better price",
        "A furadeira e o cofre, um saco maior, o preço melhor do Dino",
      ],
      ["Cold plates, Nico's back room", "Placas frias, o quarto dos fundos do Nico"],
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
      ["Mason", "Pedreiro"],
      ["Master", "Mestre"],
      ["Contractor", "Empreiteiro"],
    ],
    // (plan 171 phase 18, F10a: what each rank opens — none of them a quicker hand)
    perks: [
      ["The axe and the hammer · the town's builds", "O machado e o martelo · as obras da cidade"],
      ["The saw · the hammer's claw", "A serra · a unha do martelo"],
      ["The sledge's contracts: demolitions", "Os contratos da marreta: demolições"],
      ["Residents' posted jobs", "Obras publicadas por moradores"],
      ["The yard's deliveries free", "Entregas do pátio de graça"],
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
    perks: [
      // (plan 172 phase 15)
      ["The glass, the powder, the camera; lamps and prints", "A lupa, o pó, a câmera; postes e pegadas"],
      ["The torch's UV; missing people", "O UV da lanterna; desaparecidos"],
      ["The Tracking Room; herds and the lake", "A Sala de Rastreio; rebanhos e o lago"],
      ["The meter and the recorder; Vortex's cases", "O medidor e o gravador; os casos do Vortex"],
      ["The pick of the cases; the written ones", "A escolha dos casos; os escritos"],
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
/** (plan 150 F3a) Each rank's pay over the first's: a rank worth having (the top nearly double). */
export const RANK_PAY = [0, 0.15, 0.3, 0.5, 0.8] as const;
/** A task's pay at a rank (RANK_PAY), times the job's pay setting. */
export function payAt(base: number, rank: number, scale = 1): number {
  const up = RANK_PAY[Math.max(0, Math.min(RANK_PAY.length - 1, Math.round(rank) - 1))] ?? 0;
  return Math.max(0, Math.round(base * (1 + up) * scale));
}
/** The bonus for going from rank `from` up to `to` (every rank passed counts — a big task can jump two). */
export const bonusFor = (from: number, to: number, scale = 1): number =>
  Math.round(RANK_BONUS.slice(Math.max(1, from), Math.max(from, to)).reduce<number>((a, b) => a + b, 0) * scale);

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
/** (plan 150) Every `why` the server writes, and what it reads as on a statement (en, pt). A prefixed one ("shop:")
 *  covers `shop:<anything>`; a job's own (`pay:<job>`, `rank:<job>`) are named from JOBS. The world-server's whys test
 *  checks every literal why passed to money.change/charge is here. */
export const WHYS: Record<string, readonly [string, string]> = {
  admin: ["From the town", "Da prefeitura"],
  atm: ["ATM", "Caixa eletrônico"],
  drop: ["Dropped when down", "Caiu ao desmaiar"],
  "drop:back": ["Dropped cash, back", "Dinheiro caído, devolvido"],
  found: ["Cash picked up", "Dinheiro achado"],
  clinic: ["The clinic", "A clínica"],
  robbed: ["Held up", "Assaltado"],
  fence: ["The fence", "O receptador"],
  load: ["A load not delivered", "Carga não entregue"],
  build: ["Building", "Construção"],
  "build:back": ["Building, refund", "Construção, reembolso"],
  "builder:post": ["Contract posted", "Contrato publicado"],
  "builder:post:back": ["Contract, money back", "Contrato, devolvido"],
  "shop:": ["Hardware", "Ferragens"],
  "pay:": ["Pay", "Pagamento"],
  "rank:": ["Promotion", "Promoção"],
};
/** What a `why` reads as on a statement (en, pt); a job's pay is `pay:<job>`. */
export function whyName(why: string, pt = false): string {
  const L = pt ? 1 : 0;
  const whole = WHYS[why];
  if (whole) return whole[L];
  const i = why.indexOf(":");
  const head = i < 0 ? null : WHYS[why.slice(0, i + 1)];
  const rest = why.slice(i + 1);
  if (head && isJob(rest)) return `${head[L]} · ${JOBS[rest].name[L]}`;
  if (head) return `${head[L]} · ${ITEM_WORDS[rest]?.[L] ?? rest}`;
  return why;
}
const ITEM_WORDS: Record<string, readonly [string, string]> = {
  planks: ["planks", "tábuas"],
  bricks: ["bricks", "tijolos"],
  glass: ["glass", "vidro"],
};
/** (plan 150) A statement line's detail in my language: the server writes a few as codes (`case:<id>`,
 *  `arrest:<name>`, `from <name>`, "§n hot"); anything else as it is. */
export function detailName(detail: string | null | undefined, pt = false): string {
  if (!detail) return "";
  if (detail.startsWith("case:")) return pt ? "Caso resolvido" : "Case solved";
  const arrest = /^arrest:(.+)$/.exec(detail);
  if (arrest) return pt ? `Prisão · ${arrest[1]}` : `Arrest · ${arrest[1]}`;
  const from = /^from[ :](.+)$/.exec(detail);
  if (from) return pt ? `de ${from[1]}` : `from ${from[1]}`;
  const hot = /^(−?§[\d,]+) hot$/.exec(detail);
  if (hot) return pt ? `${hot[1]} sujo` : `${hot[1]} hot`;
  return detail;
}
/** (F3a) the cash dropped when someone goes down lies this long for anyone to take (then it's gone). */
export const CASH_DROP_MS = 30 * 60_000;
/** A dropped bundle is picked up within this reach (m). */
export const CASH_REACH = 1.6;
/** Standing this near an ATM, the Bank app moves money (m). */
export const ATM_REACH = 2.2;
/** (plan 150 F4a) Standing this near the teller's window (its middle: the kiosk's deeper than an ATM), the same (m). */
export const TELLER_REACH = 2.7;
/** How near a street thing moves money: an ATM's reach, the teller's; 0 — not a cash point. */
export const cashReach = (kind: string): number => (kind === "atm" ? ATM_REACH : kind === "teller" ? TELLER_REACH : 0);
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
    /** (plan 168 F11a) a load not delivered — late, ruined, lost, stolen — is paid for by who took it */
    loads: { on: boolean };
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
    loads: { on: false },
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
      loads: { on: bool(c.loads?.on, D.costs.loads.on) },
    },
  };
}

// ── where people arrive and wake (F7a, F8a) ─────────────────────────────────
/** The town square (F7a): by the plaza's Main Street edge, the statue behind (the land's coords: x, z as y). */
export const CITY_ARRIVAL = { x: 420, y: -393.2 } as const;
/** The clinic's key among the town's buildings (grounds.ts): you wake at its door (F8a). */
export const CLINIC_KEY = "clinic";
