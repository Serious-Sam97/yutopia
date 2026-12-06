import { sameStreet } from "@yutopia/shared";
import {
  BAG_REACH,
  BIG_GUNS,
  type CrimeSelf,
  customerDoes,
  DRILL_ACT,
  FEAR,
  fearMood,
  fearStart,
  fearStep,
  hasShotgun,
  MASK,
  nerveOf,
  SAFE,
  safeCash,
  TILL,
  TILL_LINES,
  type TillStage,
  tillRate,
  XP,
} from "@yutopia/shared/crime";
import { nightness } from "@yutopia/shared/dark";
import { fmtMoney } from "@yutopia/shared/jobs";
import { biOf } from "@yutopia/shared/npc";
import type { Npc, Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import type { Held } from "./crime-fear.ts";

// (plan 170 phase 5, F3a) The till has people in it. A clerk held up has a nerve (by the place: the bar's keeper
// high, the bakery's low) and a fear stepped as a townsperson's: hands up → the drawer opened → bagging it (the
// drawer's own share leaving it, fast when they're terrified, slow and fumbling when only wary) → "that's all". The
// muzzle off them two seconds: a hand drifts to the button under the counter (the gun back on them stops it;
// pressed, a silent alarm — a priority call, no bell) — or, in the few places with one and the nerve for it, the
// shotgun comes up (a wind-up you can see: aim, or a shot, stops it). Customers do things of their own: down on the
// floor, out of the door (a call a while after), a phone out under a table (a gun on them stops it). The safe under
// the counter is the drill's (rank 4): 25 s, loud. The bell rings only when it's over, or someone's called.

export interface Till {
  uid: number;
  sid: string;
  npc: string;
  key: string;
  name: string;
  building: string;
  n: number;
  at: number;
  level: number;
  x: number;
  y: number;
  fear: number;
  nerve: number;
  stage: TillStage;
  stageAt: number;
  rate: number;
  /** the muzzle off them since (0: on) */
  offAt: number;
  /** the hand drifting to the button since; pressed */
  driftAt: number;
  pressed: boolean;
  /** the shotgun coming up since; tried already */
  windAt: number;
  gunTried: boolean;
  fumbleAt: number;
  fumbleUntil: number;
  shot: boolean;
  act: string;
  customers: { key: string; id: string; name: string; does: string; at: number; done: boolean }[];
  /** the safe's drill: done at */
  drill: number;
}

export interface TillDeps {
  T: number;
  playerOfUid(uid: number): Player | undefined;
  clientOf(sid: string): WorldClient | undefined;
  aimOf(sid: string): string;
  free(p: Player): boolean;
  hired(p: Player): boolean;
  /** (plan 170 phase 12) their face is covered */
  masked?(p: Player): boolean;
  rankOf(p: Player): number;
  npcSay(n: Npc, line: readonly [string, string]): void;
  say(p: Player, en: string, pt: string, tone?: "info" | "warn"): void;
  sync(uid: number, force?: boolean): void;
  sack(p: Player): void;
  xp(p: Player, n: number, detail: string): void;
  /** what's taken, into their hot cash */
  addHot(uid: number, n: number, now: number): void;
  tillLeft(building: string): number;
  tillTake(building: string, n: number): number;
  buildingName(building: string): string;
  seen(level: number, a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): boolean;
  eyeOf(p: Player): { x: number; y: number; z: number };
  npcEye(level: number, x: number, y: number): { x: number; y: number; z: number };
  /** a call owed by someone once free (crime.ts's `owed`): the clerk's, a customer's from outside the door */
  owe(
    key: string,
    o: { id: string; name: string; uid: number; who: string; wait: number; level: number; x: number; y: number },
  ): void;
  /** the clerk's shotgun up and firing (crime.ts's shots) */
  gun(p: Player, t: Till, now: number): void;
  /** today's day; a thing done today (the safe drilled) and whether it was */
  mark(key: string): void;
  marked(key: string): boolean;
}

export interface CrimeTill {
  /** a gun on a clerk at their till, AIM_MS on: the robbery starts (false: nothing to start) */
  start(p: Player, id: string, h: Held, building: string, now: number): boolean;
  /** each frame: the bag, the stages, the button, the shotgun, the customers */
  step(now: number, dt: number): void;
  of(uid: number): Till | null;
  holds(key: string): boolean;
  wire(uid: number): CrimeSelf["bag"];
  drillOf(uid: number): CrimeSelf["drill"];
  /** the safe's drill started */
  safe(p: Player, now: number): void;
  shot(p: Player): void;
  /** the robber's caught or down: what's in the bag is gone with the rest */
  lost(uid: number): number;
  leave(sid: string): void;
}

export function crimeTill(room: WorldRoom, D: TillDeps): CrimeTill {
  const tills = new Map<number, Till>();
  /** after a robbery, by its robber: where the safe may still be drilled (till) */
  const after = new Map<number, { building: string; level: number; x: number; y: number; until: number }>();
  const drills = new Map<
    number,
    { building: string; level: number; x: number; y: number; until: number; ms: number }
  >();
  const K = 1 / (Number(process.env.YUTOPIA_FEAR_SCALE) || D.T);
  const day = () => Math.floor(Date.now() / 86_400_000);

  const setAct = (t: Till, p: Player, act: string) => {
    if (t.act === act) return room.npcMind?.face(t.key, p.x, p.y);
    t.act = act;
    room.npcMind?.handsUp(t.key, TILL.max * 2, p.x, p.y, act);
  };
  const line = (t: Till, list: readonly (readonly [string, string])[]) => {
    const n = room.state.npcs.get(t.npc);
    if (n) D.npcSay(n, list[Math.floor(Math.random() * list.length)]);
  };
  const bell = (t: { level: number; x: number; y: number }) => {
    for (const c of room.clients as WorldClient[]) {
      const o = room.state.players.get(c.sessionId);
      if (o && sameStreet(o.level, t.level) && Math.hypot(o.x - t.x, o.y - t.y) < 90)
        room.send(c, "crime:bell", { x: t.x, y: t.y, level: t.level, ms: 12_000 * D.T });
    }
  };
  const alarmName = (t: Till) => {
    const name = D.buildingName(t.building);
    return biOf({ en: `${name}'s silent alarm`, pt: `alarme silencioso (${name})` });
  };
  /** it's over: what's in the bag is theirs (hot); the clerk down behind the counter, the customers too; the bell —
   *  and, nobody having pressed anything, the clerk's own call once the robber's had time to be gone */
  const finish = (t: Till, p: Player | undefined, now: number, why: "left" | "done" | "gun") => {
    tills.delete(t.uid);
    if (why !== "gun") {
      room.npcMind?.letGo(t.key);
      room.npcMind?.duck(t.key, 12_000);
    }
    for (const c of t.customers) if (c.does !== "door") room.npcMind?.duck(c.key, 8000 + Math.random() * 6000);
    if (t.n > 0) D.addHot(t.uid, t.n, now);
    after.set(t.uid, { building: t.building, level: t.level, x: t.x, y: t.y, until: now + 60_000 * D.T });
    bell(t);
    if (!t.pressed && why !== "gun")
      D.owe(t.key, {
        id: t.npc,
        name: alarmNameOf(t),
        uid: t.uid,
        who: p?.name ?? "",
        wait: (8000 + Math.random() * 8000) * D.T,
        level: t.level,
        x: t.x,
        y: t.y,
      });
    if (p) {
      if (t.n > 0) {
        D.say(
          p,
          `The bag: ${fmtMoney(t.n)} — hot till the fence cleans it.`,
          `A sacola: ${fmtMoney(t.n)} — quente até o receptador lavar.`,
        );
        D.xp(p, XP.robbery, D.buildingName(t.building));
      }
      D.sack(p);
      D.sync(t.uid, true);
    }
  };
  const alarmNameOf = (t: Till) => `${t.name} (${D.buildingName(t.building)})`;

  const api: CrimeTill = {
    start(p, id, h, building, now) {
      if (tills.has(p.uid) || [...tills.values()].some((q) => q.key === h.key)) return false;
      if (D.tillLeft(building) <= 0) {
        room.npcMind?.handsUp(h.key, 6000, p.x, p.y);
        D.say(p, "The till's empty — it was done today.", "O caixa está vazio — já foi assaltado hoje.", "warn");
        return false;
      }
      const job = h.work?.job ?? "clerk";
      const dist = Math.hypot(h.x - p.x, h.y - p.y);
      const big = BIG_GUNS.includes(p.gun);
      const night = nightness(room.state.hour) > 0.5;
      const t: Till = {
        uid: p.uid,
        sid: p.sid,
        npc: id,
        key: h.key,
        name: h.name,
        building,
        n: 0,
        at: now,
        level: h.level,
        x: h.x,
        y: h.y,
        fear: fearStart({ aimed: true, head: false, dist, big, night, friends: 0 }) + (D.masked?.(p) ? MASK.fear : 0),
        // (the place's: its keeper's job — a bartender's nerve isn't a barista's)
        nerve: nerveOf(h.key, job),
        stage: "hands",
        stageAt: now,
        rate: 0,
        offAt: 0,
        driftAt: 0,
        pressed: false,
        windAt: 0,
        gunTried: false,
        fumbleAt: now,
        fumbleUntil: 0,
        shot: false,
        act: "",
        customers: [],
        drill: 0,
      };
      if (!room.npcMind?.handsUp(h.key, TILL.max * 2, p.x, p.y, "hands")) return false;
      t.act = "hands";
      tills.set(p.uid, t);
      // the customers: each does something of their own
      const d = day();
      for (const n of room.npcMind?.lookers(h.level, h.x, h.y, TILL.customers) ?? []) {
        if (n.key === h.key) continue;
        if (!D.seen(h.level, D.npcEye(h.level, n.x, n.y), D.eyeOf(p))) continue;
        const does = customerDoes(n.key, d);
        t.customers.push({ key: n.key, id: n.id, name: n.name, does, at: now, done: false });
        if (does === "door") room.npcMind?.runFrom(n.key, p.x, p.y, 30, 30_000);
        else room.npcMind?.duck(n.key, TILL.max);
      }
      // (seen by an officer or a player, it's reported as ever; the townspeople here are the customers above)
      room.law?.crime("robbery", p, { npc: id, quiet: true });
      D.sack(p);
      D.sync(p.uid, true);
      return true;
    },
    step(now, dt) {
      for (const [uid, a] of after) if (now > a.until && !drills.has(uid)) after.delete(uid);
      // the safe's drill
      for (const [uid, d] of drills) {
        const p = D.playerOfUid(uid);
        const near = !!p && D.free(p) && p.level === d.level && Math.hypot(p.x - d.x, p.y - d.y) <= SAFE.reach + 1;
        if (!near || !p) {
          drills.delete(uid);
          if (p?.act === DRILL_ACT) p.act = "";
          if (p) {
            D.say(p, "The drill's out of the safe — it's not open.", "A furadeira saiu do cofre — não abriu.", "warn");
            D.sync(uid, true);
          }
          continue;
        }
        if (now < d.until) continue;
        drills.delete(uid);
        if (p.act === DRILL_ACT) p.act = "";
        D.mark(`safe:${d.building}`);
        const n = safeCash(d.building, day());
        D.addHot(uid, n, now);
        D.sack(p);
        D.say(p, `The safe: ${fmtMoney(n)} — hot.`, `O cofre: ${fmtMoney(n)} — quente.`);
        D.xp(p, XP.robbery, `${D.buildingName(d.building)} (safe)`);
        D.sync(uid, true);
      }
      for (const t of [...tills.values()]) {
        const p = D.playerOfUid(t.uid);
        const h = room.npcMind?.held(t.npc);
        if (!h || h.mode === "down") {
          // (the clerk's down: nobody bags anything — what's in the bag is what there is)
          finish(t, p, now, "gun");
          continue;
        }
        const near = !!p && D.free(p) && p.level === t.level && Math.hypot(p.x - t.x, p.y - t.y) <= BAG_REACH;
        if (!near || !p || now - t.at > TILL.max * D.T) {
          finish(t, p, now, "left");
          continue;
        }
        const aimed = !!p.gun && D.aimOf(p.sid) === `n:${t.npc}`;
        const dist = Math.hypot(h.x - p.x, h.y - p.y);
        t.fear = fearStep(
          t.fear,
          { aimed, head: false, dist, big: BIG_GUNS.includes(p.gun), night: false, friends: 0 },
          dt * K,
        );
        if (aimed) t.offAt = 0;
        else t.offAt ||= now;
        const off = t.offAt ? (now - t.offAt) * K : 0;
        const r = t.fear / t.nerve;
        // ── the muzzle's off them: the shotgun, where there's one and the nerve; else the button ──
        if (t.windAt) {
          if (aimed || t.shot) {
            // (caught at it: the hands fly up again)
            t.windAt = 0;
            t.shot = false;
            t.fear = Math.min(1, t.fear + 0.2);
            line(t, TILL_LINES.caught);
            setAct(t, p, t.stage === "bag" ? "fill" : "hands");
          } else if ((now - t.windAt) * K > TILL.wind) {
            line(t, TILL_LINES.gun);
            D.gun(p, t, now);
            finish(t, p, now, "gun");
            continue;
          }
        } else if (t.driftAt) {
          if (aimed) {
            t.driftAt = 0;
            t.fear = Math.min(1, t.fear + 0.12);
            line(t, TILL_LINES.caught);
            setAct(t, p, t.stage === "bag" ? "fill" : "hands");
          } else if ((now - t.driftAt) * K > TILL.drift) {
            // (pressed: a silent alarm — a priority call, no bell; they go on as they were)
            t.driftAt = 0;
            t.pressed = true;
            room.law?.filed?.("robbery", { uid: p.uid, name: p.name }, t, alarmName(t));
            setAct(t, p, t.stage === "bag" ? "fill" : "hands");
          }
        } else if (off > TILL.away && !t.pressed) {
          if (!t.gunTried && hasShotgun(t.building) && t.nerve >= 0.6 && r < 0.9) {
            t.gunTried = true;
            t.windAt = now;
            setAct(t, p, "shotgun");
          } else {
            t.driftAt = now;
            setAct(t, p, "button");
          }
          D.sync(t.uid, true);
        }
        t.shot = false;
        // ── the stages ──
        const busy = !!t.windAt || !!t.driftAt;
        if (!busy) {
          if (t.stage === "hands" && r >= 0.6 && (now - t.stageAt) * K > 600) {
            t.stage = "open";
            t.stageAt = now;
            line(t, TILL_LINES.open);
            setAct(t, p, "fill");
          } else if (t.stage === "open" && (now - t.stageAt) * K > TILL.open) {
            t.stage = "bag";
            t.stageAt = now;
          } else if (t.stage === "bag") {
            // (only wary: a fumble now and then — the drawer sticks, the hands shake)
            if (!t.fumbleUntil && r < 1 && (now - t.fumbleAt) * K > TILL.fumbleEvery) {
              t.fumbleUntil = now + TILL.fumble / K;
              line(t, TILL_LINES.stall);
            }
            if (t.fumbleUntil && now > t.fumbleUntil) {
              t.fumbleUntil = 0;
              t.fumbleAt = now;
            }
            const rate = t.fumbleUntil ? 0 : tillRate(t.fear, t.nerve, !!p.gun, aimed);
            t.rate = rate / TILL.rateMax;
            t.n += D.tillTake(t.building, rate * dt * K);
            if (D.tillLeft(t.building) <= 0) {
              t.stage = "done";
              t.stageAt = now;
              t.rate = 0;
              line(t, TILL_LINES.done);
              setAct(t, p, "hands");
            } else setAct(t, p, "fill");
          } else setAct(t, p, t.act || "hands");
        }
        // ── the customers: one with a phone has it out after a while (a gun on them stops it: the law's) ──
        for (const c of t.customers) {
          if (c.done) continue;
          if (c.does === "phone" && (now - c.at) * K > TILL.phoneAfter) {
            c.done = true;
            room.law?.call?.("robbery", { uid: p.uid, name: p.name }, t, { key: c.key, name: c.name }, TILL.phoneMs);
          } else if (c.does === "door") {
            c.done = true;
            D.owe(c.key, {
              id: c.id,
              name: c.name,
              uid: p.uid,
              who: p.name,
              wait: TILL.doorCall * D.T,
              level: t.level,
              x: t.x,
              y: t.y,
            });
          }
        }
      }
    },
    of: (uid) => tills.get(uid) ?? null,
    holds: (key) => [...tills.values()].some((t) => t.key === key),
    wire(uid) {
      const t = tills.get(uid);
      if (!t) return null;
      const p = D.playerOfUid(uid);
      return {
        n: Math.round(t.n),
        left: Math.round(D.tillLeft(t.building)),
        x: t.x,
        y: t.y,
        rate: Math.round(t.rate * 100) / 100,
        stage: t.stage,
        mood: fearMood(t.fear, t.nerve),
        button: !!t.driftAt,
        gun: !!t.windAt,
        phoning: t.customers.filter((c) => room.state.npcs.get(c.id)?.act === "phone").map((c) => c.id),
        safe: !p || !D.hired(p) || D.rankOf(p) < SAFE.rank ? 0 : D.marked(`safe:${t.building}`) ? 2 : 1,
      };
    },
    drillOf(uid) {
      const d = drills.get(uid);
      return d ? { until: d.until, ms: d.ms } : null;
    },
    safe(p, now) {
      if (drills.has(p.uid) || !D.free(p) || p.busy) return;
      const t = tills.get(p.uid);
      const at = t ?? after.get(p.uid);
      if (!at) return;
      if (!D.hired(p) || D.rankOf(p) < SAFE.rank)
        return D.say(p, "A safe wants a Safecracker.", "Cofre é coisa de Arrombador.", "warn");
      if (p.level !== at.level || Math.hypot(p.x - at.x, p.y - at.y) > SAFE.reach)
        return D.say(
          p,
          "The safe's under the counter — get to it.",
          "O cofre fica sob o balcão — chegue nele.",
          "warn",
        );
      if (D.marked(`safe:${at.building}`))
        return D.say(p, "That safe's been done today.", "Esse cofre já foi aberto hoje.", "warn");
      const ms = SAFE.ms * D.T;
      drills.set(p.uid, { building: at.building, level: at.level, x: at.x, y: at.y, until: now + ms, ms });
      p.act = DRILL_ACT;
      p.actAt = now;
      p.actWith = "";
      // (loud: the bell at once, and whoever hears it calls)
      bell(at);
      room.law?.crime("robbery", p);
      room.law?.filed?.(
        "robbery",
        { uid: p.uid, name: p.name },
        at,
        biOf({ en: "a passer-by (a drill heard)", pt: "alguém na rua (ouviu uma furadeira)" }),
      );
      D.sync(p.uid, true);
    },
    shot(p) {
      const t = tills.get(p.uid);
      if (!t) return;
      t.shot = true;
      t.fear = Math.min(1, t.fear + FEAR.shot);
    },
    lost(uid) {
      const t = tills.get(uid);
      drills.delete(uid);
      after.delete(uid);
      if (!t) return 0;
      tills.delete(uid);
      room.npcMind?.letGo(t.key);
      return t.n;
    },
    leave(_sid) {},
  };
  return api;
}
