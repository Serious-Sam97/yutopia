# Plan 146 — Polícia: the law and the police job

Asked 2026-12-02 (with plan 144): "Policia".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one, all as recommended.** Needs plan 144. Plan 147
(Criminoso) builds on this plan's law.
- **F1a** the serious crimes (hurting/downing, jacking, car theft, break-ins, hold-ups, robberies, shots in town);
- **F2a** witnesses report; no witness, no star;
- **F3a** players on duty, NPC officers fill in under 2;
- **F4a** cuffs, lead/carry, back seat, booking, the cell;
- **F5a** 30 s a star in the cell, guns kept, **no fine for now** (plan 144 F6: nothing costs yet; fines come with
  prices) — and so **tickets** (§8) wait for prices too;
- **F6a** taser + baton — **the baton moves to the melee plan** (plan 147 F7: the user wants hand combat as its own
  plan); the taser is built here;
- **F7a** rank lost, three in a day → fired for a day;
- **F8a** NPCs hittable, never die;
- **F9a** sedan + SUV + van, the station on Main Street;
- **F10a** straight through, the user tests at the end.

This plan owns **the law** — what's a crime, who saw it, the wanted stars, arrest, jail, fines — and **the police
job** on top of it. Plan 147 adds the criminal's jobs that break it.

## Where we are, from the code

- **Health and going down** (`vitals.ts`, `survival.ts:857-1258`): 0–100, down at 0, crawl, revived by a friend in
  3 s or first aid; else wake at the arrival point. No death, no item loss.
- **Guns in the world** (plans 79–88): revolver, shotgun, AK, sniper, Daybreak through `arms.ts`; the server checks
  the gun, ammo, rate, draw, muzzle, rewinds targets, line of sight. **Anyone can shoot anyone** at half damage
  (`PVP = 0.5`, `dark/arms.ts:250`), indoors too; no safe zones. **Town NPCs can't be hit** (no NPC target in
  `arms.ts`). Shot → a hit reaction; the ragdoll is for car knocks.
- **Melee**: none in the world; Strike Park's knife (`strike.ts:1297`, `knifeSwing`) is reusable.
- **Police things that exist**: a police-role sedan by the town hall (`car/homes.ts:44`; black-and-white look,
  `car/look.ts:307`), a siren on G (`car/net.ts:59`, `car/sound.ts:676`); the **police** building kind (plan 110)
  with a cell, desks and lockers inside (plan 112) — but none placed in the town. NPCs at a police station get the
  `guard` job: they walk the floor.
- **Crimes that already happen, unpunished**: shooting people, jacking an NPC driver (plan 143 F3a), taking any
  unlocked car, opening any unlocked boot, car knocks after a fight.
- **NPCs and shots** (`npc-life.ts:2224`): duck, flee or ignore by their cast `shots` setting (default ignore);
  drivers floor it. Nobody calls anyone.
- **Holding a player**: Vortex's tape (`vortex.ts:887`, can't move or shoot till cut free) and a pet's "get him"
  (`pets.ts:960`) — both server-side maps, not schema fields (the 64-field limit).

## What we take from the games

- **GTA V**: wanted stars from crimes **someone saw** (a witness calls it in; no witness, no star); the search
  circle on the map; out of the circle and out of sight → the stars flash and go; more stars → more units, roadblocks,
  a helicopter at 4; "hands up" to give yourself up; busted → the station, a fee, guns kept in V (lost in SA).
- **GTA SA's vigilante**: a police car's job — the radio names a suspect, you chase and take them down; levels.
- **RDR2**: a bounty per county that stays until paid; lawmen ask you to stop first; honour lost for killing
  innocents.
- **GTA RP / FiveM police** (the player-cop reference): cuffs on a downed or surrendered suspect, walk them to the
  car, the back seat, the station's booking, jail time, a ticket for small things, the radio, the MDT (the car's
  computer: records, plates).

## The idea

1. **Crimes** (F1): hurting/downing a player or NPC, jacking, stealing a car, breaking into a building or a car's
   boot, a hold-up, a robbery (plan 147), shots fired in town. Each crime has a weight in stars.
2. **Witnesses** (F2): an NPC or player who sees it (line of sight, distance, lit) **reports it** — NPCs by phone
   after a few seconds (a phone-to-ear act; stop them and no report), players by a "Report" prompt. Reported → stars
   (1–5), seen by everyone in the Jobs app's police board and as a flashing star over the suspect's head to police.
   The search circle sits where they were last seen; out of it and unseen for long enough → stars go.
3. **Police**: hired at the police station (a station placed on Main Street; plan 112 inside). On duty: the uniform
   from the locker, a patrol car from the station's bay (lightbar, siren, a radio), the **MDT** on the phone:
   calls (crimes with their place and stars), records (who has stars/fines), plates.
