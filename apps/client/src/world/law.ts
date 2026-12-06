import { type ServerMessages, spaceGroundOf } from "@yutopia/shared";
import { fmtMoney } from "@yutopia/shared/jobs";
import {
  ARREST,
  BOOK_REACH,
  CUFF_MS,
  CUFF_REACH,
  callLine,
  DRAG_MS,
  DRAG_REACH,
  dispatchLine,
  FOUND,
  type Found,
  LAW,
  type LawSelf,
  PATROL,
  REPORT_MS,
  SEAT_REACH,
  STOP,
  type StopEnd,
  stopEnds,
  suspectName,
  TASER,
  WHEEL_STOPPED,
} from "@yutopia/shared/law";
import { byteToYaw } from "@yutopia/shared/move";
import { lang } from "@/lib/i18n";
import { mixer } from "./audio";
import type { WorldController } from "./controller";
import { lawKeys } from "./law-keys";
import {
  backSeat,
  behind,
  CELL_GATE,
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
export type LawHost = Pick<WorldController, "room" | "me" | "level" | "walker" | "tp" | "cars" | "send" | "myUid">;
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
/** a line's pick from a call's id and state: the same one for everyone (0…1) */
const seedOf = (s: string) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return (h % 997) / 997;
};
export function lawMessages(room: Room, c: LawHost) {
  room.onMessage("law", (m: ServerMessages["law"]) => {
    const was = hud.get().law;
    // (plan 152: the server's clocks as time left — mine from now, never compared with its own)
    const now = Date.now();
    const L = { ...m, jail: m.jail ? now + m.jailLeft : 0, fired: m.fired ? now + m.firedLeft : 0 };
    hud.set({ law: L, lawAt: performance.now() });
    news(was, L);
  });
  room.onMessage("law:board", (m0: ServerMessages["law:board"]) => {
    // (plan 170 phase 12: an unknown suspect's name comes in both languages — mine kept)
    const m = {
      ...m0,
      wanted: m0.wanted.map((q) => ({ ...q, name: suspectName(q.name, pt()) })),
      calls: m0.calls.map((q) => ({ ...q, name: suspectName(q.name, pt()) })),
    };
    // (plan 169 phase 16: an officer told as someone's lost to sight, and as they're seen again)
    const meP = mine(room);
    if (meP && onPolice(meP)) {
      const P = pt();
      for (const q of m.wanted) {
        const was = seenWas.get(q.uid);
        if (was === true && !q.seen && !q.cuffed)
          lampFeed(
            P
              ? `Contato visual perdido: ${q.name}. Última posição no mapa (${q.r} m).`
              : `Lost visual on ${q.name}. Last seen marked on the map (${q.r} m).`,
            "warn",
          );
        else if (was === false && q.seen) lampFeed(P ? `${q.name} à vista.` : `Visual on ${q.name}.`);
        seenWas.set(q.uid, q.seen);
      }
      for (const uid of [...seenWas.keys()]) if (!m.wanted.some((q) => q.uid === uid)) seenWas.delete(uid);
    } else seenWas.clear();
    hud.set({ lawBoard: m });
    // (plan 169 phase 8: the spike strips laid, drawn — their own chunk, once there's one)
    if (m.strips?.length || stripsShown) {
      // (phase 14: one more than there was — thrown open, heard by how near)
      if ((m.strips?.length ?? 0) > stripsN) {
        const me = mine(c.room);
        const st = m.strips?.at(-1);
        if (me && st) stripThrown(Math.max(0, 1 - Math.hypot(me.x - st.x, me.y - st.y) / 40));
      }
      stripsN = m.strips?.length ?? 0;
      stripsShown = true;
      void import("./tp/law3d").then((t) => t.lawStrips(c, m.strips ?? []));
    }
  });
  room.onMessage("law:saw", (m: ServerMessages["law:saw"]) =>
    // (its time from now, here: the card's own clock)
    hud.set({ lawSaw: { ...m, until: Date.now() + REPORT_MS - 400 } }),
  );
  room.onMessage("law:call", (m0: ServerMessages["law:call"]) => {
    const P = pt();
    const m = { ...m0, name: suspectName(m0.name, P) };
    // (plan 152 F6a: the dispatcher's line, in my language — the radio's squelch before it)
    // (plan 169 phase 3: by where the call stands — out, a unit en route, on scene, its end; the one I took kept
    // as my card, its place my waypoint till it closes)
    const st = m.state ?? "open";
    const mine = !!m.takers?.some((t) => t.uid === c.myUid());
    const had = hud.get().lawCall;
    const unit = mine ? (P ? "Eu" : "Me") : (m.takers?.[0]?.name ?? "");
    const [en, ptLine] =
      st === "open" && !had?.takers?.length
        ? dispatchLine(m.kind, m.where, m.stars, m.name)
        : callLine(m, m.takers?.[m.takers.length - 1]?.name ?? unit, seedOf(m.id + st));
    const closedMine = st === "closed" && had?.id === m.id;
    lampFeed(
      `${P ? "Central" : "Dispatch"}: ${P ? ptLine : en}${closedMine && m.pay ? ` · +§${m.pay}` : ""}`,
      st === "open" ? "warn" : "info",
      undefined,
      st === "open" ? 8000 : 5000,
    );
    radioBlip(st === "open" ? 1 : 0.6);
    if (mine && st !== "closed") {
      const name = crimeName(m.kind, P);
      hud.set((h) => ({ lawCall: m, lamp: { ...h.lamp, waypoint: { x: m.x, y: m.y, name } } }));
    } else if (had?.id === m.id) {
      hud.set((h) => ({
        lawCall: null,
        lamp: {
          ...h.lamp,
          waypoint: h.lamp.waypoint?.x === m.x && h.lamp.waypoint?.y === m.y ? null : h.lamp.waypoint,
        },
      }));
    }
  });
  // (plan 169 phase 5) "Stop! Police!" heard; a window to struggle in / hold through; what a search turned up
  room.onMessage("law:shout", (m: ServerMessages["law:shout"]) => {
    const P = pt();
    if (m.me) lampBig(P ? "PARADO! POLÍCIA!" : "STOP! POLICE!", P ? "H: mãos ao alto" : "H: hands up");
    else lampFeed(`${m.name}: ${P ? "Parado! Polícia!" : "Stop! Police!"}`, "warn", undefined, 3000);
    radioBlip(0.8);
  });
  room.onMessage("law:window", (m: ServerMessages["law:window"]) => {
    hud.set({ lawWindow: { what: m.what, until: performance.now() + m.ms, sid: m.sid, officer: m.officer } });
    ratchet(0.8);
  });
  // (plan 169 phase 12) the patrol car: the plate ahead read by the terminal; the PA heard; my spotlight
  room.onMessage("law:plate", (m: ServerMessages["law:plate"]) => {
    if (!m) return;
    const P = pt();
    lampFeed(
      `${P ? "Placa" : "Plate"} ${m.plate} · ${m.model} · ${m.hot ? (P ? "ROUBADO" : "STOLEN") : P ? "nada consta" : "clean"}`,
      m.hot ? "warn" : "info",
    );
  });
  room.onMessage("law:pa", (m: ServerMessages["law:pa"]) => {
    const me = mine(room);
    if (!me || me.level !== 0 || Math.hypot(me.x - m.x, me.y - m.y) > PATROL.pa) return;
    const l = PATROL.lines[m.line === 1 ? 1 : 0];
    lampFeed(`${pt() ? "Megafone" : "PA"}: “${l[pt() ? 1 : 0]}”`, m.sid === room.sessionId ? "info" : "warn");
  });
  room.onMessage("law:spot", (m: ServerMessages["law:spot"]) => {
    patrol.spot = m.on;
    lampFeed(m.on ? (pt() ? "Holofote ligado." : "Spotlight on.") : pt() ? "Holofote desligado." : "Spotlight off.");
  });
  // (plan 169 phase 16) the arrest's card: what stuck, the cell's time, clean or not, the pay and its sharing
  room.onMessage("law:arrest", (m: ServerMessages["law:arrest"]) => {
    const P = pt();
    const sec = Math.round(m.time / 1000);
    const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
    lampBig(P ? "FICHADO" : "BOOKED", `${m.name} · ${"★".repeat(m.stars)} · ${P ? "cela" : "cell"} ${time}`);
    lampFeed(m.charges.map((k) => crimeName(k, P)).join(", "));
    lampFeed(
      m.again
        ? P
          ? "Fichado por você há menos de uma hora: sem pagamento."
          : "Booked by you within the hour: no pay."
        : `${m.clean ? (P ? "Prisão limpa +25% · " : "Clean arrest +25% · ") : ""}${fmtMoney(m.pay)}${
            m.shared ? (P ? ` (sua parte: dividido com ${m.shared})` : ` (your share: split with ${m.shared})`) : ""
          }`,
      m.again ? "warn" : "info",
    );
  });
  room.onMessage("law:sheet", (m: ServerMessages["law:sheet"]) =>
    hud.set({ lawSheet: m, panel: { kind: "law-sheet", objectId: m.sid } }),
  );
  room.onMessage("law:found", (m: ServerMessages["law:found"]) => {
    const P = pt();
    const list = m.found.map((f) => FOUND[f as Found]?.[P ? 1 : 0] ?? f).join(", ");
    lampFeed(
      list
        ? `${m.name}: ${P ? "encontrado" : "found"} ${list}`
        : `${m.name}: ${P ? "nada encontrado" : "nothing on them"}`,
      list ? "warn" : "info",
      undefined,
      6000,
    );
  });
  // (plan 169 phase 7) the traffic stop: mine as it stands (an officer's); "PULL OVER" (a driver's)
  room.onMessage("law:stopped", (m: ServerMessages["law:stopped"]) => {
    const was = hud.get().lawStop;
    hud.set({ lawStop: m });
    // (phase 14: the stop's over with a ticket written — torn off the pad)
    if (!m && was?.state === "checked") padTorn();
    if (m && m.state === "stopped" && was?.state !== "stopped")
      lampFeed(pt() ? `${m.name} encostou: vá até a janela.` : `${m.name} has pulled over: walk up to the window.`);
  });
  room.onMessage("law:pit", (m: ServerMessages["law:pit"]) => {
    lawKeys.pitUntil = performance.now() + m.ms;
    lawKeys.pitSide = m.side;
    lampFeed(pt() ? "Tocaram na sua traseira: o carro rodou!" : "They've tapped your rear: spinning out!", "warn");
  });
  room.onMessage("law:pull", () => {
    const P = pt();
    lampBig(P ? "ENCOSTE" : "PULL OVER", P ? "Polícia atrás de você" : "Police behind you");
    radioBlip(0.8);
  });
  // (plan 152) a police car's radio near me: the dispatcher, faintly
  room.onMessage("law:radio", (m: ServerMessages["law:radio"]) => {
    lampFeed(`${pt() ? "Rádio" : "Radio"}: ${pt() ? m.pt : m.en}`, "info", undefined, 6000);
    radioBlip(0.5);
  });
  // (plan 152) booked: the mugshot's flash, the cell door's clang; an NPC officer's walk in faded out
  room.onMessage("law:mug", () => {
    screenCover("#fff", 90, 420);
    shutter();
    setTimeout(clang, 700);
  });
  room.onMessage("law:fade", (m: ServerMessages["law:fade"]) => screenCover("#000", m.ms * 0.5, m.ms));
  room.onMessage("law:dart", (m: ServerMessages["law:dart"]) => {
    c.tp?.arms().dart(m.ox, m.oy, m.oz, m.x, m.y, m.z, m.hit);
    const me = c.me;
    const at = m.hit ? m : { x: m.ox, y: m.oy };
    pop(Math.hypot(m.ox - me.x, m.oy - me.y));
    if (m.hit) zap(Math.hypot(at.x - me.x, at.y - me.y), TASER.drop);
  });
}

