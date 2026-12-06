import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME, type ServerMessages, spaceStoreyOf } from "@yutopia/shared";
import { AIM_BLADE } from "@yutopia/shared/beam";
import { parkedPose } from "@yutopia/shared/car";
import {
  CHOP_SHOP,
  CONTACT,
  CONTACT_ID,
  type CrimeBoard,
  type CrimeSelf,
  carries,
  FENCE,
  FENCE_ID,
  fenceCut,
  fenceDay,
  goodWorth,
  HOT,
  hasPhone,
  type NicoText,
  nerveOf,
  npcWallet,
  orderBase,
  SEEN,
  SHOUTS,
  wealthOf,
} from "@yutopia/shared/crime";
import { heightAt } from "@yutopia/shared/grounds";
import { type MoneyNote, payAt, RANK_XP } from "@yutopia/shared/jobs";
import { type LawSelf, lawStars, UNKNOWN_SUSPECT } from "@yutopia/shared/law";
import { LOCK, lockOf, WIRE } from "@yutopia/shared/lock";
import { MV_AIM, packMv, yawToByte } from "@yutopia/shared/move";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { Client, type Room } from "colyseus.js";

// The criminal (docs/plan/147-criminal.md): hired by the contact upstairs in the Bar (F4a); a gun on a player — told,
// their hands up, their cash taken (F3a: on hand, ≤ §500), hot till the fence makes it clean (a cut kept); a gun on a
// townsperson — hands up, their wallet taken, and their own call once let go (the law's stars); one who draws fires
// back; a clerk at a till — the bag fills while you stay; a car to order (rank 2): locked till picked (F6a), delivered
// to the chop shop's yard — paid by its condition, in cash.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (the law's and the crimes' clocks a tenth: hands up 2 s, a bag at most 4 s; no NPC officers)
process.env.YUTOPIA_LAW_SCALE = "0.1";
process.env.YUTOPIA_LAW_COPS = "0";
// (plan 170: fear's own clock — a third, so a stance can be seen before the next)
process.env.YUTOPIA_FEAR_SCALE = "0.3";

const PORT = 33800 + Math.floor(Math.random() * 100); // (its own hundred)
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
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const npc = (room: Room, id: string): any => room.state.npcs?.get(id);

interface Person {
  room: Room;
  crime: CrimeSelf | null;
  board: CrimeBoard | null;
  law: LawSelf | null;
  money: MoneyNote | null;
  aimed: string[];
  shots: number;
  locked: string[];
  toasts: string[];
  inv: boolean;
  /** (plan 153) the delivery's stages as told */
  stages: string[];
  /** (plan 170 phase 7) what the lock's panel was told */
  feels: LockTold[];
  /** (plan 170 phase 8) what came of the wires */
  wires: WireTold[];
}
type WireTold = ServerMessages["crime:wirefeel"];
/** (plan 170 phase 8) a car wired as a hand would: pairs of wires tried till the dash lamp, then the starter's wire
 *  tapped on each cough — once off it first (a flood), to see it clear. */
async function wireByFeel(p: Person, id: string, flood = false) {
  p.wires.length = 0;
  let found: WireTold | undefined;
  for (let a = 0; a < 4 && !found; a++)
    for (let b = a + 1; b < 4 && !found; b++) {
      const n = p.wires.length;
      p.room.send("crime:wiretry", { id, a, b });
      await waitFor(() => p.wires.length > n, 2000);
      const m = p.wires[n];
      if (m.coughs) found = m;
      else assert.equal(m.spark, true);
    }
  assert.ok(found?.coughs, "the pair found by touch");
  let zero = Date.now() + (found.start ?? 0);
  if (flood) {
    // (a tap before the first cough: flooded — it comes round again)
    const n = p.wires.length;
    p.room.send("crime:wiretap", { id });
    await waitFor(() => p.wires.length > n, 2000);
    assert.equal(p.wires[n].flood, WIRE.flood);
    zero = Date.now() + WIRE.flood;
    p.room.send("crime:wiretap", { id });
  }
  for (const [i, c] of found.coughs.entries()) {
    await sleep(Math.max(0, zero + c + 120 - Date.now()));
    const n = p.wires.length;
    p.room.send("crime:wiretap", { id });
    await waitFor(() => p.wires.length > n, 2000);
    assert.equal(p.wires[n].taps, i + 1, `tap ${i + 1} on its cough`);
  }
  assert.equal(p.wires.at(-1)?.done, true);
  return found;
}
type LockTold = ServerMessages["crime:lockfeel"];
/** (plan 170 phase 7) a lock picked as a hand would: each pin tried for the stiff one, that one lifted to its click — a
 *  false set eased —, till it's open. Never the answer: only what's felt. */
