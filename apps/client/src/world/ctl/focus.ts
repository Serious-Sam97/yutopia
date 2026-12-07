import {
  entry,
  type HomeLotDef,
  lotGround,
  lotSign,
  objLevel,
  reachOf,
  thingMiddle,
  type WorldObjectDef,
} from "@yutopia/shared";
import { isGameTv } from "@yutopia/shared/games";
import { JOBS, type JobId } from "@yutopia/shared/jobs";
import { offBand, spanOf } from "@yutopia/shared/reach";
import { rackBoard, rackNear } from "@yutopia/shared/skate/racks";
import { wears } from "@yutopia/shared/worn";
import { type Key, lang, tr } from "@/lib/i18n";
import { prefs, setPrefs } from "@/lib/prefs";
import { builderAct, builderPrompt } from "../builder";
import type { WorldController } from "../controller";
import { crimeAct, crimePrompt } from "../crime";
import { caseAct, casePrompt, caseWallPrompt } from "../detective";
import { atmNear, jobPlaceNear } from "../jobs-near";
import { thingLabel } from "../labels";
import { lawAct, lawHold, lawPrompt } from "../law";
import { activePad } from "../pads";
import { type ActTarget, hud } from "../store";
import { handsFull, transportAct, transportHold, transportPrompt } from "../transport";
import { INTERACT_RANGE } from "./common";

/** What Focus reads of the WorldController (plan 72 phase 4: its dependencies, said). */
export type FocusHost = Pick<
  WorldController,
  | "camWanted"
  | "ensurePhone"
  | "G"
  | "structure"
  | "animals"
  | "cars"
  | "skateRide"
  | "clientAt"
  | "footprintOf"
  | "god"
  | "grid"
  | "height"
  | "hostRect"
  | "level"
  | "life"
  | "map"
  | "me"
  | "menu"
  | "model"
  | "pets"
  | "room"
  | "send"
  | "tp"
  | "walkYaw"
  | "walker"
  // (plan 148: the builder's prompts)
  | "objs"
  | "myUid"
  | "onFrame"
  // (plan 149: the detective's)
  | "homeFloor"
>;

export class Focus {
  constructor(private readonly c: FocusHost) {}

  // ── interactions ─────────────────────────────────────────────────────────
  nearestInteractable(): WorldObjectDef | null {
    if (!this.c.model) return null;
    let best: WorldObjectDef | null = null;
    let bestD = INTERACT_RANGE;
    const cable = !!hud.get().cable; // a cable in hand: only what it plugs into
    for (const o of this.c.model.allObjects()) {
      const e = entry(o.kind);
      if (!e.interact || (cable && !isGameTv(o.kind))) continue;
      const d = this.reach(o);
      if (d < bestD) {
        bestD = d;
        best = o;
      }
    }
    return best;
  }

  // The mouse is the camera (docs/plan/56-the-controls.md A, 3D only): the pointer locked in play,
  // the mouse turns the camera — a click on the world takes it, Esc (the browser's) lets it go.
  // It lets go by itself when something wants the pointer — a menu, a panel, build mode, god
  // mode, a side panel, choosing my arrival — and comes back when that's gone (if it was mine).
  aimId: string | null = null; // the usable thing under the crosshair

  lookWas = {
    menu: false,
    panel: false,
    build: false,
    side: null as string | null,
    pick: false,
    kart: false,
    god: false,
  };

  relock = false;

  /** Something on screen wants the pointer (the cursor): no locking it to the camera now. */
  pointerWanted(): boolean {
    const h = hud.get();
    return (
      !!h.menu ||
      !!h.panel.kind ||
      h.build.on ||
      h.pickArrival ||
      h.side !== null ||
      (h.phone.open && !h.phone.camera) ||
      h.kartUi ||
      !!this.c.god?.on
    );
  }

  // C (3D only): third person ↔ first person. Into first person from a key
  // press, mouse look starts at once (half the mode without it).
  swapCamera() {
    const v = this.c.tp;
    if (!v) return;
    const view = prefs().view === "1p" ? "3p" : "1p";
    setPrefs({ view });
    v.setMode(this.c.camWanted());
  }

