// (plan 149) The detective's numbers and rules as my side needs them — small copies of shared cases.ts' (importing
// that module's values here would put the whole case generator on the world page: docs/memory page-budget-traps;
// case-math.test.ts checks each copy agrees) — and the pure bits the prompts, the chime, the scene's pictures and the
// Mind Place work out: which clue E looks at with what's in my hand, how fast the chime rings, the tape round the
// scene, how a creature reads (shrouded, bare, a shadow only to those not on its case), what's in a photo's frame.

/** shared cases.ts CLUE_TOOLS / CLUE_REACH / CHIME_R / KIT_ITEMS / CREATURE_STATES / WAR_ROOM / AGENCY_ROOMS */
export type ClueTool = "eye" | "magnifier" | "printkit" | "uv";
export const CLUE_REACH: Record<ClueTool, number> = { eye: 2.2, magnifier: 1.6, printkit: 1.4, uv: 7 };
export const CHIME_R = 5;
export const KIT_ITEMS = ["magnifier", "printkit"] as const;
export type KitItem = (typeof KIT_ITEMS)[number];
export const isKitItem = (k: unknown): k is KitItem => k === "magnifier" || k === "printkit";
export const CREATURE_STATES = ["lurk", "stalk", "strike", "recoil", "gone"] as const;
export type CreatureState = (typeof CREATURE_STATES)[number];
export const WAR_ROOM = "war-room";
export const AGENCY_ROOMS = ["tracking", "war-room"] as const;
/** shared cases.ts CASE.rhymeR: the rhyme heard within this (m) */
export const RHYME_R = 10;
/** world-server features/detective.ts: a witness asked within ASK_REACH (m; mine a little inside), clues photographed
 *  within PHOTO_REACH, the UV's cone (rad either side of where I face) */
export const ASK_REACH = 3.2;
export const PHOTO_REACH = 12;
export const UV_CONE = 0.6;
/** a client walked up with a case: E takes it within this (m) */
export const OFFER_NEAR = 3.5;

/** shared cases.ts agencyLets (F5a): may this person go into this room of the HQ (its floor only) */
export function agencyLets(
  a: { key: string; kind?: string; ownerId?: number | null },
  who: { uid: number; admin: boolean; jobs: string },
): boolean {
  const room = (AGENCY_ROOMS as readonly string[]).includes(a.key) || (a.kind === "private" && a.ownerId != null);
  if (!room || who.admin) return true;
  if (a.ownerId != null && a.ownerId === who.uid) return true;
  return who.jobs.split(",").includes("detective");
}

// ── the scene ──
export interface ClueAt {
  id: string;
  x: number;
  y: number;
  z: number;
  level: number;
  tool: ClueTool;
  found: boolean;
}
type Me = { x: number; y: number; level: number };

/** The nearest clue not yet found on my floor within CHIME_R (L.A. Noire's chime), or null. UV's only chime once the
 *  UV's on — they're nothing to the eye. */
export function chimeNear(clues: readonly ClueAt[], me: Me, uvLit: boolean): { id: string; d: number } | null {
  let best: { id: string; d: number } | null = null;
  for (const c of clues) {
    if (c.found || c.level !== me.level || (c.tool === "uv" && !uvLit)) continue;
    const d = Math.hypot(c.x - me.x, c.y - me.y);
    if (d <= CHIME_R && (!best || d < best.d)) best = { id: c.id, d };
  }
  return best;
}
/** How often the chime rings at `d` m from it (ms): slow at the edge, quick on top of it. */
export function chimeEvery(d: number): number {
  const k = Math.max(0, Math.min(1, d / CHIME_R));
  return Math.round(380 + k * k * 1500);
}

/** (rad) how far off (x, y) is from facing `yaw` */
export function offFacing(me: { x: number; y: number }, yaw: number, x: number, y: number): number {
  const a = Math.atan2(y - me.y, x - me.x);
  return Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)));
}

export type Hand = { held: string; torch: boolean; uv: boolean; yaw: number };
/** What E does at a clue here: the nearest not yet found in its tool's reach — `ok` with the right thing in hand (the
 *  server's checks: features/detective.ts case:look), else what it `need`s. UV's: only lit, and faced. */
