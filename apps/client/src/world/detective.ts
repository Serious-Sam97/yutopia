import type { ServerMessages } from "@yutopia/shared";
import type { CaseView } from "@yutopia/shared/cases";
import { JOBS } from "@yutopia/shared/jobs";
import { lang } from "@/lib/i18n";
import { mixer } from "./audio";
import {
  ASK_REACH,
  type ClueAt,
  chimeEvery,
  chimeNear,
  creatureState,
  type Hand,
  isKitItem,
  KIT_ITEMS,
  lookAt,
  OFFER_NEAR,
  offFacing,
  PHOTO_REACH,
  RHYME_R,
  WAR_ROOM,
} from "./case-math";
import type { WorldController } from "./controller";
import { loadGrounds } from "./grounds-load";
import { hud, lampBig, lampFeed, lampSay } from "./store";

// (plan 149) The detective's work on my side: the server's word into the HUD (my case, a client's offer, the War Room
// wall's case, a clue found, the case won, my UV, God mode's written cases), the prompts — the kit at the agency's
// reception, a client come up with a case, a clue to look at with what's in my hand, a witness to ask, the rhyme said
// near the Hollow Man, the War Room's wall —, the keys (U the torch's UV, J the Mind Place), the kit from a quick slot,
// the chime near a clue (L.A. Noire's), photographs (the phone's camera: its shot — phone/camera.ts — sends the clues
// in its frame), the waypoint to the scene and then the lair, and the pictures: the scene (tp/case3d.ts) and the
// creatures (world/creatures.ts), each a lazy chunk loaded when there's something to draw. The server decides
// everything (world-server features/detective.ts); these only ask.

type Prompt = { objectId: string; kind: string; label: string };
export type CaseHost = Pick<
  WorldController,
  "room" | "me" | "level" | "send" | "tp" | "homeFloor" | "onFrame" | "walker" | "cars" | "G"
>;
type Room = NonNullable<WorldController["room"]>;
type MeP = { x: number; y: number; yaw: number; torch: boolean; held: string; area: string; downAt: number };

const pt = () => lang() === "pt";
const mine = (room: Room | null | undefined): MeP | undefined =>
  room ? (room.state.players.get(room.sessionId) as MeP | undefined) : undefined;
const byteToYaw = (b: number) => ((b & 255) / 256) * 2 * Math.PI;
const isDetective = () => hud.get().jobs.some((j) => j.job === "detective" && j.hired);
const onDuty = () => hud.get().jobs.some((j) => j.job === "detective" && j.hired && j.onDuty);
/** the case I work on: mine, or (in the War Room, a detective with none) the wall's */
export function workingCase(c: CaseHost): CaseView | null {
  const h = hud.get();
  if (h.case) return h.case;
  return h.caseWall && inWarRoom(c) && onDuty() ? h.caseWall : null;
}
export function inWarRoom(c: CaseHost): boolean {
  return c.level === c.homeFloor() && mine(c.room)?.area === WAR_ROOM;
}

// ── the server's word ──
let host: CaseHost | null = null;
export function caseMessages(room: Room, c: CaseHost) {
  host = c;
  room.onMessage("case", (m: ServerMessages["case"]) => {
    const was = hud.get().case;
    hud.set({ case: m });
    news(was, m);
    // (my case gone: the Mind Place on it shut — the wall's may stay)
    if (!m && hud.get().panel.kind === "mind" && hud.get().panel.objectId !== "wall")
      hud.set({ panel: { kind: null } });
    way();
  });
  room.onMessage("case:offer", (m: ServerMessages["case:offer"]) => {
    const was = hud.get().caseOffer;
    hud.set({ caseOffer: m });
    if (m && m.id !== was?.id) {
      const P = pt();
      lampSay(m.client.name, m.brief[P ? 1 : 0], 9000);
      lampFeed(`${P ? "Um caso" : "A case"} · ${m.title[P ? 1 : 0]}`, "gold");
      ring(1);
    }
  });
  room.onMessage("case:wall", (m: ServerMessages["case:wall"]) => hud.set({ caseWall: m }));
  room.onMessage("case:found", (m: ServerMessages["case:found"]) => {
    const at = Date.now();
    hud.set({ caseFound: { ...m, at } });
    sting();
    setTimeout(() => {
      if (hud.get().caseFound?.at === at) hud.set({ caseFound: null });
    }, 9000);
  });
  room.onMessage("case:won", (m: ServerMessages["case:won"]) => {
    const at = Date.now();
    hud.set({ caseWon: { ...m, at } });
    const P = pt();
    lampBig(
      P ? "Caso encerrado" : "Case closed",
      `§${m.pay}${m.saved.length ? ` · ${m.saved.join(", ")} ${P ? "de volta" : "back"}` : ""}`,
      7000,
    );
    setTimeout(() => {
      if (hud.get().caseWon?.at === at) hud.set({ caseWon: null });
    }, 14_000);
  });
  room.onMessage("case:uv", (m: ServerMessages["case:uv"]) => {
    hud.set({ caseUv: !!m.on });
    if (c.tp) c.tp.uvMine = !!m.on;
  });
  room.onMessage("case:written", (m: ServerMessages["case:written"]) => hud.set({ caseWritten: m }));
  // (an offer waiting, the wall if I'm in the War Room: asked once I'm in)
  room.send("case:mine", {});
  if (!shotHooked) {
    shotHooked = true;
    document.addEventListener("case:shot", () => {
      if (host) photo(host);
    });
  }
}
let shotHooked = false;