  watchLook = () => {
    const h = hud.get();
    const now = {
      menu: !!h.menu,
      panel: !!h.panel.kind,
      build: h.build.on,
      side: h.side,
      pick: h.pickArrival,
      kart: h.kartUi,
      // (plan 124: God mode — its pointer's the cursor at once, as build mode's)
      god: h.god.on,
    };
    const was = this.lookWas;
    this.lookWas = now;
    const tp = this.c.tp;
    if (!tp) return;
    const opened =
      (now.menu && !was.menu) ||
      (now.panel && !was.panel) ||
      (now.build && !was.build) ||
      (now.pick && !was.pick) ||
      (now.kart && !was.kart) ||
      (now.god && !was.god) ||
      (now.side !== null && now.side !== was.side);
    if (opened && tp.mouseLook.looking) {
      this.relock = true;
      tp.mouseLook.setLook(false);
    }
    // (plan 124) out of build mode or God mode: the mouse is the camera's again at once, however they were opened (a
    // Dock click left it free) — the view told build mode's gone now (it hears it next frame, and a lock asked for while
    // it thinks it's building is refused)
    if ((was.build && !now.build) || (was.god && !now.god)) {
      tp.buildPick.buildMode = false;
      this.relock = true;
    }
    // all of it gone again: back to the camera (Chrome locks again without a click after a
    // let-go from code; where the browser says no, the next click on the world does)
    if (this.relock && !this.pointerWanted()) {
      this.relock = false;
      tp.mouseLook.resumeLook();
    }
  };

  // what E / X uses: in mouse look the thing under the crosshair (when it's
  // something to use), else the nearest
  aimedObject(): WorldObjectDef | null {
    if (!this.aimId || !this.c.tp?.mouseLook.looking || hud.get().cable) return null;
    const o = this.c.model?.getObject(this.aimId);
    return o && entry(o.kind).interact ? o : null;
  }

  // How far up or down a thing is out of my hands' band (shared reach.ts, as the server
  // measures: what it stands on, its shapes' height) — 0 within it; a flier over the lot reaches
  // nothing down there.
  /** How far my hands are up or down from something lying at height `g` on my floor (shared
   *  reach.ts: 0 within their band) — the dark's drops and spots ask it. */
  offAt(g: number): number {
    return offBand(this.c.height.z, g, g);
  }

  offBand(o: WorldObjectDef): number {
    const g = this.c.grid.onLand(o.x, o.y) ? (this.c.grid.outside?.height(o.x, o.y) ?? 0) : 0;
    const [y0, y1] = spanOf(o);
    return offBand(this.c.height.z, g + y0, g + y1);
  }

  // …and how far my hands are from it: across the floor to it, and that
  reach(o: WorldObjectDef): number {
    const across = reachOf(o, this.c.me);
    const off = this.offBand(o);
    return off ? Math.hypot(across, off) : across;
  }

