import { inLot, isOpening, lotFloors, lotOfFloor, lotWhy, type ServerMessages } from "@yutopia/shared";
import type { BuilderSelf, ContractPiece } from "@yutopia/shared/builder";
import { BOOT_REACH, backPoint, STOPPED } from "@yutopia/shared/transport";
import { lang } from "@/lib/i18n";
import { mixer } from "./audio";
import {
  BLOW_AT,
  BUCK_REACH,
  BUNDLE,
  backBySaw,
  CUT_H,
  DRAW,
  HAMMER_EARLY,
  HAMMER_HELD,
  HAMMER_REACH,
  HARDWARE,
  HARDWARE_SELLS,
  isToolKind,
  LOG_KINDS,
  LOG_PILE,
  leanOf,
  leanSeen,
  PILE_CAR,
  PILE_REACH,
  pieceAt,
  pieceName,
  pileAt,
  rooted,
  SAW,
  SAW_LOAD_REACH,
  SMASH_REACH,
  SWING_MS,
  segDist,
  TIMBER_STACK,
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
// (plan 154) …and: the left button held swings on (a blow each swing: the hammer a nail — rooted while they come); others'
// blows heard and their chips seen; "Timber!"'s line, the saw's run and the building sites drawn for everyone; the site's
// pile — planks from the pack, a bundle in the hands or a pickup's bed —; bundles tied at the yard's stack.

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
  host = c;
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
    b3?.contract(m.contract, m.hammer);
    b3?.sawing(m.sawUntil, m.sawFrom, m.sawLogs);
  });
  room.onMessage("builder:board", (m: ServerMessages["builder:board"]) => hud.set({ builderBoard: m }));
  room.onMessage("builder:fall", (m: ServerMessages["builder:fall"]) => {
    void ensure3d(c).then((b) => b?.fall(m));
  });
  room.onMessage("builder:debris", (m: ServerMessages["builder:debris"]) => {
    void ensure3d(c).then((b) => b?.debris(m));
  });
  // (plan 171 phase 1) a tree's notches, as they're cut
  room.onMessage("builder:notch", (m: ServerMessages["builder:notch"]) => {
    b3?.notch(m);
  });
  room.onMessage("builder:trunk", (m: ServerMessages["builder:trunk"]) => {
    if (m.freed >= m.n) trunks.delete(m.cell);
    else trunks.set(m.cell, m);
    void ensure3d(c).then((b) => b?.trunk(m));
  });
  room.onMessage("builder:lain", (m: ServerMessages["builder:lain"]) => {
    b3?.lain(m.cell);
  });
  room.onMessage("builder:timber", (m: ServerMessages["builder:timber"]) => {
    void ensure3d(c).then((b) => b?.timber(m));
  });
  room.onMessage("builder:sawrun", (m: ServerMessages["builder:sawrun"]) => {
    sawRun = m;
    b3?.sawRun(m);
  });
  room.onMessage("builder:sites", (m: ServerMessages["builder:sites"]) => {
    sites = m;
    b3?.setSites(m);
  });
  room.onMessage("builder:aboard", (m: ServerMessages["builder:aboard"]) => hud.set({ builderAboard: m }));
  room.onMessage("builder:costs", (m: ServerMessages["builder:costs"]) => hud.set({ builderCosts: m }));
  room.onMessage("builder:mill", (m: ServerMessages["builder:mill"]) => {
    b3?.mill(m);
  });
  room.onMessage("builder:stock", (m: ServerMessages["builder:stock"]) => hud.set({ builderStock: m }));
}

