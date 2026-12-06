// Modular avatar: shape choices + colors. Stored in Laravel (yutopia_avatars) and
// drawn procedurally by the client, so new options are code, not art files.

export const AVATAR_OPTIONS = {
  // how the person is drawn: Ligne claire (one even line, flat colour) — the
  // only style since City-pop was retired (docs/plan/22-people-3d.md, P0)
  style: ["ligne"],
  // the man or the woman (the neutral figure retired 2026-11-27: those saved as it are the man)
  gender: ["feminine", "masculine"],
  body: ["regular", "broad", "slim"],
  hair: [
    "short",
    "long",
    "curly",
    "bun",
    "afro",
    "bob",
    "mohawk",
    "bald",
    "ponytail",
    "buzz",
    "crew",
    "slick",
    "spiky",
    // (the wardrobe's second set: docs/plan/60)
    "braids",
    "pixie",
    "wavy",
    "curtain",
    "locs",
    "topknot",
    "undercut",
    "fade",
    "pigtails",
    "highpony",
    "cornrows",
    "swept",
    // (plan 132: groomed on the new body)
    "waist",
    "sidepart",
    "quiff",
    "messybun",
    "manbun",
    "halfup",
    "crown",
    "twists",
  ],
  // facial hair (in the hair's colour): a shadow of stubble, a moustache, a goatee, a full beard
  beard: ["none", "stubble", "mustache", "goatee", "full", "chinstrap", "muttonchops", "boxed"],
  top: [
    "tee",
    "hoodie",
    "shirt",
    "jacket",
    "sweater",
    "dress",
    "polo",
    "turtleneck",
    "blazer",
    "cardigan",
    "tank",
    "longtee",
    "henley",
    "sweatshirt",
    "flannel",
    "crop",
    "fleece",
    "puffer",
    "shirttie",
  ],
  // a layer over the top (docs/plan/60)
  outer: ["none", "parka", "coat", "puffer", "denim", "raincoat", "vest", "sportcoat"],
  bottom: [
    "jeans",
    "trousers",
    "shorts",
    "skirt",
    "cargo",
    "longskirt",
    "joggers",
    "chinos",
    "wide",
    "leggings",
    "overalls",
    "pleated",
    "snowpants",
    "suit",
  ],
  // a garment's pattern, over its colour in its second one ("trim": the second colour on its trims)
  pattern: ["none", "plaid", "stripes", "check", "dots", "tweed", "trim"],
  // on the head
  accessory: [
    "none",
    "headphones",
    "cap",
    "beanie",
    "beret",
    "bucket",
    "bandana",
    "headband",
    "earmuffs",
    "pompom",
    "trapper",
    "flatcap",
    "visor",
    "hairclip",
    // (plan 171 phase 0: the builders' — Rui's, the crew's, anyone's on duty at a site)
    "hardhat",
  ],
  eyewear: ["none", "glasses", "round", "sunglasses", "aviators", "cateye", "halfrim", "goggles"],
  // one more thing: round the neck, on the ears, the wrist, the back…
  extra: [
    "none",
    "walkman",
    "scarf",
    "earrings",
    "necklace",
    "backpack",
    "watch",
    "crossbody",
    "mittens",
    "bracelets",
    "tie",
    "lanyard",
    "tote",
    "fannypack",
    "satchel",
  ],
  shoes: [
    "sneakers",
    "hightops",
    "boots",
    "loafers",
    "sandals",
    "snowboots",
    "runners",
    "chelsea",
    "flats",
    "slipons",
    "laceboots",
  ],
  // how you walk (docs/plan/58-the-animation.md, decision 6): yours to choose; the folk have their
  // own too (brisk, tired, old — not offered here)
  gait: ["calm", "bouncy", "heavy"],
  // which foot goes forward on a board (docs/plan/103-the-skate.md F12a): the left (regular) or the right (goofy)
  stance: ["regular", "goofy"],
} as const;

export const SKIN_TONES = ["#f3d2b3", "#e4b48e", "#c68a5e", "#a8693f", "#7c4a2b", "#4f2e1c"];
export const HAIR_COLORS = ["#1c1410", "#3b2a20", "#6b4128", "#a8692f", "#d9b26a", "#e8e0d0", "#b5562f", "#6e7b3a"];
// Yondra's palette first: rust, olive, amber, cream, walnut, slate…
export const CLOTH_COLORS = [
  "#b5562f",
  "#6e7b3a",
  "#e8a33d",
  "#efe4cc",
  "#5b3a26",
  "#3d4a5c",
  "#2a2420",
  "#8a3b2e",
  "#c9b28a",
  "#4f6b5a",
  "#7a5c8a",
  "#d97a4a",
];

