// Plan 163 (the leftovers) — the woods past 150 m as pictures of themselves: each Blender spruce (woods-glb.ts) drawn
// once at load from eight sides into an atlas — its colour without the snow on its branches, its normals and where
// that snow lies — and the far blocks' spruces each a card turned to the camera (about its own up) showing the side
// it's seen from, lit as the woods are (the outdoors' patch, the snow's frost). Two triangles a tree, not the solid
// level's ~260: and a spruce, not a stack of plain cones.
import {
  Box3,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  FrontSide,
  InstancedBufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  type Texture,
  Uint16BufferAttribute,
  UnsignedByteType,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from "three";
import { litMaterial } from "../look/lit";

/** The sides each spruce is drawn from (a card shows the nearest). */
export const IMP_VIEWS = 8;
const CW = 128;
const CH = 256;
/** (a margin round each tree in its cell: its tips not cut, the cells' mips not bleeding into each other) */
const PAD = 1.05;

export interface Impostors {
  /** A far block's spruces' card, each instance the kind `kind` says (0…5, the pools' order: TREE_KINDS.pine) —
   *  the quad's own; its instances' kinds the block's. */
  card(kind: Float32Array): BufferGeometry;
  mat: Material;
  dispose(): void;
}

const BAKE_V = /* glsl */ `
attribute vec2 wxTag;
attribute vec3 color;
uniform float pass;
varying vec2 vUv;
varying vec3 vCol;
varying vec3 vN;
varying float vSnow;
void main() {
  vUv = uv;
  vCol = color;
  vN = normalize(normalMatrix * normal);
  vSnow = wxTag.y < 0.0 ? 1.0 : 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // (the colour's pass: the branches without the snow on them — it comes and goes in the card's shader)
  if (pass < 0.5 && vSnow > 0.5) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
}`;
const BAKE_F = /* glsl */ `
uniform sampler2D atlas;
uniform float pass;
varying vec2 vUv;
varying vec3 vCol;
varying vec3 vN;
varying float vSnow;
void main() {
  vec4 t = texture2D(atlas, vUv);
  if (t.a < 0.5) discard;
  if (pass < 0.5) gl_FragColor = vec4(t.rgb * vCol, 1.0);
  // (the normal as the camera saw it — x right, y up, z toward it; the snow's straight up, and where it lies)
  else gl_FragColor = vec4((vSnow > 0.5 ? vec3(0.0, 1.0, 0.0) : normalize(vN)) * 0.5 + 0.5, vSnow);
}`;

/** The spruces drawn into the atlases and their cards made. `kinds`: each spruce's fullest level. */
export function bakeImpostors(
  r: WebGLRenderer,
  kinds: BufferGeometry[],
  atlas: Texture,
  patch: (m: Material) => void,
  rime: { value: number },
): Impostors {
  const W = CW * IMP_VIEWS;
  const H = CH * kinds.length;
  const opts = {
    samples: 4,
    type: UnsignedByteType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    depthBuffer: true,
  } as const;
  const rtCol = new WebGLRenderTarget(W, H, { ...opts, colorSpace: SRGBColorSpace });
  const rtNrm = new WebGLRenderTarget(W, H, opts);
  const bake = new ShaderMaterial({
    vertexShader: BAKE_V,
    fragmentShader: BAKE_F,
    uniforms: { atlas: { value: atlas }, pass: { value: 0 } },
    side: FrontSide,
  });
  const scene = new Scene();
  const mesh = new Mesh(kinds[0], bake);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const cam = new OrthographicCamera();

  const prev = {
    target: r.getRenderTarget(),
    color: r.getClearColor(new Color()),
    alpha: r.getClearAlpha(),
    auto: r.autoClear,
  };
  r.autoClear = false;
  r.setRenderTarget(rtCol);
  r.setClearColor(0x000000, 0);
  r.clear(true, true, false);
  r.setRenderTarget(rtNrm);
  // (no tree there: a normal facing the camera, so a filtered edge never normalises nothing)
  r.setClearColor(0x8080ff, 0);
  r.clear(true, true, false);

  const box: Vector3[] = [];
  const snow = new Vector3();
  let sn = 0;
  for (const [k, g] of kinds.entries()) {
    // its reach round its trunk and its height
    const p = g.getAttribute("position");
    const tag = g.getAttribute("wxTag");
    const col = g.getAttribute("color");
    let R = 0;
    let y0 = Number.POSITIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < p.count; i++) {
      R = Math.max(R, Math.hypot(p.getX(i), p.getZ(i)));
      y0 = Math.min(y0, p.getY(i));
      y1 = Math.max(y1, p.getY(i));
      if (tag && col && tag.getY(i) < 0) {
        snow.x += col.getX(i);
        snow.y += col.getY(i);
        snow.z += col.getZ(i);
        sn++;
      }
    }
    R *= PAD;
    const mid = (y0 + y1) / 2;
    const half = ((y1 - y0) / 2) * PAD;
    y0 = mid - half;
    y1 = mid + half;
    mesh.geometry = g;
    cam.left = -R;
    cam.right = R;
    cam.top = y1;
    cam.bottom = y0;
    cam.near = 0.1;
    cam.far = 4 * R + 1;
    cam.updateProjectionMatrix();
    for (let v = 0; v < IMP_VIEWS; v++) {
      const a = (v / IMP_VIEWS) * Math.PI * 2;
      cam.position.set(Math.sin(a) * (2 * R + 0.5), 0, Math.cos(a) * (2 * R + 0.5));
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      for (const [n, rt] of [rtCol, rtNrm].entries()) {
        bake.uniforms.pass.value = n;
        rt.viewport.set(v * CW, k * CH, CW, CH);
        rt.scissor.set(v * CW, k * CH, CW, CH);
        rt.scissorTest = true;
        r.setRenderTarget(rt);
        r.render(scene, cam);
      }
    }
    box.push(new Vector3(R, y0, y1));
  }
  for (const rt of [rtCol, rtNrm]) {
    rt.scissorTest = false;
    rt.viewport.set(0, 0, W, H);
    rt.scissor.set(0, 0, W, H);
  }
  r.setRenderTarget(prev.target);
  r.setClearColor(prev.color, prev.alpha);
  r.autoClear = prev.auto;
  bake.dispose();

  const snowCol = sn ? snow.divideScalar(sn) : new Vector3(0.85, 0.88, 0.92);
  const mat = cardMaterial(rtCol.texture, rtNrm.texture, snowCol, box, patch, rime);
  // the quad: x across (±1: its kind's reach), y up its kind's height (0…1)
  const pos = new Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3);
  const nor = new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3);
  const uv = new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2);
  const index = new Uint16BufferAttribute([0, 1, 2, 0, 2, 3], 1);
  // (bounds round the tallest and widest of them, any way it's turned)
  const R = Math.max(...box.map((b) => b.x));
  const lo = Math.min(...box.map((b) => b.y));
  const hi = Math.max(...box.map((b) => b.z));
  const sphere = new Sphere(new Vector3(0, (lo + hi) / 2, 0), Math.hypot(R, (hi - lo) / 2));
  const bbox = new Box3(new Vector3(-R, lo, -R), new Vector3(R, hi, R));
  const made = new Set<BufferGeometry>();
  return {
    card(kind) {
      const g = new BufferGeometry();
      g.setAttribute("position", pos);
      g.setAttribute("normal", nor);
      g.setAttribute("uv", uv);
      g.setIndex(index);
      g.setAttribute("impKind", new InstancedBufferAttribute(kind, 1));
      g.boundingSphere = sphere.clone();
      g.boundingBox = bbox.clone();
      made.add(g);
      g.addEventListener("dispose", () => made.delete(g));
      return g;
    },
    mat,
    dispose() {
      for (const g of [...made]) g.dispose();
      mat.dispose();
      rtCol.dispose();
      rtNrm.dispose();
    },
  };
}

