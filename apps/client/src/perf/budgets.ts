// The frame budget (docs/plan/161-the-frame-budget.md): what a frame may cost, as numbers, and the check that says
// which broke. The bench (e2e/frame-budget.mts) measures; this decides. Every later plan runs the bench near what it
// touches — a number over its budget is a fault, like a failing test, not a note.
//
// Three settings, each on a prod build, the window 1440×900 at 2× (a Retina laptop):
//   high       High on this M4 Pro, capped at 60 like a player (F2: locked at 60)
//   m1         Low with the CPU slowed 2.5× — a friend's M1 (plan 90's proxy), capped at 60
//   medium120  Medium on this M4 Pro, capped at 120 (F2 b: ProMotion)
// Places: the car park (lot), the lawn, the woods, Main Street (town), 20 people round me (crowd), the long road at
// 120 km/h (drive). Plus: idle (no input 10 s) and the load.

export type Setting = "high" | "m1" | "medium120";

export const SETTINGS: Record<Setting, { quality: string; cpu: number; cap: number; label: string }> = {
  high: { quality: "high", cpu: 1, cap: 60, label: "High 2× · M4 Pro · cap 60" },
  m1: { quality: "low", cpu: 2.5, cap: 60, label: "Low 2× · CPU 2.5× (an M1) · cap 60" },
  medium120: { quality: "medium", cpu: 1, cap: 120, label: "Medium 2× · M4 Pro · cap 120" },
};

/** One window of play measured (a place, still or walking). */
export interface Measure {
  /** drawn frames a second */
  fps: number;
  /** the controller's frame on the main thread, median and p95 (ms) */
  mainMs: number;
  mainP95: number;
  /** the GPU process's busy time a drawn frame (ms; from the browser's trace) */
  gpuMs: number;
  /** frames that came more than 50 ms after the one before */
  over50: number;
  /** draw calls in one whole frame, every pass */
  draws: number;
  /** objects in the scene (what the matrix walk and the cull go over) */
  objects: number;
  /** shader programs the renderer holds, and how many were made during the window */
  programs: number;
  newPrograms: number;
  /** JS heap (MB) */
  heapMB: number;
}

export type Budget = { [K in keyof Measure]?: { max?: number; min?: number } };

// (the plan's targets, 2026-12-03 — the bench before phase 1 is far over every one of them: that's the point)
const COMMON: Budget = {
  over50: { max: 0 },
  draws: { max: 600 },
  objects: { max: 5000 },
  programs: { max: 250 },
  newPrograms: { max: 0 },
  heapMB: { max: 800 },
};

export const BUDGETS: Record<Setting, Budget> = {
  // 60 locked: ≥ 58 drawn a second over the window; main ≤ 8 ms, the GPU ≤ 12 ms a frame
  high: { ...COMMON, fps: { min: 58 }, mainMs: { max: 8 }, mainP95: { max: 12 }, gpuMs: { max: 12 } },
  // the CPU slowed 2.5×: its main thread's 16 ms is ~6.5 on this Mac; the GPU isn't slowed — Low's is small anyway
  m1: { ...COMMON, fps: { min: 58 }, mainMs: { max: 16 }, mainP95: { max: 20 }, gpuMs: { max: 10 } },
  // 120: ≥ 115 a second; main ≤ 7, the GPU ≤ 7
  medium120: { ...COMMON, fps: { min: 115 }, mainMs: { max: 7 }, mainP95: { max: 8.3 }, gpuMs: { max: 7 } },
};

/** Idle: no input for 10 s — the game drops to its idle cap and the GPU rests. */
export const IDLE = { fpsMax: 31, gpuBusyMax: 30 };
/** The load: the world ready (ms) on this machine's own network; the cold load at 20 Mbps is phase 8's. */
export const LOAD = { readyMs: 15_000 };

export interface Break {
  key: keyof Measure;
  got: number;
  limit: number;
  /** "over" a max, "under" a min */
  way: "over" | "under";
}

/** What of `m` breaks `b`. */
export function check(m: Partial<Measure>, b: Budget): Break[] {
  const out: Break[] = [];
  for (const k of Object.keys(b) as (keyof Measure)[]) {
    const lim = b[k];
    const got = m[k];
    if (!lim || got === undefined || !Number.isFinite(got)) continue;
    if (lim.max !== undefined && got > lim.max) out.push({ key: k, got, limit: lim.max, way: "over" });
    if (lim.min !== undefined && got < lim.min) out.push({ key: k, got, limit: lim.min, way: "under" });
  }
  return out;
}

/** A break as words: `draws 1450 > 600`. */
export const said = (x: Break) => `${x.key} ${+x.got.toFixed(2)} ${x.way === "over" ? ">" : "<"} ${x.limit}`;

