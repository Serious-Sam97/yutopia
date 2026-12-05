import { isLoadHeld, type ServerMessages } from "@yutopia/shared";
import { BAY, BAY_BUMP, BAY_GAP, inBayFrame } from "@yutopia/shared/docks";
import { fmtMoney } from "@yutopia/shared/jobs";
import {
  ARMS_STACK,
  atStop,
  BACK,
  BOOT_REACH,
  backOf,
  backPoint,
  CARGO,
  DOCK_REACH,
  DROP_REACH,
  KIND_NAME,
  PASS_REACH,
  payloadKg,
  type RunView,
  STOPPED,
  STRAP_REACH,
  type Stop,
  stopName,
  strapsOn,
  trolleyTakes,
} from "@yutopia/shared/transport";
import { lang } from "@/lib/i18n";
import type { WorldController } from "./controller";
import { jobSound } from "./jobs-sound";
import { hud, lampBig, lampFeed } from "./store";

// (plan 145) Transport on my side: the server's board and my run into the HUD (its leg the waypoint), the prompts by
// what I'm stood at (the pick-up, a vehicle's back, the stop), and the back-in — my vehicle's back stopped at the dock
// loads or unloads at once (F6a). The server decides everything; these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the prompts need of the controller (focus.ts's host has these) */
type Host = Pick<WorldController, "level" | "me" | "cars" | "send">;
const pt = () => lang() === "pt";
const name = (c: keyof typeof CARGO) => CARGO[c].name[pt() ? 1 : 0].toLowerCase();
/** (plan 151 phase 8) one of Transport's sounds — its module (and the mixer) only when one plays */
const sound = (k: import("./transport-sound").TransportSound, gain = 1) =>
  void import("./transport-sound").then((m) => m.transportSound(k, gain));
/** (plan 168 phase 17) a load set down, knocked: by what it's made of */
const thud = (cargo: string, gain = 1) =>
  void import("./transport-sound").then((m) => m.transportSound(m.thudOf(cargo), gain));
/** a sound at a place: quieter with distance, nothing past 40 m */
export const soundAt = (k: import("./transport-sound").TransportSound, x: number, z: number) => {
  const c = ctl;
  if (!c) return;
  const d = Math.hypot(c.me.x - x, c.me.y - z);
  if (d < 40) sound(k, 1 - d / 40);
};
/** the controller, for what the room's messages want of the world (transportTick keeps it) */
let ctl: WorldController | null = null;

