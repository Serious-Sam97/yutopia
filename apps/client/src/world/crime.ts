import type { ServerMessages } from "@yutopia/shared";
import type { CrimeSelf } from "@yutopia/shared/crime";
import { fmtMoney } from "@yutopia/shared/jobs";
import { lang } from "@/lib/i18n";
import type { WorldController } from "./controller";
import { wiredNow, wireSeen } from "./crime-keys";
import { CHOP_YARD, FENCE_AT, FENCE_CUT, FENCE_REACH, orderName, type TakePlayer, takeTarget } from "./crime-math";
import { lawBits } from "./law-math";
import { hud, lampFeed } from "./store";

// (plan 147) The criminal's work on my side: the server's word into the HUD (hot cash, my order, the bag, the cars I
// picked; the burner's list; someone with a gun on me), the lockpick's game opened on a car of the contact's list
// (crime:locked), the waypoint for my order (to the car, then — at its wheel — to the chop shop), and E's prompts:
// someone held up near (their cash), the fence with hot cash on me. The server decides everything
// (world-server features/crime.ts); these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the criminal's prompts and clocks need of the controller */
export type CrimeHost = Pick<WorldController, "room" | "me" | "level" | "cars" | "send">;
type Room = NonNullable<WorldController["room"]>;

const pt = () => lang() === "pt";
const mine = (room: Room | null | undefined) => (room ? room.state.players.get(room.sessionId) : undefined);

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
    const was = hud.get().crimeAimed;
    hud.set({ crimeAimed: { ...m, until: Date.now() + 4800 } });
    if (!was || was.sid !== m.sid) heartbeat();
  });
  // (a car on the contact's list: its door locked to me — the lockpick's game, its id; desktop only, F6a)
  room.onMessage("crime:locked", (m: ServerMessages["crime:locked"]) => {
    if (hud.get().panel.kind && hud.get().panel.kind !== "lockpick") return;
    hud.set({ panel: { kind: "lockpick", objectId: m.id } });
  });
}

/** What changed of mine, in the feed (the server's own toasts say the sums) */
function news(was: CrimeSelf | null, now: CrimeSelf) {
  const P = pt();
  if (!was?.bag && now.bag)
    lampFeed(P ? "O caixa está enchendo a sacola — fique perto." : "The clerk's filling the bag — stay close.", "warn");
  if (was && now.picked.length > was.picked.length)
    lampFeed(
      P ? "Aberto. Segure F ao volante para a ligação direta." : "It's open. Hold F at the wheel to hotwire it.",
      "gold",
    );
}

/** someone with a gun on me: a low thump in the ear */
function heartbeat() {
  void import("./audio").then(({ mixer }) => mixer.blip("knock"));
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
        { x: Math.round((car?.x ?? o.x) / 5) * 5, y: Math.round((car?.y ?? o.y) / 5) * 5, name: orderName(o, P) };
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
  room.state.vehicles.forEach((v) => {
    if (!at && String(v.obj ?? "") === obj)
      at = { x: v.x, y: v.z, mine: String(v.seats ?? "").split("|")[0] === room.sessionId };
  });
  if (at) return at;
  const o = room.state.objects.get(obj);
  return o ? { x: o.x, y: o.y, mine: false } : null;
}

/** A few times a second: the aimed card's time, the hotwire's ring let go, the order's waypoint at the wheel. */
export function crimeTick(c: CrimeHost) {
  host = c;
  const h = hud.get();
  if (h.crimeAimed && Date.now() > h.crimeAimed.until) hud.set({ crimeAimed: null });
  if (h.crimeWire !== null && performance.now() - wireSeen.at > 300) hud.set({ crimeWire: null });
  if (h.crime?.order) orderWay(c);
  // (those I took from just now, forgotten after a while)
  const now = performance.now();
  for (const [k, at] of taken) if (now - at > TAKEN_MS) taken.delete(k);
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
  if (hot > 0 && c.level === 0 && Math.hypot(c.me.x - FENCE_AT.x, c.me.y - FENCE_AT.y) <= FENCE_REACH) {
    const cut = Math.round(FENCE_CUT * 100);
    return {
      objectId: "crime:fence",
      kind: "crime:fence",
      label: P
        ? `Lavar ${fmtMoney(hot)} (${FENCE_AT.name} fica com ${cut}%)`
        : `Clean ${fmtMoney(hot)} (${FENCE_AT.name} keeps ${cut}%)`,
    };
  }
  // someone held up, a gun on them
  if (!me.gun) return null;
  const at = { x: c.me.x, y: c.me.y, level: c.level };
  const npcs: { id: string; act: string; level: number; x: number; y: number; name: string }[] = [];
  room.state.npcs.forEach((n, id) => {
    if (n.act === "hands") npcs.push({ id, act: n.act, level: n.level, x: n.x, y: n.y, name: n.name });
  });
  const players: TakePlayer[] = [];
  room.state.players.forEach((p, sid) => {
    if (sid === room.sessionId || p.bot) return;
    lawBits(p.law ?? 0, lb);
    players.push({ sid, level: p.level ?? 0, x: p.x, y: p.y, name: p.name, held: lb.hands || !!p.downAt });
  });
  const now = performance.now();
  const t = takeTarget(at, npcs, players, (k) => now - (taken.get(k) ?? -1e9) < TAKEN_MS);
  if (!t) return null;
  const name = t.name.split(" ")[0] || (P ? "eles" : "them");
  return {
    objectId: t.npc ? `crime:take|n|${t.npc}` : `crime:take|p|${t.sid}`,
    kind: "crime:take",
    label: P ? `Pegar o dinheiro · ${name}` : `Take their cash · ${name}`,
  };
}

/** E on a crime prompt: true if it was one. */
export function crimeAct(c: CrimeHost, kind: string, id: string): boolean {
  if (!kind.startsWith("crime:")) return false;
  if (kind === "crime:fence") c.send("crime:fence", {});
  else if (kind === "crime:take") {
    const [, who = "", key = ""] = id.split("|");
    taken.set(`${who}:${key}`, performance.now());
    c.send("crime:take", who === "n" ? { npc: key } : { sid: key });
  }
  return true;
}
