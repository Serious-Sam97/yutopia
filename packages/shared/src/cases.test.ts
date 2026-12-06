import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agencyLets,
  allAnswered,
  answer,
  approachBand,
  approachSign,
  bearingOf,
  bothOf,
  CASE,
  CASE_KINDS,
  CAUGHT,
  type CaseDef,
  type CaseRun,
  type CaseWorld,
  CREATURES,
  canvass,
  checkCase,
  clientLast,
  conclOf,
  conclude,
  creatureShot,
  creatureStep,
  EV_OF,
  EV_TOOL,
  evOf,
  FIGHT,
  fitting,
  GRADE_PAY,
  generateCase,
  giveaways,
  gradeOf,
  judge,
  kindsFor,
  lairOf,
  liftClean,
  lostFacts,
  MOVES,
  membersOf,
  NEEDS,
  NIGHTS,
  NOTICE,
  needsOf,
  newRun,
  notices,
  POWDER,
  parseWritten,
  payOf,
  paySaved,
  pinFacts,
  plantCalled,
  QUESTION_IDS,
  RANGE,
  RHYMES,
  readingText,
  reopen,
  rng,
  routineProof,
  type Statement,
  strikeAgain,
  TRAIL,
  theoryWrongs,
  toolsFor,
  trailNext,
  unpin,
  viewOf,
  WEAKNESS_NAME,
  WEAKNESSES,
  WEAKS_OF,
  WRONG_BURN,
  warnWritten,
  weakOf,
  writtenCase,
  xpWon,
} from "./cases.ts";

// Plan 149: a case is consistent and solvable (the guardrail) — every kind the generator makes, walked as a detective
// would: every clue found, every statement heard and judged, all pinned, linked, answered.

const sp = (x: number, y: number, name: string) => ({ x, y, name: [name, name] as const });
const world: CaseWorld = {
  people: [
    { npc: "clara", name: "Clara", home: sp(330, -470, "Plot 1"), work: "Diner" },
    { npc: "marta", name: "Marta", home: sp(360, -470, "Plot 2"), work: "Bakery" },
    { npc: "otavio", name: "Otávio", work: "Hardware" },
    { npc: "rui", name: "Rui" },
  ],
  office: [{ npc: "ines", name: "Inês" }],
  lamps: [sp(400, -420, "Main Street"), sp(440, -420, "Church Street"), sp(480, -430, "the square")],
  woods: [sp(250, -380, "the pines"), sp(230, -450, "the birches"), sp(200, -500, "the old cut")],
  shores: [sp(-230, -95, "the boathouse"), sp(-280, -60, "the reeds")],
  nests: [sp(60, -40, "the campus wood"), sp(90, 80, "the far wood")],
  herds: [sp(150, -300, "the farm field")],
  edges: [sp(300, -400, "the yard's edge"), sp(320, -500, "Builders' Row")],
};

/** (plan 172 phase 5) "what" on a conclusion: two kinds of evidence (true ones) joined; its id */
function joinEv(run: CaseRun): string | null {
  const d = run.def;
  if (!d.matrix) return null;
  const ev = (id: string) => pinFacts(run, id).find((f) => f.startsWith("ev:"));
  const evs = run.pins.filter((id) => ev(id) && !d.clues.find((c) => c.id === id)?.planted);
  const one = evs[0];
  const two = evs.find((id) => ev(id) !== ev(one)) ?? run.pins.find((id) => id !== one);
  assert.ok(one && two);
  const k = conclude(run, one, two, 0);
  assert.ok(k);
  // (the rest: "where" wants its two joined too)
  const wa = run.pins.find((id) => pinFacts(run, id).includes("where-a"));
  const wb = run.pins.find((id) => id !== wa && pinFacts(run, id).includes("where-b"));
  if (wa && wb) conclude(run, wa, wb, 0);
  return k;
}
/** Walk a case to its answers as its detective does; the run at the end */
function walk(run: CaseRun): CaseRun {
  const d = run.def;
  for (const c of d.clues) run.found.push(c.id);
  for (const p of d.people) for (const s of p.says) run.heard.push(s.id);
  for (const p of d.people)
    for (const s of p.says) assert.equal(judge(run, s.id, s.is, s.proof), true, `${s.id} judged right`);
  run.pins = [...run.found, ...run.heard];
  joinEv(run);
  for (const q of QUESTION_IDS) run.links[q] = [...run.pins];
  for (const q of d.questions) assert.equal(answer(run, q.id, q.answer), null, `${q.id} answered`);
  return run;
}

test("every kind the world can make is consistent and solvable, and the same seed makes the same case", () => {
  const kinds = kindsFor(world);
  assert.deepEqual(kinds, ["missing", "lights", "prints", "nest", "herd", "lake"]);
  for (const kind of kinds)
    for (let seed = 1; seed <= 40; seed++) {
      const d = generateCase(`k${seed}`, seed, kind, world);
      assert.ok(d, `${kind} ${seed}`);
      assert.equal(checkCase(d), null);
      assert.deepEqual(generateCase(`k${seed}`, seed, kind, world), d, "pure");
      // (its clues near its scene; the lair isn't the scene)
      for (const c of d.clues)
        if (!c.trail) assert.ok(Math.hypot(c.x - d.scene.x, c.y - d.scene.y) <= d.scene.r, `${kind}: ${c.id} near`);
      assert.ok(allAnswered(walk(newRun(d, 1, "A", 0))));
    }
  // (clues kept out of the buildings: a building just east of every place, none inside it)
  const spots = [
    ...world.edges,
    ...world.lamps,
    ...world.shores,
    ...world.nests,
    ...world.herds,
    ...world.people.flatMap((p) => (p.home ? [p.home] : [])),
  ];
  const box = (x: number, y: number) => spots.some((s) => x > s.x + 1 && x < s.x + 11 && Math.abs(y - s.y) < 5);
  for (const kind of kinds)
    for (let seed = 1; seed <= 20; seed++) {
      const d = generateCase(`o${seed}`, seed, kind, { ...world, open: (x, y) => !box(x, y) });
      assert.ok(d);
      for (const c of d.clues) assert.ok(!box(c.x, c.y), `${kind} ${seed}: ${c.id} outside`);
      assert.equal(checkCase(d), null);
    }
  assert.equal(generateCase("x", 1, "written", world), null);
  assert.equal(generateCase("x", 1, "lake", { ...world, shores: [] }), null);
});

