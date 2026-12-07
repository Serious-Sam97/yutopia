/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect, type Page } from "@playwright/test";
import type { JobId } from "@yutopia/shared/jobs";
import { ANA, enter, test, token, useWorld } from "./helpers";

// Plan 173 phase 8 (docs/plan/173-the-phone.md, One app a job — exit: "a localized spec a job — hired, the app
// arrives, its main task done by keys"): for each of the five, hired at its place (on duty at once), the notice says
// its app came and it's on Home; opened by the keys alone it shows its main loop, its main task is done with the
// arrows and Enter (the server answers), More is a level down and Back comes up; quitting takes it off Home. The
// detective's also opens from the Jobs app. Ana's jobs as they were are put back at the end (the police and the
// criminal don't go together: one is quit for the other, then hired again).
// On a prod build with the GPU flags (memory: localized specs only):
//   YUTOPIA_E2E_URL=http://localhost:3117 YUTOPIA_GPU=1 npx playwright test e2e/phone-jobs.spec.ts
if (process.env.YUTOPIA_GPU)
  test.use({
    launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] },
  });
test.describe.configure({ mode: "serial" });

const world = (page: Page, fn: (w: any) => unknown) =>
  page.evaluate(`(${fn.toString()})(window.__yutopia)`) as Promise<unknown>;
const send = (page: Page, t: string, m: unknown) =>
  page.evaluate(([t, m]) => (window as any).__yutopia.room.send(t, m), [t, m] as const);
const jobsNow = (page: Page) =>
  page.evaluate(() => (window as any).__hud.get().jobs as { job: string; hired: boolean; onDuty: boolean }[]);
const hired = async (page: Page, job: string) => (await jobsNow(page)).some((x) => x.job === job && x.hired);

/** Walk the focus by the arrows to `sel` (focus goes by place: the arrow toward it), true when it's there. */
async function keyTo(page: Page, sel: string, steps = 40): Promise<boolean> {
  for (let i = 0; i < steps; i++) {
    const dir = (await page.evaluate((sel) => {
      const to = document.querySelector(`[data-screen] ${sel}`);
      const at = document.querySelector("[data-screen] [data-nav-on]");
      if (!to) return "none";
      if (to === at || to.hasAttribute("data-nav-on")) return "here";
      if (!at) return "ArrowDown";
      const a = at.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const dy = b.top + b.height / 2 - (a.top + a.height / 2);
      const dx = b.left + b.width / 2 - (a.left + a.width / 2);
      if (Math.abs(dy) > Math.max(8, a.height / 2)) return dy > 0 ? "ArrowDown" : "ArrowUp";
      return dx > 0 ? "ArrowRight" : "ArrowLeft";
    }, sel)) as string;
    if (dir === "here") return true;
    if (dir === "none") return false;
    await page.keyboard.press(dir);
    await page.waitForTimeout(110);
  }
  return false;
}
const focusedApp = (page: Page) =>
  page.evaluate(() => document.querySelector("[data-screen] [data-nav-on]")?.getAttribute("data-app") ?? null);

async function hireAt(page: Page, job: JobId) {
  // (where it hires, as the world in the page lays it: a town building's floor isn't known out here)
  const to = (await page.evaluate((j) => (window as any).__yutopia.jobPlace(j), job)) as {
    x: number;
    y: number;
    level: number;
  } | null;
  expect(to, `${job}: a place to hire at`).not.toBeNull();
  if (!to) return;
  await send(page, "teleport", { to });
  await page.waitForFunction((l) => (window as any).__yutopia.level === l, to.level, { timeout: 20_000 });
  await page.waitForTimeout(2000);
  await send(page, "jobs:hire", { job });
  await expect.poll(() => hired(page, job), { timeout: 10_000 }).toBe(true);
}

