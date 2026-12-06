import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOM_NAME } from "@yutopia/shared";
import type { CaseView, L, WrittenCase } from "@yutopia/shared/cases";
import { heightAt } from "@yutopia/shared/grounds";
import { count, type Inventory } from "@yutopia/shared/inventory";
import { CITY_ARRIVAL, JOBS, type MoneyNote } from "@yutopia/shared/jobs";
import { type NpcDef, parseNpc } from "@yutopia/shared/npc";
import { townCast } from "@yutopia/shared/npc/town";
import { Client, type Room } from "colyseus.js";

// The detective (docs/plan/149-detective.md): the agency's rooms and desks for detectives on duty (F5a, F6a); hired at
// the HQ's reception, the kit there (F4a); a case written in God mode brought by a client, taken — its taken out of
// sight —, its clues found with the right thing in the hand, its witness interviewed (a lie with its proof — F3a),
// the board pinned, linked, answered (a wrong answer counted), its creature out at its lair, stilled by its rhyme and
// shot (F1.2a), the taken back, paid.
process.env.YUTOPIA_OFFLINE = "1";
process.env.YUTOPIA_WORLD_SECRET = "test";
process.env.YUTOPIA_INTERNAL_SECRET = "test";
// (offers at once)
process.env.YUTOPIA_CASE_OFFER_MS = "0";
process.env.YUTOPIA_CASE_AWAY_MS = "500";
// (plan 172 phases 8, 9: the verse's reading and the freeing take their time — short here)
process.env.YUTOPIA_CASE_RHYME_MS = "200";
process.env.YUTOPIA_CASE_FREE_MS = "200";
process.env.YUTOPIA_DETECTIVE_RANKS = "off";

const PORT = 34000 + Math.floor(Math.random() * 100);
let server: { gracefullyShutdown: (exit?: boolean) => Promise<void> };
const rooms: Room[] = [];
before(async () => {
  const { startWorldServer } = await import("./server.ts");
  server = await startWorldServer(PORT);
});
after(async () => {
  for (const r of rooms) await r.leave(true).catch(() => {});
  await server.gracefullyShutdown(false);
});
async function waitFor(fn: () => boolean, ms = 8000, what = "timeout") {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error(what);
    await sleep(20);
  }
}
// biome-ignore lint/suspicious/noExplicitAny: decoded schema state
const me = (room: Room): any => room.state.players.get(room.sessionId);

