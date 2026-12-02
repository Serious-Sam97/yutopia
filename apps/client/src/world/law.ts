import { type ServerMessages, spaceGroundOf } from "@yutopia/shared";
import { BOOK_REACH, CUFF_MS, CUFF_REACH, type LawSelf, REPORT_MS, SEAT_REACH, TASER } from "@yutopia/shared/law";
import { lang } from "@/lib/i18n";
import { mixer } from "./audio";
import type { WorldController } from "./controller";
import { lawKeys } from "./law-keys";
import {
  backSeat,
  crimeName,
  DOOR_BOOK,
  type LawBits,
  LOCKER_REACH,
  lawBits,
  leadSpot,
  STATION_AT,
  starsText,
  steerTo,
} from "./law-math";
import { playSample, sample } from "./sfx";
import { hud, lampBig, lampFeed } from "./store";

// (plan 146) The law on my side: the server's word into the HUD (my stars and circle, the board, a crime I saw, the
// radio's calls to police on duty, a taser's wires); what my walk must do (cuffed or hands up: slow; led: behind the
// officer; told into a car's back: to its door and in); the keys (H hands up, R report a crime I saw — or the taser's
// fresh cartridge; the left button, aiming with the taser, its pull); an officer's prompts (the locker's taser, cuff,
// lead, uncuff, the car's back, booking). The server decides everything (world-server features/law.ts): these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the law needs of the controller */
export type LawHost = Pick<WorldController, "room" | "me" | "level" | "walker" | "tp" | "cars" | "send">;
type Room = NonNullable<WorldController["room"]>;
type PlayerOf = NonNullable<ReturnType<Room["state"]["players"]["get"]>>;

const pt = () => lang() === "pt";
/** on police duty (Player.jobs: the jobs on duty, comma-joined) */
export const onPolice = (p: { jobs?: string } | undefined) => !!p?.jobs && p.jobs.split(",").includes("police");
/** the station's ground storey here (its index as laid) */
export const stationLevel = () => spaceGroundOf(STATION_AT.key)?.index ?? -999;
const mine = (room: Room | null | undefined) => (room ? room.state.players.get(room.sessionId) : undefined);

// ── the server's word ──
/** The law's messages: my own law, the board, a crime I saw, a call (on duty), a taser's darts. `c` for the view. */
export function lawMessages(room: Room, c: LawHost) {
  room.onMessage("law", (m: ServerMessages["law"]) => {
    const was = hud.get().law;
    hud.set({ law: m });
    news(was, m);
  });
  room.onMessage("law:board", (m: ServerMessages["law:board"]) => hud.set({ lawBoard: m }));
  room.onMessage("law:saw", (m: ServerMessages["law:saw"]) =>
    // (its time from now, here: the card's own clock)
    hud.set({ lawSaw: { ...m, until: Date.now() + REPORT_MS - 400 } }),
  );
  room.onMessage("law:call", (m: ServerMessages["law:call"]) => {
    const P = pt();
    const where = m.where === "by the police station" && P ? "perto da delegacia" : m.where;
    lampFeed(
      `${P ? "Central" : "Dispatch"}: ${crimeName(m.kind, P)} ${P ? "em" : "at"} ${where}, ${starsText(m.stars)} — ${m.name}`,
      "warn",
      undefined,
      7000,
    );
    radioBlip();
  });
  room.onMessage("law:dart", (m: ServerMessages["law:dart"]) => {
    c.tp?.arms().dart(m.ox, m.oy, m.oz, m.x, m.y, m.z, !!m.hit);
    const me = c.me;
    const at = m.hit ? m : { x: m.ox, y: m.oy };
    zap(Math.hypot(at.x - me.x, at.y - me.y));
  });
}

/** My own law changed: a line in the feed for it (wanted, lost them, cuffed, booked, released) */
function news(was: LawSelf | null, now: LawSelf) {
  const P = pt();
  const w = was ?? { stars: 0, cuffed: false, jail: 0, led: "" };
  if (!w.jail && now.jail) {
    lampBig(
      P ? "PRESO" : "BUSTED",
      P
        ? `${Math.round((now.jail - Date.now()) / 1000)} s na cela · suas coisas ficam com você`
        : `${Math.round((now.jail - Date.now()) / 1000)} s in the cell · your things are kept`,
    );
    return;
  }
  if (w.jail && !now.jail) return lampFeed(P ? "Solto. Fique longe de encrenca." : "Released. Stay out of trouble.");
  if (now.stars > w.stars) lampFeed(`${P ? "Procurado" : "Wanted"} ${starsText(now.stars)}`, "warn", undefined, 5200);
  else if (!now.stars && w.stars && !now.cuffed)
    lampFeed(P ? "Você despistou a polícia." : "You lost the police.", "gold");
  if (now.cuffed && !w.cuffed) lampFeed(P ? "Algemado." : "Cuffed.", "warn");
  else if (!now.cuffed && w.cuffed && !now.jail) lampFeed(P ? "Sem algemas." : "The cuffs are off.");
  if (now.led && !w.led) lampFeed(P ? "Sendo conduzido pelo policial." : "Being led by the officer.");
}

