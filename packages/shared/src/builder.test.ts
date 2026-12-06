import assert from "node:assert/strict";
import { test } from "node:test";
import { blueprintBuild } from "./blueprints.ts";
import {
  cutStage,
  cutState,
  DAY_MS,
  demolishPieces,
  editBill,
  fallReach,
  fallRest,
  forNamePt,
  hammerMs,
  hitsFor,
  logsOf,
  lotNamePt,
  NO_BILL,
  nailsFor,
  payFor,
  payWhyPt,
  pieceNeed,
  pieceReady,
  planPieces,
  refundFor,
  siteNeed,
  siteTab,
  starterHouse,
  treeSize,
  twoStoreyHouse,
  underFall,
  underFallTo,
  wallBill,
} from "./builder.ts";
import {
  CHUNK,
  onGroundsChanged,
  SAPLING_S,
  setCutTrees,
  stumpsIn,
  treeAtCell,
  treeCellKey,
  treesIn,
} from "./grounds.ts";
import { BASE_HOME_LOTS, claimOps, lotFloors } from "./homes.ts";
import { DEFAULT_ECONOMY } from "./jobs.ts";
import { applyOps } from "./structure/ops.ts";
import type { Structure } from "./structure/types.ts";

// Plan 148: the trees cut (a set laid on the Grounds: stumps, saplings), building's bill and how it's paid (F2: every
// option, off by default), and a contract's pieces — a blueprint split into what's hammered in turn.
// (plan 154) …and: a cut's step (a stump weathering, a sapling growing), a fall stopped by what's in its way and resting
// on the land, the nails a piece takes, a site's pile, a two-storey town house planned and down again, the board's PT.

test("a tree cut is a stump where it stood, a sapling small, and gone again: the chunk's listeners told", () => {
  // (a chunk in the woods with trees in it)
  let cx = 0;
  let cz = 0;
  let trees = treesIn(cx, cz);
  for (let k = 1; !trees.length && k < 40; k++) {
    cx = 6 + k;
    cz = -6;
    trees = treesIn(cx, cz);
  }
  assert.ok(trees.length > 0, "a chunk with trees");
  const t = trees[0];
  const cell = treeCellKey(t);
  assert.deepEqual(treeAtCell(cell), t, "the tree in its cell, as treesIn has it");
  const told: [string, number][] = [];
  const off = onGroundsChanged((cs, why) => told.push([why, cs.length]));
  try {
    assert.deepEqual(setCutTrees({ [cell]: "stump" }), [[cx, cz]]);
    assert.deepEqual(told, [["cuts", 1]]);
    assert.ok(!treesIn(cx, cz).some((q) => treeCellKey(q) === cell), "no tree there");
    assert.deepEqual(
      stumpsIn(cx, cz).map((q) => treeCellKey(q)),
      [cell],
      "its stump",
    );
    assert.equal(treeAtCell(cell), null);
    // the same again: nothing changed, nobody told
    assert.deepEqual(setCutTrees({ [cell]: "stump" }), []);
    assert.equal(told.length, 1);
    setCutTrees({ [cell]: "sapling" });
    const sap = treesIn(cx, cz).find((q) => treeCellKey(q) === cell);
    assert.ok(sap && sap.s <= SAPLING_S && sap.x === t.x, "a sapling where it stood");
    assert.equal(stumpsIn(cx, cz).length, 0);
  } finally {
    setCutTrees({});
    off();
  }
  assert.deepEqual(treesIn(cx, cz), trees, "grown again: the chunk's trees as they were");
  assert.ok(CHUNK > 0);
});

test("a stump for two days, a sapling growing to the sixth, then the tree (plan 171 phase 17)", () => {
  assert.equal(cutStage(0, DAY_MS), "stump");
  assert.equal(cutStage(0, 2 * DAY_MS + 1), "sapling");
  assert.equal(cutStage(0, 5 * DAY_MS), "sapling");
  assert.equal(cutStage(0, 6 * DAY_MS + 1), null);
  assert.equal(cutStage(0, DAY_MS, 6.1), null, "the days sped up (tests)");
});

