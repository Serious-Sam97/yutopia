/// <reference lib="webworker" />
// Plan 161 phase 3 (F3 a) — everyone's live cloth off the page's thread: its own Jolt, each garment's LiveCloth as
// ever (cloth-live.ts, untouched) on a stand-in of the garment — its skeleton's bones by name with their inverse binds,
// its geometry's rest places, the body's skin for the capsules. The page sends each frame the bones' matrices (the
// garment's own space); this steps who the budget takes and sends back each one's motion for the garment's shader
// (the displacement mode: the cloth's own sway, added to the skinning on the GPU). A frame late — the sway, not the
// garment's place — and nothing of it on the page's frame. (cloth-remote.ts is the page's half.)
import type { JoltModule } from "@yutopia/shared/physics";
import { loadJolt } from "@yutopia/shared/physics";
import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshBasicMaterial, Skeleton, SkinnedMesh } from "three";
import { LiveCloth } from "./cloth-live";

/** an attribute as plain arrays (the page's copy) */
export interface AttrMsg {
  array: Float32Array | Uint16Array | Uint8Array | Uint32Array;
  itemSize: number;
  normalized: boolean;
}
export interface GeoMsg {
  id: string;
  attrs: Record<string, AttrMsg>;
  index: Uint16Array | Uint32Array | null;
}
export type ToCloth =
  | { t: "geo"; geo: GeoMsg }
  | {
      t: "make";
      key: string;
      id: string;
      url: string;
      name: string;
      geo: string;
      bones: string[];
      inv: Float32Array;
      mats: Float32Array;
      /** the body's skin (read for the capsules, while it's made — each person's own) */
      body: { geo: GeoMsg; bones: string[] } | null;
    }
  | { t: "drop"; key: string }
  | { t: "frame"; dt: number; me: string; h: number; list: { key: string; mats: Float32Array; on: boolean }[] };
export type FromCloth =
  | { t: "made"; key: string }
  | { t: "none"; key: string }
  | {
      t: "frame";
      out: { key: string; d: Float32Array }[];
      ms: number;
      stepMs: number;
      stepped: number;
      size: number;
      heapMb: number;
    };

/** the steps' budget a frame (ms) — a thread of its own: more than the page's 3 */
const BUDGET = 6;

interface One {
  key: string;
  id: string;
  slot: number;
  iter: number;
  src: SkinnedMesh;
  cloth: LiveCloth;
}

const post = (m: FromCloth, tr: Transferable[] = []) => (self as DedicatedWorkerGlobalScope).postMessage(m, tr);
const MAT = new MeshBasicMaterial();
const geos = new Map<string, BufferGeometry>();
const ones = new Map<string, One>();
/** made while their stand-in was asked to go — let go as they're done */
const dropped = new Set<string>();
const free: number[] = [];
let slots = 0;
let J: JoltModule | null = null;
let jolt: ReturnType<typeof LiveCloth.system> | null = null;
let ready: Promise<void> | null = null;
let turn = 0;
let credit = 0;
let each = 1.5;
let stepMine = 1;

function start(): Promise<void> {
  ready ??= loadJolt().then((m) => {
    J = m;
    jolt = LiveCloth.system(m, 4096);
  });
  return ready;
}

function geoOf(g: GeoMsg): BufferGeometry {
  const geo = new BufferGeometry();
  for (const [k, a] of Object.entries(g.attrs))
    geo.setAttribute(k, new BufferAttribute(a.array, a.itemSize, a.normalized));
  if (g.index) geo.setIndex(new BufferAttribute(g.index, 1));
  return geo;
}

function standIn(name: string, geo: BufferGeometry, bones: string[], inv: Float32Array | null): SkinnedMesh {
  const bs = bones.map((n) => {
    const b = new Bone();
    b.name = n;
    b.matrixAutoUpdate = false;
    b.matrixWorldAutoUpdate = false;
    return b;
  });
  const invs = bones.map((_, k) => (inv ? new Matrix4().fromArray(inv, k * 16) : new Matrix4()));
  const sm = new SkinnedMesh(geo, MAT);
  sm.name = name;
  sm.skeleton = new Skeleton(bs, invs);
  return sm;
}

function pose(src: SkinnedMesh, mats: Float32Array): void {
  const bs = src.skeleton.bones;
  for (let k = 0; k < bs.length; k++) bs[k].matrixWorld.fromArray(mats, k * 16);
}

