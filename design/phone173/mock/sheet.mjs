// the twelve frames on one sheet → ../sheet-looks.jpg (rows: looks a, b, c; columns: home, thread, foot, car)
import { createRequire } from "node:module";
const require = createRequire(new URL("../../../apps/client/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const d = new URL("..", import.meta.url).pathname;
const cells = ["a", "b", "c"].flatMap((l) => ["home", "thread", "foot", "car"].map((f) => `${l}-${f}`));
const html = `<body style="margin:0;background:#141210;display:grid;grid-template-columns:repeat(4,720px);gap:10px;padding:10px;width:2930px">${cells.map((c) => `<img src="file://${d}${c}.png" style="width:720px;height:450px">`).join("")}</body>`;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2930, height: 1390 } });
const { writeFileSync } = await import("node:fs");
writeFileSync(`${d}mock/sheet.html`, html);
await p.goto(`file://${d}mock/sheet.html`);
await p.waitForLoadState("load");
await p.screenshot({ path: `${d}sheet-looks.jpg`, type: "jpeg", quality: 86 });
await b.close();
console.log("sheet");
