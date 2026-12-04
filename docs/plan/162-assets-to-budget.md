# 162 — Assets to budget: the 245 files re-authored in Blender, with LODs

Ask (2026-12-04): plan 161's fork F7 a, left for its own plan — "re-authored in Blender to budgets with baked LODs
(person LOD1 ~30k, shoes ≤ 4k, chair ≤ 2k, window ≤ 600, car ≤ 8 materials)". Plan 161 phase 9 gave every asset kind
its numbers (`ASSET_BUDGETS`, `apps/client/src/perf/budgets.ts`), a build-time table of the files over
(`tools/asset-budgets.mts`) and a red line in the frame stats for a file loaded over; this plan brings the files in
and turns the check on (`--strict`). The user wants the game "perfect" and decides forks one by one.

Builds on plans 131–136 (the body, hair, clothes, live cloth: `tools/art/life/`), 92/110/160 (the car build, kit,
liveries: `tools/art/cars/`), 101 (bikes: `tools/art/bikes/`), 79–84/116 (guns, first-person: `tools/art/guns/`),
161 (the bench, the budgets, the far fleet, the mid collapse).

Status: **written 2026-12-04; forks decided by the user 2026-12-04, one by one, all as recommended: F1 a, F2 a, F3 a,
F4 a, F5 b, F6 a, F7 a, F8 a.** Go-ahead 2026-12-04, trimmed (the user, on the recommendation to cut what doesn't
show in the frame): **phases 0, 1, 3, 5, 6 and 10 to build; 2, 4, 7, 8 and 9 deferred** (below).

## What's over (2026-12-04, `node --experimental-strip-types tools/asset-budgets.mts --all`)

245 files over. By kind, the average of the files over against its budget:

| kind | over | what breaks (average of those over) | MB of those over |
|---|---|---|---|
| garment | 90 of 128 | 17.3k triangles → 12k (tops 17–22k, outers 19–26k, bottoms 15–18k); 10 extras/eyewear on materials (5–11 → 4) | 79 |
| car | 67 of 85 | near (27): 70k tris → 60k, **43 materials → 8**, 124 prims → 60; mid (26): 14k tris (in), **34 materials, 83 prims**; far (14): 13–34 materials; lightbar 13 | 41 |
| bike | 26 of 30 | near (13): 37.7k tris → 20k, 18 materials, 50 prims; mid (13): 16 materials, 44 prims | 10 |
| shoes | 22 of 22 | **22.6k triangles → 4k** (×5.6), 6.4 materials; 0.5–1 MB → 0.5 | 15 |
| hat | 18 of 26 | 11.5k → 6k; bucket/cap/trapper/pompom 1.0–1.7 MB → 1 | 18 |
| hair | 17 of 64 | 49.5k → 40k (the long and curly styles) | 114 |
| gun | 3 of 9 | daybreak 25k / 9 materials, sniper 19k, revolver 15.2k / 17 prims | 0.5 |
| beard | 2 of 14 | beard-full 17k → 12k | 10.5 |

Bodies (2), animals (34) and kits (74) are in. The MB column barely moves at budget (~290 → ~285 MB): the weight on
disk is hair's and garments' morph targets (plan 161 phase 8), not triangles. This plan is about what's drawn.

## What each kind costs in a frame (measured 2026-12-04)

`apps/client/e2e/zz-p162-knock.mts` (local, untracked like the other `zz-` probes; phase 0 folded its knock-outs into
`e2e/frame-budget.mts` as `TRY=` entries) — the frame budget's bench with knock-outs: every mesh of a kind not drawn (its
geometry's draw range emptied, again every 200 ms for what arrives), measured 5 s, put back, **a plain window between
every knock-out** (`none`, seven of them a place: the baseline is their mean). On the plan-161 prod build
(`.next-prod2` on :3109), the dev world, as Bia, `?dynres=off` (dynamic resolution held the crowd at 0.7 of its
pixels in a first pass and hid what moved). Numbers: `162-knock.json` (each knock-out's window; the plain windows share one key there, their mean is the table's).

GPU-process ms a drawn frame (fps):

| place | baseline (7 plain windows) | shoes off | hair off | hats off | garments off | **all people off** | cars off |
|---|---|---|---|---|---|---|---|
| High, crowd (20 round me) | **33.5** (29.7) | 30.9 (32.5) | 29.1 (33.7) | 34.1 (28.7) | **25.0 (40.0)** | **14.7 (47.3)** | 30.4 (32.3) |
| High, Main Street | 16.7 (60) | 16.8 | 16.6 | 16.8 | 16.0 | 14.4 | **14.0** |
| M1 proxy, crowd | 18.1 (21.1; main 44.8) | 18.1 | 16.2 | 17.9 | 13.7 | 9.6 (21.7; main 42.6) | 17.3 |
| M1 proxy, Main Street | 8.5 (40.2; main 22.7) | 8.5 | 8.6 | 8.6 | 8.3 | 8.4 | 8.4 |

