import { RACKS, rackSpots } from "../bike/racks.ts";
import { type DepotKit, depotDefsFor, depotFleetId, depotKit } from "../depots.ts";
import { bayFor, yardOf } from "../dock-sites.ts";
import { BUILDINGS, DEPOT, DEPOTS, MOTORS, STATION, TOWN_CARS, TRACTOR } from "../grounds.ts";
import type { GroundsEdits, VehicleDef } from "../grounds-edits.ts";
import { CAR_COLOURS } from "../lot.ts";
import { DOCKS } from "../transport.ts";
import { twoToneOf } from "./look.ts";
import type { CarKind } from "./specs.ts";

// The cars that live away from the lot (docs/plan/34-the-vehicles.md, wave 1): every car parked
// along Main Street, and one or two where people are — the farm's pickup, two on Church Street by
// the townhouses, a 4x4 behind the boathouse, the gas station's rental. Each is a lot car like the
// others (anyone takes any free one), but its home is here: the tow brings it back to this spot,
// not to the lot. A few have a role: the police station's patrol cars in its lot (plan 146), two taxis by the hotel.
// Positions are the Grounds' (the building's coords), `a` its heading (atan2 of z, x).

// (`show`: one of MOTORS' vehicles on its forecourt — docs/plan/43-the-spot.md — looked at, never driven)
// (plan 145 `depot`: the depot's, lent to Transport on duty — its livery)
export type CarRole = "police" | "taxi" | "rental" | "show" | "depot";
export interface HomeCar {
  id: string;
  x: number;
  z: number;
  a: number;
  model: CarKind;
  colour: number; // building.ts CAR_COLOURS
  wagon?: boolean;
  snowy?: boolean;
  role?: CarRole;
  /** (plan 101) its look as made (a rack's bike: its variant and paint); (plan 102) God mode's, whole */
  look?: { variant: string; colour: number; colour2?: number; extras?: string[]; wheels?: string };
  /** (plan 102) its plate, God mode's */
  plate?: string;
}

/** (plan 145) The depot's vehicles (`depot-<i>`), and their livery's paint (building.ts CAR_COLOURS). */
export const DEPOT_FLEET: CarKind[] = ["van", "van", "pickup", "boxtruck", "lorry", "scooter", "scooter", "forklift"];
export const DEPOT_COLOUR = 8;
/** (plan 145) Where each of the town depot's fleet lives in its yard (as the generator lays it), by DEPOT_FLEET's
 *  order — (plan 156) a depot's kit lays them (depots.ts DEPOT_BAYS_LOCAL), wherever it is and whichever way. */
export const DEPOT_BAYS: { x: number; z: number; a: number }[] = DEPOT.bays;
/** (plan 156) A depot's fleet, as homes: in its yard's bays, in its livery. */
export function fleetOf(k: DepotKit): HomeCar[] {
  return DEPOT_FLEET.map((model, i) => ({
    id: depotFleetId(k.key, i),
    ...k.bays[i],
    model,
    colour: DEPOT_COLOUR,
    role: "depot" as const,
    ...(model === "scooter" && { look: { variant: "scooter", colour: CAR_COLOURS[DEPOT_COLOUR] } }),
  }));
}
/** (plan 146 F9a) The police station's patrol fleet (`police-<i>`): the sedan, the SUV (on the 4×4), the van — each
 *  in the black-and-white livery with a light bar (car/look.ts, by the role); driven only by Police on duty. */
export const STATION_FLEET: CarKind[] = ["sedan", "offroad", "van"];
/** (plan 146) Where each lives in the station's lot (grounds.ts STATION.lot: x 516–536, z −429…−415), by
 *  STATION_FLEET's order: nosed in to the station, the sedan and the SUV west of its door, the van east of it (the
 *  walk up to the door, x 524–528, kept clear; room for a fourth east of the van). Each one's nose 0.6 m off the lot's
 *  back edge: its variant's `ahead` (saloon 2.32, Ridge 5 2.15, van 2.0) behind it. */
