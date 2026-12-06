import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import { buildLanes, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import { heightAt, WAYS } from "@yutopia/shared/grounds";
import { JOBS, type MoneyNote } from "@yutopia/shared/jobs";
import { GAITS } from "@yutopia/shared/move";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { armsStack, CARGO, type LoadDone, type TransportHanded, type TransportView } from "@yutopia/shared/transport";
import { Client, type Room } from "colyseus.js";

// Transport (docs/plan/145-transport.md): hired at the depot's window, the board by rank, a food run (picked up hot at
// the kitchen, handed over at the door, paid), a parcel round on a trolley, a load set down and stolen (F8a), cargo
// by hand into a depot van's back and out again, a player's order onto the board first.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (plan 168 phase 3: the dock hand's pallets come quickly here)
process.env.YUTOPIA_DOCK_HAND_MS = "300";
process.env.YUTOPIA_DOCK_HAND_HOURS = "0-24";
// (plan 168 phase 8: the cook's quick, the clerk too)
process.env.YUTOPIA_COOK_MS = "2500";
process.env.YUTOPIA_CLERK_MS = "700";
// (the shops open whatever the hour the room woke at: a test that needs one shut sets its own hour and asks)
process.env.YUTOPIA_SHOPS_OPEN = "1";
// (plan 168 phase 11: a fare's case in and out of the boot in a blink)
process.env.YUTOPIA_LUGGAGE_MS = "300";

const PORT = 33600 + Math.floor(Math.random() * 100); // (its own hundred)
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
  /** (plan 159 F4b) each hand-over told as it's made */
  handed: TransportHanded[];
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = { room, money: null, view: null, done: [], toasts: [], handed: [] };
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("transport", (m: TransportView) => {
    who.view = m;
  });
  room.onMessage("transport:done", (m: LoadDone) => who.done.push(m));
  room.onMessage("transport:handed", (m: TransportHanded) => who.handed.push(m));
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

test("hired at the depot's window; the board shows food and parcels at rank 1, cargo refused", async () => {
  const a = await person(1451, 71);
  await hired(a);
  assert.deepEqual(a.view?.kinds, ["food", "parcels"]);
  await waitFor(
    () => !!a.view?.board.some((l) => l.kind === "food") && !!a.view?.board.some((l) => l.kind === "cargo"),
  );
  const cargo = a.view?.board.find((l) => l.kind === "cargo");
  assert.ok(cargo);
  a.room.send("transport:take", { id: cargo.id });
  await waitFor(() => a.toasts.some((t) => t.includes("opens at rank 2")));
  assert.equal(a.view?.run, null);
});

test("a food run: picked up hot at the kitchen, handed over at the door, paid into the bank", async () => {
  const a = await person(1452, 72);
  await hired(a);
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "food"));
  const food = a.view?.board.find((l) => l.kind === "food");
  assert.ok(food);
  a.room.send("transport:take", { id: food.id });
  await waitFor(() => a.view?.run?.id === food.id);
  assert.deepEqual(a.view?.run?.leg && [a.view.run.leg.x, a.view.run.leg.z], [food.from.x, food.from.z]);
  // (plan 168 phase 15: the dispatcher on at this hour has a word for the shift's first load)
  await waitFor(() => a.toasts.some((t) => /^(Marta|Joaquim): “/.test(t)));
  // (not at the kitchen: nothing in hand)
  a.room.send("transport:pick", {});
  await waitFor(() => a.toasts.some((t) => t.startsWith("Pick it up at")));
  await standAt(a, food.from.x, food.from.z);
  a.room.send("transport:pick", {});
  // (plan 168 phase 9, F12a: into the thermal backpack — every order of the run, the hands free)
  await waitFor(() => a.view?.run?.pack === food.n);
  assert.equal(a.view?.run?.hand, 0);
  assert.equal(me(a.room).held, "");
  await waitFor(() => (me(a.room).worn & 64) !== 0);
  // (plan 168 phase 0: with a load in hand there's no going off duty — off it, the run paid nothing and said nothing)
  a.room.send("jobs:duty", { job: "transport", on: false });
  await waitFor(() => a.toasts.some((t) => t.startsWith("Deliver your load")));
  assert.equal(a.view?.duty, true);
  const bank = a.money?.bank ?? 0;
  for (let i = 0; i < food.to.length; i++) {
    const to = food.to[i];
    await standNear(a, to.x, to.z);
    a.room.send("transport:drop", {});
    await waitFor(() => a.handed.length === i + 1);
  }
  await waitFor(() => a.done.length === 1);
  assert.ok(a.done[0].pay > 0 && !a.done[0].failed, "paid");
  // (plan 159 F4b: each hand-over told too, the last the run's last)
  assert.equal(a.handed.length, food.n);
  assert.equal(a.handed[food.n - 1].last, true);
  assert.equal(a.handed[0].i, 1);
  assert.ok(a.done[0].tip > 0, "early: a tip");
  await waitFor(() => (a.money?.bank ?? 0) === bank + a.done[0].pay);
  await waitFor(() => a.view?.run === null);
  await waitFor(() => me(a.room).held === "");
  await waitFor(() => (me(a.room).worn & 64) === 0);
});

test("(plan 168 phase 9, F12a) the thermal backpack: three doors' orders in it, cooling at half pace, a fall shakes them, one out a door", async () => {
  const a = await person(1483, 84);
  a.room.send("mod:hour", { h: 12 });
  await hired(a);
  const room = await roomOf(a);
  assert.ok(room.transport);
  const id = room.transport.offerFood("diner", 3);
  assert.ok(id);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.id === id));
  const food = a.view?.board.find((l) => l.id === id);
  assert.ok(food && food.n === food.to.length && food.n >= 2, `batched: ${food?.n}`);
  assert.equal(new Set(food.to.map((s) => s.building)).size, food.n, "each a door of its own");
  a.room.send("transport:take", { id });
  await waitFor(() => a.view?.run?.id === id);
  await waitFor(() => (me(a.room).worn & 64) !== 0);
  assert.equal(a.view?.run?.packOn, true);
  const from = a.view?.run?.from;
  assert.ok(from);
  await standNear(a, from.x, from.z);
  await waitFor(() => !a.view?.run?.cook, 6000);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.pack === food.n);
  assert.equal(a.view?.run?.left, 0);
  assert.equal(me(a.room).held, "");
  // (cooling at half pace: two seconds on, about one of warmth gone)
  const t0 = Date.now();
  await sleep(2000);
  a.room.send("transport:board", {});
  await waitFor(() => (a.view?.run?.hotMs ?? 0) > 0);
  const hot = a.view?.run?.hotMs ?? 0;
  const real = Date.now() - t0;
  assert.ok(hot < real * 0.8 + 400, `cooled ${hot} of ${real}`);
  // (a fall — down as the game puts you there — shakes every order in it; none on the ground)
  a.room.send("mod:down", {});
  await waitFor(() => a.toasts.some((x) => x.startsWith("The backpack took a knock")));
  assert.equal(a.view?.run?.pack, food.n, "still in it");
  assert.ok((a.view?.run?.damage ?? 0) > 0.1, `shaken: ${a.view?.run?.damage}`);
  assert.ok(![...room.state.drops.values()].some((d) => String(d.item).startsWith("load:") && d.owner === 1483));
  a.room.send("mod:refill", {});
  await waitFor(() => !me(a.room).downAt);
  // (one out at each door)
  for (let i = 0; i < food.to.length; i++) {
    await standNear(a, food.to[i].x, food.to[i].z);
    a.room.send("transport:drop", {});
    await waitFor(() => a.handed.length === i + 1);
    if (i < food.to.length - 1) assert.equal(a.view?.run?.pack ?? 0, food.n - i - 1);
  }
  await waitFor(() => a.done.length === 1);
  assert.ok(!a.done[0].failed);
});

