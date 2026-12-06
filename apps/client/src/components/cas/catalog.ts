import {
  AVATAR_OPTIONS,
  type AvatarLayers,
  bodyOfWeight,
  FACE_AXES,
  faceCode,
  faceOf,
  HAIR_COLORS,
  HEIGHT_MAX,
  SKIN_TONES,
  weightOf,
} from "@yutopia/shared";
import { FACE_PARTS } from "@yutopia/shared/face-parts";
import { addStrings, lang, trMaybe } from "@/lib/i18n";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md): what the wardrobe's look screen (after The Sims' Create a Sim) offers — its tabs and their pages, every
// option's name (written for this screen, EN/PT), the face's regions and their premades, the palettes, the dice.

export type Tab = "body" | "face" | "hair" | "clothes" | "extras";
export const TABS: Tab[] = ["body", "face", "hair", "clothes", "extras"];

/** A slot of the look the grid picks for, its colours and pattern (Create a Style). */
export interface Slot {
  key: keyof AvatarLayers;
  /** its colour's slot, and a second (a pattern's, a sole's) */
  color?: keyof AvatarLayers;
  pattern?: keyof AvatarLayers;
  color2?: keyof AvatarLayers;
  palette: readonly string[];
  /** what the camera frames */
  focus: "face" | "hair" | "head" | "top" | "bottom" | "feet" | "body";
}

export const CLOTH = [
  "#f4efe6",
  "#2a2420",
  "#3d4a5c",
  "#1f2f4a",
  "#556b2f",
  "#4f6b5a",
  "#b5562f",
  "#a8403a",
  "#7a5c8a",
  "#d97a4a",
  "#e8a33d",
  "#c9b28e",
  "#8a8f96",
  "#6b4128",
  "#e6c2c8",
  "#9ec3d8",
] as const;
export const SHOES = ["#efe4cc", "#f4f4f2", "#1e1c1a", "#5b3a26", "#8a5a3a", "#3d4a5c", "#a8403a", "#c9b28e"] as const;
export const FRAMES = ["#2a2420", "#1e1c1a", "#c9a24a", "#b8bdc4", "#8a5a3a", "#a8403a"] as const;
export const HAIR = HAIR_COLORS;
/** the colour picker's start when the piece's colour isn't a plain hex */
export const ANY_GREY = "#888888";
export const SKIN = SKIN_TONES;

/** Each sub-tab's slot (the grid's) by tab. */
export const SUBS: Record<Tab, { id: string; slot?: Slot }[]> = {
  body: [{ id: "shape" }, { id: "skin" }, { id: "move" }],
  face: [
    { id: "premade" },
    { id: "head" },
    { id: "eyes" },
    { id: "brows" },
    { id: "nose" },
    { id: "mouth" },
    { id: "jaw" },
    { id: "ears" },
  ],
  hair: [
    { id: "hair", slot: { key: "hair", color: "hairColor", palette: HAIR, focus: "hair" } },
    { id: "beard", slot: { key: "beard", color: "hairColor", palette: HAIR, focus: "face" } },
  ],
  clothes: [
    {
      id: "top",
      slot: { key: "top", color: "topColor", pattern: "topPattern", color2: "topColor2", palette: CLOTH, focus: "top" },
    },
    {
      id: "outer",
      slot: {
        key: "outer",
        color: "outerColor",
        pattern: "outerPattern",
        color2: "outerColor2",
        palette: CLOTH,
        focus: "top",
      },
    },
    {
      id: "bottom",
      slot: {
        key: "bottom",
        color: "bottomColor",
        pattern: "bottomPattern",
        color2: "bottomColor2",
        palette: CLOTH,
        focus: "bottom",
      },
    },
    { id: "shoes", slot: { key: "shoes", color: "shoesColor", color2: "shoesColor2", palette: SHOES, focus: "feet" } },
  ],
  extras: [
    { id: "hats", slot: { key: "accessory", color: "accessoryColor", palette: CLOTH, focus: "head" } },
    { id: "glasses", slot: { key: "eyewear", color: "eyewearColor", palette: FRAMES, focus: "face" } },
    { id: "more", slot: { key: "extra", color: "extraColor", palette: CLOTH, focus: "top" } },
  ],
};

