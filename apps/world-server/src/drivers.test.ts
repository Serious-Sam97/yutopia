import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { buildLanes, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { heightAt, WAYS } from "@yutopia/shared/grounds";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import { packMv, yawToByte } from "@yutopia/shared/move";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { Client, type Room } from "colyseus.js";

// The cast at the wheel (docs/plan/143-npc-drivers.md) in an offline room: a driver placed with a car gets in and
// cruises the roads — the car's seat "*", their Npc in it —; home time, they drive it home, park and get out; a bus
// driver goes stop to stop, its doors open at each; no ghost vehicles anywhere.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
process.env.YUTOPIA_LIFE_FAST = "1";

const PORT = 32000 + Math.floor(Math.random() * 100);
let server: { gracefullyShutdown: (exit?: boolean) => Promise<void> };
let lay: (e: GroundsEdits) => unknown;
let sign: (ts: string, method: string, path: string, raw: string) => string;
const rooms: Room[] = [];
before(async () => {
  const { startWorldServer } = await import("./server.ts");
  lay = (await import("./land.ts")).landEdits;
  sign = (await import("./api.ts")).signInternal;
  server = await startWorldServer(PORT);
});
after(async () => {
  lay({ rev: 0 });
  for (const r of rooms) await r.leave(true).catch(() => {});
  await server.gracefullyShutdown(false);
});
async function waitFor(fn: () => boolean, ms = 10_000, what = "") {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error(`timeout ${what}`);
    await sleep(25);
  }
}
async function join(uid: number, s: number) {
  const r = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox: s,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(r);
  r.onMessage("snap", () => {});
  r.onMessage("*", () => {});
  await waitFor(() => r.state.players?.size > 0);
  return r;
}
async function sendCast(npcs: NpcDef[]) {
  const raw = JSON.stringify({ npcs });
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(`http://localhost:${PORT}/internal/cast`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Yutopia-Timestamp": ts,
      "X-Yutopia-Signature": sign(ts, "POST", "/internal/cast", raw),
    },
    body: raw,
  });
  assert.equal(res.status, 200);
}
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const npc = (r: Room, id: string): any => r.state.npcs?.get(id);
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const veh = (r: Room, id: string): any => r.state.vehicles?.get(id);

