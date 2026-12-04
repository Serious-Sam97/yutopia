// Plan 162 (phases 3 and 5) — a finished GLB's triangles brought down by meshoptimizer's simplifier, at the file, so
// whatever a script made it with stays (every point's attributes: weights, morphs, the live cloth's `_cloth/_clotho`,
// `_off`, `_wear`…). Only triangles go; the points they leave are dropped.
//
//   node --experimental-strip-types tools/glb-lod.mts fit TRIS FILE…    each file to ≤ TRIS triangles (its primitives
//                                                                      by their share), rewritten
//   node --experimental-strip-types tools/glb-lod.mts lod1 RATIO FILE…  each primitive a second index ~RATIO of its
//                                                                      triangles, over the same points: `extras.lod1`
//                                                                      (an accessor), drawn past ~7 m (chars/life.ts)
//   node --experimental-strip-types tools/glb-lod.mts far TRIS public/life/person-man-bs.glb public/life/person-man-far.glb
//                                                                      the far person (past 11 m): the body alone at
//                                                                      ~TRIS, coloured by what's worn where (farPiece)
//
// `fit` keeps a cloth's open edges where they are (a hem on the layer under it); `lod1` lets them move. A groom's
// cards (a mesh named …-groom) aren't simplified: lod1 keeps a share of its cards whole. Written back with
// EXT_meshopt_compression as Blender writes it.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";

// biome-ignore lint/suspicious/noExplicitAny: glTF JSON
type J = any;
const [mode, arg, ...files] = process.argv.slice(2);
if (!["fit", "lod1", "far"].includes(mode) || !arg || !files.length) {
  console.log("usage: glb-lod.mts fit TRIS FILE… | lod1 RATIO FILE… | far TRIS PERSON-BS.glb OUT.glb");
  process.exit(2);
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
type Arr = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int16Array | Int8Array;
const ARR: Record<number, new (n: number) => Arr> = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
};

/** an accessor as a dense array of its own component type (sparse filled in) */
interface Acc {
  def: J;
  data: Arr;
}

function readGlb(path: string): { json: J; bin: Uint8Array } {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString());
  const at = 20 + jl;
  const bl = b.readUInt32LE(at);
  return { json, bin: new Uint8Array(b.buffer, b.byteOffset + at + 8, bl) };
}

function views(json: J, bin: Uint8Array): Uint8Array[] {
  return (json.bufferViews ?? []).map((bv: J) => {
    const ext = bv.extensions?.EXT_meshopt_compression;
    if (ext) {
      const out = new Uint8Array(ext.count * ext.byteStride);
      const src = bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
      MeshoptDecoder.decodeGltfBuffer(out, ext.count, ext.byteStride, src, ext.mode, ext.filter);
      return out;
    }
    if (bv.buffer !== 0) throw new Error("a view in another buffer");
    return bin.slice(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
  });
}

function readAcc(json: J, vs: Uint8Array[], i: number): Acc {
  const def = json.accessors[i];
  const n = COMPS[def.type];
  const T = ARR[def.componentType];
  const size = BYTES[def.componentType];
  const out = new T(def.count * n);
  if (def.bufferView !== undefined) {
    const bv = json.bufferViews[def.bufferView];
    const v = vs[def.bufferView];
    const stride = bv.byteStride ?? bv.extensions?.EXT_meshopt_compression?.byteStride ?? n * size;
    const dv = new DataView(v.buffer, v.byteOffset, v.byteLength);
    const get = (o: number): number => {
      switch (def.componentType) {
        case 5120:
          return dv.getInt8(o);
        case 5121:
          return dv.getUint8(o);
        case 5122:
          return dv.getInt16(o, true);
        case 5123:
          return dv.getUint16(o, true);
        case 5125:
          return dv.getUint32(o, true);
        default:
          return dv.getFloat32(o, true);
      }
    };
    for (let e = 0; e < def.count; e++)
      for (let c = 0; c < n; c++) out[e * n + c] = get((def.byteOffset ?? 0) + e * stride + c * size);
  }
  if (def.sparse) {
    const s = def.sparse;
    const ix = readRaw(vs[s.indices.bufferView], s.indices.byteOffset ?? 0, s.indices.componentType, s.count);
    const va = readRaw(vs[s.values.bufferView], s.values.byteOffset ?? 0, def.componentType, s.count * n);
    for (let k = 0; k < s.count; k++) for (let c = 0; c < n; c++) out[ix[k] * n + c] = va[k * n + c];
  }
  return { def, data: out };
}
function readRaw(v: Uint8Array, off: number, ct: number, count: number): Arr {
  const T = ARR[ct];
  const out = new T(count);
  const dv = new DataView(v.buffer, v.byteOffset, v.byteLength);
  const size = BYTES[ct];
  for (let k = 0; k < count; k++) {
    const o = off + k * size;
    out[k] =
      ct === 5126
        ? dv.getFloat32(o, true)
        : ct === 5125
          ? dv.getUint32(o, true)
          : ct === 5123
            ? dv.getUint16(o, true)
            : ct === 5122
              ? dv.getInt16(o, true)
              : ct === 5121
                ? dv.getUint8(o)
                : dv.getInt8(o);
  }
  return out;
}

/** positions as floats (a normalized or integer position read as it is: the simplifier wants shape, not scale) */
function floats(a: Acc): Float32Array {
  return a.data instanceof Float32Array ? a.data : Float32Array.from(a.data);
}

/** a groom's cards (connected pieces), `keep` of them whole — the same choice as chars/life.ts lightIndex */
function cardsIndex(idx: Uint32Array, n: number, keep: number): Uint32Array {
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) {
      up[r] = up[up[r]];
      r = up[r];
    }
    return r;
  };
  for (let k = 0; k < idx.length; k += 3) {
    const r = root(idx[k]);
    up[root(idx[k + 1])] = r;
    up[root(idx[k + 2])] = r;
  }
  const out: number[] = [];
  for (let k = 0; k < idx.length; k += 3) {
    const r = root(idx[k]);
    // (a different hash from lightIndex's: its half and this third overlap no more than chance)
    if ((Math.imul(r ^ 0x5bd1e995, 2246822519) >>> 0) % 1000 < keep * 1000) out.push(idx[k], idx[k + 1], idx[k + 2]);
  }
  return Uint32Array.from(out);
}

