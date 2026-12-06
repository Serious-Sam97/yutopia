# Plan 168 — Transport, in depth

Asked 2026-12-05:

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5. Vamos criar um plano para cada um melhorando, otimizando
> TUDO, dando mais detalhes, melhorando as mecanicas! O goal here é melhorar e detalhar a experiencia que temos, todos
> estao muito rasos. Quando digo razo falo nos detalhes das coisas, jogabilidade das mecanicas etc... o que temos hoje
> deve ficar BOM

One plan a job: **168 Transport**, 169 Polícia, 170 Criminoso, 171 Construtor, 172 Detetive (167: the jobs' places in
God mode, apart). Decided for all five (2026-12-05): **what's shallow is remade** (a mechanic redesigned whole, with
its art, sound and motion — no systems around the jobs: no goals, parties, career pages); **sounds are CC0 recordings**
listed in `sources.json` (plan 75); **each act gets its own clip** (CC0 mocap where there is one — plan 137's library —
Blender where there isn't, hands on the things: plan 78); **five ranks stay**, each opening something; nothing costs
(every fee and price an Economy setting, off); **the five are built straight through, 168 → 172**, a commit a phase,
stills at the end of each. This one is built first.

Status: **planned 2026-12-05; forks decided 2026-12-05, one by one** — recommended but two: **F6b** (a receiver at
every door who reacts, the hand-over still a quick E: no knock, no signature) and **F9c** (a load is still taken on
the phone from anywhere; the vehicle it names stays advice).

## Where we are, from the code (audit 2026-12-05)

`S` = world-server `features/transport.ts`, `SH` = shared `transport.ts`, `C` = client `world/transport.ts`, `BED` =
`world/transport-bed.ts`, `T3` = `tp/transport3d.ts`, `SND` = `world/transport-sound.ts`, `LIFE` = `npc-life.ts`.

- **Loading is a teleport.** Stopped 1.2 s with the tail within 5 m of a point (C:339–353): the server moves
  min(left, places, fit) boxes aboard at once (S:1106–1116). No dock hand, no pallet, no time; what doesn't fit
  waits in silence for another trip.
- **Backing in checks nothing.** A 5 m disc, any angle, any offset (S:1099–1103, 1138–1147); the guide post and
  beeper promise a precision nothing measures. A "dock" is the building's door + 4 m (S:196).
- **Nothing is secured.** No straps, no tailgate, no doors to shut — the lid is a 1.8 s pulse. Only an open pickup
  can lose boxes, as one pile (S:1339).
- **Damage is one silent number** a run (S:750): a knock (a box's Δv > 2.2 m/s, BED:369–375) adds to it with no
  sound, no shake; boxes never look hurt; the customer never reacts; a wreck or a fire doesn't touch the load.
  Every cargo is one `frail` number (SH:67–76).
- **The hand-over is 600 ms.** One E. Food to an NPC's home pops them onto the step (LIFE:2187); **parcels never
  have a receiver** — their stops are built without `npc` (S:390–393), the arms go out to nobody. "Nobody in" is
  rolled when the load is made, not on arrival.
- **Pick-ups happen outside.** The bag appears in the hand 2 m from the door while a cook "gives" through the wall
  (LIFE:2195–2207, S:1045).
- **On foot, carrying is a pose.** Sprint and jump with a pizza free (neither bag nor pizza is `carry`); G sets
  anything down with no harm; the trolley appears in the hands from nowhere and can't be parked; taking out at a
  stop is one at a time (the client always sends `trolley:false`, C:201 — the server's branch, S:1163, is dead).
- **The lorry's physics is ignored** (plan 158): a loaded trailer can't be dropped ("Unload it first",
  cars.ts:798); no drop-and-hook, no trailers waiting loaded, no camera for the back.
- **A bicycle can't carry food**: mounted, the bag is set on the ground (PLACES has no `bike_*`, SH:432;
  S:1609–1624). The scooter's box takes one bag.
- **Taxi and bus**: the fare boards by itself within 9 m, 8 lines, a tip docked for a hard brake or a hit; the bus
  holds a stop 4 s with its doors open and is paid a stop.
- **Failing weighs nothing**: a banner and a toast. Off duty mid-run delivers for §0 in silence.
- **The people**: one dispatcher a depot, three lines, static all day; a cook's one line; 4 thanks.
- **Rank 5 opens nothing** (jobs.ts:84); lorry loads show at rank 2 though "Hauler" is rank 3.
- **Stand-ins and dead ends**: `knock` and `bell` defined and never played (SND:90–101); the scooter's engine is the
  snowmobile's; most of the 12 sounds synthesized; one pose a cargo, no lift from the knees, no boot act; the
  depot's dock lamps static; giving back a player's order orphans boxes (S:1026–1035); a shared test red at HEAD
  (transport.test.ts:30). No server test of spill, knock, a dock load, a lorry load, theft from a back.

## What we take from the games

- **Euro Truck Simulator / SnowRunner**: the bay you must fit, graded; trailers taken and dropped; a load that can
  be lost by how you drive.
- **Death Stranding**: cargo with weight and a condition of its own, carried with care on foot; the stack on the
  back.
- **Mafia**: crates loaded one by one at the dock.
- **GTA V / Crazy Taxi**: the fare with a mood; the meter.

## The idea

1. **Loading is seen and done** (F1a): cargo comes on pallets; a dock hand brings them with a forklift, one at a
   time, the back open — or you take the forklift and do it faster. Loose boxes and parcels go by hand or trolley.
2. **The bay is real and graded** (F2a): a painted bay at a real dock a building; only a truck straight in it
   counts; how straight is a line on the pay. A camera for the back.
3. **The load is yours to keep** (F3a, F4a): doors shut, straps on — or it goes out of the back, box by box, onto
   the road. Each box has a state you can see; each cargo its own rule; the receiver looks them over.
4. **The trailer works** (F5a): trailers wait loaded in the yard; taken, hauled, backed into a bay and dropped; an
   empty one brought back.
5. **Somebody's at the door** (F6b): a receiver at every stop, who comes out, takes it and says what they think of
   its state and its time. The hand-over itself stays quick.
6. **You go in for it** (F7a): the order comes out of the kitchen to the pass; the parcels out of the post
   office's cage.
7. **Carried with care** (F8a, F12a): running shakes it, a stack can fall, weight tires; a thermal backpack for the
   courier; a trolley that's a thing in the world.
8. **Taxi and bus too** (F10a): a fare with somewhere to be and a mood; a bus people get on and off.
9. **A failed run is felt** (F11a) — without costing.

## Forks (decided 2026-12-05)

| # | Question | Pick |
|---|---|---|
| F1 | Loading | **a** pallets by a dock hand's forklift — or yours; loose boxes and parcels by hand or trolley |
| F2 | The back-in | **a** a real bay a building, only aligned counts, graded ("Docking" on the pay); a rear camera |
| F3 | Securing | **a** required and physical: doors, tailgate, straps; an open or unstrapped back spills |
| F4 | Damage | **a** a state a box, seen; a rule a cargo; the receiver checks and refuses the ruined |
| F5 | The lorry | **a** both: drop-and-hook trailers, and dock loads backed in |
| F6 | The hand-over | **b** a receiver always, who reacts; a quick E — no knock, no signature |
| F7 | Pick-ups | **a** inside, at the counter |
| F8 | On foot | **a** everything carried takes care: shake, stacks, weight, set down or dropped; the trolley a thing |
| F9 | Taking a load | **c** as now: the phone, from anywhere; the vehicle named is advice |
| F10 | Taxi and bus | **a** both, in this plan |
| F11 | Failing | **a** weight, no cost: the dispatcher's word, the run of good ones reset, that kind held back a few minutes, the spill left on the road |
| F12 | The courier | **a** a thermal backpack (on foot, bicycle, scooter): 2–3 orders, batched; a fall shakes them |

## Guardrails

- **Player is at 64/64 fields**; what's carried stays in `held` / `heldAt` codes (as `trolleyCode`). Vehicle has
  about ten fields free: one for the back (open, shut, strapped — bits).
- **The server pays and judges**: the bay's grade, a box's state, a spill — the driver's client reports its Jolt
  boxes (as now), the server bounds what it takes (a state only worsens; a spill only of what's aboard).
- **Others see the truth**: a box's state and a spilled box are the server's, drawn for everyone.
- **The private bed world stays the driver's** (plan 159); the forklift is one more car on Jolt (plan 92), not a new
  physics.
- **Costs off**: charging for a lost load is an Economy setting, off.
- **Hashes**: real docks move Grounds (`grounds-town` chunks): re-pinned once.
- **Frame**: boxes are instanced (plan 164); states are instance attributes, not materials.
- **Tests are localized**; live probes on an offline world (:2667) — the dev world's depot-4 is wrecked in the
  woods.

## The phases

0. **What breaks.** Parcels' stops get their `npc` (S:390); "nobody in" out (F6b: always answered); the trolley's
   unload asked for (C:201); giving back an order clears its boxes (S:1026); off duty mid-run says so and holds the
   run instead of paying §0; lorry loads from rank 3; the red shared test; `dockNear()`'s comment; the taxi's and the
   bus's code read whole (the audit only skimmed them) and their thin points listed here.
1. **Docks.** A dock a building in Grounds (`DOCKS`: the 13 receivers, the 6 makers, each depot's three doors):
   where it is (a side or the back, off the street), its heading, a bay 3.4 × 9 m painted (12 m with an apron for
   the trailer), rubber bumpers, a wheel stop, a lamp. The depot's dock lamps live (the door given to your load:
   green; busy: red).
2. **The back-in, graded** (F2a). Counts only stopped in the bay: every wheel inside, within 12° of its heading,
   the tail within 1.2 m of the bumpers. Grade from angle, offset and gap (A: 3°, 0.25 m, 0.5 m) and from how many
   pulls forward it took: "Docking" 0–15% of the pay. The bay's ghost on the ground while reversing, the lines
   turning green side by side; the post's metres measured to the bumpers; **the rear camera** on van, box truck and
   lorry (a key; guide lines that bend with the wheel).
3. **Pallets and the forklift** (F1a). Cargo of 8 places and up comes on pallets (4 crates, 6 churns, a hay
   stack, a timber bundle: `cargo.py`). **The forklift** (Blender, plan 92's rig: rear steer, a mast — raise,
   lower, tilt — forks that carry a pallet as a Jolt body): one a dock that makes or takes pallets. **The dock
   hand** (an NPC a dock, at work by the hour): with the back open and the truck in the bay, brings a pallet every
   12 s; E on the forklift takes it from him (he guides with his arms) — yourself, about 6 s a pallet if you're
   good. A pallet set down rough hurts its boxes. Unloading the same, the other way. No dock hand at night: yours
   to do.
4. **By hand and by trolley** (F8a). Loose boxes: lifted from the knees (a clip), carried by weight (the gait,
   the lean, breath after 30 s of a heavy one — slower, not stopped), **set down** (hold: slow, safe) or
   **dropped** (tap: a knock). Parcels stack to three in the arms (the view blocked a little; a sprint, a jump or a
   bump tips the top one off). Into the back is an act (the boot or door opened, the box slid in — where it lands
   is where it rides). **The trolley is a thing**: one in every van and at every dock; taken out, pushed, parked,
   tipped by a kerb taken wrong; six parcels or three crates; taken out at each stop.
5. **Securing** (F3a). The back's state on the Vehicle (open / shut / strapped): van and box truck — the doors,
   by hand (E at the back; a clip, a real swing and slam); pickup — the tailgate, and a strap across the bed (an
   act at each side: thrown over, ratcheted); trailer — the curtain or doors, a strap a row of pallets. Driving
   off open or unstrapped: the HUD says so once; boxes leave by Jolt — out of the back under hard throttle or a
   hill, over the side in a corner — and lie on the road **each its own** (S:1339: no pile), to be picked up again
   (yours for 4 min).
6. **A state a box, a rule a cargo** (F4a). A box: whole → dented → ruined, by its own knocks (BED knows which);
   models for each in `cargo.py`; drawn for all (an instance attribute). Rules in place of `frail`:
   - **crates** stack three high, the bottom takes the weight;
   - **milk** churns slosh — sideways g tips them, a tipped churn spills (a white trail);
   - **glass and tools** break at a small knock; "this way up";
   - **hay** is light and wide, catches the wind on an open bed over 60 km/h;
   - **timber** is long: tailgate down, a red flag, overhang that swings in a turn;
   - **food** cools (as now) and shakes (a tipped pizza, a spilled cup).
   A knock is heard and felt (a thud by weight and material, a scrape for a slide, a nudge of the camera);
   suspension sags and the body leans by the load's height (`setPayload`) on vans and pickups too; a crash, a
   roll, a fire reach the load.
7. **The receiver** (F6b). Someone at every stop: the resident, or who's there (a neighbour, a clerk, a dock's
   foreman for cargo) — walked out of the door (not popped), waiting on the step. E hands over as now. They look:
   a line by state (whole, dented, ruined), by time (early, on time, late), by warmth; **the ruined refused** (they
   push it back: it stays yours, unpaid); a foreman counts pallets off against the number. 30 lines in place of 4.
   The stamp says what counted: delivered, refused, docking, care, time.
8. **Pick-ups inside** (F7a). Diner, bakery, bar: in through the door to the pass — the cook cooks it (a wait to
   40 s if you're early: the order's clock starts when it's up), slides it over, says the door. The post office:
   the clerk brings the round's parcels from the cage to the counter, one by one, read off the list; the trolley by
   the door. Kitchens and the post office shut by the hour (no loads from them then).
9. **The courier** (F12a). **The thermal backpack** (an item from the dispatcher; worn on foot, bicycle, scooter):
   three orders, cooling at half speed; orders batched by the board (two or three doors, one kitchen or two);
   taking one out is an act (swung round, unzipped). Bicycles carry food (PLACES `bike_*`). The scooter's box four
   bags. A fall or a crash shakes what's in it.
10. **The lorry** (F5a). **Drop-and-hook**: the board's lorry loads are a trailer standing loaded in a yard (the
    depot's, a maker's); hitch (as plan 158: under 50°, 1.5 m/s), the legs wound up (a 2 s act), lines on; haul;
    back it into the receiver's bay (graded as phase 2, the trailer's wheels in the box) and drop it — legs down,
    unhitch; an empty one to take back for a bonus. A loaded trailer may be dropped anywhere (cars.ts:798 lifted) —
    it's still yours to deliver. **Dock loads** as phases 2–5, the curtain side open for the forklift. A shot
    trailer tyre mended at the depot's yard.
11. **Taxi** (F10a). The fare hails (an arm out, seen from 40 m); stop by them — they walk to the door they
    choose, luggage to the boot when they have it (you open it), belt, "where to". A mood a fare (in a hurry,
    nervous, chatty, sleepy, a tourist who wants the long way): what they say on the way (40 lines by mood, by
    what you do — a red light run, a jolt, the radio), what they tip for. The meter on the dash, ticking by metre
    and by second. Comfort (g, jolts, kerbs) and time weigh by the mood. They pay at the kerb, get out, luggage
    out; a second fare may hail on the way back.
12. **The bus** (F10a). The line's timetable on the dash (early, on time, late by stop); at a stop — in the bay,
    close to the kerb (graded light), doors (a key each: front, back), kneel; people get off and on one by one
    (real NPCs with somewhere to go: plan 143's riders), a stop bell from inside before theirs; pulling away with
    someone in the door refused; standing riders fall over under a hard brake (and say so). Paid a stop by
    timekeeping and ride.
13. **The board and what you're told.** The board's rows say what a load is: kg, pallets or boxes, fragile, the
    vehicle advised, the dock, the time (F9c: taken from anywhere as now). The run's card: the stops numbered (and
    on the radar), the back's state, each box's state as pips, docking, time. The done card's lines: base,
    distance, docking, care, time, tip. Off duty and why.
14. **Failing** (F11a). The dispatcher's word by cause (late, ruined, lost, stolen — 12 lines, at the window and
    on the phone); the run of clean deliveries (a small pay step each, to +10%) reset; that kind held back from
    you 5 min; the spill stays on the road till picked up or 10 min. `costs.loads` (pay for what's lost) on the
    Economy page, off.
15. **The people.** The dispatcher by the hour (two of them: day and night), with lines for the first load, a
    good run, a bad one; she hands over the backpack and the fleet's keys. Dock hands with a line or two each.
    Cooks, the post clerk, receivers by state.
16. **Ranks.** Courier: food, parcels, the backpack, scooter and van. Driver: cargo — pickup, box truck, the
    forklift. Hauler: the lorry (drop-and-hook), taxi. Senior driver: the bus, fragile loads (glass). **Fleet
    boss: express loads (a short clock, the best pay) and first call on the fleet.** No `""`.
17. **Sound** (CC0, `sources.json`): a scooter's engine; box thuds by material; a churn's clank and slosh; the
    roll-up door, a van's doors slammed; ratchet strap; pallet on forks, the forklift's motor and beeper; air
    brakes, the legs' winch, the kingpin's clunk; a trolley on paving; the kitchen's bell; the taxi's meter; the
    bus's doors, bell and kneel.
18. **Motion** (clips, hands on the things): the lift from the knees and the set-down, the stack in the arms,
    into the boot, the doors and the tailgate, throwing and ratcheting a strap, the legs' handle, the backpack
    swung round, the receiver's walk-out, look and refusal, the cook's slide over the pass, the dock hand's
    guiding arms, the fare's hail and getting in, riders boarding.
19. **Checks.** Shared (the bay's grade from pose; each cargo's rule; a state only worsens). World-server (a parcel
    stop answered; a back-in out of line refused, in line graded; pallets loaded one by one, the count right;
    driving off open spills each box, picked up again; a ruined box refused and unpaid; a trailer taken loaded and
    dropped in a bay; a batched food run from the backpack; a taxi fare by mood; a bus stop's on and off; a failed
    run holds that kind back). The 20-box browser run and the depot's frame time on a prod build (plans 151, 157
    Left). Live on the offline world; stills: the forklift at a dock, a strapped pickup, a spill on Main Street, the
    trailer dropped in its bay, the pass, the backpack, a fare, a bus stop.

