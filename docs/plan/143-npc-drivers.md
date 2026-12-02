# Plan 143 — NPC drivers: cars and the bus

Asked 2026-12-02:

> NPCs (The ones we create by god mode) and cars!
> Lets remove the ghost cars and bus we have and add real npcs doings that works
>
> Cars:
> Assign a car to a NPC and a mode called drive by, so that NPC will drive in all roads, we can define if its gonna
> be by their region or just all roads
>
> Bus:
> We can define a bus driver that will pass in the roads
> I think bus is not on God mode
>
> If theres something in front of the car/bus, their inteligence should made them go around or something to go back
> to the road
>
> Use GTA San andreas mechanics NPC as inspiration

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one.** All as recommended except F7:
- **F1a** traffic, the long road's bus, the campus shuttle and the visitor go; the plough becomes an NPC's job
  (drive mode `plough`);
- **F2a** a God-mode vehicle home they own;
- **F3a** GTA: a parked one taken, a driven one jacked (the driver pulled out, flees or fights);
- **F4a** their roads picked in God mode, or All roads;
- **F5a** SA cruising;
- **F6a** bus stops placed in God mode in order, the GPS route between them, round and round;
- **F7b (not a): players and placed NPCs ride the bus.**
  - **F7.1a** by distance: an NPC's mind takes the bus when where they're going (work, home, a need's place) is far
    on foot and a stop is near both ends;
- **F8a** give way, no lights;
- **F9a** reset out of view;
- **F10a** SA's reactions;
- **F11a** straight through, the user tests at the end.
- **The user's own detail: a driver's hours.** A drive-by or bus driver can be given a *home at* hour (and an *out
  at* hour) in God mode. At *home at* they drive back, park at the car's home, get out and walk home to sleep; at
  *out at* they walk back to the car and set off. With no hours set they drive all day and night. (A bus driver going
  home takes the bus off its line; the stops say no bus till *out at*.)

## Where we are, from the code

- **The ghost vehicles.** Every moving town vehicle today has nobody in it. They're `Vehicle` entries the server
  moves itself, and the client draws them with no driver (`tp/parts/vehicles.ts`):
  - **the long road's bus** (`features/long-road.ts`, plan 69 L7): the shuttle look, Main Street's stop ↔ Silver
    Lake's lookout, a minute at each stop, boarded with `ride:board` / `ride:leave`, sent home by `mod:bus`;
  - **the long road's traffic** (same file): a sedan that appears at one end every ~4 min, drives the 13.4 km one
    way and vanishes (`shown = false`);
  - **the campus shuttle** (`features/grounds-life.ts`, plan 27): HQ's stop ↔ the town square, 25 s at a stop;
  - **the visitor's car** (same file): down the driveway, into its bay, backs out, leaves;
  - **the plough** (same file): out in a snowstorm, round the shuttle's roads, home after.
  - The bus, traffic and shuttle slide along their routes with no physics. The visitor and the plough are driven on
    a server-side Jolt world (`JoltCarWorld`, plan 98 phase 23) by the shared driver `car/ai.ts` (pure pursuit, slowed
    for bends, along one fixed `Route`).
  - "Something in front" today is `blocked()`: a 3 m circle 4.5 m ahead. They stop, honk after 1.2 s and wait
    forever.
- **The roads.** `WAYS` (shared `grounds.ts`), God-mode editable (`WayDef`). Drivable kinds are driveway, road and
  street; the base map has ~11.9 km of them (County road, Kart Park road, Strike Park road, Long Pine Road, Main
  Street, Church Street, the driveway), plus whatever God mode published. The GPS (`route.ts`, plan 37) already has a
  car graph over them: a node every 4 m, loose ends joined within 45 m, a speed per way kind, rebuilt when
  `editsVersion` moves. It has no lanes and no junction rules: it's for drawing a line on the phone.
- **The NPCs** (plans 120, 121, 123). The cast lives in the API. God mode places them in the draft's `npcs` section
  (`npc/places.ts`): one place each, a type (`stand`, `wander`, `route`, `counter`, `sit`), a home they go to out of
  their hours, and work with a shift. The server runs them in `features/npc-life.ts` with needs and a mind on 1 s
  ticks. They walk the navmesh. `Npc` has 27-odd fields; it isn't near the 64 limit.
- **Vehicles in God mode** (plan 102). The `vehicles` section holds each vehicle's *home*; the server reconciles the
  world to `homesOf(edits)` on publish and rollback. The models are `CarKind`s with a Jolt `CarSpec`: sedan, estate,
  hatch, van, offroad, pickup, snowmobile, snowcat, ploughtruck, tractor, toboggan and the bikes. **There's no bus
  model.** The shuttle is only a *look* (`shuttle-bus` variant) put on the ghost, so a bus can't be placed, driven by
  a player, or put on Jolt.
- **Seats.** `Vehicle.seats` is `"sid|sid|sid|sid"`, driver first. The get-in act (plan 100) is the player's: walk
  to the door, open it, sit, close it, and the reverse.
- **Cost.** The server's npc-life tick is 0.7 ms with 120 placed. A Jolt car step on the server is cheap, but the
  long road is 13 km: plan 89 phase 8 found the bus "driving" past the land's chunk cache.

## GTA San Andreas, what we take from it

- **Path nodes with lanes.** SA's car paths are nodes with a lane count each way and links. Cars keep to their
  lane and pick a link at each junction.
- **Cruising.** An ambient driver has no destination: at each junction it turns at random (weighted toward
  straight on), and it never turns back onto the way it came unless it's a dead end.
- **Driving styles.** *Stop for cars*, *stop for cars and lights*, *avoid cars* (go round), *plough through*.
  Ambient traffic is "stop for cars, stop at lights". A frightened driver switches to "avoid cars" at speed.
- **Two levels of detail.** A car far from the player is a *dummy*: it follows the path with no physics. Near the
  player it switches to full physics. It switches back when nobody's near and it's on the path.
- **The stuck ladder.** Slow behind what's ahead → stop → honk → after a few seconds, swerve round it into the
  other lane if that's clear → if still stuck, reverse a little and try again (a three-point turn at a dead end) →
  stuck long and **out of everyone's view**: put back on the path a little on.
- **People in cars.** A driver is a ped. Peds walk to their car and get in, and you can pull a driver out
  (jacking): they flee, or get up and fight, by temper. Hit a car and its driver honks, shouts, sometimes gets out.
  Shoot at it and the driver panics and floors it. Cars stop for peds in front; peds step back or dive from a car
  coming at them.
- **Buses.** A fixed line, stops at its stops, opens its doors. In SA you could ride as a passenger.

## The idea

**Every vehicle that moves has a person in it.** The ghosts go. In their place, God mode gives a cast NPC a
vehicle and a way to drive it:

1. **Drive-by** (a new placed type, `drive`). The NPC gets a vehicle: a God-mode vehicle home they own. In their
   hours they walk to it, do the get-in act, and cruise: SA-style random turns over **their roads** (picked in God
   mode) or **all roads**. Out of their hours they drive back, park at the car's home, get out and walk home (plan
   121 F8). Without a home they drive all day (F8.2).