let legKey = "";
let legName = "";
/** The server's messages: the board and my run; a load done. */
export function transportMessages(room: NonNullable<WorldController["room"]>) {
  room.onMessage("transport", (m: ServerMessages["transport"]) => {
    const was = hud.get().transport?.run;
    hud.set({ transport: m, transportAt: performance.now() });
    const r = m.run;
    // (plan 151: the meter's click as it turns over; a bus's doors and its kneel at a stop held)
    if (r && was && r.id === was.id) {
      if (r.kind === "taxi" && Math.floor(r.meter) > Math.floor(was.meter)) sound("meter", 0.8);
      // (plan 168 phase 17: the doors and the kneel are the driver's keys since phase 12 — heard as they go)
      if (r.kind === "bus") {
        if (r.hold > 0 && !(was.hold > 0)) sound("airbrake", 0.6);
        if ((r.doors ?? 0) !== (was.doors ?? 0)) sound("doors", 0.8);
        if (!!r.kneel !== !!was.kneel) sound("kneel", 0.7);
      }
      // (the kitchen's bell: my order's up)
      if (r.kind === "food" && !r.cook && (was.cook ?? 0) > 0) sound("pass", 0.8);
      // (the drop-and-hook's trailer let down in its bay: its legs wound)
      if (r.hook === "off" && was.hook === "on") sound("winch", 0.8);
    }
    const leg = r?.leg ?? null;
    const key = leg ? `${Math.round(leg.x)},${Math.round(leg.z)}|${leg.name}|${lang()}` : "";
    if (key === legKey) return;
    legKey = key;
    hud.set((s) => {
      const wp = s.lamp.waypoint;
      if (leg) {
        // (plan 151 phase 1: its name in my language, from the stop's tag)
        legName = stopName(leg, pt());
        // (plan 168 phase 13: a round's stops numbered — on the radar and the marker)
        const at = r && r.to.length > 1 ? r.to.findIndex((q) => q.x === leg.x && q.z === leg.z) : -1;
        if (r && at >= 0) legName = `${at + 1}/${r.to.length} · ${legName}`;
        return { lamp: { ...s.lamp, waypoint: { x: leg.x, y: leg.z, name: legName } } };
      }
      // (done: my run's marker off — one I set myself kept)
      return wp && wp.name === legName ? { lamp: { ...s.lamp, waypoint: null } } : {};
    });
  });
  // (plan 168 phase 12) the bus's bell: a rider for the stop ahead
  room.onMessage("transport:bell", () => {
    sound("busbell", 0.7);
    lampFeed(pt() ? "Campainha: parada solicitada." : "The bell: stop requested.", "info");
  });
  // (plan 159 F4b) one hand-over at a stop: its stamp, the register's sound, the stop ticked on the card
  room.onMessage("transport:handed", (m: ServerMessages["transport:handed"]) => {
    const at = performance.now();
    hud.set({ transportHanded: { ...m, at } });
    // (plan 168 phase 17: a door's bell for food, a knock for a parcel — then the register)
    const mine = hud.get().transport?.run?.kind;
    if (mine === "food") sound("bell", 0.7);
    else if (mine === "parcels") sound("knock", 0.7);
    setTimeout(() => jobSound("pay"), mine === "food" || mine === "parcels" ? 500 : 0);
    setTimeout(() => {
      if (hud.get().transportHanded?.at === at) hud.set({ transportHanded: null });
    }, 2600);
  });
  room.onMessage("transport:done", (m: ServerMessages["transport:done"]) => {
    const P = pt();
    const kind = KIND_NAME[m.kind][P ? 1 : 0];
    if (m.failed) {
      // (plan 168 F11a: what it failed for, and that kind held back a while)
      const why: Record<string, [string, string]> = {
        late: ["OUT OF TIME", "FORA DO PRAZO"],
        ruined: ["LOAD RUINED", "CARGA DESTRUÍDA"],
        lost: ["LOAD LOST", "CARGA PERDIDA"],
        stolen: ["LOAD STOLEN", "CARGA ROUBADA"],
        quit: ["LOAD GIVEN BACK", "CARGA DEVOLVIDA"],
        fare: ["FARE LOST", "CORRIDA PERDIDA"],
      };
      const head = why[m.why ?? "lost"] ?? why.lost;
      const min = m.held ? Math.ceil(m.held / 60_000) : 0;
      lampBig(head[P ? 1 : 0], min ? `${kind} · ${P ? `retido por ${min} min` : `held back ${min} min`}` : kind);
      return;
    }
    // (plan 151 phase 4: the errand card counts its lines up — LampErrand.tsx; the register's chime)
    hud.set({ transportDone: { ...m, at: performance.now() } });
    sound("chime");
    const shown = performance.now();
    setTimeout(() => {
      if (hud.get().transportDone?.at === shown) hud.set({ transportDone: null });
    }, 8000);
    lampFeed(`${kind} · +${fmtMoney(m.pay + (m.tip ?? 0))}`, "info");
  });
  // (plan 151 F1a) every vehicle's load aboard, sent on change: drawn still in theirs (tp/transport3d.ts)
  room.onMessage("transport:seen", (m: ServerMessages["transport:seen"]) => {
    hud.set({ transportSeen: m.cars ?? {}, transportBacks: m.backs ?? {} });
    void import("./tp/transport3d").then((t) => ctl && t.transport3d(ctl));
  });
  // (plan 151 phase 5) a load in or out of a vehicle's back: its boot or roll-up opens a moment, heard
  room.onMessage("transport:lid", (m: ServerMessages["transport:lid"]) => {
    const c = ctl;
    if (!c?.cars) return;
    c.cars.lidPulse(m.car);
    const at = c.cars.vehicleAt(m.car);
    if (!at) return;
    soundAt(
      at.kind === "boxtruck" || at.kind === "lorry" ? "rollup" : at.kind === "van" ? "vandoor" : "thud",
      at.x,
      at.z,
    );
  });
}