## Progress

**Phase 0 — built 2026-12-05.**
- Parcels' stops carry their door's NPC (`npc`, `who`, tag `home`): the one who lives there takes it at the door
  (`takeFrom` / `answerDoor`). "Nobody in" is no longer rolled when the load is made (the one-door-in-four is gone):
  it's only a home whose NPC is out when you get there — the mat stays for that till phase 7 puts a receiver at every
  door.
- A lorry's load (`needs: "lorry"`) is the Hauler's: hidden from the board and refused under rank 3 (shared
  `LORRY_RANK`).
- A run in hand keeps its runner on duty: going off duty is refused till it's delivered or given back, and coming
  back into the game with a run still held is on duty again (`TransportHooks.has`, `jobs.loaded`) — a run finished
  off duty paid §0 in silence.
- Giving back a player's order clears its Drops' owners and what was aboard.
- Taking out at a stop: a cargo load of more than one comes out on the trolley (the client sent `trolley:false`
  always; parcels stay one a door).
- The shared test "Transport hires at the depot's window" fixed (plan 157's annex puts the hatch 2.75 m out).
- **Taxi and bus, read whole** (`taxiStep`, `roughRide`, `meter`, `busStep`, `busPay`, `busDoors`) — what's thin, for
  phases 11–12:
  - the fare boards by itself the moment the cab is stopped within `STOP_REACH`; no door chosen, no luggage, no belt;
  - one line getting in (`FARE.in`), three for a brake, two for a hit, two getting out — nothing on the way, no mood;
  - rough is only a brake over `HARD_BRAKE` or new dents; cornering, kerbs, speed and red lights don't count;
  - the meter is metres only (no waiting time), shown on the card, not on a dash;
  - getting out is at once at the stop — no paying, no second fare;
  - the bus: stopped within `STOP_REACH` of a stop for `BUS_HOLD_MS` with doors open by itself (`Vehicle.stop`),
    `busServe` moves riders; no kerb distance, no doors of the driver's, no bell, no timetable but each stop's "late".
- Checks: shared transport 17/17 (the red one green); world-server transport 9 + care 1 (the mat test skips: no
  home's NPC out in its cast — phase 7 rewrites it); server and client typecheck clean. The cargo test failed once
  in the full file and passed alone four times, with and without these changes (its random cargo).

### Phase 1 — docks (2026-12-05)

- **`shared/docks.ts`** (new): a dock is a **bay** on a wall — origin on the wall's line at the bay's middle, `a` the
  heading out of it (the cars' convention). `BAY` 3.4 × 9 m, apron to 12 m; bumpers 0.3 m off the wall.
  `bayOf(building)`: a depot's is its big door; any other's the first place a bay and its apron fit — **the back first,
  then the sides, the front last**; along a wall the middle, then toward the corners (0, ±0.3, ±0.45 of its free
  length). `bayFault`: no other building, no way (`wayOver`, now exported), no home lot, no other depot's yard, dry,
  no more than 1.2 m of rise, no tree, no street thing. `bayFor` keeps it by the building's rect. Also here, for
  phase 2: `bayPose` / `inBay` / `bayGrade` (the tail's gap, the tail's and the nose's distance off the middle line,
  the angle).
- **Where they came out**: all 13 docks have one. Depot its big door (south); barn and silo east; farmhouse,
  hardware, market, motors, gas, diner, boathouse south; skate hall and hotel north; the rest hut east. None on a
  street.
- **Server**: `dockAt` — the stop is a point in the bay 2.5 m out (`BAY_STOP`), `Stop.bay {x, z, a}` carried on it (a
  run's bay is the server's: a tree felled since can't move it under a run); with no bay anywhere, the door as before.
  The back-in is still by reach this phase (the bay's check and grade: phase 2).
- **Client** (`tp/transport3d.ts`): the kerb bay and the yard bay are gone (`kerbOf`, `kerbBay`, `yardBay`); one
  `bayGroup` — sides, mouth, a white middle line to back along, the apron dashed, the wall's end hatched, the words,
  all in metre lengths lying on their own ground; on the wall a roll-up door in its frame, a kerb, two bumpers, a
  lamp over it; a **signal** (red over green) at every bay and at every depot's big door: green = my run's dock,
  red = somebody else's vehicle standing in it. The guide post beside the bay counts the metres to the bumpers.
- Not done here: the wall's door is drawn, not the building kit's own (no opening cut in the wall); the depot's two
  side doors' own lamps stay as they were (the signal is the big door's). Not looked at in the game yet — stills
  with phase 19.
- Found by the tests: since phase 0 hid the lorry's loads under rank 3, a board whose only cargo was a lorry's
  showed a Driver none (two world-server tests red about one run in three). `makeCargo` now makes a smaller one
  whenever no cargo a Driver may take is on the board.
- Checks: shared docks 4/4, transport 17/17; world-server transport 9/9 (the two that were red four times running);
  server and client typecheck clean; biome clean but the old unused import.

### Phase 2 — the back-in, graded (2026-12-05)

- **Shared**: `docks.ts` is now the bay's geometry alone (light: the HUD's and `transport.ts` import it) and
  `dock-sites.ts` the search in Grounds (`bayFault`, `bayOf`, `bayFor`) — `transport.ts` importing the first had
  pulled all of Grounds onto the page. `backBody` (what's backed in: a lorry's is its trailer), `dockPose`,
  `dockLetter` (A ≥ 0.85, B ≥ 0.6, C ≥ 0.3, D), `payFor`'s `dock` (to +15% of a cargo load's pay after time and
  damage), `LoadDone.dock / dockG`, `RunView.docks`, `REAR_CAM` (van, box truck, lorry, bus, plough truck).
- **Server**: `dockedAt` — at a dock with a bay only **in the bay** counts (≤ 12°, the tail ≤ 1.2 m from the bumpers,
  the body between the lines); out of it the driver is told which (nose in, crooked, far, over the lines) — once a
  stop, the client asks once. Each back-in's grade kept (`Run.docks`), "Docking: A" said; a pull forward by the
  bay (backing, then forward again within 26 m) takes a fifth off the next grade. The done card's line is the mean.
  By hand at a vehicle's back as before (not judged).
- **Client**: the load asked for once the tail's on the bay's ground (the server judges); the bay's **ghost** while
  backing — its two sides and its bumper line amber, each green once that side of the body is inside it (the
  bumper's: close enough and straight); the done card's "Docking B +§". **The rear camera** (P; the keys' slip says
  so on those vehicles): on the tail — a lorry's, its trailer's — high, looking back and down, 96°; guide lines
  (`tp/car/rear-guide.ts`) from the two back corners over the next 6 m, red / amber / green with bars at 1, 3 and
  5 m, **bending with the wheel** (a bicycle model about the rear axle; which way a turn of the wheel turns it is
  learned from the car as it moves); a trailer's straight.
- Checks: shared docks 5/5 (the grade from pose, the pay) + transport 17/17; world-server: a new test — a van
  crooked in the bay isn't loaded, straight it's loaded at once and graded A, short of the bumpers not unloaded,
  a little off the line unloaded and graded lower, the docking paid — green twice, with the cargo, hire and
  parcels tests; typechecks clean. Not looked at in the game (the ghost, the camera): stills with phase 19.
- **Looked at in the game** (a prod build on :3114, my own offline world on :2667, `e2e/zz-docks168.mts`: a still of
  the market's, the barn's, the hotel's, the depot's, the gas station's and the skate hall's): every bay on its
  wall, the door, bumpers, signal and lines right. Fixed from the stills: the words read from the way in (they were
  upside down), a concrete pad under the bay and its apron (the hotel's and the market's were painted on lawn), the
  rear camera 0.3 m clear of the tail (it was inside the van's body). The guide lines bend with the wheel.

### Phase 14 — failing (2026-12-05, built ahead of 3–13)

- `finish(r, failed, why)`: late (out of time), ruined, lost, stolen, quit (given back), fare. For the first four:
  one of twelve dispatcher lines (`FAIL_LINES`), the chain ended, **that kind held back five minutes** (`heldBack`;
  refused on taking, the phone board's row says so, `BoardLoad.held`), the done message carries `why` and `held`
  (the big line names the cause). A failed run's boxes lying about stay on the road as loose ones (ten minutes)
  in place of vanishing. `costs.loads` on the Economy page (shared, API validation and clean, the admin tick), off:
  on, a failed load's pay is charged to who took it.
- Checks: `transport-fail.test.ts` (out of time → the word, why, held, refused, given again) green; typechecks
  clean. Not done: the API's Pest for the new key (run only on in-memory sqlite); the dispatcher's lines at the
  window itself (phase 15).

### Phase 13 — the board and what you're told (2026-12-05, first part)

- The phone board's rows: the load's weight (kg), "fragile" (crates, milk), "back in at the dock" where its docks
  have bays, "vehicle advised" in place of "needs" (F9c: any load taken from anywhere), the time. My run's row and
  the run card: each back-in's grade (A–D). The run card's stops numbered. Off duty: the phone says why the board
  is shut and where to go on duty.
- Waits on later phases: the back's state (5), each box's state as pips and the done card's care line (6), the
  stops on the radar numbered (with 7).

### Phase 16 — ranks (2026-12-05, first part)

- Every rank opens something: Courier food and parcels; Driver cargo; Hauler the lorry (phase 0) and taxi; Senior
  driver the bus; **Fleet boss express loads** (`EXPRESS`: 60% of the time, 160% of the pay, 150% of the XP) — one
  on the board at a time, over and above its kind's share (the ranks under don't see it, and it never takes a
  kind's last slot), "EXPRESS" on the phone's row. The job's perks say so (no empty one).
- Waits: the backpack (9), the forklift (3), glass for the Senior driver (6), first call on the fleet.
- The API's fixture of the default economy has `costs.loads` (the shared test that compares them).

### Phase 3 — pallets and the forklift (2026-12-05, part a: the rules)

- From the map of the code (an agent's read): no vehicle steers by its rear wheels (drive.ts `defOf` steers the
  front axle; Jolt takes a steer angle a wheel, the input is one for all), none has a key-driven part told to the
  others (the plough's blade never moves); `Vehicle` is at 53 of 64 fields; pallets are already models in
  `depot.glb` (`pallet`, `palletload`, `palletstack`); the depot's fleet is by position (append, and
  `DEPOT_BAYS_LOCAL` with it); a folk NPC with an act is job-folk.ts + grounds-life's `folk`.
- **Built**: `PALLET` (crate 4, milk 6, hay 4, timber 4, tools 4 a pallet), `palletOf` / `palletsOf` (a load of 8
  places and up), `DOCK_HAND_MS` 12 s. Backed into the bay with a load on pallets, nothing's at once any more:
  **the dock hand's job** (`Run.job`) — a pallet every 12 s in (while there's room) or out, as long as the truck
  stands in the bay; pulled out, he stops ("Out of the bay"), backed in again he goes on. The run card says
  "Dock hand loading · 3 pallets · 9 s". Loose loads (under 8 places, parcels) as before: at once.
- Not yet: the forklift itself, the dock hand seen (he's a rule so far), pallets drawn in the back and on the
  dock, a rough set-down, no hand at night.


### Phase 3 — the forklift (2026-12-05, part b)

- **The vehicle**: `forklift` a `CarKind` (specs.ts `FORKLIFT`: 3.2 t, 18 km/h, front drive, `rearSteer` — drive.ts
  steers the rear axle the other way; no other spec has it), its model `work.py forklift()` (a counterweight, an
  overhead guard, a beacon; `mast` and `forks` groups on pivots, `forks` hung on `mast`), 415 KB + mid + far, in the
  budgets as it is. A small diesel's voice, the small horn.
- **Where they live**: one in every depot's fleet (`depot-7`, past the scooters — `DEPOT_FLEET`, `DEPOT_BAYS_LOCAL`
  appended) and one beside every dock's bay with room for it (`dock-sites.ts yardOf`: the pallets' place 3.5 m off the
  bay's middle line and 3.4 m out, the forklift past them 5.6 m out — clear of the bins and steps a building's kit
  stands along its back wall —, the side with clear ground: 11 of the 12 docks have room, the gas station none) —
  `dock-fork-<building>`, Transport's as the depot's are (role `depot`). Not moved with a building God mode moves
  (HOME_CARS is the code's).
- **The forks**: I up, K down, held (no diff to lock on it; M mutes) (`CarInput.mast`); `Vehicle.fork` (×100, the driver's word ten times a second,
  `car:fork`) and `Vehicle.pal` (what's on them, the server's) — Vehicle at 55 of 64. Seen by everyone (glb.ts
  `setFork`: the carriage up the mast, the mast tipped back with a pallet on, the pallet itself — `tp/pallet.ts`, a
  few boxes by cargo).
- **Yours to do** (F1a): on a forklift with the truck in the bay, the dock hand leaves the pallets to you
  (`dockHand.self`). Loading: forks down and stopped at the pallets' place (`Stop.stack`) takes one; forks up and
  stopped at the truck puts it in. Unloading the other way: up at the truck, down at the dock. No key: where the forks
  are says it. Carried higher than 0.55 faster than 3.2 m/s it's off the forks, its boxes lost; set down still moving,
  one's hurt. Off the forklift (or the truck out of the bay) with one on the forks: it's back where it came from.
  The run card: "On the forklift · 3 pallets · forks down, at the stack · I up K down".
- **Seen**: my run's pallets stand in two rows by its dock (those still to load at the pick-up, those set down at the
  drop).
- Tests: shared 150 green (depots: the fleet's eighth bay; the docks' forklifts not counted as a depot's fleet);
  the server's "the forklift: on one, the pallets are mine…" (a box truck in the bay, loaded and unloaded pallet by
  pallet). `lorry-trailer-far.glb` is over its triangle budget in life-budget.test.ts — as it was before this.

### Phase 3 — the dock hand (2026-12-05, part c)

- **Seen**: a dock hand at every dock with a bay (job-folk.ts: 13 of them, a name each, a hi-vis vest and a beanie),
  between the bay and his pallets, by day — `DOCK_HAND_HOURS` 6 to 20; off shift he's gone (a `shift` folk: away when
  its spot's null). He greets ("Back it in straight and I'll load you. Or take the forklift."); his arms up
  (`act` wave, till phase 18's guiding clip) while he's at work on a truck in his bay (`transport.handAt`).
- **No hand at night**: backed in with pallets outside his hours, told so ("No dock hand at this hour: the pallets are
  yours. Take the forklift.") — the job stands, nothing moves till you're on the forklift; the run card says it
  (`dockHand.night`).
- `transport.offer(from, to, cargo, n)`: a cargo load laid on the board by hand (the tests': the board's own are by
  chance).
- Tests: `transport-night.test.ts` (no hand: told, nothing loaded); the forklift's test on a laid load (it waited on
  the board's chance before: red one run in three after other tests had taken the cargo).
- Left of phase 3: pallets drawn under the boxes in a truck's back (the boxes are, as before), a pallet as a Jolt body
  (it rides the forks as a model), the forklift's own sounds (phase 17), the guiding clip (phase 18).
### Phase 4 — by hand and by trolley (2026-12-05)

- **E, and E held** (F8a): a pick-up or a take-out on E is one in the hands; held, the trolley (small things, two or
  more left) — `transportHold` off focus.ts's hold, the prompt says "— hold: the trolley (4)". It was picked for you
  before.
- **Parcels stack to three in the arms** (`ARMS_STACK`): E again at the pick-up, "One more on the stack · 2 of 3".
  Its count rides in `Player.heldAt` (2…3: `armsStack` — no new field), drawn stacked for everyone. With a stack you
  may run and jump (parcels only: every other load is a walk still) — and a sprint, a jump, a hit or a fall has the
  top one off (`KNOCK.tip`), yours to pick up.
- **G held sets down, G tapped drops** (350 ms): dropped is a knock (`KNOCK.drop` of its `frail`, by its share of the
  load), said once ("Hold G to set it down"). A trolley's always parked.
- **The trolley over a kerb** at a walk's full pace tips (`transport:tip`, its pusher's client sees the step: 7 cm or
  more over a pace, faster than 0.9 m/s): its stack on the ground, knocked (`KNOCK.trolley`). Eased over, nothing.
- **Out of breath**: a heavy one (`carryWeight` ≥ 0.45: a crate up) carried over 30 s — the walk 20% slower till it's
  set down; the card says so.
- Tests: shared `armsStack`; the server's "parcels by hand: three stack in the arms, a sprint tips the top one,
  dropped they're knocked"; the trolley round as before.
- Not seen live yet (with phases 5–6's probe). Left: the stack's own carry pose (phase 18).

### Phase 5 — securing (2026-12-05)

- **The back's state** (F3a): `BACK` bits — open, strapped — a vehicle, kept by the server by the vehicle's key
  (`backs`), told to all with `transport:seen` (`backs`), on my run's card with each vehicle (`aboard[].back`: open /
  shut / loose / strapped). No Vehicle field spent. `backOf(kind)`: doors (van, box truck, the trailer), a tailgate
  (pickup); a boot, a scooter's box: nothing to open, nothing to forget.
- **By hand**: a load goes in or comes out through an open back only ("Open its back first."). E at the back opens
  it; open, E takes out (held: the trolley) and **G shuts**; with nothing to take, E shuts. A pickup's load, its
  tailgate up, is loose till it's **strapped** (E beside the bed or at its back); opened, the strap's off.
- **At a dock** the dock hand opens the back himself as he starts; at night it's yours (on the forklift at a shut
  back: "Its back's shut: open it first."). "Loaded… Shut the back." was said already: now it means it.
- **Driven off** with it open, or a pickup's load loose: said once (again after it's been put right). The driver's
  Jolt bed loses its tail's wall while it's open (`bedSolids(…, back)`): the boxes slide out under the throttle, up
  a hill; strapped, an open bed has a lid a stack's height over its walls — nothing goes over the side.
- **A spill lies each box its own** on the road (twelve, the rest one pile with the last), yours to pick up.
- **Seen**: the doors / the tailgate stay open on the model, parked and driven (`lids`, by `transportBacks`); two
  ratchet straps over a strapped pickup's load, for everyone (`StillLoad.setStrap`, the driver's `CargoBed`).
- Tests: shared `backSecure`; the server's by-hand test now through the van's doors and the pickup's tailgate and
  strap; "driven off with its doors open: told once; what falls out lies on the road each its own".
- A parked vehicle with its back open keeps its whole model to 40 m (`OPEN_BACK_NEAR`): a merged one's doors
  don't swing.
- Left: the trailer's doors and the depot pickup's dropside bed (`pickup-flatbed`) have no part to swing; the acts' clips (doors, strap: phase 18);
  the slam and the ratchet (phase 17).

### Phase 6 — a state a box, a rule a cargo (2026-12-05)

- **A box's state** (F4a): whole → dented → ruined (`BOX`), only ever worse. The server keeps how many of what's
  still mine are dented and ruined (`Run.dent`, `Run.ruin`, `strike(r, j, n)`), told on the run (`dented`,
  `ruined`) and to all with what's aboard (`transport:seen`: `[cargo, n, dented, ruined]`).
- **A rule a cargo** (`RULES`): the knock that dents one, that ruins one — tools break at a knock a crate shrugs
  off, hay never; **milk** churns tip (the driver's Jolt box on its side: `transport:knock { tip }` — spilled,
  ruined); **hay** is off an open bed in the wind over 60 km/h unless it's strapped (a bale every 3 s, on the road,
  mine to pick up); **timber and logs** ride over a let-down tailgate — strapped is all they need (`loadSecure`),
  a red flag on their end. Each rule's line on the run's card.