function simplified(idx: Uint32Array, pos: Float32Array, want: number, lockBorder: boolean): Uint32Array {
  // (a loose error first; looser if it stops short of what's wanted)
  let out = idx;
  for (const err of [0.01, 0.03, 0.1, 0.3]) {
    const [r] = MeshoptSimplifier.simplify(
      idx,
      pos,
      3,
      Math.max(3, want - (want % 3)),
      err,
      lockBorder ? ["LockBorder"] : [],
    );
    out = r;
    if (out.length <= want * 1.02) break;
  }
  return out;
}

/** (lod1) toward `want`, never past LOD1_ERR metres off the surface: seen from 7 m a pixel is ~7 mm, and a body and the
 *  cloth on it, each simplified on its own, mustn't come through each other */
const LOD1_ERR = 0.003;
function farther(idx: Uint32Array, pos: Float32Array, want: number): Uint32Array {
  const [r] = MeshoptSimplifier.simplify(idx, pos, 3, Math.max(3, want - (want % 3)), LOD1_ERR, ["ErrorAbsolute"]);
  return r;
}

function write(path: string, json: J, accs: (Acc | null)[], vs: Uint8Array[]) {
  // every accessor written anew, dense, a view each (encoded); the views that aren't an accessor's (images) as they were
  const usedByAcc = new Set<number>();
  for (const a of json.accessors ?? []) {
    if (a.bufferView !== undefined) usedByAcc.add(a.bufferView);
    if (a.sparse) {
      usedByAcc.add(a.sparse.indices.bufferView);
      usedByAcc.add(a.sparse.values.bufferView);
    }
  }
  const chunks: Uint8Array[] = [];
  let binLen = 0;
  let fbLen = 0;
  const newViews: J[] = [];
  const pad4 = () => {
    const p = (4 - (binLen % 4)) % 4;
    if (p) {
      chunks.push(new Uint8Array(p));
      binLen += p;
    }
  };
  const viewOf = new Map<number, number>();
  // (an image's: the only views kept that aren't an accessor's)
  const imgViews = new Set((json.images ?? []).map((im: J) => im.bufferView).filter((v: unknown) => v !== undefined));
  (json.bufferViews ?? []).forEach((bv: J, i: number) => {
    if (usedByAcc.has(i) || !imgViews.has(i)) return;
    pad4();
    const d = vs[i];
    chunks.push(d);
    viewOf.set(i, newViews.length);
    newViews.push({
      buffer: 0,
      byteOffset: binLen,
      byteLength: d.byteLength,
      ...(bv.target ? { target: bv.target } : {}),
    });
    binLen += d.byteLength;
  });
  for (const img of json.images ?? []) if (img.bufferView !== undefined) img.bufferView = viewOf.get(img.bufferView);
  const accOut: J[] = [];
  const accOf = new Map<number, number>();
  accs.forEach((a, i) => {
    if (!a) return;
    const { def, data } = a;
    const n = COMPS[def.type];
    const size = BYTES[def.componentType];
    const isIndex = def._index === true;
    const elem = n * size;
    const stride = isIndex ? size : Math.ceil(elem / 4) * 4;
    const count = def.count;
    const raw = new Uint8Array(count * stride);
    const src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    for (let e = 0; e < count; e++) raw.set(src.subarray(e * elem, e * elem + elem), e * stride);
    let enc: Uint8Array | null = null;
    try {
      enc = isIndex
        ? MeshoptEncoder.encodeGltfBuffer(
            raw,
            count,
            size,
            size === 2 || size === 4 ? (count % 3 ? "INDICES" : "TRIANGLES") : "INDICES",
          )
        : MeshoptEncoder.encodeGltfBuffer(raw, count, stride, "ATTRIBUTES");
    } catch {
      enc = null;
    }
    const mode = isIndex ? (count % 3 ? "INDICES" : "TRIANGLES") : "ATTRIBUTES";
    pad4();
    const view: J = { buffer: 1, byteOffset: fbLen, byteLength: raw.byteLength };
    if (!isIndex) view.byteStride = stride;
    if (isIndex) view.target = 34963;
    else if (def._vertex) view.target = 34962;
    if (enc) {
      view.extensions = {
        EXT_meshopt_compression: {
          buffer: 0,
          byteOffset: binLen,
          byteLength: enc.byteLength,
          byteStride: stride,
          mode,
          count,
        },
      };
      chunks.push(enc);
      binLen += enc.byteLength;
      fbLen += raw.byteLength;
      fbLen += (4 - (fbLen % 4)) % 4;
    } else {
      view.buffer = 0;
      view.byteOffset = binLen;
      chunks.push(raw);
      binLen += raw.byteLength;
    }
    accOf.set(i, accOut.length);
    const d: J = { bufferView: newViews.length, componentType: def.componentType, count, type: def.type };
    if (def.normalized) d.normalized = true;
    if (def.min) d.min = def.min;
    if (def.max) d.max = def.max;
    if (def.name) d.name = def.name;
    newViews.push(view);
    accOut.push(d);
  });
  pad4();
  const re = (i: number | undefined) => (i === undefined ? undefined : accOf.get(i));
  for (const m of json.meshes ?? [])
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) p.attributes[k] = re(p.attributes[k]);
      if (p.indices !== undefined) p.indices = re(p.indices);
      for (const t of p.targets ?? []) for (const k of Object.keys(t)) t[k] = re(t[k]);
      if (p.extras?.lod1 !== undefined) p.extras.lod1 = re(p.extras.lod1);
    }
  for (const s of json.skins ?? [])
    if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = re(s.inverseBindMatrices);
  for (const a of json.animations ?? [])
    for (const s of a.samplers) {
      s.input = re(s.input);
      s.output = re(s.output);
    }
  json.accessors = accOut;
  json.bufferViews = newViews;
  json.buffers = [
    { byteLength: binLen },
    { byteLength: fbLen, extensions: { EXT_meshopt_compression: { fallback: true } } },
  ];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), "EXT_meshopt_compression"])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), "EXT_meshopt_compression"])];
  let js = Buffer.from(JSON.stringify(json));
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(js.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(bin.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  writeFileSync(path, Buffer.concat([head, jh, js, bh, bin]));
}

/** (plan 162 phase 5) The far person on the Blender Studio body: its body mesh alone (the head's hair a cap of colour,
 *  the clothes and shoes colour on the skin), each point coloured by what's worn there as `farPiece` reads it — red
 *  the top, alpha the bottom, green the shoes, blue the hair, none the skin — by the joint that moves it and its height
 *  against the joints; simplified with the colours weighed so their edges hold; its body-shape morphs kept. */
function farPerson(src: string, out: string, tris: number) {
  const { json, bin } = readGlb(src);
  const vs = views(json, bin);
  const accs: (Acc | null)[] = (json.accessors ?? []).map((_: J, i: number) => readAcc(json, vs, i));
  const bi = json.meshes.findIndex((m: J) => /^body/.test(m.name ?? ""));
  if (bi < 0) throw new Error(`${src}: no body mesh`);
  const mesh = json.meshes[bi];
  const p = mesh.primitives[0];
  for (const nd of json.nodes) {
    if (nd.mesh === undefined) continue;
    if (nd.mesh === bi) {
      nd.mesh = 0;
      nd.name = "far";
      delete nd.extras;
    } else {
      delete nd.mesh;
      delete nd.skin;
    }
  }
  mesh.name = "far";
  json.meshes = [mesh];
  // the joints where they stand (the inverse of each one's bind matrix, at its origin: the mesh's space)
  const skin = json.skins[0];
  const ibm = (accs[skin.inverseBindMatrices] as Acc).data;
  const names: string[] = skin.joints.map((n: number) => json.nodes[n].name);
  const at = (name: string): [number, number, number] => {
    const k = names.indexOf(name);
    if (k < 0) throw new Error(`no joint ${name}`);
    const m = Array.from(ibm.subarray(k * 16, k * 16 + 16));
    // column-major [R t]: the origin is −R⁻¹ t
    const [a, b, c, d, e, f, g, h, i] = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    const inv = [
      (e * i - f * h) / det,
      (c * h - b * i) / det,
      (b * f - c * e) / det,
      (f * g - d * i) / det,
      (a * i - c * g) / det,
      (c * d - a * f) / det,
      (d * h - e * g) / det,
      (b * g - a * h) / det,
      (a * e - b * d) / det,
    ];
    const t = [m[12], m[13], m[14]];
    return [0, 1, 2].map((r) => -(inv[r * 3] * t[0] + inv[r * 3 + 1] * t[1] + inv[r * 3 + 2] * t[2])) as [
      number,
      number,
      number,
    ];
  };
  const hips = at("hips");
  const ankleY = (at("ankleL")[1] + at("ankleR")[1]) / 2;
  const eye = at("eyeL");
  const ear = at("earL");
  const head = at("head");
  const fwd = Math.sign(eye[2] - head[2]) || 1;
  const pos = floats(accs[p.attributes.POSITION] as Acc);
  const nv = pos.length / 3;
  const J = (accs[p.attributes.JOINTS_0] as Acc).data;
  const Wa = accs[p.attributes.WEIGHTS_0] as Acc;
  const W = Wa.def.normalized
    ? Float32Array.from(Wa.data, (x) => x / (Wa.def.componentType === 5121 ? 255 : 65535))
    : Wa.data;
  // (a channel a region — red the top, green the shoes, blue the hair, alpha the bottom, none the skin — so a triangle
  // across a border blends the two it joins: one red channel for both clothes went skin → top through the bottom's 0.5)
  const col = new Float32Array(nv * 4);
  for (let v = 0; v < nv; v++) {
    let k = 0;
    for (let c = 1; c < 4; c++) if (W[v * 4 + c] > W[v * 4 + k]) k = c;
    const jn = names[J[v * 4 + k]] ?? "";
    const y = pos[v * 3 + 1];
    const z = pos[v * 3 + 2];
    let rgba: [number, number, number, number] = [0, 0, 0, 0];
    if (/^(toe|ankle)/.test(jn) || y < ankleY + 0.05) rgba = [0, 1, 0, 0];
    else if (/^(head|ear|eye|hair)/.test(jn)) {
      // (above the brow, or behind the ears and over their bottom: the hair's)
      if (y > eye[1] + 0.055 || ((z - ear[2]) * fwd < -0.01 && y > ear[1] - 0.03)) rgba = [0, 0, 1, 0];
    } else if (/^(neck|wrist|fingers|index|little|ring|thumb)/.test(jn)) rgba = [0, 0, 0, 0];
    // (the arms the top's to the wrist — their hands hang below the hips)
    else if (/^(shoulder|elbow|forearm)/.test(jn) || y >= hips[1]) rgba = [1, 0, 0, 0];
    else rgba = [0, 0, 0, 1];
    col.set(rgba, v * 4);
  }
  const idx = Uint32Array.from((accs[p.indices] as Acc).data);
  let s = idx;
  for (const err of [0.01, 0.03, 0.1]) {
    const want = Math.max(3, tris * 3);
    [s] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, col, 4, [0.6, 0.6, 0.6, 0.6], null, want, err);
    if (s.length <= want * 1.05) break;
  }
  // the points still used; the attributes the far one draws with, the body's shape morphs
  const map = new Int32Array(nv).fill(-1);
  const order: number[] = [];
  const ix = new Uint32Array(s.length);
  for (let k = 0; k < s.length; k++) {
    if (map[s[k]] < 0) {
      map[s[k]] = order.length;
      order.push(s[k]);
    }
    ix[k] = map[s[k]];
  }
  const gather = (a: Acc): number => {
    const n = COMPS[a.def.type];
    const T = a.data.constructor as new (n: number) => Arr;
    const d = new T(order.length * n);
    for (let k = 0; k < order.length; k++) for (let c = 0; c < n; c++) d[k * n + c] = a.data[order[k] * n + c];
    const def: J = { ...a.def, count: order.length, _vertex: true };
    delete def.sparse;
    if (def.min || def.max) {
      const mn = new Array(n).fill(Infinity);
      const mx = new Array(n).fill(-Infinity);
      for (let k = 0; k < order.length; k++)
        for (let c = 0; c < n; c++) {
          mn[c] = Math.min(mn[c], d[k * n + c]);
          mx[c] = Math.max(mx[c], d[k * n + c]);
        }
      def.min = mn;
      def.max = mx;
    }
    accs.push({ def, data: d });
    return accs.length - 1;
  };
  const attrs: J = {};
  for (const k of ["POSITION", "NORMAL", "JOINTS_0", "WEIGHTS_0"]) attrs[k] = gather(accs[p.attributes[k]] as Acc);
  attrs.COLOR_0 = gather({ def: { componentType: 5126, count: nv, type: "VEC4" }, data: col });
  p.attributes = attrs;
  const KEEP = ["slim", "broad", "old", "muscle"];
  const tn: string[] = mesh.extras?.targetNames ?? [];
  const keep = tn.map((n, k) => [n, k] as const).filter(([n]) => KEEP.includes(n));
  p.targets = keep.map(([, k]) => {
    const t: J = {};
    for (const key of Object.keys(p.targets[k]))
      if (key === "POSITION" || key === "NORMAL") t[key] = gather(accs[p.targets[k][key]] as Acc);
    return t;
  });
  mesh.extras = { targetNames: keep.map(([n]) => n) };
  if (mesh.weights) mesh.weights = keep.map(([, k]) => mesh.weights[k]);
  const big = order.length > 65535;
  accs.push({
    def: { componentType: big ? 5125 : 5123, count: ix.length, type: "SCALAR", _index: true },
    data: big ? ix : Uint16Array.from(ix),
  });
  p.indices = accs.length - 1;
  delete p.extras;
  p.material = 0;
  json.materials = [
    {
      doubleSided: true,
      name: "far",
      pbrMetallicRoughness: { baseColorFactor: [0.8, 0.8, 0.8, 1], metallicFactor: 0, roughnessFactor: 0.8 },
    },
  ];
  delete json.textures;
  delete json.images;
  delete json.samplers;
  for (const k of ["extensionsUsed", "extensionsRequired"])
    if (json[k]) json[k] = json[k].filter((e: string) => e !== "KHR_texture_basisu");
  const used = new Set<number>([...Object.values(p.attributes as Record<string, number>), p.indices]);
  for (const t of p.targets) for (const v of Object.values(t)) used.add(v as number);
  used.add(skin.inverseBindMatrices);
  write(
    out,
    json,
    accs.map((a, i) => (used.has(i) ? a : null)),
    vs,
  );
  console.log(
    `${out.split("/").slice(-1)[0]}: far ${ix.length / 3} triangles, ${order.length} points, morphs ${keep.map(([n]) => n).join(",")}`,
  );
}
if (mode === "far") farPerson(files[0], files[1], Number(arg));