interface Case {
  job: JobId;
  app: string;
  /** the board loaded (the main part's mark) */
  board: string;
  /** the main task's button, waited for (a detective's offer comes ~20 s after going on duty) */
  task: string;
  taskWait: number;
  /** the server took it: what shows then */
  done: string;
  /** given back after, so nothing's left running */
  undo: [string, unknown];
  /** no work on the board at this hour is a pass with a note (the police's calls come of offences) */
  mayBeEmpty?: boolean;
}
const CASES: Case[] = [
  {
    job: "transport",
    app: "dispatch",
    board: "[data-job-app=dispatch]",
    task: "[data-load-take]:not([disabled])",
    taskWait: 15_000,
    done: "[data-transport-run]",
    undo: ["transport:quit", {}],
    mayBeEmpty: true,
  },
  {
    job: "police",
    app: "mdt",
    board: "[data-job-app=mdt]",
    task: "[data-call-take]",
    taskWait: 15_000,
    done: "[data-police-call] [data-call-take]",
    undo: ["law:take", null],
    mayBeEmpty: true,
  },
  {
    job: "criminal",
    app: "burner",
    board: "[data-job-app=burner]",
    task: "[data-burner=take]",
    taskWait: 15_000,
    done: "[data-burner=drop]",
    undo: ["crime:drop", {}],
    mayBeEmpty: true,
  },
  {
    job: "builder",
    app: "works",
    board: "[data-job-app=works]",
    task: "[data-builder-btn=take]",
    taskWait: 15_000,
    done: "[data-builder-btn=drop]",
    undo: ["builder:drop", {}],
    mayBeEmpty: true,
  },
  {
    job: "detective",
    app: "cases",
    board: "[data-case-board]",
    task: "[data-case-btn=accept]",
    taskWait: 45_000,
    done: "[data-case-phone]",
    undo: ["case:drop", {}],
  },
];

let before: { job: string; hired: boolean; onDuty: boolean }[] | null = null;
let start: { x: number; y: number; level: number } | null = null;