const near = (c: Host, s: { x: number; z: number }, r: number) =>
  c.level === 0 && Math.hypot(c.me.x - s.x, c.me.y - s.z) <= r;
/** the stop I'm at with a load in hand (a player's: where they are now — my leg) */
function stopHere(c: Host, r: RunView): Stop | null {
  const reach = r.kind === "cargo" ? DOCK_REACH : DROP_REACH;
  if (r.leg?.uid && near(c, r.leg, reach)) return r.leg;
  // (plan 159 F3a: at its door itself too — not only the point a step out from it)
  // (the nearest I'm at: terraced doors side by side — the one I stand at, as the server picks)
  const d = (s: Stop) => Math.hypot(s.x - c.me.x, s.z - c.me.y);
  return (
    r.to
      .filter((s) => !s.done && !s.uid && c.level === 0 && atStop(s, c.me.x, c.me.y, reach, r.kind !== "cargo"))
      .sort((a, b) => d(a) - d(b))[0] ?? null
  );
}

/** (plan 159 F3a) A load in my hands (a parcel, a crate, a trolley's stack, a log): nothing else is offered to take
 *  — a feed crate, a drop on the snow, a toy, an umbrella, a board off a rack. */
export const handsFull = (): boolean => isLoadHeld(hud.get().held?.kind);

