import { inLot, isOpening, lotFloors, lotOfFloor, lotWhy, type ServerMessages } from "@yutopia/shared";
import type { BuilderSelf, ContractPiece } from "@yutopia/shared/builder";
import { backPoint, BOOT_REACH, STOPPED } from "@yutopia/shared/transport";
import { lang } from "@/lib/i18n";
import { mixer } from "./audio";
import {
  BLOW_AT,
  backBySaw,
  HAMMER_REACH,
  HARDWARE,
  HARDWARE_SELLS,
  isToolKind,
  LOG_KINDS,
  pieceAt,
  pieceName,
  SAW,
  SAW_LOAD_REACH,
  SMASH_REACH,
  SWING_MS,
  segDist,
  TOOL_RACK,
  type ToolKind,
  treeAt,
} from "./builder-math";
import type { WorldController } from "./controller";
import { loadGrounds } from "./grounds-load";
import { hud, lampFeed } from "./store";

// (plan 148) The builder's work on my side: the server's word into the HUD (my contract, the chop, the saw, the
// hammer; the board; the build costs; the logs aboard), the trees cut laid on the Grounds (the land's workers told on
// their next ask: tp/land-pool.ts), a tree falling and pieces knocked down drawn (tp/builder3d.ts, loaded when there's
// something of the yard's or the job's to draw), a tool's swing (mine at once, others' when the server bumps their
// Player.arm), the prompts — the saw, a log into a vehicle's back or out, the tools at the rack, Hardware's counter, the
// axe at a tree, the hammer at my contract's piece, the sledge at a piece or a wall — and the waypoint to my plot. The
// server decides everything (world-server features/builder.ts); these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the builder's prompts, swings and pictures need of the controller */
export type BuilderHost = Pick<
  WorldController,
  "room" | "me" | "level" | "cars" | "send" | "G" | "tp" | "walker" | "structure" | "objs" | "onFrame" | "myUid"
>;
type Room = NonNullable<WorldController["room"]>;

const pt = () => lang() === "pt";
const mine = (room: Room | null | undefined) => (room ? room.state.players.get(room.sessionId) : undefined);
const heldOf = (c: BuilderHost): string => String(mine(c.room)?.held ?? "");

// ── the server's word ──
/** the cut set as last sent, laid once the Grounds are here */
export function builderMessages(room: Room, c: BuilderHost) {
  room.onMessage("builder:cuts", (m: ServerMessages["builder:cuts"]) => {
    void loadGrounds().then((G) => G.setCutTrees(m));
  });
  room.onMessage("builder", (m: ServerMessages["builder"]) => {
    const was = hud.get().builder;
    hud.set({ builder: m });
    news(was, m);
    // (a contract taken or let go: the board asked again)
    if ((was?.contract?.id ?? "") !== (m.contract?.id ?? "")) c.send("builder:board", {});
    plotWay();
    b3?.contract(m.contract);
    b3?.sawing(m.sawUntil);
  });
  room.onMessage("builder:board", (m: ServerMessages["builder:board"]) => hud.set({ builderBoard: m }));
  room.onMessage("builder:fall", (m: ServerMessages["builder:fall"]) => {
    void ensure3d(c).then((b) => b?.fall(m));
  });
  room.onMessage("builder:debris", (m: ServerMessages["builder:debris"]) => {
    void ensure3d(c).then((b) => b?.debris(m));
  });
  room.onMessage("builder:aboard", (m: ServerMessages["builder:aboard"]) => hud.set({ builderAboard: m }));
  room.onMessage("builder:costs", (m: ServerMessages["builder:costs"]) => hud.set({ builderCosts: m }));
}

/** What changed of mine, in the feed (the server's own toasts say the sums and the refusals) */
function news(was: BuilderSelf | null, now: BuilderSelf) {
  const P = pt();
  if (now.sawUntil > Date.now() && (was?.sawUntil ?? 0) !== now.sawUntil) lampFeed(P ? "Serrando…" : "Sawing…", "info");
  if (was?.contract && now.contract && now.contract.done > was.contract.done && now.contract.done === now.contract.of)
    lampFeed(P ? "Obra pronta." : "Job done.", "gold");
}

