import { isLoadHeld, type ServerMessages } from "@yutopia/shared";
import { fmtMoney } from "@yutopia/shared/jobs";
import {
  BOOT_REACH,
  backPoint,
  CARGO,
  DOCK_REACH,
  DROP_REACH,
  KIND_NAME,
  type RunView,
  STOPPED,
  type Stop,
  trolleyTakes,
} from "@yutopia/shared/transport";
import { Quaternion, Vector3 } from "three";
import { lang } from "@/lib/i18n";
import type { WorldController } from "./controller";
import { hud, lampBig, lampFeed } from "./store";

// (plan 145) Transport on my side: the server's board and my run into the HUD (its leg the waypoint), the prompts by
// what I'm stood at (the pick-up, a vehicle's back, the stop), and the back-in — my vehicle's back stopped at the dock
// loads or unloads at once (F6a). The server decides everything; these only ask.

type Prompt = { objectId: string; kind: string; label: string };
/** what the prompts need of the controller (focus.ts's host has these) */
type Host = Pick<WorldController, "level" | "me" | "cars" | "send">;
const pt = () => lang() === "pt";
const name = (c: keyof typeof CARGO) => CARGO[c].name[pt() ? 1 : 0].toLowerCase();

let legKey = "";
let legName = "";
/** The server's messages: the board and my run; a load done. */
export function transportMessages(room: NonNullable<WorldController["room"]>) {
  room.onMessage("transport", (m: ServerMessages["transport"]) => {
    hud.set({ transport: m, transportAt: performance.now() });
    const leg = m.run?.leg ?? null;
    const key = leg ? `${Math.round(leg.x)},${Math.round(leg.z)}|${leg.name}` : "";
    if (key === legKey) return;
    legKey = key;
    hud.set((s) => {
      const wp = s.lamp.waypoint;
      if (leg) {
        legName = leg.name;
        return { lamp: { ...s.lamp, waypoint: { x: leg.x, y: leg.z, name: leg.name } } };
      }
      // (done: my run's marker off — one I set myself kept)
      return wp && wp.name === legName ? { lamp: { ...s.lamp, waypoint: null } } : {};
    });
  });
  room.onMessage("transport:done", (m: ServerMessages["transport:done"]) => {
    const P = pt();
    const kind = KIND_NAME[m.kind][P ? 1 : 0];
    if (m.failed) {
      lampBig(P ? "CARGA PERDIDA" : "LOAD LOST", kind);
      return;
    }
    const parts = [`+${fmtMoney(m.pay)}`];
    if (m.tip) parts.push(`${P ? "gorjeta" : "tip"} ${fmtMoney(m.tip)}`);
    if (m.late) parts.push(`${P ? "atraso" : "late"} −${fmtMoney(m.late)}`);
    if (m.damage) parts.push(`${P ? "avarias" : "damage"} −${fmtMoney(m.damage)}`);
    lampBig(
      m.given < m.n ? (P ? "ENTREGA PARCIAL" : "PART DELIVERED") : P ? "ENTREGUE" : "DELIVERED",
      `${kind} · ${parts.join(" · ")}`,
    );
  });
}

const near = (c: Host, s: { x: number; z: number }, r: number) =>
  c.level === 0 && Math.hypot(c.me.x - s.x, c.me.y - s.z) <= r;
/** the stop I'm at with a load in hand (a player's: where they are now — my leg) */
function stopHere(c: Host, r: RunView): Stop | null {
  const reach = r.kind === "cargo" ? DOCK_REACH : DROP_REACH;
  if (r.leg?.uid && near(c, r.leg, reach)) return r.leg;
  return r.to.find((s) => !s.done && !s.uid && near(c, s, reach)) ?? null;
}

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
              ? `Descarregar · ${at.name}`
              : `Unload · ${at.name}`
            : P
              ? `Entregar · ${at.name}`
              : `Hand over · ${at.name}`,
      };
    const car = c.cars?.loadBackNear(BOOT_REACH);
    if (car)
      return {
        objectId: `load:in|${car.id}`,
        kind: "load:in",
        label: P ? `Pôr no porta-malas · ${name(r.cargo)}` : `Put in the back · ${name(r.cargo)}`,
      };
    return null;
  }
  const car = c.cars?.loadBackNear(BOOT_REACH);
  if (car && r.aboard.some((a) => a.car === car.id && a.n > 0))
    return {
      objectId: `load:out|${car.id}`,
      kind: "load:out",
      label: P ? `Tirar · ${name(r.cargo)}` : `Take out · ${name(r.cargo)}`,
    };
  if (r.left > 0 && near(c, r.from, DROP_REACH + 1.5)) {
    // (F7a) two or more small ones left: the trolley's stack; else one in both hands
    const many = r.left > 1 && trolleyTakes(r.cargo) > 1 ? Math.min(r.left, trolleyTakes(r.cargo)) : 1;
    return {
      objectId: `load:pick|${r.id}`,
      kind: "load:pick",
      label:
        many > 1
          ? P
            ? `Carregar o carrinho · ${many} × ${name(r.cargo)}`
            : `Load the trolley · ${many} × ${name(r.cargo)}`
          : P
            ? `Pegar · ${name(r.cargo)}`
            : `Pick up · ${name(r.cargo)}`,
    };
  }
  return null;
}

