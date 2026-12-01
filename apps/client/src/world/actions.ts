import {
  ANIM,
  type ClientMessages,
  entry,
  face8,
  footprint,
  hangSpot,
  isSocial,
  liftFront,
  PIANO_STOOL,
  type Point,
  placedFootprint,
  quarterOf,
  reachOf,
  SOCIAL_MS,
  SOCIAL_REACH,
  seatDir,
  type WorldObjectDef,
} from "@yutopia/shared";
import { COMPUTER_REACH, computerAway } from "@yutopia/shared/computer";
import type { Place } from "@yutopia/shared/physics/place";
import { tr } from "@/lib/i18n";
import { type ActTarget, hud, toast } from "./store";

// The action queue, Sims-style: what you picked in the action menu, played out
// in order — walk up to it, do it, the next one. Moving yourself (keys, a
// click on the floor) drops the lot; each one can be cancelled from its chip.

export type Target = ActTarget;

export interface Queued {
  key: number;
  act: string;
  target: Target;
  title: string; // what it's done with (a thing's name, someone's name)
}

// What the queue needs from the world controller.
export interface ActionHost {
  me(): { x: number; y: number; yaw: number; a: number };
  /** the room has me focusing (the queue's Focus stops asking once it does) */
  focused?(): boolean;
  setFacing(yaw: number): void;
  grid(): Place;
  object(id: string): WorldObjectDef | undefined;
  person(sid: string): { x: number; y: number; uid: number; name: string } | undefined;
  pet(id: string): { x: number; y: number; name: string } | undefined;
  /** (plan 123) a placed NPC, where they're drawn */
  npc(id: string): { x: number; y: number; name: string } | undefined;
  walk(to: Point): boolean; // false: no way there
  walking(): boolean;
  stopWalking(): void;
  send<K extends keyof ClientMessages>(type: K, msg: ClientMessages[K]): void;
  activate(id: string): void; // what X does next to it
  machineBusy(): boolean; // a machine's still doing its thing
  busyFor(what: string, ms: number): void; // shown using something for a while
  playNote(id: string, n: number): void;
  openPanel(kind: string, objectId?: string): void;
  putDown(): void;
}

const REACH = 1.6; // close enough to use a thing (tiles from its footprint)
const PET_REACH = 2.6; // close enough to a pet (the server allows 3)
const MAX = 6;

// A little tune for "play a tune" (semitones from middle C, beats)
const TUNE: [number, number][] = [
  [0, 1],
  [4, 1],
  [7, 1],
  [12, 2],
  [11, 1],
  [7, 1],
  [9, 1],
  [5, 2],
  [4, 1],
  [2, 1],
  [0, 3],
];
const BEAT = 260;

interface Running {
  q: Queued;
  phase: "walk" | "do";
  // done yet? (checked every frame once it's started)
  done?: () => boolean;
  startedAt: number;
  tries: number;
  spot?: Point; // where to stand to use it (in front of it)
}

