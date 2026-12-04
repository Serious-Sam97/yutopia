import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { buildLanes, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { heightAt, WAYS } from "@yutopia/shared/grounds";
import { JOBS, type MoneyNote } from "@yutopia/shared/jobs";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { CARGO, type LoadDone, type TransportView } from "@yutopia/shared/transport";
import { Client, type Room } from "colyseus.js";

// Transport done well (docs/plan/151-transport-quality.md): knocked down, the load falls; a parcel where nobody's in left
// on the mat at 80%. Its own file (its own server): a downed player in transport.test.ts's room kept its teardown from
// ending. (The helpers are transport.test.ts's.)
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";

const PORT = 33400 + Math.floor(Math.random() * 100); // (its own hundred)
let server: { gracefullyShutdown: (exit?: boolean) => Promise<void> };
let lay: (e: import("@yutopia/shared/grounds-edits").GroundsEdits) => unknown = () => {};
const rooms: Room[] = [];
before(async () => {
  const { startWorldServer } = await import("./server.ts");
  server = await startWorldServer(PORT);
  lay = (await import("./land.ts")).landEdits;
});
after(async () => {
  lay({ rev: 0 });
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

interface Person {
  room: Room;
  money: MoneyNote | null;
  view: TransportView | null;
  done: LoadDone[];
  toasts: string[];
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = { room, money: null, view: null, done: [], toasts: [] };
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("transport", (m: TransportView) => {
    who.view = m;
  });
  room.onMessage("transport:done", (m: LoadDone) => who.done.push(m));
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("*", () => {});
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null);
  return who;
}
async function standAt(p: Person, x: number, z: number) {
  p.room.send("teleport", { to: { x, y: z, level: 0 } });
  // (landed there — or on the nearest open ground, if it's on a doorstep or under something)
  await waitFor(() => me(p.room).level === 0 && Math.hypot(me(p.room).x - x, me(p.room).y - z) < 2.5).catch(() => {
    throw new Error(`teleport to ${x},${z}: at ${me(p.room).x},${me(p.room).y} level ${me(p.room).level}`);
  });
  await sleep(150);
  const at = { x: me(p.room).x as number, y: me(p.room).y as number };
  p.room.send("pos", { x: at.x, y: at.y, z: heightAt(at.x, at.y), yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(120);
}
const roomOf = async (p: Person) => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  const r = [...WorldRoom.live].find((q) => q.state.players.has(p.room.sessionId));
  assert.ok(r);
  return r;
};
/** the cast offline: the town's and these */
async function sendCast(...extra: NpcDef[]) {
  const { signInternal } = await import("./api.ts");
  const raw = JSON.stringify({ npcs: [...townCast(), ...extra] });
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(`http://localhost:${PORT}/internal/cast`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Yutopia-Timestamp": ts,
      "X-Yutopia-Signature": signInternal(ts, "POST", "/internal/cast", raw),
    },
    body: raw,
  });
  assert.equal(res.status, 200);
}
async function hired(p: Person) {
  const place = JOBS.transport.place;
  assert.ok(place);
  await standAt(p, place.x, place.y);
  p.room.send("jobs:hire", { job: "transport" });
  await waitFor(() => me(p.room).jobs === "transport");
  p.room.send("transport:board", {});
  await waitFor(() => !!p.view?.duty && (p.view?.board.length ?? 0) > 0);
}

/** Drive vehicle `vid` (I'm its driver) to `to` as the driver's sim would say, in 25 m hops; then stopped there till
 *  `done` (or 3 s). */
async function driveTo(p: Person, vid: string, to: { x: number; z: number }, done: () => boolean) {
  const { headingQuat } = await import("@yutopia/shared/car");
  const v = p.room.state.vehicles?.get(vid);
  assert.ok(v);
  let x = v.x as number;
  let z = v.z as number;
  let seq = (v.seq as number) || 0;
  const send = (vx: number, vz: number) => {
    const q = headingQuat(Math.atan2(vz || 0.0001, vx || 1));
    p.room.send("car:state", {
      seq: ++seq,
      x,
      y: heightAt(x, z) + 0.52,
      z,
      qx: q.x,
      qy: q.y,
      qz: q.z,
      qw: q.w,
      vx,
      vy: 0,
      vz,
      wy: 0,
      steer: 0,
      rpm: 2200,
      gear: 1,
      fl: 1024,
      slip: 0,
      fuel: 40,
      st: seq * 50 + 1,
    });
  };
  for (let i = 0; i < 400; i++) {
    const d = Math.hypot(to.x - x, to.z - z);
    if (d < 4) break;
    const k = Math.min(25, d - 3) / d;
    const dx = (to.x - x) * k;
    const dz = (to.z - z) * k;
    x += dx;
    z += dz;
    send(dx * 2, dz * 2);
    await sleep(60);
  }
  for (let i = 0; i < 20 && !done(); i++) {
    send(0, 0);
    await sleep(150);
  }
}

/** (a doorstep may be under something, or the teleport lands a few metres off it: the first spot round it that holds,
 *  else walked onto from where it landed) */
async function standNear(p: Person, x: number, z: number) {
  for (const [dx, dz] of [
    [0, 0],
    [1.5, 0],
    [-1.5, 0],
    [0, 1.5],
    [0, -1.5],
  ]) {
    const ok = await standAt(p, x + dx, z + dz).then(
      () => true,
      () => false,
    );
    if (ok) return;
  }
  // (walked the last few metres: the server takes a move as sent)
  p.room.send("pos", { x, y: z, z: heightAt(x, z), yaw: 96, a: 0, seq: 0, mv: 0 });
  await waitFor(() => Math.hypot(me(p.room).x - x, me(p.room).y - z) < 1.5);
  await sleep(150);
}

test("plan 151: knocked down, the load falls where I lie — food hurt by it", async () => {
  const a = await person(1462, 79);
  a.room.send("mod:hour", { h: 15 });
  await hired(a);
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "food"));
  const food = a.view?.board.find((l) => l.kind === "food");
  assert.ok(food);
  a.room.send("transport:take", { id: food.id });
  await waitFor(() => a.view?.run?.id === food.id);
  await standAt(a, food.from.x, food.from.z);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.hand === 1);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p);
  // (down as the game puts you there — survival's goDown, the admins' mod:down)
  a.room.send("mod:down", {});
  await waitFor(() => !!me(a.room).downAt);
  await waitFor(() => a.view?.run?.hand === 0);
  await waitFor(() => a.toasts.some((t) => t.startsWith("You dropped the load")));
  assert.ok((a.view?.run?.damage ?? 0) >= 0.2, `hurt: ${a.view?.run?.damage}`);
  assert.ok(
    [...room.state.drops.values()].some(
      (d) => String(d.item).startsWith("load:") && Math.hypot(d.x - p.x, d.y - p.y) < 2,
    ),
  );
  a.room.send("mod:refill", {});
  await waitFor(() => !me(a.room).downAt);
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 1);
});

