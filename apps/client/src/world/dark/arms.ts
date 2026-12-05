import { isLoadHeld, type ServerMessages } from "@yutopia/shared";
import {
  AK_RELOAD,
  ARM,
  ARMS,
  bloomCalm,
  bloomShot,
  type GunId,
  isAuto,
  isCharged,
  isScoped,
  pellets,
  type Ray,
  rayDir,
  rayMeets,
  spreadOf,
} from "@yutopia/shared/dark";
import { count, type Inventory, isUsable, isWeapon, QUICK_SLOT, STACKS, WEAPONS } from "@yutopia/shared/inventory";
import { sprayAt, sprayReset } from "@yutopia/shared/strike/spray";
import { builderQuick } from "../builder";
import type { WorldController } from "../controller";
import { caseQuick } from "../detective";
import type { Press } from "../input/controls";
import type { Walker } from "../input/walker";
import { lawKeys } from "../law-keys";
import { hud } from "../store";
import { strikeKeys } from "../strike/flag";
import type { Shades } from "./shades";
import { type DarkSound, type GunSound, SHOT_REACH } from "./voices";

// Guns and flares on my side (docs/plan/30-the-dark.md D6), anywhere — the snow,
// the office. 1–4 are the quick slots: a weapon there taken out (again: put it
// away), first aid or a battery used,
// a flare thrown; aiming (the right button, LT), the left button (RT)
// fires: through the crosshair, from the hand — the server decides what it met
// (features/arms.ts: the shadowed, one of us), the flash and the tracers show at
// once. R (the pad's X with nothing to use) reloads a round at a time; G (RB)
// throws a flare where you look (plan 87: the one lit in the left hand first); Y while aiming, the next weapon. 2–5
// are always the quick slots once the dark's loaded (1 the left hand — the dark's index; the emotes 6–9); R and G only
// when there's something to do with them. The cylinder or the shells and the flares, bottom right, as in
// 02-hud-night.

const AMBER = "#e9a33a";
// (plan 87: 1 is the left hand's, the quick slots 2–5)
const QUICK_KEYS = ["Digit2", "Digit3", "Digit4", "Digit5"];
const HAND = 1.35; // the gun's height in the hand, held out (shared beam.ts BEAM.held)
const EARLY_MS = 120; // a click this early is held till the gun's ready
// each gun's kick (docs/plan/32-the-arms.md; tuned in phase 5): on the look (rad, up and at most
// aside) and how much of it settles back by itself (the spread is shared: spreadOf, the server's)
// a round (or a shell, a magazine, a cell) gone in: its sound (plan 79 phase 9)
const LOAD_SOUND: Record<GunId, GunSound> = {
  revolver: "revolver-speedloader",
  shotgun: "shotgun-shell",
  ak47: "ak-mag-in",
  sniper: "sniper-round",
  daybreak: "daybreak-cell-in",
};
const FEEL = {
  revolver: { up: 0.032, side: 0.01, settle: 0.7 },
  shotgun: { up: 0.085, side: 0.022, settle: 0.55 },
  // (the AK, plan 79 phase 5: a small kick a round that mostly stays — held down, it climbs, and walks
  // aside a little, the same way each burst)
  ak47: { up: 0.016, side: 0.007, settle: 0.3 },
  // (the sniper, phase 6: a hard push up, most of it back as the bolt's worked)
  sniper: { up: 0.07, side: 0.012, settle: 0.75 },
  // (the Daybreak, phase 7: a heavy shove as the ball leaves)
  daybreak: { up: 0.05, side: 0.008, settle: 0.8 },
} as const;
// the scope (plan 79 phase 6): its sway on the look (rad, still and stood), and the breath held (Shift):
// steady for `hold` s, then worse till let go, getting back over `back` s
const SCOPE = { sway: 0.0035, hold: 3, steady: 0.12, spent: 2.2, back: 2 };
const WINDED = 32;
// the camera's share of a gun's kick, and how much of it settles back by itself at least (plan 79)
const CAM_KICK = { share: 0.65, settle: 0.8 }; // (shared move.ts MV_WINDED: a copy — this chunk doesn't carry move.ts)

/** (plan 168 phase 4) G held this long sets a load down; let go sooner, it's dropped. */
const PUT_HOLD_MS = 350;

export class Arms {
  private shotAt = 0;
  // a reload asked for, till the server's arm says it's on (the gate, the barrels open) — or
  // didn't take (nothing to load), a moment on: then the server's arm is the one that says
  private reloading = false;
  private reloadAt = 0;
  private rtt = 80; // ms, measured
  private pingAt = 0;
  private rtDown = false;
  private readonly hud = document.createElement("div");
  private readonly cross = document.createElement("div");
  private markUntil = 0;
  private markKind = "";
  private lastLoaded = new Map<string, number>(); // the gun's rounds as last seen (a reload's tick)
  // the gun's feel (docs/plan/32-the-arms.md)
  private bloom = 0; // rad: shots fired fast open the spread up; it settles
  private queued = false; // a click a moment early: fired when it's ready
  private kickAt = -9; // s (performance.now / 1000): the last shot
  private triggerDown = false; // the left button held (full auto: the AK fires while it is)
  private burst = 0; // rounds into this burst (its climb walks aside by it)
  private dryPulled = false; // a dry click this pull (held, it isn't clicked again)
  /** (plan 118) the spray: its round now (0 the first), when the last went (ms), with which gun */
  private sprayN = 0;
  private sprayAt = -1e9;
  private sprayGun = "";
  private ahead = 0; // shots sent that the server's count hasn't taken off yet (full auto outruns the line)
  // the scope (the sniper's, plan 79 phase 6): its power (the wheel: 4, 8), aimed since (s), the
  // breath held (Shift) and how long, spent after holding too long; out of it while the bolt's worked
  private scopePow = 4;
  private aimedAt = -1;
  private shiftDown = false;
  private breathT = 0;
  private spent = 0;
  private boltTill = 0;
  // the Daybreak's charge (plan 79 phase 7): pressed at (performance ms; 0 not charging)
  private chargeFrom = 0;
  // the Daybreak's balls flying (their sound follows them): from, to, how long, since (performance ms)
  private balls = new Map<string, { x0: number; y0: number; x: number; y: number; secs: number; t0: number }>();
  private readonly scopeEl = document.createElement("div");
  private aheadLoaded = -1;
  private dryAt = -9; // s: the last pull on an empty chamber (the trigger goes, the hammer falls on nothing)
  private turn = 0; // the cylinder, in chambers (eased to turnTo)
  private turnTo = 0;
  private cock = 0; // the hammer back (0..1)
  private cockTo = 0;
  private open = 0; // the gate out, the barrels dropped (0..1)
  private reloadK = 0; // tipped up to load (0..1)
  private was: { x: number; y: number; t: number } | null = null;
  private speed = 0; // tiles / s, smoothed
  private fx = { kick: 0, cock: 0, turn: 0, open: 0, loaded: 0, trigger: 0, reload: 0, charge: 0 };
  /** a quick slot's key pressed (0–3), and whether it did anything (the quick HUD shows it) */
  onQuick: ((n: number, ok: boolean) => void) | null = null;

