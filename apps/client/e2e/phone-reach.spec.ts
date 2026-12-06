/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the dev page's window hooks */
import { expect, test } from "@playwright/test";
import { SHOTS } from "../src/app/dev/phone/fixtures";

// Plan 173 phase 2: every control of every phone screen is reached by the arrows alone (the mouse is the camera:
// no pointer on the phone). /dev/phone/one draws a screen from fixtures, no world joined — so this runs against a
// dev server (the page is notFound() in a production build):
//   YUTOPIA_E2E_URL=http://localhost:3001 npx playwright test phone-reach
const SCREENS = SHOTS.filter((s) => !s.camera && !s.closed && s.id !== "boot");

for (const shot of SCREENS)
  test(`reach: ${shot.label}`, async ({ page }) => {
    await page.goto(`/dev/phone/one?s=${shot.id}`);
    await expect(page.locator("[data-screen]")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(300);
    const r = (await page.evaluate(() => (window as any).__reach())) as { items: number; missed: string[] };
    expect(r.items, "a screen with something to do").toBeGreaterThan(0);
    expect(r.missed).toEqual([]);
  });
