// (plan 169 phase 7, F2a) The traffic stop. An officer at the wheel of a police car, its lights on, within 25 m
// behind a car for 2 s: that driver's being pulled over — a townsperson (plan 143's driver) eases to a stop and is
// held there; a player gets "PULL OVER" (driving on 10 s is evading, a star). On foot at the window: "Licence,
// please" — the terminal's check (shared STOP_FACTS: clean, unlicensed, a lamp out, wanted, the car stolen, drunk);
// then a word, a ticket (a line on the record: fines are an Economy setting, off), or out of the car (the arrestable
// ones: features/law-life.ts's own at the wheel, who then answer by their temper). Each end closes the stop's call
// and pays by whether it was the right one (shared stopPay).

import { CAR_FLAGS } from "@yutopia/shared/car";
import {
  type CallEnd,
  type CrimeKind,
  factBy,
  type LawCall,
  type LawStop,
  PATROL,
  STOP,
  STOP_FACTS,
  STOP_MANNERS,
  type StopEnd,
  type StopFact,
  stopPay,
} from "@yutopia/shared/law";
import type { Player, Vehicle } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import type { LawLife } from "./law-life.ts";

export interface StopDeps {
  T: number;
  /** (phase 15) the officer's act: the pad out at the window */
  act(p: Player, what: string, withSid: string, ms: number): void;
  onDuty(p: Player): boolean;
  officers(): Player[];
  /** a call of the officer's own: theirs from the start */
  call(o: Omit<LawCall, "id" | "at" | "where" | "state" | "takers" | "priority">, own: Player): LawCall;
  /** closed, the officer paid `pay` for it (not the response's by the minute) */
  endCall(id: string, end: CallEnd, pay?: { officer: Player; n: number }): void;
  /** a citation on the record */
  cite(name: string, charges: CrimeKind[], officer: Player): void;
  say(sid: string, en: string, pt: string, tone?: "info" | "warn"): void;
  crime(kind: CrimeKind, by: Player): void;
  stars(uid: number): number;
  /** is this car (its object's id) on the board as stolen? its plate */
  hot(objId: string): boolean;
  plate(v: Vehicle): string;
  life: LawLife;
}
interface Stop {
  vid: string;
  /** the driver: an NPC's id, or a player's sid */
  who: string;
  npc: boolean;
  name: string;
  officer: string;
  call: string;
  state: LawStop["state"];
  fact: StopFact;
  at: number;
  farAt: number;
  /** drove off at the window once already */
  fled: boolean;
  /** not held till then (driving off) */
  freeTill: number;
  evaded: boolean;
}
export interface LawStops {
  tick(now: number): void;
  /** (the tests') a stop begun on a vehicle's driver by `officer`, as the lights behind it would */
  begin(officer: Player, v: Vehicle): boolean;
  of(officer: string): LawStop | null;
  dispose(): void;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
};

