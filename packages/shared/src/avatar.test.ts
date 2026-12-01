import assert from "node:assert/strict";
import { test } from "node:test";
import { AVATAR_OPTIONS, avatarFromSeed, DEFAULT_AVATAR, parseAvatar } from "./avatar.ts";

test("looks: new slots default, old glasses and walkmans move to their own slots", () => {
  const plain = parseAvatar({ hair: "curly" });
  assert.equal(plain.shoes, "sneakers");
  assert.equal(plain.eyewear, "none");
  assert.equal(plain.extra, "none");
  // saved before eyewear / extra had slots
  const glasses = parseAvatar({ ...DEFAULT_AVATAR, accessory: "glasses", accessoryColor: "#3d4a5c" });
  assert.equal(glasses.accessory, "none");
  assert.equal(glasses.eyewear, "glasses");
  assert.equal(glasses.eyewearColor, "#3d4a5c");
  const walkman = parseAvatar(JSON.stringify({ accessory: "walkman", accessoryColor: "#e8a33d" }));
  assert.equal(walkman.accessory, "none");
  assert.equal(walkman.extra, "walkman");
  // a look that already chose its eyewear keeps it
  const both = parseAvatar({ accessory: "glasses", eyewear: "sunglasses" });
  assert.equal(both.eyewear, "sunglasses");
  // bad values fall back
  assert.equal(parseAvatar({ shoesColor: "brown", shoes: "<boots>" }).shoesColor, DEFAULT_AVATAR.shoesColor);
  assert.equal(parseAvatar({ shoes: "<boots>" }).shoes, "sneakers");
});

test("seeded looks use every slot and stay the same for the same seed", () => {
  const a = avatarFromSeed(42);
  assert.deepEqual(a, avatarFromSeed(42));
  for (const k of ["shoes", "eyewear", "extra", "accessory", "top", "bottom", "hair"] as const)
    assert.ok((AVATAR_OPTIONS[k] as readonly string[]).includes(a[k]), `${k}: ${a[k]}`);
});

test("one style: City-pop looks (old tokens, old tabs) come out Ligne claire", () => {
  assert.deepEqual(AVATAR_OPTIONS.style, ["ligne"]);
  assert.equal(DEFAULT_AVATAR.style, "ligne");
  assert.equal(parseAvatar({ style: "citypop", hair: "bob" }).style, "ligne");
  assert.equal(parseAvatar({ style: "citypop", hair: "bob" }).hair, "bob");
  assert.equal(parseAvatar({}).style, "ligne");
  // bots keep the rest of the look they had before City-pop went (pinned seed)
  const bot = avatarFromSeed(7);
  assert.equal(bot.style, "ligne");
  assert.deepEqual(
    { hair: bot.hair, top: bot.top, gender: bot.gender, eyewear: bot.eyewear, shoes: bot.shoes },
    { hair: "curly", top: "dress", gender: "feminine", eyewear: "none", shoes: "sneakers" },
  );
});

test("facial hair: its own slot, none for looks saved before it; bots keep their looks", () => {
  assert.deepEqual(AVATAR_OPTIONS.beard.slice(0, 5), ["none", "stubble", "mustache", "goatee", "full"]);
  assert.equal(parseAvatar({ hair: "crew" }).beard, "none");
  assert.equal(parseAvatar({ beard: "goatee", hair: "crew" }).beard, "goatee");
  assert.equal(parseAvatar({ beard: "<b>" }).beard, "none");
  for (const h of ["crew", "slick", "spiky"]) assert.ok((AVATAR_OPTIONS.hair as readonly string[]).includes(h));
  // every bot: a beard only on a masculine figure, and the hair drawn from the styles bots always had
  for (let s = 1; s <= 200; s++) {
    const a = avatarFromSeed(s);
    if (a.gender !== "masculine") assert.equal(a.beard, "none");
    assert.ok(!["crew", "slick", "spiky"].includes(a.hair));
  }
});

test("the wardrobe's second set (docs/plan/60): bots keep what they wore, only gain", () => {
  // (each bot's slots as they were drawn before the second set: the first draws, unchanged)
  const before = { 7: { top: "dress", bottom: avatarFromSeed(7).bottom } };
  assert.equal(avatarFromSeed(7).top, before[7].top);
  for (let s = 1; s <= 300; s++) {
    const a = avatarFromSeed(s);
    for (const k of ["top", "bottom", "shoes"] as const)
      assert.ok(
        (AVATAR_OPTIONS[k] as readonly string[]).slice(0, k === "top" ? 11 : k === "bottom" ? 7 : 5).includes(a[k]),
        `${s} ${k} ${a[k]}`,
      );
  }
  // a saved look from before it: no layer, no pattern
  const old = parseAvatar({ top: "tee", topColor: "#b5562f" });
  assert.equal(old.outer, "none");
  assert.equal(old.topPattern, "none");
  assert.equal(parseAvatar({ outer: "parka", outerColor: "#112233", topColor2: "#abcdef" }).outerColor, "#112233");
  assert.equal(parseAvatar({ topColor2: "nope" }).topColor2, "#2a2420");
});

test("plan 138: weight and height parse clamped, '' is their own; outfits keep to their slots", async () => {
  const { heightScale, weightOf, bodyOfWeight, outfitOf, wearOutfit, parseOutfits, MAX_OUTFITS } = await import(
    "./avatar.ts"
  );
  assert.equal(parseAvatar({}).weight, "");
  assert.equal(parseAvatar({ weight: "-7", height: "3" }).weight, "-7");
  assert.equal(parseAvatar({ height: "40" }).height, "8");
  assert.equal(parseAvatar({ height: "-40" }).height, "-8");
  assert.equal(parseAvatar({ weight: "abc" }).weight, "");
  assert.equal(heightScale(parseAvatar({ height: "8" })), 1.08);
  assert.equal(heightScale(parseAvatar({})), 1);
  assert.equal(weightOf({ body: "slim", weight: "" }), -1);
  assert.equal(weightOf({ body: "slim", weight: "5" }), 0.5);
  assert.equal(bodyOfWeight(-0.8), "slim");
  assert.equal(bodyOfWeight(0.1), "regular");
  const a = parseAvatar({ top: "hoodie", hair: "afro" });
  const o = outfitOf(a, "Dia a dia");
  assert.equal(o.look.top, "hoodie");
  assert.equal((o.look as Record<string, string>).hair, undefined);
  const b = wearOutfit(parseAvatar({ hair: "bun" }), o);
  assert.equal(b.top, "hoodie");
  assert.equal(b.hair, "bun");
  const many = Array.from({ length: 8 }, (_, i) => ({
    name: `o${i}`,
    look: { top: "tee", skin: "#000000", topColor: "red" },
  }));
  const p = parseOutfits(many, a);
  assert.equal(p.length, MAX_OUTFITS);
  assert.equal((p[0].look as Record<string, string>).skin, undefined);
  assert.equal(p[0].look.topColor, undefined);
  assert.equal(parseOutfits(null, a, "Everyday")[0].look.top, "hoodie");
});