for (const c of CASES)
  test(`a job's app — ${c.job}: hired, ${c.app} arrives with a notice; keys open it, do its task, More and Back; quitting takes it off`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const space = await useWorld("demo");
    await enter(page, await token(ANA), space, { ui: "new" });
    await page.waitForFunction(() => (window as any).__hud.get().phone.loaded, null, { timeout: 30_000 });
    await page
      .waitForFunction(() => (window as any).__hud.get().jobs.length > 0, null, { timeout: 10_000 })
      .catch(() => {});
    if (!before) {
      before = (await jobsNow(page)).map((j) => ({ job: j.job, hired: j.hired, onDuty: j.onDuty }));
      start = (await world(page, (w) => ({ x: w.me.x, y: w.me.y, level: w.level }))) as typeof start;
    }
    // (hired fresh, so the app arrives; the law and Nico's people don't mix — the other quit)
    const other = c.job === "police" ? "criminal" : c.job === "criminal" ? "police" : null;
    if (other && (await hired(page, other))) await send(page, "jobs:quit", { job: other });
    if (await hired(page, c.job)) await send(page, "jobs:quit", { job: c.job });
    await expect.poll(() => hired(page, c.job), { timeout: 10_000 }).toBe(false);
    await hireAt(page, c.job);

    // the notice, and the app on Home
    await expect
      .poll(
        () =>
          page.evaluate(
            (a) => (window as any).__phone.get().settings.notices.some((n: any) => n.k === "app" && n.app === a),
            c.app,
          ),
        { timeout: 10_000 },
      )
      .toBe(true);
    await world(page, (w) => w.togglePhone(true));
    await page.evaluate(() => (window as any).__yutopia.phone.home());
    await expect(page.locator(`[data-app=${c.app}]`)).toBeVisible();

    // opened by the keys alone: arrows to its tile, Enter
    for (let i = 0; i < 30 && (await focusedApp(page)) !== c.app; i++) {
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(110);
    }
    expect(await focusedApp(page)).toBe(c.app);
    await page.keyboard.press("Enter");
    await expect(page.locator(`[data-job-app=${c.app}][data-job-part=main]`)).toBeVisible();
    await expect(page.locator(c.board).first()).toBeVisible();

    // its main task, by the keys: to the button, Enter — the server answers
    const task = page.locator(`[data-screen] ${c.task}`).first();
    const there = await task
      .waitFor({ state: "visible", timeout: c.taskWait })
      .then(() => true)
      .catch(() => false);
    if (!there) {
      expect(c.mayBeEmpty, `${c.job}: its main task never showed`).toBe(true);
      test.info().annotations.push({ type: "empty board", description: `${c.job}: nothing to take at this hour` });
    } else {
      const id = c.job === "police" ? await task.getAttribute("data-call-take") : null;
      expect(await keyTo(page, c.task), `${c.job}: its task reached by the arrows`).toBe(true);
      await page.keyboard.press("Enter");
      if (c.job === "police") {
        // (taken: the call's button turns to Drop — my name on it)
        const me = (await world(page, (w) => w.me?.name ?? "")) as string;
        await expect(page.locator(`[data-police-call="${id}"]`)).toContainText(me.split(" ")[0], { timeout: 10_000 });
        await send(page, "law:take", { id });
      } else {
        await expect(page.locator(`[data-screen] ${c.done}`).first()).toBeVisible({ timeout: 10_000 });
        await send(page, c.undo[0], c.undo[1]);
      }
    }

    // More, a level down, by the keys; Back (Backspace) up again
    const more = page.locator(`[data-job-more=${c.app}]`);
    if (await more.count()) {
      expect(await keyTo(page, `[data-job-more=${c.app}]`), `${c.job}: More reached by the arrows`).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.locator(`[data-job-app=${c.app}][data-job-part=more]`)).toBeVisible();
      await page.keyboard.press("Backspace");
      await expect(page.locator(`[data-job-app=${c.app}][data-job-part=main]`)).toBeVisible();
    }

    if (c.job === "detective") {
      // the Jobs app: my job's row opens it too; no boards of its own any more
      await page.evaluate(() => (window as any).__yutopia.phone.open("jobs"));
      await expect(page.locator("[data-case-board]")).toHaveCount(0);
      await page.locator("[data-job-open=detective]").click();
      await expect(page.locator("[data-job-app=cases]")).toBeVisible();
    }

    // quit: off Home, and its route is Home's
    await send(page, "jobs:quit", { job: c.job });
    await expect.poll(() => hired(page, c.job), { timeout: 10_000 }).toBe(false);
    await expect(page.locator(`[data-job-app=${c.app}]`)).toHaveCount(0);
    await page.evaluate(() => (window as any).__yutopia.phone.home());
    await expect(page.locator(`[data-app=${c.app}]`)).toHaveCount(0);
    await world(page, (w) => w.togglePhone(false));
  });

// Ana's jobs as they were (hired again where she had been, her duty as it was), and back where she stood — even when
// a test above failed
test.afterAll(async ({ browser }) => {
  if (!before) return;
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await enter(page, await token(ANA), "demo", { ui: "new" });
  await page
    .waitForFunction(() => (window as any).__hud.get().jobs.length > 0, null, { timeout: 15_000 })
    .catch(() => {});
  for (const j of (await jobsNow(page)).filter((q) => q.hired))
    if (!before.some((q) => q.job === j.job && q.hired)) await send(page, "jobs:quit", { job: j.job });
  for (const j of before.filter((q) => q.hired)) {
    if (!(await hired(page, j.job))) await hireAt(page, j.job as JobId);
    if (!j.onDuty) await send(page, "jobs:duty", { job: j.job, on: false });
  }
  await send(page, "teleport", { to: start ?? "spawn" });
  await page.waitForTimeout(1500);
  await page.close();
});
