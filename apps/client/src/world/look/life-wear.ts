// Plan 73 phase 5 — the life look's garments and hair (tools/art/life/wear.py, hair.py → each person's
// person-<who>-wear.glb): what's worn over the body, and the skin under it hidden.
//
// The body comes whole (phase 5): each of its vertices says what it is (`_wear`: its kind — torso, an
// arm, a leg, the head; +8 under the person's own outfit —, how far along its limb, its height; `_neck`:
// how far in front of the neck, how far off its axis), and each garment's cut rules ride in the file's
// extras. A vertex a worn garment covers (a little inside its edges) is hidden — its triangles dropped
// from the body's index, one index per outfit, shared by everyone in it — as wear.py `covers` does.
//
//   covers(spec, …)            whether a garment covers one vertex
//   bodyIndex(g, specs, lm, own)  the body's triangles left showing under those garments (own: under the
//                              person's own outfit too)
//   patternPiece(kind, a, b)   a garment's pattern (none, stripes, plaid), off its rest place (it has no
//                              UVs): its own part of its material
import type { AvatarLayers } from "@yutopia/shared";
import type { BufferGeometry } from "three";
import type { Piece, Shader } from "./yulit";

/** A garment's cut (wear.py GARMENTS): along a limb 0 the shoulder or hip, 1 the elbow or knee, 2 the
 *  wrist or ankle; by height off a landmark (MakeHuman decimetres). */
export interface WearSpec {
  helper?: "tights" | "skirt" | "head";
  /** (plan 134 phase 4) a made shoe's sole (shoes.py): its thickness under the heel and the ball, the toe's
   *  spring, its length, its ends along the foot off the ankle, its width (m) — the body stands on it */
  sole?: { heel: number; ball: number; spring: number; len: number; s0: number; s1: number; width: number };
  sleeve?: number | null;
  /** (plan 134) sewn and simulated: it stands off the body, so nothing under it is hidden — up its sleeves,
   *  under its hem and through its neckline the body is there */
  sewn?: boolean;
  /** (plan 134) a sewn bottom's waist as cut (m up the body, sew.py) — its waistband, fly and pockets there */
  cutTop?: number;
  /** (plan 134) a sewn top's hem as cut (m up the body) — its rib band and a hoodie's pouch there */
  cutHem?: number;
  /** (plan 134) a sewn coat's V as cut: depth, half width, the neckline's drop (m off the neck's joint) */
  /** (plan 134) a sewn coat's V as cut: depth, half width, the neckline's drop (m), and how far past its sides what's
   *  under it shows (m, 0.1 if not given) */
  cutVee?: [number, number, number] | [number, number, number, number];
  legs?: number;
  hem?: [string, number];
  top?: [string, number];
  neck?: number;
  scoop?: number;
  /** how far round the neck its neckline reaches (dm) */
  hole?: number;
  /** an overall's bib in front, a panel behind, the straps over the shoulders */
  bib?: boolean;
  /** a V neck: how far across (dm) its sides reach */
  vee?: number;
  /** a collar of its own (built in the file: here only for the record) */
  collar?: [string, number];
  above?: number;
  below?: [string, number];
  cc0?: string;
  /** drawn as that garment's mesh (the wardrobe's shoes the CC0 pack's nearest) */
  alias?: string;
  /** the material library's cloth it's drawn in (its UVs in metres) */
  fabric?: string;
  /** how far off the body it stands (dm): the extras sit over the thickest worn (coatOf) */
  thick?: number;
  /** a CC0 hair: hides no skin */
  hair?: boolean;
  /** a second piece off the skirt's cone (a dress's, a coat's) */
  skirt?: WearSpec;
}
/** The landmarks the garments are cut by (MakeHuman space: decimetres, y up, facing +z). */
export type WearLm = Record<string, [number, number, number]>;

const TORSO = 0;
const ARM_L = 1;
const ARM_R = 2;
const LEG_L = 3;
const LEG_R = 4;
const HEAD = 5;
const M_T = 0.15;
const M_Y = 0.35;
const COLLAR = 1.0;
const NECK_RISE = 0.6;

const level = (lm: WearLm, l: [string, number]) => (lm[l[0]]?.[1] ?? 0) + l[1];

/** Whether `spec` covers a vertex of kind `kind`, `t` along its limb, at height `y` (`front`, `rad`, `dx`:
 *  off the neck — in front, round its axis, across) — `mt`, `my` in from its edges (0: its cut). As
 *  wear.py `covers`. */
export function covers(
  spec: WearSpec,
  kind: number,
  t: number,
  y: number,
  front: number,
  rad: number,
  dx: number,
  lm: WearLm,
  mt = M_T,
  my = M_Y,
): boolean {
  if (((spec.cc0 || spec.alias) && !spec.below) || spec.sewn) return false;
  if (spec.skirt && covers(spec.skirt, kind, t, y, front, rad, dx, lm, mt, my)) return true;
  const arm = kind === ARM_L || kind === ARM_R;
  const leg = kind === LEG_L || kind === LEG_R;
  if (spec.below) return leg && y <= level(lm, spec.below) - my;
  if (spec.helper === "head") return kind === HEAD && y >= (lm.brow?.[1] ?? 0) + (spec.above ?? 0) + my;
  const hem = spec.hem ? level(lm, spec.hem) : -1e9;
  const top = spec.top ? level(lm, spec.top) : 1e9;
  if (spec.helper === "skirt") return kind === TORSO && y >= hem + my && y <= top - my;
  if (kind === TORSO && spec.bib) {
    // (as wear.py: the bib, the back panel, the straps)
    const ny = lm.neck?.[1] ?? 0;
    const bib = front > 0.3 && dx < 0.75 - my && y <= ny - 1.3 - my;
    const back = front < -0.3 && dx < 0.6 - my && y <= (lm.waist?.[1] ?? 0) + 0.7 - my;
    const straps = Math.abs(dx - 0.62) < 0.13 - my * 0.3 && y <= ny - 0.3 - my;
    if (bib || back || straps) return y >= hem + my;
  }
  if (kind === TORSO) {
    if (y < hem + my || y > top - my) return false;
    if (spec.neck !== undefined) {
      // (a U: rising away from the neck's axis, wear.py neckline)
      const k = Math.min(1, Math.max(0, (rad - 0.55) / ((spec.hole ?? COLLAR) - 0.55)));
      const ny = lm.neck?.[1] ?? 0;
      let dip = Math.min(1, Math.max(0, front));
      // (a V: as deep as the scoop at the middle, straight up its sides)
      if (spec.vee) dip *= Math.min(1, Math.max(0, 1 - dx / spec.vee));
      const line = Math.min(ny - spec.neck - (spec.scoop ?? 0) * dip + NECK_RISE * k * k, ny - 0.1);
      if (y > line - my && rad < (spec.hole ?? COLLAR) + my) return false;
    }
    return true;
  }
  if (arm) return spec.sleeve !== undefined && spec.sleeve !== null && t <= spec.sleeve - mt;
  if (leg) {
    if (spec.legs !== undefined) return t <= spec.legs - mt && y <= top - my;
    return spec.hem !== undefined && y >= hem + my;
  }
  return false;
}

