/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect, type Page } from "@playwright/test";
import { ANA, enter, test, token, useWorld } from "./helpers";

// Plan 173 phase 7 (docs/plan/173-the-phone.md, Apps as manifests, the Store): the Store installs an optional app —
// it's on Home and a notice says so —, it's kept in the account (there after a reload), and it goes when removed
// (asked first). On a prod build with the GPU flags (memory: localized specs only):
//   YUTOPIA_E2E_URL=http://localhost:3117 YUTOPIA_GPU=1 npx playwright test phone-store
if (process.env.YUTOPIA_GPU)
  test.use({
    launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] },
  });
const world = (page: Page, fn: (w: any) => unknown) =>
  page.evaluate(`(${fn.toString()})(window.__yutopia)`) as Promise<unknown>;
const settings = (page: Page) => page.evaluate(() => (window as any).__phone?.get().settings);
const loaded = (page: Page) =>
  page.waitForFunction(() => (window as any).__hud.get().phone.loaded, null, { timeout: 30_000 });
const toApp = async (page: Page, app: string) => {
  await world(page, (w) => w.togglePhone(true));
  await page.evaluate((a) => (window as any).__yutopia.phone.open(a), app);
  await expect(page.locator("[data-screen]")).toBeVisible();
};

test("the Store: Weather installed is on Home, kept over a reload, and gone when removed", async ({ page }) => {
  test.setTimeout(180_000);
  const space = await useWorld("demo");
  await enter(page, await token(ANA), space, { ui: "new" });
  await loaded(page);
  const was = await settings(page);
  await world(page, (w) => w.phone.setSettings({ installed: [], order: [] }));

  // get it: on Home, a notice, in the account
  await toApp(page, "store");
  await page.locator("[data-store-get=weather]").click();
  await expect(page.locator("[data-store-open=weather]")).toBeVisible();
  expect((await settings(page)).installed).toContain("weather");
  expect(
    (await settings(page)).notices.some((n: { k: string; app?: string }) => n.k === "app" && n.app === "weather"),
  ).toBe(true);
  await page.evaluate(() => (window as any).__yutopia.phone.home());
  await expect(page.locator("[data-app=weather]")).toBeVisible();
  // (kept: the API has it before the reload — the save waits 0.6 s)
  await page.waitForTimeout(1500);

  // a reload: still there
  await enter(page, await token(ANA), space, { ui: "new" });
  await loaded(page);
  expect((await settings(page)).installed).toContain("weather");
  await toApp(page, "home");
  await expect(page.locator("[data-app=weather]")).toBeVisible();
  await page.locator("[data-app=weather]").click();
  await expect(page.locator("[data-weather]")).toBeVisible();

  // removed (asked first): off Home, and the route won't open it
  await page.evaluate(() => (window as any).__yutopia.phone.open("store"));
  await page.locator("[data-store-remove=weather]").click();
  expect((await settings(page)).installed).toContain("weather");
  await page.locator("[data-store-remove=weather]").click();
  await expect(page.locator("[data-store-get=weather]")).toBeVisible();
  await page.evaluate(() => (window as any).__yutopia.phone.open("weather"));
  await expect(page.locator("[data-weather]")).toHaveCount(0);
  await page.evaluate(() => (window as any).__yutopia.phone.home());
  await expect(page.locator("[data-app=weather]")).toHaveCount(0);

  await world(page, (w) => w.phone.setSettings({ installed: [], order: [] }));
  await page.evaluate((s) => (window as any).__yutopia.phone.setSettings(s), {
    installed: was.installed,
    order: was.order,
  });
  await page.waitForTimeout(1000);
});
