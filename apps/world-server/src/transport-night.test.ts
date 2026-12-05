import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { heightAt } from "@yutopia/shared/grounds";
import { JOBS, type MoneyNote } from "@yutopia/shared/jobs";
import type { TransportView } from "@yutopia/shared/transport";
import { Client, type Room } from "colyseus.js";

// (docs/plan/168-transport-in-depth.md phase 3, F1a) No dock hand at night: a truck backed into the bay with a load on
// pallets is told so, nothing's loaded by itself — the run's card says to take the forklift.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
process.env.YUTOPIA_DOCK_HAND_MS = "200";
// (no hour at which there's a hand: whenever the suite's run)
process.env.YUTOPIA_DOCK_HAND_HOURS = "0-0";

const PORT = 34000 + Math.floor(Math.random() * 100);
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
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const me = (room: Room): any => room.state.players.get(room.sessionId);

test("no dock hand at night: backed in with pallets, told so; nothing loaded till the forklift's taken", async () => {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: 82,
    token: "dev:1491:P1491:member,builder,admin",
  });
  rooms.push(room);
  let money: MoneyNote | null = null;
  let view: TransportView | null = null;
  const toasts: string[] = [];
  room.onMessage("money", (m: MoneyNote) => {
    money = m;
  });
  room.onMessage("transport", (m: TransportView) => {
    view = m;
  });
  room.onMessage("toast", (m: { text: string }) => toasts.push(m.text));
  room.onMessage("*", () => {});
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => money !== null);
  const standAt = async (x: number, z: number) => {
    room.send("teleport", { to: { x, y: z, level: 0 } });
    await waitFor(() => me(room).level === 0 && Math.hypot(me(room).x - x, me(room).y - z) < 2.5);
    await sleep(150);
    room.send("pos", {
      x: me(room).x,
      y: me(room).y,
      z: heightAt(me(room).x, me(room).y),
      yaw: 96,
      a: 0,
      seq: 0,
      mv: 0,
    });
    await sleep(120);
  };
  const place = JOBS.transport.place;
  assert.ok(place);
  await standAt(place.x, place.y);
  room.send("jobs:hire", { job: "transport" });
  await waitFor(() => me(room).jobs === "transport");
  const { WorldRoom, fromSchema } = await import("./WorldRoom.ts");
  const world = [...WorldRoom.live].find((q) => q.state.players.has(room.sessionId));
  const p = world?.state.players.get(room.sessionId);
  assert.ok(world && p && world.jobs && world.transport);
  await world.jobs.done(p, "transport", 0, 120);
  const id = world.transport.offer("barn", "market", "crate", 8);
  assert.ok(id);
  const v = () => view as TransportView | null;
  room.send("transport:board", {});
  await waitFor(() => !!v()?.board.some((l) => l.id === id));
  room.send("transport:take", { id });
  await waitFor(() => v()?.run?.id === id);
  const from = v()?.run?.from;
  assert.ok(from?.bay && from.stack);
  // a depot box truck, straight in the bay
  const truck = [...world.state.objects.values()].find(
    (o) => o.kind === "car" && String(o.props).includes('"role":"depot"') && String(o.props).includes('"boxtruck"'),
  );
  assert.ok(truck);
  const { carKindOf, parkedPose, SPECS } = await import("@yutopia/shared/car");
  const { BAY_BUMP, bayPoint } = await import("@yutopia/shared/docks");
  const behind = SPECS[carKindOf(fromSchema(truck).props?.model)].body.behind;
  const at = bayPoint(from.bay, BAY_BUMP + 0.3 + behind);
  const was = parkedPose(fromSchema(truck));
  const pr = JSON.parse(String(truck.props));
  pr.a = from.bay.a;
  pr.dx = (Number(pr.dx) || 0) + at.x - was.x;
  pr.dz = (Number(pr.dz) || 0) + at.z - was.y;
  truck.props = JSON.stringify(pr);
  const aside = bayPoint(from.bay, BAY_BUMP + 0.3, 5);
  await standAt(aside.x, aside.z);
  room.send("transport:load", { car: truck.id });
  await waitFor(() => toasts.some((t) => t.startsWith("No dock hand at this hour")));
  await waitFor(() => !!v()?.run?.dockHand?.night);
  // (several of the hand's turns later: nothing aboard)
  await sleep(900);
  room.send("transport:board", {});
  await sleep(200);
  assert.equal(v()?.run?.aboard.length ?? 0, 0, "nothing loaded with no hand");
  assert.equal(v()?.run?.left, 8);
  assert.ok(v()?.run?.dockHand?.night && !v()?.run?.dockHand?.self);
});
