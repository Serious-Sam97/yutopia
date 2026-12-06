// Plan 73, phase 4.2 — the life look's people, per avatar: tools/art/life/build_person.py's two people
// (person-man / person-woman, each with its slim and broad bodies as morph targets) made into the person
// an avatar is.
//
//   lifeBase(gender, renderer)   the file, loaded once: where each of our joints stands, every part's
//                                geometry with its skin's joints renumbered into chars/rig.ts's JOINTS
//                                order (the two eyes after them), its finished material; the extras
//                                (the skin's mean colour, the hair's and brows', each body's joint
//                                offsets)
//   lifeBody(base, avatar)       that person as this avatar: their body's rest joints and morph
//                                weights, the skin in their colour, the hair and brows in theirs, the
//                                outfit's top, bottom and shoes in theirs (the geometry shared by all;
//                                only the materials their own)
//   lifeGender(avatar, seed)     who they are drawn as: masculine the man, feminine the woman
//                                (neutral, retired 2026-11-27, is the man)
//   lifeArms(part)               a part cut to the arms (first person's hands)
//   lifeWornNow(base, avatar, r) what an avatar wears (phase 5.4: their wardrobe's slots), its garments'
//                                files loaded (a file each, only those worn; null till they're in) —
//                                lifeBody's `worn` dresses them, the skin under them hidden

import { type AvatarLayers, weightOf } from "@yutopia/shared";
import {
  type BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  FloatType,
  FrontSide,
  type Material,
  Matrix3,
  MeshDepthMaterial,
  MeshDistanceMaterial,
  MeshPhysicalMaterial,
  type MeshStandardMaterial,
  NoColorSpace,
  type Object3D,
  RGBAFormat,
  ShaderChunk,
  SkinnedMesh,
  SRGBColorSpace,
  type Texture,
  Triangle,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { asset } from "@/lib/asset";
import { capCut } from "../chars/capcut";
import { CHAIN_SEG, type ChainRest, chainRest, guideLocks } from "../chars/hair-chains";
import { JOINTS, type JointName, PARENT } from "../chars/rig";
import { HAIR_UNIFORMS } from "./hair-pass";
import { lifeKTX2, loadLifeGLTF } from "./life-assets";
import { libMaterial, libStats } from "./life-matlib";
import { LIBRARY, type MatId } from "./life-matlib-list";
import {
  bodyIndex,
  DETAILS,
  detailLevels,
  FOLD_BY_FABRIC,
  foldPiece,
  isHair,
  liftOf,
  offsetPiece,
  patternOf,
  patternPiece,
  plainPiece,
  roleOf,
  SEWN_CLOTH,
  SHOE_WEAVE,
  tuckedPositions,
  WEAVE_BY_FABRIC,
  WEAVE_DEPTH_BY_FABRIC,
  type WearLm,
  type WearPattern,
  type WearSpec,
  wornNames,
} from "./life-wear";
import { bodySuffix } from "./look-mode";
import type { Piece, Shader } from "./yulit";

/** Bones beyond chars/rig.ts's 31: each eye, under the head, turned by the gaze. */
/** (plan 77 phase 6) each hand bone's knuckles — the middle and the tip of the fingers, the index and the
 *  thumb (build_person.py KNUCKLES): a curl shared down them (chars/model.ts setPose) */
export const KNUCKLES = [
  ...(["L", "R"] as const).flatMap((S) =>
    (["fingers", "index", "thumb"] as const).flatMap((j) => [`${j}2${S}`, `${j}3${S}`] as const),
  ),
  // (plan 78 phase 2) five fingers: "fingers" the middle alone, the ring and the little their own three
  // bones each, off the wrist (build_person.py KNUCKLES: the same order)
  ...(["L", "R"] as const).flatMap((S) =>
    (["ring", "little"] as const).flatMap((j) => [`${j}${S}`, `${j}2${S}`, `${j}3${S}`] as const),
  ),
  // (plan 78 phase 3) and each forearm's twist, half way down it, off the elbow: a palm turned by the
  // forearm, shared along it (chars/model.ts shareTwist)
  "forearmL" as const,
  "forearmR" as const,
];
export type Knuckle = (typeof KNUCKLES)[number];
export const EXTRA = ["eyeL", "eyeR", ...KNUCKLES] as const;
export type BoneName = JointName | (typeof EXTRA)[number];
export const ALL_BONES: readonly BoneName[] = [...JOINTS, ...EXTRA];
/** A knuckle's parent: the middle's the hand bone's, the tip's the middle; the ring's and the little's
 *  base the wrist; a forearm's twist the elbow. */
export const knuckleParent = (k: Knuckle): JointName | Knuckle => extraParent(k) as JointName | Knuckle;
/** (the same, by name: chars/model.ts builds the bones without this module) */
export function extraParent(k: string): string {
  if (k.startsWith("forearm")) return `elbow${k.slice(-1)}`;
  if (k.includes("3")) return k.replace("3", "2");
  if (k.includes("2")) return k.replace("2", "");
  return `wrist${k.slice(-1)}`;
}
export const parentOf = (b: BoneName): BoneName | null =>
  b === "eyeL" || b === "eyeR"
    ? "head"
    : (KNUCKLES as readonly string[]).includes(b)
      ? knuckleParent(b as Knuckle)
      : PARENT[b as JointName];

/** How far the file's arms hang out from straight down (build_person.py ARM_OUT: the two must agree). */
export const ARM_OUT = (9 * Math.PI) / 180;

// how far the eyes turn at the gaze's ±1 (rad): across, and up or down
export const EYE_YAW = 0.38;
export const EYE_PITCH = 0.22;

export type LifeGender = "man" | "woman";
export type LifeBuild = "slim" | "regular" | "broad";

export interface LifePart {
  /** the file's: body, clothes, shoes, hair, brows, lashes, eyes */
  name: string;
  geometry: BufferGeometry;
  material: Material;
  /** its morph targets' names → index (blink, talk, smile, slim, broad — those it has) */
  morphs: Record<string, number>;
  /** (plan 134) a sewn garment's: the body's places it hides from every eye (x, y, z in m) */
  hides?: Float32Array;
  /** (plan 142) long loose hair's chains at rest (chars/hair-chains.ts) */
  chains?: ChainRest;
  /** (plan 134) and the body's places it draws further in: x, y, z, depth (m) */
  tucks?: Float32Array;
  /** (plan 134) and the skin round its armpits it covers: x, y, z, side (1 L, 2 R) */
  lifts?: Float32Array;
  /** (plan 134 phase 4) joints its file places itself (a made shoe's lace knots), where they stand */
  joints?: Partial<Record<BoneName, Vector3>>;
}

export interface LifeBase {
  gender: LifeGender;
  /** (plan 131) which body: "mh" (MakeHuman's, plan 73) or "bs" (Blender Studio's over a MakeHuman cage) */
  kind: "mh" | "bs";
  /** where each joint stands, the regular body (metres, the person facing +z, feet at y 0) */
  at: Record<BoneName, Vector3>;
  /** each other body's joint offsets from `at` */
  bodies: Partial<Record<LifeBuild, Partial<Record<BoneName, [number, number, number]>>>>;
  /** linear colours the file was painted in: the skin texture's mean, the hair's and the brows' */
  skinMean: Color;
  hairRgb: Color;
  browRgb: Color;
  parts: LifePart[];
  height: number;
  /** (phase 5) the garments' cut rules and the landmarks they're cut by — the body says what each of its
   *  vertices is, so what's worn hides the skin under it */
  wear: Record<string, WearSpec>;
  wearLm: WearLm;
  /** the garments made, a file each (public/life/wear-<who>/<name>.glb) */
  wearFiles: string[];
  /** the body's geometry per outfit (the skin under it dropped), shared by everyone in it */
  outfits: Map<string, BufferGeometry>;
}

// ── the skin's light and the eyes' colour (plan 73 4.4) ──────────────────────────────────────────

// Skin: the light wraps a little past where it falls off — the red the farthest: light goes into skin
// and comes out a little further on, warm — a skin-only change to the physical model's direct light
// (its highlight and sheen as before). The lamps' (diffuse only, look/life-lamps.ts) wrap the same.
const SKIN_GLSL = `
const vec3 LIFE_SKIN_WRAP = vec3( 0.46, 0.22, 0.15 );
vec3 lifeSkinDiffuse( const in IncidentLight directLight, const in vec3 geometryNormal, const in PhysicalMaterial material ) {
	float nl = dot( geometryNormal, directLight.direction );
	vec3 wrapped = saturate( ( vec3( nl ) + LIFE_SKIN_WRAP ) / ( 1.0 + LIFE_SKIN_WRAP ) );
	return wrapped * directLight.color * BRDF_Lambert( material.diffuseContribution );
}
void RE_Direct_Skin( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	ReflectedLight own = ReflectedLight( vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ), vec3( 0.0 ) );
	RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, own );
	reflectedLight.directSpecular += own.directSpecular;
	reflectedLight.directDiffuse += lifeSkinDiffuse( directLight, geometryNormal, material );
}
void RE_Direct_SkinLamp( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	reflectedLight.directDiffuse += lifeSkinDiffuse( directLight, geometryNormal, material );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Skin
#define RE_Direct_Lamp RE_Direct_SkinLamp
`;
/** The skin's own part of its material (the room's light after it: yulit's `base`). */
export const SKIN_PIECE: Piece = {
  key: "life-skin",
  patch(sh: Shader) {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <lights_physical_pars_fragment>",
      `#include <lights_physical_pars_fragment>\n${SKIN_GLSL}`,
    );
  },
};

// Hair (plan 74 phase 4): its light runs along the strands — a band across them, not a blob. Two shifted
// lobes along the strand's direction (Kajiya-Kay, as hair cards are lit): a near-white one, and a wider
// one in the hair's own colour, broken up strand to strand; the diffuse wrapped a little (light comes
// through hair). The strand's direction: the texture's v (the cards' and the cap's run along it), from
// the UVs' derivatives.
const HAIR_GLSL = `
vec3 lifeHairT = vec3( 0.0, 1.0, 0.0 );
float lifeHairJit = 0.5;
float lifeHairSpec( vec3 T, vec3 H, float e ) {
	float th = dot( T, H );
	return pow( sqrt( max( 0.0, 1.0 - th * th ) ), e );
}
void RE_Direct_Hair( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float nl = dot( geometryNormal, directLight.direction );
	float wrap = saturate( ( nl + 0.35 ) / 1.35 );
	reflectedLight.directDiffuse += wrap * directLight.color * BRDF_Lambert( material.diffuseContribution );
	vec3 H = normalize( directLight.direction + geometryViewDir );
	vec3 T1 = normalize( lifeHairT + geometryNormal * 0.12 );
	vec3 T2 = normalize( lifeHairT - geometryNormal * 0.18 );
	float lit = smoothstep( -0.1, 0.35, nl );
	// (the near lobe warmed by the hair's colour too: white, it laid pale grey streaks over brown hair)
	vec3 s1 = mix( vec3( 0.035 ), material.diffuseContribution * 0.18, 0.6 ) * lifeHairSpec( T1, H, 110.0 );
	vec3 s2 = material.diffuseContribution * 0.45 * lifeHairSpec( T2, H, 24.0 ) * ( 0.6 + 0.8 * lifeHairJit );
	reflectedLight.directSpecular += ( s1 + s2 ) * directLight.color * lit;
}
void RE_Direct_HairLamp( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float nl = dot( geometryNormal, directLight.direction );
	reflectedLight.directDiffuse += saturate( ( nl + 0.35 ) / 1.35 ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Hair
#define RE_Direct_Lamp RE_Direct_HairLamp
`;
// ── fur shells (plan 74, the technique samples) ─────────────────────────────────────────────────────

/** A fur shell: one of a stack of layers over a beard or a scalp (hair.py `_make_shells`: each vertex's
 *  `_shell` its layer 0…1 and the density there). Round strand sections cut out of it — thinner and fewer
 *  the higher, leaning down the face (`lean`), a cell `density` strands a decimetre, `thick` across one
 *  at the root — a little darker there, each strand its own shade (one flat colour read as felt). The
 *  third of `_shell`: how tall the hair is there (a fade's sides short: the layers' strands end lower).
 *  Grown wider as a strand gets smaller than a pixel (else they shimmered away at a distance). */
function shellPiece(density: number, lean: number, thick = 0.4): Piece {
  return {
    key: `life-shell-${density}-${lean}-${thick}`,
    patch(sh: Shader) {
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec3 _shell;\nvarying vec3 vShell;\nvarying vec2 vShellUv;",
        )
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShell = _shell;\nvShellUv = uv;");
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vShell;
varying vec2 vShellUv;
float lifeSH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }`,
        )
        // (lit as the head's hair is, along the strands — down the face, its v: flat, it read as felt)
        .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${HAIR_GLSL}`)
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
{
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
	vec2 st0 = dFdx( vShellUv ), st1 = dFdy( vShellUv );
	vec3 B = cross( q1, normal ) * st0.y + cross( normal, q0 ) * st1.y;
	if ( dot( B, B ) > 1e-12 ) lifeHairT = normalize( B - normal * dot( B, normal ) );
	lifeHairJit = lifeSH( floor( vShellUv * ${density.toFixed(1)} ) + 9.1 );
}`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
{
	float t = vShell.x, dens = vShell.y;
	vec2 g = vShellUv * ${density.toFixed(1)};
	g.y += ${lean.toFixed(2)} * t;
	vec2 cell = floor( g );
	vec2 f = fract( g ) - 0.5 - ( vec2( lifeSH( cell ), lifeSH( cell + 7.1 ) ) - 0.5 ) * 0.5;
	float len = 0.4 + 0.6 * lifeSH( cell + 5.7 );
	float r = mix( ${thick.toFixed(2)}, 0.07, clamp( t / len, 0.0, 1.0 ) ) + 0.5 * clamp( fwidth( g.x ) - 0.35, 0.0, 1.0 );
	if ( lifeSH( cell + 3.3 ) > dens * 1.15 || t > len || length( f * vec2( 1.0, 0.7 ) ) > r ) discard;
	diffuseColor.rgb *= mix( 0.7, 1.2, t / len ) * ( 0.8 + 0.4 * lifeSH( cell + 9.1 ) );
}`,
        );
    },
  };
}

/** A made style's cap or shell (hair.py: the style file's part without a suffix — a card style's cap,
 *  a locs shell); not MakeHuman's CC0 hairs, whole meshes under the wardrobe's names (plan 75: braids,
 *  crew, slick, pixie) — strand-lit hair, not a cap. */
const CARD_CAP = /^wear-hair-(?!(?:braids|crew|slick|pixie)$)[a-z]+$/;

/** The hair's own part of its material: its light along the strands (above). */
function hairPiece(cols: number, bend: number): Piece {
  return {
    key: `life-hair-${cols}-${bend}`,
    patch(sh: Shader) {
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${HAIR_GLSL}`)
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
#ifdef USE_MAP
{
	// (the strand's direction: along the texture's v, by the UVs' own derivatives — three's tangent frame)
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
	vec2 st0 = dFdx( vMapUv ), st1 = dFdy( vMapUv );
	vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
	vec3 B = q1p * st0.y + q0p * st1.y;
	if ( dot( B, B ) > 1e-12 ) lifeHairT = normalize( B - normal * dot( B, normal ) );
	lifeHairJit = fract( sin( floor( vMapUv.x * 512.0 ) * 12.9898 ) * 43758.5453 );
	// (a card's normal bent across it, as round as a lock of hair — flat, each card caught one even
	// highlight, and rows of them read as blocks; its column of the atlas is a quarter across)
	vec3 side = normalize( cross( lifeHairT, normal ) );
	normal = normalize( normal + side * ( fract( vMapUv.x * ${cols.toFixed(1)} ) - 0.5 ) * ${bend.toFixed(2)} );
}
#endif`,
        );
    },
  };
}
/** Cards: the atlas four columns across. */
export const HAIR_PIECE = hairPiece(4, 1.4);

// ── groomed hair (plan 132): cards on the strand sheet, and the scalp's painted hairline ────────────────

/** The strand sheet's tiles across (tools/art/life/bake_strands.py COLS). */
const SHEET_COLS = 16;

/** (plan 132) The strand sheets every groomed card samples — public/life/hair/strands-<kind>.ktx2 (straight, curly),
 *  data not colour — each loaded once. */
const sheets = new Map<string, Promise<Texture | null>>();
const sheetsIn = new Map<string, Texture>();
export function hairSheet(renderer: WebGLRenderer, kind: string): Promise<Texture | null> {
  let p = sheets.get(kind);
  if (!p) {
    p = lifeKTX2(renderer)
      .then((l) => l.loadAsync(asset(`/life/hair/strands-${kind}.ktx2`)))
      .then((t) => {
        t.colorSpace = NoColorSpace;
        t.anisotropy = 4;
        sheetsIn.set(kind, t);
        return t as Texture;
      })
      .catch(() => {
        sheets.delete(kind);
        return null;
      });
    sheets.set(kind, p);
  }
  return p;
}

/** Groomed hair's light (plan 132): along the strands, three ways as real hair takes it — the shine off its
 *  surface (white, shifted toward the root), the second highlight through it and back (its own colour, shifted
 *  toward the tip, broken strand by strand) and the light through it from behind (its colour, where the tuft is
 *  thin) — each dimmed inside the tuft (the sheet's depth: the strands behind are in the others' shadow). */