4. **NPC police** (F3) fill in when too few players are on duty: cast NPCs placed at the station with a new `officer`
   job — they patrol in a car (plan 143's driver), answer calls, chase on foot and in cars, and arrest.
5. **Arrest** (F4): a suspect with stars who's **down** or has **hands up** (a new key, H) can be **cuffed** (a held
   act, 2 s). Cuffed: walk slowly, no guns, no car driving; the officer leads them (hold E) or puts them in the
   back seat. At the station's booking desk: jailed — the cell, a timer by stars (30 s a star, F5), a fine from the
   wallet; released at the station's door. Guns kept (F5).
6. **Non-lethal** (F6): a taser (drops a target for 5 s, two darts) and a baton (melee, the knife's swing).
7. **The badge's rules** (F7): an officer who downs someone without stars, or shoots an NPC, loses rank; three in a
   day → fired for a day.
8. **Tickets**: small things (a car knock, a car left on the road) get a ticket (a fine, no stars) from an officer.

## Forks

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | What's a crime | **a** hurting/downing people, jacking, car theft, break-ins, hold-ups, robberies, shots fired in town · **b** only hurting people and theft · **c** that plus speeding and crashes |
| F2 | Stars from | **a** witnesses: someone must see and report (NPCs phone it in; stop them first); no witness, no star (GTA V) · **b** every crime gives stars, seen or not |
| F3 | Who chases | **a** players on duty, with NPC officers filling in when fewer than 2 are on · **b** players only (stars do nothing with none on duty) · **c** NPC police always, players too |
| F4 | Arrest | **a** cuff a downed or hands-up suspect, lead or carry them, the back seat, booking at the station, the cell · **b** a click near a downed suspect jails them at once |
| F5 | Jail | **a** 30 s a star in the station's cell (seen through the bars, can talk), a fine (§250 a star), guns kept · **b** the same, guns taken · **c** a fine only, no cell |
| F6 | Non-lethal | **a** taser + baton (new, the Strike knife's swing for the baton) · **b** guns only |
| F7 | The badge's rules | **a** rank lost for downing someone without stars or hitting NPCs; 3 in a day → fired for a day · **b** no rules |
| F8 | NPCs can be shot | **a** yes now (the law needs it): NPCs go down, a crime; they wake later at home or the clinic · **b** stay unhittable; crimes against players and property only |
| F9 | Police kit | **a** the patrol sedan (exists) + a police SUV and a van (new looks on offroad/van, lightbars, livery) + the station placed on Main Street · **b** the sedan only |
| F10 | How it's built | **a** straight through, the user tests at the end · **b** a sign-off after the law (phases 0–3) before the police job |

## Guardrails

- **Schema**: stars, cuffed, jailed live server-side (maps) and go out in a private/broadcast message, as the tape
  does; at most one folded field for what everyone must draw (the cuffs, the star).
- **No anticheat** stands; but crimes are what the **server** saw (its own hit, its own jack), never a client's
  claim. A witness's line of sight is the server's (`arms.ts`'s wall checks).
- **Never in Strike Park**: no crimes, stars or arrests inside a match.
- **Admins**: `unhurt` admins can't be arrested; admin powers stay admin-only.
- **NPCs shot** (F8) never die: down, then home/clinic; cast NPCs are never deleted by the law.
- **Tests**: world-server tests for every crime → star path, the witness, the circle, cuff/jail; localized e2e;
  two-browser frames are slow (`e2e-two-browser-frames`).

## The phases

0. **The law in shared.** `shared/law.ts`: crimes and weights, stars, the search circle, decay, fines, jail time.
1. **Crimes seen.** The server's hooks (hurt, jack, car taken, boot opened, shots) → a crime with its place; the
   witnesses (NPCs and players in sight); the NPC phone act (stoppable); stars given; the circle.
2. **NPCs hittable** (F8): an NPC target in `arms.ts`, their down state, waking later.
3. **Stars on screen.** The suspect's stars in their HUD (GTA's row), the circle on the minimap/phone map, the
   decay out of sight.
4. **The station.** Placed on Main Street; the hiring desk, lockers (uniform), the booking desk, the cell; the bay's
   cars.
5. **The kit** (F6, F9): the taser, the baton, cuffs; the SUV/van looks with lightbars, the livery.
6. **The MDT.** Calls, records, plates in the Jobs app; the radio's calls by voice lines.
7. **Arrest and jail** (F4, F5): hands up (H), cuffing, leading, the back seat, booking, the cell's timer, the fine,
   release.
8. **NPC officers** (F3): the `officer` job; patrols, answering calls, chasing (plan 143 driver's `pursue` state), on
   foot, arresting.
9. **Tickets and the badge's rules** (F7).
10. **Checks.** Unit + world-server tests; a localized e2e: a crime seen → stars → an officer cuffs → jail → out;
    unseen crime → no stars; NPC officers answer with no player on duty.

## Progress

Nothing built yet.
