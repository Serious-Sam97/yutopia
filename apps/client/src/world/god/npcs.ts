import { byteFace, faceByte, parseAvatar } from "@yutopia/shared";
import { homesOf } from "@yutopia/shared/car";
import { buildLanes, type LaneGraph, nearestLane, pointOn } from "@yutopia/shared/car/lanes";
import {
  BUILDINGS,
  editsVersion,
  inLandBounds,
  SHELTER_IN,
  STREET,
  terrainAt,
  WAYS,
  waterAt,
  wayAt,
} from "@yutopia/shared/grounds";
import { buildingAt } from "@yutopia/shared/grounds-buildings";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import {
  type BusStop,
  DRIVING_TYPES,
  jobFor,
  type NpcPlaceDef,
  type NpcWork,
  npcDrivable,
  PLACE_LIMITS,
  type PlacedType,
  placeOf,
  placesOf,
  type RoutePoint,
} from "@yutopia/shared/npc/places";
import type { Structure } from "@yutopia/shared/structure";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  Raycaster,
  type Scene,
  Vector2,
} from "three";
import { cast } from "@/lib/admin";
import { tr } from "@/lib/i18n";
import { type GodFloor, type GodHud, type GodNpcRow, hud, toast } from "../store";
import type { Body3, ThirdPersonView } from "../tp/view";

/** (plan 143) A type that drives: a drive-by or a bus driver. */
const isDriving = (t: string | undefined): boolean => !!t && (DRIVING_TYPES as readonly string[]).includes(t);

// God mode's NPCs (docs/plan/121-npcs-on-the-map.md, phases 7–9): the cast listed (the API's: the made ones and the
// town's, not Vortex — F3.2a), one held under the pointer as themselves and put down with a click (R turns them), then
// what their type needs — a circle's size (wander), stops clicked one after another (route, Enter ends it), a home (a
// town building clicked) —; Select's NPC picked, dragged, turned, taken off the map. All of it the draft's `npcs`
// section (F1a), one place each (F2a). Inside (F4c, F4.1a): a town building's storey or a studio floor shown with its
// outside cut away (the 3D view's level, the controller's viewLevel), the pointer on that floor's plane. The draft's
// placed people drawn for the admin alone (tp.godBodies), their circles and routes as lines.

type Frame = { y: number };
/** A spot on a floor: the land (level 0) or the inside shown. */
export type Spot = { x: number; z: number; level: number } | null;
export interface NpcsHost {
  draft(): GroundsEdits;
  published(): GroundsEdits;
  change(next: GroundsEdits): void;
  snap(): GodHud["snap"];
  tp(): ThirdPersonView | null;
  structure(): Structure | null;
  /** the land's height under (x, z) where people stand on it (the world's grid) */
  ground(x: number, z: number): number;
}
const RAD = Math.PI / 180;
const AMBER = 0xf1d79a;
const GREEN = 0x8fd18a;
const RED = 0xe0705a;
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const PICK_R = 0.9;

/** Every NPC placed as these edits have them, kept whole in `add` (a placement's change folded in). */
export function putPlace(e: GroundsEdits, d: NpcPlaceDef): GroundsEdits {
  const s = e.npcs ?? {};
  const add = (s.add ?? []).filter((p) => p.key !== d.key);
  const change = { ...(s.change ?? {}) };
  delete change[d.key];
  const remove = (s.remove ?? []).filter((k) => k !== d.key);
  return {
    ...e,
    npcs: {
      add: [...add, d],
      ...(Object.keys(change).length ? { change } : {}),
      ...(remove.length ? { remove } : {}),
    },
  };
}
export function dropPlace(e: GroundsEdits, key: string): GroundsEdits {
  const s = e.npcs;
  if (!s) return e;
  const add = (s.add ?? []).filter((p) => p.key !== key);
  const change = { ...(s.change ?? {}) };
  delete change[key];
  const remove = (s.remove ?? []).filter((k) => k !== key);
  const out = { ...e };
  if (add.length || Object.keys(change).length || remove.length)
    out.npcs = {
      ...(add.length ? { add } : {}),
      ...(Object.keys(change).length ? { change } : {}),
      ...(remove.length ? { remove } : {}),
    };
  else delete out.npcs;
  return out;
}

