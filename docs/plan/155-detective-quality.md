# Plan 155 — Detective, done well: fair cases, real clues, a fight with tells

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". One of plans 150–155 (one per job). Builds on plan 149.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through.

## Where we are, from the code (audit 2026-12-02)

- **Two blockers.** "Where is it?" needs `where-a` and `where-b` (`cases.ts` answer table); `where-b` only comes from
  judging the lie (s4) right with the trail as proof, and `judge` allows one try — a wrong verdict softlocks the case.
  The moth's weakness is a flare but the reception's kit is the magnifier and the print kit only.
- **Cases give themselves away**: s4's question names the lair, the trail names the lair, the torn page writes the
  weakness in its margin, the title and brief name the taken, each kind always brings the same creature.
- **Every case has the same shape**: 5 clues, 1 witness, s2 truth, s3 doubt, s4 lie proved by the trail.
- **Linking everything to everything works** (`answer` checks needed ⊆ linked); photos never count (`payOf` ignores
  `run.photos`); the write-up tab is never reached (`won()` closes the run at once); pay ignores how it went.
- **The fight**: the creature strikes the moment it's in reach, chases in a line, the same burn for every weakness;
  the rhyme stills for 15 s (trivial); one 0.4 m hit cylinder for all (the moth's 2.7 m wings miss).
- **UV barely used**: only the Shadowed's mark needs it; the Drowned (weak to UV) has no UV clue.
- **Witnesses**: any townsperson, no hint where they are; they keep walking while answering; every lie confessed
  with the same line.
- **Objects**: clues are a glint, an evidence tent and a violet ring (`case3d.ts`); the print kit is boxes; UV is a
  colour swap others don't see; creatures pulled to near-black at night (`creatures.ts` dark ×0.7), smoke a black
  sphere, only the moth has a glow; lairs are a point with a name; the War Room wall opens a React panel, nothing on
  the wall; desks unmarked.
- **Portuguese**: ~30 server toasts English only; "do(a)/No(a)" before building names, "Os Sombreados levou",
  "o lugar dos deer", numbered place names in prose ("a mata do campus (3)"), "junto a" uncontracted, "abalado(s)",
  "dela(e)"; written cases put one text in both languages; the rhyme broadcast in English.
- **Sound**: chime/sting/ring are oscillator tones; no creature sounds at all.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Over-linking on the board | **b** links that don't support the question count as "stretches" on the write-up · a wrong answers cost more · c at most 2 links |
| F2 | A misjudged lie | **a** press it again once with other proof, at a cost (wrong++) · b a second source for every fact · c as is |
| F3 | Clue objects | **b** hybrid: Blender `build_clues.py` GLB props in the life look + procedural decals · a all procedural |
| F4 | Mind Place | **b** a real corkboard (SVG, drag to pin, red strings), desktop only · a card lists with strings drawn |
| F5 | Tension before the creature's found | **b** client-side omens near the scene at night · a none · c a roaming shadow on the server |
| F6 | The taken during the fight | **b** held visibly at the lair; freeing them earns the "saved" share · a they appear after the win |
| F7 | Weakness tools | **a** the tool (flares, UV) handed out once "What hurts it?" is answered · b always in the kit |

## Guardrails

- Colyseus strings ≤ 255 bytes except via `wire()`; Player is at 64/64 fields — nothing new on Player.
- `room.on` drops payload-less messages — always send `{}`.
- Creature GLBs and clue props: lazy, disposed on case end (memcheck); no deep compare of three objects.
- Server toasts EN+PT as `en\x1fpt` (`biOf`), split on the client with `biIn` — only where the client's toast path
  splits; keep strings under the byte limit.
- The generator stays deterministic per seed (cases.test.ts).

## The phases

0. **Blockers + fast fixes.** F2a re-press; F7a tools handed on the answer (flares for the moth, the UV for the
   Drowned/Shadowed); the won run kept as a closed-case view till read (write-up tab reachable); per-creature hit
   radius; Portuguese grammar fixes in cases.ts and the placeholders; server toasts EN+PT.
1. **Deduction.** No giveaways (s4 asks a time/direction; the trail gives a bearing; the page gives the rhyme only;
   the brief names the place); shapes vary (1–2 witnesses, the lie in a random slot with a random proof, a red
   herring); 2–3 title/brief templates per kind; creature not fixed per kind where the lore allows; F1b stretches;
   at least one UV clue per case.
2. **Clues as objects** (F3b): `tools/art/clues/build_clues.py` → `public/life/clues/*.glb` (glove, handprint
   board, gouged bark, ash pile, wet rag, torn page, feather/scale, tracks); snow decals for prints/wet/ash; an
   inspect close-up that turns the prop; the dusting act (hold, particles) for the print kit; UV seen by others
   near.
3. **Witnesses and the taken.** They stop, face, act the answer (look away on a lie, shrug on doubt); "usually at X
   till HH" + a waypoint; a confession per case; F6b the taken held at the lair, freed at the end, thank you and walk
   home; Vortex walks up with his cases.
4. **The Mind Place** (F4b): an SVG corkboard (drag to pin, strings, where-to-find lines, a weakness checklist); the
   War Room wall drawn as a canvas texture on the real wall, redrawn on change; desks get case files and a lamp.
5. **Creatures.** A minimum brightness + rim light in the weakness's colour as the shroud burns; glowing eyes/chest
   for the Hollow Man and the Drowned; billowing noise smoke; burn effects per weakness; lair dressing per zone;
   the fight's tells (0.5 s wind-up, reach re-checked), flee at half and return once, per-weakness behaviour, the
   rhyme on a cooldown; F5b omens near the scene at night; God-mode lairs checked on land.
6. **Sound + clips.** CC0 recordings (wood crack, wingbeats, wet hum, drips, UV hum, brush, pin thud), a hummed
   motif per rhyme; new clips `stilled`, `flinch`, `emerge`, `roar` in `build_creatures.py`.
7. **The graded write-up.** A–D from wrong answers, wrong verdicts, stretches, photos, damage taken, freed or not;
   a breakdown on the write-up tab; pay by grade.
8. **Checks.** Shared: every generated case stays answerable after one wrong verdict; no clue text gives an answer;
   a PT lint (no "(a)"/"(s)", no raw species keys); name/verb agree. Server: a flare case hands flares; the won view
   sent before close; a wind-up hit can be dodged; stretches counted. Client: props disposed. A localized e2e on a
   prod build (world snapshot backed up/restored): offer → clues → board → fight.

## Progress

Built 2026-12-02 (night), all phases straight through, not committed.

0. **Blockers + fast fixes.** F2a: `judge` gives a misjudged statement one more press (`retry`, `wrong++`); `lostFacts`
   drops a fact nobody can get any more from what a question needs — no softlock. F7a: `handTools` (server) on "What
   hurts it?" answered (or at found): flares up to 3 for the moth, a torch for the beam/UV, the rhyme note — the pure
   part `toolsFor` in shared. Won runs kept (stage "won", `keepWonMs` 15 min) till `case:read` ("File it" on the
   write-up); offers still come, a new one files the old. Per-creature hit radius `r` in `CREATURES`. Every server toast
   `bi(en, pt)`; PT fixes: `PT_PLACE`/`placeName`/`de()`/`em()` (no "do(a)", contractions right), "Os Sombreados
   levaram" (`many`), herds by species label, nests by side, no "(n)" in prose; written cases split `en || pt`
   (`bothOf`); the rhyme broadcast EN+PT. `packages/shared/src/cases.ts`, `apps/world-server/src/features/detective.ts`.
1. **Deduction.** Generator rewritten (deterministic per seed): creature chosen per kind from those that fit
   (`CREATURES_FOR`), decoy lairs only one of which matches the trail's bearing (8 ways) + the confession's zone; the
   trail gives a bearing, the page the rhyme only, s4 asks a direction/presence; the who clue gives the name's first
   letters; 1–2 witnesses; the lie in any slot, proved by the trail (shape A) or a trace clue (shape B: print kit or
   UV); a red herring (`stray`); ≥1 UV clue a case; 2–3 title/brief templates a kind, never the taken's name. F1b:
   links that don't support a question are counted as `stretch` (on the board, on the grade). `giveaways(def)` lint.
2. **Clues as objects** (F3b). `tools/art/clues/build_clues.py` (Blender, life look: bevelled, COLOR_0, meshopt) →
   `apps/client/public/life/clues/clues.glb` (224 KB, 15 props: scarf glove phone keys hat post bark scale rag ash bulb
   page cigarette bottle receipt) + manifest. `tp/case3d.ts`: props held/let go by refcount (`holdProps`/`letGoProps`),
   laid where each clue lies (the post beside a wall mark); snow decals (bare tracks, wet trail, dog prints, ash line)
   laid over the land from the clue on, away from the scene; the dusting act (`look()` in world/detective.ts: 1.3 s,
   brush strokes, powder puff — `case:dust` → `case:dusted` to others within 30 m); others' UV beams violet
   (`case:uvs` → `view.uvSids`). The found card turns the clue's prop (`tp/clue-peek.ts`, own small renderer, made
   and disposed with the card; `hud/lamp/LampDetective.tsx`).
