// The detective's cases (docs/plan/149-detective.md, made fair in plan 155): mysteries and monsters, never a player's
// crime (F2). A case is brought by one of the office's NPCs or by Vortex (F1), generated from the town's lives and the
// dark, or written by an admin in God mode. It has a scene with clues (found by eye, the magnifier, the fingerprint
// kit, the torch's UV — F4a), people to interview (Truth / Doubt / Lie, a lie needs a clue — F3a; a misjudged one
// pressed again once, at a cost — plan 155 F2a), and four questions on the board (the Mind Place, mirrored on the War
// Room's wall — F1.3c): who was taken, what took them, what hurts it, where it is. Nothing gives an answer away (plan
// 155 phase 1): a name's initial, a creature's signs, a rhyme, a bearing and a confession — the detective puts them
// together. Answered, it's found; then faced (F1.2a): its weakness first, then guns — and the taken freed at its lair
// (F7a: never dead; plan 155 F6b). The write-up grades it A–D (plan 155 phase 7). The world-server decides every step
// (features/detective.ts); this is the ground both sides share.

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

/** Where a creature lives (its lair's kind: the generator's lair spots) */
export type Zone = "woods" | "street" | "water" | "nest";
/** Every place the generator knows by its kind: the lairs' four, the herds' fields, the town's edges */
export type SpotZone = Zone | "field" | "edge";
/** (plan 155) How a witness says it went, by the kind of place it went to (the "where" question's second half) */
export const ZONE_WAY: Record<SpotZone, L> = {
  woods: ["into the trees", "para dentro das árvores"],
  street: ["up along the lamps", "ao longo dos postes"],
  water: ["down to the water", "para a beira d'água"],
  nest: ["into the dark under the campus trees", "para o escuro debaixo das árvores do campus"],
  field: ["out across the fields", "pelos campos afora"],
  edge: ["out past the last houses", "para além das últimas casas"],
};

export interface CreatureDef {
  kind: CreatureKind;
  name: L;
  /** (plan 155) the name's a plural ("The Shadowed" → "Os Sombreados levaram") */
  many?: boolean;
  /** what the town tells of it — its signs, never its weakness (the Mind Place's profiles: all four before "What
   *  took them?" is answered) */
  lore: L;
  /** (plan 155) how it's hurt (shown once "What hurts it?" is answered) */
  hurt: L;
  weak: Weakness;
  zone: Zone;
  /** its health (as the shadowed's: a round's damage comes off it once the shroud is gone) */
  hp: number;
  /** m/s stalking, its reach (m), a blow's damage, a blow's every (ms) */
  speed: number;
  reach: number;
  hit: number;
  every: number;
  /** its height (m): where a shot meets it; (plan 155) its body's radius (m): the moth's wings are wide */
  h: number;
  r: number;
  /** its mark (the generator's kind clue: what it leaves), the tool that finds it, its 3D prop */
  mark: { kind: ClueKind; tool: ClueTool; name: L; text: L; prop: string };
  /** its trail to its lair (eye), its prop */
  trail: { kind: ClueKind; name: L; prop: string };
  /** (plan 155) what a second witness saw of it (true: shows what-a) */
  seen: L;
  /** (plan 155) what a witness heard (a doubt: shows what-b) */
  heard: L;
}

export const CREATURES: Record<CreatureKind, CreatureDef> = {
  shadowed: {
    kind: "shadowed",
    name: ["The Shadowed", "Os Sombreados"],
    many: true,
    lore: [
      "Office people with the dark worn over them like a coat. They sleep in nests by day and walk at night. Where they've been, hands smear the walls — hands only another light shows — and they leave black ash behind.",
      "Gente do escritório com a escuridão vestida como um casaco. Dormem em ninhos de dia e andam à noite. Por onde passam, mãos borram as paredes — mãos que só outra luz mostra — e deixam cinza preta para trás.",
    ],
    hurt: [
      "A focused beam burns the dark off them; bare, they can be shot.",
      "Um facho focado queima a escuridão deles; descobertos, podem ser baleados.",
    ],
    weak: "beam",
    zone: "nest",
    hp: 192,
    speed: 2.6,
    reach: 1.6,
    hit: 18,
    every: 1500,
    h: 1.8,
    r: 0.45,
    mark: {
      kind: "mark",
      tool: "uv",
      name: ["Handprints only UV shows", "Mãos que só o UV mostra"],
      text: [
        "Under the UV: hands, dozens, smeared along the wall — the dark's own marks. They glow where the light never was.",
        "Sob o UV: mãos, dezenas, borradas na parede — as marcas da própria escuridão. Brilham onde a luz nunca esteve.",
      ],
      prop: "post",
    },
    trail: { kind: "ash", name: ["A line of black ash", "Uma linha de cinza preta"], prop: "ash" },
    seen: [
      "A man in a dark coat. Except the coat had no edges — it just went on into the dark.",
      "Um homem de casaco escuro. Só que o casaco não tinha borda — ia continuando escuro adentro.",
    ],
    heard: [
      "Nothing. That's what I mean — no wind, no dogs. Nothing at all, for a minute.",
      "Nada. É isso — sem vento, sem cachorro. Nada mesmo, por um minuto.",
    ],
  },
  hollow: {
    kind: "hollow",
    name: ["The Hollow Man", "O Homem Oco"],
    lore: [
      "A woodcutter lost in a whiteout, they say, who walked on after his heart stopped. Bark for skin, nothing inside, too tall by half. He scratches the trees as he goes and walks barefoot in the snow.",
      "Um lenhador perdido numa nevasca, dizem, que seguiu andando depois que o coração parou. Casca no lugar da pele, nada por dentro, alto demais. Arranha as árvores por onde passa e anda descalço na neve.",
    ],
    hurt: [
      "Children's rhymes keep him off: say his and he stands still, solid, to be hurt.",
      "As cantigas de criança o seguram: diga a dele e ele para, sólido, para ser ferido.",
    ],
    weak: "rhyme",
    zone: "woods",
    hp: 256,
    speed: 2.2,
    reach: 2.0,
    hit: 22,
    every: 1800,
    h: 2.5,
    r: 0.5,
    mark: {
      kind: "bark",
      tool: "magnifier",
      name: ["Splinters of bark, frozen", "Lascas de casca, congeladas"],
      text: [
        "Under the glass: birch bark, but grown into the shape of a fingernail. Something scratched with it.",
        "Sob a lupa: casca de bétula, mas crescida no formato de uma unha. Algo arranhou com isso.",
      ],
      prop: "bark",
    },
    trail: { kind: "prints", name: ["Bare prints in the snow", "Pegadas descalças na neve"], prop: "tracks" },
    seen: [
      "Something tall in the trees. Too tall. It moved like a man on stilts.",
      "Uma coisa alta entre as árvores. Alta demais. Andava como um homem de pernas de pau.",
    ],
    heard: ["Wood cracking — like a branch, but walking.", "Madeira estalando — como um galho, mas andando."],
  },
  moth: {
    kind: "moth",
    name: ["The Lantern Moth", "A Mariposa-Lampião"],
    lore: [
      "It eats light. A street goes dark one lamp at a time and something the size of a man flutters above it, shedding grey scales like dust.",
      "Ela come luz. Uma rua escurece um poste de cada vez e algo do tamanho de um homem esvoaça acima, soltando escamas cinzentas como poeira.",
    ],
    hurt: [
      "Fire's too much for it: a burning flare draws it in and burns its wings to ash.",
      "Fogo é demais para ela: um sinalizador aceso a atrai e queima suas asas até virarem cinza.",
    ],
    weak: "flare",
    zone: "street",
    hp: 160,
    speed: 3.2,
    reach: 1.8,
    hit: 15,
    every: 1200,
    h: 2.2,
    r: 1.25,
    mark: {
      kind: "dust",
      tool: "magnifier",
      name: ["Grey dust on the glass", "Pó cinza no vidro"],
      text: [
        "Under the glass: scales from a wing, each the size of a coin, still warm.",
        "Sob a lupa: escamas de uma asa, cada uma do tamanho de uma moeda, ainda mornas.",
      ],
      prop: "scale",
    },
    trail: { kind: "lamp", name: ["Lamps gone dark, one by one", "Postes apagados, um por um"], prop: "bulb" },
    seen: [
      "Something big over the lamps — wings, I'd swear, wide as a car.",
      "Uma coisa grande sobre os postes — asas, eu juro, largas como um carro.",
    ],
    heard: [
      "Something like wings. Big ones. And the lamps clicking off.",
      "Algo como asas. Grandes. E os postes estalando ao apagar.",
    ],
  },
  drowned: {
    kind: "drowned",
    name: ["The Drowned", "A Afogada"],
    lore: [
      "She went through the ice one winter and never stopped looking for the shore. Water runs off her that never freezes; it glows where she's walked, for those who can see it.",
      "Ela caiu no gelo num inverno e nunca parou de procurar a margem. Escorre dela uma água que nunca congela; brilha por onde ela andou, para quem consegue ver.",
    ],
    hurt: [
      "Under ultraviolet she's all there, and can be hurt.",
      "Sob o ultravioleta ela está inteira, e pode ser ferida.",
    ],
    weak: "uv",
    zone: "water",
    hp: 224,
    speed: 2.0,
    reach: 1.8,
    hit: 20,
    every: 1600,
    h: 1.7,
    r: 0.42,
    mark: {
      kind: "weed",
      tool: "uv",
      name: ["Water that glows", "Água que brilha"],
      text: [
        "Under the UV: puddles glowing green-white, and pondweed in them — soft, unfrozen, as if just out of warm water.",
        "Sob o UV: poças brilhando branco-esverdeado, e alga de lagoa nelas — mole, sem congelar, como se acabasse de sair de água morna.",
      ],
      prop: "rag",
    },
    trail: { kind: "wet", name: ["A wet trail that won't freeze", "Um rastro molhado que não congela"], prop: "wet" },
    seen: [
      "A woman by the water, soaked through, in this cold. She didn't shiver.",
      "Uma mulher na beira d'água, encharcada, neste frio. Ela não tremia.",
    ],
    heard: [
      "Water dripping. In this cold. And someone humming down by the ice.",
      "Água pingando. Neste frio. E alguém cantarolando lá no gelo.",
    ],
  },
};
/** "took" with its subject (plan 155: "Os Sombreados levaram", "O Homem Oco levou") */
export const tookOf = (k: CreatureKind): L => (CREATURES[k].many ? ["took", "levaram"] : ["took", "levou"]);

/** Each creature's nursery rhyme (AW2): its weakness in it, for those who listen (plan 155: the page gives the rhyme
 *  only); the hollow's, said near him, is his weakness itself. */
export const RHYMES: Record<CreatureKind, L> = {
  shadowed: [
    "Lights out, lights out, who walks the hall? / Shine your light narrow, it can't stand at all.",
    "Apaga a luz, quem anda no salão? / Luz bem focada e ele vai ao chão.",
  ],
  hollow: [
    "Woodman, woodman, hollow and tall, / sing him this song and he won't move at all.",
    "Lenhador, lenhador, oco e alto, / cante esta canção e ele não dá um salto.",
  ],
  moth: [
    "Little moth, little moth, the lamp's not for you, / the fire's your mother, she'll burn you right through.",
    "Mariposa, mariposa, o poste não é teu, / o fogo é tua mãe, e queima o que é seu.",
  ],
  drowned: [
    "Down by the water the cold girl hums, / shine past the violet and solid she comes.",
    "Lá na água a menina fria canta, / à luz roxa que não se vê, ela se espanta.",
  ],
};

// ── the kit (F4a) ────────────────────────────────────────────────────────────────────────────────────────────────
/** What finds a clue: the eye (walking up to it), the magnifier (held, close), the fingerprint kit (held, close),
 *  the torch's UV (lit, UV on, the beam on it). */
export const CLUE_TOOLS = ["eye", "magnifier", "printkit", "uv", "meter", "recorder"] as const;
export type ClueTool = (typeof CLUE_TOOLS)[number];
/** (plan 172 phase 15: the meter and the recorder are a Senior's — `SENIOR_KIT`) */
export const KIT_ITEMS = ["magnifier", "printkit", "meter", "recorder"] as const;
export type KitItem = (typeof KIT_ITEMS)[number];
export const SENIOR_KIT: readonly KitItem[] = ["meter", "recorder"];
/** How near a clue has to be to be found with each (m) */
export const CLUE_REACH: Record<ClueTool, number> = {
  eye: 2.2,
  magnifier: 1.6,
  printkit: 1.4,
  uv: 7,
  meter: 2.4,
  recorder: 3,
};

// ── the search (plan 172 phase 1, F3a): nothing's shown for being near — the server notices for the eye ───────────
/** A thing not yet found catches the eye within (m) in light (day, or the torch on) or without, this far off the way
 *  they face (rad); what only a tool reads (the meter, the recorder) within `held` of the tool held; faint: half. */
export const NOTICE = { lit: 6, dark: 3, cone: 0.6, held: 5, uvCone: 0.55 } as const;
/** The powder (the print kit): shaken on for `ms` — too little shows nothing clean, too much clogs it: a clean lift
 *  between; else a partial one (a weaker card) */
export const POWDER = { min: 900, max: 1900, cap: 2800 } as const;
export const liftClean = (ms: number) => ms >= POWDER.min && ms <= POWDER.max;
/** The UV's cells (ms of light; spares at the agency's reception) */
export const UV_CELLS_MS = 10 * 60_000;
/** (plan 172 phase 3) The trail past the tape: stretches `gap0`–`gap1` m apart, up to `side` m off the line, till
 *  `short` of the way (at least `shortMin` m) from the lair; at most `max` */
export const TRAIL = { gap0: 20, gap1: 40, side: 4, short: 0.3, shortMin: 25, max: 14 } as const;
/** (phase 3) The stretches of a trail from `from` toward `to`, the first `along0` m out, numbered from `n0` (ids
 *  `t<n>`): each on open ground, its words the way on from there; the last says it ends. Pure for a given `r`. */
export function trailStretches(
  r: () => number,
  from: { x: number; y: number },
  to: { x: number; y: number },
  along0: number,
  as: { kind: ClueKind; name: L; prop?: string; tool: ClueTool; level: number },
  open: (x: number, y: number) => boolean,
  n0 = 1,
): Clue[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const d = Math.hypot(dx, dy) || 1;
  const short = Math.max(TRAIL.shortMin, d * TRAIL.short);
  const ux = dx / d;
  const uy = dy / d;
  const out: Clue[] = [];
  let along = along0;
  for (let n = n0; n < n0 + TRAIL.max; n++) {
    along += TRAIL.gap0 + r() * (TRAIL.gap1 - TRAIL.gap0);
    if (along > d - short) break;
    let at = { x: from.x + ux * along, y: from.y + uy * along };
    for (let i = 0; i < 10; i++) {
      const side = (r() * 2 - 1) * TRAIL.side;
      at = { x: from.x + ux * along - uy * side, y: from.y + uy * along + ux * side };
      if (open(at.x, at.y)) break;
    }
    const b = BEARINGS[bearingIndex(to.x - at.x, to.y - at.y)];
    out.push({
      id: `t${n}`,
      level: as.level,
      kind: as.kind,
      x: Math.round(at.x * 10) / 10,
      y: Math.round(at.y * 10) / 10,
      z: 0,
      tool: as.tool,
      name: as.name,
      text: [`More of it — fainter. It goes on ${b[0]}.`, `Mais disso — mais fraco. Continua para o ${b[1]}.`],
      facts: ["where-a"],
      ...(as.prop ? { prop: as.prop } : {}),
      trail: n,
    });
  }
  const last = out[out.length - 1];
  if (last)
    last.text = [
      `${last.text[0]} And here it stops — the ground's clean past this. It isn't far now.`,
      `${last.text[1]} E aqui ele acaba — o chão está limpo depois disto. Não está longe agora.`,
    ];
  return out;
}
/** (phase 3) The trail's next stretch to be picked up (the one after the last found; the scene's trail clue first) */
export function trailNext(run: CaseRun): string | null {
  const ts = run.def.clues.filter((c) => c.trail).sort((a, b) => (a.trail ?? 0) - (b.trail ?? 0));
  if (!ts.length) return null;
  // (the scene's own trail clue first — or a later night's, plan 172 phase 11)
  const firsts = run.def.clues.filter((c) => !c.trail && c.facts.includes("where-a"));
  if (firsts.length && !firsts.some((c) => run.found.includes(c.id))) return null;
  return ts.find((c) => !run.found.includes(c.id))?.id ?? null;
}
/** Does `who` notice clue `c` now (the server's, a few times a second)? `yaw`: the way they face (rad) */
export function notices(
  c: Pick<Clue, "x" | "y" | "level" | "tool" | "faint">,
  who: { x: number; y: number; level: number; yaw: number },
  s: { lit: boolean; uv: boolean; held: string },
): boolean {
  if (c.level !== who.level) return false;
  const d = Math.hypot(c.x - who.x, c.y - who.y);
  const k = c.faint ? 0.5 : 1;
  const a = Math.atan2(c.y - who.y, c.x - who.x);
  const off = Math.abs(Math.atan2(Math.sin(a - who.yaw), Math.cos(a - who.yaw)));
  if (c.tool === "uv") return s.uv && d <= CLUE_REACH.uv * 1.3 * k && off <= NOTICE.uvCone;
  if (c.tool === "meter" || c.tool === "recorder") return s.held === c.tool && d <= NOTICE.held * k;
  // (right on top of it, it's seen whichever way they face)
  return d <= (s.lit ? NOTICE.lit : NOTICE.dark) * k && (off <= NOTICE.cone || d < 0.9);
}

