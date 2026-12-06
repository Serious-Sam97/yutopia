import { elevOf, type ServerMessages } from "@yutopia/shared";
import type { CaseView } from "@yutopia/shared/cases";
import { JOBS, rankOf } from "@yutopia/shared/jobs";
import { lang } from "@/lib/i18n";
import {
  ASK_REACH,
  type ClueAt,
  creatureState,
  FREE_R,
  type Hand,
  isKitItem,
  KIT_ITEMS,
  lookAt,
  OFFER_NEAR,
  offFacing,
  omenAt,
  PHOTO_REACH,
  RHYME_R,
  SENIOR_KIT,
  WAR_ROOM,
} from "./case-math";
import { brush, cage, commit, hiss, motif, omenSound, recorded, ring, sting, tell, uvHum, voice } from "./case-sound";
import type { WorldController } from "./controller";
import { loadGrounds } from "./grounds-load";
import { type DarkArea, setLampsOut } from "./lamps-out";
import { hud, lampBig, lampFeed, lampSay } from "./store";

// (plan 149) The detective's work on my side: the server's word into the HUD (my case, a client's offer, the War Room
// wall's case, a clue found, the case won, my UV, God mode's written cases), the prompts — the kit at the agency's
// reception, a client come up with a case, a clue to look at with what's in my hand, a witness to ask, the rhyme said
// near the Hollow Man, the War Room's wall —, the keys (U the torch's UV, J the Mind Place), the kit from a quick slot,
// the chime near a clue (L.A. Noire's), photographs (the phone's camera: its shot — phone/camera.ts — sends the clues
// in its frame), the waypoint to the scene and then the lair, and the pictures: the scene (tp/case3d.ts) and the
// creatures (world/creatures.ts), each a lazy chunk loaded when there's something to draw. The server decides
// everything (world-server features/detective.ts); these only ask. (plan 155) The kit dusted as an act (the brush,
// the powder — others near see it), others' UV beams, the taken freed at the lair (E), a witness's waypoint, the
// closed case kept to be read (its write-up graded), omens near the scene at night, the sounds (case-sound.ts).

type Prompt = { objectId: string; kind: string; label: string };
export type CaseHost = Pick<
  WorldController,
  "room" | "me" | "level" | "send" | "tp" | "homeFloor" | "onFrame" | "walker" | "cars" | "G"
>;
/** (plan 155) the controller itself (its floor's map and things: the War Room's wall) */
type TickHost = CaseHost & Pick<WorldController, "map" | "objs">;
type Room = NonNullable<WorldController["room"]>;
type MeP = {
  uid: number;
  x: number;
  y: number;
  yaw: number;
  torch: boolean;
  held: string;
  area: string;
  downAt: number;
};

const pt = () => lang() === "pt";
const mine = (room: Room | null | undefined): MeP | undefined =>
  room ? (room.state.players.get(room.sessionId) as MeP | undefined) : undefined;