3. **Witnesses and the taken.** Asked, they stop and act (`npcMind.handsUp`: chat, shrug on doubt, frown and face away
   on a lie); "usually at X till HH" + a waypoint (`people[].at`, Find → `case:way` → `caseWaypoint`, held 2 min over the
   case's own); a confession line per case (`confess`). F6b: the taken held at the lair, down (`npcMind.holdTaken`),
   freed with E within 2.4 m (`case:free` → thank-you, walk home, the saved share paid, `case:freed`); not freed when
   filed: sent home, no share. Vortex walks up to a detective with his case (`vortex.seek`).
4. **The Mind Place** (F4b). `hud/MindBoard.tsx`: cork, the four questions across the top, pins dragged from the tray
   (or "Pin"), placed by hand (kept per case in localStorage), dragged onto a question to string them (red SVG string,
   pin thud), "Still to hear" with where they usually are + Find. `MindPlace.tsx`: re-press a misjudged one, the
   confession, lost-proof note, options with their direction, all four creatures' lore till "What took them?", how it's
   hurt once "What hurts it?", a weakness checklist, the write-up (grade letter, breakdown, score, paid, freed or not,
   File it); "dela(e)" gone. War Room: `tp/war-wall3d.ts` — the wall's case drawn on the room's long wall (canvas
   texture, redrawn on change, EN/PT), the meeting table's end with case files and a desk lamp (emissive shade, no
   light).