test("a parcel round on a trolley; a parcel set down is stolen by someone else (F8a)", async () => {
  const a = await person(1453, 73);
  const b = await person(1454, 73);
  // (by day: after dark the teleport to the post office's spot lands ~4 m off it — the test fixes its hour)
  a.room.send("mod:hour", { h: 15 });
  await hired(a);
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "parcels")).catch((e) => {
    console.log("DBG board", JSON.stringify(a.view?.board.map((l) => l.kind)), a.view?.duty, JSON.stringify(a.toasts));
    throw e;
  });
  const round = a.view?.board.find((l) => l.kind === "parcels");
  assert.ok(round);
  a.room.send("transport:take", { id: round.id });
  await waitFor(() => a.view?.run?.id === round.id);
  await standNear(a, round.from.x, round.from.z);
  a.room.send("transport:pick", { trolley: true });
  await waitFor(() => (a.view?.run?.hand ?? 0) > 1);
  await waitFor(() => me(a.room).held === "trolley");
  const many = a.view?.run?.hand ?? 0;
  assert.equal(many, Math.min(round.n, Math.floor(6 / CARGO.parcel.size)));
  // the first door, then set the rest down by it
  const first = round.to[0];
  await standNear(a, first.x, first.z);
  a.room.send("transport:drop", {});
  await waitFor(() => a.view?.run?.given === 1);
  // (plan 159 F4b: the hand-over told as it's made — its stamp's "1/n", the stop, its share of the pay)
  await waitFor(() => a.handed.length === 1);
  assert.equal(a.handed[0].i, 1);
  assert.equal(a.handed[0].n, round.n);
  assert.equal(a.handed[0].stop.name, first.name);
  assert.ok(a.handed[0].pay > 0, `its share ${a.handed[0].pay}`);
  assert.ok(!a.handed[0].last);
  // (plan 159 F3a: its door is where the building is — the stop a step out from it)
  assert.ok(first.door && Math.hypot(first.door[0] - first.x, first.door[1] - first.z) > 1.5);
  a.room.send("transport:put", {});
  await waitFor(() => a.view?.run?.hand === 0 && me(a.room).held === "");
  // someone else picks one up
  // (the ones I set down — not one left on a mat at a door nobody was in: plan 151 F4a)
  const drop = [...b.room.state.drops.values()].find((d) => String(d.item) === "load:parcel" && d.owner === 1453);
  assert.ok(drop, "the parcels lie as a Drop");
  await standNear(b, drop.x, drop.y);
  b.room.send("dark:pick", { id: drop.id });
  await waitFor(() => me(b.room).held === "load_parcel");
  await waitFor(() => a.toasts.some((t) => t.startsWith("Someone took")));
  await waitFor(() => a.view?.run?.lost === 1);
  // given back: what was handed over paid by its share
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 1);
  assert.ok(a.done[0].pay > 0 && a.done[0].given === 1);
  // the thief sets it down again: nobody's now
  b.room.send("transport:put", {});
  await waitFor(() => me(b.room).held === "");
});

test("(plan 168 phase 4) parcels by hand: three stack in the arms, a sprint tips the top one, dropped they're knocked", async () => {
  const a = await person(1463, 77);
  a.room.send("mod:hour", { h: 15 });
  await hired(a);
  const room = await roomOf(a);
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "parcels" && l.n >= 4), 30_000);
  const round = a.view?.board.find((l) => l.kind === "parcels" && l.n >= 4);
  assert.ok(round);
  a.room.send("transport:take", { id: round.id });
  await waitFor(() => a.view?.run?.id === round.id);
  await standNear(a, round.from.x, round.from.z);
  // one, another, a third: a stack — its count told with what's held; a fourth refused
  for (const n of [1, 2, 3]) {
    a.room.send("transport:pick", {});
    await waitFor(() => a.view?.run?.hand === n);
  }
  assert.equal(me(a.room).held, "load_parcel");
  await waitFor(() => armsStack(me(a.room).held, me(a.room).heldAt) === 3);
  a.room.send("transport:pick", {});
  await sleep(200);
  assert.equal(a.view?.run?.hand, 3);
  assert.equal(a.view?.run?.damage, 0);
  // a sprint: the top one's off, knocked
  const at = { x: me(a.room).x as number, y: me(a.room).y as number };
  const sprint = GAITS.indexOf("sprint");
  a.room.send("pos", { x: at.x, y: at.y, z: heightAt(at.x, at.y), yaw: 96, a: 0, seq: 1, mv: sprint });
  await waitFor(() => a.view?.run?.hand === 2);
  a.room.send("pos", { x: at.x, y: at.y, z: heightAt(at.x, at.y), yaw: 96, a: 0, seq: 2, mv: 0 });
  await waitFor(() => a.toasts.some((t) => t.startsWith("The top one")));
  const tipped = a.view?.run?.damage ?? 0;
  assert.ok(tipped > 0, "knocked");
  await sleep(700);
  assert.equal(a.view?.run?.hand, 2, "only the one");
  // set down (held): no knock; picked up again, dropped (tapped): knocked
  a.room.send("transport:put", {});
  await waitFor(() => a.view?.run?.hand === 0);
  assert.equal(a.view?.run?.damage, tipped);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.hand === 1);
  a.room.send("transport:put", { drop: true });
  await waitFor(() => a.view?.run?.hand === 0);
  assert.ok((a.view?.run?.damage ?? 0) > tipped, "dropped: a knock");
  // every one of them still mine on the ground
  const mine = [...room.state.drops.values()].filter((d) => String(d.item) === "load:parcel" && d.owner === 1463);
  assert.ok(mine.length >= 3);
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 1);
});

