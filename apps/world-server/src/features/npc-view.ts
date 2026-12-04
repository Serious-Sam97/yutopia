import { StateView } from "@colyseus/schema";
import type { Npc, Player, Vehicle } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Who's sent to whom (docs/plan/161-the-frame-budget.md phase 2, F6): the NPCs and the vehicles are `@view()` — each
// client is sent those near it, as the animals and the dark's are. The client draws a person to ~230 m (tier E past
// it: a position, no model) and a car further; what's past that was decoded and patched every tick for nothing.
// Always sent: Vortex (the studio's, the fight's, the games' chairs) and the fence (the crime's counter, read by id);
// a car I'm in, and whoever's in a car that's sent. An admin in God mode, flying the map, is sent everyone.
// (The client: a `@view()` map isn't there till something in it is sent — every read of them is `?.`.)

const NPC_R = 300; // m: sent within this…
const NPC_KEEP = 340; // …and kept till past this (no add/remove over and over at the edge)
const CAR_R = 450;
const CAR_KEEP = 500;
const ALWAYS = new Set(["vortex", "crook:fence"]);
const EVERY_MS = 250;
// (godmode.ts GOD_BUSY — not imported: that would install God mode here, ahead of its turn in all.ts)
const GOD_BUSY = "god";

type Map_<T> = {
  get(k: string): T | undefined;
  delete(k: string): unknown;
  set(k: string, v: T): unknown;
  clear(): unknown;
  forEach(f: (v: T, k: string) => void): void;
};

registerFeature((room: WorldRoom) => {
  let at = 0;
  const near = (p: Player, x: number, y: number, r: number) => {
    const dx = x - p.x;
    const dy = y - p.y;
    return dx * dx + dy * dy < r * r;
  };
  // (the tests of what's sent, not of where: `YUTOPIA_NPC_VIEW=all` — package.json's test script; npc-view.test.ts
  // tests the distance)
  const everyone = (p: Player) => process.env.YUTOPIA_NPC_VIEW === "all" || (p.admin && p.busy === GOD_BUSY);
  const wantCar = (c: WorldClient, p: Player, w: Vehicle, has: boolean) =>
    everyone(p) ||
    near(p, w.x, w.z, has ? CAR_KEEP : CAR_R) ||
    // (one I'm in: its seats hold the session ids)
    w.seats
      .split("|")
      .includes(c.sessionId);
  const wantNpc = (c: WorldClient, p: Player, id: string, n: Npc, has: boolean) => {
    if (everyone(p) || ALWAYS.has(id) || near(p, n.x, n.y, has ? NPC_KEEP : NPC_R)) return true;
    // (one driving or riding a car that's sent: the car draws them in their seat)
    const car = n.car ? room.state.vehicles.get(n.car) : undefined;
    return !!car && !!c.view?.has(car);
  };
  const viewOf = (c: WorldClient) => {
    c.view ??= new StateView();
    return c.view;
  };
  const show = (v: StateView, x: Npc | Vehicle, want: boolean) => {
    const has = v.has(x);
    if (want && !has) v.add(x);
    else if (!want && has) v.remove(x);
  };
  const viewsOf = (c: WorldClient, p: Player) => {
    const v = viewOf(c);
    room.state.vehicles.forEach((w: Vehicle) => {
      show(v, w, wantCar(c, p, w, v.has(w)));
    });
    room.state.npcs.forEach((n: Npc, id: string) => {
      show(v, n, wantNpc(c, p, id, n, v.has(n)));
    });
  };
  const each = (f: (c: WorldClient, p: Player) => void) => {
    for (const c of room.clients as WorldClient[]) {
      const p = room.state.players.get(c.sessionId);
      if (p) f(c, p);
    }
  };
  // (one taken out of the map is out of every view at once: put back — the same object, as the cast does Vortex —
  // a view still holding it sent the key without its fields, his name undefined. One put in is in the views that
  // want it at once: a car just got into, read straight after, was a tick away)
  const unview = (x: Npc | Vehicle | undefined) => {
    if (x) for (const c of room.clients as WorldClient[]) if (c.view?.has(x)) c.view.remove(x);
  };
  const wrap = <T extends Npc | Vehicle>(m: Map_<T>, want: (c: WorldClient, p: Player, k: string, v: T) => boolean) => {
    const del = m.delete.bind(m);
    const set = m.set.bind(m);
    const clear = m.clear.bind(m);
    m.delete = (k: string) => {
      unview(m.get(k));
      return del(k);
    };
    m.set = (k: string, v: T) => {
      const was = m.get(k);
      if (was && was !== v) unview(was);
      const r = set(k, v);
      each((c, p) => show(viewOf(c), v, want(c, p, k, v)));
      return r;
    };
    m.clear = () => {
      m.forEach((x) => {
        unview(x);
      });
      return clear();
    };
  };
  wrap<Vehicle>(room.state.vehicles, (c, p, _k, w) => wantCar(c, p, w, false));
  wrap<Npc>(room.state.npcs, (c, p, k, n) => wantNpc(c, p, k, n, false));
  return {
    join(client, p) {
      viewsOf(client, p);
    },
    back(client, p) {
      viewsOf(client, p);
    },
    tick(_dt, now) {
      if (now - at < EVERY_MS) return;
      at = now;
      each(viewsOf);
    },
  };
});
