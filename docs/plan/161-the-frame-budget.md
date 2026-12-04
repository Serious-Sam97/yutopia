# 161 — The frame budget: every millisecond on something you see

Ask (2026-12-03, the user): Yutopia lags a lot on this M4 Pro — "freezes, lag in some parts, higher temp" — and "the
game doesn't even have nice graphics or complex things to be that slow". Three optimization rounds (plans 89, 90 and
the frame fixes) each made it a little better, "but the feel I have is that there's something worse, like it was a
bad build". A desktop app was asked about and ruled out (Electron is the same Chromium/ANGLE/Metal; Tauri is WebKit,
slower for WebGL). Then: "the biggest investigation… take your time to gather everything and then come with the best
plan (no matter the size, I want this game to be perfect)".

Status: **investigated 2026-12-03 (read-only on the game: measurements on prod builds, seven code audits);
planned 2026-12-03; forks decided 2026-12-03 (F2 b, the rest as recommended); phases 0–10 built and checked
2026-12-03/04 (commits 0a4fedbd … ed38cd20 and phase 10's). Left: F7 a (the 245 assets over their budgets, its own
plan), the far land and trees by distance (the woods' frame).** (The geometry creep the soak found, older than this plan — car seats' people never disposed — fixed.)

## The verdict in one paragraph

Nothing is "badly built" in one place; the game is built **without a budget**. Every feature since plan 89 was made
at full detail, for everyone, everywhere, built on the main thread the moment it appears, and never merged: a town
NPC 800 m away is a whole dressed person with live cloth; a parked car is ~45 draws; the For Sale stakes are ~700
draws; 51 town storeys draw their furniture from the street; 3,000–4,500 trees are drawn all round you, three
quarters behind the camera. The cost goes to things nobody sees. Each optimization round fixed what it measured,
under the rule "same pixels, exactly", and the next features added more than the round removed, because nothing
stops a feature from doubling the frame. This plan changes the rule of the house: **detail where you look, a budget
for everything, nothing built in the frame, and a check that fails when a budget breaks.**

## What was measured (2026-12-03)

All on this M4 Pro (48 GB), headless Chromium on Metal, **prod builds** (`.next-prod` on :3107; `.next-prof` with
source maps on :3110), the dev world, as Bia, noon, 1440×900 CSS px at 2× (2880×1800). The benches are in
`apps/client/e2e/`: `zz-deep.mts` (tiers, knockouts), `zz-prof.mts` (CPU by source file), `zz-freeze.mts`,
`zz-rekey.mts`, `zz-carsdraws.mts`, `zz-cachemiss.mts`, and `weight.mts` (frames, census, memory, load). Raw logs and
the seven audits' notes: the session scratchpad (`audits/*.md`).

### Every tier, every place (uncapped, `zz-deep.mts tiers`)

| fps still · walking (main ms · GPU ms a frame) | Car park | Lawn | Woods | Town |
|---|---|---|---|---|
| **High** (2×) | 38 · 43 (23 · 25) | 31 · 25 (27 · 35) | 46 · 29 (35 · 37) | **24 · 20** (39 · 39) |
| **Medium** (1.5×) | 53 · 51 (19 · 15) | 44 · 26 (26 · 28) | 46 · 22 (23 · 43) | 40 · 34 (25 · 20) |
| **Low** (1×) | 76 · 70 (14 · 11) | 85 · 55 (17 · 14) | 84 · 55 (17 · 17) | 55 · 40 (19 · 16) |
| **Potato** | 84 · 80 (12 · 9) | 71 · 54 (17 · 12) | 92 · 55 (15 · 13) | 49 · 38 (19 · 14) |

- **High was 55 fps at the car park and 58 on the lawn on 2026-11-15** (plan 89 phase 10). Now 23–43.
- Capped at 60 like a player (`zz-freeze.mts`): **19–34 fps**, 5–22 frames over 50 ms per place, the worst
  200–670 ms. The main thread busy **89–91%**, the GPU process **85%**: that is the heat.
- **Potato barely differs from Low**: 13–18k objects at every tier, the main thread 11–19 ms whatever the quality.
  The CPU cost doesn't depend on the quality setting at all.
- **An M1's proxy (Low, the CPU 2.5× slower — the friends' machine): 14–26 fps** (car park 23–26, lawn 14–16, town
  14–16), 59–64 frames over 50 ms in 4 s. It was 43–51 on 2026-11-15.
- Driving the long road at 120 km/h on High: 55 fps, no dirt under the wheels (streaming keeps up).
- Draws 1,450–3,400 a frame (750–870 on 11-14); objects ~13–17.6k (~7k); programs 309–413; triangles 4–6.7M.

### What each thing costs to draw (`zz-deep.mts knock`, standing, the camera held, A/B/A/B in the page)

| Off | Main thread | GPU |
|---|---|---|
| The land and everything outdoors (`around.root`) | **−8 to −14 ms** | **−13 to −18 ms** |
| Pixel ratio 2 → 1 | −1 to −5 ms | **−9 to −10 ms** |
| The HQ's floors (from outdoors) | −2.4 to −5.5 ms | −3 to −5.8 ms |
| GTAO | ~0 | −2.6 to −3.9 ms |
| The sun's shadow pass | −1 to −2.2 ms | −0.5 to −2.3 ms |
| Bloom, the lot stakes, lifts, stairs, sprites | ~0 each (but the lot stakes are −130 draws) | ~0 |

### Where the main thread's time goes (`zz-prof.mts`, High capped at 60, source-mapped)

Normal frames:

| Share | What |
|---|---|
| 46% | three's render (`RenderPass`): draw submission 19%, uniforms 6% |
| **16%** | **the shadow pass** (`view.ts:1149`'s override re-shows everything culled, three walks the whole scene again) |
| **15%** | `updateMatrixWorld` (~16k objects every frame on High) + `multiplyMatrices` |
| **10%** | live cloth (`cloth-hub.ts:68`: step, `draw` readback, `smoothNormals`, `smoothBands`) |
| 6% | cars' frame (`cars.ts:2147`: parked sync, `propsOf` JSON.parse) |
| 4.5% | Jolt's step |
| 3–4% | `cullBelow` + lazy matrices; people (`person3d.ts:1206`) 3%; sky 1.4%; animals 1.3% |

Long tasks (> 50 ms — the freezes):

| Share | What |
|---|---|
| **27%** | **building a person's live cloth** (`cloth-live.ts:438 make` → `embed`, `kindOf`) |
| **14%** | **shader programs compiled in play** (`getProgramInfoLog`, `getUniforms`) |
| 8% | building people's looks (`model.ts:731 updateLife`, `life.ts bakedOf`, `life-people.ts`) |
| 6% | the hair pass |
| 4% | town storeys built on approach (`view.ts:2142 placeFloors`, `build.ts`) |
| 3% | the land's questions (`shared/grounds.ts`) · the car reflection probe (`cars.ts:2802`) |
| 2% | furniture models made (`furn/native.ts`) |

### Checked live

- **The game never idles** (confirmed): 75 s with no input, `model.activeAt` was 18–21 ms old — any NPC or pet
  moving counts as activity (`model.ts:292–312`), so the 30-fps idle cap never engages: full frames forever.
- **The hair pass re-keys every material** (an audit's suspicion): **not confirmed** — 23–34 program checks a frame
  either way (shadow depth materials, car glass two-pass), no change with the camera close.
- **The floor-4 teleport**: not a bug — the Tracking Room is detectives-only since plan 149; Bia isn't hired.
- **Caching**: fine — a reload with a real disk cache re-downloads 3 files.

### Memory and loading

- JS heap **1.75–2.4 GB** (~0.5 GB a month ago); the tab's array buffers 1.8 GB, WebGL 0.8 GB; the GPU process
  **2.8 GB** (ANGLE 2.3 GB); 6,112 geometries (481 MB, 3,149 duplicates), 2,683 materials for 1,186 looks.
- Floor 4 alone is 1.0M triangles; floors 1–3 179k each (windows at 3,648 triangles).
- **Cold load: 44 s and 75 MB at 20 Mbps** (10.4 s on 11-15): GLBs 40 MB, KTX2 26 MB — the new bodies, hair and
  garments, all float32, morph targets uncompressed.

## Why: five causes under everything

1. **No detail by distance or sight.** People, cars, town interiors, furniture and trees are full detail at any
   distance, often behind the camera. NPCs 500–800 m away: whole dressed people (~22 meshes, ~120 nodes, 30 material
   clones, their own morph textures) animated at 10 Hz. Driven cars: the 87k-triangle, ~150-draw near model wherever
   they are. 51 of 72 town storeys draw their furniture from Main Street (2.55M triangles).
2. **Nothing merges by default.** three draws every Mesh on its own; merging is done by hand per feature, and rarely:
   ~700 stake boxes, ~45 draws a parked car, a floor in 8 m cells × 62 library materials (~316–390 draws), 48 walk-in
   kit buildings outside the street cells (~300 draws), 4,200 objects in the Grounds.
3. **Everything is built in the frame that needs it.** Cloth (100–300 ms a garment, again each time someone crosses
   11 m), people's looks (8–20 ms each, no queue), town storeys, physics land chunks (~45 ms each, five at a time,
   once a second), shader programs at first sight.
4. **One thread does everything.** three's walk and draw, Jolt (stepped every frame twice whenever any car is within
   160 m), cloth for everyone in the view distance (900 m on High), people, cars, sound.
5. **No budget, no guard.** A feature can double the draws and nothing fails; the game never idles; the old rule
   ("same pixels, exactly") made the big wins (things too far to see) impossible to take.

## Targets

Measured by the plan's own bench (phase 0), back to back with today's build:

