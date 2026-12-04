import type { JoltModule } from "@yutopia/shared/physics";
import type { SkinnedMesh } from "three";
import type { PersonModel } from "@/world/chars";
import { lifeMod } from "@/world/chars/life";
import { LiveCloth } from "./cloth-live";

// Plan 135 in the world: everyone's clothes live on Jolt (docs/plan/135-live-cloth.md) — everyone within the view
// distance (the settings' one distance: the user's fork), every garment that has its cloth (sew.py `live`). Each
// person's outermost top or coat its own `LiveCloth`, made one a frame as they come in, let go as they leave or change
// what they wear — all in one Jolt system of the hub's (a system each kept a 10 MB scratch: 11 MB a person), each
// person in their own frame at their own place in it, 25 m apart, never meeting. The steps share a budget a frame:
// mine every frame, everyone else's in turn — one not stepped this frame is asleep in the system and keeps its cloth's
// last motion on its skinning (displacement mode), so they swing at a lower rate and nothing breaks.

/** the steps' budget a frame (ms) — past it, the rest wait their turn */
export const CLOTH_BUDGET = 3;
/** (plan 161) someone's cloth made within this of the camera (m) and kept till they're past CLOTH_KEEP — its sway
 *  can't be told from the skinned garment much past that (F1); and one that's left kept asleep CLOTH_ASLEEP s before
 *  it's let go: someone walking to and fro across the line was a cloth made each time (the freezes' biggest part) */
export const CLOTH_MAKE = 10;
export const CLOTH_KEEP = 14;
export const CLOTH_ASLEEP = 20;

/** One near: their model and how far from the camera (m). */
export interface ClothNear {
  id: string;
  model: PersonModel;
  d: number;
}

interface One {
  /** whose (their id) */
  id: string;
  /** its place in the system */
  slot: number;
  /** its cloth's own iterations */
  iter: number;
  src: SkinnedMesh;
  cloth: LiveCloth | null;
  /** seconds since its last step */
  owed: number;
  /** (plan 161) seconds since they were last near (asleep meanwhile; let go past CLOTH_ASLEEP) */
  away: number;
}

export class ClothHub {
  private readonly ones = new Map<string, One>();
  /** garments with no cloth (no file, or it failed) — not asked again */
  private readonly none = new WeakSet<SkinnedMesh>();
  private making = false;
  private turn = 0;
  private readonly jolt: ReturnType<typeof LiveCloth.system>;
  private readonly free: number[] = [];
  private slots = 0;
  /** what one of someone else's costs a frame (ms, averaged): how many the budget takes */
  private each = 1.5;
  private credit = 0;
  /** what my cloth's share of the step costs (ms, averaged) */
  private stepMine = 1;
  private dead = false;
  /** (the bench's read) the last frame's steps' cost (ms) and how many were stepped of how many */
  ms = 0;
  stepped = 0;
  stepMs = 0;

  constructor(private readonly J: JoltModule) {
    // (a person: their cloth and ~20 capsules)
    this.jolt = LiveCloth.system(J, 4096);
  }

  private slot(): number {
    return this.free.pop() ?? this.slots++;
  }

