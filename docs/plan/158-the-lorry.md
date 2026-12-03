# Plan 158 — The lorry: a real-looking rig, the trailer its own body

Asked 2026-12-03, looking at the depot's lorry: "Vamos melhorar esse caminhao 1- Modelo ta bem feio 2- A carga nao tem
fisica propria parece, o caminhao o container de carga devem ser separados para ser mais realista". Builds on plans 92
(cars on Jolt), 145 (the lorry and its kinematic trailer, F6a), 151 (the trailer's box on Jolt for others, far LOD) and
157 (the depot's bays and livery).

Status: **forks decided by the user 2026-12-03: F1a, F2b (in the user's words: "Manter 11m, mas separado com fisica
propria, igual no GTA SA"), F3a–F8a, F9b (straight through, stills at the end).** Built 2026-12-03 ("Construir agora"); phase 8 and the leftovers done the same day; uncommitted.

## What's wrong, from stills of the lorry on Main (2026-12-03)

### The model

- **The cab is a box.** `flat_cab()` in tools/art/cars/work.py is the box truck's: a flat orange cuboid, square
  corners, flat brown glass, no windscreen rake. It has no roof fairing, no sun visor, no corner deflectors, no steps
  and no grab handles.
- **The front is a flat panel.** The grille is a black rectangle on the front face. The headlamps are tiny boxes, the
  bumper is a dark slab and there is no badge.
- **The chassis is bare.** The fuel tank is a plain grey cylinder hanging in air, with no straps or step on it. There
  are no side fairings, and no exhaust or air-intake stack worth the name. The fifth wheel is a flat plate, the air
  lines (glad hands) are thin sticks, and the mudflaps are flat black cards.
- **The paint is flat:** one orange with no clear-coat look and no trim.
- **The trailer is a box with a livery.** Its edges are sharp and it has no corner posts, roof rails or rivet lines.
  There are no side skirts and the landing legs are thin poles. The rear bumper (ICC bar), lamps, mudflaps and door
  hinges and locks are cards. The orange band of the livery runs off the box's corner.

### The physics: the trailer isn't a thing

- The trailer is **drawn only**. The driver's client turns it about the fifth wheel by a formula (`followTrailer`,
  shared car/trailer.ts) and says its angle to the room. Its pitch and roll are the tractor's. Over a crest or a dip
  its wheels float in the air or sink into the road.
- **The trailer you pull is on no Jolt world at all.** It goes through poles, cars, walls and people. Others see a
  gravity-less box pulled after it (plan 151 phase 7), so it can shove them but nothing can shove it.
- **It does nothing to the tractor.** No weight bears on the fifth wheel, the trailer has no brakes and no inertia,
  and it can't jackknife or tip. A loaded and an empty trailer drive the same, and reversing is the formula's.
- **It can't be uncoupled.** The tractor and the trailer are one Vehicle for ever.

## The idea

- **Make the trailer its own Jolt vehicle:** a body with its own wheels (two axles, dual tyres), its own suspension
  and its own brakes, and no engine.
- **Join it to the tractor at the kingpin** with one six-way joint (Jolt `SixDOFConstraint`, as the sway parts
  already use in physics/world.ts):
  - its three moves are fixed;
  - it turns freely about the kingpin, up to the cab's stop at ±80°;
  - it pitches a little, as a fifth wheel rocks fore and aft (±12°);
  - it rolls hardly at all, stiff on a spring.
- **The rest then comes from Jolt:**
  - the trailer's weight presses on the tractor's back axle;
  - the trailer pushes the tractor when you brake;
  - it tracks inside a corner;
  - it jackknifes on ice if you lock up, and tips over in a corner taken too fast.
- **The driver's client owns both bodies** and says the trailer's pose, as it does the tractor's.
- **The model is redone in Blender** (tools/art/cars) from real references as one rig:
  - a new tractor with its own cab, chassis and details;
  - a new trailer;
  - the box truck gets the new cab too, if F8 says so.

## Forks (decided by the user 2026-12-03)

Picks:
- F1a conventional tractor
- F2b the trailer stays 11 m, its own body with its own physics, as in GTA SA
- F3a a real Jolt vehicle joined at the kingpin
- F4a real, with a modern truck's aids
- F5a weight only
- F6a couple and uncouple anywhere
- F7a full detail with the interior
- F8a the box truck on the new cab
- F9b no sign-off, stills at the end

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | The tractor's style | **a** North American conventional (a long bonnet in front of the cab, like the trucks on a snowy North American road; the town is that) · b a modern European cab-over (flat face, high roof) · c keep the cab-over, just better made |
| F2 | The trailer | **a** a 53 ft (16 m) dry van, as the road it drives on would have; the depot's lorry bay and back-in made to fit · b keep 11 m, better made · c a 40 ft container on a skeletal chassis, the box a separate thing a crane could lift (later) |
| F3 | How the trailer moves | **a** a real Jolt vehicle joined at the kingpin (above) · b kinematic still, but pitched and rolled by its own wheels on the ground and with a collision box on my own world |
| F4 | How real its handling is | **a** real, with a modern truck's aids: ABS, the trailer braking with the tractor, a roll-stability aid that brakes before a tip. Jackknife and rollover can still happen if you push · b raw: no aids · c gamey: it never jackknifes or tips |
| F5 | The load inside | **a** weight only: what you carry (plan 151 cargo) sets the trailer's mass and how high its centre sits, from 7 t empty to 25 t full · b plus loose pallets on Jolt inside that slide if you brake hard (costly) |
| F6 | Coupling | **a** couple and uncouple anywhere: back under a trailer to hook it (a short act: legs up, lines on); press a key on foot by the hitch to drop it (legs down). Drive the tractor alone ("bobtail"). The depot keeps a trailer in its yard · b always coupled, as now |
| F7 | Detail level | **a** full: a cab interior made for the cockpit camera (dash, sleeper curtain, gauges), working lights on both (marker lamps, tail, side), skirts, glad hands that hang between them, mudflaps that swing · b outside only; the cockpit stays as it is |
| F8 | The box truck | **a** it gets the new cab and chassis kit too (it shares `flat_cab` today) · b only the lorry |
| F9 | Sign-off | **a** clay/blockout stills of the tractor and trailer first, for your yes on the shape; then straight through to the end, stills at the end · b straight through, no sign-off |

## Phases (to be fitted to the forks)

0. **References and blockout.** Real dimensions for a conventional tractor (F1a: about 7 m with its bonnet, the fifth
   wheel over the drive axle). The trailer stays 11 m (F2b). A clay blockout in Blender is checked against the audit
   angles by me (F9b: no sign-off).
1. **The tractor in Blender.** Cab, bonnet or face, fairings, chassis rails, tanks with straps and steps, the
   stacks, the fifth wheel with its jaws, glad hands, mudflaps, lamps. Livery planes on the doors. Its LODs: far model
   and pictures (plan 151). The interior if F7a. Budget tests in life-budget.test.ts.
2. **The trailer in Blender.** Corner posts, roof rails, rivet lines, side skirts, landing legs with a crank, the
   ICC bar, lamps, barn doors with locks and hinges, dual tyres on two axles, a kingpin plate. The livery refitted to
   its own sides. LODs.
3. **The trailer on Jolt (shared).**
   - A "trailer" `CarSpec`: wheels, axles, no engine. Its mass and centre of mass come from the load (F5).
   - `WorldCar` takes a no-engine def. Its brakes follow the tractor's pedal (F4).
   - A hitch joint between two cars: the SixDOF limits above, the joint's spring and friction, and freeing it on
     uncouple.
   - Free the Jolt wrappers on every destroy (`forget()`/`letGo()`; memory: Jolt wrapper cache).
   - The physics bench (shared car/bench.ts) gets rig runs: straight, hard brake, 90° turn, reverse into a bay,
     hill up and down, ice lock-up.
4. **Driving the rig.**
   - My client builds both bodies when I take the lorry's seat. `followTrailer` goes; it stays only as the far
     fallback.
   - The chase camera pulls back to frame the rig, and turns with the trailer in reverse.
   - Sounds: the trailer's tyres, the hitch clunk, the brakes' air.
   - The aids from F4.
5. **Others see it.**
   - The trailer's pose is said relative to the tractor (turn, pitch, roll at the cars' 20 Hz). It is not a new
     Vehicle; watch the 64-field schema limit.
   - Others draw it from that pose, eased, and push a body of the right shape on their world (plan 151's box made
     to the new size, with gravity).
   - Parked: the pose as it was left, in props.
   - The server clamps what it is sent.
6. **Coupling (F6a).**
   - A trailer can be a thing on its own: a Vehicle kind "trailer" with no seat, parked with its legs down.
   - Hooking: back the fifth wheel under its kingpin within reach, then a prompt and the short act.
   - Unhooking: on foot at the hitch, a key.
   - The depot yard keeps the lorry's trailer in its bay.
   - The jobs: a lorry load needs a trailer on; the dock's stop measures from the trailer's tail.
7. **The depot and the jobs fitted.**
   - The lorry bay, back-in guide and dock stop refitted to the new rig (plan 157 frame). The tractor is about 1.2 m
     longer with its bonnet; the trailer is unchanged.
   - The delivery stops checked with the real trailer tracking inside corners: the streets it can turn into, its
     kerb bays.
   - Plan 151's cargo load in the back.
   - The box truck on the new cab (F8a).
8. **The beating.** Hits on the trailer (dents and marks per plan 94/96), bullets, its tyres blowing, its lamps.
   An overturned trailer can be righted by the tow (plan 98) or respawned with the rig.
9. **Checks.**
   - Unit tests: hitch geometry, joint limits, sync clamps, load mass.
   - The rig bench in numbers.
   - Memcheck on a rig life (plan 97 style: couple, drive, uncouple, destroy).
   - Localized e2e on a prod build.
   - Perf: draws and triangles near, the far LOD, Jolt step time with two bodies.
   - Stills from the audit's angles, before and after.

## Progress

Built 2026-12-03 straight through (F9b), not committed.

**The models (F1a, F7a, F8a)**
- `tools/art/cars/work.py`: `conv_cab()` is shared by the lorry and the box truck. It has:
  - a lofted bonnet, a chrome grille, headlamps on swept front fenders, and a chrome bumper;
  - an open-tub cab (solidified walls) with a roof, pillars, a raked two-pane screen and a visor with cab lights;
  - doors on front hinges, steps, grab handles and air cleaners;
  - a full interior (dash, gauges, seats, a wheel tilted 30°), visible through the glass.
- The lorry also has:
  - a roof fairing to 3.95 m, side extenders and stacks;
  - chrome and alloy tanks, the deck plate and pogo, and coiled glad-hand lines;
  - a fifth wheel (plate, jaws, ramps, release handle) at point `fifth_wheel`;
  - quarter fenders with swinging flaps.
- The box truck gets the same cab with a shorter bonnet.
- The trailer has:
  - corner posts, rails, logistic posts and bows;
  - DOT tape, marker lamps, front glad hands, the 7-way socket and the kingpin;
  - landing legs, with the inner legs in group `legs`, plus their crank;
  - skirts, a slider with air bags, and dual wheels;
  - barn doors `boot_l`/`boot_r` with lock bars, an ICC bar, and flaps.
- `parts.py` rim "truck"; `kit.py` hose colours.
- Triangles near / mid / far:

  | Model | Near | Mid | Far |
  |---|---|---|---|
  | Lorry | 57.9k (0.75 MB) | 11k | 1976 |
  | Trailer | 51.4k | 8.3k | 1.7k |
  | Box truck | 54.3k | 10.3k | 1.8k |

  life-budget 73/73.
- Specs refitted:
  - LORRY: wheelbase 5.0, inertia [10000, 36000, 35000]; body ahead 4.25.
  - BOXTRUCK: wheelbase 5.4; body ahead 4.25 / behind 4.5.
  - The depot's lorry bay is `nosedIn(316.0, 4.25)`.

**The rig on Jolt (F2b, F3a, F4a, F5a)**
- `shared/car/rig.ts` makes the trailer its own WorldCar: 4 twin-tyre wheels, no engine.
- `PhysicsWorld.hitch` joins it to the tractor at the fifth wheel. The joint is SixDOF:
  - yaw stops at 80°;
  - pitch ±12°, roll ±3°;
  - plate friction;
  - tractor and trailer don't collide with each other.
- `Drive.trailer` steps it with the tractor. Aids (F4a): when a tip or jack-knife is coming, the tractor's brakes ease and the trailer's are held.
- The load is weight only: the trailer's mass and centre of mass (`trailerMass`). It is rebuilt when stopped and the load changes.
- `removeCar(tractor)` takes the trailer with it.

**Sync**
- The driver sends `car:trailer {a, p, r}` (rel, pitch, roll) at most every 100 ms.
- The server clamps it into `Vehicle.trailer/tp/tr`.
- Others draw the trailer eased from those values and push plan 151's box on their own world.

**Coupling (F6a)**
- `Vehicle.rig` is 0 (on), 1 (let down, `drop` = "x,z,a") or 2 (bare).
- Parked props carry `drop` and `bare`.
- On foot at the fifth wheel (within 3.2 m), E sends `car:unhitch`.
- Driving bare, back the fifth wheel to within 1.4 m of a dropped trailer's kingpin, at under 50° and under 1.5 m/s. The prompt then offers E for `car:hitch`. Within 14 m it shows a "back under it" hint instead.
- `car:coupled` is broadcast and plays a clunk.
- A bare lorry takes no loads ("hitch one first").
- Home (tow or `mod:cars`) puts the trailer back on.
- A dropped trailer is drawn at its kingpin with its legs down (as a plain box past 260 m), and its box goes on Jolt.

**Checks**
- shared `rig.test.ts` + `depots.test.ts`: 14/14. The tests cover:
  - settling;
  - following straight and through a corner;
  - load weight;
  - straight braking;
  - backing;
  - jack-knife with and without the aids;
  - wheel lift;
  - removal;
  - the angles round-tripping.
- world-server `cars.test.ts` has a new test, "(plan 158 F6a)". It covers:
  - an unhitch from afar is refused;
  - unhitching at the fifth wheel;
  - entering bare (`car:trailer` is ignored);
  - hitching again, with the roll clamped;
  - parking with the trailer on;
  - home.

  The file passes 22/22; `transport.test.ts` passes 9/9. The test uses uid 59: uid 53 is another test's, and sharing it made the file hang at shutdown (the room was left twice).
- The client's tsc is clean.
- Live as Bia (`zz-lorry158*.mts`, not committed):
  - in the depot's lorry, its trailer is on my Jolt;
  - it pulls away at 23 km/h;
  - in a turn the trailer swings 55°, and the server gets the same angle;
  - getting out, the "Drop the trailer" prompt shows at the fifth wheel;
  - dropping it puts `drop` in the props;
  - back in bare, there's no trailer on my Jolt;
  - the bare tractor pulls away from under it.
- Found live and fixed: the stand-in box of a dropped trailer started 1.6 m behind the kingpin. At 55° the tractor's back corners reach 1.73 m, so the box held the tractor under it. The box now starts 2.0 m back (`trailers.ts` BOX_FRONT).

**Phase 8 and the leftovers (2026-12-03, second pass)**
- Dents: `build_cars.py` `dents_work()` gives the trailer (box, skirts: fibre and steel_paint too) and the box truck
  the five `dent_*` morphs. The trailer's side dents stop below its livery (1.38 m), so the flat livery never floats.
  `glb.ts` dents any mesh the file morphs, not only the paint.
- Hits: `shared/car/trailer-hit.ts` (9 tests). It has the trailer's frame on a fifth wheel or let down, a round's box
  test (box, tyres, tail lamps; under its floor a round passes), the shooter's claim (`tr:<tractor object>`), what a
  round does (tyre flat, lamp out, a little dent, a hole) and a knock's face from how it was pushed.
- Server: `Vehicle.tdmg` / `tholes` (53 fields), parked props `tdmg` / `tholes`, cleared at home. `carShot.along`
  takes trailers on a fifth wheel, let down, and parked lorries'. `car:wear` takes the driver's `tdmg` / `tparts`.
- Client:
  - each trailer drawn with its wear and holes;
  - my trailer's knocks dent it (by the knock's change of speed, the face from its direction; on its side or roof,
    the roof);
  - a tyre shot out bursts on my Jolt (`TrailerDrive.burst`: a kick, then flat grip and drag);
  - `shotAlong` claims trailers, `shotFx` turns sparks by the trailer's own heading.