// ── my plot's waypoint ──
let wayKey = "";
let wayName = "";
function plotWay() {
  const c = hud.get().builder?.contract;
  const to = c ? { x: Math.round(c.x), y: Math.round(c.y), name: c.lotName } : null;
  const key = to ? `${to.x},${to.y}|${to.name}` : "";
  if (key === wayKey) return;
  wayKey = key;
  hud.set((s) => {
    const wp = s.lamp.waypoint;
    if (to) {
      wayName = to.name;
      return { lamp: { ...s.lamp, waypoint: to } };
    }
    return wp && wp.name === wayName ? { lamp: { ...s.lamp, waypoint: null } } : {};
  });
}

// ── the pictures (tp/builder3d.ts: the yard's dressing, my contract's ghosts, a tree falling, debris, chips) ──
type Builder3 = import("./tp/builder3d").Builder3;
let b3: Builder3 | null = null;
let b3For: unknown = null;
let b3Loading: Promise<Builder3 | null> | null = null;
let offFrame: (() => void) | null = null;
function ensure3d(c: BuilderHost): Promise<Builder3 | null> {
  const tp = c.tp;
  if (!tp) return Promise.resolve(null);
  if (b3 && b3For === tp) return Promise.resolve(b3);
  if (b3Loading) return b3Loading;
  b3Loading = Promise.all([import("./tp/builder3d"), loadGrounds()]).then(([m, G]) => {
    b3Loading = null;
    if (c.tp !== tp) return null;
    b3?.dispose();
    offFrame?.();
    b3 = new m.Builder3(tp, G, mixer);
    b3For = tp;
    const self = hud.get().builder;
    b3.contract(self?.contract ?? null);
    b3.sawing(self?.sawUntil ?? 0);
    offFrame = c.onFrame(() => b3?.frame(c.me.x, c.me.y));
    return b3;
  });
  return b3Loading;
}

// ── a tool's swing ──
/** whose tool's swinging: since when (performance.now) */
const swings = new Map<string, number>();
/** others' Player.arm last seen with a tool in hand (a change: a swing — the server's word, one a blow) */
const arms = new Map<string, number>();
/** Someone's swing for the 3D view (controller avatarState): since when, or undefined. */
export function builderSwing(sid: string, held: string, arm: number, me: boolean): number | undefined {
  if (!isToolKind(held)) {
    arms.delete(sid);
    swings.delete(sid);
    return undefined;
  }
  if (!me) {
    const was = arms.get(sid);
    arms.set(sid, arm);
    if (was !== undefined && was !== arm) swings.set(sid, performance.now());
  }
  const at = swings.get(sid);
  if (at === undefined) return undefined;
  if (performance.now() - at > SWING_MS) {
    swings.delete(sid);
    return undefined;
  }
  return at;
}

/** What a swing of the tool in my hands is at now: a tree (the axe), my contract's piece (the hammer, the sledge's
 *  demolition), a wall or a door/window of a lot I may edit (the sledge), or null. */
type Aim =
  | { kind: "chop"; cell: string; x: number; y: number; z: number; label: string }
  | { kind: "hammer"; piece: ContractPiece }
  | { kind: "smash"; piece: ContractPiece }
  | { kind: "wall"; wall: string; level: number; x: number; y: number; z: number }
  | { kind: "obj"; obj: string; x: number; y: number; z: number };
function aimOf(c: BuilderHost, tool: ToolKind): Aim | null {
  const at = c.walker?.where() ?? { x: c.me.x, y: c.me.y, z: 0 };
  const self = hud.get().builder;
  if (tool === "axe") {
    const G = c.G;
    if (!G || c.level !== 0) return null;
    const cx = Math.floor(at.x / G.CHUNK);
    const cz = Math.floor(at.y / G.CHUNK);
    const near: ReturnType<typeof G.treesIn> = [];
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        if (G.hasChunk(cx + dx, cz + dz)) near.push(...G.groundsChunk(cx + dx, cz + dz).trees);
    const t = treeAt(near, at.x, at.y, lookYaw(c), TOOL_REACH_AXE);
    if (!t) return null;
    return { kind: "chop", cell: G.treeCellKey(t), x: t.x, y: t.z, z: t.y + 1, label: treeName(t.kind, t.s) };
  }
  if (tool === "hammer") {
    const p = pieceAt(self?.contract ?? null, at.x, at.y, at.z, HAMMER_REACH, false);
    return p ? { kind: "hammer", piece: p } : null;
  }
  const p = pieceAt(self?.contract ?? null, at.x, at.y, at.z, SMASH_REACH, true);
  if (p) return { kind: "smash", piece: p };
  return ownAim(c, at);
}
const TOOL_REACH_AXE = 2.4;
const treeName = (k: string, s: number) => {
  const P = pt();
  const small = s <= 0.3;
  if (small) return P ? "muda" : "sapling";
  return k === "pine"
    ? P
      ? "pinheiro"
      : "pine"
    : k === "birch"
      ? P
        ? "bétula"
        : "birch"
      : P
        ? "árvore seca"
        : "dead tree";
};
/** Where I look (the camera's yaw on the land: atan2 of z, x), else where I face. */
function lookYaw(c: BuilderHost): number | null {
  const e = c.tp?.camera.matrixWorld.elements;
  if (!e) return null;
  // (three: the camera looks down its −z; x, z → the land's x, z)
  return Math.atan2(-e[10], -e[8]);
}
/** The sledge on a lot of mine (or one I'm a roommate on; an admin's anywhere on a lot): the wall or the door/window
 *  the crosshair's on — else the nearest ahead within reach. */
