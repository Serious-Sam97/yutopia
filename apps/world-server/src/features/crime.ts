import { ANIM, sameStreet, spaceStoreyOf } from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { AIM_BLADE } from "@yutopia/shared/beam";
import { carKindOf, parkedPose, parseDamage } from "@yutopia/shared/car";
import {
  AIM_MS,
  AIM_REACH,
  aimedAt,
  BAG_MAX_MS,
  BAG_RATE,
  BAG_REACH,
  CAR_COLOUR_NAMES,
  CONTACT,
  CONTACT_ID,
  type CrimeBoard,
  type CrimeOrder,
  type CrimeSelf,
  condition,
  DRAW,
  FENCE,
  FENCE_CUT,
  FENCE_ID,
  FENCE_REACH,
  HANDS_MS,
  HOLDUP_CAP,
  hash01,
  inChopYard,
  KIND_NAMES,
  NO_TILL,
  npcWallet,
  ORDER_KINDS,
  ORDER_MS,
  ORDER_PAY,
  ORDER_RANK,
  ORDER_XP,
  ORDERS,
  orderPay,
  PICK,
  TAKE_REACH,
  TILL_JOBS,
  temperOf,
  tillCash,
  XP,
} from "@yutopia/shared/crime";
import { buildingsFor, editsNow } from "@yutopia/shared/grounds";
import { fmtMoney, rankOf } from "@yutopia/shared/jobs";
import { byteToYaw, faceByte, MV_AIM } from "@yutopia/shared/move";
import { inStrikeCompound } from "@yutopia/shared/strike/land";
import { Npc, type Player } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// The criminal's work (docs/plan/147-criminal.md). Hired by the contact upstairs in the Bar (F4a: jobs.ts's
// criminal place). A gun held on someone (a gun out and aimed, AIM_MS): a townsperson reacts by temper — hands up,
// runs, or draws one of their own —; a player is told and may put their hands up (the law's H). Hands up and near:
// their cash taken (F3a: cash on hand, up to §500; an NPC's wallet of the day). A clerk at their till held up: the bag
// fills while you stay near (the till's cash of the day). Cars to order (rank 2 up): the contact's list, its car locked
// (the lockpick's: F6a, the client's game, told here), hotwired, driven undamaged into the chop shop's yard. What's
// taken is hot (this room's memory: caught or downed, it's gone) till the fence by the chop shop makes it clean cash.
// Every crime goes through the law's hooks (plan 146): the victim's own report (`alarm`) when they're let go.

/** The law's clock scale (tests): the same as features/law.ts reads. */
const T = Number(process.env.YUTOPIA_LAW_SCALE) || 1;
const day = (now = Date.now()) => Math.floor(now / 86_400_000);

export interface CrimeHooks {
  /** a car on the list, locked to `p` (not picked by them yet) */
  lockedTo(objId: string, p: Player): boolean;
  /** what's hot on them gone: caught (booked), or down */
  lost(uid: number, why: "caught" | "down"): void;
  /** hot cash on them (tests, the HUD's) */
  hot(uid: number): number;
}

interface Rec {
  uid: number;
  hot: number;
  /** the order taken (its id) */
  order: string;
  picked: Set<string>;
  wired: Set<string>;
  bag: Bag | null;
  sent: string;
}
interface Bag {
  npc: string;
  key: string;
  building: string;
  n: number;
  at: number;
  level: number;
  x: number;
  y: number;
}
interface Order {
  id: string;
  obj: string;
  kind: string;
  colour: number;
  where: string;
  x: number;
  y: number;
  uid: number;
  until: number;
}