2. **Bus driver** (a new placed type, `bus`). A new **bus** model, on Jolt like any car and placeable in God mode.
   Its **line** is a list of stops placed in God mode. The driver drives the GPS route between them, stops at each,
   opens the doors and waits, then goes on, round and round. Players board and get off as with today's shuttle.
3. **The driver's head.** One shared brain (`car/driver.ts`) for both, on top of `car/ai.ts`:
   - lanes on a road graph made from the GPS one: keep right, a curve through each junction, give way at junctions;
   - a speed per road kind, slower for bends, snow and black ice (`roadFooting`), lamps on after dark;
   - eyes forward: what's in its lane ahead (people, NPCs, animals, cars parked or moving, a God-mode thing on the
     road) and how far;
   - the stuck ladder above, ending in a reset out of view;
   - reactions: honk, a line, flee from shots, a crash, being pulled out.
4. **Two levels of detail, like SA.** Near anyone (≤ ~250 m) a driven vehicle is on the server's Jolt world. Away
   from everyone it's on rails: the lane path at its speed, no physics, no land chunks.

## Forks — decided 2026-12-02 (asked one by one; see Status)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Which ghosts go? | **a** traffic, the long road's bus, the campus shuttle and the visitor all go; the plough becomes an NPC's job (drive mode `plough`: out in the snow as today) · **b** the same four go, the plough stays as it is · **c** only the long road's traffic and bus |
| F2 | The NPC's vehicle | **a** a God-mode vehicle home they own: parked there when they're not driving, everyone sees the same car · **b** a model and colour picked in their placement, made when they set off and gone when they're home |
| F3 | A player and an NPC's car | **a** GTA: a parked one taken like any town car; a driven one jacked (the driver pulled out, then flees or fights by temper) · **b** parked ones only; a driven one is locked · **c** never: NPC cars are locked |
| F4 | "Their region" | **a** their roads: picked on the map in God mode (click roads to add or remove), or All roads · **b** a circle round the place, like wander, or All roads · **c** named areas (town, campus, long road, kart, strike) |
| F5 | Where a drive-by goes | **a** SA cruising: a random turn at each junction, within their roads · **b** errands: drive to a building, park, go in, come back out, on to the next · **c** both: cruising with an errand now and then |
| F6 | The bus line | **a** stops placed in God mode in order (a stop sign and a shelter at each), driven by the GPS route between them, round and round · **b** today's two lines remade with a driver, not editable · **c** the bus cruises like a drive-by and stops at any stop it passes |
| F7 | Who rides the bus | **a** players only (as today) · **b** players and placed NPCs who live far from their work |
| F8 | Junctions | **a** give way: first there goes first, the right of way to the main road, no lights · **b** traffic lights, placed in God mode at junctions · **c** none: just don't hit anything |
| F9 | Stuck for good | **a** put back on the road a little on, only when nobody can see it · **b** never: it keeps trying until it gets out |
| F10 | Reactions | **a** SA's: hit → honk and a line, sometimes gets out to shout; shot at → floors it away, rules aside; crash → stops, checks, drives on; a person in front → stops, honks; NPC walkers step back from a car · **b** stop, honk and go on; shots → drive away |
| F11 | How it's built | **a** straight through, no sign-offs, the user tests at the end · **b** a sign-off after the driving phases (5–7) before the God mode and bus phases |