for (const path of mode === "far" ? [] : files) {
  const { json, bin } = readGlb(path);
  const vs = views(json, bin);
  const accs: (Acc | null)[] = (json.accessors ?? []).map((_: J, i: number) => readAcc(json, vs, i));
  // (a groom's cards: its mesh named …-groom — the scalp beside it is a surface)
  const prims: J[] = (json.meshes ?? []).flatMap((m: J) =>
    m.primitives.map((p: J) => Object.assign(p, { _groom: /-groom$/.test(m.name ?? "") })),
  );
  let total = 0;
  for (const p of prims) if (p.indices !== undefined) total += (accs[p.indices] as Acc).def.count / 3;
  let after = 0;
  let lod = 0;
  for (const p of prims) {
    const groom = p._groom;
    delete p._groom;
    if (p.indices === undefined || p.mode !== undefined) continue;
    const ia = accs[p.indices] as Acc;
    const idx = Uint32Array.from(ia.data);
    const posA = accs[p.attributes.POSITION] as Acc;
    const pos = floats(posA);
    const nv = posA.def.count;
    if (mode === "lod1") {
      const keep = Number(arg);
      const l = groom ? cardsIndex(idx, nv, keep) : farther(idx, pos, Math.round(idx.length * keep));
      const big = nv > 65535;
      accs.push({
        def: { componentType: big ? 5125 : 5123, count: l.length, type: "SCALAR", _index: true },
        data: big ? l : Uint16Array.from(l),
      });
      p.extras = { ...(p.extras ?? {}), lod1: accs.length - 1 };
      lod += l.length / 3;
      continue;
    }
    // fit: its share of the file's budget
    const want = Math.floor((Number(arg) * (idx.length / 3)) / Math.max(1, total)) * 3;
    if (idx.length <= want) {
      after += idx.length / 3;
      continue;
    }
    const s = simplified(idx, pos, want, !groom);
    // the points still used, in order of first use; every accessor of the primitive gathered by them
    const map = new Int32Array(nv).fill(-1);
    const order: number[] = [];
    const out = new Uint32Array(s.length);
    for (let k = 0; k < s.length; k++) {
      let j = map[s[k]];
      if (j < 0) {
        j = order.length;
        map[s[k]] = j;
        order.push(s[k]);
      }
      out[k] = j;
    }
    const gather = (ai: number): number => {
      const a = accs[ai] as Acc;
      const n = COMPS[a.def.type];
      const T = a.data.constructor as new (n: number) => Arr;
      const d = new T(order.length * n);
      for (let k = 0; k < order.length; k++) for (let c = 0; c < n; c++) d[k * n + c] = a.data[order[k] * n + c];
      const def: J = { ...a.def, count: order.length, _vertex: true };
      delete def.sparse;
      if (def.min || def.max) {
        const mn = new Array(n).fill(Infinity);
        const mx = new Array(n).fill(-Infinity);
        for (let k = 0; k < order.length; k++)
          for (let c = 0; c < n; c++) {
            mn[c] = Math.min(mn[c], d[k * n + c]);
            mx[c] = Math.max(mx[c], d[k * n + c]);
          }
        def.min = mn;
        def.max = mx;
      }
      accs.push({ def, data: d });
      return accs.length - 1;
    };
    for (const k of Object.keys(p.attributes)) p.attributes[k] = gather(p.attributes[k]);
    for (const t of p.targets ?? []) for (const k of Object.keys(t)) t[k] = gather(t[k]);
    const big = order.length > 65535;
    accs.push({
      def: { componentType: big ? 5125 : 5123, count: out.length, type: "SCALAR", _index: true },
      data: big ? out : Uint16Array.from(out),
    });
    p.indices = accs.length - 1;
    after += out.length / 3;
  }
  // (what nothing points at any more: not written)
  const used = new Set<number>();
  for (const p of prims) {
    for (const v of Object.values(p.attributes)) used.add(v as number);
    if (p.indices !== undefined) used.add(p.indices);
    for (const t of p.targets ?? []) for (const v of Object.values(t)) used.add(v as number);
    if (p.extras?.lod1 !== undefined) used.add(p.extras.lod1);
  }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) used.add(s.inverseBindMatrices);
  for (const a of json.animations ?? []) for (const s of a.samplers) used.add(s.input).add(s.output);
  // (an index accessor marked as one, its vertex ones as theirs)
  for (const p of prims) {
    const ia = p.indices !== undefined ? accs[p.indices] : null;
    if (ia) ia.def._index = true;
    for (const v of Object.values(p.attributes)) {
      const a = accs[v as number];
      if (a) a.def._vertex = true;
    }
    for (const t of p.targets ?? [])
      for (const v of Object.values(t)) {
        const a = accs[v as number];
        if (a) a.def._vertex = true;
      }
  }
  write(
    path,
    json,
    accs.map((a, i) => (used.has(i) ? a : null)),
    vs,
  );
  console.log(
    mode === "fit"
      ? `${path.split("/").slice(-2).join("/")}: ${total} → ${after} triangles`
      : `${path.split("/").slice(-2).join("/")}: lod1 ${lod} of ${total} triangles`,
  );
}
