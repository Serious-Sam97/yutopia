// Plan 139 — shapes a build made, put into the files the game has: a person (or worn) .glb built again into a scratch
// folder with new shape keys gives just those new shapes to the .glb in public/, vertex by vertex by position (the same
// mesh, as the same build writes it), each mesh matched by its node's name. Nothing else of the file changes — its
// clothes' patches, wear table, textures — so the body needn't go through every later step again (sew, shoes, …).
//   node tools/art/life/graft_shapes.mjs INTO.glb FROM.glb [OUT.glb] [--only REGEX] [--check]
// (OUT: INTO by default. --only: the shape names to bring, default ^f — the face's axes. --check: say, write nothing.
// --plain: the new shapes left uncompressed; else meshopt's — the moves through its exponential filter, each component
// its own exponent, the vertex numbers as they are)
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptDecoder } from "../../../apps/client/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js";
import { MeshoptEncoder } from "../../../node_modules/.pnpm/meshoptimizer@1.1.1/node_modules/meshoptimizer/index.js";

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const pos = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1] === "--only"));
const [INTO, FROM, OUT = INTO] = pos;
const ONLY = new RegExp(opt("--only", "^f") ?? "^f");
const CHECK = flag("--check");
const PLAIN = flag("--plain");
await MeshoptDecoder.ready;
await MeshoptEncoder.ready;

