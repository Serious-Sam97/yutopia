import assert from "node:assert/strict";
import { test } from "node:test";
import * as G from "./grounds.ts";
import {
  applyEdits,
  BUILDINGS,
  CHUNK,
  editsVersion,
  forgetGrounds,
  groundSurfaceAt,
  groundsThings,
  heightAt,
  INSIDES,
  LAMPS,
  surfaceCellAt,
  terrainAt,
  treeKey,
  treesIn,
  WAYS,
  walkableCell,
} from "./grounds.ts";
import { encodeBytes, encodeHeights, type GroundsEdits, NO_EDITS, TREE_MASK } from "./grounds-edits.ts";
import { groundsHash } from "./grounds-hash.ts";
import { BASE_LAND, landChunks, townBounds } from "./land.ts";

// (today's town's chunks: the long road's land is its own tests' — docs/plan/69)
const TOWN = landChunks(32, BASE_LAND);

import { routeOver } from "./route.ts";
import { groundSolidsIn } from "./shapes/grounds.ts";

// God mode's edits laid over the Grounds (docs/plan/53-the-god-mode.md § B): with none, the world
// is exactly today's (its fingerprint, every chunk); laid, each kind of edit changes what it says
// and only round it; taken off, today's again.

/** Today's Grounds (2026-10-29, before god mode): change these only when the generator is meant to
 *  change, and say why in the commit. */
