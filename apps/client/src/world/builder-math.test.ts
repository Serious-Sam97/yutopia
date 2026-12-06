import assert from "node:assert/strict";
import test from "node:test";
import { BASE_HOME_LOTS } from "@yutopia/shared";
import * as B from "@yutopia/shared/builder";
import { LOG_KINDS as SHARED_LOG_KINDS } from "@yutopia/shared/transport";
import {
  BLOW_AT,
  BUNDLE,
  backBySaw,
  FALL_MS,
  FOREMAN_ID,
  HAMMER_REACH,
  HARDWARE,
  HARDWARE_SELLS,
  inRing,
  LIE_MS,
  LOG_KINDS,
  LOG_PILE,
  PILE_CAR,
  PILE_REACH,
  pieceAt,
  pieceDist,
  pieceReady,
  pileAt,
  ROW_NAME,
  SAW,
  SAW_MS,
  SMASH_HITS,
  SMASH_REACH,
  SWING_GAP,
  SWING_MS,
  segDist,
  TIMBER_STACK,
  TOOL_RACK,
  TOOL_REACH,
  TOOLS,
  treeAt,
  YARD_PLANK,
} from "./builder-math";
import * as P from "./tp/builder-poses";

// (plan 148) the builder's sums on my side.

test("the copies agree with shared builder.ts (and transport.ts, homes.ts)", () => {
  assert.deepEqual(SAW, B.SAW);
  // (plan 154)
  assert.equal(SWING_GAP, B.SWING_GAP);
  assert.deepEqual(TIMBER_STACK, B.TIMBER_STACK);
  assert.equal(BUNDLE, B.BUNDLE);
  assert.equal(PILE_REACH, B.PILE_REACH);
  assert.equal(PILE_CAR, B.PILE_CAR);
  assert.equal(YARD_PLANK, B.YARD_PLANK);
  for (const l of BASE_HOME_LOTS) assert.deepEqual(pileAt(l), B.pileAt(l));
  assert.deepEqual(LOG_PILE, B.LOG_PILE);
  assert.deepEqual(HARDWARE, B.HARDWARE);
  assert.deepEqual(HARDWARE_SELLS, B.HARDWARE_SELLS);
  assert.deepEqual(TOOL_RACK, B.TOOL_RACK);
  assert.equal(FOREMAN_ID, B.FOREMAN_ID);
  assert.deepEqual([...TOOLS], [...B.TOOLS]);
  assert.equal(TOOL_REACH, B.TOOL_REACH);
  assert.equal(SWING_MS, B.SWING_MS);
  assert.equal(HAMMER_REACH, B.HAMMER_REACH);
  assert.equal(SMASH_REACH, B.SMASH_REACH);
  assert.equal(SMASH_HITS, B.SMASH_HITS);
  assert.equal(FALL_MS, B.FALL_MS);
  assert.equal(LIE_MS, B.LIE_MS);
  assert.equal(SAW_MS, B.SAW_MS);
  assert.equal(BLOW_AT, P.BLOW_AT);
  assert.deepEqual([...LOG_KINDS], [...SHARED_LOG_KINDS]);
  assert.ok(BASE_HOME_LOTS.filter((l) => l.town).every((l) => l.area === ROW_NAME[0]));
});

test("a wall's piece is reached by its line, a floor's anywhere over it", () => {
  assert.equal(segDist(5, 1, [0, 0], [10, 0]), 1);
  assert.equal(segDist(-3, 4, [0, 0], [10, 0]), 5);
  const ring: [number, number][] = [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ];
  assert.ok(inRing(2, 2, ring));
  assert.ok(!inRing(5, 2, ring));
  assert.equal(pieceDist({ x: 2, y: 2, ring }, 1, 1), 0);
  assert.equal(pieceDist({ x: 2, y: 2, ring }, 6, 2), 2);
  assert.equal(
    pieceDist(
      {
        x: 5,
        y: 0,
        line: [
          [0, 0],
          [10, 0],
        ],
      },
      5,
      2,
    ),
    2,
  );
});