export class NpcsTool {
  private readonly root = new Group();
  private readonly lines: Line[] = [];
  private readonly ray = new Raycaster();
  private looks = new Map<string, ReturnType<typeof parseAvatar>>();
  private loading = false;
  /** the pointer's spot this frame (the held one drawn there) */
  private at: Spot = null;
  /** the world's placed NPCs (`place:<key>`) the draft moves or takes off the map: not drawn for the admin, the
   *  draft's own drawn instead */
  hidden: ReadonlySet<string> = new Set();
  // one dragged: its key, where it is now, the grab's offset
  private drag: { key: string; x: number; z: number; off: [number, number]; moved: boolean } | null = null;

  constructor(
    private readonly host: NpcsHost,
    scene: Scene,
  ) {
    this.root.renderOrder = 999;
    scene.add(this.root);
  }

  private get o() {
    return hud.get().god.npcs;
  }
  private setO(p: Partial<GodHud["npcs"]>) {
    hud.set((s) => ({ god: { ...s.god, npcs: { ...s.god.npcs, ...p } } }));
  }
  private row(key: string): GodNpcRow | undefined {
    return this.o.cast?.find((r) => r.key === key);
  }
  private label(key: string): string {
    const r = this.row(key);
    return r?.name || r?.role || key;
  }
  private look(key: string) {
    const s = this.row(key)?.look ?? "";
    let l = this.looks.get(s);
    if (!l) {
      l = parseAvatar(s || "{}");
      this.looks.set(s, l);
    }
    return l;
  }

  // ── the cast ──
  /** The cast from the API (once; again on asking): the NPCs tool's list. */
  load(again = false) {
    if (this.loading || (this.o.cast && !again)) return;
    this.loading = true;
    cast
      .list()
      .then((r) => {
        this.setO({
          failed: false,
          cast: r.npcs
            .filter((d) => d.behaviour.type !== "vortex")
            .map((d) => ({
              key: d.key,
              name: d.name,
              role: d.role.en,
              town: d.town,
              type: d.behaviour.type,
              look: d.look ? JSON.stringify(d.look) : "",
            })),
        });
      })
      .catch(() => {
        this.setO({ failed: true });
        toast(tr("godNpcCastFailed"), "warn");
      })
      .finally(() => {
        this.loading = false;
      });
  }

