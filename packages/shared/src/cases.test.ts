import assert from "node:assert/strict";
import { test } from "node:test";
import {
  agencyLets,
  allAnswered,
  answer,
  CASE_KINDS,
  type CaseRun,
  type CaseWorld,
  CREATURES,
  checkCase,
  creatureShot,
  creatureStep,
  generateCase,
  judge,
  kindsFor,
  NEEDS,
  newRun,
  parseWritten,
  payOf,
  QUESTION_IDS,
  viewOf,
  writtenCase,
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

/** Walk a case to its answers as its detective does; the run at the end */
function walk(run: CaseRun): CaseRun {
  const d = run.def;
  for (const c of d.clues) run.found.push(c.id);
  for (const p of d.people) for (const s of p.says) run.heard.push(s.id);
  for (const p of d.people)
    for (const s of p.says) assert.equal(judge(run, s.id, s.is, s.proof), true, `${s.id} judged right`);
  run.pins = [...run.found, ...run.heard];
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
        assert.ok(Math.hypot(c.x - d.scene.x, c.y - d.scene.y) <= d.scene.r, `${kind}: ${c.id} near`);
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
  assert.equal(answer(run, "who", other.id), "wrong");
  assert.equal(run.wrong, 1);
  assert.equal(answer(run, "who", who.answer), null);
  assert.equal(answer(run, "who", who.answer), "done");
  // the witness's lie: unheard, then without proof, then with the wrong clue, then right
  const lie = d.people.flatMap((p) => p.says).find((s) => s.is === "lie");
  assert.ok(lie?.proof);
  assert.equal(judge(run, lie.id, "lie", lie.proof), "unheard");
  run.heard.push(lie.id);
  assert.equal(judge(run, lie.id, "lie", lie.proof), "proof", "its proof not found yet");
  run.found.push(lie.proof);
  assert.equal(judge(run, lie.id, "lie", dropped.id), false, "the wrong clue");
  assert.equal(judge(run, lie.id, "lie", lie.proof), "judged", "once only");
  // (the view: what isn't known stays hidden)
  const v = viewOf(run);
  assert.equal(v.creature.kind, null);
  assert.equal(v.clues.find((c) => !c.found)?.text, undefined);
  assert.equal(v.questions.find((q) => q.id === "who")?.answered, who.answer);
  // pay: the solve's share less a tenth a wrong answer; the facing; the taken saved
  assert.ok(payOf(run, true) > payOf(run, false));
  assert.ok(payOf(newRun(d, 1, "A", 0), true) > payOf(run, true));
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
  assert.equal(parseWritten({ ...raw, clues: raw.clues.slice(0, 4) }), null, "five clues");
  assert.equal(parseWritten({ ...raw, creature: "dragon" }), null);
  assert.equal(parseWritten({ ...raw, title: "" }), null);
});

test("the creature: stalks a member near its lair, strikes in reach, shies from its weakness; shots only once bare", () => {
  const def = CREATURES.hollow;
  const b = { x: 0, y: 0, yaw: 0, s: "lurk" as const, at: 0, sh: 100, hp: def.hp, hitAt: 0, still: 0 } as Parameters<
    typeof creatureStep
  >[0];
  const lair = { x: 0, y: 0 };
  assert.equal(creatureStep(b, def, lair, [{ id: "p", x: 10, y: 0 }], false, 0.5, 1000), null);
  assert.equal(b.s, "stalk");
  assert.ok(b.x > 0);
  b.x = 9;
  assert.equal(creatureStep(b, def, lair, [{ id: "p", x: 10, y: 0 }], false, 0.1, 5000), "p", "a blow");
  assert.equal(creatureStep(b, def, lair, [{ id: "p", x: 10, y: 0 }], false, 0.1, 5100), null, "not again so soon");
  assert.equal(creatureShot(b, 50), "spark", "shrouded");
  for (let t = 0; t < 4; t++) creatureStep(b, def, lair, [{ id: "p", x: 10, y: 0 }], true, 0.5, 6000 + t * 500);
  assert.equal(b.s, "recoil");
  assert.ok(b.sh < 15, `bare (${b.sh})`);
  assert.equal(creatureShot(b, 50), "hurt");
  assert.equal(creatureShot(b, 500), "killed");
  assert.equal(b.s, "gone");
  // (far from its lair: it won't follow)
  const c = { ...b, s: "lurk" as const, x: 0, y: 0, hp: 10 };
  creatureStep(c, def, lair, [{ id: "p", x: 20, y: 70 }], false, 0.5, 9000);
  assert.equal(c.s, "lurk");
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
