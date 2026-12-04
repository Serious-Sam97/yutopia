// Jolt (jolt-physics, pinned at 1.1.1 with the bench's hashes: tools/physics-bench), loaded once
// per process — the server's at start, the browser's with the 3D view, never the page
// (docs/plan/50-the-volume.md, guardrail 5).
// In a browser (a page or a worker: plan 161 phase 8) the wasm is its own file (packages/jolt/split.mjs, served
// from /decoders/jolt/ with the build's hash): streamed and compiled as it downloads, and the compiled code kept by
// the browser — the single-file build was 5.3 MB of script parsed and decoded on the page and again in the cloth
// worker. Under Node (the server, tests) the single file, as before.
import type Jolt from "jolt-physics";

export type JoltModule = typeof Jolt;

/** The wasm's URL in a browser, with its folder's version when the client's build gave one (next.config.ts
 *  NEXT_PUBLIC_ASSET_V — read here as lib/asset.ts does; a worker made from a blob has the page's origin). */
export function joltWasmUrl(): string | null {
  const g = globalThis as { document?: unknown; importScripts?: unknown; location?: { origin?: string } };
  if (!g.document && typeof g.importScripts !== "function") return null;
  if (typeof process !== "undefined" && process.versions?.node) return null;
  let v = "";
  try {
    v = (JSON.parse(process.env.NEXT_PUBLIC_ASSET_V || "{}") as Record<string, string>)["/decoders/jolt"] ?? "";
  } catch {}
  const path = `${v ? `/a/${v}` : ""}/decoders/jolt/jolt.wasm`;
  const origin = g.location?.origin;
  return origin && origin !== "null" ? `${origin}${path}` : path;
}

type Instantiate = (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance) => void) => void;

let loading: Promise<JoltModule> | null = null;
export function loadJolt(): Promise<JoltModule> {
  const url = joltWasmUrl();
  if (!url) {
    loading ??= import("jolt-physics/wasm-compat").then((m) => m.default());
    return loading;
  }
  loading ??= new Promise<JoltModule>((resolve, reject) => {
    const instantiateWasm: Instantiate = (imports, done) => {
      void (async () => {
        const r = await fetch(url);
        if (!r.ok) throw new Error(`jolt: ${url} ${r.status}`);
        // (streamed when the server says it's wasm; a proxy that doesn't: the bytes, then compiled)
        const { instance } =
          typeof WebAssembly.instantiateStreaming === "function" &&
          r.headers.get("content-type")?.startsWith("application/wasm")
            ? await WebAssembly.instantiateStreaming(r, imports)
            : await WebAssembly.instantiate(await r.arrayBuffer(), imports);
        done(instance);
      })().catch(reject);
      return {};
    };
    import("jolt-physics/wasm-split")
      .then((m) =>
        (m.default as unknown as (o: { instantiateWasm: Instantiate }) => Promise<JoltModule>)({ instantiateWasm }),
      )
      .then(resolve, reject);
  }).catch((e) => {
    // (tried again by the next caller)
    loading = null;
    throw e;
  });
  return loading;
}