// ── the matrix (plan 172 phase 2, F1a) ──────────────────────────────────────────────────────────────────────────
/** Six kinds of evidence, each read by its tool, each left by exactly two creatures — two true kinds name one. */
export const EVIDENCE = ["cold", "lamps", "prints", "residue", "voice", "insects"] as const;
export type Evidence = (typeof EVIDENCE)[number];
export const EV_TOOL: Record<Evidence, ClueTool> = {
  cold: "meter",
  lamps: "eye",
  prints: "printkit",
  residue: "uv",
  voice: "recorder",
  insects: "magnifier",
};
export const EV_OF: Record<CreatureKind, readonly Evidence[]> = {
  shadowed: ["cold", "lamps", "prints"],
  hollow: ["cold", "residue", "voice"],
  moth: ["lamps", "residue", "insects"],
  drowned: ["prints", "voice", "insects"],
};
export const EV_NAME: Record<Evidence, L> = {
  cold: ["Cold", "Frio"],
  lamps: ["Dead lamps", "Postes mortos"],
  prints: ["Prints", "Marcas de mão"],
  residue: ["Residue", "Resíduo"],
  voice: ["A voice", "Uma voz"],
  insects: ["Insects", "Insetos"],
};
/** The creatures that leave every one of `evs` (one: named; none: something among them is false) */
export const fitting = (evs: readonly Evidence[]): CreatureKind[] =>
  CREATURE_KINDS.filter((k) => evs.every((e) => EV_OF[k].includes(e)));
const isEvidence = (k: unknown): k is Evidence => typeof k === "string" && (EVIDENCE as readonly string[]).includes(k);
/** The evidence a fact stands for ("ev:cold" → cold) */
export const evOf = (fact: string): Evidence | null => {
  const k = fact.startsWith("ev:") ? fact.slice(3) : "";
  return isEvidence(k) ? k : null;
};
/** What each kind is, found — the same words whatever left it (the creature's never in them) */
const EV_CLUE: Record<Evidence, { kind: ClueKind; z: number; prop?: string; name: L; text: L; faint: L }> = {
  cold: {
    kind: "mark",
    z: 0,
    name: ["A place that stays cold", "Um lugar que não esquenta"],
    text: [
      "The needle drops and stays down: this patch is colder than the snow round it, and it isn't the wind.",
      "A agulha cai e fica lá embaixo: este trecho está mais frio que a neve em volta, e não é o vento.",
    ],
    faint: [
      "The needle dips, barely — a little colder here than it should be. It could be nothing.",
      "A agulha desce, quase nada — um pouco mais frio aqui do que devia. Pode não ser nada.",
    ],
  },
  lamps: {
    kind: "lamp",
    z: 1,
    prop: "post",
    name: ["A lamp, dead", "Um poste morto"],
    text: [
      "The lamp's glass is whole and the filament's gone to grey dust: burnt out from inside, not broken.",
      "O vidro do poste está inteiro e o filamento virou pó cinza: queimado por dentro, não quebrado.",
    ],
    faint: [
      "The lamp still works — but the filament's sagged and grey at one end, as if something had drawn on it.",
      "O poste ainda funciona — mas o filamento está caído e cinza numa ponta, como se algo tivesse puxado dele.",
    ],
  },
  prints: {
    kind: "hand",
    z: 1,
    prop: "post",
    name: ["A hand on the rail", "Uma mão no corrimão"],
    text: [
      "Dusted: a hand, pressed hard — and not a person's. No lines in it that the agency's file would know.",
      "Pó revelador: uma mão, apertada com força — e não de gente. Sem linha nenhuma que o arquivo da agência conheça.",
    ],
    faint: [
      "Dusted: half a palm, smeared. Not enough to say whose — only that it isn't on file.",
      "Pó revelador: meia palma, borrada. Não dá para dizer de quem — só que não está no arquivo.",
    ],
  },
  residue: {
    kind: "mark",
    z: 1,
    name: ["Something that glows", "Algo que brilha"],
    text: [
      "Under the UV: a smear glowing green-white along the wall, dry as chalk. Nothing ordinary leaves that.",
      "Sob o UV: um borrão brilhando branco-esverdeado ao longo da parede, seco como giz. Nada comum deixa isso.",
    ],
    faint: [
      "Under the UV: a few specks that glow, no more. Easy to take for dust.",
      "Sob o UV: uns pontinhos que brilham, nada mais. Fácil de tomar por poeira.",
    ],
  },
  voice: {
    kind: "glitch",
    z: 1,
    name: ["Something on the tape", "Algo na fita"],
    text: [
      "The recorder, played back: under the hiss, a voice — close to the microphone, and no one was standing there.",
      "O gravador, tocado de volta: debaixo do chiado, uma voz — colada no microfone, e não havia ninguém ali.",
    ],
    faint: [
      "The recorder, played back: the hiss thickens for a second. A breath, maybe. Maybe the tape.",
      "O gravador, tocado de volta: o chiado engrossa por um segundo. Um sopro, talvez. Talvez a fita.",
    ],
  },
  insects: {
    kind: "dust",
    z: 0,
    name: ["Dead insects", "Insetos mortos"],
    text: [
      "Under the glass: moths, flies, a beetle — dead in a ring a pace across, heads all turned in.",
      "Na lupa: mariposas, moscas, um besouro — mortos num anel de um passo, as cabeças todas para dentro.",
    ],
    faint: [
      "Under the glass: three or four dead flies in a curve. A ring, if you want it to be one.",
      "Na lupa: três ou quatro moscas mortas numa curva. Um anel, se você quiser que seja.",
    ],
  },
};
/** A planted kind's innocent cause, findable beside it (the eye) */
const EV_CAUSE: Record<Evidence, { prop?: string; name: L; text: L }> = {
  cold: {
    name: ["A cellar vent", "Um respiro de porão"],
    text: [
      "A grating, low in the wall: the cellar's air comes up through it, cold as a well. That's the cold here.",
      "Uma grade, baixa na parede: o ar do porão sobe por ela, frio como um poço. É esse o frio daqui.",
    ],
  },
  lamps: {
    name: ["A fuse box, open", "Uma caixa de fusíveis aberta"],
    text: [
      "The lamp's fuse box hangs open, one fuse blackened: an ordinary surge, days ago. That's why it's dead.",
      "A caixa de fusíveis do poste está aberta, um fusível preto: uma sobrecarga comum, de dias atrás. Por isso está morto.",
    ],
  },
  prints: {
    name: ["A work glove", "Uma luva de serviço"],
    prop: "glove",
    text: [
      "A rubber work glove, palm worn smooth, dropped by the rail. A hand in that leaves no lines either.",
      "Uma luva de borracha, a palma gasta e lisa, caída junto ao corrimão. Mão nisso também não deixa linha.",
    ],
  },
  residue: {
    name: ["A tonic bottle", "Uma garrafa de tônica"],
    prop: "bottle",
    text: [
      "A tonic bottle, tipped over. Tonic glows under UV — the quinine. That's the smear on the wall.",
      "Uma garrafa de tônica, virada. Tônica brilha no UV — o quinino. É esse o borrão na parede.",
    ],
  },
  voice: {
    name: ["A radio left on", "Um rádio ligado"],
    prop: "phone",
    text: [
      "A pocket radio in the snow, batteries nearly gone, still whispering a talk station. That's the voice.",
      "Um rádio de bolso na neve, pilhas quase no fim, ainda sussurrando uma estação de conversa. É essa a voz.",
    ],
  },
  insects: {
    name: ["A glue trap", "Uma armadilha de cola"],
    text: [
      "A ring of fly glue on a board, put down by someone: that's what the insects died round.",
      "Um anel de cola para moscas numa tábua, posto por alguém: foi em volta disso que os insetos morreram.",
    ],
  },
};

// ── the weakness, two a creature (plan 172 phase 2, F5a): one a case, proven by what it shied from ──────────────
export const WEAKS_OF: Record<CreatureKind, readonly [Weakness, Weakness]> = {
  shadowed: ["beam", "flare"],
  hollow: ["rhyme", "uv"],
  moth: ["flare", "rhyme"],
  drowned: ["uv", "beam"],
};
/** A case's weakness (a written case, or an old one: the creature's own) */
export const weakOf = (def: CaseDef): Weakness => def.weak ?? CREATURES[def.creature.kind].weak;
const WEAK_PROOF: Record<Weakness, { kind: ClueKind; prop?: string; name: L; text: (rhyme: L) => L }> = {
  beam: {
    kind: "scratch",
    prop: "post",
    name: ["A lamp it went round", "Um poste que ela contornou"],
    text: () => [
      "Its trail runs straight — and here bends wide round the one lamp with a shade on it, the one that throws a hard, narrow light. It wouldn't cross that.",
      "O rastro vem reto — e aqui faz uma curva larga em volta do único poste com cúpula, o que joga uma luz dura e estreita. Aquilo ela não atravessou.",
    ],
  },
  flare: {
    kind: "scratch",
    prop: "ash",
    name: ["A burnt patch", "Um trecho queimado"],
    text: () => [
      "Someone had a brazier here: a black round in the snow, still warm. Its trail swerves well clear of it, both ways.",
      "Alguém teve um braseiro aqui: uma roda preta na neve, ainda morna. O rastro desvia bem longe dela, na ida e na volta.",
    ],
  },
  uv: {
    kind: "scratch",
    name: ["A line it stopped at", "Uma linha onde ela parou"],
    text: () => [
      "Under the eaves the marks are thick; where the day comes in past the roof they stop on a line, and what's left there is bleached white. The sun's own violet did that.",
      "Debaixo do beiral as marcas são grossas; onde o dia entra depois do telhado elas param numa linha, e o que sobra ali está desbotado. Foi o violeta do próprio sol.",
    ],
  },
  rhyme: {
    kind: "torn",
    prop: "page",
    name: ["A verse, scratched out", "Um verso, riscado"],
    text: (rh) => [
      `A child's rhyme book, the one page clawed through and through — as if the words themselves had hurt. What's left reads: “${rh[0]}”`,
      `Um livro de cantigas, a única página rasgada de fora a fora — como se as próprias palavras doessem. O que sobra diz: “${rh[1]}”`,
    ],
  },
};
/** How each weakness hurts, in a line (the board's, once the theory names one) */
export const HURT_BY: Record<Weakness, L> = {
  beam: ["A hard, narrow light burns it bare.", "Uma luz dura e estreita a deixa nua."],
  flare: ["Fire burns it bare.", "O fogo a deixa nua."],
  uv: ["The violet light makes it solid.", "A luz violeta a torna sólida."],
  rhyme: ["Its verse, said aloud, holds it still.", "O verso dela, dito em voz alta, a segura."],
};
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
  // (plan 155) a red herring; a witness's own trace (the proof of their lie)
  "stray",
  "trace",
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
  /** the facts it shows (none: a red herring — linked, it's a stretch) */
  facts: string[];
  /** (plan 155 F3b) its 3D thing (public/life/clues/clues.glb's node; none: a decal or nothing) */
  prop?: string;
  /** (plan 172 phase 2) the evidence it is; faint: easy to miss (noticed from half as far); planted: a false one —
   *  never sent — with an innocent `cause` (the clue that explains it; on that clue, `explains` this one) */
  ev?: Evidence;
  faint?: boolean;
  planted?: boolean;
  cause?: string;
  explains?: string;
  /** (plan 172 phase 3) a stretch of its trail past the tape (1, 2, …: each noticed only once the one before is
   *  found — the first is the scene's own trail clue) */
  trail?: number;
}
export interface Statement {
  id: string;
  /** the notebook's question, the answer given */
  q: L;
  a: L;
  is: Verdict;
  /** a lie: what proves it — a clue, or (plan 172 phase 4) another's statement that crosses it */
  proof?: string;
  /** (plan 155) a lie pressed right: what they own up to */
  confess?: L;
  facts: string[];
  /** (plan 172, what was left) the account claim by claim (`a` is them run together); a lie's false one — what the
   *  detective must point at, with the proof */
  claims?: L[];
  false?: number;
}
export interface Person {
  /** the cast NPC's key ("vortex": Vortex) */
  npc: string;
  name: string;
  /** (plan 172 phase 4) a bystander: asked on the canvass, saw nothing, says so */
  role: "client" | "witness" | "bystander";
  says: Statement[];
  /** (plan 172, what was left) their real working hours — what an alibi can be held against */
  shift?: { from: number; to: number };
}
/** A lie's proof that is the speaker's own routine (the profile's "usually at … till …") */
export const routineProof = (npc: string) => `routine:${npc}`;
export interface Question {
  id: QuestionId;
  q: L;
  /** (plan 155) a place's `dir`: its bearing and distance from the scene (the "where" question) */
  options: { id: string; name: L; dir?: L }[];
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
  /** (plan 172 phase 2) laid by the matrix: "what" is named by two kinds of evidence; its weakness — one of its
   *  creature's two (none: the creature's own) */
  matrix?: boolean;
  weak?: Weakness;
  /** (plan 172 phase 5) the other places "where" offers (by option id): a theory that names one sends you there */
  places?: Record<string, Place>;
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
export interface Judged {
  v: Verdict;
  right: boolean;
  /** (plan 155 F2a) how many times it's been pressed (a second only when the first was wrong), the proof given */
  n?: number;
  proof?: string;
  /** (plan 172) an account told in claims: the one called the lie */
  claim?: number;
}
/** (plan 172 phase 4, the rest) What the client says when it's over and they're told: by how it went */
export function clientLast(run: CaseRun): L {
  const g = gradeOf(run).letter;
  const T = run.def.taken.map((t) => t.name).join(", ");
  if (T && run.freed)
    return [
      `${T} came home. I don't know what you did out there, and I won't ask. Thank you.`,
      `${T} voltou para casa. Não sei o que você fez lá fora, e não vou perguntar. Obrigado.`,
    ];
  if (T)
    return [
      `It's done, you say. And ${T}? … Go and bring them back. Then tell me it's done.`,
      `Acabou, você diz. E ${T}? … Vá buscar. Depois me diga que acabou.`,
    ];
  if (g === "S" || g === "A")
    return [
      "So that's what it was. You were sure, all the way — I could tell. Thank you.",
      "Então era isso. Você tinha certeza, o tempo todo — dava para ver. Obrigado.",
    ];
  if (g === "B")
    return ["It's over, then. I'll sleep, I think. Thank you.", "Acabou, então. Acho que vou dormir. Obrigado."];
  return [
    "It's over — you say. It took long enough, and I heard you weren't sure. Still. It's over.",
    "Acabou — você diz. Demorou, e ouvi dizer que você não tinha certeza. Enfim. Acabou.",
  ];
}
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
  /** (plan 172 phase 4) the people of the case met on the canvass; the others of the town asked (nothing) */
  met?: string[];
  /** (the rest) the client told it's over */
  told?: boolean;
  asked?: string[];
  judged: Record<string, Judged>;
  /** what's pinned on the board (clue and statement ids), and what's linked to each question */
  pins: string[];
  links: Partial<Record<QuestionId, string[]>>;
  answers: Partial<Record<QuestionId, string>>;
  /** (plan 155 F2a) each lie pressed a second time — (plan 172) the theory's wrong answers are counted at the
   *  write-up (`theoryWrongs`), a reopened board in `reopened` */
  wrong: number;
  reopened?: number;
  /** (plan 172 phase 10) fights lost to it; the lair it moved to after the first */
  losses?: number;
  lair2?: Place;
  /** (plan 172 phase 1) what's caught their eye, not yet worked (ids) — nothing else unfound is in the view; print
   *  lifts that came up partial (a weaker card) */
  noticed?: string[];
  partial?: string[];
  /** (plan 172 phase 2) the planted evidence taken for true (strung to "what", its cause not found) */
  fooled?: boolean;
  /** (plan 172 phase 5) conclusions drawn on the board; the creature caught on a photograph */
  concl?: Concl[];
  shot?: boolean;
  /** (plan 172 phase 14) an admin's test-play: nothing paid, nothing recorded */
  test?: boolean;
  /** (plan 172 phase 11) nights gone by unsolved; where it struck again each (the newest last); it's been dark
   *  since the last morning */
  nights?: number;
  strikes?: { x: number; y: number; night: number }[];
  dark?: boolean;
  /** (plan 172 phase 7) what the armoury issued, by detective (uid) */
  issued?: Record<number, Issued>;
  /** (plan 155 F1b) links that didn't support the question they were strung to, counted as each was answered */
  stretch?: number;
  /** (plan 155) the damage the creature did to its detectives; the taken freed at its lair (F6b) */
  hurt?: number;
  freed?: boolean;
  /** (plan 155 F7a) the weakness's tool handed over */
  tools?: boolean;
  /** (plan 155 phase 7) what was paid (§) so far: the solve and the facing at the win, the saved share on freeing */
  paid?: number;
  stage: Stage;
  at: number;
  /** when the questions were all answered (the creature's out from then) */
  foundAt?: number;
  /** the creature beaten (the closed case kept to be read — plan 155) */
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
    met: [],
    judged: {},
    pins: [],
    links: {},
    answers: {},
    wrong: 0,
    stage: "open",
    at: now,
  };
}

/** (plan 172 phase 4) Saw nothing, each their way */
export const NOTHING: L[] = [
  ["Last night? I was asleep by ten. Sorry.", "Ontem à noite? Às dez eu já dormia. Desculpe."],
  ["Nothing. And I'd have noticed — I notice things.", "Nada. E eu teria notado — eu noto as coisas."],
  ["I had the radio on. Didn't hear a thing over it.", "Eu estava com o rádio ligado. Não ouvi nada além dele."],
  [
    "No. Should I have? …Don't tell me. I don't want to know.",
    "Não. Era para ter visto? …Não me conte. Não quero saber.",
  ],
  [
    "I keep my curtains shut after dark. Everyone does, now.",
    "Fecho as cortinas quando escurece. Todo mundo fecha, agora.",
  ],
  ["Wasn't me, wasn't near me, didn't see it.", "Não fui eu, não foi perto de mim, não vi."],
];
const statementOf = (def: CaseDef, id: string) => {
  for (const p of def.people) for (const s of p.says) if (s.id === id) return { person: p, s };
  return null;
};
export const clueOf = (def: CaseDef, id: string) => def.clues.find((c) => c.id === id) ?? null;