- **High 2× on this M4 Pro: 60 fps locked** at the car park, lawn, woods, town, in a crowd and driving; **main thread
  ≤ 8 ms, GPU ≤ 12 ms** a frame.
- **Medium 2× on this M4 Pro: 120 fps** (ProMotion; F2 b) at the same places — main ≤ 7 ms, GPU ≤ 7 ms; the 60 cap
  becomes the display's rate when the player picks it.
- **An M1's proxy on Low: ≥ 60 fps** at the same places.
- **Frames over 50 ms in normal play: 0** (arriving, teleporting, walking into town, a crowd coming in).
- **Idle (no input 10 s): the 30-fps cap engages**; the GPU process under 30% busy.
- **Draws ≤ 600** on High in town, **objects walked ≤ 5,000**, **programs ≤ 250**, **new programs in play: 0**.
- **JS heap ≤ 800 MB**, the GPU process ≤ 1.5 GB after 10 minutes of touring.
- **Cold load ≤ 15 s at 20 Mbps**, a second visit downloads nothing new.
- Up close (the hero range, F1) the picture the same: stills side by side for every phase that changes pixels.

## Forks

| # | Question | Options | Recommended |
|---|---|---|---|
| F1 | The look rule | **a)** pixel-identical only (the old rule: most of this plan can't be done) · **b)** identical up close — people within ~5 m, the world within ~40 m — and lighter beyond, each step signed off with stills side by side · **c)** free hand, judged by eye | **b** |
| F2 | The target | **a)** High 60 locked on the M4 Pro and Low 60 on an M1 · **b)** a) and 120 fps on Medium on the M4 Pro (ProMotion) · **c)** the M4 Pro only | **a** |
| F3 | Live cloth | **a)** kept for people near (≤ 11 m, in view), moved to a Web Worker with its own Jolt, built once per garment · **b)** me and the 2 nearest only · **c)** mine only | **a** |
| F4 | Town interiors from the street | **a)** the real interior only near (ground storey ≤ 30 m, upper ≤ 15 m) and through an opening facing you; fake rooms behind the glass otherwise · **b)** never from outside (fake rooms always) · **c)** as now | **a** |
| F5 | Far people | **a)** a crowd system: tiers by size on screen, the far ones instanced with baked animation (one draw for everyone far) · **b)** a simple far mesh, posed at a low rate · **c)** not drawn past ~60 m | **a** |
| F6 | What the server sends | **a)** NPCs and vehicles by distance (`@view`, ~250 / ~500 m) plus a 0.5 Hz roster for the map and the phone · **b)** everything, culled on the client only | **a** |
| F7 | Heavy assets | **a)** re-authored in Blender to budgets with baked LODs (person LOD1 ~30k, shoes ≤ 4k, chair ≤ 2k, window ≤ 600, car ≤ 8 materials) · **b)** runtime simplification only | **a** |
| F8 | Dynamic resolution on High | **a)** yes — the scene drawn at 0.7–1× when the GPU is the limit, the HUD always sharp · **b)** no | **a** |
| F9 | Near trees' shadows (a bug: their casters are built but never drawn) | **a)** delete the casters — the look stays as it is today · **b)** fix them so trees within ~20 m cast | **a** |
| F10 | How to work | **a)** every phase straight through, committed per phase, stills and numbers at the end of each · **b)** a sign-off after each phase | **a** |

### Decided (2026-12-03, asked one by one)

F1 **b** · F2 **b** (High 60 + Low 60 on an M1 + **120 on Medium** on the M4 Pro) · F3 **a** · F4 **a** · F5 **a** ·
F6 **a** · F7 **a** · F8 **a** · F9 **a** · F10 **a** (straight through, committed per phase, numbers + stills at
the end of each). F2 b adds to phase 0 a 120 Hz bench row (Medium, cap off, display 120) and to phase 7 the frame
pacing for 120 (the fps cap follows the display; the idle cap stays 30).

## Phases

