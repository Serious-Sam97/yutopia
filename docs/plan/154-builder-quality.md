# Plan 154 — Builder, done well: wood that matters, trees that fall right, houses that rise

Asked 2026-12-02 (night), after the jobs double-check: "go over all the new jobs and improve the quality of all
mechanics and things and objects, create plans and auto start the plans development because I will sleep now and I
don't have time to approve anything now". One of plans 150–155 (one per job). Builds on plan 148.

Status: **planned 2026-12-02; forks decided by Claude (the user asleep, asked for no sign-offs) — the recommended
pick each time.** Built straight through. Costs stay off by default (the user's plan 148 F2) — F1 gives wood a use
without turning costs on.

## Where we are, from the code (audit 2026-12-02)

- **Chopping and sawing feed nothing by default**: costs are off, contract pieces carry a `bill` never charged —
  planks have no use.
- **The hammer act never cancels** (`hammerTick` doesn't re-check held/distance/down/car).
- **Others' swings stutter** (arm bumped every 450 ms, the swing 650 ms) **and are silent**; only the sawyer sees the
  saw run; several logs: the slide stops at `SAW_MS`.
- **Chop progress is the player's, not the tree's** (two can't fell one; switching loses it).
- **The fall**: its own 1.3 m line (shared `underFall` unused); a hit costs HP but doesn't knock down; no "timber!";
  the trunk swings to 90° whatever the slope, through trees and buildings, then shrinks away; logs pop in as
  glinting drops at random headings.
- **The crew is stuck while anyone is on duty**, even someone not taking the job.
- **Debris crude**: a roof one 4×1 box, a door tagged glass, no floor debris, unlit; smashing your own free wall
  makes planks from nothing.
- **Contracts**: pieces snap in whole; one click a piece; the town's starter houses one-storey boxes, unfurnished;
  `BOARD_MAX` not enforced.
- **Objects**: axe/hammer/sledge vertex-coloured boxes (`tp/tools3d.ts`) though Blender shapes exist for the item
  pictures; dropped planks/bricks/glass/tools a grey 12 cm cube; the log a 10-sided cylinder; the stump the old snowy
  one; the sapling pops to full size; the yard box merges + a generic shed; ghosts flat blue boxes (roof a slab,
  openings one box); chips a new material each.
- **PT**: 39 `say()` English; `lotName` English, "Town hall", "Plot" in the PT title; `payFor` reasons English;
  "Sawing the log" for a truckload; no marker on the targeted tree; no map pins on Builders' Row.
- **Sound/acts**: all synthesized (saw a sawtooth buzz); swings move the arms only by IK.
- **NPCs**: foreman Rui idle, no lines; the crew invisible; the new owner never moves in.

## Forks (decided by Claude — the recommended pick)

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | What wood is for with costs off | **a** contracts need materials on a site pile: planks from builders, bricks/glass on the foreman's tab; the yard also buys planks for § · b the yard buys planks only · c as is |
| F2 | The fall | **a** keyframed, following the terrain, a bounce · b a real Jolt body |
| F3 | Hammering a piece | **a** hold LMB, each blow a nail, progress moves on · b tap in rhythm · c one click then wait |
| F4 | The crew | **a** visible NPCs working on the plot · b a crew sign, pieces appear |
| F5 | Swings | **a** mocap clips (plan 137 library) with IK on the grip · b better procedural poses |

## Guardrails

- Costs stay off by default; F1a's site pile is the contract's own, not the build view's costs.
- New items in `Survivor::STACKS` + shared `STACKS`; held kinds in `HELD`.
- Swing clips: the plan 137 library only; budgets raised freely but measured (`budgets-raise-freely`).
- Navmesh/physics: a cut tree's cells (`navmesh-traps`); a felled trunk keyframed, not Jolt (F2a).
- Sounds CC0 in `sources.json` (plan 75).

## The phases

0. **Fixes.** The hammer act cancels (put away, walked off, down, in a car) and roots the player; arm bumps ≥
   `SWING_MS`; others' blows heard; the saw broadcast (`builder:saw {until}`) and the slide over the whole run; hits
   per tree cell, decaying ~60 s, hold LMB to keep swinging; the crew gated on "nobody took it after CREW_AFTER";
   debris by kind (roof pieces, doors wood, floors), lit; your own free wall gives no planks; `BOARD_MAX`; drop models
   for planks, bricks, glass, tools; PT for board names, refusals, the saw bar; toasts EN+PT (plan 150's).
1. **Wood with a purpose (F1a).** A contract's site pile: planks delivered by builders (carried or by pickup), bricks
   and glass on the foreman's tab; pieces wait on the pile; the yard buys spare planks for §.
2. **The fall (F2a).** The shared `underFall`; a hit knocks you down (`fellAt`); "Timber!" and a warning line on the
   ground; the trunk settles on the terrain along the line, the crown shakes, bounces; it turns into logs laid along
   the line (no glint, a heading).
3. **Hammering (F3a).** Hold LMB, each blow a nail; pieces rise/build up over the act; real ghosts (the build view's
   `msgGhosts`, each piece's height, pitched roofs, sized openings); scaffolding round the storey, a site fence + sign,
   the material pile; a small curated set of town blueprints (two storeys, furnished).
4. **Art.** `tools/art/tools/build_tools.py` → `public/life/tools/*.glb` (axe, hammer, sledge; bevels, grain, worn
   steel), loaded like the guns, `toolModel` as fallback; a Blender log (bark, end grain, a branch stub); a fresh-cut
   stump (pale face, notch) greying over 2 days; saplings growing through their day; a sawmill kit (bench, blade
   guard, outfeed table with a growing plank stack, sawdust heap); chips share one lit material + sawdust puffs.
5. **Sound.** CC0: chops, creak and crack, the fall's whoosh and thud, the saw's spin-up/cut/run-down loop, nails,
   the sledge on brick/wood, planks landing — `public/sfx/builder/`.
6. **Swings (F5a).** Mocap: the diagonal chop, hammering at a wall and crouched at a floor, the overhead sledge; IK
   on the grip; a shoulder-carry walk with a log.
7. **People (F4a).** Rui's idle acts (clipboard, pointing), greetings; two crew NPCs on the plot swinging hammers;
   the new owner moves in on completion (a cast NPC with a home).
8. **Checks.** Server tests (hammer cancels, arm cadence, two on one tree, crew with an idle builder on duty, fall
   uses `underFall` and knocks down, the saw broadcast, a two-storey plan + demolish round trip, cuts and regrowth
   over save/reload); client (every builder item has a MODELS entry, board PT); a localized e2e (chop, saw, contract
   paid, sledge); frame time in the woods.

## Progress

Built 2026-12-02 (night), all phases straight through; nothing committed (house rules). Costs still off by default.

- **0 Fixes** — server `apps/world-server/src/features/builder.ts` rewritten round plan 148's: the hammer a blow a
  message (F3a below), its bar cancelled when put away, walked off, down, knocked over, in a car or idle 2.5 s; swings
  gated at `SWING_GAP` (shared builder.ts; the client holds them at `SWING_MS`); a tree's swings are the tree's
  (`chops`, by the swinger's rank, forgotten after `CHOP_FORGET`) so two fell one; the saw's run broadcast
  (`builder:sawrun {from, until, logs}`, also on join) and one run at a time; the crew takes a posted job nobody took
  after `CREW_AFTER` whoever's on duty; debris by kind (`Debris.kind`: wall courses, roof boards + slates, floor planks,
  door leaf + frame, window frame + shards), lit (`tp.light.patch`); your own free wall/door/window gives planks back
  only with costs on; `BOARD_MAX` enforced (town and posted); every toast EN+PT (`bi`), board names PT
  (`lotPt`/`forPt`, shared `lotNamePt`/`forNamePt`), the saw bar "Serrando N toras". Drop models for planks, bricks,
  glass, axe, hammer, sledge (`tp/items3d.ts`, test `tp/items3d.test.ts`). Others' blows heard + chips
  (`world/builder.ts` otherBlow). Hold LMB keeps swinging (all tools).
- **1 Wood with a purpose (F1a)** — `Contract.pile`; a piece takes `pieceNeed` (35% of its planks) off its site's pile at
  its first nail, refused short ("The pile's short…"); `builder:deliver` (pack planks, a carried "timber" bundle ×6, or
  a pickup's bed of bundles backed within `PILE_CAR`); `builder:bundle` ties 6 planks into a "timber" load at the yard's
  stack; `builder:sell` — the yard buys up to 60 spare planks at §3 (on duty, pay by rank). Bricks/glass on the
  foreman's tab (`siteTab`, shown on the site). The crew brings its own planks. Prompts + phone board (pile, the
  bundles' spot, Sell) + lamp card ("Site pile: N planks · M wanted").
- **2 The fall (F2a)** — "Timber!" on the swing before the last (`builder:timber`: the way and reach fixed then, a toast
  to all near, a pulsing dashed line on the ground); `fallReach` stops it at another trunk, a building or a standing
  wall; `underFallTo` hurts **and knocks down** (`fellAt`); `fallRest` lays it on the land along its line (over the
  level downhill, short uphill, leant when stopped); the hinge holds a moment, the crown shakes, a bounce
  (`tp/builder-poses.ts` fallAngle/fallLook); logs laid along it with its heading (`transport.lay(…, yaw)` →
  `~h<deg>` in the Drop id, `tp/arms3d.ts`), no glint.
- **3 Hammering (F3a)** — hold LMB, each blow a nail (`nailsFor`, quicker by rank; `Contract piece.hits` saved), rooted
  while the blows come (`builder-math.ts rooted` → `input/walker.ts`); the piece rises as nailed (wall from its foot,
  roof/floor closing in, warm and more solid); real ghosts: each wall's height/thickness (`ContractPiece.h/t/mat`),
  pitched roofs from `roofFaces` (`roofs`), doors and windows their size (`thing`); every site's fence with a gate,
  sign (canvas, EN/PT), scaffold to the storey's top, pile of planks, bricks pallet, glass crate (`builder:sites`).
  Town blueprints: the starter house furnished, `twoStoreyHouse` (stair, rails, both floors furnished), `townHouse`
  picks by seed.
- **4 Art** — `tools/art/tools/build_tools.py` (Blender: axe, claw hammer, sledge; bevels, ash + oiled grip, forged
  steel with a ground edge/faces, rubber grip) → `apps/client/public/life/tools/tools.glb` (39 KB, lazy;
  `tp/view.ts lifeTool`, the vertex `toolModel` the fallback and the detective's kit). The log redone procedurally
  (`tp/cargo3d.ts`: uneven furrowed bark, rings, a branch stub). Fresh-cut stumps (`woods3d.ts freshStumpGeometry`,
  three ages: pale face, notch, splinters, greying, snow the last third — `TREE_KINDS.fresh`, shared `cutState` steps
  in the cut set); saplings grow through their day (`saplingS`). Sawmill dressing: blade guard, fence, outfeed table
  with the planks coming off, sawdust heap and puffs; chips share lit materials.
- **5 Sound** — the game's own recordings (no downloads): chop `cars/hit-tree-*`, nails `hit-light-*` pitched up,
  sledge `hit-heavy-*`, timber crack `water/ice-crack-*`, the fall's thud `thump-1`/`hit-snowbank-*`, crashes, glass,
  planks `steps/wood-*`; synthesized creak, whoosh and the saw (spin-up, the cut's hiss with the motor dragged down,
  run-down).
- **6 Swings (F5a)** — no CMU 62 takes on disk (only indexed), so procedural: a feller's diagonal chop; the plan 148
  IK grip and log shoulder carry kept.
- **7 People (F4a)** — Rui greets whoever comes near (wave + a line, 10 min apart), his clipboard (the marker pose),
  idle lines with a point at the woods; two crew NPCs (`builder:crew:<contract>:<i>`, hard hats, hammers swinging on
  their beat) at the crew's next piece; the town house's owner walks in from the street on completion
  (`builder:home:<lot>`, saved, gone when the demolition's posted).
- **8 Checks** — `apps/world-server/src/builder.test.ts` 6/6 (plan 148's four reworked for the pile, nails and the
  two-storey house; + two on one tree / Timber! / knocked down / the saw seen by another; + a posted job the crew takes
  with a builder idle on duty, the crew on the plot). `packages/shared/src/builder.test.ts` 11/11 (cut steps,
  fall reach/rest, nails + pile, two-storey up and down, PT). Client: `builder-math` 5/5, `builder-poses` 3/3,
  `items3d` 1/1, `land-pool` 5/5, `wx3d` 9/9. Typecheck clean (world-server, client).

**Left**
- Mocap swings (F5a): CMU 62_03/62_07/62_08/62_10 (sawing, hammering a nail) aren't in the repo's mocap folder — fetch
  them into the plan 137 library, then key the chop/hammer/sledge and a crouched floor hammer off them.
- Recordings wanted (CC0): axe into green wood, a trunk's creak and crack, a tree's fall through branches, a circular
  saw's start/cut/run-down, nails, planks dropped.
- A Blender log and a Blender sawmill kit (`buildings/bkit.py`); the log and the saw dressing are procedural.
- `chargeEdit`/`chargeThing` refusals reach mapedit/homes/WorldRoom toasts in English (their callers' `warn` is
  EN-only; `payWhyPt` is ready for them).
- The new owner is the builder feature's own NPC, not a plan 120 cast entry with a home routine.
- No e2e run (house rules: nothing against the shared dev world); frame time in the woods not measured.
- `packages/shared/src/grounds-town.test.ts` red on chunks 8,-13 / 8,-12 / 9,-12 (the builders' yard of plan 148, its
  sawmill and site office), not from this plan.
