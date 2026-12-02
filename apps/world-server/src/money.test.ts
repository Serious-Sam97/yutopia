import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { BUILDINGS, heightAt, STREET } from "@yutopia/shared/grounds";
import { CITY_ARRIVAL, hireWhy, type JobState, type MoneyNote, RANK_BONUS } from "@yutopia/shared/jobs";
import { Client, type Room } from "colyseus.js";

// The jobs' ground (docs/plan/144-the-jobs.md): arriving in town (F7a), the money (an admin's pay, the ATM, a share
// of the cash dropped going down and picked up by someone else — F3a), waking at the clinic (F8a), and the jobs (hired
// only at the job's place, on duty there, a task done paying by rank, a rank reached paying its bonus).
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_DARK_FAST = "1"; // (a bleed of 3 s)
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (this file's people arrive as everyone does — the town; the others keep the HQ: package.json)
process.env.YUTOPIA_ARRIVAL = "town";

const PORT = 33500 + Math.floor(Math.random() * 100); // (its own hundred: no two files share one — they run at once)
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

interface Person {
  room: Room;
  money: MoneyNote | null;
  jobs: JobState[] | null;
  toasts: string[];
  ranks: { job: string; rank: number; bonus: number }[];
  awake: number;
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = { room, money: null, jobs: null, toasts: [], ranks: [], awake: 0 };
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("jobs", (m: { jobs: JobState[] }) => {
    who.jobs = m.jobs;
  });
  room.onMessage("jobs:rank", (m: { job: string; rank: number; bonus: number }) => who.ranks.push(m));
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("dark:awake", () => who.awake++);
  room.onMessage("*", () => {});
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "called" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null && who.jobs !== null);
  return who;
}
async function standAt(p: Person, x: number, z: number, level = 0) {
  p.room.send("teleport", { to: { x, y: z, level } });
  await waitFor(() => me(p.room).level === level && Math.hypot(me(p.room).x - x, me(p.room).y - z) < 0.6);
  if (level === 0) p.room.send("pos", { x, y: z, z: heightAt(x, z), yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(100);
}
const room0 = async () => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  return WorldRoom;
};

test("arrives in town, at the square, with nothing yet and no jobs", async () => {
  const a = await person(1441, 91);
  assert.equal(me(a.room).level, 0, "out on the land");
  assert.ok(Math.hypot(me(a.room).x - CITY_ARRIVAL.x, me(a.room).y - CITY_ARRIVAL.y) < 4, "by the square");
  assert.ok(Math.abs(me(a.room).z - heightAt(me(a.room).x, me(a.room).y)) < 1.5, "on the ground, not under it");
  assert.deepEqual({ cash: a.money?.cash, bank: a.money?.bank }, { cash: 0, bank: 0 });
  assert.deepEqual(a.jobs, []);
});

test("an admin pays into the bank; the ATM only at an ATM; never below nothing", async () => {
  const a = await person(1442, 92);
  a.room.send("mod:pay", { userId: 1442, amount: 1000, to: "bank" });
  await waitFor(() => a.money?.bank === 1000);
  assert.equal(a.money?.why, "admin");
  // away from any ATM: refused, nothing moved
  await standAt(a, CITY_ARRIVAL.x, CITY_ARRIVAL.y);
  a.room.send("money:atm", { n: 300 });
  await waitFor(() => a.toasts.some((t) => t.includes("ATM")));
  assert.equal(a.money?.cash, 0);
  // at the Market's
  const atm = STREET.find((t) => t.kind === "atm");
  assert.ok(atm, "an ATM on Main Street");
  await standAt(a, atm.x, atm.z - 1);
  a.room.send("money:atm", { n: 300 });
  await waitFor(() => a.money?.cash === 300 && a.money.bank === 700);
  // more than there is: nothing moved
  a.room.send("money:atm", { n: 5000 });
  a.room.send("money:atm", { n: -301 });
  await sleep(300);
  assert.deepEqual({ cash: a.money?.cash, bank: a.money?.bank }, { cash: 300, bank: 700 });
  // put back in
  a.room.send("money:atm", { n: -100 });
  await waitFor(() => a.money?.cash === 200 && a.money.bank === 800);
  // (an admin's take-back past what they have: refused)
  a.room.send("mod:pay", { userId: 1442, amount: -900, to: "bank" });
  await waitFor(() => a.toasts.some((t) => t.includes("below nothing")));
  assert.equal(a.money?.bank, 800);
});

test("down: a quarter of the cash falls where they lie, someone else picks it up; woken at the clinic", async () => {
  const a = await person(1443, 93);
  const b = await person(1444, 93);
  a.room.send("mod:pay", { userId: 1443, amount: 400, to: "cash" });
  await waitFor(() => a.money?.cash === 400);
  const spot = { x: CITY_ARRIVAL.x + 6, z: CITY_ARRIVAL.y };
  await standAt(a, spot.x, spot.z);
  a.room.send("mod:down", {});
  await waitFor(() => me(a.room).downAt > 0);
  await waitFor(() => a.money?.cash === 300);
  assert.equal(a.money?.why, "drop");
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const cash = () => [...b.room.state.drops.values()].find((d: any) => d.item === "cash") as any;
  await waitFor(() => !!cash());
  assert.ok(Math.hypot(cash().x - spot.x, cash().y - spot.z) < 1, "where they fell");
  await standAt(b, cash().x, cash().y);
  b.room.send("dark:pick", { id: cash().id });
  await waitFor(() => b.money?.cash === 100);
  assert.equal(b.money?.why, "found");
  await waitFor(() => !cash());
  // nobody got them up: woken out of the clinic's door
  await waitFor(() => a.awake === 1, 8000);
  const clinic = BUILDINGS.find((x) => x.key === "clinic");
  assert.ok(clinic, "the clinic on Main Street");
  await waitFor(() => me(a.room).downAt === 0);
  const mid = { x: (clinic.x0 + clinic.x1) / 2, z: (clinic.z0 + clinic.z1) / 2 };
  assert.equal(me(a.room).level, 0);
  assert.ok(Math.hypot(me(a.room).x - mid.x, me(a.room).y - mid.z) < 14, "by the clinic");
  // (free: the clinic's fee is off till an admin turns it on)
  assert.equal(a.money?.cash, 300);
});

test("jobs: hired only at the place, on duty at once; off duty anywhere, on again only there; quit keeps the rank", async () => {
  const a = await person(1445, 94);
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => a.toasts.some((t) => t.includes("HQ reception")));
  assert.deepEqual(a.jobs, []);
  // (Builder: at the builders' yard, plan 148 — not here)
  a.room.send("jobs:hire", { job: "builder" });
  await waitFor(() => a.toasts.some((t) => t.includes("builders' yard")));
  // at the HQ's reception
  const WorldRoom = await room0();
  const room = [...WorldRoom.live].find((r) => r.state.players.has(a.room.sessionId));
  assert.ok(room);
  await standAt(a, 5, 25.3, room.home);
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => !!a.jobs?.some((j) => j.job === "detective" && j.hired && j.onDuty));
  await waitFor(() => me(a.room).jobs === "detective");
  // a task done: paid by rank into the bank, its XP counted — a rank reached pays its bonus
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  const pay = await room.jobs.done(p, "detective", 100, 120);
  assert.equal(pay, 100);
  await waitFor(() => a.money?.bank === 100 + RANK_BONUS[1]);
  assert.deepEqual(a.ranks, [{ job: "detective", rank: 2, bonus: RANK_BONUS[1] }]);
  // off duty out on the land; on again only at the reception
  await standAt(a, CITY_ARRIVAL.x, CITY_ARRIVAL.y);
  a.room.send("jobs:duty", { job: "detective", on: false });
  await waitFor(() => me(a.room).jobs === "");
  a.room.send("jobs:duty", { job: "detective", on: true });
  await waitFor(() => a.toasts.some((t) => t.startsWith("Go on duty")));
  assert.equal(me(a.room).jobs, "");
  // off duty: a task pays nothing
  assert.equal(room.jobs.onDuty(p, "detective"), false);
  // quit: its XP kept
  a.room.send("jobs:quit", { job: "detective" });
  await waitFor(() => !!a.jobs?.some((j) => j.job === "detective" && !j.hired && j.xp === 120));
});

test("never police and criminal both (F4.2a)", () => {
  assert.equal(hireWhy(["police", "transport"], "criminal"), "apart");
  assert.equal(hireWhy(["criminal"], "police"), "apart");
  assert.equal(hireWhy(["criminal"], "criminal"), "held");
  assert.equal(hireWhy(["police", "transport", "builder"], "detective"), null);
});
