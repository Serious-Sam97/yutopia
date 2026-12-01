// Plan 137 phase 13 — new face shapes grafted into a published person file (public/life/person-<who>-bs.glb) from a
// fresh build of the same body (build_bs.py), and nothing else of it touched: the garments' data, the shoes', hats'
// and extras' (written into it by later steps), its textures and its other shapes stay byte for byte. Each mesh is
// checked to be the same body first — its vertices, decoded, the same to a micron. The cards (brows, lashes) take the
// build's skin-following shapes (`<name>.001` where the cage's own came across too).
//   node tools/art/life/graft_morphs.mjs <published.glb> <built.glb> <out.glb> name1,name2,…
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const req = createRequire(import.meta.url);
let M;
try {
  M = req("meshoptimizer/meshopt_decoder.cjs");
} catch {
  M = req(
    new URL(
      "../../../node_modules/.pnpm/meshoptimizer@1.1.1/node_modules/meshoptimizer/meshopt_decoder.cjs",
      import.meta.url,
    ).pathname,
  );
}
const MeshoptDecoder = M.MeshoptDecoder ?? M;
await MeshoptDecoder.ready;

const [pub, built, out, names] = process.argv.slice(2);
const NAMES = names.split(",");
const read = (p) => {
  const b = readFileSync(p);
  const jl = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jl).toString("utf8"));
  const bl = b.readUInt32LE(20 + jl);
  return { json, bin: b.subarray(28 + jl, 28 + jl + bl) };
};
const A = read(pub);
const B = read(built);

/** an accessor's data, decoded (meshopt or plain), as floats when it's a float or normalized type */
function decode(g, ai) {
  const acc = g.json.accessors[ai];
  const bv = g.json.bufferViews[acc.bufferView];
  const ext = bv.extensions?.EXT_meshopt_compression;
  const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
  let bytes;
  if (ext) {
    const src = g.bin.subarray(ext.byteOffset ?? 0, (ext.byteOffset ?? 0) + ext.byteLength);
    bytes = new Uint8Array(ext.count * ext.byteStride);
    MeshoptDecoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, src, ext.mode, ext.filter);
  } else bytes = g.bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
  const stride =
    (ext ? ext.byteStride : bv.byteStride) ||
    comps * { 5126: 4, 5122: 2, 5120: 1, 5123: 2, 5121: 1 }[acc.componentType];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Float32Array(acc.count * comps);
  const at = (o, t) =>
    t === 5126
      ? dv.getFloat32(o, true)
      : t === 5122
        ? dv.getInt16(o, true) / (acc.normalized ? 32767 : 1)
        : t === 5120
          ? dv.getInt8(o) / (acc.normalized ? 127 : 1)
          : NaN;
  const sz = { 5126: 4, 5122: 2, 5120: 1 }[acc.componentType];
  for (let i = 0; i < acc.count; i++)
    for (let c = 0; c < comps; c++)
      out[i * comps + c] = at((acc.byteOffset ?? 0) + i * stride + c * sz, acc.componentType);
  return out;
}
const meshByName = (g) => Object.fromEntries(g.json.meshes.map((m, i) => [m.name.replace(/\.\d+$/, ""), i]));
const mA = meshByName(A);
const mB = meshByName(B);
const chunks = [];
let binLen = A.bin.length;
const pad4 = (n) => (n + 3) & ~3;
const added = {};
/** One of the built file's views copied into the published file: its bytes (the compressed run, or plain) appended to
 *  the published buffer, the view pointed at them; its new index. */
