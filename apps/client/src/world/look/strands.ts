// Plan 133 — hair drawn as its strands (tools/art/life/strands.py → public/life/wear-<who>-bs/hair-<style>.strands):
// each segment of each strand a ribbon turned to the eye, skinned as the person is, at least a pixel wide (its true
// width a coverage it's drawn with: alpha to coverage, in the hair pass's multisampled target), lit along the strand
// — the shine, the coloured second highlight, the light through it — and darkened by how deep in the hair it is.
import {
  BufferAttribute,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MeshPhysicalMaterial,
  type Skeleton,
  SkinnedMesh,
  Sphere,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import type { Piece, Shader } from "./yulit";

export interface StrandData {
  strands: number;
  points: number;
  width: number;
  joints: string[];
  /** each point, glTF's axes (metres, rest) */
  pos: Float32Array;
  tan: Int8Array;
  occ: Uint8Array;
  joint: Uint8Array;
  weight: Uint8Array;
  /** per strand: random, width */
  per: Uint8Array;
}

/** A .strands file read (strands.py `write`). */
export function parseStrands(buf: ArrayBuffer): StrandData {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== "STRD") throw new Error("not a strands file");
  const hl = dv.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl))) as {
    strands: number;
    points: number;
    lo: number[];
    hi: number[];
    joints: string[];
    width: number;
  };
  const n = head.strands * head.points;
  let at = 8 + hl;
  const q = new Uint16Array(buf.slice(at, at + n * 6));
  at += n * 6;
  const tan = new Int8Array(buf.slice(at, at + n * 3));
  at += n * 3;
  const occ = new Uint8Array(buf.slice(at, at + n));
  at += n;
  const joint = new Uint8Array(buf.slice(at, at + n * 4));
  at += n * 4;
  const weight = new Uint8Array(buf.slice(at, at + n * 4));
  at += n * 4;
  const per = new Uint8Array(buf.slice(at, at + head.strands * 2));
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = head.lo[k] + (q[i * 3 + k] / 65535) * (head.hi[k] - head.lo[k]);
  return { strands: head.strands, points: head.points, width: head.width, joints: head.joints, pos, tan, occ, joint, weight, per };
}

/** Its segments as instances of one quad: each instance a segment's two ends, their tangents, where they are along
 *  the strand and how deep, the strand's random and width, the joints of its first end. `boneOf` maps the file's
 *  joint names to the skeleton's indices. */
export function strandGeometry(d: StrandData, boneOf: (name: string) => number): InstancedBufferGeometry {
  const K = d.points;
  const segs = d.strands * (K - 1);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(new Float32Array(12), 3));
  // (x: the side, −1/1; y: which end)
  g.setAttribute("quad", new Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  const p0 = new Float32Array(segs * 3);
  const p1 = new Float32Array(segs * 3);
  const t0 = new Float32Array(segs * 3);
  const t1 = new Float32Array(segs * 3);
  const st = new Float32Array(segs * 4);
  const rw = new Float32Array(segs * 2);
  const si = new Uint16Array(segs * 4);
  const sw = new Float32Array(segs * 4);
  const map = d.joints.map((n) => Math.max(0, boneOf(n)));
  let s = 0;
  for (let k = 0; k < d.strands; k++) {
    for (let i = 0; i < K - 1; i++, s++) {
      const a = k * K + i;
      const b = a + 1;
      for (let c = 0; c < 3; c++) {
        p0[s * 3 + c] = d.pos[a * 3 + c];
        p1[s * 3 + c] = d.pos[b * 3 + c];
        t0[s * 3 + c] = d.tan[a * 3 + c] / 127;
        t1[s * 3 + c] = d.tan[b * 3 + c] / 127;
      }
      st[s * 4] = i / (K - 1);
      st[s * 4 + 1] = (i + 1) / (K - 1);
      st[s * 4 + 2] = d.occ[a] / 255;
      st[s * 4 + 3] = d.occ[b] / 255;
      rw[s * 2] = d.per[k * 2] / 255;
      rw[s * 2 + 1] = d.per[k * 2 + 1] / 255;
      for (let c = 0; c < 4; c++) {
        si[s * 4 + c] = map[d.joint[a * 4 + c]];
        sw[s * 4 + c] = d.weight[a * 4 + c] / 255;
      }
    }
  }
  g.setAttribute("aP0", new InstancedBufferAttribute(p0, 3));
  g.setAttribute("aP1", new InstancedBufferAttribute(p1, 3));
  g.setAttribute("aT0", new InstancedBufferAttribute(t0, 3));
  g.setAttribute("aT1", new InstancedBufferAttribute(t1, 3));
  g.setAttribute("aS", new InstancedBufferAttribute(st, 4));
  g.setAttribute("aR", new InstancedBufferAttribute(rw, 2));
  g.setAttribute("skinIndex", new InstancedBufferAttribute(si, 4) as unknown as BufferAttribute);
  g.setAttribute("skinWeight", new InstancedBufferAttribute(sw, 4) as unknown as BufferAttribute);
  // (a normal three wants: unused, the strand's light is its own)
  g.setAttribute("normal", new Float32BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.instanceCount = segs;
  // (its bounds: the whole of it, any pose near enough — culled with the person)
  const c = new Vector3();
  let lo = new Vector3(Infinity, Infinity, Infinity);
  let hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < d.pos.length; i += 3) {
    lo = lo.min(c.set(d.pos[i], d.pos[i + 1], d.pos[i + 2]));
    hi = hi.max(c);
  }
  g.boundingSphere = new Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) * 0.5 + 0.2);
  return g;
}