/** (plan 172 phase 5) A conclusion: two cards joined, read one of three ways — a card itself, joined on and strung
 *  to a question. Read as one thing's doing it shows what both show; read the other ways, nothing. */
export interface Concl {
  id: string;
  a: string;
  b: string;
  r: number;
}
export const READINGS: L[] = [
  ["One thing's doing: what left the one left the other.", "Obra de uma coisa só: o que deixou um deixou o outro."],
  ["The one explains the other away — nothing of the creature's.", "Um explica o outro — nada da criatura."],
  ["Nothing to do with each other.", "Nada a ver um com o outro."],
];
/** (the rest) A reading worded from its two cards (their names) */
export function readingText(r: number, a: string, b: string): L {
  if (r === 0)
    return [
      `“${a}” and “${b}”: one thing's doing — what left the one left the other.`,
      `“${a}” e “${b}”: obra de uma coisa só — o que deixou um deixou o outro.`,
    ];
  if (r === 1)
    return [
      `“${b}” explains “${a}” away — nothing of the creature's in it.`,
      `“${b}” explica “${a}” — nada da criatura nisso.`,
    ];
  return [
    `“${a}” and “${b}” have nothing to do with each other.`,
    `“${a}” e “${b}” não têm nada a ver um com o outro.`,
  ];
}
export const CONCL_MAX = 12;
export const conclOf = (run: CaseRun, id: string) => (run.concl ?? []).find((k) => k.id === id) ?? null;
/** The clues and statements under a card (itself, or a conclusion's — all the way down) */
export function membersOf(run: CaseRun, id: string): string[] {
  const k = conclOf(run, id);
  return k ? [...membersOf(run, k.a), ...membersOf(run, k.b)] : [id];
}
/** Two pinned cards joined (or the same two read again): the conclusion's id, pinned with them */
export function conclude(run: CaseRun, a: string, b: string, r: number): string | null {
  if (a === b || !run.pins.includes(a) || !run.pins.includes(b) || !READINGS[r]) return null;
  const was = (run.concl ?? []).find((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a));
  if (was) {
    was.r = r;
    return was.id;
  }
  if ((run.concl ?? []).length >= CONCL_MAX) return null;
  const id = `k${Math.max(0, ...(run.concl ?? []).map((k) => Number(k.id.slice(1)))) + 1}`;
  run.concl = [...(run.concl ?? []), { id, a, b, r }];
  run.pins.push(id);
  return id;
}
/** A card off the board: its strings with it, and any conclusion drawn on it */
export function unpin(run: CaseRun, id: string) {
  const gone = new Set([id]);
  for (let more = true; more; ) {
    more = false;
    for (const k of run.concl ?? [])
      if (!gone.has(k.id) && (gone.has(k.a) || gone.has(k.b))) {
        gone.add(k.id);
        more = true;
      }
  }
  run.pins = run.pins.filter((q) => !gone.has(q));
  if (run.concl) run.concl = run.concl.filter((k) => !gone.has(k.id));
  for (const q of QUESTION_IDS) if (run.links[q]) run.links[q] = run.links[q].filter((x) => !gone.has(x));
}
/** The plant called: joined to its cause and read as explained away */
export function plantCalled(run: CaseRun): boolean {
  const plant = run.def.clues.find((c) => c.planted);
  if (!plant?.cause) return false;
  return (run.concl ?? []).some(
    (k) => k.r === 1 && ((k.a === plant.id && k.b === plant.cause) || (k.b === plant.id && k.a === plant.cause)),
  );
}

/** What a pin shows (a clue found, a statement judged right; a conclusion read as one thing's doing: what its two
 *  show; else nothing) */
export function pinFacts(run: CaseRun, id: string): string[] {
  const k = conclOf(run, id);
  if (k) return k.r === 0 ? [...new Set([...pinFacts(run, k.a), ...pinFacts(run, k.b)])] : [];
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

/** (plan 155 F2a) Pressed as far as it goes: judged wrong twice — what it would have shown is lost */
const burned = (j: Judged | undefined) => !!j && !j.right && (j.n ?? 1) >= 2;
/** May a statement judged wrong be pressed again (once, with something else) */
export const mayPress = (j: Judged | undefined) => !!j && !j.right && (j.n ?? 1) < 2;
/** (plan 172 phase 4) Nothing says a verdict was right, so any may be changed once — but a lie owned up to */
export const canPress = (j: Judged | undefined, s: Statement) =>
  !!j && (j.n ?? 1) < 2 && !(j.right && j.v === "lie" && !!s.confess);
/** (plan 172 phase 4) The people of a case aren't listed: they're met on the canvass (a written case names its own;
 *  a run from before: all of them) */
export const metAll = (run: CaseRun) => run.met === undefined || run.def.kind === "written";
export const isMet = (run: CaseRun, pe: Person) =>
  pe.role === "client" ||
  metAll(run) ||
  (run.met ?? []).includes(pe.npc) ||
  pe.says.some((x) => run.heard.includes(x.id));
/** Someone of the town asked about last night: "met" — they're of the case, and in the notebook now (a bystander's
 *  one line heard with it); "known": met already; "nothing": not of it (remembered, so they aren't asked twice) */
export function canvass(run: CaseRun, npc: string): "met" | "known" | "nothing" {
  const pe = run.def.people.find((q) => q.npc === npc && q.role !== "client");
  if (!pe) {
    if (!(run.asked ?? []).includes(npc)) run.asked = [...(run.asked ?? []).slice(-23), npc];
    return "nothing";
  }
  if (isMet(run, pe)) return "known";
  run.met = [...(run.met ?? []), npc];
  if (pe.role === "bystander") for (const x of pe.says) if (!run.heard.includes(x.id)) run.heard.push(x.id);
  return "met";
}

/** A statement judged (F3a): right or not — a lie needs its proof (a clue found, given as `proof`). (plan 155 F2a) A
 *  wrong verdict may be pressed again once, with another verdict or another proof ("same": nothing new) — the second
 *  try costs a wrong answer on the write-up. */
export function judge(
  run: CaseRun,
  id: string,
  v: Verdict,
  proof?: string,
  claim?: number,
): "unheard" | "judged" | "proof" | "same" | boolean {
  const st = statementOf(run.def, id);
  if (!st || !run.heard.includes(id)) return "unheard";
  const was = run.judged[id];
  if (was && !canPress(was, st.s)) return "judged";
  // (a proof: a clue found, what someone else said — or the speaker's own routine, plan 172)
  const own = proof === routineProof(st.person.npc);
  if (v === "lie" && (!proof || proof === id || !(own || run.found.includes(proof) || run.heard.includes(proof))))
    return "proof";
  // (plan 172: another claim of the same account under the same proof is something new — the second try was
  // refused as "same", so a wrong claim called with their routine could never be put right)
  if (was && was.v === v && (v !== "lie" || (was.proof === proof && was.claim === claim))) return "same";
  // (an account told claim by claim: the lie called is one of them — the false one)
  const right =
    v === st.s.is && (v !== "lie" || (proof === st.s.proof && (st.s.false === undefined || claim === st.s.false)));
  if (was && !was.right) run.wrong++;
  run.judged[id] = {
    v,
    right,
    n: (was?.n ?? 0) + 1,
    ...(v === "lie" && proof ? { proof } : {}),
    ...(v === "lie" && claim !== undefined ? { claim } : {}),
  };
  return right;
}

/** (plan 155 F2a) The facts that can't be had any more: every source of them a statement pressed as far as it goes.
 *  A question doesn't need those (no case is ever stuck) — it's answered on less, and the write-up shows it. */
export function lostFacts(run: CaseRun): Set<string> {
  const ok = new Set<string>();
  const all = new Set<string>();
  for (const c of run.def.clues)
    for (const f of c.facts) {
      ok.add(f);
      all.add(f);
    }
  for (const p of run.def.people)
    for (const s of p.says)
      for (const f of s.facts) {
        all.add(f);
        if (!burned(run.judged[s.id])) ok.add(f);
      }
  return new Set([...all].filter((f) => !ok.has(f)));
}
/** What a question needs linked now (its facts, less those lost) */
export function needsOf(run: CaseRun, qid: QuestionId): string[] {
  const lost = lostFacts(run);
  if (run.def.matrix && qid === "what") return [];
  return NEEDS[qid].filter((f) => !lost.has(f));
}
/** (plan 172 phase 2) A matrix case's "what" wants two kinds of evidence linked (one, if only one can be had any
 *  more): how many `have` falls short by */
export function evShort(run: CaseRun, have: ReadonlySet<string>): number {
  if (!run.def.matrix) return 0;
  const lost = lostFacts(run);
  const can = new Set<string>();
  for (const c of run.def.clues) for (const f of c.facts) if (evOf(f)) can.add(f);
  for (const p of run.def.people)
    for (const s of p.says) for (const f of s.facts) if (evOf(f) && !lost.has(f)) can.add(f);
  const got = [...have].filter((f) => evOf(f)).length;
  return Math.max(0, Math.min(2, can.size) - got);
}

/** (plan 172 phase 5, F2a) A question answered on the board is the **theory's**: any of its options, taken unmarked
 *  once enough is linked to it — "linked": not enough yet (no cost); "done": answered already (the board's reopened to
 *  change it); null: taken. Nothing says whether it's right: what's wrong in it happens to you, and is on the
 *  write-up. Each link that showed nothing the question needs is a stretch. */
export function answer(run: CaseRun, qid: QuestionId, option: string): "linked" | "done" | "none" | null {
  const q = run.def.questions.find((x) => x.id === qid);
  if (!q || !q.options.some((o) => o.id === option)) return "none";
  if (run.answers[qid] !== undefined) return "done";
  const links = run.links[qid] ?? [];
  const have = new Set(links.flatMap((id) => pinFacts(run, id)));
  const need = needsOf(run, qid);
  if (!need.every((f) => have.has(f))) return "linked";
  // (plan 172 phase 5) "what" is answered on a conclusion: two kinds of evidence joined, not two loose cards
  const matrix = !!run.def.matrix && qid === "what";
  const joined = new Set(links.filter((id) => conclOf(run, id)).flatMap((id) => pinFacts(run, id)));
  if (matrix && evShort(run, joined) > 0) return "linked";
  // (the rest) "where" too, where it takes two: the two that point there joined — crossed — not loose
  if (run.def.matrix && qid === "where" && need.length > 1 && !need.every((f) => joined.has(f))) return "linked";
  run.answers[qid] = option;
  const wanted = new Set(NEEDS[qid]);
  const wants = (f: string) => (matrix ? !!evOf(f) : wanted.has(f));
  run.stretch = (run.stretch ?? 0) + links.filter((id) => !pinFacts(run, id).some(wants)).length;
  // (phase 2) the planted kind strung to "what" with its cause not found: taken for true — on the write-up
  if (matrix) {
    const plant = run.def.clues.find((c) => c.planted);
    if (
      plant &&
      links.flatMap((id) => membersOf(run, id)).includes(plant.id) &&
      !(plant.cause && run.found.includes(plant.cause)) &&
      !plantCalled(run)
    )
      run.fooled = true;
  }
  return null;
}
/** The board closed: every question has the theory's answer (right or not). */
export const allAnswered = (run: CaseRun) => run.def.questions.every((q) => run.answers[q.id] !== undefined);
/** Whether the theory has a question right (the server's to know — never the board's to show before the write-up). */
export const theoryRight = (run: CaseRun, qid: QuestionId) =>
  run.answers[qid] !== undefined && run.answers[qid] === run.def.questions.find((q) => q.id === qid)?.answer;
/** The questions the theory has wrong. */
export const theoryWrongs = (run: CaseRun): QuestionId[] =>
  run.def.questions.filter((q) => run.answers[q.id] !== undefined && run.answers[q.id] !== q.answer).map((q) => q.id);
/** (plan 172 phase 5) The board reopened: the theory thrown out (its links kept), at a cost on the write-up. Only
 *  before the creature's beaten. */
export function reopen(run: CaseRun): boolean {
  if (run.stage === "won" || run.stage === "lapsed" || !Object.keys(run.answers).length) return false;
  run.answers = {};
  run.reopened = (run.reopened ?? 0) + 1;
  run.stage = "open";
  run.foundAt = undefined;
  run.tools = false;
  run.fooled = false;
  return true;
}
/** What the theory says (null: not said yet): the creature, its weakness, where — a place when the case knows it. */
export function theoryOf(run: CaseRun): { kind: CreatureKind | null; weak: Weakness | null; lair: Place | null } {
  const a = run.answers;
  const where = a.where;
  return {
    kind: isCreatureKind(a.what) ? a.what : null,
    weak: isWeakness(a.weak) ? a.weak : null,
    lair: where === undefined ? null : where === "lair" ? run.def.creature.lair : (run.def.places?.[where] ?? null),
  };
}

/** (plan 155 F7a) What the agency hands a detective once "What hurts it?" is answered, for what's already in their pack:
 *  flares up to `flares` for a fire-hater, a torch for the beam or the UV if they've none, nothing for the rhyme */
export function toolsFor(
  weak: Weakness,
  has: { flare: number; torch: number },
  flares = 3,
): { flare: number; torch: number } {
  if (weak === "flare") return { flare: Math.max(0, flares - has.flare), torch: 0 };
  if (weak === "uv" || weak === "beam") return { flare: 0, torch: has.torch < 1 ? 1 : 0 };
  return { flare: 0, torch: 0 };
}

// ── the write-up's grade (plan 155 phase 7) ──────────────────────────────────────────────────────────────────────
export type GradeLetter = "S" | "A" | "B" | "C" | "D";
export const GRADE_PART_IDS = [
  "wrong",
  "verdicts",
  "stretch",
  "photos",
  "hurt",
  "freed",
  "lost",
  "plant",
  "lifts",
  "shot",
  "nights",
] as const;
export type GradePartId = (typeof GRADE_PART_IDS)[number];
export interface Grade {
  letter: GradeLetter;
  score: number;
  /** each part: how many, and the points it cost (≤ 0) */
  parts: { id: GradePartId; n: number; pts: number }[];
}
export const GRADE_PART_NAME: Record<GradePartId, L> = {
  wrong: [
    "What the theory had wrong (the board reopened, lies pressed twice)",
    "O que a teoria errou (quadro reaberto, mentiras pressionadas duas vezes)",
  ],
  verdicts: ["Statements misjudged", "Depoimentos mal julgados"],
  stretch: ["Stretches on the board", "Ligações forçadas no quadro"],
  photos: ["Clues not photographed", "Pistas sem foto"],
  hurt: ["Damage taken", "Dano sofrido"],
  freed: ["The taken left at its lair", "Quem foi levado deixado no covil"],
  lost: ["Fights lost to it (it moved lair)", "Lutas perdidas para a coisa (mudou de covil)"],
  plant: ["A false trace taken for true", "Um vestígio falso tomado por verdadeiro"],
  shot: ["The thing itself, on a photograph", "A própria coisa, numa fotografia"],
  nights: ["Nights it struck again", "Noites em que atacou de novo"],
  lifts: ["Prints lifted badly", "Digitais mal levantadas"],
};
/** The multiplier of the solve's and the facing's pay by grade */
export const GRADE_PAY: Record<GradeLetter, number> = { S: 1.15, A: 1, B: 0.85, C: 0.7, D: 0.55 };
/** (plan 172 phase 11) A case lasts three nights: each one unsolved it strikes again — a new scene by morning,
 *  fresher and nearer its lair (what's still unfound laid again there, plain to see), and the grade lower; after
 *  the third it's gone. */
export const NIGHTS = { of: 3, pts: 8, toward: 0.4, short: 60 } as const;
/** A night gone by on an open case: "gone" — that was the last; else it's struck again (`run.strikes`) */
export function strikeAgain(
  run: CaseRun,
  r: () => number,
  open?: (x: number, y: number) => boolean,
): "struck" | "gone" {
  const n = (run.nights ?? 0) + 1;
  run.nights = n;
  if (n >= NIGHTS.of) return "gone";
  const d = run.def;
  const from = run.strikes?.[run.strikes.length - 1] ?? d.scene;
  const to = lairOf(run);
  const D = Math.hypot(to.x - from.x, to.y - from.y);
  const t = D > NIGHTS.short ? Math.min(NIGHTS.toward, (D - NIGHTS.short) / D) : 0;
  const spot = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t };
  const lay = () => {
    for (let i = 0; i < 12; i++) {
      const a = r() * Math.PI * 2;
      const m = 2 + r() * 4;
      const q = {
        x: Math.round((spot.x + Math.cos(a) * m) * 10) / 10,
        y: Math.round((spot.y + Math.sin(a) * m) * 10) / 10,
      };
      if (!open || open(q.x, q.y)) return q;
    }
    return { x: Math.round(spot.x * 10) / 10, y: Math.round(spot.y * 10) / 10 };
  };
  // what's still unfound of the truth, left again where it struck — fresh, none of it faint
  const again = d.clues.filter(
    (c) => !c.trail && !c.planted && !c.explains && c.facts.length && !run.found.includes(c.id) && !/n\d$/.test(c.id),
  );
  for (const c of again) {
    const at = lay();
    d.clues.push({
      ...c,
      id: `${c.id}n${n}`,
      ...at,
      level: 0,
      faint: undefined,
      text: [`Fresh — last night's. ${c.text[0]}`, `Fresco — desta noite. ${c.text[1]}`],
    });
  }
  // its trail from there: the old one's unfound stretches gone stale
  const old = d.clues.filter((c) => c.trail);
  const as = old[0] ?? d.clues.find((c) => c.facts.includes("where-a"));
  d.clues = d.clues.filter((c) => !c.trail || run.found.includes(c.id));
  if (as)
    d.clues.push(
      ...trailStretches(
        r,
        spot,
        to,
        0,
        { kind: as.kind, name: as.name, prop: as.prop, tool: as.tool, level: 0 },
        open ?? (() => true),
        Math.max(0, ...old.map((c) => c.trail ?? 0)) + 1,
      ),
    );
  run.strikes = [...(run.strikes ?? []), { x: Math.round(spot.x), y: Math.round(spot.y), night: n }];
  // (the rest) someone new shaken: one of the town who'd seen nothing — not asked yet — saw it this time, and which
  // way it went; found on the canvass, as the others were
  const shaken = d.people.find((p) => p.role === "bystander" && !(run.met ?? []).includes(p.npc));
  if (shaken && D > 1) {
    const way = bearingOf(to.x - spot.x, to.y - spot.y);
    shaken.role = "witness";
    shaken.says = [
      {
        id: `${shaken.npc}:n${n}`,
        q: ["What did you see last night?", "O que você viu esta noite?"],
        a: [
          `Last night — not before, I told you true. Something went by the window, and off to the ${way[0]}. I didn't sleep after.`,
          `Esta noite — antes não, eu falei a verdade. Uma coisa passou pela janela, e foi para o ${way[1]}. Não dormi mais.`,
        ],
        is: "truth",
        facts: [],
      },
    ];
  }
  return "struck";
}
/** (the rest) What the town says the morning after a night of it */
export const TOWN_TALK: L[] = [
  ["Again, last night. Did you hear?", "De novo, esta noite. Você ouviu?"],
  ["Nobody's leaving a lamp off any more.", "Ninguém mais deixa a luz apagada."],
  ["They say the agency's on it. They said that yesterday.", "Dizem que a agência está cuidando. Disseram isso ontem."],
  ["I'm keeping the children in.", "Não deixo mais as crianças saírem."],
];
/** A run graded: 100 less what each slip cost — A from 85, B 70, C 50, else D */
export function gradeOf(run: CaseRun, saved = !!run.freed): Grade {
  const verdicts = Object.values(run.judged).filter((j) => !j.right || (j.n ?? 1) > 1).length;
  const unphoto = run.found.filter((id) => !run.photos.includes(id)).length;
  const hurt = run.hurt ?? 0;
  const parts: Grade["parts"] = [
    // (plan 172 phase 5: what the theory had wrong, each time the board was reopened, a lie pressed twice)
    {
      id: "wrong",
      n: run.wrong + (run.reopened ?? 0) + theoryWrongs(run).length,
      pts: -12 * (run.wrong + (run.reopened ?? 0) + theoryWrongs(run).length),
    },
    // (plan 172 phase 1) prints lifted badly
    { id: "lifts", n: (run.partial ?? []).length, pts: -3 * (run.partial ?? []).length },
    // (plan 172 phase 2) the planted evidence taken for true
    { id: "plant", n: run.fooled ? 1 : 0, pts: run.fooled ? -8 : 0 },
    // (plan 172 phase 10) a fight lost to it
    {
      id: "lost",
      n: run.losses ?? 0,
      pts: -15 * (run.losses ?? 0),
    },
    { id: "verdicts", n: verdicts, pts: -6 * verdicts },
    { id: "stretch", n: run.stretch ?? 0, pts: -Math.min(15, 3 * (run.stretch ?? 0)) },
    { id: "photos", n: unphoto, pts: -Math.min(10, 2 * unphoto) },
    { id: "hurt", n: hurt, pts: -Math.min(20, Math.round(hurt / 10)) },
    { id: "freed", n: saved ? 0 : 1, pts: saved ? 0 : -15 },
    // (plan 172 phase 5) the write-up's bonus: the creature itself on a photograph
    { id: "shot", n: run.shot ? 1 : 0, pts: run.shot ? 5 : 0 },
    // (plan 172 phase 11) each night it struck again
    { id: "nights", n: run.nights ?? 0, pts: -NIGHTS.pts * (run.nights ?? 0) },
  ];
  const score = Math.min(100, Math.max(0, 100 + parts.reduce((s, p) => s + p.pts, 0)));
  // (plan 172 phase 13) S: an A closed the first night with the false trace called
  const s = score >= 85 && !(run.nights ?? 0) && plantCalled(run);
  const letter: GradeLetter = s ? "S" : score >= 85 ? "A" : score >= 70 ? "B" : score >= 50 ? "C" : "D";
  return { letter, score, parts };
}