const GROOM_GLSL = `
vec3 lifeHairT = vec3( 0.0, 1.0, 0.0 );
float lifeHairJit = 0.5;
// (plan 142: where on the head its clump is, a few centimetres across, and how near its tip — set by its sheet)
float lifeHairClump = 0.5;
float lifeHairTip = 0.0;
float lifeHairSpec( vec3 T, vec3 H, float e ) {
	float th = dot( T, H );
	return pow( sqrt( max( 0.0, 1.0 - th * th ) ), e );
}
// (plan 142's look pass, after RDR2: the shine one band waving across the locks — each lock's highlight shifted along
// it by its clump, a little by its strand. Before, each strand's shine was its own brightness (×0.45–1.45 at random) and
// the coloured lobe ~7× the hair's own light: where the light struck along the hair — over the nape and the shoulders —
// it read as a grey speckled band, the wall seeming to show through. The white shine off the outer strands only,
// narrow; the coloured one through them broader, dimmer inside. The lamps' too: indoors at night it had none)
vec3 lifeGroomShine( vec3 L, vec3 N, vec3 V, vec3 base, float nl ) {
	vec3 H = normalize( L + V );
	float sh = 0.08 * ( lifeHairClump - 0.5 ) + 0.03 * ( lifeHairJit - 0.5 );
	vec3 T1 = normalize( lifeHairT + N * ( 0.10 + sh ) );
	vec3 T2 = normalize( lifeHairT - N * ( 0.18 + sh ) );
	float outer = smoothstep( 0.35, 1.0, lifeGroomDepth );
	vec3 sR = mix( vec3( 1.0, 0.96, 0.9 ) * 0.09, base * 0.6, 0.3 ) * lifeHairSpec( T1, H, 110.0 ) * outer;
	vec3 sTRT = base * 0.55 * lifeHairSpec( T2, H, 26.0 ) * ( 0.85 + 0.3 * lifeHairJit ) * mix( 0.6, 1.2, lifeHairClump ) * mix( 0.35, 1.0, lifeGroomDepth );
	return ( sR + sTRT ) * smoothstep( -0.15, 0.3, nl ) * LIFE_GROOM_SHINE;
}
void RE_Direct_Groom( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float nl = dot( geometryNormal, directLight.direction );
	float self = mix( 0.55, 1.0, lifeGroomDepth );
	vec3 base = material.diffuseContribution;
	reflectedLight.directDiffuse += saturate( ( nl + 0.5 ) / 1.5 ) * self * directLight.color * BRDF_Lambert( base );
	reflectedLight.directSpecular += lifeGroomShine( directLight.direction, geometryNormal, geometryViewDir, base, nl ) * directLight.color;
	// (the light through it from behind: where the tuft is thin, and most at the tips)
	float back = pow( saturate( dot( - directLight.direction, geometryViewDir ) ), 4.0 );
	reflectedLight.directDiffuse += base * 0.9 * back * ( 1.0 - 0.6 * lifeGroomDepth ) * mix( 0.6, 1.4, lifeHairTip ) * directLight.color;
}
void RE_Direct_GroomLamp( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float nl = dot( geometryNormal, directLight.direction );
	reflectedLight.directDiffuse += saturate( ( nl + 0.5 ) / 1.5 ) * mix( 0.5, 1.0, lifeGroomDepth ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
	reflectedLight.directSpecular += lifeGroomShine( directLight.direction, geometryNormal, geometryViewDir, material.diffuseContribution, nl ) * directLight.color;
}
#undef RE_Direct
#define RE_Direct RE_Direct_Groom
#define RE_Direct_Lamp RE_Direct_GroomLamp
`;

/** Groomed cards (plan 132): the sheet is data — R the strand's id, G root→tip, B depth in its tuft, A
 *  coverage — coloured here: their colour, darker at the root and inside the tuft, each strand its own shade;
 *  lit along the strand (its direction the sheet's v), a card's normal bent across it as round as a lock. */
/** (plan 142) long loose hair's chains, set per person just before their hair's drawn (LifeLook): each chain point's
 *  offset from where the head carries it (their own space, m — chars/hair-chains.ts), how many chains; none: 0. */
const NO_CHAINS = new DataTexture(new Float32Array(4), 1, 1, RGBAFormat, FloatType);
NO_CHAINS.needsUpdate = true;
export const GROOM_CHAINS = {
  lifeChains: { value: NO_CHAINS as Texture },
  lifeChainN: { value: 0 },
};
export function groomChains(tex: Texture | null, n: number): void {
  GROOM_CHAINS.lifeChains.value = tex ?? NO_CHAINS;
  GROOM_CHAINS.lifeChainN.value = tex ? n : 0;
}

/** (plan 142) The chains' declarations in a groomed card's vertex shader: its groom data, the chains, and a card point
 *  p moved by chain k's point i — its offset, where the head carries it, its lock's turn there. */
const CHAIN_PARS = `attribute vec4 _groom;
uniform sampler2D lifeChains;
uniform float lifeChainN;
vec3 lifeChainAt( sampler2D tx, int i, int k, vec3 p ) {
	vec3 d = texelFetch( tx, ivec2( 3 * i, k ), 0 ).xyz;
	vec3 t = texelFetch( tx, ivec2( 3 * i + 1, k ), 0 ).xyz;
	vec4 q = texelFetch( tx, ivec2( 3 * i + 2, k ), 0 );
	vec3 v = p - t;
	v += 2.0 * cross( q.xyz, cross( q.xyz, v ) + q.w * v );
	return t + d + v;
}`;
/** (plan 142) Long loose hair moved by its lock's chain — between the two chains it lies between, at how far down it
 *  is from where it leaves the head; after the skin, in their own space. `normal`: its normal turned too (not in
 *  the shadow's pass, which has none). */
function chainMove(normal: boolean): string {
  return `if ( lifeChainN > 0.5 && _groom.g > 0.0 ) {
	ivec2 sz = textureSize( lifeChains, 0 );
	int cm = sz.x / 3;
	float c = _groom.r * lifeChainN;
	float ca = floor( c + 0.001 );
	float wc = clamp( c - ca, 0.0, 1.0 );
	int ka = int( mod( ca, lifeChainN ) );
	int kb = int( mod( ca + 1.0, lifeChainN ) );
	float f = min( _groom.g / ${CHAIN_SEG.toFixed(4)}, float( cm - 1 ) );
	int i0 = min( int( floor( f ) ), cm - 2 );
	float wf = clamp( f - float( i0 ), 0.0, 1.0 );
	vec3 pa = mix( lifeChainAt( lifeChains, i0, ka, transformed ), lifeChainAt( lifeChains, i0 + 1, ka, transformed ), wf );
	vec3 pb = wc > 0.0 ? mix( lifeChainAt( lifeChains, i0, kb, transformed ), lifeChainAt( lifeChains, i0 + 1, kb, transformed ), wf ) : pa;
	transformed = mix( pa, pb, wc );${
    normal
      ? `
	// (its normal turned as its lock: turned flat across the air, lit as it lay and faded as edge on by the old one —
	// a light speckled band over the shoulders)
	#ifndef FLAT_SHADED
	vec4 qn = normalize( mix( texelFetch( lifeChains, ivec2( 3 * i0 + 2, ka ), 0 ), texelFetch( lifeChains, ivec2( 3 * i0 + 5, ka ), 0 ), wf ) + vec4( 0.0, 0.0, 0.0, 1e-6 ) );
	vec3 no = transpose( normalMatrix ) * vNormal;
	no += 2.0 * cross( qn.xyz, cross( qn.xyz, no ) + qn.w * no );
	vNormal = normalize( normalMatrix * no );
	#endif`
      : ""
  }
}`;
}

/** (plan 142's look pass) Groomed hair's shadow where its chains hang it, not where the head alone carries it: three's
 *  own depth (sun, spot) and distance (lamps) materials with the chains' move — the hair's map and cut copied onto
 *  them per draw by three; the chains set by the mesh's onBeforeShadow. One each for every groomed mesh. */
function groomShadow<M extends MeshDepthMaterial | MeshDistanceMaterial>(m: M, key: string): M {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, GROOM_CHAINS);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\n${CHAIN_PARS}`)
      .replace("#include <skinning_vertex>", `#include <skinning_vertex>\n${chainMove(false)}`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}
export const GROOM_DEPTH = groomShadow(new MeshDepthMaterial(), "life-groom-depth");
export const GROOM_DISTANCE = groomShadow(new MeshDistanceMaterial(), "life-groom-distance");

export const GROOM_PIECE: Piece = groomPiece(1);
/** (the face's hair — brows, lashes — its shine dimmed: tiny and dark, white glints read as grey flecks) */
export const GROOM_FACE_PIECE: Piece = groomPiece(0.25);
function groomPiece(shine: number): Piece {
  return {
    key: `life-groom-${shine}`,
    patch(sh: Shader) {
      // (its shadows looked up 1.5 cm out along its normal: the cards a few millimetres over each other shadowed
      // each other in stripes across every strand — acne. The head's and a hat's shadow still fall on it)
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <shadowmap_vertex>",
          ShaderChunk.shadowmap_vertex.replace(/(\w+LightShadows\[ i \]\.shadowNormalBias)/g, "( $1 + 0.015 )"),
        )
        // (plan 133: where on the head, at rest — the clumps' light and dark move with it)
        .replace(
          "#include <common>",
          `#include <common>
varying vec3 vGroomP;
${CHAIN_PARS}`,
        )
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvGroomP = position;")
        // (plan 142: long loose hair moved by its lock's chain — between the two chains it lies between, at how far down
        // it is from where it leaves the head; after the skin, in their own space)
        .replace("#include <skinning_vertex>", `#include <skinning_vertex>\n${chainMove(true)}`);
      Object.assign(sh.uniforms, GROOM_CHAINS);
      // (plan 132 F5b: drawn by the hair pass, tested against the frame's own depth — its target has none of it)
      Object.assign(sh.uniforms, HAIR_UNIFORMS);
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
float lifeGroomDepth = 1.0;
float lifeGroomId = 0.5;
varying vec3 vGroomP;
float lifeGH( vec3 i ) { return fract( sin( dot( i, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float lifeGN( vec3 p ) {
	vec3 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( lifeGH( i ), lifeGH( i + vec3( 1, 0, 0 ) ), f.x ), mix( lifeGH( i + vec3( 0, 1, 0 ) ), lifeGH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( lifeGH( i + vec3( 0, 0, 1 ) ), lifeGH( i + vec3( 1, 0, 1 ) ), f.x ), mix( lifeGH( i + vec3( 0, 1, 1 ) ), lifeGH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
uniform sampler2D lifeHairDepth;
uniform vec2 lifeHairFull;
uniform vec2 lifeHairAt;
uniform float lifeHairOn;`,
        )
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
if ( lifeHairOn > 0.5 && gl_FragCoord.z > texture2D( lifeHairDepth, ( gl_FragCoord.xy + lifeHairAt ) / lifeHairFull ).x + 2e-6 ) discard;`,
        )
        .replace(
          "#include <lights_physical_pars_fragment>",
          `#include <lights_physical_pars_fragment>\n#define LIFE_GROOM_SHINE ${shine.toFixed(2)}\n${GROOM_GLSL}`,
        )
        .replace(
          "#include <map_fragment>",
          `#ifdef USE_MAP
{
	vec4 s = texture2D( map, vMapUv );
	lifeGroomDepth = s.b;
	lifeGroomId = s.r;
	float root = smoothstep( 0.0, 0.3, s.g );
	// (plan 133: deeper inside the tuft darker, each strand its own shade, and clumps a couple of centimetres
	// across lighter and darker — one even brown read as a painted sheet)
	float clump = lifeGN( vGroomP * 45.0 ) * 0.65 + lifeGN( vGroomP * 130.0 ) * 0.35;
	lifeHairClump = lifeGN( vGroomP * 14.0 );
	lifeHairTip = smoothstep( 0.6, 1.0, s.g );
	// (plan 142: the strands inside a tuft darker still — the look pass)
	diffuseColor.rgb *= mix( 0.45, 1.0, s.b ) * mix( 0.62, 1.0, root ) * ( 0.8 + 0.4 * s.r ) * ( 0.74 + 0.4 * clump ) * mix( 1.0, 1.15, smoothstep( 0.55, 1.0, s.g ) );
	// (plan 142's look pass: each strand a little fuller — near, cut by coverage, the long hair's locks read as a net of
	// single strands with the wall through them)
	diffuseColor.a *= 1.0 - pow( 1.0 - s.a, 2.5 );
	// (the user's, 12-01: the strands thin out over their last few centimetres — ending at full strength, every lock's
	// end read hard, cut out of card)
	diffuseColor.a *= 1.0 - 0.5 * smoothstep( 0.8, 1.0, s.g );
	// (a card seen edge on fades out: turned to the eye it drew as a hard black line on the silhouette)
	diffuseColor.a *= smoothstep( 0.04, 0.22, abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ) );
}
#endif`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
#ifdef USE_MAP
{
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
	vec2 st0 = dFdx( vMapUv ), st1 = dFdy( vMapUv );
	vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
	vec3 B = q1p * st0.y + q0p * st1.y;
	if ( dot( B, B ) > 1e-12 ) lifeHairT = normalize( B - normal * dot( B, normal ) );
	lifeHairJit = lifeGroomId;
	// (both faces of a card lit as its outer one: turned to the eye, a card's back read as a dark patch)
	normal *= faceDirection;
	vec3 side = normalize( cross( lifeHairT, normal ) );
	normal = normalize( normal + side * ( fract( vMapUv.x * ${SHEET_COLS.toFixed(1)} ) - 0.5 ) * 0.2 );
}
#endif`,
        );
    },
  };
}

/** The scalp under groomed hair (plan 132, F4a): the head's skin in their hair's colour where it grows — its
 *  density the vertex colour's red, soft at the hairline — broken into fine strands combed down the head (its
 *  UVs: round the head, up it). Blended over the skin, behind the cards. */
export const SCALP_PIECE: Piece = {
  key: "life-scalp",
  patch(sh: Shader) {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vScalpUv;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvScalpUv = uv;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nvarying vec2 vScalpUv;\nfloat lifeSc( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }",
      )
      .replace(
        "#include <color_fragment>",
        `{
	float d = vColor.r;
	float col = floor( vScalpUv.x * 1600.0 );
	float row = floor( vScalpUv.y * 60.0 + lifeSc( vec2( col, 3.0 ) ) * 7.0 );
	float s = lifeSc( vec2( col, row ) );
	// (the hairline's strands thin out as it fades: fewer of them, not fainter)
	float strand = step( 1.0 - d * 1.25, s );
	diffuseColor.rgb *= 0.62 + 0.25 * lifeSc( vec2( col, 9.0 ) );
	// (thinning to the hairline softly as well as by fewer strands: all-or-nothing strands at a temple read as
	// stubble dots)
	diffuseColor.a *= mix( ( 0.35 + 0.5 * strand ) * smoothstep( 0.0, 0.7, d ), 0.92, smoothstep( 0.7, 1.0, d ) ) * smoothstep( 0.02, 0.25, d );
}`,
      );
  },
};

// ── a beard on the skin (plan 74 phase 5) ─────────────────────────────────────────────────────────

/** The beards painted on the skin, in the order the body file carries their densities (`_bearda` full,
 *  boxed, stubble; `_beardb` moustache, goatee, chinstrap; `_beardc` muttonchops — GLTFLoader lowercases
 *  the file's `_BEARDA`…). */
const BEARDS = ["full", "boxed", "stubble", "mustache", "goatee", "chinstrap", "muttonchops"];

/** A beard painted on the skin: its density (the body's own, per vertex: soft at every edge) in strokes
 *  of hair combed down (a noise long down the face and fine across, in the rest place), darker and
 *  rougher where it grows; stubble a fainter, finer shadow. `then` the skin's own piece. */
export function beardPiece(style: string, color: Color, then: Piece | null, grown = false): Piece {
  const i = BEARDS.indexOf(style);
  const w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (i >= 0) w[i] = 1;
  const u = {
    lifeBeardW: { value: w },
    lifeBeardC: { value: color },
    // (plan 133: a beard grown in its design brings its own base, by its own outline: none painted under it — the
    // old one reached higher up the cheeks, a pale band over the beard)
    lifeBeardK: { value: style === "stubble" ? 0.75 : grown ? 0.0 : 1.0 },
  };
  return {
    key: `life-beard${then ? `+${then.key}` : ""}`,
    patch(sh: Shader, r) {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
attribute vec3 _bearda;
attribute vec3 _beardb;
attribute vec3 _beardc;
uniform float lifeBeardW[ 9 ];
varying float vBeardD;
varying vec3 vBeardP;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
vBeardD = dot( _bearda, vec3( lifeBeardW[ 0 ], lifeBeardW[ 1 ], lifeBeardW[ 2 ] ) )
	+ dot( _beardb, vec3( lifeBeardW[ 3 ], lifeBeardW[ 4 ], lifeBeardW[ 5 ] ) )
	+ dot( _beardc, vec3( lifeBeardW[ 6 ], lifeBeardW[ 7 ], lifeBeardW[ 8 ] ) );
vBeardP = position;`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform vec3 lifeBeardC;
uniform float lifeBeardK;
varying float vBeardD;
varying vec3 vBeardP;
float lifeBH( vec3 i ) { return fract( sin( dot( i, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float lifeBN( vec3 p ) {
	vec3 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( lifeBH( i ), lifeBH( i + vec3( 1, 0, 0 ) ), f.x ), mix( lifeBH( i + vec3( 0, 1, 0 ) ), lifeBH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( lifeBH( i + vec3( 0, 0, 1 ) ), lifeBH( i + vec3( 1, 0, 1 ) ), f.x ), mix( lifeBH( i + vec3( 0, 1, 1 ) ), lifeBH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
float lifeBeardCover = 0.0;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
if ( vBeardD > 0.01 ) {
	// strokes: long down the face, fine across (metres, the rest place); a finer grain over them
	float st = lifeBN( vBeardP * vec3( 650.0, 150.0, 650.0 ) );
	float gr = lifeBN( vBeardP * 1800.0 );
	float c = smoothstep( 0.1, 0.65, vBeardD ) * ( 0.5 + 0.5 * st ) + vBeardD * 0.3 * gr;
	lifeBeardCover = clamp( c * lifeBeardK, 0.0, 1.0 );
	diffuseColor.rgb = mix( diffuseColor.rgb, lifeBeardC * ( 0.7 + 0.6 * st ), lifeBeardCover * 0.88 );
}`,
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.85, lifeBeardCover );",
        );
      then?.patch(sh, r);
    },
  };
}

/** Eye colours, as common as they are (a person's by the seed from their name: the avatar has none). */
const IRISES: [number, string][] = [
  [0.34, "#3a2416"], // dark brown
  [0.2, "#5e3a20"], // brown
  [0.12, "#6e5a2e"], // hazel
  [0.08, "#4a6040"], // green
  [0.14, "#46647f"], // blue
  [0.07, "#62707a"], // grey
  [0.05, "#7a5a2a"], // amber
];

// (plan 131: the faces' code lives in @yutopia/shared — the editor's page reads it without three)
export { FACE_AXES, faceCode, faceGenes, faceOf } from "@yutopia/shared";

export function irisOf(seed: number): Color {
  let x = ((seed >>> 0) % 1000) / 1000;
  for (const [p, hex] of IRISES) {
    if (x < p) return new Color(hex);
    x -= p;
  }
  return new Color(IRISES[0][1]);
}

/** The eyes' own part: the grey iris (build_person.py grey_iris) in the person's colour (`lifeIris`, set by
 *  whoever owns the material — chars/life.ts — else a brown). `at`: the two irises' centres and radius. */
export function eyePiece(at: number[]): Piece {
  const [u1, v1, u2, v2, r] = at;
  const f = (x: number) => x.toFixed(4);
  return {
    key: "life-eye",
    patch(sh: Shader) {
      sh.uniforms.lifeIris ??= { value: new Color("#5e3a20") };
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 lifeIris;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
#ifdef USE_MAP
{
	float d = min( distance( vMapUv, vec2( ${f(u1)}, ${f(v1)} ) ), distance( vMapUv, vec2( ${f(u2)}, ${f(v2)} ) ) );
	float k = 1.0 - smoothstep( ${f(r * 0.94)}, ${f(r * 1.06)}, d );
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * lifeIris * 2.2, k );
}
#endif`,
        );
    },
  };
}