- **What knocks**: the driver's boxes by how hard they hit (as before, now a box each), a drop (G tapped), the top
  parcel off the stack, a tipped trolley, a spill out of the back, a fall with it in the hands (`KNOCK_J`).
  A vehicle burnt out takes its load with it.
- **Seen**: the dented darker, the ruined dark and crushed — in others' and parked vehicles (`StillLoad`, an
  instance's colour and scale) and on the driver's Jolt boxes; a pip a box on the run's card (■ ◩ □).
- **Heard**: a thud by how hard, in the cab.
- `Run.damage` (the pay's care) stands as it was beside it; the receiver's refusal of the ruined is phase 7.
- Tests: shared `boxAfter` / `loadSecure`; the server's spill test goes on — the two that fell are dented, a hard
  knock ruins the one aboard, a light one does nothing.
- Left: a model a state in `cargo.py` (a tint and a crush stand in); the milk's white trail; crates' "bottom takes
  the weight"; glass (a new cargo: with phase 16's fragile loads); the camera's nudge; the body's lean by the
  load's height.

### Phase 7 — the receiver (2026-12-05)

- **They look at it** (F6b): a hand-over is `receive(r, g)` — the good ones taken first (`handOver`), **the ruined
  refused**: unpaid, out of the run, counted (`Run.refused`, the done card's "1 refused (ruined): unpaid"; a run
  with nothing taken fails as "ruined"). By hand at a door, at a dock at once, and pallet by pallet off the forks
  ("Refused off that pallet: 2 ruined.").
- **30 lines in place of 4** (`RECEIVER`, `receiverLine`): refused, dented, then by warmth (food: hot, warm, cold)
  or by the clock (`handedWhen`: early under 60% of its time, on time, late); a dock's foreman counts ("All there.
  Signed." / "You're short. I sign for what I see."). Said by whoever came to the door, and on the stamp.
- **The stamp says what counted**: "Delivered · 2/3 — dented · late", "Refused · 3/3", the line under it; its pay
  is what was taken.
- Tests: shared `handOver` / `handedWhen` / the 30 lines; the server's spill test to its end — the two dented taken
  (and said so), the ruined one refused, paid for two.
- Left: the walk-out is plan 151's `answerDoor` as it was (a clip: phase 18); a dock's foreman is the dock hand —
  his line is on the stamp, not over his head.

### Phase 8 — pick-ups inside (2026-12-05)

- **At the pass, at the counter** (F7a): a food order or a parcel round taken while someone's at work in its
  building (a placed NPC with a job there, plan 123: `npcMind.passOf(building)` — before them, where customers are
  served) is picked up **there** (`Stop.inside`, the run's `from` moved to it; within `PASS_REACH`): in through the
  door. At the door: "Inside: at the pass." Nobody at work there: at the door, as it was.
- **The cook cooks it**: from when it's taken, up in 12–40 s (`COOK_MS`; `Run.upAt`) — early, "Still cooking: 9 s."
  on the prompt and the card; the order's own clock starts when it's in your hands, as before. Slid over, the door
  it's for said ("Order up — Ana · House 3. Still hot!").
- **The clerk brings the round's parcels** to the counter one every 4 s (`CLERK_MS`), the first there: "3 on the
  counter" on the card; none yet — "The clerk's fetching the next one."
- **By the hour** (`SHOP_HOURS`, `shopOpen`): the diner never shuts, the bakery 5–19, the bar 16–3, the post office
  8–20 — the board makes no load from a shut one. (`YUTOPIA_SHOPS_OPEN` for a test that needs them all.)
- `transport.offerFood(kitchen)`: a food order laid on the board by hand (the tests').
- Tests: shared `shopOpen`; the server's "picked up inside: at the pass before the cook — early, it's still
  cooking; the clerk brings parcels one by one" (a cook and a clerk placed as God mode lays them).
- Left: a pass or a counter on another floor than the ground's (the door then, as before); the trolley standing by
  the post office's door; the slide's clip (phase 18); the kitchen's bell (phase 17).

### Phase 9 — the courier (F12a) — done

- **The thermal backpack**: a food run's courier wears it — on foot, on a bicycle, on a scooter (`packWorn`), never
  in a car — from the moment the run's taken to its last door; everyone sees it (`WORN.thermal`, bit 64 of
  `Player.worn`, kept through `wear()`); an orange insulated bag on the back, leaning with it (`thermalPack` in
  `cargo3d.ts`, `gearShow("thermal")`). Not an item of the pockets: the run's own, as the trolley is.
- **Into it, hands free**: at the kitchen every order of the run goes into the backpack at once (`Run.pack`, up to
  `PACK.holds` 3; `RunView.pack/packOn`) — the hands stay empty, so a bicycle's ridden with both. "Into the thermal
  backpack · 3 orders"; on the card "3 in the backpack".
- **Batched orders**: 45% of the board's food (`PACK.share`) is two or three doors from the one kitchen, each a home
  of its own (`makeFood(from, doors)`; NPCs with a home first, then doors in town), priced over the whole way. One
  out a door: "Hand over from the backpack · Ana · House 3"; each door its stamp, its line, its NPC fed there.
- **Half the cooling** (`PACK.cool`): in the backpack the order's clock is held back by half of each tick — its
  warmth, its pay's time and its time out all the same clock.
- **A fall shakes them**: a hit, a fall or going down with orders in it knocks every one (`PACK.fall` through
  phase 6's `strike`, and the run's damage) — nothing on the ground, "The backpack took a knock."
- **The scooter's box**: four bags (`PLACES.scooter` 1 → 4).
- `transport.offerFood(kitchen, doors)` for the tests.
- Tests: shared "the thermal backpack: on foot, a bicycle, a scooter — never in a car"; the server's "three doors'
  orders in it, cooling at half pace, a fall shakes them, one out a door"; the food run and the knocked-down tests
  rewritten for it (in the backpack, not in the hands; shaken, not dropped).
- Left: the backpack off and on as a clip (phase 18); a jump alone doesn't shake it (a fall does); pizza boxes ride
  in it as bags do; first person doesn't draw it (as the Strike pack).

### Phase 10 — the lorry: drop-and-hook (F5a) — done

- **A trailer standing loaded** (`Load.hook`): 60% of the board's lorry loads (`HOOK.share`; both docks with a bay)
  — "drop-and-hook: a loaded trailer" on the board. Taken, a town lorry's trailer (the nearest the depot parked
  with its trailer on, nobody's own, empty: `hookLorry`) stands in the sender's bay, loaded (`hookDrop`: straight,
  its doors 0.8 m off the wall; `Run.hook`, the load aboard that lorry's key, nothing left to pick) — its tractor
  bare where it's parked. No lorry free: a dock load as any other.
- **Hitch** as plan 158 (under 50°, 1.5 m/s, the legs' 2.2 s act): the leg's marker on the trailer (`tag:
  "trailer"`), the card "Back under the trailer · Sawmill", then "Back it into Hardware's bay and drop it"
  (`RunView.hook` yard · on · off, `hookCar`).
- **Dropped in the receiver's bay = delivered**: the unhitch at the fifth wheel (`transport.unhitch`, looked at
  while it's still on) — in the bay (phase 2's rule, the trailer's body) it's graded as any back-in, the foreman
  counts it off (phase 7), the run's paid. Stopped in the bay still hitched: "In the bay. Get out and drop it."
- **Dropped anywhere**: cars.ts's "Unload it first" lifted — a loaded trailer let down short is still the run's
  ("Dropped here — its load's still yours"), the leg back on it; its load drawn in it where it stands
  (`vehicleAt` by the dropped trailer). Another tractor backing under it takes its load with it (`rehitch`).
- **The empty one back**: hitched again and stood in the depot's yard within 15 min (`HOOK.back`, 60 m of the
  depot), a quarter of the load's pay and xp on top ("The empty trailer's back in the yard."). Left there, or a
  run failed with its trailer out: the yard fetches it onto its tractor once that's parked.
- **A shot trailer tyre** mended in the depot's yard: the lorry stopped there by someone on duty (`carRig.mend`).
- `room.carRig` (cars.ts): a lorry's rig read and set, every lorry, the mend. `transport.offerHook` for the tests;
  `YUTOPIA_HOOK_BACK_MS`.
- Tests: shared "a trailer stood in a bay is in it"; the server's "drop-and-hook: a trailer standing loaded in the
  yard, hitched, dropped short (still mine), dropped in the receiver's bay (delivered), the empty one back for a
  bonus". The transport tests keep the shops open whatever hour the room woke at (`YUTOPIA_SHOPS_OPEN`: phase 8's
  hours had the parcel tests red at night), the courier test a sandbox of its own.
- Left: dock loads into a hitched trailer by forklift through the curtain side are phase 3's as they were (its
  side isn't drawn open); a maker's own trailers (every one is a town lorry's); the empty one's own marker.

### Phase 11 — taxi (F10a) — done

- **A mood a fare** (`FareMood`: in a hurry, nervous, chatty, sleepy, a tourist; `MOODS`): drawn as the call's
  taken, said as they get in ("Ana got in — a tourist. To the church."), on the card with what they tip for.
- **What they say** (`FARE_LINES`, 67 lines by mood and by what happened; `fareLine`): getting in, on the way
  (every 9–30 s by the mood — a sleepy one snores), a hard brake, a hit, going fast (over 21 m/s: cheered by one
  in a hurry, a fright — a hard brake's worth — for a nervous one), the radio switched on (`transport:radio` from
  the driver's client), the case, paying (a good ride, a bad one).
- **What they tip for** (`payFor`'s `mood`, `route`, `meterS`): how much early swells the tip and late takes off
  the fare (in a hurry ×2; a tourist never minds the clock), how much a rough ride takes off (nervous ×2, sleepy
  ×1.6, in a hurry ×0.5), a tourist's long way (the meter 1.25× the route: the tip half as much again).
- **The meter by the second too** (`METER_SEC` §0.15 at rank 1, on `meter(m, s)`): stopped, it still ticks; the
  card's meter and the pay both.
- **A case for the boot** (by the mood: a tourist 80%): the boot's lid up, a moment (`LUGGAGE_MS` 2.6 s) before
  they get in, and again before they pay — "A case for the boot — a moment."
- **A second fare** hails near by (40%, within 180 m of the kerb the last got out at): on the board, said.
- Tests: shared "the fare's mood: what weighs on the tip; the meter by the second; forty lines and more"; the
  server's NPC taxi test reads the mood, the line, the meter ticking stopped.
- Left: the driver opening the boot himself (it opens by itself: the lid's act), the case drawn in the hand and
  in the boot, the belt's click, a red light run (no lights in town) — the clips and props are phase 18's; a
  player fare has no mood.

### Phase 12 — the bus (F10a) — done

- **The timetable on the dash**: each stop due at its share of the line's time (`busDue`, `Stop.due`); the card
  says the stop ahead against it — "on time 0:42", "late 0:15", "early 1:10" —, and each stop's served early, on
  time or late (`busWhen`, `Stop.when`; early is 45 s and more before it's due).
- **Its doors are the driver's**: 1 the front, 2 the back (`transport:bus`, `Run.doors`, `BUS_DOOR`), stopped
  only ("Stop first: the doors stay shut on the move."); nothing's served with them shut — told after 2.5 s at a
  stop ("Open the doors: 1 the front, 2 the back — 3 kneels."). One door only: getting on and off takes 1.4× as
  long; **knelt** (3): 0.75×. Shut before everyone's on: they wait, the hold starts again.
- **Pulling away with someone in the door**: the driver's client holds the bus on its brake while a stop's being
  served with a door open ("Someone's in the door"); got round, the server counts it as a hard brake ("Hey — the
  doors!"). After the stop's served the doors just shut as it moves off.
- **The bell**: a rider aboard for the stop ahead rings it 140 m before (`room.busRiders`, `transport:bell`):
  "Next stop, please!", 🔔 on the card.
- **Standing riders**: a hard brake or a hit with riders aboard — one goes over and says so ("Ow! I was
  standing!"), the driver told.
- **Paid a stop by timekeeping and ride** (`busRide`): the stop's share by its time as before, × the ride — a
  tenth off each hard brake or hit since the last stop (three at most), a tenth on at the kerb (`kerbGrade`: the
  bus within 2.5 m of the stop's point; on the card "kerb 80%"), a tenth off for running early.
- Tests: shared "the bus: a timetable by stop, the kerb's grade, what the ride does to a stop's pay"; the
  server's bus shift opens its doors itself now.
- Left: each door drawn on its own (the two open and shut together: `Vehicle.stop`), the kneel drawn, the
  bell's own sound (phase 17 — a beep for now), riders drawn standing and falling (they sit; phase 18's clips),
  the bay's lines at a stop.

### Phases 13 and 16 — the rest — done

- **13**: a round's stops numbered on the radar and the marker ("2/5 · House 3"); the done card says how far it
  was (`LoadDone.dist`). (The back's state, the pips, the docking and care lines came with phases 5–7.)
- **16, glass** (`CargoKind` "glass", `GLASS_RANK` 4 — the Senior driver's): frames of panes on edge from the
  hardware store's dock, two to four a load; the least knock cracks a pane (`RULES.glass`: dent 0.12, ruin 0.3 —
  a knock a crate shrugs off), laid over it's gone (`tips`); "glass: on edge, strapped, slowly" on the board's
  row; hidden from the ranks under, refused if asked for; never the only cargo load a Driver could have had. Its
  held kind (`load_glass`), its box, its model (a timber frame, pale green panes; procedural).
- **16, first call on the fleet**: the Fleet boss, on duty, calls the fleet home from the phone ("The fleet") —
  every depot vehicle parked about, empty, nobody by it, comes home fuelled (`transport:fleet`,
  `carSeat.chop`). `TransportView.rank`.
- Test: shared "glass: the Senior driver's — a knock a crate shrugs off cracks a pane, laid over it's gone".
- Left: glass's own Blender model in cargo.glb (procedural till then); a glazier's as its sender (the hardware
  store's dock sends it).

### Phase 15 — the people — done

- **Two dispatchers by the hour** (`DISPATCHERS`: Marta 6–18, Joaquim the night; `dispatcherAt`, `dispatchLine`):
  a word for the shift's first load, for a good run (whole, on time, nothing refused, no rough ride — most
  times), with the backpack (the shift's first food), with the fleet's keys (its first cargo), going off duty;
  on the feed under their name ("Marta: “Clean run. That's how it's done.”"), and said aloud by whoever God mode
  has at work at the depot's window. A bad run's word is phase 14's.
- **Dock hands, a line or two each** (`DOCK_HAND`, `dockHandLine`: the same man at the same dock says the same
  couple of things): as the truck's backed in, as he's done.
- **The cook** asked before it's up (`COOK_WAIT`), **the clerk** with the round's first parcel (`CLERK_SAYS`);
  receivers by state are phase 7's.
- Tests: shared "the people: two dispatchers by the hour, a dock hand's couple of lines by his dock"; the food
  run's test hears the dispatcher.
- Left: the dispatchers as bodies of their own at the window (they speak through whoever's placed there); the
  hand-over of the backpack and the keys as an act (phase 18).

### Phase 17 — sound (done)

- Recordings, all CC0 (Freesound; `tools/sfx-transport-search.mjs` → `tools/sfx-transport.json` →
  `LIST=tools/sfx-transport.json DIR=transport node tools/sfx-weather.mjs` → `public/sfx/transport`, 35 files, credited
  in `public/sfx/CREDITS.md`): a cardboard box, a wooden crate, a metal canister (the churn) and a bottle's slosh (what's
  in it), glass rattling in its frame, a metal door slid up, a ratchet strap, air brakes, a ratchet winch, a pallet
  jack's wheels on concrete (the trolley), a knock, a doorbell, a service bell (the pass), a relay (the meter), a bus's
  doors, a Routemaster's bell. CC0 needs no credit, so they're in CREDITS.md with the other sounds, not in
  `tools/art/life/sources.json` (plan 75's list of CC-BY works).
- `transport-sound.ts`: every kind plays its recording, its synthesized one kept under it as the stand-in. New kinds:
  `crate`, `churn` (clank + slosh), `glass`, `pallet`, `strap`, `vandoor` (the cars' van door), `winch`, `kingpin`,
  `pass`, `busbell`. `thudOf(cargo)`: a load set down or knocked in the back sounds of what it's made of.
- Wired: a strap pulled; a van's back (its own door, not a thud); the kingpin home / the legs wound at `car:coupled`,
  for all near; a pallet on or off a forklift's forks; the pass's bell as my order's done cooking; a doorbell (food) or a
  knock (a parcel) before the register at a hand-over; the bus's bell (was the reverse beeper); the bus's doors and its
  kneel as the driver keys them (were played on the hold, from before phase 12).
- Left: picked by titles, not by ear — a `/dev` page to audition isn't made; nothing fitting found for a pallet, the
  kingpin and a bus kneeling (made from the others, or synthesized); the scooter's engine is the cars' two-stroke set
  (plan 92), the forklift's motor the cars' too.

### Phase 18 — motion (done)

- The jobs' own acts, one body's (`JOB_ACT_MS`, shared `actions.ts`), posed in `chars/anim/acts.ts` `jobAct` (the
  hands to where the thing is, over the stand — the same road as a wave or a hand-over, `Player.act`/`Npc.act`, no
  new field): `strap` (thrown up and over, then both hands at the ratchet, the right pumping), `tailgate` (both hands
  on it through its arc — a van's doors too), `crank` (bent to the legs' handle, the right hand round four times, the
  left on the frame), `pack` (the right hand back over the shoulder to the backpack, then out with what was in it),
  `look` (a box turned in the hands, the head down to it), `refuse` (the palm up between them, the head shaken).
- The server starts them: `transport:back` (strap; open/shut), a hand-over out of the backpack (in place of the
  give), `car:unhitch` on foot (cars.ts), and the receiver — `npcMind.gesture(key, act, ms)` — a dented box looked
  over, a ruined one waved off, 0.9 s after they've taken it.
- Already there, kept: the lift from the knees and the set-down (plan 151's dip), the stack in the arms (phase 4),
  the receiver's walk-out and the cook's hand-over (plan 151 `answerDoor`/`handOver`), the fare's wave at the kerb
  and getting in (plan 145).
- Tests: `feel.test.ts` (each act's hands at work within reach, let go at its end; the strap over the head; the
  crank round), `transport.test.ts` (strapping is seen).
- Left: captured clips (these are keyed by hand, like the socials before plan 137); into the boot as its own act;
  a dock hand's guiding arms and riders boarding a bus — neither has a body (the dock hand is a clock, the riders a
  count).

### Phase 19 — checks (done)

- Suites, all green on the last commit: shared `transport.test.ts` 28; world-server `transport.test.ts` 16 (a parcel
  stop answered, the back-in graded, pallets one by one, driven off open, drop-and-hook, the backpack, the pass, a
  taxi fare, the bus's doors), `transport-night`, `transport-fail`, `transport-care`; the client's `feel.test.ts`
  (the acts). Typecheck clean (client, world-server).
- Live, a prod build (`.next-prod10`, :3114) on the offline world (:2667) — `e2e/zz-back168.mts`,
  `zz-fork168.mts`, `zz-live168.mts` (untracked probes): hired at the window; a batched food run taken, the thermal
  backpack worn, cooked at the pass, into the pack, handed at a door, paid; the forklift driven, its forks up and
  told; the pickup strapped; a lorry's trailer let down by hand, standing on its legs; the six acts on the body; the
  taxi's card with a mood and the bus's with its timetable, doors and keys (the HUD's store stood in: ranks 3–4).
- Found live and fixed: `social.ts` ended any act that isn't a social one at its next look (200 ms) — the jobs'
  acts never showed; they live their `JOB_ACT_MS` now (tested: still strapping half a second on).
- Left: the 20-box browser run and the depot's frame time on a prod build (plans 151, 157 Left — still not
  measured); a spill on Main Street and a real taxi fare / bus stop seen live (rank 2–4 flows are the server
  tests'); one live food run in three didn't hand over at its door (the probe's teleport, not looked into).