/** (plan 123) how near a placed NPC to do something with them (the server's: 2.2 m) */
const NPC_REACH = 2;
export class ActionQueue {
  private items: Queued[] = [];
  private cur: Running | null = null;
  private nextKey = 1;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private host: ActionHost) {}

  add(act: string, target: Target, title: string) {
    if (this.items.length >= MAX) return toast(tr("actQueueFull"), "warn");
    this.items.push({ key: this.nextKey++, act, target, title });
    this.publish();
  }

  // cancel one (the running one stops where it is)
  cancel(key: number) {
    if (this.cur?.q.key === key) this.stopCurrent();
    this.items = this.items.filter((q) => q.key !== key);
    this.publish();
  }

  clear() {
    if (!this.items.length && !this.cur) return;
    this.stopCurrent();
    this.items = [];
    this.publish();
  }

  get running(): boolean {
    return !!this.cur;
  }

  dispose() {
    for (const t of this.timers) clearTimeout(t);
  }

  private stopCurrent() {
    if (this.cur?.phase === "walk") this.host.stopWalking();
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.cur = null;
  }

  private publish() {
    hud.set({
      queue: this.items.map((q) => ({
        key: q.key,
        act: q.act,
        title: q.title,
        target: q.target,
        running: this.cur?.q.key === q.key,
      })),
    });
  }

  private finish() {
    const key = this.cur?.q.key;
    this.cur = null;
    this.items = this.items.filter((q) => q.key !== key);
    this.publish();
  }

  // every frame
  tick(now: number) {
    if (!this.cur) {
      const next = this.items[0];
      if (!next) return;
      this.cur = { q: next, phase: "walk", startedAt: now, tries: 0 };
      this.publish();
      if (!this.approach(this.cur)) {
        toast(tr("actCantReach"), "warn");
        return this.finish();
      }
    }
    const c = this.cur;
    if (c.phase === "walk") {
      if (this.host.walking()) return;
      // (tried again and still a step short of its front — someone on the spot: Vortex hovering by you — but near
      // enough to use it: used from here, not given up as out of reach)
      const short = c.tries >= 1 && c.q.target.type === "object" && this.nearEnough(c.q);
      if (!this.inReach(c.q) && !short) {
        // the way changed (someone moved): try again, a couple of times
        if (++c.tries > 2 || !this.approach(c)) {
          toast(tr("actCantReach"), "warn");
          return this.finish();
        }
        return;
      }
      c.phase = "do";
      c.startedAt = now;
      c.done = this.perform(c.q) ?? undefined;
      if (!c.done) return this.finish();
      return;
    }
    // give up on anything that never ends (a minute is plenty)
    if (c.done?.() || now - c.startedAt > 60_000) this.finish();
  }

  // ── where to stand ──────────────────────────────────────────────────────
  private approach(c: Running): boolean {
    const t = c.q.target;
    const h = this.host;
    const me = h.me();
    if (t.type === "self") return true;
    if (t.type === "pet") {
      const p = h.pet(t.id);
      if (!p) return false;
      if (this.inReach(c.q)) return true;
      const spot = besideOf(h.grid(), p, me);
      return !!spot && h.walk(spot);
    }
    if (t.type === "npc") {
      const p = h.npc(t.id);
      if (!p) return false;
      if (this.inReach(c.q)) return true;
      const spot = besideOf(h.grid(), p, me);
      return !!spot && h.walk(spot);
    }
    if (t.type === "person") {
      const p = h.person(t.sid);
      if (!p) return false;
      if (this.inReach(c.q)) return true;
      // next to them: the open tile beside them nearest to me
      const reach = isSocial(c.q.act) ? SOCIAL_REACH[c.q.act] : 1.6;
      if (reach > 3) {
        // a wave: just come within sight
        const k = (Math.hypot(p.x - me.x, p.y - me.y) - reach + 1) / Math.hypot(p.x - me.x, p.y - me.y);
        return h.walk({ x: me.x + (p.x - me.x) * k, y: me.y + (p.y - me.y) * k });
      }
      const spot = besideOf(h.grid(), p, me);
      return !!spot && h.walk(spot);
    }
    const o = h.object(t.id);
    if (!o) return false;
    if (c.q.act === "sit" || c.q.act === "work" || c.q.act === "focus") {
      if (this.inReach(c.q)) return true;
      const seat = seatFor(h.grid(), o, me);
      return !!seat && h.walk(seat);
    }
    // a computer: the seat at its desk (sitting down to it), else stand at it
    if (c.q.act === "useComputer") {
      if (this.inReach(c.q)) return true;
      c.spot ??= seatFor(h.grid(), o, me) ?? frontOf(h.grid(), o) ?? undefined;
      return !!c.spot && h.walk(c.spot);
    }
    // in front of it, like you'd stand to use it
    c.spot ??= frontOf(h.grid(), o) ?? undefined;
    if (!c.spot) return false;
    return this.inReach(c.q, c.spot) || h.walk(c.spot);
  }

  private nearEnough(q: Queued): boolean {
    if (q.target.type !== "object") return false;
    const o = this.host.object(q.target.id);
    return !!o && within(o, this.host.me(), REACH);
  }

  private inReach(q: Queued, spot = this.cur?.spot): boolean {
    const h = this.host;
    const me = h.me();
    if (q.target.type === "self") return true;
    if (q.target.type === "pet") {
      const p = h.pet(q.target.id);
      return !!p && Math.hypot(p.x - me.x, p.y - me.y) <= PET_REACH;
    }
    if (q.target.type === "npc") {
      const p = h.npc(q.target.id);
      if (!p) return false;
      const act = q.act.replace(/^npc_/, "");
      return Math.hypot(p.x - me.x, p.y - me.y) <= (act === "wave" ? 6 : NPC_REACH);
    }
    if (q.target.type === "person") {
      const p = h.person(q.target.sid);
      if (!p) return false;
      const reach = isSocial(q.act) ? SOCIAL_REACH[q.act] : 1.6;
      return Math.hypot(p.x - me.x, p.y - me.y) <= reach - 0.1;
    }
    const o = h.object(q.target.id);
    if (!o) return false;
    if (q.act === "sit" || q.act === "work" || q.act === "focus") {
      const seat = h.grid().seatAt(me.x, me.y);
      return !!seat && (q.act === "sit" ? within(o, me, 0.2) : within(o, me, 1.5));
    }
    if (q.act === "useComputer") {
      if (spot) return Math.hypot(spot.x - me.x, spot.y - me.y) < 0.45;
      return computerAway(o, me) <= COMPUTER_REACH - 0.2;
    }
    // at its front (or, with nowhere in front to stand, near enough)
    if (spot) return Math.hypot(spot.x - me.x, spot.y - me.y) < 0.45;
    return within(o, me, REACH);
  }

  // ── doing it: returns when it's done, or null when it's done already ─────
  private perform(q: Queued): (() => boolean) | null {
    const h = this.host;
    const me = h.me();
    const later = (ms: number) => {
      const until = performance.now() + ms;
      return () => performance.now() > until;
    };
    if (q.target.type === "pet") {
      const p = h.pet(q.target.id);
      if (!p) return null;
      h.setFacing(face8(p.x - me.x, p.y - me.y, me.yaw));
      const id = q.target.id;
      // care by hand, a toy, a lesson, a trick, a battle (shared/pets.ts)
      if (q.act === "petpet" || q.act === "snack" || q.act === "water") {
        h.send("pet:care", { id, what: q.act === "petpet" ? "pet" : q.act });
        return later(q.act === "petpet" ? 1600 : 2400);
      }
      if (q.act.startsWith("play_")) {
        h.send("pet:play", { id, toy: q.act.slice(5) as never });
        return later(1200);
      }
      if (q.act.startsWith("teach_")) {
        h.send("pet:teach", { id, trick: q.act.slice(6) as never });
        return later(1200);
      }
      if (q.act.startsWith("trick_")) {
        h.send("pet:cmd", { id, cmd: "trick", trick: q.act.slice(6) as never });
        return later(1200);
      }
      if (q.act === "challenge") {
        const mine = hud.get().pets.find((x) => x.mine && x.alive && !x.battle);
        if (mine) h.send("pet:challenge", { id, mine: mine.id });
        return null;
      }
      return null;
    }
    if (q.target.type === "npc") {
      // (plan 123) done with a placed NPC: the server weighs it, they answer — a together act takes its while
      const p = h.npc(q.target.id);
      if (!p) return null;
      h.setFacing(face8(p.x - me.x, p.y - me.y, me.yaw));
      const act = q.act.replace(/^npc_/, "");
      h.send("npc:act", { id: q.target.id, act });
      return later(isSocial(act) ? SOCIAL_MS[act] : 1200);
    }
    if (q.target.type === "person") {
      const p = h.person(q.target.sid);
      if (!p) return null;
      h.setFacing(face8(p.x - me.x, p.y - me.y, me.yaw));
      if (isSocial(q.act)) {
        h.send("social", { to: q.target.sid, act: q.act });
        return later(SOCIAL_MS[q.act]);
      }
      if (q.act === "follow") hud.set({ following: p.uid });
      if (q.act === "profile") hud.set({ inspect: p.uid });
      return null;
    }
    if (q.target.type === "self") {
      if (q.act === "putDown") h.putDown();
      if (q.act === "unfocus") h.send("focus", { on: false });
      return null;
    }
    const o = h.object(q.target.id);
    if (!o) return null;
    const id = o.id;
    // face it
    // (seated at a computer: the seat already faces the desk)
    const seatedAt = q.act === "useComputer" && !!h.grid().seatAt(me.x, me.y);
    if (q.act !== "sit" && q.act !== "work" && q.act !== "focus" && !seatedAt) {
      const { w, h: d } = placedFootprint(o);
      // (wall things: the spot on the wall they hang on)
      // (a walk-in closet: stood in its middle, the back run's clothes)
      const [bx, by] = o.kind === "walkin_closet" ? FRONT[quarterOf(o) % 4] : [0, 0];
      const at = entry(o.kind).wall ? hangSpot(o, 0) : { x: o.x + w / 2 - bx, y: o.y + d / 2 - by };
      const dx = at.x - me.x;
      const dy = at.y - me.y;
      if (Math.hypot(dx, dy) > 0.2) h.setFacing(face8(dx, dy, me.yaw));
    }
    switch (q.act) {
      case "sit":
        return null; // sitting happens by standing on the seat
      case "work":
        return null;
      case "focus": {
        // once I've sat down (the room only lets you focus while seated) — a few times over a
        // second: sat down here before the room has me seated, the first is turned down
        let sentAt = 0;
        let sent = 0;
        return () => {
          if (h.me().a !== ANIM.sit) return false;
          if (sent && h.focused?.()) return true;
          const now = performance.now();
          if (now - sentAt < 300) return false;
          sentAt = now;
          h.send("focus", { on: true });
          return ++sent >= 4;
        };
      }
      case "unfocus":
        h.send("focus", { on: false });
        return null;
      case "brew":
      case "pour":
      case "buy":
      case "pourCocoa":
      case "makeTea":
      case "scoopIceCream":
        h.activate(id);
        // the machine's moment, then the drink lands in the hand
        return () => !h.machineBusy();
      case "lightOn":
      case "lightOff":
        h.send("lamp:set", { id, on: q.act === "lightOn" });
        return null;
      case "openPresent":
      case "wrapGift":
        h.activate(id);
        return null;
      case "fillFood":
      case "fillWater":
        // the bowl fills (the room redraws it with its portions)
        h.send("pet:bowl", { id });
        return later(600);
      case "takeBall":
      case "takeFrisbee":
      case "takeRope":
      case "takeFeather":
      case "takeLaser":
        h.send("toy:take", { id, toy: q.act.slice(4).toLowerCase() as never });
        return later(500);
      case "roomLightsOn":
      case "roomLightsOff":
        h.send("lights:room", { id, on: q.act === "roomLightsOn" });
        return null;
      case "musicOn":
      case "musicOff":
        h.send("radio:set", { id, playing: q.act === "musicOn" });
        return null;
      // (plan 138) at a wardrobe: the server's ok opens the Create-a-Sim screen; an outfit's picker at once — done when
      // it's closed again
      case "changeLook":
      case "wearOutfit": {
        // (either way the wardrobe's taken first — its doors open, one at a time — the server's ok opens which)
        h.send("wardrobe:use", { id, open: q.act === "changeLook" ? "look" : "outfits" });
        let opened = false;
        const since = performance.now();
        return () => {
          const open = !!hud.get().panel.kind;
          opened ||= open;
          return (opened && !open) || (!opened && performance.now() - since > 2500);
        };
      }
      case "doorOpen":
      case "doorClose":
      case "doorLock":
      case "doorUnlock": {
        const state = q.act === "doorClose" ? "closed" : q.act === "doorLock" ? "locked" : "open";
        h.send("door:set", { id, state: q.act === "doorUnlock" ? "closed" : state });
        return null;
      }
      case "tune": {
        // a little tune on the piano, heard by everyone
        let at = 0;
        for (const [n, beats] of TUNE) {
          this.timers.push(setTimeout(() => h.playNote(id, n), at));
          at += beats * BEAT;
        }
        h.busyFor("piano", at + 300);
        return later(at + 400);
      }
      default: {
        // play / open: the thing's panel, done when it's closed again
        h.activate(id);
        let opened = false;
        const since = performance.now();
        return () => {
          const open = !!hud.get().panel.kind;
          opened ||= open;
          return (opened && !open) || (!opened && performance.now() - since > 1500);
        };
      }
    }
  }
}

