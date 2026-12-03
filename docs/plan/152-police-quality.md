# Plan 152 — Police, done well: a chase that's fair, an arrest you act out, a station that's a station

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". One of plans 150–155 (one per job). Builds on plan 146.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through.

## Where we are, from the code (audit 2026-12-02)

- **A wanted driver can't be stopped**: the taser skips anyone in a car; cuffs need down/tased/hands up; hands up is
  refused in a car; pull-out is for NPC drivers only.
- **NPC officers "hop"**: every 6 s they jump to 35 m of the suspect with no sight check (pop into view, refresh the
  circle); yet stepping into any shop drops the chase (targets on level 0 only).
- **Upstairs escapes**: `inCircle` counts upper storeys as outside → stars gone in 16 s.
- **NPC officers tase first, shout after** (25%); an NPC arrest teleports the suspect to the cell 3.5 s after cuffs.
- **Leading**: the suspect trails 1.1 m behind the officer.
- **Units don't scale** (always 2 NPC officers); **the circle pinpoints** (centred on the suspect while seen, sent to
  everyone).
- **Cell**: everyone at one spot, the bars no collider (snapped back each 500 ms), no gate, nothing to do.
- **Booking is a tap of E**; no records; **the siren changes nothing in the world**; the suspect can't see who's
  calling.
- **Objects**: the taser three yellow boxes (`tp/taser3d.ts`); dart wires last 1.1 s of a 5 s drop, end at a fixed
  point; no cuffs model; no uniform/badge for players, NPC officers a plain shirt/vest/cap; the light bar two boxes
  swapping at 2 Hz, nothing lit at night; livery on the doors only, SUV/van all black; the station generic office
  pieces; the cell boxes.