/** What changed of mine, in the feed (the server's own toasts say the sums and the refusals) */
function news(was: BuilderSelf | null, now: BuilderSelf) {
  const P = pt();
  if (now.sawUntil > Date.now() && (was?.sawUntil ?? 0) !== now.sawUntil) {
    const n = now.sawLogs ?? 1;
    lampFeed(P ? `Serrando ${n} tora${n === 1 ? "" : "s"}…` : `Sawing ${n} log${n === 1 ? "" : "s"}…`, "info");
  }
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
/** (plan 154) the server's word everyone hears: the saw's run, the building sites; the controller (others' blows) */
let sawRun: ServerMessages["builder:sawrun"] | null = null;
let sites: ServerMessages["builder:sites"] = [];
let host: BuilderHost | null = null;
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
    b3.lang(pt());
    b3.warm();
    const self = hud.get().builder;
    b3.contract(self?.contract ?? null, self?.hammer ?? null);
    b3.sawRun(sawRun);
    b3.sawing(self?.sawUntil ?? 0, self?.sawFrom, self?.sawLogs);
    b3.setSites(sites);
    offFrame = c.onFrame(() => {
      b3?.frame(c.me.x, c.me.y);
      holdTick(c);
    });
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
    if (was !== undefined && was !== arm) {
      swings.set(sid, performance.now());
      otherBlow(sid, held);
    }
  }
  const at = swings.get(sid);
  if (at === undefined) return undefined;
  if (performance.now() - at > SWING_MS) {
    swings.delete(sid);
    return undefined;
  }
  return at;
}

/** (plan 154) Someone else's blow: heard and its chips seen where it lands — a metre ahead of them, at the hip (a
 *  hammer's at their hands' height), a moment into the swing. */
function otherBlow(sid: string, held: string) {
  const room = host?.room;
  const p = room?.state.players.get(sid);
  if (!p || !b3 || !isToolKind(held)) return;
  const a = (((Number(p.yaw) || 0) & 255) / 128) * Math.PI;
  const x = Number(p.x) + Math.cos(a) * 0.9;
  const y = Number(p.y) + Math.sin(a) * 0.9;
  const z = (Number(p.z) || 0) + (held === "hammer" ? 1.2 : 0.9);
  const what = held === "axe" || held === "hammer" ? "wood" : "stone";
  setTimeout(() => b3?.blow(x, y, z, held, what), SWING_MS * BLOW_AT);
}

/** What a swing of the tool in my hands is at now: a tree (the axe), my contract's piece (the hammer, the sledge's
 *  demolition), a wall or a door/window of a lot I may edit (the sledge), or null. */