test("the board: not enough linked costs nothing, a wrong answer counts, a lie needs its proof", () => {
  const d = generateCase("b", 7, "missing", world);
  assert.ok(d);
  const run = newRun(d, 1, "A", 0);
  const who = d.questions.find((q) => q.id === "who");
  assert.ok(who);
  assert.equal(answer(run, "who", who.answer), "linked", "nothing linked");
  assert.equal(run.wrong, 0);
  const dropped = d.clues.find((c) => c.facts.includes("who"));
  assert.ok(dropped);
  run.found.push(dropped.id);
  run.links.who = [dropped.id];
  const other = who.options.find((o) => o.id !== who.answer);
  assert.ok(other);
  // (plan 172 phase 5: the theory's taken unmarked — a wrong answer isn't refused; it's on the write-up, and a
  // reopened board costs)
  assert.equal(answer(run, "who", other.id), null);
  assert.equal(run.wrong, 0);
  assert.equal(answer(run, "who", who.answer), "done");
  assert.deepEqual(theoryWrongs(run), ["who"]);
  assert.equal(viewOf(run).questions.find((q) => q.id === "who")?.answered, other.id);
  assert.equal(viewOf(run).questions.find((q) => q.id === "who")?.truth, undefined, "not marked");
  assert.equal(gradeOf(run).parts.find((x) => x.id === "wrong")?.n, 1);
  assert.equal(reopen(run), true);
  assert.equal(answer(run, "who", who.answer), null);
  assert.deepEqual(theoryWrongs(run), []);
  assert.equal(gradeOf(run).parts.find((x) => x.id === "wrong")?.n, 1, "the reopening's");
  run.reopened = 0;
  run.wrong = 1;
  // the witness's lie: unheard, then without proof, then with the wrong clue, then right
  const lie = d.people.flatMap((p) => p.says).find((s) => s.is === "lie");
  assert.ok(lie?.proof);
  assert.equal(judge(run, lie.id, "lie", lie.proof), "unheard");
  run.heard.push(lie.id);
  assert.equal(judge(run, lie.id, "lie", lie.proof), "proof", "its proof not found yet");
  run.found.push(lie.proof);
  assert.equal(judge(run, lie.id, "lie", dropped.id), false, "the wrong clue");
  assert.equal(run.wrong, 1, "the first misjudging costs nothing yet");
  // (plan 155 F2a) pressed again, once, with something else — the second try costs
  assert.equal(judge(run, lie.id, "lie", dropped.id), "same", "the same again: nothing new");
  assert.equal(judge(run, lie.id, "lie", lie.proof), true, "pressed again with its proof");
  assert.equal(run.wrong, 2, "the second try cost");
  assert.equal(judge(run, lie.id, "truth"), "judged", "right now: done");
  // (the view: what isn't known stays hidden)
  const v = viewOf(run);
  assert.equal(v.creature.kind, null);
  assert.equal(v.clues.find((c) => !c.found)?.text, undefined);
  assert.equal(v.questions.find((q) => q.id === "who")?.answered, who.answer);
  // pay: the solve's share less a tenth a wrong answer; the facing; the taken saved
  assert.ok(payOf(run, true) > payOf(run, false));
  assert.ok(payOf(newRun(d, 1, "A", 0), true) > payOf(run, true));
  assert.equal(
    viewOf(run)
      .people.flatMap((p) => p.says)
      .find((x) => x.id === lie.id)
      ?.confess?.[0].startsWith("…"),
    true,
  );
  assert.deepEqual(NEEDS.where, ["where-a", "where-b"]);
});

test("a God-mode case: made safe, solvable, refused when it's missing what it needs", () => {
  const raw = {
    id: "my case!",
    title: "The bells at night",
    brief: "Someone rings the church bell at 3 am. Clara went up to see.",
    client: "ines",
    clientName: "Inês",
    taken: "clara",
    takenName: "Clara",
    witness: "marta",
    witnessName: "Marta",
    creature: "hollow",
    scene: { x: 400, y: -420, level: 0 },
    lair: { x: 250, y: -380, level: 0, name: "the pines" },
    decoys: ["the pond", "the farm"],
    clues: [0, 1, 2, 3, 4].map((i) => ({
      at: { x: 400 + i, y: -420, level: 0, z: i === 1 ? 1 : 0 },
      text: i ? "" : "Her scarf.",
    })),
    says: { alibi: "", heard: "Wood creaking.", lie: "" },
    truth: "",
  };
  const w = parseWritten(raw);
  assert.ok(w);
  assert.equal(w.id, "mycase");
  const d = writtenCase("w1", w);
  assert.ok(d, "a case");
  assert.equal(checkCase(d), null);
  assert.equal(d.clues[0].text[0], "Her scarf.");
  assert.ok(allAnswered(walk(newRun(d, 1, "A", 0))));
  // (plan 172, what was left) laid as the matrix: two of its kinds of evidence, a false trace with its cause
  for (const k of ["shadowed", "hollow", "moth", "drowned"] as const) {
    const m = parseWritten({ ...raw, creature: k, matrix: true, plant: { x: 404, y: -417, level: 0 } });
    assert.ok(m?.matrix && m.plant);
    const dm = writtenCase(`m-${k}`, m);
    assert.ok(dm, `a matrix case of the ${k}`);
    assert.equal(dm.matrix, true);
    assert.equal(checkCase(dm), null);
    const plant = dm.clues.find((c) => c.planted);
    assert.ok(plant?.cause && dm.clues.some((c) => c.explains === plant.id));
    assert.equal(dm.clues.filter((c) => c.ev && !c.planted).length, 2);
  }
  assert.ok(warnWritten({ ...w, matrix: true }).some((x) => x[0].startsWith("A matrix with no false trace")));
  assert.equal(parseWritten({ ...raw, clues: raw.clues.slice(0, 4) }), null, "five clues");
  assert.equal(parseWritten({ ...raw, creature: "dragon" }), null);
  assert.equal(parseWritten({ ...raw, title: "" }), null);
});

test("the creature: out of its lair, stalks, a blow wound up — dodged by stepping off, landed if they stay; shots only once bare", () => {
  const def = CREATURES.hollow;
  const b = { x: 0, y: 0, yaw: 0, s: "lurk" as const, at: 0, sh: 100, hp: def.hp, hitAt: 0, still: 0 } as Parameters<
    typeof creatureStep
  >[0];
  const lair = { x: 0, y: 0 };
  const P = (x: number, y = 0) => [{ id: "p", x, y }];
  assert.equal(creatureStep(b, def, lair, [], false, 0.5, 500), null);
  assert.equal(b.s, "lurk", "nobody near: in its lair");
  creatureStep(b, def, lair, P(10), false, 0.1, 1000);
  assert.equal(b.s, "emerge", "out of its lair");
  creatureStep(b, def, lair, P(10), false, 0.5, 3000);
  assert.equal(b.s, "stalk");
  assert.ok(b.x > 0);
  // (plan 155) in reach: wound up first — no blow yet
  b.x = 9;
  assert.equal(creatureStep(b, def, lair, P(10), false, 0.1, 5000), null);
  assert.equal(b.s, "windup", "the tell");
  // stepped off: the blow comes down on nothing
  assert.equal(creatureStep(b, def, lair, P(13), false, 0.1, 5600), null, "dodged");
  assert.equal(b.s, "strike");
  // stood there: it lands
  b.hitAt = 0;
  creatureStep(b, def, lair, P(10), false, 0.1, 9000);
  assert.equal(b.s, "windup");
  assert.equal(creatureStep(b, def, lair, P(10), false, 0.1, 9550), "p", "a blow");
  assert.equal(creatureShot(b, 50), "spark", "shrouded");
  for (let t = 0; t < 4; t++) creatureStep(b, def, lair, P(10), true, 0.5, 12000 + t * 500);
  // (plan 172 phase 9) burned, it shied a moment — then came on all the same
  assert.notEqual(b.s, "recoil", "it comes on through its weakness");
  assert.ok(b.sh < 15, `bare (${b.sh})`);
  assert.equal(creatureShot(b, 50), "hurt");
  // (plan 155) at half its health: it flees once, its shroud growing back — then comes again
  assert.equal(creatureShot(b, def.hp / 2 - 40), "hurt");
  creatureStep(b, def, lair, P(10), false, 0.1, 14000);
  assert.equal(b.s, "flee");
  creatureStep(b, def, lair, P(10), false, 0.1, 14000 + 6100);
  assert.notEqual(b.s, "flee", "back for more");
  b.sh = 0;
  assert.equal(creatureShot(b, 500), "killed");
  assert.equal(b.s, "gone");
  // (far from its lair: it won't follow)
  const c = { ...b, s: "lurk" as const, x: 0, y: 0, hp: 10, woke: true };
  creatureStep(c, def, lair, [{ id: "p", x: 20, y: 70 }], false, 0.5, 30000);
  assert.equal(c.s, "lurk");
  // (each weakness its way) the Drowned flinches in the UV — a moment (plan 172), then her blows are her own again
  const dr: Parameters<typeof creatureStep>[0] = {
    ...{ x: 0, y: 0, yaw: 0, s: "stalk", at: 0, sh: 100, hp: 140, hitAt: 0, still: 0, woke: true },
  };
  creatureStep(dr, CREATURES.drowned, lair, P(1.5), true, 0.1, 1000);
  assert.equal(dr.s, "flinch");
  assert.equal(dr.wind ?? 0, 0, "no blow wound up while she flinches");
  creatureStep(dr, CREATURES.drowned, lair, P(1.5), true, 0.1, 3000);
  assert.equal(dr.s, "windup", "the UV doesn't stop her");
  const mo = { x: 0, y: 0, yaw: 0, s: "stalk" as const, at: 0, sh: 100, hp: 100, hitAt: 0, still: 0, woke: true };
  creatureStep(mo, CREATURES.moth, lair, P(20), false, 0.5, 1000, { x: -10, y: 0 });
  assert.ok(mo.x < 0, "drawn to the flare");
  // the rhyme: stilled
  const ho = { x: 0, y: 0, yaw: 0, s: "stalk" as const, at: 0, sh: 100, hp: 160, hitAt: 0, still: 5000, woke: true };
  creatureStep(ho, CREATURES.hollow, lair, P(1), false, 0.5, 1000);
  assert.equal(ho.s, "stilled");
  assert.ok(ho.sh < 100);
});