/** The mouth's own part: the teeth and the tongue darker the farther back they are (a mouth's shade,
 *  which the room's light and the AO don't give a few millimetres in) — `front`: the front teeth's z. */
export function mouthPiece(front: number): Piece {
  const f = (x: number) => x.toFixed(4);
  return {
    key: `life-mouth${f(front)}`,
    patch(sh: Shader) {
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vLifeMouth;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>\nvLifeMouth = smoothstep( ${f(front - 0.05)}, ${f(front - 0.004)}, position.z );`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vLifeMouth;")
        .replace(
          "#include <color_fragment>",
          "#include <color_fragment>\ndiffuseColor.rgb *= mix( 0.18, 1.0, vLifeMouth );",
        );
    },
  };
}

/** Put a material's own piece on it alone (the benches, unlit by a room): the world's people get it as
 *  yulit's `base` (chars/life.ts). */
export function givePiece(m: Material, piece: Piece): void {
  m.userData.lifePiece = piece;
  m.onBeforeCompile = (sh, r) => piece.patch(sh, r);
  m.customProgramCacheKey = () => piece.key;
}

// ── the materials' finish (the painted style: plan 73 phase 0b's polish) ─────────────────────────

function finish(name: string, mat: MeshStandardMaterial, hasColour: boolean, iris: number[] | null): Material {
  let out: MeshStandardMaterial = mat;
  if (name === "body") {
    out = new MeshPhysicalMaterial({
      map: mat.map,
      vertexColors: hasColour,
      roughness: 0.52,
      metalness: 0,
      specularIntensity: 0.55,
      sheen: 0.55,
      sheenColor: new Color(1, 0.72, 0.62),
      sheenRoughness: 0.55,
      envMapIntensity: 0.9,
    });
    mat.dispose();
    givePiece(out, SKIN_PIECE);
  } else if (/^wear-(hair|beard|brows|lashes)(-.+)?-groom$/.test(name)) {
    // (plan 132) groomed cards on the strand sheet — data, not a colour (no sRGB decoding)
    // (no plain specular: the sky's reflection off it, the physical model's, laid a grey sheen over the top —
    // its shine is its own, along the strands)
    out = new MeshPhysicalMaterial({ map: mat.map, roughness: 0.7, metalness: 0, specularIntensity: 0 });
    if (out.map) out.map.colorSpace = NoColorSpace;
    mat.dispose();
    // (plan 133: a beard too — coarse, matte face hair: full shine read as grey patches over it)
    (out as MeshPhysicalMaterial).envMapIntensity = /^wear-(brows|lashes|beard)-/.test(name) ? 0.08 : 0.3;
    givePiece(out, /^wear-(brows|lashes|beard)-/.test(name) ? GROOM_FACE_PIECE : GROOM_PIECE);
  } else if (/^wear-(hair|beard)-.+-scalp$/.test(name)) {
    out = new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, specularIntensity: 0.2 });
    mat.dispose();
    (out as MeshPhysicalMaterial).envMapIntensity = 0.2;
    givePiece(out, SCALP_PIECE);
  } else if (isHair(name)) {
    out = new MeshPhysicalMaterial({
      map: mat.map,
      roughness: 0.6,
      metalness: 0,
      sheen: 0.25,
      sheenColor: new Color(0.9, 0.8, 0.7),
      sheenRoughness: 0.5,
    });
    mat.dispose();
    // (plan 74: no sheen, little of the sky — at grazing angles and facing up they lit the strands in pale
    // patches)
    const hair = out as MeshPhysicalMaterial;
    hair.sheen = 0;
    hair.envMapIntensity = 0.25;
    hair.specularIntensity = 0.35;
    if (CARD_CAP.test(name)) {
      // (a card style's cap: under the cards, plain and rough — lit along its strands too, it shone through
      // them as a smooth band)
      hair.roughness = 0.85;
    } else if (!/-shell$/.test(name) && (!/beard/.test(name) || /-(cards|groom)$/.test(name)))
      givePiece(out, HAIR_PIECE);
    // (plan 74: lit along the strands; not a beard's — it's painted over the skin, and phase 5's)
  } else if (name === "eyes") {
    // wet: a clear coat over a softer eye (the whole eye a mirror read glassy), the light's glint on it
    out = new MeshPhysicalMaterial({
      map: mat.map,
      roughness: 0.32,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.2,
    });
    mat.dispose();
    if (iris) givePiece(out, eyePiece(iris));
  } else if (name === "teeth") {
    // ivory, not the texture's blue-white; little of the sky's light gets into a mouth
    mat.roughness = 0.35;
    mat.color.setRGB(0.8, 0.75, 0.66);
    mat.envMapIntensity = 0.35;
  } else if (name === "tongue") {
    mat.roughness = 0.5;
    mat.color.setRGB(0.72, 0.62, 0.62);
    mat.envMapIntensity = 0.35;
  } else if (!/lashes|brows/.test(name)) mat.roughness = Math.max(mat.roughness, 0.75);
  // hair and the eyes' corneas: cut out by their alpha, softly (alpha to coverage on the antialiased
  // frame: no sorting, no flicker on strands); the lashes too. Brows: truly see-through, drawn last.
  if (/^wear-(hair|beard)-.+-scalp$/.test(name)) {
    // (plan 132: the scalp's hairline, blended over the skin, under the cards)
    out.transparent = true;
    out.alphaTest = 0;
    out.depthWrite = false;
    out.side = FrontSide;
  } else if (/-shell$/.test(name)) {
    // (a fur shell: no texture, its strands cut out in the shader; solid, outward only)
    out.map = null;
    out.transparent = false;
    out.alphaTest = 0;
    out.depthWrite = true;
    out.side = FrontSide;
    givePiece(
      out,
      /stubble/.test(name)
        ? shellPiece(320, 0.05, 0.15)
        : /buzz|fade/.test(name)
          ? shellPiece(140, 0.25)
          : shellPiece(110, 0.6),
    );
  } else if (/beard/.test(name) && !/-(cards|groom)$/.test(name)) {
    // a beard: one layer of painted hair over the skin, blended (plan 73's; plan 74's are cards, below) — cut out, its soft edge went hard and
    // jagged without multisampling (the composer's frame)
    out.transparent = true;
    out.alphaTest = 0;
    out.depthWrite = false;
    out.side = DoubleSide;
  } else if (/hair|lashes|beard|brows-groom/.test(name)) {
    // (plan 74 phase 1) the core, cut at half: its soft fringe is a second, blended draw (softEdgeMesh).
    // Alpha to coverage needed a multisampled frame, and High's and Medium's aren't (+4.6 ms in the lobby
    // multisampled): there it fell back to a hard one-bit cut — the stair-stepped hairlines
    out.transparent = false;
    out.alphaToCoverage = false;
    out.alphaTest = 0.5;
    out.depthWrite = true;
    out.side = DoubleSide;
  } else if (/eyes/.test(name)) {
    out.transparent = false;
    out.alphaToCoverage = true;
    out.alphaTest = 0.02;
    out.depthWrite = true;
  } else if (name === "brows") {
    out.transparent = true;
    out.alphaTest = 0;
    out.depthWrite = false;
    out.side = DoubleSide;
  }
  if (name === "clothes" || name === "shoes") out.vertexColors = name === "clothes";
  // (the far person: its colours by what each vertex is, coloured by the avatar — farPiece)
  if (name === "far") {
    out.vertexColors = true;
    out.roughness = 0.8;
  }
  return out;
}

// ── groomed hair under a hat (plan 132) ──────────────────────────────────────────────────────────────

const pressed = new WeakMap<BufferGeometry, Map<string, BufferGeometry>>();
/** (plan 161 phase 3) a pressed hair's place in `pressed` — out of it when it's let go (doneWithOutfit took its
 *  attributes off and left it there: the next under that hat drew no hair) */
const pressedIn = new WeakMap<BufferGeometry, { m: Map<string, BufferGeometry>; key: string }>();
/** Hair under a hat: each vertex over its brim pulled toward the head's middle until it's inside the hat — the
 *  hat's inner surface, round the middle in 16 × 10 directions, the nearest of its vertices each way, 4 mm in.
 *  Under the brim it's left as it is (hair out under a cap); a band over the brim blends the two. Cached a hair
 *  and a hat. */
export function hatPressed(g: BufferGeometry, hat: LifePart[]): BufferGeometry {
  const key = hat.map((h) => h.name).join(",");
  let m = pressed.get(g);
  if (!m) {
    m = new Map();
    pressed.set(g, m);
  }
  const had = m.get(key);
  if (had) return had;
  const hv: Vector3[] = [];
  for (const h of hat) {
    const pa = h.geometry.getAttribute("position");
    for (let i = 0; i < pa.count; i++) hv.push(new Vector3(pa.getX(i), pa.getY(i), pa.getZ(i)));
  }
  if (!hv.length) return g;
  let brim = Number.POSITIVE_INFINITY;
  const c = new Vector3();
  for (const v of hv) {
    brim = Math.min(brim, v.y);
    c.add(v);
  }
  c.divideScalar(hv.length);
  c.y = brim + 0.03;
  // (plan 134 phase 4: finer, and further in — a made hat's crown is snug, and the hair's tips came through its top)
  const NA = 32;
  const NE = 16;
  const cell = (d: Vector3) => {
    const az = Math.atan2(d.x, d.z);
    const el = Math.atan2(d.y, Math.hypot(d.x, d.z));
    const ia = Math.min(NA - 1, Math.floor(((az + Math.PI) / (2 * Math.PI)) * NA));
    const ie = Math.min(NE - 1, Math.max(0, Math.floor(((el + Math.PI / 2) / Math.PI) * NE)));
    return ia * NE + ie;
  };
  const rin = new Float32Array(NA * NE).fill(Number.POSITIVE_INFINITY);
  const d = new Vector3();
  for (const v of hv) {
    if (v.y < brim + 0.004) continue;
    d.subVectors(v, c);
    const k = cell(d);
    rin[k] = Math.min(rin[k], d.length());
  }
  // (a cell the hat's points miss — round its crown's pole, between its rings — takes its neighbours': left out, the
  // hair there wasn't pressed and came through the crown's top)
  for (let pass = 0; pass < 4; pass++) {
    const was = rin.slice();
    for (let ia = 0; ia < NA; ia++)
      for (let ie = 0; ie < NE; ie++) {
        const k = ia * NE + ie;
        if (Number.isFinite(was[k])) continue;
        let best = Number.POSITIVE_INFINITY;
        for (const [da, de] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const je = ie + de;
          if (je < 0 || je >= NE) continue;
          best = Math.min(best, was[((ia + da + NA) % NA) * NE + je]);
        }
        rin[k] = best;
      }
  }
  const out = g.clone();
  const pa = out.getAttribute("position") as BufferAttribute;
  const p = new Vector3();
  for (let i = 0; i < pa.count; i++) {
    p.set(pa.getX(i), pa.getY(i), pa.getZ(i));
    const up = (p.y - (brim - 0.015)) / 0.025;
    if (up <= 0) continue;
    d.subVectors(p, c);
    const r = d.length();
    const lim = rin[cell(d)] - 0.005;
    if (!Number.isFinite(lim) || r <= lim) continue;
    const k = Math.min(1, up);
    p.copy(c).addScaledVector(d, (r + (lim - r) * k) / r);
    pa.setXYZ(i, p.x, p.y, p.z);
  }
  pa.needsUpdate = true;
  out.computeBoundingSphere();
  m.set(key, out);
  pressedIn.set(out, { m, key });
  return out;
}

// ── the hair's soft edge (plan 74 phase 1) ────────────────────────────────────────────────────────

/** Parts drawn twice: the core cut at half its alpha (opaque, writing depth), then the soft edge. */
export const hasSoftEdge = (name: string): boolean =>
  name === "lashes" ||
  (isHair(name) && !/-(shell|scalp)$/.test(name) && (!/beard/.test(name) || /-(cards|groom)$/.test(name)));

/** The soft edge's material: the core's, blended, writing no depth. Where it falls on the core it lays
 *  the same colour over itself (no change); past it, the fringe fades into what's behind. The core's
 *  shader pieces come along (`copy` leaves `onBeforeCompile` behind). */
export function softEdgeMaterial(core: Material): Material {
  const m = core.clone();
  m.userData = { ...core.userData };
  m.onBeforeCompile = core.onBeforeCompile;
  m.customProgramCacheKey = core.customProgramCacheKey;
  m.transparent = true;
  m.depthWrite = false;
  m.alphaTest = 0.01;
  m.alphaToCoverage = false;
  return m;
}

/** The soft edge's mesh beside `core`: the same geometry, bones and face shapes (the same influences'
 *  array, so the face moves both), no shadow of its own. */
export function softEdgeMesh(core: SkinnedMesh, material: Material): SkinnedMesh {
  const e = new SkinnedMesh(core.geometry, material);
  e.name = `${core.name}-edge`;
  e.castShadow = false;
  e.receiveShadow = core.receiveShadow;
  e.frustumCulled = core.frustumCulled;
  e.boundingSphere = core.boundingSphere;
  e.renderOrder = core.renderOrder;
  e.morphTargetDictionary = core.morphTargetDictionary;
  e.morphTargetInfluences = core.morphTargetInfluences;
  e.bindMode = core.bindMode;
  e.bind(core.skeleton, core.bindMatrix);
  core.parent?.add(e);
  return e;
}

// ── the base: a file, once ──────────────────────────────────────────────────────────────────────

const srgb = (v: number[] | undefined, d: [number, number, number]) =>
  new Color().setRGB(...((v ?? d) as [number, number, number]), SRGBColorSpace);

/** A person's file made ready to dress: its joints, parts and extras. */
export async function loadLifeBase(url: string, renderer: WebGLRenderer, gender: LifeGender): Promise<LifeBase> {
  const gltf = await loadLifeGLTF(renderer, url);
  const scene = gltf.scene;
  scene.updateMatrixWorld(true);
  // the extras (the rig's node: build_person.py EXTRAS)
  let extras: {
    skin_mean?: number[];
    hair_rgb?: number[];
    brow_rgb?: number[];
    iris?: number[];
    bodies?: LifeBase["bodies"];
    wear?: Record<string, WearSpec>;
    wear_lm?: WearLm;
    wear_files?: string[];
    /** (plan 131) "blender-studio": the new body — its skin's alpha holds the old skin's detail */
    base?: string;
  } = {};
  scene.traverse((o: Object3D) => {
    const life = (o.userData as { life?: string }).life;
    if (life) extras = JSON.parse(life);
  });
  let found: SkinnedMesh | null = null;
  scene.traverse((o: Object3D) => {
    if ((o as SkinnedMesh).isSkinnedMesh && !found) found = o as SkinnedMesh;
  });
  if (!found) throw new Error(`${url}: no skinned mesh`);
  const at = {} as Record<BoneName, Vector3>;
  for (const b of (found as SkinnedMesh).skeleton.bones)
    if ((ALL_BONES as readonly string[]).includes(b.name)) at[b.name as BoneName] = b.getWorldPosition(new Vector3());
  // (plan 134 phase 4: the lace knots — a made shoe's file places its own; elsewhere at the ankles, nothing on them)
  const ownJoints: Partial<Record<BoneName, Vector3>> = {};
  for (const j of ["laceL", "laceR"] as const) {
    if (at[j]) ownJoints[j] = at[j].clone();
    else at[j] = (at[j === "laceL" ? "ankleL" : "ankleR"] ?? new Vector3()).clone();
  }
  for (const j of JOINTS) if (!at[j]) throw new Error(`${url}: no joint ${j}`);
  for (const e of ["eyeL", "eyeR"] as const) at[e] ??= at.head.clone();
  // (a file from before the knuckles: each at its hand bone — weighted nothing, it bends nothing)
  for (const k of KNUCKLES) at[k] ??= at[knuckleParent(k)].clone();
  // (plan 132) groomed hair's strand sheet — shared, loaded once — before its materials are made
  const sheetsNeeded = new Set<string>();
  scene.traverse((o: Object3D) => {
    if ((o as SkinnedMesh).isSkinnedMesh && /-groom$/.test(o.name.replace(/[._]\d+$/, "")))
      sheetsNeeded.add(String((o.userData as { sheet?: string }).sheet ?? "straight"));
  });
  for (const k of sheetsNeeded) await hairSheet(renderer, k);
  // (plan 162 phase 5) each part's far index — glb-lod.mts lod1: ~40% of its triangles over the same points
  const far1 = new Map<BufferGeometry, BufferAttribute>();
  const asks: Promise<void>[] = [];
  scene.traverse((o: Object3D) => {
    const m = o as SkinnedMesh;
    const n = m.isSkinnedMesh ? (m.geometry.userData as { lod1?: unknown }).lod1 : undefined;
    if (typeof n === "number")
      asks.push(gltf.parser.getDependency("accessor", n).then((a: BufferAttribute) => void far1.set(m.geometry, a)));
  });
  await Promise.all(asks);
  const parts: LifePart[] = [];
  let top = 0;
  scene.traverse((o: Object3D) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    if (/-groom$/.test(m.name.replace(/[._]\d+$/, "")))
      (m.material as MeshStandardMaterial).map =
        sheetsIn.get(String((m.userData as { sheet?: string }).sheet ?? "straight")) ?? null;
    // (standing as drawn, their own place baked in; the shapes are offsets: turned, never moved)
    const g = m.geometry.clone();
    g.applyMatrix4(m.matrixWorld);
    const turn = new Matrix3().setFromMatrix4(m.matrixWorld);
    for (const a of g.morphAttributes.position ?? []) (a as BufferAttribute).applyMatrix3(turn);
    // (plan 173: a wink — blink's lids on her left side only, eased across the middle; made once a file, shared)
    const dict = { ...(m.morphTargetDictionary ?? {}) };
    if (dict.blink !== undefined && dict.wink === undefined) winkOf(g, dict);
    // its skin's joints renumbered into ours
    const order = m.skeleton.bones.map((b) => (ALL_BONES as readonly string[]).indexOf(b.name));
    const si = g.getAttribute("skinIndex") as BufferAttribute;
    const idx = new Uint16Array(si.count * 4);
    for (let i = 0; i < si.count * 4; i++) idx[i] = Math.max(0, order[si.array[i] as number]);
    g.setAttribute("skinIndex", new Uint16BufferAttribute(idx, 4));
    const f1 = far1.get(m.geometry);
    if (f1) setLifeLod1(g, f1);
    // (the user's, 12-01: a groom's colour is its locks' swing — phase, bend, how much — not a colour: its own name)
    let chains: ChainRest | undefined;
    if (/-groom$/.test(m.name.replace(/[._]\d+$/, "")) && g.getAttribute("color")) {
      g.setAttribute("_groom", g.getAttribute("color"));
      g.deleteAttribute("color");
      // (plan 142: long loose hair's chains — how many round the head, the groom's; each one's rest from its cards)
      const locks = Number((m.userData as { locks?: number }).locks ?? 0);
      // (the user's 12-01 "few bones": on a few guide chains round the body, each card blended between two — a chain a
      // lock fell apart into strands)
      if (locks > 0) {
        const K = guideLocks(g);
        if (K > 0) chains = chainRest(g, K, true) ?? undefined;
      }
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    // (the top from the rest positions alone: three's box grows by every shape's reach — plan 131's ages and
    // correctives would make a man 2.2 m tall)
    const pa = g.getAttribute("position");
    for (let i = 0; i < pa.count; i++) top = Math.max(top, pa.getY(i));
    // (the exporter's duplicates: "hair.001" → "hair_1")
    const name = m.name.replace(/[._]\d+$/, "");
    const material = finish(name, m.material as MeshStandardMaterial, !!g.getAttribute("color"), extras.iris ?? null);
    if (name === "body" && extras.base === "blender-studio") material.userData.lifeAge = true;
    if (name === "teeth" || name === "tongue") givePiece(material, mouthPiece(g.boundingBox?.max.z ?? 0));
    // (plan 134: a sewn garment's skin it hides, mm — sew.py hidden_skin — in its place as its geometry is)
    const places = (b64: unknown, stride: number): Float32Array | undefined => {
      if (typeof b64 !== "string") return undefined;
      const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const q = new Int16Array(raw.buffer, 0, Math.floor(raw.byteLength / 2));
      const out = new Float32Array(q.length);
      const v = new Vector3();
      for (let i = 0; i + stride - 1 < q.length; i += stride) {
        v.set(q[i] / 1000, q[i + 1] / 1000, q[i + 2] / 1000).applyMatrix4(m.matrixWorld);
        out[i] = v.x;
        out[i + 1] = v.y;
        out[i + 2] = v.z;
        if (stride > 3) out[i + 3] = q[i + 3] / (stride === 5 ? 1 : 1e5);
      }
      return out;
    };
    const ud = m.userData as { hides?: string; tucks?: string; lifts?: string };
    const hides = places(ud.hides, 3);
    const tucks = places(ud.tucks, 4);
    const lifts4 = places(ud.lifts, 5);
    // (lifts come as x, y, z, side, 0 — the side as is; kept as x, y, z, side)
    const lifts = lifts4
      ? Float32Array.from({ length: (lifts4.length / 5) * 4 }, (_, k) => lifts4[Math.floor(k / 4) * 5 + (k % 4)])
      : undefined;
    parts.push({
      name,
      geometry: g,
      material,
      // (the shapes' names are the file's: GLTFLoader keeps them on its mesh, not the geometry — and the wink made)
      morphs: dict,
      ...(hides ? { hides } : {}),
      ...(tucks ? { tucks } : {}),
      ...(lifts ? { lifts } : {}),
      ...(chains ? { chains } : {}),
      // (a made shoe's lace knots on its laces)
      ...(Object.keys(ownJoints).length && /^wear-shoes-.+-laces$/.test(name) ? { joints: ownJoints } : {}),
    });
  });
  socksUnder(parts);
  return {
    gender,
    kind: extras.base === "blender-studio" ? "bs" : "mh",
    at,
    bodies: extras.bodies ?? {},
    skinMean: srgb(extras.skin_mean, [0.7, 0.5, 0.4]),
    hairRgb: srgb(extras.hair_rgb, [0.2, 0.13, 0.08]),
    browRgb: srgb(extras.brow_rgb, [0.2, 0.13, 0.08]),
    parts,
    height: top,
    wear: extras.wear ?? {},
    wearLm: extras.wear_lm ?? {},
    wearFiles: extras.wear_files ?? [],
    outfits: new Map(),
  };
}

// The shoes' socks run up the shin (23 cm) and poked through tight trousers in the colour of the shoes:
// under trousers (the clothes reaching below the knee), the socks are cut off a little over the hem.
function socksUnder(parts: LifePart[]): void {
  const clothes = parts.find((p) => p.name === "clothes");
  const shoes = parts.find((p) => p.name === "shoes");
  const hem = clothes?.geometry.boundingBox?.min.y ?? 1;
  if (!shoes || hem > 0.2) return;
  const g = shoes.geometry;
  const pos = g.getAttribute("position");
  const index = g.getIndex();
  const n = index ? index.count : pos.count;
  const keep: number[] = [];
  for (let t = 0; t < n; t += 3) {
    const v = [0, 1, 2].map((k) => (index ? index.getX(t + k) : t + k));
    if (Math.min(...v.map((i) => pos.getY(i))) < hem + 0.04) keep.push(...v);
  }
  g.setIndex(keep);
}

const bases = new Map<string, Promise<LifeBase>>();
const basesIn = new Map<string, LifeBase>();

/** The man's or the woman's file, loaded once (the first renderer's loader: the same GPU's formats). */
export function lifeBase(gender: LifeGender, renderer: WebGLRenderer): Promise<LifeBase> {
  let p = bases.get(gender);
  if (!p) {
    p = loadLifeBase(asset(`/life/person-${gender}${bodySuffix(gender)}.glb`), renderer, gender);
    bases.set(gender, p);
    p.then(
      (b) => basesIn.set(gender, b),
      () => bases.delete(gender),
    );
  }
  return p;
}
/** The file if it's in (null meanwhile: asked for). */
export function lifeBaseNow(gender: LifeGender, renderer: WebGLRenderer): LifeBase | null {
  void lifeBase(gender, renderer);
  return basesIn.get(gender) ?? null;
}

const fars = new Map<string, Promise<LifePart>>();
const farsIn = new Map<string, LifePart>();
/** The far person if it's in (null meanwhile: asked for). */
export function lifeFarNow(gender: LifeGender, renderer: WebGLRenderer): LifePart | null {
  void lifeFar(gender, renderer);
  return farsIn.get(gender) ?? null;
}

/** The man's or the woman's far person (plan 73 4.5: one coarse mesh, no textures), loaded once. */
export function lifeFar(gender: LifeGender, renderer: WebGLRenderer): Promise<LifePart> {
  let p = fars.get(gender);
  if (!p) {
    p = loadLifeBase(asset(`/life/person-${gender}-far.glb`), renderer, gender).then((b) => {
      const far = b.parts.find((x) => x.name === "far");
      if (!far) throw new Error(`person-${gender}-far.glb: no far mesh`);
      return far;
    });
    fars.set(gender, p);
    p.then(
      (f) => farsIn.set(gender, f),
      () => fars.delete(gender),
    );
  }
  return p;
}

// (each garment's file, loaded once a gender: its parts, or null if it didn't load)
const garments = new Map<string, Promise<LifePart[] | null>>();
const garmentsIn = new Map<string, LifePart[] | null>();
function garment(base: LifeBase, name: string, renderer: WebGLRenderer): Promise<LifePart[] | null> {
  const gender = base.gender;
  // (plan 131: the new body's wardrobe, moved onto it — wear-<who>-bs)
  const dir = `${gender}${base.kind === "bs" ? "-bs" : ""}`;
  const key = `${dir}/${name}`;
  let p = garments.get(key);
  if (!p) {
    p = loadLifeBase(asset(`/life/wear-${dir}/${name}.glb`), renderer, gender).then(
      (b) => mergeMade(b.parts),
      (e) => {
        console.warn(`life wear: ${key} didn't load`, e);
        return null;
      },
    );
    garments.set(key, p);
    p.then((parts) => garmentsIn.set(key, parts));
  }
  return p;
}

