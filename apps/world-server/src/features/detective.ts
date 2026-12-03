import { StateView } from "@colyseus/schema";
import { BUILDINGS, CHUNK, heightAt, LAMPS, POND, treesIn } from "@yutopia/shared/grounds";
import {
  agencyLets,
  allAnswered,
  answer,
  CASE,
  type CaseDef,
  type CaseKind,
  type CaseRun,
  type CaseWorld,
  CLUE_REACH,
  CREATURE_STATES,
  CREATURES,
  type CreatureBody,
  clueOf,
  creatureShot,
  creatureStep,
  generateCase,
  judge,
  KIT_ITEMS,
  type KitItem,
  kindsFor,
  type L,
  newRun,
  parseWritten,
  payOf,
  pinnable,
  QUESTION_IDS,
  type QuestionId,
  RHYMES,
  type Spot,
  type Verdict,
  viewOf,
  WAR_ROOM,
  WRITTEN_MAX,
  type WrittenCase,
  writtenCase,
} from "@yutopia/shared/cases";
import { type Ray, rayMeets } from "@yutopia/shared/dark";
import { count } from "@yutopia/shared/inventory";
import { CITY_ARRIVAL, JOBS } from "@yutopia/shared/jobs";
import { byteToYaw, faceByte } from "@yutopia/shared/move";
import { api } from "../api.ts";
import { config } from "../config.ts";
import { Creature, type Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";
import { placeOf } from "./jobs.ts";

// The detective's work (docs/plan/149-detective.md; shared cases.ts the rules): the agency (F5a: the HQ's rooms for
// detectives on duty; F6a: desks theirs), the clients (the office's NPCs walking up, Vortex — F1) with cases generated
// from the town and the dark or written in God mode, the kit at the reception (F4a), the scene's clues (found with the
// right thing in the hand), interviews (F3a), the board (the Mind Place, the War Room's wall — F1.3c), the taken out of
// sight (F7a) and the creature faced at its lair (F1.2a) — then the taken back and the pay.

export interface CaseHooks {
  /** a shot's ray: the nearest case creature along it (nearer than `range`), and what the round did */
  shoot(
    ray: Ray,
    range: number,
    damage: (t: number, head: boolean) => number,
    by: string,
    now: number,
  ): {
    id: string;
    kind: "spark" | "hurt" | "killed";
    head: boolean;
    x: number;
    y: number;
    z: number;
    t: number;
  } | null;
  /** (F5a) may this person go into this HQ room */
  lets(p: Player, area: { key: string; kind?: string; ownerId?: number | null }): boolean;
  /** (tests) the runs */
  runs(): CaseRun[];
}

interface Saved {
  v: 1;
  runs: CaseRun[];
  written: WrittenCase[];
  seq: number;
}
interface Out {
  run: CaseRun;
  body: CreatureBody;
  wire: Creature;
}
interface Offer {
  def: CaseDef;
  until: number;
}

/** (tests: YUTOPIA_CASE_OFFER_MS — how soon a detective on duty gets their first offer) */
const firstOfferMs = () => {
  const v = Number(process.env.YUTOPIA_CASE_OFFER_MS);
  return process.env.YUTOPIA_CASE_OFFER_MS && Number.isFinite(v) ? v : 20_000;
};
const SAVE_AFTER = 8000;
const ASK_REACH = 3.2;
const PHOTO_REACH = 12;
const VIEW_R = 45;
const HELPER_PAY = 0.25;
const HELPER_XP = 0.3;

const COMPASS: [number, L][] = [
  [0, ["east", "leste"]],
  [Math.PI / 2, ["south", "sul"]],
  [Math.PI, ["west", "oeste"]],
  [-Math.PI / 2, ["north", "norte"]],
];
const compass = (dx: number, dy: number): L => {
  const a = Math.atan2(dy, dx);
  let best = COMPASS[0];
  let bd = 9;
  for (const c of COMPASS) {
    const d = Math.abs(Math.atan2(Math.sin(a - c[0]), Math.cos(a - c[0])));
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best[1];
};

registerFeature((room: WorldRoom) => {
  const runs = new Map<number, CaseRun>(); // by its detective's uid
  const offers = new Map<number, Offer>();
  const nextOffer = new Map<number, number>();
  const outs = new Map<string, Out>(); // by case id
  const uv = new Set<string>(); // sessions with the torch's UV on
  const sent = new Map<number, string>(); // what each detective was last sent of their case
  const wallSent = new Map<string, string>();
  const arrived = new Set<number>();
  let written: WrittenCase[] = [];
  let wall: number | null = null; // whose case is on the War Room's wall
  let seq = 0;
  let saveAt = 0;
  let slowAt = 0;
  let viewsAt = 0;
  const usedWritten = new Map<string, number>();

  const players = () => [...room.state.players.values()].filter((q) => !q.bot);
  const playerOf = (uid: number) => players().find((q) => q.uid === uid);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  const say = (p: Player, text: string, tone?: "warn") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", tone ? { text, tone } : { text });
  };
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot && p.hp > 0 && !p.downAt ? p : null;
  };
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "detective");
  const hired = (p: Player) => !!room.jobs?.of(p.uid).some((j) => j.job === "detective" && j.hired);
  const invOf = (p: Player) => room.survival?.inventory(p.sid) ?? null;
  const dirty = () => {
    if (!saveAt) saveAt = Date.now() + SAVE_AFTER;
  };
  const inWarRoom = (p: Player) => p.level === room.home && p.area === WAR_ROOM;
  /** the case this person works on: their own, or (an on-duty detective in the War Room) the wall's */
  const caseFor = (p: Player): CaseRun | null => {
    const mine = runs.get(p.uid);
    if (mine) return mine;
    if (wall !== null && onDuty(p) && inWarRoom(p)) {
      const w = runs.get(wall);
      if (w) {
        if (!w.helpers.includes(p.uid)) w.helpers.push(p.uid);
        return w;
      }
    }
    return null;
  };
  const members = (run: CaseRun) => players().filter((q) => q.uid === run.by || run.helpers.includes(q.uid));

  // ── the record ──
  {
    const r = (room.savedDetective ?? {}) as Partial<Saved>;
    for (const run of Array.isArray(r.runs) ? r.runs : [])
      if (run?.def?.id && Number.isFinite(run.by)) runs.set(run.by, run);
    written = (Array.isArray(r.written) ? r.written : []).map(parseWritten).filter((w): w is WrittenCase => !!w);
    seq = Number(r.seq) || 0;
  }
  const save = () => {
    saveAt = 0;
    const rec: Saved = { v: 1, runs: [...runs.values()], written, seq };
    if (!config.offline)
      void api.putDetective(rec).catch((e) => console.warn("[detective] save:", (e as Error).message));
  };

  // ── sending ──
  const sendCase = (p: Player, force = false) => {
    const run = runs.get(p.uid);
    const v = run ? viewOf(run) : null;
    const j = JSON.stringify(v);
    if (!force && sent.get(p.uid) === j) return;
    sent.set(p.uid, j);
    const c = clientOf(p);
    if (c) room.send(c, "case", v);
  };
  const touched = (run: CaseRun) => {
    dirty();
    for (const q of members(run)) if (runs.get(q.uid) === run) sendCase(q);
    if (wall === run.by) sendWall();
  };
  const sendWall = (force = false) => {
    const run = wall !== null ? (runs.get(wall) ?? null) : null;
    const v = run ? viewOf(run) : null;
    const j = JSON.stringify(v);
    for (const q of players()) {
      if (!inWarRoom(q)) {
        wallSent.delete(q.sid);
        continue;
      }
      if (!force && wallSent.get(q.sid) === j) continue;
      wallSent.set(q.sid, j);
      const c = clientOf(q);
      if (c) room.send(c, "case:wall", v);
    }
  };

  // ── the world the generator knows (F1, phase 10) ──
  /** open ground on the land: the grid's, and out of every building (with a step round it) */
  const fits = (x: number, y: number) => {
    for (const b of BUILDINGS) if (x > b.x0 - 1.5 && x < b.x1 + 1.5 && y > b.z0 - 1.5 && y < b.z1 + 1.5) return false;
    try {
      return room.gridFor(0, 0).fits(x, y);
    } catch {
      return false;
    }
  };
  const doorOf = (key: string): Spot | null => {
    const b = BUILDINGS.find((q) => q.key === key);
    if (!b) return null;
    const mx = (b.x0 + b.x1) / 2;
    const mz = (b.z0 + b.z1) / 2;
    const out = { n: [mx, b.z0 - 2], s: [mx, b.z1 + 2], w: [b.x0 - 2, mz], e: [b.x1 + 2, mz] }[b.face];
    return { x: out[0], y: out[1], name: [b.name, b.name] };
  };
  const nameOf = (key: string) => BUILDINGS.find((q) => q.key === key)?.name ?? "";
  const treesNear = (x: number, y: number, r: number) => {
    let n = 0;
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(y / CHUNK);
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++)
        for (const t of treesIn(cx + dx, cz + dz)) if (Math.hypot(t.x - x, t.z - y) <= r) n++;
    return n;
  };
  const worldNow = (): CaseWorld => {
    const all = room.npcMind?.people() ?? [];
    const people = all
      .filter((q) => !q.taken && (q.home || q.work) && q.level !== room.home)
      .map((q) => ({
        npc: q.key,
        name: q.name,
        ...(q.home ? { home: doorOf(q.home) ?? undefined } : {}),
        ...(q.work ? { work: nameOf(q.work) || undefined } : {}),
      }));
    const office = all.filter((q) => !q.taken && q.level === room.home).map((q) => ({ npc: q.key, name: q.name }));
    fixed ??= fixedSpots();
    const nests: Spot[] = (room.dark?.campusNests() ?? [])
      .filter((n) => fits(n.x, n.z))
      .slice(0, 6)
      .map((n, i) => ({
        x: Math.round(n.x),
        y: Math.round(n.z),
        name: [`the campus wood (${i + 1})`, `a mata do campus (${i + 1})`],
      }));
    const herds: Spot[] = [];
    for (const a of room.state.animals.values()) {
      if (herds.some((h) => Math.hypot(h.x - a.x, h.y - a.y) < 60)) continue;
      if (!fits(a.x, a.y)) continue;
      herds.push({ x: Math.round(a.x), y: Math.round(a.y), name: [`the ${a.k}s' ground`, `o lugar dos ${a.k}`] });
      if (herds.length >= 4) break;
    }
    return { people, office, ...fixed, nests, herds, open: fits };
  };
  /** The spots that never move (lamps, woods, edges, shores): worked out once — the woods' tree counts cost ~300 ms */
  let fixed: Pick<CaseWorld, "lamps" | "woods" | "edges" | "shores"> | null = null;
  const fixedSpots = (): Pick<CaseWorld, "lamps" | "woods" | "edges" | "shores"> => {
    const c = CITY_ARRIVAL;
    const lamps: Spot[] = [];
    for (const l of LAMPS) {
      if (l.kind !== "town" && l.kind !== "cobra") continue;
      if (Math.hypot(l.x - c.x, l.z - c.y) > 170) continue;
      let best = "";
      let bd = 40;
      for (const b of BUILDINGS) {
        const d = Math.hypot((b.x0 + b.x1) / 2 - l.x, (b.z0 + b.z1) / 2 - l.z);
        if (d < bd && b.name) {
          bd = d;
          best = b.name;
        }
      }
      // (a step off the post, on whichever side's open)
      const by = [
        [1, 1],
        [-1, 1],
        [1, -1],
        [-1, -1],
        [2.5, 0],
        [-2.5, 0],
        [0, 2.5],
        [0, -2.5],
      ].find(([dx, dz]) => fits(l.x + dx, l.z + dz));
      if (best && by && !lamps.some((q) => q.name[0].endsWith(best)))
        lamps.push({ x: l.x + by[0], y: l.z + by[1], name: [`the lamps by the ${best}`, `os postes junto a ${best}`] });
      if (lamps.length >= 8) break;
    }
    const ring = (r0: number, r1: number, test: (x: number, y: number) => boolean, name: (d: L) => L) => {
      const out: Spot[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        for (let r = r0; r <= r1; r += 15) {
          const x = Math.round(c.x + Math.cos(a) * r);
          const y = Math.round(c.y + Math.sin(a) * r);
          if (!test(x, y)) continue;
          const nm = name(compass(x - c.x, y - c.y));
          if (!out.some((q) => q.name[0] === nm[0])) out.push({ x, y, name: nm });
          break;
        }
      }
      return out;
    };
    const woods = ring(
      110,
      200,
      (x, y) => treesNear(x, y, 9) >= 3 && fits(x, y),
      (d) => [`the woods ${d[0]} of town`, `a mata ao ${d[1]} da cidade`],
    );
    const edges = ring(
      60,
      100,
      (x, y) => fits(x, y),
      (d) => [`the ${d[0]} edge of town`, `a saída ${d[1]} da cidade`],
    );
    const shores: Spot[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const x = Math.round(POND.cx + Math.cos(a) * POND.rx * 1.12);
      const y = Math.round(POND.cz + Math.sin(a) * POND.rz * 1.15);
      const d = compass(x - POND.cx, y - POND.cz);
      if (fits(x, y)) shores.push({ x, y, name: [`the pond's ${d[0]} shore`, `a margem ${d[1]} da lagoa`] });
    }
    return { lamps, woods, edges, shores };
  };

  /** A case for a client to bring: a written one (God mode's, not lately used) first, else one made */
  const makeCase = (now: number): CaseDef | null => {
    const busy = new Set(
      [...runs.values()].flatMap((r) => [...r.def.taken.map((t) => t.npc), ...r.def.people.map((p) => p.npc)]),
    );
    const peopleNow = new Set((room.npcMind?.people() ?? []).map((q) => q.key));
    const fresh = written.filter(
      (w) =>
        w.on &&
        now - (usedWritten.get(w.id) ?? 0) > 60 * 60_000 &&
        !busy.has(w.taken) &&
        !busy.has(w.witness) &&
        peopleNow.has(w.taken) &&
        (w.client === "vortex" || peopleNow.has(w.client)),
    );
    if (fresh.length) {
      const w = fresh[Math.floor(Math.random() * fresh.length)];
      const d = writtenCase(`case-${++seq}`, w);
      if (d) {
        usedWritten.set(w.id, now);
        return d;
      }
    }
    const world = worldNow();
    world.people = world.people.filter((q) => !busy.has(q.npc));
    const kinds = kindsFor(world);
    if (!kinds.length)
      console.warn(
        `[detective] no case to make: people ${world.people.length}, office ${world.office.length}, lamps ${world.lamps.length}, woods ${world.woods.length}, edges ${world.edges.length}, shores ${world.shores.length}, nests ${world.nests.length}, herds ${world.herds.length}`,
      );
    for (let tries = 0; tries < 6 && kinds.length; tries++) {
      const kind: CaseKind = kinds[Math.floor(Math.random() * kinds.length)];
      const d = generateCase(`case-${seq + 1}`, (now ^ (tries * 7919)) >>> 0, kind, world);
      if (d) {
        seq++;
        return d;
      }
    }
    return null;
  };

  // ── offers (phase 2): the office's NPCs walk up; Vortex's; else by phone ──
  const offerTo = (p: Player, now: number) => {
    const def = makeCase(now);
    if (!def) {
      nextOffer.set(p.uid, now + CASE.offerEveryMs);
      return;
    }
    const until = now + CASE.offerWaitMs;
    offers.set(p.uid, { def, until });
    const cl = def.client;
    if (
      cl.npc !== "vortex" &&
      p.level === room.home &&
      room.npcMind?.come(cl.npc, { level: p.level, x: p.x, y: p.y }, 20_000)
    )
      room.npcMind.sayLine(cl.npc, `${p.name}? I need a detective. ${def.title[0]}.`);
    const c = clientOf(p);
    if (c) room.send(c, "case:offer", { id: def.id, title: def.title, brief: def.brief, client: cl, until });
  };
  const clearOffer = (p: Player) => {
    if (!offers.delete(p.uid)) return;
    const c = clientOf(p);
    if (c) room.send(c, "case:offer", null);
  };
  room.on("case:offer", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const o = offers.get(p.uid);
    if (!o) return;
    clearOffer(p);
    const now = Date.now();
    nextOffer.set(p.uid, now + CASE.offerEveryMs);
    if (!m?.accept) return say(p, "Turned it down. Another will come.");
    if (runs.has(p.uid)) return say(p, "You've a case already.", "warn");
    const run = newRun(o.def, p.uid, p.name, now);
    runs.set(p.uid, run);
    for (const t of o.def.taken) room.npcMind?.take(t.npc);
    // (the client's own words are in the notebook already: heard)
    for (const pe of o.def.people) if (pe.role === "client") for (const s of pe.says) run.heard.push(s.id);
    say(p, `Case taken: ${o.def.title[0]}. Find the scene — the clues chime when you're near.`);
    touched(run);
    sendCase(p, true);
  });

  // ── the kit (F4a): at the agency's reception; held from the pack; the torch's UV ──
  const reception = () => {
    const pl = JOBS.detective.place;
    return pl ? placeOf(room, pl) : null;
  };
  room.on("case:kit", (client) => {
    const p = ready(client);
    if (!p) return;
    const at = reception();
    if (!at || p.level !== at.level || Math.hypot(p.x - at.x, p.y - at.y) > at.r + 0.6) return;
    if (!onDuty(p)) return say(p, "Go on duty at the reception first.", "warn");
    const inv = invOf(p);
    if (!inv) return;
    const lack = KIT_ITEMS.filter((t) => count(inv, t) < 1);
    if (!lack.length) return say(p, "You've the whole kit.");
    for (const t of lack) {
      const got = room.survival?.gift(p.sid, [{ id: t, n: 1 }]) ?? [];
      if (!got.some((g) => g.id === t && g.n > 0)) room.survival?.drop(t, 1, p.x, p.y, p.level, 0, p.uid);
    }
    say(
      p,
      `Took the ${lack.map((t) => (t === "printkit" ? "fingerprint kit" : t)).join(" and ")}. The UV's on your torch (U).`,
    );
  });
  const isKit = (k: unknown): k is KitItem => typeof k === "string" && (KIT_ITEMS as readonly string[]).includes(k);
  room.on("case:hold", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const t: unknown = m?.tool;
    if (t === null || t === undefined || t === "") {
      if (isKit(p.held)) {
        p.held = "";
        p.heldAt = 0;
      }
      return;
    }
    if (!isKit(t)) return;
    if (p.busy.startsWith("drive:") || p.busy.startsWith("ride:")) return;
    if (p.gun) return say(p, "Put the gun away first.", "warn");
    const inv = invOf(p);
    if (!inv || count(inv, t) < 1) return say(p, `You haven't a ${t === "printkit" ? "fingerprint kit" : t}.`, "warn");
    if (room.transport?.hands(p)) return say(p, "Put the load down first.", "warn");
    p.held = t;
    p.heldAt = Date.now();
  });
  room.on("case:uv", (client, m) => {
    const p = ready(client);
    if (!p) return;
    if (m?.on) uv.add(p.sid);
    else uv.delete(p.sid);
    room.send(client, "case:uv", { on: uv.has(p.sid) });
  });

  // ── the scene (phase 3): a clue looked at with what's in the hand ──
  /** facing (x, y) within `cone` radians, as their torch points */
  const facing = (p: Player, x: number, y: number, cone: number) => {
    const a = Math.atan2(y - p.y, x - p.x);
    const f = byteToYaw(p.yaw);
    return Math.abs(Math.atan2(Math.sin(a - f), Math.cos(a - f))) <= cone;
  };
  room.on("case:look", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const c = run ? clueOf(run.def, String(m?.clue ?? "")) : null;
    if (!run || !c || run.found.includes(c.id) || p.level !== c.level) return;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d > CLUE_REACH[c.tool] + 0.4) return;
    if (c.tool === "magnifier" && p.held !== "magnifier")
      return say(p, "Too fine to make out — look closer, with the magnifier.", "warn");
    if (c.tool === "printkit" && p.held !== "printkit")
      return say(p, "Something here — dust it, with the fingerprint kit.", "warn");
    if (c.tool === "uv" && (!p.torch || !uv.has(p.sid) || !facing(p, c.x, c.y, 0.6)))
      return say(p, "Nothing to the eye. Something only another light would show.", "warn");
    run.found.push(c.id);
    room.send(client, "case:found", { clue: c.id, name: c.name, text: c.text });
    touched(run);
  });
  room.on("case:photo", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    if (!run || !Array.isArray(m?.clues)) return;
    let n = 0;
    for (const id of m.clues.slice(0, 12)) {
      const c = clueOf(run.def, String(id));
      if (!c || !run.found.includes(c.id) || run.photos.includes(c.id)) continue;
      if (c.level !== p.level || Math.hypot(c.x - p.x, c.y - p.y) > PHOTO_REACH) continue;
      run.photos.push(c.id);
      n++;
    }
    if (n) {
      say(p, n === 1 ? "Photographed: it's evidence now." : `Photographed ${n}: evidence now.`);
      touched(run);
    }
  });

  // ── interviews (F3a): a question asked, its answer judged ──
  const statement = (run: CaseRun, id: string) => {
    for (const pe of run.def.people) for (const s of pe.says) if (s.id === id) return { pe, s };
    return null;
  };
  const npcNear = (p: Player, key: string) => {
    if (key === "vortex") {
      for (const n of room.state.npcs.values())
        if (n.kind === "vortex" && n.level === p.level && Math.hypot(n.x - p.x, n.y - p.y) <= ASK_REACH) return true;
      return false;
    }
    const w = room.npcMind?.where(key);
    return !!w && w.level === p.level && Math.hypot(w.x - p.x, w.y - p.y) <= ASK_REACH;
  };
  room.on("case:ask", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const st = run ? statement(run, String(m?.id ?? "")) : null;
    if (!run || !st) return;
    if (run.heard.includes(st.s.id)) return;
    // (the client's told it already; a witness, in person)
    if (st.pe.role !== "client" && !npcNear(p, st.pe.npc))
      return say(p, `Find ${st.pe.name} and ask them in person.`, "warn");
    run.heard.push(st.s.id);
    if (st.pe.npc !== "vortex") room.npcMind?.sayLine(st.pe.npc, st.s.a[0]);
    touched(run);
  });
  room.on("case:judge", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const id = String(m?.id ?? "");
    const v = m?.v;
    if (!run || (v !== "truth" && v !== "doubt" && v !== "lie")) return;
    const st = statement(run, id);
    if (!st) return;
    const r = judge(run, id, v as Verdict, m?.proof ? String(m.proof) : undefined);
    if (r === "unheard") return;
    if (r === "judged") return say(p, "You've made up your mind on that one.", "warn");
    if (r === "proof") return say(p, "A lie needs proof — pick a clue you've found.", "warn");
    if (r) {
      say(p, v === "lie" ? `${st.pe.name} looks away. "…All right. I saw it go that way."` : "It fits.");
      if (v === "lie" && st.pe.npc !== "vortex") room.npcMind?.sayLine(st.pe.npc, "…All right. I saw it go that way.");
    } else say(p, `${st.pe.name} closes up. That got you nothing.`, "warn");
    touched(run);
  });

  // ── the board (F1.3c): pins, links, answers — mine, or the War Room wall's ──
  room.on("case:pin", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const id = String(m?.id ?? "");
    if (!run) return;
    if (m?.on) {
      if (!pinnable(run, id) || run.pins.includes(id) || run.pins.length >= 30) return;
      run.pins.push(id);
    } else {
      run.pins = run.pins.filter((q) => q !== id);
      for (const q of QUESTION_IDS) run.links[q] = (run.links[q] ?? []).filter((x) => x !== id);
    }
    touched(run);
  });
  room.on("case:link", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const q = m?.q as QuestionId;
    const id = String(m?.id ?? "");
    if (!run || !QUESTION_IDS.includes(q)) return;
    const now = run.links[q] ?? [];
    if (m?.on) {
      if (!run.pins.includes(id) || now.includes(id) || now.length >= 12) return;
      run.links[q] = [...now, id];
    } else run.links[q] = now.filter((x) => x !== id);
    touched(run);
  });
  room.on("case:answer", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const q = m?.q as QuestionId;
    if (!run || run.stage !== "open" || !QUESTION_IDS.includes(q)) return;
    const r = answer(run, q, String(m?.option ?? ""));
    if (r === "none" || r === "done") return;
    if (r === "linked") return say(p, "Not enough on the board for that yet — link what shows it.", "warn");
    if (r === "wrong") {
      say(p, "That doesn't hold up. (It'll cost you on the write-up.)", "warn");
      touched(run);
      return;
    }
    if (allAnswered(run)) found(run, Date.now());
    else say(p, "That's it.");
    touched(run);
  });
  room.on("case:wall", (client, m) => {
    const p = ready(client);
    if (!p) return;
    if (!inWarRoom(p)) return say(p, "The wall's in the War Room.", "warn");
    const run = runs.get(p.uid);
    if (m?.on) {
      if (!run) return say(p, "You've no case to put up.", "warn");
      wall = p.uid;
      say(p, "Your case is on the wall: detectives in here can work it with you.");
    } else if (wall === p.uid) wall = null;
    sendWall(true);
  });
  room.on("case:mine", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p) return;
    sendCase(p, true);
    const o = offers.get(p.uid);
    if (o)
      room.send(client, "case:offer", {
        id: o.def.id,
        title: o.def.title,
        brief: o.def.brief,
        client: o.def.client,
        until: o.until,
      });
    if (inWarRoom(p)) sendWall(true);
  });
  // (F6a: quitting the job: the case given up, the desk given back — admins keep theirs)
  room.on("jobs:quit", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot || m?.job !== "detective" || hired(p)) return;
    const run = runs.get(p.uid);
    if (run) close(run, false);
    if (p.desk && !p.admin) {
      p.desk = "";
      if (!config.offline)
        void api
          .desk(p.uid, [], false, true)
          .catch((e) => console.warn("[detective] desk back:", (e as Error).message));
    }
  });
  room.on("case:drop", (client) => {
    const p = ready(client);
    if (!p) return;
    const run = runs.get(p.uid);
    if (!run) return;
    close(run, false);
    nextOffer.set(p.uid, Date.now() + CASE.offerEveryMs);
    say(p, "Case given up. The taken will turn up on their own, shaken.");
  });

  // ── found: the creature out at its lair; faced (F1.2a) ──
  const found = (run: CaseRun, now: number) => {
    run.stage = "found";
    run.foundAt = now;
    const cr = CREATURES[run.def.creature.kind];
    for (const q of members(run))
      say(
        q,
        `Solved on paper: ${cr.name[0]} at ${run.def.creature.lair.name[0]}. Face it — ${cr.weak === "rhyme" ? "say its rhyme" : cr.weak === "beam" ? "burn it with the focused beam" : cr.weak === "uv" ? "hold the UV on it" : "light a flare by it"}, then shoot.`,
      );
    spawn(run, now);
  };
  const spawn = (run: CaseRun, now: number) => {
    if (outs.has(run.def.id)) return;
    const l = run.def.creature.lair;
    const cr = CREATURES[run.def.creature.kind];
    const body: CreatureBody = { x: l.x, y: l.y, yaw: 0, s: "lurk", at: now, sh: 100, hp: cr.hp, hitAt: 0, still: 0 };
    const wire = new Creature();
    Object.assign(wire, { id: `cr:${run.def.id}`, k: cr.kind, x: l.x, y: l.y, c: run.def.id, at: now });
    room.state.creatures.set(wire.id, wire);
    outs.set(run.def.id, { run, body, wire });
    viewsAt = 0;
  };
  const unspawn = (id: string) => {
    const o = outs.get(id);
    if (!o) return;
    for (const c of room.clients as WorldClient[]) if (c.view?.has(o.wire)) c.view.remove(o.wire);
    room.state.creatures.delete(o.wire.id);
    outs.delete(id);
  };
  /** The case ended: won (the taken back at the lair, the pay), or given up/lapsed (back at their place) */
  const close = (run: CaseRun, won: boolean) => {
    const l = run.def.creature.lair;
    for (const t of run.def.taken)
      room.npcMind?.giveBack(t.npc, won ? { level: l.level, x: l.x + 1.5, y: l.y + 1 } : null);
    unspawn(run.def.id);
    runs.delete(run.by);
    if (wall === run.by) {
      wall = null;
      sendWall(true);
    }
    const p = playerOf(run.by);
    if (p) sendCase(p, true);
    dirty();
  };
  const won = (run: CaseRun) => {
    run.stage = "won";
    run.wonAt = Date.now();
    const pay = payOf(run, true);
    const owner = playerOf(run.by);
    const saved = run.def.taken.map((t) => t.name);
    for (const q of members(run)) {
      const own = q.uid === run.by;
      const base = own ? pay : Math.round(pay * HELPER_PAY);
      const xp = own ? run.def.xp : Math.round(run.def.xp * HELPER_XP);
      if (hired(q)) void room.jobs?.done(q, "detective", base, xp, `case:${run.def.id}`);
      const c = clientOf(q);
      if (c) room.send(c, "case:won", { pay: base, truth: run.def.truth, saved });
    }
    if (!owner) console.warn(`[detective] ${run.def.id} won without its detective here`);
    close(run, true);
  };

  // ── God mode's cases (phase 5): admins write them ──
  const sendWritten = (p: Player) => {
    const c = clientOf(p);
    if (c) room.send(c, "case:written", written);
  };
  room.on("case:written", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (p?.admin) sendWritten(p);
  });
  room.on("case:write", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p?.admin) return;
    const w = parseWritten(m?.case);
    if (!w)
      return say(
        p,
        "That case is missing something: title, brief, the people, the lair, two decoys, five clues.",
        "warn",
      );
    if (w.taken === w.witness || w.taken === w.client)
      return say(p, "The taken can't be the witness or the client.", "warn");
    const d = writtenCase("check", w);
    if (!d) return say(p, "That case doesn't hold together.", "warn");
    if (!w.id || w.id === "w") w.id = `w${Date.now().toString(36)}`;
    const i = written.findIndex((q) => q.id === w.id);
    if (i >= 0) written[i] = w;
    else {
      if (written.length >= WRITTEN_MAX) return say(p, `At most ${WRITTEN_MAX} written cases.`, "warn");
      written.push(w);
    }
    dirty();
    say(p, `Case kept: ${w.title}${w.on ? " — the clients will bring it." : " (off)."}`);
    sendWritten(p);
  });
  room.on("case:unwrite", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p?.admin) return;
    written = written.filter((q) => q.id !== String(m?.id ?? ""));
    dirty();
    sendWritten(p);
  });

  // ── the rhyme (the hollow's weakness): said near it ──
  room.on("case:rhyme", (client) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const o = run ? outs.get(run.def.id) : undefined;
    if (!run || !o) return;
    const page = run.def.clues.find((c) => c.facts.includes("weak"));
    if (!page || !run.found.includes(page.id)) return say(p, "You don't know its rhyme.", "warn");
    if (Math.hypot(o.body.x - p.x, o.body.y - p.y) > CASE.rhymeR) return say(p, "It's too far to hear you.", "warn");
    for (const q of players())
      if (q.level === 0 && Math.hypot(q.x - p.x, q.y - p.y) < 25)
        say(q, `${p.name}: "${RHYMES[run.def.creature.kind][0]}"`);
    if (CREATURES[run.def.creature.kind].weak === "rhyme") o.body.still = Date.now() + CASE.rhymeMs;
  });

  // ── each tick: offers, the creatures, views, the agency's arrivals, lapses ──
  const burning = (o: Out, now: number) => {
    const w = CREATURES[o.run.def.creature.kind].weak;
    if (w === "rhyme") return now < o.body.still;
    if (w === "flare") {
      for (const f of room.state.flares.values())
        if (f.level === 0 && now < f.until && Math.hypot(f.x - o.body.x, f.y - o.body.y) <= CASE.flareR) return true;
      return false;
    }
    for (const q of players()) {
      if (q.level !== 0 || q.hp <= 0) continue;
      const d = Math.hypot(q.x - o.body.x, q.y - o.body.y);
      if (w === "beam" && q.focused && d <= 16 && facing(q, o.body.x, o.body.y, 0.3)) return true;
      if (w === "uv" && q.torch && uv.has(q.sid) && d <= 10 && facing(q, o.body.x, o.body.y, 0.45)) return true;
    }
    return false;
  };
  const creaturesTick = (dt: number, now: number) => {
    for (const o of outs.values()) {
      const def = CREATURES[o.run.def.creature.kind];
      const prey = members(o.run)
        .filter((q) => q.level === 0 && q.hp > 0 && !q.downAt)
        .map((q) => ({ id: q.sid, x: q.x, y: q.y }));
      const hit = creatureStep(o.body, def, o.run.def.creature.lair, prey, burning(o, now), dt, now);
      if (hit) {
        room.survival?.hurt(hit, def.hit);
        const c = room.clients.getById(hit) as WorldClient | undefined;
        if (c) room.send(c, "dark:hit", { id: o.wire.id, n: def.hit, shot: false });
        o.wire.hitAt = now;
      }
      const w = o.wire;
      w.x = o.body.x;
      w.y = o.body.y;
      w.yaw = faceByte(Math.cos(o.body.yaw), Math.sin(o.body.yaw), w.yaw);
      const s = CREATURE_STATES.indexOf(o.body.s);
      if (w.s !== s) {
        w.s = s;
        w.at = now;
      }
      w.sh = Math.round(o.body.sh);
      w.hp = Math.round((o.body.hp / def.hp) * 100);
    }
  };
  const viewsTick = () => {
    for (const c of room.clients as WorldClient[]) {
      const p = room.state.players.get(c.sessionId);
      if (!p) continue;
      for (const o of outs.values()) {
        const mine = o.run.by === p.uid || o.run.helpers.includes(p.uid);
        const near = p.level === 0 && Math.hypot(p.x - o.body.x, p.y - o.body.y) <= VIEW_R;
        const want = mine || near;
        c.view ??= new StateView();
        const has = c.view.has(o.wire);
        if (want && !has) c.view.add(o.wire);
        else if (!want && has) c.view.remove(o.wire);
      }
    }
  };
  const slowTick = (now: number) => {
    // (the fixed spots made with the boot's other work, not on a detective's first case)
    fixed ??= fixedSpots();
    // offers to detectives on duty with none
    for (const p of players()) {
      if (!onDuty(p)) {
        nextOffer.delete(p.uid);
        if (offers.has(p.uid)) clearOffer(p);
        if (isKit(p.held) && !hired(p)) p.held = "";
        continue;
      }
      // (F5a: on duty, the HQ's their arrival — once, just come in)
      if (!arrived.has(p.uid)) {
        arrived.add(p.uid);
        const home = room.homeSpot();
        const fresh = p.level === 0 && Math.hypot(p.x - CITY_ARRIVAL.x, p.y - CITY_ARRIVAL.y) < 6;
        if (fresh) {
          const c = clientOf(p);
          const at = room.hqArrival(p);
          if (c && at.level === home.level) room.moveTo(c, p, at);
        }
      }
      // (F6a: a desk theirs, given on hiring)
      if (!p.desk && !config.offline) void giveDesk(p);
      const o = offers.get(p.uid);
      if (o && now >= o.until) {
        clearOffer(p);
        nextOffer.set(p.uid, now + CASE.offerEveryMs);
        continue;
      }
      if (runs.has(p.uid) || o) continue;
      if (!nextOffer.has(p.uid)) nextOffer.set(p.uid, now + firstOfferMs());
      if (now >= (nextOffer.get(p.uid) ?? 0)) offerTo(p, now);
    }
    // the kit held but gone from the pack: put away
    for (const q of players()) {
      if (!isKit(q.held)) continue;
      const inv = invOf(q);
      if (inv && count(inv, q.held) < 1) {
        q.held = "";
        q.heldAt = 0;
      }
    }
    // the taken kept out of sight (a restart brings their lives back); lapses (a day: they come back on their own)
    for (const run of [...runs.values()]) {
      if (now - run.at > CASE.lapseMs && run.stage !== "won") {
        const p = playerOf(run.by);
        if (p) say(p, `Too late: ${run.def.title[0]} — the taken turned up on their own.`, "warn");
        close(run, false);
        continue;
      }
      for (const t of run.def.taken) room.npcMind?.take(t.npc);
      if (run.stage === "found" && !outs.has(run.def.id)) spawn(run, now);
    }
    // the wall: whoever's in the War Room
    sendWall();
  };
  const desking = new Set<number>();
  const giveDesk = async (p: Player) => {
    if (desking.has(p.uid) || !hired(p)) return;
    desking.add(p.uid);
    try {
      const seats = [...room.state.objects.values()].filter((o) => {
        try {
          return JSON.parse(o.props || "{}").desk;
        } catch {
          return false;
        }
      });
      const free = seats
        .filter((o) => {
          try {
            return JSON.parse(o.props || "{}").ownerId == null;
          } catch {
            return false;
          }
        })
        .map((o) => o.id);
      const r = await api.desk(p.uid, free, true);
      if (r.desk && room.state.objects.get(r.desk) && room.state.players.get(p.sid) === p) {
        p.desk = r.desk;
        say(p, "A desk is yours at the agency (My desk).");
      }
    } catch (e) {
      console.warn("[detective] desk:", (e as Error).message);
    }
  };

  room.cases = {
    shoot(ray, range, damage, by, now) {
      let best: { o: Out; t: number; head: boolean; z: number } | null = null;
      for (const o of outs.values()) {
        const def = CREATURES[o.run.def.creature.kind];
        const z = heightAt(o.body.x, o.body.y);
        const t = rayMeets(ray, o.body.x, o.body.y, z, range, 0.4, def.h);
        if (t !== null && (!best || t < best.t)) {
          const hz = ray.z + Math.sin(ray.pitch) * t;
          best = { o, t, head: hz > z + def.h * 0.8, z };
        }
      }
      if (!best) return null;
      const { o, t, head } = best;
      const kind = creatureShot(o.body, damage(t, head));
      void by;
      void now;
      if (kind === "killed") {
        o.wire.hp = 0;
        o.wire.s = CREATURE_STATES.indexOf("gone");
        const run = o.run;
        setTimeout(() => {
          if (runs.get(run.by) === run) won(run);
        }, 1500);
      }
      return { id: o.wire.id, kind, head, x: o.body.x, y: o.body.y, z: best.z + 1, t };
    },
    lets(p, area) {
      return agencyLets(area, { uid: p.uid, admin: p.admin, jobs: p.jobs });
    },
    runs: () => [...runs.values()],
  };

  return {
    tick(dt, now) {
      if (outs.size) creaturesTick(dt, now);
      if (now - viewsAt >= 500) {
        viewsAt = now;
        if (outs.size) viewsTick();
      }
      if (now - slowAt >= 1000) {
        slowAt = now;
        slowTick(now);
      }
      if (saveAt && now >= saveAt) save();
    },
    join(client) {
      const p = room.state.players.get(client.sessionId);
      if (!p) return;
      if (runs.has(p.uid)) sendCase(p, true);
      room.send(client, "case:uv", { on: false });
    },
    leave(client, p) {
      uv.delete(client.sessionId);
      wallSent.delete(client.sessionId);
      offers.delete(p.uid);
      nextOffer.delete(p.uid);
      arrived.delete(p.uid);
      sent.delete(p.uid);
      if (isKit(p.held)) p.held = "";
      for (const run of runs.values()) run.helpers = run.helpers.filter((u) => u !== p.uid);
    },
    dispose() {
      if (saveAt) save();
      for (const id of [...outs.keys()]) unspawn(id);
      room.cases = null;
    },
  };
});