function ownAim(c: BuilderHost, at: { x: number; y: number; z: number }): Aim | null {
  const st = c.structure;
  const room = c.room;
  if (!st || !room) return null;
  const me = mine(room);
  const who = { uid: c.myUid(), admin: !!me?.admin };
  // the floors I may be at work on: my own (a lot's storey), or out on the land the ground storeys of lots I stand in
  const floors: number[] = [];
  if (lotOfFloor(st, c.level)) floors.push(c.level);
  else if (c.level === 0)
    for (const l of c.G?.HOME_LOTS ?? [])
      if (inLot(l, at.x, at.y, 1)) for (const f of lotFloors(st, l.key)) if (f.storey === 0) floors.push(f.index);
  const ok = floors.filter((f) => !lotWhy(st, f, who));
  if (!ok.length) return null;
  // (the crosshair's point on the land: the view's aim, else a metre and a bit ahead)
  const yaw = lookYaw(c) ?? 0;
  const tp = c.tp;
  const p =
    tp?.aimOn && tp.camera.position.distanceTo(tp.aimHit) < 15.9
      ? { x: tp.aimHit.x, y: tp.aimHit.z }
      : { x: at.x + Math.cos(yaw) * 1.2, y: at.y + Math.sin(yaw) * 1.2 };
  let best: Aim | null = null;
  let bd = 0.9;
  for (const o of c.objs.values()) {
    if (!isOpening(o.kind) || !ok.includes(Number(o.props?.level ?? c.level))) continue;
    const d = Math.hypot(o.x - p.x, o.y - p.y);
    if (d < bd && Math.hypot(o.x - at.x, o.y - at.y) <= SMASH_REACH) {
      bd = d;
      best = { kind: "obj", obj: o.id, x: o.x, y: o.y, z: at.z + 1.1 };
    }
  }
  if (best) return best;
  bd = 0.7;
  for (const w of st.walls) {
    if (w.shell || !ok.includes(w.floor)) continue;
    const d = segDist(p.x, p.y, w.a, w.b);
    if (d < bd && segDist(at.x, at.y, w.a, w.b) <= SMASH_REACH) {
      bd = d;
      const t = 0.5;
      best = {
        kind: "wall",
        wall: w.id,
        level: w.floor,
        x: w.a[0] + (w.b[0] - w.a[0]) * t,
        y: w.a[1] + (w.b[1] - w.a[1]) * t,
        z: at.z + 1.1,
      };
    }
  }
  return best;
}

let swungAt = -1e9;
/** A swing of the tool in my hands (the left button, or E on its prompt): at what it's on — told the server — or at
 *  the air. False: no tool, or too soon. */
export function builderSwingNow(c: BuilderHost): boolean {
  const tool = heldOf(c);
  if (!isToolKind(tool)) return false;
  const now = performance.now();
  if (now - swungAt < SWING_MS) return true;
  const room = c.room;
  if (!room || mine(room)?.downAt) return true;
  const aim = aimOf(c, tool);
  // (the hammer: only at a piece — its act's swings are the server's, `hammer.until`)
  if (tool === "hammer" && aim?.kind !== "hammer") {
    if (!aim)
      lampFeed(
        pt() ? "Nenhuma peça pronta ao alcance do martelo." : "No piece ready within the hammer's reach.",
        "warn",
      );
    return true;
  }
  swungAt = now;
  swings.set(room.sessionId, now);
  if (!aim) return true;
  if (aim.kind === "chop") c.send("builder:chop", { cell: aim.cell });
  else if (aim.kind === "hammer") c.send("builder:hammer", { piece: aim.piece.id });
  else if (aim.kind === "smash") c.send("builder:smash", { piece: aim.piece.id });
  else if (aim.kind === "wall") c.send("builder:smash", { wall: aim.wall, level: aim.level });
  else c.send("builder:smash", { obj: aim.obj });
  // (the blow lands a moment in: chips, its sound)
  const hit = aimPoint(aim);
  const what = tool === "axe" ? "wood" : aim.kind === "wall" || aim.kind === "smash" ? "stone" : "wood";
  setTimeout(() => void ensure3d(c).then((b) => b?.blow(hit.x, hit.y, hit.z, tool, what)), SWING_MS * BLOW_AT);
  return true;
}
function aimPoint(a: Aim): { x: number; y: number; z: number } {
  if (a.kind === "hammer" || a.kind === "smash") return { x: a.piece.x, y: a.piece.y, z: a.piece.z };
  return { x: a.x, y: a.y, z: a.z };
}