/** What E does here for my run, if anything: pick up, into a vehicle's back, out of it, hand over. */
export function transportPrompt(c: Host): Prompt | null {
  const r = hud.get().transport?.run;
  if (!r || !r.cargo || c.level !== 0 || c.cars?.inCar()) return null;
  const P = pt();
  if (r.hand > 0) {
    const at = stopHere(c, r);
    if (at)
      return {
        objectId: `load:drop|${at.name}`,
        kind: "load:drop",
        label:
          r.kind === "cargo"
            ? P
              ? `Descarregar · ${stopName(at, true)}`
              : `Unload · ${stopName(at)}`
            : P
              ? `Entregar · ${stopName(at, true)}`
              : `Hand over · ${stopName(at)}`,
      };
    const car = c.cars?.loadBackNear(BOOT_REACH);
    if (car && backShut(car)) return openPrompt(car, P);
    if (car)
      return {
        objectId: `load:in|${car.id}`,
        kind: "load:in",
        label: P ? `Pôr no porta-malas · ${name(r.cargo)}` : `Put in the back · ${name(r.cargo)}`,
      };
    // (plan 168 phase 4, F8a) parcels stack to three in the arms
    if (
      r.cargo === "parcel" &&
      !r.trolley &&
      r.hand < ARMS_STACK &&
      r.left > 0 &&
      near(c, r.from, r.from.inside ? PASS_REACH : DROP_REACH + 1.5)
    )
      return {
        objectId: `load:pick|${r.id}`,
        kind: "load:pick",
        label: P
          ? `Mais uma na pilha · ${r.hand + 1} de ${ARMS_STACK}`
          : `One more on the stack · ${r.hand + 1} of ${ARMS_STACK}`,
      };
    return null;
  }
  // (plan 168 phase 9, F12a) orders in the thermal backpack: one out of it at its door
  if ((r.pack ?? 0) > 0) {
    const at = stopHere(c, r);
    if (at)
      return {
        objectId: `load:drop|${at.name}`,
        kind: "load:drop",
        label: P ? `Entregar da mochila · ${stopName(at, true)}` : `Hand over from the backpack · ${stopName(at)}`,
      };
  }
  const car = c.cars?.loadBackNear(BOOT_REACH);
  const aboard = (id: string) => r.aboard.find((a) => a.car === id)?.n ?? 0;
  if (car && aboard(car.id) > 0) {
    // (plan 168 phase 5, F3a) through its open back only; open, G shuts it
    if (backShut(car)) {
      // (a pickup's, shut and not strapped yet: the strap from here too)
      if (strapsOn(car.kind) && !(backBits(car.id) & BACK.strapped)) return strapPrompt(car.id, P);
      return openPrompt(car, P);
    }
    const mine = aboard(car.id);
    const cart = mine > 1 && trolleyTakes(r.cargo) > 1;
    return {
      objectId: `load:out|${car.id}`,
      kind: "load:out",
      label:
        (P ? `Tirar · ${name(r.cargo)}` : `Take out · ${name(r.cargo)}`) +
        (cart ? (P ? " — segure: no carrinho" : " — hold: on the trolley") : "") +
        (backOf(car.kind) ? (P ? " · G: fechar" : " · G: shut it") : ""),
    };
  }
  // (an open back with nothing of mine to take: shut it)
  if (
    car &&
    backOf(car.kind) &&
    !backShut(car) &&
    !(r.left > 0 && near(c, r.from, r.from.inside ? PASS_REACH : DROP_REACH + 1.5))
  )
    return {
      objectId: `load:back|${car.id}|shut`,
      kind: "load:back",
      label: P ? "Fechar a traseira" : "Shut the back",
    };
  // (a pickup's load, its tailgate up: strapped down from beside it)
  for (const a of r.aboard) {
    if (a.n <= 0) continue;
    const at = c.cars?.vehicleAt(a.car);
    if (!at || !strapsOn(at.kind) || backBits(a.car) & (BACK.open | BACK.strapped)) continue;
    if (Math.hypot(c.me.x - at.x, c.me.y - at.z) <= STRAP_REACH - 0.4) return strapPrompt(a.car, P);
  }
  if (r.left > 0 && near(c, r.from, r.from.inside ? PASS_REACH : DROP_REACH + 1.5)) {
    // (plan 168 phase 4, F8a) E: one in the hands; held, with two or more small ones left: the trolley's stack
    const packed = r.kind === "food" && !!r.packOn;
    const many = !packed && r.left > 1 && trolleyTakes(r.cargo) > 1 ? Math.min(r.left, trolleyTakes(r.cargo)) : 1;
    return {
      objectId: `load:pick|${r.id}`,
      kind: "load:pick",
      label:
        // (plan 168 phase 8: still cooking, or the clerk's on his way with the next)
        (r.cook
          ? P
            ? `No fogo · ${Math.ceil(r.cook / 1000)} s`
            : `Still cooking · ${Math.ceil(r.cook / 1000)} s`
          : r.ready === 0
            ? P
              ? "O atendente está trazendo a próxima"
              : "The clerk's fetching the next one"
            : packed
              ? P
                ? `Pôr na mochila térmica · ${r.left} ${r.left > 1 ? "pedidos" : "pedido"}`
                : `Into the thermal backpack · ${r.left} ${r.left > 1 ? "orders" : "order"}`
              : P
                ? `Pegar · ${name(r.cargo)}`
                : `Pick up · ${name(r.cargo)}`) +
        (many > 1 ? (P ? ` — segure: o carrinho (${many})` : ` — hold: the trolley (${many})`) : ""),
    };
  }
  return null;
}