// ── Assets (plan 161 phase 9) ───────────────────────────────────────────────────────────────────────────────────────
// What one file of each kind may hold — the numbers F7 a set for the Blender pass (shoes ≤ 4k triangles, a car ≤ 8
// materials, a person's LOD1 ~30k) and the rest from what the kind is drawn as. Checked over every GLB under public/
// (`node --experimental-strip-types tools/asset-budgets.mts`, run by the client's build: a table, a warning; `--strict`
// fails) and as each one loads in dev or with the frame stats on (perf/asset-watch.ts: a red line in the overlay).
// A kind's numbers change only with the plan that changes what the kind is.

/** One GLB's numbers. */
export interface AssetStats {
  /** triangles over all its meshes (LOD0) */
  tris: number;
  /** materials */
  mats: number;
  /** the most morph targets any of its meshes has */
  morphs: number;
  /** its meshes' primitives — draws, if nothing merges them */
  prims: number;
  /** the file (MB) */
  mb: number;
  /** (plan 162 phase 5) the triangles of its far index (`extras.lod1`, drawn past ~7 m), if it has one — checked
   *  against its kind's `-lod1` number */
  lod1?: number;
}
export type AssetBudget = Partial<Record<keyof AssetStats, number>>;

// (plan 162 phase 0: by level — a car's, a bike's near/mid/far, a gun's view model and others' -lod1, a wearable's
// -lod1 past ~7 m; one entry a line, `name: { … }`: tools/art/bikes/check_glb.py reads its own from here)
export const ASSET_BUDGETS = {
  /** a body (life/person-*.glb): every face shape and expression on it */
  body: { tris: 40_000, mats: 8, morphs: 80, prims: 12, mb: 4 },
  garment: { tris: 12_000, mats: 4, morphs: 40, prims: 4, mb: 1.5 },
  /** a bag, a belt, a walkman, glasses (extras.py): a garment's numbers — plan 162 phase 2's, deferred */
  extra: { tris: 12_000, mats: 4, morphs: 40, prims: 4, mb: 1.5 },
  hair: { tris: 40_000, mats: 2, morphs: 12, prims: 2, mb: 8 },
  beard: { tris: 12_000, mats: 2, morphs: 45, prims: 2, mb: 5.5 },
  hat: { tris: 6_000, mats: 3, morphs: 40, prims: 3, mb: 1 },
  /** F7 a: ≤ 4k */
  shoes: { tris: 4_000, mats: 4, morphs: 4, prims: 4, mb: 0.5 },
  /** plan 162 F4 a: a wearable's -lod1, drawn past ~7 m — ~40% of its own */
  // (phase 5, measured: the far index is held within 3 mm of the surface — glb-lod.mts LOD1_ERR — and the puffers'
  // quilting stops it at 5.6k, the lace-up shoes' at 2.15k; the numbers raised to them, not the cap loosened)
  "garment-lod1": { tris: 5_600, mats: 4, morphs: 40, prims: 4, mb: 0.8 },
  "hair-lod1": { tris: 16_000, mats: 2, morphs: 12, prims: 2, mb: 4 },
  "beard-lod1": { tris: 4_800, mats: 2, morphs: 45, prims: 2, mb: 2.5 },
  "hat-lod1": { tris: 2_400, mats: 3, morphs: 40, prims: 3, mb: 0.5 },
  "shoes-lod1": { tris: 2_200, mats: 4, morphs: 4, prims: 4, mb: 0.25 },
  /** the near car, drawn within ~12 m or mine — F6 a: ≤ 60k; F5 b: ≤ 16 materials (the collider not counted) */
  car: { tris: 60_000, mats: 16, morphs: 6, prims: 60, mb: 1.5 },
  /** F5 b: the mid ≤ 8 materials. Its primitives are its materials over its parts — 18 a car (doors, bonnet, boot,
   *  bumper, mirrors, the wheels' spin and steer) kept for the shots that hang or throw them off a parked car —: ≤ 50
   *  (plan 162 phase 6, 23–48); a parked one is merged by material where it stands (bakeStill), drawn in ≤ 8 */
  "car-mid": { tris: 20_000, mats: 8, morphs: 6, prims: 50, mb: 0.5 },
  /** F5 b: the far one material (the far fleet draws it instanced) */
  "car-far": { tris: 4_000, mats: 1, prims: 4, mb: 0.1 },
  bike: { tris: 20_000, mats: 8, prims: 30, mb: 0.8 },
  "bike-mid": { tris: 8_000, mats: 8, prims: 30, mb: 0.25 },
  "bike-far": { tris: 600, mats: 5, prims: 5, mb: 0.05 },
  animal: { tris: 12_000, mats: 2, prims: 2, mb: 1 },
  /** F7 a: the gun's own file is the view model — under its own 30k; what others see is its -lod1 */
  gun: { tris: 30_000, mats: 8, prims: 16, mb: 0.5 },
  "gun-lod1": { tris: 15_000, mats: 8, prims: 16, mb: 0.3 },
  /** a file of many things (a kit: furniture, buildings, props, parks) — each thing's own budget is its plan's */
  kit: { mats: 24, mb: 4 },
} satisfies Record<string, AssetBudget>;
export type AssetKind = keyof typeof ASSET_BUDGETS;

