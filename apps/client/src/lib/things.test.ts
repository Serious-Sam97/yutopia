// Plan 140 — the second wheel's model: eight sectors from what's carried, worn and made; Q/E kept in range; Clothes on
// what's worn; empty and "soon" sectors dimmed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { entryAt, sectorLive, startIx, type ThingsInput, thingSectors } from "./things";

const base: ThingsInput = {
  counts: {},
  hand: null,
  outfits: [{ name: "Everyday" }, { name: "Party" }, { name: "Snow" }],
  outfit: 1,
  worn: { accessory: "beanie", eyewear: "none", outer: "parka" },
  has: { accessory: "beanie", eyewear: "none", outer: "parka" },
};

test("eight sectors, clockwise from the top, in the plan's order", () => {
  const s = thingSectors(base);
  assert.deepEqual(
    s.map((x) => x.key),
    ["clothes", "wear", "eat", "heal", "gear", "ride", "outdoors", "memories"],
  );
});

test("Clothes: one entry an outfit, the worn one marked, Q/E starting on it", () => {
  const c = thingSectors(base)[0];
  assert.deepEqual(
    c.entries.map((e) => [e.key, e.en, !!e.on]),
    [
      ["outfit:0", "Everyday", false],
      ["outfit:1", "Party", true],
      ["outfit:2", "Snow", false],
    ],
  );
  assert.equal(startIx(c), 1);
  // (while they're fetched: one entry, nothing to do)
  const loading = thingSectors({ ...base, outfits: null })[0];
  assert.equal(sectorLive(loading), false);
});

test("Wear: hat, glasses and coat — on when worn, off with nothing to put back when the outfit hasn't one", () => {
  const w = thingSectors({ ...base, worn: { ...base.worn, accessory: "none" } })[1];
  const by = Object.fromEntries(w.entries.map((e) => [e.key, e]));
  assert.equal(by["wear:accessory"].on, false);
  assert.ok(!by["wear:accessory"].off, "the outfit has a hat: it can go back on");
  assert.equal(by["wear:eyewear"].off, true, "no glasses in the outfit, none worn");
  assert.equal(by["wear:outer"].on, true);
});

test("Eat & drink: only what's carried and eaten, the cooked first, the raw said to make you sick", () => {
  const e = thingSectors({ ...base, counts: { meat: 2, milk: 1, meat_cooked: 1, apple: 3 } })[2];
  assert.deepEqual(
    e.entries.map((x) => x.key),
    ["eat:meat_cooked", "eat:milk", "eat:meat"],
  );
  assert.ok(e.entries[2].note, "raw meat: a word under it");
  assert.equal(sectorLive(thingSectors(base)[2]), false, "nothing carried: dimmed");
});

test("Heal, Gear, Ride: from the pack — first aid, the umbrella (in hand: on), each board; the new ones soon", () => {
  const s = thingSectors({ ...base, counts: { aid: 2, umbrella: 1, board_vert_fish: 1 }, hand: "umbrella" });
  assert.equal(s[3].entries[0].n, 2);
  assert.deepEqual(
    s[4].entries.map((e) => [e.key, !!e.on, !!e.soon]),
    [
      ["umbrella", true, false],
      ["soon:lantern", false, true],
      ["soon:binoculars", false, true],
    ],
  );
  assert.deepEqual(
    s[5].entries.map((e) => e.key),
    ["board:board_vert_fish", "soon:sled"],
  );
  // (outdoors and memories: all to come — shown, dimmed)
  assert.equal(sectorLive(s[6]), false);
  assert.equal(sectorLive(s[7]), false);
  assert.equal(s[6].entries.length, 3);
});

test("Q/E wraps round a sector either way", () => {
  const c = thingSectors(base)[0];
  assert.equal(entryAt(c, 3)?.key, "outfit:0");
  assert.equal(entryAt(c, -1)?.key, "outfit:2");
  assert.equal(entryAt(thingSectors(base)[2], 0), null);
});
