import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, SkinnedMesh } from "three";
import { Matrix4 } from "three";
import type { PersonModel } from "@/world/chars";
import { lifeMod } from "@/world/chars/life";
import type { AttrMsg, FromCloth, GeoMsg, ToCloth } from "./cloth.worker";
import { bodyOf, CLOTH_ASLEEP, CLOTH_KEEP, CLOTH_MAKE, type ClothNear, liveWorn } from "./cloth-hub";
import { clothDisp } from "./cloth-live";

// Plan 161 phase 3 (F3 a) — the page's half of everyone's live cloth: who's near (as ClothHub — made within
// CLOTH_MAKE, kept to CLOTH_KEEP, asleep CLOTH_ASLEEP s once gone), each one's garment given its motion attribute
// once the worker has made its cloth, and each frame their bones sent and the last answer's motion put on. The
// stepping — Jolt, the proxy's ride, the smoothing: 2–3 ms a frame on an M4 Pro, 5.5 on the M1 — in the worker
// (cloth.worker.ts). One frame in flight: a slow answer is a slower sway, never a slower frame.

interface One {
  id: string;
  src: SkinnedMesh;
  model: PersonModel;
  /** its motion on the garment, once made */
  disp: { disp: BufferAttribute; undo(): void } | null;
  away: number;
}

const _inv = new Matrix4();
const _m = new Matrix4();

export class ClothRemote {
  private readonly worker: Worker;
  private readonly ones = new Map<string, One>();
  /** garments with no cloth (no file, or it failed) — not asked again */
  private readonly none = new WeakSet<SkinnedMesh>();
  /** the geometries the worker has (by uuid) */
  private readonly sent = new Set<string>();
  private making: string | null = null;
  private inFlight = false;
  /** time owed the next step (s) */
  private owed = 0;
  private dead = false;
  /** (the bench's read) the worker's last frame: its cost (ms, off the page's thread), how many stepped */
  ms = 0;
  stepped = 0;
  stepMs = 0;
  private workerSize = 0;
  private heap = 0;

