# Plan 148 — Construtor: wood from the trees, houses on contract

Asked 2026-12-02 (with plan 144): "Construtor (Poder quebrar madeira e construir casas)".

Status: **planned 2026-12-02; forks decided 2026-12-02, one by one.** As recommended except F2. Needs plan 144.
- **F1a** chop real trees, Jolt fall, logs, the sawmill's planks;
- **F2 — the user: "We will add all these options about costs and money on the admin panel so I have control."**
  Building's costs (materials per piece, § per piece, a builder's discount, whether costs are on at all) are settings
  in the admin panel's **Economy** page (plan 144), **off by default** — building stays free until Ana turns them on.
  The code supports every option (materials, money, both);
- **F3a** everyone builds their own lot; builders get contracts and perks;
- **F4a** hammered ghosts (1–3 s by size), faster for builders;
- **F5a** the sledgehammer, debris on Jolt, some planks back;
- **F6a** regrow in 3 in-game days;
- **F7a** a new yard by the woods;
- **F8a** straight through, the user tests at the end.

## Where we are, from the code

- **Everyone builds, for free.** Every user has the `builder` role (`User.php:64`); `struct:*`, `level:*`,
  `obj:put` check `builder(client)` (`mapedit.ts:85`). Homes are built on **lots** (plan 130): admins lay lots out in
  God mode, a member claims one at its For Sale sign (`lot:claim`, `homes.ts:94`), no limit; the owner, roommates or
  an admin change it (`homes.ts:88`). "Materials" today means looks (plaster, brick). Saved through
  `api.putStructure` / `putObject`; blueprints at `/blueprints`.
- **The build view** (plan 124, Sims 3 Build/Buy) and the house builder (plan 130): walls, floors, roofs, doors,
  windows, stairs, placed instantly. The catalog is price-ready (plan 144 adds prices).
- **Trees aren't objects.** `treesIn` (`grounds.ts:2403`) makes them per 3.2 m cell (pine, birch, bare) from the
  seed; God mode clears/plants through `TREE_MASK` (`grounds-edits.ts:133`). No per-tree state, no damage.
- **No axe, logs, planks, gathering, rocks to mine.** Boulders are God-mode land props.
- **Hardware** sells nothing yet (a shop with a clerk).

## What we take from the games

- **Valheim / Rust**: an axe chops a tree in hits; it **falls** (physics, it can hit you), splits into logs; logs
  carried or hauled; a hammer places pieces that need materials; a sledge or the hammer's repair/destroy; structural
  support (pieces need something under them).
- **Red Dead 2**: hand-building the Beecher's Hope house — a short hammering act per piece, then it's there.
- **The Sims 3**: build from a blueprint — a whole house dropped as a plan; Contractor/Architect careers.
- **Satisfactory / Medieval Dynasty**: the sawmill turns logs into planks; trees regrow.

## The idea

Hired at the **builders' yard** (a new place by the woods: a sawmill, a timber store, a site office). On duty:

1. **Wood** (F1): an **axe** (new item). A tree takes hits by size; it **falls** (a Jolt body, it can knock you
   down); limbed into **logs** (carry one on the shoulder, or many on a pickup/truck/tractor trailer). Cut trees are
   stumps, regrowing after days (F6). Logs at the sawmill → **planks** (a machine act); planks are an item
   (`Survivor::STACKS`).
2. **Materials for building** (F2): pieces cost planks (wood pieces), bricks/stone and glass (bought at Hardware) —
   or money at their price. A builder's are cheaper (rank perk).
3. **Contracts** (F3): the Jobs app's board: a house for an NPC (a lot the town owns, a blueprint), an extension for
   a player who posts a job and pays, a repair after plan 147/146 damage, a fence or shed. The blueprint shows as
   **ghost pieces**; each built with the **hammer** (F4); done when every piece is up; pay on completion.
4. **Breaking** (F5): a **sledgehammer** knocks pieces down on a contract (demolition jobs) or your own lot; debris
   falls (Jolt), some planks back.
5. **Hiring a builder**: a player's own lot can be built by them as today, or posted as a contract so a builder
   (player or, with none on duty, an NPC crew that takes longer) builds it.

## Forks

