import {
  ANIM,
  areaAt,
  chillOf,
  levelMap,
  objLevel,
  spaceFloor,
  tempUp,
  thingMiddle,
  type WorldObjectDef,
} from "@yutopia/shared";
import { hasPower } from "@yutopia/shared/admin";
import { bikeSprinting, isBikeKind } from "@yutopia/shared/bike";
import {
  addItem,
  addItemAt,
  addItemTo,
  addStack,
  addWeapon,
  type Budget,
  blackoutAt,
  type Cache,
  COOKS,
  CRAFTS,
  canFocus,
  carries,
  cleanInventory,
  coldKept,
  consume,
  count,
  craft,
  DOWN,
  DROP_MS,
  dayNests,
  dayOf,
  EATEN,
  emptyInventory,
  FULL_VITALS,
  fits,
  freshClock,
  giveTorch,
  HAND_SLOT,
  hurt,
  type Inventory,
  type ItemId,
  inLampPool,
  isStack,
  isWeapon,
  KIT_SPOT,
  LOCKER,
  LOCKER_KIT,
  LOOT_REACH,
  type LootItem,
  lockerAk,
  lockerFront,
  lootSpot,
  moveSlot,
  type Nest,
  nestCount,
  nightBudget,
  nightness,
  nightOf,
  organize,
  PAGES_MAX,
  POCKETS,
  placeSlot,
  QUICK_SLOT,
  REFILL_MIN,
  removeSlot,
  rollLoot,
  STACKS,
  STASH_MAX,
  type Stack,
  type StackId,
  settle,
  slotAt,
  spendRoll,
  splitSlot,
  spotFor,
  stepVitals,
  takeSlot,
  takeStack,
  torchToHand,
  USABLE,
  type Vitals,
  type VitalsClock,
  vitalByte,
  WEAPONS,
} from "@yutopia/shared/dark";
import { keptClear, nestPlacesOf } from "@yutopia/shared/dark/nests";
import { bankNear, editsNow, heightAt, INSIDES, iceAt, inDeepWater, STATION, waterAt } from "@yutopia/shared/grounds";
import { grownTemp } from "@yutopia/shared/grow";
import { GAITS, KH_MOVE, MV_AIM } from "@yutopia/shared/move";
import { between } from "@yutopia/shared/reach";
import { frameOf, turnPoint } from "@yutopia/shared/shapes";
import { BOARDS_MAX, rackNear } from "@yutopia/shared/skate/racks";
import { BOARD_ITEMS, BOARD_VARIANTS, type BoardVariant, boardItem, isBoardItem } from "@yutopia/shared/skate/spec";
import { STICKER_PAGE, stickerAt } from "@yutopia/shared/stickers";
import { cellOf } from "@yutopia/shared/structure";
import { isLoadDrop } from "@yutopia/shared/transport";
import { api, type SurvivorRecord } from "../api.ts";
import { config } from "../config.ts";
import { Cache as CacheWire, Drop, type Player } from "../schema.ts";
import { fromSchema, type WorldClient, type WorldRoom } from "../WorldRoom.ts";
import { wear } from "../worn.ts";
import { registerFeature } from "./index.ts";

// Survival on the Grounds (docs/plan/30-the-dark.md, phase 2): everyone's
// vitals settled every tick from what their body does (a sprint outside drains
// stamina; the cold, warmth; the battery), what each person carries (sent only
// to them), the loot spots and what's dropped (on any floor), the gatehouse's
// locker, and saving it all through the API — the people's (`survivors`),
// debounced as the pets are, and the Grounds' loot (the world's settings).
// The room asks it whether someone is winded (the allowance falls to a jog)
// and to pay for a roll.

// (YUTOPIA_LOOT_FAST: the tests' — refills in a moment, not minutes)
const FAST = process.env.YUTOPIA_LOOT_FAST === "1";
const SAVE_MS = 30_000;
// (YUTOPIA_DARK_FAST: the tests' — down, a bleed in seconds)
const FAST_DOWN = process.env.YUTOPIA_DARK_FAST === "1";
const BLEED_MS = (FAST_DOWN ? 3 : DOWN.bleed) * 1000;
const REVIVE_MS = DOWN.revive * 1000;
const SELF_MS = DOWN.selfAid * 1000;
const WINDED_GRACE_MS = 300; // the client stops sprinting a message's lag before we hear of it
// tiles / s over the last quarter second (for a second): no run (the body's KH run since plan 56)
const SPRINT_SEEN = KH_MOVE.jog * 1.2;
const SPRINT = GAITS.indexOf("sprint");
const MAX_DROPS = 300;

interface Survivor {
  uid: number;
  bot: boolean;
  v: Vitals;
  c: VitalsClock;
  inv: Inventory;
  /** (plan 114) their own pockets while a loadout's lent (`inv` the lent one) */
  own?: Inventory;
  issued: boolean; // the locker's first revolver (loaded) given
  kitDay: number; // the day (shared dayOf) the lobby's locker last gave its kit (-1: never)
  loaded: boolean; // the saved record is in (until then nothing can be taken or used)
  dirty: boolean;
  savedAt: number;
  windedAt: number; // when stamina ran out (0: not winded)
  trail: { t: number; x: number; y: number }[]; // the last quarter second's positions
  selfAt: number; // down, using their own first aid since (server ms; 0: not)
  awayOut: number; // s away out on the land at night (D7: then down)
  fastSince: number; // going faster than a jog since (0: not)
  batSent: number;
  batAt: number;
  /** (plan 125 F6a) when the places with stickers were last looked at for them */
  stickAt?: number;
  out: boolean; // outside (counted for the night's budget)
}

interface SpotState {
  until: number; // empty until then (0: full)
  left?: LootItem[]; // what didn't fit last time (found first next time)
}
interface LootSave {
  spots: Record<string, SpotState>;
  night: number;
  people: number[];
  spent: Budget;
  drops: { id: string; item: string; n: number; loaded: number; x: number; y: number; at: number; level?: number }[];
  /** the day's caches (docs/plan/31-the-day.md): whose day, who's been out, what's left in each searched */
  cache?: { day: number; out: number[]; left: Record<string, LootItem[]> };
}

export interface SurvivalHooks {
  /** out of breath for longer than a message's lag: the allowance is a jog's */
  winded(sid: string): boolean;
  /** a roll's stamina: false (refuse it) while winded */
  roll(sid: string): boolean;
  /** the client says it's out of breath (its own count reached 0 a moment before ours) */
  breathless(sid: string): void;
  /** a strike (features/dark.ts): `n` off health; at nothing, they go down */
  hurt(sid: string, n: number, spare?: boolean): void;
  /** down (D7): crawling, no jumps, no shots */
  down(sid: string): boolean;
  /** what they carry, to change in place (features/arms.ts: rounds, flares); null until loaded */
  inventory(sid: string): Inventory | null;
  /** (plan 114) a loadout lent (the Strike Park's: its own guns while in its match) — their own put aside, kept
   *  as theirs (saved, never the lent one); null gives their own back */
  lend?(sid: string, inv: Inventory | null): void;
  /** …changed: sent to them and saved */
  changed(sid: string): void;
  /** (plan 126) items given (an animal skinned, an egg, a crate's food): put in the pack — `toHand` the left hand first —,
   *  sent and saved; what fitted */
  gift(sid: string, items: { id: string; n: number }[], toHand?: boolean): { id: string; n: number }[];
  /** an admin's (docs/plan/48-the-admin.md): health, breath and battery full; up again if down */
  heal(sid: string): void;
  /** (plan 88) something left lying (Vortex's tape where he fell): on `level`'s floor at (x, y); `owner` (a user):
   *  only theirs to take for a minute */
  drop(item: ItemId, n: number, x: number, y: number, level: number, loaded?: number, owner?: number): void;
  /** an admin's: something into their pockets (or, `drop`, on the ground where they stand);
   *  false: nothing went (unknown, or no room) */
  give(sid: string, item: string, n: number, drop?: boolean): boolean;
  /** (plan 146) got up where they lie with `hp` (cuffed while down: stood up by the officer) */
  lift?(sid: string, hp: number): void;
}

/** (plan 103) A board put in the left hand: what was there moved to a free pocket (or quick slot) first — false: no
 *  room for it, nothing moved. (Not addItem: a one-of-a-kind like the torch would go straight back to the hand.) */
