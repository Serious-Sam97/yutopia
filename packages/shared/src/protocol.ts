import type { Roof, StructOp, Structure } from "./structure/index.ts";
// Messages between client and world-server (Colyseus room "world": the one world).

import type { Social } from "./actions.ts";
import type { AvatarLayers } from "./avatar";
import type { BlueprintData } from "./blueprints.ts";
import type { BoardContract, BuilderSelf, Debris, SawRun, Site, Timber, Tool, TreeFall } from "./builder.ts";
import type { CarLook } from "./car/look.ts";
import type { CarWire } from "./car/net.ts";
import type { CarClaim } from "./car/shot.ts";
import type { CaseView, Grade, KitItem, L, QuestionId, Verdict, WrittenCase } from "./cases.ts";
import type { CrimeAimed, CrimeBoard, CrimeSelf } from "./crime.ts";
import type { LootItem } from "./dark/loot.ts";
import type { TreeCut } from "./grounds.ts";
import type { GroundsEdits } from "./grounds-edits.ts";
import type { Inventory } from "./inventory.ts";
import type { Economy, JobId, JobState, MoneyNote } from "./jobs.ts";
import type { JumpKind } from "./jump.ts";
import type { KartWire } from "./kart/net.ts";
import type { LawArrest, LawBoard, LawCall, LawPlate, LawSaw, LawSelf, LawSheet, LawStop } from "./law.ts";
import type { MediaItem } from "./media.ts";
import type { VerbKind } from "./move/verbs.ts";
import type { Command, Move, Needs, Species, Toy, Trick } from "./pets.ts";
import type { CallEnd, CallInfo, GpsFriend } from "./phone.ts";
import type { LoadDone, TransportHanded, TransportSeen, TransportView } from "./transport.ts";

export const ROOM_NAME = "world";
export const TICK_HZ = 20;
export const HEARING_HZ = 4;

export type Status = "online" | "away" | "dnd";
export const ANIM = { idle: 0, walk: 1, sit: 2 } as const;
export type Anim = (typeof ANIM)[keyof typeof ANIM];

export const EMOTES = ["wave", "heart", "laugh", "clap", "fire", "question", "coffee", "tape"] as const;
export type Emote = (typeof EMOTES)[number];
// what a pet wants, over its head (shared/mind.ts WANT_ICON; "no": a refusal)
export const WANTS = ["bone", "drop", "zzz", "ball", "look", "house", "paws", "no"] as const;
export type Want = (typeof WANTS)[number];

export interface JoinOptions {
  token: string;
}

// A player's performance over a window of play (docs/plan/39-the-telemetry.md). Frame times
// in ms; percentiles over the window's frames; stage averages per frame drawn.
/** The Kart Park's record (KartPark.record, JSON; the world's settings keep it): the best laps and
 *  the last races. */
export interface KartRecord {
  /** the Figure Eight's best lap (the first record: kept where it was) */
  best: { t: number; name: string } | null;
  /** the other layouts' best laps, by layout ("oval", "oval-r"…) */
  bests: Record<string, { t: number; name: string }>;
  /** the layout raced, kept till someone changes it */
  layout: { key: string; reverse: boolean };
  last: { at: number; mode: string; top: string[] }[];
  wins: Record<string, number>;
}
/** One kart at the flag (a race's: time, best, lap; a battle's: score). */
export interface KartResultRow {
  name: string;
  colour: number;
  vortex: boolean;
  score?: number;
  time?: number;
  best?: number;
  lap?: number;
}
/** The last race's results (KartPark.results, JSON). */
export interface KartResults {
  mode: string;
  laps: number;
  rows: KartResultRow[];
}

export interface PerfReport {
  session: string; // one page load
  client: { version: string; commit: string }; // the build it runs (docs/plan/40-the-version.md)
  secs: number; // the window's length
  hidden: number; // share of it the tab was hidden (0…1)
  frames: {
    fps: number;
    med: number;
    p95: number;
    worst: number;
    gapP95: number;
    gapWorst: number;
    over33: number;
    over50: number;
  };
  long: { n: number; worst: number }; // long tasks (>50 ms)
  stages: Record<string, number>; // stage → average ms a frame
  draws: number | null; // 3D draw calls in a sampled frame (null before the 3D view's up)
  culled: number | null; // things left out of that frame (3D)
  where: {
    level: number;
    area: string;
    x: number;
    y: number;
    view: string;
    quality: string;
    qualityPref: string;
    maxFps: number;
    hour: number;
    near: number;
    inCar: boolean;
  };
  machine: {
    browser: string;
    os: string;
    gpu: string;
    screen: [number, number];
    canvas: [number, number];
    dpr: number;
    cores: number;
    memory: number | null;
    // the 3D view's pixel ratio now, what it started with (and the screen's then), how
    // often it was put right since (null before the 3D view's up) — docs/plan/38-the-lag.md, round 3
    ratio: number | null;
    ratioAtStart: number | null;
    dprAtStart: number | null;
    ratioFixes: number | null;
  };
  net: { pingMed: number | null; pingP95: number | null; reconnects: number };
  // (docs/plan/90-the-friends-machines.md phase 1) the worst frame's own stages; the share of frames that came late
  // with the main thread done (waiting on the GPU, past the frame cap); the people drawn; a sampled frame's draws by
  // where they come from
  detail?: {
    worstStages: Record<string, number>;
    waited: number;
    people: number | null;
    drawsBy: Record<string, number> | null;
  };
}