/** (plan 134 phase 6) A made garment's own plain parts — a shoe's sole, stitching, trims, rubber and foxing, a hat's
 *  stitching and metal — drawn as one per kind of surface (its roughness and metalness), each part's colour on its
 *  points: a crowd of 20 drew 110 shoe parts and ~300 such in all, half the people's draws. Its laces (their own
 *  joints), a fur cuff (left off under long trousers), a lens and a bag (in their colours) stay their own; parts that
 *  don't share their attributes and shapes too. */
/** (plan 162 phase 5) A part's far index (its file's `lod1`), by its weights — the one attribute every copy made of it
 *  keeps as it was (a body cut by what's worn, a cloth lifted over another, the still shapes baked in, hair under a
 *  hat): over the same points, so any of them can draw it. */
const LOD1 = new WeakMap<object, BufferAttribute>();
function setLifeLod1(g: BufferGeometry, idx: BufferAttribute): void {
  const w = g.getAttribute("skinWeight");
  if (w) LOD1.set(w, idx);
}
export function lifeLod1(g: BufferGeometry): BufferAttribute | undefined {
  const w = g.getAttribute("skinWeight");
  return w ? LOD1.get(w) : undefined;
}

function mergeMade(parts: LifePart[]): LifePart[] {
  const MADE = /^wear-(shoes|hat|eyewear|extra)-[a-z]+-(?!bag$|lens$|laces$|fur$)[a-z]+$/;
  const groups = new Map<string, LifePart[]>();
  const out: LifePart[] = [];
  for (const p of parts) {
    const m = p.material as MeshStandardMaterial;
    const g = p.geometry;
    if (
      !MADE.test(p.name) ||
      !m.isMeshStandardMaterial ||
      (m as MeshPhysicalMaterial).isMeshPhysicalMaterial ||
      m.map ||
      m.transparent ||
      m.vertexColors ||
      g.getAttribute("color") ||
      p.hides ||
      p.tucks ||
      p.lifts ||
      p.joints
    ) {
      out.push(p);
      continue;
    }
    const key = [
      p.name.split("-").slice(0, 3).join("-"),
      m.metalness.toFixed(1),
      m.roughness.toFixed(1),
      m.side,
      !!g.getIndex(),
      Object.keys(g.attributes).sort().join(","),
      JSON.stringify(p.morphs),
      Object.entries(g.morphAttributes)
        .map(([k, v]) => `${k}:${v.length}`)
        .join(","),
    ].join("|");
    const had = groups.get(key);
    if (had) had.push(p);
    else groups.set(key, [p]);
  }
  let n = 0;
  for (const list of groups.values()) {
    // (its material made the merged one's — its own: cloned, the look's shader patch didn't come with it)
    const mat = list[0].material;
    if (list.length < 2 || parts.some((p) => p.material === mat && !list.includes(p))) {
      out.push(...list);
      continue;
    }
    const geos = list.map((p) => {
      const g = p.geometry.clone();
      const c = (p.material as MeshStandardMaterial).color;
      const rgb = new Float32Array(g.getAttribute("position").count * 3);
      for (let i = 0; i < rgb.length; i += 3) {
        rgb[i] = c.r;
        rgb[i + 1] = c.g;
        rgb[i + 2] = c.b;
      }
      g.setAttribute("color", new Float32BufferAttribute(rgb, 3));
      return g;
    });
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) {
      out.push(...list);
      continue;
    }
    // (plan 162 phase 5: its far index the parts', one after another — each part's points after the ones before)
    const f1s = list.map((p) => lifeLod1(p.geometry));
    if (f1s.every((f) => f)) {
      const all: number[] = [];
      let at = 0;
      list.forEach((p, k) => {
        const a = (f1s[k] as BufferAttribute).array;
        for (let j = 0; j < a.length; j++) all.push(a[j] + at);
        at += p.geometry.getAttribute("position").count;
      });
      setLifeLod1(merged, at > 65535 ? new Uint32BufferAttribute(all, 1) : new Uint16BufferAttribute(all, 1));
    }
    merged.morphTargetsRelative = list[0].geometry.morphTargetsRelative;
    const material = mat as MeshStandardMaterial;
    material.vertexColors = true;
    material.color.set(0xffffff);
    material.needsUpdate = true;
    for (const p of list) p.geometry.dispose();
    out.push({
      name: `${list[0].name.split("-").slice(0, 3).join("-")}-made${"abcdefghij"[n++ % 10]}`,
      geometry: merged,
      material,
      morphs: list[0].morphs,
    });
  }
  return out;
}

/** (plan 73 phase 11) What the garment cache and the material library hold — every garment file loaded once a gender and kept
 *  (bounded: the wardrobe's files): their count, the textures on their materials and their geometry's
 *  bytes, for the memory checker (e2e/memcheck.mts) to tell a cache filling from a leak. */
export function lifeHeld(): { files: number; textures: number; MB: number } {
  const tex = new Set<string>();
  let bytes = 0;
  for (const parts of garmentsIn.values())
    for (const p of parts ?? []) {
      for (const v of Object.values(p.material as unknown as Record<string, unknown>))
        if (v && typeof v === "object" && (v as { isTexture?: boolean }).isTexture)
          tex.add((v as { uuid: string }).uuid);
      for (const a of Object.values(p.geometry.attributes))
        bytes += (a.array as ArrayLike<number> & { byteLength: number }).byteLength;
      for (const list of Object.values(p.geometry.morphAttributes))
        for (const a of list) bytes += (a.array as ArrayLike<number> & { byteLength: number }).byteLength;
    }
  // (and the material library's maps, three a set, kept to its byte budget — life-matlib.ts)
  // (the game's renderer's: the memory checker counts that one's textures)
  const lib = libStats(
    (window as unknown as { __yutopia?: { tp?: { renderer?: WebGLRenderer } } }).__yutopia?.tp?.renderer,
  );
  return { files: garmentsIn.size, textures: tex.size + (lib?.ready ?? 0) * 3, MB: bytes / 1e6 };
}
if (typeof window !== "undefined") (window as unknown as { __lifeHeld?: typeof lifeHeld }).__lifeHeld = lifeHeld;
/** (plan 161 phase 8: the frame stats' memory by kind) every garment file's parts held, for `f` to count. */
export function eachHeldPart(f: (p: LifePart) => void) {
  for (const parts of garmentsIn.values()) for (const p of parts ?? []) f(p);
}

/** What someone wears (phase 5): the garments' and hair's names (wear.py GARMENTS, hair.py — "top-tee",
 *  "bottom-jeans", "shoes-sneakers", "hair-long", "beard-full"), their parts (each one's file); each
 *  slot's pattern and its second colour; the renderer that draws them in the library's cloth. */
export interface LifeWorn {
  names: string[];
  parts: LifePart[];
  patterns?: Partial<Record<"top" | "bottom" | "outer", { kind: WearPattern; color2: string }>>;
  /** (the benches) one pattern on every top */
  pattern?: WearPattern;
  renderer?: WebGLRenderer;
}