test("(plan 155) fair cases: no giveaways, a UV clue each, shapes that vary, Portuguese that agrees", () => {
  const shapes = new Set<string>();
  const titles = new Set<string>();
  const creatures = new Map<string, Set<string>>();
  for (const kind of kindsFor(world))
    for (let seed = 1; seed <= 40; seed++) {
      const d = generateCase(`g${seed}`, seed, kind, world);
      assert.ok(d);
      assert.deepEqual(giveaways(d), [], `${kind} ${seed}`);
      assert.ok(
        d.clues.some((c) => c.tool === "uv"),
        `${kind} ${seed}: a UV clue`,
      );
      assert.ok(
        d.clues.some((c) => c.facts.length === 0),
        `${kind} ${seed}: a red herring`,
      );
      // (plan 172 phase 2) what it shied from proves the weakness — never by its name; a rhyme's verse is on it
      const page = d.clues.find((c) => c.facts.includes("weak"));
      assert.ok(page);
      if (weakOf(d) === "rhyme") assert.ok(page.text[0].includes(RHYMES[d.creature.kind][0]));
      for (const w of WEAKNESSES) assert.ok(!page.text[0].toLowerCase().includes(WEAKNESS_NAME[w][0].toLowerCase()));
      // the "where" options: only the lair fits the trail's bearing and the confession's kind of place
      const where = d.questions.find((q) => q.id === "where");
      // (plan 172 phase 3: no bearing printed on the places — the trail's own words give its way)
      assert.ok(where?.options.every((o) => !o.dir));
      const trail = d.clues.find((c) => c.facts.includes("where-a") && !c.trail);
      const lairDir = bearingOf(d.creature.lair.x - d.scene.x, d.creature.lair.y - d.scene.y)[0];
      assert.ok(trail?.text[0].includes(`the ${lairDir},`), `${kind} ${seed}: the trail's bearing is the lair's`);
      const witnesses = d.people.filter((p) => p.role === "witness");
      const liar = witnesses.findIndex((p) => p.says.some((s) => s.is === "lie"));
      const slot = witnesses[liar].says.findIndex((s) => s.is === "lie");
      const lie = witnesses[liar].says[slot];
      shapes.add(`${witnesses.length}|${slot}|${clueOfKind(d, lie.proof)}`);
      titles.add(`${kind}|${d.title[0]}`);
      if (!creatures.has(kind)) creatures.set(kind, new Set());
      creatures.get(kind)?.add(d.creature.kind);
      // name and verb agree (Os Sombreados levaram)
      if (d.creature.kind === "shadowed") assert.ok(d.truth[1].startsWith("Os Sombreados levaram"));
      else assert.ok(/^(O|A) .* levou /.test(d.truth[1]), d.truth[1]);
    }
  assert.ok(shapes.size >= 6, `shapes vary (${[...shapes].join(" ")})`);
  for (const kind of ["missing", "lights", "prints", "nest", "herd", "lake"])
    assert.ok(
      [...titles].filter((t) => t.startsWith(`${kind}|`)).length >= (kind === "nest" || kind === "lake" ? 1 : 2),
      `${kind}: its titles`,
    );
  for (const kind of ["missing", "lights", "prints", "herd"])
    assert.ok((creatures.get(kind)?.size ?? 0) >= 2, `${kind}: more than one creature`);
  assert.deepEqual(bothOf("Fog || Neblina"), ["Fog", "Neblina"]);
  assert.deepEqual(bothOf("Fog"), ["Fog", "Fog"]);
});
const clueOfKind = (d: { clues: { id: string; kind: string; tool: string }[] }, id?: string) => {
  const c = d.clues.find((q) => q.id === id);
  return c ? `${c.kind}:${c.tool}` : "?";
};

test("(plan 155) every case stays answerable after a wrong verdict — and even when a lie is lost for good", () => {
  for (const kind of kindsFor(world))
    for (let seed = 1; seed <= 30; seed++) {
      const d = generateCase(`v${seed}`, seed, kind, world);
      assert.ok(d);
      for (const lostIt of [false, true]) {
        const run = newRun(d, 1, "A", 0);
        for (const c of d.clues) run.found.push(c.id);
        for (const p of d.people) for (const s of p.says) run.heard.push(s.id);
        const lie: Statement | undefined = d.people.flatMap((p) => p.says).find((s) => s.is === "lie");
        assert.ok(lie);
        // misjudged first
        assert.equal(judge(run, lie.id, "truth"), false);
        if (lostIt) assert.equal(judge(run, lie.id, "doubt"), false, "pressed again, wrong again");
        else assert.equal(judge(run, lie.id, "lie", lie.proof), true, "pressed again, right");
        for (const p of d.people) for (const s of p.says) if (s.id !== lie.id) judge(run, s.id, s.is, s.proof);
        if (lostIt) assert.ok(lostFacts(run).has("where-b"), "where-b lost");
        run.pins = [...run.found, ...run.heard];
        joinEv(run);
        for (const q of QUESTION_IDS) run.links[q] = [...run.pins];
        for (const q of d.questions) assert.equal(answer(run, q.id, q.answer), null, `${kind} ${seed} ${q.id}`);
        assert.ok(allAnswered(run));
        assert.ok((run.stretch ?? 0) > 0, "everything linked to everything: stretches");
      }
    }
});

test("(plan 155) stretches and the grade: only what it needs linked is clean; slips cost the grade and the pay", () => {
  const d = generateCase("gr", 3, "lights", world);
  assert.ok(d);
  const clean = newRun(d, 1, "A", 0);
  for (const c of d.clues) clean.found.push(c.id);
  for (const p of d.people) for (const s of p.says) clean.heard.push(s.id);
  for (const p of d.people) for (const s of p.says) judge(clean, s.id, s.is, s.proof);
  clean.photos = [...clean.found];
  clean.pins = [...clean.found, ...clean.heard];
  const kc = joinEv(clean);
  for (const q of d.questions) {
    clean.links[q.id] = clean.pins.filter((id) => {
      if (id === kc) return q.id === "what";
      if (conclOf(clean, id)) return q.id === "where";
      const c = d.clues.find((x) => x.id === id);
      const s = d.people.flatMap((p) => p.says).find((x) => x.id === id);
      if (c?.planted) return false;
      return (c?.facts ?? s?.facts ?? []).some((f) => NEEDS[q.id].includes(f) || (q.id === "what" && !!evOf(f)));
    });
    assert.equal(answer(clean, q.id, q.answer), null);
  }
  assert.equal(clean.stretch ?? 0, 0, "no stretches");
  clean.freed = true;
  const g = gradeOf(clean);
  assert.equal(g.letter, "A");
  assert.equal(g.score, 100);
  const sloppy = { ...clean, wrong: 2, stretch: 6, hurt: 90, photos: [], freed: false };
  const gs = gradeOf(sloppy);
  assert.ok(gs.score < 50, `sloppy: ${gs.score}`);
  assert.equal(gs.letter, "D");
  assert.ok(payOf(clean, true) > payOf(sloppy, true));
  assert.ok(gs.parts.find((p) => p.id === "freed")?.pts === -15);
});

