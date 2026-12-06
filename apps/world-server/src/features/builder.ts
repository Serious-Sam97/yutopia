import {
  ANIM,
  entry,
  type HomeLotDef,
  isOpening,
  lotFloors,
  lotGround,
  lotRole,
  roomKey,
  type WorldObjectDef,
} from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { BLUEPRINT_MAX_BYTES, type BlueprintData, blueprintBuild, blueprintWhy } from "@yutopia/shared/blueprints";
import {
  type Bill,
  BOARD_MAX,
  type BoardContract,
  BUNDLE,
  type BuilderSelf,
  billTotal,
  CHOP_FORGET,
  CONTRACT_RANK,
  type Contract,
  CREW_AFTER,
  CREW_EVERY,
  CREW_MAX,
  contractPay,
  cutStage,
  cutState,
  DAY_MS,
  type Debris,
  demolishPieces,
  editBill,
  FALL_HURT,
  FALL_MS,
  FOR_NAMES,
  FOREMAN,
  FOREMAN_ID,
  fallReach,
  fallYaw,
  forNamePt,
  HAMMER_REACH,
  HAMMER_ROOT,
  HARDWARE,
  HARDWARE_SELLS,
  hitsFor,
  IDLE_MS,
  isTool,
  JOIN_REACH,
  logSpots,
  logsOf,
  lotNamePt,
  MATERIAL_NAME,
  MATERIALS,
  MILL_RANK,
  NO_BILL,
  nailsFor,
  ORDER_FEE,
  ORDER_MS,
  PILE_CAR,
  PILE_REACH,
  type PieceWork,
  PLANKS_PER_LOG,
  PLANT_DAYS,
  payFor,
  pieceNeed,
  pieceReady,
  pileAt,
  planPieces,
  RUSH_PRICE,
  refundFor,
  SAPLING_MAX,
  SAW,
  type SawRun,
  type Site,
  SMASH_BACK,
  SMASH_HITS,
  SMASH_REACH,
  STANDS_MS,
  SWING_GAP,
  siteNeed,
  siteTab,
  TIMBER_AT,
  TIMBER_STACK,
  type Timber,
  TOOL_NAME,
  TOOL_RACK,
  TOOL_REACH,
  TOOLS,
  type TreeFall,
  thingBill,
  townHouse,
  treeProtected,
  treeSize,
  twoStoreyHouse,
  underFallTo,
  wallBill,
  wallMaterial,
  XP,
  YARD_BUYS_MAX,
  YARD_PLANK,
  YARD_STOCK_START,
  type YardStock,
} from "@yutopia/shared/builder";
import {
  BACK_COUNTS,
  BARBER_HURT,
  BUCK_REACH,
  barberChair,
  type Cut,
  cutDepth,
  drawPower,
  fallLine,
  HINGE_AT,
  HUNG_BLOWS,
  HUNG_UNDER,
  leanOf,
  lineSet,
  newCut,
  newTrunk,
  ROLL,
  rollRest,
  blow as strike,
  TIMBER_HEARD,
  TRUNK_ROTS,
  type Trunk,
  type TrunkSeen,
  trunkDist,
  workTrunk,
} from "@yutopia/shared/felling";
import {
  BUILDINGS,
  HOME_LOTS,
  heightAt,
  TREE_CELL,
  type Tree,
  type TreeCut,
  treeAtCell,
  treeCellKey,
} from "@yutopia/shared/grounds";
import { count, type StackId, takeStack } from "@yutopia/shared/inventory";
import { rankOf } from "@yutopia/shared/jobs";
import { MILL, type MillRun, type MillSeen, millStep, newMill } from "@yutopia/shared/mill";
import { faceByte } from "@yutopia/shared/move";
import { biOf } from "@yutopia/shared/npc";
import { bi } from "@yutopia/shared/say";
import {
  type Blow,
  blowLands,
  GRADE_PAYS,
  inspect,
  NAIL_REACH,
  nailSpot,
  RUBBLE,
  rubbleOf,
  salvageOf,
  stageAt,
  stageNeed,
  stagesOf,
} from "@yutopia/shared/site";
import {
  applyOps,
  columnsOf,
  NEW_ROOM,
  onOf,
  placeOnWall,
  roomsAfterWalls,
  type StructOp,
  type Structure,
  supportEditWhy,
  viewOf,
  type Wall,
  type XY,
} from "@yutopia/shared/structure";
import { api } from "../api.ts";
import { wire } from "../cast.ts";
import { config } from "../config.ts";
import { jobText } from "../job-texts.ts";
import { landCuts } from "../land.ts";
import { Npc, type Player } from "../schema.ts";
import { fromSchema, toSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { registerFeature } from "./index.ts";

// The builder's work (docs/plan/148-builder.md; shared builder.ts the rules): the trees felled and their stumps'
// regrowth (F1a, F6a — the cut set, saved, laid on the Grounds here and on every client), logs to the saw, the tools
// from the yard's rack, bricks and glass at Hardware, building's costs when the Economy has them on (F2 — mapedit's,
// homes', the room's hooks call `chargeEdit`/`chargeThing`), the sledgehammer (F5a) and the contracts: the town's
// plots (F3a: a house up, later down again) and players' posted jobs (the NPC crew when nobody takes it).
// (plan 154, docs/plan/154-builder-quality.md) Done well: a tree's swings the tree's (two fell one; forgotten after a
// minute), "Timber!" and its line, the fall stopped by what's in its way and knocking down whoever's under it, its logs
// laid along it; the saw's run seen by everyone; a piece hammered blow by blow (F3a: the left button held, a nail a
// blow) from its site's pile of planks (F1a: brought by builders, carried or in a pickup; bricks and glass on the
// foreman's tab), the yard buying spare planks; debris by what it was; the crew on the plot (F4a), the foreman's acts,
// the new owner moving in; every word in English and Portuguese.

export interface BuilderHooks {
  /** (F2) an edit's bill paid (materials or §, the Economy's) and what it took down given back in part; why not */
  chargeEdit(p: Player, before: Structure, after: Structure, things?: readonly WorldObjectDef[]): string | null;
  /** (F2) a door or window put in (`put`) paid, or taken out given back in part; why not */
  chargeThing(p: Player, kind: string, put: boolean): string | null;
}

/** (tests: YUTOPIA_BUILDER_DAYS speeds the stumps' days by that) */
const dayScale = () => Number(process.env.YUTOPIA_BUILDER_DAYS) || 1;
/** (tests: YUTOPIA_BUILDER_FAST divides the saw's time and a piece's nails) */
/** (plan 171 phase 18; tests: YUTOPIA_BUILDER_RANKS=off — every gate open) a rank's gate */
const gate = (rank: number) => (process.env.YUTOPIA_BUILDER_RANKS === "off" ? 1 : rank);
const fast = () => Number(process.env.YUTOPIA_BUILDER_FAST) || 1;
/** (tests: YUTOPIA_BUILDER_STANDS_MS — how long a town house stands before it's to come down) */
const standsMs = () => {
  const v = Number(process.env.YUTOPIA_BUILDER_STANDS_MS);
  return Number.isFinite(v) && process.env.YUTOPIA_BUILDER_STANDS_MS ? v : STANDS_MS;
};
/** (tests: YUTOPIA_BUILDER_HOUSE=two — the town's houses all of two storeys) */
/** (tests: YUTOPIA_BUILDER_CREW_MS — how long a posted job waits before the crew takes it, a piece of theirs) */
const crewAfter = () => Number(process.env.YUTOPIA_BUILDER_CREW_MS) || CREW_AFTER;
const crewEvery = () => (process.env.YUTOPIA_BUILDER_CREW_MS ? 400 : CREW_EVERY);
const SAVE_AFTER = 8000;
const CUTS_EVERY = 30_000;
const BOARD_EVERY = 15_000;
const TOWN: { uid: number; name: string } = { uid: 0, name: "Yutopia" };
const SMASH_FORGET = 20_000;
/** a hammering's blows stop: its bar gone after this (ms) */
const NAIL_IDLE = 2500;
/** the foreman greets someone come near again after this (ms), and does something now and then */
const GREET_AGAIN = 10 * 60_000;
const GREET_R = 6;
const RUI_EVERY = 22_000;
const RUI_LINES = {
  greet: [
    [
      "Morning! The woods are behind the yard — mind where they fall.",
      "Bom dia! O mato fica atrás do pátio — cuidado pra onde as árvores caem.",
    ],
    ["Logs to the saw, planks to the sites. That's the trade.", "Toras pra serra, tábuas pras obras. Esse é o ofício."],
    ["Hard hat on? Good. There's work on the board.", "De capacete? Ótimo. Tem obra no quadro."],
    ["The Row's waiting on planks, if you've any.", "A Rua está esperando tábuas, se você tiver."],
  ],
  idle: [
    ["Three houses on the Row and not a plank to spare…", "Três casas na Rua e nenhuma tábua sobrando…"],
    ["That pine'll come down nice and straight.", "Aquele pinheiro vai cair bem retinho."],
    ["Who left the saw running? Ah, never mind.", "Quem deixou a serra ligada? Ah, deixa pra lá."],
  ],
} as const;
/** a resident's walk in from the street to their door (ms) */
const MOVE_IN_MS = 9000;
/** the crew's looks (a hard hat each) */
const CREW_LOOKS = [
  { gender: "masculine", skin: "#a8693f", hair: "buzz", hairColor: "#140e0a", topColor: "#3a5a8a" },
  { gender: "feminine", skin: "#e4b48e", hair: "ponytail", hairColor: "#9a5a2a", topColor: "#7a3a2a" },
] as const;
const CREW_NAMES = ["Duda", "Neca"] as const;

interface Fall {
  cell: string;
  tree: Tree;
  yaw: number;
  at: number;
  by: number;
  hurt: boolean;
  reach: number;
  /** (plan 171 phase 2) hung in another's crown: it waits there, cut at again (the blows so far) */
  hung?: boolean;
  blows?: number;
  /** "Timber!" was called for it: the town's people got clear */
  called?: boolean;
}
/** a tree under the axe: how far felled (0–1: each swing its share by the swinger's rank), since, its way down */
interface Chop {
  k: number;
  at: number;
  yaw: number | null;
  timber: boolean;
  /** (plan 171 phase 2) "Timber!" called by its feller */
  called?: boolean;
  /** (plan 171 phase 1) where it's been cut: the face, the back, the run of clean blows */
  cut: Cut;
}
/** (plan 171 phase 3) a felled tree on the ground: worked into logs by the axe */
interface LyingTrunk {
  tree: Tree;
  yaw: number;
  reach: number;
  len: number;
  at: number;
  by: number;
  work: Trunk;
}
interface Self {
  chop: BuilderSelf["chop"];
  chopAt: number;
  /** (F3a) the piece under my hammer: where my first blow at it was struck from */
  nail: { piece: string; contract: string; x: number; y: number } | null;
  /** (plan 171 phase 9) how my last blow landed; when I was last told the nail's further along */
  blow: Blow;
  farAt: number;
  swingAt: number;
  sent: string;
}
interface Resident {
  name: string;
  look: string;
  /** where they stand at home: inside their front door (land) */
  x: number;
  y: number;
  /** walking in: from the street (land), since (ms); 0 once in */
  at: number;
}
interface Saved {
  v: 1;
  cuts: Record<string, number>;
  contracts: Contract[];
  plots: Record<string, number>;
  seq: number;
  /** (plan 154) who lives in each town house built */
  homes?: Record<string, { name: string; look: string; x: number; y: number }>;
  /** (plan 171 phase 6) the yard's piles, and the loose planks on the saw's outfeed */
  stock?: YardStock;
  outfeed?: number;
}

registerFeature((room: WorldRoom) => {
  const cuts = new Map<string, number>(); // cell → when felled
  const contracts = new Map<string, Contract>();
  const plots = new Map<string, number>(); // a town plot's house built at (ms)
  const falls: Fall[] = [];
  const planted = new Set<string>(); // (plan 171 phase 17) stumps set with a sapling (forgotten with their cut)
  const trunks = new Map<string, LyingTrunk>(); // (plan 171 phase 3) a felled tree lying, till it's bucked
  const chops = new Map<string, Chop>(); // a tree's swings so far (plan 154: the tree's, not the swinger's)
  const selves = new Map<number, Self>();
  const smashes = new Map<string, { hits: number; at: number }>();
  const watching = new Set<string>();
  const residents = new Map<string, Resident>(); // lot → who lives there (plan 154 phase 7)
  const greeted = new Map<number, number>();
  let seq = 0;
  let saveAt = 0;
  let cutsAt = 0;
  let boardAt = 0;
  let boardDirty = true;
  let costsSent = "";
  let sitesSent = "";
  let saw: SawRun | null = null;
  // (plan 171 phase 5) the saw under someone's hand
  let mill: { uid: number; run: MillRun; feed: boolean; at: number } | null = null;
  let millAt = 0;
  // (plan 171 phase 6) the yard's piles; the planks loose on the outfeed (a bundle's tied when there are enough)
  const stock: YardStock = { ...YARD_STOCK_START };
  let outfeed = 0;
  const stockChanged = () => {
    room.broadcastMsg("builder:stock", stock);
    dirty();
  };
  /** planks off the saw: onto the outfeed, tied in bundles there — never into a pocket */
  const toOutfeed = (n: number): number => {
    outfeed += n;
    const b = Math.floor(outfeed / BUNDLE);
    outfeed -= b * BUNDLE;
    if (b > 0) room.transport?.lay("timber", b, SAW.x + 2.2, SAW.y);
    dirty();
    return b;
  };
  let ruiAt = 0;
  let ruiActUntil = 0;
  // (null till first laid: a room's own set laid over whatever the process's Grounds had — a sandbox's in tests)
  let laid: Record<string, TreeCut> | null = null;

  const players = () => [...room.state.players.values()].filter((q) => !q.bot);
  const playerOf = (uid: number) => players().find((q) => q.uid === uid);
  const clientOf = (p: Player) => room.clients.getById(p.sid) as WorldClient | undefined;
  /** a toast to someone, in both languages (plan 150 F6a: the client picks) */
  const say = (p: Player, en: string, pt: string, tone?: "warn") => {
    const c = clientOf(p);
    if (c) room.send(c, "toast", { ...bi(en, pt), ...(tone ? { tone } : {}) });
  };
  const cap = (s: string) => `${s[0]?.toUpperCase() ?? ""}${s.slice(1)}`;
  const ready = (client: WorldClient): Player | null => {
    const p = room.state.players.get(client.sessionId);
    return p && !p.bot && p.hp > 0 && !p.downAt ? p : null;
  };
  /** in a car, on a horse's back or a bike: no swings from there */
  const riding = (p: Player) => p.busy.startsWith("drive:") || p.busy.startsWith("ride:");
  const selfOf = (uid: number): Self => {
    let s = selves.get(uid);
    if (!s) {
      s = {
        chop: null,
        chopAt: 0,
        nail: null,
        blow: "set",
        farAt: 0,
        swingAt: 0,
        sent: "",
      };
      selves.set(uid, s);
    }
    return s;
  };
  /** A swing seen by everyone: `arm` moves on (the client takes a change, a tool in the hand, as one blow — heard and
   *  seen on its own clock, SWING_MS long). */
  const swung = (p: Player) => {
    p.arm = (p.arm + 1) & 255;
  };
  const rankNow = (p: Player) => rankOf(room.jobs?.of(p.uid).find((j) => j.job === "builder")?.xp ?? 0);
  const isBuilder = (p: Player) => !!room.jobs?.of(p.uid).some((j) => j.job === "builder" && j.hired);
  const onDuty = (p: Player) => !!room.jobs?.onDuty(p, "builder");
  const near = (p: Player, x: number, y: number, r: number) => p.level === 0 && Math.hypot(p.x - x, p.y - y) <= r;
  const lotBy = (key: string): HomeLotDef | null => HOME_LOTS.find((l) => l.key === key) ?? null;
  const objects = (): WorldObjectDef[] => [...room.state.objects.values()].map(fromSchema);
  const dirty = () => {
    if (!saveAt) saveAt = Date.now() + SAVE_AFTER;
  };

  // ── the record ──
  {
    const r = (room.savedBuilder ?? {}) as Partial<Saved>;
    for (const [k, at] of Object.entries(r.cuts ?? {})) if (Number.isFinite(at)) cuts.set(k, Number(at));
    for (const c of Array.isArray(r.contracts) ? r.contracts : [])
      if (c && typeof c.id === "string" && Array.isArray(c.pieces)) contracts.set(c.id, { ...c, by: 0, takenAt: 0 });
    for (const [k, at] of Object.entries(r.plots ?? {})) if (Number.isFinite(at)) plots.set(k, Number(at));
    for (const k of ["logs", "planks", "bricks", "glass"] as const)
      if (Number.isFinite(r.stock?.[k])) stock[k] = Math.max(0, Math.floor(Number(r.stock?.[k])));
    if (Number.isFinite(r.outfeed)) outfeed = Math.max(0, Math.min(BUNDLE - 1, Math.floor(Number(r.outfeed))));
    for (const [k, h] of Object.entries(r.homes ?? {}))
      if (h && typeof h.name === "string" && Number.isFinite(h.x) && Number.isFinite(h.y))
        residents.set(k, { name: h.name, look: String(h.look ?? ""), x: Number(h.x), y: Number(h.y), at: 0 });
    seq = Number(r.seq) || 0;
  }
  const save = () => {
    saveAt = 0;
    const rec: Saved = {
      v: 1,
      cuts: Object.fromEntries(cuts),
      contracts: [...contracts.values()].map((c) => ({ ...c, by: 0, takenAt: 0, crew: false, with: [] })),
      plots: Object.fromEntries(plots),
      seq,
      homes: Object.fromEntries([...residents].map(([k, r]) => [k, { name: r.name, look: r.look, x: r.x, y: r.y }])),
      stock,
      outfeed,
    };
    if (!config.offline) void api.putBuilder(rec).catch((e) => console.warn("[builder] save:", (e as Error).message));
  };

  // ── the cut set: laid here (the Grounds, the physics' trunks) and on everyone's ──
  const stages = (now: number): Record<string, TreeCut> => {
    const out: Record<string, TreeCut> = {};
    for (const [k, at] of cuts) {
      // (plan 154: with its step — a stump weathering, a sapling growing)
      const st = cutState(at, now, dayScale());
      if (st) out[k] = st;
      else cuts.delete(k);
    }
    return out;
  };
  const layCuts = (now: number) => {
    const next = stages(now);
    if (laid && JSON.stringify(next) === JSON.stringify(laid)) return;
    laid = next;
    landCuts(next);
    room.broadcastMsg("builder:cuts", next);
    dirty();
  };
  layCuts(Date.now());

  // ── what each one's told ──
  const boardOf = (c: Contract): BoardContract => {
    const lot = lotBy(c.lot);
    const by = c.by ? playerOf(c.by) : undefined;
    const build = c.kind !== "demolish";
    return {
      id: c.id,
      kind: c.kind,
      lot: c.lot,
      lotName: lot ? `${lot.name}, ${lot.area ?? "town"}` : c.lot,
      lotPt: lot ? lotNamePt(lot.name, lot.area) : c.lot,
      title: c.title,
      forName: c.for.name,
      forPt: forNamePt(c.for.name),
      pay: c.kind === "post" ? (c.escrow ?? c.pay) : Math.round(c.pay * room.economy.pay.builder),
      xp: c.xp,
      done: c.pieces.filter((q) => q.done).length,
      of: c.pieces.length,
      mine: false,
      takenBy: c.by ? (by?.name.split(" ")[0] ?? "someone") : "",
      ...(c.by ? { hands: 1 + (c.with?.length ?? 0) } : {}),
      crew: !!c.crew,
      x: lot ? (lot.x0 + lot.x1) / 2 : 0,
      y: lot ? (lot.z0 + lot.z1) / 2 : 0,
      ...(build ? { pile: c.pile ?? 0, need: siteNeed(c.pieces) } : {}),
      ...(c.kind === "demolish" ? { rubble: c.rubble ?? 0 } : {}),
    };
  };
  // (plan 171 phase 15: a contract's its taker's and whoever joined them on it)
  const onIt = (c: Contract, uid: number) => c.by === uid || !!c.with?.includes(uid);
  const mineOf = (uid: number) => [...contracts.values()].find((c) => onIt(c, uid)) ?? null;
  const tellHands = (c: Contract) => {
    for (const q of players()) if (onIt(c, q.uid)) sendSelf(q);
  };
  /** work counted to who did it (the pay's split by it) */
  const worked = (c: Contract, p: Player, n: number) => {
    c.share = c.share ?? {};
    c.share[p.uid] = (c.share[p.uid] ?? 0) + n;
  };
  const sendSelf = (p: Player, force = false) => {
    const s = selfOf(p.uid);
    const c = mineOf(p.uid);
    const nailed = s.nail && c?.id === s.nail.contract ? c.pieces.find((q) => q.id === s.nail?.piece) : undefined;
    const self: BuilderSelf = {
      contract: c ? { ...boardOf(c), mine: true, pieces: c.pieces } : null,
      chop: s.chop,
      sawUntil: 0,
      mill: mill?.uid === p.uid ? millSeen() : null,
      hammer:
        s.nail && nailed
          ? (() => {
              const of = nailsOf(p, nailed);
              const names = stagesOf(nailed.kind, nailed.storey, nailed.mat ?? "");
              const st = stageAt(names.length, nailed.hits ?? 0, of);
              return {
                piece: s.nail.piece,
                until: s.swingAt + NAIL_IDLE,
                nails: nailed.hits ?? 0,
                of,
                stage: st,
                stages: names.length,
                what: names[st],
                ...(nailed.line && of > 2 ? { spot: nailSpot(nailed.line, nailed.hits ?? 0, of) } : {}),
                last: s.blow,
                bent: c?.bent ?? 0,
              };
            })()
          : null,
    };
    const j = JSON.stringify(self);
    if (!force && j === s.sent) return;
    s.sent = j;
    const cl = clientOf(p);
    if (cl) room.send(cl, "builder", self);
  };
  const sendBoard = (p: Player) => {
    const scl = clientOf(p);
    if (scl) room.send(scl, "builder:stock", stock);
    const cl = clientOf(p);
    if (!cl) return;
    const rank = rankNow(p);
    room.send(cl, "builder:board", {
      rank,
      contracts: [...contracts.values()]
        .filter((c) => onIt(c, p.uid) || rank >= gate(CONTRACT_RANK[c.kind]) || ("uid" in c.for && c.for.uid === p.uid))
        .map((c) => ({ ...boardOf(c), mine: onIt(c, p.uid), posted: c.kind === "post" && posterOf(c) === p.uid })),
    });
  };
  const costsOf = () => JSON.stringify({ build: room.economy.costs.build, shops: room.economy.costs.shops.on });
  const sendCosts = (cl: WorldClient) => room.send(cl, "builder:costs", JSON.parse(costsOf()));
  /** (plan 154) the building sites, as everyone sees them: the fence, the sign, the scaffold, the pile */
  const sitesOf = (): Site[] => {
    const out: Site[] = [];
    for (const c of contracts.values()) {
      const lot = lotBy(c.lot);
      if (!lot) continue;
      const walls = c.pieces.filter((q) => q.kind === "wall" && q.line);
      const pts = walls.flatMap((q) => q.line ?? []);
      const box: [number, number, number, number] = pts.length
        ? [
            Math.min(...pts.map((q) => q[0])),
            Math.min(...pts.map((q) => q[1])),
            Math.max(...pts.map((q) => q[0])),
            Math.max(...pts.map((q) => q[1])),
          ]
        : [lot.x0 + 4, lot.z0 + 4, lot.x1 - 4, lot.z1 - 4];
      const built = c.kind === "demolish" ? c.pieces.filter((q) => !q.done) : c.pieces.filter((q) => q.done);
      const top = Math.max(0, ...built.filter((q) => q.kind === "wall").map((q) => q.z + (q.h ?? 2.9) / 2));
      const tab = siteTab(c.pieces.filter((q) => !q.done));
      out.push({
        id: c.id,
        lot: c.lot,
        x0: lot.x0,
        z0: lot.z0,
        x1: lot.x1,
        z1: lot.z1,
        box,
        top: Math.round(top * 100) / 100,
        pile: c.kind === "demolish" ? 0 : (c.pile ?? 0),
        need: c.kind === "demolish" ? 0 : siteNeed(c.pieces),
        bricks: tab.bricks,
        glass: tab.glass,
        done: c.pieces.filter((q) => q.done).length,
        of: c.pieces.length,
        title: c.title,
        crew: !!c.crew,
        down: c.kind === "demolish",
      });
    }
    return out;
  };

  // ── the foreman (the job's desk is his spot: jobs.ts) ──
  const rui = new Npc();
  rui.id = FOREMAN_ID;
  rui.kind = "folk";
  Object.assign(rui, { x: FOREMAN.x, y: FOREMAN.y, z: heightAt(FOREMAN.x, FOREMAN.y), level: 0, a: ANIM.idle });
  rui.yaw = faceByte(Math.cos(FOREMAN.a), Math.sin(FOREMAN.a));
  rui.name = FOREMAN.name;
  rui.role = "The foreman\x1fO mestre de obras";
  rui.look = JSON.stringify({
    gender: "masculine",
    skin: "#c79a74",
    hair: "short",
    hairColor: "#3b2a1e",
    top: "flannel",
    topColor: "#8a3b2a",
    outer: "vest",
    outerColor: "#e0a21c",
    bottom: "jeans",
    bottomColor: "#2f3e57",
    shoes: "boots",
    hat: "hardhat",
    hatColor: "#f2c230",
  });
  rui.mood = "";
  room.state.npcs.set(FOREMAN_ID, rui);
  const ruiSay = (line: readonly [string, string], now: number) => {
    rui.say = wire(biOf({ en: line[0], pt: line[1] }));
    rui.sayAt = now;
  };
  /** (plan 154 phase 7) the foreman's day: a greeting for whoever comes up (a wave, a line), now and then his clipboard
   *  or a word to himself; turned to whoever he's talking to */
  const ruiTick = (now: number) => {
    if (ruiActUntil && now >= ruiActUntil) {
      ruiActUntil = 0;
      rui.act = "";
      rui.yaw = faceByte(Math.cos(FOREMAN.a), Math.sin(FOREMAN.a));
    }
    for (const q of players()) {
      if (q.level !== 0 || Math.hypot(q.x - FOREMAN.x, q.y - FOREMAN.y) > GREET_R) continue;
      if (now - (greeted.get(q.uid) ?? 0) < GREET_AGAIN) continue;
      greeted.set(q.uid, now);
      const L = RUI_LINES.greet;
      ruiSay(L[Math.floor(Math.random() * L.length)], now);
      rui.act = "wave";
      rui.actAt = now;
      rui.yaw = faceByte(q.x - FOREMAN.x, q.y - FOREMAN.y);
      ruiActUntil = now + 2600;
      ruiAt = now;
      return;
    }
    if (now - ruiAt < RUI_EVERY || ruiActUntil) return;
    ruiAt = now + Math.random() * 8000;
    if (Math.random() < 0.6) {
      rui.act = "clipboard";
      rui.actAt = now;
      ruiActUntil = now + 7000 + Math.random() * 5000;
    } else {
      const L = RUI_LINES.idle;
      ruiSay(L[Math.floor(Math.random() * L.length)], now);
      rui.act = "point";
      rui.actAt = now;
      // (at the woods behind the yard)
      rui.yaw = faceByte(0.2, 1);
      ruiActUntil = now + 3200;
    }
  };

  // ── the pack ──
  const invOf = (p: Player) => room.survival?.inventory(p.sid) ?? null;
  const haveOf = (p: Player): Bill => {
    const inv = invOf(p);
    return inv
      ? { planks: count(inv, "planks"), bricks: count(inv, "bricks"), glass: count(inv, "glass") }
      : { ...NO_BILL };
  };
  /** Into the pack (what won't fit: at their feet). */
  const give = (p: Player, id: StackId, n: number) => {
    if (n <= 0) return;
    const got = room.survival?.gift(p.sid, [{ id, n }]) ?? [];
    const fitted = got.find((q) => q.id === id)?.n ?? 0;
    if (fitted < n) room.survival?.drop(id, n - fitted, p.x, p.y, p.level, 0, p.uid);
  };

  // ── building's costs (F2) ──
  const owing = new Map<number, number>();
  const pay = (p: Player, add: Bill): string | null => {
    const c = room.economy.costs.build;
    if (!c.on || p.admin || billTotal(add) <= 0) return null;
    const w = room.money?.wallet(p.uid);
    // (what's being charged already counts as spent: two quick edits never both pass on the same §)
    const has = (w?.cash ?? 0) + (w?.bank ?? 0) - (owing.get(p.uid) ?? 0);
    const r = payFor(c, add, haveOf(p), Math.max(0, has), isBuilder(p));
    if (typeof r === "string") return r;
    const inv = invOf(p);
    if (inv && billTotal(r.take) > 0) {
      for (const m of MATERIALS) if (r.take[m] > 0) takeStack(inv, m, r.take[m]);
      room.survival?.changed(p.sid);
    }
    if (r.money > 0) {
      owing.set(p.uid, (owing.get(p.uid) ?? 0) + r.money);
      void room.money?.charge(p.uid, r.money, "build").finally(() => {
        const left = (owing.get(p.uid) ?? 0) - r.money;
        if (left > 0) owing.set(p.uid, left);
        else owing.delete(p.uid);
      });
    }
    return null;
  };
  const refund = (p: Player, back: Bill) => {
    const c = room.economy.costs.build;
    if (!c.on || p.admin || billTotal(back) <= 0) return;
    const r = refundFor(c, back, isBuilder(p));
    for (const m of MATERIALS) give(p, m, r.give[m]);
    if (r.money > 0) void room.money?.change(p.uid, 0, r.money, "build:back");
  };
  /** (plan 154) building's costs on for someone (a sledge's planks back only for what was paid for) */
  const costsOn = (p: Player) => {
    const c = room.economy.costs.build;
    return c.on && (c.materials || c.money) && !p.admin;
  };
  const hooks: BuilderHooks = {
    chargeEdit(p, before, after, things) {
      const { add, back } = editBill(before, after);
      for (const t of things ?? []) {
        const b = isOpening(t.kind) ? thingBill(t.kind) : null;
        if (b) for (const m of MATERIALS) add[m] += b[m];
      }
      const no = pay(p, add);
      if (no) return no;
      refund(p, back);
      return null;
    },
    chargeThing(p, kind, put) {
      const b = thingBill(kind);
      if (!b) return null;
      if (put) return pay(p, b);
      refund(p, b);
      return null;
    },
  };
  room.builder = hooks;

  // ── tools in the hand (phase 1) ──
  const toolName = (t: string) => (isTool(t) ? TOOL_NAME[t] : ([t, t] as const));
  room.on("builder:hold", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const t: unknown = m?.tool;
    if (t === null || t === undefined || t === "") {
      if (isTool(p.held)) {
        p.held = "";
        p.heldAt = 0;
      }
      return;
    }
    if (!isTool(t)) return;
    if (riding(p)) return;
    if (p.gun) return say(p, "Put the gun away first.", "Guarde a arma primeiro.", "warn");
    const inv = invOf(p);
    if (!inv || count(inv, t) < 1) {
      const [en, pt] = toolName(t);
      return say(p, `You haven't a ${en}.`, `Você não tem ${t === "axe" ? "um" : "uma"} ${pt}.`, "warn");
    }
    // (a load in the hands is put down first)
    if (room.transport?.hands(p)) return say(p, "Put the load down first.", "Largue a carga primeiro.", "warn");
    p.held = t;
    p.heldAt = Date.now();
  });
  room.on("builder:tools", (client) => {
    const p = ready(client);
    if (!p) return;
    if (!near(p, TOOL_RACK.x, TOOL_RACK.y, TOOL_RACK.r + 0.6)) return;
    if (!onDuty(p))
      return say(p, "Go on duty with the foreman first.", "Entre em serviço com o mestre de obras primeiro.", "warn");
    const inv = invOf(p);
    if (!inv) return;
    const lack = TOOLS.filter((t) => count(inv, t) < 1);
    if (!lack.length) return say(p, "You've all the tools.", "Você já tem todas as ferramentas.");
    for (const t of lack) give(p, t, 1);
    say(
      p,
      `Took the ${lack.map((t) => TOOL_NAME[t][0]).join(", ")}.`,
      `Pegou: ${lack.map((t) => TOOL_NAME[t][1]).join(", ")}.`,
    );
  });
  room.on("builder:buy", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const what = m?.what === "glass" ? "glass" : m?.what === "bricks" ? "bricks" : null;
    if (!what || !near(p, HARDWARE.x, HARDWARE.y, HARDWARE.r + 0.6)) return;
    const n = HARDWARE_SELLS[what];
    if (room.economy.costs.shops.on && !p.admin) {
      const price = n * room.economy.costs.build.prices[what];
      const w = room.money?.wallet(p.uid);
      if (!w || w.cash + w.bank < price)
        return say(p, `Not enough money (§${price}).`, `Dinheiro insuficiente (§${price}).`, "warn");
      void room.money?.charge(p.uid, price, `shop:${what}`);
    }
    give(p, what, n);
    say(p, `${n} ${MATERIAL_NAME[what][0]}.`, `${n} ${MATERIAL_NAME[what][1]}.`);
  });

  // ── chopping (phase 2; plan 154: the tree's swings, whoever's) ──
  /** Whether a point's in a falling tree's way: another trunk, a building, a wall standing on the land. */
  const inTheWay =
    (cell: string) =>
    (x: number, z: number): boolean => {
      const k = treeCellKey({ x, z });
      if (k !== cell) {
        const o = treeAtCell(k);
        if (o && o.s > SAPLING_MAX && Math.hypot(o.x - x, o.z - z) < treeSize(o).r + 0.35) return true;
      }
      for (const b of BUILDINGS) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true;
      const g = heightAt(x, z);
      for (const w of room.structure.walls) {
        if (w.base > g + 2 || w.base + w.height < g + 0.5) continue;
        const dx = w.b[0] - w.a[0];
        const dy = w.b[1] - w.a[1];
        const L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - w.a[0]) * dx + (z - w.a[1]) * dy) / L2));
        if (Math.hypot(x - (w.a[0] + dx * t), z - (w.a[1] + dy * t)) < 0.35) return true;
      }
      return false;
    };
  room.on("builder:chop", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "axe" || p.level !== 0 || riding(p)) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_GAP) return;
    const before = s.swingAt;
    // (the cell's own spelling — "01,2" is 1,2: one tree, one cut, never felled twice under another name)
    const [ci, cj] = String(m?.cell ?? "")
      .split(",")
      .map(Number);
    if (!Number.isInteger(ci) || !Number.isInteger(cj)) return;
    const cell = `${ci},${cj}`;
    // (plan 171 phase 2: a hung tree cut at again — a few blows and it comes the rest of the way down)
    const hung = falls.find((f) => f.cell === cell && f.hung);
    if (hung) {
      if (Math.hypot(p.x - hung.tree.x, p.y - hung.tree.z) > TOOL_REACH + treeSize(hung.tree).r + 0.4) return;
      s.swingAt = now;
      swung(p);
      hung.blows = (hung.blows ?? 0) + 1;
      if (hung.blows >= HUNG_BLOWS) {
        hung.hung = false;
        hung.at = now - FALL_MS;
        hung.hurt = false;
        room.broadcastMsg("builder:lain", { cell });
        say(p, "It's down.", "Caiu.");
      }
      return;
    }
    if (falls.some((f) => f.cell === cell)) return;
    const t = treeAtCell(cell);
    if (!t) return;
    const { r } = treeSize(t);
    if (Math.hypot(p.x - t.x, p.y - t.z) > TOOL_REACH + r + 0.4) return;
    s.swingAt = now;
    swung(p);
    const rank = isBuilder(p) ? rankNow(p) : 0;
    const of = t.s <= SAPLING_MAX ? 2 : hitsFor(t, rank);
    let ch = chops.get(cell);
    if (!ch || now - ch.at > CHOP_FORGET) {
      ch = { k: 0, at: now, yaw: null, timber: false, cut: newCut() };
      // (plan 171 phase 0, F8a: the town's trees and a home's are nobody's to fell; any tree's a builder's on duty —
      // else the first blow is vandalism, to whoever sees it)
      const kept = treeProtected(t.x, t.z, HOME_LOTS);
      if (kept || !onDuty(p)) {
        room.law?.crime("vandal", p);
        say(
          p,
          kept
            ? "That tree's the town's: felling it is a crime."
            : "Felling's a builder's work, on duty: this is a crime.",
          kept
            ? "Essa árvore é da cidade: derrubar é crime."
            : "Derrubar é trabalho de construtor em serviço: isso é crime.",
          "warn",
        );
      }
    }
    // (plan 171 phase 1, F1a: where the blow lands — the side its feller stands at, the height under the crosshair —
    // and how hard: drawn and let go. A client that says neither swings as before: level, an ordinary blow.)
    const drawn = Number(m?.draw);
    const power = Number.isFinite(drawn) ? drawPower(Math.max(0, Math.min(drawn, now - before))) : 1;
    const hit = strike(ch.cut, of, {
      side: Math.atan2(p.y - t.z, p.x - t.x),
      h: Number.isFinite(Number(m?.h)) ? Number(m?.h) : 0.8,
      power,
      now,
    });
    ch.k = Math.min(1, cutDepth(ch.cut));
    ch.at = now;
    chops.set(cell, ch);
    const done = hit.done;
    room.broadcastMsg("builder:notch", {
      cell,
      x: t.x,
      z: t.z,
      r: treeSize(t).r,
      face: ch.cut.face,
      back: ch.cut.back,
      last: hit.kind,
      rhythm: hit.rhythm,
      k: ch.k,
      by: p.sid,
    });
    // ("Timber!": the swing before the last — its way fixed now, its line on the ground for everyone)
    const downAt = ch.cut.back && ch.cut.back.k >= BACK_COUNTS ? HINGE_AT : 1;
    if (!done && !ch.timber && t.s > SAPLING_MAX && ch.k + TIMBER_AT / of >= downAt - 1e-6) {
      ch.timber = true;
      ch.yaw = fallLine(ch.cut, leanOf(ci, cj), Math.random() * 2 - 1).yaw;
      const len = fallReach(t, ch.yaw, inTheWay(cell));
      const tm: Timber = { cell, x: t.x, z: t.z, yaw: ch.yaw, len, at: now };
      room.broadcastMsg("builder:timber", tm);
      const { h } = treeSize(t);
      for (const q of players())
        if (q.level === 0 && Math.hypot(q.x - t.x, q.y - t.z) < h + 8) say(q, "Timber!", "Olha a árvore!", "warn");
    }
    s.chop = done
      ? null
      : {
          cell,
          hits: Math.min(of - 1, Math.round(ch.k * of)),
          of,
          k: ch.k,
          last: hit.kind,
          rhythm: hit.rhythm,
          set: lineSet(ch.cut),
        };
    s.chopAt = now;
    if (done) {
      chops.delete(cell);
      fell(p, cell, t, now, ch.yaw ?? fallLine(ch.cut, leanOf(ci, cj), Math.random() * 2 - 1).yaw, ch);
    }
    sendSelf(p);
    // (whoever else is at this tree: their bar moves on too)
    for (const [uid, o] of selves)
      if (uid !== p.uid && o.chop?.cell === cell) {
        o.chop = done ? null : { cell, hits: Math.min(o.chop.of - 1, Math.round(ch.k * o.chop.of)), of: o.chop.of };
        const q = playerOf(uid);
        if (q) sendSelf(q);
      }
  });
  /** (plan 171 phase 2) "Timber!": the tree under their axe — its line for everyone, said to those who can hear */
  room.on("builder:shout", (client) => {
    const p = ready(client);
    const s = p ? selfOf(p.uid) : null;
    const cell = s?.chop?.cell;
    const ch = cell ? chops.get(cell) : null;
    const t = cell ? treeAtCell(cell) : null;
    if (!p || !cell || !ch || !t || ch.called) return;
    const [ci, cj] = cell.split(",").map(Number);
    ch.called = true;
    ch.timber = true;
    ch.yaw = fallLine(ch.cut, leanOf(ci, cj), Math.random() * 2 - 1).yaw;
    const tm: Timber = { cell, x: t.x, z: t.z, yaw: ch.yaw, len: fallReach(t, ch.yaw, inTheWay(cell)), at: Date.now() };
    room.broadcastMsg("builder:timber", tm);
    for (const q of players())
      if (q.level === 0 && Math.hypot(q.x - t.x, q.y - t.z) < TIMBER_HEARD)
        say(q, `${p.name}: Timber!`, `${p.name}: Madeira!`, "warn");
  });
  const fell = (p: Player, cell: string, t: Tree, now: number, way: number | null, ch?: Chop) => {
    const yaw = way ?? fallYaw(t, p.x, p.y, (Math.random() - 0.5) * 0.5);
    cuts.set(cell, now);
    layCuts(now);
    if (t.s > SAPLING_MAX) {
      const way2 = inTheWay(cell);
      const reach = fallReach(t, yaw, way2);
      // (plan 171 phase 2: stopped short by another's crown — not a wall — it hangs up there)
      const { h } = treeSize(t);
      const sx = t.x + Math.cos(yaw) * (reach + 0.2);
      const sz = t.z + Math.sin(yaw) * (reach + 0.2);
      const stopper = treeAtCell(treeCellKey({ x: sx, z: sz }));
      const hung = reach < h * HUNG_UNDER && !!stopper && stopper.s > SAPLING_MAX;
      const f: TreeFall = { cell, x: t.x, z: t.z, y: t.y, kind: t.kind, s: t.s, ry: t.ry, yaw, at: now, reach, hung };
      room.broadcastMsg("builder:fall", f);
      falls.push({ cell, tree: t, yaw, at: now, by: p.uid, hurt: false, reach, hung, called: !!ch?.called });
      if (hung)
        say(p, "It's hung up in another tree — cut at it again.", "Enganchou em outra árvore — corte de novo.", "warn");
      // (a back cut with next to no face: it splits up the trunk and the butt kicks back at its feller)
      if (ch && barberChair(ch.cut) && !(p.admin && hasPower(p.powers, "unhurt"))) {
        room.survival?.hurt(p.sid, BARBER_HURT);
        p.fellAt = now;
        p.fellYaw = Math.atan2(p.y - t.z, p.x - t.x);
        say(
          p,
          "It barber-chaired — no face cut: the butt kicked back at you.",
          "Rachou pra cima — sem a boca: o pé da árvore coiceou em você.",
          "warn",
        );
      }
    }
    if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.fell);
  };
  /** A fall's line at the moment it lands: whoever's under it is hit and knocked down; then, lying, it's limbed into
   *  logs along its line. */
  const fallsTick = (now: number) => {
    for (let i = falls.length - 1; i >= 0; i--) {
      const f = falls[i];
      if (!f.hurt && now - f.at >= FALL_MS * 0.75) {
        f.hurt = true;
        for (const q of room.state.players.values()) {
          if (q.level !== 0 || q.hp <= 0 || q.downAt) continue;
          if (q.admin && hasPower(q.powers, "unhurt")) continue;
          if (!underFallTo(f.tree, f.yaw, q.x, q.y, f.reach)) continue;
          room.survival?.hurt(q.sid, FALL_HURT);
          q.fellAt = now;
          q.fellYaw = f.yaw;
          say(q, "A falling tree hit you!", "Uma árvore caiu em cima de você!", "warn");
        }
        // (plan 171 phase 2: and the town's people under it — unless "Timber!" was called: they got clear —, an animal
        // on its line, a parked car's alarm)
        const by = playerOf(f.by);
        if (by && !f.called)
          for (const n of room.state.npcs.values()) {
            if (n.level !== 0 || !underFallTo(f.tree, f.yaw, n.x, n.y, f.reach)) continue;
            const hit = room.npcShots.find((h) => h.hittable(n.id));
            if (!hit) continue;
            hit.hurt(n.id, FALL_HURT, by);
            say(by, `Your tree came down on ${n.name}.`, `Sua árvore caiu em cima de ${n.name}.`, "warn");
          }
        if (by)
          room.animals?.shoot(
            { x: f.tree.x, y: f.tree.z, z: 0.5, yaw: f.yaw, pitch: 0 },
            f.reach,
            () => 100,
            by.sid,
            now,
          );
        for (const o of room.state.objects.values()) {
          if (!o.kind.startsWith("car") || !underFallTo(f.tree, f.yaw, o.x, o.y, f.reach)) continue;
          room.carSeat?.alarm(o.id);
          if (by) say(by, "Your tree came down on a car.", "Sua árvore caiu em cima de um carro.", "warn");
        }
      }
      if (f.hung) continue;
      // (plan 171 phase 3: down, it lies there a trunk — limbed and bucked by the axe, a log a cut)
      if (now - f.at >= FALL_MS) {
        falls.splice(i, 1);
        const n = logsOf(f.tree);
        if (n <= 0) continue;
        const len = Math.max(1.6, Math.min(treeSize(f.tree).h, f.reach));
        trunks.set(f.cell, { tree: f.tree, yaw: f.yaw, reach: f.reach, len, at: now, by: f.by, work: newTrunk(n) });
        room.broadcastMsg("builder:trunk", trunkSeen(f.cell));
      }
    }
    for (const [cell, t] of trunks)
      if (now - t.at > TRUNK_ROTS) {
        t.work.freed = t.work.n;
        room.broadcastMsg("builder:trunk", trunkSeen(cell));
        trunks.delete(cell);
      }
  };
  const trunkSeen = (cell: string): TrunkSeen => {
    const t = trunks.get(cell) as LyingTrunk;
    return {
      cell,
      x: t.tree.x,
      z: t.tree.z,
      yaw: t.yaw,
      len: t.len,
      limbs: t.work.limbs,
      freed: t.work.freed,
      n: t.work.n,
    };
  };
  // (plan 171 phase 4: a log freed on a slope rolls across its length to where the land levels, or a trunk stops it)
  const logHit = (x: number, z: number) => {
    const t = treeAtCell(treeCellKey({ x, z }));
    return !!t && t.s > SAPLING_MAX && Math.hypot(t.x - x, t.z - z) < treeSize(t).r + 0.3;
  };
  const layLog = (x: number, z: number, yaw: number) => {
    const r = rollRest(x, z, yaw, heightAt, logHit);
    room.transport?.lay("log", 1, r.x, r.z, yaw);
  };
  room.on("builder:roll", (client, m) => {
    const p = ready(client);
    if (!p || !isTool(p.held) || p.level !== 0 || riding(p)) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_GAP) return;
    const d = room.state.drops.get(String(m?.id ?? ""));
    if (!d || d.item !== "load:log" || d.level !== 0) return;
    const dist = Math.hypot(d.x - p.x, d.y - p.y);
    if (dist > ROLL.reach || dist < 0.05) return;
    s.swingAt = now;
    swung(p);
    // (shoved across its length, away from who shoved it; then on down any slope)
    const deg = Number(/~h(\d+)/.exec(d.id)?.[1] ?? Number.NaN);
    const yaw = Number.isFinite(deg) ? (deg * Math.PI) / 180 : Math.atan2(d.y - p.y, d.x - p.x) + Math.PI / 2;
    const ax = -Math.sin(yaw);
    const az = Math.cos(yaw);
    const way = ax * (d.x - p.x) + az * (d.y - p.y) >= 0 ? 1 : -1;
    let x = d.x;
    let z = d.y;
    for (let k = 0; k < 3; k++) {
      const nx = x + ax * way * (ROLL.shove / 3);
      const nz = z + az * way * (ROLL.shove / 3);
      if (logHit(nx, nz)) break;
      x = nx;
      z = nz;
    }
    const r = rollRest(x, z, yaw, heightAt, logHit);
    d.x = r.x;
    d.y = r.z;
  });
  // (plan 171 phase 17: a sapling from the yard set in a stump — it grows two days sooner; once a stump)
  room.on("builder:plant", (client, m) => {
    const p = ready(client);
    if (!p || p.level !== 0 || riding(p)) return;
    if (!onDuty(p))
      return say(p, "Saplings are the yard's: go on duty first.", "As mudas são do pátio: entre em serviço.", "warn");
    const [ci, cj] = String(m?.cell ?? "")
      .split(",")
      .map(Number);
    if (!Number.isInteger(ci) || !Number.isInteger(cj)) return;
    const cell = `${ci},${cj}`;
    const at = cuts.get(cell);
    const now = Date.now();
    if (at === undefined || cutStage(at, now, dayScale()) !== "stump") return;
    if (Math.hypot(p.x - (ci + 0.5) * TREE_CELL, p.y - (cj + 0.5) * TREE_CELL) > TREE_CELL + 2) return;
    if (planted.has(cell)) return say(p, "That one's planted already.", "Essa já foi plantada.");
    planted.add(cell);
    cuts.set(cell, at - (PLANT_DAYS * DAY_MS) / dayScale());
    layCuts(now);
    dirty();
    void room.jobs?.done(p, "builder", 0, XP.buck);
    say(p, "Planted: it'll be a tree two days sooner.", "Plantada: vira árvore dois dias antes.");
  });
  room.on("builder:buck", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "axe" || p.level !== 0 || riding(p)) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_GAP) return;
    const cell = String(m?.cell ?? "");
    const t = trunks.get(cell);
    if (!t || trunkDist(t.tree.x, t.tree.z, t.yaw, t.len, p.x, p.y) > BUCK_REACH) return;
    s.swingAt = now;
    swung(p);
    t.at = now;
    const was = workTrunk(t.work);
    if (was === "log" || was === "done") {
      const at = logSpots(t.tree, t.yaw, t.work.n, t.reach)[t.work.freed - 1];
      if (at) layLog(at.x, at.z, at.yaw);
      if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.buck);
    }
    room.broadcastMsg("builder:trunk", trunkSeen(cell));
    if (was === "limb" && !t.work.limbs)
      say(p, "Limbed. Now buck it: a cut a log.", "Desgalhada. Agora trace: um corte, uma tora.");
    if (was === "done") trunks.delete(cell);
  });

  // ── the saw (plan 171 phase 5: by hand — a log dogged down, the motor started, the feed lever held and eased) ──
  const millSeen = (): MillSeen => ({
    by: mill ? (playerOf(mill.uid)?.sid ?? "") : "",
    logs: mill?.run.logs ?? 0,
    pass: mill?.run.pass ?? 0,
    k: mill?.run.k ?? 0,
    rate: mill?.run.rate ?? 0,
    bound: !!mill && mill.run.bound > Date.now(),
    planks: mill?.run.planks ?? 0,
  });
  const millTell = (now: number) => {
    millAt = now;
    room.broadcastMsg("builder:mill", millSeen());
    const p = mill ? playerOf(mill.uid) : undefined;
    if (p) sendSelf(p, true);
  };
  const millStart = (p: Player, logs: number, now: number) => {
    mill = { uid: p.uid, run: newMill(logs, now), feed: false, at: now };
    millTell(now);
    say(
      p,
      "It's dogged down and the motor's running. Hold the feed — ease off before it binds.",
      "Presa no carro, o motor ligado. Segure o avanço — alivie antes de prender.",
    );
  };
  /** the run's over (done, or its sawyer gone): the planks are theirs, the logs not sawn lie by the saw */
  const millEnd = (now: number) => {
    if (!mill) return;
    const { uid, run } = mill;
    const p = playerOf(uid);
    mill = null;
    saw = null;
    if (run.logs > 0) room.transport?.lay("log", run.logs, SAW.x - 1.6, SAW.y - 1.2);
    if (run.planks > 0) {
      // (phase 6: tied in bundles on the outfeed — what's over waits there for the next run's)
      const b = toOutfeed(run.planks);
      if (p) {
        say(
          p,
          `${run.planks} planks${run.binds ? ` — ${run.binds} scorched in a bind` : ""}: ${b} bundle${b === 1 ? "" : "s"} tied on the outfeed${outfeed ? `, ${outfeed} loose there` : ""}.`,
          `${run.planks} tábuas${run.binds ? ` — ${run.binds} queimada(s) numa travada` : ""}: ${b} feixe${b === 1 ? "" : "s"} amarrado${b === 1 ? "" : "s"} na saída${outfeed ? `, ${outfeed} soltas lá` : ""}.`,
        );
        if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.saw * Math.ceil(run.planks / PLANKS_PER_LOG));
      }
    }
    void uid;
    room.broadcastMsg("builder:mill", millSeen());
    if (p) sendSelf(p, true);
    void now;
  };
  const sawBusy = (p: Player) => {
    if (!mill) return false;
    if (mill.uid !== p.uid) say(p, "The saw's running — wait for it.", "A serra está trabalhando — espere.", "warn");
    return true;
  };
  room.on("builder:saw", (client) => {
    const p = ready(client);
    if (!p) return;
    const now = Date.now();
    if (!near(p, SAW.x, SAW.y, SAW.r + 0.6)) return;
    const h = room.transport?.hands(p);
    if (h?.cargo !== "log") return say(p, "Bring a log to the saw.", "Traga uma tora pra serra.", "warn");
    if (isBuilder(p) && rankNow(p) < gate(MILL_RANK))
      return say(
        p,
        "The saw's a Carpenter's (rank 2) — sell your logs to the yard till then.",
        "A serra é do Carpinteiro (nível 2) — venda as toras ao pátio até lá.",
        "warn",
      );
    // (another log rolled on behind the one I'm sawing)
    if (mill?.uid === p.uid) {
      room.transport?.takeHands(p);
      mill.run.logs += h.n;
      return millTell(now);
    }
    if (sawBusy(p)) return;
    room.transport?.takeHands(p);
    millStart(p, h.n, now);
  });
  room.on("builder:feed", (client, m) => {
    const p = ready(client);
    if (!p || mill?.uid !== p.uid) return;
    mill.feed = !!m?.on;
  });
  room.on("builder:millload", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot) return;
    const now = Date.now();
    const car = room.transport?.car(String(m?.car ?? ""));
    if (!car) return;
    if (!car.stopped) return say(p, "Stop first.", "Pare primeiro.", "warn");
    if (Math.hypot(car.back.x - SAW.x, car.back.z - SAW.y) > 7)
      return say(p, "Back it up to the saw.", "Dê ré até a serra.", "warn");
    // (its driver's, or one at its back — someone else's locked load isn't theirs to saw)
    if (!car.may(p)) return say(p, "That's not your load.", "Essa carga não é sua.", "warn");
    if ((room.transport?.aboard(car.key, "log") ?? 0) <= 0)
      return say(p, "No logs in it.", "Não tem toras nele.", "warn");
    if (mill && mill.uid !== p.uid) return void sawBusy(p);
    const n = room.transport?.takeAboard(car.key, "log") ?? 0;
    if (n <= 0) return;
    // (rolled off the bed to the saw's side: sawn one after the other, by hand — get out and take the lever)
    if (mill) mill.run.logs += n;
    else millStart(p, n, now);
    say(
      p,
      `${n} log${n === 1 ? "" : "s"} at the saw. Take the lever.`,
      `${n} tora${n === 1 ? "" : "s"} na serra. Pegue a alavanca.`,
    );
  });
  const sawTick = (now: number) => {
    if (!mill) return;
    const dt = Math.min(0.25, (now - mill.at) / 1000);
    mill.at = now;
    const p = playerOf(mill.uid);
    // (its sawyer gone from the lever: the motor's stopped, what's sawn is theirs)
    if (!p || p.hp <= 0 || (!riding(p) && !near(p, SAW.x, SAW.y, MILL.reach))) return millEnd(now);
    const feed = mill.feed && !riding(p);
    const was = mill.run.k;
    const what = millStep(mill.run, feed, dt, now, fast());
    if (what === "bind")
      say(p, "It bound — you fed it too fast. Clearing…", "Travou — avanço rápido demais. Limpando…", "warn");
    if (what === "done") return millEnd(now);
    // (a pass begun: the cut seen by everyone, as long as a good pace takes)
    if (was === 0 && mill.run.k > 0) {
      saw = { from: now, until: now + (MILL.passS / 0.7) * 1000, logs: 1 };
      room.broadcastMsg("builder:sawrun", saw);
    }
    if (what === "bind" && saw) {
      saw = { from: now, until: now, logs: 1 };
      room.broadcastMsg("builder:sawrun", saw);
    }
    if (what || now - millAt >= 200) millTell(now);
  };
  // (loose loads in vehicles: a car's logs by its key, its bundles of planks as "t:<key>")
  const aboardOf: Record<"log" | "timber", Record<string, number>> = { log: {}, timber: {} };
  const aboardMsg = () => ({
    ...aboardOf.log,
    ...Object.fromEntries(Object.entries(aboardOf.timber).map(([k, n]) => [`t:${k}`, n])),
  });
  if (room.transport)
    room.transport.onAboard = (cargo, byCar) => {
      if (cargo !== "log" && cargo !== "timber") return;
      aboardOf[cargo] = byCar;
      room.broadcastMsg("builder:aboard", aboardMsg());
    };

  // ── putting a piece up, taking one down ──
  const newKeys = () => {
    const used = new Set(room.structure.rooms.map((r) => r.key));
    const base = roomKey(NEW_ROOM);
    return () => {
      let key = base;
      for (let i = 2; used.has(key); i++) key = `${base}-${i}`;
      used.add(key);
      return key;
    };
  };
  const putThing = (o: WorldObjectDef) => {
    if (!entry(o.kind).buildable) return;
    let def = o;
    const on = isOpening(o.kind) && o.props?.free === true ? onOf(o) : null;
    if (on) {
      const w = room.structure.walls.find((q) => q.id === on.wall);
      if (!w) return;
      def = { ...o, ...placeOnWall(w, on.at, o) };
    }
    room.state.objects.set(def.id, toSchema(def));
    if (!config.offline) void api.putObject(def).catch(() => {});
  };
  const dropThing = (id: string) => {
    room.state.objects.delete(id);
    room.state.holds.delete(id);
    if (!config.offline) void api.deleteObject(id).catch(() => {});
  };
  /** A wall op with the rooms its walls close (or open) round found again (as mapedit's). */
  const withRooms = (op: StructOp & { op: "walls" }, level: number): StructOp[] => {
    const walled = applyOps(room.structure, [op]);
    const rooms = roomsAfterWalls(room.structure, walled, level, newKeys());
    return rooms ? [op, rooms.op] : [op];
  };
  const buildPiece = (work: PieceWork | undefined) => {
    if (!work) return;
    for (const o of work.ops) {
      if (o.op === "walls") {
        // (one wall: a wall of that id there already — a restart's retry — skipped)
        const add = o.add.filter((w) => !room.structure.walls.some((q) => q.id === w.id));
        if (!add.length) continue;
        room.applyStruct(withRooms({ op: "walls", remove: [], add }, add[0].floor));
      } else room.applyStruct([o]);
    }
    for (const t of work.things) if (!room.state.objects.has(t.id)) putThing(t);
    room.rescue();
    room.rebuildGrid();
  };
  const removeWall = (w: Wall) => {
    if (!room.structure.walls.some((q) => q.id === w.id)) return;
    room.applyStruct(withRooms({ op: "walls", remove: [w.id], add: [] }, w.floor));
    for (const o of objects()) {
      const on = isOpening(o.kind) ? onOf(o) : null;
      if (on?.wall === w.id) dropThing(o.id);
    }
  };
  const debris = (list: Debris[]) => {
    if (list.length) room.broadcastMsg("builder:debris", list);
  };
  const wallDebris = (w: Wall): Debris => ({
    x: (w.a[0] + w.b[0]) / 2,
    y: (w.a[1] + w.b[1]) / 2,
    z: w.base + w.height / 2,
    w: Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]),
    h: w.height,
    yaw: Math.atan2(w.b[1] - w.a[1], w.b[0] - w.a[0]),
    mat: wallMaterial(w),
    kind: "wall",
    d: w.thick ?? 0.2,
  });
  /** a floor's or roof's debris: its outline's box (its boards) */
  const ringDebris = (
    ring: readonly XY[] | undefined,
    x: number,
    y: number,
    z: number,
    kind: "roof" | "floor",
  ): Debris => {
    const xs = ring?.length ? ring.map((r) => r[0]) : [x - 2, x + 2];
    const ys = ring?.length ? ring.map((r) => r[1]) : [y - 2, y + 2];
    const w = Math.max(...xs) - Math.min(...xs);
    const d = Math.max(...ys) - Math.min(...ys);
    return {
      x: (Math.max(...xs) + Math.min(...xs)) / 2,
      y: (Math.max(...ys) + Math.min(...ys)) / 2,
      z,
      w: Math.max(1, w),
      h: kind === "roof" ? 0.6 : 0.2,
      d: Math.max(1, d),
      yaw: 0,
      mat: "planks",
      kind,
    };
  };
  const openingDebris = (kind: string, x: number, y: number, z: number, yaw: number): Debris => {
    const door = !kind.startsWith("window");
    return {
      x,
      y,
      z,
      w: door ? 0.9 : 1,
      h: door ? 2 : 1.2,
      yaw,
      mat: door ? "planks" : "glass",
      kind: door ? "door" : "window",
    };
  };
  /** Knock a demolition's piece down: what it is goes, its debris, some planks back where it stood. */
  const knockPiece = (c: Contract, pieceId: string, p: Player | null, how: "sledge" | "claw" = "sledge"): void => {
    const piece = c.pieces.find((q) => q.id === pieceId);
    if (!piece) return;
    const lot = lotBy(c.lot);
    const floors = lot ? lotFloors(room.structure, lot.key) : [];
    const levels = new Set(floors.map((f) => f.index));
    const [kind, ref] = [piece.kind, pieceId.slice(pieceId.indexOf(":") + 1)];
    const bits: Debris[] = [];
    if (kind === "wall") {
      const w = room.structure.walls.find((q) => q.id === ref);
      if (w) {
        bits.push(wallDebris(w));
        removeWall(w);
      }
    } else if (kind === "roof") {
      const f = Number(ref);
      const rs = (room.structure.roofs ?? []).filter((r) => r.floor === f);
      if (rs.length) {
        room.applyStruct([{ op: "roofs", floor: f, roofs: [] }]);
        bits.push(ringDebris(piece.ring ?? rs[0]?.outline, piece.x, piece.y, piece.z, "roof"));
      }
    } else if (kind === "floor") {
      const f = Number(ref);
      room.applyStruct([
        { op: "slabs", floor: f, slabs: room.structure.slabs.filter((q) => q.floor === f && q.top === "g") },
        { op: "layer", name: "tiles", floor: f, data: null },
      ]);
      bits.push(ringDebris(piece.ring, piece.x, piece.y, piece.z, "floor"));
    } else if (kind === "opening") {
      const o = room.state.objects.get(ref);
      const d = o ? fromSchema(o) : null;
      if (o) dropThing(ref);
      bits.push(openingDebris(d?.kind ?? piece.thing ?? "door", piece.x, piece.y, piece.z, d?.yaw ?? 0));
    } else if (kind === "furnish") {
      for (const o of objects()) if (levels.has(Number(o.props?.level)) && !isOpening(o.kind)) dropThing(o.id);
    }
    piece.done = true;
    // (plan 171 phase 13: what came down is rubble on the plot — the good boards and bricks picked out of it by how
    // gently it came; the rest shovelled off before the contract closes)
    const sv = salvageOf(piece.bill, how);
    c.salvage = { planks: (c.salvage?.planks ?? 0) + sv.planks, bricks: (c.salvage?.bricks ?? 0) + sv.bricks };
    c.rubble = Math.min(RUBBLE.max, (c.rubble ?? 0) + rubbleOf(piece.bill));
    void p;
    debris(bits);
    room.rescue();
    room.rebuildGrid();
  };

  // ── contracts (phase 7) ──
  const contractId = () => `bc${Date.now().toString(36)}${(seq++).toString(36)}`;
  const pieceIds = () => {
    let n = 0;
    const stamp = Date.now().toString(36);
    return (k: string) => `${k[0]}c${stamp}${(n++).toString(36)}${(seq++ % 1296).toString(36)}`;
  };
  /** A lot's own name, in Portuguese ("Plot 2" → "Lote 2") */
  const plotPt = (lot: HomeLotDef) => lotNamePt(lot.name).split(",")[0];
  const full = () => contracts.size >= BOARD_MAX;
  /** A build's pieces from a blueprint on a lot (claimed already): its storeys staked out now. */
  const buildFrom = (lot: HomeLotDef, bp: BlueprintData): Pick<Contract, "pieces" | "work"> | string => {
    let r: ReturnType<typeof blueprintBuild>;
    try {
      r = blueprintBuild(room.structure, lot, bp, objects(), pieceIds());
    } catch {
      return "that blueprint won't do";
    }
    if (typeof r === "string") return r;
    const after = applyOps(room.structure, r.ops);
    const plan = planPieces(r.ops, r.things, after.floors);
    if (plan.stake.length) room.applyStruct(plan.stake);
    return { pieces: plan.pieces, work: plan.work };
  };
  const townPost = (lot: HomeLotDef, now: number) => {
    const g = lotGround(room.structure, lot.key);
    const floors = lotFloors(room.structure, lot.key).filter((f) => !f.away);
    const levels = new Set(floors.map((f) => f.index));
    const standing =
      !!g &&
      (room.structure.walls.some((w) => levels.has(w.floor)) ||
        (room.structure.roofs ?? []).some((r) => levels.has(r.floor)));
    if (standing) {
      const at = plots.get(lot.key) ?? now;
      if (!plots.has(lot.key)) plots.set(lot.key, now);
      if (now - at < standsMs() || full()) return;
      const pieces = demolishPieces(room.structure, floors, objects());
      const id = contractId();
      contracts.set(id, {
        id,
        kind: "demolish",
        lot: lot.key,
        for: { town: true, name: "Town hall" },
        title: [`Knock down the house on ${lot.name}`, `Derrubar a casa do ${plotPt(lot)}`],
        pay: contractPay("demolish", pieces.length),
        xp: 20 + pieces.length,
        pieces,
        by: 0,
        takenAt: 0,
        at: now,
      });
      // (whoever lived there moves out)
      if (residents.delete(lot.key)) room.state.npcs.delete(homeId(lot.key));
      dirty();
      boardDirty = true;
      return;
    }
    if (full()) return;
    // (an empty plot: the town's again, a house for someone on it)
    if (g && g.claim?.owner !== TOWN.uid) return;
    if (!g && !room.homes?.claimFor(lot, TOWN)) return;
    plots.delete(lot.key);
    const who = FOR_NAMES[Math.floor(Math.random() * FOR_NAMES.length)];
    // (plan 154: a small set of the town's own — one storey or two, furnished)
    const bp = (process.env.YUTOPIA_BUILDER_HOUSE === "two" ? twoStoreyHouse : townHouse)(
      `${lot.key}:${now}`,
      lot.x1 - lot.x0,
      lot.z1 - lot.z0,
    );
    const made = buildFrom(lot, bp);
    if (typeof made === "string") {
      console.warn(`[builder] ${lot.key}: ${made}`);
      return;
    }
    const id = contractId();
    contracts.set(id, {
      id,
      kind: "build",
      lot: lot.key,
      for: { npc: `builder:${who}`, name: who },
      title: [`A house for ${who} on ${lot.name}`, `Uma casa para ${who} no ${plotPt(lot)}`],
      pay: contractPay("build", made.pieces.length),
      xp: 30 + made.pieces.length * 2,
      blueprint: bp,
      pieces: made.pieces,
      work: made.work,
      by: 0,
      takenAt: 0,
      at: now,
      pile: 0,
    });
    dirty();
    boardDirty = true;
  };
  /** all the planks a contract's pieces take (done or not) */
  const siteNeed0 = (c: Contract) => c.pieces.reduce((n, q) => n + q.bill.planks, 0);
  const finish = (c: Contract, p: Player | null, now: number) => {
    contracts.delete(c.id);
    const lot = lotBy(c.lot);
    if (c.kind === "demolish" && lot) {
      room.homes?.release(lot.key);
      plots.delete(lot.key);
    }
    if ((c.kind === "build" || c.kind === "post") && lot?.town) plots.set(lot.key, now);
    // (plan 154 phase 7: the town's house built — its owner moves in)
    if (c.kind === "build" && lot && "npc" in c.for) moveIn(c, lot, now);
    if (p) {
      // (plan 171 phase 11: the foreman's inspection of a build — bent nails, planks left on the pile, the time —
      // a grade, and the pay by it; a D still pays 60%)
      const ins =
        c.kind === "demolish"
          ? null
          : inspect(c.bent ?? 0, Math.max(1, c.blows ?? 0), c.pile ?? 0, siteNeed0(c), now - (c.takenAt || now));
      const k = ins ? GRADE_PAYS[ins.grade] : 1;
      if (ins)
        say(
          p,
          `Rui's inspection: grade ${ins.grade} (${Math.round(k * 100)}% of the pay) — bent nails −${ins.bent}, waste −${ins.waste}, time −${ins.late}.`,
          `Vistoria do Rui: nota ${ins.grade} (${Math.round(k * 100)}% do pagamento) — pregos tortos −${ins.bent}, sobra −${ins.waste}, prazo −${ins.late}.`,
          ins.grade === "A" ? undefined : "warn",
        );
      const off = c.docked ?? 0;
      if (off)
        say(
          p,
          `§${off} off the pay: deliveries and what the yard was out of.`,
          `§${off} a menos: entregas e o que faltava no pátio.`,
          "warn",
        );
      // (phase 15: split by the work each hand on it did — whoever's here and did some)
      const hands = [c.by, ...(c.with ?? [])]
        .map((u) => ({ q: u === p.uid ? p : playerOf(u), n: c.share?.[u] ?? 0 }))
        .filter((h): h is { q: Player; n: number } => !!h.q && (h.n > 0 || h.q === p));
      if (!hands.some((h) => h.q === p)) hands.push({ q: p, n: c.share?.[p.uid] ?? 0 });
      const total = hands.reduce((n, h) => n + h.n, 0);
      for (const h of hands) {
        const part = hands.length === 1 ? 1 : total > 0 ? h.n / total : 1 / hands.length;
        if (hands.length > 1)
          say(
            h.q,
            `Your share: ${Math.round(part * 100)}% of the work.`,
            `Sua parte: ${Math.round(part * 100)}% do trabalho.`,
          );
        const sum = Math.max(0, Math.round((c.kind === "post" ? (c.escrow ?? 0) : c.pay) * k) - off);
        if (c.kind === "post") {
          void room.money?.change(h.q.uid, 0, Math.round(sum * part), "pay:builder", c.title[0]);
          void room.jobs?.done(h.q, "builder", 0, Math.round(c.xp * part));
        } else void room.jobs?.done(h.q, "builder", Math.round(sum * part), Math.round(c.xp * part), c.title[0]);
      }
      // (plan 171 phase 0: off duty nothing's paid — said, not left to be found out)
      if (onDuty(p)) say(p, `Contract done: ${c.title[0]}.`, `Contrato concluído: ${c.title[1]}.`);
      else
        say(
          p,
          `Contract done: ${c.title[0]} — but you're off duty: nothing's paid. Go on duty with Rui first.`,
          `Contrato concluído: ${c.title[1]} — mas você está fora de serviço: nada foi pago. Entre em serviço com o Rui antes.`,
          "warn",
        );
    }
    if (c.kind === "post" && "uid" in c.for) {
      const owner = playerOf(c.for.uid);
      if (owner)
        say(
          owner,
          `Your house on ${lot?.name ?? c.lot} is built.`,
          `Sua casa no ${lot ? plotPt(lot) : c.lot} está pronta.`,
        );
    }
    tellHands(c);
    boardDirty = true;
    dirty();
  };
  room.on("builder:board", (client) => {
    const p = room.state.players.get(client.sessionId);
    if (!p || p.bot) return;
    watching.add(client.sessionId);
    sendBoard(p);
    sendSelf(p, true);
  });
  room.on("builder:take", (client, m) => {
    const p = ready(client);
    if (!p) return;
    if (!onDuty(p))
      return say(
        p,
        "Go on duty with the foreman at the builders' yard first.",
        "Entre em serviço com o mestre de obras no pátio primeiro.",
        "warn",
      );
    if (mineOf(p.uid))
      return say(p, "Finish the contract you have first.", "Termine o contrato que você já tem.", "warn");
    const c = contracts.get(String(m?.id ?? ""));
    if (!c) return say(p, "That one's taken.", "Esse já foi pego.", "warn");
    // (plan 171 phase 15: taken by another — joined at its plot, to four hands; the pay's split by the work)
    if (c.by && c.by !== p.uid) {
      const lot = lotBy(c.lot);
      if (c.crew) return say(p, "The yard's crew has that one.", "Esse está com a equipe do pátio.", "warn");
      if (1 + (c.with?.length ?? 0) >= CREW_MAX) return say(p, "That site's full.", "Essa obra está cheia.", "warn");
      if (!lot || Math.hypot(p.x - (lot.x0 + lot.x1) / 2, p.y - (lot.z0 + lot.z1) / 2) > JOIN_REACH)
        return say(p, "Join it at its plot.", "Entre nela no lote da obra.", "warn");
      c.with = [...(c.with ?? []), p.uid];
      boardDirty = true;
      tellHands(c);
      const boss = playerOf(c.by);
      if (boss) say(boss, `${p.name.split(" ")[0]} joined your site.`, `${p.name.split(" ")[0]} entrou na sua obra.`);
      return say(
        p,
        `Joined: ${c.title[0]}. The pay's split by the work each does.`,
        `Entrou: ${c.title[1]}. O pagamento é dividido pelo trabalho de cada um.`,
      );
    }
    if (rankNow(p) < gate(CONTRACT_RANK[c.kind]))
      return say(
        p,
        c.kind === "demolish" ? "Demolitions are a Mason's (rank 3)." : "Not at your rank yet.",
        c.kind === "demolish" ? "Demolição é com Pedreiro (nível 3)." : "Ainda não no seu nível.",
        "warn",
      );
    if (c.kind === "post" && "uid" in c.for && c.for.uid === p.uid)
      return say(
        p,
        "Build your own house yourself, or let someone else take it.",
        "Construa sua casa você mesmo, ou deixe outra pessoa pegar.",
        "warn",
      );
    c.by = p.uid;
    c.takenAt = Date.now();
    c.lastAt = c.takenAt;
    c.crew = false;
    boardDirty = true;
    sendSelf(p);
    const down = c.kind === "demolish";
    const short = down ? 0 : Math.max(0, siteNeed(c.pieces) - (c.pile ?? 0));
    const [ten, tpt] = [
      `${c.title[0]}. Take a ${down ? "sledgehammer" : "hammer"} to the plot${short ? ` — and ${short} planks to its pile` : ""}.`,
      `${c.title[1]}. Leve ${down ? "a marreta" : "o martelo"} ao lote${short ? ` — e ${short} tábuas pra pilha` : ""}.`,
    ];
    say(p, `Took it: ${ten}`, `Pegou: ${tpt}`);
    // (plan 173: the foreman's text — the contract on the phone)
    jobText(p.uid, "foreman", `It's yours: ${ten}`, `É sua: ${tpt}`);
  });
  room.on("builder:drop", (client) => {
    const p = room.state.players.get(client.sessionId);
    const c = p ? mineOf(p.uid) : null;
    if (!p || !c) return;
    // (plan 171 phase 15: one who joined leaves it; its taker gone, the next hand has it)
    if (c.by !== p.uid) c.with = (c.with ?? []).filter((u) => u !== p.uid);
    else if (c.with?.length) c.by = c.with.shift() as number;
    else {
      c.by = 0;
      c.takenAt = 0;
    }
    const s = selfOf(p.uid);
    s.nail = null;
    boardDirty = true;
    sendSelf(p);
    tellHands(c);
  });
  room.on("builder:post", (client, m) => {
    const p = ready(client);
    if (!p) return;
    const lot = lotBy(String(m?.lot ?? ""));
    if (!lot || lot.town) return;
    if (lotRole(room.structure, lot.key, p.uid) !== "owner")
      return say(p, "Only its owner can hire a builder.", "Só o dono pode contratar um construtor.", "warn");
    if ([...contracts.values()].some((c) => c.lot === lot.key))
      return say(p, "There's a job posted there already.", "Já tem uma obra anunciada aí.", "warn");
    if (full()) return say(p, "The board's full — try again later.", "O quadro está cheio — tente mais tarde.", "warn");
    const data = m?.data as BlueprintData;
    if (!data || typeof data !== "object" || JSON.stringify(data).length > BLUEPRINT_MAX_BYTES)
      return say(p, "That blueprint won't do.", "Essa planta não serve.", "warn");
    const why = blueprintWhy(room.structure, lot, data, objects());
    if (why) return say(p, `${cap(why)}.`, `${cap(why)}.`, "warn");
    const escrow = Math.max(50, Math.min(100_000, Math.round(Number(m?.pay) || 0)));
    const w = room.money?.wallet(p.uid);
    if (!w || w.bank < escrow)
      return say(p, `Not enough in the bank (§${escrow}).`, `Saldo insuficiente no banco (§${escrow}).`, "warn");
    void room.money?.change(p.uid, 0, -escrow, "builder:post", lot.name).then((ok) => {
      if (!ok) return say(p, "The bank said no.", "O banco recusou.", "warn");
      const made = buildFrom(lot, data);
      if (typeof made === "string") {
        void room.money?.change(p.uid, 0, escrow, "builder:post:back", lot.name);
        return say(p, `${cap(made)}.`, `${cap(made)}.`, "warn");
      }
      const id = contractId();
      const first = p.name.split(" ")[0];
      contracts.set(id, {
        id,
        kind: "post",
        lot: lot.key,
        for: { uid: p.uid, name: p.name },
        title: [`${first}'s house on ${lot.name}`, `A casa de ${first} no ${plotPt(lot)}`],
        pay: escrow,
        escrow,
        xp: 30 + made.pieces.length * 2,
        blueprint: data,
        pieces: made.pieces,
        work: made.work,
        by: 0,
        takenAt: 0,
        at: Date.now(),
        pile: 0,
      });
      boardDirty = true;
      dirty();
      say(
        p,
        `Posted: a builder (or, if nobody takes it, the yard's crew) will build it for §${escrow}.`,
        `Anunciado: um construtor (ou, se ninguém pegar, a equipe do pátio) vai construir por §${escrow}.`,
      );
    });
  });

  // ── the site's pile (plan 154 F1a): planks brought, bundles made, the yard buying what's spare ──
  /** the build whose pile is in reach (on foot, or a car's back within PILE_CAR) */
  const siteNear = (x: number, y: number, r: number): Contract | null => {
    for (const c of contracts.values()) {
      if (c.kind === "demolish") continue;
      const lot = lotBy(c.lot);
      if (!lot) continue;
      const at = pileAt(lot);
      if (Math.hypot(x - at.x, y - at.y) <= r) return c;
    }
    return null;
  };
  const piled = (p: Player, c: Contract, got: number) => {
    // (plan 171 phase 0: a pile takes what it needs — what's over goes back to who brought it, not into the air)
    const room0 = Math.max(0, siteNeed(c.pieces) - (c.pile ?? 0));
    const n = Math.min(got, room0);
    if (got > n) give(p, "planks", got - n);
    if (n <= 0) return say(p, "The pile's got all it needs.", "A pilha já tem tudo que precisa.");
    c.pile = (c.pile ?? 0) + n;
    worked(c, p, Math.ceil(n / BUNDLE));
    boardDirty = true;
    dirty();
    const want = Math.max(0, siteNeed(c.pieces) - c.pile);
    say(
      p,
      `${n} planks on the pile${want ? ` — ${want} more wanted` : " — that's all it needs"}.`,
      `${n} tábuas na pilha${want ? ` — faltam ${want}` : " — é tudo que precisa"}.`,
    );
    if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.saw * Math.max(1, Math.round(n / BUNDLE)));
    tellHands(c);
  };
  // (plan 171 phase 12: planks ordered from the yard's stock — its own truck brings them to the pile, at a fee)
  const orders: { contract: string; n: number; due: number }[] = [];
  const orderMs = () => Number(process.env.YUTOPIA_BUILDER_ORDER_MS) || ORDER_MS;
  room.on("builder:order", (client) => {
    const p = ready(client);
    if (!p) return;
    const c = mineOf(p.uid);
    if (!c || c.kind === "demolish")
      return say(p, "No site of yours to order for.", "Você não tem obra pra pedir.", "warn");
    const coming = orders.filter((o) => o.contract === c.id).reduce((n, o) => n + o.n, 0);
    const want = Math.max(0, siteNeed(c.pieces) - (c.pile ?? 0) - coming);
    if (!want) return say(p, "The pile's got (or is getting) all it needs.", "A pilha já tem (ou vai ter) tudo.");
    const n = Math.min(want, stock.planks);
    if (n <= 0)
      return say(p, "The yard's out of planks — saw some.", "O pátio está sem tábuas — serre algumas.", "warn");
    const now = Date.now();
    stock.planks -= n;
    stockChanged();
    // (phase 18: a Contractor's deliveries are free)
    const fee = rankNow(p) >= 5 ? 0 : Math.ceil(n / BUNDLE) * ORDER_FEE;
    c.docked = (c.docked ?? 0) + fee;
    orders.push({ contract: c.id, n, due: now + orderMs() });
    say(
      p,
      `${n} planks ordered from the yard — its truck's on the way (§${fee} off the pay).${n < want ? ` The yard had no more: ${want - n} still wanted.` : ""}`,
      `${n} tábuas pedidas ao pátio — o caminhão dele está a caminho (§${fee} a menos no pagamento).${n < want ? ` O pátio não tinha mais: faltam ${want - n}.` : ""}`,
    );
  });
  const ordersTick = (now: number) => {
    for (let i = orders.length - 1; i >= 0; i--) {
      const o = orders[i];
      if (o.due > now) continue;
      orders.splice(i, 1);
      const c = contracts.get(o.contract);
      // (the site's gone: back to the yard)
      if (!c) {
        stock.planks += o.n;
        stockChanged();
        continue;
      }
      c.pile = (c.pile ?? 0) + o.n;
      boardDirty = true;
      dirty();
      const p = playerOf(c.by);
      if (p) {
        say(
          p,
          `The yard's truck left ${o.n} planks on your pile.`,
          `O caminhão do pátio deixou ${o.n} tábuas na sua pilha.`,
        );
        sendSelf(p);
      }
    }
  };
  room.on("builder:deliver", (client, m) => {
    const p = ready(client);
    if (!p) return;
    // a pickup's bed of bundles
    if (typeof m?.car === "string" && m.car) {
      const car = room.transport?.car(m.car);
      if (!car) return;
      const c = siteNear(car.back.x, car.back.z, PILE_CAR);
      if (!c) return say(p, "Back it up to a site's pile.", "Dê ré até a pilha de uma obra.", "warn");
      if (!car.stopped) return say(p, "Stop first.", "Pare primeiro.", "warn");
      if (!car.may(p)) return say(p, "That's not your load.", "Essa carga não é sua.", "warn");
      const n = room.transport?.takeAboard(car.key, "timber") ?? 0;
      if (n <= 0) return say(p, "No planks in it.", "Não tem tábuas nele.", "warn");
      return piled(p, c, n * BUNDLE);
    }
    if (p.level !== 0) return;
    const c = siteNear(p.x, p.y, PILE_REACH);
    if (!c) return;
    // a bundle in the hands
    const h = room.transport?.hands(p);
    if (h?.cargo === "timber") {
      room.transport?.takeHands(p);
      return piled(p, c, h.n * BUNDLE);
    }
    // planks from the pack: what's still wanted
    const want = Math.max(0, siteNeed(c.pieces) - (c.pile ?? 0));
    if (!want) return say(p, "The pile's got all it needs.", "A pilha já tem tudo que precisa.");
    const inv = invOf(p);
    const n = inv ? Math.min(want, count(inv, "planks")) : 0;
    if (!inv || n <= 0) return say(p, "You've no planks.", "Você não tem tábuas.", "warn");
    takeStack(inv, "planks", n);
    room.survival?.changed(p.sid);
    piled(p, c, n);
  });
  // (a bundle of planks tied at the yard's stack: a load to carry, or a pickup's bed of them)
  room.on("builder:bundle", (client) => {
    const p = ready(client);
    if (!p || !near(p, TIMBER_STACK.x, TIMBER_STACK.y, TIMBER_STACK.r + 0.6)) return;
    if (room.transport?.hands(p)) return say(p, "Your hands are full.", "Suas mãos estão ocupadas.", "warn");
    const inv = invOf(p);
    if (!inv || count(inv, "planks") < BUNDLE)
      return say(p, `A bundle's ${BUNDLE} planks.`, `Um feixe são ${BUNDLE} tábuas.`, "warn");
    takeStack(inv, "planks", BUNDLE);
    room.survival?.changed(p.sid);
    room.transport?.lay("timber", 1, p.x, p.y);
    say(p, "A bundle of planks, ready to carry.", "Um feixe de tábuas, pronto pra carregar.");
  });
  // (the yard buys spare planks: a builder's on duty, at the yard — the phone's board asks)
  room.on("builder:sell", (client) => {
    const p = ready(client);
    if (!p) return;
    if (!near(p, FOREMAN.x, FOREMAN.y, 16))
      return say(p, "Sell planks at the builders' yard.", "Venda tábuas no pátio dos construtores.", "warn");
    if (!onDuty(p))
      return say(p, "Go on duty with the foreman first.", "Entre em serviço com o mestre de obras primeiro.", "warn");
    // (plan 171 phase 6: a bundle on the shoulder, a log — onto the yard's piles: its stock)
    const h = room.transport?.hands(p);
    if (h?.cargo === "timber" || h?.cargo === "log") {
      room.transport?.takeHands(p);
      const logs = h.cargo === "log";
      const k = logs ? h.n : h.n * BUNDLE;
      if (logs) stock.logs += k;
      else stock.planks += k;
      stockChanged();
      const worth = logs ? k * YARD_PLANK * 2 : k * YARD_PLANK;
      void room.jobs?.done(p, "builder", worth, 0, logs ? `${k} logs` : `${k} planks`).then((paid) => {
        say(
          p,
          `The yard took ${k} ${logs ? "log" : "plank"}${k === 1 ? "" : "s"} for §${paid}.`,
          `O pátio comprou ${k} ${logs ? "tora" : "tábua"}${k === 1 ? "" : "s"} por §${paid}.`,
        );
      });
      return;
    }
    const inv = invOf(p);
    const n = inv ? Math.min(YARD_BUYS_MAX, count(inv, "planks")) : 0;
    if (!inv || (n <= 0 && !count(inv, "bricks") && !count(inv, "glass")))
      return say(p, "Bring a bundle of planks.", "Traga um feixe de tábuas.", "warn");
    takeStack(inv, "planks", n);
    // (phase 12: and Hardware's bricks and glass in the pack — the yard's stock of them, paid as its planks are)
    for (const k of ["bricks", "glass"] as const) {
      const m = count(inv, k);
      if (!m) continue;
      takeStack(inv, k, m);
      stock[k] += m;
      void room.jobs?.done(p, "builder", m * RUSH_PRICE[k], 0, `${m} ${k}`);
    }
    room.survival?.changed(p.sid);
    stock.planks += n;
    stockChanged();
    void room.jobs?.done(p, "builder", n * YARD_PLANK, 0, `${n} planks`).then((paid) => {
      say(p, `The yard took ${n} planks for §${paid}.`, `O pátio comprou ${n} tábuas por §${paid}.`);
    });
  });

  // ── the hammer (phase 5; plan 154 F3a: the left button held, a blow a nail) ──
  const distToPiece = (p: Player, q: Contract["pieces"][number]): number => {
    if (q.line) {
      const [a, b] = q.line;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / L2));
      return Math.hypot(p.x - (a[0] + dx * t), p.y - (a[1] + dy * t));
    }
    if (q.ring?.length) {
      const xs = q.ring.map((r) => r[0]);
      const ys = q.ring.map((r) => r[1]);
      const ox = Math.max(Math.min(...xs) - p.x, 0, p.x - Math.max(...xs));
      const oy = Math.max(Math.min(...ys) - p.y, 0, p.y - Math.max(...ys));
      return Math.hypot(ox, oy);
    }
    return Math.hypot(p.x - q.x, p.y - q.y);
  };
  /** a piece's nails for this one (quicker by their rank; tests' fast) */
  function nailsOf(p: Player, q: Contract["pieces"][number]): number {
    return Math.max(1, Math.ceil(nailsFor(q.bill, isBuilder(p) ? rankNow(p) : 0) / fast()));
  }
  const hammerReach = (q: Contract["pieces"][number]) => HAMMER_REACH + (q.kind === "roof" ? 2 : 0);
  room.on("builder:hammer", (client, m) => {
    const p = ready(client);
    if (!p || p.held !== "hammer" || riding(p)) return;
    const c = mineOf(p.uid);
    if (!c || c.kind === "demolish") return;
    const s = selfOf(p.uid);
    const now = Date.now();
    if (now - s.swingAt < SWING_GAP) return;
    const id = String(m?.piece ?? "");
    const q = c.pieces.find((x) => x.id === id);
    if (!q || q.done || !pieceReady(c.pieces, id)) return say(p, "Not that one yet.", "Esse ainda não.", "warn");
    // (a storey's piece is reached from its own floor or the land — the roof's from under it too)
    if (distToPiece(p, q) > hammerReach(q)) return say(p, "Closer.", "Mais perto.", "warn");
    // (plan 171 phases 7–9: it goes up in stages; each stage's planks come off the pile as it's begun — the last blow
    // wants them all; a wall's nails are walked along it; the blow lands by its beat)
    const of = nailsOf(p, q);
    const names = stagesOf(q.kind, q.storey, q.mat ?? "");
    const how: Blow = s.nail?.piece === id ? blowLands(now - s.swingAt) : "set";
    const add = how === "rushed" ? 0 : how === "beat" ? 2 : 1;
    const last = (q.hits ?? 0) + add >= of;
    const stage = stageAt(names.length, q.hits ?? 0, of);
    const need = pieceNeed(q);
    const want = last ? need : stageNeed(need, stage, names.length);
    const short = want - (q.got ?? 0);
    if (short > 0) {
      if ((c.pile ?? 0) < short) {
        s.nail = null;
        sendSelf(p);
        return say(
          p,
          `The pile's short: ${names[stage][0]} takes ${short} planks, ${c.pile ?? 0} there. Bring planks.`,
          `A pilha está curta: ${names[stage][1]} leva ${short} tábuas, tem ${c.pile ?? 0}. Traga tábuas.`,
          "warn",
        );
      }
      c.pile = (c.pile ?? 0) - short;
      q.got = want;
    }
    if (q.line && of > 2) {
      const sp = nailSpot(q.line, q.hits ?? 0, of);
      if (Math.hypot(p.x - sp[0], p.y - sp[1]) > NAIL_REACH) {
        if (now - s.farAt > 3000) {
          s.farAt = now;
          say(p, "The next nail's further along the wall.", "O próximo prego é mais adiante na parede.", "warn");
        }
        return;
      }
    }
    s.swingAt = now;
    swung(p);
    if (!s.nail || s.nail.piece !== id || Math.hypot(p.x - s.nail.x, p.y - s.nail.y) > HAMMER_ROOT)
      s.nail = { piece: id, contract: c.id, x: p.x, y: p.y };
    s.blow = how;
    c.lastAt = now;
    // (rushed: the nail bends — pulled with the claw, the blow lost, the foreman's to count)
    if (how === "rushed") {
      c.bent = (c.bent ?? 0) + 1;
      dirty();
      return sendSelf(p);
    }
    q.hits = (q.hits ?? 0) + add;
    c.blows = (c.blows ?? 0) + add;
    worked(c, p, add);
    dirty();
    if (q.hits < of) {
      sendSelf(p);
      return;
    }
    // (the last nail: it's up)
    // (plan 171 phase 12: its bricks and glass off the yard's stock — out, the foreman has them in, off the pay)
    for (const k of ["bricks", "glass"] as const) {
      const n = q.bill[k];
      if (!n) continue;
      const has = Math.min(n, stock[k]);
      stock[k] -= has;
      if (n > has) c.docked = (c.docked ?? 0) + (n - has) * RUSH_PRICE[k];
      if (has) stockChanged();
    }
    s.nail = null;
    buildPiece(c.work?.[q.id]);
    q.done = true;
    q.hits = 0;
    if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.piece);
    boardDirty = true;
    if (c.pieces.every((x) => x.done)) finish(c, p, now);
    else sendSelf(p);
  });
  /** A hammering stops: blows no longer coming, the hammer put away, walked off, down, in a car — its bar gone. */
  const hammerTick = (now: number) => {
    for (const [uid, s] of selves) {
      if (!s.nail) continue;
      const p = playerOf(uid);
      const c = contracts.get(s.nail.contract);
      const q = c?.pieces.find((x) => x.id === s.nail?.piece);
      const off =
        !p ||
        !c ||
        !onIt(c, uid) ||
        !q ||
        q.done ||
        now - s.swingAt > NAIL_IDLE ||
        p.held !== "hammer" ||
        p.hp <= 0 ||
        !!p.downAt ||
        !!p.fellAt ||
        riding(p) ||
        distToPiece(p, q) > hammerReach(q) + 0.5;
      if (!off) continue;
      s.nail = null;
      if (p) sendSelf(p);
    }
  };

  // (plan 171 phase 13: the rubble shovelled off — the contract closes on a clean plot; what was picked out of it
  // goes to the yard's stock, paid a little)
  room.on("builder:clear", (client) => {
    const p = ready(client);
    if (!p || riding(p)) return;
    const c = mineOf(p.uid);
    if (!c || c.kind !== "demolish" || !(c.rubble ?? 0) || !c.pieces.every((x) => x.done)) return;
    const lot = lotBy(c.lot);
    if (!lot || Math.hypot(p.x - (lot.x0 + lot.x1) / 2, p.y - (lot.z0 + lot.z1) / 2) > RUBBLE.reach) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < RUBBLE.everyMs) return;
    s.swingAt = now;
    swung(p);
    c.rubble = Math.max(0, (c.rubble ?? 0) - RUBBLE.shovel);
    worked(c, p, 1);
    c.lastAt = now;
    dirty();
    if (c.rubble > 0) return sendSelf(p);
    const sv = c.salvage ?? { planks: 0, bricks: 0 };
    if (sv.planks || sv.bricks) {
      stock.planks += sv.planks;
      stock.bricks += sv.bricks;
      stockChanged();
      c.pay += sv.planks + sv.bricks;
      say(
        p,
        `Salvaged for the yard: ${sv.planks} boards, ${sv.bricks} bricks (+§${sv.planks + sv.bricks}).`,
        `Aproveitado pro pátio: ${sv.planks} tábuas, ${sv.bricks} tijolos (+§${sv.planks + sv.bricks}).`,
      );
    }
    finish(c, p, now);
  });

  // ── the sledgehammer (phase 6, F5a) ──
  room.on("builder:smash", (client, m) => {
    const p = ready(client);
    // (plan 171 phase 13: a demolition's wooden piece may be taken down with the hammer's claw — slower, gentler)
    const claw = p?.held === "hammer" && typeof m?.piece === "string";
    if (!p || (p.held !== "sledge" && !claw) || riding(p)) return;
    const now = Date.now();
    const s = selfOf(p.uid);
    if (now - s.swingAt < SWING_GAP) return;
    s.swingAt = now;
    swung(p);
    const hit = (key: string): boolean => {
      const h = smashes.get(key);
      const n = h && now - h.at < SMASH_FORGET ? h.hits + 1 : 1;
      smashes.set(key, { hits: n, at: now });
      if (n < SMASH_HITS * (claw ? 2 : 1)) return false;
      smashes.delete(key);
      return true;
    };
    // a demolition contract's piece
    if (typeof m?.piece === "string") {
      const c = mineOf(p.uid);
      if (!c || c.kind !== "demolish") return;
      const q = c.pieces.find((x) => x.id === m.piece);
      if (!q || !pieceReady(c.pieces, q.id, true))
        return say(p, "Not that one yet: top down.", "Esse ainda não: de cima pra baixo.", "warn");
      if (distToPiece(p, q) > SMASH_REACH + (q.kind === "roof" ? 2.5 : 0)) return;
      if (claw && (q.bill.bricks > 0 || q.kind === "roof" || q.kind === "furnish"))
        return say(
          p,
          "The claw's for boards — the sledge for this.",
          "A unha é pra tábua — isso é com a marreta.",
          "warn",
        );
      if (!hit(`c:${c.id}:${q.id}`)) return;
      knockPiece(c, q.id, p, claw ? "claw" : "sledge");
      worked(c, p, 3);
      c.lastAt = now;
      if (onDuty(p)) void room.jobs?.done(p, "builder", 0, XP.smash);
      dirty();
      boardDirty = true;
      if (c.pieces.every((x) => x.done)) {
        if ((c.rubble ?? 0) > 0) {
          say(
            p,
            `It's down. Now clear the plot: ${c.rubble} of rubble to shovel off (E on the plot).`,
            `Está no chão. Agora limpe o lote: ${c.rubble} de entulho pra tirar (E no lote).`,
          );
          sendSelf(p);
        } else finish(c, p, now);
      } else sendSelf(p);
      return;
    }
    // on a lot I may change: a wall, a door or a window
    const mayOn = (level: number): HomeLotDef | null => {
      for (const lot of HOME_LOTS) {
        if (!lotFloors(room.structure, lot.key).some((f) => f.index === level)) continue;
        const role = lotRole(room.structure, lot.key, p.uid);
        return p.admin || role === "owner" || role === "mate" ? lot : null;
      }
      return null;
    };
    // (plan 154: planks back only for what was paid for — building's costs on)
    const paid = costsOn(p);
    if (typeof m?.wall === "string") {
      const w = room.structure.walls.find((q) => q.id === m.wall);
      if (!w || w.shell || !mayOn(w.floor)) return;
      const mid = { x: (w.a[0] + w.b[0]) / 2, y: (w.a[1] + w.b[1]) / 2 };
      const dx = w.b[0] - w.a[0];
      const dy = w.b[1] - w.a[1];
      const L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p.x - w.a[0]) * dx + (p.y - w.a[1]) * dy) / L2));
      if (Math.hypot(p.x - (w.a[0] + dx * t), p.y - (w.a[1] + dy * t)) > SMASH_REACH) return;
      // (a wall with things hung on it stays — as the build view's)
      const hung = objects().find((o) => !isOpening(o.kind) && onOf(o)?.wall === w.id);
      if (hung) {
        const label = entry(hung.kind).label.toLowerCase();
        return say(
          p,
          `That wall stays: a ${label} hangs on it.`,
          `Essa parede fica: tem algo pendurado nela (${label}).`,
          "warn",
        );
      }
      // (and as the build view's: a wall holding a storey up stays; nobody's way into a locked room of another's)
      const ops = withRooms({ op: "walls", remove: [w.id], add: [] }, w.floor);
      const holds = supportEditWhy(room.structure, w.floor, ops, (f) => columnsOf(objects(), f));
      if (holds) return say(p, `That wall stays: ${holds}.`, `Essa parede fica: ${holds}.`, "warn");
      const locked = room.lockBreak(p, viewOf(applyOps(room.structure, ops)), [], w.floor);
      if (locked) return say(p, `That wall stays: ${locked}.`, `Essa parede fica: ${locked}.`, "warn");
      if (!hit(`w:${w.id}`)) return;
      debris([wallDebris(w)]);
      removeWall(w);
      const back = paid ? Math.floor(wallBill(w).planks * SMASH_BACK) : 0;
      if (back > 0) room.survival?.drop("planks", back, mid.x, mid.y, p.level, 0, p.uid);
      room.rescue();
      room.rebuildGrid();
      return;
    }
    if (typeof m?.obj === "string") {
      const o = room.state.objects.get(m.obj);
      const d = o ? fromSchema(o) : null;
      if (!d || !isOpening(d.kind) || !mayOn(Number(d.props?.level))) return;
      if (Math.hypot(p.x - d.x, p.y - d.y) > SMASH_REACH + 1) return;
      if (!hit(`o:${d.id}`)) return;
      dropThing(d.id);
      debris([openingDebris(d.kind, d.x, d.y, p.z + 1.1, d.yaw ?? 0)]);
      const b = thingBill(d.kind);
      const back = paid && b ? Math.floor(b.planks * SMASH_BACK) : 0;
      if (back > 0) room.survival?.drop("planks", back, d.x, d.y, p.level, 0, p.uid);
      room.rebuildGrid();
    }
  });

  // ── the board's turn, the crew ──
  /** a posted job taken off: its held § back to the one who posted it, its builder told */
  function posterOf(c: Contract): number {
    return c.for && "uid" in c.for ? c.for.uid : 0;
  }
  const unpost = (c: Contract, why: readonly [string, string]) => {
    if (!contracts.delete(c.id)) return;
    const uid = posterOf(c);
    if (uid && (c.escrow ?? 0) > 0) void room.money?.change(uid, 0, c.escrow ?? 0, "builder:post:back", c.title[0]);
    const by = c.by ? playerOf(c.by) : null;
    if (by) {
      say(by, `The contract's off: ${why[0]}.`, `O contrato foi cancelado: ${why[1]}.`, "warn");
      sendSelf(by);
    }
    const poster = uid ? playerOf(uid) : null;
    if (poster)
      say(
        poster,
        `Your posted job's off (${why[0]}): §${c.escrow ?? 0} back in the bank.`,
        `Sua obra anunciada foi cancelada (${why[1]}): §${c.escrow ?? 0} de volta no banco.`,
      );
    boardDirty = true;
    dirty();
  };
  // (the one who posted it takes it off — while nobody's building it)
  room.on("builder:unpost", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const c = p ? contracts.get(String(m?.id ?? "")) : undefined;
    if (!p || !c || c.kind !== "post" || posterOf(c) !== p.uid) return;
    if (c.by)
      return say(
        p,
        "A builder's on it: it can't be taken off now.",
        "Um construtor está nela: não dá pra cancelar agora.",
        "warn",
      );
    unpost(c, ["taken off by you", "cancelada por você"]);
  });
  const boardTick = (now: number) => {
    for (const lot of HOME_LOTS)
      if (lot.town && ![...contracts.values()].some((c) => c.lot === lot.key)) townPost(lot, now);
    // (a posted job whose lot's no longer its poster's — released, given up: off the board, the held § back)
    for (const c of [...contracts.values()])
      if (c.kind === "post" && lotRole(room.structure, c.lot, posterOf(c)) !== "owner")
        unpost(c, ["the lot's not theirs now", "o lote não é mais do dono"]);
    for (const c of contracts.values()) {
      // (taken and left: back on the board)
      if (c.by && now - (c.lastAt ?? c.takenAt) > IDLE_MS) {
        const p = playerOf(c.by);
        c.by = 0;
        c.takenAt = 0;
        if (p) {
          say(
            p,
            "You left the contract too long: it's back on the board.",
            "Você deixou o contrato parado demais: ele voltou pro quadro.",
            "warn",
          );
          sendSelf(p);
        }
        boardDirty = true;
      }
      // (plan 154: a player's posted job nobody's taken after CREW_AFTER — the yard's crew, slowly; whoever's on duty
      // and not taking it doesn't hold it up)
      if (c.kind === "post" && !c.by) {
        const crew = now - c.at > crewAfter();
        if (crew !== !!c.crew) {
          c.crew = crew;
          boardDirty = true;
        }
      } else if (c.crew && c.by) {
        c.crew = false;
        boardDirty = true;
      }
    }
    crewWork(now);
  };
  /** a crew's piece now and then (the yard's own planks: the crew brings its own) */
  const crewWork = (now: number) => {
    for (const c of contracts.values()) {
      if (!c.crew || now - (c.lastAt ?? 0) < crewEvery()) continue;
      const q = c.pieces.find((x) => !x.done && pieceReady(c.pieces, x.id));
      if (!q) continue;
      buildPiece(c.work?.[q.id]);
      q.done = true;
      c.lastAt = now;
      dirty();
      boardDirty = true;
      if (c.pieces.every((x) => x.done)) {
        // (the crew's paid from the escrow: the town's)
        finish(c, null, now);
      }
      break;
    }
  };

  // ── the crew on the plot (plan 154 F4a): two of them, hammers going, at the next piece ──
  const crewIds = new Set<string>();
  const crewTick = (now: number) => {
    const want = new Set<string>();
    for (const c of contracts.values()) {
      if (!c.crew) continue;
      const lot = lotBy(c.lot);
      if (!lot) continue;
      const q = c.pieces.find((x) => !x.done && pieceReady(c.pieces, x.id));
      const tx = q?.x ?? (lot.x0 + lot.x1) / 2;
      const ty = q?.y ?? (lot.z0 + lot.z1) / 2;
      for (let i = 0; i < CREW_NAMES.length; i++) {
        const id = `builder:crew:${c.id}:${i}`;
        want.add(id);
        let n = room.state.npcs.get(id);
        if (!n) {
          n = new Npc();
          n.id = id;
          n.kind = "folk";
          n.name = CREW_NAMES[i];
          n.role = "The yard's crew\x1fA equipe do pátio";
          n.look = JSON.stringify({
            ...CREW_LOOKS[i],
            bottom: "jeans",
            shoes: "boots",
            hat: "hardhat",
            hatColor: "#f2c230",
          });
          n.mood = "";
          n.level = 0;
          n.a = ANIM.idle;
          n.held = "hammer";
          room.state.npcs.set(id, n);
          crewIds.add(id);
        }
        // (either side of the piece, facing it; a lap's lean on their hammering)
        const side = i ? 1 : -1;
        const ox = tx + side * 1.1;
        const oy = ty + 1.2;
        if (Math.hypot(n.x - ox, n.y - oy) > 0.3) {
          n.x = ox;
          n.y = oy;
          n.z = heightAt(ox, oy);
          n.yaw = faceByte(tx - ox, ty - oy);
        }
        if (n.act !== "hammer") {
          n.act = "hammer";
          n.actAt = now + i * 300;
        }
      }
    }
    for (const id of [...crewIds])
      if (!want.has(id)) {
        room.state.npcs.delete(id);
        crewIds.delete(id);
      }
  };

  // ── the new owner (plan 154 phase 7): walks in from the street, then home by their front door ──
  function homeId(lot: string) {
    return `builder:home:${lot}`;
  }
  const FOLK_LOOKS = [
    { gender: "feminine", skin: "#d9a37e", hair: "bob", hairColor: "#2a1a10", topColor: "#5a7a4a" },
    { gender: "masculine", skin: "#8d5a3a", hair: "short", hairColor: "#1a120c", topColor: "#7a5a9a" },
    { gender: "feminine", skin: "#f0c8a8", hair: "long", hairColor: "#c8a060", topColor: "#a04a4a" },
    { gender: "masculine", skin: "#c99a70", hair: "buzz", hairColor: "#5a3a22", topColor: "#3a6a7a" },
  ];
  function moveIn(c: Contract, lot: HomeLotDef, now: number) {
    const door = c.pieces.find((q) => q.kind === "opening" && /door/.test(q.thing ?? ""));
    const mx = (lot.x0 + lot.x1) / 2;
    const my = (lot.z0 + lot.z1) / 2;
    // (just inside the door: a step towards the plot's middle)
    const dx = door ? door.x + Math.sign(mx - door.x) * 0.2 : mx;
    const dy = door ? door.y + (my - door.y > 0 ? 1 : -1) * 1 : my;
    const name = c.for.name;
    const look = JSON.stringify(FOLK_LOOKS[Math.floor(hashOf(name) * FOLK_LOOKS.length)]);
    residents.set(lot.key, { name, look, x: dx, y: dy, at: now });
    const n = residentNpc(lot.key, residents.get(lot.key) as Resident);
    // (from the street: the plot's front edge, past the gate)
    n.x = door?.x ?? mx;
    n.y = lot.z1 + 2;
    n.z = heightAt(n.x, n.y);
    n.a = ANIM.walk;
    n.yaw = faceByte(dx - n.x, dy - n.y);
    n.say = wire(biOf({ en: "Home at last!", pt: "Enfim em casa!" }));
    n.sayAt = now;
    dirty();
  }
  function hashOf(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return ((h >>> 0) % 10_000) / 10_000;
  }
  function residentNpc(lot: string, r: Resident): Npc {
    const id = homeId(lot);
    let n = room.state.npcs.get(id);
    if (!n) {
      n = new Npc();
      n.id = id;
      n.kind = "folk";
      n.name = r.name;
      n.role = "Lives on Builders' Row\x1fMora na Rua dos Construtores";
      n.look = r.look;
      n.mood = "";
      n.level = 0;
      n.a = ANIM.idle;
      n.x = r.x;
      n.y = r.y;
      n.z = heightAt(r.x, r.y);
      room.state.npcs.set(id, n);
    }
    return n;
  }
  for (const [k, r] of residents) residentNpc(k, r);
  const residentsTick = (now: number) => {
    for (const [k, r] of residents) {
      if (!r.at) continue;
      const n = room.state.npcs.get(homeId(k));
      if (!n) continue;
      const t = Math.min(1, (now - r.at) / MOVE_IN_MS);
      const lot = lotBy(k);
      const sx = n.x;
      const sy = n.y;
      if (t >= 1 || !lot) {
        r.at = 0;
        n.x = r.x;
        n.y = r.y;
        n.z = heightAt(r.x, r.y);
        n.a = ANIM.idle;
        n.act = "wave";
        n.actAt = now;
        continue;
      }
      // (a straight walk from the street to their door)
      const fx = r.x;
      const fy = lot.z1 + 2;
      n.x = fx + (r.x - fx) * t;
      n.y = fy + (r.y - fy) * t;
      n.z = heightAt(n.x, n.y);
      if (Math.hypot(n.x - sx, n.y - sy) > 0.01) n.yaw = faceByte(n.x - sx, n.y - sy);
    }
  };

  return {
    tick(_dt, now) {
      fallsTick(now);
      sawTick(now);
      ordersTick(now);
      hammerTick(now);
      ruiTick(now);
      residentsTick(now);
      if (now - cutsAt >= CUTS_EVERY) {
        cutsAt = now;
        layCuts(now);
        for (const [k, h] of smashes) if (now - h.at > SMASH_FORGET) smashes.delete(k);
        for (const [k, ch] of chops) if (now - ch.at > CHOP_FORGET) chops.delete(k);
        // (a tool held that's no longer in the pack — dropped, moved to the stash —: put away)
        for (const q of players()) {
          if (!isTool(q.held)) continue;
          const inv = invOf(q);
          if (inv && count(inv, q.held) < 1) {
            q.held = "";
            q.heldAt = 0;
          }
        }
        // (an axe that's not swung in a while forgets its tree)
        for (const [uid, s] of selves)
          if (s.chop && now - s.chopAt > CHOP_FORGET) {
            s.chop = null;
            const p = playerOf(uid);
            if (p) sendSelf(p);
          }
        // (the Economy changed: everyone told)
        const cj = costsOf();
        if (cj !== costsSent) {
          costsSent = cj;
          room.broadcastMsg("builder:costs", JSON.parse(cj));
        }
      }
      if (now - boardAt >= BOARD_EVERY) {
        boardAt = now;
        boardTick(now);
      }
      if (boardDirty) {
        boardDirty = false;
        for (const sid of watching) {
          const p = room.state.players.get(sid);
          if (p) sendBoard(p);
          else watching.delete(sid);
        }
        const sj = JSON.stringify(sitesOf());
        if (sj !== sitesSent) {
          sitesSent = sj;
          room.broadcastMsg("builder:sites", JSON.parse(sj));
        }
        crewTick(now);
      }
      if (saveAt && now >= saveAt) save();
    },
    join(client) {
      room.send(client, "builder:cuts", laid ?? {});
      sendCosts(client);
      room.send(client, "builder:sites", sitesOf());
      if (saw && saw.until > Date.now()) room.send(client, "builder:sawrun", saw);
      if (Object.keys(aboardOf.log).length || Object.keys(aboardOf.timber).length)
        room.send(client, "builder:aboard", aboardMsg());
      const p = room.state.players.get(client.sessionId);
      if (p && mineOf(p.uid)) sendSelf(p, true);
    },
    leave(client, p) {
      watching.delete(client.sessionId);
      greeted.delete(p.uid);
      if (isTool(p.held)) p.held = "";
      // (what was in the saw: theirs at the saw)
      if (mill?.uid === p.uid) {
        const { run } = mill;
        mill = null;
        saw = null;
        if (run.planks > 0) toOutfeed(run.planks);
        if (run.logs > 0) room.transport?.lay("log", run.logs, SAW.x - 1.6, SAW.y - 1.2);
        room.broadcastMsg("builder:mill", millSeen());
      }
      selves.delete(p.uid);
    },
    dispose() {
      if (saveAt) save();
      room.builder = null;
      if (room.transport) room.transport.onAboard = null;
      room.state.npcs.delete(FOREMAN_ID);
      for (const id of crewIds) room.state.npcs.delete(id);
      for (const k of residents.keys()) room.state.npcs.delete(homeId(k));
    },
  };
});
