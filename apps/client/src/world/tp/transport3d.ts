import { DEPOT_BAYS_LOCAL, DEPOT_SHED, DEPOT_WINDOW, DEPOT_YARD } from "@yutopia/shared/depots";
import { bayFor } from "@yutopia/shared/dock-sites";
import { BAY, BAY_ANGLE, BAY_BUMP, BAY_GAP, type Bay, bayPoint, inBayFrame } from "@yutopia/shared/docks";
import type * as GroundsModule from "@yutopia/shared/grounds";
import {
  backBody,
  backPoint,
  type CargoKind,
  DOCK_REACH,
  DOCKS,
  palletOf,
  type RunView,
  type Stop,
} from "@yutopia/shared/transport";
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { lang } from "@/lib/i18n";
import type { WorldController } from "../controller";
import { loadGrounds } from "../grounds-load";
import { noteDepots } from "../jobs-near";
import { hud } from "../store";
import { StillLoad } from "../transport-bed";
import { tinted } from "./campus";
import { cargoRev } from "./cargo3d";
import {
  buildDepotLook,
  type DepotLook,
  DepotMats,
  depotModels,
  depotModelsRev,
  dropDepotLook,
  groundKey,
  sayOnBoard,
} from "./depot3d";
import { dropPallet, palletModel } from "./pallet";
import type { ThirdPersonView } from "./view";

// (docs/plan/151-transport-quality.md, phases 5 and 7) Transport as it's seen, its own chunk (loaded the first time
// there's a load aboard anything, a run of mine, or the depot near):
// - F1a: every vehicle's load aboard (the server's transport:seen, sent on change) drawn still in its back — one
//   InstancedMesh a vehicle (transport-bed.ts StillLoad, the Jolt bed's slots) — but the one I drive, whose boxes are
//   on Jolt (transport.ts bedSync);
// - the markers: a ground ring and a chevron over my run's next stop (a bus stop's ring wider), and backing a cargo run
//   to its dock, the back-in guide — a post by the bay, its lamp green → amber (in reach on stopping) → red (stop), the
//   metres left on it;
// - the depot: its dock's bumpers and painted bay, the yard's bays painted, pallets, roll cages of parcels, the
//   dispatcher's lit board over her window, a yard light (its lamp and glow emissive — no real light: an idle light
//   costs every lit draw); every other dock's bay painted, its bumpers on the wall;
// (the depot's livery on its fleet: its models' own zones, painted by tp/car/livery-paint.ts — plan 160)
// Land coords: x, z; y up.

type G = typeof GroundsModule;
const NEAR = 220;
const PAINT = 0xe8c642;
const WHITE = 0xece9de;

let t3: Transport3 | null = null;
let t3For: unknown = null;
let loading = false;
let off: (() => void) | null = null;

/** Kept by transport.ts's tick: made when there's something to show, let go with its view. */
export function transport3d(c: WorldController) {
  const tp = c.tp;
  if (t3 && t3For !== tp) {
    off?.();
    off = null;
    t3.dispose();
    t3 = null;
  }
  if (t3 || loading || !tp) return;
  loading = true;
  void loadGrounds()
    .then((G) => {
      loading = false;
      if (c.tp !== tp || t3) return;
      t3 = new Transport3(tp, G);
      t3For = tp;
      const o = c.onFrame(() => t3?.frame(c));
      off = typeof o === "function" ? o : null;
    })
    .catch(() => {
      loading = false;
    });
}

/** the door's point of a building, `out` off the middle of the side it faces (shared route.ts doorOf's) and that way */
function doorAt(b: GroundsModule.Building, out: number): { x: number; z: number; nx: number; nz: number } {
  const cx = (b.x0 + b.x1) / 2;
  const cz = (b.z0 + b.z1) / 2;
  if (b.face === "n") return { x: cx, z: b.z0 - out, nx: 0, nz: -1 };
  if (b.face === "s") return { x: cx, z: b.z1 + out, nx: 0, nz: 1 };
  if (b.face === "w") return { x: b.x0 - out, z: cz, nx: -1, nz: 0 };
  return { x: b.x1 + out, z: cz, nx: 1, nz: 0 };
}

/** a text panel's picture: white letters on navy (or the board's amber on black) */
function textTex(lines: string[], w: number, h: number, board = false): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d");
  if (!g) return null;
  g.fillStyle = board ? "#0b0c0e" : "#1f2f4f";
  g.fillRect(0, 0, w, h);
  g.fillStyle = board ? "#ffb64a" : "#f4f1e6";
  g.textAlign = "center";
  g.textBaseline = "middle";
  const fs = Math.floor((h / Math.max(1, lines.length)) * 0.62);
  g.font = `700 ${fs}px "Helvetica Neue", Arial, sans-serif`;
  lines.forEach((l, i) => {
    g.fillText(l, w / 2, ((i + 0.5) * h) / lines.length);
  });
  const t = new CanvasTexture(cv);
  t.anisotropy = 4;
  return t;
}