- Righting: a snap or pull-out puts the trailer back straight behind (`Drive.placeTrailer`); a rig upset with its
  trailer down can be righted (`trailerUpset`). rig.test +3.
- Flaps: `Flaps` in `trailers.ts` swings the tractor's and the box truck's mud flaps as well as the trailer's.
- Found live and fixed: in a car, E is a gear up (`controls.ts`), so the hitch prompt's E never reached it. With
  the hitch or swap prompt up, E now does the prompt (`cars.ts key()`). The passengers' "across to the wheel" E had
  the same bug.

**Checks (second pass)**
- shared car tests + depots 73/73; world-server `cars.test.ts` + `transport.test.ts` 32/32, a new test: the parked
  lorry's trailer shot (tyre flat, box holed, kept on entering, gone at home); life-budget 73/73; tsc clean in
  shared, world-server and client.
- Live on an offline world-server (:2667, its own world: `zz-lorry158e/f/g.mts`, not committed):
  - the client's claim on the parked trailer's front left tyre and on its doors; the server flat the tyre and holed
    the doors; the hole and dent drawn;
  - in the lorry the flat was on my Jolt; pulled away; dropped at the fifth wheel by E (wear kept); bare, pulled out
    from under it, backed straight under it (gap 0.21 m), **hitched by E**, drove on (into the brick building ahead);
  - out of the yard onto County Road at full lock: still hitched and upright, the trailer to 61° (stop at 80°); its
    drawn tail within 0.32 m of the server's back point (the docks' `trailerBack`); the angle said matches;
  - memcheck, 5 rig lives (in, pulled, dropped, bare, backed under, hitched, home): Jolt bodies, scene meshes,
    trailers and their boxes flat; every cycle hitched. Textures +10 and geometries +16 a car entered, the same for
    a plain sedan: the cars' own, not the rig's. Frames hitched and going: p50 33.3 ms, p95 33.4 (the headless cap),
    one 83 ms in 5 cycles.

