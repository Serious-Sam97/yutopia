"use client";

import type { ServerMessages } from "@yutopia/shared";
import type { GpsFriend } from "@yutopia/shared/phone";
import { offRoute, type Place, type RouteMode, route, routeOver } from "@yutopia/shared/route";
import { grounds, loadGrounds } from "../grounds-load";
import { hud } from "../store";
import type { Phone } from ".";
import { ui } from "./sounds";
import { type GpsTarget, type GpsView, phone } from "./store";

// The GPS (docs/plan/37-the-gps.md): where I'm going and the route there,
// followed as I go (off it by more than a little: a new one), arriving; the
// contacts sharing where they are (asked for while the map's open or I'm on my
// way to one of them); and whether I share (my phone's setting, told to the world).

const OFF = { foot: 14, car: 22 }; // m off the route: route again
const THERE = { foot: 7, car: 14 }; // m from the end: arrived
const TICK_MS = 250;
const ASK_MS = 1000; // the friends' positions, while they're wanted
const SHARE_MS = 20_000; // my sharing, said again (the world forgets it when I leave)

export class Gps {
  private tickAt = 0;
  private askAt = 0;
  private shareAt = 0;
  private routedAt = 0;
  private shared: boolean | null = null;
  private friendAt: [number, number] | null = null; // where the friend I'm going to was when I last routed
  private guide: import("./gps-guide").Guide | null = null;
  private guideLoading = false;

  private off: (() => void) | null = null;
  private wpSeen: unknown = undefined;

  constructor(private readonly ph: Phone) {
    // (plan 173: one waypoint) the HUD's — the jobs' buttons, the pause map, the wheel's — is my target and mine is
    // it; kept over a reload with the way and the map's turn
    const saved = readSaved();
    if (saved) this.set({ mode: saved.mode, northUp: saved.northUp });
    const wp = hud.get().lamp.waypoint;
    // (one saved before the HUD's were left out: not brought back)
    // (mine, under its own key: the HUD's waypoint follows it)
    if (!wp && saved?.target && !adopted(saved.target as GpsTarget))
      this.go(saved.target as GpsTarget, saved.mode, true);
    else this.fromWaypoint();
    this.off = hud.subscribe(() => this.fromWaypoint());
  }

  destroy() {
    this.off?.();
    this.off = null;
    this.guide?.destroy();
    this.guide = null;
  }

  private set(patch: Partial<GpsView>, arrivedAt = false) {
    const was = phone.get().gps;
    phone.set((s) => ({ gps: { ...s.gps, ...patch } }));
    const now = phone.get().gps;
    // (arrived at a waypoint the HUD gave: mine ends, the HUD's stays — a job keeps its marker till it's done)
    if (now.target !== was.target && !(arrivedAt && was.target && adopted(was.target))) this.toWaypoint(now.target);
    if (now.target !== was.target || now.mode !== was.mode || now.northUp !== was.northUp) save(now);
  }
  // mine → the HUD's (unless it says the same already)
  private toWaypoint(t: GpsTarget | null) {
    const wp = hud.get().lamp.waypoint;
    if (!t ? !wp : !!wp && wp.x === t.p[0] && wp.y === t.p[1] && wp.name === t.name) return;
    const next = t ? wpOf(t) : null;
    this.wpSeen = next;
    hud.set((h) => ({ lamp: { ...h.lamp, waypoint: next } }));
  }
  // the HUD's → mine
  private fromWaypoint() {
    const wp = hud.get().lamp.waypoint;
    if (wp === this.wpSeen) return;
    this.wpSeen = wp;
    const t = phone.get().gps.target;
    if (!wp) {
      if (t) this.set({ target: null, route: null, at: 0, next: 1, rerouting: false, noRoute: false });
      return;
    }
    if (t && t.p[0] === wp.x && t.p[1] === wp.y && t.name === wp.name) return;
    this.go({ key: `wp:${wp.x},${wp.y}`, name: wp.name, p: [wp.x, wp.y] }, phone.get().gps.mode, true);
  }
  private where(): [number, number] {
    const w = this.ph.ctl.gpsWhere();
    return [w.x, w.z];
  }

  // ── going somewhere ──────────────────────────────────────────────────────
  go(target: GpsTarget, mode: RouteMode = phone.get().gps.mode, quiet = false) {
    this.set({ target, mode, arrived: 0, at: 0, next: 1 });
    this.friendAt = target.friend ? target.p : null;
    if (!quiet) ui("tap", 0.5);
    // (the Grounds, loaded for the world: the routes go over them)
    void loadGrounds().then(() => this.reroute());
  }
  goPlace(p: Place, mode?: RouteMode) {
    this.go({ key: p.key, name: p.name, p: p.p }, mode);
  }
  goFriend(f: GpsFriend, mode?: RouteMode) {
    this.go({ key: `f:${f.uid}`, name: f.name, p: [f.x, f.z], friend: f.uid }, mode);
  }
  setMode(mode: RouteMode) {
    if (phone.get().gps.mode === mode) return;
    this.set({ mode });
    if (phone.get().gps.target) this.reroute();
  }
  end() {
    this.set({ target: null, route: null, at: 0, next: 1, rerouting: false, noRoute: false });
  }
  toggleNorth() {
    this.set({ northUp: !phone.get().gps.northUp });
  }

  private reroute() {
    const g = phone.get().gps;
    const G = grounds();
    if (!g.target || !G) return;
    routeOver(G);
    this.routedAt = Date.now();
    const r = route(this.where(), g.target.p, g.mode);
    this.set({ route: r, at: 0, next: 1, rerouting: false, noRoute: !r });
  }