// (2026-11-02, docs/plan/66-the-water.md phase 1: the water has depth — the pond's and the river's beds
// carved under their levels, the river's run downhill north → south with its banks brought down to
// it (the land, the walk round it, the rock on its steeper banks, the trees on them); the dock's
// planks and posts solid; the water's tiles walked as flat — its ice, or its shelf waded)
// (2026-11-03, docs/plan/69-the-long-road.md phase 3: Long Pine Road opened east from where the road
// closed stood — its barricades and drift gone, the land at the box's east edge eased to the road
// not risen into a ridge, the new way among the things; today's town's chunks over BASE_LAND only,
// west of x 470 every one as it was: grounds-town.test)
// (2026-11-04, plan 69 phase 7: the bus stop by Main Street's end — its shelter's plot and solids —
// and the long road's things among the things: its lamps, benches, the shelters, the hut, the
// boathouse, the cabins and the path down to them)
// (2026-11-04: the long road's line drawn centripetal — the uniform spline looped back on itself at
// each hairpin's ends: its land, its things moved with it; the town's as it was; Silver Lake's
// mountains eased down to it, its shore held over its level — what stands by it with them; the climb's
// legs west started past their hairpins, not behind them)
// (2026-11-18, plan 103 F7c: the skate parks — the hall's warehouse east of the townhouses, its pad, walls,
// roof and ramps' solids; the outdoor park's concrete pad, its trees cleared, its ramps' solids)
// (2026-11-18, plan 104 F6a: both parks laid out again on the 10 ft module — their ramps' solids; the hall's pro
// shop counter by its door, its only fit: its solid, its tile unwalkable, among the things)
// (2026-11-19: the bridges' ends — the land flattened at each one's first and last samples and cut where it stood
// over a deck, the decks' slabs a sample on onto the road: no slot across the river bridge's ends, no rim through
// the footbridge; the trees, the walking and the surfaces there with them; then plan 109: the river bridge's two
// piers on the ice solid, as they're drawn — cars drove through them)
// (2026-11-21, plan 114: the Strike Park — its ground west of the Kart Park, levelled and cleared, the ridges
// round its reach, the road in from the county road's bend, its walls and lobby as solids, the map standing in its
// arena; grounds-town.test checks nothing changed outside that)
// (2026-11-22, plan 115: its billboard on the county road, its verge cleared; the lobby's six buildings — the canteen,
// the bar, the armory, the briefing hall, the trophy hall, the war room; then the gatehouse by its gate)
// (2026-12-02, plan 144: the clinic on Main Street — its plot levelled and cleared, walked into, its solids — and the
// three ATMs on the pavement, by the Market, the Hotel and the clinic: every hash)
// (2026-12-02, plan 145: the depot west on Main — its plot and yard levelled, cleared, walked into, its solids)
// (2026-12-02, plan 145 vehicles: the depot's plot and yard cleared of the woods' edge — its trees were in the bays —:
// walk, trees, surfaces, solids)
// (2026-12-02, plan 146: the police station east of the clinic on Main — its plot and lot levelled, cleared of the
// town's yard trees, walked into, its solids, its fits: every hash)
// (2026-12-02, plan 147: the chop shop at the farm's back — its plot and yard levelled, its shed's solids — and the
// salvage track on from the farm lane to it: land, walk, surfaces, solids, things)
// (2026-12-02, plan 148: the builders' yard at Main Street's west end — its site office and sawmill sheds, cleared —
// and Builders' Row, the town's three plots behind the post office, levelled and cleared: every hash)
// (2026-12-02, plan 150 F4a: the bank's teller window against the Town hall's front — a street thing, solid: things,
// solids, walk)
// (2026-12-03, plan 157: every depot's yard and its mouth onto the street asphalt — surfaces; its office annex, props,
// fence, gate, pylon and the hatch's counter solid — solids)
const TODAY = {
  // (2026-11-26, plan 130: Pine Meadow's three home lots — their pads levelled, their trees cleared — every hash)
  land: "1146c57e",
  // (2026-11-01: the road closed's barricades and drift shut, as their solids)
  // (2026-11-20, plan 111: every building walked into — its inside walkable, through its door)
  // (2026-12-02: Church Street's mouth — Main's pavement and kerb no longer run across it; its corner lamp a metre west)
  walk: "aab6503f",
  // (2026-11-21, plan 113 review: a tree by a building grown no bigger than its crown keeps outside the wall — a
  // pine's boughs were through the church's nave; their trunks with them, in the solids)
  trees: "2b9545a3",
  surfaces: "31e1cf5c",
  // (2026-11-01: the false fronts flush with their faces, the road closed's barricades and drift
  // solid, the wooden poles their own what, the pitched roofs in steps under their slopes, the flat
  // roofs' snow, the streets' pavements and kerbs — the town's audit; then its details: the shops'
  // awnings, the post office's canopy, the hotel's marquee, its posts and blade sign, the civic and
  // church steps, the hall's columns, entablature and pediment, the townhouses' porches, railings,
  // dormers, chimneys and mailboxes, the lamps and street things on a pavement stood on it; the gas
  // station's and the other flat roofs' snow, the kerbs in three treads)
  // (2026-11-02: the roofs, the canopies, the mailboxes and the statue at their bare heights — their
  // snow the weather's, stood a little in: docs/plan/65, the user's call)
  // (2026-11-19, plan 110: every building but the HQ's, the blocks' and the skate hall's laid out by the kit —
  // building-styles.ts — its solids its layout's: the town re-dressed, its walking as it was)
  // (2026-11-20, plan 111: every building walked into — walls round it, its floor a slab at its sill, its door open;
  // a door's steps on down to the land where it falls away; the meetinghouse's tower a porch through to its nave)
  // (2026-12-02: Main's pavement and kerb cut at Church Street's mouth — they ran on across its road — grounds.ts
  // paveCut; the corner lamp off its road)
  solids: "5f60629a",
  // (2026-11-22, plan 116's check: the Strike Park's yard a walk from its gate — a way, its ground the yard's own)
  // (2026-12-02: the lamp at Church Street's corner, lamp:main:116r, a metre west — it stood on its road's edge)
  things: "7181db9c",
};

