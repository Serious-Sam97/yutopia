# Plan 163 — the world outside: lighter, and in the life look

**Status:** planned 2026-12-04. Forks decided one by one 2026-12-04: F1 a, F2 c, F3 a, F4 a, F5 a, F6 b (no sign-offs:
every phase straight through, the stills at the end).

Plans 161 and 162 made the code and the people lighter. What's left of the frame is mostly the **world outside**:
the grounds, trees, kit buildings and props that `tp.around` draws. That same world is also what makes the game
look simple, because it was never brought into plan 73's life look. The people and cars are semi-real; around them
are faceted low-poly cones for trees, faceted snow banks and a smeared snow floor. This plan treats both problems,
since they're the same assets.

## What the frame is made of (measured 2026-12-04, prod build aebde9e0)

All numbers come from `e2e/frame-budget.mts` on the HEAD build:

- `TRY=census` counts every draw by group in the window, with main and shadow passes kept apart.
- `TRY=no@<group>` stops a group being drawn, which measures its GPU cost.
- `TRY=hide@<group>` makes the group invisible, which also removes three's per-draw CPU work (what the M1 pays).

Everything was measured after a 30 s settle.

### Draws in town (Main Street, High)

1,593 draws and about 2.9M triangles a frame:

| group | draws | triangles | materials |
|---|---|---|---|
| around: unnamed meshes (grounds pieces, props, kit) | 483 | 1.32M | 170 |
| around: `still` (merged statics) | 157 | 0.43M | 51 |
| around: kart circuit (+ gantry, bridge) | 284 | 0.05M | 27 |
| around: kart crowd | 25 | 0.16M | 25 |
| cars (near) | 240 | 0.13M | 120 |
| animals (`Scene/Armature`), main + shadow | 30 + 30 | 0.22M + 0.21M | 9 |
| far fleet, main + shadow | 16 + 16 | 0.09M + 0.08M | 17 |
| people (5 in view) | 34 | 0.11M | 31 |

The world outside makes up about 1,000 of the 1,593 draws. In town, 2,321 of its meshes pass the visibility
check. Most are anonymous and non-instanced, about 1k triangles each:

- 285 vertex-coloured;
- 208 textured;
- 147 plain;
- 131 kit pieces;
- about 250 small kart-circuit parts that `reveal` near the circuit.

### What each group costs: knock-outs

| | High town GPU ms | M1 proxy town main ms | M1 lot main ms |
|---|---|---|---|
| as is | 22–24 | 34–36 | 22–25 |
| world outside off | **11.3 (−11)** | **21.4 (−14)**, draws 1,355 → 386 | 19.7 (−3) |
| cars off | 20.1 (−3) | 32.1 (−3) | 22.3 (−2) |
| animals off | 22.3 (−1.5) | 31.9 (−3) | (±0) |
| people off (5 in town) | 20.5 (−2) | 30.6 (−3) | 23.5 (≈−1) |
| post off | 19.5 (−1) | — | — |

- **High (M4 Pro):** in town the world outside is **half the GPU frame**.
- **M1:** it's **about 40% of the main thread**, through draw calls (about 1,000 draws, 170 materials).
- **The crowd:** still about 2.1M triangles in people at close range (20 people, 472 draws, 394 materials). That's
  plan 162's LOD0, near the camera, and fine.

### Animals are heavy for their size

- A chicken is 26k triangles, a pig 29k and a songbird 12k, drawn again for the shadow.
- On the lot, animals draw 0.34M triangles a frame twice, more than the near cars.

## The look: stills, 2026-12-04 (High, 15:00)

- **Two styles in one picture.** The people and cars are semi-real. The trees are faceted cones with card
  branches, the snow banks are faceted, and the far forest is a wall of identical cones. Plan 73's goal 6
  ("leafy trees with real canopies, bushes…") never reached the outdoors.
- **The light is flat.**
  - There's no sun-and-shade contrast on the buildings.
  - There's no contact shadow under cars or people, so the cars look set on the snow rather than standing on it.
  - The skin reads orange.
- **The ground.** The snow floor is a blurred, smeared texture, and up close it shows a dither stipple. The road is
  fine.
