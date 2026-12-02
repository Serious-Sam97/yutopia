import { ANIM, overFloor, sameStreet, spaceGroundOf } from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { parkedPose } from "@yutopia/shared/car";
import { nightness } from "@yutopia/shared/dark";
import { STATION } from "@yutopia/shared/grounds";
import {
  BOOK_REACH,
  CALL_MS,
  CALL_STOPPED,
  CALLERS,
  CRIMES,
  type CrimeKind,
  CUFF_MAX_MS,
  CUFF_MS,
  CUFF_REACH,
  circleR,
  FIRED_MS,
  HANDS_MIN_MS,
  jailMs,
  type LawBoard,
  type LawCall,
  type LawSelf,
  LEAD_LOST,
  lostAfter,
  NPC_OFFICERS,
  NPC_OFFICERS_UNDER,
  OFFICER_LOOK,
  OFFICER_RUN,
  OFFICER_SEES,
  OFFICER_WALK,
  PAY_A_STAR,
  packLaw,
  REPEAT_MS,
  REPORT_MS,
  SEAT_REACH,
  SHOTS_HEARD,
  STRIKES_A_DAY,
  searchAfter,
  starsAfter,
  TASER,
  type Wanted,
  witnessReach,
  XP_A_STAR,
} from "@yutopia/shared/law";
import { faceByte } from "@yutopia/shared/move";
import { inStrikeCompound } from "@yutopia/shared/strike/land";
import { Npc, type Player } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// The law and the police (docs/plan/146-police.md). A crime is something the server itself saw happen — its own hit
// (features/arms.ts), its own jack or theft (features/cars.ts), a boot broken into, shots heard — never a client's
// word. Someone has to see it (F2a): a player in sight is asked to report it (R), an NPC phones it in after a few
// seconds (stopped if they're hurt, or the suspect gets to them), an officer who sees it needs no call. Reported: stars
// (shared law.ts CRIMES), a search circle where they were seen; police on duty (players — and under two of them, NPC
// officers: F3a) seeing the suspect move the circle onto them; out of it and unseen long enough, the stars go. The
// arrest (F4a): someone with stars down, tased or with their hands up, cuffed (held 2 s), led, put in a car's back,
// booked at the station's desk — the cell, 30 s a star, guns kept, no fine (F5a). The badge's rules (F7a): an officer
// who downs or tases someone without stars, or hurts an NPC, loses a rank; three in a day, fired for a day.
// What everyone must draw (stars over a head for police, hands up, cuffs, tased, in a cell) is Player.law, one byte;
// the rest goes in private messages ("law", "law:board", "law:saw", "law:call").

/** What the rest of the server asks of the law. */
export interface LawHooks {
  /** a crime by `by`, the server's own sight of it (`at`: where; their spot if not given), against someone (a player's
   *  sid, an NPC's id) */
  crime(
    kind: CrimeKind,
    by: Player,
    o?: {
      at?: { level: number; x: number; y: number };
      sid?: string;
      npc?: string;
      car?: string;
      /** (plan 147) the victim's own report, `ms` on (a clerk's alarm, a townsperson's call once their hands are
       *  down): a witness the suspect beside them can't stop */
      alarm?: { name: string; ms: number };
    },
  ): void;
  /** hands up, cuffed, tased or in a cell: no shots, no taking things in hand */
  bound(sid: string): boolean;
  /** cuffed or in a cell: no wheel */
  noDrive(sid: string): boolean;
  /** a player went down (survival's goDown) / woke at the clinic (awake): wanted and not cuffed — the stars go */
  downed(p: Player): void;
  woke(p: Player): void;
  stars(uid: number): number;
  /** on police duty (the badge's rules ask) */
  officer(p: Player): boolean;
}

/** One of us the law knows of — by user, so a reconnect keeps it. */
interface Rec {
  uid: number;
  name: string;
  stars: number;
  /** the circle: its middle and floor, when an officer (or the crime) last put it there */
  cx: number;
  cy: number;
  level: number;
  seenAt: number;
  /** the last of each crime reported on them (a repeat within REPEAT_MS adds nothing) */
  last: Map<CrimeKind, number>;
  hands: boolean;
  handsAt: number;
  /** cuffed by (an officer's sid, a NPC officer's id), since; led by; told to get into a car's back */
  cuffedBy: string;
  cuffedAt: number;
  led: string;
  into: string;
  /** in the cell till then */
  jail: number;
  /** tased till then */
  tased: number;
  /** the taser: darts left, a fresh cartridge in at, the last pull */
  darts: number;
  reloadAt: number;
  pullAt: number;
  /** the badge: strikes today (the day's number), fired till */
  strikes: number;
  strikeDay: number;
  strikeAt: number;
  fired: number;
  /** what was last sent them */
  sent: string;
  sentAt: number;
}
/** A crime seen, not yet reported: who may still report it */
interface Pending {
  id: string;
  kind: CrimeKind;
  uid: number;
  name: string;
  level: number;
  x: number;
  y: number;
  at: number;
  /** NPCs on the phone: their keys, the call done at */
  callers: { key: string; name: string; until: number }[];
  /** players who saw it (sids): R reports it till `until` */
  saw: Set<string>;
  until: number;
  done: boolean;
  /** (plan 147) the victim's report, due at `at` */
  alarm?: { name: string; at: number };
}
/** An NPC officer (F3a): the law's own, on foot — run by this feature, not the cast's life */
interface Cop {
  npc: Npc;
  post: { x: number; y: number };
  hp: number;
  downUntil: number;
  /** who they're after (a uid; 0 none), their way there (points on the street), being found, found at */
  target: number;
  pts: { x: number; y: number }[];
  finding: boolean;
  wayAt: number;
  hopAt: number;
  taseAt: number;
  /** cuffing someone (their uid) till then; booked at (cuffed, then taken in) */
  cuffing: { uid: number; until: number } | null;
  bookAt: number;
}

