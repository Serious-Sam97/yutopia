import { sameStreet } from "@yutopia/shared";
import {
  BIG_GUNS,
  BOLT,
  type Carry,
  carries,
  DEFY_LINES,
  FEAR,
  type FearIn,
  type FearMood,
  fearMood,
  fearStart,
  fearStep,
  HANDS_LINES,
  handoverMs,
  hasPhone,
  LET_GO,
  MASK,
  nerveOf,
  OFF_MS,
  PHONE_MS,
  PLEAD_LINES,
  SHOUT_EVERY,
  SHOUTS,
  SPRAY,
  STANCES,
  type Stance,
  stanceFor,
  TAKE_REACH,
  TAKE_SLACK,
  wouldBolt,
  wouldDraw,
} from "@yutopia/shared/crime";
import { nightness } from "@yutopia/shared/dark";
import type { Npc, Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";

// (plan 170 phase 2, F1a) Fear is held, not rolled. A townsperson with a gun on them has a fear the server steps —
// up with the muzzle on them, down when it's off — against a nerve that's theirs (what they are, and who). What they
// do comes of the two, live: they stand and stare (not scared enough), put their hands up, kneel, lie face down (told
// to, sooner); plead while they're only wary; hand over at the speed of their fear; and when the muzzle's off them
// and the fear's drained, bolt — or, the few who carry and have the nerve, go for it (a revolver; pepper spray up
// close). features/crime.ts owns the rest (the take's content, the report, the till).

export type Held = NonNullable<ReturnType<NonNullable<WorldRoom["npcMind"]>["held"]>>;

export interface Victim {
  key: string;
  id: string;
  name: string;
  job: string;
  /** whose hold-up */
  uid: number;
  sid: string;
  fear: number;
  nerve: number;
  stance: Stance;
  /** asked down: 0 no, 1 to their knees, 2 on their face */
  order: number;
  since: number;
  /** the muzzle off them since (0: on them) */
  offAt: number;
  /** their hands were up at some point (a bolt's a getting-away, not a walking-off) */
  heldEver: boolean;
  shot: boolean;
  shouts: number;
  sayAt: number;
  /** what they had is taken */
  taken: boolean;
  /** a hand-over under way: done at; how long it is */
  take: number;
  takeMs: number;
  carry: Carry;
  /** (phase 3–4) their phone was taken (or they've none): no call; the hand-over under way is the phone's */
  noPhone: boolean;
  phoneAsk: boolean;
  /** where it's happening (the report's place) */
  level: number;
  x: number;
  y: number;
}

export interface FearDeps {
  /** the law's clock scale (tests) */
  T: number;
  playerOfUid(uid: number): Player | undefined;
  clientOf(sid: string): WorldClient | undefined;
  /** who their gun's on now ("n:<id>", "p:<sid>", "") */
  aimOf(sid: string): string;
  free(p: Player): boolean;
  friendsOf(id: string, level: number, x: number, y: number): number;
  npcSay(n: Npc, line: readonly [string, string]): void;
  say(p: Player, en: string, pt: string, tone?: "info" | "warn"): void;
  sync(uid: number, force?: boolean): void;
  /** (plan 170 phase 12) their face is covered: frightening before the gun's said anything */
  masked?(p: Player): boolean;
  /** the hand-over's done: what they give is the robber's (crime.ts: the wallet, the goods) */
  give(p: Player, v: Victim, now: number, dropped: boolean): void;
  /** …the phone, asked for after (no call from them now) */
  givePhone(p: Player, v: Victim, now: number): void;
  /** whether their phone's gone already today */
  phoneless(key: string): boolean;
  /** they go for a gun (crime.ts's shots) */
  draw(p: Player, v: Victim, now: number): void;
  /** it's over for them: they bolted, were let go (the robber left), were sprayed at and ran, or are gone */
  released(v: Victim, why: "bolt" | "left" | "draw" | "gone", p: Player | undefined, now: number): void;
}

export interface CrimeFear {
  /** a gun on a townsperson, held AIM_MS: theirs to fear (false: they can't be held up now) */
  aimed(p: Player, h: Held, now: number): boolean;
  /** each frame's part (the hand-overs), each think's (fear, stances, bolts) */
  step(now: number): void;
  think(now: number, dt: number): void;
  /** E on someone held: the hand-over starts */
  take(p: Player, id: string, now: number): boolean;
  /** a shouted line (SHOUTS' index), a shot fired by `p` */
  shout(p: Player, line: number, now: number): boolean;
  shot(p: Player): void;
  has(key: string): boolean;
  of(key: string): Victim | undefined;
  mine(uid: number): Victim[];
  /** blinded by spray till */
  blind(sid: string, now: number): boolean;
  drop(key: string): void;
  leave(sid: string): void;
}

const ACT: Record<Stance, string> = { freeze: "freeze", hands: "hands", kneel: "law-kneel", prone: "prone" };
const HOLD_MS = 10 * 60_000;

export function crimeFear(room: WorldRoom, D: FearDeps): CrimeFear {
  const victims = new Map<string, Victim>();
  const shoutAt = new Map<string, number>();
  const blind = new Map<string, number>();
  /** fear's own clock: the law's scale makes a test's second ten */
  const K = 1 / (Number(process.env.YUTOPIA_FEAR_SCALE) || D.T);

  const inOf = (p: Player, v: Victim, at: { level: number; x: number; y: number }, aimed: boolean): FearIn => {
    const dist = Math.hypot(at.x - p.x, at.y - p.y);
    // (the head: the muzzle's line passing above their shoulders at their distance — the pitch is the look's)
    const rise = Math.tan((p.pitch ?? 0) / 40) * dist;
    return {
      aimed,
      head: aimed && rise > 0.12 && rise < 0.6,
      dist,
      big: BIG_GUNS.includes(p.gun),
      night: nightness(room.state.hour) > 0.5,
      friends: D.friendsOf(v.id, at.level, at.x, at.y),
    };
  };
  const pose = (v: Victim, p: Player, st: Stance, act = ACT[st]) => {
    v.stance = st;
    room.npcMind?.handsUp(v.key, HOLD_MS, p.x, p.y, act);
  };
  const line = (v: Victim, list: readonly (readonly [string, string])[], now: number) => {
    const n = room.state.npcs.get(v.id);
    if (!n) return;
    v.sayAt = now;
    D.npcSay(n, list[Math.floor(Math.random() * list.length)]);
  };
  const end = (v: Victim, why: "bolt" | "left" | "draw" | "gone", p: Player | undefined, now: number) => {
    victims.delete(v.key);
    if (why !== "draw") room.npcMind?.letGo(v.key);
    D.released(v, why, p, now);
    if (p) D.sync(p.uid, true);
  };

  const api: CrimeFear = {
    aimed(p, h, now) {
      const was = victims.get(h.key);
      if (was) return was.uid === p.uid;
      const job = h.work?.job ?? h.job ?? "";
      const v: Victim = {
        key: h.key,
        id: `place:${h.key}`,
        name: h.name,
        job,
        uid: p.uid,
        sid: p.sid,
        fear: 0,
        nerve: nerveOf(h.key, job),
        stance: "freeze",
        order: 0,
        since: now,
        offAt: 0,
        heldEver: false,
        shot: false,
        shouts: 0,
        sayAt: 0,
        taken: false,
        take: 0,
        takeMs: 0,
        carry: carries(h.key, job),
        noPhone: !hasPhone(h.key) || D.phoneless(h.key),
        phoneAsk: false,
        level: h.level,
        x: h.x,
        y: h.y,
      };
      v.fear = Math.max(0, Math.min(1, fearStart(inOf(p, v, h, true)) + (D.masked?.(p) ? MASK.fear : 0)));
      const st = stanceFor(v.fear, v.nerve, 0);
      if (!room.npcMind?.handsUp(h.key, HOLD_MS, p.x, p.y, ACT[st])) return false;
      v.stance = st;
      v.heldEver = st !== "freeze";
      victims.set(h.key, v);
      line(v, st === "freeze" ? DEFY_LINES : HANDS_LINES, now);
      D.sync(p.uid, true);
      return true;
    },
    step(now) {
      for (const v of victims.values()) {
        if (!v.take || now < v.take) continue;
        const p = D.playerOfUid(v.uid);
        v.take = 0;
        if (!p) continue;
        if (v.phoneAsk) {
          v.phoneAsk = false;
          v.noPhone = true;
          D.givePhone(p, v, now);
        } else {
          v.taken = true;
          D.give(p, v, now, v.stance !== "hands" || v.fear >= 0.9);
        }
        if (v.stance === "hands") pose(v, p, "hands");
        D.sync(p.uid, true);
      }
    },
    think(now, dt) {
      for (const [sid, until] of blind) if (now > until) blind.delete(sid);
      for (const v of [...victims.values()]) {
        const p = D.playerOfUid(v.uid);
        const h = room.npcMind?.held(v.id);
        if (!h || h.mode === "down" || h.mode === "flee") {
          end(v, "gone", p, now);
          continue;
        }
        if (!p || p.downAt || !sameStreet(p.level, h.level) || Math.hypot(p.x - h.x, p.y - h.y) > LET_GO.far) {
          end(v, "left", p, now);
          continue;
        }
        const aimed = !!p.gun && D.aimOf(p.sid) === `n:${v.id}`;
        const s = inOf(p, v, h, aimed);
        v.fear = fearStep(v.fear, s, dt * K);
        if (aimed) v.offAt = 0;
        else v.offAt ||= now;
        const off = v.offAt ? (now - v.offAt) * K : 0;
        // (a hand-over walked away from: pulled back)
        if (v.take && (!D.free(p) || s.dist > TAKE_REACH + TAKE_SLACK)) {
          v.take = 0;
          v.phoneAsk = false;
          if (v.stance === "hands") pose(v, p, "hands");
          D.say(p, `${v.name} pulled it back — stay close.`, `${v.name} puxou de volta — fique perto.`, "warn");
          D.sync(p.uid, true);
        }
        // the muzzle's off them: the few who carry go for it; the rest, the fear drained, bolt
        if (off > OFF_MS && !v.take) {
          if (wouldDraw(v.fear, v.nerve, v.carry)) {
            if (v.carry === "spray") {
              if (s.dist <= SPRAY.reach) {
                blind.set(p.sid, now + SPRAY.ms);
                const c = D.clientOf(p.sid);
                if (c) room.send(c, "crime:spray", { ms: SPRAY.ms, npc: v.id });
                room.npcMind?.letGo(v.key);
                room.npcMind?.runFrom(v.key, p.x, p.y, BOLT.far, BOLT.ms);
                end(v, "bolt", p, now);
                continue;
              }
            } else {
              D.draw(p, v, now);
              end(v, "draw", p, now);
              continue;
            }
          }
          if (wouldBolt(v.fear, v.nerve)) {
            room.npcMind?.letGo(v.key);
            room.npcMind?.runFrom(v.key, p.x, p.y, BOLT.far, BOLT.ms);
            end(v, v.heldEver ? "bolt" : "left", p, now);
            continue;
          }
        }
        // their body, by fear against nerve (never up again while the gun's on them: a stance only deepens then)
        if (!v.take) {
          let st = stanceFor(v.fear, v.nerve, v.order);
          if (aimed && STANCES.indexOf(st) < STANCES.indexOf(v.stance)) st = v.stance;
          if (st !== v.stance) {
            const up = v.stance === "freeze";
            pose(v, p, st);
            if (st !== "freeze") v.heldEver = true;
            if (up) line(v, HANDS_LINES, now);
            D.sync(p.uid, true);
          } else room.npcMind?.face(v.key, p.x, p.y);
        }
        // (words: defiant, they say so; only wary, they plead)
        if (now - v.sayAt > 4500 && aimed) {
          const mood = fearMood(v.fear, v.nerve);
          if (mood === "defiant") line(v, DEFY_LINES, now);
          else if (mood === "wary" && v.stance === "hands") line(v, PLEAD_LINES, now);
        }
      }
    },
    take(p, id, now) {
      const v = [...victims.values()].find((q) => q.id === id);
      const h = v ? room.npcMind?.held(id) : null;
      if (!v || !h || v.uid !== p.uid || v.take || v.stance === "freeze") return false;
      if (v.taken && v.noPhone) return false;
      if (h.level !== p.level || Math.hypot(h.x - p.x, h.y - p.y) > TAKE_REACH + 0.4) return false;
      // (the rest's given: the phone's asked for — its own, shorter hand-over)
      if (v.taken) {
        v.phoneAsk = true;
        v.take = now + PHONE_MS * D.T;
        v.takeMs = PHONE_MS * D.T;
        if (v.stance === "hands") pose(v, p, "hands", "wad");
        D.sync(p.uid, true);
        return true;
      }
      // (a hand into a pocket, a wad held out — at the speed of their fear; on their knees or their face it's thrown
      // down before them)
      const ms = v.stance === "hands" ? handoverMs(v.fear, v.nerve) : 500;
      v.take = now + ms * D.T;
      v.takeMs = ms * D.T;
      if (v.stance === "hands") pose(v, p, "hands", "wad");
      if (ms >= 2400) line(v, PLEAD_LINES, now);
      D.sync(p.uid, true);
      return true;
    },
    shout(p, i, now) {
      if (!SHOUTS[i] || !p.gun || !D.free(p)) return false;
      if (now - (shoutAt.get(p.sid) ?? 0) < SHOUT_EVERY) return false;
      shoutAt.set(p.sid, now);
      for (const c of room.clients as WorldClient[]) {
        const o = room.state.players.get(c.sessionId);
        if (o && sameStreet(o.level, p.level) && Math.hypot(o.x - p.x, o.y - p.y) < FEAR.heard * 2)
          room.send(c, "crime:shout", { sid: p.sid, line: i });
      }
      for (const v of victims.values()) {
        if (v.uid !== p.uid) continue;
        const h = room.npcMind?.held(v.id);
        if (!h || Math.hypot(h.x - p.x, h.y - p.y) > FEAR.heard) continue;
        // (each shout less than the last: a voice wears thin)
        v.fear = Math.min(1, v.fear + (i === 0 ? FEAR.shout : FEAR.order) * 0.65 ** v.shouts);
        v.shouts++;
        if (i === 1) v.order = Math.min(2, v.order + 1);
        if (i === 2 && !v.take) api.take(p, v.id, now);
      }
      return true;
    },
    shot(p) {
      for (const v of victims.values()) {
        if (v.uid !== p.uid || v.shot) continue;
        const h = room.npcMind?.held(v.id);
        if (!h || Math.hypot(h.x - p.x, h.y - p.y) > FEAR.heard) continue;
        v.shot = true;
        v.fear = Math.min(1, v.fear + FEAR.shot);
      }
    },
    has: (key) => victims.has(key),
    of: (key) => victims.get(key),
    mine: (uid) => [...victims.values()].filter((v) => v.uid === uid),
    blind: (sid, now) => (blind.get(sid) ?? 0) > now,
    drop(key) {
      const v = victims.get(key);
      if (v) end(v, "gone", D.playerOfUid(v.uid), Date.now());
    },
    leave(sid) {
      shoutAt.delete(sid);
      blind.delete(sid);
    },
  };
  return api;
}

export const moodOf = (v: Victim): FearMood => fearMood(v.fear, v.nerve);
