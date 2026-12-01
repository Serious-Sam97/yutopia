/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */
import { expect, type Page, request } from "@playwright/test";
import { ANA, API, BIA, enter, test, token, useWorld } from "./helpers";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md): a look is changed only at a wardrobe. Ana puts one down, walks up to it
// and changes her look on its screen — the wardrobe hers while she's at it (Bia can't take it, sees its doors open), the
// look saved in the API and seen by Bia at once; Cancel leaves it as it was. The wardrobe is taken away after.

const near = (page: Page) =>
  page.evaluate(() => {
    const w = (window as any).__yutopia;
    const me = w.meAt();
    return { x: Math.floor(me.x), y: Math.floor(me.y) };
  });

/** A wardrobe put down just ahead of Ana (an admin's build), facing her: its id. */
async function putWardrobe(page: Page): Promise<string> {
  const at = await near(page);
  await page.evaluate(
    (p) => (window as any).__yutopia.send("obj:put", { kind: "wardrobe", x: p.x - 1, y: p.y - 2, yaw: 0 }),
    at,
  );
  let id = "";
  await expect
    .poll(
      async () => {
        id = await page.evaluate((p) => {
          const w = (window as any).__yutopia;
          const o = w.model.allObjects().find((q: any) => q.kind === "wardrobe" && q.x === p.x - 1 && q.y === p.y - 2);
          return o?.id ?? "";
        }, at);
        return id;
      },
      { timeout: 10_000 },
    )
    .not.toBe("");
  return id;
}

/** At it: the menu's "Change my look" (walked up to it, the server's ok), the screen up and its stage drawn. */
async function useIt(page: Page, id: string) {
  await page.evaluate(
    (i) => (window as any).__yutopia.menu.doAct("changeLook", { type: "object", id: i }, "Wardrobe"),
    id,
  );
  await page.waitForFunction(() => (window as any).__hud.get().panel.kind === "wardrobe", null, { timeout: 20_000 });
  // (its look fetched from the API first — slower with a second browser loading its world)
  await expect(page.locator("canvas[data-cas-stage]")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-cas-done]")).toBeEnabled({ timeout: 30_000 });
}

test("at a wardrobe: the look screen, the wardrobe held, a new look saved and seen", async ({ browser }) => {
  test.setTimeout(180_000);
  const [ta, tb] = [await token(ANA), await token(BIA)];
  const s = await useWorld("demo");
  const api = await request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${ta}`, Accept: "application/json" },
  });
  const before = (await (await api.get(`${API}/api/avatar`)).json()).avatar;
  const ctx = { viewport: { width: 1440, height: 900 } };
  const ana = await (await browser.newContext(ctx)).newPage();
  const bia = await (await browser.newContext(ctx)).newPage();
  const errors: string[] = [];
  ana.on("pageerror", (e) => errors.push(e.message));
  let id = "";
  try {
    await enter(ana, ta, s);
    await enter(bia, tb, s);
    id = await putWardrobe(ana);
    await useIt(ana, id);
    const anaSid = await ana.evaluate(() => (window as any).__yutopia.room.sessionId);
    const anaUid = await ana.evaluate(() => (window as any).__yutopia.myUid());
    // (hers: its `u` — its doors drawn open for everyone — and she's busy at it)
    await expect
      .poll(() => bia.evaluate((i) => (window as any).__yutopia.model.getObject(i)?.props?.u ?? "", id))
      .toBe(anaSid);
    await expect
      .poll(() => bia.evaluate((u) => (window as any).__yutopia.personByUid(u)?.busy ?? "", anaUid))
      .toBe("wardrobe");
    // (Bia can't take it while she's at it)
    await bia.evaluate((i) => (window as any).__yutopia.send("wardrobe:use", { id: i }), id);
    await bia.waitForTimeout(1500);
    expect(await bia.evaluate(() => (window as any).__hud.get().panel.kind)).not.toBe("wardrobe");
    // the other body, the hair's colour, Done
    const next = before.gender === "feminine" ? "masculine" : "feminine";
    await ana.click(`[data-cas-gender=${next}]`);
    await ana.click("[data-cas-tab=hair]");
    const colour = before.hairColor === "#d9b26a" ? "#6e7b3a" : "#d9b26a";
    await ana.click(`[data-cas-colour="${colour}"]`);
    await ana.click("[data-cas-done]");
    await ana.waitForFunction(() => !(window as any).__hud.get().panel.kind, null, { timeout: 20_000 });
    const look = () =>
      bia.evaluate((uid) => JSON.parse((window as any).__yutopia.personByUid(uid)?.avatar ?? "{}"), anaUid);
    await expect.poll(async () => (await look()).gender, { timeout: 8000 }).toBe(next);
    expect((await look()).hairColor).toBe(colour);
    const saved = (await (await api.get(`${API}/api/avatar`)).json()).avatar;
    expect(saved.gender).toBe(next);
    expect(saved.hairColor).toBe(colour);
    // (let go: free, its doors shut)
    await expect
      .poll(() => bia.evaluate((i) => (window as any).__yutopia.model.getObject(i)?.props?.u ?? "", id))
      .toBe("");
    expect(errors).toEqual([]);
  } finally {
    if (id) await ana.evaluate((i) => (window as any).__yutopia.send("obj:remove", { id: i }), id).catch(() => {});
    await api.put(`${API}/api/avatar`, {
      data: { ...before, outfits: before.outfits ?? [], outfit: before.outfit ?? 0 },
    });
  }
});

test("at a wardrobe: Cancel (asked first) leaves the look as it was", async ({ browser }) => {
  test.setTimeout(150_000);
  const ta = await token(ANA);
  const s = await useWorld("demo");
  const api = await request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${ta}`, Accept: "application/json" },
  });
  const before = (await (await api.get(`${API}/api/avatar`)).json()).avatar;
  const ana = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  let id = "";
  try {
    await enter(ana, ta, s);
    id = await putWardrobe(ana);
    await useIt(ana, id);
    await ana.click("[data-cas-tab=clothes]");
    const other = before.top === "hoodie" ? "tee" : "hoodie";
    await ana.click(`[data-cas-opt=${other}]`);
    await ana.keyboard.press("Escape");
    await expect(ana.getByRole("alertdialog")).toBeVisible();
    await ana.click("[data-cas-leave]");
    await ana.waitForFunction(() => !(window as any).__hud.get().panel.kind, null, { timeout: 10_000 });
    const mine = await ana.evaluate(() => {
      const w = (window as any).__yutopia;
      return JSON.parse(w.personByUid(w.myUid())?.avatar ?? "{}").top;
    });
    expect(mine).toBe(before.top);
    expect((await (await api.get(`${API}/api/avatar`)).json()).avatar.top).toBe(before.top);
  } finally {
    if (id) await ana.evaluate((i) => (window as any).__yutopia.send("obj:remove", { id: i }), id).catch(() => {});
    await api.put(`${API}/api/avatar`, {
      data: { ...before, outfits: before.outfits ?? [], outfit: before.outfit ?? 0 },
    });
  }
});