test("the agency: its rooms for detectives on duty, an office's owner, admins; the rest open", () => {
  const me = { uid: 5, admin: false, jobs: "builder" };
  assert.equal(agencyLets({ key: "lobby", kind: "open" }, me), true);
  assert.equal(agencyLets({ key: "war-room", kind: "private" }, me), false);
  assert.equal(agencyLets({ key: "war-room", kind: "private" }, { ...me, jobs: "builder,detective" }), true);
  assert.equal(agencyLets({ key: "tracking", kind: "open" }, { ...me, admin: true }), true);
  assert.equal(agencyLets({ key: "office-5", kind: "private", ownerId: 5 }, me), true, "my own office");
  assert.equal(agencyLets({ key: "office-6", kind: "private", ownerId: 6 }, me), false);
  assert.equal(agencyLets({ key: "booth-1", kind: "booth", ownerId: 6 }, me), true, "a booth's its own rule");
  assert.ok(CASE_KINDS.includes("written"));
});

test("(plan 155 F7a) the agency's tools: flares for the moth, a torch for the beam or the UV, nothing for a rhyme", () => {
  assert.deepEqual(toolsFor(CREATURES.moth.weak, { flare: 0, torch: 0 }), { flare: 3, torch: 0 });
  assert.deepEqual(toolsFor("flare", { flare: 2, torch: 1 }), { flare: 1, torch: 0 });
  assert.deepEqual(toolsFor("flare", { flare: 5, torch: 0 }), { flare: 0, torch: 0 });
  assert.deepEqual(toolsFor(CREATURES.drowned.weak, { flare: 0, torch: 0 }), { flare: 0, torch: 1 });
  assert.deepEqual(toolsFor("beam", { flare: 0, torch: 1 }), { flare: 0, torch: 0 });
  assert.deepEqual(toolsFor(CREATURES.hollow.weak, { flare: 0, torch: 0 }), { flare: 0, torch: 0 });
});

test("plan 172: the lunge — a crouch, then its line; off the line it goes by, on it it lands; unseen, it mends", () => {
  const def = CREATURES.shadowed;
  const lair = { x: 0, y: 0 };
  const mk = (): Parameters<typeof creatureStep>[0] => ({
    ...{ x: 0, y: 0, yaw: 0, s: "stalk", at: 0, sh: 100, hp: def.hp, hitAt: 0, still: 0, woke: true, lAt: 0 },
  });
  const P = (x: number, y = 0) => [{ id: "p", x, y }];
  // not yet: it lunged a moment ago
  const b = mk();
  creatureStep(b, def, lair, P(7), false, 0.1, 1000);
  assert.equal(b.s, "stalk");
  b.x = 0;
  creatureStep(b, def, lair, P(7), false, 0.1, FIGHT.lungeEveryMs);
  assert.equal(b.s, "crouch", "the tell");
  assert.equal(creatureStep(b, def, lair, P(7), false, 0.1, FIGHT.lungeEveryMs + 300), null);
  assert.equal(b.s, "crouch");
  let t = FIGHT.lungeEveryMs + FIGHT.lungeTellMs;
  creatureStep(b, def, lair, P(7), false, 0.05, t);
  assert.equal(b.s, "lunge");
  // stood on its line: struck, and harder than a blow
  let hit: string | null = null;
  for (let i = 0; i < 20 && !hit; i++) {
    t += 50;
    hit = creatureStep(b, def, lair, P(7), false, 0.05, t);
  }
  assert.equal(hit, "p");
  assert.equal(b.last, "lunge");
  // stepped off it: it goes by
  const c = mk();
  creatureStep(c, def, lair, P(7), false, 0.1, FIGHT.lungeEveryMs);
  t = FIGHT.lungeEveryMs + FIGHT.lungeTellMs;
  creatureStep(c, def, lair, P(7), false, 0.05, t);
  hit = null;
  for (let i = 0; i < 14; i++) {
    t += 50;
    hit ??= creatureStep(c, def, lair, P(7, 3), false, 0.05, t);
  }
  assert.equal(hit, null, "sidestepped");
  assert.ok(c.x > 6, `it went by (${c.x})`);
  // burned: no lunge
  const d = mk();
  d.burn = 1;
  creatureStep(d, def, lair, P(7), true, 0.1, FIGHT.lungeEveryMs);
  assert.notEqual(d.s, "crouch");
  // nobody in sight: it mends
  const e = mk();
  e.hp = 50;
  e.back = true;
  creatureStep(e, def, lair, [], false, 2, 1000);
  assert.ok(e.hp > 50 && e.hp <= def.hp);
});

test("plan 172: a fight lost — on the write-up, the saved share halved, where it is now", () => {
  const d = generateCase("lo", 7, "missing", world);
  assert.ok(d);
  const run = newRun(d, 1, "A", 0);
  const a = gradeOf(run).score;
  const whole = paySaved(run);
  run.losses = 1;
  run.lair2 = { level: 0, x: 5, y: 5, name: ["Elsewhere", "Outro lugar"] };
  assert.equal(gradeOf(run).score, a - 15);
  assert.equal(paySaved(run), Math.round(whole * FIGHT.savedAfter));
  assert.equal(lairOf(run), run.lair2);
  // (phase 13) the experience by the grade
  const clean = newRun(d, 1, "A", 0);
  assert.ok(xpWon({ ...clean, wrong: 9 }) < xpWon(clean) || gradeOf(clean).letter === "D");
});

test("plan 172: the matrix — two true kinds name the creature, the plant makes the set impossible and has its cause; laid without the meter under Senior; a weakness of its two, each of the eight proven", () => {
  const weaks = new Set<string>();
  for (const senior of [true, false])
    for (const kind of kindsFor(world))
      for (let seed = 1; seed <= 40; seed++) {
        const d = generateCase(`m${seed}`, seed, kind, { ...world, senior });
        assert.ok(d, `${kind} ${seed}`);
        assert.equal(d.matrix, true);
        const facts = (planted: boolean) => [
          ...d.clues.filter((c) => planted || !c.planted).flatMap((c) => c.facts),
          ...d.people.flatMap((p) => p.says.flatMap((x) => x.facts)),
        ];
        const evs = (planted: boolean) =>
          [
            ...new Set(
              facts(planted)
                .map(evOf)
                .filter((e) => !!e),
            ),
          ] as (typeof EV_OF.moth)[number][];
        assert.deepEqual(fitting(evs(false)), [d.creature.kind], `${kind} ${seed}: named`);
        assert.ok(evs(false).length >= 2);
        for (const e of evs(false)) assert.ok(EV_OF[d.creature.kind].includes(e));
        assert.deepEqual(fitting(evs(true)), [], "with the plant: impossible");
        // never from one clue: no single true kind names it
        for (const e of evs(false)) assert.ok(fitting([e]).length === 2);
        const plant = d.clues.find((c) => c.planted);
        assert.ok(plant?.cause && d.clues.find((c) => c.id === plant.cause)?.explains === plant.id);
        assert.ok(d.clues.filter((c) => c.faint).length <= 1);
        if (!senior)
          for (const c of d.clues) assert.ok(c.tool !== "meter" && c.tool !== "recorder", `${kind} ${seed}: ${c.id}`);
        else for (const c of d.clues) if (c.ev) assert.equal(c.tool, EV_TOOL[c.ev]);
        assert.ok(WEAKS_OF[d.creature.kind].includes(weakOf(d)));
        weaks.add(`${d.creature.kind}:${weakOf(d)}`);
        // the view never says which is planted
        const v = viewOf(newRun(d, 1, "A", 0));
        assert.ok(!JSON.stringify(v).includes("planted"));
      }
  assert.equal(weaks.size, 8, [...weaks].join(" "));
  // the plant strung to "what" with its cause unfound: fooled, on the write-up; the cause found: not
  const d = generateCase("mf", 5, "missing", world);
  assert.ok(d);
  const plant = d.clues.find((c) => c.planted);
  assert.ok(plant?.cause);
  for (const withCause of [false, true]) {
    const run = newRun(d, 1, "A", 0);
    run.found = d.clues.filter((c) => withCause || c.id !== plant.cause).map((c) => c.id);
    run.pins = [...run.found];
    // (plan 172 phase 5) loose cards don't answer it: a conclusion does
    run.links.what = [...run.found];
    assert.equal(answer(run, "what", d.creature.kind), "linked", "two loose cards aren't a conclusion");
    joinEv(run);
    run.links.what = [...run.pins];
    assert.equal(answer(run, "what", d.creature.kind), null);
    assert.equal(!!run.fooled, !withCause);
    assert.equal(gradeOf(run).parts.find((q) => q.id === "plant")?.n, withCause ? 0 : 1);
  }
  // one kind linked isn't enough
  const run = newRun(d, 1, "A", 0);
  const one = d.clues.find((c) => c.ev && !c.planted);
  assert.ok(one);
  run.found = [one.id];
  run.pins = [one.id];
  run.links.what = [one.id];
  assert.equal(answer(run, "what", d.creature.kind), "linked");
});

