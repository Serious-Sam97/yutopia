import { entry, footprint, objLevel, quarterOf, type WorldObjectDef } from "@yutopia/shared";
import type { Player } from "../schema.ts";
import { fromSchema, toSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// Plan 138 (docs/plan/138-the-wardrobe-cas.md): the Armário. Someone at a wardrobe takes it while they change their look —
// one at a time: its `u` their session (its doors drawn open for everyone, never saved), they're busy "wardrobe". Let go
// when they're done, leave, lose their connection, walk off, or it's taken away.

const REACH = 2.4; // tiles from its footprint
const LEAVE = 4; // tiles off it: walked away (a teleport, a fall) — let go

registerFeature((room: WorldRoom) => {
  const away = (p: Player, o: WorldObjectDef) => {
    const { w, h } = footprint(o.kind, quarterOf(o));
    const cx = Math.max(o.x, Math.min(p.x, o.x + w));
    const cy = Math.max(o.y, Math.min(p.y, o.y + h));
    if (objLevel(o, room.map) !== p.level) return Number.POSITIVE_INFINITY;
    return room.reach3(p, o, Math.hypot(p.x - cx, p.y - cy));
  };
  const wardrobe = (id: unknown): WorldObjectDef | null => {
    const s = room.state.objects.get(String(id ?? ""));
    return s && entry(s.kind).interact === "wardrobe" ? fromSchema(s) : null;
  };
  // (its `u` changes only who's drawn at it: not saved — a restart finds it free)
  const setUser = (o: WorldObjectDef, sid: string) => {
    const props = { ...(o.props ?? {}) };
    if (sid) props.u = sid;
    else delete props.u;
    room.state.objects.set(o.id, toSchema({ ...o, props }));
  };
  /** What wardrobe each session holds. */
  const held = new Map<string, string>();
  const clientOf = (sid: string) => room.clients.find((c) => c.sessionId === sid);
  /** Let go: its doors shut, not busy; `tell`: the server's own doing — their screen is closed. */
  const letGo = (sid: string, tell = false) => {
    const id = held.get(sid);
    held.delete(sid);
    const o = id ? wardrobe(id) : null;
    if (o && o.props?.u === sid) setUser(o, "");
    const p = room.state.players.get(sid);
    if (p?.busy === "wardrobe") p.busy = "";
    const c = tell && id ? clientOf(sid) : undefined;
    if (c && id) room.send(c, "wardrobe:off", { id });
  };

  room.on("wardrobe:use", (client: WorldClient, m) => {
    const p = room.state.players.get(client.sessionId);
    const o = wardrobe(m?.id);
    if (!p || !o) return;
    // (busy at something else — a car, mending, God mode… — or down: not now)
    if ((p.busy && p.busy !== "wardrobe") || p.downAt) return;
    if (away(p, o) > REACH) return room.send(client, "wardrobe:no", { id: o.id, why: "far" });
    const u = typeof o.props?.u === "string" ? o.props.u : "";
    // (someone else still there — connected, near it — has it)
    const other = u && u !== client.sessionId ? room.state.players.get(u) : undefined;
    if (other && held.get(u) === o.id && clientOf(u) && away(other, o) <= LEAVE)
      return room.send(client, "wardrobe:no", { id: o.id, why: "busy" });
    // (at another one before: that one's let go)
    if (held.get(client.sessionId) !== o.id) letGo(client.sessionId);
    // (its last one gone without a word — a dropped connection: let go)
    if (u && u !== client.sessionId && held.get(u) === o.id) letGo(u);
    held.set(client.sessionId, o.id);
    setUser(o, client.sessionId);
    p.busy = "wardrobe";
    room.send(client, "wardrobe:ok", { id: o.id, open: m?.open === "outfits" ? "outfits" : "look" });
  });

  room.on("wardrobe:leave", (client: WorldClient, m) => {
    if (held.get(client.sessionId) === String(m?.id ?? "")) letGo(client.sessionId);
  });

  let acc = 0;
  return {
    tick(dt: number) {
      acc += dt;
      if (acc < 0.5) return;
      acc = 0;
      for (const [sid, id] of held) {
        const p = room.state.players.get(sid);
        const o = wardrobe(id);
        // (gone, it gone, walked off — or their connection lost: not kept from everyone while they may come back)
        if (!p || !o || !clientOf(sid) || away(p, o) > LEAVE) letGo(sid, true);
      }
    },
    // (a `u` a saved map carried — an edit while someone was at it, saved with them there — cleared once, at the start)
    ready() {
      for (const s of room.state.objects.values()) {
        if (entry(s.kind).interact !== "wardrobe") continue;
        const o = fromSchema(s);
        if (typeof o.props?.u === "string") setUser(o, "");
      }
    },
    leave(client: WorldClient) {
      letGo(client.sessionId);
    },
  };
});
