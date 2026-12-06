// (plan 169 phase 8, F4a) Stopping a car. The PIT: an officer's front quarter on a fleeing car's rear quarter above
// 9 m/s — a player's car loses its rear grip 1.5 s (their client's: "law:pit"), a townsperson's is spun to a stop
// and they bail out on foot (features/law-life.ts). The spike strip: from a police car's boot, thrown open 4.5 m
// ahead of the officer; any tyre over it flat (the cars' own damage: plan 94's flats on the Vehicle); taken up again
// by the same key, gone by itself in ten minutes.

import { damageString, FLATS, parseDamage } from "@yutopia/shared/car";
import { KIT, type LawStrip, overStrip, PIT, pits, STRIP } from "@yutopia/shared/law";
import { byteToYaw } from "@yutopia/shared/move";
import type { Player, Vehicle } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import type { LawLife } from "./law-life.ts";

export interface RoadDeps {
  T: number;
  onDuty(p: Player): boolean;
  officers(): Player[];
  say(sid: string, en: string, pt: string, tone?: "info" | "warn"): void;
  /** wanted and not in cuffs (a player's uid) */
  wanted(uid: number): boolean;
  life: LawLife;
  /** the board's changed */
  changed(): void;
  /** (phase 11) their rank in the police (1–5) */
  rank(p: Player): number;
}
export interface LawRoad {
  tick(now: number): void;
  strips(): LawStrip[];
  /** (the tests') a strip laid at a spot along `a` by `officer` */
  lay(officer: Player | null, x: number, y: number, a: number): LawStrip;
  dispose(): void;
}