export const STATION_BAYS: { x: number; z: number; a: number }[] = (() => {
  const nose = STATION.lot.z0 + 0.6;
  const nosedIn = (x: number, ahead: number) => ({ x, z: nose + ahead, a: -Math.PI / 2 });
  return [nosedIn(519.6, 2.32), nosedIn(522.9, 2.15), nosedIn(529.4, 2.0)];
})();
/** (plan 146) The patrol cars' paint index (CAR_COLOURS; the livery is the look's whatever it is). */
export const STATION_COLOUR = 4;
export const HOME_CARS: HomeCar[] = (() => {
  // (Main Street's, as they were drawn: nosed as the lot's are at rot 0 / 2)
  const out: HomeCar[] = TOWN_CARS.map((c, i) => ({
    id: `town-car-${i}`,
    x: c.x,
    z: c.z,
    a: c.dir > 0 ? Math.PI : 0,
    model: "sedan",
    colour: c.colour,
    wagon: c.wagon,
    snowy: c.snowy,
  }));
  // the taxis: by the hotel (plan 146: the police car once at the town hall's kerb lives in the station's lot now)
  const hotel = BUILDINGS.find((b) => b.key === "hotel");
  // (the two nearest the hotel's door: the square takes its side of the street — not in its loading bay)
  const door = hotel ? (hotel.x0 + hotel.x1) / 2 : 440;
  for (const c of out
    .filter((c, i) => !c.wagon && !TOWN_CARS[i]?.bay)
    .sort((p, q) => Math.abs(p.x - door) - Math.abs(q.x - door))
    .slice(0, 2))
    Object.assign(c, { role: "taxi" });
  out.push(
    { id: "farm-pickup", x: 447, z: -268, a: 0, model: "pickup", colour: 7, snowy: true },
    { id: "church-car-0", x: 418, z: -452, a: -Math.PI / 2, model: "sedan", colour: 2, snowy: true },
    { id: "church-car-1", x: 422, z: -472, a: Math.PI / 2, model: "sedan", colour: 1, wagon: true, snowy: true },
    { id: "boathouse-4x4", x: -265, z: -113, a: 0, model: "offroad", colour: 0, snowy: true },
    { id: "gas-rental", x: 322.5, z: -381, a: Math.PI, model: "sedan", colour: 3, role: "rental" },
    // (wave 2) two snowmobiles on the pond's bank by the boathouse, one and the snowcat at the
    // Grounds shed
    // (west of the boathouse, on the bank above the water — plan 66: it's deep where they stood —
    // nosed down towards it)
    { id: "pond-sled-0", x: -280, z: -103, a: Math.PI / 2, model: "snowmobile", colour: 1 },
    { id: "pond-sled-1", x: -284.5, z: -103, a: Math.PI / 2, model: "snowmobile", colour: 8 },
    { id: "shed-sled", x: -143, z: 106, a: Math.PI / 2, model: "snowmobile", colour: 2 },
    { id: "shed-snowcat", x: -155, z: 104, a: 0, model: "snowcat", colour: 8 },
    // (wave 3) the town's plough truck at the kerb on Main Street's south side (its long free stretch); the farm's
    // tractor where it always stood (shared grounds.ts TRACTOR: nose along its turn); a toboggan
    // on the pond's west bank, nosed down it to the ice
    { id: "town-plough", x: 484, z: -410.7, a: 0, model: "ploughtruck", colour: 8 },
    { id: "farm-tractor", x: TRACTOR.x, z: TRACTOR.z, a: TRACTOR.ry, model: "tractor", colour: 1, snowy: true },
    { id: "pond-toboggan", x: -306, z: -54, a: 0, model: "toboggan", colour: 5 },
    // (plan 115 phase 42) the Strike Park's car park: a few nosed into its bays by the wall
    { id: "strike-car-0", x: -251, z: -592, a: -Math.PI / 2, model: "sedan", colour: 4 },
    { id: "strike-car-1", x: -244, z: -592, a: -Math.PI / 2, model: "pickup", colour: 7 },
    { id: "strike-car-2", x: -233, z: -592, a: -Math.PI / 2, model: "sedan", colour: 1, wagon: true },
    { id: "strike-car-3", x: -226, z: -592, a: -Math.PI / 2, model: "offroad", colour: 0 },
    { id: "strike-car-4", x: -247.5, z: -585, a: Math.PI / 2, model: "sedan", colour: 6 },
  );
  // (plan 145) the depot's yard: its vehicles in their bays, in its livery — lent to Transport on duty (the scooters'
  // paint the same orange, as a bike's look)
  out.push(...fleetOf(DEPOT));
  // (plan 168 phase 3, F1a) a forklift a dock that makes or takes pallets, beside its bay where there's room (the
  // depot's is in its fleet) — Transport's, as the depot's are
  for (const d of DOCKS) {
    const b = BUILDINGS.find((q) => q.key === d.building);
    const bay = b && !DEPOTS.some((k) => k.key === b.key) ? bayFor(b) : null;
    const fork = b && bay ? yardOf(b, bay).fork : null;
    if (fork)
      out.push({ id: `dock-fork-${d.building}`, ...fork, model: "forklift", colour: DEPOT_COLOUR, role: "depot" });
  }
  // (plan 146) the police station's lot: its patrol cars in their bays — lent to Police on duty
  for (const [i, model] of STATION_FLEET.entries())
    out.push({ id: `police-${i}`, ...STATION_BAYS[i], model, colour: STATION_COLOUR, role: "police" });
  // (plan 101) the town's bikes, each in its rack
  for (const r of RACKS)
    rackSpots(r).forEach((p, i) => {
      const b = r.bikes[i];
      out.push({
        id: b.id,
        x: p.x,
        z: p.z,
        a: p.a,
        model: b.model,
        colour: 0,
        look: { variant: b.variant, colour: b.colour },
      });
    });
  // (wave 4) the car dealer's forecourt: one of each, swept clean (docs/plan/43-the-spot.md)
  const SHOW: Record<string, number> = {
    sedan: 3,
    offroad: 1,
    pickup: 8,
    snowmobile: 2,
    ploughtruck: 8,
    snowcat: 8,
    tractor: 1,
    toboggan: 7,
  };
  for (const v of MOTORS.show)
    out.push({
      id: `motors-${v.model}`,
      x: v.x,
      z: v.z,
      a: v.a,
      model: v.model as CarKind,
      colour: SHOW[v.model] ?? 6,
      role: "show",
    });
  return out;
})();