// ── sounds: the taser's crackle (Vortex's own *kkzzt*), the radio's blip ──
function zap(d: number) {
  const ctx = mixer.ctx;
  const k = Math.max(0, 1 - d / 45);
  if (!ctx || k <= 0) return;
  void sample(ctx, "vortex/vx-kkzzt").then((b) => {
    if (b) playSample(ctx, b, { gain: 0.55 * k, rate: 1.35, out: mixer.buses.effects });
  });
}
function radioBlip() {
  const ctx = mixer.ctx;
  if (!ctx) return;
  // (two short tones: the radio's squelch)
  const t = ctx.currentTime;
  for (const [i, f] of [1320, 990].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t + i * 0.09);
    g.gain.linearRampToValueAtTime(0.06, t + i * 0.09 + 0.01);
    g.gain.linearRampToValueAtTime(0.0001, t + i * 0.09 + 0.08);
    o.connect(g).connect(mixer.buses.effects);
    o.start(t + i * 0.09);
    o.stop(t + i * 0.09 + 0.1);
  }
}

// ── my walk (a few times a second): slow, led, into a car's back ──
const bits: LawBits = lawBits(0);
let host: LawHost | null = null;
let ledBy = "";
let intoCar = "";
let intoTry = 0;
let intoN = 0;
const spot = { x: 0, y: 0 };
const stick = { x: 0, y: 0, run: false };
/** led: behind the officer, where they are this frame */
const ledSteer = (b: { x: number; y: number }) => {
  const by = host?.room?.state.players.get(ledBy);
  if (!by) return null;
  return steerTo(b, leadSpot(b, by, spot), 0.25, stick);
};
/** told into a car's back: to its side, then in (lawTick asks for the seat) */
const intoSteer = (b: { x: number; y: number }) => {
  const at = carAt(host?.room, intoCar);
  if (!at) return null;
  return steerTo(b, at, 1.7, stick);
};
function carAt(room: Room | null | undefined, id: string): { x: number; y: number; seats: string } | null {
  const v = room?.state.vehicles.get(id);
  if (v) return { x: v.x, y: v.z, seats: String(v.seats ?? "") };
  const o = room?.state.objects.get(id);
  return o ? { x: o.x, y: o.y, seats: "" } : null;
}

export function lawTick(c: LawHost) {
  host = c;
  const room = c.room;
  const me = mine(room);
  const L = hud.get().law;
  lawBits(me?.law ?? 0, bits);
  lawKeys.slow = bits.cuffed || bits.hands;
  lawKeys.police = onPolice(me);
  const riding = !!me && (me.busy.startsWith("ride:") || me.busy.startsWith("drive:"));
  ledBy = L?.cuffed && L.led && !riding ? L.led : "";
  const into = L?.cuffed && L.into && !riding && !ledBy ? L.into : "";
  if (into !== intoCar) {
    intoCar = into;
    intoN = 0;
  }
  lawKeys.steer = ledBy ? ledSteer : intoCar ? intoSteer : null;
  // (at its door: in by a free back seat — asked again a few times: a seat taken, the car still rolling)
  if (intoCar && me && room) {
    const at = carAt(room, intoCar);
    const now = performance.now();
    if (at && Math.hypot(at.x - me.x, at.y - me.y) < 2.8 && now - intoTry > 1200 && intoN < 8) {
      intoTry = now;
      // (a parked one's seats aren't known here: the back's, then the other side's, then the front's)
      const seat = at.seats ? backSeat(at.seats) : [3, 2, 1][intoN % 3];
      intoN++;
      if (seat > 0) c.send("car:enter", { id: intoCar, seat });
    }
  }
  // (the card of a crime I saw, gone with its time; my cuffing done or given up)
  const saw = hud.get().lawSaw;
  if (saw && Date.now() > saw.until) hud.set({ lawSaw: null });
  const cf = hud.get().lawCuffing;
  if (cf) {
    const q = room?.state.players.get(cf.sid);
    if (!q || performance.now() > cf.until + 1500 || lawBits(q.law).cuffed) hud.set({ lawCuffing: null });
  }
}

// ── the keys ──
/** H: hands up, or down again — on foot. Wanted, or hands up already: always; otherwise only when the first aid isn't
 *  what H's for now (hurt, with one carried: the dark's). True if taken. */