/** The files `names` need (an alias's its source's). */
const filesOf = (base: LifeBase, names: string[]) =>
  [...new Set(names.map((n) => base.wear[n]?.alias ?? n))].filter((n) => base.wearFiles.includes(n));

/** What an avatar wears, once each of its garments' files is in (null meanwhile: asked for). */
export function lifeWornNow(base: LifeBase, a: AvatarLayers, renderer: WebGLRenderer): LifeWorn | null {
  const names = wornNames(a, base.wear, base.wearFiles);
  const parts: LifePart[] = [];
  let waiting = false;
  for (const f of filesOf(base, names)) {
    void garment(base, f, renderer);
    const got = garmentsIn.get(`${base.gender}${base.kind === "bs" ? "-bs" : ""}/${f}`);
    if (got === undefined) waiting = true;
    else if (got) parts.push(...got);
  }
  if (waiting) return null;
  const pat = (k: string | undefined, c2: string | undefined) => ({ kind: patternOf(k), color2: c2 ?? "#2a2420" });
  return {
    names,
    parts,
    renderer,
    patterns: {
      top: pat(a.topPattern, a.topColor2),
      bottom: pat(a.bottomPattern, a.bottomColor2),
      outer: pat(a.outerPattern, a.outerColor2),
    },
  };
}

/** What an avatar wears (the benches: lifeWornNow, waited for). */
export async function lifeWorn(base: LifeBase, a: AvatarLayers, renderer: WebGLRenderer): Promise<LifeWorn | null> {
  if (!base.wearFiles.length) return null;
  await Promise.all(filesOf(base, wornNames(a, base.wear, base.wearFiles)).map((f) => garment(base, f, renderer)));
  return lifeWornNow(base, a, renderer);
}

/** `names` worn (the benches), once their files are in. */
export async function lifeWornOf(
  base: LifeBase,
  names: string[],
  renderer: WebGLRenderer,
  pattern?: WearPattern,
): Promise<LifeWorn> {
  const loaded = await Promise.all(filesOf(base, names).map((f) => garment(base, f, renderer)));
  return { names, parts: loaded.flatMap((p) => p ?? []), renderer, pattern };
}

// The outfits' geometries in use: how many bodies are drawn in each. Each is a geometry of its own to three — its
// own index, and its own copy of the shapes as a texture on the GPU (the body's ~1 MB) — so one no one wears any
// more is let go with the last of them (docs/plan/89-the-weight.md: every outfit anyone had worn was kept, a
// visitor's, every one tried on); made again if it's worn again.
// (plan 161 phase 3: the last SPARE pieces no one wears kept, the longest unworn let go first — someone gone a while
// and back, or the next in the same clothes, had theirs made again: ~100 ms in the frame each on an M4 Pro. A person
// is ~5 pieces (body, layers, pressed hair, an extra): ~20 people's; each its own index or positions, ≤ ~0.3 MB)
const outfitUsers = new Map<BufferGeometry, number>();
const SPARE = 96;
const spare = new Map<BufferGeometry, LifeBase>();
function wearOutfit(g: BufferGeometry) {
  spare.delete(g);
  outfitUsers.set(g, (outfitUsers.get(g) ?? 0) + 1);
}
function doneWithOutfit(base: LifeBase, g: BufferGeometry) {
  const n = (outfitUsers.get(g) ?? 1) - 1;
  if (n > 0) return void outfitUsers.set(g, n);
  outfitUsers.delete(g);
  spareOutfit(base, g);
}
function spareOutfit(base: LifeBase, g: BufferGeometry) {
  spare.delete(g);
  spare.set(g, base);
  for (const [og, ob] of spare) {
    if (spare.size <= SPARE) break;
    spare.delete(og);
    letOutfitGo(ob, og);
  }
}
function letOutfitGo(base: LifeBase, g: BufferGeometry) {
  for (const [k, v] of base.outfits) if (v === g) base.outfits.delete(k);
  const pi = pressedIn.get(g);
  if (pi && pi.m.get(pi.key) === g) pi.m.delete(pi.key);
  // (its arms' cut too — first person's hands)
  const arms = armCuts.get(g);
  armCuts.delete(g);
  for (const x of [g, arms]) {
    if (!x) continue;
    // (the attributes are the base's, everyone's: off it first, so only its own index and shapes go)
    for (const k of Object.keys(x.attributes)) x.deleteAttribute(k);
    x.morphAttributes = {};
    x.dispose();
  }
}

/** The body's geometry for an outfit: its own attributes, its index without the skin under it (and,
 *  wearing none of the made garments, under the file's own outfit). Cached on the base. */
function bodyFor(
  base: LifeBase,
  body: LifePart,
  names: string[],
  hides: Float32Array[] = [],
  tucks: Float32Array[] = [],
  lifts: Float32Array[] = [],
): BufferGeometry {
  const own = !names.some((n) => ["top", "bottom", "outer"].includes(roleOf(n)));
  const key = `${own ? "own|" : ""}${[...names].sort().join(",")}`;
  const had = base.outfits.get(key);
  if (had) return had;
  const g = body.geometry;
  const specs = names.map((n) => base.wear[n]).filter((x): x is WearSpec => !!x);
  const index = bodyIndex(g, specs, base.wearLm, own, undefined, undefined, hides);
  if (!index) return g;
  const out = new BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  // (plan 134: the skin under a sewn garment drawn a few mm in, so in a pose it stays under the cloth)
  const tucked = tuckedPositions(g, tucks);
  if (tucked) out.setAttribute("position", new Float32BufferAttribute(tucked, 3));
  // (plan 135: the armpits' skin not drawn — a layer of the garment's own cloth lies in its place: underLayer)
  const lift = liftOf(g, lifts);
  let drawn = index;
  if (lift) {
    drawn = [];
    for (let k = 0; k < index.length; k += 3)
      if (!(lift[index[k]] && lift[index[k + 1]] && lift[index[k + 2]]))
        drawn.push(index[k], index[k + 1], index[k + 2]);
  }
  out.morphAttributes = g.morphAttributes;
  out.morphTargetsRelative = g.morphTargetsRelative;
  out.setIndex(drawn);
  out.boundingBox = g.boundingBox;
  out.boundingSphere = g.boundingSphere;
  base.outfits.set(key, out);
  return out;
}

/** a garment's points that the arms move (more than half their skinning) */
function armOf(geo: BufferGeometry, over = 0.5): (i: number) => boolean {
  const si = geo.getAttribute("skinIndex");
  const sw = geo.getAttribute("skinWeight");
  const arm = new Set(
    ALL_BONES.map((b, i) => (/^(shoulder|elbow|wrist|forearm|fingers|thumb|index)/.test(b) ? i : -1)).filter(
      (i) => i >= 0,
    ),
  );
  return (i: number) => {
    if (!si || !sw) return false;
    let w = 0;
    for (let c = 0; c < 4; c++) if (arm.has(si.getComponent(i, c))) w += sw.getComponent(i, c);
    return w > over;
  };
}

/** (the wardrobe's fixes) What of an extra lies on what's worn — over the top and a coat (its `coat` shape takes it
 *  over thick ones; what that leaves under them, lifted): a necklace, a tie, a lanyard, a bag's strap, its stitching, a
 *  walkman's wire. The rest — a bag on its joint, a watch — is clear of it. */
function clothUnder(name: string): ("top" | "outer")[] {
  if (
    // (plan 152: the police's duty kit — its belt, badge and letters over the shirt and the vest)
    /^wear-extra-(necklace|tie|lanyard|duty)(-|$)/.test(name) ||
    // (and pieces merged by their shared material at load — "-made" and a letter: a satchel's strap with its buckles'
    // straps; by the strap's own name it was never fitted, and lay under a tee)
    /^wear-extra-[a-z]+-(strap|stitch|wire|made[a-j])$/.test(name) ||
    name === "wear-extra-backpack-metal"
  )
    return ["top", "outer"];
  return [];
}
/** How far over the cloth an extra lies (m) */
const OVER = 0.003;
/** the body's upright axis (m forward of the file's middle), and the most an extra is lifted out from it (m) */
const AXIS_Z = 0.01;
const LIFT_MAX = 0.025;
/** An extra over what's worn under it: each of its points under the cloth there (within 4 cm, under its surface by
 *  the cloth's normal) lifted to lie `OVER` above it. The extras were laid on the skin, and every top stands off it —
 *  13–32 mm at the chest: a necklace was inside a tee, a tie's blade and a bag's strap through a shirt. Cached on the
 *  base, as `layered`. */
function overWorn(base: LifeBase, part: LifePart, cloth: LifePart[], coat: number): BufferGeometry {
  const key = `${part.name}^${cloth
    .map((c) => c.name)
    .sort()
    .join(",")}@${coat.toFixed(3)}`;
  const had = base.outfits.get(key);
  if (had) return had;
  // (plan 161 phase 3: one that lies on nothing — a necklace over a tee's neckline — known too: it was searched for
  // again for everyone wearing it, every time)
  const flat = unlifted.get(base);
  if (flat?.has(key)) return part.geometry;
  const geo = liftedOver(base, part, cloth, coat, key);
  if (geo === part.geometry) {
    if (flat) flat.add(key);
    else unlifted.set(base, new Set([key]));
  }
  return geo;
}
const unlifted = new WeakMap<LifeBase, Set<string>>();
function liftedOver(base: LifeBase, part: LifePart, cloth: LifePart[], coat: number, key: string): BufferGeometry {
  const g = part.geometry;
  const pos = g.getAttribute("position");
  // (its own `coat` shape — out over thick clothes, coatOf — in first: lifted only by what that leaves under the cloth,
  // not both — a strap was 5 cm over a parka twice over — and its bag, which only the shape moves, kept to its strap)
  const ci = part.morphs.coat;
  const cm = coat > 0 && ci !== undefined ? g.morphAttributes.position?.[ci] : undefined;
  const rel = g.morphTargetsRelative;
  // (the cloth's points and normals in 2 cm cells)
  const CELL = 0.02;
  const cellKey = (x: number, y: number, z: number) => ((x + 256) * 512 + (y + 256)) * 512 + (z + 256);
  const grid = new Map<number, number[]>();
  for (const c of cloth) {
    const cp = c.geometry.getAttribute("position");
    const cn = c.geometry.getAttribute("normal");
    if (!cn) continue;
    // (not its sleeves: the arm's cloth hangs beside the trunk, over a strap at the flank — lifted out to it, the strap
    // bunched under the arm; and the armholes' too — carried by the arm a little: by half, they still lifted a strap at a narrow flank)
    const arm = armOf(c.geometry, 0.15);
    for (let i = 0; i < cp.count; i++) {
      if (arm(i)) continue;
      const x = cp.getX(i);
      const y = cp.getY(i);
      const z = cp.getZ(i);
      const k = cellKey(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));
      let row = grid.get(k);
      if (!row) {
        row = [];
        grid.set(k, row);
      }
      row.push(x, y, z, cn.getX(i), cn.getY(i), cn.getZ(i));
    }
  }
  // (each point's lift: under the cloth point nearest across the surface — within 1.5 cm, not round an edge: a necklace
  // above a tee's neckline is left on the skin — and only cloth facing out from the body there: a sleeve's inside, a
  // hood's, an armhole's side bent a strap sideways. Out from the body's upright axis, by as much as clears the cloth
  // along its own normal: the cloth's normals turn sharply at its seams, and a strap lifted along them folded)
  const n = pos.count;
  // (a tie: tieOver; a lanyard's card, photo and clip as one piece)
  if (/^wear-extra-tie(-|$)/.test(part.name) && (!cm || rel)) {
    // (the blade and its stitching moved alike: one hang a tie over the same cloth, kept with the base)
    const hk = key.slice(key.indexOf("^"));
    let hangs = TIE_HANGS.get(base);
    if (!hangs) {
      hangs = new Map();
      TIE_HANGS.set(base, hangs);
    }
    const geo = tieOver(g, cloth, coat, cm ?? null, hangs, hk);
    if (geo !== g) base.outfits.set(key, geo);
    return geo;
  }
  const rigid = /^wear-extra-lanyard-(card|photo|metal)$/.test(part.name);
  // (a strap across the body lies over the cloth where it hangs off it too: under a bust a tee stands 4–6 cm off, and a
  // satchel's strap there, searched 3 cm deep, stayed under it in pieces)
  const strap = /-(strap|made[a-j])$/.test(part.name);
  const deep = strap ? 0.07 : 0.03;
  const cap = strap ? 0.06 : LIFT_MAX;
  // (the cells searched round each point: as deep as it looks — two either way reached 4–6 cm, and a strap 7 cm under a
  // tee's front never found it)
  const reach = Math.ceil((deep + 0.02) / CELL);
  const LR = new Float32Array(n);
  const R = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rl = Math.hypot(x, z - AXIS_Z) || 1;
    const rx = x / rl;
    const rz = (z - AXIS_Z) / rl;
    R[i * 2] = rx;
    R[i * 2 + 1] = rz;
    // (where it is with its coat shape on)
    const ex = cm ? x + coat * (cm.getX(i) - (rel ? 0 : x)) : x;
    const ey = cm ? y + coat * (cm.getY(i) - (rel ? 0 : y)) : y;
    const ez = cm ? z + coat * (cm.getZ(i) - (rel ? 0 : z)) : z;
    const cx = Math.floor(ex / CELL);
    const cy = Math.floor(ey / CELL);
    const cz = Math.floor(ez / CELL);
    let best = 1e9;
    for (let a = -reach; a <= reach; a++)
      for (let b = -reach; b <= reach; b++)
        for (let c = -reach; c <= reach; c++) {
          const row = grid.get(cellKey(cx + a, cy + b, cz + c));
          if (!row) continue;
          for (let j = 0; j < row.length; j += 6) {
            const cos = row[j + 3] * rx + row[j + 5] * rz;
            if (cos < 0.2) continue;
            const dx = ex - row[j];
            const dy = ey - row[j + 1];
            const dz = ez - row[j + 2];
            const along = dx * row[j + 3] + dy * row[j + 4] + dz * row[j + 5];
            const across = dx * dx + dy * dy + dz * dz - along * along;
            if (along < -deep || across > 0.015 ** 2 || across >= best) continue;
            best = across;
            LR[i] = Math.max(0, OVER - along) / Math.max(0.5, cos);
          }
        }
  }
  if (!LR.some((v) => v > 0)) return g;
  // (one piece moved as one: each amount spread to its neighbours and evened out — at the cloth's edge a ramp, not a
  // step; its points at one place — a seam's two sides — moved alike)
  const idx = g.getIndex();
  const nb: number[][] = Array.from({ length: n }, () => []);
  if (idx)
    for (let k = 0; k < idx.count; k += 3) {
      const t = [idx.getX(k), idx.getX(k + 1), idx.getX(k + 2)];
      for (let u = 0; u < 3; u++) nb[t[u]].push(t[(u + 1) % 3], t[(u + 2) % 3]);
    }
  let cur = LR;
  for (let r = 0; r < 3; r++) {
    const next = new Float32Array(cur);
    for (let i = 0; i < n; i++) for (const j of nb[i]) if (cur[j] > next[i]) next[i] = cur[j];
    cur = next;
  }
  for (let r = 0; r < 8; r++) {
    const next = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let sum = cur[i];
      for (const j of nb[i]) sum += cur[j];
      next[i] = Math.max(LR[i], sum / (nb[i].length + 1));
    }
    cur = next;
  }
  if (rigid) cur.fill(Math.max(...cur));
  const same = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const at = same.get(k);
    if (at) at.push(i);
    else same.set(k, [i]);
  }
  for (const at of same.values()) {
    if (at.length < 2) continue;
    let m = 0;
    for (const i of at) m += cur[i];
    for (const i of at) cur[i] = m / at.length;
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const l = Math.min(cap, cur[i]);
    out[i * 3] = pos.getX(i) + R[i * 2] * l;
    out[i * 3 + 1] = pos.getY(i);
    out[i * 3 + 2] = pos.getZ(i) + R[i * 2 + 1] * l;
  }
  const geo = new BufferGeometry();
  for (const [k, at] of Object.entries(g.attributes)) geo.setAttribute(k, at);
  geo.setAttribute("position", new Float32BufferAttribute(out, 3));
  geo.setIndex(g.getIndex());
  geo.morphAttributes = g.morphAttributes;
  geo.morphTargetsRelative = g.morphTargetsRelative;
  for (const gr of g.groups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  base.outfits.set(key, geo);
  return geo;
}

/** A tie over what's worn: it hangs from its knot as a flat blade — its own shape moved straight forward, a band of
 *  its height at a time (1 cm), to lie `OVER` in front of the front-most cloth facing forward across its width there;
 *  over a bust or a belly it stands out from the first band that must and falls straight under it (back in at most
 *  3 mm a centimetre), the bands above brought out toward it (at most 1.5 cm a centimetre). Its `coat` shape undone in
 *  its points: pushed along the skin's own way out, under a woman's bust it bent the blade into a zigzag (a coat there
 *  is 12–17 cm in front of her breastbone, measured — parka, coat, puffer, raincoat). */