test("plan 172: the search — an unfound thing isn't in the view till it's noticed; noticed by the eye in light, close and faced; the UV's, the meter's by their tool; the faint from half as far; the powder's measure", () => {
  const d = generateCase("se", 9, "missing", world);
  assert.ok(d);
  const run = newRun(d, 1, "A", 0);
  assert.equal(viewOf(run).clues.length, 0);
  run.noticed = [d.clues[0].id];
  const v = viewOf(run);
  assert.deepEqual(
    v.clues.map((c) => [c.id, c.found]),
    [[d.clues[0].id, false]],
  );
  assert.equal(v.clues[0].name, undefined, "noticed: where it is, not what it says");
  assert.equal(v.cluesAll, undefined, "how many there are isn't said");
  const who = { x: 0, y: 0, level: 0, yaw: 0 };
  const bare = { lit: true, uv: false, held: "" };
  const c = (x: number, y: number, tool: "eye" | "uv" | "meter", faint = false) => ({ x, y, level: 0, tool, faint });
  assert.equal(notices(c(4, 0, "eye"), who, bare), true);
  assert.equal(notices(c(4, 0, "eye"), who, { ...bare, lit: false }), false, "too far in the dark");
  assert.equal(notices(c(2, 0, "eye"), who, { ...bare, lit: false }), true);
  assert.equal(notices(c(-4, 0, "eye"), who, bare), false, "behind");
  assert.equal(notices(c(0.5, 0.3, "eye"), { ...who, yaw: Math.PI }, bare), true, "underfoot");
  assert.equal(notices(c(4, 0, "eye", true), who, bare), false, "the faint one: from half as far");
  assert.equal(notices(c(NOTICE.lit / 2 - 0.2, 0, "eye", true), who, bare), true);
  assert.equal(notices(c(4, 0, "uv"), who, bare), false);
  assert.equal(notices(c(4, 0, "uv"), who, { ...bare, uv: true }), true);
  assert.equal(notices(c(4, 0, "meter"), who, bare), false);
  assert.equal(notices(c(-4, 0, "meter"), who, { ...bare, held: "meter" }), true, "the needle falls whichever way");
  assert.equal(notices(c(4, 0, "eye"), { ...who, level: 2 }, bare), false);
  assert.equal(liftClean(POWDER.min - 1), false);
  assert.equal(liftClean((POWDER.min + POWDER.max) / 2), true);
  assert.equal(liftClean(POWDER.max + 1), false);
  run.partial = ["c2"];
  assert.equal(gradeOf(run).parts.find((q) => q.id === "lifts")?.pts, -3);
});

test("plan 172: the trail — stretches past the tape toward the lair, in order, stopping short; under rank 2 nothing needs the UV; the map table's places only at the table", () => {
  let some = 0;
  for (const kind of kindsFor(world))
    for (let seed = 1; seed <= 30; seed++) {
      const d = generateCase(`t${seed}`, seed, kind, world);
      assert.ok(d);
      const ts = d.clues.filter((c) => c.trail);
      const D = Math.hypot(d.creature.lair.x - d.scene.x, d.creature.lair.y - d.scene.y);
      let last = 0;
      for (const [i, c] of ts.entries()) {
        assert.equal(c.trail, i + 1);
        const along = Math.hypot(c.x - d.scene.x, c.y - d.scene.y);
        assert.ok(along > last, "each farther on");
        last = along;
        assert.ok(
          Math.hypot(c.x - d.creature.lair.x, c.y - d.creature.lair.y) >= TRAIL.shortMin - TRAIL.side - 1,
          "short of it",
        );
      }
      if (D > 90) assert.ok(ts.length >= 1, `${kind} ${seed}: a trail of ${D | 0} m has stretches`);
      some += ts.length;
      // in order: the next to pick up is the first unfound — and none before the scene's own trail clue
      const run = newRun(d, 1, "A", 0);
      assert.equal(trailNext(run), null);
      const first = d.clues.find((c) => !c.trail && c.facts.includes("where-a"));
      assert.ok(first);
      run.found.push(first.id);
      assert.equal(trailNext(run), ts[0]?.id ?? null);
      if (ts[0]) {
        run.found.push(ts[0].id);
        assert.equal(trailNext(run), ts[1]?.id ?? null);
      }
      assert.equal(viewOf(run).table, undefined);
      const tb = viewOf(run, [], true).table;
      assert.deepEqual(tb?.map((q) => q.id).sort(), ["d1", "d2", "lair"]);
      const junior = generateCase(`t${seed}`, seed, kind, { ...world, uv: false, senior: false });
      if (junior)
        for (const c of junior.clues) assert.ok(c.tool !== "uv" && c.tool !== "meter" && c.tool !== "recorder");
    }
  assert.ok(some > 20, `stretches made: ${some}`);
});

