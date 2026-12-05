import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { heightAt } from "@yutopia/shared/grounds";
import { JOBS, type MoneyNote } from "@yutopia/shared/jobs";
import type { LoadDone, TransportView } from "@yutopia/shared/transport";
import { Client, type Room } from "colyseus.js";

// (docs/plan/168-transport-in-depth.md phase 14, F11a) Failing a load: out of time — the dispatcher's word, the done
// card says why, that kind held back from me a while (refused, the board's rows say so), then mine to take again.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
process.env.YUTOPIA_GIVE_UP_MS = "1500";
process.env.YUTOPIA_HOLD_MS = "18000";

const PORT = 33900 + Math.floor(Math.random() * 100);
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

test("a load out of time: the dispatcher says so, the card says why, its kind is held back, then given again", async () => {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: 81,
    token: "dev:1481:P1481:member,builder,admin",
  });
  rooms.push(room);
  let money: MoneyNote | null = null;
  let view: TransportView | null = null;
  const done: LoadDone[] = [];
  const toasts: string[] = [];
  room.onMessage("money", (m: MoneyNote) => {
    money = m;
  });
  room.onMessage("transport", (m: TransportView) => {
    view = m;
  });
  room.onMessage("transport:done", (m: LoadDone) => done.push(m));
  room.onMessage("toast", (m: { text: string }) => toasts.push(m.text));
  room.onMessage("*", () => {});
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => money !== null);
  const place = JOBS.transport.place;
  assert.ok(place);
  room.send("teleport", { to: { x: place.x, y: place.y, level: 0 } });
  await waitFor(() => me(room).level === 0 && Math.hypot(me(room).x - place.x, me(room).y - place.y) < 2.5);
  await sleep(150);
  room.send("pos", { x: me(room).x, y: me(room).y, z: heightAt(me(room).x, me(room).y), yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(120);
  room.send("jobs:hire", { job: "transport" });
  await waitFor(() => me(room).jobs === "transport");
  room.send("transport:board", {});
  const v = () => view as TransportView | null;
  await waitFor(() => !!v()?.board.some((l) => l.kind === "food"));
  const food = v()?.board.find((l) => l.kind === "food");
  assert.ok(food);
  room.send("transport:take", { id: food.id });
  await waitFor(() => v()?.run?.id === food.id);
  // (never picked up: out of time)
  await waitFor(() => done.length === 1, 6000);
  assert.equal(done[0].failed, true);
  assert.equal(done[0].why, "late");
  assert.ok((done[0].held ?? 0) > 0);
  assert.ok(
    toasts.some((t) => t.startsWith("Dispatch: “")),
    "the dispatcher's word",
  );
  // held back: the board's food rows say so, taking one is refused; parcels aren't held
  // (the board makes a load a kind every 12 s)
  const asked = async (ok: () => boolean, ms: number) => {
    const t = Date.now();
    while (!ok()) {
      if (Date.now() - t > ms) throw new Error("timeout");
      room.send("transport:board", {});
      await sleep(400);
    }
  };
  await asked(() => !!v()?.board.some((l) => l.kind === "food" && (l.held ?? 0) > 0), 15_000);
  assert.ok(
    v()
      ?.board.filter((l) => l.kind === "parcels")
      .every((l) => !l.held),
  );
  const again = v()?.board.find((l) => l.kind === "food");
  assert.ok(again);
  room.send("transport:take", { id: again.id });
  await waitFor(() => toasts.some((t) => t.includes("holding food back")));
  assert.equal(v()?.run, null);
  // the hold over: mine to take again
  await asked(() => !!v()?.board.some((l) => l.kind === "food" && !l.held), 24_000);
  const third = v()?.board.find((l) => l.kind === "food");
  assert.ok(third);
  room.send("transport:take", { id: third.id });
  await waitFor(() => v()?.run?.id === third.id);
});
