/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect, type Page } from "@playwright/test";
import { ANA, BIA, enter, test, token, useWorld } from "./helpers";

// Plan 173 phase 5 (docs/plan/173-the-phone.md, Notices): on the desktop HUD a text reaches someone mid-walk as a
// card over the minimap — the phone stays away, the camera keeps its mouse —, the phone's mark by the map counts
// it; a call is a card that stays while it rings, ↑ answers it without the phone coming up (at the ear); and on
// do-not-disturb nothing shows but the count, and a call goes to missed at once.
// On a prod build with the GPU flags (memory: localized specs only):
//   YUTOPIA_E2E_URL=http://localhost:3117 YUTOPIA_GPU=1 npx playwright test phone-notices
if (process.env.YUTOPIA_GPU)
  test.use({
    launchOptions: {
      args: [
        "--use-angle=metal",
        "--enable-gpu",
        "--ignore-gpu-blocklist",
        "--use-fake-ui-for-media-stream",
        "--use-fake-device-for-media-stream",
        "--autoplay-policy=no-user-gesture-required",
      ],
    },
  });
const world = (page: Page, fn: (w: any) => unknown) =>
  page.evaluate(`(${fn.toString()})(window.__yutopia)`) as Promise<unknown>;
const ph = (page: Page) => page.evaluate(() => (window as any).__phone?.get());
const hudPhone = (page: Page) => page.evaluate(() => (window as any).__hud.get().phone);
const mePos = (page: Page) =>
  world(page, (w) => {
    const me = w.room.state.players.get(w.room.sessionId);
    return { x: me.x, y: me.y };
  }) as Promise<{ x: number; y: number }>;

test("notices: a text and a call reach someone mid-walk as cards; ↑ answers; do-not-disturb keeps the count", async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const space = await useWorld("demo");
  await enter(page, await token(ANA), space, { ui: "new" });
  const bia = await browser.newPage();
  await enter(bia, await token(BIA), space, { ui: "new" });
  for (const p of [page, bia])
    await p.waitForFunction(() => (window as any).__hud.get().phone.loaded, null, { timeout: 30_000 });
  const biaUid = (await world(bia, (w) => w.myUid())) as number;
  const anaUid = (await world(page, (w) => w.myUid())) as number;
  await page.evaluate((u) => (window as any).__yutopia.phone.addContact(u), biaUid);
  await bia.evaluate((u) => (window as any).__yutopia.phone.addContact(u), anaUid);
  await bia.evaluate(() => (window as any).__yutopia.room.send("status", { status: "online" }));
  // the thread between them, and what Bia hasn't read yet
  await page.evaluate((u) => (window as any).__yutopia.phone.openThreadWith([u]), biaUid);
  await expect.poll(async () => (await ph(page))?.stack.at(-1)?.view, { timeout: 10_000 }).toBe("thread");
  const thread = Number((await ph(page)).stack.at(-1).arg);
  await world(page, (w) => w.togglePhone(false));

  // Bia walks (W held); her camera's mouse look as it was
  await bia.bringToFront();
  const looked = await world(bia, (w) => w.tp.mouseLook.looking);
  const before = await mePos(bia);
  await bia.keyboard.down("KeyW");

  // Ana texts her: a card over Bia's minimap — her phone stays away, she keeps walking
  await page.evaluate(([t, s]) => (window as any).__yutopia.phone.send(t, s), [thread, "card over the map?"] as const);
  await expect(bia.locator("[data-phone-card=text]")).toBeVisible({ timeout: 10_000 });
  await expect(bia.locator("[data-phone-card=text]")).toContainText("card over the map?");
  expect((await ph(bia)).open).toBe(false);
  await expect(bia.locator("[data-phone-mark]")).toBeVisible();
  expect(Number(await bia.locator("[data-phone-mark]").getAttribute("data-phone-mark"))).toBeGreaterThan(0);
  await expect
    .poll(async () => {
      const at = await mePos(bia);
      return Math.hypot(at.x - before.x, at.y - before.y);
    })
    .toBeGreaterThan(1);
  expect(await world(bia, (w) => w.tp.mouseLook.looking)).toBe(looked);
  // (gone in 5 s)
  await expect(bia.locator("[data-phone-card=text]")).toHaveCount(0, { timeout: 8000 });

  // Ana calls: a card that stays while it rings; still walking, the phone still away
  await page.evaluate((u) => (window as any).__yutopia.phone.calls.start([u]), biaUid);
  await expect(bia.locator("[data-phone-callcard]")).toBeVisible({ timeout: 10_000 });
  expect((await ph(bia)).open).toBe(false);
  expect((await hudPhone(bia)).ringing).toBe(true);
  await bia.keyboard.up("KeyW");
  // ↑ answers it: live for both, Bia's phone at her ear, no screen
  await bia.keyboard.press("ArrowUp");
  await expect.poll(async () => (await ph(page))?.call?.phase, { timeout: 10_000 }).toBe("live");
  await expect(bia.locator("[data-phone-callcard]")).toHaveCount(0);
  expect((await ph(bia)).open).toBe(false);
  await page.waitForFunction(
    (uid) => {
      let out = "";
      (window as any).__yutopia.room.state.players.forEach((p: any) => {
        if (p.uid === uid) out = p.phone;
      });
      return out === "call";
    },
    biaUid,
    { timeout: 10_000 },
  );
  await page.evaluate(() => (window as any).__yutopia.phone.calls.hangup());
  await expect.poll(async () => (await ph(bia))?.call?.phase ?? "ended", { timeout: 10_000 }).toBe("ended");

  // do-not-disturb: a text shows no card, only the count; a call doesn't ring — missed at once
  await bia.evaluate(() => (window as any).__yutopia.room.send("status", { status: "dnd" }));
  await bia.waitForFunction(() => (window as any).__hud.get().me?.status === "dnd", null, { timeout: 10_000 });
  await expect.poll(async () => (await hudPhone(bia)).quiet, { timeout: 5000 }).toBe(true);
  const count = (await hudPhone(bia)).badge as number;
  await page.evaluate(([t, s]) => (window as any).__yutopia.phone.send(t, s), [thread, "quiet one"] as const);
  await expect.poll(async () => (await hudPhone(bia)).badge, { timeout: 10_000 }).toBeGreaterThan(count);
  await expect(bia.locator("[data-phone-card]")).toHaveCount(0);
  await page.waitForTimeout(400);
  await page.evaluate((u) => (window as any).__yutopia.phone.calls.start([u]), biaUid);
  await expect.poll(async () => (await ph(page))?.call?.end, { timeout: 10_000 }).toBe("missed");
  await expect(bia.locator("[data-phone-callcard]")).toHaveCount(0);
  expect((await hudPhone(bia)).ringing).toBe(false);
  await bia.evaluate(() => (window as any).__yutopia.room.send("status", { status: "online" }));
  await bia.close();
});
