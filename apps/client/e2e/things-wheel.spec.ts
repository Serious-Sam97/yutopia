// Plan 140 — the second wheel (RDR2's): Tab held, R turns the weapon wheel to it and back; a sector by its number,
// Q/E through it; let go of Tab and it's done — an outfit put on (busy "dress": the spin, for everyone), the hat off
// and back on from the outfit (the outfit keeps it). Ana's look and outfits put back after.
import { expect, request } from "@playwright/test";
import { HAND_SLOT, QUICK_SLOT } from "@yutopia/shared/inventory";
import { BOARD_ITEMS } from "@yutopia/shared/skate/spec";
import { ANA, API, BIA, enter, test, token, useWorld } from "./helpers";

const me = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const w = (window as any).__yutopia;
    const p = w.room?.state.players.get(w.room.sessionId);
    return {
      top: p?.avatar ? JSON.parse(p.avatar).top : "",
      hat: p?.avatar ? JSON.parse(p.avatar).accessory : "",
      busy: p?.busy ?? "",
    };
  });

test("the second wheel: R to it, an outfit put on with the spin (seen by Bia), the hat off and back, R back to weapons", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ta = await token(ANA);
  const s = await useWorld("demo");
  const api = await request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${ta}`, Accept: "application/json" },
  });
  const before = (await (await api.get(`${API}/api/avatar`)).json()).avatar;
  // (two outfits: Everyday in a tee, Party in a hoodie — both with a beanie)
  await api.put(`${API}/api/avatar`, {
    data: {
      ...before,
      top: "tee",
      accessory: "beanie",
      outfits: [
        { name: "Everyday", look: { top: "tee", accessory: "beanie" } },
        { name: "Party", look: { top: "hoodie", accessory: "beanie" } },
      ],
      outfit: 0,
    },
  });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  let bia: import("@playwright/test").Page | null = null;
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await enter(page, ta, s, { ui: "new" });
    await expect.poll(async () => (await me(page)).top, { timeout: 20_000 }).toBe("tee");
    // Bia beside her, to see the spin: Ana's person on her screen watched for it
    bia = await (await browser.newContext({ viewport: { width: 960, height: 600 } })).newPage();
    await enter(bia, await token(BIA), s);
    const anaSid = (await page.evaluate(() => (window as any).__yutopia.room.sessionId)) as string;
    await page.evaluate(() => (window as any).__yutopia.teleport({ x: -240, y: -22, level: 0 }));
    await bia.evaluate(() => (window as any).__yutopia.teleport({ x: -237, y: -22, level: 0 }));
    await bia.waitForFunction((id) => !!(window as any).__yutopia.tp?.people3?.get(id), anaSid, { timeout: 30_000 });
    await bia.evaluate((id) => {
      const w = window as any;
      w.__spun = false;
      setInterval(() => {
        const p = w.__yutopia.tp?.people3?.get(id);
        if (p && p.spinAt >= 0) w.__spun = true;
      }, 20);
    }, anaSid);

    // Tab held: the weapon wheel; R: the second wheel in its place
    await page.keyboard.down("Tab");
    await expect(page.locator("[data-lamp-wheel]")).toBeVisible({ timeout: 3_000 });
    await page.keyboard.press("KeyR");
    await expect(page.locator("[data-things-wheel]")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator("[data-lamp-wheel]")).toHaveCount(0);
    await expect(page.locator("[data-thing-sector]")).toHaveCount(8);
    // Clothes (1): Q/E starts on what's worn; E to Party
    await page.keyboard.press("Digit1");
    await expect(page.locator("[data-thing-pick]")).toHaveAttribute("data-thing-pick", "outfit:0", { timeout: 10_000 });
    await page.keyboard.press("KeyE");
    await expect(page.locator("[data-thing-pick]")).toHaveAttribute("data-thing-pick", "outfit:1");
    // (the outfits pictured on her)
    await expect(page.locator("[data-thing-pick] img")).toBeVisible({ timeout: 20_000 });
    // (THINGS_SHOT=dir: stills of the wheel — Clothes, then each sector pointed)
    const shots = process.env.THINGS_SHOT;
    if (shots) {
      await page.waitForTimeout(600);
      await page.screenshot({ path: `${shots}/things-clothes.png` });
      for (const [k, d] of [
        ["wear", "Digit2"],
        ["gear", "Digit5"],
      ]) {
        await page.keyboard.press(d);
        await page.waitForTimeout(300);
        await page.screenshot({ path: `${shots}/things-${k}.png` });
      }
      await page.keyboard.press("Digit1");
      await expect(page.locator("[data-thing-pick]")).toHaveAttribute("data-thing-pick", "outfit:1");
    }
    await page.keyboard.up("Tab");
    await expect(page.locator("[data-things-wheel]")).toHaveCount(0);
    // the spin (busy "dress", seen by everyone), then the hoodie
    await expect.poll(async () => (await me(page)).busy, { timeout: 5_000, intervals: [50] }).toBe("dress");
    await expect.poll(async () => (await me(page)).top, { timeout: 10_000 }).toBe("hoodie");
    // …and Bia saw her spin into it
    await expect.poll(() => bia?.evaluate(() => (window as any).__spun), { timeout: 10_000 }).toBe(true);
    await bia.context().close();
    bia = null;
    await expect.poll(async () => (await (await api.get(`${API}/api/avatar`)).json()).avatar.outfit).toBe(1);

    // Wear (2): the hat off — the outfit keeps it — then back on from it
    const hat = async () => {
      await page.keyboard.down("Tab");
      await expect(page.locator("[data-lamp-wheel]")).toBeVisible({ timeout: 3_000 });
      await page.keyboard.press("KeyR");
      await expect(page.locator("[data-things-wheel]")).toBeVisible({ timeout: 5_000 });
      await page.keyboard.press("Digit2");
      await expect(page.locator("[data-thing-pick]")).toHaveAttribute("data-thing-pick", "wear:accessory");
      await page.keyboard.up("Tab");
    };
    await page.waitForTimeout(2_200); // (the server takes a look every 2 s; the latest's kept, but let it land)
    await hat();
    await expect.poll(async () => (await me(page)).hat, { timeout: 10_000 }).toBe("none");
    expect((await (await api.get(`${API}/api/avatar`)).json()).avatar.outfits[1].look.accessory).toBe("beanie");
    await page.waitForTimeout(2_200);
    await hat();
    await expect.poll(async () => (await me(page)).hat, { timeout: 10_000 }).toBe("beanie");

    // R twice: weapons, things, weapons — it opens on weapons each time
    await page.keyboard.down("Tab");
    await expect(page.locator("[data-lamp-wheel]")).toBeVisible({ timeout: 3_000 });
    await page.keyboard.press("KeyR");
    await expect(page.locator("[data-things-wheel]")).toBeVisible();
    await page.keyboard.press("KeyR");
    await expect(page.locator("[data-lamp-wheel]")).toBeVisible();
    await expect(page.locator("[data-things-wheel]")).toHaveCount(0);
    await page.keyboard.up("Tab");
    expect(errors).toEqual([]);
  } finally {
    await bia
      ?.context()
      .close()
      .catch(() => {});
    await api.put(`${API}/api/avatar`, {
      data: { ...before, outfits: before.outfits ?? [], outfit: before.outfit ?? 0 },
    });
  }
});

// The pack's things from the wheel: milk drunk, the first aid (used, or said she's well), the umbrella into the left
// hand and back to a pocket, a board into the hand and ridden — then a change of clothes refused on it. Ana's pack is
// backed up by the caller (tinker) and put back after: this gives her the things.
test("the second wheel's pack: milk, first aid, the umbrella in and out (a torch in hand too), a board ridden, no clothes on a board", async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const ta = await token(ANA);
  const s = await useWorld("demo");
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const board = BOARD_ITEMS[0];
  const api = await request.newContext({
    extraHTTPHeaders: { Authorization: `Bearer ${ta}`, Accept: "application/json" },
  });
  const before = (await (await api.get(`${API}/api/avatar`)).json()).avatar;
  await api.put(`${API}/api/avatar`, { data: { ...before, accessory: "beanie" } });
  const inv = () =>
    page.evaluate(() => (window as any).__dark?.inv as { hand: { id: string } | null; pockets: any[]; quick: any[] });
  const n = async (id: string) => {
    const v = await inv();
    return [...v.pockets, ...v.quick, v.hand].reduce((a, it) => a + (it?.id === id ? (it.n ?? 1) : 0), 0);
  };
  const feed = () =>
    page.evaluate(() =>
      (window as any).__hud
        .get()
        .lamp.feed.map((f: any) => f.text)
        .join(" | "),
    );
  // (Tab held till the weapon wheel, R, a sector by its number, Q/E till `key` is pointed, let go)
  const take = async (digit: string, key: string) => {
    await page.keyboard.down("Tab");
    await expect(page.locator("[data-lamp-wheel]")).toBeVisible({ timeout: 3_000 });
    await page.keyboard.press("KeyR");
    await expect(page.locator("[data-things-wheel]")).toBeVisible({ timeout: 5_000 });
    await page.keyboard.press(digit);
    for (let i = 0; i < 6; i++) {
      if ((await page.locator("[data-thing-pick]").getAttribute("data-thing-pick")) === key) break;
      await page.keyboard.press("KeyE");
    }
    await expect(page.locator("[data-thing-pick]")).toHaveAttribute("data-thing-pick", key);
    await page.keyboard.up("Tab");
    await expect(page.locator("[data-things-wheel]")).toHaveCount(0);
  };
  try {
    await enter(page, ta, s, { ui: "new" });
    await page.waitForFunction(() => !!(window as any).__dark?.inv, null, { timeout: 30_000 });
    await page.evaluate(() => (window as any).__yutopia.room.send("arms:draw", { slot: -1 }));
    const uid = (await page.evaluate(() => {
      const y = (window as any).__yutopia;
      return y.room.state.players.get(y.room.sessionId).uid;
    })) as number;
    for (const [item, k] of [
      ["milk", 1],
      ["aid", 1],
      ["umbrella", 1],
      [board, 1],
    ] as const) {
      await page.evaluate(
        ([u, i, c]) => (window as any).__yutopia.room.send("mod:give", { item: i, n: c, userId: u }),
        [uid, item, k] as const,
      );
      await expect.poll(() => n(item), { timeout: 5_000 }).toBeGreaterThan(0);
    }

    // milk: drunk
    const milk = await n("milk");
    await take("Digit3", "eat:milk");
    await expect.poll(() => n("milk"), { timeout: 5_000 }).toBe(milk - 1);
    // first aid: used when hurt, else said she's well and kept
    const aid = await n("aid");
    await take("Digit4", "aid");
    await expect
      .poll(async () => (await n("aid")) === aid - 1 || /health|saúde/i.test(await feed()), { timeout: 5_000 })
      .toBe(true);
    // the umbrella: to the left hand, then back to a pocket
    await take("Digit5", "umbrella");
    await expect.poll(async () => (await inv()).hand?.id ?? "", { timeout: 5_000 }).toBe("umbrella");
    await take("Digit5", "umbrella");
    await expect.poll(async () => (await inv()).hand?.id ?? "", { timeout: 5_000 }).toBe("");
    expect(await n("umbrella")).toBe(1);
    // the umbrella in a quick slot and a torch in the hand (it can't go to a quick slot: no swap) — the torch to a pocket
    // first, the umbrella into the hand
    await page.evaluate((q) => {
      const y = (window as any).__yutopia;
      const v = (window as any).__dark.inv;
      y.room.send("dark:move", { from: v.pockets.findIndex((it: any) => it?.id === "umbrella"), to: q });
    }, QUICK_SLOT + 2);
    await expect.poll(async () => (await inv()).quick[2]?.id ?? "", { timeout: 5_000 }).toBe("umbrella");
    await page.evaluate(
      (u) => (window as any).__yutopia.room.send("mod:give", { item: "torch", n: 1, userId: u }),
      uid,
    );
    await expect.poll(() => n("torch"), { timeout: 5_000 }).toBe(1);
    await page.evaluate((h) => {
      const y = (window as any).__yutopia;
      const v = (window as any).__dark.inv;
      y.room.send("dark:move", { from: v.pockets.findIndex((it: any) => it?.id === "torch"), to: h });
    }, HAND_SLOT);
    await expect.poll(async () => (await inv()).hand?.id ?? "", { timeout: 5_000 }).toBe("torch");
    await take("Digit5", "umbrella");
    await expect.poll(async () => (await inv()).hand?.id ?? "", { timeout: 5_000 }).toBe("umbrella");
    expect((await inv()).pockets.some((it) => it?.id === "torch")).toBe(true);
    // a board: in hand (the umbrella's way) and ridden
    await take("Digit6", `board:${board}`);
    await expect.poll(async () => (await inv()).hand?.id ?? "", { timeout: 5_000 }).toBe(board);
    await expect
      .poll(() => page.evaluate(() => !!(window as any).__yutopia.skateRide?.riding()), { timeout: 8_000 })
      .toBe(true);
    // on it: no change of clothes — said why
    await page.waitForTimeout(400);
    await take("Digit2", "wear:accessory");
    await expect.poll(feed, { timeout: 5_000 }).toMatch(/board|skate/i);
    expect(errors).toEqual([]);
  } finally {
    await api.put(`${API}/api/avatar`, { data: before });
  }
});
