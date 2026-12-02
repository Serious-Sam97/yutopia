# Plan 145 — Transport: food, parcels, cargo, passengers

Asked 2026-12-02 (with plan 144): "Transport (A lot of kinds, food or even transport cargo on car)".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one, all as recommended**, with the user's addition
to F1. Needs plan 144 (money, hiring, ranks).
- **F1a** all five kinds by rank — **and the user: "even their own car if the cargo fits on the porta-malas"**: any
  load can be taken in your own car when its boxes fit its boot (the board says which of your cars it fits; a load
  too big for any of them needs a depot vehicle);
- **F2a** real boxes on Jolt, damage cuts the pay;
- **F3a** the depot's vehicle or your own (your own pays a bit more);
- **F4a** hot food cools;
- **F5a** NPCs + players order — players **free** (plan 144 F6: nothing costs yet); an NPC courier when nobody's on
  duty;
- **F6a** scooter, box truck, lorry + trailer, the back-in act;
- **F7a** both hands (`carry`), the hand trolley;
- **F8a** loads can be stolen — a crime (plan 146/147);
- **F9a** straight through, the user tests at the end.

## Where we are, from the code

- **Vehicles** (`car/specs.ts:11`): sedan, estate, hatch, van, offroad, pickup, snowmobile, snowcat, ploughtruck,
  **bus** (plan 143), tractor, toboggan, the bikes. No box truck, no lorry, no trailer, no scooter.
- **Boot and glove box** (`car/store.ts:9`): 12 + 3 places kept on the car (`props.boot`), used standing behind a
  parked car (`car:put` / `car:take`, `cars.ts:1710`). Any stack or weapon fits. A pickup's bed is just the boot.
- **Towing** (`car:tow`, `cars.ts:1930`) with a tow rope.
- **Routes**: `route(from, to, "foot"|"car")`, `doorOf(building)`, `gpsPlaces` (`route.ts`); the phone map's
  waypoint draws the gold line on the roads (`lamp-route.ts`). A delivery's route is one call.
- **Food**: the Diner, Bakery, Bar, Market, Gas station; NPC cooks and waiters with a tray (`npc-life.ts:221`, plan
  123). What they serve is a held drink or a plate — not a pack item, so nothing leaves the building yet.
- **Homes**: players' lots (plan 130) and the cast NPCs' homes (plan 121 F8) — every placed NPC has one.
- **The bus** (plan 143): an NPC drives the line; a player can drive a bus, it isn't buyable. Players and NPCs ride.
- **Held things** (`held.ts`): mug, cup, soda… knife, charge. Nothing carried in both hands.

## What we take from the games

- **GTA SA**: the pizza boy (Faggio, pizzas thrown, a timer per drop, pay grows with the chain), Trucking (cargo
  across the map, damage and time cut the pay, a "legal" and an "illegal" load), the taxi (fares hail you, a meter,
  tip for speed), the bus driver's route.
- **Euro Truck Simulator**: a job board of loads (from, to, distance, cargo, pay, deadline), the load's damage
  percent off the pay, the trailer hitched and backed into a bay.
- **Death Stranding**: cargo in the hands and on the back, its condition shown, dropped when you fall.
- **Crazy Taxi**: the fare's clock and tips for driving wild.

## The idea

A **depot** (a new building on the town's edge: a yard, a loading dock, a dispatcher's window) where you're hired
(plan 144 F5a). On duty, the **Transport** screen in the Jobs app is a **board of loads**: kind, from → to, distance,
pay, deadline. Take one; the gold line leads you. Five kinds, unlocked by rank:

1. **Food** (rank 1): pick up a hot order at the Diner, Bakery or Bar (a bag/box the cook hands over), deliver to a
   home (an NPC's or a player's) or someone sitting somewhere. Pay drops as it cools (F4). On a bike, scooter or car.
