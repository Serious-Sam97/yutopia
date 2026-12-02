import type { CarKind, CarWire } from "@yutopia/shared/car";
import type { Vehicle } from "./schema.ts";

// (docs/plan/143-npc-drivers.md, phase 5) What features/cars.ts lets the cast's drivers (features/npc-drive.ts) do with
// the world's cars: one taken out of where it's parked, sat in, driven (its state as a player's client would send it),
// got out of, parked by being left still; and what it tells them back — a player pulled their driver out (F3a), a car
// ran into theirs, they were put out of it (an admin, the water). An NPC in a seat is "place:<key>" (their Npc's id); on
// the wire their seats say "*" (who: their Npc's `car` and `seat`).

export interface NpcCarHub {
  /** A parked car object's pose and kind (null: none such, out on the road, retired, sunk). */
  parked(objId: string): { x: number; z: number; a: number; h: number | null; kind: CarKind } | null;
  /** The live vehicle a car object is out as (anyone at its wheel or not), if it's out. */
  liveOf(objId: string): Vehicle | null;
  /** A parked car object out on the road to be driven: its live vehicle (null: gone, in use, sunk). */
  takeOut(objId: string): Vehicle | null;
  /** An NPC into seat `i` of a live vehicle (false: taken, none such). */
  seat(vid: string, i: number, who: string): boolean;
  /** An NPC out of it (where they stand is theirs to say). */
  unseat(vid: string, who: string): void;
  /** Who's in its seats (players' session ids, NPCs' "place:<key>", "" empty). */
  seats(vid: string): string[];
  /** Its driver's state this step (an NPC's: their Jolt car's or their rails'). */
  drive(vid: string, w: CarWire): void;
  /** Left at once, nobody in it: parked where it stands (not the two still seconds a player's waits). */
  park(vid: string): void;
  /** A parked home car put back just at its home (its driver home, nobody looking: F9a's kind of jump). */
  home(objId: string): void;
  /** A player pulled `who` out of its driver's seat (they're out now; the car's the player's). */
  onJack: ((vid: string, who: string, by: string) => void) | null;
  /** Another car ran into it (its driver an NPC): how hard (N·s), from where. */
  onStruck: ((vid: string, j: number, by: string, x: number, z: number, vx: number, vz: number) => void) | null;
  /** `who` put out of it (an admin's, the water's): out beside it at (x, z). */
  onOut: ((vid: string, who: string, x: number, z: number) => void) | null;
}
