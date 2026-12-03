import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAvatar } from "./avatar.ts";
import { dutyLook, inUniform, LOOK_MAX, NPC_OFFICER_LOOK, OFFICER_UNIFORM } from "./uniform.ts";

// (plan 152 F5a) The uniform over a person's own look: their face, body, skin, hair and height kept, the uniform's
// clothes on, under 255 bytes (never exactly 255: colyseus-255), a look that isn't one left as it was.

const bytes = (s: string) => new TextEncoder().encode(s).length;
const FACE = Array.from({ length: 24 }, (_, i) => String((i % 19) - 9)).join(",");

test("dutyLook: their own face, body, skin, hair and height; the uniform's clothes", () => {
  const own = JSON.stringify({
    gender: "feminine",
    skin: "#7c4a2b",
    hair: "braids",
    hairColor: "#b5562f",
    top: "hoodie",
    topColor: "#e8a33d",
    bottom: "skirt",
    outer: "parka",
    extra: "backpack",
    face: FACE,
    weight: "4",
    height: "-3",
    beard: "none",
  });
  const s = dutyLook(own);
  const a = parseAvatar(s);
  for (const k of ["gender", "skin", "hair", "hairColor", "face", "weight", "height"] as const)
    assert.equal(a[k], parseAvatar(own)[k], k);
  for (const [k, v] of Object.entries(OFFICER_UNIFORM)) assert.equal(a[k as keyof typeof a], v, k);
  assert.ok(inUniform(s));
  assert.ok(!inUniform(own));
  assert.ok(bytes(s) <= LOOK_MAX, `${bytes(s)} bytes`);
});

test("dutyLook: a long face code still fits, the spare fields dropped first; never 255 bytes; not a look as it was", () => {
  const long = Array.from({ length: 55 }, (_, i) => String((i % 19) - 9)).join(",");
  const own = JSON.stringify({
    gender: "masculine",
    hair: "sidepart",
    hairColor: "#d9b26a",
    beard: "boxed",
    eyewear: "aviators",
    eyewearColor: "#5b3a26",
    gait: "heavy",
    stance: "goofy",
    face: long,
    weight: "-7",
    height: "8",
  });
  const s = dutyLook(own);
  const a = parseAvatar(s);
  assert.equal(a.face, long);
  assert.equal(a.beard, "boxed");
  assert.equal(a.height, "8");
  assert.equal(a.extra, "duty");
  assert.notEqual(bytes(s), 255);
  assert.equal(dutyLook("not json"), "not json");
  assert.equal(dutyLook("[1,2]"), "[1,2]");
  assert.equal(dutyLook(""), "");
});

test("the NPC officers' look: the uniform, packed, under 255 bytes", () => {
  const a = parseAvatar(NPC_OFFICER_LOOK);
  assert.equal(a.extra, "duty");
  assert.equal(a.outer, "vest");
  assert.equal(a.gender, "masculine");
  assert.ok(bytes(NPC_OFFICER_LOOK) <= LOOK_MAX);
});