// the farm's open field south of the farmhouse: chunk (13, −8)
const HILL = { cx: 13, cz: -8 };
function hill(top: number): string {
  const n = CHUNK * 2 + 1;
  const a = new Int16Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const d = Math.hypot(i - (n - 1) / 2, j - (n - 1) / 2) / ((n - 1) / 2);
      a[j * n + i] = Math.round(Math.max(0, 1 - d) * top * 100);
    }
  return encodeHeights(a);
}
const MID = { x: HILL.cx * CHUNK + 16, z: HILL.cz * CHUNK + 16 };

const EDITS: GroundsEdits = {
  rev: 1,
  height: { [`${HILL.cx},${HILL.cz}`]: hill(4) },
  // a path painted across the next chunk east, row 10
  paint: {
    [`${HILL.cx + 1},${HILL.cz}`]: encodeBytes(
      Uint8Array.from({ length: CHUNK * CHUNK }, (_, i) => (Math.floor(i / CHUNK) === 10 ? 3 : 0)),
    ),
  },
  // the woods west of the HQ, chunk (−5, −4): every cell cleared but the first, planted a birch
  trees: {
    "-5,-4": encodeBytes(Uint8Array.from({ length: 100 }, (_, i) => (i === 0 ? TREE_MASK.birch : TREE_MASK.none))),
  },
  ways: {
    add: [
      {
        key: "god-1",
        kind: "road",
        name: "Pond Road",
        w: 7,
        pts: [
          [-150, -150],
          [-125, -135],
          [-100, -120],
        ],
        lamps: true,
      },
    ],
    remove: ["farm-lane"],
  },
  buildings: {
    add: [
      {
        key: "pine-house",
        kind: "house",
        name: "Pine House",
        x0: -140,
        z0: -100,
        x1: -128,
        z1: -90,
        floors: 2,
        face: "s",
        enter: true,
      },
    ],
    remove: ["books"],
  },
  things: {
    remove: ["lamp:clearing"],
    change: { "street:stop": { x: 426 } },
    add: [{ key: "god-lamp-1", kind: "lamp-town", x: -110, z: -110, ry: 0 }],
  },
};

test("no edits: the Grounds are today's, every chunk", () => {
  assert.deepEqual(groundsHash(TOWN), TODAY);
});