interface Person {
  room: Room;
  case: CaseView | null;
  offer: { id: string; title: L; client: { npc: string } } | null;
  won: { pay: number } | null;
  freed: { pay: number } | null;
  found: string[];
  written: WrittenCase[];
  money: MoneyNote | null;
  inv: Inventory | null;
  toasts: string[];
}
async function person(uid: number, sandbox: number, roles = "member,builder,admin"): Promise<Person> {
  const room = await new Client(`ws://localhost:${PORT}`).joinOrCreate(ROOM_NAME, {
    sandbox,
    token: `dev:${uid}:P${uid}:${roles}`,
  });
  rooms.push(room);
  const who: Person = {
    room,
    case: null,
    offer: null,
    won: null,
    freed: null,
    found: [],
    written: [],
    money: null,
    inv: null,
    toasts: [],
  };
  room.onMessage("case", (m: CaseView | null) => {
    who.case = m;
  });
  room.onMessage("case:offer", (m: Person["offer"]) => {
    who.offer = m;
  });
  room.onMessage("case:won", (m: { pay: number }) => {
    who.won = m;
  });
  room.onMessage("case:freed", (m: { pay: number }) => {
    who.freed = m;
  });
  room.onMessage("case:found", (m: { clue: string }) => who.found.push(m.clue));
  room.onMessage("case:written", (m: WrittenCase[]) => {
    who.written = m;
  });
  room.onMessage("money", (m: MoneyNote) => {
    who.money = m;
  });
  room.onMessage("dark:pockets", (m: { inv: Inventory }) => {
    who.inv = m.inv;
  });
  room.onMessage("toast", (m: { text: string }) => who.toasts.push(m.text));
  room.onMessage("*", (t, m) => {
    if (process.env.DBG) console.log("MSG", t, JSON.stringify(m).slice(0, 200));
  });
  await waitFor(() => !!room.state?.players?.get(room.sessionId));
  room.send("mod:dark", { mode: "peaceful" });
  room.send("dark:hello", {});
  await waitFor(() => who.money !== null && who.inv !== null);
  room.send("mod:hour", { h: 12 });
  return who;
}
const roomOf = async (p: Person) => {
  const { WorldRoom } = await import("./WorldRoom.ts");
  const r = [...WorldRoom.live].find((q) => q.state.players.has(p.room.sessionId));
  assert.ok(r);
  return r;
};
async function standAt(p: Person, x: number, z: number, level = 0) {
  p.room.send("teleport", { to: { x, y: z, level } });
  await waitFor(
    () => me(p.room).level === level && Math.hypot(me(p.room).x - x, me(p.room).y - z) < 2.5,
    8000,
    `teleport to ${x},${z}/${level}`,
  );
  await sleep(150);
  const at = { x: me(p.room).x as number, y: me(p.room).y as number };
  p.room.send("pos", { x: at.x, y: at.y, z: level === 0 ? heightAt(at.x, at.y) : 0, yaw: 96, a: 0, seq: 0, mv: 0 });
  await sleep(120);
}
async function sendCast(...extra: NpcDef[]) {
  const { signInternal } = await import("./api.ts");
  const raw = JSON.stringify({ npcs: [...townCast(), ...extra] });
  const ts = String(Math.floor(Date.now() / 1000));
  const res = await fetch(`http://localhost:${PORT}/internal/cast`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Yutopia-Timestamp": ts,
      "X-Yutopia-Signature": signInternal(ts, "POST", "/internal/cast", raw),
    },
    body: raw,
  });
  assert.equal(res.status, 200);
}
const has = (p: Person, id: Parameters<typeof count>[1]) => (p.inv ? count(p.inv, id) : 0);

test("the agency: its rooms and desks the detectives'; hired at the reception, the kit there", async () => {
  const a = await person(14901, 14901, "member,builder");
  const r = await roomOf(a);
  const p = r.state.players.get(a.room.sessionId);
  assert.ok(p);
  assert.equal(r.mayEnter(p, "war-room"), false, "the War Room: detectives'");
  assert.equal(r.mayEnter(p, "tracking"), false);
  assert.equal(r.mayEnter(p, "lobby"), true, "the Lobby open to all");
  a.room.send("teleport", { to: "desk" });
  await waitFor(() => a.toasts.some((t) => t.includes("detectives'")), 4000, "the desk refused");
  const place = JOBS.detective.place;
  assert.ok(place);
  await standAt(a, place.x, place.y, r.home);
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => String(me(a.room).jobs).includes("detective"));
  assert.equal(r.mayEnter(p, "war-room"), true, "on duty: in");
  a.room.send("case:kit", {});
  await waitFor(() => has(a, "magnifier") > 0 && has(a, "printkit") > 0);
  a.room.send("case:hold", { tool: "magnifier" });
  await waitFor(() => me(a.room).held === "magnifier");
  a.room.send("case:hold", { tool: null });
  await waitFor(() => me(a.room).held === "");
});

