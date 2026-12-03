// The detective's cases (docs/plan/149-detective.md): mysteries and monsters, never a player's crime (F2). A case is
// brought by one of the office's NPCs or by Vortex (F1), generated from the town's lives and the dark, or written by
// an admin in God mode. It has a scene with clues (found by eye, the magnifier, the fingerprint kit, the torch's UV —
// F4a), people to interview (Truth / Doubt / Lie, a lie needs a clue — F3a), and four questions on the board (the
// Mind Place, mirrored on the War Room's wall — F1.3c): who was taken, what took them, what hurts it, where it is.
// Answered, it's found; then faced (F1.2a): its weakness first, then guns — and the taken come back (F7a: never
// dead). The world-server decides every step (features/detective.ts); this is the ground both sides share.

export type L = readonly [string, string];

// ── the monsters (F1.1a): the dark's shadowed, and three new, each with its lore and one weakness ──────────────────
export const CREATURE_KINDS = ["shadowed", "hollow", "moth", "drowned"] as const;
export type CreatureKind = (typeof CREATURE_KINDS)[number];
export const isCreatureKind = (k: unknown): k is CreatureKind =>
  typeof k === "string" && (CREATURE_KINDS as readonly string[]).includes(k);

/** What burns a creature's shroud off (F1.2a: light first, then guns): the torch's focused beam, a lit flare near
 *  it, the torch's UV on it, its nursery rhyme said near it. */
export const WEAKNESSES = ["beam", "flare", "uv", "rhyme"] as const;
export type Weakness = (typeof WEAKNESSES)[number];
export const isWeakness = (k: unknown): k is Weakness =>
  typeof k === "string" && (WEAKNESSES as readonly string[]).includes(k);
export const WEAKNESS_NAME: Record<Weakness, L> = {
  beam: ["A focused torch beam", "O facho da lanterna focado"],
  flare: ["A burning flare", "Um sinalizador aceso"],
  uv: ["Ultraviolet light", "Luz ultravioleta"],
  rhyme: ["Its nursery rhyme, said aloud", "Sua cantiga, dita em voz alta"],
};

/** Where a creature lives (its lair's kind: the generator's lair spots). */
export type Zone = "woods" | "street" | "water" | "nest";

export interface CreatureDef {
  kind: CreatureKind;
  name: L;
  /** what's known of it: a lore page's lines, the Mind Place's profile */
  lore: L;
  weak: Weakness;
  zone: Zone;
  /** its health (as the shadowed's: a round's damage comes off it once the shroud is gone) */
  hp: number;
  /** m/s stalking, its reach (m), a blow's damage, a blow's every (ms) */
  speed: number;
  reach: number;
  hit: number;
  every: number;
  /** its height (m): where a shot meets it */
  h: number;
  /** its mark (the generator's kind clue: what it leaves), the tool that finds it */
  mark: { kind: ClueKind; tool: ClueTool; name: L; text: L };
  /** its trail to its lair (eye) */
  trail: { kind: ClueKind; name: L };
}

export const CREATURES: Record<CreatureKind, CreatureDef> = {
  shadowed: {
    kind: "shadowed",
    name: ["The Shadowed", "Os Sombreados"],
    lore: [
      "Office people with the dark worn over them like a coat. They sleep in nests by day and walk at night; a focused beam burns the dark off them.",
      "Gente do escritório com a escuridão vestida como um casaco. Dormem em ninhos de dia e andam à noite; um facho focado queima a escuridão deles.",
    ],
    weak: "beam",
    zone: "nest",
    hp: 120,
    speed: 2.6,
    reach: 1.6,
    hit: 18,
    every: 1500,
    h: 1.8,
    mark: {
      kind: "mark",
      tool: "uv",
      name: ["Handprints only UV shows", "Mãos que só o UV mostra"],
      text: [
        "Under the UV: hands, dozens, smeared along the wall — the dark's own marks. They glow where the light never was.",
        "Sob o UV: mãos, dezenas, borradas na parede — as marcas da própria escuridão. Brilham onde a luz nunca esteve.",
      ],
    },
    trail: { kind: "ash", name: ["A line of black ash", "Uma linha de cinza preta"] },
  },
  hollow: {
    kind: "hollow",
    name: ["The Hollow Man", "O Homem Oco"],
    lore: [
      "A woodcutter lost in a whiteout, they say, who walked on after his heart stopped. Bark for skin, nothing inside. Children's rhymes keep him off: say his and he stands still, solid, to be hurt.",
      "Um lenhador perdido numa nevasca, dizem, que seguiu andando depois que o coração parou. Casca no lugar da pele, nada por dentro. As cantigas de criança o seguram: diga a dele e ele para, sólido, para ser ferido.",
    ],
    weak: "rhyme",
    zone: "woods",
    hp: 160,
    speed: 2.2,
    reach: 2.0,
    hit: 22,
    every: 1800,
    h: 2.5,
    mark: {
      kind: "bark",
      tool: "magnifier",
      name: ["Splinters of bark, frozen", "Lascas de casca, congeladas"],
      text: [
        "Under the glass: birch bark, but grown into the shape of a fingernail. Something scratched with it.",
        "Sob a lupa: casca de bétula, mas crescida no formato de uma unha. Algo arranhou com isso.",
      ],
    },
    trail: { kind: "prints", name: ["Bare prints in the snow", "Pegadas descalças na neve"] },
  },
  moth: {
    kind: "moth",
    name: ["The Lantern Moth", "A Mariposa-Lampião"],
    lore: [
      "It eats light. A street goes dark one lamp at a time and something the size of a man flutters above it. Fire's too much for it: a flare burns its wings to ash.",
      "Ela come luz. Uma rua escurece um poste de cada vez e algo do tamanho de um homem esvoaça acima. Fogo é demais para ela: um sinalizador queima suas asas até virarem cinza.",
    ],
    weak: "flare",
    zone: "street",
    hp: 100,
    speed: 3.2,
    reach: 1.8,
    hit: 15,
    every: 1200,
    h: 2.2,
    mark: {
      kind: "dust",
      tool: "magnifier",
      name: ["Grey dust on the glass", "Pó cinza no vidro"],
      text: [
        "Under the glass: scales from a wing, each the size of a coin, still warm.",
        "Sob a lupa: escamas de uma asa, cada uma do tamanho de uma moeda, ainda mornas.",
      ],
    },
    trail: { kind: "lamp", name: ["Lamps gone dark, one by one", "Postes apagados, um por um"] },
  },
  drowned: {
    kind: "drowned",
    name: ["The Drowned", "A Afogada"],
    lore: [
      "She went through the ice one winter and never stopped looking for the shore. Water runs off her that never freezes. Under ultraviolet she's all there, and can be hurt.",
      "Ela caiu no gelo num inverno e nunca parou de procurar a margem. Escorre dela uma água que nunca congela. Sob o ultravioleta ela está inteira, e pode ser ferida.",
    ],
    weak: "uv",
    zone: "water",
    hp: 140,
    speed: 2.0,
    reach: 1.8,
    hit: 20,
    every: 1600,
    h: 1.7,
    mark: {
      kind: "weed",
      tool: "magnifier",
      name: ["Pondweed, not frozen", "Alga de lagoa, sem congelar"],
      text: [
        "Under the glass: pondweed, green and soft in this cold — as if it had just come out of warm water.",
        "Sob a lupa: alga de lagoa, verde e mole neste frio — como se tivesse saído de água morna.",
      ],
    },
    trail: { kind: "wet", name: ["A wet trail that won't freeze", "Um rastro molhado que não congela"] },
  },
};

