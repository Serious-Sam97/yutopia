import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { BASE_HOME_LOTS, lotFloors, ROOM_NAME } from "@yutopia/shared";
import {
  type BoardContract,
  BUNDLE,
  type BuilderSelf,
  FOREMAN,
  FOREMAN_ID,
  hitsFor,
  PLANKS_PER_LOG,
  pileAt,
  SAW,
  type SawRun,
  type Site,
  SWING_GAP,
  SWING_MS,
  starterHouse,
  type Timber,
  TOOL_RACK,
  type TreeFall,
  YARD_STOCK_START,
} from "@yutopia/shared/builder";
import { CHUNK, heightAt, type Tree, treeCellKey, treesIn } from "@yutopia/shared/grounds";
import { count, type Inventory } from "@yutopia/shared/inventory";
import { type MoneyNote, parseEconomy } from "@yutopia/shared/jobs";
import { Client, type Room } from "colyseus.js";

// The builder (docs/plan/148-builder.md): hired by the foreman at the yard, the tools from its rack; a tree felled
// with the axe — it falls, its stump's laid for everyone, its logs lie along its line; a log carried to the saw makes
// planks; a town plot's house built piece by piece with the hammer on contract, paid; building's costs (F2, off by
// default) — a wall paid in planks from the pack, some back when it's taken down; the sledgehammer on your own lot.
// (docs/plan/154-builder-quality.md) Two on one tree fell it between them; "Timber!" and a fall that knocks down whoever's
// under it; the saw's run seen by others; a site's pile of planks (F1a) and the hammer a blow a nail (F3a) — refused
// with the pile short, cancelled put away, no faster than a swing; a two-storey town house up and down again; a posted
// job the crew takes though a builder's idle on duty, the crew on the plot.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (the saw's and the hammer's times a tenth)
process.env.YUTOPIA_BUILDER_FAST = "10";
// (a town house comes down as soon as it's up)
process.env.YUTOPIA_BUILDER_STANDS_MS = "0";
// (plan 154: the town's houses of two storeys; a posted job the crew's after a moment)
process.env.YUTOPIA_BUILDER_HOUSE = "two";
process.env.YUTOPIA_BUILDER_CREW_MS = "1";
process.env.YUTOPIA_BUILDER_ORDER_MS = "400";
// (plan 171 phase 18: the ranks' gates open — these people are all rank 1)
process.env.YUTOPIA_BUILDER_RANKS = "off";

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
  timbers: Timber[];
  saws: SawRun[];
  sites: Site[];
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
  const who: Person = {
    room,
    self: null,
    board: null,
    cuts: {},
    falls: [],
    timbers: [],
    saws: [],
    sites: [],
    money: null,
    inv: null,
    toasts: [],
  };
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
  room.onMessage("builder:timber", (m: Timber) => who.timbers.push(m));
  room.onMessage("builder:sawrun", (m: SawRun) => who.saws.push(m));
  room.onMessage("builder:sites", (m: Site[]) => {
    who.sites = m;
  });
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
/** Good trees in the woods behind the yard (not saplings), on open land, well apart. */
function woodsTrees(n = 1): Tree[] {
  const out: Tree[] = [];
  for (let cz = Math.floor(-360 / CHUNK); cz < Math.floor(-300 / CHUNK); cz++)
    for (let cx = Math.floor(280 / CHUNK); cx < Math.floor(330 / CHUNK); cx++)
      for (const t of treesIn(cx, cz)) {
        if (t.s <= 0.8 || t.kind === "bare" || out.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 14)) continue;
        out.push(t);
        if (out.length === n) return out;
      }
  throw new Error("no trees");
}
const woodsTree = () => woodsTrees(1)[0];