/** words painted on the road: worn yellow letters on clear, long and low (stretched along the bay) */
function wordsTex(lines: string[]): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const cv = document.createElement("canvas");
  cv.width = 1024;
  cv.height = 192;
  const g = cv.getContext("2d");
  if (!g) return null;
  g.fillStyle = "rgba(232,198,66,0.92)";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 120px "Helvetica Neue", Arial, sans-serif`;
  const fit = Math.min(1, 980 / Math.max(1, ...lines.map((l) => g.measureText(l).width)));
  g.setTransform(fit, 0, 0, 1, 512 * (1 - fit), 0);
  lines.forEach((l, i) => {
    g.fillText(l, 512, ((i + 0.5) * 192) / lines.length);
  });
  const t = new CanvasTexture(cv);
  t.anisotropy = 8;
  return t;
}

export class Transport3 {
  readonly root = new Group();
  private readonly paint = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 });
  private readonly ringMat = new MeshBasicMaterial({
    color: 0xffc04a,
    transparent: true,
    opacity: 0.7,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  private readonly lampMat = new MeshBasicMaterial({ color: 0x46d26a });
  private readonly yardLamp = new MeshBasicMaterial({ color: 0xfff1c8 });
  private readonly glowMat: SpriteMaterial;
  private readonly still = new Map<string, StillLoad>();
  private readonly ring: Mesh;
  private readonly chevron: Mesh;
  private readonly guide = new Group();
  private guideTex: CanvasTexture | null = null;
  private guideText = "";
  private readonly guideSign: Mesh;
  /** (plan 156) each depot's dressing, built when near, by its key — with what it was built for (its place, turn);
   *  (plan 157) its life look once the depot's models are in (tp/depot3d.ts), the old dressing till then */
  /** the depots built: `ground` what their ground was when built (the life look's: `groundKey`), `ev` the edits it was
   *  last checked at */
  private readonly depots = new Map<
    string,
    { g: Group; sig: string; glow: Sprite | null; look: DepotLook | null; ground?: string; ev?: number }
  >();
  private depotMats: DepotMats | null = null;
  /** (plan 168 F2a) the bay's ghost while backing in: its two sides and its bumper line, each lit green once that
   *  side of the body is inside it (the bumper's: the tail close enough), amber till then */
  private readonly ghost = new Group();
  private readonly ghostMats = [0, 1, 2].map(
    () => new MeshBasicMaterial({ color: 0xffb02e, transparent: true, opacity: 0.85, depthWrite: false }),
  );
  private readonly docks = new Map<string, Group>();
  /** (plan 168 phase 1) the bays built, by building: where (`sig`), its signal's two lamps */
  private readonly bays = new Map<
    string,
    { bay: Pick<Bay, "x" | "z" | "a">; sig: string; red: MeshBasicMaterial; green: MeshBasicMaterial }
  >();
  /** the fleet's models wrapped (plan 157 F9a): their wrap (null: none yet), `done` both sides on (or a kind not
   *  wrapped), else tried again from `at` (ms) — a door open, say — less often each time; dropped with them */
  /** a material a wrap picture (shared by every model of a kind and size) */
  private readonly decalMats: MeshStandardMaterial[] = [];
  private readonly texes: CanvasTexture[] = [];
  private tick = 0;
  private dead = false;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
  ) {
    this.root.name = "transport";
    // (plan 165: a depot behind the town's buildings isn't drawn — Culling.occludeLoose; each look says so)
    this.root.userData.occlKids = true;
    tp.light.patch(this.paint);
    // (a soft round glow for the yard light: drawn on a canvas, additive)
    let glowTex: CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 64;
      const g = cv.getContext("2d");
      if (g) {
        const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        r.addColorStop(0, "rgba(255,240,200,1)");
        r.addColorStop(0.35, "rgba(255,220,150,0.45)");
        r.addColorStop(1, "rgba(255,200,120,0)");
        g.fillStyle = r;
        g.fillRect(0, 0, 64, 64);
        glowTex = new CanvasTexture(cv);
        this.texes.push(glowTex);
      }
    }
    this.glowMat = new SpriteMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    // the next stop's marker: a ring on the ground, a chevron over it
    this.ring = new Mesh(new RingGeometry(1.05, 1.3, 40).rotateX(-Math.PI / 2), this.ringMat);
    this.ring.renderOrder = 2;
    this.chevron = new Mesh(new ConeGeometry(0.32, 0.55, 4).rotateX(Math.PI), this.ringMat);
    this.ring.visible = this.chevron.visible = false;
    this.root.add(this.ring, this.chevron);
    // the back-in guide: a post, its lamp, the metres on a sign
    const post = new Mesh(
      mergeGeometries(
        [
          tinted(new BoxGeometry(0.12, 2.3, 0.12).translate(0, 1.15, 0), 0x3a3d42),
          tinted(new BoxGeometry(0.34, 0.5, 0.2).translate(0, 2.45, 0), 0x202225),
        ],
        false,
      ),
      this.paint,
    );
    post.castShadow = true;
    const lamp = new Mesh(new SphereGeometry(0.11, 12, 8), this.lampMat);
    lamp.position.set(0, 2.45, 0.11);
    this.guideSign = new Mesh(new PlaneGeometry(0.9, 0.42), new MeshBasicMaterial({ color: 0xffffff }));
    this.guideSign.position.set(0, 1.75, 0.07);
    this.guide.add(post, lamp, this.guideSign);
    this.guide.visible = false;
    this.root.add(this.guide);
    {
      // (the ghost: local +z out of the bay, −x its left looking out — the bay group's frame)
      const side = (x: number, m: MeshBasicMaterial) => {
        const l = new Mesh(new BoxGeometry(0.2, 0.03, BAY.l).translate(x, 0, BAY.l / 2), m);
        l.renderOrder = 3;
        this.ghost.add(l);
      };
      side(-BAY.w / 2, this.ghostMats[0]);
      side(BAY.w / 2, this.ghostMats[1]);
      const end = new Mesh(new BoxGeometry(BAY.w, 0.03, 0.24).translate(0, 0, BAY_BUMP), this.ghostMats[2]);
      end.renderOrder = 3;
      this.ghost.add(end);
      this.ghost.visible = false;
      this.root.add(this.ghost);
    }
    tp.scene.add(this.root);
    // (plan 156: where Transport hires — every depot's window — for the desk's prompt)
    noteDepots(G.DEPOTS);
  }

  private ground(x: number, z: number): number {
    return this.G.terrainAt(x, z);
  }

  /** A frame: the loads aboard, the markers; the depot, the docks and the liveries a few times a second. */
  frame(c: WorldController) {
    if (this.dead) return;
    this.loads(c);
    const r = hud.get().transport?.run ?? null;
    this.marker(c, r);
    this.backIn(c, r);
    if (this.tick % 15 === 7) this.pallets(c, r);
    if (this.tick++ % 15 === 0) {
      this.places(c);
    }
    if (this.depots.size) {
      const night = c.model?.getDaylight().night ?? 0;
      for (const d of this.depots.values()) if (d.glow) d.glow.visible = night > 0.25;
      this.yardLamp.color.setHex(night > 0.25 ? 0xfff1c8 : 0x9a968c);
      this.depotMats?.setNight(night);
      // (plan 157 F5a: the loads board says what's waiting — redrawn only when that changes)
      if (this.tick % 15 === 1) {
        const view = hud.get().transport;
        const pt = lang() === "pt";
        for (const d of this.depots.values()) if (d.look && d.g.visible) sayOnBoard(d.look, view, pt);
      }
    }
  }

  // ── F1a: the loads aboard others' vehicles and parked ones ──
  private loads(c: WorldController) {
    const seen = hud.get().transportSeen;
    const cars = c.cars;
    const keep = new Set<string>();
    const driving = !!cars?.driving();
    if (cars)
      for (const [key, [cargo, n, dent, ruin]] of Object.entries(seen)) {
        const at = cars.vehicleAt(key);
        if (!at?.root || n <= 0) continue;
        // (the one I drive: its boxes on Jolt instead)
        if (at.mine && driving) continue;
        keep.add(key);
        let sl = this.still.get(key);
        if (sl && (sl.kind !== at.kind || sl.cargo !== cargo || sl.model !== at.bed)) {
          sl.dispose();
          sl = undefined;
        }
        if (!sl) {
          sl = new StillLoad(at.kind, cargo as CargoKind, at.bed);
          this.still.set(key, sl);
          // (the life look's loads asked for: the piles made again with them when in)
          this.tp.lifeCargo(cargo);
        }
        sl.set(n, cargoRev(), dent ?? 0, ruin ?? 0);
        // (plan 168 phase 5: an open bed's load strapped down)
        sl.setStrap(((hud.get().transportBacks[key] ?? 0) & 3) === 2);
        if (sl.group.parent !== at.root) at.root.add(sl.group);
      }
    for (const [k, sl] of this.still)
      if (!keep.has(k)) {
        sl.dispose();
        this.still.delete(k);
      }
  }

  // ── (plan 168 phase 3, F1a) my run's pallets: standing by its dock's bay — those still to load, those set down ──
  private readonly stacks = new Group();
  private stackSig = "";
  private pallets(c: WorldController, r: RunView | null) {
    const per = r?.kind === "cargo" ? palletOf(r.cargo, r.n) : 0;
    const onForks = r?.dockHand?.fork ? 1 : 0;
    const at = (s: Stop | undefined, n: number) => (s?.stack && s.bay && n > 0 ? { s, n: Math.min(12, n) } : null);
    const sets =
      r && per && c.level === 0 ? [at(r.from, Math.ceil(r.left / per)), at(r.to[0], Math.ceil(r.given / per))] : [];
    const sig =
      sets.map((q) => (q ? `${q.s.stack?.x.toFixed(1)},${q.s.stack?.z.toFixed(1)},${q.n}` : "")).join("|") +
      (r?.cargo ?? "") +
      onForks;
    if (sig === this.stackSig) return;
    this.stackSig = sig;
    for (const g of [...this.stacks.children]) {
      g.removeFromParent();
      dropPallet(g as Group);
    }
    if (!this.stacks.parent) this.root.add(this.stacks);
    for (const q of sets) {
      const st = q?.s.stack;
      const bay = q?.s.bay;
      if (!q || !st || !bay) continue;
      // (a row along the wall, away from the bay; the nearest is the one taken)
      const f = inBayFrame(bay, st.x, st.z);
      const side = Math.sign(f.across) || 1;
      for (let i = 0; i < q.n; i++) {
        const row = i % 2;
        const col = Math.floor(i / 2);
        const pos = bayPoint(bay, f.along - row * 1.25, f.across + side * col * 1.45);
        const g = palletModel(r?.cargo ?? null);
        g.position.set(pos.x, this.ground(pos.x, pos.z) + 0.01, pos.z);
        g.rotation.y = Math.atan2(Math.cos(bay.a), Math.sin(bay.a)) + Math.PI / 2;
        this.stacks.add(g);
      }
    }
  }

  // ── the next stop's ring and chevron ──
  private marker(c: WorldController, r: RunView | null) {
    const leg = r?.leg;
    const show = !!leg && c.level === 0 && Math.hypot(c.me.x - leg.x, c.me.y - leg.z) < 160;
    this.ring.visible = this.chevron.visible = show;
    if (!show || !leg) return;
    const t = performance.now() / 1000;
    const y = this.ground(leg.x, leg.z);
    const big = r?.kind === "bus" || leg.tag === "dock" ? 2.2 : 1;
    this.ring.position.set(leg.x, y + 0.05, leg.z);
    this.ring.scale.setScalar(big * (1 + 0.06 * Math.sin(t * 3)));
    this.chevron.position.set(leg.x, y + 2.3 + 0.18 * Math.sin(t * 2.4), leg.z);
    this.chevron.rotation.y = t * 1.2;
    this.ringMat.opacity = 0.55 + 0.2 * Math.sin(t * 3);
  }

  // ── the back-in guide: backing a cargo run's vehicle to its dock ──
  private backIn(c: WorldController, r: RunView | null) {
    const vid = c.cars?.myCarId();
    const v = vid ? c.room?.state.vehicles?.get(vid) : undefined;
    const dock = r?.kind === "cargo" ? (r.left > 0 ? r.from : (r.to[0] ?? null)) : null;
    if (!r || !dock || !v || !c.cars?.driving()) {
      this.guide.visible = this.ghost.visible = false;
      return;
    }
    const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
    const d = Math.hypot(back.x - dock.x, back.z - dock.z);
    if (d > 30) {
      this.guide.visible = this.ghost.visible = false;
      return;
    }
    const bay = dock.bay;
    this.ghost.visible = !!bay;
    if (bay) {
      const gx = bay.x + Math.cos(bay.a) * 4.5;
      const gz = bay.z + Math.sin(bay.a) * 4.5;
      this.ghost.position.set(bay.x, this.ground(gx, gz) + 0.09, bay.z);
      this.ghost.rotation.y = Math.atan2(Math.cos(bay.a), Math.sin(bay.a));
      // (each side's: the body's tail and nose corners on that side inside the line; only once it's about straight)
      const b = backBody(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
      const t = inBayFrame(bay, b.tail.x, b.tail.z);
      const n = inBayFrame(bay, b.tail.x + Math.cos(b.a) * b.len, b.tail.z + Math.sin(b.a) * b.len);
      let da = Math.abs(b.a - bay.a) % (Math.PI * 2);
      if (da > Math.PI) da = Math.PI * 2 - da;
      const inside = t.along < BAY.l + 1 && da <= BAY_ANGLE * 1.5;
      const half = BAY.w / 2 - b.width / 2 + 0.05;
      const ok = [
        inside && Math.max(t.across, n.across) <= half,
        inside && Math.min(t.across, n.across) >= -half,
        inside && t.along - BAY_BUMP <= BAY_GAP && da <= BAY_ANGLE,
      ];
      const pulse = 0.7 + 0.2 * Math.sin(performance.now() / 180);
      ok.forEach((on, i) => {
        this.ghostMats[i].color.setHex(on ? 0x46d26a : 0xffb02e);
        this.ghostMats[i].opacity = on ? 0.9 : pulse;
      });
    }
    if (!this.guide.visible) {
      if (bay) {
        // (plan 168: beside the bay's line, a step out from the wall, read from the way in)
        const c0 = Math.cos(bay.a);
        const s0 = Math.sin(bay.a);
        const x = bay.x + c0 * 1.2 - s0 * (BAY.w / 2 + 0.55);
        const z = bay.z + s0 * 1.2 + c0 * (BAY.w / 2 + 0.55);
        this.guide.position.set(x, this.ground(x, z), z);
        this.guide.rotation.y = Math.atan2(c0, s0);
      } else {
        // (no bay: beside the stop, across the way in, from the building's door)
        const b = dock.building ? this.G.BUILDINGS.find((x) => x.key === dock.building) : undefined;
        const n = b ? doorAt(b, 0) : { nx: 0, nz: 1 };
        const x = dock.x - n.nz * 2.4;
        const z = dock.z + n.nx * 2.4;
        this.guide.position.set(x, this.ground(x, z), z);
        this.guide.rotation.y = Math.atan2(n.nx, n.nz);
      }
      this.guide.visible = true;
    }
    // (the metres left: to the bumpers in a bay, to the stop without one)
    const left = bay ? Math.max(0, inBayFrame(bay, back.x, back.z).along - BAY_BUMP) : Math.max(0, d - DOCK_REACH);
    const stop = bay ? left <= 0.6 && d <= DOCK_REACH : d <= DOCK_REACH;
    this.lampMat.color.setHex(stop ? 0xff3b2e : left <= 4 ? 0xffb02e : 0x46d26a);
    const text = stop ? "STOP" : `${left.toFixed(1)} m`;
    if (text !== this.guideText) {
      this.guideText = text;
      const tex = textTex([text], 256, 120, true);
      this.guideTex?.dispose();
      this.guideTex = tex;
      const m = this.guideSign.material as MeshBasicMaterial;
      m.map = tex;
      m.needsUpdate = true;
    }
  }

  // ── the depot and every dock's bay, built when near ──
  private places(c: WorldController) {
    const me = c.me;
    // (plan 156: every depot laid — God mode's kits — built when near, again when it's moved or turned, gone with it)
    const laid = new Set<string>();
    const anyNear = this.G.DEPOTS.some((k) => Math.hypot(me.x - k.x, me.y - k.z) < NEAR);
    // (plan 157: the life look's models asked for once a depot's near — the old dressing till they're in — and kept
    // asked while one's built: its look kept out to NEAR + 80, not dropped for want of them)
    const models = anyNear || this.depots.size ? depotModels(this.tp.renderer) : null;
    const pt = lang() === "pt";
    const ev = this.G.editsVersion;
    for (const k of this.G.DEPOTS) {
      laid.add(k.key);
      // (its way in's length: a street God mode moves changes it)
      const mouth = this.G.depotMouth(k)?.len ?? -1;
      const sig = `${k.x},${k.z},${k.face},${k.name ?? ""},${models ? depotModelsRev() : 0},${pt},${mouth}`;
      const dd = Math.hypot(me.x - k.x, me.y - k.z);
      let d = this.depots.get(k.key);
      // (the land God mode raised or lowered under it — the side strips, the mouth: its things and paving follow, as its
      // solids do)
      if (d?.look && d.sig === sig && d.ev !== ev) {
        d.ev = ev;
        if (groundKey(k, this.G) !== d.ground) d.sig = "";
      }
      if (d && d.sig !== sig) {
        this.dropDepot(d);
        this.depots.delete(k.key);
        d = undefined;
      }
      if (!d && dd < NEAR) {
        if (models) {
          this.depotMats ??= new DepotMats(this.tp);
          const look = buildDepotLook(k, this.G, models, this.depotMats, this.tp, pt);
          look.g.userData.occl = true;
          this.root.add(look.g);
          d = { g: look.g, sig, glow: null, look, ground: groundKey(k, this.G), ev };
        } else d = { ...this.buildDepot(k), sig, look: null };
        this.depots.set(k.key, d);
      }
      if (d) d.g.visible = c.level === 0 && dd < NEAR + 80;
    }
    for (const [key, d] of this.depots)
      if (!laid.has(key)) {
        this.dropDepot(d);
        this.depots.delete(key);
      }
    // (plan 168 phase 1: every dock's bay — a depot's at its big door, its paint the depot's own — built when near,
    // again when its building's moved; my run's dock's as the server found it)
    const run = hud.get().transport?.run ?? null;
    const mine = run?.kind === "cargo" ? (run.left > 0 ? run.from : (run.to[0] ?? null)) : null;
    const keys = new Set<string>([...DOCKS.map((d) => d.building), ...this.G.DEPOTS.map((k) => k.key)]);
    for (const key of keys) {
      const b = this.G.BUILDINGS.find((x) => x.key === key);
      const bay = (mine?.building === key ? mine.bay : undefined) ?? (b ? bayFor(b) : null);
      let g = this.docks.get(key);
      if (!b || !bay) {
        if (g) this.dropBay(key);
        continue;
      }
      const sig = `${bay.x.toFixed(2)},${bay.z.toFixed(2)},${bay.a.toFixed(3)}`;
      if (g && this.bays.get(key)?.sig !== sig) {
        this.dropBay(key);
        g = undefined;
      }
      const near = Math.hypot(me.x - bay.x, me.y - bay.z) < NEAR;
      if (!g && near) {
        g = this.bayGroup(b, bay, sig, !this.G.DEPOTS.some((k) => k.key === key));
        this.docks.set(key, g);
      }
      if (g) g.visible = near && c.level === 0;
      // (its signal: green my run's dock, red a vehicle standing in it that isn't mine, else both dark)
      const st = g?.visible ? this.bays.get(key) : undefined;
      if (st) {
        const myCar = c.cars?.myCarId();
        let busy = false;
        c.room?.state.vehicles?.forEach(
          (v: { id: string; kind: string; x: number; z: number; a: number; trailer?: number }) => {
            if (busy || v.id === myCar) return;
            const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
            const at = inBayFrame(bay, back.x, back.z);
            busy = at.along > -1 && at.along < BAY.l && Math.abs(at.across) < BAY.w / 2;
          },
        );
        st.red.color.setHex(busy ? 0xff3b2e : 0x3a1512);
        st.green.color.setHex(!busy && mine?.building === key ? 0x46d26a : 0x12301a);
      }
    }
    for (const key of [...this.docks.keys()]) if (!keys.has(key)) this.dropBay(key);
  }

  private dropBay(key: string) {
    const g = this.docks.get(key);
    const st = this.bays.get(key);
    if (g) this.drop(g);
    st?.red.dispose();
    st?.green.dispose();
    this.docks.delete(key);
    this.bays.delete(key);
  }

  /** (plan 168 phase 1, F2a) A dock's bay (shared docks.ts), in its own frame — +z out from the wall, x across —
   *  lying on the ground as it rises and falls: its sides and mouth painted, a middle line to back along, the apron
   *  past its mouth dashed, the wall's end hatched, "CARGA E DESCARGA"; on the wall a roll-up door between two rubber
   *  bumpers over a kerb, a lamp over it, and its signal (red over green). `dress` off: a depot's — its own door and
   *  paint (depot3d) — the signal only. */
  private bayGroup(b: GroundsModule.Building, bay: Pick<Bay, "x" | "z" | "a">, sig: string, dress: boolean): Group {
    const g = new Group();
    g.name = `dock-${b.key}`;
    const ca = Math.cos(bay.a);
    const sa = Math.sin(bay.a);
    const y0 = this.ground(bay.x + ca * 0.3, bay.z + sa * 0.3);
    /** the ground under a point of the bay's frame, from the group's own height */
    const gy = (lx: number, lz: number) => this.ground(bay.x + ca * lz + sa * lx, bay.z + sa * lz - ca * lx) - y0;
    const W = BAY.w;
    const L = BAY.l;
    const line = 0.12;
    const parts: BufferGeometry[] = [];
    if (dress) {
      /** a painted line from (x0, z0) to (x1, z1), in metre lengths each on its own ground */
      const stripe = (x0: number, z0: number, x1: number, z1: number, w = line, dash = 0) => {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const n = Math.max(1, Math.round(len));
        const ry = Math.atan2(x1 - x0, z1 - z0);
        for (let i = 0; i < n; i++) {
          if (dash && i % 2) continue;
          const t = (i + 0.5) / n;
          const x = x0 + (x1 - x0) * t;
          const z = z0 + (z1 - z0) * t;
          parts.push(
            tinted(new BoxGeometry(w, 0.02, len / n + 0.02).rotateY(ry).translate(x, gy(0, z) + 0.05, z), PAINT),
          );
        }
      };
      // (its pad: concrete under the bay and its apron, a slab a metre lying on its own ground — a dock isn't lawn)
      for (let z = 0; z < BAY.apron; z++)
        parts.push(tinted(new BoxGeometry(W + 0.9, 0.05, 1.03).translate(0, gy(0, z + 0.5) + 0.02, z + 0.5), 0x5d5f61));
      stripe(-W / 2, 0, -W / 2, L);
      stripe(W / 2, 0, W / 2, L);
      stripe(-W / 2, L, W / 2, L);
      // (the apron: where a trailer's nose stands — dashed)
      stripe(-W / 2, L, -W / 2, BAY.apron, line, 1);
      stripe(W / 2, L, W / 2, BAY.apron, line, 1);
      // (the middle line to back along: white, dashed)
      for (let z = 2.5; z < L - 0.5; z += 2)
        parts.push(tinted(new BoxGeometry(0.08, 0.02, 1).translate(0, gy(0, z) + 0.05, z), WHITE));
      // (the wall's end hatched: nothing's left standing there)
      for (let i = 0; i < 5; i++) {
        const x = -W / 2 + 0.45 + i * 0.63;
        parts.push(
          tinted(new BoxGeometry(0.1, 0.02, 1.1).rotateY(Math.PI / 4).translate(x, gy(0, 0.75) + 0.05, 0.75), PAINT),
        );
      }
      // the dock on the wall: a roll-up door in its frame, a kerb under it, two rubber bumpers, a lamp over it
      const DW = 2.9;
      const DH = 3.3;
      parts.push(
        tinted(new BoxGeometry(DW, DH, 0.06).translate(0, DH / 2 + 0.25, 0.05), 0x8b9097),
        tinted(new BoxGeometry(0.16, DH + 0.3, 0.14).translate(-DW / 2 - 0.08, (DH + 0.3) / 2 + 0.1, 0.07), 0x2c2f33),
        tinted(new BoxGeometry(0.16, DH + 0.3, 0.14).translate(DW / 2 + 0.08, (DH + 0.3) / 2 + 0.1, 0.07), 0x2c2f33),
        tinted(new BoxGeometry(DW + 0.32, 0.2, 0.16).translate(0, DH + 0.35, 0.08), 0x2c2f33),
        tinted(new BoxGeometry(W, 0.25, 0.3).translate(0, 0.125, 0.15), 0x9a978f),
      );
      // (the door's slats)
      for (let y = 0.5; y < DH + 0.2; y += 0.3)
        parts.push(tinted(new BoxGeometry(DW - 0.04, 0.03, 0.02).translate(0, y, 0.09), 0x6f747b));
      for (const s of [-1, 1])
        parts.push(
          tinted(new BoxGeometry(0.3, 0.5, BAY_BUMP - 0.04).translate(s * 1.05, 0.95, BAY_BUMP / 2), 0x18191b),
        );
      const head = new Mesh(new BoxGeometry(0.6, 0.1, 0.26).translate(0, DH + 0.62, 0.2), this.yardLamp);
      g.add(head);
    }
    // its signal: a head on the wall beside the door, red over green
    parts.push(tinted(new BoxGeometry(0.24, 0.56, 0.14).translate(W / 2 - 0.05, 2.75, 0.07), 0x202225));
    const m = new Mesh(mergeGeometries(parts, false), this.paint);
    for (const p of parts) p.dispose();
    m.receiveShadow = true;
    g.add(m);
    const red = new MeshBasicMaterial({ color: 0x3a1512 });
    const green = new MeshBasicMaterial({ color: 0x12301a });
    red.userData.own = green.userData.own = true;
    const lens = (mat: MeshBasicMaterial, y: number) => {
      const l = new Mesh(new SphereGeometry(0.085, 10, 8), mat);
      l.position.set(W / 2 - 0.05, y, 0.15);
      g.add(l);
    };
    lens(red, 2.88);
    lens(green, 2.62);
    if (dress) {
      const pt = lang() === "pt";
      const tex = wordsTex(pt ? ["CARGA E DESCARGA"] : ["LOADING ONLY"]);
      if (tex) {
        this.texes.push(tex);
        const mat = new MeshStandardMaterial({
          map: tex,
          transparent: true,
          depthWrite: false,
          roughness: 0.8,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });
        this.tp.light.patch(mat);
        this.decalMats.push(mat);
        // (read from the way in: its feet toward the mouth)
        const words = new Mesh(new PlaneGeometry(W - 0.5, 0.62).rotateX(-Math.PI / 2), mat);
        words.position.set(0, gy(0, L - 1.1) + 0.062, L - 1.1);
        words.receiveShadow = true;
        g.add(words);
      }
    }
    g.position.set(bay.x, y0, bay.z);
    g.rotation.y = Math.atan2(ca, sa);
    this.root.add(g);
    this.bays.set(b.key, { bay, sig, red, green });
    return g;
  }

  private dropDepot(d: { g: Group; look: DepotLook | null }) {
    if (d.look && this.depotMats) dropDepotLook(d.look, this.depotMats);
    else this.drop(d.g);
  }
  /** A depot's dressing taken away (moved, or gone). */
  private drop(g: Group) {
    g.removeFromParent();
    g.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      // (its own board's, not the shared paints)
      const mat = m.material as MeshBasicMaterial;
      if (!mat.userData?.own) return;
      if (mat.map) {
        const i = this.texes.indexOf(mat.map as CanvasTexture);
        if (i >= 0) this.texes.splice(i, 1);
        mat.map.dispose();
      }
      mat.dispose();
    });
  }

  /** A depot: its dock and bays, pallets, roll cages, the dispatcher's lit board, a yard light — laid out in its kit's
   *  frame (shared depots.ts: +x along its front, +z out of its door) and put where it is, turned its way. */
  private buildDepot(k: GroundsModule.DepotKit): { g: Group; glow: Sprite } {
    const g = new Group();
    g.name = `depot-dressing-${k.key}`;
    const c = Math.cos(k.turn);
    const sn = Math.sin(k.turn);
    const at = (lx: number, lz: number): [number, number] => [k.x + lx * c + lz * sn, k.z - lx * sn + lz * c];
    const local = (wx: number, wz: number): [number, number] => {
      const dx = wx - k.x;
      const dz = wz - k.z;
      return [dx * c - dz * sn, dx * sn + dz * c];
    };
    const b = this.G.BUILDINGS.find((x) => x.key === k.key);
    const parts: BufferGeometry[] = [];
    const put = (geo: BufferGeometry, lx: number, lz: number, dy = 0, ry = 0) => {
      const [x, z] = at(lx, lz);
      parts.push(geo.rotateY(ry + k.turn).translate(x, this.ground(x, z) + dy, z));
    };
    const Y = DEPOT_YARD;
    const S = DEPOT_SHED;
    // the yard's bays painted: a line either side of each van's, pickup's, scooter's, box truck's (nosed in) and the
    // lorry's long one along the far side
    DEPOT_BAYS_LOCAL.forEach((bay, i) => {
      const lorry = i === 4;
      const len = lorry ? 19 : i >= 5 ? 2.4 : i === 3 ? 8 : 5.6;
      const w = i >= 5 ? 1.3 : 3.2;
      // (a nosed-in bay runs out from the shed's side of the yard; the lorry's along it)
      for (const s of [-1, 1]) {
        if (lorry) {
          const x = bay.x - len / 2 + 3;
          put(tinted(new BoxGeometry(len, 0.02, 0.1), WHITE), x, bay.z + (s * w) / 2, 0.012);
        } else {
          const z = Y.z0 + 0.3 + len / 2;
          put(tinted(new BoxGeometry(0.1, 0.02, len), WHITE), bay.x + (s * w) / 2, z, 0.012);
        }
      }
    });
    // pallets: a stack of four by the shed's far end, two loose; their slats and blocks
    const pallet = (n: number) => {
      const ps: BufferGeometry[] = [];
      for (let i = 0; i < 5; i++)
        ps.push(tinted(new BoxGeometry(1.2, 0.022, 0.14).translate(0, 0.13, -0.4 + i * 0.2), 0xa98352));
      for (const zz of [-0.4, 0, 0.4])
        for (const xx of [-0.5, 0, 0.5])
          ps.push(tinted(new BoxGeometry(0.12, 0.1, 0.12).translate(xx, 0.05, zz), 0x8c6a3f));
      for (let i = 0; i < 3; i++)
        ps.push(tinted(new BoxGeometry(1.2, 0.02, 0.12).translate(0, 0.01, -0.4 + i * 0.4), 0xa98352));
      const one = mergeGeometries(ps, false);
      for (const p of ps) p.dispose();
      return one.translate(0, n * 0.145, 0);
    };
    for (let n = 0; n < 4; n++) put(pallet(n), S.hx - 1.4, Y.z0 + 1.2, 0, 0.05 * n);
    put(pallet(0), S.hx - 3.0, Y.z0 + 1.5, 0, 0.4);
    put(pallet(0), S.hx - 1.6, Y.z0 + 2.9, 0, -0.2);
    // roll cages: wire frames on castors, parcels inside — two beside the dock's door
    const cage = () => {
      const ps: BufferGeometry[] = [];
      const W = 0.8;
      const Dp = 0.7;
      const H = 1.75;
      for (const x of [-W / 2, W / 2])
        for (const z of [-Dp / 2, Dp / 2])
          ps.push(tinted(new BoxGeometry(0.03, H, 0.03).translate(x, H / 2 + 0.12, z), 0x9aa3ab));
      for (let i = 0; i < 5; i++) {
        const y = 0.15 + (i * (H - 0.05)) / 4;
        ps.push(tinted(new BoxGeometry(W, 0.015, 0.015).translate(0, y, -Dp / 2), 0x9aa3ab));
        ps.push(tinted(new BoxGeometry(0.015, 0.015, Dp).translate(-W / 2, y, 0), 0x9aa3ab));
        ps.push(tinted(new BoxGeometry(0.015, 0.015, Dp).translate(W / 2, y, 0), 0x9aa3ab));
      }
      ps.push(tinted(new BoxGeometry(W, 0.03, Dp).translate(0, 0.13, 0), 0x6f777e));
      for (const x of [-W / 2 + 0.06, W / 2 - 0.06])
        for (const z of [-Dp / 2 + 0.06, Dp / 2 - 0.06])
          ps.push(
            tinted(new CylinderGeometry(0.05, 0.05, 0.04, 10).rotateX(Math.PI / 2).translate(x, 0.05, z), 0x1b1b1d),
          );
      // (parcels in it, kraft brown, stacked a little askew)
      for (let i = 0; i < 6; i++)
        ps.push(
          tinted(
            new BoxGeometry(0.34, 0.26, 0.28)
              .rotateY(((i * 37) % 11) * 0.03 - 0.15)
              .translate(((i % 2) - 0.5) * 0.36, 0.28 + Math.floor(i / 2) * 0.27, 0.05),
            i % 3 ? 0xb88a55 : 0xa47a48,
          ),
        );
      const one = mergeGeometries(ps, false);
      for (const p of ps) p.dispose();
      return one;
    };
    const [dx, dz] = b ? local(doorAt(b, 0).x, doorAt(b, 0).z) : [0, S.hz];
    put(cage(), dx - 3.1, dz + 0.7, 0, 0.1);
    put(cage(), dx - 4.1, dz + 0.75, 0, -0.05);
    // the yard light: a pole at the yard's far corner, its head over the yard
    const lx = Y.x1 - 0.6;
    const lz = Y.z1 - 0.6;
    put(tinted(new CylinderGeometry(0.08, 0.11, 7, 10).translate(0, 3.5, 0), 0x4a4d50), lx, lz);
    put(tinted(new BoxGeometry(1.4, 0.08, 0.08).translate(-0.6, 6.9, -0.4).rotateY(-0.6), 0x4a4d50), lx, lz);
    const m = new Mesh(mergeGeometries(parts, false), this.paint);
    for (const p of parts) p.dispose();
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    // (its lamp head: emissive, and its glow at night)
    const head = new Mesh(new BoxGeometry(0.55, 0.12, 0.3), this.yardLamp);
    const [hx, hz] = at(lx - 1.15, lz - 0.6);
    const [px, pz] = at(lx, lz);
    const hy = this.ground(px, pz) + 6.82;
    head.position.set(hx, hy, hz);
    head.rotation.y = -0.6 + k.turn;
    g.add(head);
    const glow = new Sprite(this.glowMat);
    glow.position.set(hx, hy - 0.15, hz);
    glow.scale.set(3.2, 3.2, 1);
    g.add(glow);
    // the dispatcher's board over her window: lit amber letters on black — the loads waiting
    const pt = lang() === "pt";
    const tex = textTex(
      pt ? ["DEPÓSITO · CARGAS", "COMIDA · ENCOMENDAS · CARGA"] : ["DEPOT · LOADS", "FOOD · PARCELS · CARGO"],
      512,
      160,
      true,
    );
    if (tex) this.texes.push(tex);
    const boardMat = new MeshBasicMaterial({ map: tex, color: 0xffffff });
    boardMat.userData.own = true;
    const board = new Mesh(new PlaneGeometry(2.2, 0.68), boardMat);
    const [wx, wz] = at(DEPOT_WINDOW.x, DEPOT_WINDOW.z + 0.05);
    board.position.set(wx, this.ground(wx, wz) + 2.75, wz);
    board.rotation.y = k.turn;
    g.add(board);
    this.root.add(g);
    return { g, glow };
  }

  dispose() {
    this.dead = true;
    for (const sl of this.still.values()) sl.dispose();
    this.still.clear();
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const g of this.stacks.children) dropPallet(g as Group);
    this.paint.dispose();
    this.ringMat.dispose();
    this.lampMat.dispose();
    for (const m of this.ghostMats) m.dispose();
    this.yardLamp.dispose();
    this.glowMat.dispose();
    this.guideTex?.dispose();
    (this.guideSign.material as MeshBasicMaterial).dispose();
    for (const m of this.decalMats) m.dispose();
    // (the life looks' own: their faces' materials and the board's picture)
    for (const d of this.depots.values()) this.dropDepot(d);
    this.depots.clear();
    for (const t of this.texes) t.dispose();
    this.depotMats?.dispose();
  }
}