const TIE_HANGS = new WeakMap<LifeBase, Map<string, { lo: number; v: Float32Array }>>();
/** A tie's hang over this cloth (tieOver): how far forward each 1 cm band of its height goes, from the lowest. */
function tieHang(g: BufferGeometry, cloth: LifePart[]): { lo: number; v: Float32Array } {
  const pos = g.getAttribute("position");
  const n = pos.count;
  // (the cloth facing forward, by 1 cm column and row: its front-most)
  const front = new Map<number, number>();
  const key = (cx: number, cy: number) => (cx + 512) * 4096 + (cy + 2048);
  for (const c of cloth) {
    const cp = c.geometry.getAttribute("position");
    const cn = c.geometry.getAttribute("normal");
    if (!cn) continue;
    for (let i = 0; i < cp.count; i++) {
      if (cn.getZ(i) < 0.3) continue;
      const k = key(Math.round(cp.getX(i) / 0.01), Math.round(cp.getY(i) / 0.01));
      const z = cp.getZ(i);
      if (z > (front.get(k) ?? -9)) front.set(k, z);
    }
  }
  const band = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const cx = Math.round(x / 0.01);
    const cy = Math.round(y / 0.01);
    let f = -9;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) f = Math.max(f, front.get(key(cx + a, cy + b)) ?? -9);
    // (cloth far behind it — a coat's back panel — isn't in front of it)
    if (f < z - 0.05) continue;
    band.set(cy, Math.max(band.get(cy) ?? 0, f + OVER - z));
  }
  if (!band.size) return { lo: 0, v: new Float32Array(0) };
  const bs = [...band.keys()].sort((a, b) => a - b);
  const lo = bs[0];
  const v = new Float32Array(bs[bs.length - 1] - lo + 1);
  for (const b of bs) v[b - lo] = Math.min(0.2, band.get(b) ?? 0);
  for (let k = v.length - 2; k >= 0; k--) v[k] = Math.max(v[k], v[k + 1] - 0.003);
  for (let k = 1; k < v.length; k++) v[k] = Math.max(v[k], v[k - 1] - 0.015);
  return { lo, v };
}

function tieOver(
  g: BufferGeometry,
  cloth: LifePart[],
  coat: number,
  cm: { getX(i: number): number; getY(i: number): number; getZ(i: number): number } | null,
  hangs: Map<string, { lo: number; v: Float32Array }>,
  hk: string,
): BufferGeometry {
  const pos = g.getAttribute("position");
  const n = pos.count;
  const had = hangs.get(hk);
  const hang = had ?? tieHang(g, cloth);
  if (!had) hangs.set(hk, hang);
  if (!hang.v.some((x) => x > 0)) return g;
  const { lo, v } = hang;
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const t = pos.getY(i) / 0.01 - lo;
    const k0 = Math.max(0, Math.min(v.length - 1, Math.floor(t)));
    const k1 = Math.min(v.length - 1, k0 + 1);
    const u = Math.max(0, Math.min(1, t - k0));
    const s = v[k0] * (1 - u) + v[k1] * u;
    // (the coat shape taken back out of where it's put: on, it lands there)
    out[i * 3] = pos.getX(i) - (cm ? coat * cm.getX(i) : 0);
    out[i * 3 + 1] = pos.getY(i) - (cm ? coat * cm.getY(i) : 0);
    out[i * 3 + 2] = pos.getZ(i) + s - (cm ? coat * cm.getZ(i) : 0);
  }
  const geo = new BufferGeometry();
  for (const [k, at] of Object.entries(g.attributes)) geo.setAttribute(k, at);
  geo.setAttribute("position", new Float32BufferAttribute(out, 3));
  geo.setIndex(g.getIndex());
  geo.morphAttributes = g.morphAttributes;
  geo.morphTargetsRelative = g.morphTargetsRelative;
  for (const gr of g.groups) geo.addGroup(gr.start, gr.count, gr.materialIndex);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/** A garment's geometry under `covering` (garment names): its own attributes, its index without what
 *  they cover — cached on the base, per garment and what's over it. */
function layered(
  base: LifeBase,
  part: LifePart,
  covering: string[],
  _coverHides: Float32Array[] = [],
  coverParts: LifePart[] = [],
): BufferGeometry {
  const key = `${part.name}<${[...covering].sort().join(",")}`;
  const had = base.outfits.get(key);
  if (had) return had;
  const g = part.geometry;
  // (plan 134: a garment under a sewn one hidden by its cut as before — only the skin is kept under sewn cloth)
  const bottom = /(^|-)bottom-/.test(part.name);
  const specs = covering
    // (plan 134: a bottom under a sewn top drawn whole — the top stands off it, over the trousers' allowance; cut by
    // the top's old cut, a crop top's hem the old one, the jeans' waistband had holes showing their inside)
    // (plan 134 phase 4: and under a sewn coat — cut by its old rule, sitting the jeans showed holes at the knees)
    .filter((n) => !(bottom && (n.startsWith("top-") || n.startsWith("outer-")) && base.wear[n]?.sewn))
    .map((n) => base.wear[n])
    .filter((x): x is WearSpec => !!x)
    // (plan 134: a sewn coat hides what's under it by its cut — its V as sewn, in the person file: neck, scoop, vee —
    // not hiding at all, the tee came through it)
    .map((x) => (x.sewn ? { ...x, sewn: false } : x));
  let index = bodyIndex(g, specs, base.wearLm, false, 0.3, 0.7);
  const outers = coverParts.filter((w) => /^wear-outer-[a-z]+$/.test(w.name));
  const shortOver = /(^|-)top-/.test(part.name) && outers.length > 0;
  if (!index && !shortOver) return g;
  // (plan 134 phase 5: under a sewn coat without sleeves, not by the coat's old cut at all — its landmarks aren't the
  // sewn vest's armholes: its flannel was cut in a ragged ring round them, the skin showing. What comes out through the
  // coat is found below, by the coat's own cloth. A coat with sleeves keeps the old cut too: without it, bits of a
  // hoodie's sleeves and hood came through a parka's and a denim jacket's)
  const sleeveless =
    outers.length > 0 &&
    covering.filter((n) => n.startsWith("outer-")).every((n) => base.wear[n]?.sewn) &&
    outers.every((w) => {
      const arm = armOf(w.geometry);
      const c = w.geometry.getAttribute("position").count;
      let k = 0;
      for (let i = 0; i < c; i++) if (arm(i)) k++;
      return k < c * 0.03;
    });
  if (!index || (shortOver && sleeveless && !specs.some((x) => x.cutVee))) {
    const all = g.getIndex();
    index = all
      ? Array.from(all.array as ArrayLike<number>)
      : Array.from({ length: g.getAttribute("position").count }, (_, i) => i);
  }
  // (plan 134: but in a sewn coat's V, as cut, all of it shows: by the old rule's cut a man's tee showed holes there;
  // and only that — a coat to the knees with sleeves to the wrists hides the rest, and the old rule's leftovers by the
  // armpits came through its back)
  const vee = specs.find((x) => x.cutVee)?.cutVee;
  const off = g.getAttribute("_off");
  const full = g.getIndex();
  if (vee && full && base.at.neck) {
    const [depth, half, drop] = vee;
    // (how far past the V's sides: 10 cm by default — over a woman's bust under a sportcoat's lapels that reached the
    // shoulder's seam, and the shirt there came through the coat in patches)
    const side = vee[3] ?? 0.1;
    const nk = base.at.neck;
    const pos = g.getAttribute("position");
    const inV = new Uint8Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) - (off ? off.getX(i) : 0);
      const y = pos.getY(i) - (off ? off.getY(i) : 0);
      const z = pos.getZ(i) - (off ? off.getZ(i) : 0);
      const dx = Math.abs(x - nk.x);
      const line = nk.y - drop - depth * Math.max(0, 1 - dx / half);
      if (z > nk.z - 0.02 && dx < half + side && y > line - 0.1 && y < nk.y + 0.08) inV[i] = 1;
      // (and its neckline all round: cut at the coat's collar it showed in shards above it)
      else if (y > nk.y - drop - 0.035 && y < nk.y + 0.08) inV[i] = 1;
    }
    const kept = new Set<string>();
    for (let k = 0; k < index.length; k += 3) kept.add(`${index[k]},${index[k + 1]},${index[k + 2]}`);
    const top = /(^|-)top-/.test(part.name);
    const next: number[] = [];
    for (let k = 0; k < full.count; k += 3) {
      const a = full.getX(k);
      const b = full.getX(k + 1);
      const c = full.getX(k + 2);
      if ((!top && kept.has(`${a},${b},${c}`)) || inV[a] || inV[b] || inV[c]) next.push(a, b, c);
    }
    index = next;
  }
  // (a top under a coat — a V's too, plan 136: a shirt came through a sportcoat's side — what of it would come out
  // through that one's cloth not drawn — a shirt's
  // flared hem came through a denim jacket's band in patches; below the coat's hem, past its cuff, in a vest's armhole it
  // shows, as it would. Each point of the top by the coat's nearest point within 3 cm: out past that point's surface, and
  // over it (not beside it — an armhole's rim, a hem's edge), it comes through. Plan 134 phase 5: the coat binned round
  // the trunk's axis cut a vest's flannel in a ragged ring round its armholes, and missed a parka's sleeves)
  if (shortOver) {
    const CELL = 0.03;
    const grid = new Map<string, number[]>();
    const cw: {
      pos: BufferAttribute;
      off: BufferAttribute | null;
      nrm: BufferAttribute | null;
      /** each point's triangles (their first index in `tri`) */
      ring: number[][];
      tri: ArrayLike<number>;
      arm: (i: number) => boolean;
      /** its points within three rings of its edges (a hem, an armhole) */
      edge: Uint8Array;
    }[] = [];
    for (const w of outers) {
      const wp = w.geometry.getAttribute("position") as BufferAttribute;
      const wi = cw.length;
      const wix = w.geometry.getIndex();
      const tri = wix ? (wix.array as ArrayLike<number>) : Array.from({ length: wp.count }, (_, i) => i);
      const ring: number[][] = Array.from({ length: wp.count }, () => []);
      for (let k = 0; k < tri.length; k += 3) for (let c = 0; c < 3; c++) ring[tri[k + c]].push(k);
      const wArm = armOf(w.geometry);
      // (its edges: the sides used by one triangle; then three rings in from them)
      const edge = new Uint8Array(wp.count);
      if (sleeveless) {
        const used = new Map<number, number>();
        const key = (a: number, b: number) => (a < b ? a * 1048576 + b : b * 1048576 + a);
        for (let k = 0; k < tri.length; k += 3)
          for (let c = 0; c < 3; c++) {
            const e = key(tri[k + c], tri[k + ((c + 1) % 3)]);
            used.set(e, (used.get(e) ?? 0) + 1);
          }
        for (const [e, n] of used)
          if (n === 1) {
            edge[Math.floor(e / 1048576)] = 1;
            edge[e % 1048576] = 1;
          }
        for (let r = 0; r < 3; r++) {
          const was = edge.slice();
          for (let v = 0; v < wp.count; v++)
            if (was[v]) for (const k of ring[v]) for (let c = 0; c < 3; c++) edge[tri[k + c]] = 1;
        }
      }
      cw.push({
        pos: wp,
        off: (w.geometry.getAttribute("_off") as BufferAttribute | undefined) ?? null,
        nrm: (w.geometry.getAttribute("normal") as BufferAttribute | undefined) ?? null,
        ring,
        tri,
        arm: wArm,
        edge,
      });
      for (let i = 0; i < wp.count; i++) {
        const key = `${Math.floor(wp.getX(i) / CELL)},${Math.floor(wp.getY(i) / CELL)},${Math.floor(wp.getZ(i) / CELL)}`;
        const c = grid.get(key);
        if (c) c.push(wi, i);
        else grid.set(key, [wi, i]);
      }
    }
    const pos = g.getAttribute("position");
    const onArm = armOf(g);
    const n = new Vector3();
    const through = new Uint8Array(pos.count);
    const T = new Triangle();
    const p = new Vector3();
    const q = new Vector3();
    const bq = new Vector3();
    const fn = new Vector3();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const gx = Math.floor(x / CELL);
      const gy = Math.floor(y / CELL);
      const gz = Math.floor(z / CELL);
      let bd = CELL * CELL;
      let bw = -1;
      let bi = -1;
      // (only the coat's cloth of its own kind, over the same skin: a sleeve hanging against a vest's side is beside its
      // cloth, not under it, and a vest's armhole's rim isn't over the shoulder)
      const arm = onArm(i);
      // (not a V's neckline: cut there, the skin showed beside a shirt's collar under a sportcoat)
      if (vee && base.at.neck && y > base.at.neck.y - 0.12) continue;
      const kx = off ? x - off.getX(i) : x;
      const ky = off ? y - off.getY(i) : y;
      const kz = off ? z - off.getZ(i) : z;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          for (let c = -1; c <= 1; c++) {
            const cell = grid.get(`${gx + a},${gy + b},${gz + c}`);
            if (!cell) continue;
            for (let k = 0; k < cell.length; k += 2) {
              const Wk = cw[cell[k]];
              const P = Wk.pos;
              const j = cell[k + 1];
              const d = (P.getX(j) - x) ** 2 + (P.getY(j) - y) ** 2 + (P.getZ(j) - z) ** 2;
              if (d >= bd || Wk.arm(j) !== arm) continue;
              if (Wk.off) {
                const sk =
                  (P.getX(j) - Wk.off.getX(j) - kx) ** 2 +
                  (P.getY(j) - Wk.off.getY(j) - ky) ** 2 +
                  (P.getZ(j) - Wk.off.getZ(j) - kz) ** 2;
                if (sk > 0.035 * 0.035) continue;
              }
              bd = d;
              bw = cell[k];
              bi = j;
            }
          }
      if (bw < 0) continue;
      const W = cw[bw];
      // (its outward: from the skin to it — the coat's offset — else its normal)
      if (W.off && Math.hypot(W.off.getX(bi), W.off.getY(bi), W.off.getZ(bi)) > 1e-4)
        n.set(W.off.getX(bi), W.off.getY(bi), W.off.getZ(bi)).normalize();
      else if (W.nrm) n.set(W.nrm.getX(bi), W.nrm.getY(bi), W.nrm.getZ(bi)).normalize();
      else continue;
      // (the coat's surface nearest it: on the triangles round its nearest point — a coat's points are 1.5–2 cm apart,
      // and by its nearest point alone a hoodie's sleeve showed through a parka's between them)
      p.set(x, y, z);
      let qd = 1e9;
      for (const k of W.ring[bi]) {
        T.setFromAttributeAndIndices(W.pos, W.tri[k], W.tri[k + 1], W.tri[k + 2]);
        T.closestPointToPoint(p, q);
        const d = q.distanceToSquared(p);
        if (d < qd) {
          qd = d;
          bq.copy(q);
          T.getNormal(fn);
        }
      }
      if (qd > 1e8) continue;
      if (fn.dot(n) < 0) fn.negate();
      const dx = x - bq.x;
      const dy = y - bq.y;
      const dz = z - bq.z;
      const side = dx * fn.x + dy * fn.y + dz * fn.z;
      const across = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - side * side));
      // (over the coat — out past its surface, its nearest point the foot under it, not an edge beside it)
      if (side > -0.004 && across < 0.008) through[i] = 1;
    }
    const next: number[] = [];
    for (let k = 0; k < index.length; k += 3) {
      const t = through[index[k]] + through[index[k + 1]] + through[index[k + 2]];
      if (t < 2) next.push(index[k], index[k + 1], index[k + 2]);
    }
    index = next;
  }
  // (plan 134 phase 5: a hoodie's hood under a coat not drawn — sewn on the body, not over the coat, it came out behind
  // the neck through a denim jacket's collar in a spike, and showed in a raincoat's: the coat's collar is what shows.
  // Its points: standing off the cloth they lie on — more than 2.5 cm off the skin — round the back of the neck)
  if (outers.length && /(^|-)top-hoodie$/.test(part.name) && off && base.at.neck) {
    const nk = base.at.neck;
    const pos = g.getAttribute("position");
    const hood = (i: number) => {
      const sx = pos.getX(i) - off.getX(i);
      const sy = pos.getY(i) - off.getY(i);
      const sz = pos.getZ(i) - off.getZ(i);
      return (
        Math.hypot(off.getX(i), off.getY(i), off.getZ(i)) > 0.025 &&
        sy > nk.y - 0.2 &&
        sy < nk.y + 0.04 &&
        Math.hypot(sx - nk.x, sz - nk.z) > 0.05
      );
    };
    const next: number[] = [];
    for (let k = 0; k < index.length; k += 3)
      if (!(hood(index[k]) && hood(index[k + 1]) && hood(index[k + 2])))
        next.push(index[k], index[k + 1], index[k + 2]);
    index = next;
  }
  const out = new BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) out.setAttribute(k, a);
  out.morphAttributes = g.morphAttributes;
  out.morphTargetsRelative = g.morphTargetsRelative;
  out.setIndex(index);
  out.boundingBox = g.boundingBox;
  out.boundingSphere = g.boundingSphere;
  base.outfits.set(key, out);
  return out;
}

/** (plan 134) a sewn garment's hidden skin as the body takes it: a bottom's only under its own waistband — the top
 *  of its cloth round the body, by the way round (its front dips) — the man's jeans hid the belly over their waistband
 *  (no top ever showed it), and under a crop top it had holes */
function hidesOf(_base: LifeBase, w: LifePart): Float32Array {
  const h = w.hides as Float32Array;
  if (!/^wear-bottom-/.test(w.name)) return h;
  // (plan 161 phase 3: once a garment — the body's matches to it are kept by this list, life-wear.ts pointsAt)
  const had = bottomHides.get(h);
  if (had) return had;
  const out = waistHides(w, h);
  bottomHides.set(h, out);
  return out;
}
const bottomHides = new WeakMap<Float32Array, Float32Array>();
function waistHides(w: LifePart, h: Float32Array): Float32Array {
  const pos = w.geometry.getAttribute("position");
  const off = w.geometry.getAttribute("_off");
  const BINS = 32;
  const top = new Float32Array(BINS).fill(-1e9);
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pos.count; i++) {
    cx += pos.getX(i);
    cz += pos.getZ(i);
  }
  cx /= pos.count;
  cz /= pos.count;
  const bin = (x: number, z: number) =>
    Math.floor(((Math.atan2(z - cz, x - cx) / (2 * Math.PI) + 1) % 1) * BINS) % BINS;
  for (let i = 0; i < pos.count; i++) {
    // (at its anchor on the skin: what it covers there)
    const x = pos.getX(i) - (off ? off.getX(i) : 0);
    const y = pos.getY(i) - (off ? off.getY(i) : 0);
    const z = pos.getZ(i) - (off ? off.getZ(i) : 0);
    const k = bin(x, z);
    if (y > top[k]) top[k] = y;
  }
  const keep: number[] = [];
  for (let i = 0; i < h.length; i += 3) {
    const k = bin(h[i], h[i + 2]);
    const t = Math.min(top[k], top[(k + 1) % BINS], top[(k + BINS - 1) % BINS]);
    // (4 cm under: the waistband's top as cut stands over its edge seen)
    if (h[i + 1] < t - 0.04) keep.push(h[i], h[i + 1], h[i + 2]);
  }
  return Float32Array.from(keep);
}