test("a tree's swings by its size and the feller's rank; logs; its fall line", () => {
  const pine = { x: 0, z: 0, y: 0, kind: "pine" as const, s: 1.2, ry: 0 };
  const birch = { ...pine, kind: "birch" as const, s: 0.8 };
  assert.ok(hitsFor(pine) > hitsFor(birch));
  assert.equal(hitsFor(pine, 5), hitsFor(pine, 1), "no quicker by rank (plan 171 phase 18)");
  assert.ok(logsOf(pine) >= 3);
  assert.equal(logsOf({ ...pine, s: 0.2 }), 0, "a sapling: no logs");
  assert.ok(underFall(pine, 0, 5, 0), "ahead along its line");
  assert.ok(!underFall(pine, 0, -5, 0), "behind it");
  assert.ok(!underFall(pine, 0, 5, 6), "off to the side");
});

const empty = (): Structure => ({
  version: 4,
  key: "t",
  name: "t",
  home: 0,
  spawn: [0, 0],
  floors: [{ index: 0, name: "G", z: 0, grid: { x0: 0, y0: 0, w: 10, h: 10 } }],
  slabs: [],
  walls: [],
  rooms: [],
});

test("an edit's bill: walls by their face (wood, brick, glass), what's taken down back", () => {
  const s0 = empty();
  const w = { id: "a", floor: 0, a: [0, 0] as [number, number], b: [6, 0] as [number, number], base: 0, height: 3 };
  const s1 = {
    ...s0,
    walls: [
      { ...w, front: "p" },
      { ...w, id: "b", front: "b" },
      { ...w, id: "c", front: "g" },
    ],
  };
  const { add, back } = editBill(s0, s1);
  assert.deepEqual(back, NO_BILL);
  assert.equal(add.planks, 6 + 3 + 3, "a plaster wall's planks, a brick and a glass wall's frames");
  assert.equal(add.bricks, 6);
  assert.equal(add.glass, 6);
  const gone = editBill(s1, s0);
  assert.deepEqual(gone.add, NO_BILL);
  assert.deepEqual(gone.back, add);
  assert.deepEqual(wallBill(s1.walls[0]), { planks: 6, bricks: 0, glass: 0 });
});

test("paid as the Economy says (F2): off, materials, money, both, a builder's share off; given back in part", () => {
  const c = DEFAULT_ECONOMY.costs.build;
  const bill = { planks: 10, bricks: 0, glass: 2 };
  assert.deepEqual(payFor(c, bill, NO_BILL, 0, false), { take: NO_BILL, money: 0 }, "off by default: free");
  const on = { ...c, on: true };
  assert.match(String(payFor(on, bill, NO_BILL, 1e6, false)), /not enough planks/);
  assert.deepEqual(payFor(on, bill, { planks: 20, bricks: 0, glass: 5 }, 0, false), { take: bill, money: 0 });
  const money = { ...on, materials: false, money: true };
  assert.deepEqual(payFor(money, bill, NO_BILL, 1e6, false), { take: NO_BILL, money: 10 * 4 + 2 * 12 });
  assert.match(String(payFor(money, bill, NO_BILL, 5, false)), /not enough cash/);
  const both = { ...on, money: true };
  assert.deepEqual(payFor(both, bill, { planks: 4, bricks: 0, glass: 2 }, 1e6, false), {
    take: { planks: 4, bricks: 0, glass: 2 },
    money: 6 * 4,
  });
  // (a builder: a quarter off)
  assert.deepEqual(payFor(on, bill, { planks: 99, bricks: 0, glass: 9 }, 0, true), {
    take: { planks: 8, bricks: 0, glass: 2 },
    money: 0,
  });
  assert.deepEqual(refundFor(on, bill, false), { give: { planks: 5, bricks: 0, glass: 1 }, money: 0 });
  assert.deepEqual(refundFor(money, bill, false), { give: NO_BILL, money: 32 });
  assert.ok(hammerMs(bill, 0) >= 1000 && hammerMs(bill, 0) <= 3000);
  assert.ok(hammerMs(bill, 3) < hammerMs(bill, 0), "a builder's hammer is quicker");
});

