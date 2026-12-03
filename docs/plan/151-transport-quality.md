# Plan 151 — Transport, done well: loads you can see, rides that pay for care

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". One of plans 150–155 (one per job). Builds on plan 145.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through.

## Where we are, from the code (audit 2026-12-02)

- **Knocked down keeps the load** (F7a said it drops): `person3d.ts` only hides it while down.
- **Pizza is walk-only** (`load_pizza` has `carry:true`, walker forces a walk) though food's clock assumes a run.
- **A full lorry drives like an empty one** — no payload anywhere.
- **Taxi**: the tip is time only (no smooth-ride tip); the meter decides nothing (pay from the board's distance);
  own-car +15% never set on cabs; fares hail at `nearestOpen`, maybe off the road.
- **Bus**: a stop counts the moment you're stopped within 9 m; paid only at the end; a skipped stop blocks the
  line; `busTake` sends the NPC's bus home so you walk to it; a wrong refusal text.
- **Pay**: `transport:done` sends tip/late/damage at rank 1 beside a rank-scaled pay; no chain bonus.
- **Board**: doesn't say which of your cars a load fits; raw class names in PT ("needs van"); the order picker
  offers hq/east/south the server refuses; no time left, no distance, a greyed Take with no reason.
- **Parcels**: nobody in → no mat; a lorry's 40 parcels draw 24 boxes (MAX_BOXES); a dropped pile of n draws one box;
  the trolley always shows 3 parcels.
- **Seen by others**: only the driver sees the load in the back, and only while driving.
- **Objects**: every load is procedural vertex-coloured boxes (`tp/cargo3d.ts`); the depot a generic steel shed; no
  depot livery; the trailer has no collision and no far model; the boot doesn't open when loading.
- **PT**: `runView.line`, stop names and ~35 server toasts English only; the meter shows km, not money.
- **Sound/acts**: no box thuds, lifts, knocks, register chime, trolley rattle, roll-up door, air brakes, meter
  click, bus hiss; the scooter borrows the snowmobile's voice; lifting/handing over are instant.
- **NPCs**: no dispatcher at the window; food to an NPC sets hunger and nobody appears; fares silent; the courier is
  a timer; food is always meat.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Who sees loads in vehicles | **a** everyone: static boxes from a synced count (sent on change) · b the driver only |
| F2 | Chain bonus | **a** +10% a run within 2 min of the last, up to +50% · b none |
| F3 | Taxi pay | **a** by the meter, clamped 0.8–1.4× the route's price · b the route's price, meter shown only |
| F4 | Parcels on the mat | **a** left at 80% pay, can be lifted by anyone (plan 147's theft hook) · b can't be stolen · c no mat |
| F5 | Bus stops | **a** hold 4 s with doors open, skip stops with nobody, pay per stop · b strict order |
| F6 | Load mass | **a** a real payload on the Jolt body · b a speed/acceleration factor only |
| F7 | Cargo models | **a** Blender GLB in the life look, the procedural boxes as far LOD · b better procedural |

## Guardrails

- Car handling was tuned in plans 92/98: the payload is added mass only, checked on /dev/getin, never re-tuned.
- One Jolt world a load in the bed (`jolt-wrapper-cache`): destroyed on end; a memcheck cycle of load/spill/dispose.
- Aboard counts to everyone on change only (bandwidth); instanced static boxes for others' vehicles.
- New items (bread/pizza slice) in `Survivor::STACKS` + shared `STACKS` (`api-item-whitelist`); held kinds in `HELD`
  (`held-sweep-clears-unknown`).
- Toasts EN+PT as `en\x1fpt` split on the client.

## The phases

0. **Quick fixes.** Downed drops the load (and hurts food); pizza carried in one hand; own-car on cabs; fares at
   the road's edge; done's tip/late/damage scaled with the pay; fits-your-car on the board; MAX_BOXES tiers; the
   trolley's stack by cargo; a dropped pile drawn by n; the phone's PT class names, order picker = the server's
   doors, time left, distance, why Take is greyed; the meter as money; the bus refusal text.
1. **PT pass.** Stops carry a tag, the run line composed on the client (`loadLine(l, pt)`); server toasts EN+PT.
2. **Taxi.** F3a meter pay; the smooth-ride tip (hard brakes, hits while a fare's aboard), the fare speaks on each;
   destination line on getting in, pay + thanks on getting out; the hotel taxis' roof light on duty.
3. **Bus.** F5a: hold 4 s with doors open, skip empty stops, pay per stop with an on-time share; the NPC driver
   hands over at the next stop (pulls in, steps out).
4. **The delivery moment.** F4a parcels on the mat; the hand-over act (arms out, the NPC takes it — plan 123's
   tray hand-over); the NPC at home comes to the door; a cook hands the bag at the counter; F2a chain bonus; the
   done card counts up with its lines; bread/pizza for orders.
5. **Loads seen.** F1a aboard counts to all, static boxes on parked/others' vehicles; the boot or roll-up opens on
   load in/out (`car:boot`); markers: a ground ring and chevron at the door/dock, the back-in guide (distance, stop
   light), the bus stop ring.
6. **Cargo in Blender** (F7a): `tools/art/cargo/cargo.py` → `public/life/cargo.glb` (kraft box, crate, churn, hay
   bale, timber, tool chest, pizza boxes, paper bag, trolley), lazy; cargo3d.ts as far LOD; Jolt sizes unchanged.
7. **The depot.** A loading dock with bumpers, painted bays, pallets, roll cages, the dispatcher's window with a lit
   board, a yard light; painted dock bays at every dock; the depot livery (stripe + "DEPOT" panel) on vans, box
   truck, trailer, scooter box; the dispatcher NPC on shift hours; the trailer's kinematic Jolt box + far LOD.
8. **Weight and sound.** F6a payload mass; heavy carries walk slower leaning back, trolley push leans; lift/set-down
   from the knees; CC0 sounds (box thuds from the bed's knocks, lift, knock/doorbell, register chime, trolley rattle,
   roll-up door, air brakes, meter click, bus kneel + door hiss) and a scooter recording.
9. **Checks.** Unit tests (rank-scaled done, smooth tip, own-car cab, fits, the mat, downed drop, per-stop bus pay,
   PT line from tags); localized e2e per kind on a prod build; 20 boxes in a bed frame time on Low/High; a memcheck
   of 10 load/spill/dispose rounds.

## Progress

Built 2026-12-03 (night, unattended), all phases, forks as decided. Nothing committed.

- **0 Quick fixes.** Down (downAt/hp 0) drops the load where you lie, food hurt 0.25 (features/transport.ts tick); pizza
  one-handed (`load_pizza` not `carry`, CARGO pizza `carry:false`; person3d holds it flat on the right hand, a tray);
  own car on cabs (+15% on boarding); fares hail at the road's edge (`kerbNear` → busKerbAt); done's tip/late/damage
  and every line scaled by paid ÷ asked (rank); the board's `fits` (which of my own cars take it whole) + `mine`;
  MAX_BOXES tiers (transport-bed.ts `maxBoxes`: van 24, box truck 32, lorry 44, capped by `bedHolds` under a shut
  roof); the trolley's stack in heldAt (`trolleyCode`/`trolleyStack`, no Player field) drawn by its cargo and count; a
  dropped pile drawn by n (cargo3d `pileModel`, items3d/arms3d/dark index pass n); the phone: PT class names, vehicles
  it fits, distance, time, off-the-board time, why Take is greyed (your order / finish your load / rank), the order
  picker = the server's townDoors (no hq/east/south), PT place names; the meter as money; bus refusal text fixed.
- **1 PT.** Stops carry `tag` (door/dock/home/bus/kerb/me/parcel) + `building`/`who`/`no`; `stopName(s, pt)`,
  `loadLine(l, pt)`, `PLACE_PT`; the errand card, waypoint, prompts and phone compose names on the client; every
  server toast EN+PT (`bi`), NPC lines `biOf`.
- **2 Taxi.** F3a pay by the meter clamped 0.8–1.4× (`payFor` meterM); smooth-ride tip (−25% a hard brake, −50% a hit;
  server-side from Vehicle.v/at deltas > 7 m/s² and dmg zones); the fare speaks on getting in (where to), each
  brake/hit, getting out (FARE lines, module level); a player rider's driver toasted; the taxi's roof sign lit when
  free and its driver on Transport duty (Player.jobs), by day too (car/cars.ts beaconOf).
- **3 Bus.** F5a: a stop is held 4 s doors open (Vehicle.stop → the fold doors), empty stops skipped when passed,
  each stop paid at once (`busStopPay`, on-time share; jobs.done per stop), the card sums them. The line's NPC driver
  hands over at the next stop (npc-life: halt + out there) — at once if held at a stop, or after 20 s if stuck.
- **4 Delivery.** F4a parcels with nobody in (an NPC home not inHome, else 1 in 4) left on the mat: a Drop owned by
  nobody, 80% pay, 4 min, lifting it is plan 147's theft (onStolen). The hand-over: giver "give"/taker "take" acts;
  an NPC at home comes to the door (`answerDoor`), a cook at the counter hands the bag (`handOver`, "Order up"),
  thanks lines. F2a chain (+10% within 2 min, to +50%) on `after`. The done card counts its lines up (pay, tip, own
  car, chain, late, damage, the mat) then the total (LampErrand `DoneCard`, lamp.css), with the register's chime.
  Food orders: pizza ×2 or bakery bread ×2 or cooked meat; pizza/bread items (shared STACKS/USABLE/EATEN, API
  `Survivor::STACKS`, icons, strings, things.ts).
- **5 Loads seen.** F1a: `transport:seen` (every vehicle's [cargo, n], sent on change, ≤2/s) → tp/transport3d.ts draws
  them still (transport-bed `StillLoad`, one InstancedMesh a vehicle) in parked and others' vehicles; mine while I
  drive stays on the Jolt bed. `transport:lid` → the boot or roll-up opens 1.8 s (cars.ts `lidPulse`) + a thud /
  roll-up. Markers: ground ring + chevron over the next stop (wider for bus stops and docks); the back-in guide (post
  by the bay, lamp green → amber → red, metres on it, emissive only); reversing beeper near the dock.
- **6 Cargo in Blender.** tools/art/cargo/cargo.py (`blender -b --factory-startup -P tools/art/cargo/cargo.py`) →
  public/life/cargo.glb (487 KB, lazy: view.ts `lifeCargo`): kraft box, crate, churn, hay bale, timber, tool chest,
  pizza boxes, paper bag, trolley. Hands get the life model; beds, piles, still loads and the trolley merge it to
  vertex colours (cargo3d `adoptLife`); the procedural ones are the fallback/far LOD; Jolt sizes unchanged.
- **7 Depot.** tp/transport3d.ts: its dock's painted bay, hatched apron and bumpers; the yard's bays painted; pallets,
  roll cages of parcels; the dispatcher's lit board over her window (EN/PT); a yard light (emissive head + additive
  glow sprite at night, no real light); every other dock's bay and bumpers (built within 220 m). Livery on the depot
  fleet: white band + navy pinstripe and a "DEPOT" panel fitted to each model's own bounds (vans, box truck, the
  lorry's trailer). The trailer: a far box when only the tractor's far model shows; its box pulled on Jolt
  (PulledCar, another's or parked — never the one I pull; car/trailers.ts + cars.ts `trailerBodies`).
- **8 Weight and sound.** F6a: `WorldCar.setPayload(kg)` (physics/car.ts: inverse mass and inertia scaled — mass
  only, nothing re-tuned) fed from what's aboard my car (transport.ts → cars.ts `setPayload`, CARGO kg). Heavy carries
  walk slower (walker.ts carrySpec: walk × `carrySpeed`, down to 70%) and lean back from the chest (person3d, by kg); a
  trolley push leans forward by its stack; a box rises from low as it's lifted. Sounds (world/transport-sound.ts):
  thud (cars/hit-light), lift, knock, door bell, register chime (lift/chime), trolley rattle (cars/rattle), roll-up,
  air brakes, meter click, bus kneel, door hiss, reversing beep (cars/reverse-beep) — recordings in the repo where
  they fit, else synthesized.
- **9 Checks.**
  - packages/shared transport.test.ts **15/15** (new: meter pay + clamp, smooth tip, own cab, mat, chain, per-stop bus
    pay, PT names from tags, fits, trolley code round-trip, payload/carry weight).
  - apps/client transport-bed.test.ts **10/10** (new: tiers — a lorry draws 40 parcels; 20 crates in a box truck
    0.077 ms a frame; memcheck 10 load/spill/dispose rounds: heap +4.1 MB, nothing left on the model; StillLoad one
    draw, kept on no change); tp/items3d.test.ts **2/2** (piles by n).
  - apps/world-server transport.test.ts **9/9** (the bus test now waits on the handover; the doorsteps' teleports
    tolerant — `standNear` walks the last metres when the post's doorstep landing is 4 m off; the thief takes the
    courier's own drop, not a mat parcel) and new transport-care.test.ts **2/2** (knocked down: the load falls, food
    hurt; a nobody-in door: on the mat, `mat` cut on the card). Its own file: a downed player in transport.test.ts's
    room kept that file's teardown from ending (all its tests passed, the process hung).
  - apps/world-server money.test.ts **11/11** (plan 150's, rerun: pay only on duty unchanged).
  - tsc: client clean; world-server clean in my files (law.ts errors are plan 152's, mid-edit).

Left:
- e2e not run (no shared dev world; no prod build run tonight): per-kind localized specs, the 20-box frame on Low/High
  in a browser, /dev/getin with a full lorry (payload feel), the depot/livery/marker look in stills.
- Recordings wanted (CC0, none downloaded): scooter engine (still the snowmobile's), cardboard box thuds, a knock and a
  doorbell, register chime, trolley rattle on paving, roll-up door, air-brake pssht, taxi meter click, bus kneel and
  door hiss.
- Lift "from the knees" is the box rising + the reach — no leg IK/crouch clip (mocap library has none).
- The dispatcher stays at her window all day (shift hours not done: she's the hiring point and money.test expects her).
- Scooter box livery not done (decal fitted only to flat-sided vans, box truck, trailer).
- The mat test skips when the board has no round with a nobody-in door within 40 s (random).
- Why a downed player hangs transport.test.ts's teardown (survival/money/law on down, offline) not found — the test
  lives in its own file instead.

**Review 2026-12-03:** the pizza item had no picture (`life/items/pizza.webp` 404 in the game): a slice (wedge,
crust, pepperoni) added to `tools/art/items/render_items.py` and rendered with `--game --only pizza`.

**Kerb bays 2026-12-03 (user's pick "Vaga junto ao meio-fio"):** the yellow dock marks ran 9 m from the door across
the pavement into the lane. Now a street door gets a loading bay in the lane along the kerb (2.7 × 11 m, outline,
end hatches, CARGA E DESCARGA / LOADING ONLY read from the street; `kerbOf`/`kerbBay` in tp/transport3d.ts); a door
with no street keeps the old yard bay. The back-in guide post stands on the pavement at the bay's end. Town parked cars
in a bay (`KERB_BAYS` + `TOWN_CARS[].bay` in grounds.ts → `BAY_CARS` town-car-0/5/8/9 in car/homes.ts) are no
longer made: homesOf drops them like a God mode remove, taxis/gloveboxes/road cars skip them. Tests: shared
transport 16, world-server cars 21, transport 9, dark 7, survival 17, god-vehicles 1 (now waits on homesOf(null)).
