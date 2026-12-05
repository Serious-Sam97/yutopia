# Plan 166 — asked of the picture: what the frame's own depth hides isn't drawn

**Status:** phase 0 done 2026-12-05 — the stop line passed (below); building. Forks decided one by one 2026-12-05: **F1 a** (a frame late, nothing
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