test("the hammer takes the nearest ready piece, never one still waiting on another", () => {
  const piece = (id: string, needs: string[], x: number, done = false): B.ContractPiece => ({
    id,
    kind: "wall",
    storey: 0,
    x,
    y: 0,
    z: 1.45,
    line: [
      [x - 1, 0],
      [x + 1, 0],
    ],
    needs,
    done,
    bill: { ...B.NO_BILL },
  });
  const pieces = [
    { ...piece("floor:0", [], 0), kind: "floor" as const, z: 0, line: undefined, ring: undefined },
    piece("wall:a", ["floor:0"], 2),
    piece("wall:b", ["floor:0"], 6),
  ];
  assert.equal(pieceReady(pieces, "wall:a"), B.pieceReady(pieces, "wall:a"));
  const c = {
    id: "c1",
    kind: "build" as const,
    lot: "row-1",
    lotName: "Plot 1",
    title: ["", ""] as const,
    forName: "",
    pay: 0,
    xp: 0,
    done: 0,
    of: 3,
    mine: true,
    takenBy: "",
    crew: false,
    x: 0,
    y: 0,
    pieces,
  };
  // (the floor first: the walls wait on it)
  assert.equal(pieceAt(c, 2, 1, 0, HAMMER_REACH, false)?.id, "floor:0");
  pieces[0].done = true;
  assert.equal(pieceAt(c, 2, 1, 0, HAMMER_REACH, false)?.id, "wall:a");
  assert.equal(pieceAt(c, 2, 1, 0, HAMMER_REACH, true), null, "a build's pieces aren't the sledge's");
  // (a demolition's: the walls before the floor they stand on)
  const d = { ...c, kind: "demolish" as const, pieces: pieces.map((p) => ({ ...p, done: false })) };
  assert.equal(pieceAt(d, 0.5, 0.5, 0, SMASH_REACH, true)?.kind, "wall");
  for (const p of d.pieces) assert.equal(pieceReady(d.pieces, p.id, true), B.pieceReady(d.pieces, p.id, true));
});

test("the axe's tree is the nearest ahead within reach", () => {
  const trees = [
    { x: 2, z: 0 },
    { x: -1.5, z: 0 },
    { x: 0, z: 5 },
  ];
  assert.deepEqual(treeAt(trees, 0, 0, 0), { x: 2, z: 0 });
  // (behind me, but right by it — over a metre: not)
  assert.deepEqual(treeAt(trees, 0, 0, Math.PI), { x: -1.5, z: 0 });
  assert.equal(treeAt(trees, 0, 0, Math.PI / 2), null);
  assert.equal(treeAt([{ x: 0.5, z: 0 }], 0, 0, Math.PI)?.x, 0.5);
});

test("a vehicle's back by the saw", () => {
  assert.ok(backBySaw({ x: SAW.x + 3, z: SAW.y + 4 }));
  assert.ok(!backBySaw({ x: SAW.x + 6, z: SAW.y + 4 }));
});

test("the axe's draw and reach up the trunk are shared's (plan 171 phase 1)", async () => {
  const F = await import("@yutopia/shared/felling");
  const M = await import("./builder-math");
  assert.deepEqual({ ...M.DRAW }, { ...F.DRAW });
  assert.deepEqual({ ...M.CUT_H }, { ...F.CUT_H });
});

test("a tree's lean is shared's; the plumb line reads it from where I look (plan 171 phase 2)", async () => {
  const F = await import("@yutopia/shared/felling");
  const M = await import("./builder-math");
  for (const [a, b] of [
    [3, 7],
    [-12, 40],
    [101, -9],
  ])
    assert.equal(M.leanOf(a, b), F.leanOf(a, b));
  assert.equal(M.leanSeen(1, 1.2), "away");
  assert.equal(M.leanSeen(1 + Math.PI, 1), "toward");
  assert.equal(M.leanSeen(1 + Math.PI / 2, 1), "right");
  assert.equal(M.leanSeen(1 - Math.PI / 2, 1), "left");
});

test("the saw's copies are shared's", async () => {
  const S = await import("@yutopia/shared/mill");
  const M = await import("./builder-math");
  assert.equal(M.MILL_PASSES, S.MILL.passes);
  assert.equal(M.MILL_BIND, S.MILL.bindAt);
  assert.equal(M.BUCK_REACH, (await import("@yutopia/shared/felling")).BUCK_REACH);
});

test("the hammer's paces sit round shared's beat: early is rushed, held is plain", async () => {
  const S = await import("@yutopia/shared/site");
  const M = await import("./builder-math");
  const B = await import("@yutopia/shared/builder");
  assert.equal(M.BEAT.rushed, S.BEAT.rushed);
  assert.equal(M.BEAT.on, S.BEAT.on);
  assert.equal(S.blowLands(B.SWING_MS * M.HAMMER_EARLY + 5), "rushed");
  assert.equal(S.blowLands(B.SWING_MS * M.HAMMER_HELD + 30), "plain");
  assert.equal(S.blowLands(B.SWING_MS * 1.05), "beat");
  assert.ok(B.SWING_MS * M.HAMMER_EARLY > B.SWING_GAP, "the server takes it");
});