/** Kinds still over that a plan has left for later — `tools/asset-budgets.mts --strict` lists them but doesn't fail
 *  on them. Plan 162 (2026-12-04): its phases 2 (hats, beards), 4 (hair), 7 (near cars), 8 (bikes) and 9 (guns)
 *  deferred (extras with 2); garments in since its phase 3, the mid and far cars since its phase 6. A phase that brings a kind in takes
 *  it off. */
export const KNOWN_OVER = new Set<AssetKind>([
  "hat",
  "beard",
  "hair",
  "car",
  "bike",
  "bike-mid",
  "bike-far",
  "gun",
  "extra",
]);

/** The kind a GLB is, by where it is (a path under public/, or its URL with or without `/a/<version>`); null: none
 *  of these (a dev page's mock, an old look's). */
export function assetKind(path: string): AssetKind | null {
  const p = path.replace(/^.*?\/life\//, "life/").replace(/\?.*$/, "");
  if (!p.startsWith("life/") || !p.endsWith(".glb")) return null;
  const [, dir, ...rest] = p.split("/");
  const name = rest.join("/");
  if (rest.length === 0) return /^person-.*-bs\.glb$/.test(dir) ? "body" : null;
  // (the level by the name: -lod1, -mid, -far — a kind with no such level is its own)
  const lv = /-lod1\.glb$/.test(name)
    ? "-lod1"
    : /-mid\.glb$/.test(name)
      ? "-mid"
      : /-far\.glb$/.test(name)
        ? "-far"
        : "";
  const at = (k: string): AssetKind => (k + lv in ASSET_BUDGETS ? k + lv : k) as AssetKind;
  if (/^wear-(man|woman)-bs$/.test(dir)) {
    if (name.startsWith("hair")) return at("hair");
    if (name.startsWith("beard")) return at("beard");
    if (name.startsWith("hat")) return at("hat");
    if (name.startsWith("shoes")) return at("shoes");
    if (name.startsWith("extra-") || name.startsWith("eyewear-")) return at("extra");
    return at("garment");
  }
  if (dir === "cars") return at("car");
  if (dir === "bikes") return at("bike");
  if (dir === "animals" || dir === "creatures") return "animal";
  if (dir === "guns") return at("gun");
  if (["furn", "buildings", "house", "strike", "skate", "skate-parks", "clues", "tools"].includes(dir)) return "kit";
  return null;
}

/** What of `s` is over its kind's budget: `tris 23092 > 4000`. */
export function assetBreaks(s: AssetStats, kind: AssetKind): string[] {
  const b: AssetBudget = ASSET_BUDGETS[kind];
  const out: string[] = [];
  for (const k of Object.keys(b) as (keyof AssetStats)[]) {
    const lim = b[k];
    const v = s[k];
    if (lim !== undefined && v !== undefined && v > lim) out.push(`${k} ${+v.toFixed(2)} > ${lim}`);
  }
  const far = (ASSET_BUDGETS[`${kind}-lod1` as AssetKind] as AssetBudget | undefined)?.tris;
  if (s.lod1 !== undefined && far !== undefined && s.lod1 > far) out.push(`lod1 ${s.lod1} > ${far}`);
  return out;
}

/** A GLB's numbers from its JSON (the binary chunk not read: counts are in the accessors). A car's collider
 *  (a mesh named collider…, never drawn) isn't counted. */
export function glbStats(
  json: {
    meshes?: {
      name?: string;
      primitives: {
        indices?: number;
        attributes: Record<string, number>;
        targets?: unknown[];
        extras?: { lod1?: number };
      }[];
    }[];
    accessors?: { count: number }[];
    materials?: unknown[];
  },
  bytes: number,
): AssetStats {
  let tris = 0;
  let morphs = 0;
  let prims = 0;
  let lod1: number | undefined;
  const acc = json.accessors ?? [];
  for (const m of json.meshes ?? []) {
    if (/^collider/.test(m.name ?? "")) continue;
    for (const p of m.primitives) {
      prims++;
      const n = p.indices !== undefined ? acc[p.indices]?.count : acc[p.attributes.POSITION]?.count;
      tris += Math.floor((n ?? 0) / 3);
      morphs = Math.max(morphs, p.targets?.length ?? 0);
      // (a primitive with no far index drawn whole past 7 m too)
      const f = p.extras?.lod1;
      lod1 = (lod1 ?? 0) + Math.floor(((f !== undefined ? acc[f]?.count : n) ?? 0) / 3);
    }
  }
  const any = (json.meshes ?? []).some((m) => m.primitives.some((p) => p.extras?.lod1 !== undefined));
  return {
    tris,
    mats: json.materials?.length ?? 0,
    morphs,
    prims,
    mb: bytes / 1048576,
    ...(any ? { lod1 } : {}),
  };
}