/** (plan 134) A sewn garment skinned off the skin: its `_off` (sew.py) is how far each point stands off the skin
 *  under it at rest. The skin's point is skinned and the distance kept, turned by the skinning: skinned as it
 *  stands, a blend of two bones through a big turn (an arm raised) shortens whatever stands off the skin — a
 *  centimetre of ease at the armpit to a few millimetres — and the cloth sank into the body. */
export function offsetPiece(then: Piece | null): Piece {
  return {
    key: `life-off${then ? `+${then.key}` : ""}`,
    patch(sh: Shader, r) {
      then?.patch(sh, r);
      if (!sh.vertexShader.includes("#include <skinning_vertex>"))
        console.warn("life-off: no skinning_vertex to replace");
      // (a back face whose cloth faces the eye — a raised arm folds a few of a garment's triangles over in the
      // armpit, and their backs, turned to the eye, lit up in light flecks — lit by the cloth's own normal, so it
      // shades as the cloth round it. A back face meant to be seen, a collar's fall, the inside through a neckline,
      // its cloth's normal turned away: lit as three lights it)
      if (!(globalThis as { __lifeBackLit?: boolean }).__lifeBackLit)
        sh.fragmentShader = sh.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          "#include <normal_fragment_maps>\n#if defined( DOUBLE_SIDED ) && ! defined( FLAT_SHADED )\n\tif ( ! gl_FrontFacing && dot( normalize( vNormal ), normalize( vViewPosition ) ) > 0.0 ) normal = - normal;\n#endif",
        );
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 _off;").replace(
        "#include <skinning_vertex>",
        `#ifdef USE_SKINNING
	mat4 lifeSk = bindMatrixInverse * ( boneMatX * skinWeight.x + boneMatY * skinWeight.y + boneMatZ * skinWeight.z + boneMatW * skinWeight.w ) * bindMatrix;
	float lifeOL = length( _off );
	vec3 lifeOT = mat3( lifeSk ) * _off;
	transformed = ( lifeSk * vec4( transformed - _off, 1.0 ) ).xyz + ( lifeOL > 1e-5 ? normalize( lifeOT ) * lifeOL : vec3( 0.0 ) );
#endif`,
      );
    },
  };
}

/** (plan 162 phase 1) A made thing's plain parts merged in Blender — a shoe's sole, trims, eyelets and stitching as one
 *  mesh: each point its part's colour (`_col`, linear) and its roughness, metalness and, on a row of stitches, how many
 *  stitches along it it is (`_rms`; −1 off a stitch). The stitches are a strip along their row: a stitch is the dash
 *  of it this cuts out (the plan's trim texture, drawn by the shader — no file). The material's own roughness and
 *  metalness are 1, so each point's are its part's. */