2. **Parcels** (rank 1): the Post office's van route — 5–10 parcels for doors round town; each carried from the van
   to the door, rung, handed over (or left on the mat if nobody's in).
3. **Cargo** (rank 2+): loads from the farm (milk, hay), Hardware (timber, tools), the Market (crates), the long
   road's ends (plan 69) — in a pickup's bed or a box truck, real boxes on Jolt that slide and fall (F2); damage
   off the pay. Long loads go down the 13.7 km Long Pine Road.
4. **Taxi** (rank 3): NPCs (and players, from the phone) hail a fare; take them where they ask; the meter runs;
   tip for time and smoothness (no crashes, no hard braking).
5. **Bus** (rank 4): drive plan 143's line yourself in place of its NPC driver (who takes the shift off); stop at
   each stop, open the doors, riders on and off, paid per stop on time.

**Who orders** (F5): NPCs, from their needs (plan 123: hungry at home → an order); players from the phone
("Order food", "Send a parcel", "Call a taxi"), paying the price. With no player on duty, an NPC courier does it.

## Forks

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Which kinds | **a** all five: food, parcels, cargo, taxi, bus, unlocked by rank · **b** food, parcels, cargo now; taxi and bus later |
| F2 | Cargo in a bed or truck | **a** real boxes on Jolt: they slide, fall off a pickup's bed on a hard turn, break by impact; damage cuts the pay · **b** counted in the boot, damage from the car's hits only |
| F3 | The vehicle | **a** the depot lends a liveried one (van, pickup, box truck, scooter) or bring your own; your own pays a bit more · **b** only the depot's · **c** only your own |
| F4 | Food's clock | **a** hot food cools: full pay inside the time, less after, a tip for early; dropped or shaken food loses some · **b** flat pay, a deadline only |
| F5 | Who orders | **a** NPCs from their needs + players from the phone (paying); an NPC courier when no player's on duty · **b** NPCs only |
| F6 | New vehicles | **a** a scooter, a box truck and a lorry with a trailer (Blender, Jolt specs, plan 92 way), with the back-in-to-a-bay act · **b** a scooter and a box truck, no trailer · **c** none: van and pickup |
| F7 | Carrying on foot | **a** a box in both hands (a new held kind, `carry`): walk only, no gun, dropped when hit or downed; a stack on a hand trolley for parcels · **b** in the pack like any item |
| F8 | Stealing a load | **a** another player can take boxes from your open bed or a dropped one; the delivery fails (plan 147 hooks it as a crime) · **b** loads can't be taken |
| F9 | How it's built | **a** straight through, the user tests at the end · **b** a sign-off after food + parcels (phases 0–4) |

## Guardrails

- **Pay by the server** (plan 144): a delivery counts when the server sees the box/order at the drop with the
  courier (positions taken as sent; the log keeps it).
- **Held sweep** (`held-sweep-clears-unknown`): the new `carry` kind goes in shared `HELD`, or `features/held.ts`
  empties it.
- **Cargo boxes on Jolt** are dynamic bodies only near their car and while loaded; sleeping boxes cost nothing;
  dropped boxes vanish after 5 min out of view. `jolt-wrapper-cache`: forget() every body.
- **A delivery's item** (food bag, parcel, crate) is a job item, not in `Survivor::STACKS`; it isn't saved: leaving
  mid-delivery fails it.
- **Taxi fares and couriers** reuse plan 143's driver and plan 123's minds; NPC passengers sit like bus riders.
- **Budgets**: new models in their own lazy chunks; measured, raised freely (`budgets-raise-freely`).

## The phases

0. **The depot.** A building (God-mode kind + one placed at the town's edge), its dock, the dispatcher (an NPC at a
   window, the hiring desk of plan 144), the yard's parking bays where the depot's vehicles live (God-mode vehicle
   homes, liveried).
1. **The board.** `shared/jobs/transport.ts`: loads as data (kind, from, to, items, pay rule, deadline, rank); the
   server's generator from NPC needs and players' orders; take / give up / done; the Jobs app screen.
2. **Carry.** The `carry` held kind (both hands, walk only), pick up / put down / hand over acts; the hand trolley.
3. **Food.** The cook hands over a bag; the food's clock; the door's ring and the hand-over to an NPC or a player;
   eating it (plan 140 Eat & drink) if it's yours.
4. **Parcels.** The Post office's route: the van loaded at its dock, the stops in order, the mat when nobody's in.
5. **New vehicles** (F6): scooter, box truck, lorry + trailer (Blender bodies, Jolt specs, sounds as plan 92's), the
   hitch and the back-in act.
6. **Cargo** (F2): boxes as Jolt bodies in a bed/box, their damage, the long loads, the farm/hardware/market docks.
7. **Taxi.** Hailing (an NPC's hand up at the kerb; a player's phone call), the meter, the fare's ride (plan 143
   rider seat), tips.
8. **Bus.** A player takes the line from its NPC; stops on time; riders' pay.
9. **Orders by phone** (F5): "Order food", "Send a parcel", "Call a taxi"; the NPC courier when nobody's on duty.
10. **Checks.** Unit tests for the board and pay rules; a localized e2e per kind (food to an NPC, a parcel route, a
    crate across town, a taxi fare); Jolt cargo in a hard turn; perf with 20 boxes in a bed.

## Progress

Nothing built yet.
