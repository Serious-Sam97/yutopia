import { Worker } from "node:worker_threads";
import { cellKey as packCell } from "@yutopia/shared/cellkey";
import {
  adoptChunk,
  applyEdits,
  CHUNK,
  editsNow,
  type GroundsChunk,
  hasChunk,
  isLandChunk,
  landBounds,
  cutTreesNow,
  layoutVersion,
  setCutTrees,
  setParkLayout,
  type TreeCut,
} from "@yutopia/shared/grounds";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import { kartLayoutNow } from "@yutopia/shared/kart";

// The Grounds' land is made a chunk at a time when first asked (shared
// grounds.ts), ~6 ms each: on the tick that's a long one. So land round the
// people out there is made ahead, in a worker, and adopted here; whoever only
// looks (the shadowed's director, finding a spot) asks `ready` first.

let worker: Worker | null = null;
const asked = new Set<number>();
const key = packCell;

function start(): Worker {
  const w = new Worker(new URL("./land.worker.ts", import.meta.url));
  w.unref();
  // (the Kart Park's layout raced, first: docs/plan/47-the-track-changer.md)
  const n = kartLayoutNow();
  w.postMessage({ layout: [n.key, n.reverse], v: layoutVersion });
  // (and god mode's edits laid: docs/plan/53-the-god-mode.md)
  if (editsNow().rev) w.postMessage({ edits: editsNow(), v: layoutVersion });
  // (plan 148: and the trees cut)
  const cuts = cutTreesNow();
  if (Object.keys(cuts).length) w.postMessage({ cuts, v: layoutVersion });
  w.on("message", (m: { c: GroundsChunk; v: number }) => {
    if (m.v === layoutVersion) adoptChunk(m.c);
    asked.delete(key(m.c.cx, m.c.cz));
  });
  w.on("error", (e) => {
    console.error("[land] worker", e);
    worker = null;
    asked.clear();
  });
  return w;
}

/** Is the land at (x, z) (building coords, tiles) made? */
export function ready(x: number, z: number): boolean {
  return hasChunk(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
}

/** Is all the land in the square at (x0, z0) of `size` made (each of its land chunks)? If not, it's asked for (in the
 *  worker): what reads the land everywhere in a square (the animals' cells, the dark's far nests — plan 127) waits for
 *  it rather than make its chunks on the tick (~6 ms each, 36 in a 192 m square). */
export function squareReady(x0: number, z0: number, size: number): boolean {
  const c0 = Math.floor(x0 / CHUNK);
  const c1 = Math.floor((x0 + size - 0.001) / CHUNK);
  const d0 = Math.floor(z0 / CHUNK);
  const d1 = Math.floor((z0 + size - 0.001) / CHUNK);
  let all = true;
  for (let cz = d0; cz <= d1 && all; cz++)
    for (let cx = c0; cx <= c1; cx++)
      if (isLandChunk(cx, cz, CHUNK) && !hasChunk(cx, cz)) {
        all = false;
        break;
      }
  if (!all) prefetch(x0 + size / 2, z0 + size / 2, size / 2 + CHUNK);
  return all;
}

/** Make the land within `r` tiles of (x, z) ahead (in the worker), if it isn't. */
export function prefetch(x: number, z: number, r: number): void {
  const L = landBounds();
  const c0 = Math.floor(Math.max(L.x0, x - r) / CHUNK);
  const c1 = Math.floor(Math.min(L.x1 - 1, x + r) / CHUNK);
  const d0 = Math.floor(Math.max(L.z0, z - r) / CHUNK);
  const d1 = Math.floor(Math.min(L.z1 - 1, z + r) / CHUNK);
  for (let cz = d0; cz <= d1; cz++)
    for (let cx = c0; cx <= c1; cx++) {
      const k = key(cx, cz);
      if (!isLandChunk(cx, cz, CHUNK) || hasChunk(cx, cz) || asked.has(k)) continue;
      worker ??= start();
      asked.add(k);
      worker.postMessage({ cx, cz });
    }
}

/** The worker stopped (a room closing: the next prefetch starts it again). */
export function stopLand(): void {
  void worker?.terminate();
  worker = null;
  asked.clear();
}

/** The Kart Park's layout to race (docs/plan/47-the-track-changer.md): the park's land made again
 *  here and in the worker. True if it changed. */
export function landLayout(layout: string, reverse: boolean): boolean {
  if (!setParkLayout(layout, reverse)) return false;
  worker?.postMessage({ layout: [kartLayoutNow().key, reverse], v: layoutVersion });
  return true;
}

const listeners = new Set<(chunks: [number, number][]) => void>();
/** Told the chunks god mode's edits changed (the physics world makes them again). */
export function onLandChanged(f: (chunks: [number, number][]) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
/** God mode's edits laid on the Grounds (docs/plan/53-the-god-mode.md): here, in the worker, and
 *  whoever keeps what's made of them told the chunks that changed. */
export function landEdits(edits: GroundsEdits): [number, number][] {
  const was = editsNow();
  const dirty = applyEdits(edits);
  worker?.postMessage({ edits, v: layoutVersion });
  for (const f of listeners) f(dirty);
  for (const f of laidListeners) f(was, edits);
  return dirty;
}
/** (plan 148) The trees cut laid (features/builder.ts): here, in the worker, and whoever keeps what's made of the
 *  Grounds told the chunks that changed (the physics world's trunks). */
export function landCuts(cuts: Record<string, TreeCut>): [number, number][] {
  const dirty = setCutTrees(cuts);
  if (!dirty.length) return dirty;
  worker?.postMessage({ cuts, v: layoutVersion });
  for (const f of listeners) f(dirty);
  return dirty;
}
const laidListeners = new Set<(was: GroundsEdits, now: GroundsEdits) => void>();
/** Told the edits laid, the ones before and the ones now (plan 102: the town's vehicles, reconciled to them). */
export function onEditsLaid(f: (was: GroundsEdits, now: GroundsEdits) => void): () => void {
  laidListeners.add(f);
  return () => laidListeners.delete(f);
}

// the worker's own heap (its isolate isn't in process.memoryUsage().heapUsed): read now and then, the last one said
// (metrics: docs/plan/89-the-weight.md phase 8)
let heapSeen = 0;
let heapAsked = 0;
export function landWorkerHeap(): number {
  const now = Date.now();
  if (worker && now - heapAsked > 5000) {
    heapAsked = now;
    // (Node 24's; its types here are older)
    const w = worker as Worker & { getHeapStatistics(): Promise<{ used_heap_size: number }> };
    void w
      .getHeapStatistics()
      .then((h) => {
        heapSeen = h.used_heap_size;
      })
      .catch(() => {});
  }
  return worker ? heapSeen : 0;
}