/** What changed of my case, said */
function news(was: CaseView | null, now: CaseView | null) {
  const P = pt();
  const L = P ? 1 : 0;
  if (now && was?.id !== now.id)
    lampBig(now.title[L], P ? "Caso aceito — J abre o Palácio da Mente" : "Case taken — J opens the Mind Place", 6000);
  else if (now && was && was.stage !== "found" && now.stage === "found") {
    const lair = now.creature.lair?.name[L] ?? "";
    lampBig(P ? "Encontrado" : "Found", lair ? `${P ? "Vá até" : "Go to"} ${lair}` : "", 6000);
  }
  if (now && was?.id === now.id) {
    const heard = (v: CaseView) => v.people.reduce((n, p) => n + p.says.filter((s) => s.a).length, 0);
    if (heard(now) > heard(was)) lampFeed(P ? "Anotado no caderno (J)" : "In the notebook (J)", "info");
  }
}

// ── the waypoint: the scene till it's found, then the lair ──
let wayKey = "";
let wayName = "";
function way() {
  const v = hud.get().case;
  const to =
    v && v.stage === "open" && v.scene.level === 0
      ? { x: Math.round(v.scene.x), y: Math.round(v.scene.y), name: v.title[pt() ? 1 : 0] }
      : v && v.stage === "found" && v.creature.lair && v.creature.lair.level === 0
        ? {
            x: Math.round(v.creature.lair.x),
            y: Math.round(v.creature.lair.y),
            name: v.creature.lair.name[pt() ? 1 : 0],
          }
        : null;
  const key = to ? `${to.x},${to.y}|${to.name}` : "";
  if (key === wayKey) return;
  wayKey = key;
  hud.set((s) => {
    const wp = s.lamp.waypoint;
    if (to) {
      wayName = to.name;
      return { lamp: { ...s.lamp, waypoint: to } };
    }
    return wp && wp.name === wayName ? { lamp: { ...s.lamp, waypoint: null } } : {};
  });
}

// ── sounds: the chime near a clue, the sting of one found, the phone's ring of an offer ──
function tone(freqs: [number, number][], vol: number, len: number, type: OscillatorType = "sine") {
  try {
    const ctx = mixer.ensure();
    const t = ctx.currentTime;
    for (const [f, dt] of freqs) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + dt);
      g.gain.linearRampToValueAtTime(vol, t + dt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + len);
      o.connect(g).connect(mixer.buses.effects);
      o.start(t + dt);
      o.stop(t + dt + len + 0.05);
    }
  } catch {}
}
const chime = (k: number) =>
  tone(
    [
      [1318.5, 0],
      [1975.5, 0.08],
    ],
    0.035 + 0.05 * k,
    0.6,
  );
const sting = () =>
  tone(
    [
      [392, 0],
      [523.3, 0.1],
      [784, 0.2],
    ],
    0.08,
    1.1,
    "triangle",
  );
const ring = (n: number) => {
  for (let i = 0; i < n; i++)
    tone(
      [
        [880, i * 0.4],
        [1108.7, i * 0.4 + 0.12],
      ],
      0.05,
      0.3,
    );
};

