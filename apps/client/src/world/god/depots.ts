import { DEPOT_FACES, type DepotFace, depotKit, TOWN_DEPOT } from "@yutopia/shared/depots";
import { BUILDINGS, DEPOTS, type DepotKit, depotFault, terrainAt } from "@yutopia/shared/grounds";
import type { DepotDef, GroundsEdits } from "@yutopia/shared/grounds-edits";
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineLoop,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  type Scene,
} from "three";
import { type GodHud, hud, toast } from "../store";

// God mode's Depots tool (docs/plan/156-depots-and-job-offer.md, F1a): a depot is a kit — its shed, its yard with the
// fleet's bays, the dispatcher's window — put down, moved and turned as one (shared depots.ts lays it out). Under the
// pointer, the kit's shed and yard: green where it can go, red with why. A click on the land puts one down; one under
// the pointer dragged moves it; a click picks it — Turn (R) turns it a quarter, Delete takes it away (the town's own is
// moved, never taken away). Its name is the panel's.

type Ground = { x: number; z: number; h: number } | null;
type Rect = { x0: number; z0: number; x1: number; z1: number };
export interface DepotsHost {
  draft(): GroundsEdits;
  change(next: GroundsEdits): void;
}
const OK = 0x52d24a;
const BAD = 0xe0442c;
const PICK = 0x3aa8ff;

const snap = (v: number) => Math.round(v);
const nextFace = (f: DepotFace): DepotFace => DEPOT_FACES[(DEPOT_FACES.indexOf(f) + 1) % DEPOT_FACES.length];

export class DepotsTool {
  private readonly root = new Group();
  private readonly shed: Mesh;
  private readonly yard: Mesh;
  private readonly edge: LineLoop;
  private readonly picked: LineLoop;
  private drag: { key: string; dx: number; dz: number; d: DepotKit; at: DepotKit } | null = null;
  /** the last ghost's spot and its why (asked again only when it moves) */
  private last = "";
  private dragWhy: string | null = null;

  constructor(
    private readonly host: DepotsHost,
    scene: Scene,
  ) {
    const fill = (opacity: number) =>
      new Mesh(
        new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({ color: OK, transparent: true, opacity, depthWrite: false, side: DoubleSide }),
      );
    this.shed = fill(0.35);
    this.yard = fill(0.18);
    this.shed.renderOrder = this.yard.renderOrder = 20;
    this.edge = new LineLoop(new BufferGeometry(), new LineBasicMaterial({ color: OK, depthTest: false }));
    this.picked = new LineLoop(new BufferGeometry(), new LineBasicMaterial({ color: PICK, depthTest: false }));
    this.edge.renderOrder = this.picked.renderOrder = 21;
    this.root.add(this.shed, this.yard, this.edge, this.picked);
    this.root.visible = false;
    scene.add(this.root);
  }

  private get o() {
    return hud.get().god.depots;
  }
  private setO(p: Partial<GodHud["depots"]>) {
    hud.set((s) => ({ god: { ...s.god, depots: { ...s.god.depots, ...p } } }));
  }
  /** The depot (as laid from the draft) whose shed or yard is under (x, z), or null. */
  private depotAt(x: number, z: number): DepotKit | null {
    return DEPOTS.find((k) => x >= k.span.x0 && x <= k.span.x1 && z >= k.span.z0 && z <= k.span.z1) ?? null;
  }
  /** Why a depot can't go where it is (null: it can). */
  private why(k: DepotKit): string | null {
    const f = depotFault(k, BUILDINGS, DEPOTS);
    return f ? `${f[0].toUpperCase()}${f.slice(1)}.` : null;
  }
  private rect(line: LineLoop, r: Rect, lift = 0.15) {
    const pts: number[] = [];
    for (const [x, z] of [
      [r.x0, r.z0],
      [r.x1, r.z0],
      [r.x1, r.z1],
      [r.x0, r.z1],
    ])
      pts.push(x, terrainAt(x, z) + lift, z);
    line.geometry.setAttribute("position", new Float32BufferAttribute(pts, 3));
    line.geometry.computeBoundingSphere();
    line.visible = true;
  }
  private plate(m: Mesh, r: Rect, col: number) {
    (m.material as MeshBasicMaterial).color.setHex(col);
    m.scale.set(r.x1 - r.x0, 1, r.z1 - r.z0);
    const x = (r.x0 + r.x1) / 2;
    const z = (r.z0 + r.z1) / 2;
    m.position.set(x, terrainAt(x, z) + 0.12, z);
    m.visible = true;
  }
  private ghost(k: DepotKit, bad: boolean) {
    const col = bad ? BAD : OK;
    this.plate(this.shed, k, col);
    this.plate(this.yard, k.yard, col);
    (this.edge.material as LineBasicMaterial).color.setHex(col);
    this.rect(this.edge, k.span);
  }
  /** A new depot's kit with its shed's middle at (x, z), on whole metres, facing the panel's way. */
  private placed(x: number, z: number, key: string): DepotKit {
    return depotKit({ key, x: snap(x), z: snap(z), face: this.o.face, name: this.o.name.trim() || undefined });
  }