function boardToHand(inv: Inventory, id: StackId): boolean {
  const was = inv.hand;
  inv.place ??= {};
  const place = inv.place;
  const wasAt = place[HAND_SLOT];
  let to = -1;
  if (was) {
    to = inv.pockets.indexOf(null);
    if (to < 0) {
      const q = inv.quick.findIndex((x, k) => x === null && fits(QUICK_SLOT + k, was.id));
      if (q < 0) return false;
      to = QUICK_SLOT + q;
    }
  }
  // (plan 125: what was in the hand keeps where it lay in the case — only its slot changes; the board needs room)
  if (was) {
    if (to < POCKETS) inv.pockets[to] = was;
    else inv.quick[to - QUICK_SLOT] = was;
    if (wasAt) place[to] = wasAt;
    else delete place[to]; // (none of its own: not one left there by a direct write)
  }
  inv.hand = { id, n: 1 };
  delete place[HAND_SLOT];
  const at = spotFor(inv, id);
  // (and it, if it lay nowhere — a lent or written inventory — somewhere too, after the board)
  const wasSpot = was && !wasAt && at ? spotFor({ ...inv, place: { ...place, [HAND_SLOT]: at } }, was.id, to) : null;
  if (!at || (was && !wasAt && !wasSpot)) {
    inv.hand = was;
    if (wasAt) place[HAND_SLOT] = wasAt;
    if (was) {
      if (to < POCKETS) inv.pockets[to] = null;
      else inv.quick[to - QUICK_SLOT] = null;
      delete place[to];
    }
    return false;
  }
  place[HAND_SLOT] = at;
  if (wasSpot) place[to] = wasSpot;
  return true;
}

/** (plan 123) how near an umbrella stand to take one (m, from its middle) */
const UMBRELLA_REACH = 1.8;
const offlineSurvivors = new Map<number, SurvivorRecord>();
/** The lobby locker's clock, ahead by `shift` ms (the tests' next day). */
export const kitClock = { shift: 0 };
/** The supply locker's dice for its rare AK (plan 79 F9a) — the tests fix them. */
export const lockerDice = { roll: Math.random };

// (plan 68: by a fire — within 3 m of a lit fireplace's hearth — warmed three times as fast)
const HEARTH_M = 3;
// (what burns: the fireplace, the wood stove; out of doors the fire pit and the patio heater)
const HEARTHS = new Set(["fireplace", "wood_stove", "fire_pit", "patio_heater", "outdoor_heater"]);
/** Where a fireplace's hearth is, in its floor's tiles: its front, its middle. */
function hearthOf(o: WorldObjectDef): { x: number; y: number } {
  const f = frameOf(o);
  const p = turnPoint(f, f.w, f.h, f.w / 2, f.h);
  return { x: p.x, y: p.z };
}

