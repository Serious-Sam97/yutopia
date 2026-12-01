/* biome-ignore-all lint/suspicious/noExplicitAny: reads the world's window test hooks */
// Plan 110 phase 12 — what the town's buildings cost: at a few places in town (as Bia, at noon), the frame's draws
// and triangles, the geometry the scene holds (its buffers' bytes, each once), the JS heap, and the frame time over a
// few seconds. Run against two clients (the old town on another port, the kit's) to compare.
//   node --experimental-strip-types e2e/town-cost.mts [base url …]   QUALITY=medium
import { chromium, request } from "@playwright/test";

const bases = process.argv.slice(2).length ? process.argv.slice(2) : ["http://localhost:3100"];
const api = process.env.YUTOPIA_E2E_API ?? "http://localhost:8100";
const pass = process.env.YUTOPIA_DEMO_PASSWORD ?? "yutopia-demo";
const quality = process.env.QUALITY ?? "medium";
const SPOTS = [
  { name: "main-street", at: { x: 396, y: -404 } },
  { name: "church-street", at: { x: 420, y: -470 } },
];

const ctx = await request.newContext();
const tok = (
  await (
    await ctx.post(`${api}/api/login`, {
      data: { email: "bia@yutopia.test", password: pass },
      headers: { Accept: "application/json" },
    })
  ).json()
).token;
const browser = await chromium.launch({
  args: [
    "--use-angle=metal",
    "--enable-gpu",
    "--ignore-gpu-blocklist",
    "--js-flags=--expose-gc",
    "--enable-precise-memory-info",
  ],
});
for (const base of bases) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => console.log("  page:", e.message));
  await page.addInitScript(
    ([t, q]) => {
      localStorage.setItem("yutopia:token", t);
      localStorage.setItem("yutopia:prefs", JSON.stringify({ quality: q, view: "3p" }));
    },
    [tok, quality] as const,
  );
  await page.goto(base);
  await page.waitForFunction(() => (window as any).__hud?.get()?.phase === "ready", null, { timeout: 240_000 });
  for (const s of SPOTS) {
    await page.evaluate((p) => (window as any).__yutopia.teleport({ ...p, level: 0 }), s.at);
    await page.waitForTimeout(20_000);
    const r = await page.evaluate(async () => {
      const y = (window as any).__yutopia;
      const c = y;
      try {
        c.updateNight = () => {};
        c.hour = 12;
        c.engine?.setClock?.(12);
        c.tp?.setHour?.(12);
      } catch {}
      const t = y.tp;
      const frames: number[] = [];
      let last = performance.now();
      await new Promise<void>((done) => {
        const end = last + 4000;
        const f = () => {
          const now = performance.now();
          frames.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(f);
          else done();
        };
        requestAnimationFrame(f);
      });
      frames.sort((a, b) => a - b);
      // (a frame's whole: the post's passes reset the count each render, so it's summed by hand over one frame)
      const info = t.renderer.info;
      info.autoReset = false;
      info.reset();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const calls = info.render.calls;
      const tris = info.render.triangles;
      info.autoReset = true;
      const seen = new Set<any>();
      let bytes = 0;
      let meshes = 0;
      t.scene.traverse((o: any) => {
        if (!o.isMesh || !o.geometry) return;
        meshes++;
        if (seen.has(o.geometry)) return;
        seen.add(o.geometry);
        for (const a of Object.values(o.geometry.attributes) as any[]) bytes += a.array?.byteLength ?? 0;
        if (o.geometry.index) bytes += o.geometry.index.array.byteLength;
      });
      // (the heap after a full collection: what's held, not what's waiting to go)
      for (let i = 0; i < 3; i++) (window as any).gc?.();
      await new Promise((r) => setTimeout(r, 300));
      return {
        calls,
        tris,
        geometries: info.memory.geometries,
        programs: info.programs?.length ?? 0,
        meshes,
        geoMB: +(bytes / 1048576).toFixed(1),
        heapMB: +(((performance as any).memory?.usedJSHeapSize ?? 0) / 1048576).toFixed(0),
        frameMs: +frames[Math.floor(frames.length / 2)].toFixed(1),
        p95: +frames[Math.floor(frames.length * 0.95)].toFixed(1),
      };
    });
    console.log(base, s.name, JSON.stringify(r));
  }
  await page.close();
}
await browser.close();