async function make(m: Extract<ToCloth, { t: "make" }>): Promise<void> {
  await start();
  const file = await LiveCloth.file(m.url);
  const g = geos.get(m.geo);
  if (!file || !g || !J || !jolt) {
    post({ t: "none", key: m.key });
    return;
  }
  const src = standIn(m.name, g, m.bones, m.inv);
  pose(src, m.mats);
  const body = m.body ? standIn(`${m.name}-body`, geoOf(m.body.geo), m.body.bones, null) : null;
  const slot = free.pop() ?? slots++;
  let cloth: LiveCloth;
  try {
    cloth = await LiveCloth.make(J, src, m.url, body, { jolt, at: 1000 + slot * 25 });
  } catch {
    free.push(slot);
    post({ t: "none", key: m.key });
    return;
  }
  if (dropped.delete(m.key)) {
    cloth.dispose();
    free.push(slot);
    return;
  }
  const had = ones.get(m.key);
  if (had) {
    had.cloth.dispose();
    free.push(had.slot);
  }
  ones.set(m.key, { key: m.key, id: m.id, slot, iter: cloth.iter, src, cloth });
  post({ t: "made", key: m.key });
}

function drop(key: string): void {
  const o = ones.get(key);
  if (!o) {
    dropped.add(key);
    return;
  }
  o.cloth.dispose();
  free.push(o.slot);
  ones.delete(key);
}

/** a frame: the bones as the page has them; mine stepped, everyone else's in turn within the budget (ClothHub's
 *  way); each stepped one's motion sent back */
function frame(m: Extract<ToCloth, { t: "frame" }>): void {
  const t0 = performance.now();
  const live: One[] = [];
  for (const it of m.list) {
    const o = ones.get(it.key);
    if (!o) continue;
    pose(o.src, it.mats);
    if (it.on) live.push(o);
  }
  const mine = live.filter((o) => o.id === m.me);
  const rest = live.filter((o) => o.id !== m.me);
  const mineMs = mine.reduce((a, o) => a + o.cloth.ms, 0) + (mine.length ? stepMine : 0);
  const left = BUDGET - Math.min(BUDGET, mineMs);
  credit = rest.length ? Math.min(credit + Math.max(0.15, left) / each, 6) : 0;
  const take = Math.min(rest.length, Math.floor(credit));
  credit -= take;
  const go = [...mine];
  for (let i = 0; i < take; i++) go.push(rest[(turn + i) % rest.length]);
  if (rest.length) turn = (turn + take) % rest.length;
  const on = new Set(go);
  for (const o of ones.values()) o.cloth.setActive(on.has(o));
  const h = m.h || Math.min(Math.max(m.dt, 1 / 120), 1 / 30);
  for (const o of go) {
    o.cloth.iterations(o.id === m.me ? 99 : Math.max(4, o.iter / 3));
    o.cloth.prepare(h);
  }
  const ts = performance.now();
  if (go.length && jolt) jolt.Step(h, 1);
  const stepMs = performance.now() - ts;
  const out: { key: string; d: Float32Array }[] = [];
  const tr: Transferable[] = [];
  for (const o of go) {
    o.cloth.finish();
    const d = o.cloth.displacement;
    if (!d) continue;
    const c = d.slice();
    out.push({ key: o.key, d: c });
    tr.push(c.buffer);
  }
  const others = go.length - mine.length;
  const spent = performance.now() - t0;
  if (others > 0) each = each * 0.8 + (Math.max(0.3, spent - (mine.length ? mineMs : 0)) / others) * 0.2;
  else if (mine.length) stepMine = stepMine * 0.8 + Math.max(0.2, stepMs) * 0.2;
  const heapMb = ((J as unknown as { HEAP8?: Int8Array } | null)?.HEAP8?.length ?? 0) / 1048576;
  post({ t: "frame", out, ms: performance.now() - t0, stepMs, stepped: go.length, size: ones.size, heapMb }, tr);
}

self.onmessage = (e: MessageEvent<ToCloth>) => {
  const m = e.data;
  // (a make waits on its file and Jolt, the frames meanwhile stepping who's made — its building, once it has them,
  // all at once between two frames: the page's frames never wait on it)
  if (m.t === "geo") geos.set(m.geo.id, geoOf(m.geo));
  else if (m.t === "drop") drop(m.key);
  else if (m.t === "make")
    make(m).catch((err) => {
      console.warn("cloth worker make", err);
      post({ t: "none", key: m.key });
    });
  else if (m.t === "frame")
    start()
      .then(() => frame(m))
      .catch((err) => {
        console.warn("cloth worker frame", err);
        post({ t: "frame", out: [], ms: 0, stepMs: 0, stepped: 0, size: ones.size, heapMb: 0 });
      });
};