export const STITCH_DASH = 0.62;
export function plainPiece(then: Piece | null): Piece {
  return {
    key: `life-plain${then ? `+${then.key}` : ""}`,
    patch(sh: Shader, r) {
      then?.patch(sh, r);
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec3 _rms;\nattribute vec3 _col;\nvarying vec3 vLifeRms;\nvarying vec3 vLifeCol;",
        )
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLifeRms = _rms;\nvLifeCol = _col;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vLifeRms;\nvarying vec3 vLifeCol;")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
diffuseColor.rgb *= vLifeCol;
if ( vLifeRms.z >= 0.0 && fract( vLifeRms.z ) > ${STITCH_DASH} ) discard;`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor *= vLifeRms.x;")
        .replace(
          "#include <metalnessmap_fragment>",
          "#include <metalnessmap_fragment>\nmetalnessFactor *= vLifeRms.y;",
        );
    },
  };
}

/** Marks in `out` the points of `g` standing where one of `hides` is (within 1.5 mm: the files' quantising). */
export function hiddenAt(g: BufferGeometry, hides: Float32Array[], out: Uint8Array): void {
  pointsAt(g, hides, 3, (i) => {
    out[i] = 1;
  });
}

/** (plan 134) The body's places under sewn garments drawn further in (sew.py tucked_skin): `tucks` as x, y, z,
 *  depth (m) — a new position attribute (each point in along its normal by the deepest), or null if none. */
export function tuckedPositions(g: BufferGeometry, tucks: Float32Array[]): Float32Array | null {
  if (!tucks.length) return null;
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal");
  if (!nor) return null;
  const by = new Float32Array(pos.count);
  pointsAt(g, tucks, 4, (i, list, j) => {
    by[i] = Math.max(by[i], list[j + 3]);
  });
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i) - nor.getX(i) * by[i];
    out[i * 3 + 1] = pos.getY(i) - nor.getY(i) * by[i];
    out[i * 3 + 2] = pos.getZ(i) - nor.getZ(i) * by[i];
  }
  return out;
}

/** (plan 134) The body's `_lift` from sewn garments' `lifts` (x, y, z, side 1 L / 2 R): the skin under the cloth
 *  round an armpit, not drawn while that arm is raised (chars/life.ts) — null if none. */
export function liftOf(g: BufferGeometry, lifts: Float32Array[]): Float32Array | null {
  if (!lifts.length) return null;
  const out = new Float32Array(g.getAttribute("position").count);
  pointsAt(g, lifts, 4, (i, list, j) => {
    out[i] = list[j + 3];
  });
  return out;
}

/** Each point of `g` standing where one of `lists`' (stride `stride`, x y z first) is, within 1.5 mm — `hit` with
 *  the point and where in the list its match starts, a list at a time. (plan 161 phase 3) Each list's matches kept,
 *  by the geometry's positions and the list (both the files', never changed): an outfit's body, its layers and their
 *  lifts were matched again for every outfit with that garment in it, ~20 ms a person made. */
function pointsAt(
  g: BufferGeometry,
  lists: Float32Array[],
  stride: number,
  hit: (i: number, list: ArrayLike<number>, j: number) => void,
): void {
  const pos = g.getAttribute("position");
  let per = matched.get(pos);
  if (!per) {
    per = new WeakMap();
    matched.set(pos, per);
  }
  for (const list of lists) {
    let m = per.get(list);
    if (!m) {
      m = matchesOf(pos, list, stride);
      per.set(list, m);
    }
    for (let k = 0; k < m.length; k += 2) hit(m[k], list, m[k + 1]);
  }
}
const matched = new WeakMap<object, WeakMap<Float32Array, Int32Array>>();

/** (pointsAt's matching) each point of `pos` and the start of the first of `h`'s within 1.5 mm, in pairs */
function matchesOf(
  pos: { count: number; getX(i: number): number; getY(i: number): number; getZ(i: number): number },
  h: Float32Array,
  stride: number,
): Int32Array {
  const cell = 0.004;
  // (a cell by its number — ±2 m in 4 mm cells fits 10 bits an axis: a string a cell made it ~3× slower; each cell
  // its list's starts)
  const grid = new Map<number, number[]>();
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);
  for (let i = 0; i + stride - 1 < h.length; i += stride) {
    const k = key(Math.floor(h[i] / cell), Math.floor(h[i + 1] / cell), Math.floor(h[i + 2] / cell));
    const at = grid.get(k);
    if (at) at.push(i);
    else grid.set(k, [i]);
  }
  const out: number[] = [];
  const tol = 0.0015 ** 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    const cz = Math.floor(z / cell);
    search: for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const at = grid.get(key(cx + a, cy + b, cz + c));
          if (!at) continue;
          for (const j of at) {
            const dx = h[j] - x;
            const dy = h[j + 1] - y;
            const dz = h[j + 2] - z;
            if (dx * dx + dy * dy + dz * dz < tol) {
              out.push(i, j);
              break search;
            }
          }
        }
  }
  return Int32Array.from(out);
}

/** The body's triangles that still show under `specs` (and under the person's own outfit, `own`) — null
 *  if the body doesn't say what its vertices are (a file from before phase 5). */
export function bodyIndex(
  g: BufferGeometry,
  specs: WearSpec[],
  lm: WearLm,
  own: boolean,
  /** how far inside a covering garment's edges (along a limb; dm): a garment under another, further in —
   *  at the default a gap opened at a tee's hem over the jeans */
  mt = M_T,
  my = M_Y,
  /** (plan 134) the points a sewn garment hides from every eye, as places (sew.py hidden_skin) */
  hides: Float32Array[] = [],
): number[] | null {
  const w = g.getAttribute("_wear");
  const n = g.getAttribute("_neck");
  const index = g.getIndex();
  if (!w || !n || !index) return null;
  const hidden = new Uint8Array(w.count);
  if (hides.length) hiddenAt(g, hides, hidden);
  for (let i = 0; i < w.count; i++) {
    const raw = w.getX(i);
    const under = raw > 7.5;
    if (own && under) {
      hidden[i] = 1;
      continue;
    }
    const kind = Math.round(under ? raw - 8 : raw);
    const t = w.getY(i);
    const y = w.getZ(i);
    const front = n.getX(i);
    const rad = n.getY(i);
    const dx = n.itemSize > 2 ? n.getZ(i) : 0;
    for (const s of specs)
      if (covers(s, kind, t, y, front, rad, dx, lm, mt, my)) {
        hidden[i] = 1;
        break;
      }
  }
  const out: number[] = [];
  for (let k = 0; k < index.count; k += 3) {
    const a = index.getX(k);
    const b = index.getX(k + 1);
    const c = index.getX(k + 2);
    if (!hidden[a] && !hidden[b] && !hidden[c]) out.push(a, b, c);
  }
  return out;
}

/** What a worn piece is coloured as — by its slot (the keys: top-, bottom-, outer-, shoes-, hat-, hair-,
 *  beard-, eyewear-, extra-, as the wardrobe's own slots): the avatar's colour for that slot, or their hair's. */
export type WearRole = "top" | "bottom" | "outer" | "shoes" | "hat" | "hair" | "eyewear" | "extra";
export function roleOf(name: string): WearRole {
  const n = name.replace(/^wear-/, "");
  if (/^(hair|beard)-/.test(n) || /^(brows|lashes)(-groom)?$/.test(n)) return "hair";
  const slot = n.split("-")[0];
  return slot === "bottom" ||
    slot === "outer" ||
    slot === "shoes" ||
    slot === "hat" ||
    slot === "eyewear" ||
    slot === "extra"
    ? slot
    : "top";
}

/** Hair or a beard (their material is the hair's: cut out by its alpha, both sides). */
export const isHair = (name: string): boolean =>
  name === "hair" || /^wear-(hair|beard)-/.test(name) || /^wear-(brows|lashes)-groom$/.test(name);

/** A garment's pattern: its two colours in bands off its rest place (metres; it has no UVs) — stripes
 *  across, or a plaid's two ways round. Its own part of its material (the room's light after it). */
export type WearPattern = "plain" | "stripes" | "plaid" | "check" | "dots" | "tweed";
export function patternPiece(
  kind: WearPattern,
  a: { r: number; g: number; b: number },
  b: { r: number; g: number; b: number },
): Piece {
  const u = {
    lifeA: { value: [a.r, a.g, a.b] },
    lifeB: { value: [b.r, b.g, b.b] },
  };
  const band =
    kind === "stripes"
      ? "float k = smoothstep( 0.46, 0.54, abs( fract( vLifeRest.y * 12.0 ) - 0.5 ) * 2.0 );"
      : kind === "check"
        ? // (gingham: small even bands both ways, their crossings the darkest)
          `vec2 g = step( 0.5, fract( vec2( vLifeRest.y, vLifeRest.x + vLifeRest.z ) * 16.0 ) );
	float k = ( g.x + g.y ) * 0.5;`
        : kind === "dots"
          ? `vec2 c = fract( vec2( vLifeRest.y, vLifeRest.x + vLifeRest.z ) * 14.0 ) - 0.5;
	float k = 1.0 - smoothstep( 0.17, 0.22, length( c ) );`
          : kind === "tweed"
            ? // (a flecked weave: the two colours in a fine broken noise)
              `vec3 q = vLifeRest * 240.0; // (finer than at first: up close at 90 its flecks read as blocks — plan 74)
	float n = fract( sin( dot( floor( q ), vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 );
	float k = step( 0.62, n ) * 0.8;`
            : // (a plaid: bands up and round, where they cross the darker; a thin line through each)
              `vec2 q = vec2( vLifeRest.y * 7.0, ( vLifeRest.x + vLifeRest.z ) * 7.0 );
	vec2 f = abs( fract( q ) - 0.5 ) * 2.0;
	vec2 s = smoothstep( 0.55, 0.62, f );
	vec2 l = 1.0 - smoothstep( 0.04, 0.08, abs( fract( q * 2.0 + 0.25 ) - 0.5 ) );
	float k = clamp( ( s.x + s.y ) * 0.5 + ( l.x + l.y ) * 0.18, 0.0, 1.0 );`;
  return {
    key: `life-pattern-${kind}`,
    patch(sh: Shader) {
      sh.uniforms.lifeA = u.lifeA;
      sh.uniforms.lifeB = u.lifeB;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vLifeRest;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLifeRest = position;");
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vLifeRest;\nuniform vec3 lifeA;\nuniform vec3 lifeB;",
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
{
	${band}
	diffuseColor.rgb *= mix( lifeA, lifeB, k );
}`,
        );
    },
  };
}