export interface AvatarLayers {
  body: string;
  skin: string;
  hair: string;
  hairColor: string;
  top: string;
  topColor: string;
  bottom: string;
  bottomColor: string;
  accessory: string;
  accessoryColor: string;
  style: string;
  gender: string;
  eyewear: string;
  eyewearColor: string;
  extra: string;
  extraColor: string;
  shoes: string;
  shoesColor: string;
  beard: string;
  /** how they walk (plan 58, 4e): calm, bouncy, heavy; the folk's brisk, tired, old */
  gait: string;
  /** on a board, the foot forward (plan 103): regular (the left) or goofy */
  stance: string;
  /** a layer over the top, its colour (docs/plan/60) */
  outer: string;
  outerColor: string;
  /** each garment's pattern (AVATAR_OPTIONS.pattern) and its second colour; the shoes' second (the sole) */
  topPattern: string;
  topColor2: string;
  bottomPattern: string;
  bottomColor2: string;
  outerPattern: string;
  outerColor2: string;
  shoesColor2: string;
  /** (plan 131) the face and age on the new body: "" — from their name's seed; else 24 whole numbers −9…9,
   *  ×0.15 each — the 22 face axes (life-people.ts FACE_AXES' order), then age (0…9 ÷ 9) and firmness */
  face: string;
  /** (plan 138 F5) the build as one slider, −10 (slim) … 10 (broad): the slim/broad morphs' weights; `body` follows it
   *  (slim under −3, broad over 3) for what reads the three builds */
  weight: string;
  /** (plan 138 F5c) height, −8 … 8 (% off their body's own): the whole person scaled from the feet */
  height: string;
}

// (the wardrobe's second set's slots, as no one had chosen them: docs/plan/60)
const WARDROBE_DEFAULTS = {
  outer: "none",
  outerColor: "#4f6b5a",
  topPattern: "none",
  topColor2: "#2a2420",
  bottomPattern: "none",
  bottomColor2: "#2a2420",
  outerPattern: "none",
  outerColor2: "#2a2420",
  shoesColor2: "#f4efe6",
  // (plan 131: from their name's seed)
  face: "",
  // (plan 138: as their `body` has it — weightOf — and their body's own height)
  weight: "",
  height: "",
};

export const DEFAULT_AVATAR: AvatarLayers = {
  body: "regular",
  skin: "#c68a5e",
  hair: "short",
  hairColor: "#3b2a20",
  top: "tee",
  topColor: "#b5562f",
  bottom: "jeans",
  bottomColor: "#3d4a5c",
  accessory: "none",
  accessoryColor: "#e8a33d",
  style: "ligne",
  gender: "masculine",
  eyewear: "none",
  eyewearColor: "#2a2420",
  extra: "none",
  extraColor: "#e8a33d",
  shoes: "sneakers",
  shoesColor: "#efe4cc",
  beard: "none",
  gait: "calm",
  stance: "regular",
  ...WARDROBE_DEFAULTS,
};

/** (plan 138 F5c) height's reach either way (% of their body's own) */
export const HEIGHT_MAX = 8;
const clampInt = (v: number, m: number) => Math.max(-m, Math.min(m, Math.round(v)));

/** (plan 138 F5) the build, −1 (slim) … 1 (broad): the weight slider, else the three builds' */
export function weightOf(a: Pick<AvatarLayers, "body"> & { weight?: string }): number {
  if (a.weight !== undefined && a.weight !== "" && Number.isFinite(+a.weight)) return clampInt(+a.weight, 10) / 10;
  return a.body === "slim" ? -1 : a.body === "broad" ? 1 : 0;
}
/** (plan 138 F5c) the person's scale from their height (1 ± HEIGHT_MAX %) */
export function heightScale(a: { height?: string } | null | undefined): number {
  const h = a?.height;
  if (!h || !Number.isFinite(+h)) return 1;
  return 1 + clampInt(+h, HEIGHT_MAX) / 100;
}
/** (plan 138 F5) the three builds' name for a weight (what reads `body`: the movement sets, old looks) */
export function bodyOfWeight(w: number): "slim" | "regular" | "broad" {
  return w < -0.3 ? "slim" : w > 0.3 ? "broad" : "regular";
}

