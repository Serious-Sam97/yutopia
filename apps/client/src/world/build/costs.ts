import { type ClientMessages, isOpening } from "@yutopia/shared";
import {
  type Bill,
  billTotal,
  costed,
  billPrice,
  hammerMs,
  MATERIALS,
  NO_BILL,
  payFor,
  roofBill,
  slabBill,
  thingBill,
  wallBill,
} from "@yutopia/shared/builder";
import { rankOf } from "@yutopia/shared/jobs";
import type { Roof, Structure } from "@yutopia/shared/structure";
import { lang } from "@/lib/i18n";
import type { WorldController } from "../controller";
import type { PolyGhost, SegGhost } from "../model";
import { hud, toast } from "../store";
import { buildSound } from "./sounds";

// (plan 148 F2/F4a) Building's costs in build mode, when the Economy has them on (admin Economy, off by default —
// `builder:costs`): the ghost under the pointer priced (its materials, the § for what's not in my pockets — hud
// .buildCost, BuildMode's chip), and a placed piece (a wall, a floor, a roof, a door or window put in) kept a ghost
// while it's hammered — 1–3 s by its size, a builder's quicker by rank — then sent; the server charges it (features
// /builder.ts chargeEdit/chargeThing) and says why not. Refused here first when plainly short. Costs off, or an admin
// (who builds free): nothing of this — everything as before.

type W = Pick<WorldController, "structure" | "room" | "model" | "level">;
type Model = NonNullable<WorldController["model"]>;
type Held = { segs: SegGhost[]; polys: PolyGhost[]; bill: Bill; ms: number; send: () => void };

const DEFAULT_WALL_H = 2.9;
const sumInto = (a: Bill, b: Bill) => {
  for (const m of MATERIALS) a[m] += b[m];
};

/** What a build view message puts up (its bill): walls, floors, roofs added or made bigger, a door or window put in. */
export function msgBill(type: keyof ClientMessages, msg: unknown, st: Structure | null): Bill {
  const out = { ...NO_BILL };
  if (type === "struct:walls") {
    const m = msg as ClientMessages["struct:walls"];
    for (const w of m.add ?? [])
      sumInto(out, wallBill({ a: w.a, b: w.b, height: w.height ?? DEFAULT_WALL_H, front: w.front, style: w.style }));
    for (const s of m.set ?? []) {
      const was = st?.walls.find((q) => q.id === s.id);
      if (!was || was.shell) continue;
      const nb = wallBill({ ...was, height: s.height ?? was.height, front: s.front ?? was.front });
      const ob = wallBill(was);
      for (const k of MATERIALS) out[k] += Math.max(0, nb[k] - ob[k]);
    }
  } else if (type === "struct:slabs") {
    const m = msg as ClientMessages["struct:slabs"];
    for (const s of m.add ?? [])
      if (s.top !== "g") sumInto(out, slabBill({ outline: s.outline, holes: s.holes ?? [] }));
  } else if (type === "struct:roofs") {
    const m = msg as ClientMessages["struct:roofs"];
    for (const r of m.add ?? []) sumInto(out, roofBill({ outline: r.outline, kind: r.kind }));
  } else if (type === "obj:put") {
    const m = msg as ClientMessages["obj:put"];
    // (a new door or window — not one moved)
    if (!m.id && isOpening(m.kind)) {
      const b = thingBill(m.kind);
      if (b) sumInto(out, b);
    }
  }
  return out;
}
/** The ghosts a held message keeps showing while it's hammered. */
function msgGhosts(type: keyof ClientMessages, msg: unknown): { segs: SegGhost[]; polys: PolyGhost[] } {
  if (type === "struct:walls") {
    const m = msg as ClientMessages["struct:walls"];
    return {
      segs: (m.add ?? []).map((w) => ({
        a: w.a,
        b: w.b,
        h: w.height ?? DEFAULT_WALL_H,
        ok: true,
        mat: w.front,
        ...(w.thick ? { t: w.thick } : {}),
      })),
      polys: [],
    };
  }
  if (type === "struct:slabs" || type === "struct:roofs") {
    const m = msg as { add?: { outline: [number, number][]; holes?: [number, number][][] }[] };
    return { segs: [], polys: (m.add ?? []).map((s) => ({ pts: s.outline, holes: s.holes, ok: true, closed: true })) };
  }
  return { segs: [], polys: [] };
}