test("drivers: in their car and off round the roads, home at their hour; a bus stop to stop; no ghosts", async () => {
  const r = await join(93, 931);
  // (no driverless vehicles: the old traffic, bus, shuttle, visitor, plough — gone)
  await sleep(1500);
  for (const id of ["visitor", "shuttle", "plough", "bus"]) assert.equal(veh(r, id), undefined, id);

  const hour = Math.floor(Number(r.state.hour));
  const dan = parseNpc({ key: "npc-dan", name: "Dan", behaviour: { type: "stand", talk: "never" } }) as NpcDef;
  const bea = parseNpc({ key: "npc-bea", name: "Bea", behaviour: { type: "stand", talk: "never" } }) as NpcDef;
  await sendCast([...townCast(), dan, bea]);

  // a bus line: two stops 120 m apart along the lane nearest the church
  const g = buildLanes(WAYS);
  const at = nearestLane(g, 430, -440, 200);
  assert.ok(at, "a lane near the church");
  const L = g.lanes[at.lane];
  const s0 = Math.min(L.r.len - 140, Math.max(10, at.s));
  const A = pointOn(L.r, s0);
  const B = pointOn(L.r, Math.min(L.r.len - 5, s0 + 120));

  // (one of the town's placed too — in any room's cast, offline: for the new room below)
  const town = townCast().find((d) => d.behaviour.type !== "vortex") as NpcDef;
  // Dan by church-car-0 (a sedan the town has), cruising; Bea's bus a God-mode vehicle by stop A
  lay({
    rev: 1431,
    vehicles: {
      add: [{ key: "god-car-1", model: "bus", x: A.x - Math.sin(A.a) * 6, z: A.z + Math.cos(A.a) * 6, a: A.a }],
    },
    npcs: {
      add: [
        { key: town.key, x: 400, z: -430, a: 0, level: 0 },
        { key: "npc-dan", x: 415, z: -452, a: 0, level: 0, type: "drive", car: "church-car-0" },
        {
          key: "npc-bea",
          x: A.x - Math.sin(A.a) * 9,
          z: A.z + Math.cos(A.a) * 9,
          a: 0,
          level: 0,
          type: "bus",
          car: "god-car-1",
          stops: [
            { x: A.x, z: A.z, a: A.a },
            { x: B.x, z: B.z, a: B.a },
          ],
        },
      ],
    },
  });
  await waitFor(() => !!npc(r, "place:npc-dan"), 10_000, "Dan placed");
  // (a room made with NPCs already placed — the dev world's restart —: made, they in it; its first fits ran before the
  // room's drivers were made, once, and threw)
  const r2 = await join(94, 932);
  await waitFor(() => !!npc(r2, `place:${town.key}`), 10_000, "placed in a new room");

  // Dan walks to his car, gets in: its driver's seat "*", his Npc in it
  await waitFor(() => npc(r, "place:npc-dan").car === "car:church-car-0", 30_000, "Dan in");
  const v = () => veh(r, "car:church-car-0");
  assert.ok(v(), "out on the road");
  assert.equal(String(v().seats).split("|")[0], "*");
  assert.equal(npc(r, "place:npc-dan").seat, 0);
  // and off: it goes, a good way from where it was parked
  await waitFor(() => Math.hypot(v().x - 418, v().z + 452) > 40, 40_000, "Dan drives");
  // (sat where the car is)
  assert.ok(Math.hypot(npc(r, "place:npc-dan").x - v().x, npc(r, "place:npc-dan").y - v().z) < 3);
  // (lit, its engine on)
  assert.ok(Number(v().fl) & 1024);
  // someone near: on Jolt (its wheels on their springs, `wc`, as only a simulated car sends) — and on it goes
  const nearIt = () => {
    const x = v().x + 25;
    const y = v().z;
    r.send("pos", { x, y, z: heightAt(x, y), l: 0, a: 0, seq: 0, mv: packMv("still"), yaw: yawToByte(0), pitch: 0 });
  };
  const tJ = Date.now();
  await waitFor(
    () => {
      if (Date.now() - tJ > 300) nearIt();
      return Number(v().wc) !== 0;
    },
    20_000,
    "Dan on Jolt",
  );
  const j0 = { x: v().x, z: v().z };
  await waitFor(
    () => {
      nearIt();
      return Math.hypot(v().x - j0.x, v().z - j0.z) > 25;
    },
    40_000,
    "Dan drives on Jolt",
  );
  // (and leaves them: far again, on rails)
  r.send("pos", {
    x: 0,
    y: 0,
    z: heightAt(0, 0),
    l: 0,
    a: 0,
    seq: 0,
    mv: packMv("still"),
    yaw: yawToByte(0),
    pitch: 0,
  });

  // Bea's bus: in, off to the next stop, stopped there with its doors open ("stop" its number)
  await waitFor(() => npc(r, "place:npc-bea").car === "car:god-car-1", 30_000, "Bea in");
  await waitFor(
    () => veh(r, "car:god-car-1")?.stop !== "" && veh(r, "car:god-car-1")?.stop !== undefined,
    60_000,
    "a stop",
  );
  const stopped = veh(r, "car:god-car-1");
  const n = Number(stopped.stop);
  const st = n === 0 ? A : B;
  assert.ok(Math.hypot(stopped.x - st.x, stopped.z - st.z) < 8, `at stop ${n}: ${stopped.x},${stopped.z}`);

  // home time for Dan: he drives it home, parks, gets out (home at now, out at an hour from now)
  lay({
    rev: 1432,
    vehicles: {
      add: [{ key: "god-car-1", model: "bus", x: A.x - Math.sin(A.a) * 6, z: A.z + Math.cos(A.a) * 6, a: A.a }],
    },
    npcs: {
      add: [
        {
          key: "npc-dan",
          x: 415,
          z: -452,
          a: 0,
          level: 0,
          type: "drive",
          car: "church-car-0",
          homeAt: hour,
          outAt: (hour + 2) % 24,
        },
      ],
    },
  });
  await waitFor(() => npc(r, "place:npc-dan").car === "", 120_000, "Dan home and out");
  // its car parked again (an object, not driven), by its home
  await waitFor(() => !veh(r, "car:church-car-0"), 10_000, "parked");
  // (Bea's no longer placed: out of the bus, left where it was)
  await waitFor(() => !npc(r, "place:npc-bea"), 10_000, "Bea gone");
});
