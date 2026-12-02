/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { ANA, enter, test, token } from "./helpers";

// The look, phase 6 (docs/plan/33-the-look.md): review shots of what moves on the Grounds — the night guard with his
// flashlight (plan 143: the shuttle and the visitor's car gone; the NPC drivers' shots are drivers.spec.ts's)
// (opt-in: YUTOPIA_SHOTS=<dir>). Pins the hour for everyone while it runs, then lets it go.
const dir = process.env.YUTOPIA_SHOTS;
if (dir) test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });

test("the look: what moves, in the game", async ({ page }) => {
  test.skip(!dir, "YUTOPIA_SHOTS not set");
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(() => {
    const k = "yutopia:prefs";
    const p = JSON.parse(localStorage.getItem(k) ?? "{}");
    localStorage.setItem(k, JSON.stringify({ ...p, view: "3p", cam3p: "free", quality: "high" }));
  });
  await enter(page, await token(ANA));
  await page.waitForFunction(() => !!(window as any).__yutopia.tp, null, { timeout: 60_000 });
  try {
    // the night guard, after dark (the hour pinned so he's out)
    await page.evaluate(() => (window as any).__yutopia.room.send("mod:hour", { h: 23 }));
    await page.waitForTimeout(3000);
    const guard = await page.evaluate(() => {
      let g: { x: number; y: number } | null = null;
      (window as any).__yutopia.room.state.npcs.forEach((n: any) => {
        if (n.kind === "guard") g = { x: n.x, y: n.y };
      });
      return g as { x: number; y: number } | null;
    });
    if (guard) {
      // (he walks on: near him, then turned to where he is now)
      await page.evaluate((p) => (window as any).__yutopia.teleport(p), { x: guard.x, y: guard.y, level: 0 });
      await page.waitForTimeout(5000);
      // (on his round again, where he is now: a few tiles behind him)
      await page.evaluate(() => {
        const c = (window as any).__yutopia;
        c.room.state.npcs.forEach((n: any) => {
          if (n.kind === "guard")
            c.teleport({
              x: n.x - Math.cos(n.a) * 9 + Math.sin(n.a) * 2,
              y: n.y - Math.sin(n.a) * 9 - Math.cos(n.a) * 2,
              level: 0,
            });
        });
      });
      await page.waitForTimeout(1500);
      for (let i = 0; i < 6; i++) {
        await page.evaluate(() => {
          const c = (window as any).__yutopia;
          let g: { x: number; y: number } | null = null;
          c.room.state.npcs.forEach((n: any) => {
            if (n.kind === "guard") g = { x: n.x, y: n.y };
          });
          const m = c.meAt();
          const t = c.tp;
          t.setHour(23);
          if (g) t.yaw = Math.atan2((g as any).y - m.y, (g as any).x - m.x);
          t.pitch = 0.75;
          t.dist = 13;
        });
        await page.waitForTimeout(250);
      }
      await page.screenshot({ path: `${dir}/guard-night.png` });
    }
  } finally {
    await page.evaluate(() => (window as any).__yutopia.room.send("mod:hour", { h: null }));
  }
});
