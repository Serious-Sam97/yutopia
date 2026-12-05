// Plan 163: the light's open-sky mask (light3d.ts openSky) — what's out under the sky on a world's floor: the lot's
// asphalt and concrete, and on the ground floor the land itself (no floor at all); a room's floor stays in, a tile
// a room's edge cuts in half too. Read in the map's own frame, a world's or its local view's alike.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { MapDef } from "@yutopia/shared";
import type { Structure } from "@yutopia/shared/structure";
import { Light3 } from "./light3d";

const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// floor 0 laid out on x −10…10, y −5…5: the lot on x −10…−5, the land on −5…0, a room from x 0.5 (its edge
// through the tile at x 0) — and floor 1, a room's storey over nothing
const st = (): Structure => ({
  version: 4,
  key: "t",
  name: "t",
  home: 0,
  spawn: [0, 0],
  floors: [
    { index: 0, name: "g", z: 0, grid: { x0: -10, y0: -5, w: 20, h: 10 } },
    { index: 1, name: "up", z: 3.2, grid: { x0: -10, y0: -5, w: 20, h: 10 } },
  ],
  slabs: [
    { id: "lot", floor: 0, z: 0, top: "a", outline: box(-10, -5, -5, 5), holes: [] },
    { id: "room", floor: 0, z: 0, top: ".", outline: box(0.5, -5, 10, 5), holes: [] },
    { id: "up", floor: 1, z: 3.2, top: ".", outline: box(0.5, -5, 10, 5), holes: [] },
  ],
  walls: [],
  rooms: [],
});

const mapOf = (s: Structure, floor: number, world: boolean): MapDef =>
  ({ key: "t", name: "t", width: 20, height: 10, ox: -10, oy: -5, world, floor, st: s }) as unknown as MapDef;

const maskOf = (m: MapDef) => {
  const l = new Light3();
  (l as unknown as { openSky(m: MapDef): void }).openSky(m);
  const img = (l as unknown as { sky: { image: { data: Uint8Array; width: number } } }).sky.image;
  // a world tile's (x, y): open?
  return (x: number, y: number) => img.data[((y + 5) * img.width + (x + 10)) * 4] > 0;
};

for (const world of [true, false])
  test(`the ground floor's land and lot are under the sky, its rooms aren't (${world ? "world" : "local"} map)`, () => {
    const open = maskOf(mapOf(st(), 0, world));
    assert.ok(open(-8, 0), "the lot");
    assert.ok(open(-3, 0), "the land, no floor at all");
    assert.ok(open(-1, 4), "the land by the room");
    assert.ok(!open(0, 0), "a tile the room's edge cuts in half: in");
    assert.ok(!open(5, 0), "the room");
  });

test("a storey's floor without a slab isn't the land: in", () => {
  const open = maskOf(mapOf(st(), 1, true));
  assert.ok(!open(-3, 0));
  assert.ok(!open(5, 0));
});
