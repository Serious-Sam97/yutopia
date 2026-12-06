import assert from "node:assert/strict";
import test from "node:test";
import * as S from "@yutopia/shared/cases";
import {
  AGENCY_ROOMS,
  agencyLets,
  CHIME_R,
  CLUE_REACH,
  type ClueAt,
  CREATURE_STATES,
  caseProgress,
  chimeEvery,
  chimeNear,
  clipFallback,
  clueShown,
  creatureClip,
  creatureLook,
  creatureState,
  creatureTone,
  FREE_R,
  inFrame,
  isKitItem,
  KIT_ITEMS,
  lookAt,
  omenAt,
  RHYME_R,
  tapeRing,
  WAR_ROOM,
  WEAK_OF,
  wayTo,
} from "./case-math";

test("the copies agree with shared cases.ts", () => {
  assert.deepEqual(CLUE_REACH, S.CLUE_REACH);
  assert.equal(CHIME_R, S.CHIME_R);
  assert.deepEqual([...KIT_ITEMS], [...S.KIT_ITEMS]);
  assert.deepEqual([...CREATURE_STATES], [...S.CREATURE_STATES]);
  assert.equal(WAR_ROOM, S.WAR_ROOM);
  assert.deepEqual([...AGENCY_ROOMS], [...S.AGENCY_ROOMS]);
  assert.equal(RHYME_R, S.CASE.rhymeR);
  assert.equal(FREE_R, S.CASE.freeR);
  for (const k of S.CREATURE_KINDS) assert.equal(WEAK_OF[k], S.CREATURES[k].weak);
  assert.ok(isKitItem("magnifier") && isKitItem("printkit") && !isKitItem("axe"));
  const rooms = [
    { key: "lobby", kind: "open" },
    { key: "war-room", kind: "private" },
    { key: "tracking", kind: "open" },
    { key: "office-7", kind: "private", ownerId: 7 },
    { key: "booth-1", kind: "booth", ownerId: 3 },
    { key: "lounge", kind: "open", ownerId: null },
  ];
  const people = [
    { uid: 1, admin: false, jobs: "" },
    { uid: 1, admin: false, jobs: "transport,detective" },
    { uid: 7, admin: false, jobs: "" },
    { uid: 2, admin: true, jobs: "" },
    { uid: 3, admin: false, jobs: "builder" },
  ];
  for (const a of rooms)
    for (const w of people) assert.equal(agencyLets(a, w), S.agencyLets(a, w), `${a.key} ${w.uid}`);
});

const clue = (id: string, x: number, y: number, tool: ClueAt["tool"], found = false): ClueAt => ({
  id,
  x,
  y,
  z: 0,
  level: 0,
  tool,
  found,
});

test("the chime: the nearest unfound within its reach, quicker as I near it", () => {
  const cs = [
    clue("a", 3, 0, "eye"),
    clue("b", 1, 0, "magnifier", true),
    clue("c", 2, 0, "uv"),
    clue("d", 9, 0, "eye"),
  ];
  assert.deepEqual(chimeNear(cs, { x: 0, y: 0, level: 0 }, false), { id: "a", d: 3 });
  // (UV's only chime with the UV on)
  assert.deepEqual(chimeNear(cs, { x: 0, y: 0, level: 0 }, true), { id: "c", d: 2 });
  assert.equal(chimeNear(cs, { x: 0, y: 0, level: 1 }, true), null);
  assert.equal(chimeNear([clue("d", 9, 0, "eye")], { x: 0, y: 0, level: 0 }, false), null);
  assert.ok(chimeEvery(0.3) < chimeEvery(2) && chimeEvery(2) < chimeEvery(CHIME_R));
  assert.ok(chimeEvery(99) === chimeEvery(CHIME_R));
});