## Guardrails

- **Nothing moves with nobody in it.** A driven vehicle's `seats` has its driver first, as `npc:<key>`. The client
  draws them sitting with their hands on the wheel.
- **No anticheat** (memory, 2026-10-28): a player's car is still the player's. An NPC car is the server's.
- **One brain, two bodies.** The driver's decisions are the same on Jolt and on rails; only the body differs. The
  switch never jumps on screen: it only happens out of everyone's view range, or with the car on its lane path.
- **The world without placements is quiet, not broken.** With the ghosts gone and no drivers placed, the roads are
  empty. Nothing else depends on the shuttle or bus being there: the ride messages, `mod:bus`, the admin panel's
  shuttle row and the Overlays' `TOWN_KINDS` go with them or move to the new bus.
- **Colyseus limits**: 64 fields a schema, 255-byte strings (`colyseus-64-fields`, `colyseus-255-byte-strings`).
  `Vehicle` is near 50 fields: any new field is counted.
- **Edits move everything.** A published road edit rebuilds the lane graph (`editsVersion`). Drivers on a road that
  went are put on the nearest lane out of view, or park and get out.
- **Budgets** may be raised, measured and noted (God chunk 32 KB).
- **Tests**: localized specs only, on a prod build. Back up the world snapshot before any spec that uses `enter()`.
  Never delete a town NPC on the shared dev world.