/** My own law changed: a line in the feed for it (wanted, lost them, cuffed, booked, released) */
function news(was: LawSelf | null, now: LawSelf) {
  const P = pt();
  const w = was ?? { stars: 0, cuffed: false, jail: 0, led: "" };
  if (!w.jail && now.jail) {
    // (plan 152: what for, and by whom)
    const b = now.booked;
    const what = (b?.charges ?? []).map((k) => crimeName(k, P)).join(", ");
    const secs = Math.round((now.jail - Date.now()) / 1000);
    lampBig(
      P ? "PRESO" : "BUSTED",
      P
        ? `${what ? `${what} · ` : ""}${b ? `fichado por ${b.by} · ` : ""}${secs} s na cela · suas coisas ficam com você`
        : `${what ? `${what} · ` : ""}${b ? `booked by ${b.by} · ` : ""}${secs} s in the cell · your things are kept`,
      7000,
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

// ── sounds (plan 152 phase 8; no new recordings: Vortex's *kkzzt* for the crackle, the rest made here) ──
/** a short burst of filtered noise — the taser's pop, a squelch's hiss, a ratchet's tooth, a latch */
function noise(
  ctx: AudioContext,
  at: number,
  len: number,
  gain: number,
  f: number,
  q = 1,
  type: BiquadFilterType = "bandpass",
) {
  const n = Math.max(1, Math.floor(ctx.sampleRate * len));
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const bq = ctx.createBiquadFilter();
  bq.type = type;
  bq.frequency.value = f;
  bq.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(bq).connect(g).connect(mixer.buses.effects);
  src.start(at);
}
/** the taser fired: the cartridge's pop (where it's pulled) */
function pop(d: number) {
  const ctx = mixer.ctx;
  const k = Math.max(0, 1 - d / 40);
  if (!ctx || k <= 0) return;
  noise(ctx, ctx.currentTime, 0.06, 0.5 * k, 2400, 0.7);
  noise(ctx, ctx.currentTime, 0.12, 0.25 * k, 500, 0.8, "lowpass");
}
/** the darts in: the crackle (Vortex's own *kkzzt*), again and again for as long as the cycle runs (`ms`) */
function zap(d: number, ms = 0) {
  const ctx = mixer.ctx;
  const k = Math.max(0, 1 - d / 45);
  if (!ctx || k <= 0) return;
  // (phase 14: a taser's own crackle, CC0 — Vortex's *kkzzt* under it if it's not there)
  void sample(ctx, "police/taser-1")
    .then((b) => b ?? sample(ctx, "vortex/vx-kkzzt"))
    .then((b) => {
      if (!b) return;
      const n = Math.max(1, Math.round(ms / Math.max(250, b.duration * 1000 * 0.75)));
      for (let i = 0; i < n; i++)
        setTimeout(
          () =>
            playSample(ctx, b, {
              gain: 0.5 * k * (1 - (i / n) * 0.4),
              rate: 1.25 + Math.random() * 0.2,
              out: mixer.buses.effects,
            }),
          i * Math.max(250, b.duration * 750),
        );
    });
}
/** (plan 169 phase 14) a CC0 recording of the police's (public/sfx/police, CREDITS.md) if it's there, else what was
 *  made here before it */
function rec(slot: string, n: number, gain: number, stand: () => void, rate = 1) {
  const ctx = mixer.ctx;
  if (!ctx || gain <= 0) return;
  void sample(ctx, `police/${slot}-${1 + Math.floor(Math.random() * n)}`).then((b) => {
    if (b) playSample(ctx, b, { gain, rate, out: mixer.buses.effects });
    else stand();
  });
}
/** the ticket torn off its pad; the strip thrown open on the road */
export const padTorn = () => rec("pad", 6, 0.7, () => {});
export const stripThrown = (k = 1) => rec("strip", 1, 0.8 * k, () => {});
/** the radio: a squelch's hiss and two short tones (`k` how loud: a car's radio by me, half) */
function radioBlip(k = 1) {
  rec("squelch", 1, 0.5 * k, () => radioBlip0(k));
}
function radioBlip0(k = 1) {
  const ctx = mixer.ctx;
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(ctx, t, 0.16, 0.08 * k, 2600, 0.6);
  for (const [i, f] of [1320, 990].entries()) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = f;
    const t0 = t + 0.15 + i * 0.09;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.06 * k, t0 + 0.01);
    g.gain.linearRampToValueAtTime(0.0001, t0 + 0.08);
    o.connect(g).connect(mixer.buses.effects);
    o.start(t0);
    o.stop(t0 + 0.1);
  }
}
/** the cuffs: a ratchet's teeth, twice (each cuff), `k` by how near */
export function ratchet(k = 1) {
  rec("ratchet", 4, 0.9 * k, () => ratchet0(k));
  if (k > 0) setTimeout(() => rec("ratchet", 4, 0.8 * k, () => {}), 450);
}
function ratchet0(k = 1) {
  const ctx = mixer.ctx;
  if (!ctx || k <= 0) return;
  const t = ctx.currentTime;
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < 6; i++) noise(ctx, t + c * 0.45 + i * 0.035, 0.018, 0.35 * k, 3800 + i * 120, 4);
}
/** the mugshot camera's shutter */
function shutter() {
  rec("flash", 1, 0.7, shutter0);
}
function shutter0() {
  const ctx = mixer.ctx;
  if (!ctx) return;
  noise(ctx, ctx.currentTime, 0.03, 0.4, 3000, 2);
  noise(ctx, ctx.currentTime + 0.07, 0.04, 0.3, 1800, 2);
}
/** the cell door: steel on steel, a ringing clang */
export function clang(k = 1) {
  rec("gate", 1, 0.9 * k, () => clang0(k));
  if (k > 0) setTimeout(() => rec("lock", 2, 0.7 * k, () => {}), 900);
}
function clang0(k = 1) {
  const ctx = mixer.ctx;
  if (!ctx || k <= 0) return;
  const t = ctx.currentTime;
  noise(ctx, t, 0.05, 0.6 * k, 900, 1.2);
  for (const f of [311, 467, 742, 1130]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "triangle";
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.05 * k, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g).connect(mixer.buses.effects);
    o.start(t);
    o.stop(t + 1.5);
  }
}
/** the whole screen covered a moment (a flash's white, a fade's black): in over `inMs`, out by `ms` */
function screenCover(color: string, inMs: number, ms: number) {
  if (typeof document === "undefined") return;
  const d = document.createElement("div");
  d.style.cssText = `position:fixed;inset:0;background:${color};opacity:0;pointer-events:none;z-index:9999;transition:opacity ${Math.round(inMs)}ms ease`;
  document.body.appendChild(d);
  requestAnimationFrame(() => {
    d.style.opacity = "1";
  });
  setTimeout(() => {
    d.style.transition = `opacity ${Math.round(Math.max(150, ms - inMs))}ms ease`;
    d.style.opacity = "0";
    setTimeout(() => d.remove(), Math.max(150, ms - inMs) + 50);
  }, inMs + 40);
}

