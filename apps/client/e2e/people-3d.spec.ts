/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect } from "@playwright/test";
import { ANA, enter, test, token, useWorld } from "./helpers";

// The 3D people everywhere (docs/plan/22-people-3d.md): in the 3D view I'm a
// model, in the top bar a portrait rendered from it, and "My look" turns the
// live model. Drawing people from
// the models needs a GPU (on the CPU they stay the drawing), so this spec asks
// for one: Metal on macOS; elsewhere the flags fall back to what's there.
test.use({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      ...(process.platform === "darwin" ? ["--use-angle=metal"] : []),
    ],
  },
});

test("the 3D people: a model in 3D, a portrait, the turntable", async ({ page }) => {
  test.setTimeout(150_000);
  const tok = await token(ANA);
  await enter(page, tok, await useWorld("lab"));
  const gpu = await page.evaluate(() => {
    const g = document.createElement("canvas").getContext("webgl2");
    const d = g?.getExtension("WEBGL_debug_renderer_info");
    return String(d && g ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "");
  });
  test.skip(/swiftshader|llvmpipe|software/i.test(gpu), `no GPU here (${gpu}): people stay the drawing`);

  // the 3D view: my model, drawn
  await page.waitForFunction(() => !!(window as any).__yutopia.tp, null, { timeout: 30_000 });
  await expect
    .poll(
      () => page.evaluate(() => (window as any).__yutopia.tp.drawnAt((window as any).__yutopia.room.sessionId)?.model),
      {
        timeout: 30_000,
      },
    )
    .toBe(true);

  // the top bar's face: a picture rendered from the model (a PNG, not the drawing's SVG)
  const face = page.locator('[title="Ana Demo"] img').first();
  await expect
    .poll(async () => (await face.getAttribute("src"))?.slice(0, 22), { timeout: 20_000 })
    .toBe("data:image/png;base64,");

  // (plan 138) the wardrobe's look screen: the live model on its stage
  await page.evaluate(() => (window as any).__hud.set({ panel: { kind: "wardrobe", objectId: "none" } }));
  await expect(page.locator("canvas[data-cas-stage]")).toBeVisible();
  await page.evaluate(() => (window as any).__hud.set({ panel: { kind: null } }));
});