registerFeature((room: WorldRoom) => {
  let fires: { x: number; y: number; level: number }[] = [];
  let firesAt = 0;
  const people = new Map<number, Survivor>(); // by user id
  const hello = new Set<string>(); // sids whose chunk listens
  const ground = () => levelMap(room.map, 0);
  // a spot as the Grounds name it (x, z)
  const toB = (x: number, y: number) => ({ x, z: y });
  const onLand = (p: Player) => p.level === 0 && room.gridFor(p.uid, 0).onLand(p.x, p.y);
  const inside = (bx: number, bz: number) =>
    INSIDES.some((i) => bx >= i.b.x0 && bx < i.b.x1 && bz >= i.b.z0 && bz < i.b.z1);
  const of = (sid: string) => {
    const p = room.state.players.get(sid);
    return p ? people.get(p.uid) : undefined;
  };
  const clientOf = (sid: string) => room.clients.getById(sid) as WorldClient | undefined;

  // ── the people ─────────────────────────────────────────────────────────────
  const recordOf = (s: Survivor): SurvivorRecord => ({
    inventory: {
      hand: (s.own ?? s.inv).hand,
      quick: (s.own ?? s.inv).quick,
      pockets: (s.own ?? s.inv).pockets,
      // (plan 125: where each thing lies in the case, and what's at home)
      place: (s.own ?? s.inv).place ?? {},
      stash: (s.own ?? s.inv).stash ?? [],
    },
    vitals: { hp: s.v.hp, wm: s.v.wm, bat: s.v.bat },
    pages: (s.own ?? s.inv).pages,
    issued: s.issued,
    kitDay: s.kitDay >= 0 ? s.kitDay : null,
  });
  const save = async (s: Survivor, now = Date.now()) => {
    if (s.bot || !s.loaded) return;
    s.dirty = false;
    s.savedAt = now;
    const rec = recordOf(s);
    if (config.offline) {
      offlineSurvivors.set(s.uid, structuredClone(rec));
      return;
    }
    await api.saveSurvivor(s.uid, rec).catch((e) => console.warn("[survival] save", (e as Error).message));
  };
  const adopt = (s: Survivor, rec: SurvivorRecord | null) => {
    if (rec) {
      s.inv = cleanInventory({ ...rec.inventory, pages: rec.pages });
      const n = (x: unknown, d: number) => (Number.isFinite(Number(x)) ? Math.max(0, Math.min(100, Number(x))) : d);
      s.v.hp = n(rec.vitals?.hp, 100);
      // (saved while down — a restart, the line dropped — and being down isn't saved: back as if
      // woken, not standing at 0 where nothing can be done, nor done to them)
      if (s.v.hp <= 0) s.v.hp = DOWN.awakeHp;
      s.v.wm = n(rec.vitals?.wm, 100);
      s.v.bat = n(rec.vitals?.bat, 100);
      s.issued = !!rec.issued;
      s.kitDay = Number.isInteger(rec.kitDay) ? Number(rec.kitDay) : -1;
    }
    // (plan 87 F4a) a torch for everyone: someone new, or a save from before the left hand (no `hand` in it) — in the
    // left hand if it's free; one let go since is let go (the lockers give another)
    if ((!rec || rec.inventory?.hand === undefined) && giveTorch(s.inv)) s.dirty = true;
    s.loaded = true;
    sendPockets(s);
  };
  const sendPockets = (s: Survivor) => {
    for (const p of room.state.players.values()) {
      if (p.uid !== s.uid || !hello.has(p.sid)) continue;
      const c = clientOf(p.sid);
      if (c) room.send(c, "dark:pockets", { inv: s.inv, bat: Math.round(s.v.bat) });
      s.batSent = Math.round(s.v.bat);
    }
  };
  const changed = (s: Survivor) => {
    s.dirty = true;
    sendPockets(s);
    // (plan 85: what she holds and wears follows at once — a weapon moved to the pack is put away and off her back
    // now, not on arms' next sweep)
    for (const p of room.state.players.values()) if (p.uid === s.uid) wear(p, s.inv);
  };

  // ── the loot ───────────────────────────────────────────────────────────────
  const loot: LootSave = {
    spots: {},
    night: nightOf(Date.now()),
    people: [],
    spent: { r38: 0, shell: 0 },
    drops: [],
    cache: { day: dayOf(Date.now()), out: [], left: {} },
  };
  let lootDirty = false;
  let lootSavedAt = 0;
  {
    const saved = room.savedLoot as Partial<LootSave> | null;
    if (saved && typeof saved === "object") {
      for (const [id, st] of Object.entries(saved.spots ?? {}))
        if (lootSpot(id) && st && typeof st === "object")
          loot.spots[id] = {
            until: Number(st.until) || 0,
            left: Array.isArray(st.left) && st.left.length ? cleanItems(st.left) : undefined,
          };
      if (saved.night === loot.night) {
        loot.people = (saved.people ?? []).filter((u) => Number.isInteger(u));
        loot.spent = { r38: Number(saved.spent?.r38) || 0, shell: Number(saved.spent?.shell) || 0 };
      }
      const now = Date.now();
      // (the day's caches: what's been taken today, kept across a restart)
      if (saved.cache?.day === dayOf(now))
        loot.cache = {
          day: saved.cache.day,
          out: (saved.cache.out ?? []).filter((u) => Number.isInteger(u)),
          left: Object.fromEntries(
            Object.entries(saved.cache.left ?? {}).map(([k, v]) => [k, Array.isArray(v) ? cleanItems(v) : []]),
          ),
        };
      for (const d of saved.drops ?? []) {
        if (!(isStack(d.item) || isWeapon(d.item)) || now - d.at > DROP_MS) continue;
        putDrop(d.item, d.n, d.loaded, d.x, d.y, d.at, d.id, Number.isInteger(d.level) ? Number(d.level) : 0);
      }
    }
  }
  // (plan 88: one kept for someone — Vortex's tape for whoever hit him last — is theirs a minute, then anyone's)
  const mayTake = (d: Drop, p: Player) => !d.owner || d.owner === p.uid || Date.now() - d.at > 60_000;
  function putDrop(item: ItemId, n: number, loaded: number, x: number, y: number, at: number, id?: string, level = 0) {
    // (dropped in deep water: washed up on its nearest bank — plan 66)
    if (level === 0) {
      const b = toB(x, y);
      const bank = inDeepWater(b.x, b.z) ? bankNear(b.x, b.z) : null;
      if (bank) {
        x = bank.x;
        y = bank.z;
      }
    }
    const d = new Drop();
    d.id = id ?? `d${at.toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
    d.item = item;
    d.n = Math.max(1, Math.min(255, n | 0));
    d.loaded = Math.max(0, Math.min(255, loaded | 0));
    d.x = x;
    d.y = y;
    d.at = at;
    d.level = Math.max(0, Math.min(255, level | 0));
    room.state.drops.set(d.id, d);
    // (the oldest go first past the cap)
    const made = d;
    if (room.state.drops.size > MAX_DROPS) {
      const old = [...room.state.drops.values()].sort((a, b) => a.at - b.at)[0];
      room.state.drops.delete(old.id);
    }
    lootDirty = true;
    return made;
  }
  // ── the day's caches: the nests' (shared dark/nests.ts), laid out with them; what's taken kept ──
  let nestsOf: { day: number; edits: unknown; nests: Nest[] } | null = null;
  const todays = (day: number) => {
    // (God mode's places kept clear of nests taken out first, as the dark lays them: plan 127)
    const e = editsNow();
    if (nestsOf?.day !== day || nestsOf.edits !== e) {
      const places = nestPlacesOf(e);
      nestsOf = { day, edits: e, nests: dayNests(day).filter((n) => !keptClear(places, n.x, n.z)) };
    }
    return nestsOf.nests;
  };
  const cacheOf = (id: string): Cache | null => {
    const c = loot.cache;
    if (!c) return null;
    return (
      todays(c.day).find((n) => n.cache?.id === id)?.cache ?? room.dark?.nestCaches().find((k) => k.id === id) ?? null
    );
  };
  // the caches out today: the nests that are (the base and more as people go out), not emptied
  const cachesTick = (now: number) => {
    const day = dayOf(now);
    if (!loot.cache || loot.cache.day !== day) {
      loot.cache = { day, out: [], left: {} };
      lootDirty = true;
    }
    const c = loot.cache;
    const all = todays(day);
    const k = room.dark?.peaceful ? 0 : nestCount(all, c.out.length);
    const want = new Set<string>();
    const _g = ground();
    for (let i = 0; i < k; i++) {
      const cache = all[i].cache;
      if (!cache || c.left[cache.id]?.length === 0) continue;
      want.add(cache.id);
      if (room.state.caches.has(cache.id)) continue;
      const w = new CacheWire();
      w.id = cache.id;
      w.kind = cache.kind;
      w.x = cache.x;
      w.y = cache.z;
      room.state.caches.set(w.id, w);
    }
    // (plan 127: God mode's nests' and the far land's, as the dark makes them)
    for (const cache of room.dark?.peaceful ? [] : (room.dark?.nestCaches() ?? [])) {
      if (c.left[cache.id]?.length === 0) continue;
      want.add(cache.id);
      if (room.state.caches.has(cache.id)) continue;
      const w = new CacheWire();
      w.id = cache.id;
      w.kind = cache.kind;
      w.x = cache.x;
      w.y = cache.z;
      room.state.caches.set(w.id, w);
    }
    for (const id of [...room.state.caches.keys()]) if (!want.has(id)) room.state.caches.delete(id);
  };
  const budgetLeft = (): Budget => {
    const b = nightBudget(loot.people.length);
    return { r38: Math.max(0, b.r38 - loot.spent.r38), shell: Math.max(0, b.shell - loot.spent.shell) };
  };
  const newNight = (now: number) => {
    const n = nightOf(now);
    if (n === loot.night) return;
    loot.night = n;
    loot.people = [];
    loot.spent = { r38: 0, shell: 0 };
    lootDirty = true;
  };
  const saveLoot = (now = Date.now()) => {
    lootDirty = false;
    lootSavedAt = now;
    if (config.offline) return;
    // (plan 144: cash bundles never kept — their sums are the room's)
    loot.drops = [...room.state.drops.values()]
      .filter((d) => d.item !== "cash" && d.item !== "sack" && !isLoadDrop(d.item))
      .map((d) => ({
        id: d.id,
        item: d.item,
        n: d.n,
        loaded: d.loaded,
        x: d.x,
        y: d.y,
        at: d.at,
        level: d.level,
      }));
    void api.putLoot(loot).catch((e) => console.warn("[survival] loot save", (e as Error).message));
  };
  /** Into someone's pockets: what went in, what's left over. */
  const take = (s: Survivor, items: LootItem[]) => {
    const got: LootItem[] = [];
    const left: LootItem[] = [];
    for (const it of items) {
      if (isWeapon(it.id)) {
        // (plan 125: not carried but no room for it in the case — it stays as it is, rounds and all; a second of a
        // kind gives its rounds, below)
        if (!carries(s.inv, it.id)) {
          if (addItem(s.inv, it)) got.push(it);
          else left.push({ id: it.id, n: 1, loaded: it.loaded ?? 0 });
          continue;
        }
        const rest = addWeapon(s.inv, { id: it.id, loaded: it.loaded ?? 0 });
        if (!rest) {
          got.push(it);
          continue;
        }
        // one of a kind already carried: its rounds come to the pockets, the gun stays
        const rounds = (it.loaded ?? 0) - rest.loaded;
        if (rounds > 0) got.push({ id: WEAPONS[it.id].ammo, n: rounds });
        left.push({ id: it.id, n: 1, loaded: rest.loaded });
        continue;
      }
      const n = addItem(s.inv, it);
      if (n) got.push({ id: it.id, n });
      if (n < it.n) left.push({ id: it.id, n: it.n - n });
    }
    return { got, left };
  };
  const found = (
    s: Survivor,
    sid: string,
    spot: string,
    got: LootItem[],
    full: boolean,
    gone = false,
    later = false,
  ) => {
    const p = room.state.players.get(sid);
    if (got.length && p) {
      p.held = ""; // (picking something up puts the mug down)
      p.heldAt = 0;
    }
    const c = clientOf(sid);
    if (c) room.send(c, "dark:found", { spot, got, full, ...(gone ? { gone } : {}), ...(later ? { later } : {}) });
    if (got.length) changed(s);
  };
  // (a loot spot on the ground: in three dimensions — shared reach.ts)
  const near = (p: Player, x: number, z: number) => {
    const b = toB(p.x, p.y);
    const at = { x: p.x + (x - b.x), y: p.y + (z - b.z) };
    return Math.hypot(b.x - x, b.z - z, room.upOff(p, at, 1)) <= LOOT_REACH;
  };
  const ready = (client: WorldClient) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    if (!p || !s?.loaded || p.busy || p.act || p.a === ANIM.sit || p.downAt) return null;
    return { p, s };
  };

  room.on("dark:hello", (client) => {
    hello.add(client.sessionId);
    const s = of(client.sessionId);
    if (s?.loaded) sendPockets(s);
  });
  room.on("dark:loot", (client, m) => {
    const r = ready(client);
    const id = String(m?.spot ?? "");
    if (!r) return;
    const { p, s } = r;
    const now = Date.now();
    // a supply locker (put anywhere in build mode): a kit a day (what fits; the day's taken if
    // anything was) — on its floor
    if (id.startsWith(KIT_SPOT)) {
      const o = room.state.objects.get(id.slice(KIT_SPOT.length));
      if (o?.kind !== "locker" || objLevel(fromSchema(o), room.map) !== p.level) return;
      // (plan 146: the police station's own lockers hold the taser, not the dark's kit)
      if (o.id.startsWith(`sp-${STATION.key}-`)) return;
      const f = lockerFront(o);
      if (room.reach3(p, fromSchema(o), Math.hypot(p.x - f.x, p.y - f.y), f) > LOOT_REACH) return;
      const day = dayOf(now + kitClock.shift);
      if (s.kitDay === day) return found(s, client.sessionId, id, [], false, false, true);
      // (plan 85: one carried anywhere — equipped or in the pack — counts)
      // (plan 125: one left at home counts as carried)
      const atHomeToo = (id: string) => (s.inv.stash ?? []).some((x) => x.id === id);
      const gun = !carries(s.inv, "revolver") && !atHomeToo("revolver");
      const kit: LootItem[] = [
        ...(gun ? [{ id: "revolver" as const, n: 1, loaded: s.issued ? 0 : WEAPONS.revolver.mag }] : []),
        // (plan 87 F4a: a torch for one who carries none)
        ...(count(s.inv, "torch") < 1 && !atHomeToo("torch") ? [{ id: "torch" as const, n: 1 }] : []),
        ...LOCKER_KIT,
        // (some days the AK, or its rounds: plan 79 F9a)
        ...lockerAk(() => lockerDice.roll(), carries(s.inv, "ak47")),
      ];
      const { got, left } = take(s, kit);
      if (!got.length) return found(s, client.sessionId, id, [], true);
      s.kitDay = day;
      if (gun && got.some((g) => g.id === "revolver")) s.issued = true;
      found(s, client.sessionId, id, got, left.length > 0);
      // (saved now: a restart mustn't hand out a second)
      void save(s);
      return;
    }
    // (the rest are all on the ground floor: the Grounds' — or a town building's ground storey, plan 112)
    if (p.level !== 0 && spaceFloor(p.level)?.storey !== 0) return;
    if (id === "locker") {
      if (!near(p, LOCKER.x, LOCKER.z)) return;
      // (the revolver for one who carries none; plan 87 F4a: a torch too)
      // (plan 125: one left at home counts — else stash it, take another, again)
      const home = (id: string) => (s.inv.stash ?? []).some((x) => x.id === id);
      const kit: LootItem[] = [
        ...(carries(s.inv, "revolver") || home("revolver")
          ? []
          : [{ id: "revolver" as const, n: 1, loaded: s.issued ? 0 : WEAPONS.revolver.mag }]),
        ...(count(s.inv, "torch") < 1 && !home("torch") ? [{ id: "torch" as const, n: 1 }] : []),
      ];
      if (!kit.length) return found(s, client.sessionId, id, [], false, true);
      const { got } = take(s, kit);
      if (got.some((g) => g.id === "revolver")) s.issued = true;
      return found(s, client.sessionId, id, got, got.length < kit.length);
    }
    // a cache in a day's nest: what's in it (or what's left), once
    if (id.startsWith("cache-")) {
      const w = room.state.caches.get(id);
      const cache = cacheOf(id);
      if (!w || !cache || !loot.cache) return;
      const b = toB(w.x, w.y);
      if (!near(p, b.x, b.z)) return;
      const { got, left } = take(s, loot.cache.left[id] ?? cache.items);
      loot.cache.left[id] = left;
      if (!left.length) room.state.caches.delete(id);
      lootDirty = true;
      return found(s, client.sessionId, id, got, left.length > 0);
    }
    const spot = lootSpot(id);
    if (!spot || !near(p, spot.x, spot.z)) return;
    newNight(now);
    loot.spots[id] ??= { until: 0 };
    const st = loot.spots[id];
    if (st.until > now) return found(s, client.sessionId, id, [], false, true);
    let items = st.left;
    if (!items) {
      const b = budgetLeft();
      const was = { ...b };
      items = rollLoot(spot.place, Math.random, b);
      loot.spent.r38 += was.r38 - b.r38;
      loot.spent.shell += was.shell - b.shell;
    }
    const { got, left } = take(s, items);
    if (left.length) st.left = left;
    else {
      const min = REFILL_MIN[spot.place] * (0.75 + Math.random() * 0.5);
      st.until = now + (FAST ? min * 100 : min * 60_000);
      st.left = undefined;
    }
    lootDirty = true;
    found(s, client.sessionId, id, got, left.length > 0);
  });
  room.on("dark:pick", (client, m) => {
    const r = ready(client);
    const d = room.state.drops.get(String(m?.id ?? ""));
    if (!r || !d || d.level !== r.p.level) return;
    if (Math.hypot(r.p.x - d.x, r.p.y - d.y, room.upOff(r.p, d, 0.3)) > LOOT_REACH) return;
    // (plan 144: a cash bundle — money's, never the case's)
    if (d.item === "cash") {
      room.money?.pick(client, r.p, d);
      return;
    }
    // (plan 170 phase 6: a dropped sack — the criminal's feature's, never the case's)
    if (d.item === "sack") {
      room.crime?.pick(client, r.p, d);
      return;
    }
    // (plan 145: a Transport load set down, spilled — the job's, never the case's)
    if (isLoadDrop(d.item)) {
      room.transport?.pick(client, r.p, d);
      return;
    }
    if (!mayTake(d, r.p)) {
      room.send(client, "toast", { text: "It's theirs — for a minute.", tone: "warn" });
      return;
    }
    const item = d.item as ItemId;
    // (into the slot it was dragged to, if it was and it fits there: the inventory's — a weapon into an empty quick
    // slot or pocket, plan 85)
    const slot = Number(m?.slot);
    const at = slotAt(r.s.inv, slot);
    const into = at !== undefined && (isStack(item) || (isWeapon(item) && !carries(r.s.inv, item) && at === null));
    let got: LootItem[];
    let left: LootItem[];
    // (plan 125 F14a) laid in the case where it was put
    const laid = Array.isArray(m?.at) ? ([Number(m.at[0]), Number(m.at[1]), m.at[2] ? 1 : 0] as const) : null;
    if (laid && !into) {
      const all = isWeapon(item) ? 1 : d.n;
      const n = addItemAt(r.s.inv, { id: item, n: d.n, loaded: d.loaded }, [laid[0], laid[1], laid[2]]);
      got = n ? [isWeapon(item) ? { id: item, n: 1, loaded: d.loaded } : { id: item, n }] : [];
      left = n < all ? [{ id: item, n: all - n, loaded: d.loaded }] : [];
    } else if (into) {
      const n = addItemTo(r.s.inv, slot, { id: item, n: d.n, loaded: d.loaded });
      const all = isWeapon(item) ? 1 : d.n;
      got = n ? [isWeapon(item) ? { id: item, n: 1, loaded: d.loaded } : { id: item, n }] : [];
      left = n < all ? [{ id: item, n: all - n, loaded: d.loaded }] : [];
    } else ({ got, left } = take(r.s, [{ id: item, n: d.n, loaded: d.loaded }]));
    if (!left.length) room.state.drops.delete(d.id);
    else {
      d.n = left[0].n;
      d.loaded = left[0].loaded ?? 0;
    }
    lootDirty = true;
    found(r.s, client.sessionId, d.id, got, left.length > 0);
  });
  // a drag in the inventory: any slot to any — a weapon into a pocket too, put away if it was in her hand (plan 85:
  // shared moveSlot; `changed` sets what she holds and wears)
  room.on("dark:move", (client, m) => {
    const s = of(client.sessionId);
    if (s?.loaded && moveSlot(s.inv, Number(m?.from), Number(m?.to))) changed(s);
  });
  // (plan 125 F5a) moved or turned within the case: where it fits
  room.on("dark:place", (client, m) => {
    const s = of(client.sessionId);
    if (s?.loaded && placeSlot(s.inv, Number(m?.slot), [Number(m?.x), Number(m?.y), m?.r ? 1 : 0])) changed(s);
  });
  // (plan 125 F17a) the stash at home — in your own room, or by the lobby's locker: a thing taken back (laid at `at`
  // in the case if it was put there, else where it fits), or one left there
  const atHome = (p: Player) => {
    const a = areaAt(room.levelMap(p.level), p.x, p.y);
    if (a && a.ownerId === p.uid && a.kind !== "booth") return true;
    return p.level === 0 && near(p, LOCKER.x, LOCKER.z);
  };
  const notHome = (client: WorldClient) =>
    room.send(client, "toast", { text: "At home only — your own room, or the lobby's locker.", tone: "warn" });
  room.on("dark:unstash", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = of(client.sessionId);
    if (!p || !s?.loaded || s.own || p.busy || p.downAt) return;
    const i = Number(m?.i);
    const it = Number.isInteger(i) ? s.inv.stash?.[i] : undefined;
    // (the thing the client saw there: two quick drags mustn't take the next one after the first's gone)
    if (!it || (m?.id !== undefined && m.id !== it.id)) return;
    if (!atHome(p)) return notHome(client);
    const all = "loaded" in it ? 1 : it.n;
    const one = { id: it.id, n: all, loaded: "loaded" in it ? it.loaded : undefined };
    const n = Array.isArray(m?.at)
      ? addItemAt(s.inv, one, [Number(m.at[0]), Number(m.at[1]), m.at[2] ? 1 : 0])
      : addItem(s.inv, one);
    if (!n) return room.send(client, "toast", { text: "No room in the case.", tone: "warn" });
    const stash = s.inv.stash ?? [];
    if (n >= all) stash.splice(i, 1);
    else (it as { n: number }).n -= n;
    changed(s);
  });
  room.on("dark:stash", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = of(client.sessionId);
    if (!p || !s?.loaded || s.own || p.busy || p.downAt) return;
    if (!atHome(p)) return notHome(client);
    if ((s.inv.stash?.length ?? 0) >= STASH_MAX) return;
    const it = removeSlot(s.inv, Number(m?.slot));
    if (!it) return;
    s.inv.stash = [...(s.inv.stash ?? []), it];
    changed(s);
  });
  // (plan 86) a stack split: `n` of it (half if none) into another slot — empty, or the same stack with room
  room.on("dark:split", (client, m) => {
    const s = of(client.sessionId);
    const n = m?.n === undefined ? undefined : Number(m.n);
    if (s?.loaded && splitSlot(s.inv, Number(m?.from), Number(m?.to), n)) changed(s);
  });
  // (plan 86) the pack put in order — the quick slots left as they are
  room.on("dark:organize", (client) => {
    const s = of(client.sessionId);
    if (s?.loaded && organize(s.inv)) changed(s);
  });
  // (plan 86) Take all: everything on the ground in reach, the nearest first — as many picks, one notice
  room.on("dark:takeAll", (client) => {
    const r = ready(client);
    if (!r) return;
    const { p, s } = r;
    const reach = (d: Drop) => Math.hypot(p.x - d.x, p.y - d.y, room.upOff(p, d, 0.3));
    const lying = [...room.state.drops.values()]
      .filter(
        (d) =>
          d.level === p.level &&
          reach(d) <= LOOT_REACH &&
          mayTake(d, p) &&
          d.item !== "cash" &&
          d.item !== "sack" &&
          !isLoadDrop(d.item),
      )
      .sort((a, b) => reach(a) - reach(b));
    // (plan 144: cash lying here too — the money's)
    for (const d of [...room.state.drops.values()])
      if (d.item === "cash" && d.level === p.level && reach(d) <= LOOT_REACH) room.money?.pick(client, p, d);
    if (!lying.length) return;
    const got: LootItem[] = [];
    let full = false;
    for (const d of lying) {
      const one = take(s, [{ id: d.item as ItemId, n: d.n, loaded: d.loaded }]);
      for (const g of one.got) {
        const same = !isWeapon(g.id) && got.find((x) => x.id === g.id);
        if (same) same.n += g.n;
        else got.push({ ...g });
      }
      if (!one.left.length) room.state.drops.delete(d.id);
      else {
        full = true;
        d.n = one.left[0].n;
        d.loaded = one.left[0].loaded ?? 0;
      }
    }
    lootDirty = true;
    found(s, client.sessionId, "ground", got, full);
  });
  room.on("dark:use", (client, m) => {
    const s = of(client.sessionId);
    const slot = Number(m?.slot);
    if (!s?.loaded || !Number.isInteger(slot)) return;
    const used = consume(s.inv, slot, USABLE);
    if (used === "aid") s.v.hp = 100;
    if (used === "battery") s.v.bat = 100;
    if (used) ate(s, used);
    if (used) changed(s);
  });
  // (plan 126 F6c) what's eaten: health and warmth (raw meat: sick)
  function ate(s: Survivor, id: StackId) {
    const e = EATEN[id];
    if (!e) return;
    s.v.hp = Math.max(1, Math.min(100, s.v.hp + e.hp));
    s.v.wm = Math.max(0, Math.min(100, s.v.wm + e.wm));
  }
  const byFire = (p: Player) => fires.some((f) => f.level === p.level && Math.hypot(p.x - f.x, p.y - f.y) < HEARTH_M);
  // (plan 126 F6c) raw meat and fish cooked at a fire: the whole stack in the slot
  room.on("dark:cook", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    const slot = Number(m?.slot);
    if (!p || !s?.loaded || !Number.isInteger(slot)) return;
    if (!byFire(p)) return room.send(client, "animal:did", { id: "", act: "cook", ok: false, why: "fire" });
    const it = slotAt(s.inv, slot);
    const st = it && "n" in it ? it : null;
    const to = st ? COOKS[st.id] : undefined;
    if (!st || !to) return;
    // (cooked where it lies — the same box in the case, the left hand too: nothing raw taken that isn't given back
    // cooked, a full pack or not)
    const n = Math.min(st.n, STACKS[to]);
    st.id = to;
    st.n = n;
    found(s, client.sessionId, "fire", [{ id: to, n }], false);
  });
  // (plan 126 phase 8) warm clothes made from hides at a workbench (the barn's, any built one)
  room.on("dark:craft", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    const what = String(m?.what ?? "");
    if (!p || !s?.loaded || !isStack(what) || !CRAFTS[what]) return;
    let bench = Math.hypot(p.x - 444, p.y + 311) < 14 && p.level === 0; // (the barn's, by its doors: 440…464, −320…−302)
    for (const o of room.state.objects.values())
      if (!bench && o.kind === "workbench" && objLevel(fromSchema(o), room.map) === p.level) {
        const [mx, my] = thingMiddle(fromSchema(o));
        if (Math.hypot(mx - p.x, my - p.y) < 2.5) bench = true;
      }
    if (!bench) return room.send(client, "animal:did", { id: "", act: "craft", ok: false, why: "bench" });
    if (!craft(s.inv, what)) return room.send(client, "animal:did", { id: "", act: "craft", ok: false, why: "short" });
    found(s, client.sessionId, "workbench", [{ id: what, n: 1 }], false);
  });
  // (plan 87) the left hand's use — key 1: the torch on or off (`on`, else switched); a first aid or a battery used;
  // a flare lit and held up (F3b: one at a time — arms:flare throws it, still burning)
  room.on("dark:hand", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    const it = s?.inv.hand;
    if (!p || !s?.loaded || !it || p.downAt) return;
    if (it.id === "torch") {
      p.torch = typeof m?.on === "boolean" ? m.on : !p.torch;
      return;
    }
    if (it.id === "flare") {
      if ([...room.state.flares.values()].some((f) => f.held === client.sessionId)) return;
      if (consume(s.inv, HAND_SLOT, ["flare"]) !== "flare") return;
      room.dark?.light(p.x, p.y, 0, p.level, Date.now(), { held: client.sessionId });
      changed(s);
      return;
    }
    const used = consume(s.inv, HAND_SLOT, USABLE);
    if (used === "aid") s.v.hp = 100;
    if (used === "battery") s.v.bat = 100;
    if (used) ate(s, used);
    if (used) changed(s);
  });
  // ── down, up, awake (D7) ─────────────────────────────────────────────────
  // down: crawling, bleeding out; the shadowed leave them alone (features/dark.ts: hp 0)
  function goDown(p: Player, s: Survivor) {
    s.v.hp = 0;
    p.hp = 0;
    p.downAt = Date.now();
    p.revBy = "";
    p.revAt = 0;
    p.gun = "";
    s.selfAt = 0;
    s.dirty = true;
    // (plan 144 F3a) a share of the cash on them falls where they lie
    room.money?.down(p);
    room.law?.downed(p);
  }
  function stopRevive(p: Player) {
    p.revBy = "";
    p.revAt = 0;
  }
  function getUp(p: Player, s: Survivor, hp: number) {
    p.downAt = 0;
    stopRevive(p);
    s.selfAt = 0;
    s.v.hp = hp;
    s.c.sinceHurt = 0;
    p.hp = vitalByte(hp);
    s.dirty = true;
  }
  // nobody came: at the clinic (plan 144 F8a — its fee only when an admin turned it on), 50 health, warm — what they
  // carried, kept
  function awake(p: Player, s: Survivor) {
    getUp(p, s, DOWN.awakeHp);
    s.v.wm = 100;
    p.wm = 100;
    s.awayOut = 0;
    const c = clientOf(p.sid);
    // (plan 150: the fee said on waking — what they have of it)
    const fee = room.economy.costs.clinic;
    const w = fee.on && fee.fee > 0 && !p.bot ? room.money?.wallet(p.uid) : null;
    const due = w ? Math.min(fee.fee, w.cash + w.bank) : 0;
    if (c) {
      room.send(c, "dark:awake", due > 0 ? { fee: due } : {}); // (first: the move's snap that follows is no put-back)
      room.moveTo(c, p, room.clinicSpot(p));
    }
    room.law?.woke(p);
    if (due > 0) void room.money?.charge(p.uid, due, "clinic");
  }
  // someone holding to get them up: within reach, on their own feet
  room.on("dark:revive", (client, m) => {
    const me = room.state.players.get(client.sessionId);
    const p = room.state.players.get(String(m?.sid ?? ""));
    if (!me || !p || !p.downAt) return;
    if (!m?.on) {
      if (p.revBy === client.sessionId) stopRevive(p);
      return;
    }
    // (body to body: shared reach.ts — down on the ground, reached from beside them, not from above)
    if (me.downAt || me.level !== p.level || between(me, p) > DOWN.reach || p.revBy) return;
    p.revBy = client.sessionId;
    p.revAt = Date.now();
  });
  // their own first aid, down: 5 s held
  room.on("dark:selfaid", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    if (!p || !s?.loaded || !p.downAt) return;
    s.selfAt = m?.on && count(s.inv, "aid") > 0 ? Date.now() : 0;
  });
  // (plan 103 F10a) a board borrowed from a park's rack: the variant asked for, into the pack (as found: its slip) —
  // only by a rack (shared skate/racks), and not a third (two carried, the pack, at hand and the left hand together)
  room.on("skate:take", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    const v = m?.variant;
    if (!p || !s?.loaded || p.busy || p.downAt || !(BOARD_VARIANTS as readonly unknown[]).includes(v)) return;
    const rack = rackNear(p.x, p.y, p.z);
    if (!rack) return;
    const carried = BOARD_ITEMS.reduce((n, id) => n + count(s.inv, id as StackId), 0);
    if (carried >= BOARDS_MAX) return room.send(client, "skate:no", { why: "many" });
    const id = boardItem(v as BoardVariant) as StackId;
    // (plan 103: into the left hand — key 1 rides it —, what was there to the pack; no room, the board to the pack)
    const n = boardToHand(s.inv, id) ? 1 : addStack(s.inv, id, 1);
    found(s, client.sessionId, `rack:${rack.id}`, n ? [{ id, n }] : [], !n);
  });
  // (plan 123 F9a) an umbrella from an umbrella stand within reach: into the left hand (key 1), what was there to the
  // pack — one carried at most
  room.on("umbrella:take", (client) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    if (!p || !s?.loaded || p.busy || p.downAt || count(s.inv, "umbrella") >= 1) return;
    let stand = "";
    for (const o of room.state.objects.values())
      if (o.kind === "umbrella_stand" && objLevel(fromSchema(o), room.map) === p.level) {
        const [mx, my] = thingMiddle(fromSchema(o));
        if (Math.hypot(mx - p.x, my - p.y) <= UMBRELLA_REACH) stand = o.id;
      }
    if (!stand) return;
    const n = boardToHand(s.inv, "umbrella") ? 1 : addStack(s.inv, "umbrella", 1);
    found(s, client.sessionId, `stand:${stand}`, n ? [{ id: "umbrella", n }] : [], !n);
  });
  room.on("mod:down", (client) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    if (p?.admin && s && !p.downAt) goDown(p, s);
  });

  room.on("mod:refill", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    if (!p?.admin || !s) return;
    Object.assign(s.v, FULL_VITALS);
    s.c.winded = false;
    s.windedAt = 0;
    if (p.downAt) getUp(p, s, 100); // (and up, if down)
    // (or set: health, warmth — to see the HUD at a level)
    const lvl = (x: unknown) => Math.max(1, Math.min(100, Number(x)));
    if (m?.hp !== undefined && Number.isFinite(Number(m.hp))) s.v.hp = lvl(m.hp);
    if (m?.wm !== undefined && Number.isFinite(Number(m.wm))) s.v.wm = lvl(m.wm);
    // (plan 87) the torch in the left hand — ready to light by 1 (given if none; the hand's thing to the pack)
    torchToHand(s.inv);
    // `kit`: armed for trying the fight — both guns loaded (quick 1 and 2; what was there put away),
    // rounds, shells, flares, first aid, a battery; `ak` too: the AK in quick 3, its rounds in a pocket
    // (plan 79 phase 5); `sniper`: the sniper in quick 4, its .308 (phase 6 — with both, the battery
    // doesn't fit); `daybreak`: the Daybreak there instead, three cells (phase 7: Spawn's only)
    // (plan 93 S6) `chains`: a set of snow chains in the pack
    if (m?.chains) addStack(s.inv, "chains", Math.max(1, Math.min(4, Number(m.chains) || 4)));
    // (plan 93 S7) `tools`: a wrench and a tow rope
    if (m?.tools) {
      if (count(s.inv, "wrench") < 1) addStack(s.inv, "wrench", 1);
      if (count(s.inv, "towrope") < 1) addStack(s.inv, "towrope", 1);
    }
    if (m?.kit) {
      const was = s.inv.quick.filter((it): it is Stack => !!it && isStack(it.id));
      s.inv.quick = [
        { id: "revolver", loaded: WEAPONS.revolver.mag },
        { id: "shotgun", loaded: WEAPONS.shotgun.mag },
        m.ak ? { id: "ak47", loaded: WEAPONS.ak47.mag } : null,
        m.sniper
          ? { id: "sniper", loaded: WEAPONS.sniper.mag }
          : m.daybreak
            ? { id: "daybreak", loaded: WEAPONS.daybreak.mag }
            : null,
      ];
      const kit = [
        ["r38", 24],
        ["shell", 12],
        ...(m.ak ? ([["r762", 60]] as const) : []),
        ...(m.sniper ? ([["r308", 15]] as const) : []),
        ...(m.daybreak ? ([["cell", 3]] as const) : []),
        ["flare", 3],
        ["aid", 1],
        ["battery", 1],
      ] as const;
      // (the kit's own kinds out of the pockets and laid in again, whole — a stray single shell mustn't
      // keep the rifle's rounds out; what else is carried stays; its guns out of the pack too — plan 85: one of
      // a kind)
      const ids = new Set<string>(kit.map(([id]) => id));
      for (const it of s.inv.quick) if (it) ids.add(it.id);
      s.inv.pockets = s.inv.pockets.map((it) => (it && ids.has(it.id) ? null : it));
      for (const it of was) if (!ids.has(it.id)) addStack(s.inv, it.id, it.n);
      for (const [id, n] of kit) addStack(s.inv, id, n);
      // (plan 87: a torch, if none)
      giveTorch(s.inv);
    }
    // (plan 125: the guns written straight into the hands lie nowhere yet, or where something else did — the case
    // settled again; what has no room is put down where the admin stands)
    for (const it of settle(s.inv))
      putDrop(it.id, "n" in it ? it.n : 1, "loaded" in it ? it.loaded : 0, p.x, p.y, Date.now(), undefined, p.level);
    changed(s);
  });
  room.on("dark:drop", (client, m) => {
    const p = room.state.players.get(client.sessionId);
    const s = p && people.get(p.uid);
    const slot = Number(m?.slot);
    // (onto the snow, or the floor they're on: anywhere, the office too)
    if (!p || !s?.loaded || !Number.isInteger(slot) || p.busy || p.downAt) return;
    // (plan 86: `n` of a stack — the menu's Drop 1 — or all of it)
    const it = m?.n === undefined ? removeSlot(s.inv, slot) : takeSlot(s.inv, slot, Number(m.n));
    if (!it) return;
    putDrop(it.id, "n" in it ? it.n : 1, "loaded" in it ? it.loaded : 0, p.x, p.y, Date.now(), undefined, p.level);
    changed(s);
  });

  room.survival = {
    lift(sid, hp) {
      const p = room.state.players.get(sid);
      const s = p && people.get(p.uid);
      if (p && s && p.downAt) getUp(p, s, Math.max(1, Math.min(100, hp)));
    },
    heal(sid) {
      const p = room.state.players.get(sid);
      const s = p && people.get(p.uid);
      if (!p || !s) return;
      Object.assign(s.v, FULL_VITALS);
      s.c.winded = false;
      s.windedAt = 0;
      if (p.downAt) getUp(p, s, 100);
      p.hp = vitalByte(s.v.hp);
      changed(s);
    },
    drop(item, n, x, y, level, loaded = 0, owner = 0) {
      const d = putDrop(item, n, loaded, x, y, Date.now(), undefined, level);
      if (d) d.owner = owner;
    },
    give(sid, item, n, drop) {
      const p = room.state.players.get(sid);
      const s = p && people.get(p.uid);
      if (!p || !s?.loaded || !(isStack(item) || isWeapon(item))) return false;
      const many = isWeapon(item) ? 1 : Math.max(1, Math.min(99, Math.floor(n) || 1));
      const loaded = isWeapon(item) ? WEAPONS[item].mag : 0;
      if (drop) {
        putDrop(item, many, loaded, p.x, p.y, Date.now(), undefined, p.level);
        return true;
      }
      // (plan 103: a board into the left hand — key 1 rides it at once —, what was there to the pack)
      if (isBoardItem(item) && boardToHand(s.inv, item as StackId)) {
        changed(s);
        return true;
      }
      // (addItem says how many it took — 0: no room; it was read as how many were left, so a give that
      // fitted said it hadn't and its owner was never told: plan 79 phase 8)
      const took = addItem(s.inv, { id: item, n: many, loaded });
      if (took <= 0) return false;
      changed(s);
      return true;
    },
    winded(sid) {
      const s = of(sid);
      return !!s && s.c.winded && s.windedAt > 0 && Date.now() - s.windedAt > WINDED_GRACE_MS;
    },
    roll(sid) {
      const p = room.state.players.get(sid);
      const s = p && people.get(p.uid);
      if (!p || !s) return true;
      // (a moment's grace, as for the sprint: the client's own stamina may be a message ahead)
      if (s.c.winded && Date.now() - s.windedAt <= WINDED_GRACE_MS) return true;
      const ok = spendRoll(s.v, s.c, onLand(p));
      if (s.c.winded && !s.windedAt) s.windedAt = Date.now();
      return ok;
    },
    hurt(sid, n, spare) {
      // (plan 114: in the Strike Park's match, a hit is the match's — features/strike.ts — never a down)
      if (room.strike?.claims(sid)) return;
      const p = room.state.players.get(sid);
      const s = p && people.get(p.uid);
      // (an admin who's unhurt: nothing — docs/plan/48-the-admin.md)
      if (!p || !s || p.downAt || (p.admin && hasPower(p.powers, "unhurt"))) return;
      room.fightAt.set(sid, Date.now());
      // (plan 88: `spare` — hurt, never down: Vortex's act II)
      if (spare) n = Math.min(n, Math.max(0, s.v.hp - 1));
      hurt(s.v, s.c, n);
      p.hp = vitalByte(s.v.hp);
      s.dirty = true;
      // (struck while getting someone up, or using first aid: that stops)
      for (const q of room.state.players.values()) if (q.revBy === sid) stopRevive(q);
      if (s.v.hp <= 0) goDown(p, s);
    },
    down(sid) {
      return !!room.state.players.get(sid)?.downAt;
    },
    inventory(sid) {
      const s = of(sid);
      return s?.loaded ? s.inv : null;
    },
    lend(sid, inv) {
      const s = of(sid);
      if (!s?.loaded) return;
      if (inv) {
        if (!s.own) s.own = s.inv;
        s.inv = { ...inv, pages: s.own.pages };
      } else if (s.own) {
        s.inv = s.own;
        s.own = undefined;
      } else return;
      const p = room.state.players.get(sid);
      if (p) {
        // (the gun in the hand put away: the next one's drawn from what's lent)
        p.gun = "";
        wear(p, s.inv);
      }
      const c = clientOf(sid);
      if (c) room.send(c, "dark:pockets", { inv: s.inv, bat: Math.round(s.v.bat) });
    },
    changed(sid) {
      const s = of(sid);
      if (s) changed(s);
    },
    gift(sid: string, items: { id: string; n: number }[], toHand?: boolean) {
      const s = of(sid);
      if (!s?.loaded) return [];
      const got: { id: string; n: number }[] = [];
      for (const it of items) {
        if (!isStack(it.id) || it.n < 1) continue;
        let n = 0;
        if (toHand && s.inv.hand?.id !== it.id && boardToHand(s.inv, it.id)) {
          // (into the left hand — what was there to the pack —, a handful)
          n = Math.min(it.n, STACKS[it.id]);
          s.inv.hand = { id: it.id, n };
        } else if (toHand && s.inv.hand?.id === it.id) n = addItemTo(s.inv, HAND_SLOT, { id: it.id, n: it.n });
        else n = addItem(s.inv, { id: it.id, n: it.n });
        if (n > 0) got.push({ id: it.id, n });
      }
      if (got.length) changed(s);
      return got;
    },
    breathless(sid) {
      const s = of(sid);
      if (!s || s.c.winded) return;
      s.c.winded = true;
      s.windedAt = Date.now();
    },
  } satisfies SurvivalHooks;

  // ── each tick ──────────────────────────────────────────────────────────────
  let sweptAt = 0;
  return {
    join(client, p) {
      hello.delete(client.sessionId);
      let s = people.get(p.uid);
      if (!s) {
        s = {
          uid: p.uid,
          bot: p.bot,
          v: { ...FULL_VITALS },
          c: freshClock(),
          inv: emptyInventory(),
          issued: false,
          kitDay: -1,
          loaded: p.bot,
          dirty: false,
          savedAt: Date.now(),
          windedAt: 0,
          trail: [],
          selfAt: 0,
          awayOut: 0,
          fastSince: 0,
          batSent: -1,
          batAt: 0,
          out: false,
        };
        people.set(p.uid, s);
        const me = s;
        // (plan 87 F4a: a torch for everyone — a bot too, never saved)
        if (p.bot) giveTorch(s.inv);
        if (!p.bot) {
          if (config.offline) adopt(me, offlineSurvivors.get(p.uid) ?? null);
          else
            void api
              .survivor(p.uid)
              .then((r) => people.get(p.uid) === me && adopt(me, r.survivor))
              .catch((e) => {
                // (no record to be had: carry on with nothing, but don't overwrite what's saved)
                console.warn("[survival] load", (e as Error).message);
              });
        }
      }
      p.hp = vitalByte(s.v.hp);
      p.st = vitalByte(s.v.st);
      p.wm = vitalByte(s.v.wm);
    },
    back(client) {
      hello.delete(client.sessionId);
    },
    leave(client, p) {
      hello.delete(client.sessionId);
      const s = people.get(p.uid);
      if (!s) return;
      // (another tab of theirs still here: keep it)
      if ([...room.state.players.values()].some((q) => q.uid === p.uid && q.sid !== p.sid)) return;
      void save(s);
      people.delete(p.uid);
    },
    tick(dt, now) {
      const g = ground();
      // the fires burning (plan 68: a fireplace not switched off), looked for once a second
      if (now - firesAt > 1000) {
        firesAt = now;
        fires = [];
        for (const o of room.state.objects.values())
          if (HEARTHS.has(o.kind)) {
            const d = fromSchema(o);
            if (d.props?.on !== false) fires.push({ ...hearthOf(d), level: objLevel(d, room.map) });
          }
      }
      const hour = room.state.hour;
      const night = nightness(hour);
      const dark = blackoutAt(now, hour);
      // one body a person: another tab of theirs, or the one kept for a reconnection, shares
      // their vitals — settled once a tick, through the newest, the rest shown the same
      const newest = new Map<number, Player>();
      for (const p of room.state.players.values()) newest.set(p.uid, p);
      for (const p of room.state.players.values()) {
        const s = people.get(p.uid);
        if (!s) continue;
        if (newest.get(p.uid) !== p) {
          p.hp = vitalByte(s.v.hp);
          p.st = vitalByte(s.v.st);
          p.wm = vitalByte(s.v.wm);
          p.focused = false;
          continue;
        }
        // (at nothing and not down — however it came about: down)
        if (!p.downAt && s.loaded && s.v.hp <= 0) goDown(p, s);
        // (plan 125 F6a) a place with a sticker, the first time on its land: a sticker for the case's lid (a page)
        if (s.loaded && !s.bot && p.level === 0 && now - (s.stickAt ?? 0) > 1000) {
          s.stickAt = now;
          const st = stickerAt(p.x, p.y);
          const pages = (s.own ?? s.inv).pages;
          const page = st ? `${STICKER_PAGE}${st.key}` : "";
          if (st && !pages.includes(page) && pages.length < PAGES_MAX) {
            pages.push(page);
            if (s.own && !s.inv.pages.includes(page)) s.inv.pages.push(page);
            changed(s);
            const c = clientOf(p.sid);
            if (c) room.send(c, "dark:sticker", { key: st.key });
          }
        }
        // down: someone getting them up (it holds the bleeding), their own first aid, else bleeding out
        if (p.downAt) {
          const by = p.revBy ? room.state.players.get(p.revBy) : undefined;
          if (p.revBy && (!by || by.downAt || by.level !== p.level || between(by, p) > DOWN.reach + 0.3)) stopRevive(p);
          if (p.revBy) p.downAt += dt * 1000;
          if (p.revBy && now - p.revAt >= REVIVE_MS) getUp(p, s, DOWN.upHp);
          else if (s.selfAt && now - s.selfAt >= SELF_MS) {
            if (takeStack(s.inv, "aid", 1)) {
              getUp(p, s, 100);
              changed(s);
            } else s.selfAt = 0;
          } else if (!p.revBy && now - p.downAt >= BLEED_MS) awake(p, s);
        }
        // (plan 101: on a bike — out in the air, its cold; stood on the pedals pushing hard, a sprint)
        const veh = p.busy.startsWith("drive:") ? room.state.vehicles.get(p.busy.slice(6)) : undefined;
        const biking = !!veh && isBikeKind(veh.kind);
        const riding = (p.busy.startsWith("ride:") || p.busy.startsWith("drive:")) && !biking;
        const land = !riding && (biking || onLand(p));
        // the speed it really went over the last quarter second (a teleport, a floor change: forgotten)
        const tr = s.trail;
        tr.push({ t: now, x: p.x, y: p.y });
        while (tr.length > 2 && now - tr[1].t >= 250) tr.shift();
        const span = (now - tr[0].t) / 1000;
        const dist = Math.hypot(p.x - tr[0].x, p.y - tr[0].y);
        if (dist > 4 || p.level !== 0) tr.splice(0, tr.length - 1);
        const verb =
          p.jump !== "" && now - p.jumpAt < 1500 && p.jump !== "hop" && p.jump !== "flip" && p.jump !== "leap";
        // (a second of it: a sprint's momentum on the ice after letting go isn't a sprint)
        const fast = span >= 0.2 && dist / span > SPRINT_SEEN && !verb;
        s.fastSince = fast ? s.fastSince || now : 0;
        const sprinting = biking
          ? !!veh && bikeSprinting(veh.fl, veh.thr)
          : land && ((p.mv & 7) === SPRINT || (s.fastSince > 0 && now - s.fastSince > 1000));
        const b = toB(p.x, p.y);
        const onLot = !land && p.level === 0 && !!g && cellOf(g, Math.floor(p.x), Math.floor(p.y)) === "a";
        const warm =
          riding ||
          (!land && !onLot) ||
          inside(b.x, b.z) ||
          (land && !dark && night > 0.3 && inLampPool(b.x, b.z)) ||
          p.held === "cocoa" ||
          p.held === "tea";
        const hearth = fires.some((f) => f.level === p.level && Math.hypot(p.x - f.x, p.y - f.y) < HEARTH_M);
        const was = s.c.winded;
        const before = { hp: s.v.hp, wm: s.v.wm, bat: s.v.bat };
        // the torch focused: on, aiming (shared/move's mv bit), on foot (the land or indoors), battery
        // left (and not run out and still coming back)
        const focus = !riding && p.torch && (p.mv & MV_AIM) !== 0 && canFocus(s.v, s.c);
        // (the cold by the air and the rain on you: docs/plan/65-the-weather.md, W9)
        const w = room.state.weather;
        // (colder up the mountains, and the wind there: docs/plan/69, L8)
        const up = land ? heightAt(b.x, b.z) : 0;
        // (and warm on god mode's grown beach and desert: the desert cold at night — its phase 10)
        const air = tempUp(w.temp, up) + (land ? grownTemp(b.x, b.z, night) : 0);
        const chill =
          chillOf(air, w.kind === "rain" || w.kind === "sleet" ? w.fall : 0) +
          (land ? 0.25 * Math.min(1, Math.max(0, (up - 380) / 120)) : 0);
        // (in the water to the chest: its cold, by the weather — docs/plan/66-the-water.md, S3)
        const pool = land ? waterAt(b.x, b.z) : null;
        const water = pool && p.z < pool.level - 0.8 && !iceAt(b.x, b.z) ? w.water : null;
        stepVitals(
          s.v,
          s.c,
          // (plan 126 phase 8: warm clothes made from hides keep the cold off)
          {
            sprinting,
            outside: land,
            night,
            storm: room.state.storm,
            chill: chill * coldKept(s.inv),
            warm,
            hearth,
            focus,
            water,
          },
          dt,
        );
        p.focused = focus && s.v.bat > 0;
        if (s.c.winded && !was) s.windedAt = now;
        if (!s.c.winded) s.windedAt = 0;
        p.hp = vitalByte(s.v.hp);
        p.st = vitalByte(s.v.st);
        p.wm = vitalByte(s.v.wm);
        if (!s.bot && (before.hp !== s.v.hp || before.wm !== s.v.wm || before.bat !== s.v.bat)) s.dirty = true;
        // (the battery is mine only: told when it moves a whole percent, twice a second at most)
        if (Math.round(s.v.bat) !== s.batSent && now - s.batAt >= 500) {
          s.batAt = now;
          sendPockets(s);
        }
        // away out on the land at night: down (the shadowed leave the away alone; this doesn't)
        if (land && !p.downAt && p.status === "away" && night >= 0.5 && !s.bot && !room.dark?.peaceful) {
          s.awayOut += dt;
          if (s.awayOut >= (FAST_DOWN ? 1 : DOWN.awayOut)) goDown(p, s);
        } else s.awayOut = 0;
        // (out tonight: the ammo's budget grows by a person)
        // (out today: more of the day's nests, and their caches)
        if (land && !s.bot && loot.cache && !loot.cache.out.includes(s.uid)) {
          loot.cache.out.push(s.uid);
          lootDirty = true;
        }
        if (land && !s.bot && !s.out) {
          newNight(now);
          s.out = true;
          if (!loot.people.includes(s.uid)) {
            loot.people.push(s.uid);
            lootDirty = true;
          }
        }
        if (s.dirty && now - s.savedAt > SAVE_MS) void save(s, now);
      }
      // twice a minute: old drops gone, a new night's people counted afresh, the loot saved
      if (now - sweptAt > 5000) {
        sweptAt = now;
        for (const d of [...room.state.drops.values()])
          if (now - d.at > DROP_MS) {
            room.state.drops.delete(d.id);
            lootDirty = true;
          }
        if (nightOf(now) !== loot.night) {
          newNight(now);
          for (const s of people.values()) s.out = false;
        }
        cachesTick(now);
        if (lootDirty && now - lootSavedAt > SAVE_MS) saveLoot(now);
      }
    },
    dispose() {
      for (const s of people.values()) if (s.dirty) void save(s);
      if (lootDirty) saveLoot();
      room.survival = null;
    },
  };
});

function cleanItems(xs: unknown[]): LootItem[] {
  const out: LootItem[] = [];
  for (const x of xs) {
    const o = x as Record<string, unknown>;
    if (isWeapon(o?.id)) out.push({ id: o.id, n: 1, loaded: Math.max(0, Number(o.loaded) | 0) });
    else if (isStack(o?.id) && Number(o.n) > 0) out.push({ id: o.id, n: Number(o.n) | 0 });
  }
  return out;
}