/** (plan 171 phase 17) the stumps I've set a sapling in this visit (the prompt's gone from them) */
const plantedHere = new Set<string>();
/** (plan 171 phase 3) the trunks lying about, as the server tells them */
const trunks = new Map<string, ServerMessages["builder:trunk"]>();
type Aim =
  | { kind: "chop"; cell: string; x: number; y: number; z: number; label: string; h: number }
  | { kind: "buck"; cell: string; x: number; y: number; z: number; label: string }
  | { kind: "roll"; id: string; x: number; y: number; z: number }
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
    if (!t) {
      // (plan 171 phase 3: no standing tree — a trunk lying by me: its limbs, then its logs)
      for (const k of trunks.values()) {
        const cs = Math.cos(k.yaw);
        const sn = Math.sin(k.yaw);
        const along = Math.max(0, Math.min(k.len, (at.x - k.x) * cs + (at.y - k.z) * sn));
        const x = k.x + cs * along;
        const y = k.z + sn * along;
        if (Math.hypot(at.x - x, at.y - y) > BUCK_REACH) continue;
        const P = pt();
        return {
          kind: "buck",
          cell: k.cell,
          x,
          y,
          z: at.z + 0.35,
          label:
            k.limbs > 0 ? (P ? "galhos" : "limbs") : P ? `tora ${k.freed + 1}/${k.n}` : `log ${k.freed + 1}/${k.n}`,
        };
      }
      // (phase 4: a log on the ground by me — shoved with the axe's poll, it rolls)
      for (const d of c.room?.state.drops?.values() ?? []) {
        if (d.item !== "load:log" || Math.hypot(d.x - at.x, d.y - at.y) > 2) continue;
        return { kind: "roll", id: String(d.id), x: d.x, y: d.y, z: at.z + 0.2 };
      }
      return null;
    }
    // (plan 171 phase 1: the height the crosshair's at on this trunk — else a level blow; the chips fly from the
    // bark on my side of it)
    const tp = c.tp;
    const onIt = !!tp?.aimOn && Math.hypot(tp.aimHit.x - t.x, tp.aimHit.z - t.z) < 1.1;
    const h = Math.max(CUT_H.min, Math.min(CUT_H.max, onIt && tp ? tp.aimHit.y - t.y : 0.8));
    const side = Math.atan2(at.y - t.z, at.x - t.x);
    const r = 0.3 * t.s;
    return {
      kind: "chop",
      cell: G.treeCellKey(t),
      x: t.x + Math.cos(side) * r,
      y: t.z + Math.sin(side) * r,
      z: t.y + h,
      label: treeName(t.kind, t.s),
      h,
    };
  }
  if (tool === "hammer") {
    // (plan 171 phase 13: on a demolition the hammer's claw takes boards down — slower than the sledge, gentler)
    if (self?.contract?.kind === "demolish") {
      const d = pieceAt(self.contract, at.x, at.y, at.z, SMASH_REACH, true);
      return d ? { kind: "smash", piece: d } : null;
    }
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
let missAt = -1e9;
/** A swing of the tool in my hands (the left button, or E on its prompt): at what it's on — told the server — or at
 *  the air. False: no tool, or too soon. */
export function builderSwingNow(c: BuilderHost, draw?: number): boolean {
  const tool = heldOf(c);
  if (!isToolKind(tool)) return false;
  const now = performance.now();
  // (plan 171 phase 9: the hammer may be swung a hair early — rushed, the nail bends; the held button keeps a slow
  // safe pace, a click on the beat sinks two)
  if (now - swungAt < (tool === "hammer" ? SWING_MS * HAMMER_EARLY : SWING_MS)) return true;
  const room = c.room;
  if (!room || mine(room)?.downAt) return true;
  const aim = aimOf(c, tool);
  // (the hammer: only at a piece — a blow at it a nail; said once a press, the button held tries a swing later)
  if (tool === "hammer" && aim?.kind !== "hammer" && aim?.kind !== "smash") {
    if (!aim && now - missAt > 2500)
      lampFeed(
        pt() ? "Nenhuma peça pronta ao alcance do martelo." : "No piece ready within the hammer's reach.",
        "warn",
      );
    missAt = now;
    swungAt = now;
    return true;
  }
  swungAt = now;
  swings.set(room.sessionId, now);
  // (F3a: hammering roots me while the blows come)
  // (plan 171 phase 0: only once the server has a nail of mine in it — a refused blow, a short pile, left me rooted)
  if (tool === "hammer" && hud.get().builder?.hammer) rooted.until = now + SWING_MS + 300;
  if (!aim) return true;
  // (plan 171 phase 1: the axe lands where the crosshair is on the trunk, as hard as it was drawn)
  if (aim.kind === "buck") c.send("builder:buck", { cell: aim.cell });
  else if (aim.kind === "roll") c.send("builder:roll", { id: aim.id });
  else if (aim.kind === "chop")
    c.send("builder:chop", { cell: aim.cell, h: aim.h, ...(draw === undefined ? {} : { draw: Math.round(draw) }) });
  else if (aim.kind === "hammer") c.send("builder:hammer", { piece: aim.piece.id });
  else if (aim.kind === "smash") c.send("builder:smash", { piece: aim.piece.id });
  else if (aim.kind === "wall") c.send("builder:smash", { wall: aim.wall, level: aim.level });
  else c.send("builder:smash", { obj: aim.obj });
  // (the blow lands a moment in: chips, its sound)
  const hit = aimPoint(aim);
  const glassy = aim.kind === "obj" && /window/.test(c.objs.get(aim.obj)?.kind ?? "");
  const what =
    tool === "axe" ? "wood" : glassy ? "glass" : aim.kind === "wall" || aim.kind === "smash" ? "stone" : "wood";
  setTimeout(() => void ensure3d(c).then((b) => b?.blow(hit.x, hit.y, hit.z, tool, what)), SWING_MS * BLOW_AT);
  return true;
}
function aimPoint(a: Aim): { x: number; y: number; z: number } {
  if (a.kind === "hammer" || a.kind === "smash") return { x: a.piece.x, y: a.piece.y, z: a.piece.z };
  return { x: a.x, y: a.y, z: a.z };
}

/** (plan 171 phase 2) G with the axe in my hands and a tree under it: "Timber!" */
export function builderKey(c: BuilderHost, e: KeyboardEvent): boolean {
  if (e.code !== "KeyG" || e.repeat || heldOf(c) !== "axe" || !hud.get().builder?.chop) return false;
  c.send("builder:shout", {});
  return true;
}

/** The left button with a tool in my hands: its swing (before the dark's own mousedown — a gun's). */
/** (plan 171 phase 5) the saw's feed lever under my hand: the button held */
let feeding = false;
let feedHooked = false;
export function builderMouse(c: BuilderHost, e: MouseEvent): boolean {
  if (e.button !== 0) return false;
  if (hud.get().builder?.mill) {
    const hh = hud.get();
    if (hh.build.on || hh.panel.kind || hh.menu || c.cars?.inCar()) return false;
    feeding = true;
    c.send("builder:feed", { on: true });
    if (!feedHooked) {
      feedHooked = true;
      const off = () => {
        if (!feeding) return;
        feeding = false;
        host?.send("builder:feed", { on: false });
      };
      window.addEventListener("mouseup", (u) => u.button === 0 && off());
      window.addEventListener("blur", off);
    }
    return true;
  }
  if (!isToolKind(heldOf(c))) return false;
  const h = hud.get();
  if (h.build.on || h.panel.kind || h.menu) return false;
  const onScene = !!document.pointerLockElement || e.target instanceof HTMLCanvasElement;
  if (!onScene || c.cars?.inCar()) return false;
  // (plan 154: held, it swings on — each swing a blow; let go, it stops)
  holding = true;
  if (!upHooked) {
    upHooked = true;
    window.addEventListener("mouseup", (u) => {
      if (u.button !== 0) return;
      holding = false;
      // (plan 171 phase 1: the axe let go — the blow, as hard as it was drawn)
      if (drawAt > 0 && host && heldOf(host) === "axe") builderSwingNow(host, performance.now() - drawAt);
      drawAt = 0;
      if (hud.get().builderDraw) hud.set({ builderDraw: 0 });
    });
    window.addEventListener("blur", () => {
      holding = false;
      drawAt = 0;
      if (hud.get().builderDraw) hud.set({ builderDraw: 0 });
    });
  }
  // (plan 171 phase 1, F1a: the axe is drawn back while the button's held and swung when it's let go)
  if (heldOf(c) === "axe") {
    if (performance.now() - swungAt >= SWING_MS) drawAt = performance.now();
    return true;
  }
  return builderSwingNow(c);
}
let holding = false;
let upHooked = false;
/** (plan 171 phase 1) since when the axe has been drawn back (0: it isn't) */
let drawAt = 0;
/** Each frame: the left button still held with a tool in my hands — the next swing when this one's through. */
function holdTick(c: BuilderHost) {
  if (!holding) return;
  const h = hud.get();
  if (!isToolKind(heldOf(c)) || h.build.on || h.panel.kind || h.menu || c.cars?.inCar()) {
    holding = false;
    return;
  }
  // (the axe: drawn, not swung on — the HUD's meter fills to a full draw)
  if (heldOf(c) === "axe") {
    if (drawAt > 0) {
      const k = Math.min(1, (performance.now() - drawAt) / DRAW.max);
      if (Math.abs(k - hud.get().builderDraw) > 0.04 || (k === 1 && hud.get().builderDraw !== 1))
        hud.set({ builderDraw: k });
    }
    return;
  }
  if (performance.now() - swungAt >= (heldOf(c) === "hammer" ? SWING_MS * HAMMER_HELD : SWING_MS + 20))
    builderSwingNow(c);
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
let b3Lang = false;
/** A few times a second: the pictures loaded when there's something to draw (the yard, the Row's sites near). */
export function builderTick(c: BuilderHost) {
  const self = hud.get().builder;
  const held = heldOf(c);
  // (plan 171 phase 2: the plumb line — which way the tree under my axe leans, from where I look at it; nothing once
  // my cuts have set its line)
  let lean: ReturnType<typeof hud.get>["builderLean"] = "";
  if (held === "axe" && self?.chop && !self.chop.set) {
    const [ci, cj] = self.chop.cell.split(",").map(Number);
    const look = lookYaw(c);
    if (look !== null) lean = leanSeen(leanOf(ci, cj), look);
  }
  if (hud.get().builderLean !== lean) hud.set({ builderLean: lean });
  const near = c.level === 0 && Math.hypot(c.me.x - SAW.x, c.me.y - SAW.y) < 160;
  if (c.tp && (near || self?.contract || isToolKind(held))) void ensure3d(c);
  // (the signs' words in the game's language)
  if (b3 && b3Lang !== pt()) {
    b3Lang = pt();
    b3.lang(b3Lang);
    b3.setSites(sites);
  } else if (b3 && !c.tp) {
    b3.dispose();
    b3 = null;
    offFrame?.();
    offFrame = null;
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
    const v = vid ? room.state.vehicles?.get(vid) : undefined;
    if (!v || !c.cars.driving()) return null;
    const key = String(v.obj || vid);
    const n = aboard[key] ?? 0;
    if (Math.abs(Number(v.v) || 0) > STOPPED * 0.6) return null;
    const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
    // (plan 154 F1a: a bed of bundles backed up to a site's pile)
    const tn = aboard[`t:${key}`] ?? 0;
    const site = tn > 0 ? siteNear(back.x, back.z, PILE_CAR) : null;
    if (site)
      return {
        objectId: `builder:deliver|${key}`,
        kind: "builder:deliver",
        label: P
          ? `Descarregar as tábuas na pilha · ${tn * BUNDLE}`
          : `Unload the planks onto the pile · ${tn * BUNDLE}`,
      };
    if (n <= 0 || !backBySaw(back)) return null;
    return {
      objectId: `builder:millload|${key}`,
      kind: "builder:millload",
      label: P ? `Serrar a carga · ${n} toras` : `Saw the load · ${n} logs`,
    };
  }
  // (plan 171 phase 13: my demolition's down — its rubble shovelled off the plot, a press a shovel)
  const dem = hud.get().builder?.contract;
  if (
    dem?.kind === "demolish" &&
    (dem.rubble ?? 0) > 0 &&
    dem.done >= dem.of &&
    Math.hypot(c.me.x - dem.x, c.me.y - dem.y) < 14
  )
    return {
      objectId: "builder:clear",
      kind: "builder:clear",
      label: P ? `Tirar o entulho · resta ${dem.rubble}` : `Shovel the rubble · ${dem.rubble} left`,
    };
  // (plan 171 phase 17: on duty, empty-handed by a stump — a sapling from the yard set in it)
  if (c.level === 0 && !me.held && c.G && hud.get().jobs.some((j) => j.job === "builder" && j.onDuty)) {
    const G = c.G;
    const cx = Math.floor(c.me.x / G.CHUNK);
    const cz = Math.floor(c.me.y / G.CHUNK);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!G.hasChunk(cx + dx, cz + dz)) continue;
        for (const st of G.stumpsIn(cx + dx, cz + dz)) {
          if (Math.hypot(st.x - c.me.x, st.z - c.me.y) > 1.8) continue;
          const cell = G.treeCellKey(st);
          if (plantedHere.has(cell)) continue;
          return {
            objectId: `builder:plant|${cell}`,
            kind: "builder:plant",
            label: P ? "Plantar uma muda no toco" : "Plant a sapling in the stump",
          };
        }
      }
  }
  if (c.level !== 0 && !isToolKind(String(me.held ?? ""))) return null;
  const held = String(me.held ?? "");
  const at = { x: c.me.x, y: c.me.y };
  const dSaw = Math.hypot(at.x - SAW.x, at.y - SAW.y);
  // (plan 154 F1a) a bundle of planks: onto a site's pile, or into a pickup's bed
  // (plan 171 phase 6: a bundle or a log brought to the yard's piles — sold, it's the yard's stock)
  if (
    (held === "load_timber" && Math.hypot(at.x - TIMBER_STACK.x, at.y - TIMBER_STACK.y) < TIMBER_STACK.r + 1.5) ||
    (held === "load_log" && Math.hypot(at.x - LOG_PILE.x, at.y - LOG_PILE.y) < 4)
  )
    return {
      objectId: "builder:sell",
      kind: "builder:sell",
      label:
        held === "load_log"
          ? P
            ? "Vender a tora ao pátio"
            : "Sell the log to the yard"
          : P
            ? "Vender o feixe ao pátio"
            : "Sell the bundle to the yard",
    };
  if (held === "load_timber") {
    if (siteNear(at.x, at.y, PILE_REACH))
      return {
        objectId: "builder:deliver",
        kind: "builder:deliver",
        label: P ? `Pôr as tábuas na pilha · ${BUNDLE}` : `Put the planks on the pile · ${BUNDLE}`,
      };
    const car = c.cars?.loadBackNear(BOOT_REACH);
    if (car && LOG_KINDS.includes(car.kind))
      return {
        objectId: `builder:load|${car.id}`,
        kind: "builder:load",
        label: P ? "Pôr o feixe na caçamba" : "Load the bundle",
      };
    return null;
  }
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
    // (plan 154 F1a) planks from my pack onto a site's pile; a bundle tied at the yard's stack
    const site = siteNear(at.x, at.y, PILE_REACH);
    if (site && site.need > site.pile)
      return {
        objectId: "builder:deliver",
        kind: "builder:deliver",
        label: P
          ? `Pôr tábuas na pilha · faltam ${site.need - site.pile}`
          : `Put planks on the pile · ${site.need - site.pile} wanted`,
      };
    if (Math.hypot(at.x - TIMBER_STACK.x, at.y - TIMBER_STACK.y) <= TIMBER_STACK.r)
      return {
        objectId: "builder:bundle",
        kind: "builder:bundle",
        label: P ? `Amarrar um feixe de tábuas · ${BUNDLE}` : `Tie a bundle of planks · ${BUNDLE}`,
      };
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
  if (aim.kind === "buck")
    return {
      objectId: `builder:swing|trunk:${aim.cell}`,
      kind: "builder:swing",
      label: `${P ? "Traçar" : "Buck"} · ${aim.label}`,
    };
  if (aim.kind === "roll")
    return {
      objectId: `builder:swing|roll:${aim.id}`,
      kind: "builder:swing",
      label: P ? "Rolar a tora" : "Roll the log",
    };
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

/** (plan 154) the building site whose pile is within `r` of (x, y), if any (a build's, not a demolition's) */
function siteNear(x: number, y: number, r: number): ServerMessages["builder:sites"][number] | null {
  for (const s of sites) {
    if (s.down) continue;
    const p = pileAt(s);
    if (Math.hypot(x - p.x, y - p.y) <= r) return s;
  }
  return null;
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
  else if (kind === "builder:deliver") c.send("builder:deliver", arg ? { car: arg } : {});
  else if (kind === "builder:bundle") c.send("builder:bundle", {});
  else if (kind === "builder:sell") c.send("builder:sell", {});
  else if (kind === "builder:clear") c.send("builder:clear", {});
  else if (kind === "builder:plant") {
    plantedHere.add(arg);
    c.send("builder:plant", { cell: arg });
  }
  return true;
}