// ── my walk (a few times a second): slow, led, into a car's back; (plan 152) an officer behind whoever they cuff ──
const bits: LawBits = lawBits(0);
let host: LawHost | null = null;
let ledBy = "";
let intoCar = "";
let intoTry = 0;
let intoN = 0;
let cuffOn = "";
const spot = { x: 0, y: 0 };
const stick = { x: 0, y: 0, run: false };
/** someone by id: a player, or an NPC (an NPC officer leading me) — where, which way they face (radians) */
function bodyOf(room: Room | null | undefined, id: string): { x: number; y: number; yaw: number } | null {
  const p = room?.state.players.get(id);
  if (p) return { x: p.x, y: p.y, yaw: byteToYaw(p.yaw) };
  const n = room?.state.npcs?.get(id);
  return n ? { x: n.x, y: n.y, yaw: byteToYaw(n.yaw) } : null;
}
/** (plan 152 F2a) led: a step ahead of the officer, their hand on my arm — held to a walk */
const ledSteer = (b: { x: number; y: number }) => {
  const by = bodyOf(host?.room, ledBy);
  if (!by) return null;
  const s = steerTo(b, leadSpot(by, by.yaw, spot), 0.18, stick);
  s.run = false;
  return s;
};
/** (plan 152) cuffing: the officer steps in behind them */
const cuffSteer = (b: { x: number; y: number }) => {
  const q = bodyOf(host?.room, cuffOn);
  if (!q) return null;
  const s = steerTo(b, behind(q, q.yaw, 0.55, spot), 0.15, stick);
  s.run = false;
  return s;
};
/** (plan 152 phase 4) in the cell: free inside it; drifted to the gate's gap (its bars are solid, the gate's the
 *  view's) — walked back in to its middle, never out (the server's snap only a last word) */