// Within `r` tiles of a thing's footprint.
function within(o: WorldObjectDef, p: Point, r: number) {
  return reachOf(o, p) <= r;
}

// Where to stand to use a thing: just in front of it (things face +y at rot
// 0, then +x, −y, −x; wall things are used from the floor in front of them).
const FRONT: [number, number][] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
];
const CLOSE = new Set(["whiteboard", "coffee", "water", "vending", "piano"]);
function frontOf(grid: Place, o: WorldObjectDef): Point | null {
  const { w, h } = placedFootprint(o);
  if (o.kind === "elevator") {
    const at = liftFront(o, 0.6);
    return grid.fits(at.x, at.y) ? at : grid.nearestOpen(at.x, at.y, 2);
  }
  // (plan 62: what the hands go to, stood up close to — a whiteboard written on, a machine's button,
  // the piano's keys; a thing on a desk just clear of the desk's edge)
  const close = CLOSE.has(entry(o.kind).interact ?? "");
  if (entry(o.kind).wall) {
    const at = hangSpot(o, close ? 0.4 : 0.5);
    return grid.fits(at.x, at.y) ? at : grid.nearestOpen(at.x, at.y, 3);
  }
  const [fx, fy] = FRONT[quarterOf(o) % 4];
  // (plan 138: a walk-in closet is stood in — in the aisle between its back run and its bench, just short of its
  // middle toward the back, facing the clothes)
  if (o.kind === "walkin_closet") {
    const x = o.x + w / 2 - fx * 0.05;
    const y = o.y + h / 2 - fy * 0.05;
    return grid.fits(x, y) ? { x, y } : grid.nearestOpen(x, y, 1);
  }
  // (the piano: behind its stool, out in front of it — PIANO_STOOL; she's drawn sat on it to play)
  const out = entry(o.kind).onSurface
    ? 0.23
    : o.kind === "piano"
      ? PIANO_STOOL[1] + 0.15 + 0.24 - h
      : close
        ? 0.26
        : 0.5;
  const x = o.x + w / 2 + fx * (w / 2 + out);
  const y = o.y + h / 2 + fy * (h / 2 + out);
  // a wide thing (a piano, a counter): its middle, else along its front
  return grid.fits(x, y) ? { x, y } : grid.nearestOpen(x, y, 2);
}