/** The left button with a tool in my hands: its swing (before the dark's own mousedown — a gun's). */
export function builderMouse(c: BuilderHost, e: MouseEvent): boolean {
  if (e.button !== 0) return false;
  if (!isToolKind(heldOf(c))) return false;
  const h = hud.get();
  if (h.build.on || h.panel.kind || h.menu) return false;
  const onScene = !!document.pointerLockElement || e.target instanceof HTMLCanvasElement;
  if (!onScene || c.cars?.inCar()) return false;
  return builderSwingNow(c);
}

/** (dark/arms.ts quick) A quick slot's tool: into my hands — again, away. True if it was a tool. */
export function builderQuick(c: BuilderHost, item: string | undefined): boolean {
  const held = heldOf(c);
  if (!isToolKind(item)) {
    // (another slot chosen: a tool in my hands put away first)
    if (isToolKind(held)) c.send("builder:hold", { tool: null });
    return false;
  }
  c.send("builder:hold", { tool: held === item ? null : item });
  return true;
}

// ── the clocks ──
let hammerSwing = 0;
/** A few times a second: the pictures loaded when there's something to draw, my hammer's swings through its act. */
export function builderTick(c: BuilderHost) {
  const self = hud.get().builder;
  const held = heldOf(c);
  const near = c.level === 0 && Math.hypot(c.me.x - SAW.x, c.me.y - SAW.y) < 160;
  if (c.tp && (near || self?.contract || isToolKind(held))) void ensure3d(c);
  else if (b3 && !c.tp) {
    b3.dispose();
    b3 = null;
    offFrame?.();
    offFrame = null;
  }
  // (the hammer's act: a blow each swing till it's done — the server's clock)
  const now = performance.now();
  const room = c.room;
  if (room && self?.hammer && self.hammer.until > Date.now() && held === "hammer" && now - hammerSwing >= SWING_MS) {
    hammerSwing = now;
    swings.set(room.sessionId, now);
    const p = self.contract?.pieces.find((q) => q.id === self.hammer?.piece);
    if (p) setTimeout(() => b3?.blow(p.x, p.y, p.z, "hammer", "wood"), SWING_MS * BLOW_AT);
  }
}