const cellSteer = (b: { x: number; y: number }) => {
  const c = STATION_AT.cell;
  const inside = b.x > c.x0 && b.x < CELL_GATE.x - 0.45 && b.y > c.z0 && b.y < c.z1;
  if (inside) return null;
  return steerTo(b, { x: (c.x0 + c.x1) / 2, y: (c.z0 + c.z1) / 2 }, 0.3, stick);
};
/** told into a car's back: to its side, then in (lawTick asks for the seat) */
const intoSteer = (b: { x: number; y: number }) => {
  const at = carAt(host?.room, intoCar);
  if (!at) return null;
  return steerTo(b, at, 1.7, stick);
};
function carAt(room: Room | null | undefined, id: string): { x: number; y: number; seats: string } | null {
  const v = room?.state.vehicles?.get(id);
  if (v) return { x: v.x, y: v.z, seats: String(v.seats ?? "") };
  const o = room?.state.objects.get(id);
  return o ? { x: o.x, y: o.y, seats: "" } : null;
}
/** (plan 152) the others' law last seen (a cuff's ratchet, the cell door's clang heard as they change) */
const seenBits = new Map<string, number>();
const ob: LawBits = lawBits(0);

export function lawTick(c: LawHost) {
  host = c;
  const room = c.room;
  const me = mine(room);
  const L = hud.get().law;
  lawBits(me?.law ?? 0, bits);
  const cf0 = hud.get().lawCuffing;
  cuffOn = cf0?.what !== "drag" && cf0?.what !== "book" && cf0 ? cf0.sid : "";
  // (leading someone: at a walk too)
  const leadingNow = [...leading].some((sid) => lawBits(room?.state.players.get(sid)?.law ?? 0, ob).led);
  // (plan 169 phase 5: cuffed and torn loose of the grip — nobody's hand on me: I may run)
  lawKeys.slow = (bits.cuffed && !L?.loose) || bits.hands || leadingNow;
  lawKeys.police = onPolice(me);
  const riding = !!me && (me.busy.startsWith("ride:") || me.busy.startsWith("drive:"));
  ledBy = L?.cuffed && L.led && !riding ? L.led : "";
  const into = L?.cuffed && L.into && !riding && !ledBy ? L.into : "";
  if (into !== intoCar) {
    intoCar = into;
    intoN = 0;
  }
  const jailed = bits.jailed && !!me && me.level === spaceGroundOf("station")?.index;
  lawKeys.steer = ledBy ? ledSteer : intoCar ? intoSteer : jailed ? cellSteer : cuffOn && !riding ? cuffSteer : null;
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
    const done =
      cf.what === "drag"
        ? !q?.busy.startsWith("drive:")
        : cf.what === "book"
          ? !!q && lawBits(q.law).jailed
          : !!q && lawBits(q.law).cuffed;
    if (!q || performance.now() > cf.until + 1500 || done) hud.set({ lawCuffing: null });
  }
  // (plan 152) what's heard of the law near me: the cuffs' ratchet, the cell door
  if (room && me) {
    room.state.players.forEach((p, sid) => {
      const was = seenBits.get(sid) ?? p.law;
      seenBits.set(sid, p.law);
      if (was === p.law) return;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d > 25 || p.level !== me.level) return;
      lawBits(p.law, ob);
      const k = 1 - d / 25;
      if (ob.cuffed && !(was & LAW.cuffed)) ratchet(k);
      if (!ob.cuffed && was & LAW.cuffed && !ob.jailed) ratchet(k * 0.6);
      if (!ob.jailed && was & LAW.jailed) clang(k);
      // (plan 152 phase 4: put in or let out — the cell's gate swung open a moment)
      if (ob.jailed !== !!(was & LAW.jailed)) CELL_GATE.openAt = performance.now();
    });
    for (const sid of seenBits.keys()) if (!room.state.players.has(sid)) seenBits.delete(sid);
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
  // (plan 169 phase 5: on duty and not wanted myself, H is the order — "Stop! Police!")
  if (onPolice(me) && !bits.stars && !bits.hands) {
    c.room?.send("law:order", {});
    return true;
  }
  if (!bits.hands && !bits.stars && (me.hp ?? 100) < 100 && (c.walker?.carried("aid") ?? 0) > 0) return false;
  c.room?.send("law:hands", { up: !bits.hands });
  return true;
}

