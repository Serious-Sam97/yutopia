import type { AvatarLayers, ServerMessages } from "@yutopia/shared";
import { type CrimeSelf, GOODS, PLATES, SEEN, SHOUTS } from "@yutopia/shared/crime";
import { fmtMoney, rankOf } from "@yutopia/shared/jobs";
import { WIRE } from "@yutopia/shared/lock";
import { lang } from "@/lib/i18n";
import type { WorldController } from "./controller";
import { wiredNow, wireFelt, wireSeen } from "./crime-keys";
import {
  CHOP_YARD,
  CONTACT_AT,
  FENCE_AT,
  FENCE_CUT,
  FENCE_ID,
  FENCE_REACH,
  orderName,
  TAKE_REACH,
  type TakePlayer,
  takeTarget,
} from "./crime-math";
import { loadGrounds } from "./grounds-load";
import { lawBits } from "./law-math";
import { hud, lampFeed } from "./store";

// (plan 147) The criminal's work on my side: the server's word into the HUD (hot cash, my order, the bag, the cars I
// picked; the burner's list; someone with a gun on me), the lockpick's game opened on a car of the contact's list
// (crime:locked), the waypoint for my order (to the car, then — at its wheel — to the chop shop), and E's prompts:
// someone held up near (their cash), the fence with hot cash on me. The server decides everything
// (world-server features/crime.ts); these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the criminal's prompts and clocks need of the controller */
export type CrimeHost = Pick<WorldController, "room" | "me" | "level" | "cars" | "send" | "tp" | "onFrame">;
type Room = NonNullable<WorldController["room"]>;

const pt = () => lang() === "pt";
const mine = (room: Room | null | undefined) => (room ? room.state.players.get(room.sessionId) : undefined);

// ── (plan 170 phase 12) the mask ──
const masksNow = new Map<string, number>();
const maskLooks = new Map<string, { base: AvatarLayers; kind: number; out: AvatarLayers }>();
/** A covered face's look: the balaclava over the whole head (no hair, no beard showing), the bandana tied over the
 *  nose — in place of the hat, dark. The same object while nothing's changed (the people's rebuild is by it). */
export function maskedLook(sid: string, base: AvatarLayers): AvatarLayers {
  const kind = masksNow.get(sid) ?? 0;
  if (!kind) {
    if (maskLooks.size) maskLooks.delete(sid);
    return base;
  }
  const was = maskLooks.get(sid);
  if (was && was.base === base && was.kind === kind) return was.out;
  const out = {
    ...base,
    accessory: kind === 2 ? "balaclava" : "facecover",
    accessoryColor: kind === 2 ? "#17181b" : "#232a36",
    beard: "none",
    ...(kind === 2 ? { hair: "bald" } : null),
  } as unknown as AvatarLayers;
  maskLooks.set(sid, { base, kind, out });
  return out;
}