// ── the clocks ──
type Case3 = import("./tp/case3d").Case3;
let c3: Case3 | null = null;
let c3For: unknown = null;
let c3Loading: Promise<Case3 | null> | null = null;
let c3Off: (() => void) | null = null;
type Creatures = import("./creatures").CreatureLife;
let cr: Creatures | null = null;
let crFor: unknown = null;
let crLoading = false;
let chimeAt = 0;

function handOf(c: CaseHost): Hand & { at: { x: number; y: number; level: number } } {
  const me = mine(c.room);
  const at = c.walker?.where() ?? { x: c.me.x, y: c.me.y };
  return {
    held: String(me?.held ?? ""),
    torch: !!me?.torch,
    uv: hud.get().caseUv,
    yaw: byteToYaw(Number(me?.yaw ?? 0)),
    at: { x: at.x, y: at.y, level: c.level },
  };
}

function ensure3d(c: CaseHost): void {
  const tp = c.tp;
  if (!tp || (c3 && c3For === tp) || c3Loading) return;
  c3Loading = Promise.all([import("./tp/case3d"), loadGrounds()]).then(([m, G]) => {
    c3Loading = null;
    if (c.tp !== tp) return null;
    c3?.dispose();
    c3Off?.();
    c3 = new m.Case3(tp, G);
    c3For = tp;
    c3Off = c.onFrame(() => {
      const v = workingCase(c);
      const h = handOf(c);
      c3?.frame(v, h.at, h);
    });
    return c3;
  });
}
function drop3d() {
  c3Off?.();
  c3Off = null;
  c3?.dispose();
  c3 = null;
  c3For = null;
}

/** A few times a second: the pictures loaded when there's something to draw, the chime, the offer's clock. */
export function caseTick(c: CaseHost) {
  const h = hud.get();
  const v = workingCase(c);
  // (the scene's pictures: while I've a case — or the wall's — out here)
  if (v && c.tp) ensure3d(c);
  else if (c3 && (!v || !c.tp)) drop3d();
  // (the creatures: once any are sent me)
  const room = c.room;
  const n = room?.state.creatures?.size ?? 0;
  if (n > 0 && c.tp && !crLoading && (!cr || crFor !== c.tp)) {
    crLoading = true;
    const tp = c.tp;
    void import("./creatures").then((m) => {
      crLoading = false;
      if (c.tp !== tp) return;
      cr?.dispose();
      cr = new m.CreatureLife(c);
      crFor = tp;
    });
  } else if (cr && !c.tp) {
    cr.dispose();
    cr = null;
    crFor = null;
  }
  if (c.tp && c.tp.uvMine !== h.caseUv) c.tp.uvMine = h.caseUv;
  // the offer's gone by its clock
  if (h.caseOffer && Date.now() > h.caseOffer.until) hud.set({ caseOffer: null });
  // the chime (on foot, on the scene's floor)
  if (v && !c.cars?.inCar()) {
    const hand = handOf(c);
    const near = chimeNear(v.clues as ClueAt[], hand.at, hand.torch && hand.uv);
    const now = performance.now();
    if (near && now >= chimeAt) {
      chime(1 - near.d / 5);
      chimeAt = now + chimeEvery(near.d);
    } else if (!near) chimeAt = 0;
  }
}

// ── photographs (the phone's camera: phone/camera.ts dispatches "case:shot" with each shot) ──
function photo(c: CaseHost) {
  const v = workingCase(c);
  const tp = c.tp;
  if (!v || !tp) return;
  const e = tp.camera.matrixWorld.elements;
  // (three: the camera looks down its −z; x, z → the land's x, z)
  const yaw = Math.atan2(-e[10], -e[8]);
  const at = handOf(c).at;
  const ids = v.clues
    .filter(
      (q) =>
        q.found &&
        !q.photo &&
        q.level === at.level &&
        Math.hypot(q.x - at.x, q.y - at.y) <= PHOTO_REACH - 0.5 &&
        offFacing(at, yaw, q.x, q.y) < 0.6,
    )
    .map((q) => q.id);
  if (ids.length) c.send("case:photo", { clues: ids });
}

