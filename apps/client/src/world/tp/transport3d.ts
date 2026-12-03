import { DEPOT_BAYS_LOCAL, DEPOT_SHED, DEPOT_WINDOW, DEPOT_YARD } from "@yutopia/shared/depots";
import type * as GroundsModule from "@yutopia/shared/grounds";
import { backPoint, type CargoKind, DOCK_REACH, DOCKS, type RunView } from "@yutopia/shared/transport";
import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector3,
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
  liveryTex,
  sayOnBoard,
} from "./depot3d";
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
// - the depot's livery on its fleet: a white band with a navy pinstripe down each side, "DEPOT" on a navy panel (a
//   box truck's box, the vans', the lorry's trailer).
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
  private readonly docks = new Map<string, Group>();
  /** the kerb bays laid (`kerbBay`): their middle, the street's way, out from the door; length and width */
  private readonly kerbs = new Map<
    string,
    { x: number; z: number; tx: number; tz: number; nx: number; nz: number; L: number; W: number }
  >();
  /** the fleet's models wrapped (plan 157 F9a): their wrap (null: none yet), `done` both sides on (or a kind not
   *  wrapped), else tried again from `at` (ms) — a door open, say — less often each time; dropped with them */
  private readonly liveried = new Map<Object3D, { g: Group | null; done: boolean; n: number; at: number }>();
  /** a material a wrap picture (shared by every model of a kind and size) */
  private readonly liveryMats = new Map<Texture, MeshStandardMaterial>();
  private readonly decalMats: MeshStandardMaterial[] = [];
  private readonly texes: CanvasTexture[] = [];
  private tick = 0;
  private dead = false;

  constructor(
    private readonly tp: ThirdPersonView,
    private readonly G: G,
  ) {
    this.root.name = "transport";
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
    if (this.tick++ % 15 === 0) {
      this.places(c);
      this.liveries(c);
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
      for (const [key, [cargo, n]] of Object.entries(seen)) {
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
        sl.set(n, cargoRev());
        if (sl.group.parent !== at.root) at.root.add(sl.group);
      }
    for (const [k, sl] of this.still)
      if (!keep.has(k)) {
        sl.dispose();
        this.still.delete(k);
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
    const v = vid ? c.room?.state.vehicles.get(vid) : undefined;
    const dock = r?.kind === "cargo" ? (r.left > 0 ? r.from : (r.to[0] ?? null)) : null;
    if (!r || !dock || !v || !c.cars?.driving()) {
      this.guide.visible = false;
      return;
    }
    const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
    const d = Math.hypot(back.x - dock.x, back.z - dock.z);
    if (d > 30) {
      this.guide.visible = false;
      return;
    }
    if (!this.guide.visible) {
      const kb = dock.building ? this.kerbs.get(dock.building) : undefined;
      if (kb) {
        // (a kerb bay's: on the pavement by its far end — the way the back comes in — facing the street)
        const end = (back.x - kb.x) * kb.tx + (back.z - kb.z) * kb.tz >= 0 ? 1 : -1;
        const x = kb.x - kb.nx * (kb.W / 2 + 0.6) + kb.tx * end * (kb.L / 2);
        const z = kb.z - kb.nz * (kb.W / 2 + 0.6) + kb.tz * end * (kb.L / 2);
        this.guide.position.set(x, this.ground(x, z), z);
        this.guide.rotation.y = Math.atan2(kb.nx, kb.nz);
      } else {
        // (beside the bay: across the way in, from the building's door)
        const b = dock.building ? this.G.BUILDINGS.find((x) => x.key === dock.building) : undefined;
        const n = b ? doorAt(b, 0) : { nx: 0, nz: 1 };
        const sx = -n.nz;
        const sz = n.nx;
        const x = dock.x + sx * 2.4;
        const z = dock.z + sz * 2.4;
        this.guide.position.set(x, this.ground(x, z), z);
        this.guide.rotation.y = Math.atan2(n.nx, n.nz);
      }
      this.guide.visible = true;
    }
    this.lampMat.color.setHex(d <= DOCK_REACH ? 0xff3b2e : d <= DOCK_REACH + 4 ? 0xffb02e : 0x46d26a);
    const text = d <= DOCK_REACH ? "STOP" : `${d.toFixed(1)} m`;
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
    for (const d of DOCKS) {
      if (d.building === "depot") continue;
      const b = this.G.BUILDINGS.find((x) => x.key === d.building);
      if (!b) continue;
      const at = doorAt(b, 0);
      const near = Math.hypot(me.x - at.x, me.y - at.z) < NEAR;
      let g = this.docks.get(d.building);
      if (!g && near) {
        g = this.dockBay(b);
        this.docks.set(d.building, g);
      }
      if (g) g.visible = near && c.level === 0;
    }
  }

  /** (2026-12-03, the user: "vaga junto ao meio-fio") the street a door gives onto: walked out from the door
   *  till inside a way's carriageway (within 12 m) — where its kerb is, out from the door, and the way's run there.
   *  Null for a yard's door (the silo's, the skate hall's): its bay painted out from the door as before. */
  private kerbOf(b: GroundsModule.Building): { out: number; tx: number; tz: number } | null {
    const at = doorAt(b, 0);
    for (let o = 0; o <= 12; o += 0.25) {
      const x = at.x + at.nx * o;
      const z = at.z + at.nz * o;
      for (const w of this.G.WAYS)
        for (let i = 0; i < w.line.length; i++) {
          const [lx, lz] = w.line[i];
          if (Math.hypot(lx - x, lz - z) >= this.G.wayHalf(w, i) * 0.98) continue;
          const [ax, az] = w.line[Math.max(0, i - 1)];
          const [bx, bz] = w.line[Math.min(w.line.length - 1, i + 1)];
          const l = Math.hypot(bx - ax, bz - az) || 1;
          return { out: o, tx: (bx - ax) / l, tz: (bz - az) / l };
        }
    }
    return null;
  }

  /** a dock's bay: at the kerb in front of the door when a street runs past (`kerbBay`), else painted out from
   *  the door into its yard (a vehicle's width, its length out) with two rubber bumpers on the wall */
  private dockBay(b: GroundsModule.Building): Group {
    const k = this.kerbOf(b);
    return k ? this.kerbBay(b, k) : this.yardBay(b);
  }

  /** a loading bay in the lane by the kerb, in front of the door: a yellow box along the street, hatched at its
   *  ends, "CARGA E DESCARGA" / "LOADING ONLY" painted in it (the dock's stop, 4 m out, is in it) */
  private kerbBay(b: GroundsModule.Building, k: { out: number; tx: number; tz: number }): Group {
    const g = new Group();
    g.name = `dock-${b.key}`;
    const at = doorAt(b, 0);
    const W = 2.7;
    const L = 11;
    const line = 0.12;
    const cx = at.x + at.nx * (k.out + W / 2);
    const cz = at.z + at.nz * (k.out + W / 2);
    // (local z along the street, local x across it — +x away from the kerb)
    const across = Math.sign(at.nx * -k.tz + at.nz * k.tx) || 1;
    const parts: BufferGeometry[] = [
      tinted(new BoxGeometry(line, 0.02, L).translate(-W / 2, 0.01, 0), PAINT),
      tinted(new BoxGeometry(line, 0.02, L).translate(W / 2, 0.01, 0), PAINT),
      tinted(new BoxGeometry(W + line, 0.02, line).translate(0, 0.01, -L / 2), PAINT),
      tinted(new BoxGeometry(W + line, 0.02, line).translate(0, 0.01, L / 2), PAINT),
    ];
    // (its ends hatched: a vehicle's not to stand over them)
    for (const e of [-1, 1])
      for (let i = 0; i < 3; i++)
        parts.push(
          tinted(
            new BoxGeometry(0.1, 0.02, 1.3)
              .rotateY(Math.PI / 4)
              .translate(-W / 2 + 0.55 + i * 0.8, 0.012, e * (L / 2 - 0.75)),
            PAINT,
          ),
        );
    const m = new Mesh(mergeGeometries(parts, false), this.paint);
    for (const p of parts) p.dispose();
    m.receiveShadow = true;
    g.add(m);
    // the words, along the bay, read from the lane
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
      const words = new Mesh(new PlaneGeometry(6, 1.1).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), mat);
      words.position.y = 0.022;
      words.rotation.y = across > 0 ? Math.PI : 0;
      words.receiveShadow = true;
      g.add(words);
    }
    g.position.set(cx, this.ground(cx, cz), cz);
    g.rotation.y = Math.atan2(k.tx, k.tz);
    this.root.add(g);
    this.kerbs.set(b.key, { x: cx, z: cz, tx: k.tx, tz: k.tz, nx: at.nx, nz: at.nz, L, W });
    return g;
  }

  /** a dock's bay painted out from its door (a vehicle's width, its length out) and two rubber bumpers on the wall */
  private yardBay(b: GroundsModule.Building): Group {
    const g = new Group();
    g.name = `dock-${b.key}`;
    const at = doorAt(b, 0.02);
    const y = this.ground(at.x + at.nx * 4, at.z + at.nz * 4);
    const W = 3.6;
    const L = 9;
    const line = 0.12;
    const parts: BufferGeometry[] = [
      // (its sides and its mouth; a hatched apron by the wall)
      tinted(new BoxGeometry(line, 0.02, L).translate(-W / 2, 0.01, L / 2), PAINT),
      tinted(new BoxGeometry(line, 0.02, L).translate(W / 2, 0.01, L / 2), PAINT),
      tinted(new BoxGeometry(W + line, 0.02, line).translate(0, 0.01, L), PAINT),
    ];
    for (let i = 0; i < 5; i++)
      parts.push(
        tinted(
          new BoxGeometry(0.1, 0.02, 1.1).rotateY(Math.PI / 4).translate(-W / 2 + 0.5 + i * 0.68, 0.012, 0.7),
          PAINT,
        ),
      );
    // the bumpers: black rubber blocks either side of the door, a hand off the wall
    for (const s of [-1, 1])
      parts.push(tinted(new BoxGeometry(0.28, 0.42, 0.14).translate(s * 1.35, 1.05, 0.07), 0x18191b));
    const m = new Mesh(mergeGeometries(parts, false), this.paint);
    for (const p of parts) p.dispose();
    m.receiveShadow = true;
    g.add(m);
    g.position.set(at.x, y, at.z);
    g.rotation.y = Math.atan2(at.nx, at.nz);
    this.root.add(g);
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
    if (b) g.add(this.dockBay(b));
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

  // ── the depot's livery on its fleet ──
  private liveries(c: WorldController) {
    const list = c.cars?.depotModels() ?? [];
    const now = new Set<Object3D>();
    const t = performance.now();
    const drop = (g: Group | null) => {
      if (!g) return;
      g.removeFromParent();
      for (const m of g.children) (m as Mesh).geometry.dispose();
    };
    for (const { root, kind } of list) {
      now.add(root);
      const had = this.liveried.get(root);
      if (had && (had.done || t < had.at)) continue;
      if (kind !== "van" && kind !== "boxtruck" && kind !== "trailer") {
        this.liveried.set(root, { g: null, done: true, n: 0, at: 0 });
        continue;
      }
      const d = this.decal(root, kind);
      // (its meshes not in yet: asked again next time)
      if (d === undefined) continue;
      // (a side that didn't fit — its door open, a load against it — tried again in 1, 2, 4… s, every 30 s at most)
      const n = (had?.n ?? 0) + 1;
      const got = d?.children.length ?? 0;
      if (got < (had?.g?.children.length ?? 0)) {
        drop(d);
        this.liveried.set(root, {
          ...(had as { g: Group | null }),
          done: false,
          n,
          at: t + Math.min(30_000, 500 * 2 ** n),
        });
        continue;
      }
      drop(had?.g ?? null);
      if (d) root.add(d);
      this.liveried.set(root, { g: d, done: got >= 2, n, at: t + Math.min(30_000, 500 * 2 ** n) });
    }
    // (a model gone — parked away, made again: its wrap's planes with it; the materials are the pictures', kept)
    for (const [root, e] of this.liveried) {
      if (now.has(root)) continue;
      drop(e.g);
      this.liveried.delete(root);
    }
  }
  /** the band and panel on both sides of a model, fitted to its own size (its meshes' bounds in its frame) */
  private decal(root: Object3D, kind: string): Group | null | undefined {
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const box = new Box3();
    const one = new Box3();
    const rel = new Matrix4();
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.geometry) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      if (!bb) return;
      one.copy(bb).applyMatrix4(rel.multiplyMatrices(inv, m.matrixWorld));
      box.union(one);
    });
    if (box.isEmpty()) return undefined;
    const len = box.max.x - box.min.x;
    const h = box.max.y - box.min.y;
    if (len < 1 || h < 0.5) return undefined;
    // (the model's nose is −x: a box truck's box the back 60% of it; a van's and a trailer's all of it) — (plan 157 F9a)
    // one wrap a side over its box, from the swoosh at its foot to near its roof: where its side really is found by
    // rays at it (the bounds take in its mirrors and whatever sticks out), the wrap as long as the side runs flat there
    const y0 = box.min.y + h * (kind === "van" ? 0.22 : 0.35);
    const y1 = box.min.y + h * (kind === "van" ? 0.6 : 0.93);
    const H = y1 - y0;
    const xa = kind === "boxtruck" ? box.max.x - len * 0.62 : box.min.x + len * 0.03;
    const xb = box.max.x - len * 0.02;
    const meshes: Mesh[] = [];
    root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m.visible && m.name !== "depot-livery") meshes.push(m);
    });
    const ray = new Raycaster();
    const o = new Vector3();
    const d = new Vector3();
    const toWorld = root.matrixWorld;
    const back = new Matrix4().copy(toWorld).invert();
    const sideAt = (x: number, y: number, s: number): number | null => {
      o.set(x, y, s * (Math.max(Math.abs(box.max.z), Math.abs(box.min.z)) + 2)).applyMatrix4(toWorld);
      d.set(0, 0, -s).transformDirection(toWorld);
      ray.set(o, d);
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? hit.point.clone().applyMatrix4(back).z : null;
    };
    const g = new Group();
    g.name = "depot-livery";
    const pt = lang() === "pt";
    for (const s of [-1, 1]) {
      const N = 40;
      // (rays low and high on the wrap: a cab the box's side lines up with at its waist is lower and set in up top)
      const zs: { x: number; lo: number | null; hi: number | null }[] = [];
      for (let i = 0; i <= N; i++) {
        const x = xa + ((xb - xa) * i) / N;
        zs.push({ x, lo: sideAt(x, y0 + H * 0.2, s), hi: sideAt(x, y0 + H * 0.85, s) });
      }
      const got = zs.filter((q) => q.lo !== null).map((q) => (q.lo as number) * s);
      if (got.length < 4) continue;
      // (the side's plane: the outermost the most of it reaches — mirrors and steps are short)
      got.sort((a, b) => a - b);
      const side = got[Math.floor(got.length * 0.4)];
      const on = (v: number | null) => v !== null && Math.abs(v * s - side) < 0.06;
      // (the longest unbroken run flat at both heights: the box's side, not the cab beyond a gap)
      let best = [0, -1];
      let from = -1;
      for (let i = 0; i <= N + 1; i++) {
        const ok = i <= N && on(zs[i].lo) && on(zs[i].hi);
        if (ok && from < 0) from = i;
        if (!ok && from >= 0) {
          if (i - 1 - from > best[1] - best[0]) best = [from, i - 1];
          from = -1;
        }
      }
      if (best[1] - best[0] < 3) continue;
      const fx0 = zs[best[0]].x;
      const fx1 = zs[best[1]].x;
      const L = fx1 - fx0;
      if (L < 1) continue;
      // (sat on the outermost of the side's own trims across it — a body-coloured stripe stood proud shows through)
      let out = side;
      for (let i = best[0]; i <= best[1]; i += 2)
        for (let f = 0.05; f < 1; f += 0.15) {
          const v = sideAt(zs[i].x, y0 + H * f, s);
          if (v !== null && v * s > out && v * s - side < 0.06) out = v * s;
        }
      const z = s * (out + 0.012);
      // (the far side's nose on its picture's right: its own picture, mirrored round)
      const tex = liveryTex(kind, pt, L / H, s < 0);
      if (!tex) continue;
      let mat = this.liveryMats.get(tex);
      if (!mat) {
        mat = new MeshStandardMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.04,
          roughness: 0.42,
          metalness: 0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        });
        this.tp.light.patch(mat);
        this.liveryMats.set(tex, mat);
      }
      const m = new Mesh(new PlaneGeometry(L, H), mat);
      m.name = "depot-livery";
      m.position.set((fx0 + fx1) / 2, (y0 + y1) / 2, z);
      if (s < 0) m.rotation.y = Math.PI;
      g.add(m);
    }
    return g.children.length ? g : null;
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
    this.paint.dispose();
    this.ringMat.dispose();
    this.lampMat.dispose();
    this.yardLamp.dispose();
    this.glowMat.dispose();
    this.guideTex?.dispose();
    (this.guideSign.material as MeshBasicMaterial).dispose();
    for (const m of this.decalMats) m.dispose();
    for (const m of this.liveryMats.values()) m.dispose();
    for (const e of this.liveried.values()) {
      e.g?.removeFromParent();
      for (const m of e.g?.children ?? []) (m as Mesh).geometry.dispose();
    }
    this.liveried.clear();
    // (the life looks' own: their faces' materials and the board's picture)
    for (const d of this.depots.values()) this.dropDepot(d);
    this.depots.clear();
    for (const t of this.texes) t.dispose();
    this.depotMats?.dispose();
  }
}
