import { StateView } from "@colyseus/schema";
import type { ServerMessages } from "@yutopia/shared";
import { ANIMALS, isAnimalKind } from "@yutopia/shared/animals/species";
import { denAt } from "@yutopia/shared/case-den";
import {
  agencyLets,
  allAnswered,
  answer,
  approachBand,
  approachSign,
  bearingOf,
  CASE,
  CAUGHT,
  type CaseDef,
  type CaseKind,
  type CaseRun,
  type CaseView,
  type CaseWorld,
  CLUE_REACH,
  CREATURE_STATES,
  CREATURES,
  type CreatureBody,
  type CreatureKind,
  canvass,
  clientLast,
  clueOf,
  conclude,
  creatureShot,
  creatureStep,
  DET_RANK,
  de,
  em,
  FIGHT,
  generateCase,
  gradeOf,
  ISSUE,
  isMet,
  judge,
  KIND_RANK,
  KIT_ITEMS,
  type KitItem,
  kindsFor,
  type L,
  lairOf,
  liftClean,
  NIGHTS,
  NOTHING,
  newRun,
  notices,
  offerAsks,
  POWDER,
  parseWritten,
  paySaved,
  payWon,
  pinnable,
  placeName,
  QUESTION_IDS,
  type QuestionId,
  RHYMES,
  reopen,
  rng,
  SENIOR_KIT,
  type Spot,
  strikeAgain,
  TOWN_TALK,
  theoryOf,
  theoryRight,
  toolsFor,
  trailNext,
  trailStretches,
  UV_CELLS_MS,
  unpin,
  type Verdict,
  viewOf,
  WAR_ROOM,
  type Weakness,
  WRITTEN_MAX,
  WRONG_BURN,
  type WrittenCase,
  warnWritten,
  weakOf,
  writtenCase,
  xpWon,
} from "@yutopia/shared/cases";
import { type Ray, rayMeets } from "@yutopia/shared/dark";
import { BUILDINGS, CHUNK, heightAt, LAMPS, POND, treesIn, waterAt } from "@yutopia/shared/grounds";
import { addStack, addWeapon, count, takeStack, takeWeapon } from "@yutopia/shared/inventory";
import { CITY_ARRIVAL, JOBS, rankOf } from "@yutopia/shared/jobs";
import { byteToYaw, faceByte } from "@yutopia/shared/move";
import { biOf } from "@yutopia/shared/npc";
import { bi } from "@yutopia/shared/say";
import { api } from "../api.ts";
import { config } from "../config.ts";
import { jobText } from "../job-texts.ts";
import { Creature, type Player } from "../schema.ts";
import type { WorldClient, WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";
import { placeOf } from "./jobs.ts";
import { physicsOf } from "./physics.ts";

// The detective's work (docs/plan/149-detective.md, made fair and finished in plan 155; shared cases.ts the rules):
// the agency (F5a: the HQ's rooms for detectives on duty; F6a: desks theirs), the clients (the office's NPCs walking
// up, Vortex — F1) with cases generated from the town and the dark or written in God mode, the kit at the reception
// (F4a), the scene's clues (found with the right thing in the hand; dusted where others near see the powder),
// interviews (F3a: the witness stops, faces you and acts it — a lie pressed again once at a cost, plan 155 F2a), the
// board (the Mind Place, the War Room's wall — F1.3c), the weakness's tool handed over once it's named (plan 155 F7a),
// the taken held at the creature's lair (F7a: never dead; plan 155 F6b: freed by hand), the creature faced (F1.2a; its
// tells, its flight, its weakness its way) — then the closed case kept to be read, graded, and paid by its grade.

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
  /** (plan 172 phase 2) the creatures' files each detective has read (uid → kinds) */
  read?: Record<number, CreatureKind[]>;
}
interface Out {
  run: CaseRun;
  body: CreatureBody;
  wire: Creature;
  /** (plan 155) when its rhyme last stilled it */
  rhymeAt: number;
  /** (plan 172 phase 10) since when every detective's been far off it (0: someone's near, or no fight yet) */
  awayAt: number;
  /** (plan 172 phase 9) a verse being read at it (by whom, since); the wrong verse's thinning till */
  reading?: { sid: string; at: number };
  rhymed?: number;
  /** (phase 9, the rest) the Shadowed's false twin (till when); the beam was on it last tick; its voice last thrown */
  twin?: { body: CreatureBody; wire: Creature; until: number };
  twinned?: boolean;
  beamOn?: boolean;
  voiceAt?: number;
  /** (the second phases) its stare last sent; the Drowned's lair flooded; the Moth's taken the light */
  stareAt?: number;
  flooded?: boolean;
  dimmed?: boolean;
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
/** (plan 172 phase 5) how near the creature for its photograph */
const SHOT_REACH = 25;
const VIEW_R = 45;
const HELPER_PAY = 0.25;
const HELPER_XP = 0.3;
/** (plan 155) a witness stood still, facing, acting their answer this long (ms); others see a clue dusted within (m) */
const ACT_MS = 7000;
const DUST_SEEN = 30;
const FLARES = 3;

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
const KIT_NAME: Record<KitItem, L> = {
  magnifier: ["magnifier", "a lupa"],
  printkit: ["fingerprint kit", "o kit de digitais"],
  meter: ["cold meter", "o medidor de frio"],
  recorder: ["recorder", "o gravador"],
};
const HOW_TO_FACE: Record<string, L> = {
  rhyme: ["say its rhyme by it (E)", "diga a cantiga perto dele (E)"],
  beam: ["burn it with the focused beam", "queime-o com o facho focado"],
  uv: ["hold the UV on her", "segure o UV nela"],
  flare: ["light a flare near it — it's drawn to them", "acenda um sinalizador perto — ela é atraída"],
};

registerFeature((room: WorldRoom) => {
  const runs = new Map<number, CaseRun>(); // by its detective's uid
  const offers = new Map<number, Offer>();
  const nextOffer = new Map<number, number>();
  const declined = new Map<number, number>();
  let noticeAt = 0;
  const atTable = new Set<string>();
  const read = new Map<number, CreatureKind[]>();
  const outs = new Map<string, Out>(); // by case id
  const uv = new Set<string>(); // sessions with the torch's UV on
  const sent = new Map<number, string>(); // what each detective was last sent of their case
  const wallSent = new Map<string, string>();
  const arrived = new Set<number>();
  const toolsGiven = new Set<string>(); // `${case}:${uid}`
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
  /** a toast in both languages (plan 150 F6a) */
  const say = (p: Player, m: { text: string; pt?: string }, tone?: "warn") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", tone ? { ...m, tone } : m);
  };
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot && p.hp > 0 && !p.downAt ? p : null;
  };
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "detective");
  const hired = (p: Player) => !!room.jobs?.of(p.uid).some((j) => j.job === "detective" && j.hired);
  const invOf = (p: Player) => room.survival?.inventory(p.sid) ?? null;
  // (plan 172 phase 15) the rank (1–5; admins the top) — `YUTOPIA_DETECTIVE_RANKS=off`: everything from the start
  const rankNow = (p: Player) =>
    p.admin ? 5 : rankOf(room.jobs?.of(p.uid).find((j) => j.job === "detective")?.xp ?? 0);
  const gate = (rank: number) => (process.env.YUTOPIA_DETECTIVE_RANKS === "off" ? 1 : rank);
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
    for (const [uid, ks] of Object.entries(r.read ?? {}))
      if (Array.isArray(ks))
        read.set(
          Number(uid),
          ks.filter((k) => k in CREATURES),
        );
  }
  const save = () => {
    saveAt = 0;
    const rec: Saved = { v: 1, runs: [...runs.values()], written, seq, read: Object.fromEntries(read) };
    if (!config.offline)
      void api.putDetective(rec).catch((e) => console.warn("[detective] save:", (e as Error).message));
  };

  // ── sending ──
  /** (plan 155) the case as seen, with where its people are now (rounded: not resent for every step) and their day */
  const seen = (run: CaseRun, to?: number): CaseView => {
    // (plan 172 phase 6: the map table's places only while they stand in the Tracking Room)
    const who = playerOf(to ?? run.by);
    const v = viewOf(run, read.get(to ?? run.by) ?? [], !!who && who.level === room.home && who.area === "tracking");
    for (const pe of v.people) {
      if (pe.npc === "vortex") continue;
      const w = room.npcMind?.where(pe.npc);
      if (!w || w.level < -100) continue;
      const def = room.cast.get(pe.npc);
      const lf = room.npcMind?.people().find((q) => q.key === pe.npc);
      const work = lf?.work ? nameOf(lf.work) : "";
      const b = def?.behaviour;
      const till = b && b.hours === "shift" ? Math.round(b.to) % 24 : null;
      const wn = work ? placeName(work) : null;
      const usual: L | undefined = wn
        ? [
            `Usually at ${wn[0]}${till !== null ? ` till ${till}:00` : ""}`,
            `Costuma estar ${em(wn[1])}${till !== null ? ` até as ${till}h` : ""}`,
          ]
        : lf?.home
          ? [
              `Usually about ${placeName(nameOf(lf.home))[0]}`,
              `Costuma estar perto ${de(placeName(nameOf(lf.home))[1])}`,
            ]
          : undefined;
      pe.at = {
        x: Math.round(w.x / 8) * 8,
        y: Math.round(w.y / 8) * 8,
        level: w.level,
        ...(usual ? { usual } : {}),
      };
    }
    // (plan 172 phase 4) the canvass: where there's still someone worth asking — a place each, no names
    if (run.stage === "open") {
      const at: L[] = [];
      for (const pe of run.def.people) {
        if (isMet(run, pe)) continue;
        const lf = room.npcMind?.people().find((q) => q.key === pe.npc);
        const pl = lf?.work ? placeName(nameOf(lf.work)) : lf?.home ? placeName(nameOf(lf.home)) : null;
        if (pl && !at.some((q) => q[0] === pl[0])) at.push(pl);
      }
      if (at.length) v.canvass = at.sort((a, b) => a[0].localeCompare(b[0]));
    }
    return v;
  };
  const sendCase = (p: Player, force = false) => {
    const run = runs.get(p.uid);
    const v = run ? seen(run) : null;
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
    const v = run ? seen(run) : null;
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
  const sendUvs = () => room.broadcastMsg("case:uvs", { sids: [...uv] });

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
    return { x: out[0], y: out[1], name: placeName(b.name) };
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
        // (plan 172: their real shift — an alibi can be held against it)
        ...(() => {
          const b = room.cast.get(q.key)?.behaviour;
          return q.work && b && b.hours === "shift" ? { shift: { from: b.from, to: b.to } } : {};
        })(),
      }));
    const office = all.filter((q) => !q.taken && q.level === room.home).map((q) => ({ npc: q.key, name: q.name }));
    fixed ??= fixedSpots();
    // (plan 155: the campus wood's nests named by their side of it, not numbered)
    const camp = (room.dark?.campusNests() ?? []).filter((n) => fits(n.x, n.z));
    const mid = camp.length
      ? { x: camp.reduce((s, n) => s + n.x, 0) / camp.length, y: camp.reduce((s, n) => s + n.z, 0) / camp.length }
      : { x: 0, y: 0 };
    const nests: Spot[] = [];
    for (const n of camp) {
      const d = bearingOf(n.x - mid.x, n.z - mid.y);
      const name: L = [`the campus wood's ${d[0]} side`, `o lado ${d[1]} da mata do campus`];
      if (nests.some((q) => q.name[0] === name[0])) continue;
      nests.push({ x: Math.round(n.x), y: Math.round(n.z), name });
      if (nests.length >= 6) break;
    }
    const herds: Spot[] = [];
    const c = CITY_ARRIVAL;
    for (const a of room.state.animals.values()) {
      if (herds.some((h) => Math.hypot(h.x - a.x, h.y - a.y) < 60)) continue;
      if (!fits(a.x, a.y)) continue;
      const d = bearingOf(a.x - c.x, a.y - c.y);
      const lab = isAnimalKind(a.k) ? ANIMALS[a.k].label[0].toLowerCase() : "animals'";
      const name: L = [`the ${lab} pasture ${d[0]} of town`, `o pasto a ${d[1]} da cidade`];
      if (herds.some((h) => h.name[1] === name[1])) continue;
      herds.push({ x: Math.round(a.x), y: Math.round(a.y), name });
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
      const pn = best ? placeName(best) : null;
      if (pn && by && !lamps.some((q) => q.name[0].endsWith(pn[0])))
        lamps.push({ x: l.x + by[0], y: l.z + by[1], name: [`the lamps by ${pn[0]}`, `os postes perto ${de(pn[1])}`] });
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
      (d) => [`the woods ${d[0]} of town`, `a mata a ${d[1]} da cidade`],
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
  const makeCase = (now: number, rank = 5): CaseDef | null => {
    // (a case offered and not yet answered holds its people too — two detectives never get the same taken)
    const busy = new Set(
      [...[...runs.values()].map((r) => r.def), ...[...offers.values()].map((o) => o.def)].flatMap((d) => [
        ...d.taken.map((t) => t.npc),
        ...d.people.map((p) => p.npc),
      ]),
    );
    const peopleNow = new Set((room.npcMind?.people() ?? []).map((q) => q.key));
    const fresh = written.filter(
      (w) =>
        w.on &&
        rank >= gate(KIND_RANK.written) &&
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
    // (plan 172 phase 15: the kinds their rank is brought; Vortex's from Senior)
    world.vortex = rank >= gate(DET_RANK.senior);
    world.senior = rank >= gate(DET_RANK.senior);
    world.uv = rank >= gate(DET_RANK.uv);
    const kinds = kindsFor(world).filter((k) => rank >= gate(KIND_RANK[k]));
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

  // ── offers (phase 2): the office's NPCs walk up; Vortex walks up with his (plan 155); else by phone ──
  const offerTo = (p: Player, now: number) => {
    const def = makeCase(now, rankNow(p));
    if (!def) {
      nextOffer.set(p.uid, now + CASE.offerEveryMs);
      return;
    }
    const until = now + CASE.offerWaitMs;
    offers.set(p.uid, { def, until });
    const cl = def.client;
    if (cl.npc === "vortex") room.vortex?.seek?.(p, 25_000);
    else if (p.level === room.home && room.npcMind?.come(cl.npc, { level: p.level, x: p.x, y: p.y }, 20_000))
      room.npcMind.sayLine(
        cl.npc,
        biOf({
          en: `${p.name}? I need a detective. ${def.title[0]}.`,
          pt: `${p.name}? Preciso de um detetive. ${def.title[1]}.`,
        }),
      );
    const c = clientOf(p);
    if (c)
      room.send(c, "case:offer", {
        id: def.id,
        title: def.title,
        brief: def.brief,
        client: cl,
        until,
        asks: offerAsks(def),
      });
  };
  // (plan 172 phase 12) asked before it's taken: the client says it (and the offer waits a little longer)
  room.on("case:offer:ask", (client, m) => {
    const p = ready(client);
    const o = p ? offers.get(p.uid) : null;
    if (!p || !o) return;
    const a = offerAsks(o.def)[Number(m?.n)];
    if (!a) return;
    if (o.def.client.npc !== "vortex") room.npcMind?.sayLine(o.def.client.npc, biOf({ en: a.a[0], pt: a.a[1] }));
  });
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
    if (!m?.accept) {
      // (plan 172 phase 15: a Chief has the pick — the next comes at once; phase 12: declined twice, it's noted)
      if (rankNow(p) >= gate(DET_RANK.chief)) nextOffer.set(p.uid, now + 3000);
      const n = (declined.get(p.uid) ?? 0) + 1;
      declined.set(p.uid, n);
      return say(
        p,
        n >= 2
          ? bi(
              "Turned down — the second running. The agency's noted it.",
              "Recusado — o segundo seguido. A agência anotou.",
            )
          : bi("Turned it down. Another will come.", "Recusado. Outro virá."),
        n >= 2 ? "warn" : undefined,
      );
    }
    declined.delete(p.uid);
    const old = runs.get(p.uid);
    if (old && old.stage !== "won") return say(p, bi("You've a case already.", "Você já tem um caso."), "warn");
    // (the last one closed, read or not: filed)
    if (old) close(old);
    const run = newRun(o.def, p.uid, p.name, now);
    runs.set(p.uid, run);
    for (const t of o.def.taken) room.npcMind?.take(t.npc);
    // (the client's own words are in the notebook already: heard)
    for (const pe of o.def.people) if (pe.role === "client") for (const s of pe.says) run.heard.push(s.id);
    say(
      p,
      bi(
        `Case taken: ${o.def.title[0]}. Find the scene — the clues chime when you're near.`,
        `Caso aceito: ${o.def.title[1]}. Vá à cena — as pistas tocam quando você está perto.`,
      ),
    );
    // (plan 173: the client's text — their words on the phone, in their own name)
    const hirer = o.def.people.find((pe) => pe.role === "client");
    const said = hirer?.says[0];
    if (hirer && said) jobText(p.uid, "client", said.a[0], said.a[1], { name: hirer.name.split(" ")[0] });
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
    if (!onDuty(p))
      return say(p, bi("Go on duty at the reception first.", "Entre em serviço na recepção primeiro."), "warn");
    const inv = invOf(p);
    if (!inv) return;
    // (plan 172 phase 15: the meter and the recorder from Senior)
    const senior = rankNow(p) >= gate(DET_RANK.senior);
    const lack = KIT_ITEMS.filter((t) => count(inv, t) < 1 && (senior || !SENIOR_KIT.includes(t)));
    // (plan 172 phase 1: fresh cells for the UV with it)
    const flat = (cells.get(p.uid) ?? UV_CELLS_MS) < UV_CELLS_MS * 0.5;
    cells.delete(p.uid);
    if (!lack.length)
      return say(
        p,
        flat
          ? bi("Fresh cells for the UV.", "Células novas para o UV.")
          : bi("You've the whole kit.", "Você já tem o kit todo."),
      );
    for (const t of lack) {
      const got = room.survival?.gift(p.sid, [{ id: t, n: 1 }]) ?? [];
      if (!got.some((g) => g.id === t && g.n > 0)) room.survival?.drop(t, 1, p.x, p.y, p.level, 0, p.uid);
    }
    const en = lack.map((t) => KIT_NAME[t][0]).join(", ");
    const pt = lack.map((t) => KIT_NAME[t][1]).join(", ");
    say(p, bi(`Took the ${en}. The UV's on your torch (U).`, `Você pegou ${pt}. O UV fica na sua lanterna (U).`));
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
    if (p.gun) return say(p, bi("Put the gun away first.", "Guarde a arma primeiro."), "warn");
    const inv = invOf(p);
    if (!inv || count(inv, t) < 1)
      return say(p, bi(`You haven't the ${KIT_NAME[t][0]}.`, `Você não tem ${KIT_NAME[t][1]}.`), "warn");
    if (room.transport?.hands(p)) return say(p, bi("Put the load down first.", "Largue a carga primeiro."), "warn");
    p.held = t;
    p.heldAt = Date.now();
  });
  room.on("case:uv", (client, m) => {
    const p = ready(client);
    if (!p) return;
    // (plan 172 phase 15: the UV's an Investigator's)
    if (m?.on && (cells.get(p.uid) ?? UV_CELLS_MS) <= 0)
      return say(
        p,
        bi(
          "The UV's cells are flat. Spares at the agency's reception.",
          "As células do UV acabaram. Há reservas na recepção da agência.",
        ),
        "warn",
      );
    if (m?.on && rankNow(p) < gate(DET_RANK.uv))
      return say(
        p,
        bi("The UV's issued from Investigator (rank 2).", "O UV é entregue a partir de Investigador (patente 2)."),
        "warn",
      );
    const was = uv.has(p.sid);
    if (m?.on) uv.add(p.sid);
    else uv.delete(p.sid);
    room.send(client, "case:uv", { on: uv.has(p.sid) });
    if (was !== uv.has(p.sid)) sendUvs();
  });

  // ── the scene (phase 3): a clue looked at with what's in the hand ──
  /** facing (x, y) within `cone` radians, as their torch points */
  const facing = (p: Player, x: number, y: number, cone: number) => {
    const a = Math.atan2(y - p.y, x - p.x);
    const f = byteToYaw(p.yaw);
    return Math.abs(Math.atan2(Math.sin(a - f), Math.cos(a - f))) <= cone;
  };
  /** (plan 172 phase 18) The detective's own acts, seen by everyone: shared JOB_ACT_MS their lengths */
  const acts = (p: Player, what: string) => {
    p.act = what;
    p.actAt = Date.now();
    p.actWith = "";
  };
  room.on("case:look", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const c = run ? clueOf(run.def, String(m?.clue ?? "")) : null;
    if (!run || !c || run.found.includes(c.id) || p.level !== c.level) return;
    // (plan 172 phase 1: only what's caught the eye can be worked — an id tried blind is nothing)
    if (!(run.noticed ?? []).includes(c.id)) return;
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d > CLUE_REACH[c.tool] + 0.4) return;
    // (plan 172 phase 19: what it's like, never the tool for it)
    if (c.tool === "magnifier" && p.held !== "magnifier")
      return say(p, bi("Too fine for the bare eye.", "Fino demais para o olho."), "warn");
    if (c.tool === "printkit" && p.held !== "printkit")
      return say(p, bi("Smooth, and touched — nothing shows.", "Liso, e tocado — nada aparece."), "warn");
    if (c.tool === "meter" && p.held !== "meter")
      return say(p, bi("The air's wrong here — nothing to see.", "O ar está errado aqui — nada a ver."), "warn");
    if (c.tool === "recorder" && p.held !== "recorder")
      return say(
        p,
        bi("A hush here, as if something were listening.", "Um silêncio aqui, como se algo escutasse."),
        "warn",
      );
    if (c.tool === "uv" && (!p.torch || !uv.has(p.sid) || !facing(p, c.x, c.y, 0.6)))
      return say(
        p,
        bi(
          "Nothing to the eye. Something only another light would show.",
          "Nada a olho nu. Algo que só outra luz mostraria.",
        ),
        "warn",
      );
    // (plan 172 phase 1) the powder: too little or too much — a partial lift, a weaker card
    const ms = Number(m?.ms);
    const partial = c.tool === "printkit" && Number.isFinite(ms) && !liftClean(ms);
    if (partial) run.partial = [...(run.partial ?? []), c.id];
    run.found.push(c.id);
    // (plan 172 phase 18: bent to it, the hand out — the glass to the eye when that's what's held)
    acts(p, "case-look");
    room.send(client, "case:found", {
      clue: c.id,
      name: c.name,
      text: partial
        ? [
            `A partial lift — ${ms < POWDER.min ? "too little powder" : "the powder's clogged it"}. ${c.text[0]}`,
            `Um levantamento parcial — ${ms < POWDER.min ? "pó de menos" : "o pó empastou"}. ${c.text[1]}`,
          ]
        : c.text,
    });
    touched(run);
  });
  /** (plan 172 phase 1, F3a) The search: a few times a second, what each detective on a case has caught sight of —
   *  by their place, the way they face, the light, the UV and what they hold. The client's never told where an
   *  unfound thing is before this. */
  const noticeTick = () => {
    const day = room.state.hour >= 7 && room.state.hour < 18;
    for (const run of new Set(runs.values())) {
      if (run.stage === "won" || run.stage === "lapsed") continue;
      // (phase 3: a trail's stretch is there to be seen only once the one before it's been found)
      const nextT = trailNext(run);
      const left = run.def.clues.filter(
        (c) => !run.found.includes(c.id) && !(run.noticed ?? []).includes(c.id) && (!c.trail || c.id === nextT),
      );
      if (!left.length) continue;
      let any = false;
      for (const q of members(run)) {
        if (q.downAt || q.busy.startsWith("drive:") || q.busy.startsWith("ride:")) continue;
        const who = { x: q.x, y: q.y, level: q.level, yaw: byteToYaw(q.yaw) };
        const st = { lit: day || q.torch, uv: q.torch && uv.has(q.sid), held: q.held };
        for (const c of left) {
          if ((run.noticed ?? []).includes(c.id) || !notices(c, who, st)) continue;
          run.noticed = [...(run.noticed ?? []), c.id];
          any = true;
          const cc = clientOf(q);
          if (cc) room.send(cc, "case:notice", { clue: c.id });
        }
      }
      if (any) touched(run);
    }
  };
  /** (phase 1) the UV's cells: ten minutes of light a set — spares with the kit, at the reception */
  const cells = new Map<number, number>();
  const cellsTick = (dtMs: number) => {
    for (const sid of [...uv]) {
      const q = room.state.players.get(sid);
      if (!q?.torch) continue;
      const left = (cells.get(q.uid) ?? UV_CELLS_MS) - dtMs;
      cells.set(q.uid, left);
      if (left > 0) continue;
      uv.delete(sid);
      const cc = clientOf(q);
      if (cc) room.send(cc, "case:uv", { on: false });
      sendUvs();
      say(
        q,
        bi(
          "The UV's cells are flat. Spares at the agency's reception.",
          "As células do UV acabaram. Há reservas na recepção da agência.",
        ),
        "warn",
      );
    }
  };
  // (plan 155) the powder's puff, seen by whoever's near the one dusting
  room.on("case:dust", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "printkit") return;
    const run = caseFor(p);
    const c = run ? clueOf(run.def, String(m?.clue ?? "")) : null;
    if (!c || c.level !== p.level || Math.hypot(p.x - c.x, p.y - c.y) > CLUE_REACH.printkit + 0.6) return;
    acts(p, "case-dust");
    for (const q of players()) {
      if (q === p || q.level !== p.level || Math.hypot(q.x - p.x, q.y - p.y) > DUST_SEEN) continue;
      const qc = clientOf(q);
      if (qc) room.send(qc, "case:dusted", { x: c.x, y: c.y, z: c.z, level: c.level });
    }
  });
  room.on("case:photo", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    if (!run || !Array.isArray(m?.clues)) return;
    let n = 0;
    // (plan 172 phase 5: one clue a shot)
    for (const id of m.clues.slice(0, 1)) {
      const c = clueOf(run.def, String(id));
      if (!c || !run.found.includes(c.id) || run.photos.includes(c.id)) continue;
      if (c.level !== p.level || Math.hypot(c.x - p.x, c.y - p.y) > PHOTO_REACH) continue;
      run.photos.push(c.id);
      n++;
    }
    if (n) {
      say(
        p,
        n === 1
          ? bi("Photographed: it's evidence now.", "Fotografada: agora é prova.")
          : bi(`Photographed ${n}: evidence now.`, `${n} fotografadas: agora são provas.`),
      );
      touched(run);
    }
  });

  // ── interviews (F3a): a question asked, its answer judged — the witness stops, faces you, acts it (plan 155) ──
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
  /** (plan 155) a witness acts it: faces you to talk, shrugs, looks away (a lie's tell) — still, a few seconds */
  const act = (key: string, p: Player, how: "talk" | "shrug" | "away" | "frown") => {
    if (key === "vortex") return;
    const w = room.npcMind?.where(key);
    if (!w) return;
    const fx = how === "away" ? w.x - (p.x - w.x) : p.x;
    const fy = how === "away" ? w.y - (p.y - w.y) : p.y;
    room.npcMind?.handsUp(key, ACT_MS, fx, fy, how === "talk" ? "chat" : how === "shrug" ? "shrug" : "frown");
  };
  const hashOf = (t: string) => {
    let h = 2166136261;
    for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  // (plan 172 phase 4) the canvass: anyone of the town, beside them — most saw nothing and say so; the people of
  // the case come into the notebook with what they'll be asked
  room.on("case:canvass", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const key = String(m?.npc ?? "");
    // (the rest) it's over: the client told, in person — what they say is how it went
    if (run && run.stage === "won" && !run.told && key !== "vortex" && run.def.client.npc === key && npcNear(p, key)) {
      run.told = true;
      const l = clientLast(run);
      room.npcMind?.sayLine(key, biOf({ en: l[0], pt: l[1] }));
      act(key, p, run.def.taken.length && !run.freed ? "frown" : "talk");
      touched(run);
      return;
    }
    if (!run || run.stage !== "open" || key === "vortex" || !room.cast.get(key) || !npcNear(p, key)) return;
    const r = canvass(run, key);
    if (r === "known") return;
    const pe = run.def.people.find((q) => q.npc === key);
    const line: L =
      r === "nothing"
        ? NOTHING[hashOf(key + run.def.id) % NOTHING.length]
        : pe?.role === "bystander"
          ? pe.says[0].a
          : ["Last night… yes. Ask me.", "Ontem à noite… sim. Pergunte."];
    room.npcMind?.sayLine(key, biOf({ en: line[0], pt: line[1] }));
    act(key, p, r === "met" && pe?.role !== "bystander" ? "talk" : "shrug");
    touched(run);
  });
  room.on("case:ask", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const st = run ? statement(run, String(m?.id ?? "")) : null;
    if (!run || !st) return;
    if (run.heard.includes(st.s.id)) return;
    // (the client's told it already; a witness, in person)
    if (st.pe.role !== "client" && !npcNear(p, st.pe.npc))
      return say(
        p,
        bi(`Find ${st.pe.name} and ask them in person.`, `Encontre ${st.pe.name} e pergunte pessoalmente.`),
        "warn",
      );
    run.heard.push(st.s.id);
    if (st.pe.npc !== "vortex") {
      room.npcMind?.sayLine(st.pe.npc, biOf({ en: st.s.a[0], pt: st.s.a[1] }));
      // (plan 172 phase 4) manner's a leaning, not a code: liars look away more often — and so do some who don't
      const h = hashOf(st.s.id + run.def.id) % 10;
      const lean = st.s.is === "lie" ? h < 6 : h < 2;
      act(st.pe.npc, p, lean ? "away" : st.s.is === "doubt" || h === 9 ? "shrug" : "talk");
    }
    touched(run);
  });
  room.on("case:judge", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const id = String(m?.id ?? "");
    const v = m?.v;
    if (!run || run.stage !== "open" || (v !== "truth" && v !== "doubt" && v !== "lie")) return;
    const st = statement(run, id);
    if (!st) return;
    const second = !!run.judged[id];
    const r = judge(
      run,
      id,
      v as Verdict,
      m?.proof ? String(m.proof) : undefined,
      typeof m?.claim === "number" ? Math.round(m.claim) : undefined,
    );
    if (r === "unheard") return;
    if (r === "judged")
      return say(p, bi("You've made up your mind on that one.", "Você já decidiu sobre essa."), "warn");
    if (r === "proof")
      return say(
        p,
        bi(
          "A lie needs proof — a clue you've found, or what someone else told you.",
          "Uma mentira precisa de prova — uma pista achada, ou o que outra pessoa contou.",
        ),
        "warn",
      );
    if (r === "same")
      return say(
        p,
        bi(
          "Press with something new — another verdict, or another clue.",
          "Pressione com algo novo — outro veredito, ou outra pista.",
        ),
        "warn",
      );
    const near = npcNear(p, st.pe.npc);
    const N = st.pe.name;
    if (r) {
      if (v === "lie" && st.s.confess) {
        const cf = st.s.confess;
        say(p, bi(`${N} looks away, then: “${cf[0]}”`, `${N} desvia o olhar, e então: “${cf[1]}”`));
        if (st.pe.npc !== "vortex") room.npcMind?.sayLine(st.pe.npc, biOf({ en: cf[0], pt: cf[1] }));
        if (near) act(st.pe.npc, p, "talk");
      } else say(p, bi("Marked.", "Anotado."));
    } else {
      // (plan 172 phase 4: no right or wrong — a lie that doesn't break them is only held to)
      if (v === "lie") say(p, bi(`${N} holds to it.`, `${N} mantém o que disse.`));
      else say(p, bi("Marked.", "Anotado."));
    }
    if (second) say(p, bi("That's your last word on it.", "É a sua última palavra sobre isso."));
    touched(run);
  });

  // ── the board (F1.3c): pins, links, answers — mine, or the War Room wall's ──
  room.on("case:pin", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const id = String(m?.id ?? "");
    if (!run || run.stage === "won") return;
    if (m?.on) {
      if (!pinnable(run, id) || run.pins.includes(id) || run.pins.length >= 30) return;
      run.pins.push(id);
    } else unpin(run, id);
    touched(run);
  });
  // (plan 172 phase 5) two cards joined: a conclusion, a card of the board itself
  room.on("case:conclude", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    if (!run || run.stage === "won") return;
    if (conclude(run, String(m?.a ?? ""), String(m?.b ?? ""), Number(m?.r)) === null) return;
    touched(run);
  });
  // (plan 172 phase 5) the creature itself on a photograph: near, facing it, while it's out (once a case)
  room.on("case:shot", (client) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const o = run ? outs.get(run.def.id) : null;
    if (!run || !o || run.shot || o.body.s === "gone" || p.level !== 0) return;
    const d = Math.hypot(o.body.x - p.x, o.body.y - p.y);
    if (d > SHOT_REACH) return;
    run.shot = true;
    say(p, bi("You have it on film. That's for the write-up.", "Você a tem em filme. Isso vai para o relatório."));
    touched(run);
  });
  room.on("case:link", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const q = m?.q as QuestionId;
    const id = String(m?.id ?? "");
    if (!run || run.stage === "won" || !QUESTION_IDS.includes(q)) return;
    const now = run.links[q] ?? [];
    if (m?.on) {
      if (!run.pins.includes(id) || now.includes(id) || now.length >= 12) return;
      run.links[q] = [...now, id];
    } else run.links[q] = now.filter((x) => x !== id);
    touched(run);
  });
  /** (plan 155 F7a) "What hurts it?" answered: the agency hands over what it takes (flares; a torch for the beam or the
   *  UV, if they've none) — once a case each */
  const handTools = (run: CaseRun, only?: Player) => {
    // (plan 172 phases 5, 7: the kit's the theory's — a wrong theory is a wrong kit)
    const weak = theoryOf(run).weak ?? weakOf(run.def);
    run.tools = true;
    for (const q of only ? [only] : members(run)) {
      const key = `${run.def.id}:${q.uid}`;
      if (toolsGiven.has(key)) continue;
      toolsGiven.add(key);
      const inv = invOf(q);
      if (!inv) continue;
      const give = toolsFor(weak, { flare: count(inv, "flare"), torch: count(inv, "torch") }, FLARES);
      if (weak === "flare") {
        const want = give.flare;
        if (want) {
          const got = room.survival?.gift(q.sid, [{ id: "flare", n: want }]) ?? [];
          const n = got.find((g) => g.id === "flare")?.n ?? 0;
          const is = run.issued?.[q.uid];
          if (is) is.flares += n;
          if (n < want) room.survival?.drop("flare", want - n, q.x, q.y, q.level, 0, q.uid);
        }
        say(
          q,
          bi(
            `The agency sends flares (${FLARES}). Light one near it — fire draws it in, and burns it.`,
            `A agência manda sinalizadores (${FLARES}). Acenda um perto dela — o fogo a atrai, e a queima.`,
          ),
        );
      } else if (weak === "uv" || weak === "beam") {
        if (give.torch) {
          const got = room.survival?.gift(q.sid, [{ id: "torch", n: 1 }]) ?? [];
          if (!got.some((g) => g.id === "torch" && g.n > 0))
            room.survival?.drop("torch", 1, q.x, q.y, q.level, 0, q.uid);
        }
        say(
          q,
          weak === "uv"
            ? bi(
                "The agency's torch has the UV (key 1 lights it, U the UV). Hold it on her.",
                "A lanterna da agência tem UV (tecla 1 acende, U o UV). Segure nela.",
              )
            : bi(
                "A torch, from the agency: focus its beam on them (right mouse) to burn the dark off.",
                "Uma lanterna, da agência: foque o facho neles (botão direito) para queimar a escuridão.",
              ),
        );
      } else
        say(
          q,
          bi(
            "Its rhyme's in your notebook. Say it near him (E).",
            "A cantiga está no seu caderno. Diga perto dele (E).",
          ),
        );
    }
  };
  room.on("case:answer", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const q = m?.q as QuestionId;
    if (!run || run.stage !== "open" || !QUESTION_IDS.includes(q)) return;
    const r = answer(run, q, String(m?.option ?? ""));
    if (r === "none" || r === "done") return;
    if (r === "linked")
      return say(
        p,
        bi(
          q === "what" && run.def.matrix
            ? "Not enough on the board for that yet — it wants a conclusion: two kinds of evidence joined, strung to it."
            : q === "where" && run.def.matrix
              ? "Not enough on the board for that yet — it wants the two that point there joined in a conclusion, strung to it."
              : "Not enough on the board for that yet — link what shows it.",
          q === "what" && run.def.matrix
            ? "Ainda não há o bastante no quadro — pede uma conclusão: dois tipos de evidência unidos, ligados a ela."
            : q === "where" && run.def.matrix
              ? "Ainda não há o bastante no quadro — pede as duas que apontam para lá unidas numa conclusão, ligada a ela."
              : "Ainda não há o bastante no quadro — ligue o que mostra isso.",
        ),
        "warn",
      );
    // (plan 172 phase 5: taken as the theory's, unmarked; the weakness named, the agency issues that theory's kit;
    // the last of the four closes the board — the creature's out, where it truly is)
    if (allAnswered(run)) found(run, Date.now());
    else say(p, bi("Noted on the board — your theory.", "Anotado no quadro — a sua teoria."));
    touched(run);
  });
  // ── the shelf (plan 172 phase 2): a creature's file read in the HQ — what it leaves; kept, one's own ──
  room.on("case:shelf", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const k = String(m?.kind ?? "") as CreatureKind;
    if (!(k in CREATURES)) return;
    if (!hired(p) || p.level !== room.home)
      return say(
        p,
        bi("The files are on the agency's shelf, at the HQ.", "As fichas ficam na estante da agência, no QG."),
        "warn",
      );
    const mine = read.get(p.uid) ?? [];
    if (!mine.includes(k)) {
      read.set(p.uid, [...mine, k]);
      dirty();
    }
    sendCase(p, true);
  });

  // ── the armoury (plan 172 phase 7, F6a): on a closed theory, at the reception's cage — a revolver, twelve rounds
  // counted, and the theory's preparation (a wrong theory is a wrong kit); all of it back when the case closes ──
  room.on("case:arm", (client) => {
    const p = ready(client);
    if (!p) return;
    const at = reception();
    if (!at || p.level !== at.level || Math.hypot(p.x - at.x, p.y - at.y) > at.r + 0.6) return;
    const run = caseFor(p);
    if (!run || run.stage !== "found")
      return say(
        p,
        bi(
          "The cage issues on a closed theory: close your board first.",
          "O arsenal entrega com a teoria fechada: feche o quadro primeiro.",
        ),
        "warn",
      );
    const inv = invOf(p);
    if (!inv) return;
    run.issued ??= {};
    if (run.issued[p.uid])
      return say(p, bi("You've drawn your issue for this case.", "Você já retirou o seu material deste caso."));
    const is = { gun: false, rounds: 0, flares: 0, torch: false };
    if (![...inv.quick, ...inv.pockets, inv.hand].some((it) => it?.id === ISSUE.gun)) {
      is.gun = addWeapon(inv, { id: ISSUE.gun, loaded: ISSUE.loaded }) === null;
      if (is.gun) is.rounds += ISSUE.loaded;
    }
    const spare = addStack(inv, ISSUE.ammo, is.gun ? ISSUE.spare : ISSUE.loaded + ISSUE.spare);
    is.rounds += spare;
    run.issued[p.uid] = is;
    room.survival?.changed(p.sid);
    say(
      p,
      bi(
        `Signed out: ${is.gun ? "a revolver, " : ""}${is.rounds} rounds — counted, and wanted back.`,
        `Retirado: ${is.gun ? "um revólver, " : ""}${is.rounds} balas — contadas, e a devolver.`,
      ),
    );
    handTools(run, p);
    touched(run);
  });
  /** (phase 7) the issue taken back from whoever's here (what's left of it): the case over */
  const takeBack = (run: CaseRun) => {
    for (const [uid, is] of Object.entries(run.issued ?? {})) {
      const q = playerOf(Number(uid));
      const inv = q ? invOf(q) : null;
      if (!q || !inv) continue;
      if (is.gun) {
        const g = takeWeapon(inv, ISSUE.gun);
        if (g && "loaded" in g && g.loaded) addStack(inv, ISSUE.ammo, g.loaded);
      }
      takeStack(inv, ISSUE.ammo, is.rounds);
      if (is.flares) takeStack(inv, "flare", is.flares);
      room.survival?.changed(q.sid);
      say(q, bi("The agency's issue is back in the cage.", "O material da agência voltou ao arsenal."));
    }
    run.issued = {};
  };
  /** (plan 172 phase 5) the board reopened: the theory thrown out, the creature back in its dark — it costs */
  room.on("case:reopen", (client) => {
    const p = ready(client);
    const run = p ? runs.get(p.uid) : undefined;
    if (!p || !run || !reopen(run)) return;
    takeBack(run);
    for (const q of members(run)) toolsGiven.delete(`${run.def.id}:${q.uid}`);
    unspawn(run.def.id);
    for (const t of run.def.taken) room.npcMind?.holdTaken(t.npc, null);
    emptySaid.delete(run.def.id);
    say(
      p,
      bi(
        "The board's open again — the theory's off it. (It'll cost you on the write-up.)",
        "O quadro está aberto de novo — a teoria saiu dele. (Vai custar no relatório.)",
      ),
      "warn",
    );
    touched(run);
  });
  room.on("case:wall", (client, m) => {
    const p = ready(client);
    if (!p) return;
    if (!inWarRoom(p)) return say(p, bi("The wall's in the War Room.", "O mural fica na Sala de Guerra."), "warn");
    const run = runs.get(p.uid);
    if (m?.on) {
      if (!run) return say(p, bi("You've no case to put up.", "Você não tem caso para pôr no mural."), "warn");
      wall = p.uid;
      say(
        p,
        bi(
          "Your case is on the wall: detectives in here can work it with you.",
          "Seu caso está no mural: os detetives aqui podem trabalhar nele com você.",
        ),
      );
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
        asks: offerAsks(o.def),
      });
    if (inWarRoom(p)) sendWall(true);
  });
  // (F6a: quitting the job: the case given up, the desk given back — admins keep theirs)
  room.on("jobs:quit", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot || m?.job !== "detective" || hired(p)) return;
    const run = runs.get(p.uid);
    if (run) close(run);
    desking.delete(p.uid);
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
    close(run);
    nextOffer.set(p.uid, Date.now() + CASE.offerEveryMs);
    if (run.stage !== "won")
      say(
        p,
        bi(
          "Case given up. The taken will turn up on their own, shaken.",
          "Caso abandonado. Quem foi levado vai aparecer sozinho, abalado.",
        ),
      );
  });
  // (plan 155) the closed case read: filed
  room.on("case:read", (client) => {
    const p = room.state.players.get(client.sessionId);
    const run = p ? runs.get(p.uid) : undefined;
    if (!p || !run || run.stage !== "won") return;
    close(run);
  });

  // ── found: the creature out at its lair, the taken held there (F6b); faced (F1.2a) ──
  const heldAt = (run: CaseRun) => {
    const l = lairOf(run);
    return { level: l.level, x: l.x + 1.5, y: l.y + 1 };
  };
  const found = (run: CaseRun, now: number) => {
    run.stage = "found";
    run.foundAt = now;
    // (plan 172 phase 5: said as the theory has it — nothing here says whether it's right)
    const th = theoryOf(run);
    const cr = CREATURES[th.kind ?? run.def.creature.kind];
    const how = HOW_TO_FACE[th.weak ?? weakOf(run.def)];
    const ln = (th.lair ?? run.def.creature.lair).name;
    const T = run.def.taken.map((t) => t.name).join(", ");
    for (const q of members(run))
      say(
        q,
        bi(
          `The board's closed on your theory: ${cr.name[0]}, at ${ln[0]}. Draw your issue at the agency's cage, then face it: ${how[0]}, then shoot. Free ${T} (E beside them).`,
          `O quadro fechou na sua teoria: ${cr.name[1]}, ${em(ln[1])}. Retire o material no arsenal da agência e vá enfrentar: ${how[1]}, depois atire. Liberte ${T} (E ao lado).`,
        ),
      );
    for (const t of run.def.taken) room.npcMind?.holdTaken(t.npc, heldAt(run));
    spawn(run, now);
  };
  /** (plan 172 phases 5, 10) a theory with the wrong place: at the place it named there's nothing — said once, there */
  const emptySaid = new Set<string>();
  const emptyTick = () => {
    for (const run of new Set(runs.values())) {
      if (run.stage !== "found" || theoryRight(run, "where") || emptySaid.has(run.def.id)) continue;
      const l = theoryOf(run).lair;
      if (!l) continue;
      for (const q of members(run)) {
        if (q.level !== l.level || Math.hypot(q.x - l.x, q.y - l.y) > 14) continue;
        emptySaid.add(run.def.id);
        say(
          q,
          bi(
            `Nothing at ${l.name[0]} — old ash, a door left open; whatever was here is long gone. Your theory's wrong somewhere: reopen the board.`,
            `Nada ${em(l.name[1])} — cinza velha, uma porta aberta; o que esteve aqui já foi. Sua teoria erra em algum ponto: reabra o quadro.`,
          ),
          "warn",
        );
        break;
      }
    }
  };
  const spawn = (run: CaseRun, now: number) => {
    if (outs.has(run.def.id)) return;
    const l = lairOf(run);
    const cr = CREATURES[run.def.creature.kind];
    const body: CreatureBody = { x: l.x, y: l.y, yaw: 0, s: "lurk", at: now, sh: 100, hp: cr.hp, hitAt: 0, still: 0 };
    const wire = new Creature();
    Object.assign(wire, { id: `cr:${run.def.id}`, k: cr.kind, x: l.x, y: l.y, c: run.def.id, at: now });
    room.state.creatures.set(wire.id, wire);
    outs.set(run.def.id, { run, body, wire, rhymeAt: 0, awayAt: 0 });
    viewsAt = 0;
    // (plan 172) the lair's piece — the barn, the cave, the culvert — stops what the server moves too: the same walls
    // the client's physics has (shared case-den.ts)
    if (l.level === 0) {
      const den = denAt(cr.kind, run.def.scene, l, heightAt);
      const w = physicsOf(room);
      if (w && den.walls.length && w.setStatic(`case:lair:${run.def.id}`, den.walls, "wall")) w.settle();
    }
  };
  /** (phase 9, the rest) The Shadowed's false twin undone — by a round, its weakness, its own blow or its time */
  const untwin = (o: Out, by?: string) => {
    const t = o.twin;
    if (!t) return;
    o.twin = undefined;
    for (const c of room.clients as WorldClient[]) if (c.view?.has(t.wire)) c.view.remove(t.wire);
    room.state.creatures.delete(t.wire.id);
    for (const q of members(o.run)) {
      const c = room.clients.getById(q.sid) as WorldClient | undefined;
      if (c) room.send(c, "case:fx", { k: "twin" });
      if (by && q.sid === by) say(q, bi("That one was never there.", "Aquela nunca esteve ali."));
    }
  };
  const unspawn = (id: string) => {
    const o = outs.get(id);
    if (!o) return;
    untwin(o);
    for (const [sid, h] of holds) if (h.o === o) letGo(sid);
    for (const c of room.clients as WorldClient[]) if (c.view?.has(o.wire)) c.view.remove(o.wire);
    room.state.creatures.delete(o.wire.id);
    outs.delete(id);
    physicsOf(room)?.remove(`case:lair:${id}`);
  };
  /** The case ended for good — filed after it was won and read, given up, lapsed: the taken not freed back at their
   *  place on their own */
  const close = (run: CaseRun) => {
    takeBack(run);
    for (const t of run.def.taken) room.npcMind?.giveBack(t.npc, null);
    unspawn(run.def.id);
    if (runs.get(run.by) === run) runs.delete(run.by);
    if (wall === run.by) {
      wall = null;
      sendWall(true);
    }
    const p = playerOf(run.by);
    if (p) sendCase(p, true);
    dirty();
  };
  /** Pay a case's members for `base` (§ — the owner whole, helpers a share): what the owner was paid comes back */
  const payMembers = async (run: CaseRun, base: number, xp: number, tag: string): Promise<number> => {
    let ownPaid = 0;
    // (plan 172 phase 14: a test-play pays nothing)
    if (run.test) return 0;
    await Promise.all(
      members(run).map(async (q) => {
        const own = q.uid === run.by;
        if (!hired(q)) return;
        const paid =
          (await room.jobs?.done(
            q,
            "detective",
            own ? base : Math.round(base * HELPER_PAY),
            own ? xp : Math.round(xp * HELPER_XP),
            tag,
          )) ?? 0;
        if (own) ownPaid = paid;
      }),
    );
    return ownPaid;
  };
  const won = async (run: CaseRun) => {
    run.stage = "won";
    run.wonAt = Date.now();
    // (the next case a while on — not at once because the last offer's time is long past)
    nextOffer.set(run.by, run.wonAt + CASE.offerEveryMs);
    unspawn(run.def.id);
    const grade = gradeOf(run);
    const base = payWon(run) + (run.freed ? paySaved(run) : 0);
    const saved = run.freed ? run.def.taken.map((t) => t.name) : [];
    const ms = members(run);
    touched(run);
    const paid = await payMembers(run, base, xpWon(run), `case:${run.def.id}`);
    run.paid = (run.paid ?? 0) + paid;
    for (const q of ms) {
      const c = clientOf(q);
      // (plan 172 phase 0: off duty at the kill — said why nothing's paid)
      if (hired(q) && !onDuty(q))
        say(
          q,
          bi(
            "You were off duty when it fell: the agency pays nothing for this one.",
            "Você estava fora de serviço quando ela caiu: a agência não paga nada por este.",
          ),
          "warn",
        );
      // (the pay shown is what was paid: none for a helper not hired, or a change that failed)
      if (c)
        room.send(c, "case:won", {
          pay: q.uid === run.by ? paid : hired(q) ? Math.round(base * HELPER_PAY) : 0,
          truth: run.def.truth,
          saved,
          // (plan 172 phase 0: who's still at the lair — the card said it of the freed)
          held: run.freed ? [] : run.def.taken.map((t) => t.name),
          grade,
        });
    }
    if (!run.freed)
      for (const q of ms)
        say(
          q,
          bi(
            `${run.def.taken.map((t) => t.name).join(", ")} still at ${lairOf(run).name[0]} — free them (E beside them).`,
            `${run.def.taken.map((t) => t.name).join(", ")} ainda ${em(lairOf(run).name[1])} — liberte (E ao lado).`,
          ),
        );
    touched(run);
  };
  // (plan 155 F6b) the taken freed by hand at the lair: up, a thank you, and off home; the saved share
  room.on("case:free", (client) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    if (!run || run.freed || (run.stage !== "found" && run.stage !== "won")) return;
    const near = run.def.taken.some((t) => {
      const w = room.npcMind?.where(t.npc);
      return !!w && w.level === p.level && Math.hypot(w.x - p.x, w.y - p.y) <= CASE.freeR;
    });
    if (!near) return;
    // (plan 172 phase 8) a held act: six seconds of cutting and unpicking — it'll interrupt, while it lives
    if (freeMs > 0 && !freeing.has(p.uid)) {
      freeing.set(p.uid, { sid: p.sid, at: Date.now() });
      acts(p, "case-free");
      return say(p, bi("You start on the knots. Stay with it.", "Você começa nos nós. Não saia daí."));
    }
    if (freeMs > 0) return;
    freed(run, p);
  });
  const freeing = new Map<number, { sid: string; at: number }>();
  const freeTick = (now: number) => {
    for (const [uid, f] of freeing) {
      if (now - f.at < freeMs) continue;
      freeing.delete(uid);
      const p = room.state.players.get(f.sid);
      const run = p ? caseFor(p) : null;
      if (!p || !run || run.freed) continue;
      const near = run.def.taken.some((t) => {
        const w = room.npcMind?.where(t.npc);
        return !!w && w.level === p.level && Math.hypot(w.x - p.x, w.y - p.y) <= CASE.freeR + 0.5;
      });
      if (near) freed(run, p);
      else say(p, bi("You left them half untied.", "Você deixou a pessoa meio desamarrada."), "warn");
    }
  };
  const freed = (run: CaseRun, p: Player) => {
    run.freed = true;
    for (const t of run.def.taken) {
      const w = room.npcMind?.where(t.npc);
      room.npcMind?.giveBack(t.npc, w ? { level: w.level, x: w.x, y: w.y } : heldAt(run), true);
      room.npcMind?.handsUp(t.npc, 2500, p.x, p.y, "chat");
      room.npcMind?.sayLine(
        t.npc,
        biOf({
          en: `You came. You actually came. Thank you, ${p.name} — I'm going home.`,
          pt: `Você veio. Veio mesmo. Obrigado, ${p.name} — vou para casa.`,
        }),
      );
    }
    const names = run.def.taken.map((t) => t.name).join(", ");
    if (run.stage === "won") {
      const base = paySaved(run);
      void payMembers(run, base, 0, `case:${run.def.id}:saved`).then((paid) => {
        run.paid = (run.paid ?? 0) + paid;
        for (const q of members(run)) {
          const c = clientOf(q);
          if (c) room.send(c, "case:freed", { name: names, pay: q.uid === run.by ? paid : 0 });
        }
        touched(run);
      });
    } else {
      for (const q of members(run)) {
        const c = clientOf(q);
        if (c) room.send(c, "case:freed", { name: names, pay: 0 });
      }
      say(p, bi(`${names} free. Now the thing that took them.`, `${names} livre. Agora, a coisa que levou.`));
    }
    touched(run);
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
        bi(
          "That case is missing something: title, brief, the people, the lair, two decoys, five clues.",
          "Falta algo nesse caso: título, resumo, as pessoas, o covil, dois despistes, cinco pistas.",
        ),
        "warn",
      );
    if (w.taken === w.witness || w.taken === w.client)
      return say(
        p,
        bi("The taken can't be the witness or the client.", "Quem foi levado não pode ser a testemunha nem o cliente."),
        "warn",
      );
    // (plan 155) the lair on open land: where the creature can stand and be faced
    if (w.lair.level === 0 && !fits(w.lair.x, w.lair.y))
      return say(
        p,
        bi(
          "The lair has to be on open land — not in a building, not in the water.",
          "O covil precisa ficar em terreno aberto — fora de prédios e da água.",
        ),
        "warn",
      );
    const d = writtenCase("check", w);
    if (!d) return say(p, bi("That case doesn't hold together.", "Esse caso não se sustenta."), "warn");
    if (!w.id || w.id === "w") w.id = `w${Date.now().toString(36)}`;
    const i = written.findIndex((q) => q.id === w.id);
    if (i >= 0) written[i] = w;
    else {
      if (written.length >= WRITTEN_MAX)
        return say(p, bi(`At most ${WRITTEN_MAX} written cases.`, `No máximo ${WRITTEN_MAX} casos escritos.`), "warn");
      written.push(w);
    }
    dirty();
    say(
      p,
      bi(
        `Case kept: ${w.title}${w.on ? " — the clients will bring it." : " (off)."}`,
        `Caso guardado: ${w.title}${w.on ? " — os clientes vão trazê-lo." : " (desligado)."}`,
      ),
    );
    // (plan 172 phase 14) what's thin in it, said — it's kept all the same
    for (const warn of warnWritten(w).slice(0, 4)) say(p, bi(warn[0], warn[1]), "warn");
    sendWritten(p);
  });
  // (plan 172 phase 14) test-play: the case as it's written, for the admin alone — unpaid, unrecorded, not counted
  // as brought (an admin on duty, with no case open)
  room.on("case:testplay", (client, m) => {
    const p = ready(client);
    if (!p?.admin) return;
    const w = written.find((q) => q.id === String(m?.id ?? ""));
    if (!w) return;
    if (!onDuty(p))
      return say(p, bi("Clock in at the agency to test-play it.", "Bata o ponto na agência para testar."), "warn");
    const old = runs.get(p.uid);
    if (old && old.stage !== "won") return say(p, bi("You've a case already.", "Você já tem um caso."), "warn");
    const def = writtenCase(`test-${++seq}`, w);
    if (!def)
      return say(p, bi("It doesn't hold together as written.", "Como está escrito, o caso não se sustenta."), "warn");
    if (old) close(old);
    clearOffer(p);
    const now = Date.now();
    const run = newRun(def, p.uid, p.name, now);
    run.test = true;
    runs.set(p.uid, run);
    for (const t of def.taken) room.npcMind?.take(t.npc);
    for (const pe of def.people) if (pe.role === "client") for (const s of pe.says) run.heard.push(s.id);
    say(
      p,
      bi(
        `Test-play: ${def.title[0]}. Nothing's paid, nothing's kept.`,
        `Teste: ${def.title[1]}. Nada é pago, nada fica registrado.`,
      ),
    );
    touched(run);
    sendCase(p, true);
  });
  room.on("case:unwrite", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p?.admin) return;
    written = written.filter((q) => q.id !== String(m?.id ?? ""));
    dirty();
    sendWritten(p);
  });

  // ── the rhyme (the hollow's weakness): said near it — it stills him a while, then not again for a while ──
  room.on("case:rhyme", (client) => {
    const p = ready(client);
    if (!p) return;
    const run = caseFor(p);
    const o = run ? outs.get(run.def.id) : undefined;
    if (!run || !o) return;
    // (plan 172 phases 2, 7: the verse is on what it shied from when that's its weakness — or on the cage's card,
    // when the theory says the rhyme)
    const page = run.def.clues.find((c) => c.facts.includes("weak"));
    const onPage = !!page && run.found.includes(page.id) && (weakOf(run.def) === "rhyme" || !run.def.matrix);
    const onCard = theoryOf(run).weak === "rhyme" && !!run.issued?.[p.uid];
    if (!onPage && !onCard) return say(p, bi("You don't know its rhyme.", "Você não sabe a cantiga dele."), "warn");
    if (Math.hypot(o.body.x - p.x, o.body.y - p.y) > CASE.rhymeR)
      return say(p, bi("It's too far to hear you.", "Está longe demais para ouvir você."), "warn");
    // (plan 172 phase 9) read aloud, start to end: four seconds without being struck
    if (o.reading?.sid === p.sid) return;
    o.reading = { sid: p.sid, at: Date.now() };
    acts(p, "case-rhyme");
    if (rhymeMs > 0) say(p, bi("You start the verse. Don't stop.", "Você começa o verso. Não pare."));
  });
  const rhymeSaid = (o: Out, p: Player, now: number) => {
    const run = o.run;
    const rh = RHYMES[run.def.creature.kind];
    for (const q of players())
      if (q.level === 0 && Math.hypot(q.x - p.x, q.y - p.y) < 25)
        say(q, bi(`${p.name}: “${rh[0]}”`, `${p.name}: “${rh[1]}”`));
    if (weakOf(run.def) !== "rhyme") {
      // (the wrong theory's verse: it thins it a little, a while — a third)
      o.rhymed = now + CASE.stillMs;
      return;
    }
    if (now - o.rhymeAt < CASE.rhymeEveryMs)
      return say(
        p,
        bi("It shudders, but won't hold still again — not yet.", "Ele estremece, mas não para de novo — ainda não."),
        "warn",
      );
    o.rhymeAt = now;
    o.body.still = now + CASE.stillMs;
  };
  const envMs = (k: string, d: number) => (process.env[k] !== undefined ? Number(process.env[k]) || 0 : d);
  const rhymeMs = envMs("YUTOPIA_CASE_RHYME_MS", 4000);
  const freeMs = envMs("YUTOPIA_CASE_FREE_MS", 6000);

  // ── each tick: offers, the creatures, views, the agency's arrivals, lapses ──
  const litFlares = (x: number, y: number, r: number, now: number) => {
    let best: { x: number; y: number; d: number } | null = null;
    for (const f of room.state.flares.values()) {
      if (f.level !== 0 || now >= f.until) continue;
      const d = Math.hypot(f.x - x, f.y - y);
      if (d <= r && (!best || d < best.d)) best = { x: f.x, y: f.y, d };
    }
    return best;
  };
  /** How hard it burns: its weakness on it, 1; (plan 172 phase 9) something else that's another's weakness — the
   *  wrong theory's kit — a third; nothing, 0 */
  const burning = (o: Out, now: number): number => {
    const w = weakOf(o.run.def);
    const on: Record<Weakness, boolean> = {
      rhyme: now < o.body.still || now < (o.rhymed ?? 0),
      flare: !!litFlares(o.body.x, o.body.y, CASE.flareR, now),
      beam: false,
      uv: false,
    };
    for (const q of players()) {
      if (q.level !== 0 || q.hp <= 0) continue;
      const d = Math.hypot(q.x - o.body.x, q.y - o.body.y);
      if (q.focused && d <= 16 && facing(q, o.body.x, o.body.y, 0.3)) on.beam = true;
      if (q.torch && uv.has(q.sid) && d <= 10 && facing(q, o.body.x, o.body.y, 0.45)) on.uv = true;
    }
    if (on[w]) return 1;
    return on.rhyme || on.flare || on.beam || on.uv ? WRONG_BURN : 0;
  };
  /** (plan 172 phase 10) A fight lost to it — a detective down (`down`), or all of them gone a minute: it moves to a
   *  second lair, whole again, the taken with it, and the trail to say which way; lost twice, the taken's gone and
   *  the case closes unpaid. */
  const awayMs = Number(process.env.YUTOPIA_CASE_AWAY_MS) || FIGHT.awayMs;
  const lost = (run: CaseRun, now: number, down: boolean) => {
    run.losses = (run.losses ?? 0) + 1;
    const from = lairOf(run);
    const T = run.def.taken.map((t) => t.name).join(", ");
    unspawn(run.def.id);
    if (run.losses >= FIGHT.losses) {
      run.stage = "lapsed";
      for (const q of members(run))
        say(
          q,
          bi(
            `It's gone, for good${T ? ` — and ${T} with it` : ""}. The case is closed: nothing's paid.`,
            `Sumiu de vez${T ? ` — e ${T} junto` : ""}. O caso está encerrado: nada é pago.`,
          ),
          "warn",
        );
      nextOffer.set(run.by, now + CASE.offerEveryMs);
      close(run);
      return;
    }
    const to = run.def.places?.d1;
    if (to && to.level === 0) run.lair2 = to;
    const at = lairOf(run);
    const way = bearingOf(at.x - from.x, at.y - from.y);
    const far = Math.max(50, Math.round(Math.hypot(at.x - from.x, at.y - from.y) / 50) * 50);
    for (const t of run.def.taken) if (!run.freed) room.npcMind?.holdTaken(t.npc, heldAt(run));
    // (plan 172 phases 3, 10) its trail starts again from the lair it left: the old one's unfound stretches gone
    // stale, new ones laid toward where it is now
    if (run.lair2) {
      const old = run.def.clues.filter((c) => c.trail);
      const as = old[0] ?? run.def.clues.find((c) => c.facts.includes("where-a"));
      run.def.clues = run.def.clues.filter((c) => !c.trail || run.found.includes(c.id));
      if (as)
        run.def.clues.push(
          ...trailStretches(
            rng((now ^ run.by) >>> 0),
            from,
            at,
            0,
            { kind: as.kind, name: as.name, prop: as.prop, tool: as.tool, level: 0 },
            fits,
            Math.max(0, ...old.map((c) => c.trail ?? 0)) + 1,
          ),
        );
    }
    spawn(run, now);
    for (const q of members(run))
      say(
        q,
        run.lair2
          ? bi(
              `${down ? "It's had the better of you" : "You left it too long"}: it's moved lair, whole again — its trail goes ${way[0]} from ${from.name[0]}, some ${far} m.${T ? ` ${T} went with it: the rescue pays half now.` : ""}`,
              `${down ? "Ela levou a melhor" : "Você demorou demais"}: mudou de covil, inteira de novo — o rastro segue para o ${way[1]} a partir ${de(from.name[1])}, uns ${far} m.${T ? ` ${T} foi junto: o resgate agora paga a metade.` : ""}`,
            )
          : bi(
              `${down ? "It's had the better of you" : "You left it too long"}: it's whole again, and waiting.`,
              `${down ? "Ela levou a melhor" : "Você demorou demais"}: está inteira de novo, à espera.`,
            ),
        "warn",
      );
    touched(run);
    dirty();
  };
  /** (phase 9, the rest) Held under by the Drowned: where, till when, the presses against it */
  const holds = new Map<string, { o: Out; x: number; y: number; until: number; next: number; n: number }>();
  const letGo = (sid: string) => {
    if (!holds.delete(sid)) return;
    const c = room.clients.getById(sid) as WorldClient | undefined;
    if (c) room.send(c, "case:fx", { k: "free" });
  };
  const put = (q: Player, x: number, y: number) => {
    q.x = x;
    q.y = y;
    q.z = heightAt(x, y);
    const c = room.clients.getById(q.sid) as WorldClient | undefined;
    if (c) room.send(c, "snap", { x: q.x, y: q.y, z: q.z, level: 0 });
  };
  const holdsTick = (now: number) => {
    for (const [sid, h] of holds) {
      const q = room.state.players.get(sid);
      if (!q || q.hp <= 0 || q.downAt || now >= h.until || h.o.body.s === "gone" || now < h.o.body.still) {
        letGo(sid);
        continue;
      }
      // it has them: it doesn't strike meanwhile, they don't get away
      h.o.body.hitAt = now;
      if (Math.hypot(q.x - h.x, q.y - h.y) > 0.6) put(q, h.x, h.y);
      if (now >= h.next) {
        h.next = now + CAUGHT.holdEveryMs;
        room.survival?.hurt(sid, CAUGHT.holdHurt);
        h.o.run.hurt = (h.o.run.hurt ?? 0) + CAUGHT.holdHurt;
        if (q.downAt || q.hp <= 0) {
          letGo(sid);
          lost(h.o.run, now, true);
          return;
        }
      }
    }
  };
  room.on("case:mash", (client) => {
    const h = holds.get(client.sessionId);
    if (!h) return;
    h.n++;
    if (h.n >= CAUGHT.mash) {
      letGo(client.sessionId);
      const q = room.state.players.get(client.sessionId);
      if (q) say(q, bi("You kick free of it.", "Você se solta dela aos chutes."));
    }
  });
  const nightMs = Number(process.env.YUTOPIA_CASE_NIGHT_MS) || 0;
  const nightAt = new Map<string, number>();
  const creaturesTick = (dt: number, now: number) => {
    for (const o of [...outs.values()]) {
      // (plan 172 phase 2: its weakness is the case's — one of its two)
      const def = { ...CREATURES[o.run.def.creature.kind], weak: weakOf(o.run.def) };
      const prey = members(o.run)
        .filter((q) => q.level === 0 && q.hp > 0 && !q.downAt)
        // (the Moth that's taken the light hunts by sound: a torch off no longer loses it)
        .map((q) => ({ id: q.sid, x: q.x, y: q.y, lit: o.dimmed ? undefined : !!q.torch }));
      const lure = def.weak === "flare" ? litFlares(o.body.x, o.body.y, CASE.lure, now) : null;
      // (plan 172 phases 8, 9) by night it's out and ranging; the Drowned quick in water, slow out of it
      const night = !(room.state.hour >= 7 && room.state.hour < 18);
      const lr = lairOf(o.run);
      const wet =
        !!waterAt(o.body.x, o.body.y) || (!!o.flooded && Math.hypot(o.body.x - lr.x, o.body.y - lr.y) <= CAUGHT.floodR);
      const half = o.body.hp > 0 && o.body.hp <= def.hp * CAUGHT.twinAt;
      const tell = (m: ServerMessages["case:fx"], who = members(o.run)) => {
        for (const q of who) {
          const c = room.clients.getById(q.sid) as WorldClient | undefined;
          if (c) room.send(c, "case:fx", m);
        }
      };
      // (the second phases) the Drowned under half floods the low ground of its lair: quick in it, and anyone it
      // strikes there is held under
      if (def.kind === "drowned" && half && !o.flooded) {
        o.flooded = true;
        tell({ k: "flood" });
        for (const q of members(o.run))
          say(
            q,
            bi("Water's coming up out of the ground round its lair.", "A água está subindo do chão em volta da toca."),
            "warn",
          );
      }
      // the Moth under half takes the light out of the place: torches near it go out — and it no longer needs yours
      if (def.kind === "moth" && half && !o.dimmed) {
        o.dimmed = true;
        for (const q of members(o.run)) {
          if (q.level !== 0 || Math.hypot(q.x - o.body.x, q.y - o.body.y) > CAUGHT.darkR) continue;
          q.torch = false;
          tell({ k: "dark" }, [q]);
          say(
            q,
            bi("It's taken the light. It hunts by your sound now.", "Ela levou a luz. Agora caça pelo seu som."),
            "warn",
          );
        }
      }
      // the Hollow's stare: facing someone near, their sprint's gone while it holds
      if (def.kind === "hollow" && o.body.s === "stalk" && now - (o.stareAt ?? 0) >= 1000) {
        const on = members(o.run).filter((q) => {
          if (q.level !== 0 || q.hp <= 0) return false;
          const d = Math.hypot(q.x - o.body.x, q.y - o.body.y);
          if (d > CAUGHT.stareR) return false;
          const a = Math.atan2(q.y - o.body.y, q.x - o.body.x) - o.body.yaw;
          return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) <= CAUGHT.stareCone;
        });
        if (on.length) {
          o.stareAt = now;
          tell({ k: "stare", ms: CAUGHT.stareMs }, on);
        }
      }
      const burn = burning(o, now);
      // (the rest: the beam's line lost before it's bare, and its shroud's back)
      if (def.weak === "beam") {
        if (o.beamOn && burn < 1 && o.body.sh > 15 && now >= o.body.still) o.body.sh = 100;
        o.beamOn = burn >= 1;
      }
      const hit = creatureStep(o.body, def, lairOf(o.run), prey, burn, dt, now, lure, { night, wet });
      // (the rest) the Shadowed under half: a twin beside it, false — a round, its weakness or its own blow undoes it
      if (def.kind === "shadowed" && !o.twinned && o.body.hp > 0 && o.body.hp <= def.hp * CAUGHT.twinAt) {
        o.twinned = true;
        const a = o.body.yaw + Math.PI / 2;
        const body: CreatureBody = {
          ...o.body,
          x: o.body.x + Math.cos(a) * 3,
          y: o.body.y + Math.sin(a) * 3,
          sh: 100,
          hp: def.hp,
          back: true,
          fled: 0,
          wind: 0,
          lw: 0,
          lu: 0,
          woke: true,
        };
        const wire = new Creature();
        Object.assign(wire, { id: `${o.wire.id}:t`, k: def.kind, x: body.x, y: body.y, c: o.run.def.id, at: now });
        wire.sh = o.wire.sh;
        wire.hp = o.wire.hp;
        room.state.creatures.set(wire.id, wire);
        o.twin = { body, wire, until: now + CAUGHT.twinMs };
        viewsAt = 0;
      }
      if (o.twin) {
        const t = o.twin;
        const struck = creatureStep(t.body, def, lairOf(o.run), prey, 0, dt, now, null, { night, wet });
        if (struck || burn >= 1 || now >= t.until || o.body.s === "gone") untwin(o, struck ?? undefined);
        else {
          t.wire.x = t.body.x;
          t.wire.y = t.body.y;
          t.wire.yaw = faceByte(Math.cos(t.body.yaw), Math.sin(t.body.yaw), t.wire.yaw);
          const s2 = CREATURE_STATES.indexOf(t.body.s);
          if (t.wire.s !== s2) {
            t.wire.s = s2;
            t.wire.at = now;
          }
          // (it looks as its true one does)
          t.wire.sh = Math.round(o.body.sh);
          t.wire.hp = Math.round((o.body.hp / def.hp) * 100);
        }
      }
      // (the rest) the Hollow speaks from where it isn't: now and then, while it's out and after someone
      if (def.kind === "hollow" && o.body.woke && prey.length && now - (o.voiceAt ?? 0) >= CAUGHT.voiceEveryMs) {
        o.voiceAt = now;
        for (const q of prey) {
          const c = room.clients.getById(q.id) as WorldClient | undefined;
          if (c) room.send(c, "case:fx", { k: "voice", kind: def.kind, pan: Math.random() < 0.5 ? 0.9 : -0.9, d: 12 });
        }
      }
      // a verse being read: done when its time's up — the reader still near, and not struck meanwhile
      if (o.reading && now - o.reading.at >= rhymeMs) {
        const rd = o.reading;
        o.reading = undefined;
        const q = room.state.players.get(rd.sid);
        if (q && Math.hypot(o.body.x - q.x, o.body.y - q.y) <= CASE.rhymeR + 4) rhymeSaid(o, q, now);
      }
      // (plan 172 phase 10) lost: all of them far off it for a minute, once it's woken and hurt or has hurt
      const nearest = prey.reduce((m, q) => Math.min(m, Math.hypot(q.x - o.body.x, q.y - o.body.y)), Infinity);
      const fought = !!o.body.woke && ((o.run.hurt ?? 0) > 0 || o.body.hp < def.hp);
      if (!fought || nearest <= FIGHT.awayM) o.awayAt = 0;
      else if (!o.awayAt) o.awayAt = now;
      else if (now - o.awayAt >= awayMs) {
        lost(o.run, now, false);
        continue;
      }
      if (hit) {
        // (phase 9: a lunge lands harder than a blow)
        const n = Math.round(def.hit * (o.body.last === "lunge" ? FIGHT.lungeHit : o.body.last === "grasp" ? 0.8 : 1));
        // (phases 8, 9: struck, a verse being read starts over, a cutting-free stops)
        if (o.reading?.sid === hit) {
          o.reading = undefined;
          const q = room.state.players.get(hit);
          if (q)
            say(q, bi("It breaks the verse in your mouth. Again.", "Ela corta o verso na sua boca. De novo."), "warn");
        }
        for (const [uid, f] of freeing)
          if (f.sid === hit) {
            freeing.delete(uid);
            const q = room.state.players.get(hit);
            if (q)
              say(
                q,
                bi("It's on you — the knots will have to wait.", "Ela está em você — os nós vão ter que esperar."),
                "warn",
              );
          }
        room.survival?.hurt(hit, n);
        o.run.hurt = (o.run.hurt ?? 0) + n;
        const struck = room.state.players.get(hit);
        const sc = room.clients.getById(hit) as WorldClient | undefined;
        if (struck && !struck.downAt && struck.hp > 0) {
          // (the rest) what each does to whom it catches
          if (o.body.last === "grasp") {
            // the Hollow's grasp drags them in to it
            const a = Math.atan2(struck.y - o.body.y, struck.x - o.body.x);
            put(struck, o.body.x + Math.cos(a) * CAUGHT.dragTo, o.body.y + Math.sin(a) * CAUGHT.dragTo);
            if (sc) room.send(sc, "case:fx", { k: "drag" });
          } else if (def.kind === "moth" && o.body.last === "lunge") {
            if (sc) room.send(sc, "case:fx", { k: "dust", ms: CAUGHT.dustMs });
          } else if (
            def.kind === "drowned" &&
            !holds.has(hit) &&
            (nearWater(struck.x, struck.y) ||
              (!!o.flooded && Math.hypot(struck.x - lr.x, struck.y - lr.y) <= CAUGHT.floodR))
          ) {
            holds.set(hit, {
              o,
              x: struck.x,
              y: struck.y,
              until: now + CAUGHT.holdMs,
              next: now + CAUGHT.holdEveryMs,
              n: 0,
            });
            if (sc) room.send(sc, "case:fx", { k: "hold", ms: CAUGHT.holdMs, need: CAUGHT.mash });
          }
        }
        if (struck && (struck.downAt || struck.hp <= 0)) {
          dirty();
          lost(o.run, now, true);
          continue;
        }
        dirty();
        const c = room.clients.getById(hit) as WorldClient | undefined;
        if (c) room.send(c, "dark:hit", { id: o.wire.id, n, shot: false });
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
  /** (the rest) water within the pull's reach of a point */
  const nearWater = (x: number, y: number) => {
    if (waterAt(x, y)) return true;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      if (waterAt(x + Math.cos(a) * CAUGHT.holdR, y + Math.sin(a) * CAUGHT.holdR)) return true;
    }
    return false;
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
        for (const w of o.twin ? [o.wire, o.twin.wire] : [o.wire]) {
          const has = c.view.has(w);
          if (want && !has) c.view.add(w);
          else if (!want && has) c.view.remove(w);
        }
      }
    }
  };
  /** (plan 172 phase 8, the rest) The approach: nearer its lair, its signs thicken — said once a band, going in */
  const approach = new Map<string, number>();
  const approachTick = () => {
    for (const run of runs.values()) {
      if (run.stage !== "open" && run.stage !== "found") continue;
      const l = lairOf(run);
      if (l.level !== 0) continue;
      for (const q of members(run)) {
        const band = q.level === 0 ? approachBand(Math.hypot(q.x - l.x, q.y - l.y)) : 0;
        const was = approach.get(q.sid) ?? 0;
        if (band === was) continue;
        approach.set(q.sid, band);
        if (band < was) continue;
        const c = room.clients.getById(q.sid) as WorldClient | undefined;
        if (c)
          room.send(c, "case:fx", {
            k: "near",
            n: band,
            ev: approachSign(run.def.creature.kind, band),
            held: band === 3 && run.def.taken.length > 0 && !run.freed,
          });
      }
    }
  };
  const slowTick = (now: number) => {
    approachTick();
    // (the fixed spots made with the boot's other work, not on a detective's first case)
    fixed ??= fixedSpots();
    // offers to detectives on duty with none (a won case being read doesn't hold the next one back)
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
      const mine = runs.get(p.uid);
      if ((mine && mine.stage !== "won") || o) continue;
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
    // the taken out of sight — or, once it's found, held at its lair (a restart brings their lives back); lapses (a
    // day: they come back on their own); a won case filed once it's been kept long enough
    for (const run of [...runs.values()]) {
      if (run.stage === "won") {
        if (now - (run.wonAt ?? now) > CASE.keepWonMs) {
          close(run);
          continue;
        }
      } else if (now - run.at > CASE.lapseMs) {
        const p = playerOf(run.by);
        if (p)
          say(
            p,
            bi(
              `Too late: ${run.def.title[0]} — the taken turned up on their own.`,
              `Tarde demais: ${run.def.title[1]} — quem foi levado apareceu sozinho.`,
            ),
            "warn",
          );
        close(run);
        continue;
      }
      // (plan 172 phase 11) a night gone by on an open case: it strikes again — after the third it's gone
      if (run.stage === "open") {
        const dark = !(room.state.hour >= 7 && room.state.hour < 18);
        let morning = false;
        if (nightMs > 0) {
          const at = nightAt.get(run.def.id) ?? run.at;
          if (now - at >= nightMs) {
            nightAt.set(run.def.id, now);
            morning = true;
          }
        } else if (dark) run.dark = true;
        else if (run.dark) {
          run.dark = false;
          morning = true;
        }
        if (morning) {
          const r = strikeAgain(run, rng((now ^ run.by) >>> 0), fits);
          const p = playerOf(run.by);
          if (r === "gone") {
            for (const q of members(run))
              say(
                q,
                bi(
                  `Three nights. ${run.def.title[0]}: it's gone — moved on, till it's someone else's case. Nothing's paid.`,
                  `Três noites. ${run.def.title[1]}: ela se foi — seguiu adiante, até virar caso de outro. Nada é pago.`,
                ),
                "warn",
              );
            run.stage = "lapsed";
            nextOffer.set(run.by, now + CASE.offerEveryMs);
            close(run);
            continue;
          }
          // (the rest) the town talks: a few of them, not the case's own, say so where they stand
          const own = new Set(run.def.people.filter((q) => q.role !== "bystander").map((q) => q.npc));
          const talk = (room.npcMind?.people() ?? []).filter((q) => !own.has(q.key)).slice(0, 12);
          for (let i = 0; i < Math.min(3, talk.length); i++) {
            const who = talk[(hashOf(run.def.id) + i * 5 + (run.nights ?? 0)) % talk.length];
            const l = TOWN_TALK[(i + (run.nights ?? 0)) % TOWN_TALK.length];
            room.npcMind?.sayLine(who.key, biOf({ en: l[0], pt: l[1] }));
          }
          const st = run.strikes?.[run.strikes.length - 1];
          const way = st ? bearingOf(st.x - run.def.scene.x, st.y - run.def.scene.y) : null;
          const far = st ? Math.round(Math.hypot(st.x - run.def.scene.x, st.y - run.def.scene.y) / 10) * 10 : 0;
          for (const q of members(run))
            say(
              q,
              bi(
                `It was out again last night${way && far ? ` — ${far} m ${way[0]} of where it began` : ""}. Fresh marks there. Night ${run.nights} of ${NIGHTS.of}: the town's talking.`,
                `Ela saiu de novo esta noite${way && far ? ` — ${far} m para o ${way[1]} de onde começou` : ""}. Marcas frescas lá. Noite ${run.nights} de ${NIGHTS.of}: a cidade comenta.`,
              ),
              "warn",
            );
          touched(run);
          dirty();
          if (p) sendCase(p, true);
        }
      }
      if (!run.freed)
        for (const t of run.def.taken) {
          room.npcMind?.take(t.npc);
          room.npcMind?.holdTaken(t.npc, run.stage === "open" ? null : heldAt(run));
        }
      // (the creature's out while its detective's in the world — theirs to face, not someone else's to take)
      const here = !!playerOf(run.by);
      if (run.stage === "found" && !outs.has(run.def.id) && here) spawn(run, now);
      else if (outs.has(run.def.id) && !here && outs.get(run.def.id)?.wire.hp !== 0) unspawn(run.def.id);
      // (where its people are: the notebook's waypoints — resent only when they've moved)
      const p = playerOf(run.by);
      if (p && run.stage === "open") sendCase(p);
    }
    // the wall: whoever's in the War Room
    sendWall();
  };
  // (a desk asked for: when — asked again a minute on, not each second; a re-hire after quitting gets one)
  const desking = new Map<number, number>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const giveDesk = async (p: Player) => {
    const now = Date.now();
    if (now - (desking.get(p.uid) ?? 0) < 60_000 || !hired(p)) return;
    desking.set(p.uid, now);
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
        say(p, bi("A desk is yours at the agency (My desk).", "Uma mesa é sua na agência (Minha mesa)."));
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
        // (plan 155: its own body's width — the moth's wings are wide)
        const t = rayMeets(ray, o.body.x, o.body.y, z, range, def.r, def.h);
        if (t !== null && (!best || t < best.t)) {
          const hz = ray.z + Math.sin(ray.pitch) * t;
          best = { o, t, head: hz > z + def.h * 0.8, z };
        }
      }
      // (phase 9, the rest) the Shadowed's twin, nearer along the line: the round goes through it and it's gone
      for (const o of outs.values()) {
        if (!o.twin) continue;
        const def = CREATURES[o.run.def.creature.kind];
        const z = heightAt(o.twin.body.x, o.twin.body.y);
        const t = rayMeets(ray, o.twin.body.x, o.twin.body.y, z, range, def.r, def.h);
        if (t !== null && (!best || t < best.t)) {
          const at = { id: o.twin.wire.id, x: o.twin.body.x, y: o.twin.body.y, z: z + 1 };
          untwin(o, by);
          return { ...at, kind: "spark" as const, head: false, t };
        }
      }
      if (!best) return null;
      const { o, t, head } = best;
      const kind = creatureShot(o.body, damage(t, head), now);
      void by;
      if (kind === "killed") {
        o.wire.hp = 0;
        o.wire.s = CREATURE_STATES.indexOf("gone");
        const run = o.run;
        const tm = setTimeout(() => {
          timers.delete(tm);
          if (runs.get(run.by) === run && run.stage === "found") void won(run);
        }, 1500);
        timers.add(tm);
      }
      return { id: o.wire.id, kind, head, x: o.body.x, y: o.body.y, z: best.z + 1, t };
    },
    lets(p, area) {
      // (plan 172 phase 15: the Tracking Room's a Tracker's)
      if (area.key === "tracking" && !p.admin && rankNow(p) < gate(DET_RANK.tracking)) return false;
      return agencyLets(area, { uid: p.uid, admin: p.admin, jobs: p.jobs });
    },
    runs: () => [...runs.values()],
  };

  return {
    tick(dt, now) {
      if (outs.size) creaturesTick(dt, now);
      if (holds.size) holdsTick(now);
      if (freeing.size) freeTick(now);
      if (now - viewsAt >= 500) {
        viewsAt = now;
        if (outs.size) viewsTick();
      }
      if (now - noticeAt >= 300) {
        // (phase 6: into or out of the Tracking Room — the case sent again, with or without the table)
        for (const q of players()) {
          const at = q.level === room.home && q.area === "tracking";
          if (at === atTable.has(q.sid)) continue;
          if (at) atTable.add(q.sid);
          else atTable.delete(q.sid);
          if (runs.has(q.uid)) sendCase(q, true);
        }
        if (uv.size && noticeAt) cellsTick(now - noticeAt);
        noticeAt = now;
        if (runs.size) noticeTick();
      }
      if (now - slowAt >= 1000) {
        emptyTick();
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
      if (uv.size) room.send(client, "case:uvs", { sids: [...uv] });
    },
    leave(client, p) {
      atTable.delete(client.sessionId);
      if (uv.delete(client.sessionId)) sendUvs();
      wallSent.delete(client.sessionId);
      offers.delete(p.uid);
      nextOffer.delete(p.uid);
      arrived.delete(p.uid);
      sent.delete(p.uid);
      if (isKit(p.held)) p.held = "";
      for (const run of runs.values()) run.helpers = run.helpers.filter((u) => u !== p.uid);
    },
    dispose() {
      for (const t of timers) clearTimeout(t);
      if (saveAt) save();
      for (const id of [...outs.keys()]) unspawn(id);
      room.cases = null;
    },
  };
});
