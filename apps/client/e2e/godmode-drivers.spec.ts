/* biome-ignore-all lint/suspicious/noExplicitAny: e2e reads the world's window test hooks */

import { writeFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { buildLanes, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { WAYS } from "@yutopia/shared/grounds";
import type { NpcDef } from "@yutopia/shared/npc";
import { ANA, API, loaded, makeDraft, test, token } from "./helpers";

// NPC drivers (docs/plan/143-npc-drivers.md) on the dev stack, as Ana in God mode by the church: one of the cast (made
// for this) placed, made a driver, church-car-0 picked as their car by a click; published — they walk to it, get in
// (drawn sat at its wheel, their walking body hidden) and drive off; rolled back — out of it, gone. Its own draft and
// its own NPC deleted after, the town's cars put home; the world's fixture and Ana's other drafts left alone.
test.use({ launchOptions: { args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] } });
const CAR = { id: "church-car-0", x: 418, z: -452 };
const AT = { x: 413, z: -447 };
const god = (page: Page) => page.evaluate(() => (window as any).__hud.get().god);
const toScreen = (page: Page, gx: number, gz: number) =>
  page.evaluate(
    ([x, z]) => {
      const y = (window as any).__yutopia;
      const t = y.tp;
      const f = t.groundsFrame();
      const v = t.camera.position
        .clone()
        .set(x, y.G.terrainAt(x, z) + f.y + 0.2, z)
        .project(t.camera);
      const r = t.renderer.domElement.getBoundingClientRect();
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    },
    [gx, gz],
  );
/** A still of the car from its side, through a camera of its own (the game camera can't be steered from here). */
const still = async (page: Page, vid: string, path: string) => {
  const url = await page.evaluate((id) => {
    const y = (window as any).__yutopia;
    const t = y.tp;
    const l = y.cars.live.get(id);
    if (!l) return "";
    const p = l.model.root.getWorldPosition(t.camera.position.clone());
    // (its heading as the server has it: atan2(z, x) of its nose)
    const a = Number(y.room.state.vehicles.get(id)?.a ?? 0);
    const cam = t.camera.clone();
    // (its left side, a little ahead, eye height: in through the driver's window)
    cam.position.set(p.x + Math.cos(a) * 2 - Math.sin(a) * 5, p.y + 1.7, p.z + Math.sin(a) * 2 + Math.cos(a) * 5);
    cam.lookAt(p.x, p.y + 1, p.z);
    t.renderer.render(t.scene, cam);
    return t.renderer.domElement.toDataURL("image/png");
  }, vid);
  if (url) writeFileSync(path, Buffer.from(url.split(",")[1], "base64"));
};
const json = (tok: string) => ({
  Authorization: `Bearer ${tok}`,
  Accept: "application/json",
  "Content-Type": "application/json",
});

test("God mode's drivers: one made a driver, their car picked by a click; published, at its wheel and away; rolled back", async ({
  page,
}) => {
  test.setTimeout(300_000);
  page.on("pageerror", (e) => console.log(`[page error] ${e.stack ?? e.message}`));
  const tok = await token(ANA);
  const made = (await (
    await fetch(`${API}/api/admin/npcs`, {
      method: "POST",
      headers: json(tok),
      body: JSON.stringify({ npc: { name: "E2E Dan", behaviour: { type: "stand", talk: "never" } } }),
    })
  ).json()) as { npc: NpcDef };
  const key = made.npc.key;
  const id = `place:${key}`;
  const vid = `car:${CAR.id}`;
  const draftId = await makeDraft(tok, "e2e: drivers");
  let rev0 = -1;
  try {
    await page.addInitScript((t) => {
      localStorage.setItem("yutopia:token", t);
      const k = "yutopia:prefs";
      const p = JSON.parse(localStorage.getItem(k) ?? "{}");
      localStorage.setItem(k, JSON.stringify({ ...p, quality: "low", view: "3p", cam3p: "chase" }));
    }, tok);
    await page.goto("/");
    await page.waitForFunction(() => (window as any).__hud?.get().phase === "ready", null, { timeout: 120_000 });
    await loaded(page);
    await page.evaluate((p) => (window as any).__yutopia.teleport(p), { x: AT.x - 6, y: AT.z + 6, level: 0 });
    await page.waitForTimeout(3000);
    await loaded(page);
    rev0 = await page.evaluate(() => (window as any).__yutopia.room.state.groundsRev);
    // (church-car-0 parked at its home — a driver's car)
    expect(await page.evaluate((v) => !(window as any).__yutopia.room.state.vehicles.get(v), vid)).toBe(true);
    await page.keyboard.press("o");
    await expect.poll(() => god(page).then((g) => g.on && g.loaded), { timeout: 20_000 }).toBe(true);
    await page.mouse.move(640, 400);
    for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -240);
    await page.waitForTimeout(2000);
    await page.keyboard.press("n");
    await expect(page.locator(`[data-god-npc="${key}"]`)).toBeVisible({ timeout: 15_000 });
    await page.locator(`[data-god-npc="${key}"]`).click();
    const p0 = await toScreen(page, AT.x, AT.z);
    await page.mouse.move(p0.x, p0.y);
    await page.waitForTimeout(800);
    await page.mouse.click(p0.x, p0.y);
    await expect
      .poll(() =>
        page.evaluate((k) => (window as any).__yutopia.god.draftNow().npcs?.add?.find((p: any) => p.key === k), key),
      )
      .toMatchObject({ key, level: 0 });

    // a driver: the panel's driver section; their car picked by a click on it
    await page.locator('[data-god-npc-type="drive"]').click();
    await expect(page.locator("[data-god-npc-driver]")).toBeVisible();
    await page.locator("[data-god-npc-pick-car]").click();
    await expect.poll(() => god(page).then((g) => g.npcs.step)).toBe("car");
    const pc = await toScreen(page, CAR.x, CAR.z);
    await page.mouse.click(pc.x, pc.y);
    await expect
      .poll(() =>
        page.evaluate((k) => (window as any).__yutopia.god.draftNow().npcs.add.find((p: any) => p.key === k), key),
      )
      .toMatchObject({ type: "drive", car: CAR.id });
    await expect.poll(() => god(page).then((g) => g.npcs.step)).toBe("");
    await page.screenshot({ path: "test-results/godmode-drivers-panel.png" });

    // published
    await expect.poll(() => god(page).then((g) => g.save), { timeout: 15_000 }).toBe("saved");
    await page.evaluate(
      (d) => (window as any).__yutopia.room.send("god:publish", { draftId: d, note: "e2e: drivers" }),
      draftId,
    );
    await expect
      .poll(() => page.evaluate(() => (window as any).__yutopia.room.state.groundsRev), { timeout: 20_000 })
      .toBeGreaterThan(rev0);
    await page.keyboard.press("o");
    await expect.poll(() => god(page).then((g) => g.on), { timeout: 10_000 }).toBe(false);

    // to the car, in: the car out on the road, its wheel "*", Dan's `car` it — drawn sat in it, not walking
    await expect
      .poll(() => page.evaluate((i) => (window as any).__yutopia.room.state.npcs.get(i)?.car ?? "", id), {
        timeout: 60_000,
      })
      .toBe(vid);
    expect(
      await page.evaluate(
        (v) => String((window as any).__yutopia.room.state.vehicles.get(v)?.seats).split("|")[0],
        vid,
      ),
    ).toBe("*");
    await expect
      .poll(() => page.evaluate((i) => (window as any).__yutopia.cars.seatedIds().has(i), id), { timeout: 10_000 })
      .toBe(true);
    await expect
      .poll(() => page.evaluate(([v, i]) => !!(window as any).__yutopia.cars.live.get(v)?.people.has(i), [vid, id]), {
        timeout: 10_000,
      })
      .toBe(true);
    await page.waitForTimeout(1500);
    await still(page, vid, "test-results/godmode-drivers-in.png");
    // and away: a good way from its home
    await expect
      .poll(
        () =>
          page.evaluate(
            ([v, x, z]) => {
              const c = (window as any).__yutopia.room.state.vehicles.get(v);
              return c ? Math.hypot(c.x - (x as number), c.z - (z as number)) : 0;
            },
            [vid, CAR.x, CAR.z],
          ),
        { timeout: 40_000 },
      )
      .toBeGreaterThan(20);
    await still(page, vid, "test-results/godmode-drivers-away.png");
    expect(await page.evaluate((i) => (window as any).__yutopia.cars.seatedIds().has(i), id)).toBe(true);
    await page.screenshot({ path: "test-results/godmode-drivers-view.png" });

    // rolled back: out of it, gone
    const rev1 = await page.evaluate(() => (window as any).__yutopia.room.state.groundsRev);
    await page.evaluate((r) => (window as any).__yutopia.room.send("god:rollback", { rev: r }), rev0);
    await expect
      .poll(() => page.evaluate(() => (window as any).__yutopia.room.state.groundsRev), { timeout: 20_000 })
      .toBeGreaterThan(rev1);
    rev0 = -1;
    await expect
      .poll(() => page.evaluate((i) => !!(window as any).__yutopia.room.state.npcs.get(i), id), { timeout: 15_000 })
      .toBe(false);
    await expect
      .poll(
        () => page.evaluate((v) => String((window as any).__yutopia.room.state.vehicles.get(v)?.seats ?? ""), vid),
        {
          timeout: 10_000,
        },
      )
      .not.toContain("*");
  } finally {
    // (each step caught: a failure in one leaves the next to run)
    if (rev0 >= 0)
      await page.evaluate((r) => (window as any).__yutopia.room.send("god:rollback", { rev: r }), rev0).catch(() => {});
    await page.waitForTimeout(3000).catch(() => {});
    await page.evaluate(() => (window as any).__yutopia.room.send("mod:cars", {})).catch(() => {});
    await page.waitForTimeout(1500).catch(() => {});
    await fetch(`${API}/api/admin/npcs/${key}`, { method: "DELETE", headers: json(tok) }).catch(() => {});
    await fetch(`${API}/api/admin/grounds/drafts/${draftId}`, { method: "DELETE", headers: json(tok) }).catch(() => {});
  }
});