// The seat to sit on: the thing's own (a chair, the nearest place on a bench),
// or for a desk the chair at it nearest to me — walked to just in front of it,
// on its tile (plan 62: sitting down goes back onto it from there, not stood in it).
const SEAT_FRONT = 0.36;
function seatFor(grid: Place, o: WorldObjectDef, me: Point): Point | null {
  const { w, h } = footprint(o.kind, quarterOf(o));
  const pad = entry(o.kind).seat ? 0 : 1;
  let best: Point | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (let y = o.y - pad; y < o.y + h + pad; y++)
    for (let x = o.x - pad; x < o.x + w + pad; x++) {
      const seat = grid.seatAt(x + 0.5, y + 0.5);
      if (!seat) continue;
      // (its front: the way a sitter faces — server `seatFacing`)
      const [fx, fy] = seatDir(seat);
      // (a desk's chair has the desk there: its middle, then)
      const front = { x: x + 0.5 + fx * SEAT_FRONT, y: y + 0.5 + fy * SEAT_FRONT };
      const at = grid.fits(front.x, front.y) ? front : { x: x + 0.5, y: y + 0.5 };
      const d = Math.hypot(at.x - me.x, at.y - me.y);
      if (d < bestD) {
        bestD = d;
        best = at;
      }
    }
  return best;
}

// An open tile right beside someone, the one nearest to me.
function besideOf(grid: Place, p: Point, me: Point): Point | null {
  const tx = Math.floor(p.x);
  const ty = Math.floor(p.y);
  let best: Point | null = null;
  let bestD = Number.POSITIVE_INFINITY;
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const x = tx + dx + 0.5;
    const y = ty + dy + 0.5;
    if (!grid.fits(x, y)) continue;
    const d = Math.hypot(x - me.x, y - me.y);
    if (d < bestD) {
      bestD = d;
      best = { x, y };
    }
  }
  return best;
}