export function lookAt(
  clues: readonly ClueAt[],
  me: Me,
  hand: Hand,
): { id: string; ok: true } | { id: string; ok: false; need: ClueTool } | null {
  let best: ClueAt | null = null;
  let bd = Number.POSITIVE_INFINITY;
  for (const c of clues) {
    if (c.found || c.level !== me.level) continue;
    const d = Math.hypot(c.x - me.x, c.y - me.y);
    if (c.tool === "uv") {
      if (!hand.torch || !hand.uv || d > CLUE_REACH.uv || offFacing(me, hand.yaw, c.x, c.y) > UV_CONE) continue;
    } else if (d > CLUE_REACH[c.tool]) continue;
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  if (!best) return null;
  const ok =
    best.tool === "eye" ||
    best.tool === "uv" ||
    (best.tool === "magnifier" && hand.held === "magnifier") ||
    (best.tool === "printkit" && hand.held === "printkit");
  return ok ? { id: best.id, ok: true } : { id: best.id, ok: false, need: best.tool };
}

/** How a clue of my case is drawn: found — its evidence marker; not yet — a faint glint once near (UV's: only in my
 *  UV beam), or nothing. */
export function clueShown(c: ClueAt, me: Me, hand: Hand): "marker" | "glint" | "uv" | null {
  if (c.level !== me.level) return null;
  if (c.found) return "marker";
  const d = Math.hypot(c.x - me.x, c.y - me.y);
  if (c.tool === "uv")
    return hand.torch && hand.uv && d <= CLUE_REACH.uv * 1.3 && offFacing(me, hand.yaw, c.x, c.y) <= UV_CONE * 1.2
      ? "uv"
      : null;
  return d <= CHIME_R * 1.6 ? "glint" : null;
}

/** The scene's tape: posts round it (its middle, its reach), every ~`gap` m, at least 8. */
export function tapeRing(scene: { x: number; y: number; r: number }, gap = 4): { x: number; y: number }[] {
  const n = Math.max(8, Math.round((Math.PI * 2 * scene.r) / gap));
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push({
      x: Math.round((scene.x + Math.cos(a) * scene.r) * 100) / 100,
      y: Math.round((scene.y + Math.sin(a) * scene.r) * 100) / 100,
    });
  }
  return out;
}

/** In the frame (a point on screen, the view `w` × `h` px), with a margin (a share of the smaller side) */
export function inFrame(p: { x: number; y: number }, w: number, h: number, margin = 0.04): boolean {
  const m = Math.min(w, h) * margin;
  return p.x >= m && p.y >= m && p.x <= w - m && p.y <= h - m;
}

// ── the creatures ──
/** A creature as I see it: on my case (or the War Room wall's I help on), its shroud as it is — 0 bare, 1 whole;
 *  anyone else's, a shadow only (guardrail: the map's nights aren't a monster zoo). */
export function creatureLook(sh: number, member: boolean): { dark: number; shadow: boolean } {
  if (!member) return { dark: 1, shadow: true };
  return { dark: Math.max(0, Math.min(1, sh / 100)), shadow: false };
}
/** Its state by its number on the wire (Creature.s) */
export const creatureState = (s: number): CreatureState => CREATURE_STATES[s] ?? "lurk";
/** The clip a creature's model plays for its state (the models: idle, move, strike, recoil, die) */
export function creatureClip(s: CreatureState, moving: boolean): "idle" | "move" | "strike" | "recoil" | "die" {
  if (s === "gone") return "die";
  if (s === "strike") return "strike";
  if (s === "recoil") return "recoil";
  return moving || s === "stalk" ? "move" : "idle";
}

// ── the board ──
export type Verdict = "truth" | "doubt" | "lie";
/** A stage said */
export function stageName(stage: string, pt: boolean): string {
  if (stage === "found") return pt ? "Encontrado — enfrente-o" : "Found — face it";
  if (stage === "won") return pt ? "Resolvido" : "Solved";
  if (stage === "lapsed") return pt ? "Tarde demais" : "Too late";
  return pt ? "Investigando" : "Investigating";
}
/** How far along a case is: clues found, statements heard and judged, questions answered (0–1) */
export function caseProgress(v: {
  clues: { found: boolean }[];
  people: { says: { a?: unknown; judged?: unknown }[] }[];
  questions: { answered?: string }[];
}): number {
  const clues = v.clues.length || 1;
  const says = v.people.reduce((n, p) => n + p.says.length, 0) || 1;
  const qs = v.questions.length || 1;
  const found = v.clues.filter((c) => c.found).length / clues;
  const judged = v.people.reduce((n, p) => n + p.says.filter((s) => s.judged).length, 0) / says;
  const answered = v.questions.filter((q) => q.answered).length / qs;
  return Math.round((found * 0.4 + judged * 0.2 + answered * 0.4) * 100) / 100;
}
