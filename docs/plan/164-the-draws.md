# Plan 164 — the draws: a crowd and the town at the frame rate

**Status:** built 2026-12-05 — phases 0, 1, 2, 6, 7, 9 (the parked bikes, the sparse tree kinds) and 10 (the
Kart Park's cells drawn whole from past it); 3 dropped, 4
and 5's near car not built (the reasons under Built); the checks, the localized specs and the cost section at the
end. **F5's numbers on the M1's proxy aren't met**: the crowd 18 → ~23 fps (wanted ≥ 35), Main Street 32 → 37–39
(wanted ≥ 55). Planned 2026-12-05. Forks decided one by one 2026-12-05: F1 a (**dropped 12-05 after phase 1's bench: see
Built**), F2 a, F3 a, F5 a, F6 b (no sign-offs: every
phase straight through, the stills at the end); F4 by phase 0's census.

Plans 161–163 took the code, the assets and the world outside to budget. A bench of every place on 2026-12-05
(`e2e/frame-budget.mts`, the prod build of 6ab4b710, one run) says what's left: **out of town and away from people the
game holds its rate; in a crowd and on Main Street it doesn't, and what holds it there is the main thread issuing
draws**, not the GPU drawing them.

| | crowd (20 round me) | town still / walk | lot, lawn, woods, drive |
|---|---|---|---|
| High 2× (cap 60) | **35 fps** | 53 / 54 | 58–60 |
| The M1's proxy on Low (cap 60) | **20 fps** | 34 / 28 | 43–60 (drive 34) |
| Medium 2× (cap 120) | **48 fps** | 84 / 74 | 79–105 |

## What the frame is made of (measured 2026-12-05, prod build 0dd471c6)

`TRY=census,nopeople,noshadow` at the town and the crowd, and a finer count by mesh in the page (three's
`renderBufferDirect` tallied for 3 s on Main Street). Laps are the main thread's milliseconds a frame.

**The crowd** (20 dev-world bots 2–6 m round me in the car park):

| | High | M1 proxy |
|---|---|---|
| The main thread's frame | 27.3 ms | 46.4 ms |
| of it: the main pass (`tp:main`) | 16.6 | 27.6 |
| the sun's shadow pass | 2.9 | — |
| people (`tp:people`: poses, IK, faces) | 2.6 | 6.6 |
| matrices | 1.8 | 4.5 |
| logic | 1.6 | 3.5 |
| The GPU, timed | 20.1 ms (11.8 with no people) | 14.0 (6.5) |
| Draws | 1,452 | 999 |

- **People are 724 of High's 1,452 draws**: 467 in the main pass and 257 in the shadow pass, 3.06 M triangles. A
  person at this range is ~22 draws and ~98k triangles in the frame and ~12 draws and ~48k in the shadow.
- The parked cars round them are 268 draws (the near model's), the lot and grounds 329.
- With the people's triangles gone (the knock-out keeps three's work for each draw) High stays at 39.6 fps: **it's
  the count of draws, ~14 µs each on this Mac and ~27 µs on the M1's proxy**, not their triangles.

**Main Street** (standing still, 1,030 draws on High, 814 on the M1's proxy; 10,045 objects, 2,635 of them bones,
5,107 meshes):

| What | Draws a frame | Materials |
|---|---|---|
| The town's buildings, street and props (`tp.around`) | ~480 | 158 |
| One near car (`saloon-base`) | ~200 (+24 shadow) | 90 |
| The world's merged floors | ~45 | 7 |
| A scooter | ~44 | 24 |
| A second car (`saloon-gl`, mid) | ~31 | 32 |
| The depot | ~27 | 19 |
| People (17, most as their far figure) | ~30 (+9 shadow) | — |

- The M1's proxy: main thread 26.4 ms — the main pass 14.8, **matrices 4.3**, logic 3.0, people 1.4. People and
  shadows off change nothing there.
- **One parked car within 12 m is a fifth of the town's draws.** Plan 162 put the near cars off (its phase 7: "drawn
  only within ~12 m or mine") — on a street parked both sides one is always within 12 m.
- The town itself is 158 materials in ~480 draws after plan 163's merge by look: cells × looks. What those looks are
  (walls by kit, windows, roofs, street furniture) is phase 0's finer census.

## The idea

**Fewer draws, the same pixels.** Three levers, by what they give:

1. **A person past arm's reach as a few draws, not twenty.** Past ~5 m nobody reads a shoe's lace as its own mesh.
   Everyone but the few nearest drawn as one merged skinned mesh of their own pieces (their `lod1` indices, plan 162)
   and one more for their hair — their colours and patterns kept — and one shadow of it. A crowd's people
   724 draws → ~250.
2. **A parked car as its mid model until someone's at it.** The near model (150–200 draws: engine, cabin, every
   trim) only for the car I'm in, getting into, or within ~5 m of. And the near model itself merged in Blender to
   ≤ 40 draws (plan 162's phase 7), the bikes to ≤ 10 (its phase 8).
3. **The town's looks made fewer.** The same merge plan 163 did, one step up: the kits' materials that differ only
   by a texture or a tint drawn as one (the library's texture array, a tint by vertex), cells sized by what's in
   them. ~480 → ≤ 250. And the walk of 10,000 objects for their matrices skipping what never moves.

What it should give (from the laps above, at ~14 µs a draw on High and ~27 on the M1's proxy):

| | now | after |
|---|---|---|
| High, crowd | 35 fps (main 27.3 ms) | ≥ 55 (≤ 17.5) |
| High, town | 53 | 60 |
| M1's proxy, town still | 34 (26.4 ms) | ≥ 55 (≤ 17) |
| M1's proxy, crowd | 20 (46.4 ms) | ≥ 35 (≤ 28) |
| Medium 120, town / crowd | 84 / 48 | ≥ 105 / ≥ 75 |

The M1's proxy won't reach 60 with 20 people within 6 m by draws alone: its poses, matrices and logic are 15 ms
before anything's drawn. F5 a: ≥ 35 there is taken; people look the same on every setting.

## Forks (decided 2026-12-05: **F1 a · F2 a · F3 a · F5 a · F6 b**)

- **F1 A person at 5–11 m.**
  - (a) One merged mesh of their own pieces, colours and patterns kept by one shared outfit material (each piece's
    colours and pattern read by a piece number on its points). The same look; the most work.
  - (b) Merged, each piece its flat colour: patterns gone past ~5 m (a plaid shirt reads as its main colour).
  - (c) No merge: only the nearest 6 as today, everyone else the coarse far figure from 5 m (today from 11 m).
- **F2 A person's shadow.**
  - (a) One shadow each, of their merged mesh: coat, skirt and hair still in the silhouette.
  - (b) One shadow each, of the far figure: the body's shape only.
  - (c) As today: every piece casts.
- **F3 Near cars.**
  - (a) Both: a parked car its mid model until I'm within ~5 m or using it, and the near model merged in Blender to
    ≤ 40 draws.
  - (b) The distance rule only.
  - (c) The Blender merge only.
- **F4 The town's looks.** Decided by phase 0's census, not asked: the library's texture array where materials
  differ by texture, `BatchedMesh` where God mode edits, bigger cells where neither fits.
- **F5 The M1 in a crowd.**
  - (a) Take ≥ 35 fps with 20 people within 6 m on Low, ≥ 55 in town.
  - (b) On Low only, past the nearest 8 people the far figure from 4 m: toward 50 fps, coarser people in a crowd.
- **F6 Sign-offs.**
  - (a) Stills of people at 3, 6 and 10 m and of a parked car at 6 and 12 m, old beside new, before the people
    and car phases are kept.
  - (b) None: stills at the end.

## Phases (draft)

0. **The finer census.** `TRY=census` naming `tp.around`'s draws by kit, piece and look (today one line,
   `around/m:MeshStandardMaterial`), a person's by piece and pass, a car's by level. The bench's crowd also at
   10 people and at a 6–11 m ring (20 within 6 m is the worst case, not the common one). The laps as medians beside
   their means (a single freeze read as a steady lap — the woods' walk, 0dd471c6).
1. **Parked cars at their mid model** (F3). `car/cars.ts`: near for mine, the one I'm getting into or aiming at,
   and within ~5 m (back out past 6); the swap warmed ahead (`warm-model.ts`). The damage, the doors and the
   lamps a mid car shows checked at 6 m.
2. **One shadow a person** (F2). Past the hero range the pieces cast nothing; one mesh does.
3. **The merged person** (F1). *(not built: the 6–11 m crowd measured, see Built)* Made with the look (`chars/life.ts`, `lifeBodyPrep`'s budget a frame): the opaque
   pieces' `lod1` triangles in one skinned geometry on the body's skeleton, the hair's cards another; the outfit
   material (F1 a) or flat colours (b). Tier by distance with the hysteresis `setDetail` has; me, whoever I talk to
   and the nearest few always whole. Live cloth and face shapes only on the whole ones (as tier B today).
4. **People's own lap.** Full-rate poses for the nearest few in view, 30 Hz for the rest within 10 m (plan 137's
   rates are by distance alone: 20 people within 6 m all run every frame); faces and hands' fingers with them.
5. **The near car and the bikes in Blender** (F3 a/c; plan 162's phases 7–8): `build_cars.py` engine, cabin and trim
   merged (≤ 16 materials, ≤ 40 draws), tyres n 60 → 40; `bwheel.py` and the bikes' merges (≤ 8 materials, ≤ 10
   draws still). Every damage spec and the `/dev/cars` sheet.
6. **The town's looks** (F4). By phase 0's table: materials one where only a texture or tint differs, cells by
   content. The depot's 19 materials and the builder's rows with them.
7. **Matrices.** `lazyMatrices` skipping whole static roots (the town's cells, the kits, parked far cars) by a flag
   set where they're built, cleared by what moves them (God mode, a door). 4.3 ms on the M1's proxy → ≤ 2.
8. **Checks.** The bench back to back with 0dd471c6 (High, the M1's proxy, Medium 120; town, crowd, lot — one run
   each side, a second only where they disagree); stills side by side for people and cars; the localized specs
   near each phase (people-3d, wardrobe, cloth, car ×3, bikes, damage, godmode-vehicles); the memcheck. The cost
   section.

## Built

**Phase 0 (2026-12-05): the finer census.** The bench's census names an unnamed mesh by its material's kind
(`+map`, `+vc` vertex-coloured, `+inst`, `+cut`, `+clear`, `+pool`, `+card`); `CROWD=<n>` and `RING=<nearest>,<step>`
set the crowd (RING=6,1.7: four rings 6–11 m). The laps stay means: read `over50` and the p95 beside them (one
freeze reads as a steady lap).

Main Street's `tp.around`, 491 draws a frame (a page tally of `renderBufferDirect` under `around.root`, 3 s):

| What | Draws | Materials | Triangles |
|---|---|---|---|
| The trees' pools (instanced, cut: near, mid, far kinds a 64 m cell) | 104 | 2 | 718k |
| Their impostor cards | 24 | 1 | 17k |
| Plain-coloured pieces, a material a colour (`still` 62 + unnamed 51) | 113 | 63 | 262k |
| Vertex-coloured and textured (the land's blocks, the kits' library walls) | 52 | 6 | 122k |
| Vertex-coloured, plain | 49 | 10 | 83k |
| Small textured things, each its own material (26 of them, 2.2k triangles in all) | 27 | 26 | 2k |
| Instanced boxes | 24 | 3 | 217k |
| The library's named materials (concrete, brick, slate, clapboard…) | ~32 | ~12 | 15k |
| Kart Park, rooms, glass, the rest | ~66 | — | — |

So F4: **the plain-coloured pieces by vertex colour** (113 draws of 63 materials → a draw a cell), **the trees' pools
past the near ring in bigger cells** (128 draws for three kinds of spruce), and **the 26 one-off textured materials**
found and shared. No texture array needed: the library's materials are already ~32 draws.

**Phase 1 (2026-12-05): parked cars at their mid model.** `car/cars.ts`: a parked car's whole model only within
5.5 m of me or of the camera, whichever's nearer (4 m on Low; it was 14 m round the camera, 8 on Low), back to its
mid one past 7.5 m. One just hit — its dents, holes or chains changed — keeps the old 14 m for 20 s: a whole model
takes a dent as it is, a mid one is made again. Main Street on High: the cars' draws 213 → 84, the main pass 8.7 →
6.3 ms, the main thread's frame 14.5 → 11.9 ms, 58.8 → 59.9 fps. Low was at 8 m already: no change there.

**The crowd at 6–11 m, measured (`RING=6,1.7`), and F1 dropped.** 20 people in four rings 6–11 m round me: High
**59.3 fps** (main thread 15.6 ms), the M1's proxy 28 (33.4 ms). Their draws: 93–110 in the frame (~5 a person:
plan 161's tier B and plan 162's far figure from 11 m) and 129 in the shadow pass. A merged same-look person there
saves ~80 draws — 1.1 ms on High, 2.2 on the M1's proxy — for this plan's hardest phase: **not built** (the user,
2026-12-05). What the M1's proxy pays at that ring is the rest: the main pass 17.6 ms for 631 draws (the lot and
grounds ~300, cars 121), people's poses 3.9, matrices 3.8, logic 3.5.

The tight crowd (20 within 2–5 m) is everyone whole, by distance: 461 draws in the frame and 244 in the shadow
pass. What's left for it: one shadow a person (phase 2), and a whole person's small pieces.

**Phase 2 (2026-12-05): one shadow a person.** `chars/life-shadow.ts` + `chars/life.ts` (`oneShadow`): once a look
is whole, the pieces that cast the plain way (the body, each of the shoes' pieces, clothes, a hat, a bag) give their
far index's triangles to one skinned geometry a side, on the person's own skeleton, drawn only by the shadow pass
(the layer of `tp/below-cull.ts`); those pieces stop casting. A piece with its own depth look — hair cards cut by
their picture, cloth that's displaced — keeps its own shadow draw. Brows' and lashes' groomed cards no longer cast
(a shadow of an eyelash). One person a frame at most, not sooner than 12 ms after the last. Me on the lot: 8 shadow
draws → 3, the shadow the same in the stills. The tight crowd on High: people's shadow draws **257 → 65**, the
shadow pass 2.8–3.1 → 1.4–1.6 ms; the rate as it was (33 → 34 fps: the main pass's 455 draws of whole people are
what's left there).

**Phase 7 (2026-12-05): the quiet parts.** `tp/lazy-matrices.ts` (`quiet`, on the surroundings' root in
`tp/sky.ts`): the town round me is ~3,550 objects whose matrices' inputs were compared every frame — 0.7 of the
walk's 1.4 ms on High — and in two seconds one of them moved (a sprite). Under a quiet root a group of 8 children
or more takes them in turns: each pass the ones something moved in within the last 30 looks, the big groups among
them (each takes its own turns), whatever gave the floor's cull something, and a quarter of the rest in turn, each
of those whole. A thing added is looked into at once (`Object3D.add` tells every such group over it); one that
starts to move where nothing did shows it up to three frames late, once. Main Street's matrices: High **1.7 → 1.1
ms** (walking 1.8 → 1.4), the M1's proxy **4.0 → 2.9** (walking 4.3 → 3.3). Not the ≤ 2 ms written above: what's
left is the people's bones and the cars, which do move.

**Phase 6 (2026-12-05): the town's looks — where the draws were, and three of them.** The census by owner said
what Main Street's ~480 draws under `tp.around` are: the **Kart Park, 317 m off, 169** of them (a material a
colour and a finish: 33 a cell merged, and 50 pieces alone with theirs not merged at all; 20 signs each with its
own canvas); the far blocks' **trees 69** (a draw a kind a block, three kinds); the land's blocks 47; the kit
buildings ~74 (12 a near one, 6 a far one); the props ~45. Built:

- **Paint** (`tp/merge-static.ts`, `Paints`; the Kart Park's merge in `tp/grounds3d.ts`; `?paint=off`): a plain
  piece — a standard material with a colour, a roughness and a metalness and nothing else — drawn by one material
  whatever its colour and finish: the colour on its points (16 bits a channel), the roughness and metalness a texel
  of a 256-entry palette picture read by three's own `roughnessMap`/`metalnessMap` (no shader of ours; the finish to
  1/255). And what a cell's merge leaves alone (a mast's lamp with its own glow) merged across the park. At the park
  **440 → ~300 draws**, from Main Street **169 → 98**; the stills the same. Only where the materials aren't yet
  patched when they're merged — the park's are; a district's are patched first, so its plain pieces stay a
  material each (few: the town's are vertex-coloured kit pieces and pictures).
- **The far trees by squares** (`tp/grounds-stream.ts` `fillFar`, `FAR_TREE_CELL` 256 m; `?fartrees=block`): the far
  blocks' birches, bare trees and spruce cards a draw a kind a square, a square made again whole when its blocks
  change. Main Street **69 → 24 draws**; the tree line the same.
- **A parked car's plain parts** (`tp/car/glb.ts` `baked`): the mid file's baked `plain` mesh a part each got its
  own material as it was read, so the parked car's merge left them a draw each — one material again, as the file's
  was: a parked mid car **27 → ~12 draws** (the lot's four: 105 → 52).

Left of F4: the 20–30 signs each with its own canvas (an atlas), the kit buildings' far levels (6 draws for ~900
triangles: their library textures), the land's blocks.

**Phase 5: not built as written.** The parked cars' draws were the mid model's unmerged parts (above), not the
whole model's: with phase 1 a whole car is the one I'm at. Its ~100 draws in Blender (`build_cars.py`: engine,
cabin and trim merged) and the bikes' are left — plan 162's phases 7–8 still.

**Phase 4: not built.** A 30 Hz cap on the poses of the people past the nearest few saves nothing where the frame
is short of its rate: at 35 fps a frame is 28 ms, every frame is already under 30 Hz, and half of that — 17 Hz at
3 m — shows. It would only take load off frames that already hold 60.

**Phase 8 (2026-12-05): the checks.** One bench run a side (`e2e/frame-budget.mts`, `TRY=census`, lot, town and
crowd on High, the M1's proxy and Medium 120; the build of ddf1c214): the cost section. Live, as Bia on that build
(`e2e/zz-p161-eval.mts`): the Kart Park's four paint materials carry the Grounds' program key (patched as every
other thing of the Grounds is: the snow, the fog); a thing added deep under the town has its matrix the next frame;
a thing moved there with no one told shows within four passes — and that check found phase 7 late a **second**
time on a thing that keeps moving, where a group of many sits under a child of few (the child's turn took the whole
group in one go, so the group never learnt which of its own children had moved): fixed in 215c27a9 with its test
(`lazy-matrices.test.ts`, red on the code before), 24 things moved twice each live: late once (≤ 3 frames), then
the next pass. Stills side by side, phase 1's build against the last: a person's shadow, the Kart Park, the lot's
parked cars from two sides, the far tree line, the woods — the same. The memcheck: see the cost section.

**The localized specs, run after (2026-12-05, the last build, the dev world exported before and brought back
after):** green — `people-3d`, `wardrobe` ×3, `car` ×3, `car-look`, `godmode-buildings`, `godmode-select`,
`godmode-vehicles`, `godmode` (publish and roll back), `grounds` ×4, `kart-layout`, `kart-park`, `lighting` ×4:
God mode placing, moving and removing with the quiet pass on is in those. `sway` was red on this build **and on
phase 1's**: its made satchel is rigid on the pelvis since plan 134 phase 4 (`tools/art/life/extras.py`
`side_bag`), it never swung — the spec now wears the backpack (548e8a58), green. `godmode-redraw` is flaky on
both builds (a 33 ms frame against its 25: 2 red of 7 runs on phase 1's build, 4 of 9 on the last; the same with
`?fartrees=block` and `?paint=off`): a frame's margin on this machine, not these phases', left as it is. **Not
run:** the bikes' and the damage's checks — they are scripts that play as Ana (`e2e/*.mts`), not specs.

**Phase 9 (2026-12-05): what the M1's profile points at.** A CPU profile of Main Street on the M1's proxy
(`PROFILE=1`): three's own render 38 % of the frame (`renderBufferDirect` 22 %, the render list 9 %), the lazy
matrix pass 8 %, outside JS 27.5 %. Phase 1 → 8 took 173 draws and 7.1 ms off that frame: ~30 µs a draw there.
- **A parked bike** (`tp/bike/model.ts`, `car/cars.ts` `BIKE_FAR`): it was a draw a material, 23, out to 140 m —
  five of them stand on Main Street. Still, its plain pieces are one mesh a side (23 → 17 at it); past 30 m (in
  again at 26) all of it is one mesh, its colours, roughness and metalness on its points (`car/far-fleet.ts`'s
  material), the clear lens and the spokes' cut-out disc left out (a first try drew the disc whole: grey plates
  for wheels at 44 m — seen in the stills). 23 → 1; `?bikefar=off` the old.
- **Sparse tree kinds by the square** (`tp/grounds-stream.ts` `TREE_SPARSE`): a far block's kind with ≤ 48 trees
  in its 256 m square goes into the square's pool, not its 64 m cell's (a draw a kind a cell for a handful of
  trees): 83 → 74 of Main Street's tree draws. `?sparse=off` the old.
- Together **529 → 471 draws** from Main Street on Low (a frame's own count, the same spot and hour).
- **Sized and not built.** *The kit buildings' far cells merged across cells*: four cells are in view from Main
  Street, 13 draws over 9 materials — 4 draws to win. *The Kart Park by bigger merge cells*: 97 → 100 / 95 / 83
  draws at 144 / 96 / 400 m — its draws are its materials (20 pictured boards, 14 lamps with their own glow, the
  bridge, the gantry), not its cells; tried and taken out. *The near car at load* (phase 5 without Blender): of a
  saloon's 160 pieces 68 are plain (chrome, rubber, steel, the gaps: 16 kinds), and what could safely be one mesh
  a part — not the wheels (the rim's colour, the discs and a changed wheel are found by name), not the lamps'
  reflectors (a shot finds them), not the body's chrome and rubber (the rear bumper is cut out of them) — is ~30
  draws of the ~138 drawn, on the one car I'm at; a burnt one's chrome would stay bright (the far material takes
  its roughness from its points). Not built: the plan's ≤ 40 is its materials (trim, vinyl, dash and the
  underside each their own picture; 50 materials), an atlas and a re-export of every car in Blender — a plan of
  its own.

## Cost section

One run a side, the same machine and settings, 2026-12-05: phase 1's build (720c5c95 — the parked cars already at
their mid model) against the last (ddf1c214; 215c27a9's fix changes no number). "12-05" is the bench at the top of
this plan (6ab4b710), fps only.

| | 12-05 fps | fps | main ms | GPU process ms | matrices ms | shadow ms | objects |
|---|---|---|---|---|---|---|---|
| **High 2×** town still | 53 | 59.9 → 59.9 | 11.9 → **10.4** | 16.8 → 16.7 | 1.7 → 1.1 | 0.8 → 0.6 | 9,694 → 8,973 |
| town walk | 54 | 56.0 → 52.2 | 16.7 → **11.3** | 18.0 → 17.7 | 1.8 → 1.3 | 0.7 → 0.6 | 10,075 → 9,538 |
| crowd (20 within 6 m) | 35 | 33.1 → **38.8** | 27.9 → **24.0** | 30.4 → 26.9 | 2.0 → 1.5 | 2.8 → 1.3 | 11,158 → 11,417 |
| **The M1's proxy, Low** town still | 34 | 31.7 → **35.1** | 29.4 → **22.3** | 16.4 → 10.7 | 4.0 → 2.9 | — | 9,834 → 9,317 |
| town walk | 28 | 28.0 → 29.2 | 31.0 → **23.5** | 12.1 → 11.3 | 4.3 → 3.0 | — | 10,017 → 9,384 |
| crowd | 20 | 18.1 → **23.5** | 51.9 → **40.1** | 21.8 → 18.1 | 4.6 → 4.0 | — | 10,688 → 11,185 |
| **Medium 120** town still / walk | 84 / 74 | 89.8 / 83.3 | 10.4 / 9.7 | 11.0 / 11.4 | 1.4 | 0.7 | 9,678 |
| crowd | 48 | 48.8 | 19.8 | 20.5 | 1.5 | 1.1 | 11,438 |

- **Draws**, counted by owner over a second of frames (the bench's own column reads one frame, shadow refreshes and
  all: 1,333 and 869 for the same still town on phase 1's build, 692 and 697 on the last): the lot's four parked
  cars 213 → 84 → 52; Main Street's Kart Park 169 → 98 and far trees 69 → 24; a crowd's shadows 257 → 65. A whole
  person is still 22 draws (13 opaque, 9 see-through).
- **The lot** (nothing here was aimed at it): High 60.1 fps at 8.4 ms, the M1's proxy 57.0 at 16.0 ms, Medium 97–108.
- **What F5 asked and what's there.** The crowd on the M1's proxy: wanted ≥ 35 fps, **23.5** (40 ms of main thread;
  the frames over 50 ms 53 → 3). Main Street there: wanted ≥ 55, **35 standing, 29 walking**. On High the town
  holds 60 standing; walking it reads 52–56 run to run with the main thread at 11 ms — the frames it drops are the
  walk's own (the storey lap, the blocks coming in), not the draws. The crowd on High is the GPU's as much as the
  main thread's now (26.9 ms of GPU process a frame).
- **Heap**: the bench's reading at each stop depends on the stops before it (1,392 → 1,530 MB at the still town
  with the lot run first this time; 1,291 on phase 7's run of the town alone): not a figure to compare. The
  memcheck is: three cycles on the last build (the short car's life,
  no long road; `e2e/memcheck.mts`), every line ok — the page's heap 1,526 → 1,547 MB against the warm cycle
  (allowed +153), geometries 4,164 → 4,212, textures 618 → 615, programs 367 → 364; the world-server's heap
  236.1 → 236.5 MB.
- **What it cost in code**: `chars/life-shadow.ts` (one geometry a person a side), `tp/lazy-matrices.ts`'s turns,
  `tp/merge-static.ts`'s paint, `tp/grounds-stream.ts`'s `fillFar`; three flags to see the old way
  (`?paint=off`, `?fartrees=block`, phase 1's car range in `car/cars.ts`).

**Phase 10 (2026-12-05): the Kart Park's cells drawn whole from past it** (asked for as "the park's far form").
The form first meant — everything of it one mesh past ~250 m, its pictures a colour — didn't survive its census:
the park's own box is 338 × 834 m and Main Street is 158 m from its edge, its pictured pieces are 30 m banners and
striped kerbs that read at that range, and a copy of its 283,000 triangles is ~34 MB. Built instead
(`tp/merge-static.ts` `wholeOf`, `parts/culling.ts` `kartFar`, `?kartwhole=off` the old): the merged cells of one
material share one set of points — each cell's mesh draws its own run of it, its bounds its own, culled a cell at
a time as before — and one hidden mesh a material draws all of it; past `KART_NEAR` (150 m: every cell in view or
none) the view shows the whole for the cells, for that render only (`Culling.viewShown`, off again in
`scene.onAfterRender`). The same points, nothing copied twice, no pixel changed: the paint's 24 draws → 6, the
ink's 6 → 3 — **98 → 75** of the park's draws from Main Street. Its test in `merge-static.test.ts`.
- **What the stills showed**: from that spot the park isn't in the picture at all — it is behind the bank. A count
  of each draw's samples that passed (`ANY_SAMPLES_PASSED` round every draw of a frame, the build before this
  phase): **~370 of the frame's 646 draws put no pixel on screen** — the park's 99 of 99, 152 of 245 of the
  scene's own (parked cars, insides, the bus), 57 of 131 of the land and trees, 47 of 120 of the town's pieces.
  Nothing in the game leaves out what a building hides (only what's outside the view, past the view distance or
  behind my own floor's walls).
- **And what the bench showed** (the M1's proxy, Main Street, back to back with the build before phase 9, twice a
  side after a warm run): the frame's draws 639–662 → 562; standing 34.2 / 37.7 → 38.5 / 37.7 fps, the main thread
  26.5 / 24.1 → 23.8 / 24.2 ms; walking 35.6 / 33.7 → 36.2 / 35.0. **Eighty draws fewer and the frame within a
  run's spread of where it was**: these far draws were the cheap ones (a few triangles, the same program again),
  nearer 10 µs each than the 30 phase 1–8's average gave. So the count of draws alone isn't the M1's town frame.
- **Memory**: the memcheck on it, five cycles (the short car's life, no long road), every line ok — the page's heap 1,487 → 1,529 → 1,552 → 1,569 → 1,562 MB (a three-cycle run before it read +74 MB on its last cycle: the spread of a cycle, not a trend), geometries 4,145–4,263, programs 359 → 351. The cells' own copies of their points are let go as the shared set is made: the park holds what it held.

**After phase 9** (aa144a8e, one run a side against the table's last column, then Main Street on the M1's proxy
twice more a side, back to back): Main Street's frame 641 → 588 draws on Low, 692 → 647 on High. On the M1's proxy
standing 37.2 → 38.1–39.0 fps, the main thread 24.5 → 23.3–24.0 ms; walking 35.3 → 36.0–36.6, 25.5 → 24.4–24.9
(this pair's own runs: the table's 35.1 and 22.3 were another hour's, and a first run with a storey loading in it
is left out). Medium 120 there 89.8 → 102.8 standing, 83.3 → 86.8 walking; High 59.2 standing, 57.2 walking. The
crowd and the lot as they were (nothing here was theirs: the crowd 37.4 on High, 21.6 on the M1's proxy, 49.6 on
Medium — within a run's spread of the table). A millisecond: the town's draws that were cheap to take are taken.
The memcheck on it, three cycles (the short car's life, no long road): every line ok — the page's heap 1531.6 → 1551.9 MB against the warm cycle, geometries 4039 → 4064, textures 616 → 609, programs 354 → 351; the world-server's heap 236.2 → 236.8 MB. The unit tests near it (`lazy-matrices`, `merge-static`, `culling`, `street-bounds`: 43) and the type-check pass.

**Left, by what the numbers say:** the crowd is people — 22 draws each and their poses (people 6.1 ms + matrices 4.0
of the M1's 40); F1's merged person was dropped on phase 1's bench (the 6–11 m ring, where it would apply, already
holds), so the next step there is fewer draws on the *near* person (the 9 see-through ones: brows 5, lashes 3
could be one card set) rather than a far stand-in. The town on the M1 is `main` — three's own render list and
draw calls for ~590 draws now. Phase 9 sized the rest: the kit buildings' far levels are 4 draws, not worth it;
the Kart Park's ~97 from Main Street are its own materials (a far form of it, one mesh past ~250 m with its lamps
kept, would be ~50 of them); the signs' atlas ~20; the land's blocks 47; the near car a plan of its own in
Blender. Together they are perhaps 3 ms of the ~6 the M1 is short of in town (24 ms of main thread against the 18 a 55 fps frame has): the rest is the frame's whole main thread (three's
render 38 % of it, the matrices 8 %, the game's own logic and people the rest), not one owner's draws. Phase 10's
count says where to look next: more than half of that view's draws are behind buildings — leaving out what the
town hides (its buildings as occluders) is a plan of its own, and what it would give in milliseconds isn't
measured: phase 10's 80 draws gave under one.
