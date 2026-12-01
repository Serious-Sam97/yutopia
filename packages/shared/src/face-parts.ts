// Plan 139 — the face's parts and the premade faces made of them (The Sims' and GTA's way): only the look screen and
// its pictures use them, so they live off the page (a module of the shared index of their own: the page's bundle keeps
// none of it).
import { FACE_AXES, type FaceAxis, type FaceGenes } from "./avatar.ts";

/** (plan 139) each part of the face in a few named shapes, as The Sims' and GTA's — eyes almond, hooded, monolid…;
 *  a Roman nose, a Greek one, a button; full lips, a cupid's bow, a pout; pointed ears, square, lobed — each only its
 *  own part's axes (the look screen's region pages show them as tiles; a premade face is one of each). */
export type FacePart = "head" | "eyes" | "brows" | "nose" | "mouth" | "jaw" | "ears";
export const FACE_PARTS: Record<FacePart, Record<string, FaceGenes>> = {
  head: {
    oval: { fHeadLong: 0.5, fHeadSquare: -0.6, fHeadHeart: 0.3, fFaceFat: -0.3, fCheekBones: 0.4 },
    round: { fHeadSquare: -1.8, fHeadLong: -0.8, fFaceFat: 0.9, fCheekFull: 0.8 },
    square: { fHeadSquare: 1.9, fHeadWide: 0.6, fFaceFat: -0.2 },
    heart: { fHeadHeart: 1.9, fCheekBones: 1, fForehead: -0.3 },
    pear: { fHeadHeart: -1.8, fCheekFull: 0.6, fFaceFat: 0.3 },
    long: { fHeadLong: 1.3, fHeadWide: -0.9, fFaceFat: -0.6 },
    wide: { fHeadWide: 1.5, fHeadLong: -0.6, fCheekBones: 0.6 },
    sculpted: { fCheekBones: 2.2, fCheekFull: -1.2, fFaceFat: -1.2, fCheekUp: 0.9 },
  },
  eyes: {
    almond: { fEyeTilt: 1.2, fEyeOpen: -0.6, fEyeFold: 0.6 },
    round: { fEyeSize: 1.2, fEyeOpen: 0.8 },
    hooded: { fEyeFold: 2.4, fEyeOpen: -1.2, fEyeSize: -0.3 },
    monolid: { fEpicanthus: 2.4, fEyeFold: 1.5, fEyeOpen: -0.9, fEyeTilt: 0.6 },
    downturned: { fEyeTilt: -2, fEyeFold: 0.9 },
    upturned: { fEyeTilt: 1.6, fEpicanthus: 0.6, fEyeOpen: -0.3 },
    wideset: { fEyeSpacing: 1.8, fEyeSize: 0.6 },
    closeset: { fEyeSpacing: -1.4, fEyeSize: -0.3, fEyeUp: 0.3 },
  },
  brows: {
    high: { fBrowH: 1.5, fBrowAngle: 0.3 },
    low: { fBrowH: -1.5 },
    arched: { fBrowAngle: 2, fBrowH: 0.6 },
    stern: { fBrowAngle: -2, fBrowH: -0.6 },
    heavy: { fBrowRidge: 2, fBrowH: -0.9 },
    soft: { fBrowRidge: -1.5, fBrowAngle: 0.6, fBrowH: 0.3 },
  },
  nose: {
    button: { fNoseL: -1.3, fNoseTip: 1.1, fNoseW: -0.5, fNoseTipW: 0.5 },
    roman: { fNoseHump: 1.8, fNoseL: 0.9, fNoseTip: -0.6, fNoseCurve: 0.9 },
    greek: { fNoseGreek: 2.4, fNoseHump: -0.6, fNoseBridge: 0.6 },
    broad: { fNoseW: 1.3, fNostrilW: 1.5, fNostrils: 0.8, fNoseBridge: 0.9, fNoseTipW: 0.9 },
    narrow: { fNoseW: -1.8, fNostrilW: -1.5, fNoseBridge: -1.5, fNoseL: 0.6 },
    upturned: { fNoseTip: 2, fNoseCurve: -1.8, fNoseL: -0.6 },
    hooked: { fNoseCurve: 1.8, fNoseTip: -1.3, fNoseHump: 1.1, fNoseOut: 0.6 },
    flat: { fNoseOut: -1.8, fNoseBridge: 1.5, fNostrilW: 1.5, fNoseL: -0.6 },
  },
  mouth: {
    full: { fLipUpper: 1.8, fLipLower: 2.2, fUpperLipH: 0.9, fLowerLipH: 0.9 },
    thin: { fLipUpper: -1.8, fLipLower: -1.5, fUpperLipH: -1.2 },
    wide: { fMouthW: 1.6, fMouthCorners: 0.6 },
    small: { fMouthW: -1, fLipLower: 0.6, fCupid: 0.9 },
    bow: { fCupid: 2.4, fLipUpper: 1.2, fUpperLipH: 0.9 },
    smiling: { fMouthCorners: 2, fMouthW: 0.6 },
    downturned: { fMouthCorners: -1.8, fLipLower: 0.6 },
    pout: { fMouthOut: 1.5, fLipLower: 1.8, fLipUpper: 1.2, fMouthW: -0.6 },
  },
  jaw: {
    square: { fJawW: 1.8, fJawAngle: 0.9, fChinH: 0.3 },
    pointed: { fJawW: -1.1, fChinPoint: 1.3, fChinOut: 0.4 },
    strong: { fJawW: 1.2, fChinOut: 1.4, fChinH: 0.6 },
    soft: { fJawW: -0.6, fChinOut: -0.6, fChinH: -0.6, fJawAngle: -0.9 },
    cleft: { fChinCleft: 2.4, fJawW: 0.9, fChinOut: 0.6 },
    angular: { fJawAngle: 2, fJawW: 1.2, fChinH: 0.6 },
    round: { fJawAngle: -1.5, fJawW: -0.3, fChinPoint: -0.6 },
  },
  ears: {
    small: { fEarSize: -1.5 },
    big: { fEarSize: 1.4 },
    out: { fEarOut: 1.4 },
    flat: { fEarOut: -1.5 },
    pointed: { fEarPoint: 2, fEarUp: 0.5 },
    round: { fEarPoint: -1.4, fEarSquare: -0.4 },
    square: { fEarSquare: 1.5 },
    lobes: { fEarLobe: 2.4 },
  },
};
const PART_ORDER: FacePart[] = ["head", "eyes", "brows", "nose", "mouth", "jaw", "ears"];
/** A face of one shape for each part (head, eyes, brows, nose, mouth, jaw, ears — in that order), each `k` of the
 *  way (a whole face of every part at full reads as a caricature: three quarters stay each part's, and a face). */