test("a bus line's stops in the draft: a shelter at each, past the kerb, its front to the road (not published)", async ({
  page,
}) => {
  test.setTimeout(180_000);
  page.on("pageerror", (e) => console.log(`[page error] ${e.stack ?? e.message}`));
  const tok = await token(ANA);
  const made = (await (
    await fetch(`${API}/api/admin/npcs`, {
      method: "POST",
      headers: json(tok),
      body: JSON.stringify({ npc: { name: "E2E Bea", behaviour: { type: "stand", talk: "never" } } }),
    })
  ).json()) as { npc: NpcDef };
  const key = made.npc.key;
  const draftId = await makeDraft(tok, "e2e: shelters");
  // (two stops 120 m apart on the lane by the church)
  const g = buildLanes(WAYS);
  const at = nearestLane(g, 430, -440, 200);
  expect(at).toBeTruthy();
  const L = g.lanes[(at as { lane: number }).lane];
  const s0 = Math.min(L.r.len - 140, Math.max(10, (at as { s: number }).s));
  const stops = [pointOn(L.r, s0), pointOn(L.r, s0 + 120)].map((p) => ({ x: p.x, z: p.z, a: p.a }));
  try {
    await page.addInitScript((t) => {
      localStorage.setItem("yutopia:token", t);
      const k = "yutopia:prefs";
      const p = JSON.parse(localStorage.getItem(k) ?? "{}");
      localStorage.setItem(k, JSON.stringify({ ...p, quality: "low", view: "3p", cam3p: "chase" }));
    }, tok);
    await page.goto("/");
    await page.waitForFunction(() => (window as any).__hud?.get().phase === "ready", null, { timeout: 120_000 });
    await loaded(page);
    await page.evaluate((p) => (window as any).__yutopia.teleport(p), { x: stops[0].x, y: stops[0].z, level: 0 });
    await page.waitForTimeout(3000);
    await loaded(page);
    await page.keyboard.press("o");
    await expect.poll(() => god(page).then((g) => g.on && g.loaded), { timeout: 20_000 }).toBe(true);
    await expect.poll(() => god(page).then((g) => g.draft?.id)).toBe(draftId);
    // a shelter put down by hand by the second stop (where one would be laid), then the bus driver and their stops,
    // straight into the draft (their bus left out: drawn, not published) — the second stop takes the hand-put one, the
    // first has one laid
    await page.evaluate(
      ([k, st]) => {
        const y = (window as any).__yutopia;
        const at = y.G.busShelterSpot(st[1]);
        const god = y.god;
        const d = god.draftNow();
        god.change({
          ...d,
          things: {
            ...(d.things ?? {}),
            add: [...(d.things?.add ?? []), { key: `${k}-shelter`, kind: "shelter", ...at }],
          },
          npcs: {
            ...(d.npcs ?? {}),
            add: [...(d.npcs?.add ?? []), { key: k, x: st[0].x, z: st[0].z, a: 0, level: 0, type: "bus", stops: st }],
          },
        });
      },
      [key, stops] as const,
    );
    const shelters = () =>
      page.evaluate(
        (st) => {
          const G = (window as any).__yutopia.G;
          return st.map((s) => {
            const t = G.busShelterAt(s);
            const hit = t && G.STREET.find((u: any) => u.kind === "shelter" && Math.hypot(u.x - t.x, u.z - t.z) < 0.01);
            // (on the stop's right, off the road it's by)
            const side = t ? (t.x - s.x) * -Math.sin(s.a) + (t.z - s.z) * Math.cos(s.a) : 0;
            const on = t && G.wayAt(t.x, t.z, 0);
            return { key: hit?.key ?? null, side, onRoad: !!on && on.d < on.w.w / 2, x: t?.x, z: t?.z };
          });
        },
        stops,
      );
    await expect
      .poll(async () => (await shelters()).map((t) => t.key), { timeout: 10_000 })
      .toEqual([`street:bus:${key}:0`, `${key}-shelter`]);
    const laid = await shelters();
    for (const t of laid) {
      expect(t.side).toBeGreaterThan(0.5);
      expect(t.onRoad).toBe(false);
    }
    // its picture: from the road, a little back along it, through a camera of its own (still in God mode: the draft's
    // what's drawn)
    await page.waitForTimeout(2500);
    for (const [i, st] of stops.entries()) {
      const sh = laid[i] as { x: number; z: number };
      const url = await page.evaluate(
        ([s, h]) => {
          const y = (window as any).__yutopia;
          const t = y.tp;
          const f = t.groundsFrame();
          const gy = y.G.terrainAt(h.x, h.z) + f.y;
          const cam = t.camera.clone();
          cam.position.set(s.x - Math.cos(s.a) * 7, gy + 1.8, s.z - Math.sin(s.a) * 7);
          cam.lookAt(h.x, gy + 1.2, h.z);
          t.renderer.render(t.scene, cam);
          return t.renderer.domElement.toDataURL("image/png");
        },
        [st, sh] as const,
      );
      writeFileSync(`test-results/godmode-shelter-${i}.png`, Buffer.from(url.split(",")[1], "base64"));
    }
    // (and Church Street's mouth: Main's pavement no longer across its road, the corner lamp off it)
    const mouth = await page.evaluate(() => {
      const y = (window as any).__yutopia;
      const t = y.tp;
      const gy = y.G.terrainAt(420, -412) + t.groundsFrame().y;
      const cam = t.camera.clone();
      cam.position.set(404, gy + 5.5, -398);
      cam.lookAt(420, gy, -414);
      t.renderer.render(t.scene, cam);
      return t.renderer.domElement.toDataURL("image/png");
    });
    writeFileSync("test-results/church-mouth.png", Buffer.from(mouth.split(",")[1], "base64"));
    await page.evaluate(() => (window as any).__yutopia.god.undo());
  } finally {
    await page.keyboard.press("Escape").catch(() => {});
    await fetch(`${API}/api/admin/npcs/${key}`, { method: "DELETE", headers: json(tok) }).catch(() => {});
    await fetch(`${API}/api/admin/grounds/drafts/${draftId}`, { method: "DELETE", headers: json(tok) }).catch(() => {});
  }
});