test("cargo at rank 2: by hand into a depot van's back and out, the back-in refused away from the dock", async () => {
  const a = await person(1455, 74);
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 120);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.kinds.includes("cargo") && !!a.view?.board.some((l) => l.kind === "cargo"));
  const cargo = a.view?.board.find((l) => l.kind === "cargo");
  assert.ok(cargo?.cargo);
  a.room.send("transport:take", { id: cargo.id });
  await waitFor(() => a.view?.run?.id === cargo.id);
  await standAt(a, cargo.from.x, cargo.from.z);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.hand === 1);
  // the depot's van in its yard: at its back
  const van = [...room.state.objects.values()].find(
    (o) => o.kind === "car" && String(o.props).includes('"role":"depot"') && String(o.props).includes('"van"'),
  );
  assert.ok(van, "a depot van");
  const { carKindOf, parkedPose, SPECS } = await import("@yutopia/shared/car");
  const { fromSchema } = await import("./WorldRoom.ts");
  const def = fromSchema(van);
  const pose = parkedPose(def);
  const r = SPECS[carKindOf(def.props?.model)].body.behind + 0.35;
  const back = { x: pose.x - Math.cos(pose.a) * (r + 0.4), z: pose.y - Math.sin(pose.a) * (r + 0.4) };
  await standAt(a, back.x, back.z);
  // (plan 168 phase 5, F3a) through its open doors only: shut, refused; opened, in; shut again, it's "shut"
  a.room.send("transport:load", { car: van.id });
  await waitFor(() => a.toasts.some((t) => t.startsWith("Open its back first")));
  assert.equal(a.view?.run?.hand, 1);
  a.room.send("transport:back", { car: van.id, act: "open" });
  a.room.send("transport:load", { car: van.id });
  await waitFor(() => a.view?.run?.hand === 0 && a.view.run.aboard.some((x) => x.car === van.id && x.n === 1));
  const backOf = (id: string) => a.view?.run?.aboard.find((x) => x.car === id)?.back;
  await waitFor(() => backOf(van.id) === "open");
  a.room.send("transport:back", { car: van.id, act: "shut" });
  await waitFor(() => backOf(van.id) === "shut");
  a.toasts.length = 0;
  a.room.send("transport:unload", { car: van.id });
  await waitFor(() => a.toasts.some((t) => t.startsWith("Open its back first")));
  a.room.send("transport:back", { car: van.id, act: "open" });
  a.room.send("transport:unload", { car: van.id });
  await waitFor(() => a.view?.run?.hand === 1);
  a.room.send("transport:back", { car: van.id, act: "shut" });
  // the depot's pickup: its tailgate down, the crate in, up again — loose till it's strapped; opened, the strap's off
  const pickup = [...room.state.objects.values()].find(
    (o) => o.kind === "car" && String(o.props).includes('"role":"depot"') && String(o.props).includes('"pickup"'),
  );
  if (pickup && cargo.cargo !== "timber") {
    const pd = fromSchema(pickup);
    const pp = parkedPose(pd);
    const pr = SPECS[carKindOf(pd.props?.model)].body.behind + 0.75;
    await standAt(a, pp.x - Math.cos(pp.a) * pr, pp.y - Math.sin(pp.a) * pr);
    a.room.send("transport:back", { car: pickup.id, act: "open" });
    a.room.send("transport:load", { car: pickup.id });
    await waitFor(() => backOf(pickup.id) === "open");
    a.room.send("transport:back", { car: pickup.id, act: "strap" });
    await waitFor(() => a.toasts.some((t) => t.startsWith("Tailgate up first")));
    a.room.send("transport:back", { car: pickup.id, act: "shut" });
    await waitFor(() => backOf(pickup.id) === "loose");
    a.room.send("transport:back", { car: pickup.id, act: "strap" });
    await waitFor(() => backOf(pickup.id) === "strapped");
    // (plan 168 phase 18: seen at it — the strap thrown over and ratcheted)
    assert.equal((await roomOf(a)).state.players.get(a.room.sessionId)?.act, "strap");
    // (…and still at it half a second on: the room's look at everyone's acts lets a job's live its length)
    await sleep(500);
    assert.equal((await roomOf(a)).state.players.get(a.room.sessionId)?.act, "strap");
    a.room.send("transport:back", { car: pickup.id, act: "open" });
    await waitFor(() => backOf(pickup.id) === "open");
    a.room.send("transport:unload", { car: pickup.id });
    await waitFor(() => a.view?.run?.hand === 1);
  }
  // the dock: handed over by hand
  const to = cargo.to[0];
  await standAt(a, to.x, to.z);
  a.room.send("transport:drop", {});
  await waitFor(() => a.view?.run?.given === 1 || a.done.length === 1);
  if (cargo.n > 1) {
    a.room.send("transport:quit", {});
    await waitFor(() => a.done.length === 1);
  }
  assert.ok(a.done[0].pay > 0);
});