/** (plan 131) a face's code: "" or 24 whole numbers, comma-separated — −9…9, and (plan 138) the face's axes as far as
 *  FACE_REACH lets each; (plan 139) up to 31 more after them, the parts' shapes (the API checks the same) */
// (the age and firmness, the 23rd and 24th, one digit as before: two let a code say 11× old)
export const FACE_RE = /^$|^-?[0-9]{1,2}(,-?[0-9]{1,2}){21},-?[0-9],-?[0-9](,-?[0-9]{1,2}){0,31}$/;

export function parseAvatar(raw: unknown): AvatarLayers {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      v = {};
    }
  }
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_AVATAR };
  // same rules as Yondra's validation: colours are #rrggbb, options are plain slugs
  // (these values end up inside the SVG the client draws)
  for (const k of Object.keys(DEFAULT_AVATAR) as (keyof AvatarLayers)[]) {
    const v = o[k];
    if (typeof v !== "string") continue;
    if (k === "face") {
      if (FACE_RE.test(v)) out.face = v;
      continue;
    }
    if (k === "weight" || k === "height") {
      if (v === "" || /^-?[0-9]{1,2}$/.test(v))
        out[k] = v === "" ? "" : String(clampInt(+v, k === "weight" ? 10 : HEIGHT_MAX));
      continue;
    }
    const color = k === "skin" || k.includes("Color");
    if (color ? /^#[0-9a-f]{6}$/i.test(v) : /^[a-z0-9_-]{1,24}$/i.test(v)) out[k] = v;
  }
  // one style for everyone: a City-pop look (an old token, an old tab) is Ligne claire
  out.style = "ligne";
  // looks saved before glasses and the walkman had slots of their own
  // (Yondra fills missing slots with their defaults, so an empty slot is "none")
  if (out.accessory === "glasses") {
    if (out.eyewear === "none") {
      out.eyewear = "glasses";
      out.eyewearColor = out.accessoryColor;
    }
    out.accessory = "none";
  } else if (out.accessory === "walkman") {
    if (out.extra === "none") {
      out.extra = "walkman";
      out.extraColor = out.accessoryColor;
    }
    out.accessory = "none";
  }
  // (plan 152) the duty kit is the whole uniform: a look says only `"extra":"duty"` (short — the 255-byte trap)
  if (out.extra === "duty") Object.assign(out, OFFICER_UNIFORM);
  return out;
}

/** (plan 152 F5a) The police uniform's clothes — what a look with the duty kit (`extra: "duty"`) wears, whatever else
 *  it says (uniform.ts dutyLook puts a person in it). */
export const OFFICER_UNIFORM = {
  top: "shirt",
  topColor: "#24324f",
  topPattern: "none",
  topColor2: "#1a2233",
  outer: "vest",
  outerColor: "#16191e",
  outerPattern: "none",
  outerColor2: "#16191e",
  bottom: "trousers",
  bottomColor: "#1d2638",
  bottomPattern: "none",
  bottomColor2: "#1d2638",
  shoes: "boots",
  shoesColor: "#111111",
  shoesColor2: "#111111",
  accessory: "cap",
  accessoryColor: "#1d2638",
  extra: "duty",
  extraColor: "#16181b",
} as const satisfies Partial<AvatarLayers>;

// Deterministic "random" avatar for bots and Vortex-touched guests.
// the hair styles there were when bots got their looks (newer ones aren't drawn
// for them, so each bot keeps its hair)
const SEED_HAIR = ["short", "long", "curly", "bun", "afro", "bob", "mohawk", "bald", "ponytail", "buzz"] as const;
// (and every other slot's options as they were then: a new option would shift each bot's pick)
const SEED = {
  top: ["tee", "hoodie", "shirt", "jacket", "sweater", "dress", "polo", "turtleneck", "blazer", "cardigan", "tank"],
  bottom: ["jeans", "trousers", "shorts", "skirt", "cargo", "longskirt", "joggers"],
  accessory: ["none", "headphones", "cap", "beanie", "beret", "bucket", "bandana", "headband"],
  eyewear: ["none", "glasses", "round", "sunglasses"],
  extra: ["none", "walkman", "scarf", "earrings", "necklace", "backpack", "watch"],
  shoes: ["sneakers", "hightops", "boots", "loafers", "sandals"],
} as const;