export function lawStops(room: WorldRoom, D: StopDeps): LawStops {
  const TA = Math.max(D.T, 0.5);
  const stops = new Map<string, Stop>(); // by the officer's sid
  const behind = new Map<string, { vid: string; since: number }>();
  let at = 0;
  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  const driverOf = (v: Vehicle): { who: string; npc: boolean; name: string } | null => {
    const first = v.seats.split("|")[0] ?? "";
    if (!first) return null;
    if (first === "*") {
      for (const n of room.state.npcs.values())
        if (n.car === v.id && n.seat === 0) return { who: n.id, npc: true, name: n.name };
      return null;
    }
    const p = room.state.players.get(first);
    return p ? { who: first, npc: false, name: p.name } : null;
  };
  const wire = (s: Stop): LawStop | null => {
    const v = room.state.vehicles.get(s.vid);
    if (!v) return null;
    return {
      vid: s.vid,
      name: s.name,
      plate: D.plate(v),
      state: s.state,
      ...(s.state === "checked" ? { fact: s.fact } : {}),
      x: Math.round(v.x),
      y: Math.round(v.z),
    };
  };
  const tell = (s: Stop | null, officer: string) => {
    const c = clientOf(officer);
    if (c) room.send(c, "law:stopped", s ? wire(s) : null);
  };
  const factOf = (d: { who: string; npc: boolean }, v: Vehicle): StopFact => {
    if (!d.npc) {
      const p = room.state.players.get(d.who);
      if (p && D.stars(p.uid) > 0) return "wanted";
      return D.hot(v.obj) ? "stolen" : "clean";
    }
    const sus = D.life.all().find((q) => q.id === d.who);
    if (sus) return sus.kind === "drunk" ? "drunk" : "stolen";
    return factBy(hash(`${d.who}|${Math.floor(Date.now() / 86_400_000)}`));
  };
  const begin: LawStops["begin"] = (officer, v) => {
    const d = driverOf(v);
    if (!d || stops.has(officer.sid) || [...stops.values()].some((s) => s.vid === v.id)) return false;
    const now = Date.now();
    const call = D.call(
      {
        kind: "stop",
        uid: 0,
        npc: d.npc ? d.who : `stop:${v.id}`,
        name: d.name,
        stars: 0,
        x: Math.round(v.x),
        y: Math.round(v.z),
        level: 0,
        by: officer.name,
        known: `plate ${D.plate(v)}\x1fplaca ${D.plate(v)}`,
      },
      officer,
    );
    const s: Stop = {
      vid: v.id,
      who: d.who,
      npc: d.npc,
      name: d.name,
      officer: officer.sid,
      call: call.id,
      state: "pulled",
      fact: factOf(d, v),
      at: now,
      farAt: 0,
      fled: false,
      freeTill: 0,
      evaded: false,
    };
    stops.set(officer.sid, s);
    if (!d.npc) {
      const c = clientOf(d.who);
      if (c) room.send(c, "law:pull", { name: officer.name });
    }
    tell(s, officer.sid);
    return true;
  };
  const end = (s: Stop, how: CallEnd, pay = 0) => {
    stops.delete(s.officer);
    const o = room.state.players.get(s.officer);
    D.endCall(s.call, how, o && pay > 0 ? { officer: o, n: pay } : undefined);
    tell(null, s.officer);
  };

  /** the car ahead of `mine` within `reach`, going its way (`driven`: with someone at its wheel) */
  const ahead = (mine: Vehicle, reach: number, driven = true): Vehicle | null => {
    let best: Vehicle | null = null;
    let bd = reach;
    for (const v of room.state.vehicles.values()) {
      if (v === mine || v.role === "police") continue;
      const dx = v.x - mine.x;
      const dz = v.z - mine.z;
      const d = Math.hypot(dx, dz);
      // (ahead of me, and going my way)
      if (d >= bd || dx * Math.cos(mine.a) + dz * Math.sin(mine.a) < 2) continue;
      if (Math.cos(v.a - mine.a) < 0.3 || (driven && !driverOf(v))) continue;
      best = v;
      bd = d;
    }
    return best;
  };
  const read = new Map<string, string>();
  // (phase 12) the PA: "Pull over" / "Stop the car, now" from a patrol car's wheel, heard 40 m — the car ahead in
  // that reach is being stopped from the word (no 2 s of lights)
  const paAt = new Map<string, number>();
  room.on("law:pa", (client, m) => {
    const o = room.state.players.get(client.sessionId);
    const mine = o?.busy.startsWith("drive:") ? room.state.vehicles.get(o.busy.slice(6)) : undefined;
    if (!o || !D.onDuty(o) || mine?.role !== "police") return;
    const now = Date.now();
    if (now - (paAt.get(o.sid) ?? 0) < PATROL.paEvery * D.T) return;
    paAt.set(o.sid, now);
    const line = Number(m?.line) === 1 ? 1 : 0;
    room.broadcast("law:pa", { x: Math.round(mine.x), y: Math.round(mine.z), line, sid: o.sid });
    const v = ahead(mine, PATROL.pa);
    if (v && !stops.has(o.sid)) begin(o, v);
  });
  const tick: LawStops["tick"] = (now) => {
    if (now - at < 250) return;
    at = now;
    const drivers = room.npcDrivers;
    // ── the lights behind someone: 2 s of it and they're being pulled over ──
    // ── (phase 12) the terminal aboard: the plate of the car ahead read by itself, once a car ──
    for (const o of D.officers()) {
      const mine = o.busy.startsWith("drive:") ? room.state.vehicles.get(o.busy.slice(6)) : undefined;
      const v = mine?.role === "police" ? ahead(mine, PATROL.read, false) : null;
      if ((read.get(o.sid) ?? "") === (v?.id ?? "")) continue;
      read.set(o.sid, v?.id ?? "");
      const c = clientOf(o.sid);
      if (!c) continue;
      const ob = v ? room.state.objects.get(v.obj) : undefined;
      const model = ob ? String(fromSchema(ob).props?.model ?? "") : "";
      room.send(c, "law:plate", v ? { vid: v.id, plate: D.plate(v), model: model || v.kind, hot: D.hot(v.obj) } : null);
    }
    for (const o of D.officers()) {
      if (stops.has(o.sid) || !o.busy.startsWith("drive:")) {
        behind.delete(o.sid);
        continue;
      }
      const mine = room.state.vehicles.get(o.busy.slice(6));
      if (!mine || mine.role !== "police" || !(mine.fl & CAR_FLAGS.siren)) {
        behind.delete(o.sid);
        continue;
      }
      const best = ahead(mine, STOP.behind);
      const b = behind.get(o.sid);
      if (!best) behind.delete(o.sid);
      else if (!b || b.vid !== best.id) behind.set(o.sid, { vid: best.id, since: now });
      else if (now - b.since >= STOP.hold * TA) {
        behind.delete(o.sid);
        begin(o, best);
      }
    }
    // ── the stops alive ──
    for (const s of [...stops.values()]) {
      const v = room.state.vehicles.get(s.vid);
      const o = room.state.players.get(s.officer);
      const d = v ? driverOf(v) : null;
      if (!v || !o || !D.onDuty(o) || !d || d.who !== s.who) {
        // (the car parked, the driver out or gone, the officer off duty: over)
        end(s, "gone");
        continue;
      }
      const ov = o.busy.startsWith("drive:") ? room.state.vehicles.get(o.busy.slice(6)) : null;
      const far = Math.hypot((ov?.x ?? o.x) - v.x, (ov?.z ?? o.y) - v.z);
      if (far > STOP.far) {
        s.farAt ||= now;
        if (now - s.farAt > STOP.drop * TA) {
          end(s, "gone");
          continue;
        }
      } else s.farAt = 0;
      const speed = Math.hypot(v.vx, v.vz);
      if (s.npc) {
        // (held where they are — the hazards on — unless they've driven off at the window: caught up with, held again)
        if (now >= s.freeTill) drivers?.hold(s.who, 1500);
      } else if (s.state === "pulled" && !s.evaded && now - s.at > STOP.evade * TA && speed > STOP.evadeSpeed) {
        s.evaded = true;
        const p = room.state.players.get(s.who);
        if (p) D.crime("evade", p);
        end(s, "gone");
        continue;
      }
      const was = s.state;
      if (s.state === "pulled" && speed < STOP.slow && now >= s.freeTill) s.state = "stopped";
      else if (s.state !== "pulled" && speed > 2) s.state = "pulled";
      if (s.state !== was) tell(s, s.officer);
    }
  };

  room.on("law:stop", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const s = stops.get(client.sessionId);
    const v = s ? room.state.vehicles.get(s.vid) : undefined;
    if (!me || !s || !v || s.vid !== m?.vid || !D.onDuty(me)) return;
    if (me.busy.startsWith("drive:") || Math.hypot(me.x - v.x, me.y - v.z) > STOP.window + 1) return;
    const now = Date.now();
    if (m.do === "licence") {
      if (s.state !== "stopped") return;
      // (one of law-life's own at the wheel may drive off at the window, once: a pursuit till the lights have them again)
      const sus = D.life.all().find((q) => q.id === s.who);
      if (sus && !s.fled && Math.random() < 0.25) {
        s.fled = true;
        s.state = "pulled";
        s.freeTill = now + 12_000 * TA;
        room.npcDrivers?.rush(s.who, 12);
        D.say(client.sessionId, `${s.name} drove off!`, `${s.name} arrancou!`, "warn");
        tell(s, s.officer);
        return;
      }
      s.state = "checked";
      const [en, pt] = STOP_FACTS[s.fact].line;
      const [men, mpt] = STOP_MANNERS[Math.floor(hash(s.who + s.call) * STOP_MANNERS.length)];
      D.say(client.sessionId, `${s.name}: "${men}"`, `${s.name}: "${mpt}"`);
      D.say(
        client.sessionId,
        `Terminal — ${s.name}, ${D.plate(v)}: ${en}`,
        `Terminal — ${s.name}, ${D.plate(v)}: ${pt}`,
        STOP_FACTS[s.fact].arrest ? "warn" : "info",
      );
      tell(s, s.officer);
      return;
    }
    if (s.state !== "checked") return;
    const how = m.do as StopEnd;
    const f = STOP_FACTS[s.fact];
    if (how === "out") {
      if (!f.arrest) {
        D.say(
          client.sessionId,
          "No grounds to take them out of the car.",
          "Sem motivo para tirar a pessoa do carro.",
          "warn",
        );
        return;
      }
      if (!s.npc) {
        // (a wanted player: the pull-over's own — dragged out at their door, features/law.ts)
        D.say(client.sessionId, "Wanted: drag them out at the door.", "Procurado: tire a pessoa pela porta.", "warn");
        return;
      }
      // (out at the door: theirs to answer now — hands up, a run, a fight; the call goes on to the arrest)
      stops.delete(s.officer);
      tell(null, s.officer);
      if (!D.life.afoot(s.who, me, s.call)) D.endCall(s.call, "gone");
      return;
    }
    const pay = stopPay(s.fact, how);
    if (how === "ticket") D.act(me, "law-ticket", "", 2600);
    if (how === "ticket" && f.charge) D.cite(s.name, [f.charge], me);
    if (how === "ticket" && !f.charge)
      D.say(client.sessionId, "Nothing to cite: they'll complain of it.", "Nada a autuar: vão reclamar.", "warn");
    else if (f.arrest)
      D.say(
        client.sessionId,
        `You let ${s.name} drive on. (${f.line[0]})`,
        `Você deixou ${s.name} seguir. (${f.line[1]})`,
        "warn",
      );
    end(s, how === "ticket" ? "ticket" : "warned", pay);
    // (one of law-life's let go: off they drive, out of it)
    if (D.life.on(s.who)) D.life.letGo(s.who);
  });

  return {
    tick,
    begin,
    of: (officer) => {
      const s = stops.get(officer);
      return s ? wire(s) : null;
    },
    dispose() {
      stops.clear();
      behind.clear();
    },
  };
}
