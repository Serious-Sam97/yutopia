/* biome-ignore-all lint/suspicious/noExplicitAny: a tool */
// Plan 138 F8a: bakes the look screen's option pictures — /dev/cas-thumbs renders every option on the man and the woman
// in the game's own renderer; this writes the sheets to public/life/cas (webp) and their index.json.
//   node --import tsx e2e/cas-thumbs.mts [base]
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const BASE = process.argv[2] ?? "http://localhost:3100";
const OUT = join(dirname(fileURLToPath(import.meta.url)), "../public/life/cas");
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
page.on("pageerror", (e) => console.log("  page:", e.message));
await page.goto(`${BASE}/dev/cas-thumbs`);
await page.waitForFunction(() => typeof (window as any).__casThumbs === "function", null, { timeout: 300_000 });
const index: { size: number; sheets: Record<string, { url: string; cols: number; items: string[] }> } = {
  size: 160,
  sheets: {},
};
for (const g of ["man", "woman"] as const) {
  const r: Record<string, { url: string; cols: number; items: string[] }> = await page.evaluate(
    (gg) => (window as any).__casThumbs(gg),
    g,
  );
  for (const [k, v] of Object.entries(r)) {
    const file = `${k.replace("|", "-")}.webp`;
    writeFileSync(join(OUT, file), Buffer.from(v.url.split(",")[1], "base64"));
    index.sheets[k] = { url: file, cols: v.cols, items: v.items };
    console.log(k, v.items.length, file);
  }
}
writeFileSync(join(OUT, "index.json"), `${JSON.stringify(index, null, 1)}\n`);
await browser.close();