// ── God mode's (docs/plan/102-god-mode-vehicles.md) ─────────────────────────────────────────────────

/** A town vehicle's home as God mode has it (its fields over the code's). */
function withDef(h: HomeCar, d: Partial<Omit<VehicleDef, "key">>): HomeCar {
  const out: HomeCar = { ...h };
  if (typeof d.x === "number") out.x = d.x;
  if (typeof d.z === "number") out.z = d.z;
  if (typeof d.a === "number") out.a = d.a;
  if (typeof d.model === "string") out.model = d.model as CarKind;
  if (d.look) out.look = { ...d.look };
  if (d.role !== undefined) out.role = (d.role || undefined) as CarRole | undefined;
  if (d.plate !== undefined) out.plate = d.plate || undefined;
  return out;
}
/** A vehicle God mode placed, as a home. */
export function homeOfDef(d: VehicleDef): HomeCar {
  return withDef({ id: d.key, x: d.x, z: d.z, a: d.a, model: d.model as CarKind, colour: 0 }, d);
}
/** A home as God mode's own (its draft's entry). */
export function defOfHome(h: HomeCar): VehicleDef {
  const d: VehicleDef = { key: h.id, model: h.model, x: h.x, z: h.z, a: h.a };
  if (h.look) d.look = { ...h.look };
  if (h.role) d.role = h.role;
  if (h.plate) d.plate = h.plate;
  return d;
}
/** (2026-12-03) the town's cars that stood in a loading bay (grounds.ts KERB_BAYS): no home — taken away as one God
 *  mode removed is (their ids stay HOME_CARS', so one already parked there is dropped) */
export const BAY_CARS: ReadonlySet<string> = new Set(TOWN_CARS.flatMap((c, i) => (c.bay ? [`town-car-${i}`] : [])));
const PARKED = HOME_CARS.filter((h) => !BAY_CARS.has(h.id));
/** The vehicles that live in the world with God mode's edits laid over the code's: the town's own (moved, changed, taken
 *  away by their ids) and those it placed. With none, `HOME_CARS` but the bays' (`BAY_CARS`). */
export function homesOf(e: GroundsEdits | null | undefined): HomeCar[] {
  const s = e?.vehicles;
  const d = e?.depots;
  const noDepots = !d || (!d.add?.length && !Object.keys(d.change ?? {}).length);
  if (noDepots && (!s || (!s.add?.length && !s.remove?.length && !Object.keys(s.change ?? {}).length))) return PARKED;
  const gone = new Set([...(s?.remove ?? []), ...BAY_CARS]);
  // (plan 156: each depot's fleet in its yard where the depot is now — the town's moved with it, God mode's own after)
  const kits = depotDefsFor(e ?? {}).map(depotKit);
  const town = new Map(fleetOf(kits[0]).map((h) => [h.id, h]));
  const fleets = kits.slice(1).flatMap(fleetOf);
  const own = new Set([...HOME_CARS.map((h) => h.id), ...fleets.map((h) => h.id)]);
  const out: HomeCar[] = [];
  for (const h0 of [...HOME_CARS, ...fleets]) {
    const h = town.get(h0.id) ?? h0;
    if (gone.has(h.id)) continue;
    const c = s?.change?.[h.id];
    out.push(c ? withDef(h, c) : h);
  }
  for (const v of s?.add ?? [])
    if (!gone.has(v.key) && !own.has(v.key)) out.push(withDef(homeOfDef(v), s?.change?.[v.key] ?? {}));
  return out;
}
/** A home vehicle's object props as its home has them, over what it had (`was`): what a home says it is, its alone
 *  (an older look, role or plate dropped — plan 102's rollbacks), and set down standing (a bike that lay where it fell
 *  stands at home). Its place is parkAt's. */