test("plan 172: the people — nobody listed till they're asked; most saw nothing; an alibi crossed by another's word; a verdict unmarked till it's over, changed once; a lie owned up to shows", () => {
  const town: CaseWorld = {
    ...world,
    people: [
      ...world.people,
      { npc: "lia", name: "Lia", work: "Diner" },
      { npc: "beto", name: "Beto", home: sp(380, -470, "Plot 3") },
      { npc: "nuno", name: "Nuno", work: "Bakery" },
    ],
  };
  let crossed = 0;
  let by = 0;
  for (const kind of kindsFor(town))
    for (let seed = 1; seed <= 40; seed++) {
      const d = generateCase(`p${seed}`, seed, kind, town);
      assert.ok(d);
      const run = newRun(d, 1, "A", 0);
      // the notebook: the client only
      assert.deepEqual(
        viewOf(run).people.map((q) => q.role),
        ["client"],
      );
      const others = d.people.filter((q) => q.role !== "client");
      by += others.filter((q) => q.role === "bystander").length;
      // who it might be: not the witnesses (the town has people enough)
      const who = d.questions.find((q) => q.id === "who");
      for (const w of others.filter((q) => q.role === "witness"))
        assert.ok(!who?.options.some((o) => o.id === w.npc), "a witness isn't a 'who'");
      // someone not of it: nothing, remembered
      assert.equal(canvass(run, "nobody"), "nothing");
      assert.deepEqual(viewOf(run).asked, ["nobody"]);
      for (const o of others) {
        assert.equal(canvass(run, o.npc), "met");
        assert.equal(canvass(run, o.npc), "known");
        const seen = viewOf(run).people.find((q) => q.npc === o.npc);
        assert.ok(seen);
        // a bystander's line is heard with it; a witness is still to be asked
        assert.equal(
          seen.says.every((x) => !!x.a),
          o.role === "bystander",
        );
      }
      const lie = others.flatMap((q) => q.says).find((x) => x.is === "lie");
      assert.ok(lie?.proof);
      const cross = others.flatMap((q) => q.says).find((x) => x.id === lie.proof);
      for (const o of others) for (const x of o.says) if (!run.heard.includes(x.id)) run.heard.push(x.id);
      if (cross) {
        crossed++;
        assert.notEqual(cross.id, lie.id);
        assert.equal(cross.is, "truth");
      } else run.found.push(lie.proof);
      // a truth marked a doubt: nothing says so; changed once, then held
      const truth = others.flatMap((q) => q.says).find((x) => x.is === "truth");
      assert.ok(truth);
      const mark = () =>
        viewOf(run)
          .people.flatMap((q) => q.says)
          .find((x) => x.id === truth.id);
      assert.equal(judge(run, truth.id, "doubt"), false);
      assert.equal(mark()?.judged?.right, undefined, "unmarked");
      assert.equal(mark()?.retry, true);
      assert.equal(judge(run, truth.id, "truth"), true);
      assert.equal(mark()?.judged?.right, undefined, "still unmarked");
      assert.equal(mark()?.retry, undefined);
      assert.equal(judge(run, truth.id, "doubt"), "judged");
      // the lie with its proof: owned up to, and that shows
      assert.equal(judge(run, lie.id, "lie", lie.proof), true);
      const l = viewOf(run)
        .people.flatMap((q) => q.says)
        .find((x) => x.id === lie.id);
      assert.equal(l?.judged?.right, true);
      assert.ok(l?.confess);
      assert.equal(l?.retry, undefined);
    }
  assert.ok(crossed > 0, "some alibis are crossed by another's word");
  assert.ok(by > 0, "some saw nothing");
});

test("plan 172: conclusions — two cards joined and read; one thing's doing shows what both show; the plant explained away by its cause is called; a card off the board takes its conclusions", () => {
  const d = generateCase("kc", 5, "missing", world);
  assert.ok(d?.matrix);
  const plant = d.clues.find((c) => c.planted);
  assert.ok(plant?.cause);
  const run = newRun(d, 1, "A", 0);
  run.found = d.clues.map((c) => c.id);
  const evs = d.clues.filter((c) => c.ev && !c.planted);
  assert.ok(evs.length >= 2);
  assert.equal(conclude(run, evs[0].id, evs[1].id, 0), null, "not pinned");
  run.pins = [...run.found];
  assert.equal(conclude(run, evs[0].id, evs[0].id, 0), null);
  const k = conclude(run, evs[0].id, evs[1].id, 2);
  assert.equal(k, "k1");
  assert.ok(run.pins.includes("k1"));
  assert.deepEqual(pinFacts(run, "k1"), [], "nothing to do with each other: nothing shown");
  assert.equal(conclude(run, evs[1].id, evs[0].id, 0), "k1", "read again");
  assert.deepEqual(new Set(pinFacts(run, "k1")), new Set([...evs[0].facts, ...evs[1].facts]));
  assert.deepEqual(new Set(membersOf(run, "k1")), new Set([evs[0].id, evs[1].id]));
  // the plant and its cause
  assert.equal(plantCalled(run), false);
  const kp = conclude(run, plant.id, plant.cause, 0);
  assert.equal(kp, "k2");
  assert.equal(plantCalled(run), false, "read as its doing: not called");
  conclude(run, plant.id, plant.cause, 1);
  assert.equal(plantCalled(run), true);
  assert.deepEqual(pinFacts(run, "k2"), []);
  // conclusions join on
  const kk = conclude(run, "k1", "k2", 0);
  assert.equal(kk, "k3");
  assert.equal(membersOf(run, "k3").length, 4);
  // "what" on the conclusion alone
  run.links.what = ["k1"];
  assert.equal(answer(run, "what", d.creature.kind), null);
  assert.equal(!!run.fooled, false);
  assert.equal(viewOf(run).concl?.length, 3);
  assert.equal(viewOf(run).called, undefined, "not said till it's over");
  // a card off: its conclusions and their strings with it
  unpin(run, evs[0].id);
  assert.deepEqual(
    (run.concl ?? []).map((q) => q.id),
    ["k2"],
  );
  assert.ok(!run.pins.includes("k1") && !run.pins.includes("k3"));
  assert.deepEqual(run.links.what, []);
});