- **UI**: law toasts English (and the client toast doesn't split); call `where` raw coordinates, `by` English; the MDT
  shows vehicle ids not plates, positions live (a free GPS), "seen … ago" is the theft's time; the cell clock
  compares server time with the client's; no "H: surrender" hint; strikes/fired never shown; officers have no circles
  or call pins on the radar, suspects no police blips; BUSTED bare; "taser" untranslated.
- **Sound/acts**: lights and siren together, one recording; the radio a synth blip, no dispatcher voice; the taser
  Vortex's sample pitched; no cuff click or cell clang; no cuffing act, no kneel, tased = a plain fall, no
  pushed-in get-in, NPC officers no act while cuffing.
- **NPCs**: nobody at the hiring desk; NPC officers wait outside the door.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Pull-over | **a** a stopped suspect may put hands on the wheel (H); an officer at the driver's door holds E 1.5 s to drag them out · b also spikes/PIT · c taser through the window |
| F2 | Leading | **a** suspect in front, the officer's hand on the arm, held to a walk · b trailing |
| F3 | NPC arrest transport | **a** a short walk, then a fade into the cell · b a full drive (later) |
| F4 | Lights at night | **a** glow sprites + a flashing ground decal, no real lights · b one pooled real light |
| F5 | Uniform | **a** worn automatically on duty, own look back off duty · b chosen at the locker |
| F6 | Dispatcher | **a** squelch + text lines (EN/PT), recorded voice lines where CC0 exists · b TTS |
| F7 | Units | **a** NPC units scale with stars (1–4; at 4★+ even with players on duty) · b fixed 2 |
| F8 | Cell time | **a** keep 30 s a star, add things to do (sit, the bunk) · b 60 s a star |

## Guardrails

- Player 64/64 fields: nothing new on Player; wire through messages (`law` uint8 stays).
- No real lights for the bars (`perf-investigation`: idle lights ≈ +50% on High); `three-shadow-light-no-map`.
- Car seat code (plans 98/100): the drag-out reuses the jack act's path; cars.test must stay green.
- Uniform via the wardrobe recipes (plan 60/138); look strings under 255 bytes.
- Toasts through plan 150's `{text, pt}`.

## The phases

0. **Words and clarity.** Law toasts EN+PT; calls' `where` from `areaAt` [en, pt] and `by` EN+PT; MDT plates =
   the real plate, positions only when seen, "seen" the real last-seen time; the cell clock by ms left; the
   "H: surrender" hint; a badge chip with strikes/fired; a phone icon over a calling NPC; BUSTED with charges and
   officer; the unused `const p` gone.
1. **The chase.** Hop only out of the suspect's sight; a ground storey: wait at the door keeping the circle; any
   storey of a building in the circle counts; shout first, 2.5 s, tase only if they run or draw; F7a units by
   stars; the circle's centre offset within r/3; officers' radar shows circles and call pins.
2. **Pull-over (F1a).** Hands on the wheel in a stopped car; drag-out at the driver's door (1.5 s hold), stiff long
   enough to cuff; plan 143 NPC traffic pulls over for a siren, pedestrians look.
3. **The arrest act.** The cuffs model on both wrists + a belt pouch; the cuffing act (officer behind, 2 s); kneel
   with hands on head (3★+ or ordered); F2a leading; the pushed-in, head-guarded back-seat get-in; F3a NPC arrest walk
   + fade; the booking act (3 s, a mugshot flash) writing a record to the MDT's records tab.
4. **The cell.** A collider and a swinging gate; spread-out spots; a bunk to sit on, toilet and sink (not on the
   layout's bench).
5. **The kit's look.** The taser as a GLB from the guns pipeline (angled grip, guard, two-bay cartridge, laser, LED;
   a red dot while aiming; a belt holster); NPC officers' `Npc.held` = taser; dart wires tied to the chest bone the
   whole drop + a twitch; the light bar as LED modules with a pattern, takedown/alley lights, pods on the SUV push
   bar, F4a glow; unit numbers on roof/boot, "190" on the back, SUV/van two-tone.
6. **The uniform (F5a).** Police pieces in the clothes pipeline: shirt with patches, badge, duty belt (holster,
   taser, cuffs, radio), POLÍCIA on the vest's back; worn on duty; NPC officers in it.
7. **The station alive.** Booking counter with a height chart and camera, fingerprint pad, caged evidence lockers,
   a wanted board with live faces, a dispatch console, a locked gun rack, flags; a desk sergeant at the hiring desk, a
   dispatcher at the console, officers walking the floor; NPC officers start inside and walk out.
8. **Sound.** Tap G lights, hold G siren, wail/yelp/hi-lo, horn yelp; the radio's squelch + F6a dispatcher lines per
   crime and area, heard near the car; the taser pop + 5 s crackle; the cuff ratchet, the cell clang.
9. **Checks.** law.test: upstairs in the circle keeps stars; no hop in sight; shout before tase, hands up not tased;
   pull-over and drag-out; prisoners spread with no snapping; bilingual toasts/calls; plates real + last seen.
   Client: lead spot, light-bar pattern, area names. A localized two-browser e2e on a prod build (crime → cuffs →
   lead → back seat → booked from the car → cell → out). Stills of car, taser, cuffs, uniform, station.

## Progress

**All phases built 2026-12-03, unattended (forks as decided above). Not committed.**

- **0. Words and clarity**: every law toast is `bi(en, pt)` (server `features/law.ts` `say`/`strike`); calls'
  `where` is the nearest named building or street in both languages (`whereIs`: "by the Bakery\x1fperto da padaria"
  / the way's name / a bearing out of town) and `by` "Officer X\x1fPolicial X"; the officers' radio line
  (`dispatchLine`, shared `law.ts`). The MDT (`phone/screens/police.tsx`) shows the real plate (`plateFor`, worn by
  the client's cars too: `car/cars.ts` buildCar), the last place and time an officer saw it (no waypoint till then),
  and a Records list. Cell and fired clocks are sent as ms left (`jailLeft`/`firedLeft`). `LampLaw.tsx`: the "H
  surrender" card, hands up/kneel card, a badge chip (strikes/3, suspended clock), the cuff/drag/book progress
  cards; "taser" in PT. ☎ before a calling NPC's name (`tp/parts/tags.ts`). BUSTED with the charges and the
  officer (`world/law.ts`). The unused `const p` gone.
- **1. The chase**: NPC units hop only out of the suspect's sight (8 tries); a suspect in a building: they wait at
  its door and keep the circle there; any storey of a building in the circle counts (`inCircle`); the shout first
  ("Police! Hands up!" / at 3★+ "On your knees…"), the taser drawn on them (Npc act `law-aim`), the dart only after
  2.5 s if they run or draw, or after 7 s; units by stars (F7a, `unitsTick`, 1–4; at 4★ even with players on duty);
  the circle's middle off the suspect by up to r/3, re-rolled every 9 s. Radar (`LampHud.tsx`): officers on duty see
  every wanted circle and the last 3 min of calls as pins; the wanted see police blips (officers on duty and units).
- **2. Pull-over (F1a)**: H at a stopped car's wheel puts the hands up (`law:hands`; `ctl/input.ts` gives H to the
  law before the horn when wanted — `lawWheelKey`); E held 1.5 s at the driver's door drags them out (`law:drag`,
  `carSeat.out`, then stiff 4.5 s to be cuffed; NPC units do it too). NPC traffic pulls over for a siren coming up
  behind (eased to a stop, hazards, held 3 s after: `npc-drive.ts`); people standing about turn to look
  (`features/npc-life.ts`).
- **3. The arrest act**: cuffs on both wrists (`tp/cuffs3d.ts` drawn on the wrist joints by `tp/person3d.ts`; the
  pouch on the duty belt is the uniform's); officer acts on `Player.act` / `Npc.act` "law-…" drawn by
  `person3d.lawFrame`: cuffing from behind (the client steps the officer behind: `cuffSteer`), leading (F2a: the
  suspect ahead-right, the hand on the arm, held to a walk — `leadSpot`), the hand over the head into the back seat
  (`law-guard`), the drag, the booking camera; kneel with hands on head (3★+ or ordered — `law:kneel`, eased kneel
  pose). F3a: an NPC arrest walks them to the door, a fade (`law:fade`), then the cell. Booking is an act of 3 s at
  the desk, the mugshot flash (`law:mug`), and a record on the MDT (`LawBoard.records`, last 60).
- **4. The cell**: its bars are station furniture now (shared `fam/police.ts` `cell_bars`, `cell_gate_bars`: solid in
  the physics both sides), the gate drawn and swung by the view as someone's put in or let out
  (`tp/cell3d.ts`, `law-math.ts CELL_GATE`); the jailed client is walked back from the gate's gap (`cellSteer`) so
  there's no snapping; four spread spots; a steel bunk (a seat) and a toilet-and-sink along the west wall, the
  layout's bench kept.
- **5. The kit's look** (helper A): the taser as a GLB from the guns pipeline (`public/life/guns/taser.glb`,
  `tp/taser3d.ts`), its laser's red dot where it falls (a sprite on a physics ray, `person3d.taserDotFrame`); NPC
  officers hold it; dart wires on the chest joint the whole drop with a twitch and sparks (`tp/arms3d.ts`,
  `Person3D.chestAt`); the LED light bar with its pattern (`tp/car/lightbar.ts`), push-bar pods, unit numbers,
  two-tone SUV/van (`tp/car/glb.ts`, `public/life/cars/extras/*.glb`).
- **6. The uniform (F5a)** (helper B): `tools/art/life/extras.py` `duty` (belt, holster with the taser's back, cuff
  pouch, radio, badge, POLÍCIA on the vest's back, patches) → `extra-duty.glb`; shared `uniform.ts` `dutyLook`
  (under 255 bytes) worn on duty by the server (`uniformTick`), own look back off duty; NPC officers in it.
- **7. The station alive**: new pieces (shared + client `fam/police.ts`): mugshot backdrop with height lines, the
  booking station (camera arm + fingerprint glass), caged evidence lockers, the locked gun rack, flags, the dispatch
  console, the wanted board (static posters), plus phase 4's cell pieces — a round-1 layout addition to the station
  (`furnish-layouts.ts`, `since: 1`: laid into worlds that have the station already). Staff NPCs: Sergeant Duarte at
  the hiring desk, Dispatcher Nunes at the console, Officer Prado walking the floor; NPC units start inside (one
  posted on the step) and walk out.
- **8. Sound**: tap G the lights, hold G the siren, again for the next tone — wail (the chosen recording), yelp
  (`siren-b`), hi-lo (`siren-c`), then silent (shared `CAR_FLAGS.sirenTone`, bits 17–18, a car's only); the horn is
  a yelp while the siren sounds (`car/sound.ts`). The radio's squelch with the dispatcher's lines heard near a police
  car or officer (`law:radio`); the taser's pop and 5 s crackle; the cuffs' ratchet and the cell's clang.
- **9. Checks**: `law.test.ts` 9/9 (3 new: upstairs in the circle keeps the stars + bilingual call + kneel on
  order; pull-over, drag-out, cuffed, the real plate seen by the officer; NPC units by stars, told first, hands up
  never tased, walked in, booked, on the record and in a cell spot). Client `law-math.test.ts` (lead spot, pick,
  behind, plate, dispatch line), `furn/fam/police.test.ts` (every piece on its footprint, floor, ceiling, tris,
  shape round its model; the bunk's seat), `tp/car/lightbar.test.ts` (pattern). Shared `furnishings.test`,
  `spaces.test` (expectations: the station's round-1 additions, the cell's bunk and toilet), `kinds.test`,
  `uniform.test`, `jobs.test`.

**Tests, final run 12-03** (after plans 150, 153–155 landed): world-server law 9/9, crime 9/9, money 11/11, builder
6/6, detective 2/2, npc-life 6/6, drivers 1/1, cars 21/21, schema 1/1, whys 1/1; transport: every test passes (12/12, the
two plan-151 ones included) but the file doesn't exit and is cut off by the timeout, twice (it's plan 151's, in
progress: not mine to fix). Shared 70/70; client 31/31; client and world-server tsc clean.

**Left**
- The localized two-browser e2e on a prod build (crime → cuffs → lead → back seat → booked → cell → out) and the
  stills (car, taser, cuffs, uniform, station) — not run unattended (house rules: no e2e against the shared dev
  world).
- Recordings wanted (no downloads): dispatcher voice lines (EN/PT, CC0), a cuff ratchet, a cell door clang, a
  taser crackle — all synth now; a cleaner yelp than `siren-b` (it has traffic under it).
- The wanted board's posters are drawn, not the live wanted faces.
- NPC traffic only slows to a stop for a siren (no swerve to the kerb); the alley lights stay dim decals.
- "No hop in sight" has no test of its own (covered by the unit's walk in the NPC tests).
- `shared/avatar.test.ts` "one style … City-pop" fails on a bot's pinned gender — not from this plan (avatarFromSeed
  untouched); left for its owner.

**Files outside the plan's list touched**: `apps/client/src/world/tp/view.ts` (dart chest hook, the cell gate),
`car/cars.ts` (plates, siren keys/tones), `car/sound.ts`, `tp/car/glb.ts`, `tp/car/model.ts`, `tp/car/sheet.ts`
(helper A), `ctl/input.ts`, `store.ts`, `grounds-life.ts`, `tp/parts/tags.ts`, `LampHud.tsx`; shared `protocol.ts`,
`avatar.ts`, `car/net.ts`, `fam/index.ts`, `structure/furnish-layouts.ts`, `structure/spaces.test.ts`, `package.json`
(`./uniform`, `./fam/police`); `apps/world-server/src/npc-drive.ts`, `features/npc-life.ts`;
`look/life-people.ts`, `tools/art/life/extras.py`, the person GLBs rebuilt (helper B).

**Review 2026-12-03:** the desk sergeant was made twice (plan 150's `folk:sergeant` "Sgt. Duarte" and this plan's
`staff:desk`, both at the hiring desk): `staff:desk` dropped — plan 150's greets and hires.
