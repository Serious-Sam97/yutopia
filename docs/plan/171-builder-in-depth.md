# Plan 171 — Construtor, in depth

Asked 2026-12-05:

> De uma olhada nos jobs que temos, acredito que sao 4 ou 5. Vamos criar um plano para cada um melhorando, otimizando
> TUDO, dando mais detalhes, melhorando as mecanicas! O goal here é melhorar e detalhar a experiencia que temos, todos
> estao muito rasos. Quando digo razo falo nos detalhes das coisas, jogabilidade das mecanicas etc... o que temos hoje
> deve ficar BOM

One plan a job: 168 Transport, 169 Polícia, 170 Criminoso, **171 Construtor**, 172 Detetive (167: the jobs' places in
God mode, apart). Decided for all five (2026-12-05): **what's shallow is remade** (a mechanic redesigned whole, with
its art, sound and motion — no systems around the jobs); **sounds are CC0 recordings** listed in `sources.json` (plan
75); **each act gets its own clip** (CC0 mocap where there is one — the swings' CMU takes, never fetched — Blender
where there isn't, hands on the tools); **five ranks stay**, each opening something; nothing costs (every cost an
Economy setting, off); **the five are built straight through, 168 → 172**, a commit a phase, stills at the end.

Status: **planned 2026-12-05; forks decided 2026-12-05, one by one — all recommended** (F1a … F10a, below).

## Where we are, from the code (audit 2026-12-05)

`SH` = shared `builder.ts`, `SV` = world-server `features/builder.ts`, `CL` = client `world/builder.ts`, `MATH` =
`world/builder-math.ts`, `B3` = `tp/builder3d.ts`, `POSE` = `tp/builder-poses.ts`, `TR` = `features/transport.ts`.

- **Felling is holding a button.** A swing every 650 ms (SH:47–49) at the nearest tree within ±80° (MATH:147–170);
  a pine is 8–13 swings, 5–8 s (SH:60–63). No aim, no timing, no notch on the trunk, the tree doesn't shake. The
  fall is "away from me" ±0.25 rad (SV:725–734), a keyframed 2.2 s turn, not physics; it hurts players under it
  (40 HP) and nothing else — not cars, fences, NPCs, animals. The trunk lies 2.5 s, shrinks away, and logs appear
  (SV:779–783): no limbing, no bucking.
- **Anyone fells anything**: no duty or hire check, no protected trees — the town's too (SV:697–713).
- **Logs are Drops**, not bodies: no rolling, no stacking, gone in 45 min (TR:177), not saved. The yard's log pile
  and timber stack are dressing (B3:230–268).
- **Hauling is upside down**: a pickup holds 2 logs or 12 planks; a pocket holds 20 planks, sixteen pockets.
- **The saw is an E and 4 s** (SV:837–850): the log vanishes, six planks land in the pack wherever you've walked
  to. A lorry's 13 logs take 12 s. One wood, six planks a log.
- **A house is under a minute.** 12–13 pieces, 2–5 blows each at rank 1 (SH:300–310): a 9 m wall is three blows;
  the ghost grows and the real piece pops in whole. The target is the nearest ready piece within 3.2 m, not what you
  look at (MATH:93–116); chips and sound play at the piece's middle (CL:359). The roof is one piece hammered from
  the floor below (reach +2 m, a 2D distance: SV:1342, 1364). The scaffold is drawn, not solid. No foundation, no
  material carried to the piece — 35% of a piece's planks leave the pile at its first nail (SV:1379–1392). Bricks
  and glass are "the foreman's tab": never fetched.
- **The sledge is three swings** for anything (SH:316). Debris is a private client Jolt world on a flat plane
  (B3:752–764): hits nothing, synced to nobody, gone in 8 s.
- **Three plots on a six-hour cycle** (Builders' Row; SH:504, SV:1042): built, there's nothing for hours. Two
  blueprint generators. One hammer a contract (`c.by`, SV:1171). Pay by piece count; no inspection, no deadline.
- **The crew** is two NPCs teleported beside the next piece at ground level, silent (SV:1634–1676).
- **Regrowth**: a stump two days, a sapling the third, then the whole tree pops back (SH:141–159).
- **On your own lot with costs on** a piece is a timer bar with the avatar idle (build/costs.ts:244–260).
- **Ranks**: "fell trees faster" four times (jobs.ts:157–163); rank 2's text is wrong (it gates *taking* posted
  jobs: SH:513).
- **Stand-ins and breaks**: no builder recording at all (cars', water's and steps' samples: B3:104–113; creak,
  whoosh and saw synthesized); hammer and sledge share one arc (POSE:42–50); the hard hats Rui and the crew are
  given don't exist (SV:492, 1657); off duty a finished contract pays nothing and says "Contract done" (SV:1126);
  the client roots you 950 ms even when refused (CL:344); bundles over-fill a pile and the rest vanishes
  (SV:1296); `grounds-town.test` red on the yard's chunks. No e2e ever run.