const STRAND_GLSL = `
vec3 lifeStrandT = vec3( 0.0, 1.0, 0.0 );
float lifeStrandOcc = 1.0;
float lifeStrandRnd = 0.5;
float lifeHairSpec( vec3 T, vec3 H, float e ) {
	float th = dot( T, H );
	return pow( sqrt( max( 0.0, 1.0 - th * th ) ), e );
}
void RE_Direct_Strand( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	vec3 T = lifeStrandT;
	vec3 L = directLight.direction;
	vec3 V = geometryViewDir;
	vec3 base = material.diffuseContribution;
	float self = mix( 0.28, 1.0, lifeStrandOcc );
	// (Kajiya's diffuse: lit by how across the strand the light comes, wrapped a little)
	float tl = dot( T, L );
	float kd = sqrt( max( 0.0, 1.0 - tl * tl ) );
	reflectedLight.directDiffuse += ( 0.25 + 0.75 * kd ) * self * directLight.color * BRDF_Lambert( base );
	vec3 H = normalize( L + V );
	float sh = ( lifeStrandRnd - 0.5 ) * 0.12;
	vec3 T1 = normalize( T + V * ( 0.08 + sh ) );
	vec3 T2 = normalize( T - V * ( 0.14 + sh ) );
	vec3 sR = mix( vec3( 0.07 ), base * 0.5, 0.45 ) * lifeHairSpec( T1, H, 80.0 );
	vec3 sTRT = base * 1.1 * lifeHairSpec( T2, H, 22.0 ) * ( 0.6 + 0.8 * lifeStrandRnd );
	reflectedLight.directSpecular += ( sR + sTRT ) * directLight.color * self * self;
	float back = pow( saturate( dot( - L, V ) ), 5.0 );
	reflectedLight.directDiffuse += base * 0.8 * back * ( 1.0 - 0.5 * lifeStrandOcc ) * directLight.color;
}
void RE_Direct_StrandLamp( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {
	float tl = dot( lifeStrandT, directLight.direction );
	reflectedLight.directDiffuse += ( 0.25 + 0.75 * sqrt( max( 0.0, 1.0 - tl * tl ) ) ) * mix( 0.28, 1.0, lifeStrandOcc ) * directLight.color * BRDF_Lambert( material.diffuseContribution );
}
#undef RE_Direct
#define RE_Direct RE_Direct_Strand
#define RE_Direct_Lamp RE_Direct_StrandLamp
`;

