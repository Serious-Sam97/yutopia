import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import {
  type BoardContract,
  type BuilderSelf,
  FOREMAN,
  FOREMAN_ID,
  PLANKS_PER_LOG,
  SAW,
  TOOL_RACK,
  type TreeFall,
} from "@yutopia/shared/builder";
import { CHUNK, heightAt, type Tree, treeCellKey, treesIn } from "@yutopia/shared/grounds";
import { BASE_HOME_LOTS, lotFloors } from "@yutopia/shared";
import { count, type Inventory } from "@yutopia/shared/inventory";
import { type MoneyNote, parseEconomy } from "@yutopia/shared/jobs";
import { Client, type Room } from "colyseus.js";

// The builder (docs/plan/148-builder.md): hired by the foreman at the yard, the tools from its rack; a tree felled
// with the axe — it falls, its stump's laid for everyone, its logs lie along its line; a log carried to the saw makes
// planks; a town plot's house built piece by piece with the hammer on contract, paid; building's costs (F2, off by
// default) — a wall paid in planks from the pack, some back when it's taken down; the sledgehammer on your own lot.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (the saw's and the hammer's times a tenth)
process.env.YUTOPIA_BUILDER_FAST = "10";
// (a town house comes down as soon as it's up)
process.env.YUTOPIA_BUILDER_STANDS_MS = "0";

