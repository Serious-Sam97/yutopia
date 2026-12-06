// (plan 169 phase 4, F1a) The townspeople offend: work for an officer with no criminal online. Every few minutes,
// for an officer on duty and not far from them, one of the town's own gets up to something (shared law.ts OFFENCES:
// a brawl, a shoplifter, a hold-up, a wanted face, a vandal, a trespasser) — a call on the board, a suspect on the
// street. An officer near and they answer by their temper (shared temperBy: give up, run, fight); they can be tased,
// cuffed, led, driven in and booked as a player is, and paid for by their stars. Nothing is laid with nobody on duty.
//
// The suspect is an Npc ("sus:<n>") whose `act` says how they stand (the client's NPC acts): "hands" up, "down",
// "cuffed" (its `actWith` whoever leads them), the offence's own. The law's messages (law:cuff, law:lead, law:seat,
// law:book, law:uncuff) come here first when their `sid` is one of ours (`take`).

import { ANIM } from "@yutopia/shared";
import { STATION } from "@yutopia/shared/grounds";
import {
  ARREST,
  BOOK_ACT_MS,
  BOOK_REACH,
  type CallEnd,
  CRIMES,
  type CrimeKind,
  CUFF_MS,
  CUFF_REACH,
  type ForceOn,
  type Found,
  type LawCall,
  LIFE,
  OFFENCES,
  OFFICER_WALK,
  type Offence,
  offenceBy,
  plateFor,
  SEAT_REACH,
  sheetCharges,
  type Temper,
  temperBy,
  WARNING_REACH,
} from "@yutopia/shared/law";
import { Npc, type Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";

/** What features/law.ts hands over: its own clocks' scale, who's on duty, a call made and closed, a booking put on
 *  the record and paid, an officer's body act, a word to them, where a spot is, whether it's night. */
export interface LifeDeps {
  T: number;
  onDuty(p: Player): boolean;
  officers(): Player[];
  whereIs(x: number, y: number): string;
  call(o: Omit<LawCall, "id" | "at" | "where" | "state" | "takers" | "priority">): LawCall;
  endCall(id: string, end: CallEnd): void;
  /** `since`: wanted from then; `shot`: an officer's bullet in them on the way */
  booked(
    name: string,
    charges: CrimeKind[],
    stars: number,
    officer: Player,
    since: number,
    shot: boolean,
    /** (phase 10) charges the officer ticked that weren't true; what the search found */
    wrong?: CrimeKind[],
    found?: Found[],
  ): void;
  act(p: Player, what: string, withSid: string, ms: number): void;
  say(sid: string, en: string, pt: string, tone?: "info" | "warn"): void;
  night(): boolean;
  /** the station's ground storey, the cell's spots on it */
  inside(): number;
  cellAt(i: number): { x: number; y: number };
}
export interface Suspect {
  id: string;
  npc: Npc;
  kind: Offence;
  crime: CrimeKind;
  stars: number;
  call: string;
  /** "at" it, hands "up", on the "run", in a "fight", "down", "cuffed", in the "cell"; (phase 7) at the wheel:
   *  "drive" */
  state: "at" | "up" | "run" | "fight" | "down" | "cuffed" | "cell" | "drive";
  temper: Temper | "";
  bornAt: number;
  /** on the run since; their way; asking for one; asked at; down till; out of the cell at */
  ranAt: number;
  pts: { x: number; y: number }[];
  finding: boolean;
  wayAt: number;
  until: number;
  /** being cuffed (by whom, done at), led (whose sid), to be seated in a car (its object's id), booked */
  cuffing: { by: string; until: number } | null;
  led: string;
  into: string;
  vid: string;
  booking: { by: string; until: number; charges?: CrimeKind[] | null } | null;
  booking0?: CrimeKind[] | null;
  /** the other one there: a brawl's second, a hold-up's victim (gone when it's over) */
  other: Npc | null;
  shoves: number;
  shoveAt: number;
  /** tased or shot down by an officer at some point (phase 6's clean arrest) */
  forced: boolean;
  /** (phase 6) an officer's bullet in them (no clean arrest); a warning shot heard already */
  shot: boolean;
  warned: boolean;
  /** (phase 5) searched: what was on them; being searched (by whom, done at) */
  found: Found[] | null;
  searching: { by: string; until: number } | null;
}
export interface LawLife {
  /** one of ours? */
  on(id: unknown): boolean;
  /** a law message about one of ours: true if taken */
  take(
    kind: "cuff" | "uncuff" | "lead" | "seat" | "book" | "search",
    client: WorldClient,
    m: { sid?: unknown; car?: unknown },
  ): boolean;
  tick(dt: number, now: number): void;
  /** (phase 10) one of ours on the booking sheet: what's true of them */
  sheet(id: string): { name: string; stars: number; charges: CrimeKind[]; found: Found[] } | null;
  /** (the timer's; the tests') an offence laid for `officer`, at a spot if given */
  spawn(kind: Offence, officer: Player, at?: { x: number; y: number }): Suspect | null;
  all(): Suspect[];
  /** (phase 5) "Stop! Police!" from `officer`: those at something within earshot answer; a runner tackled: down,
   *  stiff `ms` */
  order(officer: Player): void;
  tackled(id: string, ms: number): void;
  /** (phase 6) one of ours as force meets them (null: not ours); a warning shot of `officer`'s heard */
  force(id: string): ForceOn | null;
  /** (phase 7) one at the wheel told out of the car by `officer` (their stop's call theirs now): they answer on
   *  foot — false: not one of ours at a wheel; let go with a word or a ticket: off they drive, out of it */
  afoot(id: string, officer: Player, call: string): boolean;
  letGo(id: string): void;
  warned(officer: Player): void;
  dispose(): void;
}

const NAMES = [
  "Dario Pinho",
  "Lena Voss",
  "Caio Brandt",
  "Mara Quill",
  "Jonas Ferraz",
  "Ivy Marlow",
  "Tito Salgado",
  "Nora Beck",
  "Raul Tavora",
  "Sage Dunn",
  "Breno Catão",
  "Ada Pryce",
  "Hugo Leal",
  "Rhea Stone",
  "Otto Moura",
  "June Ferro",
];
const TOPS: [string, string, string][] = [
  ["#8a2f2a", "red", "vermelha"],
  ["#2f4a7a", "blue", "azul"],
  ["#3d5a3a", "green", "verde"],
  ["#d0c8b8", "pale", "clara"],
  ["#262626", "black", "preta"],
  ["#b88a2e", "yellow", "amarela"],
  ["#6b4a7a", "purple", "roxa"],
  ["#7a5a3c", "brown", "marrom"],
];
const SKINS = ["#f0c8a0", "#d9a877", "#a8693f", "#7a4a2a", "#5a3620"];
const HAIRS = ["crew", "short", "bob", "long"];
const HAIR_COLOURS = ["#1c1410", "#3a2616", "#6b4a2a", "#a88a5a", "#8a8a8a"];
const yawByte = (dx: number, dy: number, was: number) =>
  Math.abs(dx) + Math.abs(dy) < 1e-6 ? was : Math.round((Math.atan2(dy, dx) / (Math.PI * 2)) * 256) & 255;
const pick = <X>(list: readonly X[], r: number): X => list[Math.min(list.length - 1, Math.floor(r * list.length))];

export function lawLife(room: WorldRoom, D: LifeDeps): LawLife {
  const T = D.T;
  const all = new Map<string, Suspect>();
  let seq = 0;
  let nextAt = 0;
  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);

  const person = (id: string, name: string, x: number, y: number, top: string, r: number) => {
    const npc = new Npc();
    npc.id = id;
    npc.kind = "folk";
    Object.assign(npc, { x, y, z: 0, level: 0, a: ANIM.idle, yaw: Math.floor(r * 256) & 255 });
    npc.name = name;
    npc.role = "";
    npc.mood = "";
    npc.look = JSON.stringify({
      gender: r < 0.6 ? "masculine" : "feminine",
      skin: pick(SKINS, (r * 7) % 1),
      hair: pick(HAIRS, (r * 13) % 1),
      hairColor: pick(HAIR_COLOURS, (r * 17) % 1),
      topColor: top,
      gait: "brisk",
    });
    room.state.npcs.set(id, npc);
    return npc;
  };
  const setAct = (n: Npc, act: string, withWho = "") => {
    if (n.act === act && n.actWith === withWho) return;
    n.act = act;
    n.actAt = act ? Date.now() : 0;
    n.actWith = withWho;
  };

  /** (phase 7) one at the wheel: a town car with nobody's name on it, not far, driven off by plan 143's driver */
  const atWheel = (kind: Offence, officer: Player): Suspect | null => {
    const drivers = room.npcDrivers;
    const cars = (room.carSeat?.orderable() ?? [])
      // (a townsperson's own car: not the town's plough, a bus, a lorry, a tractor)
      .filter((c) => !/plough|plow|bus|truck|lorry|tractor|fork|snowmobile|kart|bike/.test(`${c.model} ${c.id}`))
      .map((c) => ({ c, d: Math.hypot(c.x - officer.x, c.y - officer.y) }))
      .filter((q) => q.d > 40 && q.d < 320)
      .sort((a, b) => a.d - b.d);
    if (!drivers || !cars.length) return null;
    const r = Math.random();
    const car = cars[Math.floor(r * Math.min(3, cars.length))].c;
    const id = `sus:${++seq}`;
    const [top, ten, tpt] = pick(TOPS, (r * 29) % 1);
    const name = pick(NAMES, (r * 31) % 1);
    const npc = person(id, name, car.x, car.y, top, r);
    const v = drivers.start(id, car.id, { k: "cruise", roads: null });
    if (!v) {
      room.state.npcs.delete(id);
      return null;
    }
    npc.car = v.id;
    npc.seat = 0;
    const o = OFFENCES[kind];
    const stars = CRIMES[o.crime].stars;
    const plate = plateFor(car.id, String(v.plate ?? ""));
    const call = D.call({
      kind: o.crime,
      uid: 0,
      npc: id,
      name,
      stars,
      x: Math.round(car.x),
      y: Math.round(car.y),
      level: 0,
      by: "A passer-by\x1fAlguém que passava",
      known:
        kind === "drunk"
          ? `driving all over the road, plate ${plate}\x1fdirigindo em zigue-zague, placa ${plate}`
          : `driven off just now, plate ${plate}; ${ten} top\x1flevado agora há pouco, placa ${plate}; blusa ${tpt}`,
    });
    const s: Suspect = {
      id,
      npc,
      kind,
      crime: o.crime,
      stars,
      call: call.id,
      state: "drive",
      temper: "",
      bornAt: Date.now(),
      ranAt: 0,
      pts: [],
      finding: false,
      wayAt: 0,
      until: 0,
      cuffing: null,
      led: "",
      into: "",
      vid: "",
      booking: null,
      other: null,
      shoves: 0,
      shoveAt: 0,
      forced: false,
      shot: false,
      warned: false,
      found: null,
      searching: null,
    };
    all.set(id, s);
    return s;
  };
  const spawn: LawLife["spawn"] = (kind, officer, at) => {
    if (kind === "stolencar" || kind === "drunk") return atWheel(kind, officer);
    const o = OFFENCES[kind];
    const r = Math.random();
    let spot = at;
    if (!spot) {
      // (out on the street, a walk or a short drive off: a few tries for open ground)
      const g = room.gridFor(0, 0);
      for (let i = 0; i < 6 && !spot; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = LIFE.far[0] + Math.random() * (LIFE.far[1] - LIFE.far[0]);
        spot = g.nearestOpen(officer.x + Math.cos(a) * d, officer.y + Math.sin(a) * d, 8) ?? undefined;
      }
    }
    if (!spot) return null;
    const id = `sus:${++seq}`;
    const [top, ten, tpt] = pick(TOPS, (r * 29) % 1);
    const name = pick(NAMES, (r * 31) % 1);
    const npc = person(id, name, spot.x, spot.y, top, r);
    const stars = CRIMES[o.crime].stars;
    let other: Npc | null = null;
    if (kind === "brawl" || kind === "holdup") {
      const a = Math.random() * Math.PI * 2;
      other = person(
        `${id}:b`,
        pick(NAMES, (r * 37 + 0.4) % 1),
        spot.x + Math.cos(a) * 1.1,
        spot.y + Math.sin(a) * 1.1,
        pick(TOPS, (r * 41 + 0.5) % 1)[0],
        (r + 0.37) % 1,
      );
      // (face to face)
      npc.yaw = yawByte(other.x - npc.x, other.y - npc.y, npc.yaw);
      other.yaw = yawByte(npc.x - other.x, npc.y - other.y, other.yaw);
      setAct(other, kind === "brawl" ? "brawl" : "hands", id);
    }
    setAct(npc, o.act, other?.id ?? "");
    const call = D.call({
      kind: o.crime,
      uid: 0,
      npc: id,
      name,
      stars,
      x: Math.round(spot.x),
      y: Math.round(spot.y),
      level: 0,
      by: other && kind === "holdup" ? other.name : "A passer-by\x1fAlguém que passava",
      known: `${ten} top, on foot${o.armed ? ", armed" : ""}\x1fblusa ${tpt}, a pé${o.armed ? ", armado" : ""}`,
    });
    const s: Suspect = {
      id,
      npc,
      kind,
      crime: o.crime,
      stars,
      call: call.id,
      state: "at",
      temper: "",
      bornAt: Date.now(),
      ranAt: 0,
      pts: [],
      finding: false,
      wayAt: 0,
      until: 0,
      cuffing: null,
      led: "",
      into: "",
      vid: "",
      booking: null,
      other,
      shoves: 0,
      shoveAt: 0,
      forced: false,
      shot: false,
      warned: false,
      found: null,
      searching: null,
    };
    all.set(id, s);
    return s;
  };
  const dropOther = (s: Suspect) => {
    if (s.other) room.state.npcs.delete(s.other.id);
    s.other = null;
  };
  const unseat = (s: Suspect) => {
    if (s.vid) room.npcCars?.unseat(s.vid, s.id);
    s.vid = "";
    s.npc.car = "";
    s.npc.seat = -1;
  };
  const gone = (s: Suspect, end: CallEnd | null) => {
    if (end) D.endCall(s.call, end);
    if (s.state === "drive") room.npcDrivers?.leave(s.id);
    unseat(s);
    dropOther(s);
    room.state.npcs.delete(s.id);
    all.delete(s.id);
  };

  // ── shot or tased (features/arms.ts, the law's taser): down, and no more fight in them ──
  /** what's true of one of ours: what they did, and a gun found on them */
  const truthOf = (s: Suspect): CrimeKind[] =>
    s.found?.includes("gun") && s.crime !== "holdup" ? [s.crime, "armed"] : [s.crime];
  const shots: WorldRoom["npcShots"][number] = {
    hittable: (id) => {
      const s = all.get(id);
      return !!s && s.state !== "cell" && s.state !== "drive" && !s.vid;
    },
    hurt: (id) => {
      const s = all.get(id);
      if (!s) return;
      s.forced = true;
      s.shot = true;
      fall(s, 20_000);
    },
    stun: (id, ms) => {
      const s = all.get(id);
      if (!s) return;
      s.forced = true;
      fall(s, Math.max(ms, LIFE.down));
    },
  };
  room.npcShots.push(shots);
  const fall = (s: Suspect, ms: number) => {
    if (s.state === "cuffed") return;
    s.state = "down";
    s.until = Date.now() + ms * T;
    s.pts = [];
    s.led = "";
    s.npc.a = ANIM.idle;
    s.npc.mood = "";
    setAct(s.npc, "down");
    dropOther(s);
  };

  // ── moving ──
  const goTo = (s: Suspect, to: { x: number; y: number }, now: number) => {
    if (s.finding || now - s.wayAt < 1500) return;
    s.finding = true;
    s.wayAt = now;
    const late = new Promise<null>((res) => setTimeout(() => res(null), 2000));
    void Promise.race([room.waySoon(null, 0, { x: s.npc.x, y: s.npc.y }, to), late])
      .then((pts) => {
        s.pts = pts?.length ? pts : [to];
      })
      .catch(() => {
        s.pts = [to];
      })
      .finally(() => {
        s.finding = false;
      });
  };
  const step = (s: Suspect, dt: number, v: number) => {
    const n = s.npc;
    let left = v * dt;
    while (s.pts.length && left > 0) {
      const t = s.pts[0];
      const dx = t.x - n.x;
      const dy = t.y - n.y;
      const d = Math.hypot(dx, dy);
      if (d <= left) {
        n.x = t.x;
        n.y = t.y;
        left -= d;
        s.pts.shift();
        continue;
      }
      n.x += (dx / d) * left;
      n.y += (dy / d) * left;
      n.yaw = yawByte(dx, dy, n.yaw);
      left = 0;
    }
    n.a = s.pts.length ? ANIM.walk : ANIM.idle;
    n.mood = s.pts.length && v > OFFICER_WALK * 1.5 ? "run" : "";
  };
  /** the officer nearest them, on their street */
  const nearest = (s: Suspect) => {
    let best: Player | null = null;
    let bd = Infinity;
    for (const o of D.officers()) {
      if (o.level !== s.npc.level) continue;
      const d = Math.hypot(o.x - s.npc.x, o.y - s.npc.y);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best ? { o: best, d: bd } : null;
  };
  const away = (s: Suspect, from: { x: number; y: number }, now: number) => {
    const n = s.npc;
    const d = Math.hypot(n.x - from.x, n.y - from.y) || 1;
    // (a little off the straight line, so a chase turns)
    const a = Math.atan2(n.y - from.y, n.x - from.x) + Math.sin(now / 3100 + seq) * 0.7;
    const to = room.gridFor(0, 0).nearestOpen(n.x + Math.cos(a) * 60, n.y + Math.sin(a) * 60, 10);
    goTo(s, to ?? { x: n.x + ((n.x - from.x) / d) * 40, y: n.y + ((n.y - from.y) / d) * 40 }, now);
  };

  /** an officer's here, or has called out: how they take it — by what's in the officer's hand, how many they are */
  const answer = (s: Suspect, o: Player, now: number) => {
    const n = s.npc;
    const shown = o.held === "taser" || !!o.gun;
    const many = D.officers().filter((q) => q.level === n.level && Math.hypot(q.x - n.x, q.y - n.y) < 25).length;
    s.temper = temperBy(Math.random(), s.kind, shown, many);
    // (a brawl's other one, a hold-up's victim: off, out of it)
    dropOther(s);
    if (s.temper === "comply") {
      s.state = "up";
      n.yaw = yawByte(o.x - n.x, o.y - n.y, n.yaw);
      setAct(n, "hands");
    } else if (s.temper === "run") {
      s.state = "run";
      s.ranAt = now;
      setAct(n, "");
    } else {
      s.state = "fight";
      s.ranAt = now;
      setAct(n, OFFENCES[s.kind].armed ? "draw" : "", o.sid);
    }
  };
  const tick: LawLife["tick"] = (dt, now) => {
    const officers = D.officers();
    // ── one laid, now and then, for someone on duty ──
    if (!officers.length) nextAt = 0;
    else if (!nextAt) nextAt = now + (LIFE.every[0] * 0.5 + Math.random() * LIFE.every[0]) * T;
    else if (now >= nextAt) {
      nextAt = now + (LIFE.every[0] + Math.random() * (LIFE.every[1] - LIFE.every[0])) * T;
      const out = officers.filter((o) => o.level === 0);
      if (out.length && all.size < LIFE.alive && process.env.YUTOPIA_LAW_LIFE !== "0")
        spawn(offenceBy(Math.random(), D.night()), out[Math.floor(Math.random() * out.length)]);
    }
    for (const s of [...all.values()]) {
      const n = s.npc;
      // ── in the cell: their time sat, then gone ──
      if (s.state === "cell") {
        if (now >= s.until) gone(s, null);
        continue;
      }
      // ── being booked ──
      if (s.booking) {
        if (now < s.booking.until) continue;
        const by = room.state.players.get(s.booking.by);
        s.booking0 = s.booking.charges ?? null;
        s.booking = null;
        if (!by || !D.onDuty(by)) continue;
        D.act(by, "", "", 0);
        const sheet = sheetCharges(s.booking0, truthOf(s));
        s.booking0 = null;
        D.booked(n.name, sheet.stick, s.stars, by, s.bornAt, s.shot, sheet.wrong, s.found ?? []);
        D.endCall(s.call, "arrest");
        s.state = "cell";
        s.led = "";
        s.until = now + LIFE.cell * s.stars * T;
        const c = D.cellAt(all.size);
        Object.assign(n, { x: c.x, y: c.y, level: D.inside(), a: ANIM.idle, mood: "" });
        setAct(n, "");
        continue;
      }
      // ── being cuffed: the officer by them still, then on ──
      if (s.cuffing) {
        const by = room.state.players.get(s.cuffing.by);
        if (!by || by.level !== n.level || Math.hypot(by.x - n.x, by.y - n.y) > CUFF_REACH + 1) {
          s.cuffing = null;
          if (by) D.act(by, "", "", 0);
        } else if (now >= s.cuffing.until) {
          s.cuffing = null;
          s.state = "cuffed";
          s.pts = [];
          setAct(n, "cuffed");
          D.act(by, "", "", 0);
        }
        continue;
      }
      if (s.state === "cuffed") {
        if (s.searching && now >= s.searching.until) {
          const by = room.state.players.get(s.searching.by);
          s.searching = null;
          s.found =
            s.kind === "holdup" ? ["gun"] : s.kind === "shoplift" ? ["goods"] : s.kind === "vandal" ? ["can"] : [];
          if (by) {
            D.act(by, "", "", 0);
            const c = clientOf(by.sid);
            if (c) room.send(c, "law:found", { sid: s.id, name: n.name, found: s.found });
          }
        }
        if (s.searching) continue;
        cuffedTick(s, dt, now);
        continue;
      }
      if (s.state === "down") {
        // (up again: no more fight in them — hands up)
        if (now >= s.until) {
          s.state = "up";
          setAct(n, "hands");
        }
        continue;
      }
      if (s.state === "drive") {
        // (at the wheel: where the car is; put out of it some other way — jacked, the water — on foot and off;
        // nobody after them in their time: gone, the car left where it is)
        const w = room.npcDrivers?.where(s.id);
        if (!w) {
          n.car = "";
          n.seat = -1;
          s.state = "run";
          s.ranAt = now;
          continue;
        }
        n.x = w.x;
        n.y = w.z;
        if (now - s.bornAt > LIFE.wait * 2 * T && !D.officers().some((o) => Math.hypot(o.x - w.x, o.y - w.z) < 120))
          gone(s, "gone");
        continue;
      }
      const near = nearest(s);
      if (s.state === "at") {
        if (now - s.bornAt > LIFE.wait * T) {
          gone(s, "gone");
          continue;
        }
        // (an officer right on them: they answer unasked — else at "Stop! Police!", `order`)
        if (near && near.d <= LIFE.near) answer(s, near.o, now);
        continue;
      }
      if (s.state === "up") {
        // (left standing with their hands up and nobody about: they slip off)
        if (!near || near.d > LIFE.lost) gone(s, "gone");
        continue;
      }
      if (s.state === "run") {
        if (!near || near.d > LIFE.lost) {
          gone(s, "gone");
          continue;
        }
        const tired = now - s.ranAt > LIFE.wind * T;
        // (winded and the officer on them: they give up)
        if (tired && near.d < 2.5) {
          s.state = "up";
          s.pts = [];
          n.a = ANIM.idle;
          n.mood = "";
          setAct(n, "hands");
          continue;
        }
        if (s.pts.length < 2) away(s, near.o, now);
        step(s, dt, tired ? OFFICER_WALK : LIFE.run);
        continue;
      }
      if (s.state === "fight") {
        if (!near || near.d > LIFE.lost) {
          gone(s, "gone");
          continue;
        }
        const o = near.o;
        n.yaw = yawByte(o.x - n.x, o.y - n.y, n.yaw);
        if (OFFENCES[s.kind].armed) {
          // (a gun on the officer: a few seconds of it, then they bolt)
          if (now - s.ranAt > 6000 * T) {
            s.state = "run";
            s.ranAt = now;
            setAct(n, "");
          }
          continue;
        }
        // (at the officer: a shove that puts them on the ground — twice, then off)
        if (near.d > 1.3) {
          s.pts = [{ x: o.x, y: o.y }];
          step(s, dt, LIFE.run * 0.8);
        } else if (now - s.shoveAt > 2500 * T) {
          s.shoveAt = now;
          s.shoves++;
          o.fellAt = now;
          o.fellYaw = Math.atan2(o.y - n.y, o.x - n.x);
          room.fightAt.set(o.sid, now);
          if (s.shoves >= 2) {
            s.state = "run";
            s.ranAt = now;
          }
        }
      }
    }
  };
  /** cuffed: led at an officer's back, waiting by a car for it to move, sat in it, or stood where they were left */
  const cuffedTick = (s: Suspect, dt: number, now: number) => {
    const n = s.npc;
    // ── in the car while it's out on the road; parked again: out beside it ──
    if (s.vid) {
      const v = room.state.vehicles.get(s.vid);
      if (v) {
        n.x = v.x;
        n.y = v.z;
        return;
      }
      const at = { x: n.x, y: n.y };
      unseat(s);
      s.into = "";
      const open = room.gridFor(0, 0).nearestOpen(at.x + 1.6, at.y + 1.6, 6) ?? at;
      Object.assign(n, { x: open.x, y: open.y, level: 0, a: ANIM.idle });
      setAct(n, "cuffed");
      return;
    }
    if (s.into) {
      const v = room.npcCars?.liveOf(s.into);
      if (v) {
        // (the car's off: in the back — the right rear, else the left)
        const seats = room.npcCars?.seats(v.id) ?? [];
        const i = [3, 2, 1].find((k) => k < seats.length && !seats[k]);
        if (i !== undefined && room.npcCars?.seat(v.id, i, s.id)) {
          s.vid = v.id;
          n.car = v.id;
          n.seat = i;
          setAct(n, "cuffed");
        }
      }
      return;
    }
    const by = s.led ? room.state.players.get(s.led) : undefined;
    if (!by || !D.onDuty(by)) {
      s.led = "";
      n.a = ANIM.idle;
      setAct(n, "cuffed");
      return;
    }
    // (through a door with their officer: the floor changes with them)
    if (by.level !== n.level) {
      Object.assign(n, { level: by.level, x: by.x, y: by.y });
      return;
    }
    const dx = by.x - n.x;
    const dy = by.y - n.y;
    const d = Math.hypot(dx, dy);
    if (d > 12) {
      s.led = "";
      setAct(n, "cuffed");
      return;
    }
    if (d > 0.9) {
      const k = Math.min(d - 0.8, Math.max(OFFICER_WALK, d * 2.2) * dt);
      n.x += (dx / d) * k;
      n.y += (dy / d) * k;
      n.yaw = yawByte(dx, dy, n.yaw);
      n.a = ANIM.walk;
    } else n.a = ANIM.idle;
    void now;
  };

  // ── an officer's hands on one of ours ──
  const take: LawLife["take"] = (kind, client, m) => {
    const s = all.get(String(m?.sid ?? ""));
    if (!s) return false;
    const me = room.state.players.get(client.sessionId);
    if (!me || !D.onDuty(me) || s.state === "cell" || s.booking) return true;
    const n = s.npc;
    const d = me.level === n.level ? Math.hypot(me.x - n.x, me.y - n.y) : Infinity;
    const now = Date.now();
    if (kind === "cuff") {
      if (s.state === "cuffed" || s.cuffing || d > CUFF_REACH + 0.4) return true;
      if (s.state !== "up" && s.state !== "down") {
        D.say(
          client.sessionId,
          "They have to have their hands up (or be down, or tased).",
          "A pessoa precisa estar com as mãos ao alto (ou no chão, ou atordoada).",
          "warn",
        );
        return true;
      }
      s.cuffing = { by: me.sid, until: now + CUFF_MS * T };
      D.act(me, "law-cuff", s.id, CUFF_MS * T + 300);
      return true;
    }
    if (s.state !== "cuffed") return true;
    if (kind === "search") {
      if (s.found || s.searching || s.vid || d > ARREST.searchReach + 0.4) return true;
      s.searching = { by: me.sid, until: now + ARREST.search * Math.max(T, 0.5) };
      D.act(me, "law-search", s.id, ARREST.search * Math.max(T, 0.5) + 300);
      return true;
    }
    if (kind === "uncuff") {
      if (d > 3) return true;
      // (let go: they walk off — the call closed, warned)
      gone(s, "warned");
      return true;
    }
    if (kind === "lead") {
      if (s.vid) return true;
      if (d > 4) return true;
      s.into = "";
      s.led = s.led === me.sid ? "" : me.sid;
      setAct(n, "cuffed", s.led);
      D.act(me, s.led ? "law-lead" : "", s.led ? s.id : "", 0);
      return true;
    }
    if (kind === "seat") {
      const id = String(m?.car ?? "");
      const obj = id.startsWith("car:") ? id.slice(4) : id;
      const v = room.state.vehicles.get(id) ?? room.npcCars?.liveOf(obj) ?? null;
      const o = room.state.objects.get(obj);
      if ((!v && o?.kind !== "car") || d > SEAT_REACH + 4) return true;
      s.led = "";
      s.into = obj;
      setAct(n, "cuffed");
      D.act(me, "law-guard", s.id, 2600);
      D.say(
        client.sessionId,
        `${n.name} waits at the door: in as you pull off.`,
        `${n.name} espera à porta: entra quando você sair.`,
      );
      return true;
    }
    // book: at the desk, the suspect by them
    const b = STATION.booking;
    const atDesk = me.level === D.inside() && Math.hypot(me.x - b.x, me.y - b.z) <= BOOK_REACH;
    if (!atDesk || d > BOOK_REACH + 1) {
      D.say(client.sessionId, "Book them at the station's desk.", "Fiche a pessoa no balcão da delegacia.", "warn");
      return true;
    }
    s.led = "";
    const ticked = Array.isArray((m as { charges?: unknown }).charges)
      ? ((m as { charges: unknown[] }).charges.filter((k) => typeof k === "string") as CrimeKind[])
      : null;
    s.booking = { by: me.sid, until: now + BOOK_ACT_MS * T, charges: ticked };
    Object.assign(n, { x: STATION.x0 + 1.0, y: b.z + 0.4, a: ANIM.idle });
    setAct(n, "cuffed");
    D.act(me, "law-book", s.id, BOOK_ACT_MS * T + 500);
    const c = clientOf(me.sid);
    if (c) room.send(c, "law:mug", {});
    return true;
  };

  return {
    sheet(id) {
      const s = all.get(id);
      return s ? { name: s.npc.name, stars: s.stars, charges: truthOf(s), found: s.found ?? [] } : null;
    },
    on: (id) => all.has(String(id ?? "")),
    take,
    tick,
    spawn,
    all: () => [...all.values()],
    order(officer) {
      const now = Date.now();
      for (const s of all.values()) {
        if (s.state !== "at" || s.npc.level !== officer.level) continue;
        if (Math.hypot(s.npc.x - officer.x, s.npc.y - officer.y) <= ARREST.order) answer(s, officer, now);
      }
    },
    afoot(id, officer, call) {
      const s = all.get(id);
      const w = room.npcDrivers?.where(id);
      if (!s || s.state !== "drive" || !w) return false;
      room.npcDrivers?.leave(id);
      // (the stop's call was the officer's own; the one they were called in on is closed by it — one arrest, one call)
      if (call && call !== s.call) {
        D.endCall(s.call, "gone");
        s.call = call;
      }
      const n = s.npc;
      n.car = "";
      n.seat = -1;
      const side = { x: w.x - Math.sin(w.a) * 1.7, y: w.z + Math.cos(w.a) * 1.7 };
      const open = room.gridFor(0, 0).nearestOpen(side.x, side.y, 5) ?? side;
      Object.assign(n, { x: open.x, y: open.y, level: 0, a: ANIM.idle });
      s.state = "at";
      answer(s, officer, Date.now());
      return true;
    },
    letGo(id) {
      const s = all.get(id);
      if (s) gone(s, null);
    },
    force(id) {
      const s = all.get(id);
      if (!s) return null;
      return {
        stars: s.stars,
        armed: OFFENCES[s.kind].armed && !s.found,
        hands: s.state === "up",
        cuffed: s.state === "cuffed" || s.state === "cell",
      };
    },
    warned(officer) {
      for (const s of all.values()) {
        if (s.state !== "run" || s.warned || s.npc.level !== officer.level) continue;
        if (Math.hypot(s.npc.x - officer.x, s.npc.y - officer.y) > WARNING_REACH) continue;
        // (L.A. Noire's: a runner thinks again, once — with a gun plainly out)
        s.warned = true;
        if (temperBy(Math.random(), s.kind, true, 2) === "comply") {
          s.state = "up";
          s.pts = [];
          s.npc.a = ANIM.idle;
          s.npc.mood = "";
          setAct(s.npc, "hands");
        }
      }
    },
    tackled(id, ms) {
      const s = all.get(id);
      if (s && s.state === "run") fall(s, ms / T);
    },
    dispose() {
      for (const s of [...all.values()]) gone(s, null);
      const k = room.npcShots.indexOf(shots);
      if (k >= 0) room.npcShots.splice(k, 1);
    },
  };
}
