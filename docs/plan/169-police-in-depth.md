# Plan 169 — Polícia, in depth

Asked 2026-12-05:

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5. Vamos criar um plano para cada um melhorando, otimizando
> TUDO, dando mais detalhes, melhorando as mecanicas! O goal here é melhorar e detalhar a experiencia que temos, todos
> estao muito rasos. Quando digo razo falo nos detalhes das coisas, jogabilidade das mecanicas etc... o que temos hoje
> deve ficar BOM

One plan a job: 168 Transport, **169 Polícia**, 170 Criminoso, 171 Construtor, 172 Detetive (167: the jobs' places in
God mode, apart). Decided for all five (2026-12-05): **what's shallow is remade** (a mechanic redesigned whole, with
its art, sound and motion — no systems around the jobs: no goals, parties, career pages); **sounds are CC0 recordings**
listed in `sources.json` (plan 75); **each act gets its own clip** (CC0 mocap where there is one — plan 137's library —
Blender where there isn't, hands on the things: plan 78); **five ranks stay**, each opening something; nothing costs
(every fine, fee and price an Economy setting, off); melee, burglary and heists stay later plans; **the five are built
straight through, 168 → 172**, a commit a phase, stills at the end of each.

Status: **planned 2026-12-05; forks decided 2026-12-05, one by one — all recommended** (F1a … F11a, below).

## Where we are, from the code (audit 2026-12-05)

`S` = world-server `features/law.ts`, `SH` = shared `law.ts`, `C` = client `world/law.ts`, `P3D` = `tp/person3d.ts`.

- **One paid act, and only against players.** Booking a wanted *player* pays 60 × ★ × rank (S:796); nothing else
  pays. A suspect is a `Player` (S:86, 860): with no criminal online an officer has nothing to do. No NPC offender,
  no ticket, no traffic stop, no patrol.
- **A call is a line of text.** One template (`dispatchLine`, SH:160), a synth blip, a diamond on the radar for
  3 min. No accept, arrive or close; answering pays nothing; calls never resolve.
- **Seeing is a 55 m circle.** "Seen" is 360°, the same by day and night, a ray (S:1666–1691): no cone, no last-seen
  place, no description. Stars are all or nothing (`clear()`); 5★ plays as 4★ (units cap at 4, SH:139).
- **Hide in any shop.** A unit at a door never sets `seenAt` (S:1426): the stars run out with the officer outside.
- **Going down clears every star** (S:576–581), free.
- **Cuffing is a tap** and a 2 s bar (S:868–886); a failed cuff says nothing; the suspect can do nothing. The escort
  runs on the *suspect's* client (C:270), "into the car" is their client retrying `car:enter` eight times (C:331).
- **Booking is two teleports** (the height chart, the cell: S:934–963) — or none: from a car within 30 m of the
  door it's instant, no act (S:942–954). The cell: 30 s a star, nothing to do, the timer runs offline, a restart
  forgives. Hot cash "taken as evidence" is deleted (crime.ts:1033).
- **Force is free.** An officer may shoot any wanted player at any star, surrendered or not (S:466). A strike is only
  for touching the unwanted — and that branch falls through to make the *officer* a suspect (S:465–494).
- **The car is a car with lights.** Siren and lightbar are good (tp/car/lightbar.ts, three tones); NPC traffic stops
  3 s for it (npc-drive.ts:614) and then there's nothing to do. A driving suspect can't be stopped: no PIT, no
  spikes; drag-out only once they're under 1.2 m/s (S:966).
- **NPC units** walk, hop-teleport to 35 m (S:1434), never armed, never enter a building, never drive; four lines
  between them. Their arrest ends in a fade.
- **The station is décor**: gun rack, evidence cage, wanted board (static posters), dispatch console — nothing
  reads them. Nunes and Prado have no lines. `costs.fines` is on the Economy page and read by nothing.
- **Not crimes at all**: running someone over, stealing a *player's* car (cars.ts calls the law only at 516, 535,
  1868, 1896), anything of traffic.
- **Ranks 2–5 open nothing** (jobs.ts:107–113). The locker gives a taser; cuffs are implicit; no gun, torch, radio.
- **Stand-ins**: every law act is two IK hand targets (P3D:1987–2092), kneel is the downed pose, tased is the
  generic fall; every sound but the sirens is synthesized (C:129–235). 9 server tests; a chase, the cuffs, the lead
  and the cell were never seen live with two people (plans 146, 152 Left).

## What we take from the games

- **GTA V**: the wanted system — sight cones, a search area that follows where you were last seen, stars that blink
  and drop one by one, units that arrive by car and escalate.
- **LSPDFR / Police Simulator: Patrol Officers**: the call's life (accept, en route, on scene, code 4), the traffic
  stop (lights, kerb, window, licence, the terminal, warn / ticket / arrest), procedure that can be done wrong.
- **L.A. Noire**: the foot chase and the tackle; the warning shot.
- **Mafia**: traffic police that notice speed and a broken lamp.

## The idea

1. **Work without a criminal online** (F1a): townspeople offend — a brawl, a shoplifter running from a till, a
   stolen car driven off, an armed hold-up, a drunk driver, a wanted face on the street. Each is a call; each
   suspect has a temper (gives up, runs, fights, drives off); each can be stopped, cuffed, led, driven in, booked —
   and paid for.
2. **A call has a life**: typed, with a priority; accepted, en route, on scene, closed; paid by how it ended.
3. **Being seen is a cone and a memory**: officers and units see ahead of them, less at night, more with a torch or
   the car's spotlight; the search goes to where the suspect was last seen and what they looked like; stars fall one
   at a time.
4. **The arrest is played by both sides** (F3a, F8a): shout, taser, tackle; cuffs held on through a struggle; a grip
   the suspect can break; a search; a seat. Force has a ladder, and climbing it too fast costs.
