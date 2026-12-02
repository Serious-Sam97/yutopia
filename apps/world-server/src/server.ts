import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { matchMaker, Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME } from "@yutopia/shared";
import { parseEconomy } from "@yutopia/shared/jobs";
import { parseCast } from "@yutopia/shared/npc";
import { loadJolt } from "@yutopia/shared/physics";
import { signInternal } from "./api.ts";
import { config } from "./config.ts";
import "./features/all.ts";
import { handleMedia } from "./media/http.ts";
import { metrics } from "./metrics.ts";
import { WorldRoom } from "./WorldRoom.ts";

// a room up but not ticking for this long: the health check says the world is frozen
const HEALTH_TICK_MS = 5000;

const PUSH_MAX_BYTES = 2 * 1024 * 1024;

// A signed call from the API (signed like ours to it, the path included): its
// JSON body, or null once it has answered with an error.
async function signedBody(req: IncomingMessage, res: ServerResponse, path: string): Promise<unknown | null> {
  if (req.method !== "POST") return answer(res, 405, { error: "POST" });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > PUSH_MAX_BYTES) return answer(res, 413, { error: "too big" });
    chunks.push(chunk as Buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  const ts = String(req.headers["x-yutopia-timestamp"] ?? "");
  const sig = String(req.headers["x-yutopia-signature"] ?? "");
  let secret = "";
  try {
    secret = config.internalSecret();
  } catch {
    return answer(res, 401, { error: "unsigned" });
  }
  const fresh = /^\d+$/.test(ts) && Math.abs(Date.now() / 1000 - Number(ts)) <= 300;
  const want = secret && fresh ? Buffer.from(signInternal(ts, "POST", path, raw)) : null;
  if (!want || want.length !== sig.length || !timingSafeEqual(want, Buffer.from(sig)))
    return answer(res, 401, { error: "bad signature" });
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return answer(res, 422, { error: "not JSON" });
  }
}

function answer(res: ServerResponse, status: number, body: unknown): null {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
  return null;
}

// The API's live phone events (apps/api Push): a batch of {uid, event}, each
// handed to that person's client in the world.
async function handlePush(req: IncomingMessage, res: ServerResponse) {
  const body = await signedBody(req, res, "/internal/push");
  if (body === null) return;
  const events = (body as { events?: unknown }).events;
  if (!Array.isArray(events)) return answer(res, 422, { error: "events" });
  let delivered = 0;
  for (const e of events.slice(0, 2000)) {
    const uid = Number((e as { uid?: unknown })?.uid);
    const event = (e as { event?: unknown })?.event;
    if (!Number.isInteger(uid) || !event || typeof event !== "object") continue;
    if (WorldRoom.current?.relay(uid, event as Record<string, unknown>)) delivered += 1;
  }
  metrics.inc("pushes_total", delivered);
  return answer(res, 200, { ok: true, delivered });
}

// The API is about to replace the world's stored data (apps/api WorldSnapshot):
// {hold: true} closes the room (everyone out, its pending saves written first)
// and keeps it closed; {hold: false} lets the next join open it from the new data.
async function handleHold(req: IncomingMessage, res: ServerResponse) {
  const body = await signedBody(req, res, "/internal/hold");
  if (body === null) return;
  const hold = (body as { hold?: unknown }).hold;
  if (typeof hold !== "boolean") return answer(res, 422, { error: "hold" });
  WorldRoom.held = hold;
  const room = WorldRoom.current;
  if (hold && room) await room.disconnect().catch(() => {});
  return answer(res, 200, { ok: true, held: WorldRoom.held, closed: hold && !!room });
}

// The cast as an admin left it (docs/plan/120-god-mode-npcs.md, apps/api Cast): {npcs}, the whole cast, cleaned again
// here; every open room takes it on (the town's people dressed, made or taken away, live).
// (each push says when the API read it, `at` ms: two changes close together can arrive the other way round — the older
// is let go)
let castAt = 0;
async function handleCast(req: IncomingMessage, res: ServerResponse) {
  const body = await signedBody(req, res, "/internal/cast");
  if (body === null) return;
  const npcs = (body as { npcs?: unknown }).npcs;
  if (!Array.isArray(npcs)) return answer(res, 422, { error: "npcs" });
  const at = Number((body as { at?: unknown }).at) || 0;
  if (at && at < castAt) return answer(res, 200, { ok: true, older: true });
  if (at) castAt = at;
  const cast = parseCast(npcs);
  for (const room of WorldRoom.live) room.setCast(cast);
  return answer(res, 200, { ok: true, npcs: cast.length });
}

