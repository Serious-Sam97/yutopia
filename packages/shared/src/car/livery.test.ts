import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  FLEET_STYLES,
  fleetLivery,
  LIVERY_STYLES,
  type Livery,
  liveryItems,
  liveryWords,
  liveryZones,
  READY_LIVERIES,
  validLivery,
  type ZoneInfo,
  zoneBase,
} from "./livery.ts";
import { lookFor, validLook } from "./look.ts";

const url = new URL("../../../../apps/client/public/life/cars/manifest.json", import.meta.url);
const man = JSON.parse(readFileSync(url, "utf8")) as {
  cars: Record<string, { kind: string; zones?: Record<string, ZoneInfo> }>;
  far: Record<string, { zones?: Record<string, ZoneInfo> }>;
};
const all: Livery[] = [
  ...READY_LIVERIES.map((r) => r.livery),
  ...FLEET_STYLES.map((s) => fleetLivery(s) as Livery),
  {
    style: "company",
    c1: 0x224466,
    c2: 0xffffff,
    ink: 0x224466,
    emblem: "deer",
    text: "Pinewood Haulage",
    sub: "Since 1984",
  },
  { style: "band", c1: 0x224466, c2: 0xffffff, ink: 0xffffff, emblem: "letter", text: "Mo's" },
  { style: "swoosh", c1: 0x224466, c2: 0xffffff, ink: 0x224466, text: "Fresh Bread" },
];

test("every model has its zones, on every level: a car's sides, a van's cargo side, the box truck's box and cab", () => {
  for (const [v, e] of Object.entries(man.cars)) {
    if (["snowmobile", "snowcat", "ploughtruck", "tractor", "toboggan", "forklift"].includes(v)) continue;
    assert.ok(Object.keys(e.zones ?? {}).length > 0, `${v} has zones`);
    for (const [z, d] of Object.entries(e.zones ?? {})) {
      assert.ok(d.w > 0.3 && d.h > 0.08, `${v} ${z} sized ${d.w} × ${d.h}`);
      if (/_[lr]$/.test(z)) assert.equal(d.nose, z.slice(-1), `${v} ${z}: its nose on its own side`);
    }
  }
  for (const b of ["saloon", "van", "pickup"])
    assert.ok(Object.keys(man.far[b]?.zones ?? {}).length > 0, `${b}'s far has zones`);
  assert.deepEqual(
    Object.keys(man.cars.boxtruck.zones ?? {})
      .map(zoneBase)
      .sort(),
    ["back", "box", "box", "cab", "cab"],
  );
  assert.ok(man.cars["van-panel"].zones?.panel_l, "a panel van's cargo side");
  assert.ok(
    man.cars["van-camper"].zones?.side_l && !man.cars["van-camper"].zones?.panel_l,
    "F4a: a camper's band under its windows",
  );
});

test("the fleets wear theirs: the depot's on its box, its cargo side, its cab; the police's and the taxi's", () => {
  const depot = fleetLivery("depot") as Livery;
  const zs = (v: string) => liveryZones(depot, Object.keys(man.cars[v].zones ?? {}));
  assert.deepEqual(
    zs("boxtruck").map(zoneBase).sort(),
    ["back", "box", "box", "cab", "cab"],
    "F3a: the box and the cab's doors",
  );
  assert.deepEqual(zs("lorry").map(zoneBase), ["cab", "cab"]);
  assert.ok(zs("lorry-trailer").includes("box_l"));
  assert.ok(zs("van-panel").includes("panel_l") && !zs("van-panel").includes("side_l"));
  assert.ok(zs("van-minibus").includes("side_l"), "F4a: under its windows");
  assert.ok(
    liveryZones(fleetLivery("taxi") as Livery, Object.keys(man.cars["saloon-base"].zones ?? {})).includes("flank_l"),
  );
  assert.equal(fleetLivery("rental"), null);
  // (by role, whatever was chosen; a chosen one kept on a car of no fleet)
  assert.equal(lookFor("depot-3", "van", { role: "depot" }).livery?.style, "depot");
  assert.equal(lookFor("x", "sedan", { role: "police" }).livery?.style, "police");
  const mine = {
    variant: "saloon-base",
    colour: 0x22385e,
    extras: [],
    wheels: "steel",
    livery: READY_LIVERIES[0].livery,
  };
  assert.equal(lookFor("own-1", "sedan", { look: mine }).livery?.style, "stripes");
  assert.equal(lookFor("own-1", "sedan", { look: mine, role: "taxi" }).livery?.style, "taxi");
});