  /** Once a frame, after everyone's posed: who has live cloth (within `reach`), their steps within the budget. */
  update(near: ClothNear[], dt: number, reach: number, me?: string, budget = CLOTH_BUDGET): void {
    const keepR = Math.min(reach, CLOTH_KEEP);
    const makeR = Math.min(reach, CLOTH_MAKE);
    const by = near.filter((n) => n.d < keepR || n.id === me).sort((a, b) => a.d - b.d);
    const makeOk = new Set(by.filter((n) => n.d < makeR || n.id === me).map((n) => n.id));
    // (each person's live garments — their outermost top or coat, and a skirt — keyed by whose and which)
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
      if (k || o.away > CLOTH_ASLEEP) {
        o.cloth?.dispose();
        this.free.push(o.slot);
        this.ones.delete(key);
      }
    }
    // (one new a frame — its file fetched once, its Jolt body built — the nearest first)
    if (!this.making)
      for (const key of order) {
        const k = keep.get(key);
        if (!k || this.ones.has(key) || this.none.has(k.src) || !makeOk.has(k.id)) continue;
        this.make(key, k.id, k.model, k.src);
        break;
      }
    // (the steps: mine every frame; everyone else's in turn, from where the last frame's budget ran out, as many as
    // the budget takes at what one has been costing — the rest asleep in the system this frame)
    const live = order.map((key) => this.ones.get(key)).filter((o): o is One & { cloth: LiveCloth } => !!o?.cloth);
    for (const o of live) o.owed = Math.min(o.owed + dt, 0.25);
    const t0 = performance.now();
    const go: (One & { cloth: LiveCloth })[] = [];
    const mineAll = live.filter((o) => o.id === me && o.src.visible);
    go.push(...mineAll);
    const rest = live.filter((o) => o.id !== me && o.src.visible);
    // (what's left of the budget after mine, as credit: a step of someone else's when it's saved up for one — on
    // average within the budget, the others in turn)
    const mineMs = mineAll.reduce((a, o) => a + o.cloth.ms, 0) + (mineAll.length ? this.stepMine : 0);
    const left = budget - Math.min(budget, mineMs);
    this.credit = rest.length ? Math.min(this.credit + Math.max(0.15, left) / this.each, 4) : 0;
    const take = Math.min(rest.length, Math.floor(this.credit));
    this.credit -= take;
    for (let i = 0; i < take; i++) go.push(rest[(this.turn + i) % rest.length]);
    if (rest.length) this.turn = (this.turn + take) % rest.length;
    const on = new Set(go);
    for (const o of live) o.cloth.setActive(on.has(o));
    for (const [, o] of this.ones)
      if (o.cloth && !live.includes(o as One & { cloth: LiveCloth })) o.cloth.setActive(false);
    // (one step for the time there's been, at most a 30th — mine with all its iterations, anyone else's a third)
    const h = Number((globalThis as { __clothH?: number }).__clothH ?? 0) || Math.min(Math.max(dt, 1 / 120), 1 / 30);
    for (const o of go) {
      o.cloth.iterations(o.id === me ? 99 : Math.max(4, o.iter / 3));
      o.cloth.prepare(h);
    }
    const ts = performance.now();
    if (go.length) this.jolt.Step(h, 1);
    this.stepMs = performance.now() - ts;
    for (const o of go) {
      o.cloth.finish();
      o.owed = 0;
    }
    const k = go.length;
    const others = k - mineAll.length;
    const spent = performance.now() - t0;
    if (others > 0) {
      this.each = this.each * 0.8 + (Math.max(0.3, spent - (mineAll.length ? mineMs : 0)) / others) * 0.2;
    } else if (mineAll.length) this.stepMine = this.stepMine * 0.8 + Math.max(0.2, this.stepMs) * 0.2;
    this.ms = performance.now() - t0;
    this.stepped = k;
  }

  private make(key: string, id: string, model: PersonModel, src: SkinnedMesh): void {
    const M = lifeMod();
    const body = bodyOf(model);
    if (!M || !body) return;
    const who = M.lifeGender(model.avatar, model.seed);
    const url = `/life/wear-${who}-bs/${src.name.replace(/^.*wear-/, "")}.cloth.json`;
    this.making = true;
    void LiveCloth.file(url)
      .then(async (f) => {
        if (!f) {
          this.none.add(src);
          return;
        }
        // (still theirs, still worn: else nothing)
        if (!liveWorn(model).includes(src)) return;
        const had = this.ones.get(key);
        if (had) {
          had.cloth?.dispose();
          this.free.push(had.slot);
        }
        const slot = this.slot();
        if (this.dead) return;
        const cloth = await LiveCloth.make(this.J, src, url, body, { jolt: this.jolt, at: 1000 + slot * 25 });
        if (this.dead) {
          cloth.dispose();
          return;
        }
        this.ones.set(key, { id, slot, iter: cloth.iter, src, cloth, owed: 0, away: 0 });
      })
      .catch(() => this.none.add(src))
      .finally(() => {
        this.making = false;
      });
  }

  get size(): number {
    return this.ones.size;
  }

  /** (the bench's read) Jolt's heap (MB) — every cloth's system lives in it */
  get heapMb(): number {
    return ((this.J as unknown as { HEAP8?: Int8Array }).HEAP8?.length ?? 0) / 1048576;
  }

  dispose(): void {
    for (const o of this.ones.values()) o.cloth?.dispose();
    this.ones.clear();
    this.dead = true;
    this.J.destroy(this.jolt);
  }
}

/** a person's live garments, shown: their outermost top or coat (a coat over a top), and a skirt (plan 135, every
 *  garment that hangs — 2026-11-29) — far off, their coarse far figure is drawn and the garments hidden: none */
export function liveWorn(model: PersonModel): SkinnedMesh[] {
  let src: SkinnedMesh | null = null;
  let skirt: SkinnedMesh | null = null;
  model.root.traverseVisible((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    if (/wear-bottom-(skirt|pleated|longskirt)$/.test(m.name)) skirt = m;
    if (!/wear-(top|outer)-[a-z]+$/.test(m.name)) return;
    if (!src || (/wear-outer-/.test(m.name) && !/wear-outer-/.test((src as SkinnedMesh).name))) src = m;
  });
  const out: SkinnedMesh[] = [];
  if (src) out.push(src);
  if (skirt) out.push(skirt);
  return out;
}

export function bodyOf(model: PersonModel): SkinnedMesh | null {
  let body: SkinnedMesh | null = null;
  model.root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh && /-body$/.test(o.name)) body = o as SkinnedMesh;
  });
  return body;
}