test("plan 172: each its own way — the hollow's grasp (broken by a round that bites) and its blink under half; the moth's swoop from farther; the drowned quick in water, slow out; by night it ranges; the wrong kit burns a third and doesn't slow it", () => {
  const lair = { x: 0, y: 0 };
  const mk = (
    def: (typeof CREATURES)[keyof typeof CREATURES],
    over: Partial<Parameters<typeof creatureStep>[0]> = {},
  ) =>
    ({
      ...{ x: 0, y: 0, yaw: 0, s: "stalk", at: 0, sh: 100, hp: def.hp, hitAt: -1e6, still: 0, woke: true, lAt: 0 },
      ...over,
    }) as Parameters<typeof creatureStep>[0];
  const run = (
    b: Parameters<typeof creatureStep>[0],
    def: (typeof CREATURES)[keyof typeof CREATURES],
    prey: { id: string; x: number; y: number }[],
    ms: number,
    t0: number,
    burn: boolean | number = false,
    env = {},
  ) => {
    let hit: string | null = null;
    const states = new Set<string>();
    for (let t = t0; t < t0 + ms; t += 50) {
      hit = creatureStep(b, def, lair, prey, burn, 0.05, t, null, env) ?? hit;
      states.add(b.s);
    }
    return { hit, states };
  };
  // the hollow: no lunge; a grasp from past its arm
  const H = CREATURES.hollow;
  const g = MOVES.hollow.grasp;
  assert.ok(g && g.from > H.reach && !MOVES.hollow.lunge);
  let b = mk(H);
  let r = run(b, H, [{ id: "a", x: g.from - 0.4, y: 0 }], g.tellMs + 300, 100_000);
  assert.ok(r.states.has("crouch") && !r.states.has("lunge"));
  assert.equal(r.hit, "a", "still in its grasp: taken");
  assert.equal(b.last, "grasp");
  // stepped back out of it in the tell: nothing
  b = mk(H);
  run(b, H, [{ id: "a", x: g.from - 0.4, y: 0 }], 200, 100_000);
  assert.ok(b.wind && b.gr);
  r = run(b, H, [{ id: "a", x: g.from * 1.6 + b.x, y: 0 }], g.tellMs + 200, 100_200);
  assert.equal(r.hit, null);
  // a round that bites breaks it
  b = mk(H, { sh: 0 });
  run(b, H, [{ id: "a", x: g.from - 0.4, y: 0 }], 200, 100_000, 1);
  b.wind ||= 100_000;
  b.gr = true;
  assert.equal(creatureShot(b, 10), "hurt");
  assert.equal(b.wind, 0);
  // under half: suddenly behind you
  const bl = MOVES.hollow.blink;
  assert.ok(bl);
  b = mk(H, { hp: H.hp * 0.4, back: true });
  run(b, H, [{ id: "a", x: 12, y: 0 }], 100, 200_000);
  assert.ok(Math.abs(b.x - (12 + bl.behind)) < 0.6 && Math.abs(b.y) < 0.6, `behind: ${b.x}`);
  assert.equal(b.s, "emerge");
  // over half it walks
  b = mk(H);
  run(b, H, [{ id: "a", x: 12, y: 0 }], 100, 200_000);
  assert.ok(b.x < 2);
  // the moth swoops from where the shadowed wouldn't lunge
  const far = (MOVES.shadowed.lunge?.from ?? 0) + 4;
  assert.ok(far <= (MOVES.moth.lunge?.from ?? 0));
  b = mk(CREATURES.moth, { lAt: -1e6 });
  assert.ok(run(b, CREATURES.moth, [{ id: "a", x: far, y: 0 }], 400, 300_000).states.has("crouch"));
  b = mk(CREATURES.shadowed, { lAt: -1e6 });
  assert.ok(!run(b, CREATURES.shadowed, [{ id: "a", x: far, y: 0 }], 400, 300_000).states.has("crouch"));
  // the drowned: no lunge; water and dry ground
  const D = CREATURES.drowned;
  const go = (wet: boolean | undefined) => {
    const q = mk(D);
    run(q, D, [{ id: "a", x: 20, y: 0 }], 1000, 400_000, false, wet === undefined ? {} : { wet });
    return q.x;
  };
  assert.ok(go(true) > go(undefined) && go(undefined) > go(false));
  // by night, unwoken, it's out and ranging; by day it keeps to its lair — and sees less far
  b = mk(D, { woke: false, s: "lurk" });
  run(b, D, [], 20_000, 500_000, false, { night: true });
  assert.ok(Math.hypot(b.x, b.y) > 5 && Math.hypot(b.x, b.y) <= RANGE.r1 + 1, "out, within its range");
  b = mk(D, { woke: false, s: "lurk" });
  run(b, D, [], 20_000, 500_000, false, { night: false });
  assert.equal(Math.hypot(b.x, b.y), 0);
  const edge = CASE.sight * 0.9;
  b = mk(D, { woke: false, s: "lurk" });
  run(b, D, [{ id: "a", x: edge, y: 0 }], 200, 600_000, false, { night: false });
  assert.ok(!b.woke, "by day, not from there");
  run(b, D, [{ id: "a", x: edge, y: 0 }], 200, 600_000, false, { night: true });
  assert.ok(b.woke, "by night, it's seen you");
  // the wrong kit: a third of the burn, and it isn't slowed or shied
  const S = CREATURES.shadowed;
  const right = mk(S, { lAt: 1e12 });
  const wrong = mk(S, { lAt: 1e12 });
  const rr = run(right, S, [{ id: "a", x: 20, y: 0 }], 1000, 700_000, 1);
  const rw = run(wrong, S, [{ id: "a", x: 20, y: 0 }], 1000, 700_000, WRONG_BURN);
  assert.ok(Math.abs((100 - wrong.sh) * 3 - (100 - right.sh)) < 0.5, `${wrong.sh} ${right.sh}`);
  assert.ok(wrong.x > right.x, "not slowed");
  assert.ok(!rw.states.has("recoil") && !rw.states.has("flinch"));
  assert.ok(rr.states.has("recoil") || rr.states.has("flinch"));
});

test("plan 172: nights — each one unsolved it strikes again nearer its lair, what's unfound laid there fresh, the trail from there; the third and it's gone; a night costs the grade; S for the first night with the plant called", () => {
  const d = generateCase("n1", 7, "missing", world);
  assert.ok(d?.matrix);
  const run = newRun(d, 1, "A", 0);
  const r = rng(5);
  const lair = d.creature.lair;
  const D0 = Math.hypot(lair.x - d.scene.x, lair.y - d.scene.y);
  const unfound = d.clues.filter((c) => !c.trail && !c.planted && !c.explains && c.facts.length);
  run.found.push(unfound[0].id);
  assert.equal(strikeAgain(run, r), "struck");
  assert.equal(run.nights, 1);
  const st = run.strikes?.[0];
  assert.ok(st);
  const D1 = Math.hypot(lair.x - st.x, lair.y - st.y);
  assert.ok(D1 < D0 || D0 <= NIGHTS.short, "nearer its lair");
  const fresh = d.clues.filter((c) => c.id.endsWith("n1"));
  assert.equal(fresh.length, unfound.length - 1, "what's unfound, again");
  for (const c of fresh) {
    assert.ok(Math.hypot(c.x - st.x, c.y - st.y) <= 7);
    assert.ok(!c.faint);
  }
  // its trail goes on from a fresh trace
  const tr = fresh.find((c) => c.facts.includes("where-a"));
  if (tr) {
    assert.equal(trailNext(run), null);
    run.found.push(tr.id);
    assert.ok(trailNext(run));
  }
  assert.equal(viewOf(run).nights?.n, 1);
  assert.equal(gradeOf(run).parts.find((q) => q.id === "nights")?.pts, -NIGHTS.pts);
  assert.equal(strikeAgain(run, r), "struck");
  assert.equal(run.strikes?.length, 2);
  assert.equal(strikeAgain(run, r), "gone");
  // S: the first night, the plant called, an A's score
  const clean = walk(newRun(generateCase("n2", 7, "missing", world) as NonNullable<typeof d>, 1, "A", 0));
  clean.photos = [...clean.found];
  clean.stretch = 0;
  clean.freed = true;
  const plant = clean.def.clues.find((c) => c.planted);
  assert.ok(plant?.cause);
  assert.notEqual(gradeOf(clean).letter, "S");
  assert.ok(conclude(clean, plant.id, plant.cause, 1));
  assert.equal(gradeOf(clean).letter, "S");
  assert.ok(GRADE_PAY.S > GRADE_PAY.A);
  clean.nights = 1;
  assert.notEqual(gradeOf(clean).letter, "S");
  // the write-up: what was missed, the plant by name
  clean.stage = "won";
  const v = viewOf(clean);
  assert.deepEqual(v.missed, []);
  assert.deepEqual(v.plant, plant.name);
  assert.equal(v.called, true);
});

test("plan 172: the editor's case — its own weakness of the creature's two, a second lair, the trail laid stretch by stretch; what's thin in it said", () => {
  const at = (x: number, y: number) => ({ x, y, level: 0, z: 0 });
  const w = parseWritten({
    id: "ed",
    title: "The bells",
    brief: "Someone rings a bell at three.",
    client: "vortex",
    clientName: "vortex",
    taken: "clara",
    takenName: "Clara",
    witness: "rui",
    witnessName: "Rui",
    creature: "hollow",
    scene: { x: 0, y: 0, level: 0 },
    lair: { x: 200, y: 0, level: 0, name: "the mill" },
    decoys: ["the pond", "the farm"],
    clues: [at(2, 0), at(4, 0), at(6, 0), at(8, 0), at(3, 3)].map((q) => ({ at: q, text: "" })),
    says: {},
    truth: "",
    weak: WEAKS_OF.hollow[1],
    lair2: { x: 200, y: 300, level: 0 },
    trail: [
      { x: 40, y: 2 },
      { x: 80, y: -3 },
      { x: 120, y: 1 },
    ],
  });
  assert.ok(w);
  assert.deepEqual(warnWritten(w), []);
  const d = writtenCase("case-1", w);
  assert.ok(d);
  assert.equal(weakOf(d), WEAKS_OF.hollow[1]);
  assert.equal(d.questions.find((q) => q.id === "weak")?.answer, WEAKS_OF.hollow[1]);
  assert.deepEqual(
    d.clues.filter((c) => c.trail).map((c) => [c.id, c.trail, c.x]),
    [
      ["t1", 1, 40],
      ["t2", 2, 80],
      ["t3", 3, 120],
    ],
  );
  assert.equal(d.places?.d1?.y, 300);
  const run = newRun(d, 1, "A", 0);
  assert.equal(trailNext(run), null);
  run.found.push("c4");
  assert.equal(trailNext(run), "t1");
  // a weakness that isn't the creature's is dropped; what's thin is said
  const bad = parseWritten({
    ...w,
    weak: WEAKNESSES.find((k) => !WEAKS_OF.hollow.includes(k)),
    lair: { x: 20, y: 0, level: 0, name: "near" },
    lair2: undefined,
    trail: [
      { x: 40, y: 0 },
      { x: 30, y: 0 },
    ],
  });
  assert.ok(bad);
  assert.equal(bad.weak, undefined);
  const said = warnWritten(bad).map((q) => q[0]);
  assert.ok(said.some((q) => q.includes("seen from the tape")));
  assert.ok(said.some((q) => q.includes("No second lair")));
  assert.ok(said.some((q) => q.includes("doesn't lead on")));
});