// client → server
export interface ClientMessages {
  // `l`: the floor (changes only on the stairs; elevators are the server's)
  // `mv` the gait (shared/move packMv), `yaw` the facing and `pitch` the look (a byte each),
  // `mt` the sender's own clock (ms) — docs/plan/29-the-move.md M7
  pos: {
    x: number;
    y: number;
    z?: number;
    l?: number;
    a: number;
    seq: number;
    mv?: number;
    yaw?: number;
    pitch?: number;
    mt?: number;
    /** on a board (plan 103: shared skate skateCode — its mode, trick, fakie, stance, board), 0 on foot */
    sk?: number;
  };
  emote: { e: Emote };
  // a jump (shared/jump.ts): a hop, or a flip on the run
  // or a verb (shared/move verbs.ts: vault, mantle, roll, slide), with the top it goes over (h)
  /** `air`: in the air already — a second jump, an air dash (docs/plan/56-the-controls.md B) */
  jump: { k: JumpKind | VerbKind; h?: number; air?: boolean };
  /** a Flowmotion move begun or ended (move/flow.ts flowCode; 0 none) */
  flow: { f: number };
  /** the way from (fx, fy) to (x, y) on my floor, asked (walk-to: the server's navmesh — docs/plan/72
   *  phase 7); `n` mine to match the answer */
  way: { n: number; x: number; y: number; fx: number; fy: number };
  // take something to carry from a thing that hands it out (a mug from the coffee machine)
  "item:take": { id: string };
  "item:drop": Record<string, never>;
  // what I'm busy with (using the arcade, playing the piano…), "" when done: others see it
  use: { what: string };
  // a note on the piano I'm at (n: semitones from middle C)
  "piano:note": { id: string; n: number };
  // the slot-car track (slotcar.ts): take a lane (0..3) / give it back, start
  // a race (racers; laps and difficulty), my car as I drive it (racers, while
  // racing), and the track laid on the table (anyone by it, between races)
  "slot:join": { id: string; lane: number };
  "slot:leave": { id: string };
  "slot:start": { id: string; laps: number; diff?: string };
  "slot:car": { id: string; s: number; v: number; off: number; ov: number };
  "slot:track": { id: string; track: string };
  // the pool table (pool.ts / pool-game.ts): take a seat (0 / 1) or give it
  // back, put Vortex in the other seat (his level; null takes him out), start
  // (both seats filled; the shot clock and the guideline), the cue as I aim, the
  // cue ball placed (ball in hand), the shot (the pocket called for the 8), give up
  "pool:sit": { id: string; seat: number };
  "pool:leave": { id: string };
  "pool:vortex": { id: string; level: string | null };
  "pool:start": { id: string; clock?: number; guide?: string };
  "pool:aim": { id: string; a: number; p: number; sx: number; sy: number; cx?: number; cy?: number; drag?: boolean };
  "pool:place": { id: string; x: number; y: number };
  "pool:shot": { id: string; angle: number; power: number; spinX: number; spinY: number; called: number };
  "pool:concede": { id: string };
  // pool balls out of a game (shared/pool-throw.ts): a ball or the cue off a table not being
  // played; a ball off the floor; thrown (yaw, pitch: its way out); the cue fired from its tip;
  // the ball in the hand put back on its table, the cue put back (arms:draw -1 too)
  "pball:take": { id: string; what: "ball" | "cue" };
  "pball:pick": { key: string };
  "pball:throw": { yaw: number; pitch: number };
  "pball:fire": { ox: number; oy: number; oz: number; yaw: number; pitch: number };
  "pball:back": Record<string, never>;
  // the ping-pong table (pong.ts): seats (0: the −x end, 1: the +x end), Vortex
  // at the other end, start (points to win, best of), my racket as it moves
  // (t: server ms), the toss (serving), a hit I made (on flight `seq`, at `t`,
  // the ball as it left my racket), give up
  "pong:sit": { id: string; seat: number };
  "pong:leave": { id: string };
  "pong:vortex": { id: string; level: string | null };
  "pong:start": { id: string; to?: number; bestOf?: number };
  "pong:racket": { id: string; r: number[] };
  "pong:toss": { id: string; t: number; y: number };
  "pong:hit": { id: string; seq: number; t: number; b: number[] };
  "pong:concede": { id: string };
  // the game room (games.ts): plug a console into a TV (null unplugs), put a
  // cartridge in (null ejects), power, take a pad (port 0 = put it down), a
  // pad's buttons (a bitmask of PAD_BUTTONS, for whoever streams it), the
  // stream going out or not, a TV's input, carry on a paused game, the TV's token
  "game:plug": { id: string; tv: string | null };
  "game:cart": { id: string; game: string | null };
  "game:power": { id: string; on: boolean; resume?: boolean }; // resume: from the last save state
  "game:port": { id: string; port: number };
  "game:pad": { id: string; bits: number; sticks?: number[] }; // sticks: [lx, ly, rx, ry] −127…127
  "game:analog": { id: string; on: boolean }; // my pad's analog mode (its LED, for everyone)
  "game:live": { id: string; live: boolean };
  "game:input": { tv: string; console: string };
  "game:continue": { id: string };
  "game:tv": { id: string };
  // with someone near (shared/actions.ts): a wave, a high five, handing over a drink…
  social: { to: string; act: Social };
  // heads down at my own desk: headphones on, the room's chatter turned down
  focus: { on: boolean };
  // after saving it in Yondra: everyone sees the new look now — (plan 140) `from` "wheel": changed from the second
  // wheel, on foot only (refused in a car, on a board, swimming, down, in a Strike match)
  avatar: { avatar: AvatarLayers; from?: "wheel" };
  status: { status: Status };
  media: { mic: boolean; cam: boolean; screen: boolean; tracks?: string[] };
  speaking: { on: boolean };
  knock: { area: string };
  admit: { userId: number; area: string };
  follow: { userId: number | null };
  // { x, y, level }: a spot on that floor (build mode's "Go there"; level: the floor shown)
  // ("bay": my own bay of the lot, docs/plan/43-the-spot.md)
  teleport: { to: "desk" | "spawn" | "bay" | { userId: number } | { x: number; y: number; level?: number } };
  // where I arrive (a tile I can walk to); null: the world's arrival point
  "spawn:mine": { at: { x: number; y: number } | null };
  // (plan 144) the cash machine: `n` out of the bank into my hand (a minus: cash put in); my money sent again
  "money:atm": { n: number };
  "money:get": Record<string, never>;
  // (plan 144) a job: hired at its place (on duty at once), on or off duty, quit; my jobs sent again
  "jobs:hire": { job: JobId };
  "jobs:duty": { job: JobId; on: boolean };
  "jobs:quit": { job: JobId };
  "jobs:get": Record<string, never>;
  // (plan 145) Transport: the board, a load taken or given back; picked up, put in a vehicle (or the back-in at a dock),
  // taken out, handed over at its stop, set down; my driver's client's spilled boxes and knocks; a player's order
  "transport:board": Record<string, never>;
  "transport:take": { id: string };
  "transport:quit": Record<string, never>;
  "transport:pick": { trolley?: boolean };
  "transport:load": { car: string };
  "transport:unload": { car: string; trolley?: boolean };
  "transport:drop": Record<string, never>;
  /** (plan 168 phase 4) `drop`: let go, not set down — a knock */
  "transport:put": { drop?: boolean };
  /** (plan 168 phase 4) the trolley I push took a kerb wrong: its stack on the ground */
  "transport:tip": Record<string, never>;
  /** (plan 168 phase 16) the Fleet boss's first call on the fleet: its idle vehicles left about called home */
  "transport:fleet": Record<string, never>;
  /** (plan 168 phase 12) the bus I drive: a door opened or shut (`open` unsaid: the other way), knelt or raised */
  "transport:bus": { door?: "front" | "back"; open?: boolean; kneel?: boolean };
  /** (plan 168 phase 11) the cab's radio switched on with a fare aboard: they've a word about it */
  "transport:radio": Record<string, never>;
  /** (plan 168 phase 5) its back opened or shut (at its back), its load strapped down (beside it) */
  "transport:back": { car: string; act: "open" | "shut" | "strap" };
  "transport:spill": { car: string; n: number; x: number; y: number };
  /** (plan 168 phase 6) `tip`: one of them tipped over (a churn: spilled) */
  "transport:knock": { car: string; j: number; tip?: boolean };
  "transport:order": { kind: "food" | "parcels" | "taxi"; to?: string };
  // (plan 146) the law: a crime I saw reported (R); hands up (H) and down; an officer's cuffs (held), the lead, the back
  // seat, booking at the desk, the cuffs off; the taser's pull (its aim, as arms:fire's) and its fresh cartridge; the
  // board asked for
  "law:report": { id: string };
  "law:hands": { up: boolean };
  "law:cuff": { sid: string };
  "law:uncuff": { sid: string };
  "law:lead": { sid: string };
  "law:seat": { sid: string; car: string };
  "law:book": { sid: string; charges?: string[] };
  "law:sheet": { sid: string };
  "law:rack": Record<string, never>;
  "law:lay": { kind: string; up?: boolean };
  "law:backup": Record<string, never>;
  "law:status": { code: string };
  "law:pa": { line: number };
  "law:spot": { on: boolean };
  "law:send": { id: string };
  "law:units": { order: "block" | "down" };
  "law:tase": { ox: number; oy: number; oz: number; yaw: number; pitch: number };
  "law:reload": Record<string, never>;
  "law:kit": Record<string, never>;
  "law:board": Record<string, never>;
  "law:take": { id: string };
  "law:order": Record<string, never>;
  "law:strip": Record<string, never>;
  "law:stop": { vid: string; do: "licence" | "warn" | "ticket" | "out" };
  "law:struggle": Record<string, never>;
  "law:grip": { sid: string };
  "law:search": { sid: string };
  // (plan 152) an officer's: a stopped driver with hands on the wheel dragged out (E held at the door); a suspect with
  // their hands up ordered to their knees
  "law:drag": { sid: string };
  "law:kneel": { sid: string };
  // (plan 147) the criminal's: take the cash of someone held up (a player's sid, or an NPC's id — a clerk's bag starts
  // by the gun on them, no message); the burner's list asked for, an order taken or given up; a car's lock picked,
  // hotwired; what's hot cleaned at the fence
  "crime:take": { sid?: string; npc?: string };
  "crime:board": Record<string, never>;
  "crime:order": { id: string };
  "crime:drop": Record<string, never>;
  // (plan 170 phase 7) the lock under the pick: where it is, how far lifted, the tension held; the window's butt; the
  // slim jim
  "crime:lock": { pin: number; lift: number; tension: number };
  "crime:window": { id: string };
  "crime:slim": { id: string };
  // (plan 170 phase 8) under the dash: two wires touched together; the starter's wire tapped; the snips at an alarm
  "crime:wiretry": { id: string; a: number; b: number };
  "crime:wiretap": { id: string };
  "crime:snip": { id: string };
  // (plan 170 phase 9) my order's car looked at (it's marked from now); a hot car's tracker pulled from under the seat
  "crime:seen": { id: string };
  "crime:track": Record<string, never>;
  // (plan 170 phase 10) cold plates fitted on my order's car (rank 5)
  "crime:plates": { id: string };
  // (plan 170 phase 12) the mask on (which), or off (no kind)
  "crime:mask": { kind?: string };
  // (plan 170 phase 14) Nico asked something, at his table
  "crime:nico": { topic: string };
  "crime:fence": Record<string, never>;
  // (plan 153) the lockpick out at a car's door (knelt there; the break-in's from now), out of picks (its alarm) or given
  // up; the burner out or put away (a black candybar in the hand)
  "crime:picking": { id: string };
  "crime:pickfail": { id: string; gaveUp?: boolean };
  "crime:burner": { on: boolean };
  // (plan 170 phase 2) a shouted line at gunpoint (shared crime.ts SHOUTS' index)
  "crime:shout": { line: number };
  // (plan 170 phase 4) someone down searched (a townsperson's id): 3 s kneeling by them
  "crime:search": { npc: string };
  // (plan 170 phase 5) the safe under the counter of the till I'm robbing (rank 4): the drill, 25 s
  "crime:safe": Record<string, never>;
  // (plan 148) the builder's: a tool from the pack into the hands (null: put away); an axe's swing at a tree (its cell);
  // the log in my hands sawn, or the logs aboard a vehicle stopped by the saw; the tools at the yard's rack; bricks or
  // glass at Hardware; the board asked for, a contract taken or given up; a piece hammered (my build's), a sledge's
  // swing (a demolition's piece, or a wall / an opening on a lot I may edit); an owner's blueprint posted as a job
  "builder:hold": { tool: Tool | null };
  /** (plan 171 phase 1: where on the trunk — m above its foot — and how long the swing was drawn, ms) */
  "builder:chop": { cell: string; h?: number; draw?: number };
  /** (plan 171 phase 2) "Timber!": the tree under my axe is about to go — its line shown, those near told, the town's
   *  people clear of it */
  "builder:shout": Record<string, never>;
  /** (plan 171 phase 12) my site's planks ordered from the yard's stock: its truck brings them */
  "builder:order": Record<string, never>;
  /** (plan 171 phase 17) a sapling from the yard set in a stump: it grows sooner */
  "builder:plant": { cell: string };
  /** (plan 171 phase 13) a shovel of my demolition's rubble off the plot */
  "builder:clear": Record<string, never>;
  /** (plan 171 phase 3) a swing at a lying trunk: its limbs, then its logs */
  "builder:buck": { cell: string };
  /** (plan 171 phase 4) a log on the ground shoved with the tool in hand: it rolls */
  "builder:roll": { id: string };
  "builder:saw": Record<string, never>;
  /** (plan 171 phase 5) the saw's feed lever: held, let go */
  "builder:feed": { on: boolean };
  "builder:millload": { car: string };
  "builder:tools": Record<string, never>;
  "builder:buy": { what: "bricks" | "glass" };
  "builder:board": Record<string, never>;
  "builder:take": { id: string };
  "builder:drop": Record<string, never>;
  "builder:hammer": { piece: string };
  "builder:smash": { piece?: string; wall?: string; level?: number; obj?: string };
  "builder:post": { lot: string; data: BlueprintData; pay: number };
  /** (the one who posted it, while nobody's building it: off the board, its § back) */
  "builder:unpost": { id: string };
  // (plan 154 F1a) planks to a site's pile (from the pack, a bundle in the hands, or a car's bed: `car`); a bundle of
  // planks tied at the yard's stack; spare planks sold to the yard
  "builder:deliver": { car?: string };
  "builder:bundle": Record<string, never>;
  "builder:sell": Record<string, never>;
  // (plan 149) the detective's: an offer taken or not; the kit at the agency's reception; a kit tool in the hand, the
  // torch's UV; a clue looked at (with what's in the hand); clues photographed; a question asked of someone, their
  // answer judged (a lie with its clue); the board's pins, links, answers; my case on the War Room's wall; the rhyme
  // said; the case given up; (admins) God mode's written cases — kept, deleted, listed
  "case:offer": { accept: boolean };
  /** (plan 172 phase 12) one of the three things asked of the client before it's taken (they say it) */
  "case:offer:ask": { n: number };
  "case:kit": Record<string, never>;
  "case:hold": { tool: KitItem | null };
  "case:uv": { on: boolean };
  /** (`ms`, plan 172 phase 1: how long the powder was shaken on — the print kit's lift) */
  "case:look": { clue: string; ms?: number };
  "case:photo": { clues: string[] };
  "case:ask": { id: string };
  /** (plan 172 phase 4) someone of the town asked about last night (beside them) */
  "case:canvass": { npc: string };
  "case:judge": { id: string; v: Verdict; proof?: string; claim?: number };
  "case:pin": { id: string; on: boolean };
  /** (plan 172 phase 5) two pinned cards joined into a conclusion, read `r` (READINGS); the creature photographed */
  "case:conclude": { a: string; b: string; r: number };
  "case:shot": Record<string, never>;
  "case:link": { q: QuestionId; id: string; on: boolean };
  /** (plan 172 phase 5) the board reopened: the theory off it, at a cost */
  "case:reopen": Record<string, never>;
  /** (plan 172 phase 7) at the agency's cage, on a closed theory: the revolver, its rounds, the theory's kit */
  "case:arm": Record<string, never>;
  /** (plan 172 phase 2) a creature's file read at the agency's shelf (in the HQ): its row of the matrix */
  "case:shelf": { kind: string };
  "case:answer": { q: QuestionId; option: string };
  "case:wall": { on: boolean };
  "case:rhyme": Record<string, never>;
  /** (plan 172 phase 9, the rest) a press against what holds me under */
  "case:mash": Record<string, never>;
  "case:drop": Record<string, never>;
  "case:mine": Record<string, never>;
  "case:write": { case: WrittenCase };
  "case:unwrite": { id: string };
  /** (plan 172 phase 14) a written case run for its admin alone: nothing paid, nothing recorded */
  "case:testplay": { id: string };
  "case:written": Record<string, never>;
  // (plan 155) the taken freed at the lair (beside them); the closed case read (its write-up put away); a clue being
  // dusted (others near see the brush — its id)
  "case:free": Record<string, never>;
  "case:read": Record<string, never>;
  "case:dust": { clue: string };
  "obj:put": {
    id?: string;
    kind: string;
    x: number;
    y: number;
    yaw: number;
    refId?: number | null;
    props?: Record<string, unknown>;
  };
  "obj:remove": { id: string };
  // several at once, all or nothing: moves of existing ids, or new copies (no id)
  "obj:batch": {
    items: { id?: string; kind: string; x: number; y: number; yaw: number; props?: Record<string, unknown> }[];
  };
  "obj:removeMany": { ids: string[] };
  // what I have in my hand right now (others can't grab it); [] puts it all down
  "obj:hold": { ids: string[] };
  // a generated dressing piece becomes a real object (id takenId(piece)) / goes away
  "dress:take": { id: string };
  "dress:hide": { id: string };
  "build:template": { template: string };
  // (plan 67) the room I'm standing in furnished by a plan (shared office.ts); an admin's whole floor
  "build:furnish": { plan: string };
  "build:refurnish": Record<string, never>;
  // (plan 68) an admin's Christmas: every room dressed, or all of it put away
  "build:christmas": { on: boolean };
  // a present opened (by who it's for); what I'm holding wrapped at a wrapping table, for someone
  // (their user id; 0: anyone)
  "present:open": { id: string };
  "present:wrap": { id: string; to: number };
  // (plan 68 phases 21–25) the small games: a chess move, a side taken, a new game; a dart thrown
  // (where it lands, m on the board); the claw dropped (where, 0..1 in its pit); a table game joined,
  // played (my mallet or my rods: x, y in the table's frame, a kick), left
  "chess:move": { id: string; from: number; to: number; promo?: string };
  "chess:sit": { id: string; side: "w" | "b" | null };
  "chess:new": { id: string };
  // (plan 70) giving up; a draw offered (true) or taken back (false), agreed when both offer; Vortex to
  // play the other side at a level (null: he goes)
  "chess:resign": { id: string };
  "chess:draw": { id: string; offer: boolean };
  "chess:vortex": { id: string; level: string | null };
  // (plan 70 phase 9) standing in for the man on a square of a life-size board (null: stepping out)
  "chess:standin": { id: string; sq: number | null };
  "darts:throw": { id: string; x: number; y: number };
  "claw:drop": { id: string; x: number; z: number };
  "tg:join": { id: string };
  "tg:input": { id: string; x: number; y: number; kick?: boolean };
  "tg:leave": { id: string };
  "build:undo": Record<string, never>; // your own last build step (history.ts)
  "build:redo": Record<string, never>;
  "mod:mute": { userId: number; muted: boolean };
  // the weather (shared weather.ts): a storm called up (1) or sent off (0), or
  // back to the schedule (null); `now`: at once, not over a minute
  "mod:storm": { storm: number | null; now?: boolean };
  // the morning fog (docs/plan/64-the-fog.md): one called up ("mist", "fog", "thick") or sent off
  // ("clear") for a while, or back to the schedule (null); `now`: at once, not over a minute
  "mod:fog": { fog: "clear" | "mist" | "fog" | "thick" | null; now?: boolean };
  // the weather (docs/plan/65-the-weather.md, W10): a sky called for an hour (WEATHER_CALLS), or the
  // schedule's again (null); `now`: at once, not eased
  "mod:weather": { to: "clear" | "cloudy" | "rain" | "snow" | "storm" | null; now?: boolean };
  // what lies on the ground: snowed in or melted over two minutes, or back to the weather's (null);
  // `now`: at once
  "mod:ground": { to: "snow" | "melt" | null; now?: boolean };
  // the world's hour (shared clock.ts): set one (0–24; it runs on from there), or null: São Paulo's again
  "mod:hour": { h: number | null };
  // the steps' volume for everyone (docs/plan/63-the-steps.md): 0 none … 1 as they are … 2 twice; null: 1 again
  "mod:steps": { v: number | null };
  // the weather's sound for everyone (docs/plan/65-the-weather.md): 0 none … 1 as it is … 2 twice; null: 1 again
  "mod:weatherVol": { v: number | null };
  // build mode's and God mode's music for everyone (docs/plan/124-the-build-view.md): 0 none … 1 as it is … 2 twice;
  // null: 1 again
  "mod:buildMusic": { v: number | null };
  // thin ice broken through under me (docs/plan/66-the-water.md S4): where, the Grounds' coords
  "ice:break": { x: number; z: number };
  // removed for `minutes` (shared admin.ts REMOVE_MINUTES; none: 10), or let back in early
  "mod:kick": { userId: number; minutes?: number };
  "mod:unremove": { userId: number };
  "mod:lock": { area: string; locked: boolean };
  // ── an admin's own (docs/plan/48-the-admin.md): every one refused to anyone else ──
  // a power on myself (shared admin.ts POWERS) switched on or off
  "mod:power": { power: string; on: boolean };
  // health, breath and battery full, up if down: mine (no userId) or someone's
  "mod:heal": { userId?: number };
  // someone brought beside me, sent to the arrival point, out of their car, held still
  "mod:bring": { userId: number };
  "mod:home": { userId: number };
  "mod:unseat": { userId: number };
  "mod:freeze": { userId: number; minutes: number }; // 0: free again
  // a line to everyone in (a toast)
  "mod:notice": { text: string; tone?: "info" | "warn" };
  // god mode (docs/plan/53-the-god-mode.md), admins only: my draft (the API's) published, the
  // Grounds rolled back to an older revision
  /** god mode: in (the body held, marked "building"), out; walking the draft (on foot again) */
  "god:enter": Record<string, never>;
  "god:leave": Record<string, never>;
  "god:walk": { on: boolean };
  /** an admin's draft published, by its id (docs/plan/55-the-drafts.md) */
  "god:publish": { draftId: number; note?: string };
  /** (plan 102) a home vehicle left away, put back at its home now (admins only) */
  "god:car-home": { id: string };
  "god:rollback": { rev: number };
  /** (plan 127) God mode's Animals tool: the land's own animal places and today's dark nests round (x, z), asked */
  "god:wild": { x: number; z: number };
  /** (plan 128, F10a) the animals' minds shown round me (admins: the dev overlay), or not */
  "animal:debug": { on: boolean };
  // something in a hand (shared held.ts) or the pockets (shared inventory.ts): mine or someone's;
  // `drop`: on the ground where I stand, for anyone
  "mod:give": { item: string; n?: number; userId?: number; drop?: boolean };
  // (plan 144) pay someone, or take a bad payout back (a minus), into their cash or bank
  "mod:pay": { userId: number; amount: number; to: "cash" | "bank"; note?: string };
  // a vehicle in front of me (shared car CarKind); `clear`: everything I spawned this stay, gone
  "mod:spawn-car": { model: string; colour: number; plate?: string };
  "mod:clear": Record<string, never>;
  // any door's lock, from anywhere (an owned room's too)
  "mod:door": { id: string; locked: boolean };
  // the building's edits (builders; docs/plan/72 phase 11 — the structure's, the tile tools gone);
  // `level`: which floor of the building (levels.ts; none: the home floor)
  // walls drawn free (docs/plan/72 phase 11): ends in world metres, put in and taken away by id; `n`
  // answered with the new ones' ids (struct:walls:ok)
  /** roofs over closed sets of walls (plan 72 phase 11.7): put on, taken off by id */
  "struct:roofs": {
    level?: number;
    add?: {
      outline: [number, number][];
      kind: Roof["kind"];
      pitch?: number;
      ridge?: 0 | 1;
      /** (plan 130) overhang, covering, eaves' height, a chimney's top */
      over?: number;
      mat?: string;
      z?: number;
      top?: number;
    }[];
    remove?: string[];
    /** (plan 130 phase 7) a roof changed where it is */
    set?: { id: string } & Partial<Pick<Roof, "kind" | "pitch" | "over" | "mat" | "z" | "ridge">>;
    /** (plan 130 phase 7) Auto Roof: the floor's roofs (not dormers, chimneys) made again over its rooms */
    auto?: { kind: Roof["kind"]; pitch?: number; over?: number; mat?: string };
  };
  /** floors drawn free (plan 72 phase 11.7): polygons of a material at the floor's height or a
   *  mezzanine's over it; slabs taken away by id */
  "struct:slabs": {
    level?: number;
    add?: { outline: [number, number][]; holes?: [number, number][][]; top: string; over?: number }[];
    remove?: string[];
    n?: number;
  };
  /** wall faces painted (plan 72 phase 11 — the tile tools' Paint retired): stretches of faces (m
   *  along each wall from its `a`; `side` +1 its front), or every face round a room */
  "struct:paint": {
    level?: number;
    stretches?: { id: string; side: 1 | -1; from: number; to: number; mat: string }[];
    room?: string;
    mat?: string;
  };
  "struct:walls": {
    level?: number;
    add?: {
      a: [number, number];
      b: [number, number];
      front: string;
      height?: number;
      bow?: number;
      thick?: number;
      over?: number;
      /** (plan 130) a fence's, a rail's, a spandrel's, a gate's style (structure/edit.ts WALL_STYLES) */
      style?: string;
    }[];
    /** walls that are there: a new height, a new thickness (phase 11.4); (plan 130) their trims */
    set?: { id: string; height?: number; thick?: number; front?: string; back?: string; trim?: string[] }[];
    remove?: string[];
    n?: number;
  };
  "map:new": { width: number; height: number };
  "map:spawn": { x: number; y: number };
  "struct:get": Record<string, never>;
  // floors: a blank one on top of the building (its footprint and core), the top one gone
  // (plan 130 phase 2) walls moved — a wall pushed `d` m square to itself, or an end dragged — and rooms moved,
  // turned, copied or knocked down whole
  "struct:wallmove": {
    level: number;
    push?: { id: string; d: number };
    end?: { id: string; end: "a" | "b"; to: [number, number] };
  };
  "struct:room": { key: string; d?: [number, number]; turn?: number; copy?: boolean; remove?: boolean };
  // (plan 130 phase 4) floors painted tile by tile: tiles (their parts, a mask of 8), a room's (Shift), the storey's
  // (Ctrl Shift); `mat` null takes the paint off
  // (plan 130 phase 5) a foundation's pad laid (a box), its height changed, one taken away; a basement dug
  "struct:found": {
    level: number;
    a?: [number, number];
    b?: [number, number];
    style?: string;
    height?: number;
    remove?: [number, number];
  };
  "struct:dig": { level: number; a: [number, number]; b: [number, number] };
  /** (plan 130 phase 11) a pool dug in a lot's yard (a box, half metres), or one filled in */
  "struct:pool": {
    level: number;
    add?: {
      a: [number, number];
      b: [number, number];
      depth: number;
      tile: string;
      coping: string;
      ladder: number;
      lights: boolean;
    };
    remove?: string;
  };
  // (plan 130 phase 6) stairs built with the stair tool: one put down (up to the storey over it: its hole there,
  // railed), one taken away
  "struct:flight": {
    level: number;
    add?: {
      x: number;
      y: number;
      dir: number;
      shape: string;
      turn: 1 | -1;
      width: number;
      rise?: number;
      style: string;
      rail: string;
      closed?: boolean;
    };
    remove?: string;
  };
  // (plan 130 phase 4) a hole cut in a floor (its slabs there), at the working height
  "struct:hole": { level: number; ring: [number, number][]; over?: number };
  "struct:tiles": {
    level: number;
    cells?: { x: number; y: number; mask: number }[];
    room?: string;
    storey?: boolean;
    mat: string | null;
  };
  // (plan 130) home lots: claimed, given back, roommates, storeys up and down; an admin's assign and free
  "lot:claim": { key: string };
  "lot:release": { key?: string };
  "lot:mate": { key?: string; uid: number; add: boolean };
  "lot:storey": { key?: string; dir: "up" | "down"; rise?: "short" | "normal" | "tall" };
  "lot:storey:remove": { key?: string; level: number };
  /** (plan 130 phase 12) a saved blueprint (shared blueprints.ts) built on my empty lot */
  "lot:blueprint": { key?: string; data: unknown };
  "lot:assign": { key: string; uid: number };
  "lot:free": { key: string };
  "lot:go": Record<string, never>;
  "level:add": Record<string, never>;
  "level:remove": { level: number };
  // elevators (features/lifts.ts): call the car to my floor (the stop's id),
  // send it to a floor from inside it
  "lift:call": { id: string };
  "lift:go": { id: string; level: number };
  "lift:close": { id: string }; // in the car: shut its doors now
  "map:room:update": {
    key: string;
    level?: number;
    name?: string;
    kind?: string;
    ownerId?: number | null;
    ownerName?: string | null;
    dressing?: string | null; // tidy | lived | busy | null (bare)
  };
  "map:room:remove": { key: string; level?: number };
  "desk:assign": { id: string; ownerId: number | null; ownerName: string | null };
  // doors: anyone opens/closes; the room's owner (or a builder) locks
  "door:set": { id: string; state: "open" | "closed" | "locked" };
  "lamp:set": { id: string; on: boolean }; // anyone standing near it (floor lamps, desk lamps)
  "lights:room": { id: string; on: boolean }; // a light switch: every lamp in its room
  "radio:set": { id: string; playing: boolean; station?: number }; // a radio / record player, each its own
  "radio:volume": { id: string; volume: number }; // its knob, 0..1
  "media:volume": { id: string; volume: number }; // a TV's knob, 0..1
  // a computer (shared/computer.ts): sit down at it, what its OS shows now, stand up
  "computer:use": { id: string };
  // (plan 138) at a wardrobe: taken while the look's being changed (one at a time), let go after
  // (`open` "outfits": only one of the saved outfits put on — its small picker, not the screen)
  "wardrobe:use": { id: string; open?: "look" | "outfits" };
  "wardrobe:leave": { id: string };
  "computer:phase": { id: string; phase: string; era?: string; app?: string; user?: string };
  "computer:leave": { id: string };
  // media on a TV or a radio (its object id), shared/media.ts:
  // play now / next / at the end of the queue (several: a playlist), the
  // controls, and a length a player found out (YouTube items arrive without one)
  // `list`: the YouTube playlist they came from (remembered for the world's quick list)
  "media:play": { id: string; items: MediaItem[]; mode: "now" | "next" | "end"; list?: string };
  "playlist:forget": { list: string }; // off the world's quick list
  "playlist:edit": { list: string; title?: string; pinned?: boolean; star?: boolean }; // rename, pin, my star
  "media:ctl": {
    id: string;
    op: "pause" | "resume" | "seek" | "skip" | "stop" | "loop" | "lock" | "remove" | "move" | "clear";
    pos?: number; // seek (s)
    on?: boolean; // loop / lock
    index?: number; // remove / move (in the queue)
    to?: number; // move
  };
  "media:dur": { id: string; ref: string; dur: number };
  "standup:start": Record<string, never>;
  "standup:next": Record<string, never>;
  "standup:stop": Record<string, never>;
  "wb:get": { objectId: string };
  "wb:op": { objectId: string; op: WbOp };
  "arcade:score": { score: number };
  "vortex:poke": Record<string, never>;
  // (plan 121) X "Talk" to a placed NPC (`place:<key>`): an answer said aloud, if they answer
  "npc:talk": { id: string };
  // (plan 123) what a placed NPC is to me now (the menu's acts, the panel: NpcAbout back); something done with them
  // (npc/mind.ts NPC_ACTS)
  "npc:about": { id: string };
  "npc:act": { id: string; act: string };
  // (plan 123) an admin's: how a placed NPC feels about them, set (−100…100)
  "mod:npcBond": { id: string; v: number };
  // (plan 123) an umbrella from the stand I'm by: into my left hand (what was there to the pack)
  "umbrella:take": Record<string, never>;
  // (plan 126) something done with an animal near me (animals/acts.ts ANIMAL_ACTS): feed it what's in my left hand, skin
  // one shot down, collect the farm's (eggs, milk, wool), mount or get off a horse, stroke one that trusts me, name a
  // friend; `name` with "name"
  "animal:act": { id: string; act: string; name?: string };
  // (plan 126) a feed crate's food into my left hand (the barn's, the market's)
  "animal:take": { food: string };
  // (plan 126 F6c) the raw meat or fish in a slot cooked at the fire I'm by; (phase 8) warm clothes made at a workbench
  "dark:cook": { slot: number };
  "dark:craft": { what: string };
  // (plan 88) an admin's, for trying the fight: an act or his health set, beaten, reset; put somewhere and held
  "mod:vortex": {
    act?: 1 | 2 | 3;
    k?: number;
    beat?: boolean;
    reset?: boolean;
    at?: { x: number; y: number };
    hold?: boolean;
    // (one of his moves, now, on `to` — a session)
    move?: "whip" | "rew" | "pause" | "steal" | "radio" | "hr" | "clones" | "shades" | "possess" | "glitch";
    to?: string;
    // (phase 4) back now (his fall and his time away cut short); his memory — the grudge, the scars — forgotten
    back?: boolean;
    forget?: boolean;
  };
  // (plan 88) cutting a friend free of Vortex's tape (near them)
  "vortex:free": { sid: string };
  // pets (shared/pets.ts): adopt one, let it go, its name / look / clothes, a
  // command, care by hand, a toy, a lesson, a bowl filled, a battle (the
  // challenge, the answer, a move each round)
  "pet:adopt": { species: Species; name: string; look?: unknown };
  "pet:release": { id: string };
  "pet:edit": { id: string; name?: string; look?: unknown; outfit?: unknown };
  "pet:cmd": { id: string; cmd: Command; trick?: Trick; target?: string }; // target: attack's (a session)
  "pet:care": { id: string; what: "pet" | "snack" | "water" };
  // my car hit a pet (the driver's client, as car:knock; docs/plan/51-the-pet.md)
  "pet:hit": { id: string };
  "pet:play": { id: string; toy: Toy };
  "pet:teach": { id: string; trick: Trick };
  "pet:bowl": { id: string }; // the bowl's object id
  "pet:test": {
    id: string;
    needs?: Partial<Needs>;
    bonds?: Record<string, number>;
    ago?: number;
    at?: { x: number; y: number };
    lose?: boolean;
    hours?: number;
    arrivals?: number[];
  }; // offline tests only
  // toys (shared/pets.ts): take one (from a toy box by `id`, or with a pet of
  // yours), throw it where you point, pick one up off the floor, point the laser
  "toy:take": { toy: Toy; id?: string };
  "toy:throw": { x: number; y: number };
  "toy:pick": { id: string };
  "laser:point": { x: number; y: number };
  "pet:challenge": { id: string; mine: string }; // their pet, my pet
  "pet:answer": { battle: string; accept: boolean };
  "pet:move": { battle: string; move: Move };
  // the phone (shared/phone.ts): what it's doing in my hand (text, photo,
  // selfie, "" put away; call/video while on a call), my case and ringtone,
  // a photo taken (the flash others see)
  "phone:state": { state: string };
  "phone:prefs": { case: string; ringtone: string };
  "phone:torch": { on: boolean };
  // the car (docs/plan/28-the-car.md): into a seat (0 the driver's, 1 beside, 2 · 3 behind) of
  // a parked car (its object's id) or a live one (its vehicle's id); its driver's state; out
  // someone's own bay of the lot (docs/plan/43-the-spot.md): claimed standing in it, given up
  "spot:claim": { bay: string };
  "spot:free": { bay: string };
  "car:enter": { id: string; seat: number; via?: number };
  // your own, from the dealer (docs/plan/43-the-spot.md): car/own.ts BUYABLE, a CAR_COLOURS index
  // (docs/plan/92-the-cars.md F13b: with its look chosen — car/look.ts buyLook —, `colour` then the nearest)
  "car:buy": { model: string; colour: number; plate: string; look?: CarLook };
  // "Repaint": my own car's look changed, parked at home (my bay, or MOTORS' forecourt) — free for now
  "car:look": { id: string; look: CarLook };
  // the owner lends their own's keys to someone (their uid), or takes them back (null)
  "car:lend": { to: number | null };
  /** (plan 101) `fall`: thrown off a bike, at any speed */
  "car:leave": { jump?: boolean; fall?: boolean };
  "car:swap": Record<string, never>;
  "car:hit": { other: string; j: number; vx: number; vz: number; m: number; x: number; z: number };
  "car:state": CarWire;
  // (plan 145) the lorry's trailer: its driver's client pulls it (shared car/trailer.ts followTrailer) and says its angle to
  // the tractor (rad, clamped ±80°) a few times a second — the Vehicle's `trailer`, kept on its object parked
  "car:trailer": { a: number; p?: number; r?: number };
  // (plan 158) the lorry I drive backed under a dropped trailer (`from`: the lorry whose it is — mine, or another's):
  // its kingpin into my fifth wheel; on foot at a stopped lorry's (`id`: its object) fifth wheel: its trailer let down
  // on its legs and left
  "car:hitch": { from: string };
  "car:unhitch": { id: string };
  // the Kart Park (docs/plan/46-the-karts.md): take a kart at the desk (its colour), give it back;
  // the next race's setup (anyone in a kart, between races); ready; start; my kart's state; an item
  "kart:take": { colour?: number };
  // the Kart Park's seats (shared kart/park.ts kartSeats): sit on one in reach, get up
  "park:sit": { i: number };
  "park:stand": { walk?: boolean };
  "kart:leave": Record<string, never>;
  "kart:setup": { mode?: "gp" | "battle"; laps?: number; fill?: boolean; level?: "easy" | "medium" | "hard" };
  // the track changer (docs/plan/47-the-track-changer.md): a layout of KART_LAYOUTS, either way round
  "kart:layout": { layout: string; reverse?: boolean };
  "kart:ready": { on: boolean };
  "kart:colour": { colour: number };
  // an admin's: an item in my kart now (testing the items)
  "mod:kart-item": { item: string };
  "kart:start": Record<string, never>;
  "kart:state": KartWire;
  "kart:use": { back?: boolean; lag?: number }; // (lag: half my ping, ms: hits judged where I saw them)
  // the Strike Park (docs/plan/114-the-strike-park.md, features/strike.ts)
  "strike:join": { squad?: 0 | 1; mode?: string };
  "strike:leave": Record<string, never>;
  "strike:settings": { fill?: boolean; level?: string; mode?: string; quota?: number };
  "strike:start": Record<string, never>;
  "strike:map": { key: string };
  "strike:buy": { item: string; for?: string };
  /** (plan 118) a buy taken back in the buy time; a teammate asked to buy me `item` ("" withdraws it) */
  "strike:refund": { item: string };
  "strike:want": { item: string };
  /** (plan 118) the scoreboard's ping: `t` echoed back; `rtt` the last one measured (ms) */
  "strike:ping": { t: number; rtt?: number };
  // (plan 118, phase 17) a team vote called (a kick: its bot), a yes or a no on it
  "strike:call": { kind: "timeout" | "surrender" | "kick"; target?: string };
  "strike:ballot": { yes: boolean };
  // (plan 119, F4a: `plant` — the left button held with the charge drawn; E alone never plants)
  "strike:use": { on: boolean; plant?: boolean };
  // (plan 119) 5: the charge drawn into both hands (or put away)
  "strike:charge": { on: boolean };
  /** G: the gun in hand to the floor — or the charge (`charge`, or no gun in hand) */
  "strike:drop": { charge?: boolean };
  /** (plan 118) E by a gun on the floor: take it, swapping */
  "strike:pickup": Record<string, never>;
  "strike:throw": { kind: string; short?: boolean; yaw: number; pitch: number };
  "strike:radio": { i: number };
  "strike:vote": { key: string };
  "strike:knife": { on: boolean };
  // (plan 119, F2a) the left's slash, or `heavy`: the right's stab
  "strike:stab": { heavy?: boolean };
  "strike:ready": { on: boolean };
  /** (plan 115 phase 55) my kit from the customization corner (strike/kit.ts) */
  "strike:kit": { kit: string };
  /** (plan 115 phase 96) my card, asked for when the terminal opens */
  "strike:card": Record<string, never>;
  // a parked car I knocked, come to rest: where it ended up (the Grounds' coords, its middle)
  "car:shove": { id: string; x: number; z: number; a: number };
  // my car's dirt (0..1) and dents (front, rear, left, right: 0..1), as my sim has counted them
  "car:wear": {
    grime: number;
    dmg: number[];
    parts?: number;
    wreck?: number;
    // (plan 158) its trailer's, on its fifth wheel: its zones, its tail lamps and tyres
    tdmg?: number[];
    tparts?: number;
  };
  // at a pump, stopped: filling it (on), or not
  "car:fill": { on: boolean };
  // (plan 93 S5) my seat's window: down, or up
  "car:window": { down: boolean };
  // (plan 93 S6) a snow chain fitted to a parked car's wheel (`on`), or taken off — kneeling by it a while
  "car:chain": { id: string; wheel: number; on: boolean };
  "car:chain-stop": Record<string, never>;
  // (plan 93 S7) a parked car mended: under its bonnet, the next thing (`what`, as shared car/repair.ts nextMend
  // says), or a wheel's flat changed for its spare — a while, stood (knelt) at it; the stop above drops it too
  "car:mend": { id: string; what: string; wheel?: number };
  // (plan 93 S7) a tow rope tied from the back of one car (`from`, its object or vehicle id) to the front of
  // another (`to`); untied from either
  "car:tow": { from: string; to: string };
  "car:untow": { id: string };
  // (plan 93 S9) my own car (or one lent me today) locked from outside, or unlocked
  "car:lock": { id: string; on: boolean };
  /** (plan 173 phase 10) the phone's Car app: my cars, please (answered "car:mine"); my own car's lights flashed and
   *  its horn tapped, from anywhere (to find it); its alarm silenced, from anywhere — the owner's alone */
  "car:mine": Record<string, never>;
  "car:flash": { id: string };
  "car:hush": { id: string };
  /** (plan 94 G4) the ruts my car's front wheels pressed in deep snow or mud lately: [ax, az, bx, bz] each, cm */
  "car:ruts": { segs: number[] };
  /** (plan 94 G4) the ruts of the last minutes, please (once I listen for them) */
  "car:ruts-hello": Record<string, never>;
  /** (plan 94 G3) my car boot open (the pack on it), or shut */
  "car:boot": { id: string; open: boolean };
  // my car hit someone at speed (their session): knocked down
  "car:knock": { sid: string };
  /** (plan 93 S4) into a car's boot (stood behind it, parked) or its glove box (sat in its front): a slot of the
   *  pack — `n` of a stack, or all of it */
  "car:put": { kind: "boot" | "glove"; id: string; from: number; n?: number };
  /** (plan 93 S4) out of it into the pack: its place `i` (−1: everything), into `slot` if dragged there */
  "car:take": { kind: "boot" | "glove"; id: string; i: number; slot?: number; at?: [number, number, number] }; // (at: plan 125 F14a — where it was laid in the case)
  // a passenger's radio button (the driver's client changes the station)
  "car:radio": Record<string, never>;
  /** (plan 168 phase 3) a forklift's forks, from its driver: how high, 0…100 */
  "car:fork": { h: number };
  // my car stuck (stopped): pulled out to the nearest clear spot (features/cars.ts; shared freeSpot)
  "car:unstick": Record<string, never>;
  "mod:drivers": Record<string, never>; // an admin: every NPC driver parked back at their car's home (plan 143)
  "mod:cars": Record<string, never>; // an admin: every car back in its bay in the lot
  "phone:shot": Record<string, never>;
  "phone:pose": { pose: string }; // a pose for the photo (shared PHOTO_POSES)
  "phone:rec": { on: boolean }; // recording a video (a red light on the phone)
  // calls (features/phone.ts): call people (user ids; anywhere in Yutopia),
  // answer, decline, hang up, add someone, the camera on or off
  "call:start": { to: number[]; video: boolean };
  "call:answer": { id: string };
  "call:decline": { id: string };
  "call:end": { id: string };
  "call:add": { id: string; uid: number };
  "call:video": { id: string; on: boolean };
  // the GPS (docs/plan/37-the-gps.md § 6): my contacts may see where I am (or not);
  // where the contacts sharing with me are
  "gps:share": { on: boolean };
  "gps:friends": Record<string, never>;
  // the dark (docs/plan/30-the-dark.md, phase 2): the client's chunk is listening (send my
  // pockets); search a spot (shared dark/loot.ts LOOT id, or "locker"); pick up something
  // dropped; use a slot (first aid, a battery); drop one — the pack's pockets 0–7, the quick slots 8–11 (plan 86)
  "dark:hello": Record<string, never>;
  "dark:loot": { spot: string };
  "dark:pick": { id: string; slot?: number; at?: [number, number, number] }; // (slot: into that pocket first: the inventory's drag; at: (plan 125 F14a) where it was laid in the case)
  "dark:move": { from: number; to: number }; // a drag in the inventory (shared inventory.ts moveSlot)
  "dark:place": { slot: number; x: number; y: number; r: number }; // (plan 125 F5a) moved or turned within the case (placeSlot)
  // (plan 125 F17a) the stash at home: its `i`th thing into the case (at `at` if laid there), or a slot left there
  "dark:unstash": { i: number; id?: string; at?: [number, number, 0 | 1] };
  "dark:stash": { slot: number };
  "dark:use": { slot: number };
  "dark:drop": { slot: number; n?: number }; // (plan 86: `n` of a stack — Drop 1 — or all of it)
  "dark:split": { from: number; to: number; n?: number }; // (plan 86) half (or `n`) of a stack into another slot
  "dark:organize": Record<string, never>; // (plan 86) the pack put in order (shared inventory.ts organize)
  "dark:takeAll": Record<string, never>; // (plan 86) everything on the ground in reach
  // (plan 87) the left hand's use (key 1): the torch on or off (`on`, else switched), a first aid or a battery used, a
  // flare lit and held up (thrown by arms:flare)
  "dark:hand": { on?: boolean };
  // (plan 103 F10a) a board borrowed from a park's rack (shared skate/racks SKATE_RACKS): that variant, into the pack —
  // within RACK_REACH of one, carrying fewer than BOARDS_MAX
  "skate:take": { variant: string };
  // an admin's own vitals full again (health, stamina, warmth, the battery): for trying things out
  "mod:refill": {
    kit?: boolean;
    ak?: boolean;
    sniper?: boolean;
    daybreak?: boolean;
    hp?: number;
    wm?: number;
    chains?: number;
    tools?: boolean;
  };
  // the shadowed (features/dark.ts), admins: off ("peaceful") or on ("normal"); `spawn`: that
  // many out of the dark near me, to try the fight
  "mod:dark": { mode?: "peaceful" | "normal" | "called"; spawn?: number };
  // guns and flares (D6, features/arms.ts): a weapon in the hand (0, 1: the weapon slots;
  // -1: none), a reload, a shot — from the muzzle, along the aim, the line's lag as I measured
  // it (ms) and the pellets' seed — and a flare thrown along the aim
  "arms:draw": { slot: number };
  "arms:reload": Record<string, never>;
  "arms:fire": {
    ox: number;
    oy: number;
    oz: number;
    yaw: number;
    pitch: number;
    lag: number;
    seed: number;
    /** down a scope (the sniper's: plan 79 phase 6) */
    scope?: boolean;
    /** (plan 116) from the hip, not aimed — first person's, the Strike Park's: the hip's spread */
    hip?: boolean;
    /** (plan 95 F4a) each round's car (by the seed's order) as the shooter's screen found it on the model it
     *  drew: where on it and what — 0: it met none it drew; null or none: it couldn't tell (the server's box) */
    cars?: (CarClaim | 0 | null)[];
  };
  "arms:flare": { yaw: number; pitch: number };
  // the Daybreak pressed: charging (plan 79 phase 7) — or let go before it fired
  "arms:charge": { stop?: boolean; hip?: boolean };
  // the line's round trip, measured (its lag goes with a shot)
  "arms:ping": { t: number };
  // how the game runs for this player (docs/plan/39-the-telemetry.md): a 30 s window, every
  // ~30 s; the server adds who and its own snap count, and stores it for the admins
  "perf:report": PerfReport;
  // a round trip to the world-server, timed by the client (the report's ping)
  "perf:ping": { t: number };
  // something broke in the page (client lib/crash.ts: an uncaught error, a HUD part): logged and
  // counted by the server (docs/plan/72-the-3d-core.md, phase 1)
  "client:error": { where: string; message: string; stack: string };
  // down and up (D7): holding to get someone up (their session id; on: started, off: let go),
  // holding my own first aid while I'm down; admins: down at once (to try it)
  "dark:revive": { sid: string; on: boolean };
  "dark:selfaid": { on: boolean };
  "mod:down": Record<string, never>;
}

