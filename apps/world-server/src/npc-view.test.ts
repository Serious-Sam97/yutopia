import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { Client, type Room } from "colyseus.js";

// Who's sent which NPCs (docs/plan/161-the-frame-budget.md phase 2, features/npc-view.ts): a member those near them,
// Vortex and the fence wherever they are; an admin in God mode everyone. (The other tests run with
// YUTOPIA_NPC_VIEW=all — they test what the NPCs do, not where: this one tests the distance.)
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_NPC_VIEW = "near";

const PORT = 31800 + Math.floor(Math.random() * 100);
let server: { gracefullyShutdown: (exit?: boolean) => Promise<void> };
const rooms: Room[] = [];
before(async () => {
  const { startWorldServer } = await import("./server.ts");
  server = await startWorldServer(PORT);
});
after(async () => {
  for (const r of rooms) await r.leave(true).catch(() => {});
  await server.gracefullyShutdown(false);
});
async function waitFor(fn: () => boolean, ms = 8000) {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error("timeout");
    await sleep(20);
  }
}
async function join(uid: number, role: string) {
  const r = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: 951,
    token: `dev:${uid}:P${uid}:${role}`,
  });
  rooms.push(r);
  r.onMessage("snap", () => {});
  r.onMessage("*", () => {});
  await waitFor(() => r.state.players?.size > 0 && r.state.npcs?.size > 0);
  return r;
}
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const ids = (r: Room): string[] => [...((r.state as any).npcs?.keys() ?? [])];

test("a member's sent the NPCs near them and Vortex and the fence; an admin in God mode everyone", async () => {
  const m = await join(91, "member");
  const a = await join(92, "admin");
  a.send("god:enter", {});
  // (God mode's everyone, the member's a few views later)
  await sleep(1200);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const me = (m.state as any).players.get(m.sessionId);
  const all = ids(a);
  const near = ids(m);
  assert.ok(all.length > 0, "the admin in God mode sees NPCs");
  assert.ok(near.length <= all.length, `the member's ${near.length} ≤ the admin's ${all.length}`);
  for (const id of near) {
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    const n = (m.state as any).npcs.get(id);
    if (id === "vortex" || id === "crook:fence" || n.car) continue;
    const d = Math.hypot(n.x - me.x, n.y - me.y);
    assert.ok(d < 340, `${id} sent at ${Math.round(d)} m`);
  }
  for (const id of ["vortex", "crook:fence"])
    if (all.includes(id)) assert.ok(near.includes(id), `${id}'s sent wherever they are`);
  // (every NPC within 300 m of the member, as the admin's copy has them, is the member's too)
  for (const id of all) {
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    const n = (a.state as any).npcs.get(id);
    if (Math.hypot(n.x - me.x, n.y - me.y) < 280) assert.ok(near.includes(id), `${id} near, sent`);
  }
  console.log(`member ${near.length} of ${all.length}`);
});

test("sent and taken back as they come and go: the client's copy stays whole (no refId lost)", async () => {
  const errs: string[] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => {
    errs.push(a.map(String).join(" "));
  };
  try {
    const m = await join(93, "member,builder");
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    const me = () => (m.state as any).players.get(m.sessionId);
    // (up and whole, as animals.test.ts: a teleport takes a body that's standing)
    m.send("dark:hello", {});
    m.send("mod:refill", {});
    await waitFor(() => me().hp >= 100);
    const home = { x: me().x, y: me().y };
    for (const to of [{ x: 400, y: -405 }, home, { x: 400, y: -405 }, { x: -24, y: 18 }, { x: 400, y: -380 }, home]) {
      m.send("teleport", { to: { ...to, level: 0 } });
      // (wherever it put me — the nearest place to stand)
      await sleep(1500);
      console.log(`to ${to.x},${to.y} → ${Math.round(me().x)},${Math.round(me().y)}: ${ids(m).length} NPCs`);
    }
  } finally {
    console.error = was;
  }
  const bad = errs.filter((e) => /refId/.test(e));
  assert.equal(bad.length, 0, bad.slice(0, 3).join(" | "));
});