  updatePrompt() {
    // (God mode's camera: nobody on foot to be told what's in front of them — its targets were ~17 ms at times)
    if (this.c.god?.on && !this.c.god.walking) {
      if (hud.get().prompt) hud.set({ prompt: null });
      return;
    }
    // (plan 159 F3a) a load in my hands at its stop: the hand-over wins everything
    const full = handsFull();
    const drop = full ? transportPrompt(this.c) : null;
    if (drop?.kind === "load:drop") {
      const cur = hud.get().prompt;
      if (cur?.objectId !== drop.objectId || cur.label !== drop.label) hud.set({ prompt: drop });
      return;
    }
    // (plan 149) the detective's: the kit at the reception, a client come up with a case, a clue, a witness, the rhyme
    const cs = casePrompt(this.c);
    if (cs) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== cs.objectId || cur.label !== cs.label) hud.set({ prompt: cs });
      return;
    }
    // (plan 146) an officer on duty: the locker's taser, cuffs, the lead, a car's back, booking — before a car's door
    const law = lawPrompt(this.c);
    if (law) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== law.objectId || cur.label !== law.label) hud.set({ prompt: law });
      return;
    }
    // (plan 147) someone held up near (their cash, a gun on them), the fence with hot cash on me
    const crime = crimePrompt(this.c);
    if (crime) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== crime.objectId || cur.label !== crime.label) hud.set({ prompt: crime });
      return;
    }
    // (plan 148) the builder's: the saw, a log into a vehicle's back or out, the tools, Hardware, a tool at its work
    const build = builderPrompt(this.c);
    if (build) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== build.objectId || cur.label !== build.label) hud.set({ prompt: build });
      return;
    }
    // (plan 145) my Transport run: picked up, into a vehicle's back or out, handed over — before a car's own door
    const load = transportPrompt(this.c);
    if (load) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== load.objectId || cur.label !== load.label) hud.set({ prompt: load });
      return;
    }
    if (this.c.cars?.prompt(hud)) return; // (a car: in by its door, or out — car/cars.ts)
    // (plan 103) by a skate park's rack, on foot: its nearest board to take
    const rack =
      this.c.level === 0 && !full && !this.c.skateRide?.riding()
        ? rackNear(this.c.me.x, this.c.me.y, this.c.height.z)
        : null;
    const rb = rack ? rackBoard(rack, this.c.me.x) : null;
    if (rack && rb) {
      const cur = hud.get().prompt;
      const id = `${rack.id}|${rb.variant}`;
      if (cur?.objectId !== id) hud.set({ prompt: { objectId: id, kind: "skate:rack", label: `Take the ${rb.name}` } });
      return;
    }
    // (plan 144) at an ATM (out on the land), or a job's desk: the phone's Bank, its Jobs
    const atm = atmNear(this.c.G, { level: this.c.level, x: this.c.me.x, y: this.c.me.y });
    const desk = atm ? null : jobPlaceNear(this.c.map, { level: this.c.level, x: this.c.me.x, y: this.c.me.y });
    if (atm || desk) {
      const cur = hud.get().prompt;
      const id = atm ? atm.key : `job:${desk}`;
      const pt = lang() === "pt";
      // (plan 150 phase 6: not hired there yet — the person at the desk asked for work, hired on the spot)
      const ask = !!desk && !hud.get().jobs?.some((j) => j.job === desk && j.hired);
      const jobsWord = ask ? (pt ? "Pedir emprego" : "Ask for work") : pt ? "Empregos" : "Jobs";
      if (cur?.objectId !== id || (desk && !cur.label.startsWith(jobsWord)))
        hud.set({
          prompt: atm
            ? {
                objectId: id,
                kind: "atm",
                // (plan 150 F4a: the teller's window — the same screen, a person behind it)
                label:
                  atm.kind === "teller" ? (pt ? "Caixa do banco" : "Bank teller") : pt ? "Caixa eletrônico" : "ATM",
              }
            : {
                objectId: id,
                kind: "job:desk",
                label: `${jobsWord} · ${JOBS[desk as JobId].name[pt ? 1 : 0]}`,
              },
        });
      return;
    }
    // (plan 130) by a free home lot's sign, out on the land: its card
    const sign = this.c.level === 0 ? this.lotSignNear() : null;
    if (sign) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== sign.key || cur.kind !== "lot:sign")
        hud.set({ prompt: { objectId: sign.key, kind: "lot:sign", label: `${sign.name} · ${tr("lotFree")}` } });
      return;
    }
    // (plan 123 F9a) by an umbrella stand on my floor: one to take — not with one on me already (the server's rule:
    // one each), and not over what I'm looking at (a door, someone: theirs first)
    const stand = full ? null : this.standNear();
    // (what's in front of me looked at again here too: the stand's prompt mustn't hold it as it was)
    const tg0 = this.c.walker?.targets;
    if (stand && tg0 && performance.now() - this.standFocusAt > 120) {
      this.standFocusAt = performance.now();
      tg0.update();
    }
    if (stand && !tg0?.focus) {
      const cur = hud.get().prompt;
      if (cur?.objectId !== stand.id || cur.kind !== "umbrella:stand")
        hud.set({ prompt: { objectId: stand.id, kind: "umbrella:stand", label: tr("takeUmbrella") } });
      return;
    }
    // what's in front of me (docs/plan/56-the-controls.md C: the walker's focus, a few times a
    // second); in first person, what the crosshair's on first
    const tg = this.c.walker?.targets;
    const now = performance.now();
    this.focusHost.room = this.c.room;
    this.focusHost.level = this.c.level;
    if (tg && now - this.focusAt > 120) {
      this.focusAt = now;
      tg.update();
      this.lockFrame(now);
      // (locked on: the prompt's the lock's, wherever it is)
      const f = this.lock ?? tg.focus;
      const items = (this.lock ? [this.lock] : tg.list).map((t) => ({
        key: t.key,
        kind: t.kind,
        label: t.kind === "toy" ? tr(`act_${t.act}` as Key) : t.label,
        act: t.act,
        objectId: t.objectId,
      }));
      const at = Math.max(
        0,
        items.findIndex((t) => t.key === f?.key),
      );
      const sig = `${items.map((t) => `${t.key}|${t.act}`).join(",")}@${at}`;
      if (sig !== this.focusSig) {
        this.focusSig = sig;
        hud.set({ targets: items.length ? { items, at } : null });
      }
    }
    const pad = this.c.walker?.controls.pad.live ?? false;
    if (pad !== hud.get().padLive) hud.set({ padLive: pad });
    const fo = tg?.focus;
    // (in an elevator's car its panel is the way to use it: no "X" for it)
    const near =
      this.aimedObject() ??
      (tg ? (fo?.objectId ? (this.c.model?.getObject(fo.objectId) ?? null) : null) : this.nearestInteractable());
    const o = near?.kind === "elevator" && hud.get().lift ? null : near;
    const cur = hud.get().prompt;
    // (plan 149) in the War Room with nothing before me: its wall — the Mind Place mirrored (F1.3c)
    const wall = !o && !tg?.focus ? caseWallPrompt(this.c) : null;
    if (wall) {
      if (cur?.objectId !== wall.objectId || cur.label !== wall.label) {
        this.c.tp?.setHighlight(this.c.footprintOf(undefined));
        hud.set({ prompt: wall });
      }
      return;
    }
    // (a seat, my desk: no use of their own, only their menu's)
    const kind = !o ? "" : hud.get().cable ? "plug" : (entry(o.kind).interact ?? "menu");
    if ((o?.id ?? null) === (cur?.objectId ?? null) && kind === (cur?.kind ?? "")) return;
    this.c.tp?.setHighlight(this.c.footprintOf(o?.id));
    hud.set({
      prompt: o ? { objectId: o.id, kind, label: kind === "plug" ? tr("cablePlug") : thingLabel(o) } : null,
    });
  }

  /** What the focus (input/targets.ts) asks of the world. */
  readonly focusHost: import("../input/targets").TargetHost = {
    room: null,
    level: 0,
    me: () => this.c.me,
    facing: () => this.c.walkYaw,
    camYaw: () => this.c.tp?.lookYaw ?? this.c.walkYaw,
    objects: () => this.c.model?.allObjects() ?? [],
    reach: (o) => this.reach(o),
    cable: () => !!hud.get().cable,
    inLift: () => !!hud.get().lift,
    menuFor: (t) => this.c.menu.menuFor(t),
    animals: (r) => this.c.animals?.near(this.c.me.x, this.c.me.y, r) ?? [],
    handsFull,
  };

  // (plan 123) the umbrella stand near me, looked for a few times a second, not every frame
  private standAt = 0;
  private standFocusAt = 0;
  private stand: WorldObjectDef | null = null;
  private standNear(): WorldObjectDef | null {
    const now = performance.now();
    if (now < this.standAt) return this.stand;
    this.standAt = now + 250;
    const lp = this.c.room?.state.players.get(this.c.room.sessionId);
    this.stand =
      // (one on me already — in a hand, the pockets, a quick slot —: the server's one each)
      lp && !wears(lp.worn, "umbrella") && lp.held !== "umbrella" && !this.c.walker?.carried("umbrella")
        ? (this.c.model
            ?.allObjects()
            .find(
              (o) =>
                o.kind === "umbrella_stand" &&
                objLevel(o, this.c.map) === this.c.level &&
                Math.hypot(thingMiddle(o)[0] - this.c.me.x, thingMiddle(o)[1] - this.c.me.y) <= 1.6,
            ) ?? null)
        : null;
    return this.stand;
  }

  /** (plan 130) A free home lot whose sign I stand by (2.5 m), or null. */
  lotSignNear(): HomeLotDef | null {
    const G = this.c.G;
    const st = this.c.structure;
    if (!G || !st) return null;
    for (const l of G.HOME_LOTS) {
      // (plan 148: the town's plots on Builders' Row aren't anyone's to claim — the builders' contract sites)
      if (l.town) continue;
      const s = lotSign(l);
      // (its board's middle, half a metre along it from the post)
      const [bx, bz] = [s.x + Math.cos(s.yaw) * 0.5, s.z + Math.sin(s.yaw) * 0.5];
      if (Math.hypot(bx - this.c.me.x, bz - this.c.me.y) < 2.5 && !lotGround(st, l.key)) return l;
    }
    return null;
  }

  /** Use, tapped: a car's door (a bus's too), else the focus's main action (docs/plan/56 C). */
  interact() {
    const p = hud.get().prompt;
    // (plan 103) a rack's board: into the left hand (if it's free), key 1 rides it
    if (p?.kind === "skate:rack") return this.c.send("skate:take", { variant: p.objectId.split("|")[1] });
    if (p?.kind === "umbrella:stand") return this.c.send("umbrella:take", {});
    if (p?.kind === "lot:sign") return hud.set({ panel: { kind: "lot", objectId: p.objectId } });
    if (p && transportAct(this.c, p.kind, p.objectId)) return;
    if (p && lawAct(this.c, p.kind, p.objectId)) return;
    if (p && crimeAct(this.c, p.kind, p.objectId)) return;
    if (p && builderAct(this.c, p.kind, p.objectId)) return;
    if (p && caseAct(this.c, p.kind, p.objectId)) return;
    // (plan 150 F2a) the cash machine's own screen
    if (p?.kind === "atm") return hud.set({ panel: { kind: "atm", objectId: p.objectId } });
    // (plan 159 F5a) the job's counter: its offer (not hired — plan 156's, Hire there hires), else my job's page and
    // its board — a modal, not the phone (which keeps its Jobs app for when I'm away)
    if (p?.kind === "job:desk") return hud.set({ panel: { kind: "job-desk", objectId: p.objectId.slice(4) } });
    if (p && this.c.cars?.act(p.kind, p.objectId)) return;
    const f = this.lock ?? this.c.walker?.targets?.focus;
    if (p && (!f || this.aimedObject())) return this.c.menu.activateObject(p.objectId, false);
    if (!f) return;
    // (locked on to it from over there: walked over to)
    if (f.kind === "object" && f.act === "use") return this.c.menu.activateObject(f.objectId ?? "", !!this.lock);
    // (plans 121, 123: a placed NPC talked to — walked up to first; else Vortex poked)
    if (f.kind === "npc")
      return f.key.startsWith("npc:place:") && f.menu
        ? this.c.menu.doAct("npc_talk", f.menu, f.label)
        : this.c.send("vortex:poke", {});
    if (f.kind === "toy") return this.c.pets.pickToy(f.key.slice(4));
    if (f.menu) this.c.menu.doAct(f.act, f.menu, f.label);
  }

  /** The next (1) or previous (-1) in the prompt's stack is the focus: [ ], the prompt's ‹ ›. */
  cycleFocus(by: 1 | -1) {
    this.c.walker?.targets?.cycle(by);
    this.focusAt = 0;
  }

  /** One in the prompt's stack, clicked, is the focus. */
  pickFocus(key: string) {
    this.c.walker?.targets?.pick(key);
    this.focusAt = 0;
  }

  /** Use, held: the focus's menu over it on screen, or mine with nothing in focus. */
  focusMenu() {
    const p = hud.get().prompt;
    // (my own car, parked at home: held, its "Repaint" — docs/plan/92-the-cars.md F13b)
    if (p && this.c.cars?.hold(p.kind, p.objectId)) return;
    // (plan 146: the lead's prompt held — the cuffs off)
    if (p && lawHold(this.c, p.kind, p.objectId)) return;
    // (plan 168 phase 4: a pick-up or a take-out held — with the trolley)
    if (p && transportHold(this.c, p.kind, p.objectId)) return;
    if (p?.kind.startsWith("car") || p?.kind.startsWith("ride")) return this.interact();
    const f = this.lock ?? this.c.walker?.targets?.focus;
    if (f && !f.menu) return this.interact();
    const target: ActTarget = f?.menu ?? { type: "self" };
    const at = f ?? this.c.me;
    const r = this.c.hostRect();
    const s = this.c.clientAt(at.x, at.y, f?.kind === "object" ? 0.51 : 1.2);
    const where = { x: r.left + s.x, y: r.top + s.y };
    this.c.walker?.clear();
    if (!this.c.menu.openMenu(target, where, true) && f?.kind === "object")
      this.c.menu.activateObject(f.objectId ?? "", false);
  }

  // ── the lock-on (docs/plan/56-the-controls.md E): F / the wheel's button / RB holds on to the
  // focus, or who the camera's looking at; the camera frames us both, I face it, Use acts on it;
  // ← → / a flick of the stick or the mouse goes to the next one that way; again, or out of
  // range for a moment, lets go
  lock: import("../input/targets").Target | null = null;

  lockLostAt = 0;

  lockSide = 0;

  toggleLock() {
    const tg = this.c.walker?.targets;
    if (!tg) return;
    this.lock = this.lock ? null : (tg.focus ?? tg.lockable(LOCK_RANGE)[0] ?? null);
    this.lockLostAt = 0;
    this.showLock();
  }

  showLock() {
    const l = this.lock;
    const cur = hud.get().lockOn;
    if ((cur?.label ?? null) !== (l?.label ?? null)) hud.set({ lockOn: l ? { label: l.label } : null });
    // (its feet: someone's own, else where my feet are)
    if (this.c.tp)
      this.c.tp.lockAt = l
        ? { x: l.x, y: l.y, z: l.z ?? this.c.height.z, id: l.kind === "person" ? l.key.slice(2) : undefined }
        : null;
    this.focusSig = "";
  }

  lockFrame(now: number) {
    const tg = this.c.walker?.targets;
    const l = this.lock;
    if (!tg || !l) return;
    const t = tg.find(l.key, LOCK_RANGE + 4);
    if (t) {
      this.lock = t;
      this.lockLostAt = 0;
    } else if (!this.lockLostAt) this.lockLostAt = now;
    else if (now - this.lockLostAt > LOCK_LOST_MS) this.lock = null;
    // the next one that way: ← → (the camera's keys), the right stick or the mouse flicked
    const keys = this.c.walker?.camKeys().x ?? 0;
    const stick = activePad()?.axes[2] ?? 0;
    const side = keys || (Math.abs(stick) > 0.7 ? Math.sign(stick) : 0);
    const flick = this.c.tp?.takeFlick() ?? 0;
    const go = flick || (side && side !== this.lockSide ? side : 0);
    this.lockSide = side;
    if (go && this.lock) this.lock = tg.next(this.lock, go, LOCK_RANGE) ?? this.lock;
    this.showLock();
  }

  // Use held down: a tap on its release, the menu past USE_HOLD (keys and a pad: docs/plan/56 C)
  use: { src: "key" | "pad"; at: number; done: boolean } | null = null;

  focusAt = 0;

  focusSig = "";

  holdFrame(now: number) {
    const u = this.use;
    if (!u) return;
    if (u.src === "pad" && !this.c.walker?.padHeld("use")) {
      this.use = null;
      if (!u.done) this.interact();
      return;
    }
    if (!u.done && now - u.at >= USE_HOLD) {
      u.done = true;
      this.focusMenu();
    }
  }
}

const LOCK_RANGE = 14;

const LOCK_LOST_MS = 1500;
/** Use held this long: the focus's menu, not its main action (ms; docs/plan/56-the-controls.md C) */

/** Use held this long: the focus's menu, not its main action (ms; docs/plan/56-the-controls.md C) */
const USE_HOLD = 350;