// ── who an avatar is drawn as ───────────────────────────────────────────────────────────────────

/** Masculine: the man; feminine: the woman (the neutral figure retired 2026-11-27: anything else is the man). */
export function lifeGender(a: Pick<AvatarLayers, "gender">, _seed = 0): LifeGender {
  return a.gender === "feminine" ? "woman" : "man";
}

export const lifeBuild = (a: Pick<AvatarLayers, "body"> & { weight?: string }): LifeBuild => {
  // (plan 138: the weight slider's side, else the three builds')
  const w = weightOf(a);
  return w < 0 ? "slim" : w > 0 ? "broad" : "regular";
};

// ── the outfit's colours: the mask in its vertex colour (R 1 the top's), the colours by uniform ─────

/** The outfit's own part of its material (its top's and bottom's colours by the mask), as a piece of
 *  the material family (look/yulit.ts `base`: the room's light goes on after it). */
export function outfitPiece(top: Color, bottom: Color): Piece {
  const u = { lifeTop: { value: top }, lifeBottom: { value: bottom } };
  return {
    key: "life-outfit",
    patch(sh: Shader) {
      sh.uniforms.lifeTop = u.lifeTop;
      sh.uniforms.lifeBottom = u.lifeBottom;
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 lifeTop;\nuniform vec3 lifeBottom;")
        .replace("#include <color_fragment>", "diffuseColor.rgb *= mix( lifeBottom, lifeTop, vColor.r );");
    },
  };
}

// ── a body: the base as this avatar ─────────────────────────────────────────────────────────────

export interface LifeBody {
  base: LifeBase;
  build: LifeBuild;
  /** each bone's place from its parent, at rest (the hips': from the person's feet) */
  rest: Record<BoneName, Vector3>;
  /** where each joint stands at rest (metres, feet at 0) */
  at: Record<BoneName, Vector3>;
  parts: LifePart[];
  /** the slim and broad morphs' weights; `coat` the extras' shape over thick clothes (props.py COAT) */
  morph: { slim: number; broad: number; coat: number };
  height: number;
  /** the hip joints' height, standing */
  hipY: number;
  /** let go of what's this avatar's own (its materials: the geometry is the base's) */
  dispose(): void;
}

/** An avatar's skin colour as the surface's own under the life light: a little darker, a little less rich (the sun
 *  adds its own). */
/** The most a hair's or brow's colour may lift the file's (its 8-bit dark texture: more bands). */
const HAIR_GAIN = 16;
const SKIN_LIT = 0.84;
// (plan 163: 1.1 read orange in the sun — a sunlit cheek of the default tone at saturation ~0.69; 0.8 puts it ~0.5)
const SKIN_RICH = 0.8;

/** How far out the extras (a bag's straps, a lanyard) sit by the thickest top or coat worn: their file's
 *  `coat` shape's weight (props.py: OVER 0.2 dm off the tights at 0, COAT 0.45 at 1 — 5.7: a backpack's
 *  straps came through a parka). */
export function coatOf(base: { wear: Record<string, WearSpec> }, names: readonly string[]): number {
  let t = 0;
  for (const n of names)
    if (roleOf(n) === "top" || roleOf(n) === "outer") t = Math.max(t, Number(base.wear[n]?.thick ?? 0));
  // (plan 134 phase 4: from a tee's 0.09 — the made extras' `coat` shape is 4.5 cm a unit: a hoodie's 0.45 lifts a
  // strap 2 cm over it, a parka's 1.22 5.5 cm — it hangs off the body 6–8 cm at the belly, and at 3.7 it hid a
  // satchel's strap —, a puffer's 1.3 at most)
  return Math.min(1.3, Math.max(0, ((t - 0.09) / 0.25) * 1.6));
}

const LENS = "#1a1d22"; // (a glasses' dark lenses — props.py's `-lens` parts)
const own = (m: Material) => {
  const c = m.clone();
  c.userData = { ...m.userData };
  // (a clone has no hook of its own: its piece put back)
  const piece = m.userData.lifePiece as Piece | undefined;
  if (piece) givePiece(c, piece);
  return c;
};

/** An avatar's skin colour as the surface's own (linear): their colour was chosen for today's unlit
 *  people — lit, it read pale and washed out — a little darker and richer. */
export function skinOf(hex: string): Color {
  const s = new Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  s.getHSL(hsl);
  // (the lightest the most: lit, they ran into the curve's shoulder and went chalk white)
  const light = Math.min(1, Math.max(0, (hsl.l - 0.55) / 0.4));
  // (and the deepest kept rich: less, they'd go ashen — plan 163)
  const deep = Math.min(1, Math.max(0, (0.35 - hsl.l) / 0.15));
  return s
    .setHSL(hsl.h, Math.min(1, hsl.s * (SKIN_RICH + 0.3 * light + 0.25 * deep)), hsl.l)
    .multiplyScalar(SKIN_LIT - 0.28 * light);
}

/** The far person's own part: each vertex coloured by what it is (its vertex colour: R the clothes —
 *  0.5 the bottom, 1 the top —, G the shoes, B the hair; the rest skin) in the avatar's colours. */
export function farPiece(a: AvatarLayers | null, gender: LifeGender): Piece {
  // (the near person's clothes and shoes are a near-white texture × their colour: about this much)
  const CLOTH = 0.72;
  const c = (hex: string, k = 1) => new Color(hex).multiplyScalar(k);
  // (5.6: what's seen from far off — a coat over the top, a dress for the legs too, a bald head the
  // skin)
  const skin = skinOf(a?.skin ?? (gender === "man" ? "#e2b996" : "#5b3a27"));
  const outer = a?.outer && a.outer !== "none" ? a.outerColor : null;
  const dress = a?.top === "dress" && a.bottom !== "leggings";
  const u = {
    lifeSkin: { value: skin },
    lifeTop: { value: c(outer ?? a?.topColor ?? "#d8d4cc", CLOTH) },
    lifeBottom: { value: c((dress ? a?.topColor : a?.bottomColor) ?? "#3d4a5c", CLOTH) },
    lifeShoes: { value: c(a?.shoesColor ?? "#2a2420", CLOTH) },
    lifeHair: { value: a?.hair === "bald" ? skin.clone() : c(a?.hairColor ?? "#3b2a20") },
  };
  return {
    key: "life-far",
    patch(sh: Shader) {
      Object.assign(sh.uniforms, u);
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nuniform vec3 lifeSkin;\nuniform vec3 lifeTop;\nuniform vec3 lifeBottom;\nuniform vec3 lifeShoes;\nuniform vec3 lifeHair;",
        )
        .replace(
          "#include <color_fragment>",
          // (plan 162 phase 5: the far person on the new body — a channel a region, gen by glb-lod.mts far: red the
          // top, alpha the bottom, green the shoes, blue the hair, the rest skin)
          `{
	float skin = clamp( 1.0 - vColor.r - vColor.g - vColor.b - vColor.a, 0.0, 1.0 );
	diffuseColor.rgb *= lifeSkin * skin + lifeTop * vColor.r + lifeBottom * vColor.a + lifeShoes * vColor.g + lifeHair * vColor.b;
}`,
        );
    },
  };
}

/** (plan 161 phase 3) What's worn as lifeBody draws it: the parts, and each one's geometry for this outfit (its body
 *  cut, a layer under another, hair under a hat, an extra over the cloth — each cached on the base). */
function outfitOf(base: LifeBase, worn: LifeWorn | null) {
  // what's worn: the made garments in place of the file's own outfit (its shoes, its hair, as worn)
  const names = worn?.names ?? [];
  const has = (r: string) => names.some((n) => roleOf(n) === r);
  const dropped = new Set<string>();
  if (has("top") || has("bottom") || has("outer")) dropped.add("clothes");
  if (has("shoes")) dropped.add("shoes");
  // (plan 134 phase 4: a boot's fur cuff under long trousers — their hem over the boot hides it; drawn, it came
  // through them)
  const longLegs = names.some((n) => n.startsWith("bottom-") && !/^bottom-(shorts|skirt|pleated)$/.test(n));
  if (has("hair") && names.some((n) => n.startsWith("hair-"))) dropped.add("hair");
  // (plan 132: groomed lashes in place of the file's; plan 133: groomed brows over the file's painted ones — its
  // soft band the brow's body under the hairs, which alone read as scales)
  if (names.includes("lashes")) dropped.add("lashes");
  // (a garment drawn as another's mesh — the wardrobe's high-tops as the sneakers — by its `alias`)
  const wornParts = (worn?.parts ?? []).filter((w) => !(longLegs && /^wear-shoes-.+-fur$/.test(w.name)));
  const all = [...base.parts.filter((p) => !dropped.has(p.name)), ...wornParts];
  // (a layer under another hidden where that one covers it, as the skin is: a bottom under a top or a
  // coat, a top under a coat — 5.4: a skirt came through a coat at the hips)
  const over = (r: string) =>
    names.filter((n) => (r === "bottom" ? ["top", "outer"] : r === "top" ? ["outer"] : []).includes(roleOf(n)));
  // (plan 134: a top under a sewn coat — all but its neck hidden by it — leaves the skin to the coat: its own armpit
  // layer, drawn on the skin, came out through the coat's back in a run)
  const buried = (w: LifePart) =>
    roleOf(w.name.replace(/^wear-/, "")) === "top" &&
    over("top").some((n) => base.wear[n]?.sewn && base.wear[n]?.cutVee);
  const onSkin = wornParts.filter((w) => !buried(w));
  // (plan 132: groomed hair under a hat pressed in to fit inside it)
  // (plan 134 phase 4: a made hat's crown alone — its brim, flaps and cups would pull the hair out to them)
  // (and only a hat with a crown: earmuffs, headphones, a visor's or a headband's band leave the hair as it is)
  const hat = wornParts.filter((p) =>
    /^wear-hat-(?!earmuffs$|headphones$|headband$|visor$|hairclip$|facecover$)[a-z]+$/.test(p.name),
  );
  const geoOf = (p: LifePart): BufferGeometry => {
    if (hat.length && /^wear-hair-.+-(groom|scalp)$/.test(p.name)) p = { ...p, geometry: hatPressed(p.geometry, hat) };
    if (p.name === "body")
      p = {
        ...p,
        geometry: bodyFor(
          base,
          p,
          names,
          onSkin.flatMap((w) => (w.hides ? [hidesOf(base, w)] : [])),
          onSkin.flatMap((w) => (w.tucks ? [w.tucks] : [])),
          onSkin.flatMap((w) => (w.lifts ? [w.lifts] : [])),
        ),
      };
    else if (p.name.startsWith("wear-") && over(roleOf(p.name)).length)
      p = {
        ...p,
        geometry: layered(
          base,
          p,
          over(roleOf(p.name)),
          wornParts
            .filter((w) => over(roleOf(p.name)).includes(w.name.replace(/^wear-/, "")) && w.hides)
            .map((w) => w.hides as Float32Array),
          wornParts.filter((w) => over(roleOf(p.name)).includes(w.name.replace(/^wear-/, ""))),
        ),
      };
    // (an extra over the cloth it lies on — overWorn)
    if (p.name.startsWith("wear-extra-")) {
      const kinds = clothUnder(p.name);
      const cloth = wornParts.filter(
        (w) => kinds.some((k) => w.name.startsWith(`wear-${k}-`)) && !/-(under|lining)$/.test(w.name),
      );
      if (cloth.length) p = { ...p, geometry: overWorn(base, p, cloth, coatOf(base, names)) };
    }
    return p.geometry;
  };
  return { names, all, onSkin, geoOf };
}

/** (plan 161 phase 3) An outfit's pieces made ahead, a few at a time — lifeBody then finds them all made: someone's
 *  first look was every piece at once in one frame (~100–150 ms on an M4 Pro). At least one piece a call, then on
 *  while within `ms`; true once they're all made. Made and not yet worn, they wait among the spare. */
export function lifeBodyPrep(base: LifeBase, worn: LifeWorn | null, ms: number): boolean {
  const t0 = performance.now();
  const o = outfitOf(base, worn);
  const whole = base.parts.find((p) => p.name === "body")?.geometry;
  const steps: (() => void)[] = o.all.map((p) => () => {
    const g = o.geoOf(p);
    if (g !== p.geometry && !outfitUsers.has(g)) spareOutfit(base, g);
  });
  for (const w of o.onSkin)
    if (w.lifts && whole) steps.push(() => underLayer(whole, w.lifts as Float32Array, w.tucks ?? null));
  for (const step of steps) {
    step();
    if (performance.now() - t0 > ms) return step === steps[steps.length - 1];
  }
  return true;
}

