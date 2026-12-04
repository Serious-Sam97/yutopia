// The asset budgets (docs/plan/161-the-frame-budget.md, phase 9): every GLB under apps/client/public against its
// kind's numbers (apps/client/src/perf/budgets.ts ASSET_BUDGETS) — a table of the ones over, by kind. A warning in
// the client's build; `--strict` fails (exit 1) when any is over, for a plan whose assets must be in — but for the
// kinds a plan left for later (KNOWN_OVER), listed as such.
//   node --experimental-strip-types tools/asset-budgets.mts [--strict] [--all | --brief] [path filter]
//   (--brief: a line a kind — the build's)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { type AssetKind, assetBreaks, assetKind, glbStats, KNOWN_OVER } from "../apps/client/src/perf/budgets.ts";

const pub = new URL("../apps/client/public/", import.meta.url).pathname;
const args = process.argv.slice(2);
const strict = args.includes("--strict");
const all = args.includes("--all");
const brief = args.includes("--brief");
const filter = args.find((a) => !a.startsWith("--")) ?? "";

function* glbs(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* glbs(p);
    else if (e.name.endsWith(".glb")) yield p;
  }
}

/** The JSON chunk of a GLB. */
function glbJson(buf: Buffer) {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a glb");
  const len = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + len).toString("utf8"));
}

const by = new Map<AssetKind, { n: number; over: string[] }>();
let over = 0;
let known = 0;
for (const file of glbs(pub)) {
  const rel = relative(pub, file);
  if (filter && !rel.includes(filter)) continue;
  const kind = assetKind(rel);
  if (!kind) continue;
  const buf = readFileSync(file);
  const breaks = assetBreaks(glbStats(glbJson(buf), statSync(file).size), kind);
  const k = by.get(kind) ?? { n: 0, over: [] };
  k.n++;
  if (breaks.length) {
    k.over.push(`${rel}: ${breaks.join(", ")}`);
    if (KNOWN_OVER.has(kind)) known++;
    else over++;
  }
  by.set(kind, k);
}
for (const [kind, { n, over: o }] of [...by].sort((a, b) => b[1].over.length - a[1].over.length)) {
  console.log(
    `${kind.padEnd(12)} ${String(o.length).padStart(3)} of ${String(n).padStart(3)} over${o.length && KNOWN_OVER.has(kind) ? " (known: left for later)" : ""}`,
  );
  if (brief) continue;
  for (const line of all ? o : o.slice(0, 3)) console.log(`         ${line}`);
  if (!all && o.length > 3) console.log(`         … ${o.length - 3} more (--all)`);
}
console.log(
  `asset budgets: ${over} file${over === 1 ? "" : "s"} over, ${known} more of kinds left for later (apps/client/src/perf/budgets.ts ASSET_BUDGETS, KNOWN_OVER)`,
);
if (strict && over) process.exit(1);