// ── the server's word ──
export function crimeMessages(room: Room, c: CrimeHost) {
  room.onMessage("crime", (m: ServerMessages["crime"]) => {
    const was = hud.get().crime;
    hud.set({ crime: m });
    wiredNow(m.wired, m.picked);
    // (an order taken or let go — here or by the server's clock: the list asked again, for its spot)
    if ((was?.order ?? "") !== m.order) c.send("crime:board", {});
    news(was, m);
    orderWay();
  });
  room.onMessage("crime:board", (m: ServerMessages["crime:board"]) => {
    hud.set({ crimeBoard: m });
    orderWay();
  });
  room.onMessage("crime:aimed", (m: ServerMessages["crime:aimed"]) => {
    hud.set({ crimeAimed: { ...m, until: Date.now() + 4800 } });
    heartbeat();
  });
  // (a car on my order: its door locked to me — the lockpick's game, its id; desktop only, F6a; plan 153: knelt at
  // the door while it's open, the server told)
  room.onMessage("crime:locked", (m: ServerMessages["crime:locked"]) => {
    if (hud.get().panel.kind && hud.get().panel.kind !== "lockpick") return;
    if (hud.get().panel.kind !== "lockpick") {
      hud.set({ lockFeel: null });
      c.send("crime:picking", { id: m.id });
    }
    hud.set({ panel: { kind: "lockpick", objectId: m.id } });
  });
  // (plan 170 phase 7) what's felt of the lock under my pick — the panel's; a window broken near: heard
  room.onMessage("crime:lockfeel", (m: ServerMessages["crime:lockfeel"]) => {
    hud.set({ lockFeel: { ...m, seq: (hud.get().lockFeel?.seq ?? 0) + 1 } });
  });
  // (plan 170 phase 12) who's covered: their look's with it (controller.avatarState reads maskedLook)
  room.onMessage("crime:masks", (m: ServerMessages["crime:masks"]) => {
    masksNow.clear();
    for (const [sid, k] of Object.entries(m)) masksNow.set(sid, k);
  });
  // (plan 170 phase 9) the burner buzzed: a text from Nico (its line comes as a toast)
  room.onMessage("crime:buzz", () => void import("./crime-sound").then((s) => s.buzz()));
  room.onMessage("crime:wirefeel", (m: ServerMessages["crime:wirefeel"]) => wireFelt(m));
  room.onMessage("crime:glass", (m: ServerMessages["crime:glass"]) => {
    const me = mine(room);
    if (me && Math.hypot(me.x - m.x, me.y - m.y) < 40) void import("./crime-sound").then((s) => s.glass());
  });
  // (plan 170 phase 2) a shout near: its line in the feed (mine too); pepper spray: blind a while
  room.onMessage("crime:shout", (m: ServerMessages["crime:shout"]) => {
    const who = room.state.players.get(m.sid);
    const l = SHOUTS[m.line];
    if (!who || !l) return;
    lampFeed(`${m.sid === room.sessionId ? (pt() ? "Você" : "You") : who.name}: “${pt() ? l[1] : l[0]}”`, "warn");
  });
  room.onMessage("crime:spray", (m: ServerMessages["crime:spray"]) => {
    hud.set({ crimeSpray: Date.now() + m.ms });
    lampFeed(pt() ? "Spray de pimenta nos olhos!" : "Pepper spray in your eyes!", "warn");
  });
  // (plan 170 phase 14) a text from Nico: kept on the burner's thread; a warning's said on the feed too
  room.onMessage("crime:nicosaid", (m: ServerMessages["crime:nicosaid"]) => {
    hud.set({ crimeTexts: [...hud.get().crimeTexts, m].slice(-6) });
    if (m.topic === "warn") lampFeed(`${CONTACT_AT.name}: ${pt() ? m.pt : m.en}`, "warn", undefined, 6000);
  });
  // (plan 170 phase 13) I'm being robbed: the card's clock — and how it ended
  room.onMessage("crime:robbing", (m: ServerMessages["crime:robbing"]) => {
    const now = Date.now();
    if (m.ms > 0) {
      hud.set({ crimeRobbing: { by: m.by, at: now, until: now + m.ms, down: m.down } });
      heartbeat();
      return;
    }
    hud.set({ crimeRobbing: null });
    if (m.end === "left") lampFeed(pt() ? `${m.by} largou você.` : `${m.by} let it go.`);
  });
  // (plan 153 phase 3) a shop's alarm bell: rung while it lasts, quieter the further I am
  room.onMessage("crime:bell", (m: ServerMessages["crime:bell"]) => {
    const until = performance.now() + m.ms;
    const ring = () => {
      const me = mine(room);
      if (!me || performance.now() > until) return;
      const d = me.level === m.level ? Math.hypot(me.x - m.x, me.y - m.y) : 999;
      void import("./crime-sound").then((s) => s.bellRing(d));
      setTimeout(ring, 900);
    };
    ring();
  });
}