What it says:

- **On High the crowd is GPU-bound, and people are over half its GPU** (~19 of 33.5 ms): garments ~8.5, hair ~4.4,
  shoes ~2.6, hats nothing measurable, the body and the rest the remainder; cars ~3. Plain windows ran 32.4–36.8 ms.
- **At budget, by the triangle cut of what's over** (garments −35%, shoes −82%, hair −19% on 17 styles of 64, hats
  −48%): the crowd's GPU ~33.5 → ~28 ms (garments ~−3, shoes ~−2, hair and hats ~−0.5). A **person's LOD1** past ~7 m
  (F4: ~150k → ~35k) is the bigger lever wherever people stand back — the crowd's ring, a street, the café — up to
  most of the ~19 ms for those past 7 m. Neither alone puts the crowd at 60 on High: it's also its 2× pixels (it ran
  at 0.7 with dynamic resolution on).
- **The M1 proxy's crowd is main-thread bound** (45 ms; GPU 38% busy): its triangles aren't what holds it. A
  knock-out empties the draw range but keeps three's work for each draw (program, uniforms, bindings), so **this
  bench doesn't measure what fewer materials save on the main thread**. Plan 161 phase 7 did: ~30 µs a draw on the
  M1 proxy (~12 on this Mac). A person's shoes are 9 draws (→ 4), a mid car 32–43 after the runtime collapse (→ ≤ 12
  with F5), a near car ~150 (→ ≤ 40): each mid car in view ~0.8 ms of the M1's main thread, the crowd's shoes ~3 ms
  (20 people × 5 draws × 2 passes).
- **Main Street** is neither people nor cars on the M1 (each knock-out within its noise); on High cars are ~2.7 ms
  of its 16.7 ms GPU — the near and mid cars' triangles and their glass.
- So: **people's triangles (garments, shoes, LOD1) are the GPU win; vehicles' materials are the M1's main-thread
  win**; hats, beards, guns and hair are for the budget's sake (and the next plan's headroom), not the frame.

## How each kind is made (read 2026-12-04)

Every kind is modelled in code in Blender; nothing is a downloaded mesh. Re-running a script regenerates everything
the file carries.

