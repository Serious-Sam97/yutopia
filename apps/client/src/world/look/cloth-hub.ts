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

/** One near: their model and how far from the camera (m). */
export interface ClothNear {
  id: string;
  model: PersonModel;
  d: number;
}

interface One {
  id: string;
  /** its place in the system */
  slot: number;
  /** its cloth's own iterations */
  iter: number;
  src: SkinnedMesh;
  cloth: LiveCloth | null;
  /** seconds since its last step */
  owed: number;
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
    const by = near.filter((n) => n.d < reach).sort((a, b) => a.d - b.d);
    const keep = new Map<string, { model: PersonModel; src: SkinnedMesh | null }>();
    for (const n of by) keep.set(n.id, { model: n.model, src: outermost(n.model) });
    // (gone, or wearing something else now: let go)
    for (const [id, o] of this.ones) {
      const k = keep.get(id);
      if (!k || k.src !== o.src) {
        o.cloth?.dispose();
        this.free.push(o.slot);
        this.ones.delete(id);
      }
    }
    // (one new a frame — its file fetched once, its Jolt body built — the nearest first)
    if (!this.making)
      for (const n of by) {
        const src = keep.get(n.id)?.src;
        if (!src || this.ones.has(n.id) || this.none.has(src)) continue;
        this.make(n.id, n.model, src);
        break;
      }
    // (the steps: mine every frame; everyone else's in turn, from where the last frame's budget ran out, as many as
    // the budget takes at what one has been costing — the rest asleep in the system this frame)
    const live = by.map((n) => this.ones.get(n.id)).filter((o): o is One & { cloth: LiveCloth } => !!o?.cloth);
    for (const o of live) o.owed = Math.min(o.owed + dt, 0.25);
    const t0 = performance.now();
    const go: (One & { cloth: LiveCloth })[] = [];
    const mine = live.find((o) => o.id === me);
    if (mine?.src.visible) go.push(mine);
    const rest = live.filter((o) => o !== mine && o.src.visible);
    // (what's left of the budget after mine, as credit: a step of someone else's when it's saved up for one — on
    // average within the budget, the others in turn)
    const left = budget - (mine?.src.visible ? Math.min(budget, mine.cloth.ms + this.stepMine) : 0);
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
      o.cloth.iterations(o === mine ? 99 : Math.max(4, o.iter / 3));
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
    const others = k - (mine && on.has(mine) ? 1 : 0);
    const spent = performance.now() - t0;
    if (others > 0) {
      const minePart = mine && on.has(mine) ? mine.cloth.ms + this.stepMine : 0;
      this.each = this.each * 0.8 + (Math.max(0.3, spent - minePart) / others) * 0.2;
    } else if (mine && on.has(mine)) this.stepMine = this.stepMine * 0.8 + Math.max(0.2, this.stepMs) * 0.2;
    this.ms = performance.now() - t0;
    this.stepped = k;
  }

  private make(id: string, model: PersonModel, src: SkinnedMesh): void {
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
        if (outermost(model) !== src) return;
        const had = this.ones.get(id);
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
        this.ones.set(id, { id, slot, iter: cloth.iter, src, cloth, owed: 0 });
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

/** a person's outermost top or coat (a coat over a top), shown — far off, their coarse far figure is drawn and
 *  the garments hidden: none */
function outermost(model: PersonModel): SkinnedMesh | null {
  let src: SkinnedMesh | null = null;
  model.root.traverseVisible((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh || !/wear-(top|outer)-[a-z]+$/.test(m.name)) return;
    if (!src || (/wear-outer-/.test(m.name) && !/wear-outer-/.test(src.name))) src = m;
  });
  return src;
}

function bodyOf(model: PersonModel): SkinnedMesh | null {
  let body: SkinnedMesh | null = null;
  model.root.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh && /-body$/.test(o.name)) body = o as SkinnedMesh;
  });
  return body;
}