/** What changed of mine, in the feed (the server's own toasts say the sums) — and the robbery's sounds */
function news(was: CrimeSelf | null, now: CrimeSelf) {
  const P = pt();
  if (!was?.bag && now.bag) {
    lampFeed(P ? "O caixa está enchendo a sacola — fique perto." : "The clerk's filling the bag — stay close.", "warn");
    void import("./crime-sound").then((s) => s.till());
  }
  // (cash going in: a rustle as it grows)
  if (was?.bag && now.bag && now.bag.n > was.bag.n) void import("./crime-sound").then((s) => s.rustle());
  // (plan 170 phase 19: the take, item by item — each thing as it's mine, and about what the fence gives for it)
  if (was && (now.goods?.length ?? 0) > (was.goods?.length ?? 0))
    for (const g of (now.goods ?? []).slice(was.goods?.length ?? 0))
      lampFeed(
        P
          ? `Pegou: ${GOODS[g.kind]?.name[1] ?? g.kind}${g.n > 0 ? ` (vale uns ${fmtMoney(g.n)})` : ""}`
          : `Got: a ${GOODS[g.kind]?.name[0] ?? g.kind}${g.n > 0 ? ` (worth about ${fmtMoney(g.n)})` : ""}`,
        "gold",
      );
  // (plan 170 phase 17: the sack zipped as the till's done; the drill for as long as it's on the safe; the fence's
  // notes counted as hot cash comes back clean; the shed's door up for the car, and what's done to it inside)
  if (was?.bag && !now.bag) void import("./crime-sound").then((s) => s.zip());
  if (!was?.drill && now.drill) {
    const ms = now.drill.ms;
    void import("./crime-sound").then((s) => s.drill(ms));
  } else if (was?.drill && !now.drill) void import("./crime-sound").then((s) => s.drillOff());
  if (was && now.hot < was.hot && !now.bag && (now.fence?.left ?? 0) < (was.fence?.left ?? 0))
    void import("./crime-sound").then((s) => s.notes());
  if (was?.deliver?.stage === "look" && now.deliver?.stage === "pull")
    void import("./crime-sound").then((s) => s.rollUp());
  if (was?.deliver?.stage === "pull" && !now.deliver)
    void import("./crime-sound").then((s) => {
      s.stripped();
      s.notes();
    });
  if (!was?.take && now.take)
    lampFeed(P ? "Ele está pegando a carteira — fique perto." : "They're reaching for it — stay close.");
  if (!was?.deliver && now.deliver) lampFeed(P ? "Dino dá a volta no carro…" : "Dino walks round the car…");
  if (was?.deliver?.stage === "look" && now.deliver?.stage === "pull")
    lampFeed(
      P ? `Dino: ${now.deliver.pct}%. O carro vai pro galpão.` : `Dino: ${now.deliver.pct}%. The car's pulled in.`,
    );
  if (was && now.picked.length > was.picked.length)
    lampFeed(
      P ? "Aberto. Segure F ao volante para a ligação direta." : "It's open. Hold F at the wheel to hotwire it.",
      "gold",
    );
}

/** someone with a gun on me: a heartbeat in the ear (the lamp's red edge: LampCrime) */
function heartbeat() {
  void import("./crime-sound").then((s) => s.heartbeat());
}

// ── my order's waypoint: to the car (where it is now: parked, or driven off by someone), then — at its wheel — to the
// chop shop ──
let wayKey = "";
let wayName = "";
let host: CrimeHost | null = null;
function orderWay(c: CrimeHost | null = host) {
  const self = hud.get().crime;
  const o = self?.order ? hud.get().crimeBoard?.orders.find((q) => q.id === self.order) : undefined;
  const P = pt();
  let to: { x: number; y: number; name: string } | null = null;
  if (self?.order && o) {
    const car = carOf(c, o.obj);
    to = car?.mine
      ? { x: CHOP_YARD.x, y: CHOP_YARD.y, name: P ? "Desmanche" : "Chop shop" }
      : // (its spot rounded: the map's route isn't searched again for every metre it's driven)
        o.seen
        ? { x: Math.round((car?.x ?? o.x) / 5) * 5, y: Math.round((car?.y ?? o.y) / 5) * 5, name: orderName(o, P) }
        : // (plan 170 phase 9: not looked at yet — only whereabouts, no marker on it)
          { x: o.x, y: o.y, name: `${orderName(o, P)} ${P ? "(por aqui)" : "(about here)"}` };
  }
  const key = to ? `${to.x},${to.y}|${to.name}` : "";
  if (key === wayKey) return;
  wayKey = key;
  hud.set((s) => {
    const wp = s.lamp.waypoint;
    if (to) {
      wayName = to.name;
      return { lamp: { ...s.lamp, waypoint: to } };
    }
    // (done: my order's marker off — one I set myself kept)
    return wp && wp.name === wayName ? { lamp: { ...s.lamp, waypoint: null } } : {};
  });
}
/** An order's car (its object id): where it is — its vehicle's once driven, else the parked object's — and whether I'm
 *  at its wheel. */
function carOf(c: CrimeHost | null, obj: string): { x: number; y: number; mine: boolean } | null {
  const room = c?.room;
  if (!room || !obj) return null;
  let at: { x: number; y: number; mine: boolean } | null = null;
  room.state.vehicles?.forEach((v) => {
    if (!at && String(v.obj ?? "") === obj)
      at = { x: v.x, y: v.z, mine: String(v.seats ?? "").split("|")[0] === room.sessionId };
  });
  if (at) return at;
  const o = room.state.objects.get(obj);
  return o ? { x: o.x, y: o.y, mine: false } : null;
}