/** (plan 152 F1a) H at the wheel: the hands on it (wanted, the car stopped) — or off again. Not wanted and not
 *  already: H stays the horn. True if taken. */
export function lawWheelKey(c: Pick<LawHost, "room">): boolean {
  const me = mine(c.room);
  if (!me?.busy.startsWith("drive:")) return false;
  lawBits(me.law, bits);
  if (!bits.stars && !bits.hands) return false;
  const v = c.room?.state.vehicles?.get(me.busy.slice(6));
  if (!bits.hands && (!v || Math.hypot(v.vx, v.vz) > WHEEL_STOPPED)) return false;
  c.room?.send("law:hands", { up: !bits.hands });
  if (!bits.hands) lampFeed(pt() ? "Mãos no volante." : "Hands on the wheel.");
  return true;
}

/** (plan 169 phase 12) my patrol car's own: the spotlight on, the PA's last word (performance.now) */
const patrol = { spot: false, paAt: 0 };
/** At a patrol car's wheel on duty: X the PA ("Pull over"; again within 4 s: "Stop the car, now"), N the spotlight.
 *  True if taken. */
export function lawPatrolKey(c: Pick<LawHost, "room" | "send">, e: KeyboardEvent): boolean {
  if ((e.code !== "KeyX" && e.code !== "KeyN" && e.code !== "KeyO") || e.repeat) return false;
  const me = mine(c.room);
  if (!me || !onPolice(me) || !me.busy.startsWith("drive:")) return false;
  // (phase 13: O calls backup — at any wheel)
  if (e.code === "KeyO") {
    c.send("law:backup", {});
    return true;
  }
  if (c.room?.state.vehicles?.get(me.busy.slice(6))?.role !== "police") return false;
  if (e.code === "KeyN") c.send("law:spot", { on: !patrol.spot });
  else {
    const now = performance.now();
    c.send("law:pa", { line: now - patrol.paAt < 4000 ? 1 : 0 });
    patrol.paAt = now;
  }
  return true;
}