export function avatarFromSeed(seed: number): AvatarLayers {
  let s = seed * 9301 + 49297;
  const pick = <T>(arr: readonly T[]): T => {
    s = (s * 9301 + 49297) % 233280;
    return arr[Math.floor((s / 233280) * arr.length)];
  };
  const a: AvatarLayers = {
    body: pick(AVATAR_OPTIONS.body),
    skin: pick(SKIN_TONES),
    hair: pick(SEED_HAIR),
    hairColor: pick(HAIR_COLORS),
    top: pick(SEED.top),
    topColor: pick(CLOTH_COLORS),
    bottom: pick(SEED.bottom),
    bottomColor: pick(CLOTH_COLORS),
    accessory: pick(SEED.accessory),
    accessoryColor: pick(CLOTH_COLORS),
    // (still one draw from the old two-style list, so every pick after it — and
    // so each bot's look — stays as it was)
    style: pick(["ligne", "ligne"]),
    gender: pick(AVATAR_OPTIONS.gender),
    // (picked after the rest: bots keep the looks they had)
    eyewear: pick(["none", "none", ...SEED.eyewear]),
    eyewearColor: pick(["#2a2420", "#5b3a26", "#b5562f", "#3d4a5c"]),
    extra: pick(["none", "none", ...SEED.extra]),
    extraColor: pick(CLOTH_COLORS),
    shoes: pick(SEED.shoes),
    shoesColor: pick(["#efe4cc", "#2a2420", "#5b3a26", "#b5562f", "#efe4cc"]),
    beard: "none",
    gait: "calm",
    stance: "regular",
    ...WARDROBE_DEFAULTS,
  };
  // (the last draw: everything above stays as it was) some masculine bots grow one
  const beard = pick(["none", "none", "stubble", "mustache", "goatee", "full"]);
  if (a.gender === "masculine") a.beard = beard;
  // (after that: their walks — most calm)
  a.gait = pick(["calm", "calm", "calm", "bouncy", "heavy", "brisk"]);
  // (after that, the wardrobe's second set — docs/plan/60: only a coat for the cold, over what each
  // bot already wears, so each keeps its look)
  a.outer = pick(["none", "none", "none", "parka", "coat", "puffer", "denim", "raincoat", "vest"]);
  a.outerColor = pick(CLOTH_COLORS);
  return a;
}

// ── plan 131: faces on the new body ───────────────────────────────────────────────────────────────

/** Plan 131 (F2): a face and an age from a seed — each face axis of the new body's file (`f…`, −1…1), its age
 *  (`old`, 0…1: most young, some middle-aged, a few old) and its build's firmness (`muscle`). The same seed gives
 *  the same person wherever they're drawn; a file without the shapes ignores them. */
export const FACE_AXES = [
  "fNoseW",
  "fNoseL",
  "fNoseHump",
  "fNoseTip",
  "fNostrils",
  "fJawW",
  "fChinOut",
  "fChinH",
  "fCheekBones",
  "fCheekFull",
  "fEyeSize",
  "fEyeTilt",
  "fEyeOpen",
  "fBrowH",
  "fBrowAngle",
  "fMouthW",
  "fLipUpper",
  "fLipLower",
  "fFaceFat",
  "fHeadLong",
  "fEarSize",
  "fEarOut",
  // (plan 139: the parts' own shapes — after the code's age and firmness, so a code of 24 numbers reads as it did)
  "fEyeSpacing",
  "fEyeUp",
  "fEyeFold",
  "fEpicanthus",
  "fNoseBridge",
  "fNoseCurve",
  "fNoseGreek",
  "fNostrilW",
  "fNoseTipW",
  "fNoseUp",
  "fNoseOut",
  "fMouthCorners",
  "fCupid",
  "fMouthUp",
  "fMouthOut",
  "fUpperLipH",
  "fLowerLipH",
  "fEarPoint",
  "fEarSquare",
  "fEarLobe",
  "fEarRot",
  "fEarUp",
  "fChinCleft",
  "fChinPoint",
  "fJawAngle",
  "fCheekUp",
  "fBrowRidge",
  "fForehead",
  "fHeadSquare",
  "fHeadHeart",
  "fHeadWide",
] as const; // fmt: skip
/** (plan 139) how many axes come before a face code's age and firmness: the first 22, plan 131's */
export const FACE_AXES_V1 = 22;
export type FaceAxis = (typeof FACE_AXES)[number];
/** (plan 138) how far each axis goes, in the code's steps of 0.15: each tried up close at ±3 — the eyes, lips, nose,
 *  jaw and brows hold to ±2.7 (where they first read at a glance); the chin, the cheeks' and face's fullness and the
 *  head's length break past ~1.5 (the chin through the neck, the cheeks ballooning). The sliders run this far. */