/** The pay's parts (F1.2a: the solve pays more than the kill): the solve and the facing (by the grade — plan 155),
 *  the taken saved */
export const PAY_PARTS = { solve: 0.6, face: 0.25, saved: 0.15 } as const;
/** (plan 172 phase 13) The case's experience by its grade (it was the same 90 for any) */
export const GRADE_XP: Record<GradeLetter, number> = { S: 1.4, A: 1.25, B: 1, C: 0.75, D: 0.5 };
export const xpWon = (run: CaseRun): number => Math.round(run.def.xp * GRADE_XP[gradeOf(run).letter]);
/** The solve and the facing, by the grade */
export function payWon(run: CaseRun, saved = !!run.freed): number {
  const p = run.def.pay;
  return Math.round(p * (PAY_PARTS.solve + PAY_PARTS.face) * GRADE_PAY[gradeOf(run, saved).letter]);
}
/** The saved share (the taken freed) */
export const paySaved = (run: CaseRun) =>
  Math.round(run.def.pay * PAY_PARTS.saved * (run.losses ? FIGHT.savedAfter : 1));
/** (plan 172 phase 10) Where it is now: its lair, or the one it moved to after a fight lost */
export const lairOf = (run: CaseRun): Place => run.lair2 ?? run.def.creature.lair;
export function payOf(run: CaseRun, saved: boolean): number {
  return payWon(run, saved) + (saved ? paySaved(run) : 0);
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
  /** a weakness on it: how much shroud a second (beam/uv: in the beam; flare: within flareR; rhyme: while stilled) */
  burn: 55,
  flareR: 5,
  /** (plan 155) a lit flare draws the moth within this (m) */
  lure: 16,
  rhymeR: 10,
  /** (plan 155) the rhyme stills it this long, and works again only after this */
  stillMs: 6000,
  rhymeEveryMs: 20_000,
  /** the shroud grows back this much a second when nothing's on it */
  regrow: 12,
  /** (plan 155) the fight's tells: a blow's wind-up (ms), and how far past its reach it still lands (×) */
  windupMs: 500,
  reachSlack: 1.15,
  /** (plan 155) a blow shown this long after it lands (ms); out of its lair this long (ms) when first it sees prey */
  strikeMs: 450,
  emergeMs: 1600,
  /** (plan 155) at half its health it flees once (ms), its shroud growing back twice as fast — then returns */
  fleeAt: 0.5,
  fleeMs: 6000,
  /** (plan 155 F6b) the taken freed within this (m); a won case kept to be read this long (ms) */
  freeR: 2.4,
  keepWonMs: 15 * 60_000,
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
      if (
        s.is === "lie" &&
        (!s.proof ||
          !(
            clueOf(def, s.proof) ||
            (s.proof !== s.id && statementOf(def, s.proof)) ||
            (s.proof === routineProof(p.npc) && !!p.shift)
          ))
      )
        return `lie ${s.id} with no proof`;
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
    if (def.matrix && qid === "what") continue;
    for (const f of NEEDS[qid]) if (!sources.has(f)) return `${qid}: nothing shows ${f}`;
  }
  if (def.matrix) {
    // (plan 172 phase 2) what's true names one creature — its own; with the plant the set fits none, and the
    // plant has its cause to find
    const evs = (planted: boolean) => [
      ...new Set(
        [
          ...def.clues.filter((c) => planted || !c.planted).flatMap((c) => c.facts),
          ...def.people.flatMap((p) => p.says.flatMap((x) => x.facts)),
        ]
          .map(evOf)
          .filter((e): e is Evidence => !!e),
      ),
    ];
    const truly = evs(false);
    if (truly.length < 2) return "what: fewer than two kinds of evidence";
    if (fitting(truly).join() !== def.creature.kind) return "what: its evidence doesn't name it";
    const plant = def.clues.find((c) => c.planted);
    if (plant) {
      if (fitting(evs(true)).length) return "the plant doesn't make the set impossible";
      if (!plant.cause || !clueOf(def, plant.cause)) return "the plant has no cause to find";
    }
    if (!WEAKS_OF[def.creature.kind].includes(weakOf(def))) return "weak: not one of its two";
  }
  const q = (id: QuestionId) => def.questions.find((x) => x.id === id)?.answer;
  if (def.taken.length && q("who") !== def.taken[0].npc) return "who: not the taken";
  if (q("what") !== def.creature.kind) return "what: not the creature";
  if (q("weak") !== weakOf(def)) return "weak: not its weakness";
  if (q("where") !== "lair") return "where: not its lair";
  if (!def.title[0] || !def.brief[0]) return "no title or brief";
  return null;
}

/** (plan 155 phase 1) What gives an answer away (none: it's fair) — no clue names the lair or the weakness, the
 *  title and the brief don't name the taken, no Portuguese "(a)"/"(s)" or a raw key. For the generator's cases. */
export function giveaways(def: CaseDef): string[] {
  const out: string[] = [];
  const lair = def.creature.lair.name;
  const weak = WEAKNESS_NAME[weakOf(def)];
  for (const c of def.clues)
    for (const i of [0, 1] as const) {
      const t = c.text[i].toLowerCase();
      if (t.includes(lair[i].toLowerCase())) out.push(`${c.id} names the lair`);
      if (t.includes(weak[i].toLowerCase())) out.push(`${c.id} names the weakness`);
    }
  for (const t of def.taken) {
    const named = new RegExp(`(^|[^\\p{L}])${t.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u");
    for (const i of [0, 1] as const)
      if (named.test(def.title[i]) || named.test(def.brief[i])) out.push("the title or brief names the taken");
  }
  const texts: string[] = [
    ...def.title,
    ...def.brief,
    ...def.truth,
    ...def.clues.flatMap((c) => [...c.name, ...c.text]),
    ...def.people.flatMap((p) => p.says.flatMap((s) => [...s.q, ...s.a, ...(s.confess ?? [])])),
    ...def.questions.flatMap((q) => q.options.flatMap((o) => [...o.name, ...(o.dir ?? [])])),
  ];
  for (const t of texts) {
    if (/\((a|s|as|os|e)\)/.test(t)) out.push(`a placeholder: ${t.slice(0, 40)}`);
    if (/\b(undefined|null|NaN)\b/.test(t)) out.push(`a hole: ${t.slice(0, 40)}`);
    if (/(^|[\s—(])(de|em) (a|o|as|os) /.test(t)) out.push(`uncontracted: ${t.slice(0, 50)}`);
  }
  return out;
}

// ── the places in words (plan 155: Portuguese with their articles, contracted) ───────────────────────────────────
/** The town's buildings in Portuguese, with their article ("perto da padaria", not "perto de Bakery") */
export const PT_PLACE: Record<string, string> = {
  Headquarters: "a sede",
  "East block": "o bloco leste",
  "South block": "o bloco sul",
  Gatehouse: "a guarita",
  Boathouse: "a casa de barcos",
  "Grounds shed": "o galpão",
  "Bus shelter": "o abrigo do ônibus",
  "Gas station": "o posto de gasolina",
  Diner: "a lanchonete",
  Market: "o mercado",
  Bookshop: "a livraria",
  Bar: "o bar",
  Hardware: "a loja de ferragens",
  Motors: "a oficina",
  "Post office": "os correios",
  Laundromat: "a lavanderia",
  "Town hall": "a prefeitura",
  Hotel: "o hotel",
  Bakery: "a padaria",
  Depot: "o depósito",
  "Police station": "a delegacia",
  Clinic: "a clínica",
  Church: "a igreja",
  Barn: "o celeiro",
  Silo: "o silo",
  Farmhouse: "a casa da fazenda",
  "Salvage yard": "o ferro-velho",
  "Site office": "o escritório da obra",
  Sawmill: "a serraria",
  "Skate hall": "a pista de skate",
  Townhouse: "o sobrado",
  "Rest area hut": "a cabana do mirante",
  "Silver Lake boathouse": "a casa de barcos do lago",
  Cabin: "a cabana",
};
/** A building's name as a place in both languages: ["the Bakery", "a padaria"] */
export const placeName = (en: string): L => [/^the /i.test(en) ? en : `the ${en}`, PT_PLACE[en] ?? en];
/** "de" + a place named with its article, contracted: a saída → da saída */
export const de = (pt: string) => {
  const m = /^(as|os|a|o) (.*)$/i.exec(pt);
  return m ? `d${m[1].toLowerCase()} ${m[2]}` : `de ${pt}`;
};
/** "em" + a place, contracted: a mata → na mata */
export const em = (pt: string) => {
  const m = /^(as|os|a|o) (.*)$/i.exec(pt);
  return m ? `n${m[1].toLowerCase()} ${m[2]}` : `em ${pt}`;
};
/** The eight ways (x east, y south — the land's), in words */
export const BEARINGS: readonly L[] = [
  ["east", "leste"],
  ["south-east", "sudeste"],
  ["south", "sul"],
  ["south-west", "sudoeste"],
  ["west", "oeste"],
  ["north-west", "noroeste"],
  ["north", "norte"],
  ["north-east", "nordeste"],
];
export const bearingIndex = (dx: number, dy: number) =>
  (((Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) % 8) + 8) % 8) as number;
export const bearingOf = (dx: number, dy: number): L => BEARINGS[bearingIndex(dx, dy)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ── generated cases (F1, phase 10; plan 155 phase 1): from the town's lives and the dark ────────────────────────
export interface Spot {
  x: number;
  y: number;
  name: L;
}
/** What the generator knows of the world (the server gathers it: features/detective.ts) */
export interface CaseWorld {
  /** the town's people (cast NPCs with a home or work) — the taken and the witnesses (home: its door, named; work:
   *  the building's English name) */
  people: { npc: string; name: string; home?: Spot; work?: string; shift?: { from: number; to: number } }[];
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
  /** (plan 172 phase 15) false: Vortex brings none of these (under rank 4) — unless there's no one else to */
  vortex?: boolean;
  /** (plan 172 phases 2, 15) false: laid to be named without the meter or the recorder (under rank 4) */
  senior?: boolean;
  /** (plan 172 phase 15) false: nothing in it needs the torch's UV (under rank 2) */
  uv?: boolean;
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

/** (plan 172 phase 12) What each kind of case has at its scene that no other has */
export const KIND_CLUE: Record<Kind6, { name: L; text: L }> = {
  missing: {
    name: ln("The way home, broken off", "O caminho de casa, interrompido"),
    text: ln(
      "Footprints a person's size, an even stride — and then none. No scuffle. They stop mid-step.",
      "Pegadas do tamanho de uma pessoa, passo regular — e depois nenhuma. Sem luta. Param no meio do passo.",
    ),
  },
  lights: {
    name: ln("A lamp, dead", "Um poste, apagado"),
    text: ln(
      "The lamp's glass is whole, the wire's whole. It simply doesn't light — and the next one down flickers when you stand under it.",
      "O vidro do poste está inteiro, o fio também. Ele simplesmente não acende — e o seguinte pisca quando você fica debaixo.",
    ),
  },
  prints: {
    name: ln("A print, cast in the mud", "Uma pegada, moldada na lama"),
    text: ln(
      "Pressed deep — deeper than its size should go. Whatever made it weighed more than it looked, or carried something.",
      "Funda — mais do que o tamanho pede. O que a deixou pesava mais do que parecia, ou carregava algo.",
    ),
  },
  nest: {
    name: ln("A nest, not a bird's", "Um ninho, que não é de pássaro"),
    text: ln(
      "Rags, wire, a shoe lace, hair — woven round and slept in. Still warm at the middle.",
      "Trapos, arame, um cadarço, cabelo — trançados em roda, e alguém dormiu aqui. Ainda morno no meio.",
    ),
  },
  herd: {
    name: ln("Wool on the wire", "Lã no arame"),
    text: ln(
      "The whole herd pressed into this one corner hard enough to leave wool on the fence. None of them will look the other way.",
      "O rebanho todo se apertou neste canto com força de deixar lã na cerca. Nenhum olha para o outro lado.",
    ),
  },
  lake: {
    name: ln("A hole at the water's edge", "Um buraco à beira d'água"),
    text: ln(
      "Round, a pace across, the mud pushed up around it — from below. The water in it is still moving.",
      "Redondo, um passo de largura, a lama empurrada para cima em volta — de baixo. A água nele ainda se mexe.",
    ),
  },
};
/** (plan 172 phase 12) The three things a detective may ask before taking a case */
export function offerAsks(def: CaseDef): { q: L; a: L }[] {
  const T = def.taken.map((t) => t.name).join(", ");
  const kc = def.kind === "written" ? null : KIND_CLUE[def.kind as Kind6];
  return [
    {
      q: ln("What's there to see?", "O que há para ver?"),
      a: kc ? kc.text : def.brief,
    },
    {
      q: ln("Is anyone missing?", "Alguém sumiu?"),
      a: T
        ? ln(
            `${T}. Since last night. Nobody's said it aloud yet.`,
            `${T}. Desde ontem à noite. Ninguém disse em voz alta ainda.`,
          )
        : ln("Nobody. Yet.", "Ninguém. Ainda."),
    },
    {
      q: ln("What does it pay — and how long have I got?", "Quanto paga — e quanto tempo eu tenho?"),
      a: ln(
        `§${def.pay} done well, more of it for whoever's brought home. Three nights: each one it's out again, and it's worth less. After the third there's no case.`,
        `§${def.pay} bem feito, e mais por quem voltar para casa. Três noites: a cada uma ela sai de novo, e vale menos. Depois da terceira não há caso.`,
      ),
    },
  ];
}
/** The kinds a world can make now (each needs its places) */
export function kindsFor(w: CaseWorld): CaseKind[] {
  const out: CaseKind[] = [];
  const homes = w.people.filter((p) => p.home).length;
  if (homes >= 1 && w.people.length >= 3 && w.nests.length + w.woods.length + w.lamps.length + w.shores.length > 0)
    out.push("missing");
  if (w.lamps.length >= 3 && w.people.length >= 3) out.push("lights");
  if (w.edges.length && w.woods.length + w.shores.length > 0 && w.people.length >= 3) out.push("prints");
  if (w.nests.length && w.people.length >= 3) out.push("nest");
  if (w.herds.length && w.woods.length + w.nests.length > 0 && w.people.length >= 3) out.push("herd");
  if (w.shores.length && w.people.length >= 3) out.push("lake");
  return out;
}

