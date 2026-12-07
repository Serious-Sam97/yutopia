"use client";

import type { GpsFriend } from "@yutopia/shared/phone";
import { gpsPlaces, type Place, type Route, routeOver, type Step } from "@yutopia/shared/route";
import { type MutableRefObject, useEffect, useMemo, useRef, useState } from "react";
import { type Key, useTr } from "@/lib/i18n";
import type { WorldController } from "@/world/controller";
import { layings, loadGrounds } from "@/world/grounds-load";
import type { PlanData } from "@/world/grounds-plan-data";
import { phone, usePhone } from "@/world/phone/store";
import { hud, useHud } from "@/world/store";
import { useWorld } from "../../ctx";
import s from "../phone.module.css";
import { cx, Ic, navItems, PFace } from "../ui";

// The GPS (docs/plan/37-the-gps.md): the Grounds' site plan under a moving
// map — me as an arrow, the route, the friends sharing where they are — a
// search over the places, a card to go to one, and the next turn while I go.
// Away from the phone, a small map in the corner and the next turn on top.

type T = ReturnType<typeof useTr>;

// ── the site plan in tiles (world/grounds-plan.ts; docs/plan/69-the-long-road.md L2: the land is
// long — one picture of all of it would be tens of thousands of pixels): squares drawn as they come
// into view, in a worker, kept (the least lately seen go), drawn again each time god mode's edits
// are laid (the old shown till then). Near: 256 m squares at 2 px a metre; zoomed out, 1 km ones
// at half a pixel (a sample every 4 m), under the near ones while those come.
const LEVELS = [
  { size: 256, step: 1, px: 2 },
  { size: 1024, step: 4, px: 0.5 },
] as const;
const KEEP_TILES = 60;
type Grounds = Awaited<ReturnType<typeof loadGrounds>>;
interface Tile {
  c: HTMLCanvasElement | null;
  /** the edits it was drawn with (layings): one older is shown, and drawn again */
  rev: number;
  used: number;
}
class PlanTiles {
  private tiles = new Map<string, Tile>();
  private queue: string[] = [];
  private busy = false;
  private worker: Worker | null | undefined = undefined;
  private tick = 0;
  /** (plan 173) bumped as a tile comes: the map paints again only when something moved */
  ver = 0;
  constructor(readonly g: Grounds) {}
  /** The tile at level `l` with its corner at (x0, z0): drawn, or asked for (null till it is). */
  get(l: number, x0: number, z0: number): HTMLCanvasElement | null {
    const k = `${l}:${x0},${z0}`;
    const rev = layings();
    let t = this.tiles.get(k);
    if (!t) {
      // (its use marked before the trim: as 0, it was the one let go — no new tile past 60)
      t = { c: null, rev: -1, used: ++this.tick };
      this.tiles.set(k, t);
      this.trim();
    }
    t.used = ++this.tick;
    if (t.rev !== rev && !this.queue.includes(k)) {
      // (the latest asked first: what's in view now)
      this.queue.push(k);
      this.pump();
    }
    return t.c;
  }
  private trim() {
    if (this.tiles.size <= KEEP_TILES) return;
    const by = [...this.tiles.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [k] of by.slice(0, this.tiles.size - KEEP_TILES)) this.tiles.delete(k);
  }
  private pump(): void {
    if (this.busy) return;
    const k = this.queue.pop();
    if (!k) return;
    const t = this.tiles.get(k);
    if (!t) {
      this.pump();
      return;
    }
    this.busy = true;
    const [l, at] = k.split(":");
    const [x0, z0] = at.split(",").map(Number);
    const L = LEVELS[Number(l)];
    const rect = { x0, z0, x1: x0 + L.size, z1: z0 + L.size };
    const rev = layings();
    void Promise.all([import("@/world/grounds-plan"), this.data(rect, L.step)]).then(([{ drawSitePlan }, data]) => {
      const c = document.createElement("canvas");
      drawSitePlan(c, { px: L.px, margin: 0, tile: rect, step: L.step }, data ?? undefined);
      t.c = c;
      t.rev = rev;
      this.ver++;
      this.busy = false;
      this.pump();
    });
  }
  // the tile's land and trees: in the worker (on the main thread they froze the world: docs/plan/38)
  private data(rect: { x0: number; z0: number; x1: number; z1: number }, step: number): Promise<PlanData | null> {
    if (this.worker === undefined) {
      try {
        this.worker = new Worker(new URL("../../../../world/grounds-plan.worker.ts", import.meta.url), {
          type: "module",
        });
      } catch {
        this.worker = null;
      }
    }
    const w = this.worker;
    if (!w) return Promise.resolve(null);
    return new Promise((done) => {
      w.onmessage = (e: MessageEvent<PlanData>) => done(e.data);
      w.onerror = () => {
        w.terminate();
        this.worker = null;
        done(null);
      };
      // (plan 148: the trees cut too — none cut, none sent)
      w.postMessage({
        edits: this.g.editsNow(),
        v: layings(),
        rect,
        step,
        cv: this.g.cutsVersion,
        cuts: this.g.cutsVersion ? this.g.cutTreesNow() : undefined,
      });
    });
  }
  /** Draws what's in view (the world turned and scaled as the view is), asking for what's missing. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, v: View) {
    const r = Math.hypot(w, h) / 2 / v.zoom;
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(v.rot);
    ctx.scale(v.zoom, v.zoom);
    ctx.translate(-v.cx, -v.cz);
    ctx.imageSmoothingEnabled = true;
    // (zoomed out: the far squares only; near: the far ones under, the near ones over them)
    const near = v.zoom >= 1.2;
    for (const l of near ? [1, 0] : [1]) {
      const S = LEVELS[l].size;
      for (let z0 = Math.floor((v.cz - r) / S) * S; z0 < v.cz + r; z0 += S)
        for (let x0 = Math.floor((v.cx - r) / S) * S; x0 < v.cx + r; x0 += S) {
          if (!this.g.overlapsLand(x0, z0, x0 + S, z0 + S)) continue;
          // (the far ones under the near: only where a near one isn't drawn yet)
          if (near && l === 1 && this.nearDrawn(x0, z0, S)) continue;
          const c = this.get(l, x0, z0);
          if (c) ctx.drawImage(c, x0, z0, S, S);
        }
    }
    ctx.restore();
  }
  private nearDrawn(x0: number, z0: number, S: number): boolean {
    const s = LEVELS[0].size;
    for (let z = z0; z < z0 + S; z += s)
      for (let x = x0; x < x0 + S; x += s) {
        const t = this.tiles.get(`0:${x},${z}`);
        if (!t?.c) return false;
      }
    return true;
  }
}
let tiles: Promise<PlanTiles> | null = null;
function usePlan(): PlanTiles | null {
  const [p, setP] = useState<PlanTiles | null>(null);
  useEffect(() => {
    let live = true;
    tiles ??= loadGrounds().then((g) => new PlanTiles(g));
    void tiles.then((t) => live && setP(t));
    return () => {
      live = false;
    };
  }, []);
  return p;
}

// ── words ──────────────────────────────────────────────────────────────────
export function distLabel(t: T, m: number): string {
  if (m >= 1000) return t("gpsKm").replace("{n}", (m / 1000).toFixed(1));
  return t("gpsM").replace("{n}", String(m < 50 ? Math.max(1, Math.round(m)) : Math.round(m / 10) * 10));
}
export function timeLabel(t: T, secs: number): string {
  return secs < 60 ? t("gpsLessMin") : t("gpsMin").replace("{n}", String(Math.round(secs / 60)));
}
export function stepText(t: T, st: Step, to: string): string {
  if (st.kind === "start")
    return (st.way ? t("gpsStart") : t("gpsStartOff"))
      .replace("{dir}", t(`gpsDir_${st.dir}` as Key))
      .replace("{way}", st.way);
  if (st.kind === "arrive") return t(`gpsArrive_${st.dir}` as Key).replace("{name}", to);
  return t(`gpsTurn_${st.dir}` as Key).replace("{way}", st.way);
}
function turnIcon(st: Step | undefined): string {
  if (!st) return "↑";
  if (st.kind === "arrive") return "◉";
  const d = st.dir;
  return d.includes("left")
    ? d.startsWith("sharp")
      ? "↰"
      : "↖"
    : d.includes("right")
      ? d.startsWith("sharp")
        ? "↱"
        : "↗"
      : d === "u"
        ? "↶"
        : "↑";
}

// ── the map ────────────────────────────────────────────────────────────────
interface View {
  cx: number;
  cz: number;
  zoom: number; // screen px a metre
  rot: number; // the map turned by this (−my heading: facing up; 0: north up)
}
function toScreen(v: View, w: number, h: number, x: number, z: number): [number, number] {
  const dx = x - v.cx;
  const dz = z - v.cz;
  const c = Math.cos(v.rot);
  const sn = Math.sin(v.rot);
  return [w / 2 + (dx * c - dz * sn) * v.zoom, h / 2 + (dx * sn + dz * c) * v.zoom];
}

function paint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  v: View,
  img: PlanTiles | null,
  me: { x: number; z: number; h: number },
  r: Route | null,
  at: number,
  pin: [number, number] | null,
) {
  ctx.fillStyle = "#e8ebee";
  ctx.fillRect(0, 0, w, h);
  img?.draw(ctx, w, h, v);
  if (r) {
    // the route: what's behind me faint, what's ahead bright
    const line = (from: number, to: number, color: string, width: number) => {
      ctx.beginPath();
      let first = true;
      for (let i = 0; i < r.pts.length; i++) {
        if (r.along[i] < from - 4 || r.along[i] > to + 4) continue;
        const [sx, sy] = toScreen(v, w, h, r.pts[i][0], r.pts[i][1]);
        if (first) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
        first = false;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.stroke();
    };
    line(0, at, "rgba(0,150,140,0.35)", 5);
    line(at, r.dist, "#0b1a24", 8);
    line(at, r.dist, "#00e5d0", 5);
  }
  if (pin) {
    const [px, py] = toScreen(v, w, h, pin[0], pin[1]);
    ctx.fillStyle = "#ff2d95";
    ctx.beginPath();
    ctx.arc(px, py - 12, 7, Math.PI, 0);
    ctx.lineTo(px, py);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(px, py - 12, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // me: an arrow where I face
  const [mx, my] = toScreen(v, w, h, me.x, me.z);
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(me.h + v.rot);
  ctx.fillStyle = "rgba(0,229,208,0.25)";
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ff2d95";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(8, 9);
  ctx.lineTo(0, 4);
  ctx.lineTo(-8, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// (plan 173) a route's identity in the redraw's signature
const routeIds = new WeakMap<Route, number>();
let routeN = 0;
const routeId = (r: Route | null) => {
  if (!r) return 0;
  const id = routeIds.get(r) ?? ++routeN;
  routeIds.set(r, id);
  return id;
};
// arrows on the map: a step of the screen (px), and how near a place must be to the mark to be it (px)
const PAN_PX = 36;
const MARK_PX = 26;
interface MapProps {
  w: WorldController;
  /** (plan 173) the view, held by the app (the arrows pan it, Enter marks its middle) */
  view?: MutableRefObject<View>;
  /** browsing the map: it's a thing to move to — arrows pan, Enter marks the middle, the option recentres */
  browse?: boolean;
  onMark?: () => void;
  onOpt?: () => void;
  markLabel?: string;
  optLabel?: string;
  follow: boolean;
  setFollow?: (f: boolean) => void;
  center?: [number, number] | null; // look here (a place picked), not at me
  small?: boolean;
  friends?: GpsFriend[];
  onFriend?: (f: GpsFriend) => void;
  /** my car, a car whose keys I hold: a pin each (docs/plan/43-the-spot.md) */
  cars?: GpsCar[];
  onCar?: (c: GpsCar) => void;
}
/** A car on the map: mine, or one whose keys I hold — or my pet (docs/plan/51-the-pet.md): where it
 *  waits (a paw), or lost, a circle `ring` m round where it was last seen. */
