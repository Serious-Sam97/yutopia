import {
  ANIM,
  entry,
  type HomeLotDef,
  isOpening,
  lotFloors,
  lotGround,
  lotRole,
  roomKey,
  type WorldObjectDef,
} from "@yutopia/shared";
import { type BlueprintData, BLUEPRINT_MAX_BYTES, blueprintBuild, blueprintWhy } from "@yutopia/shared/blueprints";
import {
  type Bill,
  type BoardContract,
  type BuilderSelf,
  billTotal,
  type Contract,
  CONTRACT_RANK,
  CREW_AFTER,
  CREW_EVERY,
  contractPay,
  cutStage,
  type Debris,
  demolishPieces,
  editBill,
  FALL_HURT,
  FALL_MS,
  FOR_NAMES,
  FOREMAN,
  FOREMAN_ID,
  fallYaw,
  HAMMER_REACH,
  HARDWARE,
  HARDWARE_SELLS,
  hammerMs,
  hitsFor,
  IDLE_MS,
  isTool,
  LIE_MS,
  logSpots,
  logsOf,
  MATERIALS,
  NO_BILL,
  PLANKS_PER_LOG,
  type PieceWork,
  payFor,
  pieceReady,
  planPieces,
  refundFor,
  SAPLING_MAX,
  SAW,
  SAW_MS,
  SMASH_BACK,
  SMASH_HITS,
  SMASH_REACH,
  STANDS_MS,
  SWING_MS,
  starterHouse,
  TOOL_RACK,
  TOOL_REACH,
  TOOLS,
  type TreeFall,
  thingBill,
  treeSize,
  wallBill,
  wallMaterial,
  XP,
} from "@yutopia/shared/builder";
import { HOME_LOTS, heightAt, type Tree, type TreeCut, treeAtCell } from "@yutopia/shared/grounds";
import { count, type StackId, takeStack } from "@yutopia/shared/inventory";
import { rankOf } from "@yutopia/shared/jobs";
import { faceByte } from "@yutopia/shared/move";
import {
  applyOps,
  NEW_ROOM,
  onOf,
  placeOnWall,
  roomsAfterWalls,
  type Structure,
  type StructOp,
  type Wall,
} from "@yutopia/shared/structure";
import { api } from "../api.ts";
import { config } from "../config.ts";
import { landCuts } from "../land.ts";
import { Npc, type Player } from "../schema.ts";
import { fromSchema, toSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// The builder's work (docs/plan/148-builder.md; shared builder.ts the rules): the trees felled and their stumps'
// regrowth (F1a, F6a — the cut set, saved, laid on the Grounds here and on every client), logs to the saw, the tools
// from the yard's rack, bricks and glass at Hardware, building's costs when the Economy has them on (F2 — mapedit's,
// homes', the room's hooks call `chargeEdit`/`chargeThing`), the sledgehammer (F5a) and the contracts: the town's
// plots (F3a: a house up, later down again) and players' posted jobs (the NPC crew when nobody's on duty).

export interface BuilderHooks {
  /** (F2) an edit's bill paid (materials or §, the Economy's) and what it took down given back in part; why not */
  chargeEdit(p: Player, before: Structure, after: Structure, things?: readonly WorldObjectDef[]): string | null;
  /** (F2) a door or window put in (`put`) paid, or taken out given back in part; why not */
  chargeThing(p: Player, kind: string, put: boolean): string | null;
}

/** (tests: YUTOPIA_BUILDER_DAYS speeds the stumps' days by that) */
const dayScale = () => Number(process.env.YUTOPIA_BUILDER_DAYS) || 1;
/** (tests: YUTOPIA_BUILDER_FAST divides the saw's and the hammer's times) */
const fast = () => Number(process.env.YUTOPIA_BUILDER_FAST) || 1;
/** (tests: YUTOPIA_BUILDER_STANDS_MS — how long a town house stands before it's to come down) */
const standsMs = () => {
  const v = Number(process.env.YUTOPIA_BUILDER_STANDS_MS);
  return Number.isFinite(v) && process.env.YUTOPIA_BUILDER_STANDS_MS ? v : STANDS_MS;
};
const SAVE_AFTER = 8000;
const CUTS_EVERY = 30_000;
const BOARD_EVERY = 15_000;
const TOWN: { uid: number; name: string } = { uid: 0, name: "Yutopia" };
const SMASH_FORGET = 20_000;

interface Fall {
  cell: string;
  tree: Tree;
  yaw: number;
  at: number;
  by: number;
  hurt: boolean;
}
interface Self {
  chop: { cell: string; hits: number; of: number } | null;
  chopAt: number;
  sawUntil: number;
  sawN: number;
  hammer: { piece: string; until: number; contract: string } | null;
  swingAt: number;
  sent: string;
}
interface Saved {
  v: 1;
  cuts: Record<string, number>;
  contracts: Contract[];
  plots: Record<string, number>;
  seq: number;
}

registerFeature((room: WorldRoom) => {
  const cuts = new Map<string, number>(); // cell → when felled
  const contracts = new Map<string, Contract>();
  const plots = new Map<string, number>(); // a town plot's house built at (ms)
  const falls: Fall[] = [];
  const selves = new Map<number, Self>();
  const smashes = new Map<string, { hits: number; at: number }>();
  const watching = new Set<string>();
  let seq = 0;
  let saveAt = 0;
  let cutsAt = 0;
  let boardAt = 0;
  let boardDirty = true;
  let costsSent = "";
  // (null till first laid: a room's own set laid over whatever the process's Grounds had — a sandbox's in tests)
  let laid: Record<string, TreeCut> | null = null;

  const players = () => [...room.state.players.values()].filter((q) => !q.bot);
  const playerOf = (uid: number) => players().find((q) => q.uid === uid);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  const say = (p: Player, text: string, tone?: "warn") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", tone ? { text, tone } : { text });
  };
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot && p.hp > 0 && !p.downAt ? p : null;
  };
  const selfOf = (uid: number): Self => {
    let s = selves.get(uid);
    if (!s) {
      s = { chop: null, chopAt: 0, sawUntil: 0, sawN: 0, hammer: null, swingAt: 0, sent: "" };
      selves.set(uid, s);
    }
    return s;
  };
  /** A swing seen by everyone: `arm` moves on (the client takes a change, a tool in the hand, as one blow). */
  const swung = (p: Player) => {
    p.arm = (p.arm + 1) & 255;
  };
  const rankNow = (p: Player) => rankOf(room.jobs?.of(p.uid).find((j) => j.job === "builder")?.xp ?? 0);
  const isBuilder = (p: Player) => !!room.jobs?.of(p.uid).some((j) => j.job === "builder" && j.hired);
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "builder");
  const near = (p: Player, x: number, y: number, r: number) => p.level === 0 && Math.hypot(p.x - x, p.y - y) <= r;
  const lotBy = (key: string): HomeLotDef | null => HOME_LOTS.find((l) => l.key === key) ?? null;
  const objects = (): WorldObjectDef[] => [...room.state.objects.values()].map(fromSchema);
  const dirty = () => {
    if (!saveAt) saveAt = Date.now() + SAVE_AFTER;
  };

  // ── the record ──
  {
    const r = (room.savedBuilder ?? {}) as Partial<Saved>;
    for (const [k, at] of Object.entries(r.cuts ?? {})) if (Number.isFinite(at)) cuts.set(k, Number(at));
    for (const c of Array.isArray(r.contracts) ? r.contracts : [])
      if (c && typeof c.id === "string" && Array.isArray(c.pieces)) contracts.set(c.id, { ...c, by: 0, takenAt: 0 });
    for (const [k, at] of Object.entries(r.plots ?? {})) if (Number.isFinite(at)) plots.set(k, Number(at));
    seq = Number(r.seq) || 0;
  }
  const save = () => {
    saveAt = 0;
    const rec: Saved = {
      v: 1,
      cuts: Object.fromEntries(cuts),
      contracts: [...contracts.values()].map((c) => ({ ...c, by: 0, takenAt: 0, crew: false })),
      plots: Object.fromEntries(plots),
      seq,
    };
    if (!config.offline) void api.putBuilder(rec).catch((e) => console.warn("[builder] save:", (e as Error).message));
  };

  // ── the cut set: laid here (the Grounds, the physics' trunks) and on everyone's ──
  const stages = (now: number): Record<string, TreeCut> => {
    const out: Record<string, TreeCut> = {};
    for (const [k, at] of cuts) {
      const st = cutStage(at, now, dayScale());
      if (st) out[k] = st;
      else cuts.delete(k);
    }
    return out;
  };
  const layCuts = (now: number) => {
    const next = stages(now);
    if (laid && JSON.stringify(next) === JSON.stringify(laid)) return;
    laid = next;
    landCuts(next);
    room.broadcastMsg("builder:cuts", next);
    dirty();
  };
  layCuts(Date.now());

  // ── what each one's told ──
  const boardOf = (c: Contract): BoardContract => {
    const lot = lotBy(c.lot);
    const by = c.by ? playerOf(c.by) : undefined;
    return {
      id: c.id,
      kind: c.kind,
      lot: c.lot,
      lotName: lot ? `${lot.name}, ${lot.area ?? "town"}` : c.lot,
      title: c.title,
      forName: c.for.name,
      pay: c.kind === "post" ? (c.escrow ?? c.pay) : Math.round(c.pay * room.economy.pay.builder),
      xp: c.xp,
      done: c.pieces.filter((q) => q.done).length,
      of: c.pieces.length,
      mine: false,
      takenBy: c.by ? (by?.name.split(" ")[0] ?? "someone") : "",
      crew: !!c.crew,
      x: lot ? (lot.x0 + lot.x1) / 2 : 0,
      y: lot ? (lot.z0 + lot.z1) / 2 : 0,
    };
  };
  const mineOf = (uid: number) => [...contracts.values()].find((c) => c.by === uid) ?? null;
  const sendSelf = (p: Player, force = false) => {
    const s = selfOf(p.uid);
    const c = mineOf(p.uid);
    const self: BuilderSelf = {
      contract: c ? { ...boardOf(c), mine: true, pieces: c.pieces } : null,
      chop: s.chop,
      sawUntil: s.sawUntil,
      hammer: s.hammer ? { piece: s.hammer.piece, until: s.hammer.until } : null,
    };
    const j = JSON.stringify(self);
    if (!force && j === s.sent) return;
    s.sent = j;
    const cl = clientOf(p);
    if (cl) room.send(cl, "builder", self);
  };
  const sendBoard = (p: Player) => {
    const cl = clientOf(p);
    if (!cl) return;
    const rank = rankNow(p);
    room.send(cl, "builder:board", {
      rank,
      contracts: [...contracts.values()]
        .filter((c) => c.by === p.uid || rank >= CONTRACT_RANK[c.kind] || ("uid" in c.for && c.for.uid === p.uid))
        .map((c) => ({ ...boardOf(c), mine: c.by === p.uid })),
    });
  };
  const costsOf = () =>
    JSON.stringify({ build: room.economy.costs.build, shops: room.economy.costs.shops.on });
  const sendCosts = (cl: WorldClient) => room.send(cl, "builder:costs", JSON.parse(costsOf()));

  // ── the foreman (the job's desk is his spot: jobs.ts) ──
  {
    const npc = new Npc();
    npc.id = FOREMAN_ID;
    npc.kind = "folk";
    Object.assign(npc, { x: FOREMAN.x, y: FOREMAN.y, z: heightAt(FOREMAN.x, FOREMAN.y), level: 0, a: ANIM.idle });
    npc.yaw = faceByte(Math.cos(FOREMAN.a), Math.sin(FOREMAN.a));
    npc.name = FOREMAN.name;
    npc.role = "The foreman\x1fO mestre de obras";
    npc.look = JSON.stringify({
      gender: "masculine",
      skin: "#c79a74",
      hair: "short",
      hairColor: "#3b2a1e",
      top: "flannel",
      topColor: "#8a3b2a",
      outer: "vest",
      outerColor: "#e0a21c",
      bottom: "jeans",
      bottomColor: "#2f3e57",
      shoes: "boots",
      hat: "hardhat",
      hatColor: "#f2c230",
    });
    npc.mood = "";
    room.state.npcs.set(FOREMAN_ID, npc);
  }

  // ── the pack ──
  const invOf = (p: Player) => room.survival?.inventory(p.sid) ?? null;
  const haveOf = (p: Player): Bill => {
    const inv = invOf(p);
    return inv
      ? { planks: count(inv, "planks"), bricks: count(inv, "bricks"), glass: count(inv, "glass") }
      : { ...NO_BILL };
  };
  /** Into the pack (what won't fit: at their feet). */
  const give = (p: Player, id: StackId, n: number) => {
    if (n <= 0) return;
    const got = room.survival?.gift(p.sid, [{ id, n }]) ?? [];
    const fitted = got.find((q) => q.id === id)?.n ?? 0;
    if (fitted < n) room.survival?.drop(id, n - fitted, p.x, p.y, p.level, 0, p.uid);
  };

  // ── building's costs (F2) ──
  const pay = (p: Player, add: Bill): string | null => {
    const c = room.economy.costs.build;
    if (!c.on || p.admin || billTotal(add) <= 0) return null;
    const w = room.money?.wallet(p.uid);
    const r = payFor(c, add, haveOf(p), (w?.cash ?? 0) + (w?.bank ?? 0), isBuilder(p));
    if (typeof r === "string") return r;
    const inv = invOf(p);
    if (inv && billTotal(r.take) > 0) {
      for (const m of MATERIALS) if (r.take[m] > 0) takeStack(inv, m, r.take[m]);
      room.survival?.changed(p.sid);
    }
    if (r.money > 0) void room.money?.charge(p.uid, r.money, "build");
    return null;
  };
  const refund = (p: Player, back: Bill) => {
    const c = room.economy.costs.build;
    if (!c.on || p.admin || billTotal(back) <= 0) return;
    const r = refundFor(c, back, isBuilder(p));
    for (const m of MATERIALS) give(p, m, r.give[m]);
    if (r.money > 0) void room.money?.change(p.uid, 0, r.money, "build:back");
  };
  const hooks: BuilderHooks = {
    chargeEdit(p, before, after, things) {
      const { add, back } = editBill(before, after);
      for (const t of things ?? []) {
        const b = isOpening(t.kind) ? thingBill(t.kind) : null;
        if (b) for (const m of MATERIALS) add[m] += b[m];
      }
      const no = pay(p, add);
      if (no) return no;
      refund(p, back);
      return null;
    },
    chargeThing(p, kind, put) {
      const b = thingBill(kind);
      if (!b) return null;
      if (put) return pay(p, b);
      refund(p, b);
      return null;
    },
  };
  room.builder = hooks;

  // ── tools in the hand (phase 1) ──
  room.on("builder:hold", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const t: unknown = m?.tool;
    if (t === null || t === undefined || t === "") {
      if (isTool(p.held)) {
        p.held = "";
        p.heldAt = 0;
      }
      return;
    }
    if (!isTool(t)) return;
    if (p.busy.startsWith("drive:") || p.busy.startsWith("ride:")) return;
    if (p.gun) return say(p, "Put the gun away first.", "warn");
    const inv = invOf(p);
    if (!inv || count(inv, t) < 1) return say(p, `You haven't a ${t === "sledge" ? "sledgehammer" : t}.`, "warn");
    // (a load in the hands is put down first)
    if (room.transport?.hands(p)) return say(p, "Put the load down first.", "warn");
    p.held = t;
    p.heldAt = Date.now();
  });
  room.on("builder:tools", (client) => {
    const p = ready(client);
    if (!p) return;
    if (!near(p, TOOL_RACK.x, TOOL_RACK.y, TOOL_RACK.r + 0.6)) return;
    if (!onDuty(p)) return say(p, "Go on duty with the foreman first.", "warn");
    const inv = invOf(p);
    if (!inv) return;
    const lack = TOOLS.filter((t) => count(inv, t) < 1);
    if (!lack.length) return say(p, "You've all the tools.");
    for (const t of lack) give(p, t, 1);
    say(p, `Took the ${lack.map((t) => (t === "sledge" ? "sledgehammer" : t)).join(", ")}.`);
  });
  room.on("builder:buy", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const what = m?.what === "glass" ? "glass" : m?.what === "bricks" ? "bricks" : null;
    if (!what || !near(p, HARDWARE.x, HARDWARE.y, HARDWARE.r + 0.6)) return;
    const n = HARDWARE_SELLS[what];
    if (room.economy.costs.shops.on && !p.admin) {
      const price = n * room.economy.costs.build.prices[what];
      const w = room.money?.wallet(p.uid);
      if (!w || w.cash + w.bank < price) return say(p, `Not enough money (§${price}).`, "warn");
      void room.money?.charge(p.uid, price, `shop:${what}`);
    }
    give(p, what, n);
    say(p, `${n} ${what}.`);
  });

  // ── chopping (phase 2) ──
  room.on("builder:chop", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "axe" || p.level !== 0) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_MS * 0.8) return;
    const cell = String(m?.cell ?? "");
    if (falls.some((f) => f.cell === cell)) return;
    const t = treeAtCell(cell);
    if (!t) return;
    const { r } = treeSize(t);
    if (Math.hypot(p.x - t.x, p.y - t.z) > TOOL_REACH + r + 0.4) return;
    s.swingAt = now;
    swung(p);
    const rank = isBuilder(p) ? rankNow(p) : 0;
    const of = t.s <= SAPLING_MAX ? 2 : hitsFor(t, rank);
    const hits = s.chop?.cell === cell ? s.chop.hits + 1 : 1;
    s.chop = { cell, hits, of };
    s.chopAt = now;
    if (hits >= of) {
      s.chop = null;
      fell(p, cell, t, now);
    }
    sendSelf(p);
  });
  const fell = (p: Player, cell: string, t: Tree, now: number) => {
    const yaw = fallYaw(t, p.x, p.y, (Math.random() - 0.5) * 0.5);
    cuts.set(cell, now);
    layCuts(now);
    if (t.s > SAPLING_MAX) {
      const f: TreeFall = { cell, x: t.x, z: t.z, y: t.y, kind: t.kind, s: t.s, ry: t.ry, yaw, at: now };
      room.broadcastMsg("builder:fall", f);
      falls.push({ cell, tree: t, yaw, at: now, by: p.uid, hurt: false });
    }
    if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.fell);
  };
  /** A fall's line at the moment it lands: whoever's under it is hit; then, lying, it's limbed into logs. */
  const fallsTick = (now: number) => {
    for (let i = falls.length - 1; i >= 0; i--) {
      const f = falls[i];
      if (!f.hurt && now - f.at >= FALL_MS * 0.75) {
        f.hurt = true;
        for (const q of room.state.players.values()) {
          if (q.level !== 0 || q.hp <= 0) continue;
          const { h } = treeSize(f.tree);
          if (Math.hypot(q.x - f.tree.x, q.y - f.tree.z) > h + 2) continue;
          if (!underFallAt(f, q.x, q.y)) continue;
          room.survival?.hurt(q.sid, FALL_HURT);
          const c = clientOf(q);
          if (c) room.send(c, "toast", { text: "A falling tree hit you!", tone: "warn" });
        }
      }
      if (now - f.at >= FALL_MS + LIE_MS) {
        falls.splice(i, 1);
        const n = logsOf(f.tree);
        for (const at of logSpots(f.tree, f.yaw, n)) room.transport?.lay("log", 1, at.x, at.z);
      }
    }
  };
  const underFallAt = (f: Fall, x: number, y: number) => {
    const { h } = treeSize(f.tree);
    const dx = x - f.tree.x;
    const dz = y - f.tree.z;
    const along = dx * Math.cos(f.yaw) + dz * Math.sin(f.yaw);
    const across = Math.abs(-dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw));
    return along > 0.3 && along <= h && across <= 1.3;
  };

  // ── the saw (phase 3) ──
  const planksFor = (p: Player, logs: number, now: number) => {
    const s = selfOf(p.uid);
    s.sawUntil = now + (SAW_MS * Math.min(3, Math.max(1, logs))) / fast();
    s.sawN += logs * PLANKS_PER_LOG;
    sendSelf(p);
  };
  room.on("builder:saw", (client) => {
    const p = ready(client);
    if (!p) return;
    const now = Date.now();
    if (selfOf(p.uid).sawUntil > now) return;
    if (!near(p, SAW.x, SAW.y, SAW.r + 0.6)) return;
    const h = room.transport?.hands(p);
    if (h?.cargo !== "log") return say(p, "Bring a log to the saw.", "warn");
    room.transport?.takeHands(p);
    planksFor(p, h.n, now);
  });
  room.on("builder:millload", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot) return;
    const now = Date.now();
    if (selfOf(p.uid).sawUntil > now) return;
    const car = room.transport?.car(String(m?.car ?? ""));
    if (!car) return;
    if (!car.stopped) return say(p, "Stop first.", "warn");
    if (Math.hypot(car.back.x - SAW.x, car.back.z - SAW.y) > 7) return say(p, "Back it up to the saw.", "warn");
    const n = room.transport?.takeAboard(car.key, "log") ?? 0;
    if (n <= 0) return say(p, "No logs in it.", "warn");
    planksFor(p, n, now);
    say(p, `${n} log${n === 1 ? "" : "s"} through the saw.`);
  });
  const sawTick = (now: number) => {
    for (const [uid, s] of selves) {
      if (!s.sawN || s.sawUntil > now) continue;
      const p = playerOf(uid);
      if (p) {
        give(p, "planks", s.sawN);
        say(p, `${s.sawN} planks.`);
        if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.saw * Math.ceil(s.sawN / PLANKS_PER_LOG));
      }
      s.sawN = 0;
      s.sawUntil = 0;
      if (p) sendSelf(p);
    }
  };
  if (room.transport)
    room.transport.onAboard = (cargo, byCar) => {
      if (cargo === "log") room.broadcastMsg("builder:aboard", byCar);
    };

  // ── putting a piece up, taking one down ──
  const newKeys = () => {
    const used = new Set(room.structure.rooms.map((r) => r.key));
    const base = roomKey(NEW_ROOM);
    return () => {
      let key = base;
      for (let i = 2; used.has(key); i++) key = `${base}-${i}`;
      used.add(key);
      return key;
    };
  };
  const putThing = (o: WorldObjectDef) => {
    if (!entry(o.kind).buildable) return;
    let def = o;
    const on = isOpening(o.kind) && o.props?.free === true ? onOf(o) : null;
    if (on) {
      const w = room.structure.walls.find((q) => q.id === on.wall);
      if (!w) return;
      def = { ...o, ...placeOnWall(w, on.at, o) };
    }
    room.state.objects.set(def.id, toSchema(def));
    if (!config.offline) void api.putObject(def).catch(() => {});
  };
  const dropThing = (id: string) => {
    room.state.objects.delete(id);
    room.state.holds.delete(id);
    if (!config.offline) void api.deleteObject(id).catch(() => {});
  };
  /** A wall op with the rooms its walls close (or open) round found again (as mapedit's). */
  const withRooms = (op: StructOp & { op: "walls" }, level: number): StructOp[] => {
    const walled = applyOps(room.structure, [op]);
    const rooms = roomsAfterWalls(room.structure, walled, level, newKeys());
    return rooms ? [op, rooms.op] : [op];
  };
  const buildPiece = (work: PieceWork | undefined) => {
    if (!work) return;
    for (const o of work.ops) {
      if (o.op === "walls") {
        // (one wall: a wall of that id there already — a restart's retry — skipped)
        const add = o.add.filter((w) => !room.structure.walls.some((q) => q.id === w.id));
        if (!add.length) continue;
        room.applyStruct(withRooms({ op: "walls", remove: [], add }, add[0].floor));
      } else room.applyStruct([o]);
    }
    for (const t of work.things) if (!room.state.objects.has(t.id)) putThing(t);
    room.rescue();
    room.rebuildGrid();
  };
  const removeWall = (w: Wall) => {
    if (!room.structure.walls.some((q) => q.id === w.id)) return;
    room.applyStruct(withRooms({ op: "walls", remove: [w.id], add: [] }, w.floor));
    for (const o of objects()) {
      const on = isOpening(o.kind) ? onOf(o) : null;
      if (on?.wall === w.id) dropThing(o.id);
    }
  };
  const debris = (list: Debris[]) => {
    if (list.length) room.broadcastMsg("builder:debris", list);
  };
  const wallDebris = (w: Wall): Debris => ({
    x: (w.a[0] + w.b[0]) / 2,
    y: (w.a[1] + w.b[1]) / 2,
    z: w.base + w.height / 2,
    w: Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]),
    h: w.height,
    yaw: Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    mat: wallMaterial(w),
  });
  /** Knock a demolition's piece down: what it is goes, its debris, some planks back where it stood. */
  const knockPiece = (c: Contract, pieceId: string, p: Player | null): void => {
    const piece = c.pieces.find((q) => q.id === pieceId);
    if (!piece) return;
    const lot = lotBy(c.lot);
    const floors = lot ? lotFloors(room.structure, lot.key) : [];
    const levels = new Set(floors.map((f) => f.index));
    const [kind, ref] = [piece.kind, pieceId.slice(pieceId.indexOf(":") + 1)];
    const bits: Debris[] = [];
    if (kind === "wall") {
      const w = room.structure.walls.find((q) => q.id === ref);
      if (w) {
        bits.push(wallDebris(w));
        removeWall(w);
      }
    } else if (kind === "roof") {
      const f = Number(ref);
      const rs = (room.structure.roofs ?? []).filter((r) => r.floor === f);
      if (rs.length) {
        room.applyStruct([{ op: "roofs", floor: f, roofs: [] }]);
        bits.push({ x: piece.x, y: piece.y, z: piece.z, w: 4, h: 1, yaw: 0, mat: "planks" });
      }
    } else if (kind === "floor") {
      const f = Number(ref);
      room.applyStruct([
        { op: "slabs", floor: f, slabs: room.structure.slabs.filter((q) => q.floor === f && q.top === "g") },
        { op: "layer", name: "tiles", floor: f, data: null },
      ]);
    } else if (kind === "opening") {
      if (room.state.objects.has(ref)) dropThing(ref);
      bits.push({ x: piece.x, y: piece.y, z: piece.z, w: 1, h: 1.2, yaw: 0, mat: "glass" });
    } else if (kind === "furnish") {
      for (const o of objects()) if (levels.has(Number(o.props?.level)) && !isOpening(o.kind)) dropThing(o.id);
    }
    piece.done = true;
    const back = Math.floor(piece.bill.planks * SMASH_BACK);
    if (back > 0) room.survival?.drop("planks", back, piece.x, piece.y, 0, 0, p?.uid ?? 0);
    debris(bits);
    room.rescue();
    room.rebuildGrid();
  };

  // ── contracts (phase 7) ──
  const contractId = () => `bc${Date.now().toString(36)}${(seq++).toString(36)}`;
  const pieceIds = () => {
    let n = 0;
    const stamp = Date.now().toString(36);
    return (k: string) => `${k[0]}c${stamp}${(n++).toString(36)}${(seq++ % 1296).toString(36)}`;
  };
  /** A build's pieces from a blueprint on a lot (claimed already): its storeys staked out now. */
  const buildFrom = (lot: HomeLotDef, bp: BlueprintData): Pick<Contract, "pieces" | "work"> | string => {
    let r: ReturnType<typeof blueprintBuild>;
    try {
      r = blueprintBuild(room.structure, lot, bp, objects(), pieceIds());
    } catch {
      return "that blueprint won't do";
    }
    if (typeof r === "string") return r;
    const after = applyOps(room.structure, r.ops);
    const plan = planPieces(r.ops, r.things, after.floors);
    if (plan.stake.length) room.applyStruct(plan.stake);
    return { pieces: plan.pieces, work: plan.work };
  };
  const townPost = (lot: HomeLotDef, now: number) => {
    const g = lotGround(room.structure, lot.key);
    const floors = lotFloors(room.structure, lot.key).filter((f) => !f.away);
    const levels = new Set(floors.map((f) => f.index));
    const standing =
      !!g &&
      (room.structure.walls.some((w) => levels.has(w.floor)) || (room.structure.roofs ?? []).some((r) => levels.has(r.floor)));
    if (standing) {
      const at = plots.get(lot.key) ?? now;
      if (!plots.has(lot.key)) plots.set(lot.key, now);
      if (now - at < standsMs()) return;
      const pieces = demolishPieces(room.structure, floors, objects());
      const id = contractId();
      contracts.set(id, {
        id,
        kind: "demolish",
        lot: lot.key,
        for: { town: true, name: "Town hall" },
        title: [`Knock down the house on ${lot.name}`, `Derrubar a casa do ${lot.name.replace("Plot", "Lote")}`],
        pay: contractPay("demolish", pieces.length),
        xp: 20 + pieces.length,
        pieces,
        by: 0,
        takenAt: 0,
        at: now,
      });
      dirty();
      boardDirty = true;
      return;
    }
    // (an empty plot: the town's again, a house for someone on it)
    if (g && g.claim?.owner !== TOWN.uid) return;
    if (!g && !room.homes?.claimFor(lot, TOWN)) return;
    plots.delete(lot.key);
    const who = FOR_NAMES[Math.floor(Math.random() * FOR_NAMES.length)];
    const bp = starterHouse(`${lot.key}:${now}`, lot.x1 - lot.x0, lot.z1 - lot.z0);
    const made = buildFrom(lot, bp);
    if (typeof made === "string") {
      console.warn(`[builder] ${lot.key}: ${made}`);
      return;
    }
    const id = contractId();
    contracts.set(id, {
      id,
      kind: "build",
      lot: lot.key,
      for: { npc: `builder:${who}`, name: who },
      title: [`A house for ${who} on ${lot.name}`, `Uma casa para ${who} no ${lot.name.replace("Plot", "Lote")}`],
      pay: contractPay("build", made.pieces.length),
      xp: 30 + made.pieces.length * 2,
      blueprint: bp,
      pieces: made.pieces,
      work: made.work,
      by: 0,
      takenAt: 0,
      at: now,
    });
    dirty();
    boardDirty = true;
  };
  const finish = (c: Contract, p: Player | null, now: number) => {
    contracts.delete(c.id);
    const lot = lotBy(c.lot);
    if (c.kind === "demolish" && lot) {
      room.homes?.release(lot.key);
      plots.delete(lot.key);
    }
    if ((c.kind === "build" || c.kind === "post") && lot?.town) plots.set(lot.key, now);
    if (p) {
      if (c.kind === "post") {
        void room.money?.change(p.uid, 0, c.escrow ?? 0, "pay:builder", c.title[0]);
        void room.jobs?.done(p, "builder", 0, c.xp);
      } else void room.jobs?.done(p, "builder", c.pay, c.xp, c.title[0]);
      say(p, `Contract done: ${c.title[0]}.`);
    }
    if (c.kind === "post" && "uid" in c.for) {
      const owner = playerOf(c.for.uid);
      if (owner) say(owner, `Your house on ${lot?.name ?? c.lot} is built.`);
    }
    for (const q of players()) if (q.uid === c.by) sendSelf(q);
    boardDirty = true;
    dirty();
  };
  room.on("builder:board", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot) return;
    watching.add(client.sessionId);
    sendBoard(p);
    sendSelf(p, true);
  });
  room.on("builder:take", (client, m) => {
    const p = ready(client);
    if (!p) return;
    if (!onDuty(p)) return say(p, "Go on duty with the foreman at the builders' yard first.", "warn");
    if (mineOf(p.uid)) return say(p, "Finish the contract you have first.", "warn");
    const c = contracts.get(String(m?.id ?? ""));
    if (!c || (c.by && c.by !== p.uid)) return say(p, "That one's taken.", "warn");
    if (rankNow(p) < CONTRACT_RANK[c.kind]) return say(p, "Not at your rank yet.", "warn");
    if (c.kind === "post" && "uid" in c.for && c.for.uid === p.uid)
      return say(p, "Build your own house yourself, or let someone else take it.", "warn");
    c.by = p.uid;
    c.takenAt = Date.now();
    c.lastAt = c.takenAt;
    c.crew = false;
    boardDirty = true;
    sendSelf(p);
    say(p, `Took it: ${c.title[0]}. Take a ${c.kind === "demolish" ? "sledgehammer" : "hammer"} to the plot.`);
  });
  room.on("builder:drop", (client) => {
    const p = room.state.players.get(client.sessionId);
    const c = p ? mineOf(p.uid) : null;
    if (!p || !c) return;
    c.by = 0;
    c.takenAt = 0;
    boardDirty = true;
    sendSelf(p);
  });
  room.on("builder:post", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const lot = lotBy(String(m?.lot ?? ""));
    if (!lot || lot.town) return;
    if (lotRole(room.structure, lot.key, p.uid) !== "owner") return say(p, "Only its owner can hire a builder.", "warn");
    if ([...contracts.values()].some((c) => c.lot === lot.key)) return say(p, "There's a job posted there already.", "warn");
    const data = m?.data as BlueprintData;
    if (!data || typeof data !== "object" || JSON.stringify(data).length > BLUEPRINT_MAX_BYTES)
      return say(p, "That blueprint won't do.", "warn");
    const why = blueprintWhy(room.structure, lot, data, objects());
    if (why) return say(p, `${why[0].toUpperCase()}${why.slice(1)}.`, "warn");
    const escrow = Math.max(50, Math.min(100_000, Math.round(Number(m?.pay) || 0)));
    const w = room.money?.wallet(p.uid);
    if (!w || w.bank < escrow) return say(p, `Not enough in the bank (§${escrow}).`, "warn");
    void room.money?.change(p.uid, 0, -escrow, "builder:post", lot.name).then((ok) => {
      if (!ok) return say(p, "The bank said no.", "warn");
      const made = buildFrom(lot, data);
      if (typeof made === "string") {
        void room.money?.change(p.uid, 0, escrow, "builder:post:back", lot.name);
        return say(p, `${made[0].toUpperCase()}${made.slice(1)}.`, "warn");
      }
      const id = contractId();
      contracts.set(id, {
        id,
        kind: "post",
        lot: lot.key,
        for: { uid: p.uid, name: p.name },
        title: [`${p.name.split(" ")[0]}'s house on ${lot.name}`, `A casa de ${p.name.split(" ")[0]} no ${lot.name}`],
        pay: escrow,
        escrow,
        xp: 30 + made.pieces.length * 2,
        blueprint: data,
        pieces: made.pieces,
        work: made.work,
        by: 0,
        takenAt: 0,
        at: Date.now(),
      });
      boardDirty = true;
      dirty();
      say(p, `Posted: a builder (or, with none on duty, the yard's crew) will build it for §${escrow}.`);
    });
  });

  // ── the hammer (phase 5) ──
  const distToPiece = (p: Player, q: Contract["pieces"][number]): number => {
    if (q.line) {
      const [a, b] = q.line;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / L2));
      return Math.hypot(p.x - (a[0] + dx * t), p.y - (a[1] + dy * t));
    }
    if (q.ring?.length) {
      const xs = q.ring.map((r) => r[0]);
      const ys = q.ring.map((r) => r[1]);
      const ox = Math.max(Math.min(...xs) - p.x, 0, p.x - Math.max(...xs));
      const oy = Math.max(Math.min(...ys) - p.y, 0, p.y - Math.max(...ys));
      return Math.hypot(ox, oy);
    }
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  room.on("builder:hammer", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "hammer") return;
    const c = mineOf(p.uid);
    if (!c || c.kind === "demolish") return;
    const s = selfOf(p.uid);
    const now = Date.now();
    if (s.hammer && s.hammer.until > now) return;
    const id = String(m?.piece ?? "");
    const q = c.pieces.find((x) => x.id === id);
    if (!q || !pieceReady(c.pieces, id)) return say(p, "Not that one yet.", "warn");
    // (a storey's piece is reached from its own floor or the land — the roof's from under it too)
    if (distToPiece(p, q) > HAMMER_REACH + (q.kind === "roof" ? 2 : 0)) return say(p, "Closer.", "warn");
    swung(p);
    s.hammer = { piece: id, until: now + hammerMs(q.bill, isBuilder(p) ? rankNow(p) : 0) / fast(), contract: c.id };
    sendSelf(p);
  });
  const hammerTick = (now: number) => {
    for (const [uid, s] of selves) {
      const h = s.hammer;
      // (the act's blows, a swing each for everyone's screens)
      if (h && h.until > now && now - s.swingAt >= 450) {
        s.swingAt = now;
        const q = playerOf(uid);
        if (q) swung(q);
      }
      if (!h || h.until > now) continue;
      s.hammer = null;
      const p = playerOf(uid);
      const c = contracts.get(h.contract);
      if (!c || c.by !== uid) {
        if (p) sendSelf(p);
        continue;
      }
      const q = c.pieces.find((x) => x.id === h.piece);
      if (q && pieceReady(c.pieces, q.id)) {
        buildPiece(c.work?.[q.id]);
        q.done = true;
        c.lastAt = now;
        if (p && onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.piece);
        dirty();
        boardDirty = true;
      }
      if (c.pieces.every((x) => x.done)) finish(c, p ?? null, now);
      else if (p) sendSelf(p);
    }
  };

  // ── the sledgehammer (phase 6, F5a) ──
  room.on("builder:smash", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "sledge") return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_MS * 0.8) return;
    s.swingAt = now;
    swung(p);
    const hit = (key: string): boolean => {
      const h = smashes.get(key);
      const n = h && now - h.at < SMASH_FORGET ? h.hits + 1 : 1;
      smashes.set(key, { hits: n, at: now });
      if (n < SMASH_HITS) return false;
      smashes.delete(key);
      return true;
    };
    // a demolition contract's piece
    if (typeof m?.piece === "string") {
      const c = mineOf(p.uid);
      if (!c || c.kind !== "demolish") return;
      const q = c.pieces.find((x) => x.id === m.piece);
      if (!q || !pieceReady(c.pieces, q.id, true)) return say(p, "Not that one yet: top down.", "warn");
      if (distToPiece(p, q) > SMASH_REACH + (q.kind === "roof" ? 2.5 : 0)) return;
      if (!hit(`c:${c.id}:${q.id}`)) return;
      knockPiece(c, q.id, p);
      c.lastAt = now;
      if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.smash);
      dirty();
      boardDirty = true;
      if (c.pieces.every((x) => x.done)) finish(c, p, now);
      else sendSelf(p);
      return;
    }
    // on a lot I may change: a wall, a door or a window
    const mayOn = (level: number): HomeLotDef | null => {
      for (const lot of HOME_LOTS) {
        if (!lotFloors(room.structure, lot.key).some((f) => f.index === level)) continue;
        const role = lotRole(room.structure, lot.key, p.uid);
        return p.admin || role === "owner" || role === "mate" ? lot : null;
      }
      return null;
    };
    if (typeof m?.wall === "string") {
      const w = room.structure.walls.find((q) => q.id === m.wall);
      if (!w || w.shell || !mayOn(w.floor)) return;
      const mid = { x: (w.a[0] + w.b[0]) / 2, y: (w.a[1] + w.b[1]) / 2 };
      const dx = w.b[0] - w.a[0];
      const dy = w.b[1] - w.a[1];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - w.a[0]) * dx + (p.y - w.a[1]) * dy) / L2));
      if (Math.hypot(p.x - (w.a[0] + dx * t), p.y - (w.a[1] + dy * t)) > SMASH_REACH) return;
      // (a wall with things hung on it stays — as the build view's)
      const hung = objects().find((o) => !isOpening(o.kind) && onOf(o)?.wall === w.id);
      if (hung) return say(p, `That wall stays: a ${entry(hung.kind).label.toLowerCase()} hangs on it.`, "warn");
      if (!hit(`w:${w.id}`)) return;
      debris([wallDebris(w)]);
      removeWall(w);
      const back = Math.floor(wallBill(w).planks * SMASH_BACK);
      if (back > 0) room.survival?.drop("planks", back, mid.x, mid.y, p.level, 0, p.uid);
      room.rescue();
      room.rebuildGrid();
      return;
    }
    if (typeof m?.obj === "string") {
      const o = room.state.objects.get(m.obj);
      const d = o ? fromSchema(o) : null;
      if (!d || !isOpening(d.kind) || !mayOn(Number(d.props?.level))) return;
      if (Math.hypot(p.x - d.x, p.y - d.y) > SMASH_REACH + 1) return;
      if (!hit(`o:${d.id}`)) return;
      dropThing(d.id);
      debris([{ x: d.x, y: d.y, z: p.z + 1.1, w: 1, h: 1.2, yaw: d.yaw ?? 0, mat: d.kind.startsWith("window") ? "glass" : "planks" }]);
      const b = thingBill(d.kind);
      const back = b ? Math.floor(b.planks * SMASH_BACK) : 0;
      if (back > 0) room.survival?.drop("planks", back, d.x, d.y, p.level, 0, p.uid);
      room.rebuildGrid();
    }
  });

  // ── the board's turn, the crew ──
  const boardTick = (now: number) => {
    for (const lot of HOME_LOTS) if (lot.town && ![...contracts.values()].some((c) => c.lot === lot.key)) townPost(lot, now);
    const anyOnDuty = players().some((q) => onDuty(q));
    for (const c of contracts.values()) {
      // (taken and left: back on the board)
      if (c.by && now - (c.lastAt ?? c.takenAt) > IDLE_MS) {
        const p = playerOf(c.by);
        c.by = 0;
        c.takenAt = 0;
        if (p) {
          say(p, "You left the contract too long: it's back on the board.", "warn");
          sendSelf(p);
        }
        boardDirty = true;
      }
      // (a player's posted job nobody's on: the yard's crew, slowly)
      if (c.kind === "post" && !c.by) {
        const crew = !anyOnDuty && now - c.at > CREW_AFTER;
        if (crew !== !!c.crew) {
          c.crew = crew;
          boardDirty = true;
        }
      }
    }
    // a crew's piece
    for (const c of contracts.values()) {
      if (!c.crew || now - (c.lastAt ?? 0) < CREW_EVERY) continue;
      const q = c.pieces.find((x) => pieceReady(c.pieces, x.id));
      if (!q) continue;
      buildPiece(c.work?.[q.id]);
      q.done = true;
      c.lastAt = now;
      dirty();
      boardDirty = true;
      if (c.pieces.every((x) => x.done)) {
        // (the crew's paid from the escrow: the town's)
        finish(c, null, now);
      }
      break;
    }
  };

  return {
    tick(_dt, now) {
      fallsTick(now);
      sawTick(now);
      hammerTick(now);
      if (now - cutsAt >= CUTS_EVERY) {
        cutsAt = now;
        layCuts(now);
        for (const [k, h] of smashes) if (now - h.at > SMASH_FORGET) smashes.delete(k);
        // (a tool held that's no longer in the pack — dropped, moved to the stash —: put away)
        for (const q of players()) {
          if (!isTool(q.held)) continue;
          const inv = invOf(q);
          if (inv && count(inv, q.held) < 1) {
            q.held = "";
            q.heldAt = 0;
          }
        }
        // (an axe that's not swung in a while forgets its tree)
        for (const [uid, s] of selves)
          if (s.chop && now - s.chopAt > 60_000) {
            s.chop = null;
            const p = playerOf(uid);
            if (p) sendSelf(p);
          }
        // (the Economy changed: everyone told)
        const cj = costsOf();
        if (cj !== costsSent) {
          costsSent = cj;
          room.broadcastMsg("builder:costs", JSON.parse(cj));
        }
      }
      if (now - boardAt >= BOARD_EVERY) {
        boardAt = now;
        boardTick(now);
      }
      if (boardDirty) {
        boardDirty = false;
        for (const sid of watching) {
          const p = room.state.players.get(sid);
          if (p) sendBoard(p);
          else watching.delete(sid);
        }
      }
      if (saveAt && now >= saveAt) save();
    },
    join(client) {
      room.send(client, "builder:cuts", laid ?? {});
      sendCosts(client);
      const p = room.state.players.get(client.sessionId);
      if (p && mineOf(p.uid)) sendSelf(p, true);
    },
    leave(client, p) {
      watching.delete(client.sessionId);
      if (isTool(p.held)) p.held = "";
      const s = selves.get(p.uid);
      if (s?.sawN) {
        // (what was in the saw: theirs at the saw)
        room.survival?.drop("planks", s.sawN, SAW.x, SAW.y, 0, 0, p.uid);
        s.sawN = 0;
      }
      selves.delete(p.uid);
    },
    dispose() {
      if (saveAt) save();
      room.builder = null;
      if (room.transport) room.transport.onAboard = null;
      room.state.npcs.delete(FOREMAN_ID);
    },
  };
});
