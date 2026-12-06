import assert from "node:assert/strict";
import { test } from "node:test";
import {
  carried,
  carries,
  condition,
  FEAR,
  type FearIn,
  faults,
  faultsCond,
  fearMood,
  fearRate,
  fearStart,
  fearStep,
  fenceCut,
  fenceDay,
  goodPrice,
  handoverMs,
  heatOf,
  MASKS,
  maskOfCode,
  nerveOf,
  npcWallet,
  orderBase,
  orderPay,
  RANK_TOOLS,
  SCRAP,
  sackSlow,
  stanceFor,
  toolsOf,
  WAD,
  wealthOf,
  wouldBolt,
  wouldDraw,
} from "./crime.ts";
import { JOBS } from "./jobs.ts";
import { dispatchLine, suspectName, UNKNOWN_SUSPECT } from "./law.ts";

// (plan 170) The criminal's sums: fear against nerve.
const ON: FearIn = { aimed: true, head: false, dist: 6, big: false, night: false, friends: 0 };

test("fear: up with the muzzle on them — the head, close, a long gun, the dark more; friends less — and down with it off", () => {
  assert.ok(fearRate(ON) > 0);
  assert.ok(fearRate({ ...ON, head: true }) > fearRate(ON));
  assert.ok(fearRate({ ...ON, dist: 3 }) > fearRate(ON));
  assert.ok(fearRate({ ...ON, dist: 11 }) < fearRate(ON));
  assert.ok(fearRate({ ...ON, big: true }) > fearRate(ON));
  assert.ok(fearRate({ ...ON, night: true }) > fearRate(ON));
  assert.ok(fearRate({ ...ON, friends: 2 }) < fearRate(ON));
  const off = { ...ON, aimed: false };
  assert.ok(fearRate(off) < 0);
  assert.ok(fearRate({ ...off, dist: 10 }) < fearRate(off), "drains faster far away");
  assert.ok(fearRate({ ...off, friends: 2 }) < fearRate(off), "…and with friends about");
  assert.equal(fearStep(0.99, ON, 10), 1);
  assert.equal(fearStep(0.05, off, 10), 0);
  assert.ok(fearStart({ ...ON, big: true, dist: 3 }) > fearStart(ON));
});

test("nerve: by what they are, the same every day; what they do comes of fear against it", () => {
  assert.ok(nerveOf("a", "guard") > nerveOf("a", "student"));
  assert.equal(nerveOf("a", "clerk"), nerveOf("a", "clerk"));
  for (const k of ["a", "b", "c", "d"]) assert.ok(nerveOf(k) >= 0.3 && nerveOf(k) <= 0.92);
  // the jolt's enough for the timid, not for the bold
  assert.equal(stanceFor(FEAR.start, 0.4), "hands");
  assert.equal(stanceFor(FEAR.start, 0.8), "freeze");
  // told down, they go sooner; untold, only when it's far past their nerve
  assert.equal(stanceFor(0.5, 0.5), "hands");
  assert.equal(stanceFor(0.5, 0.5, 1), "kneel");
  assert.equal(stanceFor(0.65, 0.5, 2), "prone");
  assert.equal(stanceFor(0.8, 0.5), "kneel");
  assert.equal(stanceFor(0.97, 0.5), "prone");
  assert.equal(fearMood(0.2, 0.6), "defiant");
  assert.equal(fearMood(0.5, 0.6), "wary");
  assert.equal(fearMood(0.7, 0.6), "scared");
  assert.equal(fearMood(0.95, 0.6), "terrified");
});

test("the hand-over's at the speed of their fear; the muzzle off, the drained bolt and the armed draw", () => {
  assert.ok(handoverMs(0.35, 0.5) > handoverMs(0.6, 0.5));
  assert.equal(handoverMs(0.95, 0.5), 300);
  assert.ok(handoverMs(0.3, 0.5) <= 3000 && handoverMs(0.74, 0.5) >= 800);
  assert.equal(wouldBolt(0.2, 0.5), true);
  assert.equal(wouldBolt(0.5, 0.5), false);
  assert.equal(wouldDraw(0.3, 0.7, "revolver"), true);
  assert.equal(wouldDraw(0.3, 0.7, ""), false);
  assert.equal(wouldDraw(0.65, 0.7, "revolver"), false, "still too scared");
  assert.equal(wouldDraw(0.2, 0.4, "revolver"), false, "not the nerve for it");
  assert.equal(carries("x", "guard"), "revolver");
  let armed = 0;
  for (let i = 0; i < 500; i++) if (carries(`k${i}`)) armed++;
  assert.ok(armed > 40 && armed < 160, `a few carry: ${armed}/500`);
});

test("the take: wealth read off the clothes; the wad by it; what's worn is carried", () => {
  assert.equal(wealthOf(JSON.stringify({ top: "tee", bottom: "jeans", shoes: "sneakers" })), "plain");
  assert.equal(wealthOf({ top: "shirt", bottom: "chinos", shoes: "sneakers" }), "smart");
  assert.equal(wealthOf({ top: "blazer", outer: "coat", bottom: "suit", shoes: "loafers", extra: "necklace" }), "rich");
  assert.equal(wealthOf("not json"), "plain");
  assert.equal(wealthOf(null), "plain");
  for (const w of ["plain", "smart", "rich"] as const)
    for (const k of ["a", "b", "c"]) {
      const n = npcWallet(k, 20_000, w);
      assert.ok(n >= WAD[w][0] && n <= WAD[w][1]);
    }
  assert.ok(carried("x", "plain", { extra: "watch" }).includes("watch"));
  assert.ok(carried("x", "plain", { extra: "earrings" }).includes("jewellery"));
  let rich = 0;
  let plain = 0;
  for (let i = 0; i < 300; i++) {
    rich += carried(`k${i}`, "rich", null).length;
    plain += carried(`k${i}`, "plain", null).length;
  }
  assert.ok(rich > plain * 5, `the rich carry more: ${rich} vs ${plain}`);
});