test("plan 172, the rest: the moth comes to a light carried and loses a torch put out; a round that bites stops it a moment", () => {
  const def = CREATURES.moth;
  const lair = { x: 0, y: 0 };
  const mk = () =>
    ({ x: 0, y: 0, yaw: 0, s: "lurk", at: 0, sh: 100, hp: def.hp, hitAt: 0, still: 0 }) as Parameters<
      typeof creatureStep
    >[0];
  // 20 m off, by day and not yet woken: seen with the torch lit, not with it out, seen either way where no light's said
  const far = CASE.sight * RANGE.daySight * 1.2;
  const a = mk();
  creatureStep(a, def, lair, [{ id: "p", x: far, y: 0, lit: true }], false, 0.1, 1000, null, { night: false });
  assert.equal(a.woke, true, "the light draws it");
  const b = mk();
  creatureStep(b, def, lair, [{ id: "p", x: far * 0.6, y: 0, lit: false }], false, 0.1, 1000, null, { night: false });
  assert.notEqual(b.woke, true, "torch out: lost");
  const c = mk();
  creatureStep(c, def, lair, [{ id: "p", x: far * 0.3, y: 0, lit: false }], false, 0.1, 1000, null, { night: false });
  assert.equal(c.woke, true, "close, it has you anyway");
  // the hit-stop
  const d = mk();
  d.sh = 0;
  d.woke = true;
  d.s = "stalk";
  assert.equal(creatureShot(d, 10, 5000), "hurt");
  const at = { x: d.x, y: d.y };
  creatureStep(d, def, lair, [{ id: "p", x: 8, y: 0 }], false, 0.05, 5000 + CAUGHT.hitStopMs - 10);
  assert.deepEqual({ x: d.x, y: d.y }, at, "stopped where it stands");
  for (let i = 1; i <= 60; i++)
    creatureStep(d, def, lair, [{ id: "p", x: 22, y: 0 }], false, 0.05, 5000 + CAUGHT.hitStopMs + i * 50);
  assert.notDeepEqual({ x: d.x, y: d.y }, at);
});

test("plan 172, the rest: the approach — three bands in from 60 m, a sign of its own thickening at each", () => {
  assert.deepEqual([80, 60, 41, 40, 21, 20, 0].map(approachBand), [0, 1, 1, 2, 2, 3, 3]);
  for (const k of ["shadowed", "hollow", "moth", "drowned"] as const) {
    const s = [1, 2, 3].map((b) => approachSign(k, b));
    assert.equal(new Set(s).size, 3, k);
    for (const e of s) assert.ok(EV_OF[k].includes(e));
  }
});

test("plan 172, the rest: the client told it's over — what they say is how it went", () => {
  const d = generateCase("t", 7, "missing", world);
  assert.ok(d);
  const run = newRun(d, 1, "A", 0);
  const held = clientLast(run);
  if (d.taken.length) {
    assert.ok(held[0].includes(d.taken[0].name));
    run.freed = true;
    assert.notDeepEqual(clientLast(run), held);
    assert.ok(clientLast(run)[0].includes("came home"));
  }
  assert.equal(viewOf(run).told, false);
  run.told = true;
  assert.equal(viewOf(run).told, true);
});

test("plan 172, the rest: a night of it shakes someone new — a bystander not yet asked saw it, and which way; the readings worded from their cards; where wants its two joined", () => {
  const d = generateCase("sh", 5, "lights", world);
  assert.ok(d);
  const run = newRun(d, 1, "A", 0);
  const by = d.people.filter((p) => p.role === "bystander").map((p) => p.npc);
  assert.equal(strikeAgain(run, rng(3)), "struck");
  if (by.length) {
    const now = d.people.find((p) => by.includes(p.npc) && p.role === "witness");
    assert.ok(now, "one of them saw it");
    assert.equal(now.says.length, 1);
    assert.equal(now.says[0].is, "truth");
    assert.equal(d.people.filter((p) => by.includes(p.npc) && p.role === "witness").length, 1);
  }
  assert.ok(readingText(1, "ash", "the stove")[0].startsWith("“the stove” explains “ash”"));
  // where: both shown, loose — not enough; joined, it is
  const w = newRun(generateCase("wh", 9, "missing", world) as CaseDef, 1, "A", 0);
  for (const c of w.def.clues) w.found.push(c.id);
  for (const p of w.def.people) for (const s of p.says) w.heard.push(s.id);
  for (const p of w.def.people) for (const s of p.says) judge(w, s.id, s.is, s.proof);
  w.pins = [...w.found, ...w.heard];
  w.links.where = [...w.pins];
  const q = w.def.questions.find((x) => x.id === "where");
  assert.ok(q);
  if (needsOf(w, "where").length > 1) {
    assert.equal(answer(w, "where", q.answer), "linked");
    joinEv(w);
    w.links.where = [...w.pins];
    assert.equal(answer(w, "where", q.answer), null);
  }
});

test("the alibi against the routine: a liar whose shift ends in the evening 'worked late'; their own routine proves it", () => {
  let seen = 0;
  for (let seed = 1; seed < 60 && seen < 3; seed++) {
    const w = {
      ...world,
      people: world.people.map((p) => ({ ...p, work: p.work ?? "diner", shift: { from: 9, to: 18 } })),
    };
    const d = generateCase(`r${seed}`, seed, kindsFor(world)[seed % 6], w);
    if (!d) continue;
    const liar = d.people.find((p) => p.says.some((x) => x.proof === routineProof(p.npc)));
    if (!liar) continue;
    seen++;
    assert.equal(checkCase(d), null);
    const lie = liar.says.find((x) => x.proof === routineProof(liar.npc));
    assert.ok(lie && lie.is === "lie" && lie.confess);
    assert.equal(liar.says.filter((x) => x.q[0] === lie.q[0]).length, 1, "asked once where they were");
    const run = newRun(d, 1, "A", 0);
    run.heard.push(lie.id);
    // (told claim by claim: the false one is the hours — the wrong claim called isn't right)
    assert.equal(lie.claims?.length, 3);
    assert.equal(
      viewOf(run)
        .people.flatMap((p) => p.says)
        .find((x) => x.id === lie.id)?.claims?.length,
      3,
    );
    assert.equal(judge(run, lie.id, "lie", routineProof(liar.npc), 0), false);
    // (the same claim under the same proof again is nothing new; another claim is the second try — and right)
    assert.equal(judge(run, lie.id, "lie", routineProof(liar.npc), 0), "same");
    assert.equal(judge(run, lie.id, "lie", routineProof(liar.npc), lie.false), true);
    assert.equal(run.judged[lie.id].claim, lie.false);
    const again = newRun(d, 1, "A", 0);
    again.heard.push(lie.id);
    assert.equal(judge(again, lie.id, "lie", routineProof(liar.npc), lie.false), true);
  }
  assert.ok(seen > 0, "some case takes the shape");
});