export function lawHandsKey(c: Pick<LawHost, "room" | "walker" | "cars">): boolean {
  const me = mine(c.room);
  if (!me || me.downAt || c.cars?.inCar() || !c.walker?.stepping) return false;
  lawBits(me.law, bits);
  if (bits.cuffed || bits.jailed || bits.tased) return false;
  if (!bits.hands && !bits.stars && (me.hp ?? 100) < 100 && (c.walker?.carried("aid") ?? 0) > 0) return false;
  c.room?.send("law:hands", { up: !bits.hands });
  return true;
}

/** R: the taser's fresh cartridge (holding it), or a crime I saw reported (its card up, no gun out). True if taken. */
export function lawKey(c: Pick<LawHost, "room" | "send">, e: KeyboardEvent): boolean {
  if (e.code !== "KeyR" || e.repeat) return false;
  const me = mine(c.room);
  if (!me) return false;
  if (me.held === "taser") {
    const L = hud.get().law;
    if (L && L.darts >= TASER.darts) return true;
    c.send("law:reload", {});
    lampFeed(pt() ? "Trocando o cartucho…" : "A fresh cartridge…");
    return true;
  }
  const saw = hud.get().lawSaw;
  if (saw && Date.now() < saw.until && !me.gun) {
    c.send("law:report", { id: saw.id });
    hud.set({ lawSaw: null });
    return true;
  }
  return false;
}

// ── the taser: aimed (the right button), pulled (the left) — as arms:fire's muzzle and aim (dark/arms.ts fire) ──
const HAND = 1.35;
let pulledAt = 0;
export function lawMouse(c: LawHost, e: MouseEvent): boolean {
  if (e.button !== 0) return false;
  const me = mine(c.room);
  if (me?.held !== "taser") return false;
  const h = hud.get();
  if (h.build.on || h.panel.kind || h.menu) return false;
  const onScene = !!document.pointerLockElement || e.target instanceof HTMLCanvasElement;
  const tp = c.tp;
  const w = c.walker;
  if (!onScene || !tp || !w?.aiming) return false;
  const now = performance.now();
  if (now - pulledAt < TASER.every) return true;
  const L = h.law;
  if (L && L.darts <= 0) {
    lampFeed(pt() ? "Sem cartucho — R para trocar" : "No cartridge — R for a fresh one", "warn");
    return true;
  }
  pulledAt = now;
  const el = tp.camera.matrixWorld.elements;
  // (three: the camera looks down its −z; x, up, z → the floor's x, z up, y)
  const d = { x: -el[8], y: -el[10], z: -el[9] };
  const cam = tp.camera.position;
  const ray = { x: cam.x, y: cam.z, z: cam.y };
  // what the crosshair's on: someone along the look, a wall or the ground — else past the darts' reach
  let t = TASER.range + 6;
  const them = tp.pointerPart.personAlongLook();
  if (them !== null && them + 0.2 < t) t = them + 0.2;
  if (tp.aimOn) {
    const wall = cam.distanceTo(tp.aimHit);
    if (wall < 15.9 && wall < t) t = wall;
  }
  const aim = { x: ray.x + d.x * t, y: ray.y + d.y * t, z: ray.z + d.z * t };
  const at = w.where();
  const yaw0 = Math.atan2(d.y, d.x);
  const f = { x: Math.cos(yaw0), y: Math.sin(yaw0) };
  const o = { x: at.x + f.x * 0.45 - f.y * 0.22, y: at.y + f.y * 0.45 + f.x * 0.22, z: at.z + HAND };
  const yaw = Math.atan2(aim.y - o.y, aim.x - o.x);
  const pitch = Math.atan2(aim.z - o.z, Math.hypot(aim.x - o.x, aim.y - o.y));
  c.send("law:tase", { ox: o.x, oy: o.y, oz: o.z, yaw, pitch });
  return true;
}

// ── an officer's prompts (on duty, on foot) ──
const qb: LawBits = lawBits(0);
const leading = new Set<string>();
const near = (me: { x: number; y: number }, s: { x: number; z: number }, r: number) =>
  Math.hypot(me.x - s.x, me.y - s.z) <= r;
/** a vehicle by me for the back seat: a live one (its id), else a parked one (its object's) */
function carNear(c: LawHost): string | null {
  const room = c.room;
  if (!room || c.level !== 0) return null;
  let best: string | null = null;
  let bd = SEAT_REACH + 0.6;
  room.state.vehicles.forEach((v, id) => {
    const d = Math.hypot(v.x - c.me.x, v.z - c.me.y);
    if (d < bd) {
      bd = d;
      best = id;
    }
  });
  return best ?? c.cars?.loadBackNear(SEAT_REACH)?.id ?? null;
}