const backBits = (id: string) => hud.get().transportBacks[id] ?? 0;
/** (plan 168 phase 5) a vehicle with a back to open (doors, a tailgate), shut now */
const backShut = (car: { id: string; kind: string }) => !!backOf(car.kind) && !(backBits(car.id) & BACK.open);
const openPrompt = (car: { id: string; kind: string }, P: boolean): Prompt => ({
  objectId: `load:back|${car.id}|open`,
  kind: "load:back",
  label:
    backOf(car.kind) === "tailgate"
      ? P
        ? "Baixar a tampa"
        : "Let the tailgate down"
      : P
        ? "Abrir as portas"
        : "Open the doors",
});
const strapPrompt = (id: string, P: boolean): Prompt => ({
  objectId: `load:back|${id}|strap`,
  kind: "load:back",
  label: P ? "Amarrar a carga" : "Strap the load down",
});
/** (plan 168 phase 5) G with empty hands at an open back: shut. True: it was. */
export function transportBackKey(c: Host): boolean {
  if (c.level !== 0 || c.cars?.inCar() || !hud.get().transport?.run) return false;
  const car = c.cars?.loadBackNear(BOOT_REACH);
  if (!car || !backOf(car.kind) || backShut(car)) return false;
  c.send("transport:back", { car: car.id, act: "shut" });
  return true;
}

/** E on a Transport prompt: true if it was one. */
export function transportAct(c: Host, kind: string, id: string): boolean {
  const r = hud.get().transport?.run;
  if (!kind.startsWith("load:") || !r) return false;
  const car = id.split("|")[1] ?? "";
  // (plan 168 phase 4, F8a: E takes one in the hands — the trolley's E held: transportHold)
  if (kind === "load:pick") c.send("transport:pick", {});
  else if (kind === "load:in") c.send("transport:load", { car });
  else if (kind === "load:out") c.send("transport:unload", { car });
  else if (kind === "load:drop") c.send("transport:drop", {});
  else if (kind === "load:back") {
    const act = id.split("|")[2];
    if (act === "open" || act === "shut" || act === "strap") c.send("transport:back", { car, act });
    if (act === "strap") sound("strap", 0.8);
  }
  return true;
}

/** Put down (the held thing's key): a load set down where I stand. */
export function transportPutDown(c: WorldController, drop = false): boolean {
  if (!isLoadHeld(hud.get().held?.kind)) return false;
  c.send("transport:put", drop ? { drop: true } : {});
  return true;
}
/** (plan 168 phase 4, F8a) E held on a pick-up or a take-out: with the trolley (small things, more than one). */
export function transportHold(c: Host, kind: string, id: string): boolean {
  const r = hud.get().transport?.run;
  if (!r?.cargo || (kind !== "load:pick" && kind !== "load:out")) return false;
  if (r.hand > 0 || trolleyTakes(r.cargo) <= 1) return transportAct(c, kind, id);
  if (kind === "load:pick") c.send("transport:pick", { trolley: true });
  else c.send("transport:unload", { car: id.split("|")[1] ?? "", trolley: true });
  return true;
}