const byteToYaw = (b: number) => ((b & 255) / 256) * 2 * Math.PI;
const isDetective = () => hud.get().jobs.some((j) => j.job === "detective" && j.hired);
const onDuty = () => hud.get().jobs.some((j) => j.job === "detective" && j.hired && j.onDuty);
/** (plan 172 phase 15) my rank as a detective (1–5) */
const rankMine = () => rankOf(hud.get().jobs.find((j) => j.job === "detective")?.xp ?? 0);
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
    // (plan 172 phase 17) the theory committed: the board closed
    if (was && m && was.id === m.id && was.stage === "open" && m.stage === "found") commit();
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
    // (plan 172 phase 17) what found it, heard: the meter's tick, the recorder's tape
    const tool = hud.get().case?.clues.find((q) => q.id === m.clue)?.tool;
    if (tool === "meter") for (let i = 0; i < 4; i++) setTimeout(() => recorded("geiger", { gain: 0.45 }), i * 170);
    else if (tool === "recorder") recorded("tape", { gain: 0.3, len: 2.5 });
    setTimeout(() => {
      if (hud.get().caseFound?.at === at) hud.set({ caseFound: null });
    }, 9000);
  });
  // (plan 172 phase 1) something's caught my eye: a soft stroke — no icon, no word
  room.onMessage("case:notice", () => brush(1));
  room.onMessage("case:won", (m: ServerMessages["case:won"]) => {
    const at = Date.now();
    hud.set({ caseWon: { ...m, at } });
    const P = pt();
    lampBig(
      P ? "Caso encerrado" : "Case closed",
      `${m.grade ? `${m.grade.letter} · ` : ""}§${m.pay}${m.saved.length ? ` · ${m.saved.join(", ")} ${P ? "de volta" : "back"}` : ""}`,
      7000,
    );
    setTimeout(() => {
      if (hud.get().caseWon?.at === at) hud.set({ caseWon: null });
    }, 14_000);
  });
  room.onMessage("case:uv", (m: ServerMessages["case:uv"]) => {
    hud.set({ caseUv: !!m.on });
    if (c.tp) c.tp.uvMine = !!m.on;
    uvHum(!!m.on);
  });
  // (plan 172 phase 9, the rest) what it did to me
  room.onMessage("case:fx", (m: ServerMessages["case:fx"]) => {
    const P = pt();
    if (m.k === "dust") {
      hud.set({ caseDust: Date.now() + (m.ms ?? 2000) });
      recorded("wings", { gain: 0.8, stand: () => tell(2, 0, 400) });
    } else if (m.k === "hold") {
      const until = Date.now() + (m.ms ?? 6000);
      recorded("under", { gain: 0.6 });
      hud.set({ caseHold: { until, need: m.need ?? 6, n: 0 } });
      setTimeout(() => {
        if (hud.get().caseHold?.until === until) hud.set({ caseHold: null });
      }, m.ms ?? 6000);
    } else if (m.k === "free") hud.set({ caseHold: null });
    else if (m.k === "drag") {
      recorded("drag", { gain: 0.6 });
      lampFeed(P ? "Ela te puxou para si" : "It's dragged you in", "warn");
    } else if (m.k === "voice")
      recorded("whisper", {
        gain: 0.35,
        rate: 0.85,
        pan: m.pan ?? 0,
        stand: () => voice(m.kind ?? "hollow", "near", m.d ?? 12, m.pan ?? 0),
      });
    else if (m.k === "twin") brush(2);
    else if (m.k === "stare") hud.set({ caseStare: Date.now() + (m.ms ?? 1500) });
    else if (m.k === "flood") {
      hud.set({ caseFlood: hud.get().case?.id ?? "" });
      recorded("under", { gain: 0.35, rate: 0.7 });
    } else if (m.k === "dark") {
      recorded("bulb", { gain: 0.5 });
      hud.set({ caseDark: hud.get().case?.id ?? "" });
    } else if (m.k === "near") {
      const SIGN: Record<string, [string, string]> = {
        cold: ["It's colder here than it should be.", "Está mais frio aqui do que devia."],
        lamps: ["The lamps along here are dead.", "As luzes por aqui estão mortas."],
        prints: ["Hand marks on what you pass.", "Marcas de mão no que você passa."],
        residue: ["Something dried on the ground — more of it this way.", "Algo seco no chão — mais para este lado."],
        voice: ["A voice, almost — when you stand still.", "Quase uma voz — quando você para."],
        insects: ["No insects. Nothing sings here.", "Nenhum inseto. Nada canta aqui."],
      };
      hiss(m.n ?? 1);
      if (m.ev === "lamps") recorded("bulb", { gain: 0.3, pan: 0.5 });
      const s = SIGN[m.ev ?? ""];
      if (s) lampFeed(s[P ? 1 : 0], "info");
      if (m.held)
        lampFeed(P ? "Tem alguém lá dentro — dá para ouvir." : "Someone's in there — you can hear them.", "warn");
    }
  });
  // (plan 155) others' UV beams; a clue dusted near me; my taken freed
  room.onMessage("case:uvs", (m: ServerMessages["case:uvs"]) => {
    uvs = new Set(m.sids);
    if (c.tp) c.tp.uvSids = uvs;
  });
  room.onMessage("case:dusted", (m: ServerMessages["case:dusted"]) => {
    if (m.level === c.level) c3?.dust(m.x, m.y, m.z);
  });
  room.onMessage("case:freed", (m: ServerMessages["case:freed"]) => {
    const P = pt();
    recorded("rope", { gain: 0.6 });
    lampBig(
      P ? `${m.name} livre` : `${m.name} free`,
      m.pay ? `+§${m.pay} · ${P ? "pelo resgate" : "for the rescue"}` : P ? "A caminho de casa" : "On the way home",
      5000,
    );
  });
  room.onMessage("case:written", (m: ServerMessages["case:written"]) => hud.set({ caseWritten: m }));
  // (an offer waiting, the wall if I'm in the War Room: asked once I'm in)
  room.send("case:mine", {});
  if (!shotHooked) {
    shotHooked = true;
    document.addEventListener("case:shot", () => {
      if (host) photo(host);
    });
    // (plan 155) the Mind Place's "Find" on a witness (hud/MindPlace.tsx: a DOM event, so the panel doesn't load this)
    document.addEventListener("case:way", (e) => {
      const d = (e as CustomEvent<{ x: number; y: number; name: string } | null>).detail;
      caseWaypoint(d ?? null);
    });
  }
}
let shotHooked = false;
let uvs: ReadonlySet<string> = new Set();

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
/** (plan 155) a person's waypoint asked for from the Mind Place: kept over the case's own till then */
let wayHeld = 0;
function way() {
  if (Date.now() < wayHeld) return;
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

// ── the clocks ──
type Case3 = import("./tp/case3d").Case3;
let c3: Case3 | null = null;
let c3For: unknown = null;
let c3Loading: Promise<Case3 | null> | null = null;
let c3Off: (() => void) | null = null;
type WarWall = import("./tp/war-wall3d").WarWall;
let ww: WarWall | null = null;
let wwFor: unknown = null;
let wwLoading = false;
type Creatures = import("./creatures").CreatureLife;
let cr: Creatures | null = null;
let crFor: unknown = null;
let crLoading = false;
let omenSec = 0;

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
      c3?.draft(hud.get().caseDraft);
      c3?.flood(!!v && hud.get().caseFlood === v.id ? v : null);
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
export function caseTick(c: TickHost) {
  const h = hud.get();
  const v = workingCase(c);
  // (the scene's pictures: while I've a case — or the wall's — out here)
  // (… or a case being written, drawn where it'll be)
  const want = !!v || !!h.caseDraft;
  // (plan 172, what was left) the lamps truly out: where its dead-lamp evidence lies; round the Moth once it's
  // taken the light
  {
    const out: DarkArea[] = [];
    if (v) {
      for (const q of v.clues)
        if (q.level === 0 && (q.kind === "lamp" || q.prop === "bulb" || q.ev === "lamps"))
          out.push({ x: q.x, z: q.y, r: 16 });
      if (h.caseDark === v.id) {
        let at: { x: number; y: number } | null = null;
        c.room?.state.creatures?.forEach((k) => {
          at ??= { x: k.x, y: k.y };
        });
        const l = at ?? v.creature.lair;
        if (l) out.push({ x: l.x, z: l.y, r: 30 });
      }
    }
    setLampsOut(out);
  }
  if (want && c.tp) ensure3d(c);
  else if (c3 && (!want || !c.tp)) drop3d();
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
  warWall(c);
  if (c.tp && c.tp.uvMine !== h.caseUv) c.tp.uvMine = h.caseUv;
  if (c.tp && c.tp.uvSids !== uvs) c.tp.uvSids = uvs;
  // (plan 155 F5b) omens near an open case's scene at night: a shape at the edge of the light, a breath, wood cracking,
  // the rhyme hummed somewhere
  if (v && v.stage === "open" && c.level === v.scene.level && c.tp) {
    const sec = Math.floor(Date.now() / 1000);
    if (sec !== omenSec) {
      omenSec = sec;
      const at = handOf(c).at;
      const night = (c.room?.state as { hour?: number } | undefined)?.hour;
      const dark = night !== undefined && (night >= 19 || night < 6);
      const k = omenAt(v.id, sec, dark, Math.hypot(at.x - v.scene.x, at.y - v.scene.y));
      const pan = Math.sin(sec * 1.7);
      if (k === "shape") c3?.omen(at, sec);
      else if (k === "crack" || k === "breath") omenSound(k, pan);
      // (plan 172 phase 0: it hums nothing till the theory names what — then the theory's motif)
      else if (k === "rhyme" && v.creature.kind) motif(v.creature.kind, 0.25, pan);
    }
  }
  // the offer's gone by its clock
  if (h.caseOffer && Date.now() > h.caseOffer.until) hud.set({ caseOffer: null });
  // (plan 172 phase 19: no chime near a clue — it's looked for)
}

/** (plan 155) The War Room's wall drawn on the real wall, the table's case files and lamp: while I'm in the room */
function warWall(c: TickHost) {
  const tp = c.tp;
  const here = tp && inWarRoom(c) ? c.map?.areas.find((a) => a.key === WAR_ROOM) : undefined;
  if (!tp || !here) {
    if (ww) {
      ww.dispose();
      ww = null;
      wwFor = null;
    }
    return;
  }
  if (!ww || wwFor !== tp) {
    if (wwLoading) return;
    wwLoading = true;
    void import("./tp/war-wall3d").then((m) => {
      wwLoading = false;
      if (c.tp !== tp) return;
      ww?.dispose();
      ww = new m.WarWall(tp);
      wwFor = tp;
    });
    return;
  }
  let table: { x: number; y: number; yaw: number } | null = null;
  for (const o of c.objs.values())
    if (
      o.kind === "meeting_table" &&
      o.x >= here.x &&
      o.y >= here.y &&
      o.x < here.x + here.w &&
      o.y < here.y + here.h
    ) {
      table = { x: o.x, y: o.y, yaw: o.yaw ?? 0 };
      break;
    }
  ww.frame(here, elevOf(c.level), table, hud.get().caseWall, pt());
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
  // (plan 172 phase 5) in the frame (the lens's own width), near — and one clue a shot: the one nearest its middle
  const cam = tp.camera as { fov?: number; aspect?: number };
  const half = Math.min(0.9, Math.atan(Math.tan(((cam.fov ?? 50) * Math.PI) / 180 / 2) * (cam.aspect ?? 1.6)) * 0.9);
  const ids = v.clues
    .filter(
      (q) =>
        q.found &&
        !q.photo &&
        q.level === at.level &&
        Math.hypot(q.x - at.x, q.y - at.y) <= PHOTO_REACH - 0.5 &&
        offFacing(at, yaw, q.x, q.y) < half,
    )
    .sort((a, b) => offFacing(at, yaw, a.x, a.y) - offFacing(at, yaw, b.x, b.y))
    .map((q) => q.id);
  if (ids.length) c.send("case:photo", { clues: ids.slice(0, 1) });
  // the thing itself, in the frame and near: the write-up's bonus
  if (!v.shot && at.level === 0)
    c.room?.state.creatures?.forEach((w: { c: string; x: number; y: number; s: number }) => {
      if (w.c !== v.id || creatureState(w.s) === "gone") return;
      if (Math.hypot(w.x - at.x, w.y - at.y) <= 24 && offFacing(at, yaw, w.x, w.y) < half) c.send("case:shot", {});
    });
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
  // (plan 172 phase 19: what it is, never the tool for it)
  magnifier: ["too fine for the bare eye", "fino demais para o olho"],
  printkit: ["smooth, and touched — nothing shows", "liso, e tocado — nada aparece"],
  uv: ["only another light would show it", "só outra luz mostraria"],
  meter: ["the air's wrong here — nothing to see", "o ar está errado aqui — nada a ver"],
  recorder: ["a hush here, as if something were listening", "um silêncio aqui, como se algo escutasse"],
  eye: ["", ""],
};
/** an NPC of the town (a cast key; "vortex": Vortex) within `r` of me on my floor */
function npcNear(c: CaseHost, key: string, r: number): boolean {
  const room = c.room;
  if (!room) return false;
  const at = c.walker?.where() ?? { x: c.me.x, y: c.me.y };
  const home = c.homeFloor();
  let yes = false;
  room.state.npcs?.forEach((n: { id: string; kind: string; x: number; y: number; level: number }) => {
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
    if (KIT_ITEMS.some((k) => !hasKit(k) && (!SENIOR_KIT.includes(k) || rankMine() >= 4)))
      return {
        objectId: "case:kit",
        kind: "case:kit",
        label: P ? "Pegar o kit de detetive" : "Take the detective's kit",
      };
  // (plan 172 phase 7) the cage: on a closed theory, the revolver and the theory's kit — once a case
  if (rc && c.level === c.homeFloor() && Math.hypot(at.x - rc.x, at.y - rc.y) <= rc.r && onDuty()) {
    const mineNow = workingCase(c);
    if (mineNow?.stage === "found" && !mineNow.armed.includes(me.uid))
      return {
        objectId: "case:arm",
        kind: "case:arm",
        label: P ? "Retirar o material no arsenal" : "Draw your issue at the cage",
      };
  }
  // a client come up with a case
  const o = h.caseOffer;
  if (o && Date.now() < o.until && npcNear(c, o.client.npc, OFFER_NEAR))
    return {
      objectId: `case:offer|${o.id}`,
      kind: "case:offer",
      label: `${P ? "Ouvir o cliente" : "Hear the client out"} · ${o.title[L]}`,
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
  // (the rest) it's over: the client told, in person
  if (v.stage === "won" && !v.told && v.client.npc !== "vortex") {
    const home = c.homeFloor();
    let by = false;
    room.state.npcs?.forEach((n: { id: string; x: number; y: number; level: number }) => {
      if (n.id !== `place:${v.client.npc}`) return;
      const lv = n.level < 0 ? home : n.level;
      if (lv === c.level && Math.hypot(n.x - at.x, n.y - at.y) <= ASK_REACH - 0.2) by = true;
    });
    if (by)
      return {
        objectId: `case:canvass|${v.client.npc}`,
        kind: "case:canvass",
        label: `${v.client.name} · ${P ? "contar que acabou" : "tell them it's over"}`,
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
  // (plan 172 phase 4) the canvass: anyone of the town beside me, not asked yet, while the case is open
  if (v.stage === "open") {
    const known = new Set([...v.people.map((p) => p.npc), ...(v.asked ?? [])]);
    const home = c.homeFloor();
    let who: string | null = null;
    room.state.npcs?.forEach((n: { id: string; x: number; y: number; level: number }) => {
      if (who || !n.id.startsWith("place:")) return;
      const key = n.id.slice(6);
      if (known.has(key)) return;
      const lv = n.level < 0 ? home : n.level;
      if (lv === c.level && Math.hypot(n.x - at.x, n.y - at.y) <= ASK_REACH - 0.2) who = key;
    });
    if (who)
      return {
        objectId: `case:canvass|${who}`,
        kind: "case:canvass",
        label: P ? "Perguntar sobre ontem à noite" : "Ask about last night",
      };
  }
  // (plan 155 F6b) the taken, held at the lair: freed by hand
  if ((v.stage === "found" || v.stage === "won") && !v.freed)
    for (const t of v.taken)
      if (npcNear(c, t.npc, FREE_R - 0.2))
        return {
          objectId: `case:free|${t.npc}`,
          kind: "case:free",
          label: `${P ? "Soltar" : "Cut free"} ${t.name}${P ? " (6 s, fique junto)" : " (6 s, stay by them)"}`,
        };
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
  if (kind === "case:arm") {
    c.send("case:arm", {});
    cage();
  } else if (kind === "case:offer") hud.set({ panel: { kind: "case-talk", objectId: arg } });
  else if (kind === "case:look") look(c, arg);
  else if (kind === "case:free") c.send("case:free", {});
  else if (kind === "case:ask") c.send("case:ask", { id: arg });
  else if (kind === "case:canvass") c.send("case:canvass", { npc: arg });
  else if (kind === "case:rhyme") c.send("case:rhyme", {});
  else if (kind === "case:mind") openMind(c, "notebook");
  else if (kind === "case:wall") openMind(c, "wall");
  return true;
}

// ── (plan 155) dusting: the kit's brush on it a moment (the powder, the strokes — others near see the puff), then
// looked at ──
// (plan 172 phase 1) The powder's a measure: E shakes it on (a stroke heard every 450 ms), E again lifts — two to
// four strokes is a clean lift (shared POWDER); fewer shows nothing whole, more clogs it; left too long it lifts
// itself, clogged.
let dusting: {
  id: string;
  at: number;
  tick: ReturnType<typeof setInterval>;
  cap: ReturnType<typeof setTimeout>;
} | null = null;
function lift(c: CaseHost) {
  if (!dusting) return;
  const { id, at, tick, cap } = dusting;
  clearInterval(tick);
  clearTimeout(cap);
  dusting = null;
  c.send("case:look", { clue: id, ms: Math.round(performance.now() - at) });
}
function look(c: CaseHost, id: string) {
  const v = workingCase(c);
  const q = v?.clues.find((x) => x.id === id);
  const me = mine(c.room);
  if (!q || q.tool !== "printkit" || me?.held !== "printkit") {
    c.send("case:look", { clue: id });
    return;
  }
  if (dusting) {
    if (dusting.id === id) lift(c);
    return;
  }
  c.send("case:dust", { clue: id });
  c3?.dust(q.x, q.y, q.z);
  brush(1);
  lampFeed(pt() ? "Pó… (E de novo para levantar a digital)" : "Powder… (E again to lift the print)", "info");
  dusting = {
    id,
    at: performance.now(),
    tick: setInterval(() => {
      brush(1);
      c3?.dust(q.x, q.y, q.z);
    }, 450),
    cap: setTimeout(() => lift(c), POWDER_CAP),
  };
}
const POWDER_CAP = 2800;

/** (plan 155) The waypoint to a person of my case (their last place the server sent), or back to the case's own */
export function caseWaypoint(to: { x: number; y: number; name: string } | null) {
  if (!to) {
    wayHeld = 0;
    wayKey = "";
    way();
    return;
  }
  wayHeld = Date.now() + 120_000;
  wayKey = `${Math.round(to.x)},${Math.round(to.y)}|${to.name}`;
  wayName = to.name;
  hud.set((s) => ({ lamp: { ...s.lamp, waypoint: { x: Math.round(to.x), y: Math.round(to.y), name: to.name } } }));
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
  // (plan 172 phase 9, the rest) held under: Space or E, again and again
  if (h.caseHold && (e.code === "Space" || e.code === "KeyE")) {
    c.send("case:mash", {});
    hud.set({ caseHold: { ...h.caseHold, n: h.caseHold.n + 1 } });
    return true;
  }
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