/** The cards' material: lit as the woods (`patch`: the outdoors' light, the snow's frost as a tree's). */
function cardMaterial(
  col: Texture,
  nrm: Texture,
  snow: Vector3,
  box: Vector3[],
  patch: (m: Material) => void,
  rime: { value: number },
): Material {
  const m = litMaterial({ map: col, alphaTest: 0.5 });
  m.userData.wx = "tree";
  patch(m);
  const outer = m.onBeforeCompile;
  const S = `vec3(${snow.x.toFixed(3)}, ${snow.y.toFixed(3)}, ${snow.z.toFixed(3)})`;
  m.onBeforeCompile = (sh, r) => {
    outer.call(m, sh, r);
    sh.uniforms.impNrm = { value: nrm };
    sh.uniforms.rimeK = rime;
    sh.uniforms.impBox = { value: box };
    sh.vertexShader = sh.vertexShader
      .replace(
        "#include <common>",
        `#include <common>\nattribute float impKind;\nuniform vec3 impBox[${box.length}];\nvarying vec3 vImpR;\nvarying vec3 vImpU;\nvarying vec3 vImpN;\nvarying vec3 vImpTint;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
{
  // turned about its own up to the camera; the side shown the eighth it's seen from
  mat4 im = modelMatrix * instanceMatrix;
  vec3 camL = (inverse(im) * vec4(cameraPosition, 1.0)).xyz;
  float a = atan(camL.x, camL.z);
  // (its kind's: reach, foot, top — and its row of the atlas)
  vec3 bx = impBox[int(impKind + 0.5)];
  transformed = vec3(cos(a), 0.0, -sin(a)) * (position.x * bx.x) + vec3(0.0, mix(bx.y, bx.z, position.y), 0.0);
  vMapUv.y = (impKind + uv.y) / ${box.length}.0;
  float stepA = 6.2831853 / ${IMP_VIEWS}.0;
  float side = mod(floor(a / stepA + 0.5) + ${IMP_VIEWS}.0, ${IMP_VIEWS}.0);
  vMapUv.x = (side + uv.x) / ${IMP_VIEWS}.0;
  float ac = side * stepA;
  vImpR = normalize((viewMatrix * im * vec4(cos(ac), 0.0, -sin(ac), 0.0)).xyz);
  vImpU = normalize((viewMatrix * im * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vImpN = normalize((viewMatrix * im * vec4(sin(ac), 0.0, cos(ac), 0.0)).xyz);
  // (each tree its own green, as the near ones: grounds-stream.ts's treeMat)
  vec2 ip = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float h1 = fract(sin(dot(ip, vec2(12.9898, 78.233))) * 43758.5453);
  float h2 = fract(sin(dot(ip, vec2(39.3468, 11.135))) * 24634.6345);
  float v = 0.84 + 0.26 * h1;
  float warm = (h2 - 0.5) * 0.14;
  vImpTint = vec3(v * (1.0 + warm), v * (1.0 + warm * 0.3), v * (1.0 - warm * 0.8));
}
#endif`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform sampler2D impNrm;\nuniform float rimeK;\nvarying vec3 vImpR;\nvarying vec3 vImpU;\nvarying vec3 vImpN;\nvarying vec3 vImpTint;",
      )
      .replace(
        "#include <map_fragment>",
        `{
  vec4 ta = texture2D(map, vMapUv);
  vec4 tn = texture2D(impNrm, vMapUv);
  // (a mip's cover kept: its cut-out thins a far tree's tips to nothing otherwise)
  vec2 ts = vMapUv * vec2(textureSize(map, 0));
  vec2 dx = dFdx(ts);
  vec2 dy = dFdy(ts);
  float mip = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
  // the snow on its branches, as it lies (wx3d.ts: the pieces grow in round this)
  float grow = smoothstep(0.15, 0.6, wxSnow + 0.28 * wxMelt);
  float sn = clamp(tn.a * grow, 0.0, 1.0);
  vec3 c = ta.rgb / max(ta.a, 0.004);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c *= mix(vImpTint, vec3(1.0), smoothstep(0.6, 0.85, l));
  c = mix(c, vec3(0.8, 0.85, 0.9), rimeK * 0.6);
  c = mix(c, ${S}, sn);
  float cover = max(ta.a, tn.a * grow);
  diffuseColor.rgb *= c;
  diffuseColor.a *= clamp(cover * (1.0 + 0.25 * mip), 0.0, 1.0);
}`,
      )
      .replace(
        "#include <normal_fragment_begin>",
        `#include <normal_fragment_begin>
{
  vec3 bn = texture2D(impNrm, vMapUv).rgb * 2.0 - 1.0;
  if (dot(bn, bn) < 0.04) bn = vec3(0.0, 0.0, 1.0);
  normal = normalize(vImpR * bn.x + vImpU * bn.y + vImpN * bn.z);
  nonPerturbedNormal = normal;
}`,
      );
  };
  m.customProgramCacheKey = () => "yutopia-woods-cards";
  return m;
}