test("(171) a face cut, then a back cut opposite: down at the hinge, along the face — each blow's notch told", async () => {
  const a = await person(14871, 14871);
  await hired(a);
  const t = woodsTrees(3)[2];
  const cell = treeCellKey(t);
  // biome-ignore lint/suspicious/noExplicitAny: the notch as sent
  let seen: any = null;
  // biome-ignore lint/suspicious/noExplicitAny: the notch as sent
  a.room.onMessage("builder:notch", (m: any) => {
    if (m.cell === cell) seen = m;
  });
  a.room.send("builder:hold", { tool: "axe" });
  await waitFor(() => me(a.room).held === "axe");
  // the face, from the west of it (its side: π), at knee height
  await standAt(a, t.x - 1.4, t.z);
  for (let k = 0; k < 30 && (seen?.face?.k ?? 0) < 0.4; k++) {
    a.room.send("builder:chop", { cell, h: 0.6 });
    await sleep(560);
  }
  assert.ok(
    seen?.face && Math.abs(Math.cos(seen.face.side) + 1) < 0.05 && Math.abs(seen.face.h - 0.6) < 1e-6,
    "the face",
  );
  assert.equal(seen.back, null);
  assert.equal(a.falls.length, 0);
  // a blow too high for the notch glances
  a.room.send("builder:chop", { cell, h: 1.4 });
  await waitFor(() => seen.last === "glance");
  await sleep(560);
  // round to the east: the back cut
  await standAt(a, t.x + 1.4, t.z);
  for (let k = 0; k < 30 && !a.falls.length; k++) {
    a.room.send("builder:chop", { cell, h: 0.7 });
    await sleep(560);
  }
  assert.equal(a.falls[0]?.cell, cell, "it fell");
  assert.ok(seen.back && seen.k < 0.97, "at the hinge, not cut through");
  assert.ok(Math.cos(a.falls[0].yaw) < -0.95, "along the face: to the west, away from the back cut's feller");
});

test('(171) "Timber!" shows its line when called; a back cut with next to no face barber-chairs — the feller\'s hurt', async () => {
  const a = await person(14872, 14872);
  await hired(a);
  const t = woodsTrees(4)[3];
  const cell = treeCellKey(t);
  // biome-ignore lint/suspicious/noExplicitAny: the line as sent
  const lines: any[] = [];
  // biome-ignore lint/suspicious/noExplicitAny: the line as sent
  a.room.onMessage("builder:timber", (m: any) => lines.push(m));
  a.room.send("builder:hold", { tool: "axe" });
  await waitFor(() => me(a.room).held === "axe");
  // a tap for a face (next to nothing), from the west
  await standAt(a, t.x - 1.4, t.z);
  a.room.send("builder:chop", { cell, h: 0.7, draw: 50 });
  await sleep(600);
  a.room.send("builder:shout", {});
  await waitFor(() => lines.some((l) => l.cell === cell));
  // the back cut, all the way
  await standAt(a, t.x + 1.4, t.z);
  const hp = me(a.room).hp;
  for (let k = 0; k < 40 && !a.falls.length; k++) {
    a.room.send("builder:chop", { cell, h: 0.7 });
    await sleep(560);
  }
  assert.equal(a.falls[0]?.cell, cell, "it fell");
  await waitFor(() => me(a.room).hp < hp);
});