interface GpsCar {
  key: string;
  name: string;
  x: number;
  z: number;
  where: string;
  pet?: boolean;
  ring?: number;
}
// a lost pet's search circle (m): it wanders off in legs of up to 40
const LOST_RING = 40;
function MapCanvas({
  w,
  follow,
  setFollow,
  center,
  small,
  friends,
  onFriend,
  cars,
  onCar,
  view: held,
  browse,
  onMark,
  onOpt,
  markLabel,
  optLabel,
}: MapProps) {
  const img = usePlan();
  const cv = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const own = useRef<View>({ cx: 0, cz: 0, zoom: small ? 1.6 : 2.2, rot: 0 });
  const view = held ?? own;
  const moved = useRef(false);
  const [pos, setPos] = useState<Record<number, [number, number]>>({});
  const [carPos, setCarPos] = useState<Record<string, [number, number, number]>>({});
  const drag = useRef<{ x: number; y: number } | null>(null);
  // (a place picked: the map goes there, once)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the view is a held ref — moved, not watched
  useEffect(() => {
    if (center) {
      view.current.cx = center[0];
      view.current.cz = center[1];
    }
  }, [center?.[0], center?.[1]]);
  useEffect(() => {
    let raf = 0;
    let lastFriends = 0;
    let last = 0;
    let painted = "";
    const loop = () => {
      raf = requestAnimationFrame(loop);
      // (the small one in the corner: ten times a second is plenty)
      const now = performance.now();
      if (now - last < (small ? 100 : 30)) return;
      last = now;
      const c = cv.current;
      const box = wrap.current;
      if (!c || !box) return;
      const W = box.clientWidth;
      const H = box.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
        c.width = Math.round(W * dpr);
        c.height = Math.round(H * dpr);
      }
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const gps = phone.get().gps;
      const me = w.gpsWhere();
      const v = view.current;
      v.rot = gps.northUp ? 0 : -me.h;
      if (follow && !center) {
        v.cx = me.x;
        v.cz = me.z;
      }
      // (plan 173) painted again only when something on it moved: me, the view, the way, a tile come, the police
      const lc = hud.get().law?.circle;
      const pin = gps.target?.p ?? center ?? null;
      const sig = [
        W,
        H,
        dpr,
        Math.round(me.x * 4),
        Math.round(me.z * 4),
        Math.round(me.h * 200),
        Math.round(v.cx * 4),
        Math.round(v.cz * 4),
        Math.round(v.zoom * 1000),
        Math.round(v.rot * 500),
        routeId(gps.route),
        Math.round(gps.at),
        pin ? `${pin[0]},${pin[1]}` : "",
        lc ? `${lc.x},${lc.y},${lc.r}` : "",
        img?.ver ?? -1,
        layings(),
      ].join("|");
      const draw = sig !== painted;
      painted = sig;
      if (draw) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paint(ctx, W, H, v, img, me, gps.route, gps.at, pin);
      }
      // (plan 146) the search circle: where the police look for me — translucent red
      if (draw && lc) {
        const [sx, sy] = toScreen(v, W, H, lc.x, lc.y);
        ctx.beginPath();
        ctx.arc(sx, sy, lc.r * v.zoom, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(214,52,44,.2)";
        ctx.fill();
        ctx.strokeStyle = "rgba(214,52,44,.8)";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // the friends' faces (DOM, over the map), a few times a second
      if ((friends || cars) && (draw || now - lastFriends > 1000) && now - lastFriends > 120) {
        lastFriends = now;
        const next: Record<number, [number, number]> = {};
        for (const f of friends ?? []) next[f.uid] = toScreen(v, W, H, f.x, f.z);
        setPos(next);
        const nc: Record<string, [number, number, number]> = {};
        for (const c of cars ?? []) nc[c.key] = [...toScreen(v, W, H, c.x, c.z), (c.ring ?? 0) * v.zoom];
        setCarPos(nc);
      }
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [w, img, follow, center, friends, cars, small, view]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the phone's keys drive it (Enter clicks it: useNav)
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above — the phone's Enter, not the element's
    <div
      ref={wrap}
      className={cx(s.gpsMap, small && s.gpsMini)}
      data-gps-map
      data-nav={browse ? "" : undefined}
      data-soft={browse ? markLabel : undefined}
      data-opt={browse ? optLabel : undefined}
      onClick={() => {
        // (a click that wasn't a drag — Enter on it too — marks the middle)
        if (browse && !moved.current) onMark?.();
        moved.current = false;
      }}
      onContextMenu={(e) => {
        if (!browse) return;
        e.preventDefault();
        onOpt?.();
      }}
      onPointerDown={(e) => {
        if (small) return;
        moved.current = false;
        drag.current = { x: e.clientX, y: e.clientY };
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const v = view.current;
        const dx = (e.clientX - d.x) / v.zoom;
        const dy = (e.clientY - d.y) / v.zoom;
        if (Math.abs(dx) + Math.abs(dy) > 0.5) {
          setFollow?.(false);
          moved.current = true;
        }
        // back through the map's turn
        const c = Math.cos(-v.rot);
        const sn = Math.sin(-v.rot);
        v.cx -= dx * c - dy * sn;
        v.cz -= dx * sn + dy * c;
        drag.current = { x: e.clientX, y: e.clientY };
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onWheel={(e) => {
        if (small) return;
        const v = view.current;
        v.zoom = Math.max(0.4, Math.min(8, v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
      }}
    >
      <canvas ref={cv} />
      {browse && !follow && <i className={s.gpsMark} data-gps-mark aria-hidden="true" />}
      {friends?.map((f) => {
        const p = pos[f.uid];
        if (!p) return null;
        return (
          <button
            key={f.uid}
            type="button"
            className={s.gpsFriend}
            style={{ left: p[0], top: p[1] }}
            data-gps-friend={f.uid}
            title={`${f.name} · ${f.where}`}
            onClick={() => onFriend?.(f)}
          >
            <PFace avatar={f.avatar} name={f.name} size={small ? 18 : 26} />
          </button>
        );
      })}
      {cars?.map((c) => {
        const p = carPos[c.key];
        if (!p) return null;
        // a lost pet: where to search, not a spot
        if (c.ring)
          return (
            <button
              key={c.key}
              type="button"
              data-gps-car={c.key}
              title={`${c.name} · ${c.where}`}
              onClick={() => onCar?.(c)}
              style={{
                position: "absolute",
                left: p[0] - p[2],
                top: p[1] - p[2],
                width: p[2] * 2,
                height: p[2] * 2,
                borderRadius: "50%",
                background: "rgba(196,64,43,.2)",
                border: "2px dashed #c4402b",
              }}
            />
          );
        if (c.pet)
          return (
            <button
              key={c.key}
              type="button"
              className={s.gpsFriend}
              style={{ left: p[0], top: p[1] }}
              data-gps-car={c.key}
              title={`${c.name} · ${c.where}`}
              onClick={() => onCar?.(c)}
            >
              <svg viewBox="0 0 24 24" width={small ? 16 : 22} height={small ? 16 : 22} aria-hidden="true">
                <circle cx="12" cy="12" r="11" fill="#6e7b3a" stroke="#fff" strokeWidth="2" />
                <ellipse cx="12" cy="15" rx="4" ry="3.4" fill="#fff" />
                <circle cx="7.4" cy="10.4" r="1.7" fill="#fff" />
                <circle cx="10.4" cy="7.6" r="1.7" fill="#fff" />
                <circle cx="13.6" cy="7.6" r="1.7" fill="#fff" />
                <circle cx="16.6" cy="10.4" r="1.7" fill="#fff" />
              </svg>
            </button>
          );
        return (
          <button
            key={c.key}
            type="button"
            className={s.gpsFriend}
            style={{ left: p[0], top: p[1] }}
            data-gps-car={c.key}
            title={`${c.name} · ${c.where}`}
            onClick={() => onCar?.(c)}
          >
            <svg viewBox="0 0 30 38" width={small ? 18 : 26} height={small ? 23 : 33} aria-hidden="true">
              <path
                d="M15 37C6 25 2 20 2 13a13 13 0 0 1 26 0c0 7-4 12-13 24z"
                fill="#b5562f"
                stroke="#fff"
                strokeWidth="2"
              />
              <path d="M8 16l2-5h10l2 5v4H8z" fill="#fff" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}

// ── the app ────────────────────────────────────────────────────────────────
export function Gps() {
  const t = useTr();
  const w = useWorld();
  const ph = w?.phone;
  const gps = usePhone((p) => p.gps);
  const share = usePhone((p) => p.settings.shareLocation);
  const area = useHud((h) => h.me?.areaName ?? "");
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [follow, setFollow] = useState(true);
  const [picked, setPicked] = useState<{ place?: Place; friend?: GpsFriend } | null>(null);
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    let live = true;
    void loadGrounds().then((g) => {
      routeOver(g);
      if (live) setPlaces(gpsPlaces());
    });
    return () => {
      live = false;
    };
  }, []);
  const myCar = useHud((h) => h.myCar);
  const held = useHud((h) => h.keys);
  // my pets not with me: where each waits, or where a lost one was last seen (the server's note)
  const [petsOut, setPetsOut] = useState<GpsCar[]>([]);
  useEffect(() => {
    const read = () => {
      const room = w?.room;
      if (!room) return;
      const out: GpsCar[] = [];
      room.state.pets.forEach((p: { id: string; sid: string; name: string; seen: string; alive: boolean }) => {
        if (p.sid !== room.sessionId || !p.alive || !p.seen) return;
        try {
          const s = JSON.parse(p.seen) as { x: number; z: number; where: string; lost?: boolean };
          out.push({
            key: `pet:${p.id}`,
            name: s.lost ? t("gpsPetLost").replace("{name}", p.name) : p.name,
            x: s.x,
            z: s.z,
            where: s.where,
            pet: true,
            ring: s.lost ? LOST_RING : undefined,
          });
        } catch {}
      });
      setPetsOut((was) => (JSON.stringify(was) === JSON.stringify(out) ? was : out));
    };
    read();
    const id = setInterval(read, 2000);
    return () => clearInterval(id);
  }, [w, t]);
  // (the same list while they stay put: the map's loop restarts on a new one)
  const cars = useMemo<GpsCar[]>(
    () => [
      ...(myCar ? [{ key: "car:mine", name: t("gpsMyCar"), x: myCar.x, z: myCar.z, where: myCar.where }] : []),
      ...(held
        ? [
            {
              key: "car:keys",
              name: t("gpsKeysCar").replace("{who}", held.from.split(" ")[0]),
              x: held.x,
              z: held.z,
              where: held.where,
            },
          ]
        : []),
      ...petsOut,
    ],
    [myCar, held, petsOut, t],
  );
  // (plan 173) the map as GTA's: its view held here — arrows pan it, Enter marks its middle, the wheel zooms
  const view = useRef<View>({ cx: 0, cz: 0, zoom: 2.2, rot: 0 });
  const browse = !gps.target && !picked && !searching;
  const list = !!picked || searching;
  const live = useRef({ browse, list, places, cars, friends: gps.friends, follow });
  live.current = { browse, list, places, cars, friends: gps.friends, follow };
  useEffect(() => {
    if (!ph) return;
    const offs = [
      ph.navFirst((n) => {
        if (!live.current.browse || (n !== "up" && n !== "down" && n !== "left" && n !== "right")) return false;
        if (!document.querySelector("[data-screen] [data-nav-on][data-gps-map]")) return false;
        const v = view.current;
        const sx = n === "left" ? -PAN_PX : n === "right" ? PAN_PX : 0;
        const sy = n === "up" ? -PAN_PX : n === "down" ? PAN_PX : 0;
        const c = Math.cos(-v.rot);
        const sn = Math.sin(-v.rot);
        v.cx += (sx * c - sy * sn) / v.zoom;
        v.cz += (sx * sn + sy * c) / v.zoom;
        setFollow(false);
        return true;
      }),
      ph.wheelTo((dy) => {
        // (the map's zoom while it's the map; a search's results or a place's card: the wheel steps through them)
        if (live.current.list) return false;
        if (Math.abs(dy) < 1) return true;
        const v = view.current;
        v.zoom = Math.max(0.4, Math.min(8, v.zoom * (dy < 0 ? 1.15 : 1 / 1.15)));
        return true;
      }),
      ph.typeTo((c) => {
        setSearching(true);
        setQ((x) => x + c);
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>("[data-gps-search]")?.focus());
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [ph]);
  // Back closes the card, then the search, before the app
  useEffect(() => {
    if (!ph || (!picked && !searching)) return;
    return ph.interceptBack(() => {
      if (picked) setPicked(null);
      else {
        setSearching(false);
        setQ("");
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      }
      return true;
    });
  }, [ph, picked, searching]);
  // the focus: a card picked → Go; back to browsing → the map
  // biome-ignore lint/correctness/useExhaustiveDependencies: again when the way ends (the map is a thing to move to)
  useEffect(() => {
    const root = document.querySelector<HTMLElement>("[data-screen]");
    if (!root || searching) return;
    const its = navItems(root);
    const at = its.findIndex((x) => x.hasAttribute(picked ? "data-gps-go" : "data-gps-map"));
    if (at >= 0) phone.set({ sel: at });
  }, [picked, searching, gps.target]);
  // (the option's name follows the map: recentre once it's moved, the turn while it follows me)
  const optLabel = follow ? (gps.northUp ? t("gpsHeadingUp") : t("gpsNorthUp")) : t("gpsRecenter");
  useEffect(() => {
    if (!browse || !document.querySelector("[data-screen] [data-nav-on][data-gps-map]")) return;
    const soft = { enter: t("gpsSoftMark"), opt: optLabel };
    const was = phone.get().soft;
    if (was.enter !== soft.enter || was.opt !== soft.opt) phone.set({ soft });
  }, [browse, optLabel, t]);
  if (!ph || !w) return null;
  const me = w.gpsWhere();
  // Enter on the map: the place nearest its middle (a car, a friend, a building, a spot), or the spot itself
  const mark = () => {
    const v = view.current;
    const [x, z] = [v.cx, v.cz];
    const near = MARK_PX / v.zoom;
    const d = (p: [number, number]) => Math.hypot(p[0] - x, p[1] - z);
    const f = gps.friends.find((y) => d([y.x, y.z]) < near);
    if (f) return setPicked({ friend: f });
    const c = cars.find((y) => d([y.x, y.z]) < near);
    if (c) return setPicked({ place: carPlace(c) });
    let best: Place | null = null;
    for (const p of places) {
      if (p.kind === "way") continue;
      const b = p.building;
      const inside = !!b && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
      if (inside || d(p.c) < near) if (!best || d(p.c) < d(best.c)) best = p;
    }
    if (best) return setPicked({ place: best });
    const q = (n: number) => Math.round(n * 10) / 10;
    setPicked({
      place: { key: `pin:${q(x)},${q(z)}`, name: t("gpsMarked"), kind: "landmark", p: [q(x), q(z)], c: [q(x), q(z)] },
    });
  };
  const carPlace = (c: GpsCar): Place => ({ key: c.key, name: c.name, kind: "landmark", p: [c.x, c.z], c: [c.x, c.z] });
  const dist = (p: [number, number]) => Math.hypot(p[0] - me.x, p[1] - me.z);
  const ql = q.trim().toLowerCase();
  const match = (n: string) => !ql || n.toLowerCase().includes(ql);
  const groups: {
    title: string;
    rows: { key: string; name: string; d: number; pick: () => void; avatar?: string }[];
  }[] = [
    {
      title: t("gpsMine"),
      rows: cars
        .filter((c) => match(c.name) || match(c.where))
        .map((c) => ({
          key: c.key,
          name: `${c.name} · ${c.where}`,
          d: dist([c.x, c.z]),
          pick: () => setPicked({ place: carPlace(c) }),
        })),
    },
    {
      title: t("gpsFriends"),
      rows: gps.friends
        .filter((f) => match(f.name))
        .map((f) => ({
          key: `f:${f.uid}`,
          name: f.name,
          avatar: f.avatar,
          d: dist([f.x, f.z]),
          pick: () => setPicked({ friend: f }),
        })),
    },
    ...(["building", "landmark", "way"] as const).map((kind) => ({
      title: t(kind === "building" ? "gpsPlaces" : kind === "way" ? "gpsWays" : "gpsSpots"),
      rows: places
        .filter((p) => p.kind === kind && match(p.name))
        .map((p) => ({ key: p.key, name: p.name, d: dist(p.p), pick: () => setPicked({ place: p }) }))
        .sort((a, b) => a.d - b.d),
    })),
  ].filter((g) => g.rows.length);
  const r = gps.route;
  const next = r?.steps[gps.next];
  const pickedP: [number, number] | null =
    picked?.place?.c ?? (picked?.friend ? [picked.friend.x, picked.friend.z] : null);
  const floor = me.level === 0 ? area : `${area} · ${t("gpsFloor").replace("{n}", String(me.level))}`;

  return (
    <div className={s.gps} data-gps>
      <MapCanvas
        w={w}
        view={view}
        browse={browse}
        onMark={mark}
        onOpt={() => {
          if (follow) ph.gps.toggleNorth();
          else setFollow(true);
        }}
        markLabel={t("gpsSoftMark")}
        optLabel={optLabel}
        follow={follow && !picked}
        setFollow={setFollow}
        center={picked ? pickedP : null}
        friends={gps.friends}
        onFriend={(f) => setPicked({ friend: f })}
        cars={cars}
        onCar={(c) => setPicked({ place: carPlace(c) })}
      />

      {/* on my way: the next turn */}
      {gps.target && (
        <div className={s.gpsNext} data-gps-next>
          <span className={s.gpsTurn}>{turnIcon(next)}</span>
          <div>
            <b>
              {gps.rerouting
                ? t("gpsReroute")
                : gps.noRoute
                  ? t("gpsNoRoute")
                  : next
                    ? stepText(t, next, gps.target.name)
                    : gps.target.name}
            </b>
            {next && r && !gps.rerouting && <span>{distLabel(t, Math.max(0, next.at - gps.at))}</span>}
          </div>
        </div>
      )}
      {gps.arrived > 0 && !gps.target && (
        <div className={s.gpsNext} data-gps-arrived>
          <span className={s.gpsTurn}>◉</span>
          <b>{t("gpsArrived")}</b>
        </div>
      )}

      {/* the search */}
      {!gps.target && (
        <div className={cx(s.gpsSearch, searching && s.on)}>
          <span>
            <Ic n="search" size={15} />
          </span>
          <input
            value={q}
            placeholder={t("gpsSearch")}
            data-nav
            data-gps-search
            onFocus={() => setSearching(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setSearching(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                setSearching(false);
                (e.target as HTMLInputElement).blur();
              }
              e.stopPropagation();
            }}
          />
          {searching && (
            <button
              type="button"
              className={s.round}
              aria-label={t("phBack")}
              data-nav
              onClick={() => {
                setSearching(false);
                setQ("");
              }}
            >
              ×
            </button>
          )}
        </div>
      )}
      {searching && !gps.target && (
        <div className={s.gpsList} data-gps-list>
          {!groups.length && <p className={s.empty}>{t("gpsNone")}</p>}
          {groups.map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              {g.rows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  className={s.gpsRow}
                  data-nav
                  data-gps-place={row.key}
                  onClick={() => {
                    row.pick();
                    setSearching(false);
                  }}
                >
                  {row.avatar ? <PFace avatar={row.avatar} name={row.name} size={24} /> : <Ic n="maps" size={16} />}
                  <span className={s.gpsName}>{row.name}</span>
                  <i>{distLabel(t, row.d)}</i>
                </button>
              ))}
            </div>
          ))}
          {!gps.friends.length && !ql && <p className={s.gpsHint}>{t("gpsNoFriends")}</p>}
        </div>
      )}

      {/* the map's own buttons */}
      {!searching && (
        <div className={s.gpsTools}>
          <button
            type="button"
            className={cx(s.round, follow && !picked && s.on)}
            aria-label={t("gpsRecenter")}
            data-gps-recenter
            data-nav
            onClick={() => {
              setPicked(null);
              setFollow(true);
            }}
          >
            ◎
          </button>
          <button
            type="button"
            className={s.round}
            aria-label={gps.northUp ? t("gpsNorthUp") : t("gpsHeadingUp")}
            data-gps-north
            data-nav
            onClick={() => ph.gps.toggleNorth()}
          >
            {gps.northUp ? "N" : "➤"}
          </button>
        </div>
      )}
      {!searching && !gps.target && !picked && (
        <div className={s.gpsWhere} data-gps-where>
          {share && <i title={t("gpsSharing")} className={s.gpsShareDot} />}
          {floor}
        </div>
      )}

      {/* a place picked: go */}
      {picked && !gps.target && !searching && (
        <div className={cx(s.gpsCard, s.glass)} data-gps-card>
          <div className={s.gpsCardHead}>
            {picked.friend ? <PFace avatar={picked.friend.avatar} name={picked.friend.name} size={30} /> : null}
            <div>
              <b>{picked.place?.name ?? picked.friend?.name}</b>
              <span>
                {distLabel(t, dist(picked.place?.p ?? [picked.friend?.x ?? 0, picked.friend?.z ?? 0]))}
                {picked.friend ? ` · ${picked.friend.where}` : ""}
                {picked.place?.key.startsWith("car:")
                  ? ` · ${cars.find((c) => c.key === picked.place?.key)?.where ?? ""}`
                  : ""}
              </span>
            </div>
            <button type="button" className={s.round} aria-label={t("phBack")} data-nav onClick={() => setPicked(null)}>
              ×
            </button>
          </div>
          <div className={s.seg}>
            {(["foot", "car"] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={cx(gps.mode === m && s.on)}
                data-nav
                data-gps-mode={m}
                onClick={() => ph.gps.setMode(m)}
              >
                {t(m === "foot" ? "gpsFoot" : "gpsCar")}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={s.gpsGo}
            data-nav
            data-gps-go
            onClick={() => {
              if (picked.place) ph.gps.goPlace(picked.place);
              else if (picked.friend) ph.gps.goFriend(picked.friend);
              setPicked(null);
              setFollow(true);
            }}
          >
            {t("gpsGo")}
          </button>
        </div>
      )}

      {/* on my way: how long, how far, the end */}
      {gps.target && (
        <div className={cx(s.gpsBar, s.glass)} data-gps-bar>
          <div>
            <b>{r ? timeLabel(t, Math.max(0, r.secs * (1 - gps.at / Math.max(1, r.dist)))) : "–"}</b>
            <span>
              {r ? distLabel(t, Math.max(0, r.dist - gps.at)) : ""} · {gps.target.name}
            </span>
          </div>
          <button type="button" className={s.gpsEnd} data-nav data-gps-end onClick={() => ph.gps.end()}>
            {t("gpsEnd")}
          </button>
        </div>
      )}
    </div>
  );
}

// ── away from the phone: the next turn on top, a small map in the corner ───
export function GpsHud({ corner = true }: { corner?: boolean }) {
  const t = useTr();
  const w = useWorld();
  const gps = usePhone((p) => p.gps);
  const open = usePhone((p) => p.open);
  const onGps = usePhone((p) => p.stack[p.stack.length - 1]?.app === "maps");
  const driving = useHud((h) => !!h.myCarAt);
  if (!w || (!gps.target && !gps.arrived) || (open && onGps)) return null;
  const r = gps.route;
  const next = r?.steps[gps.next];
  return (
    <>
      <div className={cx(s.gpsBanner, driving && s.big)} data-gps-banner>
        <span className={s.gpsTurn}>{gps.target ? turnIcon(next) : "◉"}</span>
        <div>
          <b>
            {!gps.target
              ? t("gpsArrived")
              : gps.rerouting
                ? t("gpsReroute")
                : next
                  ? stepText(t, next, gps.target.name)
                  : gps.target.name}
          </b>
          {gps.target && next && r && !gps.rerouting && (
            <span>
              {distLabel(t, Math.max(0, next.at - gps.at))} ·{" "}
              {timeLabel(t, Math.max(0, r.secs * (1 - gps.at / Math.max(1, r.dist))))}
            </span>
          )}
        </div>
      </div>
      {gps.target && corner && (
        <div className={s.gpsCorner} data-gps-corner>
          <MapCanvas w={w} follow small friends={gps.target.friend ? gps.friends : undefined} />
        </div>
      )}
    </>
  );
}