// ── (plan 153) the chop shop's yard and Dino's corner, drawn while I'm near it (tp/crime3d.ts, its own chunk) ──
type Crime3 = import("./tp/crime3d").Crime3;
let c3: Crime3 | null = null;
let c3For: unknown = null;
let c3Loading = false;
let c3Off: (() => void) | null = null;
const C3_NEAR = 170;
const C3_FAR = 240;
function chop3d(c: CrimeHost) {
  const d = c.level === 0 ? Math.hypot(c.me.x - CHOP_YARD.x, c.me.y - CHOP_YARD.y) : Number.POSITIVE_INFINITY;
  const tp = c.tp;
  if (c3 && (d > C3_FAR || c3For !== tp)) {
    c3Off?.();
    c3Off = null;
    c3.dispose();
    c3 = null;
  }
  if (c3 || c3Loading || !tp || d > C3_NEAR) return;
  c3Loading = true;
  void Promise.all([import("./tp/crime3d"), loadGrounds()])
    .then(([m, G]) => {
      c3Loading = false;
      if (c.tp !== tp || c3) return;
      c3 = new m.Crime3(tp, G);
      c3For = tp;
      const off = c.onFrame(() => c3?.frame(String(c.room?.state.npcs?.get(FENCE_ID)?.act ?? "") === "open"));
      c3Off = typeof off === "function" ? off : null;
    })
    .catch(() => {
      c3Loading = false;
    });
}

/** A few times a second: the aimed card's time, the hotwire's ring let go, the order's waypoint at the wheel. */
let kitAsked = false;
export function crimeTick(c: CrimeHost) {
  host = c;
  chop3d(c);
  // (plan 170 phase 16) the criminal's things in the life look: asked for once there's a view to draw them
  if (!kitAsked && c.tp) {
    kitAsked = true;
    const tp = c.tp;
    void import("./tp/crime-props").then((m) => m.adopt(tp.renderer));
  }
  const h = hud.get();
  if (h.crimeAimed && Date.now() > h.crimeAimed.until) hud.set({ crimeAimed: null });
  // (plan 153: the heartbeat while it's on me — hands not up yet)
  else if (h.crimeAimed && performance.now() - beatAt > 950) {
    const me = mine(c.room);
    if (me && !lawBits(me.law ?? 0, lb).hands) {
      beatAt = performance.now();
      heartbeat();
    }
  }
  if (h.crimeWire !== null && performance.now() - wireSeen.at > 300) hud.set({ crimeWire: null });
  if (h.crime?.order) {
    orderWay(c);
    lookFor(c);
  }
  // (those I took from just now, forgotten after a while)
  const now = performance.now();
  for (const [k, at] of taken) if (now - at > TAKEN_MS) taken.delete(k);
}

let beatAt = 0;
/** (plan 170 phase 9) my order's car, not marked yet: looked at a second within 30 m — the server's told */
let lookSince = 0;
let lookAsked = 0;
function lookFor(c: CrimeHost) {
  const self = hud.get().crime;
  const o = self?.order ? hud.get().crimeBoard?.orders.find((q) => q.id === self.order) : undefined;
  if (!o || o.seen || !c.tp) {
    lookSince = 0;
    return;
  }
  const now = performance.now();
  const car = carOf(c, o.obj);
  const s = car && Math.hypot(car.x - c.me.x, car.y - c.me.y) <= SEEN.reach ? c.tp.project(car.x, car.y, 0.8) : null;
  const w = typeof window === "undefined" ? 0 : window.innerWidth;
  const hgt = typeof window === "undefined" ? 0 : window.innerHeight;
  const on = !!s && s.x > w * 0.15 && s.x < w * 0.85 && s.y > hgt * 0.1 && s.y < hgt * 0.9;
  if (!on) {
    lookSince = 0;
    return;
  }
  if (!lookSince) lookSince = now;
  if (now - lookSince >= SEEN.ms && now - lookAsked > 1500) {
    lookAsked = now;
    c.send("crime:seen", { id: o.id });
  }
}
/** (plan 170 phase 2) a held-up townsperson's acts: hands up, on their knees, on their face */
const HELD_ACTS = ["hands", "law-kneel", "prone"];

/** (plan 170 phase 2) A gun out, on foot, no badge: G shouts — "Hands up!" till someone I hold has them up, then
 *  "Down!" —, Z "Wallet, now!". True if taken. */