test("laid out in metres, never stretched: the same emblem on a 5 m box and a 10 m trailer; all on the zone", () => {
  const depot = fleetLivery("depot") as Livery;
  const r = (v: string) => {
    const z = man.cars[v].zones?.box_l as ZoneInfo;
    const e = liveryItems(depot, "box_l", z, false).find((i) => i.k === "emblem");
    return e && e.k === "emblem" ? e.r : 0;
  };
  assert.ok(
    r("boxtruck") > 0.3 && Math.abs(r("boxtruck") - r("lorry-trailer")) < 0.06,
    `${r("boxtruck")} vs ${r("lorry-trailer")}`,
  );
  // (a car's door gets a smaller one than a box: by its height, in metres)
  const car = liveryItems(depot, "side_l", man.cars["saloon-base"].zones?.side_l as ZoneInfo, false).find(
    (i) => i.k === "emblem",
  );
  assert.ok(car && car.k === "emblem" && car.r < r("boxtruck"));
  for (const [v, e] of Object.entries(man.cars))
    for (const l of all)
      for (const zn of liveryZones(l, Object.keys(e.zones ?? {}))) {
        const z = e.zones?.[zn];
        for (const it of liveryItems(l, zn, z, true, e.kind)) {
          const x = it.k === "swoosh" ? it.x0 : it.x;
          const y = it.k === "swoosh" ? it.y0 : it.y;
          assert.ok(
            x >= -0.01 && x <= z.w + 0.01 && y >= -0.01 && y <= z.h + 0.01,
            `${v} ${zn} ${l.style} ${it.k} at ${x}, ${y}`,
          );
          if (it.k === "text") assert.ok(it.size > 0.02 && it.maxW > 0, `${v} ${zn} ${l.style} "${it.s}" readable`);
        }
      }
});

test("a side whose nose is on its right: turned round — the swoosh still rises to the back, the words read on", () => {
  const depot = fleetLivery("depot") as Livery;
  const z = { w: 5, h: 2.2, nose: "l" };
  const l = liveryItems(depot, "box_l", z, false);
  const r = liveryItems(depot, "box_r", { ...z, nose: "r" }, false);
  const sl = l.find((i) => i.k === "swoosh");
  const sr = r.find((i) => i.k === "swoosh");
  assert.ok(sl?.k === "swoosh" && sr?.k === "swoosh" && sl.y1 > sl.y0 && sl.x1 > sl.x0 && sr.x1 < sr.x0);
  const tl = l.find((i) => i.k === "text");
  const tr = r.find((i) => i.k === "text");
  assert.ok(
    tl?.k === "text" && tr?.k === "text" && tl.align === "l" && tr.align === "r" && Math.abs(tr.x - (5 - tl.x)) < 1e-9,
  );
});

test("what a player may wear: a player's style, colours, an emblem of the set, words allowed", () => {
  for (const r of READY_LIVERIES) assert.deepEqual(validLivery(r.livery), r.livery, r.id);
  for (const s of LIVERY_STYLES) assert.ok(validLivery({ style: s, c1: 0, c2: 0xffffff, ink: 0 }), s);
  for (const s of FLEET_STYLES)
    assert.equal(validLivery({ style: s, c1: 0, c2: 0, ink: 0 }), null, `${s}: a fleet's, no one's`);
  assert.equal(validLivery({ style: "band", c1: -1, c2: 0, ink: 0 }), null);
  assert.equal(validLivery({ style: "band", c1: 0, c2: 0, ink: 0, emblem: "skull" }), null);
  assert.equal(validLivery({ style: "band", c1: 0, c2: 0, ink: 0, text: "x".repeat(30) }), null, "too long");
  assert.equal(validLivery({ style: "band", c1: 0, c2: 0, ink: 0, text: "Merda Lda" }), null, "a word not allowed");
  assert.equal(validLivery({ style: "band", c1: 0, c2: 0, ink: 0, text: "F.U.C.K" }), null, "nor spelt out");
  assert.equal(validLivery({ style: "band", c1: 0, c2: 0, ink: 0, text: "<b>hi</b>" }), null, "only what's painted");
  assert.equal(validLivery({ style: "rally", c1: 0, c2: 0, ink: 0, text: "seven" }), null, "a rally car's number");
  assert.deepEqual(
    validLivery({ style: "company", c1: 1, c2: 2, ink: 3, text: "Padaria Açores", sub: "Pão · Bolos" }),
    {
      style: "company",
      c1: 1,
      c2: 2,
      ink: 3,
      text: "Padaria Açores",
      sub: "Pão · Bolos",
    },
  );
  assert.equal(liveryWords("  Pinewood   Haulage ", 18), "Pinewood Haulage");
  // (a look carries it, checked)
  const look = { variant: "saloon-base", colour: 0x22385e, extras: [], wheels: "steel" };
  assert.ok(validLook("sedan", { ...look, livery: READY_LIVERIES[2].livery })?.livery);
  assert.equal(validLook("sedan", { ...look, livery: { style: "police", c1: 0, c2: 0, ink: 0 } }), null);
});