- **Garments** — `tools/art/life/sew.py`: a hull round the body, voxel-remeshed (`voxel_size` 0.0085), smoothed, a
  cloth sim (36 frames + 50 lowering the arms), `thin()` decimating to the spec's `"faces"` (quads; default 7000,
  6000–9000 by garment — ~14k triangles), then hems, ribs, bands and cuffs built on top: the tee 17.9k, the coat 22.5k.
  Carried and regenerated: body-shape and corrective morphs (8–12, barycentric on the skin, < 4 mm dropped), skin
  weights from the skin under each point, `_off`, `_wear/_neck`, the live cloth's `_cloth/_clotho` and `.cloth.json`
  (plan 135), `hides/tucks/lifts` (body points, matched by position — independent of the garment's mesh). The
  client works out the layering cuts, hair under a hat and merges at runtime. `build_all.sh` doesn't run sew.py;
  the 40 sewn garments × 2 are run by hand, two sims each. Extras/eyewear (`extras.py`): a mesh and a material a part,
  no decimation — why they break 4 materials.
- **Shoes** — `shoes.py`: a last tube 56 × 44 thickened by SOLIDIFY, sole 80 × 22, laces as 8-sided tubes, eyelets
  10-segment rings, stitches a quad each; `game_ready` decimates each part to `BUDGET` (upper 9000, sole 5200,
  stitch 6000 **never decimated**, laces 2600, trim 2600, outsole 2200, …) — ~33k by design, 20–30k as built.
  Materials a part (up to 9). UVs in metres, box-mapped, the upper in the material library's cloth or leather.
- **Hats** — `hats.py`: crown 72 × 26 (~3.7k), thickened (×2), brims thickened, stitch rows, tubes; **no
  decimation**. Every head shape over 0.8 mm carried (the cap 21).
- **Hair, beards** — `groom.py`: cards on two shared strand sheets; `layers(k, w)` 380/360/380/140 cards × k (long,
  wavy, swept 1.3, waist 1.4) + `STRAY` 150; afro rings, locs/twists tubes; points a card `clamp(len/3.5, 4, 12)`.
  beard-full 1400/1300/450 cards. ~2 min a person.
- **Cars** — `tools/art/cars/build_cars.py`: near is `dress()` merged by (group, kind), **a Blender material a
  kind**: paint, 7 livery zones, 5 lamp emitters, glass/windscreen/3 lenses/reflector, chrome/trim/gloss/rubber/gap/
  grille, tyre/rim/steel/disc/caliper, under, 5 engine kinds, 10 cabin kinds, screen, plate, collider = ~50. Mid is
  re-modelled at lower segments (`kit.SEG` 0.5, `bodies.STEP` 3.5, `parts.NEAR` off) — already 14k triangles, its
  problem is materials and primitives. Far is decimated to ~1,500 by kind. Work vehicles decimated to 17k / 1.5k.
  Triangles: paint 20k, tyres 11k (`parts.tyre(n=60)` with tread blocks), trim 11k, rims 6.6k; knobs `kit.SEG`,
  `bodies.STEP/RES`, the tyre's `n`.
  **The client finds ~15 things by material or node name** (`tp/car/glb.ts`: `prepare`, `splitLamps`,
  `ownMaterials`, `findScreen`, `tagPanes`, `openingOf`, `policeMarks`, `collapse/plainLook`, `setBurnt`,
  `splitRearBumper`, `adopt`, `wheelsOf`, `buildFar`, `farLivery`; `far-fleet.ts`; `bike/model.ts`): paint colour
  and wear, each lamp keyed and split by side (to break one), panes by door (to crack one), zones (a canvas each),
  the tyre (flat), screens and plates (canvases), burnt, dents as morphs on the paint, parts as pivot nodes (doors,
  bonnet, boot, bumpers, mirrors, wheels). Plan 161 already collapses a mid car's untextured opaque kinds into one
  vertex-coloured mesh at runtime (41–60 → 32–43 draws) and draws far cars as one instanced primitive a body.
- **Bikes** — `tools/art/bikes/` on the car kit: wheels at n = 60–72, chrome spokes and bars 14.7k on the town
  bike; mid already swaps spokes for an alpha disc. `check_glb.py` still asserts the old near ≤ 45k.
- **Guns** — `tools/art/guns/guns.py`: daybreak's brass 16.8k (lathes at n 40–48, 48 rivets as spheres), the
  revolver's six rounds each a node (shown by ammo — 17 primitives), the sniper's fluted barrel n = 36. **One file
  is both the first-person view model and everyone's gun in the world** (`guns3d.ts lifeGunModel`).

What people draw today by distance: everything within 3.5 m; half the hair's cards to 11 m (`setLight`); tier B past
6–7 m (no teeth, tongue, lashes, brow edges; shoes' small parts cast no shadow); past 11 m the **far figure**
(`person-{man,woman}-far.glb`, ~4–5k triangles) — **still the November MakeHuman figure**, never rebuilt for the
Blender Studio body. No garment, shoe, hat or hair file has a baked LOD. A dressed person within 11 m is ~110–150k
triangles (body 31k, top 18k, bottom 16k, outer 22k, shoes 23k, hair 13–55k, hat 9–16k), drawn twice (view and
the sun's map).

Checks that disagree with `ASSET_BUDGETS` today: `world/look/life-budget.test.ts` (sewn 24k, quilted 28k, hair 58k,
beard 22k), `tools/art/bikes/check_glb.py` (near 45k), and `glbStats` counts the car's collider (never drawn) as a
material and its triangles. `assetKind` reads a car's or bike's level by folder only, so near, mid and far share one
budget.

## The idea

Bring each kind under its numbers **at the source** — the script that makes it — so a rebuild stays in, then give
the kinds that are drawn at a distance a baked level of detail, then turn `--strict` on so nothing comes back over.
Per kind:

- **Detail moves from triangles to the shared library.** Stitches, eyelets, quilting lines and tread are what blow
  shoes, hats and puffers past their budgets; they become strips on the existing metre UVs sampling a small shared
  "trim" texture (F2), and the meshes under them are decimated harder.
- **Garments** re-sewn at fewer faces (`faces` ~4,800 quads), the bands and hems lighter; every morph, weight,
  offset and cloth embedding comes out of the same run.
- **People get a level between full and the far figure**: each wearable writes a `-lod1` (~40% of its triangles,
  same morphs it needs, no cloth) from the same script, the person ~30–40k past ~7 m; and the far figure rebuilt on
  the Blender Studio body (F4).
- **Vehicles get their materials by level** (F5): a mid car ≤ 8 materials (the trim kinds baked to vertex colour in
  Blender — what `collapse` does at runtime now —, lamps one material with a lamp id per vertex, glass and lenses
  one), far one material, near only merged where the client never addresses a kind.
- **The budgets made right first**: by level for cars and bikes, the collider not counted, the view model's own
  number for guns (F7), one source of truth for the tests and `check_glb.py`.

## Forks

| # | Question | Options | Recommended |
|---|---|---|---|
| F1 | How to work and judge the look | **a)** straight through, a kind a phase, committed per phase; before/after stills of every file at 1 m, 3 m and 10 m and the bench's numbers at the end of each, judged by me — fixed without asking · **b)** a) but your sign-off on each kind's stills before the next | **a** |
| F2 | Where the small detail goes when its triangles go (stitches, eyelets, quilting, tread) | **a)** a shared trim texture: each row a thin strip on the metre UVs sampling one small KTX2 (stitch, eyelet, quilt seam, tread), the meshes decimated under it · **b)** per-file baked normal + AO maps from today's mesh (a second UV set a file, ~+5–8 MB to load, a second normal map in the wear material) · **c)** geometry only, decimated harder, rows dropped where they don't fit | **a** |
| F3 | Garments' number | **a)** 12k for all, as the budget says (`faces` ~4,800; puffers' quilting by F2) · **b)** 12k tops and bottoms, 16k for outers (coats, parkas, puffers: the layer over everything) · **c)** 18k for all — leave garments, do the rest | **a** |
| F4 | A person between full and far | **a)** each wearable and hair writes a baked `-lod1` (~40%) from its own script, used past ~7 m (`setDetail`), and the far figure rebuilt on the Blender Studio body · **b)** LOD1 made at load (meshoptimizer simplify in a worker, morphs kept) — no new files · **c)** none: budgets only, the far figure as it is | **a** |
| F5 | Vehicles' materials | **a)** every level ≤ 8 (near too): the client's by-name code moved to ids (lamp id, pane id, zone id as vertex attributes) · **b)** by level: mid ≤ 8 (trim baked to vertex colour, one lamp material with ids, one glass), far 1, near ≤ 16 (Blender merges only the kinds the client never addresses: engine, cabin, trim) · **c)** mid and far only; near as today | **b** |
| F6 | The mid car's triangles and the near's | **a)** near to 60k (tyres n 60 → 40, the paint's loft a step coarser), mid kept (14k, in) · **b)** near as today (70–92k; it's only near or mine), the budget raised to 95k | **a** |
| F7 | Guns: the view model is the same file | **a)** a `-lod1` for others' guns at the budget (15k), the view model keeps today's detail under its own number (30k) · **b)** one file at 15k for both | **a** |
| F8 | ~150 MB of new binaries in git | **a)** committed as now (the repo grows ~150 MB) · **b)** `public/life` to Git LFS first | **a** |