test("a town house's blueprint split into pieces: hammered in turn, it's the house the blueprint makes", () => {
  const lot = BASE_HOME_LOTS.find((l) => l.town);
  assert.ok(lot);
  let s = applyOps(empty(), claimOps(empty(), lot, { uid: 0, name: "Yutopia" }, 1.5) ?? []);
  const bp = starterHouse("t", lot.x1 - lot.x0, lot.z1 - lot.z0);
  let n = 0;
  const r = blueprintBuild(s, lot, bp, [], (k) => `${k}${n++}`);
  assert.ok(typeof r !== "string", String(r));
  const whole = applyOps(s, r.ops);
  const plan = planPieces(r.ops, r.things, whole.floors);
  const kinds = plan.pieces.map((q) => q.kind);
  assert.equal(kinds.filter((k) => k === "wall").length, 4);
  assert.equal(kinds.filter((k) => k === "roof").length, 1);
  assert.equal(kinds.filter((k) => k === "opening").length, 6, "a door and five windows");
  // (first only the floor's ready; a wall after it; the roof after every wall; a window after its wall)
  const ready = () => plan.pieces.filter((q) => pieceReady(plan.pieces, q.id)).map((q) => q.kind);
  assert.deepEqual(ready(), ["floor"]);
  s = applyOps(s, plan.stake);
  const order: string[] = [];
  for (let guard = 0; guard < 50 && plan.pieces.some((q) => !q.done); guard++) {
    const q = plan.pieces.find((x) => pieceReady(plan.pieces, x.id));
    assert.ok(q, "always one ready till done");
    s = applyOps(s, plan.work[q.id].ops);
    q.done = true;
    order.push(q.kind);
  }
  assert.ok(order.indexOf("roof") > order.lastIndexOf("wall"));
  assert.ok(order.indexOf("opening") > order.indexOf("wall"));
  assert.deepEqual(s.walls.map((w) => w.id).sort(), whole.walls.map((w) => w.id).sort());
  assert.deepEqual(s.roofs, whole.roofs);
  assert.deepEqual(s.layers, whole.layers);
  // its demolition: top down — the openings and the roof before the walls, the floor last
  const things = r.things.map((t) => ({ ...t }));
  const down = demolishPieces(s, lotFloors(s, lot.key), things);
  const first = down.filter((q) => pieceReady(down, q.id, true)).map((q) => q.kind);
  // (plan 154: furnished — its furniture out first too)
  assert.ok(
    first.every((k) => k === "opening" || k === "roof" || k === "furnish"),
    first.join(),
  );
  assert.ok(!pieceReady(down, down.find((q) => q.kind === "floor")?.id ?? "", true));
});

test("(plan 154) a cut's step: a stump fresh then weathering, a sapling growing; laid on the Grounds with it", () => {
  assert.equal(cutState(0, 0), "stump");
  assert.equal(cutState(0, DAY_MS * 0.6), "stump:1");
  assert.equal(cutState(0, DAY_MS * 1.9), "stump:3");
  assert.equal(cutState(0, DAY_MS * 2.1), "sapling");
  assert.equal(cutState(0, DAY_MS * 5.8), "sapling:3");
  assert.equal(cutState(0, DAY_MS * 6.1), null);
  const cx = Math.floor(300 / CHUNK);
  const cz = Math.floor(-340 / CHUNK);
  const t = treesIn(cx, cz).find((q) => q.s > 0.8);
  assert.ok(t);
  const k = treeCellKey(t);
  setCutTrees({ [k]: "stump:1" });
  assert.equal(treeAtCell(k), null);
  assert.equal(stumpsIn(cx, cz).find((q) => treeCellKey(q) === k)?.age, 1);
  setCutTrees({ [k]: "sapling:1" });
  const small = treeAtCell(k)?.s ?? 0;
  setCutTrees({ [k]: "sapling:3" });
  const big = treeAtCell(k)?.s ?? 0;
  assert.ok(small > 0 && big > small && big <= SAPLING_S, "it grows through its day");
  setCutTrees({});
});

test("(plan 154 F2a) a fall stopped by what's in its way, resting on the land; under it only within its reach", () => {
  const t = { x: 0, z: 0, y: 10, kind: "pine" as const, s: 1, ry: 0 };
  const { h } = treeSize(t);
  assert.equal(
    fallReach(t, 0, () => false),
    h,
  );
  const r = fallReach(t, 0, (x) => x > 4);
  assert.ok(r > 3.5 && r < 4.5, String(r));
  // (lying on the level: a right angle; down a slope: further over; leant on a trunk: short of it)
  assert.ok(Math.abs(fallRest(t, 0, () => 10) - Math.PI / 2) < 1e-9);
  assert.ok(fallRest(t, 0, (x) => 10 - x * 0.3) > Math.PI / 2);
  assert.ok(fallRest(t, 0, (x) => 10 + x * 0.3) < Math.PI / 2);
  assert.ok(fallRest(t, 0, () => 10, r) < 1);
  assert.ok(underFallTo(t, 0, 3, 0, h));
  assert.ok(!underFallTo(t, 0, 7, 0, r), "beyond what stopped it");
});