/** The strands' own part of their material. */
export const STRAND_PIECE: Piece = {
  key: "life-strand",
  patch(sh: Shader) {
    sh.uniforms.lifeViewH = { value: 900 };
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec2 quad;
attribute vec3 aP0;
attribute vec3 aP1;
attribute vec3 aT0;
attribute vec3 aT1;
attribute vec4 aS;
attribute vec2 aR;
uniform float lifeStrandW;
uniform float lifeViewH;
varying vec4 vStrand;
varying vec3 vStrandT;`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = quad.y < 0.5 ? aP0 : aP1;
vec3 lifeOther = quad.y < 0.5 ? aP1 : aP0;
vec3 lifeTan = normalize( quad.y < 0.5 ? aT0 : aT1 );
float lifeT = quad.y < 0.5 ? aS.x : aS.y;`,
      )
      .replace(
        "#include <skinning_vertex>",
        `#include <skinning_vertex>
#ifdef USE_SKINNING
{
	vec4 lo = bindMatrix * vec4( lifeOther, 1.0 );
	vec4 so = boneMatX * lo * skinWeight.x + boneMatY * lo * skinWeight.y + boneMatZ * lo * skinWeight.z + boneMatW * lo * skinWeight.w;
	lifeOther = ( bindMatrixInverse * so ).xyz;
	vec4 lt = bindMatrix * vec4( lifeTan, 0.0 );
	vec4 st = boneMatX * lt * skinWeight.x + boneMatY * lt * skinWeight.y + boneMatZ * lt * skinWeight.z + boneMatW * lt * skinWeight.w;
	lifeTan = normalize( ( bindMatrixInverse * st ).xyz );
}
#endif`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
{
	// (turned to the eye: across the strand and the view; at least a pixel wide, its true width a coverage)
	vec3 tv = normalize( ( modelViewMatrix * vec4( lifeTan, 0.0 ) ).xyz );
	vec3 side = cross( tv, normalize( - mvPosition.xyz ) );
	float sl = length( side );
	side = sl > 1e-5 ? side / sl : vec3( 1.0, 0.0, 0.0 );
	float w = lifeStrandW * ( 0.6 + 0.4 * aR.y ) * ( 1.0 - 0.75 * lifeT * lifeT );
	float px = 2.0 * max( - mvPosition.z, 0.01 ) / ( projectionMatrix[ 1 ][ 1 ] * lifeViewH );
	float drawn = max( w, px * 0.75 );
	mvPosition.xyz += side * drawn * 0.5 * quad.x;
	gl_Position = projectionMatrix * mvPosition;
	vStrand = vec4( lifeT, mix( aS.z, aS.w, quad.y ), aR.x, w / drawn );
	vStrandT = tv;
}`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vStrand;\nvarying vec3 vStrandT;")
      .replace("#include <lights_physical_pars_fragment>", `#include <lights_physical_pars_fragment>\n${STRAND_GLSL}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
	// (darker at the root and deep in the hair, each strand its own shade, lighter at the tip)
	float t = vStrand.x;
	diffuseColor.rgb *= mix( 0.62, 1.0, smoothstep( 0.0, 0.25, t ) ) * ( 0.84 + 0.32 * vStrand.z ) * mix( 1.0, 1.12, t );
	diffuseColor.a = vStrand.w * ( 1.0 - smoothstep( 0.86, 1.0, t ) );
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
lifeStrandT = normalize( vStrandT );
lifeStrandOcc = vStrand.y;
lifeStrandRnd = vStrand.z;
normal = normalize( cross( lifeStrandT, cross( vec3( 0.0, 0.0, 1.0 ), lifeStrandT ) ) + vec3( 0.0, 0.0, 0.3 ) );`,
      );
  },
};

/** A person's strands: a skinned mesh over their skeleton (the skeleton and bind matrix of one of their meshes), in
 *  their hair's colour. */
export function strandMesh(g: InstancedBufferGeometry, skeleton: Skeleton, bindMatrix: import("three").Matrix4, color: Color, width: number): SkinnedMesh {
  const m = new MeshPhysicalMaterial({ color, roughness: 0.6, metalness: 0, specularIntensity: 0, side: DoubleSide });
  m.envMapIntensity = 0.25;
  m.alphaToCoverage = true;
  m.alphaTest = 0.02;
  m.transparent = false;
  m.onBeforeCompile = (sh) => {
    STRAND_PIECE.patch(sh as unknown as Shader, undefined as never);
    sh.uniforms.lifeStrandW = { value: width };
  };
  m.customProgramCacheKey = () => STRAND_PIECE.key;
  const mesh = new SkinnedMesh(g, m);
  mesh.name = "life-strands";
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.bindMode = "attached";
  mesh.bind(skeleton, bindMatrix);
  return mesh;
}

export { Uint16BufferAttribute };
