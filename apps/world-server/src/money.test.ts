import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME, spaceGroundOf } from "@yutopia/shared";
import { BUILDINGS, heightAt, STREET } from "@yutopia/shared/grounds";
import { CITY_ARRIVAL, hireWhy, type JobState, type MoneyNote, payAt, RANK_BONUS } from "@yutopia/shared/jobs";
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
  pts: string[];
  ranks: { job: string; rank: number; bonus: number }[];
  xps: { job: string; xp: number; pay: number }[];
  awake: number;
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = { room, money: null, jobs: null, toasts: [], pts: [], ranks: [], xps: [], awake: 0 };
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("jobs", (m: { jobs: JobState[] }) => {
    who.jobs = m.jobs;
  });
  room.onMessage("jobs:rank", (m: { job: string; rank: number; bonus: number }) => who.ranks.push(m));
  room.onMessage("toast", (m: { text: string; pt?: string }) => {
    who.toasts.push(m.text);
    if (m.pt) who.pts.push(m.pt);
  });
  room.onMessage("jobs:xp", (m: { job: string; xp: number; pay: number }) => who.xps.push(m));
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
  // nobody got them up: woken inside the clinic's door (plan 150 phase 7: to step out of it), seen out by its
  // receptionist
  await waitFor(() => a.awake === 1, 8000);
  const clinic = BUILDINGS.find((x) => x.key === "clinic");
  assert.ok(clinic, "the clinic on Main Street");
  await waitFor(() => me(a.room).downAt === 0);
  const mid = { x: (clinic.x0 + clinic.x1) / 2, z: (clinic.z0 + clinic.z1) / 2 };
  assert.equal(me(a.room).level, spaceGroundOf("clinic")?.index, "on the clinic's floor");
  assert.ok(Math.hypot(me(a.room).x - mid.x, me(a.room).y - mid.z) < 14, "by the clinic");
  assert.ok(me(a.room).y > clinic.z1 - 3, "just in from its door");
  await waitFor(() => String(a.room.state.npcs?.get("folk:receptionist")?.say ?? "").includes("awake"));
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
  // off duty: a task pays nothing, counts nothing (plan 150: one rule)
  assert.equal(room.jobs.onDuty(p, "detective"), false);
  assert.equal(await room.jobs.done(p, "detective", 100, 50), 0);
  assert.equal(room.jobs.of(1445).find((j) => j.job === "detective")?.xp, 120);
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

// ── plan 150: money and jobs done well ──────────────────────────────────────

/** The room someone's in, and their Player there. */
async function roomOf(a: Person) {
  const WorldRoom = await room0();
  const room = [...WorldRoom.live].find((r) => r.state.players.has(a.room.sessionId));
  assert.ok(room?.jobs && room.money);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p);
  return { room, p, jobs: room.jobs, money: room.money };
}
async function hiredDetective(a: Person) {
  const { room } = await roomOf(a);
  await standAt(a, 5, 25.3, room.home);
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => !!a.jobs?.some((j) => j.job === "detective" && j.hired && j.onDuty));
}

test("a jump of two ranks pays both bonuses; pay by the new curve; the XP chip; toasts in Portuguese too", async () => {
  const a = await person(1450, 95);
  await hiredDetective(a);
  assert.ok(
    a.pts.some((t) => t.startsWith("Contratado")),
    "the hire's toast in Portuguese too",
  );
  const { jobs, p } = await roomOf(a);
  // rank 1 → 3 at once (0 → 400 XP)
  assert.equal(await jobs.done(p, "detective", 100, 400), 100);
  await waitFor(() => a.money?.bank === 100 + RANK_BONUS[1] + RANK_BONUS[2]);
  assert.deepEqual(a.ranks, [{ job: "detective", rank: 3, bonus: RANK_BONUS[1] + RANK_BONUS[2] }]);
  // (no second promotion toast: the banner's enough)
  assert.ok(!a.toasts.some((t) => t.startsWith("Promoted")));
  await waitFor(() => a.xps.length === 1);
  assert.deepEqual(a.xps[0], { job: "detective", xp: 400, pay: 100 });
  // at rank 3: +30%
  assert.equal(await jobs.done(p, "detective", 100, 0), payAt(100, 3));
  assert.equal(payAt(100, 3), 130);
});