## The phases

0. **Remove the ghosts** (F1). The long road's bus and traffic, the shuttle and the visitor out of the server, the
   client, the admin panel and the tests; their sounds and drawing kept only where the new vehicles use them.
1. **The bus model.** A `bus` `CarKind`: Blender body (12 m, two doors on the right, 30-odd seats), a Jolt
   `CarSpec` (mass ~11 t, long wheelbase, slow steer, air brakes), recorded diesel and door sounds, playable by a
   player too. Placeable in God mode's Vehicles tool.
2. **The lane graph.** Shared `car/lanes.ts`: from `route.ts`'s car graph, a lane each way kept right, the junctions
   found and a curve through each turn, the give-way rule per entry (F8). Rebuilt on `editsVersion`. Tests: every
   lane joins, no curve sharper than a bus can turn.
3. **The driver.** Shared `car/driver.ts`: a state (`cruise`, `follow`, `yield`, `stopped`, `honk`, `round`,
   `reverse`, `reset`, `flee`, `park`), lane choice at junctions (F5), the speed it wants, and the eyes: what's in
   its lane ahead within its stopping distance. Pure and tested without Jolt.
4. **Going round.** The stuck ladder: wait, honk, swerve into the other lane when it's clear far enough ahead (an
   oncoming car seen), onto the verge when it's a narrow road, reverse and retry, the three-point turn at a dead end,
   the reset out of view (F9).
5. **Two bodies.** The server's driven vehicles on `JoltCarWorld` near anyone and on rails away, the switch both
   ways. Players' cars, people, NPCs and animals given to the eyes. Contacts both ways with a player's car on the
   client.
6. **An NPC at the wheel.** The client draws a cast NPC in a seat (`seats` `npc:<key>`): sat, hands on the wheel
   following the steer, the head turning at junctions. The get-in and get-out acts (plan 100) played for an NPC:
   walk to the door, open, sit, close; the reverse at home.