async function pickByFeel(p: Person, id: string) {
  p.feels.length = 0;
  p.room.send("crime:picking", { id });
  await waitFor(() => p.feels.length > 0, 3000);
  const pins = p.feels[0].pins;
  const set = new Set<number>();
  const send = async (pin: number, lift: number, tension: number) => {
    const n = p.feels.length;
    p.room.send("crime:lock", { pin, lift, tension });
    await sleep(30);
    return p.feels.slice(n).flatMap((f) => f.feel);
  };
  for (let guard = 0; guard < 40 && !p.feels.some((f) => f.done); guard++) {
    for (let pin = 0; pin < pins && !p.feels.some((f) => f.done); pin++) {
      if (set.has(pin)) continue;
      let felt = await send(pin, 0.12, 0.55);
      if (!felt.includes("bind")) {
        await send(pin, 0, 0.55);
        continue;
      }
      let tension = 0.55;
      for (let lift = 0.14; lift <= 0.9; lift += 0.02) {
        felt = await send(pin, lift, tension);
        if (felt.includes("click")) {
          set.add(pin);
          break;
        }
        if (felt.includes("false")) {
          // (the deeper click: eased, back down, up again)
          tension = 0.3;
          await send(pin, 0, tension);
          lift = 0.1;
        }
      }
      await send(pin, 0, 0.55);
    }
  }
  assert.equal(p.feels.find((f) => f.done)?.done, "open", "picked by feel");
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = {
    room,
    crime: null,
    board: null,
    law: null,
    money: null,
    aimed: [],
    shots: 0,
    locked: [],
    toasts: [],
    inv: false,
    stages: [],
    feels: [],
    wires: [],
  };
  room.onMessage("crime:lockfeel", (m: LockTold) => {
    who.feels.push(m);
  });
  room.onMessage("crime:wirefeel", (m: WireTold) => {
    who.wires.push(m);
  });
  room.onMessage("crime", (m: CrimeSelf) => {
    who.crime = m;
    if (m.deliver && who.stages.at(-1) !== m.deliver.stage) who.stages.push(m.deliver.stage);
  });
  room.onMessage("crime:board", (m: CrimeBoard) => {
    who.board = m;
  });
  room.onMessage("crime:aimed", (m: { by: string }) => who.aimed.push(m.by));
  room.onMessage("crime:npcshot", () => {
    who.shots++;
  });
  room.onMessage("crime:locked", (m: { id: string }) => who.locked.push(m.id));
  room.onMessage("law", (m: LawSelf) => {
    who.law = m;
  });
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("dark:pockets", () => {
    who.inv = true;
  });
  room.onMessage("*", (t, m) => {
    if (process.env.DBG && /car|no|crime/.test(String(t))) console.log("MSG", t, JSON.stringify(m).slice(0, 200));
  });
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null && who.inv);
  room.send("mod:hour", { h: 12 });
  return who;
}
const schemaOf = async (p: Person) => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  const r = [...WorldRoom.live].find((q) => q.state.players.has(p.room.sessionId));
  assert.ok(r);
  const q = r.state.players.get(p.room.sessionId);
  assert.ok(q);
  return { r, q };
};
async function standAt(p: Person, x: number, z: number, level = 0) {
  p.room.send("teleport", { to: { x, y: z, level } });
  await waitFor(() => me(p.room).level === level && Math.hypot(me(p.room).x - x, me(p.room).y - z) < 2.5).catch(() => {
    throw new Error(`teleport to ${x},${z}/${level}: at ${me(p.room).x},${me(p.room).y} level ${me(p.room).level}`);
  });
  await sleep(150);
  const at = { x: me(p.room).x as number, y: me(p.room).y as number };
  const z0 = level === 0 ? heightAt(at.x, at.y) : (me(p.room).z as number);
  p.room.send("pos", { x: at.x, y: at.y, z: z0, yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(120);
}
/** A gun out and on (tx, ty): the revolver drawn, aimed there (held — the pos sent again and again). */
async function aimAt(p: Person, tx: number, ty: number, ms: number) {
  const m = me(p.room);
  const yaw = Math.atan2(ty - m.y, tx - m.x);
  const z = m.level === 0 ? heightAt(m.x, m.y) : m.z;
  const t = Date.now();
  while (Date.now() - t < ms) {
    p.room.send("pos", {
      x: m.x,
      y: m.y,
      z,
      a: 0,
      seq: 0,
      mv: packMv("still") | MV_AIM,
      yaw: yawToByte(yaw + AIM_BLADE), // (aiming, the body's bladed: shared beam.ts)
      pitch: 0,
    });
    await sleep(100);
  }
}
async function gunOut(p: Person) {
  p.room.send("mod:refill", { kit: true });
  await sleep(300);
  p.room.send("arms:draw", { slot: 0 });
  await waitFor(() => !!me(p.room).gun);
}
async function hiredAtTheContact(p: Person) {
  const lv = spaceStoreyOf(CONTACT.key, CONTACT.storey)?.index ?? -1;
  assert.ok(lv > 0, "the bar's upstairs is laid");
  await waitFor(() => npc(p.room, CONTACT_ID)?.level === lv, 3000);
  await standAt(p, CONTACT.x + 1, CONTACT.y, lv);
  p.room.send("jobs:hire", { job: "criminal" });
  await waitFor(() => String(me(p.room).jobs).includes("criminal"));
}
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
/** A townsperson's key by their nerve (shared crime.ts nerveOf: 0.4–0.6 with no job) and what they carry. */
const keyWith = (base: string, ok: (nerve: number, carry: string, key: string) => boolean) => {
  for (let i = 0; i < 4000; i++)
    if (ok(nerveOf(`${base}${i}`), carries(`${base}${i}`), `${base}${i}`)) return `${base}${i}`;
  throw new Error(`no such key: ${base}`);
};
/** the gun lowered: no aim */
async function lower(p: Person) {
  const m = me(p.room);
  const z = m.level === 0 ? heightAt(m.x, m.y) : m.z;
  p.room.send("pos", { x: m.x, y: m.y, z, a: 0, seq: 0, mv: packMv("still"), yaw: m.yaw, pitch: 0 });
  await sleep(60);
}
const FIELD = { x: 300, z: -300 };
/** hired where they stand (the tests': the contact's upstairs in the Bar) */
// biome-ignore lint/suspicious/noExplicitAny: the room's hooks
async function hiredHere(r: any, q: any) {
  const list = r.jobs?.of(q.uid) ?? [];
  let j = list.find((x: { job: string }) => x.job === "criminal");
  if (!j) {
    j = { job: "criminal", xp: 0, hired: true, onDuty: true };
    list.push(j);
  }
  j.hired = true;
  j.onDuty = true;
}

test("hired by the contact upstairs in the Bar; a player held up: told, hands up, cash taken, cleaned at the fence", async () => {
  const a = await person(14701, 14701);
  const b = await person(14702, 14701);
  assert.ok(npc(a.room, FENCE_ID), "the fence by the chop shop");
  await hiredAtTheContact(a);
  // B's cash: §300 on them
  a.room.send("mod:pay", { userId: 14702, amount: 300, to: "cash" });
  await waitFor(() => (b.money?.cash ?? 0) >= 300);
  await standAt(b, FIELD.x, FIELD.z);
  await standAt(a, FIELD.x - 6, FIELD.z);
  await gunOut(a);
  await aimAt(a, me(b.room).x, me(b.room).y, 1300);
  await waitFor(() => b.aimed.includes("P14701"), 2000);
  // not up: nothing taken
  a.room.send("crime:take", { sid: b.room.sessionId });
  await sleep(300);
  assert.equal(b.money?.cash, 300);
  // hands up (the law's H), A beside them: taken, hot
  b.room.send("law:hands", { up: true });
  await sleep(200);
  await standAt(a, me(b.room).x - 1.2, me(b.room).y);
  a.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => (a.crime?.hot ?? 0) === 300);
  await waitFor(() => b.money?.cash === 0);
  assert.equal(b.money?.why, "robbed");
  // the fence: clean, a cut kept
  const cash0 = a.money?.cash ?? 0;
  await standAt(a, FENCE.x + 0.8, FENCE.y);
  a.room.send("crime:fence", {});
  await waitFor(() => (a.crime?.hot ?? 1) === 0);
  // (plan 170 phase 11: taken just now — still warm, his 35%)
  await waitFor(() => (a.money?.cash ?? 0) === cash0 + Math.round(300 * (1 - fenceCut(0))));
  b.room.send("law:hands", { up: false });
});

test("(170) a hold-up kept up: hands up, told down — on their knees —, the hand-over; the muzzle off, they bolt and call — stars", async () => {
  const a = await person(14711, 14711);
  await hiredAtTheContact(a);
  const key = keyWith("npc-crime-c", (n, c, k) => n < 0.46 && !c && hasPhone(k));
  const def = parseNpc({ key, name: "Cal", behaviour: { type: "stand", talk: "never" } }) as NpcDef;
  await sendCast(def);
  lay({ rev: 1471, npcs: { add: [{ key, x: FIELD.x + 8, z: FIELD.z, a: 0, level: 0 }] } });
  const id = `place:${key}`;
  await waitFor(() => !!npc(a.room, id));
  await standAt(a, FIELD.x, FIELD.z);
  await gunOut(a);
  const n = npc(a.room, id);
  // (fear's jolt past their nerve: the hands up at once — and mine to take from, by the wire)
  const aim1 = aimAt(a, n.x, n.y, 900);
  await waitFor(() => npc(a.room, id).act === "hands", 2000);
  await waitFor(() => a.crime?.victims?.[0]?.stance === "hands" && (a.crime?.held ?? []).includes(id), 2000);
  // (told down, the gun still on them: to their knees as the fear climbs)
  a.room.send("crime:shout", { line: SHOUTS.findIndex((l) => l[0].startsWith("Down")) });
  await waitFor(() => npc(a.room, id).act === "law-kneel", 3000);
  await aim1;
  await standAt(a, n.x - 1.4, n.y);
  void aimAt(a, n.x, n.y, 1500);
  // (plan 170 phase 1: the town's day is kept — the wallet emptied written)
  const days: { wallets: string[] }[] = [];
  const room0 = (await schemaOf(a)).r;
  assert.ok(room0.crime);
  room0.crime.dayKept = (_d, k) => days.push(k);
  a.room.send("crime:take", { npc: id });
  const day = Math.floor(Date.now() / 86_400_000);
  await waitFor(() => (a.crime?.hot ?? 0) === npcWallet(key, day));
  await waitFor(() => days.at(-1)?.wallets.includes(key) ?? false, 3000);
  // (plan 170 phase 4: plainly dressed — a plain wad; the phone's theirs still, and may be asked for)
  assert.ok((a.crime?.hot ?? 0) <= 60);
  assert.equal(a.crime?.victims?.[0]?.taken, true);
  assert.equal(a.crime?.victims?.[0]?.phone, true);
  assert.ok(!(a.crime?.goods ?? []).some((g) => g.kind === "phone"));
  // the muzzle off them: the fear drains — they bolt (a real run), and call once clear: the hold-up's three stars
  await sleep(1300);
  await lower(a);
  await waitFor(() => room0.npcMind?.held(id)?.mode === "flee", 4000);
  assert.equal((a.crime?.victims ?? []).length, 0);
  await waitFor(() => lawStars(me(a.room).law) >= 3, 9000);
  // (plan 153 F5a) a star off, no officer seeing them (none here): the law's ease, as a wardrobe change asks it
  const { r, q } = await schemaOf(a);
  const stars = lawStars(me(a.room).law);
  await sleep(300);
  assert.ok(r.law?.ease(q, 1));
  await waitFor(() => lawStars(me(a.room).law) === stars - 1, 3000);
  // (plan 153 F4a) the fence won't touch it with the police after you
  const hot = a.crime?.hot ?? 0;
  await standAt(a, FENCE.x + 0.8, FENCE.y);
  a.room.send("crime:fence", {});
  await waitFor(() => a.toasts.some((t) => t.includes("lose the police")), 3000);
  assert.equal(a.crime?.hot, hot);
  // booked: the hot taken as evidence
  r.crime?.lost(q.uid, "caught");
  await waitFor(() => (a.crime?.hot ?? 1) === 0);
  r.law?.woke(q);
  lay({ rev: 1472 });
});

test("(170) kept: hot cash and goods read when they come, written as they change — gone when caught", async () => {
  const a = await person(14901, 14901);
  const { r } = await schemaOf(a);
  assert.ok(r.crime);
  const store = new Map<number, { hot: number; hotAt: number; goods: { kind: string; n: number; at: number }[] }>();
  store.set(14902, {
    hot: 210,
    hotAt: Date.now() - 60_000,
    goods: [{ kind: "watch", n: 80, at: Date.now() - 60_000 }],
  });
  r.crime.kept = (uid, k) => store.set(uid, k);
  r.crime.keptOf = (uid) => store.get(uid) ?? null;
  const b = await person(14902, 14901);
  await waitFor(() => b.crime?.hot === 210, 3000);
  // (the sack in their hand again)
  await waitFor(() => me(b.room).held === "sack", 3000);
  const q = (await schemaOf(b)).q;
  r.crime.lost(q.uid, "caught");
  await waitFor(() => store.get(14902)?.hot === 0 && store.get(14902)?.goods.length === 0, 3000);
});

test("(170) nerve: one who won't be told stands and stares till the fear's on them; one who carries draws when the muzzle drops", async () => {
  const a = await person(14721, 14721);
  const brave = keyWith("npc-crime-b", (n, c) => n > 0.57 && !c);
  const armed = keyWith("npc-crime-d", (n, c) => n > 0.53 && c === "revolver");
  await sendCast(
    parseNpc({ key: brave, name: "Bo", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
    parseNpc({ key: armed, name: "Dee", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
  );
  lay({
    rev: 1473,
    npcs: {
      add: [
        { key: brave, x: FIELD.x + 11, z: FIELD.z + 20, a: 0, level: 0 },
        { key: armed, x: FIELD.x + 8, z: FIELD.z + 50, a: 0, level: 0 },
      ],
    },
  });
  const bid = `place:${brave}`;
  const did = `place:${armed}`;
  await waitFor(() => !!npc(a.room, bid) && !!npc(a.room, did));
  await standAt(a, FIELD.x, FIELD.z + 20);
  await gunOut(a);
  // (from 11 m, a revolver, by day: not enough for them — they stand there; kept on them, the hands go up)
  const b = npc(a.room, bid);
  const aim = aimAt(a, b.x, b.y, 1600);
  await waitFor(() => npc(a.room, bid).act === "freeze", 2000);
  assert.equal(a.crime?.victims?.[0]?.mood, "defiant");
  assert.deepEqual(a.crime?.held, [], "nothing to take from one who hasn't given in");
  await waitFor(() => npc(a.room, bid).act === "hands", 3000);
  await aim;
  await lower(a);
  // one who carries: hands up under the gun — and, the muzzle off them, their own out
  await standAt(a, FIELD.x, FIELD.z + 50);
  const d = npc(a.room, did);
  await aimAt(a, d.x, d.y, 900);
  await waitFor(() => ["hands", "law-kneel", "prone"].includes(npc(a.room, did).act), 2000);
  await lower(a);
  await waitFor(() => npc(a.room, did).act === "draw", 7000);
  await waitFor(() => a.shots >= 2, 5000);
  lay({ rev: 1474 });
});

test("a clerk at the market's till: the bag fills while you stay; the till's lighter after", async () => {
  const a = await person(14731, 14731);
  const { r } = await schemaOf(a);
  const f = r.structure.floors.find((q: { space?: string; storey?: number }) => q.space === "market" && !q.storey);
  assert.ok(f, "the market's ground storey");
  const g = r.gridFor(0, f.index);
  const spot = g.nearestOpen(f.grid.x0 + f.grid.w / 2, f.grid.y0 + f.grid.h / 2, 4);
  assert.ok(spot);
  const key = "npc-crime-till";
  const def = parseNpc({ key, name: "Tia", behaviour: { type: "stand", talk: "never" } }) as NpcDef;
  await sendCast(def);
  lay({
    rev: 1475,
    npcs: {
      add: [
        {
          key,
          x: spot.x,
          z: spot.y,
          a: 0,
          level: f.index,
          work: {
            building: "market",
            job: "cashier",
            spot: "till",
            x: spot.x,
            z: spot.y,
            a: 0,
            level: f.index,
            from: 0,
            to: 24,
          },
        },
      ],
    },
  });
  const id = `place:${key}`;
  await waitFor(() => !!npc(a.room, id));
  await waitFor(() => r.npcMind?.held(id)?.work?.building === "market", 20_000).catch((e) => {
    throw new Error(`${e}: ${JSON.stringify(r.npcMind?.held(id))} ${JSON.stringify(r.npcMind?.doing(key))}`);
  });
  await standAt(a, spot.x - 3, spot.y, f.index);
  await gunOut(a);
  // (plan 170 phase 5: by stages — hands up, the drawer opened, bagging it; the till's own cash leaving it)
  const aim = aimAt(a, spot.x, spot.y, 9000);
  await waitFor(() => a.crime?.bag?.stage === "hands" && npc(a.room, id).act === "hands", 2500);
  await waitFor(() => a.crime?.bag?.stage === "open" || a.crime?.bag?.stage === "bag", 3000);
  await waitFor(() => npc(a.room, id).act === "fill" && (a.crime?.bag?.n ?? 0) > 30, 4000);
  const left0 = a.crime?.bag?.left ?? 0;
  // (kept on them, they bag all of it: "that's all" — hands up again, nothing more to come)
  await waitFor(() => a.crime?.bag?.stage === "done", 12_000);
  assert.equal(a.crime?.bag?.left, 0);
  assert.ok(left0 > 0);
  const n = a.crime?.bag?.n ?? 0;
  assert.ok(n >= 300, `the whole till: ${n}`);
  // walked out: it's mine, hot; the bell after — and the clerk's own call once I've had time to be gone
  await aim.catch(() => {});
  await lower(a);
  assert.equal(lawStars(me(a.room).law), 0, "nobody's called while the gun was on them");
  await standAt(a, FIELD.x, FIELD.z);
  await waitFor(() => a.crime?.bag === null && (a.crime?.hot ?? 0) === n, 3000);
  await waitFor(() => lawStars(me(a.room).law) >= 4, 6000);
  lay({ rev: 1476 });
});

test("a car to order (rank 2): locked till picked, hotwired, delivered to the chop shop — paid in cash by condition", async () => {
  const a = await person(14741, 14741);
  await hiredAtTheContact(a);
  // (rank 2: orders open)
  a.room.send("crime:board", {});
  await waitFor(() => a.board !== null);
  assert.equal(a.board?.orders.length, 0, "no cars at rank 1");
  const { r, q } = await schemaOf(a);
  await r.jobs?.done(q, "criminal", 0, 120);
  a.board = null;
  a.room.send("crime:board", {});
  const board = () => a.board as CrimeBoard | null;
  await waitFor(() => (board()?.orders.length ?? 0) > 0, 4000);
  const o = board()?.orders[0];
  assert.ok(o);
  // its object: the car on the list
  const objId = o.obj;
  const ob = r.state.objects.get(objId);
  assert.ok(ob);
  const { fromSchema } = await import("./WorldRoom.ts");
  const pose = parkedPose(fromSchema(ob));
  const door = { x: pose.x + Math.cos(pose.a) * 3.4, y: pose.y + Math.sin(pose.a) * 3.4 };
  await standAt(a, door.x, door.y);
  // (plan 170 phase 0) listed, not taken yet: locked already — no sitting in it first and taking the order after
  a.room.send("car:enter", { id: objId, seat: 0 });
  await waitFor(() => Number(fromSchema(r.state.objects.get(objId) as never).props?.alarmAt) > 0, 3000);
  assert.ok(!String(me(a.room).busy).startsWith("drive:"));
  assert.equal(r.crime?.listed(objId), true);
  a.room.send("crime:order", { id: o.id });
  await waitFor(() => a.crime?.order === o.id);
  // locked: the lockpick's
  a.room.send("car:enter", { id: objId, seat: 0 });
  await waitFor(() => a.locked.includes(objId));
  // (plan 170 phase 7: a win can't be declared — the lock's the server's, picked by feel; its answer never sent)
  a.room.send("crime:lock", { pin: 0, lift: 1, tension: 0.5 });
  await sleep(300);
  assert.ok(!a.crime?.picked.includes(objId) && a.feels.length === 0);
  await pickByFeel(a, objId);
  assert.ok(!JSON.stringify(a.feels).includes("heights") && !JSON.stringify(a.feels).includes("order"));
  assert.ok(a.feels.every((f) => f.turn >= 0 && f.turn <= 1));
  await waitFor(() => (a.crime?.picked.includes(objId) ?? false) && me(a.room).busy === "");
  a.room.send("car:enter", { id: objId, seat: 0 });
  const vid = `car:${objId}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`, 4000);
  // (plan 170 phase 0: hired is on duty — nothing to clock into, or out of)
  assert.equal(r.jobs?.onDuty(q, "criminal"), true);
  a.room.send("jobs:duty", { job: "criminal", on: false });
  await sleep(200);
  assert.equal(r.jobs?.onDuty(q, "criminal"), true);
  // (plan 170 phase 8) no key: the wires — never a start the client declares
  a.room.send("crime:wiretap", { id: objId });
  await sleep(200);
  assert.ok(!a.crime?.wired.includes(objId) && a.wires.length === 0);
  await wireByFeel(a, objId);
  await waitFor(() => a.crime?.wired.includes(objId) ?? false);
  // driven to the chop shop's yard (put there: the drive's the client's), stopped
  const v = r.state.vehicles?.get(vid);
  assert.ok(v);
  const cash0 = a.money?.cash ?? 0;
  v.x = (CHOP_SHOP.yard.x0 + CHOP_SHOP.yard.x1) / 2;
  v.z = (CHOP_SHOP.yard.z0 + CHOP_SHOP.yard.z1) / 2;
  v.vx = 0;
  v.vz = 0;
  // (plan 170 phase 10) taken: its plate's on the board; with the law on me Dino waves it off
  assert.equal(r.law?.stolen?.(vid), true);
  r.law?.filed?.("theft", { uid: q.uid, name: q.name }, { level: 0, x: v.x, y: v.z }, "someone");
  await waitFor(() => lawStars(me(a.room).law) > 0, 3000);
  await waitFor(() => a.toasts.some((t) => t.includes("Dino waves you off")), 3000);
  const del = () => (a.crime as CrimeSelf | null)?.deliver ?? null;
  assert.ok(a.crime?.order === o.id && del() === null);
  // (clear of them: he walks round it — the front pushed in, a lamp out: each named, each its § off)
  v.dmg = "0.5,0,0,0,0|16";
  await waitFor(() => r.law?.ease(q, 5) === true, 3000);
  await waitFor(() => (del()?.faults?.length ?? 0) === 2, 4000);
  const named = del()?.faults ?? [];
  assert.ok(named[0].line[0].includes("front") && named[0].n === Math.round(o.pay * 0.16));
  assert.ok(named[1].line[0].includes("lamp") && named[1].n === Math.round(o.pay * 0.03));
  await waitFor(() => a.crime?.order === "", 5000);
  // (plan 153 phase 5: Dino looked it over, then it was pulled into the shed)
  assert.deepEqual(a.stages, ["look", "pull"]);
  await waitFor(() => (a.money?.cash ?? 0) > cash0, 3000);
  assert.equal((a.money?.cash ?? 0) - cash0, payAt(Math.round(o.pay * 0.81), 2));
  assert.equal(a.money?.why, "pay:criminal");
  // chopped: out of it, the car back home and made new
  await waitFor(() => !me(a.room).busy.startsWith("drive:"), 3000);
  await waitFor(() => !r.state.vehicles?.has(vid), 3000);
});

test("(153) a car on someone else's order: locked to them, its alarm — never the lockpick, a pick refused", async () => {
  const a = await person(14751, 14751);
  const b = await person(14752, 14751);
  await hiredAtTheContact(a);
  const { r, q } = await schemaOf(a);
  await r.jobs?.done(q, "criminal", 0, 120);
  a.board = null;
  a.room.send("crime:board", {});
  const board = () => a.board as CrimeBoard | null;
  await waitFor(() => (board()?.orders.length ?? 0) > 0, 4000);
  const o = board()?.orders[0];
  assert.ok(o);
  a.room.send("crime:order", { id: o.id });
  await waitFor(() => a.crime?.order === o.id);
  const { fromSchema } = await import("./WorldRoom.ts");
  const ob = r.state.objects.get(o.obj);
  assert.ok(ob);
  const pose = parkedPose(fromSchema(ob));
  await standAt(b, pose.x + Math.cos(pose.a) * 3.4, pose.y + Math.sin(pose.a) * 3.4);
  b.room.send("car:enter", { id: o.obj, seat: 0 });
  await waitFor(() => Number(fromSchema(r.state.objects.get(o.obj) as never).props?.alarmAt) > 0, 3000);
  assert.equal(b.locked.length, 0, "no lockpick for a stranger to the order");
  b.room.send("crime:picking", { id: o.obj });
  b.room.send("crime:lock", { pin: 0, lift: 0.5, tension: 0.5 });
  b.room.send("crime:slim", { id: o.obj });
  await sleep(400);
  assert.equal(b.feels.length, 0);
  assert.ok(!(b.crime?.picked ?? []).includes(o.obj));
  assert.ok(!(a.crime?.picked ?? []).includes(o.obj));
  // (its taker: the lockpick; out of picks — its alarm too, and knelt no more)
  await standAt(a, pose.x + Math.cos(pose.a) * 3.4, pose.y + Math.sin(pose.a) * 3.4);
  a.room.send("crime:picking", { id: o.obj });
  await waitFor(() => me(a.room).busy === "picklock");
  a.room.send("crime:pickfail", { id: o.obj });
  await waitFor(() => me(a.room).busy === "");
  a.room.send("crime:drop", {});
});

test("(153) a player's take that fails (hands not up) doesn't spend the pair's window", async () => {
  const a = await person(14761, 14761);
  const b = await person(14762, 14761);
  a.room.send("mod:pay", { userId: 14762, amount: 200, to: "cash" });
  await waitFor(() => (b.money?.cash ?? 0) >= 200);
  await standAt(b, FIELD.x, FIELD.z + 40);
  await standAt(a, FIELD.x - 1.2, FIELD.z + 40);
  await gunOut(a);
  a.room.send("crime:take", { sid: b.room.sessionId });
  await sleep(400);
  assert.equal(b.money?.cash, 200);
  b.room.send("law:hands", { up: true });
  await sleep(200);
  a.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => b.money?.cash === 0, 4000);
  // (the sack in the left hand: its § as heldAt)
  await waitFor(() => me(a.room).held === "sack" && me(a.room).heldAt === 200);
  assert.ok(!a.toasts.some((t) => t.includes("robbed by you already")));
  b.room.send("law:hands", { up: false });
});

test("(153) a draw holds fire out of sight; one held up let go early when the holder walks off", async () => {
  const a = await person(14771, 14771);
  const { r } = await schemaOf(a);
  const dk = keyWith("npc-crime-e", (n, c) => n > 0.53 && c === "revolver");
  const ck = keyWith("npc-crime-f", (n, c, k) => n < 0.46 && !c && hasPhone(k));
  await sendCast(
    parseNpc({ key: dk, name: "Ed", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
    parseNpc({ key: ck, name: "Flo", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
  );
  lay({
    rev: 1477,
    npcs: {
      add: [
        { key: dk, x: FIELD.x + 8, z: FIELD.z + 60, a: 0, level: 0 },
        { key: ck, x: FIELD.x + 8, z: FIELD.z + 90, a: 0, level: 0 },
      ],
    },
  });
  const did = `place:${dk}`;
  const cid = `place:${ck}`;
  await waitFor(() => !!npc(a.room, did) && !!npc(a.room, cid));
  await standAt(a, FIELD.x, FIELD.z + 60);
  await gunOut(a);
  // (the room's sight blind from the moment they draw: no shot comes)
  const sight = r.sight;
  const n = npc(a.room, did);
  await aimAt(a, n.x, n.y, 900);
  await lower(a);
  await waitFor(() => npc(a.room, did).act === "draw", 7000);
  r.sight = () => false;
  const shots = a.shots;
  await sleep(2500);
  assert.equal(a.shots, shots, "no shots through a wall");
  r.sight = sight;
  // early let-go: hands up, then the holder 20 m off — they drop them and run
  await standAt(a, FIELD.x, FIELD.z + 90);
  const c = npc(a.room, cid);
  const aim = aimAt(a, c.x, c.y, 700);
  await waitFor(() => npc(a.room, cid).act === "hands", 2000);
  await aim;
  await standAt(a, FIELD.x - 20, FIELD.z + 90);
  await waitFor(() => !["hands", "law-kneel", "prone"].includes(npc(a.room, cid).act), 1500);
  assert.equal(r.npcMind?.held(cid)?.mode, "flee");
  // (plan 170 phase 3: let go, they call once the robber's had time to be gone — 20–40 s, a tenth here)
  assert.equal(lawStars(me(a.room).law), 0, "nobody's called yet");
  await waitFor(() => npc(a.room, cid).act === "phone", 6000);
  await waitFor(() => lawStars(me(a.room).law) >= 3, 3000);
  lay({ rev: 1478 });
});

test("(170) a clean job: a victim down calls no one; a gun back on one who's phoning stops the call", async () => {
  const a = await person(14911, 14911);
  const { r, q } = await schemaOf(a);
  const k1 = keyWith("npc-crime-g", (n, c, k) => n < 0.46 && !c && hasPhone(k));
  const k2 = keyWith("npc-crime-h", (n, c, k) => n < 0.46 && !c && hasPhone(k));
  await sendCast(
    parseNpc({ key: k1, name: "Gil", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
    parseNpc({ key: k2, name: "Hal", behaviour: { type: "stand", talk: "never" } }) as NpcDef,
  );
  lay({
    rev: 1491,
    npcs: {
      add: [
        { key: k1, x: FIELD.x + 8, z: FIELD.z, a: 0, level: 0 },
        { key: k2, x: FIELD.x + 8, z: FIELD.z + 90, a: 0, level: 0 },
      ],
    },
  });
  const g = `place:${k1}`;
  const h = `place:${k2}`;
  await waitFor(() => !!npc(a.room, g) && !!npc(a.room, h));
  await gunOut(a);
  // one held up, then put down: nobody's left to call
  await standAt(a, FIELD.x, FIELD.z);
  await aimAt(a, npc(a.room, g).x, npc(a.room, g).y, 900);
  await waitFor(() => ["hands", "law-kneel", "prone"].includes(npc(a.room, g).act), 2000);
  r.npcShots.find((s) => s.hittable(g))?.hurt(g, 500, q);
  await waitFor(() => r.npcMind?.where(k1)?.down === true, 2000);
  await lower(a);
  // (plan 170 phase 4: down, they're searched — kneeling by them: the wad, and the phone with it)
  await standAt(a, npc(a.room, g).x - 1.2, npc(a.room, g).y);
  a.room.send("crime:search", { npc: g });
  await waitFor(() => a.crime?.search?.npc === g && me(a.room).act === "crime-search", 2000);
  await waitFor(() => (a.crime?.hot ?? 0) > 0 && !a.crime?.search, 3000);
  assert.ok((a.crime?.goods ?? []).some((x) => x.kind === "phone" && x.n === goodWorth("phone", k1)));
  await waitFor(() => me(a.room).act === "", 1000);
  // one phoning it in (a victim's own call, as the law makes it) — the gun on them: the phone comes down
  await standAt(a, FIELD.x, FIELD.z + 90);
  const at = npc(a.room, h);
  assert.ok(
    r.law?.call?.(
      "holdup",
      { uid: q.uid, name: q.name },
      { level: 0, x: at.x, y: at.y },
      { key: k2, name: "Hal" },
      20_000,
    ),
  );
  await waitFor(() => npc(a.room, h).act === "phone", 2000);
  void aimAt(a, at.x, at.y, 2500);
  await waitFor(() => npc(a.room, h).act !== "phone", 1500);
  await sleep(2500);
  assert.equal(
    lawStars(me(a.room).law),
    0,
    `a hold-up nobody reported never happened: ${JSON.stringify(a.law)} ${a.toasts.slice(-3).join(" / ")}`,
  );
  lay({ rev: 1492 });
});

test("(170) the take: what they have by how they look; the phone asked for after — and then no call", async () => {
  const a = await person(14921, 14921);
  const key = keyWith("npc-crime-p", (n, c, k) => n < 0.46 && !c && hasPhone(k));
  // (smartly dressed, a watch on the wrist: a smart wad, and the watch for sure)
  const look = { top: "shirt", bottom: "trousers", shoes: "loafers", extra: "watch" };
  await sendCast(parseNpc({ key, name: "Pia", look, behaviour: { type: "stand", talk: "never" } }) as NpcDef);
  lay({ rev: 1493, npcs: { add: [{ key, x: FIELD.x + 8, z: FIELD.z + 50, a: 0, level: 0 }] } });
  const id = `place:${key}`;
  await waitFor(() => !!npc(a.room, id));
  assert.equal(wealthOf(npc(a.room, id).look), "rich");
  await standAt(a, npc(a.room, id).x - 1.4, npc(a.room, id).y);
  await gunOut(a);
  void aimAt(a, npc(a.room, id).x, npc(a.room, id).y, 6000);
  await waitFor(() => (a.crime?.held ?? []).includes(id), 3000);
  a.room.send("crime:take", { npc: id });
  await waitFor(() => (a.crime?.hot ?? 0) >= 150, 4000);
  assert.ok((a.crime?.goods ?? []).some((g) => g.kind === "watch" && g.n === goodWorth("watch", key)));
  // (still mine to ask: the phone)
  await waitFor(() => (a.crime?.held ?? []).includes(id), 2000);
  a.room.send("crime:take", { npc: id });
  await waitFor(() => (a.crime?.goods ?? []).some((g) => g.kind === "phone"), 3000);
  assert.equal(a.crime?.victims?.[0]?.phone, false);
  assert.deepEqual(a.crime?.held, []);
  // the sack carries it all; walked away from, they've no phone to call with
  assert.equal(me(a.room).held, "sack");
  await lower(a);
  await standAt(a, FIELD.x - 20, FIELD.z + 50);
  await sleep(5500);
  assert.equal(lawStars(me(a.room).law), 0);
  lay({ rev: 1494 });
});

test("(170) the till: the muzzle off them — the hand to the button (stopped by aim; pressed, a silent alarm); the safe's the drill's", async () => {
  const a = await person(14781, 14781);
  const { r, q } = await schemaOf(a);
  const f = r.structure.floors.find((x: { space?: string; storey?: number }) => x.space === "market" && !x.storey);
  assert.ok(f);
  const g = r.gridFor(0, f.index);
  const spot = g.nearestOpen(f.grid.x0 + f.grid.w / 2, f.grid.y0 + f.grid.h / 2, 4);
  assert.ok(spot);
  const key = "npc-crime-till2";
  await sendCast(parseNpc({ key, name: "Tom", behaviour: { type: "stand", talk: "never" } }) as NpcDef);
  const work = {
    building: "deli",
    job: "cashier" as const,
    spot: "till" as const,
    x: spot.x,
    z: spot.y,
    a: 0,
    level: f.index,
    from: 0,
    to: 24,
  };
  lay({ rev: 1479, npcs: { add: [{ key, x: spot.x, z: spot.y, a: 0, level: f.index, work }] } });
  const id = `place:${key}`;
  await waitFor(() => r.npcMind?.held(id)?.work?.building === "deli", 20_000);
  await standAt(a, spot.x - 2.5, spot.y, f.index);
  await gunOut(a);
  await aimAt(a, spot.x, spot.y, 1000);
  await waitFor(() => (a.crime?.bag?.n ?? 0) > 5, 4000);
  // the gun off them (out, not aimed): half speed — and after two seconds the hand drifts to the button
  await lower(a);
  await waitFor(() => a.crime?.bag?.button === true && npc(a.room, id).act === "button", 3000);
  // …the muzzle back on them: caught at it
  const n0 = a.crime?.bag?.n ?? 0;
  await aimAt(a, spot.x, spot.y, 400);
  await waitFor(() => a.crime?.bag?.button === false, 1500);
  assert.equal(lawStars(me(a.room).law), 0);
  // left to it this time: pressed — a silent alarm, the robbery's stars, no call to stop
  await lower(a);
  await waitFor(() => lawStars(me(a.room).law) >= 4, 5000);
  assert.ok((a.crime?.bag?.n ?? 0) >= n0);
  // the safe: not for a Lookout; a Safecracker's drill, stayed with — its cash, once a day
  a.room.send("crime:safe", {});
  await waitFor(() => a.toasts.some((t) => t.includes("Safecracker")), 2000);
  await hiredHere(r, q);
  await r.jobs?.done(q, "criminal", 0, RANK_XP[3]);
  await waitFor(() => a.crime?.bag?.safe === 1, 3000);
  const hot0 = (a.crime?.hot ?? 0) + (a.crime?.bag?.n ?? 0);
  a.room.send("crime:safe", {});
  await waitFor(() => !!a.crime?.drill && me(a.room).act === "crime-drill", 2000);
  await waitFor(() => !a.crime?.drill && (a.crime?.hot ?? 0) + (a.crime?.bag?.n ?? 0) >= hot0 + 400, 6000);
  assert.equal(a.crime?.bag?.safe ?? 2, 2);
  // downed: the bag and the hot gone
  r.survival?.hurt(q.sid, 999);
  await waitFor(() => a.crime?.bag === null && (a.crime?.hot ?? 1) === 0, 4000);
  lay({ rev: 1480 });
});

test("(170) the sack: down, it falls where they fell — a thing on the ground, anyone's; an officer's is evidence", async () => {
  const a = await person(14941, 14941);
  const { r } = await schemaOf(a);
  assert.ok(r.crime && r.law);
  const store = new Map<number, { hot: number; hotAt: number; goods: { kind: string; n: number; at: number }[] }>();
  const full = () => ({ hot: 300, hotAt: Date.now() - 60_000, goods: [{ kind: "watch", n: 80, at: Date.now() }] });
  store.set(14942, full());
  r.crime.kept = (uid, k) => store.set(uid, k);
  r.crime.keptOf = (uid) => store.get(uid) ?? null;
  const b = await person(14942, 14941);
  await waitFor(() => b.crime?.hot === 300 && me(b.room).held === "sack", 3000);
  assert.equal(me(b.room).heldAt, 380, "the sack's § on the hand: cash and goods");
  await standAt(b, FIELD.x, FIELD.z);
  await standAt(a, FIELD.x + 1, FIELD.z);
  const qb = (await schemaOf(b)).q;
  type Lying = { id: string; item: string; x: number; y: number; loaded: number };
  const sacks = () => ([...a.room.state.drops.values()] as Lying[]).filter((d) => d.item === "sack");
  // down: nothing hot on them, the sack on the ground where they fell
  r.crime.lost(qb.uid, "down");
  await waitFor(() => sacks().length === 1 && b.crime?.hot === 0 && me(b.room).held === "", 3000);
  const d = sacks()[0];
  assert.ok(Math.hypot(d.x - qb.x, d.y - qb.y) < 1 && d.loaded > 0);
  assert.ok(b.toasts.some((t) => t.includes("Your sack fell")));
  // anyone's: the other picks it up — it's theirs, as hot as it was, the watch with it
  a.room.send("dark:pick", { id: d.id });
  await waitFor(() => a.crime?.hot === 300 && a.crime?.goods?.length === 1 && sacks().length === 0, 3000);
  await waitFor(() => me(a.room).held === "sack");
  // down in turn; an officer on duty picks it up: the evidence cage, nothing on them
  const qa = (await schemaOf(a)).q;
  r.crime.lost(qa.uid, "down");
  await waitFor(() => sacks().length === 1 && a.crime?.hot === 0, 3000);
  const officer = r.law.officer;
  r.law.officer = (p: { uid: number }) => p.uid === qb.uid;
  b.room.send("dark:pick", { id: sacks()[0].id });
  await waitFor(() => sacks().length === 0 && b.toasts.some((t) => t.includes("into evidence: shelf")), 3000);
  r.law.officer = officer;
  assert.equal(b.crime?.hot, 0);
});

test("(170) the lock's other ways: the window — anyone's, at once, its alarm, the car worth less; the slim jim, old cars at rank 3", async () => {
  const a = await person(14931, 14931);
  const b = await person(14932, 14931);
  await hiredAtTheContact(a);
  const { r, q } = await schemaOf(a);
  assert.ok(r.crime);
  await r.jobs?.done(q, "criminal", 0, RANK_XP[2] + 10);
  a.board = null;
  a.room.send("crime:board", {});
  const board = () => a.board as CrimeBoard | null;
  await waitFor(() => (board()?.orders.length ?? 0) > 1, 4000);
  const { fromSchema } = await import("./WorldRoom.ts");
  const doorOf = (obj: string) => {
    const pose = parkedPose(fromSchema(r.state.objects.get(obj) as never));
    return { x: pose.x + Math.cos(pose.a) * 3.4, y: pose.y + Math.sin(pose.a) * 3.4 };
  };
  const alarmOf = (obj: string) => Number(fromSchema(r.state.objects.get(obj) as never).props?.alarmAt) || 0;
  const list = board()?.orders ?? [];
  // the slim jim: an old car's rod felt for — open, no alarm; a new one has none
  const old = list.find((o) => lockOf(o.kind, o.obj).old);
  const fresh = list.find((o) => !lockOf(o.kind, o.obj).old);
  if (old) {
    a.room.send("crime:order", { id: old.id });
    await waitFor(() => a.crime?.order === old.id);
    assert.equal(a.crime?.picks, LOCK.picks, "a set of picks with the job");
    const d = doorOf(old.obj);
    await standAt(a, d.x, d.y);
    a.room.send("crime:slim", { id: old.obj });
    await waitFor(() => me(a.room).busy === "picklock" && !!a.crime?.slim);
    await waitFor(() => (a.crime?.picked.includes(old.obj) ?? false) && me(a.room).busy === "", 3000);
    assert.equal(alarmOf(old.obj), 0, "quiet");
    a.room.send("crime:drop", {});
    await waitFor(() => a.crime?.order === "");
  }
  // the window: someone who's no part of the order, a gun out — the butt through it
  const o = fresh ?? list[0];
  a.room.send("crime:order", { id: o.id });
  await waitFor(() => a.crime?.order === o.id);
  if (fresh) {
    const d = doorOf(o.obj);
    await standAt(a, d.x, d.y);
    a.room.send("crime:slim", { id: o.obj });
    await waitFor(() => a.toasts.some((t) => t.includes("No rod to feel for")), 2000);
  }
  const cond = a.crime?.cond ?? 1;
  const d = doorOf(o.obj);
  await standAt(b, d.x, d.y);
  b.room.send("crime:window", { id: o.obj });
  await waitFor(() => b.toasts.some((t) => t.includes("Something hard")), 2000);
  assert.equal(r.crime.lock(o.obj, (await schemaOf(b)).q), "shut");
  await gunOut(b);
  b.room.send("crime:window", { id: o.obj });
  await waitFor(() => alarmOf(o.obj) > 0 && b.toasts.some((t) => t.includes("The window's gone")), 3000);
  assert.equal(r.crime.lock(o.obj, (await schemaOf(b)).q), "", "open to anyone now");
  assert.equal(r.crime.lock(o.obj, q), "");
  await waitFor(() => Math.abs((a.crime?.cond ?? 0) - cond * (1 - LOCK.window)) < 0.011, 3000);
  // (plan 170 phase 8) the alarm going: the snips are a Wheelman's — 3 s under the bonnet (a tenth here), and it's dead
  await lower(b);
  b.room.send("crime:snip", { id: o.obj });
  await sleep(300);
  assert.ok(alarmOf(o.obj) > 0, "not hired: no snips");
  a.room.send("crime:snip", { id: o.obj });
  await waitFor(() => me(a.room).act === "crime-snip", 2000);
  await waitFor(() => alarmOf(o.obj) === 0 && me(a.room).act === "", 3000);
  // in through the window, no key: theirs to wire — a new car's immobiliser first, three coughs; a tap off them floods
  const told = await wireByFeel(b, o.obj, true);
  assert.equal(told.coughs?.length, lockOf(o.kind, o.obj).old ? 2 : 3);
  assert.equal((told.blink ?? 0) > 0, !lockOf(o.kind, o.obj).old);
  await waitFor(() => b.crime?.wired.includes(o.obj) ?? false);
  a.room.send("crime:drop", {});
});

test("(170) orders: paid by the car, no marker till it's looked at; a hot one — its owner by it (seen: a call; a gun on them: none), its tracker pulled", async () => {
  const a = await person(14951, 14951);
  await hiredAtTheContact(a);
  const { r, q } = await schemaOf(a);
  assert.ok(r.crime && r.law);
  r.crime.hotFor = () => true;
  // (the list made again on the room's next think)
  await sleep(700);
  await r.jobs?.done(q, "criminal", 0, 120);
  const board = () => a.board as CrimeBoard | null;
  // (asked till the list's been made again — all hot: none of them a Thief's)
  await waitFor(() => {
    a.room.send("crime:board", {});
    return board() !== null && board()?.orders.length === 0;
  }, 6000);
  await r.jobs?.done(q, "criminal", 0, RANK_XP[2] + 10);
  a.board = null;
  a.room.send("crime:board", {});
  await waitFor(() => (board()?.orders.length ?? 0) > 1, 4000);
  const { fromSchema } = await import("./WorldRoom.ts");
  const poseOf = (obj: string) => parkedPose(fromSchema(r.state.objects.get(obj) as never));
  const doorOf = (obj: string) => {
    const pose = poseOf(obj);
    return { x: pose.x + Math.cos(pose.a) * 3.4, y: pose.y + Math.sin(pose.a) * 3.4 };
  };
  for (const o of board()?.orders ?? []) {
    const spec = lockOf(o.kind, o.obj);
    const pose = poseOf(o.obj);
    assert.equal(o.hot, true);
    assert.equal(o.pay, orderBase(o.kind, spec.old, spec.pins, Math.hypot(pose.x - FENCE.x, pose.y - FENCE.y), true));
    assert.ok(o.pay >= 200 && o.pay <= 900);
    assert.ok(o.x % SEEN.blur === 0 && o.y % SEEN.blur === 0 && !o.seen, "only whereabouts");
  }
  const [o1, o2] = board()?.orders ?? [];
  const mine = () => board()?.orders.find((o) => o.mine);
  // the first: its owner by it — the door worked under their eyes: a call at once
  a.room.send("crime:order", { id: o1.id });
  await waitFor(() => a.crime?.order === o1.id && !!mine());
  assert.ok(Math.abs((mine()?.until ?? 0) - Date.now() - HOT.ms) < 5000, "a ten-minute clock");
  const owner1 = `crook:owner:${o1.id}`;
  await waitFor(() => !!npc(a.room, owner1), 3000);
  const d1 = doorOf(o1.obj);
  await standAt(a, d1.x, d1.y);
  a.room.send("crime:seen", { id: o1.id });
  await waitFor(() => mine()?.seen === true, 3000);
  assert.ok(Math.abs((mine()?.x ?? 0) - poseOf(o1.obj).x) <= 1, "marked: its true place");
  a.room.send("crime:picking", { id: o1.obj });
  await waitFor(() => a.toasts.some((t) => t.includes("saw you")) && npc(a.room, owner1)?.act === "phone", 3000);
  await waitFor(() => lawStars(me(a.room).law) >= 1, 4000);
  a.room.send("crime:pickfail", { id: o1.obj, gaveUp: true });
  a.room.send("crime:drop", {});
  await waitFor(() => a.crime?.order === "");
  r.law.ease(q, 5);
  // the second: a gun on its owner first — hands up, no call; in through the window, wired, driven: the tracker
  a.room.send("crime:order", { id: o2.id });
  await waitFor(() => a.crime?.order === o2.id);
  const owner2 = `crook:owner:${o2.id}`;
  await waitFor(() => !!npc(a.room, owner2), 3000);
  const d2 = doorOf(o2.obj);
  await standAt(a, d2.x, d2.y);
  await gunOut(a);
  const at = npc(a.room, owner2);
  const seenBefore = a.toasts.filter((t) => t.includes("saw you")).length;
  const aim = aimAt(a, at.x, at.y, 2600);
  await waitFor(() => npc(a.room, owner2)?.act === "hands", 3000);
  a.room.send("crime:window", { id: o2.obj });
  await waitFor(() => a.toasts.some((t) => t.includes("The window's gone")), 3000);
  await wireByFeel(a, o2.obj);
  await aim.catch(() => {});
  assert.equal(a.toasts.filter((t) => t.includes("saw you")).length, seenBefore, "no call with the gun on them");
  await lower(a);
  // (plan 170 phase 10) cold plates: the Boss's — four seconds at the car (a tenth here), and it's never on the board
  a.room.send("crime:plates", { id: o2.obj });
  await waitFor(() => a.toasts.some((t) => t.includes("Cold plates are the Boss's")), 2000);
  await r.jobs?.done(q, "criminal", 0, RANK_XP[4]);
  a.room.send("crime:plates", { id: o2.obj });
  await waitFor(() => me(a.room).act === "crime-plates" && !!a.crime?.plating, 2000);
  await waitFor(() => (a.crime?.cold ?? []).includes(o2.obj) && me(a.room).act === "", 3000);
  assert.equal(r.crime.cold(o2.obj), true);
  a.room.send("car:enter", { id: o2.obj, seat: 0 });
  const vid = `car:${o2.obj}`;
  await waitFor(() => me(a.room).busy === `drive:${vid}`, 4000);
  await waitFor(() => !!a.crime?.track && !a.crime.track.pulled, 3000);
  assert.equal(r.law.stolen?.(vid), false, "cold plates: not on the board");
  assert.ok(a.toasts.some((t) => t.includes("it's tracked")));
  a.room.send("crime:track", {});
  await waitFor(() => a.crime?.track?.pulled === true, 3000);
  assert.ok(a.toasts.some((t) => t.includes("The tracker's out")));
  r.crime.hotFor = null;
});

test("(170) the fence: a price a thing, the cash at its heat's cut, a day's limit by rank — and not with the law about", async () => {
  const a = await person(14961, 14961);
  const { r } = await schemaOf(a);
  assert.ok(r.crime && r.law);
  const store = new Map<number, { hot: number; hotAt: number; goods: { kind: string; n: number; at: number }[] }>();
  // (hot two hours — a tenth of that here —, a watch and jewellery with it)
  store.set(14962, {
    hot: 300,
    hotAt: Date.now() - 12 * 60_000,
    goods: [
      { kind: "watch", n: 80, at: Date.now() },
      { kind: "jewellery", n: 300, at: Date.now() },
    ],
  });
  r.crime.kept = (uid, k) => store.set(uid, k);
  r.crime.keptOf = (uid) => store.get(uid) ?? null;
  const b = await person(14962, 14961);
  await waitFor(() => b.crime?.hot === 300 && b.crime?.goods?.length === 2, 3000);
  assert.deepEqual(b.crime?.fence, { left: fenceDay(1), cut: 0.15 });
  await standAt(b, FENCE.x + 0.8, FENCE.y);
  // a badge in sight of the yard: not now
  await standAt(a, FENCE.x + 20, FENCE.y);
  const qa = (await schemaOf(a)).q;
  const officer = r.law.officer;
  r.law.officer = (p: { uid: number }) => p.uid === qa.uid;
  b.room.send("crime:fence", {});
  await waitFor(() => b.toasts.some((t) => t.includes("not with the law about")), 3000);
  r.law.officer = officer;
  // the things first, each its price (six tenths of its worth at this rank), then what cash the day still takes
  const cash0 = b.money?.cash ?? 0;
  b.room.send("crime:fence", {});
  await waitFor(() => (b.crime?.goods?.length ?? 9) === 0 && b.crime?.hot === 280, 3000);
  await waitFor(() => (b.money?.cash ?? 0) === cash0 + 48 + 180 + 17, 3000);
  assert.ok(
    b.toasts.some((t) => t.includes("watch §48") && t.includes("§20 hot → §17 clean (his 15%)")),
    b.toasts.at(-1),
  );
  assert.equal(b.crime?.fence?.left, 0);
  b.room.send("crime:fence", {});
  await waitFor(() => b.toasts.some((t) => t.includes("all I take off one person in a day")), 3000);
  assert.equal(b.crime?.hot, 280);
});

test("(170) the mask: covered unseen, the call's an unknown suspect's — seen pulling it on, or bare, it's their name", async () => {
  const a = await person(14971, 14971);
  const b = await person(14972, 14971);
  const { r, q } = await schemaOf(a);
  assert.ok(r.crime && r.law);
  // a mask's Nico's people's
  a.room.send("crime:mask", { kind: "bandana" });
  await waitFor(() => a.toasts.some((t) => t.includes("Nico's people")), 3000);
  await hiredAtTheContact(a);
  a.room.send("crime:mask", { kind: "balaclava" });
  await waitFor(() => a.toasts.some((t) => t.includes("Wheelman")), 3000);
  let wanted: { name: string }[] = [];
  a.room.onMessage("law:board", (m: { wanted: { name: string }[] }) => {
    wanted = m.wanted;
  });
  // an officer by them as it goes on: it hides nothing
  const lv = q.level;
  await standAt(b, q.x + 2, q.y, lv);
  const qb = (await schemaOf(b)).q;
  const officer = r.law.officer;
  r.law.officer = (p: { uid: number }) => p.uid === qb.uid;
  a.room.send("crime:mask", { kind: "bandana" });
  await waitFor(() => a.crime?.mask === "bandana", 3000);
  assert.equal(a.crime?.maskSeen, true);
  assert.ok(a.toasts.some((t) => t.includes("saw you pull it on")));
  r.law.officer = officer;
  assert.equal(r.crime.masked?.(q), false);
  r.law.filed?.("theft", { uid: q.uid, name: q.name }, { level: lv, x: q.x, y: q.y }, "someone");
  await waitFor(() => (a.law?.stars ?? 0) > 0, 3000);
  assert.equal(a.law?.anon, false);
  await waitFor(() => wanted.some((w) => w.name === q.name), 3000);
  await waitFor(() => r.law?.ease(q, 5) === true, 4000);
  // off, and on again with nobody to see
  a.room.send("crime:mask", {});
  await waitFor(() => a.crime?.mask === "", 3000);
  a.room.send("crime:mask", { kind: "bandana" });
  await waitFor(() => a.crime?.mask === "bandana", 3000);
  assert.equal(a.crime?.maskSeen, false);
  assert.equal(r.crime.masked?.(q), true);
  r.law.filed?.("theft", { uid: q.uid, name: q.name }, { level: lv, x: q.x, y: q.y }, "someone");
  await waitFor(() => (a.law?.stars ?? 0) > 0 && a.law?.anon === true, 3000);
  await waitFor(() => wanted.some((w) => w.name === UNKNOWN_SUSPECT), 3000);
  assert.ok(!wanted.some((w) => w.name === q.name));
  assert.equal(a.law?.known, true);
  // the mask off, unseen: not as described
  a.room.send("crime:mask", {});
  await waitFor(() => a.crime?.mask === "" && a.law?.known === false, 3000);
});

test("(170) a player robbed: the hand-over theirs to break (the hands down), taken when it's let run; down, searched", async () => {
  const a = await person(14981, 14981);
  const b = await person(14982, 14981);
  const { r } = await schemaOf(a);
  const told: { by: string; ms: number; down: boolean; end?: string; n?: number }[] = [];
  b.room.onMessage("crime:robbing", (m: (typeof told)[number]) => told.push(m));
  a.room.send("mod:pay", { userId: 14982, amount: 700, to: "cash" });
  await waitFor(() => (b.money?.cash ?? 0) >= 700);
  await standAt(b, FIELD.x + 30, FIELD.z + 60);
  await standAt(a, FIELD.x + 30 - 1.2, FIELD.z + 60);
  await gunOut(a);
  b.room.send("law:hands", { up: true });
  await sleep(200);
  // the hand-over begun — and broken: their hands down
  assert.ok(r.crime);
  r.crime.robMs = 4000;
  a.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => told.length > 0, 3000);
  // (hands just up stay up a moment: the law's)
  await sleep(1500);
  b.room.send("law:hands", { up: false });
  await waitFor(() => told.some((t) => t.end === "broken"), 3000);
  assert.equal(told[0].ms > 0 && told[0].down, false);
  assert.equal(b.money?.cash, 700);
  assert.ok(a.toasts.some((t) => t.includes("broke it off")));
  r.crime.robMs = null;
  // let run: taken, to the cap — what's left theirs
  b.room.send("law:hands", { up: true });
  await sleep(200);
  a.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => told.some((t) => t.end === "taken" && t.n === 500), 3000);
  await waitFor(() => b.money?.cash === 200 && a.crime?.hot === 500 && !a.crime?.rob, 3000);
  b.room.send("law:hands", { up: false });
  // down: a search (another's — the pair's half hour holds for the first)
  const c = await person(14983, 14981);
  const qb = (await schemaOf(b)).q;
  r.survival?.hurt(qb.sid, 999);
  await waitFor(() => me(b.room).downAt > 0, 3000);
  await standAt(c, me(b.room).x - 1, me(b.room).y);
  await gunOut(c);
  c.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => c.crime?.rob?.down === true, 3000);
  // (what going down left them of it)
  await waitFor(() => told.some((t) => t.end === "taken" && (t.n ?? 0) > 0 && t.down), 4000);
  const got = told.at(-1)?.n ?? 0;
  await waitFor(() => c.crime?.hot === got && b.money?.cash === 0 && me(c.room).act === "", 3000);
  // the first robber again: not their pockets twice
  a.room.send("crime:take", { sid: b.room.sessionId });
  await waitFor(() => a.toasts.some((t) => t.includes("robbed by you already")), 3000);
});

test("(170) Nico talks at his table: the tools (the picks made whole), the heat — a description, then a name and his warning", async () => {
  const a = await person(14991, 14991);
  const { r, q } = await schemaOf(a);
  assert.ok(r.crime && r.law);
  const texts: NicoText[] = [];
  a.room.onMessage("crime:nicosaid", (m: NicoText) => texts.push(m));
  await hiredAtTheContact(a);
  a.room.send("crime:nico", { topic: "tools" });
  await waitFor(() => texts.some((t) => t.topic === "tools"), 3000);
  assert.ok(texts.at(-1)?.en.includes("a bandana") && !texts.at(-1)?.en.includes("balaclava"), texts.at(-1)?.en);
  a.room.send("crime:nico", { topic: "heat" });
  await waitFor(() => texts.some((t) => t.en.includes("Nobody's looking for you")), 3000);
  a.room.send("crime:nico", { topic: "work" });
  await waitFor(() => texts.some((t) => t.topic === "work" && t.en.includes("Wallets and tills")), 3000);
  a.room.send("crime:nico", { topic: "tip" });
  await waitFor(() => texts.some((t) => t.topic === "tip"), 3000);
  // covered, unseen: wanted on a description — no warning
  a.room.send("crime:mask", { kind: "bandana" });
  await waitFor(() => a.crime?.mask === "bandana" && a.crime?.maskSeen === false, 3000);
  r.law.filed?.("theft", { uid: q.uid, name: q.name }, { level: q.level, x: q.x, y: q.y }, "someone");
  await waitFor(() => a.law?.anon === true, 3000);
  a.room.send("crime:nico", { topic: "heat" });
  await waitFor(() => texts.some((t) => t.en.includes("on a description")), 3000);
  assert.ok(!texts.some((t) => t.topic === "warn"));
  // bare at the next: their name — the burner's warning
  a.room.send("crime:mask", {});
  await waitFor(() => a.crime?.mask === "", 3000);
  r.law.filed?.("holdup", { uid: q.uid, name: q.name }, { level: q.level, x: q.x, y: q.y }, "someone");
  await waitFor(() => texts.some((t) => t.topic === "warn" && t.en.includes("your name")), 3000);
  assert.equal(r.law.named?.(q.uid), true);
  // away from his table: he doesn't talk
  await standAt(a, FIELD.x, FIELD.z + 80);
  a.room.send("crime:nico", { topic: "work" });
  await waitFor(() => a.toasts.some((t) => t.includes("Nico talks at his table")), 3000);
});