/** The base as this avatar (or as the file is, without one); `worn`: in the made garments (phase 5). */
export function lifeBody(base: LifeBase, a: AvatarLayers | null, worn: LifeWorn | null = null): LifeBody {
  // (plan 138 F5: the weight slider between the builds — the slim or broad joints and morph by how far)
  const wt = a ? weightOf(a) : 0;
  const build: LifeBuild = wt < 0 ? "slim" : wt > 0 ? "broad" : "regular";
  const far = Math.abs(wt);
  const off = build === "regular" ? {} : (base.bodies[build] ?? {});
  const at = {} as Record<BoneName, Vector3>;
  for (const b of ALL_BONES) {
    const o = off[b];
    // (a base without the knuckles — before plan 77's, a made-up one — has each at its parent)
    at[b] = (base.at[b] ?? at[parentOf(b) as BoneName]).clone();
    if (o) at[b].add(new Vector3(...o).multiplyScalar(far));
  }
  // (plan 134 phase 4: joints a worn file places — a shoe's lace knots — moved with their parent as the build moves it)
  for (const w of worn?.parts ?? [])
    for (const [j, p] of Object.entries(w.joints ?? {}) as [BoneName, Vector3][]) {
      const par = parentOf(j) as BoneName;
      at[j] = p.clone().add(at[par]).sub(base.at[par]);
    }
  const rest = {} as Record<BoneName, Vector3>;
  for (const b of ALL_BONES) {
    const p = parentOf(b);
    rest[b] = p ? at[b].clone().sub(at[p]) : at[b].clone();
  }
  const mine: Material[] = [];
  // (without an avatar — the benches — each person's own tone from phase 0b: the file's skin is grey)
  const skinHex = a?.skin ?? (base.gender === "man" ? "#e2b996" : "#5b3a27");
  // what's worn: the made garments in place of the file's own outfit (its shoes, its hair, as worn)
  const { names, all, onSkin, geoOf } = outfitOf(base, worn);
  const outfits: BufferGeometry[] = [];
  const parts = all.map((p) => {
    const was = p.geometry;
    p = { ...p, geometry: geoOf(p) };
    if (p.geometry !== was) {
      wearOutfit(p.geometry);
      outfits.push(p.geometry);
    }
    if (!a && p.name !== "body" && !p.name.startsWith("wear-")) return p;
    let material = p.material;
    const tint = (c: Color) => {
      material = own(p.material);
      (material as MeshStandardMaterial).color.copy(c);
      mine.push(material);
    };
    if (p.name === "body") {
      // the skin texture's colour made theirs (the file's is an even grey with its painted detail: × their
      // skin ÷ its mean)
      const s = skinOf(skinHex);
      const m = base.skinMean;
      tint(new Color(Math.min(3, s.r / m.r), Math.min(3, s.g / m.g), Math.min(3, s.b / m.b)));
      // (plan 74 phase 5) their beard painted on the skin, in their hair's colour a little darker
      const beard = names
        .find((n) => n.startsWith("beard-"))
        ?.slice(6)
        .replace(/fur$/, "");
      if (beard && a)
        givePiece(
          material,
          beardPiece(
            beard,
            new Color(a.hairColor).multiplyScalar(0.7),
            (material.userData.lifePiece as Piece) ?? null,
            // (plan 133: the new body's beards are grown in their designs with their own base)
            base.kind === "bs",
          ),
        );
    } else if (!a) {
      // (none: as the file is — the made garments a plain cloth's grey)
      if (p.name.startsWith("wear-") && !isHair(p.name)) tint(new Color(0.55, 0.55, 0.55));
    } else if (/^wear-lashes-groom$/.test(p.name)) {
      // (plan 132: lashes near black, whatever the hair)
      tint(new Color(0.025, 0.02, 0.018));
    } else if (/^wear-(hair|beard|brows)(-.+)?-(groom|scalp)$/.test(p.name)) {
      // (plan 132: groomed hair is coloured in its shader from data — their colour itself; a beard's and the brows a
      // shade darker, coarser hair)
      // (plan 133: a grown beard darker still — it shades itself, light doesn't get in)
      tint(
        new Color(a.hairColor).multiplyScalar(
          /^wear-beard-.+-scalp$/.test(p.name)
            ? 0.5
            : /^wear-beard-/.test(p.name)
              ? 0.65
              : /^wear-brows-/.test(p.name)
                ? 0.8
                : 1,
        ),
      );
    } else if (/-shell$/.test(p.name)) {
      // (a fur shell has no texture to tint: their hair's colour itself — a beard's a little lighter:
      // its layers shade each other, and it read near black under brown hair)
      tint(new Color(a.hairColor).multiplyScalar(/^wear-beard-(?!stubble)/.test(p.name) ? 1.3 : 1));
    } else if (isHair(p.name) || p.name === "brows") {
      // (their colour over the file's: the file's hair is dark, so a light colour asks a lot of each
      // channel — capped as a whole, not channel by channel, or ginger and blonde went grey: 4.5)
      const h = new Color(a.hairColor);
      const m = isHair(p.name) ? base.hairRgb : base.browRgb;
      const k = new Color(h.r / m.r, h.g / m.g, h.b / m.b);
      const most = Math.max(k.r, k.g, k.b);
      if (most > HAIR_GAIN) k.multiplyScalar(HAIR_GAIN / most);
      tint(k);
    } else if (p.name === "shoes") tint(new Color(a.shoesColor));
    else if (/^wear-(shoes|hat|eyewear|extra)-[a-z]+-(?!bag$|lens$)[a-z]+$/.test(p.name)) {
      // (plan 134 phase 4: a made shoe's or hat's own parts — its sole, laces, stitching, eyelets, trims, a hat's fur,
      // its metal, its cushions — as the file made them; only its upper is in their colour)
    } else if (p.name.startsWith("wear-")) {
      // (a made garment: the avatar's colour for what it is; a top's pattern in it and the bottom's)
      const r = roleOf(p.name);
      const hex = {
        top: a.topColor,
        bottom: a.bottomColor,
        outer: a.outerColor ?? a.topColor,
        shoes: a.shoesColor,
        hat: a.accessoryColor ?? a.topColor,
        hair: a.hairColor,
        eyewear: a.eyewearColor ?? "#2a2420",
        extra: a.extraColor ?? "#8a8f96",
      }[r];
      // (a piece of its own on a garment — a shirt's tie — in that garment's second colour)
      const second = p.name.endsWith("-tie") ? (a.topColor2 ?? "#2a2420") : null;
      const fabric = base.wear[p.name.replace(/^wear-/, "")]?.fabric as MatId | undefined;
      // (plan 134: a sewn garment's own — its folds the simulation's, its weave a woven shirt's, fine and shallow)
      const sewnCloth = !!base.wear[p.name.replace(/^wear-/, "")]?.sewn && !!fabric && fabric in SEWN_CLOTH;
      if (p.name.endsWith("-lens")) {
        // (a glasses' lenses: dark glass, glossy)
        tint(new Color(LENS));
        (material as MeshStandardMaterial).roughness = 0.12;
        (material as MeshStandardMaterial).metalness = 0.2;
      } else if (r === "eyewear" || (r === "extra" && !(fabric && worn?.renderer && fabric in LIBRARY))) {
        // (a frame, a bag, a watch: their colour, a little smoother than cloth)
        tint(new Color(hex).multiplyScalar(0.9));
        (material as MeshStandardMaterial).roughness = r === "eyewear" ? 0.35 : 0.6;
      } else if (fabric && worn?.renderer && fabric in LIBRARY) {
        // (in the library's cloth — its weave by the garment's UVs in metres — in their colour)
        // (plan 134 phase 4: a shoe's upper — its leather's grain or its canvas's weave at a shoe's scale, shallow: at a
        // coat's the leather's pebbles were a golf ball's)
        const shoe = r === "shoes";
        material = libMaterial(fabric, worn.renderer, {
          color: new Color(hex).multiplyScalar(0.85),
          scale: shoe
            ? (SHOE_WEAVE[fabric] ?? 5)
            : ((sewnCloth ? SEWN_CLOTH[fabric]?.weave : undefined) ?? WEAVE_BY_FABRIC[fabric] ?? 1),
        });
        (material as MeshStandardMaterial).normalScale.multiplyScalar(
          shoe ? 0.4 : ((sewnCloth ? SEWN_CLOTH[fabric]?.depth : undefined) ?? WEAVE_DEPTH_BY_FABRIC[fabric] ?? 1),
        );
        // (plan 134: its inside drawn too — up a sleeve, under an arm, through a neckline: one-sided, the cloth's
        // inside wasn't there and the eye went straight through the hidden skin)
        // (plan 134 phase 4: a made hat's too — its crown's inside seen under a brim)
        if (r === "top" || r === "bottom" || r === "outer" || r === "hat") material.side = DoubleSide;
        material.name = p.name;
        mine.push(material);
      } else {
        // (the CC0 shoes are textured: their file's colour × the avatar's, as the file's own shoes)
        tint(new Color(second ?? hex).multiplyScalar(r === "shoes" ? 1 : 0.85));
      }
      // (its slot's pattern, in its colour and its second — the benches': one on every top)
      const pat =
        r === "top" || r === "bottom" || r === "outer"
          ? worn?.pattern && r === "top"
            ? { kind: worn.pattern, color2: a.bottomColor }
            : worn?.patterns?.[r]
          : undefined;
      const patterned = !!pat && pat.kind !== "plain" && !second;
      const pattern =
        patterned && pat ? patternPiece(pat.kind, new Color(1, 1, 1), new Color(pat.color2).multiplyScalar(1.1)) : null;
      // (plan 74 phase 3: the cloth's folds, by its fabric — before its pattern)
      const fold =
        r !== "shoes" && fabric && fabric in FOLD_BY_FABRIC && !second
          ? ((sewnCloth ? SEWN_CLOTH[fabric]?.fold : undefined) ?? FOLD_BY_FABRIC[fabric])
          : 0;
      if (pattern || fold > 0) {
        if (!mine.includes(material)) {
          material = own(material);
          mine.push(material);
        }
        const gname = p.name.replace(/^wear-/, "");
        const piece =
          fold > 0
            ? foldPiece(
                fold,
                pattern,
                r === "top" || r === "outer",
                // (a sewn shirt's placket, buttons and cuffs are its own, sewn: painted too, the cuffs' stitching
                // fell on its hips, and the painted chest pocket on a man's hip)
                sewnCloth && fabric && SEWN_CLOTH[fabric]?.sewnDetails && DETAILS[gname]
                  ? { ...DETAILS[gname], placket: 0, buttons: 0, cuffs: false, rib: false, chestPocket: false }
                  : DETAILS[gname],
                detailLevels(base.wear[gname], base.wearLm),
              )
            : (pattern as Piece);
        givePiece(material, piece);
        if (pattern) (material as MeshStandardMaterial).color.copy(new Color(hex).multiplyScalar(0.85));
      }
    }
    // (plan 134: a sewn garment drawn off the skin — each point the skin's under it, skinned, and its own distance
    // out, turned with it: life-wear.ts offsetPiece)
    if (p.name.startsWith("wear-") && p.geometry.getAttribute("_off")) {
      if (!mine.includes(material)) {
        material = own(material);
        mine.push(material);
      }
      givePiece(material, offsetPiece((material.userData.lifePiece as Piece | undefined) ?? null));
    }
    // (plan 162: a made thing's plain parts as one mesh — each point's colour, roughness, metalness, its stitches cut)
    if (p.name.startsWith("wear-") && p.geometry.getAttribute("_rms")) {
      if (!mine.includes(material)) {
        material = own(material);
        mine.push(material);
      }
      givePiece(material, plainPiece((material.userData.lifePiece as Piece | undefined) ?? null));
    }
    if (a && p.name === "clothes") {
      material = own(p.material);
      givePiece(material, outfitPiece(new Color(a.topColor), new Color(a.bottomColor)));
      mine.push(material);
    }
    return { ...p, material };
  });
  // (plan 134/135: under a sewn top, round its armpits, a layer of its own cloth on the skin — skinned as the skin,
  // its correctives too, a few millimetres off it: under the top at rest, unseen; with an arm raised, where the top
  // opens across the armpit, its cloth there, clinging, as a stretched shirt does — never skin)
  const bodyPart = parts.find((p) => p.name === "body");
  for (const w of onSkin) {
    if (!w.lifts || !bodyPart) continue;
    const garmentPart = parts.find((p) => p.name === w.name);
    // (from the whole body, not the outfit's: the skin a top always hides isn't in the outfit's, and there the
    // layer had a hole)
    const whole = base.parts.find((p) => p.name === "body")?.geometry ?? bodyPart.geometry;
    const under = garmentPart ? underLayer(whole, w.lifts, w.tucks ?? null) : null;
    if (under && garmentPart) {
      // (drawn behind whatever is at its place: where the top lies close over it, the top — at the same depth, the two
      // fought in stripes across the chest)
      const m = garmentPart.material.clone();
      m.userData = { ...garmentPart.material.userData };
      if (m.userData.lifePiece) givePiece(m, m.userData.lifePiece as Piece);
      mine.push(m);
      parts.push({ name: `${w.name}-under`, geometry: under, material: m, morphs: bodyPart.morphs });
    }
  }
  const hipY = (at.thighL.y + at.thighR.y) / 2;
  return {
    base,
    build,
    rest,
    at,
    parts,
    morph: { slim: build === "slim" ? far : 0, broad: build === "broad" ? far : 0, coat: coatOf(base, names) },
    height: base.height,
    hipY,
    dispose() {
      for (const m of mine) m.dispose();
      for (const g of outfits.splice(0)) doneWithOutfit(base, g);
    },
  };
}

// ── the right ear (plan 73 4.6): where a phone's held and an earbud sits ──────────────────────────

const ears = new WeakMap<LifeBase, Vector3>();

/** The right ear's opening at rest (metres, the person facing +z, its right −x): the head's widest point
 *  on its right a little under and behind the eyes — the ear's rim — a touch in from it. */
export function lifeEar(base: LifeBase): Vector3 {
  let e = ears.get(base);
  if (e) return e;
  const eye = base.at.eyeR;
  const body = base.parts.find((p) => p.name === "body");
  let best: Vector3 | null = null;
  const pos = body?.geometry.getAttribute("position");
  if (pos)
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (Math.abs(y - (eye.y - 0.02)) > 0.025 || z > eye.z - 0.04 || z < eye.z - 0.16) continue;
      if (!best || x < best.x) best = new Vector3(x, y, z);
    }
  e = best ? best.add(new Vector3(0.008, 0, 0)) : new Vector3(eye.x - 0.04, eye.y - 0.02, eye.z - 0.09);
  ears.set(base, e);
  return e;
}

// ── first person's arms ─────────────────────────────────────────────────────────────────────────

// (plan 116: from the elbow down — a view model's arms, as games have them: the upper arms and the sleeves' tops are
// never in the picture at the hip or aimed. A reload's hands go down to the belt, and the arm from the shoulder's
// drawn then: `upper`)
const FOREARM = new Set([
  ...(["elbow", "wrist", "fingers", "index", "thumb"] as const).flatMap((j) => [
    ALL_BONES.indexOf(`${j}L` as BoneName),
    ALL_BONES.indexOf(`${j}R` as BoneName),
  ]),
  ...KNUCKLES.map((k) => ALL_BONES.indexOf(k)),
]);
const ARM = new Set([
  ...FOREARM,
  ALL_BONES.indexOf("shoulderL" as BoneName),
  ALL_BONES.indexOf("shoulderR" as BoneName),
]);
const armCuts = new WeakMap<BufferGeometry, BufferGeometry | null>();
const armUpperCuts = new WeakMap<BufferGeometry, BufferGeometry | null>();

/** A part cut to the triangles that go with the forearms (elbow to fingertips) — `upper`: the whole arm, shoulder to
 *  fingertips: null if it has none. */
export function lifeArms(p: LifePart, upper = false): BufferGeometry | null {
  const g = p.geometry;
  const cuts = upper ? armUpperCuts : armCuts;
  const SET = upper ? ARM : FOREARM;
  // (the head's things never: hair falling to the shoulders rides them, and came along with the whole arms — a head
  // of hair seen under the gun mid-reload)
  if (isHair(p.name) || /^(eyes|lashes|brows|teeth|tongue)$/.test(p.name)) return null;
  if (cuts.has(g)) return cuts.get(g) ?? null;
  const si = g.getAttribute("skinIndex") as BufferAttribute;
  const sw = g.getAttribute("skinWeight") as BufferAttribute;
  const armW = (v: number) => {
    let w = 0;
    for (let k = 0; k < 4; k++) if (SET.has(si.getComponent(v, k))) w += sw.getComponent(v, k);
    return w;
  };
  const index = g.getIndex();
  const n = index ? index.count : g.getAttribute("position").count;
  const keep: number[] = [];
  for (let t = 0; t < n; t += 3) {
    const a = index ? index.getX(t) : t;
    const b = index ? index.getX(t + 1) : t + 1;
    const c = index ? index.getX(t + 2) : t + 2;
    if (armW(a) > 0.5 && armW(b) > 0.5 && armW(c) > 0.5) keep.push(a, b, c);
  }
  let cut: BufferGeometry | null = null;
  if (keep.length) {
    cut = new BufferGeometry();
    for (const [k, attr] of Object.entries(g.attributes)) cut.setAttribute(k, attr);
    cut.morphAttributes = g.morphAttributes;
    cut.morphTargetsRelative = g.morphTargetsRelative;
    cut.setIndex(keep);
    cut.boundingBox = g.boundingBox;
    cut.boundingSphere = g.boundingSphere;
  }
  // (plan 116: the cut closed — no open tube where the arm ends)
  if (cut) cut = capCut(cut, g);
  cuts.set(g, cut);
  return cut;
}

/** (plan 134/135) The skin `lifts` marks round a top's armpits as a layer of cloth: the body's own triangles there,
 *  its skinning and shapes, a few millimetres out along its normals, its UVs in metres for the cloth's weave. */
// (made once a body and a garment's lifts and tucks — shared, never disposed: made again for every look, a wardrobe's
// slider waited ~60 ms on it each step, and each one was left behind)
const UNDER = new WeakMap<BufferGeometry, WeakMap<Float32Array, Map<Float32Array | null, BufferGeometry | null>>>();
function underLayer(g: BufferGeometry, lifts: Float32Array, tucks: Float32Array | null): BufferGeometry | null {
  let byG = UNDER.get(g);
  if (!byG) {
    byG = new WeakMap();
    UNDER.set(g, byG);
  }
  let byL = byG.get(lifts);
  if (!byL) {
    byL = new Map();
    byG.set(lifts, byL);
  }
  if (byL.has(tucks)) return byL.get(tucks) ?? null;
  const made = makeUnderLayer(g, lifts, tucks);
  byL.set(tucks, made);
  return made;
}
function makeUnderLayer(g: BufferGeometry, lifts: Float32Array, tucks: Float32Array | null): BufferGeometry | null {
  const flag = liftOf(g, [lifts]);
  const index = g.getIndex();
  if (!flag || !index) return null;
  const tri: number[] = [];
  for (let k = 0; k < index.count; k += 3) {
    const a = index.getX(k);
    const b = index.getX(k + 1);
    const c = index.getX(k + 2);
    if (flag[a] && flag[b] && flag[c]) tri.push(a, b, c);
  }
  if (!tri.length) return null;
  // (at the skin's own depth under the top — drawn in by its tucks — so the top, standing off it, is always in
  // front, and nothing fights)
  const tucked = tucks ? tuckedPositions(g, [tucks]) : null;
  const pos = tucked ? new Float32BufferAttribute(tucked, 3) : g.getAttribute("position");
  const nor = g.getAttribute("normal");
  const p2 = new Float32Array(pos.count * 3);
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = nor ? nor.getX(i) : 0;
    const ny = nor ? nor.getY(i) : 0;
    const nz = nor ? nor.getZ(i) : 0;
    p2[i * 3] = pos.getX(i) + nx * 0.0015;
    p2[i * 3 + 1] = pos.getY(i) + ny * 0.0015;
    p2[i * 3 + 2] = pos.getZ(i) + nz * 0.0015;
    // (round the body by its angle, in metres, as the garments' own UVs: a flat projection hatched the weave)
    uv[i * 2] = Math.atan2(pos.getX(i), pos.getZ(i)) * 0.14;
    uv[i * 2 + 1] = pos.getY(i);
  }
  const out = new BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) if (k !== "position" && k !== "uv") out.setAttribute(k, a);
  out.setAttribute("position", new Float32BufferAttribute(p2, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  out.morphAttributes = g.morphAttributes;
  out.morphTargetsRelative = g.morphTargetsRelative;
  out.setIndex(tri);
  out.boundingBox = g.boundingBox;
  out.boundingSphere = g.boundingSphere;
  return out;
}

/** (plan 173) A wink from blink: the same offsets on the +x side (her left, facing +z), none on the other, eased over
 *  the nose's 1.2 cm — its normals' too, where there are. Appended as one more shape, named in the dictionary. */
function winkOf(g: BufferGeometry, dict: Record<string, number>): void {
  const i = dict.blink as number;
  const pos = g.getAttribute("position") as BufferAttribute;
  const side = (x: number) => Math.min(1, Math.max(0, (x - 0.002) / 0.012));
  const one = (src: BufferAttribute | undefined) => {
    if (!src) return null;
    const out = new Float32Array(src.count * 3);
    for (let v = 0; v < src.count; v++) {
      const w = side(pos.getX(v));
      if (!w) continue;
      out[v * 3] = src.getX(v) * w;
      out[v * 3 + 1] = src.getY(v) * w;
      out[v * 3 + 2] = src.getZ(v) * w;
    }
    return new Float32BufferAttribute(out, 3);
  };
  const list = g.morphAttributes.position;
  const p = one(list?.[i] as BufferAttribute | undefined);
  if (!list || !p) return;
  list.push(p);
  const nm = g.morphAttributes.normal;
  if (nm?.length) {
    const n = one(nm[i] as BufferAttribute | undefined);
    nm.push(n ?? new Float32BufferAttribute(new Float32Array(pos.count * 3), 3));
  }
  dict.wink = list.length - 1;
}