/** How much a cloth folds (plan 74 phase 3): a soft knit most, denim's larger stiffer folds a little less,
 *  a thick wool or tweed least. By the material library's fabric. */
export const FOLD_BY_FABRIC: Record<string, number> = {
  linen: 1,
  twill: 0.85,
  herringbone: 0.6,
  boucle: 0.45,
  tweed: 0.45,
  // (plan 134: sewn denim — its folds the simulation's, a little of the painted ones for its details to ride)
  denim: 0.15,
  wool: 0.15,
  // (a sewn knit's: hardly any painted folds — its details, a hoodie's ribs and pouch, ride on it)
  jersey: 0.04,
};

/** How strong a garment's weave is in its normal against the library's cloth (plan 74): a coat's
 *  herringbone read as a loud zigzag, a sweater's boucle as popcorn. */
export const WEAVE_DEPTH_BY_FABRIC: Record<string, number> = {
  linen: 1,
  twill: 0.8,
  herringbone: 0.45,
  boucle: 0.4,
  tweed: 0.6,
  // (a coat's wool: its weave deep — at the photograph's own depth it read thin)
  wool: 1.8,
};

/** (plan 134) A sewn garment's cloth by its fabric, where it differs from the painted garments': its folds the
 *  simulation's (`fold` the painted ones' strength, a little for its details), its weave (`weave` how much finer,
 *  `depth` how strong) — a shirt's linen at the painted shirt's read as a coarse grid. */
export const SEWN_CLOTH: Record<string, { fold?: number; weave?: number; depth?: number; sewnDetails?: boolean }> = {
  // (`sewnDetails`: its placket, buttons, cuffs and pocket are sewn — not painted too)
  linen: { fold: 0.06, weave: 6, depth: 0.35, sewnDetails: true },
  // (a flannel's brushed twill: soft, its diagonal faint)
  twill: { fold: 0.06, weave: 4, depth: 0.3, sewnDetails: true },
  // (a blazer's herringbone: its folds the simulation's — at the painted coat's strength they stood on its sides in
  // dark streaks — its zigzag finer and quieter)
  herringbone: { fold: 0.06, weave: 3, depth: 0.35, sewnDetails: true },
  // (a sportcoat's tweed: its folds the simulation's, its weave finer and quieter, as the blazer's herringbone)
  tweed: { fold: 0.06, weave: 3, depth: 0.4, sewnDetails: true },
};

/** How much finer a garment's weave is than the library's cloth (plan 74 phase 3): at the library's scale
 *  a tee's knit read as a chunky sweater's. */
/** (plan 134 phase 4) a made shoe's upper: its cloth's or leather's repeats over the library's (UVs in metres) — a
 *  shoe's grain is fine */
export const SHOE_WEAVE: Record<string, number> = { leather: 6, twill: 4, linen: 7 };
export const WEAVE_BY_FABRIC: Record<string, number> = {
  linen: 3,
  twill: 2,
  herringbone: 2,
  boucle: 1.4,
  tweed: 1.6,
};

/** What a garment is made of, drawn by its cloth's shader (plan 74): a front placket and its buttons,
 *  an open front, a chest pocket, ribbed hems and cuffs; a waistband and its belt loops, a fly, front
 *  and back pockets; the seams, topstitched in a thread of their own (jeans'). By the garment's name. */
export interface GarmentDetail {
  /** 0 none, 1 a full placket (a shirt), 2 a short one (a polo, a henley), 3 an open front (a coat) */
  placket?: 0 | 1 | 2 | 3;
  buttons?: number;
  chestPocket?: boolean;
  rib?: boolean;
  /** 1 a plain band, 2 with belt loops */
  waistband?: 0 | 1 | 2;
  fly?: boolean;
  /** 1 jeans' scooped, 2 slanted */
  frontPockets?: 0 | 1 | 2;
  backPockets?: boolean;
  /** (plan 134) denim's wash: faded thigh fronts and seat, whiskers, honeycombs behind the knees, slubs; copper
   *  rivets at the front pockets and the waistband's button */
  wash?: boolean;
  /** (plan 134) a hoodie's kangaroo pouch: across the front over the hem's band, its sides open on the slant */
  pouch?: boolean;
  /** the topstitching's thread (jeans'), linear rgb */
  thread?: [number, number, number];
  cuffs?: boolean;
}