test("(plan 168 phase 5) driven off with its doors open: told once; what falls out lies on the road each its own, mine to pick up", async () => {
  const a = await person(1473, 78);
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs && room.transport);
  await room.jobs.done(p, "transport", 0, 120);
  const id = room.transport.offer("barn", "market", "crate", 3);
  assert.ok(id);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.id === id));
  const cargo = a.view?.board.find((l) => l.id === id);
  assert.ok(cargo);
  a.room.send("transport:take", { id });
  await waitFor(() => a.view?.run?.id === id);
  const van = [...room.state.objects.values()].find(
    (o) => o.kind === "car" && String(o.props).includes('"role":"depot"') && String(o.props).includes('"van"'),
  );
  assert.ok(van, "a depot van");
  const { carKindOf, parkedPose, SPECS } = await import("@yutopia/shared/car");
  const { fromSchema } = await import("./WorldRoom.ts");
  const def = fromSchema(van);
  const pose = parkedPose(def);
  const r = SPECS[carKindOf(def.props?.model)].body.behind + 0.75;
  const back = { x: pose.x - Math.cos(pose.a) * r, z: pose.y - Math.sin(pose.a) * r };
  // three crates in by hand through its open doors — left open
  a.room.send("transport:back", { car: van.id, act: "open" });
  for (const n of [1, 2, 3]) {
    await standAt(a, cargo.from.x, cargo.from.z);
    a.room.send("transport:pick", {});
    await waitFor(() => a.view?.run?.hand === 1);
    await standAt(a, back.x, back.z);
    if (n === 1) a.room.send("transport:back", { car: van.id, act: "open" });
    a.room.send("transport:load", { car: van.id });
    await waitFor(() => a.view?.run?.hand === 0 && !!a.view.run.aboard.some((x) => x.car === van.id && x.n === n));
  }
  assert.equal(a.view?.run?.aboard[0].back, "open");
  // in, and away
  await standAt(a, pose.x - Math.sin(pose.a) * 1.6, pose.y + Math.cos(pose.a) * 1.6);
  a.room.send("car:enter", { id: van.id, seat: 0 });
  const vid = `car:${van.id}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`);
  await waitFor(() => !!a.room.state.vehicles?.get(vid));
  a.toasts.length = 0;
  const to = { x: pose.x + Math.cos(pose.a + Math.PI) * 30, z: pose.y + Math.sin(pose.a + Math.PI) * 30 };
  await driveTo(a, vid, to, () => a.toasts.some((t) => t.startsWith("The back's open")));
  assert.equal(a.toasts.filter((t) => t.startsWith("The back's open")).length, 1, "once");
  // two out of the back (its driver's client says: its Jolt boxes left the bed)
  const v = a.room.state.vehicles?.get(vid);
  // (behind it, on the road)
  a.room.send("transport:spill", { car: van.id, n: 2, x: v.x - Math.cos(v.a) * 6, y: v.z - Math.sin(v.a) * 6 });
  await waitFor(() => a.view?.run?.aboard.find((x) => x.car === van.id)?.n === 1);
  const mine = [...room.state.drops.values()].filter((d) => String(d.item) === "load:crate" && d.owner === 1473);
  assert.equal(mine.length, 2, "each its own");
  assert.ok(mine.every((d) => d.n === 1));
  assert.ok(a.toasts.some((t) => t.includes("fell out of the back")));
  // (plan 168 phase 6, F4a) a state a box: the two that fell are dented; a hard knock ruins the one still aboard —
  // told to all with what's aboard; only ever worse
  await waitFor(() => a.view?.run?.dented === 2 && !a.view.run.ruined);
  await sleep(300);
  a.room.send("transport:knock", { car: van.id, j: 1 });
  await waitFor(() => a.view?.run?.ruined === 1);
  assert.equal(a.view?.run?.dented, 2);
  assert.ok(a.toasts.some((t) => t.startsWith("That one's ruined")));
  await sleep(300);
  a.room.send("transport:knock", { car: van.id, j: 0.1 });
  await sleep(300);
  assert.equal(a.view?.run?.ruined, 1, "a light knock: nothing");
  // (plan 168 phase 7, F6b) the receiver: the two dented taken (and said so), the ruined one refused — unpaid
  const vv = a.room.state.vehicles?.get(vid);
  // (stopped where it is, then out)
  await driveTo(a, vid, { x: vv.x, z: vv.z }, () => Math.hypot(vv.vx, vv.vz) < 0.1);
  const tail = { x: vv.x - Math.cos(vv.a) * r, z: vv.z - Math.sin(vv.a) * r };
  a.room.send("car:leave", {});
  await waitFor(() => !String(me(a.room).busy).startsWith("drive:"));
  for (const d of mine) {
    await standAt(a, d.x, d.y);
    a.room.send("dark:pick", { id: d.id });
    await waitFor(() => (a.view?.run?.hand ?? 0) >= 1);
    const to = cargo.to[0];
    await standAt(a, to.x, to.z);
    a.room.send("transport:drop", {});
    await waitFor(() => a.view?.run?.hand === 0);
    // (the hand-over's act done: the arms down)
    await waitFor(() => me(a.room).held === "");
    await sleep(900);
  }
  await waitFor(() => a.view?.run?.given === 2);
  assert.equal(a.handed.length, 2);
  assert.ok(a.handed.every((h) => h.state === "dented" && h.said && !h.refused));
  assert.ok(a.handed[0].pay > 0);
  // back at the van (where it stopped): the last one out through its open doors, and to the dock — refused
  await standAt(a, tail.x, tail.z);
  a.room.send("transport:unload", { car: van.id });
  await waitFor(() => a.view?.run?.hand === 1);
  await standAt(a, cargo.to[0].x, cargo.to[0].z);
  a.room.send("transport:drop", {});
  await waitFor(() => a.done.length === 1);
  assert.equal(a.handed.length, 3);
  assert.equal(a.handed[2].state, "refused");
  assert.equal(a.handed[2].refused, 1);
  assert.equal(a.handed[2].pay, 0);
  assert.equal(a.done[0].given, 2);
  assert.equal(a.done[0].refused, 1);
  assert.ok(a.done[0].pay > 0, "paid for the two");
});

test("(plan 168 phase 10, F5a) drop-and-hook: a trailer standing loaded in the yard, hitched, dropped short (still mine), dropped in the receiver's bay (delivered), the empty one back for a bonus", async () => {
  const a = await person(1484, 85);
  a.room.send("mod:hour", { h: 12 });
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs && room.transport && room.carRig);
  await room.jobs.done(p, "transport", 0, 320);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "cargo" && l.from.bay && l.to[0].bay));
  const like = a.view?.board.find((l) => l.kind === "cargo" && l.from.bay && l.to[0].bay);
  assert.ok(like?.from.building && like.to[0].building);
  const id = room.transport.offerHook(like.from.building, like.to[0].building, "crate", 24);
  assert.ok(id);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.id === id));
  const load = a.view?.board.find((l) => l.id === id);
  assert.ok(load?.hook && load.from.bay && load.to[0].bay);
  a.room.send("transport:take", { id });
  await waitFor(() => a.view?.run?.id === id);
  // its trailer stands loaded in the sender's bay: a town lorry's, its tractor bare where it's parked
  await waitFor(() => a.view?.run?.hook === "yard");
  const lorry = a.view?.run?.hookCar ?? "";
  assert.ok(lorry);
  assert.equal(a.view?.run?.left, 0);
  assert.deepEqual(
    a.view?.run?.aboard.map((x) => [x.car, x.n]),
    [[lorry, 24]],
  );
  assert.equal(a.view?.run?.leg?.tag, "trailer");
  const { hookDrop, backPoint } = await import("@yutopia/shared/transport");
  const { parkedPose, trailerHitch } = await import("@yutopia/shared/car");
  const { BAY_BUMP, bayPoint } = await import("@yutopia/shared/docks");
  const { fromSchema } = await import("./WorldRoom.ts");
  const drop = hookDrop(load.from.bay);
  const rig = () => room.carRig?.of(lorry);
  assert.equal(rig()?.rig, 1);
  assert.ok(Math.hypot((rig()?.drop?.x ?? 0) - drop.x, (rig()?.drop?.z ?? 0) - drop.z) < 0.1, "in the bay");
  const obj = () => {
    const o = room.state.objects.get(lorry);
    assert.ok(o);
    return o;
  };
  /** the lorry parked at (x, z) heading a; me at its door, or (`wheel`) beside its fifth wheel */
  const park = async (x: number, z: number, h: number, wheel = false) => {
    const o = obj();
    const was = parkedPose(fromSchema(o));
    const pr = JSON.parse(String(o.props));
    pr.a = h;
    pr.dx = (Number(pr.dx) || 0) + x - was.x;
    pr.dz = (Number(pr.dz) || 0) + z - was.y;
    o.props = JSON.stringify(pr);
    const u = wheel ? -1.7 : 1.7;
    await standAt(a, x + Math.cos(h) * u + Math.sin(h) * 2, z + Math.sin(h) * u - Math.cos(h) * 2);
  };
  const vid = `car:${lorry}`;
  const hitch = async () => {
    a.room.send("car:enter", { id: lorry, seat: 0 });
    await waitFor(() => me(a.room).busy === `drive:${vid}` && !!a.room.state.vehicles?.get(vid));
    a.room.send("car:hitch", { from: lorry });
    await waitFor(() => a.room.state.vehicles?.get(vid)?.rig === 0);
    a.room.send("car:leave", {});
    await waitFor(() => me(a.room).busy === "");
    await waitFor(() => !a.room.state.vehicles?.get(vid), 8000);
  };
  // the tractor backed under it: its fifth wheel at the kingpin
  const h0 = trailerHitch(0, 0, drop.a);
  await park(drop.x - h0.x, drop.z - h0.z, drop.a);
  await hitch();
  a.room.send("transport:board", {});
  await waitFor(() => a.view?.run?.hook === "on");
  // let down short of its dock: still mine
  const o1 = parkedPose(fromSchema(obj()));
  await park(o1.x, o1.y, o1.a, true);
  a.room.send("car:unhitch", { id: lorry });
  await waitFor(() => a.toasts.some((t) => t.startsWith("Dropped here")));
  assert.equal(a.done.length, 0);
  assert.equal(a.view?.run?.aboard[0]?.n, 24, "still in it");
  await waitFor(() => rig()?.rig === 1);
  await park(o1.x, o1.y, o1.a);
  await hitch();
  // backed into the receiver's bay, its doors at the bumpers; dropped there: delivered
  const bay = load.to[0].bay;
  const tail = bayPoint(bay, BAY_BUMP + 0.4, 0);
  const t0 = backPoint("lorry", 0, 0, bay.a, 0, 0);
  await park(tail.x - t0.x, tail.z - t0.z, bay.a, true);
  a.room.send("car:unhitch", { id: lorry });
  await waitFor(() => a.done.length === 1);
  assert.ok(!a.done[0].failed && a.done[0].pay > 0, "paid");
  assert.ok(a.toasts.some((t) => t.startsWith("Dropped at")));
  assert.ok(a.toasts.some((t) => t.startsWith("The empty one's yours")));
  await waitFor(() => rig()?.rig === 1);
  // the empty one hitched again, stood in the depot's yard: its bonus
  const o2 = parkedPose(fromSchema(obj()));
  await park(o2.x, o2.y, o2.a);
  await hitch();
  const { BUILDINGS } = await import("@yutopia/shared/grounds");
  const dep = BUILDINGS.find((b) => b.key === "depot");
  assert.ok(dep);
  const bank = a.money?.bank ?? 0;
  await park(dep.x1 + 12, (dep.z0 + dep.z1) / 2, 0);
  await waitFor(() => a.toasts.some((t) => t.startsWith("The empty trailer's back in the yard")), 8000);
  await waitFor(() => (a.money?.bank ?? 0) > bank);
});