function readGlb(path) {
  const d = readFileSync(path);
  if (d.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a glb`);
  let off = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  while (off < d.length) {
    const len = d.readUInt32LE(off);
    const kind = d.readUInt32LE(off + 4);
    const body = d.subarray(off + 8, off + 8 + len);
    if (kind === 0x4e4f534a) json = JSON.parse(body.toString("utf8"));
    else if (kind === 0x004e4942) bin = Buffer.from(body);
    off += 8 + len;
  }
  return { g: json, bin, views: new Map() };
}

// a buffer view's bytes (meshopt's decoded)
function view(f, i) {
  if (f.views.has(i)) return f.views.get(i);
  const bv = f.g.bufferViews[i];
  const mo = bv.extensions?.EXT_meshopt_compression;
  let out;
  if (mo) {
    const src = f.bin.subarray(mo.byteOffset ?? 0, (mo.byteOffset ?? 0) + mo.byteLength);
    out = new Uint8Array(mo.count * mo.byteStride);
    MeshoptDecoder.decodeGltfBuffer(out, mo.count, mo.byteStride, new Uint8Array(src), mo.mode, mo.filter ?? "NONE");
  } else {
    out = new Uint8Array(f.bin.buffer, f.bin.byteOffset + (bv.byteOffset ?? 0), bv.byteLength);
  }
  f.views.set(i, out);
  return out;
}

const COMP = { 5126: [Float32Array, 4], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5121: [Uint8Array, 1] };
// an accessor as floats (VEC3 only here) or indices
function read(f, ai) {
  const a = f.g.accessors[ai];
  const n = a.type === "VEC3" ? 3 : 1;
  const out = new Float32Array(a.count * n);
  if (a.bufferView !== undefined) {
    const bytes = view(f, a.bufferView);
    const stride =
      f.g.bufferViews[a.bufferView].byteStride ??
      f.g.bufferViews[a.bufferView].extensions?.EXT_meshopt_compression?.byteStride ??
      n * COMP[a.componentType][1];
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < n; k++) out[i * n + k] = dv.getFloat32((a.byteOffset ?? 0) + i * stride + k * 4, true);
  }
  if (a.sparse) {
    const s = a.sparse;
    const ib = view(f, s.indices.bufferView);
    const [IA, isz] = COMP[s.indices.componentType];
    const idx = new IA(
      ib.buffer.slice(
        ib.byteOffset + (s.indices.byteOffset ?? 0),
        ib.byteOffset + (s.indices.byteOffset ?? 0) + s.count * isz,
      ),
    );
    const vb = view(f, s.values.bufferView);
    const vals = new Float32Array(
      vb.buffer.slice(
        vb.byteOffset + (s.values.byteOffset ?? 0),
        vb.byteOffset + (s.values.byteOffset ?? 0) + s.count * n * 4,
      ),
    );
    for (let j = 0; j < s.count; j++) for (let k = 0; k < n; k++) out[idx[j] * n + k] = vals[j * n + k];
  }
  return out;
}

const into = readGlb(INTO);
const from = readGlb(FROM);
const meshesByNode = (g) => {
  const m = new Map();
  for (const n of g.nodes) if (n.mesh !== undefined) m.set(n.name.replace(/\.\d+$/, ""), n.mesh);
  return m;
};
const A = meshesByNode(into.g);
const B = meshesByNode(from.g);
const added = [];
const extra = []; // new bytes for the binary chunk
let binLen = into.bin.length;
const push = (bytes) => {
  const pad = (4 - (binLen % 4)) % 4;
  if (pad) {
    extra.push(Buffer.alloc(pad));
    binLen += pad;
  }
  const at = binLen;
  extra.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  binLen += bytes.byteLength;
  into.g.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.byteLength });
  return into.g.bufferViews.length - 1;
};
// (meshopt's: the bytes in the binary chunk, a view of the fallback buffer for the size they open to)
const FALLBACK = into.g.buffers.findIndex((b) => b.extensions?.EXT_meshopt_compression?.fallback);
const pushMeshopt = (raw, count, stride, filter) => {
  const enc = MeshoptEncoder.encodeGltfBuffer(raw, count, stride, "ATTRIBUTES", 0);
  const i = push(enc);
  const bv = into.g.bufferViews[i];
  const fb = into.g.buffers[FALLBACK];
  const fat = Math.ceil(fb.byteLength / 4) * 4;
  fb.byteLength = fat + count * stride;
  into.g.bufferViews[i] = {
    buffer: FALLBACK,
    byteOffset: fat,
    byteLength: count * stride,
    extensions: {
      EXT_meshopt_compression: {
        buffer: 0,
        byteOffset: bv.byteOffset,
        byteLength: bv.byteLength,
        byteStride: stride,
        count,
        mode: "ATTRIBUTES",
        ...(filter ? { filter } : {}),
      },
    },
  };
  return i;
};
const pushIndices = (idx) =>
  PLAIN || FALLBACK < 0
    ? push(new Uint32Array(idx))
    : pushMeshopt(new Uint8Array(new Uint32Array(idx).buffer), idx.length, 4);
const pushMoves = (val) => {
  const f = new Float32Array(val);
  if (PLAIN || FALLBACK < 0) return push(f);
  // (15 bits of mantissa, each component its own exponent — the shared one rounds a move with a zero component to
  // 0.06 mm steps)
  const filtered = MeshoptEncoder.encodeFilterExp(f, f.length / 3, 12, 15, "Separate");
  return pushMeshopt(filtered, f.length / 3, 12, "EXPONENTIAL");
};

for (const [name, mi] of A) {
  const bi = B.get(name);
  if (bi === undefined) continue;
  const ma = into.g.meshes[mi];
  const mb = from.g.meshes[bi];
  const namesA = ma.extras?.targetNames ?? [];
  const namesB = mb.extras?.targetNames ?? [];
  const want = namesB.filter((t) => ONLY.test(t) && !namesA.includes(t));
  if (!want.length) continue;
  if (ma.primitives.length !== mb.primitives.length) {
    console.log(`${name}: ${ma.primitives.length} vs ${mb.primitives.length} primitives — skipped`);
    continue;
  }
  let worst = 0;
  const maps = ma.primitives.map((pa, p) => {
    const PA = read(into, pa.attributes.POSITION);
    const PB = read(from, mb.primitives[p].attributes.POSITION);
    // (the same build writes the same order: every vertex where the other file has it — one by one, exactly; split
    // vertices sharing a place move apart, so a place alone can't tell them)
    if (PA.length === PB.length && PA.every((v, i) => Math.abs(v - PB[i]) < 1e-6))
      return Int32Array.from({ length: PA.length / 3 }, (_, i) => i);
    // (else each of INTO's vertices: FROM's at the same place — a hash to 0.01 mm, else the nearest)
    const key = (P, i) =>
      `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    const h = new Map();
    for (let i = 0; i < PB.length / 3; i++) if (!h.has(key(PB, i))) h.set(key(PB, i), i);
    const map = new Int32Array(PA.length / 3);
    let missed = 0;
    for (let i = 0; i < map.length; i++) {
      const j = h.get(key(PA, i));
      if (j !== undefined) {
        map[i] = j;
        continue;
      }
      missed++;
      let best = -1;
      let bd = Infinity;
      for (let k = 0; k < PB.length / 3; k++) {
        const d =
          (PA[i * 3] - PB[k * 3]) ** 2 + (PA[i * 3 + 1] - PB[k * 3 + 1]) ** 2 + (PA[i * 3 + 2] - PB[k * 3 + 2]) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      map[i] = best;
      worst = Math.max(worst, Math.sqrt(bd));
    }
    if (missed)
      console.log(
        `${name}[${p}]: ${missed}/${map.length} vertices by the nearest (worst ${(worst * 1000).toFixed(2)} mm)`,
      );
    return map;
  });
  if (worst > 0.002) {
    console.log(`${name}: not the same mesh (a vertex ${(worst * 1000).toFixed(1)} mm off) — skipped`);
    continue;
  }
  for (const t of want) {
    const k = namesB.indexOf(t);
    ma.primitives.forEach((pa, p) => {
      const D = read(from, mb.primitives[p].targets[k].POSITION);
      const map = maps[p];
      const idx = [];
      const val = [];
      const mn = [Infinity, Infinity, Infinity];
      const mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < map.length; i++) {
        const j = map[i];
        const d = [D[j * 3], D[j * 3 + 1], D[j * 3 + 2]];
        for (let c = 0; c < 3; c++) {
          mn[c] = Math.min(mn[c], d[c]);
          mx[c] = Math.max(mx[c], d[c]);
        }
        if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 1e-6) continue;
        idx.push(i);
        val.push(...d);
      }
      const count = map.length;
      const acc = {
        componentType: 5126,
        count,
        type: "VEC3",
        min: mn.map((v) => (Number.isFinite(v) ? v : 0)),
        max: mx.map((v) => (Number.isFinite(v) ? v : 0)),
      };
      if (idx.length) {
        acc.sparse = {
          count: idx.length,
          indices: { bufferView: CHECK ? 0 : pushIndices(idx), componentType: 5125 },
          values: { bufferView: CHECK ? 0 : pushMoves(val) },
        };
      }
      into.g.accessors.push(acc);
      pa.targets ??= [];
      pa.targets.push({ POSITION: into.g.accessors.length - 1 });
    });
    ma.extras ??= {};
    ma.extras.targetNames = [...(ma.extras.targetNames ?? []), t];
    // (three reads a mesh's weights by its targets: one more, at 0)
    if (ma.weights) ma.weights.push(0);
  }
  added.push(`${name} +${want.length}`);
}

console.log(added.length ? `shapes: ${added.join(", ")}` : "nothing to add");
if (CHECK || !added.length) process.exit(0);
const bin = Buffer.concat([into.bin, ...extra]);
const binPad = Buffer.alloc((4 - (bin.length % 4)) % 4);
into.g.buffers[0].byteLength = bin.length + binPad.length;
let js = Buffer.from(JSON.stringify(into.g), "utf8");
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const head = Buffer.alloc(12);
const total = 12 + 8 + js.length + 8 + bin.length + binPad.length;
head.writeUInt32LE(0x46546c67, 0);
head.writeUInt32LE(2, 4);
head.writeUInt32LE(total, 8);
const ch = (len, kind) => {
  const b = Buffer.alloc(8);
  b.writeUInt32LE(len, 0);
  b.writeUInt32LE(kind, 4);
  return b;
};
writeFileSync(
  OUT,
  Buffer.concat([head, ch(js.length, 0x4e4f534a), js, ch(bin.length + binPad.length, 0x004e4942), bin, binPad]),
);
console.log("wrote", OUT, `${(total / 1e6).toFixed(2)} MB`);