export function lawRoad(room: WorldRoom, D: RoadDeps): LawRoad {
  const TA = Math.max(D.T, 0.5);
  const strips: (LawStrip & { by: string; at: number })[] = [];
  const pitAt = new Map<string, number>();
  const flatAt = new Map<string, number>();
  let at = 0;
  let seq = 0;
  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  const carAt = (v: Vehicle) => ({ x: v.x, z: v.z, a: v.a, v: Math.hypot(v.vx, v.vz) });
  /** who's at its wheel: a wanted player's sid, one of law-life's own (its id), or null — nobody to stop */
  const fleeing = (v: Vehicle): { sid?: string; npc?: string } | null => {
    const first = v.seats.split("|")[0] ?? "";
    if (!first) return null;
    if (first === "*") {
      for (const s of D.life.all()) if (s.state === "drive" && s.npc.car === v.id) return { npc: s.id };
      return null;
    }
    const p = room.state.players.get(first);
    return p && D.wanted(p.uid) ? { sid: first } : null;
  };
  const lay: LawRoad["lay"] = (officer, x, y, a) => {
    // (nobody's: a roadblock's — gone with its time)
    const st = { id: `st${++seq}`, x, y, a, by: officer?.sid ?? "", at: Date.now() };
    strips.push(st);
    D.changed();
    return st;
  };
  room.on("law:strip", (client) => {
    const me = room.state.players.get(client.sessionId);
    if (!me || !D.onDuty(me) || me.level !== 0 || me.busy || me.downAt) return;
    // (phase 11, F10a: the strip is an Officer's)
    if (D.rank(me) < KIT.strip && !strips.some((s) => s.by === me.sid))
      return D.say(
        client.sessionId,
        "The spike strip is issued from Officer up.",
        "O tapete de pregos é liberado a partir de Policial.",
        "warn",
      );
    // (mine, and I'm by it: taken up)
    const mine = strips.findIndex((s) => s.by === me.sid);
    if (mine >= 0) {
      const s = strips[mine];
      const mx = s.x + (Math.cos(s.a) * STRIP.len) / 2;
      const my = s.y + (Math.sin(s.a) * STRIP.len) / 2;
      if (Math.hypot(me.x - mx, me.y - my) > STRIP.reach + STRIP.len / 2)
        return D.say(
          client.sessionId,
          "Your strip's still out: take it up first.",
          "Seu tapete ainda está na pista: recolha antes.",
          "warn",
        );
      strips.splice(mine, 1);
      D.changed();
      return D.say(client.sessionId, "Strip taken up.", "Tapete recolhido.");
    }
    // (out of a police car's boot)
    let near = false;
    for (const v of room.state.vehicles.values())
      if (v.role === "police" && Math.hypot(v.x - me.x, v.z - me.y) < STRIP.boot) near = true;
    if (!near)
      for (const o of room.state.objects.values()) {
        if (o.kind !== "car" || !o.props.includes('"police"')) continue;
        if (Math.hypot(o.x - me.x, o.y - me.y) < STRIP.boot) near = true;
      }
    if (!near)
      return D.say(
        client.sessionId,
        "The strips are in a police car's boot.",
        "Os tapetes ficam no porta-malas da viatura.",
        "warn",
      );
    const a = byteToYaw(me.yaw);
    lay(me, me.x + Math.cos(a) * STRIP.start, me.y + Math.sin(a) * STRIP.start, a);
    D.say(
      client.sessionId,
      "Strip out. The same key by it takes it up.",
      "Tapete na pista. A mesma tecla perto dele recolhe.",
    );
  });

  const tick: LawRoad["tick"] = (now) => {
    if (now - at < 100) return;
    at = now;
    for (let i = strips.length - 1; i >= 0; i--)
      if (
        now - strips[i].at > (strips[i].by ? STRIP.life : 180_000) * D.T ||
        (strips[i].by && !room.state.players.has(strips[i].by))
      ) {
        strips.splice(i, 1);
        D.changed();
      }
    // ── tyres over a strip: flat ──
    if (strips.length)
      for (const v of room.state.vehicles.values()) {
        if (Math.hypot(v.vx, v.vz) < 1 || now - (flatAt.get(v.id) ?? 0) < 500) continue;
        const c = carAt(v);
        let bits = 0;
        for (const st of strips) {
          if (Math.hypot(st.x - v.x, st.y - v.z) > STRIP.len + 4) continue;
          overStrip(st, c).forEach((over, i) => {
            if (over) bits |= FLATS[i];
          });
        }
        if (!bits) continue;
        const dm = parseDamage(v.dmg);
        if ((dm.parts & bits) === bits) continue;
        dm.parts |= bits;
        v.dmg = damageString(dm);
        flatAt.set(v.id, now);
        // (one of ours at its wheel: they pull up and bail)
        const who = fleeing(v);
        if (who?.npc) room.npcDrivers?.setJob(who.npc, { k: "halt" });
      }
    // ── the PIT ──
    for (const o of D.officers()) {
      if (!o.busy.startsWith("drive:") || now - (pitAt.get(o.sid) ?? 0) < PIT.every * TA) continue;
      const mine = room.state.vehicles.get(o.busy.slice(6));
      if (!mine || mine.role !== "police") continue;
      const oc = carAt(mine);
      if (oc.v < PIT.speed) continue;
      for (const v of room.state.vehicles.values()) {
        if (v === mine || Math.hypot(v.x - mine.x, v.z - mine.z) > 8) continue;
        const side = pits(oc, carAt(v));
        const who = side ? fleeing(v) : null;
        if (!side || !who) continue;
        pitAt.set(o.sid, now);
        if (who.sid) {
          const c = clientOf(who.sid);
          if (c) room.send(c, "law:pit", { ms: PIT.ms, side });
        } else if (who.npc) room.npcDrivers?.setJob(who.npc, { k: "halt" });
        D.say(o.sid, "PIT: they're spinning out.", "PIT: o carro rodou.");
        break;
      }
    }
  };
  return {
    tick,
    strips: () => strips.map(({ id, x, y, a }) => ({ id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, a })),
    lay,
    dispose() {
      strips.length = 0;
    },
  };
}