type Kind6 = Exclude<CaseKind, "written">;
/** (plan 155) Which creatures fit each kind's story (the lore allows more than one where it can) */
const CREATURES_FOR: Record<Kind6, readonly CreatureKind[]> = {
  missing: ["shadowed", "hollow", "moth", "drowned"],
  lights: ["moth", "shadowed"],
  prints: ["hollow", "drowned"],
  nest: ["shadowed"],
  herd: ["hollow", "shadowed"],
  lake: ["drowned"],
};
/** What a taken person dropped: the "who" clue — the name's first letters only (enough among the three asked of) */
const ITEMS: { prop: string; name: L; worn: L; text: (m: string) => L }[] = [
  {
    prop: "scarf",
    name: ["A scarf in the snow", "Um cachecol na neve"],
    worn: ["a wool scarf", "um cachecol de lã"],
    text: (m) => [
      `A wool scarf, dropped, not put down — half buried where someone fell. Sewn on the label: “${m}.”`,
      `Um cachecol de lã, largado, não deixado — meio enterrado onde alguém caiu. Bordado na etiqueta: “${m}.”`,
    ],
  },
  {
    prop: "glove",
    name: ["A glove in the snow", "Uma luva na neve"],
    worn: ["leather gloves", "luvas de couro"],
    text: (m) => [
      `A leather glove, dropped, not put down — half buried where someone fell. Inked inside the cuff: “${m}.”`,
      `Uma luva de couro, largada, não deixada — meio enterrada onde alguém caiu. Escrito a tinta no punho: “${m}.”`,
    ],
  },
  {
    prop: "phone",
    name: ["A phone, screen cracked", "Um celular, tela rachada"],
    worn: ["a phone they never put down", "um celular que nunca larga"],
    text: (m) => [
      `A phone, screen cracked, half buried where someone fell. It lights up: eleven missed calls to “${m}…”`,
      `Um celular, tela rachada, meio enterrado onde alguém caiu. A tela acende: onze chamadas perdidas para “${m}…”`,
    ],
  },
  {
    prop: "keys",
    name: ["Keys in the snow", "Chaves na neve"],
    worn: ["a big ring of keys", "um molho de chaves enorme"],
    text: (m) => [
      `A ring of keys, dropped where someone fell. A tag on the ring: “${m}.”`,
      `Um molho de chaves, largado onde alguém caiu. Uma etiqueta no chaveiro: “${m}.”`,
    ],
  },
  {
    prop: "hat",
    name: ["A hat in the snow", "Um gorro na neve"],
    worn: ["a knitted hat", "um gorro de tricô"],
    text: (m) => [
      `A knitted hat, half buried where someone fell. Sewn inside: “${m}.”`,
      `Um gorro de tricô, meio enterrado onde alguém caiu. Costurado por dentro: “${m}.”`,
    ],
  },
];
/** (plan 155) Red herrings: true things that show nothing — linked, a stretch */
const STRAYS: { prop: string; name: L; text: L }[] = [
  {
    prop: "cigarette",
    name: ["A cigarette end", "Uma ponta de cigarro"],
    text: [
      "A cigarette end, smoked down to the filter. People wait about here; it's nothing.",
      "Uma ponta de cigarro, fumada até o filtro. Gente espera por aqui; não é nada.",
    ],
  },
  {
    prop: "bottle",
    name: ["A broken bottle", "Uma garrafa quebrada"],
    text: [
      "A broken bottle — frost in the cracks. Days old. Nothing to do with it.",
      "Uma garrafa quebrada — geada nas rachaduras. De dias atrás. Nada a ver.",
    ],
  },
  {
    prop: "receipt",
    name: ["A receipt", "Um recibo"],
    text: [
      "A receipt for coffee, three days old. Blown here.",
      "Um recibo de café, de três dias atrás. O vento trouxe.",
    ],
  },
  {
    prop: "dogprints",
    name: ["A dog's prints", "Pegadas de cachorro"],
    text: [
      "A dog's prints, circling, then off home. Somebody's dog off its lead.",
      "Pegadas de cachorro, rodando, depois para casa. Um cachorro solto, só isso.",
    ],
  },
];
const STRAY_UV = {
  prop: "bottle",
  name: ln("Something that glows", "Algo que brilha"),
  text: ln(
    "Under the UV: a splash glowing blue-white — sugar, from a spilled soda. Nothing to do with it.",
    "Sob o UV: um respingo brilhando branco-azulado — açúcar, de um refrigerante derramado. Nada a ver.",
  ),
};
/** The shortest start of `name` none of the others start with (the dropped thing's initials) */
const markOf = (name: string, others: string[]) => {
  for (let n = 1; n <= name.length; n++) {
    const p = name.slice(0, n).toLowerCase();
    if (!others.some((o) => o.toLowerCase().startsWith(p))) return name.slice(0, n);
  }
  return name;
};

