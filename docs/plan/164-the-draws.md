# Plan 164 — the draws: a crowd and the town at the frame rate

**Status:** planned 2026-12-05. Forks decided one by one 2026-12-05: F1 a (**dropped 12-05 after phase 1's bench: see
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

## Cost section

To be written with phase 8 (plan 161's rule): draws, objects, main ms, GPU ms and heap at the town and the crowd,
against 0dd471c6.
