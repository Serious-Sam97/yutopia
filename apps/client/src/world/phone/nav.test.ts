import assert from "node:assert/strict";
import { test } from "node:test";
import { type NavRect, navPlace } from "./nav";

// a 4×3 grid of 50 px icons, 10 px apart, under a header button at the top right and a Reminders card
const grid = (): NavRect[] => {
  const r: NavRect[] = [
    { x: 200, y: 0, w: 30, h: 30 }, // 0: the header's button
    { x: 0, y: 40, w: 230, h: 100 }, // 1: Reminders, full width
  ];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 4; col++) r.push({ x: col * 60, y: 150 + row * 60, w: 50, h: 50 });
  return r;
};
const icon = (row: number, col: number) => 2 + row * 4 + col;

test("a grid under a header: down from the header to the card, the card to the first row's nearest icon", () => {
  const g = grid();
  assert.equal(navPlace(g, 0, "down"), 1);
  // (the card is wide: the icon nearest its centre column)
  const fromCard = navPlace(g, 1, "down");
  assert.ok(fromCard >= icon(0, 0) && fromCard <= icon(0, 3));
  assert.equal(navPlace(g, icon(0, 1), "down"), icon(1, 1));
  assert.equal(navPlace(g, icon(1, 2), "up"), icon(0, 2));
  assert.equal(navPlace(g, icon(0, 2), "up"), 1);
});

test("left and right stay in the row; at its end, the next row's start (reading order)", () => {
  const g = grid();
  assert.equal(navPlace(g, icon(1, 0), "right"), icon(1, 1));
  assert.equal(navPlace(g, icon(1, 3), "right"), icon(2, 0));
  assert.equal(navPlace(g, icon(1, 0), "left"), icon(0, 3));
});

test("a list wraps: the last's ↓ is the first, the first's ↑ the last", () => {
  const list: NavRect[] = [0, 1, 2, 3].map((i) => ({ x: 0, y: i * 40, w: 200, h: 36 }));
  assert.equal(navPlace(list, 1, "down"), 2);
  assert.equal(navPlace(list, 3, "down"), 0);
  assert.equal(navPlace(list, 0, "up"), 3);
  // nothing beside: right is the next in order
  assert.equal(navPlace(list, 1, "right"), 2);
});

test("odd input: none, one, a cursor out of range", () => {
  assert.equal(navPlace([], 3, "down"), 0);
  assert.equal(navPlace([{ x: 0, y: 0, w: 1, h: 1 }], 0, "down"), 0);
  const list: NavRect[] = [0, 1].map((i) => ({ x: 0, y: i * 40, w: 200, h: 36 }));
  assert.equal(navPlace(list, 9, "up"), 0);
  assert.equal(navPlace(list, Number.NaN, "down"), 1);
});