test("at a wardrobe: Vestir… takes it too; taken away, the screen closes", async ({ browser }) => {
  test.setTimeout(150_000);
  const ta = await token(ANA);
  const s = await useWorld("demo");
  const ana = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors: string[] = [];
  ana.on("pageerror", (e) => errors.push(e.message));
  let id = "";
  try {
    await enter(ana, ta, s);
    id = await putWardrobe(ana);
    const u = () => ana.evaluate((i) => (window as any).__yutopia.model.getObject(i)?.props?.u ?? "", id);
    const sid = await ana.evaluate(() => (window as any).__yutopia.room.sessionId);
    // (the outfits' picker: the wardrobe hers while it's up — its doors open —, let go when it's closed)
    await ana.evaluate(
      (i) => (window as any).__yutopia.menu.doAct("wearOutfit", { type: "object", id: i }, "Wardrobe"),
      id,
    );
    await ana.waitForFunction(() => (window as any).__hud.get().panel.kind === "outfits", null, { timeout: 20_000 });
    await expect.poll(u).toBe(sid);
    // (its small list drawn — its code lazy — before Esc)
    await expect(ana.getByRole("dialog")).toBeVisible({ timeout: 15_000 });
    await ana.keyboard.press("Escape");
    await ana.waitForFunction(() => !(window as any).__hud.get().panel.kind, null, { timeout: 10_000 });
    await expect.poll(u).toBe("");
    // (the look screen up, the wardrobe taken away under it: the server lets it go, the screen closes)
    await useIt(ana, id);
    await ana.evaluate((i) => (window as any).__yutopia.send("obj:remove", { id: i }), id);
    id = "";
    await ana.waitForFunction(() => !(window as any).__hud.get().panel.kind, null, { timeout: 10_000 });
    await expect
      .poll(() =>
        ana.evaluate(() => (window as any).__yutopia.personByUid((window as any).__yutopia.myUid())?.busy ?? ""),
      )
      .toBe("");
    expect(errors).toEqual([]);
  } finally {
    if (id) await ana.evaluate((i) => (window as any).__yutopia.send("obj:remove", { id: i }), id).catch(() => {});
  }
});