/** E on a Transport prompt: true if it was one. */
export function transportAct(c: Host, kind: string, id: string): boolean {
  const r = hud.get().transport?.run;
  if (!kind.startsWith("load:") || !r) return false;
  const car = id.split("|")[1] ?? "";
  if (kind === "load:pick")
    c.send("transport:pick", { trolley: r.cargo ? r.left > 1 && trolleyTakes(r.cargo) > 1 : false });
  else if (kind === "load:in") c.send("transport:load", { car });
  else if (kind === "load:out") c.send("transport:unload", { car, trolley: false });
  else if (kind === "load:drop") c.send("transport:drop", {});
  return true;
}

/** Put down (the held thing's key): a load set down where I stand. */
export function transportPutDown(c: WorldController): boolean {
  if (!isLoadHeld(hud.get().held?.kind)) return false;
  c.send("transport:put", {});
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
type MyCar = NonNullable<ReturnType<NonNullable<WorldController["cars"]>["myCarBody"]>>;
const trQ = new Quaternion();
const turn = new Quaternion();
const UP = new Vector3(0, 1, 0);
/** where the boxes ride: the vehicle's model and body — a lorry's trailer's (turned `rel` off the tractor), once drawn */
function bedAt(car: MyCar): { root: import("three").Object3D; q: Quaternion } | null {
  if (car.kind !== "lorry") return { root: car.root, q: car.q };
  if (!car.trailer) return null;
  return { root: car.trailer.root, q: trQ.copy(car.q).multiply(turn.setFromAxisAngle(UP, -car.trailer.rel)) };
}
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
  const n = r?.cargo && car ? (r.aboard.find((a) => a.car === key)?.n ?? 0) : 0;
  if (!r?.cargo || !car || n <= 0) {
    if (bed) bedOff();
    return;
  }
  if (!bed || bed.key !== key || bed.vid !== car.vid) {
    bedOff();
    const cargo = r.cargo;
    void import("./transport-bed").then(({ CargoBed }) => {
      if (bed) return;
      // (every model's origin is on the ground — a car's under its centre of gravity, the trailer's under its kingpin)
      const b = new CargoBed(car.vid, key, car.kind, cargo, 0, {
        spill: (k, x, y) => c.send("transport:spill", { car: key, n: k, x, y }),
        knock: (j) => c.send("transport:knock", { car: key, j }),
      });
      bed = b;
      void b
        .start(() => import("@yutopia/shared/physics"))
        .then(() => {
          if (bed !== b) return;
          const at = bedAt(car);
          if (at) b.setCount(n, at.root);
          if (!raf) raf = requestAnimationFrame(() => bedFrame(c));
        });
    });
    return;
  }
  const at = bedAt(car);
  if (at) bed.setCount(n, at.root);
  if (!raf) raf = requestAnimationFrame(() => bedFrame(c));
}

// ── (F6a) the back-in: stopped with my vehicle's back at the dock — loaded, or unloaded, at once ──
let stillSince = 0;
let tried = "";
export function transportTick(c: WorldController) {
  bedSync(c);
  const r = hud.get().transport?.run;
  const vid = c.cars?.myCarId();
  const v = vid ? c.room?.state.vehicles.get(vid) : undefined;
  if (!r || r.kind !== "cargo" || !v || !c.cars?.driving()) {
    stillSince = 0;
    tried = "";
    return;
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
  const at = (s: { x: number; z: number }) => Math.hypot(back.x - s.x, back.z - s.z) <= DOCK_REACH;
  const key = (w: string) => `${w}|${r.id}|${r.left}|${r.aboard.length}`;
  if (r.left > 0 && at(r.from) && tried !== key("in")) {
    tried = key("in");
    c.send("transport:load", { car: vid as string });
    lampFeed(pt() ? "Carregando na doca…" : "Loading at the dock…", "info");
  } else if (r.to[0] && at(r.to[0]) && r.aboard.some((a) => a.n > 0) && tried !== key("out")) {
    tried = key("out");
    const car = String(v.obj || vid);
    c.send("transport:unload", { car });
    lampFeed(pt() ? "Descarregando na doca…" : "Unloading at the dock…", "info");
  }
}