/** A case made from the world (null: it can't make that kind now). Pure: the same seed and world, the same case. */
export function generateCase(id: string, seed: number, kind: CaseKind, w: CaseWorld): CaseDef | null {
  const r = rng(seed);
  if (!kindsFor(w).includes(kind) || kind === "written") return null;
  const k6 = kind as Kind6;
  const lairsOf = (z: Zone): Spot[] =>
    z === "woods" ? w.woods : z === "water" ? w.shores : z === "street" ? w.lamps : w.nests;
  const kinds = CREATURES_FOR[k6].filter((k) => lairsOf(CREATURES[k].zone).length > 0);
  if (!kinds.length) return null;
  const creature = pick(r, kinds);
  const cr = CREATURES[creature];
  const lairs = lairsOf(cr.zone);
  // the people: the taken (one with a home, for "missing"), one or two witnesses, the client (the office's, or
  // Vortex for the strange ones)
  const folk = shuffled(r, w.people);
  const takenP = kind === "missing" ? (folk.find((p) => p.home) ?? folk[0]) : folk[0];
  const rest = folk.filter((p) => p !== takenP);
  if (!takenP || rest.length < 2) return null;
  const nW = rest.length >= 3 && r() < 0.5 ? 2 : 1;
  const witnesses = rest.slice(0, nW);
  const strange = kind === "lights" || kind === "lake" || kind === "nest";
  const client =
    strange && (!w.office.length || (r() < 0.5 && w.vortex !== false))
      ? { npc: "vortex", name: "Vortex" }
      : w.office.length
        ? pick(r, w.office)
        : { npc: "vortex", name: "Vortex" };
  const vortex = client.npc === "vortex";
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
  // (plan 155) the decoys: one of its own kind of place another way from the scene, one of another kind — so only the
  // lair fits both the trail's bearing and the confession's kind of place
  const bear = (s: { x: number; y: number }) => bearingIndex(s.x - sceneSpot.x, s.y - sceneSpot.y);
  const lairBear = bear(lairSpot);
  const tagged: (Spot & { zone: SpotZone })[] = [
    ...w.woods.map((s) => ({ ...s, zone: "woods" as const })),
    ...w.lamps.map((s) => ({ ...s, zone: "street" as const })),
    ...w.shores.map((s) => ({ ...s, zone: "water" as const })),
    ...w.nests.map((s) => ({ ...s, zone: "nest" as const })),
    ...w.herds.map((s) => ({ ...s, zone: "field" as const })),
    ...w.edges.map((s) => ({ ...s, zone: "edge" as const })),
  ];
  const pool = shuffled(
    r,
    tagged.filter(
      (s) =>
        s.name[0] !== lairSpot.name[0] &&
        s.name[0] !== sceneSpot.name[0] &&
        Math.hypot(s.x - sceneSpot.x, s.y - sceneSpot.y) > 12,
    ),
  );
  const d1 =
    pool.find((s) => s.zone === cr.zone && bear(s) !== lairBear) ??
    pool.find((s) => s.zone !== cr.zone && bear(s) !== lairBear);
  const d2Ok = (s: (typeof pool)[number]) => s !== d1 && s.zone !== cr.zone && s.name[0] !== d1?.name[0];
  const d2 = pool.find((s) => d2Ok(s) && bear(s) === lairBear) ?? pool.find(d2Ok);
  if (!d1 || !d2) return null;
  const level = 0;
  const T = takenP.name;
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
  const S = sceneSpot.name;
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
  const add = (c: Omit<Clue, "id" | "level">) => {
    const one = { ...c, id: `c${clues.length + 1}`, level };
    clues.push(one);
    return one;
  };
  // who: something of theirs dropped (eye) — the name's first letters, enough among the three on the board
  // (plan 172 phase 4: the others it might be aren't your witnesses, where the town has more people)
  const whoPeople =
    rest.length >= nW + 2 ? [takenP, rest[rest.length - 1], rest[rest.length - 2]] : [takenP, rest[0], rest[1]];
  const item = pick(r, ITEMS);
  const mark = markOf(
    T,
    whoPeople.slice(1).map((p) => p.name),
  );
  add({
    kind: "dropped",
    ...nearOpen(1.5, 4),
    z: 0,
    tool: "eye",
    name: item.name,
    text: item.text(mark),
    facts: ["who"],
    prop: item.prop,
  });
  // (plan 172 phase 2) what: the matrix — its kinds of evidence (one of them faint), and one planted kind with its
  // innocent cause beside it. Under Senior, only what's read without the meter or the recorder is laid (the voice,
  // then, is in a witness's account).
  const senior = w.senior !== false;
  const uvOk = w.uv !== false;
  const readable = (e: Evidence) =>
    (senior || (EV_TOOL[e] !== "meter" && EV_TOOL[e] !== "recorder")) && (uvOk || EV_TOOL[e] !== "uv");
  const mine = EV_OF[creature];
  const laid = shuffled(r, mine.filter(readable));
  const faintOne = laid.length >= 3 ? laid[laid.length - 1] : null;
  for (const e of laid) {
    const ec = EV_CLUE[e];
    add({
      kind: ec.kind,
      ...nearOpen(2, 9),
      z: ec.z,
      tool: EV_TOOL[e],
      name: ec.name,
      text: e === faintOne ? ec.faint : ec.text,
      facts: [`ev:${e}`],
      ...(ec.prop ? { prop: ec.prop } : {}),
      ev: e,
      ...(e === faintOne ? { faint: true } : {}),
    });
  }
  const plantKind = pick(
    r,
    EVIDENCE.filter((e) => !mine.includes(e) && readable(e)),
  );
  const pc = EV_CLUE[plantKind];
  const plant = add({
    kind: pc.kind,
    ...nearOpen(3, 9),
    z: pc.z,
    tool: EV_TOOL[plantKind],
    name: pc.name,
    text: pc.text,
    facts: [`ev:${plantKind}`],
    ...(pc.prop ? { prop: pc.prop } : {}),
    ev: plantKind,
    planted: true,
  });
  const cz = EV_CAUSE[plantKind];
  const causeAt = (() => {
    for (let i = 0; i < 12; i++) {
      const q = near(r, plant, 1.2, 3);
      if (open(q.x, q.y)) return q;
    }
    return near(r, plant, 1.2, 3);
  })();
  const cause = add({
    kind: "stray",
    ...causeAt,
    z: 0,
    tool: "eye",
    name: cz.name,
    text: cz.text,
    facts: [],
    ...(cz.prop ? { prop: cz.prop } : {}),
    explains: plant.id,
  });
  plant.cause = cause.id;
  // where-a: its trail toward the lair (eye) — a bearing, never the place (plan 155)
  const way = BEARINGS[lairBear];
  const trail = add({
    kind: cr.trail.kind,
    ...towardOpen(9 + r() * 3),
    z: 0,
    tool: "eye",
    name: cr.trail.name,
    text: ln(`It leads off to the ${way[0]}, on out of sight.`, `Segue para o ${way[1]}, até sumir de vista.`),
    facts: ["where-a"],
    prop: cr.trail.prop,
  });
  // weak (plan 172 phase 2, F5a): one of its two, proven by what it shied from on its way
  const weak = pick(r, WEAKS_OF[creature]);
  const rhyme = RHYMES[creature];
  const wp = WEAK_PROOF[weak];
  add({
    kind: wp.kind,
    ...nearOpen(4, 10),
    z: 0,
    tool: "eye",
    name: wp.name,
    text: wp.text(rhyme),
    facts: ["weak"],
    ...(wp.prop ? { prop: wp.prop } : {}),
  });
  // (plan 155) a red herring: true, and nothing to do with it
  const stray = pick(r, STRAYS);
  const strayClue = add({
    kind: "stray",
    ...nearOpen(2, 11),
    z: 0,
    tool: r() < 0.5 ? "eye" : "magnifier",
    name: stray.name,
    text: stray.text,
    facts: [],
    prop: stray.prop,
  });
  // (plan 172 phase 12) a thing only this kind of case has at its scene (it answers nothing: it's what was seen)
  {
    const r2 = rng((seed ^ 0x51ed27) >>> 0);
    const kc = KIND_CLUE[k6];
    let at = near(r2, sceneSpot, 2, 9);
    for (let i = 0; i < 8 && !open(at.x, at.y); i++) at = near(r2, sceneSpot, 2, 9);
    add({ kind: "stray", ...at, z: 0, tool: "eye", name: kc.name, text: kc.text, facts: [] });
  }
  // ── the people (F3a; plan 155: one or two witnesses, the lie in any slot with its own proof) ──
  const liar = pick(r, witnesses);
  const L0 = liar.name;
  // (plan 172 phase 4) a third shape: an alibi that names the other witness — who was alone (the proof is their word)
  const other = witnesses.find((q) => q !== liar);
  const shapeC = !!other && r() < 0.4;
  const shapeB = !shapeC && r() < 0.5;
  // (plan 172, what was left) shape D — the alibi against the routine: the liar "worked late" at a place whose
  // shift ends in the evening; what proves it is their own routine (the profile's). No dice thrown for it: a liar
  // with such a shift, in neither of the other shapes.
  const shapeD =
    !shapeB && !shapeC && !!liar.work && !!liar.shift && liar.shift.from < liar.shift.to && liar.shift.to <= 22;
  let proofId = trail.id;
  if (shapeB) {
    const uvProof = r() < 0.5 && uvOk;
    proofId = add({
      kind: "trace",
      ...nearOpen(2, 7),
      z: 1,
      tool: uvProof ? "uv" : "printkit",
      name: uvProof
        ? ln("A hand stamp, smeared", "Um carimbo de mão, borrado")
        : ln("A clean print", "Uma digital nítida"),
      text: uvProof
        ? ln(
            `Under the UV: a club's hand stamp, rubbed off on the rail — the ink only UV shows. ${L0} had one on last night. ${L0} was here.`,
            `Sob o UV: um carimbo de mão de boate, esfregado no corrimão — a tinta que só o UV mostra. ${L0} estava com um ontem à noite. ${L0} esteve aqui.`,
          )
        : ln(
            `Dusted: a person's hand, every line sharp — it matches ${L0}'s, on the agency's file. ${L0} was here last night.`,
            `Pó revelador: a mão de uma pessoa, cada linha nítida — bate com a de ${L0}, no arquivo da agência. ${L0} esteve aqui ontem à noite.`,
          ),
      facts: [],
      prop: "post",
    }).id;
  }
  // (at least one UV clue a case: the red herring under the UV if none)
  if (uvOk && !clues.some((c) => c.tool === "uv"))
    Object.assign(strayClue, { tool: "uv", name: STRAY_UV.name, text: STRAY_UV.text, prop: STRAY_UV.prop });
  const zoneWay = ZONE_WAY[cr.zone];
  const opp = BEARINGS[(lairBear + 4) % 8];
  const workName = (p: (typeof folk)[number]) => (p.work ? placeName(p.work) : null);
  const alibi = (p: (typeof folk)[number]): Omit<Statement, "id"> => {
    const wk = workName(p);
    const home = p.home?.name;
    return {
      q: ln("Where were you last night?", "Onde você estava ontem à noite?"),
      a: ln(
        `${wk ? `At ${wk[0]} till late, then` : "Out, then"} home${home ? ` to ${home[0]}` : ""}.`,
        `${wk ? `No trabalho, ${em(wk[1])}, até tarde; depois` : "Fora; depois"} para casa${home ? `, ${em(home[1])}` : ""}.`,
      ),
      is: "truth",
      facts: [],
    };
  };
  const liarSays: Omit<Statement, "id">[] = [
    mine.includes("voice")
      ? {
          q: ln("Did you hear anything?", "Você ouviu alguma coisa?"),
          a: ln(
            "A voice. Close — right by my ear — and when I turned there was nobody. I don't know what I heard.",
            "Uma voz. Perto — colada no meu ouvido — e quando virei não tinha ninguém. Não sei o que ouvi.",
          ),
          is: "doubt",
          facts: ["ev:voice"],
        }
      : {
          q: ln("Did you hear anything?", "Você ouviu alguma coisa?"),
          a: ln(
            "Nothing. That's what I mean — no wind, no dogs. Nothing at all, for a minute.",
            "Nada. É isso — sem vento, sem cachorro. Nada mesmo, por um minuto.",
          ),
          is: "doubt",
          facts: [],
        },
    shapeB
      ? {
          q: ln(`Were you out by ${S[0]} last night?`, `Você esteve perto ${de(S[1])} ontem à noite?`),
          a: ln("No. Home by nine, door locked.", "Não. Em casa às nove, porta trancada."),
          is: "lie",
          proof: proofId,
          confess: ln(
            `…Yes. I was there. I saw it — it went ${zoneWay[0]}, carrying someone. I didn't tell anyone. Who'd believe me?`,
            `…Sim. Eu estava lá. Eu vi — foi ${zoneWay[1]}, carregando alguém. Não contei a ninguém. Quem ia acreditar?`,
          ),
          facts: ["where-b"],
        }
      : {
          q: ln("Did you see which way they went?", "Você viu para que lado foram?"),
          a: ln(
            `Back toward town — ${opp[0]}. I'm sure of it.`,
            `De volta para a cidade — para o ${opp[1]}. Tenho certeza.`,
          ),
          is: "lie",
          proof: proofId,
          confess: ln(
            `…All right. Not toward town. It went ${zoneWay[0]}, with someone over its shoulder. I ran.`,
            `…Está bem. Não foi para a cidade. Foi ${zoneWay[1]}, com alguém no ombro. Eu corri.`,
          ),
          facts: ["where-b"],
        },
    ...(shapeB || shapeC || shapeD ? [] : [alibi(liar)]),
  ];
  if (shapeD && liar.shift) {
    const wk = workName(liar) ?? ln("work", "o trabalho");
    const to = Math.round(liar.shift.to) % 24;
    liarSays[1] = {
      q: ln("Where were you last night?", "Onde você estava ontem à noite?"),
      a: ln(
        `I was at ${wk[0]}, working. We shut late — past midnight. Then straight home.`,
        `Eu estava no trabalho, ${em(wk[1])}. Fechamos tarde — depois da meia-noite. Depois, direto para casa.`,
      ),
      claims: [
        ln(`I was at ${wk[0]}, working.`, `Eu estava no trabalho, ${em(wk[1])}.`),
        ln("We shut late — past midnight.", "Fechamos tarde — depois da meia-noite."),
        ln("Then straight home.", "Depois, direto para casa."),
      ],
      false: 1,
      is: "lie",
      proof: routineProof(liar.npc),
      confess: ln(
        `…No. ${cap(wk[0])} shuts at ${to}:00, you know that already. I was out by ${S[0]} — and I saw it go ${zoneWay[0]}, carrying someone.`,
        `…Não. Lá fecha às ${to}h, você já sabe. Eu estava perto ${de(S[1])} — e vi aquilo ir ${zoneWay[1]}, carregando alguém.`,
      ),
      facts: ["where-b"],
    };
  }
  const ALONE_Q = ln("Who were you with last night?", "Com quem você estava ontem à noite?");
  if (shapeC && other) {
    const wk = workName(other);
    liarSays[1] = {
      q: ln("Where were you last night?", "Onde você estava ontem à noite?"),
      a: ln(
        `With ${other.name}${wk ? `, at ${wk[0]}` : ""} — till late. Ask ${other.name}.`,
        `Com ${other.name}${wk ? `, ${em(wk[1])}` : ""} — até tarde. Pergunte a ${other.name}.`,
      ),
      is: "lie",
      proof: "?",
      confess: ln(
        `…No. I wasn't with ${other.name}. I was out by ${S[0]}, where I shouldn't have been — and I saw it go ${zoneWay[0]}, carrying someone.`,
        `…Não. Eu não estava com ${other.name}. Estava perto ${de(S[1])}, onde não devia — e vi aquilo ir ${zoneWay[1]}, carregando alguém.`,
      ),
      facts: ["where-b"],
    };
  }
  let sn = 1;
  const sid = () => `s${++sn}`;
  const clientSays: Statement[] = [
    {
      id: "s1",
      q: ln("What happened?", "O que aconteceu?"),
      a: vortex
        ? ln(
            `*kkzzt* somebody walked out of my cameras by ${S[0]}. ${item.worn[0]}, that's all the tape shows. didn't walk back in.`,
            `*kkzzt* alguém saiu das minhas câmeras perto ${de(S[1])}. ${item.worn[1]}, é só o que a fita mostra. não voltou.`,
          )
        : ln(
            `Someone from round here — I only know them to nod to — walked past ${S[0]} last night and never got home. ${cap(item.worn[0])}, always.`,
            `Alguém daqui — só conheço de vista — passou perto ${de(S[1])} ontem à noite e nunca chegou em casa. Sempre com ${item.worn[1]}.`,
          ),
      is: "truth",
      facts: [],
    },
  ];
  const people: Person[] = [{ npc: client.npc, name: client.name, role: "client", says: clientSays }];
  for (const wp of witnesses) {
    const says: Omit<Statement, "id">[] =
      wp === liar
        ? shuffled(r, liarSays)
        : shuffled(r, [
            shapeC
              ? {
                  q: ALONE_Q,
                  a: ln(
                    "Nobody. I shut up early and went home on my own — saw no one all evening.",
                    "Ninguém. Fechei cedo e fui para casa só — não vi ninguém a noite toda.",
                  ),
                  is: "truth" as const,
                  facts: [],
                }
              : alibi(wp),
            r() < 0.5
              ? {
                  q: ln("Did you see anything?", "Você viu alguma coisa?"),
                  a: mine.includes("lamps")
                    ? ln(
                        "The lamps. They went out down the street one after another, like something walking under them — and came back on behind it.",
                        "Os postes. Foram apagando rua abaixo, um depois do outro, como se algo andasse debaixo deles — e acendiam de novo atrás.",
                      )
                    : ln(
                        "Something by the fence, standing too still. I looked again and it wasn't there. I couldn't tell you what.",
                        "Algo junto à cerca, parado demais. Olhei de novo e não estava. Não sei dizer o quê.",
                      ),
                  is: "truth" as const,
                  facts: mine.includes("lamps") ? ["ev:lamps"] : [],
                }
              : {
                  q: ln("Do you know who's missing?", "Você sabe quem sumiu?"),
                  a: ln(
                    `I think so. ${T} — always had ${item.worn[0]}. Haven't seen ${T} since yesterday.`,
                    `Acho que sim. ${T} — sempre com ${item.worn[1]}. Não vejo ${T} desde ontem.`,
                  ),
                  is: "truth" as const,
                  facts: ["who"],
                },
          ]);
    people.push({
      npc: wp.npc,
      name: wp.name,
      role: "witness",
      says: says.map((s) => ({ ...s, id: sid() })),
      ...(wp.shift ? { shift: wp.shift } : {}),
    });
  }
  if (shapeC) {
    const cross = people.flatMap((q) => q.says).find((x) => x.q === ALONE_Q);
    for (const q of people) for (const x of q.says) if (x.proof === "?") x.proof = cross?.id ?? trail.id;
  }
  // (plan 172 phase 4) the canvass: others of the town who saw nothing, and say so their way
  for (const bp of rest.slice(nW, nW + 3)) {
    if (bp.npc === client.npc) continue;
    people.push({
      npc: bp.npc,
      name: bp.name,
      role: "bystander",
      says: [
        {
          id: sid(),
          q: ln("Did you see or hear anything last night?", "Você viu ou ouviu alguma coisa ontem à noite?"),
          a: pick(r, NOTHING),
          is: "truth",
          facts: [],
        },
      ],
    });
  }
  // (plan 172 phase 3, F3a) its trail past the tape: stretches 20–40 m apart toward the lair, each picked up with
  // what fits its creature, stopping short of it
  const trailTool: ClueTool = creature === "moth" && uvOk ? "uv" : creature === "hollow" ? "magnifier" : "eye";
  clues.push(
    ...trailStretches(
      r,
      sceneSpot,
      lairSpot,
      Math.hypot(trail.x - sceneSpot.x, trail.y - sceneSpot.y),
      { kind: cr.trail.kind, name: cr.trail.name, prop: cr.trail.prop, tool: trailTool, level },
      open,
    ),
  );
  // ── the board ──
  const whoOpts = shuffled(r, whoPeople).map((p) => ({ id: p.npc, name: ln(p.name, p.name) }));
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
      answer: weak,
    },
    {
      id: "where",
      q: QUESTION_TEXT.where,
      options: shuffled(r, [
        // (plan 172 phase 3: the places named, no bearing on them — the trail's followed, or drawn on the map table)
        { id: "lair", name: lairName },
        { id: "d1", name: d1.name },
        { id: "d2", name: d2.name },
      ]),
      answer: "lair",
    },
  ];
  // (plan 155) two or three ways each kind is brought — the place named, never the taken
  const s0 = S[0];
  const s1 = S[1];
  const told: Record<Kind6, [L, L][]> = {
    missing: [
      [
        ln("Someone didn't come home", "Alguém não voltou para casa"),
        ln(
          `Someone from my street never got home last night. They were last seen by ${s0}. Please — find them.`,
          `Alguém da minha rua não chegou em casa ontem à noite. Foi visto pela última vez perto ${de(s1)}. Por favor — encontre essa pessoa.`,
        ),
      ],
      [
        ln("The empty house", "A casa vazia"),
        ln(
          `A house on my street stayed dark all night, the door unlocked. Whoever lives there walked by ${s0} and never got home.`,
          `Uma casa da minha rua ficou apagada a noite toda, a porta destrancada. Quem mora lá passou perto ${de(s1)} e nunca chegou.`,
        ),
      ],
      [
        ln("Gone between two streets", "Sumiu entre duas ruas"),
        ln(
          `Someone left work last night, walked past ${s0}, and just… stopped. Nobody's seen them since.`,
          `Alguém saiu do trabalho ontem à noite, passou perto ${de(s1)} e simplesmente… parou. Ninguém viu mais.`,
        ),
      ],
    ],
    lights: vortex
      ? [
          [
            ln("The lamps that go out", "Os postes que apagam"),
            ln(
              `*kkzzt* ${s0.toLowerCase()} go dark one by one. something's eating them. and somebody.`,
              `*kkzzt* ${s1.toLowerCase()} apagam um por um. algo está comendo eles. e alguém.`,
            ),
          ],
        ]
      : [
          [
            ln("The lamps that go out", "Os postes que apagam"),
            ln(
              `Every night ${s0} go out, one by one. Last night someone walked under them and didn't come out the other side.`,
              `Toda noite ${s1} apagam, um por um. Ontem alguém passou debaixo deles e não saiu do outro lado.`,
            ),
          ],
          [
            ln("A street gone dark", "Uma rua no escuro"),
            ln(
              `${cap(s0)} were out again last night — and someone who walked home under them hasn't been seen since.`,
              `${cap(s1)} ficaram apagados de novo ontem à noite — e alguém que voltava para casa debaixo deles sumiu.`,
            ),
          ],
        ],
    prints: [
      [
        ln("Prints that end in the snow", "Pegadas que terminam na neve"),
        ln(
          `There are prints by ${s0} — someone's boots, and beside them something else. Both stop. Just stop.`,
          `Há pegadas perto ${de(s1)} — as botas de alguém e, ao lado, outra coisa. As duas param. Simplesmente param.`,
        ),
      ],
      [
        ln("Two sets of prints", "Dois pares de pegadas"),
        ln(
          `Two sets of prints went out past ${s0} last night. One was a person's. Only the other came back.`,
          `Dois pares de pegadas passaram perto ${de(s1)} ontem à noite. Um era de gente. Só o outro voltou.`,
        ),
      ],
    ],
    nest: vortex
      ? [
          [
            ln("A nest where none should be", "Um ninho onde não devia haver"),
            ln(
              `*kkzzt* a nest at ${s0.toLowerCase()}. wasn't there yesterday. somebody went to look.`,
              `*kkzzt* um ninho ${em(s1.toLowerCase())}. ontem não estava. alguém foi olhar.`,
            ),
          ],
        ]
      : [
          [
            ln("A nest where none should be", "Um ninho onde não devia haver"),
            ln(
              `There's one of those nests by ${s0} — new. Someone went over to see it and that's the last of them.`,
              `Tem um daqueles ninhos perto ${de(s1)} — novo. Alguém foi ver e foi a última vez.`,
            ),
          ],
          [
            ln("Something sleeps in the wood", "Algo dorme na mata"),
            ln(
              `Something sleeps by ${s0} in the day. Last night it woke — and someone walking by is gone.`,
              `Algo dorme perto ${de(s1)} de dia. Ontem à noite acordou — e alguém que passava sumiu.`,
            ),
          ],
        ],
    herd: [
      [
        ln("The herd gone quiet", "O rebanho calado"),
        ln(
          `The animals at ${s0} have gone quiet — not a sound for two days. Someone went to check on them.`,
          `Os animais ${em(s1)} ficaram quietos — nem um som há dois dias. Alguém foi ver.`,
        ),
      ],
      [
        ln("Nothing grazes", "Nada pasta"),
        ln(
          `Nothing grazes at ${s0} any more. The last person who went out there didn't come back.`,
          `Nada mais pasta ${em(s1)}. A última pessoa que foi lá não voltou.`,
        ),
      ],
    ],
    lake: vortex
      ? [
          [
            ln("Something under the ice", "Algo debaixo do gelo"),
            ln(
              "*kkzzt* the ice hums. someone's under it. somebody heard it too, went closer.",
              "*kkzzt* o gelo zumbe. tem alguém embaixo. alguém ouviu também, chegou mais perto.",
            ),
          ],
        ]
      : [
          [
            ln("Something under the ice", "Algo debaixo do gelo"),
            ln(
              `Someone's singing under the ice by ${s0}. Someone from round here went down to look and didn't come back up.`,
              `Alguém canta debaixo do gelo perto ${de(s1)}. Alguém daqui desceu para ver e não voltou.`,
            ),
          ],
          [
            ln("Wet footprints", "Pegadas molhadas"),
            ln(
              `Wet footprints come up from ${s0} every night — in this frost. Someone followed them back down.`,
              `Pegadas molhadas sobem ${de(s1)} toda noite — com esta geada. Alguém as seguiu de volta.`,
            ),
          ],
        ],
  };
  const [title, brief] = pick(r, told[k6]);
  const took = tookOf(creature);
  const def: CaseDef = {
    id,
    kind,
    source: "generated",
    title,
    brief,
    client,
    scene: { ...at(sceneSpot), r: CASE.sceneR },
    clues,
    people,
    questions,
    creature: { kind: creature, lair: { ...at(lairSpot), name: lairName } },
    matrix: true,
    weak,
    places: { d1: { ...at(d1), name: d1.name }, d2: { ...at(d2), name: d2.name } },
    taken: [{ npc: takenP.npc, name: T }],
    truth: ln(
      `${cr.name[0]} ${took[0]} ${T} by ${s0} and carried them to ${lairName[0]}. ${cr.lore[0]} ${HURT_BY[weak][0]}`,
      `${cr.name[1]} ${took[1]} ${T} de perto ${de(s1)} até ${lairName[1]}. ${cr.lore[1]} ${HURT_BY[weak][1]}`,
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
  /** (plan 172 phase 14) what hurts it — one of its creature's two (none: the creature's own); where it goes if a
   *  fight's lost (the first decoy's name is that place's); its trail past the tape, stretch by stretch */
  weak?: Weakness;
  lair2?: { x: number; y: number; level: number };
  trail?: { x: number; y: number }[];
  /** (plan 172, what was left) laid as the matrix: clues 2 and 3 are two of its creature's kinds of evidence, "what"
   *  wants them joined; `plant`: where a false trace lies (a kind that isn't its own), its innocent cause beside it */
  matrix?: boolean;
  plant?: { x: number; y: number; level: number };
}
/** A written matrix case's two kinds of evidence (those read without the meter or the recorder first) and its false one */
export function writtenEvidence(k: CreatureKind): { a: Evidence; b: Evidence; plant: Evidence } {
  const easy = (e: Evidence) => (EV_TOOL[e] === "meter" || EV_TOOL[e] === "recorder" ? 1 : 0);
  const mine = [...EV_OF[k]].sort((x, y) => easy(x) - easy(y));
  const others = EVIDENCE.filter((e) => !EV_OF[k].includes(e)).sort((x, y) => easy(x) - easy(y));
  return { a: mine[0], b: mine[1], plant: others[0] };
}
export const WRITTEN_MAX = 40;
export const WRITTEN_TRAIL = 8;
/** (plan 172 phase 14) What's wrong or thin in a written case, said before it's kept (none: nothing) */
export function warnWritten(w: WrittenCase): L[] {
  const out: L[] = [];
  const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const D = far(w.scene, w.lair);
  if (D < 40)
    out.push([
      `The lair is ${Math.round(D)} m from the scene: it'll be seen from the tape.`,
      `O covil está a ${Math.round(D)} m da cena: dá para ver da fita.`,
    ]);
  w.clues.forEach((c, i) => {
    if (c.at.level === w.scene.level && far(c.at, w.scene) > CASE.sceneR + 6)
      out.push([`Clue ${i + 1} lies outside the scene's ring.`, `A pista ${i + 1} está fora do círculo da cena.`]);
    for (let j = 0; j < i; j++)
      if (far(c.at, w.clues[j].at) < 1 && c.at.level === w.clues[j].at.level)
        out.push([
          `Clues ${j + 1} and ${i + 1} lie on each other.`,
          `As pistas ${j + 1} e ${i + 1} estão uma sobre a outra.`,
        ]);
  });
  if (w.weak && !WEAKS_OF[w.creature].includes(w.weak))
    out.push([
      `${WEAKNESS_NAME[w.weak][0]} isn't one of this creature's two.`,
      `${WEAKNESS_NAME[w.weak][1]} não é uma das duas desta criatura.`,
    ]);
  let last = 0;
  (w.trail ?? []).forEach((t, i) => {
    const along = far(t, w.scene);
    if (along <= last || far(t, w.lair) >= far(w.scene, w.lair))
      out.push([
        `Trail stretch ${i + 1} doesn't lead on toward the lair.`,
        `O trecho ${i + 1} do rastro não segue em direção ao covil.`,
      ]);
    last = along;
  });
  if (w.lair2 && far(w.lair2, w.lair) < 60)
    out.push(["The second lair is too near the first.", "O segundo covil está perto demais do primeiro."]);
  if (w.matrix && !w.plant)
    out.push(["A matrix with no false trace: nothing to call.", "Uma matriz sem vestígio falso: nada a desmascarar."]);
  if (w.matrix && w.plant && far(w.plant, w.scene) > CASE.sceneR + 6)
    out.push(["The false trace lies outside the scene.", "O vestígio falso está fora da cena."]);
  if (!w.lair2)
    out.push([
      "No second lair: a fight lost, it only mends where it is.",
      "Sem segundo covil: perdida a luta, ela só se recupera onde está.",
    ]);
  if (w.taken && (w.taken === w.witness || w.taken === w.client))
    out.push([
      "The taken can't be the witness or the client.",
      "Quem foi levado não pode ser a testemunha nem o cliente.",
    ]);
  return out;
}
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
    ...(isWeakness(o.weak) && WEAKS_OF[o.creature].includes(o.weak) ? { weak: o.weak } : {}),
    ...(o.lair2 && typeof o.lair2 === "object" ? { lair2: pt(o.lair2) } : {}),
    ...(o.matrix === true ? { matrix: true } : {}),
    ...(o.matrix === true && o.plant && typeof o.plant === "object" ? { plant: pt(o.plant) } : {}),
    ...(Array.isArray(o.trail) && o.trail.length
      ? {
          trail: o.trail.slice(0, WRITTEN_TRAIL).map((q) => {
            const a = pt(q);
            return { x: a.x, y: a.y };
          }),
        }
      : {}),
  };
  if (!w.title || !w.brief || !w.taken || !w.witness || !w.client || !w.lair.name || !w.decoys[0] || !w.decoys[1])
    return null;
  return w;
}
/** (plan 155) An admin's words in both languages: "English || Português" (one text: the same in both) */
export const bothOf = (s: string): L => {
  const i = s.indexOf("||");
  if (i < 0) return [s, s];
  const en = s.slice(0, i).trim();
  const pt = s.slice(i + 2).trim();
  return [en || pt, pt || en];
};
/** A written case as a case (its own words, "en || pt" for both languages; the generator's where it left them empty) */
export function writtenCase(id: string, w: WrittenCase): CaseDef | null {
  const cr = CREATURES[w.creature];
  const both = bothOf;
  const C = (i: number, en: L) => (w.clues[i].text ? both(w.clues[i].text) : en);
  const lair = both(w.lair.name);
  const cl = (i: number, kind: ClueKind, tool: ClueTool, name: L, text: L, facts: string[], prop?: string): Clue => ({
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
    ...(prop ? { prop } : {}),
  });
  const sc = w.scene;
  const bearing = bearingOf(w.lair.x - sc.x, w.lair.y - sc.y);
  const dist = (x: number, y: number) => Math.max(10, Math.round(Math.hypot(x - sc.x, y - sc.y) / 10) * 10);
  const wev = w.matrix ? writtenEvidence(w.creature) : null;
  const evClue = (i: number, e: Evidence): Clue => ({
    ...cl(i, EV_CLUE[e].kind, EV_TOOL[e], EV_CLUE[e].name, EV_CLUE[e].text, [`ev:${e}`], EV_CLUE[e].prop),
    ev: e,
  });
  const clues: Clue[] = [
    cl(
      0,
      "dropped",
      "eye",
      ["Something of theirs", "Algo de quem foi levado"],
      [`${w.takenName}'s — dropped where they fell.`, `De ${w.takenName} — caiu onde a pessoa caiu.`],
      ["who"],
      "scarf",
    ),
    wev
      ? evClue(1, wev.a)
      : cl(
          1,
          "hand",
          "printkit",
          ["A handprint", "Uma marca de mão"],
          ["Dusted: not a person's hand.", "Pó revelador: não é mão de gente."],
          ["what-a"],
          "post",
        ),
    wev ? evClue(2, wev.b) : cl(2, cr.mark.kind, cr.mark.tool, cr.mark.name, cr.mark.text, ["what-b"], cr.mark.prop),
    cl(
      3,
      cr.trail.kind,
      "eye",
      cr.trail.name,
      [`It leads off to the ${bearing[0]}, on out of sight.`, `Segue para o ${bearing[1]}, até sumir de vista.`],
      ["where-a"],
      cr.trail.prop,
    ),
    cl(
      4,
      "page",
      "eye",
      ["A torn page", "Uma página rasgada"],
      [`“${RHYMES[w.creature][0]}”`, `“${RHYMES[w.creature][1]}”`],
      ["weak"],
      "page",
    ),
    // (plan 172 phase 14) its trail past the tape, as its author laid it
    ...(w.trail ?? []).map(
      (t, i): Clue => ({
        id: `t${i + 1}`,
        kind: cr.trail.kind,
        x: t.x,
        y: t.y,
        z: 0,
        level: 0,
        tool: "eye",
        name: cr.trail.name,
        text:
          i + 1 === (w.trail ?? []).length
            ? ["More of it — and here it stops. It's near.", "Mais disso — e aqui acaba. Está perto."]
            : ["More of it, going on.", "Mais disso, seguindo adiante."],
        facts: ["where-a"],
        ...(cr.trail.prop ? { prop: cr.trail.prop } : {}),
        trail: i + 1,
      }),
    ),
  ];
  // (the matrix's false trace: a kind that isn't its creature's, and what really made it, two steps off)
  if (wev && w.plant) {
    const pc = EV_CLUE[wev.plant];
    const cz = EV_CAUSE[wev.plant];
    clues.push(
      {
        id: "c6",
        kind: pc.kind,
        x: w.plant.x,
        y: w.plant.y,
        z: pc.z,
        level: w.plant.level,
        tool: EV_TOOL[wev.plant],
        name: pc.name,
        text: pc.text,
        facts: [`ev:${wev.plant}`],
        ...(pc.prop ? { prop: pc.prop } : {}),
        ev: wev.plant,
        planted: true,
        cause: "c7",
      },
      {
        id: "c7",
        kind: "stray",
        x: w.plant.x + 1.6,
        y: w.plant.y + 0.8,
        z: 0,
        level: w.plant.level,
        tool: "eye",
        name: cz.name,
        text: cz.text,
        facts: [],
        ...(cz.prop ? { prop: cz.prop } : {}),
        explains: "c6",
      },
    );
  }
  const zoneWay = ZONE_WAY[cr.zone];
  const took = tookOf(w.creature);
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
            a: w.says.heard ? both(w.says.heard) : cr.heard,
            is: "doubt",
            facts: wev ? (EV_OF[w.creature].includes("voice") ? ["ev:voice"] : []) : ["what-b"],
          },
          {
            id: "s4",
            q: ["Did you see which way it went?", "Você viu para que lado foi?"],
            a: w.says.lie ? both(w.says.lie) : ["No. Nobody went anywhere.", "Não. Ninguém foi a lugar nenhum."],
            is: "lie",
            proof: "c4",
            confess: [
              `…All right. I saw it. It went ${zoneWay[0]}, carrying someone.`,
              `…Está bem. Eu vi. Foi ${zoneWay[1]}, carregando alguém.`,
            ],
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
        answer: w.weak ?? cr.weak,
      },
      {
        id: "where",
        q: QUESTION_TEXT.where,
        options: [
          {
            id: "lair",
            name: lair,
            dir: [
              `${bearing[0]}, ~${dist(w.lair.x, w.lair.y)} m from the scene`,
              `para o ${bearing[1]}, a ~${dist(w.lair.x, w.lair.y)} m da cena`,
            ] as L,
          },
          { id: "d1", name: both(w.decoys[0]) },
          { id: "d2", name: both(w.decoys[1]) },
        ],
        answer: "lair",
      },
    ],
    creature: { kind: w.creature, lair: { x: w.lair.x, y: w.lair.y, level: w.lair.level, name: lair } },
    ...(w.weak ? { weak: w.weak } : {}),
    ...(wev ? { matrix: true } : {}),
    ...(w.lair2 ? { places: { d1: { ...w.lair2, name: both(w.decoys[0]) } } } : {}),
    taken: [{ npc: w.taken, name: w.takenName || w.taken }],
    truth: w.truth
      ? both(w.truth)
      : [`${cr.name[0]} ${took[0]} ${w.takenName}.`, `${cr.name[1]} ${took[1]} ${w.takenName}.`],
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
  clues: (Pick<Clue, "id" | "kind" | "x" | "y" | "z" | "level" | "tool" | "prop"> & {
    found: boolean;
    photo: boolean;
    name?: L;
    text?: L;
    /** (plan 172 phase 2) the evidence it is (found); faint: noticed from half as far */
    ev?: Evidence;
    faint?: boolean;
    /** (plan 172 phase 1) a print lifted badly: a weaker card */
    partial?: boolean;
    /** (plan 172 phase 3) a stretch of the trail (0: the scene's own) */
    trail?: number;
  })[];
  people: {
    npc: string;
    name: string;
    role: Person["role"];
    /** (plan 155) where they are now (the server's, every few seconds; a waypoint), and their day's place */
    at?: { x: number; y: number; level: number; usual?: L };
    says: {
      id: string;
      q: L;
      a?: L;
      /** (plan 172, what was left) the account claim by claim: a lie called points at one */
      claims?: L[];
      /** (plan 172 phase 4) `right`: only once it's over, or a lie owned up to */
      judged?: { v: Verdict; right?: boolean };
      /** (plan 155 F2a) judged wrong, and may be pressed again once */
      retry?: boolean;
      /** (plan 155) a lie pressed right: what they owned up to */
      confess?: L;
    }[];
  }[];
  /** (plan 172 phase 5) the conclusions drawn (cards of the board: in `pins` too); once it's over, whether the false
   *  trace was called; the creature photographed */
  concl?: Concl[];
  called?: boolean;
  shot?: boolean;
  /** (plan 172 phase 11) nights gone by, of how many; where it struck again */
  nights?: { n: number; of: number };
  strikes?: { x: number; y: number; night: number }[];
  /** (plan 172 phase 13) once it's over: what wasn't found, the false trace's name */
  missed?: L[];
  plant?: L;
  /** (plan 172 phase 4) the canvass: others asked (nothing), and where there's still someone worth asking (the
   *  server's: a place each, no names) */
  asked?: string[];
  canvass?: L[];
  /** (the rest) the client's been told it's over */
  told?: boolean;
  questions: {
    id: QuestionId;
    q: L;
    options: { id: string; name: L; dir?: L }[];
    answered?: string;
    /** (plan 172) the true answer — only once the case is won (the write-up) */
    truth?: string;
    links: string[];
    /** (plan 155) what it still needs, of what's lost (the board shows it) */
    lost?: number;
  }[];
  pins: string[];
  creature: { kind: CreatureKind | null; lair: Place | null; weak: Weakness | null };
  taken: { npc: string; name: string }[];
  stage: Stage;
  wrong: number;
  stretch: number;
  by: number;
  byName: string;
  helpers: number[];
  /** the rhyme, once its page is found (the hollow's weakness) */
  rhyme?: L;
  truth?: L;
  pay: number;
  /** (plan 155) the taken freed at the lair; the write-up's grade and what was paid (won) */
  freed?: boolean;
  grade?: Grade;
  paid?: number;
  /** (plan 172 phase 7) who's drawn their issue at the cage (uids) */
  armed: number[];
  /** (plan 172 phase 2) laid by the matrix: "what" wants two kinds of evidence */
  matrix?: boolean;
  /** (plan 172 phase 2) the creatures' files this detective has read at the agency's shelf (the matrix's rows) */
  profiles: CreatureKind[];
  /** (plan 172 phase 1) how many clues there were — only on the write-up */
  cluesAll?: number;
  /** (plan 172 phase 6) the Tracking Room's map table (only while its detective stands in that room): where each
   *  place "where" names lies */
  table?: { id: string; x: number; y: number; name: L }[];
}
export function viewOf(run: CaseRun, profiles: readonly CreatureKind[] = [], table = false): CaseView {
  const d = run.def;
  const found = new Set(run.found);
  // (plan 172 phase 5: the board shows the theory — never whether it's right, till the case is won)
  const th = theoryOf(run);
  const won = run.stage === "won";
  const weakPage = d.clues.find((c) => c.facts.includes("weak"));
  const lost = lostFacts(run);
  return {
    id: d.id,
    kind: d.kind,
    title: d.title,
    brief: d.brief,
    client: d.client,
    scene: d.scene,
    // (plan 172 phase 1: an unfound thing's place is the server's till it's caught the eye)
    clues: d.clues
      .filter((c) => found.has(c.id) || (run.noticed ?? []).includes(c.id))
      .map((c) => ({
        id: c.id,
        kind: c.kind,
        x: c.x,
        y: c.y,
        z: c.z,
        level: c.level,
        tool: c.tool,
        ...(c.prop ? { prop: c.prop } : {}),
        found: found.has(c.id),
        photo: run.photos.includes(c.id),
        ...(found.has(c.id) ? { name: c.name, text: c.text, ...(c.ev ? { ev: c.ev } : {}) } : {}),
        ...(c.faint ? { faint: true } : {}),
        ...((run.partial ?? []).includes(c.id) ? { partial: true } : {}),
        ...(c.trail ? { trail: c.trail } : c.facts.includes("where-a") ? { trail: 0 } : {}),
      })),
    // (plan 172 phase 4) only the people met; a verdict isn't marked till it's over — but a lie they owned up to
    people: d.people
      .filter((p) => isMet(run, p))
      .map((p) => ({
        npc: p.npc,
        name: p.name,
        role: p.role,
        says: p.says.map((s) => {
          const j = run.judged[s.id];
          const owned = !!j?.right && j.v === "lie" && !!s.confess;
          return {
            id: s.id,
            q: s.q,
            ...(run.heard.includes(s.id) ? { a: s.a, ...(s.claims ? { claims: s.claims } : {}) } : {}),
            ...(j ? { judged: { v: j.v, ...(won || owned ? { right: j.right } : {}) } } : {}),
            ...(!won && canPress(j, s) ? { retry: true } : {}),
            ...(owned ? { confess: s.confess } : {}),
          };
        }),
      })),
    asked: run.asked ?? [],
    told: !!run.told,
    questions: d.questions.map((q) => {
      const n = NEEDS[q.id].filter((f) => lost.has(f)).length;
      return {
        id: q.id,
        q: q.q,
        options: q.options,
        ...(run.answers[q.id] !== undefined ? { answered: run.answers[q.id] } : {}),
        ...(won ? { truth: q.answer } : {}),
        links: run.links[q.id] ?? [],
        ...(n ? { lost: n } : {}),
      };
    }),
    pins: run.pins,
    concl: run.concl ?? [],
    ...(won && d.clues.some((c) => c.planted) ? { called: plantCalled(run) } : {}),
    ...(run.shot ? { shot: true } : {}),
    nights: { n: run.nights ?? 0, of: NIGHTS.of },
    ...(run.strikes?.length ? { strikes: run.strikes } : {}),
    // (plan 172 phase 13) the write-up: what was there and wasn't found; the false trace by name
    ...(won
      ? {
          missed: d.clues.filter((c) => !c.trail && !found.has(c.id) && !/n\d$/.test(c.id)).map((c) => c.name),
          ...(d.clues.find((c) => c.planted) ? { plant: d.clues.find((c) => c.planted)?.name } : {}),
        }
      : {}),
    creature: {
      kind: won ? d.creature.kind : th.kind,
      lair: won ? d.creature.lair : th.lair,
      weak: won ? weakOf(d) : th.weak,
    },
    taken: d.taken,
    stage: run.stage,
    wrong: run.wrong + (run.reopened ?? 0) + (won ? theoryWrongs(run).length : 0),
    stretch: run.stretch ?? 0,
    by: run.by,
    byName: run.byName,
    helpers: run.helpers,
    // (the verse: on what it shied from when its weakness is the rhyme — or the cage's card, the theory saying so)
    ...((weakPage && found.has(weakPage.id) && weakOf(d) === "rhyme") ||
    (th.weak === "rhyme" && Object.keys(run.issued ?? {}).length > 0)
      ? { rhyme: RHYMES[d.creature.kind] }
      : {}),
    ...(d.matrix ? { matrix: true } : {}),
    ...(run.stage === "won" ? { truth: d.truth, grade: gradeOf(run), paid: run.paid ?? 0 } : {}),
    ...(run.freed ? { freed: true } : {}),
    pay: d.pay,
    armed: Object.keys(run.issued ?? {}).map(Number),
    profiles: [...profiles],
    ...(won ? { cluesAll: d.clues.length } : {}),
    // (plan 172 phase 6) at the Tracking Room's table: where the places the board names are
    ...(table
      ? {
          table: [
            { id: "lair", ...d.creature.lair },
            ...Object.entries(d.places ?? {}).map(([id, pl]) => ({ id, ...pl })),
          ]
            .filter((pl) => d.questions.find((q) => q.id === "where")?.options.some((o) => o.id === pl.id))
            .map((pl) => ({ id: pl.id, x: Math.round(pl.x), y: Math.round(pl.y), name: pl.name })),
        }
      : {}),
  };
}