| # | Question | Options (recommended first) |
|---|---|---|
| F1 | Chopping | **a** trees chopped with an axe, fall on Jolt, logs carried/hauled, the sawmill makes planks · **b** no chopping: the timber store sells wood |
| F2 | Building costs | **a** each piece costs materials (planks, bricks, glass) or its price in §; builders pay less · **b** money only (the catalog's price) · **c** stays free; the job is only contracts |
| F3 | Who may build | **a** everyone still builds their own lot (paying F2); builders get contracts and perks · **b** only builders build; others hire them · **c** as today, free for all |
| F4 | Placing a piece | **a** in build mode, a placed piece is a ghost till hammered (a 1–3 s act by size, RDR2/Valheim); a builder's hammer is faster; outside contracts too if F2a · **b** instant as now; only contracts use the hammer |
| F5 | Breaking | **a** a sledgehammer: pieces knocked down (debris on Jolt, some planks back) on your lot or a contract · **b** no breaking: the build view's delete |
| F6 | Trees regrow | **a** a stump regrows in 3 in-game days, a sapling first; the forest never runs out · **b** never; God mode replants |
| F7 | The yard | **a** a new yard by the woods: sawmill (a saw machine act), timber store, site office (hiring) · **b** the Hardware shop does it all |
| F8 | How it's built | **a** straight through, the user tests at the end · **b** a sign-off after chopping (phases 0–3) |

## Guardrails

- **Cut trees are a set**, not objects: a server-kept list of cut cells (key + time), sent with the land, that
  `treesIn` skips (stump drawn instead); shared by everyone; God mode's `TREE_MASK` still wins. A falling tree is a
  Jolt body only while it falls and lies; logs sleep.
- **Navmesh** (`navmesh-traps`): a cut tree changes walkable cells; the NPC navmesh window updates.
- **Client physics lags edits** (`client-physics-lags-edits`): a hammered piece becomes solid on the refresh; don't
  stand on it the same frame.
- **Lots stay their owners'**: a contract on a player's lot only with the owner's posted job; a builder's rights end
  with the contract.
- **New items** (axe, hammer, sledgehammer, logs, planks, bricks, glass) in `Survivor::STACKS` + shared `STACKS` +
  `HELD` where held.
- **Perf**: a felled tree and its logs within the Jolt budget; the forest's draw unchanged when nothing's cut
  (instanced trees: a cut one is a hole in the instance list, not a rebuild of the chunk).

## The phases

0. **The yard.** A God-mode kind + one placed by the woods: sawmill, timber store, site office; the hiring desk.
1. **Tools and materials.** Axe, hammer, sledgehammer (held kinds + Blender models + swing acts); logs, planks,
   bricks, glass as items; Hardware sells bricks and glass.
2. **Chopping** (F1, F6): hits on a tree (the server's tree list per cell), the fall on Jolt, limbing into logs,
   stumps, regrowth; the cut set saved in the API.
3. **Logs and the sawmill**: carry a log (shoulder), load a vehicle, the saw act → planks.
4. **Costs** (F2, F3): build mode charges materials or §; *not enough* paths; refunds on delete.
5. **The hammer** (F4): ghost pieces, the hammering act, the builder's speed perk.
6. **Breaking** (F5): the sledge, debris, planks back.
7. **Contracts**: the board (NPC houses on town lots from blueprints, players' posted jobs, repairs, fences); the
   ghost blueprint; pay on completion; the NPC crew when nobody's on duty.
8. **Checks.** Unit tests for the cut set and costs; a localized e2e: chop a tree → logs → planks → a contract's
   house built → paid; a sledge demolition; the forest's frame time unchanged.

## Progress

**Built 2026-12-02, all phases (F8a: straight through).** Not committed.

- **Shared** (`packages/shared/src/builder.ts`, its test): the yard's spots (the foreman, the saw, the log pile, the
  tool rack, Hardware's counter), the tools and materials, a tree's swings/logs/fall line, the regrowth (a stump 2
  days, a sapling the 3rd), the sawmill (a log → 6 planks), building's bill (walls by their face — wood, brick,
  glass —, floors, roofs, doors, windows; `editBill` compares before/after by id) and how it's paid (`payFor`:
  off / materials / money / both, a builder's share off; `refundFor`), the hammer's time (1–3 s by size, quicker by
  rank), the sledge (3 swings, 30% planks back), contracts (`planPieces`: a blueprint's ops split into floor, walls,
  roof, openings, furniture, each needing what's under it; `demolishPieces` the same top down), the town's starter
  houses (`starterHouse`). The cut set in `grounds.ts` (`setCutTrees`, `stumpsIn`, `treeAtCell`, a "cuts" reason
  for the change listeners: chunks dropped, nothing rebuilt when nothing's cut). The yard (`BUILDERS_YARD`: a site
  office and a sawmill shed at Main Street's west end, cleared) and **Builders' Row** (three town plots, `town: true`,
  never for sale) — the Grounds' hashes moved. Items axe/hammer/sledge/planks/bricks/glass (STACKS, SIZE, the API's
  `Survivor::STACKS`); held tools; `load_log` (a transport load) and the "log" cargo (pickups and trucks only). The
  Economy's `costs.build` grew `scale`, `prices`, `refund` (F2: all of it off by default). The builder job hires at
  the foreman.
- **Server** (`features/builder.ts`, `builder.test.ts` — 4 tests): the foreman NPC, the rack, Hardware, the cut set
  (saved in the world's settings `builder` — a new API route —, laid on the Grounds, the land worker and the
  physics' trunks, sent to everyone), chopping (a fall hurts whoever's under its line, logs laid along it as loose
  loads), the saw (a log in the hands, or a pickup's load backed up to it), the costs' hooks (mapedit's walls,
  floors, roofs; the room's doors and windows; a whole blueprint), the hammer and the sledge, the contracts (the
  town's plots: a house up, standing 6 h, then knocked down, the plot free again; a player's posted job with pay
  held, the yard's crew building it slowly when nobody's on duty), saved. Transport: loose loads go into a pickup's
  bed and come out again. Admins build free; `mod:give` gives a tool as an item.
- **Client** (`world/builder.ts`, `builder-math.ts`, `tp/builder3d.ts`, `tp/builder-poses.ts`, `tp/tools3d.ts`,
  `build/costs.ts`, `LampBuilder.tsx`, the phone's `screens/builder.tsx`, with tests): the cut set laid on every
  worker's Grounds (land pool, land blocks, grounds stream: stumps, saplings); the tools in the hand (axe, hammer,
  sledge: quick slots, E to swing, the swing on `Player.arm`), a tree's fall (2.2 s, then it lies) and the logs on
  the land and in a pickup's bed (cargo3d); the saw (a log on the bench, its progress); a contract's ghosts (each
  piece blue till hammered, the next lit, sawdust) and the contract card on the HUD; the sledge's aim on my own lot
  (a wall, a door or window); Build mode's cost chip, Blueprints' "Hire a builder" (a posted job, pay held); the
  admin Economy's build-cost fields; the Jobs app's board (Show / Take / Give up), Builders' Row's board on the
  plots. Items' pictures rendered in Blender (`tools/art/items/render_items.py`; the axe, hammer and sledge lying
  wide like the guns, for their long pack slots). Page and build-chunk budgets raised (tools/budget.mjs).
- **Live check (prod build, as Bia, 2026-12-02 night):** hired at Rui (the yard), took the tools at the rack, the
  axe on a pine (E: 12 swings), it fell and laid 5 logs; a log on the shoulder to the saw → 6 planks in the pack;
  the Jobs app's board showed the three Builders' Row houses, Take → the contract card, the ghost floor hammered
  (1/12), then a wall (2/12) standing with its window holes; Give up. Found and fixed: the tool pictures were square
  (tiny in a 4–5-cell slot). Seen: at night the woods' shadows (plan 127) find whoever's chopping there — the yard
  sits on the woods' edge (F7a), so night felling is dangerous, as the dark means it to be.

### Double-check, 2026-12-02 (after 149)
- Fixed: a tree's cell key made canonical (no felling again as "01,2"); the sledge keeps a wall holding a storey up and
  a locked room's walls (supportEditWhy, lockBreak); the mill load only by its driver or one at its back; a posted job
  whose lot isn't its poster's any more comes off with its § back, and the poster can take one off (Blueprints panel,
  `builder:unpost`) while nobody's on it; a build charge in flight counts as spent; the saw bar runs from the run's
  start.
- Left (costs are off by default): refunds for pieces never paid for, painting that changes a wall's material free,
  openings taken out with a wall not refunded; BOARD_MAX not enforced; logs aboard and falling trees not saved.