/** R: the taser's fresh cartridge (holding it), or a crime I saw reported (its card up, no gun out). True if taken. */
export function lawKey(c: Pick<LawHost, "room" | "send">, e: KeyboardEvent): boolean {
  // (plan 169 phase 5: a window open — Space struggles in it (a suspect's), or holds through it (an officer's))
  if (e.code === "Space") {
    const w = hud.get().lawWindow;
    if (!w || performance.now() > w.until) return false;
    if (!e.repeat) {
      if (w.officer) c.send("law:grip", { sid: w.sid });
      else c.send("law:struggle", {});
    }
    return true;
  }
  // (plan 169 phase 13: O on duty — backup called)
  if (e.code === "KeyO" && !e.repeat) {
    const p = mine(c.room);
    if (!p || !onPolice(p) || p.busy) return false;
    c.send("law:backup", {});
    return true;
  }
  // (plan 169 phase 8: Z on duty, on foot — the spike strip out of a police car's boot; by mine: taken up)
  if (e.code === "KeyZ" && !e.repeat) {
    const p = mine(c.room);
    if (!p || !onPolice(p) || p.busy || p.level !== 0) return false;
    c.send("law:strip", {});
    return true;
  }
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
  room.state.vehicles?.forEach((v, id) => {
    const d = Math.hypot(v.x - c.me.x, v.z - c.me.y);
    if (d < bd) {
      bd = d;
      best = id;
    }
  });
  return best ?? c.cars?.loadBackNear(SEAT_REACH)?.id ?? null;
}