test("the edits laid: each changes what it says", () => {
  const was = { h: terrainAt(MID.x, MID.z), lamp: walkableCell(122, -252), v: editsVersion };
  const stopWas = groundsThings().find((t) => t.key === "street:stop");
  const dirty = applyEdits(EDITS);
  assert.ok(G.editsVersion > was.v, "laid: the version moves");
  // the hill: 4 m at its middle, on the land and underfoot
  assert.ok(Math.abs(terrainAt(MID.x, MID.z) - was.h - 4) < 0.01, "the hill's top");
  assert.ok(Math.abs(heightAt(MID.x, MID.z) - terrainAt(MID.x, MID.z)) < 0.01, "the chunk made again with it");
  // the path painted
  const px = (HILL.cx + 1) * CHUNK + 5;
  const pz = HILL.cz * CHUNK + 10;
  assert.equal(surfaceCellAt(px, pz), "path");
  assert.equal(groundSurfaceAt(px + 0.5, pz + 0.5), "path");
  // the trees: one birch left in the chunk, in its first cell
  const trees = treesIn(-5, -4);
  assert.equal(trees.length, 1);
  assert.equal(trees[0].kind, "birch");
  assert.equal(treeKey(trees[0]), "tree:-50,-40");
  // the road: there, asphalt, lamps along it, the trail gone
  assert.ok(WAYS.some((w) => w.key === "god-1"));
  assert.ok(!WAYS.some((w) => w.key === "farm-lane"));
  assert.equal(groundSurfaceAt(-125, -135), "asphalt");
  assert.ok(
    LAMPS.some((l) => l.key.startsWith("lamp:god-1:")),
    "lamps along the new road",
  );
  // the house: its plot a floor, its walls solid, its inside; the bookshop gone, and its solids
  assert.ok(BUILDINGS.some((b) => b.key === "pine-house"));
  assert.ok(!BUILDINGS.some((b) => b.key === "books"));
  assert.equal(groundSurfaceAt(-134, -95), "floor");
  assert.ok(INSIDES.some((i) => i.b.key === "pine-house"));
  assert.ok(
    groundSolidsIn(Math.floor(-134 / CHUNK), Math.floor(-95 / CHUNK)).some(
      (s) => s.what !== "tree_pine" && s.what !== "tree_birch" && s.what !== "tree_bare" && s.what !== "edge",
    ),
  );
  // the things: the clearing's lamp gone (its tile walked), the stop sign moved, a lamp put down
  assert.ok(!LAMPS.some((l) => l.key === "lamp:clearing"));
  assert.ok(!was.lamp && walkableCell(122, -252), "the lamp's tile walkable");
  assert.equal(groundsThings().find((t) => t.key === "street:stop")?.x, 426);
  assert.notEqual(stopWas?.x, 426);
  assert.ok(LAMPS.some((l) => l.key === "god-lamp-1" && l.kind === "town"));
  // only round what changed: not the whole world
  const all =
    Math.ceil((townBounds().x1 - townBounds().x0) / CHUNK) * Math.ceil((townBounds().z1 - townBounds().z0) / CHUNK);
  assert.ok(dirty.length > 0 && dirty.length < all / 4, `${dirty.length} of ${all} chunks`);
  for (const c of [
    [HILL.cx, HILL.cz],
    [HILL.cx + 1, HILL.cz],
    [-5, -4],
    [Math.floor(-125 / CHUNK), Math.floor(-135 / CHUNK)],
  ])
    assert.ok(
      dirty.some(([x, z]) => x === c[0] && z === c[1]),
      `chunk ${c} dirty`,
    );
  // the GPS's graph follows: the new road's on it
  routeOver(G);
  const places = G.WAYS.map((w) => w.key);
  assert.ok(places.includes("god-1"));
});

test("a small edit: only the chunks round it", () => {
  applyEdits(NO_EDITS);
  const dirty = applyEdits({ rev: 2, things: { remove: ["lamp:gate"] } });
  assert.ok(dirty.length >= 1 && dirty.length <= 4, `${dirty.length} chunks for one lamp`);
  assert.ok(dirty.some(([x, z]) => x === Math.floor(-36 / CHUNK) && z === Math.floor(-370 / CHUNK)));
});

test("whoever keeps what's made of the Grounds is told which chunks changed, and why", () => {
  applyEdits(NO_EDITS);
  const told: { cs: [number, number][]; why: string }[] = [];
  const off = G.onGroundsChanged((cs, why) => told.push({ cs, why }));
  const dirty = applyEdits({ rev: 3, things: { remove: ["lamp:gate"] } });
  assert.deepEqual(told, [{ cs: dirty, why: "edits" }]);
  if (G.KART_LAND) {
    G.setParkLayout("oval", false);
    assert.equal(told[1]?.why, "park");
    assert.ok(told[1].cs.length > 0);
    G.setParkLayout("eight", false);
  }
  off();
  applyEdits(NO_EDITS);
  assert.equal(told.length, G.KART_LAND ? 3 : 1, "not told once it's off");
});

test("what it says changed is all that did: what's kept is what's made from nothing", () => {
  applyEdits(NO_EDITS);
  groundsHash(TOWN); // (every chunk made, without the edits)
  applyEdits(EDITS);
  const kept = groundsHash(TOWN);
  forgetGrounds();
  assert.deepEqual(kept, groundsHash(TOWN));
  assert.notDeepEqual(kept, TODAY);
});

test("taken off again: today's Grounds", () => {
  applyEdits(EDITS);
  applyEdits(NO_EDITS);
  assert.deepEqual(groundsHash(TOWN), TODAY);
});