export class BuildCosts {
  private held: Held[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private model: Model | null = null;
  private orig: { seg: Model["setSegGhosts"]; poly: Model["setPolyGhosts"] } | null = null;
  private lastSegs: SegGhost[] = [];
  private lastPolys: PolyGhost[] = [];
  private segBill: Bill = { ...NO_BILL };
  private polyBill: Bill = { ...NO_BILL };

  constructor(private readonly w: W) {}

  /** The Economy's build costs, if they're on for me. */
  private costs() {
    const c = hud.get().builderCosts?.build;
    if (!c?.on || (!c.materials && !c.money)) return null;
    const room = this.w.room;
    const me = room?.state.players.get(room.sessionId);
    if (me?.admin) return null;
    return c;
  }
  private builder(): { is: boolean; rank: number } {
    const j = hud.get().jobs.find((q) => q.job === "builder" && q.hired);
    return { is: !!j, rank: j ? rankOf(j.xp) : 0 };
  }
  private have(): Bill {
    const n = hud.get().lamp.counts ?? {};
    return { planks: n.planks ?? 0, bricks: n.bricks ?? 0, glass: n.glass ?? 0 };
  }
  private cash(): number {
    const m = hud.get().money;
    return (m?.cash ?? 0) + (m?.bank ?? 0);
  }

  // ── the ghosts: held ones kept on show, the one under the pointer priced ──
  /** Hooks the view's ghost setters (once per model): what the tools show, and what's held besides. */
  hook() {
    const m = this.w.model;
    if (!m || m === this.model) return;
    this.unhook();
    this.model = m;
    this.orig = { seg: m.setSegGhosts.bind(m), poly: m.setPolyGhosts.bind(m) };
    m.setSegGhosts = (list, marks) => {
      this.lastSegs = list;
      this.segBill = this.priceSegs(list);
      this.chip();
      this.orig?.seg([...list, ...this.held.flatMap((h) => h.segs)], marks);
    };
    m.setPolyGhosts = (list, marks) => {
      this.lastPolys = list;
      this.polyBill = this.pricePolys(list);
      this.chip();
      this.orig?.poly([...list, ...this.held.flatMap((h) => h.polys)], marks);
    };
  }
  private unhook() {
    if (this.model && this.orig) {
      // (the instance's own setters gone: the class's again)
      delete (this.model as Partial<Model>).setSegGhosts;
      delete (this.model as Partial<Model>).setPolyGhosts;
    }
    this.model = null;
    this.orig = null;
  }
  private reshow() {
    this.orig?.seg([...this.lastSegs, ...this.held.flatMap((h) => h.segs)]);
    this.orig?.poly([...this.lastPolys, ...this.held.flatMap((h) => h.polys)]);
  }
  private priceSegs(list: readonly SegGhost[]): Bill {
    const b = hud.get().build;
    const out = { ...NO_BILL };
    if (!this.costs() || b.tool !== "walls" || b.wallMode !== "build") return out;
    for (const s of list) {
      if (s.remove) continue;
      const front = s.mat ?? (b.brush.startsWith("w:") ? b.brush.slice(2) : "p");
      sumInto(out, wallBill({ a: s.a, b: s.b, height: s.h || DEFAULT_WALL_H, front }));
    }
    return out;
  }
  private pricePolys(list: readonly PolyGhost[]): Bill {
    const b = hud.get().build;
    const out = { ...NO_BILL };
    if (!this.costs() || b.tool !== "walls" || (b.wallMode !== "floors" && b.wallMode !== "roof")) return out;
    for (const p of list) {
      if (p.remove || !p.closed || p.pts.length < 3) continue;
      if (b.wallMode === "roof") sumInto(out, roofBill({ outline: p.pts, kind: b.roofKind as Roof["kind"] }));
      else if (p.top !== "g") sumInto(out, slabBill({ outline: p.pts, holes: p.holes ?? [] }));
    }
    return out;
  }
  /** The chip's: what the ghost under the pointer costs me (its materials as the Economy has them, the § for the rest). */
  private chip() {
    const c = this.costs();
    const bill = { ...NO_BILL };
    sumInto(bill, this.segBill);
    sumInto(bill, this.polyBill);
    if (!c || billTotal(bill) <= 0) {
      if (hud.get().buildCost) hud.set({ buildCost: null });
      return;
    }
    const me = this.builder();
    const r = payFor(c, bill, this.have(), this.cash(), me.is);
    const next =
      typeof r === "string"
        ? { bill: costed(c, bill, me.is), money: billPrice(c, costed(c, bill, me.is)), why: r }
        : { bill: costed(c, bill, me.is), money: r.money, why: null };
    const cur = hud.get().buildCost;
    if (cur && JSON.stringify(cur) === JSON.stringify(next)) return;
    hud.set({ buildCost: next });
  }
  /** A thing in hand to put (a door or window): its price on the chip. */
  thing(kind: string | null) {
    this.hook();
    const c = this.costs();
    const b = kind && isOpening(kind) ? thingBill(kind) : null;
    this.polyBill = { ...NO_BILL };
    this.segBill = b && c ? b : { ...NO_BILL };
    this.chip();
  }

  // ── a placed piece: hammered, then sent ──
  /** Whether a build message is held here (hammered first) or refused; false: sent as ever. */
  hold(type: keyof ClientMessages, msg: unknown, send: () => void): boolean {
    this.hook();
    const c = this.costs();
    if (!c) return false;
    const bill = msgBill(type, msg, this.w.structure ?? null);
    if (billTotal(bill) <= 0) return false;
    const me = this.builder();
    // (what's already held is spent first)
    const have = this.have();
    let cash = this.cash();
    for (const h of this.held) {
      const r0 = payFor(c, h.bill, have, cash, me.is);
      if (typeof r0 === "string") continue;
      for (const m of MATERIALS) have[m] -= r0.take[m];
      cash -= r0.money;
    }
    const r = payFor(c, bill, have, cash, me.is);
    if (typeof r === "string") {
      toast(lang() === "pt" ? `Não dá para construir: ${r}` : `Can't build: ${r}`, "warn");
      return true;
    }
    const ms = hammerMs(bill, me.is ? me.rank : 0);
    const g = msgGhosts(type, msg);
    this.held.push({ segs: g.segs, polys: g.polys, bill, ms, send });
    this.reshow();
    if (!this.timer) this.next();
    return true;
  }
  private next() {
    const h = this.held[0];
    if (!h) {
      this.timer = null;
      hud.set({ buildHammer: null });
      return;
    }
    const now = Date.now();
    hud.set({ buildHammer: { at: now, until: now + h.ms } });
    buildSound("select");
    this.timer = setTimeout(() => {
      this.held.shift();
      h.send();
      buildSound("drop");
      this.reshow();
      this.next();
    }, h.ms);
  }
  /** Leaving build mode: what's still being hammered is sent at once (paid for already in the server's eyes — it
   *  charges as it comes), the chip and the hooks gone. */
  dispose(flush = true) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const left = this.held.splice(0);
    if (flush) for (const h of left) h.send();
    hud.set({ buildCost: null, buildHammer: null });
    this.lastSegs = [];
    this.lastPolys = [];
    this.unhook();
  }
}