/** Each creature's nursery rhyme (AW2): the hollow's is its weakness; the others' only lore. */
export const RHYMES: Record<CreatureKind, L> = {
  shadowed: [
    "Lights out, lights out, who walks the hall? / A coat of night and no face at all.",
    "Apaga a luz, quem anda no salão? / Um casaco de noite e cara não.",
  ],
  hollow: [
    "Woodman, woodman, hollow and tall, / count your rings and stand by the wall.",
    "Lenhador, lenhador, oco e alto, / conte seus anéis e fique no asfalto.",
  ],
  moth: [
    "Little moth, little moth, the lamp's not for you, / the fire's your mother, go home to it too.",
    "Mariposa, mariposa, o poste não é teu, / o fogo é tua mãe, volta pro que é teu.",
  ],
  drowned: [
    "Down by the water the cold girl sings, / give her the light and she'll show you things.",
    "Lá na água a menina fria canta, / dá-lhe a luz e ela se levanta.",
  ],
};

// ── the kit (F4a) ────────────────────────────────────────────────────────────────────────────────────────────────
/** What finds a clue: the eye (walking up to it), the magnifier (held, close), the fingerprint kit (held, close),
 *  the torch's UV (lit, UV on, the beam on it). */
export const CLUE_TOOLS = ["eye", "magnifier", "printkit", "uv"] as const;
export type ClueTool = (typeof CLUE_TOOLS)[number];
export const KIT_ITEMS = ["magnifier", "printkit"] as const;
export type KitItem = (typeof KIT_ITEMS)[number];
/** How near a clue has to be to be found with each (m) */
export const CLUE_REACH: Record<ClueTool, number> = { eye: 2.2, magnifier: 1.6, printkit: 1.4, uv: 7 };
/** The chime (L.A. Noire): within this of a clue not yet found, the client chimes */
export const CHIME_R = 5;

export const CLUE_KINDS = [
  "prints",
  "torn",
  "dropped",
  "scratch",
  "lamp",
  "glitch",
  "mark",
  "wet",
  "page",
  "ash",
  "dust",
  "bark",
  "weed",
  "hand",
] as const;
export type ClueKind = (typeof CLUE_KINDS)[number];

// ── a case ──────────────────────────────────────────────────────────────────────────────────────────────────────
export type Verdict = "truth" | "doubt" | "lie";
export const QUESTION_IDS = ["who", "what", "weak", "where"] as const;
export type QuestionId = (typeof QUESTION_IDS)[number];
/** The facts each question needs linked to it (from clues found, statements judged right) */
export const NEEDS: Record<QuestionId, readonly string[]> = {
  who: ["who"],
  what: ["what-a", "what-b"],
  weak: ["weak"],
  where: ["where-a", "where-b"],
};

export interface Clue {
  id: string;
  kind: ClueKind;
  x: number;
  y: number;
  /** over the ground (m): 0 on it, ~1 on a door or a wall */
  z: number;
  level: number;
  tool: ClueTool;
  name: L;
  text: L;
  /** the facts it shows */
  facts: string[];
}
export interface Statement {
  id: string;
  /** the notebook's question, the answer given */
  q: L;
  a: L;
  is: Verdict;
  /** a lie: the clue that proves it */
  proof?: string;
  facts: string[];
}
export interface Person {
  /** the cast NPC's key ("vortex": Vortex) */
  npc: string;
  name: string;
  role: "client" | "witness";
  says: Statement[];
}
export interface Question {
  id: QuestionId;
  q: L;
  options: { id: string; name: L }[];
  answer: string;
}
export const CASE_KINDS = ["missing", "lights", "prints", "nest", "herd", "lake", "written"] as const;
export type CaseKind = (typeof CASE_KINDS)[number];

export interface Place {
  x: number;
  y: number;
  level: number;
  name: L;
}
export interface CaseDef {
  id: string;
  kind: CaseKind;
  source: "generated" | "written";
  title: L;
  /** the client's words bringing it */
  brief: L;
  client: { npc: string; name: string };
  scene: { x: number; y: number; level: number; r: number };
  clues: Clue[];
  people: Person[];
  questions: Question[];
  creature: { kind: CreatureKind; lair: Place };
  taken: { npc: string; name: string }[];
  /** what really happened (the write-up's last page) */
  truth: L;
  /** the pay for the whole (§: the solve's share most — F1.2a), the XP */
  pay: number;
  xp: number;
}

export const QUESTION_TEXT: Record<QuestionId, L> = {
  who: ["Who was taken?", "Quem foi levado?"],
  what: ["What took them?", "O que os levou?"],
  weak: ["What hurts it?", "O que o fere?"],
  where: ["Where is it?", "Onde ele está?"],
};

// ── progress (server-side; each detective's own, the War Room's helpers) ────────────────────────────────────────
export type Stage = "open" | "found" | "won" | "lapsed";
export interface CaseRun {
  def: CaseDef;
  /** the detective it's theirs (uid) — the helpers who worked on it on the War Room's wall */
  by: number;
  byName: string;
  helpers: number[];
  found: string[];
  photos: string[];
  /** statements heard, judged (right or wrong) */
  heard: string[];
  judged: Record<string, { v: Verdict; right: boolean }>;
  /** what's pinned on the board (clue and statement ids), and what's linked to each question */
  pins: string[];
  links: Partial<Record<QuestionId, string[]>>;
  answers: Partial<Record<QuestionId, string>>;
  wrong: number;
  stage: Stage;
  at: number;
  /** when the questions were all answered (the creature's out from then) */
  foundAt?: number;
  /** the creature beaten, the taken back */
  wonAt?: number;
}

export function newRun(def: CaseDef, by: number, byName: string, now: number): CaseRun {
  return {
    def,
    by,
    byName,
    helpers: [],
    found: [],
    photos: [],
    heard: [],
    judged: {},
    pins: [],
    links: {},
    answers: {},
    wrong: 0,
    stage: "open",
    at: now,
  };
}

const statementOf = (def: CaseDef, id: string) => {
  for (const p of def.people) for (const s of p.says) if (s.id === id) return { person: p, s };
  return null;
};
export const clueOf = (def: CaseDef, id: string) => def.clues.find((c) => c.id === id) ?? null;