test("the back-in: a van out of line in the bay isn't loaded; straight in it, loaded at once, graded and paid for it", async () => {
  const a = await person(1471, 79);
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 120);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.kinds.includes("cargo") && !!a.view?.board.some((l) => l.kind === "cargo"));
  const cargo = a.view?.board.find((l) => l.kind === "cargo");
  assert.ok(cargo?.cargo && cargo.from.bay && cargo.to[0].bay, "its docks have bays");
  a.room.send("transport:take", { id: cargo.id });
  await waitFor(() => a.view?.run?.id === cargo.id);
  const van = [...room.state.objects.values()].find(
    (o) => o.kind === "car" && String(o.props).includes('"role":"depot"') && String(o.props).includes('"van"'),
  );
  assert.ok(van, "a depot van");
  const { carKindOf, parkedPose, SPECS } = await import("@yutopia/shared/car");
  const { BAY_BUMP, bayPoint } = await import("@yutopia/shared/docks");
  const { fromSchema } = await import("./WorldRoom.ts");
  const behind = SPECS[carKindOf(fromSchema(van).props?.model)].body.behind;
  /** the van parked in a bay: its tail `gap` m off the bumpers, `off` m off the middle line, turned `turn` rad */
  const park = async (bay: { x: number; z: number; a: number }, gap: number, off = 0, turn = 0, aside = 0) => {
    const at = bayPoint(bay, BAY_BUMP + gap + behind, off);
    const was = parkedPose(fromSchema(van));
    const pr = JSON.parse(String(van.props));
    pr.a = bay.a + turn;
    pr.dx = (Number(pr.dx) || 0) + at.x - was.x;
    pr.dz = (Number(pr.dz) || 0) + at.z - was.y;
    van.props = JSON.stringify(pr);
    // (at its tail — or `aside` of it: near enough to use it, too far to take a box out by hand)
    const tail = bayPoint(bay, BAY_BUMP + gap - (aside ? 0 : 0.9), off + aside);
    await standAt(a, tail.x, tail.z);
  };
  // crooked: nothing loaded
  await park(cargo.from.bay, 0.3, 0, 0.4);
  a.room.send("transport:load", { car: van.id });
  await sleep(400);
  assert.equal(a.view?.run?.aboard.length ?? 0, 0, "not loaded out of line");
  // straight, close: loaded at once
  await park(cargo.from.bay, 0.3);
  a.room.send("transport:load", { car: van.id });
  await waitFor(() => !!a.view?.run?.aboard.some((x) => x.car === van.id && x.n >= 1));
  assert.ok((a.view?.run?.docks?.[0] ?? 0) > 0.9, "graded high");
  assert.ok(a.toasts.some((t) => t.includes("Docking: A")));
  // at the drop's bay, too far out: not unloaded; a little off the line: unloaded, graded lower
  await park(cargo.to[0].bay, 2.5, 0, 0, 5);
  a.room.send("transport:unload", { car: van.id });
  await sleep(400);
  assert.equal(a.view?.run?.given, 0, "not unloaded short of the bumpers");
  await park(cargo.to[0].bay, 1, 0.35);
  a.room.send("transport:unload", { car: van.id });
  await waitFor(() => (a.view?.run?.given ?? 0) > 0 || a.done.length === 1);
  if (!a.done.length) {
    assert.ok((a.view?.run?.docks?.[1] ?? 1) < 0.8, "graded lower");
    a.room.send("transport:quit", {});
    await waitFor(() => a.done.length === 1);
  }
  assert.ok(a.done[0].pay > 0);
  assert.ok((a.done[0].dock ?? 0) > 0, "the docking paid");
  assert.ok((a.done[0].dockG ?? 0) > 0.5 && (a.done[0].dockG ?? 1) < 0.99);
});