export function homeProps(h: HomeCar, was: Record<string, unknown> = {}): Record<string, unknown> {
  // (plan 145: a lorry home again, its trailer straight behind it — plan 158: on it, wherever it was dropped)
  const {
    model: _m,
    wagon: _w,
    snowy: _s,
    role: _r,
    look: _l,
    plate: _p,
    down: _d,
    lie: _q,
    ly: _y,
    trailer: _t,
    // (plan 158: home with its trailer on again)
    drop: _dr,
    bare: _ba,
    ...rest
  } = was;
  const props: Record<string, unknown> = { ...rest, level: 0, variant: h.colour, home: 1 };
  if (h.model !== "sedan") props.model = h.model;
  if (h.wagon) props.wagon = 1;
  if (h.snowy) props.snowy = 1;
  if (h.role) props.role = h.role;
  // (plan 101: a rack's bike as it was made, its variant and paint; plan 102: God mode's, whole)
  if (h.look) props.look = godLook(h.look);
  if (h.plate) props.plate = h.plate;
  return props;
}
/** God mode's look, whole (plan 102): no extras, steel wheels, and a second colour only where its variant takes
 *  one — the draft keeps the variant and colours alone. */
export function godLook(l: NonNullable<HomeCar["look"]>): NonNullable<HomeCar["look"]> {
  const { colour2, ...rest } = l;
  return { extras: [], wheels: "steel", ...rest, ...(colour2 != null && twoToneOf(l.variant) && { colour2 }) };
}

/** A vehicle that isn't a home (a lot's car, a player's own, a spawn) moved by God mode: its props then — not
 *  someone's own, its look, role and plate too; set down standing, as if just left there. */
export function movedProps(was: Record<string, unknown>, c: Partial<VehicleDef>, now: number): Record<string, unknown> {
  const props: Record<string, unknown> = { ...was };
  delete props.down;
  delete props.lie;
  delete props.ly;
  if (!props.ownerId) {
    if (c.look) props.look = godLook(c.look);
    if (c.role !== undefined) {
      if (c.role) props.role = c.role;
      else delete props.role;
    }
    if (c.plate) props.plate = c.plate;
  }
  props.parkedAt = now;
  return props;
}

/** What laying `now` over `was` does to the world's vehicles (plan 102): a home made or changed (`home`), one taken
 *  away (`gone`), and any other vehicle moved or taken away once (`once`: its change; null, taken away). */
export type VehicleStep =
  | { id: string; home: HomeCar }
  | { id: string; gone: true }
  | { id: string; once: Partial<VehicleDef> | null };
