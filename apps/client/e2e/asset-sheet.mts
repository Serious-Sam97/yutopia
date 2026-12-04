/* biome-ignore-all lint/suspicious/noExplicitAny: a sheet reading the dev page's hooks */
// Plan 162 phase 0: a before/after sheet for re-authored assets — the same close-ups on the dev page twice, once
// with every life/ GLB served as it was at a git ref (the "before"), once as the working tree has it (the "after"),
// laid out before over after, shot by shot. The dev page (:3100, /dev/anim) has to be up.
//
//   node --experimental-strip-types e2e/asset-sheet.mts OUT "shoes=runners&bottom=shorts" runners [REF] [SHOTS]
//
// REF defaults to HEAD; SHOTS: feet (default), body, head.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";

const [out, look, name, ref = "HEAD", shots = "feet"] = process.argv.slice(2);
if (!out || !look || !name) {
  console.log("usage: asset-sheet.mts OUT LOOK-QUERY NAME [REF] [feet|body|head]");
  process.exit(2);
}
const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"]).toString().trim();

type Shot = [bone: string, from: [number, number, number], fov: number];
const PLANS: Record<string, [clip: string, at: number, shots: Shot[]][]> = {
  feet: [
    [
      "idle",
      1.0,
      [
        ["ankleL", [0.5, 0.02, 0.15], 30],
        ["ankleL", [0.2, 0.12, 0.5], 30],
        ["ankleL", [-0.25, 0.08, -0.45], 30],
        ["kneeL", [0.15, -0.25, 1.1], 40],
      ],
    ],
    ["sprint", 1.3, [["ankleL", [0.55, 0.05, 0.1], 36]]],
    ["kneeling%20by%20someone", 2, [["ankleL", [0.45, 0.1, -0.25], 34]]],
  ],
  body: [
    [
      "idle",
      1.0,
      [
        ["chest", [0, 0.0, 2.0], 34],
        ["chest", [1.4, 0.0, 1.4], 34],
        ["chest", [2.0, 0.0, 0], 34],
        ["chest", [0, 0.0, -2.0], 34],
      ],
    ],
    ["sprint", 1.3, [["chest", [2.0, 0.0, 0.3], 36]]],
    ["kneeling%20by%20someone", 2, [["chest", [0.3, 0.1, 1.6], 38]]],
  ],
  head: [
    [
      "idle",
      1.0,
      [
        ["head", [0.0, 0.08, 0.6], 30],
        ["head", [0.6, 0.06, 0.0], 30],
        ["head", [-0.3, 0.1, -0.55], 30],
        ["head", [0.4, 0.35, 0.4], 30],
      ],
    ],
  ],
};
const plan = PLANS[shots];
if (!plan) throw new Error(`no shots "${shots}"`);

/** a life/ GLB as it was at `ref` (null: it wasn't there) */
function atRef(rest: string): Buffer | null {
  try {
    return execFileSync("git", ["show", `${ref}:apps/client/public/life/${rest}`], { cwd: ROOT, maxBuffer: 1 << 28 });
  } catch {
    return null;
  }
}

async function shoot(page: Page): Promise<string[]> {
  const imgs: string[] = [];
  for (const [clip, at, ss] of plan) {
    await page.goto(`http://localhost:3100/dev/anim?clip=${clip}&live=1&compare=0&trail=0&play=0&look=life&${look}`);
    await page.waitForFunction(() => (window as any).__anim?.ready === true, null, { timeout: 180000 });
    await page.waitForTimeout(2500);
    await page.evaluate((t) => (window as any).__anim.seek(t), at);
    await page.waitForTimeout(300);
    imgs.push(
      ...(await page.evaluate((s) => s.map(([bn, f, fov]) => (window as any).__anim.closeUp(bn, f, fov)), ss as any)),
    );
  }
  return imgs;
}

const b = await chromium.launch({
  channel: "chromium",
  args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const rows: string[][] = [];
for (const before of [true, false]) {
  // (a context each: nothing of the one cached for the other)
  const ctx = await b.newContext({ viewport: { width: 700, height: 700 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("PAGEERR", String(e).slice(0, 300)));
  let served = 0;
  if (before)
    await page.route(/\/life\/.+\.glb(\?.*)?$/, async (route) => {
      const rest = new URL(route.request().url()).pathname.replace(/^.*?\/life\//, "");
      const body = atRef(rest);
      if (!body) return route.continue();
      served++;
      return route.fulfill({ status: 200, contentType: "model/gltf-binary", body });
    });
  rows.push(await shoot(page));
  if (before) console.log(`before: ${served} GLBs from ${ref}`);
  await ctx.close();
}
const n = rows[0].length;
const cell = (u: string) => `<img src="${u}" width=300>`;
const html = `<html><head><meta charset=utf-8></head><body style="margin:0;background:#111;color:#ccc;font:12px sans-serif">
<div style="width:${300 * n}px">before · ${ref}</div><div style="display:flex">${rows[0].map(cell).join("")}</div>
<div style="width:${300 * n}px">after · working tree</div><div style="display:flex">${rows[1].map(cell).join("")}</div></body></html>`;
writeFileSync(`${out}/${name}.html`, html);
const page = await b.newPage({ viewport: { width: 300 * n, height: 640 } });
await page.goto(`file://${out}/${name}.html`);
await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
await b.close();
console.log(`${out}/${name}.png`);