// (plan 144) the API's word on someone's money — an admin paid them on the Economy page: their wallet now
async function handleMoney(req: IncomingMessage, res: ServerResponse) {
  const body = await signedBody(req, res, "/internal/money");
  if (body === null) return;
  const b = body as {
    uid?: unknown;
    wallet?: { cash?: unknown; bank?: unknown };
    why?: unknown;
    d?: { cash?: unknown; bank?: unknown };
  };
  const uid = Number(b.uid);
  const w = { cash: Number(b.wallet?.cash), bank: Number(b.wallet?.bank) };
  if (!Number.isInteger(uid) || !Number.isFinite(w.cash) || !Number.isFinite(w.bank))
    return answer(res, 422, { error: "money" });
  const d = b.d ? { cash: Number(b.d.cash) || 0, bank: Number(b.d.bank) || 0 } : undefined;
  for (const room of WorldRoom.live) room.money?.told(uid, w, d, typeof b.why === "string" ? b.why : undefined);
  return answer(res, 200, { ok: true });
}
// (plan 144 phase 3b) the economy's settings an admin saved: every open room's, live (the older of two let go)
let economyAt = 0;
async function handleEconomy(req: IncomingMessage, res: ServerResponse) {
  const body = await signedBody(req, res, "/internal/economy");
  if (body === null) return;
  const at = Number((body as { at?: unknown }).at) || 0;
  if (at && at < economyAt) return answer(res, 200, { ok: true, older: true });
  if (at) economyAt = at;
  const e = parseEconomy((body as { economy?: unknown }).economy);
  for (const room of WorldRoom.live) room.economy = e;
  return answer(res, 200, { ok: true });
}

export async function startWorldServer(port: number): Promise<Server> {
  const http = createServer(async (req, res) => {
    if (req.url === "/metrics" || req.url === "/metrics?gc=1") {
      // (an offline server run with --expose-gc collects first: the memory checker's heap after GC —
      // never online, where anyone could make it stall)
      const gc = (globalThis as { gc?: () => void }).gc;
      if (req.url.endsWith("?gc=1") && config.offline && gc) gc();
      const rooms = await matchMaker.query({ name: ROOM_NAME });
      metrics.gauge("rooms", () => rooms.length);
      metrics.gauge("clients", () => rooms.reduce((n, r) => n + r.clients, 0));
      res.writeHead(200, { "Content-Type": "text/plain; version=0.0.4" });
      res.end(metrics.render());
      return;
    }
    // The server's clock, for synced media (clients estimate their offset from
    // a few round trips and keep the one with the shortest).
    if (req.url === "/time") {
      res.writeHead(200, {
        "Content-Type": "text/plain",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-store",
      });
      res.end(String(Date.now()));
      return;
    }
    if (req.url?.startsWith("/media/") && (await handleMedia(req, res))) return;
    // a page's goodbye on its way out (a beacon: WorldRoom.bye)
    if (req.url === "/bye" && req.method === "POST") {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 200) break;
      }
      WorldRoom.bye(body.trim());
      res.writeHead(204, { "Access-Control-Allow-Origin": "*" }).end();
      return;
    }
    if (req.url === "/internal/push") return void (await handlePush(req, res));
    if (req.url === "/internal/hold") return void (await handleHold(req, res));
    if (req.url === "/internal/cast") return void (await handleCast(req, res));
    if (req.url === "/internal/money") return void (await handleMoney(req, res));
    if (req.url === "/internal/economy") return void (await handleEconomy(req, res));
    if (req.url === "/health") {
      // (honest — docs/plan/72-the-3d-core.md phase 1: a world that's up but hasn't ticked for
      // HEALTH_TICK_MS is frozen for everyone in it: 503, for the container's healthcheck. A
      // feature switched off after throwing leaves it up, said as `degraded`.)
      const rooms = await matchMaker.query({ name: ROOM_NAME });
      const age = metrics.tickAge();
      const frozen = rooms.length > 0 && age !== null && age > HEALTH_TICK_MS;
      const off = [...WorldRoom.live].flatMap((r) => r.featuresOff());
      res.writeHead(frozen ? 503 : 200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(
        JSON.stringify({
          ok: !frozen,
          rooms: rooms.length,
          clients: rooms.reduce((n, r) => n + r.clients, 0),
          tickAgeMs: age === null ? null : Math.round(age),
          ...(off.length ? { degraded: true, featuresOff: off } : {}),
        }),
      );
      return;
    }
    res.writeHead(404).end();
  });
  const server = new Server({
    // maxPayload: Colyseus's 4 KB default drops the socket on a saved playlist's
    // media:play (MAX_QUEUE items, titles and all: ~40 KB at worst, multibyte)
    transport: new WebSocketTransport({ server: http, pingInterval: 5000, pingMaxRetries: 3, maxPayload: 64 * 1024 }),
    greet: false,
  });
  // one world: no filter, so every join lands in the same room (WorldRoom.CAPACITY).
  // Offline (tests, the bot swarm) a `sandbox` option opens a separate copy, so
  // each test starts from a fresh studio; nothing is stored offline anyway.
  const world = server.define(ROOM_NAME, WorldRoom);
  // (Jolt's wasm compiled now, not when the first person in makes the room: docs/plan/89-the-weight.md phase 8)
  void loadJolt().catch(() => {});
  if (config.offline) world.filterBy(["sandbox"]);
  await server.listen(port);
  return server;
}