test("fired: not hired there again till the time's up", async () => {
  const a = await person(1451, 96);
  await hiredDetective(a);
  const { jobs, p } = await roomOf(a);
  jobs.fire?.(p, "detective", Date.now() + 60_000);
  await waitFor(() => !!a.jobs?.some((j) => j.job === "detective" && !j.hired));
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => a.toasts.some((t) => t.includes("fired")));
  assert.ok(a.pts.some((t) => t.includes("demitido")));
  assert.ok(!a.jobs?.some((j) => j.job === "detective" && j.hired));
});

test("XP from busy work saved once, not a task at a time", async () => {
  const a = await person(1452, 97);
  await hiredDetective(a);
  const { jobs, p } = await roomOf(a);
  await sleep(50);
  const before = jobs.flushes;
  for (let i = 0; i < 12; i++) await jobs.done(p, "detective", 0, 1);
  assert.equal(jobs.flushes, before, "none yet: batched");
  await waitFor(() => jobs.flushes === before + 1, 4000);
  await sleep(300);
  assert.equal(jobs.flushes, before + 1, "one for all twelve");
  // (and the chips said each, XP only)
  assert.equal(a.xps.filter((x) => x.pay === 0 && x.xp === 1).length, 12);
});

test("another tab: the old one put out, still on duty; the last gone for good, off duty (F1a)", async () => {
  const a = await person(1453, 98);
  await hiredDetective(a);
  const { jobs } = await roomOf(a);
  const list = jobs.of(1453);
  // (a second tab takes over: the first is put out — its leaving isn't leaving for good)
  rooms.splice(rooms.indexOf(a.room), 1);
  const b = await person(1453, 98);
  await waitFor(() => me(b.room)?.jobs === "detective");
  await sleep(400);
  assert.equal(list.find((j) => j.job === "detective")?.onDuty, true, "the new tab's in: still on duty");
  rooms.splice(rooms.indexOf(b.room), 1);
  await b.room.leave(true);
  await waitFor(() => list.find((j) => j.job === "detective")?.onDuty === false);
});

test("dropped cash nobody took goes back to its owner's bank, told (F5a)", async () => {
  const a = await person(1454, 99);
  a.room.send("mod:pay", { userId: 1454, amount: 400, to: "cash" });
  await waitFor(() => a.money?.cash === 400);
  await standAt(a, CITY_ARRIVAL.x + 9, CITY_ARRIVAL.y);
  a.room.send("mod:down", {});
  await waitFor(() => a.money?.cash === 300);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  await waitFor(() => [...a.room.state.drops.values()].some((d: any) => d.item === "cash"));
  process.env.YUTOPIA_CASH_DROP_MS = "1";
  try {
    await waitFor(() => a.money?.bank === 100, 4000);
  } finally {
    delete process.env.YUTOPIA_CASH_DROP_MS;
  }
  assert.equal(a.money?.why, "drop:back");
  await waitFor(() => a.toasts.some((t) => t.includes("back in your bank")));
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  await waitFor(() => ![...a.room.state.drops.values()].some((d: any) => d.item === "cash"));
});

test("the job places' people (plan 150 phase 6): there, greeting; hired by the dispatcher; the teller's window", async () => {
  const a = await person(1461, 111);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const npc = (id: string): any => a.room.state.npcs?.get(id);
  await waitFor(() =>
    ["folk:dispatcher", "folk:sergeant", "folk:receptionist", "folk:nurse", "folk:teller"].every((id) => !!npc(id)),
  );
  assert.equal(npc("folk:sergeant").level, spaceGroundOf("station")?.index, "behind the station's counter");
  assert.equal(npc("folk:nurse").level, spaceGroundOf("clinic")?.index, "in the clinic");
  // up to the depot's window: greeted, asked for work, hired — and she says so
  const place = { x: 302.85, z: -429.25 };
  await standAt(a, place.x, place.z);
  await waitFor(() => String(npc("folk:dispatcher").say).includes("Drivers wanted"));
  a.room.send("jobs:hire", { job: "transport" });
  await waitFor(() => !!a.jobs?.some((j) => j.job === "transport" && j.hired));
  await waitFor(() => String(npc("folk:dispatcher").say).includes("Welcome aboard"));
  // the teller's window moves money as an ATM does
  a.room.send("mod:pay", { userId: 1461, amount: 500, to: "bank" });
  await waitFor(() => a.money?.bank === 500);
  const t = STREET.find((s) => s.kind === "teller");
  assert.ok(t, "the bank's window on the Town hall");
  await standAt(a, t.x, t.z + 1.7);
  a.room.send("money:atm", { n: 200 });
  await waitFor(() => a.money?.cash === 200 && a.money.bank === 300);
  await waitFor(() => String(npc("folk:teller").say).includes("Next, please"));
});