// ── E's prompts ──
const CLUE_WORD: Record<string, [string, string]> = {
  prints: ["Prints", "Pegadas"],
  torn: ["Something torn", "Algo rasgado"],
  dropped: ["Something dropped", "Algo caído"],
  scratch: ["Scratches", "Arranhões"],
  lamp: ["A dead lamp", "Um poste apagado"],
  glitch: ["A flicker in the air", "Uma falha no ar"],
  mark: ["Marks", "Marcas"],
  wet: ["Something wet", "Algo molhado"],
  page: ["A page", "Uma página"],
  ash: ["Ash", "Cinza"],
  dust: ["Dust", "Pó"],
  bark: ["Splinters", "Lascas"],
  weed: ["Weed", "Alga"],
  hand: ["A smudge", "Uma mancha"],
};
const NEED_WORD: Record<string, [string, string]> = {
  magnifier: ["too fine to see — hold the magnifier", "fino demais — segure a lupa"],
  printkit: ["dust it — hold the fingerprint kit", "passe o pó — segure o kit de digitais"],
  uv: ["only another light would show it", "só outra luz mostraria"],
  eye: ["", ""],
};
/** an NPC of the town (a cast key; "vortex": Vortex) within `r` of me on my floor */
function npcNear(c: CaseHost, key: string, r: number): boolean {
  const room = c.room;
  if (!room) return false;
  const at = c.walker?.where() ?? { x: c.me.x, y: c.me.y };
  const home = c.homeFloor();
  let yes = false;
  room.state.npcs.forEach((n: { id: string; kind: string; x: number; y: number; level: number }) => {
    if (yes) return;
    const is = key === "vortex" ? n.kind === "vortex" : n.id === `place:${key}`;
    if (!is) return;
    const lv = n.level < 0 ? home : n.level;
    if (lv === c.level && Math.hypot(n.x - at.x, n.y - at.y) <= r) yes = true;
  });
  return yes;
}
/** the kit carried (anywhere in the case, a quick slot, the hand) */
function hasKit(id: string): boolean {
  const L = hud.get().lamp;
  if ((L.counts[id] ?? 0) > 0) return true;
  const inv = L.inv;
  return !!inv && [...inv.pockets, ...inv.quick, inv.hand].some((it) => it?.id === id);
}

/** What E does for the detective's work here, if anything. */
export function casePrompt(c: CaseHost): Prompt | null {
  const room = c.room;
  const me = mine(room);
  if (!room || !me || me.downAt || c.cars?.inCar()) return null;
  const P = pt();
  const L = P ? 1 : 0;
  const h = hud.get();
  const at = handOf(c).at;
  // the kit at the agency's reception: a detective on duty without it
  const rc = JOBS.detective.place;
  if (rc && c.level === c.homeFloor() && Math.hypot(at.x - rc.x, at.y - rc.y) <= rc.r && onDuty())
    if (KIT_ITEMS.some((k) => !hasKit(k)))
      return {
        objectId: "case:kit",
        kind: "case:kit",
        label: P ? "Pegar o kit de detetive" : "Take the detective's kit",
      };
  // a client come up with a case
  const o = h.caseOffer;
  if (o && Date.now() < o.until && npcNear(c, o.client.npc, OFFER_NEAR))
    return {
      objectId: `case:offer|${o.id}`,
      kind: "case:offer",
      label: `${P ? "Aceitar o caso" : "Take the case"} · ${o.title[L]}`,
    };
  const v = workingCase(c);
  if (!v) return null;
  // a clue in reach
  const hand = handOf(c);
  const look = lookAt(v.clues as ClueAt[], at, hand);
  if (look) {
    const q = v.clues.find((x) => x.id === look.id);
    const word = CLUE_WORD[q?.kind ?? ""]?.[L] ?? (P ? "Algo aqui" : "Something here");
    return {
      objectId: `case:look|${look.id}`,
      kind: "case:look",
      label: look.ok ? `${P ? "Examinar" : "Examine"} · ${word}` : `${word} · ${NEED_WORD[look.need][L]}`,
    };
  }
  // a witness to ask (the client's told it already)
  for (const p of v.people) {
    if (!npcNear(c, p.npc, ASK_REACH - 0.2)) continue;
    const next = p.says.find((s) => !s.a);
    if (next)
      return {
        objectId: `case:ask|${next.id}`,
        kind: "case:ask",
        label: `${P ? "Perguntar a" : "Ask"} ${p.name} · ${next.q[L]}`,
      };
    if (p.says.some((s) => !s.judged))
      return {
        objectId: `case:mind|${p.npc}`,
        kind: "case:mind",
        label: `${p.name} · ${P ? "julgar no caderno" : "judge it in the notebook"}`,
      };
  }
  // the rhyme near the Hollow Man (its page found)
  if (v.rhyme) {
    let near = false;
    room.state.creatures?.forEach((w: { c: string; k: string; x: number; y: number; s: number }) => {
      if (w.c === v.id && w.k === "hollow" && creatureState(w.s) !== "gone" && c.level === 0)
        if (Math.hypot(w.x - at.x, w.y - at.y) <= RHYME_R - 0.5) near = true;
    });
    if (near) return { objectId: "case:rhyme", kind: "case:rhyme", label: P ? "Dizer a cantiga" : "Say the rhyme" };
  }
  return null;
}