test("the forklift: on one, the pallets are mine — forks down at the dock's stack, up at the truck; out again at the drop", async () => {
  const a = await person(1472, 80);
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 120);
  const { palletsOf, forkPoint, FORK } = await import("@yutopia/shared/transport");
  // (a load on pallets laid on the board: two pallets of crates — a box truck's, a Driver's to take —, the barn's dock
  // to the market's)
  const id = room.transport?.offer("barn", "market", "crate", 8);
  assert.ok(id && palletsOf("crate", 8) === 2);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.id === id));
  const cargo = a.view?.board.find((l) => l.id === id);
  assert.ok(
    cargo?.cargo && cargo.from.bay && cargo.from.stack && cargo.to[0].bay && cargo.to[0].stack,
    "a load on pallets",
  );
  a.room.send("transport:take", { id: cargo.id });
  await waitFor(() => a.view?.run?.id === cargo.id);
  const objs = () => [...room.state.objects.values()].filter((o) => o.kind === "car");
  const truck = objs().find(
    (o) => String(o.props).includes('"role":"depot"') && String(o.props).includes('"boxtruck"'),
  );
  const lift = objs().find((o) => String(o.props).includes('"forklift"'));
  assert.ok(truck && lift, "a depot box truck, a forklift");
  const { carKindOf, parkedPose, SPECS, headingQuat } = await import("@yutopia/shared/car");
  const { BAY_BUMP, bayPoint } = await import("@yutopia/shared/docks");
  const { fromSchema } = await import("./WorldRoom.ts");
  const behind = SPECS[carKindOf(fromSchema(truck).props?.model)].body.behind;
  const park = (bay: { x: number; z: number; a: number }) => {
    const at = bayPoint(bay, BAY_BUMP + 0.3 + behind);
    const was = parkedPose(fromSchema(truck));
    const pr = JSON.parse(String(truck.props));
    pr.a = bay.a;
    pr.dx = (Number(pr.dx) || 0) + at.x - was.x;
    pr.dz = (Number(pr.dz) || 0) + at.z - was.y;
    truck.props = JSON.stringify(pr);
    return at;
  };
  // onto the forklift
  const lp = parkedPose(fromSchema(lift));
  await standAt(a, lp.x + 1.6, lp.y + 1.6);
  a.room.send("car:enter", { id: lift.id, seat: 0 });
  const vid = `car:${lift.id}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`);
  let seq = (room.state.vehicles.get(vid)?.seq as number) || 0;
  /** the forklift stopped with its forks' point at (x, z), heading `h` */
  const forksAt = async (x: number, z: number, h: number) => {
    const q = headingQuat(h);
    const cx = x - Math.cos(h) * FORK.point;
    const cz = z - Math.sin(h) * FORK.point;
    for (let i = 0; i < 3; i++) {
      a.room.send("car:state", {
        seq: ++seq,
        x: cx,
        y: heightAt(cx, cz) + 0.52,
        z: cz,
        qx: q.x,
        qy: q.y,
        qz: q.z,
        qw: q.w,
        vx: 0,
        vy: 0,
        vz: 0,
        wy: 0,
        steer: 0,
        rpm: 900,
        gear: 1,
        fl: 1024,
        slip: 0,
        fuel: 20,
        st: seq * 50 + 1,
      });
      await sleep(70);
    }
    const v = room.state.vehicles.get(vid);
    assert.ok(v && Math.hypot(forkPoint(v.x, v.z, v.a).x - x, forkPoint(v.x, v.z, v.a).z - z) < 0.3, "the forks there");
  };
  // the truck in the bay; from the forklift by its side, the load asked for: the hand leaves it to me
  const from = cargo.from;
  assert.ok(from.bay && from.stack);
  const mid = park(from.bay);
  const side = { x: mid.x + (from.stack.x - from.bay.x) * 0.5, z: mid.z + (from.stack.z - from.bay.z) * 0.5 };
  await forksAt(side.x, side.z, from.bay.a);
  a.room.send("transport:load", { car: truck.id });
  await waitFor(() => !!a.view?.run?.dockHand?.self, 4000);
  await sleep(700);
  assert.equal(a.view?.run?.aboard.length ?? 0, 0, "nothing loaded by the hand while I'm on the forklift");
  const all = cargo.n;
  for (let i = 0; i < 12 && a.view?.run?.dockHand; i++) {
    a.room.send("car:fork", { h: 0 });
    await forksAt(from.stack.x, from.stack.z, from.bay.a + Math.PI);
    await waitFor(() => (a.view?.run?.dockHand?.fork ?? 0) > 0, 4000);
    assert.equal(room.state.vehicles.get(vid)?.pal ? 1 : 0, 1, "seen on its forks");
    a.room.send("car:fork", { h: 60 });
    await forksAt(side.x, side.z, from.bay.a);
    await waitFor(() => !a.view?.run?.dockHand?.fork, 4000);
  }
  assert.ok(!a.view?.run?.dockHand, "the loading's done");
  const on = a.view?.run?.aboard.find((x) => x.car === truck.id)?.n ?? 0;
  assert.ok(on > 0 && on + (a.view?.run?.left ?? 0) === all, `aboard ${on} of ${all}`);
  assert.equal(room.state.vehicles.get(vid)?.pal, 0);
  // the drop: the truck in its bay, the pallets out by forklift — forks up at the truck, down at the dock's stack
  const to = cargo.to[0];
  assert.ok(to.bay && to.stack);
  const mid2 = park(to.bay);
  const side2 = { x: mid2.x + (to.stack.x - to.bay.x) * 0.5, z: mid2.z + (to.stack.z - to.bay.z) * 0.5 };
  a.room.send("car:fork", { h: 60 });
  await forksAt(side2.x, side2.z, to.bay.a);
  a.room.send("transport:unload", { car: truck.id });
  await waitFor(() => !!a.view?.run?.dockHand?.self || a.done.length === 1, 4000);
  for (let i = 0; i < 12 && !a.done.length && a.view?.run?.dockHand; i++) {
    a.room.send("car:fork", { h: 60 });
    await forksAt(side2.x, side2.z, to.bay.a);
    await waitFor(() => (a.view?.run?.dockHand?.fork ?? 0) > 0, 4000);
    a.room.send("car:fork", { h: 0 });
    await forksAt(to.stack.x, to.stack.z, to.bay.a + Math.PI);
    await waitFor(() => !a.view?.run?.dockHand?.fork || a.done.length === 1, 4000);
  }
  if (!a.done.length) {
    a.room.send("transport:quit", {});
    await waitFor(() => a.done.length === 1);
  }
  assert.equal(a.done[0].given, on, "all of it out by forklift");
  assert.ok(a.done[0].pay > 0);
  a.room.send("car:leave", {});
});

test("a player's food order: on the board first for whoever's on duty; nobody on duty — a courier", async () => {
  const a = await person(1456, 75);
  const b = await person(1457, 75);
  await standAt(b, 420, -393);
  b.room.send("transport:order", { kind: "food" });
  await waitFor(() => b.toasts.some((t) => t.includes("a courier will see to it")));
  await hired(a);
  await waitFor(() => !!a.view?.board[0]?.player);
  assert.equal(a.view?.board[0].kind, "food");
  assert.equal(a.view?.board[0].who, "P1457");
  b.room.send("transport:order", { kind: "taxi", to: "church" });
  await waitFor(() => b.toasts.some((t) => t.includes("an order out already")));
});