  // ── where the pointer is ──
  /** The spot under the pointer: on the land, or (inside shown) on that floor's plane. */
  spotAt(clientX: number, clientY: number): Spot {
    const tp = this.host.tp();
    if (!tp) return null;
    const fl = this.o.floor;
    if (!fl) {
      const g = tp.landUnder(clientX, clientY);
      return g ? { x: g.x, z: g.z, level: 0 } : null;
    }
    // (the floor shown is the scene's 0)
    const r = tp.renderer.domElement.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    this.ray.setFromCamera(
      new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1),
      tp.camera,
    );
    const o = this.ray.ray.origin;
    const d = this.ray.ray.direction;
    if (d.y >= -1e-4) return null;
    const t = -o.y / d.y;
    return { x: o.x + d.x * t, z: o.z + d.z * t, level: fl.level };
  }
  private snapped(x: number, z: number): [number, number] {
    const s = this.host.snap();
    return s ? [Math.round(x / s) * s, Math.round(z / s) * s] : [r2(x), r2(z)];
  }
  /** Why no one can stand at (x, z) of this floor, or null. */
  blocked(at: NonNullable<Spot>): string | null {
    if (at.level === 0) {
      if (!inLandBounds(at.x, at.z)) return tr("godNpcOff");
      if (waterAt(at.x, at.z)) return tr("godNpcWater");
      if (buildingAt(at.x, at.z)) return tr("godNpcBuilding");
      return null;
    }
    const f = this.host.structure()?.floors.find((q) => q.index === at.level);
    if (!f) return tr("godNpcFloorOff");
    const { x0, y0, w, h } = f.grid;
    return at.x >= x0 && at.x <= x0 + w && at.z >= y0 && at.z <= y0 + h ? null : tr("godNpcFloorOff");
  }

  // ── the draft's ──
  /** The placed one under `at` on its floor (the nearest within reach), or null. */
  hits(at: Spot): string | null {
    if (!at) return null;
    let best: string | null = null;
    let bd = PICK_R;
    for (const p of placesOf(this.host.draft())) {
      if (p.level !== at.level) continue;
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < bd) {
        bd = d;
        best = p.key;
      }
    }
    return best;
  }
  /** One of the cast held to place (or, already placed, picked — the camera to them is the panel's). */
  hold(key: string | null) {
    if (key && this.row(key)?.type === "vortex") return void toast(tr("godNpcVortex"), "warn");
    this.setO({ held: key, step: "", sel: key && placeOf(this.host.draft(), key) ? key : this.o.sel });
  }
  pick(key: string | null) {
    this.setO({ sel: key, step: "", held: null });
  }
  deselect() {
    this.setO({ sel: null, step: "" });
  }
  /** A click with the NPCs tool: the held one put down; a step's (a route's stop, a home); else one picked. */
  click(at: Spot) {
    const o = this.o;
    if (!at) return;
    if (o.held) return this.place(at);
    if (o.sel && o.step === "route") return this.addStop(at);
    if (o.sel && o.step === "home") return this.setHome(at);
    if (o.sel && o.step === "work") return this.setWork(at);
    if (o.sel && o.step === "car") return this.setCar(at);
    if (o.sel && o.step === "roads") return this.toggleRoad(at);
    if (o.sel && o.step === "stops") return this.addBusStop(at);
    this.pick(this.hits(at));
  }
  // ── (plan 143) a driver's: their car, their roads, a bus's stops ──
  private lanes: { g: LaneGraph; n: number } | null = null;
  /** The lanes as the roads are now (made again when the edits laid change: WAYS is remade in place). */
  private laneGraph(): LaneGraph {
    if (!this.lanes || this.lanes.n !== editsVersion) this.lanes = { g: buildLanes(WAYS), n: editsVersion };
    return this.lanes.g;
  }
  /** Their car: the vehicle (God mode's or the town's) clicked — a bus for a bus driver. */
  private setCar(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p || at.level !== 0) return;
    let best: { id: string; model: string; d: number; x: number; z: number } | null = null;
    for (const h of homesOf(this.host.draft())) {
      const d = Math.hypot(h.x - at.x, h.z - at.z);
      if (d < 6 && npcDrivable(h.model) && (!best || d < best.d))
        best = { id: h.id, model: h.model, d, x: h.x, z: h.z };
    }
    if (!best) return void toast(tr("godNpcNoCar"), "warn");
    // (parked where no road comes near: nowhere to drive it — the server wouldn't take it out)
    if (!nearestLane(this.laneGraph(), best.x, best.z, 400)) return void toast(tr("godNpcNoRoad"), "warn");
    const id = best.id;
    // (one driver a car)
    const other = placesOf(this.host.draft()).find((q) => q.key !== p.key && q.car === id && isDriving(q.type));
    if (other) return void toast(tr("godNpcCarTaken").replace("{name}", this.label(other.key)), "warn");
    if ((p.type === "bus") !== (best.model === "bus"))
      return void toast(tr(p.type === "bus" ? "godNpcNeedBus" : "godNpcNoBus"), "warn");
    this.host.change(putPlace(this.host.draft(), { ...p, car: best.id }));
    toast(tr("godNpcCar").replace("{name}", this.label(p.key)).replace("{car}", best.id), "info");
    this.setO({ step: "" });
  }
  /** A road clicked: one of theirs now, or not (F4a); none of theirs: all roads. */
  private toggleRoad(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p || at.level !== 0) return;
    const w = wayAt(at.x, at.z, 2);
    if (!w || !(w.w.kind === "road" || w.w.kind === "street" || w.w.kind === "driveway"))
      return void toast(tr("godNpcNoRoad"), "warn");
    const had = p.roads ?? [];
    const roads = had.includes(w.w.key)
      ? had.filter((k) => k !== w.w.key)
      : [...had, w.w.key].slice(0, PLACE_LIMITS.roads);
    this.host.change(putPlace(this.host.draft(), { ...p, roads: roads.length ? roads : undefined }));
  }
  /** A bus stop clicked: on the lane nearest it (the kerb side it's clicked on), facing its way. */
  private addBusStop(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p || at.level !== 0) return;
    const g = this.laneGraph();
    // (on or by a shelter — one put down by hand —: the lane in front of it, so the bus pulls up there and the stop
    // takes it for its own, grounds.ts busShelterAt)
    let sh: (typeof STREET)[number] | null = null;
    for (const t of STREET)
      if (
        t.kind === "shelter" &&
        Math.hypot(t.x - at.x, t.z - at.z) < (sh ? Math.hypot(sh.x - at.x, sh.z - at.z) : 3.5)
      )
        sh = t;
    const ask = sh
      ? { x: sh.x + Math.sin(sh.ry) * (SHELTER_IN + 2), z: sh.z + Math.cos(sh.ry) * (SHELTER_IN + 2) }
      : { x: at.x, z: at.z };
    const e = nearestLane(g, ask.x, ask.z, 15);
    if (!e) return void toast(tr("godNpcNoRoad"), "warn");
    const q = pointOn(g.lanes[e.lane].r, e.s);
    const stop: BusStop = { x: r2(q.x), z: r2(q.z), a: r3(q.a) };
    const stops = [...(p.stops ?? []), stop].slice(0, PLACE_LIMITS.stops);
    this.host.change(putPlace(this.host.draft(), { ...p, stops }));
  }
  private place(at: NonNullable<Spot>) {
    const key = this.o.held;
    if (!key) return;
    const [x, z] = this.snapped(at.x, at.z);
    const why = this.blocked({ x, z, level: at.level });
    if (why) return void toast(tr("godThingBlocked").replace("{why}", why), "warn");
    const d = this.host.draft();
    const was = placeOf(d, key);
    // (placed again: their type's needs and home kept, the place new)
    const next: NpcPlaceDef = { ...(was ?? {}), key, x, z, a: r3(this.o.a * RAD), level: at.level };
    this.host.change(putPlace(d, next));
    toast(tr("godNpcPlaced").replace("{name}", this.label(key)), "info");
    this.setO({ held: null, sel: key, step: "" });
  }
  private addStop(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p) return;
    const [x, z] = this.snapped(at.x, at.z);
    const why = this.blocked({ x, z, level: at.level });
    if (why) return void toast(tr("godThingBlocked").replace("{why}", why), "warn");
    const route: RoutePoint[] = [...(p.route ?? []), { x, z, level: at.level }].slice(0, PLACE_LIMITS.route);
    this.host.change(putPlace(this.host.draft(), { ...p, route }));
  }
  /** The route drawn so far: its last stop taken back (Backspace). */
  backStop() {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    // (plan 143: drawing a bus's stops — its last one taken back; picking roads — nothing)
    if (this.o.step === "stops") {
      if (!p?.stops?.length) return;
      const stops = p.stops.slice(0, -1);
      this.host.change(putPlace(this.host.draft(), { ...p, stops: stops.length ? stops : undefined }));
      return;
    }
    if (this.o.step !== "route" || !p?.route?.length) return;
    this.host.change(putPlace(this.host.draft(), { ...p, route: p.route.slice(0, -1) }));
  }
  private setHome(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p) return;
    const b = at.level === 0 ? buildingAt(at.x, at.z) : null;
    // (a town building with a ground storey to stay in: its space's — plan 112)
    const home = b && this.host.structure()?.floors.some((f) => f.space === b && (f.storey ?? 0) === 0) ? b : null;
    if (!home) return void toast(tr("godNpcNoHome"), "warn");
    this.host.change(putPlace(this.host.draft(), { ...p, home }));
    toast(tr("godNpcHome").replace("{name}", this.label(p.key)).replace("{home}", home), "info");
    this.setO({ step: "" });
  }
  /** Their work (plan 123, F2a): a spot clicked on a town building's storey (shown) — or the building itself on the land,
   *  its ground storey's middle —, its job from the building's kind (the panel changes it), a shift of 8–17 (or theirs). */
  private setWork(at: NonNullable<Spot>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p) return;
    const floors = this.host.structure()?.floors ?? [];
    let f = at.level !== 0 ? floors.find((q) => q.index === at.level && q.space) : undefined;
    let x = at.x;
    let z = at.z;
    if (!f && at.level === 0) {
      const b = buildingAt(at.x, at.z);
      f = b ? floors.find((q) => q.space === b && (q.storey ?? 0) === 0) : undefined;
      if (f) {
        x = f.grid.x0 + f.grid.w / 2;
        z = f.grid.y0 + f.grid.h / 2;
      }
    }
    const building = f?.space;
    if (!f || !building) return void toast(tr("godNpcNoWork"), "warn");
    // (a storey's spot: inside its outline, somewhere one can stand — the publish's check too)
    const g = f.grid;
    if (x < g.x0 || x > g.x0 + g.w || z < g.y0 || z > g.y0 + g.h) return void toast(tr("godNpcNoWork"), "warn");
    if (at.level !== 0) {
      const why = this.blocked(at);
      if (why) return void toast(why, "warn");
    }
    const kind = BUILDINGS.find((b) => b.key === building)?.kind ?? "shop";
    const was = p.work;
    const { job, spot } = was && was.building === building ? was : jobFor(kind);
    const [sx, sz] = this.snapped(x, z);
    const work: NpcWork = {
      building,
      job,
      spot,
      x: sx,
      z: sz,
      // (moved: as it looked — turned on its own with R while picking, or the panel's arrows)
      a: was ? was.a : r3(this.o.a * RAD),
      level: f.index,
      from: was?.from ?? 8,
      to: was?.to ?? 17,
    };
    this.host.change(putPlace(this.host.draft(), { ...p, work }));
    toast(
      tr("godNpcWork").replace("{name}", this.label(p.key)).replace("{work}", building).replace("{job}", job),
      "info",
    );
    this.setO({ step: "" });
  }
  /** (plan 123) Their work spot's facing turned by `by`° (the way their customers come from), on its own. */
  turnWork(by: number) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p?.work) return;
    const a = (((Math.round(p.work.a / RAD) + by) % 360) + 360) % 360;
    this.host.change(putPlace(this.host.draft(), { ...p, work: { ...p.work, a: r3(a * RAD) } }));
  }
  /** The panel's: their work's job, spot or shift changed. */
  setWorkField(patch: Partial<Pick<NpcWork, "job" | "spot" | "from" | "to">>) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p?.work) return;
    this.host.change(putPlace(this.host.draft(), { ...p, work: { ...p.work, ...patch } }));
  }
  /** The panel's: the picked one's placement changed (their type, circle, route's loop and pause, no home). */
  setPicked(
    patch: Partial<Omit<NpcPlaceDef, "key" | "x" | "z" | "level">> & {
      home?: string | undefined;
      work?: NpcWork | undefined;
    },
  ) {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p) return;
    const next: NpcPlaceDef = { ...p, ...patch };
    for (const k of Object.keys(next) as (keyof NpcPlaceDef)[]) if (next[k] === undefined) delete next[k];
    this.host.change(putPlace(this.host.draft(), next));
  }
  setStep(step: GodHud["npcs"]["step"]) {
    // (picking their workplace: the facing R turns starts from theirs — the spot's they have, else their own)
    const p = step === "work" && this.o.sel ? placeOf(this.host.draft(), this.o.sel) : undefined;
    if (p) this.setO({ step, a: Math.round(((((p.work?.a ?? p.a) / RAD) % 360) + 360) % 360) });
    else this.setO({ step });
  }
  setType(type: PlacedType | "") {
    const key = this.o.sel;
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!p || (p.type ?? "") === type) return;
    // (plan 143: a driver's car, roads, stops and hours go with the type they were for; a step under way let go)
    const was = p.type;
    const keepCar = isDriving(type) && isDriving(was) && (type === "bus") === (was === "bus");
    this.setPicked({
      type: type || undefined,
      ...(!keepCar && { car: undefined }),
      ...(type !== "drive" && { roads: undefined }),
      ...(type !== "bus" && { stops: undefined }),
      ...(!isDriving(type) && { homeAt: undefined, outAt: undefined }),
    });
    this.setO({ step: "" });
  }
  /** R: the held one (or the picked one) turned 15° (Shift: back) — picking their work spot: that spot. */
  turn(by: number) {
    const sel = this.o.sel;
    // (picking their workplace: its spot — or, none yet, the one about to be picked)
    if (sel && !this.o.held && this.o.step === "work")
      return placeOf(this.host.draft(), sel)?.work
        ? this.turnWork(by)
        : this.setO({ a: Math.round((((this.o.a + by) % 360) + 360) % 360) });
    if (this.o.held || !sel) return this.setO({ a: Math.round((((this.o.a + by) % 360) + 360) % 360) });
    const p = placeOf(this.host.draft(), sel);
    if (p) this.host.change(putPlace(this.host.draft(), { ...p, a: r3(p.a + by * RAD) }));
  }
  wheelTurn(by: number) {
    if (this.o.held) this.setO({ a: Math.round((((this.o.a + by) % 360) + 360) % 360) });
  }
  /** Delete: the picked one taken off the map. */
  removePicked() {
    const sel = this.o.sel;
    if (!sel) return;
    this.host.change(dropPlace(this.host.draft(), sel));
    this.setO({ sel: null, step: "" });
  }

  // ── Select's: dragged ──
  grab(at: Spot): boolean {
    const key = this.hits(at);
    const p = key ? placeOf(this.host.draft(), key) : undefined;
    if (!at || !key || !p) return false;
    this.drag = { key, x: p.x, z: p.z, off: [p.x - at.x, p.z - at.z], moved: false };
    return true;
  }
  move(at: Spot) {
    const dr = this.drag;
    if (!dr || !at) return;
    [dr.x, dr.z] = this.snapped(at.x + dr.off[0], at.z + dr.off[1]);
    dr.moved = true;
  }
  up() {
    const dr = this.drag;
    if (!dr) return;
    this.drag = null;
    const p = placeOf(this.host.draft(), dr.key);
    if (p && dr.moved && Math.hypot(dr.x - p.x, dr.z - p.z) > 0.05) {
      const why = this.blocked({ x: dr.x, z: dr.z, level: p.level });
      if (why) toast(tr("godThingBlocked").replace("{why}", why), "warn");
      else this.host.change(putPlace(this.host.draft(), { ...p, x: dr.x, z: dr.z }));
    }
    this.pick(dr.key);
  }
  get dragging(): boolean {
    return !!this.drag;
  }

  // ── the inside shown ──
  /** The insides God mode can show: each town building's storeys (by their space), the studio's floors above its
   *  ground. */
  floors(): GodFloor[] {
    const s = this.host.structure();
    if (!s) return [];
    const out: GodFloor[] = [];
    for (const f of s.floors) {
      if ((f as { away?: boolean }).away) continue;
      if (f.space !== undefined)
        out.push({ level: f.index, label: f.name || `${f.space} · ${f.storey ?? 0}`, z: f.z, cut: f.space });
      else if (f.index > 0 && !f.outdoor)
        out.push({ level: f.index, label: `Studio · ${f.name || f.index}`, z: f.z, cut: null });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  }
  /** Where a floor's middle is (the camera's to it). */
  middleOf(level: number): { x: number; z: number } | null {
    const f = this.host.structure()?.floors.find((q) => q.index === level);
    return f ? { x: f.grid.x0 + f.grid.w / 2, z: f.grid.y0 + f.grid.h / 2 } : null;
  }

  // ── drawn ──
  /** Each frame: the pointer's spot; the held one there as themselves (green where they can stand, red where not);
   *  the draft's placed ones as they'd be; the picked one's circle and route; a ring round each placed on this
   *  floor. */
  frame(pointer: { x: number; y: number } | null, f: Frame, active: boolean) {
    const tp = this.host.tp();
    if (!tp) return;
    const o = this.o;
    const view = o.floor?.level ?? 0;
    this.at = active && pointer ? this.spotAt(pointer.x, pointer.y) : null;
    const draft = this.host.draft();
    const pub = this.host.published();
    const places = placesOf(draft);
    const bodies: Body3[] = [];
    // (the world's ones the draft has elsewhere, or not at all)
    const hidden = new Set<string>();
    for (const was of placesOf(pub)) {
      const now = places.find((p) => p.key === was.key);
      const dragged = this.drag?.key === was.key;
      if (!now || dragged || now.x !== was.x || now.z !== was.z || now.level !== was.level || now.a !== was.a)
        hidden.add(`place:${was.key}`);
    }
    this.hidden = hidden;
    const yOf = (x: number, z: number, level: number) =>
      level === 0 ? terrainAt(x, z) + f.y + 0.06 : level === view ? 0.06 : Number.NaN;
    // (the draft's placed ones that aren't where the world has them: drawn there for the admin)
    for (const p of places) {
      const was = placeOf(pub, p.key);
      const dr = this.drag?.key === p.key ? this.drag : null;
      const x = dr ? dr.x : p.x;
      const z = dr ? dr.z : p.z;
      if (!dr && was && was.x === p.x && was.z === p.z && was.level === p.level && was.a === p.a) continue;
      bodies.push(this.body(`god:${p.key}`, p.key, x, z, p.a, p.level));
    }
    // the held one at the pointer
    let ring: { x: number; z: number; level: number; colour: number } | null = null;
    if (o.held && this.at) {
      const [x, z] = this.snapped(this.at.x, this.at.z);
      const why = this.blocked({ x, z, level: this.at.level });
      if (why !== o.blocked) this.setO({ blocked: why });
      bodies.push(this.body("god:held", o.held, x, z, o.a * RAD, this.at.level));
      ring = { x, z, level: this.at.level, colour: why ? RED : GREEN };
    }
    tp.godBodies = bodies.length ? () => bodies : null;
    // the lines: a ring under each placed on this floor, the picked one's circle and route
    let n = 0;
    const line = (pts: [number, number, number][], colour: number, loop: boolean) => {
      const ok = pts.filter((q) => Number.isFinite(q[1]));
      if (ok.length < 2) return;
      let l = this.lines[n];
      if (!l || l instanceof LineLoop !== loop) {
        if (l) {
          this.root.remove(l);
          l.geometry.dispose();
        }
        const mat = new LineBasicMaterial({ color: colour, transparent: true, opacity: 0.9, depthTest: false });
        l = loop ? new LineLoop(new BufferGeometry(), mat) : new Line(new BufferGeometry(), mat);
        l.renderOrder = 999;
        this.lines[n] = l;
        this.root.add(l);
      }
      (l.material as LineBasicMaterial).color.setHex(colour);
      l.geometry.setAttribute("position", new Float32BufferAttribute(ok.flat(), 3));
      l.geometry.computeBoundingSphere();
      l.visible = true;
      n++;
    };
    const circle = (x: number, z: number, level: number, r: number, colour: number) => {
      const pts: [number, number, number][] = [];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        pts.push([px, yOf(px, pz, level), pz]);
      }
      line(pts, colour, true);
    };
    if (active || o.sel) {
      for (const p of places) {
        const dr = this.drag?.key === p.key ? this.drag : null;
        const x = dr ? dr.x : p.x;
        const z = dr ? dr.z : p.z;
        if (p.level !== view && !(p.level === 0 && view === 0)) continue;
        const picked = p.key === o.sel;
        circle(x, z, p.level, 0.55, picked ? AMBER : 0xcfc6b0);
        if (!picked) continue;
        if (p.r) circle(x, z, p.level, p.r, AMBER);
        if (p.route?.length) {
          const stops = [{ x, z, level: p.level }, ...p.route];
          const pts = stops.map((s): [number, number, number] => [s.x, yOf(s.x, s.z, s.level), s.z]);
          if (p.loop) pts.push(pts[0]);
          line(pts, AMBER, false);
          for (const s of p.route) circle(s.x, s.z, s.level, 0.3, AMBER);
        }
      }
    }
    // (plan 143) the picked driver's: their car (green, its nose), their roads, a bus's stops round and round
    const sp = o.sel ? placeOf(this.host.draft(), o.sel) : undefined;
    if (sp && view === 0 && (sp.type === "drive" || sp.type === "bus")) {
      const h = sp.car ? homesOf(this.host.draft()).find((c) => c.id === sp.car) : undefined;
      if (h) {
        circle(h.x, h.z, 0, 2.6, GREEN);
        const y = yOf(h.x, h.z, 0);
        line(
          [
            [h.x, y, h.z],
            [h.x + Math.cos(h.a) * 3.5, y, h.z + Math.sin(h.a) * 3.5],
          ],
          GREEN,
          false,
        );
      }
      for (const k of sp.roads ?? []) {
        const wy = WAYS.find((x) => x.key === k);
        if (!wy) continue;
        const step = Math.max(1, Math.floor(wy.line.length / 120));
        const pts: [number, number, number][] = [];
        for (let i = 0; i < wy.line.length; i += step)
          pts.push([wy.line[i][0], yOf(wy.line[i][0], wy.line[i][1], 0) + 0.3, wy.line[i][1]]);
        line(pts, AMBER, false);
      }
      if (sp.stops?.length) {
        const pts = sp.stops.map((st): [number, number, number] => [st.x, yOf(st.x, st.z, 0) + 0.3, st.z]);
        if (pts.length > 2) pts.push(pts[0]);
        line(pts, AMBER, false);
        for (const st of sp.stops) {
          circle(st.x, st.z, 0, 1.2, AMBER);
          const y = yOf(st.x, st.z, 0) + 0.3;
          line(
            [
              [st.x, y, st.z],
              [st.x + Math.cos(st.a) * 2.5, y, st.z + Math.sin(st.a) * 2.5],
            ],
            AMBER,
            false,
          );
        }
      }
    }
    // (the picked one's work spot, on its storey: green, a tick the way they face there — plan 123)
    const w = o.sel ? placeOf(this.host.draft(), o.sel)?.work : undefined;
    if (w && w.level === view) {
      circle(w.x, w.z, w.level, 0.45, GREEN);
      const y = yOf(w.x, w.z, w.level);
      line(
        [
          [w.x, y, w.z],
          [w.x + Math.cos(w.a) * 0.8, y, w.z + Math.sin(w.a) * 0.8],
        ],
        GREEN,
        false,
      );
    }
    if (ring) circle(ring.x, ring.z, ring.level, 0.6, ring.colour);
    for (let i = n; i < this.lines.length; i++) this.lines[i].visible = false;
  }
  private body(id: string, key: string, x: number, z: number, a: number, level: number): Body3 {
    const r = this.row(key);
    const ground = level === 0 ? this.host.ground(x, z) : 0;
    return {
      id,
      name: r ? (r.name && r.role ? `${r.name} · ${r.role}` : r.name || r.role) : key,
      avatar: this.look(key),
      x,
      y: z,
      z: ground,
      ground,
      yaw: byteFace(faceByte(Math.cos(a), Math.sin(a))),
      a: 0,
      status: "online",
      speaking: false,
      emote: "",
      mic: false,
      bot: true,
      level,
    } as unknown as Body3;
  }
  hide() {
    this.hidden = new Set();
    for (const l of this.lines) l.visible = false;
    const tp = this.host.tp();
    if (tp) tp.godBodies = null;
  }
  dispose() {
    this.hide();
    for (const l of this.lines) {
      l.geometry.dispose();
      (l.material as LineBasicMaterial).dispose();
    }
    this.root.parent?.remove(this.root);
  }
}
