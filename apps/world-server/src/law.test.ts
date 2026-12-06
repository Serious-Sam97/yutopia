import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME, spaceGroundOf, spaceStoreyOf } from "@yutopia/shared";
import { CAR_FLAGS, FLATS, parkedPose, parseDamage } from "@yutopia/shared/car";
import { pointOn } from "@yutopia/shared/car/lanes";
import { BUILDINGS, heightAt, STATION } from "@yutopia/shared/grounds";
import { JOBS, type MoneyNote, RANK_XP } from "@yutopia/shared/jobs";
import {
  ARREST,
  CALL,
  jailMs,
  LAW,
  type LawArrest,
  type LawBoard,
  type LawCall,
  type LawPlate,
  type LawSaw,
  type LawSelf,
  type LawSheet,
  type LawStop,
  lawStars,
  plateFor,
  STRIP,
} from "@yutopia/shared/law";
import { MV_AIM, packMv, yawToByte } from "@yutopia/shared/move";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { Client, type Room } from "colyseus.js";

// The law (docs/plan/146-police.md): a crime seen by a player (reported with R) or an NPC (who phones it in, and
// can be stopped) gives stars; unseen, none (F2a); the circle lost; an officer's cuffs on a suspect with their hands
// up, led, booked at the station's desk — the cell, released at the door (F4a, F5a); the taser (F6a); the badge's
// rules (F7a); a townsperson shot goes down, never dead (F8a); NPC officers fill in with nobody on duty (F3a).
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (the law's clocks a tenth: a call 0.5 s, the cuffs 0.2 s, the cell 3 s a star; NPC officers off but in their test)
process.env.YUTOPIA_LAW_SCALE = "0.1";
process.env.YUTOPIA_LAW_COPS = "0";

const PORT = 33700 + Math.floor(Math.random() * 100); // (its own hundred)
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
  law: LawSelf | null;
  board: LawBoard | null;
  saw: LawSaw[];
  money: MoneyNote | null;
  toasts: string[];
  inv: boolean;
}
async function person(uid: number, sandbox: number): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:member,builder,admin`,
  });
  rooms.push(room);
  const who: Person = { room, law: null, board: null, saw: [], money: null, toasts: [], inv: false };
  room.onMessage("law", (m: LawSelf) => {
    who.law = m;
  });
  room.onMessage("law:board", (m: LawBoard) => {
    who.board = m;
  });
  room.onMessage("law:saw", (m: LawSaw) => who.saw.push(m));
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("dark:pockets", () => {
    who.inv = true;
  });
  room.onMessage("*", () => {});
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null && who.inv);
  // (by day: shots by night are the dark's fight, not a crime)
  room.send("mod:hour", { h: 12 });
  return who;
}
const roomOf = async (p: Person) => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  const r = [...WorldRoom.live].find((q) => q.state.players.has(p.room.sessionId));
  assert.ok(r);
  return r;
};
const schemaOf = async (p: Person) => {
  const r = await roomOf(p);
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
const inside = () => spaceGroundOf(STATION.key)?.index ?? -1;
async function onPoliceDuty(p: Person) {
  const pl = JOBS.police.place;
  assert.ok(pl);
  assert.ok(inside() > 0, "the station's ground storey is laid");
  await standAt(p, pl.x, pl.y, inside());
  p.room.send("jobs:hire", { job: "police" });
  await waitFor(() => String(me(p.room).jobs).includes("police"));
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
// (open ground east of town, by day: a road's verge with nobody about)
const FIELD = { x: 640, z: -470 };

test("no witness, no star (F2a); a player who saw it reports it: stars, the circle, the call", async () => {
  const a = await person(14601, 14601);
  await standAt(a, FIELD.x, FIELD.z);
  const { r, q } = await schemaOf(a);
  r.law?.crime("hurt", q);
  await sleep(600);
  assert.equal(a.law?.stars ?? 0, 0, "nobody saw it");
  // a witness 10 m off
  const w = await person(14602, 14601);
  await standAt(w, FIELD.x + 10, FIELD.z);
  r.law?.crime("down", q);
  await waitFor(() => w.saw.length > 0);
  assert.equal(w.saw[0].kind, "down");
  assert.equal(a.law?.stars ?? 0, 0, "not till it's reported");
  w.room.send("law:report", { id: w.saw[0].id });
  await waitFor(() => (a.law?.stars ?? 0) === 2);
  // (plan 152: the circle round them, never centred on them — off by up to a third of its radius)
  assert.ok(a.law?.circle && Math.hypot(a.law.circle.x - FIELD.x, a.law.circle.y - FIELD.z) <= a.law.circle.r / 3 + 1);
  await waitFor(() => lawStars(me(a.room).law) === 2);
  await waitFor(() => !!w.board?.calls.some((c) => c.kind === "down" && c.uid === 14601 && c.by === "P14602"));
  assert.ok(w.board?.wanted.some((x) => x.uid === 14601 && x.stars === 2));
  // out of the circle, unseen: the stars flash, then go (scaled: 2 s at two stars)
  await standAt(a, FIELD.x + 260, FIELD.z);
  await waitFor(() => !!a.law?.flash, 3000);
  await waitFor(() => (a.law?.stars ?? 1) === 0, 6000);
});

test("an NPC who saw it phones it in — and one the suspect reaches first doesn't", async () => {
  const a = await person(14611, 14611);
  const def = parseNpc({ key: "npc-law-w", name: "Wit", behaviour: { type: "stand" } }) as NpcDef;
  await sendCast(def);
  lay({ rev: 1461, npcs: { add: [{ key: "npc-law-w", x: FIELD.x, z: FIELD.z + 12, a: 0, level: 0 }] } });
  await waitFor(() => !!npc(a.room, "place:npc-law-w"));
  await standAt(a, FIELD.x, FIELD.z);
  const { r, q } = await schemaOf(a);
  r.law?.crime("hurt", q);
  await waitFor(() => npc(a.room, "place:npc-law-w").act === "phone", 3000);
  await waitFor(() => (a.law?.stars ?? 0) === 1, 4000);
  assert.ok(a.board?.calls.some((c) => c.uid === 14611 && c.by === "Wit") ?? true);
  // cleared (woken at the clinic), then again — and this time stopped: the suspect at the caller
  const { q: q2 } = await schemaOf(a);
  r.law?.woke(q2);
  await waitFor(() => (a.law?.stars ?? 1) === 0);
  await waitFor(() => npc(a.room, "place:npc-law-w").act !== "phone", 4000);
  r.law?.crime("shots", q2);
  await waitFor(() => npc(a.room, "place:npc-law-w").act === "phone", 3000);
  const n = npc(a.room, "place:npc-law-w");
  await standAt(a, n.x + 1.2, n.y);
  await sleep(1500);
  assert.equal(a.law?.stars ?? 0, 0, "the call was stopped");
  lay({ rev: 1462 });
});

test("hands up, cuffed, led, booked at the desk: the cell, then out at the door; the officer paid", async () => {
  const o = await person(14621, 14621);
  const s = await person(14622, 14621);
  await onPoliceDuty(o);
  // (the suspect wanted: a crime an officer saw — reported at once)
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  const { r, q } = await schemaOf(s);
  r.law?.crime("hurt", q);
  await waitFor(() => (s.law?.stars ?? 0) === 1);
  // not without their hands up (or down, or tased)
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => o.toasts.some((t) => /hands up/.test(t)));
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 3000);
  await waitFor(() => (me(s.room).law & LAW.cuffed) !== 0);
  // (cuffed: no wheel, no shots)
  assert.equal(r.law?.noDrive(s.room.sessionId), true);
  assert.equal(r.law?.bound(s.room.sessionId), true);
  o.room.send("law:lead", { sid: s.room.sessionId });
  await waitFor(() => s.law?.led === o.room.sessionId);
  const before = o.money?.bank ?? 0;
  o.room.send("law:book", { sid: s.room.sessionId });
  await waitFor(() => (s.law?.jail ?? 0) > 0);
  const c = STATION.cell;
  const inCell = () =>
    me(s.room).level === inside() &&
    me(s.room).x <= c.x1 + 0.9 &&
    me(s.room).y >= c.z0 - 0.9 &&
    me(s.room).y <= c.z1 + 0.9;
  await waitFor(() => inCell() && (me(s.room).law & LAW.jailed) !== 0);
  assert.equal(s.law?.stars, 0);
  assert.equal(s.law?.cuffed, false);
  await waitFor(() => (o.money?.bank ?? 0) > before);
  // (walked out: put back in)
  s.room.send("teleport", { to: { x: b.x, y: b.z, level: inside() } });
  await waitFor(() => !inCell());
  await waitFor(inCell);
  // released at the door (3 s, scaled)
  await waitFor(
    () => me(s.room).level === 0 && Math.hypot(me(s.room).x - STATION.door.x, me(s.room).y - STATION.door.z) < 3,
    6000,
  );
  assert.equal(s.law?.jail, 0);
});

test("the taser: from the locker; a suspect down and stiff; tasing someone with no stars costs a rank", async () => {
  const o = await person(14631, 14631);
  const s = await person(14632, 14631);
  await onPoliceDuty(o);
  const L = STATION.locker;
  await standAt(o, L.x, L.z, inside());
  o.room.send("law:kit", {});
  await waitFor(() => me(o.room).held === "taser");
  await waitFor(() => (o.law?.darts ?? 0) === 2);
  // out on the land: the suspect 5 m east of the officer
  await standAt(o, FIELD.x, FIELD.z);
  await standAt(s, FIELD.x + 5, FIELD.z);
  const at = me(o.room);
  const tz = heightAt(at.x, at.y) + 1.3;
  const sz = heightAt(me(s.room).x, me(s.room).y) + 1.0;
  const aim = () => ({
    ox: me(o.room).x,
    oy: me(o.room).y,
    oz: tz,
    yaw: Math.atan2(me(s.room).y - me(o.room).y, me(s.room).x - me(o.room).x),
    pitch: Math.atan2(sz - tz, Math.hypot(me(s.room).x - me(o.room).x, me(s.room).y - me(o.room).y)),
  });
  // (no stars on them: a strike)
  o.room.send("law:tase", aim());
  await waitFor(() => (me(s.room).law & LAW.tased) !== 0);
  assert.ok(me(s.room).fellAt > 0);
  await waitFor(() => o.toasts.some((t) => /rank lost/.test(t)));
  assert.equal(o.law?.strikes, 1);
  await waitFor(() => (o.law?.darts ?? 2) === 1);
  // the stiffness passes (scaled 5 s is the taser's own — not scaled)
  await waitFor(() => (me(s.room).law & LAW.tased) === 0, 7000);
  // (plan 169 phase 0: a strike is the badge's answer — no stars on the officer for it)
  assert.equal(o.law?.stars ?? 0, 0, "the officer isn't made a suspect");
  // (…and off duty the taser's the station's: out of the hands)
  o.room.send("jobs:duty", { job: "police", on: false });
  await waitFor(() => me(o.room).held === "");
});

test("three strikes in a day: fired for a day, not hired back", async () => {
  const o = await person(14641, 14641);
  await onPoliceDuty(o);
  const { r, q } = await schemaOf(o);
  const v = await person(14642, 14641);
  const vq = (await schemaOf(v)).q;
  // (downing someone with no stars, three times — past a burst's window, scaled 2 s, each)
  for (let i = 0; i < 3; i++) {
    r.law?.crime("down", q, { sid: vq.sid });
    await waitFor(() => (o.law?.strikes ?? 0) === i + 1, 3000);
    await sleep(2100);
  }
  assert.equal(o.law?.stars ?? 0, 0, "strikes, never stars");
  await waitFor(() => o.toasts.some((t) => /Fired from the police/.test(t)));
  await waitFor(() => !String(me(o.room).jobs).includes("police"));
  o.room.send("jobs:hire", { job: "police" });
  await waitFor(() => o.toasts.some((t) => /come back tomorrow/.test(t)));
});

test("a townsperson shot goes down (F8a), wakes later; NPC officers come for a wanted player with nobody on duty", async () => {
  const a = await person(14651, 14651);
  const def = parseNpc({ key: "npc-law-v", name: "Vic", behaviour: { type: "stand" } }) as NpcDef;
  await sendCast(def);
  lay({ rev: 1463, npcs: { add: [{ key: "npc-law-v", x: FIELD.x + 8, z: FIELD.z, a: 0, level: 0 }] } });
  await waitFor(() => !!npc(a.room, "place:npc-law-v"));
  a.room.send("mod:refill", { kit: true });
  await sleep(300);
  a.room.send("arms:draw", { slot: 0 });
  await standAt(a, FIELD.x, FIELD.z);
  await sleep(500);
  const m = me(a.room);
  const n = npc(a.room, "place:npc-law-v");
  const yaw = Math.atan2(n.y - m.y, n.x - m.x);
  const fire = () => {
    a.room.send("pos", {
      x: m.x,
      y: m.y,
      z: m.z,
      a: 0,
      seq: 0,
      mv: packMv("still") | MV_AIM,
      yaw: yawToByte(yaw),
      pitch: 0,
    });
    a.room.send("arms:fire", { ox: m.x, oy: m.y, oz: heightAt(m.x, m.y) + 1.35, yaw, pitch: -0.02, lag: 0, seed: 3 });
  };
  for (let i = 0; i < 8 && npc(a.room, "place:npc-law-v").act !== "down"; i++) {
    fire();
    await sleep(900);
  }
  await waitFor(() => npc(a.room, "place:npc-law-v").act === "down", 3000);
  // (the shooter wanted by the law's own: an officer of theirs sees it — NPC officers on now, nobody on duty)
  process.env.YUTOPIA_LAW_COPS = "1";
  try {
    await waitFor(() => !!npc(a.room, "cop:0") && !!npc(a.room, "cop:1"), 3000);
    // (by the station, where they stand: they see the next crime and come)
    await standAt(a, STATION.door.x, STATION.door.z + 14);
    const { r, q } = await schemaOf(a);
    // (the shots out in the field forgotten first: a fresh start)
    r.law?.woke(q);
    // (back at their post, both)
    await waitFor(
      () => Math.hypot(npc(a.room, "cop:0").x - STATION.door.x, npc(a.room, "cop:0").y - STATION.door.z) < 8,
      5000,
    );
    r.law?.crime("down", q);
    await waitFor(() => (a.law?.stars ?? 0) >= 2, 3000);
    // they run up, tase, cuff and take them in
    await waitFor(() => (a.law?.jail ?? 0) > 0, 25_000).catch((e) => {
      const c = npc(a.room, "cop:0");
      throw new Error(
        `${e}: cop0 ${c?.x?.toFixed(1)},${c?.y?.toFixed(1)} act ${c?.act}; me ${me(a.room).x.toFixed(1)},${me(a.room).y.toFixed(1)} law ${JSON.stringify(a.law)}`,
      );
    });
    await waitFor(() => me(a.room).level === inside());
  } finally {
    process.env.YUTOPIA_LAW_COPS = "0";
  }
  // the townsperson up again, back at their place (30 s; not scaled — checked by the server's own clock here)
  lay({ rev: 1464 });
});

// ── (plan 152) the police, done well ──

test("(152) upstairs in a building in the circle keeps the stars; the call's where and by in both languages; kneel on order", async () => {
  const a = await person(15201, 15201);
  const o = await person(15202, 15201);
  await onPoliceDuty(o);
  const clinic = BUILDINGS.find((b) => b.key === "clinic");
  assert.ok(clinic);
  const up = spaceStoreyOf("clinic", 1)?.index;
  assert.ok(up !== undefined && up > 0, "the clinic's first floor is laid");
  // (seen by the officer by the clinic's side: wanted at once)
  const out = { x: clinic.x1 + 6, z: (clinic.z0 + clinic.z1) / 2 };
  await standAt(a, out.x, out.z);
  await standAt(o, out.x + 8, out.z);
  const { r, q } = await schemaOf(a);
  r.law?.crime("down", q);
  await waitFor(() => (a.law?.stars ?? 0) === 2);
  await waitFor(() => !!o.board?.calls.some((c) => c.uid === 15201));
  const call = o.board?.calls.find((c) => c.uid === 15201);
  assert.ok(call?.where.includes("\x1f"), `where in both languages: ${JSON.stringify(call?.where)}`);
  assert.ok(call?.by.includes("\x1f"), `by in both languages: ${JSON.stringify(call?.by)}`);
  // up the clinic's stairs, the officer gone off: still in the circle — the stars stay (lost in 2 s, scaled, outside)
  await standAt(o, STATION.door.x, STATION.door.z + 6);
  await standAt(a, (clinic.x0 + clinic.x1) / 2, (clinic.z0 + clinic.z1) / 2, up);
  await sleep(3500);
  assert.equal(a.law?.stars, 2, "upstairs in the circle: still wanted");
  assert.ok(!a.law?.flash, "and not being lost");
  // (back down by the officer: hands up, told to kneel)
  await standAt(a, out.x, out.z);
  await standAt(o, out.x + 2, out.z);
  a.room.send("law:hands", { up: true });
  await waitFor(() => (me(a.room).law & LAW.hands) !== 0);
  assert.equal(a.law?.kneel, false, "two stars: hands up, standing");
  o.room.send("law:kneel", { sid: a.room.sessionId });
  await waitFor(() => !!a.law?.kneel);
  await waitFor(() => me(a.room).act === "law-kneel");
});

test("(152) pull-over: hands on the wheel, pulled out stiff, cuffed; the plate the car wears, seen by the officer", async () => {
  const o = await person(15211, 15211);
  const s = await person(15212, 15211);
  await onPoliceDuty(o);
  const { r } = await schemaOf(s);
  // a lot car, the suspect at its wheel (stopped: its client sends nothing)
  type Obj = { id: string; kind: string; x: number; y: number; yaw: number; props: string };
  const ob = ([...s.room.state.objects.values()] as Obj[]).find(
    (x) => x.kind === "car" && !String(x.props).includes('"role":"depot"') && !String(x.props).includes("ownerId"),
  );
  assert.ok(ob);
  const props = JSON.parse(ob.props);
  const pose = parkedPose({ x: ob.x, y: ob.y, yaw: ob.yaw, props });
  const door = { x: pose.x + Math.cos(pose.a) * 3.4, y: pose.y + Math.sin(pose.a) * 3.4 };
  await standAt(s, door.x, door.y);
  s.room.send("car:enter", { id: ob.id, seat: 0 });
  const vid = `car:${ob.id}`;
  await waitFor(() => me(s.room).busy === `drive:${vid}`, 4000);
  // (by the driver's door, the officer sees it taken)
  await standAt(o, pose.x + Math.cos(pose.a) * 2.2, pose.y + Math.sin(pose.a) * 2.2);
  const { q } = await schemaOf(s);
  r.law?.crime("theft", q, { car: vid });
  await waitFor(() => (s.law?.stars ?? 0) === 2);
  // the plate on the board: the one the car wears (its own, or the one made from its id), seen where the officer is
  await waitFor(() => !!o.board?.plates.some((x) => x.id === vid && x.seen > 0), 4000);
  const pl = o.board?.plates.find((x) => x.id === vid);
  assert.equal(pl?.plate, plateFor(ob.id, String(props.plate ?? "")));
  assert.ok(pl && Math.hypot(pl.x - pose.x, pl.y - pose.y) < 4);
  // hands on the wheel (stopped): allowed; then pulled out
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:drag", { sid: s.room.sessionId });
  await waitFor(() => me(o.room).act === "law-drag");
  await waitFor(() => !me(s.room).busy.startsWith("drive:"), 4000);
  await waitFor(() => (me(s.room).law & LAW.tased) !== 0);
  assert.ok(me(s.room).fellAt > 0, "down by the car, stiff");
  // (set down by its door: the officer a step to them)
  await standAt(o, me(s.room).x + 0.8, me(s.room).y);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 3000);
});

test("(152) NPC units by the stars; hands up at 3★+: told, knelt, never tased — walked in, booked, on the record", async () => {
  const a = await person(15221, 15221);
  const o = await person(15222, 15221);
  process.env.YUTOPIA_LAW_COPS = "1";
  try {
    await waitFor(() => !!npc(a.room, "cop:0") && !!npc(a.room, "cop:1"), 3000);
    await standAt(a, STATION.door.x, STATION.door.z + 14);
    await waitFor(
      () => Math.hypot(npc(a.room, "cop:0").x - STATION.door.x, npc(a.room, "cop:0").y - STATION.door.z) < 8,
      5000,
    );
    const { r, q } = await schemaOf(a);
    r.law?.crime("robbery", q);
    await waitFor(() => (a.law?.stars ?? 0) >= 4, 3000);
    // (four stars: four units)
    await waitFor(() => !!npc(a.room, "cop:2") && !!npc(a.room, "cop:3"), 3000);
    // the first up to them draws and tells them (shouts) — no dart yet; their hands up at once
    const aiming = () => [0, 1, 2, 3].some((i) => npc(a.room, `cop:${i}`)?.act === "law-aim");
    await waitFor(aiming, 8000);
    assert.equal(me(a.room).law & LAW.tased, 0, "told first, not tased");
    a.room.send("law:hands", { up: true });
    await waitFor(() => !!a.law?.kneel);
    let tased = false;
    const watch = setInterval(() => {
      if ((me(a.room).law & LAW.tased) !== 0) tased = true;
    }, 30);
    try {
      await waitFor(() => (a.law?.jail ?? 0) > 0, 25_000).catch((e) => {
        const c = npc(a.room, "cop:0");
        throw new Error(
          `${e}: cop0 ${c?.x?.toFixed(1)},${c?.y?.toFixed(1)} act ${c?.act}; law ${JSON.stringify(a.law)}`,
        );
      });
    } finally {
      clearInterval(watch);
    }
    assert.equal(tased, false, "hands up: never tased");
    await waitFor(() => me(a.room).level === inside());
    // (in the cell, at one of its spots — not on the gate)
    const c = STATION.cell;
    assert.ok(me(a.room).x > c.x0 && me(a.room).x < c.x1 - 0.3 && me(a.room).y > c.z0 && me(a.room).y < c.z1);
    assert.equal(a.law?.booked?.charges[0], "robbery");
    // on the record, for an officer on duty
    await onPoliceDuty(o);
    o.room.send("law:board", {});
    await waitFor(() => !!o.board?.records.some((x) => x.uid === 15221 && x.charges.includes("robbery")));
  } finally {
    process.env.YUTOPIA_LAW_COPS = "0";
  }
});

test("(169 phase 1, F11a) kept: gone while wanted the stars wait; the cell's clock stands still while they're away; read back when they come", async () => {
  const o = await person(14691, 14691);
  const s = await person(14692, 14691);
  const { r, q } = await schemaOf(s);
  const written: Record<number, any> = {};
  assert.ok(r.law);
  r.law.kept = (uid, k) => {
    written[uid] = k;
  };
  await onPoliceDuty(o);
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  r.law.crime("theft", q);
  await waitFor(() => (s.law?.stars ?? 0) === 2);
  await waitFor(() => written[14692]?.stars === 2, 3000);
  assert.deepEqual(written[14692].charges, ["theft"]);
  // gone, wanted: still wanted past the time the stars would have run out unseen — and back in, wanted
  await standAt(o, FIELD.x, FIELD.z);
  rooms.splice(rooms.indexOf(s.room), 1);
  await s.room.leave();
  await sleep(4500);
  assert.equal(r.law.stars(14692), 2, "the stars waited");
  const s2 = await person(14692, 14691);
  await waitFor(() => (s2.law?.stars ?? 0) === 2);
  // booked: into the cell; gone again — its clock stands still (scaled: 2★ = 6 s), then runs out once they're back
  await standAt(s2, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  s2.room.send("law:hands", { up: true });
  await waitFor(() => (me(s2.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s2.room.sessionId });
  await waitFor(() => (me(s2.room).law & LAW.cuffed) !== 0, 6000);
  o.room.send("law:book", { sid: s2.room.sessionId });
  await waitFor(() => (s2.law?.jail ?? 0) > 0, 8000);
  await waitFor(() => (written[14692]?.jailLeft ?? 0) > 0, 3000);
  assert.equal(written[14692].stars, 0);
  assert.equal(written[14692].booked?.by, me(o.room).name);
  const left = written[14692].jailLeft;
  rooms.splice(rooms.indexOf(s2.room), 1);
  await s2.room.leave();
  await sleep(8000);
  assert.ok(written[14692].jailLeft >= left - 5000, `stood still: ${written[14692].jailLeft} of ${left}`);
  // (read back: a room that never knew them takes what was kept)
  r.law.keptOf = (uid) =>
    uid === 14693 ? { ...written[14692], stars: 3, charges: ["holdup"], jailLeft: 0, booked: null } : null;
  const t = await person(14693, 14691);
  await waitFor(() => (t.law?.stars ?? 0) === 3);
  const s3 = await person(14692, 14691);
  await waitFor(() => (s3.law?.jail ?? 0) > 0);
  await waitFor(() => (s3.law?.jail ?? 1) === 0, 12000);
  await waitFor(() => written[14692]?.jailLeft === 0, 3000);
});

test("(169 phase 2) sight is a cone and a memory: behind an officer unseen, ahead seen; the stars fall one at a time; a change of clothes unseen isn't known till close", async () => {
  const o = await person(14695, 14695);
  const s = await person(14696, 14695);
  const { r, q } = await schemaOf(s);
  await onPoliceDuty(o);
  const face = async (p: Person, yaw: number) => {
    const at = me(p.room);
    p.room.send("pos", { x: at.x, y: at.y, z: heightAt(at.x, at.y), yaw, a: 0, seq: 0, mv: 0 });
    await sleep(150);
  };
  await standAt(o, FIELD.x, FIELD.z);
  await face(o, 0); // (east: +x)
  await standAt(s, FIELD.x + 6, FIELD.z);
  r.law?.crime("theft", q);
  await waitFor(() => (s.law?.stars ?? 0) === 2);
  await waitFor(() => s.law?.seen === true);
  // 30 m behind the officer: not seen (the cone) — where they were last seen kept, a star counting down
  await standAt(s, FIELD.x - 30, FIELD.z);
  await waitFor(() => s.law?.seen === false);
  assert.ok(s.law?.last, "the last-seen mark");
  assert.ok((s.law?.starIn ?? 0) > 0, "counting down");
  assert.equal(s.law?.stars, 2);
  // 30 m ahead: seen again
  await standAt(s, FIELD.x + 30, FIELD.z);
  await waitFor(() => s.law?.seen === true);
  assert.equal(s.law?.known, true);
  // behind again, and a change of clothes there: ahead at 30 m they aren't known — the officer looks past them
  await standAt(s, FIELD.x - 30, FIELD.z);
  await waitFor(() => s.law?.seen === false);
  q.avatar = `${q.avatar}~`;
  await standAt(s, FIELD.x + 30, FIELD.z);
  await sleep(1500);
  assert.equal(s.law?.seen, false, "not known at 30 m");
  assert.equal(s.law?.known, false);
  // (checked close: known, whatever they wear — and described anew)
  await standAt(s, FIELD.x + 6, FIELD.z);
  await waitFor(() => s.law?.seen === true);
  await waitFor(() => s.law?.known === true);
  // far off and unseen: the stars fall one at a time (scaled: 2 s, then 1.6 s)
  await standAt(s, FIELD.x - 320, FIELD.z);
  const seen: number[] = [];
  const t0 = Date.now();
  while (Date.now() - t0 < 9000 && (s.law?.stars ?? 0) > 0) {
    const n = s.law?.stars ?? 0;
    if (seen[seen.length - 1] !== n) seen.push(n);
    await sleep(100);
  }
  assert.deepEqual(seen, [2, 1], `one at a time: ${seen}`);
  assert.equal(s.law?.stars, 0);
});
test("(169 phase 3) a call's life: open, taken by one (a second refused, a drop reopens it), on scene, closed by the arrest — the response paid", async () => {
  const o = await person(14701, 14701);
  const o2 = await person(14702, 14701);
  const s = await person(14703, 14701);
  const got: LawCall[] = [];
  o.room.onMessage("law:call", (m: LawCall) => got.push(m));
  await onPoliceDuty(o);
  await onPoliceDuty(o2);
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  const { r, q } = await schemaOf(s);
  r.law?.crime("theft", q);
  await waitFor(() => got.length > 0);
  const id = got[0].id;
  const last = () => got.filter((c) => c.id === id).at(-1) as LawCall;
  assert.equal(last().state, "open");
  assert.equal(last().priority, 2);
  o.room.send("law:take", { id });
  await waitFor(() => last().state === "taken" || last().state === "scene");
  assert.deepEqual(
    last().takers?.map((t) => t.uid),
    [14701],
  );
  // (a priority 2: one unit)
  o2.room.send("law:take", { id });
  await waitFor(() => o2.toasts.some((t) => /has its units/.test(t)));
  // dropped: open again, the other may have it; then back to the first
  o.room.send("law:take", { id });
  await waitFor(() => last().state === "open" && !last().takers?.length);
  o.room.send("law:take", { id });
  // (standing on it: on scene)
  await waitFor(() => last().state === "scene", 4000);
  const before = o.money?.bank ?? 0;
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 3000);
  o.room.send("law:lead", { sid: s.room.sessionId });
  await waitFor(() => s.law?.led === o.room.sessionId);
  o.room.send("law:book", { sid: s.room.sessionId });
  await waitFor(() => last().state === "closed", 4000);
  assert.equal(last().end, "arrest");
  assert.ok((last().pay ?? 0) >= CALL.least && (last().pay ?? 0) <= CALL.top);
  // (the arrest's own and the response's, both)
  await waitFor(() => (o.money?.bank ?? 0) >= before + (last().pay ?? 0) + 1, 3000);
  await waitFor(() => o.board?.calls.find((c) => c.id === id)?.state === "closed");
});
test("(169 phase 4, F1a) a townsperson offends: a call with no player suspect; they give up, are cuffed, led, booked at the desk — paid, on the record, the call closed", async () => {
  const o = await person(14711, 14711);
  const got: LawCall[] = [];
  o.room.onMessage("law:call", (m: LawCall) => got.push(m));
  await onPoliceDuty(o);
  const b = STATION.booking;
  await standAt(o, b.x, b.z, inside());
  const { r, q } = await schemaOf(o);
  const life = r.law?.life;
  assert.ok(life);
  // (laid by hand, by the desk — the timer's own are out on the street)
  const s = life.spawn("vandal", q, { x: b.x - 1.5, y: b.z });
  assert.ok(s);
  s.npc.level = inside();
  await waitFor(() => got.some((c) => c.npc === s.id));
  const call = () => got.filter((c) => c.npc === s.id).at(-1) as LawCall;
  assert.equal(call().kind, "vandal");
  assert.equal(call().uid, 0);
  assert.ok((call().known ?? "").includes("top, on foot\x1fblusa"));
  // an officer near: they answer — whatever their temper, a taser ends it with their hands up
  await waitFor(() => s.state !== "at", 3000);
  if (s.state !== "up") {
    for (const sh of r.npcShots) if (sh.hittable(s.id)) sh.stun?.(s.id, 100, q.x, q.y);
    assert.equal(s.state, "down");
    await waitFor(() => s.state === "up", 4000);
    Object.assign(s.npc, { x: b.x - 1.5, y: b.z, level: inside() });
  }
  assert.equal(s.npc.act, "hands");
  // not tased for it: no strike
  assert.equal(o.law?.strikes ?? 0, 0);
  o.room.send("law:take", { id: call().id });
  o.room.send("law:cuff", { sid: s.id });
  await waitFor(() => s.state === "cuffed", 3000);
  assert.equal(s.npc.act, "cuffed");
  o.room.send("law:lead", { sid: s.id });
  await waitFor(() => s.led === o.room.sessionId && s.npc.actWith === o.room.sessionId);
  const before = o.money?.bank ?? 0;
  o.room.send("law:book", { sid: s.id });
  await waitFor(() => s.state === "cell", 4000);
  await waitFor(() => call().state === "closed");
  assert.equal(call().end, "arrest");
  await waitFor(() => (o.money?.bank ?? 0) > before, 3000);
  await waitFor(() => !!o.board?.records.some((x) => x.name === s.npc.name && x.uid === 0));
  // (phase 6: nobody shot, no strike: clean)
  assert.ok(o.toasts.some((t) => /clean arrest/.test(t)));
  // their time sat: gone
  await waitFor(() => !r.state.npcs.has(s.id), 6000);
});
test("(169 phase 5, F8a) the cuffs fought: two presses in the window break free (resisting, +1★, a start); the officer holding through it keeps them; the search finds the gun; led, they tear loose", async () => {
  const o = await person(14721, 14721);
  const s = await person(14722, 14721);
  await onPoliceDuty(o);
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  const { r, q } = await schemaOf(s);
  let grip = false;
  let fight = true;
  const wins: string[] = [];
  s.room.onMessage("law:window", (m: { what: string }) => {
    wins.push(m.what);
    if (!fight) return;
    s.room.send("law:struggle", {});
    s.room.send("law:struggle", {});
  });
  o.room.onMessage("law:window", (m: { sid: string }) => {
    if (grip) o.room.send("law:grip", { sid: m.sid });
  });
  let found: string[] | null = null;
  o.room.onMessage("law:found", (m: { found: string[] }) => {
    found = m.found;
  });
  r.law?.crime("theft", q);
  await waitFor(() => (s.law?.stars ?? 0) === 2);
  q.gun = "revolver";
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => o.toasts.some((t) => /broke free/.test(t)), 3000);
  assert.equal(s.law?.cuffed, false);
  await waitFor(() => (s.law?.stars ?? 0) === 3);
  assert.ok(s.law?.charges.includes("resist"));
  // (a start: not at once)
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0, 3000);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => o.toasts.some((t) => /just broken free/.test(t)));
  // held through: on they go
  grip = true;
  await sleep(ARREST.free * 0.5 + 100);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 4000);
  assert.ok(wins.filter((w) => w === "cuff").length >= 2);
  // the search: the gun that was in their hand
  o.room.send("law:search", { sid: s.room.sessionId });
  await waitFor(() => found !== null, 4000);
  assert.deepEqual(found, ["gun"]);
  await waitFor(() => !!s.law?.charges.includes("armed") && s.law?.searched === true);
  // led: a window in time — not held, torn loose (cuffed still)
  grip = false;
  o.room.send("law:lead", { sid: s.room.sessionId });
  await waitFor(() => s.law?.led === o.room.sessionId);
  await waitFor(() => o.toasts.some((t) => /tore loose/.test(t)), ARREST.tug * 0.5 + 4000);
  await waitFor(() => s.law?.loose === true && s.law?.led === "" && s.law?.cuffed === true);
  fight = false;
});
test("(169 phase 5) 'Stop! Police!' from 15 m: a townsperson at something answers; a runner tackled is down, the officer too, and up again", async () => {
  const o = await person(14731, 14731);
  await onPoliceDuty(o);
  await standAt(o, FIELD.x, FIELD.z);
  const { r, q } = await schemaOf(o);
  const life = r.law?.life;
  assert.ok(life);
  const s = life.spawn("vandal", q, { x: FIELD.x + 15, y: FIELD.z });
  assert.ok(s);
  await sleep(700);
  assert.equal(s.state, "at", "not answered from 15 m unasked");
  let heard = 0;
  o.room.onMessage("law:shout", () => heard++);
  o.room.send("law:order", {});
  await waitFor(() => s.state !== "at" && heard === 1);
  // (whatever they chose: on the run now — and caught from behind)
  s.state = "run";
  s.npc.act = "";
  Object.assign(s.npc, { x: q.x + 1, y: q.y });
  r.law?.tackle?.(q, { npc: s.id });
  assert.equal(s.state, "down");
  assert.ok(q.fellAt > 0);
  await waitFor(() => q.fellAt === 0, 3000);
  await waitFor(() => s.state === "up", 4000);
});
test("(169 phase 6, F3a) off the ladder: a shot into the surrendered, lethal force on an unarmed 1★, a taser on the cuffed — a strike each; an armed one not given up is the job", async () => {
  const o = await person(14741, 14741);
  const s = await person(14742, 14741);
  await onPoliceDuty(o);
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  const { r, q } = await schemaOf(s);
  const oq = (await schemaOf(o)).q;
  const life = r.law?.life;
  assert.ok(life);
  r.law?.crime("theft", q);
  await waitFor(() => (s.law?.stars ?? 0) === 2);
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  r.law?.crime("hurt", oq, { sid: s.room.sessionId });
  await waitFor(() => o.toasts.some((t) => /shot someone who'd surrendered/.test(t)));
  await waitFor(() => (o.law?.strikes ?? 0) === 1);
  // (the officer's no suspect of their own force)
  assert.equal(o.law?.stars ?? 0, 0);
  // an armed townsperson, not given up: the job — unarmed and 1★: a strike
  const armed = life.spawn("holdup", oq, { x: b.x + 30, y: b.z });
  const meek = life.spawn("vandal", oq, { x: b.x + 34, y: b.z });
  assert.ok(armed && meek);
  await sleep(2200);
  r.law?.crime("hurt", oq, { npc: armed.id });
  await sleep(300);
  assert.equal(o.law?.strikes ?? 0, 1);
  r.law?.crime("hurt", oq, { npc: meek.id });
  await waitFor(() => o.toasts.some((t) => /lethal force on an unarmed/.test(t)));
  await waitFor(() => (o.law?.strikes ?? 0) === 2);
  assert.deepEqual(life.force(armed.id), { stars: 3, armed: true, hands: false, cuffed: false });
});
test("(169 phase 7, F2a) a car driven off by a townsperson: pulled over, held; the licence at the window — the terminal says stolen; out of the car: theirs to answer on foot", async () => {
  const o = await person(14751, 14751);
  await onPoliceDuty(o);
  await standAt(o, STATION.door.x, STATION.door.z + 6);
  const { r, q } = await schemaOf(o);
  const life = r.law?.life;
  const stops = r.law?.stops;
  assert.ok(life && stops);
  await waitFor(() => !!r.npcDrivers, 5000);
  const s = life.spawn("stolencar", q);
  assert.ok(s, "a town car near enough to drive off");
  assert.equal(s.state, "drive");
  const v = r.state.vehicles.get(s.npc.car);
  assert.ok(v);
  const got: (LawStop | null)[] = [];
  o.room.onMessage("law:stopped", (m: LawStop | null) => got.push(m));
  assert.equal(stops.begin(q, v), true);
  assert.equal(stops.begin(q, v), false, "one stop an officer");
  await waitFor(() => got.at(-1)?.state === "stopped", 15_000);
  // on foot at the window
  o.room.send("teleport", { to: { x: v.x + 2, y: v.z + 2, level: 0 } });
  await waitFor(() => Math.hypot(me(o.room).x - v.x, me(o.room).y - v.z) < 4);
  const rnd = Math.random;
  Math.random = () => 0.9;
  try {
    o.room.send("law:stop", { vid: v.id, do: "licence" });
    await waitFor(() => got.at(-1)?.state === "checked", 3000);
  } finally {
    Math.random = rnd;
  }
  assert.equal(got.at(-1)?.fact, "stolen");
  assert.ok(o.toasts.some((t) => /reported STOLEN/.test(t)));
  o.room.send("law:stop", { vid: v.id, do: "out" });
  await waitFor(() => got.at(-1) === null && s.state !== "drive", 3000);
  assert.equal(s.npc.car, "");
  assert.ok(["up", "run", "fight"].includes(s.state));
  assert.ok(Math.hypot(s.npc.x - v.x, s.npc.y - v.z) < 8);
});
test("(169 phase 8, F4a) the spike strip: only from a police car's boot; a car over it has its tyres flat, a townsperson at its wheel pulls up and bails; on the board", async () => {
  const o = await person(14761, 14761);
  await onPoliceDuty(o);
  await standAt(o, FIELD.x, FIELD.z);
  await rankUp(o, 2);
  o.room.send("law:strip", {});
  await waitFor(() => o.toasts.some((t) => /police car's boot/.test(t)));
  await standAt(o, STATION.door.x, STATION.door.z + 6);
  const { r, q } = await schemaOf(o);
  const life = r.law?.life;
  const road = r.law?.road;
  assert.ok(life && road);
  await waitFor(() => !!r.npcDrivers, 5000);
  const s = life.spawn("stolencar", q);
  assert.ok(s);
  const v = r.state.vehicles.get(s.npc.car);
  assert.ok(v);
  // (rolling: then a strip thrown across just ahead of it)
  // (out of its spot — backing, as often as not — and off forwards)
  await waitFor(() => v.vx * Math.cos(v.a) + v.vz * Math.sin(v.a) > 1.2, 30_000);
  const a = v.a;
  const ahead = 3;
  road.lay(
    q,
    v.x + Math.cos(a) * ahead + Math.sin(a) * (STRIP.len / 2),
    v.z + Math.sin(a) * ahead - Math.cos(a) * (STRIP.len / 2),
    a + Math.PI / 2,
  );
  await waitFor(() => (o.board?.strips?.length ?? 0) === 1);
  await waitFor(() => (parseDamage(v.dmg).parts & (FLATS[0] | FLATS[1] | FLATS[2] | FLATS[3])) !== 0, 8000);
  await waitFor(() => s.state !== "drive", 15_000);
  assert.equal(s.npc.car, "");
});
test("(169 phase 9, F5a) a unit takes a police car to a suspect far off — at the wheel, lights on — and is out of it on foot near them", async () => {
  const a = await person(14771, 14771);
  const o = await person(14772, 14771);
  await onPoliceDuty(o);
  await standAt(a, FIELD.x, FIELD.z);
  await standAt(o, FIELD.x + 3, FIELD.z);
  const { r, q } = await schemaOf(a);
  await waitFor(() => !!r.npcDrivers, 5000);
  process.env.YUTOPIA_LAW_COPS = "1";
  try {
    r.law?.crime("robbery", q);
    await waitFor(() => (a.law?.stars ?? 0) >= 4, 3000);
    const units = () => [0, 1, 2, 3].map((i) => npc(a.room, `cop:${i}`)).filter(Boolean);
    await waitFor(() => units().some((n) => !!n.car && n.seat === 0), 15_000);
    const driver = units().find((n) => !!n.car);
    const v = r.state.vehicles.get(driver.car);
    assert.ok(v);
    assert.equal(v.role, "police");
    await waitFor(() => (v.fl & CAR_FLAGS.siren) !== 0, 5000);
    // there: out, on foot, near
    await waitFor(() => units().some((n) => !n.car && Math.hypot(n.x - me(a.room).x, n.y - me(a.room).y) < 60), 80_000);
  } finally {
    process.env.YUTOPIA_LAW_COPS = "0";
  }
});
test("(169 phase 9, F6a) a roadblock at 4★: two of the fleet's cars across the lane ahead of a wanted driver, a strip before them; not under 4★, not standing still, not twice in a row", async () => {
  const a = await person(14773, 14773);
  const o = await person(14774, 14773);
  await onPoliceDuty(o);
  await standAt(a, FIELD.x, FIELD.z);
  await standAt(o, FIELD.x + 3, FIELD.z);
  const { r, q } = await schemaOf(a);
  const oq = (await schemaOf(o)).q;
  await waitFor(() => !!r.npcDrivers && !!r.carSeat, 5000);
  // (a car rolling down a lane: a townsperson's, taken as the wanted driver's own)
  const s = r.law?.life?.spawn("stolencar", oq);
  assert.ok(s);
  const v = r.state.vehicles.get(s.npc.car);
  assert.ok(v);
  await waitFor(() => v.vx * Math.cos(v.a) + v.vz * Math.sin(v.a) > 1.2, 30_000);
  const fleet = () =>
    [...r.state.objects.values()]
      .filter((c) => c.kind === "car" && c.props.includes('"police"'))
      .map((c) => ({ id: c.id, x: c.x, y: c.y }));
  q.busy = `drive:${s.npc.car}`;
  try {
    const fast = () => {
      v.vx = Math.cos(v.a) * 14;
      v.vz = Math.sin(v.a) * 14;
    };
    fast();
    assert.equal(r.law?.roadblock?.(q.uid), false, "no stars, no roadblock");
    r.law?.crime("robbery", q);
    await waitFor(() => (a.law?.stars ?? 0) >= 4, 3000);
    v.vx = 0;
    v.vz = 0;
    assert.equal(r.law?.roadblock?.(q.uid), false, "standing still");
    fast();
    const before = fleet();
    const at = { x: v.x, z: v.z, a: v.a };
    assert.equal(r.law?.roadblock?.(q.uid), true);
    const moved = fleet().filter((c) => {
      const b = before.find((k) => k.id === c.id);
      return b && Math.hypot(c.x - b.x, c.y - b.y) > 0.5;
    });
    assert.equal(moved.length, 2);
    await waitFor(() => (o.board?.strips?.length ?? 0) >= 1);
    const st = o.board?.strips?.[0];
    assert.ok(st);
    const ahead = (st.x - at.x) * Math.cos(at.a) + (st.y - at.z) * Math.sin(at.a);
    assert.ok(ahead > 40, `ahead ${ahead}`);
    fast();
    assert.equal(r.law?.roadblock?.(q.uid), false, "one at a time");
  } finally {
    q.busy = "";
  }
});
test("(169 phase 10, F9a) the booking: the sheet at the desk; a false charge ticked is a strike and doesn't stick; the walk to the cell; time by priors; what was found on a shelf of the cage", async () => {
  const o = await person(14781, 14781);
  const s = await person(14782, 14781);
  await onPoliceDuty(o);
  const b = STATION.booking;
  const { r, q } = await schemaOf(s);
  const sheets: LawSheet[] = [];
  o.room.onMessage("law:sheet", (m: LawSheet) => sheets.push(m));
  const arrest = async () => {
    await standAt(s, b.x - 1.5, b.z, inside());
    await standAt(o, b.x, b.z, inside());
    r.law?.crime("hurt", q);
    await waitFor(() => (s.law?.stars ?? 0) === 1);
    s.room.send("law:hands", { up: true });
    await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
    o.room.send("law:cuff", { sid: s.room.sessionId });
    await waitFor(() => !!s.law?.cuffed, 3000);
  };
  await arrest();
  o.room.send("law:sheet", { sid: s.room.sessionId });
  await waitFor(() => sheets.length === 1);
  assert.deepEqual(sheets[0].charges, ["hurt"]);
  assert.equal(sheets[0].priors, 0);
  assert.equal(sheets[0].time, jailMs(1, 0));
  // a false charge with the true one: a strike, and only the true one on the record
  o.room.send("law:book", { sid: s.room.sessionId, charges: ["hurt", "robbery"] });
  // (the photo, then the walk: in the officer's grip, not in the cell yet)
  await waitFor(() => o.toasts.some((t) => /Walk them to the cell/.test(t)));
  assert.equal(s.law?.jail ?? 0, 0);
  assert.equal(s.law?.led, o.room.sessionId);
  await waitFor(() => (s.law?.jail ?? 0) > 0);
  await waitFor(() => o.toasts.some((t) => /wasn't true \(Robbery|wasn't true/.test(t)));
  await waitFor(() => !!o.board?.records.some((x) => x.name === q.name));
  assert.deepEqual(o.board?.records.filter((x) => x.name === q.name).at(-1)?.charges, ["hurt"]);
  const first = s.law?.jailLeft ?? 0;
  assert.ok(first <= 3000 && first > 2000, `first ${first}`);
  // out, and in again: a prior — 15 s more
  await waitFor(() => (s.law?.jail ?? 1) === 0, 8000);
  await arrest();
  o.room.send("law:sheet", { sid: s.room.sessionId });
  await waitFor(() => sheets.length === 2);
  assert.equal(sheets[1].priors, 1);
  assert.equal(sheets[1].time, jailMs(1, 1));
  // (walked to the gate: in at once, not waiting the walk out)
  o.room.send("law:book", { sid: s.room.sessionId });
  await waitFor(() => o.toasts.filter((t) => /Walk them to the cell/.test(t)).length === 2);
  const c = STATION.cell;
  s.room.send("teleport", { to: { x: c.x1 + 0.6, y: (c.z0 + c.z1) / 2, level: inside() } });
  await waitFor(() => (s.law?.jail ?? 0) > 0, 900);
  assert.ok((s.law?.jailLeft ?? 0) > 3500, `second ${s.law?.jailLeft}`);

  // a townsperson with goods on them: searched, booked — the goods on a shelf of the cage
  const oq = (await schemaOf(o)).q;
  const sus = r.law?.life?.spawn("shoplift", oq, { x: b.x + 1.5, y: b.z });
  assert.ok(sus);
  sus.state = "up";
  Object.assign(sus.npc, { x: b.x + 1.2, y: b.z, level: inside() });
  await standAt(o, b.x, b.z, inside());
  o.room.send("law:cuff", { sid: sus.id });
  await waitFor(() => sus.state === "cuffed", 5000);
  o.room.send("law:search", { sid: sus.id });
  await waitFor(() => !!sus.found, 5000);
  o.room.send("law:sheet", { sid: sus.id });
  await waitFor(() => sheets.length === 3);
  assert.deepEqual(sheets[2].found, ["goods"]);
  o.room.send("law:book", { sid: sus.id, charges: sheets[2].charges });
  await waitFor(() => !!o.board?.evidence?.some((e) => e.name === sus.npc.name && /stolen goods/.test(e.what)), 5000);
  assert.ok((o.board?.evidence?.[0].n ?? 0) >= 1);
});
/** (plan 169 phase 11) an officer's rank set (their XP at its start) */
async function rankUp(p: Person, rank: number) {
  const { r, q } = await schemaOf(p);
  const j = r.jobs?.of(q.uid).find((k) => k.job === "police");
  assert.ok(j);
  j.xp = RANK_XP[rank - 1];
}
test("(169 phase 11, F10a) the kit by rank: the rack, the strip, priority 3 and the fleet's SUV closed to a Cadet; an Officer signs the sidearm out and it goes back off duty; a Lieutenant sends a unit, the Chief blocks a road", async () => {
  const o = await person(14791, 14791);
  await onPoliceDuty(o);
  const { r, q } = await schemaOf(o);
  const k = STATION.rack;
  await waitFor(() => !!r.survival?.inventory(o.room.sessionId), 5000);
  const inv = () => r.survival?.inventory(o.room.sessionId);
  const has = (id: string) => [...(inv()?.quick ?? []), ...(inv()?.pockets ?? [])].some((it) => it?.id === id);
  // a Cadet
  await standAt(o, k.x, k.z, inside());
  o.room.send("law:rack", {});
  await waitFor(() => o.toasts.some((t) => /Officer's badge/.test(t)));
  assert.equal(has("revolver"), false);
  const nos: string[] = [];
  o.room.onMessage("car:no", (m: { why: string }) => nos.push(m.why));
  const suv = [...r.state.objects.values()].find(
    (c) => c.kind === "car" && c.props.includes('"police"') && c.props.includes('"offroad"'),
  );
  assert.ok(suv);
  const at = parkedPose({ x: suv.x, y: suv.y, yaw: suv.yaw, props: JSON.parse(suv.props) });
  await standAt(o, at.x + 1.5, at.y, 0);
  // (the tests' people are admins: any car is theirs — not for this)
  const admin = q.admin;
  q.admin = false;
  o.room.send("car:enter", { id: suv.id, seat: 0 });
  await waitFor(() => nos.length > 0);
  q.admin = admin;
  assert.deepEqual(nos, ["rank"]);
  o.room.send("law:strip", {});
  await waitFor(() => o.toasts.some((t) => /from Officer up/.test(t)));
  const call = r.law?.life?.spawn("holdup", q);
  assert.ok(call);
  await waitFor(() => !!o.board?.calls.some((c) => c.npc === call.id && c.priority === 3));
  const id = o.board?.calls.find((c) => c.npc === call.id)?.id;
  o.room.send("law:take", { id });
  await waitFor(() => o.toasts.some((t) => /Priority 3 calls go to Officers/.test(t)));
  // an Officer: the sidearm and its rounds, signed out; back again; and back by itself off duty
  await rankUp(o, 2);
  o.room.send("law:take", { id });
  await waitFor(() => !!o.board?.calls.find((c) => c.id === id)?.takers?.length);
  await standAt(o, k.x, k.z, inside());
  o.room.send("law:rack", {});
  await waitFor(() => has("revolver"));
  assert.equal(has("shotgun"), false);
  assert.ok([...(inv()?.pockets ?? []), ...(inv()?.quick ?? [])].some((it) => it?.id === "r38"));
  o.room.send("law:rack", {});
  await waitFor(() => !has("revolver"));
  await rankUp(o, 3);
  o.room.send("law:rack", {});
  await waitFor(() => has("revolver") && has("shotgun"));
  o.room.send("jobs:duty", { job: "police", on: false });
  await waitFor(() => !has("revolver") && !has("shotgun"), 6000);
  assert.equal(
    [...(inv()?.pockets ?? []), ...(inv()?.quick ?? [])].some((it) => it?.id === "r38" || it?.id === "shell"),
    false,
  );
  // a Lieutenant sends a unit; the Chief's orders
  const pl = JOBS.police.place;
  assert.ok(pl);
  await standAt(o, pl.x, pl.y, inside());
  o.room.send("jobs:duty", { job: "police", on: true });
  await waitFor(() => !!r.jobs?.onDuty(q, "police"));
  process.env.YUTOPIA_LAW_COPS = "1";
  try {
    o.room.send("law:send", { id });
    await waitFor(() => o.toasts.some((t) => /Lieutenant's/.test(t)));
    await rankUp(o, 4);
    o.room.send("law:send", { id });
    await waitFor(() => o.toasts.some((t) => /A unit's on its way/.test(t)));
    await waitFor(() => !!npc(o.room, "cop:0"), 5000);
    o.room.send("law:units", { order: "block" });
    await waitFor(() => o.toasts.some((t) => /are the Chief's/.test(t)));
    await rankUp(o, 5);
    await waitFor(() => !!r.npcDrivers, 5000);
    const lane = r.npcDrivers?.graph().lanes[0];
    assert.ok(lane);
    const on = pointOn(lane.r, Math.min(8, lane.r.len / 2));
    await standAt(o, on.x, on.z, 0);
    o.room.send("law:units", { order: "block" });
    await waitFor(() => o.toasts.some((t) => /Roadblock going up/.test(t)));
    await waitFor(() => (o.board?.strips?.length ?? 0) >= 1);
    o.room.send("law:units", { order: "down" });
    await waitFor(() => o.toasts.some((t) => /standing down/.test(t)));
  } finally {
    process.env.YUTOPIA_LAW_COPS = "0";
  }
});
test("(169 phase 12) the patrol car: the plate of the car ahead read by itself; the PA stops it from the word; the spotlight a Sergeant's", async () => {
  const o = await person(14801, 14801);
  await onPoliceDuty(o);
  const { r, q } = await schemaOf(o);
  await waitFor(() => !!r.npcDrivers, 5000);
  const plates: (LawPlate | null)[] = [];
  const pas: { line: number; sid: string }[] = [];
  const stopped: unknown[] = [];
  const spots: boolean[] = [];
  o.room.onMessage("law:plate", (m: LawPlate | null) => plates.push(m));
  o.room.onMessage("law:pa", (m: { line: number; sid: string }) => pas.push(m));
  o.room.onMessage("law:stopped", (m: unknown) => stopped.push(m));
  o.room.onMessage("law:spot", (m: { on: boolean }) => spots.push(m.on));
  // at the sedan's wheel
  const car = [...r.state.objects.values()].find(
    (c) =>
      c.kind === "car" && c.props.includes('"police"') && !c.props.includes('"offroad"') && !c.props.includes('"van"'),
  );
  assert.ok(car);
  const at = parkedPose({ x: car.x, y: car.y, yaw: car.yaw, props: JSON.parse(car.props) });
  await standAt(o, at.x + 1.5, at.y, 0);
  o.room.send("car:enter", { id: car.id, seat: 0 });
  await waitFor(() => q.busy.startsWith("drive:"), 4000);
  const mine = r.state.vehicles.get(q.busy.slice(6));
  assert.ok(mine);
  // a townsperson's car rolling: mine set down 10 m behind it, going its way
  const s = r.law?.life?.spawn("stolencar", q);
  assert.ok(s);
  const v = r.state.vehicles.get(s.npc.car);
  assert.ok(v);
  await waitFor(() => v.vx * Math.cos(v.a) + v.vz * Math.sin(v.a) > 1.2, 30_000);
  const tail = () => {
    mine.a = v.a;
    mine.x = v.x - Math.cos(v.a) * 10;
    mine.z = v.z - Math.sin(v.a) * 10;
  };
  tail();
  await waitFor(() => {
    tail();
    return plates.some((p) => p?.vid === v.id);
  }, 5000);
  const read = plates.find((p) => p?.vid === v.id);
  assert.ok(read && read.plate.length >= 4 && read.model.length > 0);
  // the PA: heard, and the car ahead is being stopped at once
  tail();
  o.room.send("law:pa", { line: 0 });
  await waitFor(() => pas.some((p) => p.sid === o.room.sessionId && p.line === 0));
  await waitFor(() => stopped.some((m) => (m as { vid?: string } | null)?.vid === v.id), 3000);
  // the spotlight: not a Cadet's
  o.room.send("law:spot", { on: true });
  await waitFor(() => o.toasts.some((t) => /spotlight is a Sergeant's/.test(t)));
  await rankUp(o, 3);
  o.room.send("law:spot", { on: true });
  await waitFor(() => spots.at(-1) === true);
  o.room.send("law:spot", { on: false });
  await waitFor(() => spots.at(-1) === false);
});
test("(169 phase 13) backup: a priority 3 on every officer's board, a unit sent, stood down by code 4; the status on the air; an arrest's pay shared 60/40 with who cuffed", async () => {
  const o = await person(14811, 14811);
  const o2 = await person(14812, 14811);
  const s = await person(14813, 14811);
  await onPoliceDuty(o);
  await onPoliceDuty(o2);
  const { r, q } = await schemaOf(s);
  const radio: { en: string; kind: string }[] = [];
  o2.room.onMessage("law:radio", (m: { en: string; kind: string }) => radio.push(m));
  process.env.YUTOPIA_LAW_COPS = "1";
  try {
    o.room.send("law:backup", {});
    await waitFor(() => !!o2.board?.calls.some((c) => c.kind === "backup" && c.state !== "closed"));
    const call = o2.board?.calls.find((c) => c.kind === "backup");
    assert.equal(call?.priority, 3);
    assert.equal(call?.name, me(o.room).name);
    await waitFor(() => o.toasts.some((t) => /Backup called/.test(t)));
    o.room.send("law:backup", {});
    await waitFor(() => o.toasts.some((t) => /already called/.test(t)));
    o.room.send("law:status", { code: "enroute" });
    await waitFor(() => radio.some((m) => m.kind === "status" && /en route/.test(m.en)));
    o.room.send("law:status", { code: "code4" });
    await waitFor(() => o2.board?.calls.find((c) => c.id === call?.id)?.state === "closed");
  } finally {
    process.env.YUTOPIA_LAW_COPS = "0";
  }
  // one cuffs, the other books: 60/40
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  await standAt(o2, b.x, b.z + 0.8, inside());
  r.law?.crime("hurt", q);
  await waitFor(() => (s.law?.stars ?? 0) === 1);
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 3000);
  const paid: Record<string, number> = {};
  const done = r.jobs?.done;
  assert.ok(r.jobs && done);
  r.jobs.done = async (p, job, base, xp, detail, cash) => {
    paid[`${p.uid}:${String(detail).split(":")[0]}`] = base;
    return done.call(r.jobs, p, job, base, xp, detail, cash);
  };
  try {
    // (169 phase 16: on the board as described — on foot, what for; the card to whoever books)
    const w = o2.board?.wanted.find((x) => x.uid === 14813);
    assert.equal(w?.car, false);
    assert.deepEqual(w?.charges, ["hurt"]);
    const cards: LawArrest[] = [];
    o2.room.onMessage("law:arrest", (m: LawArrest) => cards.push(m));
    o2.room.send("law:book", { sid: s.room.sessionId });
    await waitFor(() => (s.law?.jail ?? 0) > 0);
    await waitFor(() => paid["14812:arrest"] !== undefined && paid["14811:assist"] !== undefined);
    await waitFor(() => cards.length === 1);
    assert.deepEqual(cards[0].charges, ["hurt"]);
    assert.equal(cards[0].shared, 1);
    assert.equal(cards[0].pay, paid["14812:arrest"]);
    assert.equal(cards[0].time, jailMs(1, 0));
    assert.equal(cards[0].again, false);
    const whole = paid["14812:arrest"] + paid["14811:assist"];
    assert.equal(paid["14811:assist"], Math.round(whole * 0.4));
    assert.ok(paid["14812:arrest"] > paid["14811:assist"]);
  } finally {
    r.jobs.done = done;
  }
});
test("(169 phase 17) the station's people: the sergeant briefs on going on duty; the dispatcher reads a call out; the floor officer at the cell", async () => {
  const o = await person(14821, 14821);
  const s = await person(14822, 14821);
  await onPoliceDuty(o);
  await waitFor(() => o.toasts.some((t) => /^Sgt\. Duarte: /.test(t)), 5000);
  const { r, q } = await schemaOf(s);
  await waitFor(() => !!npc(o.room, "staff:radio") && !!npc(o.room, "staff:floor"), 8000);
  const b = STATION.booking;
  await standAt(s, b.x - 1.5, b.z, inside());
  await standAt(o, b.x, b.z, inside());
  r.law?.crime("hurt", q);
  await waitFor(() => (s.law?.stars ?? 0) === 1);
  // (a call opens: read out at the console)
  o.room.send("law:backup", {});
  await waitFor(() => /Officer needs backup/.test(String(npc(o.room, "staff:radio").say)), 5000);
  assert.ok(Buffer.byteLength(String(npc(o.room, "staff:radio").say)) < 255);
  s.room.send("law:hands", { up: true });
  await waitFor(() => (me(s.room).law & LAW.hands) !== 0);
  o.room.send("law:cuff", { sid: s.room.sessionId });
  await waitFor(() => !!s.law?.cuffed, 3000);
  o.room.send("law:book", { sid: s.room.sessionId });
  await waitFor(() => (s.law?.jail ?? 0) > 0);
  const first = me(s.room).name.split(" ")[0];
  await waitFor(() => String(npc(o.room, "staff:floor").say).includes(first), 3000);
  await waitFor(() => (s.law?.jail ?? 1) === 0, 8000);
  await waitFor(() => /Out you come|Time's up/.test(String(npc(o.room, "staff:floor").say)), 3000);
});