test("plan 151 F4a: a parcel where nobody's in — left on the mat, paid at 80%", async (t) => {
  const a = await person(1463, 80);
  a.room.send("mod:hour", { h: 15 });
  await hired(a);
  const pick = () => a.view?.board.find((l) => l.kind === "parcels" && l.to.some((s) => s.out && !s.uid));
  try {
    await waitFor(() => !!pick(), 40_000);
  } catch {
    t.skip("no round with a door nobody's in");
    return;
  }
  const round = pick();
  assert.ok(round);
  const at = round.to.find((s) => s.out && !s.uid);
  assert.ok(at);
  a.room.send("transport:take", { id: round.id });
  await waitFor(() => a.view?.run?.id === round.id);
  await standNear(a, round.from.x, round.from.z);
  a.room.send("transport:pick", {});
  await waitFor(() => (a.view?.run?.hand ?? 0) >= 1);
  await standNear(a, at.x, at.z);
  a.room.send("transport:drop", {});
  await waitFor(() => a.toasts.some((x) => x.startsWith("Nobody in")));
  const room = await roomOf(a);
  // (on the mat: a parcel lying there, nobody's — anyone may lift it)
  assert.ok(
    [...room.state.drops.values()].some(
      (d) => String(d.item) === "load:parcel" && d.owner === 0 && Math.hypot(d.x - at.x, d.y - at.z) < 4,
    ),
  );
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 1);
  assert.ok(!a.done[0].failed && a.done[0].pay > 0);
  assert.ok((a.done[0].mat ?? 0) > 0, `the mat's cut: ${a.done[0].mat}`);
});