const day = (now: number) => Math.floor(now / 86_400_000);
/** (tests) the law's clocks scaled — the calls, the cuffs, the circle's patience, the cell; NPC officers off */
const T = Number(process.env.YUTOPIA_LAW_SCALE) || 1;
const copsOff = () => process.env.YUTOPIA_LAW_COPS === "0";
/** (grounds.ts STATION) a spot's floor: "inside" — its ground storey as laid in this world */
const lv = (l: number | "inside") => (l === "inside" ? (spaceGroundOf(STATION.key)?.index ?? -999) : l);
const EYE = 1.6;

registerFeature((room: WorldRoom) => {
  const recs = new Map<number, Rec>();
  const pending: Pending[] = [];
  const calls: LawCall[] = [];
  const plates = new Map<string, { id: string; kind: string; x: number; y: number; at: number }>();
  const cops: Cop[] = [];
  let seq = 0;
  let boardSent = "";
  let boardAt = 0;
  let thinkAt = 0;
  /** cuffings under way by player officers: the suspect's uid → who, done at */
  const cuffing = new Map<number, { by: string; until: number }>();

  const rec = (uid: number, name = ""): Rec => {
    let r = recs.get(uid);
    if (!r) {
      r = {
        uid,
        name,
        stars: 0,
        cx: 0,
        cy: 0,
        level: 0,
        seenAt: 0,
        last: new Map(),
        hands: false,
        handsAt: 0,
        cuffedBy: "",
        cuffedAt: 0,
        led: "",
        into: "",
        jail: 0,
        tased: 0,
        darts: TASER.darts,
        reloadAt: 0,
        pullAt: 0,
        strikes: 0,
        strikeDay: 0,
        strikeAt: 0,
        fired: 0,
        sent: "",
        sentAt: 0,
      };
      recs.set(uid, r);
    }
    if (name) r.name = name;
    return r;
  };
  const playerOf = (uid: number): Player | undefined => {
    for (const p of room.state.players.values()) if (p.uid === uid && !p.bot) return p;
    return undefined;
  };
  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  const say = (sid: string, text: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(sid);
    if (c) room.send(c, "toast", { text, tone });
  };
  const onDuty = (p: Player) => !p.bot && !!room.jobs?.onDuty(p, "police");
  const officers = () => [...room.state.players.values()].filter(onDuty);
  /** exempt from the law: bots, the Strike Park's players, unhurt admins */
  const exempt = (p: Player) =>
    p.bot || !!room.strike?.claims(p.sid) || (p.admin && hasPower(p.powers, "unhurt")) || inStrikeCompound(p.x, p.y);
  const eyes = (level: number, x: number, y: number, z: number) => ({ x, y, z: overFloor(level, z) + EYE });
  const sees = (level: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
    room.sight?.(level, a, b) ?? true;
  /** the ground's height under an NPC on its floor (the land's, out on it) */
  const npcZ = (level: number, x: number, y: number, z: number) =>
    (room.gridFor(0, level).onLand(x, y) ? room.groundOf(0, level, x, y) : 0) + z;
  const night = () => nightness(room.state.hour);

  // ── the board (everyone's Jobs app; officers' MDT) ──
  const board = (): LawBoard => {
    const now = Date.now();
    const wanted: Wanted[] = [];
    for (const r of recs.values()) {
      if (r.stars <= 0 || r.jail) continue;
      const p = playerOf(r.uid);
      if (!p) continue;
      wanted.push({
        uid: r.uid,
        sid: p.sid,
        name: r.name,
        stars: r.stars,
        x: Math.round(r.cx),
        y: Math.round(r.cy),
        r: circleR(r.stars),
        level: r.level,
        seen: now - r.seenAt < 2500,
        cuffed: !!r.cuffedBy,
      });
    }
    return {
      calls: calls.slice(-20),
      wanted,
      plates: [...plates.values()].filter((q) => now - q.at < 15 * 60_000),
      officers: officers().length,
      npcOfficers: cops.length,
    };
  };
  const pushBoard = (force = false) => {
    const now = Date.now();
    if (!force && now - boardAt < 1000) return;
    const b = board();
    const s = JSON.stringify(b);
    if (s === boardSent && now - boardAt < 10_000) return;
    boardSent = s;
    boardAt = now;
    // (the plates: officers' alone — the MDT's)
    const open = { ...b, plates: [] };
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      room.send(c, "law:board", q && onDuty(q) ? b : open);
    }
  };

  // ── a crime reported: stars, the circle, the call ──
  const report = (pd: Pending, by: string) => {
    if (pd.done) return;
    pd.done = true;
    const now = Date.now();
    const r = rec(pd.uid, pd.name);
    if (r.jail) return;
    const lastAt = r.last.get(pd.kind) ?? 0;
    r.last.set(pd.kind, now);
    if (now - lastAt < REPEAT_MS * T && r.stars > 0) return;
    r.stars = starsAfter(r.stars, pd.kind);
    // (the circle where it was done — an officer seeing them moves it)
    r.cx = pd.x;
    r.cy = pd.y;
    r.level = pd.level;
    r.seenAt = now;
    const call: LawCall = {
      id: pd.id,
      kind: pd.kind,
      uid: pd.uid,
      name: pd.name,
      stars: r.stars,
      x: Math.round(pd.x),
      y: Math.round(pd.y),
      level: pd.level,
      where: whereIs(pd.x, pd.y),
      at: now,
      by,
    };
    calls.push(call);
    if (calls.length > 40) calls.splice(0, calls.length - 40);
    for (const o of officers()) {
      const c = clientOf(o.sid);
      if (c) room.send(c, "law:call", call);
    }
    const p = playerOf(pd.uid);
    sync(pd.uid, true);
    pushBoard(true);
  };
  /** Where a spot is, for a call: by the station, else its place on the map (the MDT shows it there). */
  const whereIs = (x: number, y: number): string =>
    Math.hypot(x - STATION.door.x, y - STATION.door.z) < 60
      ? "by the police station"
      : `${Math.round(x)}, ${Math.round(y)}`;

  const hooks: LawHooks = {
    crime(kind, by, o = {}) {
      if (exempt(by)) return;
      const now = Date.now();
      const at = o.at ?? { level: by.level, x: by.x, y: by.y };
      const r = rec(by.uid, by.name);
      if (r.jail) return;
      // (a car taken: its plate on the board — reported or not, its owner knows; F1a)
      if (o.car && (kind === "jack" || kind === "theft")) {
        const v = room.state.vehicles.get(o.car);
        if (v) plates.set(o.car, { id: o.car, kind: String(v.kind), x: Math.round(v.x), y: Math.round(v.z), at: now });
      }
      // (the badge's rules, F7a: an officer hurting, downing or tasing someone with no stars, or any NPC — a strike;
      // a wanted suspect hurt by an officer is the job)
      const victim = o.sid ? room.state.players.get(o.sid) : undefined;
      if (onDuty(by) && (kind === "hurt" || kind === "down" || kind === "shots")) {
        if (victim && (recs.get(victim.uid)?.stars ?? 0) > 0) return;
        if (kind === "shots") return;
        // (once for a burst: a strike for downing someone with no stars, or for any NPC hurt)
        if ((kind === "down" || o.npc) && now - r.strikeAt > REPEAT_MS * T) {
          r.strikeAt = now;
          strike(by, o.npc ? "hurt someone in town" : "downed someone with no warrant");
        }
      }
      // (a wanted suspect's attacker — not police — is still a crime; an officer's attacker, worse)
      const k: CrimeKind = victim && onDuty(victim) && (kind === "hurt" || kind === "down") ? "officer" : kind;
      // (shots at night are the dark's fight, not a crime: by day, or someone hit)
      if (k === "shots" && night() > 0.5) return;
      // one pending per suspect and kind: more of it while it waits adds nothing
      if (pending.some((q) => !q.done && q.uid === by.uid && q.kind === k)) return;
      const pd: Pending = {
        id: `c${(++seq).toString(36)}`,
        kind: k,
        uid: by.uid,
        name: by.name,
        level: at.level,
        x: at.x,
        y: at.y,
        at: now,
        callers: [],
        saw: new Set(),
        until: now + REPORT_MS * T,
        done: false,
      };
      const heard = k === "shots";
      const reach = heard ? SHOTS_HEARD : witnessReach(night());
      const from = eyes(by.level, by.x, by.y, by.z);
      // an officer who saw it: reported at once
      for (const q of room.state.players.values()) {
        if (q.sid === by.sid || q.bot || q.downAt || !sameStreet(q.level, at.level)) continue;
        const d = Math.hypot(q.x - at.x, q.y - at.y);
        if (d > reach) continue;
        if (!heard && !sees(at.level, eyes(q.level, q.x, q.y, q.z), from)) continue;
        if (onDuty(q)) {
          pending.push(pd);
          report(pd, `Officer ${q.name}`);
          return;
        }
        pd.saw.add(q.sid);
      }
      for (const c of cops) {
        if (c.downUntil > now || c.npc.level !== at.level) continue;
        if (Math.hypot(c.npc.x - at.x, c.npc.y - at.y) > OFFICER_SEES) continue;
        if (!sees(at.level, { x: c.npc.x, y: c.npc.y, z: npcZ(c.npc.level, c.npc.x, c.npc.y, 0) + EYE }, from))
          continue;
        pending.push(pd);
        report(pd, "An officer");
        return;
      }
      // NPCs who saw (or heard) it: the nearest few pick up a phone
      const lookers = (room.npcMind?.lookers(at.level, at.x, at.y, reach) ?? [])
        .filter((n) => n.id !== o.npc)
        .filter((n) => heard || sees(at.level, { x: n.x, y: n.y, z: npcZ(at.level, n.x, n.y, 0) + EYE }, from))
        .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))
        .slice(0, CALLERS);
      for (const n of lookers) {
        const ms = (CALL_MS + Math.random() * 2000) * T;
        if (room.npcMind?.phone(n.key, ms)) pd.callers.push({ key: n.key, name: n.name, until: now + ms });
      }
      if (o.alarm) pd.alarm = { name: o.alarm.name, at: now + o.alarm.ms * T };
      if (!pd.saw.size && !pd.callers.length && !pd.alarm) return; // (F2a: no witness, no star)
      pd.until = Math.max(pd.until, ...pd.callers.map((c) => c.until + 500), (pd.alarm?.at ?? 0) + 500);
      pending.push(pd);
      for (const sid of pd.saw) {
        const c = clientOf(sid);
        if (c) room.send(c, "law:saw", { id: pd.id, kind: k, name: by.name, until: now + REPORT_MS * T });
      }
    },
    bound(sid) {
      const p = room.state.players.get(sid);
      const r = p ? recs.get(p.uid) : undefined;
      return !!r && (r.hands || !!r.cuffedBy || r.tased > Date.now() || !!r.jail);
    },
    noDrive(sid) {
      const p = room.state.players.get(sid);
      const r = p ? recs.get(p.uid) : undefined;
      return !!r && (!!r.cuffedBy || !!r.jail);
    },
    downed(p) {
      // (plan 147: down — what was hot on them gone)
      room.crime?.lost(p.uid, "down");
      const r = recs.get(p.uid);
      if (r) {
        r.hands = false;
        sync(p.uid);
      }
    },
    woke(p) {
      const r = recs.get(p.uid);
      if (!r || r.stars <= 0 || r.cuffedBy || r.jail) return;
      // (GTA's wasted: woken at the clinic, the police lost them)
      clear(r);
    },
    stars: (uid) => recs.get(uid)?.stars ?? 0,
    officer: onDuty,
  };
  room.law = hooks;
  // (plan 145 F8a) a load taken from its runner: theft — seen as any crime
  if (room.transport)
    room.transport.onStolen = (_from, by) => {
      const p = playerOf(by);
      if (p) hooks.crime("stolen", p);
    };

  const clear = (r: Rec) => {
    r.stars = 0;
    r.last.clear();
    r.hands = false;
    r.led = "";
    r.into = "";
    sync(r.uid, true);
    pushBoard(true);
  };

  // ── the badge's rules (F7a) ──
  const strike = (p: Player, why: string) => {
    const now = Date.now();
    const r = rec(p.uid, p.name);
    if (r.strikeDay !== day(now)) {
      r.strikeDay = day(now);
      r.strikes = 0;
    }
    r.strikes++;
    room.jobs?.demote?.(p, "police");
    if (r.strikes >= STRIKES_A_DAY) {
      r.fired = now + FIRED_MS;
      room.jobs?.fire?.(p, "police", r.fired);
      say(p.sid, `Fired from the police for a day: ${why}, three times today.`, "warn");
    } else say(p.sid, `The badge's rules: you ${why} — a rank lost (${r.strikes}/${STRIKES_A_DAY} today).`, "warn");
    sync(p.uid, true);
  };

  // ── what each of us is sent: their own law (private), Player.law (everyone) ──
  const selfOf = (r: Rec, p: Player): LawSelf => {
    const now = Date.now();
    const out = r.stars > 0 && !inCircle(r, p);
    return {
      stars: r.stars,
      circle: r.stars > 0 ? { x: Math.round(r.cx), y: Math.round(r.cy), r: circleR(r.stars) } : null,
      flash: out || now - r.seenAt > searchAfter(r.stars) * T * 0.75,
      hands: r.hands,
      cuffed: !!r.cuffedBy,
      led: r.led,
      jail: r.jail,
      tased: r.tased > now ? r.tased : 0,
      darts: p.held === "taser" ? r.darts : 0,
      fired: r.fired > now ? r.fired : 0,
      strikes: r.strikeDay === day(now) ? r.strikes : 0,
      into: r.into,
    };
  };
  const inCircle = (r: Rec, p: Player) =>
    Math.hypot(p.x - r.cx, p.y - r.cy) <= circleR(r.stars) && (sameStreet(p.level, r.level) || p.level === r.level);
  const sync = (uid: number, now = false) => {
    const r = recs.get(uid);
    const p = playerOf(uid);
    if (!r || !p) return;
    const t = Date.now();
    p.law = packLaw({
      stars: r.stars,
      hands: r.hands,
      cuffed: !!r.cuffedBy,
      tased: r.tased > t,
      jailed: !!r.jail,
      led: !!r.led,
    });
    const self = selfOf(r, p);
    const s = JSON.stringify(self);
    if (s === r.sent && !now && t - r.sentAt < 5000) return;
    r.sent = s;
    r.sentAt = t;
    const c = clientOf(p.sid);
    if (c) room.send(c, "law", self);
  };

  // ── the station: the cell, booking, release ──
  const cellMid = () => ({
    level: lv(STATION.cell.level),
    x: (STATION.cell.x0 + STATION.cell.x1) / 2,
    y: (STATION.cell.z0 + STATION.cell.z1) / 2,
  });
  const inCell = (p: Player) =>
    p.level === lv(STATION.cell.level) &&
    p.x >= STATION.cell.x0 - 0.8 &&
    p.x <= STATION.cell.x1 + 0.8 &&
    p.y >= STATION.cell.z0 - 0.8 &&
    p.y <= STATION.cell.z1 + 0.8;
  const putIn = (p: Player) => {
    const c = clientOf(p.sid);
    if (!c) return;
    // (out of any car first: the seat let go — cars.ts's leave, as if asked)
    room.carSeat?.out(p.sid);
    room.moveTo(c, p, cellMid());
  };
  const book = (r: Rec, p: Player, by: string, officer?: Player) => {
    const n = Math.max(1, r.stars);
    const now = Date.now();
    r.jail = now + jailMs(n) * T;
    // (plan 147: what was on them hot — taken as evidence)
    room.crime?.lost(r.uid, "caught");
    r.stars = 0;
    r.last.clear();
    r.cuffedBy = "";
    r.cuffedAt = 0;
    r.led = "";
    r.into = "";
    r.hands = false;
    r.tased = 0;
    cuffing.delete(r.uid);
    putIn(p);
    if (officer) {
      void room.jobs?.done(officer, "police", PAY_A_STAR * n, XP_A_STAR * n, `arrest:${p.name}`);
      say(officer.sid, `${p.name} booked: ${n} ★.`);
    }
    sync(r.uid, true);
    pushBoard(true);
  };
  const release = (r: Rec, p: Player | undefined) => {
    r.jail = 0;
    if (p) {
      const c = clientOf(p.sid);
      if (c) room.moveTo(c, p, { level: 0, x: STATION.door.x, y: STATION.door.z });
    }
    sync(r.uid, true);
  };

  // ── the suspect's own: hands up (H), a crime seen reported (R) ──
  room.on("law:hands", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot || p.downAt) return;
    const r = rec(p.uid, p.name);
    const up = !!m?.up;
    if (r.cuffedBy || r.jail || up === r.hands) return;
    if (!up && Date.now() - r.handsAt < HANDS_MIN_MS) return;
    r.hands = up;
    r.handsAt = Date.now();
    if (up) p.gun = "";
    sync(p.uid, true);
  });
  room.on("law:report", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const pd = pending.find((q) => q.id === String(m?.id ?? ""));
    if (!p || !pd || pd.done || !pd.saw.has(client.sessionId) || Date.now() > pd.at + REPORT_MS * T + 2000) return;
    report(pd, p.name);
    say(client.sessionId, "Reported to the police.");
  });
  room.on("law:board", (client) => {
    const q = room.state.players.get(client.sessionId);
    const b = board();
    room.send(client, "law:board", q && onDuty(q) ? b : { ...b, plates: [] });
  });

  // ── an officer's: the cuffs (held), off; the lead; the car's back; booking ──
  const suspectFor = (client: WorldClient, sid: unknown, reach: number) => {
    const me = room.state.players.get(client.sessionId);
    const q = room.state.players.get(String(sid ?? ""));
    if (!me || !q || q === me || !onDuty(me)) return null;
    if (!sameStreet(q.level, me.level) && q.level !== me.level) return null;
    if (Math.hypot(q.x - me.x, q.y - me.y) > reach) return null;
    return { me, q, r: rec(q.uid, q.name) };
  };
  room.on("law:cuff", (client, m) => {
    const s = suspectFor(client, m?.sid, CUFF_REACH + 0.4);
    if (!s) return;
    const { q, r } = s;
    if (r.cuffedBy || r.jail) return;
    if (q.admin && hasPower(q.powers, "unhurt")) return say(client.sessionId, "Not them.", "warn");
    if (r.stars <= 0) return say(client.sessionId, "No warrant: they've no stars.", "warn");
    if (!q.downAt && !r.hands && r.tased <= Date.now())
      return say(client.sessionId, "They have to be down, tased or have their hands up.", "warn");
    cuffing.set(q.uid, { by: client.sessionId, until: Date.now() + CUFF_MS * T });
  });
  const cuffDone = (r: Rec, q: Player, by: string) => {
    r.cuffedBy = by;
    r.cuffedAt = Date.now();
    r.hands = false;
    r.tased = 0;
    q.fellAt = 0;
    q.gun = "";
    if (q.downAt) room.survival?.lift?.(q.sid, 30);
    sync(q.uid, true);
    pushBoard(true);
  };
  room.on("law:uncuff", (client, m) => {
    const s = suspectFor(client, m?.sid, 3);
    if (!s || !s.r.cuffedBy) return;
    s.r.cuffedBy = "";
    s.r.led = "";
    s.r.into = "";
    sync(s.q.uid, true);
    pushBoard(true);
  });
  room.on("law:lead", (client, m) => {
    const s = suspectFor(client, m?.sid, 3);
    if (!s || !s.r.cuffedBy) return;
    s.r.led = s.r.led === client.sessionId ? "" : client.sessionId;
    s.r.into = "";
    sync(s.q.uid, true);
  });
  room.on("law:seat", (client, m) => {
    const s = suspectFor(client, m?.sid, 6);
    // (out on the road — a live vehicle — or parked: the car thing itself, its id what car:enter takes)
    const id = String(m?.car ?? "");
    const v = room.state.vehicles.get(id);
    const o = v ? null : room.state.objects.get(id);
    const at = v ? { x: v.x, y: v.z } : o?.kind === "car" ? parkedPose(fromSchema(o)) : null;
    if (!s || !s.r.cuffedBy || !at) return;
    if (Math.hypot(s.me.x - at.x, s.me.y - at.y) > SEAT_REACH + 2) return;
    s.r.led = "";
    s.r.into = id;
    // (their client gets in, a back seat — cars.ts's own checks; the wheel refused them)
    sync(s.q.uid, true);
  });
  room.on("law:book", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const q = room.state.players.get(String(m?.sid ?? ""));
    if (!me || !q || !onDuty(me)) return;
    const r = recs.get(q.uid);
    if (!r?.cuffedBy) return;
    const b = STATION.booking;
    const atDesk = me.level === lv(b.level) && Math.hypot(me.x - b.x, me.y - b.z) <= BOOK_REACH;
    const near =
      (q.level === me.level && Math.hypot(q.x - me.x, q.y - me.y) <= BOOK_REACH) ||
      // (brought to the station in a car's back: booked from there)
      (q.busy.startsWith("ride:") && Math.hypot(q.x - STATION.door.x, q.y - STATION.door.z) <= 30);
    const outside = me.level === 0 && Math.hypot(me.x - STATION.door.x, me.y - STATION.door.z) <= 30;
    if (!(atDesk && near) && !(outside && q.busy.startsWith("ride:") && near))
      return say(client.sessionId, "Book them at the station's desk.", "warn");
    book(r, q, me.name, me);
  });

  // ── the taser (F6a): from the station's locker on duty, aimed and pulled ──
  room.on("law:kit", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !onDuty(p)) return;
    const l = STATION.locker;
    if (p.level !== lv(l.level) || Math.hypot(p.x - l.x, p.y - l.z) > 2.6) return;
    p.held = "taser";
    p.heldAt = Date.now();
    const r = rec(p.uid, p.name);
    r.darts = TASER.darts;
    sync(p.uid, true);
    say(client.sessionId, "The taser: aim (right button), pull (left). Two cartridges.");
  });
  room.on("law:reload", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.held !== "taser") return;
    const r = rec(p.uid, p.name);
    if (r.darts >= TASER.darts) return;
    r.reloadAt = Date.now() + TASER.reload;
    sync(p.uid, true);
  });
  /** the nearest body along a ray within the taser's reach and cone: a player's or an NPC's */
  const along = (
    level: number,
    o: { x: number; y: number; z: number },
    d: { x: number; y: number; z: number },
    skip: string,
  ) => {
    let best: { t: number; sid?: string; npc?: string; x: number; y: number; z: number } | null = null;
    const test = (x: number, y: number, z: number, id: { sid?: string; npc?: string }) => {
      const t = (x - o.x) * d.x + (y - o.y) * d.y + (z - o.z) * d.z;
      if (t < 0.3 || t > TASER.range) return;
      const px = o.x + d.x * t;
      const py = o.y + d.y * t;
      const pz = o.z + d.z * t;
      const off = Math.hypot(px - x, py - y, (pz - z) * 0.6);
      if (off > 0.45 + t * TASER.cone) return;
      if (!best || t < best.t) best = { t, ...id, x: px, y: py, z: pz };
    };
    for (const q of room.state.players.values()) {
      if (q.sid === skip || q.downAt || q.hp <= 0 || !sameStreet(q.level, level)) continue;
      if (q.busy.startsWith("ride:") || q.busy.startsWith("drive:") || room.strike?.claims(q.sid)) continue;
      test(q.x, q.y, overFloor(q.level, q.z) + 1.0, { sid: q.sid });
    }
    for (const n of room.state.npcs.values()) {
      if (n.level !== level || n.car || !room.npcShots.some((s) => s.hittable(n.id))) continue;
      test(n.x, n.y, npcZ(n.level, n.x, n.y, n.z) + 1.0, { npc: n.id });
    }
    return best as { t: number; sid?: string; npc?: string; x: number; y: number; z: number } | null;
  };
  const tase = (
    by: { sid: string; x: number; y: number; level: number; name: string },
    o: { x: number; y: number; z: number },
    yaw: number,
    pitch: number,
    officer: Player | null,
  ) => {
    const now = Date.now();
    const d = { x: Math.cos(pitch) * Math.cos(yaw), y: Math.cos(pitch) * Math.sin(yaw), z: Math.sin(pitch) };
    const hit = along(by.level, o, d, by.sid);
    let at = { x: o.x + d.x * TASER.range, y: o.y + d.y * TASER.range, z: o.z + d.z * TASER.range };
    let who = "";
    if (hit && sees(by.level, o, { x: hit.x, y: hit.y, z: hit.z })) {
      at = { x: hit.x, y: hit.y, z: hit.z };
      if (hit.sid) {
        const q = room.state.players.get(hit.sid);
        if (q && !(q.admin && hasPower(q.powers, "unhurt"))) {
          const r = rec(q.uid, q.name);
          r.tased = now + TASER.drop;
          r.hands = false;
          q.fellAt = now;
          q.fellYaw = Math.atan2(q.y - by.y, q.x - by.x);
          q.gun = "";
          who = q.sid;
          room.fightAt.set(q.sid, now);
          // (F7a: tasing someone with no stars is a strike)
          if (officer && r.stars <= 0 && now - rec(officer.uid).strikeAt > REPEAT_MS * T) {
            rec(officer.uid).strikeAt = now;
            strike(officer, "tased someone with no warrant");
          }
          sync(q.uid, true);
        }
      } else if (hit.npc) {
        for (const s of room.npcShots) if (s.hittable(hit.npc)) s.stun?.(hit.npc, TASER.drop, by.x, by.y);
        who = hit.npc;
        if (officer && !hit.npc.startsWith("cop:") && now - rec(officer.uid).strikeAt > REPEAT_MS * T) {
          rec(officer.uid).strikeAt = now;
          strike(officer, "tased someone in town");
        }
      }
    }
    const msg = { sid: by.sid, ox: o.x, oy: o.y, oz: o.z, ...at, hit: who };
    for (const c of room.clients as WorldClient[]) {
      const q = room.state.players.get(c.sessionId);
      if (q && sameStreet(q.level, by.level) && Math.hypot(q.x - o.x, q.y - o.y) < 80) room.send(c, "law:dart", msg);
    }
  };
  room.on("law:tase", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.held !== "taser" || !onDuty(p) || p.downAt || p.fellAt || hooks.bound(p.sid)) return;
    const r = rec(p.uid, p.name);
    const now = Date.now();
    if (r.reloadAt && now >= r.reloadAt) {
      r.darts = TASER.darts;
      r.reloadAt = 0;
    }
    if (r.darts <= 0 || r.reloadAt || now - r.pullAt < TASER.every) return;
    const ox = Number(m?.ox);
    const oy = Number(m?.oy);
    const oz = Number(m?.oz);
    const yaw = Number(m?.yaw);
    const pitch = Number(m?.pitch);
    if (![ox, oy, oz, yaw, pitch].every(Number.isFinite)) return;
    if (Math.hypot(ox - p.x, oy - p.y) > 2) return;
    r.darts--;
    r.pullAt = now;
    tase(p, { x: ox, y: oy, z: oz }, yaw, Math.max(-1.2, Math.min(1.2, pitch)), p);
    sync(p.uid, true);
  });

  // ── NPC officers (F3a): fewer than two of us on duty, they fill in ──
  const copNear = (c: Cop) => {
    const st = STATION.door;
    return room.gridFor(0, 0).nearestOpen(st.x + (cops.indexOf(c) - 0.5) * 2.5, st.z + 2.5, 6) ?? { x: st.x, y: st.z };
  };
  const makeCop = (i: number): Cop => {
    const npc = new Npc();
    npc.id = `cop:${i}`;
    npc.kind = "folk";
    const st = STATION.door;
    const post = room.gridFor(0, 0).nearestOpen(st.x + (i - 0.5) * 2.5, st.z + 2.5, 6) ?? { x: st.x, y: st.z };
    Object.assign(npc, { x: post.x, y: post.y, z: 0, level: 0, a: ANIM.idle });
    npc.name = i === 0 ? "Officer Reis" : "Officer Lima";
    npc.role = "Police officer\x1fPolicial";
    npc.look = OFFICER_LOOK;
    npc.mood = "";
    room.state.npcs.set(npc.id, npc);
    return {
      npc,
      post,
      hp: 100,
      downUntil: 0,
      target: 0,
      pts: [],
      finding: false,
      wayAt: 0,
      hopAt: 0,
      taseAt: 0,
      cuffing: null,
      bookAt: 0,
    };
  };
  const dropCop = (c: Cop) => {
    room.state.npcs.delete(c.npc.id);
    const k = cops.indexOf(c);
    if (k >= 0) cops.splice(k, 1);
  };
  room.npcShots.push({
    hittable: (id) => {
      const c = cops.find((q) => q.npc.id === id);
      return !!c && c.downUntil <= Date.now();
    },
    hurt: (id, n, by) => {
      const c = cops.find((q) => q.npc.id === id);
      if (!c) return;
      c.hp -= n;
      const down = c.hp <= 0;
      hooks.crime("officer", by, { npc: id });
      if (down) {
        c.downUntil = Date.now() + 30_000;
        c.npc.act = "down";
        c.npc.actAt = Date.now();
        c.npc.a = ANIM.idle;
        c.npc.mood = "";
        c.pts = [];
        c.cuffing = null;
      }
    },
    stun: (id, ms) => {
      const c = cops.find((q) => q.npc.id === id);
      if (!c) return;
      c.downUntil = Date.now() + ms;
      c.npc.act = "down";
      c.npc.actAt = Date.now();
      c.pts = [];
    },
  });
  const goTo = (c: Cop, to: { x: number; y: number }, now: number) => {
    if (c.finding || now - c.wayAt < 1200) return;
    c.finding = true;
    c.wayAt = now;
    // (the navmesh's way; a land window not made in time, or none: straight at them)
    const late = new Promise<null>((res) => setTimeout(() => res(null), 2000));
    void Promise.race([room.waySoon(null, 0, { x: c.npc.x, y: c.npc.y }, to), late])
      .then((pts) => {
        c.pts = pts?.length ? pts : [to];
      })
      .catch(() => {
        c.pts = [to];
      })
      .finally(() => {
        c.finding = false;
      });
  };
  const stepCop = (c: Cop, dt: number, v: number) => {
    const n = c.npc;
    let left = v * dt;
    while (c.pts.length && left > 0) {
      const t = c.pts[0];
      const dx = t.x - n.x;
      const dy = t.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d <= left) {
        n.x = t.x;
        n.y = t.y;
        left -= d;
        c.pts.shift();
        continue;
      }
      n.x += (dx / d) * left;
      n.y += (dy / d) * left;
      n.yaw = faceByte(dx, dy, n.yaw);
      left = 0;
    }
    n.a = c.pts.length ? ANIM.walk : ANIM.idle;
    n.mood = c.pts.length && v > OFFICER_WALK * 1.5 ? "run" : "";
  };
  const thinkCop = (c: Cop, now: number) => {
    const n = c.npc;
    if (c.downUntil > now) return;
    if (c.downUntil && now >= c.downUntil) {
      c.downUntil = 0;
      if (c.hp <= 0) {
        // (downed: back at their post a while later, whole)
        c.hp = 100;
        const at = copNear(c);
        Object.assign(n, { x: at.x, y: at.y });
      }
      n.act = "";
    }
    // the one to go after: the wanted nearest them (their circle's middle; on them once seen)
    let best: { r: Rec; p: Player; d: number } | null = null;
    for (const r of recs.values()) {
      if (r.stars <= 0 || r.jail) continue;
      if (r.cuffedBy && r.cuffedBy !== n.id) continue;
      const p = playerOf(r.uid);
      if (!p || p.level !== 0) continue;
      const d = Math.hypot(p.x - n.x, p.y - n.y);
      if (!best || d < best.d) best = { r, p, d };
    }
    if (!best) {
      c.target = 0;
      c.cuffing = null;
      const home = c.post;
      const far = Math.hypot(n.x - home.x, n.y - home.y);
      // (far off: driven back — the ride skipped, as the chase's is; near, walked)
      if (far > 60) {
        Object.assign(n, { x: home.x, y: home.y });
        c.pts = [];
      } else if (far > 1.5 && !c.pts.length) goTo(c, home, now);
      return;
    }
    const { r, p, d } = best;
    c.target = r.uid;
    // cuffed by them: taken in after a moment (the car ride's skipped: F3a's fill-in)
    if (r.cuffedBy === n.id) {
      if (!c.bookAt) c.bookAt = now + 3500 * T;
      if (now >= c.bookAt) {
        c.bookAt = 0;
        book(r, p, n.name, undefined);
      }
      return;
    }
    // far: dropped off near them by a car (the chase's drive skipped), out of their sight
    if (d > 70 && now - c.hopAt > 6000) {
      c.hopAt = now;
      const a = Math.atan2(n.y - p.y, n.x - p.x);
      const at = room.gridFor(0, 0).nearestOpen(p.x + Math.cos(a) * 35, p.y + Math.sin(a) * 35, 10);
      if (at) {
        Object.assign(n, { x: at.x, y: at.y });
        c.pts = [];
      }
    }
    const eye = { x: n.x, y: n.y, z: npcZ(0, n.x, n.y, 0) + EYE };
    const seen = d < OFFICER_SEES && sees(0, eye, eyes(p.level, p.x, p.y, p.z));
    const helpless = !!p.downAt || r.hands || r.tased > now;
    if (seen && d < CUFF_REACH + 0.3 && helpless) {
      c.pts = [];
      n.yaw = faceByte(p.x - n.x, p.y - n.y, n.yaw);
      if (!c.cuffing || c.cuffing.uid !== r.uid) c.cuffing = { uid: r.uid, until: now + CUFF_MS * T };
      else if (now >= c.cuffing.until) {
        c.cuffing = null;
        cuffDone(r, p, n.id);
      }
      return;
    }
    c.cuffing = null;
    // in reach and not giving up: tased (they hit two in three)
    if (seen && d < TASER.range - 1.5 && !helpless && now - c.taseAt > 3500) {
      c.taseAt = now;
      const o = { x: n.x, y: n.y, z: npcZ(0, n.x, n.y, 0) + 1.3 };
      const tz = overFloor(p.level, p.z) + 1.0;
      const miss = Math.random() < 0.33 ? (Math.random() - 0.5) * 0.5 : 0;
      const yaw = Math.atan2(p.y - n.y, p.x - n.x) + miss;
      const pitch = Math.atan2(tz - o.z, d);
      n.yaw = faceByte(p.x - n.x, p.y - n.y, n.yaw);
      tase({ sid: n.id, x: n.x, y: n.y, level: 0, name: n.name }, o, yaw, pitch, null);
      if (Math.random() < 0.25) {
        n.say = "Police! Hands up!";
        n.sayAt = now;
      }
      return;
    }
    if (d > 1.4) goTo(c, { x: p.x, y: p.y }, now);
  };

  const cuffTick = (now: number) => {
    for (const [uid, k] of cuffing) {
      const r = recs.get(uid);
      const q = playerOf(uid);
      const me = room.state.players.get(k.by);
      if (!r || !q || !me || r.cuffedBy || Math.hypot(q.x - me.x, q.y - me.y) > CUFF_REACH + 0.8) {
        cuffing.delete(uid);
        continue;
      }
      if (now >= k.until) {
        cuffing.delete(uid);
        if (r.stars > 0 && (q.downAt || r.hands || r.tased > now)) cuffDone(r, q, k.by);
      }
    }
  };

  const lawTick = (now: number) => {
    // the calls being made: done, or stopped (the caller hurt or down, the suspect on them)
    for (const pd of pending) {
      if (pd.done) continue;
      const suspect = playerOf(pd.uid);
      for (const c of [...pd.callers]) {
        const w = room.npcMind?.where(c.key);
        const stopped =
          !w ||
          w.down ||
          (suspect && suspect.level === w.level && Math.hypot(suspect.x - w.x, suspect.y - w.y) < CALL_STOPPED);
        if (stopped) {
          room.npcMind?.phoneOff(c.key);
          pd.callers.splice(pd.callers.indexOf(c), 1);
          continue;
        }
        if (now >= c.until) {
          report(pd, c.name);
          break;
        }
      }
      if (!pd.done && pd.alarm && now >= pd.alarm.at) report(pd, pd.alarm.name);
      if (!pd.done && now > pd.until && !pd.callers.length && !pd.alarm) pd.done = true;
    }
    for (let i = pending.length - 1; i >= 0; i--)
      if (pending[i].done && now - pending[i].at > 60_000) pending.splice(i, 1);

    const cops0 = officers();
    for (const r of recs.values()) {
      const p = playerOf(r.uid);
      // in the cell: kept there till their time's up
      if (r.jail) {
        if (now >= r.jail) release(r, p);
        else if (p && !inCell(p)) putIn(p);
        if (p) sync(r.uid);
        continue;
      }
      if (r.tased && now >= r.tased) {
        r.tased = 0;
        if (p) p.fellAt = 0;
      }
      if (r.reloadAt && now >= r.reloadAt) {
        r.reloadAt = 0;
        r.darts = TASER.darts;
      }
      if (r.cuffedBy) {
        // (their officer gone or off duty, the lead lost, too long: the cuffs off)
        const by = room.state.players.get(r.cuffedBy);
        const npcBy = cops.some((c) => c.npc.id === r.cuffedBy);
        if ((!by && !npcBy) || (by && !onDuty(by)) || now - r.cuffedAt > CUFF_MAX_MS) {
          r.cuffedBy = "";
          r.led = "";
          r.into = "";
        } else if (r.led && by && p && Math.hypot(p.x - by.x, p.y - by.y) > LEAD_LOST) r.led = "";
        if (r.into && p?.busy.startsWith("ride:")) r.into = "";
      }
      if (r.stars > 0 && p && !r.cuffedBy) {
        // an officer sees them: the circle on them
        const at = eyes(p.level, p.x, p.y, p.z);
        const seenBy =
          cops0.some(
            (o) =>
              o.uid !== p.uid &&
              sameStreet(o.level, p.level) &&
              Math.hypot(o.x - p.x, o.y - p.y) <= OFFICER_SEES &&
              sees(p.level, eyes(o.level, o.x, o.y, o.z), at),
          ) ||
          cops.some(
            (c) =>
              c.downUntil <= now &&
              c.npc.level === p.level &&
              Math.hypot(c.npc.x - p.x, c.npc.y - p.y) <= OFFICER_SEES &&
              sees(p.level, { x: c.npc.x, y: c.npc.y, z: npcZ(0, c.npc.x, c.npc.y, 0) + EYE }, at),
          );
        if (seenBy) {
          r.cx = p.x;
          r.cy = p.y;
          r.level = p.level;
          r.seenAt = now;
        } else if (
          !inCircle(r, p) ? now - r.seenAt > lostAfter(r.stars) * T : now - r.seenAt > searchAfter(r.stars) * T
        ) {
          clear(r);
        }
      }
      if (p) sync(r.uid);
    }
    // NPC officers: there while fewer than two of us are on duty
    const want = cops0.length < NPC_OFFICERS_UNDER && !copsOff() ? NPC_OFFICERS : 0;
    while (cops.length < want) cops.push(makeCop(cops.length));
    while (cops.length > want) {
      const c = cops[cops.length - 1];
      if (c.target) break;
      dropCop(c);
    }
    for (const c of cops) thinkCop(c, now);
    for (const [id, q] of plates) {
      const v = room.state.vehicles.get(id);
      if (v) {
        q.x = Math.round(v.x);
        q.y = Math.round(v.z);
      } else if (now - q.at > 15 * 60_000) plates.delete(id);
    }
    pushBoard();
  };

  return {
    tick(dt, now) {
      cuffTick(now);
      for (const c of cops) if (c.downUntil <= now && !c.cuffing) stepCop(c, dt, c.target ? OFFICER_RUN : OFFICER_WALK);
      if (now - thinkAt >= 500) {
        thinkAt = now;
        lawTick(now);
      }
    },
    join(client, p) {
      const r = recs.get(p.uid);
      room.send(client, "law:board", { ...board(), plates: [] });
      if (!r) return;
      r.sent = "";
      // (back in while in the cell: in it again)
      if (r.jail && Date.now() < r.jail) setTimeout(() => room.state.players.get(client.sessionId) && putIn(p), 1500);
      sync(p.uid, true);
    },
    leave(_client, p) {
      const r = recs.get(p.uid);
      if (!r) return;
      // (an officer gone: their suspects' cuffs off; their own lead let go)
      for (const q of recs.values()) {
        if (q.cuffedBy === p.sid) q.cuffedBy = "";
        if (q.led === p.sid) q.led = "";
      }
      r.hands = false;
      r.tased = 0;
      r.cuffedBy = "";
      r.led = "";
    },
    dispose() {
      room.law = null;
      if (room.transport) room.transport.onStolen = null;
      for (const c of [...cops]) dropCop(c);
    },
  };
});