/** What a pin shows (a clue found, a statement judged right; else nothing) */
export function pinFacts(run: CaseRun, id: string): string[] {
  const c = clueOf(run.def, id);
  if (c) return run.found.includes(id) ? c.facts : [];
  const st = statementOf(run.def, id);
  if (st && run.judged[id]?.right) return st.s.facts;
  return [];
}
/** Everything known (found, judged right) */
export function knownFacts(run: CaseRun): Set<string> {
  const out = new Set<string>();
  for (const id of run.found) for (const f of clueOf(run.def, id)?.facts ?? []) out.add(f);
  for (const [id, j] of Object.entries(run.judged))
    if (j.right) for (const f of statementOf(run.def, id)?.s.facts ?? []) out.add(f);
  return out;
}
/** What's pinnable: a clue found, a statement heard */
export function pinnable(run: CaseRun, id: string): boolean {
  return (!!clueOf(run.def, id) && run.found.includes(id)) || (!!statementOf(run.def, id) && run.heard.includes(id));
}

/** A statement judged (F3a): right or not — a lie needs its proof (a clue found, given as `proof`). */
export function judge(run: CaseRun, id: string, v: Verdict, proof?: string): "unheard" | "judged" | "proof" | boolean {
  const st = statementOf(run.def, id);
  if (!st || !run.heard.includes(id)) return "unheard";
  if (run.judged[id]) return "judged";
  if (v === "lie" && (!proof || !run.found.includes(proof))) return "proof";
  const right = v === st.s.is && (v !== "lie" || proof === st.s.proof);
  run.judged[id] = { v, right };
  return right;
}

/** A question answered on the board: "linked" — not enough linked to it yet (no cost); "wrong" (counted); null:
 *  right. Linked facts are those of its links (pins). */
export function answer(run: CaseRun, qid: QuestionId, option: string): "linked" | "wrong" | "done" | "none" | null {
  const q = run.def.questions.find((x) => x.id === qid);
  if (!q || !q.options.some((o) => o.id === option)) return "none";
  if (run.answers[qid] === q.answer) return "done";
  const have = new Set((run.links[qid] ?? []).flatMap((id) => pinFacts(run, id)));
  if (!NEEDS[qid].every((f) => have.has(f))) return "linked";
  if (option !== q.answer) {
    run.wrong++;
    return "wrong";
  }
  run.answers[qid] = option;
  return null;
}
export const allAnswered = (run: CaseRun) => run.def.questions.every((q) => run.answers[q.id] === q.answer);

/** The pay's parts (F1.2a: the solve pays more than the kill): the solve (less a tenth a wrong answer, at most half),
 *  the facing, the taken saved */
export const PAY_PARTS = { solve: 0.6, face: 0.25, saved: 0.15 } as const;
export function payOf(run: CaseRun, saved: boolean): number {
  const p = run.def.pay;
  const solve = p * PAY_PARTS.solve * Math.max(0.5, 1 - run.wrong * 0.1);
  return Math.round(solve + p * PAY_PARTS.face + (saved ? p * PAY_PARTS.saved : 0));
}

/** A case's numbers */
export const CASE = {
  /** a case's base pay (§) and XP; the rank's +10% and the Economy's scale on top (jobs.ts payAt) */
  pay: 420,
  xp: 90,
  /** the taken come back after this if it isn't solved (guardrail: a day) */
  lapseMs: 24 * 60 * 60_000,
  /** an offer comes to a detective on duty with no case at most this often; and waits this long */
  offerEveryMs: 4 * 60_000,
  offerWaitMs: 3 * 60_000,
  /** a case's clues are found this far from the scene at most (m) */
  sceneR: 14,
  /** the creature: out at its lair once found; sees a case member within (m), gives up past (m) */
  sight: 28,
  leash: 60,
  /** a weakness on it: how much shroud a second (beam/uv: in the beam; flare: within flareR; rhyme: all of it, for
   *  rhymeMs) */
  burn: 55,
  flareR: 5,
  rhymeR: 10,
  rhymeMs: 15_000,
  /** the shroud grows back this much a second when nothing's on it */
  regrow: 12,
  /** how many cases at once a detective holds */
  max: 1,
} as const;

/** Why a case can't stand (null: it's sound) — the guardrail's "consistent and solvable": every question's answer is
 *  one of its options and true to the case, and every fact each needs comes from a clue (any tool of the kit) or a
 *  statement that can be judged right (a lie's proof a clue of the case). */
export function checkCase(def: CaseDef): string | null {
  const ids = new Set<string>();
  for (const c of def.clues) {
    if (ids.has(c.id)) return `two clues ${c.id}`;
    ids.add(c.id);
    if (!(CLUE_TOOLS as readonly string[]).includes(c.tool)) return `clue ${c.id}: no tool`;
  }
  for (const p of def.people)
    for (const s of p.says) {
      if (ids.has(s.id)) return `two of ${s.id}`;
      ids.add(s.id);
      if (s.is === "lie" && (!s.proof || !clueOf(def, s.proof))) return `lie ${s.id} with no proof`;
    }
  const sources = new Set<string>();
  for (const c of def.clues) for (const f of c.facts) sources.add(f);
  for (const p of def.people) for (const s of p.says) for (const f of s.facts) sources.add(f);
  const cr = CREATURES[def.creature.kind];
  if (!cr) return "no such creature";
  for (const qid of QUESTION_IDS) {
    const q = def.questions.find((x) => x.id === qid);
    if (!q) return `no question ${qid}`;
    if (!q.options.some((o) => o.id === q.answer)) return `${qid}: its answer isn't an option`;
    if (new Set(q.options.map((o) => o.id)).size !== q.options.length) return `${qid}: an option twice`;
    for (const f of NEEDS[qid]) if (!sources.has(f)) return `${qid}: nothing shows ${f}`;
  }
  const q = (id: QuestionId) => def.questions.find((x) => x.id === id)?.answer;
  if (def.taken.length && q("who") !== def.taken[0].npc) return "who: not the taken";
  if (q("what") !== def.creature.kind) return "what: not the creature";
  if (q("weak") !== cr.weak) return "weak: not its weakness";
  if (q("where") !== "lair") return "where: not its lair";
  if (!def.title[0] || !def.brief[0]) return "no title or brief";
  return null;
}

// ── generated cases (F1, phase 10): from the town's lives and the dark ─────────────────────────────────────────
export interface Spot {
  x: number;
  y: number;
  name: L;
}
/** What the generator knows of the world (the server gathers it: features/detective.ts) */
export interface CaseWorld {
  /** the town's people (cast NPCs with a home or work) — the taken and the witnesses */
  people: { npc: string; name: string; home?: Spot; work?: string }[];
  /** the office's NPCs (placed in the HQ): the clients */
  office: { npc: string; name: string }[];
  /** places a case can happen and a creature lair, by kind (all on the land, ground floor) */
  lamps: Spot[];
  woods: Spot[];
  shores: Spot[];
  nests: Spot[];
  herds: Spot[];
  edges: Spot[];
  /** open ground a clue can lie on (not in a building, on the land); none: everywhere */
  open?: (x: number, y: number) => boolean;
}

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
const shuffled = <T>(r: () => number, a: readonly T[]): T[] => {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
};
const near = (r: () => number, s: { x: number; y: number }, d0: number, d1: number) => {
  const a = r() * Math.PI * 2;
  const d = d0 + r() * (d1 - d0);
  return { x: Math.round((s.x + Math.cos(a) * d) * 10) / 10, y: Math.round((s.y + Math.sin(a) * d) * 10) / 10 };
};
const ln = (en: string, pt: string): L => [en, pt];
/** "perto de" + a place named with its article, contracted: a saída → perto da saída */
const de = (pt: string) => {
  const m = /^(as|os|a|o) (.*)$/i.exec(pt);
  return m ? `d${m[1].toLowerCase()} ${m[2]}` : `de ${pt}`;
};
/** "em" + a place, contracted: a mata → na mata */
const em = (pt: string) => {
  const m = /^(as|os|a|o) (.*)$/i.exec(pt);
  return m ? `n${m[1].toLowerCase()} ${m[2]}` : `em ${pt}`;
};

