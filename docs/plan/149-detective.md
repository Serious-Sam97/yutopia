# Plan 149 — Detetive: mysteries and monsters, the HQ as the agency

Asked 2026-12-02 (with plan 144): "Detetive (Unico que irá usar o office, nesse aqui vamos mudar o spawn padrao
para a cidade)".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one.** Needs plan 144 (money, ranks, the city
arrival). **Not** tied to plans 146/147: the user — **"Detective is for mystery and monsters."**
- **F1 — the user: "Comes from office NPCs and Vortex, generated + God mode."** Cases are brought by the NPCs placed
  in the office (the HQ's clients) and by **Vortex**; they're **generated**, and admins can **write them in God
  mode**. Not from players' crimes.
  - **F1.1a** the monsters: **the dark** (the shadowed, their nests, the random daily dark) **+ new creatures** made
    for cases, each with lore to uncover;
  - **F1.2a** a monster case ends **found, then faced** (Alan Wake 2): the investigation finds its weakness, then
    it's fought with light, flares and guns; the solve pays more than the kill;
  - **F1.3c (not a): both boards** — Saga's **Mind Place** (AW2), opened anywhere with a key, **mirrored on the War
    Room's wall** in the HQ;
- **F2 — the user: "Detective is for mystery and monsters."** Players are never a case's culprit; no link to the law
  (plan 146) or crime (plan 147).
- **F3a** interviews L.A. Noire-style (Truth / Doubt / Lie, a lie needs evidence; answers from the NPC's timeline);
- **F4a** the full kit: magnifier, fingerprint kit, UV on the torch, the phone camera;
- **F5a** the HQ the agency: the Lobby open to all; the War Room, Tracking Room and private offices detectives' on
  duty; the Yondra rituals keep working for whoever's inside;
- **F6a** desks become detectives' (assigned on hiring; "My desk" only for them);
- **F7a** the taken are **never dead**: missing, or found down and shaken; solving brings them back; no gore;
- **F8a** straight through, the user tests at the end.

## Where we are, from the code

- **The office is the HQ**: "The Studio Building" (`maps/studio.ts`), on the campus (`grounds.ts:756`): Tracking
  Room, War Room, three Booths, Lobby, Lounge, Live Room, Server room. Everyone arrives in its Lobby today
  (`homeSpot()`; plan 144 F7 moves it to the town); everyone has a desk (`Desk.php`), private offices (`ownerId`
  areas), and the Yondra rituals (standup ring, planning poker on the War Room table, whiteboards, board walls).
- **NPCs can be placed in the studio** (plan 121: "insides + studio") — the office's NPCs, the agency's clients.
- **Vortex** (Fita 6, plan 88): the whirlpool-with-two-eyes mascot; wanders, glitches when poked, sleeps in the
  server room; his terminal talks to his Yondra chat; the cross-app mystery **Y01 → Y02 → Y03** (fragments in
  Yondra's album, his lore); plan 88's fight (shoot him, he fights back). Already a mystery-giver.
- **The dark** (plans 31, 127; `features/dark.ts`, `shared/dark/`): the **shadowed** sleep in **nests** by day
  (`dayNests(day)`, a new layout each day, up to 80 nests / 140 shadowed, round the old campus, God mode's too),
  come out at night; burned by the torch's **beam**, **flares**, lamp pools; orbs; blackouts. The animation's AW2
  "dark" side (plan 58). Nobody asks *why* yet: no lore, no cases.
- **Nothing like cases**: no quests or clues outside Strike Park's dailies. The phone has a camera and gallery;
  photo mode and the journal were plan 140's "141+", not built.
- **NPC talk**: `npc:talk` a random line; `NPC_ACTS`; relationships in the API (plan 123). No branching dialogue.
  NPC lives (home, work, needs, drives) are recorded — a timeline is knowable.

## What we take from the games

- **Alan Wake 2 (Saga Anderson)**: the **Mind Place** — a room in her head, opened any time: the **case board**
  (clues pinned, linked to answer questions), the **profiling** of people (read their mind from what's known), the
  **write-up** of each case; a case's *Nursery Rhymes* and rituals reveal a Taken's weakness; light burns the
  darkness off a Taken before bullets hurt it; the town's people are the witnesses.
- **L.A. Noire**: the scene walked, a chime near a clue, pick up and turn it; the notebook; interviews with
  Truth / Doubt / Lie.
- **The X-Files / Twin Peaks / Control**: the monster-of-the-week, the office as the base, the strange told plainly.
- **Sherlock Holmes: Crimes & Punishments**: linking clues into deductions, a wrong one possible.

## The idea

1. **The agency.** The HQ becomes the detectives' (F5a): hired at the Lobby's desk (plan 144 F5a); on duty, the
   HQ's arrival is theirs; desks theirs (F6a). The **office's NPCs** (placed in the studio) are the **clients**:
   they walk up to a detective with a case. **Vortex** brings the strange ones — glitched lines, fragments, a door
   that shouldn't be there.
2. **Cases** (F1), generated and written:
   - **Generated** from the town's lives and the dark: an NPC who didn't come home (taken by the dark), lights out
     on a street every night, prints in the snow that end in the woods, a nest where none should be, an animal herd
     gone silent, something in Silver Lake;
   - **God mode** (admins): a case written by hand — the client, the scene, the clues, the people, the creature, the
     truth, the ending.
3. **The monster** (F1.1a): the dark's shadowed and their nests, and **new creatures** — one a case kind, each with
   its lore and **a weakness** found by investigating (a light, a sound, an object, a rhyme, a place). Built in
   Blender, on the shadowed's FSM (`shared/dark/fsm.ts`).
4. **The scene**: tape round it; clues as things in the world (prints in snow — plan 65's layer — a torn coat,
   scratches, a dropped item, a dead lamp, a glitch); a chime near one; pick up, turn, **photograph** it (evidence).
5. **Tools** (F4a): magnifier (fine clues), fingerprint kit (whose hand), **UV** on the left hand's torch (plan 87:
   marks only the dark leaves), the camera.
6. **Interviews** (F3a): witnesses and the client — questions from the notebook; Truth / Doubt / Lie; answers from
   the NPC's real day.
7. **The Mind Place** (F1.3c): a key opens it anywhere (the world dims, as AW2's): the **case board** (clues pinned,
   linked into answers), **profiles** of the people, the **write-up**. **The War Room's wall in the HQ mirrors it**
   — other detectives (and visitors in there) see the board and work on it together.
8. **The ending** (F1.2a): the answers lead to **where** the creature is and **what hurts it**; facing it there
   (light first, then guns, flares) — AW2's fight; the taken come back (F7a). Paid by the solve (most), the clean
   finish and the taken saved.

## Guardrails

- **The HQ's Yondra link stays working** (standup, poker, board walls, Vortex's terminal, `Desk.php`): F5/F6 move
  who goes where, never break a feature; the embed (`/embed/yutopia`) still lands somewhere sensible.
- **A generated case is consistent and solvable**: every clue points to something true; the creature's weakness is
  findable from the clues; a test checks each generated case has a path to the answer.
- **NPCs never die**; cast NPCs are never deleted; the taken come back when solved or after a day if not.
- **The dark's balance**: a case's creature and its nest live within the dark's caps (140 shadowed); the case's
  creature isn't seen by others till the case reaches it (or is seen, but as a shadow only), so the map's nights
  aren't a monster zoo.
- **Clues** are server objects with a case id; gone when the case closes. Case state server-side, sent privately.
- **Vortex** keeps his persona rules (lowercase, short, `*kkzzt*`, polite-safe in public) when he brings a case.
- **Light in the Mind Place**: the world dims with the existing look (no new full-screen pass that costs frames).
- **Tests**: generator tests (solvable, consistent); a localized e2e of one God-mode case end to end.

## The phases

0. **The agency.** The HQ's rooms marked detectives' (F5a), the hiring desk in the Lobby, detectives' desks (F6a),
   the HQ arrival for detectives on duty.
1. **Cases in shared.** `shared/cases.ts`: a case = client, scene, clues, people, creature, weakness, truth,
   timeline, ending; the notebook; scoring.
2. **Clients.** The office's NPCs walk up with a case; Vortex's strange cases (his lines, his fragments).
3. **The scene and clues.** Tape, clue things, the chime, pick up and turn, the photograph; the notebook screen.
4. **The Mind Place + the War Room wall** (F1.3c): the board (pin, link, answer), profiles, the write-up; the wall
   mirrored, shared by detectives in the room.
5. **God-mode cases.** An admin writes a case: client, scene, clues, people, creature, weakness, ending.
6. **Interviews** (F3a): questions, timeline answers, Truth / Doubt / Lie.
7. **Tools** (F4a): magnifier, fingerprints, UV on the torch.
8. **New creatures** (F1.1a): the first three (Blender + the dark's FSM), each with lore and a weakness; the case's
   nest.
9. **The ending** (F1.2a): facing it — light, flares, guns; the taken back (F7a); pay.
10. **Generated cases** (F1): from NPC lives and the dark (a missing NPC, lights out, prints to the woods, a nest
    where none should be, a silent herd, the lake).
11. **Checks.** Generator tests; a localized e2e: a God-mode case from client to ending; a generated case; the War
    Room wall seen by a second detective.

## Progress

Built 2026-12-02 straight through (F8a); the user tests at the end.

- **Shared** `packages/shared/src/cases.ts` (`@yutopia/shared/cases`): four creatures with lore and a weakness
  (shadowed → the beam, nest; hollow → a rhyme, woods; moth → a flare, street; drowned → UV, water); the kit
  (eye, magnifier, fingerprint kit, UV) and each clue's tool; a case = client, taken, witness, five clues, four
  statements, four questions (who / what / weak / where) with options; `judge` (Truth/Doubt/Lie, a lie needs its
  proof clue), `answer` (enough linked, a wrong one counted), `payOf` (solve .6, facing .25, the taken saved .15);
  `generateCase` over six kinds from the world (missing, lights, prints, nest, herd, lake) and `writtenCase` from
  God mode's `WrittenCase`; `checkCase` (consistent, solvable); `viewOf` (what isn't known stays hidden);
  `creatureStep`/`creatureShot` (lurk → stalk → strike; its weakness burns the shroud; bullets hurt only bare);
  `agencyLets` (tracking + War Room for detectives on duty, offices their owner's, admins anywhere).
  Tests `cases.test.ts`: every kind × 40 seeds solvable and pure, the board's rules, a written case, the creature,
  the agency.
- **Server** `features/detective.ts`: offers every few minutes to a detective on duty with none (an office NPC
  walks up on the HQ floor; else the phone); accepting takes the taken (`npcMind.take`, never dead, F7a) and
  starts the run; the kit at the Lobby reception; tools held; UV on the torch; looking with the right tool in
  reach; photos; interviews in person (3.2 m); the board (pins, links ≤ 12 a question, answers); once answered
  the creature spawns at its lair (`@view() creatures`, members or within 45 m); the rhyme; shots through
  `arms.ts` (`room.cases.shoot` before the animals); the win pays through `room.jobs.done` (helpers a quarter) and
  gives the taken back at the lair, shaken. Cases lapse after a day (the taken come back). God-mode cases saved
  in the world's `detective` setting (`PUT /world/detective`). The agency: `mayEnter` refuses the detectives'
  rooms on the home floor; "desk" teleport only for detectives and admins; detectives on duty arrive at the HQ;
  desks assigned on hiring. The fixed spots (lamps, woods, edges, shores) worked out once at boot (~300 ms).
  Tests `detective.test.ts`: the agency; a God-mode case end to end (offer, taken, kit, clues, witness and the lie,
  board, a wrong answer, the creature faced with the rhyme and shot, the taken back, paid).
- **Art** `tools/art/creatures/build_creatures.py`: the Hollow Man and the Drowned on the Blender Studio bodies,
  the Lantern Moth from parts; clips idle/move/strike/recoil/die; `public/life/creatures/*.glb` (~190–250 KB) +
  `manifest.json`. Item pictures `magnifier.webp`, `printkit.webp` (`render_items.py`).
- **Client**: `world/detective.ts` (messages, prompts, the chime), `case-math.ts` (+ tests), `tp/case3d.ts`
  (tape, markers, UV marks), `world/creatures.ts` (lazy), `MindPlace.tsx` (board / notebook + interviews /
  profiles / write-up; key **J**, the War Room wall in wall mode), `LampDetective.tsx` (the offer card),
  `CaseEditor.tsx` (God mode's Cases), phone `screens/detective.tsx`; **U** the torch's UV; magnifier and kit in
  the hand (`tp/tools3d.ts`); the walker's `shutBy` mirrors `agencyLets`; "My desk" only for detectives/admins.

- **Live check** (2026-12-02, as Bia on a prod build, night): hired at the reception (desk given), the kit, the
  magnifier/kit in the hand, a Vortex offer (E at him), the Mind Place (J; Esc closes with no pause menu), the
  scene's tape and markers, clues with each tool, the found card, Maya's interview (bubble + subtitle), Truth /
  Doubt / Lie with the proof picker, pins, links, a wrong answer counted, "Found — face it", the moth out at its
  lair, the War Room wall put up, drop, quit. Fixed on the way: scenes/clues inside buildings (`CaseWorld.open`,
  `fits` refuses footprints), lamp/nest names doubled in sentences, Portuguese "perto de a" (`de()`/`em()`), "A
  keys", the wall button not flipping, the moth's eyes too dim at night, quitting gives the desk back. Not seen
  live: the facing (no flares on Bia; the shadowed downed her twice in town at night), a second detective at the
  wall, UV clues (none in the cases drawn), God mode's editor (admins only).

### Double-check, 2026-12-02
- Fixed: the creature is out only while its detective is in the world (unspawned when they go); teleport checks the
  agency's rooms on the target floor (`mayEnter(p, key, level)`); My desk teleports for hired detectives off duty; a
  desk asked again a minute on (a re-hire gets one); a pending offer's people are busy for other cases; taken NPCs
  (level −900) not drawn on the HQ floor; NPC lines EN+PT; the win timer cleared on dispose; the next offer a while
  after a win; `case:won` says what was paid.
- Left: helpers in the War Room share answers (by design, wrong ones cost the write-up); God mode lairs not checked to
  be on land; no e2e for phase 11.