  // ── every frame (a few times a second) ───────────────────────────────────
  frame() {
    const now = Date.now();
    if (now - this.tickAt < TICK_MS) return;
    this.tickAt = now;
    this.share(now);
    this.ask(now);
    this.follow(now);
    this.drawGuide();
  }

  private follow(now: number) {
    const g = phone.get().gps;
    if (g.arrived && now - g.arrived > 4000) {
      this.set({ arrived: 0 });
      if (g.target && !g.route) this.set({ target: null }, adopted(g.target));
    }
    if (!g.target) return;
    // a friend moves: the route follows them (now and then)
    if (g.target.friend) {
      const f = g.friends.find((x) => x.uid === g.target?.friend);
      if (
        f &&
        this.friendAt &&
        Math.hypot(f.x - this.friendAt[0], f.z - this.friendAt[1]) > 10 &&
        now - this.routedAt > 3000
      ) {
        this.friendAt = [f.x, f.z];
        this.set({ target: { ...g.target, p: [f.x, f.z] } });
        return this.reroute();
      }
    }
    const r = g.route;
    const me = this.where();
    if (!r) {
      // no way there yet (a car where no road goes): try again now and then
      if (now - this.routedAt > 5000) this.reroute();
      return;
    }
    const end = r.pts[r.pts.length - 1];
    if (Math.hypot(me[0] - end[0], me[1] - end[1]) < THERE[g.mode]) {
      this.set({ arrived: now, route: null, target: null, rerouting: false }, true);
      ui("connect", 0.7);
      return;
    }
    const o = offRoute(r, me);
    if (o.d > OFF[g.mode]) {
      if (!g.rerouting) this.set({ rerouting: true });
      if (now - this.routedAt > 1500) this.reroute();
      return;
    }
    const at = Math.max(g.at, o.at);
    let next = 1;
    while (next < r.steps.length - 1 && r.steps[next].at < at + 2) next++;
    if (Math.abs(at - g.at) > 0.5 || next !== g.next || g.rerouting) this.set({ at, next, rerouting: false });
  }

  // ── friends ──────────────────────────────────────────────────────────────
  // (wanted while the GPS is on screen, or I'm on my way to one)
  private ask(now: number) {
    const p = phone.get();
    const top = p.stack[p.stack.length - 1];
    const want = (p.open && top?.app === "maps") || !!p.gps.target?.friend;
    if (!want || now - this.askAt < ASK_MS) return;
    this.askAt = now;
    this.ph.ctl.send("gps:friends", {});
  }
  onFriends(m: ServerMessages["gps:friends"]) {
    this.set({ friends: m.friends });
  }

  // my sharing: told to the world when it changes, and now and then (it forgets me when I leave)
  private share(now: number) {
    const p = phone.get();
    if (!p.settingsLoaded) return;
    const on = p.settings.shareLocation;
    if (on === this.shared && (!on || now - this.shareAt < SHARE_MS)) return;
    this.shared = on;
    this.shareAt = now;
    this.ph.ctl.send("gps:share", { on });
  }
  /** My phone book changed: the world reads it again (if I share). */
  contactsChanged() {
    if (phone.get().settings.shareLocation) this.shareAt = 0;
  }

  // ── the guide in the world (the route on the ground) ──────────
  private drawGuide() {
    const g = phone.get().gps;
    if (!g.route) {
      this.guide?.clear();
      return;
    }
    if (!this.guide) {
      if (this.guideLoading) return;
      this.guideLoading = true;
      void import("./gps-guide").then(({ Guide }) => {
        this.guide = new Guide(this.ph.ctl);
        this.guideLoading = false;
      });
      return;
    }
    this.guide.draw(g.route, g.at);
  }
}

// (plan 173) the target kept over a reload, with the way and the map's turn
const SAVE_KEY = "yutopia.gps";
interface Saved {
  target: GpsTarget | null;
  mode: RouteMode;
  northUp: boolean;
}
function readSaved(): Saved | null {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as Partial<Saved> | null;
    if (!v || typeof v !== "object") return null;
    const t = v.target;
    const target =
      t && typeof t.name === "string" && Array.isArray(t.p) && t.p.every((n) => Number.isFinite(n))
        ? {
            key: String(t.key ?? ""),
            name: t.name.slice(0, 60),
            p: [Number(t.p[0]), Number(t.p[1])] as [number, number],
          }
        : null;
    return { target, mode: v.mode === "car" ? "car" : "foot", northUp: v.northUp === true };
  } catch {
    return null;
  }
}
function save(g: GpsView) {
  try {
    // (a friend's place moves: kept as where they were — a reload goes there)
    // (a waypoint the HUD gave — a job's, the pause map's — is its owner's to keep or drop: only mine are kept)
    const t = g.target && !adopted(g.target) ? { key: g.target.key, name: g.target.name, p: g.target.p } : null;
    localStorage.setItem(SAVE_KEY, JSON.stringify({ target: t, mode: g.mode, northUp: g.northUp }));
  } catch {}
}
/** a target taken from the HUD's waypoint (a job's button, the pause map, the wheel), not set on the phone */
const adopted = (t: GpsTarget) => t.key.startsWith("wp:");
const wpOf = (t: GpsTarget) => ({ x: Math.round(t.p[0] * 10) / 10, y: Math.round(t.p[1] * 10) / 10, name: t.name });
