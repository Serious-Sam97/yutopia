import { createHmac } from "node:crypto";
import type { SavedWeather, WorldObjectDef } from "@yutopia/shared";
import type { CrimeDay, CrimeKept } from "@yutopia/shared/crime";
import type { GroundsEdits } from "@yutopia/shared/grounds-edits";
import type { Inventory } from "@yutopia/shared/inventory";
import type { JobState, Wallet } from "@yutopia/shared/jobs";
import type { PetOut, PetRecord } from "@yutopia/shared/pets";
import { config } from "./config.ts";
import { metrics } from "./metrics.ts";

/** (plan 126) one person's trust with one animal (shared animals/mind.ts Trust), whether it's their friend, its name. */
export interface SavedTrust {
  id: string;
  kind: string;
  v: number;
  day: number;
  friend: boolean;
  name: string;
}

// A non-2xx answer from the API; `status` tells a refusal (4xx) from an outage.
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

// The internal calls' signature (apps/api VerifyInternalSignature): HMAC-SHA256 with
// YUTOPIA_INTERNAL_SECRET over "{ts}.{METHOD}.{path?query}.{raw body}", hex. Both
// ways: our calls to the API, and the API's pushes to us (/internal/push).
export function signInternal(ts: string, method: string, path: string, raw: string): string {
  return createHmac("sha256", config.internalSecret())
    .update(`${ts}.${method.toUpperCase()}.${path}.${raw}`)
    .digest("hex");
}