// server → client
/** (plan 123) A placed NPC as they are to me: who, their work, their mood and needs, what they want and are at, how
 *  they feel about me, what I can do with them now. */
export interface NpcAbout {
  id: string;
  name: string;
  /** EN, or EN\x1fPT */
  role: string;
  job: string;
  work: string;
  shift: [number, number] | null;
  home: string;
  mood: string;
  needs: Record<string, number>;
  want: string;
  doing: string;
  traits: Record<string, number>;
  bond: { v: number; n: number; level: string };
  acts: string[];
}
export interface ServerMessages {
  // god mode (docs/plan/53-the-god-mode.md): published as revision `rev`; refused and why; the
  // edits laid (offline only: online, every client fetches them from the API)
  "god:published": { rev: number };
  // (plan 123) a placed NPC as they are to me; how what I did went (taken or not, how they took it, the bond now)
  "npc:about": NpcAbout;
  "npc:acted": { id: string; act: string; ok: boolean; react: string; bond: NpcAbout["bond"] };
  // (plan 126) what came of an animal act: what I got (items), its trust in me now (0..1), friends now
  "animal:did": {
    id: string;
    act: string;
    ok: boolean;
    why?: string;
    got?: { id: string; n: number }[];
    trust?: number;
    friend?: boolean;
  };
  // (plan 126) an animal struck me (a bite, a swipe, a kick, a charge): from where, how much
  "animal:strike": { id: string; kind: string; n: number; x: number; y: number };
  // (plan 128, F8a) an animal's call, heard far off (a howl over the woods, an owl, the dawn's birds): who, where, what
  "animal:call": { id: string; k: string; x: number; y: number; c: "call" | "alarm" };
  // (plan 128, F10a) the minds round me, for the dev overlay (admins who asked)
  "animal:debug": {
    list: {
      id: string;
      d: string;
      why: string;
      to: [number, number] | null;
      path: number;
      aware: number;
      hunger: number;
      thirst: number;
      tired: number;
      fear: number;
    }[];
  };
  "god:refused": { reason: string; problems: string[] };
  "god:edits": GroundsEdits;
  /** (plan 127) what the land makes round (x, z) (as it is, before God mode's changes: the tool lays the draft's
   *  over it), today's dark nests there; `pending`: squares whose land the server's still making (ask again) */
  "god:wild": {
    x: number;
    z: number;
    land: import("./animals/habitat.ts").AnimalPlaceDef[];
    nests: { id: string; x: number; z: number; n: number }[];
    pending: number;
  };
  snap: { x: number; y: number; z?: number; level?: number };
  /** the way asked for (`n` its ask): its waypoints after where I was, the last the target (or the
   *  nearest of it there is); null: none */
  way: { n: number; pts: [number, number][] | null };
  // my car put back where the server has it (a state it couldn't believe)
  "car:snap": CarWire & { id: string };
  "car:no": { why: string; who?: string }; // (who: whose it is, "owned")
  // (plan 158) a lorry's trailer coupled (`on`) or let down (its lorry's object `id`), at its fifth wheel: the act heard
  "car:coupled": { id: string; on: boolean; x: number; z: number };
  // (plan 93 S9) to a car's owner: its alarm went off — a door tried, its boot, shot, knocked
  "car:alarm": { id: string; why: string; plate: string };
  // (plan 173 phase 10) my own cars, as the Car app shows them (shared car/own.ts MyCar)
  "car:mine": { cars: import("./car/own.ts").MyCar[] };
  // the Kart Park: my kart put where the server has it (a grid slot, a spawn, a state it couldn't
  // believe); I was hit (spun out, or smashed in a battle); a coffee or the plough's boost is mine
  "kart:snap": { x: number; y: number; z: number; a: number; still?: boolean };
  "kart:hit": { by: string; item: string; smash: boolean };
  "kart:boost": { secs: number; top?: number };
  "kart:no": { why: string };
  // the Strike Park (docs/plan/114): the match's events (shared strike/match.ts MatchEvent), why not, the swap's
  // show, a bot's shot (its tracer and its sound: the world's gun's)
  "strike:ev": import("./strike/match.ts").MatchEvent[];
  "strike:why": { why: string };
  "strike:pong": { t: number };
  /** (plan 115 phase 47) a target on the lobby's range hit: which, its ring, how far */
  "strike:target": { i: number; ring: number; m: number };
  /** (plan 115 phases 96–97) my record in the park (ranks.ts StrikeCard, JSON) and, after a match, what it gave */
  "strike:card": { card: string; xp?: number; missions?: string[]; rankUp?: string };
  "strike:flash": { secs: number };
  /** (plan 115 phase 94) I died: who, with what, their health left, where they were (local metres); my round's damage */
  "strike:death": {
    by: string;
    name: string;
    gun: string;
    head: boolean;
    hp: number;
    at: [number, number, number] | null;
    report: { name: string; dealt: number; hits: number; taken: number; hitsTaken?: number }[];
  };
  /** (plan 118) the round's end: my damage report, each enemy I traded with — given and taken, and the hits */
  "strike:report": {
    rows: {
      name: string;
      team: string;
      dealt: number;
      hits: number;
      taken: number;
      hitsTaken: number;
      dead: boolean;
    }[];
  };
  /** a radio line to my side: a person's (the menu's index) or a bot's own words (plan 117: `text`, `i` −1) */
  "strike:radio": { by: string; i: number; text?: string };
  // (plan 119: a knife's "swing" says whose, which attack, the n-th, and what it struck — "" air, "body", "wall")
  "strike:boom": {
    kind: string;
    x: number;
    y: number;
    z: number;
    by?: string;
    heavy?: boolean;
    n?: number;
    struck?: string;
    /** (a swing's) which way it went (rad, the floor's x–z): its scratch on a wall */
    yaw?: number;
  };
  "strike:show": { from?: string; to?: string; ms?: number; done?: string };
  "strike:shot": {
    id: string;
    gun: string;
    o: [number, number, number];
    yaw: number;
    pitch: number;
    victim: string;
    head: boolean;
  };
  // out of my kart (before the snap to the desk: the state saying so comes after it)
  "kart:out": Record<string, never>;
  "spot:no": { why: string };
  "car:bought": { id: string };
  "car:looked": { id: string };
  // someone's car keys lent to me, or back with them (why: "taken", "home", "day")
  "car:keys": { from: string; plate: string; lent: boolean; why?: string };
  /** (plan 99 F1a) someone thrown out of a moving car: their velocity as they left it */
  "car:thrown": { sid: string; vx: number; vz: number };
  /** (plan 98 phase 25) another driver's car into mine, as their screen had it */
  "car:struck": { by: string; j: number; vx: number; vz: number; m: number; x: number; z: number };
  // (to the driver) a passenger changed the radio's station
  "car:radio": Record<string, never>;
  // my own arrival point here (on join and after I change it); null: the world's
  "spawn:mine": { at: { x: number; y: number } | null };
  // (plan 144) my money now — and what just moved, and why (the counter's +§ line)
  money: MoneyNote;
  // (plan 144) my jobs (their ranks' XP, hired, on duty); a rank reached, its bonus
  jobs: { jobs: JobState[] };
  "jobs:rank": { job: JobId; rank: number; bonus: number };
  // (plan 150) a task of a job done: its XP and what it paid (0: XP only — felling, sawing, a crime's XP) — the chip
  "jobs:xp": { job: JobId; xp: number; pay: number };
  // (plan 150) I was just hired (the stamp)
  "jobs:hired": { job: JobId };
  // (plan 145) the Transport board and my run; a load done (or failed)
  transport: TransportView;
  "transport:done": LoadDone;
  "transport:handed": TransportHanded;
  /** (plan 168 phase 12) the bus I drive: a rider's rung the bell for the stop ahead (its index on the line) */
  "transport:bell": { stop: number };
  /** (plan 151 F1a) every load aboard every vehicle (on change); a back opened as a load goes in or out */
  "transport:seen": TransportSeen;
  "transport:lid": { car: string };
  // (plan 146) my own law (stars, circle, cuffs, the cell); the police board (calls, wanted, plates); a crime I saw (R
  // to report it); a call on the radio (officers on duty); a taser's darts flown (everyone near: the wires)
  law: LawSelf;
  "law:board": LawBoard;
  "law:saw": LawSaw;
  "law:call": LawCall;
  /** (plan 169 phase 5) "Stop! Police!" heard (whose, from where); a window to struggle in or to hold through (what,
   *  how long, the other one's sid); what a search found */
  "law:shout": { name: string; x: number; y: number; me: boolean };
  "law:window": { what: "cuff" | "lead"; ms: number; sid: string; officer: boolean };
  "law:found": { sid: string; name: string; found: string[] };
  "law:sheet": LawSheet;
  "law:arrest": LawArrest;
  "law:plate": LawPlate | null;
  "law:pa": { x: number; y: number; line: number; sid: string };
  "law:spot": { on: boolean };
  /** (plan 169 phase 7) my stop as it stands (an officer's; null: none); "PULL OVER" (a driver's) */
  "law:stopped": LawStop | null;
  "law:pull": { name: string };
  /** (plan 169 phase 8) my car's been PIT-ed: its rear grip gone `ms`, struck on that side */
  "law:pit": { ms: number; side: number };
  // (plan 152) the dispatcher heard on a police car's radio near me (en, pt); a mugshot's flash (booked); the screen
  // fading while an NPC officer takes me in (ms)
  "law:radio": { en: string; pt: string; kind: string };
  "law:mug": Record<string, never>;
  "law:fade": { ms: number };
  "law:dart": { sid: string; ox: number; oy: number; oz: number; x: number; y: number; z: number; hit: string };
  // (plan 147) mine (hot cash, my order, the bag, cars picked and wired); the burner's list; someone has a gun on me;
  // a car's door locked to me — the lockpick's (its id); an NPC who drew on someone fires (their npc id, at whom)
  crime: CrimeSelf;
  "crime:board": CrimeBoard;
  "crime:aimed": CrimeAimed;
  "crime:locked": { id: string };
  // (plan 170 phase 7) what's felt of the lock (never its answer), the plug's hair of a turn, the picks left; done:
  // open, or out of picks; a window broken somewhere (its sound)
  "crime:lockfeel": {
    id: string;
    pins: number;
    picks: number;
    slim: boolean;
    feel: import("./lock.ts").LockFeel[];
    turn: number;
    done?: "open" | "out";
  };
  "crime:glass": { id: string; x: number; y: number };
  // (plan 170 phase 9) the burner buzzed: a text from Nico (its line comes as a toast)
  "crime:buzz": Record<string, never>;
  /** (plan 170 phase 14) a text from Nico: his answer at the table, a warning on the burner */
  "crime:nicosaid": import("./crime.ts").NicoText;
  /** (plan 170 phase 12) who's covered: a sid's mask (MASKS' code) — everyone's, whole, at each change */
  "crime:masks": Record<string, number>;
  // (plan 170 phase 8) what came of the wires: a spark (wrong pair), or the dash lamp — then the coughs to tap on
  // (`start` ms from now, each `coughs` ms after; `blink`: an immobiliser to wait out first); a tap that landed (how
  // many so far), one that flooded it (ms), it's running
  "crime:wirefeel": {
    id: string;
    spark?: boolean;
    start?: number;
    coughs?: number[];
    blink?: number;
    taps?: number;
    flood?: number;
    done?: boolean;
  };
  // (plan 170 phase 2) someone's shout near (its line); pepper spray in my eyes
  "crime:shout": { sid: string; line: number };
  "crime:spray": { ms: number; npc: string };
  /** (plan 170 phase 13) I'm being robbed by `by`: the hand-over on its way (`ms` long; mine to break by stepping
   *  off or dropping my hands) or, down, the search; `ms` 0: over — `end` how ("taken": `n` §; "broken"; "left") */
  "crime:robbing": { by: string; ms: number; down: boolean; end?: "taken" | "broken" | "left"; n?: number };
  // (plan 153) a shop's alarm bell ringing (a robbery: where, how long)
  "crime:bell": { x: number; y: number; level: number; ms: number };
  // (plan 148) the trees cut ("i,j" → stump or sapling: the whole set); mine (my contract, the chop, the saw, the
  // hammer); the board; a tree falling, pieces knocked down (everyone near); loose logs aboard each car (its transport
  // key); the build costs as the Economy has them (and whether the shops charge)
  "builder:cuts": Record<string, TreeCut>;
  builder: BuilderSelf;
  "builder:board": { contracts: BoardContract[]; rank: number };
  "builder:fall": TreeFall;
  "builder:debris": Debris[];
  "builder:aboard": Record<string, number>;
  "builder:costs": { build: Economy["costs"]["build"]; shops: boolean };
  /** (plan 171 phase 6) the yard's stock, as it changes */
  "builder:stock": import("./builder.ts").YardStock;
  // (plan 154) "Timber!" and its line; the saw's run (everyone's); the building sites (fence, scaffold, pile)
  "builder:timber": Timber;
  "builder:notch": import("./builder.ts").NotchSeen;
  /** (plan 171 phase 2) a hung tree brought the rest of the way down: its cell */
  "builder:lain": { cell: string };
  /** (plan 171 phase 3) a lying trunk and how far it's worked (freed = n: gone) */
  "builder:trunk": import("./felling.ts").TrunkSeen;
  "builder:sawrun": SawRun;
  /** (plan 171 phase 5) the saw as it runs under someone's hand (logs 0: stopped) */
  "builder:mill": import("./mill.ts").MillSeen;
  "builder:sites": Site[];
  // (plan 149) my case as I know it (null: none); an offer (a client with a case: null, gone); the War Room's wall (to
  // whoever's in it; null: bare); a clue found just now (its moment); the case won (the pay, the truth); my UV; God
  // mode's written cases (admins)
  case: CaseView | null;
  "case:offer": {
    id: string;
    title: L;
    brief: L;
    client: { npc: string; name: string };
    until: number;
    /** (plan 172 phase 12) what may be asked first */
    asks?: { q: L; a: L }[];
  } | null;
  "case:wall": CaseView | null;
  "case:found": { clue: string; name: L; text: L };
  /** (plan 172 phase 1) something's caught my eye (its place comes with the case) */
  "case:notice": { clue: string };
  "case:won": { pay: number; truth: L; saved: string[]; held?: string[]; grade?: Grade };
  "case:uv": { on: boolean };
  // (plan 155) whose torches are on UV (sessions — each sees the others' violet beams); a clue dusted near me (its
  // place: the powder's puff); my taken freed (the saved share paid, § — 0 for a helper)
  "case:uvs": { sids: string[] };
  "case:dusted": { x: number; y: number; z: number; level: number };
  "case:freed": { name: string; pay: number };
  /** (plan 172 phase 9, the rest) what it did to me: dust in my eyes (`ms`), held under (`ms`, `need` presses to
   *  break free), free of it, dragged in, its voice from where it isn't (`pan`, `d` m), a twin that was never there */
  "case:fx": {
    k: "dust" | "hold" | "free" | "drag" | "voice" | "twin" | "near" | "stare" | "flood" | "dark";
    /** near: how close to its lair (1: 60 m, 2: 40 m, 3: 20 m), the sign that thickens, someone heard inside */
    n?: number;
    ev?: string;
    held?: boolean;
    ms?: number;
    need?: number;
    pan?: number;
    d?: number;
    kind?: string;
  };
  "case:written": WrittenCase[];
  "crime:npcshot": {
    npc: string;
    sid: string;
    ox: number;
    oy: number;
    oz: number;
    x: number;
    y: number;
    z: number;
    hit: boolean;
    /** (plan 170 phase 5) a clerk's shotgun (none: a revolver) */
    gun?: string;
  };
  // whom I may listen to (session ids) and who may listen to me (user ids)
  hear: { ids: string[]; heardBy: string[] };
  knock: { from: string; fromName: string; area: string };
  admitted: { area: string };
  /** (plan 150 F6a) `pt`: the Portuguese, shown instead when the game's in Portuguese; `text` may also carry
   *  "en\u001fpt" (biOf's form) — the client picks either way */
  toast: { text: string; pt?: string; tone?: "info" | "warn" | "vortex" };
  // (plan 68) a present I opened: what was in it, who it was from
  "present:opened": { gift: string; from: string };
  // (plan 68) the claw's drop: what it won (a toy) or null; a table game's state for its players
  "claw:result": { id: string; toy: string | null };
  "tg:state": {
    id: string;
    kind: "hockey" | "foosball";
    side: number;
    names: [string, string];
    running: boolean;
    s: number[];
    score: [number, number];
  };
  // (to admins) who's removed for a while, and till when (docs/plan/48-the-admin.md)
  "admin:removed": { list: { uid: number; name: string; until: number }[] };
  // ping-pong: the hit I reported wasn't taken (which flight, why) — my ball goes back to its real path
  "pong:no": { id: string; seq: number; why: "seq" | "turn" | "late" | "early" | "check" | "over" };
  "wb:scene": { objectId: string; items: WbItem[] };
  "wb:op": { objectId: string; op: WbOp; by: string };
  "arcade:scores": { scores: { name: string; score: number }[] };
  "vortex:say": { text: string; to?: string; mood?: string };
  // (plan 88) the fight with Vortex: who's in it and their hits (none: it's over); beaten — by whom, how long it took
  "vortex:fight": { who: { sid: string; name: string; hits: number }[] };
  "vortex:down": { by: string; secs: number };
  // (plan 88 phase 4) his grudge, to the one he holds it against: how many times they shot him today, with what
  "vortex:grudge": { hits: number; gun: string };
  // (plan 88) one of his moves, for everyone to see: on whom, from where, for how long (ms); what came of it
  "vortex:move": {
    kind:
      | "whip"
      | "bound"
      | "missed"
      | "free"
      | "rew"
      | "pause"
      | "play"
      | "steal"
      | "radio"
      | "hr"
      // (phase 3) act III: the transformation (the lights out), his clones, one popped, the shadowed let in, a
      // blow (his or theirs), possession, the glitch
      | "dark"
      | "clones"
      | "pop"
      | "shades"
      | "strike"
      | "possess"
      | "glitch"
      // (phase 5: a side-step — heard)
      | "dodge";
    to?: string;
    from?: { x: number; y: number };
    ms?: number;
    n?: number;
    item?: string;
    area?: string;
    duck?: boolean;
    who?: string[];
  };
  kicked: { reason: string };
  // builders: what Undo/Redo would do, and whether the last change reached Yondra
  "build:history": { undo: number; redo: number; undoLabel: string | null; redoLabel: string | null };
  // rejected: Yondra answered and refused the map (vs. couldn't be reached)
  "build:saved": { ok: boolean; at: number; rejected?: boolean };
  // the building's structure (docs/plan/72-the-3d-core.md, phase 6): whole, when asked for; then
  // each edit as operations from one revision to the next (behind: ask for it whole again)
  "struct:full": { rev: number; structure: Structure };
  "struct:ops": { rev: number; ops: StructOp[] };
  /** walls drawn: their ids; the rooms they closed round (phase 11.5: new, to be named) */
  "struct:walls:ok": { n: number | null; ids: string[]; found?: string[] };
  "struct:slabs:ok": { n: number | null; ids: string[] };
  // to whoever streams a console: its TV's LiveKit token; another player's
  // pad; who may see the picture and who may hear it (user ids)
  "game:tv": { id: string; token: string; identity: string };
  "game:pad": { id: string; port: number; bits: number; sticks?: number[] };
  "game:audience": { id: string; video: string[]; audio: string[] };
  // someone played a note (where they are, so it sounds from there)
  "piano:note": { sid: string; x: number; y: number; n: number };
  // on joining: the key for the world-server's media routes (Jellyfin browsing,
  // streams, pictures; YouTube search) and what's set up
  "media:key": { key: string; jf: boolean; ytSearch: boolean };
  // a pet battle proposed to me: whose pet against mine
  "pet:challenge": { battle: string; from: string; fromName: string; pet: string; mine: string };
  // what happened with a pet of mine (the client words it): levelUp, learned,
  // died, ignored, won, lost, draw, full (no more pets)
  "pet:event": { id: string; kind: string; n?: number; trick?: string };
  // the computer is mine now (open its panel), or no longer (it went off under me)
  "computer:ok": { id: string };
  // (plan 138) the wardrobe's mine now — or not (someone's at it, too far)
  "wardrobe:ok": { id: string; open?: "look" | "outfits" };
  "wardrobe:no": { id: string; why: "busy" | "far" };
  // (the server let it go — walked off, the wardrobe taken away, lost the connection: the screen closes)
  "wardrobe:off": { id: string };
  "computer:off": { id: string };
  // calls: one ringing for me, how a call I'm in stands (ringing, live, ended
  // and why), and the line itself once I'm in (its own LiveKit room)
  "call:ring": CallInfo;
  // a phone event from the API, relayed (a text, read, typing, react, thread): the
  // same shape the phone got from Yondra's private channel
  "phone:live": { event: Record<string, unknown> };
  "call:update": CallInfo & { phase: "ringing" | "live" | "ended"; end?: CallEnd };
  "call:join": { id: string; url: string; token: string; room: string };
  "gps:friends": { friends: GpsFriend[] };
  // the dark: what I carry and the torch's battery (only mine, on asking and on every
  // change); what a search or a pick-up gave (full: my pockets couldn't take it all; gone:
  // someone had already emptied it)
  "dark:pockets": { inv: Inventory; bat: number };
  /** (plan 125 F6a) the first time at a place with a sticker: it's on the case's lid now (shared stickers.ts) */
  "dark:sticker": { key: string };
  "dark:found": { spot: string; got: LootItem[]; full: boolean; gone?: boolean; later?: boolean }; // (later: the lobby's kit, taken today)
  // (plan 103) a rack's board refused: two carried already (shared skate/racks BOARDS_MAX)
  "skate:no": { why: "many" };
  // one of the shadowed struck me (how much health it took); I went down to nothing and woke
  // at the office (docs/plan/30-the-dark.md D7: phase 6 puts the others' 30 s before it)
  "dark:hit": { id: string; n: number; shot?: boolean }; // (shot: one of us shot them — id, their sid)
  // (plan 150: the clinic's fee taken, when an admin turned it on)
  "dark:awake": { fee?: number };
  // what my shot did (per one hit: a spark off a shield, a wound, one put down); someone's
  // shot near me (their tracer, their flash: the same pellets from the seed); a flare thrown
  // (person, downed: one of us — id, their sid — hurt, or put down by it)
  // (head: it went in at the head — docs/plan/32-the-arms.md)
  "arms:hit": {
    id: string;
    kind: "spark" | "hurt" | "killed" | "person" | "downed" | "vortex" | "npc"; // (plan 88: Vortex hit; 146: a townsperson)
    x: number;
    y: number;
    z: number;
    head?: boolean;
  };
  "arms:shot": {
    sid: string;
    gun: string;
    ox: number;
    oy: number;
    oz: number;
    yaw: number;
    pitch: number;
    seed: number;
    /** rad: the spread the server shot it with (the same pellets from the seed) */
    spread: number;
  };
  /** (plan 93 S1) a shot's rounds into cars: where each struck (the ground floor's frame, z up), what — glass, a
   *  panel, the engine block, a tyre, a lamp — and by which face (0 front, 1 rear, 2 left, 3 right, 4 roof) */
  /** (plan 94 G4) the ruts pressed in the last minutes, for someone joining: [ax, az, bx, bz] each, cm */
  "car:ruts": { segs: number[] };
  /** (plan 94 P1) a car blew up (its object's id; where: the server's frame, z up) */
  "car:blast": { id: string; x: number; y: number; z: number };
  "car:shot": {
    gun: string;
    hits: { id: string; x: number; y: number; z: number; struck: string; face: number }[];
  };
  "arms:throw": { sid: string; x0: number; y0: number; z0: number; x: number; y: number; z: number; secs: number };
  // the Daybreak's ball (plan 79 phase 7): off from (x0, y0, z0) toward (x, y, z) — where it stops at the
  // latest, `secs` on — on `level`; then where it burst (sooner, on a body)
  "arms:orb": {
    id: string;
    sid: string;
    x0: number;
    y0: number;
    z0: number;
    x: number;
    y: number;
    z: number;
    secs: number;
    level: number;
  };
  "arms:burst": { id: string; x: number; y: number; z: number; level: number };
  "arms:pong": { t: number };
  "perf:pong": { t: number };
}