// ── (F2a) the load's boxes on Jolt in the back of what I drive (transport-bed.ts, loaded when there's one) ──
let bed: import("./transport-bed").CargoBed | null = null;
let raf = 0;
let lastT = 0;
function bedFrame(c: WorldController) {
  raf = 0;
  const car = c.cars?.myCarBody();
  if (!bed || !car || car.vid !== bed.vid) return;
  const now = performance.now();
  const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
  lastT = now;
  const at = bedAt(car);
  if (at) bed.frame(dt, at.q, car.v, at.root);
  raf = requestAnimationFrame(() => bedFrame(c));
}
/** where the boxes ride (transport-bed.ts bedOn — three stays off the page: it came in with plan 145 here) */
let bedOn: typeof import("./transport-bed").bedOn | null = null;
const bedAt = (car: Parameters<typeof import("./transport-bed").bedOn>[0]) => bedOn?.(car) ?? null;
function bedOff() {
  bed?.dispose();
  bed = null;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  lastT = 0;
}
function bedSync(c: WorldController) {
  const r = hud.get().transport?.run;
  const car = c.cars?.myCarBody();
  const key = car ? car.obj || car.vid : "";
  // (plan 148: or the logs aboard — no run of mine, a builder's load: on Jolt too, nothing spilled told)
  const logs = !r?.cargo && car ? (hud.get().builderAboard[key] ?? 0) : 0;
  const want = r?.cargo ?? (logs > 0 ? ("log" as const) : null);
  const n = r?.cargo && car ? (r.aboard.find((a) => a.car === key)?.n ?? 0) : logs;
  // (plan 151 F6a: what's aboard weighs on the car on Jolt — its mass, nothing else)
  c.cars?.setPayload(want && car ? payloadKg(want, n) : 0);
  if (!want || !car || n <= 0) {
    if (bed) bedOff();
    return;
  }
  if (!bed || bed.key !== key || bed.vid !== car.vid || bed.cargo !== want) {
    bedOff();
    const cargo = want;
    const told = cargo !== "log";
    void import("./transport-bed").then(({ CargoBed, bedOn: on }) => {
      bedOn = on;
      if (bed) return;
      // (every model's origin is on the ground — a car's under its centre of gravity, the trailer's under its kingpin)
      const b = new CargoBed(
        car.vid,
        key,
        car.kind,
        cargo,
        0,
        {
          spill: (k, x, y) => told && c.send("transport:spill", { car: key, n: k, x, y }),
          knock: (j, tip) => {
            if (!told) return;
            c.send("transport:knock", tip ? { car: key, j, tip: true } : { car: key, j });
            // (plan 168 phase 6: heard — a thud by how hard)
            if (j > 0.15 || tip) thud(cargo, Math.min(1, 0.35 + j * 0.65));
          },
        },
        car.bed,
      );
      bed = b;
      void b
        .start(() => import("@yutopia/shared/physics"))
        .then(() => {
          if (bed !== b) return;
          const at = bedAt(car);
          b.setBack(hud.get().transportBacks[key] ?? 0);
          if (at) b.setCount(n, at.root);
          if (!raf) raf = requestAnimationFrame(() => bedFrame(c));
        });
    });
    return;
  }
  const at = bedAt(car);
  // (plan 168 phase 5: its back as it stands — open, its tail's wall is gone)
  bed.setBack(hud.get().transportBacks[key] ?? 0);
  if (at) bed.setCount(n, at.root);
  // (plan 168 phase 6: the dented and the ruined among them — the ruined first)
  const ruin = Math.min(n, r?.ruined ?? 0);
  bed.setStates(Math.min(n - ruin, r?.dented ?? 0), ruin);
  if (!raf) raf = requestAnimationFrame(() => bedFrame(c));
}

