# Plan 146 — Polícia: the law and the police job

Asked 2026-12-02 (with plan 144): "Policia".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one, all as recommended; built 2026-12-02 (Progress).** Needs plan 144. Plan 147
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

**Built 2026-12-02, straight through (F10a); not committed.** What's where:

- **The law in shared** (`packages/shared/src/law.ts`, subpath `@yutopia/shared/law`): CRIMES and their stars (hurt 1,
  down 2, attacking an officer 3, shots 1, jack 2, theft 2, break-in 1, hold-up 3 and robbery 4 for plan 147, a load
  stolen 1), `starsAfter`, witness reach (40 m by day, 22 at night; shots heard 55 m), the call (5–7 s), the circle
  (60 + 30·★ m), `lostAfter`/`searchAfter`, cuffs/lead/seat/book reaches, jail 30 s a star, the TASER, the badge's
  strikes, NPC officers, `Player.law`'s bits (`LAW`, `packLaw`) and the wire views (`LawSelf`, `LawBoard`, `LawCall`,
  `LawSaw`). Protocol: `law:*` both ways. `Player.law` is the 64th (last) schema field.
- **The server** (`apps/world-server/src/features/law.ts`): crimes are only what the server saw — arms.ts's hits
  (players, and NPCs: F8a), shots (by day only: at night shots are the dark's fight), cars.ts's jack, a cast NPC's car
  driven off (theft), someone else's boot opened or a locked one tried (break-in), Transport's stolen loads. Witnesses:
  an officer in sight reports at once; players in sight get `law:saw` and R reports it; up to two NPCs phone it in
  (`act: "phone"`, stopped if they're downed or the suspect gets within 3 m). Stars + circle; an officer (player on
  duty or NPC officer) seeing them moves it; out of it and unseen 12 s + 4 s/★ (in it, 90 s + 30 s/★) — gone. Wasted
  (woken at the clinic) clears them. Hands up (H), cuffs (2 s, the suspect down/tased/hands up, with stars), the lead,
  `into` a car's back (the suspect's client gets in; cuffed: no wheel), booked at the desk (or brought in a car's back
  to the door): the cell, 30 s a star, kept in, out at the door; the officer paid `60 × ★` (jobs.done, by rank). No fine
  (nothing costs yet). The taser: from the locker (`law:kit` → held "taser"), 10 m, two darts, a 2.5 s cartridge, 5 s
  stiff. Badge (F7a): downing or tasing someone with no stars, or hurting/tasing an NPC → a rank lost (jobs.demote);
  three a day → fired for a day (jobs.fire; the room's memory). NPC officers (`cop:0`, `cop:1`, the law's own Npcs)
  while fewer than two players are on duty: at the station's door, they run to the nearest wanted (dropped 35 m off
  when far — the drive skipped), tase, cuff and take them in.
- **NPCs hittable** (F8a, `npc-life.ts`): `room.npcShots` lets features say which NPCs a shot or taser hits; placed cast
  NPCs take hits (100 hp), flee hurt, go `down` 30 s and wake at their own place; tased, down where they stand.
- **The station** (`grounds.ts` STATION; a background agent): on Main Street's north side east of the clinic, one storey
  furnished by hand (`furnish-layouts.ts` STATION_LAYOUT: the front counter's four reception desks split round the door,
  two banks of desks, the watch desk and monitors at the back, two lockers by the locker spot, the cell's bench), its lot with the fleet nosed in — sedan, SUV (4x4-long + bullbar) and van
  (van-panel), role "police", light bars and the POLÍCIA livery; their wheel only on police duty. `JOBS.police.place` is
  the front desk inside (`level: "space:station"`, `jobLevel`).
- Tests: `apps/world-server/src/law.test.ts` (`YUTOPIA_LAW_SCALE=0.1` shortens the clocks; `YUTOPIA_LAW_COPS=0`).
- **The client** (a background agent, then fixes): `world/law.ts` (the law's messages into the HUD, E's prompt at the
  station — the locker's taser, cuffs, lead, seat, book — and H/R), `law-math.ts` (+ test), `law-keys.ts`; the taser in
  the hand (`tp/taser3d.ts`: darts and wires), the cell's bars (`tp/cell3d.ts`), poses (`tp/person3d.ts` lawFrame: hands
  up, cuffed, led, tased); `LampLaw.tsx` (stars, the circle on the radar, the cuff ring, the cell's clock, the badge);
  the MDT on the phone's Jobs screen (`screens/police.tsx`: calls, wanted, stolen plates; "Police · out: N + M NPC");
  NPCs on the phone / down in `grounds-life.ts`. Keys: H hands up (the dark's first aid keeps H while I'm hurt with
  one), R reports what I saw (or a fresh cartridge holding the taser).
- **Fixes from the live check (2026-12-02):** E at the station's locker opened the dark's supply locker — the law's
  prompt now goes first in `dark/index.ts` `use()`, and the station's own lockers (`sp-station-*`) are no supply
  lockers at all (client tag and server `KIT_SPOT`). The inside was laid from the plan-112 fits (kitchen counters and
  dining tables) — now the hand layout above; the dev world was relaid by a publish (Furnished off, then back).
- **Checked live as Bia (prod build :3109):** the hire at the desk; the taser from the locker (held, two darts, its
  hint); hands up (H: `law` 8, the pose) and down; the MDT; the inside; NPC officers Reis and Lima posted at the door.
  Not seen live: a chase, the cuffs/lead/cell with two people, the darts' wires — those are the server tests'.
- **Known limits:** fired-for-a-day is the room's memory (a restart forgives); NPC officers hop rather than drive;
  shots at night aren't a crime (the dark's fight); the cell's bars are drawn, the server keeps prisoners in; where a
  call is (`whereIs`) is English but for "by the police station"; the Player schema is full (64/64) — the next field
  needs a fold.
- **Tests:** `law.test.ts` 6 (no witness/no star, NPC calls, the arrest to the cell, the taser and strikes, fired,
  townsperson down + NPC officers); the last flakes now and then under load (the NPC officers' run is real time).
  Shared layout checks (`furnishings.test.ts`, `spaces.test.ts` — the station's furniture by hand) pass; shared's
  `avatar.test.ts` "City-pop looks" fails on main already (untouched here).

### Double-check, 2026-12-02 (after 149)
- Fixed: a cuffed suspect can't swap to the wheel; cuffs kept over a reconnect; the cuffed get only into the car the
  officer chose (`seatOnly`); bound (hands up, cuffed, tased) can't draw or fire from a seat; NPC officers' darts count
  only on the one chased; a shot then a hit by day upgrades the shots' call (the callers were on the phone — the down
  lost its ★); hitting an NPC officer on duty is a strike; the taser's origin held to hand height; an officer booking
  the same suspect again within the hour isn't paid (two friends' loop).
- Left: NPC officers chase only out on the land; booking from a car loose (30 m each); plates of live cars kept.
