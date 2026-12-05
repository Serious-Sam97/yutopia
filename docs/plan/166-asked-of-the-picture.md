# Plan 166 — asked of the picture: what the frame's own depth hides isn't drawn

**Status:** built 2026-12-05 (phases 0–4, 6, 7; phase 5 not built) — the stop line passed, the proof clean on Low
and High, memcheck ok; the aim (≥ 46 fps both ways on Main Street on the M1's proxy) met facing north-east, not
south-west (42–45). Forks decided one by one 2026-12-05: **F1 a** (a frame late, nothing
more), **F2 a** (the horizon kept under it), **F3 a** (everything outdoors, the people and the animals too), **F4 a**
(every quality), **F5 a** (a stop line at phase 0: ≥ 2 ms facing south-west and ≥ 1 ms facing north-east on the M1's
proxy, or it isn't built), **F6 a** (no sign-offs: the proof, the bench and stills at the end).

Plan 165 left out what the town's buildings hide, by a horizon of their masses worked out on the CPU. It's right
(140 eyes: nothing it hides puts a pixel in the picture) and it stops short: Main Street on the M1's proxy 38.2 →
39.8 fps one way, 44 → 44 the other. What's still drawn for nothing is behind several things at once — buildings a
part each, the land, the trees — and no list of boxes knows that. **The picture does.** This plan asks it: each
thing's box drawn against the frame's finished depth, no colour, with the GPU counting whether any of it passed
(an occlusion query); what passed nothing isn't drawn in the next frame.

## What was measured (2026-12-05, plan 165's build on :3112, Low, M4 Pro)

A probe (`scratchpad/p166/boxq.js`): at the frame's first see-through draw — its opaque things all down — every
drawn opaque thing's box (its geometry's, in the world, 5 cm and 1% bigger) drawn with a program of our own, depth
tested, nothing written, a query each.

| standing at | draw calls now | their box passes nothing | left |
|---|---|---|---|
| Main Street, facing south-west | 459 | **169–179** | ~285 |
| Main Street, facing north-east | 326 | **90–96** | ~233 |
| the lot | 569 | **206** | ~363 |
| the woods | 344 | **201** | ~143 |

- **Checked against the picture.** Where a box passed nothing and the thing's own mesh, drawn again, passed a
  sample (28–76 a place), each was painted magenta: **none put a pixel in the picture** (0 of 28, 0 of 76, 0 of
  64). The box is right; drawing the mesh again at its own depth over-reports "seen" (plan 165's "drawn for
  nothing" counts were low by that much, and vary run to run).
- **It works where the horizon can't**: the lot and the woods have no building to hide behind (the horizon hid 2–3
  things there); the land and the trees hide 200.
- **Not askable by a box as they are**: skinned meshes (15–35 draws: the people, the animals — a ball each would
  do, plan 165's), the parked cars' shared parts (17–19 draws, nearly all unseen: no box of their own), 33–47 with
  no bounds.
- **What asking costs**, done the plain way (a query an object, every frame, made and thrown away): 214–385
  queries, 0.3–0.8 ms to issue and 0.1–0.3 ms to read here — **~1–2.7 ms on the M1's proxy** (2.5×). A draw
  costs ~22 µs there (plan 165: 322 draws ≈ 7 ms), so 175 draws ≈ 3.9 ms, 93 ≈ 2.0 ms. Asked the plain way the
  north-east view would gain nothing. The asking has to be cheap (below): the plan stands or falls on it.
- The GPU's side of a query (ANGLE on Metal) isn't measured yet: phase 0.

## Phase 0 — the try, and the stop line (2026-12-05)

`TRY=occq` in `e2e/frame-budget.mts`: the whole loop in the page, over plan 165's build (`.next-prod8`), Low,
throttled 2.5× (the M1's proxy), a still; the same page with it off (`none`) beside it, twice a side where runs
disagreed. Main-thread ms a frame, fps, the GPU process's ms:

| standing at | off | on | gained | hidden a frame | queries a frame |
|---|---|---|---|---|---|
| Main Street, south-west | 23.2 · 23.8 ms, 38.5 fps, gpu 12.3 | 20.4 · 21.2 ms, 43.2 fps, gpu 6.9 | **2.7 ms** (2.5 in an earlier run: 21.4 → 18.9, 42 → 47.3 fps) | 176 | 45 |
| Main Street, north-east | 21.1 · 20.4 ms, 42.9 fps, gpu 9.8 | 19.9 · 19.6 ms, 45.0 fps, gpu 6.3 | **1.0 ms** (0.9 and 1.0 in two earlier runs without the people asked) | 115 | 33 |
| the lot | 17.1 ms, 53.3 fps, gpu 9.9 | 15.7 ms, 56.4 fps, gpu 6.9 | 1.4 ms | 109 | — |
| the woods | 14.4 ms, 60 fps (capped), gpu 10.9 | 12.8 ms, gpu 7.8 | 1.6 ms | 131 | — |

- **The stop line (F5 a) is passed, north-east only just**: ≥ 2 ms south-west (2.5–2.7), ≥ 1 ms north-east (0.9,
  1.0, 1.0 over three runs — at the line, inside the bench's run-to-run spread; what tips it: the GPU's side falls
  a third there too, and the frame rate rises 1.5–2.7 fps in every run).
- **The asking is cheap**: 0.15–0.18 ms to ask and 0.05 ms to read a frame, unthrottled.
- **The GPU gains more than the main thread**: its process's time falls 25–45% everywhere.
- **Answers late**: read the frame after, they were in on all but 1–9 frames of ~240–290 in the town and the lot,
  but late on 35 of 310 in the woods — and the try draws everything on a late frame. The build keeps an answer
  till the next one's in (below).
- The aim (≥ 46 fps both ways) isn't promised by this: 43–47 south-west, 45 north-east, by the run.

## Built (2026-12-05)

`apps/client/src/world/tp/occ-query.ts` (`OccQuery`, the view's `occq`), its test beside it (15: a GL of the test's
own making, a wall at x = 10), and three lines in the view's `scene.onBeforeRender` / `onAfterRender`.

- **What's drawn is learnt from the draws themselves.** The renderer's `renderBufferDirect` is wrapped: in my view's
  main render (the frame's first, my camera) an opaque draw marks its thing drawn this frame, and the first
  see-through draw asks — the opaque things are all down, the depth is the picture's. (No thing of our own in the
  see-through list after all: it would have been one more program and one more draw. A frame with nothing
  see-through in it asks at its end instead, when it's drawn straight to the screen.)
- **A unit** is a mesh — or, for every mesh under a person's or an animal's root, that root, asked by the ball plan
  165 gives it each frame and left out whole. Kept in a `WeakMap` by the mesh (not in `userData`: that's cloned
  with it). **None** for what a box can't speak for: what isn't a mesh, a mesh whose own bounds aren't trusted
  (`frustumCulled` off — the parked cars' shared parts, the far woods' cards, the Kart Park's crowd), a skinned one outside such a
  root, a morphed one, one drawn with no depth test (seen through everything), or one told so
  (`userData.occq = false`).
- **The box** is worked out each time a thing's asked (a thing moves, turns, is made again in place — nothing kept
  to go stale): the geometry's box in the world, 5 cm and 1% bigger (`userData.occPad` more). An
  instanced mesh's is its own bounds — the box its maker keeps (the tree cells'), else the sphere three culls it
  by — and a metre bigger: the wind sways the crowns. Where the sphere three culls by doesn't fit in the box (set
  by hand round what a shader moves; a box gone old) the box is grown to hold both.
- **Asking**: a thing drawn that wasn't the frame before is asked at once (96 a frame at most: a cut asks
  everything over a few frames); one seen, at its turn, every eighth frame; one hidden, every frame, eight to a
  query. A box the eye's in or within a metre of isn't asked: seen. One program, one cube (both its sides: a box
  the near plane cuts has its far sides to pass), colour and depth writes off, no culling, no stencil, no polygon
  offset — three's state told through `renderer.state`, the vertex array and program bound back as found. Queries
  kept and used again; `ANY_SAMPLES_PASSED_CONSERVATIVE`.
- **Answering** (my view's main render, after everything else that hides has hidden): the batches that are in are
  read, oldest first. A single thing that passed nothing goes hidden; a group that passed nothing stays so; a
  group that passed is drawn, each of its eight asked by itself next frame (most go hidden again the frame after).
  Then every hidden thing is checked — still under an answer no older than two frames, still in the scene with
  nothing over it switched off (what the horizon or the view's own culling hides is theirs to hide), still drawn
  through the depth, in the view, the eye not come to it — and switched off for this render through
  `Culling.viewHid`: on again for the shadow pass and after the render, as the horizon's are.
- **A late answer** (F1 a, and what phase 0 found): an answer hides at the frame after it was asked, and one frame
  more when the next one isn't in yet; past that the thing's drawn. So a thing coming into sight is drawn one
  frame after it could be seen — two when the GPU's behind — and a late answer no longer costs a frame with
  everything drawn.
- **A cut** (phase 4): the eye further from where it was than 2.5 m and than 70 m/s would take it — a teleport, a
  change of camera — drops every answer, those still on their way too: everything's drawn, and asked afresh.
- **The picture's edge** (found by the proof): the depth says nothing of the part of a box that's off the picture,
  so a thing asked with part of its box past an edge was answered for the part in view alone — and a turn brought
  the rest in a frame before any answer: a strip missing down the leading edge, up to a fifth of the picture at
  3.6° a frame. Now such an answer holds only while the camera doesn't turn (its axes and lens within a thirtieth
  of a degree of the frame before's) and the eye hasn't moved enough to bring a strip of it in (4 mm for each metre
  it's away, over two frames: some four pixels); else the thing's drawn that very frame — the turn's known before
  the frame's drawn, so nothing's late. A box wholly in the picture needs none of this: what's seen from a point
  doesn't change with where it looks. (Never hiding what crosses an edge was tried first: right, and it gave back
  a third of what's hidden — 149 → 101 things on Main Street facing south-west, 2.5 → 1.4 ms.)
- **No blinking** (found by the proof): a thing behind what moves — a crown in the wind — is covered one frame and
  not the next; its eight were shown, each asked alone, hidden, shown again… A thing shown again within 30 frames
  of the last time is now left drawn 16 frames before it's asked, twice as long each time it happens again (256 at
  most); one that stays hidden starts over.
- Off in God mode, for any camera but mine, for a second render of the frame, and with `?occq=off`; `tp.occq.off`
  switches it in the page (the bench's `TRY=occq-off,occq-on`, the proof).
- **Never asked** by its material's word (`material.userData.occq = false`): the water's underside — its waves lift
  it out of its own flat box (the water itself is see-through: never a unit).
- **Not built** (phase 5): the parked cars' shared parts and the other things with `frustumCulled` off stay drawn —
  each is one mesh over the whole town, with no box that says anything.

## The proof (phase 6)

`e2e/occlusion.mts` (`OCCQ=only` for the queries' alone): the horizon's tour — 35 town buildings from 7 m off a side
— and the lot, the lawn and the woods, four ways each: 152 eyes. At each, after every frame the game draws, what
the queries left out of it is painted — each thing its own pink — and the frame drawn again with all of it in
(and once more unpainted where any pink shows: the picture's own pinks aren't ours). A pink pixel is a hole in the
picture, and says whose. Three stretches an eye: the camera still (8 frames), turning fast (3.6° a frame, 20
frames: the chase camera's eye swings 0.3 m a frame with it), still again (40 frames, for blinking).

- **Nothing left out is seen past its late frames** — no thing's pixels show more than two frames running, and with
  the camera still no hole lasts more than two frames (what moves by itself — someone walking out from behind a
  corner — is a frame late too) — **and nothing blinks** (in and out of hiding 8 times in 40 still frames): Low
  152 of 152 eyes, High 152 of 152.
- **What a frame late looks like**: a hole in 125 of 4,864 frames on Low (139 of 4,864 on High), all but a few
  while turning; of the 53 eyes that had one on Low, the middle one's worst frame was 55 pixels of 1,296,000, eight
  had over 1,000, two over 10,000 (17,000 and 26,000 — 2% of the picture; on High the worst was 53,000, 4%: a wall
  coming round a corner at 0.3 m a frame). That is F1 a: seen for a frame or two in a fast turn, not grown, not
  waited for.
- Before the two fixes above the same tour had a hole in 492 frames, the worst 280,285 pixels, and 8 eyes with
  something blinking.
- **Where the tour doesn't go** (the double check): indoors — the HQ's first and third floors, Low and High, 105–124
  things left out a frame — and in first person on Main Street, in the lot and indoors: nothing seen past its late
  frames, nothing blinking; holes of 1–5 pixels in 7 of 768 frames.
- Its limits: what's painted is drawn plain — a crown's wind sway, a shader's own cutting away aren't in it (the
  box is a metre bigger for the first); and the ball round a person is plan 165's.

## The bench (phase 7)

M1's proxy (Low, CPU throttled 2.5×), `.next-prod9`, a still; `TRY=occq-off,occq-on,occq-off,occq-on` — the same
page with the queries off and on, twice. Main-thread ms a frame · fps · the GPU process's ms:

| standing at | off | on | gained | hidden | queries |
|---|---|---|---|---|---|
| Main Street, south-west (two runs) | 24.6 · 22.7 · 24.8 · 23.0 ms — 37.8 fps — gpu 11.9 | 20.7 · 23.0 · 20.6 · 20.0 ms — 42.1 fps — gpu 6.5 | **2.7 ms** (3.4 without the one row a hitch was in) | 149–188 | 42 |
| Main Street, north-east | 20.6 · 20.1 ms — 44.6 fps — gpu 10.2 | 19.3 · 18.9 ms — 47.2 fps — gpu 7.3 | **1.2 ms** | 85 | 30 |
| the lot | 26.3 · 20.8 ms — 44.2 fps (the steadier pair) — gpu 12.0 | 19.0 · 18.4 ms — 49.1 fps — gpu 6.0 | 2.4 ms | 258 | 50 |
| the woods | 21.4 · 21.9 ms — 43 fps — gpu 14.1, 840 draws | 15.5 · 14.7 ms — 58 fps — gpu 6.0, 240 draws | **6.5 ms** | 516 | 68 |

- **F5 a**: the stop line holds for what was built (≥ 2 ms south-west, ≥ 1 ms north-east). The aim — ≥ 46 fps both
  ways — is met facing north-east (47) and **not south-west** (42–45 by the run; 36–41 with it off).
- **While the camera turns** the things across the picture's edge are drawn (above): measured as the build that
  never hid them — south-west 22.8 → 21.4 ms (1.4 ms, 101 hidden), north-east 20.6 → 19.5 ms (1.1 ms, 48). So the
  table is the camera at rest or moving straight; in a turn it's about half of it south-west.
- **The GPU's side** falls 30–55% everywhere, more than the main thread's: what's hidden was drawn, shaded and
  covered.
- **High** (F4 a; this machine unthrottled, 60 fps either way, Main Street south-west): the main thread 9.5–10.2 →
  8.8 ms, the GPU process 16.2 ms (97% of the frame: its bound) → 10.8–12.7 ms; 163–175 things hidden. There the
  answer wasn't in by the next frame two frames in three — the GPU's that busy — and held its one frame more: on
  High a thing coming into sight is mostly two frames late, not one.
- The woods and the lot drew more this evening than in phase 0's runs (the woods 830–860 draws against 344) — the
  world's state at the hour, not the build: plan 165's build at the woods the same hour, 21.6–22.0 ms, 831–865
  draws.
- Memcheck (4 cycles, its own world-server, the page from `.next-prod9`): ok.
- Stills, the same page and eye, off and on: `apps/client/design/p166/` — Main Street 467 → 281 draws, the woods
  834 → 225; the same picture.

## Left

- Phase 5: the parked cars' shared parts and the other `frustumCulled`-off things (each one mesh over the town).
- A turn gives back the edge-crossers: asked with a wider view than drawn (a guard band) they'd stay hidden — the
  frame's depth doesn't reach past its edge, so it means drawing wider.
- F1 b (boxes grown by the eye's speed) would shrink the late holes; not asked for.
- Not run: the localized specs that swap the dev world (another session was in it), a bench of a walk or a drive
  (the bench's stills only).

## The idea

- **Where**: a thing of our own first in the frame's see-through list (`renderOrder` far below the rest), whose
  `onBeforeRender` runs when the opaque things are all down. There the boxes are drawn: one small program, one
  unit cube, a matrix a box; colour and depth writes off; `ANY_SAMPLES_PASSED_CONSERVATIVE`. Three's own state is
  put back as found (its caches told through `renderer.state`; the vertex array and program bound again).
- **A frame late**: a query's answer can't be read in the frame that asked. Frame N asks; frame N+1 reads and
  leaves out what passed nothing (through `Culling.viewHid`, as the horizon does: off for my view's render alone,
  its shadow still cast). So a thing that comes into sight is drawn a frame after it could first be seen.
- **Only a fresh "hidden" hides.** A thing with no answer from the frame before is drawn: one that just came into
  the view, one just made, every thing after a teleport or a camera cut. Turning fast never shows a hole — it
  costs draws for a frame.
- **Cheap asking** (what makes it pay):
  - a thing seen is asked again only every ~8 frames (each at its own frame); a thing hidden, every frame;
  - things hidden together are asked together — one query round several boxes; if it passes, they're drawn and
    asked one by one next frame (most stay hidden: ~175 hidden things ≈ 20–30 queries);
  - queries kept and used again, none made in the frame; answers read only when the browser says they're in;
  - the box's front faces only; a box the eye is in, or within a metre of, isn't asked (seen).
- **The boxes hold what's drawn**: a still piece's box as the horizon asks it (no older than half a second), the
  land's by its geometry, a person's and an animal's ball; grown a little (a flat thing's box is its own face;
  a shader that lifts points — snow — has to stay inside).
- **The horizon stays under it** (F2): what it hides needs no query and is never late.
- Off in God mode, for every camera but mine, and with `?occq=off` (the A/B).

**What it should give** (an estimate, to be replaced by phase 0's bench): with the asking at ~50 queries a frame
(~0.4 ms on the proxy), Main Street south-west ~3 ms (22.9 → ~20 ms, ~45 fps), north-east ~1.5 ms (20.5 → ~19 ms,
~47 fps), the lot and the woods ~4 ms each.

## Forks (decided 2026-12-05: **F1 a · F2 a · F3 a · F4 a · F5 a · F6 a**)

- **F1 — a frame late: what's done about it.**
  **a** nothing more: a thing coming into sight from behind another is drawn one frame after (16–25 ms), first as
  the sliver it'd be; everything drawn on a teleport or a camera cut.
  **b** and its box grown by how fast the eye moves (asked as if a few frames ahead): fewer late slivers, less
  hidden while moving.
  **c** no lateness: the big hiders drawn first into the depth, the boxes asked and read in the same frame — a
  wait on the GPU every frame (the hitch `toDataURL` has).
- **F2 — the horizon.** **a** kept under the queries (never late, costs no query). **b** taken out: one way of
  hiding, ~0.3 ms less of its own, everything a frame late.
- **F3 — what's asked.** **a** everything outdoors the horizon asks today — the still pieces, the land, the Kart
  Park, the parked cars, the depots — and the people and the animals. **b** still things only: a person or an
  animal is never a frame late (always drawn unless the horizon hides them).
- **F4 — who gets it.** **a** every quality. **b** Low and Medium only (High is bound by the GPU, not by draws).
  **c** a setting.
- **F5 — the bar.** **a** a stop line at phase 0: built only if the bench's own try of it (the asking's cost in)
  gains ≥ 2 ms facing south-west and ≥ 1 ms facing north-east on the M1's proxy; the aim stays ≥ 46 fps both ways.
  **b** built whatever phase 0 says.
- **F6 — sign-offs.** **a** none: the proof, the bench and stills at the end. **b** a look after phase 0.

## Phases (draft)

0. **The try**: `TRY=occq` in `e2e/frame-budget.mts` — the whole loop in the page (asked at the first see-through
   draw, read the frame after, hidden through `viewHid`), with the cheap asking; benched both ways on Main Street,
   the lot and the woods on the M1's proxy, the GPU's column watched. The stop line (F5).
1. `tp/occ-query.ts`: the program, the cube, the pool of queries, asking and reading; the state put back — tested
   by drawing a frame with it on and off: the same pixels.
2. The hook in the frame and the units: what's asked (the horizon's units; the people's and animals' balls), what
   an answer hides, what's drawn without one (new in the view, new-made, after a cut).
3. Cheap asking: seen things on a slow turn, hidden things together.
4. F1 a: everything drawn on a teleport or a camera cut (the answers dropped); nothing grown, nothing waited on.
5. The parked cars' shared parts and the things with no bounds: a box each where one can be had.
6. **The proof**: `e2e/occlusion.mts` taught the queries — a tour moving between eyes (a frame late is in it),
   what's hidden painted magenta: no pixel after its one frame; and a flicker check (a thing's box hidden by the
   thing itself would blink every other frame: none).
7. Checks: the bench both ways and the lot and woods, stills old beside new, memcheck, the localized specs that
   touch culling.

## Checks

- Nothing hidden is in the picture past its one late frame (phase 6), on Low and on High.
- No blinking: nothing goes hidden, seen, hidden frame after frame.
- Three's state untouched: the same picture with the asking on and nothing hidden.
- The bench's GPU column no worse.

## Not in this plan

- Baked visibility (cells of what can be seen from where): the town changes under God mode.
- The far land's own draws, the sky, what's see-through (asked of nothing, drawn as now).
- The shadow pass: it draws what my view leaves out, as now.
