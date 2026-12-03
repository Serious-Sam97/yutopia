import type { ServerMessages } from "@yutopia/shared";
import {
  CHUNK,
  checkEdits,
  DEPOTS,
  groundSurfaceAt,
  landBounds,
  placeAt,
  terrainAt,
  treesIn,
} from "@yutopia/shared/grounds";
import {
  BRUSH,
  LandStroke,
  liftIn,
  oneTree,
  PaintStroke,
  paintIn,
  slopeIssues,
  WoodsStroke,
} from "@yutopia/shared/grounds-brush";
import { buildingAt } from "@yutopia/shared/grounds-buildings";
import { type EditsCount, editsCount, mergeEdits, type Overlap } from "@yutopia/shared/grounds-draft";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import { addThing, newThingKey, thingBlocked } from "@yutopia/shared/grounds-things";
import { Vector3 } from "three";
import { api } from "@/lib/api";
import { addStrings, type Key, tr } from "@/lib/i18n";
import { GOD_STRINGS } from "@/lib/i18n-god";
import { buildMusic } from "../build/music";
import type { WorldController } from "../controller";
import { layDraft, layings, onPublished, publishedEdits, recheckEdits } from "../grounds-load";
import { GOD_READY, GOD_TOOLS, type GodDraftRow, type GodHud, type GodTool, hud, toast } from "../store";
import type { GodInput, ThirdPersonView } from "../tp/view";
import { AnimalsTool } from "./animals";
import { BridgesTool } from "./bridges";
import { BuildingsTool } from "./buildings";
import { DepotsTool } from "./depots";
import { GrowTool } from "./grow";
import { LotsTool } from "./lots";
import { NpcsTool } from "./npcs";
import { BrushRing } from "./ring";
import { RoadsTool } from "./roads";
import { ThingsTool } from "./things";
import { VehiclesTool } from "./vehicles";

// God mode (docs/plan/53-the-god-mode.md, phase 5): an admin building the open world. Going in,
// my body stays where it stood (held here; marked "building" to everyone by the world server) and
// a camera rises out of my head to 80 m over the land: a SimCity camera, panned, turned, tilted
// and zoomed over the Grounds, the land streamed round where it looks. My draft (the API's, one
// an admin) is laid over what's published for me alone; each change is a step to undo, saved a
// few seconds on. Walk it puts me down where the camera looks, on foot in the draft; Publish
// sends it to the world server, which checks it and makes it everyone's. Someone else's publish
// meanwhile is merged into the draft (what both changed: mine kept, and said). The land and paint
// brushes (phase 6: shared grounds-brush.ts) press with the left button (one finger), held to
// keep going: a stroke is a step to undo, laid a few times a second as it goes (each lay makes
// the chunks it touched again: not every frame). Its own chunk: an admin's only.

addStrings(GOD_STRINGS, "yutopia-god"); // its interface text comes with this chunk

const UP = { min: 4, max: 600, start: 80 }; // the camera's metres over the land
const PITCH = { min: 0.16, max: Math.PI / 2 - 0.02, start: 0.78 }; // down from level
const HISTORY = 200; // undo's steps
const SAVE_MS = 2500; // a change saved this long after the last
const RETRY_MS = 10_000;
const EDGE_PX = 10; // the screen's edge pans
const MAX_BYTES = 6_000_000; // (the API's and the rule book's)
const STROKE_LAY_MS = 300; // a stroke laid as it goes, this often
const PAST_EDGE = 512; // how far past the land's box the camera goes (a piece drawn beyond it)

/** The draft open: its id and name (docs/plan/55-the-drafts.md; id null: none yet), the revision
 *  it's made on, the whole edits set as I want it. */
type Draft = { id: number | null; name: string; baseRev: number; data: GroundsEdits };
type DraftRow = GodDraftRow;
type Picked = NonNullable<GodHud["picked"]>;
const NAME_MAX = 60;
// the draft open last (a convenience: the list is the API's)
const LAST = "yutopia:god-draft";
const lastOpen = (): number | null => {
  try {
    const v = Number(localStorage.getItem(LAST));
    return v > 0 ? v : null;
  } catch {
    return null;
  }
};
const setLast = (id: number | null) => {
  try {
    if (id) localStorage.setItem(LAST, String(id));
    else localStorage.removeItem(LAST);
  } catch {}
};
type Cam = ThirdPersonView["gameCam"];

/** What a publish would change, and what's in the way of it (the dialog's). */
export interface PublishSummary {
  count: EditsCount;
  problems: string[];
  bytes: number;
  maxBytes: number;
  /** people standing where the land changes (lifted onto it) */
  standing: number;
  /** what the draft's land does to what stands on it (warnings) */
  issues: string[];
  /** the chunks that change, the Grounds' coords (the dialog's little map) */
  chunks: [number, number][];
}

const EMPTY: ReadonlySet<string> = new Set();

export class GodController {
  /** in god mode (on foot in the draft too) */
  on = false;
  walking = false;
  // the camera: the ground point it looks at (the Grounds' coords), how high over it, the way
  private at = { x: 0, z: 0 };
  private up = UP.start;
  private yaw = 0;
  private pitch = PITCH.start;
  private readonly keys = new Set<string>();
  // the draft: what it's made on (what's published), and its history
  private base: GroundsEdits = { rev: 0 };
  private draft: Draft | null = null;
  private past: GroundsEdits[] = [];
  private future: GroundsEdits[] = [];
  private saving: ReturnType<typeof setTimeout> | null = null;
  private saved: GroundsEdits | null = null;
  private loading: Promise<void> | null = null;
  // the pointers on the canvas (a finger or two, the mouse), and the mouse's last place
  private pointers = new Map<
    number,
    { x: number; y: number; button: number; touch: boolean; x0: number; y0: number; t: number }
  >();
  // the roads tool (phase 7: ./roads.ts), and the pointer dragging one of its points
  private roads: RoadsTool | null = null;
  private roadDrag: number | null = null;
  // the things tool (phase 8: ./things.ts), and the pointer dragging a thing
  private things: ThingsTool | null = null;
  private thingDrag: number | null = null;
  // the buildings tool (phase 9: ./buildings.ts), and the pointer dragging a building
  private buildings: BuildingsTool | null = null;
  private buildingDrag: number | null = null;
  // the vehicles (docs/plan/102: ./vehicles.ts) — the draft's drawn, Select's, the Vehicles tool's — and the pointer
  // dragging one with the Vehicles tool
  private vehicles: VehiclesTool | null = null;
  private vehicleDrag: number | null = null;
  // the NPCs (docs/plan/121: ./npcs.ts) — the draft's drawn, the NPCs tool's, Select's — and the pointer dragging one
  private npcs: NpcsTool | null = null;
  // (plan 126) the animals' places — the draft's drawn, the Animals tool's
  private animals: AnimalsTool | null = null;
  private npcDrag: number | null = null;
  // the bridges (docs/plan/109: ./bridges.ts), and the pointer dragging an end of one
  private bridges: BridgesTool | null = null;
  // (plan 130) the home lots, and the pointer dragging one
  private lots: LotsTool | null = null;
  private lotDrag: number | null = null;
  // (plan 156) the depots, and the pointer dragging one
  private depots: DepotsTool | null = null;
  private depotDrag: number | null = null;
  private bridgeDrag: number | null = null;
  // the grow tool (plan 69's phase 10: ./grow.ts), and the pointer drawing a piece (where it went
  // down: a click or a drag)
  private grow: GrowTool | null = null;
  private growDrag: { id: number; x0: number; y0: number; t: number } | null = null;
  private mouse: { x: number; y: number } | null = null;
  private pinch: { d: number; a: number; mx: number; my: number } | null = null;
  private readonly offs: (() => void)[] = [];
  private readonly ground = new Vector3();
  // a brush's stroke under way: its pointer, where it is, when it was last laid, made a step yet
  private stroke: {
    s: LandStroke | PaintStroke | WoodsStroke;
    id: number;
    at: { x: number; y: number };
    laid: number;
    first: boolean;
    /** the stroke's version laid */
    v: number;
  } | null = null;
  private ring: BrushRing | null = null;
  // the land under the pointer this frame (a stroke, the ring and the readout share it)
  private under: { x: number; z: number; h: number } | null = null;
  private shown = { up: 0, yaw: 0, place: "", pointer: "" };

  constructor(private readonly w: WorldController) {
    this.offs.push(onPublished((e) => this.published(e)));
    const room = w.room;
    if (room) {
      this.offs.push(room.onMessage("god:published", (m: ServerMessages["god:published"]) => this.done(m.rev)));
      this.offs.push(room.onMessage("god:refused", (m: ServerMessages["god:refused"]) => this.refused(m)));
      // (plan 127) the land's own animal places and today's dark nests round the camera, as the server has them
      this.offs.push(room.onMessage("god:wild", (m: ServerMessages["god:wild"]) => this.animals?.told(m)));
    }
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("pointerout", this.onOut);
  }

  dispose() {
    if (this.on) this.leave();
    for (const off of this.offs) off();
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("pointerout", this.onOut);
  }

  // ── in and out ─────────────────────────────────────────────────────────────
  toggle() {
    if (this.on) this.leave();
    else void this.enter();
  }