5. **Creatures.** Server (shared `creatureStep`): 0.5 s wind-up with reach re-checked ×1.15 (dodgeable), flee once at
   half health (6 s, shroud regrows), returns; per weakness: UV flinches and creeps, beam/flare recoil, the moth drawn to
   a lit flare within 16 m; the rhyme stills 6 s, 20 s cooldown; `emerge` out of the lair. God-mode `case:write` refuses
   a lair not on open land. Client `creatures.ts`: never darker than half (`creatureTone`), rimmed in its weakness's
   colour while it burns (emissive), sparks of that colour (embers rise, UV crackles, rhyme dust falls), the Hollow
   Man's heart and the Drowned's eyes glow (sprites kept on their bones), billowing smoke sprites (no sphere), new
   clips with fallbacks, the wind-up as a slowed strike, the roar after emerging. Lair dressing by creature
   (`case3d.ts layLair`: birch splinters + stick bundle; blown bulbs + scales; ice hole + wet + rag; ash). F5b omens near
   an open scene at night (`omenAt`: a shape at 14–18 m gone when you near it, wood cracking, a breath, the rhyme
   hummed).
6. **Sound + clips.** `world/case-sound.ts`: chime/sting/ring kept, brush (shaped noise), pin thud (`animals/thud-1`
   pitched), UV hum while on, each rhyme hummed as a motif (formant-filtered), creature voices from the game's own
   recordings pitched (ice cracks for the Hollow Man, wings/bat calls for the moth, drips/gasps/bubbles for the
   Drowned), panned by the camera. `build_creatures.py`: `stilled` (loops), `flinch`, `emerge`, `roar` for all three
   (person rigs share `_person_extra`); GLBs rebuilt (hollow 308 KB, moth 257 KB, drowned 311 KB).
7. **The graded write-up.** `gradeOf`: 100 − wrong ×12 − misjudged ×6 − stretches ×3 (≤15) − unphotographed ×2 (≤10)
   − damage/10 (≤20) − 15 if the taken weren't freed; A ≥85, B ≥70, C ≥50, else D. `payWon`/`paySaved` by `GRADE_PAY`
   (A 1, B .85, C .7, D .55). Sent with `case:won` and in the view; breakdown on the write-up tab; letter on the lamp's
   won card.
8. **Checks.** `packages/shared/src/cases.test.ts` **9 pass / 0 fail** (fair cases: no giveaways, UV clue, red
   herring, page rhyme only, trail bearing = lair, shapes vary, titles vary, ≥2 creatures a kind, PT agreement and no
   placeholders; answerable after a wrong verdict and with a lie lost; stretches + grade; wind-up dodge, flee, flinch,
   moth lure, stilled; the tools handed). `apps/client/src/world/case-math.test.ts` **7 pass / 0 fail**.
   `apps/world-server/src/detective.test.ts` **2 pass / 0 fail** (stretches counted, the taken held at the lair, won
   view before close with grade, freed → paid + home, `case:read` closes). Typecheck: world-server clean; client clean
   in these files (errors seen only in other agents' woods3d/town3d/builder3d mid-edit).

**Left**
- The localized e2e on a prod build (offer → clues → board → fight) not run: house rules tonight (shared dev world, no
  e2e). Nor a memcheck of props/creature disposal — the disposals are in code, not measured.
- Recordings wanted (CC0), none downloaded: wood creaking/cracking, big wingbeats, a wet hum, drips, a UV ballast hum,
  a powder brush, a pin pushed into cork. Synth/pitched stand-ins in `case-sound.ts` till then.
- Not seen in the game: the prop/decal sizes on the snow, the glows' bone offsets, the War Room board's wall (it
  takes the room's longer wall — check it isn't over a door), the smoke sprites' density at night.
- The clue props are a first pass (built from primitives, 12.5 k tris in all); the scarf reads thin, the glove's fingers
  stiff. A close look in the inspect window would show it.
- The War Room's wall draws the case in the reader's language; the wall's board is look-only (the React board still
  opens with E).
