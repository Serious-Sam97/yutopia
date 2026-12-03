import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { whyName } from "@yutopia/shared/jobs";

// (docs/plan/150-jobs-core-quality.md, phase 0) Every literal `why` the world-server passes to money.change/charge
// reads as words on the statement (shared jobs.ts WHYS) — a new one without a name fails here, not on a player's phone.

/** The top-level arguments of the call whose "(" is at `open` in `src`. */
function argsAt(src: string, open: number): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = open + 1;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) {
        out.push(src.slice(start, i).trim());
        return out;
      }
    } else if (ch === "," && depth === 1) {
      out.push(src.slice(start, i).trim());
      start = i + 1;
    }
  }
  return out;
}

test("every literal why passed to money.change/charge has a name", () => {
  const dir = new URL("./features/", import.meta.url);
  const found: string[] = [];
  const unnamed: string[] = [];
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))) {
    const src = readFileSync(new URL(f, dir), "utf8");
    for (const m of src.matchAll(/money\??\.(change|charge)\(/g)) {
      const args = argsAt(src, (m.index ?? 0) + m[0].length - 1);
      const a = args[m[1] === "change" ? 3 : 2];
      const lit = a?.match(/^(["'`])(.*)\1$/);
      if (!lit) continue;
      // (a template's hole: a job where it's a job's, else any word)
      const why = lit[2].replace(/\$\{[^}]+\}/g, /^(pay|rank):/.test(lit[2]) ? "transport" : "x");
      found.push(`${f}: ${why}`);
      if (whyName(why) === why || whyName(why, true) === why) unnamed.push(`${f}: ${lit[2]}`);
    }
  }
  // (money.ts's and jobs.ts's at least: the drop, the ATM, an admin's pay, a job's pay and rank)
  assert.ok(found.length >= 8, `found only ${found.join(", ")}`);
  assert.deepEqual(unnamed, [], "whys with no name in shared jobs.ts WHYS");
});