// ── the creature out (phase 9; plan 155 phase 5): its mind, simple and server-side ──────────────────────────────
/** Its states on the wire (Creature.s: the index — new ones only ever added at the end) */
export const CREATURE_STATES = [
  "lurk",
  "stalk",
  "strike",
  "recoil",
  "gone",
  // (plan 155) its tells and its moods: the blow wound up (0.5 s: step out of reach), fleeing at half, stilled by its
  // rhyme, out of its lair, flinching in the UV
  "windup",
  "flee",
  "stilled",
  "emerge",
  "flinch",
  // (plan 172 phase 9) the lunge: its crouch (the tell), the dash
  "crouch",
  "lunge",
] as const;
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
  /** (plan 155) a blow being wound up since (0: none) at whom; fleeing till (0: never yet); fled once already */
  wind?: number;
  aim?: string;
  fled?: number;
  back?: boolean;
  /** (plan 155) seen prey once: out of its lair */
  woke?: boolean;
  /** (plan 172 phase 9) burned without a break since; a lunge crouched for since, its line, dashing till, the last
   *  one's time; what the last blow was */
  burn?: number;
  lw?: number;
  la?: number;
  lu?: number;
  lAt?: number;
  last?: "blow" | "lunge" | "grasp";
  /** (plan 172 phase 9, the rest) the blow wound up is a grasp (the hollow's: from farther, broken by a round that
   *  bites); when it last blinked behind someone */
  gr?: boolean;
  blAt?: number;
  /** (the rest) a round that bit: stopped where it stands till (the hit-stop) */
  hs?: number;
}
// ── ranks (plan 172 phase 15, F11a): tools and kinds of case ────────────────────────────────────────────────────
/** The rank that opens each: the torch's UV, the Tracking Room, the meter and the recorder (and Vortex's cases), the
 *  pick of the cases (a declined one's followed at once) and the written ones */