**Double check (2026-12-03, third pass) — found and fixed**
- A shot trailer tyre was flagged flat but not drawn flat: the tyre shader's hubs are moved by `flatsTick()`, which
  nothing called for a trailer. `trailers.ts` calls it now (wheel down on its rim); live: the hub's drop 0.08 m.
- A side marker lamp or reflector shot counted as a tail lamp. Lamps now only at the rear sill's corners, and a
  tyre's index comes from where it was hit, not from the claim (`claimTrailer`, the client's `trailerClaim`; tests).
- Flaps and the trailer's legs were looked up when the model was made, before its file loaded: on a cold load they'd
  never move. Looked up once the file is in (`ready`); live: tractor flaps, trailer flaps and legs found, legs up
  0.32 m hitched and on the ground dropped.
- The probe `zz-lorry158e.mts` reran green on the offline world (all but "drives on", the brick building ahead).

**Not done / not verified**
- A shot trailer tyre can't be changed for a spare (the wrench's mend is the car's own wheels): it stays flat till
  home.
- The dev world's `depot-4` is still on Long Pine Road (~592, −410), its engine smoking, its trailer dropped; the
  probes couldn't drive it out of the woods. The tow puts it home after 2 h unvisited (or `mod:cars`, admin).
- A trailer's knock dents weren't seen live (unit tests and code only).
- Every car entered leaves ~10 textures behind (above): not this plan's, not looked into.