const PORT = 33900 + Math.floor(Math.random() * 100); // (its own hundred)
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
  self: BuilderSelf | null;
  board: { contracts: BoardContract[]; rank: number } | null;
  cuts: Record<string, string>;
  falls: TreeFall[];
  money: MoneyNote | null;
  inv: Inventory | null;
  toasts: string[];
}
async function person(uid: number, sandbox: number, roles = "member,builder,admin"): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:${roles}`,
  });
  rooms.push(room);
  const who: Person = { room, self: null, board: null, cuts: {}, falls: [], money: null, inv: null, toasts: [] };
  room.onMessage("builder", (m: BuilderSelf) => {
    who.self = m;
  });
  room.onMessage("builder:board", (m: Person["board"]) => {
    who.board = m;
  });
  room.onMessage("builder:cuts", (m: Record<string, string>) => {
    who.cuts = m;
  });
  room.onMessage("builder:fall", (m: TreeFall) => who.falls.push(m));
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("dark:pockets", (m: { inv: Inventory }) => {
    who.inv = m.inv;
  });
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("*", (t, m) => {
    if (process.env.DBG) console.log("MSG", t, JSON.stringify(m).slice(0, 200));
  });
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null && who.inv !== null);
  room.send("mod:hour", { h: 12 });
  return who;
}
const schemaOf = async (p: Person) => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  const r = [...WorldRoom.live].find((q) => q.state.players.has(p.room.sessionId));
  assert.ok(r);
  return r;
};
async function standAt(p: Person, x: number, z: number, level = 0) {
  p.room.send("teleport", { to: { x, y: z, level } });
  await waitFor(() => me(p.room).level === level && Math.hypot(me(p.room).x - x, me(p.room).y - z) < 2.5).catch(() => {
    throw new Error(`teleport to ${x},${z}/${level}: at ${me(p.room).x},${me(p.room).y} level ${me(p.room).level}`);
  });
  await sleep(150);
  const at = { x: me(p.room).x as number, y: me(p.room).y as number };
  p.room.send("pos", { x: at.x, y: at.y, z: heightAt(at.x, at.y), yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(120);
}
const has = (p: Person, id: Parameters<typeof count>[1]) => (p.inv ? count(p.inv, id) : 0);
async function hired(p: Person) {
  await standAt(p, FOREMAN.x + 0.6, FOREMAN.y);
  p.room.send("jobs:hire", { job: "builder" });
  await waitFor(() => String(me(p.room).jobs).includes("builder"));
  await standAt(p, TOOL_RACK.x, TOOL_RACK.y);
  p.room.send("builder:tools", {});
  await waitFor(() => has(p, "axe") > 0 && has(p, "hammer") > 0 && has(p, "sledge") > 0);
}
/** A good tree in the woods behind the yard (not a sapling), on open land. */
function woodsTree(): Tree {
  for (let cz = Math.floor(-360 / CHUNK); cz < Math.floor(-300 / CHUNK); cz++)
    for (let cx = Math.floor(280 / CHUNK); cx < Math.floor(330 / CHUNK); cx++)
      for (const t of treesIn(cx, cz)) if (t.s > 0.8 && t.kind !== "bare") return t;
  throw new Error("no tree");
}

test("hired by the foreman, the rack's tools; a tree felled with the axe falls, its stump laid, its logs to the saw", async () => {
  const a = await person(14801, 14801);
  assert.ok(a.room.state.npcs.get(FOREMAN_ID), "the foreman at the yard");
  await hired(a);
  const t = woodsTree();
  const cell = treeCellKey(t);
  await standAt(a, t.x - 1.4, t.z);
  a.room.send("builder:hold", { tool: "axe" });
  await waitFor(() => me(a.room).held === "axe");
  for (let k = 0; k < 40 && !a.falls.length; k++) {
    a.room.send("builder:chop", { cell });
    await sleep(560);
  }
  assert.equal(a.falls[0]?.cell, cell, "it fell");
  assert.ok(Math.cos(a.falls[0].yaw) > 0.5, "away from its feller");
  await waitFor(() => a.cuts[cell] === "stump");
  // its logs, along its line, once it's lain
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const logs = (): any[] => [...a.room.state.drops.values()].filter((d: any) => d.item === "load:log");
  await waitFor(() => logs().length > 0, 9000);
  const log = logs()[0];
  a.room.send("builder:hold", { tool: null });
  await waitFor(() => me(a.room).held === "");
  await standAt(a, log.x, log.y);
  a.room.send("dark:pick", { id: log.id });
  await waitFor(() => me(a.room).held === "load_log");
  await standAt(a, SAW.x, SAW.y - 0.8);
  a.room.send("builder:saw", {});
  await waitFor(() => (a.self?.sawUntil ?? 0) > 0);
  await waitFor(() => has(a, "planks") >= PLANKS_PER_LOG, 4000);
  assert.equal(me(a.room).held, "");
});

test("a town plot's house on contract: taken off the board, hammered piece by piece in turn, paid", async () => {
  const b = await person(14802, 14802);
  await hired(b);
  b.room.send("builder:board", {});
  await waitFor(() => !!b.board?.contracts.some((c) => c.kind === "build"), 20_000);
  const c = b.board?.contracts.find((q) => q.kind === "build");
  assert.ok(c);
  b.room.send("builder:take", { id: c.id });
  await waitFor(() => b.self?.contract?.id === c.id);
  const lot = BASE_HOME_LOTS.find((l) => l.key === c.lot);
  assert.ok(lot?.town);
  // (not with the axe: the hammer)
  b.room.send("builder:hold", { tool: "hammer" });
  await waitFor(() => me(b.room).held === "hammer");
  const bank0 = b.money?.bank ?? 0;
  const mid = { x: (lot.x0 + lot.x1) / 2, y: (lot.z0 + lot.z1) / 2 };
  for (let guard = 0; guard < 40 && b.self?.contract; guard++) {
    const pieces = b.self.contract.pieces;
    const next = pieces.find((q) => !q.done && q.needs.every((n) => pieces.find((x) => x.id === n)?.done));
    assert.ok(next, "one ready");
    // (stood a metre in from it, towards the plot's middle)
    const d = Math.hypot(mid.x - next.x, mid.y - next.y) || 1;
    await standAt(b, next.x + ((mid.x - next.x) / d) * 1, next.y + ((mid.y - next.y) / d) * 1);
    b.room.send("builder:hammer", { piece: next.id });
    await waitFor(() => !b.self?.contract || !!b.self.contract.pieces.find((q) => q.id === next.id)?.done, 5000);
  }
  assert.equal(b.self?.contract, null, "done");
  await waitFor(() => (b.money?.bank ?? 0) > bank0);
  const r = await schemaOf(b);
  const levels = new Set(lotFloors(r.structure, lot.key).map((f) => f.index));
  assert.equal(r.structure.walls.filter((w) => levels.has(w.floor)).length, 4, "its four walls");
  assert.equal((r.structure.roofs ?? []).filter((q) => levels.has(q.floor)).length, 1, "its roof");
  assert.ok([...r.state.objects.values()].some((o) => o.kind === "door" && levels.has(Number(JSON.parse(o.props || "{}").level))));
});

test("the town's house knocked down on contract with the sledgehammer, top down; the plot free again", async () => {
  const d = await person(14804, 14802);
  await hired(d);
  d.room.send("builder:board", {});
  await waitFor(() => !!d.board?.contracts.some((c) => c.kind === "demolish" && !c.takenBy), 20_000);
  const c = d.board?.contracts.find((q) => q.kind === "demolish" && !q.takenBy);
  assert.ok(c);
  d.room.send("builder:take", { id: c.id });
  await waitFor(() => d.self?.contract?.id === c.id);
  d.room.send("builder:hold", { tool: "sledge" });
  await waitFor(() => me(d.room).held === "sledge");
  const lot = BASE_HOME_LOTS.find((l) => l.key === c.lot);
  assert.ok(lot);
  const mid = { x: (lot.x0 + lot.x1) / 2, y: (lot.z0 + lot.z1) / 2 };
  // (a wall before its roof's down: refused)
  const wall0 = d.self?.contract?.pieces.find((q) => q.kind === "wall");
  assert.ok(wall0);
  d.room.send("builder:smash", { piece: wall0.id });
  await waitFor(() => d.toasts.some((t) => /top down/.test(t)));
  for (let guard = 0; guard < 40 && d.self?.contract; guard++) {
    const pieces = d.self.contract.pieces;
    const next = pieces.find((q) => !q.done && pieces.every((x) => x.done || !x.needs.includes(q.id)));
    assert.ok(next, "one ready");
    const dd = Math.hypot(mid.x - next.x, mid.y - next.y) || 1;
    await standAt(d, next.x + ((mid.x - next.x) / dd) * 1, next.y + ((mid.y - next.y) / dd) * 1);
    // (three swings land it; a swing too soon after the last isn't one)
    const down = () => !d.self?.contract || !!d.self.contract.pieces.find((q) => q.id === next.id)?.done;
    for (let k = 0; k < 6 && !down(); k++) {
      d.room.send("builder:smash", { piece: next.id });
      await sleep(600);
    }
    await waitFor(down, 3000).catch(() => {
      throw new Error(`${next.id} stood: ${d.toasts.slice(-3).join(" | ")}`);
    });
  }
  assert.equal(d.self?.contract, null, "done");
  const r = await schemaOf(d);
  await waitFor(() => lotFloors(r.structure, lot.key).length === 0 || !r.structure.walls.some((w) => lotFloors(r.structure, lot.key).some((f) => f.index === w.floor)));
});

test("costs on (F2): a wall paid in planks from the pack, some back taken down; the sledgehammer on your own lot", async () => {
  // (a member, not an admin: admins build free)
  const m = await person(14803, 14803, "member,builder");
  const r = await schemaOf(m);
  const was = r.economy;
  r.economy = parseEconomy({ costs: { build: { on: true, materials: true, money: false } } });
  try {
    const lot = BASE_HOME_LOTS.find((l) => l.key === "pine-2");
    assert.ok(lot);
    m.room.send("lot:claim", { key: lot.key });
    await waitFor(() => lotFloors(r.structure, lot.key).length > 0);
    const level = lotFloors(r.structure, lot.key)[0].index;
    const wall = { a: [lot.x0 + 3, lot.z0 + 4], b: [lot.x0 + 9, lot.z0 + 4], front: "p", height: 3 };
    const walls = () => r.structure.walls.filter((w) => w.floor === level);
    m.room.send("struct:walls", { level, add: [wall] });
    await waitFor(() => m.toasts.some((t) => /not enough planks/.test(t)));
    assert.equal(walls().length, 0, "not built");
    r.survival?.give(me(m.room).sid, "planks", 20);
    await waitFor(() => has(m, "planks") === 20);
    m.room.send("struct:walls", { level, add: [wall] });
    await waitFor(() => walls().length === 1);
    await waitFor(() => has(m, "planks") === 14, 3000);
    // taken down in the build view: half of it back
    m.room.send("struct:walls", { level, remove: [walls()[0].id] });
    await waitFor(() => walls().length === 0);
    await waitFor(() => has(m, "planks") === 17, 3000);
    // the sledgehammer: three swings, down, its debris and some planks lying
    m.room.send("struct:walls", { level, add: [wall] });
    await waitFor(() => walls().length === 1);
    r.survival?.give(me(m.room).sid, "sledge", 1);
    await waitFor(() => has(m, "sledge") === 1);
    await standAt(m, lot.x0 + 6, lot.z0 + 5.2);
    m.room.send("builder:hold", { tool: "sledge" });
    await waitFor(() => me(m.room).held === "sledge");
    const id = walls()[0].id;
    for (let k = 0; k < 3; k++) {
      m.room.send("builder:smash", { wall: id, level });
      await sleep(600);
    }
    await waitFor(() => walls().length === 0);
    // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
    assert.ok([...m.room.state.drops.values()].some((d: any) => d.item === "planks"));
    m.room.send("lot:release", { key: lot.key });
    await waitFor(() => lotFloors(r.structure, lot.key).length === 0);
  } finally {
    r.economy = was;
  }
});