## What we take from the games

- **The Forest / Sons of the Forest**: the wedge that grows where you cut, the log on the shoulder, the log sled,
  building by placing each log.
- **Valheim**: a tree that falls where the cut sends it and kills what's under it.
- **Medieval Dynasty / House Flipper**: a wall raised in steps — frame, boards, finish.
- **Red Dead Redemption 2**: hammering to a rhythm.
- **Lumberjack's Dynasty**: a sawmill you run.

## The idea

1. **A tree is felled by where you cut it** (F1a): aimed, timed swings; a face cut and a back cut; the notch seen;
   a fall on physics that breaks what it meets; then the trunk limbed and bucked by hand.
2. **Wood is heavy and real** (F2a): logs roll, stack and are thrown down; a cart; two to a big one; planks in
   bundles in the hands and on beds, never in pockets; the yard's piles are its stock.
3. **The saw is run** (F3a): the log on the carriage, the motor, the feed by your hand; three woods.
4. **A house is built** (F4a): footing, frame by bay, boards or courses, the finish; rafters, sheathing and
   covering from a scaffold you climb; material carried to the piece; each nail where you stand, to a rhythm;
   ten to fifteen minutes, and Rui looks it over.
5. **Everything the site needs is fetched** (F5a) — or ordered and brought by a Transport driver.
6. **Taking down is work too** (F6a): by material, in courses, with rubble to clear.
7. **There's always a site, and room on it** (F7a); **the woods are managed** (F8a).

## Forks (decided 2026-12-05)

| # | Question | Pick |
|---|---|---|
| F1 | Felling | **a** aimed, timed swings; the notch sets the fall; the fall on physics; limb and buck by hand |
| F2 | Logs and planks | **a** logs Jolt bodies, a log cart, two-person carry; planks out of the pockets — bundles in hands and beds; the yard's piles real stock |
| F3 | The sawmill | **a** by hand: carriage, clamp, motor, feed; planks stacked and tied; three woods |
| F4 | Building | **a** 10–15 min a house, in stages; a climbable scaffold; material carried; aimed nails with rhythm; Rui inspects |
| F5 | Bricks and glass | **a** fetched (Hardware, by pickup or truck) or ordered as a Transport load; a stock board |
| F6 | Demolition | **a** by material and size, in courses; walls that fall on you; the server's rubble, salvaged and carted off |
| F7 | Work | **a** more plots, a blueprint library (houses, sheds, fences, repairs, extensions), God mode sites; several hammers a contract; a crew that walks, carries and works |
| F8 | The woods | **a** town, lot and park trees protected (felling one is a crime); marked stands; regrowth in stages; planting, grubbing stumps |
| F9 | Your own lot, costs on | **a** ghosts hammered in the world by the same stages; costs off, nothing changes |
| F10 | Ranks | **a** tools and kinds of site (below) |

## Guardrails

- **Trees aren't objects**: the cut set lives in shared `grounds.ts` (`setCutTrees`, reason "cuts") and rides with
  every worker's asks (`landCuts`, the client's land-pool) — a notch, a lying trunk and a stage of regrowth are
  the server's small records beside it, not new objects a tree.
- **Player is at 64/64 fields**; what's carried stays in `held` codes; a log's `from: ["transport"]` kept
  (`isLoadHeld`).