/** The kinds a world can make now (each needs its places) */
export function kindsFor(w: CaseWorld): CaseKind[] {
  const out: CaseKind[] = [];
  const homes = w.people.filter((p) => p.home).length;
  if (homes >= 1 && w.people.length >= 3 && w.nests.length + w.woods.length > 0) out.push("missing");
  if (w.lamps.length >= 3 && w.people.length >= 3) out.push("lights");
  if (w.edges.length && w.woods.length && w.people.length >= 3) out.push("prints");
  if (w.nests.length && w.people.length >= 3) out.push("nest");
  if (w.herds.length && w.woods.length && w.people.length >= 3) out.push("herd");
  if (w.shores.length && w.people.length >= 3) out.push("lake");
  return out;
}

/** A case made from the world (null: it can't make that kind now). Pure: the same seed and world, the same case. */
export function generateCase(id: string, seed: number, kind: CaseKind, w: CaseWorld): CaseDef | null {
  const r = rng(seed);
  if (!kindsFor(w).includes(kind) || kind === "written") return null;
  const creature: CreatureKind =
    kind === "lights"
      ? "moth"
      : kind === "lake"
        ? "drowned"
        : kind === "nest"
          ? "shadowed"
          : kind === "prints" || kind === "herd"
            ? "hollow"
            : pick(r, w.nests.length ? (["shadowed", "hollow"] as const) : (["hollow"] as const));
  const cr = CREATURES[creature];
  const lairs =
    cr.zone === "woods" ? w.woods : cr.zone === "water" ? w.shores : cr.zone === "street" ? w.lamps : w.nests;
  const others = cr.zone === "woods" ? [...w.shores, ...w.nests] : [...w.woods, ...w.edges];
  if (!lairs.length) return null;
  // the people: the taken (one with a home, for "missing"), a witness, the client (the office's, or Vortex for the
  // strange ones)
  const folk = shuffled(r, w.people);
  const takenP = kind === "missing" ? (folk.find((p) => p.home) ?? folk[0]) : folk[0];
  const rest = folk.filter((p) => p !== takenP);
  const witness = rest[0];
  const third = rest[1];
  if (!takenP || !witness || !third) return null;
  const strange = kind === "lights" || kind === "lake" || kind === "nest";
  const vortex = strange && (!w.office.length || r() < 0.5);
  const client = vortex
    ? { npc: "vortex", name: "Vortex" }
    : w.office.length
      ? pick(r, w.office)
      : { npc: "vortex", name: "Vortex" };
  // where: the scene (by kind), the lair (the creature's), two other places for the board
  const sceneSpot: Spot =
    kind === "missing"
      ? (takenP.home ?? pick(r, w.edges.length ? w.edges : lairs))
      : kind === "lights"
        ? pick(r, w.lamps)
        : kind === "prints"
          ? pick(r, w.edges)
          : kind === "nest"
            ? pick(r, w.nests)
            : kind === "herd"
              ? pick(r, w.herds)
              : pick(r, w.shores);
  const lairs2 = lairs.filter((l) => Math.hypot(l.x - sceneSpot.x, l.y - sceneSpot.y) > 25);
  const lairSpot = pick(r, lairs2.length ? lairs2 : lairs);
  const decoys = shuffled(
    r,
    [...lairs, ...others].filter((l) => l !== lairSpot && l.name[0] !== lairSpot.name[0]),
  ).filter((l, i, a) => a.findIndex((q) => q.name[0] === l.name[0]) === i);
  if (decoys.length < 2) return null;
  const level = 0;
  const T = takenP.name;
  const W = witness.name;
  const at = (s: { x: number; y: number }) => ({ x: s.x, y: s.y, level });
  // toward the lair from the scene: the trail's clue on the way
  const dx = lairSpot.x - sceneSpot.x;
  const dy = lairSpot.y - sceneSpot.y;
  const d = Math.hypot(dx, dy) || 1;
  const toward = (m: number) => ({
    x: Math.round((sceneSpot.x + (dx / d) * Math.min(m, CASE.sceneR - 2)) * 10) / 10,
    y: Math.round((sceneSpot.y + (dy / d) * Math.min(m, CASE.sceneR - 2)) * 10) / 10,
  });
  const lairName = lairSpot.name;
  // clues on open ground: tried again (the same seed, the same tries) till one's out of the buildings
  const open = w.open ?? (() => true);
  const nearOpen = (d0: number, d1: number) => {
    for (let i = 0; i < 16; i++) {
      const q = near(r, sceneSpot, d0, d1);
      if (open(q.x, q.y)) return q;
    }
    return near(r, sceneSpot, d0, d1);
  };
  const towardOpen = (m: number) => {
    for (let k = m; k >= 3; k -= 1.5) {
      const q = toward(k);
      if (open(q.x, q.y)) return q;
    }
    return nearOpen(4, 10);
  };
  // ── the clues ──
  const clues: Clue[] = [];
  const add = (c: Omit<Clue, "id" | "level">) => clues.push({ ...c, id: `c${clues.length + 1}`, level });
  // who: something of theirs dropped (eye)
  // (each with its article and its agreement: a glove, keys; uma luva, as chaves)
  const theirs = pick(r, [
    { a: ln("A scarf", "Um cachecol"), n: ln("scarf", "cachecol"), the: "O cachecol", many: false, fem: false },
    { a: ln("A glove", "Uma luva"), n: ln("glove", "luva"), the: "A luva", many: false, fem: true },
    {
      a: ln("A phone, screen cracked", "Um celular, tela rachada"),
      n: ln("phone", "celular"),
      the: "O celular",
      many: false,
      fem: false,
    },
    { a: ln("Keys", "Chaves"), n: ln("keys", "chaves"), the: "As chaves", many: true, fem: true },
    { a: ln("A hat", "Um gorro"), n: ln("hat", "gorro"), the: "O gorro", many: false, fem: false },
  ]);
  const buried = `meio enterrad${theirs.fem ? "a" : "o"}${theirs.many ? "s" : ""}`;
  add({
    kind: "dropped",
    ...nearOpen(1.5, 4),
    z: 0,
    tool: "eye",
    name: ln(`${theirs.a[0]} in the snow`, `${theirs.a[1]} na neve`),
    text: ln(
      `${T}'s ${theirs.n[0]} — the name's written inside. Dropped, not put down: ${theirs.many ? "they're" : "it's"} half buried where they fell.`,
      theirs.many
        ? `${theirs.the} de ${T} — o nome está escrito por dentro. Caíram, não foram deixad${theirs.fem ? "a" : "o"}s: estão ${buried} onde ${T} caiu.`
        : `${theirs.the} de ${T} — o nome está escrito por dentro. Caiu, não foi deixad${theirs.fem ? "a" : "o"}: está ${buried} onde ${T} caiu.`,
    ),
    facts: ["who"],
  });
  // what-a: a hand on the door, the post, the bark — the fingerprint kit's (whose hand: not a person's)
  const handText: Record<CreatureKind, L> = {
    shadowed: ln(
      "Dusted: a hand with no lines at all — smooth as the inside of a glove. Soot where the fingers were.",
      "Pó revelador: uma mão sem linha nenhuma — lisa como o forro de uma luva. Fuligem onde ficaram os dedos.",
    ),
    hollow: ln(
      "Dusted: a hand far too long, the whorls like tree rings. Sap in the grooves.",
      "Pó revelador: uma mão comprida demais, as digitais como anéis de árvore. Seiva nos sulcos.",
    ),
    moth: ln(
      "Dusted: no fingers — a fan of fine lines, like a wing pressed to the glass.",
      "Pó revelador: sem dedos — um leque de linhas finas, como uma asa apertada no vidro.",
    ),
    drowned: ln(
      "Dusted: a small hand, wrinkled as if it had been in water for hours. The print is still wet.",
      "Pó revelador: uma mão pequena, enrugada como se estivesse na água há horas. A marca ainda está molhada.",
    ),
  };
  add({
    kind: "hand",
    ...nearOpen(2, 6),
    z: 1,
    tool: "printkit",
    name: ln("A handprint", "Uma marca de mão"),
    text: handText[creature],
    facts: ["what-a"],
  });
  // what-b: the creature's own mark (its tool)
  add({
    kind: cr.mark.kind,
    ...nearOpen(3, 8),
    z: cr.mark.kind === "mark" ? 1 : 0,
    tool: cr.mark.tool,
    name: cr.mark.name,
    text: cr.mark.text,
    facts: ["what-b"],
  });
  // where-a: its trail toward the lair (eye)
  add({
    kind: cr.trail.kind,
    ...towardOpen(9 + r() * 3),
    z: 0,
    tool: "eye",
    name: cr.trail.name,
    text: ln(
      `It leads away from here — toward ${lairName[0]}.`,
      `Leva para longe daqui — na direção ${de(lairName[1])}.`,
    ),
    facts: ["where-a"],
  });
  // weak: a page of the rhyme, its lore (eye) — Vortex's a glitch instead
  add({
    kind: vortex ? "glitch" : "page",
    ...nearOpen(4, 10),
    z: vortex ? 1 : 0,
    tool: "eye",
    name: vortex ? ln("A glitch in the air", "Uma falha no ar") : ln("A torn page", "Uma página rasgada"),
    text: ln(
      `${vortex ? "*kkzzt* — the air stutters and shows a page: " : "A page torn from a children's book: "}"${RHYMES[creature][0]}" In the margin, in pencil: ${WEAKNESS_NAME[cr.weak][0].toLowerCase()}.`,
      `${vortex ? "*kkzzt* — o ar gagueja e mostra uma página: " : "Uma página arrancada de um livro infantil: "}"${RHYMES[creature][1]}" Na margem, a lápis: ${WEAKNESS_NAME[cr.weak][1].toLowerCase()}.`,
    ),
    facts: ["weak"],
  });
  const trailId = clues[3].id;
  // ── the people (F3a): answers from their day (home, work) ──
  const clientSays: Statement[] = [
    {
      id: "s1",
      q: ln(`When did you last see ${T}?`, `Quando você viu ${T} pela última vez?`),
      a: vortex
        ? ln(
            `*kkzzt* ${T.toLowerCase()} walked out of my cameras. didn't walk back in.`,
            `*kkzzt* ${T.toLowerCase()} saiu das minhas câmeras. não voltou.`,
          )
        : ln(
            `${T} left${takenP.work ? ` the ${takenP.work}` : ""} last night${takenP.home ? `, for ${takenP.home.name[0]}` : ""}. Never got there.`,
            `${T} saiu${takenP.work ? ` do(a) ${takenP.work}` : ""} ontem à noite${takenP.home ? `, para ${takenP.home.name[1]}` : ""}. Nunca chegou.`,
          ),
      is: "truth",
      facts: ["who"],
    },
  ];
  const wh = witness.home?.name ?? ln("home", "casa");
  const witnessSays: Statement[] = [
    {
      id: "s2",
      q: ln("Where were you last night?", "Onde você estava ontem à noite?"),
      a: ln(
        `${witness.work ? `At the ${witness.work} till late, then` : "Out, then"} ${witness.home ? `home to ${wh[0]}` : "home"}.`,
        `${witness.work ? `No(a) ${witness.work} até tarde, depois` : "Fora, depois"} ${witness.home ? `para casa, em ${wh[1]}` : "para casa"}.`,
      ),
      is: "truth",
      facts: [],
    },
    {
      id: "s3",
      q: ln("Did you hear anything?", "Você ouviu alguma coisa?"),
      a: ln(
        creature === "moth"
          ? "Something like wings. Big ones. And the lamps clicking off."
          : creature === "drowned"
            ? "Water dripping. In this cold. And someone humming down by the ice."
            : creature === "hollow"
              ? "Wood cracking — like a branch, but walking."
              : "Nothing. That's what I mean — no wind, no dogs. Nothing at all, for a minute.",
        creature === "moth"
          ? "Algo como asas. Grandes. E os postes estalando ao apagar."
          : creature === "drowned"
            ? "Água pingando. Neste frio. E alguém cantarolando lá no gelo."
            : creature === "hollow"
              ? "Madeira estalando — como um galho, mas andando."
              : "Nada. É isso — sem vento, sem cachorro. Nada mesmo, por um minuto.",
      ),
      is: "doubt",
      facts: ["what-b"],
    },
    {
      id: "s4",
      q: ln(`Did anyone go toward ${lairName[0]}?`, `Alguém foi na direção ${de(lairName[1])}?`),
      a: ln(`No. Nobody goes out there at night. I'd have seen.`, `Não. Ninguém vai pra lá à noite. Eu teria visto.`),
      is: "lie",
      proof: trailId,
      facts: ["where-b"],
    },
  ];
  const people: Person[] = [
    { npc: client.npc, name: client.name, role: "client", says: clientSays },
    { npc: witness.npc, name: W, role: "witness", says: witnessSays },
  ];
  // ── the board ──
  const whoOpts = shuffled(r, [takenP, witness, third]).map((p) => ({ id: p.npc, name: ln(p.name, p.name) }));
  const questions: Question[] = [
    { id: "who", q: QUESTION_TEXT.who, options: whoOpts, answer: takenP.npc },
    {
      id: "what",
      q: QUESTION_TEXT.what,
      options: CREATURE_KINDS.map((k) => ({ id: k, name: CREATURES[k].name })),
      answer: creature,
    },
    {
      id: "weak",
      q: QUESTION_TEXT.weak,
      options: WEAKNESSES.map((k) => ({ id: k, name: WEAKNESS_NAME[k] })),
      answer: cr.weak,
    },
    {
      id: "where",
      q: QUESTION_TEXT.where,
      options: shuffled(r, [
        { id: "lair", name: lairName },
        { id: "d1", name: decoys[0].name },
        { id: "d2", name: decoys[1].name },
      ]),
      answer: "lair",
    },
  ];
  const titles: Record<Exclude<CaseKind, "written">, L> = {
    missing: ln(`${T} didn't come home`, `${T} não voltou para casa`),
    lights: ln("The lamps that go out", "Os postes que apagam"),
    prints: ln("Prints that end in the snow", "Pegadas que terminam na neve"),
    nest: ln(`A nest where none should be`, `Um ninho onde não devia haver`),
    herd: ln("The herd gone quiet", "O rebanho calado"),
    lake: ln("Something under the ice", "Algo debaixo do gelo"),
  };
  const briefs: Record<Exclude<CaseKind, "written">, L> = {
    missing: ln(
      `${T} never got home last night. The last anyone saw was by ${sceneSpot.name[0]}. Please — find them.`,
      `${T} não chegou em casa ontem à noite. A última vez que alguém viu foi perto ${de(sceneSpot.name[1])}. Por favor — encontre.`,
    ),
    lights: vortex
      ? ln(
          `*kkzzt* ${sceneSpot.name[0].toLowerCase()} go out one by one. something's eating them. and ${T.toLowerCase()}.`,
          `*kkzzt* ${sceneSpot.name[1].toLowerCase()} apagam um por um. algo está comendo eles. e ${T.toLowerCase()}.`,
        )
      : ln(
          `Every night ${sceneSpot.name[0]} go out. Last night ${T} walked under them and didn't come out the other side.`,
          `Toda noite ${sceneSpot.name[1]} apagam. Ontem ${T} passou debaixo deles e não saiu do outro lado.`,
        ),
    prints: ln(
      `There are prints by ${sceneSpot.name[0]} — bare feet, in this snow — and ${T}'s beside them. Both stop. Just stop.`,
      `Há pegadas perto ${de(sceneSpot.name[1])} — pés descalços, nesta neve — e as de ${T} ao lado. As duas param. Simplesmente param.`,
    ),
    nest: vortex
      ? ln(
          `*kkzzt* a nest at ${sceneSpot.name[0].toLowerCase()}. wasn't there yesterday. ${T.toLowerCase()} went to look.`,
          `*kkzzt* um ninho ${em(sceneSpot.name[1].toLowerCase())}. ontem não estava. ${T.toLowerCase()} foi olhar.`,
        )
      : ln(
          `There's one of those nests by ${sceneSpot.name[0]} — new. ${T} went over to see it and that's the last of them.`,
          `Tem um daqueles ninhos perto ${de(sceneSpot.name[1])} — novo. ${T} foi ver e foi a última vez.`,
        ),
    herd: ln(
      `The animals by ${sceneSpot.name[0]} have gone quiet — not a sound for two days. ${T} went to check on them.`,
      `Os animais perto ${de(sceneSpot.name[1])} ficaram quietos — nem um som há dois dias. ${T} foi ver.`,
    ),
    lake: vortex
      ? ln(
          `*kkzzt* the ice hums. someone's under it. ${T.toLowerCase()} heard it too, went closer.`,
          `*kkzzt* o gelo zumbe. tem alguém embaixo. ${T.toLowerCase()} ouviu também, chegou mais perto.`,
        )
      : ln(
          `Someone's singing under the ice by ${sceneSpot.name[0]}. ${T} went down to look and didn't come back up.`,
          `Alguém canta debaixo do gelo perto ${de(sceneSpot.name[1])}. ${T} desceu para ver e não voltou.`,
        ),
  };
  const def: CaseDef = {
    id,
    kind,
    source: "generated",
    title: titles[kind],
    brief: briefs[kind],
    client,
    scene: { ...at(sceneSpot), r: CASE.sceneR },
    clues,
    people,
    questions,
    creature: { kind: creature, lair: { ...at(lairSpot), name: lairName } },
    taken: [{ npc: takenP.npc, name: T }],
    truth: ln(
      `${cr.name[0]} took ${T} by ${sceneSpot.name[0]} and carried them to ${lairName[0]}. ${cr.lore[0]}`,
      `${cr.name[1]} levou ${T} de perto ${de(sceneSpot.name[1])} até ${lairName[1]}. ${cr.lore[1]}`,
    ),
    pay: CASE.pay,
    xp: CASE.xp,
  };
  return checkCase(def) ? null : def;
}