function copyView(i) {
  const bv = { ...B.json.bufferViews[i] };
  const ext = bv.extensions?.EXT_meshopt_compression;
  const from = ext ? (ext.byteOffset ?? 0) : (bv.byteOffset ?? 0);
  const len = ext ? ext.byteLength : bv.byteLength;
  const at = pad4(binLen);
  if (at > binLen) chunks.push(Buffer.alloc(at - binLen));
  chunks.push(Buffer.from(B.bin.subarray(from, from + len)));
  binLen = at + len;
  if (ext) {
    // (its uncompressed home: the published file's fallback buffer, as its own views have)
    const fb = A.json.buffers.findIndex((b) => b.extensions?.EXT_meshopt_compression?.fallback);
    bv.extensions = { EXT_meshopt_compression: { ...ext, buffer: 0, byteOffset: at } };
    bv.buffer = fb >= 0 ? fb : 0;
    bv.byteOffset = 0;
  } else {
    bv.buffer = 0;
    bv.byteOffset = at;
  }
  A.json.bufferViews.push(bv);
  return A.json.bufferViews.length - 1;
}

for (const [name, ia] of Object.entries(mA)) {
  const ib = mB[name];
  if (ib === undefined) continue;
  const ma = A.json.meshes[ia];
  const mb = B.json.meshes[ib];
  const tnA = ma.extras?.targetNames ?? [];
  const tnB = mb.extras?.targetNames ?? [];
  const want = NAMES.filter((n) => !tnA.includes(n) && (tnB.includes(`${n}.001`) || tnB.includes(n)));
  if (!want.length) continue;
  if (ma.primitives.length !== mb.primitives.length) throw new Error(`${name}: primitives differ`);
  ma.primitives.forEach((pa, k) => {
    const pb = mb.primitives[k];
    // (the same body: its vertices the same to a micron)
    const va = decode(A, pa.attributes.POSITION);
    const vb = decode(B, pb.attributes.POSITION);
    if (va.length !== vb.length) throw new Error(`${name}[${k}]: ${va.length / 3} vs ${vb.length / 3} vertices`);
    let worst = 0;
    for (let i = 0; i < va.length; i++) worst = Math.max(worst, Math.abs(va[i] - vb[i]));
    if (worst > 1e-5) throw new Error(`${name}[${k}]: vertices differ by ${worst}`);
    pa.targets ??= [];
    for (const n of want) {
      const j = tnB.includes(`${n}.001`) ? tnB.indexOf(`${n}.001`) : tnB.indexOf(n);
      const tb = pb.targets[j];
      const ta = {};
      for (const [attr, ai] of Object.entries(tb)) {
        const acc = JSON.parse(JSON.stringify(B.json.accessors[ai]));
        // (each view the accessor reads — its own, or a sparse one's indices and values (Blender's morphs: only the
        // vertices that move) — copied into the published file's buffer)
        if (acc.bufferView !== undefined) acc.bufferView = copyView(acc.bufferView);
        if (acc.sparse) {
          acc.sparse.indices.bufferView = copyView(acc.sparse.indices.bufferView);
          acc.sparse.values.bufferView = copyView(acc.sparse.values.bufferView);
        }
        A.json.accessors.push(acc);
        ta[attr] = A.json.accessors.length - 1;
      }
      pa.targets.push(ta);
    }
  });
  ma.extras = { ...(ma.extras ?? {}), targetNames: [...tnA, ...want] };
  if (ma.weights) ma.weights.push(...want.map(() => 0));
  added[name] = want;
}
const bin = Buffer.concat([A.bin, ...chunks, Buffer.alloc(pad4(binLen) - binLen)]);
A.json.buffers[0].byteLength = bin.length;
// (a fallback buffer's length: as large as the largest view on it)
for (const [i, b] of A.json.buffers.entries())
  if (b.extensions?.EXT_meshopt_compression?.fallback)
    b.byteLength = Math.max(
      b.byteLength,
      ...A.json.bufferViews.filter((v) => v.buffer === i).map((v) => (v.byteOffset ?? 0) + v.byteLength),
    );
let js = Buffer.from(JSON.stringify(A.json), "utf8");
js = Buffer.concat([js, Buffer.alloc(pad4(js.length) - js.length, 0x20)]);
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
writeFileSync(out, Buffer.concat([head, jh, js, bh, bin]));
console.log(
  "grafted",
  JSON.stringify(added),
  "→",
  out,
  `${(Buffer.concat([head, jh, js, bh, bin]).length / 1e6).toFixed(2)} MB`,
);
