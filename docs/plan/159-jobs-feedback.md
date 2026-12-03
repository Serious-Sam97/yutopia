# Plan 159 — Jobs feedback: boxes in the bed, the radar while driving, deliveries, the desk's counter

Asked 2026-12-03, after playing the delivery jobs (still of the orange pickup on Main, its bed loaded):

> 1- As caixas estao ultrapassando textura como mostrei na foto
> 2- Ao dirigir o mapa fica olhando pra direção errada e nao para a direção que o carro está
> 3- Algumas casas e locais tem opçao de pegar item, o que acaba atrapalhando entrega, poderiamos melhorar essas interações
> 4- Um indicador melhor que a entrega foi feita
> 5- Ter os jobs no celular é legal, mas quando eu for no trabalho conversar no departamento, a UI deveria aparecer em uma modal, seria melhor do que só abrir no celular

Builds on plans 144 (jobs), 145 (transport), 150 (jobs quality), 151 (loads on Jolt, the errand card), 156 (the job
offer panel), 125 (look F: GTA × Sims HUD).

Status: **forks decided by the user 2026-12-03: F1 the user's own idea, Jolt with the model's walls (see below),
F2a, F3a, F4b, F5a, F6b (straight through, stills at the end).** Not built yet.

## What's there now (read 2026-12-03)

### 1. Boxes through the bed
- `apps/client/src/world/transport-bed.ts` `bedOf(kind)` has **one bed per kind**, from hand numbers. A pickup's bed
  runs from `−behind + 0.15` to `−behind + 1.85`, with the floor at 0.95 m and walls of 0.45 m. `behind` is the kind's
  (`CAR_BODY.pickup.behind` 2.84).