/** The options of a slot (as the shared list has them). */
export function optionsOf(key: keyof AvatarLayers): readonly string[] {
  const k = key === "accessory" ? "accessory" : key;
  return (AVATAR_OPTIONS as Record<string, readonly string[]>)[k] ?? [];
}

// ── the face: its regions, their axes, their premades ──────────────────────────────────────────────────────────────
export type Region = "head" | "eyes" | "brows" | "nose" | "mouth" | "jaw" | "ears";
export const REGIONS: Record<Region, readonly (typeof FACE_AXES)[number][]> = {
  // (plan 139: each part's own shapes after plan 131's)
  head: [
    "fHeadSquare",
    "fHeadHeart",
    "fHeadLong",
    "fHeadWide",
    "fFaceFat",
    "fForehead",
    "fCheekBones",
    "fCheekFull",
    "fCheekUp",
  ],
  eyes: ["fEyeSize", "fEyeTilt", "fEyeOpen", "fEyeSpacing", "fEyeUp", "fEyeFold", "fEpicanthus"],
  brows: ["fBrowH", "fBrowAngle", "fBrowRidge"],
  nose: [
    "fNoseW",
    "fNoseL",
    "fNoseHump",
    "fNoseTip",
    "fNostrils",
    "fNoseBridge",
    "fNoseCurve",
    "fNoseGreek",
    "fNostrilW",
    "fNoseTipW",
    "fNoseUp",
    "fNoseOut",
  ],
  mouth: [
    "fMouthW",
    "fLipUpper",
    "fLipLower",
    "fUpperLipH",
    "fLowerLipH",
    "fCupid",
    "fMouthCorners",
    "fMouthUp",
    "fMouthOut",
  ],
  jaw: ["fJawW", "fJawAngle", "fChinOut", "fChinH", "fChinPoint", "fChinCleft"],
  ears: ["fEarSize", "fEarOut", "fEarPoint", "fEarSquare", "fEarLobe", "fEarRot", "fEarUp"],
};
/** Each region's own premades (The Sims 3's: pick one, then the sliders) — plan 139: the shared FACE_PARTS. */
export const REGION_PRESETS: Record<
  Region,
  Record<string, Partial<Record<(typeof FACE_AXES)[number], number>>>
> = FACE_PARTS;

/** The face's weights of a look (the 22 axes, age, firmness). */
export const faceOfLook = (a: AvatarLayers, seed: number) => faceOf(a, seed);
/** A look with its face set from weights. */
export function withFace(a: AvatarLayers, g: Record<string, number>): AvatarLayers {
  return { ...a, face: faceCode(g) };
}

// ── the body's sliders ────────────────────────────────────────────────────────────────────────────────────────────
export const weightNow = (a: AvatarLayers) => Math.round(weightOf(a) * 10);
export const heightNow = (a: AvatarLayers) => (a.height ? Number(a.height) || 0 : 0);
export function withWeight(a: AvatarLayers, w: number): AvatarLayers {
  return { ...a, weight: String(w), body: bodyOfWeight(w / 10) };
}
export function withHeight(a: AvatarLayers, h: number): AvatarLayers {
  return { ...a, height: String(Math.max(-HEIGHT_MAX, Math.min(HEIGHT_MAX, Math.round(h)))) };
}

// ── the dice ──────────────────────────────────────────────────────────────────────────────────────────────────────
const pick = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
const some = (l: readonly string[], none = 0.5) =>
  Math.random() < none ? "none" : pick(l.filter((x) => x !== "none"));

