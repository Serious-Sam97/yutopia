// Each GLB checked against its kind's budget as it loads (plan 161 phase 9): three's GLTFLoader wrapped once, while
// the frame stats are shown (perf-overlay.ts) — every file loaded from then on whose numbers are over its kind's
// (budgets.ts ASSET_BUDGETS) is kept, and the overlay says how many and the worst, in red. The build checks every
// file in public/ (tools/asset-budgets.mts); this is what the game actually loads, where.
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { assetBreaks, assetKind, glbStats } from "./budgets";

export interface AssetOver {
  url: string;
  breaks: string[];
}

const over = new Map<string, AssetOver>();
let checked = 0;
let on = false;

/** The files loaded over their budgets since the watch began, and how many were checked. */
export function assetsOver(): { checked: number; over: AssetOver[] } {
  return { checked, over: [...over.values()] };
}

/** (the loader's parse: the JSON's numbers, the binary's size from its buffer) */
type Parsed = {
  parser?: {
    json?: Parameters<typeof glbStats>[0] & {
      buffers?: { byteLength: number; extensions?: { EXT_meshopt_compression?: { fallback?: boolean } } }[];
    };
  };
};

/** Starts the watch (once). */
export function watchAssets() {
  if (on) return;
  on = true;
  const load = GLTFLoader.prototype.load;
  GLTFLoader.prototype.load = function (url, onLoad, onProgress, onError) {
    return load.call(
      this,
      url,
      (gltf) => {
        try {
          const kind = assetKind(url);
          const json = (gltf as unknown as Parsed).parser?.json;
          if (kind && json) {
            checked++;
            // (the binary chunk: a meshopt file's fallback buffer is the decoded size, not the file's)
            const bytes = (json.buffers ?? [])
              .filter((b) => !b.extensions?.EXT_meshopt_compression?.fallback)
              .reduce((a, b) => a + b.byteLength, 0);
            const breaks = assetBreaks(glbStats(json, bytes), kind);
            if (breaks.length) over.set(url, { url, breaks });
          }
        } catch {}
        onLoad(gltf);
      },
      onProgress,
      onError,
    );
  };
}