0. **The bench and the guard.** One bench, `e2e/frame-budget.mts`, from today's probes: High 2× and an M1's proxy at
   the car park, lawn, woods, town, a crowd (20 bots near), driving, and a tour capped at 60 (frames over 50 ms with
   their cause, source-mapped). Budgets as numbers in one file (`perf/budgets.ts`: draws, objects, programs, main/GPU
   ms, heap, per place) and a check that fails when one breaks — run by every later plan near what it touches.
   Sub-laps inside `tp.frame` (people, cloth, physics, around, matrices, cull, shadow, main, post) in the perf
   overlay and in the prod reports, with draws and objects by owner. The source-map profile build
   (`YUTOPIA_SOURCEMAPS=1`, added to `next.config.ts` 2026-12-03) kept for it. Today's numbers written here first.

   **Built 2026-12-03.** `e2e/frame-budget.mts` (the bench), `src/perf/budgets.ts` (the numbers and `check`, with
   a test), tp.frame's laps (`tp:floors`, `tp:camera`, `tp:fx`, `tp:around`, `tp:sun`, `tp:people`, `tp:sway`,
   `tp:cloth`, `tp:hands`, `tp:build`, `tp:matrices`, `tp:cull`, `tp:shadow`, `tp:main`, `tp:post`, `tp:tags`) into
   the frame timer — Show frame stats lists them under tp.frame with the draws, objects, programs and heap; the
   prod reports carry them (the world-server's stage list takes them). The tour reads each frame over 50 ms by the
   game's own stages, and scripts outside the frame by file and line (on the `.next-prof` build).

   **Baseline (cce2121f + the laps, `.next-prof` on :3110, 2026-12-03; every number in `161-baseline.json`).** fps · main ms (median) · GPU ms a frame ·
   draws (every pass) — objects 12.6–17.8k, programs 274–412 and heap 1.4–2.6 GB everywhere:

   | place | High · cap 60 | Low · CPU 2.5× (M1) · cap 60 | Medium · cap 120 |
   |---|---|---|---|
   | car park still / walk | 44.5 / 41.5 · 21.5 · 24.3 · 954–1,059 | 26.7 / 26.4 · 34.3 · 10.6 · 754–877 | 60.7 / 57.8 · 15.9 · 12.7 · 642–1,160 |
   | lawn still / walk | 52.3 / 44.4 · 18.0 · 15.2–23.5 · 407–516 | 18.4 / 28.8 · 30.3 · 10.7 · 271–302 | 50.2 / 43.6 · 15.9 · 16.1 · 405–2,161 |
   | woods still / walk | 40.2 / 26.5 · 21.6 · 16.3–34.2 · 393–494 | 30.8 / 20.0 · 27.8–45.5 · 11.8–17.8 · 270–1,997 | 65.1 / 44.3 · 14.0 · 15.7–23.5 · 314–1,960 |
   | Main Street still / walk | 34.4 / 31.1 · 26.8 · 29.9 · 1,831–2,188 | **7.4 / 7.1** · 94.5 · 34.7 · 1,532–1,551 | 30.2 / 25.8 · 31.3 · 26.3 · 3,180–3,426 |
   | 20 people round me | 34.8 · 27.8 · 31.0 · 1,322 | **6.3** · 66.5 · 33.3 · 1,112 | 24.5 · 39.7 · 30.9 · 1,689 |
   | the long road, 120 km/h | 49.8 · 18.0 · 18.0 · 586 | 23.9 · 31.8 · 9.0 · 244 | 59.2 · 14.6 · 9.7 · 323 |
   | idle 12 s (no input) | 39.5 fps, GPU busy 110% | 29 fps, 29% | 52.3 fps, 76% |
   | ready (local) | 15.3 s | 14.5 s | 24.4 s |

   - **Where a frame goes (High, the laps, ms):** the main pass's CPU (issuing draws) 4.5–13; the shadow pass
     1.7–5.3; the matrix walk 2.1–3.2; cloth 2.4–3.4 at every place; cull 0.7–1.1; people 0.6–1.6; post 0.3 (10.9
     walking in the woods). Medium draws *more* than High in town (3,180–3,426 vs 1,831–2,188).
   - **The M1's town:** people 18–22 ms and the land 8–18 ms a frame — on top of the main pass's 32–46.
   - **Never idles:** no input for 12 s and the cap stays at 60 / 120 — the world's last activity ~20 ms ago (any
     NPC's). Budget: the idle cap (30) and the GPU under 30% busy.
   - **The tour (High, each place arriving and walking): 60 frames over 50 ms, worst 2,519 ms.** The worst: arriving
     on Main Street, `tp:floors` 2,372 ms in one frame (the town's storeys placed at once). The game's frames over
     40 ms by stage, summed: the main pass 3,579 ms (program compiles in it: 176–372 ms frames walking in town), the
     floors 3,186, logic 846, people 825, shadow 519, cloth 323. Outside the frame: three's loaders 539 ms in 20
     (GLB parses on the main thread), a garment's `cloth-live.ts` JSON 405 ms in 3, far3d's worker answers 86 ms.
   - **270 numbers over budget** in all. Each later phase runs the bench (its settings and places) and writes its
     row against this one.

1. **The exact wins (same pixels, no fork needed).**
   - The lot stakes merged: one mesh a colour, no shadow, `sig` on the structure's version (`lots3d.ts`).
   - Never idle fixed: activity is my input, my body, the camera, people within ~15 m on screen (`model.ts:292`).
   - Cloth: `embed` from sew.py's `_cloth` (read and dropped today) or cached per garment, gender and build; the
     Jolt shared settings cached; hysteresis 10/14 m; asleep 20 s before it's let go; the Float3/RVec3/wrapper leaks
     destroyed; `frustumCulled` restored on dispose; readback straight from `HEAPF32`.
   - The physics refresh: one land chunk a slice (`afterFrameSteps`), settled once idle (`physics3d.ts:120,280`).
   - `carsBusy()` counts only bodies I simulate; parked trailers static; the world not stepped twice for nothing.
   - The car probe only with a car within ~40 m; mirror and probe renders without the shadow maps and the matrix
     walk; the headlamp shadow from my car only; the probe and sky env targets reused (no re-key of every material).
   - Per-frame JSON and allocations gone: `propsOf`, avatars, `updateAudioScene`, doors (indexed per `objRev`,
     passing state out of the objects — no physics/light rebuild when an NPC walks through a door), body spreads.
   - Empty particle systems hidden; blur discs hidden at 0; the inside mirror and air freshener near only.
   - `antialias: false` when the finish pass draws (an MSAA buffer only the finish quad wrote to).
   - The near trees' casters (F9).
   - Each item A/B'd in the page, its gain written here.

   **Built 2026-12-03.** Done: the stakes (700 boxes → 10 meshes, same look — still checked), never idle (my avatar
   and people within 15 m only), cloth (made ≤ 10 m, kept ≤ 14 m, asleep 20 s; `embed` cached per garment and tune;
   the leaks; `frustumCulled`; points read from `HEAPF32`, stride 20 floats, equal to the getters to the last bit),
   physics chunks one a slice nearest first, pulled cars counted only when moving, the probe only with a car within
   40 m, mirror and probe without the shadow pass and matrix walk, headlamp shadows from my car only, `propsOf`
   cached, empty particles not uploaded, blur discs hidden at 0 once drawn, no MSAA under the finish pass, the near-tree
   casters deleted. Left: the shared Jolt settings (≈1% of a frame), doors/`updateAudioScene` (not in the profile),
   the inside mirror near only, the cars' double matrix walk (phase 7).
   Found on the way:
   - **Every cloth's root was the bindings' one static.** `RMat44.sTranslation` hands back a shared temporary that
     every physics sweep rewrites, so each cloth's `SkinVertices` used wherever the last cast was. Each cloth owns its
     matrix now.
   - **The frame cap counted screen frames.** Without vsync (or on a variable-rate screen) the idle 30 ran at 40–78;
     now it's by time since the last drawn frame, less half a screen frame (the same n-th frame on a steady screen).
   - **The bench counted rAFs, not drawn frames** — the Medium figures in the baseline above read high; compare ms.

   | High (cap 60) | baseline fps · main · GPU | phase 1 |
   |---|---|---|
   | lot still | 44.5 · 21.5 · 24.3 | 53.7 · 17.8 · 20.5 |
   | lot walk | 41.5 · 23.8 · 25.1 | 50.5 · 18.1 · 20.8 |
   | drive 120 | 49.8 · 18.0 · 18.0 | 60.1 · 14.3 · 15.5 |
   | town still | 34.4 · 26.8 · 29.9 | 31.5 · 29.6 · 33.4 (draws 2,188 → 2,708: who's about) |
   | crowd | 34.8 · 27.8 · 31.0 | 25.3 · 38.4 · 39.4 (worse — people, phase 3) |
   | woods walk | 26.5 · 19.2 · 34.2 | 2.5: `tp:floors` 192 ms a frame — a cabin's storeys placed at once (phase 2) |
   | idle | never (cap stayed 60) | 29.6 fps at cap 30, GPU 62% busy (its frame costs 20 ms) |

   Tour: 60 frames over 50 ms (worst 2,519 ms) → 38 (worst 261 ms). Medium town: draws 3,180 → 912, main 31 → 21 ms.
   M1 proxy: town still 7.4 → 3.4 fps, main p95 630 ms — the same storey build. Run to run the shared world moves
   (who's in town, which cars), ±15% on crowd and town; phase 10 runs each twice. Numbers: `161-phase1.json`.

2. **Who exists: relevance.** The server sends NPCs and vehicles by distance (F6) with a roster for the map and the
   phone; the client keeps one relevance list (distance, on screen, size on screen, with hysteresis) that every
   system reads: people, cars, animals, cloth, sway, sound, snow pads, name tags. Building goes through one queue,
   nearest first, ≤ 4 ms a frame (people's looks, cloth, town storeys, furniture models, land chunks), and what
   leaves is let go after ~20 s (LRU). Off-screen things aren't posed; far things are stepped at low rates.

   **Built 2026-12-04.** Done:
   - **The server sends by distance** (`features/npc-view.ts`): `npcs` and `vehicles` are `@view()`, each client sent
     NPCs within 300 m (kept to 340) and vehicles within 450 m (kept to 500); always Vortex and the fence (read by id),
     a car I'm in and whoever rides a car that's sent; an admin in God mode everyone. A new one is in the views that
     want it as it's set, one taken out leaves them as it goes (put back — the cast's Vortex — a view still holding
     it sent the key without its fields). At the lot a client had 32 NPCs, 31 past 250 m; now those near.
     `npc-view.test.ts` tests the distance; the other tests run with `YUTOPIA_NPC_VIEW=all` (package.json).
   - **A `@view()` map isn't there on the client till something in it is** — every read of `npcs`/`vehicles` is `?.`
     now (31 files, the tests too); `cars.frame` no longer returns when there's none (the parked ones with it).
   - The client: no model for an NPC past 260 m (back within 230); two new people a frame (me and anyone within 12 m
     at once) — a town's dozen arriving in one patch was a 488 ms frame; one new live car a frame (mine at once).
   - **The town's storeys after the frames**, nearest first, ≤ 4 ms slices (`placeFloors` → `floorQ`); mine and the
     HQ's now; all at once behind the loading screen. `warmUp` built a town storey in the frame every 600 ms and drew
     the whole scene with it — it leaves them to the queue in play; the HQ's floors back within 300 m are built after
     the frame too (up to 0.9 s for its top floor, which was in a frame).
   - The after-frame queues named and timed (`__afterFrame`; the bench prints them): storeys mostly 0–20 ms, a big one
     up to ~340 ms in one step — its build is phase 5's (one batch a floor a material); physics chunks ≤ 3 ms.
   - The rest of "one queue": the after-frame jobs already run one a frame round-robin; CharFactory's 4 ms pump, the
     land's lane and the people/car limits above share the frame with them. Off-screen people were already posed at
     2 Hz. LRU let-go: looks 20 s (CharFactory), cloth 20 s, floors 2 min past 400 m.
   Not mine: a colyseus `"refId" not found: 19` in the page is `shadows` (the dark's view), there before.

   | High (cap 60) | phase 1 fps · main · GPU | phase 2 |
   |---|---|---|
   | woods walk | 2.5 · 94.6 · 127 (storeys) | 24.9 · 29.9 · 34.8 |
   | town still | 31.5 · 29.6 · 33.4 | 36.2 · 25.5 · 27.3 |
   | town walk | 33.2 · 26.9 · 29.2 | 36.5 · 24.4 · 26.8 |
   | lot / lawn / crowd / drive | 50–54 · 25 · 60 | 40–50 · 26.5 · 57 (the VM busy: ±15%) |
   | Medium town still · drive | 44 · 65 | 35–47 · 79–80 |
   | M1 lot still · lawn walk | 27.5 · 24.3 | 32.7 · 35.2 |

   Tour worst: storeys and floors gone from it; what's left is shader compiles in the main and post passes (a post
   variant's first use 0.5–1 s — phase 7), cloth JSON parsed on the main thread (~110 ms a garment — phase 3's worker),
   GLB parsing (~40 ms each — phase 8). M1 town stays 4–7 fps: people 17 ms, around 12, main 28 — phases 3, 5, 6.
   Numbers: `161-phase2.json`.

3. **People (F1, F3, F5, F7).** Tiers by height on screen, ±15% hysteresis, me and the focus always tier A: A (hero,
   < ~4.5 m) everything as today; B (≤ 14 m) body, garments, half hair, blink and talk, teeth only speaking, cloth
   for the 3–4 nearest in view; C (≤ 45 m) one merged skinned mesh per outfit, shared, no morphs, one shadow, 15 Hz;
   D (≤ 230 m) the instanced crowd with baked animation textures — one draw for everyone; E past it: a position, no
   model. Morph textures shared per part (a small three patch keyed on `userData.morphKey`): 6–9 MB a person → once.
   The garment cache an LRU. Car and bike occupants on the same tiers. Live cloth in a Web Worker with its own Jolt
   (joints in, displacements out as transferables; no SharedArrayBuffer — no COOP/COEP with LiveKit/YouTube).

   **Built 2026-12-04.** Done:
   - **The cloth in a worker** (F3 a: `look/cloth.worker.ts` + `look/cloth-remote.ts`): the worker has its own Jolt and
     runs `LiveCloth` as it was (cloth-live.ts untouched but for a getter and `clothDisp`) on a stand-in of each
     garment — its bones by name with their inverse binds, its rest places, the body's skin for the capsules. The page
     sends each frame the bones' matrices in the garment's space and gets back each stepped one's motion for the
     shader (the displacement mode: the cloth's sway, added on the GPU after the skinning) — a frame late, one frame in
     flight, so a slow step is a slower sway, never a slower frame. The worker's budget is 6 ms (the page's was 3), the
     same turns and iterations as ClothHub. Its files fetched there (whole addresses: the worker's own is a blob's).
     `?cloth=local` is the page's hub as before. The page's `tp:cloth`: 2.1–3.3 ms → 0.04–0.2 (High), 5.5–6.5 → 0.2
     (M1). The sway the same (the walk's farthest point off its skinning 53–66 mm worker, 40–66 page); stills alike.
   - **Far people drew their hair three times over.** The hair pass set every groomed part's soft edge visible where
     it wasn't drawing that hair itself — the hair, brows and lashes of everyone far off, whose hair is hidden behind
     their one coarse figure: 3 more draws a person and 15–60k triangles (an afro's edge 62k) to the street's end. The
     edge's look now says whether it's wanted (`userData.want`, `setState`). A far person is 1 mesh, 4–5k triangles
     (was 4, 20–67k).
   - **Tier B by distance** (`LifeLook.setDetail`, in by 6 m, out past 7): the mouth's inside, the lashes' cards and
     the brows' soft edge not drawn, the shoes' small pieces (laces, metal, a second material) cast no shadow. A person
     at 8 m 20 → 15 meshes. In town 151 → 88 of the people's meshes (16–17 people).
   - **Morph textures shared** (patches/three@0.186.1.patch, `WebGLMorphtargets` keyed by the morph list, kept while
     any geometry uses it): each person's copy of a part had its own float texture of the live shapes (~6–9 MB and a
     fill of every point on their first frame); `LifeLook.bakedOf` hands everyone the same lists for a part and its
     live shapes. Town: 201 morph meshes on 80 lists. The Docker dev server takes the patch at its next start (its
     `pnpm install`); unpatched, the lists are shared and nothing else changes.
   - **Looks a few a frame** (`chars/model.ts lookTurn`): within 6 m at once, others while ~4 ms of the frame is left
     (the first always) — a crowd's last garment file in, everyone waiting on it was made in the one frame. Timed in
     `__looks` (the bench prints it).
   - **Making a look, cut** (`__looks.parts` — the bench prints where it goes): 87% of a look was its outfit's pieces
     (the body cut to it, each layer under another, the hair under a hat, an extra over the cloth), each made the
     first time an outfit's seen and let go with its last wearer. Now:
     - both genders' files and far figures loaded behind the loading screen (`lifeFilesIn`: the second's arrival in
       play was 1.6 s of parsing; ready +0–3 s);
     - the pieces no one wears kept, the last 96 (~20 people's, ≤ ~0.3 MB each) — someone gone and back, or the next
       in the same clothes: town again 2 ms of pieces (was ~110 ms a person);
     - the skin's matches to a garment's hides, tucks and lifts kept by the file's own lists (`life-wear.ts
       pointsAt`), and a bottom's waistband hides once (`hidesOf`) — matched again for every outfit with that garment;
     - an extra that lies on nothing (a necklace over a tee's neckline) known as such — searched for again each time;
     - beyond 6 m the pieces made ahead, a few a frame (`lifeBodyPrep`, ~2 ms past the first, at most 16 frames),
       then the look with every piece made: town's looks max 30 ms (was 100–150).
     The tour's looks: 94 made, 6.1 s, max 536 ms → 82, 1.7 s in the frame (2.0 s of pieces ahead), max 139.
   - **Hair under a hat lost once its last wearer left**: the pressed hair was let go (its attributes taken off) but
     kept in its cache — the next under that hat drew no hair. Out of the cache with it.
   - The burner (plan 153) was 15 meshes, each shadowed: the small crime props merged a colour each (`crime-props.ts`).
   - Tier C was already there: plan 137's rates (every frame to 10 m, 30 Hz to 22, 15 to 40, 10 beyond), off screen
     2 Hz, legs solved to 25 m; the far figure one shadow. Tier E is phase 2's (no model past 260 m).
   - **Not done: the instanced crowd (D, F5 a).** Measured first: with the edges gone a far person is one draw and one
     shadow of 4–5k triangles — town's 13 far people 26 draws of 1,700–2,200. Instancing their skinned figure (a bone
     texture an instance, the lit material's piece an instance) saves ~24 draws: kept for when phases 4–6 have taken
     the world's thousands and people are what's left, or the server sends more of them.

   | fps · draws | phase 2 (camera as it fell) | phase 3 |
   |---|---|---|
   | High lot still / walk | 40.1 · 964 / 43.2 · 1,553 | 46.1 · 1,057 / 44.3 · 1,463 |
   | High lawn still / walk | 50.3 · 427 / 47.4 · 510 | 48.6 · 571 / 44.5 · 683 |
   | High woods still / walk | 37.6 · 315 / 24.9 · 1,991 | 30.5 · 452 / 26.2 · 502 |
   | High town still / walk | 36.2 · 2,393 / 36.5 · 1,684 | 31.4 · 3,254 / 26.8 · 3,852 |
   | High crowd · drive | 26.5 · 1,342 · 57.1 · 326 | 25.6 · 2,594 · 48.4 · 2,160 |
   | High tour: frames over 50 ms (worst) | 87 (—) | 62 (210 ms) |
   | M1 lot / lawn / woods (walk) | 30.2 / 35.2 / 22.6 | 35.2 / 39.4 / 38.8 |
   | **M1 town still / walk** | 4.1 · 1,073 / 6.7 · 1,141 | **16.2 · 2,989 / 13.2 · 3,206** |
   | **M1 crowd** | 6.8 | **17.2** |
   | Medium lot / lawn / town still / walk | 63.4 / 65.8 / 35.3 / 30 | 70.6 / 74.5 / 37.3 / 35.8 |

   The bench's camera faced wherever it last did: a place's draws were 500 one run and 1,700 the next (High lawn walk
   510 → 1,697, drive 326 → 4,326 between phase 2 and 3 with nothing of theirs changed) — `aim()` sets it from now on,
   so phase 2's column saw less (drive 326 draws, 2,160 now) and its fps aren't this one's to compare; phase 10 runs
   both builds back to back. The M1's town and crowd are up with more in view. High is measured first after the load:
   one run's lot was 3,374 draws at 22 fps (storeys and 20 programs still coming), High again alone 46 — that run's.
   One High woods walk passed a building's floors warming (`floors:warm` 931 ms, 17 programs): phase 7.
   Arriving in town on the M1 proxy is 16% shader linking (phase 7) and a quarter making people's looks; the far
   land's worker results are built on the page at 177 ms each (`far3d.ts:188`, phase 6); storeys after the frame up to
   320 ms in one step (phase 5). Numbers: `161-phase3.json`.

4. **Vehicles (F1, F7).** Baked in Blender: `-near` (as today), `-still` (one primitive a material, dents kept as
   morphs on the paint), `-lod1` (one opaque primitive with paint/lamp masks + one glass), `-far` (one primitive).
   Tiers for parked and driven alike: A < 12 m or mine, B 12–70 m instanced `-lod1`, C 70–400 m instanced `-far`,
   D beyond nothing; off-screen driven cars not posed, no effects, no seated people, no sound. Per-instance colour,
   grime, snow, lamps, burnt, panes; dented cars leave the instance set; liveries grouped by hash. Work vehicles and
   bikes get their far files (they exist; the manifest lists 7 bodies). `FrontSide` except the paint; lamp
   materials shared. A lot of 60 cars: ~700–2,700 draws → ~20–40.

   **Built 2026-12-04.** Measured first with a census of every draw the renderer makes, by owner
   (`e2e/zz-p161-census.mts`): in town, of ~3,200 draws, cars were ~560; the rest are the "around" builder's town
   (kit buildings and their ink outlines, ~2,400: phase 6), the interiors (phase 5), the kart park, the birds. Done:
   - **The far fleet** (F1, F7: `tp/car/far-fleet.ts`): a body's far file made one primitive when it's in — each
     material's colour, roughness and metalness on its points, the paint marked for each car's colour — and drawn as one
     `InstancedMesh` for every far car of that body; each car keeps its own empty root, placed and shown as before, read
     once a frame (`sync`), with an unseen copy of the outline for a shot's ray. A far car was 11–14 draws and its
     shadow's; a body's worth is now 2. Liveries too: a batch per body and livery (`farLivery`), each painted zone one
     more instanced mesh sharing the body's matrices — a depot's vans 4 draws, not 14 each. `?far=own` draws them as
     before, to compare: `p161-p4-far-fleet.png` / `-far-own.png` (a street's far cars), `p161-p4-livery-fleet.png`
     / `-livery-own.png` (the depot's yard from over it, its fleet far from the player — the same).
   - **Work vehicles' far files** (snowmobile, snowcat, plough, tractor, toboggan, box truck, lorry and its trailer):
     built (`build_cars.py`) but not in the manifest — they drew their mid model to the horizon.
   - **Driven cars far off** (`cars.ts liveFar`): past 90 m by day, plain or liveried, not mine, not a role's (beacon),
     a driven car is drawn as a fleet instance where its model is — the model still posed, its people seated, its own
     meshes not drawn (`drawnFar`). At night its lamps are what's seen: whole.
   - **Mid cars collapsed** (`glb.ts collapse`, after `bakeStill`'s merge by material): what was left was pieces alone
     with their material (cast, steel, gap, chrome, rubber, reflector…) — every opaque untextured piece but the paint,
     lamps, tyres and livery now one vertex-coloured mesh with far-fleet's look (by side, and by whether it has the sky
     in it). A mid saloon 41–60 → 32–43 draws; what's left is glass, lenses, lamps, plates and the cabin's cloth (its
     pictures — kept, identical). `?collapse=off` to compare. The bake ran before the model's root was first shown, so
     a walk from the root's children, not `traverseVisible` (which skipped it all); the sky's reflection arrives
     after the bake (`setEnv`), so the pieces are grouped by whether their material is on the env list, not by its
     `envMap` then — grouped by the map, the chrome came out dark. Pieces on another layer, never culled or drawn in
     their own order stay out. Stills: `p161-p4-mid-on.png` / `-off.png` (the same car, collapsed and not).
   - **Mirrored pieces merged inside out** (`merge-static.ts`, since plan 38): a piece moved by a mirroring matrix (a
     car's left bumper end, a lamp, a door's trim made as the other's mirror) kept its triangles' order, so merged it
     faced the wrong way and was lit from behind — dark chrome, a lamp lens half black. Three turns such a piece round
     when drawn alone; merging now does (`turnRound`). Every merged thing (stairwells, floors' walls, parked cars).
   - **Parked bikes merged** (`BikeModel.bakeStill`, none before: "a bike's few stay as they are" — 37–62 draws):
     merged a material at a time in the body's frame, the kickstand and the lean left to move: 18–28.
   - Not done: the Blender `-lod1` and instanced mid tier (B). The census says why: the mid cars left are ~35 draws, a
     third of them glass and lenses that blend; town's cars are ~360 of 3,000 now — the buildings' 2,400 come first
     (phases 5–6). Off-screen driven cars still posed (their people, their sound): phase 7's frame work.

   | fps · draws | phase 3 (`161-phase3.json`, High again) | phase 4 |
   |---|---|---|
   | High lot still / walk | 46.1 · 1,057 / 44.3 · 1,463 | 46.9 · 818 / 43.7 · 843 |
   | High lawn still / walk | 48.6 · 571 / 44.5 · 683 | 51.4 · 509 / 47.3 · 1,280 |
   | High woods still / walk | 30.5 · 452 / 26.2 · 502 | 33.3 · 464 / 36.6 · 492 |
   | High town still / walk | 31.4 · 3,254 / 26.8 · 3,852 | 27.5 · 3,023 / 29.8 · 2,987 |
   | High crowd · drive | 25.6 · 2,594 / 48.4 · 2,160 | 26.6 · 1,502 / 45.8 · 2,189 |
   | M1 lot / lawn / woods (walk) | 35.2 / 39.4 / 38.8 | 40.7 / 37.9 / 46.8 |
   | M1 town still / walk | 16.2 · 2,989 / 13.2 · 3,206 | 5.5 · 2,595 / 7.4 · 2,879 |
   | M1 crowd · drive | 17.2 · 1,158 / 25.6 · 2,055 | 20.2 · 1,004 / 25.2 · 2,085 |
   | Medium lot / lawn / woods (walk) | 70.8 / 74.5 / 51.9 | 78.7 / 81.8 / 51.2 |
   | Medium town still / walk · crowd · drive | 37.3 / 35.8 / 23.5 / 68.6 | 42.2 / 36.7 / 35.9 / 69.5 |
   | High tour: frames over 50 ms (worst) | 110 (331 ms) | 111 (343 ms) |

   The cars' part is in the draws (town 3,254 → 3,023 with more cars parked; the lot 1,057 → 818; the crowd 2,594 →
   1,502) — the fps of town and the M1's aren't the cars': the M1 town run spent 113 ms a frame on
   average placing town storeys after the frames (`storey` lap; one up to 384 ms) and the High town is GPU-bound at
   33–37 ms by the buildings (`tp.around`'s 2,400 draws) — phases 5 and 6. Phase 3's M1 town ran when its storeys
   were in. Numbers: `161-phase4.json`.

5. **Buildings and interiors (F1, F4, F7).** One batch per floor per material: the 62 library textures in one array
   texture (~3 materials), one light-map atlas, 24–32 m cells on big floors — a floor ~5–15 draws (316–390 now).
   Furniture instanced per look and material, a plain-box version past ~8 m, re-authored to budgets (seats ≤ 2k,
   window ≤ 600: the HQ's 174 windows 635k → ~100k triangles). Town interiors by F4, streamed a storey a slice,
   fake rooms otherwise (`kit-rooms.ts`, `grounds3d.ts:2364`). Walk-in exteriors batched into the street cells (a
   building id per vertex for God mode's cut-away). Floors that aren't mine out of the sun's shadow. Objects indexed
   by floor with a revision each: a door or a seat touches one floor, not 55.

   **Built 2026-12-04.** Measured first (`e2e/zz-p161-storeys.mts`, `zz-p161-storeyprof.mts`: a storey taken away and
   placed again under the profiler, source-mapped): in town a storey was placed in one step after the frame, the
   biggest (36, 321k triangles of furniture) 386–555 ms; the M1 proxy's town spent 113 ms a frame on them. Of a
   storey's ~200 ms: its things drawn into buffers ~110 (`native.ts into`), merging ~35, three's bounding spheres
   ~50, its walls ~18. Done:
   - **F4: a town building's real inside only near** (`view.ts spaceNear`): its ground storey within 30 m of where
     the camera looks, one above within 15 (kept 6 m more once drawn); every storey within 110 m before. From further
     its **stand-in rooms** (`grounds3d.ts standInRooms`, `kit-buildings.ts roomsByStorey`): the kit's rooms behind the
     openings — what every building you can't walk into already shows (plan 111) — made for the walk-in ones too, a
     mesh a storey, drawn where that storey's real inside isn't (`syncRooms`), the near level of their own LOD (past
     110 m the panes, as before). `?rooms=real` the old way, to compare. In town: 6 storeys placed, not every storey
     of every building in 110 m; 59 of 65 storeys stand-ins.
   - **A storey's things built a slice at a time** (`World3.budget`/`pending`, `drainFloors`): its areas and tall
     things 4 ms after a frame at a time, hidden behind its stand-in rooms till it's whole; one I walk onto is finished
     at once (`finish`). Storey 36: one step of 386 ms → 26 steps, the longest 37 (its walls and plan, in the first).
   - **An unchanged floor isn't placed again** (`view.ts floorIn`): an object changed anywhere — a door, a seat —
     placed every shown floor again (planned, lit, every thing's signature compared); one whose building, structure,
     things (the same objects) and stairwells are the ones it was last placed from is only put where it is.
   - **Other storeys cast nothing** (the shadow pass, `view.ts`): a town building's storeys but mine — its kit outside
     casts the building's shadow, and the sun doesn't reach in past it.
   - **A floor merged 16 m at a time** (`build.ts MERGE`): an area (8 m) is still what an edit draws again, its chunk
     of 2 × 2 what's merged again with it — the lot's floor 292 → 147 meshes. `?mergecell=1` the old 8 m.
   - **Cheaper builds, same buffers:** `into` (a thing's model into its floor's buffers) without a new pair a point
     and its material's bucket found once a material, not a triangle (byte-identical over 60 kinds × 4 turns, both
     looks); merged meshes bounded in one pass (`mergedBounds`: a box's sphere — never culled wrongly).
   - Not done, measured: the 62 library textures in one array texture (~3 materials): a floor's draws are now a
     material a 16 m chunk and the town's storeys mostly stand-ins — the array would rewrite every kit material's
     shader for what's left; furniture instanced / a plain box past 8 m: furniture is already merged a chunk at a
     time, so instancing adds draws; the HQ's windows re-authored (F7: phase 8's assets).

   | fps · draws | phase 4 (`161-phase4.json`) | phase 5 |
   |---|---|---|
   | High lot still / walk | 46.9 · 818 / 43.7 · 843 | 49.2 · 978 / 47.3 · 856 |
   | High lawn still / walk | 51.4 · 509 / 47.3 · 1,280 | 47.2 · 490 / 47.8 · 1,298 |
   | High woods still / walk | 33.3 · 464 / 36.6 · 492 | 39.2 · 425 / 27.2 · 472 |
   | High town still / walk | 27.5 · 3,023 / 29.8 · 2,987 | 32.3 · 3,538 / 31.9 · 2,811 |
   | High crowd · drive | 26.6 · 1,502 / 45.8 · 2,189 | 25.4 · 1,423 / 45.1 · 2,186 |
   | M1 lot / lawn / woods (walk) | 40.7 / 37.9 / 46.8 | 43.3 / 40.1 / 45.1 |
   | M1 town still / walk | 5.5 · 2,595 / 7.4 · 2,879 | 11.6 · 2,621 / 12.9 · 2,718 |
   | M1 crowd · drive | 20.2 · 1,004 / 25.2 · 2,085 | 18.4 · 1,041 / 23.4 · 2,096 |
   | Medium lot / lawn / woods (walk) | 78.7 / 81.8 / 51.2 | 78.4 / 82.2 / 58.0 |
   | Medium town still / walk · crowd · drive | 42.2 / 36.7 / 35.9 / 69.5 | 48.3 / 33.5 / 34.3 / 73.0 |
   | High tour: frames over 50 ms (worst) | 111 (343 ms) | 70 (168 ms) |

   What it was for, the town's storeys: the M1 proxy's town 5.5 → 11.6 fps (it spent 113 ms a frame placing them),
   the tour's frames over 50 ms 111 → 70 and its worst 343 → 168 ms, High's town 27.5 → 32.3. The town's draws are
   no fewer (3,023 → 3,538 standing: the stand-in rooms are a mesh or two a storey) — the town's draws are its
   outsides, `tp.around`'s ~2,400: phase 6. The woods' walk on High (36.6 → 27.2) is the run's own: nothing of this
   phase is there, and that walk has gone 21.8 to 36.6 between runs before. Numbers: `161-phase5.json`.

6. **Outdoors (F1, F9).** Everything built goes in static 64 m cells (one mesh a material a LOD: kit buildings with
   their snow, settle and signs in an atlas; lamps, poles, fences, road pieces, lots) — ~10–15 draws a cell. Beyond
   ~250 m a district proxy, one draw. Trees in rings by distance, culled by cell (`BatchedMesh` or cell pools): full
   ≤ 40 m, a ~150-triangle mid tree ≤ 120 m, far trees ≤ 440 m, impostors beyond; snow mounds 24 triangles and none
   past 40 m; far trees and land rings in sectors (no more `frustumCulled = false`). Corn with a far strip. The land
   shader's hole `discard` only when there are holes. Falling snow in the shader (as the rain). `GroundsStream`
   skips its walk when nothing moved. District steps in the land workers. Triangles on screen ~3M (4–6.7M now).

   **Built 2026-12-04.** Measured first: a census of every draw by owner (`zz-p161-census.mts`, `zz-p161-deep.mts`:
   the drawn meshes under a root by their chain, material, geometry, instances) and, in the woods, the GL calls a
   frame (`zz-p161-unis.mts`) and a CPU profile (`zz-p161-prof.mts AT=woods`, now naming who asked for a GL call).
   Two things the plan didn't know: of Main Street's ~2,900 draws, ~1,500 were the **Kart Park** 330 m off — its
   rack's karts, their ink, its lamps and stands, each piece its own mesh with its own material; and the woods were
   bound on the main thread by the GL calls themselves (`uniformMatrix4fv` a sixth of it: ~1,300 a frame, a program
   change every third draw, each sending the lights' and the weather's uniform arrays again). Done:
   - **The Kart Park merged** (`merge-static.ts mergeDeep`, `grounds3d.ts kartPark`): its still pieces at any depth
     merged a material and 48 m at a time (each square still culled on its own), materials alike taken as one
     (`lookKey`: the park's `std()` made one a call), what changes kept — the gantry's lights, the bridge, the crowd,
     the circuit (named `kart-*`), the glows (their own). `?kartmerge=off`. Stills: `p161-p6-rack.png` / `-off`.
   - **Opaque drawn a program at a time** (`view.ts byProgram`, `setOpaqueSort`): three's order is group, render
     order, material, near to far — now the material's program before the material. Apple's GPUs sort what's hidden
     themselves. Woods: 335 → 278 program changes a frame. `?sort=three`.
   - **The trees in cells** (`grounds-stream.ts`, F9's rest): the near trees a pool a kind in each 64 m square, each
     bounded round its trees (`Pool.bound`) and culled with the view — one pool a kind drew every tree to ~150 m all
     round. Empty pools not drawn (a pool with none was a draw and its uniforms: 46 in the woods). `?treecells=off`.
   - **Snow mounds** at the trees' feet only within 40 m (160 triangles under every tree to 150 m). `?mounds=all`.
   - **The far land in tiles** (`far3d.ts`): each ring 4 × 4 tiles and the far trees a mesh a 512 m square, each
     drawn when the far camera (its own projection) sees it — a ring and 23,000 trees (~860k triangles) were drawn
     all round; and the cells that can't show left out: the first ring's middle under the near land (drawn over it
     after the depth's cleared — where the land's drawn, and as far as the camera goes before the ring's made again),
     an outer ring's under the ring inside. `?fartiles=off`.
   - **The land's hole test only with holes** (`land-holes.ts`): a `discard` anywhere in the land's shader cost the
     GPU its early depth test on the whole ground; a define, on while there's a basement or a pool dug.
   - **Falling snow in its shader** (`campus.ts Flakes`), as the rain: ~11,000 flakes moved, folded round the camera
     and tested against the roofs on the main thread and sent again (~130 KB a frame in a storm); now how far they've
     all fallen and drifted, and the 32 nearest roofs, as uniforms.
   - **The land's walk once a metre** (`GroundsStream.update`): the blocks wanted worked out again only when I've
     moved a metre, or the reach or the land's regions changed.
   - **Kit cells' shadows by proxy** (`kitLod`): a cell level's casters one shadow-only mesh a side (`shadowProxy`),
     not a mesh a material in each of the sun's maps. `?kitproxy=off`.
   - **The cornfield's far look** (`grounds3d.ts corn`): each band of rows an LOD — past 110 m from its middle the
     stalks' stems and tassels only (no leaves, no snow on them): from Main Street its six bands ~71k → ~18k
     triangles, and as much again in the sun's maps. `?corn=full`. (Not in the bench's build below: counted alone.)
   - Not done, with numbers: the district proxy past ~250 m (one draw a district): the town's draws are
     ~840 now, the rest of them the ways' road pieces (~180, `lib:concrete` and kin) and the kit cells' near levels
     — a proxy of what's left would save fewer draws than it costs a district to make; the district steps in the
     land workers (the walk is now once a metre, ~0.2 ms); the ~150-triangle mid tree and the impostors past 440 m
     (Blender, F7: phase 8's assets).

   | fps · draws | phase 5 (`161-phase5.json`) | phase 6 |
   |---|---|---|
   | High lot still / walk | 49.2 · 978 / 47.3 · 856 | 64.6 · 783 / 47.0 · 1,247 |
   | High lawn still / walk | 47.2 · 490 / 47.8 · 1,298 | 59.4 · 332 / 62.5 · 326 |
   | High woods still / walk | 39.2 · 425 / 27.2 · 472 | 49.8 · 786 / 20.0 · 1,346 |
   | High town still / walk | 32.3 · 3,538 / 31.9 · 2,811 | 51.7 · 842 / 50.5 · 737 |
   | High crowd · drive | 25.4 · 1,423 / 45.1 · 2,186 | 31.2 · 1,241 / 43.4 · 301 |
   | M1 lot / lawn / woods (walk) | 43.3 / 40.1 / 45.1 | 46.5 / 47.2 / 48.8 |
   | M1 town still / walk | 11.6 · 2,621 / 12.9 · 2,718 | 22.2 · 591 / 25.8 · 641 |
   | M1 crowd · drive | 18.4 · 1,041 / 23.4 · 2,096 | 18.4 · 789 / 44.4 · 187 |
   | Medium lot / lawn / woods (walk) | 78.4 / 82.2 / 58.0 | 101.7 / 112.2 / 67.1 |
   | Medium town still / walk · crowd · drive | 48.3 / 33.5 / 34.3 / 73.0 | 71.0 / 51.9 / 38.7 / 114.1 |
   | High tour: frames over 50 ms (worst) | 70 (168 ms) | 16 (137 ms) |

   What it was for, the outsides: High's town 32.3 → 51.7 fps standing and 31.9 → 50.5 walking (its draws 3,538 →
   842: the Kart Park 330 m off was half of them), the M1 proxy's town 11.6 → 22.2 and its drive 23.4 → 44.4, the
   tour's frames over 50 ms 70 → 16. High's woods walk (27.2 → 20.0) was that run's arrival: the same build
   benched there again (lot, lawn, woods) walked the woods at 43.8 with one frame over 50 ms — that walk has gone 21.8
   to 36.6 between runs before. Every on/off still pair identical (`p161-p6-*.png`). Numbers: `161-phase6.json`.

7. **The frame.** Lazy matrices on every tier, `scene.matrixAutoUpdate = false`, static roots frozen with
   `touch()`, people updating bone chains only (15% of the main thread now). The shadow pass re-shows only what its
   light can reach, and the sun's map is kept when nothing in its box moved (16% now). Dynamic resolution (F8).
   Programs: defines that only switch a branch become uniforms, transparent two-sided materials split or single
   pass, a warm list per content kind compiled as its chunk loads (shadow depth variants too) — 0 new programs in
   play, ≤ 250 in all. Name tags read the canvas size once a resize; the HUD's people published only on change.
   Budgets enforced in the frame: over budget, degrade in order — cloth reach, people rates, the static shadow, the
   hair pass, the resolution.

   **Built 2026-12-04.** Measured first, with the bench taking a part of the frame away at a place (`TRY=noshadow,
   shadowkept,ratio1,cap120,cap0`): in town on High the GPU was the pixels (17.6 ms a frame at 2×, 11.9 at 1×; the
   sun's pass hardly any of it), the main thread three's walks (the shadow pass and the view's each over all ~10,000
   things), its matrices and the draws. And one thing no part of the frame showed: **the frame rate cap** drew High's
   lot at 37 where it could draw 76. Done:
   - **The cap on a grid** (`world/frame-cap.ts`, `FrameCap`): a tick is drawn when it's nearer its slot of 1000/cap
     ms than the next tick would be, that next tick's gap learned from the ticks after a skipped one. The old rule
     (since the last drawn, less half the screen's average gap) skipped the tick 11 ms after a heavy frame, and the
     one after came 18 ms later, the GPU still busy: every other tick. On a 120 Hz screen capped at 60 the same, any
     frame past ~8 ms. Tests over steady, heavy, unsynced and stalled screens (`frame-cap.test.ts`). High's lot, lawn,
     town and drive now at the cap. (The bench's Medium at 120 reads lower on the lawn and in the woods, 77–90: in the
     headless browser a skipped tick's next comes 17 ms on, not 8.3 as on a screen — main 6.0 and GPU 6.6 ms there;
     the old rule ran past the cap, 142–152.)
   - **Dynamic resolution** (F8, `tp/dyn-res.ts`): the GPU's own time each frame (a timer query round the frame's
     passes, read a few frames on, never waited for), and once a second the pixels scaled by the second's median
     against 90% of the frame the cap allows: down by the square root of what's over (at least a step of 5%), up as
     far as stays under 85% after 1.5 s, never under 70% of the setting's pixels nor under the screen's own CSS
     pixel (Low: none). Without the timer, the setting's. `?dynres=off`. The crowd on High draws at 0.7.
   - **Matrices only where something moved, on every tier** (`lazy-matrices.ts`, Low's since plan 72): of ~10,700
     things ~780 move a frame (625 of them bones). High's lot 2.0 → 1.2 ms. `?matrices=three`.
   - **The sun's pass only in its box** (`Culling.cullForShadow`): the Grounds' still roots (two levels in) and the
     parked cars wholly outside the sun's 28 m box left out of its pass by their still boxes — three tests each
     caster against the same box, so the same map; not when a lamp's or a spot's map is made in it. High's lot's
     shadow 2.5 → 1.2 ms. `?suncull=off`. Stills on/off identical (`p161-p7-*.png`).
   - **The name tags' layout** (`view.project`): each tag wrote its style, then the next one's place read the canvas's
     size — the page laid out again per tag per frame; the size is now the one from the last resize.
   - Not done, with numbers: the sun's map kept while nothing in its box moves — I'm always in it, breathing; the
     bones only (three's skinning wants every bone's world matrix: 625 of the 780 made a frame); programs ≤ 250
     (High 309–364, Low 263–288; new ones in play only arriving — the woods +10–16 —, a warm list per content kind
     not made); defines as uniforms; the degrade chain beyond the resolution and Auto's tier (cloth reach, people's
     rates, the hair pass). The M1 proxy's town (21 fps) is its draws (~30 µs each at 2.5×: a parked car 20–90 m off
     is ~34 — cabin cloth, eight lamps, six lenses — phase 8's mid car) and its storeys.

   | fps · draws | phase 6 (`161-phase6.json`) | phase 7 |
   |---|---|---|
   | High lot still / walk | 64.6 · 783 / 47.0 · 1,247 | 59.9 · 700 / 60.2 · 545 |
   | High lawn still / walk | 59.4 · 332 / 62.5 · 326 | 60.1 · 235 / 59.9 · 233 |
   | High woods still / walk | 49.8 · 786 / 20.0 · 1,346 | 43.9 · 460 / 40.8 · 1,054 |
   | High town still / walk | 51.7 · 842 / 50.5 · 737 | 59.8 · 662 / 59.8 · 564 |
   | High crowd · drive | 31.2 · 1,241 / 43.4 · 301 | 39.4 · 1,203 / 59.0 · 264 |
   | M1 lot / lawn / woods (walk) | 46.5 / 47.2 / 48.8 | 52.3 / 57.7 / 59.2 |
   | M1 town still / walk | 22.2 · 591 / 25.8 · 641 | 21.0 · 418 / 28.8 · 466 |
   | M1 crowd · drive | 18.4 · 789 / 44.4 · 187 | 20.4 · 765 / 41.8 · 168 |
   | Medium lot / lawn / woods (walk) | 101.7 / 112.2 / 67.1 | 112.9 / 89.7 / 80.3 |
   | Medium town still / walk · crowd · drive | 71.0 / 51.9 / 38.7 / 114.1 | 78.2 / 78.7 / 47.5 / 98.0 |
   | High tour: frames over 50 ms (worst) | 16 (137 ms) | 13 (129 ms) |

   What it was for: High at its cap of 60 in the lot, on the lawn, in town and driving (the town 51.7 → 59.8, the
   lot's main thread 13.1 → 10.3 ms), the crowd 31.2 → 39.4 at 0.7 of its pixels, the M1 proxy's lawn and woods ~60.
   The woods on High (43.9 / 40.8 this run, 59.6 / 44.6 the run before, same build) are their arrival: 9,400–12,100
   things and +16 programs this run against 6,800 and +0 then. Numbers: `161-phase7.json`.

8. **Assets, memory and loading (F7).** gltfpack everywhere (positions 14-bit, normals 8-bit, UVs 12-bit, weights
   and masks uint8, morph targets quantized and meshopt-compressed), only live shapes on garments, the face's
   expressions on their own small mesh; KTX2 everywhere; the first-person arms' cuts compacted (14 MB each now).
   Jolt as a real `.wasm` streamed (5.3 MB base64 chunk now); the furniture chunk once (3 copies now); LiveKit on
   first voice; mocap as binary under `/a/`; per-file asset hashes; dev-only GLBs out of `public/` (>100 MB).
   Decoded audio in an LRU, music streamed. Memory budgets per kind in the overlay.

   **Built 2026-12-04.** Measured first: what a load fetches before the world's ready and after
   (`zz-p161-load.mts`, every response by kind and size), and a heap snapshot of Main Street on High walked by who
   holds each array (`zz-p161-snap.mts`, the retainer walk in the scratchpad): **1.1 GB of the 1.3 GB heap was array
   buffers** — the outdoors 295 MB, the HQ's and the town's storeys 218 (out of the scene), the garment files held
   for everyone 227 (their morph targets 123), the cars ~90, the light's volumes 23, Jolt 16. Done:
   - **Jolt's wasm its own file** (`packages/jolt/split.mjs`, physics/load.ts): the single-file build carried it as a
     2 MB string — 5.3 MB of chunk once Turbopack escaped it, parsed on the page and again in the cloth worker, then
     decoded and compiled each time. The browser now loads the JS without it (0.97 MB) and streams the wasm (2.0 MB,
     0.76 gzipped) from `/decoders/jolt/` under its build's hash — compiled as it downloads, kept compiled by the
     browser for the worker and the next visit. Byte for byte the same wasm; Node keeps the single file.
     `tools/decoders.mjs` writes it at build and `--check` fails on a stale split. JS fetched to get in: 22.1 → 13.6 MB.
   - **Mocap under its folder's version** (`loadMocap`: `/a/<hash>/life/anim/mocap.json`, kept a year): it was asked
     with `no-cache`, 8.6 MB (4.3 gzipped) revalidated every load. (Its clips were already packed int16 in base64 and
     decoded lazily — binary would save the base64's third, gzip takes most of it.)
   - **Another town building's storeys let go** 20 s after they leave the scene (`STOREY_HELD_MS`,
     `View.letFloorsGo`): once built, every storey near was kept for as long as I was in town (a floor of shops is
     up to 48 MB). Walking 150 m along Main Street: six let go. My own building's floors above me stay; the stand-in
     rooms show them meanwhile, and they're built again a slice at a time when near.
   - **Memory by kind in the frame stats** (`perf/memory.ts`, `MEMORY_BUDGET_MB`): the arrays drawn and held —
     outdoors, storeys, people, garment files, cars, the rest — each array once, every 5 s, a kind over its budget
     marked `!`. Tests (`memory.test.ts`).
   - Found, not done: the GLBs are gltfpack's already — meshopt, positions, normals and morph targets through its
     exponential filter, KTX2 textures. Their sparse morph targets are raw floats (167 MB of public/life's 499 MB of
     GLBs) but gzip on the wire takes most of that: packing them too (a tool, tried) saved 13% on the wire
     (hair-curly 3.62 → 3.14 MB) for ~500 MB of binaries rewritten in git — not done. A cold load is ~76 MB on the wire
     (GLBs 37, KTX2 29), ~30 s at 20 Mbps: the 15 s target needs fewer files before the world's ready (far people's
     garments after it), not smaller ones. LiveKit (531 KB) is on the page at start because voice connects at start.
     The furniture chunk's five copies are one per route; the game page loads one. `life/p131` (46 MB) is the
     `/dev/life/p131` mock's, fetched only there. The HQ's floors above me are let go 120 s beyond 400 m (plan 91)
     and built again whole when I'm back (`warmFloor`, its top floor ~0.9 s, 149 MB and 1.0M triangles): kept as
     it is, the rebuild is now a slice at a time after the frame (`warmFloor(f, sliced)`, `STOREY_SLICE`), drawn
     once from above when whole, and finished at once if I step onto it first: back at the HQ after 121 s away, the
     four floors in 84 steps over 1.2 s, the longest 69 ms (one merged batch, not cut) and the draw from above 52 ms;
     the worst frame from 6 s after arriving 37 ms. **F7 a — the assets re-authored in Blender to budgets (person LOD1 ~30k, shoes ≤ 4k,
     chair ≤ 2k, window ≤ 600, the mid car ≤ 8 materials) — is art for every kind, not done here**: its own plan.

   | fps · draws | phase 7 (`161-phase7.json`) | phase 8 |
   |---|---|---|
   | High lot still / walk | 59.9 · 700 / 60.2 · 545 | 60.2 · 712 / 60.1 · 555 |
   | High lawn still / walk | 60.1 · 235 / 59.9 · 233 | 60.0 · 227 / 58.5 · 930 |
   | High woods still / walk | 43.9 · 460 / 40.8 · 1,054 | 58.0 · 264 / 41.8 · 940 |
   | High town still / walk | 59.8 · 662 / 59.8 · 564 | 59.8 · 665 / 59.7 · 1,081 |
   | High crowd · drive | 39.4 · 1,203 / 59.0 · 264 | 37.3 · 2,186 / 59.4 · 264 |
   | M1 lot / lawn / woods (walk) | 52.3 / 57.7 / 59.2 | 48.6 / 59.8 / 54.3 |
   | M1 town still / walk | 21.0 · 418 / 28.8 · 466 | 21.7 · 413 / 30.2 · 455 |
   | M1 crowd · drive | 20.4 · 765 / 41.8 · 168 | 21.5 · 749 / 46.4 · 144 |
   | Medium lot / lawn / woods (walk) | 112.9 / 89.7 / 80.3 | 112.4 / 86.9 / 80.8 |
   | Medium town still / walk · crowd · drive | 78.2 / 78.7 / 47.5 / 98.0 | 87.8 / 85.4 / 50.5 / 96.0 |
   | High tour: frames over 50 ms (worst) | 13 (129 ms) | 16 (98 ms) |
   | Heap High town / crowd / drive (MB) | 1,720 / 2,234 / 2,405 | 1,599 / 2,001 / 2,175 |
   | Heap M1 town / drive (MB) | 1,694 / 1,950 | 1,654 / 1,434 |

   What it was for: loading and holding, not the frame — the frame's numbers are phase 7's within the run's noise
   (the woods' arrival again; the walk's draws at a moment of the walk), the worst tour frame 129 → 98 ms, and the
   heap 40–520 MB lower where the storeys had piled up. Still far over 800 MB everywhere: the outdoors and the
   garment files, which are F7 a's and the far land's. Numbers: `161-phase8.json`.

9. **Budgets for what comes next.** Every asset kind gets its numbers (triangles, materials, draws, morphs, MB) in
   `perf/budgets.ts`, checked when a GLB is built and when it loads in dev (a red line in the overlay); every new
   plan gets a "cost" section (draws, objects, main ms, GPU ms, heap at its worst place) measured with phase 0's
   bench before it's called done.

   **Built 2026-12-04.** Done:
   - **The numbers** (`perf/budgets.ts` `ASSET_BUDGETS`, tests): triangles, materials, morph targets, primitives and
     MB a file, for each kind — body 40k · 8 · 80 · 12 · 4 MB; garment 12k · 4 · 40 · 4 · 1.5; hair 40k · 2 · 12;
     beard 12k; hat 6k; shoes 4k · 0.5 MB; car 60k · 8 materials · 60 primitives; bike 20k · 8 · 30; animal 12k · 2;
     gun 15k · 8 · 16; kit 24 materials. The kind from the path (`assetKind`); the far and mid LODs to the same
     materials, the near to the triangles.
   - **At build** (`tools/asset-budgets.mts`, run by the client's `build` before `next build`, a line a kind): every
     GLB in `public/` against its kind's numbers; `--all` lists every file, `--strict` fails. Today: **245 over** —
     garments 90 of 128 (12–18k triangles), cars 67 of 85 (the near cars 36–49 materials, the mid 15–36), bikes 26
     of 30, shoes 22 of 22 (20–22k triangles a pair against 4k), hats 18 of 26, hair 17 of 64, guns 3 of 9, beards
     2 of 14; bodies, animals and kits in. A warning, not a failure: the 245 are F7 a's (its own plan, which then
     turns on `--strict`).
   - **When it loads** (`perf/asset-watch.ts`): while the frame stats are on, three's GLTFLoader is wrapped and
     every file loaded is checked; the overlay's red line says how many of those loaded are over and the first, with
     the memory kinds over theirs (on the woods' edge: "31 of 78 loaded — guns/sniper.glb: tris 19048 > 15000").
   - **The rule** (`00-INDEX.md`, workflow): every plan has a cost section before it's called done — draws, objects,
     main ms, GPU ms and heap at its worst place, from the bench on a prod build against the run before; a number
     over its budget is a fault like a failing test; new assets fit their kind's numbers or the plan says why.

10. **Checks.** The bench back to back with today's build (a worktree at cce2121f), High and the M1's proxy, two
    rounds; stills side by side for every phase that changed pixels; the localized specs near each phase; the
    memcheck; a 20-minute soak (heap and GPU memory flat); then production's own reports a week after release.

    **Done 2026-12-04**, the bench against the build before the plan (`.next-prod`, cce2121f) and this one
    (ed38cd20), one after the other, twice, High and the M1's proxy (`161-phase10.json`, both rounds averaged):

    | place | fps before → after | main ms | GPU process ms | heap MB |
    |---|---|---|---|---|
    | High lot still / walk | 73.0 / 74.6 → 60.0 / 59.8 | 9.6 / 10.2 → 8.6 / 8.9 | 11.7 / 12.4 → 13.4 / 14.1 | 968 / 984 → 1,165 / 1,214 |
    | High lawn still / walk | 73.0 / 79.3 → 60.0 / 59.8 | 9.6 / 10.3 → 6.3 / 6.7 | 12.0 / 12.0 → 12.4 / 12.7 | 1,037 / 1,034 → 1,059 / 1,088 |
    | High woods still / walk | 54.3 / 49.3 → 60.0 / 45.9 | 16.9 / 15.4 → 5.9 / 7.6 | 8.7 / 11.7 → 16.3 / 20.7 | 1,090 / 1,102 → 1,064 / 1,104 |
    | High town still / walk | 58.8 / 35.4 → 60.0 / 57.5 | 15.2 / 17.0 → 11.8 / 13.2 | 16.2 / 23.5 → 16.8 / 16.4 | 1,874 / 1,680 → 1,471 / 1,537 |
    | High crowd · drive | 36.0 · 73.5 → 37.6 · 59.3 | 27.1 · 11.8 → 24.9 · 7.0 | 30.0 · 12.1 → 26.4 · 11.7 | 2,129 · 2,231 → 2,100 · 1,880 |
    | M1 lot / lawn / woods (walk) | 47.8 / 49.0 / 48.8 → 47.6 / 59.5 / 59.0 | 19.1 / 18.7 / 18.9 → 19.0 / 13.9 / 14.6 | | |
    | M1 town still / walk | 16.2 / 12.6 → 25.8 / 30.4 | 37.5 / 34.8 → 27.7 / 26.6 | 8.7 / 19.4 → 8.0 / 11.6 | 1,672 / 1,704 → 1,532 / 1,592 |
    | M1 crowd · drive | 6.9 · 33.5 → 18.1 · 45.8 | 50.0 · 22.8 → 48.0 · 17.1 | | 2,102 · 2,188 → 1,784 · 1,897 |
    | High tour: frames over 50 ms (worst) | 13–14 (299–370 ms) → 18–25 (119–132 ms) | | | |
    | ready (High / M1) | 15.8–20.9 / 17.4–17.7 s → 12.4–12.6 / 13.9 s | | | |
    | idle (High) | 27–80 fps, GPU 39–101% → 30 fps, 44% | | | |

    Read with care: the build before capped by every n-th rAF from a smoothed gap, which with the bench's vsync off
    ran past 60 (73–80 on High where it could) — the after's 60 is its cap, so on High the fps column says nothing
    where both are at or over 60; main ms is the fair column there. What the player gets: the M1 proxy's town 16 → 26
    still and 13 → 30 walking, its crowd 7 → 18, its lawn and woods at 60; High's town walk 35 → 58; the main thread
    lighter everywhere (the woods 15–17 → 6–8 ms, the drive 12 → 7, town 15–17 → 12–13); the worst tour frame 299–370 → 119–132 ms (more
    frames over 50 ms, all short: arrivals); ready 3–8 s sooner; idle at 30.

    **The woods' "GPU process ms" up** (8.7 → 16.3 standing): the bench's GPU column is the GPU process's busy time
    (decoding the calls, Metal's encoding, waiting for a drawable), not the GPU's own. Timed on the GPU itself (a
    timer query round each frame, `?dynres=off`, 2× pixels: `gpuknock.js` in the scratchpad) the woods are **36 ms
    after against 42.5 before**, and taking each part of the scene away, the outdoors' group (7.0M triangles, the
    instanced trees' counts in) is ~31 of it after and ~36 before. The calls a frame (`glcount.js`): 1,982 → 2,208, uploads
    327 → 249 KB — but instanced draws 25 → 126 (most likely the trees' pools a kind per 64 m cell, phase 6); none of the switches
    (`?sort=three`, `?treecells=off`, `?fartiles=off`, `?dynres=off`, all of them off at once) brings the GPU process
    back under ~12 ms. Not a loss the player sees (the woods at 60 standing, 59 walking when not just arrived), but
    the woods' frame is the outdoors' triangles: the far land and the trees by distance are what's left there.

    **Stills** (`161-checks-stills.jpg`, before left, after right: the lot, the lawn, the woods, Main Street at
    07:03–07:06): the same picture; what differs moves by itself (a car parked in the lot since, an NPC crossing).

    **Specs** near the plan (on `.next-prod2`, Metal): floors ×5, car ×3, grounds ×4, physics, loading, people-3d —
    pass. `floors-perf` "floor changes don't stall the page (3p)" fails before and after (517 → 567 ms on the first
    change, the HQ's floor built on a first visit; 50 ms or less after). Three that failed in the batch pass alone,
    and pass before: the car under a flier and people-3d's wardrobe flaky; the Grounds' walk back to the lot ended
    "You woke up at the clinic." — Ana's warmth spent by the batch outdoors (the world-server's survival, the same
    with any client), passing alone in 1.7 min.

    **Memcheck as the soak** (`e2e/memcheck.mts 20`, its own offline world-server, 12 people coming and going, the
    whole round — floors, lot, the long road, a car's life, a board — 20 cycles, 30 min): the world-server flat
    (heap 246 → 248 MB, Jolt, bodies, chunks, handlers level); the page's Jolt, bodies, programs (382–391), textures
    (671–706) level; **the geometries creep, 4,423 → 5,037** (+26 a cycle after the warm one; the memcheck's 5% over
    the warm cycle is crossed at ~cycle 12), the heap with them (1,529 → 1,739–1,887 MB). Not this plan's: the build
    before it creeps the same, faster (`memcheck10-old`, 8 cycles: 7,074 → 7,279 geometries, +34 a cycle, heap
    1,963 → 2,172 — passing the geometries only because its 5% is of 2,600 more; it fails on Jolt's MB instead), the
    same maker on top in both (`LifeLook.bakedOf`, a person's own geometry). With `GEO_WHO=1` the geometries the
    scenes reach are flat (4,719–4,748); what grows is the "lost" — drawn once, in no scene now, never disposed:
    922 → 1,145 in 4 cycles, owners scattered (the board round's deck and its scene, 3 a cycle each; merged pieces;
    garment parts).

    **Found and fixed (2026-12-04):** with the makers' stacks deeper (`CENSUS_DEPTH=6`) the bodies came from two
    callers — a person in the view and `Cars.seatPeople`. The cars make their own model for each person in a seat
    and let it go three ways — a seat's model made again (cockpit ↔ whole, another seat), someone out of the car, the
    car itself let go — taking it off the car and never disposing it: three keeps every geometry it has drawn until
    it's disposed, ~25 a person each time. Disposed now (`car/cars.ts`), and on the cars' own teardown. The memcheck
    tells now whose each body's geometry is (`LIFE_WHO=1`: a person in the view, a seat, my arms, a look disposed, or
    nobody's): after the fix every one of them is a live person's. **The soak again, 20 cycles: `memcheck: ok`** —
    geometries 4,591 → 4,761 (+9 a cycle against +26, the last cycles 4,732–4,787, the garment files' cache filling to
    its cap: 98 → 116 of 240), heap 1,571 → 1,663 MB within its budget, textures, programs, Jolt, bodies flat. The
    car spec passes (the flier's test flaky as before: passes alone, twice).