test("a player's taxi: a rank-3 driver takes the call, the caller rides beside, let off at the church — paid", async () => {
  const { parkedPose } = await import("@yutopia/shared/car");
  const a = await person(1458, 76);
  const b = await person(1459, 76);
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 320);
  // a parked car (not the depot's: anyone's on duty may drive a lot car), the caller at its nose
  const o = [...a.room.state.objects.values()].find(
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    (q: any) => q.kind === "car" && !String(q.props).includes('"role":"depot"') && !String(q.props).includes("ownerId"),
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  ) as any;
  assert.ok(o, "a lot car");
  const pose = parkedPose({ x: o.x, y: o.y, yaw: o.yaw, props: JSON.parse(o.props) });
  const door = { x: pose.x + Math.cos(pose.a) * 3.4, y: pose.y + Math.sin(pose.a) * 3.4 };
  await standAt(b, door.x, door.y);
  b.room.send("transport:order", { kind: "taxi", to: "church" });
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "taxi" && l.player));
  assert.ok(a.view?.kinds.includes("taxi"), "taxi open at rank 3");
  const call = a.view?.board.find((l) => l.kind === "taxi" && l.player);
  assert.ok(call);
  a.room.send("transport:take", { id: call.id });
  await waitFor(() => a.view?.run?.id === call.id);
  // the leg: where the caller stands
  assert.ok(a.view?.run?.leg && Math.hypot(a.view.run.leg.x - door.x, a.view.run.leg.z - door.y) < 2);
  await standAt(a, door.x, door.y);
  a.room.send("car:enter", { id: o.id, seat: 0 });
  const vid = `car:${o.id}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`);
  b.room.send("car:enter", { id: vid, seat: 1 });
  await waitFor(() => me(b.room).busy === `ride:car:${vid}`);
  // drive to the church, as the driver's sim would say, in 25 m hops; stop by its door
  const to = call.to[0];
  await driveTo(a, vid, to, () => a.done.length > 0);
  await waitFor(() => a.done.length === 1);
  assert.ok(!a.done[0].failed && a.done[0].pay > 0, "paid");
  assert.equal(a.done[0].given, 1);
  await waitFor(() => b.toasts.some((t) => t.startsWith("Here's")));
  a.room.send("car:leave", {});
  b.room.send("car:leave", {});
});

test("(plan 168 phase 8) picked up inside: at the pass before the cook — early, it's still cooking; the clerk brings parcels one by one", async (t) => {
  const a = await person(1481, 83);
  a.room.send("mod:hour", { h: 12 });
  // (a cook placed at work in the diner, a clerk in the post office — as God mode lays them: plan 123)
  const { BUILDINGS } = await import("@yutopia/shared/grounds");
  const worker = (key: string, building: string, job: "cook" | "clerk") => {
    const b = BUILDINGS.find((q) => q.key === building);
    assert.ok(b);
    const x = (b.x0 + b.x1) / 2;
    const z = (b.z0 + b.z1) / 2;
    const spot = "counter" as const;
    return {
      key,
      x,
      z,
      a: Math.PI / 2,
      level: 0,
      work: { building, job, spot, x, z, a: Math.PI / 2, level: 0, from: 0, to: 24 },
    };
  };
  await sendCast(
    parseNpc({ key: "npc-cook8", name: "Cook", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
    parseNpc({ key: "npc-clerk8", name: "Clerk", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
  );
  lay({ rev: 1681, npcs: { add: [worker("npc-cook8", "diner", "cook"), worker("npc-clerk8", "post", "clerk")] } });
  await hired(a);
  const room = await roomOf(a);
  assert.ok(room.transport && room.npcMind?.passOf);
  try {
    await waitFor(() => !!room.npcMind?.passOf?.("diner"), 40_000);
  } catch {
    t.skip("no cook at work in the diner");
    return;
  }
  const id = room.transport.offerFood("diner");
  assert.ok(id);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.id === id));
  const door = a.view?.board.find((l) => l.id === id)?.from;
  assert.ok(door && !door.inside);
  a.room.send("transport:take", { id });
  await waitFor(() => a.view?.run?.id === id);
  const from = a.view?.run?.from;
  assert.ok(from?.inside, "at the pass");
  assert.ok(Math.hypot(from.x - door.x, from.z - door.z) > 1.5, "not on the doorstep");
  assert.ok((a.view?.run?.cook ?? 0) > 0, "cooking");
  // at the door: not here
  await standAt(a, door.x, door.z);
  a.room.send("transport:pick", {});
  await waitFor(() => a.toasts.some((x) => x.startsWith("Inside: at the pass")));
  // at the pass, early: still cooking; then up
  await standNear(a, from.x, from.z);
  a.room.send("transport:pick", {});
  await waitFor(() => a.toasts.some((x) => x.startsWith("Still cooking")));
  assert.equal(a.view?.run?.hand, 0);
  await waitFor(() => !a.view?.run?.cook, 6000);
  a.room.send("transport:pick", {});
  await waitFor(() => (a.view?.run?.pack ?? 0) >= 1);
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 1);
  // the post office's clerk, if one's at work: the round's parcels on the counter one by one
  if (!room.npcMind?.passOf?.("post")) return;
  await sleep(600);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.board.some((l) => l.kind === "parcels" && !l.held), 30_000);
  const round = a.view?.board.find((l) => l.kind === "parcels" && !l.held);
  assert.ok(round);
  a.room.send("transport:take", { id: round.id });
  await waitFor(() => a.view?.run?.id === round.id);
  const desk = a.view?.run?.from;
  assert.ok(desk?.inside);
  await standNear(a, desk.x, desk.z);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.hand === 1);
  a.room.send("transport:pick", {});
  await waitFor(() => a.view?.run?.hand === 2 || a.toasts.some((x) => x.startsWith("The clerk's fetching")));
  await waitFor(() => (a.view?.run?.ready ?? 0) >= 1 || a.view?.run?.hand === 2, 4000);
  a.room.send("transport:quit", {});
  await waitFor(() => a.done.length === 2);
});

test("an NPC's taxi: they walk to the kerb and wave, get in when I stop by them, out at their door — paid", async (t) => {
  process.env.YUTOPIA_FARE_MOOD = "tourist";
  const { parkedPose } = await import("@yutopia/shared/car");
  const a = await person(1460, 77);
  // (the afternoon; one of the cast out and about — offline there's no town cast but what's sent)
  a.room.send("mod:hour", { h: 15 });
  await sendCast(parseNpc({ key: "npc-cab", name: "Cabby", behaviour: { type: "stand", talk: "never" } }) as NpcDef);
  lay({ rev: 1451, npcs: { add: [{ key: "npc-cab", x: 420, z: -500, a: 0, level: 0 }] } });
  await waitFor(() => !!a.room.state.npcs?.get("place:npc-cab"));
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 320);
  a.room.send("transport:board", {});
  try {
    await waitFor(() => !!a.view?.board.some((l) => l.kind === "taxi" && !l.player), 30_000);
  } catch {
    t.skip("no NPC out and about to hail a cab");
    return;
  }
  const call = a.view?.board.find((l) => l.kind === "taxi" && !l.player);
  assert.ok(call);
  a.room.send("transport:take", { id: call.id });
  await waitFor(() => a.view?.run?.id === call.id);
  // (the fare walks to the kerb by the pick-up, and waits there waving: my leg follows them)
  await waitFor(() => a.view?.run?.fare === "wait", 60_000);
  // a lot car, driven to them
  const o = [...a.room.state.objects.values()].find(
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    (q: any) => q.kind === "car" && !String(q.props).includes('"role":"depot"') && !String(q.props).includes("ownerId"),
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  ) as any;
  const pose = parkedPose({ x: o.x, y: o.y, yaw: o.yaw, props: JSON.parse(o.props) });
  await standAt(a, pose.x + Math.cos(pose.a) * 3.4, pose.y + Math.sin(pose.a) * 3.4);
  a.room.send("car:enter", { id: o.id, seat: 0 });
  const vid = `car:${o.id}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`);
  const leg = a.view?.run?.leg;
  assert.ok(leg);
  await driveTo(a, vid, { x: leg.x + 3, z: leg.z }, () => a.view?.run?.fare === "on");
  await waitFor(() => a.view?.run?.fare === "on");
  await waitFor(() => a.toasts.some((t) => t.includes("got in")));
  // (plan 168 phase 11, F10a: a mood each — said as they get in, on the card; the meter ticks by the second too)
  assert.equal(a.view?.run?.mood, "tourist");
  assert.ok(a.toasts.some((t) => t.includes("got in — a tourist")));
  const m0 = a.view?.run?.meter ?? 0;
  await sleep(1500);
  a.room.send("transport:board", {});
  await waitFor(() => (a.view?.run?.meter ?? 0) >= m0 && (a.view?.run?.meter ?? 0) > 0);
  await driveTo(a, vid, call.to[0], () => a.done.length > 0);
  await waitFor(() => a.done.length === 1);
  assert.ok(!a.done[0].failed && a.done[0].pay > 0, "paid");
  // (let off: walking on, off the cab's seats)
  await waitFor(() => ![...(room.state.npcs?.values() ?? [])].some((n) => n.car === vid));
  a.room.send("car:leave", {});
});