test("a God-mode case: brought, taken, its clues, its witness, the board, its creature faced, the taken back, paid", async () => {
  const a = await person(14902, 14902);
  const r = await roomOf(a);
  // the town's people: three stood out in town (God mode's places)
  const c = CITY_ARRIVAL;
  const folk = ["Ada", "Bel", "Cid"].map((name, i) =>
    parseNpc({ key: `npc-case-${i}`, name, behaviour: { type: "stand" } }),
  ) as NpcDef[];
  await sendCast(...folk);
  const lay = (await import("./land.ts")).landEdits;
  lay({
    rev: 1491,
    npcs: { add: folk.map((f, i) => ({ key: f.key, x: c.x - 12 + i * 3, z: c.y - 10, a: 0, level: 0 })) },
  });
  // the town's people (the cast's stand-ins offline): the taken, the witness, the client
  await waitFor(
    () => (r.npcMind?.people() ?? []).filter((q) => q.key.startsWith("npc-case-")).length >= 3,
    15_000,
    "three in town",
  ).catch((e) => {
    throw new Error(
      `${e}: ${JSON.stringify((r.npcMind?.people() ?? []).map((q) => [q.key, q.level, Math.round(q.x), Math.round(q.y)]))}`,
    );
  });
  const town = (r.npcMind?.people() ?? []).filter((q) => q.key.startsWith("npc-case-"));
  const [taken, witness, client] = town;
  const spot = (dx: number, dy: number, z = 0) => ({ x: c.x + dx, y: c.y + dy, level: 0, z });
  const w: Partial<WrittenCase> = {
    id: "bells",
    on: true,
    title: "The bells at night",
    brief: "Someone rings a bell at three. They went to see.",
    client: client.key,
    clientName: client.name,
    taken: taken.key,
    takenName: taken.name,
    witness: witness.key,
    witnessName: witness.name,
    creature: "hollow",
    scene: { x: c.x, y: c.y, level: 0 },
    lair: { x: c.x + 20, y: c.y + 2, level: 0, name: "the square's far side" },
    decoys: ["the pond", "the farm"],
    clues: [spot(2, 0), spot(4, 0, 1), spot(6, 0), spot(8, 0), spot(3, 3)].map((at) => ({ at, text: "" })),
    says: { alibi: "", heard: "", lie: "" },
    truth: "",
  };
  a.room.send("case:write", { case: { ...w, title: "" } });
  await waitFor(() => a.toasts.some((t) => t.includes("missing something")), 4000, "refused");
  a.room.send("case:write", { case: w });
  await waitFor(() => a.written.some((q) => q.id === "bells"), 4000, "kept");
  // hired: the offer comes (the written case first)
  const place = JOBS.detective.place;
  assert.ok(place);
  await standAt(a, place.x, place.y, r.home);
  a.room.send("jobs:hire", { job: "detective" });
  await waitFor(() => !!a.offer, 8000, "an offer");
  assert.equal(a.offer?.title[0], "The bells at night");
  a.room.send("case:offer", { accept: true });
  await waitFor(() => !!a.case, 4000, "the case");
  await waitFor(() => !!r.npcMind?.people().find((q) => q.key === taken.key)?.taken, 4000, "taken");
  a.room.send("case:kit", {});
  await waitFor(() => has(a, "magnifier") > 0 && has(a, "printkit") > 0);
  // the clues: each with its own
  const cv = () => a.case as CaseView;
  // (plan 172 phase 1) nothing unfound is in the view till it's caught the eye: the server's own list walked, each
  // stood by — the UV's only once the UV's on it
  assert.ok(cv().clues.length < 5, "no clue's place sent before it's noticed");
  let blind = false;
  const defClues = (r.cases?.runs() ?? []).find((q) => q.by === 14902)?.def.clues ?? [];
  assert.ok(defClues.length >= 5);
  for (const dc of defClues) {
    await standAt(a, dc.x - 0.6, dc.y, 0);
    // (a thing tried blind, by its id, before the eye's had it: nothing)
    if (!blind && !cv().clues.some((q) => q.id === dc.id)) {
      blind = true;
      await standAt(a, dc.x + 9, dc.y, 0);
      a.room.send("case:look", { clue: dc.id });
      await sleep(500);
      assert.ok(!cv().clues.some((q) => q.id === dc.id) && !a.found.includes(dc.id), "not to be had blind");
      await standAt(a, dc.x - 0.6, dc.y, 0);
    }
    await waitFor(() => cv().clues.some((q) => q.id === dc.id), 4000, `${dc.id} noticed`);
    const cl = cv().clues.find((q) => q.id === dc.id);
    assert.ok(cl);
    const hold = cl.tool === "magnifier" || cl.tool === "printkit" ? cl.tool : null;
    if (hold) {
      a.room.send("case:look", { clue: cl.id });
      await waitFor(() => a.toasts.some((t) => /Too fine|Smooth/.test(t)), 3000, `${cl.id} wants its tool`);
      a.room.send("case:hold", { tool: hold });
      await waitFor(() => me(a.room).held === hold);
    }
    a.room.send("case:look", { clue: cl.id });
    await waitFor(() => a.found.includes(cl.id), 3000, `found ${cl.id}`);
    if (hold) a.room.send("case:hold", { tool: null });
  }
  await waitFor(() => cv().clues.every((q) => q.found));
  // the witness, in person
  const wn = cv().people.find((q) => q.role === "witness");
  assert.ok(wn);
  a.room.send("case:ask", { id: wn.says[0].id });
  await waitFor(() => a.toasts.some((t) => t.includes("in person")), 3000, "in person");
  const where = r.npcMind?.where(witness.key);
  assert.ok(where);
  await standAt(a, where.x + 1, where.y, where.level);
  for (const s of wn.says) a.room.send("case:ask", { id: s.id });
  await waitFor(
    () =>
      !!cv()
        .people.find((q) => q.role === "witness")
        ?.says.every((s) => s.a),
  );
  const [alibi, heard, lie] = wn.says;
  a.room.send("case:judge", { id: lie.id, v: "lie" });
  await waitFor(() => a.toasts.some((t) => t.includes("needs proof")), 3000, "proof asked");
  a.room.send("case:judge", { id: alibi.id, v: "truth" });
  a.room.send("case:judge", { id: heard.id, v: "doubt" });
  a.room.send("case:judge", { id: lie.id, v: "lie", proof: "c4" });
  await waitFor(
    () =>
      !!cv()
        .people.find((q) => q.role === "witness")
        ?.says.every((s) => s.judged),
  );
  // the board: everything pinned and linked; one wrong answer, then right
  const ids = [
    ...cv().clues.map((q) => q.id),
    ...cv().people.flatMap((q) => q.says.filter((s) => s.a).map((s) => s.id)),
  ];
  for (const id of ids) a.room.send("case:pin", { id, on: true });
  await waitFor(() => cv().pins.length === ids.length);
  for (const q of cv().questions) for (const id of ids) a.room.send("case:link", { q: q.id, id, on: true });
  await waitFor(() => cv().questions.every((q) => q.links.length === ids.length));
  // (plan 172 phase 5: a wrong answer's taken as the theory's, unmarked — the board's reopened to change it, at a
  // cost)
  a.room.send("case:answer", { q: "what", option: "moth" });
  await waitFor(() => cv().questions.find((q) => q.id === "what")?.answered === "moth", 3000, "the theory's");
  assert.equal(cv().wrong, 0, "not marked");
  assert.equal(cv().creature.kind, "moth", "the board shows the theory");
  a.room.send("case:reopen", {});
  await waitFor(() => cv().wrong === 1 && !cv().questions.some((q) => q.answered), 3000, "reopened: it cost");
  const right: Record<string, string> = { who: taken.key, what: "hollow", weak: "rhyme", where: "lair" };
  for (const q of cv().questions) a.room.send("case:answer", { q: q.id, option: right[q.id] });
  await waitFor(() => cv().stage === "found", 4000, "found");
  assert.ok(cv().rhyme, "its rhyme known");
  // (plan 155 F1b) everything linked to everything: stretches on the write-up
  assert.ok(cv().stretch > 0, "stretches counted");
  // (plan 155 F6b) the taken held at its lair, down, to be freed
  await waitFor(
    () => {
      const w = r.npcMind?.where(taken.key);
      return !!w && w.level === 0 && Math.hypot(w.x - (c.x + 21.5), w.y - (c.y + 3)) < 1;
    },
    4000,
    "held at the lair",
  );
  // (plan 172 phase 7) the cage: on the closed theory, a revolver and twelve rounds, counted — once
  const rc = JOBS.detective.place;
  assert.ok(rc);
  await standAt(a, rc.x, rc.y, r.home);
  a.room.send("case:arm", {});
  await waitFor(() => has(a, "r38") === 6 && cv().armed.includes(14902), 4000, "the issue drawn");
  a.room.send("case:arm", {});
  await waitFor(() => a.toasts.some((t) => t.includes("drawn your issue")), 3000, "once a case");
  // its creature out at its lair, seen by its detective
  await waitFor(() => a.room.state.creatures?.size === 1, 4000, "the creature in view");
  // biome-ignore lint/suspicious/noExplicitAny: decoded schema state
  const cr: any = [...a.room.state.creatures.values()][0];
  assert.equal(cr.k, "hollow");
  // shrouded: a round sparks off it
  const lair = { x: c.x + 20, y: c.y + 2 };
  const ray = (z: number) => ({
    x: lair.x - 6,
    y: lair.y,
    z: heightAt(lair.x - 6, lair.y) + 1.4 + z,
    yaw: 0,
    pitch: 0,
  });
  const shot = () => r.cases?.shoot(ray(0), 30, () => 60, a.room.sessionId, Date.now()) ?? null;
  // (it comes for them: wherever it is now)
  await standAt(a, lair.x - 6, lair.y, 0);
  const at = () => r.state.creatures.get(cr.id);
  const sh0 = shot();
  assert.ok(!sh0 || sh0.kind === "spark", "shrouded");
  // the rhyme stills it, its shroud burns away; then it's hurt, and down
  a.room.send("case:rhyme", {});
  await waitFor(() => (at()?.sh ?? 100) < 15, 6000, "its shroud gone");
  const aim = () => {
    const q = at();
    assert.ok(q);
    return { x: q.x - 5, y: q.y, z: heightAt(q.x - 5, q.y) + 1.2, yaw: 0, pitch: 0 };
  };
  // (plan 172 phase 10) hurt, then left a while (the test's minute is short): it's whole again, and that's a loss
  assert.equal(r.cases?.shoot(aim(), 30, () => 60, a.room.sessionId, Date.now())?.kind, "hurt");
  await standAt(a, lair.x - 6, lair.y + 150, 0);
  await waitFor(() => at()?.hp === 100 && (at()?.sh ?? 0) > 50, 5000, "moved off, whole again");
  await standAt(a, lair.x - 6, lair.y, 0);
  a.room.send("case:rhyme", {});
  await waitFor(() => (at()?.sh ?? 100) < 15, 8000, "its shroud gone again");
  let last = "";
  for (let k = 0; k < 9 && last !== "killed"; k++)
    last = r.cases?.shoot(aim(), 30, () => 60, a.room.sessionId, Date.now())?.kind ?? "miss";
  assert.equal(last, "killed");
  await waitFor(() => !!a.won, 5000, "won");
  assert.ok((a.won?.pay ?? 0) > 0);
  // (plan 155) the closed case kept to be read: graded, the write-up there
  await waitFor(() => cv()?.stage === "won", 3000, "kept as won");
  assert.ok(cv().grade && cv().truth, "graded, its truth told");
  assert.ok((cv().grade?.parts.find((q) => q.id === "freed")?.pts ?? 0) < 0, "not freed yet: it costs");
  assert.equal(cv().grade?.parts.find((q) => q.id === "lost")?.n, 1, "the fight lost once is on the write-up");
  assert.equal(r.state.creatures.size, 0);
  // freed by hand at the lair: the saved share
  const held = r.npcMind?.where(taken.key);
  assert.ok(held);
  await standAt(a, held.x - 1, held.y, 0);
  a.room.send("case:free", {});
  await waitFor(() => !!a.freed, 4000, "freed");
  assert.ok((a.freed?.pay ?? 0) > 0, "the saved share paid");
  await waitFor(() => !r.npcMind?.people().find((q) => q.key === taken.key)?.taken, 3000, "the taken back");
  await waitFor(() => !!cv()?.freed, 3000, "the case knows");
  // read: filed
  a.room.send("case:read", {});
  await waitFor(() => a.case === null, 3000, "filed");
  await waitFor(() => has(a, "r38") === 0, 3000, "the issue back in the cage");
  lay({ rev: 1492 });
});