export function crimeKey(c: Pick<CrimeHost, "room" | "send" | "cars">, e: KeyboardEvent): boolean {
  if ((e.code !== "KeyG" && e.code !== "KeyZ" && e.code !== "KeyB") || e.repeat) return false;
  const me = mine(c.room);
  // (plan 170 phase 5: B at the till I'm robbing — the drill on its safe; else B is whatever it was)
  if (e.code === "KeyB") {
    // (plan 170 phase 9: at the wheel of a hot car, its tracker still in it — pulled from under the seat)
    const tr = hud.get().crime?.track;
    if (tr && !tr.pulled && !tr.pulling && c.cars?.inCar()) {
      c.send("crime:track", {});
      return true;
    }
    if (hud.get().crime?.bag?.safe !== 1 || hud.get().crime?.drill || !me || me.busy) return false;
    c.send("crime:safe", {});
    return true;
  }
  if (!me || !me.gun || me.busy || me.downAt || c.cars?.inCar()) return false;
  if (String(me.jobs ?? "").includes("police")) return false;
  const vs = hud.get().crime?.victims ?? [];
  if (e.code === "KeyZ") {
    if (!vs.length) return false;
    c.send("crime:shout", { line: 2 });
    return true;
  }
  c.send("crime:shout", { line: vs.length && vs.every((v) => v.stance !== "freeze") ? 1 : 0 });
  return true;
}

// ── E's prompts: their cash, the fence ──
const TAKEN_MS = 25_000;
/** whose cash I asked for just now ("n:<npc id>", "p:<sid>") → when */
const taken = new Map<string, number>();
const lb = lawBits(0);