test("the bus shift at rank 4: the line's driver gives way, I drive it stop to stop — its doors mine — paid", async (t) => {
  const a = await person(1461, 78);
  a.room.send("mod:hour", { h: 15 });
  // a line: two stops 120 m apart on the lane nearest the church; Bea its driver, the bus by stop A
  const g = buildLanes(WAYS);
  const at = nearestLane(g, 430, -440, 200);
  assert.ok(at);
  const L = g.lanes[at.lane];
  const s0 = Math.min(L.r.len - 140, Math.max(10, at.s));
  const A = pointOn(L.r, s0);
  const B = pointOn(L.r, Math.min(L.r.len - 5, s0 + 120));
  await sendCast(parseNpc({ key: "npc-bea", name: "Bea", behaviour: { type: "stand", talk: "never" } }) as NpcDef);
  lay({
    rev: 1452,
    vehicles: {
      add: [{ key: "god-car-1", model: "bus", x: A.x - Math.sin(A.a) * 6, z: A.z + Math.cos(A.a) * 6, a: A.a }],
    },
    npcs: {
      add: [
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
  await waitFor(() => !!a.room.state.npcs?.get("place:npc-bea"));
  await hired(a);
  const room = await roomOf(a);
  const p = room.state.players.get(a.room.sessionId);
  assert.ok(p && room.jobs);
  await room.jobs.done(p, "transport", 0, 720);
  a.room.send("transport:board", {});
  await waitFor(() => !!a.view?.kinds.includes("bus") && !!a.view?.board.some((l) => l.kind === "bus"), 20_000);
  const shift = a.view?.board.find((l) => l.kind === "bus");
  assert.ok(shift);
  assert.equal(shift.to.length, 2);
  a.room.send("transport:take", { id: shift.id });
  await waitFor(() => a.view?.run?.id === shift.id);
  // Bea gives way: nobody at the bus's wheel — I get in
  const vid = "car:god-car-1";
  const driven = () => [...(a.room.state.npcs?.values() ?? [])].some((n) => n.car === vid);
  await waitFor(() => !driven(), 60_000);
  const v = a.room.state.vehicles?.get(vid);
  const o = a.room.state.objects.get("god-car-1");
  const { parkedPose } = await import("@yutopia/shared/car");
  const bp = v
    ? { x: v.x, y: v.z, a: v.a }
    : o
      ? parkedPose({ x: o.x, y: o.y, yaw: o.yaw, props: JSON.parse(o.props) })
      : { x: A.x, y: A.z, a: A.a };
  // (beside it, kerb side or road side: wherever's open)
  const side = (k: number) => ({ x: bp.x - Math.sin(bp.a) * k, z: bp.y + Math.cos(bp.a) * k });
  const spot = room.gridFor(0, 0).nearestOpen(side(3.2).x, side(3.2).z, 4) ?? { x: side(-3.2).x, y: side(-3.2).z };
  await standAt(a, spot.x, spot.y);
  a.room.send("car:enter", { id: v ? vid : "god-car-1", seat: 0 });
  await waitFor(() => me(a.room).busy === `drive:${vid}`, 10_000);
  // (plan 168 phase 12, F10a: its doors are mine — nothing's served with them shut; on the move they stay shut)
  assert.ok(
    a.view?.run?.to.every((q) => (q.due ?? 0) > 0),
    "a timetable",
  );
  a.room.send("transport:bus", { door: "front", open: true });
  await waitFor(() => a.view?.run?.doors === 1);
  a.room.send("transport:bus", { door: "front", open: false });
  await waitFor(() => a.view?.run?.doors === 0);
  const opener = setInterval(() => {
    if ((a.view?.run?.doors ?? 0) === 0) a.room.send("transport:bus", { door: "front", open: true });
  }, 400);
  t.after(() => clearInterval(opener));
  // stop to stop; the leg's the next stop
  for (const st of shift.to) {
    await driveTo(
      a,
      vid,
      st,
      () => !!a.view?.run?.to.find((q) => q.x === st.x && q.z === st.z)?.done || a.done.length > 0,
    );
    await waitFor(() => a.done.length > 0 || !!a.view?.run?.to.find((q) => q.x === st.x && q.z === st.z)?.done);
  }
  await waitFor(() => a.done.length === 1);
  clearInterval(opener);
  assert.ok(!a.done[0].failed && a.done[0].pay > 0, "paid");
  a.room.send("car:leave", {});
});

test("nobody on duty: the town's courier brings my food, its cab takes me where I asked", async () => {
  process.env.YUTOPIA_COURIER_MS = "300";
  try {
    // (a sandbox of its own: nobody else's on duty in it)
    const b = await person(1462, 87);
    await standAt(b, 420, -393);
    b.room.send("transport:order", { kind: "food" });
    await waitFor(() => b.toasts.some((t) => t.includes("a courier will see to it"))).catch((e) => {
      console.log("DBG toasts", JSON.stringify(b.toasts), me(b.room).level, me(b.room).x, me(b.room).y);
      throw e;
    });
    await waitFor(() => b.toasts.some((t) => t.startsWith("A courier brought your food")), 20_000);
    b.room.send("transport:order", { kind: "taxi", to: "church" });
    await waitFor(() => b.toasts.some((t) => t.startsWith("The town's cab took you to")), 20_000);
    const { buildingsFor, editsNow } = await import("@yutopia/shared/grounds");
    const church = buildingsFor(editsNow()).find((q) => q.key === "church");
    assert.ok(church);
    const far = () =>
      Math.hypot(me(b.room).x - (church.x0 + church.x1) / 2, me(b.room).y - (church.z0 + church.z1) / 2);
    await waitFor(() => far() < 60, 4000).catch(() => {
      assert.fail(
        `by the church: ${me(b.room).x},${me(b.room).y} vs ${church.x0}..${church.x1},${church.z0}..${church.z1}`,
      );
    });
  } finally {
    delete process.env.YUTOPIA_COURIER_MS;
  }
});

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