/** (plan 169 phase 7) E at the window of the car I've pulled over: the licence; once checked, the fitting end (held:
 *  the other one). */
const END_LABEL: Record<StopEnd, [string, string]> = {
  warn: ["Send them on with a warning", "Liberar com advertência"],
  ticket: ["Write a ticket", "Multar"],
  out: ["Out of the car", "Mandar descer"],
};
function stopPrompt(c: LawHost, me: PlayerOf, P: boolean): Prompt | null {
  const s = hud.get().lawStop;
  if (!s || c.level !== 0 || s.state === "pulled") return null;
  const v = c.room?.state.vehicles?.get(s.vid);
  if (!v || Math.hypot(v.x - me.x, v.z - me.y) > STOP.window) return null;
  if (s.state === "stopped")
    return {
      objectId: `law:stop|${s.vid}|licence`,
      kind: "law:stop",
      label: P ? `${s.name}: "Documentos, por favor"` : `${s.name}: "Licence, please"`,
    };
  const [tap, held] = stopEnds(s.fact ?? "clean");
  return {
    objectId: `law:stop|${s.vid}|${tap}|${held}`,
    kind: "law:stop",
    label: `${END_LABEL[tap][P ? 1 : 0]} · ${P ? "segure E" : "hold E"}: ${END_LABEL[held][P ? 1 : 0].toLowerCase()}`,
  };
}
/** (phase 16) who was in sight on the last board (an officer's) */
const seenWas = new Map<number, boolean>();
let stripsShown = false;
let stripsN = 0;
/** (plan 169 phase 5) whom I've searched (asked once each; the server keeps the truth) */
const searched = new Set<string>();
/** (plan 169 phase 4) E on an NPC suspect ("sus:<n>", features/law-life.ts): by how they stand (their `act`) — hands
 *  up or down: cuffed; cuffed: led (again: let go; held: uncuffed), put in a car's back, booked at the desk. */