// ── God mode's cases (phase 5): an admin writes one — positions in the world, their own words ────────────────────
export interface WrittenCase {
  id: string;
  /** on: in the clients' pool (an admin can keep a draft off) */
  on: boolean;
  title: string;
  brief: string;
  client: string; // a cast NPC's key, or "vortex"
  clientName: string;
  taken: string; // a cast NPC's key
  takenName: string;
  witness: string;
  witnessName: string;
  creature: CreatureKind;
  scene: { x: number; y: number; level: number };
  lair: { x: number; y: number; level: number; name: string };
  decoys: [string, string];
  /** where each clue lies (who, what-a, what-b, where-a, weak) and its words (empty: the generator's) */
  clues: { at: { x: number; y: number; level: number; z: number }; text: string }[];
  /** the witness's answers (empty: the generator's) */
  says: { alibi: string; heard: string; lie: string };
  truth: string;
}
export const WRITTEN_MAX = 40;
const cut = (s: unknown, n: number) => (typeof s === "string" ? s.slice(0, n) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
/** An admin's case as sent, made safe (null: not a case) */
export function parseWritten(v: unknown): WrittenCase | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (!isCreatureKind(o.creature)) return null;
  const pt = (p: unknown) => {
    const q = (p ?? {}) as Record<string, unknown>;
    return { x: num(q.x), y: num(q.y), level: Math.round(num(q.level)) };
  };
  const clues = Array.isArray(o.clues) ? o.clues.slice(0, 5) : [];
  if (clues.length !== 5) return null;
  const says = (o.says ?? {}) as Record<string, unknown>;
  const dec = Array.isArray(o.decoys) ? o.decoys : [];
  const w: WrittenCase = {
    id: cut(o.id, 40).replace(/[^a-z0-9-]/gi, "") || "w",
    on: o.on !== false,
    title: cut(o.title, 80).trim(),
    brief: cut(o.brief, 400).trim(),
    client: cut(o.client, 40),
    clientName: cut(o.clientName, 40),
    taken: cut(o.taken, 40),
    takenName: cut(o.takenName, 40),
    witness: cut(o.witness, 40),
    witnessName: cut(o.witnessName, 40),
    creature: o.creature,
    scene: pt(o.scene),
    lair: { ...pt(o.lair), name: cut((o.lair as Record<string, unknown> | undefined)?.name, 60).trim() },
    decoys: [cut(dec[0], 60).trim(), cut(dec[1], 60).trim()],
    clues: clues.map((c) => {
      const q = (c ?? {}) as Record<string, unknown>;
      return {
        at: { ...pt(q.at), z: Math.max(0, Math.min(3, num((q.at as Record<string, unknown>)?.z))) },
        text: cut(q.text, 400).trim(),
      };
    }),
    says: { alibi: cut(says.alibi, 300).trim(), heard: cut(says.heard, 300).trim(), lie: cut(says.lie, 300).trim() },
    truth: cut(o.truth, 600).trim(),
  };
  if (!w.title || !w.brief || !w.taken || !w.witness || !w.client || !w.lair.name || !w.decoys[0] || !w.decoys[1])
    return null;
  return w;
}
/** A written case as a case (its own words in both languages; the generator's where it left them empty) */
export function writtenCase(id: string, w: WrittenCase): CaseDef | null {
  const cr = CREATURES[w.creature];
  const both = (s: string): L => [s, s];
  const C = (i: number, en: L) => (w.clues[i].text ? both(w.clues[i].text) : en);
  const cl = (i: number, kind: ClueKind, tool: ClueTool, name: L, text: L, facts: string[]): Clue => ({
    id: `c${i + 1}`,
    kind,
    x: w.clues[i].at.x,
    y: w.clues[i].at.y,
    z: w.clues[i].at.z,
    level: w.clues[i].at.level,
    tool,
    name,
    text: C(i, text),
    facts,
  });
  const clues: Clue[] = [
    cl(
      0,
      "dropped",
      "eye",
      ["Something of theirs", "Algo deles"],
      [`${w.takenName}'s — dropped where they fell.`, `De ${w.takenName} — caiu onde caíram.`],
      ["who"],
    ),
    cl(
      1,
      "hand",
      "printkit",
      ["A handprint", "Uma marca de mão"],
      ["Dusted: not a person's hand.", "Pó revelador: não é mão de gente."],
      ["what-a"],
    ),
    cl(2, cr.mark.kind, cr.mark.tool, cr.mark.name, cr.mark.text, ["what-b"]),
    cl(
      3,
      cr.trail.kind,
      "eye",
      cr.trail.name,
      [`It leads toward ${w.lair.name}.`, `Leva na direção de ${w.lair.name}.`],
      ["where-a"],
    ),
    cl(
      4,
      "page",
      "eye",
      ["A torn page", "Uma página rasgada"],
      [
        `"${RHYMES[w.creature][0]}" — ${WEAKNESS_NAME[cr.weak][0].toLowerCase()}.`,
        `"${RHYMES[w.creature][1]}" — ${WEAKNESS_NAME[cr.weak][1].toLowerCase()}.`,
      ],
      ["weak"],
    ),
  ];
  const def: CaseDef = {
    id,
    kind: "written",
    source: "written",
    title: both(w.title),
    brief: both(w.brief),
    client: { npc: w.client, name: w.clientName || w.client },
    scene: { ...w.scene, r: CASE.sceneR + 6 },
    clues,
    people: [
      {
        npc: w.client,
        name: w.clientName || w.client,
        role: "client",
        says: [
          {
            id: "s1",
            q: [`When did you last see ${w.takenName}?`, `Quando você viu ${w.takenName} pela última vez?`],
            a: both(w.brief),
            is: "truth",
            facts: ["who"],
          },
        ],
      },
      {
        npc: w.witness,
        name: w.witnessName || w.witness,
        role: "witness",
        says: [
          {
            id: "s2",
            q: ["Where were you last night?", "Onde você estava ontem à noite?"],
            a: w.says.alibi ? both(w.says.alibi) : ["Home. Asleep.", "Em casa. Dormindo."],
            is: "truth",
            facts: [],
          },
          {
            id: "s3",
            q: ["Did you hear anything?", "Você ouviu alguma coisa?"],
            a: w.says.heard ? both(w.says.heard) : ["Something. I'm not sure what.", "Alguma coisa. Não sei o quê."],
            is: "doubt",
            facts: ["what-b"],
          },
          {
            id: "s4",
            q: [`Did anyone go toward ${w.lair.name}?`, `Alguém foi na direção de ${w.lair.name}?`],
            a: w.says.lie ? both(w.says.lie) : ["No. Nobody.", "Não. Ninguém."],
            is: "lie",
            proof: "c4",
            facts: ["where-b"],
          },
        ],
      },
    ],
    questions: [
      {
        id: "who",
        q: QUESTION_TEXT.who,
        options: [
          { id: w.taken, name: both(w.takenName || w.taken) },
          { id: w.witness, name: both(w.witnessName || w.witness) },
          { id: w.client, name: both(w.clientName || w.client) },
        ].filter((o, i, a) => a.findIndex((q) => q.id === o.id) === i),
        answer: w.taken,
      },
      {
        id: "what",
        q: QUESTION_TEXT.what,
        options: CREATURE_KINDS.map((k) => ({ id: k, name: CREATURES[k].name })),
        answer: w.creature,
      },
      {
        id: "weak",
        q: QUESTION_TEXT.weak,
        options: WEAKNESSES.map((k) => ({ id: k, name: WEAKNESS_NAME[k] })),
        answer: cr.weak,
      },
      {
        id: "where",
        q: QUESTION_TEXT.where,
        options: [
          { id: "lair", name: both(w.lair.name) },
          { id: "d1", name: both(w.decoys[0]) },
          { id: "d2", name: both(w.decoys[1]) },
        ],
        answer: "lair",
      },
    ],
    creature: { kind: w.creature, lair: { x: w.lair.x, y: w.lair.y, level: w.lair.level, name: both(w.lair.name) } },
    taken: [{ npc: w.taken, name: w.takenName || w.taken }],
    truth: w.truth ? both(w.truth) : [`${cr.name[0]} took ${w.takenName}.`, `${cr.name[1]} levou ${w.takenName}.`],
    pay: CASE.pay,
    xp: CASE.xp,
  };
  return checkCase(def) ? null : def;
}

