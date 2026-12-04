import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { Client, type Room } from "colyseus.js";

// Life on the Grounds (docs/plan/27, phase 6): the guard on his round (plan 143: the cars that drove themselves gone). YUTOPIA_LIFE_FAST: a trip in seconds.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
process.env.YUTOPIA_LIFE_FAST = "1";

const PORT = 30600 + Math.floor(Math.random() * 100); // (its own hundred: no two files share one — they run at once)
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
async function waitFor(fn: () => boolean, ms = 5000) {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error("timeout");
    await sleep(20);
  }
}
// the ground floor's coords are the building's less (−60, −10)

test("the guard walks his round", async () => {
  const a = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: 7,
    token: "dev:31:P31:member,builder",
  });
  rooms.push(a);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const g = (): any => a.state.npcs?.get("guard");
  await waitFor(() => !!a.state.npcs?.get("guard"));
  const x0 = g().x;
  const y0 = g().y;
  assert.equal(g().level, 0);
  await sleep(1500);
  assert.ok(Math.hypot(g().x - x0, g().y - y0) > 0.5 || g().a === 0, "he walks (or stops to look out)");
  // (plan 143: no car drives itself any more — the visitor's, the shuttle, the plough gone)
  for (const id of ["visitor", "shuttle", "plough", "bus", "traffic"]) assert.ok(!a.state.vehicles?.get(id), id);
});

test("the guard's shift: at his post by day, out of the gatehouse's door to the fence after dark, back in at dawn", async () => {
  const a = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: 7,
    token: "dev:92:P92:member,admin",
  });
  rooms.push(a);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const g = (): any => a.state.npcs?.get("guard");
  const at = () => ({ x: g().x, z: g().y });
  const inGatehouse = () => at().x > -34 && at().x < -29 && at().z > -367 && at().z < -361;
  await waitFor(() => !!a.state.npcs?.get("guard"));
  // midday: at his post, standing
  a.send("mod:hour", { h: 12 });
  await waitFor(() => inGatehouse(), 30_000);
  await sleep(400);
  assert.ok(inGatehouse(), `at his post by day: ${JSON.stringify(at())}`);
  // night: out of the door (walking past it, not appearing on the round)
  a.send("mod:hour", { h: 22 });
  await waitFor(() => !inGatehouse(), 5000);
  const first = at();
  assert.ok(Math.hypot(first.x - -36, first.z - -364) < 4, `out by the door first: ${JSON.stringify(first)}`);
  await waitFor(() => Math.abs(at().z - -357) < 0.5 && Math.abs(at().x - -36) > 3, 10_000);
  // morning: home the shorter way, in at the door, to his post
  a.send("mod:hour", { h: 9 });
  await waitFor(() => inGatehouse(), 60_000);
  a.send("mod:hour", { h: null });
});
