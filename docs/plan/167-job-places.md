# Plan 167 — The jobs' places in God mode

Asked 2026-12-05, with the five jobs' plans (168–172):

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5 […] LETS GO PLAN THE PLANS

A first draft of this number ("The career": ten ranks, daily goals, a job party, a wire between the jobs) was written
the same day and **dropped by the user**: "Mantem somente os kits no god mode e apaga o resto, vamos focar no que
vamos fazer agora". What's left is this: every job's place a God mode kit, as the depot is since plan 156. The five
jobs' own plans (168 Transport, 169 Polícia, 170 Criminoso, 171 Construtor, 172 Detetive) deepen what each job has
today and don't need this one; it can be built before, between or after them.

Status: **planned 2026-12-05; one fork decided (the kits: all of the jobs' places, their people cast entries); the
rest open — ask them before building.**

## Where we are, from the code (2026-12-05)

- **Only the depot moves.** Plan 156 made it a kit (`shared/depots.ts`: the shed, the yard, the window, the bays in
  one frame, turned by face; `GroundsEdits.depots`; God mode's tool K; `jobPlacesOf` → every depot's window hires).
- **The other places are constants in `shared/grounds.ts`**, anchored against God mode:
  - `STATION` (:920) — the building, its lot, the door, and four spots inside (desk, booking, cell, locker); the
    patrol cars' bays in `car/homes.ts` `STATION_BAYS`.
  - `BUILDERS_YARD` (:948) — the yard's rect, the site office (the foreman hires at its door), the sawmill and its
    saw, the log pile and timber stack.
  - `CHOP_SHOP` (:937) — the shed, its door and yard; the fence stands off its door (`shared/crime.ts` `FENCE`).
  - The contact: `shared/crime.ts` `CONTACT` — a spot on the bar's upper storey.
  - The clinic: `BASE_BUILDINGS` "clinic" (:1019), `CLINIC_KEY` in `shared/jobs.ts` — you wake at its door.
  - The Detective's agency is the HQ: not a kit, stays.
- **Their people aren't cast entries.** `features/job-folk.ts` lays the dispatcher, the sergeant, the receptionist,
  the nurse, the foreman with looks and greetings in code; the law's officers, Nico and Dino are their own
  features'. God mode's cast page (plan 120) can't edit, move or delete any of them.

## The idea

1. **A kit a place** on plan 156's model — shared `places.ts`: the kit's frame (its buildings, its yard or lot, its
   spots), turned by face, a `fault` that refuses water, home lots, steep ground, roads, other kits:
   - **the station**: the building, the lot and its bays, the desk, booking, the cell, the lockers;
   - **the builders' yard**: the site office, the sawmill and saw, the piles;
   - **the chop shop**: the shed, the yard, the fence's spot;
   - **the contact**: a spot in any enterable town building's storey (a kit of one spot);
   - **the clinic**: the building and its door.
2. **More than one of each** (another town): each hires; hired at one, good at all (plan 156 F2a); the nearest
   clinic wakes you; an arrest is booked at the nearest station; a stolen car goes to any chop shop.
3. **Their people as cast entries** (plan 120), laid with their kit: look, lines and hours editable; deleted, the
   desk still hires with nobody at it.
4. **Each feature reads its spots from the kit it stands in**, not from constants.

## Forks (open)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Which places | **a** all five (station, builders' yard, chop shop + fence, the contact, the clinic) · **b** the station and the yard only |
| F2 | The town's own | **a** moved, never taken away while it's the last of its kind (as the depot) · **b** removable: a town with no station has no police job |
| F3 | The people | **a** cast entries laid with the kit, editable and deletable · **b** as now, in code, moved with the kit |
| F4 | The station's cars, the yard's stock | **a** each kit its own (bays, piles) · **b** shared across kits |
| F5 | How it's built | **a** straight through, a commit a phase, stills at the end · **b** a sign-off a phase |

## Guardrails

- Town buildings keep their place in `BUILDINGS`' order (storey indices: plan 156's trap).
- A town storey's index is the live structure's (`spaceGroundOf(key)?.index`), never a number.
- A kit locally applied shows its dressing but not its building till published (plan 156).
- The Grounds hashes move (`grounds-edits` TODAY, `grounds-town` chunks): re-pinned once, at the end.
- Farm pens and dark nests aren't in Grounds: `fault` checks them too.

## The phases

0. **Data.** `GroundsEdits.places?: Section<PlaceDef>` — `{ key, kind, x, z, face }`; `placeKit(d)` for each kind;
   live `STATIONS`, `YARDS`, `CHOPS`, `CONTACTS`, `CLINICS` laid by `applyEdits`; the town's own keep today's numbers
   (a shared test).
1. **The buildings.** `buildingsFor` makes each kit's buildings; trees cleared, yards kept clear; anchored to the
   buildings tool with "move it with Places".
2. **The spots.** Law, builder, crime, money (waking) read the kit: `jobPlacesOf` for every job; nearest station,
   yard, chop shop, clinic.
3. **Cars and stock** (F4). The station's bays and patrol cars per kit (`homesOf`); the yard's piles per kit.
4. **The people** (F3). `job-folk.ts`'s, the law's desk staff, Rui, Nico and Dino as cast entries laid with the kit.
5. **Drawn.** Each kit's signs, boards and dressing per kit, redrawn on an edit.
6. **God mode.** Tool K takes them all: place, move, turn, remove; the rule book's faults.
7. **Checks.** Shared (the town's kits equal today's numbers; turned kits inside their rects); world-server (a kit
   moved hires at its new place, the old one doesn't; a second station books; a second clinic wakes the nearer);
   live on an offline world; stills of a second station and yard.