// ── the case as its detective sees it (sent privately: features/detective.ts) ───────────────────────────────────
export interface CaseView {
  id: string;
  kind: CaseKind;
  title: L;
  brief: L;
  client: { npc: string; name: string };
  scene: { x: number; y: number; level: number; r: number };
  /** every clue's place and kind (the chime finds them; what each says only once found) */
  clues: (Pick<Clue, "id" | "kind" | "x" | "y" | "z" | "level" | "tool"> & {
    found: boolean;
    photo: boolean;
    name?: L;
    text?: L;
  })[];
  people: {
    npc: string;
    name: string;
    role: Person["role"];
    says: { id: string; q: L; a?: L; judged?: { v: Verdict; right: boolean } }[];
  }[];
  questions: { id: QuestionId; q: L; options: { id: string; name: L }[]; answered?: string; links: string[] }[];
  pins: string[];
  creature: { kind: CreatureKind | null; lair: Place | null; weak: Weakness | null };
  taken: { npc: string; name: string }[];
  stage: Stage;
  wrong: number;
  by: number;
  byName: string;
  helpers: number[];
  /** the rhyme, once its page is found (the hollow's weakness) */
  rhyme?: L;
  truth?: L;
  pay: number;
}
export function viewOf(run: CaseRun): CaseView {
  const d = run.def;
  const found = new Set(run.found);
  const done = (q: QuestionId) => run.answers[q] === d.questions.find((x) => x.id === q)?.answer;
  const weakPage = d.clues.find((c) => c.facts.includes("weak"));
  return {
    id: d.id,
    kind: d.kind,
    title: d.title,
    brief: d.brief,
    client: d.client,
    scene: d.scene,
    clues: d.clues.map((c) => ({
      id: c.id,
      kind: c.kind,
      x: c.x,
      y: c.y,
      z: c.z,
      level: c.level,
      tool: c.tool,
      found: found.has(c.id),
      photo: run.photos.includes(c.id),
      ...(found.has(c.id) ? { name: c.name, text: c.text } : {}),
    })),
    people: d.people.map((p) => ({
      npc: p.npc,
      name: p.name,
      role: p.role,
      says: p.says.map((s) => ({
        id: s.id,
        q: s.q,
        ...(run.heard.includes(s.id) ? { a: s.a } : {}),
        ...(run.judged[s.id] ? { judged: run.judged[s.id] } : {}),
      })),
    })),
    questions: d.questions.map((q) => ({
      id: q.id,
      q: q.q,
      options: q.options,
      ...(done(q.id) ? { answered: q.answer } : {}),
      links: run.links[q.id] ?? [],
    })),
    pins: run.pins,
    creature: {
      kind: done("what") ? d.creature.kind : null,
      lair: done("where") ? d.creature.lair : null,
      weak: done("weak") ? CREATURES[d.creature.kind].weak : null,
    },
    taken: d.taken,
    stage: run.stage,
    wrong: run.wrong,
    by: run.by,
    byName: run.byName,
    helpers: run.helpers,
    ...(weakPage && found.has(weakPage.id) ? { rhyme: RHYMES[d.creature.kind] } : {}),
    ...(run.stage === "won" ? { truth: d.truth } : {}),
    pay: d.pay,
  };
}