- The pickup comes in three models with different beds: `pickup-single` (5.2 m), `pickup-crew` (5.5 m, a longer cab)
  and `pickup-flatbed` (a drop-side flatbed on a separate frame: the still's). Each lays its bed in a different place
  and at a different height, but `bedOf` uses the same numbers for all three.
- `bedSlot()` lays boxes from the bed's front (`x1`) backwards. On the flatbed the front row lands across the
  headboard, which is the still. The Jolt walls in `transport-bed.ts` (my own vehicle) and the still loads in
  `tp/transport3d.ts` (other people's) both come from `bedOf`, so both are off the same way.
- The same could be true of the van, the box truck and a car's boot. Their numbers were measured once, on 12-02,
  and the box truck's cab changed in plan 158.

### 2. The radar while driving
- `components/hud/lamp/LampHud.tsx` `Radar` turns the map by `w.tp.yaw`, the on-foot camera's orbit:
  `g.rotate(-π/2 − yaw)`.
- Driving uses the car's own camera (`car/cars.ts` `cam`, which follows the car), and `tp.yaw` is never updated
  while driving. So the map stays turned the way the walking camera last looked, whichever way the car goes.

### 3. Other "take" options in the way of a delivery
- `ctl/focus.ts` `updatePrompt()` already puts my run's prompt (`transportPrompt`) ahead of a car's door. But the
  hand-over appears only within `DROP_REACH` (3.5 m) of the stop's point and only with the load in hand.
- Things near doors offer their own E while I carry a parcel:
  - the animals' feed crates (`crate:` → "Pegar pão / sementes / nozes / maçãs / cenouras", plan 126/127);
  - the dark's drops ("Pegar {item}");
  - umbrella stands, a lot's sign, and whatever the walker's focus lands on (a door, a thing in a shop's window).
- Carrying a box in both hands, I can still "take" another thing.

### 4. A delivery done
- On a hand-over the server only answers a missing person ("Ninguém em casa — deixada no capacho").
- The errand card (`LampErrand.tsx`, `transportDone`) and the chime come only when the **whole run** ends. A run of 3
  parcels gives nothing at the first two doors except the marker moving.

### 5. Jobs at the desk
- At a job's desk the prompt is "Empregos · {job}", or "Pedir emprego" when not hired.
  - Not hired: it opens plan 156's `JobOffer` panel (a modal).
  - Hired: it **opens the phone on its Jobs app** (`focus.ts`: `ph.setOpen(true); ph.open("jobs")`).
- The phone's `Jobs` (`phone/screens/money.tsx`) lists every job: rank, XP, next rank, pay so far, the way there,
  and quit. Each job's own work lives in its app or board: the depot's runs, duty on or off, the station's.

## The idea

1. **Beds measured from the models.** The Blender build writes each variant's back into the manifest. That is its
   floor, the inside of its front wall or headboard, its tailgate, and its sides and their height, as points like the
   hubs. `bedOf` then takes the **variant**, not the kind. Boxes are laid inside the back, the Jolt walls are
   where the model's walls are, and anything that doesn't fit isn't drawn (`bedHolds`). This covers every vehicle that
   carries: the pickups, the van, the box truck, a car's boot, the scooter's box and the trailer.
2. **The radar turns with the camera that's on.** While driving that's the car's camera, so it turns with the car
   as GTA's does. The car's camera hands its yaw to the radar.
3. **A delivery in my hands takes the E.** With a load in both hands I can't take anything else, so feed crates,
   drops and stands aren't offered. Near the stop the hand-over prompt wins over everything else. Its reach is a little
   longer, measured to the door rather than to a point in front of it.
4. **Each hand-over is seen.** A stamp across the screen ("ENTREGUE · 2/3"), the register's sound, the pay or tip
   counted, the stop ticked on the errand card, and the marker moving on to the next stop. The run's own card is
   kept for the end.
5. **The desk is a counter.** Talking at the job's desk opens a modal in the HUD's look, the person behind it.
   It holds that job's page: rank and XP, what the next rank brings, pay today and in all, duty on or off, the
   board of work to take, and quit. When I'm not hired it is plan 156's offer, now one page of the same modal. The
   phone keeps its app for when I'm away.

## Forks (decided by the user 2026-12-03)

- **F1, beds:** the user's own idea, asked back as "isn't it easier to just use Jolt and give the model that wall
  with collision?". The bed is already a little Jolt world (`transport-bed.ts`), but its walls are hand-numbered
  boxes. So each model's own floor, walls, headboard and tailgate are exported from Blender, per variant, as simple
  shapes. They become the Jolt bed's colliders, and the boxes are born inside their bounds and settle on their own.
  Other people's vehicles draw their still loads inside the same bounds. This covers every vehicle that carries.
  The other option offered, the bed's exact mesh as a Jolt mesh shape, was not taken.
- **F2a:** the radar turns with the active camera, the car's while driving, as in GTA.
- **F3a:** hands full: with a load in both hands nothing else is offered to take. Near the stop the hand-over wins
  everything, with its reach out to the door.
- **F4b:** each hand-over shows the stamp ("ENTREGUE · 2/3"), the sound, the pay or tip, the stop ticked and the
  marker moved on. When someone's home, the NPC comes to the door, takes the box and thanks you.
- **F5a:** the desk opens a counter modal with that job's page. Not hired, plan 156's offer is its first page. The
  phone keeps its app.
- **F6b:** straight through, with stills at the end.

## Phases

0. **Measure.** Stills of every carrying vehicle loaded full, from the side and from above: the pickups (all 3), the
   van, the box truck, a car's boot, the scooter and the trailer. Note where boxes cross a wall.
1. **Beds from the models (F1).** `tools/art/cars` exports each variant's back as collider shapes (boxes for the floor,
   the walls, the headboard and the tailgate; open or shut) into the manifest. `transport-bed.ts` builds its Jolt bed
   from them; `bedOf(variant)` / `bedSlot` take the inside bounds, so boxes are born inside and `transport3d` draws
   others' loads there. The server's `placesOf` / `bedHolds` count what fits.
2. **Radar.** The car camera's yaw goes to the radar (`LampHud` Radar), along with the boat's and the bike's if they
   have their own camera.
3. **Hands full.** `focus.ts`, the animals' crates, the dark's drops and the stands: nothing taken while a load is in
   hand. The hand-over's reach goes to the door, and the prompt wins near the stop.
4. **Hand-over seen (F4b).** The server sends `transport:handed {stop, i, n, pay, tip}` on each hand-over. The client
   shows the stamp, the sound, the errand card's tick and the marker. When the home's resident is in (plan 123's
   NPCs at home), they come out to the door, take the box from my hands with the hand-over act and say thanks; the
   box goes in with them. Nobody home: left on the mat, as now.
5. **The counter.** A `JobDesk` panel in `PanelHost` replaces opening the phone at a desk. Its pages are offer,
   my job, the board and duty, with job-specific parts from each job's module (transport's board, the station's
   locker…).
6. **Checks.** Unit tests (beds inside their models' walls, hands-full prompts), a server test for `transport:handed`,
   and a live probe as Bia: pickup loaded with no box through a wall, the radar turning as the car turns, a delivery
   at a house with a feed crate by its door, the stamp, the desk's counter.

## Progress

**All phases built 2026-12-03, straight through (F6b). Uncommitted.**

- **1 Beds (F1).** `tools/art/cars/beds.py` ray-casts each carrying model's back in Blender: floor (highest of nine
  down-rays), roof (median of up-rays, none = open), front/back walls and their heights, sides station by station,
  and blocks standing in from them (a pickup's wheel tubs). `build_cars.py` measures as it builds; every variant's
  `"bed"` is in `manifest.json` (nothing else in it changed). `transport-bed.ts` `bedFromModel` turns it into the Jolt
  bed's solids (shut backs: walls up to the roof; an open bed's tailgate dropped for loads longer than it), `bedSlot`
  lays inside `zl…zr`, `bedHolds` counts only what fits. My car and others' still loads (`transport3d`) both take the
  model's bed (`glb.ts` `modelBed`). The flatbed's front row now starts at x −1.155, behind its headboard (was −0.99,
  through it). The server's `placesOf` is unchanged: `bedHolds` only caps what's drawn.
- **2 Radar (F2a).** `view.ts` `viewYaw()`: the game camera's facing while it's on (`gcMix > 0.5`), else the walking
  yaw. LampHud's radar and the pause map's arrow use it.
- **3 Hands full (F3a).** `transport.ts` `handsFull()`. With a load in hand: the hand-over prompt wins first in
  `focus.ts`; the rack, umbrella stand, feed crates and toys (`targets.ts`) and the dark's drops aren't offered. The
  stop's reach is measured to the door too (`Stop.door`, `DOOR_REACH` 2.4 m, `atStop`), on client and server.
- **4 Hand-over seen (F4b).** The server sends `transport:handed {i, n, stop, pay, out?, taken?, last?}` on each
  hand-over; the client stamps "Entregue · i/n" (or "No capacho"), plays the till, and the errand card ticks each stop
  (✓ / ● / ○, "capacho"). The NPC at the door is plan 151's `answerDoor`, kept.
- **5 The counter (F5a).** `JobDesk.tsx` in `PanelHost` (`panel.kind "job-desk"`): not hired → plan 156's offer
  (`stay`: Hire turns it into the desk); hired → My job (rank, XP, next rank, pay, duty, quit) and The board (the
  job's own board from the phone), Tab between, Esc / walking off closes. The phone keeps its Jobs app.
- **6 Checks.** Client transport-bed + targets 17/17 (new: every model's slots inside its walls; a measured bed's Jolt
  holds its boxes; hands full). Shared 89 pass + new `atStop` test; the one red ("Transport hires at the depot's
  window", −429.25) is already red at HEAD fbbe0535. Server transport.test.ts 9/9 (new `handed` asserts). tsc 0 on
  client, server and shared. Live probe as Bia (`e2e/zz-jobs159.mts`, offline world :2667): six parcels drawn and
  settled inside the flatbed's bed (y 1.125), radar followed the car (−2.307 vs car −2.308) while the walking yaw
  stayed −1.04, nothing spilled after a turn and stop, at the door the prompt was the hand-over and no dark target,
  stamp "Delivered · 1/6 Bookshop · +§70", stop ticked, the desk opened the modal (board page, duty off, Esc).
  Stills in `design/jobs159/`. Note: teleporting next to the Town hall's door lands 5 m off (the stairs), so the
  bank teller shows there; walking to the marker works.

**Double check (2026-12-03, with an independent read of the diff):**
- **The server now counts what fits (phase 1's last part, missed in the build).** Before, a saloon took milk
  churns or timber it couldn't hold: carried, never drawn, so it couldn't spill or be knocked. Fix:
  - The measure is shared. `packages/shared/src/car/beds.ts` holds `ModelBed`, `bedSpace`, `bedHolds` and
    `modelHolds`.
  - `beds-measured.ts` is generated by `beds.py`'s `write_shared`, and `build_cars.py` calls it too. It is
    excluded from biome like vortexArt.
  - The client's `transport-bed.ts` and `glb.ts` `modelBed` read the shared module. The cargo box sizes moved to
    shared `CARGO_BOX`.
  - The server knows each car's model (`lookFor(...).variant`). `takes()` refuses a load the model's back can't
    hold (cantCarry), and `roomFor()` caps the dock back-in, the by-hand load-in, the seat and loose logs. The
    board's "fits your …" checks each owned car's model.
  - A test checks the shared table equals the manifest's, and that a saloon takes no churns or timber.
- **The stamp's pay** is its share at my rank (as the board shows), at `MAT_PAY` when left on the mat. Before, it
  was rank 1 even on the mat. The done card still settles time, damage and the chain on the whole run.
- **The nearest stop wins**, not the first listed, on both client and server: terraced doors side by side.
- **Radar:** a game camera looking near straight down (chess, pool) falls back to the walking yaw. The cutoff is
  now 0.2, not 1e-3, so it doesn't jitter.
- **Kept, noted:**
  - The door disc (`DOOR_REACH` 2.4 m from `doorOf(b, 0)`) adds nothing outdoors. The 3.5 m stop disc, 2 m out from
    the door, already covers it. Its one effect is a hand-over from just inside a ground-floor shop. The prompt
    winning is what fixed point 3.
  - The counter's Tab switches pages and takes Tab from the boards' buttons, which are mouse-driven.
- **Re-checked:** shared beds and transport 18 pass (only the depot-window red already at HEAD); client 17/17;
  server transport + cars 32/32; tsc 0 on all three; probe a + b + c green again (flatbed bed, radar −2.290 vs car
  −2.290, nothing spilled, hand-over prompt, stamp "Delivered · 1/3 Bookshop · +§22", tick, the counter).