/** A look with the page's slots thrown at random (`tab`: one tab's, else all of it). */
export function shuffle(a: AvatarLayers, tab: Tab | "all", seed: number): AvatarLayers {
  let o = { ...a };
  const feminine = o.gender === "feminine";
  if (tab === "body" || tab === "all") {
    o.skin = pick(SKIN);
    o = withWeight(o, Math.round((Math.random() * 2 - 1) * 8));
    o = withHeight(o, Math.round((Math.random() * 2 - 1) * HEIGHT_MAX));
    o.gait = pick(AVATAR_OPTIONS.gait);
  }
  if (tab === "face" || tab === "all") {
    const g = faceOf(o, seed);
    for (const k of FACE_AXES) g[k] = (Math.random() + Math.random() - 1) * 1.3;
    o = withFace(o, g);
  }
  if (tab === "hair" || tab === "all") {
    o.hair = pick(AVATAR_OPTIONS.hair);
    o.hairColor = pick(HAIR);
    o.beard = feminine ? "none" : some(AVATAR_OPTIONS.beard, 0.55);
  }
  if (tab === "clothes" || tab === "all") {
    o.top = pick(AVATAR_OPTIONS.top.filter((t) => feminine || t !== "dress"));
    o.topColor = pick(CLOTH);
    o.topPattern = Math.random() < 0.7 ? "none" : pick(AVATAR_OPTIONS.pattern);
    o.topColor2 = pick(CLOTH);
    o.outer = some(AVATAR_OPTIONS.outer, 0.6);
    o.outerColor = pick(CLOTH);
    o.bottom = pick(AVATAR_OPTIONS.bottom.filter((b) => feminine || !/skirt|pleated|leggings/.test(b)));
    o.bottomColor = pick(CLOTH);
    o.bottomPattern = Math.random() < 0.85 ? "none" : pick(AVATAR_OPTIONS.pattern);
    o.shoes = pick(AVATAR_OPTIONS.shoes);
    o.shoesColor = pick(SHOES);
    o.shoesColor2 = pick(SHOES);
  }
  if (tab === "extras" || tab === "all") {
    o.accessory = some(AVATAR_OPTIONS.accessory, 0.6);
    o.accessoryColor = pick(CLOTH);
    o.eyewear = some(AVATAR_OPTIONS.eyewear, 0.65);
    o.eyewearColor = pick(FRAMES);
    o.extra = some(AVATAR_OPTIONS.extra, 0.6);
    o.extraColor = pick(CLOTH);
  }
  return o;
}

// ── words ─────────────────────────────────────────────────────────────────────────────────────────────────────────
/** A word of the screen's (its key without the `cas_`). */
export function w(key: string): string {
  return trMaybe(`cas_${key}`) ?? key;
}
/** An option's name: `slot` its list (hair, top, pattern…). */
export function optName(slot: string, v: string): string {
  const l = lang() === "pt" ? 1 : 0;
  const named = NAMES[slot]?.[v] ?? (v === "none" ? NONE : null);
  // (no name: the option itself — a face part's "nose.foo" read as "foo")
  return named ? named[l] : v.slice(v.indexOf(".") + 1);
}
const NONE: [string, string] = ["None", "Nenhum"];