export const FACE_REACH: Record<FaceAxis, number> = {
  fNoseW: 18,
  fNoseL: 18,
  fNoseHump: 18,
  fNoseTip: 14,
  fNostrils: 12,
  fJawW: 18,
  fChinOut: 10,
  fChinH: 10,
  fCheekBones: 16,
  fCheekFull: 9,
  fEyeSize: 18,
  fEyeTilt: 18,
  fEyeOpen: 16,
  fBrowH: 16,
  fBrowAngle: 16,
  fMouthW: 12,
  fLipUpper: 18,
  fLipLower: 18,
  fFaceFat: 10,
  fHeadLong: 9,
  fEarSize: 14,
  fEarOut: 14,
  // (plan 139's: each tried at ±2.4 up close, the ears side on — all hold; the head's and mouth's place less far)
  fEyeSpacing: 14,
  fEyeUp: 12,
  fEyeFold: 16,
  fEpicanthus: 16,
  fNoseBridge: 16,
  fNoseCurve: 16,
  fNoseGreek: 16,
  fNostrilW: 16,
  fNoseTipW: 16,
  fNoseUp: 12,
  fNoseOut: 14,
  fMouthCorners: 14,
  fCupid: 16,
  fMouthUp: 12,
  fMouthOut: 12,
  fUpperLipH: 14,
  fLowerLipH: 14,
  fEarPoint: 16,
  fEarSquare: 16,
  fEarLobe: 16,
  fEarRot: 16,
  fEarUp: 12,
  fChinCleft: 16,
  fChinPoint: 14,
  fJawAngle: 14,
  fCheekUp: 12,
  fBrowRidge: 14,
  fForehead: 12,
  fHeadSquare: 14,
  fHeadHeart: 14,
  fHeadWide: 12,
};
export function faceGenes(seed: number): Record<string, number> {
  // (a small PRNG of its own: mulberry32)
  let a = (seed ^ 0x9e3779b9) >>> 0;
  const rnd = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out: Record<string, number> = {};
  // (triangular, −1.3…1.3: most faces near the middle, some far off it)
  for (const k of FACE_AXES.slice(0, FACE_AXES_V1)) out[k] = (rnd() + rnd() - 1) * 1.3;
  const r = rnd();
  out.old = r < 0.62 ? rnd() * 0.12 : r < 0.9 ? 0.3 + rnd() * 0.25 : 0.75 + rnd() * 0.25;
  out.muscle = (rnd() - 0.4) * 0.9;
  // (plan 139: the parts' shapes drawn last — every seed's face so far stays as it was, each part given its own turn —
  // to half their reach)
  for (const k of FACE_AXES.slice(FACE_AXES_V1)) out[k] = (rnd() + rnd() - 1) * FACE_REACH[k] * 0.15 * 0.5;
  return out;
}

/** (plan 131) a face's code (AvatarLayers.face) ↔ its weights: 22 axes ×0.15, age ÷9, firmness ×0.1 — and (plan 139)
 *  the parts' axes ×0.15 after them, as many as are set (the rest 0: a code of 24 numbers is a face as it was) */