export function vehicleSteps(
  was: GroundsEdits | null | undefined,
  now: GroundsEdits | null | undefined,
  effects: (
    s: GroundsEdits["vehicles"],
  ) => Map<string, { add: Record<string, unknown> } | { change: Record<string, unknown> } | { remove: true }>,
): VehicleStep[] {
  const out: VehicleStep[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (same(was?.vehicles ?? null, now?.vehicles ?? null) && same(was?.depots ?? null, now?.depots ?? null)) return out;
  const before = new Map(homesOf(was).map((h) => [h.id, h]));
  const after = homesOf(now);
  const ids = new Set(after.map((h) => h.id));
  for (const h of after) if (!same(before.get(h.id) ?? null, h)) out.push({ id: h.id, home: h });
  for (const id of before.keys()) if (!ids.has(id)) out.push({ id, gone: true });
  const e0 = effects(was?.vehicles);
  for (const [k, e] of effects(now?.vehicles)) {
    if (ids.has(k) || before.has(k) || same(e0.get(k) ?? null, e)) continue;
    out.push({ id: k, once: "remove" in e ? null : (("change" in e ? e.change : e.add) as Partial<VehicleDef>) });
  }
  return out;
}

// God mode's steps on its vehicles (as grounds-things' on things): a new one's own entry changed, any other's by its key
const placed = (e: GroundsEdits, key: string) => !!e.vehicles?.add?.some((d) => d.key === key);
/** Placed. */
export function addVehicle(e: GroundsEdits, d: VehicleDef): GroundsEdits {
  return { ...e, vehicles: { ...e.vehicles, add: [...(e.vehicles?.add ?? []), d] } };
}
/** Moved, turned, repainted, its role or plate changed. */
export function changeVehicle(e: GroundsEdits, key: string, patch: Partial<Omit<VehicleDef, "key">>): GroundsEdits {
  if (placed(e, key))
    return {
      ...e,
      vehicles: {
        ...e.vehicles,
        add: (e.vehicles?.add ?? []).map((d) => (d.key === key ? { ...d, ...patch } : d)),
      },
    };
  return {
    ...e,
    vehicles: {
      ...e.vehicles,
      change: { ...(e.vehicles?.change ?? {}), [key]: { ...e.vehicles?.change?.[key], ...patch } },
    },
  };
}
/** Taken away (a placed one: as if never placed). */
export function removeVehicle(e: GroundsEdits, key: string): GroundsEdits {
  if (placed(e, key)) {
    const change = { ...(e.vehicles?.change ?? {}) };
    delete change[key];
    return {
      ...e,
      vehicles: { ...e.vehicles, add: (e.vehicles?.add ?? []).filter((d) => d.key !== key), change },
    };
  }
  return { ...e, vehicles: { ...e.vehicles, remove: [...new Set([...(e.vehicles?.remove ?? []), key])] } };
}

/** Whether an id is one of the town's own (from the code) or one God mode placed. */
export const isHome = (homes: readonly HomeCar[], id: string): boolean => homes.some((h) => h.id === id);

/** A new vehicle's key in these edits. */
export function newVehicleKey(e: GroundsEdits): string {
  const used = new Set([...(e.vehicles?.add ?? []).map((d) => d.key), ...HOME_CARS.map((h) => h.id)]);
  let i = (e.vehicles?.add?.length ?? 0) + 1;
  while (used.has(`god-car-${i}`)) i++;
  return `god-car-${i}`;
}

const ROLES = new Set(["", "police", "taxi", "rental"]);
/** God mode's vehicles, checked (the server's, before a publish): each a kind there is, a place that's a number, a
 *  look that kind may have, a role there is, a plate as plates are; not too many. Problems, said. */
export function checkVehicles(
  e: GroundsEdits,
  ok: {
    kind: (k: string) => boolean;
    look: (kind: string, look: unknown) => boolean;
    /** the kind of a vehicle the draft changes but doesn't name one for (a lot's car: the room's) */
    kindOf?: (key: string) => string | undefined;
  },
): string[] {
  const out: string[] = [];
  const s = e.vehicles;
  if (!s) return out;
  const no = (m: string) => out.length < 30 && out.push(m);
  if ((s.add?.length ?? 0) > 400) no("Too many vehicles placed: at most 400");
  const one = (key: string, d: Partial<VehicleDef>, whole: boolean) => {
    if (!/^[\w-]{1,64}$/.test(key)) no(`A vehicle's key isn't one: ${key.slice(0, 20)}`);
    if (whole || d.model !== undefined) if (!ok.kind(String(d.model))) no(`${key}: no such vehicle (${d.model})`);
    for (const f of ["x", "z", "a"] as const)
      if ((whole || d[f] !== undefined) && !Number.isFinite(d[f])) no(`${key}: its place isn't a number`);
    // (a repaint alone: its own kind's — a home's, else the room's)
    const model = d.model ?? homesOf(e).find((h) => h.id === key)?.model ?? ok.kindOf?.(key);
    if (d.look !== undefined) {
      const fine = !!d.look && typeof d.look === "object" && model !== undefined;
      if (!fine || !ok.look(String(model), godLook(d.look))) no(`${key}: a look it can't have`);
    }
    if (d.role !== undefined && !ROLES.has(d.role)) no(`${key}: no such role (${d.role})`);
    if (d.plate !== undefined && (typeof d.plate !== "string" || d.plate.length > 8)) no(`${key}: a plate's 8 at most`);
  };
  for (const d of s.add ?? []) one(d.key, d, true);
  for (const [k, c] of Object.entries(s.change ?? {})) one(k, c, false);
  return out;
}