  async enter(): Promise<void> {
    const tp = this.w.tp;
    if (this.on || !tp || !hud.get().isAdmin) return;
    this.on = true;
    this.walking = false;
    // (plan 124 follow-up: build mode's music here too, at the admin's level)
    buildMusic.want("god", true, () => this.w.room?.state.buildMusicVol ?? 1);
    // (out of my head: where I stand, looking the way I look)
    const me = this.w.meAt();
    this.at = { x: me.x, z: me.y };
    this.up = UP.start;
    this.pitch = PITCH.start;
    this.yaw = tp.yaw;
    tp.god = { at: new Vector3(), dist: this.up, input: this.input };
    this.w.send("god:enter", {});
    this.set({ on: true, walking: false, publish: null });
    toast(tr("godIn"));
    await this.loadDraft();
    // (published since, while I was out: brought up to date)
    const live = publishedEdits();
    if (this.draft && live.rev !== this.base.rev) {
      this.rebase(this.base, live);
      this.counts();
    }
    if (this.on && this.draft) layDraft(this.draft.data);
  }

  leave() {
    if (!this.on) return;
    if (this.walking) this.walk(false);
    this.end();
    this.ring?.dispose();
    this.ring = null;
    this.roads?.cancel();
    this.roads?.dispose();
    this.roads = null;
    this.things?.cancel();
    this.things?.dispose();
    this.things = null;
    this.buildings?.dispose();
    this.buildings = null;
    this.vehicles?.dispose();
    this.vehicles = null;
    this.npcs?.dispose();
    this.npcs = null;
    this.animals?.dispose();
    this.animals = null;
    this.npcDrag = null;
    this.bridges?.dispose();
    this.bridges = null;
    this.lots?.dispose();
    this.lots = null;
    this.depots?.dispose();
    this.depots = null;
    this.vehicleDrag = null;
    this.grow?.dispose();
    this.grow = null;
    this.growDrag = null;
    this.on = false;
    buildMusic.want("god", false);
    const tp = this.w.tp;
    if (tp) tp.god = null;
    this.keys.clear();
    this.pointers.clear();
    this.w.send("god:leave", {});
    // (a first change's name still being asked: kept by the name in the box, or the one offered)
    const ask = hud.get().god.naming;
    if (ask?.why === "first" && this.changes()) void this.named(ask.name);
    else void this.saveNow();
    // (the draft kept, not shown: what's published again)
    layDraft(null);
    const n = this.changes();
    const name = this.draft?.name || ask?.name || "";
    this.set({
      on: false,
      walking: false,
      publish: null,
      pointer: null,
      // (back out of any inside shown: the view on my floor again)
      npcs: { ...hud.get().god.npcs, floor: null, held: null, step: "" },
      naming: null,
      map: false,
      drafts: this.listShut(),
    });
    if (n && name) toast(tr("godKept").replace("{name}", name).replace("{n}", String(n)));
  }

  /** Walk it: on foot where the camera looks, in the draft (Esc: back up, where it was). */
  walk(on: boolean) {
    if (!this.on || on === this.walking) return;
    const tp = this.w.tp;
    if (!tp) return;
    this.end();
    this.ring?.show(null, 0, { y: 0 });
    this.roads?.cancel();
    this.roads?.hide();
    this.things?.cancel();
    this.things?.hide();
    this.buildings?.hide();
    this.vehicles?.hide();
    this.vehicleDrag = null;
    this.npcs?.hide();
    this.animals?.hide();
    this.npcDrag = null;
    this.bridges?.cancel();
    this.bridges?.hide();
    this.bridgeDrag = null;
    this.grow?.cancel();
    this.grow?.hide();
    this.growDrag = null;
    this.walking = on;
    this.keys.clear();
    this.pointers.clear();
    this.w.send("god:walk", { on });
    if (on) {
      // (the ground floor's coords: where the camera looks)
      this.w.teleport({ x: this.at.x, y: this.at.z, level: 0 });
      tp.god = null;
    } else tp.god = { at: new Vector3(), dist: this.up, input: this.input };
    this.set({ walking: on, publish: null, map: false, npcs: { ...hud.get().god.npcs, floor: null, held: null } });
  }

  // ── each frame ─────────────────────────────────────────────────────────────
  /** The camera this frame (the controller's game camera), null when it's mine. */
  camera(dt: number): Cam {
    const tp = this.w.tp;
    if (!this.on || this.walking || !tp?.god) return null;
    this.move(dt);
    // (an inside shown — plan 121: its floor's the ground the camera stands over, the building cut away)
    const inside = hud.get().god.npcs.floor;
    const g = inside ? -tp.groundsFrame().y : terrainAt(this.at.x, this.at.z);
    tp.god.cut = inside?.cut ?? null;
    // (behind the ground point, up: never under the land)
    const back = this.up / Math.tan(this.pitch);
    const ex = this.at.x - Math.cos(this.yaw) * back;
    const ez = this.at.z - Math.sin(this.yaw) * back;
    const ey = inside ? g + this.up : Math.max(g + this.up, terrainAt(ex, ez) + 2);
    const f = tp.groundsFrame();
    tp.god.at.set(this.at.x, g + f.y, this.at.z);
    tp.god.dist = Math.hypot(back, ey - g);
    // (the billboards — trees' cards, the people — face back along this camera)
    tp.yaw = this.yaw;
    this.ground.set(this.at.x, g, this.at.z);
    const pt = this.stroke?.at ?? this.mouse;
    this.under = pt ? tp.landUnder(pt.x, pt.y) : null;
    this.strokeFrame(dt);
    this.showRing(f);
    const tool = hud.get().god.tool;
    // (the draft's vehicles, drawn as it has them — plan 102)
    this.vehiclesTool()?.showDraft();
    // (the draft's NPCs, and the NPCs tool's — plan 121)
    {
      const g0 = hud.get().god;
      const active = tool === "npcs" || (tool === "select" && g0.picked === "npc");
      this.npcsTool()?.frame(this.mouse, f, active);
    }
    // (plan 126) the draft's animal places: drawn with the Animals tool out
    if (tool === "animals") this.animalsTool()?.frame(this.under, true);
    else this.animals?.hide();
    if (tool === "select") this.selectFrame(this.under, f);
    else {
      if (tool === "vehicles") this.vehiclesTool()?.frame(this.under, f, !this.vehicles?.dragging);
      else this.vehicles?.hide();
      if (tool === "roads") this.roadsTool()?.frame(this.under, f);
      else this.roads?.hide();
      if (tool === "bridges") this.bridgesTool()?.frame(this.under, f);
      else this.bridges?.hide();
      if (tool === "things") this.thingsTool()?.frame(this.under, f);
      else this.things?.hide();
      if (tool === "buildings") this.buildingsTool()?.frame(this.under, f);
      else this.buildings?.hide();
      if (tool === "lots") this.lotsTool()?.frame(this.under, f);
      else this.lots?.hide();
      if (tool === "depots") this.depotsTool()?.frame(this.under, f);
      else this.depots?.hide();
    }
    if (tool === "grow") this.growTool()?.frame(this.under, f);
    else this.grow?.hide();
    this.readouts();
    return {
      eye: [ex, ez, ey + f.y],
      look: [this.at.x, this.at.z, g + f.y],
      showMe: true,
      snap: true,
    };
  }