// ── the creature out (phase 9): its mind, simple and server-side ────────────────────────────────────────────────
export const CREATURE_STATES = ["lurk", "stalk", "strike", "recoil", "gone"] as const;
export type CreatureState = (typeof CREATURE_STATES)[number];
export interface CreatureBody {
  x: number;
  y: number;
  yaw: number;
  s: CreatureState;
  at: number;
  /** its shroud (100 whole: shots do nothing; 0: bare) and health */
  sh: number;
  hp: number;
  /** when it last struck, when the rhyme stilled it till */
  hitAt: number;
  still: number;
}
/** A tick of it: toward the nearest member it sees (within leash of its lair), a blow in reach, back off when burned.
 *  Returns whom it hit (an id) or null. */
export function creatureStep(
  b: CreatureBody,
  def: CreatureDef,
  lair: { x: number; y: number },
  prey: { id: string; x: number; y: number }[],
  burning: boolean,
  dt: number,
  now: number,
): string | null {
  if (b.s === "gone") return null;
  b.sh = Math.max(0, Math.min(100, b.sh + (burning ? -CASE.burn : now < b.still ? -CASE.burn : CASE.regrow) * dt));
  if (now < b.still) {
    b.s = "lurk";
    return null;
  }
  let best: (typeof prey)[number] | null = null;
  let bd: number = CASE.sight;
  for (const q of prey) {
    const d = Math.hypot(q.x - b.x, q.y - b.y);
    if (d < bd && Math.hypot(q.x - lair.x, q.y - lair.y) < CASE.leash) {
      bd = d;
      best = q;
    }
  }
  if (burning && best) {
    // (burned: it shies away, slowly)
    b.s = "recoil";
    const a = Math.atan2(b.y - best.y, b.x - best.x);
    b.x += Math.cos(a) * def.speed * 0.4 * dt;
    b.y += Math.sin(a) * def.speed * 0.4 * dt;
    b.yaw = a + Math.PI;
    return null;
  }
  if (!best) {
    // home to its lair
    const d = Math.hypot(lair.x - b.x, lair.y - b.y);
    b.s = "lurk";
    if (d > 1) {
      const a = Math.atan2(lair.y - b.y, lair.x - b.x);
      b.x += Math.cos(a) * def.speed * 0.5 * dt;
      b.y += Math.sin(a) * def.speed * 0.5 * dt;
      b.yaw = a;
    }
    return null;
  }
  const a = Math.atan2(best.y - b.y, best.x - b.x);
  b.yaw = a;
  if (bd <= def.reach) {
    b.s = "strike";
    if (now - b.hitAt >= def.every) {
      b.hitAt = now;
      return best.id;
    }
    return null;
  }
  b.s = "stalk";
  const step = Math.min(bd - def.reach * 0.8, def.speed * dt);
  b.x += Math.cos(a) * step;
  b.y += Math.sin(a) * step;
  return null;
}
/** A round on it: through the shroud only when it's gone (under 15) */
export function creatureShot(b: CreatureBody, n: number): "spark" | "hurt" | "killed" {
  if (b.s === "gone") return "spark";
  if (b.sh > 15) return "spark";
  b.hp -= n;
  if (b.hp <= 0) {
    b.hp = 0;
    b.s = "gone";
    return "killed";
  }
  return "hurt";
}

// ── the agency (F5a, F6a): the HQ's rooms that are the detectives' ──────────────────────────────────────────────
/** The HQ's rooms only detectives on duty go into (the Lobby open to all): the Tracking Room, the War Room, and the
 *  private offices (a room with an owner — its owner still goes in). Admins anywhere. */
export const AGENCY_ROOMS = ["tracking", "war-room"] as const;
export function agencyRoom(a: { key: string; kind?: string; ownerId?: number | null }): boolean {
  if ((AGENCY_ROOMS as readonly string[]).includes(a.key)) return true;
  return a.kind === "private" && a.ownerId != null;
}
/** May this person go into this room of the HQ (the HQ's floor only — `home`): the room's own rules aside */
export function agencyLets(
  a: { key: string; kind?: string; ownerId?: number | null },
  who: { uid: number; admin: boolean; jobs: string },
): boolean {
  if (!agencyRoom(a) || who.admin) return true;
  if (a.ownerId != null && a.ownerId === who.uid) return true;
  return who.jobs.split(",").includes("detective");
}
/** The War Room: its wall shows a case (the Mind Place mirrored — F1.3c) */
export const WAR_ROOM = "war-room";