  constructor(
    private readonly ctl: WorldController,
    private readonly walker: Walker,
    private readonly shades: Shades,
    private readonly inv: () => Inventory | null,
    root: HTMLElement,
    private readonly voices: DarkSound,
  ) {
    this.hud.className = "abs dk-arms";
    this.cross.className = "dk-cross";
    this.cross.innerHTML = "<i></i><i></i><i></i><i></i><b></b>";
    this.scopeEl.className = "dk-scope";
    this.scopeEl.innerHTML = "<i></i><i></i><i></i><i></i><b></b>";
    root.append(this.hud, this.cross, this.scopeEl);
    const up = (e: MouseEvent) => {
      if (e.button === 0) this.triggerUp();
    };
    // (the scope's power: the wheel, while looking down it — the camera's distance otherwise)
    const wheel = (e: WheelEvent) => {
      if (!this.ctl.tp?.scope) return;
      this.scopePow = e.deltaY < 0 ? 8 : 4;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    // (Shift: the breath held, down the scope — aiming, it's no sprint: shared move step)
    const shift = (e: KeyboardEvent) => {
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.shiftDown = e.type === "keydown";
      // (plan 168 phase 4: G let go before the hold — the load dropped)
      if (e.code === "KeyG" && e.type === "keyup" && this.putTimer) {
        clearTimeout(this.putTimer);
        this.putTimer = null;
        this.ctl.putDown(true);
      }
    };
    window.addEventListener("mouseup", up, true);
    window.addEventListener("blur", up as () => void);
    window.addEventListener("wheel", wheel, { capture: true, passive: false });
    window.addEventListener("keydown", shift, true);
    window.addEventListener("keyup", shift, true);
    this.offs.push(() => {
      window.removeEventListener("mouseup", up, true);
      window.removeEventListener("blur", up as () => void);
      window.removeEventListener("wheel", wheel, true);
      window.removeEventListener("keydown", shift, true);
      window.removeEventListener("keyup", shift, true);
    });
    const room = ctl.room;
    if (!room) return;
    const on = <K extends keyof ServerMessages>(type: K, fn: (m: ServerMessages[K]) => void) =>
      room.onMessage(type, fn);
    on("arms:pong", (m) => {
      this.rtt = this.rtt * 0.7 + Math.max(0, performance.now() - m.t) * 0.3;
    });
    // what my shot met: sparks, a wound; the crosshair says so
    on("arms:hit", (m) => {
      this.ctl.tp?.arms().hit(m.x, m.y, m.z, m.kind);
      // (in my ear: a tick, the head's brighter, one put down a thud; off a shield the spark says it)
      if (m.kind === "killed" || m.kind === "downed") this.voices.play("hit-kill");
      else if (m.kind !== "spark") this.voices.play(m.head ? "hit-head" : "hit-tick");
      // (the head: gold, a little longer; one put down: red, longest)
      const down = m.kind === "killed" || m.kind === "downed";
      this.markKind = m.head && !down && m.kind !== "spark" ? "head" : m.kind;
      this.markUntil = performance.now() + (down ? 500 : m.head ? 320 : 220);
    });
    // someone else's: their flash and tracers (the same pellets, from their seed)
    on("arms:shot", (m) => {
      const gun = m.gun as GunId;
      if (!ARMS[gun]) return;
      const tp = this.ctl.tp;
      if (!tp) return;
      const o = tp.guns.muzzleOf(m.sid) ?? { x: m.ox, y: m.oy, z: m.oz };
      const reach = isScoped(gun) ? ARMS[gun].range : 30;
      const rays = pellets(gun, m.yaw, m.pitch, m.seed, m.spread).map((d) => this.flight(o.x, o.y, o.z, d, reach));
      tp.arms().shot(o.x, o.y, o.z, rays, gun, m.oz - HAND);
      tp.guns.gunShot(m.sid);
      tp.heard(m.ox, m.oy, m.sid);
      // (far off: its far recording, dulling on to SHOT_REACH.far; near: as the place I'm in sounds)
      const me = this.walker.where();
      const far = Math.hypot(m.ox - me.x, m.oy - me.y) > SHOT_REACH.near;
      this.voices.gun(this.shotSound(gun, far), { x: m.ox, y: m.oy }, far ? SHOT_REACH.far : SHOT_REACH.near + 8);
    });
    // (plan 147) a townsperson who drew fires at whoever held them up: their revolver's flash and tracer, its sound —
    // the hit's own hurt comes as any (the server's); heights from their floor's (the server's are a body's)
    on("crime:npcshot", (m) => {
      const tp = this.ctl.tp;
      if (!tp) return;
      const me = this.walker.where();
      const base = me.z;
      const o = tp.guns.muzzleOf(`npc:${m.npc}`) ?? { x: m.ox, y: m.oy, z: base + m.oz };
      const tz = (m.sid === this.ctl.room?.sessionId ? me.z : base) + m.z;
      const dx = m.x - o.x;
      const dy = m.y - o.y;
      const dz = tz - o.z;
      const flat = Math.hypot(dx, dy);
      const len = Math.hypot(flat, dz);
      // (a miss flies on past)
      const ray = { yaw: Math.atan2(dy, dx), pitch: Math.atan2(dz, flat), len: m.hit ? len : len + 12, hit: null };
      tp.arms().shot(o.x, o.y, o.z, [ray], "revolver", o.z - HAND);
      if (m.hit) tp.arms().hit(m.x, m.y, tz, "hurt");
      tp.guns.gunShot(`npc:${m.npc}`);
      tp.heard(m.ox, m.oy);
      const far = Math.hypot(m.ox - me.x, m.oy - me.y) > SHOT_REACH.near;
      this.voices.gun(
        this.shotSound("revolver", far),
        { x: m.ox, y: m.oy },
        far ? SHOT_REACH.far : SHOT_REACH.near + 8,
      );
    });
    // the Daybreak's ball, anyone's (mine too: the server's word), and its burst — light, heard far
    on("arms:orb", (m) => {
      if (m.level !== this.ctl.level) return;
      this.ctl.tp?.arms().orb(m.id, m.x0, m.y0, m.z0, m.x, m.y, m.z, m.secs);
      this.balls.set(m.id, { x0: m.x0, y0: m.y0, x: m.x, y: m.y, secs: Math.max(0.05, m.secs), t0: performance.now() });
      if (m.sid !== this.ctl.room?.sessionId) {
        this.ctl.tp?.guns.gunShot(m.sid);
        this.voices.gun("daybreak-fire", { x: m.x0, y: m.y0 }, 60);
      }
    });
    on("arms:burst", (m) => {
      if (m.level !== this.ctl.level) return;
      this.ctl.tp?.arms().burst(m.id, m.x, m.y, m.z);
      this.ctl.tp?.heard(m.x, m.y);
      this.balls.delete(m.id);
      const me = this.walker.where();
      const far = Math.hypot(m.x - me.x, m.y - me.y) > SHOT_REACH.near;
      this.voices.gun(far ? "daybreak-burst-far" : "daybreak-burst", { x: m.x, y: m.y }, far ? SHOT_REACH.far : 40);
    });
    on("arms:throw", (m) => {
      this.ctl.tp?.arms().throwFlare(m.x0, m.y0, m.z0, m.x, m.y, m.z, m.secs);
      this.voices.play("flare-strike", { x: m.x0, y: m.y0 }, 30);
    });
  }

  /** the cylinder and flares (the dark puts it in its bottom-right column) */
  get hudEl(): HTMLElement {
    return this.hud;
  }

  private putTimer: ReturnType<typeof setTimeout> | null = null;
  // ── the keys (Dark's capturing keydown hands them here first) ─────────────
  /** Taken (true): the world doesn't get it. */
  key(e: KeyboardEvent): boolean {
    if (hud.get().build.on) return false;
    const inv = this.inv();
    const q = QUICK_KEYS.indexOf(e.code);
    // (on foot: riding, driving, at an arcade the keys are theirs; an action menu's numbers pick)
    // (plan 145 F7a) a load in my hands: no gun drawn, nothing swapped in — G sets it down
    const carrying = isLoadHeld(hud.get().held?.kind);
    // (plan 168 phase 4, F8a: held — set down, slow and safe; tapped — dropped, a knock)
    if (carrying && e.code === "KeyG" && !this.ctl.cars?.inCar()) {
      if (!e.repeat && !this.putTimer)
        this.putTimer = setTimeout(() => {
          this.putTimer = null;
          this.ctl.putDown();
        }, PUT_HOLD_MS);
      return true;
    }
    if (carrying && q >= 0) return true;
    // (plan 146) cuffed or hands up: nothing drawn (the server refuses it too)
    if (lawKeys.slow && q >= 0) return true;
    if (q >= 0 && this.walker.stepping && !hud.get().menu && !(strikeKeys.playing && hud.get().panel.kind)) {
      this.quick(q);
      return true;
    }
    if (e.code === "KeyR" && this.gun()) {
      this.reload();
      return true;
    }
    // (in a car G is its own — the police car's siren; no flare's thrown from a seat: plan 93 S2)
    // (plan 168 phase 5: empty hands at a truck's open back — shut)
    if (!carrying && e.code === "KeyG" && !e.repeat && this.ctl.backKey()) return true;
    if (e.code === "KeyG" && !this.ctl.cars?.inCar() && inv && (count(inv, "flare") > 0 || this.heldFlare())) {
      this.flare();
      return true;
    }
    return false;
  }
  /** The left button: fires while aiming with a gun out (else the world's click) — the AK while it's held. */
  click(e: MouseEvent): boolean {
    // (plan 115: in the Strike Park's match a gun fires from the hip too — CS's; its own hip spread, as it is)
    if (e.button !== 0 || (!this.walker.aiming && !this.hipOk()) || !this.gun()) return false;
    this.triggerDown = true;
    const g = this.gun();
    if (g && isCharged(g.id)) this.charge();
    else this.fire();
    return true;
  }
  /** The Daybreak pressed (plan 79 phase 7): charging — the ball goes once it's charged (frame), as long
   *  as it's aimed; empty, the click and a reload. */
  private charge() {
    const g = this.gun();
    if (!g || this.chargeFrom) return;
    const now = performance.now();
    if (now - this.shotAt < ARMS[g.id].rate * 1000 - 30) return;
    const arm = this.me()?.arm ?? ARM.idle;
    if (arm === ARM.draw || arm === ARM.open || arm === ARM.reload || arm === ARM.shut || arm === ARM.rack) return;
    if (g.loaded <= 0) {
      this.voices.gun("rifle-dry");
      this.dryAt = now / 1000;
      this.reload();
      return;
    }
    this.chargeFrom = now;
    this.ctl.room?.send("arms:charge", this.walker.aiming ? {} : { hip: true });
    this.voices.gun("daybreak-charge");
  }
  private triggerUp() {
    this.triggerDown = false;
    this.burst = 0;
    this.dryPulled = false;
  }
  private readonly offs: (() => void)[] = [];
  /** The pad: Y while aiming is the next weapon in the quick slots (not the camera); X with
   *  a gun out and nothing to use, a reload. */
  presses(p: Set<Press>, aiming: boolean): void {
    if (aiming && p.has("camera")) {
      p.delete("camera");
      const me = this.me();
      const guns = (this.inv()?.quick ?? []).flatMap((it, i) => (it && isWeapon(it.id) ? [i] : []));
      const now = guns.findIndex((i) => this.inv()?.quick[i]?.id === me?.gun);
      const next = guns[(now + 1) % guns.length];
      if (next !== undefined && guns.length > (now >= 0 ? 1 : 0)) this.draw(next);
    }
    // (a use the dark took — a search, a pick-up — is gone from them by now)
    if (p.has("use") && this.gun()) {
      p.delete("use");
      this.reload();
    }
  }

  private me() {
    const room = this.ctl.room;
    return room?.state.players.get(room.sessionId) as
      | { gun: string; x: number; y: number; arm?: number; mv?: number }
      | undefined;
  }
  private gun(): { id: GunId; loaded: number; slot: number } | null {
    const me = this.me();
    const inv = this.inv();
    if (!me?.gun || !inv) return null;
    const slot = inv.quick.findIndex((w) => w?.id === me.gun);
    const w = inv.quick[slot];
    return w && "loaded" in w ? { id: w.id as GunId, loaded: w.loaded, slot } : null;
  }

  /** (plan 115 phase 24) The Strike Park's keys: slot n's gun drawn — never put away (it's already out: nothing) —
   *  the one it replaces kept as the last (Q). */
  private lastSlot = -1;
  /** (the Strike Park's 1 and 2) the quick slot a weapon's in, or null */
  slotOf(id: string): number | null {
    const i = this.inv()?.quick.findIndex((q) => q?.id === id) ?? -1;
    return i >= 0 ? i : null;
  }
  drawSlot(n: number): boolean {
    const inv = this.inv();
    const it = inv?.quick[n];
    if (!it || !isWeapon(it.id) || !this.walker.stepping) return false;
    const cur = this.gun();
    if (cur && inv?.quick[n] && cur.id === it.id) return true;
    const was = cur ? (inv?.quick.findIndex((q) => q?.id === cur.id) ?? -1) : -1;
    if (was >= 0) this.lastSlot = was;
    this.draw(n);
    return true;
  }
  /** Q: the gun before this one. */
  drawLast(): boolean {
    return this.lastSlot >= 0 ? this.drawSlot(this.lastSlot) : false;
  }
  /** A quick slot (0–3, keys 2–5): a weapon taken out (again: away), first aid or a battery
   *  used, a flare thrown. False (and nothing sent): nothing there to do. */
  quick(n: number): boolean {
    const it = this.inv()?.quick[n];
    let ok = false;
    // (plan 148) a builder's tool: into my hands (again: away) — another slot puts one away first
    // (plan 149) the detective's kit the same: the magnifier, the fingerprint kit
    if (caseQuick(this.ctl, it?.id) || builderQuick(this.ctl, it?.id)) ok = true;
    else if (it && isWeapon(it.id)) {
      this.draw(n);
      ok = true;
    } else if (it && isUsable(it.id)) {
      this.ctl.room?.send("dark:use", { slot: QUICK_SLOT + n });
      ok = true;
    } else if (it?.id === "flare") ok = this.flare();
    this.onQuick?.(n, ok);
    return ok;
  }

  /** A quick slot (0–3) with a weapon in the hand; the one in it, or -1: put away. */
  draw(slot: number) {
    const inv = this.inv();
    const it = inv?.quick[slot];
    const w = it && isWeapon(it.id) ? it : null;
    const me = this.me();
    const putAway = !w || me?.gun === w.id;
    this.ctl.room?.send("arms:draw", { slot: putAway ? -1 : slot });
    this.reloading = false;
  }
  reload() {
    const g = this.gun();
    const inv = this.inv();
    if (!g || g.loaded >= WEAPONS[g.id].mag) return;
    // (none left to load: nothing to do — the spare count says so, in red)
    if (!inv || count(inv, WEAPONS[g.id].ammo) <= 0) return;
    this.reloading = true;
    this.reloadAt = performance.now();
    this.ctl.room?.send("arms:reload", {});
  }
  /** (plan 87 F3b) A flare lit in my left hand (a burning one the server keeps at my hand) */
  heldFlare(): boolean {
    const room = this.ctl.room;
    let held = false;
    room?.state.flares?.forEach((f: { held?: string }) => {
      if (f.held && f.held === room.sessionId) held = true;
    });
    return held;
  }
  /** A flare thrown where I look — the one lit in my left hand first (plan 87), else one from what I carry. */
  flare(): boolean {
    const inv = this.inv();
    if (!inv || (count(inv, "flare") <= 0 && !this.heldFlare())) return false;
    const tp = this.ctl.tp;
    // where I look (3D), else where I face
    const yaw = tp ? this.camYaw() : this.facing();
    const pitch = tp && this.walker.aiming ? this.camPitch() : 0;
    this.ctl.room?.send("arms:flare", { yaw, pitch });
    return true;
  }
  private facing(): number {
    const me = this.me() as { yaw?: number } | undefined;
    return (((me?.yaw ?? 0) & 255) / 256) * 2 * Math.PI;
  }
  private camDir() {
    const e = this.ctl.tp?.camera.matrixWorld.elements;
    if (!e) return { x: 1, y: 0, z: 0 };
    // (three: the camera looks down its −z; x, up, z → the floor's x, z up, y)
    return { x: -e[8], y: -e[10], z: -e[9] };
  }
  private camYaw() {
    const d = this.camDir();
    return Math.atan2(d.y, d.x);
  }
  private camPitch() {
    const d = this.camDir();
    return Math.asin(Math.max(-1, Math.min(1, d.z)));
  }

  /** How far along the camera's line the crosshair meets a wall or the ground (the view's aim, within
   *  its 16 tiles), or null: nothing that near. */
  private crossHit(): number | null {
    const tp = this.ctl.tp;
    if (!tp?.aimOn) return null;
    const t = tp.camera.position.distanceTo(tp.aimHit);
    return t < 15.9 ? t : null;
  }

  /** Aiming a gun: where on the screen (px from the middle) a shot from the muzzle would be stopped
   *  short of what the crosshair is on — a wall, the ground right by me — or null: it's clear. */
  private blockedAt(): { x: number; y: number } | null {
    const tp = this.ctl.tp;
    if (!tp?.aimOn) return null;
    const mz = tp.guns.muzzleOf(this.ctl.room?.sessionId ?? "");
    if (!mz) return null;
    const h = tp.aimHit;
    const to = { x: h.x - mz.x, y: h.z - mz.y, z: h.y - mz.z };
    const L = Math.hypot(to.x, to.y, to.z);
    if (L < 0.6) return null;
    const yaw = Math.atan2(to.y, to.x);
    const pitch = Math.atan2(to.z, Math.hypot(to.x, to.y));
    const stop = tp.pointerPart.rayStop(mz.x, mz.y, mz.z, yaw, pitch, L - 0.35);
    if (!stop) return null;
    const k = stop.t / L;
    const p = tp.project(mz.x + to.x * k, mz.y + to.y * k, mz.z + to.z * k);
    if (!p) return null;
    const c = tp.renderer.domElement;
    return { x: p.x - c.clientWidth / 2, y: p.y - c.clientHeight / 2 };
  }

  private fire() {
    const g = this.gun();
    const tp = this.ctl.tp;
    if (!g || !tp) return;
    const now = performance.now();
    const wait = ARMS[g.id].rate * 1000 - (now - this.shotAt);
    if (wait > 0) {
      // (a moment early: held, and fired the moment it's ready — no dead clicks between shots)
      if (wait < EARLY_MS) this.queued = true;
      return;
    }
    this.queued = false;
    // (not up yet: held till it is; the double-barrel open with a shell in: the click snaps it shut —
    // the server's — and the shot goes when it's shut)
    const arm = this.me()?.arm ?? ARM.idle;
    // (being drawn — or the double-barrel shutting, plan 81: the shot goes when it's shut)
    if (arm === ARM.draw || arm === ARM.shut || arm === ARM.rack) {
      this.queued = true;
      return;
    }
    if (arm === ARM.open && g.loaded > 0) {
      // (from the hip too: without it the server dropped it, and the gun stayed open there)
      this.ctl.room?.send("arms:fire", {
        ox: 0,
        oy: 0,
        oz: 0,
        yaw: 0,
        pitch: 0,
        lag: 0,
        seed: 0,
        ...(this.walker.aiming ? {} : { hip: true }),
      });
      this.reloading = false;
      this.queued = true;
      return;
    }
    // (the rounds left as I've fired them — the server's count comes a moment after)
    // (the Daybreak's charge: fire() only from frame, once it's charged)
    if (isCharged(g.id) && !this.chargeFrom) return;
    this.chargeFrom = 0;
    if (g.loaded - this.ahead <= 0) {
      // (held down, the dry click once a pull)
      if (this.dryPulled) return;
      this.dryPulled = this.triggerDown;
      this.voices.gun(g.id === "shotgun" ? "shotgun-dry" : g.id === "revolver" ? "revolver-dry" : "rifle-dry");
      this.dryAt = now / 1000;
      this.reload(); // (empty: a click, and the reload starts)
      return;
    }
    // (full auto keeps its beat: the next round's slot from this one's, not from the frame it fell in)
    const rateMs = ARMS[g.id].rate * 1000;
    this.shotAt = isAuto(g.id) && now - this.shotAt < rateMs * 1.5 ? this.shotAt + rateMs : now;
    this.ahead++;
    this.reloading = false;
    // through the crosshair: what it's on (one of them, else 30 tiles out)
    const cam = tp.camera.position;
    const d = this.camDir();
    const camRay: Ray = {
      x: cam.x,
      y: cam.z,
      z: cam.y,
      yaw: Math.atan2(d.y, d.x),
      pitch: Math.asin(Math.max(-1, Math.min(1, d.z))),
    };
    // (the sniper's reach: as far as it goes — the others', what's near)
    const reach = isScoped(g.id) ? ARMS[g.id].range : 30;
    let t = reach;
    let onBody = false;
    for (const s of this.shades.drawn()) {
      const m = rayMeets(camRay, s.x, s.y, s.z, Math.max(60, reach));
      if (m !== null && m < t) {
        t = m + 0.2;
        onBody = true;
      }
    }
    // (or one of us)
    const them = tp.pointerPart.personAlongLook();
    if (them !== null && them + 0.2 < t) {
      t = them + 0.2;
      onBody = true;
    }
    // (or a wall, the ground: the shot goes from the muzzle to what the crosshair is really on — over
    // the shoulder the muzzle isn't the camera, docs/plan/79-the-guns.md)
    const wall = this.crossHit();
    if (wall !== null && wall < t) {
      t = wall;
      onBody = false;
    }
    // (plan 95 F4a: or a car's skin, as it's drawn — the round from the hand goes to the very spot)
    const cars = this.ctl.cars;
    const mineCar = cars?.myCarId() ?? undefined;
    const onCar = cars?.shotAlong(camRay, rayDir(camRay.yaw, camRay.pitch), t, mineCar) ?? null;
    if (onCar && onCar.t < t) {
      t = onCar.t;
      onBody = false;
    }
    const aim = { x: camRay.x + d.x * t, y: camRay.y + d.y * t, z: camRay.z + d.z * t };
    // from the gun in the right hand (the body faces where the camera looks)
    const me = this.walker.where();
    const f = { x: Math.cos(camRay.yaw), y: Math.sin(camRay.yaw) };
    // (down a scope: from the eye along the look, exactly where the reticle is — plan 79 phase 6)
    const scoped = tp.scopeK > 0.85;
    const o = scoped
      ? { x: camRay.x, y: camRay.y, z: camRay.z }
      : { x: me.x + f.x * 0.45 - f.y * 0.22, y: me.y + f.y * 0.45 + f.x * 0.22, z: me.z + HAND };
    let yaw = scoped ? camRay.yaw : Math.atan2(aim.y - o.y, aim.x - o.x);
    let pitch = scoped ? camRay.pitch : Math.atan2(aim.z - o.z, Math.hypot(aim.x - o.x, aim.y - o.y));
    // (plan 118, F5a: in the Strike Park a spray follows its gun's pattern off the crosshair — learnt and pulled
    // against; a pause and the next starts from its first round, true)
    if (strikeKeys.playing) {
      const gap = (now - this.sprayAt) / 1000;
      this.sprayN = gap > sprayReset(ARMS[g.id].rate) || this.sprayGun !== g.id ? 0 : this.sprayN + 1;
      this.sprayAt = now;
      this.sprayGun = g.id;
      const [sy, sp] = sprayAt(g.id, this.sprayN);
      // (yaw grows turning right: the radar's arrow measured it, plan 118)
      yaw += sy;
      pitch += sp;
    }
    const seed = (Math.random() * 0xffffffff) >>> 0;
    // (the spread the server will shoot it with, as near as I can tell: its bloom, how I stand)
    const spread = this.spread(g.id);
    this.bloom = bloomShot(g.id, this.bloom);
    // (plan 95 F4a: each round's car as drawn here — where on it, what; the server checks it and takes it)
    const claims =
      cars && !isCharged(g.id)
        ? pellets(g.id, yaw, pitch, seed, spread).map((p) => {
            const c = cars.shotAlong(o, rayDir(p.yaw, p.pitch), ARMS[g.id].range, mineCar);
            return c === null ? null : c === 0 ? 0 : c.claim;
          })
        : [];
    if (strikeKeys.playing) strikeKeys.onShot?.({ gun: g.id, ox: o.x, oy: o.y, oz: o.z, yaw, pitch, seed, spread });
    // (plan 118, F7a: my screen's hit only if a round as the server will fly it — the spray's, the spread's, this
    // seed's — passes by the point the crosshair's on, not on the crosshair alone)
    if (onBody && strikeKeys.playing && strikeKeys.predictHit) {
      const ay = Math.atan2(aim.y - o.y, aim.x - o.x);
      const ap = Math.atan2(aim.z - o.z, Math.hypot(aim.x - o.x, aim.y - o.y));
      const far = Math.hypot(aim.x - o.x, aim.y - o.y, aim.z - o.z);
      const rounds = isCharged(g.id) ? [{ yaw, pitch }] : pellets(g.id, yaw, pitch, seed, spread);
      const near = rounds.some((p) => {
        const dy = Math.atan2(Math.sin(p.yaw - ay), Math.cos(p.yaw - ay)) * Math.cos(ap);
        return Math.hypot(dy, p.pitch - ap) * far < 0.12;
      });
      if (near) strikeKeys.predictHit(aim.x, aim.y, aim.z);
    }
    this.ctl.room?.send("arms:fire", {
      ox: o.x,
      oy: o.y,
      oz: o.z,
      yaw,
      pitch,
      lag: Math.round(this.rtt),
      seed,
      ...(scoped ? { scope: true } : {}),
      // (plan 116: from the hip — first person, the Strike Park's match; the server takes it with the hip's spread,
      // where before it dropped it — no round spent, no hit)
      ...(this.walker.aiming ? {} : { hip: true }),
      ...(claims.some((c) => c !== null) ? { cars: claims } : {}),
    });
    // (the bolt worked after it: out of the scope till it's home — RE5's S75)
    const gb = ARMS[g.id];
    if ("bolt" in gb) this.boltTill = now + (gb.boltAt + gb.bolt) * 1000 + 120;
    // the flash, the tracers: at once — each as far as a wall or the ground (or, the revolver's,
    // the one the crosshair's on)
    const toAim = Math.hypot(aim.x - o.x, aim.y - o.y, aim.z - o.z);
    const most = onBody && (g.id === "revolver" || scoped) ? toAim : reach;
    // (out of the muzzle as it's drawn, where there's one)
    const mz = tp.guns.muzzleOf(this.ctl.room?.sessionId ?? "") ?? o;
    // (the Daybreak's ball is the server's: it's drawn when its word comes — arms:orb)
    if (!isCharged(g.id))
      tp.arms().shot(
        mz.x,
        mz.y,
        mz.z,
        pellets(g.id, yaw, pitch, seed, spread).map((p) => this.flight(mz.x, mz.y, mz.z, p, most)),
        g.id,
        me.z,
      );
    tp.heard(mz.x, mz.y, this.ctl.room?.sessionId);
    // the kick, split (docs/plan/79-the-guns.md): a smaller one on my look, most of it settling back by
    // itself; the gun's own, bigger, in my hands (gunFx's kick, the body's aim2)
    const feel = FEEL[g.id];
    const look = CAM_KICK.share;
    // (full auto: it climbs — most of each round's kick stays — and walks aside the same way each burst)
    const auto = isAuto(g.id);
    const side = auto ? 0.7 * Math.sin(this.burst * 0.8 + 0.6) + 0.3 * (Math.random() * 2 - 1) : Math.random() * 2 - 1;
    tp.guns.kick(
      feel.up * look * (0.85 + Math.random() * 0.3),
      feel.side * look * side,
      auto ? feel.settle : Math.max(feel.settle, CAM_KICK.settle),
    );
    this.burst++;
    this.kickAt = now / 1000;
    if (g.id === "revolver") {
      this.cock = 0; // (the hammer falls; the thumb cocks it again, the cylinder turning a notch)
      this.turnTo += 1;
    }
    // (a sharp crack in the hands for the revolver; a long shove for the double-barrel; the AK's quick
    // jolts — and its brass out of the port, a case a round)
    if (g.id === "shotgun" || g.id === "sniper") this.walker.controls.pad.rumble(1, 0.8, 170);
    else if (auto) this.walker.controls.pad.rumble(0.4, 0.2, 45);
    else this.walker.controls.pad.rumble(0.55, 0.25, 70);
    if (g.id === "ak47") this.brass("case", 1);
    // (mine: the world's bed ducked a moment under it)
    this.voices.duck(auto ? 0.75 : 0.55);
    if (g.id === "daybreak") {
      this.voices.gun("daybreak-fire");
      return;
    }
    this.voices.gun(this.shotSound(g.id, false));
  }

  /** Reloading now: as the server has it, or just asked for (and not full). */
  private loadingNow(): boolean {
    const g = this.gun();
    const arm = this.me()?.arm ?? ARM.idle;
    return !!g && ((this.reloading && g.loaded < WEAPONS[g.id].mag) || arm === ARM.reload || arm === ARM.open);
  }

  /** A shot's sound: out on the land (the treeline, the woods' tail) or in a room — where I am —
   *  or far off. */
  private shotSound(gun: GunId, far: boolean): GunSound {
    const k = gun === "ak47" ? "ak" : gun === "daybreak" ? "revolver" : gun;
    return far ? `${k}-far` : this.walker.outside ? `${k}-near` : `${k}-in`;
  }

  /** A pellet's flight from (x, y, z) its way: as far as the gun reaches (and `most`), stopped by a
   *  wall or the ground (a puff there). */
  private flight(x: number, y: number, z: number, d: { yaw: number; pitch: number }, most: number) {
    const gunMost = Math.min(most, ARMS.sniper.range);
    const stop = this.ctl.tp?.pointerPart.rayStop(x, y, z, d.yaw, d.pitch, gunMost) ?? null;
    return { ...d, len: stop ? stop.t : gunMost, hit: stop?.what ?? null };
  }

  /** The spread as it is now (rad): shared spreadOf — the bloom, how I go and stand. */
  private spread(g: GunId): number {
    const mv = this.me()?.mv ?? 0;
    return spreadOf(g, this.bloom, {
      speed: this.speed,
      crouch: (mv & 8) !== 0,
      aim: this.walker.aiming,
      winded: (mv & WINDED) !== 0,
    });
  }

  /** What the gun in my hands is doing, eased each frame (the view poses my gun with it). */
  private gunFx(dt: number, now: number) {
    const g = this.gun();
    const tp = this.ctl.tp;
    if (!tp) return;
    if (!g) {
      tp.guns.myGun = null;
      return;
    }
    const ease = (v: number, to: number, rate: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
    const since = now / 1000 - this.kickAt;
    const kick =
      since < 0
        ? 0
        : since < 0.035
          ? since / 0.035
          : Math.exp(-(since - 0.035) * (g.id === "shotgun" ? 9 : g.id === "ak47" ? 18 : g.id === "sniper" ? 7 : 13));
    // the hammer: back while aiming (a moment after a shot: thumbed back again), down otherwise
    // (dry: the trigger pulled, the hammer down on nothing for a moment — plan 79)
    const dry = now / 1000 - this.dryAt < 0.14;
    const cockTo = this.walker.aiming && since > 0.12 && !dry ? 1 : 0;
    // (the revolver's hammer thumbed back: click-click — coming up to aim, and again after a shot)
    if (g.id === "revolver" && cockTo === 1 && this.cockTo === 0) this.voices.gun("revolver-cock");
    this.cockTo = cockTo;
    this.cock = ease(this.cock, cockTo, 18);
    // (the cylinder turns as the hammer comes back; a round loaded, a notch too)
    this.turn = ease(this.turn, this.turnTo, 14);
    // (reloading as the server has it — the gate open, the barrels broken open till they're shut —
    // or as I've just asked)
    const arm = this.me()?.arm ?? ARM.idle;
    if (
      this.reloading &&
      (arm === ARM.reload || arm === ARM.open || arm === ARM.shut || arm === ARM.rack || now - this.reloadAt > 600)
    )
      this.reloading = false;
    const loading = this.loadingNow();
    this.open = ease(this.open, loading ? 1 : 0, loading ? 10 : 14);
    this.reloadK = ease(this.reloadK, loading && !this.walker.aiming ? 1 : 0, 8);
    this.bloom = bloomCalm(g.id, this.bloom, dt);
    Object.assign(this.fx, {
      kick,
      cock: this.cock,
      turn: this.turn,
      open: this.open,
      loaded: g.loaded,
      trigger: since < 0.08 || dry ? 1 : 0,
      reload: this.reloadK,
      // (the Daybreak's glow and gauge: charging; just fired, still hot)
      charge: this.chargeFrom
        ? Math.min(1, (now - this.chargeFrom) / (ARMS.daybreak.charge * 1000))
        : Math.max(0, 1 - since * 2),
    });
    tp.guns.myGun = this.fx;
  }

  // ── every frame ──────────────────────────────────────────────────────────
  frame(): void {
    const ctl = this.ctl;
    const room = ctl.room;
    const now = performance.now();
    // how fast I go (the spread opens on the move)
    const at = this.walker.where();
    if (this.was) {
      const dt = Math.max(0.001, (now - this.was.t) / 1000);
      const v = Math.min(12, Math.hypot(at.x - this.was.x, at.y - this.was.y) / dt);
      this.speed += (v - this.speed) * Math.min(1, dt * 8);
    }
    const dt = this.was ? Math.min(0.1, (now - this.was.t) / 1000) : 0;
    this.was = { x: at.x, y: at.y, t: now };
    const armNow = this.me()?.arm ?? ARM.idle;
    // (the server's count catching up with the shots I've sent; a reload, another gun: none ahead)
    const g0 = this.gun();
    if (g0) {
      if (g0.loaded < this.aheadLoaded) this.ahead = Math.max(0, this.ahead - (this.aheadLoaded - g0.loaded));
      else if (g0.loaded > this.aheadLoaded) this.ahead = 0;
      this.aheadLoaded = g0.loaded;
      if (now - this.shotAt > 1000) this.ahead = 0;
    }
    // (the Daybreak charging: let the aim go and it stops; charged, the ball goes)
    if (this.chargeFrom) {
      const g = this.gun();
      // (plan 116: a charge from the hip holds too — cut here, the hip's Daybreak never fired)
      if (!g || !isCharged(g.id) || !(this.walker.aiming || this.hipOk())) {
        this.chargeFrom = 0;
        this.ctl.room?.send("arms:charge", { stop: true });
      } else if (now - this.chargeFrom >= ARMS.daybreak.charge * 1000) this.fire();
    }
    // (full auto: held, it fires at its rate; let go — or not aiming — the burst's over)
    const pulled = this.triggerDown || this.walker.controls.pad.rt > 0.6;
    const busy = armNow === ARM.draw || armNow === ARM.open || armNow === ARM.shut || armNow === ARM.rack;
    const canFire = this.walker.aiming || this.hipOk();
    if (g0 && isAuto(g0.id) && pulled && canFire && !busy) this.fire();
    else if (this.queued && canFire && g0 && !busy) this.fire();
    else if (!canFire) this.queued = false;
    if (!pulled && this.burst > 0) this.triggerUp();
    this.gunFx(dt, now);
    this.scopeFrame(dt, now, armNow);
    this.ballSound(now);
    this.armSounds();
    // a gun in my hand (3D): the right button aims anywhere, and the view's clicks don't pick
    const armed = !!ctl.tp && !!this.me()?.gun;
    this.walker.armed = armed;
    const held = this.gun();
    // (a gun out: its sounds made ready before its first shot — plan 79 phase 9)
    if (held) this.voices.warmGuns();
    if (ctl.tp) ctl.tp.aimSecs = held ? ARMS[held.id].aim : 0.2;
    // (the sniper's aim comes up near level — out to the distance, where its scope's for: plan 79 phase 6)
    if (ctl.tp) ctl.tp.aimRise = held && isScoped(held.id) ? 0.04 : 0.15;
    if (ctl.tp && ctl.tp.armed !== armed) {
      ctl.tp.armed = armed;
      // (guns are third person: a gun out in first person goes over the shoulder, and back —
      // docs/plan/79-the-guns.md F3a)
      ctl.tp.setMode(ctl.camWanted());
    }
    // (the right button focuses the torch only when it's on — L: it no longer switches it on for
    // the aim and off after, docs/plan/79-the-guns.md F8; the walker's focus needs it on)
    if (room && now - this.pingAt > 3000) {
      this.pingAt = now;
      room.send("arms:ping", { t: now });
    }
    // the pad: RT fires (an edge), RB throws a flare
    const pad = this.walker.controls.pad;
    const rt = pad.rt > 0.6;
    // (from the hip as the mouse does — first person, the Strike Park)
    if (rt && !this.rtDown && (this.walker.aiming || this.hipOk()) && this.gun()) this.fire();
    this.rtDown = rt;
    if (pad.pressed(5)) this.flare();
    // flares burning on my floor: to the 3D view
    const tp = ctl.tp;
    if (tp) {
      const flares: { x: number; y: number; z: number; t: number; held?: boolean }[] = [];
      room?.state.flares?.forEach(
        (f: { x: number; y: number; z: number; at: number; level?: number; held?: string }) => {
          if ((f.level ?? 0) !== ctl.level) return;
          // (plan 87 F3b: one held up — where its end burns in the drawn hand; not drawn here, where the server
          // has it)
          if (f.held) {
            const tip = tp.flareTipOf(f.held);
            flares.push({ ...(tip ?? { x: f.x, y: f.y, z: f.z }), t: f.at / 1000, held: true });
          } else flares.push({ x: f.x, y: f.y, z: f.z, t: f.at / 1000 });
        },
      );
      tp.flares = flares;
    }
    this.draws();
  }

  /** The nearest Daybreak ball in the air: its hum where it is (plan 79 phase 9); none, let go. */
  private ballSound(now: number) {
    let best: { x: number; y: number; d: number } | null = null;
    const me = this.walker.where();
    for (const [id, b] of this.balls) {
      const k = (now - b.t0) / 1000 / b.secs;
      if (k > 1.3) {
        this.balls.delete(id);
        continue;
      }
      const t = Math.min(1, k);
      const x = b.x0 + (b.x - b.x0) * t;
      const y = b.y0 + (b.y - b.y0) * t;
      const d = Math.hypot(x - me.x, y - me.y);
      if (!best || d < best.d) best = { x, y, d };
    }
    this.voices.ballAt(best);
  }

  /** Down the scope (the sniper's, plan 79 phase 6): aimed its `aim` s, not working the bolt, not
   *  reloading — the view goes to the eye (tp.scope); the sway on it, steadied by the breath held. */
  private scopeFrame(dt: number, now: number, arm: number) {
    const tp = this.ctl.tp;
    if (!tp) return;
    const g = this.gun();
    const aiming = this.walker.aiming && !!g && isScoped(g.id);
    if (!aiming) this.aimedAt = -1;
    else if (this.aimedAt < 0) this.aimedAt = now;
    const on =
      aiming &&
      !!g &&
      now - this.aimedAt > ARMS[g.id].aim * 1000 &&
      now > this.boltTill &&
      arm !== ARM.bolt &&
      arm !== ARM.draw &&
      !this.loadingNow();
    tp.scope = on ? this.scopePow : 0;
    // the breath: held (Shift, looking down it) steadies it, for a while; held too long, worse till let go
    const holding = on && this.shiftDown && this.spent <= 0.01;
    if (holding) this.breathT += dt;
    else this.breathT = 0;
    if (this.breathT > SCOPE.hold) {
      this.spent = 1;
      this.breathT = 0;
    }
    if (!this.shiftDown || !on) this.spent = Math.max(0, this.spent - dt / SCOPE.back);
    const mv = this.me()?.mv ?? 0;
    const k =
      (holding ? SCOPE.steady : 1 + this.spent * (SCOPE.spent - 1)) *
      (1 + Math.min(this.speed, 3) * 0.8) *
      ((mv & 8) !== 0 ? 0.55 : 1);
    const t = now / 1000;
    const a = SCOPE.sway * k;
    tp.scopeSway.x = a * (Math.sin(t * 0.9) + 0.5 * Math.sin(t * 2.3 + 1));
    tp.scopeSway.y = a * (0.8 * Math.sin(t * 1.3 + 0.5) + 0.3 * Math.sin(t * 3.1));
    // the glass: its ring and reticle, once the view's there
    this.scopeEl.classList.toggle("on", tp.scopeK > 0.8);
  }

  /** (plans 115–116) a gun fires from the hip too: in the Strike Park's match, and in first person anywhere (CS's) */
  private hipOk(): boolean {
    return strikeKeys.playing || this.ctl.tp?.mode === "first";
  }

  private draws() {
    const out = this.walker.outside;
    const inv = this.inv();
    const g = this.gun();
    // the crosshair, aiming (3D); a mark on it when a shot met one
    const tp = this.ctl.tp;
    // (plan 116: in first person with a gun, CS's — at the hip the crosshair, down the sights none (the sights are the
    // aim); the Strike Park's match draws its own)
    const first = tp?.mode === "first";
    const aiming = first
      ? !!g && !!tp && tp.scopeK < 0.5 && tp.handsAds < 0.5 && !strikeKeys.playing
      : this.walker.aiming && !!tp && tp.scopeK < 0.5;
    this.cross.style.display = aiming ? "block" : "none";
    if (aiming && tp) {
      const marked = performance.now() < this.markUntil;
      // where the shot will really go: something between the muzzle and what the crosshair is on
      // takes it — the reticle moves there and says so (docs/plan/79-the-guns.md)
      const block = g ? this.blockedAt() : null;
      this.cross.className = `dk-cross${marked ? ` hit ${this.markKind}` : ""}${g ? "" : " bare"}${block ? " blocked" : ""}`;
      this.cross.style.transform = block ? `translate(${Math.round(block.x)}px, ${Math.round(block.y)}px)` : "";
      // the ticks as far out as the spread: where a shot may go, on the screen
      const half = Math.tan((tp.camera.fov * Math.PI) / 360);
      const px = g ? (Math.tan(this.spread(g.id)) / half) * (window.innerHeight / 2) : 0;
      this.cross.style.setProperty("--gap", `${Math.round(4 + Math.min(80, px))}px`);
    }
    // the cylinder (or the shells), the spare rounds, the flares
    const flares = inv ? count(inv, "flare") : 0;
    // (out here, the flares too; indoors only with a gun out)
    const show = !!inv && (out ? !!g || flares > 0 : !!g);
    this.hud.style.display = show ? "flex" : "none";
    if (!show || !inv) return;
    if (this.reloading && (!g || g.loaded >= WEAPONS[g.id].mag)) this.reloading = false;
    const loading = this.loadingNow();
    // a round in: the double-barrel's shell pushed in; the revolver's speedloader, all at once (plan 79
    // F11a — its spent cases fell as it swung out: armSounds)
    if (g) {
      const was = this.lastLoaded.get(g.id);
      // (plan 82: the AK's new magazine heard as her hand clicks it home — armSounds)
      if (was !== undefined && g.loaded > was && g.id !== "ak47") this.voices.gun(LOAD_SOUND[g.id]);
      this.lastLoaded.set(g.id, g.loaded);
    }
    const key = `${g?.id}|${g?.loaded}|${flares}|${loading}|${[...inv.pockets, ...inv.quick].map((s) => (s ? `${s.id}${"n" in s ? s.n : ""}` : "")).join()}`;
    if (this.hud.dataset.key === key) return;
    this.hud.dataset.key = key;
    let gunHtml = "";
    if (g) {
      const mag = WEAPONS[g.id].mag;
      const ammo = WEAPONS[g.id].ammo;
      const spare = count(inv, ammo);
      if (g.id === "revolver") {
        const holes = Array.from({ length: mag }, (_, i) => {
          const a = -Math.PI / 2 + (i * 2 * Math.PI) / mag;
          const x = 40 + 24 * Math.cos(a) - 11;
          const y = 40 + 24 * Math.sin(a) - 11;
          const full = i < g.loaded;
          return `<i style="left:${x}px;top:${y}px;${full ? "background:radial-gradient(#8a6c22 30%,#d8b04e 34%,#b88f33 70%)" : "background:#0b0c0f;border:1.5px solid #555"}"></i>`;
        }).join("");
        gunHtml = `<div class="cyl${loading ? " re" : ""}">${holes}</div>`;
      } else if (g.id === "daybreak") {
        // (its three cells, glowing while they're full)
        gunHtml = `<div class="shells cells${loading ? " re" : ""}">${Array.from({ length: mag }, (_, i) => `<b class="${i < g.loaded ? "on" : ""}"></b>`).join("")}</div>`;
      } else if (g.id === "sniper") {
        // (its five: brass, in a row)
        gunHtml = `<div class="shells clip${loading ? " re" : ""}">${Array.from({ length: mag }, (_, i) => `<b class="${i < g.loaded ? "on" : ""}"></b>`).join("")}</div>`;
      } else if (g.id === "ak47") {
        // (the magazine: its rounds as a bar, the count on it)
        gunHtml = `<div class="mag${loading ? " re" : ""}"><i style="height:${Math.round((g.loaded / mag) * 100)}%"></i><span>${g.loaded}</span></div>`;
      } else {
        gunHtml = `<div class="shells${loading ? " re" : ""}">${Array.from({ length: mag }, (_, i) => `<b class="${i < g.loaded ? "on" : ""}"></b>`).join("")}</div>`;
      }
      gunHtml = `<div class="gun">${gunHtml}<div class="spare${spare > 0 ? "" : " out"}">+${spare}<small>${ammo === "r38" ? ".38" : ammo === "r762" ? "7.62" : ammo === "r308" ? ".308" : ammo === "cell" ? "cells" : "12"}</small></div></div>`;
    }
    const tubes = Array.from({ length: STACKS.flare }, (_, i) => `<b class="${i < flares ? "on" : ""}"></b>`).join("");
    this.hud.innerHTML = `<div class="fl"><div class="tubes">${tubes}</div><div class="n">${flares}</div></div>${gunHtml}`;
  }

  /** Spent brass out of my gun (where it's held), and its tinkle as it lands. */
  private brass(kind: "case" | "shell", n: number) {
    const tp = this.ctl.tp;
    if (!tp || n <= 0) return;
    const me = this.walker.where();
    const yaw = tp ? this.camYaw() : this.facing();
    tp.arms().eject(me.x + Math.cos(yaw) * 0.3, me.y + Math.sin(yaw) * 0.3, me.z + 1.2, yaw, kind, n, me.z);
    // (landing: brass tinkles, a shell's plastic tocks)
    const where = this.walker.outside ? "snow" : "floor";
    setTimeout(() => this.voices.gun(`${kind}-${where}`, { x: me.x, y: me.y }, 12), 420);
  }

  // What every hand near me is doing with its gun (Player.arm), heard where they are (mine, here): a
  // gun drawn or put away; the revolver's gate opened for a reload and shut after; the double-barrel
  // broken open (the break, its fired shells kicked out and landing) and snapped shut.
  private arms = new Map<string, { arm: number; gun: string }>();
  private armSounds() {
    const room = this.ctl.room;
    const tp = this.ctl.tp;
    if (!room) return;
    const mine = room.sessionId;
    // (who by the state map's key: the client's Player.sid isn't sent — it's "", everyone's alike; keyed by it,
    // two players near shared one entry, flipping between them each frame: a draw or a holster every frame)
    room.state.players.forEach(
      (p: { gun: string; arm?: number; x: number; y: number; z: number; level: number; yaw?: number }, sid: string) => {
        const arm = p.gun ? (p.arm ?? ARM.idle) : ARM.idle;
        const was = this.arms.get(sid) ?? { arm, gun: p.gun };
        this.arms.set(sid, { arm, gun: p.gun });
        if (p.level !== this.ctl.level) return;
        const me = sid === mine;
        const at = me ? undefined : { x: p.x, y: p.y };
        if (arm === ARM.draw && was.arm !== ARM.draw) this.voices.gun("draw", at, 15);
        else if (!p.gun && was.gun) this.voices.gun("holster", at, 15);
        if (arm === was.arm || !p.gun) return;
        const opened = arm === ARM.open || arm === ARM.reload;
        const wasOpen = was.arm === ARM.open || was.arm === ARM.reload;
        const g = me ? this.gun() : null;
        // (someone else's rounds going in aren't known: heard when the server's step would put them in)
        const loadIn = (gun: GunId) => {
          // (the revolver's speedloader goes in near the end of its step — plan 80's reload: 0.85 of it)
          const t = gun === "revolver" ? ARMS.revolver.open + ARMS.revolver.speed * 0.85 : ARMS[gun].open + 0.15;
          if (!me) setTimeout(() => this.voices.gun(LOAD_SOUND[gun], at, 15), t * 1000);
        };
        if (p.gun === "revolver") {
          // (plan 79 F11a: the cylinder swung out, the rod punched — its spent cases dumped, the live ones
          // to the pockets — the speedloader (as the rounds go in: draws), shut)
          if (opened && !wasOpen) {
            this.voices.gun("revolver-open", at, 15);
            // (plan 80: the rod struck muzzle up — RELOAD_ROD in tp/revolver-hold.ts — the cases out)
            setTimeout(() => this.voices.gun("revolver-eject", at, 15), 600);
            const spent = g ? WEAPONS.revolver.mag - g.loaded : 0;
            if (me) setTimeout(() => this.brass("case", spent), 640);
            loadIn("revolver");
          } else if (!opened && wasOpen) this.voices.gun("revolver-close", at, 15);
          return;
        }
        if (p.gun === "daybreak") {
          // (someone else charging — mine's its own, pressed; the cell out, the new one in, shut)
          if (arm === ARM.charge && !me) this.voices.gun("daybreak-charge", at, 30);
          else if (opened && !wasOpen) {
            this.voices.gun("daybreak-cell-out", at, 15);
            loadIn("daybreak");
          }
          return;
        }
        if (p.gun === "sniper") {
          // (the bolt up and back — its case out — and home; opened to load, a round at a time, shut)
          // (plan 83 phase 4: on the hand's moments — tp/sniper-hold.ts SN_BOLT: up and back from 0.13 s, the
          // case out as it's back, home and down by 0.7)
          if (arm === ARM.bolt) {
            setTimeout(() => this.voices.gun("sniper-bolt-open", at, 15), 140);
            setTimeout(() => this.voices.gun("sniper-bolt-close", at, 15), 560);
            if (me) setTimeout(() => this.brass("case", 1), 400);
          } else if (opened && !wasOpen) {
            this.voices.gun("sniper-bolt-open", at, 15);
            loadIn("sniper");
          } else if (!opened && wasOpen) this.voices.gun("sniper-bolt-close", at, 15);
          return;
        }
        if (p.gun === "ak47") {
          // (plan 82 phase 4: on its hands' moments, as everyone's screen plays it — tp/ak-hold.ts: the empty
          // rocked out, let fall and landing at her feet, the new one clicked home; racked, the handle pulled)
          if (opened && !wasOpen) {
            const still = () => this.arms.get(sid)?.arm === ARM.open;
            setTimeout(() => still() && this.voices.gun("ak-mag-out", at, 15), AK_RELOAD.out * 1000);
            // (its empty landing at her feet — tp/ak-hold.ts DROP: let fall at `drop`, down in ~0.4 s)
            setTimeout(
              () => still() && this.voices.gun(this.walker.outside ? "mag-snow" : "mag-floor", at, 12),
              (AK_RELOAD.drop + 0.4) * 1000,
            );
            setTimeout(() => still() && this.voices.gun("ak-mag-in", at, 15), AK_RELOAD.home * 1000);
          } else if (arm === ARM.rack) setTimeout(() => this.voices.gun("ak-rack", at, 15), AK_RELOAD.pull * 1000);
          return;
        }
        if (arm === ARM.open) {
          this.voices.gun("shotgun-break", at, 20);
          // (both out — plan 79 F12a: the fired ones kicked out to the ground, mine as many as are spent,
          // anyone's both; a live one back to the pocket — as the barrels come down, plan 81's 0.36 s in)
          const spent = g ? WEAPONS.shotgun.mag - g.loaded : 2;
          const EJECT = 360;
          setTimeout(() => this.voices.gun("shotgun-eject", at, 15), EJECT);
          if (me) setTimeout(() => this.brass("shell", spent), EJECT);
          else if (tp && spent > 0) {
            const yaw = (((p.yaw ?? 0) & 255) / 256) * 2 * Math.PI;
            setTimeout(
              () =>
                tp
                  .arms()
                  .eject(p.x + Math.cos(yaw) * 0.3, p.y + Math.sin(yaw) * 0.3, p.z + 1.2, yaw, "shell", spent, p.z),
              EJECT,
            );
            setTimeout(() => this.voices.gun(this.walker.outside ? "shell-snow" : "shell-floor", at, 12), EJECT + 360);
          }
          // (someone else's shells going in: one a step, while it's still open — plan 81 F4b; mine as the
          // server counts them)
          if (!me)
            for (const k of [1, 2])
              setTimeout(
                () => {
                  if (this.arms.get(sid)?.arm === ARM.open) this.voices.gun(LOAD_SOUND.shotgun, at, 15);
                },
                (ARMS.shotgun.open + ARMS.shotgun.reload * k) * 1000,
              );
          // (plan 81: shut — the stock lifted to the barrels a moment into it)
        } else if (was.arm === ARM.open) setTimeout(() => this.voices.gun("shotgun-close", at, 20), 180);
      },
    );
    for (const sid of this.arms.keys()) if (!room.state.players.has(sid)) this.arms.delete(sid);
  }

  dispose(): void {
    for (const off of this.offs) off();
    if (this.ctl.tp) this.ctl.tp.scope = 0;
    this.scopeEl.remove();
    this.hud.remove();
    this.cross.remove();
  }
}

/** The arms' look (added to the chunk's own sheet). */
export const ARMS_CSS = `
.dk-arms{right:24px;bottom:18px;gap:18px;align-items:flex-end;display:flex}
.dk-arms .gun{display:flex;flex-direction:column;align-items:center;gap:2px}
.dk-arms .cyl{position:relative;width:80px;height:80px;border-radius:50%;background:rgba(20,22,28,.75);border:2px solid rgba(220,224,230,.55)}
.dk-arms .cyl i{position:absolute;width:22px;height:22px;border-radius:50%}
.dk-arms .cyl.re{animation:dkspin .7s linear infinite;border-color:${AMBER}}
.dk-arms .shells.re b:not(.on){animation:dkpulse .6s ease-in-out infinite alternate}
@keyframes dkpulse{to{background:rgba(233,163,58,.45)}}
@keyframes dkspin{to{transform:rotate(60deg)}}
.dk-arms .shells{display:flex;gap:6px;padding:8px}
.dk-arms .shells.cells b{width:16px;height:30px;border-radius:5px}
.dk-arms .shells.cells b.on{background:radial-gradient(#fff6e2 0 30%,#f2c46a 60%,#7a5a22);box-shadow:0 0 8px rgba(255,220,150,.7)}
.dk-arms .shells.clip b{width:8px;height:36px;border-radius:4px 4px 2px 2px}
.dk-arms .shells.clip b.on{background:linear-gradient(#b8763e 0 22%,#d8b04e 22%)}
.dk-scope{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity 90ms;background:radial-gradient(circle at 50% 50%,transparent 0 41vmin,rgba(0,0,0,.55) 42vmin,#000 44vmin)}
.dk-scope.on{opacity:1}
.dk-scope::before,.dk-scope::after{content:"";position:absolute;background:#050505}
.dk-scope::before{left:calc(50% - 44vmin);width:88vmin;top:50%;height:1px;margin-top:-.5px}
.dk-scope::after{top:calc(50% - 44vmin);height:88vmin;left:50%;width:1px;margin-left:-.5px}
.dk-scope i{position:absolute;background:#050505}
.dk-scope i:nth-child(1),.dk-scope i:nth-child(2){top:50%;height:4px;margin-top:-2px;width:34vmin}
.dk-scope i:nth-child(3),.dk-scope i:nth-child(4){left:50%;width:4px;margin-left:-2px;height:34vmin}
.dk-scope i:nth-child(1){left:calc(50% - 44vmin)}
.dk-scope i:nth-child(2){right:calc(50% - 44vmin)}
.dk-scope i:nth-child(3){top:calc(50% - 44vmin)}
.dk-scope i:nth-child(4){bottom:calc(50% - 44vmin)}
.dk-scope b{position:absolute;left:50%;top:50%;width:3px;height:3px;margin:-1.5px;border-radius:50%;background:#c22}
.dk-arms .mag{position:relative;width:26px;height:64px;margin:8px 0;border-radius:4px 4px 8px 4px;background:rgba(20,22,28,.75);border:2px solid rgba(220,224,230,.55);overflow:hidden;transform:skewY(-8deg)}
.dk-arms .mag i{position:absolute;left:0;right:0;bottom:0;background:linear-gradient(#d8b04e,#9e7d34)}
.dk-arms .mag span{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%) skewY(8deg);text-align:center;font-weight:700;font-size:13px;text-shadow:0 1px 3px #000}
.dk-arms .mag.re{border-color:${AMBER}}
.dk-arms .mag.re i{animation:dkpulse .6s ease-in-out infinite alternate}
.dk-arms .shells b{width:14px;height:40px;border-radius:3px;background:rgba(255,255,255,.12)}
.dk-arms .shells b.on{background:linear-gradient(#b3302b 0 70%,#c9a24a 70%)}
.dk-arms .spare{font-weight:700;font-size:15px;text-align:center;text-shadow:0 1px 3px #000}
.dk-arms .spare.out{color:#ff6b5a}
.dk-arms .spare small{display:block;font-size:11px;color:rgba(233,236,239,.6);font-weight:500}
.dk-arms .fl{text-align:center}
.dk-arms .fl .tubes{display:flex;gap:5px;justify-content:center;height:46px;align-items:flex-end}
.dk-arms .fl .tubes b{width:9px;height:42px;border-radius:5px;background:rgba(255,255,255,.12)}
.dk-arms .fl .tubes b.on{background:linear-gradient(#f4e2c2 0 6px,#c8322a 6px)}
.dk-arms .fl .n{font-weight:700;font-size:14px;margin-top:4px;text-shadow:0 1px 3px #000}
.dk-cross{position:fixed;left:50%;top:50%;width:1px;height:1px;pointer-events:none;display:none;--gap:6px;--c:rgba(255,255,255,.85)}
.dk-cross i{position:absolute;background:var(--c);box-shadow:0 0 2px rgba(0,0,0,.7);transition:transform 60ms}
.dk-cross i:nth-child(1),.dk-cross i:nth-child(2){width:9px;height:2px;top:-1px}
.dk-cross i:nth-child(3),.dk-cross i:nth-child(4){width:2px;height:9px;left:-1px}
.dk-cross i:nth-child(1){right:var(--gap)}
.dk-cross i:nth-child(2){left:var(--gap)}
.dk-cross i:nth-child(3){bottom:var(--gap)}
.dk-cross i:nth-child(4){top:var(--gap)}
.dk-cross b{position:absolute;width:3px;height:3px;left:-1.5px;top:-1.5px;border-radius:50%;background:var(--c);box-shadow:0 0 2px rgba(0,0,0,.7)}
.dk-cross.bare i{width:4px;height:4px;border-radius:50%;left:-2px;top:-2px;right:auto;bottom:auto}
.dk-cross.bare b{display:none}
.dk-cross.blocked{--c:rgba(255,150,120,.95)}
.dk-cross.blocked i{opacity:.3}
.dk-cross.blocked b{width:10px;height:10px;left:-6px;top:-6px;background:none;border:2px solid var(--c)}
.dk-cross.hit{--c:#fff}
.dk-cross.hit i{transform:scale(1.3)}
.dk-cross.hit.spark{--c:#9ec5ff}
.dk-cross.hit.person{--c:#ffb02e}
.dk-cross.hit.head{--c:#ffd54a}
.dk-cross.hit.vortex{--c:#ff2d95}
.dk-cross.hit.head i{transform:scale(1.45)}
.dk-cross.hit.killed,.dk-cross.hit.downed{--c:#ff5a4a}
.dk-cross.hit.killed i,.dk-cross.hit.downed i{transform:scale(1.6)}
`;