### Decided (2026-12-04, asked one by one)

F1 **a** (straight through, committed per phase, before/after stills at 1/3/10 m and the bench at the end of each,
judged and fixed without asking) · F2 **a** (one shared trim texture) · F3 **a** (12k for every garment) · F4 **a**
(baked `-lod1` for every wearable and hair past ~7 m, the far figure rebuilt on the Blender Studio body) · F5 **b**
(materials by level: mid ≤ 8, far 1, near ≤ 16) · F6 **a** (near cars to 60k) · F7 **a** (a gun `-lod1` for
others at 15k, the view model under its own 30k) · F8 **a** (binaries committed as now).

## Phases

**Deferred (2026-12-04): 2 (hats, beards, extras), 4 (hair), 7 (near cars), 8 (bikes), 9 (guns).** By this plan's own
knock-outs they don't move the frame: hats nothing measurable in the crowd, hair ~0.5 ms at budget (17 of 64 styles,
−19%), the near car drawn only within ~12 m or mine, bikes and guns a few in view at most. Their files stay in the
budget table as known over; `--strict` in phase 10 checks the kinds this plan brings in, with these listed as the
known exceptions until their phases are done.

0. **The budgets made right, the tools.** `ASSET_BUDGETS` by level (car near/mid/far, bike near/mid/far, gun view
   model and `-lod1`, the wearables' `-lod1`); `assetKind` reads the level from the name; the collider not counted;
   `life-budget.test.ts` and `check_glb.py` read the same numbers. `zz-p162-knock.mts` kept as the knock-out bench
   (`e2e/asset-knock.mts`; built as `frame-budget.mts`'s `TRY=none,noshoes,…` — the copy was 600 lines of it). **A before/after sheet** (`e2e/asset-sheet.mts`): every file of a kind on `/dev/anim`
   (people) or `/dev/cars` (vehicles) at 1, 3 and 10 m, today's file on the left, the new on the right, under the
   game's own light — the files from a git ref, no rebuild needed. The trim texture (F2 a): stitch, eyelet, quilt
   seam, tread, in the material library's KTX2 set, with a `trim` UV role the wear material reads.
1. **Shoes (22).** `shoes.py`: SOLIDIFY off (an inner shell at the opening only), the last 56 × 44 → ~28 × 20,
   sole 80 × 22 → ~40 × 10, laces as flat cards, eyelets in the trim texture, stitches as trim strips (6,000 → ~400);
   `BUDGET` re-set to sum ≤ 3.6k a pair; parts sharing a look merged (≤ 4 materials). Foot shapes, `hides`, the
   sole's measures and the lace joints regenerated. Saves ~18.6k triangles a person, drawn twice.
2. **Hats, beards, extras (30).** *(deferred)* `hats.py`: crown 72 × 26 → 40 × 14, the thickening only at the rim, stitches as
   trim, a decimate in `game_ready` like the shoes'. `groom.py`: beard-full's cards to ~70%. `extras.py`: a bag's
   parts one mesh, their looks by vertex colour on the library's materials (≤ 4).
3. **Garments (90).** `sew.py`: `faces` down by spec (7000 → ~4,800; quilted puffers' baffles by trim), hems, ribs
   and bands at half their rings; every garment re-sewn, both people, two sims each (by hand, in a loop script that
   checks each "wrote" line). Then the review sheets (`zz-review134.mts` modes LAYERS, HOOD, EDGES, COLLAR, WAIST,
   SKIRT, PIT) and live cloth checked on a walk (`?cloth=local` too). Fixed where a cut, a tuck or the cloth breaks.
4. **Hair (17).** *(deferred)* `groom.py`: the over styles' `k` and `STRAY` lowered, `nres` capped at 10 — to ≤ 40k, the look
   held by card width. The groom's half-card level (`setLight`) kept.
5. **People's LOD1 and the far figure (F4).** Each script writes `-lod1` beside its file (garments from the thinned
   sheet before bands, no cloth; shoes/hats decimated; hair at a third of its cards); `LifeLook` swaps a part's
   geometry past ~7 m (back within 6), same skeleton, the live shapes it keeps. The far figure rebuilt from the
   Blender Studio body (`build_bs.py`, vertex-coloured by outfit as today). A person within 11 m ~110–150k → ~35k
   past 7 m.
6. **Mid and far cars, work vehicles (F5 b).** `build_cars.py`: the mid's trim kinds baked to one vertex-coloured
   material (colour, roughness, metal — `farRM`, what `collapse` makes now), lamps one emissive material with a
   lamp id attribute and side (the client's lamp code reads ids), glass, windscreen and lenses one, cabin one atlas;
   far one material. The client's mid path reads the new attributes; `collapse` retired for files that come baked.
   ≤ 8 materials, ≤ 20 primitives a mid car.
7. **Near cars (F5 b, F6 a).** *(deferred)* Engine, cabin and trim kinds merged in Blender (≤ 16 materials), tyres n 60 → 40,
   the loft a step coarser (≤ 60k); paint, lamps, panes, zones, tyre, screens, plates, pivots as the client finds
   them. Every damage spec and the `/dev/cars` sheet.
8. **Bikes (26).** *(deferred)* `bwheel.py` n 60–72 → 36, spokes as thin strips in the trim texture on the near (the mid's disc
   kept), merges like the cars' (≤ 8 materials, ≤ 30 primitives); `check_glb.py` on the budget.
9. **Guns (3, F7).** *(deferred)* A `-lod1` a gun for third person (rivets in the trim, lathes at n 24–32, the rounds one mesh
   drawn by range); the view model under its own number.
10. **Checks.** `asset-budgets.mts --strict` in the client's build; the bench back to back with this plan's start
    (High, the M1 proxy, Medium 120; crowd, town, lot, drive), twice; the knock-out bench again; stills side by side
    for every kind; the localized specs near each phase (people-3d, wardrobe, cloth, car ×3, bikes, guns, damage);
    the memcheck. A cost section here.

## Cost

Written as phases land (the rule from plan 161 phase 9).

**Phase 0 (2026-12-04).** `ASSET_BUDGETS` by level — `car` (near: 60k, ≤ 16 materials), `car-mid` (≤ 8, ≤ 20
primitives), `car-far` (1 material), `bike`/`bike-mid`/`bike-far`, `gun` (the view model, 30k) and `gun-lod1` (15k),
and a `-lod1` for each wearable kind (~40% of its own); `assetKind` reads the level from the file's name; a car's
collider (never drawn) not counted. `KNOWN_OVER`: the kinds a plan left for later — `asset-budgets.mts --strict` lists
them and fails on the rest; a phase that brings a kind in takes it off. The bikes' `check_glb.py` reads its numbers
from `budgets.ts` (a known-over level a warning). The knock-out bench is `frame-budget.mts`'s `TRY=none,noshoes,…`
(not a copy). `e2e/asset-sheet.mts OUT LOOK NAME [REF] [feet|body|head]`: the same close-ups twice, every `life/` GLB
served from `REF` (git), then the working tree's, before over after. The trim texture (F2 a) is drawn, not a file:
see phase 1.

**Phase 1 (2026-12-04): the 22 shoes.** Pairs **22.6k → 3.3k triangles** on average (most 29.8k → 3.9k), materials
6.4 → 2.5 (≤ 4: the upper, the laces, a fur cuff, and one "plain" mesh), primitives ≤ 4, **14.6 → 3.7 MB** in all.
How (`shoes.py --game`), made coarse at its source rather than decimated as parts — decimated apart, what lay on
what broke (a foxing stripe off its sole, a moc's cord, a collar's roll):
- the upper's surface decimated as soon as it's cut (420 triangles a shoe; the laced ones 180–270), one surface drawn
  both sides (its cut edge is always under a collar's roll or a binding), the tongue too;
- panels clipped exactly on their line over it (keeping only the triangles wholly inside left holes); where the
  line's field bends inside a triangle — a heel strip, a stripe, a gore narrower than it — that triangle split for the
  panel alone, once or twice; panels 0.4 mm prouder;
- stitch rows drawn on the dense upper (whole), laid onto the coarse one as strips; the stitches the shader's dashes
  along them (`plainPiece`, `life-wear.ts`: `_rms.z` stitches along, `fract` past 0.62 cut) — the plan's trim texture
  with no texture;
- the sole 14 × 5 with three wall rings (its foxing and outsole a band each on its own outline), no tread;
- laces flat ribbons, eyelets 5-sided, tubes at 34% of their sides and closed loops every 1.7 cm;
- every part but the upper, laces and fur merged in Blender into `wear-shoes-KIND-plain`: each point its part's
  colour (`_col`), roughness, metalness (`_rms`); its material white and 1 — the client's made-shoe rule ("as the file
  made them") draws it as is.
Lost against the sheets: the treads (a snow boot's lugs, a sandal's scallops: the sole's side is smooth), a runner's
stripes blockier, a loafer's lining edge at the heel lighter. Measured in the frame: phase 10.

**Phase 3 (2026-12-04): the 80 sewn garments (both people).** **18.9k → 11.8k triangles** on average (most 26.5k →
11.8k), 75.7 → 56.0 MB in all. Not re-sewn: a test sew of every garment at half its `faces` showed the sheet is only
part of it — a vest's rolled collar, zip and bands are ~9.7k on their own, a puffer's ~8.3k, a tee's ~4k, all built
after `thin()` — so `faces` alone would have left the quilted ones over 12k at a sheet too coarse to quilt. Instead
the finished file is fitted (`apps/client/tools/glb-lod.mts fit 11800`, meshoptimizer's simplifier on the file's own
triangles, its open edges held — a hem on the layer under it —, the points left unused dropped with every attribute
gathered: weights, the body-shape and corrective morphs, `_cloth/_clotho`, `_off`, `_wear`), so whatever sew.py made
stays as it made it; the `.cloth.json` (the live cloth's own coarse sheet) is untouched. Written back meshopt-encoded.
Checked side by side (`asset-sheet.mts … body`, live cloth on): the puffer, vest over tee, cargo, the dress, hoodie
over pleats, shirt and tie under a sportcoat, a parka over a turtleneck and long skirt — no difference to see. sew.py's
usage says to fit after a sew. Bags, belts, a walkman and glasses (5 × 2, over on materials) are their own kind,
`extra`, with phase 2 (deferred). `garment` off `KNOWN_OVER`. (`life-budget.test.ts`'s one red, the lorry trailer's
far file at 3,296 triangles against its 2,600, is older than this plan.)

**Phase 6 (2026-12-04): the mid and far cars (F5 b).** The 27 mid files **33 → 6.4 materials** on average (most 42 →
8), primitives 80 → 34 (117 → 47), 9.2 → 7.8 MB; the 15 far files **19 → 1 material, 1 primitive**, 1.0 → 0.6 MB;
triangles as they were. How (`build_cars.py bake_level`, both levels made again with `--keep-near`, the near files
untouched): the mid keeps paint, paint2, tyre, glass and the windscreen as they are (the game finds each by name);
the lamps and their coloured lenses one material, `lamps`, each point its lamp (`_lamp`, an index into the
material's `ids`: emit_head_l, emit_tail_r…), lit by a uniform a lamp (`glb.ts bakedLamps`, the keys through
lampMats as before — setLights, setBeacon, a broken lamp); the clear lenses gone (the lamp's reflector under them);
the livery's zones one, `zones` (`_zone`), split back into a mesh a zone as the file comes in (`splitZones`);
everything else one, `plain`, each point its kind's colour (its picture's mean where it has one), roughness and
metalness — what the runtime `collapse` made, now in the file, on far-fleet's material; tinted glass the glass; the
parts that never move on a parked car (lamps, plates, wipers, the steering, levers, the fuel flap, gauge needles)
merged into what they hang on. The far: all of it one `plain`, the paint's points marked for each car's colour
(`farMaterial(paint)` for a far car of its own), its zones in it, split off the same way. `car-mid`'s primitives
budget 20 → 50: a mid keeps 18 parts (doors, bonnet, boot, bumper, mirrors, the wheels' spin and steer) for the
shots that hang or throw them off a parked car, so its primitives are its materials over its parts; parked, it's
merged by material where it stands (`bakeStill`), ≤ 8 draws. Lost at mid: the plate's text, the cabin's cloth and
wood pictures (their colour kept), a lens's ribs. `car-mid` and `car-far` off `KNOWN_OVER`. Measured in the frame:
phase 10.

**Phase 5 (2026-12-04): people's level between (F4 a) and the far person.** Every wearable, hair and beard file of
both people and the two bodies (254 files) carries a far index in itself — not a `-lod1` file: a second index
accessor over the same points, `extras.lod1` on its primitive (`apps/client/tools/glb-lod.mts lod1 0.4`, hair and
beards `lod1 0.34`). Garments, shoes, hats, extras and the body simplified toward 40% but never more than 3 mm off
their surface (`LOD1_ERR`, absolute: a pixel at 7 m is ~7 mm, and a body and the cloth on it simplified apart mustn't
come through each other); a groom keeps a third of its cards whole (a different hash from the middle level's half).
Being the same points, every weight, morph, live-cloth link and offset is the file's; nothing else to build or load.
The loader resolves the accessor (`loadLifeBase`) and keys it by the part's weights — the one attribute every copy of
a part keeps (a body cut by what's worn, a layer under a coat, hair under a hat, the still shapes baked in); a merged
made shoe gets its parts' joined. `LifeLook.setDetail` (past 7 m, back within 6 — plan 161's switch) swaps each
mesh, its soft edge and its depth copy to the far index, less any triangle on a point that copy doesn't draw (made
once a cut, shared); a mesh a live cloth holds is left to it till it's let go. Triangles drawn, a person past 7 m:
**122.9k → 48.9k** (long hair, full beard, hoodie, jeans, runners), **73.9k → 31.9k** (puffer over a tee, skirt,
boots, bob); stills at 2–7.5 m show nothing to tell them apart but slightly thinner hair. The files got smaller,
**347 → 265 MB**: the hair and beards weren't meshopt-encoded before and are now. `glbStats` counts a file's far
index and `assetBreaks` checks it against its kind's `-lod1` number; `garment-lod1` 4.8k → 5.6k and `shoes-lod1`
1.6k → 2.2k, raised to what the 3 mm cap stops at (the puffers' quilting, the lace-ups) rather than the cap loosened.
The far person (past 11 m) rebuilt on the Blender Studio body (`glb-lod.mts far 4600 person-G-bs.glb
person-G-far.glb`, not `build_bs.py`, which rewrites every wear file): its body alone at 4.6k triangles with its
rig, slim/broad/old/muscle shapes (baked per person), coloured by what's worn where from its own joints — a channel a
region now (red the top, alpha the bottom, green the shoes, blue the hair; `farPiece` reads it), the colours weighed
in the simplifier so their edges hold; the old one-channel code blended skin to top through the bottom's colour. Its
proportions are now the near person's (the November figure's legs and head were plan 59's); lost: the old far's
bowl of hair is a cap now, long hair isn't drawn past 11 m (as before). Measured in the frame: phase 10.

**Phase 10 (2026-12-04): the checks.** `asset-budgets.mts --strict --brief` runs in the client's build now: 0 files
over, 103 in the kinds left for later (hats, hair, beards, extras, near cars, bikes, guns — `KNOWN_OVER`).

*The bench, back to back.* Two prod builds side by side: 5984b85b (this plan's start: plan 161 done) on :3111 and
14bebb72 (phases 0, 1, 3, 5, 6) on :3112, each `next build` in a scratch worktree, `frame-budget.mts` on each twice
(alternating, `TOUR=0 IDLE=0`, the dev world, `SHOTS=1` for the stills). Means of the two runs, base → after:

| setting | place | fps | main ms | GPU ms | draws | heap MB |
|---|---|---|---|---|---|---|
| High | crowd | 33 → 32 | 28.8 → 29.6 | 30.2 → 31.3 | 2635 → 2497 | 1870 → 1521 |
| High | town still | 46 → 43 | 20.4 → 21.4 | 21.7 → 24.0 | 1961 → 2232 | 1864 → 1634 |
| High | town walk | 46 → 45 | 19.5 → 20.6 | 21.0 → 22.0 | 1813 → 1727 | 1953 → 1729 |
| High | lot still | 57 → 56 | 14.1 → 16.1 | 18.4 → 19.1 | 889 → 1547 | 2135 → 1899 |
| High | lot walk | 58 → 58 | 14.3 → 13.6 | 17.4 → 17.8 | 1211 → 1040 | 2221 → 1698 |
| High | drive | 52 → 56 | 16.8 → 13.7 | 19.6 → 17.8 | 1022 → 989 | 1871 → 1366 |
| M1 proxy | crowd | 16 → 14 | 55.5 → 67.5 | 24.0 → 27.0 | 1077 → 1017 | 1620 → 1514 |
| M1 proxy | town still | 20 → 14 | 38.0 → 48.8 | 15.3 → 19.9 | 1409 → 1352 | 1611 → 1697 |
| M1 proxy | lot still | 38 → 35 | 24.4 → 26.6 | 11.1 → 11.2 | 627 → 579 | 1777 → 1635 |
| M1 proxy | drive | 33 → 26 | 25.2 → 31.4 | 11.5 → 12.5 | 942 → 919 | 1913 → 1750 |
| Medium 120 | crowd | 38 → 40 | 26.1 → 24.2 | 26.2 → 23.0 | 1627 → 1568 | 1627 → 1538 |
| Medium 120 | town still | 57 → 60 | 16.6 → 16.1 | 16.0 → 15.4 | 1652 → 1600 | 1623 → 1587 |
| Medium 120 | town walk | 48 → 58 | 18.8 → 16.1 | 17.0 → 15.1 | 1610 → 1486 | 1696 → 1651 |
| Medium 120 | lot still | 70 → 79 | 13.4 → 12.0 | 13.8 → 12.7 | 881 → 843 | 1878 → 1829 |
| Medium 120 | drive | 84 → 88 | 10.6 → 10.0 | 10.7 → 10.5 | 992 → 974 | 2130 → 2045 |

The heap is 300–500 MB lower everywhere on High (the meshopt-encoded hair, the mid cars' one material). Medium 120
gains everywhere (lot +9 fps, town walk +10). High's crowd is within its runs' spread (after: 28.5 and 36.2 fps — the
crowd is 20 random people a run, and who stands near the camera decides it).

*The M1 proxy's main thread, which the first table makes look worse, isn't.* The two runs a side above landed 8 s after
a teleport, and at 6× CPU the town's storeys and land blocks are still streaming in then: a CPU profile of the town
window (`PROFILE=1`, new) put the after run's extra ~14 ms a frame in `drainFloors → world.more → drawObject /
rechunk / merge` and the land's `place → computeVertexNormals`, none of it a car's or a person's, and whether a window
caught it was luck. With a settle of 30 s (`SETTLE=30000`, new) and the after build served three ways — as built
(plain), with 5984b85b's mid and far car files (`SERVE_FROM`/`SERVE_RE`, new: basecars), and the base build itself —
twice each, the M1's main ms: town still **37.0 plain · 36.3 basecars · 41.8 base**; town walk 39.8 · 38.1 · 44.4;
lot still 22.7 · 22.3 · 27.2; lot walk 24.1 · 23.5 · 27.8. The drive there came out 28.8 · 26.1 · 24.4, but its first
run in each round was the slow one whoever ran it: on its own, plain first 31.0 vs basecars 31.4, then basecars first
28.4 vs plain 27.5. No window compiled a program. So on the M1 this plan is **~5 ms a frame lighter in town and the
lot**, its cars and people alike; the baked cars aren't the main-thread saving phase 6 was for, where 30 µs a draw
was the estimate — their few dozen draws are under what the bench resolves.

*The knock-outs again* (`TRY=none,noshoes,nohair,nogarments,nopeople,nocars`, after build, GPU ms on High's crowd,
the same bench as the plan's start): baseline 33.5 → **28.9**; people ~19 → **~11.8**, garments ~8.5 → ~4.8, hair
~4.4 → ~2.9 (its far index past 7 m: its files weren't touched), shoes ~2.6 → ~1.1, cars ~3 → ~2.8. The M1 crowd is
main-thread bound and still is: its knock-outs move its GPU (people 19.3 → 13.6) and not its frame.

*Stills* (`SHOTS=1`, the bench's 24 places × 2 runs a build): nothing to tell base from after at crowd, town, lot or
drive. A long coat over a skirt shows the skirt through its hem in a kneel and a sprint — the same in 5984b85b
(`asset-sheet.mts … coat-skirt 5984b85b body`): not this plan's.

*The specs* on the after build (people-3d, car-look, car ×3, wardrobe ×3, godmode-vehicles, guns-two; the dev world
exported before and put back after): people-3d, car-look and two of car's pass; car's "driven out with a passenger"
failed once and passed twice on its own (a two-browser timing); the three wardrobe tests and godmode-vehicles fail at
`enter()` (the load never reported done in 60 s) and fail the same on 5984b85b; guns-two skips. *The memcheck* (4 cycles, the after build):
ok on every count — the browser's heap 1503 → 1553 MB over the warm cycles (+150 allowed), geometries 4583 → 4644,
programs 356 → 352, the wear files 99 → 107 (cap 240), the server flat.

What the plan didn't do: hats, beards, extras, hair, near cars, bikes, guns (phases 2, 4, 7, 8, 9: deferred, their
files in `KNOWN_OVER`). The M1 proxy is still ~2.5× its 16 ms budget in town and the crowd: it's the world's object
count and three's per-draw work there, which assets alone don't fix.
