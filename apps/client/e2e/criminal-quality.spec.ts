/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */

import { expect, type Page } from "@playwright/test";
import { BIA, enter, loaded, test, token } from "./helpers";

// The criminal done well (docs/plan/153-criminal-quality.md), localized: the lockpick (phase 4) worked by the keyboard
// alone — the pick swept across with D, the plug tried with Space at each place (held long enough to turn it all the
// way where it gives, let go before a pick snaps where it doesn't) — till a pin sets; and an Esc gives up. The panel
// opened straight from the HUD's store on a car id the server doesn't know (it only answers its own order's car: the
// pin's the client's game). Run on a prod build (:3107), never the shared dev world's :3100 mid-session.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });

const setPins = (page: Page) =>
  page.evaluate(() => Number(document.querySelector("[data-lockpick]")?.getAttribute("data-lockpick-set") ?? -1));

test("the lockpick: a pin set by the keyboard (D to sweep, Space to turn); Esc gives up", async ({ page }) => {
  test.setTimeout(180_000);
  await enter(page, await token(BIA));
  await loaded(page);
  await page.evaluate(() => (window as any).__hud.set({ panel: { kind: "lockpick", objectId: "e2e-no-car" } }));
  await expect(page.locator("[data-lockpick]")).toBeVisible();
  // (the pick to the far left first: A held)
  await page.keyboard.down("KeyA");
  await page.waitForTimeout(2200);
  await page.keyboard.up("KeyA");
  let set = 0;
  for (let i = 0; i < 26 && set < 1; i++) {
    await page.keyboard.down("Space");
    await page.waitForTimeout(760);
    await page.keyboard.up("Space");
    set = await setPins(page);
    if (set >= 1) break;
    // (eased off, then a step along: 0.55 of the turn a second, ~0.07)
    await page.waitForTimeout(650);
    await page.keyboard.down("KeyD");
    await page.waitForTimeout(130);
    await page.keyboard.up("KeyD");
  }
  expect(set).toBeGreaterThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-lockpick]")).toHaveCount(0);
});