const GOLD: [number, number, number] = [0.62, 0.42, 0.16];
const TROUSERS: GarmentDetail = { waistband: 2, fly: true, frontPockets: 2 };
const SWEATER: GarmentDetail = { rib: true, cuffs: true };
export const DETAILS: Record<string, GarmentDetail> = {
  "top-shirt": { placket: 1, buttons: 7, chestPocket: true, cuffs: true },
  "top-flannel": { placket: 1, buttons: 7, chestPocket: true, cuffs: true },
  "top-shirttie": { placket: 1, buttons: 7, cuffs: true },
  "top-polo": { placket: 2, buttons: 2 },
  "top-henley": { placket: 2, buttons: 3 },
  "top-sweater": SWEATER,
  "top-turtleneck": SWEATER,
  "top-sweatshirt": SWEATER,
  "top-hoodie": { ...SWEATER, pouch: true },
  "top-fleece": { rib: true },
  // (plan 134: sewn — its band and buttons its own; painted, only its ribs)
  "top-cardigan": { rib: true, cuffs: true },
  // (plan 134: sewn — its front, lapels, collar and buttons its own)
  "top-blazer": {},
  // (plan 134: sewn — its collar, zip and bands its own)
  "top-jacket": {},
  // (plan 134: sewn — its channels, collar, zip and bands its own)
  "top-puffer": {},
  "outer-coat": { placket: 3, buttons: 4 },
  // (plan 134: sewn — its front, lapels, collar and buttons its own)
  "outer-raincoat": {},
  // (plan 134: sewn — its front, lapels, collar and buttons its own)
  "outer-sportcoat": {},
  // (plan 134: sewn — its collar, placket, buttons, pockets and cuffs its own; no painted thread: its seams' lines,
  // painted by the old garment's UVs, ran across the sewn one's shoulders in bright stripes)
  "outer-denim": {},
  // (plan 134: sewn — its hood, zip and bands its own)
  "outer-parka": {},
  // (plan 134: sewn — its channels, collar, zip and bands its own)
  "outer-puffer": {},
  // (plan 134: sewn — its channels, collar, zip and armholes its own)
  "outer-vest": {},
  "bottom-jeans": { waistband: 2, fly: true, frontPockets: 1, backPockets: true, thread: GOLD, wash: true },
  "bottom-trousers": TROUSERS,
  "bottom-chinos": TROUSERS,
  "bottom-suit": TROUSERS,
  "bottom-cargo": TROUSERS,
  "bottom-shorts": TROUSERS,
  "bottom-joggers": { waistband: 1 },
  "bottom-wide": { waistband: 1 },
  "bottom-snowpants": { waistband: 1 },
  "bottom-leggings": { waistband: 1 },
  "bottom-skirt": { waistband: 1 },
  "bottom-pleated": { waistband: 1 },
  "bottom-longskirt": { waistband: 1 },
};

/** Where a garment's details sit (metres up its torso's UVs, MakeHuman's rest): a bottom's top, a top's
 *  hem, the neck joint; and a sleeve's end along the arm (0…2). */
export function detailLevels(spec: WearSpec | undefined, lm: WearLm): [number, number, number, number] {
  const at = (l?: [string, number]) => (l && lm[l[0]] ? (lm[l[0]][1] + l[1]) * 0.1 : -9);
  return [
    spec?.cutTop ?? at(spec?.top),
    spec?.cutHem ?? at(spec?.hem),
    lm.neck ? lm.neck[1] * 0.1 : -9,
    spec?.sleeve ?? -9,
  ];
}

/** A garment's folds (plan 74 phase 3) and its details (plan 74, the clothes' second pass): the cloth
 *  isn't a smooth shell — a height field over its UVs (in metres: round the limb or the body, and along
 *  it) and what each vertex is (`_wear`: kind, along its limb), laid into its normal through the UVs'
 *  own tangent frame, a little shade in the creases:
 *  - at a bend (the elbow, the back of the knee) creases a couple of centimetres apart, in patches;
 *  - down a limb, long soft folds; at a trouser's hem, the cloth stacked over the shoe;
 *  - on the torso, the cloth's weight in soft folds falling, a few faint creases across;
 *  - its details (GarmentDetail): grooves, raised bands and buttons in the height, the thread's colour.
 *  The torso's UVs: u round it from the front (+ the wearer's left; the sides at ±0.22, the back at
 *  ±0.44), v its height; a leg's u round it from its outside or inside (seams where sin(u/0.07) = 0); an
 *  arm's from under it. `strength` by its fabric (FOLD_BY_FABRIC); `top`: a top's or a coat's hips as its
 *  torso (wear.py unwraps them with it). One program for every garment: the rest are uniforms. */