// Things you can be busy with (shown on the body: hands on the controls…).
export const USES = [
  "coffee",
  "cocoa",
  "tea",
  "icecream",
  "water",
  "vending",
  "arcade",
  "piano",
  "whiteboard",
  "slotcar",
  "pool",
  "pong",
  "gamepad",
  "throw",
  "computer",
  // (plan 138) at a wardrobe, changing my look
  "wardrobe",
  // (plan 140) changing into an outfit from the second wheel: the spin, for everyone
  "dress",
] as const;
export type Use = (typeof USES)[number];
export const PIANO_RANGE = [-12, 24] as const; // semitones from middle C

// Whiteboard: coordinates in a 1000 × 600 board space.
export type WbItem =
  | { id: string; k: "stroke"; c: string; w: number; p: number[] }
  | { id: string; k: "note"; c: string; x: number; y: number; text: string }
  | { id: string; k: "text"; c: string; x: number; y: number; text: string };
export type WbOp = { t: "add"; item: WbItem } | { t: "del"; id: string } | { t: "clear" };
export const WB_W = 1000;
export const WB_H = 600;
export const WB_MAX_ITEMS = 1500;
export const WB_MAX_POINTS = 600;

export const STATION_COUNT = 3;
export const LIVEKIT_IDENTITY = (userId: number | string) => String(userId);