- **Bugs seen on the way:**
  - In the woods the camera sits inside a tree's canopy, so nothing pushes it out of foliage.
  - In the bench's town still the player stands arms out, which needs checking: it may only be the bench.

## Phases (draft)

0. **The census in the tools.**
   - Commit the frame-budget `census`/`no@`/`hide@` modes.
   - Name every grounds piece by kind (tree, rock, bank, prop, kit, fence, kart…) so the census reads by kind,
     not by material.
1. **The world outside batched** (F2 c: merged for what never changes, `BatchedMesh` for what God mode edits).
   - Static grounds pieces drawn per chunk and material, not one mesh each.
   - Target: town ≤ 600 draws; the M1's town main −10 ms; High's town GPU −4 ms or more.
2. **The kart circuit** (F5 a): its about 250 small parts drawn only within about 150 m.
3. **Animals to budget:**
   - Re-authored in Blender to ≤ 4k triangles near, with a far index (plan 162's lod1).
   - Off the shadow pass past about 15 m.
4. **Near cars' draws** (plan 162's deferred phase 7, re-weighed): 240 draws and 120 materials in town cost the
   M1 about 3 ms.
5. **The trees in the life look** (F3):
   - Leafy trees and conifers made in Blender with real canopies and needles: cards with alpha, wind, LOD1 and a
     far impostor.
   - The far forest drawn as impostors.
   - Snow banks smooth.
6. **The light** (F4):
   - A sun key with real shade on the world.
   - Contact shadows/AO under cars and people.
   - The sky's environment on world materials.
   - Depth haze.
   - Skin tone checked.
7. **The ground:**
   - Snow with a detail texture and normal.
   - No smear, no dither stipple.
   - A sparkle in the light.
8. **The camera out of foliage**, and a check of the bench's arms-out pose.
9. **Checks:**
   - The bench back to back with aebde9e0 on High, the M1 proxy and Medium 120.
   - Stills side by side.
   - Localized specs and the memcheck.

## Forks (decided 2026-12-04: **F1 a · F2 c · F3 a · F4 a · F5 a · F6 b**)

- **F1 Order.**
  - (a) The weight first (1–4), then the look (5–8): the look then spends the headroom the weight frees.
  - (b) The look first.
  - (c) Interleaved, a weight phase then a look phase.
- **F2 How the world is batched.**
  - (a) Merge static pieces per chunk × material, which loses per-piece culling inside a chunk.
  - (b) three's `BatchedMesh`: one draw per material and chunk, each piece still culled and editable.
  - (c) (a) for what never changes, (b) for what God mode edits.
