/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect, type Page } from "@playwright/test";
import { ANA, enter, test, token, useWorld } from "./helpers";

// Plan 173 phase 8 (docs/plan/173-the-phone.md, One app a job): hired at the HQ's reception (the detective), the job's
// own app arrives — a notice says so and Cases is on Home —; opened by the keys alone it shows its main loop, More goes
// a level down and Back comes up; the Jobs app opens it too; quitting takes it off Home (and its route shows Home).
// On a prod build with the GPU flags (memory: localized specs only):
//   YUTOPIA_E2E_URL=http://localhost:3117 YUTOPIA_GPU=1 npx playwright test phone-jobs
if (process.env.YUTOPIA_GPU)
  test.use({
    launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] },
  });
const world = (page: Page, fn: (w: any) => unknown) =>
  page.evaluate(`(${fn.toString()})(window.__yutopia)`) as Promise<unknown>;
const send = (page: Page, t: string, m: unknown) =>
  page.evaluate(([t, m]) => (window as any).__yutopia.room.send(t, m), [t, m] as const);
const hired = (page: Page, job: string) =>
  page.evaluate((j) => (window as any).__hud.get().jobs.some((x: any) => x.job === j && x.hired), job);
const focused = (page: Page) =>
  page.evaluate(() => document.querySelector("[data-screen] [data-nav-on]")?.getAttribute("data-app") ?? null);

test("a job's app: hired, Cases arrives on Home with a notice; keys open it, More and Back; quitting takes it off", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const space = await useWorld("demo");
  await enter(page, await token(ANA), space, { ui: "new" });
  await page.waitForFunction(() => (window as any).__hud.get().phone.loaded, null, { timeout: 30_000 });
  if (await hired(page, "detective")) await send(page, "jobs:quit", { job: "detective" });
  await expect.poll(() => hired(page, "detective"), { timeout: 10_000 }).toBe(false);

  // the HQ's reception (the probe's spot: zz-money144), hired there
  const home = (await world(page, (w) => w.map.home ?? w.map.floor ?? 4)) as number;
  await send(page, "teleport", { to: { x: 5, y: 25.3, level: home } });
  await page.waitForFunction((h) => (window as any).__yutopia.level === h, home, { timeout: 15_000 });
  await page.waitForTimeout(2000);
  await send(page, "jobs:hire", { job: "detective" });
  await expect.poll(() => hired(page, "detective"), { timeout: 10_000 }).toBe(true);

  // the notice, and Cases on Home
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          (window as any).__phone.get().settings.notices.some((n: any) => n.k === "app" && n.app === "cases"),
        ),
      { timeout: 10_000 },
    )
    .toBe(true);
  await world(page, (w) => w.togglePhone(true));
  await page.evaluate(() => (window as any).__yutopia.phone.home());
  await expect(page.locator("[data-app=cases]")).toBeVisible();

  // opened by the keys alone: arrows to its tile, Enter
  for (let i = 0; i < 24 && (await focused(page)) !== "cases"; i++) {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(120);
  }
  expect(await focused(page)).toBe("cases");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-job-app=cases][data-job-part=main]")).toBeVisible();
  await expect(page.locator("[data-case-board]")).toBeVisible();
  // More, a level down; Back (Backspace) up again
  await page.locator("[data-job-more=cases]").click();
  await expect(page.locator("[data-job-app=cases][data-job-part=more]")).toBeVisible();
  await page.keyboard.press("Backspace");
  await expect(page.locator("[data-job-app=cases][data-job-part=main]")).toBeVisible();

  // the Jobs app: my job's row opens it too; no boards of its own any more
  await page.evaluate(() => (window as any).__yutopia.phone.open("jobs"));
  await expect(page.locator("[data-case-board]")).toHaveCount(0);
  await page.locator("[data-job-open=detective]").click();
  await expect(page.locator("[data-job-app=cases]")).toBeVisible();

  // quit: off Home, and its route is Home's
  await send(page, "jobs:quit", { job: "detective" });
  await expect.poll(() => hired(page, "detective"), { timeout: 10_000 }).toBe(false);
  await expect(page.locator("[data-job-app=cases]")).toHaveCount(0);
  await page.evaluate(() => (window as any).__yutopia.phone.home());
  await expect(page.locator("[data-app=cases]")).toHaveCount(0);
  await world(page, (w) => w.togglePhone(false));
  await send(page, "teleport", { to: "spawn" });
});