function npcPrompt(c: LawHost, me: PlayerOf, ground: number, P: boolean): Prompt | null {
  let best: { id: string; name: string; act: string; actWith: string } | null = null;
  let bd = 6.5;
  c.room?.state.npcs?.forEach((n, id) => {
    if (!id.startsWith("sus:") || id.endsWith(":b") || n.level !== me.level || n.car) return;
    const d = Math.hypot(n.x - me.x, n.y - me.y);
    if (d < bd) {
      bd = d;
      best = { id, name: n.name, act: n.act, actWith: n.actWith };
    }
  });
  if (!best) return null;
  const { id, name, act, actWith } = best as { id: string; name: string; act: string; actWith: string };
  if (act === "hands" || act === "down") {
    if (bd > CUFF_REACH || hud.get().lawCuffing?.sid === id) return null;
    return { objectId: `law:cuff|${id}`, kind: "law:cuff", label: `${P ? "Algemar" : "Cuff"} ${name}` };
  }
  if (act !== "cuffed") return null;
  if (!searched.has(id) && bd <= ARREST.searchReach)
    return { objectId: `law:search|${id}`, kind: "law:search", label: `${P ? "Revistar" : "Search"} ${name}` };
  if (c.level === ground && near(c.me, STATION_AT.booking, BOOK_REACH) && bd <= BOOK_REACH)
    return { objectId: `law:book|${id}`, kind: "law:book", label: `${P ? "Fichar" : "Book"} ${name}` };
  const car = carNear(c);
  if (car && bd <= SEAT_REACH + 3)
    return {
      objectId: `law:seat|${id}|${car}`,
      kind: "law:seat",
      label: P ? `Pôr ${name} no banco de trás` : `Put ${name} in the back`,
    };
  if (bd > 3) return null;
  const mine = actWith === c.room?.sessionId;
  return {
    objectId: `law:lead|${id}`,
    kind: "law:lead",
    label: mine
      ? P
        ? `Soltar ${name} · segure E: tirar as algemas`
        : `Let go of ${name} · hold E: uncuff`
      : P
        ? `Conduzir ${name} · segure E: tirar as algemas`
        : `Lead ${name} · hold E: uncuff`,
  };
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
  // (plan 169 phase 11: the gun rack — the sidearm and the shotgun signed out, and back)
  if (c.level === ground && near(c.me, STATION_AT.rack, LOCKER_REACH))
    return {
      objectId: "law:rack",
      kind: "law:rack",
      label: P ? "Armeiro: retirar / devolver" : "Gun rack: sign out / return",
    };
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
  if (!q) return stopPrompt(c, me, P) ?? npcPrompt(c, me, ground, P);
  const p = q as PlayerOf;
  lawBits(p.law, qb);
  const name = p.name;
  // (plan 152 F1a) a wanted driver stopped: dragged out at their door
  if (!qb.cuffed && qb.stars > 0 && p.busy.startsWith("drive:")) {
    const v = room.state.vehicles?.get(p.busy.slice(6));
    const cf = hud.get().lawCuffing;
    if (!v || Math.hypot(v.vx, v.vz) > WHEEL_STOPPED || qd > DRAG_REACH || cf?.sid === qs) return null;
    return {
      objectId: `law:drag|${qs}`,
      kind: "law:drag",
      label: P ? `Tirar ${name} do carro` : `Drag ${name} out`,
    };
  }
  if (qb.cuffed) {
    // (plan 169 phase 5: searched first — once)
    if (!searched.has(qs) && !p.busy.startsWith("ride:") && qd <= ARREST.searchReach)
      return { objectId: `law:search|${qs}`, kind: "law:search", label: `${P ? "Revistar" : "Search"} ${name}` };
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
  // (plan 152) hands up a step off: told to their knees
  const kneeling = hud.get().lawBoard?.wanted.some((w) => w.sid === qs && w.kneel);
  if (qb.stars > 0 && qb.hands && !kneeling && qd <= 6)
    return {
      objectId: `law:kneel|${qs}`,
      kind: "law:kneel",
      label: P ? `Mandar ${name} ajoelhar` : `Order ${name} to kneel`,
    };
  return null;
}

/** E on a law prompt: true if it was one. */
export function lawAct(c: LawHost, kind: string, id: string): boolean {
  if (!kind.startsWith("law:")) return false;
  const [, sid = "", car = ""] = id.split("|");
  if (kind === "law:stop") {
    c.send("law:stop", { vid: sid, do: (car || "licence") as "licence" | StopEnd });
    return true;
  }
  if (kind === "law:kit") c.send("law:kit", {});
  else if (kind === "law:rack") c.send("law:rack", {});
  else if (kind === "law:cuff") {
    c.send("law:cuff", { sid });
    const q = c.room?.state.players.get(sid) ?? c.room?.state.npcs?.get(sid);
    const now = performance.now();
    hud.set({ lawCuffing: { sid, name: q?.name ?? "", at: now, until: now + CUFF_MS, what: "cuff" } });
  } else if (kind === "law:drag") {
    c.send("law:drag", { sid });
    const q = c.room?.state.players.get(sid);
    const now = performance.now();
    hud.set({ lawCuffing: { sid, name: q?.name ?? "", at: now, until: now + DRAG_MS, what: "drag" } });
  } else if (kind === "law:kneel") {
    c.send("law:kneel", { sid });
    lampFeed(pt() ? "De joelhos! Mãos na cabeça!" : "On your knees! Hands on your head!");
  } else if (kind === "law:search") {
    searched.add(sid);
    c.send("law:search", { sid });
    const q = c.room?.state.players.get(sid) ?? c.room?.state.npcs?.get(sid);
    const now = performance.now();
    hud.set({ lawCuffing: { sid, name: q?.name ?? "", at: now, until: now + ARREST.search, what: "search" } });
  } else if (kind === "law:lead") {
    if (leading.has(sid)) leading.delete(sid);
    else leading.add(sid);
    c.send("law:lead", { sid });
  } else if (kind === "law:seat") {
    leading.delete(sid);
    c.send("law:seat", { sid, car });
  } else if (kind === "law:book") {
    leading.delete(sid);
    // (plan 169 phase 10: at the desk the sheet first — the charges ticked on it, then booked from it)
    if (c.level === stationLevel()) c.send("law:sheet", { sid });
    else c.send("law:book", { sid });
  }
  return true;
}

/** E held on a law prompt: the cuffs off (the lead's); the rest as a tap (the cuffs' 2 s are the server's). True if
 *  taken. */
export function lawHold(c: LawHost, kind: string, id: string): boolean {
  if (!kind.startsWith("law:")) return false;
  if (kind === "law:stop") {
    // (held: the other end — the licence has none)
    const [, vid = "", tap = "", held = ""] = id.split("|");
    c.send("law:stop", { vid, do: (held || tap || "licence") as "licence" | StopEnd });
    return true;
  }
  if (kind !== "law:lead") return lawAct(c, kind, id);
  const sid = id.split("|")[1] ?? "";
  leading.delete(sid);
  c.send("law:uncuff", { sid });
  lampFeed(pt() ? "Algemas retiradas." : "Cuffs taken off.");
  return true;
}