5. **The car is a tool** (F2a, F4a): pull a driver over and work the stop at the window; end a pursuit with a PIT
   or a spike strip; a terminal, a PA and a spotlight aboard.
6. **The station works** (F9a, F10a): kit by rank from the locker and the rack; booking as a procedure through real
   doors; evidence kept; a cell you walk into.
7. **NPC units are police** (F5a, F6a): they drive, get out, chase inside, draw when shot at, block the road.
8. **It's kept** (F11a): records, strikes, the cell and the stars survive a restart and a logout.

## Forks (decided 2026-12-05)

| # | Question | Pick |
|---|---|---|
| F1 | NPC suspects | **a** townspeople offend: calls, arrests and pay with no criminal online |
| F2 | Traffic | **a** the full stop: lights, kerb, window, licence and plate on the terminal, warn / ticket / arrest; fines an Economy setting, off |
| F3 | Force | **a** a ladder (order → taser → gun): lethal on an unarmed 1–2★ or on the surrendered is a strike; a clean arrest pays a bonus |
| F4 | Stopping cars | **a** PIT + spike strip |
| F5 | NPC units | **a** drive the fleet (plan 143's driver) and go into buildings |
| F6 | NPC units armed | **a** taser to 2★; sidearm from cover against an armed suspect at 3★+; a roadblock at 4★; 5★ its own |
| F7 | Down while wanted | **a** an officer near: wake booked in the cell; none near: wake at the clinic, stars kept |
| F8 | The suspect in an arrest | **a** struggle in the cuffing (resisting, +1★), break the grip while led |
| F9 | Booking and the cell | **a** the procedure: search, evidence, charges, photo, the walk, a real gate; time by priors, paused offline; bail an Economy setting, off |
| F10 | Kit | **a** by rank, from the locker and the rack, returned off duty |
| F11 | Kept | **a** by the API: records, strikes and fired, the cell, the stars |

## Guardrails

- **Player is at 64/64 fields**: nothing new on Player — the suspect's state stays in `Player.law`'s bits; an NPC
  suspect's state is one `Npc` field if it has room (counted in phase 0), else folded like `Player.worn`
  (`colyseus-64-fields`). Strings to the client under 255 bytes.
- **The server decides**: seen, cuffed, led, seated, booked, paid — the suspect's client no longer steers its own
  escort or retries its own seat. Every § through `money.change` with an op id and a `why` in `WHYS`.
- **Fines, bail, the clinic's fee: Economy settings, off.** A ticket with fines off is a line on the record.
- **Police × Criminal stays** (plan 144). The Detective stays outside the law.
- **Melee is later**: the tackle is a body check out of a sprint, not a strike; the baton's slot on the belt is left
  empty.
- **No ambient crime with no officer on duty**: NPC offences are laid for officers, not at empty streets.
- **API**: new tables by migration; Pest on in-memory sqlite only (`api-tests-dev-db`).
- **Tests are localized**; live probes on an offline world (:2667), never the shared dev world's Ana.

## The phases

0. **What breaks.** The door-wait sets `seenAt` (S:1426); a strike returns (S:465–494: the officer isn't made a
   suspect); booking from a car gone (the suspect is walked in); the taser and every issued thing leave the hands
   off duty; `LEAD_GAP`, `isCrime`, `OFFICER_LOOK` out; hit-and-run and the theft of a player's car are crimes
   (cars.ts' knock path, :516); count `Npc`'s fields.
1. **Kept** (F11a). API `law_records` (charges, officer, when), `law_state` (stars and what for, cell seconds left,
   strikes, fired till); read on join, written on change; the cell's clock counts only online; leaving wanted keeps
   the stars. Pest: kept, paid once.
2. **Sight and the search.** Shared `law.ts` `sees(officer, suspect, hour)`: a 140° cone, 55 m by day, 30 m at
   night, 55 m again in a torch's or spotlight's beam, 12 m all round (heard); a ray as now. Last seen: place,
   heading, on foot or the car's plate and colour, the clothes — the circle is laid from it and drifts along the
   heading; changing car or clothes unseen breaks the description (the units pass you by till seen committing or
   checked close). Stars fall one at a time: each blinks its last 10 s; unseen time a star as now (12 + 4★ s out of
   the circle, 90 + 30★ s in it). Units search: sweep the circle's streets, look into alleys, ask people.
3. **Calls with a life.** `Call`: kind, priority (1–3), place, what's known, state (open → taken → on scene →
   closed: arrest, ticket, warned, gone, false), who took it; closed by what happened, or after its time. E on the
   terminal or the phone takes one (two units at most on a priority 3); en route a GPS line; on scene within 40 m.
   Pay by the end: response (by the minute, to §40), the arrest's own, "gone" nothing. Dispatch lines by kind and
   state (10 templates a kind), codes ("10-4", "code 4") on a radio bed.
4. **NPC offenders** (F1a). `features/law-life.ts`: every 2–4 min an officer on duty, in their part of the town, by
   the hour (more at night, by the bar), one of — **brawl** (two at it; break up, one runs), **shoplifter** (out of a
   till building, goods in hand), **stolen car** (driven off by plan 143's driver, the plate on the board),
   **hold-up** (armed, a victim hands up), **drunk driver** (weaves, slow), **wanted face** (walks the street, on the
   board), **vandal**, **trespass** (a yard at night). A temper a suspect, hashed by the day (comply 45%, run 35%,
   fight 12%, drive off 8%, moved by what they did, your force shown, how many you are). `crime()` takes an `Npc`;
   cuff, lead, seat, search and book work on one (the Npc walks its own escort: the server's). Victims and
   witnesses say what they saw (the description). Paid as a player's by stars; XP too.
5. **The arrest, played** (F8a).
   - **The order**: a key ("Stop! Police!"), heard 25 m; starts the ladder; an NPC's temper is rolled on it.
   - **The tackle**: sprinting into a running suspect's back within 1.2 m — both go down 1.5 s, the suspect stiff
     2.5 s; missed, you stumble.
   - **The taser** as now (10 m, two darts), with its own spasm clip and wire drawn.
   - **Cuffs**: hold E through three ratchets (0.8 s each); between them the suspect's window — a timed key twice
     breaks free (*resisting*, +1★, a 4 s start); the officer's counter is letting go and re-taking the wrist in
     time. Why it failed is said (moved off, got up, broke free).
   - **Search**: an act (3 s, hands down the sides): a gun, hot cash, a load's box, a pick set — each a charge and
     an item for the evidence cage.
   - **The lead**: a grip — the officer sets the pace (walk, jog); the suspect leans against it (slower) and may
     tear loose in a window every 20 s (a timed key against the officer's hold key); loose and cuffed they run at
     80%, no hands.
   - **Into the car**: the server's act — door, hand on the head, in (2.6 s); out again the same.
6. **Force, a ladder** (F3a). Steps: presence → order → taser → gun, a step opened by what the suspect does (runs:
   taser; armed or shooting: gun; in a car: tyres). Off the ladder — lethal on an unarmed 1–2★, a shot at the
   surrendered or cuffed, a taser on the cuffed — is a strike (as now: a rank at one, fired a day at three, kept by
   phase 1). A warning shot in the air is on it (L.A. Noire: a runner's temper re-rolled once). A clean arrest (no
   shot, no strike) +25%.
7. **The traffic stop** (F2a). Reasons the car reads out: the speed of the car ahead (a readout on the dash, over
   the street's limit), a dead lamp or flat (plan 94), a weave, a plate on the board, a red light run. Lights on
   within 25 m behind for 2 s: an NPC driver signals, pulls to the kerb, stops, window down; a player gets a "PULL
   OVER" cue (driving on 10 s: *evading*, 1★). At the window E: "Licence, please" — the card (name, face, plate); on
   the terminal the check (clean, wanted, the car stolen, unlicensed, drunk — said by the sway and the breath's
   line). Then: warn, ticket (an act: the pad, the pen, torn off; `costs.fines`), step out and search, arrest. The
   driver's temper: polite, argues, lies, drives off at the window (a pursuit). Each end closes the call and pays
   (a stop §15–40).
8. **Stopping a car** (F4a). **PIT**: the officer's front quarter on the suspect's rear quarter above 9 m/s — the
   server takes the grip off the hit car's rear tyres 1.5 s (Jolt does the spin); **the spike strip** (rank 2): a
   held thing from the boot, thrown open across 4.5 m, any tyre over it flat (plan 94's), taken up again (E), left
   10 min at most; NPC drivers the same. Tyres shot count on the ladder at 3★+.
9. **NPC units** (F5a, F6a). They come in the fleet's cars with lights and siren (plan 143's driver, the nearest
   road to the last seen place), get out, run, search; go in through doors and up stairs (the insides' ways, plan
   112); cuff and walk the suspect to their car and drive them in. Armed: taser to 2★; at 3★+ against a gun, sidearms
   from cover (a car's door, a corner), an order first; 4★ a roadblock (two cars across the road ahead, a strip);
   5★ every unit, the chief's SUV, shots at tyres. Down, they stay down 30 s as now. 40 lines in place of four.
10. **The station** (F9a). In through the doors, the suspect in the grip. **Booking**: the desk takes the search's
    things into the evidence cage (hot cash counted aloud, a number on the cage's shelf; a stolen load back to its
    owner's board); charges ticked from what was seen and found (only true ones stick: a false one is a strike);
    the photo at the height chart (the flash; the picture goes live on the wanted board and the record); the walk to
    the cell; the gate swung and locked (solid). **Time**: 30 s a star + 15 s a prior this week, to 5 min; counted
    online only. **Inside**: the bunk (lie), the bench, press-ups against the wall, a word through the bars; the
    wall phone asks a friend for bail (off). **Out**: the gate, the desk gives back what's yours, the door. NPC
    prisoners sit their time and are walked out. The wanted board shows the live wanted; the console shows the calls.
11. **Kit and ranks** (F10a). The locker and the rack hand it over, by rank, as items in the hands and on the belt:
    - **Cadet**: cuffs, taser + 2 cartridges, torch, radio, ticket pad; the sedan.
    - **Officer**: the sidearm (the rack: a real take and return), the spike strip; calls of priority 3.
    - **Sergeant**: the SUV, the shotgun, the spotlight.
    - **Lieutenant**: the van (six in the back), "send a unit" on a call.
    - **Chief**: orders to the NPC units (hold, block here, stand down).
    All of it goes back off duty. `perks` filled (a test: no `""`).
12. **The patrol car.** The terminal aboard (the calls, the plate of the car ahead read by itself, a name's
    record); the PA (two lines — "Pull over", "Stop the car, now" — recorded, heard 40 m); the spotlight (Sergeant:
    follows the camera, counts as sight at night); the boot (strips, cones, a second taser cartridge); a suspect in
    the back seen through the cage.
13. **Radio and backup.** A key calls backup (a priority 3 for every officer, the nearest NPC unit sent); status by
    key (en route, on scene, code 4); a second officer who cuffed, led or drove shares the arrest's pay (60/40 by
    who booked).
14. **Sound** (CC0, `sources.json`): the ratchet, the cell gate and lock, radio squelch and static bed, a clean
    yelp (siren-b has traffic under it), the taser's crackle, the pad torn, the strip thrown and a tyre over it, the
    camera's flash, boots on the station's floor.
15. **Motion** (clips, hands on the things): the order (arm out), the tackle and its fall, the taser's spasm,
    kneeling hands on the head, prone, cuffing (a pair: officer and suspect), the frisk, the grip and the struggle
    against it, into the car, the lean at the window, writing the ticket, radio to the shoulder, standing at the
    chart, the gate.
16. **What you're told.** HUD: the suspect's direction while seen, "lost visual" and the last-seen mark, each star
    blinking out, the ladder's step, why a cuff failed; the arrest card (charges, time, clean, the shares, the pay);
    off duty says why nothing was paid. The phone's MDT and the desk: calls by state, the wanted with their
    descriptions, records searched by name, priors.
17. **The people.** The sergeant briefs on going on duty (the open calls, the wanted); Nunes reads the calls out at
    the console; Prado answers at the cage and the cell; lines by hour and by what just happened.
18. **Checks.** Shared (the cone by hour; the ladder's steps; the cell's time by priors). Pest (records, state kept;
    the cell's clock offline). World-server (an NPC offence → a call → an arrest → booked and paid with no player
    suspect; a unit at a door keeps you seen; stars fall one by one; a struggle breaks the cuffs and adds a star; the
    grip torn; a stop: pull-over, the check, each end; a PIT, a strip; a unit drives, goes in, draws only when shot
    at; down while wanted both ways; a strike off the ladder and none on it; a false charge). A two-browser spec of
    chase → cuffs → lead → car → booking → cell, localized, on a prod build. Live on the offline world; stills: a
    stop at the window, a strip thrown, the booking, the cell, a roadblock at night.

## Progress

### Phase 0 — what breaks (done 2026-12-06)

- A unit waiting at a building's door keeps the suspect seen (`seenAt`): the stars don't run out with it stood there.
- A strike returns: the officer got the strike *and* was made a suspect (the branch fell through to `pending`).
- No booking from a car at the kerb: out of it, walked in, at the desk (the refusal says so).
- The taser leaves the hands off duty (its cartridges with it) — the uniform's tick.
- Crimes: `hitrun` (2★: someone on foot knocked down by a car — cars.ts' knock) and the theft of another *player's*
  car (unlocked, driven off without its keys; an NPC's was plan 146's).
- Out: `LEAD_GAP`, `isCrime`, `OFFICER_LOOK` (read by nothing).
- `Npc` has 28 fields of 64: an NPC suspect's state gets a field of its own (phase 4).
- Tests: law.test.ts 9 green (no stars on a striking officer, the taser gone off duty).

### Phase 1 — kept (done 2026-12-06)

- API: `law_state` (a row a person: stars, charges, the cell's ms left, who booked them, strikes and their day, fired
  till — no row with nothing on them) and `law_records` (a booking, once by its `op`); `GET/PUT /internal/law/{id}`
  (with `priors`: their bookings this week), `GET/POST /internal/law/records`. Migrated on the dev database
  (additive). Pest `LawTest` (in-memory sqlite): kept, a booking once, the priors' week, checked.
- World: a record is read once when they come (`restore`: nothing in memory wins over what was kept), written when
  what's kept changes (`keep`, the cell's time to 5 s); the last 60 bookings read when the room wakes; a booking
  posted as it's made (`book:<uid>:<at>`). Offline (the tests) the same road through `law.kept` / `law.keptOf`.
- The cell's clock counts only in the world: away, its end slides with the time gone; the stars wait the same way
  and the search starts fresh where they come back in.
- `Rec.priors` is there for the cell's time (phase 10).
- Test: law.test.ts "(169 phase 1, F11a) kept" — 10 green.

### Phase 2 — sight and the search (done 2026-12-06)

- Shared `inSight(o, s, night, beam)` + `SIGHT`: a 140° cone, 55 m by day easing to 30 m at night, 55 m again down a
  50° beam (a player's torch on; a unit's always), 12 m all round. The server's ray after it, as before.
- The description (`Rec.desc`): the car they drove ("" on foot) and what they wore when last seen or reported.
  Changed unseen, an officer or a unit further than `DESC_CLOSE` (8 m) doesn't know them; close, they're known and
  described anew.
- Last seen: place, heading, pace — the circle drifts on along the heading 20 s (2.2 m/s on foot, 9 in a car).
- Stars fall one at a time: each its own wait (out of the circle 12 + 4★ s, in it 90 + 30★ s), the last clears.
- Units no longer know where the suspect is: with nobody seeing them they search (`search`) — the last-seen place,
  30 m on along the heading, then spot after spot of the circle, turning about at each (the cone sweeps), a word
  asked of someone near; their drop-off is by the circle, not by the suspect. A unit told over the radio (any
  officer has them in sight) closes in as before.
- `LawSelf`: `seen`, `starIn` (ms till the next star), `last`, `known`. HUD: the falling star blinks its last 10 s;
  under the stars IN SIGHT / LOST VISUAL / THEY DON'T KNOW YOU; a cross on the radar where I was last seen.
- Tests: shared `law.test.ts` (the cone), law.test.ts "(169 phase 2)" — 11 green.
- Left: the plates' sight is still the 55 m circle; the spotlight is phase 12's; units don't yet look into
  buildings (phase 9).

### Phase 3 — calls with a life (done)

- `LawCall` grew its life: `priority` (1–3: an officer hurt, an armed job or 3★+ the most; 2★ next), `state`
  (open → taken → scene → closed), `end` (arrest, ticket, warned, gone, false), `takers`, `takenAt`, `sceneAt`,
  `closedAt`, `pay`. Shared: `CALL`, `callPriority`, `callUnits` (two on a priority 3, one else), `responsePay`
  (§40 on scene within a minute, §8 less a minute, never under §8; "gone" nothing), `callLine` (the radio's lines
  by priority and state, codes and all, EN/PT).
- Server: `law:take {id}` on duty — one call an officer (the one they had let go of), taken again drops it (nobody's:
  open again); `callsTick` marks on scene within 40 m of its place, drops a taker gone or off duty, closes "gone"
  when the suspect's stars are out or nobody was on scene in 6 min; the booking closes the suspect's calls "arrest".
  At the close each taker who was on scene is paid the response (`call:<id>`), beside the arrest's own.
  Every change goes to officers as `law:call`, to the board, and over the police cars' radios.
- Client: the MDT's rows show P1–3 and the state, who has it, Take/Drop on duty; the call I took is a card top
  middle (what, where, en route / on scene) and my waypoint till it closes; the dispatcher's line by state, the pay
  on the closing one.
- Tests: shared "(169 phase 3)" (priority, units, pay, lines); law.test.ts "(169 phase 3)" — 12 green.
- Left: ticket, warned and false as ends wait for the stop (phase 7) and NPC offenders (phase 4); the terminal's E
  (phase 10); the GPS line is the waypoint's own.

### Phase 4 — NPC offenders (done; the two at the wheel left)

- Shared: `CRIMES` + brawl, shoplift, vandal, trespass (1★), face (2★); `OFFENCES` (the crime it's called in as,
  armed, day and night weights, the body's act), `offenceBy(roll, night)`, `LIFE` (every 2–4 min, two alive at
  most, 70–150 m off, answered within 12 m, a run at 4.2 m/s winded after 22 s, lost 85 m behind, gone unanswered
  in 5 min), `temperBy(roll, kind, shown, officers)` → comply / run / fight (45 / 43 / 12, moved by an armed job, a
  brawl, a taser or gun shown, a second officer). `LawCall.npc`, `.known` (what's known: the top's colour, on foot,
  armed).
- `features/law-life.ts` (made by law.ts, handed its calls, bookings, acts): a suspect is an Npc `sus:<n>` — its
  `act` says how it stands (the offence's own, `hands`, `down`, `cuffed` with `actWith` whoever leads). A brawl has
  its second, a hold-up its victim with their hands up (both off once an officer's there). Comply: hands up. Run:
  the navmesh's way off from the officer, winded to a walk, giving up with the officer on them. Fight: a shove that
  puts the officer down, twice, then off; armed: the gun on the officer 6 s, then off. Tased or shot: down, then
  hands up. Nothing's laid with nobody on duty (`YUTOPIA_LAW_LIFE=0`: none by the timer).
- The law's own messages work on one (`law:cuff`, `law:lead`, `law:uncuff` — let go: closed "warned" — `law:seat`,
  `law:book`): cuffed in the cuffs' time; led at the officer's back, through doors with them; told to a car's door
  they get in the back as it pulls off (`npcCars.seat`, cars.ts counts `sus:` as an NPC's seat) and step out when
  it's parked; booked at the desk — on the record (`uid` 0), paid by the stars (+ XP), the call closed "arrest", sat
  in the cell 30 s a star, gone. Tasing or hurting one is the job, not a strike.
- Client: the NPC's acts drawn (`cuffed`/led by the law's own pose, `brawl`, `spray`); E on one by how they stand
  (cuff, lead / let go / uncuff, put in the back, book); the MDT's row says what's known.
- Tests: shared "(169 phase 4)"; law.test.ts "(169 phase 4, F1a)" — 13 green.
- Left: the stolen car and the drunk driver (the stop's and the pursuit's: phases 7–8); the shoplifter isn't laid at
  a till's door nor the trespasser in a yard (any open street spot near the officer); an armed suspect doesn't
  fire; the temper isn't hashed by the day; the description isn't broken by a change (NPCs don't change).

### Phase 5 — the arrest, played (done; the car's act and the taser's clip left)

- Shared `ARREST` (the numbers), `tackles()`, `FOUND`; `CRIMES` + resist (1★), armed (a charge); `CUFF_MS` 2400
  (three ratchets of 0.8 s); `LIFE.near` 6 m (from further they answer the order). The arrest's clocks never run
  under half their length (`TA`: a window is for hands on keys, tests included).
- **The order**: H on duty (not wanted oneself) — `law:order`, heard 25 m (`law:shout`: a wanted player gets the big
  "STOP! POLICE!", the rest a line); NPC suspects at something answer by their temper; once in 2 s.
- **The tackle** (the server's own, no key): an officer above 3.4 m/s into the back of a suspect running, within
  1.3 m — both down, the officer 1.5 s, the suspect stiff 2.5 s (cuffable); NPC runners the same; once in 3 s.
- **Cuffs**: after the first ratchet and the second a 0.55 s window (`law:window` to both): the suspect's Space
  twice (`law:struggle`) breaks free — *resisting*, +1★, hands down, not to be cuffed for 4 s — unless the officer's
  Space (`law:grip`) holds through it. Down or tased: no window. Why a cuffing failed is said (moved off, got up,
  broke free, just broken free).
- **Search**: E on the cuffed, first (`law:search`, 3 s): a gun that was in their hand when they gave up or were
  taken (*carrying a weapon* on the charges), hot cash (crime.ts `hotOf`); an NPC's by what they did (the hold-up's
  gun, the shoplifter's goods, the vandal's can). `law:found` to the officer; kept on the record for the cage
  (phase 10).
- **The lead**: every 20 s a 1.5 s window — Space twice tears loose (cuffed still, `LawSelf.loose`: they may run),
  unless the officer holds through it.
- Tests: shared "(169 phase 5)" (the tackle's geometry); law.test.ts two "(169 phase 5…)" — the suite 15 green.
- Left: into the car is still the suspect's own client walking and getting in (the server's act with it: with
  phase 9's units, who need it too); the officer sets no pace on the lead and the loose run isn't capped at 80%;
  a missed tackle doesn't stumble (no key to miss with); the order's, the search's and the tackle's bodies are
  phase 15's; NPC suspects don't struggle or tear loose.

### Phase 6 — force, a ladder (done)

- Shared `offLadder(use, suspect)` (the suspect as force meets them: stars, armed, hands up, cuffed) → what the
  badge's rules call it, or null: any force on the cuffed; a shot at the surrendered; lethal force on an unarmed
  suspect of 1–2★. Armed: a gun in hand, one found, or a charge that used one (`ARMED_CHARGES`). `CLEAN_BONUS`
  0.25, `WARNING_REACH` 30 m.
- law.ts `crime()`: an officer's bullet in a wanted player is the job — unless it's off the ladder: a strike (a
  rank; three in a day fired, kept by phase 1), once a burst; the same for an NPC suspect (`life.force`). The taser
  on the cuffed is a strike (player or NPC); on a wanted suspect otherwise it's on the ladder.
- The warning shot: an officer's shot that hits nobody — NPC runners within 30 m think again, once (their temper
  re-rolled as with a gun shown and two officers).
- A clean arrest (no officer's bullet in them since they were wanted, no strike of the booking officer's since):
  +25% on the arrest's pay, said on the booking ("A clean arrest: +25%"); NPC suspects the same.
- Tests: shared "(169 phase 6)"; law.test.ts "(169 phase 6, F3a)" — the suite 16.
- Left: tyres as a step (phase 8); the taser before any order isn't held against the officer; the ladder's step
  on the HUD is phase 16's.

### Phase 7 — the traffic stop (done; the dash's readouts left)

- Shared: `CRIMES` + stop (a call's kind), evade (1★), dui (2★), nolicence, lamp; `OFFENCES` + stolencar, drunk
  (phase 4's two at the wheel); `STOP` (25 m behind for 2 s; a player driving on 10 s: evading; the window within
  4 m), `STOP_FACTS` (clean, nolicence, lamp, wanted, stolen, drunk: the terminal's line, arrestable or not, the
  charge), `stopEnds(fact)` (what a tap and a hold of E do), `stopPay` (a clean driver warned §15, a true fault
  cited §25, an arrestable one let off with a ticket §10, with a word nothing, a clean one cited nothing),
  `factBy` (a townsperson's by a hash of who and the day: 78% clean), `STOP_MANNERS`, `LawStop`.
- `features/law-stop.ts`: an officer driving a police car with its lights on, the nearest car ahead going their
  way within 25 m for 2 s → a stop — a call of the officer's own (on scene from the start), `law:stopped` to them
  as it changes. A townsperson is held (`NpcDrivers.hold`: eased to a stop, the hazards on); a player gets
  `law:pull` ("PULL OVER") and a star for driving on. On foot at the window: `law:stop {do: licence}` — the
  driver's word, the terminal's line; then `warn` / `ticket` (a citation on the record; fines off) / `out`
  (arrestable only). One of law-life's own may drive off at the window once (a quarter of them: 12 s of it, then the
  lights hold them again). The stop's dropped with the officer 70 m off for 25 s, the car parked, the driver out.
- law-life: a stolen car and a drunk driver are a townsperson put at the wheel of a town car with nobody's name on
  it (cars.ts `orderable`, plan 143's driver by `room.npcDrivers`, cruising), the plate in the call's `known`;
  `afoot` — told out: the car left, they at its door, answering by their temper (the stop's call theirs, the
  first one closed); `letGo` — sent on: gone.
- Client: the stop's card (plate, who, pulling over / stopped / the terminal's line), "…has pulled over: walk up
  to the window", E at the window ("Licence, please"; then the fitting end, held: the other), the driver's big
  "PULL OVER".
- Tests: shared "(169 phase 7)"; law.test.ts "(169 phase 7, F2a)" (a real driver held, checked stolen, out on foot)
  — the suite 17 green. `drivers.test.ts` is red at "a stop" (a bus's) with and without this phase's driver hook.
- Left: the reasons the car reads out by itself (the speed of the car ahead on the dash, a weave, a red light
  run), a drunk's weave, the licence as a card with a face, the ticket's act (phase 15), `costs.fines`; a player
  stopped is only told to pull over and checked (wanted: the drag at the door).

### Phase 8 — stopping a car (done)

- Shared: `PIT` (9 m/s, 1.5 s, once in 4 s), `pits(officer, car)` — the officer's nose (2.2 m ahead of their
  middle) on the other's rear quarter (behind its middle, off its centre line), going much its way: which side;
  `STRIP` (4.5 m, from 0.8 m ahead, a boot within 7 m, taken up within 3 m, 10 min), `overStrip(strip, car)` → the
  wheels on it (FL FR RL RR); `LawBoard.strips`.
- `features/law-road.ts`. **PIT**: an officer's police car on a fleeing car — a wanted player's, or one of
  law-life's at a wheel: the player's client gets `law:pit` (the rear let go 1.5 s: the handbrake's lock, no drive,
  shoved round the struck side — car/cars.ts by `lawKeys.pitUntil`); the townsperson pulls up (`halt`) and bails on
  foot. **The strip**: Z on duty, on foot (`law:strip`) by a police car (live or parked) — thrown open along the
  way the officer faces; the same key by it takes it up; one an officer; any car's wheels over it flat (the
  Vehicle's own `dmg`, plan 94's flats — a police car's too), one of law-life's then pulls up and bails; gone in
  10 min or with its officer.
- Client: `tp/law3d.ts` (its own chunk) draws the strips off the board — a dark band with its teeth up.
- Tests: shared "(169 phase 8)" (the PIT's geometry, the wheels over a strip); law.test.ts "(169 phase 8, F4a)" (a
  town car driven over one: flat, pulled up, the driver out).
- Left: the strip isn't a held thing nor by rank (phase 11's kit); the PIT is the handbrake's spin on the hit
  client, not grip taken off in Jolt; tyres shot as a step of the ladder; NPC units' own strips (phase 9); not
  seen live.

### Phase 9 — NPC units (F5a, F6a)

- Shared `UNITS` (drive past 90 m, out of the car 28 m off, sidearm from 3★ against a gun in hand, roadblock from
  4★ at 8 m/s and up, 150 m ahead, one every 75 s, 180 s standing) and `UNIT_LINES`: 43 lines in 13 moments, both
  tongues, `unitLine(k, roll)`.
- A unit whose suspect is past 90 m takes a parked police car of the fleet (`npcDrivers.start`, seated `cop:<n>`,
  `npcDrivers.siren` — lights and tone on the Vehicle's flags), follows them while they move, gets out 28 m off and
  goes on on foot; the car goes home when the unit is back at its post or dropped. A unit in a car isn't hittable.
- Sidearm: from 3★, against a suspect with a gun in hand, in 28 m — `arms:shot` for everyone, 0.34 a shot, 12 a hit
  through `survival.hurt`. Under that, the taser as before.
- Roadblock: two of the fleet's free cars set across the lane 150 m ahead of a 4★ driver (`carSeat.place`), a spike
  strip 14 m before them owned by no one (`road.lay(null, …)`), all home after 180 s. `law.roadblock(uid)` for
  the tests.
- Lines said at: hands, found, lost, gun, shots, block, arrived, cuffs, led, booked, taser, run, car.
- Tests: world-server law 20 green (a unit at the wheel with its lights on, then on foot near; the roadblock's
  three refusals and its two cars and strip), shared 8.
- Left: units inside buildings and upstairs, the suspect walked to the unit's own car and driven in (still led on
  foot), cover behind the car doors, 5★'s own answer, a unit's car hit or blocked on the way (it drives as the
  town does).

### Phase 10 — the station (F9a; the cell's own acts and the boards on the wall left)

- **The sheet.** E at the desk asks for it (`law:sheet` → `LawSheet`: stars, priors this week, what's true of them,
  what the search found, the hot cash once searched, the time it comes to); `BookingSheet.tsx` (panel `law-sheet`,
  the job offer's card): the true charges ticked, the rest of the book under them, 1–9 tick, Enter books, Esc not
  yet. `law:book { charges }`: shared `sheetCharges` — the true ones ticked stick (none: all of them), a false one
  is a strike against the officer (and the arrest isn't clean). No `charges` (an NPC unit, a test): all true.
  Townspeople the same (`life.sheet`, `booked(…, wrong, found)`).
- **Evidence.** The hot cash counted aloud onto a shelf of the cage (1–24, round), and what a search found on a
  townsperson (goods, a can, a gun); `LawBoard.evidence` (the last 8, officers alone) on the MDT under the records.
- **The walk.** After the photo the suspect is in the officer's grip again (`walking`): put in at the gate (1.8 m),
  or after 10 s anyway; the gate and the clang as before.
- **Time.** `jailMs(stars, priors)`: 30 s a star + 15 s a prior this week, to 5 min; online only (phase 1).
- Tests: world-server law 21 green, shared 9.
- Left: a stolen load back to its owner's board; the photo live on the wanted board and the console's calls on the
  wall (the furniture is there, undrawn); lying on the bunk, press-ups, the wall phone and bail (off); the desk
  handing things back (nothing is kept from a player but hot cash); NPC prisoners walked out (they sit their time
  and are gone); the sheet has not been seen live yet (phase 18).

### Phase 11 — kit and ranks (F10a; the torch, radio and pad as things in the hand left)

- Shared `KIT` (the least rank for each: sidearm, strip and priority 3 from Officer; shotgun, SUV and spotlight from
  Sergeant; the van and "send a unit" from Lieutenant; orders from Chief), `carRank(model)`, `rackIssue(rank)`,
  `KIT_LINES`; `JOBS.police.perks` filled (a test: none empty); `STATION.rack`; `inventory.takeWeapon`.
- **The rack** (`law:rack`, E before it): signs out the revolver + 12 rounds (Officer), the shotgun + 8 shells
  (Sergeant) into the case — one of a kind they already own isn't issued, nor taken back; E again returns them; off
  duty they go back by themselves (`unissue` in the uniform's tick; the gun out of the hand).
- **Gates**: the strip (`law:strip`) and priority 3 calls (`law:take`) from Officer; the fleet's wheel by rank
  (`law.carRank` asked by cars.ts → `car:no` "rank").
- **Lieutenant**: `law:send { id }` — the nearest free unit (one made if none stands) walks or drives to the call's
  place, two minutes there. **Chief**: `law:units` "block" (two cars and a strip across the lane where they stand),
  "down" (blocks home, units let go of whom they're after for a minute). Buttons on the MDT by rank.
- Tests: world-server law 22 green (one flake seen once at a person's joining, green alone and again), shared 10.
- Left: cuffs, torch, radio and ticket pad as things worn and held (the belt is phase 15's); the spotlight (phase
  12); a rack gun kept if the room dies while it's out (the record of what was issued is in memory); "hold" as an
  order.

### Phase 12 — the patrol car (the plate, the PA, the spotlight's sight; its beam drawn and the cage left)

- Shared `PATROL` (the car ahead read at 30 m, the PA heard 40 m, a line every 2.5 s, its two lines), `LawPlate`.
- **The terminal aboard**: at a patrol car's wheel the car ahead going my way is read by itself, once a car —
  `law:plate` (plate, model, on the board as stolen) → a line on the lamp (law-stop.ts `ahead`, the stop's own
  reckoning shared).
- **The PA** (X at the wheel; again within 4 s the second line): `law:pa` to everyone, printed for those within
  40 m; the car ahead in that reach is being stopped from the word — no 2 s of lights.
- **The spotlight** (N; Sergeant): `law:spot` — the officer's sight is a beam from the wheel (55 m at night down its
  50°), as the torch's on foot.
- Test: world-server "(169 phase 12)".
- Left: the beam drawn (a light on the car — `three-shadow-light-no-map` says to do it with care); it follows the
  car's heading, not the camera; the PA's two lines recorded (phase 14); the boot's cones and cartridges (the taser
  reloads anywhere as before); the suspect seen through the cage; a name's record at the terminal (phase 16).

### Phase 13 — radio and backup

- Shared `BACKUP` (one call every 45 s, standing 3 min), `STATUS` (en route, on scene, code 4), `arrestShares`
  (60% whoever booked, 40% between those who cuffed, led or seated the suspect), `CRIMES.backup` (a call's kind, not
  a crime: priority 3).
- `law:backup` (O on duty, or the MDT): a priority 3 call at the officer on every officer's board, the nearest free
  unit sent (`sendUnit`); closed by the caller's code 4, their going off duty, or its time. `law:status`: the code
  said on every officer's radio (`law:radio`, kind "status").
- An arrest's pay: `Rec.helped` (who cuffed, led, seated) — at the booking the others on duty get their share
  (`assist:<name>`, half the XP each) and a line.
- Tests: world-server "(169 phase 13)", shared 11.
- Left: status by its own keys (the MDT's buttons and O for backup only); whoever drove the car in isn't counted
  unless they seated the suspect; townspeople's arrests aren't shared (one officer's from cuff to desk).

### Phase 14 — sound (CC0; picked by title, not yet by ear)

- `tools/sfx-police-search.mjs` → `tools/sfx-police.json` → `tools/sfx-weather.mjs`
  (`LIST=tools/sfx-police.json DIR=police`) → `public/sfx/police` (27 takes, CREDITS.md): the cuffs' ratchet (4),
  a taser, a cell's gate and a vault lock's turn, a camera's flash, a radio's squelch, a clean yelp, a chain
  dropped (the strip), a tyre's puncture (6), paper torn (6).
- world/law.ts `rec`: the recording if it's there, what was synthesized before under it — the ratchet (each cuff),
  the gate and then the lock, the flash, the radio's squelch, the taser's crackle (Vortex's *kkzzt* under it), the
  pad torn when a checked stop ends, the strip thrown (heard by how near, as the board gains one).
- Left: the yelp isn't the siren's yet (the car's sound set is plan 92's own: `siren-b` stays) and the tyre's
  pop isn't played (a flat is the car's own sound); boots on the station's floor and the radio's static bed found
  nothing fitting; none of it heard by ear in the game yet.

### Phase 15 — motion (four more poses on the hands; no new clips)

- tp/person3d.ts `lawFrame` (the hands' targets, as plan 152's acts): **the frisk** (`law-search`: both hands patting
  down the sides, one then the other), **the order** (`law-order`: the left arm out, palm to them, the right at the
  holster), **the ticket** (`law-ticket`, 2.6 s as a stop ends in one: the pad before the chest, the pen across it),
  **the radio** (`law-radio` on a call for backup or a status code: the hand to the shoulder's mic).
- Committed as its own hunks: the file carries another session's uncommitted lines, left as they were.
- Left (the clips themselves — bodies, not hands): the tackle and its fall (the ragdoll's own now), the taser's
  spasm, prone, the cuffing as a pair, the struggle against the grip, into the car, the lean at the window, standing
  at the chart, the gate swung by a hand. None of the four seen live yet (phase 18).

### Phase 16 — what you're told

- **The arrest's card** (`law:arrest` → `LawArrest`, the booking officer's): BOOKED, the name, stars and the cell's
  time; the charges that stuck; clean +25%, the pay, "your share: split with n", or booked within the hour: no pay.
- **Sight**: an officer is told as a wanted one is lost to sight ("Lost visual on …: last seen marked", the board's
  circle) and as they're seen again — from the board's `seen`, one line a change.
- **The MDT**: a wanted one's row says on foot or in a car (as described when last seen), what for, their priors
  this week (`Wanted.car/charges/priors`); the records searched by name.
- Test: "(169 phase 13)" carries the card and the board's row.
- Left: the suspect's direction as an arrow while seen; each star blinking out; the ladder's step shown; off duty
  saying why nothing was paid (the desk says on/off duty; a task off duty is silently not the job's).

### Phase 17 — the people

- Shared `STATION_LINES` / `stationLine(k, roll, values)`: the sergeant's briefing (a quiet board, a busy one, the
  night's), the dispatcher's console (a call opened, by its priority; closed), the floor officer at the cage (the
  shelf) and at the cell (in, out) — both tongues from one roll, cut to 110 bytes a side for the wire.
- **Sgt. Duarte** briefs as someone goes on duty (the uniform's tick sees it): the open calls, the wanted, whom to
  find first — said over his head and to the officer. **Nunes** reads each call out at the console as it opens and
  as it closes (one every 3 s). **Prado** names the shelf as evidence goes in, sees a prisoner in and out by name.
- Tests: world-server "(169 phase 17)", shared 12.
- Left: lines by what just happened beyond these (a strike, a clean arrest, a chase lost); Prado answering when
  spoken to at the cage; NPC prisoners walked out by him.

### Phase 18 — checks (PLAN 169 BUILT; the two-browser spec left)

- **Tests**: world-server law.test.ts 25 green (every phase's own: the calls' life, the townspeople's offences, the
  arrest played, the ladder, the stop, the PIT and the strip, driving units and the roadblock, the booking and the
  cell's time, the kit by rank, the patrol car, backup and the shares, the station's people); shared law.test.ts 12;
  crime 9, cars 23, schema, words, whys green (whys had a red of plan 168's own: `load` had no name — named).
  `drivers.test.ts` "timeout a stop" red before and after (a bus stop's).
- **Live** (the prod build on :3114, my offline world on :2667, `e2e/zz-police169.mts`; `law:lay` — an admin's, on
  duty: an offence, a stop, a strip, a roadblock laid to look at): on duty and the sergeant's word; a townsperson
  hands up, cuffed, frisked, the booking sheet (stolen goods found, Shoplifting ticked, the rest of the book under
  it), the photo, in the cell and Prado's line, the shelf on the board; a drunk driver pulled over, "Licence,
  please" at the window, the terminal's word and the prompt for the ticket; a strip across a lane; a roadblock at
  night.
- **Found live and fixed**: a wheel offence took the town's plough (now a townsperson's car only); a roadblock stood
  across one lane (now both, the strip across the road's middle); "Dispatch: : code 4" with no unit to name.
- Left for the user's own pass: two players against each other (chase → cuffs → lead → car → desk → cell: each
  step has its test, the whole run in two browsers has not been driven); the sounds by ear; the four poses seen in
  motion; everything each phase's "Left" lists.