  frame(under: Ground, f?: { y: number }) {
    this.root.visible = true;
    this.root.position.y = f?.y ?? 0;
    const sel = this.o.sel ? DEPOTS.find((k) => k.key === this.o.sel) : null;
    if (sel) this.rect(this.picked, sel.span, 0.2);
    else this.picked.visible = false;
    if (this.drag) {
      const a = this.drag.at;
      const sig = `drag ${a.x},${a.z}`;
      if (sig !== this.last) {
        this.last = sig;
        this.dragWhy = this.why(a);
      }
      this.ghost(a, !!this.dragWhy);
      return;
    }
    if (!under || this.depotAt(under.x, under.z)) {
      this.shed.visible = this.yard.visible = this.edge.visible = false;
      if (this.o.why) this.setO({ why: null });
      return;
    }
    const k = this.placed(under.x, under.z, "god-depot-ghost");
    const sig = `${k.x},${k.z},${k.face}`;
    const why = sig === this.last ? this.o.why : this.why(k);
    this.last = sig;
    this.ghost(k, !!why);
    if (why !== this.o.why) this.setO({ why });
  }

  /** The left button down: a depot under it picked up to drag (true), else a click's (false). */
  down(at: Ground): boolean {
    if (!at) return false;
    const k = this.depotAt(at.x, at.z);
    if (!k) return false;
    this.drag = { key: k.key, dx: at.x - k.x, dz: at.z - k.z, d: k, at: k };
    this.setO({ sel: k.key, name: k.name ?? "", face: k.face });
    return true;
  }
  move(at: Ground) {
    if (!this.drag || !at) return;
    const { d, dx, dz } = this.drag;
    this.drag.at = depotKit({ key: d.key, x: snap(at.x - dx), z: snap(at.z - dz), face: d.face, name: d.name });
  }
  /** The button up: a dragged depot laid where it is; a click on the land a new depot put down there. */
  up(at: Ground, click: boolean) {
    const drag = this.drag;
    this.drag = null;
    if (drag) {
      const a = drag.at;
      if (a.x === drag.d.x && a.z === drag.d.z) return;
      const why = this.why(a);
      if (why) return toast(why, "warn");
      this.set(drag.key, { x: a.x, z: a.z });
      return;
    }
    if (!click || !at) return;
    // (a click off it: the picked one let go — the next one put down takes the panel's name, not its)
    if (this.o.sel) return this.setO({ sel: null, name: "" });
    const d0 = this.host.draft();
    const add = d0.depots?.add ?? [];
    let n = add.length + 1;
    while (add.some((d) => d.key === `god-depot-${n}`) || DEPOTS.some((k) => k.key === `god-depot-${n}`)) n++;
    const key = `god-depot-${n}`;
    const k = this.placed(at.x, at.z, key);
    const why = this.why(k);
    if (why) return toast(why, "warn");
    const d: DepotDef = { key, x: k.x, z: k.z, face: k.face, ...(k.name ? { name: k.name } : {}) };
    this.host.change({ ...d0, depots: { ...d0.depots, add: [...add, d] } });
    this.setO({ sel: key, name: k.name ?? "" });
  }
  /** A depot changed (moved, turned, renamed) in the draft. */
  set(key: string, c: Partial<Omit<DepotDef, "key">>) {
    const d0 = this.host.draft();
    const s = d0.depots ?? {};
    if ((s.add ?? []).some((d) => d.key === key)) {
      this.host.change({
        ...d0,
        depots: { ...s, add: (s.add ?? []).map((d) => (d.key === key ? { ...d, ...c } : d)) },
      });
      return;
    }
    if (key !== TOWN_DEPOT.key) return;
    this.host.change({ ...d0, depots: { ...s, change: { ...s.change, [key]: { ...s.change?.[key], ...c } } } });
  }
  /** The picked one turned a quarter (its middle kept), or — none picked — the next one's way. */
  turn() {
    const k = this.o.sel ? DEPOTS.find((q) => q.key === this.o.sel) : null;
    if (!k) {
      this.last = "";
      return this.setO({ face: nextFace(this.o.face) });
    }
    const next = depotKit({ key: k.key, x: k.x, z: k.z, face: nextFace(k.face), name: k.name });
    const why = this.why(next);
    if (why) return toast(why, "warn");
    this.set(k.key, { face: next.face });
    this.setO({ face: next.face });
  }
  /** The picked one's name from the panel. */
  rename(name: string) {
    const key = this.o.sel;
    if (!key) return;
    this.set(key, { name: name.trim().slice(0, 40) || undefined });
  }
  removePicked() {
    const key = this.o.sel;
    if (!key) return;
    if (key === TOWN_DEPOT.key) return toast("The town's depot is moved, never taken away.", "warn");
    const d0 = this.host.draft();
    const s = d0.depots ?? {};
    this.host.change({ ...d0, depots: { ...s, add: (s.add ?? []).filter((d) => d.key !== key) } });
    this.setO({ sel: null, name: "" });
  }
  hide() {
    this.root.visible = false;
    this.drag = null;
  }
  dispose() {
    this.root.removeFromParent();
    for (const m of [this.shed, this.yard, this.edge, this.picked]) {
      m.geometry.dispose();
      (m.material as MeshBasicMaterial).dispose();
    }
  }
}