test("looking: the right thing in hand, the UV lit and faced", () => {
  const me = { x: 0, y: 0, level: 0 };
  const bare = { held: "", torch: false, uv: false, yaw: 0 };
  assert.deepEqual(lookAt([clue("a", 2, 0, "eye")], me, bare), { id: "a", ok: true });
  assert.equal(lookAt([clue("a", 2.5, 0, "eye")], me, bare), null);
  assert.deepEqual(lookAt([clue("m", 1, 0, "magnifier")], me, bare), { id: "m", ok: false, need: "magnifier" });
  assert.deepEqual(lookAt([clue("m", 1, 0, "magnifier")], me, { ...bare, held: "magnifier" }), { id: "m", ok: true });
  assert.deepEqual(lookAt([clue("p", 1, 0, "printkit")], me, { ...bare, held: "magnifier" }), {
    id: "p",
    ok: false,
    need: "printkit",
  });
  // the UV's: nothing to the eye; lit, on, faced: found
  const uv = clue("u", 5, 0, "uv");
  assert.equal(lookAt([uv], me, bare), null);
  assert.deepEqual(lookAt([uv], me, { held: "", torch: true, uv: true, yaw: 0 }), { id: "u", ok: true });
  assert.equal(lookAt([uv], me, { held: "", torch: true, uv: true, yaw: Math.PI }), null);
  assert.equal(lookAt([uv], me, { held: "", torch: true, uv: false, yaw: 0 }), null);
  // (found ones are done; the nearest first)
  assert.deepEqual(lookAt([clue("a", 2, 0, "eye", true), clue("b", 1.5, 0, "eye"), clue("c", 1, 0, "eye")], me, bare), {
    id: "c",
    ok: true,
  });
  // drawn: found — a marker; near — a glint; UV — only in its beam
  assert.equal(clueShown(clue("a", 2, 0, "eye", true), me, bare), "marker");
  // (plan 172 phase 1: what's in the view unfound has caught my eye — the server's noticing; it glints)
  assert.equal(clueShown(clue("a", 4, 0, "eye"), me, bare), "glint");
  assert.equal(clueShown(clue("a", -2, 0, "eye"), me, bare), "glint");
  assert.equal(clueShown(clue("a", 20, 0, "eye"), me, bare), null);
  assert.equal(clueShown(uv, me, bare), null);
  assert.equal(clueShown(uv, me, { held: "", torch: true, uv: true, yaw: 0 }), "uv");
});

test("the tape rings the scene at its reach", () => {
  const ring = tapeRing({ x: 10, y: -5, r: 14 });
  assert.ok(ring.length >= 8);
  for (const p of ring) assert.ok(Math.abs(Math.hypot(p.x - 10, p.y + 5) - 14) < 0.02);
  assert.equal(tapeRing({ x: 0, y: 0, r: 1 }).length, 8);
});

test("creatures: shrouded by its sh to its case's, a shadow to the rest; its clips", () => {
  assert.deepEqual(creatureLook(100, true), { dark: 1, shadow: false });
  assert.deepEqual(creatureLook(0, true), { dark: 0, shadow: false });
  assert.deepEqual(creatureLook(0, false), { dark: 1, shadow: true });
  assert.equal(creatureState(2), "strike");
  assert.equal(creatureState(99), "lurk");
  assert.equal(creatureClip("gone", true), "die");
  assert.equal(creatureClip("lurk", false), "idle");
  assert.equal(creatureClip("lurk", true), "move");
  assert.equal(creatureClip("stalk", false), "move");
  assert.equal(creatureClip("recoil", true), "recoil");
  // (plan 155) the tell plays the blow; stilled, flinching, out of its lair their own
  assert.equal(creatureClip("windup", false), "strike");
  assert.equal(creatureClip("stilled", false), "stilled");
  assert.equal(creatureClip("flee", false), "move");
  // never pitch black to its own detective; a rim of its weakness's colour only while it burns
  assert.ok(creatureTone(100, true, false).keep >= 0.45);
  assert.equal(creatureTone(100, true, false).rim, 0);
  assert.ok(creatureTone(10, true, true).rim > 0.9);
  assert.deepEqual(creatureTone(50, false, true), { keep: 0, rim: 0 });
});

test("(plan 155) omens only near the scene at night, now and then; the way to a place", () => {
  let n = 0;
  for (let s = 0; s < 2000; s++) if (omenAt("case-1", s, true, 10)) n++;
  assert.ok(n > 40 && n < 250, `now and then (${n})`);
  assert.equal(omenAt("case-1", 5, false, 10), null);
  for (let s = 0; s < 200; s++) assert.equal(omenAt("case-1", s, true, 90), null);
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 0, y: -50 }, false), "50 m north");
  assert.equal(wayTo({ x: 0, y: 0 }, { x: 30, y: 30 }, true), "42 m a sudeste");
});

test("the frame and the progress", () => {
  assert.ok(inFrame({ x: 400, y: 300 }, 800, 600));
  assert.ok(!inFrame({ x: 5, y: 300 }, 800, 600));
  assert.ok(!inFrame({ x: -9999, y: -9999 }, 800, 600));
  const v = {
    clues: [{ found: true }, { found: false }],
    people: [{ says: [{ a: "x", judged: { v: "truth" } }, {}] }],
    questions: [{ answered: "a" }, {}],
  };
  assert.equal(caseProgress(v), 0.5);
});

test("plan 172 phase 18: the tell and the dash have clips of their own, falling back to the blow", () => {
  assert.equal(creatureClip("crouch", false), "crouch");
  assert.equal(creatureClip("lunge", true), "lunge");
  assert.equal(clipFallback.crouch, "strike");
  assert.equal(clipFallback.lunge, "strike");
});
