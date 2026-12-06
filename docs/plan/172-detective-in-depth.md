# Plan 172 — Detetive, in depth

Asked 2026-12-05:

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5. Vamos criar um plano para cada um melhorando, otimizando
> TUDO, dando mais detalhes, melhorando as mecanicas! O goal here é melhorar e detalhar a experiencia que temos, todos
> estao muito rasos. Quando digo razo falo nos detalhes das coisas, jogabilidade das mecanicas etc... o que temos hoje
> deve ficar BOM

One plan a job: 168 Transport, 169 Polícia, 170 Criminoso, 171 Construtor, **172 Detetive** (167: the jobs' places in
God mode, apart). Decided for all five (2026-12-05): **what's shallow is remade** (a mechanic redesigned whole, with
its art, sound and motion — no systems around the jobs); **sounds are CC0 recordings** listed in `sources.json` (plan
75); **each act gets its own clip** (CC0 mocap where there is one, Blender where there isn't, hands on the tools);
**five ranks stay**, each opening something; nothing costs; **the five are built straight through, 168 → 172**, a
commit a phase, stills at the end. This one is built last.

Status: **planned 2026-12-05; forks decided 2026-12-05, one by one** — recommended but one: **F10b** (helpers stay
as they are: the War Room wall, a quarter of the pay).

## Where we are, from the code (audit 2026-12-05)

`S` = shared `cases.ts`, `D` = world-server `features/detective.ts`, `C` = client `world/detective.ts`, `CM` =
`world/case-math.ts`, `C3` = `tp/case3d.ts`, `CR` = `world/creatures.ts`, `SND` = `world/case-sound.ts`, `MP` =
`MindPlace.tsx`, `ED` = `CaseEditor.tsx`, `LD` = `lamp/LampDetective.tsx`.

- **Nothing is searched for.** The client is sent every clue's place, kind and tool before it's found
  (S:1809–1821); a glint at 8 m (CM:139), a chime at 5 m (CM:88–91), and the prompt names the tool (C:389–394). The
  magnifier and the print kit are "hold it, press E" (a 1.3 s timer: C:529–549). The found thing turns by itself in
  a small window (LD:17–35). Sweeping the UV beam is the one real search act.
- **Any one clue names the creature.** Four creatures, each with its own mark, trail, handprint text and "seen" /
  "heard" line (S:79–238, 1088–1105): nothing overlaps. **The weakness is 1:1** with the creature and the found
  page's rhyme says it outright (S:244–261).
- **A statement's truth is read off its question**: "Did you hear anything?" is always Doubt (S:1219), three
  others always Truth, the lie one of two templates (S:1220–1245). The tell is 1:1 with the verdict (D:708) and the
  notebook says right or wrong at once (MP:294–299). No witness contradicts another. "Who" is three options whose
  decoys are the witnesses you've met (S:1071, 1294); "where" is three options with the bearing printed on each
  (S:1295–1321).
- **The Mind Place is a checklist**: drag facts to four questions (NEEDS, S:301–306), click an answer. A wrong
  answer is −12 and tried again at once, without limit (S:537–540); one wrong still grades A; D pays 55%. Pins
  never combine; photos never reach the board; the weakness checklist is a checkbox toy (MP:426–461).
- **Photos need no framing**: any shot marks every found clue within 11.5 m (C:351–370); `inFrame()` (CM:157) is
  used nowhere.
- **The fight can't be lost.** One brain for all four (S:1915–2039): lurk, emerge, walk at you at 2.0–3.2 m/s
  (you run at 7), a 0.5 s wind-up, a blow. With the weakness on it, it can't strike at all (S:1975–1989). At half
  health it flees 6 s once. 100–160 hp is 2–4 revolver rounds. It never heals, never moves lair; going down costs
  a few points of grade. No readout of its shroud.
- **No gun from the agency**: the kill needs one; it hands out flares or a torch (D:806–857).
- **The lair is a waypoint**: a few props within 2.6 m (C3:384–466); no approach, no hour.
- **No time**: a case lapses after 24 real hours (S:618); nothing happens meanwhile.
- **Nobody else sees a case**: scene, tape and props are drawn only for its members (plan 149's "clues are server
  objects" was never done).
- **The client says one line**; the offer is a walk-up and a paragraph. The agency's reception has no one at it;
  the Tracking Room is gated and does nothing.
- **Helpers**: opening the War Room wall makes you one for good — a quarter of the pay (D:192–203).
- **The editor** is a fixed form (ED) that gives answers away: only the true lair option carries a bearing
  (S:1711–1722), the default text names the taken (S:1592, 1644), "heard" is labelled true and built a Doubt
  (ED:322 against S:1667).
- **Ranks 2–5 open nothing** (jobs.ts:186–192).
- **Breaks and stand-ins**: the won card's "still held — go and free them" is inverted (LD:148 against D:1048);
  the omen hums a motif picked by `id.length % 4` (C:213) — wrong evidence; the Shadowed as a case creature has no
  states of its own (everything draws as "stalk": CR:614–623) and no voice; magnifier and kit are held like a
  hammer; chime, sting and ring are oscillators, the creatures' voices pitched animals; no music. Unused: stage
  "lapsed", `CASE.max`, clue kinds "torn" and "scratch". Server tests: two. No e2e, no memcheck of the props.

## What we take from the games

- **Phasmophobia**: evidence types that overlap between the candidates — only the combination names one; tools
  that take skill; the wrong call costs you in the field.
- **The Witcher 3's contracts**: tracks followed on foot; the right preparation proven first; a fight that turns
  on it.
- **Alan Wake 2**: the case board where cards are joined into conclusions.
- **L.A. Noire**: the scene searched by hand and ear; a witness read by their manner, not told.
- **Return of the Obra Dinn**: you commit, and only then learn.

## The idea

1. **The scene is searched** (F3a): nothing glints, nothing says which tool; the torch and the eye find, the glass
   and the powder are worked by hand, a found thing is turned over for its detail; the trail runs on past the tape.
2. **Evidence overlaps** (F1a): six kinds, each shared by two creatures; a creature shows three. One clue never
   names it; a planted one makes an impossible set.
3. **People have to be read** (F1a): who lies isn't in the question; alibis are checked against where the person
   really was; two accounts cross.
4. **The weakness is proven** (F5a): two possible a creature; the scene shows what this one shied from.
5. **You commit** (F2a): the board is closed on a theory, unmarked. What's wrong in it happens to you.
6. **The agency arms you** (F6a) for what you said it was.
7. **Four creatures, four fights** (F4a, F7a): each its own brain, attacks, phases, voice and signs — and a fight
   you can lose: it moves, heals, and the one it took has less time.
8. **Night, and a world that sees it** (F8a): it hunts by night and strikes again each night unsolved; the tape is
   there for everyone.

## Forks (decided 2026-12-05)

| # | Question | Pick |
|---|---|---|
| F1 | The deduction | **a** an evidence matrix (six kinds, three a creature, shared in pairs) + interviews that must be read |
| F2 | Being wrong | **a** close the board on a theory; the wrong parts play out in the world; the write-up shows what was right |
| F3 | The search | **a** a true search: no glint, no tool named; the glass a view, the powder brushed, the thing turned in the hand; trails followed past the tape |
| F4 | The fight | **a** dangerous and losable: attacks that reach, phases, the weakness a skill; lose and it moves lair, healed |
| F5 | The weakness | **a** two possible a creature, proven by the scene |
| F6 | The gun | **a** the agency's armoury issues a revolver, counted rounds and the theory's preparation; returned after |
| F7 | Creatures | **a** deepen the four; none new |
| F8 | Time and the world | **a** out by night, another strike a night unsolved; the scene seen by all; the lair an approach |
| F9 | The editor | **a** a God mode tool: clues set in the world, each its tool, N witnesses, who lies and the proof, the evidence, the lair, test-play |
| F10 | More than one detective | **b** as now: the wall's helpers, a quarter of the pay |
| F11 | Ranks | **a** tools and kinds of case (below) |

## Guardrails

- **The world's hour is São Paulo's real clock** (`clock.ts`): "night" is the real night. So a case must be
  finishable at any hour: by day the creature is *in* its lair's dark (a cellar, a culvert, a cave, a shut barn —
  where it's always night) and you go in to it; by night it's out and comes to you. "A night unsolved" is a real
  night; a case lasts three.
- **The client doesn't know the answers**: an unfound clue's place, kind and tool stay on the server (S:1809); the
  client gets "something here" only from its own eyes — the server answers a look (a ray and a cone it checks),
  never a list. Verdicts and the theory's truth aren't sent before the write-up.
- **Player is at 64/64 fields**; a case's things are its own schema (`@view() creatures` as now), the scene's tape
  and tents `objects` everyone gets.
- **The Detective stays outside the law** (plan 149 F2): its gun and its shots are the agency's, at a creature —
  no stars for them.
- **The dark is its own feature**: a case's Shadowed isn't a nest's shadowed; lairs keep clear of the dark's nests
  (`dark/nests.ts`), farm pens and home lots.
- **New items** (revolver issue, rounds, UV cells, the meter, recorder, salt/flare preparations as picked) go into
  `apps/api` `Survivor::STACKS` and `HELD`.
- **Creatures are Blender by script** (`tools/art/creatures/build_creatures.py`): new clips there; check the
  "wrote" line (`blender-build-silent-stop`); three strips dots from GLB names.
- **Tests are localized**; streets at night down a prober (the dark): live checks on an offline world with
  `mod:hour`.

## The matrix (first cut — tuned in phase 2)

Six kinds of evidence, each read by its tool; each is shared by exactly two creatures, so two true kinds name one.

| Evidence | Read with | Shadowed | Hollow | Moth | Drowned |
|---|---|---|---|---|---|
| **Cold** (a place that stays cold) | the meter | ● | ● | | |
| **Dead lamps** (burnt out, not broken) | the eye, a lamp opened | ● | | ● | |
| **Prints** (a hand in dust, on glass) | the powder | ● | | | ● |
| **Residue** (glows) | UV | | ● | ● | |
| **Voice** (on the recorder, in a witness's account) | the recorder | | ● | | ● |
| **Insects** (gathered, dead in a ring) | the glass | | | ● | ● |

A case lays its creature's three (one of them faint: easy to miss), and one **planted** kind (a red herring with
an innocent cause, findable: the cold by a cellar vent, residue from spilled tonic) — the set of four is
impossible, and finding which is false is the case.

Weakness, two a creature, one a case: Shadowed — the beam or fire; Hollow — the rhyme or UV; Moth — fire or the
rhyme; Drowned — UV or the beam. Proven by **what it shied from** at the scene: its trail swerves round a lamp that
was lit (the beam), round a burnt patch or a stove (fire), stops at a window's daylight line where the residue is
bleached (UV), or a verse is scratched out on a wall, a child's rhyme book torn (the rhyme).

## The phases

0. **What breaks.** The won card's hint (LD:148); the omen hums nothing till "what" is known, then the true motif
   (C:213); the three giveaways of written cases (S:1711, 1592, ED:322); "lapsed" set; off duty at the kill says
   why nothing's paid; the client's statement isn't judged (no facts in it: S:1250); a receptionist at the agency's
   desk (job-folk has none).
1. **The search** (F3a). The server keeps the clues; the client asks "what do I see" with its eye's ray and cone
   (and the torch's, the UV's): a thing within the cone and in light (the torch, a lamp, day) is *noticed* — a
   small catch of the eye (the head turns, a soft sound), no icon. Then worked:
   - **the eye**: crouch to it (a clip), E — the card;
   - **the magnifier**: a view through the glass (zoomed, a shallow focus you pull by leaning in) swept over a
     surface — the detail (a thread, a scale, initials) found by putting it under the glass;
   - **the print kit**: powder shaken on (too much clogs it, too little shows nothing), brushed with the mouse in
     strokes the way of the ridges, lifted on tape — a partial lift is a weaker card;
   - **UV**: swept as now, on cells that run down (10 min; spares at the agency);
   - **the meter** (rank 4) and **the recorder**: held, read — a needle that falls near cold; a tape played back
     for a voice under the hiss (the tape scrubbed to find it).
   A found thing is **held and turned** with the mouse (`clue-peek`): its detail is on a side (inside the cuff,
   under the sole). Tents and tape are objects all see. The scene's ring isn't the edge of the evidence.
2. **The matrix** (F1a). `cases.ts`: evidence kinds as above in place of unique marks; the generator lays three
   true (one faint) and one planted with its innocent cause findable; "what" is answered by the kinds you've pinned
   — the notebook's matrix page (the old checklist: MP:426) shows what each creature leaves, filled by profiles
   read at the agency's shelf, not given. Unused kinds "torn" and "scratch" become the weakness's proof.
3. **Trails** (F3a). The trail leaves the tape: prints, drag marks, drops, broken stems, in stretches 20–40 m
   apart that fade — picked up again by the tool that fits its creature (UV, the glass, the meter); it crosses
   roads, a fence, water (lost: cast about on the far bank); it leads toward the lair and stops short of it
   (300–600 m). Followed, it gives "where" without a list of three.
4. **People** (F1a). **Canvass**: witnesses aren't listed — people near the scene at the hour are asked (most saw
   nothing, and say so their way); two or three know something. **Accounts** are made of claims (where I was,
   what I saw, heard, who I was with) — any of them may be the false one; **alibis are checked** against the NPC's
   real routine and against each other ("with Ana at the bar" — Ana says she closed early); a lie's reason is
   human (hiding a debt, a lover), or the creature's (the Hollow's victims repeat a phrase). **Manner** is a
   leaning, not a code: nerves, a look away, too much detail — in truth-tellers too. No "right / wrong" in the
   notebook: you mark a claim and what contradicts it. **The client** is talked to (what they wore, when, where
   they'd go), and again when it's over. "Who" (when someone's taken) is from what they wore and carried against
   what's found — not from a list of your witnesses.
5. **The board** (F2a). Pins are cards: clues (with their photo if taken), claims, places on a map card.
   **Joining two makes a conclusion** card you word from two or three readings ("the cold is the cellar's" /
   "something cold passed here") — conclusions join on. The four questions take conclusions, not raw facts.
   **Close the board**: the theory — what, its weakness, where, who — committed, unmarked. Reopened only by new
   evidence (a new night's scene), at a cost to the grade. **Photos** need the thing in frame, near and sharp
   (`inFrame`), one clue a shot; a photo is what's pinned; the creature's own photo is the write-up's bonus.
6. **The Tracking Room** (F11a, rank 3). The map table: the trail's stretches drawn as you found them, a ruler
   from the last along its bearing, a witness's "toward the mill" as a second line — where they cross is where to
   look; the lair's kind narrows it (water for the Drowned, a dark hollow for the Hollow).
7. **The armoury** (F6a). On a closed theory the agency's cage issues: a revolver, 12 rounds, and the theory's
   preparation — a focusing lens for the torch (the beam), flares and a fire bottle (fire), UV cells and a
   floodlamp to set down (UV), the verse on a card to be read aloud (the rhyme). All returned after. A wrong
   theory is a wrong kit.
8. **The lair** (F8a, F4a). A place, not a point: a cellar, a culvert, a boathouse, a cave in the woods, a shut
   barn (Grounds spots by creature; Silver Lake's shore for the Drowned). **The approach** from 60 m: its signs
   thicken (lamps dead, insects, cold, wet), animals gone quiet, the radio's hiss; the taken heard inside. By
   night it's out, ranging 80 m, and may find you first; by day it's within, in its dark, and you go in. The taken
   is freed by a held act (6 s, cutting or unpicking) the creature will interrupt.
9. **Four creatures** (F7a). A brain each (`cases.ts` → `creatures/*.ts`), a tell before each attack, a readable
   shroud (its outline's density, a sound when it's bare):
   - **The Shadowed** (its own model and states at last, a voice): keeps to dark, **lunges** 8 m from it (a crouch,
     a hiss: 0.7 s), puts out lamps near you; in light it circles. Half health: splits in two, one false.
   - **The Hollow**: slow, speaks in the taken's voice from where it isn't; **the grasp** (a reach of 4 m that
     drags you in: break it by a shot or the weakness); its stare stops your sprint. Half: it stops walking and is
     suddenly behind you (a blink, a tell in the sound).
   - **The Moth**: flies — **swoops** (a dive along a line, 14 m/s, dodged sideways), drawn to any light you carry
     (torch off to lose it; a flare thrown is a lure); dust that blinds 2 s. Half: it takes the light out of the
     place and hunts by your sound.
   - **The Drowned**: fast in water, slow on dry ground; **the pull** (from any water within 3 m of you: under,
     held — mash free); a wave of wet that slicks the floor. Half: it floods the low ground of its lair.
   **The weakness is worked**: the beam held on it 3 s unbroken while it comes (its shroud burns; lose the line and
   it's back); UV drains cells and it circles out of the cone; the rhyme read aloud for 4 s without being hit (hold
   the key; each blow starts it over); fire must land (a thrown arc) and burns out. The wrong one does a third as
   much. Bare, rounds bite: 160–260 hp, a hit-stop when one does.
10. **Losing** (F4a). Down, or 120 m from it for a minute: it **moves** to its second lair (the trail starts
    again from the first), healed, and the taken's share of the pay falls; a second loss and the taken is gone —
    the case closes at grade D. A wrong theory's world: the lair of the theory is empty (a sign of what was there:
    a clue toward the truth); the wrong kit in the right lair is the fight above at a third; the wrong "who" —
    the rescue finds someone else's things.
11. **Nights** (F8a). A case lasts three nights (real ones: the world's clock). Each night unsolved the creature
    **strikes again**: a new scene by morning (fresher, more evidence, closer to its lair: the case gets easier
    and the grade lower), someone new shaken or taken; the town talks (NPC lines; the client at the desk). After
    the third it's gone till it's another case.
12. **Offers and kinds.** The six kinds (missing, lights, prints, nest, herd, lake) each get a scene of their own
    and a clue or two only they have (lamps truly out along a street, a herd that won't leave a corner — plan
    126's animals, an ice hole, a nest); any creature its matrix allows. The offer is a talk at your desk (the
    client sits, or Vortex comes on the desk's screen): three things you may ask before you take it. Declined
    twice, the agency notes it.
13. **The write-up.** Filed at the desk: your theory against what was true, line by line; the evidence found and
    missed (the faint one, the plant); claims you called; the photo; nights taken; the fight. Grade → pay
    (D 55% … A 100%, S +15% for a first-night close with the plant called); **XP by grade** (not a flat 90).
    Helpers as now (F10b).
14. **The editor** (F9a). God mode's Cases tool: the scene's ring drawn; clues placed in the world by gizmo, each
    its kind, tool, card text and detail side; evidence kinds ticked against the matrix (it warns of an impossible
    or a one-clue case); witnesses picked from the cast with their claims, which is false, what contradicts it;
    trail stretches clicked along the ground; the lairs (first, second); the weakness and its proof; **test-play**
    (the case run for the admin alone, unrecorded); published like the rest of God mode's drafts.
15. **Ranks** (F11a). **Trainee**: the glass, the powder, the camera; lights and prints cases. **Investigator**:
    UV; missing people. **Tracker**: the Tracking Room; herd and lake cases. **Senior**: the meter and the
    recorder; Vortex's cases. **Chief**: the pick of the open cases, and the written ones. No `""`. (Kinds below
    rank 4 are laid so their creature can be named without the meter.)
16. **Things** (Blender): the Shadowed's case model and clips; a lunge, a grasp, a swoop, a pull, and each second
    phase for the four (`build_creatures.py`); clue props redone (the scarf, the glove: plan 155 Left) with a
    detail side each; lamp guts, insect rings, residue decals, print lifts; the meter, the recorder, the lens,
    floodlamp, fire bottle, verse card; five lairs' dressing; the map table; the armoury's cage.
17. **Sound** (CC0, `sources.json`): the catch of the eye; the brush, the tape; the meter's tick; tape hiss and a
    voice under it; UV's hum; each creature's voice from real sources (not pitched bears), its tell, its bare
    sound; water pulled, wings, a lamp popping; the lair's bed (a drone by creature) and the Mind Place's; the
    theory's commit; the revolver's issue (a cylinder, a cage door).
18. **Motion** (clips): the crouch at a clue, the glass held to the eye, the shake and the brush, the lift, the
    thing turned in the hands, the meter held out, the recorder to the ear, kneeling at a trail; reading the verse
    aloud; the fire bottle's throw; cutting the taken free; dragged, pulled under, dodging; the client's sit and
    tell.
19. **What you're told.** Less: no glint, no chime, no tool in the prompt, no right or wrong. The notebook: what
    you've found and what you've made of it; the matrix; the nights left. In the fight: the shroud by sight and
    sound, the tell, what your kit is doing.
20. **Checks.** Shared (every generated case: its three kinds name one creature, the plant makes the set
    impossible and has a findable cause; never solvable from one clue; a weakness proof for each of the eight; the
    theory's judging; every case finishable by day and by night; kinds under rank 4 need no meter). World-server
    (an unfound clue never in the view; a look that notices; a partial lift; a trail's stretches in order; an alibi
    crossed with the routine; a board closed and not marked; a wrong theory: the empty lair, the wrong kit at a
    third; each creature's attack and second phase; a loss → the second lair, healed; a second night's scene; the
    armoury's issue and return; a written case from the tool, test-played). A localized e2e of one case, scene to
    write-up; memcheck over a case's props and creature (plan 155 Left). Live on the offline world with `mod:hour`;
    stills: the glass's view, a print lifted, a trail under UV, the board with conclusions, the map table, each
    creature's attack, a lair's approach, the write-up.

## Progress

Built 2026-12-06 in one pass, compact: the four changes that turn the case from a checklist into a risk — the theory
unmarked, the fight losable, less told, the experience by grade. Most of the plan's twenty phases are **not built**;
each says so below.

### Phase 0 — what breaks (part)

- The won card's hint said "still held at the lair" of those *freed* (it read `saved`). `case:won` now carries
  `held` (who's still there) and the card reads that.
- "lapsed" is set at last: a case lost twice (phase 10).
- **Not done:** the omen's motif before "what" is known (`omenKind` still picks by the id's length); the three
  giveaways of written cases; off duty at the kill saying why nothing's paid; the client's statement judged; a
  receptionist at the agency's desk.

### Phase 5 — the board closes on a theory (core)

- `answer()` (shared `cases.ts`) takes any option as the theory's — no "wrong", nothing marked. `allAnswered` is
  every question holding an answer. `theoryRight`, `theoryWrongs`, `theoryOf` (kind, weakness, lair as *believed*),
  `reopen` (answers cleared, `reopened++`, the kit taken back, the creature in).
- The write-up: the "wrong" part = lies pressed twice + boards reopened + what the theory still had wrong at the
  win. `viewOf` shows the theory's pick as `answered`, the truth only once won; the creature's lore on the board is
  the theory's.
- The world plays the theory out: the agency's kit is the theory's weakness (`handTools`), the "go and face it" line
  names the theory's creature and place, and at the theory's wrong place there's nothing — said once, there
  (`emptyTick`). The creature itself is where it truly is.
- `case:reopen` (protocol; the Mind Place's "Reopen the board" under the questions, with the line that nobody marks
  the theory).
- **Not built:** conclusion cards joined from two pins; the map card; reopening only on new evidence (it's free to
  ask, at the grade's cost); photos needing the thing in frame (`inFrame` isn't called); the creature's photo bonus.
  A wrong "who" changes nothing in the world. A wrong "what" with the right place still finds the true creature —
  only the kit and the words are wrong.

### Phase 9 — the fight (core, in `creatureStep`; no brains per creature)

- Health ×1.6 (192 / 256 / 160 / 224).
- **The lunge** (all four, one move): from 3.5–9 m, every 6.5 s, never while burned — a crouch of 0.7 s (state
  `crouch`, the wind-up's sound), then a dash at 14 m/s along the line to where you stood (`lunge`): on the line it
  lands at ×1.5 a blow, off it it goes by. `FIGHT` holds the numbers.
- **The weakness no longer stops it**: burned, it shies 0.6 s (the old recoil / flinch), then comes on at half speed
  and its blows are its own; it only can't lunge. The rhyme still stills it whole.
- Out of everyone's sight it mends, 9 hp a second.
- Client: `crouch` and `lunge` have no clips — the strike played slow, then the strike; the Shadowed's body crouches
  in its lurk pose (`creatures.ts`, `case-math.ts creatureClip`).
- **Not built:** a brain each (`creatures/*.ts`); the grasp, the swoop, the pull, the second phases (the split, the
  blink, the dark, the flood); the weakness worked as a skill (3 s unbroken, UV cells, the verse read 4 s, fire
  thrown); the wrong weakness at a third; hit-stop; a readable shroud; lamps put out.

### Phase 10 — losing

- Lost: a detective put down by it, or every detective 120 m off it for a minute once the fight's begun (it's hurt,
  or has hurt). `lost()` (server): `run.losses++`; it moves to `run.lair2` — the generated case's first decoy place
  (same kind of ground, another bearing) — whole again, the taken with it (`lairOf(run)` everywhere the lair was
  read), and the detectives are told the bearing and the distance from the old lair, not the name. The saved share
  halves (`paySaved`), the write-up loses 15 a loss (the "lost" part).
- Lost twice: the case closes "lapsed", unpaid, the taken back at their place (they can't be removed from the town).
  The plan said grade D (55%): nothing is paid instead — a kill never happened.
- A written case has no decoy places kept: it's healed where it is, and that's the loss.
- **Not built:** the trail starting again from the first lair (it's told as a bearing); the empty lair's sign as a
  clue; the wrong "who" finding someone else's things. `YUTOPIA_CASE_AWAY_MS` shortens the minute for tests.

### Phases 1, 19 — less told (part)

- No chime near a clue. The glint isn't for being near: it shows on a thing *noticed* — within 6 m with the torch
  on, 3 m without, and within 0.6 rad of where I look (`clueShown`, `NOTICE`). The prompt at a clue that needs a
  tool says what the thing is like ("too fine for the bare eye"), never the tool.
- **Not built — the search itself:** the server still sends every clue's place to its detective (the eye's ray and
  cone asked of the server, `case:see`, isn't there); the glass as a view, the powder brushed, the thing turned in
  the hand; cells that run down; the meter and the recorder.

### Phase 13 — the experience by grade

- `xpWon`: A ×1.25, B ×1, C ×0.75, D ×0.5 of the case's experience (was flat).
- **Not built:** the write-up filed at the desk line by line; S grade; the photo.

### Not built at all

Phases 2 (the matrix), 3 (trails), 4 (canvass, claims, alibis), 6 (the Tracking Room's table), 7 (the armoury: no
revolver is issued — the gun is still the player's own), 8 (lairs as places, the approach), 11 (nights, the second
strike), 12 (kinds' own scenes, the offer as a talk), 14 (the editor in God mode), 15 (ranks: `jobs.ts` perks are
still `""`), 16 (models), 17 (sounds), 18 (clips).

### Checks

- shared `cases.test.ts` 11/11 (the lunge: tell, landed, sidestepped, none while burned, mending; a loss on the
  write-up, the saved share, `lairOf`, the experience by grade); world-server `detective.test.ts` 2/2 (a wrong
  answer taken as the theory and shown, reopened at a cost; hurt then left: whole again, "lost" 1 on the write-up;
  killed, paid, freed); client `case-math.test.ts` green (states agree with shared; noticed, not near); tsc clean
  in client and world-server.
- **Not seen live.** The offline world (:2667) has no town people with a home or a job (they come from the land's
  God-mode draft, in the API), so no case can be generated there — "no case to make: people 0" — even with the
  town's cast pushed. On it: the prod build loads with these changes and no page errors, and the hiring at the HQ's
  reception works (probe `e2e/zz-det172.mts`, untracked — it runs the whole case through once a world has people).
  The Mind Place's reopen row, the crouch and the lunge in the picture, and a lair moved are unseen: to be looked at
  on the dev world.

## Progress — the rest (second pass, from 2026-12-06)

The first pass's "not built" lists above stand as they were written; what this pass builds is said here, phase by
phase, with what's still left.

### Phases 0 (rest), 15, 7 — ranks, the cage

- **Ranks** (`DET_RANK`, `KIND_RANK`; `jobs.ts` perks no longer `""`): lamps and prints cases from the start, missing
  people at 2 with the torch's UV (`case:uv` refused under it), herds and the lake at 3 with the Tracking Room
  (`cases.lets`), nests and Vortex's cases at 4 (`CaseWorld.vortex`), written cases and the pick at 5 (a Chief's
  declined offer is followed in 3 s). Admins are rank 5. `YUTOPIA_DETECTIVE_RANKS=off` for tests.
- A case declined twice running is noted (said, no penalty).
- **The cage** (`case:arm`, at the reception, on a closed theory, once a case and a detective): a revolver loaded
  (unless they carry one) and rounds to twelve (`ISSUE`), then the theory's kit (`handTools` — no longer handed over on
  answering "weak"). `run.issued` by uid; `takeBack` on reopening and on the case's close: the gun, what's left of
  the rounds and flares. The client's prompt at the reception; `CaseView.armed`.
- Phase 0: the omen hums nothing till the theory names what, then the theory's motif; off duty at the kill, said why
  nothing's paid.
- **Left:** the cage is the reception's desk, not a model of its own; the torch's lens, the floodlamp, the fire
  bottle and the verse card aren't things (the kit is still flares or a torch); a receptionist at the desk; the
  client's statement judged.

### Phase 2 — the matrix, two weaknesses a creature

- Shared `cases.ts`: `EVIDENCE` (cold, lamps, prints, residue, voice, insects), `EV_TOOL`, `EV_OF` (the plan's table),
  `fitting()`, `evOf()`. A generated case (`def.matrix`) lays its creature's kinds as clues in the same words
  whatever left them (`EV_CLUE` — the old 1:1 hand and mark clues are gone from generated cases), one of three
  **faint** (its weaker text; `Clue.faint`), and one **planted** kind (never in the view) with its innocent cause a
  clue beside it (`EV_CAUSE`, `explains`). Under Senior (`CaseWorld.senior === false`) nothing needs the meter or
  the recorder: the voice is in a witness's account, the lamps too.
- "What" on a matrix case wants two kinds of evidence linked (`evShort`), not what-a/what-b; the plant strung to it
  with its cause not found is `run.fooled` — −8 on the write-up (the "plant" part). `checkCase` proves each case:
  the true kinds name its creature alone, with the plant the set fits none, the plant has a cause.
- **Weakness**: `WEAKS_OF` — two a creature, one a case (`def.weak`, `weakOf(def)`), proven by what it shied from
  (`WEAK_PROOF`: a shaded lamp gone round, a burnt patch, a daylight line where the marks bleach, a verse clawed
  through — kinds "scratch" and "torn" used at last). The server's burning, the rhyme, the kit and the lines read
  `weakOf`. The verse is known from the clawed page when the weakness is the rhyme, or from the cage when the theory
  says so.
- New tools **meter** and **recorder** (items: shared `inventory`/`held`, the API's `STACKS`, strings, icons), in
  the kit from Senior; the server's and the client's look rules; the prompts say what the thing is like.
- **The notebook's matrix** (Mind Place → profiles): the six kinds along the top (ticked as found), a row a
  creature — filled only for files read at the agency's shelf (`case:shelf`, in the HQ; kept per detective in the
  saved record), with its lore and the two things it yields to. The lore of all four is no longer given.
- **Left:** written (God mode) cases are still the old model (phase 14); the meter and the recorder have no model
  in the hand (`person3d.ts` is another session's — phase 16) and are "hold, E" like the glass; the shelf is a
  button in the notebook that works anywhere in the HQ, not a thing in a room; the old lore texts still mention
  each creature's old marks.

### Phase 1 — the search

- **The server keeps the clues.** `viewOf` sends only what's found or *noticed* (`run.noticed`); how many there are
  is said only on the write-up (`cluesAll`). `noticeTick` (every 300 ms, server): shared `notices()` — the eye
  within 6 m in light (day, or the torch on), 3 m without, within 0.6 rad of the way they face (underfoot: any
  way); a UV thing only in the UV's beam; the meter's and the recorder's within 5 m of the tool held (the needle
  falls whichever way you face); a faint one from half as far. `case:notice` → a soft stroke, no icon. `case:look`
  refuses a clue that hasn't been noticed (an id tried blind is nothing).
- **The powder** is a measure: E shakes it on (a stroke every 450 ms, heard), E again lifts — 0.9–1.9 s is a clean
  lift (`POWDER`, `liftClean`); less or more is a **partial lift**: a weaker card (said on it) and −3 on the
  write-up ("lifts"). Left 2.8 s it lifts itself, clogged.
- **UV cells**: ten minutes of light a set (`UV_CELLS_MS`), flat → the UV goes off and says so; fresh ones with the
  kit at the reception.
- The notebook no longer counts what's left to find.
- **Left:** the glass as a view (a zoom, a focus pulled), the brush stroked with the mouse along the ridges, the
  thing held and turned with the mouse, the crouch clip, the head turning to what's noticed; the meter's needle and
  the recorder's tape scrubbed (both are "hold it, E"); tents and tape as objects everyone sees; noticing is by the
  body's facing, not the camera's ray (no occlusion: a thing behind a wall in the cone is noticed).

### Phases 3, 6, 10 (part) — trails, the map table

- The trail leaves the tape: `trailStretches` (shared) lays stretches 20–40 m apart from the scene toward the lair,
  a few metres off the line, stopping short of it; ids `t<n>`, picked up in order (`trailNext`) — the server's notice
  only considers the next one. The tool is the creature's (UV for the moth where the rank has it, the glass for the
  hollow, the eye otherwise). The "where" answers no longer carry a bearing: the stretches are the bearing.
- The Tracking Room's map table (rank 3): the view carries the candidate places only while the detective stands at
  the table; `MindTable.tsx` draws the scene, the stretches found, a ruler along them and how far each place lies
  off it. A tab in the notebook, shown only there.
- After a lost fight the unfound stretches of the old trail go stale and new ones are laid from the lair it left
  toward where it went.
- **Left:** no crossings (water, roads) or casting about to pick a lost trail up again; the witness's second line
  isn't drawn on the table; the table is a notebook tab, not a model with pins in the room; stretches are noticed by
  facing and distance, not by a ray against the land; no sign left in the emptied lair beyond the trail's start.

### Phase 4 — people

- **The canvass.** A generated case's notebook lists the client only. Anyone of the town can be asked about last
  night (`case:canvass`, beside them): most saw nothing and say so their way (six lines, remembered so nobody's
  asked twice); the people of the case — the witnesses, and up to three **bystanders** who saw nothing either —
  come into the notebook when asked. The notebook says where it's still worth asking (a place each, no names).
  A written case names its own witness, as before.
- **An alibi crossed.** A third shape of lie (two witnesses): "with X, till late" — X was alone. Its proof is X's
  statement, not a clue: a lie's proof may be a clue found or something another told you (the notebook offers both).
- **No right or wrong.** A verdict is a mark: the view carries `right` only once the case is over — or on a lie owned
  up to (they say so). Any mark may be changed once; the messages say "Marked", a lie that doesn't break them
  "holds to it". No frown at a wrong one.
- **Manner's a leaning.** Asked, a liar looks away six times in ten — and two in ten of those who don't lie do too.
- "Who": the others it might be aren't your witnesses, where the town has people enough.
- **Left:** alibis aren't checked against the NPC's real routine (the cross is between two statements); accounts
  aren't claim by claim (a statement is still one question, one answer); no human reasons for a lie beyond the three
  shapes, no phrase the Hollow's victims repeat; the client isn't talked to again when it's over; a statement
  marked wrong still shows nothing when linked, which tells; the canvass on the server is covered by the shared
  tests only (the server test's town is three people, all of the case).

### Phase 5 (rest) — conclusions, photographs

- **Conclusions.** Two pinned cards joined (`case:conclude`; on the board: a card picked, "Join to another…", the
  other clicked) and read one of three ways — one thing's doing / the one explains the other away / nothing to do
  with each other. A conclusion is a card itself (pinned, joined on, strung to a question): read as one thing's
  doing it shows what its two show, otherwise nothing. A matrix case's **"what" is answered on a conclusion** —
  two kinds of evidence joined — not on two loose cards. The plant joined to its cause and read as explained away
  is **called** (the write-up says so once it's over; it can't fool then). A card taken off takes the conclusions
  drawn on it, and their strings.
- **Photographs.** One clue a shot: the one nearest the middle of the frame, inside the lens's own width, near. The
  creature itself in the frame within 24 m, while it's out: `case:shot`, once — the write-up's bonus (+5, the score
  capped at 100).
- **Left:** who/weak/where still take loose cards (only "what" wants a conclusion); the readings are the same three
  for any pair, not worded from the two cards; no map card for places; a photo isn't what's pinned (the card is, its
  photo a mark on it); "sharp" isn't judged (near and in frame are); the frame is the lens's width by bearing, not a
  projection of the thing's own height; none of it seen in the browser.

### Phases 8, 9, 10 (rest) — the lair by night and day, each its own way, the wrong kit

- **By night it's out**: unwoken, it ranges 25–80 m about its lair (a new leg every 15 s) and sees a quarter
  farther — it may find you first. **By day** it keeps within and sees a quarter less far: you go in.
- **The taken are cut free**: a held act of six seconds beside them (`YUTOPIA_CASE_FREE_MS`); struck, it stops; walk
  off, they're left half untied.
- **Each its own way** (`MOVES`, in `creatureStep`): the Shadowed lunges (twice as often under half); the Moth
  **swoops** — the lunge from 16 m, a shorter tell; the Hollow doesn't lunge: it **grasps** from 4.2 m (0.8 s wound
  up, its crouch the tell — step back out of it, or put a round in it once it's bare: that breaks it), and under
  half it **blinks** — suddenly behind you, a beat before it turns; the Drowned doesn't lunge: 1.7× in water, 0.75×
  on dry ground (`waterAt` under it).
- **The wrong kit** (a wrong theory): whatever is another creature's weakness burns the shroud a third as fast and
  neither shies nor slows it. **The verse** is read: four seconds (`YUTOPIA_CASE_RHYME_MS`), the reader near and
  not struck — a blow starts it over; the wrong theory's verse thins it at a third for as long as the right one
  would still it.
- **Left:** the lair is still a point with the taken beside it — no cellar, culvert or boathouse to go into, no
  approach whose signs thicken, no radio hiss; the Shadowed doesn't split in two or put lamps out; the Hollow has no
  voice from where it isn't and its stare doesn't stop a sprint; the Moth isn't drawn to a lit torch, has no dust,
  doesn't take the light; the Drowned has no pull under and floods nothing; the beam needn't be held three seconds
  unbroken; no hit-stop; the grasp deals a blow, it doesn't drag; the wrong "who" changes nothing at the rescue.
  The freeing has no clip (a message and a wait). None of it seen live.

### Phases 11, 13 — nights, the write-up

- **Three nights.** An open case counts the world's nights (dark seen, then morning; `YUTOPIA_CASE_NIGHT_MS` for a
  timed night). Each one unsolved it **strikes again** (`strikeAgain`): a new place 40% of the way on toward its
  lair (never nearer than 60 m), what's still unfound of the truth laid there again — fresh, none of it faint —,
  the trail starting from there, the old one's unfound stretches gone. Each night costs 8 on the grade. After the
  third it's gone: the case closes unpaid. The notebook's head says which night it is.
- **The write-up.** The theory against what was true, line by line; the false trace by name, called or not; what
  wasn't found; which night it closed on; the creature's photograph. **S**: an A closed the first night with the
  plant called — pay ×1.15, experience ×1.4.
- **Left:** nobody new is shaken or taken on a later night (the same taken; no new witness); the town doesn't talk
  (no NPC lines; the detectives are told); the later scenes have no tape or tents of their own in 3D — their place
  is said by bearing and distance, the clues are there to be noticed; the write-up isn't filed at the desk (it's the
  notebook's tab, as it was); claims called aren't listed apart (each statement shows right or wrong once it's
  over). A timed night wasn't run on the server test (the shared tests walk the three nights).

### Phase 12 — offers and kinds

- **Three things to ask** before a case is taken (`offerAsks`, on the offer's card; the client says each aloud):
  what's there to see (the kind's own sign), whether anyone's missing, what it pays and how long there is.
- **A thing of its own** at each kind's scene (`KIND_CLUE`: the way home broken off, a dead lamp, a print cast
  deep, a nest that isn't a bird's, wool on the wire, a hole at the water's edge) — to be found, answering nothing.
- (Declined twice, the agency notes it: phase 15's pass.)
- **Left:** the scenes aren't dressed by kind (no lamps truly out along the street, no herd that won't leave a
  corner, no ice hole or nest as objects — the kind's sign is a clue card, with no prop of its own); the offer isn't
  a talk at the desk with the client sat down, nor Vortex on the desk's screen — it's the card it was, with the
  three questions on it; the phone's Jobs app shows the offer without them.

### Phase 14 — the editor

- The written case gains: **which weakness** (one of its creature's two — another's is dropped), a **second
  lair** (the first decoy's place: where it moves when a fight's lost), the **trail** past the tape laid stretch by
  stretch ("A stretch here", up to eight, picked up in order like a generated one's).
- **Warnings** as it's written (`warnWritten`, in the panel and said when it's kept): the lair in sight of the
  tape, a clue outside the ring or on another, a trail that doesn't lead on, no second lair, the second too near.
- **Test-play**: a kept case run for its admin alone (`case:testplay`; on duty, no case open) — nothing paid,
  nothing recorded, not counted as brought.
- **Left:** it's still the form panel with "Here" — no ring drawn in God mode, no gizmo to place clues, no clicks
  along the ground; the five clues keep their fixed roles (no kinds of evidence ticked against the matrix: a written
  case isn't a matrix case, and has no plant); one witness with the generator's three claims (not picked claim by
  claim, no cross with another); no detail side; not a God mode draft published with the rest — kept at once, as
  before. Test-play wasn't run on the server test.

### Phases 16, 17, 18 — things, sound, motion

- **Sound (17, the part made here):** the crouch before a lunge, a swoop or a grasp has its own tell — a hiss that
  rises for as long as the crouch lasts (every creature's, the Shadowed's too), apart from a blow's wind-up; the
  theory committed (a stamp, twice); the cage (its door, a cylinder shut). Synthesised in `case-sound.ts` like the
  rest of the detective's — nothing fetched.
- **Not built — 16 (Blender):** the Shadowed's own model and clips; a lunge, grasp, swoop, pull and second phase as
  clips; clue props redone with a detail side; lamp guts, insect rings, residue decals, print lifts; the meter, the
  recorder, the lens, floodlamp, fire bottle, verse card as models (the meter and recorder are items with icons,
  held as the generic kit); the lairs' dressing; the map table and the cage as objects.
- **Not built — 17 (recordings):** no CC0 recordings were fetched (`sources.json` untouched): creature voices are
  still the game's own samples pitched; no meter tick, tape hiss with a voice under it, lair drones, wings or water
  pulled.
- **Not built — 18 (clips):** none — the crouch at a clue, the glass to the eye, the brush and lift, the thing
  turned in the hands, the meter held out, the recorder to the ear, reading the verse, cutting the taken free,
  being dragged or pulled under, the client's sit and tell. The acts exist as waits, prompts and messages. (The
  creatures' crouch and lunge reuse their strike and lurk clips, slowed.)

### Phase 20 — checks (second pass, 2026-12-06)

- **Suites:** shared `cases.test.ts` 19/19 (new: the people, conclusions, each creature's own way, nights and S, the
  editor's case), `jobs.test.ts` 5/5; world-server `detective.test.ts` 2/2 (the verse and the freeing on short
  timers); client `case-math.test.ts` 7/7; `tsc` clean in the client and the world-server; biome on what was touched.
- **Seen live** (my own offline world :2667 with three town NPCs stood out as the server test does, the prod client
  rebuilt into `.next-prod10` on :3114; probe `apps/client/e2e/zz-det172b.mts`, runner
  `apps/world-server/zz-world172.mts`, both untracked) — a written case kept and **test-played**: nothing in the
  view till noticed, all five clues and the two trail stretches noticed in order and worked; the board with a
  conclusion, the join by hand (a card, "Join to another…", the other, the three readings); the witness asked in
  person, truth and doubt left unmarked, the lie owned up to; the theory closed; by night the Hollow out of its
  lair and walking; its grasp's crouch at 3.9 m and the blow; the verse stilling it 4.25 s after it was begun; the
  editor's panel with the weakness, second lair, trail chips and Test-play. Stills in `apps/client/design/plan172/`.
- **Not seen live:** a generated case (the offline world's stood-out NPCs have no home or work: the canvass, the
  crossed alibi, the matrix "what" on a conclusion, the plant called, the kind's own clue); the offer's three
  questions; a night passing and the new scene; the map table; the write-up (nothing was killed: no gun in the
  probe); the Moth's swoop, the Drowned in water, the blink; the creature's photograph; the tell's hiss, the commit
  and the cage by ear. The six-second freeing beside the living Hollow didn't complete in the probe's twelve
  seconds — it was on me, as meant; its completion is the server test's (200 ms).
- No full e2e, no memcheck run over a case's props and creature.

## Progress — what was left (third pass, 2026-12-06)

### Phase 9 (the rest) — what each does to whom it catches

- Shared `CAUGHT`; `creatureStep`'s prey carries `lit` (a torch on); `creatureShot(b, n, now)` stops it where it
  stands 120 ms when a round bites (`b.hs`: the hit-stop).
- **The Hollow**: its grasp, landed, drags them in to 1.3 m of it (the player put there, a `snap`); its voice from
  where it isn't — every 9 s while it's out and after someone, panned hard to a side (`case:fx` voice).
- **The Moth**: comes to a light carried from half as far again (`MOVES.moth.light`); torch out, it loses you beyond
  0.4 of its sight. Its swoop, landed: dust — the picture gone pale two seconds, clearing (`case:fx` dust, the lamp
  HUD's overlay).
- **The Drowned**: a blow landed on someone in water or within 3 m of it holds them under — kept where they are,
  4 hp every 0.7 s, six seconds, no blow meanwhile; Space or E six times kicks free (`case:mash`), as does a verse
  that stills it. Down while held is a fight lost.
- **The Shadowed** under half: a twin beside it that was never there — looks as it does, comes on as it does; a
  round through it, its weakness on the true one, its own blow (which does nothing) or twenty seconds undo it.
- **The beam**: its line lost before the shroud's bare, and the shroud's whole again.
- **Left:** the Shadowed puts no lamps out; the Hollow's stare doesn't stop a sprint; the Moth doesn't take the
  light out of the place or hunt by sound; the Drowned floods nothing and slicks no floor, its hold has no clip
  (the body stays as it stood, the screen dims); the pull isn't "from any water near you" before a blow — it's the
  blow that holds; UV cells don't drain; fire isn't a thrown arc; the wrong "who" changes nothing at the rescue.

### Phase 8 (the rest) — the approach

- `APPROACH` 60 / 40 / 20 m, `approachBand`, `approachSign` (one of the creature's own matrix signs a band, a
  different one each). The server's slow tick says it once a band going in (`case:fx` near): a line of what
  thickens ("The lamps along here are dead."), a radio's hiss thicker each band (`case-sound.ts` `hiss`), and at
  20 m, the taken not yet freed: someone heard inside.
- **Left:** the lair is still a spot dressed on open ground (phase 149's sticks, bulbs, ice hole, ash) — no cellar,
  culvert, boathouse or barn to go into; the signs are words and a sound, not lamps truly dead or insects gone from
  the picture; animals don't go quiet.

### Phase 4 (the rest) — the client, told

- Won, the client (not Vortex) can be told in person (E beside them): what they say is how it went — the taken
  home, the taken still out there, sure all the way, or long and unsure (`clientLast`); once (`run.told`).
- **Left:** alibis aren't checked against an NPC's real routine; a statement is still one question, one answer;
  nothing's paid or graded on the telling.

### Phases 5, 11 (the rest) — the board, the nights

- **Where** in a matrix case, when it takes two: the two that point there joined in a conclusion strung to it —
  loose, they're not enough. **Readings** are worded from the two cards' names (`readingText`), on the board and
  in the notebook.
- **A night of it shakes someone new**: a bystander not yet asked becomes a witness — saw it that night, and which
  way it went (true; found on the canvass). **The town talks**: three of its people say so where they stand the
  morning after (`TOWN_TALK`).
- **Tape where it struck again** (`case3d.ts` `layMore`): a ring of its own at each later scene.
- **Left:** who and weak take loose cards (one fact each: nothing to join); no map card; nobody new is *taken* on a
  later night; the town's talk is three lines said to whoever stands near; no tents at the later scenes beyond the
  clues' own.

### Phase 12 (the rest) — the scene by kind

- The first scene dressed by the case's kind (plain shapes, and the clue props once in): an ice hole by the lake,
  a nest that isn't a bird's, a run of fence with wool on the wire, lamps' glass, a patch of prints, a rag and a
  lantern dropped.
- **Left:** no lamps truly out along a street, no herd that won't leave a corner; the offer is still the card with
  its three questions — no talk at the desk, no Vortex on its screen; the phone's Jobs app shows no questions.

### Phase 1 (the rest) — in the hand, under the glass

- In the notebook a found thing with a model can be taken **in the hand** — turned with the mouse, the wheel
  nearer — and one the glass found put **under the glass**: a round, close view moved over it (`clue-peek.ts`
  `peek(canvas, prop, { hand | lens })`).
- **Left:** it's the notebook's (where there's a pointer), not at the scene with the glass to the eye; no focus
  pulled by leaning in; the brush isn't stroked with the mouse; the meter's needle and the tape aren't worked.

### Phase 14 (the rest) — the editor's case on the land

- While the editor's open the case being written is drawn where it'll be (`case3d.ts` `draft`, seen through
  things): the tape's ring at the scene, a yellow marker a clue (taller each, in order), the lair and the second
  lair ringed (red, violet), the trail's stretches joined to the lair (blue).
- **Left:** still placed by "Here" — no gizmo dragged, no clicks along the ground; a written case isn't a matrix
  case and has no plant; one witness, three claims; kept at once, not a God mode draft.

### Phases 16, 17, 18

- **18 (part, Blender):** `build_creatures.py` `EXTRA` clips — the Hollow's `crouch` (it stoops, both long arms out
  at you: the grasp's tell), the Moth's `crouch` (rearing, wings high and still) and `lunge` (the swoop: nose down,
  wings in a V, looping). The client plays them for those states (`creatureClip`), falling back to the strike where
  a model has none (the Drowned; the Shadowed isn't a model). `contact.py --sheet clip:frac,…` for stills.
- **Not built — 16:** the Shadowed's own model; the cage, map table, kit things and lairs as models
  (`person3d.ts`, where held things are drawn, is another session's work in progress).
- **17 (recordings, fetched with the user's word 2026-12-06):** twelve CC0 recordings from Freesound
  (`tools/sfx-detective-search.mjs` → `tools/sfx-detective.json`, cut into `public/sfx/detective`, credited in
  `public/sfx/CREDITS.md`), played by `case-sound.ts` `recorded` with what was synthesised before as the stand-in:
  the meter's tick and the recorder's tape when they find something, a radio's static on the approach with the
  lair's drone under the last band and a lamp's glass where lamps are the sign, wings in the moth's dust, held
  under, the Hollow's whisper from a side, dragged, the stamp on a committed theory, the cage's gate, a rope cut
  when the taken's free. **Left:** taken by title and length, none picked by ear; the creatures' own voices are
  still the game's samples pitched; no bed in the Mind Place; nothing heard in the game.
- **Not built — 18, the rest:** the detective's own acts (crouch at a clue, glass to the eye, brush, the verse
  read, cutting free, dragged, held under), the client's sit and tell.

### Phase 20 — checks (third pass, 2026-12-06)

- **Suites:** shared `cases.test.ts` 23/23 (new: the moth's light and the hit-stop, the approach, the client told,
  a night's new witness with the worded readings and "where" joined); world-server `detective.test.ts` 2/2; client
  `case-math.test.ts` 8/8; `tsc` clean in the client and the world-server; biome on what was touched.
- **Seen live** (offline world :2667 with seven homed NPCs, the prod client rebuilt into `.next-prod10`; probes
  `e2e/zz-det172c.mts`, `e2e/zz-det172d.mts`, untracked; stills in `apps/client/design/plan172/third`):
  - a **generated** case: the offer with its three questions as buttons, the case listing its client only and the
    places worth asking, the canvass (a witness, three bystanders, two with nothing), seven statements heard,
    seven clues noticed and worked with their tools, a night passed and it struck again;
  - the **editor's draft on the land** (ring, markers, trail's line) from above;
  - the **approach**: the three bands said going in — cold, residue, a voice, and someone heard inside at 20 m;
  - the Hollow's **voice from elsewhere** and its **grasp dragging** me in (`case:fx` voice, drag) — and, with the
    verse stilling it at 4.1 s, the taken **cut free in 6.0 s** (not seen in the second pass).
- **Not seen live:** the matrix "what" and "where" answered on conclusions in a generated case (the probe's sweep
  found two kinds of evidence, not enough), so no write-up, S, or client told; the thing in the hand and under the
  glass (the probe never opened the notebook's tab); the Moth's dust, the Drowned's hold, the Shadowed's twin; the
  new witness and the town's talk after a night; the tape at a later scene and the scene's dressing by kind; the
  new clips in the game (the one still of the grasp's tell is by night, too dark to read — the clips were looked at
  on Blender's contact sheets); nothing by ear.
- No full e2e, no memcheck over a case's props and creature.

### Phase 16 (part) — the Shadowed's own model (fourth, 2026-12-06)

- `build_creatures.py` `build_shadowed` / `shadowed_clips` → `public/life/creatures/shadowed.glb` (8.0k tris,
  334 KB): a man a little long in the arm and neck, the dark on him like a coat from the neck down, the skin ashen,
  the hands black, the eyes pale and ringed; the Hollow's set of clips at its own pace and its own **crouch**
  (coiled low, arms drawn back) and **lunge** (flat out, arms thrown ahead). A collar and cuffs were tried in
  vertex paint and dropped (a blotch at this mesh's fineness).
- The client draws it by default (`creatures.ts` `OWN_SHADOWED` — the user's choice, 2026-12-06); `?shadowed=old`
  gives the dressed person in the dark it was.
- **Seen live** (`e2e/zz-det172e.mts`, stills in `apps/client/design/plan172/fourth`): the model walking, in its
  crouch and its lunge by day on a test-played case; and the notebook's "In the hand" with a found thing in it,
  dragged round.
- **Left:** no clothes on it (a dark body, not an office worker's suit); no voice of its own; the twin, with the
  model on, is the model too (unchecked live); the other phase-16 models as before.

## Progress — what was left (fifth, 2026-12-06)

### Phase 9 — the second phases (5f6debe3)

- Each creature turns once, hurt past half (`CAUGHT` `stareR`/`stareCone`/`stareMs`, `floodR`, `darkR`; `case:fx`
  `stare`, `flood`, `dark`): the **Drowned floods its lair** (dark water come up over the low ground round it —
  `case3d.ts` `flood`), the **Lantern Moth takes the light** (the lamps near it gone from its reckoning, and it hunts
  by sound) and the **Hollow's stare stops a sprint** (looked at inside its cone, the walker's sprint is its jog for
  1.5 s — `walker.ts` `carrySpecOf`).
- The offer's three questions are in the phone's detective screen too.

### Phase 16 (part) — the lair as a place (140cf385)

- `tools/art/clues/build_clues.py`: four pieces in `clues.glb` (now 321 KB, 18.4k tris) — the nest's **hatch** (a
  curb, a lid thrown back), the Hollow's **cave mouth**, the Moth's **shut barn doors** (one off its latch, a dead
  lamp over them), the Drowned's **culvert** (a headwall, the pipe, black water standing in it).
- `case3d.ts` `DENS` / `layLair`: the creature's piece stood a little beyond the lair's spot from the scene, facing
  back at whoever comes, over the dressing plan 155 laid.

### Phase 17 (the rest) — their own voices (f6a4cf31)

- Four more slots through the same tools (`groan`, `shriek`, `gurgle`, `breath` — CC0, Freesound, credited in
  `public/sfx/CREDITS.md`): the Hollow's wood groaning (wind-up, death, coming out), the Moth's shriek (hurt, death),
  the Drowned's throat (near, death) and — it had none — the **Shadowed's breath** (every event). `case-sound.ts`
  `OWN` plays them first; the pitched game recordings stay as stand-ins when a file's missing.

### Checks (fifth)

- shared 23, client case-math 8, world-server detective 2 green; `tsc` clean in the client and the world-server;
  biome on the touched files. No test of the second phases' rules on the server beyond what those suites hold.
- **Seen live** (offline world :2667, prod build :3114, `e2e/zz-det172f.mts`, stills in
  `apps/client/design/plan172/fifth`): the Hollow's cave at a lair found by playing a written case through, the
  creature out in front of it; the barn, the culvert and the hatch on the same spot — those three shown on the
  client's own copy of the case (the probe's sweep doesn't solve the other kinds' cases).
- **Not seen live:** the flood, the dark, the stare; the phone's offer questions; nothing by ear — the new voices
  were taken by their titles and lengths, like the first twelve.
- **Left:** the lair pieces have no collision and no inside (the barn is its doors and frame standing alone, the
  culvert a headwall with no bank behind it); a lair to walk into; the cage, the map table and the kit as models;
  the detective's own clips; lamps truly put out round the Moth (the view's, another's work in hand); the alibi
  against the real routine, claims one by one; a gizmo in the editor; the matrix and the plant in written cases;
  the offer as a talk at the desk; everything in the earlier passes' "not seen live".

## Progress — what was left (sixth, 2026-12-06)

Built on the user's "do everything that's still left". Commits 81cd5a35 … (not pushed).

- **The lairs as places** — `build_clues.py`: the barn is a barn (plank walls, a tin roof, one door barred, the
  other swung out: 4.4 × 5 m, a floor within), the cave has a hollow two strides deep behind its mouth, the culvert
  sits in a heaped bank between wing walls (`clues.glb` 393 KB, 23.4k tris). `case3d.ts` `DENS.walls`: each piece's
  walls put in the **client's physics** (`tp.physics.carWorld.setStatic("case:lair", …, "wall")`, re-put if Jolt
  loads late, removed with the lair) — the server takes moves as sent, so nothing of it is there.
- **Lamps truly out** — `world/lamps-out.ts`: areas with no street lamp lit, read by the lamps' real lights
  (`tp/parts/sun.ts`) and their glow cards (`grounds3d.ts` `faceCards`): 16 m round each dead-lamp clue of my case
  (`kind: "lamp"`, the bulb prop, `ev: "lamps"`), and 30 m round the Moth once it's taken the light (`case:fx`
  `dark` → `hud.caseDark`). The posts' heads are merged geometry: their glass still looks lit by night.
- **Written cases as the matrix** — `WrittenCase.matrix`, `.plant`; `writtenEvidence(kind)`: clues 2 and 3 become
  two of the creature's kinds of evidence (those read without the meter or the recorder first), "what" wants them
  joined; the false trace a kind that isn't its own, its innocent cause 1.8 m off. The editor: a tick box naming the
  kinds, "False trace here"; a warning for a matrix with nothing to call; the draft shows it (violet).
- **The editor places with the mouse** — "On the land…" beside every "Here": the panel steps aside, a click on the
  land (`tp.landUnder`) puts it; the trail's stretches click by click till Esc. No dragged gizmo.
- **The alibi against the routine** — `CaseWorld.people[].shift` (the server's: the cast's shift hours), `Person.shift`,
  `routineProof(npc)`: a liar whose shift ends by ten (in neither other shape) "worked late — past midnight"; what
  proves it is their own routine, offered as a proof in the notebook wherever the profile says "usually at … till …".
- **Claim by claim** — `Statement.claims` / `.false`: that account is three claims; calling the lie points at one
  (`case:judge` `claim`) — the right proof on the wrong claim isn't right. Only that shape is told so.
- **The offer as a talk** — `CaseTalk.tsx` (panel `case-talk`): E at the client opens it — what they say, the three
  things asked and answered in a log, "I'll take the case" / "I can't take it" / "Let me think". The card and the
  phone still answer it.
- **Models** — the agency's **cage** and the **map table** as furniture (`fam/police.ts`, both sides) set in the
  HQ's map (`maps/studio.ts`: behind the reception; the Tracking Room); the **meter** and the **recorder** in the
  hand (`art/pets3d.ts` `toyMesh`).
- **Phase 18, the detective's own acts** — `Player.act` set by the server, posed in `chars/anim/acts.ts` `jobAct`
  (lengths in shared `JOB_ACT_MS`): `case-look` (bent to a clue as it's read), `case-dust` (the brush's strokes),
  `case-rhyme` (the page up, the palm out), `case-free` (knelt, sawing at the ropes).

### Checks (sixth)

- shared cases 24 (written matrix cases of all four creatures; the routine's proof, claim by claim), client
  case-math 8, world-server detective 2, the shared map/catalog suites 17, the client's furniture models 19 —
  green; `tsc` clean in the client and the world-server; biome on the touched files.
- **Seen live** (offline world :2667, prod build :3114, `e2e/zz-det172f.mts`, stills in
  `apps/client/design/plan172/sixth`): the barn at the Moth's lair on a case played through, the Moth before it;
  its walls in the physics and a walker stopped at them (9 s of walking ends 0.35 m short of its front); the cage in
  the lobby and the map table in the Tracking Room; the talk's panel on a made-up offer, a question asked and
  answered; the editor's matrix box and its eight "On the land…" buttons present.
- **Not seen live:** the cave's and the culvert's new shapes and the barn's inside in the game; lamps out (the
  probe's scene has no street lamp near); a written matrix case played; a click actually placing a point; the
  routine lie and its claims in the notebook (needs NPCs with shifts — the probe's have none); the four acts on a
  body; the meter and the recorder in a hand (they go in as a toy does: no grip pose of their own); nothing by ear.
- **Left:** an existing world keeps its own HQ objects — the cage and the map table are in the map's defaults, an
  admin places them in a world already made (both buildable); the kit's two models have no rest pose (that's
  `person3d.ts`, in another's hands); the lairs' walls aren't on the server; no dragged gizmo; claims only on the
  routine's lie; the detective's acts are procedural poses, not Blender clips; and the earlier passes' "not seen
  live" (the flood, the stare, the dust, the hold, the twin, a generated case's write-up and S).

## Progress — the limits of the sixth (seventh, 2026-12-06)

- **The cage and the map table in a world already made** — `WorldRoom.ts` `LATE_PIECES`: at boot, a saved
  structure without them takes them from the map's defaults (where no object of the kind is and the spot's free) and
  saves them. *A piece an admin deletes comes back at the next boot.*
- **The lairs' walls on the server** — shared `case-den.ts` (`DENS`, `denAt`): one den for the client's picture and
  both physics; the server's `spawn` sets `case:lair:<id>` in `physicsOf(room)`, `unspawn` takes it out.
- **A lamp put out is dark itself** — `grounds3d.ts` remembers each lamp's stretch of the merged head and pool
  meshes (`lampSpans`) and blacks those vertices (`lampsDark`), restored when the dark ends.
- **The meter and the recorder held as tools** — `tools3d.ts` (their models), `builder-poses.ts` (rest poses, never
  swung), one line of `person3d.ts` (`isToolHeld`); the toy versions gone from `pets3d.ts`.
- **The editor's points dragged** — "Drag on the land…": every marker of the draft a handle (scene, both lairs,
  clues, the false trace, the trail's stretches); the nearest within reach (wider from God mode's height) follows
  the pointer over the land, Esc back to the panel.
- **The acts on captured bodies** — `acts137.ts` `caseOver`: the trunk, the head and the hips' drop from the pack's
  captures (26's pick-up bend for the look and the dusting, 100STYLE's proud stand for the verse, its crouch for the
  ropes), the hands still the code's targets; `motion.ts` lets a together act lower the hips. *Not hand-keyed in
  Blender: people have no such pipeline here (only the skate has) — captures are how every other act is made.*

### Checks (seventh)

- shared cases 24, world-server detective 2, client case-math 8 + furniture 19, acts137 4 — green; `tsc` clean in
  the client and the world-server; biome on the touched files.
- **Seen live** (offline world :2667, prod build :3114, `e2e/zz-det172g.mts`, `zz-det172h.mts`, stills in
  `apps/client/design/plan172/limits`): a marker dragged — the scene from 150, −300 to exactly where it was let go
  (146, −297), the banner naming it, Esc back in the panel; by night on Main Street the lamps within the dark with
  head, glow and pool all black beside lit ones, back on when the dark ends; the meter and the recorder in the hand;
  the four acts on a body (dusting and the ropes with the knees bent, the verse with the palm out).
- **Not seen live:** the pieces laid into a saved world (the offline world is always fresh) and the server's lair
  walls (covered by nothing but the type check); the look's quicker bend (shot before it was retimed — it barely
  bent); a real Moth fight putting the lamps out (the dark was set on my own copy); nothing by ear.
- **Left:** the meter's grip is the tools' two-handed one, low before the body — no one-handed read-out pose; the
  acts' hands and fingers are still code; the crouch at the ropes isn't a kneel (the knees don't reach the ground);
  the bench (`/dev/anim`, "detective: …") shows them only on a dev client.

## Progress — seen live, then the quality below it (eighth, 2026-12-06)

**Seen live** (offline world :2667 restarted per run — a probe that leaves it at night sends the town home, and the
witness with it; prod builds :3114; `e2e/zz-det172i.mts` per creature, `zz-det172g/h.mts`; stills in
`apps/client/design/plan172/limits2`, `limits3`):

- **A saved world takes the late pieces** — a world file as one saved before them (`zz-mkworld172.mts`), booted
  offline on :2668 and joined: `[world] laid tr-map-table … lobby-cage`, both in the state; the same file with the
  structure's `laid` note and no pieces: nothing laid.
- **The lairs' walls on the server** — `case:lair:test-2` in the server's physics as the creature comes out, gone
  when it's gone (the world probe's log), for the barn, the culvert and the cave; the hatch has none.
- **A real Moth fight puts the lamps out** — a written case with both lairs on Main Street, played to "found", by
  night, rounds put in it under a flare: under half the server's `dark` comes, the torch goes off, the lamps round it
  are black (head, glow, pool) beside lit ones further on, and lit again when the dark's cleared.
- **The other second phases** — the Drowned's flood (and its hold, twice, before it), the Shadowed's twin (two
  creatures in the state, then one), the Hollow's stare and drag.
- **The culvert and the cave in the game**, the Drowned before its pipe.
- **A written matrix case played to the end** (the Drowned's: prints and insects found with the kit and the glass,
  joined as one thing's doing → "what"; the trail's bearing crossed with the witness's owned-up lie → "where"; the
  false trace found) — stage "found", the creature out.
- **The notebook's claims** — on my own copy of an account told in claims: three claims, "Their routine: …" among
  the proofs.
- **The acts again** — the look and the dusting bent at the waist, the ropes on a knee; the meter and the recorder
  each in one hand before the chest.

**Found by looking, fixed:**

- **The taken lay 4–5 m up in the air** at a lair in a hollow (land below zero): the client drew a put-down NPC at
  `max(ground, z)` and a z of 0 is "not said" — `controller.ts`: z 0 is the land. Any NPC put down on low land had
  it, till they walked.
- **The look and the dusting leant back instead of bending** — `caseOver` took the capture's "lowest" by the hips'
  drop; 26's pick-up bends at the waist, its hips hardly move: found by the spine's pitch now.
- **The picked claim wasn't lit** in the notebook (the strings' style has no "on").

**The quality below it:**

- **The ropes cut on the knees** — `case-free` joins the view's kneel (`person3d.ts`, with the law's and the
  criminal's knelt work); no capture under it.
- **The meter read in one hand** before the chest, its probe ahead (`builder-poses.ts`).
- **Fingers** — the brush pinched between the thumb and the first finger, the page held by its edge, the palm flat.
- **A late piece taken away stays away** — `Structure.laid`: offered to a saved world once; a new world has them
  from the start.

### Checks (eighth)

- shared cases 24, world-server detective 2, client case-math 8 + furniture 19 + acts137 4 — green; `tsc` clean in
  the client and the world-server; biome on the touched files.
- **Not seen live:** the routine's lie in a *generated* case (its witnesses come only with canvassing — the probe
  never reached one; the rule is the shared test's, the screen was seen on a made-up account); the plant's cause
  found (noticed, not worked: the probe's tools); the hatch and the barn's inside; the late pieces saved through the
  API (offline saves nothing); the lit claim (fixed after the last build); nothing by ear.
- **Left:** the acts' feet take a half step under the bend (the hips' shift solved by the legs); hands and fingers
  are shapes, not captures — as every act's here.

## The hands, and the plan closed (ninth, 2026-12-06)

- **The acts' hands turned and shaped** (`acts.ts`, `jobAct`): each of the eight hands given its palm and its
  fingers' line, its shape from the hand library — the look's hand on the thigh, the brush pinched and the page held
  flat under it, the verse on an open palm with the notebook shut in the other, a fist on the knife and on the rope.
- **The kneel floated** — found on the close stills: `kneelPose` (`moves.ts`) was keyed for the old legs, its knee
  and front foot some 15 cm over the ground on today's. Set by the legs' own lengths and measured on the bones in the
  world: the back knee 5.5 cm up (its own radius), the front foot flat, the back toes tucked and out of the ground.
  The law's kneel and the criminal's knelt work stand on it too.
- Checks: client chars + feel + motion + acts137 + case-math 41 green, `tsc` clean, biome on the two files. Seen
  live on a prod build in an offline world (close stills, `design/plan172/hands…`).
- **Left, as they are:** fingers are library shapes, not captures; the acts' half step under the bend; on snow the
  drawn surface sits a little under the land, a knelt knee reads a finger above it; the not-seen-live of the eighth.

## What the ninth left, put right (tenth, 2026-12-06)

Measured on the bones in the world (a probe reads each leg bone's height over its own land), not judged from stills.

- **Bent to a clue, she hung in the air** — the look and the dusting took the capture's hips over today's legs: the
  feet 10 cm off the ground and 28 cm back (the ninth's "half step" was this). Now `caseOver` gives the hips' turn
  and place and says `pin`; the motion solves her legs again to the feet she stood on — on her own body where the
  new runtime has her (`mocap.ts` `pinOnModel`, the life legs' own hips), else the rig's (`blendLegs`). The feet
  move 0–2 mm and stay at their height on the land. The verse leaves the hips and the legs alone.
- **The kneel on the land** — the pose is a flat floor's: `person3d.ts` sets the knee on the ground under it and
  solves the front leg for its foot on the ground under that (near, as the standing feet's). Knee 5.7 cm over its
  own land (its radius), the front ankle 9.7 (flat). From a camera lying on the snow: both on it. The ninth's "a
  finger above the snow" was the stills' angle.
- **Hands** — the look's left hand on the knee (it hung inside the thigh), the verse's page held nearly flat (the
  fingers behind it, the thumb across: it was a claw). Every hand of the four acts shot from its own wrist.
- **Another claim is a second try** — `judge` took a second claim under the same proof for "same": a wrong claim
  called with their routine could never be put right. `Judged.claim`; the shared test presses again.
- **Seen live now:** the routine's lie in a *generated* case (the probe's folk given day shifts; the town
  canvassed, the account in three claims, a wrong one, then the right one: "Lie · right" and the owning-up); the
  plant's cause found and joined (c6 + c7, explained away) on a written matrix case; the hatch; the barn's room from
  inside; the lit claim. The laid list through the API: a Pest test on in-memory sqlite.
- **By ear, still not** — no one here hears. The 31 recordings measured instead: peaks −1.9 … −4.1 dB, none starts
  on silence, lengths as their slots want; two meter takes are bursts of three or four ticks.
- Checks: shared cases 24, world-server detective 2, client chars/feel/motion/acts137/case-math/graph 67, API
  structure 1 — green; `tsc` clean in the client and the world-server; biome on the touched files.
- **Left:** fingers are the hand library's shapes (the captures have no fingers); the barn's room is bare; the live
  cloth's sleeve rumples at the armpit under a raised arm or a deep bend (plan 135's, every act's); the acts' props
  weren't in the hands on these stills (the probe sets the act alone).

**Plan 172 is closed.**