export function faceOf(a: { face?: string } | null | undefined, seed: number): Record<string, number> {
  const code = a?.face ?? "";
  if (!code) return faceGenes(seed);
  const n = code.split(",").map(Number);
  if (n.length < FACE_AXES_V1 + 2 || n.length > FACE_AXES.length + 2 || n.some((x) => !Number.isFinite(x)))
    return faceGenes(seed);
  const out: Record<string, number> = {};
  FACE_AXES.forEach((k, i) => {
    const v = n[i < FACE_AXES_V1 ? i : i + 2] ?? 0;
    out[k] = Math.max(-FACE_REACH[k], Math.min(FACE_REACH[k], v)) * 0.15;
  });
  // (kept to their sliders' ends, whatever a code says)
  out.old = Math.min(9, Math.max(0, n[FACE_AXES_V1])) / 9;
  out.muscle = Math.max(-9, Math.min(9, n[FACE_AXES_V1 + 1])) * 0.1;
  return out;
}
export function faceCode(g: Record<string, number>): string {
  const q = (v: number, k: number, lo = -9, hi = 9) => Math.max(lo, Math.min(hi, Math.round(v / k)));
  const ax = (k: FaceAxis) => q(g[k] ?? 0, 0.15, -FACE_REACH[k], FACE_REACH[k]);
  const parts = FACE_AXES.slice(FACE_AXES_V1).map(ax);
  // (the parts' zeros at the end left off: a face without them has the code it had)
  while (parts.length && parts[parts.length - 1] === 0) parts.pop();
  return [...FACE_AXES.slice(0, FACE_AXES_V1).map(ax), q((g.old ?? 0) * 9, 1, 0), q(g.muscle ?? 0, 0.1), ...parts].join(
    ",",
  );
}

/** A face's weights: its axes (−1.35…1.35), its age and firmness. */
export type FaceGenes = Partial<Record<(typeof FACE_AXES)[number] | "old" | "muscle", number>>;

/** A seed from a name (who a neutral avatar is drawn as, and — plan 131 — their face: the same wherever they're
 *  drawn; chars/life.ts re-exports it) */
export function nameSeed(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ── (plan 138 F6) outfits: the clothes and accessories, up to five, named; body, face and hair are the person's ──

/** an outfit's slots (the API's Avatars::OUTFIT) */
export const OUTFIT_KEYS = [
  "top",
  "topColor",
  "topPattern",
  "topColor2",
  "outer",
  "outerColor",
  "outerPattern",
  "outerColor2",
  "bottom",
  "bottomColor",
  "bottomPattern",
  "bottomColor2",
  "shoes",
  "shoesColor",
  "shoesColor2",
  "accessory",
  "accessoryColor",
  "eyewear",
  "eyewearColor",
  "extra",
  "extraColor",
] as const satisfies readonly (keyof AvatarLayers)[];
export type OutfitKey = (typeof OUTFIT_KEYS)[number];
export const MAX_OUTFITS = 5;

export interface Outfit {
  name: string;
  look: Partial<Pick<AvatarLayers, OutfitKey>>;
}

/** An outfit as worn by a look: its slots out of it. */
export function outfitOf(a: AvatarLayers, name: string): Outfit {
  const look: Outfit["look"] = {};
  for (const k of OUTFIT_KEYS) look[k] = a[k];
  return { name, look };
}

/** A look in an outfit: its clothes over theirs (a slot it lacks: theirs as it was). */
export function wearOutfit(a: AvatarLayers, o: Outfit): AvatarLayers {
  const out = { ...a };
  for (const k of OUTFIT_KEYS) {
    const v = o.look[k];
    if (typeof v === "string") out[k] = v;
  }
  return parseAvatar(out);
}

/** Outfits as saved (the API's answer), kept to their slots and the first five; none: one, what they wear. */
export function parseOutfits(raw: unknown, wearing: AvatarLayers, firstName = "Everyday"): Outfit[] {
  const list = Array.isArray(raw) ? raw : [];
  const out: Outfit[] = [];
  for (const o of list.slice(0, MAX_OUTFITS)) {
    if (!o || typeof o !== "object") continue;
    const r = o as { name?: unknown; look?: unknown };
    if (typeof r.name !== "string" || !r.look || typeof r.look !== "object") continue;
    const sent = r.look as Record<string, unknown>;
    const look: Outfit["look"] = {};
    for (const k of OUTFIT_KEYS) {
      const v = sent[k];
      if (typeof v !== "string") continue;
      if (k.includes("Color") ? /^#[0-9a-f]{6}$/i.test(v) : /^[a-z0-9_-]{1,24}$/i.test(v)) look[k] = v;
    }
    out.push({ name: r.name.trim().slice(0, 24) || firstName, look });
  }
  return out.length ? out : [outfitOf(wearing, firstName)];
}