export const DET_RANK = { uv: 2, tracking: 3, senior: 4, chief: 5 } as const;
/** The rank each kind of case is brought from (kinds under 4 are laid so their creature's named without the meter) */
export const KIND_RANK: Record<CaseKind, number> = {
  lights: 1,
  prints: 1,
  missing: 2,
  herd: 3,
  lake: 3,
  nest: 4,
  written: 5,
};

// ── the armoury (plan 172 phase 7, F6a): issued on a closed theory, returned after ──────────────────────────────
/** The agency's revolver: loaded, and as many again in the pocket — twelve rounds, counted */
export const ISSUE = { gun: "revolver", loaded: 6, spare: 6, ammo: "r38" } as const;
/** What one detective was issued for a case (what's taken back when it closes) */
export interface Issued {
  gun: boolean;
  rounds: number;
  flares: number;
  torch: boolean;
}

/** (plan 172 phases 9, 10) The fight, losable: a lunge from past its reach (a crouch first: step off its line), its
 *  weakness slows it and bares it but it comes on and strikes; out of sight it mends. Lost — a detective down, or
 *  all of them `awayM` off for `awayMs` once it's woken — it moves lair, whole again. */
export const FIGHT = {
  lungeFrom: 9,
  lungeMin: 3.5,
  lungeTellMs: 700,
  lungeSpeed: 14,
  lungeEveryMs: 6500,
  lungeHit: 1.5,
  /** burned: it shies this long (ms), then comes on at this share of its speed */
  shyMs: 600,
  burnSlow: 0.5,
  /** health a second, no one in its sight */
  heal: 9,
  awayM: 120,
  awayMs: 60_000,
  /** the saved share after a lair lost; losses that close the case */
  savedAfter: 0.5,
  losses: 2,
} as const;
/** (plan 172 phase 9, the rest) Each its own way of coming at you: a **lunge** (the Shadowed's, from the dark — twice
 *  as often under half its health; the Moth's **swoop**, from farther and quicker to come), the Hollow's **grasp** (no
 *  lunge: a reach from past arm's length, wound up longer, broken by a round that bites) and, under half, its
 *  **blink** (suddenly behind you: a beat before it moves); the Drowned doesn't lunge — it's fast in water and slow
 *  on dry ground. */
export const MOVES: Record<
  CreatureKind,
  {
    lunge: { from: number; min: number; tellMs: number; everyMs: number } | null;
    grasp?: { from: number; tellMs: number };
    blink?: { from: number; everyMs: number; behind: number; beatMs: number };
    wet?: number;
    dry?: number;
    light?: { lit: number; dark: number };
  }
> = {
  shadowed: {
    lunge: { from: FIGHT.lungeFrom, min: FIGHT.lungeMin, tellMs: FIGHT.lungeTellMs, everyMs: FIGHT.lungeEveryMs },
  },
  hollow: {
    lunge: null,
    grasp: { from: 4.2, tellMs: 800 },
    blink: { from: 7, everyMs: 9000, behind: 2.5, beatMs: 500 },
  },
  moth: { lunge: { from: 16, min: 5, tellMs: 600, everyMs: 5000 }, light: { lit: 1.5, dark: 0.4 } },
  drowned: { lunge: null, wet: 1.7, dry: 0.75 },
};
/** (plan 172 phase 8) By night it's out of its lair, ranging this far, and sees farther; by day it keeps within */
export const RANGE = { r0: 25, r1: 80, legMs: 15_000, nightSight: 1.25, daySight: 0.75 } as const;
/** (plan 172 phase 9, the rest) What each does to whom it catches: the Hollow's grasp drags them in to it; the Moth's
 *  swoop leaves dust in the eyes; the Drowned, catching someone in water, holds them under — mashed free; the
 *  Shadowed under half walks with a false twin that a round or its weakness undoes. */
export const CAUGHT = {
  dragTo: 1.3,
  dustMs: 2000,
  holdMs: 6000,
  holdR: 3,
  hitStopMs: 120,
  twinMs: 20_000,
  /** (the second phases) the Hollow's stare: within this far, facing them — no sprint for `stareMs`; the Drowned's
   *  flood round its lair (m); the Moth takes the light within this far */
  stareR: 12,
  stareCone: 0.5,
  stareMs: 1500,
  floodR: 9,
  darkR: 20,
  voiceEveryMs: 9000,
  holdEveryMs: 700,
  holdHurt: 4,
  mash: 6,
  twinAt: 0.5,
} as const;
/** (plan 172 phase 8, the rest) The approach: from how far its lair's signs thicken, band by band (1 … 3) */
export const APPROACH = [60, 40, 20] as const;
export function approachBand(d: number): number {
  return d <= APPROACH[2] ? 3 : d <= APPROACH[1] ? 2 : d <= APPROACH[0] ? 1 : 0;
}
/** What thickens at a band: one of the creature's own signs (the matrix's), a different one each band */
export function approachSign(kind: CreatureKind, band: number): Evidence {
  const evs = EV_OF[kind];
  return evs[(band - 1) % evs.length];
}
/** (plan 172 phase 9) The wrong thing on it (a theory's wrong kit) burns its shroud a third as fast, and doesn't
 *  slow it */
export const WRONG_BURN = 1 / 3;
const setState = (b: CreatureBody, s: CreatureState, now: number) => {
  if (b.s !== s) {
    b.s = s;
    b.at = now;
  }
};
/** A tick of it: toward the nearest member it sees (within leash of its lair), a blow wound up in reach and landed if
 *  they're still in reach (plan 155: the tell), back off when burned — each weakness its way —, flee once at half.
 *  `lure`: (the moth) a lit flare it's drawn to. Returns whom it hit (an id) or null. */
export function creatureStep(
  b: CreatureBody,
  def: CreatureDef,
  lair: { x: number; y: number },
  prey: { id: string; x: number; y: number; lit?: boolean }[],
  burn: boolean | number,
  dt: number,
  now: number,
  lure: { x: number; y: number } | null = null,
  env: { night?: boolean; wet?: boolean } = {},
): string | null {
  if (b.s === "gone") return null;
  if (now < (b.hs ?? 0)) return null;
  const fleeing = (b.fled ?? 0) > now;
  // (plan 172 phase 9) how hard it burns: its weakness whole, the wrong thing a third (and that doesn't slow it)
  const k = now < b.still ? 1 : typeof burn === "number" ? burn : burn ? 1 : 0;
  const burning = typeof burn === "number" ? burn >= 1 : burn;
  const mv = MOVES[def.kind];
  const pace = env.wet === undefined ? 1 : env.wet ? (mv.wet ?? 1) : (mv.dry ?? 1);
  b.sh = Math.max(0, Math.min(100, b.sh + (k > 0 ? -CASE.burn * k : CASE.regrow * (fleeing ? 2 : 1)) * dt));
  const move = (a: number, speed: number) => {
    b.x += Math.cos(a) * speed * dt;
    b.y += Math.sin(a) * speed * dt;
  };
  if (now < b.still) {
    b.wind = 0;
    b.lw = 0;
    b.lu = 0;
    setState(b, "stilled", now);
    return null;
  }
  let best: (typeof prey)[number] | null = null;
  const sight0 =
    CASE.sight * (env.night === undefined ? 1 : env.night ? RANGE.nightSight : b.woke ? 1 : RANGE.daySight);
  let bd: number = sight0 * Math.max(1, mv.light?.lit ?? 1);
  for (const q of prey) {
    const d = Math.hypot(q.x - b.x, q.y - b.y);
    // (plan 172 phase 9, the rest) the moth comes to a light carried — from half as far again; torch off, it loses
    // you unless you're close
    const see = mv.light && q.lit !== undefined ? sight0 * (q.lit ? mv.light.lit : mv.light.dark) : sight0;
    if (d < bd && d < see && Math.hypot(q.x - lair.x, q.y - lair.y) < CASE.leash) {
      bd = d;
      best = q;
    }
  }
  // out of its lair the first time it sees one of them
  if (!b.woke) {
    if (!best) {
      // (plan 172 phase 8) by night it's out, ranging about its lair — and may find you first
      if (env.night) {
        const leg = Math.floor(now / RANGE.legMs);
        const th = leg * 2.399963;
        const R = RANGE.r0 + (RANGE.r1 - RANGE.r0) * ((leg * 0.618034) % 1);
        const tx = lair.x + Math.cos(th) * R;
        const ty = lair.y + Math.sin(th) * R;
        const d = Math.hypot(tx - b.x, ty - b.y);
        setState(b, "stalk", now);
        if (d > 1) {
          const a = Math.atan2(ty - b.y, tx - b.x);
          move(a, def.speed * 0.5 * pace);
          b.yaw = a;
        }
        return null;
      }
      setState(b, "lurk", now);
      return null;
    }
    b.woke = true;
    b.lAt = now;
    setState(b, "emerge", now);
  }
  if (b.s === "emerge" && now - b.at < CASE.emergeMs) return null;
  // flee once at half its health (its shroud growing back), then come again
  if (!b.back && b.hp <= def.hp * CASE.fleeAt) {
    b.back = true;
    b.fled = now + CASE.fleeMs;
    b.wind = 0;
    b.lw = 0;
    b.lu = 0;
  }
  if ((b.fled ?? 0) > now) {
    setState(b, "flee", now);
    const from = best ?? lair;
    const a = best ? Math.atan2(b.y - from.y, b.x - from.x) : Math.atan2(lair.y - b.y, lair.x - b.x);
    if (Math.hypot(b.x - lair.x, b.y - lair.y) < CASE.leash - 4) move(a, def.speed * 1.3);
    b.yaw = a;
    return null;
  }
  // (plan 172 phase 9) the dash of a lunge: along its line, whoever's on it struck — sidestepped, it goes by
  if ((b.lu ?? 0) > now) {
    setState(b, "lunge", now);
    const a = b.la ?? b.yaw;
    b.yaw = a;
    move(a, FIGHT.lungeSpeed);
    for (const q of prey)
      if (Math.hypot(q.x - b.x, q.y - b.y) <= def.r + 0.9) {
        b.lu = 0;
        b.hitAt = now;
        b.last = "lunge";
        return q.id;
      }
    return null;
  }
  // its weakness on it: it shies a moment (each its way), then comes on — slower, no lunge, its blows still its own
  let slow = 1;
  if (burning && best) {
    b.burn ||= now;
    b.lw = 0;
    slow = FIGHT.burnSlow;
    if (now - b.burn < FIGHT.shyMs) {
      b.wind = 0;
      if (def.weak === "uv") {
        setState(b, "flinch", now);
        b.yaw = Math.atan2(best.y - b.y, best.x - b.x);
        return null;
      }
      setState(b, "recoil", now);
      const a = Math.atan2(b.y - best.y, b.x - best.x) + (def.weak === "flare" ? Math.sin(now / 300) * 0.9 : 0);
      move(a, def.speed * 0.4);
      b.yaw = a + Math.PI;
      return null;
    }
  } else b.burn = 0;
  // (the moth) a lit flare draws it in — to burn
  if (lure && def.weak === "flare" && Math.hypot(lure.x - lair.x, lure.y - lair.y) < CASE.leash) {
    b.wind = 0;
    setState(b, "stalk", now);
    const a = Math.atan2(lure.y - b.y, lure.x - b.x);
    b.yaw = a;
    if (Math.hypot(lure.x - b.x, lure.y - b.y) > 1) move(a, def.speed);
    return null;
  }
  // a blow wound up: it lands if they're still in reach when it comes down
  if (b.wind) {
    const t = prey.find((q) => q.id === b.aim);
    if (t) b.yaw = Math.atan2(t.y - b.y, t.x - b.x);
    const grasp = !!b.gr && !!mv.grasp;
    if (now - b.wind < (grasp ? (mv.grasp?.tellMs ?? 0) : CASE.windupMs)) {
      setState(b, grasp ? "crouch" : "windup", now);
      return null;
    }
    b.wind = 0;
    b.gr = false;
    b.hitAt = now;
    b.last = grasp ? "grasp" : "blow";
    setState(b, "strike", now);
    const reach = grasp ? (mv.grasp?.from ?? def.reach) : def.reach;
    return t && Math.hypot(t.x - b.x, t.y - b.y) <= reach * CASE.reachSlack ? t.id : null;
  }
  if (b.s === "strike" && now - b.at < CASE.strikeMs) return null;
  if (!best) {
    // home to its lair — and mending, unseen (plan 172)
    const d = Math.hypot(lair.x - b.x, lair.y - b.y);
    b.lw = 0;
    b.hp = Math.min(def.hp, b.hp + FIGHT.heal * dt);
    setState(b, "lurk", now);
    if (d > 1) {
      const a = Math.atan2(lair.y - b.y, lair.x - b.x);
      move(a, def.speed * 0.5);
      b.yaw = a;
    }
    return null;
  }
  const a = Math.atan2(best.y - b.y, best.x - b.x);
  b.yaw = a;
  if (bd <= def.reach) {
    if (now - b.hitAt >= def.every) {
      b.wind = now;
      b.gr = false;
      b.aim = best.id;
      setState(b, "windup", now);
    } else setState(b, "stalk", now);
    return null;
  }
  const half = b.hp <= def.hp * 0.5;
  // (the hollow) under half: it stops walking and is suddenly behind you — a beat, then it turns
  if (mv.blink && half && slow === 1 && bd >= mv.blink.from && now - (b.blAt ?? 0) >= mv.blink.everyMs) {
    b.blAt = now;
    b.x = best.x + Math.cos(a) * mv.blink.behind;
    b.y = best.y + Math.sin(a) * mv.blink.behind;
    b.yaw = a + Math.PI;
    b.hitAt = Math.max(b.hitAt, now - def.every + mv.blink.beatMs);
    setState(b, "emerge", now);
    return null;
  }
  // (the hollow) the grasp: from past arm's length, wound up longer — step back out of it, or put a round in it
  if (mv.grasp && slow === 1 && bd <= mv.grasp.from && now - b.hitAt >= def.every) {
    b.wind = now;
    b.gr = true;
    b.aim = best.id;
    setState(b, "crouch", now);
    return null;
  }
  // (plan 172 phase 9) the lunge: crouched for (the tell), then its line fixed where they stood
  const lg = mv.lunge;
  if (b.lw && lg) {
    if (now - b.lw < lg.tellMs) {
      setState(b, "crouch", now);
      return null;
    }
    b.lw = 0;
    b.lAt = now;
    b.la = a;
    b.lu = now + ((bd + 2) / FIGHT.lungeSpeed) * 1000;
    setState(b, "lunge", now);
    return null;
  }
  if (
    lg &&
    slow === 1 &&
    bd >= lg.min &&
    bd <= lg.from &&
    now - (b.lAt ?? 0) >= lg.everyMs * (def.kind === "shadowed" && half ? 0.5 : 1)
  ) {
    b.lw = now;
    setState(b, "crouch", now);
    return null;
  }
  setState(b, "stalk", now);
  const step = Math.min(bd - def.reach * 0.8, def.speed * slow * pace * dt);
  b.x += Math.cos(a) * step;
  b.y += Math.sin(a) * step;
  return null;
}
/** A round on it: through the shroud only when it's gone (under 15) */
export function creatureShot(b: CreatureBody, n: number, now = 0): "spark" | "hurt" | "killed" {
  if (b.s === "gone") return "spark";
  if (b.sh > 15) return "spark";
  // (plan 172 phase 9) a round that bites breaks a grasp being wound up
  if (b.wind && b.gr) {
    b.hitAt = b.wind;
    b.wind = 0;
    b.gr = false;
  }
  b.hp -= n;
  if (b.hp <= 0) {
    b.hp = 0;
    b.s = "gone";
    return "killed";
  }
  if (now) b.hs = now + CAUGHT.hitStopMs;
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
