// Plan 173 phase 1: each look × frame of phone173.html as a still → ../<look>-<frame>.png
//   node render.mjs [a-home …]   (default: all twelve)
import { createRequire } from "node:module";

const require = createRequire(new URL("../../../apps/client/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const here = new URL(".", import.meta.url).pathname;
const all = ["a", "b", "c"].flatMap((l) => ["home", "thread", "foot", "car"].map((f) => `${l}-${f}`));
const names = process.argv.slice(2).length ? process.argv.slice(2) : all;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (e) => console.log("  page:", e.message));
for (const n of names) {
  const [look, f] = n.split("-");
  await page.goto(`file://${here}phone173.html?look=${look}&f=${f}`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${here}../${n}.png` });
  console.log("rendered", n);
}
await browser.close();