/** What E does for a criminal here (anyone: the server says whether it counts), if anything. */
export function crimePrompt(c: CrimeHost): Prompt | null {
  const room = c.room;
  const me = mine(room);
  if (!room || !me || me.downAt || c.cars?.inCar()) return null;
  const P = pt();
  // the fence, by the chop shop's door: what's hot, clean
  const hot = hud.get().crime?.hot ?? 0;
  // (plan 170 phase 11: the things too, a price each; his cut by how hot the cash still is; a day's limit)
  const things = hud.get().crime?.goods?.length ?? 0;
  if ((hot > 0 || things > 0) && c.level === 0 && Math.hypot(c.me.x - FENCE_AT.x, c.me.y - FENCE_AT.y) <= FENCE_REACH) {
    const f = hud.get().crime?.fence;
    const cut = Math.round((f?.cut || FENCE_CUT) * 100);
    const bits = [
      hot > 0 ? (P ? `lavar ${fmtMoney(hot)} (${cut}% dele)` : `clean ${fmtMoney(hot)} (his ${cut}%)`) : "",
      things > 0
        ? P
          ? `vender ${things} ${things > 1 ? "coisas" : "coisa"}`
          : `sell ${things} thing${things > 1 ? "s" : ""}`
        : "",
    ].filter(Boolean);
    return {
      objectId: "crime:fence",
      kind: "crime:fence",
      label:
        f && f.left <= 0
          ? P
            ? `${FENCE_AT.name}: por hoje chega`
            : `${FENCE_AT.name}: that's his day done`
          : `${FENCE_AT.name}: ${bits.join(P ? " e " : " and ")}`,
    };
  }
  const at = { x: c.me.x, y: c.me.y, level: c.level };
  const now = performance.now();
  // (plan 170 phase 4) someone down (a townsperson): their pockets gone through — kneeling by them, 3 s
  if (!me.busy && !hud.get().crime?.search && !String(me.jobs ?? "").includes("police")) {
    let near: { id: string; name: string } | null = null;
    let nd = TAKE_REACH;
    room.state.npcs?.forEach((n, id) => {
      if (n.act !== "down" || !id.startsWith("place:") || n.level !== at.level) return;
      if (now - (taken.get(`n:${id}`) ?? -1e9) < TAKEN_MS * 4) return;
      const d = Math.hypot(n.x - at.x, n.y - at.y);
      if (d <= nd) [near, nd] = [{ id, name: n.name }, d];
    });
    if (near) {
      const nm = (near as { id: string; name: string }).name.split(" ")[0];
      return {
        objectId: `crime:search|${(near as { id: string }).id}`,
        kind: "crime:search",
        label: P ? `Revistar · ${nm}` : `Search · ${nm}`,
      };
    }
  }
  // (plan 170 phase 8) my order's car, its alarm going: the snips under the bonnet (a Wheelman's)
  const ord = hud.get().crime?.order;
  const mineCar = ord ? hud.get().crimeBoard?.orders.find((o) => o.id === ord) : undefined;
  const rank = rankOf(hud.get().jobs.find((j) => j.job === "criminal")?.xp ?? 0);
  if (mineCar && rank >= WIRE.snipRank && !me.busy && !me.act && c.cars?.alarmGoing(mineCar.obj)) {
    if (Math.hypot(c.me.x - mineCar.x, c.me.y - mineCar.y) <= WIRE.snipReach)
      return {
        objectId: `crime:snip|${mineCar.obj}`,
        kind: "crime:snip",
        label: P ? "Cortar o alarme (alicate)" : "Cut the alarm (snips)",
      };
  }
  // (plan 170 phase 10) cold plates (the Boss's): on my order's car where it's parked, before the drive
  const cold = hud.get().crime?.cold ?? [];
  if (mineCar?.seen && rank >= PLATES.rank && !me.busy && !me.act && !cold.includes(mineCar.obj)) {
    const car = carOf(c, mineCar.obj);
    if (
      car &&
      !car.mine &&
      room.state.objects.has(mineCar.obj) &&
      Math.hypot(c.me.x - car.x, c.me.y - car.y) <= PLATES.reach - 0.5
    )
      return {
        objectId: `crime:plates|${mineCar.obj}`,
        kind: "crime:plates",
        label: P ? "Pôr placas frias" : "Fit cold plates",
      };
  }
  // someone held up, a gun on them
  if (!me.gun) return null;
  const npcs: { id: string; act: string; level: number; x: number; y: number; name: string }[] = [];
  room.state.npcs?.forEach((n, id) => {
    // (plan 170 phase 0: only those I hold — someone else's hold-up isn't mine to take from)
    if (HELD_ACTS.includes(n.act) && (hud.get().crime?.held?.includes(id) ?? true))
      npcs.push({ id, act: "hands", level: n.level, x: n.x, y: n.y, name: n.name });
  });
  const players: TakePlayer[] = [];
  room.state.players.forEach((p, sid) => {
    if (sid === room.sessionId || p.bot) return;
    lawBits(p.law ?? 0, lb);
    players.push({ sid, level: p.level ?? 0, x: p.x, y: p.y, name: p.name, held: lb.hands || !!p.downAt });
  });
  // (a townsperson's in `held` while they've something to hand over: no forgetting them a while, as a player is)
  const t = takeTarget(at, npcs, players, (k) => k.startsWith("p:") && now - (taken.get(k) ?? -1e9) < TAKEN_MS);
  // (plan 170 phase 13: a player's hand-over or search on its way — its card's up, no prompt)
  if (!t || hud.get().crime?.rob) return null;
  const name = t.name.split(" ")[0] || (P ? "eles" : "them");
  const downed = !!t.sid && !!room.state.players.get(t.sid)?.downAt;
  // (plan 170 phase 4: the rest given, their phone's left to ask for — no call from them then)
  const phone = !!t.npc && !!hud.get().crime?.victims?.find((v) => v.id === t.npc)?.taken;
  return {
    objectId: t.npc ? `crime:take|n|${t.npc}` : `crime:take|p|${t.sid}`,
    kind: "crime:take",
    label: phone
      ? P
        ? `Pegar o celular · ${name}`
        : `Take their phone · ${name}`
      : downed
        ? P
          ? `Revistar · ${name}`
          : `Search · ${name}`
        : P
          ? `Pegar tudo · ${name}`
          : `Take what they have · ${name}`,
  };
}

/** E on a crime prompt: true if it was one. */
export function crimeAct(c: CrimeHost, kind: string, id: string): boolean {
  if (!kind.startsWith("crime:")) return false;
  if (kind === "crime:fence") c.send("crime:fence", {});
  else if (kind === "crime:snip") c.send("crime:snip", { id: id.slice("crime:snip|".length) });
  else if (kind === "crime:plates") c.send("crime:plates", { id: id.slice("crime:plates|".length) });
  else if (kind === "crime:search") {
    const npc = id.slice("crime:search|".length);
    taken.set(`n:${npc}`, performance.now());
    c.send("crime:search", { npc });
  } else if (kind === "crime:take") {
    const [, who = "", key = ""] = id.split("|");
    taken.set(`${who}:${key}`, performance.now());
    c.send("crime:take", who === "n" ? { npc: key } : { sid: key });
  }
  return true;
}