const NAMES: Record<string, Record<string, [string, string]>> = {
  hair: {
    short: ["Short", "Curto"],
    long: ["Long", "Longo"],
    curly: ["Curly", "Cacheado"],
    bun: ["Bun", "Coque"],
    afro: ["Afro", "Black power"],
    bob: ["Bob", "Chanel"],
    mohawk: ["Mohawk", "Moicano"],
    bald: ["Bald", "Careca"],
    ponytail: ["Ponytail", "Rabo de cavalo"],
    buzz: ["Buzz cut", "Raspado"],
    crew: ["Crew cut", "Corte militar"],
    slick: ["Slicked back", "Penteado para trás"],
    spiky: ["Spiky", "Espetado"],
    braids: ["Braids", "Tranças"],
    pixie: ["Pixie", "Joãozinho"],
    wavy: ["Wavy", "Ondulado"],
    curtain: ["Curtains", "Repartido no meio"],
    locs: ["Locs", "Dreads"],
    topknot: ["Top knot", "Coque no alto"],
    undercut: ["Undercut", "Undercut"],
    fade: ["Fade", "Degradê"],
    pigtails: ["Pigtails", "Maria-chiquinha"],
    highpony: ["High ponytail", "Rabo alto"],
    cornrows: ["Cornrows", "Nagô"],
    swept: ["Swept", "Jogado de lado"],
    waist: ["Waist-length", "Até a cintura"],
    sidepart: ["Side part", "Repartido de lado"],
    quiff: ["Quiff", "Topete"],
    messybun: ["Messy bun", "Coque bagunçado"],
    manbun: ["Man bun", "Coque masculino"],
    halfup: ["Half up", "Meio preso"],
    crown: ["Crown braid", "Trança coroa"],
    twists: ["Twists", "Twists"],
  },
  beard: {
    none: ["Clean-shaven", "Sem barba"],
    stubble: ["Stubble", "Barba por fazer"],
    mustache: ["Moustache", "Bigode"],
    goatee: ["Goatee", "Cavanhaque"],
    full: ["Full beard", "Barba cheia"],
    chinstrap: ["Chinstrap", "Barba de contorno"],
    muttonchops: ["Mutton chops", "Costeletas"],
    boxed: ["Boxed", "Barba aparada"],
  },
  top: {
    tee: ["T-shirt", "Camiseta"],
    hoodie: ["Hoodie", "Moletom com capuz"],
    shirt: ["Shirt", "Camisa"],
    jacket: ["Jacket", "Jaqueta"],
    sweater: ["Sweater", "Suéter"],
    dress: ["Dress", "Vestido"],
    polo: ["Polo", "Polo"],
    turtleneck: ["Turtleneck", "Gola alta"],
    blazer: ["Blazer", "Blazer"],
    cardigan: ["Cardigan", "Cardigã"],
    tank: ["Tank top", "Regata"],
    longtee: ["Long-sleeve tee", "Manga longa"],
    henley: ["Henley", "Henley"],
    sweatshirt: ["Sweatshirt", "Moletom"],
    flannel: ["Flannel", "Camisa de flanela"],
    crop: ["Crop top", "Cropped"],
    fleece: ["Fleece", "Fleece"],
    puffer: ["Puffer", "Jaqueta acolchoada"],
    shirttie: ["Shirt and tie", "Camisa e gravata"],
  },
  outer: {
    none: ["No layer", "Sem casaco"],
    parka: ["Parka", "Parca"],
    coat: ["Coat", "Sobretudo"],
    puffer: ["Puffer", "Acolchoado"],
    denim: ["Denim jacket", "Jaqueta jeans"],
    raincoat: ["Raincoat", "Capa de chuva"],
    vest: ["Vest", "Colete"],
    sportcoat: ["Sport coat", "Paletó"],
  },
  bottom: {
    jeans: ["Jeans", "Jeans"],
    trousers: ["Trousers", "Calça social"],
    shorts: ["Shorts", "Bermuda"],
    skirt: ["Skirt", "Saia"],
    cargo: ["Cargo", "Cargo"],
    longskirt: ["Long skirt", "Saia longa"],
    joggers: ["Joggers", "Jogger"],
    chinos: ["Chinos", "Chino"],
    wide: ["Wide-leg", "Pantalona"],
    leggings: ["Leggings", "Legging"],
    overalls: ["Overalls", "Jardineira"],
    pleated: ["Pleated skirt", "Saia plissada"],
    snowpants: ["Snow pants", "Calça de neve"],
    suit: ["Suit trousers", "Calça de terno"],
  },
  pattern: {
    none: ["Plain", "Liso"],
    plaid: ["Plaid", "Xadrez"],
    stripes: ["Stripes", "Listras"],
    check: ["Check", "Quadriculado"],
    dots: ["Dots", "Bolinhas"],
    tweed: ["Tweed", "Tweed"],
    trim: ["Trim", "Acabamento"],
  },
  accessory: {
    none: ["No hat", "Sem chapéu"],
    headphones: ["Headphones", "Fones"],
    cap: ["Cap", "Boné"],
    beanie: ["Beanie", "Gorro"],
    beret: ["Beret", "Boina"],
    bucket: ["Bucket hat", "Chapéu bucket"],
    bandana: ["Bandana", "Bandana"],
    headband: ["Headband", "Faixa de cabelo"],
    earmuffs: ["Earmuffs", "Protetor de orelhas"],
    pompom: ["Bobble hat", "Gorro de pompom"],
    trapper: ["Trapper hat", "Chapéu de caçador"],
    flatcap: ["Flat cap", "Boina inglesa"],
    visor: ["Visor", "Viseira"],
    hairclip: ["Hair clip", "Presilha"],
    hardhat: ["Hard hat", "Capacete de obra"],
  },
  eyewear: {
    none: ["No glasses", "Sem óculos"],
    glasses: ["Glasses", "Óculos"],
    round: ["Round", "Redondos"],
    sunglasses: ["Sunglasses", "Óculos de sol"],
    aviators: ["Aviators", "Aviador"],
    cateye: ["Cat-eye", "Gatinho"],
    halfrim: ["Half-rim", "Meio aro"],
    goggles: ["Goggles", "Óculos de neve"],
  },
  extra: {
    none: ["Nothing", "Nada"],
    walkman: ["Walkman", "Walkman"],
    scarf: ["Scarf", "Cachecol"],
    earrings: ["Earrings", "Brincos"],
    necklace: ["Necklace", "Colar"],
    backpack: ["Backpack", "Mochila"],
    watch: ["Watch", "Relógio"],
    crossbody: ["Crossbody bag", "Bolsa transversal"],
    mittens: ["Mittens", "Luvas"],
    bracelets: ["Bracelets", "Pulseiras"],
    tie: ["Tie", "Gravata"],
    lanyard: ["Lanyard", "Cordão de crachá"],
    tote: ["Tote", "Ecobag"],
    fannypack: ["Bum bag", "Pochete"],
    satchel: ["Satchel", "Bolsa carteiro"],
  },
  shoes: {
    sneakers: ["Sneakers", "Tênis"],
    hightops: ["High-tops", "Tênis cano alto"],
    boots: ["Boots", "Botas"],
    loafers: ["Loafers", "Mocassim"],
    sandals: ["Sandals", "Sandálias"],
    snowboots: ["Snow boots", "Botas de neve"],
    runners: ["Runners", "Tênis de corrida"],
    chelsea: ["Chelsea boots", "Botina chelsea"],
    flats: ["Flats", "Sapatilhas"],
    slipons: ["Slip-ons", "Slip-on"],
    laceboots: ["Lace-up boots", "Coturno"],
  },
  gait: {
    calm: ["Calm", "Calmo"],
    bouncy: ["Bouncy", "Saltitante"],
    heavy: ["Heavy", "Pesado"],
  },
  stance: {
    regular: ["Regular (left foot)", "Regular (pé esquerdo)"],
    goofy: ["Goofy (right foot)", "Goofy (pé direito)"],
  },
  axis: {
    fNoseW: ["Width", "Largura"],
    fNoseL: ["Length", "Comprimento"],
    fNoseHump: ["Bridge", "Dorso"],
    fNoseTip: ["Tip", "Ponta"],
    fNostrils: ["Nostrils", "Narinas"],
    fJawW: ["Jaw width", "Largura da mandíbula"],
    fChinOut: ["Chin forward", "Queixo para a frente"],
    fChinH: ["Chin height", "Altura do queixo"],
    fCheekBones: ["Cheekbones", "Maçãs do rosto"],
    fCheekFull: ["Cheeks", "Bochechas"],
    fEyeSize: ["Size", "Tamanho"],
    fEyeTilt: ["Tilt", "Inclinação"],
    fEyeOpen: ["Openness", "Abertura"],
    fBrowH: ["Height", "Altura"],
    fBrowAngle: ["Angle", "Ângulo"],
    fMouthW: ["Width", "Largura"],
    fLipUpper: ["Upper lip", "Lábio superior"],
    fLipLower: ["Lower lip", "Lábio inferior"],
    fFaceFat: ["Fullness", "Volume do rosto"],
    fHeadLong: ["Length", "Comprimento"],
    fEarSize: ["Size", "Tamanho"],
    fEarOut: ["Sticking out", "Abertura"],
    fEyeSpacing: ["Spacing", "Distância"],
    fEyeUp: ["Height", "Altura"],
    fEyeFold: ["Hooded lid", "Pálpebra caída"],
    fEpicanthus: ["Inner fold", "Prega interna"],
    fBrowRidge: ["Brow ridge", "Arcada"],
    fNoseBridge: ["Bridge width", "Largura do dorso"],
    fNoseCurve: ["Curve", "Curvatura"],
    fNoseGreek: ["Straight line", "Linha reta"],
    fNostrilW: ["Nostril width", "Largura das narinas"],
    fNoseTipW: ["Tip width", "Largura da ponta"],
    fNoseUp: ["Position", "Posição"],
    fNoseOut: ["Projection", "Projeção"],
    fUpperLipH: ["Upper lip height", "Altura do lábio superior"],
    fLowerLipH: ["Lower lip height", "Altura do lábio inferior"],
    fCupid: ["Cupid's bow", "Arco do cupido"],
    fMouthCorners: ["Corners", "Cantos"],
    fMouthUp: ["Position", "Posição"],
    fMouthOut: ["Projection", "Projeção"],
    fJawAngle: ["Jaw angle", "Ângulo da mandíbula"],
    fChinPoint: ["Pointed chin", "Queixo fino"],
    fChinCleft: ["Cleft", "Covinha"],
    fEarPoint: ["Pointed", "Pontuda"],
    fEarSquare: ["Square", "Quadrada"],
    fEarLobe: ["Lobe", "Lóbulo"],
    fEarRot: ["Angle", "Ângulo"],
    fEarUp: ["Height", "Altura"],
    fHeadSquare: ["Square / round", "Quadrada / redonda"],
    fHeadHeart: ["Heart / pear", "Coração / pera"],
    fHeadWide: ["Width", "Largura"],
    fForehead: ["Forehead slope", "Inclinação da testa"],
    fCheekUp: ["Cheek height", "Altura das maçãs"],
  },
  premade: {
    own: ["From my name", "Do meu nome"],
    // (the man's)
    classic: ["Classic", "Clássico"],
    sculpted: ["Sculpted", "Esculpido"],
    boyish: ["Boyish", "Jovial"],
    rugged: ["Rugged", "Marcante"],
    gentle: ["Gentle", "Gentil"],
    lean: ["Lean", "Esguio"],
    roman: ["Roman", "Romano"],
    broad: ["Broad", "Largo"],
    dreamy: ["Dreamy", "Sonhador"],
    sharp: ["Sharp", "Afiado"],
    noble: ["Noble", "Nobre"],
    friendly: ["Friendly", "Simpático"],
    stern: ["Stern", "Sério"],
    heartthrob: ["Heartthrob", "Galã"],
    hawk: ["Hawk", "Aquilino"],
    stocky: ["Stocky", "Robusto"],
    lively: ["Lively", "Expressivo"],
    angular: ["Angular", "Anguloso"],
    calm: ["Calm", "Sereno"],
    cheeky: ["Cheeky", "Moleque"],
    // (the woman's)
    timeless: ["Classic", "Clássica"],
    delicate: ["Delicate", "Delicada"],
    chiselled: ["Sculpted", "Esculpida"],
    feline: ["Feline", "Felina"],
    sweet: ["Sweet", "Doce"],
    elegant: ["Elegant", "Elegante"],
    sultry: ["Sultry", "Sensual"],
    strong: ["Strong", "Forte"],
    bright: ["Bright", "Radiante"],
    heart: ["Heart", "Coração"],
    doe: ["Doe-eyed", "Olhar de corça"],
    regal: ["Regal", "Majestosa"],
    pixie: ["Pixie", "Fadinha"],
    smiley: ["Smiley", "Sorridente"],
    serene: ["Serene", "Serena"],
    almond: ["Almond", "Amendoada"],
    soft: ["Soft", "Suave"],
    bold: ["Bold", "Ousada"],
    porcelain: ["Porcelain", "Porcelana"],
    natural: ["Natural", "Natural"],
  },
  preset: {
    // (plan 139: by region — "eyes.round" — so each reads in its own words)
    "head.oval": ["Oval", "Oval"],
    "head.round": ["Round", "Redonda"],
    "head.square": ["Square", "Quadrada"],
    "head.heart": ["Heart", "Coração"],
    "head.pear": ["Pear", "Pera"],
    "head.long": ["Long", "Alongada"],
    "head.wide": ["Wide", "Larga"],
    "head.sculpted": ["Sculpted", "Esculpida"],
    "eyes.almond": ["Almond", "Amendoados"],
    "eyes.round": ["Round", "Redondos"],
    "eyes.hooded": ["Hooded", "Caídos"],
    "eyes.monolid": ["Monolid", "Pálpebra lisa"],
    "eyes.downturned": ["Downturned", "Para baixo"],
    "eyes.upturned": ["Upturned", "Puxados"],
    "eyes.wideset": ["Wide-set", "Afastados"],
    "eyes.closeset": ["Close-set", "Juntos"],
    "brows.high": ["High", "Altas"],
    "brows.low": ["Low", "Baixas"],
    "brows.arched": ["Arched", "Arqueadas"],
    "brows.stern": ["Stern", "Severas"],
    "brows.heavy": ["Heavy", "Marcadas"],
    "brows.soft": ["Soft", "Suaves"],
    "nose.button": ["Button", "Botão"],
    "nose.roman": ["Roman", "Romano"],
    "nose.greek": ["Greek", "Grego"],
    "nose.broad": ["Broad", "Largo"],
    "nose.narrow": ["Narrow", "Fino"],
    "nose.upturned": ["Upturned", "Arrebitado"],
    "nose.hooked": ["Hooked", "Aquilino"],
    "nose.flat": ["Flat", "Achatado"],
    "mouth.full": ["Full", "Carnuda"],
    "mouth.thin": ["Thin", "Fina"],
    "mouth.wide": ["Wide", "Larga"],
    "mouth.small": ["Small", "Pequena"],
    "mouth.bow": ["Cupid's bow", "Arco marcado"],
    "mouth.smiling": ["Smiling", "Sorridente"],
    "mouth.downturned": ["Downturned", "Cantos caídos"],
    "mouth.pout": ["Pout", "Biquinho"],
    "jaw.square": ["Square", "Quadrado"],
    "jaw.pointed": ["Pointed", "Fino"],
    "jaw.strong": ["Strong", "Forte"],
    "jaw.soft": ["Soft", "Suave"],
    "jaw.cleft": ["Cleft", "Com covinha"],
    "jaw.angular": ["Angular", "Anguloso"],
    "jaw.round": ["Round", "Redondo"],
    "ears.small": ["Small", "Pequenas"],
    "ears.big": ["Big", "Grandes"],
    "ears.out": ["Sticking out", "De abano"],
    "ears.flat": ["Flat", "Coladas"],
    "ears.pointed": ["Pointed", "Pontudas"],
    "ears.round": ["Round", "Redondas"],
    "ears.square": ["Square", "Quadradas"],
    "ears.lobes": ["Long lobes", "Lóbulos longos"],
  },
};