// Signed calls to Yutopia's API, /api/internal/* (apps/api InternalController).
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const raw = body === undefined ? "" : JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000).toString();
  const full = `/api/internal${path}`;
  // (a network failure or a timeout counted like an error answer: most callers let it pass)
  const res = await fetch(`${config.apiInternal}${full}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-Yutopia-Timestamp": ts,
      "X-Yutopia-Signature": signInternal(ts, method, full, raw),
    },
    body: raw || undefined,
    signal: AbortSignal.timeout(8000),
  }).catch((e: unknown) => {
    metrics.inc("api_errors_total");
    throw e;
  });
  if (!res.ok) metrics.inc("api_errors_total");
  if (!res.ok)
    throw new ApiError(`API ${method} ${path} → ${res.status} ${(await res.text()).slice(0, 200)}`, res.status);
  return (await res.json()) as T;
}

export interface WorldInfo {
  name: string;
  mapKey: string;
  seeded: boolean;
  objects: WorldObjectDef[];
  layout?: unknown;
  // the building as walls, slabs and rooms (shared structure/: version 4, the truth — phase 6)
  structure?: unknown;
  playlists?: unknown; // the YouTube playlists played here (features/media.ts)
  loot?: unknown; // the Grounds' loot: spots, the night's budget, drops (features/survival.ts)
  vortex?: unknown; // Vortex's memory: his scars, the grudge (features/vortex.ts, plan 88 phase 4)
  detective?: unknown; // (plan 149) the detective's record (features/detective.ts)
  economy?: unknown; // (plan 144) the economy an admin set (features/money.ts; null: shared jobs.ts's defaults)
  karts?: unknown; // the Kart Park's record (features/karts.ts)
  strike?: unknown; // the Strike Park's ranks and stats, by account (features/strike.ts, plan 115 phase 96)
  builder?: unknown; // (plan 148) the trees cut and the builders' contracts (features/builder.ts)
  // the steps' volume an admin set (WorldRoom mod:steps), and the weather's (mod:weatherVol)
  sound?: {
    steps?: unknown;
    by?: unknown;
    at?: unknown;
    weather?: unknown;
    weatherBy?: unknown;
    weatherAt?: unknown;
    music?: unknown; // build mode's and God mode's music (mod:buildMusic, plan 124)
    musicBy?: unknown;
    musicAt?: unknown;
  } | null;
  weather?: unknown; // the ground and the call in force when last saved (shared weather.ts SavedWeather)
  edits?: GroundsEdits; // god mode's edits to the Grounds as published (features/godmode.ts)
  npcs?: unknown; // the world's cast (cast.ts, docs/plan/120): null till the town's people are seeded
}

// A survivor (docs/plan/30-the-dark.md, phase 2): what they carry, their vitals
// (stamina always comes back: not kept), the pages they've found, whether the
// gatehouse locker has given them their first (loaded) revolver, the day (shared
// dayOf) the lobby's locker last gave them its kit.
export interface SurvivorRecord {
  inventory: Omit<Inventory, "pages">;
  vitals: { hp: number; wm: number; bat: number };
  pages: string[];
  issued: boolean;
  kitDay?: number | null;
}

export interface PresenceEntry {
  user_id: number;
  name: string;
  area: string | null;
  area_name: string | null;
  status: string;
}

/** An NPC's bond as the API keeps it: their key, the other ("u:<uid>", "n:<key>"), −100…100, times met, when (ms). */
export interface SavedBond {
  npc: string;
  other: string;
  v: number;
  n: number;
  at: number;
}
export const api = {
  world: () => call<WorldInfo>("GET", "/world"),
  // everyone with an account (features/spot.ts: what's left of anyone gone comes down)
  members: () => call<{ ids: number[] }>("GET", "/members"),
  // what an admin did (docs/plan/48-the-admin.md): the API keeps the log
  adminLog: (e: { adminId: number; kind: string; targetId?: number; target?: string; detail?: string }) =>
    call<{ ok: boolean }>("POST", "/admin-log", e),
  seed: (objects: WorldObjectDef[]) => call<{ objects: WorldObjectDef[] }>("POST", "/world/seed", { objects }),
  putPlaylists: (playlists: unknown[]) => call("PUT", "/world/playlists", { playlists }),
  putKarts: (record: unknown) => call("PUT", "/world/karts", { record }),
  putStrike: (record: unknown) => call("PUT", "/world/strike", { record }),
  putBuilder: (record: unknown) => call("PUT", "/world/builder", { record }),
  putDetective: (record: unknown) => call("PUT", "/world/detective", { record }),
  putSound: (sound: {
    steps: number;
    by: string | null;
    at: number;
    weather: number;
    weatherBy: string | null;
    weatherAt: number;
    music: number;
    musicBy: string | null;
    musicAt: number;
  }) => call("PUT", "/world/sound", { sound }),
  putWeather: (weather: SavedWeather) => call("PUT", "/world/weather", { weather }),
  // Vortex's memory (docs/plan/88-vortex-fight.md phase 4): his scars today, the grudge
  putVortex: (vortex: unknown) => call("PUT", "/world/vortex", { vortex }),
  // how the NPCs feel about people (docs/plan/123-npcs-alive.md): all of them, and the changed kept
  npcBonds: () => call<{ bonds: SavedBond[] }>("GET", "/npc-bonds"),
  putNpcBonds: (bonds: SavedBond[]) => call("PUT", "/npc-bonds", { bonds }),
  // (plan 126) a person's trust with the animals they've fed: theirs when they come, the changed kept
  animalTrust: (uid: number) => call<{ trust: SavedTrust[] }>("GET", `/animal-trust?user=${uid}`),
  putAnimalTrust: (trust: (SavedTrust & { user: number })[]) => call("PUT", "/animal-trust", { trust }),
  // god mode (docs/plan/53-the-god-mode.md): an admin's draft (by its id: plan 55), a revision, the next one
  groundsDraft: (id: number) =>
    call<{ draft: { userId: number; name: string; baseRev: number; data: GroundsEdits } | null }>(
      "GET",
      `/grounds/drafts/${id}`,
    ),
  groundsRevision: (rev: number) =>
    call<{ revision: { rev: number; data: GroundsEdits } }>("GET", `/grounds/revisions/${rev}`),
  publishGrounds: (b: {
    adminId: number;
    data: GroundsEdits;
    note?: string;
    baseRev: number;
    rollbackOf?: number | null;
    draftId?: number;
  }) => call<{ revision: { rev: number } }>("POST", "/grounds/revisions", b),
  // the cast's town people, once (docs/plan/120-god-mode-npcs.md): the cast as it is after
  seedNpcs: (npcs: unknown[]) => call<{ npcs: unknown[]; seeded: boolean }>("POST", "/npcs/seed", { npcs }),
  putObject: (o: WorldObjectDef) => call<{ object: WorldObjectDef }>("PUT", "/objects", o),
  // the building's structure, whole (docs/plan/72-the-3d-core.md, phase 6)
  putStructure: (structure: unknown) => call("PUT", "/world/structure", { structure }),
  deleteObject: (uid: string) => call("DELETE", `/objects/${encodeURIComponent(uid)}`),
  // a cartridge someone uploaded (game room)
  game: (gameId: number) =>
    call<{ game: { id: string; system: string; title: string; color: string; players: number } }>(
      "GET",
      `/games/${gameId}`,
    ),
  // the desk that's yours (among `desks`); `assign`: give you a free one if you have none
  desk: (userId: number, desks: string[], assign = true, release = false) =>
    call<{ desk: string | null }>("POST", "/desk", { user_id: userId, desks, assign, ...(release ? { release } : {}) }),
  // where this person arrives when they picked a spot of their own (null: the world's)
  spawn: (userId: number) =>
    call<{ spawn: { x: number; y: number; level?: number | null } | null }>("GET", `/spawn/${userId}`),
  putSpawn: (userId: number, spawn: { x: number; y: number; level?: number } | null) =>
    call("PUT", `/spawn/${userId}`, { spawn }),
  // where someone was when they last left (they come back there: docs/plan/36-the-ghost.md), and
  // which way they faced (a byte, 256 a turn: shared move yawToByte)
  lastSpot: (userId: number) =>
    call<{ spot: { x: number; y: number; level: number; yaw: number } | null }>("GET", `/last-spot/${userId}`),
  putLastSpots: (spots: { user_id: number; x: number; y: number; level: number; yaw: number }[]) =>
    call("PUT", "/last-spots", { spots }),
  // who's in the world and where (the phone's contacts show it)
  presence: (people: PresenceEntry[]) => call("POST", "/presence", { people }),
  vortexLine: (context: { event: string; user_id: number | null; n?: number; gun?: string }) =>
    call<{ line: string | null; mood?: string; personal: boolean }>("POST", "/vortex", context),
  // someone's pets (features/pets.ts): all of them, a new one, a change, one let go
  pets: (userId: number) => call<{ pets: PetRecord[] }>("GET", `/pets/${userId}`),
  // every living pet out in the world, whoever's (docs/plan/51-the-pet.md): put back at the room's start
  petsOut: () => call<{ pets: PetOut[] }>("GET", "/pets-out"),
  createPet: (userId: number, pet: Omit<PetRecord, "id">) => call<{ pet: PetRecord }>("POST", `/pets/${userId}`, pet),
  savePet: (userId: number, petId: number, patch: Partial<PetRecord>) =>
    call<{ pet: PetRecord }>("PUT", `/pets/${userId}/${petId}`, patch),
  deletePet: (userId: number, petId: number) => call("DELETE", `/pets/${userId}/${petId}`),
  // (plan 144) someone's money and jobs; a change of their money (refused — 422 — when it'd go below zero); their jobs
  money: (userId: number) => call<{ wallet: Wallet; jobs: JobState[] }>("GET", `/money/${userId}`),
  // (plan 150) `op`: this change's own id — sent again after a lost answer, the API moves it once (the first result)
  moneyChange: (c: {
    user_id: number;
    cash: number;
    bank: number;
    why: string;
    detail?: string;
    by?: number;
    op?: string;
  }) => call<{ wallet: Wallet; repeat?: boolean }>("POST", "/money", c),
  // (plan 169 phase 1) what the law keeps: someone's state and their priors this week; a booking on the record, once
  lawOf: (userId: number) => call<{ state: LawKept | null; priors: number }>("GET", `/law/${userId}`),
  putLaw: (userId: number, state: LawKept) => call<{ kept: boolean }>("PUT", `/law/${userId}`, state),
  lawRecord: (r: {
    op: string;
    user: number;
    name: string;
    charges: string[];
    stars: number;
    officer: string;
    at: number;
  }) => call<{ kept: boolean; repeat?: boolean }>("POST", "/law/records", r),
  lawRecords: () =>
    call<{ records: { uid: number; name: string; charges: string[]; stars: number; by: string; at: number }[] }>(
      "GET",
      "/law/records",
    ),
  // (plan 170 phase 1) what a criminal's work keeps: someone's hot cash and goods; the town's day
  crimeOf: (userId: number) => call<{ state: CrimeKept | null }>("GET", `/crime/${userId}`),
  putCrime: (userId: number, state: CrimeKept) => call<{ kept: boolean }>("PUT", `/crime/${userId}`, state),
  crimeDay: (day: number) => call<CrimeDay>("GET", `/crime/day/${day}`),
  putCrimeDay: (day: number, d: CrimeDay) => call<{ kept: boolean }>("PUT", `/crime/day/${day}`, d),
  putJobs: (userId: number, jobs: JobState[]) => call<{ jobs: JobState[] }>("PUT", `/jobs/${userId}`, { jobs }),
  // the dark: someone's pockets and vitals (null: never been out), saved; the Grounds' loot
  survivor: (userId: number) => call<{ survivor: SurvivorRecord | null }>("GET", `/survivors/${userId}`),
  saveSurvivor: (userId: number, s: SurvivorRecord) => call("PUT", `/survivors/${userId}`, s),
  putLoot: (loot: unknown) => call("PUT", "/world/loot", { loot }),
  // a call that ended (features/phone.ts): written into the thread, for Recents and "missed"
  phoneCall: (c: { from: number; to: number[]; end: string; secs: number; video: boolean; answered: number[] }) =>
    call("POST", "/phone/calls", c),
  /** (plan 173) a job's person texts someone (their own thread) */
  npcText: (t: { user_id: number; who: string; name: string; body: string; pt: string; app: string }) =>
    call("POST", "/phone/npc-text", t),
  // how the game ran for the players (features/perf.ts): a minute's reports at a time
  perfReports: (reports: PerfRow[]) => call<{ saved: number }>("POST", "/perf-reports", { reports }),
  // the GPS: someone's phone book (only they see where someone sharing is)
  phoneContacts: (userId: number) => call<{ ids: number[] }>("GET", `/phone/contacts/${userId}`),
  /** (plan 173) of these, whom someone may ring — a text's rule (contacts, a conversation, a group together) */
  phoneReachable: (userId: number, to: number[]) =>
    call<{ ids: number[] }>("GET", `/phone/reachable/${userId}?to=${to.join(",")}`),
};

/** (plan 169 phase 1) someone's state as the law keeps it: the stars and what for, the cell's time left (ms — counted
 *  only while they're in the world), who booked them, the badge's strikes (of which day) and fired till */
export interface LawKept {
  stars: number;
  charges: string[];
  jailLeft: number;
  booked: { by: string; charges: string[]; stars: number } | null;
  strikes: number;
  strikeDay: number;
  firedTill: number;
}

// One player's report as the API keeps it (docs/plan/39-the-telemetry.md)
export interface PerfRow {
  user_id: number;
  at: number; // ms
  session: string;
  version: string; // the client's build (docs/plan/40-the-version.md)
  secs: number;
  view: string;
  quality: string;
  level: number;
  area: string;
  x: number;
  y: number;
  fps: number;
  frame_med: number;
  frame_p95: number;
  frame_worst: number;
  gap_p95: number;
  over33: number;
  over50: number;
  long_tasks: number;
  draws: number | null;
  ping_med: number | null;
  ping_p95: number | null;
  snaps: number;
  browser: string;
  gpu: string;
  stages: Record<string, number>;
  machine: Record<string, unknown>;
  context: Record<string, unknown>;
}