export function foldPiece(
  strength: number,
  then: Piece | null = null,
  top = false,
  detail: GarmentDetail = {},
  levels: [number, number, number, number] = [-9, -9, -9, -9],
): Piece {
  const d = detail;
  const u = {
    lifeFold: { value: strength },
    lifeTop: { value: top ? 1 : 0 },
    lifeDetA: { value: [d.placket ?? 0, d.buttons ?? 0, d.chestPocket ? 1 : 0, d.rib ? 1 : 0] },
    lifeDetB: { value: [d.waistband ?? 0, d.fly ? 1 : 0, d.frontPockets ?? 0, d.backPockets ? 1 : 0] },
    lifeLv: { value: levels },
    lifeThread: { value: d.thread ? [...d.thread, 1] : [0, 0, 0, 0] },
    lifeCuff: { value: d.cuffs ? 1 : 0 },
    lifeWash: { value: d.wash ? 1 : 0 },
    lifePouch: { value: d.pouch ? 1 : 0 },
  };
  return {
    key: `life-fold${then ? `+${then.key}` : ""}`,
    patch(sh: Shader, r) {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec3 _wear;\nvarying vec2 vLifeFoldUv;\nvarying vec2 vLifeWear;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvLifeFoldUv = vec2( uv.x, 1.0 - uv.y );\nvLifeWear = _wear.xy;",
        );
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
varying vec2 vLifeFoldUv;
varying vec2 vLifeWear;
uniform float lifeFold;
uniform float lifeTop;
uniform vec4 lifeDetA;
uniform vec4 lifeDetB;
uniform vec4 lifeLv;
uniform vec4 lifeThread;
uniform float lifeCuff;
uniform float lifeWash;
uniform float lifePouch;
// (a thread line's width: never under the pixel's, or a line a millimetre wide broke into dots; plan 134)
float lifeThW = 0.0011;
float lifeMetal = 0.0;
// (a smoothstep either way round: GLSL's is undefined with its edges reversed)
float lifeSs( float a, float b, float x ) { return a < b ? smoothstep( a, b, x ) : 1.0 - smoothstep( b, a, x ); }
float lifeN( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	float a = fract( sin( dot( i, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
	float b = fract( sin( dot( i + vec2( 1.0, 0.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
	float c = fract( sin( dot( i + vec2( 0.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
	float d = fract( sin( dot( i + vec2( 1.0, 1.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
	return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
float lifeKind( vec2 w ) {
	float kind = floor( w.x + 0.5 );
	if ( lifeTop > 0.5 && kind > 2.5 && kind < 4.5 ) kind = 0.0;
	return kind;
}
// a line d away (metres), w wide
float lifeLn( float d, float w ) { return 1.0 - smoothstep( 0.0, w, abs( d ) ); }
// the cloth's height off its shell (metres): q its UVs (round, along — v up the torso: the file's are
// flipped, glTF's), w its kind and place along a limb
float lifeFoldH( vec2 q, vec2 w ) {
	float kind = lifeKind( w );
	float t = w.y;
	float h = 0.0;
	if ( kind > 0.5 && kind < 4.5 ) {
		bool leg = kind > 2.5;
		// creases at the bend: short broken ones a couple of centimetres apart, a little diagonal, in
		// patches (regular rings read as an accordion)
		float bend = exp( - pow( ( t - 1.0 ) / ( leg ? 0.17 : 0.13 ), 2.0 ) );
		float spot = smoothstep( 0.35, 0.75, lifeN( q * vec2( 22.0, 9.0 ) ) );
		h += bend * spot * 0.0016 * sin( q.y * 230.0 + q.x * 60.0 + 3.0 * lifeN( q * vec2( 12.0, 5.0 ) ) );
		// long soft folds down the limb, a little twisted
		h += 0.0042 * sin( q.x * 78.0 + q.y * 6.0 + 3.5 * lifeN( q * vec2( 4.0, 2.5 ) ) );
		// a trouser's hem stacked over the shoe
		if ( leg ) h += smoothstep( 1.6, 1.92, t ) * smoothstep( 0.3, 0.7, lifeN( q * vec2( 16.0, 8.0 ) ) ) * 0.0022 * sin( q.y * 179.5 + q.x * 40.0 + 4.0 * lifeN( q * vec2( 7.0, 5.0 ) ) );
	} else if ( kind < 0.5 ) {
		// the torso: the cloth's weight in soft folds falling, wandering; a few faint creases across, in
		// patches (lit from above, creases across shade far more than folds down)
		// (round the body by its angle, the noise off the circle: where its UVs wrap round at the back, a
		// pattern by u jumped — a seam down the back)
		float ang = q.x / 0.14;
		vec2 c = vec2( cos( ang ), sin( ang ) );
		h += 0.0065 * sin( ang * 7.0 + 4.0 * lifeN( c * 1.6 + vec2( q.y * 4.0, - q.y * 2.0 ) ) );
		h += 0.0005 * sin( q.y * 140.0 + ang * 4.0 + 3.0 * lifeN( c * 3.0 + vec2( q.y * 6.0, q.y * 3.0 ) ) ) * smoothstep( 0.55, 0.85, lifeN( c * 2.5 + vec2( q.y * 7.0, 0.0 ) ) );
	}
	return h * lifeFold;
}
// (a rib a few millimetres apart fades out before it's smaller than the pixels: it shimmered in stripes)
float lifeRibFade = 1.0;
// its details: x the height (metres), y how much darker, z the thread's share
vec3 lifeDetail( vec2 q, vec2 w ) {
	float kind = lifeKind( w );
	float a = q.x, v = q.y, t = w.y;
	float h = 0.0, ink = 0.0, thr = 0.0;
	float vTop = lifeLv.x, vHem = lifeLv.y, vNeck = lifeLv.z, sleeve = lifeLv.w;
	if ( kind < 0.5 ) {
		float aa = abs( a );
		// the side seams (and a topstitch beside them)
		float ss = aa - 0.22;
		h -= 0.0007 * lifeLn( ss, 0.0022 );
		thr += lifeThread.w * lifeLn( ss - 0.004, lifeThW );
		float pl = lifeDetA.x;
		if ( pl > 0.5 ) {
			bool open = pl > 2.5;
			float top = vNeck - 0.02;
			float bot = pl > 1.5 && pl < 2.5 ? vNeck - 0.24 : vHem;
			if ( v < top && v > bot - 0.01 ) {
				if ( ! open ) {
					// a placket: a raised strip down the front, stitched each side
					h += 0.0006 * ( 1.0 - smoothstep( 0.012, 0.015, aa ) );
					h -= 0.0008 * lifeLn( aa - 0.0145, 0.0014 );
				} else {
					// an open front: its edge over the other side, a shadow under it
					h -= 0.0016 * lifeLn( a - 0.006, 0.0024 );
					ink += 0.3 * lifeLn( a - 0.003, 0.003 ) * step( a, 0.006 );
					thr += lifeThread.w * lifeLn( a - 0.016, lifeThW );
				}
			}
			float n = lifeDetA.y;
			if ( n > 0.5 ) {
				float bx = open ? - 0.024 : 0.0;
				float sp = open ? 0.11 : ( pl > 1.5 ? 0.06 : 0.085 );
				float first = open ? vNeck - ( n > 2.5 ? 0.36 : 0.52 ) : vNeck - 0.06;
				float k = clamp( floor( ( first - v ) / sp + 0.5 ), 0.0, n - 1.0 );
				vec2 c = vec2( bx, first - k * sp );
				if ( c.y > vHem + 0.025 ) {
					float R = open ? 0.0095 : 0.0055;
					float r = length( vec2( a, v ) - c );
					float b = 1.0 - smoothstep( R * 0.85, R, r );
					h += 0.0018 * b * sqrt( max( 0.0, 1.0 - r * r / ( R * R ) ) );
					ink -= 0.1 * b;
					// its holes
					ink += 0.35 * b * ( 1.0 - smoothstep( 0.0007, 0.0012, min( length( vec2( a, v ) - c - vec2( R * 0.3, 0.0 ) ), length( vec2( a, v ) - c + vec2( R * 0.3, 0.0 ) ) ) ) );
				}
			}
		}
		// a chest pocket, the wearer's left
		if ( lifeDetA.z > 0.5 ) {
			float x0 = 0.035, x1 = 0.105, y0 = vNeck - 0.25, y1 = vNeck - 0.12;
			if ( a > x0 - 0.003 && a < x1 + 0.003 && v > y0 - 0.003 && v < y1 + 0.003 ) {
				float e = min( min( abs( a - x0 ), abs( a - x1 ) ), abs( v - y0 + 0.008 * ( 1.0 - abs( ( a - 0.07 ) / 0.035 ) ) ) );
				h -= 0.0007 * lifeLn( e, 0.0014 );
				ink += 0.18 * lifeLn( v - y1, 0.0025 );
				h += 0.0004 * step( v, y1 ) * step( y0, v ) * step( x0, a ) * step( a, x1 );
			}
		}
		// a ribbed hem
		if ( lifePouch > 0.5 ) {
			// (plan 134) the pouch: a panel across the front from over the hem's band, its top straight, its sides
			// open on the slant for the hands — its edges a groove and a double row of stitching, the panel raised
			float y0 = vHem + 0.06, y1 = vHem + 0.21;
			float sx = mix( 0.165, 0.095, clamp( ( v - y0 - 0.04 ) / ( y1 - y0 - 0.04 ), 0.0, 1.0 ) );
			if ( aa < 0.17 && v > y0 - 0.004 && v < y1 + 0.004 ) {
				float e = min( abs( v - y1 ) + step( 0.095, aa ) * 1.0, abs( aa - sx ) );
				e = min( e, abs( v - y0 ) + step( 0.165, aa ) );
				float inside = step( aa, sx ) * step( y0, v ) * step( v, y1 );
				h += 0.0009 * inside;
				h -= 0.0010 * lifeLn( e, 0.0018 );
				ink += 0.16 * lifeLn( e, 0.0022 ) + 0.05 * lifeLn( abs( aa - sx ), 0.004 ) * step( y0 + 0.04, v );
				// (a row of stitching just in from its edges, tone on tone)
				ink += 0.09 * lifeLn( e - 0.006, lifeThW ) * inside;
			}
		}
		if ( lifeDetA.w > 0.5 && v < vHem + 0.055 ) {
			ink += 0.06;
			h += 0.0005 * sin( a * 900.0 ) * lifeRibFade;
			h -= 0.0007 * lifeLn( v - vHem - 0.055, 0.002 );
		}
		// a bottom's top: its waistband, belt loops, fly, pockets
		float wb = lifeDetB.x;
		if ( wb > 0.5 && v > vTop - 0.042 ) {
			h += 0.0007;
			h -= 0.0009 * lifeLn( v - vTop + 0.042, 0.0016 );
			thr += lifeThread.w * ( lifeLn( v - vTop + 0.036, lifeThW ) + lifeLn( v - vTop + 0.008, lifeThW ) );
		}
		if ( wb > 1.5 && v > vTop - 0.05 ) {
			float lp = min( min( abs( aa - 0.06 ), abs( aa - 0.19 ) ), min( abs( aa - 0.31 ), abs( aa - 0.44 ) ) );
			h += 0.0016 * ( 1.0 - smoothstep( 0.004, 0.0055, lp ) );
		}
		if ( lifeDetB.y > 0.5 && v < vTop - 0.042 ) {
			float cy = vTop - 0.165;
			float d1 = v > cy ? abs( a - 0.024 ) : 1.0;
			float d2 = v <= cy && a > 0.0 ? abs( length( vec2( a, v - cy ) ) - 0.024 ) : 1.0;
			float fd = min( d1, d2 );
			h -= 0.0008 * lifeLn( fd, 0.0016 );
			thr += lifeThread.w * lifeLn( fd - 0.004, lifeThW );
			// the front's middle seam, down to the crotch
			if ( v < vTop - 0.04 ) h -= 0.0006 * lifeLn( a, 0.002 ) * step( v, cy + 0.024 );
		}
		float fp = lifeDetB.z;
		if ( fp > 0.5 && v < vTop - 0.04 && v > vTop - 0.17 ) {
			float e;
			if ( fp < 1.5 ) e = abs( length( vec2( ( aa - 0.135 ) / 0.075, ( v - vTop + 0.042 ) / 0.075 ) ) - 1.0 ) * 0.07;
			else {
				vec2 p0 = vec2( 0.08, vTop - 0.042 ), p1 = vec2( 0.135, vTop - 0.165 );
				vec2 pa = vec2( aa, v ) - p0, ba = p1 - p0;
				e = length( pa - ba * clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 ) );
			}
			if ( aa < 0.14 ) {
				h -= 0.0009 * lifeLn( e, 0.0018 );
				ink += 0.12 * lifeLn( e, 0.002 );
				thr += lifeThread.w * lifeLn( e - 0.004, lifeThW );
			}
		}
		if ( lifeWash > 0.5 ) {
			// (plan 134) copper rivets at the front pockets' outer corners, the waistband's button
			float rv = length( vec2( aa - 0.205, v - ( vTop - 0.05 ) ) );
			float bt = length( vec2( a, v - ( vTop - 0.021 ) ) );
			float mr = 1.0 - smoothstep( 0.0026, 0.0034, rv );
			float mb = 1.0 - smoothstep( 0.0075, 0.0088, bt );
			h += 0.0012 * mr + 0.0016 * mb * ( 1.0 - 0.4 * smoothstep( 0.002, 0.006, bt ) );
			lifeMetal = max( lifeMetal, max( mr, mb ) );
		}
		if ( lifeDetB.w > 0.5 ) {
			// back pockets: either side of the back's middle, their bottoms pointed
			float px = abs( aa - 0.33 );
			float y1 = vTop - 0.075, y0 = vTop - 0.205 - 0.016 * ( 1.0 - px / 0.06 );
			if ( px < 0.064 && v > y0 - 0.004 && v < y1 + 0.004 ) {
				float e = min( abs( px - 0.06 ), min( abs( v - y0 ), abs( v - y1 ) ) );
				h -= 0.0008 * lifeLn( e, 0.0016 );
				h += 0.0004 * step( px, 0.06 ) * step( y0, v ) * step( v, y1 );
				thr += lifeThread.w * ( lifeLn( e - 0.004, lifeThW ) + lifeLn( e - 0.008, lifeThW ) * step( 0.5, lifeThread.w ) );
			}
		}
	} else if ( kind > 2.5 && kind < 4.5 ) {
		// a leg's seams: outside and inside
		float s = abs( sin( q.x / 0.07 ) ) * 0.07;
		h -= 0.0007 * lifeLn( s, 0.0022 );
		thr += lifeThread.w * lifeLn( s - 0.004, lifeThW );
	} else if ( kind > 0.5 && kind < 2.5 ) {
		// a sleeve's seam, under the arm; a cuff at its end (ribbed on a sweater)
		h -= 0.0006 * lifeLn( abs( sin( q.x / 0.09 ) ) * 0.09, 0.0022 );
		if ( lifeCuff > 0.5 && sleeve > 1.5 && t > sleeve - 0.14 ) {
			ink += 0.06 * lifeDetA.w;
			h -= 0.0008 * lifeLn( ( t - sleeve + 0.14 ) * 0.25, 0.0018 );
			if ( lifeDetA.w > 0.5 ) h += 0.0005 * sin( q.x * 900.0 ) * lifeRibFade;
		}
	}
	return vec3( h, ink, clamp( thr, 0.0, 1.0 ) );
}`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
lifeRibFade = 1.0 - smoothstep( 0.0025, 0.006, fwidth( vLifeFoldUv.x ) );
lifeThW = max( 0.0011, 0.8 * max( fwidth( vLifeFoldUv.x ), fwidth( vLifeFoldUv.y ) ) );
vec3 lifeD = lifeDetail( vLifeFoldUv, vLifeWear );
lifeD.z *= 0.0011 / lifeThW;
float lifeH = lifeFoldH( vLifeFoldUv, vLifeWear );
diffuseColor.rgb *= 1.0 - 0.15 * smoothstep( 0.0, 0.006, - lifeH );
diffuseColor.rgb *= clamp( 1.0 - lifeD.y, 0.4, 1.2 );
diffuseColor.rgb = mix( diffuseColor.rgb, lifeThread.rgb, lifeD.z * 0.85 );
if ( lifeWash > 0.5 ) {
	// (plan 134) denim's wash: lighter where it's worn — the thighs' fronts, the seat — whiskers fanning off the
	// crotch, honeycombs behind the knees, and the cotton's slubs along the warp
	float kind = lifeKind( vLifeWear );
	vec2 q = vLifeFoldUv;
	float t = vLifeWear.y;
	float lite = 0.0;
	if ( kind > 2.5 && kind < 4.5 ) {
		float front = lifeSs( 0.025, 0.08, q.x ) * lifeSs( 0.2, 0.135, q.x );
		float back = lifeSs( -0.025, -0.08, q.x ) * lifeSs( -0.2, -0.135, q.x );
		lite += 0.36 * front * lifeSs( 0.1, 0.45, t ) * lifeSs( 1.05, 0.7, t ) * ( 0.7 + 0.6 * lifeN( q * vec2( 9.0, 4.0 ) ) );
		lite += 0.12 * front * lifeSs( 1.1, 1.3, t ) * lifeSs( 1.8, 1.45, t );
		float wl = abs( fract( q.x * 22.0 + t * 6.0 ) - 0.5 );
		lite += 0.3 * front * lifeSs( 0.4, 0.06, t ) * lifeSs( 0.1, 0.0, wl ) * lifeSs( 0.3, 0.7, lifeN( q * vec2( 34.0, 7.0 ) ) );
		float hc = abs( fract( t * 24.0 + 0.5 * lifeN( q * vec2( 20.0, 3.0 ) ) ) - 0.5 );
		lite += 0.24 * back * exp( - pow( ( t - 1.0 ) / 0.09, 2.0 ) ) * lifeSs( 0.12, 0.0, hc ) * lifeSs( 0.35, 0.75, lifeN( q * vec2( 26.0, 9.0 ) ) );
	} else if ( kind < 0.5 ) {
		float aa = abs( q.x );
		lite += 0.16 * lifeSs( 0.25, 0.35, aa ) * lifeSs( lifeLv.x - 0.08, lifeLv.x - 0.22, q.y ) * ( 0.7 + 0.6 * lifeN( q * vec2( 8.0, 6.0 ) ) );
	}
	lite += 0.1 * ( lifeN( q * vec2( 300.0, 16.0 ) ) - 0.5 ) * lifeRibFade;
	diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 1.7 + vec3( 0.025 ), clamp( lite, - 0.1, 0.6 ) );
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42, 0.25, 0.12 ), lifeMetal );
}
lifeH += lifeD.x;`,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
{
	// (the folds' and the details' slope, by a step either way along the UVs, through their own tangent
	// frame — three's; a short step: a seam is a couple of millimetres across)
	const float e = 0.0007;
	float hu = ( lifeFoldH( vLifeFoldUv + vec2( e, 0.0 ), vLifeWear ) + lifeDetail( vLifeFoldUv + vec2( e, 0.0 ), vLifeWear ).x - lifeH ) / e;
	float hv = ( lifeFoldH( vLifeFoldUv + vec2( 0.0, e ), vLifeWear ) + lifeDetail( vLifeFoldUv + vec2( 0.0, e ), vLifeWear ).x - lifeH ) / e;
	vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
	vec2 st0 = dFdx( vLifeFoldUv ), st1 = dFdy( vLifeFoldUv );
	vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
	vec3 T = q1p * st0.x + q0p * st1.x;
	vec3 B = q1p * st0.y + q0p * st1.y;
	float det = max( dot( T, T ), dot( B, B ) );
	float s = det == 0.0 ? 0.0 : inversesqrt( det );
	normal = normalize( normal - ( hu * T + hv * B ) * s );
}`,
        );
      then?.patch(sh, r);
    },
  };
}

/** What an avatar wears, by the wardrobe's slots (shared/avatar.ts): the garments' names as the files have
 *  them — `files` the ones made, `specs` their rules (an alias drawn as another). A dress stands for the
 *  bottom too (but leggings); bald is no hair (the file's own dropped); none, nothing. */
export function wornNames(a: AvatarLayers, specs: Record<string, WearSpec>, files: readonly string[]): string[] {
  const has = (n: string) => files.includes(n) || !!specs[n]?.alias;
  const out: string[] = [];
  const top = has(`top-${a.top}`) ? `top-${a.top}` : "top-tee";
  out.push(top);
  if (top !== "top-dress" || a.bottom === "leggings")
    out.push(has(`bottom-${a.bottom}`) ? `bottom-${a.bottom}` : "bottom-jeans");
  if (a.outer && a.outer !== "none" && has(`outer-${a.outer}`)) out.push(`outer-${a.outer}`);
  out.push(has(`shoes-${a.shoes}`) ? `shoes-${a.shoes}` : "shoes-sneakers");
  if (a.accessory && has(`hat-${a.accessory}`)) out.push(`hat-${a.accessory}`);
  if (a.hair === "bald") out.push("hair-bald");
  else if (has(`hair-${a.hair}`)) out.push(`hair-${a.hair}`);
  if (a.beard && a.beard !== "none" && has(`beard-${a.beard}`)) out.push(`beard-${a.beard}`);
  // (the glasses and the one more thing: props.py's, laid on the body — no skin hidden under them)
  if (a.eyewear && a.eyewear !== "none" && has(`eyewear-${a.eyewear}`)) out.push(`eyewear-${a.eyewear}`);
  // (plan 132: the face's own hair groomed, worn by everyone in place of the file's)
  for (const f of ["brows", "lashes"]) if (files.includes(f)) out.push(f);
  if (a.extra && a.extra !== "none" && has(`extra-${a.extra}`)) out.push(`extra-${a.extra}`);
  return out;
}

/** The wardrobe's pattern names as the patterns drawn ("trim", "none": plain). */
export function patternOf(name: string | undefined): WearPattern {
  return name === "stripes" || name === "plaid" || name === "check" || name === "dots" || name === "tweed"
    ? name
    : "plain";
}