addStrings(
  {
    cas_title: ["Your look", "Seu visual"],
    cas_tab_body: ["Body", "Corpo"],
    cas_tab_face: ["Face", "Rosto"],
    cas_tab_hair: ["Hair", "Cabelo"],
    cas_tab_clothes: ["Clothing", "Roupa"],
    cas_tab_extras: ["Accessories", "Acessórios"],
    cas_sub_shape: ["Shape", "Forma"],
    cas_sub_skin: ["Skin", "Pele"],
    cas_sub_move: ["Moves", "Jeito"],
    cas_sub_premade: ["Premade", "Prontos"],
    cas_sub_head: ["Head", "Cabeça"],
    cas_sub_eyes: ["Eyes", "Olhos"],
    cas_sub_brows: ["Brows", "Sobrancelhas"],
    cas_sub_nose: ["Nose", "Nariz"],
    cas_sub_mouth: ["Mouth", "Boca"],
    cas_sub_jaw: ["Jaw", "Queixo"],
    cas_sub_ears: ["Ears", "Orelhas"],
    cas_sub_hair: ["Hairstyle", "Penteado"],
    cas_sub_beard: ["Facial hair", "Barba"],
    cas_sub_top: ["Tops", "Partes de cima"],
    cas_sub_outer: ["Outerwear", "Casacos"],
    cas_sub_bottom: ["Bottoms", "Partes de baixo"],
    cas_sub_shoes: ["Shoes", "Sapatos"],
    cas_sub_hats: ["Hats", "Chapéus"],
    cas_sub_glasses: ["Glasses", "Óculos"],
    cas_sub_more: ["More", "Mais"],
    cas_gender: ["Who", "Quem"],
    cas_man: ["Man", "Homem"],
    cas_woman: ["Woman", "Mulher"],
    cas_weight: ["Weight", "Peso"],
    cas_thin: ["Thin", "Magro"],
    cas_heavy: ["Heavy", "Pesado"],
    cas_firm: ["Fitness", "Forma física"],
    cas_soft: ["Soft", "Macio"],
    cas_fit: ["Fit", "Definido"],
    cas_height: ["Height", "Altura"],
    cas_short: ["Short", "Baixo"],
    cas_tall: ["Tall", "Alto"],
    cas_age: ["Age", "Idade"],
    cas_young: ["Young", "Jovem"],
    cas_old: ["Elder", "Idoso"],
    cas_skin: ["Skin tone", "Tom de pele"],
    cas_gait: ["Walk", "Jeito de andar"],
    cas_stance: ["On a board", "No skate"],
    cas_walk: ["Walk", "Andar"],
    cas_stand: ["Stand", "Parado"],
    cas_style: ["Style it", "Personalizar"],
    cas_colour: ["Colour", "Cor"],
    cas_colour2: ["Second colour", "Segunda cor"],
    cas_sole: ["Sole", "Sola"],
    cas_pattern: ["Pattern", "Estampa"],
    cas_anyColour: ["Any colour", "Qualquer cor"],
    cas_recent: ["Recent", "Recentes"],
    cas_presets: ["Shapes", "Formatos"],
    cas_sliders: ["Fine tune", "Ajuste fino"],
    cas_done: ["Done", "Pronto"],
    cas_cancel: ["Cancel", "Cancelar"],
    cas_undo: ["Undo", "Desfazer"],
    cas_redo: ["Redo", "Refazer"],
    cas_dice: ["Randomize", "Aleatório"],
    cas_dicePage: ["This page", "Esta página"],
    cas_diceAll: ["Everything", "Tudo"],
    cas_zoomIn: ["Zoom in", "Aproximar"],
    cas_zoomOut: ["Zoom out", "Afastar"],
    cas_turnL: ["Turn left", "Girar à esquerda"],
    cas_turnR: ["Turn right", "Girar à direita"],
    cas_resetView: ["Reset view", "Voltar a vista"],
    cas_hint: [
      "Drag to turn · Wheel to zoom · Click a part of the body to edit it",
      "Arraste para girar · Roda para zoom · Clique numa parte do corpo para editá-la",
    ],
    cas_outfits: ["Outfits", "Roupas salvas"],
    cas_newOutfit: ["New outfit", "Nova roupa"],
    cas_rename: ["Rename", "Renomear"],
    cas_delete: ["Delete", "Apagar"],
    cas_outfitName: ["Everyday", "Dia a dia"],
    cas_outfitNames: ["Everyday,Formal,Sport,Night out,Cosy", "Dia a dia,Social,Esporte,Noite,Confortável"],
    cas_leaveTitle: ["Leave without saving?", "Sair sem salvar?"],
    cas_leaveText: ["The changes you made will be lost.", "As mudanças que você fez serão perdidas."],
    cas_leave: ["Leave", "Sair"],
    cas_stay: ["Keep editing", "Continuar editando"],
    cas_saving: ["Saving…", "Salvando…"],
    cas_notSaved: ["Couldn't save your look — try again.", "Não deu para salvar seu visual — tente de novo."],
    cas_loading: ["Getting ready…", "Preparando…"],
    cas_welcome: ["Create your look", "Crie seu visual"],
    cas_welcomeText: [
      "How you'll look in town. You can change it at any wardrobe.",
      "Como você vai aparecer na cidade. Dá para mudar em qualquer armário.",
    ],
    cas_enterTown: ["Into town", "Para a cidade"],
    cas_npcTitle: ["Townsperson's look", "Visual do morador"],
    cas_wear: ["Put on", "Vestir"],
    cas_wearTitle: ["Put on an outfit", "Vestir uma roupa"],
    cas_noOutfits: [
      "No outfits saved yet — change your look first.",
      "Nenhuma roupa salva — mude seu visual primeiro.",
    ],
    cas_spin: ["Spin", "Girar"],
  },
  "cas",
);