/** The War Room's wall (with nothing else before me there): the board, mirrored. */
export function caseWallPrompt(c: CaseHost): Prompt | null {
  if (!inWarRoom(c)) return null;
  const h = hud.get();
  if (!isDetective() && !h.isAdmin && !h.caseWall) return null;
  const P = pt();
  const w = h.caseWall;
  return {
    objectId: "case:wall",
    kind: "case:wall",
    label: w
      ? `${P ? "O mural" : "The wall"} · ${w.title[P ? 1 : 0]} · ${w.byName}`
      : P
        ? "O mural do caso"
        : "The case wall",
  };
}

/** E on a detective's prompt: true if it was one. */
export function caseAct(c: CaseHost, kind: string, id: string): boolean {
  if (!kind.startsWith("case:")) return false;
  const arg = id.split("|")[1] ?? "";
  if (kind === "case:kit") c.send("case:kit", {});
  else if (kind === "case:offer") c.send("case:offer", { accept: true });
  else if (kind === "case:look") c.send("case:look", { clue: arg });
  else if (kind === "case:ask") c.send("case:ask", { id: arg });
  else if (kind === "case:rhyme") c.send("case:rhyme", {});
  else if (kind === "case:mind") openMind(c, "notebook");
  else if (kind === "case:wall") openMind(c, "wall");
  return true;
}

/** The Mind Place opened: on my case (or the wall's, in the War Room) — `wall`: the War Room's wall itself */
export function openMind(c: CaseHost, how: "board" | "notebook" | "wall" = "board") {
  if (how === "wall") {
    c.send("case:mine", {});
    hud.set({ panel: { kind: "mind", objectId: "wall" } });
    return;
  }
  hud.set({ panel: { kind: "mind", objectId: how === "notebook" ? "notebook" : "" } });
}

// ── keys ──
/** U: the torch's UV (lit only); J: the Mind Place. True if the key was taken. */
export function caseKey(c: CaseHost, e: KeyboardEvent): boolean {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return false;
  const h = hud.get();
  if (h.build.on || h.panel.kind || h.menu) return false;
  const P = pt();
  if (e.code === "KeyU") {
    if (!isDetective() && !h.case && !h.caseUv) return false;
    const me = mine(c.room);
    if (!me?.torch && !h.caseUv) {
      lampFeed(P ? "Acenda a lanterna primeiro — o UV é dela" : "Light the torch first — the UV's on it", "warn");
      return true;
    }
    c.send("case:uv", { on: !h.caseUv });
    return true;
  }
  if (e.code === "KeyJ") {
    if (workingCase(c)) {
      openMind(c, h.case ? "board" : "wall");
      return true;
    }
    if (inWarRoom(c) && (h.caseWall || isDetective())) {
      openMind(c, "wall");
      return true;
    }
    if (!isDetective()) return false;
    lampFeed(
      P
        ? "Nenhum caso. Em serviço, os clientes do escritório trazem um."
        : "No case. On duty, the office's clients bring one.",
      "info",
    );
    return true;
  }
  return false;
}

/** (dark/arms.ts quick) A quick slot's kit tool: into my hand — again, away. True if it was one. */
export function caseQuick(c: CaseHost, item: string | undefined): boolean {
  const held = String(mine(c.room)?.held ?? "");
  if (!isKitItem(item)) {
    if (isKitItem(held)) c.send("case:hold", { tool: null });
    return false;
  }
  c.send("case:hold", { tool: held === item ? null : item });
  return true;
}