- **The server judges**: where the cut is, when a blow lands (the gaps between blows: SV:1372), what's been
  carried to a piece; a fall's line and what it hits are the server's (the client's Jolt draws it).
- **Jolt bodies are few and sleep**: logs sleep when still; a site's rubble is capped (40 a site) and merges to
  piles (`jolt-wrapper-cache`; the frame budget: plan 161). `mAllowSleeping = false` only on a moving bed's.
- **The Sims build mode is untouched with costs off** (the default). `house.ts`'s pieces are the same pieces:
  stages are how a ghost fills, not new structure.
- **Costs stay Economy settings, off**; admins build free (test costs with a member token).
- **New items and wardrobe things** (hard hat, wedge, cant hook, bundles, bricks' pallet) go into `apps/api`
  `Survivor::STACKS` and `HELD` where held.
- **Hashes**: more plots and marked stands move Grounds; the yard's chunks allowed in `grounds-town` (the red test
  fixed, not re-pinned blind).
- **The woods at night down people** (the dark): live checks by day.

## The phases

0. **What breaks.** Hard hats exist (a wardrobe accessory; Rui, the crew, a builder on duty); off duty says why
   nothing's paid; the refused blow doesn't root (CL:344); a pile takes only what it needs (SV:1296); rank 2's
   text; `HAMMER_ROOT`'s comment; the yard's chunks in `grounds-town.test`; who may fell and where (F8a: on duty
   in a stand — else it's `damage`, a crime).
1. **The swing** (F1a). The axe lands where the crosshair is on the trunk: height and side. A swing is wound and
   let go (hold to draw back, release — power by the draw, 0.4–0.9 s; a rhythm of clean hits bites deeper: +25%
   on a third in time); a glancing blow (off the notch, bad angle) bites little and jars the hands. The trunk
   takes a **notch** where you hit (a wedge cut in the model, growing: three depths a side), chips by the wood,
   the crown shudders, snow or needles fall, a creak past 70%.
2. **The fall** (F1a). A face cut a third through sets the line; the back cut opposite brings it down along it; a
   poor or one-sided cut and it goes where its lean and the wind say (shown by a hung plumb line on the HUD while
   you look up it, not a painted arrow). "Timber!" (a key, heard 40 m — the crew's and NPCs' cue to clear). The
   trunk falls on Jolt: it hits cars (dents: plan 94), fences, sheds, people, NPCs, animals; **hangs up** in
   another crown (to be cut again or pulled with a truck); barber-chairs on a back cut with no face (a kick at the
   feller). It lies solid till worked.
3. **Limb and buck** (F1a). The lying trunk: branches off along it (a swing each cluster — they pile as brush,
   cleared or left); then bucked — the cuts marked at log length as you walk it, a few swings each (or the bucksaw
   at the yard's rank: two-handed, faster, quieter); each cut frees a log that rolls. Pine 3–5 logs, birch 2–4,
   dead 1–3 as now; the top is firewood (brush).
4. **Logs** (F2a). Jolt bodies (asleep when still), the server's, saved with the world: roll on slopes, stack in
   cribs, slide off a careless bed. Carried on the shoulder (lifted from the knees, thrown down — a thud, a roll);
   a big butt log (pine, the first cut) takes two people or the cart. **The log cart** (two wheels, a pull bar:
   Blender; 4–5 logs, by hand or hitched to a pickup). **The cant hook** rolls a log on the ground. Beds by their
   measure (plan 159's `beds.ts`): a pickup 5, the box truck 12, the trailer 30, strapped (plan 168's straps).
5. **The saw** (F3a). The mill's shed opened; the carriage on rails before the blade. Roll a log onto it (the cant
   hook), dog it down (a lever), start the motor (a pull, it catches, runs up), and feed with the lever: the pace
   is yours — too fast and the blade binds and stalls (back off, clear, start again; a burnt plank), steady and
   each pass drops a plank on the outfeed; turn the log (the slab side down) between passes. Yield by pace and by
   log: 4–8 planks. **Three woods**: pine (framing: the bills' bulk), birch (finish: floors, doors, trim), dead
   wood (short stuff and stakes: fences, footings' forms). Planks stacked on the outfeed and tied in bundles (12);
   sawdust that piles; the blade's guard and a stop: a hand at the blade hurts. One log at a time on the saw; a
   second mill bench at rank.
6. **Planks and the yard's stock** (F2a). Planks leave the pockets (the inventory refuses them; what's carried
   today becomes bundles at the yard): a bundle on the shoulder (12), two on the cart, beds by measure (a pickup 8
   bundles). **The yard's piles are the stock**: logs by wood, bundles by wood, bricks' pallets, glass crates —
   drawn from the counts, on a board by Rui's door; selling adds, a site's order takes.
7. **The site and its stages** (F4a). A contract's site: fence, gate, sign, the plan on a board (the stages ticked
   as they're done), piles where material is set down. `planPieces` grows stages:
   - **footing**: stakes and string (four corners set — a line that pulls true), the trench dug (a spade: a few
     digs a metre), forms, the sill laid;
   - **floor**: joists, then boards;
   - **walls**, a bay (≈1.2 m) at a time: the frame stood (studs, plates), then boards or brick courses (each
     course laid along the line), then the finish (cladding, paint by the blueprint's look);
   - **openings**: the frame, then the door hung or the pane set (glass: carried flat, set with care);
   - **roof**: rafters, sheathing, covering (shingles in rows);
   - **the finish inside**: the furniture brought in by the lot (a van's load from the depot: plan 168).
   A stage's ghost shows what it wants; the real mesh is revealed stage by stage (the piece's own geometry clipped,
   no new models a stage).
8. **Material to the piece** (F4a). A stage takes what it's built of, carried from the site's pile to it (a bundle
   on the shoulder serves a bay; a hod of bricks; a pane) and set down by it — the server counts it. Short, and
   the ghost says of what.
9. **The nail** (F4a). The hammer drives the nail under the crosshair, where you stand: nails are spots on the
   stage (every stud, every board's end); walk the wall. A nail is **set** (a tap) and **driven** (two or three
   blows): in time (the swing's own beat, heard) it sinks in two; off the beat it bends (pulled with the claw, a
   blow lost) — the count of bent nails is Rui's to find. Chips, sound and the blow's jar are at the nail. The
   crouch for a floor, the reach for a top plate, overhead for a rafter: their own clips.
10. **The scaffold and height** (F4a). The scaffold is solid and climbed (ladders, decks, a rail): put up by the
    stage that needs it (frames carried and pinned — a short stage of its own), the upper walls and the roof
    worked from it and from the rafters; a fall hurts by height; material hoisted (a rope and pulley: a bundle
    up). No reach through a floor (the server's distance is 3D).
11. **The inspection and the pay** (F4a). Done, Rui walks it (a real round, a level on a wall, a kick at the
    sill): bent nails left, waste (material brought and not used), true lines (the stakes), time against the
    blueprint's — a grade A–D; pay = the contract's × the grade (D still pays 60%), said line by line on the card.
    The resident moves in from the cast (a real NPC, a home there), with a word by the grade.
12. **Bricks, glass and the order** (F5a). Hardware's yard door hands out pallets of brick (a forklift's, or 40 by
    hand in a hod) and crates of glass (fragile: plan 168's rule); taken by pickup or truck. Or **ordered**: from
    the site's board a load is put on Transport's (bricks, glass, planks from the yard) — a driver on duty brings
    it and is paid as any load; nobody takes it in 5 min and the yard's own truck does (an NPC driver, plan 143).
13. **Demolition** (F6a). The sledge by what it hits: a plank wall comes off board by board (a pry bar is quicker
    and saves the boards), a brick wall course by course from the top (or undercut: it drops as one — on you, if
    you stand there), glass shatters (shards hurt), a roof stripped from above before its walls. Dust that hangs.
    **Rubble is the server's**: brick, broken board, glass — on the ground, piled (capped, merged); the good
    boards and bricks picked out (salvage: 30–60% by how gently), the rest shovelled into the skip (a barrow to
    it) and the skip hauled off (a truck's hook — a load); the contract closes on a clean plot.
14. **Work to take** (F7a). Builders' Row grows (eight plots: Grounds), plus sites God mode puts down (a plot
    marked "to build": any blueprint). **The library** (`blueprints.ts`): a dozen hand-made — two cottages, a
    two-storey, a bungalow, a barn, a workshop, a garden shed, a garage, a porch or an extension onto a standing
    house, a fence run, a roof repair, a wall repair after a crash — each with its bill and its time. Houses stand
    two days, not six hours; small jobs fill the board between (a fence down on the farm lane, a shed for the
    depot): never empty. Residents' posted jobs as now.
15. **Many hammers, and the crew** (F7a). A contract's `by` is its members: taken by one, joined at the site's
    board (to four); every nail, carry and cut counted to who did it; the pay split by the count, the grade
    shared. **The crew** (two cast NPCs, by day): walk the site, carry from the pile to the stage you're on, hold
    a stud while you nail it, hammer the next bay at half your pace, climb the scaffold; lines (the weather, your
    nails, lunch at noon by the brazier). The Master's orders: "carry", "frame that wall", "clear rubble".
16. **Your own lot, costs on** (F9a). A piece placed in build mode is a staged ghost in the world, built as
    phases 7–10 by you, friends or the hired crew; a "skip the work" price beside it (an Economy setting). Costs
    off: build mode as it is.
17. **The woods** (F8a). **Stands** marked in Grounds (the woods behind the yard, by Long Pine Road: a blaze on
    the trunks, a sign): felling is there, on duty. A town, lot, park or roadside tree is protected — its felling
    is `damage` (plan 169's crimes), the wood no good to the yard. **Regrowth in stages** over six days (stump →
    shoot → sapling → young tree → grown: scales, not a pop). **Planting**: saplings from the yard set in a cut
    stand (a spade, an act) grow two days sooner; **stumps grubbed** (the axe and the bar) free the spot. Rui's
    board shows each stand's state; a stand cut bare closes till it's planted.
18. **Ranks** (F10a). **Labourer / Servente**: axe, hammer, the log cart, small sites (fences, sheds).
    **Carpenter / Carpinteiro**: the saw, the bucksaw, one-storey houses. **Mason / Pedreiro**: sledge and pry
    bar, brick and glass, demolitions, two storeys. **Master / Mestre**: residents' contracts, orders to the crew,
    the second mill bench. **Contractor / Empreiteiro**: more than one site at a time, the big blueprints (the
    barn, the workshop). Speed with rank goes (skill does it); no `""`, no line twice.
19. **Things** (Blender, `tools/art/builder`): the axe's notch stages on each tree look, limbs and brush, the log
    (three woods, butt and top), the cart, cant hook, bucksaw; the mill (carriage, dogs, blade, guard, motor,
    outfeed), bundles, sawdust; stakes and string, spade, forms; studs, courses, rafters, shingles as the stages'
    clips; scaffold frames, ladder, pulley; hod, pane; pry bar, barrow, skip; the hard hat; the site's board.
20. **Sound** (CC0, `sources.json`): an axe in green wood and in dead, a glance; the creak, the crack, the fall
    through branches, the ground hit; a log dropped, rolled, stacked; the mill — motor start, run, the blade in
    the cut, a bind, a plank dropped; hammer on a nail (set, driven, the last flush blow, a bend), on wood; brick
    on mortar, a trowel; glass set, glass broken; the sledge on board, on brick; rubble shovelled; a spade in
    earth; the pulley.
21. **Motion** (clips): the axe's draw and swing (level, low, the back cut), limbing along a trunk, bucking; the
    lift to the shoulder and the throw; the cart; the cant hook; the saw's lever and the turn of the log; the tap
    and the drive at three heights; the stud held; laying a course; setting a pane; the climb; the sledge
    two-handed, the pry; the shovel, the barrow; the spade's planting; Rui's round.
22. **What you're told.** A mark where the axe will land and the notch's depth; the plumb line; the stage and what
    it wants; the nail under the crosshair, the beat; the site board's ticks; the stock board; the card: stages,
    bent nails, waste, time, the grade, each member's share.
23. **Checks.** Shared (the fall's line from the cuts; a hung tree; yield by pace; `planPieces`' stages in order
    for every blueprint in the library; the grade). World-server (a notch one side → the fall that side; a fall
    onto a car dents it; logs saved and loaded; the saw: a bind, a yield; planks refused by the pockets; a stage
    refused without its material by it; a nail off the beat bends; no blow through a floor; two builders' split;
    rubble capped, a plot closed only clean; an order on Transport's board taken and delivered, and the yard's
    truck when not; a protected tree → a crime; regrowth's stages over days; costs on: a staged ghost on a home
    lot). The woods' and a full site's frame time on a prod build; memcheck over a fell-saw-build-demolish life.
    Live on the offline world by day; stills: a notch, a hung tree, the cart loaded, the saw mid-cut, a wall at
    each stage, the scaffold, Rui's round, a wall coming down, the stock board, a stand's regrowth.

## Progress


### Phase 0 — what breaks (2026-12-06)

- The hard hat exists: `tools/art/life/hats.py` kind `hardhat` (a moulded shell stood off the head, a lip all round,
  a short peak, a rib over the crown; no stitching) → `hat-hardhat.glb` for both bodies; a wardrobe accessory
  (`avatar.ts`, the catalogue's name); Rui's and the crew's now draw; **a builder on duty wears it** over whatever's
  on their head (`builder-math` `hardHatLook`, read by `controller.avatarState` from `Player.jobs`).
- Off duty, a finished contract says nothing was paid and why. A blow the server refused no longer roots (rooted only
  while a nail of mine is in). A pile takes what it needs; what's over goes back to who brought it. Rank 2's perk
  says what it gates (taking posted jobs). `HAMMER_ROOT`'s comment says what it is.
- Who may fell (F8a): shared `treeProtected` — the town's box and a home's lot; a protected tree, or any tree under
  someone who isn't a builder on duty: the first blow is `vandal` to whoever sees it, and said. (Stands: phase 17.)
- `grounds-town.test` was green already (the yard's three chunks allowed since plan 148).
- Checks: shared builder/jobs green (avatar's "one style" red at HEAD, not this), client 16, world-server
  `builder.test.ts` 6.

### Phase 1 — the swing

- Shared `felling.ts` (pure, `felling.test.ts`): a swing's power by its draw (`DRAW` 0.4–0.9 s: a tap 0.35, 0.5 →
  1.25); a blow lands at a side (where its feller stands) and a height (`CUT_H`); the first opens the **face**
  notch, blows on a notch (±0.6 rad, ±0.3 m) are clean, one opposite the face opens the **back cut**, anything else
  **glances** (a third of a bite); a third clean blow in time (0.5–1.7 s apart) bites a quarter more. `Cut` holds the
  two notches; `comesDown`, `lineSet`, `fallLine`, `barberChair` are phase 2's, written here.
- Server `builder:chop {cell, h, draw}`: the side is the server's (where the player stands), the draw capped by the
  time since their last swing; the tree's `Chop.cut`; a tree falls by its cuts (cut through, or at the hinge with a
  back cut) along `fallLine` — its own lean (`leanOf`, by its cell) when the cuts don't set the line. `builder:notch`
  to everyone after each blow; `BuilderSelf.chop` says how far, how the last blow landed, whether the line's set.
- Client: the axe is **drawn while the button's held and swung when it's let go** (a meter; the hammer and the sledge
  swing on as before); the blow's height is the crosshair's on the trunk; chips fly from the bark on my side at that
  height; the notches drawn in the trunk (pale wedges, deeper and taller as cut: `Builder3.notch`), needles and snow
  shaken down by a blow that bit, a creak past 70%; the bar says the % and "in the notch / glanced / in time! / back
  cut · line set".
- Tests: shared 5 new; world-server "(171) a face cut, then a back cut…"; the old "away from its feller" is gone (a
  one-sided cut goes where the tree leans).
- Left: the crown itself doesn't shudder (the trees are the land's instances); a glance doesn't jar the hands (no
  clip yet: phase 21); the notch is a wedge of pale wood, not cut into the model.


### Phase 2 — the fall

- A tree's lean is its own (`leanOf`, by its cell); the bar says it in words while the axe is out ("leans east").
  With the line set by the cuts it goes where the face says; with next to no face (`BARBER_FACE`) a back cut
  **barber-chairs**: it goes the wrong way and its feller takes `BARBER_HURT` and is knocked down.
- **Hung up**: a fall stopped by another tree under 60% of its height stays leaning (`TreeFall.hung`); three more
  blows at it bring it down (`builder:lain`), and only then are there logs.
- **Timber!** on G with the axe out (`builder:shout`): the line shown to everyone, the shout in the chat of whoever's
  within 40 m; a fall that was called hurts no NPC under it. Uncalled: NPCs under the line are hurt, animals under
  it killed, a parked car's alarm goes.
- Tests: world-server "(171) Timber! shows its line when called; a back cut with next to no face barber-chairs".
- Left: the fall isn't a Jolt body (a drawn swing along its line); a car under it only sounds its alarm (no dent);
  no pulling a hung tree with a truck; the plumb is words on the bar, not a held thing.

### Phase 3 — limb and buck

- A felled tree no longer turns into logs by itself: down, it **lies a trunk** (`builder:trunk`, the server's) till
  it's worked with the axe — three swings along it take the limbs off (the crown thins), then two swings a cut free
  a log each where it lay (shared `newTrunk`/`workTrunk`/`trunkDist`; `builder:buck {cell}`, struck within 2.2 m of
  its line). The last cut and the trunk's gone. A trunk left 30 min rots away. XP a log (`XP.buck`).
- Client: with the axe out and no standing tree before me, the trunk by me is the aim ("Buck · limbs", "log 2/4");
  chips at the cut.
- Tests: shared "a lying trunk…"; world-server: no logs till it's bucked, a log a cut.
- Left: no brush piles (the limbs just go); the cuts aren't marked along the trunk; no bucksaw; someone who arrives
  after the fall doesn't see the trunk (they can't buck it either: it rots); logs don't roll (phase 4).

### Phase 4 — logs

- A log freed on a slope **rolls** across its length to where the land levels, or to a trunk in its way (shared
  `rollRest`: starts past a 16% fall, stops under 8%, 14 m at most) — the server's, worked out as it's laid.
- **Shoved**: with a tool in hand, a swing at a log on the ground rolls it 1.5 m away from me and on down any slope
  (`builder:roll`; the aim says "Roll the log" when there's no tree or trunk before me).
- Already there from plans 148/159/168 and kept: a log on the shoulder, thrown down, beds by their measure, straps.
- Tests: shared "a log on a slope…"; world-server: the shove.
- Left (F2a's Jolt is not done): logs are laid things, not bodies — the roll is worked out, not simulated, and a
  shoved log jumps to its rest; no butt log for two, no log cart, no cant hook (the axe's poll does it), no cribs;
  loose logs aren't saved with the world.

### Phase 5 — the saw

- Shared `mill.ts` (pure, `mill.test.ts`): a log is sawn in four passes under a **feed lever** — held, the feed runs
  up (1.4 s to full); let go, down. Past 88% for 0.45 s the blade **binds**: the motor stalls, the pass is lost,
  2.5 s to clear it, and that board comes off scorched. A pass at a good pace (mean feed ≥ 0.5) drops two planks, a
  slow or scorched one one: **4–8 a log** by the hand on the lever.
- Server: `builder:saw` dogs my log down and starts the motor (1.2 s); `builder:feed {on}` is the lever; the run is
  stepped by the server (`sawTick`), told to its sawyer in `BuilderSelf.mill` and to everyone as `builder:mill`;
  each pass is the cut everyone sees (`builder:sawrun`). More logs brought (in the arms, or a bed's backed up) queue
  behind the one on the carriage. Walk off (4.5 m) and the motor stops: the planks are yours, the logs not sawn lie
  by the saw. The timed run and its bar are gone.
- Client: at the saw the mouse button is the lever; the bar is the feed's gauge with the bind line, the pass, the
  planks so far.
- Tests: shared "the saw: a steady hand gets eight…"; world-server's two saw tests feed by hand.
- Left: one wood (logs don't carry their tree's kind: no birch or dead-wood planks); the log isn't rolled on with a
  cant hook, dogged with a lever or turned between passes (acts: phase 21); no sawdust, no guard, the blade doesn't
  hurt; one bench.

### Phase 6 — planks and the yard's stock

- The saw's planks never go into a pocket: they come off onto the **outfeed** and are tied there in bundles (6) as
  there are enough — laid things, carried on the shoulder or loaded on a bed as before; what's over waits on the
  outfeed for the next run (saved).
- **The yard's stock** (`YardStock`: logs, planks, bricks, glass — saved, told as `builder:stock`): a bundle or a
  log brought to the yard's piles and sold (E there, or the phone's button) adds to it and pays; the phone's
  builder screen shows the counts. (A site's order takes from it: phase 12.)
- Tests: world-server — no planks in the pack after a run, a bundle on the outfeed, sold: the stock's six up.
- Left: planks already in a pack stay planks (a costs-on wall on your own lot still takes them from the pack till
  phase 16; `builder:bundle` ties them); the piles in the yard aren't drawn by their counts; no board by Rui's door
  (the phone has it); the cart.

### Phases 7–9, 11 — stages, material by the stage, the nail, the inspection (one change)

- Shared `site.ts` (pure, `site.test.ts`). **Stages** (`stagesOf`): a ground floor is stakes and string → the trench
  → the sill → joists → boards; a wall the frame → boards (brick: courses) → the finish; a roof rafters → sheathing
  → shingles; an opening its frame → hung. A piece's nails run through its stages; the bar names the one it's at
  (the ghost under the hammer already rises with its nails).
- **Material by the stage** (phase 8): a piece no longer takes all its planks at its first nail — each stage takes
  its share off the pile as it's begun (`stageNeed`), the last blow wants the rest; short, it's said of which stage.
- **The nail** (phase 9): a wall's nails are **walked along it** (`nailSpot`: the next one's place, a bright head
  on the ghost; a blow from over 2.4 m away isn't taken — "further along the wall"). A blow lands by its **beat**
  (`blowLands`, × a swing): under 0.95 it's rushed — the nail **bends**, the blow's lost, counted on the contract;
  to 1.17 it's on the beat — worth two; later, a plain one. The held button keeps a slow safe pace (1.28: plain);
  clicked, the hammer's taken from 0.86.
- **The inspection** (phase 11, `inspect`): done, Rui's grade — bent nails (to −30), planks left on the pile (to
  −20), time over the blueprint's (6 s a nail; to −20): A ≥ 90, B ≥ 75, C ≥ 60, else D; the pay ×1 / 0.9 / 0.75 /
  0.6, said line by line.
- Tests: shared 3; world-server's house: the stage told, a rushed blow bends (none in), the grade said.
- Left: no footing of its own to dig (its stages are the floor's first nails — no spade, no string pulled); a
  stage's material isn't carried from the pile to the piece (it's drawn off the pile); the mesh isn't clipped by
  stage (the ghost rises); nails are a place along a wall, not every stud; no crouch/reach/overhead clips; Rui
  doesn't walk the site (his grade is said); the resident's word doesn't follow the grade.

### Phase 10 — the scaffold and height: NOT BUILT

- Nothing of it: the site's scaffold stays the drawn one of plan 154 (not solid, not climbed, not put up as a
  stage), no hoist, and the hammer's reach is still measured on the flat. Left whole.

### Phase 12 — bricks, glass and the order

- **The order**: from my site (the phone's "Order planks"), what the pile still wants comes out of the yard's stock
  and its own truck leaves it on the pile two minutes on (`builder:order`, `ORDER_MS`), at §4 a bundle off the
  contract's pay. The yard out: said, and how many are still wanted.
- **Bricks and glass** are no longer on the foreman's tab from nowhere: a piece's come out of the yard's stock as
  its last nail goes in; what the yard hasn't got is had in at §2 a brick, §5 a pane, off the pay (`RUSH_PRICE`).
  Hardware's bricks and glass sold to the yard (with the planks in a pack) restock it, paid.
- What's docked is said at the end, under the grade.
- Tests: world-server's house orders its first planks: the stock down, the pile up, the rest carried.
- Left: the truck isn't seen (no NPC driver, nothing on Transport's board for a player to take); no pallets, hods,
  crates or a forklift; glass isn't fragile in the hands (nothing carries it).

### Phase 13 — demolition

- **Rubble is the server's**: every piece that comes down leaves rubble on the plot (`rubbleOf` by what it was made
  of, capped at 60); the contract **closes only on a clean plot** — E on the plot shovels four off a press
  (`builder:clear`), told on the card.
- **Salvage**: the good boards and bricks picked out by how gently it came down — the sledge 30%, **the hammer's
  claw** 60% (wooden pieces only, twice the blows); they go to the yard's stock when the plot's clean, +§1 each on
  the pay. Planks no longer drop out of a knocked-down piece into the pack.
- Tests: shared "a wall down…"; world-server's demolition shovels the plot clean before it's done.
- Left: a piece still comes down whole (not board by board or course by course, no undercut wall falling on you,
  no shards, no dust); rubble is a number, not piles; no pry bar, barrow or skip, and nothing hauled off.

### Phase 15 — many hammers

- A contract's hands are its taker and whoever **joined** them (to four): a builder on duty takes an already-taken
  contract at its plot (within 30 m; the phone's "Join") and it's theirs too — the same card, ghosts and pile.
  Every nail, carry to the pile, knocked-down piece and shovel is **counted to who did it** (`Contract.share`); done,
  the pay and the XP are **split by the count**, each told their share; the grade's the site's. One who joined
  leaves with "Give up"; the taker gone, the next hand has it.
- Tests: world-server's house — a second builder joins at the plot, leaves, the first has it still.
- Left: the split's not tested to the pay; the NPC crew is as plan 154 left it (two of them build a whole contract
  when nobody's on duty: they don't carry for you, hold a stud, climb, or take orders; no lines).

### Phases 14 and 16 — work to take; your own lot with costs on: NOT BUILT

- Phase 14: Builders' Row is the plots it was, a house still stands as long as before, the library is the two
  houses; no small jobs, no God-mode "to build" plots.
- Phase 16: a piece placed in build mode with costs on is paid from the pack and stands at once, as before.

### Phases 17–18 — the woods; ranks

- **Regrowth over six days** (`REGROW_DAYS`): a stump two days, then a sapling growing through four. **Planting**:
  on duty, empty-handed by a stump, E sets a sapling from the yard in it (`builder:plant`) — two days sooner (a
  fresh stump's a sapling at once), once a stump, a little XP. (Who may fell where: phase 0's `treeProtected`.)
- **Ranks** (F10a): Labourer / Carpenter / Mason / Master / Contractor (Servente / Carpinteiro / Pedreiro / Mestre /
  Empreiteiro). **Speed with rank is gone** (`CHOP_RANK` flat, a builder's hammer the same at every rank). What
  they open: the saw and the hammer's claw from Carpenter (a Labourer sells logs to the yard), demolitions from
  Mason, residents' posted jobs from Master, the yard's deliveries free to a Contractor. Each perk's line its own.
- Tests: shared regrowth and rank lines; world-server plants a stump (tests run with `YUTOPIA_BUILDER_RANKS=off`).
- Left: no marked stands (blaze, sign), no stand closed when cut bare, no board of stands; young-tree stage is the
  sapling grown, not its own look; stumps aren't grubbed; a Contractor can't hold two sites; the big blueprints
  don't exist (phase 14); the rank gates themselves aren't tested (the tests switch them off).

### Phases 19–22 — things, sound, motion, what you're told

- **Things (19)**: the hard hat (phase 0). Nothing else modelled: no cart, cant hook, bucksaw, mill carriage,
  bundles' own look, stakes, scaffold frames, hod, pry bar, barrow, skip or site board. NOT BUILT beyond the hat.
- **Sound (20)**: from the recordings the game has — a limb cluster's crack, a freed log's thud, the saw's bind (a
  crack and a stall), a plank dropped on the outfeed. No new CC0 recordings fetched: no motor, blade, nail-set,
  brick, trowel, spade or pulley.
- **Motion (21)**: NOT BUILT — bucking, rolling a log and shovelling rubble play the tool's swing; the saw's lever
  has no pose; no crouch or overhead nailing, no carry clips beyond plan 168's.
- **Told (22)**, as each phase went in: the draw meter, the notch's depth and how the blow landed, the lean in
  words, "Buck · log 2/4", "Roll the log", the feed gauge with its bind line, the stage and its nails, the nail's
  place on the wall, "on the beat / bent", the pile and the rubble on the card, the grade and what was docked, each
  hand's share, the yard's stock on the phone.

### Phase 23 — checks (2026-12-06)

- Suites: shared builder/jobs/felling/mill/site 28 green (avatar's "one style" red at HEAD, not this); client
  `builder-math.test.ts` 9; world-server `builder.test.ts` 8 (felling by the cuts, Timber! and the barber chair,
  trunk → buck → roll → plant → saw by hand → bundle → the yard's stock; the house: order, join, stages, a bent
  nail, the grade; the demolition: rubble and salvage; costs on; two on a tree; the crew). Typecheck clean.
- Live, the offline world (:2667) and a prod build (:3114), `e2e/zz-builder171.mts`: hired, the hard hat on; a
  birch notched (the bar: "51% · in time! · leans left"), felled by a back cut, lying, limbed, bucked into three
  logs; one to the saw — the feed gauge, a bind ("Bound — clearing the blade…"), sawn through, a bundle on the
  outfeed. No page errors. Stills: `apps/client/design/plan171/`.
- Not checked live: the hammer's nail place and beat, the order, joining, the rubble, planting (server tests only);
  the saw's lever on the mouse button itself (the probe sends the lever); frame time and memcheck weren't run.
- What the plan asked that isn't there (each said under its phase): the fall and the logs on Jolt, the cart, cant
  hook and bucksaw, three woods, the footing dug, material carried to the piece, the scaffold (phase 10), the work
  library and small jobs (14), staged building on your own lot (16), stands and their board, the crew at your
  side, new models (19) beyond the hat, new recordings (20), clips (21).
