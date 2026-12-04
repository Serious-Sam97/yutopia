// Memory by kind (plan 161 phase 8): the bytes the page holds for what it draws — geometry (every attribute, index
// and morph array) and texture data kept on the CPU — counted by who owns it, each array once. A heap snapshot of
// town on High (2026-12-04): 1.1 GB of the 1.3 GB heap was array buffers, the outdoors 295 MB, the storeys 218,
// garment templates 227 (morphs 123), cars ~90, the scene's own 90. Shown in the frame stats with each kind's budget
// (MEMORY_BUDGET_MB): a kind over it is marked, as a frame stage over its time would be.

/** The kinds counted, and what each may hold (MB): 650 together — the heap's 800 (budgets.ts) less the JS objects
 *  (~130) and Jolt's (16). Over on Main Street today: the outdoors, the storeys and the garment files. */
export const MEMORY_BUDGET_MB = {
  outdoors: 200,
  storeys: 120,
  people: 60,
  templates: 150,
  cars: 60,
  other: 60,
} as const;
export type MemoryKind = keyof typeof MEMORY_BUDGET_MB;

interface Arr {
  byteLength: number;
}
interface Attr {
  array?: Arr;
  data?: { array?: Arr };
}
interface Geo {
  attributes: Record<string, Attr>;
  index?: Attr | null;
  morphAttributes?: Record<string, Attr[]>;
}
interface Tex {
  isTexture: true;
  image?: { data?: Arr } | null;
  mipmaps?: ({ data?: Arr } | null)[] | null;
}
export interface Obj {
  geometry?: Geo;
  material?: unknown;
  children: Obj[];
}

/** Counts each array once, the first owner to reach it keeping it. */
export class MemoryCount {
  readonly bytes: Partial<Record<MemoryKind, number>> = {};
  private readonly seen = new Set<Arr>();

  private add(kind: MemoryKind, a: Arr | undefined | null) {
    if (!a || this.seen.has(a)) return;
    this.seen.add(a);
    this.bytes[kind] = (this.bytes[kind] ?? 0) + a.byteLength;
  }

  geometry(kind: MemoryKind, g: Geo | undefined) {
    if (!g) return;
    const attr = (x: Attr | null | undefined) => this.add(kind, x?.array ?? x?.data?.array);
    for (const a of Object.values(g.attributes)) attr(a);
    attr(g.index);
    for (const list of Object.values(g.morphAttributes ?? {})) for (const a of list) attr(a);
  }

  material(kind: MemoryKind, m: unknown) {
    if (!m || typeof m !== "object") return;
    for (const v of Object.values(m as Record<string, unknown>)) {
      const t = v as Tex | null;
      if (!t || typeof t !== "object" || t.isTexture !== true) continue;
      this.add(kind, t.image?.data);
      for (const mm of t.mipmaps ?? []) this.add(kind, mm?.data);
    }
  }

  /** `root` and everything under it, as `kind` (what an earlier root counted stays that one's). */
  tree(kind: MemoryKind, root: Obj | null | undefined) {
    if (!root) return;
    const stack: Obj[] = [root];
    while (stack.length) {
      const o = stack.pop() as Obj;
      this.geometry(kind, o.geometry);
      if (Array.isArray(o.material)) for (const m of o.material) this.material(kind, m);
      else this.material(kind, o.material);
      for (const c of o.children) stack.push(c);
    }
  }

  /** "kind MB/budget" for the overlay, the ones over their budget marked. */
  line(): string {
    return (Object.keys(MEMORY_BUDGET_MB) as MemoryKind[])
      .map((k) => {
        const mb = Math.round((this.bytes[k] ?? 0) / 1048576);
        return `${k} ${mb}${mb > MEMORY_BUDGET_MB[k] ? "!" : ""}`;
      })
      .join("  ");
  }
}