7. **Drive-by** (F2, F4, F5). The `drive` placed type in npc-life: the car, their roads or all roads. Their *home
   at* / *out at* hours (the user's detail): back to the car's home to park, out, walk home to sleep; back out in the
   morning. No hours: all day and night. The plough as a drive mode (F1a): parked at its depot, out in the snow.
8. **God mode.** In the NPCs panel: the Drive and Bus types, pick their vehicle (a click on a parked one, or make
   one), their roads (click roads to add or remove; All roads), *home at* / *out at*, the bus line's stops in order
   (click the road; drawn as a numbered line). The draft shows the route a drive-by can take.
9. **The bus.** The `bus` placed type: the line driven stop to stop, doors open at a stop, boarding and getting off
   (`ride:board` / `ride:leave` moved to any bus), riders seated, a stop's sign and shelter drawn (F6). Its driver's
   hours: off the line at night.
9b. **NPCs on the bus** (F7b, F7.1a). The mind's walk to work, home or a need's place weighs the bus: far on foot,
   a stop near each end and a bus running → walk to the stop, wait there (seen waiting), board, sit, get off at the
   stop nearest, walk on. A missed or stopped bus → walk. Riders' seats shared with players.
10. **Reactions** (F3, F10). Honk and lines; shot at → flee; hit → shout or get out; jacked → pulled out, then flee
    or fight; NPC walkers step back from a car coming.
11. **Checks.** Unit tests for the lanes and the driver; a localized e2e: place a drive-by and a bus driver, see
    them leave home, drive, go round a car left in the lane, stop at the bus's stops, board and ride; perf with 10,
    20 and 40 drivers (server tick, client frame on Low); the memcheck with drivers out.

## Progress

2026-12-02 — all phases built straight through (F11a), uncommitted; the user tests at the end.

- **0–1 ghosts out, the bus a kind.** Traffic, the long-road bus (`features/long-road.ts` + its test deleted), the
  shuttle and the visitor are gone; the plough is a drive mode now. `bus` is a CarKind that is not buyable (`own.test.ts`
  BUYABLE = SPECS less bus). It can be placed as a God-mode vehicle.
- **2–4 lanes and the driver** (`shared/car/lanes.ts`, `car/driver.ts`, `driver.test.ts`): lane graph, SA cruising,
  give way at Junctions (no lights), going around obstacles, backing out, reset only when nobody sees it (F9a).
- **5 the server's drivers** (`world-server/src/npc-drive.ts`, hub in `npc-cars.ts`/`features/cars.ts`): Jolt within
  180 m of a player (≤ 24 cars, `JoltCarWorld.trim` drops far chunks), rails elsewhere; state out as a player's
  CarWire; seat "*" on the wire, `Npc.car`/`Npc.seat` in the schema. `YUTOPIA_AI_JOLT=0` turns Jolt off,
  `YUTOPIA_DRIVE_LOG=1` logs each driver.
- **6 client**: NPCs sit in seats (name, look), their walking body hidden; "Pull the driver out" (F3a, ≤ 3.6 m/s),
  "Board the bus"; the bus doors open while `stop` is set.
- **7 drive + plough + hours**: `drive` cruises All roads or the picked ones (F4a); `homeAt`/`outAt` → drives home,
  parks, walks home, sleeps; no hours → always. A ploughtruck driver goes out when snow storm > 0.45, in < 0.25.
- **8 God mode**: driver steps — car (a vehicle home within 6 m; a bus only for a bus driver), roads (click ways),
  stops (snapped to lanes), hours; `checkNpcPlaces` checks all of it; bus-stop signs laid at the kerb.
- **9 / 9b the bus**: a line stop to stop (first stop by road length), 18 s at each; players board; placed NPCs
  ride it on walks ≥ 220 m with stops ≤ 90 m from both ends (F7b).
- **10 reactions (SA)**: honk at walkers in the way (they step aside), struck → angry/halt, jacked → flee + a line,
  shots → halt (unless the NPC ignores shots); lines `drive:*`, `bus:stop`.
- **11 checks**: typecheck clean (shared, world-server, client); shared car/npc/grounds tests pass; world-server
  `drivers.test.ts` (rails + Jolt, bus at a stop, home hour, no ghosts) and the related server suites pass
  (`grounds-life.test.ts` rewritten for the guard alone). Brain bench: 40 drivers 0.39 ms/tick avg (10 ms worst,
  warm-up), 18.6 km in a minute. **Not done:** client e2e, frame/perf check with drivers in view, memcheck.

**Double check, 2026-12-02** (plan vs code, two independent reviews, a live e2e). Fixed:
- F10a was wrong: a driver shot at now **floors it away** (`Driver.rush`: 1.45× the road's speeds, no waiting at
  junctions, still stops for what's in its way; 25 s), not pulled up and out. Unit test added.
- **A room made with NPCs placed crashed** (`drivers` read before it was made in npc-life's first `fit`): the dev
  world-server went down in the live check; fixed + a new-room check in `drivers.test.ts`.
- The admin's "every NPC driver parked home" sent `mod:drivers` and nothing heard it: handled now (`sendHome`, 5 min
  off the road).
- Getting out with someone looking: the car stays live its 2 still s so the climb-out act plays (it parked at once).
- Bus riders stranded on a driverless bus (driver unplaced/re-typed) → off where it is; riders out *before* the park
  (arrive, sendHome); a stop given up on → walk for 20 min, not the same bus again; edited stops/roads mid-run → the
  new job, the line's riders off.
- A job with no lane path cruised forever → retried every 15 s; a "to" halts at the third miss, a line skips that stop.
- The car's own parked pose blocked it for 2 s (and a Jolt box under it); a parking-out angle averaged wrong across
  ±π; a reset kept its junction hold; `done` and the stop's `want 0` disagreed (0.5 vs 0.6 m); Jolt ⇄ rails at the
  edge flickered (now on at 180 m, off at 210 m; a failed Jolt add backs off 10 s); no road near the car → never taken
  out (and God mode says so).
- Client: a bus boarded only stopped (2.5 m/s, the server's); a parked bus reachable (6.5 m); a jack from where you
  stand (the moving car's door spot drifted); NPCs' "*" seats no longer "moved across" (no door/act); Backspace no
  longer trims a hidden route; the lane graph remade on `editsVersion`; one driver a car, no bikes/toboggans (client +
  `checkNpcPlaces`); a type change clears the driver fields and the step; the Kart Park plough's minimap colour back;
  dead shuttle/visitor branches gone.
- Live: `e2e/godmode-drivers.spec.ts` on a prod build — placed, made a driver, car picked by a click, published, sat at
  the wheel (drawn), drove off, rolled back; its NPC, draft and the cars cleaned up. Passes (1.0 m).

**Shelters, 2026-12-02** (the user: "Yes, add shelters"). The "sign" laid at a placed stop was the street's `stop`
kind — a red STOP octagon, not a bus sign (renamed "Stop sign" in the catalog). Now each placed stop lays a `shelter`
(new street kind: posts, frosted back + side glass, ad board, slatted bench, snowy roof, blue bus plate on a post) on
the stop's right, past the kerb, facing the road: `busShelterAt` / `busLinesOf` in shared grounds.ts, solid in
shapes/grounds.ts (bench a seat), drawn in town3d.ts, placeable in God mode ("Abrigo de ônibus"). Riders wait at it
(`waitAt`). The client street redraw (`staticsOf().lists`) now counts the bus lines, or a stop edit never remade it.
Checked: `bus-shelter.test.ts` (every lane: off the road, on the right, facing it), a draft-only e2e (shelters at each
stop, stills), npc-life + drivers suites.

**Shelters, second pass, 2026-12-02** (the user: shelters stood in front of houses, on a post). A shelter is laid only
where it's clear (`busShelterSpot`): it slides up to 10 m along the kerb, and on a pavement it moves nearer the kerb
(Main's south shops stand 2 m from it) until it's off every way's carriageway and a side street's mouth, out of a
building and its kit's porch, steps, stoop and columns (an awning above its 2.55 m roof is fine), clear of the door and
the 2.3 m before it, a home's lot, the lamps, the street things, the snow poles and the water; none on a bridge; null if
nowhere near. It's laid after God mode's things, so what was put down by hand counts. **A shelter put down by hand in
God mode is the stop's own** when it stands on the stop's right within 10 m (no second one laid; riders wait in it), and
in the bus driver's stops step a click on or by a shelter puts the stop on the lane in front of it. A stop with no room
for one: riders wait on the pavement by it (`busKerbAt`). Every Main Street and Church Street stop sampled now gets
one (98.9% of all lanes' stops sampled every 7 m).

**Church Street's mouth** (the user: a pavement across a street). Main's north pavement and kerb ran on straight across
Church Street's road (x 416–424): the pavement's cut only looked at Main's centre line, and Church Street begins at
Main's kerb, 7 m from it. Now a street's pavement is cut per side wherever another way's carriageway lies under it,
kerb out (`paveCut`, shared: the solids, `pavedAt` and tp/roads3d.ts's kerbs, pavements, slush and windrows), and
the corner lamp that stood on Church Street's road edge (`lamp:main:116r`) is a metre west (a lamp on another way's
carriageway slides along its own, keeping its key). Snapshots updated: grounds-edits' walk/solids/things hashes, the
town fixture's two mouth chunks (12,−13, 13,−13).

Still not done (named, not hidden): the bus is the shuttle's model and existing sounds (no new Blender body or recorded
diesel/doors — downloads need the user's OK); the Kart Park's plough still drives itself (outside F1a's list); client
perf with drivers in view and the memcheck not run.
