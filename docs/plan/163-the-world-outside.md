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

## Cost section

To be filled in by phase 9 per plan 161's rule: what each phase adds or removes in draws, triangles, MB and ms.