  private move(dt: number) {
    const k = this.keys;
    const fast = k.has("ShiftLeft") || k.has("ShiftRight") ? 3 : 1;
    let fx = 0;
    let sx = 0;
    if (k.has("KeyW") || k.has("ArrowUp")) fx += 1;
    if (k.has("KeyS") || k.has("ArrowDown")) fx -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) sx += 1;
    if (k.has("KeyA") || k.has("ArrowLeft")) sx -= 1;
    // the screen's edges, the mouse resting there (not dragging)
    const m = this.mouse;
    const c = this.w.tp?.renderer.domElement.getBoundingClientRect();
    if (m && c && !this.pointers.size) {
      if (m.x <= c.left + EDGE_PX) sx -= 1;
      if (m.x >= c.right - EDGE_PX) sx += 1;
      if (m.y <= c.top + EDGE_PX) fx += 1;
      if (m.y >= c.bottom - EDGE_PX) fx -= 1;
    }
    if (fx || sx) this.pan(fx, sx, Math.max(10, this.up * 0.9) * fast * dt);
    if (k.has("KeyQ")) this.yaw -= dt * 1.6;
    if (k.has("KeyE")) this.yaw += dt * 1.6;
    if (k.has("KeyR")) this.tilt(-dt * 0.9);
    if (k.has("KeyF")) this.tilt(dt * 0.9);
    if (k.has("Equal") || k.has("NumpadAdd")) this.zoom(Math.exp(-dt * 1.6));
    if (k.has("Minus") || k.has("NumpadSubtract")) this.zoom(Math.exp(dt * 1.6));
  }
  /** Along the way it looks (`ahead`) and across it (`side`), so many metres. */
  private pan(ahead: number, side: number, m: number) {
    const l = Math.hypot(ahead, side) || 1;
    const a = (ahead / l) * m;
    const s = (side / l) * m;
    const cx = Math.cos(this.yaw);
    const cz = Math.sin(this.yaw);
    // (right of the way it looks: −sin, cos)
    this.lookAt(this.at.x + cx * a - cz * s, this.at.z + cz * a + cx * s);
  }
  /** The camera's ground point moved to (x, z): within the land's box, and a way past it (a piece
   *  of land drawn beyond the edge: the box grows only once it's laid). */
  lookAt(x: number, z: number) {
    const L = landBounds();
    this.at.x = clamp(x, L.x0 - PAST_EDGE, L.x1 + PAST_EDGE);
    this.at.z = clamp(z, L.z0 - PAST_EDGE, L.z1 + PAST_EDGE);
  }
  /** Where the camera looks (the Grounds' coords). */
  lookingAt(): { x: number; z: number } {
    return { ...this.at };
  }
  zoom(by: number) {
    this.up = clamp(this.up * by, UP.min, UP.max);
  }
  private tilt(by: number) {
    this.pitch = clamp(this.pitch + by, PITCH.min, PITCH.max);
  }

  // what the HUD shows of the camera and the pointer (set when it changes enough to see)
  private readouts() {
    const up = Math.round(this.up);
    const yaw = Math.round((this.yaw * 180) / Math.PI / 3) * 3;
    const place = placeAt(this.at.x, this.at.z).name;
    const land = this.under;
    const pointer = land
      ? {
          x: Math.round(land.x),
          z: Math.round(land.z),
          h: Math.round(land.h * 10) / 10,
          surface: "",
          was: null as number | null,
          wasSurface: null as string | null,
        }
      : null;
    // (again once the draft's laid again: what's under it may have changed)
    const pk = pointer ? `${pointer.x},${pointer.z},${pointer.h},${layings()}` : "";
    if (up === this.shown.up && yaw === this.shown.yaw && place === this.shown.place && pk === this.shown.pointer)
      return;
    this.shown = { up, yaw, place, pointer: pk };
    if (pointer && land) {
      pointer.surface = groundSurfaceAt(land.x, land.z);
      // (what it was published, where the draft changed it)
      const d = this.draftNow();
      const lift = liftIn(d, land.x, land.z) - liftIn(this.base, land.x, land.z);
      if (Math.abs(lift) > 0.05) pointer.was = Math.round((land.h - lift) * 10) / 10;
      const p0 = paintIn(this.base, land.x, land.z);
      if (paintIn(d, land.x, land.z) !== p0) pointer.wasSurface = p0 ?? "generated";
    }
    this.set({ up, yaw: (yaw * Math.PI) / 180, place, pointer });
  }

  // ── keys (the controller's, while in god mode and not on foot) ─────────────
  /** A key down or up: god mode's (true) or not. */
  key(e: KeyboardEvent, down: boolean): boolean {
    if (!this.on) return false;
    if (e.key === "Control" || e.key === "Meta") this.snapKey = down;
    if (this.walking) {
      if (!down || e.repeat) return false;
      if (e.key === "Escape") {
        this.walk(false);
        return true;
      }
      return false;
    }
    if (!down) {
      this.keys.delete(e.code);
      return true;
    }
    const k = e.key.toLowerCase();
    if ((e.metaKey || e.ctrlKey) && (k === "z" || k === "y")) {
      if (k === "y" || e.shiftKey) this.redo();
      else this.undo();
      return true;
    }
    if (e.metaKey || e.ctrlKey) return false;
    // the map over everything: M or Esc closes it (the rest still pans under it)
    if (hud.get().god.map && (e.key === "Escape" || k === "m")) {
      if (!e.repeat) this.toggleMap(false);
      return true;
    }
    // the things tool: R turns (Shift: back), Delete takes the picked one away; a fence drawn as a way is
    const th = hud.get().god.tool === "things" ? this.things : null;
    if (th && !hud.get().god.publish && !e.repeat) {
      if (k === "r") {
        th.turn(e.shiftKey ? -15 : 15);
        return true;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && !th.drawing) {
        th.removePicked();
        return true;
      }
    }
    // the buildings tool: R turns a quarter, Delete takes the picked one away, Esc lets it go
    const bt = hud.get().god.tool === "buildings" ? this.buildings : null;
    if (bt && !hud.get().god.publish && !e.repeat) {
      if (k === "r") {
        bt.turn();
        return true;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        bt.removePicked();
        return true;
      }
      if (e.key === "Escape" && hud.get().god.buildings.sel) {
        bt.deselect();
        return true;
      }
    }
    // the grow tool: Delete takes the picked piece away, Esc lets a drawing (or the picked one) go
    const gt = hud.get().god.tool === "grow" ? this.grow : null;
    if (gt && !hud.get().god.publish && !e.repeat) {
      if (e.key === "Delete" || (e.key === "Backspace" && hud.get().god.grow.sel)) {
        gt.removePicked();
        return true;
      }
      if (e.key === "Escape" && (gt.drawing || hud.get().god.grow.sel)) {
        this.growDrag = null;
        if (gt.drawing) gt.cancel();
        else gt.deselect();
        return true;
      }
    }
    // (plan 126) the animals tool: Delete takes the picked place away
    if (hud.get().god.tool === "animals" && !hud.get().god.publish && !e.repeat && hud.get().god.animals.sel) {
      if (e.key === "Delete" || e.key === "Backspace") {
        this.animals?.removePicked();
        return true;
      }
      // (plan 127) Esc: the picked one not moved after all (Move is the panel's: M is the map)
      if (e.key === "Escape" && hud.get().god.animals.moving) {
        hud.set({ god: { ...hud.get().god, animals: { ...hud.get().god.animals, moving: false } } });
        return true;
      }
    }
    // (plan 156) the depots tool: R turns (the picked one, else the next one's way), Delete takes the picked one away,
    // Esc lets it go
    if (hud.get().god.tool === "depots" && this.depots && !hud.get().god.publish && !e.repeat) {
      if (k === "r") {
        this.depots.turn();
        return true;
      }
      if (hud.get().god.depots.sel && (e.key === "Delete" || e.key === "Backspace")) {
        this.depots.removePicked();
        return true;
      }
      if (hud.get().god.depots.sel && e.key === "Escape") {
        hud.set({ god: { ...hud.get().god, depots: { ...hud.get().god.depots, sel: null, name: "" } } });
        return true;
      }
    }
    // (plan 130) the lots tool: Delete takes the picked lot away, Esc lets it go
    if (hud.get().god.tool === "lots" && this.lots && !hud.get().god.publish && !e.repeat && hud.get().god.lots.sel) {
      if (e.key === "Delete" || e.key === "Backspace") {
        this.lots.removePicked();
        return true;
      }
      if (e.key === "Escape") {
        hud.set({
          god: { ...hud.get().god, lots: { ...hud.get().god.lots, sel: null, signing: false, name: "", area: "" } },
        });
        return true;
      }
    }
    // the bridges tool: Delete takes the picked one away, Esc lets a stretch being laid (or the picked one) go
    const brt = hud.get().god.tool === "bridges" ? this.bridges : null;
    if (brt && !hud.get().god.publish && !e.repeat) {
      if ((e.key === "Delete" || e.key === "Backspace") && hud.get().god.bridges.sel) {
        brt.removePicked();
        return true;
      }
      if (e.key === "Escape" && (brt.drawing || hud.get().god.bridges.sel)) {
        if (brt.drawing) brt.cancel();
        else brt.deselect();
        return true;
      }
    }
    // the NPCs tool (plan 121): R turns the held or picked one, Delete takes the picked one off the map, a route's
    // Enter ends it and Backspace takes its last stop back, Esc lets go (the step, the held one, the picked one)
    const nt = hud.get().god.tool === "npcs" ? this.npcsTool() : null;
    if (nt && !hud.get().god.publish && !e.repeat) {
      const n = hud.get().god.npcs;
      if (k === "r") {
        nt.turn(e.shiftKey ? -15 : 15);
        return true;
      }
      // (plan 143: a bus's stops the same; a driver's roads — Enter ends, Backspace nothing: not the NPC taken away)
      if (
        (n.step === "route" || n.step === "stops" || n.step === "roads") &&
        (e.key === "Enter" || e.key === "Backspace")
      ) {
        if (e.key === "Enter") nt.setStep("");
        else nt.backStop();
        return true;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && n.sel && !n.held) {
        nt.removePicked();
        return true;
      }
      if (e.key === "Escape" && (n.step || n.held || n.sel)) {
        if (n.step) nt.setStep("");
        else if (n.held) nt.hold(null);
        else nt.deselect();
        return true;
      }
    }
    // the vehicles tool: R turns the one held (Shift: back), Esc lets go of one picked
    const vt = hud.get().god.tool === "vehicles" ? this.vehicles : null;
    if (vt && !hud.get().god.publish && !e.repeat) {
      if (k === "r") {
        vt.turn(e.shiftKey ? -15 : 15);
        return true;
      }
    }
    // the select tool: R turns the picked thing or building, Delete takes the picked one away, Esc
    // lets it go
    const picked = hud.get().god.tool === "select" ? hud.get().god.picked : null;
    if (picked && !hud.get().god.publish && !e.repeat) {
      if (k === "r" && picked !== "way" && picked !== "bridge") {
        this.turnPicked(e.shiftKey);
        return true;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        this.removePicked();
        return true;
      }
      if (e.key === "Escape") {
        this.deselect();
        return true;
      }
    }
    // drawing a way (or a fence): Enter ends it, Backspace takes a point back, Esc lets it go
    const r = hud.get().god.tool === "roads" ? this.roads : th;
    if (r?.drawing && !hud.get().god.publish) {
      const act = e.key === "Enter" ? r.finish : e.key === "Backspace" ? r.back : e.key === "Escape" ? r.cancel : null;
      if (act) {
        act.call(r);
        return true;
      }
    }
    if (e.key === "Escape") {
      // (what's open over the camera closes first: the publish dialog, a name asked, the drafts)
      const g = hud.get().god;
      if (g.publish) this.closePublish();
      else if (g.naming) this.cancelNaming();
      else if (g.drafts.open) this.toggleDrafts(false);
      else this.leave();
      return true;
    }
    if (e.repeat) return true;
    if (k === "o" || e.key === "0") this.leave();
    else if (e.key === "[" || e.key === "]") this.resize(e.key === "]" ? 1.25 : 0.8);
    else if (k === "m") this.toggleMap();
    // (1–9 the first nine tools — a number, not a string compared: "2" > "10" —, B the bridges)
    else if (/^[1-9]$/.test(e.key) && Number(e.key) <= GOD_TOOLS.length) this.setTool(GOD_TOOLS[Number(e.key) - 1]);
    else if (k === "b") this.setTool("bridges");
    else if (k === "n") this.setTool("npcs");
    else if (k === "j") this.setTool("animals");
    else if (k === "h") this.setTool("lots");
    else if (k === "k") this.setTool("depots");
    else this.keys.add(e.code);
    return true;
  }
  private onBlur = () => this.keys.clear();
  private onOut = (e: PointerEvent) => {
    // (the mouse out of the window: no edge to pan from)
    if (!e.relatedTarget) this.mouse = null;
  };

  // ── the pointer on the canvas (the view hands it over: tp.god.input) ───────
  /** Ctrl/⌘ held: the grid swapped (snapNow) */
  private snapKey = false;
  /** The grid the tools snap to now: the strip's, swapped while Ctrl/⌘ is held (none: 1 m; a grid:
   *  none). */
  snapNow(): GodHud["snap"] {
    const s = hud.get().god.snap;
    return this.snapKey ? (s ? 0 : 1) : s;
  }
  private readonly input: GodInput = {
    down: (e) => {
      this.snapKey = e.ctrlKey || e.metaKey;
      // a brush: the left button (one finger) presses it
      const tool = hud.get().god.tool;
      const touches = [...this.pointers.values()].filter((q) => q.touch).length;
      const woods = tool === "nature" && ["plant", "clear", "generated"].includes(hud.get().god.nature.mode);
      if ((tool === "land" || tool === "paint" || woods) && e.button === 0 && !touches && !this.stroke) {
        this.begin(e);
        if (e.pointerType !== "touch") return;
      } else if (this.stroke && e.pointerType === "touch") this.end(); // (a second finger: moving, not painting)
      // the roads tool: a point of a way picked to drag (else the press pans, or is a click)
      if (tool === "roads" && e.button === 0 && !touches && this.roadsTool()?.down(this.landAt(e))) {
        this.roadDrag = e.pointerId;
        return;
      }
      if (tool === "things" && e.button === 0 && !touches && this.thingsTool()?.down(this.landAt(e))) {
        this.thingDrag = e.pointerId;
        return;
      }
      // (plan 156: a depot's shed — Select's or Buildings' — is the Depots tool's: moved as its whole kit)
      if ((tool === "buildings" || tool === "select") && e.button === 0 && !touches && this.depotHandoff(e)) return;
      if (tool === "buildings" && e.button === 0 && !touches && this.buildingsTool()?.down(this.landAt(e))) {
        this.buildingDrag = e.pointerId;
        return;
      }
      if (tool === "lots" && e.button === 0 && !touches && this.lotsTool()?.down(this.landAt(e))) {
        this.lotDrag = e.pointerId;
        return;
      }
      if (tool === "depots" && e.button === 0 && !touches && this.depotsTool()?.down(this.landAt(e))) {
        this.depotDrag = e.pointerId;
        return;
      }
      // the bridges tool: an end of a bridge grabbed to drag (Edit's; else a click)
      if (tool === "bridges" && e.button === 0 && !touches && this.bridgesTool()?.down(this.landAt(e))) {
        this.bridgeDrag = e.pointerId;
        return;
      }
      // the NPCs tool: a placed one under it picked up to drag (else a click: the held one put down, a step's)
      if (
        tool === "npcs" &&
        e.button === 0 &&
        !touches &&
        !hud.get().god.npcs.held &&
        !hud.get().god.npcs.step &&
        this.npcsTool()?.grab(this.npcs?.spotAt(e.clientX, e.clientY) ?? null)
      ) {
        this.npcDrag = e.pointerId;
        return;
      }
      // the vehicles tool: one under it picked up to drag (else a click places the one held)
      if (tool === "vehicles" && e.button === 0 && !touches && this.vehiclesTool()?.grab(this.landAt(e))) {
        this.vehicleDrag = e.pointerId;
        return;
      }
      // the grow tool: a piece drawn from here (let go where it went down: a click, picking one)
      if (tool === "grow" && e.button === 0 && !touches && this.growTool()?.down(this.landAt(e))) {
        this.growDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t: performance.now() };
        return;
      }
      // the select tool: whatever's under it picked up to drag (else the press pans, or a click
      // on nothing lets the picked one go)
      if (tool === "select" && e.button === 0 && !touches) {
        const at = this.landAt(e);
        const spot = this.npcsTool()?.spotAt(e.clientX, e.clientY) ?? null;
        const kind = this.npcs?.hits(spot) ? "npc" : this.selectHit(at);
        const grabbed =
          kind === "npc"
            ? this.npcs?.grab(spot)
            : kind === "thing"
              ? this.thingsTool()?.grab(at)
              : kind === "vehicle"
                ? this.vehiclesTool()?.grab(at)
                : kind === "bridge"
                  ? this.bridgesTool()?.down(at, true)
                  : kind === "building"
                    ? this.buildingsTool()?.down(at)
                    : kind === "way"
                      ? this.roadsTool()?.grabWay(at)
                      : false;
        if (kind && grabbed) {
          this.selDrag = { id: e.pointerId, kind };
          return;
        }
      }
      this.pointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
        button: e.button,
        touch: e.pointerType === "touch",
        x0: e.clientX,
        y0: e.clientY,
        t: performance.now(),
      });
      this.pinch = null;
    },
    move: (e) => {
      this.snapKey = e.ctrlKey || e.metaKey;
      if (e.pointerType === "mouse") this.mouse = { x: e.clientX, y: e.clientY };
      if (this.stroke?.id === e.pointerId) {
        this.stroke.at = { x: e.clientX, y: e.clientY };
        return;
      }
      if (this.roadDrag === e.pointerId) return this.roads?.move(this.landAt(e));
      if (this.thingDrag === e.pointerId) return this.things?.move(this.landAt(e));
      if (this.buildingDrag === e.pointerId) return this.buildings?.move(this.landAt(e));
      if (this.lotDrag === e.pointerId) return this.lots?.move(this.landAt(e));
      if (this.depotDrag === e.pointerId) return this.depots?.move(this.landAt(e));
      if (this.vehicleDrag === e.pointerId) return this.vehicles?.move(this.landAt(e));
      if (this.npcDrag === e.pointerId) return this.npcs?.move(this.npcs.spotAt(e.clientX, e.clientY));
      if (this.bridgeDrag === e.pointerId) return this.bridges?.move(this.landAt(e));
      if (this.growDrag?.id === e.pointerId) return this.grow?.move(this.landAt(e));
      if (this.selDrag?.id === e.pointerId) {
        const at = this.landAt(e);
        const k = this.selDrag.kind;
        if (k === "npc") return this.npcs?.move(this.npcs.spotAt(e.clientX, e.clientY));
        return k === "thing"
          ? this.things?.move(at)
          : k === "vehicle"
            ? this.vehicles?.move(at)
            : k === "bridge"
              ? this.bridges?.move(at)
              : k === "building"
                ? this.buildings?.move(at)
                : this.roads?.move(at);
      }
      const p = this.pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      const touches = [...this.pointers.values()].filter((q) => q.touch);
      if (touches.length >= 2) return this.twoFingers(touches[0], touches[1]);
      if (p.button === 2) {
        // the right button: turn and tilt
        this.yaw += dx * 0.005;
        this.tilt(dy * 0.004);
      } else if (p.button === 1) this.tilt(dy * 0.005);
      else this.drag(dx, dy);
    },
    up: (e) => {
      this.snapKey = e.ctrlKey || e.metaKey;
      if (this.stroke?.id === e.pointerId) this.end();
      if (this.roadDrag === e.pointerId) {
        this.roadDrag = null;
        this.roads?.up(this.landAt(e), false, e);
        return;
      }
      if (this.thingDrag === e.pointerId) {
        this.thingDrag = null;
        this.things?.up(this.landAt(e), false, e);
        return;
      }
      if (this.buildingDrag === e.pointerId) {
        this.buildingDrag = null;
        this.buildings?.up(this.landAt(e), false);
        return;
      }
      if (this.lotDrag === e.pointerId) {
        this.lotDrag = null;
        this.lots?.up(this.landAt(e), false);
        return;
      }
      if (this.depotDrag === e.pointerId) {
        this.depotDrag = null;
        this.depots?.up(this.landAt(e), false);
        return;
      }
      if (this.vehicleDrag === e.pointerId) {
        this.vehicleDrag = null;
        this.vehicles?.up();
        return;
      }
      if (this.npcDrag === e.pointerId) {
        this.npcDrag = null;
        this.npcs?.up();
        return;
      }
      if (this.bridgeDrag === e.pointerId) {
        this.bridgeDrag = null;
        this.bridges?.up(this.landAt(e), false);
        return;
      }
      const gd = this.growDrag;
      if (gd?.id === e.pointerId) {
        this.growDrag = null;
        const click = Math.hypot(e.clientX - gd.x0, e.clientY - gd.y0) < 6 && performance.now() - gd.t < 600;
        // (a pointer lost, not let go: no piece)
        if (e.type === "pointerup") this.grow?.up(this.landAt(e), click);
        else this.grow?.cancel();
        return;
      }
      if (this.selDrag?.id === e.pointerId) {
        const k = this.selDrag.kind;
        this.selDrag = null;
        if (k === "thing") this.things?.up(this.landAt(e), false, e);
        else if (k === "npc") this.npcs?.up();
        else if (k === "vehicle") this.vehicles?.up();
        else if (k === "bridge") this.bridges?.up(this.landAt(e), false);
        else if (k === "building") this.buildings?.up(this.landAt(e), false);
        else this.roads?.upWay();
        this.pickedNow(k);
        return;
      }
      const p = this.pointers.get(e.pointerId);
      this.pointers.delete(e.pointerId);
      this.pinch = null;
      // a click (not a pan): the roads tool's, the things tool's, one tree, one rock
      if (
        p &&
        p.button === 0 &&
        e.type === "pointerup" &&
        Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 6 &&
        performance.now() - p.t < 600
      ) {
        const tool = hud.get().god.tool;
        if (tool === "roads") this.roads?.up(this.landAt(e), true, e);
        else if (tool === "bridges") this.bridgesTool()?.up(this.landAt(e), true);
        else if (tool === "things") this.thingsTool()?.up(this.landAt(e), true, e);
        else if (tool === "buildings") this.buildingsTool()?.up(this.landAt(e), true);
        else if (tool === "lots" && this.lotDrag === null) this.lotsTool()?.up(this.landAt(e), true);
        else if (tool === "depots" && this.depotDrag === null) this.depotsTool()?.up(this.landAt(e), true);
        else if (tool === "vehicles") {
          this.vehicles?.deselect();
          this.vehiclesTool()?.place(this.landAt(e));
        } else if (tool === "npcs") this.npcsTool()?.click(this.npcs?.spotAt(e.clientX, e.clientY) ?? null);
        else if (tool === "animals") this.animalsTool()?.click(this.landAt(e));
        else if (tool === "nature") this.natureClick(this.landAt(e));
        else if (tool === "select") this.deselect();
      }
    },
    wheel: (e) => {
      // a thing held to put down (the things tool's) or dragged: the wheel turns it — 5° a notch,
      // Alt 1°, a trackpad's small steps finer (its pinch, with Ctrl, still zooms)
      const th = this.things;
      const g = hud.get().god;
      if (
        th &&
        !e.shiftKey &&
        !e.ctrlKey &&
        (th.dragging || (g.tool === "things" && g.things.mode === "place" && !g.things.sel && !g.publish))
      ) {
        th.wheelTurn((clamp(e.deltaY, -240, 240) / 100) * (e.altKey ? 1 : 5));
        return;
      }
      // (an NPC held to place: turned — plan 121)
      if (this.npcs && !e.shiftKey && !e.ctrlKey && g.tool === "npcs" && g.npcs.held && !g.publish) {
        this.npcs.wheelTurn((clamp(e.deltaY, -240, 240) / 100) * (e.altKey ? 1 : 5));
        return;
      }
      // (a vehicle held to place, or dragged: the same — plan 102)
      const vt = this.vehicles;
      if (vt && !e.shiftKey && !e.ctrlKey && (vt.dragging || (g.tool === "vehicles" && !g.publish))) {
        vt.wheelTurn((clamp(e.deltaY, -240, 240) / 100) * (e.altKey ? 1 : 5));
        return;
      }
      // (shift: tilt; else zoom, a trackpad's small steps as smooth as a wheel's)
      if (e.shiftKey) this.tilt((e.deltaY || e.deltaX) * 0.002);
      else this.zoom(Math.exp(clamp(e.deltaY, -120, 120) * 0.0016));
    },
  };
  private landAt(e: { clientX: number; clientY: number }) {
    return this.w.tp?.landUnder(e.clientX, e.clientY) ?? null;
  }

  // ── the select tool (the mock 08-select): anything, generated, placed or edited ──
  private selDrag: { id: number; kind: Picked } | null = null;
  /** What's under `at`: the smallest first (a thing, a vehicle, a building, a bridge, a way). */
  private selectHit(at: { x: number; z: number } | null): Picked | null {
    if (!at) return null;
    if (this.thingsTool()?.hits(at)) return "thing";
    if (this.vehiclesTool()?.hits(at)) return "vehicle";
    if (buildingAt(at.x, at.z)) return "building";
    if (this.bridgesTool()?.hits(at)) return "bridge";
    if (this.roadsTool()?.hits(at)) return "way";
    return null;
  }
  /** Each frame: the box or line round what's under the pointer (else round the picked one). */
  private selectFrame(at: { x: number; z: number; h: number } | null, f: { y: number }) {
    const g = hud.get().god;
    const kind = this.selDrag?.kind ?? this.selectHit(at) ?? g.picked;
    // (an NPC's: drawn by the NPCs tool's frame — plan 121)
    // (the picked one's tool shows it when the pointer's on nothing: no hover for the others)
    const over = this.selDrag || this.selectHit(at) ? at : null;
    if (kind === "thing") this.thingsTool()?.frame(over, f, true);
    else this.things?.hide();
    if (kind === "building") this.buildingsTool()?.frame(over, f, true);
    else this.buildings?.hide();
    if (kind === "way") this.roadsTool()?.frame(over, f, true);
    else this.roads?.hide();
    if (kind === "vehicle") this.vehiclesTool()?.frame(over, f, false);
    else this.vehicles?.hide();
    if (kind === "bridge") this.bridgesTool()?.frame(over, f, true);
    else this.bridges?.hide();
  }
  /** `kind` picked (if its tool has it picked): the others let go. */
  private pickedNow(kind: Picked) {
    const g = hud.get().god;
    const has =
      kind === "npc"
        ? !!g.npcs.sel
        : kind === "thing"
          ? !!g.things.sel
          : kind === "building"
            ? !!g.buildings.sel
            : kind === "vehicle"
              ? !!g.vehicles.sel
              : kind === "bridge"
                ? !!g.bridges.sel
                : !!g.roads.sel;
    if (kind !== "bridge") this.bridges?.deselect();
    if (kind !== "npc") this.npcs?.deselect();
    if (kind !== "vehicle") this.vehicles?.deselect();
    if (kind !== "thing") this.things?.deselect();
    if (kind !== "building") this.buildings?.deselect();
    if (kind !== "way") this.roads?.deselect();
    this.set({ picked: has ? kind : null });
  }
  /** Select's: what's picked let go. */
  deselect() {
    this.npcs?.deselect();
    this.bridges?.deselect();
    this.vehicles?.deselect();
    this.things?.deselect();
    this.buildings?.deselect();
    this.roads?.deselect();
    this.set({ picked: null });
  }
  /** Select's: the picked thing turned 15° (back: −15), or the picked building a quarter. */
  turnPicked(back = false) {
    const k = hud.get().god.picked;
    if (k === "thing") this.thingsTool()?.turn(back ? -15 : 15);
    else if (k === "npc") this.npcsTool()?.turn(back ? -15 : 15);
    else if (k === "vehicle") this.vehiclesTool()?.turn(back ? -15 : 15);
    else if (k === "building") this.buildingsTool()?.turn();
  }
  /** Select's: the picked one taken away. */
  removePicked() {
    const k = hud.get().god.picked;
    if (k === "thing") this.thingsTool()?.removePicked();
    else if (k === "npc") this.npcsTool()?.removePicked();
    else if (k === "building") this.buildingsTool()?.removePicked();
    else if (k === "way") this.roadsTool()?.removePicked();
    else if (k === "vehicle") this.vehiclesTool()?.removePicked();
    else if (k === "bridge") this.bridgesTool()?.removePicked();
    const g = hud.get().god;
    const sel =
      k === "npc"
        ? g.npcs.sel
        : k === "thing"
          ? g.things.sel
          : k === "building"
            ? g.buildings.sel
            : k === "vehicle"
              ? g.vehicles.sel
              : k === "bridge"
                ? g.bridges.sel
                : g.roads.sel;
    if (!sel) this.set({ picked: null });
  }
  /** Select's: the picked way's points edited (the roads tool, Edit points, the way picked). */
  editWay() {
    const sel = hud.get().god.roads.sel;
    if (!sel) return;
    this.setTool("roads");
    this.set({ roads: { ...hud.get().god.roads, mode: "edit", sel } });
  }
  /** The roads tool (made the first time it's needed). */
  roadsTool(): RoadsTool | null {
    const tp = this.w.tp;
    if (!this.roads && tp)
      this.roads = new RoadsTool(
        {
          draft: () => this.draftNow(),
          change: (next) => this.change(next),
          up: () => this.up,
          snap: () => this.snapNow(),
        },
        tp.scene,
      );
    return this.roads;
  }

  /** The bridges (made the first time they're needed: Select's, the Bridges tool). */
  bridgesTool(): BridgesTool | null {
    const tp = this.w.tp;
    if (!this.bridges && tp)
      this.bridges = new BridgesTool(
        { draft: () => this.draftNow(), change: (next) => this.change(next), up: () => this.up },
        tp.scene,
      );
    return this.bridges;
  }
  /** The things tool (made the first time it's needed). */
  thingsTool(): ThingsTool | null {
    const tp = this.w.tp;
    if (!this.things && tp)
      this.things = new ThingsTool(
        {
          draft: () => this.draftNow(),
          change: (next) => this.change(next),
          up: () => this.up,
          snap: () => this.snapNow(),
          parts: (t) => tp.streetParts(t),
        },
        tp.scene,
      );
    return this.things;
  }
  /** The vehicles (made the first time they're needed: the draft's drawn, Select's, the Vehicles tool). */
  vehiclesTool(): VehiclesTool | null {
    const tp = this.w.tp;
    if (!this.vehicles && tp)
      this.vehicles = new VehiclesTool(
        {
          draft: () => this.draftNow(),
          published: () => publishedEdits(),
          change: (next) => this.change(next),
          snap: () => this.snapNow(),
          cars: () => this.w.cars,
          objects: () => this.w.cars?.worldObjects() ?? [],
        },
        tp.scene,
      );
    return this.vehicles;
  }
  /** (plan 126) The animals' places (made the first time the Animals tool's out). */
  animalsTool(): AnimalsTool | null {
    const tp = this.w.tp;
    if (!this.animals && tp)
      this.animals = new AnimalsTool(
        {
          draft: () => this.draftNow(),
          change: (next) => this.change(next),
          focus: () => this.at,
          ask: (x, z) => this.w.room?.send("god:wild", { x, z }),
        },
        tp.scene,
      );
    return this.animals;
  }
  /** (plan 126) The picked animal place taken away (the panel's button, Delete). */
  removeAnimalPlace() {
    this.animals?.removePicked();
  }
  /** (plan 127) The picked animal place or nest: moved by the next click, changed by the panel, what it is. */
  moveAnimalPlace() {
    this.animals?.startMove();
  }
  changeAnimalPlace(o: Parameters<AnimalsTool["changePicked"]>[0]) {
    this.animals?.changePicked(o);
  }
  animalPicked() {
    return this.animals?.pickedInfo() ?? null;
  }
  /** The NPCs (made the first time they're needed: the draft's drawn, the NPCs tool, Select's — plan 121). */
  npcsTool(): NpcsTool | null {
    const tp = this.w.tp;
    if (!this.npcs && tp)
      this.npcs = new NpcsTool(
        {
          draft: () => this.draftNow(),
          published: () => publishedEdits(),
          change: (next) => this.change(next),
          snap: () => this.snapNow(),
          tp: () => this.w.tp,
          structure: () => this.w.structure,
          ground: (x, z) => this.w.grid.groundAt(x, z, 0),
        },
        tp.scene,
      );
    return this.npcs;
  }
  /** (plan 121) The world's placed NPCs the draft moves or takes away: not drawn while I'm here (the draft's are). */
  npcsHidden(): ReadonlySet<string> {
    return this.on && !this.walking ? (this.npcs?.hidden ?? EMPTY) : EMPTY;
  }
  /** (plan 121) An inside shown — a town building's storey, a studio floor — or the land again (null); the camera
   *  over its middle. */
  showFloor(level: number | null) {
    const t = this.npcsTool();
    const f = level === null ? null : (t?.floors().find((q) => q.level === level) ?? null);
    // (the cut first: the view lays its floors out for the new level with it — the storeys above gone)
    const tp = this.w.tp;
    if (tp?.god) tp.god.cut = f?.cut ?? null;
    this.set({ npcs: { ...hud.get().god.npcs, floor: f } });
    const m = f ? t?.middleOf(f.level) : null;
    if (m) this.lookAt(m.x, m.z);
    // (an inside: close enough to see who's in it)
    if (f) this.up = Math.min(this.up, 24);
  }
  /** (Select's vehicle panel) A home vehicle left away, put back at its home now (the server's: not a draft's step). */
  sendHome() {
    const sel = hud.get().god.vehicles.sel;
    if (!sel?.away) return;
    this.w.send("god:car-home", { id: sel.key });
    this.set({ vehicles: { ...hud.get().god.vehicles, sel: { ...sel, away: false } } });
  }
  /** (plan 156) A press on a depot's shed with Select or Buildings: over to the Depots tool, the depot picked and
   *  picked up to drag — its shed alone can't move (its yard, fleet and window go with it). */
  private depotHandoff(e: PointerEvent): boolean {
    const at = this.landAt(e);
    const k = at ? DEPOTS.find((q) => at.x >= q.x0 && at.x < q.x1 && at.z >= q.z0 && at.z < q.z1) : null;
    if (!at || !k) return false;
    this.setTool("depots");
    if (this.depotsTool()?.down(at)) this.depotDrag = e.pointerId;
    return true;
  }
  /** (plan 156) The depots tool (made the first time it's needed). */
  depotsTool(): DepotsTool | null {
    const tp = this.w.tp;
    if (!this.depots && tp)
      this.depots = new DepotsTool({ draft: () => this.draftNow(), change: (next) => this.change(next) }, tp.scene);
    return this.depots;
  }
  /** (plan 130) The home lots tool (made the first time it's needed). */
  lotsTool(): LotsTool | null {
    const tp = this.w.tp;
    if (!this.lots && tp)
      this.lots = new LotsTool(
        {
          draft: () => this.draftNow(),
          change: (next) => this.change(next),
          ownerOf: (key) =>
            this.w.structure?.floors.find((f) => f.space === `home:${key}` && f.claim)?.claim?.ownerName ?? null,
        },
        tp.scene,
      );
    return this.lots;
  }
  /** The buildings tool (made the first time it's needed). */
  buildingsTool(): BuildingsTool | null {
    const tp = this.w.tp;
    if (!this.buildings && tp)
      this.buildings = new BuildingsTool(
        { draft: () => this.draftNow(), change: (next) => this.change(next) },
        tp.scene,
      );
    return this.buildings;
  }
  /** The grow tool (made the first time it's needed). */
  growTool(): GrowTool | null {
    const tp = this.w.tp;
    if (!this.grow && tp)
      this.grow = new GrowTool(
        { draft: () => this.draftNow(), change: (next) => this.change(next), laid: () => layings() },
        tp.scene,
      );
    return this.grow;
  }
  /** One tree (a cell with one: none; without: one of the kind asked for), or one rock. */
  private natureClick(at: { x: number; z: number } | null) {
    const n = hud.get().god.nature;
    if (!at) return;
    if (n.mode === "tree") {
      const i = Math.floor(at.x / 3.2);
      const j = Math.floor(at.z / 3.2);
      const has = treesIn(Math.floor(at.x / CHUNK), Math.floor(at.z / CHUNK)).some(
        (t) => Math.floor(t.x / 3.2) === i && Math.floor(t.z / 3.2) === j,
      );
      this.change(oneTree(this.draftNow(), at.x, at.z, has ? null : n.pick));
    } else if (n.mode === "rock") {
      const why = thingBlocked("boulder", at.x, at.z);
      if (why) return void toast(tr("godThingBlocked").replace("{why}", why), "warn");
      const d = this.draftNow();
      const s = Math.round((0.8 + Math.random() * 0.7) * 10) / 10;
      this.change(addThing(d, { key: newThingKey(d), kind: "boulder", x: at.x, z: at.z, ry: Math.random() * 6.28, s }));
    }
  }

  // ── the brushes ───────────────────────────────────────────────────────────
  private begin(e: PointerEvent) {
    const tp = this.w.tp;
    const at = tp?.landUnder(e.clientX, e.clientY);
    if (!at || !this.draft) return;
    const g = hud.get().god;
    const n = g.nature;
    const s =
      g.tool === "land"
        ? new LandStroke(this.draft.data, g.land.mode, g.land.size, g.land.strength, at)
        : g.tool === "nature"
          ? new WoodsStroke(this.draft.data, n.mode as "plant" | "clear" | "generated", n.pick, n.thick / 100, n.size)
          : new PaintStroke(this.draft.data, g.paint.surface, g.paint.size);
    this.stroke = {
      s,
      id: e.pointerId,
      at: { x: e.clientX, y: e.clientY },
      laid: performance.now(),
      first: true,
      v: 0,
    };
    if (!(s instanceof LandStroke)) s.apply(at.x, at.z);
    // (held: the Grounds' rest made again once it's let go, not at every lay)
    tp?.around.grounds?.holdRest(true);
  }
  /** The brush held this frame where the pointer is (paint: along the way it moved). */
  private strokeFrame(dt: number) {
    const st = this.stroke;
    const at = this.under;
    if (!st || !at) return;
    if (st.s instanceof LandStroke)
      st.s.apply(at.x, at.z, dt, this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"));
    else st.s.apply(at.x, at.z);
    if (performance.now() - st.laid > STROKE_LAY_MS) this.layStroke();
  }
  private layStroke() {
    const st = this.stroke;
    if (!st || !this.draft) return;
    st.laid = performance.now();
    if (st.s.version === st.v) return;
    st.v = st.s.version;
    const next = st.s.edits();
    // (its first lay a step to undo; the rest of it the same step)
    if (st.first) this.change(next);
    else this.lay(next);
    st.first = false;
  }
  private end() {
    if (!this.stroke) return;
    this.layStroke();
    this.stroke = null;
    this.w.tp?.around.grounds?.holdRest(false);
  }
  private showRing(f: { y: number }) {
    const g = hud.get().god;
    const woods = g.tool === "nature" && ["plant", "clear", "generated"].includes(g.nature.mode);
    const on = g.tool === "land" || g.tool === "paint" || woods;
    if (on && !this.ring && this.w.tp) this.ring = new BrushRing(this.w.tp.scene);
    const size = g.tool === "land" ? g.land.size : woods ? g.nature.size : g.paint.size;
    this.ring?.show(on ? this.under : null, size / 2, f);
  }

  /** Dragged so many px: the ground under the pointer stays under it (near enough). */
  private drag(dx: number, dy: number) {
    const tp = this.w.tp;
    if (!tp) return;
    const h = tp.renderer.domElement.clientHeight || 1;
    const dist = this.up / Math.sin(this.pitch);
    const m = (2 * dist * Math.tan(((tp.camera.fov / 2) * Math.PI) / 180)) / h;
    this.pan(dy / Math.sin(this.pitch), -dx, m * Math.hypot(dx, dy / Math.sin(this.pitch)));
  }
  // two fingers: their middle pans, apart or together zooms, a twist turns
  private twoFingers(a: { x: number; y: number }, b: { x: number; y: number }) {
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const p = this.pinch;
    if (p) {
      this.zoom(p.d / d);
      this.yaw -= Math.atan2(Math.sin(ang - p.a), Math.cos(ang - p.a));
      this.drag(mx - p.mx, my - p.my);
    }
    this.pinch = { d, a: ang, mx, my };
  }

  // ── the draft ─────────────────────────────────────────────────────────────
  /** The draft as it is (what a tool changes from). */
  draftNow(): GroundsEdits {
    return this.draft?.data ?? publishedEdits();
  }
  /** A change to the draft (a tool's, a step to undo): laid, and saved a moment on. */
  change(next: GroundsEdits) {
    if (!this.draft) return;
    this.past.push(this.draft.data);
    if (this.past.length > HISTORY) this.past.shift();
    this.future = [];
    this.lay(next);
    // (no draft open: the first change asks its name — kept here till it has one)
    if (this.draft.id === null && !hud.get().god.naming) this.ask("first");
  }
  undo() {
    this.end();
    const prev = this.past.pop();
    if (!prev || !this.draft) return;
    this.future.push(this.draft.data);
    this.lay(prev);
  }
  redo() {
    this.end();
    const next = this.future.pop();
    if (!next || !this.draft) return;
    this.past.push(this.draft.data);
    this.lay(next);
  }
  private lay(data: GroundsEdits) {
    if (!this.draft) return;
    this.draft = { ...this.draft, data };
    if (this.on) layDraft(data);
    this.counts();
    this.saveSoon();
  }
  /** What the draft changes against what it's made on. */
  changes(): number {
    return this.draft ? editsCount(this.base, this.draft.data).total : 0;
  }
  private counts() {
    this.set({
      changes: this.changes(),
      undo: this.past.length,
      redo: this.future.length,
      rev: this.base.rev,
      issues: this.draft ? slopeIssues(this.base, this.draft.data) : [],
    });
  }

  /** My drafts fetched (once): the one open last opened again (else the newest), brought up to
   *  date with what's published; none, nothing open till the first change asks a name. */
  loadDraft(): Promise<void> {
    if (this.draft) return Promise.resolve();
    this.loading ??= (async () => {
      const live = publishedEdits();
      const rows = await this.list();
      this.base = live;
      const want = rows?.find((r) => r.id === lastOpen()) ?? rows?.[0];
      if (!want || !(await this.fetchOpen(want.id, live))) this.blank(live);
      this.set({ loaded: true });
      this.counts();
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }
  /** No draft open: what's published, as it is. */
  private blank(live: GroundsEdits) {
    this.base = live;
    this.draft = { id: null, name: "", baseRev: live.rev, data: live };
    this.saved = live;
    this.past = [];
    this.future = [];
    setLast(null);
    this.set({ draft: { id: null, name: "" }, save: "saved" });
  }
  /** Draft `id` fetched and open (made on an older revision: brought up to date). */
  private async fetchOpen(id: number, live: GroundsEdits): Promise<boolean> {
    let d: DraftRow & { data: GroundsEdits };
    let base: GroundsEdits = { rev: 0 };
    try {
      d = (await api<{ draft: DraftRow & { data: GroundsEdits } }>(`/api/admin/grounds/drafts/${id}`)).draft;
      if (d.baseRev && d.baseRev !== live.rev)
        base = (await api<{ revision: { data: GroundsEdits } }>(`/api/admin/grounds/revisions/${d.baseRev}`)).revision
          .data;
    } catch (e) {
      console.warn("[god] the draft couldn't be fetched:", e);
      return false;
    }
    this.base = live;
    this.past = [];
    this.future = [];
    this.draft = { id: d.id, name: d.name, baseRev: d.baseRev, data: d.data };
    this.saved = d.data;
    this.set({ draft: { id: d.id, name: d.name }, save: "saved" });
    // (made on an older revision: brought up to date)
    if (d.baseRev !== live.rev) this.rebase(base, live);
    setLast(d.id);
    return true;
  }
  /** Brought up to date with what's published now (`live`), from what it was made on (`base`). */
  private rebase(base: GroundsEdits, live: GroundsEdits) {
    if (!this.draft) return;
    const { edits, overlaps } = mergeEdits(base, this.draft.data, live);
    // (the history's steps were made on the old: they go)
    this.past = [];
    this.future = [];
    this.base = live;
    this.draft = { ...this.draft, baseRev: live.rev, data: edits };
    if (overlaps.length)
      toast(tr("godMerged").replace("{rev}", String(live.rev)).replace("{what}", said(overlaps)), "warn", 8000);
    this.saveSoon();
  }
  /** What's published changed under the draft (someone's publish, a roll back, mine): merged in. */
  private published(live: GroundsEdits) {
    if (!this.draft || live.rev === this.base.rev) return;
    this.rebase(this.base, live);
    if (this.on) layDraft(this.draft.data);
    this.counts();
  }

  private saveSoon() {
    if (this.saving) clearTimeout(this.saving);
    // (no name yet: nowhere to save it till it has one)
    if (this.draft?.id === null) return;
    this.set({ save: "saving" });
    this.saving = setTimeout(() => void this.saveNow(), SAVE_MS);
  }
  /** Saved now (a publish, a switch, the Save button wait for it). */
  async saveNow(): Promise<boolean> {
    if (this.saving) clearTimeout(this.saving);
    this.saving = null;
    const d = this.draft;
    // (undone back to what's saved: nothing to send, but saved all the same)
    if (!d || d.data === this.saved) {
      if (d) this.set({ save: "saved" });
      return true;
    }
    if (d.id === null) return false;
    try {
      await api(`/api/admin/grounds/drafts/${d.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseRev: d.baseRev, data: d.data, changes: editsCount(this.base, d.data).total }),
      });
      this.saved = d.data;
      if (this.draft === d) this.set({ save: "saved" });
      return true;
    } catch (e) {
      console.warn("[god] the draft couldn't be saved:", e);
      if (this.draft?.id !== d.id) return false;
      this.set({ save: "failed" });
      this.saving = setTimeout(() => void this.saveNow(), RETRY_MS);
      return false;
    }
  }
  /** The strip's Save: kept now, and said (no name yet: it's asked). */
  async save() {
    const d = this.draft;
    if (!d) return;
    if (d.id === null) return this.ask("first");
    if (await this.saveNow()) toast(tr("godSaved").replace("{name}", d.name));
  }

  // ── my drafts (docs/plan/55-the-drafts.md; the mocks 15-drafts, 16-named) ──
  private listShut(): GodHud["drafts"] {
    return { ...hud.get().god.drafts, open: false };
  }
  /** My drafts, fetched again (the list's). */
  async list(): Promise<DraftRow[] | null> {
    try {
      const r = await api<{ drafts: DraftRow[]; max: number }>("/api/admin/grounds/drafts");
      this.set({ drafts: { ...hud.get().god.drafts, list: r.drafts, max: r.max, failed: false } });
      return r.drafts;
    } catch (e) {
      console.warn("[god] the drafts couldn't be fetched:", e);
      this.set({ drafts: { ...hud.get().god.drafts, failed: true } });
      return null;
    }
  }
  /** The list shown or not (shown: the open one saved first, so its count is right). */
  toggleDrafts(open = !hud.get().god.drafts.open) {
    this.set({ drafts: { ...hud.get().god.drafts, open } });
    if (open) void this.saveNow().then(() => this.list());
  }
  /** A new draft's name asked: the first change's (no draft open), or the list's New draft. */
  ask(why: "first" | "new", name = "") {
    const n = (hud.get().god.drafts.list?.length ?? 0) + 1;
    this.set({ naming: { why, name: name || tr("godDraftN").replace("{n}", String(n)) } });
  }
  setNaming(name: string) {
    const a = hud.get().god.naming;
    if (a) this.set({ naming: { ...a, name: name.slice(0, NAME_MAX) } });
  }
  /** The name dialog's Cancel: the first change's undone (nothing open, as before); else nothing. */
  cancelNaming() {
    const a = hud.get().god.naming;
    this.set({ naming: null });
    if (a?.why !== "first" || this.draft?.id !== null) return;
    this.blank(this.base);
    if (this.on) layDraft(this.base);
    this.counts();
  }
  /** The name dialog's Make it: the first change's draft kept by that name, or a new one opened. */
  async named(name: string) {
    const n = name.trim().slice(0, NAME_MAX);
    const a = hud.get().god.naming;
    if (!n || !a) return;
    this.set({ naming: null });
    if (a.why === "new") return this.newDraft(n);
    const d = this.draft;
    if (!d || d.id !== null) return;
    const row = await this.make(n, d.data);
    if (!row) return this.set({ naming: a });
    // (what's changed since it was sent: saved a moment on)
    if (!this.draft || this.draft.id !== null) return;
    this.draft = { ...this.draft, id: row.id, name: row.name };
    this.saved = d.data;
    setLast(row.id);
    this.set({ draft: { id: row.id, name: row.name } });
    if (this.draft.data !== d.data) this.saveSoon();
    else this.set({ save: "saved" });
    void this.list();
  }
  /** A draft made on the API (null: refused, said). */
  private async make(name: string, data: GroundsEdits): Promise<DraftRow | null> {
    try {
      const r = await api<{ draft: DraftRow }>("/api/admin/grounds/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          baseRev: this.base.rev,
          data,
          changes: editsCount(this.base, data).total,
        }),
      });
      return r.draft;
    } catch (e) {
      toast(tr("godDraftFailed").replace("{why}", (e as Error).message), "warn");
      return null;
    }
  }
  /** A new draft, from what's live, opened (the one open saved first). */
  async newDraft(name: string) {
    await this.saveNow();
    const live = publishedEdits();
    this.base = live;
    const row = await this.make(name.trim().slice(0, NAME_MAX), live);
    if (!row) return;
    this.closeTools();
    this.draft = { id: row.id, name: row.name, baseRev: live.rev, data: live };
    this.saved = live;
    this.past = [];
    this.future = [];
    setLast(row.id);
    if (this.on) layDraft(live);
    this.set({ draft: { id: row.id, name: row.name }, save: "saved", drafts: this.listShut() });
    this.counts();
    void this.list();
  }
  /** Draft `id` opened (the one open saved and closed first). */
  async openDraft(id: number) {
    if (this.draft?.id === id) return this.set({ drafts: this.listShut() });
    await this.saveNow();
    this.closeTools();
    if (!(await this.fetchOpen(id, publishedEdits()))) return toast(tr("godDraftGone"), "warn");
    if (this.on && this.draft) layDraft(this.draft.data);
    this.set({ drafts: this.listShut() });
    this.counts();
  }
  async renameDraft(id: number, name: string) {
    const n = name.trim().slice(0, NAME_MAX);
    if (!n) return;
    try {
      await api(`/api/admin/grounds/drafts/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: n }),
      });
    } catch (e) {
      return toast(tr("godDraftFailed").replace("{why}", (e as Error).message), "warn");
    }
    if (this.draft?.id === id) {
      this.draft = { ...this.draft, name: n };
      this.set({ draft: { id, name: n } });
    }
    void this.list();
  }
  /** A copy of draft `id` (to try another way), in the list. */
  async duplicateDraft(id: number) {
    if (this.draft?.id === id) await this.saveNow();
    try {
      const d = (await api<{ draft: DraftRow & { data: GroundsEdits } }>(`/api/admin/grounds/drafts/${id}`)).draft;
      await api("/api/admin/grounds/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: tr("godDraftCopy").replace("{name}", d.name).slice(0, NAME_MAX),
          baseRev: d.baseRev,
          data: d.data,
          changes: d.changes,
        }),
      });
    } catch (e) {
      return toast(tr("godDraftFailed").replace("{why}", (e as Error).message), "warn");
    }
    void this.list();
  }
  /** Draft `id` deleted (the list asked first); the open one: nothing open after it. */
  async deleteDraft(id: number) {
    const name = hud.get().god.drafts.list?.find((r) => r.id === id)?.name ?? "";
    try {
      await api(`/api/admin/grounds/drafts/${id}`, { method: "DELETE" });
    } catch (e) {
      return toast(tr("godDraftFailed").replace("{why}", (e as Error).message), "warn");
    }
    if (this.draft?.id === id) {
      if (this.saving) clearTimeout(this.saving);
      this.saving = null;
      this.closeTools();
      this.blank(publishedEdits());
      if (this.on) layDraft(this.base);
      this.counts();
    }
    toast(tr("godDraftDeleted").replace("{name}", name));
    void this.list();
  }
  /** The tools let go of what they had (another draft's coming in). */
  private closeTools() {
    this.end();
    this.roads?.cancel();
    this.things?.cancel();
    this.grow?.cancel();
    this.grow?.deselect();
    this.growDrag = null;
    this.deselect();
  }

  // ── publishing ────────────────────────────────────────────────────────────
  openPublish() {
    if (!this.changes()) return;
    // (no name yet: asked first)
    if (this.draft?.id === null) return this.ask("first");
    // (the room has a newer revision live than the one I have: fetched, the draft merged onto it)
    if ((this.w.room?.state.groundsRev ?? this.base.rev) !== this.base.rev) recheckEdits();
    this.set({ publish: { state: "open" } });
  }
  closePublish() {
    if (hud.get().god.publish?.state === "sending") return;
    this.set({ publish: null });
  }
  /** What a publish would change, and whether it can (the shared rule book, the size). */
  summary(): PublishSummary {
    const d = this.draftNow();
    const count = editsCount(this.base, d);
    const bytes = JSON.stringify(d).length;
    const chunks = new Map<string, [number, number]>();
    for (const f of ["height", "paint", "trees"] as const) {
      const a = this.base[f] ?? {};
      const b = d[f] ?? {};
      for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
        if (a[k] !== b[k]) {
          const [cx, cz] = k.split(",").map(Number);
          chunks.set(k, [cx, cz]);
        }
    }
    // (who stands where the land's height changes: lifted onto it)
    const lifted = new Set<string>();
    const ha = this.base.height ?? {};
    const hb = d.height ?? {};
    for (const k of new Set([...Object.keys(ha), ...Object.keys(hb)])) if (ha[k] !== hb[k]) lifted.add(k);
    let standing = 0;
    const tp = this.w.tp;
    for (const p of this.w.room?.state.players.values() ?? []) {
      if (p.level !== 0 || !tp) continue;
      if (lifted.has(`${Math.floor(p.x / 32)},${Math.floor(p.y / 32)}`)) standing++;
    }
    return {
      count,
      problems: checkEdits(d),
      bytes,
      maxBytes: MAX_BYTES,
      standing,
      chunks: [...chunks.values()],
      issues: slopeIssues(this.base, d),
    };
  }
  async publish(note: string) {
    const id = this.draft?.id;
    if (!id || hud.get().god.publish?.state === "sending") return;
    this.set({ publish: { state: "sending" } });
    if (!(await this.saveNow())) {
      this.set({ publish: { state: "refused", reason: tr("godSaveFailed"), problems: [] } });
      return;
    }
    this.w.send("god:publish", { draftId: id, note: note.trim().slice(0, 140) });
  }
  private done(rev: number) {
    // (a roll back's answer is this too: only my publish makes the draft what's live)
    if (!this.draft || hud.get().god.publish?.state !== "sending") return;
    // (mine, published: what's live now, the draft gone from the API's list; nothing open)
    this.blank({ ...this.draft.data, rev });
    if (this.on) layDraft(this.base);
    this.set({ publish: null });
    this.counts();
    toast(tr("godPublished").replace("{rev}", String(rev)));
    void this.list();
  }
  private refused(m: ServerMessages["god:refused"]) {
    if (hud.get().god.publish) this.set({ publish: { state: "refused", reason: m.reason, problems: m.problems } });
    // (made on an older revision than live, say: what's live fetched again, the draft merged onto it)
    recheckEdits();
  }

  // ── the HUD's ─────────────────────────────────────────────────────────────
  setTool(t: GodTool) {
    if (!GOD_READY.has(t)) toast(tr("godToolSoon").replace("{tool}", tr(`godTool_${t}` as Key)));
    else {
      this.end();
      this.roads?.cancel();
      this.roads?.hide();
      this.bridges?.cancel();
      this.bridges?.hide();
      this.bridgeDrag = null;
      this.things?.cancel();
      this.things?.hide();
      this.buildings?.hide();
      this.grow?.cancel();
      this.grow?.hide();
      this.growDrag = null;
      this.npcDrag = null;
      // (into Select or out of it: nothing picked by it)
      this.set({ tool: t, picked: null });
      // (the NPCs tool: the cast loaded — the API's — plan 121; out of it, none held)
      if (t === "npcs") this.npcsTool()?.load();
      else if (hud.get().god.npcs.held || hud.get().god.npcs.step)
        this.set({ npcs: { ...hud.get().god.npcs, held: null, step: "" } });
    }
  }
  /** The land brush's or the paint brush's settings. */
  setLand(p: Partial<GodHud["land"]>) {
    this.set({ land: { ...hud.get().god.land, ...p } });
  }
  /** The roads tool's mode (Draw, Edit points, Remove): what was being drawn let go. */
  setRoadMode(mode: GodHud["roads"]["mode"]) {
    this.roads?.cancel();
    this.set({ roads: { ...hud.get().god.roads, mode, sel: null } });
  }
  /** The bridges tool's mode (Add, Edit, Remove): a stretch being laid let go. */
  setBridgeMode(mode: GodHud["bridges"]["mode"]) {
    this.bridges?.cancel();
    this.set({ bridges: { ...hud.get().god.bridges, mode } });
  }
  /** The nature tool's settings. */
  setNature(p: Partial<GodHud["nature"]>) {
    this.end();
    this.set({ nature: { ...hud.get().god.nature, ...p } });
  }
  /** The brush made bigger or smaller (the [ and ] keys). */
  private resize(by: number) {
    const g = hud.get().god;
    if (g.tool === "land") this.setLand({ size: clamp(Math.round(g.land.size * by), BRUSH.land.min, BRUSH.land.max) });
    else if (g.tool === "paint")
      this.setPaint({ size: clamp(Math.round(g.paint.size * by), BRUSH.paint.min, BRUSH.paint.max) });
  }
  setPaint(p: Partial<GodHud["paint"]>) {
    this.set({ paint: { ...hud.get().god.paint, ...p } });
  }
  /** The overview map of the whole land (M) shown or not. */
  toggleMap(open = !hud.get().god.map) {
    this.set({ map: open });
  }
  setSnap(s: GodHud["snap"]) {
    this.set({ snap: s });
  }
  /** Turned to face north (the compass's click). */
  north() {
    this.yaw = -Math.PI / 2;
  }
  private set(p: Partial<GodHud>) {
    hud.set((s) => ({ god: { ...s.god, ...p } }));
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Where both changed the same things, in words ("the land in 2 chunks, a way"). */
function said(o: Overlap[]): string {
  const by = new Map<string, number>();
  for (const x of o) by.set(x.kind, (by.get(x.kind) ?? 0) + 1);
  return [...by].map(([k, n]) => tr(`godOverlap_${k}` as Key).replace("{n}", String(n))).join(", ");
}