/** What E does for an officer here, if anything. */
export function lawPrompt(c: LawHost): Prompt | null {
  const room = c.room;
  const me = mine(room);
  if (!room || !me || !onPolice(me) || me.downAt || c.cars?.inCar()) return null;
  const P = pt();
  const ground = stationLevel();
  if (c.level === ground && me.held !== "taser" && near(c.me, STATION_AT.locker, LOCKER_REACH))
    return { objectId: "law:kit", kind: "law:kit", label: P ? "Pegar o taser" : "Take the taser" };
  // the nearest one wanted or cuffed, on my floor
  let q: PlayerOf | null = null;
  let qs = "";
  let qd = 6.5;
  room.state.players.forEach((p, sid) => {
    if (sid === room.sessionId || p.level !== me.level || p.bot) return;
    if (!(p.law & 0b10111)) return; // (stars or cuffed)
    const d = Math.hypot(p.x - me.x, p.y - me.y);
    if (d < qd) {
      qd = d;
      q = p;
      qs = sid;
    }
  });
  // (brought in a car's back, me on foot by the station's door: booked from there)
  if (!q && c.level === 0 && near(c.me, STATION_AT.door, DOOR_BOOK)) {
    room.state.players.forEach((p, sid) => {
      if (q || !p.busy.startsWith("ride:") || !lawBits(p.law).cuffed) return;
      if (Math.hypot(p.x - me.x, p.y - me.y) <= BOOK_REACH + 1.5) {
        q = p;
        qs = sid;
      }
    });
    if (q)
      return {
        objectId: `law:book|${qs}`,
        kind: "law:book",
        label: `${P ? "Fichar" : "Book"} ${(q as PlayerOf).name}`,
      };
  }
  if (!q) return null;
  const p = q as PlayerOf;
  lawBits(p.law, qb);
  const name = p.name;
  if (qb.cuffed) {
    if (p.busy.startsWith("ride:")) {
      return c.level === 0 && near(c.me, STATION_AT.door, DOOR_BOOK) && qd <= BOOK_REACH + 1.5
        ? { objectId: `law:book|${qs}`, kind: "law:book", label: `${P ? "Fichar" : "Book"} ${name}` }
        : null;
    }
    if (c.level === ground && near(c.me, STATION_AT.booking, BOOK_REACH) && qd <= BOOK_REACH)
      return { objectId: `law:book|${qs}`, kind: "law:book", label: `${P ? "Fichar" : "Book"} ${name}` };
    const car = carNear(c);
    if (car)
      return {
        objectId: `law:seat|${qs}|${car}`,
        kind: "law:seat",
        label: P ? `Pôr ${name} no banco de trás` : `Put ${name} in the back`,
      };
    if (qd <= 3) {
      const letGo = qb.led && leading.has(qs);
      return {
        objectId: `law:lead|${qs}`,
        kind: "law:lead",
        label: letGo
          ? P
            ? `Soltar ${name} · segure E: tirar as algemas`
            : `Let go of ${name} · hold E: uncuff`
          : P
            ? `Conduzir ${name} · segure E: tirar as algemas`
            : `Lead ${name} · hold E: uncuff`,
      };
    }
    return null;
  }
  if (qb.stars > 0 && qd <= CUFF_REACH && (p.downAt || qb.hands || qb.tased)) {
    const cf = hud.get().lawCuffing;
    if (cf?.sid === qs) return null;
    return { objectId: `law:cuff|${qs}`, kind: "law:cuff", label: `${P ? "Algemar" : "Cuff"} ${name}` };
  }
  return null;
}

/** E on a law prompt: true if it was one. */
export function lawAct(c: LawHost, kind: string, id: string): boolean {
  if (!kind.startsWith("law:")) return false;
  const [, sid = "", car = ""] = id.split("|");
  if (kind === "law:kit") c.send("law:kit", {});
  else if (kind === "law:cuff") {
    c.send("law:cuff", { sid });
    const q = c.room?.state.players.get(sid);
    const now = performance.now();
    hud.set({ lawCuffing: { sid, name: q?.name ?? "", at: now, until: now + CUFF_MS } });
  } else if (kind === "law:lead") {
    if (leading.has(sid)) leading.delete(sid);
    else leading.add(sid);
    c.send("law:lead", { sid });
  } else if (kind === "law:seat") {
    leading.delete(sid);
    c.send("law:seat", { sid, car });
  } else if (kind === "law:book") {
    leading.delete(sid);
    c.send("law:book", { sid });
  }
  return true;
}

/** E held on a law prompt: the cuffs off (the lead's); the rest as a tap (the cuffs' 2 s are the server's). True if
 *  taken. */
export function lawHold(c: LawHost, kind: string, id: string): boolean {
  if (!kind.startsWith("law:")) return false;
  if (kind !== "law:lead") return lawAct(c, kind, id);
  const sid = id.split("|")[1] ?? "";
  leading.delete(sid);
  c.send("law:uncuff", { sid });
  lampFeed(pt() ? "Algemas retiradas." : "Cuffs taken off.");
  return true;
}