// ── E's prompts ──
/** What E does for the builder's work here (anyone: the server says whether it counts), if anything. */
export function builderPrompt(c: BuilderHost): Prompt | null {
  const room = c.room;
  const me = mine(room);
  if (!room || !me || me.downAt) return null;
  const P = pt();
  const aboard = hud.get().builderAboard;
  // at the wheel: a load of logs stopped with its back by the saw
  if (c.cars?.inCar()) {
    const vid = c.cars.myCarId();
    const v = vid ? room.state.vehicles.get(vid) : undefined;
    if (!v || !c.cars.driving()) return null;
    const key = String(v.obj || vid);
    const n = aboard[key] ?? 0;
    if (n <= 0 || Math.abs(Number(v.v) || 0) > STOPPED * 0.6) return null;
    if (!backBySaw(backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0))) return null;
    return {
      objectId: `builder:millload|${key}`,
      kind: "builder:millload",
      label: P ? `Serrar a carga · ${n} toras` : `Saw the load · ${n} logs`,
    };
  }
  if (c.level !== 0 && !isToolKind(String(me.held ?? ""))) return null;
  const held = String(me.held ?? "");
  const at = { x: c.me.x, y: c.me.y };
  const dSaw = Math.hypot(at.x - SAW.x, at.y - SAW.y);
  if (held === "load_log") {
    if (dSaw <= SAW.r)
      return { objectId: "builder:saw", kind: "builder:saw", label: P ? "Serrar a tora" : "Saw the log" };
    const car = c.cars?.loadBackNear(BOOT_REACH);
    if (car && LOG_KINDS.includes(car.kind))
      return {
        objectId: `builder:load|${car.id}`,
        kind: "builder:load",
        label: P ? "Pôr a tora na caçamba" : "Load the log",
      };
    return null;
  }
  if (!held) {
    const car = c.cars?.loadBackNear(BOOT_REACH + 0.6);
    const n = car ? (aboard[car.id] ?? 0) : 0;
    if (car && n > 0) {
      // (by the saw with it: the whole load sawn)
      if (dSaw <= SAW_LOAD_REACH + 2)
        return {
          objectId: `builder:millload|${car.id}`,
          kind: "builder:millload",
          label: P ? `Serrar a carga · ${n} toras` : `Saw the load · ${n} logs`,
        };
      return {
        objectId: `builder:unload|${car.id}`,
        kind: "builder:unload",
        label: P ? `Tirar uma tora · ${n}` : `Take a log out · ${n}`,
      };
    }
    const job = hud.get().jobs.find((j) => j.job === "builder");
    if (job?.hired && job.onDuty && Math.hypot(at.x - TOOL_RACK.x, at.y - TOOL_RACK.y) <= TOOL_RACK.r)
      return { objectId: "builder:tools", kind: "builder:tools", label: P ? "Pegar as ferramentas" : "Take the tools" };
    if (Math.hypot(at.x - HARDWARE.x, at.y - HARDWARE.y) <= HARDWARE.r) {
      // (the counter's two ends: the bricks to its left, the glass to its right)
      const what = at.x < HARDWARE.x ? "bricks" : "glass";
      const costs = hud.get().builderCosts;
      const n = HARDWARE_SELLS[what];
      const price = costs?.shops ? ` · §${n * costs.build.prices[what]}` : "";
      const other =
        what === "bricks"
          ? P
            ? "vidro à direita"
            : "glass to the right"
          : P
            ? "tijolos à esquerda"
            : "bricks to the left";
      const buy =
        what === "bricks"
          ? P
            ? `Comprar tijolos ×${n}`
            : `Buy bricks ×${n}`
          : P
            ? `Comprar vidro ×${n}`
            : `Buy glass ×${n}`;
      return { objectId: `builder:buy|${what}`, kind: "builder:buy", label: `${buy}${price} (${other})` };
    }
    return null;
  }
  if (!isToolKind(held)) return null;
  const aim = aimOf(c, held);
  if (!aim) return null;
  const self = hud.get().builder;
  if (aim.kind === "chop") {
    const ch = self?.chop?.cell === aim.cell ? ` · ${self.chop.hits}/${self.chop.of}` : "";
    return {
      objectId: `builder:swing|${aim.cell}`,
      kind: "builder:swing",
      label: `${P ? "Cortar" : "Chop"} · ${aim.label}${ch}`,
    };
  }
  if (aim.kind === "hammer")
    return {
      objectId: `builder:swing|${aim.piece.id}`,
      kind: "builder:swing",
      label: `${P ? "Martelar" : "Hammer"} · ${pieceName(aim.piece, P)}`,
    };
  const what =
    aim.kind === "smash"
      ? pieceName(aim.piece, P)
      : aim.kind === "wall"
        ? P
          ? "parede"
          : "wall"
        : P
          ? "porta ou janela"
          : "door or window";
  const id = aim.kind === "smash" ? aim.piece.id : aim.kind === "wall" ? aim.wall : aim.obj;
  return {
    objectId: `builder:swing|${id}`,
    kind: "builder:swing",
    label: `${P ? "Derrubar" : "Knock down"} · ${what}`,
  };
}

/** E on a builder's prompt: true if it was one. */
export function builderAct(c: BuilderHost, kind: string, id: string): boolean {
  if (!kind.startsWith("builder:")) return false;
  const arg = id.split("|")[1] ?? "";
  if (kind === "builder:swing") builderSwingNow(c);
  else if (kind === "builder:saw") c.send("builder:saw", {});
  else if (kind === "builder:millload") c.send("builder:millload", { car: arg });
  else if (kind === "builder:load") c.send("transport:load", { car: arg });
  else if (kind === "builder:unload") c.send("transport:unload", { car: arg, trolley: false });
  else if (kind === "builder:tools") c.send("builder:tools", {});
  else if (kind === "builder:buy") c.send("builder:buy", { what: arg === "glass" ? "glass" : "bricks" });
  return true;
}