test("(170) what Dino finds: each fault its share off, the worst first; under a third it's scrap, by weight", () => {
  assert.deepEqual(faults({ zones: [0, 0, 0, 0, 0], parts: 0, wreck: 0, fire: 0 }), []);
  assert.equal(faultsCond([]), 1);
  // the front pushed in, a lamp out, the screen gone, two tyres flat, in through the window, filthy, shot at
  const f = faults(
    { zones: [0.5, 0, 0, 0, 0], parts: 16 | (1 << 17) | 4096 | 8192, wreck: 16, fire: 0 },
    { grime: 0.8, holes: 3, window: true },
  );
  const by = Object.fromEntries(f.map((x) => [x.key, x.off]));
  assert.deepEqual(by, {
    zone0: 0.16,
    window: 0.15,
    wreck: 0.08,
    tyres: 0.08,
    screen: 0.06,
    holes: 0.06,
    lamps: 0.03,
    dirt: 0.03,
  });
  assert.deepEqual(
    f.map((x) => x.off),
    [...f.map((x) => x.off)].sort((a, b) => b - a),
  );
  assert.ok(Math.abs(faultsCond(f) - 0.35) < 1e-9);
  assert.ok(f.every((x) => x.line[0] && x.line[1]));
  // (dents alone: as the old condition had them)
  const dents = { zones: [0.3, 0.1, 0, 0.2, 0], wreck: 0, fire: 0 };
  assert.ok(Math.abs(faultsCond(faults(dents)) - condition(dents)) < 0.01);
  assert.equal(faultsCond(faults({ zones: [0, 0, 0, 0, 0], wreck: 0, fire: 2 })), 0);
  assert.equal(orderPay(400, 0.81, "sedan"), 324);
  assert.equal(orderPay(400, 0.3, "sedan"), SCRAP.sedan);
  assert.equal(orderPay(400, 0.3, "van"), 70);
  // an order's whole pay: by the car — in §200–900, more for a new one, a hot one, a far one
  assert.ok(orderBase("hatch", true, 3, 0, false) >= 200);
  assert.ok(orderBase("offroad", false, 6, 2000, true) <= 900);
  assert.ok(orderBase("sedan", false, 4, 500, false) > orderBase("sedan", true, 3, 500, false));
  assert.ok(orderBase("sedan", false, 4, 500, true) > orderBase("sedan", false, 4, 500, false));
  assert.ok(orderBase("sedan", false, 4, 1500, false) > orderBase("sedan", false, 4, 100, false));
});

test("(170) the fence: his cut by the heat, a thing's price by rank, a day's limit", () => {
  assert.equal(fenceCut(0), 0.35);
  assert.equal(fenceCut(9 * 60_000), 0.35);
  assert.equal(fenceCut(30 * 60_000), 0.25);
  assert.equal(fenceCut(2 * 3_600_000), 0.15);
  assert.equal(fenceCut(3 * 24 * 3_600_000), 0.1);
  assert.ok(heatOf(0).line[0] && heatOf(1e12).line[1]);
  const watch = { kind: "watch", n: 80, at: 0 };
  assert.equal(goodPrice(watch, 1), 48);
  assert.equal(goodPrice(watch, 4), 64);
  assert.deepEqual([0, 1, 3, 5, 9].map(fenceDay), [400, 400, 1500, 6000, 6000]);
});

test("(170) the mask: its kinds by rank; an unknown suspect's name said in each language", () => {
  assert.equal(MASKS.bandana.rank, 1);
  assert.equal(MASKS.balaclava.rank, 3);
  assert.equal(maskOfCode(MASKS.balaclava.code), "balaclava");
  assert.equal(maskOfCode(0), "");
  assert.equal(suspectName("Ana", true), "Ana");
  assert.equal(suspectName(UNKNOWN_SUSPECT, false), "an unknown suspect");
  assert.equal(suspectName(UNKNOWN_SUSPECT, true), "um suspeito desconhecido");
  const [en, pt] = dispatchLine("robbery", "by the Bar\x1fperto do Bar", 2, UNKNOWN_SUSPECT);
  assert.ok(en.includes("Suspect an unknown suspect") && !en.includes("\x1f"), en);
  assert.ok(pt.includes("Suspeito um suspeito desconhecido") && !pt.includes("\x1f"), pt);
});

test("(170) the ranks: each named for what it brings, a perk each — and the tools a rank carries", () => {
  assert.deepEqual(
    JOBS.criminal.ranks.map((r) => r[0]),
    ["Lookout", "Thief", "Wheelman", "Safecracker", "Boss"],
  );
  for (const p of JOBS.criminal.perks) assert.ok(p[0] && p[1], "no perk left unsaid");
  assert.deepEqual(toolsOf(1, false), ["a bandana"]);
  assert.equal(toolsOf(3, false).length, 5);
  assert.equal(toolsOf(5, true).length, RANK_TOOLS.length);
  assert.equal(sackSlow(1500, 3), 0.85);
  assert.equal(sackSlow(1500, 4), 0.925);
});