- **F3 Trees.**
  - (a) Blender, scripted (plan 73's `build_tree.py` road): leafy trees and conifers, cards with alpha, LODs, far
    impostors.
  - (b) Keep the procedural trees and smooth them (fewer facets, better colour).
  - (c) CC0 tree assets adapted.
- **F4 Light.**
  - (a) Real-time: a stronger sun key, AO under things, the sky's environment on world materials, haze.
  - (b) Baked light maps for the grounds and buildings.
  - (c) Both.
- **F5 Kart circuit.**
  - (a) Drawn only within about 150 m.
  - (b) Merged into a few meshes.
- **F6 Sign-offs.**
  - (a) Stills at each look phase (5–7) before going on.
  - (b) No sign-offs: stills at the end.

## Built

### Phases 1–2 — the world outside batched, the kart drawn near (2026-12-04)

- **Merged after it's made** (`merge-static.ts` `mergeDeepSteps`, `Grounds3.mergeSteps`, `GroundsStream.mergeLater`): a
  district's still pieces per 48 m cell × material, each cut building's parts and each LOD level's pieces per
  material, a cell or a building an after-frame step (`afterFrameSteps`, 1.5 ms) — the statics once the rest circle's
  made, a district once it's added. A skate park's pieces are kept apart (they're edited). `?groundsmerge=off` as it was.
- **What it found:** most of town's buildings were already one mesh per material and level, each with its own
  material instances (patched by the stream), so a building merges little (town statics 123 → 112 draws). Merging
  *across* buildings would fight the cuts (`cutAt` hides a building's parts): left for a material-sharing pass.
  The districts merge well (a 1 km² district 62 pieces → its cells).
- **The kart's small parts drawn near** (`culling.ts` `kartFar`, F5 a): the kart crowd, its instanced meshes and every
  piece under 3 m across, hidden for the frame when the eye's over 150 m from the park's box (the list made again
  every 5 s or when the park's remade). In town 338 → 85 of the kart's draws. `?kartfar=off` as it was.
- **Bench** (prod build of the change, the same build with the two off and on, 30 s settle, alternated):
  the mean of two pairs (off → on).

  | | off | on |
  |---|---|---|
  | M1 proxy town still, main ms | 35.9 (37.7, 34.0) | **29.7** (31.9, 27.5) |
  | M1 proxy town walk, main ms | 37.5 | **32.6** |
  | M1 proxy town draws | 1,350 | **844** |
  | High town GPU ms | 23.4 | **22.1** |
  | High town walk fps | 43.7 | **48.2** |
  | the lot, the woods (both) | — | within the spread |

  Short of the targets (M1 −10 ms, High −4 ms): the merge is what it is while each building keeps its own materials.
  The second pair ran after the Docker VM froze (the dev client at 6.3 GB, the world-server stalled 222 s) and the
  dev client was restarted; the first "on" pass's woods ran into the freeze and weren't used.

### Phase 3 — animals to budget (2026-12-04)

- **Made at 2.4k–4k triangles** (`build_animals.py` `near_budget`: ~40% of what each was made at, the big ones
  11.6k → 3.9k, the birds 5.8k → 2.3k), every file then given its far index (`glb-lod.mts lod1 0.4`, run by the
  build: big ones 2.2k–3.6k where the 3 mm cap stops it, the small ~930). `audit.py` run after, as the pipeline
  says (it measures the clips' speeds into the manifest: the swim speeds came back the same within 5%).
- **Drawn only in view** (`animals/index.ts`): a body's meshes aren't culled by three (a skinned body's bounds go
  stale), so the view's frustum is tested against a ball round it — out of view it isn't drawn, its clip isn't
  stepped (its time kept for when it's back) nor its feet planted; within its shadow's reach (15 m) the ball's 4 m
  bigger, so a shadow cast into view stays. A ridden one is always drawn.
- **Its far index past 14 m** (back within 12) and **its shadow only within 15 m** (`AnimalBody.detail`, the
  model's far geometry made once over the near one's attributes).
- **Bench** (the build before it — eba0864c — with the animal files as they were, served over it, against the new
  build; two pairs alternated, 30 s settle; the means): the M1 proxy's lot main 22.8 → **18.7 ms**, woods 18.1 →
  **15.6**, town 29.3 → **26.6**; High's town main 16.5 → **12.8 ms**, GPU 17.9 → **16.6**, the lot's main 12.0 → 10.3.
  (Both builds' runs had the new spruces' numbers below in them: phase 5 was in the new one.)

### Phase 5 — the spruces made in Blender (2026-12-04)

- `tools/art/life/build_woods.py` → `public/life/woods.glb` (1.3 MB): six spruces (the pools' pine kinds, their
  sizes as pineGeometry's options), each three levels:
  - **near** (~3.7k–7k triangles): a core of seven tiers (pineGeometry's shape, 72% of its radius, 12 sides with a
    shoulder ring and a drooping ragged rim, snow on each tier's top), whorls of branches out of it, each a row of
    needle fronds (the atlas's spray is one frond: a card a frond, ~0.85 m, overlapping, turned a little) with a
    side frond off each, and snow along the branch tops;
  - **mid** (~0.75k–1.5k): five tiers, every other whorl, longer and wider fronds, no branch snow;
  - **solid** (~260): five tiers alone — the shadow pass and the blocks past 150 m.
  Every mesh carries the woods' material's attributes (colour, uv into the atlas, normal lit as the crown's outside)
  and the snow's tag from `_drop`/`_at` (wx3d.ts).
- **In the pools** (`woods-glb.ts`, `GroundsStream.takeWoods`): swapped in as soon as the file's in (the procedural
  ones meanwhile); a cell's spruces near when its nearest point's within 30 m, else mid (`treeLevels`, worked out
  again every 4 m or when the cells change); the far blocks' instances take the solid. `?woods=old` as before.
- **Ways it went wrong on the way:** one-sided strips wound inward (only a cone's far inside drawn: thin dark
  spikes); a spray a branch (the atlas's frond stretched 2–3 m: combs); hanging curtains under the low branches
  (read as rain). The stills of each are in the scratch folder of the session, not kept.
- **Bench** (the same runs as phase 3's): the spruces cost the woods **+0.6 ms of GPU on High** (16.9 → 17.5,
  walking 20.8 → 21.5) and +0.7 on the M1 proxy (10.1 → 10.8) — the look spending what phases 1–3 freed (F1 a); the
  woods' main thread went down with the animals' (M1 18.1 → 15.6).
- **Left:** past 150 m the solid level is still a plain cone — the far forest's wall; impostors there if the
  stills at the end still read as one.

### Phase 8 — the camera out of the foliage (2026-12-04)

- **The audit's "dither stipple" was the trees' fade.** A tree near the line from the camera to you fades by a
  screen-door dither, and a fully faded one still kept 14% of its pixels. Once the woods' spruces reached ~4 m round
  their trunks, those leftover dots covered the whole view; AO, the finish, the resolution and the snow's picture
  were each ruled out first.
- **Now** (grounds-stream.ts, the woods' material):
  - a faded tree is gone;
  - the fade is a step at its radius, not a dither band — without a TAA a half-faded crown is a stipple;
  - the radius goes by the tree's own scale and the new crowns' reach (6 m at the camera, 4.4 at you, 3.4 past you);
  - whatever is within 2.2 m of the camera is cut clean.
- **The near spruces' core** is smaller and darker (0.6 of the crown, 0.7 dark). Up close its facets were flat dark
  planes overhead; mid keeps 0.72.
- **The bench's arms-out still:** an idle's fidget at the moment of the shot. Stills 5 s and 9 s later stand
  normally, the feet 0.33 m apart and on the road.

### Phase 6 — the light (2026-12-04, in part)

- **A sun key with shade.** Under the open sky by day the fill is a quarter less (`1 − 0.55k`) and the sun stronger
  (`1 + 1.0k`), so the lit side stays where it was. Measured on stills at noon: town's walls in shade ~7% darker,
  its sunlit road the same.
- **Not on this balance (fixed in the leftovers):** the lot's open-sky mask was empty — see below.
- **Looked at and left as they are:**
  - Contact shade under cars and people is GTAO's on High (post3d.ts `addAO`); Medium has none.
  - The sky's environment on world materials: the grounds' materials are rough, and an env on them all is a cost
    with little to show.
  - Haze: the fog's.
  - Skin tone: the people's own look (plans 131/139), not this plan's light.

### Phase 7 — the ground (2026-12-04)

- **No smears.**
  - The lot's and the roads' packed snow (roads3d.ts `lotCover`) has a crisp, broken edge: alpha over 0.27–0.36 of
    the cover plus fine noise, where 0.08–0.55 read as dark smudges. Its slush is grey, not brown-black.
  - The roads' slush blobs (car/fx.ts `RoadPatches`) are each an even body with a short edge. Nine soft radial
    blobs overlapping were the dark blurs in the lot.
  - Found by casting a ray through a smudge: `cars` → a MultiplyBlending trail mesh.
- **The land's snow** (wx3d.ts, the land and field kinds):
  - The wind's ripples, ±3%, long across the wind, and a finer grain near (gone 12–40 m); it was one flat tone.
  - **A sparkle:** a grain in three of each 5.5 cm cell gets its own facet (the normal tilted up to ±0.45) and
    lights where the sun's mirror in it meets the eye (pow 160 of the half-way vector, ×4). It goes by the sun's
    glint strength (none with the sun down or in the wall), is gone past 9–22 m, and doesn't know the sun's
    shadow, so a grain in shade can glint.

### Phase 4 — the near cars: measured, not done

- Census on HEAD's prod build (town, Main Street):
  - On High the near cars are 205 draws and 120 materials (the shadow pass another 21 draws); on the M1 proxy,
    107 draws and 68 materials.
  - With every car knocked out (`TRY=nocars`): High within its spread (GPU 17.0 → 17.5, main 15.4 → 16.4, both
    noise); the M1 proxy main 25.9 → 25.6 ms, GPU 11.2 → 10.4.
- **Not done.** Their draws cost under 1 ms now that the world round them is batched, against the ~3 ms the plan
  was written for. Left for when a town is full of cars.

### Phase 9 — the checks (2026-12-04)

**Bench**, the same as plan 162's:
- aebde9e0 (built in its own worktree) against HEAD 890d6c37 (with the other session's uncommitted
  view.ts/person3d.ts debug hunks, as the earlier A/Bs).
- Run A B B A; a 30 s settle; the mean of two passes each. Draws are each window's peak.

| Setting | Place | fps | main ms | GPU ms | draws | heap MB |
|---|---|---|---|---|---|---|
| High | town still | 51.6 → **57.7** | 18.4 → **14.0** | 19.6 → **17.0** | 1,609 → 1,028 | 1,468 → 1,565 |
| High | town walk | 49.8 → **53.3** | 18.2 → **15.6** | 19.6 → 18.6 | 1,768 → 917 | 1,337 → 1,604 |
| High | lot still | 59.4 → 59.0 | 11.6 → 10.9 | 17.6 → 17.6 | 1,184 → 1,449 | 1,479 → 1,343 |
| High | lot walk | 59.2 → 59.5 | 11.8 → **10.0** | 17.0 → 16.0 | 1,054 → 771 | 1,539 → 1,359 |
| High | woods still | 60.0 → 59.8 | 7.8 → 6.7 | 16.0 → *17.3* | 541 → 478 | 1,124 → *1,249* |
| High | woods walk | 46.0 → 47.0 | 8.9 → 7.5 | 20.3 → *21.9* | 546 → 483 | 1,150 → *1,222* |
| M1 proxy | town still | 25.5 → **33.3** | 35.6 → **27.6** | 19.8 → 16.5 | 1,352 → 813 | 1,297 → 1,447 |
| M1 proxy | town walk | 23.6 → 24.3 | 36.0 → **30.6** | 15.8 → 16.6 | 1,415 → 857 | 1,341 → 1,484 |
| M1 proxy | lot still | 47.1 → 49.8 | 19.3 → 18.5 | 9.7 → 8.9 | 593 → 565 | 1,587 → 1,516 |
| M1 proxy | lot walk | 43.4 → 47.0 | 21.0 → 19.4 | 9.8 → 8.8 | 648 → 621 | 1,608 → 1,516 |
| M1 proxy | woods still | 54.4 → 57.0 | 16.9 → 15.8 | 9.3 → *10.7* | 450 → 426 | 1,139 → *1,359* |
| M1 proxy | woods walk | 51.0 → **56.8** | 17.8 → 15.8 | 9.7 → *10.6* | 488 → 464 | 1,159 → *1,391* |
| Medium 120 | town still | 62.7 → **70.7** | 15.2 → **11.6** | 14.7 → 13.8 | 1,598 → 1,033 | 1,522 → 1,398 |
| Medium 120 | town walk | 61.9 → **83.6** | 14.7 → **10.9** | 14.3 → **11.8** | 1,504 → 899 | 1,575 → 1,454 |
| Medium 120 | lot still | 105.3 → 105.6 | 9.1 → 8.9 | 10.1 → 10.1 | 844 → 798 | 1,387 → 1,242 |
| Medium 120 | lot walk | 98.3 → 102.3 | 9.3 → 8.9 | 9.9 → 9.4 | 796 → 749 | 1,395 → 1,206 |
| Medium 120 | woods still | 93.1 → 90.4 | 6.8 → 6.5 | 9.9 → *10.4* | 556 → 481 | 1,151 → *1,280* |
| Medium 120 | woods walk | 86.8 → 82.7 | 8.1 → 7.2 | 11.8 → 10.6 | 529 → 469 | 1,156 → *1,306* |

- **Town is lighter everywhere:**
  - draws −35 to −50%;
  - main −3 to −8 ms;
  - Medium 120 walking up 62 → 84 fps;
  - the M1 proxy's still town up 25 → 33 fps.
- **The woods pay for their spruces (F1 a):** about +1.3 ms of GPU on High and the M1 proxy, and +70 to +230 MB of
  heap (the near level's geometry six times over, and its per-cell pools). Their main thread is down, with the
  animals'.
- High's lot-still draw peak 1,449 is a single window's maximum; its walk is 771.

### The leftovers — far spruces as cards, the skin (2026-12-04)

- **The far woods as cards** (`tp/woods-impostor.ts`). Past 150 m every spruce was one far kind: two plain cones
  (`farPineGeometry`), the same tree over and over.
  - At load, each of the six Blender spruces is drawn from 8 sides into two atlases:
    - its colour, without the snow on its branches;
    - its normals, plus where that snow lies.
  - The atlases are 1024×1536 each, ~17 MB with mips.
  - Each far spruce is now a card: two triangles, turned about its own up to face the camera and showing the side
    it's seen from.
  - The cards are lit as the woods are: the outdoors' patch and the snow's frost as a tree's.
  - The snow on the branches comes and goes with the weather, and each tree keeps its own tint and the rime.
  - Each far spruce keeps its kind: `land-block.ts` hands the far pool's instances their kinds. Each block stays one
    mesh and one draw, its card geometry its own, with an instanced `impKind` attribute.
  - `?impostors=off` brings back the cones. The far land past the near (far3d.ts, from 520 m) is unchanged.
- **Bench** (High, A B B A, cards on against off; dynamic resolution on, so the GPU column is noisy):
  - town 54–55 fps against 52, about −1 ms GPU;
  - the lot even;
  - the woods 56–57 against 59 standing (an alpha-tested card has no early z).
  - Cost: about even. The change is the look.
- **The skin** (`look/life-people.ts` `skinOf`): it read orange.
  - A sunlit cheek of the default tone (#c68a5e) at noon measured RGB 199,115,63, saturation 0.69.
  - `SKIN_RICH` 1.1 → 0.8 brings it to ~0.56; the arm went 0.45 → 0.35.
  - The deepest tones (lightness below 0.35) are kept up to +0.25 richer, so they don't go ashen.
- **The lot's open sky** (`tp/light3d.ts` `openSky`). The lot didn't follow the sun key: with the sun turned to
  0.02 its pixels didn't move, while town's did. The cause was its open-sky mask (`lmSky`), all zeros: 0 open tiles
  of 160×94.
  - At start the view hands the light the world-frame map once (view.ts `light.update(map…)`). Its tiles were read
    as a local view's, so the lot's tiles (x −56…−13) were looked up at x 0…160, which is not open sky.
  - The next update brings the local view, but with the same key (the same origin, the same floor), so it was
    skipped. The mask stayed empty for good: 3,168 open tiles when built again.
  - Broken since plan 72's world frame (d9f17754, 2026-11-05). Now the tiles are read in the map's own frame.
  - What the mask drives comes back on the lot:
    - by day, the sun key and the open sky's ambient;
    - after dark, 10-25's "outside after dark is pitch black" (a70223a6): the lot black away from lamps, a person
      standing on it a silhouette, the eyes' fill coming up slowly.
  - For the month the mask was empty, the lot at night was lit like a room (moonlit blue). The cars beside it
    keep their light; they aren't drawn through the lot's light volume.
  - Decided 2026-12-05: the pitch-black night stays. The moonlit lot was the bug, not a look to keep.
- **The sparkle in shade** (`tp/wx3d.ts`). The snow layer runs before the lights, so the sparkle can't know the
  shadow there.
  - It's now worked out there (`wxSpark`) and added after the lights.
  - It's scaled by how much of the sun the directional light's shadow left at that pixel (`wxSunSeen`, read in
    three's directional loop, which the light patches expand first).
  - A shader without that loop keeps the sparkle whole.
  - Checked on a still: sparkles round the player's shadow on fresh snow, none in it. `wx3d.test.ts` checks the
    wiring.
- **The land round the campus** (`tp/light3d.ts` `openSky`, checked after the lot's fix). The ground floor's light
  map spans x −60…100, y −10…84, much of it land with no slab at all. Those tiles read as in (only the lot's 'a' and
  'c' were open).
  - Whoever stood there took the rooms' ambient. At 22:00, after 40 s of eyes, the player beside the lot stood fully
    lit (shirt at 0.37) on black land, while on the lot a step away he was a silhouette. Nothing stood there got the
    snow layer either (`wxOpen`).
  - Now a tile of the world's ground floor with no floor at all is open, as the lot. A tile a room's edge cuts in
    half stays in. A storey's slab-less tiles stay in.
  - Checked on an offline world (:2667, its hour set to noon so the dark stays away), the client drawn at 22:00:
    - the player on the land at night as dark as on the lot;
    - by noon the lot's sun key on him (a touch brighter);
    - the HQ's outside wall unchanged;
    - the lot at night unchanged.
  - `light3d-sky.test.ts`: the lot and the land open, the room and the half-cut tile in, world and local maps
    alike, a storey's slab-less tiles in.
- **Checked, nothing else:** in the main structure the mask's only open slabs are the lot ('a', x −56…−13) and its
  concrete, an L (x −13…−10, and a spur to x 0 along y 16–20). 2,924 + 244 = 3,168 tiles, as built.
- **The dev server** (:3100) still can't compile the world page. The VM has 11.6 of 15.6 GB in use with the client
  idle: rw-* 6.8 GB, yc-* 1.8, circle-* 1.3. Stills stay on the host prod build.
- **The woods' walk at 47 fps** (2026-12-05, the bench at every place: High's only place off its cap out of town).
  - Not a slow frame: one frozen 0.85 s, spread over the bench's 3 s window (its `post` lap "5 ms").
  - The first head ever within the hair pass's 2.5 m (`look/hair-pass.ts`) compiled its hair's, brows' and lashes'
    alpha-to-coverage programs, the pass's own and six depth ones in that frame. In the woods the third person's
    camera, pushed in by the trees, sits at that line: walking crossed it.
  - Now each groomed material's near programs are made ahead (`warmOne`: one a frame, the browser's parallel
    compile, into the pass's target under the hair layer's lights), and the pass's own with its quad's mesh.
  - Hair once near stays near to 2.8 m: at the line it swapped passes frame to frame (18–41% of a walk's frames).
  - Checked on a prod build, lot → lawn → 30 s in the woods → walking: new programs 10 → 0, the worst gap between
    frames 852 → 56 ms; the bench's woods walk 47.3 → 58 fps, 0 new programs. Near hair's look the same (stills).
- **Still left:** `life-budget.test.ts`'s lorry-trailer far-model budget fails; nothing here touches it.

## Cost section

What each phase adds or removes (plan 161's rule; HEAD against aebde9e0, figures from the phases' own A/Bs and the
table above):

| Phase | Draws | Triangles | MB on disk | ms |
|---|---|---|---|---|
| 1–2 grounds merged, kart near | town −500 to −900 | — | — | M1 town main −6; High town GPU −1.3 |
| 3 animals to budget | — | each 12–29k → 2.4–4k near, far index past 14 m | animals 20.2 → 17.9 | M1 lot main −4, town −2.7; High town main −3.7 |
| 5 spruces from Blender | woods ±0 (pools as before) | near 3.7–7k, mid 0.75–1.5k, solid 260 a tree | +1.6 (woods.glb) | woods GPU +0.6 to +1.3; heap +70 to +230 MB |
| 6 sun key | 0 | 0 | 0 | 0 (two uniforms) |
| 7 snow edge, slush, sparkle, ripples | 0 | 0 | 0 | a few ALU in the land's and lot's shaders: within the spread |
| 8 tree fade | 0 | 0 | 0 | 0 (a step for a dither) |