test("hired by the foreman, the rack's tools; a tree felled with the axe falls, its stump laid, its logs to the saw", async () => {
  const a = await person(14801, 14801);
  assert.ok(a.room.state.npcs?.get(FOREMAN_ID), "the foreman at the yard");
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
  // (plan 171 phase 1: cut from one side only it goes where its lean says — the line's the face and back cuts')
  await waitFor(() => a.cuts[cell] === "stump");
  // its logs, along its line, once it's lain
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const logs = (): any[] => [...a.room.state.drops.values()].filter((d: any) => d.item === "load:log");
  // (plan 171 phase 3: it lies a trunk — limbed in three swings, then a log every two)
  // biome-ignore lint/suspicious/noExplicitAny: the trunk as sent
  const seen: any[] = [];
  // biome-ignore lint/suspicious/noExplicitAny: the trunk as sent
  a.room.onMessage("builder:trunk", (m: any) => seen.push(m));
  await waitFor(() => seen.some((m) => m.cell === cell), 6000);
  assert.equal(logs().length, 0, "no logs till it's bucked");
  const tr = seen[0];
  await standAt(
    a,
    tr.x + Math.cos(tr.yaw) * 2 + Math.sin(tr.yaw) * 1.2,
    tr.z + Math.sin(tr.yaw) * 2 - Math.cos(tr.yaw) * 1.2,
  );
  for (let k = 0; k < 40 && seen[seen.length - 1].freed < tr.n; k++) {
    a.room.send("builder:buck", { cell });
    await sleep(560);
  }
  assert.equal(seen[seen.length - 1].freed, tr.n, "bucked through");
  assert.equal(logs().length, tr.n, "a log a cut");
  // (plan 171 phase 17: its stump planted with a sapling from the yard)
  await standAt(a, t.x + 1, t.z);
  a.room.send("builder:plant", { cell });
  await waitFor(() => a.toasts.some((x) => /Planted/.test(x))).catch(() => {
    throw new Error(`not planted: ${a.toasts.slice(-3).join(" | ")}`);
  });
  // (two days sooner: the fresh stump's a sapling at once)
  await waitFor(() => String(a.cuts?.[cell] ?? "").startsWith("sapling"));
  // (phase 4: a log shoved with the axe rolls across its length, away from who shoved it — from whichever side no
  // tree's in its way)
  {
    const l0 = logs()[0];
    const [x0, y0] = [l0.x, l0.y];
    const yaw = tr.yaw;
    let side = 0;
    for (const sd of [1, -1]) {
      await standAt(a, x0 + Math.sin(yaw) * 1.2 * sd, y0 - Math.cos(yaw) * 1.2 * sd);
      await sleep(600);
      a.room.send("builder:roll", { id: l0.id });
      await sleep(700);
      if (Math.hypot(l0.x - x0, l0.y - y0) > 0.4) {
        side = sd;
        break;
      }
    }
    assert.ok(side, "it rolled");
    assert.ok(((l0.x - x0) * -Math.sin(yaw) + (l0.y - y0) * Math.cos(yaw)) * side > 0.4, "away from me, across it");
  }
  const log = logs()[0];
  a.room.send("builder:hold", { tool: null });
  await waitFor(() => me(a.room).held === "");
  await standAt(a, log.x, log.y);
  a.room.send("dark:pick", { id: log.id });
  await waitFor(() => me(a.room).held === "load_log");
  await standAt(a, SAW.x, SAW.y - 0.8);
  a.room.send("builder:saw", {});
  // (plan 171 phase 5: sawn by hand — the lever held and eased, a pass at a time; a steady hand: eight a log)
  await waitFor(() => !!a.self?.mill);
  for (let k = 0; k < 60 && a.self?.mill; k++) {
    a.room.send("builder:feed", { on: (a.self?.mill?.rate ?? 0) < 0.7 });
    await sleep(120);
  }
  // (phase 6: never into a pocket — tied in a bundle on the outfeed; sold, it's the yard's stock)
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const bundles = (): any[] => [...a.room.state.drops.values()].filter((d: any) => d.item === "load:timber");
  await waitFor(() => bundles().length > 0, 6000);
  assert.equal(has(a, "planks"), 0);
  assert.equal(me(a.room).held, "");
  // biome-ignore lint/suspicious/noExplicitAny: the stock as sent
  let stock: any = null;
  // biome-ignore lint/suspicious/noExplicitAny: the stock as sent
  a.room.onMessage("builder:stock", (m: any) => (stock = m));
  const bd = bundles()[0];
  await standAt(a, bd.x, bd.y);
  a.room.send("dark:pick", { id: bd.id });
  await waitFor(() => me(a.room).held === "load_timber");
  await standAt(a, FOREMAN.x + 1, FOREMAN.y + 1);
  a.room.send("builder:sell", {});
  await waitFor(() => stock?.planks === YARD_STOCK_START.planks + BUNDLE);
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
  const r = await schemaOf(b);
  const ready = () => {
    const pieces = b.self?.contract?.pieces ?? [];
    return pieces.find((q) => !q.done && q.needs.every((n) => pieces.find((x) => x.id === n)?.done));
  };
  const nearOf = (q: { x: number; y: number }) => {
    const d = Math.hypot(mid.x - q.x, mid.y - q.y) || 1;
    return { x: q.x + ((mid.x - q.x) / d) * 1, y: q.y + ((mid.y - q.y) / d) * 1 };
  };
  // (F1a) the site's pile empty: the first nail refused
  await waitFor(() => b.sites.some((q) => q.id === c.id));
  assert.equal(b.sites.find((q) => q.id === c.id)?.pile, 0);
  const first = ready();
  assert.ok(first);
  let at = nearOf(first);
  await standAt(b, at.x, at.y);
  b.room.send("builder:hammer", { piece: first.id });
  await waitFor(() => b.toasts.some((t) => /pile's short/.test(t)));
  // planks brought to its pile
  const need = b.self?.contract?.need ?? 0;
  assert.ok(need > 0, "planks wanted");
  // (plan 171 phase 12: some ordered from the yard's stock — its truck brings them to the pile, at a fee)
  // biome-ignore lint/suspicious/noExplicitAny: the stock as sent
  let stock: any = null;
  // biome-ignore lint/suspicious/noExplicitAny: the stock as sent
  b.room.onMessage("builder:stock", (m: any) => {
    stock = m;
  });
  b.room.send("builder:order", {});
  await waitFor(() => b.toasts.some((t) => /ordered from the yard/.test(t)));
  const ordered = Math.min(need, YARD_STOCK_START.planks);
  await waitFor(() => stock?.planks === YARD_STOCK_START.planks - ordered);
  await waitFor(() => (b.self?.contract?.pile ?? 0) === ordered, 4000);
  const rest = need - ordered;
  r.survival?.give(me(b.room).sid, "planks", rest);
  await waitFor(() => has(b, "planks") === rest);
  const pile = pileAt(lot);
  await standAt(b, pile.x, pile.y);
  b.room.send("builder:deliver", {});
  await waitFor(() => has(b, "planks") === 0 && (b.self?.contract?.pile ?? 0) === need);
  await waitFor(() => b.sites.find((q) => q.id === c.id)?.pile === need);
  // (plan 171 phase 15: another builder joins the site at its plot — it's theirs too; they leave, it's mine still)
  {
    const j = await person(14873, 14802);
    await hired(j);
    await standAt(j, (lot.x0 + lot.x1) / 2, lot.z1 + 1);
    j.room.send("builder:take", { id: c.id });
    await waitFor(() => j.self?.contract?.id === c.id);
    assert.ok(j.toasts.some((t) => /Joined/.test(t)));
    j.room.send("builder:drop", {});
    await waitFor(() => j.self?.contract === null);
    assert.equal(b.self?.contract?.id, c.id);
  }
  // (F3a) a blow a nail: at a swing's pace at most; the hammering cancelled when the hammer's put away
  process.env.YUTOPIA_BUILDER_FAST = "1";
  await standAt(b, at.x, at.y);
  const arm0 = me(b.room).arm as number;
  b.room.send("builder:hammer", { piece: first.id });
  b.room.send("builder:hammer", { piece: first.id });
  await waitFor(() => b.self?.hammer?.piece === first.id);
  assert.equal(b.self?.hammer?.nails, 1, "one nail, the second blow too soon");
  assert.ok((b.self?.hammer?.of ?? 0) > 1);
  await sleep(200);
  assert.equal((me(b.room).arm - arm0 + 256) % 256, 1, "one swing seen");
  // (plan 171 phases 7–9: the piece's stage named; a rushed blow bends the nail — none in, the foreman's to count)
  assert.equal(typeof b.self?.hammer?.stage, "number");
  assert.ok((b.self?.hammer?.stages ?? 0) >= 1 && !!b.self?.hammer?.what?.[0]);
  await sleep(SWING_GAP - 140);
  b.room.send("builder:hammer", { piece: first.id });
  await waitFor(() => b.self?.hammer?.last === "rushed");
  assert.equal(b.self?.hammer?.nails, 1);
  assert.equal(b.self?.hammer?.bent, 1);
  b.room.send("builder:hold", { tool: null });
  await waitFor(() => b.self?.hammer === null, 3000);
  process.env.YUTOPIA_BUILDER_FAST = "10";
  b.room.send("builder:hold", { tool: "hammer" });
  await waitFor(() => me(b.room).held === "hammer");
  for (let guard = 0; guard < 60 && b.self?.contract; guard++) {
    const next = ready();
    assert.ok(next, "one ready");
    // (stood a metre in from it, towards the plot's middle)
    at = nearOf(next);
    await standAt(b, at.x, at.y);
    const up = () => !b.self?.contract || !!b.self.contract.pieces.find((q) => q.id === next.id)?.done;
    for (let k = 0; k < 8 && !up(); k++) {
      b.room.send("builder:hammer", { piece: next.id });
      // (plan 171 phase 9: on the beat — a hair past a swing; sooner is rushed and bends the nail)
      await sleep(SWING_MS + 30);
    }
    await waitFor(up, 3000).catch(() => {
      throw new Error(`${next.id} not up: ${b.toasts.slice(-3).join(" | ")}`);
    });
  }
  assert.equal(b.self?.contract, null, "done");
  await waitFor(() => (b.money?.bank ?? 0) > bank0);
  // (phase 11: graded by the foreman — said)
  assert.ok(
    b.toasts.some((t) => /inspection: grade [A-D]/.test(t)),
    "the grade said",
  );
  const levels = new Set(lotFloors(r.structure, lot.key).map((f) => f.index));
  const walled = new Set(r.structure.walls.filter((w) => levels.has(w.floor)).map((w) => w.floor));
  assert.equal(walled.size, 2, "walls on two storeys");
  assert.ok(r.structure.walls.filter((w) => levels.has(w.floor) && !w.id.startsWith("rail")).length >= 8, "its walls");
  assert.ok(
    (r.structure.roofs ?? []).some((q) => levels.has(q.floor)),
    "its roof",
  );
  assert.ok(
    [...r.state.objects.values()].some(
      (o) => o.kind === "door" && levels.has(Number(JSON.parse(o.props || "{}").level)),
    ),
  );
  // (its furniture, and its owner moved in)
  assert.ok(
    [...r.state.objects.values()].filter((o) => levels.has(Number(JSON.parse(o.props || "{}").level))).length > 8,
  );
  await waitFor(() => !!b.room.state.npcs?.get(`builder:home:${lot.key}`));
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
  for (let guard = 0; guard < 90 && d.self?.contract?.pieces.some((q) => !q.done); guard++) {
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
  // (plan 171 phase 13: down, but not done — its rubble shovelled off the plot first; what's salvaged to the yard)
  await waitFor(() => (d.self?.contract?.rubble ?? 0) > 0 && d.self?.contract?.done === d.self?.contract?.of);
  await standAt(d, (lot.x0 + lot.x1) / 2, lot.z1 + 1);
  for (let k = 0; k < 30 && d.self?.contract; k++) {
    d.room.send("builder:clear", {});
    await sleep(760);
  }
  await waitFor(() => d.toasts.some((t) => /Salvaged for the yard/.test(t)));
  assert.equal(d.self?.contract, null, "done");
  const r = await schemaOf(d);
  await waitFor(
    () =>
      lotFloors(r.structure, lot.key).length === 0 ||
      !r.structure.walls.some((w) => lotFloors(r.structure, lot.key).some((f) => f.index === w.floor)),
  );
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

test("two on one tree fell it between them; Timber!, and the fall knocks down whoever's under it; the saw seen by others", async () => {
  const a = await person(14806, 14806);
  const b = await person(14807, 14806);
  await hired(a);
  await hired(b);
  const r = await schemaOf(a);
  const [, t1, t2] = woodsTrees(3);
  // two at one tree: each swing the tree's
  const c1 = treeCellKey(t1);
  const of = hitsFor(t1, 1);
  await standAt(a, t1.x - 1.4, t1.z);
  await standAt(b, t1.x, t1.z - 1.4);
  a.room.send("builder:hold", { tool: "axe" });
  b.room.send("builder:hold", { tool: "axe" });
  await waitFor(() => me(a.room).held === "axe" && me(b.room).held === "axe");
  let swings = 0;
  for (let k = 0; k < 40 && !a.falls.some((f) => f.cell === c1); k++) {
    (k % 2 ? b : a).room.send("builder:chop", { cell: c1 });
    if (!(k % 2)) swings++;
    await sleep(300);
  }
  assert.ok(
    a.falls.some((f) => f.cell === c1),
    "it fell",
  );
  assert.ok(swings < of, `fewer than ${of} of a's own`);
  assert.ok(a.timbers.some((q) => q.cell === c1) && b.toasts.includes("Timber!"), "Timber! called");
  // one under the next: knocked down
  const c2 = treeCellKey(t2);
  b.room.send("builder:hold", { tool: null });
  await standAt(a, t2.x - 1.4, t2.z);
  for (let k = 0; k < 40 && !a.timbers.some((q) => q.cell === c2); k++) {
    a.room.send("builder:chop", { cell: c2 });
    await sleep(SWING_GAP + 40);
  }
  const tm = a.timbers.find((q) => q.cell === c2);
  assert.ok(tm, "Timber!");
  const along = Math.min(3, tm.len - 0.6);
  await standAt(b, t2.x + Math.cos(tm.yaw) * along, t2.z + Math.sin(tm.yaw) * along);
  const bs = r.state.players.get(b.room.sessionId);
  assert.ok(bs);
  for (let k = 0; k < 6 && !a.falls.some((f) => f.cell === c2); k++) {
    a.room.send("builder:chop", { cell: c2 });
    await sleep(SWING_GAP + 40);
  }
  assert.equal(a.falls.find((f) => f.cell === c2)?.yaw, tm.yaw, "it fell the way called");
  await waitFor(() => bs.fellAt > 0, 4000);
  await waitFor(() => b.toasts.some((q) => /falling tree hit you/.test(q)));
  // the saw's run: everyone's
  r.transport?.lay("log", 1, SAW.x, SAW.y - 1);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const log = (): any =>
    [...a.room.state.drops.values()].find(
      (d: any) => d.item === "load:log" && Math.hypot(d.x - SAW.x, d.y - SAW.y + 1) < 0.5,
    );
  await waitFor(() => !!log());
  a.room.send("builder:hold", { tool: null });
  await waitFor(() => me(a.room).held === "");
  await standAt(a, SAW.x, SAW.y - 0.8);
  a.room.send("dark:pick", { id: log().id });
  await waitFor(() => me(a.room).held === "load_log");
  a.room.send("builder:saw", {});
  // (plan 171 phase 5: the motor started, the lever held — the pass is the run everyone sees)
  await waitFor(() => !!a.self?.mill);
  a.room.send("builder:feed", { on: true });
  await waitFor(() => b.saws.length > 0 && a.saws.length > 0);
  a.room.send("builder:feed", { on: false });
  assert.equal(b.saws[0].logs, 1);
  assert.ok(b.saws[0].until > b.saws[0].from);
});

test("a posted job the crew takes, though a builder's idle on duty; the crew on the plot", async () => {
  const o = await person(14808, 14808);
  const idle = await person(14809, 14808);
  await hired(idle);
  const r = await schemaOf(o);
  const lot = BASE_HOME_LOTS.find((l) => l.key === "pine-3");
  assert.ok(lot);
  o.room.send("lot:claim", { key: lot.key });
  await waitFor(() => lotFloors(r.structure, lot.key).length > 0);
  o.room.send("mod:pay", { userId: 14808, amount: 1000, to: "bank" });
  await waitFor(() => (o.money?.bank ?? 0) >= 1000);
  o.room.send("builder:post", { lot: lot.key, data: starterHouse("crew", lot.x1 - lot.x0, lot.z1 - lot.z0), pay: 200 });
  await waitFor(() => o.toasts.some((t) => /^Posted/.test(t)), 5000).catch(() => {
    throw new Error(`not posted: ${o.toasts.slice(-3).join(" | ")}`);
  });
  await waitFor(() => o.sites.some((q) => q.lot === lot.key && q.crew), 20_000);
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const crew = () =>
    [...(o.room.state.npcs?.values() ?? [])].filter((n: any) => String(n.id).startsWith("builder:crew:"));
  await waitFor(() => crew().length === 2);
  assert.ok(crew().every((n) => n.held === "hammer" && n.act === "hammer"));
  o.room.send("lot:release", { key: lot.key });
  await waitFor(() => crew().length === 0, 20_000);
});