// ── (F6a) the back-in: stopped with my vehicle's back at the dock — loaded, or unloaded, at once ──
let stillSince = 0;
let tried = "";
/** driving with the board's view in: the back-in's guide may be asked for */
function dockNear(c: WorldController): boolean {
  return !!c.cars?.driving() && hud.get().transport !== null;
}
let heldWas = "";
let beepAt = 0;
const meWas = { x: 0, y: 0 };
/** (plan 168 phase 4) a kerb's step (m), the pace over it that tips a trolley (m/s): slower, it's eased over */
const KERB_STEP = 0.07;
const KERB_PACE = 0.9;
let yWas = 0;
let tickAt = 0;
let tippedAt = 0;
export function transportTick(c: WorldController) {
  ctl = c;
  bedSync(c);
  // (plan 151 phase 8: a load lifted, set down — heard; the trolley rattling while it's pushed)
  const held = hud.get().held?.kind ?? "";
  const isLoad = (k: string) => k.startsWith("load_") || k === "trolley";
  if (held !== heldWas) {
    if (isLoad(held)) sound("lift", 0.9);
    else if (isLoad(heldWas)) thud(heldWas, 0.7);
    heldWas = held;
  }
  const moved = Math.hypot(c.me.x - meWas.x, c.me.y - meWas.y);
  meWas.x = c.me.x;
  meWas.y = c.me.y;
  if (held === "trolley" && moved > 0.3 && moved < 5) sound("rattle", 0.5);
  // (plan 168 phase 4, F8a) the trolley taken over a kerb at a walk's full pace: tipped, its stack on the ground — a
  // step up or down of a kerb's height over a pace, not a slope's
  const y = c.walker?.where().z ?? 0;
  const dt = Math.max(1e-3, (performance.now() - tickAt) / 1000);
  tickAt = performance.now();
  const step = Math.abs(y - yWas);
  yWas = y;
  if (held === "trolley" && moved > 0.01 && moved < 1 && step > KERB_STEP && step < 0.45 && step / moved > 0.6) {
    if (moved / dt > KERB_PACE && performance.now() - tippedAt > 3000) {
      tippedAt = performance.now();
      c.send("transport:tip", {});
    }
  }
  // (plan 151: the loads aboard, the markers, the depot's dressing — their own chunk, once there's any of it)
  const seen = Object.keys(hud.get().transportSeen).length > 0;
  const depotNear = c.level === 0 && Math.hypot(c.me.x - 307, c.me.y + 430) < 260;
  if (seen || hud.get().transport?.run || depotNear || dockNear(c))
    void import("./tp/transport3d").then((t) => t.transport3d(c));
  const r = hud.get().transport?.run;
  const vid = c.cars?.myCarId();
  const v = vid ? c.room?.state.vehicles?.get(vid) : undefined;
  if (!r || r.kind !== "cargo" || !v || !c.cars?.driving()) {
    stillSince = 0;
    tried = "";
    return;
  }
  // (plan 151 phase 5: the back-in's beeper while backing near the dock)
  if ((Number(v.v) || 0) < -0.3 && performance.now() - beepAt > 800) {
    const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
    const d = Math.min(
      r.left > 0 ? Math.hypot(back.x - r.from.x, back.z - r.from.z) : 99,
      r.to[0] ? Math.hypot(back.x - r.to[0].x, back.z - r.to[0].z) : 99,
    );
    if (d < 16) {
      beepAt = performance.now();
      sound("beep", 0.6);
    }
  }
  if (Math.abs(Number(v.v) || 0) > STOPPED * 0.6) {
    stillSince = 0;
    tried = "";
    return;
  }
  const now = performance.now();
  stillSince ||= now;
  if (now - stillSince < 1200) return;
  const back = backPoint(String(v.kind), v.x, v.z, v.a, Number(v.trailer) || 0);
  // (plan 168 F2a: at a dock with a bay, asked for once its tail's in the bay's ground — the server says whether it's
  // in line, and what's wrong if not; no bay: within reach as before)
  const at = (s: Stop) => {
    if (!s.bay) return Math.hypot(back.x - s.x, back.z - s.z) <= DOCK_REACH;
    const f = inBayFrame(s.bay, back.x, back.z);
    return f.along < BAY_BUMP + BAY_GAP + 2.5 && f.along > -1 && Math.abs(f.across) < BAY.w * 0.75;
  };
  const key = (w: string) => `${w}|${r.id}|${r.left}|${r.aboard.length}`;
  if (r.left > 0 && at(r.from) && tried !== key("in")) {
    tried = key("in");
    c.send("transport:load", { car: vid as string });
    lampFeed(pt() ? "Carregando na doca…" : "Loading at the dock…", "info");
  } else if (r.to[0] && at(r.to[0]) && r.aboard.some((a) => a.n > 0) && tried !== key("out")) {
    tried = key("out");
    const car = String(v.obj || vid);
    c.send("transport:unload", { car });
    // (plan 168 phase 10: a drop-and-hook's isn't unloaded — the server says to drop it)
    if (!r.hook) lampFeed(pt() ? "Descarregando na doca…" : "Unloading at the dock…", "info");
  }
}