  constructor() {
    this.worker = new Worker(new URL("./cloth.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<FromCloth>) => this.got(e.data);
    this.worker.onerror = (e) => console.warn("cloth worker", e.message);
  }

  private send(m: ToCloth, tr: Transferable[] = []) {
    this.worker.postMessage(m, tr);
  }

  private got(m: FromCloth) {
    if (this.dead) return;
    if (m.t === "frame") {
      this.inFlight = false;
      this.ms = m.ms;
      this.stepMs = m.stepMs;
      this.stepped = m.stepped;
      this.workerSize = m.size;
      this.heap = m.heapMb;
      for (const { key, d } of m.out) {
        const o = this.ones.get(key);
        const a = o?.disp?.disp;
        if (!a || (a.array as Float32Array).length !== d.length) continue;
        (a.array as Float32Array).set(d);
        a.needsUpdate = true;
      }
      return;
    }
    if (this.making === m.key) this.making = null;
    const o = this.ones.get(m.key);
    if (m.t === "none") {
      if (o) {
        this.none.add(o.src);
        this.ones.delete(m.key);
      }
      return;
    }
    // (made: the garment takes its motion — still theirs, still worn; else let go)
    if (!o || !liveWorn(o.model).includes(o.src)) {
      this.ones.delete(m.key);
      this.send({ t: "drop", key: m.key });
      return;
    }
    o.disp ??= clothDisp(o.src);
  }

  /** Once a frame, after everyone's posed: who has live cloth (within `reach`), their bones sent for the next step. */
  update(near: ClothNear[], dt: number, reach: number, me?: string): void {
    if (this.dead) return;
    const keepR = Math.min(reach, CLOTH_KEEP);
    const makeR = Math.min(reach, CLOTH_MAKE);
    const by = near.filter((n) => n.d < keepR || n.id === me).sort((a, b) => a.d - b.d);
    const makeOk = new Set(by.filter((n) => n.d < makeR || n.id === me).map((n) => n.id));
    const keep = new Map<string, { id: string; model: PersonModel; src: SkinnedMesh }>();
    const order: string[] = [];
    for (const n of by)
      for (const src of liveWorn(n.model)) {
        const key = `${n.id}|${src.name}`;
        keep.set(key, { id: n.id, model: n.model, src });
        order.push(key);
      }
    // (wearing something else now: let go; gone: asleep a while first — back soon, it's as it was)
    for (const [key, o] of this.ones) {
      const k = keep.get(key);
      if (k && k.src === o.src) {
        o.away = 0;
        continue;
      }
      o.away += dt;
      if (k || o.away > CLOTH_ASLEEP) this.letGo(key, o);
    }
    // (one new at a time, the nearest first — the worker fetches its file and builds it)
    if (!this.making)
      for (const key of order) {
        const k = keep.get(key);
        if (!k || this.ones.has(key) || this.none.has(k.src) || !makeOk.has(k.id)) continue;
        if (this.make(key, k.id, k.model, k.src)) break;
      }
    // (the bones of everyone made, sent — the worker steps who its budget takes; one frame in flight)
    this.owed = Math.min(this.owed + dt, 0.25);
    if (this.inFlight) return;
    const list: { key: string; mats: Float32Array; on: boolean }[] = [];
    const tr: Transferable[] = [];
    for (const key of order) {
      const o = this.ones.get(key);
      if (!o?.disp) continue;
      const mats = matsOf(o.src);
      list.push({ key, mats, on: o.src.visible });
      tr.push(mats.buffer);
    }
    if (!list.length) return;
    const h = Number((globalThis as { __clothH?: number }).__clothH ?? 0) || 0;
    this.send({ t: "frame", dt: this.owed, me: me ?? "", h, list }, tr);
    this.owed = 0;
    this.inFlight = true;
  }

  private make(key: string, id: string, model: PersonModel, src: SkinnedMesh): boolean {
    const M = lifeMod();
    const body = bodyOf(model);
    if (!M || !body) return false;
    const who = M.lifeGender(model.avatar, model.seed);
    // (whole: the worker's own address is a blob's, a path alone fetched nothing)
    const url = new URL(`/life/wear-${who}-bs/${src.name.replace(/^.*wear-/, "")}.cloth.json`, location.href).href;
    const g = src.geometry;
    const tr: Transferable[] = [];
    if (!this.sent.has(g.uuid)) {
      this.sent.add(g.uuid);
      const geo = geoMsg(g, ["position", "_clotho"], tr);
      this.send({ t: "geo", geo }, tr.splice(0));
    }
    const bodyGeo = geoMsg(body.geometry, ["position", "skinIndex", "skinWeight"], tr, false);
    const sk = src.skeleton;
    const inv = new Float32Array(sk.bones.length * 16);
    for (let k = 0; k < sk.bones.length; k++) sk.boneInverses[k].toArray(inv, k * 16);
    const mats = matsOf(src);
    this.send(
      {
        t: "make",
        key,
        id,
        url,
        name: src.name,
        geo: g.uuid,
        bones: sk.bones.map((b) => b.name),
        inv,
        mats,
        body: { geo: bodyGeo, bones: body.skeleton.bones.map((b) => b.name) },
      },
      [...tr, inv.buffer, mats.buffer],
    );
    this.ones.set(key, { id, src, model, disp: null, away: 0 });
    this.making = key;
    return true;
  }

  private letGo(key: string, o: One): void {
    o.disp?.undo();
    this.ones.delete(key);
    if (this.making === key) this.making = null;
    this.send({ t: "drop", key });
  }

  get size(): number {
    return this.workerSize;
  }

  /** (the bench's read) the worker's Jolt heap (MB) */
  get heapMb(): number {
    return this.heap;
  }

  dispose(): void {
    for (const o of this.ones.values()) o.disp?.undo();
    this.ones.clear();
    this.dead = true;
    this.worker.terminate();
  }
}

/** the garment's bones in its own space (as LiveCloth's boneMat: the garment's world taken off each) */
function matsOf(src: SkinnedMesh): Float32Array {
  src.updateMatrixWorld(true);
  _inv.copy(src.matrixWorld).invert();
  const bs = src.skeleton.bones;
  const out = new Float32Array(bs.length * 16);
  for (let k = 0; k < bs.length; k++) _m.multiplyMatrices(_inv, bs[k].matrixWorld).toArray(out, k * 16);
  return out;
}

/** a geometry's attributes the cloth reads (copies: the page's stay its own), their buffers onto `tr` */
function geoMsg(g: BufferGeometry, names: string[], tr: Transferable[], index = true): GeoMsg {
  const attrs: Record<string, AttrMsg> = {};
  for (const n of names) {
    const a = g.getAttribute(n) as BufferAttribute | InterleavedBufferAttribute | undefined;
    if (!a) continue;
    const m = plain(a);
    attrs[n] = m;
    tr.push(m.array.buffer);
  }
  const ix = index ? g.getIndex() : null;
  const idx = ix ? ((ix.array as Uint16Array | Uint32Array).slice() as Uint16Array | Uint32Array) : null;
  if (idx) tr.push(idx.buffer);
  return { id: g.uuid, attrs, index: idx };
}

function plain(a: BufferAttribute | InterleavedBufferAttribute): AttrMsg {
  if (!(a as InterleavedBufferAttribute).isInterleavedBufferAttribute)
    return {
      array: ((a as BufferAttribute).array as Float32Array).slice(),
      itemSize: a.itemSize,
      normalized: a.normalized,
    };
  const out = new Float32Array(a.count * a.itemSize);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
  return { array: out, itemSize: a.itemSize, normalized: false };
}