test("(plan 154 F1a, F3a) a piece's nails and planks off its site's pile; bricks and glass on the tab", () => {
  const wall = { kind: "wall" as const, bill: { planks: 10, bricks: 0, glass: 0 } };
  assert.equal(pieceNeed(wall), 4);
  assert.equal(pieceNeed({ kind: "furnish", bill: { planks: 10, bricks: 0, glass: 0 } }), 0);
  assert.ok(nailsFor(wall.bill) >= 2);
  assert.ok(nailsFor(wall.bill, 5) <= nailsFor(wall.bill), "a builder's no slower");
  assert.equal(nailsFor(wall.bill, 5), nailsFor(wall.bill, 1), "no quicker by rank");
  const pieces = [
    { ...wall, done: false },
    { kind: "opening" as const, bill: { planks: 2, bricks: 0, glass: 4 }, done: false },
    { ...wall, done: true },
  ] as unknown as Parameters<typeof siteNeed>[0];
  assert.equal(siteNeed(pieces), 5);
  assert.deepEqual(siteTab(pieces), { bricks: 0, glass: 4 });
});

test("(plan 154) a two-storey town house: its stair, furnished both floors, hammered in turn and down again", () => {
  const lot = BASE_HOME_LOTS.find((l) => l.town);
  assert.ok(lot);
  let s = applyOps(empty(), claimOps(empty(), lot, { uid: 0, name: "Yutopia" }, 1.5) ?? []);
  const bp = twoStoreyHouse("t2", lot.x1 - lot.x0, lot.z1 - lot.z0);
  assert.equal(bp.storeys.length, 2);
  let n = 0;
  const r = blueprintBuild(s, lot, bp, [], (k) => `${k}${n++}`);
  assert.ok(typeof r !== "string", String(r));
  const whole = applyOps(s, r.ops);
  const plan = planPieces(r.ops, r.things, whole.floors);
  s = applyOps(s, plan.stake);
  for (let guard = 0; guard < 80 && plan.pieces.some((q) => !q.done); guard++) {
    const q = plan.pieces.find((x) => pieceReady(plan.pieces, x.id));
    assert.ok(q, "always one ready till done");
    s = applyOps(s, plan.work[q.id].ops);
    q.done = true;
  }
  assert.ok(plan.pieces.every((q) => q.done));
  const levels = lotFloors(s, lot.key).map((f) => f.index);
  assert.equal(new Set(s.walls.filter((w) => levels.includes(w.floor)).map((w) => w.floor)).size, 2);
  const furniture = plan.work.furnish?.things ?? [];
  assert.equal(new Set(furniture.map((t) => Number(t.props?.level))).size, 2, "furniture on both floors");
  assert.ok(
    plan.pieces.every((q) => q.kind !== "wall" || q.mat === "rail" || (q.h ?? 0) > 2),
    "its walls' heights for the ghosts",
  );
  assert.ok(
    plan.pieces.some((q) => q.kind === "roof" && q.roofs?.length),
    "its roof's shape for the ghost",
  );
  const down = demolishPieces(
    s,
    lotFloors(s, lot.key),
    r.things.map((t) => ({ ...t })),
  );
  for (let guard = 0; guard < 120 && down.some((q) => !q.done); guard++) {
    const q = down.find((x) => pieceReady(down, x.id, true));
    assert.ok(q, "always one to knock down till it's gone");
    q.done = true;
  }
});

test("(plan 154) the board in Portuguese", () => {
  assert.equal(lotNamePt("Plot 2", "Builders' Row"), "Lote 2, Rua dos Construtores");
  assert.equal(forNamePt("Town hall"), "Prefeitura");
  assert.equal(forNamePt("Marta"), "Marta");
  assert.equal(
    payWhyPt("not enough planks (12 needed, 3 on you)"),
    "tábuas insuficientes (12 necessários, 3 com você)",
  );
});