export function faceOfParts(names: readonly string[], k = 1): FaceGenes {
  const out: FaceGenes = {};
  PART_ORDER.forEach((part, i) => {
    for (const [a, v] of Object.entries(FACE_PARTS[part][names[i]] ?? {})) out[a as FaceAxis] = (v ?? 0) * k;
  });
  return out;
}
export const PREMADE_K = 0.75;

/** (plan 139) premade faces to start from, twenty for the man and twenty for the woman, as The Sims' premade heads —
 *  each of its own parts: head, eyes, brows, nose, mouth, jaw, ears (FACE_PARTS), no two alike in more than half.
 *  Whole faces (an axis left out is the middle: what's pictured is what's worn); age and firmness are the person's. */
export const PREMADE_PARTS: Record<"man" | "woman", Record<string, readonly string[]>> = {
  man: {
    classic: ["oval", "almond", "low", "greek", "wide", "square", "flat"],
    sculpted: ["sculpted", "hooded", "heavy", "narrow", "thin", "angular", "small"],
    boyish: ["round", "round", "high", "button", "bow", "soft", "out"],
    rugged: ["square", "hooded", "heavy", "roman", "thin", "cleft", "big"],
    gentle: ["oval", "downturned", "soft", "upturned", "full", "round", "round"],
    lean: ["long", "closeset", "arched", "narrow", "small", "angular", "flat"],
    roman: ["long", "almond", "stern", "roman", "thin", "strong", "small"],
    broad: ["wide", "round", "low", "broad", "full", "square", "big"],
    dreamy: ["oval", "hooded", "soft", "greek", "pout", "soft", "lobes"],
    sharp: ["heart", "upturned", "stern", "narrow", "thin", "pointed", "pointed"],
    noble: ["long", "wideset", "high", "greek", "bow", "strong", "flat"],
    friendly: ["wide", "round", "arched", "broad", "smiling", "round", "lobes"],
    stern: ["square", "closeset", "heavy", "hooked", "downturned", "angular", "small"],
    heartthrob: ["sculpted", "almond", "low", "narrow", "full", "cleft", "flat"],
    hawk: ["long", "hooded", "stern", "hooked", "thin", "cleft", "square"],
    stocky: ["wide", "hooded", "heavy", "flat", "wide", "square", "big"],
    lively: ["oval", "wideset", "high", "upturned", "smiling", "soft", "big"],
    angular: ["sculpted", "monolid", "stern", "narrow", "small", "angular", "pointed"],
    calm: ["pear", "downturned", "soft", "broad", "pout", "round", "lobes"],
    cheeky: ["round", "upturned", "arched", "button", "wide", "pointed", "out"],
  },
  woman: {
    timeless: ["oval", "almond", "arched", "greek", "bow", "pointed", "flat"],
    delicate: ["heart", "round", "high", "button", "small", "pointed", "small"],
    chiselled: ["sculpted", "almond", "stern", "narrow", "full", "angular", "flat"],
    feline: ["heart", "upturned", "arched", "narrow", "pout", "pointed", "pointed"],
    sweet: ["round", "round", "soft", "upturned", "bow", "round", "small"],
    elegant: ["long", "hooded", "high", "greek", "thin", "strong", "flat"],
    sultry: ["oval", "hooded", "arched", "narrow", "full", "soft", "lobes"],
    strong: ["square", "almond", "heavy", "roman", "wide", "strong", "square"],
    bright: ["oval", "round", "high", "button", "smiling", "soft", "out"],
    heart: ["heart", "wideset", "arched", "upturned", "full", "pointed", "round"],
    doe: ["heart", "wideset", "soft", "button", "full", "round", "small"],
    regal: ["long", "almond", "high", "roman", "full", "angular", "lobes"],
    pixie: ["round", "upturned", "high", "upturned", "small", "pointed", "pointed"],
    smiley: ["round", "upturned", "arched", "broad", "smiling", "round", "out"],
    serene: ["oval", "downturned", "soft", "greek", "pout", "soft", "lobes"],
    almond: ["oval", "monolid", "low", "flat", "full", "round", "small"],
    soft: ["pear", "round", "soft", "broad", "full", "round", "round"],
    bold: ["sculpted", "upturned", "stern", "hooked", "wide", "strong", "big"],
    porcelain: ["heart", "closeset", "high", "narrow", "bow", "pointed", "flat"],
    natural: ["pear", "downturned", "low", "button", "wide", "soft", "square"],
  },
};
const premades: Partial<Record<"man" | "woman", Record<string, FaceGenes>>> = {};
/** A gender's premade faces, made of their parts (made when first asked: a value made where the module loads isn't
 *  shaken off the page by the bundler — this one is, when only the look screen asks). */
export function premadeFaces(g: "man" | "woman"): Record<string, FaceGenes> {
  premades[g] ??= Object.fromEntries(Object.entries(PREMADE_PARTS[g]).map(([k, v]) => [k, faceOfParts(v, PREMADE_K)]));
  return premades[g];
}

/** A premade as worn: every axis it leaves out in the middle, the age and firmness kept as they were. */
export function premadeFace(p: FaceGenes, keep: { old?: number; muscle?: number } = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const k of FACE_AXES) out[k] = p[k] ?? 0;
  out.old = keep.old ?? 0;
  out.muscle = keep.muscle ?? 0;
  return out;
}