registerFeature((room: WorldRoom) => {
  const recs = new Map<number, Rec>();
  const rec = (uid: number): Rec => {
    let r = recs.get(uid);
    if (!r) {
      r = { uid, hot: 0, order: "", picked: new Set(), wired: new Set(), bag: null, sent: "" };
      recs.set(uid, r);
    }
    return r;
  };
  /** who's aiming at whom, since when (and whether it's been answered) */
  const aims = new Map<string, { target: string; since: number; done: boolean }>();
  /** townspeople held up: by whom, till when (their hands up) */
  const holds = new Map<string, { uid: number; sid: string; id: string; until: number; taken: boolean }>();
  /** wallets emptied today (an NPC's key → the day) */
  const emptied = new Map<string, number>();
  /** each till's cash left today */
  const tills = new Map<string, { day: number; left: number }>();
  /** townspeople who drew: their shots to come */
  const draws = new Map<string, { id: string; sid: string; next: number; left: number }>();
  /** a player told someone has a gun on them (their sid → when) */
  const told = new Map<string, number>();
  let orders: Order[] = [];
  let seq = 0;
  let thinkAt = 0;

  const clientOf = (sid: string) => (room.clients as WorldClient[]).find((c) => c.sessionId === sid);
  const playerOfUid = (uid: number) =>
    [...room.state.players.values()].find((q) => q.uid === uid && !q.bot) as Player | undefined;
  const say = (p: Player, text: string, tone: "info" | "warn" = "info") => {
    const c = clientOf(p.sid);
    if (c) room.send(c, "toast", { text, tone });
  };
  const exempt = (p: Player) =>
    p.bot || !!room.strike?.claims(p.sid) || (p.admin && hasPower(p.powers, "unhurt")) || inStrikeCompound(p.x, p.y);
  const hired = (p: Player) => room.jobs?.of(p.uid).some((j) => j.job === "criminal" && j.hired) ?? false;
  const rankNow = (p: Player) => rankOf(room.jobs?.of(p.uid).find((j) => j.job === "criminal")?.xp ?? 0);
  const free = (p: Player) => !p.downAt && !p.busy && !room.law?.bound(p.sid);
  const xp = (p: Player, n: number, detail: string) => {
    if (hired(p) && n > 0) void room.jobs?.done(p, "criminal", 0, n, detail);
  };

  // ── mine, on the wire ──
  const selfOf = (r: Rec): CrimeSelf => ({
    hot: Math.round(r.hot),
    order: r.order,
    bag: r.bag ? { n: Math.round(r.bag.n), left: Math.round(tillLeft(r.bag.building)), x: r.bag.x, y: r.bag.y } : null,
    picked: [...r.picked],
    wired: [...r.wired],
  });
  const sync = (uid: number, force = false) => {
    const r = recs.get(uid);
    if (!r) return;
    const self = selfOf(r);
    const s = JSON.stringify(self);
    if (!force && s === r.sent) return;
    r.sent = s;
    const p = playerOfUid(uid);
    const c = p ? clientOf(p.sid) : undefined;
    if (c) room.send(c, "crime", self);
  };

  // ── the contact and the fence (the plan's own NPCs, like the law's officers) ──
  const contactLevel = () => spaceStoreyOf(CONTACT.key, CONTACT.storey)?.index ?? -1;
  const makeNpc = (id: string, name: string, role: string, look: string, at: { x: number; y: number; a: number }) => {
    const npc = new Npc();
    npc.id = id;
    npc.kind = "folk";
    Object.assign(npc, { x: at.x, y: at.y, z: 0, level: 0, a: ANIM.idle });
    npc.yaw = faceByte(Math.cos(at.a), Math.sin(at.a));
    npc.name = name;
    npc.role = role;
    npc.look = look;
    npc.mood = "";
    room.state.npcs.set(id, npc);
    return npc;
  };
  const contact = makeNpc(
    CONTACT_ID,
    CONTACT.name,
    "The contact\x1fO contato",
    JSON.stringify({
      gender: "masculine",
      skin: "#b98a68",
      hair: "short",
      hairColor: "#1c1816",
      top: "shirt",
      topColor: "#2b2b30",
      outer: "sportcoat",
      outerColor: "#3a2c26",
      bottom: "trousers",
      bottomColor: "#18181b",
      shoes: "boots",
    }),
    CONTACT,
  );
  makeNpc(
    FENCE_ID,
    FENCE.name,
    "The fence\x1fO receptador",
    JSON.stringify({
      gender: "masculine",
      skin: "#d9b08c",
      hair: "curly",
      hairColor: "#6b4a2e",
      top: "tee",
      topColor: "#6b6f55",
      outer: "denim",
      outerColor: "#34465e",
      bottom: "jeans",
      bottomColor: "#2a3346",
      shoes: "boots",
      accessory: "cap",
    }),
    FENCE,
  );
  // (the contact's floor is the world's: the bar's upstairs, its index as laid — put there once it's known)
  const placeContact = () => {
    const lv = contactLevel();
    if (lv >= 0 && contact.level !== lv) contact.level = lv;
  };

  // ── the tills ──
  const tillLeft = (building: string) => {
    const d = day();
    let t = tills.get(building);
    if (!t || t.day !== d) {
      t = { day: d, left: tillCash(building, d) };
      tills.set(building, t);
    }
    return t.left;
  };
  const tillTake = (building: string, n: number) => {
    const left = tillLeft(building);
    const k = Math.min(left, n);
    const t = tills.get(building);
    if (t) t.left = left - k;
    return k;
  };
  const buildingName = (key: string) => buildingsFor(editsNow()).find((b) => b.key === key)?.name ?? key;

  // ── a gun on someone (phase 1) ──
  /** who `p` has their gun on now, if anyone: a player ("p:<sid>") or a townsperson ("n:<id>") */
  const targetOf = (p: Player): string => {
    if (!p.gun || (p.mv & MV_AIM) === 0 || !free(p) || exempt(p)) return "";
    // (aiming, the body stands bladed: its facing AIM_BLADE right of the look, which the gun is along — shared beam.ts)
    const yaw = byteToYaw(p.yaw) - AIM_BLADE;
    let best = "";
    let bd = AIM_REACH + 1;
    for (const q of room.state.players.values()) {
      if (q.sid === p.sid || q.bot || q.downAt || !sameStreet(q.level, p.level) || exempt(q)) continue;
      if (!aimedAt(p.x, p.y, yaw, q.x, q.y)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) [best, bd] = [`p:${q.sid}`, d];
    }
    for (const n of room.state.npcs.values()) {
      if (!n.id.startsWith("place:") || n.level !== p.level || n.car) continue;
      if (!aimedAt(p.x, p.y, yaw, n.x, n.y)) continue;
      const d = Math.hypot(n.x - p.x, n.y - p.y);
      if (d < bd) [best, bd] = [`n:${n.id}`, d];
    }
    return best;
  };
  /** A clerk at work at a till: theirs the robbery's (the building's key), else null. */
  const tillOf = (h: NonNullable<ReturnType<NonNullable<WorldRoom["npcMind"]>["held"]>>) =>
    h.work && TILL_JOBS.includes(h.work.job) && !NO_TILL.includes(h.work.building) ? h.work.building : null;

  /** A townsperson at gunpoint, AIM_MS on: by temper — or a robbery, at their till. */
  const npcAimed = (p: Player, id: string, now: number) => {
    const h = room.npcMind?.held(id);
    if (!h || h.mode === "flee" || h.mode === "down" || holds.has(h.key) || draws.has(h.key)) return;
    const till = tillOf(h);
    if (till) {
      startBag(p, id, h.key, till, h, now);
      return;
    }
    const t = temperOf(h.key);
    if (t === "run") {
      room.npcMind?.runFrom(h.key, p.x, p.y);
      room.law?.crime("holdup", p, { npc: id });
      return;
    }
    if (t === "draw") {
      room.npcMind?.draw(h.key, DRAW.first + DRAW.every * DRAW.shots + 400, p.x, p.y);
      draws.set(h.key, { id, sid: p.sid, next: now + DRAW.first, left: DRAW.shots });
      return;
    }
    room.npcMind?.handsUp(h.key, HANDS_MS * T, p.x, p.y);
    holds.set(h.key, { uid: p.uid, sid: p.sid, id, until: now + HANDS_MS * T, taken: false });
    // (seen by whoever's near — and their own call once they're let go, the thief beside them or not)
    room.law?.crime("holdup", p, { npc: id, alarm: { name: h.name, ms: HANDS_MS + 2000 } });
  };
  /** A player with a gun on them: told (again every few seconds while it's on them). */
  const playerAimed = (p: Player, q: Player, now: number) => {
    if (now - (told.get(q.sid) ?? 0) < 4000) return;
    told.set(q.sid, now);
    const c = clientOf(q.sid);
    if (c) room.send(c, "crime:aimed", { by: p.name, sid: p.sid });
  };

  // ── the robbery's bag (phase 3) ──
  const startBag = (
    p: Player,
    id: string,
    key: string,
    building: string,
    h: { name: string; level: number; x: number; y: number },
    now: number,
  ) => {
    const r = rec(p.uid);
    if (r.bag) return;
    if (tillLeft(building) <= 0) {
      room.npcMind?.handsUp(key, 6000, p.x, p.y);
      say(p, "The till's empty — it was done today.", "warn");
      return;
    }
    if (!room.npcMind?.handsUp(key, BAG_MAX_MS * T, p.x, p.y, "fill")) return;
    r.bag = { npc: id, key, building, n: 0, at: now, level: h.level, x: h.x, y: h.y };
    holds.set(key, { uid: p.uid, sid: p.sid, id, until: now + BAG_MAX_MS * T, taken: true });
    room.law?.crime("robbery", p, { npc: id, alarm: { name: `${buildingName(building)}'s alarm`, ms: 8000 } });
    sync(p.uid, true);
  };
  const bagTick = (r: Rec, now: number, dt: number) => {
    const b = r.bag;
    if (!b) return;
    const p = playerOfUid(r.uid);
    const near = !!p && free(p) && p.level === b.level && Math.hypot(p.x - b.x, p.y - b.y) <= BAG_REACH;
    const over = now - b.at > BAG_MAX_MS * T || tillLeft(b.building) <= 0;
    if (near && !over) {
      b.n += tillTake(b.building, BAG_RATE * dt);
      return;
    }
    // done: what's in the bag is theirs, hot (gone with them down or away)
    r.bag = null;
    holds.delete(b.key);
    room.npcMind?.letGo(b.key);
    if (p && b.n > 0) {
      r.hot += b.n;
      say(p, `The bag: ${fmtMoney(b.n)} — hot till the fence cleans it.`);
      xp(p, XP.robbery, buildingName(b.building));
    } else if (b.n > 0) r.hot += b.n;
    sync(r.uid, true);
  };

  // ── a draw: their shots at whoever held them up ──
  const drawTick = (now: number) => {
    for (const [key, d] of draws) {
      if (now < d.next) continue;
      const q = room.state.players.get(d.sid);
      const n = room.state.npcs.get(d.id);
      const h = room.npcMind?.held(d.id);
      if (!q || !n || !h || d.left <= 0) {
        draws.delete(key);
        room.npcMind?.letGo(key);
        if (q && h) room.npcMind?.runFrom(key, q.x, q.y);
        continue;
      }
      d.left--;
      d.next = now + DRAW.every;
      const far = Math.hypot(q.x - n.x, q.y - n.y);
      const hit = !q.downAt && far <= DRAW.reach && Math.random() < DRAW.hit * (1 - far / (DRAW.reach * 1.5));
      if (hit) {
        room.survival?.hurt(q.sid, DRAW.dmg);
        q.hitAt = now;
        q.hitYaw = Math.atan2(n.y - q.y, n.x - q.x);
      }
      const wire = {
        npc: d.id,
        sid: q.sid,
        ox: n.x,
        oy: n.y,
        oz: 1.35,
        x: q.x + (hit ? 0 : (Math.random() - 0.5) * 2),
        y: q.y + (hit ? 0 : (Math.random() - 0.5) * 2),
        z: 1.1,
        hit,
      };
      for (const c of room.clients as WorldClient[]) {
        const o = room.state.players.get(c.sessionId);
        if (o && sameStreet(o.level, n.level) && Math.hypot(o.x - n.x, o.y - n.y) < 120)
          room.send(c, "crime:npcshot", wire);
      }
    }
  };

  // ── cars to order (phase 5) ──
  const whereOf = (x: number, y: number) => {
    let best = "";
    let bd = 90;
    for (const b of buildingsFor(editsNow())) {
      const d = Math.hypot((b.x0 + b.x1) / 2 - x, (b.z0 + b.z1) / 2 - y);
      if (d < bd) [best, bd] = [b.name, d];
    }
    return best ? `near the ${best}` : `${Math.round(x)}, ${Math.round(y)}`;
  };
  const refill = (now: number) => {
    // (lapsed: off the list — its taker told)
    for (const o of orders)
      if (o.uid && now > o.until) {
        const p = playerOfUid(o.uid);
        const r = recs.get(o.uid);
        if (r?.order === o.id) {
          r.order = "";
          sync(o.uid, true);
        }
        if (p) say(p, "The contact: too slow — that car's off the list.", "warn");
        o.uid = -1;
      }
    orders = orders.filter((o) => o.uid >= 0 && room.state.objects.has(o.obj));
    if (orders.length >= ORDERS) return;
    const cars = (room.carSeat?.orderable() ?? []).filter(
      (c) => ORDER_KINDS.includes(carKindOf(c.model)) && !orders.some((o) => o.obj === c.id),
    );
    // (the same pick for a while: shuffled by the hour)
    const hour = Math.floor(now / 3_600_000);
    cars.sort((a, b) => hash01(`${a.id}:${hour}`) - hash01(`${b.id}:${hour}`));
    for (const c of cars.slice(0, ORDERS - orders.length))
      orders.push({
        id: `o${(++seq).toString(36)}`,
        obj: c.id,
        kind: carKindOf(c.model),
        colour: c.colour,
        where: whereOf(c.x, c.y),
        x: Math.round(c.x),
        y: Math.round(c.y),
        uid: 0,
        until: 0,
      });
  };
  const boardFor = (p: Player): CrimeBoard => ({
    ordersAt: ORDER_RANK,
    orders:
      hired(p) && rankNow(p) >= ORDER_RANK
        ? orders
            .filter((o) => !o.uid || o.uid === p.uid)
            .map(
              (o): CrimeOrder => ({
                id: o.id,
                obj: o.obj,
                kind: o.kind,
                colour: o.colour,
                where: o.where,
                x: o.x,
                y: o.y,
                pay: ORDER_PAY,
                mine: o.uid === p.uid,
                until: o.until,
              }),
            )
        : [],
  });
  const sendBoard = (p: Player) => {
    const c = clientOf(p.sid);
    if (c) room.send(c, "crime:board", boardFor(p));
  };
  /** The car of an order: driven (its vehicle) or parked (its object). */
  const vehicleOf = (obj: string) => [...room.state.vehicles.values()].find((v) => v.obj === obj);
  const deliverTick = () => {
    for (const o of orders) {
      if (o.uid <= 0) continue;
      const v = vehicleOf(o.obj);
      if (!v || !inChopYard(v.x, v.z) || Math.hypot(v.vx, v.vz) > 0.6) continue;
      const p = playerOfUid(o.uid);
      const driver = v.seats.split("|")[0];
      if (!p || driver !== p.sid) continue;
      const cond = condition(parseDamage(v.dmg));
      const base = orderPay(ORDER_PAY, cond);
      const r = rec(p.uid);
      r.order = "";
      r.picked.delete(o.obj);
      r.wired.delete(o.obj);
      r.wired.delete(v.id);
      o.uid = -1;
      room.carSeat?.chop(o.obj);
      const kind = KIND_NAMES[o.kind]?.[0] ?? o.kind;
      if (base <= 0) {
        say(p, `The chop shop won't take that wreck. Nothing for the ${kind}.`, "warn");
        xp(p, Math.round(ORDER_XP / 3), "a wreck");
      } else {
        // (an order's pay is clean cash — the contact's, not hot: plan 144 F2, crimes pay cash)
        void room.jobs?.done(p, "criminal", base, ORDER_XP, `${kind}, ${Math.round(cond * 100)}%`, true);
        say(p, `Delivered: the ${kind} at ${Math.round(cond * 100)}% — paid in cash.`);
      }
      sync(p.uid, true);
      sendBoard(p);
    }
  };

  const hooks: CrimeHooks = {
    lockedTo(objId, p) {
      // (only once someone's taken it: a car on the list nobody's after is the town's as ever)
      const o = orders.find((q) => q.obj === objId && q.uid > 0);
      if (!o) return false;
      return !recs.get(p.uid)?.picked.has(objId);
    },
    lost(uid, why) {
      const r = recs.get(uid);
      if (!r) return;
      const had = Math.round(r.hot + (r.bag?.n ?? 0));
      if (r.bag) {
        holds.delete(r.bag.key);
        room.npcMind?.letGo(r.bag.key);
      }
      r.bag = null;
      r.hot = 0;
      sync(uid, true);
      const p = playerOfUid(uid);
      if (p && had > 0)
        say(p, why === "caught" ? `${fmtMoney(had)} hot — taken as evidence.` : `${fmtMoney(had)} hot — lost.`, "warn");
    },
    hot: (uid) => Math.round(recs.get(uid)?.hot ?? 0),
  };
  room.crime = hooks;

  // ── the messages ──
  // take the cash of someone held up: hands up, near (F3a: cash on hand, up to §500)
  room.onMessage("crime:take", async (client: WorldClient, m: { sid?: string; npc?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || exempt(p)) return;
    const now = Date.now();
    if (typeof m?.npc === "string" && m.npc.startsWith("place:")) {
      const h = room.npcMind?.held(m.npc);
      const hold = h ? holds.get(h.key) : undefined;
      if (!h || !hold || hold.taken || hold.uid !== p.uid || now > hold.until) return;
      if (h.level !== p.level || Math.hypot(h.x - p.x, h.y - p.y) > TAKE_REACH + 0.4) return;
      hold.taken = true;
      const d = day(now);
      const n = emptied.get(h.key) === d ? 0 : npcWallet(h.key, d);
      emptied.set(h.key, d);
      if (n <= 0) {
        say(p, `${h.name} has nothing on them — taken already today.`, "warn");
        return;
      }
      const r = rec(p.uid);
      r.hot += n;
      sync(p.uid, true);
      say(p, `${fmtMoney(n)} from ${h.name} — hot till the fence cleans it.`);
      xp(p, XP.holdup, h.name);
      return;
    }
    const q = typeof m?.sid === "string" ? room.state.players.get(m.sid) : undefined;
    if (!q || q.sid === p.sid || exempt(q) || q.level !== p.level) return;
    if (Math.hypot(q.x - p.x, q.y - p.y) > TAKE_REACH + 0.4) return;
    // (their hands up: the law's own H — or down where they lie)
    if (!(room.law?.bound(q.sid) || q.downAt)) return;
    const w = room.money?.wallet(q.uid);
    const n = Math.min(HOLDUP_CAP, Math.max(0, Math.floor(w?.cash ?? 0)));
    if (n <= 0) {
      say(p, `${q.name} has no cash on them.`, "warn");
      return;
    }
    const after = await room.money?.change(q.uid, -n, 0, "robbed", p.name, p.uid);
    if (!after) return;
    const r = rec(p.uid);
    r.hot += n;
    sync(p.uid, true);
    say(p, `${fmtMoney(n)} from ${q.name} — hot till the fence cleans it.`);
    say(q, `${p.name} took ${fmtMoney(n)} from you.`, "warn");
    room.law?.crime("holdup", p, { sid: q.sid });
    xp(p, XP.holdup, q.name);
  });
  // a clerk at their till: the bag (as a gun held on them starts it — this asks for it, the E prompt's)
  room.onMessage("crime:rob", (client: WorldClient, m: { npc?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || exempt(p) || !p.gun || typeof m?.npc !== "string") return;
    const h = room.npcMind?.held(m.npc);
    if (!h || h.level !== p.level || Math.hypot(h.x - p.x, h.y - p.y) > BAG_REACH) return;
    const till = tillOf(h);
    if (till) startBag(p, m.npc, h.key, till, h, Date.now());
  });
  room.onMessage("crime:board", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    if (p) sendBoard(p);
  });
  room.onMessage("crime:order", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !hired(p) || !room.jobs?.onDuty(p, "criminal")) return;
    if (rankNow(p) < ORDER_RANK) return say(p, "The contact: cars are for those who've proved themselves.", "warn");
    const r = rec(p.uid);
    if (r.order) return say(p, "One car at a time.", "warn");
    const o = orders.find((q) => q.id === m?.id && !q.uid);
    if (!o) return sendBoard(p);
    o.uid = p.uid;
    o.until = Date.now() + ORDER_MS;
    r.order = o.id;
    sync(p.uid, true);
    sendBoard(p);
    const col = CAR_COLOUR_NAMES[o.colour]?.[0] ?? "";
    say(p, `The contact: a ${col} ${KIND_NAMES[o.kind]?.[0] ?? o.kind}, ${o.where}. To the chop shop, no scratches.`);
  });
  room.onMessage("crime:drop", (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r?.order) return;
    const o = orders.find((q) => q.id === r.order);
    if (o) {
      o.uid = 0;
      o.until = 0;
    }
    r.order = "";
    sync(p.uid, true);
    sendBoard(p);
  });
  // the lockpick won (the client's game, F6a): this car opens to them
  room.onMessage("crime:pick", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || !free(p) || typeof m?.id !== "string") return;
    const o = orders.find((q) => q.obj === m.id && q.uid > 0);
    const ob = room.state.objects.get(m.id);
    if (!o || !ob || p.level !== 0) return;
    const pose = parkedPose(fromSchema(ob));
    if (Math.hypot(pose.x - p.x, pose.y - p.y) > PICK.reach + 2.5) return;
    rec(p.uid).picked.add(m.id);
    sync(p.uid, true);
    // (someone's car broken into: the law's — seen, or not)
    room.law?.crime("breakin", p, { car: m.id });
  });
  room.onMessage("crime:wire", (client: WorldClient, m: { id?: string }) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || typeof m?.id !== "string") return;
    rec(p.uid).wired.add(m.id);
    sync(p.uid, true);
  });
  // the fence: what's hot, clean (a cut kept), into cash
  room.onMessage("crime:fence", async (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const r = p ? recs.get(p.uid) : undefined;
    if (!p || !r || !free(p) || p.level !== 0) return;
    if (Math.hypot(p.x - FENCE.x, p.y - FENCE.y) > FENCE_REACH + 0.6) return;
    const hot = Math.floor(r.hot);
    if (hot <= 0) return say(p, "Dino: nothing hot on you, friend.");
    r.hot -= hot;
    const clean = Math.round(hot * (1 - FENCE_CUT));
    sync(p.uid, true);
    const w = await room.money?.change(p.uid, clean, 0, "fence", `${fmtMoney(hot)} hot`);
    if (!w) {
      r.hot += hot;
      sync(p.uid, true);
      return say(p, "Dino: not now — come back in a bit.", "warn");
    }
    say(p, `Dino takes his cut: ${fmtMoney(clean)} clean cash.`);
    xp(p, Math.max(1, Math.round((hot / 100) * XP.fence)), "the fence");
  });

  return {
    tick(dt, now) {
      // aims: held long enough, answered once
      for (const p of room.state.players.values()) {
        const t = targetOf(p);
        const a = aims.get(p.sid);
        if (!t) {
          if (a) aims.delete(p.sid);
          continue;
        }
        if (!a || a.target !== t) {
          aims.set(p.sid, { target: t, since: now, done: false });
          continue;
        }
        if (now - a.since < AIM_MS) continue;
        if (t.startsWith("p:")) {
          const q = room.state.players.get(t.slice(2));
          if (q) playerAimed(p, q, now);
        } else if (!a.done) {
          a.done = true;
          npcAimed(p, t.slice(2), now);
        }
      }
      for (const r of recs.values()) if (r.bag) bagTick(r, now, dt);
      drawTick(now);
      if (now - thinkAt < 500) return;
      thinkAt = now;
      placeContact();
      // hands down: let go (and their call: the law's alarm)
      for (const [key, h] of holds)
        if (now > h.until) {
          holds.delete(key);
          room.npcMind?.letGo(key);
          if (room.npcMind?.held(h.id)) room.npcMind?.phone(key, 4000);
        }
      refill(now);
      deliverTick();
      for (const r of recs.values()) sync(r.uid);
    },
    join(client, p) {
      const r = recs.get(p.uid);
      if (r) {
        r.sent = "";
        sync(p.uid, true);
      }
      room.send(client, "crime:board", boardFor(p));
    },
    leave(_client, p) {
      aims.delete(p.sid);
      told.delete(p.sid);
    },
    dispose() {
      room.crime = null;
    },
  };
});
